import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';
const ALLOWED_GEMINI_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-4-neon',
  'gemini-2.5-flash',
  'gemini-2.5-pro',
]);

function isDisallowedHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    return true;
  }

  const ipVersion = net.isIP(host);
  if (ipVersion === 4) {
    const parts = host.split('.').map((n) => Number(n));
    if (parts.length !== 4 || parts.some((p) => Number.isNaN(p))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }

  if (ipVersion === 6) {
    if (host === '::1' || host === '::') return true;
    if (host.startsWith('fe80:') || host.startsWith('fc') || host.startsWith('fd')) {
      return true;
    }
    if (host.startsWith('::ffff:')) {
      const mapped = host.slice('::ffff:'.length);
      return isDisallowedHostname(mapped);
    }
    return false;
  }

  return false;
}

function validateRemoteHttpsBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'https:') {
    throw new Error('Remote OpenAI-compatible endpoints must use HTTPS.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Endpoint URLs cannot embed credentials.');
  }
  if (isDisallowedHostname(parsed.hostname)) {
    throw new Error('Private or loopback hosts are blocked on server proxy routes.');
  }
  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  if (!cleanPath || cleanPath === '/') {
    return `${parsed.origin}/v1`;
  }
  return `${parsed.origin}${cleanPath}`;
}

function extractFirstJsonObject(raw: string): string {
  const withoutThinking = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const trimmed = withoutThinking;
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced
    ? fenced[1].trim()
    : trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return candidate.slice(firstBrace, lastBrace + 1);
  }
  if (firstBrace >= 0) {
    return candidate.slice(firstBrace);
  }
  return candidate;
}

function repairTruncatedJson(input: string): string {
  const src = input.trim().replace(/,\s*([}\]])/g, '$1');
  const stack: ('}' | ']')[] = [];
  let inString = false;
  let escape = false;
  let lastValidEnd = 0;

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inString) {
      if (escape) {
        escape = false;
      } else if (ch === '\\') {
        escape = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      stack.push('}');
    } else if (ch === '[') {
      stack.push(']');
    } else if (ch === '}' || ch === ']') {
      if (stack.length > 0 && stack[stack.length - 1] === ch) {
        stack.pop();
        lastValidEnd = i + 1;
        if (stack.length === 0) {
          return src.slice(0, lastValidEnd);
        }
      }
    }
  }

  let base = src;
  if (inString) {
    base += '"';
  }
  // Strip any dangling colon or trailing comma before closing open containers
  base = base.replace(/[,:\s]+$/, '');
  while (stack.length > 0) {
    base += stack.pop();
  }
  return base.replace(/,\s*([}\]])/g, '$1');
}

function parseOrRepairJsonObject(raw: string): {
  parsed: Record<string, unknown> | null;
  jsonText: string;
} {
  const extracted = extractFirstJsonObject(raw);
  const candidates = [
    extracted,
    extracted.replace(/,\s*([}\]])/g, '$1'),
    repairTruncatedJson(extracted),
  ];

  const firstBrace = raw.indexOf('{');
  if (firstBrace >= 0) {
    candidates.push(repairTruncatedJson(raw.slice(firstBrace)));
  }

  for (const cand of candidates) {
    if (!cand) continue;
    try {
      const val = JSON.parse(cand) as unknown;
      if (val && typeof val === 'object' && !Array.isArray(val)) {
        return { parsed: val as Record<string, unknown>, jsonText: cand };
      }
      if (Array.isArray(val)) {
        const wrapped = { widgets: val };
        return { parsed: wrapped, jsonText: JSON.stringify(wrapped) };
      }
    } catch {
      // try next repair candidate
    }
  }

  return { parsed: null, jsonText: extracted };
}

const ALLOWED_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
]);

interface ValidReferenceImage {
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  data: string;
}

function parseReferenceImage(raw: unknown): ValidReferenceImage | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as { mimeType?: unknown; data?: unknown };
  const mimeType = typeof obj.mimeType === 'string' ? obj.mimeType.trim().toLowerCase() : '';
  if (!ALLOWED_IMAGE_MIMES.has(mimeType)) return null;
  if (typeof obj.data !== 'string' || !obj.data.trim()) return null;
  const stripped = obj.data.replace(/^data:image\/[a-z0-9+.-]+;base64,/i, '').trim();
  if (!stripped || stripped.length > 6_000_000) return null;
  return {
    mimeType: mimeType as ValidReferenceImage['mimeType'],
    data: stripped,
  };
}

interface AiGenerateBody {
  provider?: unknown;
  model?: unknown;
  systemPrompt?: unknown;
  userPrompt?: unknown;
  temperature?: unknown;
  customBaseUrl?: unknown;
  apiKey?: unknown;
  referenceImage?: unknown;
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '8mb' }));

  const passwordHashFilePath = path.resolve(__dirname, 'src/data/appPasswordHash.json');

  const readStoredPasswordHash = (): string => {
    try {
      if (fs.existsSync(passwordHashFilePath)) {
        const parsed = JSON.parse(fs.readFileSync(passwordHashFilePath, 'utf-8')) as {
          passwordSha256?: unknown;
        };
        if (typeof parsed.passwordSha256 === 'string') {
          return parsed.passwordSha256.trim().toLowerCase();
        }
      }
    } catch {
      // ignore read errors
    }
    return '';
  };

  app.get('/api/auth/status', (_req: Request, res: Response) => {
    const hash = readStoredPasswordHash();
    res.json({
      hasPassword: Boolean(hash),
      passwordSha256: hash,
    });
  });

  app.post('/api/auth/setup', (req: Request, res: Response) => {
    const body = (req.body ?? {}) as { passwordSha256?: unknown; currentSha256?: unknown };
    const nextHash =
      typeof body.passwordSha256 === 'string' ? body.passwordSha256.trim().toLowerCase() : '';
    if (!/^[a-f0-9]{64}$/.test(nextHash)) {
      res.status(400).json({ error: 'Invalid SHA-256 password hash.' });
      return;
    }
    const existingHash = readStoredPasswordHash();
    const currentHash =
      typeof body.currentSha256 === 'string' ? body.currentSha256.trim().toLowerCase() : '';
    if (existingHash && existingHash !== nextHash && currentHash !== existingHash) {
      res.status(403).json({ error: 'Password is already configured.' });
      return;
    }
    try {
      fs.writeFileSync(
        passwordHashFilePath,
        `${JSON.stringify({ passwordSha256: nextHash }, null, 2)}\n`,
        'utf-8'
      );
      res.json({ ok: true, passwordSha256: nextHash });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to save password hash.',
      });
    }
  });

  const aiPreferencesFilePath = path.resolve(__dirname, 'src/data/aiPreferences.json');

  const sanitizeSavedProfiles = (raw: unknown) => {
    if (!Array.isArray(raw)) return [];
    const out: Array<{
      id: string;
      name: string;
      provider: 'gemini' | 'local' | 'openaiCompat';
      baseUrl: string;
      model: string;
    }> = [];
    for (const item of raw.slice(0, 20)) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const provider =
        rec.provider === 'local' || rec.provider === 'openaiCompat'
          ? rec.provider
          : 'gemini';
      const id = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim().slice(0, 80) : '';
      const name = typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim().slice(0, 80) : '';
      const baseUrl = typeof rec.baseUrl === 'string' ? rec.baseUrl.trim().slice(0, 300) : '';
      const model = typeof rec.model === 'string' ? rec.model.trim().slice(0, 160) : '';
      if (!id || !name) continue;
      out.push({ id, name, provider, baseUrl, model });
    }
    return out;
  };

  const DEFAULT_OPENAI_COMPAT_BASE_URL = 'https://api.cheaperinference.com/v1';
  const DEFAULT_OPENAI_COMPAT_MODEL = 'gpt-5.6-luna';

  const sanitizeAiPreferencesPayload = (raw: unknown) => {
    if (!raw || typeof raw !== 'object') return null;
    const rec = raw as Record<string, unknown>;
    const provider =
      rec.provider === 'gemini' ||
      rec.provider === 'local' ||
      rec.provider === 'openaiCompat'
        ? rec.provider
        : 'openaiCompat';
    const tempRaw =
      typeof rec.temperature === 'number' && Number.isFinite(rec.temperature)
        ? Math.max(0, Math.min(1.2, rec.temperature))
        : 0.45;
    return {
      provider,
      geminiModel:
        typeof rec.geminiModel === 'string' && rec.geminiModel.trim()
          ? rec.geminiModel.trim().slice(0, 120)
          : 'gemini-4-hydrogen',
      localBaseUrl:
        typeof rec.localBaseUrl === 'string' && rec.localBaseUrl.trim()
          ? rec.localBaseUrl.trim().slice(0, 300)
          : 'http://127.0.0.1:1234/v1',
      localModel:
        typeof rec.localModel === 'string' && rec.localModel.trim()
          ? rec.localModel.trim().slice(0, 160)
          : 'qwen/qwen3.8-27b:2',
      openaiBaseUrl:
        typeof rec.openaiBaseUrl === 'string' && rec.openaiBaseUrl.trim()
          ? rec.openaiBaseUrl.trim().slice(0, 300)
          : process.env.OPENAI_COMPAT_BASE_URL?.trim() || DEFAULT_OPENAI_COMPAT_BASE_URL,
      openaiModel:
        typeof rec.openaiModel === 'string' && rec.openaiModel.trim()
          ? rec.openaiModel.trim().slice(0, 160)
          : process.env.OPENAI_COMPAT_MODEL?.trim() || DEFAULT_OPENAI_COMPAT_MODEL,
      temperature: tempRaw,
      autoApplyOnGenerate:
        typeof rec.autoApplyOnGenerate === 'boolean' ? rec.autoApplyOnGenerate : true,
      savedProfiles: sanitizeSavedProfiles(rec.savedProfiles),
    };
  };

  const getOpenAiCompatApiKey = (reqKey?: unknown): string =>
    (typeof reqKey === 'string' ? reqKey.trim() : '') ||
    process.env.CHEAPER_INFERENCE_API_KEY?.trim() ||
    process.env.OPENAI_COMPAT_API_KEY?.trim() ||
    '';

  app.get('/api/ai/preferences', (_req: Request, res: Response) => {
    try {
      if (!fs.existsSync(aiPreferencesFilePath)) {
        res.json({ exists: false, preferences: null });
        return;
      }
      const parsed = JSON.parse(fs.readFileSync(aiPreferencesFilePath, 'utf-8'));
      const sanitized = sanitizeAiPreferencesPayload(parsed);
      res.json({ exists: Boolean(sanitized), preferences: sanitized });
    } catch {
      res.json({ exists: false, preferences: null });
    }
  });

  app.post('/api/ai/preferences', (req: Request, res: Response) => {
    const sanitized = sanitizeAiPreferencesPayload(req.body);
    if (!sanitized) {
      res.status(400).json({ error: 'Invalid AI preferences payload.' });
      return;
    }
    try {
      fs.writeFileSync(
        aiPreferencesFilePath,
        `${JSON.stringify(sanitized, null, 2)}\n`,
        'utf-8'
      );
      res.json({ ok: true, preferences: sanitized });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to save AI preferences.',
      });
    }
  });

  app.post('/api/ai/openai-models', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as { baseUrl?: unknown; apiKey?: unknown };
    const openAiKey = getOpenAiCompatApiKey(body.apiKey);
    if (!openAiKey) {
      res.status(422).json({
        error:
          'API key is not configured. Add CHEAPER_INFERENCE_API_KEY in Settings > Secrets, or enter an override API key in AI Preferences.',
      });
      return;
    }
    const rawBaseUrl =
      typeof body.baseUrl === 'string' && body.baseUrl.trim()
        ? body.baseUrl.trim()
        : process.env.OPENAI_COMPAT_BASE_URL?.trim() || DEFAULT_OPENAI_COMPAT_BASE_URL;

    let safeBaseUrl: string;
    try {
      safeBaseUrl = validateRemoteHttpsBaseUrl(rawBaseUrl);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Invalid OpenAI-compatible endpoint URL.',
      });
      return;
    }

    try {
      const upstreamRes = await fetch(`${safeBaseUrl}/models`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${openAiKey}`,
        },
      });
      if (!upstreamRes.ok) {
        const errPayload = (await upstreamRes.json().catch(() => null)) as {
          error?: { message?: string } | string;
        } | null;
        const errMsg =
          typeof errPayload?.error === 'string'
            ? errPayload.error
            : errPayload?.error?.message ||
              `Cloud server returned HTTP ${upstreamRes.status} from /models.`;
        const safeStatus =
          upstreamRes.status === 502 || upstreamRes.status === 503 || upstreamRes.status === 504
            ? 500
            : upstreamRes.status;
        res.status(safeStatus).json({ error: errMsg });
        return;
      }
      const json = (await upstreamRes.json()) as {
        data?: Array<{ id?: string }>;
        models?: Array<{ id?: string; name?: string }>;
      };
      const models = Array.isArray(json.data)
        ? json.data.map((m) => m.id).filter((id): id is string => Boolean(id))
        : Array.isArray(json.models)
        ? json.models.map((m) => m.id ?? m.name).filter((id): id is string => Boolean(id))
        : [];
      res.json({ models, resolvedBaseUrl: safeBaseUrl });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Could not reach cloud inference server.',
      });
    }
  });

  app.get('/api/ai/status', (_req: Request, res: Response) => {
    const defaultOpenAiBaseUrl =
      process.env.OPENAI_COMPAT_BASE_URL?.trim() || DEFAULT_OPENAI_COMPAT_BASE_URL;
    const defaultOpenAiModel =
      process.env.OPENAI_COMPAT_MODEL?.trim() || DEFAULT_OPENAI_COMPAT_MODEL;

    res.json({
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      openaiCompatConfigured: Boolean(getOpenAiCompatApiKey()),
      defaultOpenAiBaseUrl,
      defaultOpenAiModel,
    });
  });

  app.post('/api/ai/generate', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as AiGenerateBody;
    const provider = body.provider === 'openaiCompat' ? 'openaiCompat' : 'gemini';
    const systemPrompt =
      typeof body.systemPrompt === 'string' ? body.systemPrompt.slice(0, 40000) : '';
    const userPrompt =
      typeof body.userPrompt === 'string' ? body.userPrompt.slice(0, 40000) : '';
    const temperatureRaw =
      typeof body.temperature === 'number' && Number.isFinite(body.temperature)
        ? body.temperature
        : 0.45;
    const temperature = Math.max(0, Math.min(1.2, temperatureRaw));
    const referenceImage = parseReferenceImage(body.referenceImage);

    if (!userPrompt.trim()) {
      res.status(400).json({ error: 'Prompt text is required.' });
      return;
    }

    if (provider === 'gemini') {
      const apiKey = process.env.GEMINI_API_KEY?.trim();
      if (!apiKey) {
        // Note: Use 422 instead of 503 because Nginx proxy_intercept_errors rewrites 502/503/504 to 200 /warmup.html
        res.status(422).json({
          error:
            'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets or switch to Local AI (Ollama/LM Studio).',
        });
        return;
      }

      const requestedModel = typeof body.model === 'string' ? body.model.trim() : '';
      const model = ALLOWED_GEMINI_MODELS.has(requestedModel)
        ? requestedModel
        : DEFAULT_GEMINI_MODEL;

      try {
        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
        });
        const contents = referenceImage
          ? {
              parts: [
                {
                  inlineData: {
                    mimeType: referenceImage.mimeType,
                    data: referenceImage.data,
                  },
                },
                { text: userPrompt },
              ],
            }
          : userPrompt;
        const isGemini4 = model.startsWith('gemini-4-');
        const response = await ai.models.generateContent({
          model,
          contents,
          config: {
            systemInstruction: systemPrompt || undefined,
            ...(isGemini4
              ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
              : { temperature }),
            responseMimeType: 'application/json',
          },
        });
        const rawText = response.text ?? '';
        const { parsed, jsonText } = parseOrRepairJsonObject(rawText);
        if (!parsed) {
          res.status(422).json({
            error: 'Gemini returned an incomplete or non-JSON response. Please try a shorter prompt.',
            rawText,
          });
          return;
        }
        res.json({
          provider: 'gemini',
          model,
          data: parsed,
          rawText: jsonText,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gemini request failed.';
        res.status(500).json({ error: msg });
      }
      return;
    }

    // OpenAI-compatible remote HTTPS inference proxy
    const openAiKey = getOpenAiCompatApiKey(body.apiKey);
    if (!openAiKey) {
      res.status(422).json({
        error:
          'API key is not configured. Add CHEAPER_INFERENCE_API_KEY in Settings > Secrets, or enter an override API key in AI Preferences.',
      });
      return;
    }

    const rawBaseUrl =
      typeof body.customBaseUrl === 'string' && body.customBaseUrl.trim()
        ? body.customBaseUrl.trim()
        : process.env.OPENAI_COMPAT_BASE_URL?.trim() || DEFAULT_OPENAI_COMPAT_BASE_URL;

    let safeBaseUrl: string;
    try {
      safeBaseUrl = validateRemoteHttpsBaseUrl(rawBaseUrl);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Invalid OpenAI-compatible endpoint URL.',
      });
      return;
    }

    const model =
      typeof body.model === 'string' && body.model.trim()
        ? body.model.trim().slice(0, 120)
        : process.env.OPENAI_COMPAT_MODEL?.trim() || DEFAULT_OPENAI_COMPAT_MODEL;

    try {
      const buildUpstreamBody = (withResponseFormat: boolean, withImage: boolean) => {
        const userMessageContent =
          withImage && referenceImage
            ? [
                {
                  type: 'image_url',
                  image_url: {
                    url: `data:${referenceImage.mimeType};base64,${referenceImage.data}`,
                  },
                },
                { type: 'text', text: userPrompt },
              ]
            : userPrompt;
        return JSON.stringify({
          model,
          temperature,
          ...(withResponseFormat ? { response_format: { type: 'json_object' } } : {}),
          messages: [
            ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
            { role: 'user', content: userMessageContent },
          ],
        });
      };

      let upstreamRes = await fetch(`${safeBaseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openAiKey}`,
        },
        body: buildUpstreamBody(true, Boolean(referenceImage)),
      });

      if (upstreamRes.status === 400 || upstreamRes.status === 422) {
        upstreamRes = await fetch(`${safeBaseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${openAiKey}`,
          },
          body: buildUpstreamBody(false, false),
        });
      }

      const payload = (await upstreamRes.json().catch(() => null)) as
        | {
            error?: { message?: string } | string;
            choices?: Array<{ message?: { content?: string } }>;
          }
        | null;

      if (!upstreamRes.ok) {
        const safeStatus =
          upstreamRes.status === 502 || upstreamRes.status === 503 || upstreamRes.status === 504
            ? 500
            : upstreamRes.status;
        const errMsg =
          typeof payload?.error === 'string'
            ? payload.error
            : payload?.error?.message ||
              `Upstream inference returned status ${upstreamRes.status}.`;
        res.status(safeStatus).json({
          error: errMsg,
        });
        return;
      }

      const content = payload?.choices?.[0]?.message?.content ?? '';
      const { parsed, jsonText } = parseOrRepairJsonObject(content);
      if (!parsed) {
        res.status(422).json({
          error: 'Inference provider returned invalid or incomplete JSON.',
          rawText: content,
        });
        return;
      }

      res.json({
        provider: 'openaiCompat',
        model,
        data: parsed,
        rawText: jsonText,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'OpenAI-compatible request failed.';
      res.status(500).json({ error: msg });
    }
  });

  const driveInboxDir = path.resolve(__dirname, 'public/assets/aistudio/drive-inbox');
  const DRIVE_FILE_ID_RE = /^[a-zA-Z0-9_-]{8,128}$/;
  const MAX_DRIVE_IMPORT_BYTES = 15 * 1024 * 1024;

  const sanitizeDriveFilename = (rawName: string, fallbackId: string): string => {
    const base = path.basename(rawName || '').replace(/[\0/\\:*?"<>|]/g, '_').trim();
    const cleaned = base.replace(/^\.+/, '');
    if (!cleaned) return `drive-file-${fallbackId.slice(0, 12)}.txt`;
    return cleaned.slice(0, 180);
  };

  app.get('/api/drive/inbox', (_req: Request, res: Response) => {
    try {
      if (!fs.existsSync(driveInboxDir)) {
        res.json({ files: [] });
        return;
      }
      const entries = fs.readdirSync(driveInboxDir, { withFileTypes: true });
      const files = entries
        .filter((e) => e.isFile())
        .map((e) => {
          const fullPath = path.join(driveInboxDir, e.name);
          const stat = fs.statSync(fullPath);
          return {
            name: e.name,
            bytes: stat.size,
            modifiedAt: stat.mtime.toISOString(),
          };
        })
        .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
      res.json({ files });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to list workspace inbox.',
      });
    }
  });

  app.post('/api/drive/import', async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ') || authHeader.length < 20) {
      res.status(401).json({ error: 'Missing Google Drive access token.' });
      return;
    }

    const body = (req.body ?? {}) as { fileIds?: unknown };
    if (!Array.isArray(body.fileIds) || body.fileIds.length === 0) {
      res.status(400).json({ error: 'Select at least one Google Drive file to import.' });
      return;
    }

    const fileIds = body.fileIds
      .filter((id): id is string => typeof id === 'string' && DRIVE_FILE_ID_RE.test(id))
      .slice(0, 20);

    if (fileIds.length === 0) {
      res.status(400).json({ error: 'No valid Google Drive file IDs were provided.' });
      return;
    }

    fs.mkdirSync(driveInboxDir, { recursive: true });

    const imported: Array<{ id: string; name: string; savedAs: string; bytes: number }> = [];
    const errors: Array<{ id: string; error: string }> = [];

    for (const fileId of fileIds) {
      try {
        const metaUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
          fileId
        )}?fields=id,name,mimeType,size&supportsAllDrives=true`;
        const metaRes = await fetch(metaUrl, {
          headers: { Authorization: authHeader },
        });
        if (metaRes.status === 401) {
          res.status(401).json({ error: 'Google Drive session expired. Please sign in again.' });
          return;
        }
        if (!metaRes.ok) {
          errors.push({ id: fileId, error: `Could not read metadata (${metaRes.status}).` });
          continue;
        }
        const meta = (await metaRes.json()) as {
          id?: string;
          name?: string;
          mimeType?: string;
          size?: string;
        };
        if (meta.mimeType === 'application/vnd.google-apps.folder') {
          errors.push({ id: fileId, error: 'Folders cannot be imported directly; open the folder and select files inside.' });
          continue;
        }
        const declaredSize = meta.size ? Number(meta.size) : 0;
        if (Number.isFinite(declaredSize) && declaredSize > MAX_DRIVE_IMPORT_BYTES) {
          errors.push({ id: fileId, error: `${meta.name ?? fileId} exceeds the 15 MB import limit.` });
          continue;
        }

        const isGoogleDoc = meta.mimeType === 'application/vnd.google-apps.document';
        const downloadUrl = isGoogleDoc
          ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
              fileId
            )}/export?mimeType=text/plain`
          : `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
              fileId
            )}?alt=media&supportsAllDrives=true`;

        const fileRes = await fetch(downloadUrl, {
          headers: { Authorization: authHeader },
        });
        if (!fileRes.ok) {
          errors.push({
            id: fileId,
            error: `Could not download ${meta.name ?? fileId} (${fileRes.status}).`,
          });
          continue;
        }

        const buf = Buffer.from(await fileRes.arrayBuffer());
        if (buf.byteLength > MAX_DRIVE_IMPORT_BYTES) {
          errors.push({ id: fileId, error: `${meta.name ?? fileId} exceeds the 15 MB import limit.` });
          continue;
        }

        const rawName = meta.name || `drive-file-${fileId.slice(0, 12)}`;
        const safeName = sanitizeDriveFilename(
          isGoogleDoc && !/\.[a-z0-9]+$/i.test(rawName) ? `${rawName}.txt` : rawName,
          fileId
        );
        const targetPath = path.resolve(driveInboxDir, safeName);
        if (!targetPath.startsWith(driveInboxDir + path.sep)) {
          errors.push({ id: fileId, error: 'Unsafe destination filename rejected.' });
          continue;
        }

        fs.writeFileSync(targetPath, buf);
        imported.push({
          id: fileId,
          name: rawName,
          savedAs: safeName,
          bytes: buf.byteLength,
        });
      } catch (err) {
        errors.push({
          id: fileId,
          error: err instanceof Error ? err.message : 'Unexpected import error.',
        });
      }
    }

    res.json({ imported, errors });
  });

  const httpServer = http.createServer(app);
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Maker studio server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();

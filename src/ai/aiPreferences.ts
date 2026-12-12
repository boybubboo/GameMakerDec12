import { useCallback, useEffect, useState } from 'react';
import type { AiReferenceImage } from './studioBridge';

export type AiProviderKind = 'gemini' | 'local' | 'openaiCompat';

export interface SavedAiProfile {
  id: string;
  name: string;
  provider: AiProviderKind;
  baseUrl: string;
  model: string;
}

export interface AiPreferences {
  provider: AiProviderKind;
  geminiModel: string;
  localBaseUrl: string;
  localModel: string;
  openaiBaseUrl: string;
  openaiModel: string;
  openaiApiKey: string;
  temperature: number;
  autoApplyOnGenerate: boolean;
  savedProfiles: SavedAiProfile[];
}

export interface AiProviderServerStatus {
  geminiConfigured: boolean;
  openaiCompatConfigured: boolean;
  defaultOpenAiBaseUrl: string;
  defaultOpenAiModel: string;
}

export const AI_PREFERENCES_STORAGE_KEY = 'maker.aiPreferences.v1';
const AI_PREFERENCES_LUNA_MIGRATION_KEY = 'maker.aiPreferences.migratedLuna.v1';

export const DEFAULT_CHEAPER_INFERENCE_BASE_URL = 'https://api.cheaperinference.com/v1';
export const DEFAULT_CHEAPER_INFERENCE_MODEL = 'gpt-5.6-luna';

export const DEFAULT_SAVED_PROFILES: SavedAiProfile[] = [
  {
    id: 'preset-cheaperinference',
    name: 'CheaperInference Cloud (Default)',
    provider: 'openaiCompat',
    baseUrl: DEFAULT_CHEAPER_INFERENCE_BASE_URL,
    model: DEFAULT_CHEAPER_INFERENCE_MODEL,
  },
  {
    id: 'preset-lmstudio',
    name: 'LM Studio (Local)',
    provider: 'local',
    baseUrl: 'http://127.0.0.1:1234/v1',
    model: 'qwen/qwen3.8-27b:2',
  },
];

export const DEFAULT_AI_PREFERENCES: AiPreferences = {
  provider: 'openaiCompat',
  geminiModel: 'gemini-4-hydrogen',
  localBaseUrl: 'http://127.0.0.1:1234/v1',
  localModel: 'qwen/qwen3.8-27b:2',
  openaiBaseUrl: DEFAULT_CHEAPER_INFERENCE_BASE_URL,
  openaiModel: DEFAULT_CHEAPER_INFERENCE_MODEL,
  openaiApiKey: '',
  temperature: 0.45,
  autoApplyOnGenerate: true,
  savedProfiles: DEFAULT_SAVED_PROFILES,
};

function sanitizeSavedProfiles(raw: unknown): SavedAiProfile[] {
  if (!Array.isArray(raw)) return [...DEFAULT_SAVED_PROFILES];
  const list: SavedAiProfile[] = [];
  for (const item of raw.slice(0, 20)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<SavedAiProfile>;
    const provider: AiProviderKind =
      rec.provider === 'local' || rec.provider === 'openaiCompat'
        ? rec.provider
        : 'gemini';
    const id = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : '';
    const name = typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim() : '';
    const baseUrl = typeof rec.baseUrl === 'string' ? rec.baseUrl.trim() : '';
    const model = typeof rec.model === 'string' ? rec.model.trim() : '';
    if (!id || !name) continue;
    list.push({ id, name, provider, baseUrl, model });
  }
  return list;
}

export function sanitizeAiPreferences(raw: unknown): AiPreferences {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_AI_PREFERENCES, savedProfiles: [...DEFAULT_SAVED_PROFILES] };
  }
  const parsed = raw as Partial<AiPreferences>;
  const provider: AiProviderKind =
    parsed.provider === 'gemini' ||
    parsed.provider === 'local' ||
    parsed.provider === 'openaiCompat'
      ? parsed.provider
      : DEFAULT_AI_PREFERENCES.provider;
  const temp =
    typeof parsed.temperature === 'number' && Number.isFinite(parsed.temperature)
      ? Math.max(0, Math.min(1.2, parsed.temperature))
      : DEFAULT_AI_PREFERENCES.temperature;

  return {
    provider,
    geminiModel:
      typeof parsed.geminiModel === 'string' && parsed.geminiModel.trim()
        ? parsed.geminiModel.trim()
        : DEFAULT_AI_PREFERENCES.geminiModel,
    localBaseUrl:
      typeof parsed.localBaseUrl === 'string' && parsed.localBaseUrl.trim()
        ? parsed.localBaseUrl.trim()
        : DEFAULT_AI_PREFERENCES.localBaseUrl,
    localModel:
      typeof parsed.localModel === 'string' && parsed.localModel.trim()
        ? parsed.localModel.trim()
        : DEFAULT_AI_PREFERENCES.localModel,
    openaiBaseUrl:
      typeof parsed.openaiBaseUrl === 'string' && parsed.openaiBaseUrl.trim()
        ? parsed.openaiBaseUrl.trim()
        : DEFAULT_AI_PREFERENCES.openaiBaseUrl,
    openaiModel:
      typeof parsed.openaiModel === 'string' && parsed.openaiModel.trim()
        ? parsed.openaiModel.trim()
        : DEFAULT_AI_PREFERENCES.openaiModel,
    openaiApiKey:
      typeof parsed.openaiApiKey === 'string'
        ? parsed.openaiApiKey.trim()
        : DEFAULT_AI_PREFERENCES.openaiApiKey,
    temperature: temp,
    autoApplyOnGenerate:
      typeof parsed.autoApplyOnGenerate === 'boolean'
        ? parsed.autoApplyOnGenerate
        : DEFAULT_AI_PREFERENCES.autoApplyOnGenerate,
    savedProfiles:
      parsed.savedProfiles !== undefined
        ? sanitizeSavedProfiles(parsed.savedProfiles)
        : [...DEFAULT_SAVED_PROFILES],
  };
}

export function loadAiPreferences(): AiPreferences {
  try {
    const raw = localStorage.getItem(AI_PREFERENCES_STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_AI_PREFERENCES, savedProfiles: [...DEFAULT_SAVED_PROFILES] };
    }
    const sanitized = sanitizeAiPreferences(JSON.parse(raw));
    if (!localStorage.getItem(AI_PREFERENCES_LUNA_MIGRATION_KEY)) {
      let changed = false;
      if (
        sanitized.openaiBaseUrl.replace(/\/+$/, '') === DEFAULT_CHEAPER_INFERENCE_BASE_URL &&
        sanitized.openaiModel === 'gpt-4o-mini'
      ) {
        sanitized.openaiModel = DEFAULT_CHEAPER_INFERENCE_MODEL;
        changed = true;
      }
      const nextProfiles = sanitized.savedProfiles.map((p) => {
        if (
          p.id === 'preset-cheaperinference' &&
          p.baseUrl.replace(/\/+$/, '') === DEFAULT_CHEAPER_INFERENCE_BASE_URL &&
          p.model === 'gpt-4o-mini'
        ) {
          changed = true;
          return {
            ...p,
            name: 'CheaperInference Cloud (Default)',
            model: DEFAULT_CHEAPER_INFERENCE_MODEL,
          };
        }
        return p;
      });
      sanitized.savedProfiles = nextProfiles;
      try {
        localStorage.setItem(AI_PREFERENCES_LUNA_MIGRATION_KEY, '1');
        if (changed) {
          localStorage.setItem(AI_PREFERENCES_STORAGE_KEY, JSON.stringify(sanitized));
        }
      } catch {
        // ignore storage quota errors
      }
    }
    return sanitized;
  } catch {
    return { ...DEFAULT_AI_PREFERENCES, savedProfiles: [...DEFAULT_SAVED_PROFILES] };
  }
}

export function saveAiPreferences(prefs: AiPreferences): void {
  try {
    localStorage.setItem(AI_PREFERENCES_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}

const listeners = new Set<() => void>();
let serverSyncTimer: ReturnType<typeof setTimeout> | null = null;
let hasHydratedFromServer = false;
let hasLocalMutationBeforeHydration = false;

export async function saveAiPreferencesToServer(
  prefs: AiPreferences
): Promise<AiPreferences> {
  const sanitized = sanitizeAiPreferences(prefs);
  saveAiPreferences(sanitized);
  try {
    const { openaiApiKey: localOverrideKey, ...serverSafePrefs } = sanitized;
    const res = await fetch('/api/ai/preferences', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(serverSafePrefs),
    });
    if (res.ok) {
      const json = (await res.json().catch(() => null)) as {
        preferences?: unknown;
      } | null;
      if (json?.preferences) {
        const confirmed = sanitizeAiPreferences({
          ...(json.preferences as Record<string, unknown>),
          openaiApiKey: localOverrideKey,
        });
        saveAiPreferences(confirmed);
        return confirmed;
      }
    }
  } catch {
    // Keep localStorage copy even if offline
  }
  return sanitized;
}

function scheduleServerSave(prefs: AiPreferences): void {
  if (serverSyncTimer) {
    clearTimeout(serverSyncTimer);
  }
  serverSyncTimer = setTimeout(() => {
    serverSyncTimer = null;
    void saveAiPreferencesToServer(prefs);
  }, 450);
}

export async function hydrateAiPreferencesFromServer(): Promise<AiPreferences | null> {
  if (hasHydratedFromServer) return null;
  hasHydratedFromServer = true;
  try {
    const res = await fetch('/api/ai/preferences');
    if (!res.ok) return null;
    const json = (await res.json()) as {
      exists?: boolean;
      preferences?: unknown;
    };
    if (json.exists && json.preferences && !hasLocalMutationBeforeHydration) {
      const existingLocal = loadAiPreferences();
      const merged = sanitizeAiPreferences({
        ...(json.preferences as Record<string, unknown>),
        openaiApiKey: existingLocal.openaiApiKey,
      });
      saveAiPreferences(merged);
      listeners.forEach((cb) => cb());
      return merged;
    }
    if (!json.exists) {
      const hasLocal = Boolean(localStorage.getItem(AI_PREFERENCES_STORAGE_KEY));
      if (hasLocal) {
        await saveAiPreferencesToServer(loadAiPreferences());
      }
    }
  } catch {
    // ignore network failure during initial hydration
  }
  return null;
}

export function updateAiPreferencesGlobal(patch: Partial<AiPreferences>): AiPreferences {
  hasLocalMutationBeforeHydration = true;
  const next = sanitizeAiPreferences({ ...loadAiPreferences(), ...patch });
  saveAiPreferences(next);
  scheduleServerSave(next);
  listeners.forEach((cb) => cb());
  return next;
}

export function useAiPreferences(): [
  AiPreferences,
  (patch: Partial<AiPreferences>) => void,
  () => void,
  () => Promise<AiPreferences>
] {
  const [prefs, setPrefs] = useState<AiPreferences>(() => loadAiPreferences());

  useEffect(() => {
    const sync = () => setPrefs(loadAiPreferences());
    listeners.add(sync);
    void hydrateAiPreferencesFromServer();
    return () => {
      listeners.delete(sync);
    };
  }, []);

  const update = useCallback((patch: Partial<AiPreferences>) => {
    const next = updateAiPreferencesGlobal(patch);
    setPrefs(next);
  }, []);

  const reset = useCallback(() => {
    hasLocalMutationBeforeHydration = true;
    const fresh = {
      ...DEFAULT_AI_PREFERENCES,
      savedProfiles: [...DEFAULT_SAVED_PROFILES],
    };
    saveAiPreferences(fresh);
    void saveAiPreferencesToServer(fresh);
    setPrefs(fresh);
    listeners.forEach((cb) => cb());
  }, []);

  const saveNow = useCallback(async () => {
    const current = loadAiPreferences();
    const saved = await saveAiPreferencesToServer(current);
    setPrefs(saved);
    listeners.forEach((cb) => cb());
    return saved;
  }, []);

  return [prefs, update, reset, saveNow];
}

export const AI_CONFIG_FILE_NAME = 'maker-ai-config.json';
const MAX_CONFIG_FILE_BYTES = 256 * 1024;

export async function exportAiPreferencesConfigFile(
  prefs: AiPreferences
): Promise<'saved-picker' | 'downloaded'> {
  const sanitized = sanitizeAiPreferences(prefs);
  const payload = JSON.stringify(
    {
      version: 1,
      exportedAt: new Date().toISOString(),
      ...sanitized,
    },
    null,
    2
  );

  // Use native save picker when available outside cross-origin iframes
  const win = window as unknown as {
    showSaveFilePicker?: (opts: {
      suggestedName: string;
      types: Array<{ description: string; accept: Record<string, string[]> }>;
    }) => Promise<{
      createWritable: () => Promise<{
        write: (data: string) => Promise<void>;
        close: () => Promise<void>;
      }>;
    }>;
  };
  const inIframe = (() => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  })();

  if (!inIframe && typeof win.showSaveFilePicker === 'function') {
    try {
      const handle = await win.showSaveFilePicker({
        suggestedName: AI_CONFIG_FILE_NAME,
        types: [
          {
            description: 'Maker AI Config (JSON)',
            accept: { 'application/json': ['.json'] },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(`${payload}\n`);
      await writable.close();
      return 'saved-picker';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      // Fall back to standard browser download
    }
  }

  const blob = new Blob([`${payload}\n`], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = AI_CONFIG_FILE_NAME;
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return 'downloaded';
}

export async function parseAiPreferencesConfigFile(
  file: File,
  currentPrefs: AiPreferences
): Promise<AiPreferences> {
  if (file.size > MAX_CONFIG_FILE_BYTES) {
    throw new Error('Config file is too large (max 256 KB).');
  }
  const text = (await file.text()).trim();
  if (!text) {
    throw new Error('Selected config file is empty.');
  }

  if (text.startsWith('{')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error('Could not parse JSON config file.');
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Config file must contain a JSON object.');
    }
    const rec = parsed as Record<string, unknown>;
    const candidate: Record<string, unknown> = {
      ...currentPrefs,
      ...rec,
    };
    // Also accept simple flat key aliases if hand-authored
    if (typeof rec.apiKey === 'string' && !rec.openaiApiKey) {
      candidate.openaiApiKey = rec.apiKey;
    }
    if (typeof rec.baseUrl === 'string' && !rec.openaiBaseUrl) {
      candidate.openaiBaseUrl = rec.baseUrl;
    }
    if (typeof rec.model === 'string' && !rec.openaiModel) {
      candidate.openaiModel = rec.model;
    }
    return sanitizeAiPreferences(candidate);
  }

  // Fallback: parse .env-style KEY=VALUE file
  const envMap: Record<string, string> = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (key) envMap[key] = val;
  }

  const envApiKey =
    envMap.CHEAPER_INFERENCE_API_KEY || envMap.OPENAI_COMPAT_API_KEY || '';
  const envBaseUrl = envMap.OPENAI_COMPAT_BASE_URL || '';
  const envModel = envMap.OPENAI_COMPAT_MODEL || '';

  if (!envApiKey && !envBaseUrl && !envModel) {
    throw new Error(
      'File did not contain Maker AI config JSON or CHEAPER_INFERENCE_API_KEY entries.'
    );
  }

  return sanitizeAiPreferences({
    ...currentPrefs,
    provider: 'openaiCompat',
    ...(envApiKey ? { openaiApiKey: envApiKey } : {}),
    ...(envBaseUrl ? { openaiBaseUrl: envBaseUrl } : {}),
    ...(envModel ? { openaiModel: envModel } : {}),
  });
}

export function validateLocalAiBaseUrl(rawUrl: string): string {
  let trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (trimmed && !/^https?:\/\//i.test(trimmed)) {
    if (/^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(\/|$)/i.test(trimmed)) {
      trimmed = `http://${trimmed}`;
    } else {
      trimmed = `https://${trimmed}`;
    }
  }
  const parsed = new URL(trimmed);
  const host = parsed.hostname.toLowerCase();
  const isLoopback =
    host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';

  if (parsed.protocol === 'http:') {
    if (!isLoopback) {
      throw new Error(
        'Plain http:// Local AI only allows localhost or 127.0.0.1. For tunneled LM Studio or remote servers, use https://.'
      );
    }
  } else if (parsed.protocol !== 'https:') {
    throw new Error('Local AI URL must use http:// (localhost/127.0.0.1) or https://.');
  }

  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  if (!cleanPath || cleanPath === '/') {
    return `${parsed.origin}/v1`;
  }
  return `${parsed.origin}${cleanPath}`;
}

function getLoopbackFallbackUrl(baseUrl: string): string | null {
  try {
    const parsed = new URL(baseUrl);
    if (parsed.protocol !== 'http:') return null;
    if (parsed.hostname === '127.0.0.1') {
      parsed.hostname = 'localhost';
      return parsed.toString().replace(/\/+$/, '');
    }
    if (parsed.hostname.toLowerCase() === 'localhost') {
      parsed.hostname = '127.0.0.1';
      return parsed.toString().replace(/\/+$/, '');
    }
    return null;
  } catch {
    return null;
  }
}

function isLikelyNetworkFetchError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return (
    err.name === 'TypeError' ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('load failed') ||
    msg.includes('err_connection_refused')
  );
}

function formatLocalNetworkError(baseUrl: string, err: unknown): Error {
  if (!isLikelyNetworkFetchError(err)) {
    return err instanceof Error ? err : new Error('Could not reach local AI server.');
  }
  const inIframe =
    typeof window !== 'undefined' &&
    (() => {
      try {
        return window.self !== window.top;
      } catch {
        return true;
      }
    })();
  const isHttpsPage =
    typeof window !== 'undefined' && window.location.protocol === 'https:';

  const hints = [
    `Could not connect to ${baseUrl} from the browser ("Failed to fetch").`,
    '1) In LM Studio (Developer -> Server Settings): click "Start Server" and turn "Enable CORS" ON.',
  ];
  if (isHttpsPage && inIframe) {
    hints.push(
      '2) Embedded HTTPS previews block http://127.0.0.1 inside an iframe: open this app in a standalone Chrome tab (and allow Local Network Access), OR paste an https:// tunnel URL (cloudflared / ngrok).'
    );
  } else if (isHttpsPage) {
    hints.push(
      '2) In Chrome, click the site settings icon in the address bar and allow "Local network access" (or use an https:// tunnel like cloudflared / ngrok; Safari/Firefox block http://127.0.0.1 from https:// pages).'
    );
  }
  return new Error(hints.join(' '));
}

export async function probeLocalAiServer(
  baseUrl: string
): Promise<{ models: string[]; resolvedBaseUrl: string }> {
  const safeBase = validateLocalAiBaseUrl(baseUrl);
  const candidates = [safeBase];
  const altBase = getLoopbackFallbackUrl(safeBase);
  if (altBase) candidates.push(altBase);

  let lastErr: unknown = null;
  for (const candidate of candidates) {
    try {
      const res = await fetch(`${candidate}/models`, { method: 'GET' });
      if (!res.ok) {
        throw new Error(`Local AI server returned HTTP ${res.status}`);
      }
      const json = (await res.json()) as {
        data?: Array<{ id?: string }>;
        models?: Array<{ name?: string; id?: string }>;
      };
      const models = Array.isArray(json.data)
        ? json.data.map((m) => m.id).filter((id): id is string => Boolean(id))
        : Array.isArray(json.models)
        ? json.models.map((m) => m.id ?? m.name).filter((id): id is string => Boolean(id))
        : [];
      return { models, resolvedBaseUrl: candidate };
    } catch (err) {
      lastErr = err;
      if (!isLikelyNetworkFetchError(err)) {
        throw err;
      }
    }
  }
  throw formatLocalNetworkError(safeBase, lastErr);
}

export async function fetchLocalAiModels(baseUrl: string): Promise<string[]> {
  const { models } = await probeLocalAiServer(baseUrl);
  return models;
}

export async function fetchCloudAiModels(
  baseUrl: string,
  apiKey?: string
): Promise<{ models: string[]; resolvedBaseUrl: string }> {
  const res = await fetch('/api/ai/openai-models', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ baseUrl: baseUrl.trim(), apiKey: apiKey?.trim() }),
  });
  const json = (await res.json().catch(() => null)) as {
    error?: string;
    models?: string[];
    resolvedBaseUrl?: string;
  } | null;
  if (!res.ok) {
    throw new Error(json?.error || `Cloud server returned HTTP ${res.status}.`);
  }
  return {
    models: Array.isArray(json?.models) ? json.models : [],
    resolvedBaseUrl: json?.resolvedBaseUrl || baseUrl.trim(),
  };
}

export async function fetchAiProviderStatus(): Promise<AiProviderServerStatus> {
  const res = await fetch('/api/ai/status');
  if (!res.ok) {
    throw new Error('Could not reach Maker AI server.');
  }
  return (await res.json()) as AiProviderServerStatus;
}

function repairTruncatedJsonClient(raw: string): string {
  const firstBrace = raw.indexOf('{');
  if (firstBrace < 0) return raw;
  let text = raw.slice(firstBrace).trim();

  const stack: ('{' | '[')[] = [];
  let inString = false;
  let escaped = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '{' || ch === '[') {
      stack.push(ch);
    } else if (ch === '}') {
      if (stack.length > 0 && stack[stack.length - 1] === '{') stack.pop();
    } else if (ch === ']') {
      if (stack.length > 0 && stack[stack.length - 1] === '[') stack.pop();
    }
  }

  if (inString) {
    if (escaped) text = text.slice(0, -1);
    text += '"';
  }

  text = text.replace(/,\s*$/, '');
  text = text.replace(/,\s*"[^"]*"\s*:\s*$/, '');
  text = text.replace(/\{\s*"[^"]*"\s*:\s*$/, '{');
  text = text.replace(/,\s*"[^"]*"\s*$/, '');
  text = text.replace(/\{\s*"[^"]*"\s*$/, '{');
  text = text.replace(/:\s*[+-]?(?:\d+\.?\d*|\.\d+)?\s*$/, ': 0');
  text = text.replace(/:\s*(?:tru|tr|t|fals|fal|fa|f|nul|nu|n)\s*$/, ': null');
  text = text.replace(/,\s*$/, '');

  while (stack.length > 0) {
    const open = stack.pop();
    text += open === '{' ? '}' : ']';
  }

  text = text.replace(/,\s*([}\]])/g, '$1');
  return text;
}

export function extractJsonObjectFromText(raw: string): Record<string, unknown> {
  const withoutThinking = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const trimmed = withoutThinking.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  const slice =
    firstBrace >= 0 && lastBrace > firstBrace
      ? candidate.slice(firstBrace, lastBrace + 1)
      : candidate;

  try {
    const parsed = JSON.parse(slice) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Fallback to trailing-comma & truncated JSON repair
  }

  const cleanedSlice = slice.replace(/,\s*([}\]])/g, '$1');
  try {
    const parsed = JSON.parse(cleanedSlice) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Fallback to full bracket closure repair
  }

  const repaired = repairTruncatedJsonClient(candidate);
  const parsed = JSON.parse(repaired) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('AI response did not contain a valid JSON object.');
  }
  return parsed as Record<string, unknown>;
}

export async function runContextualAiGeneration(params: {
  prefs: AiPreferences;
  systemPrompt: string;
  userPrompt: string;
  referenceImage?: AiReferenceImage | null;
}): Promise<{ data: Record<string, unknown>; rawText: string; modelUsed: string }> {
  const { prefs, systemPrompt, userPrompt, referenceImage } = params;

  if (prefs.provider === 'local') {
    const safeBase = validateLocalAiBaseUrl(prefs.localBaseUrl);
    const model = prefs.localModel.trim() || 'qwen2.5:14b';

    const requestBody = (withResponseFormat: boolean, withImage: boolean) => {
      const userContent =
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
        temperature: prefs.temperature,
        ...(withResponseFormat ? { response_format: { type: 'json_object' } } : {}),
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userContent },
        ],
      });
    };

    const sendLocalChat = async (targetBase: string): Promise<Response> => {
      let res = await fetch(`${targetBase}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: requestBody(true, Boolean(referenceImage)),
      });

      if (res.status === 400 || res.status === 422) {
        res = await fetch(`${targetBase}/chat/completions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: requestBody(false, false),
        });
      }
      return res;
    };

    const candidates = [safeBase];
    const altBase = getLoopbackFallbackUrl(safeBase);
    if (altBase) candidates.push(altBase);

    let res: Response | null = null;
    let lastErr: unknown = null;
    for (const candidate of candidates) {
      try {
        res = await sendLocalChat(candidate);
        break;
      } catch (err) {
        lastErr = err;
        if (!isLikelyNetworkFetchError(err)) throw err;
      }
    }
    if (!res) {
      throw formatLocalNetworkError(safeBase, lastErr);
    }

    const payload = (await res.json().catch(() => null)) as
      | {
          error?: { message?: string } | string;
          choices?: Array<{ message?: { content?: string } }>;
        }
      | null;

    if (!res.ok) {
      const errMsg =
        typeof payload?.error === 'string'
          ? payload.error
          : payload?.error?.message || `Local AI returned status ${res.status}.`;
      throw new Error(errMsg);
    }

    const content = payload?.choices?.[0]?.message?.content ?? '';
    const data = extractJsonObjectFromText(content);
    return {
      data,
      rawText: JSON.stringify(data, null, 2),
      modelUsed: model,
    };
  }

  const endpointRes = await fetch('/api/ai/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      provider: prefs.provider,
      model: prefs.provider === 'gemini' ? prefs.geminiModel : prefs.openaiModel,
      customBaseUrl: prefs.provider === 'openaiCompat' ? prefs.openaiBaseUrl : undefined,
      apiKey: prefs.provider === 'openaiCompat' ? prefs.openaiApiKey : undefined,
      systemPrompt,
      userPrompt,
      temperature: prefs.temperature,
      ...(referenceImage
        ? {
            referenceImage: {
              mimeType: referenceImage.mimeType,
              data: referenceImage.data,
            },
          }
        : {}),
    }),
  });

  const rawBody = await endpointRes.text().catch(() => '');
  let payload: {
    error?: string;
    data?: Record<string, unknown>;
    rawText?: string;
    model?: string;
  } | null = null;

  if (rawBody) {
    try {
      payload = JSON.parse(rawBody);
    } catch {
      payload = null;
    }
  }

  if (!payload?.data && payload?.rawText) {
    try {
      payload.data = extractJsonObjectFromText(payload.rawText);
    } catch {
      // Keep original error handling below
    }
  }

  if (!endpointRes.ok || !payload?.data) {
    if (!payload && rawBody.trim().startsWith('<')) {
      throw new Error('AI server connection timed out or is warming up. Please try again.');
    }
    throw new Error(
      payload?.error ||
        `AI request failed${endpointRes.status && endpointRes.status !== 200 ? ` (${endpointRes.status})` : ': invalid response payload'}.`
    );
  }

  return {
    data: payload.data,
    rawText: payload.rawText ?? JSON.stringify(payload.data, null, 2),
    modelUsed:
      payload.model ||
      (prefs.provider === 'gemini' ? prefs.geminiModel : prefs.openaiModel),
  };
}

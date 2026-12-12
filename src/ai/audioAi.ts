import type { MakerStore } from '../store/useMakerStore';
import type {
  AudioAssetKind,
  AudioBeatSignature,
  AudioCategory,
  AudioClipMeta,
  AudioFadeCurve,
  AudioMusicCategory,
  AudioSfxCategory,
} from '../types/maker';
import { AudioEngine } from '../utils/audio/audio';
import {
  analyzeAudioSignalForCleanup,
  type AudioSignalProfile,
} from '../utils/audio/audioDsp';
import {
  applyVariationToSynthPatch,
  renderSynthPatchToBuffer,
  sanitizeSynthPatchSpec,
  type SynthPatchSpec,
} from '../utils/audio/audioSynthPatch';
import { saveAudioRecord } from '../utils/audio/audioVault';
import { loadAiPreferences, runContextualAiGeneration } from './aiPreferences';
import {
  applyAudioScoreToStore,
  buildAudioScoreSnapshot,
} from './appliers/audioStudio';
import { buildContextualAiPrompts } from './contextPacks';

const VALID_SFX_CATEGORIES: readonly AudioSfxCategory[] = [
  'jump',
  'hit',
  'pickup',
  'magic',
  'impact',
  'ui',
  'environment',
  'custom',
];

const VALID_MUSIC_CATEGORIES: readonly AudioMusicCategory[] = [
  'adventure',
  'battle',
  'victory',
  'calm',
  'mystery',
  'tense',
  'custom',
];

export interface GeneratedSynthResult {
  clips: AudioClipMeta[];
  spec: SynthPatchSpec;
  modelUsed: string;
}

export async function generateSynthPatchWithAi(params: {
  prompt: string;
  retroMode?: boolean;
  variations?: 1 | 3;
}): Promise<GeneratedSynthResult> {
  const { prompt, retroMode = false, variations = 1 } = params;
  const cleanPrompt = prompt.trim();
  if (!cleanPrompt) {
    throw new Error('Describe the sound effect or stinger you want to synthesize.');
  }

  const prefs = loadAiPreferences();
  const systemPrompt = `You are an expert game sound designer & Web Audio DSP patch architect.
Convert the user's description into a rich multi-layered Web Audio synthesizer patch JSON object using oscillators, FM synthesis, and colored noise bursts with filters and envelopes.
STRICT RULES:
- Return ONLY valid JSON matching the schema below. No markdown fences or commentary.
- Layer 2 to 5 complementary components (e.g. punchy low body sine/triangle + transient filtered noise + metallic FM chime or retro square sweep) rather than a single flat beep.
- ${retroMode ? 'RETRO CHIPTUNE MODE IS ON: Favor crisp square/triangle waveforms, arpeggio steps using staggered startSec layers, and set "bitCrush": 6.' : 'Set "bitCrush": 16 unless the prompt specifically asks for 8-bit/retro crunch.'}
- Keep durationSec realistic for game audio (0.15s..2.5s for SFX, 2.0s..6.5s for stingers/loops).
- All frequencies must stay in 30..12000 Hz. Keep layer gain between 0.15 and 0.85 so mixing stays clean.

TARGET SCHEMA:
{
  "name": string (short clean title, max 40 chars),
  "kind": "sfx" | "music",
  "category": "jump" | "hit" | "pickup" | "magic" | "impact" | "ui" | "environment" | "adventure" | "battle" | "victory" | "calm" | "mystery" | "tense" | "custom",
  "loop": boolean,
  "durationSec": number (0.15..8.0),
  "bpm": number (optional, only if rhythmic loop),
  "description": string,
  "echoDelaySec": number (0..0.45),
  "echoFeedback": number (0..0.55),
  "drive": number (0..0.85),
  "bitCrush": number (4..16),
  "normalize": true,
  "layers": [
    {
      "type": "oscillator" | "fm" | "noise",
      "waveform": "sine" | "triangle" | "sawtooth" | "square",
      "noiseColor": "white" | "pink" | "brown",
      "startSec": number (0..durationSec),
      "durationSec": number (0.04..durationSec),
      "freqStart": number (30..10000),
      "freqEnd": number (30..10000),
      "freqCurve": "exponential" | "linear",
      "fmModFreq": number (20..2400),
      "fmModDepth": number (0..1800),
      "fmWaveform": "sine" | "triangle" | "square" | "sawtooth",
      "filterType": "none" | "lowpass" | "highpass" | "bandpass",
      "filterFreqStart": number (80..14000),
      "filterFreqEnd": number (80..14000),
      "filterQ": number (0.5..12),
      "attackSec": number (0.002..0.8),
      "decaySec": number (0.01..2.0),
      "sustainLevel": number (0.02..1.0),
      "releaseSec": number (0.02..2.5),
      "gain": number (0.12..0.85),
      "pan": number (-0.7..0.7)
    }
  ]
}`;

  const userPrompt = `Design a layered Web Audio synth patch for: "${cleanPrompt}".${
    retroMode ? ' Style: crisp retro 8-bit chiptune.' : ''
  }`;

  const res = await runContextualAiGeneration({
    prefs,
    systemPrompt,
    userPrompt,
  });

  const baseSpec = sanitizeSynthPatchSpec(res.data, 'AI Synth SFX', retroMode);
  const count = variations === 3 ? 3 : 1;
  const savedClips: AudioClipMeta[] = [];

  for (let i = 0; i < count; i++) {
    const variantSpec = applyVariationToSynthPatch(baseSpec, i, count);
    const rendered = await renderSynthPatchToBuffer(variantSpec);
    await saveAudioRecord(rendered.meta, rendered.wavBuffer);
    AudioEngine.clearAudioClipCache(rendered.meta.id);
    savedClips.push(rendered.meta);
  }

  return {
    clips: savedClips,
    spec: baseSpec,
    modelUsed: res.modelUsed,
  };
}

export interface SmartCleanupProposal {
  name: string;
  kind: AudioAssetKind;
  category: AudioCategory;
  loop: boolean;
  trimStartSec: number;
  trimEndSec: number;
  fadeInSec: number;
  fadeOutSec: number;
  fadeCurve: AudioFadeCurve;
  loopCrossfadeSec: number;
  normalize: boolean;
  bpm?: number;
  beatOffsetSec?: number;
  beatsPerBar?: AudioBeatSignature;
  reason: string;
  signalProfile: AudioSignalProfile;
  usedAi: boolean;
}

function heuristicCategoryFromNameAndSignal(
  name: string,
  profile: AudioSignalProfile,
  currentKind: AudioAssetKind,
  currentCat: AudioCategory
): { kind: AudioAssetKind; category: AudioCategory; loop: boolean } {
  const lower = name.toLowerCase();
  const trimmedDur = Math.max(0.05, profile.trimmedEndSec - profile.trimmedStartSec);

  if (/\b(battle|boss|combat|clash|fight)\b/.test(lower)) {
    return { kind: 'music', category: 'battle', loop: true };
  }
  if (/\b(victory|win|fanfare|triumph|clear)\b/.test(lower)) {
    return { kind: 'music', category: 'victory', loop: trimmedDur > 5 };
  }
  if (/\b(calm|peace|relax|town|village|glade|sleep)\b/.test(lower)) {
    return { kind: 'music', category: 'calm', loop: true };
  }
  if (/\b(mystery|forest|woods|dungeon|crypt|secret|ghost)\b/.test(lower)) {
    return { kind: 'music', category: 'mystery', loop: true };
  }
  if (/\b(tense|danger|chase|escape|cavern|lava)\b/.test(lower)) {
    return { kind: 'music', category: 'tense', loop: true };
  }
  if (/\b(theme|bgm|song|music|soundtrack|loop|adventure|overworld)\b/.test(lower)) {
    return { kind: 'music', category: 'adventure', loop: true };
  }

  if (/\b(jump|hop|leap|spring|bounce)\b/.test(lower)) {
    return { kind: 'sfx', category: 'jump', loop: false };
  }
  if (/\b(hit|hurt|damage|sword|slash|punch|strike|slap)\b/.test(lower)) {
    return { kind: 'sfx', category: 'hit', loop: false };
  }
  if (/\b(coin|gem|pickup|collect|loot|chest|reward|key)\b/.test(lower)) {
    return { kind: 'sfx', category: 'pickup', loop: false };
  }
  if (/\b(magic|spell|arcane|sparkle|wand|portal|heal|laser|zap)\b/.test(lower)) {
    return { kind: 'sfx', category: 'magic', loop: false };
  }
  if (/\b(thud|slam|boom|crash|explode|impact|rock|stone|anvil)\b/.test(lower)) {
    return { kind: 'sfx', category: 'impact', loop: false };
  }
  if (/\b(click|select|menu|ui|button|hover|pop|confirm)\b/.test(lower)) {
    return { kind: 'sfx', category: 'ui', loop: false };
  }
  if (/\b(door|creak|water|splash|wind|rain|fire|ambience|bird|footstep|step)\b/.test(lower)) {
    return { kind: 'sfx', category: 'environment', loop: trimmedDur >= 4.0 };
  }

  if (trimmedDur >= 5.0 || (profile.bpm && profile.bpmConfidence && profile.bpmConfidence >= 0.45 && trimmedDur >= 3.2)) {
    return {
      kind: 'music',
      category: VALID_MUSIC_CATEGORIES.includes(currentCat as AudioMusicCategory)
        ? currentCat
        : 'adventure',
      loop: true,
    };
  }

  if (currentKind === 'music') {
    return {
      kind: 'music',
      category: VALID_MUSIC_CATEGORIES.includes(currentCat as AudioMusicCategory)
        ? currentCat
        : 'adventure',
      loop: profile.suggestedLoop,
    };
  }

  const guessSfxCat: AudioSfxCategory =
    profile.attackMs <= 18 && profile.crestFactor >= 4.2
      ? 'impact'
      : profile.zeroCrossingRate > 3800
      ? 'magic'
      : VALID_SFX_CATEGORIES.includes(currentCat as AudioSfxCategory)
      ? (currentCat as AudioSfxCategory)
      : 'custom';

  return { kind: 'sfx', category: guessSfxCat, loop: profile.suggestedLoop };
}

function cleanHumanClipTitle(rawName: string): string {
  const cleaned = rawName
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'Cleaned Audio Clip';
  return cleaned.replace(/\b\w/g, (ch) => ch.toUpperCase()).slice(0, 48);
}

/**
 * Runs local signal DSP analysis first (silence trim at zero crossings, RMS/peak check, BPM),
 * then asks the configured AI assistant to clean up metadata, category, loop flag & fades.
 * Falls back gracefully to deterministic DSP cleanup if offline or AI fails.
 */
export async function runSmartClipCleanupWithAi(
  clip: AudioClipMeta,
  buffer: AudioBuffer
): Promise<SmartCleanupProposal> {
  const profile = analyzeAudioSignalForCleanup(buffer);
  const heuristic = heuristicCategoryFromNameAndSignal(
    clip.name,
    profile,
    clip.kind,
    clip.category
  );

  const fallbackProposal: SmartCleanupProposal = {
    name: cleanHumanClipTitle(clip.name),
    kind: heuristic.kind,
    category: heuristic.category,
    loop: heuristic.loop,
    trimStartSec: profile.trimmedStartSec,
    trimEndSec: profile.trimmedEndSec,
    fadeInSec: profile.recommendedFadeInSec,
    fadeOutSec: profile.recommendedFadeOutSec,
    fadeCurve: 'smooth',
    loopCrossfadeSec: heuristic.loop ? 0.015 : 0,
    normalize: profile.shouldNormalize,
    bpm: profile.bpm ?? clip.bpm,
    beatOffsetSec: profile.beatOffsetSec ?? clip.beatOffsetSec,
    beatsPerBar: profile.beatsPerBar ?? clip.beatsPerBar ?? 4,
    reason: 'Trimmed dead silence at zero-crossings & matched category from signal metrics.',
    signalProfile: profile,
    usedAi: false,
  };

  try {
    const prefs = loadAiPreferences();
    const systemPrompt = `You are a game audio mastering engineer & asset organizer.
Given a clip's filename, current tags, and DSP waveform measurements (in seconds/peak/RMS/BPM), return clean studio metadata and trim/fade recommendations.
Return ONLY valid JSON:
{
  "name": string (clean Title Case game asset name, remove underscores/file extensions/junk hashes),
  "kind": "sfx" | "music",
  "category": string (if sfx: "jump"|"hit"|"pickup"|"magic"|"impact"|"ui"|"environment"|"custom"; if music: "adventure"|"battle"|"victory"|"calm"|"mystery"|"tense"|"custom"),
  "loop": boolean,
  "trimStartSec": number,
  "trimEndSec": number,
  "fadeInSec": number (0..1.5),
  "fadeOutSec": number (0..2.0),
  "normalize": boolean,
  "reason": string (one crisp sentence summarizing what was cleaned up)
}`;

    const userPrompt = JSON.stringify({
      originalName: clip.name,
      source: clip.source,
      currentKind: clip.kind,
      currentCategory: clip.category,
      dspMetrics: {
        durationSec: profile.durationSec,
        trimmedStartSec: profile.trimmedStartSec,
        trimmedEndSec: profile.trimmedEndSec,
        trimmedLengthSec: Number((profile.trimmedEndSec - profile.trimmedStartSec).toFixed(3)),
        peak: profile.peak,
        rms: profile.rms,
        crestFactor: profile.crestFactor,
        attackMs: profile.attackMs,
        zeroCrossingRateHz: profile.zeroCrossingRate,
        recommendedFadeInSec: profile.recommendedFadeInSec,
        recommendedFadeOutSec: profile.recommendedFadeOutSec,
        shouldNormalize: profile.shouldNormalize,
        suggestedLoop: profile.suggestedLoop,
        detectedBpm: profile.bpm ?? null,
        bpmConfidence: profile.bpmConfidence ?? null,
      },
    });

    const res = await runContextualAiGeneration({
      prefs,
      systemPrompt,
      userPrompt,
    });
    const d = res.data;

    const kind: AudioAssetKind = d.kind === 'music' ? 'music' : d.kind === 'sfx' ? 'sfx' : fallbackProposal.kind;
    const rawCat = typeof d.category === 'string' ? d.category.trim().toLowerCase() : '';
    const category: AudioCategory =
      kind === 'music'
        ? VALID_MUSIC_CATEGORIES.includes(rawCat as AudioMusicCategory)
          ? (rawCat as AudioMusicCategory)
          : fallbackProposal.kind === 'music'
          ? fallbackProposal.category
          : 'adventure'
        : VALID_SFX_CATEGORIES.includes(rawCat as AudioSfxCategory)
        ? (rawCat as AudioSfxCategory)
        : fallbackProposal.kind === 'sfx'
        ? fallbackProposal.category
        : 'custom';

    const maxDur = buffer.duration;
    const trimStartSec =
      typeof d.trimStartSec === 'number' && Number.isFinite(d.trimStartSec)
        ? Math.max(0, Math.min(maxDur - 0.05, Number(d.trimStartSec.toFixed(3))))
        : profile.trimmedStartSec;
    const trimEndSec =
      typeof d.trimEndSec === 'number' && Number.isFinite(d.trimEndSec)
        ? Math.max(trimStartSec + 0.05, Math.min(maxDur, Number(d.trimEndSec.toFixed(3))))
        : Math.max(trimStartSec + 0.05, profile.trimmedEndSec);
    const trimmedLen = trimEndSec - trimStartSec;

    const loop = typeof d.loop === 'boolean' ? d.loop : kind === 'music' ? true : fallbackProposal.loop;
    const fadeInSec =
      typeof d.fadeInSec === 'number' && Number.isFinite(d.fadeInSec)
        ? Math.max(0, Math.min(trimmedLen * 0.4, Number(d.fadeInSec.toFixed(3))))
        : profile.recommendedFadeInSec;
    const fadeOutSec =
      typeof d.fadeOutSec === 'number' && Number.isFinite(d.fadeOutSec)
        ? Math.max(0, Math.min(trimmedLen * 0.45, Number(d.fadeOutSec.toFixed(3))))
        : profile.recommendedFadeOutSec;

    return {
      name:
        typeof d.name === 'string' && d.name.trim()
          ? d.name.trim().slice(0, 48)
          : fallbackProposal.name,
      kind,
      category,
      loop,
      trimStartSec,
      trimEndSec,
      fadeInSec,
      fadeOutSec,
      fadeCurve: 'smooth',
      loopCrossfadeSec: loop ? 0.015 : 0,
      normalize:
        typeof d.normalize === 'boolean' ? d.normalize : profile.shouldNormalize,
      bpm: profile.bpm ?? clip.bpm,
      beatOffsetSec: profile.beatOffsetSec ?? clip.beatOffsetSec,
      beatsPerBar: profile.beatsPerBar ?? clip.beatsPerBar ?? 4,
      reason:
        typeof d.reason === 'string' && d.reason.trim()
          ? d.reason.trim()
          : fallbackProposal.reason,
      signalProfile: profile,
      usedAi: true,
    };
  } catch {
    return fallbackProposal;
  }
}

export async function generateLevelScoreWithAi(
  store: MakerStore,
  clips: AudioClipMeta[],
  userRequest?: string,
  modifyExisting = false
): Promise<{ summary: string; data: Record<string, unknown> }> {
  const prefs = loadAiPreferences();
  const snapshot = buildAudioScoreSnapshot(store, clips);
  const request =
    userRequest?.trim() ||
    'Score this entire level with fitting background music, custom SFX slots, spatial audio zones for key landmarks/caves/water, and event triggers.';

  const { systemPrompt, userPrompt } = buildContextualAiPrompts({
    context: 'audio',
    userRequest: request,
    snapshot,
    modifyExisting,
  });

  const res = await runContextualAiGeneration({
    prefs,
    systemPrompt,
    userPrompt,
  });

  const summary = await applyAudioScoreToStore(store, res.data, { modifyExisting });
  return { summary, data: res.data };
}

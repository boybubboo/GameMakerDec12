import type {
  AudioAssetKind,
  AudioBeatSignature,
  AudioCategory,
  AudioClipMeta,
} from '../../types/maker';
import { audioBufferToWavArrayBuffer, extractWaveformPeaks } from './audioDsp';
import { uid } from '../terrain';

export type SynthLayerKind = 'oscillator' | 'noise' | 'fm';
export type SynthNoiseColor = 'white' | 'pink' | 'brown';
export type SynthFilterKind = 'none' | 'lowpass' | 'highpass' | 'bandpass';

export interface SynthPatchLayer {
  type: SynthLayerKind;
  waveform: OscillatorType;
  noiseColor?: SynthNoiseColor;
  startSec: number;
  durationSec: number;
  freqStart: number;
  freqEnd: number;
  freqCurve: 'linear' | 'exponential';
  fmModFreq?: number;
  fmModDepth?: number;
  fmWaveform?: OscillatorType;
  filterType: SynthFilterKind;
  filterFreqStart: number;
  filterFreqEnd: number;
  filterQ: number;
  attackSec: number;
  decaySec: number;
  sustainLevel: number;
  releaseSec: number;
  gain: number;
  pan: number;
  detuneCents?: number;
}

export interface SynthPatchSpec {
  name: string;
  kind: AudioAssetKind;
  category: AudioCategory;
  loop: boolean;
  durationSec: number;
  bpm?: number;
  beatsPerBar?: AudioBeatSignature;
  description: string;
  layers: SynthPatchLayer[];
  echoDelaySec?: number;
  echoFeedback?: number;
  drive?: number;
  bitCrush?: number; // 4..16 (16 = clean, 4..8 = chiptune grit)
  normalize?: boolean;
}

export const SYNTH_SFX_STARTER_PROMPTS: { label: string; prompt: string; retro?: boolean }[] = [
  {
    label: 'Stone Gate Grind',
    prompt: 'Heavy ancient stone gate grinding and rumbling open with gritty rock scrape and deep thud',
  },
  {
    label: '8-Bit Power Jump',
    prompt: 'Retro 8-bit chiptune power jump with crisp arpeggiated square wave chirp',
    retro: true,
  },
  {
    label: 'Crystal Shatter',
    prompt: 'Glassy ice crystal shattering into sparkling high metallic shards with cavern echo',
  },
  {
    label: 'Arcane Portal Hum',
    prompt: 'Mystical shimmering portal hum with warm pulsing bell harmonics and subtle airy shimmer loop',
  },
  {
    label: 'Laser Blaster Pew',
    prompt: 'Retro arcade sci-fi laser blaster zap sweeping down fast with punchy grit',
    retro: true,
  },
  {
    label: 'Anvil Hammer Clang',
    prompt: 'Blacksmith hammer striking hot steel anvil with metallic FM ring and spark hiss',
  },
  {
    label: 'Goblin Cackle',
    prompt: 'Mischievous stylized goblin chuckling chirp with bouncy FM warble',
  },
  {
    label: 'Quest Reward Chime',
    prompt: 'Uplifting RPG treasure chime flourish rising in bright fifths with warm shimmer',
  },
];

function clamp(n: number, min: number, max: number): number {
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : min;
}

const VALID_SFX_CATS = new Set([
  'jump',
  'hit',
  'pickup',
  'magic',
  'impact',
  'ui',
  'environment',
  'custom',
]);
const VALID_MUSIC_CATS = new Set([
  'adventure',
  'battle',
  'victory',
  'calm',
  'mystery',
  'tense',
  'custom',
]);
const VALID_WAVES: OscillatorType[] = ['sine', 'triangle', 'sawtooth', 'square'];

export function sanitizeSynthPatchSpec(
  raw: Record<string, unknown>,
  fallbackName = 'AI Synth SFX',
  forceRetro = false
): SynthPatchSpec {
  const kind: AudioAssetKind = raw.kind === 'music' ? 'music' : 'sfx';
  const rawCat = typeof raw.category === 'string' ? raw.category.trim().toLowerCase() : 'custom';
  const category: AudioCategory =
    kind === 'music'
      ? (VALID_MUSIC_CATS.has(rawCat) ? (rawCat as AudioCategory) : 'adventure')
      : (VALID_SFX_CATS.has(rawCat) ? (rawCat as AudioCategory) : 'custom');

  const durationSec = clamp(Number(raw.durationSec ?? 0.65), 0.1, 10.0);
  const rawLayers = Array.isArray(raw.layers) ? raw.layers : [];
  const layers: SynthPatchLayer[] = [];

  for (const entry of rawLayers.slice(0, 8)) {
    if (!entry || typeof entry !== 'object') continue;
    const l = entry as Record<string, unknown>;
    const type: SynthLayerKind =
      l.type === 'noise' || l.type === 'fm' ? l.type : 'oscillator';
    const waveform: OscillatorType = VALID_WAVES.includes(l.waveform as OscillatorType)
      ? (l.waveform as OscillatorType)
      : forceRetro
      ? 'square'
      : 'sine';
    const fmWaveform: OscillatorType = VALID_WAVES.includes(l.fmWaveform as OscillatorType)
      ? (l.fmWaveform as OscillatorType)
      : 'sine';
    const noiseColor: SynthNoiseColor =
      l.noiseColor === 'pink' || l.noiseColor === 'brown' ? l.noiseColor : 'white';
    const filterType: SynthFilterKind =
      l.filterType === 'lowpass' ||
      l.filterType === 'highpass' ||
      l.filterType === 'bandpass'
        ? l.filterType
        : 'none';

    const startSec = clamp(Number(l.startSec ?? 0), 0, Math.max(0, durationSec - 0.03));
    const maxLayerDur = Math.max(0.03, durationSec - startSec);
    const layerDur = clamp(Number(l.durationSec ?? maxLayerDur), 0.03, maxLayerDur);

    layers.push({
      type,
      waveform,
      noiseColor,
      startSec,
      durationSec: layerDur,
      freqStart: clamp(Number(l.freqStart ?? 440), 24, 14000),
      freqEnd: clamp(Number(l.freqEnd ?? l.freqStart ?? 220), 24, 14000),
      freqCurve: l.freqCurve === 'linear' ? 'linear' : 'exponential',
      fmModFreq: clamp(Number(l.fmModFreq ?? 180), 8, 6000),
      fmModDepth: clamp(Number(l.fmModDepth ?? 160), 0, 4000),
      fmWaveform,
      filterType,
      filterFreqStart: clamp(Number(l.filterFreqStart ?? 1800), 40, 16000),
      filterFreqEnd: clamp(Number(l.filterFreqEnd ?? l.filterFreqStart ?? 900), 40, 16000),
      filterQ: clamp(Number(l.filterQ ?? 1.2), 0.3, 18),
      attackSec: clamp(Number(l.attackSec ?? 0.008), 0.001, 2.5),
      decaySec: clamp(Number(l.decaySec ?? layerDur * 0.45), 0.005, 4.0),
      sustainLevel: clamp(Number(l.sustainLevel ?? 0.25), 0.01, 1.0),
      releaseSec: clamp(Number(l.releaseSec ?? layerDur * 0.45), 0.01, 4.0),
      gain: clamp(Number(l.gain ?? 0.35), 0.02, 1.0),
      pan: clamp(Number(l.pan ?? 0), -0.85, 0.85),
      detuneCents: clamp(Number(l.detuneCents ?? 0), -1200, 1200),
    });
  }

  // Safety fallback layer if AI returned none
  if (layers.length === 0) {
    layers.push({
      type: 'oscillator',
      waveform: forceRetro ? 'square' : 'triangle',
      noiseColor: 'white',
      startSec: 0,
      durationSec: Math.min(0.45, durationSec),
      freqStart: 320,
      freqEnd: 740,
      freqCurve: 'exponential',
      filterType: 'lowpass',
      filterFreqStart: 3200,
      filterFreqEnd: 1400,
      filterQ: 1.1,
      attackSec: 0.008,
      decaySec: 0.14,
      sustainLevel: 0.3,
      releaseSec: 0.22,
      gain: 0.42,
      pan: 0,
      detuneCents: 0,
    });
  }

  const echoDelaySec = raw.echoDelaySec ? clamp(Number(raw.echoDelaySec), 0, 0.6) : 0;
  const echoFeedback = raw.echoFeedback ? clamp(Number(raw.echoFeedback), 0, 0.65) : 0;
  const drive = raw.drive ? clamp(Number(raw.drive), 0, 1) : 0;
  const bitCrush =
    raw.bitCrush !== undefined
      ? clamp(Math.round(Number(raw.bitCrush)), 4, 16)
      : forceRetro
      ? 6
      : 16;

  return {
    name:
      typeof raw.name === 'string' && raw.name.trim()
        ? raw.name.trim().slice(0, 48)
        : fallbackName,
    kind,
    category,
    loop: Boolean(raw.loop),
    durationSec,
    bpm:
      typeof raw.bpm === 'number' && Number.isFinite(raw.bpm)
        ? clamp(Math.round(raw.bpm), 55, 210)
        : undefined,
    beatsPerBar: raw.beatsPerBar === 3 ? 3 : 4,
    description:
      typeof raw.description === 'string' && raw.description.trim()
        ? raw.description.trim()
        : 'Layered Web Audio synth patch',
    layers,
    echoDelaySec,
    echoFeedback,
    drive,
    bitCrush,
    normalize: raw.normalize !== false,
  };
}

/**
 * Generates subtle pitch/timing/cutoff variations for organic SFX variety (e.g., 3x footsteps or hits).
 */
export function applyVariationToSynthPatch(
  spec: SynthPatchSpec,
  variantIndex: number,
  totalVariants: number
): SynthPatchSpec {
  if (totalVariants <= 1 || variantIndex === 0) return spec;
  const spread = ((variantIndex / Math.max(1, totalVariants - 1)) - 0.5) * 2; // -1..1 except 0
  const pitchMult = 1 + spread * 0.075 + (variantIndex % 2 === 0 ? 0.025 : -0.025);
  const filterMult = 1 + spread * 0.14;

  return {
    ...spec,
    name: `${spec.name} v${variantIndex + 1}`,
    layers: spec.layers.map((l, idx) => ({
      ...l,
      freqStart: clamp(l.freqStart * pitchMult, 24, 14000),
      freqEnd: clamp(l.freqEnd * pitchMult, 24, 14000),
      filterFreqStart: clamp(l.filterFreqStart * filterMult, 40, 16000),
      filterFreqEnd: clamp(l.filterFreqEnd * filterMult, 40, 16000),
      detuneCents: (l.detuneCents ?? 0) + (idx % 2 === 0 ? 8 : -8) * variantIndex,
    })),
  };
}

function makeDriveCurve(amount: number): Float32Array<ArrayBuffer> {
  const nSamples = 1024;
  const curve = new Float32Array(new ArrayBuffer(nSamples * 4));
  const k = Math.max(1, amount * 42);
  for (let i = 0; i < nSamples; i++) {
    const x = (i * 2) / nSamples - 1;
    curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
  }
  return curve;
}

function createColoredNoiseBuffer(
  ctx: OfflineAudioContext,
  durationSec: number,
  color: SynthNoiseColor
): AudioBuffer {
  const sr = ctx.sampleRate;
  const len = Math.max(128, Math.ceil(durationSec * sr));
  const buf = ctx.createBuffer(1, len, sr);
  const data = buf.getChannelData(0);

  if (color === 'brown') {
    let lastOut = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.04 * white) / 1.04;
      data[i] = Math.max(-1, Math.min(1, lastOut * 2.8));
    }
  } else if (color === 'pink') {
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
      data[i] = Math.max(-1, Math.min(1, pink));
    }
  } else {
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
  }
  return buf;
}

/**
 * Renders a SynthPatchSpec cleanly via OfflineAudioContext into an AudioBuffer + WAV + AudioClipMeta.
 */
export async function renderSynthPatchToBuffer(
  spec: SynthPatchSpec,
  clipIdOverride?: string
): Promise<{
  buffer: AudioBuffer;
  wavBuffer: ArrayBuffer;
  peaks: number[];
  meta: AudioClipMeta;
}> {
  const sr = 44100;
  const tailPad = spec.echoDelaySec && spec.echoDelaySec > 0.02 && !spec.loop ? 0.35 : 0;
  const totalDur = clamp(spec.durationSec + tailPad, 0.12, 10.5);
  const length = Math.max(1024, Math.round(totalDur * sr));
  const OfflineCtx =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;

  const ctx = new OfflineCtx(2, length, sr);

  const bus = ctx.createGain();
  bus.gain.setValueAtTime(0.9, 0);

  let finalNode: AudioNode = bus;
  if (spec.drive && spec.drive > 0.03) {
    const shaper = ctx.createWaveShaper();
    shaper.curve = makeDriveCurve(spec.drive);
    shaper.oversample = '2x';
    finalNode.connect(shaper);
    finalNode = shaper;
  }

  finalNode.connect(ctx.destination);

  if (spec.echoDelaySec && spec.echoDelaySec > 0.02 && (spec.echoFeedback ?? 0) > 0.02) {
    const delay = ctx.createDelay(1.0);
    delay.delayTime.setValueAtTime(spec.echoDelaySec, 0);
    const fb = ctx.createGain();
    fb.gain.setValueAtTime(clamp(spec.echoFeedback ?? 0.25, 0.02, 0.65), 0);
    const wet = ctx.createGain();
    wet.gain.setValueAtTime(0.32, 0);

    finalNode.connect(delay);
    delay.connect(fb);
    fb.connect(delay);
    delay.connect(wet);
    wet.connect(ctx.destination);
  }

  for (const layer of spec.layers) {
    const t0 = layer.startSec;
    const dur = layer.durationSec;
    const tEnd = Math.min(totalDur, t0 + dur);

    // Envelope gain
    const env = ctx.createGain();
    const atkEnd = Math.min(tEnd - 0.005, t0 + layer.attackSec);
    const decEnd = Math.min(tEnd, atkEnd + layer.decaySec);
    const susStart = Math.max(atkEnd, tEnd - layer.releaseSec);
    const susGain = Math.max(0.0005, layer.gain * layer.sustainLevel);

    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(layer.gain, atkEnd);
    if (decEnd > atkEnd) {
      env.gain.exponentialRampToValueAtTime(susGain, decEnd);
    }
    env.gain.setValueAtTime(susGain, Math.max(decEnd, susStart));
    env.gain.exponentialRampToValueAtTime(0.0001, tEnd);

    // Optional filter
    let outTarget: AudioNode = env;
    if (layer.filterType !== 'none') {
      const filter = ctx.createBiquadFilter();
      filter.type = layer.filterType;
      filter.Q.setValueAtTime(layer.filterQ, t0);
      filter.frequency.setValueAtTime(layer.filterFreqStart, t0);
      if (layer.filterFreqEnd !== layer.filterFreqStart) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(30, layer.filterFreqEnd), tEnd);
      }
      filter.connect(env);
      outTarget = filter;
    }

    // Optional stereo pan
    const panner = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
    if (panner) {
      panner.pan.setValueAtTime(layer.pan, t0);
      env.connect(panner);
      panner.connect(bus);
    } else {
      env.connect(bus);
    }

    if (layer.type === 'noise') {
      const src = ctx.createBufferSource();
      src.buffer = createColoredNoiseBuffer(ctx, dur + 0.04, layer.noiseColor ?? 'white');
      src.connect(outTarget);
      src.start(t0);
      src.stop(tEnd + 0.01);
    } else {
      const carrier = ctx.createOscillator();
      carrier.type = layer.waveform;
      carrier.frequency.setValueAtTime(layer.freqStart, t0);
      if (layer.detuneCents) carrier.detune.setValueAtTime(layer.detuneCents, t0);
      if (layer.freqEnd !== layer.freqStart) {
        if (layer.freqCurve === 'linear') {
          carrier.frequency.linearRampToValueAtTime(Math.max(20, layer.freqEnd), tEnd);
        } else {
          carrier.frequency.exponentialRampToValueAtTime(Math.max(20, layer.freqEnd), tEnd);
        }
      }

      if (layer.type === 'fm' && (layer.fmModDepth ?? 0) > 0) {
        const mod = ctx.createOscillator();
        mod.type = layer.fmWaveform ?? 'sine';
        mod.frequency.setValueAtTime(layer.fmModFreq ?? 180, t0);
        const modGain = ctx.createGain();
        modGain.gain.setValueAtTime(layer.fmModDepth ?? 160, t0);
        modGain.gain.exponentialRampToValueAtTime(
          Math.max(1, (layer.fmModDepth ?? 160) * 0.25),
          tEnd
        );
        mod.connect(modGain);
        modGain.connect(carrier.frequency);
        mod.start(t0);
        mod.stop(tEnd + 0.01);
      }

      carrier.connect(outTarget);
      carrier.start(t0);
      carrier.stop(tEnd + 0.01);
    }
  }

  const rendered = await ctx.startRendering();

  // Apply optional bit-crush & peak normalization in-place
  const chCount = rendered.numberOfChannels;
  const crushBits = spec.bitCrush ?? 16;
  if (crushBits < 15) {
    const step = 2 / Math.pow(2, crushBits);
    const holdSamples = crushBits <= 6 ? 3 : 2;
    for (let ch = 0; ch < chCount; ch++) {
      const data = rendered.getChannelData(ch);
      let held = 0;
      for (let i = 0; i < data.length; i++) {
        if (i % holdSamples === 0) {
          held = Math.round(data[i] / step) * step;
        }
        data[i] = held;
      }
    }
  }

  let peak = 0;
  for (let ch = 0; ch < chCount; ch++) {
    const data = rendered.getChannelData(ch);
    for (let i = 0; i < data.length; i++) {
      const a = Math.abs(data[i]);
      if (a > peak) peak = a;
    }
  }
  if ((spec.normalize !== false && peak > 0.01) || peak > 0.98) {
    const target = spec.normalize !== false ? 0.88 : 0.96;
    const gain = target / peak;
    for (let ch = 0; ch < chCount; ch++) {
      const data = rendered.getChannelData(ch);
      for (let i = 0; i < data.length; i++) {
        data[i] *= gain;
      }
    }
  }

  const wavBuffer = audioBufferToWavArrayBuffer(rendered);
  const peaks = extractWaveformPeaks(rendered, 96);
  const id = clipIdOverride || `audio_ai_${uid()}`;

  const meta: AudioClipMeta = {
    id,
    name: spec.name,
    kind: spec.kind,
    category: spec.category,
    source: 'edited',
    mimeType: 'audio/wav',
    byteSize: wavBuffer.byteLength,
    durationSec: rendered.duration,
    loop: spec.loop,
    trimStartSec: 0,
    trimEndSec: rendered.duration,
    fadeInSec: 0,
    fadeOutSec: 0,
    fadeCurve: 'smooth',
    loopCrossfadeSec: spec.loop ? 0.015 : 0,
    volume: 1,
    bpm: spec.bpm,
    beatOffsetSec: spec.bpm ? 0 : undefined,
    beatsPerBar: spec.beatsPerBar ?? 4,
    waveformPeaks: peaks,
    createdAt: new Date().toISOString(),
  };

  return { buffer: rendered, wavBuffer, peaks, meta };
}

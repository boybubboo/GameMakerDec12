import type {
  AudioAssetKind,
  AudioBeatSignature,
  AudioCategory,
  AudioFadeCurve,
} from '../../types/maker';

export interface BeatAnalysisResult {
  bpm: number;
  confidence: number; // 0..1
  beatOffsetSec: number;
  barOffsetSec: number;
  beatsPerBar: AudioBeatSignature;
  beatTimes: number[];
  downbeatTimes: number[];
}

export interface LoopQuantizeResult {
  trimStartSec: number;
  trimEndSec: number;
  barsCount: number;
  beatsPerBar: AudioBeatSignature;
  bpm: number;
}

export interface RenderEditOptions {
  trimStartSec: number;
  trimEndSec: number;
  fadeInSec: number;
  fadeOutSec: number;
  fadeCurve: AudioFadeCurve;
  loopCrossfadeSec: number;
  volume: number;
  normalize?: boolean;
}

export interface BuiltinAudioPresetSpec {
  presetId: string;
  name: string;
  kind: AudioAssetKind;
  category: AudioCategory;
  loop: boolean;
  durationSec: number;
  bpm?: number;
  beatsPerBar?: AudioBeatSignature;
}

export interface AudioSignalProfile {
  durationSec: number;
  peak: number;
  rms: number;
  crestFactor: number;
  zeroCrossingRate: number;
  attackMs: number;
  trimmedStartSec: number;
  trimmedEndSec: number;
  recommendedFadeInSec: number;
  recommendedFadeOutSec: number;
  shouldNormalize: boolean;
  suggestedLoop: boolean;
  bpm?: number;
  bpmConfidence?: number;
  beatOffsetSec?: number;
  beatsPerBar?: AudioBeatSignature;
}

/**
 * Inspects decoded audio waveform to locate dead silence at head/tail, measure attack
 * & brightness, and recommend clean zero-crossed trim & fade boundaries.
 */
export function analyzeAudioSignalForCleanup(buffer: AudioBuffer): AudioSignalProfile {
  const sr = buffer.sampleRate || 44100;
  const mono = getMonoSamples(buffer);
  const totalSamples = mono.length;
  const durationSec = buffer.duration || totalSamples / sr;

  if (totalSamples < 16) {
    return {
      durationSec,
      peak: 0,
      rms: 0,
      crestFactor: 1,
      zeroCrossingRate: 0,
      attackMs: 0,
      trimmedStartSec: 0,
      trimmedEndSec: durationSec,
      recommendedFadeInSec: 0.01,
      recommendedFadeOutSec: 0.04,
      shouldNormalize: false,
      suggestedLoop: false,
    };
  }

  let peak = 0;
  let peakIdx = 0;
  let sumSq = 0;
  let zeroCrossings = 0;
  let prevSample = mono[0];

  for (let i = 0; i < totalSamples; i++) {
    const s = mono[i];
    const absS = Math.abs(s);
    if (absS > peak) {
      peak = absS;
      peakIdx = i;
    }
    sumSq += s * s;
    if ((s >= 0 && prevSample < 0) || (s < 0 && prevSample >= 0)) {
      zeroCrossings++;
    }
    prevSample = s;
  }

  const rms = Math.sqrt(sumSq / totalSamples);
  const crestFactor = rms > 1e-6 ? peak / rms : 1;
  const zeroCrossingRate = zeroCrossings / Math.max(0.01, durationSec);

  // Silence gate relative to peak (-40 dB head, -44 dB tail)
  const headThresh = Math.max(0.0025, peak * 0.012);
  const tailThresh = Math.max(0.0018, peak * 0.008);
  const winSamples = Math.max(32, Math.round(sr * 0.006));

  let firstActiveIdx = 0;
  for (let i = 0; i < totalSamples - winSamples; i += Math.max(8, Math.floor(winSamples / 3))) {
    let localPeak = 0;
    for (let k = 0; k < winSamples; k++) {
      const a = Math.abs(mono[i + k]);
      if (a > localPeak) localPeak = a;
    }
    if (localPeak >= headThresh) {
      firstActiveIdx = i;
      break;
    }
  }

  let lastActiveIdx = totalSamples - 1;
  for (
    let i = totalSamples - 1;
    i >= winSamples;
    i -= Math.max(8, Math.floor(winSamples / 3))
  ) {
    let localPeak = 0;
    for (let k = 0; k < winSamples; k++) {
      const a = Math.abs(mono[i - k]);
      if (a > localPeak) localPeak = a;
    }
    if (localPeak >= tailThresh) {
      lastActiveIdx = i;
      break;
    }
  }

  // Give slight natural breathing room before attack & after tail
  const rawStart = Math.max(0, firstActiveIdx / sr - 0.008);
  const rawEnd = Math.min(durationSec, Math.max(rawStart + 0.05, lastActiveIdx / sr + 0.025));

  const trimmedStartSec = Number(findNearestZeroCrossing(buffer, rawStart, 12).toFixed(3));
  const trimmedEndSec = Number(
    Math.max(trimmedStartSec + 0.05, findNearestZeroCrossing(buffer, rawEnd, 12)).toFixed(3)
  );

  // Attack time from active start to 70% of peak
  let seventyIdx = peakIdx;
  const seventyTarget = peak * 0.7;
  for (let i = firstActiveIdx; i <= peakIdx; i++) {
    if (Math.abs(mono[i]) >= seventyTarget) {
      seventyIdx = i;
      break;
    }
  }
  const attackMs = Math.max(1, Math.round(((seventyIdx - firstActiveIdx) / sr) * 1000));

  // Check if tail stops abruptly near high energy => suggest gentle fadeOut
  const tailSliceStart = Math.max(0, Math.round((trimmedEndSec - 0.02) * sr));
  const tailSliceEnd = Math.min(totalSamples, Math.round(trimmedEndSec * sr));
  let tailSum = 0;
  for (let i = tailSliceStart; i < tailSliceEnd; i++) {
    tailSum += mono[i] * mono[i];
  }
  const tailRms =
    tailSliceEnd > tailSliceStart ? Math.sqrt(tailSum / (tailSliceEnd - tailSliceStart)) : 0;

  const trimmedSpan = Math.max(0.05, trimmedEndSec - trimmedStartSec);
  const recommendedFadeInSec =
    trimmedSpan > 3.5 ? 0.05 : attackMs > 40 ? 0.025 : 0.008;
  const recommendedFadeOutSec =
    trimmedSpan > 4.0
      ? 0.12
      : tailRms > peak * 0.14
      ? Math.min(0.18, Number((trimmedSpan * 0.15).toFixed(3)))
      : 0.03;

  const shouldNormalize = peak > 0.015 && peak < 0.72;

  let bpm: number | undefined;
  let bpmConfidence: number | undefined;
  let beatOffsetSec: number | undefined;
  let beatsPerBar: AudioBeatSignature | undefined;
  let suggestedLoop = false;

  if (trimmedSpan >= 2.2) {
    const beatInfo = detectBpmAndBeats(buffer, 4);
    if (beatInfo.confidence >= 0.22) {
      bpm = beatInfo.bpm;
      bpmConfidence = beatInfo.confidence;
      beatOffsetSec = beatInfo.beatOffsetSec;
      beatsPerBar = beatInfo.beatsPerBar;
      suggestedLoop = trimmedSpan >= 3.2;
    } else if (trimmedSpan >= 5.5) {
      suggestedLoop = true;
    }
  }

  return {
    durationSec: Number(durationSec.toFixed(3)),
    peak: Number(peak.toFixed(4)),
    rms: Number(rms.toFixed(4)),
    crestFactor: Number(crestFactor.toFixed(2)),
    zeroCrossingRate: Math.round(zeroCrossingRate),
    attackMs,
    trimmedStartSec,
    trimmedEndSec,
    recommendedFadeInSec: Number(recommendedFadeInSec.toFixed(3)),
    recommendedFadeOutSec: Number(recommendedFadeOutSec.toFixed(3)),
    shouldNormalize,
    suggestedLoop,
    bpm,
    bpmConfidence,
    beatOffsetSec,
    beatsPerBar,
  };
}

export const BUILTIN_AUDIO_PRESETS: BuiltinAudioPresetSpec[] = [
  // Sound FX Library
  { presetId: 'sfx_spring_jump', name: 'Spring Jump', kind: 'sfx', category: 'jump', loop: false, durationSec: 0.34 },
  { presetId: 'sfx_double_hop', name: 'Double Air Hop', kind: 'sfx', category: 'jump', loop: false, durationSec: 0.42 },
  { presetId: 'sfx_coin_pickup', name: 'Bright Coin Pickup', kind: 'sfx', category: 'pickup', loop: false, durationSec: 0.48 },
  { presetId: 'sfx_gem_chime', name: 'Crystal Gem Chime', kind: 'sfx', category: 'pickup', loop: false, durationSec: 0.72 },
  { presetId: 'sfx_sword_hit', name: 'Sword Strike Impact', kind: 'sfx', category: 'hit', loop: false, durationSec: 0.36 },
  { presetId: 'sfx_punch_thud', name: 'Heavy Thud', kind: 'sfx', category: 'impact', loop: false, durationSec: 0.32 },
  { presetId: 'sfx_magic_sparkle', name: 'Arcane Sparkle Burst', kind: 'sfx', category: 'magic', loop: false, durationSec: 0.85 },
  { presetId: 'sfx_ui_select', name: 'Crisp UI Select', kind: 'sfx', category: 'ui', loop: false, durationSec: 0.18 },
  { presetId: 'sfx_door_creak', name: 'Wooden Door Open', kind: 'sfx', category: 'environment', loop: false, durationSec: 0.65 },
  { presetId: 'sfx_water_splash', name: 'Stream Splash', kind: 'sfx', category: 'environment', loop: false, durationSec: 0.52 },
  { presetId: 'sfx_wood_chop', name: 'Timber Axe Chop', kind: 'sfx', category: 'impact', loop: false, durationSec: 0.28 },
  { presetId: 'sfx_hurt_zap', name: 'Damage Zap', kind: 'sfx', category: 'hit', loop: false, durationSec: 0.35 },

  // Music Library (Rendered at clean BPMs & exact musical bars for instant Beat/Measure Quantizing)
  { presetId: 'mus_adventure_meadow', name: 'Sunlit Trail Adventure', kind: 'music', category: 'adventure', loop: true, durationSec: 8.0, bpm: 120, beatsPerBar: 4 },
  { presetId: 'mus_calm_glade', name: 'Emerald Glade Calm', kind: 'music', category: 'calm', loop: true, durationSec: 10.6667, bpm: 90, beatsPerBar: 4 },
  { presetId: 'mus_battle_clash', name: 'Crimson Clash Battle', kind: 'music', category: 'battle', loop: true, durationSec: 6.8571, bpm: 140, beatsPerBar: 4 },
  { presetId: 'mus_victory_fanfare', name: 'Victory Fanfare Anthem', kind: 'music', category: 'victory', loop: false, durationSec: 3.871, bpm: 124, beatsPerBar: 4 },
  { presetId: 'mus_victory_loop', name: 'Victory Celebration Loop', kind: 'music', category: 'victory', loop: true, durationSec: 7.7419, bpm: 124, beatsPerBar: 4 },
  { presetId: 'mus_tense_cavern', name: 'Shadow Cavern Tense', kind: 'music', category: 'tense', loop: true, durationSec: 9.1429, bpm: 105, beatsPerBar: 4 },
  { presetId: 'mus_mystery_woods', name: 'Moonlit Woods Mystery', kind: 'music', category: 'mystery', loop: true, durationSec: 10.0, bpm: 96, beatsPerBar: 4 },
];

export function getMonoSamples(buffer: AudioBuffer): Float32Array {
  const len = buffer.length;
  const channels = buffer.numberOfChannels;
  const mono = new Float32Array(len);
  if (channels <= 0 || len === 0) return mono;
  if (channels === 1) {
    mono.set(buffer.getChannelData(0));
    return mono;
  }
  const scale = 1 / channels;
  for (let ch = 0; ch < channels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      mono[i] += data[i] * scale;
    }
  }
  return mono;
}

export function extractWaveformPeaks(buffer: AudioBuffer, bars = 96): number[] {
  const mono = getMonoSamples(buffer);
  const len = mono.length;
  if (len === 0 || bars <= 0) return new Array(Math.max(1, bars)).fill(0.05);

  const peaks: number[] = [];
  const step = Math.max(1, Math.floor(len / bars));
  let maxVal = 0.0001;

  for (let b = 0; b < bars; b++) {
    const start = Math.floor((b * len) / bars);
    const end = Math.min(len, Math.max(start + 1, Math.floor(((b + 1) * len) / bars)));
    let peak = 0;
    let sumSq = 0;
    const count = end - start;
    // Stride if bin is huge so UI stays instantaneous
    const stride = count > 2048 ? Math.floor(count / 512) : 1;
    let samples = 0;
    for (let i = start; i < end; i += stride) {
      const a = Math.abs(mono[i]);
      if (a > peak) peak = a;
      sumSq += a * a;
      samples++;
    }
    const rms = samples > 0 ? Math.sqrt(sumSq / samples) : 0;
    const val = peak * 0.68 + rms * 0.32;
    if (val > maxVal) maxVal = val;
    peaks.push(val);
  }

  // Softly normalize peaks for crisp thumbnail & editor readability
  const norm = maxVal > 0.02 ? 1 / maxVal : 1;
  return peaks.map((p) => Math.min(1, Math.max(0.03, Number((p * norm).toFixed(3)))));
}

/**
 * Pure TypeScript onset-energy autocorrelation beat, tempo (BPM), and 4/4 or 3/4 bar detector.
 */
export function detectBpmAndBeats(
  buffer: AudioBuffer,
  preferredBeatsPerBar: AudioBeatSignature = 4
): BeatAnalysisResult {
  const sr = buffer.sampleRate || 44100;
  const duration = buffer.duration || 0;
  if (duration < 0.8) {
    return {
      bpm: 120,
      confidence: 0,
      beatOffsetSec: 0,
      barOffsetSec: 0,
      beatsPerBar: preferredBeatsPerBar,
      beatTimes: [],
      downbeatTimes: [],
    };
  }

  const mono = getMonoSamples(buffer);
  // 10ms hop => 100 Hz onset resolution
  const hopSec = 0.01;
  const hopSamples = Math.max(64, Math.round(sr * hopSec));
  const frameCount = Math.floor(mono.length / hopSamples);
  if (frameCount < 30) {
    return {
      bpm: 120,
      confidence: 0,
      beatOffsetSec: 0,
      barOffsetSec: 0,
      beatsPerBar: preferredBeatsPerBar,
      beatTimes: [],
      downbeatTimes: [],
    };
  }

  // RMS energy per 10ms frame + simple low-band emphasis (LPF diff) to catch kicks & bass notes
  const energy = new Float32Array(frameCount);
  const lowEnergy = new Float32Array(frameCount);
  let lp = 0;
  const lpAlpha = 0.14;
  for (let f = 0; f < frameCount; f++) {
    const start = f * hopSamples;
    const end = Math.min(mono.length, start + hopSamples);
    let sum = 0;
    let lowSum = 0;
    for (let i = start; i < end; i++) {
      const s = mono[i];
      lp += (s - lp) * lpAlpha;
      sum += s * s;
      lowSum += lp * lp;
    }
    const inv = 1 / Math.max(1, end - start);
    energy[f] = Math.sqrt(sum * inv);
    lowEnergy[f] = Math.sqrt(lowSum * inv);
  }

  // Half-wave rectified onset strength with adaptive local threshold
  const onset = new Float32Array(frameCount);
  for (let f = 1; f < frameCount; f++) {
    const dAll = Math.max(0, energy[f] - energy[f - 1]);
    const dLow = Math.max(0, lowEnergy[f] - lowEnergy[f - 1]);
    onset[f] = dAll * 0.55 + dLow * 0.9;
  }

  // Subtract moving average over ~120ms so sustained notes don't blur beats
  const winHalf = 6;
  const cleanOnset = new Float32Array(frameCount);
  let meanOnset = 0;
  for (let f = 0; f < frameCount; f++) {
    let localSum = 0;
    let count = 0;
    const a = Math.max(0, f - winHalf);
    const b = Math.min(frameCount - 1, f + winHalf);
    for (let k = a; k <= b; k++) {
      localSum += onset[k];
      count++;
    }
    const diff = Math.max(0, onset[f] - (localSum / Math.max(1, count)) * 0.85);
    cleanOnset[f] = diff;
    meanOnset += diff;
  }

  if (meanOnset <= 1e-6) {
    return {
      bpm: 120,
      confidence: 0.1,
      beatOffsetSec: 0,
      barOffsetSec: 0,
      beatsPerBar: preferredBeatsPerBar,
      beatTimes: generateBeatGrid(duration, 120, 0),
      downbeatTimes: generateDownbeatGrid(duration, 120, 0, preferredBeatsPerBar),
    };
  }

  // Analyze up to first 45s to keep UI crisp
  const maxAnalyzeFrames = Math.min(frameCount, 4500);
  const frameRate = sr / hopSamples; // ~100 Hz

  const minBpm = 62;
  const maxBpm = 178;
  const minLag = Math.max(20, Math.floor((60 * frameRate) / maxBpm));
  const maxLag = Math.min(Math.floor(maxAnalyzeFrames * 0.5), Math.ceil((60 * frameRate) / minBpm));

  let bestScore = -1;
  let secondScore = -1;
  let bestLag = Math.round((60 * frameRate) / 120);
  const lagScores = new Float32Array(maxLag + 2);

  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0;
    let normA = 0;
    for (let i = 0; i < maxAnalyzeFrames - lag; i++) {
      const x = cleanOnset[i];
      sum += x * cleanOnset[i + lag];
      // Also softly reinforce 2x lag (half-tempo / 2-beat) & 4x lag (bar alignment)
      if (i + lag * 2 < maxAnalyzeFrames) {
        sum += 0.32 * x * cleanOnset[i + lag * 2];
      }
      normA += x * x;
    }
    const rawCorr = normA > 1e-8 ? sum / normA : 0;
    const candBpm = (60 * frameRate) / lag;
    // Gentle prior favoring standard musical range (~92..146 BPM) to resolve 2x/0.5x octave ambiguity
    const logRatio = Math.log2(candBpm / 116);
    const prior = Math.exp(-0.5 * (logRatio / 0.55) * (logRatio / 0.55));
    const score = rawCorr * (0.76 + 0.24 * prior);
    lagScores[lag] = score;
    if (score > bestScore) {
      secondScore = bestScore;
      bestScore = score;
      bestLag = lag;
    } else if (score > secondScore) {
      secondScore = score;
    }
  }

  // Parabolic interpolation around bestLag for sub-frame BPM accuracy
  let refinedLag = bestLag;
  if (bestLag > minLag && bestLag < maxLag) {
    const y0 = lagScores[bestLag - 1];
    const y1 = lagScores[bestLag];
    const y2 = lagScores[bestLag + 1];
    const denom = 2 * (y0 - 2 * y1 + y2);
    if (Math.abs(denom) > 1e-8) {
      const delta = Math.max(-0.5, Math.min(0.5, (y0 - y2) / denom));
      refinedLag = bestLag + delta;
    }
  }

  let bpm = (60 * frameRate) / Math.max(1, refinedLag);
  // Round to nearest 0.5 BPM if close to integer/half
  const nearestInt = Math.round(bpm);
  if (Math.abs(bpm - nearestInt) < 0.38) {
    bpm = nearestInt;
  } else {
    bpm = Math.round(bpm * 10) / 10;
  }

  const beatPeriodSec = 60 / bpm;
  // Find best phase offset [0 .. beatPeriodSec) maximizing onset alignment
  const periodFrames = Math.max(4, Math.round(beatPeriodSec * frameRate));
  let bestPhaseFrame = 0;
  let bestPhaseEnergy = -1;
  for (let p = 0; p < periodFrames; p++) {
    let phaseSum = 0;
    let beatsTested = 0;
    for (let b = 0; b < 64; b++) {
      const center = Math.round(p + b * (beatPeriodSec * frameRate));
      if (center >= frameCount) break;
      const w0 = Math.max(0, center - 1);
      const w1 = Math.min(frameCount - 1, center + 1);
      let peakLocal = 0;
      for (let k = w0; k <= w1; k++) {
        if (cleanOnset[k] > peakLocal) peakLocal = cleanOnset[k];
      }
      phaseSum += peakLocal;
      beatsTested++;
    }
    const avg = beatsTested > 0 ? phaseSum / beatsTested : 0;
    if (avg > bestPhaseEnergy) {
      bestPhaseEnergy = avg;
      bestPhaseFrame = p;
    }
  }

  let beatOffsetSec = bestPhaseFrame / frameRate;
  // If first beat is within 25ms of 0.0s, snap cleanly to 0
  if (beatOffsetSec < 0.025) beatOffsetSec = 0;

  // Determine strongest downbeat out of 0..(beatsPerBar-1) for measure alignment
  let bestDownbeatIndex = 0;
  let bestDownbeatStrength = -1;
  const barStep = preferredBeatsPerBar;
  for (let phaseBeat = 0; phaseBeat < barStep; phaseBeat++) {
    let acc = 0;
    let count = 0;
    for (let k = phaseBeat; k < 64; k += barStep) {
      const t = beatOffsetSec + k * beatPeriodSec;
      if (t >= duration) break;
      const f = Math.min(frameCount - 1, Math.max(0, Math.round(t * frameRate)));
      acc += lowEnergy[f] * 0.7 + cleanOnset[f] * 0.6;
      count++;
    }
    const avg = count > 0 ? acc / count : 0;
    if (avg > bestDownbeatStrength) {
      bestDownbeatStrength = avg;
      bestDownbeatIndex = phaseBeat;
    }
  }

  const barOffsetSec = beatOffsetSec + bestDownbeatIndex * beatPeriodSec;
  const confidence =
    bestScore > 0 ? Math.min(1, Math.max(0.15, bestScore / (bestScore + Math.max(0.01, secondScore * 0.45)))) : 0.25;

  const beatTimes = generateBeatGrid(duration, bpm, beatOffsetSec);
  const downbeatTimes = generateDownbeatGrid(duration, bpm, barOffsetSec, preferredBeatsPerBar);

  return {
    bpm,
    confidence: Number(confidence.toFixed(2)),
    beatOffsetSec: Number(beatOffsetSec.toFixed(4)),
    barOffsetSec: Number(barOffsetSec.toFixed(4)),
    beatsPerBar: preferredBeatsPerBar,
    beatTimes,
    downbeatTimes,
  };
}

export function generateBeatGrid(durationSec: number, bpm: number, beatOffsetSec: number): number[] {
  if (!Number.isFinite(bpm) || bpm <= 10 || durationSec <= 0) return [];
  const step = 60 / bpm;
  let t = beatOffsetSec;
  while (t - step >= 0) t -= step;
  if (t < 0) t += step;
  const out: number[] = [];
  for (; t <= durationSec + 0.0005; t += step) {
    out.push(Number(t.toFixed(4)));
  }
  return out;
}

export function generateDownbeatGrid(
  durationSec: number,
  bpm: number,
  barOffsetSec: number,
  beatsPerBar: AudioBeatSignature = 4
): number[] {
  if (!Number.isFinite(bpm) || bpm <= 10 || durationSec <= 0) return [];
  const barDur = (60 / bpm) * beatsPerBar;
  let t = barOffsetSec;
  while (t - barDur >= 0) t -= barDur;
  if (t < 0) t += barDur;
  const out: number[] = [];
  for (; t <= durationSec + 0.0005; t += barDur) {
    out.push(Number(t.toFixed(4)));
  }
  return out;
}

export function findNearestZeroCrossing(
  buffer: AudioBuffer,
  targetSec: number,
  windowMs = 12
): number {
  const sr = buffer.sampleRate || 44100;
  const data = buffer.getChannelData(0);
  if (!data || data.length < 4) return Math.max(0, Math.min(buffer.duration, targetSec));

  const center = Math.max(1, Math.min(data.length - 2, Math.round(targetSec * sr)));
  const radius = Math.max(4, Math.round((windowMs / 1000) * sr));
  const lo = Math.max(1, center - radius);
  const hi = Math.min(data.length - 2, center + radius);

  let bestIdx = center;
  let bestDist = Infinity;
  let bestAbs = Infinity;

  for (let i = lo; i <= hi; i++) {
    const a = data[i - 1];
    const b = data[i];
    const crossed = (a <= 0 && b >= 0) || (a >= 0 && b <= 0);
    const dist = Math.abs(i - center);
    if (crossed) {
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    } else if (bestDist === Infinity) {
      const mag = Math.abs(b);
      if (mag < bestAbs) {
        bestAbs = mag;
        bestIdx = i;
      }
    }
  }

  return Math.max(0, Math.min(buffer.duration, bestIdx / sr));
}

export function quantizeLoopToMeasures(params: {
  trimStartSec: number;
  trimEndSec: number;
  bpm: number;
  beatOffsetSec: number;
  beatsPerBar: AudioBeatSignature;
  buffer: AudioBuffer;
  zeroCrossingSnap?: boolean;
}): LoopQuantizeResult {
  const { trimStartSec, trimEndSec, bpm, beatOffsetSec, beatsPerBar, buffer, zeroCrossingSnap = true } = params;
  const dur = buffer.duration;
  const safeBpm = Math.max(40, Math.min(240, bpm || 120));
  const beatDur = 60 / safeBpm;
  const barDur = beatDur * beatsPerBar;

  // Snap trimStart to nearest beat (or bar start if within 0.35 beat)
  const relStart = trimStartSec - beatOffsetSec;
  const nearestBeatIdx = Math.round(relStart / beatDur);
  let snappedStart = Math.max(0, beatOffsetSec + nearestBeatIdx * beatDur);
  if (snappedStart >= dur - beatDur * 0.5) {
    snappedStart = Math.max(0, beatOffsetSec);
  }

  // Pick nearest whole number of bars matching current selection length
  const currentLen = Math.max(beatDur, trimEndSec - snappedStart);
  let barsCount = Math.max(1, Math.round(currentLen / barDur));
  while (barsCount > 1 && snappedStart + barsCount * barDur > dur + 0.03) {
    barsCount--;
  }
  let snappedEnd = snappedStart + barsCount * barDur;
  if (snappedEnd > dur) {
    // Try shifting start earlier by whole beats if needed, or clamp to whole beats
    const maxBeats = Math.max(1, Math.floor((dur - snappedStart + 0.015) / beatDur));
    snappedEnd = Math.min(dur, snappedStart + maxBeats * beatDur);
  }

  if (zeroCrossingSnap) {
    if (snappedStart > 0.005) {
      snappedStart = findNearestZeroCrossing(buffer, snappedStart, 8);
    }
    if (snappedEnd < dur - 0.005) {
      snappedEnd = findNearestZeroCrossing(buffer, snappedEnd, 8);
    }
  }

  return {
    trimStartSec: Number(Math.max(0, snappedStart).toFixed(4)),
    trimEndSec: Number(Math.min(dur, Math.max(snappedStart + 0.05, snappedEnd)).toFixed(4)),
    barsCount,
    beatsPerBar,
    bpm: safeBpm,
  };
}

function encodeWavFromAudioBuffer(channelsData: Float32Array[], sampleRate: number): ArrayBuffer {
  const numChannels = channelsData.length;
  const numSamples = channelsData[0]?.length ?? 0;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numSamples * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // bits per sample
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channelsData[ch][i] || 0));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return buffer;
}

export function audioBufferToWavArrayBuffer(buffer: AudioBuffer): ArrayBuffer {
  const chCount = Math.max(1, Math.min(2, buffer.numberOfChannels));
  const channels: Float32Array[] = [];
  for (let ch = 0; ch < chCount; ch++) {
    channels.push(new Float32Array(buffer.getChannelData(ch)));
  }
  return encodeWavFromAudioBuffer(channels, buffer.sampleRate);
}

/**
 * Renders trimmed, faded, optionally loop-crossfaded & normalized audio to 16-bit PCM WAV.
 */
export function renderEditedAudioToWav(
  source: AudioBuffer,
  opts: RenderEditOptions
): { wavBuffer: ArrayBuffer; durationSec: number; peaks: number[] } {
  const sr = source.sampleRate || 44100;
  const totalSamples = source.length;
  const startIdx = Math.max(0, Math.min(totalSamples - 1, Math.round(opts.trimStartSec * sr)));
  const endIdx = Math.max(startIdx + Math.max(16, Math.round(0.02 * sr)), Math.min(totalSamples, Math.round(opts.trimEndSec * sr)));
  const outLen = Math.max(16, endIdx - startIdx);
  const chCount = Math.max(1, Math.min(2, source.numberOfChannels));
  const vol = Math.max(0.05, Math.min(2.0, opts.volume ?? 1));

  const fadeInSamples = Math.min(Math.floor(outLen * 0.48), Math.max(0, Math.round((opts.fadeInSec || 0) * sr)));
  const fadeOutSamples = Math.min(Math.floor(outLen * 0.48), Math.max(0, Math.round((opts.fadeOutSec || 0) * sr)));
  const crossfadeSamples = Math.min(
    Math.floor(outLen * 0.2),
    Math.max(0, Math.round((opts.loopCrossfadeSec || 0) * sr))
  );

  const channels: Float32Array[] = [];
  let maxPeak = 0.0001;

  for (let ch = 0; ch < chCount; ch++) {
    const src = source.getChannelData(ch);
    const dst = new Float32Array(outLen);

    for (let i = 0; i < outLen; i++) {
      let s = src[startIdx + i] * vol;

      // Optional seamless loop crossfade: blend tail into pre-start (or wrapped head) so loop splice is click-free
      if (crossfadeSamples > 8 && i >= outLen - crossfadeSamples) {
        const t = (i - (outLen - crossfadeSamples)) / crossfadeSamples; // 0..1
        const fadeTail = Math.cos(t * Math.PI * 0.5);
        const fadeHead = Math.sin(t * Math.PI * 0.5);
        const preStartIdx = startIdx - (crossfadeSamples - (i - (outLen - crossfadeSamples)));
        const headSample =
          preStartIdx >= 0
            ? src[preStartIdx] * vol
            : src[startIdx + (i - (outLen - crossfadeSamples))] * vol * 0.65;
        s = s * fadeTail + headSample * fadeHead;
      }

      // Fade In envelope
      if (fadeInSamples > 0 && i < fadeInSamples) {
        const p = i / fadeInSamples;
        const env = opts.fadeCurve === 'linear' ? p : 0.5 - 0.5 * Math.cos(Math.PI * p);
        s *= env;
      }

      // Fade Out envelope
      if (fadeOutSamples > 0 && i >= outLen - fadeOutSamples) {
        const rem = outLen - 1 - i;
        const p = rem / fadeOutSamples;
        const env = opts.fadeCurve === 'linear' ? p : 0.5 - 0.5 * Math.cos(Math.PI * p);
        s *= env;
      }

      dst[i] = s;
      const absS = Math.abs(s);
      if (absS > maxPeak) maxPeak = absS;
    }

    channels.push(dst);
  }

  if (opts.normalize && maxPeak > 0.01) {
    const normGain = 0.92 / maxPeak;
    for (const dst of channels) {
      for (let i = 0; i < dst.length; i++) {
        dst[i] *= normGain;
      }
    }
  } else if (maxPeak > 0.99) {
    // Prevent harsh digital clipping
    const safeGain = 0.98 / maxPeak;
    for (const dst of channels) {
      for (let i = 0; i < dst.length; i++) {
        dst[i] *= safeGain;
      }
    }
  }

  // Peak extraction without constructing a full AudioBuffer
  const peaks: number[] = [];
  const bars = 96;
  let peakNorm = 0.0001;
  const ch0 = channels[0];
  const ch1 = channels[1] ?? ch0;
  for (let b = 0; b < bars; b++) {
    const a = Math.floor((b * outLen) / bars);
    const z = Math.min(outLen, Math.max(a + 1, Math.floor(((b + 1) * outLen) / bars)));
    let p = 0;
    const stride = z - a > 1024 ? Math.floor((z - a) / 256) : 1;
    for (let i = a; i < z; i += stride) {
      const v = Math.max(Math.abs(ch0[i]), Math.abs(ch1[i]));
      if (v > p) p = v;
    }
    if (p > peakNorm) peakNorm = p;
    peaks.push(p);
  }
  const scaledPeaks = peaks.map((p) =>
    Math.min(1, Math.max(0.03, Number((p / (peakNorm > 0.02 ? peakNorm : 1)).toFixed(3))))
  );

  return {
    wavBuffer: encodeWavFromAudioBuffer(channels, sr),
    durationSec: outLen / sr,
    peaks: scaledPeaks,
  };
}

/**
 * Renders any built-in starter SFX or Music preset using OfflineAudioContext so it has
 * a real AudioBuffer, real waveform peaks, and can be trimmed/faded/quantized in the editor.
 */
export async function renderBuiltinPresetToBuffer(presetId: string): Promise<{
  buffer: AudioBuffer;
  wavBuffer: ArrayBuffer;
  peaks: number[];
}> {
  const spec = BUILTIN_AUDIO_PRESETS.find((p) => p.presetId === presetId) ?? BUILTIN_AUDIO_PRESETS[0];
  const sr = 44100;
  const length = Math.max(1024, Math.round(spec.durationSec * sr));
  const OfflineCtx =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  const ctx = new OfflineCtx(2, length, sr);

  const master = ctx.createGain();
  master.gain.setValueAtTime(0.85, 0);
  master.connect(ctx.destination);

  const playNote = (
    time: number,
    freq: number,
    dur: number,
    wave: OscillatorType,
    vol: number,
    endFreq?: number,
    attack = 0.012
  ) => {
    if (time >= spec.durationSec) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(Math.max(20, freq), time);
    if (endFreq !== undefined && endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), time + dur);
    }
    const clampedDur = Math.min(dur, Math.max(0.02, spec.durationSec - time));
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(vol, time + Math.min(attack, clampedDur * 0.4));
    g.gain.exponentialRampToValueAtTime(0.0001, time + clampedDur);
    osc.connect(g);
    g.connect(master);
    osc.start(time);
    osc.stop(time + clampedDur + 0.01);
  };

  const addNoiseBurst = (
    time: number,
    dur: number,
    vol: number,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd?: number,
    q = 1.2
  ) => {
    const nLen = Math.max(64, Math.floor(dur * sr));
    const buf = ctx.createBuffer(1, nLen, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < nLen; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (nLen * 0.35));
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freqStart, time);
    if (freqEnd !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), time + dur);
    }
    filter.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(master);
    src.start(time);
  };

  switch (presetId) {
    case 'sfx_spring_jump':
      playNote(0, 210, 0.24, 'sine', 0.45, 620, 0.008);
      playNote(0.02, 320, 0.2, 'triangle', 0.2, 860, 0.01);
      break;
    case 'sfx_double_hop':
      playNote(0, 260, 0.12, 'sine', 0.36, 480, 0.006);
      playNote(0.11, 390, 0.22, 'triangle', 0.4, 880, 0.006);
      break;
    case 'sfx_coin_pickup':
      playNote(0, 987.77, 0.09, 'sine', 0.34);
      playNote(0.075, 1318.51, 0.32, 'sine', 0.38);
      playNote(0.075, 2637.02, 0.24, 'triangle', 0.12);
      break;
    case 'sfx_gem_chime':
      playNote(0, 1046.5, 0.3, 'sine', 0.28);
      playNote(0.06, 1318.5, 0.34, 'sine', 0.26);
      playNote(0.12, 1567.98, 0.42, 'triangle', 0.24);
      playNote(0.18, 2093.0, 0.46, 'sine', 0.22);
      break;
    case 'sfx_sword_hit':
      addNoiseBurst(0, 0.16, 0.45, 'bandpass', 1800, 420, 1.4);
      playNote(0, 260, 0.16, 'sawtooth', 0.35, 68, 0.003);
      playNote(0.01, 880, 0.12, 'triangle', 0.16, 220, 0.003);
      break;
    case 'sfx_punch_thud':
      playNote(0, 155, 0.2, 'sine', 0.55, 42, 0.003);
      addNoiseBurst(0, 0.11, 0.3, 'lowpass', 580, 140, 0.9);
      break;
    case 'sfx_magic_sparkle':
      [784, 987.8, 1174.7, 1568, 1975.5, 2349.3].forEach((f, idx) => {
        playNote(idx * 0.055, f, 0.36, 'sine', 0.22 - idx * 0.02, f * 1.15);
      });
      break;
    case 'sfx_ui_select':
      playNote(0, 680, 0.09, 'sine', 0.28, 920, 0.004);
      break;
    case 'sfx_door_creak':
      playNote(0, 190, 0.26, 'sawtooth', 0.22, 265, 0.03);
      playNote(0.22, 265, 0.34, 'triangle', 0.2, 165, 0.02);
      addNoiseBurst(0.05, 0.35, 0.12, 'bandpass', 620, 380, 3.0);
      break;
    case 'sfx_water_splash':
      addNoiseBurst(0, 0.36, 0.45, 'bandpass', 1200, 320, 1.3);
      playNote(0.03, 310, 0.12, 'sine', 0.18, 620);
      playNote(0.11, 440, 0.11, 'sine', 0.14, 780);
      break;
    case 'sfx_wood_chop':
      addNoiseBurst(0, 0.13, 0.44, 'bandpass', 720, 210, 1.8);
      playNote(0, 200, 0.11, 'triangle', 0.42, 74, 0.002);
      break;
    case 'sfx_hurt_zap':
      playNote(0, 340, 0.24, 'square', 0.28, 105, 0.004);
      addNoiseBurst(0, 0.14, 0.2, 'highpass', 1100, 500, 1.0);
      break;
    case 'mus_adventure_meadow': {
      // 120 BPM, 4/4, 4 bars = 16 beats = 8.0s
      const beat = 60 / 120;
      const chords = [
        [293.66, 369.99, 440.0, 587.33], // D
        [246.94, 293.66, 369.99, 493.88], // Bm
        [196.0, 246.94, 293.66, 392.0], // G
        [220.0, 277.18, 329.63, 440.0], // A
      ];
      for (let bar = 0; bar < 4; bar++) {
        const ch = chords[bar];
        const barStart = bar * 4 * beat;
        for (let b = 0; b < 4; b++) {
          const t = barStart + b * beat;
          // Kick on 1 & 3, crisp light snare/hat on 2 & 4
          if (b === 0 || b === 2) {
            playNote(t, 115, 0.14, 'sine', 0.26, 48, 0.004);
          } else {
            addNoiseBurst(t, 0.08, 0.14, 'highpass', 2400, 1800, 0.8);
          }
          // Offbeat shaker
          addNoiseBurst(t + beat * 0.5, 0.04, 0.06, 'highpass', 4200, 3800, 1.0);
          // Warm bass
          playNote(t, ch[0] * 0.5, beat * 0.85, 'triangle', 0.2, undefined, 0.015);
          // Marimba eighth-note arpeggio
          const n1 = ch[(b * 2) % ch.length];
          const n2 = ch[(b * 2 + 1) % ch.length];
          playNote(t, n1, beat * 0.45, 'triangle', 0.16, undefined, 0.008);
          playNote(t + beat * 0.5, n2, beat * 0.45, 'sine', 0.14, undefined, 0.008);
        }
      }
      break;
    }
    case 'mus_calm_glade': {
      // 90 BPM, 4 bars = 10.6667s
      const beat = 60 / 90;
      const chords = [
        [261.63, 329.63, 392.0, 493.88], // Cmaj7
        [220.0, 261.63, 329.63, 392.0], // Am7
        [174.61, 220.0, 261.63, 329.63], // Fmaj7
        [196.0, 246.94, 293.66, 392.0], // G6
      ];
      for (let bar = 0; bar < 4; bar++) {
        const ch = chords[bar];
        const barStart = bar * 4 * beat;
        // Soft pad chord
        ch.forEach((f) => playNote(barStart, f, beat * 3.8, 'sine', 0.08, undefined, 0.18));
        // Gentle bell melody
        [0, 1.5, 2.5, 3].forEach((bOff, idx) => {
          playNote(barStart + bOff * beat, ch[idx % ch.length] * 2, beat * 1.1, 'sine', 0.11, undefined, 0.02);
        });
      }
      break;
    }
    case 'mus_battle_clash': {
      // 140 BPM, 4 bars = 6.8571s
      const beat = 60 / 140;
      const roots = [146.83, 146.83, 130.81, 164.81]; // D, D, C, E
      const lead = [587.33, 659.25, 698.46, 587.33, 523.25, 587.33, 659.25, 783.99];
      for (let bar = 0; bar < 4; bar++) {
        const root = roots[bar];
        const barStart = bar * 4 * beat;
        for (let b = 0; b < 4; b++) {
          const t = barStart + b * beat;
          playNote(t, 130, 0.12, 'sine', 0.3, 46, 0.003);
          if (b === 1 || b === 3) {
            addNoiseBurst(t, 0.1, 0.2, 'bandpass', 2000, 900, 0.9);
          }
          addNoiseBurst(t + beat * 0.5, 0.04, 0.09, 'highpass', 5000, 4200, 1.0);
          // Driving 8th bass
          playNote(t, root, beat * 0.44, 'sawtooth', 0.14, undefined, 0.006);
          playNote(t + beat * 0.5, root, beat * 0.44, 'sawtooth', 0.12, undefined, 0.006);
          // Heroic synth lead
          const lNote = lead[(bar * 2 + Math.floor(b / 2)) % lead.length];
          if (b % 2 === 0) {
            playNote(t, lNote, beat * 0.85, 'square', 0.09, undefined, 0.01);
          }
        }
      }
      break;
    }
    case 'mus_victory_fanfare': {
      // 124 BPM, 2 bars = 3.871s one-off
      const beat = 60 / 124;
      const hits: [number, number, number][] = [
        [0, 523.25, 0.45],
        [0.5, 659.25, 0.45],
        [1.0, 783.99, 0.45],
        [1.5, 1046.5, 1.2],
        [3.0, 783.99, 0.7],
        [4.0, 1046.5, 3.6],
      ];
      hits.forEach(([b, f, d]) => {
        const t = b * beat;
        playNote(t, f, d * beat, 'triangle', 0.24, undefined, 0.015);
        playNote(t, f * 0.5, d * beat, 'sawtooth', 0.11, undefined, 0.02);
        if (b === 0 || b === 1.5 || b === 4) {
          playNote(t, 120, 0.14, 'sine', 0.26, 48, 0.004);
        }
      });
      break;
    }
    case 'mus_victory_loop': {
      // 124 BPM, 4 bars = 7.7419s loop
      const beat = 60 / 124;
      const melody = [523.25, 659.25, 783.99, 1046.5, 880.0, 783.99, 659.25, 783.99];
      for (let bar = 0; bar < 4; bar++) {
        const barStart = bar * 4 * beat;
        const bass = bar === 1 ? 174.61 : bar === 2 ? 196.0 : 130.81;
        for (let b = 0; b < 4; b++) {
          const t = barStart + b * beat;
          if (b === 0 || b === 2) playNote(t, 125, 0.13, 'sine', 0.24, 48, 0.004);
          else addNoiseBurst(t, 0.07, 0.14, 'highpass', 2600, 1800, 0.9);
          playNote(t, bass, beat * 0.75, 'triangle', 0.18, undefined, 0.01);
          playNote(t, melody[(bar * 4 + b) % melody.length], beat * 0.65, 'triangle', 0.17, undefined, 0.01);
        }
      }
      break;
    }
    case 'mus_tense_cavern': {
      // 105 BPM, 4 bars = 9.1429s
      const beat = 60 / 105;
      const pattern = [110, 116.54, 110, 130.81, 103.83, 110, 123.47, 110];
      for (let bar = 0; bar < 4; bar++) {
        const barStart = bar * 4 * beat;
        for (let b = 0; b < 4; b++) {
          const t = barStart + b * beat;
          playNote(t, 65.41, beat * 0.85, 'sine', 0.26, 55, 0.01);
          if (b === 0) addNoiseBurst(t, 0.18, 0.12, 'lowpass', 420, 120, 1.4);
          const f = pattern[(bar * 4 + b) % pattern.length];
          playNote(t + beat * 0.5, f * 2, beat * 0.35, 'sawtooth', 0.08, undefined, 0.008);
        }
      }
      break;
    }
    case 'mus_mystery_woods':
    default: {
      // 96 BPM, 4 bars = 10.0s
      const beat = 60 / 96;
      const notes = [329.63, 392.0, 493.88, 622.25, 493.88, 392.0];
      for (let bar = 0; bar < 4; bar++) {
        const barStart = bar * 4 * beat;
        playNote(barStart, 164.81, beat * 3.8, 'sine', 0.14, undefined, 0.22);
        for (let b = 0; b < 4; b++) {
          const t = barStart + b * beat;
          playNote(t, notes[(bar * 3 + b) % notes.length], beat * 0.9, 'sine', 0.14, undefined, 0.02);
        }
      }
      break;
    }
  }

  const rendered = await ctx.startRendering();
  const wavBuffer = audioBufferToWavArrayBuffer(rendered);
  const peaks = extractWaveformPeaks(rendered, 96);
  return { buffer: rendered, wavBuffer, peaks };
}

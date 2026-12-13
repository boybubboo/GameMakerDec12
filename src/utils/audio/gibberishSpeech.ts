import type {
  CharacterVoiceProfile,
  DialogueVoiceConfig,
  EntityKind,
  GibberishVoiceArchetype,
  GibberishVoiceMood,
} from '../../types/maker';

export type ResolvedVoiceArchetype = Exclude<GibberishVoiceArchetype, 'auto'>;
export type ResolvedVoiceMood = Exclude<GibberishVoiceMood, 'auto'>;
export type SpeechVowel = 'ah' | 'ee' | 'oo' | 'uh';

export interface SpeechVisemeFrame {
  openAh: number;
  roundOo: number;
  wideEe: number;
  close: number;
  smile: number;
  snarl: number;
  upperMouthCurve?: number;
  upperTeethCurve?: number;
  lowerTeethCurve?: number;
  mouthSize?: number;
  teeth?: number;
  pursed?: number;
  upperTeeth?: number;
  lowerTeeth?: number;
  upperTeethDepth?: number;
  lowerTeethDepth?: number;
  upperTeethThickness?: number;
  lowerTeethThickness?: number;
  tongueWidth?: number;
  tongueOut?: number;
  tongueLift?: number;
  tongueTip?: number;
  /** Optional raw GLB shape-key weights (e.g. CC5/ARKit morph names -> 0..1) for exact viseme sculpting. */
  morphOverrides?: Record<string, number>;
  /** Optional direct jaw bone drop amount (0..1) for CC_Base_JawRoot / Jaw bone when sculpting custom visemes. */
  jawBoneAmount?: number;
  /** When true, morphOverrides + jawBoneAmount replace auto-mapped mouth channels cleanly. */
  useDirectMorphs?: boolean;
  /** Multiplier for auto-mapped external mouth channels (default 1.0; does not scale direct morphOverrides). */
  mouthIntensity?: number;
  energy: number;
  headBob: number;
  headTilt: number;
  isSpeaking: boolean;
  mood: ResolvedVoiceMood;
}

export function createNeutralSpeechVisemeFrame(): SpeechVisemeFrame {
  return {
    openAh: 0,
    roundOo: 0,
    wideEe: 0,
    close: 0,
    smile: 0,
    snarl: 0,
    upperMouthCurve: 0,
    upperTeethCurve: 0,
    lowerTeethCurve: 0,
    mouthSize: 0,
    energy: 0,
    headBob: 0,
    headTilt: 0,
    isSpeaking: false,
    mood: 'friendly',
  };
}

export interface GibberishSyllableEvent {
  startSec: number;
  durationSec: number;
  vowel: SpeechVowel;
  consonantPlosive: boolean;
  pitchHz: number;
  pitchMidHz?: number;
  pitchEndHz: number;
  formantJitter?: number;
  energy: number;
  stress: number;
  headNodDir: number;
  mood: ResolvedVoiceMood;
}

export interface GibberishUtterancePlan {
  text: string;
  archetype: ResolvedVoiceArchetype;
  mood: ResolvedVoiceMood;
  basePitchHz: number;
  tractScale: number;
  grit: number;
  subMix: number;
  expressiveness: number;
  totalDurationSec: number;
  syllables: GibberishSyllableEvent[];
}

export interface VoiceInferenceContext {
  name?: string;
  presetId?: string;
  entityKind?: EntityKind | 'hero' | 'enemy' | 'boss';
  isBoss?: boolean;
  characterVoice?: CharacterVoiceProfile;
  dialogueVoice?: DialogueVoiceConfig;
}

export interface ArchetypeVoiceSpec {
  label: string;
  basePitchHz: number;
  tractScale: number;
  grit: number;
  subMix: number;
  cadenceScale: number;
  melodicRange: number;
  primaryWave: OscillatorType;
  warmthMix: number;
}

export const VOICE_ARCHETYPE_SPECS: Record<ResolvedVoiceArchetype, ArchetypeVoiceSpec> = {
  feminine: {
    label: 'Feminine',
    basePitchHz: 305,
    tractScale: 1.18,
    grit: 0.02,
    subMix: 0,
    cadenceScale: 1.08,
    melodicRange: 0.22,
    primaryWave: 'sawtooth',
    warmthMix: 0.55,
  },
  masculine: {
    label: 'Masculine',
    basePitchHz: 148,
    tractScale: 0.94,
    grit: 0.08,
    subMix: 0.14,
    cadenceScale: 0.95,
    melodicRange: 0.16,
    primaryWave: 'sawtooth',
    warmthMix: 0.38,
  },
  child: {
    label: 'Child / Sprite',
    basePitchHz: 388,
    tractScale: 1.32,
    grit: 0.0,
    subMix: 0,
    cadenceScale: 1.18,
    melodicRange: 0.28,
    primaryWave: 'triangle',
    warmthMix: 0.65,
  },
  elder: {
    label: 'Elder / Wise',
    basePitchHz: 132,
    tractScale: 0.92,
    grit: 0.14,
    subMix: 0.18,
    cadenceScale: 0.82,
    melodicRange: 0.15,
    primaryWave: 'sawtooth',
    warmthMix: 0.45,
  },
  villain: {
    label: 'Villain / Aggressive',
    basePitchHz: 102,
    tractScale: 0.82,
    grit: 0.48,
    subMix: 0.42,
    cadenceScale: 0.92,
    melodicRange: 0.2,
    primaryWave: 'sawtooth',
    warmthMix: 0.15,
  },
  monster: {
    label: 'Monster / Boss',
    basePitchHz: 74,
    tractScale: 0.72,
    grit: 0.68,
    subMix: 0.62,
    cadenceScale: 0.78,
    melodicRange: 0.18,
    primaryWave: 'sawtooth',
    warmthMix: 0.1,
  },
  whimsical: {
    label: 'Whimsical',
    basePitchHz: 256,
    tractScale: 1.1,
    grit: 0.02,
    subMix: 0,
    cadenceScale: 1.12,
    melodicRange: 0.3,
    primaryWave: 'triangle',
    warmthMix: 0.58,
  },
};

export const VOICE_MOOD_LABELS: Record<ResolvedVoiceMood, string> = {
  whimsical: 'Whimsical',
  friendly: 'Friendly',
  curious: 'Curious',
  excited: 'Excited',
  somber: 'Somber',
  aggressive: 'Aggressive',
  menacing: 'Menacing',
};

// Classic vowel formant pairs (Hz) for adult neutral vocal tract (scaled by tractScale)
const VOWEL_FORMANTS: Record<SpeechVowel, [number, number]> = {
  ah: [740, 1220],
  ee: [310, 2240],
  oo: [410, 860],
  uh: [560, 1340],
};

function hashString(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

export function inferVoiceArchetype(ctx: VoiceInferenceContext): ResolvedVoiceArchetype {
  const override = ctx.dialogueVoice?.voiceArchetype ?? ctx.characterVoice?.archetype;
  if (override && override !== 'auto') return override;

  const haystack = `${ctx.presetId ?? ''} ${ctx.name ?? ''}`.toLowerCase();

  if (
    ctx.isBoss ||
    ctx.entityKind === 'boss' ||
    /\b(boss|dragon|ogre|troll|giant|demon|golem|titan|beast|kraken|hydra|monster|yeti|bruteboss)\b/.test(
      haystack
    )
  ) {
    return 'monster';
  }
  if (
    ctx.entityKind === 'baddie' ||
    ctx.entityKind === 'enemy' ||
    /\b(villain|bandit|goblin|orc|pirate|skeleton|raider|witch|warlock|rogue|thief|imp|baddie|evil|dark|shadow|skull|fang)\b/.test(
      haystack
    )
  ) {
    return 'villain';
  }
  if (
    haystack.includes('female') ||
    /\b(female|woman|lady|girl|princess|queen|maiden|witch|fairy|pixie|sister|mother|mom|aunt|her|she|elena|luna|aria|maya|claire|sophia|bella|rose|lily|iris|vera|nora|fiona|heroine)\b/.test(
      haystack
    )
  ) {
    return 'feminine';
  }
  if (/\b(child|kid|boy|sprite|chibi|gnome|elf|pixie|halfling|tiny|junior|pip)\b/.test(haystack)) {
    return 'child';
  }
  if (/\b(elder|wizard|sage|old|grandpa|grandma|master|hermit|chief|mayor|king|merlin)\b/.test(haystack)) {
    return 'elder';
  }
  if (
    haystack.includes('story') ||
    /\b(jester|bard|clown|fox|cat|bunny|rabbit|dog|bear|penguin|owl|frog|duck|critter|mascot)\b/.test(
      haystack
    )
  ) {
    return 'whimsical';
  }
  return 'masculine';
}

export function inferLineMood(
  text: string,
  entityKind?: EntityKind | 'hero' | 'enemy' | 'boss',
  moodOverride?: GibberishVoiceMood,
  characterDefaultMood?: GibberishVoiceMood,
  isBoss?: boolean
): ResolvedVoiceMood {
  const chosen = moodOverride && moodOverride !== 'auto'
    ? moodOverride
    : characterDefaultMood && characterDefaultMood !== 'auto'
      ? characterDefaultMood
      : 'auto';
  if (chosen !== 'auto') return chosen;

  const trimmed = text.trim();
  const lower = trimmed.toLowerCase();
  const isBossRole = Boolean(isBoss || entityKind === 'boss');
  const isHostileRole = isBossRole || entityKind === 'baddie' || entityKind === 'enemy';

  const hasAggressiveWords =
    /\b(destroy|crush|fool|fools|halt|die|attack|beware|curse|steal|fight|burn|doom|wrath|mine|scram|leave|never|pathetic|weak|tremble|dare|stop|intruder|trespass|battle|revenge|smite|roar|grr|arrgh)\b/.test(
      lower
    );
  const hasSomberWords =
    /\b(sorry|alas|lost|sad|darkness|fear|miss|tired|sigh|tragedy|broken|alone|gone|farewell|weary|shadow|grief|hope|please)\b/.test(
      lower
    );
  const hasWhimsicalWords =
    /\b(magic|wonder|whimsy|shiny|sparkles|adventure|hooray|yay|delight|marvellous|marvelous|curious|friend|welcome|hello|greetings|tea|cake|treasure|lovely|jolly|haha|hehe|ooh|whee|splendid)\b/.test(
      lower
    );

  const exclCount = (trimmed.match(/!/g) ?? []).length;
  const hasQuestion = trimmed.includes('?');
  const hasEllipsis = /\.{2,}|…/.test(trimmed);
  const uppercaseWords = (trimmed.match(/\b[A-Z]{3,}\b/g) ?? []).length;

  if (hasAggressiveWords || (isHostileRole && (exclCount > 0 || uppercaseWords > 0))) {
    return isBossRole ? 'menacing' : 'aggressive';
  }
  if (isHostileRole) {
    if (hasWhimsicalWords) return 'whimsical';
    return isBossRole ? 'menacing' : 'aggressive';
  }
  if (hasSomberWords || (hasEllipsis && exclCount === 0)) {
    return 'somber';
  }
  if (hasQuestion && exclCount === 0) {
    return 'curious';
  }
  if (exclCount > 0 || uppercaseWords > 0) {
    return hasWhimsicalWords ? 'whimsical' : 'excited';
  }
  if (hasWhimsicalWords) {
    return 'whimsical';
  }
  return 'friendly';
}

let utteranceTakeCounter = 0;

function pickVowelFromCluster(
  cluster: string,
  fallbackIdx: number,
  takeHash: number,
  prevVowel: SpeechVowel | null
): SpeechVowel {
  const lower = cluster.toLowerCase();
  const cycle: SpeechVowel[] = ['ah', 'oo', 'ee', 'uh'];
  let primary: SpeechVowel | null = null;
  if (/[ou]/.test(lower)) {
    primary = (takeHash & 3) === 0 ? 'uh' : 'oo';
  } else if (/a/.test(lower)) {
    primary = (takeHash & 3) === 1 ? 'uh' : 'ah';
  } else if (/[eiy]/.test(lower)) {
    primary = (takeHash & 3) === 2 ? 'ah' : 'ee';
  }

  // Rotate vowel coloration across takes so repeated lines never sound identical
  const shift = (takeHash >>> 3) % 10;
  let candidate: SpeechVowel =
    primary && shift < 6 ? primary : cycle[(fallbackIdx + (takeHash & 7)) % cycle.length];

  if (prevVowel && candidate === prevVowel && ((takeHash >>> 5) & 1) === 1) {
    const altIdx = (cycle.indexOf(candidate) + 1 + ((takeHash >>> 7) % 3)) % cycle.length;
    candidate = cycle[altIdx];
  }
  return candidate;
}

function hasPlosiveStart(cluster: string): boolean {
  return /^[bpmfvdtkcgpq]/i.test(cluster);
}

/**
 * Maps the user's speakingSpeed slider (0.35 = very slow, 1.0 = relaxed average, 1.25 = brisk)
 * to a noticeably slower, unhurried characters-per-second target.
 */
export function computeEffectiveCadenceFactor(rawSpeed: number): number {
  const clamped = Math.max(0.35, Math.min(1.25, rawSpeed));
  const norm = (clamped - 0.35) / 0.9; // 0..1 across slider
  // 0.35 -> 0.25x (very slow), 1.0 -> 0.69x (relaxed default), 1.25 -> 0.96x (lively but never frantic)
  return 0.25 + 0.71 * Math.pow(norm, 1.32);
}

export function planGibberishUtterance(
  text: string,
  ctx: VoiceInferenceContext,
  options?: {
    typewriterEnabled?: boolean;
    typewriterSpeedCps?: number;
  }
): GibberishUtterancePlan {
  const archetype = inferVoiceArchetype(ctx);
  const spec = VOICE_ARCHETYPE_SPECS[archetype];
  const mood = inferLineMood(
    text,
    ctx.entityKind,
    ctx.dialogueVoice?.voiceMood,
    ctx.characterVoice?.mood,
    ctx.isBoss
  );

  const pitchShift = Math.max(
    0.7,
    Math.min(1.45, ctx.dialogueVoice?.pitchShift ?? ctx.characterVoice?.pitchShift ?? 1.0)
  );
  const speakingSpeed = Math.max(
    0.35,
    Math.min(1.25, ctx.dialogueVoice?.speakingSpeed ?? ctx.characterVoice?.speakingSpeed ?? 1.0)
  );
  const expressiveness = Math.max(
    0.2,
    Math.min(1.5, ctx.dialogueVoice?.expressiveness ?? ctx.characterVoice?.expressiveness ?? 1.0)
  );

  // Per-utterance entropy so every single speech playback creates a fresh melody & inflection
  utteranceTakeCounter = (utteranceTakeCounter + 1) >>> 0;
  const randomBits = Math.floor(Math.random() * 0x7fffffff) >>> 0;
  const baseSentenceHash = hashString(`${ctx.name ?? ''}:${text.trim()}`);
  const takeSeed =
    (baseSentenceHash ^ Math.imul(utteranceTakeCounter, 2246822519) ^ randomBits) >>> 0;

  // Slight per-utterance pitch register variation (+/- 6%) so phrases never feel looped
  const takePitchOffset = 0.94 + ((takeSeed % 121) / 120) * 0.12;

  // Mood adjustments to pitch, tempo, grit, and energy
  const moodPitchMul =
    mood === 'excited'
      ? 1.1
      : mood === 'whimsical'
        ? 1.08
        : mood === 'curious'
          ? 1.05
          : mood === 'somber'
            ? 0.9
            : mood === 'aggressive'
              ? 0.91
              : mood === 'menacing'
                ? 0.82
                : 1.0;

  const moodTempoMul =
    mood === 'excited'
      ? 1.1
      : mood === 'aggressive'
        ? 1.06
        : mood === 'whimsical'
          ? 1.03
          : mood === 'somber'
            ? 0.78
            : mood === 'menacing'
              ? 0.82
              : 0.96;

  const moodGritAdd =
    mood === 'menacing' ? 0.32 : mood === 'aggressive' ? 0.24 : mood === 'somber' ? 0.04 : 0;

  const basePitchHz = Math.max(
    48,
    Math.min(620, spec.basePitchHz * pitchShift * moodPitchMul * takePitchOffset)
  );
  const tractScale = Math.max(0.62, Math.min(1.5, spec.tractScale * Math.pow(pitchShift, 0.35)));
  const grit = Math.min(1, spec.grit + moodGritAdd);
  const subMix = Math.min(
    0.8,
    spec.subMix + (mood === 'menacing' ? 0.25 : mood === 'aggressive' ? 0.14 : 0)
  );

  const cleanText = text.trim();
  if (!cleanText) {
    return {
      text: '',
      archetype,
      mood,
      basePitchHz,
      tractScale,
      grit,
      subMix,
      expressiveness,
      totalDurationSec: 0,
      syllables: [],
    };
  }

  // Calibrated slower speaking cadence across the entire slider:
  // slowest (0.35) -> ~5.5 CPS (very slow), default (1.0) -> ~14.5 CPS, fastest (1.25) -> ~20 CPS
  const cadenceFactor = computeEffectiveCadenceFactor(speakingSpeed);
  const typewriterScale =
    options?.typewriterEnabled && options?.typewriterSpeedCps
      ? Math.max(0.75, Math.min(1.15, options.typewriterSpeedCps / 42))
      : 1.0;
  const charsPerSec = Math.max(
    4.8,
    Math.min(22.5, 21.0 * spec.cadenceScale * cadenceFactor * moodTempoMul * typewriterScale)
  );
  const baseCharSec = 1 / charsPerSec;

  // Pick 1 of 6 distinct melodic phrase contours for this take
  const contourArchetype = takeSeed % 6;
  const contourPhase = ((takeSeed >>> 4) % 100) * 0.0628;
  const contourFreq = 0.85 + (((takeSeed >>> 8) % 60) / 60) * 1.15;

  // Split into words + trailing punctuation tokens so pauses & inflections feel conversational
  const tokens = cleanText.match(/[A-Za-z0-9'’]+|[.,!?;:…—-]+/g) ?? [cleanText];
  const syllables: GibberishSyllableEvent[] = [];
  let cursorSec = 0;
  let sylIndex = 0;
  let prevVowel: SpeechVowel | null = null;

  for (let tIdx = 0; tIdx < tokens.length; tIdx++) {
    const tok = tokens[tIdx];
    const nextTok = tokens[tIdx + 1] ?? '';

    if (/^[.,!?;:…—-]+$/.test(tok)) {
      // Natural breath pause on punctuation, scaled inversely by cadenceFactor
      const pauseSec =
        tok.includes('…') || tok.length >= 2
          ? 0.28
          : tok === '.' || tok === '!' || tok === '?'
            ? 0.21
            : 0.13;
      cursorSec += pauseSec / Math.max(0.32, cadenceFactor * 1.15);
      continue;
    }

    const isAllCaps = tok.length >= 2 && tok === tok.toUpperCase() && /[A-Z]/.test(tok);
    const endsQuestion = nextTok.includes('?');
    const endsExclaim = nextTok.includes('!');
    const endsEllipsis = nextTok.includes('…') || nextTok.includes('..');

    // Break word into ~2-4 char pseudo-syllables (Animal Crossing / Banjo pacing)
    const rawChunks = tok.match(/[^aeiouyAEIOUY]*[aeiouyAEIOUY]+(?:[^aeiouyAEIOUY](?![aeiouyAEIOUY]))?|.+/g) ?? [
      tok,
    ];
    // Merge very tiny trailing 1-char scraps and cap overly long bursts
    const chunks: string[] = [];
    for (const c of rawChunks) {
      if (chunks.length > 0 && c.length === 1 && !/[aeiouy]/i.test(c)) {
        chunks[chunks.length - 1] += c;
      } else if (c.length > 5) {
        const mid = Math.ceil(c.length / 2);
        chunks.push(c.slice(0, mid), c.slice(mid));
      } else {
        chunks.push(c);
      }
    }

    // Per-word melodic transpose (-9% to +11%) so each word sits in its own fresh pocket
    const wordHash = (takeSeed ^ Math.imul(tIdx + 1, 3266489917)) >>> 0;
    const wordTranspose = 0.91 + ((wordHash % 100) / 100) * 0.2;

    for (let cIdx = 0; cIdx < chunks.length; cIdx++) {
      const chunk = chunks[cIdx];
      const isLastInWord = cIdx === chunks.length - 1;
      const hash = (takeSeed + Math.imul(sylIndex + 1, 2654435761) + Math.imul(tIdx + 3, 1597334677)) >>> 0;
      const rand01 = (hash % 1000) / 1000;
      const randSigned = rand01 * 2 - 1; // -1..+1
      const subRand = (((hash >>> 10) % 1000) / 1000) * 2 - 1;

      const vowel = pickVowelFromCluster(chunk, sylIndex + (hash % 5), hash, prevVowel);
      prevVowel = vowel;
      const consonantPlosive = hasPlosiveStart(chunk) || ((hash & 7) === 0 && cIdx === 0);

      // Rhythmic micro-swing (0.84x .. 1.22x) so syllable lengths don't sound robotic
      const rhythmSwing = 0.84 + ((hash >>> 6) % 39) * 0.01;
      const minSylDur = 0.075 / Math.max(0.42, cadenceFactor * 1.15);
      const maxSylDur = 0.19 / Math.max(0.36, cadenceFactor);
      const rawDur = Math.max(
        minSylDur,
        Math.min(
          maxSylDur,
          chunk.length * baseCharSec * 0.88 * rhythmSwing / Math.max(0.75, moodTempoMul * 0.95)
        )
      );
      const dur = endsEllipsis && isLastInWord ? Math.min(maxSylDur * 1.3, rawDur * 1.32) : rawDur;
      const gap = Math.max(
        0.028 / Math.max(0.45, cadenceFactor),
        Math.min(0.14, dur * (0.34 + ((hash >>> 12) % 16) * 0.01))
      );

      // Melodic contour variation across the 6 phrase styles
      let contourOffset = 0;
      if (contourArchetype === 0) {
        // Rising arch then playful dip
        contourOffset = Math.sin(sylIndex * contourFreq + contourPhase) * 0.15;
      } else if (contourArchetype === 1) {
        // Syncopated pentatonic-like intervals
        const steps = [-0.14, -0.06, 0.03, 0.11, 0.19, -0.09, 0.07];
        contourOffset = steps[(sylIndex + (takeSeed & 7)) % steps.length];
      } else if (contourArchetype === 2) {
        // Conversational step-down with stressed word-onset lift
        contourOffset = (cIdx === 0 ? 0.1 : -0.04 * cIdx) + subRand * 0.08;
      } else if (contourArchetype === 3) {
        // Expressive warble (dual-wave interference)
        contourOffset =
          Math.sin(sylIndex * 1.7 + contourPhase) * 0.11 +
          Math.cos(sylIndex * 0.9 - contourPhase) * 0.09;
      } else if (contourArchetype === 4) {
        // Scoop & lilt
        contourOffset = (sylIndex % 3 === 0 ? -0.1 : sylIndex % 3 === 1 ? 0.08 : 0.14) + randSigned * 0.06;
      } else {
        // Clustered chatter bursts
        contourOffset = ((hash >>> 14) % 5 - 2) * 0.065;
      }

      let pitchMult = wordTranspose * (1 + contourOffset + randSigned * spec.melodicRange * 0.58);
      let glideRatio = 1 + subRand * 0.13;

      if (mood === 'whimsical') {
        pitchMult += Math.sin(sylIndex * contourFreq + contourPhase) * 0.12;
        glideRatio = ((sylIndex + (takeSeed & 3)) % 2 === 0 ? 1.11 : 0.91) + subRand * 0.05;
      } else if (mood === 'curious') {
        if (endsQuestion && isLastInWord) {
          pitchMult *= 1.12;
          glideRatio = 1.28;
        } else {
          glideRatio = 1.04 + subRand * 0.08;
        }
      } else if (mood === 'excited') {
        pitchMult += ((sylIndex + (takeSeed & 3)) % 3 === 0 ? 0.13 : 0.03);
        glideRatio = endsExclaim && isLastInWord ? 1.18 : 1.04 + subRand * 0.07;
      } else if (mood === 'somber') {
        pitchMult -= 0.04 + (cIdx / Math.max(1, chunks.length)) * 0.06;
        glideRatio = 0.87 + subRand * 0.04;
      } else if (mood === 'aggressive' || mood === 'menacing') {
        // Barked downward or snarling inflection
        pitchMult += isAllCaps || endsExclaim ? 0.09 : -0.04 + subRand * 0.05;
        glideRatio = 0.83 + subRand * 0.05;
      }

      if (isAllCaps) {
        pitchMult *= 1.08;
      }
      if (endsQuestion && isLastInWord) {
        glideRatio = Math.max(glideRatio, 1.24);
      }

      const pitchHz = Math.max(46, Math.min(720, basePitchHz * pitchMult));
      const pitchEndHz = Math.max(42, Math.min(780, pitchHz * glideRatio));
      // Mid-syllable inflection bend so vowels curve organically instead of straight lines
      const midBend = 1 + (((hash >>> 16) % 21) - 10) * 0.011;
      const pitchMidHz = Math.max(44, Math.min(760, ((pitchHz + pitchEndHz) * 0.5) * midBend));
      const formantJitter = 0.91 + (((hash >>> 18) % 19) / 18) * 0.18;

      const stress =
        (isAllCaps ? 1.25 : 1.0) *
        (endsExclaim && isLastInWord ? 1.22 : 1.0) *
        (cIdx === 0 ? 1.08 : 0.94);

      const energy = Math.min(
        1.0,
        (mood === 'somber' ? 0.62 : mood === 'aggressive' || mood === 'excited' ? 0.95 : 0.82) *
          stress
      );

      syllables.push({
        startSec: cursorSec,
        durationSec: dur,
        vowel,
        consonantPlosive,
        pitchHz,
        pitchMidHz,
        pitchEndHz,
        formantJitter,
        energy,
        stress,
        headNodDir: (sylIndex + (takeSeed & 1)) % 2 === 0 ? 1 : -1,
        mood,
      });

      cursorSec += dur + gap;
      sylIndex++;
    }

    // Distinct word-boundary breath pause so phrases feel unhurried and clear
    cursorSec += Math.max(0.052, baseCharSec * 1.15);
  }

  return {
    text: cleanText,
    archetype,
    mood,
    basePitchHz,
    tractScale,
    grit,
    subMix,
    expressiveness,
    totalDurationSec: cursorSec + 0.1,
    syllables,
  };
}

let sharedSoftClipCurve: Float32Array<ArrayBuffer> | null = null;
function getSoftClipCurve(): Float32Array<ArrayBuffer> {
  if (sharedSoftClipCurve) return sharedSoftClipCurve;
  const n = 256;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    curve[i] = Math.tanh(x * 2.6);
  }
  sharedSoftClipCurve = curve;
  return curve;
}

let sharedNoiseBuffer: AudioBuffer | null = null;
function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (sharedNoiseBuffer && sharedNoiseBuffer.sampleRate === ctx.sampleRate) {
    return sharedNoiseBuffer;
  }
  const len = Math.max(256, Math.floor(ctx.sampleRate * 0.08));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const ch = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    ch[i] = Math.random() * 2 - 1;
  }
  sharedNoiseBuffer = buf;
  return buf;
}

export interface GibberishPlaybackHandle {
  ownerKey: string;
  plan: GibberishUtterancePlan;
  stop: () => void;
}

/**
 * Schedules and synthesizes an Animal Crossing / Banjo-Kazooie-inspired formant gibberish utterance
 * over Web Audio API using lookahead scheduling and zero external audio files.
 */
export function startGibberishAudioSession(
  ctx: AudioContext,
  plan: GibberishUtterancePlan,
  opts: {
    ownerKey: string;
    volume?: number;
    onEnded?: () => void;
  }
): GibberishPlaybackHandle {
  const spec = VOICE_ARCHETYPE_SPECS[plan.archetype];
  const volume = Math.max(0.05, Math.min(1.5, opts.volume ?? 0.92));

  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(volume * 0.34, ctx.currentTime);
  masterGain.connect(ctx.destination);

  const originCtxTime = ctx.currentTime + 0.02;
  const originPerfSec = performance.now() / 1000 + 0.02;
  let nextIdx = 0;
  let stopped = false;
  let lookaheadTimer: number | null = null;
  let endTimer: number | null = null;
  const activeNodes = new Set<AudioScheduledSourceNode>();

  // Register live viseme timeline immediately
  SpeechVisemeBus.startUtterance(opts.ownerKey, plan, originPerfSec);

  const scheduleSyllable = (syl: GibberishSyllableEvent) => {
    const t0 = originCtxTime + syl.startSec;
    const dur = Math.max(0.04, syl.durationSec);
    const tMid = t0 + dur * 0.48;
    const t1 = t0 + dur;

    const [baseF1, baseF2] = VOWEL_FORMANTS[syl.vowel];
    const jitter = syl.formantJitter ?? 1.0;
    const f1Freq = Math.max(180, Math.min(1400, baseF1 * plan.tractScale * jitter));
    const f2Freq = Math.max(450, Math.min(3400, baseF2 * plan.tractScale * (2 - jitter)));
    const midPitch = Math.max(36, syl.pitchMidHz ?? (syl.pitchHz + syl.pitchEndHz) * 0.5);

    const glottalMix = ctx.createGain();
    glottalMix.gain.setValueAtTime(1, t0);

    // Primary vocal cords oscillator with curved mid-syllable inflection
    const osc = ctx.createOscillator();
    osc.type = spec.primaryWave;
    osc.frequency.setValueAtTime(syl.pitchHz, t0);
    osc.frequency.exponentialRampToValueAtTime(midPitch, tMid);
    osc.frequency.exponentialRampToValueAtTime(Math.max(36, syl.pitchEndHz), t1);

    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(1 - spec.warmthMix * 0.45, t0);
    osc.connect(oscGain);
    oscGain.connect(glottalMix);

    // Warmth / harmonic body oscillator (triangle)
    const warmOsc = ctx.createOscillator();
    warmOsc.type = 'triangle';
    warmOsc.frequency.setValueAtTime(syl.pitchHz * 1.003, t0);
    warmOsc.frequency.exponentialRampToValueAtTime(midPitch * 1.003, tMid);
    warmOsc.frequency.exponentialRampToValueAtTime(Math.max(36, syl.pitchEndHz * 1.003), t1);
    const warmGain = ctx.createGain();
    warmGain.gain.setValueAtTime(spec.warmthMix * 0.72, t0);
    warmOsc.connect(warmGain);
    warmGain.connect(glottalMix);

    // Villain / Monster sub-octave growl oscillator
    let subOsc: OscillatorNode | null = null;
    if (plan.subMix > 0.04) {
      subOsc = ctx.createOscillator();
      subOsc.type = 'sawtooth';
      subOsc.frequency.setValueAtTime(syl.pitchHz * 0.5, t0);
      subOsc.frequency.exponentialRampToValueAtTime(midPitch * 0.5, tMid);
      subOsc.frequency.exponentialRampToValueAtTime(Math.max(24, syl.pitchEndHz * 0.5), t1);
      const subGain = ctx.createGain();
      subGain.gain.setValueAtTime(plan.subMix * 0.55, t0);
      subOsc.connect(subGain);
      subGain.connect(glottalMix);
    }

    // Optional soft saturation grit for aggressive/villain voices
    let formantInput: AudioNode = glottalMix;
    if (plan.grit > 0.12) {
      const shaper = ctx.createWaveShaper();
      shaper.curve = getSoftClipCurve();
      shaper.oversample = 'none';
      const drive = ctx.createGain();
      drive.gain.setValueAtTime(1 + plan.grit * 1.6, t0);
      glottalMix.connect(drive);
      drive.connect(shaper);
      formantInput = shaper;
    }

    // Dual parallel vowel formant filters (F1 + F2)
    const f1 = ctx.createBiquadFilter();
    f1.type = 'bandpass';
    f1.frequency.setValueAtTime(f1Freq, t0);
    f1.Q.setValueAtTime(4.8, t0);

    const f2 = ctx.createBiquadFilter();
    f2.type = 'bandpass';
    f2.frequency.setValueAtTime(f2Freq, t0);
    f2.Q.setValueAtTime(6.6, t0);

    const f1Gain = ctx.createGain();
    f1Gain.gain.setValueAtTime(0.95, t0);
    const f2Gain = ctx.createGain();
    f2Gain.gain.setValueAtTime(0.65, t0);

    const env = ctx.createGain();
    const atk = Math.min(0.014, dur * 0.22);
    const rel = Math.min(0.022, dur * 0.3);
    const peak = Math.max(0.18, Math.min(1.0, syl.energy));
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(peak, t0 + atk);
    env.gain.setValueAtTime(peak * 0.88, Math.max(t0 + atk, t1 - rel));
    env.gain.exponentialRampToValueAtTime(0.0001, t1 + 0.006);

    formantInput.connect(f1);
    formantInput.connect(f2);
    f1.connect(f1Gain);
    f2.connect(f2Gain);
    f1Gain.connect(env);
    f2Gain.connect(env);
    env.connect(masterGain);

    // Subtle plosive consonant puff at syllable onset
    if (syl.consonantPlosive) {
      const noise = ctx.createBufferSource();
      noise.buffer = getNoiseBuffer(ctx);
      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.setValueAtTime(Math.min(3600, f2Freq * 1.15), t0);
      hp.Q.setValueAtTime(1.8, t0);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.0001, t0);
      nGain.gain.linearRampToValueAtTime(0.16 * peak, t0 + 0.006);
      nGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.022);
      noise.connect(hp);
      hp.connect(nGain);
      nGain.connect(masterGain);
      activeNodes.add(noise);
      noise.onended = () => {
        activeNodes.delete(noise);
        noise.disconnect();
        hp.disconnect();
        nGain.disconnect();
      };
      noise.start(t0);
      noise.stop(t0 + 0.026);
    }

    const cleanup = () => {
      activeNodes.delete(osc);
      activeNodes.delete(warmOsc);
      if (subOsc) activeNodes.delete(subOsc);
      osc.disconnect();
      warmOsc.disconnect();
      if (subOsc) subOsc.disconnect();
      oscGain.disconnect();
      warmGain.disconnect();
      glottalMix.disconnect();
      f1.disconnect();
      f2.disconnect();
      f1Gain.disconnect();
      f2Gain.disconnect();
      env.disconnect();
    };

    activeNodes.add(osc);
    activeNodes.add(warmOsc);
    if (subOsc) activeNodes.add(subOsc);
    osc.onended = cleanup;

    osc.start(t0);
    warmOsc.start(t0);
    if (subOsc) subOsc.start(t0);

    const stopAt = t1 + 0.012;
    osc.stop(stopAt);
    warmOsc.stop(stopAt);
    if (subOsc) subOsc.stop(stopAt);
  };

  const pumpLookahead = () => {
    if (stopped) return;
    const horizon = ctx.currentTime + 0.24;
    while (nextIdx < plan.syllables.length) {
      const syl = plan.syllables[nextIdx];
      if (originCtxTime + syl.startSec > horizon) break;
      scheduleSyllable(syl);
      nextIdx++;
    }
    if (nextIdx >= plan.syllables.length && lookaheadTimer !== null) {
      window.clearInterval(lookaheadTimer);
      lookaheadTimer = null;
    }
  };

  pumpLookahead();
  if (nextIdx < plan.syllables.length) {
    lookaheadTimer = window.setInterval(pumpLookahead, 70);
  }

  const totalMs = Math.max(120, Math.round((plan.totalDurationSec + 0.06) * 1000));
  endTimer = window.setTimeout(() => {
    if (stopped) return;
    stopped = true;
    if (lookaheadTimer !== null) {
      window.clearInterval(lookaheadTimer);
      lookaheadTimer = null;
    }
    SpeechVisemeBus.stopUtterance(opts.ownerKey);
    try {
      masterGain.disconnect();
    } catch {
      // ignore
    }
    opts.onEnded?.();
  }, totalMs);

  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (lookaheadTimer !== null) {
      window.clearInterval(lookaheadTimer);
      lookaheadTimer = null;
    }
    if (endTimer !== null) {
      window.clearTimeout(endTimer);
      endTimer = null;
    }
    SpeechVisemeBus.stopUtterance(opts.ownerKey);
    const now = ctx.currentTime;
    try {
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setTargetAtTime(0.0001, now, 0.012);
    } catch {
      // ignore
    }
    for (const node of activeNodes) {
      try {
        node.stop(now + 0.025);
      } catch {
        // already stopped
      }
    }
    activeNodes.clear();
    window.setTimeout(() => {
      try {
        masterGain.disconnect();
      } catch {
        // ignore
      }
    }, 60);
  };

  return { ownerKey: opts.ownerKey, plan, stop };
}

interface ActiveVisemeTrack {
  plan?: GibberishUtterancePlan;
  startPerfSec: number;
  analyser?: AnalyserNode;
  analyserBins?: Uint8Array<ArrayBuffer>;
  mood: ResolvedVoiceMood;
  expressiveness: number;
}

class SpeechVisemeBusImpl {
  private tracks = new Map<string, ActiveVisemeTrack>();

  public startUtterance(ownerKey: string, plan: GibberishUtterancePlan, startPerfSec?: number): void {
    if (!ownerKey) return;
    this.tracks.set(ownerKey, {
      plan,
      startPerfSec: startPerfSec ?? performance.now() / 1000,
      mood: plan.mood,
      expressiveness: plan.expressiveness,
    });
  }

  public startRecordedEnvelope(
    ownerKey: string,
    analyser: AnalyserNode,
    mood: ResolvedVoiceMood = 'friendly',
    expressiveness = 1.0
  ): void {
    if (!ownerKey) return;
    this.tracks.set(ownerKey, {
      startPerfSec: performance.now() / 1000,
      analyser,
      analyserBins: new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount)),
      mood,
      expressiveness,
    });
  }

  public stopUtterance(ownerKey?: string): void {
    if (!ownerKey) {
      this.tracks.clear();
      return;
    }
    this.tracks.delete(ownerKey);
  }

  public isSpeaking(ownerKey: string): boolean {
    return this.tracks.has(ownerKey);
  }

  /**
   * Zero-GC per-frame viseme sampler. Writes live vowel, emotion, and head-bob targets directly into `out`.
   */
  public sample(ownerKey: string, nowPerfSec: number, out: SpeechVisemeFrame): boolean {
    const track = this.tracks.get(ownerKey);
    if (!track) {
      out.openAh = 0;
      out.roundOo = 0;
      out.wideEe = 0;
      out.close = 0;
      out.smile = 0;
      out.snarl = 0;
      out.upperMouthCurve = 0;
      out.upperTeethCurve = 0;
      out.lowerTeethCurve = 0;
      out.mouthSize = 0;
      out.energy = 0;
      out.headBob = 0;
      out.headTilt = 0;
      out.isSpeaking = false;
      return false;
    }

    const expr = track.expressiveness;
    out.mood = track.mood;

    // Recorded audio clip amplitude mode
    if (track.analyser && track.analyserBins) {
      track.analyser.getByteTimeDomainData(track.analyserBins);
      let sumSq = 0;
      const bins = track.analyserBins;
      for (let i = 0; i < bins.length; i++) {
        const v = (bins[i] - 128) / 128;
        sumSq += v * v;
      }
      const rms = Math.sqrt(sumSq / Math.max(1, bins.length));
      const energy = Math.min(1, rms * 4.4);
      const t = nowPerfSec - track.startPerfSec;
      const vowelWave = Math.sin(t * 9.2);
      out.openAh = Math.min(1, energy * (0.68 + 0.32 * Math.max(0, vowelWave)) * expr);
      out.roundOo = Math.min(1, energy * Math.max(0, -vowelWave) * 0.65 * expr);
      out.wideEe = Math.min(1, energy * Math.max(0, Math.cos(t * 7.4)) * 0.42 * expr);
      out.close = energy < 0.08 ? 0.55 : 0;
      out.upperMouthCurve = 0;
      out.upperTeethCurve = 0;
      out.lowerTeethCurve = 0;
      out.mouthSize = 0;
      applyMoodCorners(track.mood, expr, out);
      out.energy = energy;
      out.headBob = energy * Math.sin(t * 6.5) * 0.7 * expr;
      out.headTilt = energy * Math.cos(t * 3.8) * 0.45 * expr;
      out.isSpeaking = true;
      return true;
    }

    const plan = track.plan;
    if (!plan || plan.syllables.length === 0) {
      this.tracks.delete(ownerKey);
      out.isSpeaking = false;
      return false;
    }

    const elapsed = nowPerfSec - track.startPerfSec;
    if (elapsed > plan.totalDurationSec + 0.05) {
      this.tracks.delete(ownerKey);
      out.openAh = 0;
      out.roundOo = 0;
      out.wideEe = 0;
      out.close = 0;
      out.smile = 0;
      out.snarl = 0;
      out.upperMouthCurve = 0;
      out.upperTeethCurve = 0;
      out.lowerTeethCurve = 0;
      out.mouthSize = 0;
      out.energy = 0;
      out.headBob = 0;
      out.headTilt = 0;
      out.isSpeaking = false;
      return false;
    }

    // Locate active syllable (or brief pause between syllables)
    let active: GibberishSyllableEvent | null = null;
    for (let i = 0; i < plan.syllables.length; i++) {
      const s = plan.syllables[i];
      if (elapsed >= s.startSec && elapsed <= s.startSec + s.durationSec) {
        active = s;
        break;
      }
      if (s.startSec > elapsed) break;
    }

    applyMoodCorners(plan.mood, expr, out);
    out.isSpeaking = true;

    if (!active) {
      // Brief closure between syllables/words so lips visibly close!
      out.openAh = 0;
      out.roundOo = 0;
      out.wideEe = 0;
      out.close = 0.68;
      out.upperMouthCurve = 0;
      out.upperTeethCurve = 0;
      out.lowerTeethCurve = 0;
      out.mouthSize = 0;
      out.energy = 0.08;
      out.headBob = 0;
      out.headTilt = Math.sin(elapsed * 2.6) * 0.18 * expr;
      return true;
    }

    const u = Math.max(0, Math.min(1, (elapsed - active.startSec) / Math.max(0.02, active.durationSec)));
    // Crisp bell envelope peaking in the vowel heart, with brief plosive pinch at onset
    const env = Math.sin(u * Math.PI);
    const plosivePinch = active.consonantPlosive && u < 0.22 ? (1 - u / 0.22) * 0.85 : 0;
    const openStrength = Math.min(1, env * active.energy * expr * (1 - plosivePinch * 0.8));

    out.close = plosivePinch;
    out.openAh = 0;
    out.roundOo = 0;
    out.wideEe = 0;
    out.upperMouthCurve = 0;
    out.upperTeethCurve = 0;
    out.lowerTeethCurve = 0;
    out.mouthSize = 0;

    if (active.vowel === 'ah') {
      out.openAh = openStrength;
    } else if (active.vowel === 'oo') {
      out.roundOo = openStrength;
      out.openAh = openStrength * 0.36;
      out.upperMouthCurve = openStrength * 0.42;
      out.upperTeethCurve = openStrength * 0.42;
    } else if (active.vowel === 'ee') {
      out.wideEe = openStrength;
      out.openAh = openStrength * 0.28;
    } else {
      out.openAh = openStrength * 0.66;
      out.roundOo = openStrength * 0.22;
    }

    out.energy = openStrength;
    out.headBob = env * active.stress * 0.62 * expr * (active.mood === 'aggressive' ? 1.25 : 1.0);
    out.headTilt = env * active.headNodDir * 0.45 * expr * (active.mood === 'whimsical' || active.mood === 'curious' ? 1.35 : 0.85);
    return true;
  }
}

function applyMoodCorners(mood: ResolvedVoiceMood, expr: number, out: SpeechVisemeFrame): void {
  const e = Math.min(1.25, expr);
  if (mood === 'whimsical' || mood === 'excited') {
    out.smile = Math.min(1, 0.72 * e);
    out.snarl = 0;
  } else if (mood === 'friendly' || mood === 'curious') {
    out.smile = Math.min(1, 0.42 * e);
    out.snarl = 0;
  } else if (mood === 'aggressive' || mood === 'menacing') {
    out.smile = 0;
    out.snarl = Math.min(1, (mood === 'menacing' ? 0.88 : 0.72) * e);
  } else {
    // somber
    out.smile = 0;
    out.snarl = Math.min(1, 0.28 * e);
  }
}

export const SpeechVisemeBus = new SpeechVisemeBusImpl();

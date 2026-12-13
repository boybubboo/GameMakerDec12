import * as THREE from 'three';
import { normalizeMorphKey } from '../characterMaker/mouthAnimator';

/** Mouth shape described with the six morph channels the mouth animator understands. */
export interface MouthShape {
  openAh: number;
  roundOo: number;
  wideEe: number;
  close: number;
  smile: number;
  snarl: number;
  /** Side-locked upper lip arch: -1 curves center down, +1 arches center up into an O/W shape while locking sides */
  upperMouthCurve?: number;
  /** Side-locked upper teeth arch: -1 curves down, +1 arches center upper teeth up while locking outer sides */
  upperTeethCurve?: number;
  /** Side-locked lower teeth arch: -1.25 curves center lower teeth down (O), +1 arches center up while locking outer sides */
  lowerTeethCurve?: number;
  /** Overall mouth scale around mouth center: -0.65 shrinks the current shape, +0.55 enlarges it */
  mouthSize?: number;
  /** Teeth reveal only; moves teeth without bending the lips */
  teeth: number;
  /** Tiny circle lips, like whistling or saying "wow" (0..1) */
  pursed?: number;
  /** Upper teeth slide: -1 tucked up out of sight, +1 dropped down */
  upperTeeth?: number;
  /** Lower teeth slide: -1 lowered out of sight, +1 raised */
  lowerTeeth?: number;
  /** Upper teeth depth: -1 tucked back, +1 pushed forward */
  upperTeethDepth?: number;
  /** Lower teeth depth: -1 tucked back, +1 pushed forward */
  lowerTeethDepth?: number;
  /** Upper teeth height: -1 short, +1 tall */
  upperTeethThickness?: number;
  /** Lower teeth height: -1 short, +1 tall */
  lowerTeethThickness?: number;
  /** Tongue: -1 thin, +1 thick */
  tongueWidth?: number;
  /** Tongue: -1 pulled in, +1 poking out */
  tongueOut?: number;
  /** Tongue body: -1 down, +1 up */
  tongueLift?: number;
  /** Tongue tip only: -1 down, +1 up */
  tongueTip?: number;
  /** Direct raw GLB shape-key weights (e.g. CC5/ARKit morph target name -> 0..1) for full character mouth sculpting. */
  morphOverrides?: Record<string, number>;
  /** Direct jaw bone opening (0..1) for external rigs (e.g. CC_Base_JawRoot) in Direct Morph mode. */
  jawBoneAmount?: number;
  /** When true, only morphOverrides + jawBoneAmount drive external GLB mouth morphs (bypasses auto-mapped presets). */
  useDirectMorphs?: boolean;
}

export interface MouthSliderDef {
  key: keyof MouthShape;
  label: string;
  hint: string;
  group: 'Lips and jaw' | 'Teeth' | 'Tongue';
  min: number;
  max: number;
  lo?: string;
  hi?: string;
}

export const MOUTH_SHAPE_KEYS: MouthSliderDef[] = [
  { key: 'openAh', label: 'Jaw open', hint: 'How far the jaw drops. Zero is shut.', group: 'Lips and jaw', min: 0, max: 1.4 },
  { key: 'close', label: 'Lips pressed', hint: 'Pressed shut, like m, b, p. Closes the mouth completely.', group: 'Lips and jaw', min: 0, max: 1 },
  { key: 'roundOo', label: 'Round lips', hint: 'Pucker, like oo and oh', group: 'Lips and jaw', min: 0, max: 1.4 },
  { key: 'pursed', label: 'Pursed lips', hint: 'Top and bottom lips small and curled in to a tiny circle, like whistling or wow', group: 'Lips and jaw', min: 0, max: 1 },
  { key: 'wideEe', label: 'Wide lips', hint: 'Stretch sideways, like ee', group: 'Lips and jaw', min: 0, max: 1.4 },
  { key: 'smile', label: 'Smile corners', hint: 'Pull the corners up', group: 'Lips and jaw', min: 0, max: 1.4 },
  { key: 'upperMouthCurve', label: 'Upper mouth curve', hint: 'Locks the mouth sides and curves the top lip up into an inverted-smile arch for O and W shapes (left curves down)', group: 'Lips and jaw', min: -1, max: 1.25, lo: 'Smile down', hi: 'Arch up (O)' },
  { key: 'snarl', label: 'Snarl / lip flare', hint: 'Left: pulls corners down. Right: lifts and flares canines, like f and v', group: 'Lips and jaw', min: -1, max: 1, lo: 'Curl down', hi: 'Flare up' },
  { key: 'mouthSize', label: 'Mouth size', hint: 'Shrinks or enlarges the whole mouth shape around its center while keeping its current pose', group: 'Lips and jaw', min: -0.65, max: 0.55, lo: 'Smaller', hi: 'Larger' },
  { key: 'teeth', label: 'Part the teeth', hint: 'Opens the teeth only. The lips stay put', group: 'Teeth', min: 0, max: 1.4 },
  { key: 'upperTeeth', label: 'Upper teeth position', hint: 'Slide the top teeth up to hide them, or down to show them', group: 'Teeth', min: -1, max: 1, lo: 'Hidden', hi: 'Dropped' },
  { key: 'upperTeethCurve', label: 'Upper teeth curve', hint: 'Locks the outer teeth at the sides and curves the top center teeth up to follow the upper lip in O and W shapes', group: 'Teeth', min: -1, max: 1.25, lo: 'Curve down', hi: 'Arch up (O)' },
  { key: 'upperTeethThickness', label: 'Upper teeth height', hint: 'Make the top teeth shorter or taller. The gum line stays put', group: 'Teeth', min: -1, max: 1, lo: 'Short', hi: 'Tall' },
  { key: 'lowerTeeth', label: 'Lower teeth position', hint: 'Slide the bottom teeth down to hide them, or up to show them', group: 'Teeth', min: -1, max: 1, lo: 'Hidden', hi: 'Raised' },
  { key: 'lowerTeethCurve', label: 'Lower teeth curve', hint: 'Locks the outer lower teeth at the sides and curves the bottom center teeth down (O) or up while keeping the sides anchored', group: 'Teeth', min: -1.25, max: 1, lo: 'Curve down (O)', hi: 'Arch up' },
  { key: 'lowerTeethThickness', label: 'Lower teeth height', hint: 'Make the bottom teeth shorter or taller. The gum line stays put', group: 'Teeth', min: -1, max: 1, lo: 'Short', hi: 'Tall' },
  { key: 'upperTeethDepth', label: 'Upper teeth depth', hint: 'Push the top teeth back inside the mouth or forward past the lip', group: 'Teeth', min: -1, max: 1, lo: 'Back', hi: 'Forward' },
  { key: 'lowerTeethDepth', label: 'Lower teeth depth', hint: 'Push the bottom teeth back inside the mouth or forward past the lip', group: 'Teeth', min: -1, max: 1, lo: 'Back', hi: 'Forward' },
  { key: 'tongueWidth', label: 'Tongue thickness', hint: 'Thin to thick', group: 'Tongue', min: -1, max: 1, lo: 'Thin', hi: 'Thick' },
  { key: 'tongueOut', label: 'Tongue in or out', hint: 'Pull the tongue back or poke it out', group: 'Tongue', min: -1, max: 1, lo: 'In', hi: 'Out' },
  { key: 'tongueLift', label: 'Tongue up or down', hint: 'Raise or lower the whole tongue', group: 'Tongue', min: -1, max: 1, lo: 'Down', hi: 'Up' },
  { key: 'tongueTip', label: 'Tongue tip only', hint: 'Curl just the tip up or down', group: 'Tongue', min: -1, max: 1, lo: 'Tip down', hi: 'Tip up' },
];

export const NEUTRAL_MOUTH: MouthShape = {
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
  teeth: 0,
  pursed: 0,
  upperTeeth: 0,
  lowerTeeth: 0,
  upperTeethDepth: 0,
  lowerTeethDepth: 0,
  upperTeethThickness: 0,
  lowerTeethThickness: 0,
  tongueWidth: 0,
  tongueOut: 0,
  tongueLift: 0,
  tongueTip: 0,
};

export interface Phoneme {
  id: string;
  label: string;
  sounds: string;
  shape: MouthShape;
  custom?: boolean;
}

export const PHONEME_LIBRARY: Phoneme[] = [
  { id: 'rest', label: 'Rest', sounds: 'silence', shape: { ...NEUTRAL_MOUTH } },
  { id: 'mbp', label: 'M B P', sounds: 'mom, bop, pup', shape: { ...NEUTRAL_MOUTH, openAh: 0, roundOo: 0.05, wideEe: 0, close: 1, smile: 0, snarl: 0, teeth: 0 } },
  { id: 'ai', label: 'A I', sounds: 'cat, bike, ah', shape: { ...NEUTRAL_MOUTH, openAh: 0.95, roundOo: 0, wideEe: 0.15, close: 0, smile: 0, snarl: 0, teeth: 0 } },
  { id: 'e', label: 'E', sounds: 'bed, yes, eh', shape: { ...NEUTRAL_MOUTH, openAh: 0.5, roundOo: 0, wideEe: 0.55, close: 0, smile: 0.1, snarl: 0, teeth: 0 } },
  { id: 'ee', label: 'EE', sounds: 'feet, me, see', shape: { ...NEUTRAL_MOUTH, openAh: 0.2, roundOo: 0, wideEe: 0.95, close: 0, smile: 0.35, snarl: 0, teeth: 0 } },
  { id: 'o', label: 'O', sounds: 'go, hot, saw', shape: { ...NEUTRAL_MOUTH, openAh: 0.6, roundOo: 0.8, wideEe: 0, close: 0, smile: 0, snarl: 0, upperMouthCurve: 0.72, upperTeethCurve: 0.72, teeth: 0 } },
  { id: 'oh', label: 'Open O', sounds: 'oh, open, wow', shape: { ...NEUTRAL_MOUTH, openAh: 1.2, roundOo: 1.2, upperMouthCurve: 0.95, upperTeethCurve: 0.95, upperTeeth: -0.35 } },
  { id: 'pur', label: 'Pursed', sounds: 'whistle, when, who', shape: { ...NEUTRAL_MOUTH, pursed: 1, roundOo: 0.7, upperMouthCurve: 0.55, upperTeethCurve: 0.55 } },
  { id: 'u', label: 'U / OO', sounds: 'you, boot, moon', shape: { ...NEUTRAL_MOUTH, openAh: 0.2, roundOo: 1, wideEe: 0, close: 0, smile: 0, snarl: 0, upperMouthCurve: 0.62, upperTeethCurve: 0.62, teeth: 0 } },
  { id: 'wq', label: 'W Q', sounds: 'we, queen, wow', shape: { ...NEUTRAL_MOUTH, openAh: 0.15, roundOo: 0.9, wideEe: 0, close: 0.1, smile: 0, snarl: 0, upperMouthCurve: 0.65, upperTeethCurve: 0.65, teeth: 0 } },
  { id: 'fv', label: 'F V', sounds: 'fish, very', shape: { ...NEUTRAL_MOUTH, openAh: 0.12, roundOo: 0, wideEe: 0.1, close: 0.3, smile: 0, snarl: 0, teeth: 0.7 } },
  { id: 'lth', label: 'L TH', sounds: 'lull, think, the', shape: { ...NEUTRAL_MOUTH, openAh: 0.4, roundOo: 0, wideEe: 0.25, close: 0, smile: 0, snarl: 0, teeth: 0.2 } },
  { id: 'sh', label: 'SH CH J', sounds: 'ship, chop, jam', shape: { ...NEUTRAL_MOUTH, openAh: 0.28, roundOo: 0.55, wideEe: 0, close: 0, smile: 0, snarl: 0, teeth: 0.15 } },
  { id: 'r', label: 'R', sounds: 'run, red, car', shape: { ...NEUTRAL_MOUTH, openAh: 0.25, roundOo: 0.55, wideEe: 0, close: 0, smile: 0, snarl: 0, upperMouthCurve: 0.35, upperTeethCurve: 0.35, teeth: 0.12 } },
  { id: 'cdg', label: 'C D G K N S T', sounds: 'dog, sit, cat', shape: { ...NEUTRAL_MOUTH, openAh: 0.28, roundOo: 0, wideEe: 0.45, close: 0, smile: 0.05, snarl: 0, teeth: 0.1 } },
];

export function getPhoneme(id: string, library: Phoneme[] = PHONEME_LIBRARY): Phoneme {
  return library.find((p) => p.id === id) ?? PHONEME_LIBRARY.find((p) => p.id === id) ?? PHONEME_LIBRARY[0];
}

export function withDefaults(shape: Partial<MouthShape>): MouthShape {
  return {
    ...NEUTRAL_MOUTH,
    ...shape,
    morphOverrides: shape.morphOverrides ? { ...shape.morphOverrides } : undefined,
  };
}

const LIB_KEY = 'voice-phoneme-library-v1';
const CHAR_LIB_PREFIX = 'voice-phoneme-char-v1:';
const CHAR_NAME_LIB_PREFIX = 'voice-phoneme-name-v1:';
const CHAR_INTENSITY_PREFIX = 'voice-mouth-intensity-v1:';

function normalizeCharLabelKey(label?: string): string | null {
  if (!label) return null;
  const clean = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return clean.length >= 2 ? clean : null;
}

function hydrateLibraryFromRaw(raw: string): Phoneme[] {
  const saved = JSON.parse(raw) as { id: string; label: string; sounds: string; shape: Partial<MouthShape>; custom?: boolean }[];
  const out: Phoneme[] = PHONEME_LIBRARY.map((p) => {
    const hit = saved.find((s) => s.id === p.id);
    return { ...p, shape: hit ? withDefaults(hit.shape) : { ...p.shape } };
  });
  saved
    .filter((s) => s.custom)
    .forEach((s) => out.push({ id: s.id, label: s.label, sounds: s.sounds, shape: withDefaults(s.shape), custom: true }));
  return out;
}

export function loadSavedLibrary(characterId?: string, characterLabel?: string): Phoneme[] {
  try {
    if (typeof localStorage === 'undefined') {
      return PHONEME_LIBRARY.map((p) => ({ ...p, shape: { ...p.shape } }));
    }
    if (characterId) {
      const byId = localStorage.getItem(`${CHAR_LIB_PREFIX}${characterId}`);
      if (byId) return hydrateLibraryFromRaw(byId);
    }
    const nameKey = normalizeCharLabelKey(characterLabel);
    if (nameKey) {
      const byName = localStorage.getItem(`${CHAR_NAME_LIB_PREFIX}${nameKey}`);
      if (byName) return hydrateLibraryFromRaw(byName);
    }
    // For imported external characters without a saved profile yet, start from clean factory library
    // rather than inheriting a different Character Maker default.
    if (characterId && !characterId.startsWith('cm:')) {
      return PHONEME_LIBRARY.map((p) => ({ ...p, shape: { ...p.shape } }));
    }
    const raw = localStorage.getItem(LIB_KEY);
    if (!raw) return PHONEME_LIBRARY.map((p) => ({ ...p, shape: { ...p.shape } }));
    return hydrateLibraryFromRaw(raw);
  } catch {
    return PHONEME_LIBRARY.map((p) => ({ ...p, shape: { ...p.shape } }));
  }
}

export function saveLibraryAsDefault(lib: Phoneme[], characterId?: string, characterLabel?: string): void {
  try {
    const payload = JSON.stringify(lib);
    if (characterId) {
      localStorage.setItem(`${CHAR_LIB_PREFIX}${characterId}`, payload);
      const nameKey = normalizeCharLabelKey(characterLabel);
      if (nameKey) {
        // Also mirror under normalized character name so re-importing an updated GLB (e.g. Nigel without lashes)
        // automatically inherits his sculpted visemes!
        localStorage.setItem(`${CHAR_NAME_LIB_PREFIX}${nameKey}`, payload);
      }
      if (characterId.startsWith('cm:')) {
        localStorage.setItem(LIB_KEY, payload);
      }
    } else {
      localStorage.setItem(LIB_KEY, payload);
    }
  } catch {
    /* storage full or blocked */
  }
}

export function loadCharacterMouthIntensity(characterId?: string, characterLabel?: string, isExternal = false): number {
  const fallback = isExternal ? 0.65 : 1.0;
  try {
    if (typeof localStorage === 'undefined') return fallback;
    if (characterId) {
      const raw = localStorage.getItem(`${CHAR_INTENSITY_PREFIX}${characterId}`);
      if (raw !== null) {
        const parsed = Number(raw);
        if (Number.isFinite(parsed)) return THREE.MathUtils.clamp(parsed, 0.15, 1.5);
      }
    }
    const nameKey = normalizeCharLabelKey(characterLabel);
    if (nameKey) {
      const raw = localStorage.getItem(`${CHAR_INTENSITY_PREFIX}name:${nameKey}`);
      if (raw !== null) {
        const parsed = Number(raw);
        if (Number.isFinite(parsed)) return THREE.MathUtils.clamp(parsed, 0.15, 1.5);
      }
    }
    return fallback;
  } catch {
    return fallback;
  }
}

export function saveCharacterMouthIntensity(value: number, characterId?: string, characterLabel?: string): void {
  try {
    const clamped = String(THREE.MathUtils.clamp(value, 0.15, 1.5));
    if (characterId) localStorage.setItem(`${CHAR_INTENSITY_PREFIX}${characterId}`, clamped);
    const nameKey = normalizeCharLabelKey(characterLabel);
    if (nameKey) localStorage.setItem(`${CHAR_INTENSITY_PREFIX}name:${nameKey}`, clamped);
  } catch {
    /* ignore */
  }
}

/**
 * Converts an auto-mapped abstract MouthShape into concrete native GLB morph weights + jaw bone drop
 * using the rig's matched mouth channels, giving artists a clean starting sculpt they can fine-tune.
 */
export function seedDirectMorphsFromAutoShape(
  shape: MouthShape,
  matchedMouthChannels: Record<string, string[]>,
  intensity = 0.65
): { morphOverrides: Record<string, number>; jawBoneAmount: number } {
  const overrides: Record<string, number> = {};
  const scale = THREE.MathUtils.clamp(intensity, 0.15, 1.5);
  const put = (channel: string, rawVal: number) => {
    const names = matchedMouthChannels[channel];
    if (!names || names.length === 0) return;
    const v = Math.round(THREE.MathUtils.clamp(rawVal * scale, 0, 1) * 100) / 100;
    if (v <= 0.005) return;
    for (const n of names) {
      overrides[n] = Math.max(overrides[n] ?? 0, v);
    }
  };

  const mouthSizeScale = Math.max(0.35, 1 + THREE.MathUtils.clamp(shape.mouthSize ?? 0, -0.65, 0.55));
  const close = THREE.MathUtils.clamp(shape.close ?? 0, 0, 1);
  const openFade = 1 - close;
  const pursed = THREE.MathUtils.clamp(shape.pursed ?? 0, 0, 1);
  const openAh = THREE.MathUtils.clamp(shape.openAh ?? 0, 0, 1.4) * openFade * (1 - pursed * 0.85) * mouthSizeScale;
  const roundOo = THREE.MathUtils.clamp((shape.roundOo ?? 0) + pursed * 0.9, 0, 1.4) * openFade;
  const wideEe = THREE.MathUtils.clamp(shape.wideEe ?? 0, 0, 1.4) * openFade * (1 - pursed) * mouthSizeScale;
  const smile = THREE.MathUtils.clamp(shape.smile ?? 0, 0, 1.4) * (1 - pursed * 0.8) * mouthSizeScale;
  const snarl = THREE.MathUtils.clamp(shape.snarl ?? 0, -1, 1) * openFade * mouthSizeScale;
  const upperMouthCurve = THREE.MathUtils.clamp(shape.upperMouthCurve ?? 0, -1, 1.35) * openFade * mouthSizeScale;
  const teeth = THREE.MathUtils.clamp(shape.teeth ?? 0, 0, 1.4) * openFade * mouthSizeScale;

  const rawOpenVal = openAh * 0.92 + roundOo * 0.32 * mouthSizeScale + wideEe * 0.22 + teeth * 0.25 - close * 0.65;
  put('open', Math.min(1, rawOpenVal));
  put('openExtreme', Math.max(0, (rawOpenVal - 0.85) * 1.4));
  put('close', close);
  put('round', roundOo * (1 - pursed * 0.35) * mouthSizeScale);
  put('pucker', Math.max(pursed, roundOo * 0.6) + Math.max(0, 1 - mouthSizeScale) * 0.5);
  put('wide', wideEe);
  put('smile', smile);
  put('snarlUp', Math.max(0, snarl) + Math.max(0, upperMouthCurve) * 0.75 + teeth * 0.35);
  put('snarlDown', Math.max(0, -snarl) + Math.max(0, -upperMouthCurve) * 0.55);
  put('lowerDrop', teeth * 0.45 + openAh * 0.18);
  put('dental', teeth * 0.85);

  const jawBoneAmount =
    Math.round(
      THREE.MathUtils.clamp(
        (openAh * 0.8 + roundOo * 0.35 * mouthSizeScale + wideEe * 0.2 + teeth * 0.2 + Math.max(0, snarl) * 0.12) *
          (1 - close * 0.92) *
          scale,
        0,
        1
      ) * 100
    ) / 100;

  return { morphOverrides: overrides, jawBoneAmount };
}

export function guessPhonemes(rawWord: string): string[] {
  let w = rawWord.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return ['rest'];
  if (w.length > 3 && w.endsWith('e') && !w.endsWith('ee')) w = w.slice(0, -1);
  const out: string[] = [];
  const push = (id: string) => {
    if (out[out.length - 1] !== id) out.push(id);
  };
  const digraphs: [string, string][] = [
    ['th', 'lth'],
    ['sh', 'sh'],
    ['ch', 'sh'],
    ['zh', 'sh'],
    ['ph', 'fv'],
    ['ee', 'ee'],
    ['ea', 'ee'],
    ['ie', 'ee'],
    ['oo', 'u'],
    ['ou', 'o'],
    ['ow', 'o'],
    ['oa', 'o'],
    ['ai', 'e'],
    ['ay', 'e'],
    ['ey', 'e'],
    ['qu', 'wq'],
    ['wh', 'wq'],
  ];
  let i = 0;
  while (i < w.length) {
    const two = w.slice(i, i + 2);
    const dg = digraphs.find(([k]) => k === two);
    if (dg) {
      push(dg[1]);
      i += 2;
      continue;
    }
    const c = w[i];
    if ('mbp'.includes(c)) push('mbp');
    else if ('fv'.includes(c)) push('fv');
    else if (c === 'l') push('lth');
    else if ('wq'.includes(c)) push('wq');
    else if (c === 'a') push('ai');
    else if (c === 'e') push('e');
    else if (c === 'i') push('e');
    else if (c === 'y') push(i === w.length - 1 ? 'ee' : 'e');
    else if (c === 'o') push('o');
    else if (c === 'u') push('u');
    else if ('j'.includes(c)) push('sh');
    else if (c === 'r') push('r');
    else push('cdg');
    i += 1;
  }
  return out.length ? out : ['rest'];
}

export interface FaceParams {
  browRaise: number;
  browAngle: number;
  eyeOpen: number;
  smile: number;
}
export interface HeadParams {
  nod: number;
  turn: number;
  tilt: number;
  lookYaw: number;
  lookPitch: number;
  lean: number;
}
export interface DirectorKey {
  id: string;
  t: number;
  face: FaceParams;
  head: HeadParams;
}

export const DEFAULT_FACE: FaceParams = { browRaise: 0, browAngle: 0, eyeOpen: 1, smile: 0 };
export const DEFAULT_HEAD: HeadParams = { nod: 1, turn: 0.6, tilt: 0.5, lookYaw: 0, lookPitch: 0, lean: 0 };

export interface MoodPreset {
  id: string;
  label: string;
  face: FaceParams;
  head: Partial<HeadParams>;
}
export const MOOD_PRESETS: MoodPreset[] = [
  { id: 'neutral', label: 'Neutral', face: { ...DEFAULT_FACE }, head: { lookYaw: 0, lookPitch: 0, lean: 0 } },
  { id: 'happy', label: 'Happy', face: { browRaise: 0.35, browAngle: -0.1, eyeOpen: 1.05, smile: 0.7 }, head: { lookPitch: 0.15, lean: 0.1, nod: 1.2 } },
  { id: 'sad', label: 'Sad', face: { browRaise: 0.1, browAngle: -0.85, eyeOpen: 0.7, smile: 0 }, head: { lookPitch: -0.45, nod: 0.4 } },
  { id: 'mad', label: 'Mad', face: { browRaise: -0.4, browAngle: 0.9, eyeOpen: 0.75, smile: 0 }, head: { lookPitch: -0.1, nod: 1.5, turn: 0.3 } },
  { id: 'surprised', label: 'Surprised', face: { browRaise: 1, browAngle: -0.2, eyeOpen: 1.4, smile: 0 }, head: { lookPitch: 0.25, nod: 0.6 } },
  { id: 'bored', label: 'Bored', face: { browRaise: -0.15, browAngle: -0.1, eyeOpen: 0.5, smile: 0 }, head: { lookPitch: -0.2, lean: 0.5, nod: 0.3, turn: 0.2 } },
  { id: 'shy', label: 'Shy', face: { browRaise: 0.3, browAngle: -0.55, eyeOpen: 0.85, smile: 0.2 }, head: { lookYaw: 0.55, lookPitch: -0.35, lean: -0.3, nod: 0.4 } },
  { id: 'cheeky', label: 'Cheeky', face: { browRaise: 0.55, browAngle: 0.35, eyeOpen: 0.95, smile: 0.85 }, head: { lean: 0.6, nod: 1.3, tilt: 1.2 } },
  { id: 'sleepy', label: 'Sleepy', face: { browRaise: -0.2, browAngle: -0.3, eyeOpen: 0.2, smile: 0 }, head: { lookPitch: -0.5, lean: 0.3, nod: 0.25, turn: 0.1 } },
];

export const FACE_SLIDERS: { key: keyof FaceParams; label: string; min: number; max: number; lo: string; hi: string }[] = [
  { key: 'browRaise', label: 'Eyebrow height', min: -1, max: 1, lo: 'Lowered', hi: 'Raised' },
  { key: 'browAngle', label: 'Eyebrow angle', min: -1, max: 1, lo: 'Sad', hi: 'Angry' },
  { key: 'eyeOpen', label: 'Eyelids', min: 0, max: 1.5, lo: 'Closed', hi: 'Wide' },
  { key: 'smile', label: 'Held smile', min: 0, max: 1, lo: 'None', hi: 'Beaming' },
];

export const HEAD_SLIDERS: { key: keyof HeadParams; label: string; min: number; max: number; lo: string; hi: string }[] = [
  { key: 'nod', label: 'Nod when speaking', min: 0, max: 2, lo: 'Still', hi: 'Bobbing' },
  { key: 'turn', label: 'Sway side to side', min: 0, max: 2, lo: 'Still', hi: 'Swaying' },
  { key: 'tilt', label: 'Tilt while speaking', min: 0, max: 2, lo: 'Still', hi: 'Tilting' },
  { key: 'lookYaw', label: 'Look away', min: -1, max: 1, lo: 'Left', hi: 'Right' },
  { key: 'lookPitch', label: 'Look up or down', min: -1, max: 1, lo: 'Down', hi: 'Up' },
  { key: 'lean', label: 'Head lean', min: -1, max: 1, lo: 'Left', hi: 'Right' },
];

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

export function sampleKeys(keys: DirectorKey[], t: number): { face: FaceParams; head: HeadParams } {
  if (keys.length === 0) return { face: { ...DEFAULT_FACE }, head: { ...DEFAULT_HEAD } };
  if (t <= keys[0].t) return { face: keys[0].face, head: keys[0].head };
  const last = keys[keys.length - 1];
  if (t >= last.t) return { face: last.face, head: last.head };
  let i = 0;
  while (i < keys.length - 2 && keys[i + 1].t <= t) i++;
  const a = keys[i];
  const b = keys[i + 1];
  const span = Math.max(1e-4, b.t - a.t);
  const raw = THREE.MathUtils.clamp((t - a.t) / span, 0, 1);
  const k = THREE.MathUtils.smoothstep(Math.min(1, raw * (span / 0.35)), 0, 1);
  const face = {} as FaceParams;
  const head = {} as HeadParams;
  (Object.keys(a.face) as (keyof FaceParams)[]).forEach((f) => (face[f] = lerp(a.face[f], b.face[f], k)));
  (Object.keys(a.head) as (keyof HeadParams)[]).forEach((f) => (head[f] = lerp(a.head[f], b.head[f], k)));
  return { face, head };
}

export interface VoiceOverrideFrame {
  speaking: boolean;
  mouth: MouthShape;
  face: FaceParams;
  headPitch: number;
  headYaw: number;
  headRoll: number;
  /** Optional eye gaze in -1..1 (follows lookYaw / lookPitch). */
  lookYaw?: number;
  lookPitch?: number;
  /** Natural periodic auto-blinking while talking/idle (defaults true). */
  autoBlink?: boolean;
  /** Instant manual blink pulse (0..1) overlaid on eyeOpen. */
  blinkPulse?: number;
  /** null = auto (ON for CC_Base hybrid or bone-only rigs), boolean = explicit override. */
  forceDriveJawBone?: boolean | null;
  flipJawAxis?: boolean;
  /** Scales auto-mapped mouth presets for external rigs (0.15..1.5); direct sculpted morphs stay 1:1. */
  mouthIntensity?: number;
}

interface FacePart {
  node: THREE.Object3D;
  side: number;
  restPosY: number;
  restRotZ: number;
  restScaleY: number;
  unit: number;
}

interface ExternalFaceMorphBinding {
  mesh: THREE.Mesh;
  eyeBlink: number[];
  eyeWide: number[];
  eyeSquint: number[];
  eyeLookUp: number[];
  eyeLookDown: number[];
  eyeLookLeft: number[];
  eyeLookRight: number[];
  browInnerUp: number[];
  browOuterUp: number[];
  browDown: number[];
  browLateral: number[];
}

interface ExternalEyeBoneBinding {
  bone: THREE.Bone;
  restQuat: THREE.Quaternion;
  /** Character +Y axis in bone.parent local space (positive rotates gaze right/left). */
  yawAxisParent: THREE.Vector3;
  /** Character +X axis in bone.parent local space (positive pitches gaze down, negative pitches up). */
  pitchAxisParent: THREE.Vector3;
}

const _eyeQuatYaw = new THREE.Quaternion();
const _eyeQuatPitch = new THREE.Quaternion();
const _eyeQuatDelta = new THREE.Quaternion();
const _eyeTmpRootQ = new THREE.Quaternion();
const _eyeTmpParentQ = new THREE.Quaternion();
const _eyeCharY = new THREE.Vector3(0, 1, 0);
const _eyeCharX = new THREE.Vector3(1, 0, 0);

function isEyeballBoneName(name: string): boolean {
  const low = name.toLowerCase();
  if (/brow|lash|lid|socket|end|nub|target|ik/.test(low)) return false;
  return /^(?:cc_base_[lr]_eye|eye_[lr]|[lr]_eye|lefteye|righteye|eye_left|eye_right)$/.test(low) ||
    /(?:^|[_.\-\s])(?:l|r|left|right)[_.\-\s]?eye(?:$|[_.\-\s])/.test(low) ||
    /(?:^|[_.\-\s])eye[_.\-\s]?(?:l|r|left|right)(?:$|[_.\-\s])/.test(low);
}

const partCache = new WeakMap<
  THREE.Object3D,
  {
    brows: FacePart[];
    eyes: FacePart[];
    faceMorphs: ExternalFaceMorphBinding[];
    eyeBones: ExternalEyeBoneBinding[];
  }
>();

function collectFaceParts(root: THREE.Object3D) {
  const cached = partCache.get(root);
  if (cached) return cached;
  const brows: FacePart[] = [];
  const eyes: FacePart[] = [];
  const faceMorphs: ExternalFaceMorphBinding[] = [];
  const eyeBones: ExternalEyeBoneBinding[] = [];
  const box = new THREE.Box3();
  const size = new THREE.Vector3();
  const wp = new THREE.Vector3();
  const ws = new THREE.Vector3();
  root.updateWorldMatrix(true, true);
  root.getWorldQuaternion(_eyeTmpRootQ);
  let eyeUnit = 0;
  root.traverse((o) => {
    if (/^CharEye_\d+$/.test(o.name)) {
      box.setFromObject(o).getSize(size);
      if (size.y > eyeUnit) eyeUnit = size.y;
    }
  });
  const unitFor = (o: THREE.Object3D) => {
    const parent = o.parent ?? root;
    parent.getWorldScale(ws);
    return (eyeUnit || 0.04) / Math.max(1e-4, ws.y);
  };
  root.traverse((o) => {
    if ((o as THREE.Bone).isBone && isEyeballBoneName(o.name)) {
      const bone = o as THREE.Bone;
      if (!bone.userData._voiceEyeRestQuat) {
        bone.userData._voiceEyeRestQuat = bone.quaternion.clone();
      }
      const restQuat = (bone.userData._voiceEyeRestQuat as THREE.Quaternion).clone();
      const parent = bone.parent ?? root;
      parent.getWorldQuaternion(_eyeTmpParentQ);
      const qParentInv = _eyeTmpParentQ.clone().invert();
      const yawAxisParent = _eyeCharY.clone().applyQuaternion(_eyeTmpRootQ).applyQuaternion(qParentInv).normalize();
      const pitchAxisParent = _eyeCharX.clone().applyQuaternion(_eyeTmpRootQ).applyQuaternion(qParentInv).normalize();
      eyeBones.push({ bone, restQuat, yawAxisParent, pitchAxisParent });
    }

    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && mesh.morphTargetDictionary && mesh.morphTargetInfluences) {
      const eyeBlink: number[] = [];
      const eyeWide: number[] = [];
      const eyeSquint: number[] = [];
      const eyeLookUp: number[] = [];
      const eyeLookDown: number[] = [];
      const eyeLookLeft: number[] = [];
      const eyeLookRight: number[] = [];
      const browInnerUp: number[] = [];
      const browOuterUp: number[] = [];
      const browDown: number[] = [];
      const browLateral: number[] = [];

      for (const [rawName, idx] of Object.entries(mesh.morphTargetDictionary)) {
        const norm = normalizeMorphKey(rawName);
        if (norm.includes('eyeblink') || norm === 'blink' || norm.includes('eyesclosed')) {
          eyeBlink.push(idx);
        } else if (norm.includes('eyewide') || norm.includes('eyeswide')) {
          eyeWide.push(idx);
        } else if (norm.startsWith('eyesquint') || norm.startsWith('eyecheekraise')) {
          eyeSquint.push(idx);
        } else if (norm.startsWith('eyelookup')) {
          eyeLookUp.push(idx);
        } else if (norm.startsWith('eyelookdown')) {
          eyeLookDown.push(idx);
        } else if (norm.startsWith('eyelookleft') || norm === 'eyelookinright' || norm === 'eyelookoutleft') {
          eyeLookLeft.push(idx);
        } else if (norm.startsWith('eyelookright') || norm === 'eyelookinleft' || norm === 'eyelookoutright') {
          eyeLookRight.push(idx);
        } else if (norm.includes('browinnerup') || norm.includes('browraisein')) {
          browInnerUp.push(idx);
        } else if (
          norm.includes('browouterup') ||
          norm.includes('browraiseouter') ||
          norm === 'browraise' ||
          norm === 'browup'
        ) {
          browOuterUp.push(idx);
        } else if (
          norm.includes('browdown') ||
          norm.includes('browdrop') ||
          norm.includes('browangry') ||
          norm.includes('browfurrow')
        ) {
          browDown.push(idx);
        } else if (norm.startsWith('browlateral')) {
          browLateral.push(idx);
        }
      }
      if (
        eyeBlink.length > 0 ||
        eyeWide.length > 0 ||
        eyeSquint.length > 0 ||
        eyeLookUp.length > 0 ||
        eyeLookDown.length > 0 ||
        eyeLookLeft.length > 0 ||
        eyeLookRight.length > 0 ||
        browInnerUp.length > 0 ||
        browOuterUp.length > 0 ||
        browDown.length > 0 ||
        browLateral.length > 0
      ) {
        faceMorphs.push({
          mesh,
          eyeBlink,
          eyeWide,
          eyeSquint,
          eyeLookUp,
          eyeLookDown,
          eyeLookLeft,
          eyeLookRight,
          browInnerUp,
          browOuterUp,
          browDown,
          browLateral,
        });
      }
    }

    const isEye = /^CharEye_\d+$/.test(o.name);
    const isBrow = o.name.startsWith('CharEyebrow_');
    if (!isEye && !isBrow) return;
    o.getWorldPosition(wp);
    const local = root.worldToLocal(wp.clone());
    const part: FacePart = {
      node: o,
      side: local.x >= 0 ? 1 : -1,
      restPosY: o.position.y,
      restRotZ: o.rotation.z,
      restScaleY: o.scale.y,
      unit: unitFor(o),
    };
    (isEye ? eyes : brows).push(part);
  });
  const result = { brows, eyes, faceMorphs, eyeBones };
  partCache.set(root, result);
  return result;
}

export function applyVoiceFace(
  root: THREE.Object3D,
  face: FaceParams,
  extra?: { autoBlinkT?: number; lookYaw?: number; lookPitch?: number }
): void {
  const { brows, eyes, faceMorphs, eyeBones } = collectFaceParts(root);
  const autoBlinkT = THREE.MathUtils.clamp(extra?.autoBlinkT ?? 0, 0, 1);
  const effectiveEyeOpen =
    face.eyeOpen > 0.25 ? face.eyeOpen * (1 - autoBlinkT * 0.96) : face.eyeOpen;

  for (const b of brows) {
    b.node.position.y = b.restPosY + face.browRaise * b.unit * 0.55;
    b.node.rotation.z = b.restRotZ + b.side * face.browAngle * 0.42;
  }
  for (const e of eyes) {
    e.node.scale.y = e.restScaleY * THREE.MathUtils.clamp(effectiveEyeOpen, 0.04, 1.5);
  }

  const lookYaw = THREE.MathUtils.clamp(extra?.lookYaw ?? 0, -1, 1);
  const lookPitch = THREE.MathUtils.clamp(extra?.lookPitch ?? 0, -1, 1);

  // Procedural eyeball bone look-at for CC_Base_L_Eye / CC_Base_R_Eye & standard eye bones
  if (eyeBones.length > 0) {
    const yawAngle = lookYaw * 0.34; // ~±19.5 deg horizontal gaze
    const pitchAngle = -lookPitch * 0.22; // ~±12.5 deg vertical gaze (positive pitch looks up)
    const hasGaze = Math.abs(yawAngle) > 1e-4 || Math.abs(pitchAngle) > 1e-4;
    for (let i = 0; i < eyeBones.length; i++) {
      const eb = eyeBones[i];
      if (!hasGaze) {
        eb.bone.quaternion.copy(eb.restQuat);
      } else {
        _eyeQuatYaw.setFromAxisAngle(eb.yawAxisParent, yawAngle);
        _eyeQuatPitch.setFromAxisAngle(eb.pitchAxisParent, pitchAngle);
        _eyeQuatDelta.copy(_eyeQuatYaw).multiply(_eyeQuatPitch);
        eb.bone.quaternion.copy(_eyeQuatDelta).multiply(eb.restQuat);
      }
    }
  }

  if (faceMorphs.length > 0) {
    const blinkVal = THREE.MathUtils.clamp(1 - effectiveEyeOpen, 0, 1);
    const wideVal = THREE.MathUtils.clamp((effectiveEyeOpen - 1) * 2, 0, 1);
    // Duchenne eye squint / cheek raise blends softly with smile and angry brows
    const squintVal = THREE.MathUtils.clamp(
      face.smile * 0.42 + Math.max(0, face.browAngle) * 0.25,
      0,
      0.85
    );
    const innerUpVal = THREE.MathUtils.clamp(
      Math.max(0, face.browRaise) + Math.max(0, -face.browAngle) * 0.85,
      0,
      1
    );
    const outerUpVal = THREE.MathUtils.clamp(
      Math.max(0, face.browRaise) - Math.max(0, -face.browAngle) * 0.25,
      0,
      1
    );
    const downVal = THREE.MathUtils.clamp(
      Math.max(0, -face.browRaise) + Math.max(0, face.browAngle) * 0.85,
      0,
      1
    );
    const lateralVal = THREE.MathUtils.clamp(Math.max(0, face.browAngle) * 0.65, 0, 1);

    const lookUpVal = Math.max(0, lookPitch) * 0.7;
    const lookDownVal = Math.max(0, -lookPitch) * 0.7;
    const lookRightVal = Math.max(0, lookYaw) * 0.7;
    const lookLeftVal = Math.max(0, -lookYaw) * 0.7;

    for (let i = 0; i < faceMorphs.length; i++) {
      const fm = faceMorphs[i];
      const inf = fm.mesh.morphTargetInfluences;
      if (!inf) continue;
      for (let j = 0; j < fm.eyeBlink.length; j++) inf[fm.eyeBlink[j]] = blinkVal;
      for (let j = 0; j < fm.eyeWide.length; j++) inf[fm.eyeWide[j]] = wideVal;
      for (let j = 0; j < fm.eyeSquint.length; j++) inf[fm.eyeSquint[j]] = squintVal;
      for (let j = 0; j < fm.eyeLookUp.length; j++) inf[fm.eyeLookUp[j]] = lookUpVal;
      for (let j = 0; j < fm.eyeLookDown.length; j++) inf[fm.eyeLookDown[j]] = lookDownVal;
      for (let j = 0; j < fm.eyeLookLeft.length; j++) inf[fm.eyeLookLeft[j]] = lookLeftVal;
      for (let j = 0; j < fm.eyeLookRight.length; j++) inf[fm.eyeLookRight[j]] = lookRightVal;
      for (let j = 0; j < fm.browInnerUp.length; j++) inf[fm.browInnerUp[j]] = innerUpVal;
      for (let j = 0; j < fm.browOuterUp.length; j++) inf[fm.browOuterUp[j]] = outerUpVal;
      for (let j = 0; j < fm.browDown.length; j++) inf[fm.browDown[j]] = downVal;
      for (let j = 0; j < fm.browLateral.length; j++) inf[fm.browLateral[j]] = lateralVal;
    }
  }
}

/**
 * Drives natural blinking on external CC4/CC5/ARKit GLBs even outside Voice override (idle/walking/scene).
 */
export function applyAutoBlinkToExternalFace(root: THREE.Object3D, blinkT: number): void {
  const { faceMorphs } = collectFaceParts(root);
  if (faceMorphs.length === 0) return;
  const v = THREE.MathUtils.clamp(blinkT, 0, 1);
  for (let i = 0; i < faceMorphs.length; i++) {
    const fm = faceMorphs[i];
    const inf = fm.mesh.morphTargetInfluences;
    if (!inf) continue;
    for (let j = 0; j < fm.eyeBlink.length; j++) inf[fm.eyeBlink[j]] = v;
  }
}

export function resetVoiceFace(root: THREE.Object3D): void {
  applyVoiceFace(root, DEFAULT_FACE);
}

export interface PhonemeChip {
  id: string;
  phoneme: string;
  weight?: number;
  custom?: MouthShape;
}
export interface DialogueWord {
  id: string;
  text: string;
  start: number;
  end: number;
  chips: PhonemeChip[];
}

let uid = 0;
export const makeId = (p: string) => `${p}${Date.now().toString(36)}${(uid++).toString(36)}`;
const VOWEL_SHAPES = new Set(['ai', 'e', 'ee', 'o', 'oh', 'u']);
export function phonemeWeight(id: string): number {
  return VOWEL_SHAPES.has(id) ? 2 : 1;
}
export function chipsForWord(text: string): PhonemeChip[] {
  return guessPhonemes(text).map((phoneme) => ({ id: makeId('c'), phoneme, weight: phonemeWeight(phoneme) }));
}
export function makeWord(text: string, start: number, end: number): DialogueWord {
  return { id: makeId('w'), text, start, end, chips: chipsForWord(text) };
}

export function computeEnvelope(data: Float32Array, sampleRate: number): Float32Array {
  const hop = Math.max(1, Math.round(sampleRate / 100));
  const n = Math.floor(data.length / hop);
  const env = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    const base = i * hop;
    for (let j = 0; j < hop; j++) {
      const v = data[base + j];
      sum += v * v;
    }
    env[i] = Math.sqrt(sum / hop);
  }
  return env;
}

export function findVoicedSpans(env: Float32Array): [number, number][] {
  if (env.length === 0) return [];
  const sorted = Array.from(env).sort((a, b) => a - b);
  const peak = sorted[Math.floor(sorted.length * 0.95)] || 1e-4;
  const threshold = Math.max(peak * 0.12, 1e-4);
  const spans: [number, number][] = [];
  let start = -1;
  for (let i = 0; i < env.length; i++) {
    if (env[i] > threshold) {
      if (start < 0) start = i;
    } else if (start >= 0) {
      spans.push([start / 100, i / 100]);
      start = -1;
    }
  }
  if (start >= 0) spans.push([start / 100, env.length / 100]);
  const merged: [number, number][] = [];
  for (const s of spans) {
    const prev = merged[merged.length - 1];
    if (prev && s[0] - prev[1] < 0.18) prev[1] = s[1];
    else merged.push([s[0], s[1]]);
  }
  return merged.filter((s) => s[1] - s[0] > 0.06);
}

function syllableCount(token: string): number {
  const clean = token.toLowerCase().replace(/[^a-z]/g, '');
  return Math.max(1, clean.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').match(/[aeiouy]+/g)?.length ?? 1);
}

function alignBySyllables(tokens: string[], env: Float32Array, spans: [number, number][]): DialogueWord[] | null {
  const n = env.length;
  const sm = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0,
      c = 0;
    for (let k = -3; k <= 3; k++) {
      const v = env[i + k];
      if (v !== undefined) {
        s += v;
        c++;
      }
    }
    sm[i] = s / c;
  }
  const sorted = Array.from(sm).sort((a, b) => a - b);
  const top = sorted[Math.floor(sorted.length * 0.95)] || 1e-4;
  const inVoiced = (i: number) => spans.length === 0 || spans.some(([a, b]) => i / 100 >= a && i / 100 <= b);
  const peaks: number[] = [];
  for (let i = 4; i < n - 4; i++) {
    if (sm[i] < top * 0.2 || !inVoiced(i)) continue;
    let isMax = true;
    for (let k = -4; k <= 4 && isMax; k++) if (k !== 0 && sm[i + k] > sm[i]) isMax = false;
    if (isMax && sm[i] >= sm[i - 1]) peaks.push(i);
  }
  let merged = true;
  while (merged && peaks.length > 1) {
    merged = false;
    for (let p = 0; p < peaks.length - 1; p++) {
      const a = peaks[p],
        b = peaks[p + 1];
      let low = Infinity;
      for (let i = a; i <= b; i++) low = Math.min(low, sm[i]);
      const lower = Math.min(sm[a], sm[b]);
      if (b - a < 8 || low > lower * 0.8) {
        peaks.splice(sm[a] >= sm[b] ? p + 1 : p, 1);
        merged = true;
        break;
      }
    }
  }
  if (peaks.length < tokens.length) return null;
  const counts = tokens.map(syllableCount);
  const total = counts.reduce((a, b) => a + b, 0);
  const P = peaks.length;
  const firstPeak: number[] = [],
    lastPeak: number[] = [];
  let cs = 0;
  tokens.forEach((_, j) => {
    let first = Math.floor((cs * P) / total);
    let last = Math.ceil(((cs + counts[j]) * P) / total) - 1;
    first = Math.max(first, j === 0 ? 0 : lastPeak[j - 1] + 1);
    first = Math.min(first, P - (tokens.length - j));
    last = Math.max(first, Math.min(last, P - (tokens.length - j - 1) - 1));
    firstPeak.push(first);
    lastPeak.push(last);
    cs += counts[j];
  });
  const dips: number[] = [];
  for (let j = 0; j < tokens.length - 1; j++) {
    let best = peaks[lastPeak[j]],
      low = Infinity;
    for (let i = peaks[lastPeak[j]]; i <= peaks[firstPeak[j + 1]]; i++) {
      if (sm[i] < low) {
        low = sm[i];
        best = i;
      }
    }
    dips.push(best);
  }
  return tokens.map((text, j) => {
    const pStart = peaks[firstPeak[j]],
      pEnd = peaks[lastPeak[j]];
    const limitL = j === 0 ? 0 : dips[j - 1],
      limitR = j === tokens.length - 1 ? n - 1 : dips[j];
    const cutL = sm[pStart] * 0.18,
      cutR = sm[pEnd] * 0.18;
    let s = pStart;
    while (s > limitL && sm[s] > cutL) s--;
    let e = pEnd;
    while (e < limitR && sm[e] > cutR) e++;
    return makeWord(text, Math.max(0, s - 2) / 100, Math.max(e, s + 5) / 100);
  });
}

export function autoTimeWords(script: string, spans: [number, number][], duration: number, env?: Float32Array | null): DialogueWord[] {
  const tokens = script.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  const fallbackLen = duration > 0.5 ? duration : tokens.length * 0.45;
  const usable: [number, number][] = spans.length ? spans : [[0, fallbackLen]];
  if (env && env.length > 20) {
    const aligned = alignBySyllables(tokens, env, spans);
    if (aligned) return aligned;
  }
  const total = usable.reduce((s, [a, b]) => s + (b - a), 0);
  const weights = tokens.map((t) => {
    const clean = t.toLowerCase().replace(/[^a-z]/g, '');
    const groups = clean.replace(/e$/, '').match(/[aeiouy]+/g)?.length ?? 1;
    return Math.max(1, groups) * 2 + clean.length * 0.4 + 0.5;
  });
  const weightSum = weights.reduce((a, b) => a + b, 0);
  const toReal = (voiced: number, isStart: boolean) => {
    let left = voiced;
    for (const [a, b] of usable) {
      const len = b - a;
      if (left < len || (!isStart && left <= len)) return a + left;
      left -= len;
    }
    return usable[usable.length - 1][1];
  };
  const cum: number[] = [0];
  weights.forEach((w, i) => cum.push(cum[i] + w));
  const starts = tokens.map((_, i) => toReal((cum[i] / weightSum) * total, true));
  const ends = tokens.map((_, i) => toReal((cum[i + 1] / weightSum) * total, false));
  if (env && env.length > 8) {
    const smooth = (i: number) => {
      let s = 0,
        n = 0;
      for (let k = -2; k <= 2; k++) {
        const v = env[i + k];
        if (v !== undefined) {
          s += v;
          n++;
        }
      }
      return n ? s / n : 0;
    };
    for (let i = 0; i < tokens.length - 1; i++) {
      if (Math.abs(starts[i + 1] - ends[i]) > 1e-6) continue;
      const b = ends[i];
      const lo = i === 0 ? starts[0] : (starts[i] + ends[i]) / 2;
      const hi = i + 1 === tokens.length - 1 ? ends[i + 1] : (starts[i + 1] + ends[i + 1]) / 2;
      const reach = Math.min(0.2, (ends[i] - starts[i]) * 0.45, (ends[i + 1] - starts[i + 1]) * 0.45);
      const from = Math.max(lo + 0.03, b - reach);
      const to = Math.min(hi - 0.03, b + reach);
      if (to <= from) continue;
      let best = b,
        bestScore = Infinity;
      for (let t = from; t <= to; t += 0.01) {
        const score = smooth(Math.floor(t * 100)) * (1 + Math.abs(t - b) * 2);
        if (score < bestScore) {
          bestScore = score;
          best = t;
        }
      }
      ends[i] = best;
      starts[i + 1] = best;
    }
  }
  return tokens.map((text, i) => makeWord(text, starts[i], Math.max(ends[i], starts[i] + 0.03)));
}

export function chipIndexAt(w: DialogueWord, t: number): number {
  const total = w.chips.reduce((sum, c) => sum + (c.weight ?? 1), 0) || 1;
  let pos = ((t - w.start) / Math.max(1e-3, w.end - w.start)) * total;
  for (let i = 0; i < w.chips.length; i++) {
    pos -= w.chips[i].weight ?? 1;
    if (pos < 0) return i;
  }
  return Math.max(0, w.chips.length - 1);
}

export function resolveMouthAt(
  words: DialogueWord[],
  t: number,
  library: Phoneme[] = PHONEME_LIBRARY
): { shape: MouthShape; speaking: boolean; wordStart: number } {
  for (const w of words) {
    if (t >= w.start && t < w.end) {
      const chip = w.chips[chipIndexAt(w, t)];
      const shape = chip?.custom ?? getPhoneme(chip?.phoneme ?? 'rest', library).shape;
      return { shape: withDefaults(shape), speaking: true, wordStart: w.start };
    }
  }
  if (words.length > 0) {
    return { shape: withDefaults(getPhoneme('rest', library).shape), speaking: true, wordStart: -10 };
  }
  return { shape: NEUTRAL_MOUTH, speaking: false, wordStart: -10 };
}

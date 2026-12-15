import type {
  CharacterAddonConfig,
  CharacterBeakStyle,
  CharacterBrowRidgeSculptConfig,
  CharacterBrowRidgeSideConfig,
  CharacterEarStyle,
  CharacterEyebrowSculptConfig,
  CharacterEyebrowSideConfig,
  CharacterEyeSculptConfig,
  CharacterEyeSideConfig,
  CharacterHairDetailStyle,
  CharacterHairLayoutMode,
  CharacterHairSculptConfig,
  CharacterHairSideConfig,
  CharacterHairStyle,
  CharacterHeadSegmentProfile,
  CharacterLimbProfile,
  CharacterMakerDoc,
  CharacterMouthRecessConfig,
  CharacterMouthSculptConfig,
  CharacterMouthSideConfig,
  CharacterMouthTeethConfig,
  CharacterMouthTongueConfig,
  CharacterMuzzleConfig,
  CharacterMuzzlePresetId,
  CharacterSpikesConfig,
  CharacterSurfaceCoatConfig,
} from '../../types/maker';
import { bodyFinishToMaterialSpec, resolveDetailMaterialSpec } from './materials';
import { resolveFacialHairConfig } from '../characters/facialHairBuilder';
import type { CharacterFurArchetypeId, ResolvedCharacterExtras } from './types';

export const MUZZLE_PRESET_OPTIONS: { id: CharacterMuzzlePresetId; label: string }[] = [
  { id: 'none', label: 'No Muzzle' },
  { id: 'bunnySplit', label: 'Bunny Split' },
  { id: 'squirrelPuff', label: 'Squirrel Puff' },
  { id: 'catWhiskerPad', label: 'Cat Whisker Pad' },
  { id: 'foxTaper', label: 'Fox Tapered' },
  { id: 'dogSnout', label: 'Dog Snout' },
  { id: 'horseMuzzle', label: 'Horse Muzzle' },
  { id: 'bearBroad', label: 'Bear Broad' },
  { id: 'lizardSnout', label: 'Gecko / Lizard' },
];

export const BEAK_PRESET_OPTIONS: { id: CharacterBeakStyle; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'songbird', label: 'Bird / Tweety' },
  { id: 'duck', label: 'Duck Bill' },
  { id: 'owl', label: 'Owl Hook' },
  { id: 'eagleHawk', label: 'Eagle / Hawk' },
  { id: 'storkCrane', label: 'Stork / Crane' },
  { id: 'pelican', label: 'Pelican Pouch' },
];

export function getBeakPresetDefaults(style: CharacterBeakStyle): {
  beakLength: number;
  beakWidth: number;
  beakHeight: number;
  beakPosY: number;
  beakPitchDeg: number;
  beakRootThickness: number;
  beakMidThickness: number;
  beakTipThickness: number;
  beakHook: number;
  beakJoinFlatness: number;
  beakOpen: number;
  beakOpenAtBase: boolean;
  beakColor: string;
  beakLowerColor: string;
} {
  switch (style) {
    case 'duck':
      return {
        beakLength: 0.115,
        beakWidth: 0.088,
        beakHeight: 0.04,
        beakPosY: 0,
        beakPitchDeg: 0,
        beakRootThickness: 1.0,
        beakMidThickness: 0.92,
        beakTipThickness: 0.88,
        beakHook: -0.1,
        beakJoinFlatness: 0.92,
        beakOpen: 0.08,
        beakOpenAtBase: true,
        beakColor: '#FB923C',
        beakLowerColor: '#EA580C',
      };
    case 'owl':
      return {
        beakLength: 0.062,
        beakWidth: 0.048,
        beakHeight: 0.056,
        beakPosY: 0.002,
        beakPitchDeg: 0,
        beakRootThickness: 1.12,
        beakMidThickness: 1.02,
        beakTipThickness: 0.85,
        beakHook: 0.65,
        beakJoinFlatness: 0.9,
        beakOpen: 0.0,
        beakOpenAtBase: true,
        beakColor: '#F59E0B',
        beakLowerColor: '#B45309',
      };
    case 'eagleHawk':
      return {
        beakLength: 0.11,
        beakWidth: 0.056,
        beakHeight: 0.072,
        beakPosY: 0,
        beakPitchDeg: 0,
        beakRootThickness: 1.15,
        beakMidThickness: 1.04,
        beakTipThickness: 0.82,
        beakHook: 0.92,
        beakJoinFlatness: 0.92,
        beakOpen: 0.0,
        beakOpenAtBase: true,
        beakColor: '#FBBF24',
        beakLowerColor: '#D97706',
      };
    case 'storkCrane':
      return {
        beakLength: 0.24,
        beakWidth: 0.044,
        beakHeight: 0.042,
        beakPosY: 0,
        beakPitchDeg: 0,
        beakRootThickness: 1.05,
        beakMidThickness: 0.95,
        beakTipThickness: 0.8,
        beakHook: 0.04,
        beakJoinFlatness: 0.95,
        beakOpen: 0.0,
        beakOpenAtBase: true,
        beakColor: '#EF4444',
        beakLowerColor: '#DC2626',
      };
    case 'pelican':
      return {
        beakLength: 0.25,
        beakWidth: 0.068,
        beakHeight: 0.086,
        beakPosY: -0.004,
        beakPitchDeg: 0,
        beakRootThickness: 1.05,
        beakMidThickness: 1.02,
        beakTipThickness: 0.9,
        beakHook: 0.28,
        beakJoinFlatness: 0.88,
        beakOpen: 0.04,
        beakOpenAtBase: true,
        beakColor: '#F59E0B',
        beakLowerColor: '#FDE68A',
      };
    case 'songbird':
    default:
      return {
        beakLength: 0.105,
        beakWidth: 0.132,
        beakHeight: 0.108,
        beakPosY: 0.004,
        beakPitchDeg: 0,
        beakRootThickness: 1.08,
        beakMidThickness: 1.0,
        beakTipThickness: 0.92,
        beakHook: 0.34,
        beakJoinFlatness: 0.9,
        beakOpen: 0.32,
        beakOpenAtBase: true,
        beakColor: '#F5A623',
        beakLowerColor: '#E08E1B',
      };
  }
}

export interface EarPresetShapeDefaults {
  earBaseScale: number;
  earTipScale: number;
  earLengthScale: number;
  earPointiness: number;
}

export function getEarPresetShapeDefaults(style: CharacterEarStyle): EarPresetShapeDefaults {
  switch (style) {
    case 'human':
      return { earBaseScale: 0.92, earTipScale: 1.24, earLengthScale: 0.96, earPointiness: 0.0 };
    case 'squirrelRound':
      return { earBaseScale: 0.96, earTipScale: 1.28, earLengthScale: 1.0, earPointiness: 0.0 };
    case 'elfPointed':
      return { earBaseScale: 0.95, earTipScale: 1.15, earLengthScale: 1.12, earPointiness: 0.76 };
    case 'catFoxTriangle':
      return { earBaseScale: 1.04, earTipScale: 1.10, earLengthScale: 1.04, earPointiness: 0.78 };
    case 'animalPerk':
      return { earBaseScale: 1.02, earTipScale: 1.12, earLengthScale: 1.02, earPointiness: 0.72 };
    case 'rabbitLong':
      return { earBaseScale: 0.88, earTipScale: 1.22, earLengthScale: 1.05, earPointiness: 0.24 };
    case 'rabbitFloppy':
      return { earBaseScale: 0.85, earTipScale: 1.30, earLengthScale: 1.05, earPointiness: 0.06 };
    case 'dogFloppy':
    case 'floppy':
      return { earBaseScale: 0.90, earTipScale: 1.26, earLengthScale: 1.02, earPointiness: 0.05 };
    case 'horsePerked':
      return { earBaseScale: 0.92, earTipScale: 1.04, earLengthScale: 1.0, earPointiness: 0.56 };
    case 'bat':
    case 'fin':
      return { earBaseScale: 0.96, earTipScale: 1.22, earLengthScale: 1.08, earPointiness: 0.68 };
    case 'antennae':
    case 'none':
    default:
      return { earBaseScale: 1.0, earTipScale: 1.0, earLengthScale: 1.0, earPointiness: 0.0 };
  }
}

export function createMuzzlePreset(
  preset: CharacterMuzzlePresetId,
  color = '#F6CFAF'
): CharacterMuzzleConfig {
  switch (preset) {
    case 'bunnySplit':
      return {
        preset,
        length: 0.072,
        yOffset: -0.022,
        tiltDeg: 4,
        splitCleft: 0.85,
        segments: [
          { rx: 0.092, ry: 0.074 },
          { rx: 0.086, ry: 0.070 },
          { rx: 0.078, ry: 0.064 },
          { rx: 0.072, ry: 0.058 },
          { rx: 0.056, ry: 0.046 },
        ],
        color,
      };
    case 'squirrelPuff':
      return {
        preset,
        length: 0.068,
        yOffset: -0.02,
        tiltDeg: 2,
        splitCleft: 0.78,
        segments: [
          { rx: 0.095, ry: 0.075 },
          { rx: 0.088, ry: 0.070 },
          { rx: 0.076, ry: 0.060 },
          { rx: 0.064, ry: 0.050 },
          { rx: 0.048, ry: 0.040 },
        ],
        color,
      };
    case 'catWhiskerPad':
      return {
        preset,
        length: 0.064,
        yOffset: -0.024,
        tiltDeg: 3,
        splitCleft: 0.72,
        segments: [
          { rx: 0.088, ry: 0.068 },
          { rx: 0.082, ry: 0.062 },
          { rx: 0.074, ry: 0.056 },
          { rx: 0.066, ry: 0.048 },
          { rx: 0.050, ry: 0.038 },
        ],
        color,
      };
    case 'foxTaper':
      return {
        preset,
        length: 0.145,
        yOffset: -0.024,
        tiltDeg: 7,
        splitCleft: 0,
        segments: [
          { rx: 0.094, ry: 0.082 },
          { rx: 0.074, ry: 0.064 },
          { rx: 0.054, ry: 0.048 },
          { rx: 0.038, ry: 0.035 },
          { rx: 0.024, ry: 0.023 },
        ],
        color,
      };
    case 'dogSnout':
      return {
        preset,
        length: 0.132,
        yOffset: -0.022,
        tiltDeg: 5,
        splitCleft: 0.12,
        segments: [
          { rx: 0.096, ry: 0.084 },
          { rx: 0.078, ry: 0.068 },
          { rx: 0.066, ry: 0.056 },
          { rx: 0.058, ry: 0.050 },
          { rx: 0.046, ry: 0.042 },
        ],
        color,
      };
    case 'horseMuzzle':
      // Smooth continuous bridge sweeping through a slender concave waist into a bulbous muzzle pad & chin cradle
      return {
        preset,
        length: 0.215,
        yOffset: 0.002,
        tiltDeg: 21,
        splitCleft: 0.02,
        chinSize: 1.18,
        segments: [
          { rx: 0.068, ry: 0.066 },
          { rx: 0.056, ry: 0.054 },
          { rx: 0.056, ry: 0.052 },
          { rx: 0.078, ry: 0.066 },
          { rx: 0.076, ry: 0.062 },
        ],
        color,
      };
    case 'bearBroad':
      return {
        preset,
        length: 0.105,
        yOffset: -0.025,
        tiltDeg: 5,
        splitCleft: 0.18,
        segments: [
          { rx: 0.108, ry: 0.094 },
          { rx: 0.094, ry: 0.082 },
          { rx: 0.082, ry: 0.072 },
          { rx: 0.072, ry: 0.062 },
          { rx: 0.058, ry: 0.052 },
        ],
        color,
      };
    case 'lizardSnout':
      return {
        preset,
        length: 0.135,
        yOffset: -0.018,
        tiltDeg: 4,
        splitCleft: 0,
        segments: [
          { rx: 0.118, ry: 0.076 },
          { rx: 0.106, ry: 0.064 },
          { rx: 0.092, ry: 0.054 },
          { rx: 0.076, ry: 0.044 },
          { rx: 0.054, ry: 0.032 },
        ],
        color,
      };
    case 'none':
    default:
      return {
        preset: 'none',
        length: 0,
        yOffset: -0.02,
        tiltDeg: 4,
        splitCleft: 0,
        segments: [
          { rx: 0.085, ry: 0.075 },
          { rx: 0.076, ry: 0.068 },
          { rx: 0.068, ry: 0.060 },
          { rx: 0.058, ry: 0.052 },
          { rx: 0.046, ry: 0.042 },
        ],
        color,
      };
  }
}

export function createDefaultHairSideConfig(
  overrides?: Partial<CharacterHairSideConfig>
): CharacterHairSideConfig {
  return {
    enabled: true,
    skinHug: 0.004,
    fullness: 1.0,
    flatness: 0.92,
    length: 0.65,
    spikiness: 0.12,
    puffiness: 0.1,
    puffScale: 1.0,
    offsetX: 0,
    offsetY: 0,
    offsetZ: 0,
    scale: 1.0,
    flare: 0.0,
    bangsDrop: 0.52,
    ...overrides,
  };
}

export function createHairPresetConfig(style: CharacterHairStyle): CharacterHairSculptConfig {
  const makeSym = (
    sideOverrides: Partial<CharacterHairSideConfig>,
    topOverrides?: Partial<Omit<CharacterHairSculptConfig, 'left' | 'right'>>
  ): CharacterHairSculptConfig => {
    const left = createDefaultHairSideConfig(sideOverrides);
    const right = createDefaultHairSideConfig(sideOverrides);
    return {
      layout: 'partedSides',
      partGap: 0.012,
      partShift: 0,
      mirrorSides: true,
      left,
      right,
      detailStyle: 'none',
      detailScale: 1.0,
      detailCurl: 0.8,
      detailOffsetY: 0,
      ...topOverrides,
    };
  };

  switch (style) {
    case 'none':
      return makeSym(
        { enabled: false },
        { partGap: 0.01, detailStyle: 'none' }
      );
    case 'buzzFade':
      return makeSym(
        {
          skinHug: 0.004,
          fullness: 1.48,
          flatness: 0.78,
          length: 0.34,
          spikiness: 0.05,
          puffiness: 0.56,
          puffScale: 0.92,
          flare: -0.22,
          bangsDrop: 0.28,
        },
        { partGap: 0.004, backLength: 0.62, backOffsetZ: 0.014, backWidth: 0.88 }
      );
    case 'shortCrop':
      return makeSym(
        {
          skinHug: 0.01,
          fullness: 1.72,
          flatness: 1.22,
          length: 0.54,
          spikiness: 0.14,
          puffiness: 0.45,
          puffScale: 1.15,
          flare: -0.14,
          bangsDrop: 0.68,
        },
        { partGap: 0.008, backLength: 0.96, backOffsetZ: 0.016, backWidth: 0.84 }
      );
    case 'sidePart':
      return makeSym(
        {
          skinHug: 0.011,
          fullness: 1.88,
          flatness: 1.35,
          length: 0.72,
          spikiness: 0.1,
          puffiness: 0.72,
          puffScale: 1.32,
          scale: 1.01,
          flare: 0.08,
          bangsDrop: 1.0,
        },
        {
          partGap: 0.012,
          partShift: -0.042,
          backLength: 1.26,
          backOffsetZ: 0.016,
          backWidth: 0.77,
        }
      );
    case 'sweptSidePart':
      return makeSym(
        {
          skinHug: 0.008,
          fullness: 1.74,
          flatness: 1.22,
          length: 0.56,
          spikiness: 0.04,
          puffiness: 0.0,
          puffScale: 1.0,
          scale: 1.0,
          flare: 0.0,
          bangsDrop: 0.0,
        },
        {
          partGap: 0.008,
          partShift: 0.056,
          backLength: 0.92,
          backOffsetZ: 0.012,
          backWidth: 0.84,
        }
      );
    case 'pompadour':
      return makeSym(
        {
          skinHug: 0.009,
          fullness: 1.68,
          flatness: 1.18,
          length: 0.58,
          spikiness: 0.08,
          puffiness: 0.36,
          puffScale: 1.1,
          flare: -0.16,
          bangsDrop: 0.12,
        },
        {
          partGap: 0.004,
          detailStyle: 'pompCrest',
          detailScale: 1.08,
          backLength: 1.04,
          backOffsetZ: 0.016,
          backWidth: 0.82,
        }
      );
    case 'messySpiky':
      return makeSym(
        {
          skinHug: 0.012,
          fullness: 1.66,
          flatness: 1.36,
          length: 0.66,
          spikiness: 0.82,
          puffiness: 0.35,
          puffScale: 1.14,
          flare: 0.45,
          bangsDrop: 0.64,
        },
        { layout: 'spikySides', partGap: 0.006, backLength: 1.08, backOffsetZ: 0.016, backWidth: 0.86 }
      );
    case 'undercut':
      return makeSym(
        {
          skinHug: 0.009,
          fullness: 1.64,
          flatness: 1.38,
          length: 0.58,
          spikiness: 0.44,
          puffiness: 0.32,
          puffScale: 1.1,
          flare: 0.18,
          bangsDrop: 0.54,
        },
        {
          layout: 'spikySides',
          partGap: 0.008,
          partShift: -0.022,
          backLength: 0.92,
          backOffsetZ: 0.016,
          backWidth: 0.78,
        }
      );
    case 'surferCurtains':
      return makeSym(
        {
          skinHug: 0.012,
          fullness: 1.76,
          flatness: 1.26,
          length: 1.02,
          spikiness: 0.12,
          puffiness: 0.48,
          puffScale: 1.22,
          flare: 0.22,
          bangsDrop: 0.82,
        },
        { partGap: 0.02, backLength: 1.32, backOffsetZ: 0.016, backWidth: 0.86 }
      );
    case 'longStraight':
      return makeSym(
        {
          skinHug: 0.011,
          fullness: 1.78,
          flatness: 1.26,
          length: 1.62,
          spikiness: 0.06,
          puffiness: 0.36,
          puffScale: 1.18,
          flare: -0.04,
          bangsDrop: 0.64,
        },
        { partGap: 0.012, backLength: 1.68, backOffsetZ: 0.016, backWidth: 0.94 }
      );
    case 'longEndCurls':
      return makeSym(
        {
          skinHug: 0.012,
          fullness: 1.82,
          flatness: 1.28,
          length: 1.52,
          spikiness: 0.02,
          puffiness: 0.46,
          puffScale: 1.18,
          flare: 0.14,
          bangsDrop: 0.66,
        },
        {
          partGap: 0.012,
          detailStyle: 'endCurls',
          detailScale: 1.1,
          detailCurl: 1.05,
          backLength: 1.6,
          backOffsetZ: 0.016,
          backWidth: 0.92,
        }
      );
    case 'bobCut':
      return makeSym(
        {
          skinHug: 0.011,
          fullness: 1.76,
          flatness: 1.24,
          length: 0.86,
          spikiness: 0.04,
          puffiness: 0.42,
          puffScale: 1.18,
          flare: -0.42,
          bangsDrop: 0.72,
        },
        { partGap: 0.012, backLength: 1.06, backOffsetZ: 0.016, backWidth: 0.88 }
      );
    case 'bobFlip':
      return makeSym(
        {
          skinHug: 0.012,
          fullness: 1.76,
          flatness: 1.26,
          length: 0.88,
          spikiness: 0.04,
          puffiness: 0.42,
          puffScale: 1.18,
          flare: 0.48,
          bangsDrop: 0.66,
        },
        {
          partGap: 0.014,
          detailStyle: 'bobFlip',
          detailScale: 1.05,
          detailCurl: 1.0,
          backLength: 1.08,
          backOffsetZ: 0.016,
          backWidth: 0.88,
        }
      );
    case 'wavyShoulder':
      return makeSym(
        {
          skinHug: 0.012,
          fullness: 1.82,
          flatness: 1.32,
          length: 1.28,
          spikiness: 0.04,
          puffiness: 0.56,
          puffScale: 1.2,
          flare: 0.24,
          bangsDrop: 0.64,
        },
        {
          partGap: 0.014,
          detailStyle: 'endCurls',
          detailScale: 0.84,
          detailCurl: 0.68,
          backLength: 1.44,
          backOffsetZ: 0.016,
          backWidth: 0.92,
        }
      );
    case 'twinPigtails':
      return makeSym(
        {
          skinHug: 0.004,
          fullness: 1.58,
          flatness: 1.16,
          length: 0.68,
          spikiness: 0.08,
          puffiness: 0.42,
          puffScale: 1.12,
          flare: -0.12,
          bangsDrop: 0.74,
        },
        {
          partGap: 0.016,
          detailStyle: 'pigtails',
          detailScale: 1.08,
          detailCurl: 0.78,
          backLength: 0.98,
          backOffsetZ: 0.015,
          backWidth: 0.84,
        }
      );
    case 'highBun':
      return makeSym(
        {
          skinHug: -0.002,
          fullness: 1.54,
          flatness: 1.08,
          length: 0.58,
          spikiness: 0.04,
          puffiness: 0.34,
          puffScale: 1.06,
          flare: -0.32,
          bangsDrop: 0.52,
        },
        {
          partGap: 0.006,
          detailStyle: 'highBun',
          detailScale: 1.1,
          backLength: 0.92,
          backOffsetZ: 0.015,
          backWidth: 0.84,
        }
      );
    case 'braidedCrown':
      return makeSym(
        {
          skinHug: 0.004,
          fullness: 1.64,
          flatness: 1.18,
          length: 0.76,
          spikiness: 0.04,
          puffiness: 0.44,
          puffScale: 1.12,
          flare: -0.14,
          bangsDrop: 0.56,
        },
        {
          partGap: 0.012,
          detailStyle: 'braidPlait',
          detailScale: 1.04,
          backLength: 1.08,
          backOffsetZ: 0.016,
          backWidth: 0.88,
        }
      );
    case 'ponytail':
      return makeSym(
        {
          skinHug: -0.002,
          fullness: 1.58,
          flatness: 1.12,
          length: 0.64,
          spikiness: 0.06,
          puffiness: 0.36,
          puffScale: 1.08,
          flare: -0.28,
          bangsDrop: 0.58,
        },
        {
          partGap: 0.008,
          detailStyle: 'ponytail',
          detailScale: 1.08,
          detailCurl: 0.62,
          backLength: 1.04,
          backOffsetZ: 0.015,
          backWidth: 0.84,
        }
      );
    case 'curlyAfro':
      return makeSym(
        {
          skinHug: 0.018,
          fullness: 1.72,
          flatness: 1.32,
          length: 0.98,
          spikiness: 0.0,
          puffiness: 1.0,
          puffScale: 1.18,
          flare: 0.2,
          bangsDrop: 0.36,
        },
        {
          layout: 'afroSides',
          partGap: 0.004,
          backLength: 1.18,
          backOffsetZ: 0.016,
          backWidth: 1.02,
        }
      );
    case 'spikyTufts':
      return makeSym(
        {
          skinHug: 0.006,
          fullness: 1.62,
          flatness: 1.4,
          length: 0.54,
          spikiness: 0.92,
          puffiness: 0.22,
          puffScale: 1.08,
          flare: 0.52,
          bangsDrop: 0.52,
        },
        {
          layout: 'spikySides',
          partGap: 0.004,
          backLength: 0.98,
          backOffsetZ: 0.015,
          backWidth: 0.86,
        }
      );
    case 'mohawk':
      return makeSym(
        {
          skinHug: -0.005,
          fullness: 1.25,
          flatness: 1.38,
          length: 0.58,
          spikiness: 0.9,
          puffiness: 0.08,
          flare: 0.15,
          bangsDrop: 0.25,
        },
        { layout: 'crest', partGap: 0.0, backLength: 0.88, backOffsetZ: 0.01 }
      );
    case 'curlSwirl':
      return makeSym(
        {
          skinHug: 0.002,
          fullness: 1.22,
          flatness: 1.15,
          length: 0.48,
          spikiness: 0.05,
          puffiness: 0.35,
          flare: 0.2,
          bangsDrop: 0.4,
        },
        { layout: 'crest', partGap: 0.0 }
      );
    case 'mushroomCap':
      return makeSym(
        {
          skinHug: 0.032,
          fullness: 1.65,
          flatness: 0.86,
          length: 0.74,
          spikiness: 0.0,
          puffiness: 0.38,
          puffScale: 1.18,
          flare: 0.65,
          bangsDrop: 0.82,
        },
        { partGap: 0.002, backLength: 0.92, backOffsetZ: 0.012, backWidth: 0.95 }
      );
    case 'horseMane':
      return makeSym(
        {
          skinHug: 0.004,
          fullness: 1.0,
          flatness: 1.1,
          length: 0.95,
          spikiness: 0.35,
          puffiness: 0.05,
          flare: 0.2,
          bangsDrop: 0.45,
        },
        { layout: 'mane', partGap: 0.0 }
      );
    case 'lionMane':
      return makeSym(
        {
          skinHug: 0.022,
          fullness: 1.24,
          flatness: 1.15,
          length: 0.92,
          spikiness: 0.25,
          puffiness: 0.95,
          puffScale: 1.18,
          flare: 0.45,
          bangsDrop: 0.35,
        },
        { layout: 'mane', partGap: 0.0 }
      );
    case 'featherTuft':
      return makeSym(
        {
          skinHug: -0.002,
          fullness: 0.8,
          flatness: 1.25,
          length: 0.42,
          spikiness: 0.72,
          puffiness: 0.0,
          flare: 0.1,
          bangsDrop: 0.2,
        },
        { layout: 'crest', partGap: 0.0 }
      );
    case 'fluffyBangs':
    default:
      return makeSym(
        {
          skinHug: 0.006,
          fullness: 1.05,
          flatness: 0.88,
          length: 0.56,
          spikiness: 0.05,
          puffiness: 0.88,
          puffScale: 0.92,
          flare: 0.15,
          bangsDrop: 0.76,
        },
        { partGap: 0.01 }
      );
  }
}

export function createDefaultHeadCrown(head: CharacterLimbProfile): CharacterHeadSegmentProfile {
  return {
    startRadius: Number(Math.max(0.02, head.endRadius * 0.78).toFixed(3)),
    midRadius: Number(Math.max(0.02, head.endRadius * 0.68).toFixed(3)),
    endRadius: Number(Math.max(0.018, head.endRadius * 0.44).toFixed(3)),
    curvature: 0.15,
    length: Number(Math.max(0.04, head.endRadius * 0.44).toFixed(3)),
    squashX: Number((head.squashX ?? 1.0).toFixed(2)),
    squashZ: Number((head.squashZ ?? 1.02).toFixed(2)),
    color: head.color,
    offsetY: 0,
    offsetZ: 0,
    blendScale: 0.72,
  };
}

export function createDefaultHeadJaw(head: CharacterLimbProfile): CharacterHeadSegmentProfile {
  return {
    startRadius: Number(Math.max(0.02, head.startRadius * 0.74).toFixed(3)),
    midRadius: Number(Math.max(0.02, head.startRadius * 0.65).toFixed(3)),
    endRadius: Number(Math.max(0.016, head.startRadius * 0.48).toFixed(3)),
    curvature: 0.1,
    length: 0.06,
    squashX: Number(((head.squashX ?? 1.0) * 0.94).toFixed(2)),
    squashZ: Number(((head.squashZ ?? 1.0) * 0.96).toFixed(2)),
    color: head.color,
    offsetY: 0.018,
    offsetZ: 0.022,
    blendScale: 0.48,
  };
}

export function createDefaultSurfaceCoat(): CharacterSurfaceCoatConfig {
  return {
    mode: 'none',
    intensity: 0.78,
    density: 1.0,
    scaleSize: 1.0,
    clumpiness: 0.45,
    tipColor: '#FDE68A',
    furLength: 1.0,
    furThickness: 1.0,
    furBaseWidth: 0.52,
    furSpread: 0.88,
    furSoftness: 0.36,
    baseColor: '#854D27',
    useCustomBaseColor: false,
    tipBlend: 0.62,
    textureContrast: 1.0,
    faceLengthScale: 0.46,
    faceThicknessScale: 0.62,
    faceDensityScale: 1.45,
    torsoLengthScale: 1.05,
    torsoDensityScale: 1.25,
    limbLengthScale: 0.92,
    limbDensityScale: 1.2,
    tailLengthScale: 1.25,
    tailDensityScale: 1.25,
    muzzleFurEnabled: true,
    muzzleFurLength: 0.30,
    muzzleFurThickness: 0.52,
    muzzleFurDensity: 1.4,
    muzzleFurColor: '#FFF7ED',
    useMuzzleFurColor: false,
    bellyFurEnabled: true,
    bellyFurLength: 1.0,
    bellyFurDensity: 1.25,
    bellyFurOffset: 0.0065,
    bellyFurTrimOverlap: true,
    earFurLengthScale: 0.26,
    earFurThicknessScale: 0.46,
    earFurDensityScale: 1.15,
    innerEarFurEnabled: false,
    furDensityStrokes: [],
  };
}

export function createFurArchetypePreset(
  archetype: CharacterFurArchetypeId,
  currentTipColor = '#FDE68A'
): CharacterSurfaceCoatConfig {
  const base = createDefaultSurfaceCoat();
  switch (archetype) {
    case 'velvetBunny':
      return {
        ...base,
        mode: 'furFine',
        intensity: 0.72,
        density: 1.45,
        scaleSize: 0.85,
        furLength: 0.68,
        furThickness: 0.62,
        furBaseWidth: 0.42,
        furSoftness: 0.24,
        clumpiness: 0.18,
        tipColor: '#FFFFFF',
        tipBlend: 0.52,
        textureContrast: 0.85,
        faceLengthScale: 0.40,
        faceThicknessScale: 0.54,
        faceDensityScale: 1.35,
        torsoLengthScale: 0.95,
        limbLengthScale: 0.82,
        tailLengthScale: 1.35,
        muzzleFurEnabled: true,
        muzzleFurLength: 0.24,
        muzzleFurThickness: 0.45,
        muzzleFurDensity: 1.4,
        earFurLengthScale: 0.24,
        earFurThicknessScale: 0.42,
        earFurDensityScale: 1.0,
      };
    case 'fineSquirrel':
      return {
        ...base,
        mode: 'furFine',
        intensity: 0.76,
        density: 1.35,
        scaleSize: 0.92,
        furLength: 0.78,
        furThickness: 0.72,
        furBaseWidth: 0.46,
        furSoftness: 0.28,
        clumpiness: 0.28,
        tipColor: '#FDE6C4',
        tipBlend: 0.58,
        textureContrast: 0.95,
        faceLengthScale: 0.42,
        faceThicknessScale: 0.58,
        faceDensityScale: 1.3,
        torsoLengthScale: 1.0,
        limbLengthScale: 0.86,
        tailLengthScale: 1.55,
        muzzleFurEnabled: true,
        muzzleFurLength: 0.26,
        muzzleFurThickness: 0.50,
        muzzleFurDensity: 1.3,
        earFurLengthScale: 0.28,
        earFurThicknessScale: 0.48,
        earFurDensityScale: 1.1,
      };
    case 'fluffyFox':
      return {
        ...base,
        mode: 'furLong',
        intensity: 0.84,
        density: 1.25,
        scaleSize: 1.05,
        furLength: 1.12,
        furThickness: 0.96,
        furBaseWidth: 0.54,
        furSoftness: 0.42,
        clumpiness: 0.48,
        tipColor: '#FFF3E6',
        tipBlend: 0.65,
        textureContrast: 1.05,
        faceLengthScale: 0.46,
        faceThicknessScale: 0.64,
        faceDensityScale: 1.3,
        torsoLengthScale: 1.15,
        limbLengthScale: 0.94,
        tailLengthScale: 1.6,
        muzzleFurEnabled: true,
        muzzleFurLength: 0.30,
        muzzleFurThickness: 0.54,
        muzzleFurDensity: 1.2,
        earFurLengthScale: 0.30,
        earFurThicknessScale: 0.50,
        earFurDensityScale: 1.05,
      };
    case 'shaggyBear':
      return {
        ...base,
        mode: 'furThickBear',
        intensity: 0.9,
        density: 1.52,
        scaleSize: 1.08,
        furLength: 1.08,
        furThickness: 0.98,
        furBaseWidth: 0.48,
        furSpread: 0.96,
        furSoftness: 0.46,
        clumpiness: 0.52,
        tipColor: '#D6A87C',
        tipBlend: 0.56,
        textureContrast: 1.15,
        faceLengthScale: 0.40,
        faceThicknessScale: 0.56,
        faceDensityScale: 1.65,
        torsoLengthScale: 1.18,
        torsoDensityScale: 1.38,
        limbLengthScale: 0.88,
        limbDensityScale: 1.48,
        tailLengthScale: 1.1,
        tailDensityScale: 1.3,
        muzzleFurEnabled: true,
        muzzleFurLength: 0.26,
        muzzleFurThickness: 0.48,
        muzzleFurDensity: 1.5,
        bellyFurDensity: 1.32,
        earFurLengthScale: 0.22,
        earFurThicknessScale: 0.42,
        earFurDensityScale: 1.2,
        innerEarFurEnabled: false,
      };
    case 'sleekCat':
      return {
        ...base,
        mode: 'furShort',
        intensity: 0.68,
        density: 1.32,
        scaleSize: 0.88,
        furLength: 0.72,
        furThickness: 0.74,
        furBaseWidth: 0.44,
        furSoftness: 0.20,
        clumpiness: 0.22,
        tipColor: currentTipColor,
        tipBlend: 0.48,
        textureContrast: 0.9,
        faceLengthScale: 0.40,
        faceThicknessScale: 0.55,
        faceDensityScale: 1.3,
        torsoLengthScale: 0.92,
        limbLengthScale: 0.85,
        tailLengthScale: 1.1,
        muzzleFurEnabled: true,
        muzzleFurLength: 0.24,
        muzzleFurThickness: 0.46,
        muzzleFurDensity: 1.25,
        earFurLengthScale: 0.24,
        earFurThicknessScale: 0.45,
        earFurDensityScale: 1.0,
      };
    case 'avianBluebird':
      return {
        ...base,
        mode: 'feathersAvian',
        intensity: 0.9,
        density: 1.42,
        scaleSize: 1.15,
        furLength: 0.92,
        furThickness: 1.35,
        furBaseWidth: 0.85,
        furSoftness: 0.16,
        clumpiness: 0.35,
        tipColor: currentTipColor || '#93C5FD',
        tipBlend: 0.58,
        textureContrast: 1.15,
        faceLengthScale: 0.44,
        faceThicknessScale: 0.68,
        faceDensityScale: 1.2,
        torsoLengthScale: 1.05,
        limbLengthScale: 1.18,
        tailLengthScale: 1.35,
        muzzleFurEnabled: false,
        bellyFurEnabled: true,
        bellyFurLength: 0.9,
        earFurLengthScale: 0.25,
        earFurThicknessScale: 0.48,
        earFurDensityScale: 0.9,
        innerEarFurEnabled: false,
      };
    case 'plushDowny':
      return {
        ...base,
        mode: 'feathersPlush',
        intensity: 0.88,
        density: 1.45,
        scaleSize: 1.05,
        furLength: 0.86,
        furThickness: 1.25,
        furBaseWidth: 0.78,
        furSoftness: 0.32,
        clumpiness: 0.42,
        tipColor: currentTipColor || '#FEF3C7',
        tipBlend: 0.52,
        textureContrast: 1.0,
        faceLengthScale: 0.46,
        faceThicknessScale: 0.72,
        faceDensityScale: 1.2,
        torsoLengthScale: 1.1,
        limbLengthScale: 1.08,
        tailLengthScale: 1.25,
        muzzleFurEnabled: false,
        bellyFurEnabled: true,
        bellyFurLength: 1.0,
        earFurLengthScale: 0.25,
        earFurThicknessScale: 0.48,
        earFurDensityScale: 0.9,
        innerEarFurEnabled: false,
      };
    case 'woollyMammoth':
    default:
      return {
        ...base,
        mode: 'furClumped',
        intensity: 0.96,
        density: 1.38,
        scaleSize: 1.30,
        furLength: 1.48,
        furThickness: 1.36,
        furBaseWidth: 0.62,
        furSoftness: 0.62,
        clumpiness: 0.78,
        tipColor: currentTipColor,
        tipBlend: 0.68,
        textureContrast: 1.3,
        faceLengthScale: 0.54,
        faceThicknessScale: 0.76,
        faceDensityScale: 1.3,
        torsoLengthScale: 1.35,
        limbLengthScale: 1.18,
        tailLengthScale: 1.3,
        muzzleFurEnabled: true,
        muzzleFurLength: 0.40,
        muzzleFurThickness: 0.68,
        muzzleFurDensity: 1.2,
        earFurLengthScale: 0.34,
        earFurThicknessScale: 0.58,
        earFurDensityScale: 1.1,
      };
  }
}

export function createDefaultSpikesConfig(): CharacterSpikesConfig {
  return {
    enabled: false,
    style: 'porcupineQuills',
    zone: 'spine',
    density: 0.85,
    length: 0.16,
    thickness: 1.0,
    sweepDeg: 32,
    color: '#292524',
    tipColor: '#FEF3C7',
  };
}

export function createDefaultAddonConfig(): CharacterAddonConfig {
  return {
    eyewear: 'none',
    eyewearColor: '#1E293B',
    eyewearLensColor: '#38BDF8',
    eyewearOffsetY: 0,
    eyewearOffsetZ: 0,
    eyewearScale: 1.0,
    headGear: 'none',
    headGearColor: '#EF4444',
    headGearAccentColor: '#FBBF24',
    headGearOffsetY: 0,
    headGearRotX: 0,
    headGearScale: 1.0,
    bodyGear: 'none',
    bodyGearColor: '#8B5E3C',
    bodyGearAccentColor: '#F59E0B',
    bodyGearScale: 1.0,
  };
}

export function createDefaultMouthTongueConfig(): CharacterMouthTongueConfig {
  return {
    enabled: true,
    style: 'rounded',
    width: 0.76,
    length: 0.92,
    thickness: 0.95,
    tipCurlDeg: 8,
    centerGroove: 0.38,
    tipRoundness: 1.0,
    offsetX: 0,
    offsetY: 0,
    offsetZ: 0,
    pitchDeg: -4,
    yawDeg: 0,
    color: '#E86F8E',
    backColor: '#9E2E4D',
  };
}

export function createDefaultMouthTeethConfig(): CharacterMouthTeethConfig {
  return {
    enabled: true,
    style: 'roundedTeeth',
    archMode: 'both',
    toothCount: 6,
    widthScale: 0.92,
    heightScale: 1.0,
    thickness: 1.0,
    pointiness: 0.14,
    tipFlatness: 0,
    rootWidthScale: 1.0,
    tipWidthScale: 1.0,
    gapSpacing: 0.14,
    curveMatch: 0.9,
    verticalCurve: 1.0,
    jawGap: 0,
    offsetX: 0,
    offsetY: 0,
    offsetZ: 0,
    pitchDeg: 0,
    color: '#F7F5EE',
    gumTintColor: '#E5BEB8',
  };
}

export function createDefaultMouthRecessConfig(): CharacterMouthRecessConfig {
  return {
    enabled: false,
    shape: 'smilingSemiCircle',
    width: 0.048,
    height: 0.036,
    depth: 0.044,
    smileCurve: 0.006,
    roundness: 2.0,
    cornerSharpness: 0.88,
    lipBevel: 0.0045,
    lipPuff: 0.0014,
    edgeSharpness: 0.9,
    offsetY: 0,
    offsetX: 0,
    offsetZ: 0,
    tiltDeg: 0,
    lipColor: '#C26A6A',
    lipTint: 0.32,
    cavityColor: '#19070D',
    tongue: createDefaultMouthTongueConfig(),
    teeth: createDefaultMouthTeethConfig(),
  };
}

export function resolveCharacterExtras(doc: CharacterMakerDoc): ResolvedCharacterExtras {
  let muzzle: CharacterMuzzleConfig;
  if (doc.muzzle && doc.muzzle.segments?.length === 5) {
    muzzle = {
      ...doc.muzzle,
      chinSize:
        doc.muzzle.chinSize ??
        (doc.muzzle.preset === 'horseMuzzle' || (doc.presetId === 'storyHorse' && doc.muzzle.preset === 'custom')
          ? 1.14
          : 1.0),
      color: doc.snoutColor || doc.muzzle.color || doc.head.color,
    };
  } else if (doc.snoutLength > 0.015) {
    muzzle = {
      preset: 'custom',
      length: doc.snoutLength,
      yOffset: -0.02,
      tiltDeg: 5,
      splitCleft: 0,
      segments: [
        { rx: doc.snoutWidth * 1.12, ry: doc.snoutWidth * 0.92 },
        { rx: doc.snoutWidth * 1.0, ry: doc.snoutWidth * 0.84 },
        { rx: doc.snoutWidth * 0.88, ry: doc.snoutWidth * 0.76 },
        { rx: doc.snoutWidth * 0.74, ry: doc.snoutWidth * 0.64 },
        { rx: doc.snoutWidth * 0.62, ry: doc.snoutWidth * 0.54 },
      ],
      color: doc.snoutColor || doc.head.color,
    };
  } else {
    muzzle = createMuzzlePreset('none', doc.snoutColor || doc.head.color);
  }

  const beakStyle: CharacterBeakStyle =
    doc.beakStyle ?? (doc.mouthStyle === 'beak' ? 'songbird' : 'none');
  const beakDefaults = getBeakPresetDefaults(beakStyle === 'none' ? 'songbird' : beakStyle);
  const earShapeDefaults = getEarPresetShapeDefaults(doc.earStyle);

  return {
    muzzle,
    shoulderHeightOffset: doc.shoulderHeightOffset ?? 0,
    headHeightOffset: doc.headHeightOffset ?? 0,
    earBaseScale: doc.earBaseScale ?? earShapeDefaults.earBaseScale,
    earTipScale: doc.earTipScale ?? earShapeDefaults.earTipScale,
    earLengthScale: doc.earLengthScale ?? earShapeDefaults.earLengthScale,
    earPointiness: doc.earPointiness ?? earShapeDefaults.earPointiness,
    earOffsetX: doc.earOffsetX ?? 0,
    earOffsetY: doc.earOffsetY ?? 0,
    earOffsetZ: doc.earOffsetZ ?? 0,
    handGrip: Math.max(0, Math.min(1, doc.handGrip ?? 0.18)),
    handLength: Math.max(0.55, Math.min(1.65, doc.handLength ?? 1.0)),
    palmThickness: Math.max(0.5, Math.min(1.75, doc.palmThickness ?? 1.0)),
    palmBaseThickness: Math.max(0.55, Math.min(1.65, doc.palmBaseThickness ?? 1.0)),
    palmRoundness: Math.max(0, Math.min(1, doc.palmRoundness ?? 0.45)),
    fingerLength: Math.max(0.55, Math.min(1.65, doc.fingerLength ?? 1.0)),
    fingerThickness: Math.max(0.5, Math.min(2.6, doc.fingerThickness ?? 1.0)),
    fingertipPuff: Math.max(0, Math.min(2.0, doc.fingertipPuff ?? 0.0)),
    fingerDepth: Math.max(0, Math.min(1, doc.fingerDepth ?? 0.45)),
    fingerRootSink: Math.max(0, Math.min(1, doc.fingerRootSink ?? 0.78)),
    thumbLength: Math.max(0.55, Math.min(1.65, doc.thumbLength ?? 1.0)),
    thumbBaseThickness: Math.max(0.55, Math.min(1.65, doc.thumbBaseThickness ?? 1.0)),
    thumbDepth: Math.max(0, Math.min(1, doc.thumbDepth ?? 0.42)),
    thumbRootSink: Math.max(0, Math.min(1, doc.thumbRootSink ?? 0.78)),
    ballSize: Math.max(0.45, Math.min(1.75, doc.ballSize ?? 1.0)),
    ballDepth: Math.max(0, Math.min(1, doc.ballDepth ?? 0.36)),
    beakStyle,
    beakLength: doc.beakLength ?? beakDefaults.beakLength,
    beakWidth: doc.beakWidth ?? beakDefaults.beakWidth,
    beakHeight: doc.beakHeight ?? beakDefaults.beakHeight,
    beakPosY: doc.beakPosY ?? beakDefaults.beakPosY,
    beakPitchDeg: doc.beakPitchDeg ?? beakDefaults.beakPitchDeg,
    beakRootThickness: doc.beakRootThickness ?? beakDefaults.beakRootThickness,
    beakMidThickness: doc.beakMidThickness ?? beakDefaults.beakMidThickness,
    beakTipThickness: doc.beakTipThickness ?? beakDefaults.beakTipThickness,
    beakHook: doc.beakHook ?? beakDefaults.beakHook,
    beakJoinFlatness: doc.beakJoinFlatness ?? beakDefaults.beakJoinFlatness,
    beakOpen: doc.beakOpen ?? beakDefaults.beakOpen,
    beakOpenAtBase: doc.beakOpenAtBase ?? beakDefaults.beakOpenAtBase,
    beakColor: doc.beakColor ?? beakDefaults.beakColor,
    beakLowerColor: doc.beakLowerColor ?? beakDefaults.beakLowerColor,
    noseStyle: doc.noseStyle ?? 'none',
    noseSize: doc.noseSize ?? 0.024,
    noseScaleX: doc.noseScaleX ?? 1.1,
    noseScaleY: doc.noseScaleY ?? 0.88,
    noseScaleZ: doc.noseScaleZ ?? 0.82,
    noseOffsetX: doc.noseOffsetX ?? 0.0,
    noseOffsetY: doc.noseOffsetY ?? 0.0,
    noseOffsetZ: doc.noseOffsetZ ?? 0.0,
    noseColor: doc.noseColor ?? '#1E1B18',
    nostrilsEnabled: doc.nostrilsEnabled ?? false,
    nostrilStyle: doc.nostrilStyle ?? 'teardrop',
    nostrilSideAngleDeg: doc.nostrilSideAngleDeg ?? 34,
    nostrilHeightOffset: doc.nostrilHeightOffset ?? 0.014,
    nostrilForwardOffset: doc.nostrilForwardOffset ?? 0.0,
    nostrilSurfaceOffset: doc.nostrilSurfaceOffset ?? 0.0,
    nostrilSize: doc.nostrilSize ?? 1.0,
    nostrilDepth: doc.nostrilDepth ?? 0.55,
    nostrilEdgeSoftness: doc.nostrilEdgeSoftness ?? 0.65,
    nostrilRimPuff: doc.nostrilRimPuff ?? 0.65,
    nostrilRimWidth: doc.nostrilRimWidth ?? 1.0,
    nostrilRimThickness: doc.nostrilRimThickness ?? 1.0,
    nostrilScaleX: doc.nostrilScaleX ?? 1.0,
    nostrilScaleY: doc.nostrilScaleY ?? 1.0,
    nostrilColor: doc.nostrilColor ?? '#1B1112',
    mouthStyle: doc.mouthStyle,
    mouthWidthScale: doc.mouthWidthScale ?? 1.0,
    mouthOpenAmount: doc.mouthOpenAmount ?? 0.85,
    mouthOffsetY: doc.mouthOffsetY ?? 0.0,
    mouthOffsetZ: doc.mouthOffsetZ ?? 0.0,
    mouthTiltDeg: doc.mouthTiltDeg ?? 0.0,
    mouthRecessEnabled: doc.mouthRecessEnabled ?? false,
    mouthRecess: {
      ...createDefaultMouthRecessConfig(),
      ...(doc.mouthRecess ?? {}),
      tongue: {
        ...createDefaultMouthTongueConfig(),
        ...(doc.mouthRecess?.tongue ?? {}),
      },
      teeth: {
        ...createDefaultMouthTeethConfig(),
        ...(doc.mouthRecess?.teeth ?? {}),
        upper: doc.mouthRecess?.teeth?.upper ? { ...doc.mouthRecess.teeth.upper } : undefined,
        lower: doc.mouthRecess?.teeth?.lower ? { ...doc.mouthRecess.teeth.lower } : undefined,
      },
    },
    mouthTongueEnabled: doc.mouthTongueEnabled ?? true,
    mouthTongueColor: doc.mouthTongueColor ?? '#F472B6',
    mouthTeethStyle: doc.mouthTeethStyle ?? 'none',
    buckTeethSize: doc.buckTeethSize ?? 1.0,
    buckTeethTopWidth: doc.buckTeethTopWidth ?? 0.88,
    buckTeethBottomWidth: doc.buckTeethBottomWidth ?? 1.05,
    wingFold: doc.wingFold ?? 0.15,
    wingTipColor: doc.wingTipColor ?? doc.extremityTipColor,
    hairAccentColor: doc.hairAccentColor ?? '#F43F5E',
    hairOffsetX: doc.hairOffsetX ?? 0,
    hairOffsetY: doc.hairOffsetY ?? 0,
    hairOffsetZ: doc.hairOffsetZ ?? 0,
    hairRotX: doc.hairRotX ?? 0,
    hairRotY: doc.hairRotY ?? 0,
    hairRotZ: doc.hairRotZ ?? 0,
    hairScale: doc.hairScale ?? 1.0,
    hairConfig: (() => {
      const baseCfg = createHairPresetConfig(doc.hairStyle);
      const userCfg = doc.hairConfig;
      if (!userCfg) return baseCfg;
      const left = { ...baseCfg.left, ...(userCfg.left ?? {}) };
      const right = userCfg.mirrorSides
        ? { ...left }
        : { ...baseCfg.right, ...(userCfg.right ?? {}) };
      return {
        ...baseCfg,
        ...userCfg,
        left,
        right,
      };
    })(),
    surfaceCoat: { ...createDefaultSurfaceCoat(), ...(doc.surfaceCoat ?? {}) },
    spikes: { ...createDefaultSpikesConfig(), ...(doc.spikes ?? {}) },
    addons: { ...createDefaultAddonConfig(), ...(doc.addons ?? {}) },
    headCrown: { ...createDefaultHeadCrown(doc.head), ...(doc.headCrown ?? {}) },
    headJaw: { ...createDefaultHeadJaw(doc.head), ...(doc.headJaw ?? {}) },
    cheekPuff: doc.cheekPuff ?? 0,
    cheekPosY: doc.cheekPosY ?? 0,
    cheekPosX: doc.cheekPosX ?? 0,
    cheekPosZ: doc.cheekPosZ ?? 0,
    faceEyeSocketDepth: Math.max(0, Math.min(1.5, doc.faceEyeSocketDepth ?? 0)),
    faceCheekRecessDepth: Math.max(0, Math.min(1.5, doc.faceCheekRecessDepth ?? 0)),
    faceCheekFullness: Math.max(0, Math.min(1.5, doc.faceCheekFullness ?? 0)),
    faceMouthDimension: Math.max(0, Math.min(1.5, doc.faceMouthDimension ?? 0)),
    faceBrowSoftness: Math.max(0, Math.min(1.5, doc.faceBrowSoftness ?? 0)),
    faceLowerWidth: Math.max(-0.5, Math.min(1.2, doc.faceLowerWidth ?? 0)),
    faceLowerSquareness: Math.max(0, Math.min(1.4, doc.faceLowerSquareness ?? 0)),
    faceChinFlatten: Math.max(-0.4, Math.min(1.3, doc.faceChinFlatten ?? 0)),
    shoulderDrape: Math.max(0, Math.min(1, doc.shoulderDrape ?? 0)),
    bellyForwardCurve: Math.max(0, Math.min(1, doc.bellyForwardCurve ?? 0)),
    meshSmoothness: Math.max(0, Math.min(1, doc.meshSmoothness ?? 0.62)),
    humanoidStyle:
      doc.humanoidStyle ?? (doc.presetId === 'stylizedHumanoid' ? 'stylized' : 'realistic'),
    browRidgeEnabled: doc.browRidgeEnabled ?? false,
    browRidgeSize: doc.browRidgeSize ?? 1.0,
    browRidgeDepth: doc.browRidgeDepth ?? 1.0,
    browRidgePosY: doc.browRidgePosY ?? 0.0,
    browRidgeThickness: doc.browRidgeThickness ?? 1.0,
    browRidgeEdgeThickness: doc.browRidgeEdgeThickness ?? 1.0,
    browRidgeWidth: doc.browRidgeWidth ?? 1.0,
    browRidgeSpan: doc.browRidgeSpan ?? 1.0,
    browRidgeBackTaper: doc.browRidgeBackTaper ?? 1.0,
    browRidgeTipTaper: doc.browRidgeTipTaper ?? 1.0,
    browRidgeSharpness: doc.browRidgeSharpness ?? 0.65,
    browRidgeTiltDeg: doc.browRidgeTiltDeg ?? 0,
    browRidgeApplyAllEyes: doc.browRidgeApplyAllEyes ?? true,
    browRidgeColor: doc.browRidgeColor || doc.head.color,
    eyeSideConfig: (() => {
      const baseSide: CharacterEyeSideConfig = {
        enabled: true,
        flatness: doc.eyeFlatness,
        size: doc.eyeSize,
        aspectX: doc.eyeAspectX,
        aspectY: doc.eyeAspectY,
        spacing: doc.eyeSpacing,
        height: doc.eyeHeight,
        depthOffset: doc.eyeDepthOffset ?? 0,
        pupilStyle: doc.pupilStyle,
        pupilSize: doc.pupilSize,
        pupilOffsetX: doc.pupilOffsetX ?? 0,
        pupilOffsetY: doc.pupilOffsetY ?? 0,
        irisColor: doc.irisColor,
        scleraColor: doc.scleraColor,
        eyelidEnabled: doc.eyelidEnabled,
        eyelidRestHeight: doc.eyelidRestHeight,
        eyelidTiltDeg: doc.eyelidTiltDeg ?? 0,
        eyelidLowerEnabled: doc.eyelidLowerEnabled,
        eyelidColor: doc.eyelidColor,
      };
      const u = doc.eyeSideConfig;
      if (!u) {
        return { mirrorSides: true, left: { ...baseSide }, right: { ...baseSide } };
      }
      const left = { ...baseSide, ...(u.left ?? {}) };
      const right = u.mirrorSides ? { ...left } : { ...baseSide, ...(u.right ?? {}) };
      return { mirrorSides: u.mirrorSides, left, right };
    })(),
    browRidgeSideConfig: (() => {
      const baseSide: CharacterBrowRidgeSideConfig = {
        enabled: true,
        size: doc.browRidgeSize ?? 1.0,
        depth: doc.browRidgeDepth ?? 1.0,
        posY: doc.browRidgePosY ?? 0.0,
        thickness: doc.browRidgeThickness ?? 1.0,
        edgeThickness: doc.browRidgeEdgeThickness ?? 1.0,
        width: doc.browRidgeWidth ?? 1.0,
        span: doc.browRidgeSpan ?? 1.0,
        backTaper: doc.browRidgeBackTaper ?? 1.0,
        tipTaper: doc.browRidgeTipTaper ?? 1.0,
        sharpness: doc.browRidgeSharpness ?? 0.65,
        tiltDeg: doc.browRidgeTiltDeg ?? 0,
        color: doc.browRidgeColor || doc.head.color,
      };
      const u = doc.browRidgeSideConfig;
      if (!u) {
        return { mirrorSides: true, left: { ...baseSide }, right: { ...baseSide } };
      }
      const left = { ...baseSide, ...(u.left ?? {}) };
      const right = u.mirrorSides ? { ...left } : { ...baseSide, ...(u.right ?? {}) };
      return { mirrorSides: u.mirrorSides, left, right };
    })(),
    eyebrowSideConfig: (() => {
      const baseSide: CharacterEyebrowSideConfig = {
        enabled: true,
        expression: doc.eyebrowExpression,
        spacing: doc.eyebrowSpacing ?? doc.eyeSpacing,
        height: doc.eyebrowHeight,
        tiltDeg: doc.eyebrowTiltDeg,
        arch: doc.eyebrowArch,
        thickness: doc.eyebrowThickness,
        width: doc.eyebrowWidth,
        color: doc.eyebrowColor,
      };
      const u = doc.eyebrowSideConfig;
      if (!u) {
        return { mirrorSides: true, left: { ...baseSide }, right: { ...baseSide } };
      }
      const left = { ...baseSide, ...(u.left ?? {}) };
      const right = u.mirrorSides ? { ...left } : { ...baseSide, ...(u.right ?? {}) };
      return { mirrorSides: u.mirrorSides, left, right };
    })(),
    mouthSideConfig: (() => {
      const baseSide: CharacterMouthSideConfig = {
        enabled: true,
        size: doc.mouthSize,
        widthScale: doc.mouthWidthScale ?? 1.0,
        openAmount: doc.mouthOpenAmount ?? 0.85,
        offsetY: doc.mouthOffsetY ?? 0.0,
        offsetZ: doc.mouthOffsetZ ?? 0.0,
        tiltDeg: doc.mouthTiltDeg ?? 0.0,
        color: doc.mouthColor,
      };
      const u = doc.mouthSideConfig;
      if (!u) {
        return { mirrorSides: true, left: { ...baseSide }, right: { ...baseSide } };
      }
      const left = { ...baseSide, ...(u.left ?? {}) };
      const right = u.mirrorSides ? { ...left } : { ...baseSide, ...(u.right ?? {}) };
      return { mirrorSides: u.mirrorSides, left, right };
    })(),
    facialHair: resolveFacialHairConfig(doc),
    detailMaterials: (() => {
      const dm = doc.detailMaterials;
      const noseStyleEff = doc.noseStyle ?? 'none';
      const defaultNoseRough =
        noseStyleEff === 'longHuman' || noseStyleEff === 'bulbous'
          ? 0.54
          : noseStyleEff === 'flatButton'
            ? 0.44
            : 0.24;
      const isSweptHair = doc.hairStyle === 'sweptSidePart';
      const isScalesCoat = (doc.surfaceCoat?.mode ?? 'none').startsWith('scales');
      const isCrystalSpikes = doc.spikes?.style === 'crystalSpines';
      return {
        body: resolveDetailMaterialSpec(dm?.body, bodyFinishToMaterialSpec(doc.materialFinish)),
        hair: resolveDetailMaterialSpec(dm?.hair, {
          preset: isSweptHair ? 'silk' : 'clay',
          roughness: isSweptHair ? 0.36 : 0.60,
          metalness: isSweptHair ? 0.04 : 0.03,
          textureGrain: isSweptHair ? 0.24 : 0.08,
        }),
        facialHair: resolveDetailMaterialSpec(dm?.facialHair, {
          preset: 'matte',
          roughness: 0.72,
          metalness: 0.02,
          textureGrain: 0.18,
        }),
        eyebrows: resolveDetailMaterialSpec(dm?.eyebrows, {
          preset: 'clay',
          roughness: 0.65,
          metalness: 0.02,
          textureGrain: 0.08,
        }),
        nose: resolveDetailMaterialSpec(dm?.nose, {
          preset: defaultNoseRough < 0.3 ? 'glossy' : 'satin',
          roughness: defaultNoseRough,
          metalness: 0.03,
          textureGrain: 0.04,
        }),
        spikes: resolveDetailMaterialSpec(dm?.spikes, {
          preset: isCrystalSpikes ? 'glossy' : 'satin',
          roughness: isCrystalSpikes ? 0.16 : 0.48,
          metalness: isCrystalSpikes ? 0.18 : 0.04,
          textureGrain: 0.08,
        }),
        addons: resolveDetailMaterialSpec(dm?.addons, {
          preset: 'satin',
          roughness: 0.52,
          metalness: 0.08,
          textureGrain: 0.12,
        }),
        coat: resolveDetailMaterialSpec(dm?.coat, {
          preset: isScalesCoat ? 'satin' : 'matte',
          roughness: isScalesCoat ? 0.34 : 0.82,
          metalness: isScalesCoat ? 0.08 : 0.0,
          textureGrain: 0.0,
        }),
      };
    })(),
  };
}

export function createDefaultCharacterDoc(): CharacterMakerDoc {
  return {
    version: 1,
    presetId: 'adventurer',
    materialFinish: 'clay',
    blendSmoothness: 0.072,
    shoulderWidth: 0.21,
    shoulderHeightOffset: 0,
    hipWidth: 0.12,
    armSpreadDeg: 32,
    legStanceWidth: 0.12,
    headHeightOffset: 0,
    headForwardTilt: 0.02,
    snoutLength: 0,
    snoutWidth: 0.08,
    snoutColor: '#F6CFAF',
    muzzle: createMuzzlePreset('none', '#F6CFAF'),
    bellyPatchEnabled: false,
    bellyPatchShape: 'oval',
    bellyPatchTopHeight: 0,
    bellyPatchBottomReach: 0,
    bellyPatchEdgeCrispness: 0.78,
    bellyPatchTopReach: 0,
    bellyPatchWidth: 1.0,
    bellyColor: '#FCE8D5',
    extremityTipColor: '#EEBE99',
    browRidgeEnabled: false,
    browRidgeSize: 1.0,
    browRidgeDepth: 1.0,
    browRidgePosY: 0.0,
    browRidgeThickness: 1.0,
    browRidgeEdgeThickness: 1.0,
    browRidgeWidth: 1.0,
    browRidgeSpan: 1.0,
    browRidgeBackTaper: 1.0,
    browRidgeTipTaper: 1.0,
    browRidgeSharpness: 0.65,
    browRidgeTiltDeg: 0,
    browRidgeApplyAllEyes: true,

    head: {
      startRadius: 0.155,
      midRadius: 0.19,
      endRadius: 0.16,
      curvature: 0.25,
      length: 0.28,
      squashX: 1.0,
      squashZ: 1.04,
      color: '#F3C7A4',
    },
    neck: {
      startRadius: 0.088,
      midRadius: 0.078,
      endRadius: 0.082,
      curvature: 0.04,
      length: 0.11,
      color: '#EEBE99',
    },
    torso: {
      startRadius: 0.14,
      midRadius: 0.175,
      endRadius: 0.155,
      curvature: 0.18,
      length: 0.34,
      squashX: 1.24,
      squashZ: 0.86,
      color: '#F3C7A4',
    },
    belly: {
      startRadius: 0.135,
      midRadius: 0.145,
      endRadius: 0.14,
      curvature: 0.08,
      length: 0.22,
      squashX: 1.12,
      squashZ: 0.92,
      color: '#F3C7A4',
    },
    hips: {
      startRadius: 0.135,
      midRadius: 0.15,
      endRadius: 0.13,
      curvature: 0.15,
      length: 0.16,
      squashX: 1.18,
      squashZ: 0.92,
      color: '#F3C7A4',
    },
    upperArm: {
      startRadius: 0.066,
      midRadius: 0.058,
      endRadius: 0.05,
      curvature: 0.1,
      length: 0.27,
      color: '#F3C7A4',
    },
    lowerArm: {
      startRadius: 0.052,
      midRadius: 0.048,
      endRadius: 0.038,
      curvature: 0.05,
      length: 0.25,
      color: '#F3C7A4',
    },
    upperLeg: {
      startRadius: 0.088,
      midRadius: 0.078,
      endRadius: 0.062,
      curvature: 0.15,
      length: 0.34,
      color: '#F3C7A4',
    },
    lowerLeg: {
      startRadius: 0.062,
      midRadius: 0.056,
      endRadius: 0.044,
      curvature: -0.05,
      length: 0.33,
      color: '#F3C7A4',
    },

    handStyle: 'fingers5',
    handScale: 1.0,
    fingerSpread: 0.45,
    handGrip: 0.18,
    handLength: 1.0,
    palmThickness: 1.0,
    palmBaseThickness: 1.0,
    palmRoundness: 0.45,
    fingerLength: 1.0,
    fingerThickness: 1.0,
    fingertipPuff: 0.0,
    fingerDepth: 0.45,
    fingerRootSink: 0.78,
    thumbLength: 1.0,
    thumbBaseThickness: 1.0,
    thumbDepth: 0.42,
    thumbRootSink: 0.78,
    ballSize: 1.0,
    ballDepth: 0.36,
    footStyle: 'biped',
    footScale: 0.88,

    extraArmsEnabled: false,
    extraArmHeightOffset: -0.14,
    extraArmProfile: {
      startRadius: 0.052,
      midRadius: 0.044,
      endRadius: 0.034,
      curvature: 0.05,
      length: 0.42,
      color: '#3B82F6',
    },

    extraLegsEnabled: false,
    extraLegRearOffset: 0.28,
    extraLegProfile: {
      startRadius: 0.075,
      midRadius: 0.062,
      endRadius: 0.042,
      curvature: 0.1,
      length: 0.56,
      color: '#334155',
    },

    tailStyle: 'none',
    tailCurl: 0.35,
    tailSCurve: 0.45,
    tailTipCurl: 0.55,
    tailPitchDeg: 0,
    tailProfile: {
      startRadius: 0.068,
      midRadius: 0.048,
      endRadius: 0.02,
      curvature: -0.15,
      length: 0.52,
      color: '#3B82F6',
    },

    earStyle: 'human',
    earSize: 1.0,
    earTilt: 0.15,
    earOffsetX: 0,
    earOffsetY: 0,
    earOffsetZ: 0,
    earColor: '#F3C7A4',
    innerEarEnabled: true,
    innerEarScale: 0.74,
    innerEarDepth: 0.42,
    innerEarColor: '#F9A8D4',

    hornCount: 0,
    hornStyle: 'curvedBack',
    hornLength: 0.24,
    hornThickness: 0.042,
    hornColor: '#E5DEC9',

    wingStyle: 'none',
    wingSpan: 0.65,
    wingTilt: 0.25,
    wingFold: 0.15,
    wingColor: '#60A5FA',
    wingTipColor: '#DBEAFE',

    whiskerPairs: 0,
    whiskerLength: 0.18,
    whiskerDroop: 0.25,
    whiskerColor: '#FEF3C7',

    hairStyle: 'spikyTufts',
    hairSize: 1.0,
    hairColor: '#5C3A21',
    hairAccentColor: '#F43F5E',
    hairOffsetX: 0,
    hairOffsetY: 0,
    hairOffsetZ: 0,
    hairRotX: 0,
    hairRotY: 0,
    hairRotZ: 0,
    hairScale: 1.0,
    surfaceCoat: createDefaultSurfaceCoat(),
    spikes: createDefaultSpikesConfig(),
    addons: createDefaultAddonConfig(),

    beakStyle: 'none',
    beakLength: 0.07,
    beakWidth: 0.05,
    beakHeight: 0.044,
    beakPosY: 0,
    beakPitchDeg: 0,
    beakRootThickness: 1.0,
    beakMidThickness: 1.0,
    beakTipThickness: 1.0,
    beakHook: 0.12,
    beakJoinFlatness: 0.88,
    beakOpen: 0.0,
    beakOpenAtBase: true,
    beakColor: '#F59E0B',
    beakLowerColor: '#D97706',

    noseStyle: 'buttonSphere',
    noseSize: 0.018,
    noseScaleX: 0.9,
    noseScaleY: 0.85,
    noseScaleZ: 0.85,
    noseOffsetX: 0.0,
    noseOffsetY: 0.0,
    noseOffsetZ: 0.0,
    noseColor: '#E5B08B',

    nostrilsEnabled: false,
    nostrilStyle: 'teardrop',
    nostrilSideAngleDeg: 36,
    nostrilHeightOffset: 0.015,
    nostrilForwardOffset: 0,
    nostrilSurfaceOffset: 0,
    nostrilSize: 1.0,
    nostrilDepth: 0.55,
    nostrilEdgeSoftness: 0.65,
    nostrilRimPuff: 0.65,
    nostrilRimWidth: 1.0,
    nostrilRimThickness: 1.0,
    nostrilScaleX: 1.0,
    nostrilScaleY: 1.0,
    nostrilColor: '#1E1112',

    eyeCount: 2,
    eyeFlatness: 0.62,
    eyeSize: 0.048,
    eyeAspectX: 0.92,
    eyeAspectY: 1.12,
    eyeSpacing: 0.076,
    eyeHeight: 0.03,
    cheekPuff: 0,
    cheekPosY: 0,
    cheekPosX: 0,
    cheekPosZ: 0,
    pupilStyle: 'round',
    pupilSize: 0.56,
    pupilOffsetX: 0,
    pupilOffsetY: 0,
    scleraColor: '#FFFFFF',
    irisColor: '#2563EB',
    pupilColor: '#111827',

    eyelidEnabled: true,
    eyelidRestHeight: 0.12,
    eyelidTiltDeg: 0,
    eyelidLowerEnabled: true,
    eyelidColor: '#E6B38B',
    autoBlink: true,

    eyebrowEnabled: true,
    eyebrowExpression: 'friendly',
    eyebrowHeight: 0.024,
    eyebrowTiltDeg: 4,
    eyebrowArch: 0.35,
    eyebrowThickness: 0.013,
    eyebrowWidth: 0.065,
    eyebrowColor: '#4A2C16',

    mouthStyle: 'smile',
    mouthSize: 1.0,
    mouthColor: '#9F4A4A',
    mouthWidthScale: 1.0,
    mouthOpenAmount: 0.85,
    mouthOffsetY: 0,
    mouthOffsetZ: 0,
    mouthTiltDeg: 0,
    mouthRecessEnabled: false,
    mouthTongueEnabled: true,
    mouthTongueColor: '#F472B6',
    mouthTeethStyle: 'none',
    buckTeethSize: 1.0,
    buckTeethTopWidth: 0.85,
    buckTeethBottomWidth: 1.08,
  };
}


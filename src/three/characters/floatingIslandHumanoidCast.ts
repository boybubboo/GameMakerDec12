import * as THREE from 'three';
import type {
  CharacterAddonConfig,
  CharacterBeardStyle,
  CharacterBodyGearStyle,
  CharacterEyewearStyle,
  CharacterFacialHairConfig,
  CharacterHairStyle,
  CharacterHeadGearStyle,
  CharacterMustacheStyle,
  CharacterSideburnsStyle,
  CharacterStubbleStyle,
  CharacterMakerDoc,
  CustomAssetMeta,
  GameLevel,
  GameProject,
  LevelEntity,
  VisualStyleId,
} from '../../types/maker';
import {
  DEFAULT_CHARACTER_PRESETS_STORAGE_KEY,
  getSavedCharacterSpeciesDefault,
  loadDefaultCharacterPresets,
} from '../../utils/vaults/defaultCharacterPresets';
import { createCharacterPresetDoc } from '../characterMaker/presets';
import {
  createDefaultAddonConfig,
  createHairPresetConfig,
} from '../characterMaker/defaults';
import {
  createBeardPresetConfig,
  createDefaultFacialHairConfig,
  createDefaultStubbleConfig,
  createMustachePresetConfig,
  createSideburnsPresetConfig,
} from './facialHairBuilder';
import {
  instantiateCharacterDocModel,
  type CustomModelInstance,
} from '../rendering/gltfAssetManager';

export type HumanoidGender = 'male' | 'female';

export type HumanoidSkirtStyle = 'none' | 'aLineDress' | 'midiPleated' | 'peasantSkirt' | 'rogueTunic';
export type HumanoidWeaponStyle = 'none' | 'sword' | 'axe' | 'dagger';

export interface HumanoidFacialHairPresetSpec {
  mustache?: CharacterMustacheStyle;
  beard?: CharacterBeardStyle;
  sideburns?: CharacterSideburnsStyle;
  stubble?: CharacterStubbleStyle;
  stubbleOpacity?: number;
}

export interface HumanoidCastProfile {
  key: string;
  gender: HumanoidGender;
  hairStyle: CharacterHairStyle;
  hairColor: string;
  hairAccentColor?: string;
  skinColor: string;
  shirtColor: string;
  bellyColor?: string;
  pantsColor: string;
  bootColor?: string;
  eyeColor?: string;
  lipColor?: string;
  /** Subtle multiplier around the user's saved Standard Humanoid stature */
  heightScale?: number;
  shoulderMult?: number;
  waistMult?: number;
  hipMult?: number;
  limbMult?: number;
  isElder?: boolean;
  heldProp?: 'broom' | 'breadBasket' | 'tongsHorseshoe' | 'witchStaff';
  facialHair?: HumanoidFacialHairPresetSpec;
  skirtStyle?: HumanoidSkirtStyle;
  skirtColor?: string;
  skirtTrimColor?: string;
  apronColor?: string;
  weapon?: HumanoidWeaponStyle;
  eyewear?: CharacterEyewearStyle;
  headGear?: CharacterHeadGearStyle;
  headGearColor?: string;
  headGearAccentColor?: string;
  bodyGear?: CharacterBodyGearStyle;
  bodyGearColor?: string;
  bodyGearAccentColor?: string;
}

function cloneCharacterDoc(doc: CharacterMakerDoc): CharacterMakerDoc {
  return JSON.parse(JSON.stringify(doc)) as CharacterMakerDoc;
}

function hashString32(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function parseTimestampMs(raw?: string | number): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

function isStandardHumanoidCustomAsset(asset: CustomAssetMeta): boolean {
  if (asset.category !== 'character' || !asset.characterRecipe) return false;
  if (asset.characterRecipe.presetId === 'standardHumanoid') return true;
  return asset.name.toLowerCase().includes('standard humanoid');
}

/**
 * Resolves the user's saved Standard Humanoid CharacterMakerDoc across:
 * 1) Preset default save (`localStorage` `maker.defaultCharacterPresets.v1`)
 * 2) Character Maker custom asset save (`customAssets` in IndexedDB / store)
 * 3) Built-in `standardHumanoid` preset fallback.
 *
 * Returns both the untouched cloned document and a compact content-hashed `versionKey`.
 */
export function resolveSavedStandardHumanoidDoc(
  customAssets?: CustomAssetMeta[]
): { doc: CharacterMakerDoc; versionKey: string } {
  const defaultMap = loadDefaultCharacterPresets();
  const presetEntry = defaultMap.standardHumanoid;
  const savedPresetDoc = getSavedCharacterSpeciesDefault('standardHumanoid');
  const presetUpdatedAt = presetEntry?.updatedAt ?? 0;

  let latestCustomAsset: CustomAssetMeta | null = null;
  let latestCustomTs = -1;
  if (customAssets && customAssets.length > 0) {
    for (const asset of customAssets) {
      if (!isStandardHumanoidCustomAsset(asset)) continue;
      const ts = parseTimestampMs(asset.createdAt);
      if (!latestCustomAsset || ts >= latestCustomTs) {
        latestCustomAsset = asset;
        latestCustomTs = ts;
      }
    }
  }

  let chosenDoc: CharacterMakerDoc | null = null;
  let sourceTag = 'builtin';
  if (savedPresetDoc && latestCustomAsset?.characterRecipe) {
    if (latestCustomTs > presetUpdatedAt && latestCustomTs > 0) {
      chosenDoc = cloneCharacterDoc(latestCustomAsset.characterRecipe);
      sourceTag = `asset:${latestCustomAsset.id}:${latestCustomTs}`;
    } else {
      chosenDoc = savedPresetDoc;
      sourceTag = `preset:${presetUpdatedAt}`;
    }
  } else if (savedPresetDoc) {
    chosenDoc = savedPresetDoc;
    sourceTag = `preset:${presetUpdatedAt}`;
  } else if (latestCustomAsset?.characterRecipe) {
    chosenDoc = cloneCharacterDoc(latestCustomAsset.characterRecipe);
    sourceTag = `asset:${latestCustomAsset.id}:${latestCustomTs}`;
  } else {
    // Also double-check raw localStorage in case another tab modified it
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const raw = window.localStorage.getItem(DEFAULT_CHARACTER_PRESETS_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as {
            standardHumanoid?: { doc?: CharacterMakerDoc; updatedAt?: number };
          };
          if (parsed?.standardHumanoid?.doc) {
            chosenDoc = cloneCharacterDoc(parsed.standardHumanoid.doc);
            sourceTag = `preset:${parsed.standardHumanoid.updatedAt ?? 0}`;
          }
        }
      } catch {
        // ignore storage parse failure
      }
    }
  }

  if (!chosenDoc) {
    chosenDoc = createCharacterPresetDoc('standardHumanoid');
    sourceTag = 'builtin';
  }

  // Ensure presetId tag stays consistent cleanly
  if (!chosenDoc.presetId) {
    chosenDoc = { ...chosenDoc, presetId: 'standardHumanoid' };
  }

  const contentHash = hashString32(JSON.stringify(chosenDoc)).toString(36);
  return {
    doc: chosenDoc,
    versionKey: `stdHum:${sourceTag}:${contentHash}`,
  };
}

export function isFloatingIslandTemplateLevel(
  level?: GameLevel | null,
  project?: GameProject | null
): boolean {
  const projName = (project?.name ?? '').toLowerCase();
  const lvlName = (level?.name ?? '').toLowerCase();
  if (projName.includes('floating island') || lvlName.includes('floating island')) {
    return true;
  }
  if (!level || level.environmentType !== 'openWorld') return false;
  if (level.promotedVillagePieces?.some((p) => p.id.startsWith('rhv_'))) return true;
  if (
    level.entities?.some(
      (e) =>
        e.name === 'Tavern Hitching Horses' ||
        e.name === 'Garrick the Lumberjack' ||
        e.name === 'Lantern Signpost' ||
        e.name === 'Corvus the Shrine Raider'
    )
  ) {
    return true;
  }
  return false;
}

const NON_HUMANOID_CREATURE_NAME_RE =
  /\b(crab|slime|golem|spider|wolf|dragon|drake|bat|ghost|skeleton|chicken|hen|rooster|chick|cow|pig|piglet|horse|bird|owl|pigeon|crow|raven|seagull|swan|eagle|hawk|sparrow|fox|duck|duckling|bear|cub|turtle|tortoise|rabbit|frog|toad|squirrel|badger|mole|rat|porcupine|vulture|skunk|sheep|lamb|goat|deer|stag|boar|cat|kitten|dog|puppy|lizard|snake|fish|shark|whale|octopus|butterfly|moth|ogre|troll|orc|goblin|demon|imp|wraith|shade|hydra|wyvern|serpent|scorpion|beetle|wasp|bee|kraken|yeti|drone|robot|bot|mech|turret|android|cyborg|droid|monster|creature)\b/i;

function shadeHexColor(hex: string, lightDelta: number): string {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(
    hsl.h,
    THREE.MathUtils.clamp(hsl.s + (lightDelta < 0 ? 0.05 : -0.02), 0, 1),
    THREE.MathUtils.clamp(hsl.l + lightDelta, 0.04, 0.96)
  );
  return `#${c.getHexString()}`;
}

export function shouldUseFloatingIslandHumanoidForEntity(
  entity: LevelEntity,
  _level?: GameLevel | null,
  _project?: GameProject | null
): boolean {
  if (entity.customAssetId || entity.monsterConfig || entity.creatureType) return false;
  if (entity.isBoss || entity.notes?.includes('RPG Boss:')) return false;
  if (NON_HUMANOID_CREATURE_NAME_RE.test(entity.name)) return false;
  if (entity.isBuddy) {
    return Boolean(entity.notes?.includes('RPG Companion:'));
  }
  return entity.kind === 'npc' || entity.kind === 'baddie';
}

/**
 * Curated profiles for Floating Island and starter template named NPCs, companions,
 * humanoid enemies, Riverhaven/Oakhollow villagers, and indoor tavern/forge workers.
 * Every character derives its base skeletal proportions from the user's Standard Humanoid
 * while contrasting genders, builds, skin tones, hairstyles, facial hair, outfits, and weapons.
 */
export const FLOATING_ISLAND_HUMANOID_PROFILES: Record<string, HumanoidCastProfile> = {
  // ---- Main Floating Island Named NPCs ----
  'garrick the lumberjack': {
    key: 'npc_garrick',
    gender: 'male',
    hairStyle: 'shortCrop',
    hairColor: '#4B2C18',
    skinColor: '#E5AE86',
    shirtColor: '#9A3412',
    bellyColor: '#7C2D12',
    pantsColor: '#374151',
    bootColor: '#29201B',
    eyeColor: '#5C3A21',
    heightScale: 1.07,
    shoulderMult: 1.12,
    waistMult: 1.08,
    limbMult: 1.08,
    facialHair: {
      mustache: 'chevron',
      beard: 'bushyLumberjack',
      sideburns: 'connectedFull',
      stubble: 'none',
    },
    weapon: 'axe',
  },
  'bran the orchard keeper': {
    key: 'npc_bran',
    gender: 'male',
    hairStyle: 'sidePart',
    hairColor: '#6B4226',
    skinColor: '#F0C09B',
    shirtColor: '#15803D',
    bellyColor: '#166534',
    pantsColor: '#574637',
    bootColor: '#3E2723',
    eyeColor: '#3B6E4C',
    heightScale: 1.02,
    // Mustache only — clean jaw & chin
    facialHair: { mustache: 'walrus', beard: 'none', sideburns: 'shortNeat', stubble: 'none' },
    apronColor: '#E7DCC8',
    headGear: 'adventurerCap',
    headGearColor: '#65A30D',
    headGearAccentColor: '#FEF08A',
  },
  'alder the town crier': {
    key: 'npc_alder',
    gender: 'male',
    hairStyle: 'pompadour',
    hairColor: '#3B2314',
    skinColor: '#F5CBB0',
    shirtColor: '#B45309',
    bellyColor: '#92400E',
    pantsColor: '#1F2937',
    bootColor: '#1C1917',
    eyeColor: '#2563EB',
    heightScale: 1.01,
    // Completely clean-shaven
    facialHair: { mustache: 'none', beard: 'none', sideburns: 'none', stubble: 'none' },
    bodyGear: 'cape',
    bodyGearColor: '#7C2D12',
    bodyGearAccentColor: '#FBBF24',
  },
  'maren the ferrywoman': {
    key: 'npc_maren',
    gender: 'female',
    hairStyle: 'braidedCrown',
    hairColor: '#7C3E24',
    skinColor: '#F4C7A6',
    shirtColor: '#0369A1',
    bellyColor: '#075985',
    pantsColor: '#1E293B',
    bootColor: '#4A3222',
    eyeColor: '#0284C7',
    lipColor: '#C4626E',
    heightScale: 0.96,
    skirtStyle: 'midiPleated',
    skirtColor: '#0E7490',
    skirtTrimColor: '#E0F2FE',
    bodyGear: 'scarf',
    bodyGearColor: '#FDE68A',
  },
  'rowan the shepherd': {
    key: 'npc_rowan_shepherd',
    gender: 'female',
    hairStyle: 'wavyShoulder',
    hairColor: '#9A5B25',
    skinColor: '#F7D0B5',
    shirtColor: '#4D7C0F',
    bellyColor: '#3F6212',
    pantsColor: '#44352B',
    bootColor: '#4A3423',
    eyeColor: '#4D7C0F',
    lipColor: '#C96978',
    heightScale: 0.95,
    skirtStyle: 'peasantSkirt',
    skirtColor: '#65A30D',
    skirtTrimColor: '#FEF3C7',
    apronColor: '#F5EFE2',
    headGear: 'flowerCrown',
    headGearColor: '#4D7C0F',
    headGearAccentColor: '#F472B6',
  },

  // ---- Floating Island Humanoid Enemies ----
  'corvus the shrine raider': {
    key: 'enemy_corvus',
    gender: 'male',
    hairStyle: 'undercut',
    hairColor: '#1E1B18',
    skinColor: '#E8B58F',
    shirtColor: '#7F1D1D',
    bellyColor: '#450A0A',
    pantsColor: '#1F2937',
    bootColor: '#111827',
    eyeColor: '#DC2626',
    heightScale: 1.05,
    shoulderMult: 1.06,
    // Stylized Dali mustache only, no beard
    facialHair: { mustache: 'dali', beard: 'none', sideburns: 'pointed', stubble: 'none' },
    bodyGear: 'pauldrons',
    bodyGearColor: '#475569',
    bodyGearAccentColor: '#EF4444',
    weapon: 'sword',
  },
  'vesper the cove cutthroat': {
    key: 'enemy_vesper',
    gender: 'female',
    hairStyle: 'ponytail',
    hairColor: '#311B47',
    skinColor: '#F2C5A5',
    shirtColor: '#581C87',
    bellyColor: '#3B0764',
    pantsColor: '#1E1B2E',
    bootColor: '#181420',
    eyeColor: '#A855F7',
    lipColor: '#9D3456',
    heightScale: 0.95,
    skirtStyle: 'rogueTunic',
    skirtColor: '#4C1D95',
    skirtTrimColor: '#F59E0B',
    bodyGear: 'scarf',
    bodyGearColor: '#991B1B',
    weapon: 'dagger',
  },
  'bram the ruin marauder': {
    key: 'enemy_bram',
    gender: 'male',
    hairStyle: 'messySpiky',
    hairColor: '#57341B',
    skinColor: '#E0AA83',
    shirtColor: '#44403C',
    bellyColor: '#292524',
    pantsColor: '#292524',
    bootColor: '#1C1917',
    eyeColor: '#EA580C',
    heightScale: 1.08,
    shoulderMult: 1.14,
    limbMult: 1.08,
    // Clean-shaven muscular marauder
    facialHair: { mustache: 'none', beard: 'none', sideburns: 'none', stubble: 'none' },
    bodyGear: 'quiver',
    bodyGearColor: '#78350F',
    bodyGearAccentColor: '#D97706',
    weapon: 'axe',
  },
  'gideon the sky-corsair': {
    key: 'enemy_gideon',
    gender: 'male',
    hairStyle: 'sidePart',
    hairColor: '#27272A',
    skinColor: '#E9BA94',
    shirtColor: '#1E3A8A',
    bellyColor: '#172554',
    pantsColor: '#334155',
    bootColor: '#1E1B18',
    eyeColor: '#38BDF8',
    heightScale: 1.03,
    // Chevron mustache + light 5 o'clock stubble, no beard, no glasses on young corsair
    facialHair: {
      mustache: 'chevron',
      beard: 'none',
      sideburns: 'shortNeat',
      stubble: 'fiveOClock',
      stubbleOpacity: 0.36,
    },
    eyewear: 'none',
    headGear: 'adventurerCap',
    headGearColor: '#1E293B',
    headGearAccentColor: '#FBBF24',
    bodyGear: 'cape',
    bodyGearColor: '#991B1B',
    bodyGearAccentColor: '#FBBF24',
    weapon: 'sword',
  },

  // ---- Riverhaven Cottage Woodland Villagers ----
  pippin: {
    key: 'vil_pippin',
    gender: 'male',
    hairStyle: 'shortCrop',
    hairColor: '#5C3A21',
    skinColor: '#F3C9A6',
    shirtColor: '#8C4A27',
    pantsColor: '#44362B',
    eyeColor: '#2563EB',
    facialHair: { mustache: 'none', beard: 'none', sideburns: 'none', stubble: 'none' },
    apronColor: '#F3ECE0',
  },
  clover: {
    key: 'vil_clover',
    gender: 'female',
    hairStyle: 'longEndCurls',
    hairColor: '#7A4B2A',
    skinColor: '#F6CFB4',
    shirtColor: '#3E6B48',
    pantsColor: '#3E4C3A',
    eyeColor: '#16A34A',
    lipColor: '#C56474',
    heightScale: 0.94,
    skirtStyle: 'peasantSkirt',
    skirtColor: '#2F593A',
    skirtTrimColor: '#D9F99D',
    headGear: 'flowerCrown',
    headGearColor: '#4D7C0F',
    headGearAccentColor: '#FDE047',
  },
  gareth: {
    key: 'vil_gareth',
    gender: 'male',
    hairStyle: 'buzzFade',
    hairColor: '#292524',
    skinColor: '#E2AC85',
    shirtColor: '#374151',
    pantsColor: '#1F2937',
    eyeColor: '#4B5563',
    heightScale: 1.06,
    shoulderMult: 1.1,
    limbMult: 1.06,
    facialHair: { mustache: 'classicStraight', beard: 'shortBoxed', sideburns: 'connectedFull', stubble: 'none' },
    apronColor: '#5C3A24',
  },
  aldous: {
    key: 'vil_aldous',
    gender: 'male',
    hairStyle: 'sidePart',
    hairColor: '#9CA3AF',
    skinColor: '#EEBEA0',
    shirtColor: '#7C2D12',
    pantsColor: '#3B2F2F',
    eyeColor: '#475569',
    heightScale: 1.02,
    // Mustache only
    facialHair: { mustache: 'handlebar', beard: 'none', sideburns: 'shortNeat', stubble: 'none' },
    apronColor: '#D6C7A9',
  },
  marta: {
    key: 'vil_marta',
    gender: 'female',
    hairStyle: 'wavyShoulder',
    hairColor: '#78350F',
    skinColor: '#F5CBB0',
    shirtColor: '#4D7C0F',
    pantsColor: '#3F4A2E',
    eyeColor: '#65A30D',
    lipColor: '#BE5C6A',
    heightScale: 0.95,
    skirtStyle: 'aLineDress',
    skirtColor: '#3F6212',
    skirtTrimColor: '#FEF3C7',
    apronColor: '#FEF3C7',
  },
  barnaby: {
    key: 'vil_barnaby',
    gender: 'male',
    hairStyle: 'shortCrop',
    hairColor: '#451A03',
    skinColor: '#EAB896',
    shirtColor: '#991B1B',
    pantsColor: '#33302E',
    eyeColor: '#7C2D12',
    heightScale: 1.03,
    shoulderMult: 1.06,
    // Mustache only
    facialHair: { mustache: 'chevron', beard: 'none', sideburns: 'shortNeat', stubble: 'none' },
    apronColor: '#F5F5F4',
  },
  astrid: {
    key: 'vil_astrid',
    gender: 'female',
    hairStyle: 'highBun',
    hairColor: '#B45309',
    skinColor: '#F8D4BC',
    shirtColor: '#1E40AF',
    pantsColor: '#1E293B',
    eyeColor: '#0284C7',
    lipColor: '#C45368',
    heightScale: 0.96,
    skirtStyle: 'midiPleated',
    skirtColor: '#1D4ED8',
    skirtTrimColor: '#E5E7EB',
    apronColor: '#E5E7EB',
  },
  sterling: {
    key: 'vil_sterling',
    gender: 'male',
    hairStyle: 'sidePart',
    hairColor: '#D1D5DB',
    skinColor: '#F0C5A8',
    shirtColor: '#1F2937',
    pantsColor: '#111827',
    eyeColor: '#334155',
    heightScale: 1.01,
    // Mustache only + round glasses
    facialHair: { mustache: 'walrus', beard: 'none', sideburns: 'none', stubble: 'none' },
    eyewear: 'roundGlasses',
  },
  finn: {
    key: 'vil_finn',
    gender: 'male',
    hairStyle: 'messySpiky',
    hairColor: '#57534E',
    skinColor: '#ECC19C',
    shirtColor: '#92400E',
    pantsColor: '#44403C',
    eyeColor: '#0D9488',
    heightScale: 0.98,
    // Clean-shaven young miller
    facialHair: { mustache: 'none', beard: 'none', sideburns: 'none', stubble: 'none' },
    apronColor: '#EDE9DE',
  },
  hazel: {
    key: 'vil_hazel',
    gender: 'female',
    hairStyle: 'ponytail',
    hairColor: '#8C5230',
    skinColor: '#F2C6A5',
    shirtColor: '#48607A',
    pantsColor: '#334155',
    eyeColor: '#3B82F6',
    lipColor: '#C25E6F',
    heightScale: 0.95,
    skirtStyle: 'peasantSkirt',
    skirtColor: '#3B4F66',
    skirtTrimColor: '#FDE68A',
    apronColor: '#7A5638',
  },
  tansy: {
    key: 'vil_tansy',
    gender: 'female',
    hairStyle: 'twinPigtails',
    hairColor: '#422C1D',
    skinColor: '#F6CEB2',
    shirtColor: '#7E4D6B',
    pantsColor: '#4A3242',
    eyeColor: '#7E22CE',
    lipColor: '#CC637A',
    heightScale: 0.93,
    skirtStyle: 'aLineDress',
    skirtColor: '#6D3E5B',
    skirtTrimColor: '#FBCFE8',
    headGear: 'adventurerCap',
    headGearColor: '#5A7349',
    headGearAccentColor: '#FDE68A',
  },
  rowan: {
    key: 'vil_rowan',
    gender: 'female',
    hairStyle: 'bobCut',
    hairColor: '#B3A492',
    skinColor: '#F1C7AA',
    shirtColor: '#6E3B2B',
    pantsColor: '#3E2F29',
    eyeColor: '#64748B',
    lipColor: '#B55B68',
    heightScale: 0.96,
    skirtStyle: 'midiPleated',
    skirtColor: '#5C2F21',
    skirtTrimColor: '#F5E6D3',
  },

  // ---- Indoor Tavern / Forge / Yard Figures ----
  rpg_bartender: {
    key: 'rpg_bartender',
    gender: 'male',
    hairStyle: 'sidePart',
    hairColor: '#451A03',
    skinColor: '#EEBE9B',
    shirtColor: '#7C2D12',
    pantsColor: '#292524',
    eyeColor: '#78350F',
    heightScale: 1.02,
    facialHair: { mustache: 'handlebar', beard: 'none', sideburns: 'shortNeat', stubble: 'none' },
    apronColor: '#F5F5F4',
  },
  rpg_blacksmith: {
    key: 'rpg_blacksmith',
    gender: 'male',
    hairStyle: 'buzzFade',
    hairColor: '#1C1917',
    skinColor: '#E0AC8B',
    shirtColor: '#44403C',
    pantsColor: '#292524',
    eyeColor: '#44403C',
    heightScale: 1.07,
    shoulderMult: 1.12,
    limbMult: 1.08,
    facialHair: { mustache: 'chevron', beard: 'shortBoxed', sideburns: 'connectedFull', stubble: 'none' },
    apronColor: '#5C3419',
  },
  rpg_raker: {
    key: 'rpg_raker',
    gender: 'female',
    hairStyle: 'braidedCrown',
    hairColor: '#713F12',
    skinColor: '#F3C7A6',
    shirtColor: '#3F6212',
    pantsColor: '#3B3228',
    eyeColor: '#4D7C0F',
    lipColor: '#C25F6E',
    heightScale: 0.95,
    skirtStyle: 'peasantSkirt',
    skirtColor: '#365314',
    skirtTrimColor: '#FEF08A',
    apronColor: '#D6D3D1',
    headGear: 'adventurerCap',
    headGearColor: '#D97706',
    headGearAccentColor: '#FEF08A',
  },
  patron_0: {
    key: 'patron_0',
    gender: 'male',
    hairStyle: 'shortCrop',
    hairColor: '#3B2314',
    skinColor: '#EBB994',
    shirtColor: '#1E40AF',
    pantsColor: '#334155',
    eyeColor: '#2563EB',
    // Clean-shaven patron
    facialHair: { mustache: 'none', beard: 'none', sideburns: 'none', stubble: 'none' },
  },
  patron_1: {
    key: 'patron_1',
    gender: 'female',
    hairStyle: 'longEndCurls',
    hairColor: '#B45309',
    skinColor: '#F6CEB2',
    shirtColor: '#9A3412',
    pantsColor: '#3B2F2F',
    eyeColor: '#15803D',
    lipColor: '#C45B6E',
    heightScale: 0.94,
    skirtStyle: 'aLineDress',
    skirtColor: '#7C2D12',
    skirtTrimColor: '#FEF3C7',
  },
  patron_2: {
    key: 'patron_2',
    gender: 'male',
    hairStyle: 'pompadour',
    hairColor: '#57534E',
    skinColor: '#E5B28B',
    shirtColor: '#166534',
    pantsColor: '#292524',
    eyeColor: '#047857',
    // Mustache only — zero beard
    facialHair: { mustache: 'walrus', beard: 'none', sideburns: 'shortNeat', stubble: 'none' },
  },
  patron_3: {
    key: 'patron_3',
    gender: 'female',
    hairStyle: 'ponytail',
    hairColor: '#4A2C2A',
    skinColor: '#F3C7A6',
    shirtColor: '#6B21A8',
    pantsColor: '#1E1B2E',
    eyeColor: '#7E22CE',
    lipColor: '#B84D66',
    heightScale: 0.95,
    skirtStyle: 'midiPleated',
    skirtColor: '#581C87',
    skirtTrimColor: '#E9D5FF',
  },
  patron_4: {
    key: 'patron_4',
    gender: 'male',
    hairStyle: 'surferCurtains',
    hairColor: '#92400E',
    skinColor: '#F2C5A0',
    shirtColor: '#0F766E',
    pantsColor: '#334155',
    eyeColor: '#0284C7',
    // Mustache only (pencil style)
    facialHair: { mustache: 'pencil', beard: 'none', sideburns: 'none', stubble: 'none' },
  },
  patron_5: {
    key: 'patron_5',
    gender: 'female',
    hairStyle: 'wavyShoulder',
    hairColor: '#9A3412',
    skinColor: '#E9B994',
    shirtColor: '#991B1B',
    pantsColor: '#292524',
    eyeColor: '#B45309',
    lipColor: '#BF4E62',
    heightScale: 0.94,
    skirtStyle: 'none',
  },
  // ---- Cross-Template Named Characters, Witches, Artisans & Quirky Hermits ----
  'morgana the bog witch': {
    key: 'npc_morgana',
    gender: 'female',
    hairStyle: 'longStraight',
    hairColor: '#18181B',
    skinColor: '#D6D0C4',
    shirtColor: '#1F1629',
    bellyColor: '#140F1C',
    pantsColor: '#0F0D14',
    bootColor: '#09090B',
    eyeColor: '#84CC16',
    lipColor: '#3B0764',
    heightScale: 1.03,
    waistMult: 0.78,
    limbMult: 0.82,
    skirtStyle: 'midiPleated',
    skirtColor: '#1C1326',
    skirtTrimColor: '#4C1D95',
    headGear: 'witchHat',
    headGearColor: '#18131E',
    headGearAccentColor: '#581C87',
    bodyGear: 'cape',
    bodyGearColor: '#140F1A',
    bodyGearAccentColor: '#6B21A8',
    heldProp: 'witchStaff',
  },
  'griselda the thorn witch': {
    key: 'npc_griselda_witch',
    gender: 'female',
    hairStyle: 'wavyShoulder',
    hairColor: '#27272A',
    skinColor: '#C9C4B8',
    shirtColor: '#27131D',
    bellyColor: '#1A0C14',
    pantsColor: '#111015',
    bootColor: '#09090B',
    eyeColor: '#DC2626',
    lipColor: '#4C0519',
    heightScale: 0.91,
    waistMult: 1.18,
    skirtStyle: 'aLineDress',
    skirtColor: '#22101A',
    skirtTrimColor: '#7F1D1D',
    headGear: 'witchHat',
    headGearColor: '#141118',
    headGearAccentColor: '#7F1D1D',
    bodyGear: 'cape',
    bodyGearColor: '#1B1117',
    bodyGearAccentColor: '#991B1B',
    heldProp: 'witchStaff',
  },
  'master brom (ironhearth smith)': {
    key: 'npc_hanklin_blacksmith',
    gender: 'male',
    hairStyle: 'buzzFade',
    hairColor: '#292524',
    skinColor: '#DDA481',
    shirtColor: '#44403C',
    bellyColor: '#292524',
    pantsColor: '#1C1917',
    bootColor: '#111827',
    eyeColor: '#57534E',
    heightScale: 1.09,
    shoulderMult: 1.18,
    waistMult: 1.12,
    limbMult: 1.12,
    facialHair: { mustache: 'walrus', beard: 'shortBoxed', sideburns: 'connectedFull', stubble: 'none' },
    apronColor: '#5C3419',
    heldProp: 'tongsHorseshoe',
  },
  'bessie the honeycrust baker': {
    key: 'npc_bessie_baker',
    gender: 'female',
    hairStyle: 'highBun',
    hairColor: '#7C3E24',
    skinColor: '#F3C5A2',
    shirtColor: '#D97706',
    bellyColor: '#B45309',
    pantsColor: '#44352B',
    bootColor: '#3E2723',
    eyeColor: '#15803D',
    lipColor: '#C55B73',
    heightScale: 0.92,
    waistMult: 1.24,
    hipMult: 1.18,
    skirtStyle: 'peasantSkirt',
    skirtColor: '#92400E',
    skirtTrimColor: '#FEF3C7',
    apronColor: '#FAF5EC',
    headGear: 'beret',
    headGearColor: '#F5EFE2',
    headGearAccentColor: '#D97706',
    heldProp: 'breadBasket',
  },
  'tamsin the lane sweeper': {
    key: 'npc_tamsin_sweeper',
    gender: 'female',
    hairStyle: 'braidedCrown',
    hairColor: '#6B4226',
    skinColor: '#E5B08B',
    shirtColor: '#4D7C0F',
    bellyColor: '#3F6212',
    pantsColor: '#374151',
    bootColor: '#29201B',
    eyeColor: '#0284C7',
    lipColor: '#B85D6E',
    heightScale: 0.89,
    waistMult: 0.84,
    skirtStyle: 'midiPleated',
    skirtColor: '#3F6212',
    skirtTrimColor: '#FEF08A',
    apronColor: '#E7DCC8',
    headGear: 'strawHat',
    headGearColor: '#DEC178',
    headGearAccentColor: '#3F6212',
    heldProp: 'broom',
  },
  'barnaby bumble (lake hermit)': {
    key: 'npc_hermit_barnaby',
    gender: 'male',
    isElder: true,
    hairStyle: 'messySpiky',
    hairColor: '#E5E7EB',
    skinColor: '#E6B796',
    shirtColor: '#CA8A04',
    bellyColor: '#854D0E',
    pantsColor: '#365314',
    bootColor: '#451A03',
    eyeColor: '#14B8A6',
    heightScale: 0.85,
    shoulderMult: 0.88,
    waistMult: 1.22,
    limbMult: 0.88,
    facialHair: { mustache: 'handlebar', beard: 'wizardLong', sideburns: 'connectedFull', stubble: 'none' },
    eyewear: 'roundGlasses',
    headGear: 'strawHat',
    headGearColor: '#BFA054',
    headGearAccentColor: '#0D9488',
    bodyGear: 'backpack',
    bodyGearColor: '#78350F',
  },
  'zelda moonspinner (lilypond recluse)': {
    key: 'npc_hermit_zelda',
    gender: 'female',
    isElder: true,
    hairStyle: 'curlyAfro',
    hairColor: '#C4B5FD',
    skinColor: '#ECC3A8',
    shirtColor: '#6D28D9',
    bellyColor: '#0F766E',
    pantsColor: '#4C1D95',
    bootColor: '#7C2D12',
    eyeColor: '#F59E0B',
    lipColor: '#9D174D',
    heightScale: 1.08,
    waistMult: 0.74,
    limbMult: 0.8,
    skirtStyle: 'peasantSkirt',
    skirtColor: '#0F766E',
    skirtTrimColor: '#FDE047',
    headGear: 'flowerCrown',
    headGearColor: '#10B981',
    headGearAccentColor: '#E879F9',
    bodyGear: 'scarf',
    bodyGearColor: '#F59E0B',
  },
  'wobbles the bog-tinker': {
    key: 'npc_hermit_wobbles',
    gender: 'male',
    hairStyle: 'surferCurtains',
    hairColor: '#C2410C',
    skinColor: '#F0C09B',
    shirtColor: '#9333EA',
    bellyColor: '#F59E0B',
    pantsColor: '#1E3A8A',
    bootColor: '#3F2312',
    eyeColor: '#22C55E',
    heightScale: 0.87,
    shoulderMult: 0.92,
    waistMult: 1.34,
    limbMult: 0.9,
    facialHair: { mustache: 'dali', beard: 'none', sideburns: 'muttonChops', stubble: 'none' },
    headGear: 'beret',
    headGearColor: '#7E22CE',
    headGearAccentColor: '#FACC15',
    apronColor: '#FDE68A',
  },
  'agatha storm-watcher': {
    key: 'npc_hermit_agatha',
    gender: 'female',
    isElder: true,
    hairStyle: 'longEndCurls',
    hairColor: '#D1D5DB',
    skinColor: '#D9AD8B',
    shirtColor: '#0369A1',
    bellyColor: '#1E3A8A',
    pantsColor: '#1F2937',
    bootColor: '#18181B',
    eyeColor: '#38BDF8',
    lipColor: '#881337',
    heightScale: 1.07,
    waistMult: 0.82,
    skirtStyle: 'midiPleated',
    skirtColor: '#1E3A8A',
    skirtTrimColor: '#38BDF8',
    headGear: 'adventurerCap',
    headGearColor: '#0E7490',
    headGearAccentColor: '#FDE68A',
    bodyGear: 'cape',
    bodyGearColor: '#0F172A',
    bodyGearAccentColor: '#38BDF8',
  },
  'mira the merchant': {
    key: 'tpl_mira_merchant',
    gender: 'female',
    hairStyle: 'braidedCrown',
    hairColor: '#7C3E24',
    skinColor: '#D99B72',
    shirtColor: '#7E22CE',
    bellyColor: '#6B21A8',
    pantsColor: '#312E81',
    bootColor: '#3E2723',
    eyeColor: '#0D9488',
    lipColor: '#B85068',
    heightScale: 0.95,
    skirtStyle: 'peasantSkirt',
    skirtColor: '#581C87',
    skirtTrimColor: '#FDE68A',
    apronColor: '#F5EFE2',
  },
  'mayor elm': {
    key: 'tpl_mayor_elm',
    gender: 'female',
    isElder: true,
    hairStyle: 'bobCut',
    hairColor: '#9CA3AF',
    skinColor: '#F2C7A8',
    shirtColor: '#15803D',
    bellyColor: '#166534',
    pantsColor: '#334155',
    bootColor: '#292524',
    eyeColor: '#2563EB',
    lipColor: '#BE5D6E',
    heightScale: 0.95,
    skirtStyle: 'midiPleated',
    skirtColor: '#166534',
    skirtTrimColor: '#FEF3C7',
    eyewear: 'none',
  },
  scholar: {
    key: 'tpl_scholar',
    gender: 'male',
    isElder: true,
    hairStyle: 'sidePart',
    hairColor: '#9CA3AF',
    skinColor: '#ECC1A0',
    shirtColor: '#4338CA',
    bellyColor: '#3730A3',
    pantsColor: '#1E293B',
    bootColor: '#292524',
    eyeColor: '#475569',
    heightScale: 1.01,
    facialHair: { mustache: 'walrus', beard: 'none', sideburns: 'shortNeat', stubble: 'none' },
    eyewear: 'roundGlasses',
    bodyGear: 'cape',
    bodyGearColor: '#312E81',
    bodyGearAccentColor: '#FBBF24',
  },
  master: {
    key: 'tpl_dojo_master',
    gender: 'male',
    isElder: true,
    hairStyle: 'highBun',
    hairColor: '#D1D5DB',
    skinColor: '#EBC09D',
    shirtColor: '#991B1B',
    bellyColor: '#7F1D1D',
    pantsColor: '#1F2937',
    bootColor: '#1C1917',
    eyeColor: '#334155',
    heightScale: 1.02,
    facialHair: { mustache: 'classicStraight', beard: 'vanDyke', sideburns: 'none', stubble: 'none' },
    bodyGear: 'scarf',
    bodyGearColor: '#F59E0B',
  },
  skipper: {
    key: 'tpl_skipper',
    gender: 'male',
    hairStyle: 'surferCurtains',
    hairColor: '#5C3A21',
    skinColor: '#EBB990',
    shirtColor: '#0F766E',
    bellyColor: '#115E59',
    pantsColor: '#D6C7A9',
    bootColor: '#4A3222',
    eyeColor: '#0EA5E9',
    heightScale: 1.0,
    facialHair: { mustache: 'none', beard: 'none', sideburns: 'none', stubble: 'none' },
    bodyGear: 'scarf',
    bodyGearColor: '#F59E0B',
    bodyGearAccentColor: '#FEF3C7',
  },
  'bram the innkeeper': {
    key: 'tpl_bram_innkeeper',
    gender: 'male',
    hairStyle: 'sidePart',
    hairColor: '#4B2C18',
    skinColor: '#F0C09B',
    shirtColor: '#B45309',
    bellyColor: '#92400E',
    pantsColor: '#3E2E24',
    bootColor: '#29201B',
    eyeColor: '#15803D',
    heightScale: 1.04,
    shoulderMult: 1.08,
    waistMult: 1.06,
    facialHair: { mustache: 'handlebar', beard: 'none', sideburns: 'shortNeat', stubble: 'none' },
    apronColor: '#F5EFE2',
  },
  guard: {
    key: 'tpl_guard',
    gender: 'male',
    hairStyle: 'shortCrop',
    hairColor: '#292524',
    skinColor: '#E2AE88',
    shirtColor: '#475569',
    bellyColor: '#334155',
    pantsColor: '#1E293B',
    bootColor: '#18181B',
    eyeColor: '#DC2626',
    heightScale: 1.04,
    shoulderMult: 1.08,
    facialHair: { mustache: 'chevron', beard: 'none', sideburns: 'shortNeat', stubble: 'fiveOClock', stubbleOpacity: 0.35 },
    bodyGear: 'pauldrons',
    bodyGearColor: '#64748B',
    bodyGearAccentColor: '#EF4444',
    weapon: 'sword',
  },
  bandit: {
    key: 'tpl_bandit',
    gender: 'male',
    hairStyle: 'messySpiky',
    hairColor: '#1F2937',
    skinColor: '#D69E76',
    shirtColor: '#7F1D1D',
    bellyColor: '#450A0A',
    pantsColor: '#292524',
    bootColor: '#1C1917',
    eyeColor: '#EA580C',
    heightScale: 1.03,
    facialHair: { mustache: 'none', beard: 'none', sideburns: 'pointed', stubble: 'fiveOClock', stubbleOpacity: 0.4 },
    bodyGear: 'scarf',
    bodyGearColor: '#991B1B',
    weapon: 'dagger',
  },
  'bandit raider': {
    key: 'rpg_bandit_raider',
    gender: 'male',
    hairStyle: 'messySpiky',
    hairColor: '#3B2314',
    skinColor: '#E0AA83',
    shirtColor: '#991B1B',
    bellyColor: '#7F1D1D',
    pantsColor: '#292524',
    bootColor: '#1C1917',
    eyeColor: '#DC2626',
    heightScale: 1.04,
    shoulderMult: 1.08,
    facialHair: { mustache: 'chevron', beard: 'none', sideburns: 'pointed', stubble: 'none' },
    bodyGear: 'pauldrons',
    bodyGearColor: '#44403C',
    bodyGearAccentColor: '#EF4444',
    weapon: 'axe',
  },
  'dark forest cultist': {
    key: 'rpg_cultist',
    gender: 'female',
    hairStyle: 'longStraight',
    hairColor: '#1E1B2E',
    skinColor: '#EBC2A8',
    shirtColor: '#5B21B6',
    bellyColor: '#4C1D95',
    pantsColor: '#1E1B2E',
    bootColor: '#181420',
    eyeColor: '#A855F7',
    lipColor: '#881337',
    heightScale: 0.95,
    skirtStyle: 'rogueTunic',
    skirtColor: '#4C1D95',
    skirtTrimColor: '#C084FC',
    bodyGear: 'cape',
    bodyGearColor: '#3B0764',
    weapon: 'dagger',
  },
  'cave tunnel sentry': {
    key: 'rpg_cave_sentry',
    gender: 'male',
    hairStyle: 'undercut',
    hairColor: '#1E1B18',
    skinColor: '#C68B62',
    shirtColor: '#3730A3',
    bellyColor: '#312E81',
    pantsColor: '#1E293B',
    bootColor: '#111827',
    eyeColor: '#38BDF8',
    heightScale: 1.05,
    shoulderMult: 1.08,
    facialHair: { mustache: 'none', beard: 'none', sideburns: 'none', stubble: 'none' },
    bodyGear: 'pauldrons',
    bodyGearColor: '#475569',
    bodyGearAccentColor: '#818CF8',
    weapon: 'sword',
  },
  'sir alden (companion knight)': {
    key: 'rpg_comp_alden',
    gender: 'male',
    hairStyle: 'pompadour',
    hairColor: '#4A2E1B',
    skinColor: '#F2C6A0',
    shirtColor: '#2563EB',
    bellyColor: '#1D4ED8',
    pantsColor: '#334155',
    bootColor: '#1E293B',
    eyeColor: '#2563EB',
    heightScale: 1.03,
    shoulderMult: 1.06,
    facialHair: { mustache: 'none', beard: 'none', sideburns: 'shortNeat', stubble: 'none' },
    bodyGear: 'pauldrons',
    bodyGearColor: '#94A3B8',
    bodyGearAccentColor: '#FBBF24',
    weapon: 'sword',
  },
  'lyra (companion mage)': {
    key: 'rpg_comp_lyra',
    gender: 'female',
    hairStyle: 'wavyShoulder',
    hairColor: '#7C3E24',
    skinColor: '#F5CCB0',
    shirtColor: '#7E22CE',
    bellyColor: '#6B21A8',
    pantsColor: '#312E81',
    bootColor: '#29201B',
    eyeColor: '#A855F7',
    lipColor: '#C45B72',
    heightScale: 0.95,
    skirtStyle: 'aLineDress',
    skirtColor: '#6B21A8',
    skirtTrimColor: '#FDE68A',
    bodyGear: 'scarf',
    bodyGearColor: '#C084FC',
  },
  'rowan (companion ranger)': {
    key: 'rpg_comp_rowan',
    gender: 'female',
    hairStyle: 'ponytail',
    hairColor: '#B45309',
    skinColor: '#D89B74',
    shirtColor: '#059669',
    bellyColor: '#047857',
    pantsColor: '#3F2E21',
    bootColor: '#29201B',
    eyeColor: '#10B981',
    lipColor: '#B85D6E',
    heightScale: 0.95,
    skirtStyle: 'rogueTunic',
    skirtColor: '#065F46',
    skirtTrimColor: '#FEF3C7',
    bodyGear: 'quiver',
    bodyGearColor: '#78350F',
    bodyGearAccentColor: '#34D399',
  },
  'miller gareth (village peddler)': {
    key: 'rpg_miller_gareth',
    gender: 'male',
    hairStyle: 'shortCrop',
    hairColor: '#6B4226',
    skinColor: '#EEBE9B',
    shirtColor: '#B45309',
    bellyColor: '#92400E',
    pantsColor: '#44352B',
    bootColor: '#3B2F2F',
    eyeColor: '#0D9488',
    heightScale: 1.02,
    facialHair: { mustache: 'chevron', beard: 'none', sideburns: 'shortNeat', stubble: 'none' },
    apronColor: '#F3ECE0',
  },
  'elspeth (village weaver)': {
    key: 'rpg_elspeth_weaver',
    gender: 'female',
    hairStyle: 'longEndCurls',
    hairColor: '#422C1D',
    skinColor: '#C98A5B',
    shirtColor: '#15803D',
    bellyColor: '#166534',
    pantsColor: '#3E4C3A',
    bootColor: '#29201B',
    eyeColor: '#16A34A',
    lipColor: '#A94F64',
    heightScale: 0.94,
    skirtStyle: 'peasantSkirt',
    skirtColor: '#166534',
    skirtTrimColor: '#FEF3C7',
  },
  'old toma (bridge watchman)': {
    key: 'rpg_old_toma',
    gender: 'male',
    hairStyle: 'sidePart',
    hairColor: '#D1D5DB',
    skinColor: '#E5B28C',
    shirtColor: '#475569',
    bellyColor: '#334155',
    pantsColor: '#1F2937',
    bootColor: '#1C1917',
    eyeColor: '#0284C7',
    heightScale: 1.0,
    facialHair: { mustache: 'walrus', beard: 'shortBoxed', sideburns: 'connectedFull', stubble: 'none' },
    bodyGear: 'scarf',
    bodyGearColor: '#B45309',
  },
};

const FALLBACK_FEMALE_POOL: Omit<HumanoidCastProfile, 'key'>[] = [
  {
    gender: 'female',
    hairStyle: 'longStraight',
    hairColor: '#5C3317',
    skinColor: '#F4C9AA',
    shirtColor: '#9D174D',
    pantsColor: '#312E81',
    bootColor: '#29201B',
    eyeColor: '#2563EB',
    lipColor: '#C55B73',
    heightScale: 0.95,
    skirtStyle: 'aLineDress',
    skirtColor: '#831843',
    skirtTrimColor: '#FDE68A',
  },
  {
    gender: 'female',
    hairStyle: 'bobFlip',
    hairColor: '#B45309',
    skinColor: '#D99B72',
    shirtColor: '#0F766E',
    pantsColor: '#1E293B',
    bootColor: '#292524',
    eyeColor: '#0D9488',
    lipColor: '#CA6676',
    heightScale: 0.87,
    waistMult: 0.72,
    limbMult: 0.76,
    skirtStyle: 'midiPleated',
    skirtColor: '#115E59',
    skirtTrimColor: '#CCFBF1',
    headGear: 'strawHat',
    headGearColor: '#E2C67C',
    headGearAccentColor: '#0F766E',
  },
  {
    gender: 'female',
    hairStyle: 'highBun',
    hairColor: '#111827',
    skinColor: '#B9784E',
    shirtColor: '#6B21A8',
    pantsColor: '#312E81',
    bootColor: '#1C1917',
    eyeColor: '#7C3AED',
    lipColor: '#A8445E',
    heightScale: 1.07,
    waistMult: 0.75,
    limbMult: 0.78,
    skirtStyle: 'peasantSkirt',
    skirtColor: '#581C87',
    skirtTrimColor: '#F3E8FF',
  },
  {
    gender: 'female',
    hairStyle: 'wavyShoulder',
    hairColor: '#D4A349',
    skinColor: '#F7D2BA',
    shirtColor: '#B45309',
    pantsColor: '#3E2E24',
    bootColor: '#3B2F2F',
    eyeColor: '#15803D',
    lipColor: '#C86472',
    heightScale: 0.92,
    waistMult: 1.16,
    hipMult: 1.2,
    skirtStyle: 'aLineDress',
    skirtColor: '#92400E',
    skirtTrimColor: '#FEF3C7',
    apronColor: '#FAF4E8',
  },
  {
    gender: 'female',
    hairStyle: 'curlyAfro',
    hairColor: '#18181B',
    skinColor: '#8D5524',
    shirtColor: '#0369A1',
    pantsColor: '#1E293B',
    bootColor: '#29201B',
    eyeColor: '#0EA5E9',
    lipColor: '#9E3E56',
    heightScale: 0.96,
    skirtStyle: 'midiPleated',
    skirtColor: '#075985',
    skirtTrimColor: '#FEF08A',
  },
  {
    gender: 'female',
    isElder: true,
    hairStyle: 'braidedCrown',
    hairColor: '#D1D5DB',
    skinColor: '#ECC2A5',
    shirtColor: '#4D7C0F',
    pantsColor: '#365314',
    bootColor: '#3B2F2F',
    eyeColor: '#65A30D',
    lipColor: '#B55D6D',
    heightScale: 0.89,
    waistMult: 1.12,
    skirtStyle: 'peasantSkirt',
    skirtColor: '#3F6212',
    skirtTrimColor: '#FEF3C7',
    bodyGear: 'scarf',
    bodyGearColor: '#D97706',
  },
  {
    gender: 'female',
    hairStyle: 'ponytail',
    hairColor: '#9A3412',
    skinColor: '#F2C6A5',
    shirtColor: '#15803D',
    pantsColor: '#334155',
    bootColor: '#292524',
    eyeColor: '#16A34A',
    lipColor: '#C25F6E',
    heightScale: 1.04,
    waistMult: 0.72,
    limbMult: 0.78,
    skirtStyle: 'none',
    headGear: 'beret',
    headGearColor: '#166534',
    headGearAccentColor: '#FEF08A',
  },
];

const FALLBACK_MALE_POOL: Omit<HumanoidCastProfile, 'key'>[] = [
  {
    gender: 'male',
    hairStyle: 'sidePart',
    hairColor: '#0F172A',
    skinColor: '#F2C6A0',
    shirtColor: '#1E40AF',
    pantsColor: '#334155',
    bootColor: '#292524',
    eyeColor: '#2563EB',
    heightScale: 1.0,
    facialHair: { mustache: 'none', beard: 'none', sideburns: 'none', stubble: 'none' },
  },
  {
    gender: 'male',
    hairStyle: 'shortCrop',
    hairColor: '#3B2314',
    skinColor: '#D89B74',
    shirtColor: '#166534',
    pantsColor: '#374151',
    bootColor: '#29201B',
    eyeColor: '#047857',
    heightScale: 0.88,
    waistMult: 1.24,
    shoulderMult: 1.06,
    facialHair: { mustache: 'walrus', beard: 'shortBoxed', sideburns: 'shortNeat', stubble: 'none' },
    headGear: 'strawHat',
    headGearColor: '#DFC37E',
    headGearAccentColor: '#166534',
  },
  {
    gender: 'male',
    hairStyle: 'surferCurtains',
    hairColor: '#92400E',
    skinColor: '#F5CCB0',
    shirtColor: '#9A3412',
    pantsColor: '#3E3227',
    bootColor: '#3B2F2F',
    eyeColor: '#0284C7',
    heightScale: 1.12,
    waistMult: 0.8,
    limbMult: 0.84,
    shoulderMult: 0.92,
    facialHair: { mustache: 'classicStraight', beard: 'none', sideburns: 'none', stubble: 'none' },
  },
  {
    gender: 'male',
    isElder: true,
    hairStyle: 'pompadour',
    hairColor: '#D1D5DB',
    skinColor: '#E5B28B',
    shirtColor: '#7C2D12',
    pantsColor: '#1F2937',
    bootColor: '#1C1917',
    eyeColor: '#475569',
    heightScale: 0.96,
    waistMult: 1.18,
    facialHair: { mustache: 'handlebar', beard: 'fullTrimmed', sideburns: 'connectedFull', stubble: 'none' },
    eyewear: 'classicGlasses',
    bodyGear: 'scarf',
    bodyGearColor: '#F59E0B',
  },
  {
    gender: 'male',
    hairStyle: 'undercut',
    hairColor: '#18181B',
    skinColor: '#8D5524',
    shirtColor: '#0F766E',
    pantsColor: '#1E293B',
    bootColor: '#111827',
    eyeColor: '#38BDF8',
    heightScale: 1.06,
    shoulderMult: 1.12,
    limbMult: 1.08,
    facialHair: { mustache: 'none', beard: 'none', sideburns: 'none', stubble: 'fiveOClock', stubbleOpacity: 0.32 },
    headGear: 'adventurerCap',
    headGearColor: '#0F766E',
    headGearAccentColor: '#FDE68A',
  },
  {
    gender: 'male',
    isElder: true,
    hairStyle: 'sidePart',
    hairColor: '#E5E7EB',
    skinColor: '#F0C09B',
    shirtColor: '#475569',
    pantsColor: '#1E293B',
    bootColor: '#292524',
    eyeColor: '#3B82F6',
    heightScale: 1.04,
    waistMult: 0.84,
    limbMult: 0.86,
    facialHair: { mustache: 'chevron', beard: 'vanDyke', sideburns: 'shortNeat', stubble: 'none' },
    eyewear: 'roundGlasses',
    headGear: 'beret',
    headGearColor: '#334155',
    headGearAccentColor: '#F59E0B',
  },
  {
    gender: 'male',
    hairStyle: 'shortCrop',
    hairColor: '#B45309',
    skinColor: '#F6CEB2',
    shirtColor: '#B45309',
    pantsColor: '#292524',
    bootColor: '#1C1917',
    eyeColor: '#15803D',
    heightScale: 0.86,
    waistMult: 0.82,
    limbMult: 0.85,
    facialHair: { mustache: 'none', beard: 'none', sideburns: 'none', stubble: 'none' },
  },
];

export function resolveCastProfileForEntity(entity: Pick<LevelEntity, 'id' | 'name' | 'kind' | 'styleTint'>): HumanoidCastProfile {
  const normalizedName = entity.name.trim().toLowerCase();
  const exact = FLOATING_ISLAND_HUMANOID_PROFILES[normalizedName];
  if (exact) {
    return exact;
  }

  // Match any prefix/keyword inside name
  for (const [key, prof] of Object.entries(FLOATING_ISLAND_HUMANOID_PROFILES)) {
    if (normalizedName.includes(key)) {
      return prof;
    }
  }

  const h = hashString32(entity.name || entity.id);
  const femaleHint = /\b(woman|girl|lady|queen|princess|maiden|witch|sister|daughter|shepherdess|ferrywoman|barmaid|waitress|herbalist|seamstress|vesper|maren|clover|marta|astrid|hazel|tansy|rowan|elena|aria|lyra|sera|bessie|tamsin|zelda|agatha|griselda|morgana|greta|nora|elsa|gertie|piper|clara|baker|sweeper)\b/i.test(
    entity.name
  );
  const isFemale = femaleHint || h % 2 === 1;
  const pool = isFemale ? FALLBACK_FEMALE_POOL : FALLBACK_MALE_POOL;
  const picked = pool[h % pool.length];
  const shirtColor = entity.styleTint && entity.styleTint !== '#FFFFFF' ? entity.styleTint : picked.shirtColor;
  const weapon: HumanoidWeaponStyle | undefined =
    entity.kind === 'baddie' && !picked.heldProp ? (isFemale ? 'dagger' : h % 3 === 0 ? 'axe' : 'sword') : undefined;
  return {
    ...picked,
    key: `auto_${entity.kind}_${h.toString(36)}`,
    shirtColor,
    skirtColor: picked.skirtColor ?? shirtColor,
    weapon,
  };
}

/**
 * Adapts the user's saved Standard Humanoid `CharacterMakerDoc` cleanly for an individualized
 * male or female Floating Island NPC / villager / humanoid enemy.
 */
export function adaptHumanoidDocForProfile(
  baseDoc: CharacterMakerDoc,
  profile: HumanoidCastProfile
): CharacterMakerDoc {
  const doc = cloneCharacterDoc(baseDoc);
  const heroDefaults = createCharacterPresetDoc('standardHumanoid');
  const skin = profile.skinColor || doc.head.color || '#F2C6A0';
  const neckSkin = shadeHexColor(skin, -0.045);
  const noseSkin = shadeHexColor(skin, -0.06);
  const lidSkin = shadeHexColor(skin, -0.14);
  const shirt = profile.shirtColor || doc.torso.color || '#2563EB';
  const bellyCloth = profile.bellyColor || shadeHexColor(shirt, -0.05);
  const pants = profile.pantsColor || doc.hips.color || '#334155';
  const lowerLegCloth = shadeHexColor(pants, 0.06);
  const boots = profile.bootColor || doc.extremityTipColor || '#292524';
  const hairColor = profile.hairColor || doc.hairColor || '#010913';
  const profileSeed = hashString32(profile.key);

  doc.presetId = 'standardHumanoid';
  doc.materialFinish = doc.materialFinish ?? 'toonSatin';
  doc.blendSmoothness = Math.min(0.036, doc.blendSmoothness ?? 0.026);

  // Ensure sculpted Hero jaw & 3D smiling mouth recess exist cleanly even on legacy saved docs
  if (!doc.headJaw) {
    doc.headJaw = { ...heroDefaults.headJaw!, color: skin };
  } else {
    doc.headJaw.color = skin;
  }
  if (!doc.mouthRecess?.enabled && heroDefaults.mouthRecess) {
    doc.mouthRecess = cloneCharacterDoc(heroDefaults).mouthRecess;
  }

  doc.head.color = skin;
  doc.neck.color = neckSkin;
  doc.earColor = skin;
  doc.earOffsetY = doc.earOffsetY ?? -0.028;
  doc.noseColor = noseSkin;
  doc.eyelidColor = lidSkin;
  if (doc.eyeSideConfig) {
    doc.eyeSideConfig.left.eyelidColor = lidSkin;
    doc.eyeSideConfig.right.eyelidColor = lidSkin;
    doc.eyeSideConfig.left.irisColor = profile.eyeColor ?? doc.irisColor ?? '#3B82F6';
    doc.eyeSideConfig.right.irisColor = profile.eyeColor ?? doc.irisColor ?? '#3B82F6';
  }

  doc.torso.color = shirt;
  doc.belly.color = bellyCloth;
  doc.hips.color = profile.skirtStyle && profile.skirtStyle !== 'none' ? shirt : pants;
  doc.upperLeg.color = pants;
  doc.lowerLeg.color = lowerLegCloth;
  doc.extremityTipColor = boots;

  // Exposed forearms on fitted sleeves
  doc.upperArm.color = shirt;
  doc.lowerArm.color = skin;

  // Eye, brow & mouth colors
  doc.irisColor = profile.eyeColor ?? doc.irisColor ?? '#2563EB';
  doc.hairColor = hairColor;
  doc.hairAccentColor = profile.hairAccentColor ?? doc.hairAccentColor;
  doc.eyebrowColor = shadeHexColor(hairColor, -0.08);
  if (doc.eyebrowSideConfig) {
    doc.eyebrowSideConfig.left.color = doc.eyebrowColor;
    doc.eyebrowSideConfig.right.color = doc.eyebrowColor;
  }
  doc.hairStyle = profile.hairStyle;
  doc.hairConfig = createHairPresetConfig(profile.hairStyle);
  // Subtle natural back-length variation while keeping thick fullness & snug back wrap
  if (doc.hairConfig.backLength !== undefined) {
    const backVar = (((profileSeed % 17) - 8) / 8) * 0.08;
    doc.hairConfig.backLength = THREE.MathUtils.clamp(doc.hairConfig.backLength + backVar, 0.55, 1.9);
  }
  doc.hairScale = profile.gender === 'female' ? 1.03 : 1.0;

  if (profile.gender === 'female') {
    const shMult = profile.shoulderMult ?? 0.78;
    const waistMult = profile.waistMult ?? 0.74;
    const hipMult = profile.hipMult ?? 1.07;
    const limbMult = profile.limbMult ?? 0.78;

    doc.shoulderWidth = doc.shoulderWidth * shMult;
    doc.hipWidth = doc.hipWidth * hipMult;
    doc.legStanceWidth = doc.legStanceWidth * 0.90;
    doc.armSpreadDeg = Math.min(36, Math.max(24, doc.armSpreadDeg * 0.92));

    // Smaller feminine cranium & sleeker oval jaw/chin + neck
    doc.head.startRadius *= 0.92;
    doc.head.midRadius *= 0.95;
    doc.head.endRadius *= 0.94;
    if (doc.headJaw) {
      doc.headJaw.startRadius *= 0.91;
      doc.headJaw.midRadius *= 0.88;
      doc.headJaw.endRadius *= 0.90;
      doc.headJaw.squashX = (doc.headJaw.squashX ?? 0.9) * 0.91;
    }
    doc.neck.startRadius *= 0.82;
    doc.neck.midRadius *= 0.82;
    doc.neck.endRadius *= 0.84;

    // Tapered ribcage & cinched waist curving cleanly to hips
    doc.torso.startRadius *= 0.84;
    doc.torso.midRadius *= 0.86;
    doc.torso.endRadius *= 0.83;
    doc.torso.squashX = (doc.torso.squashX ?? 1.28) * 0.88;
    doc.torso.squashZ = (doc.torso.squashZ ?? 0.84) * 0.95;

    doc.belly.startRadius *= waistMult;
    doc.belly.midRadius *= waistMult * 0.96;
    doc.belly.endRadius *= Math.max(0.84, waistMult * 1.04);
    doc.belly.squashX = (doc.belly.squashX ?? 1.15) * (waistMult > 1.05 ? 1.04 : 0.86);
    doc.belly.squashZ = (doc.belly.squashZ ?? 0.88) * (waistMult > 1.05 ? 1.16 : 0.90);

    doc.hips.startRadius *= 0.94;
    doc.hips.midRadius *= hipMult;
    doc.hips.endRadius *= 1.02;
    doc.hips.squashX = (doc.hips.squashX ?? 1.18) * 1.06;

    // Slender or fuller limbs preserving Hero leg taper
    doc.upperArm.startRadius *= limbMult;
    doc.upperArm.midRadius *= limbMult;
    doc.upperArm.endRadius *= limbMult;
    doc.upperArm.length *= 0.94;

    doc.lowerArm.startRadius *= limbMult * 0.96;
    doc.lowerArm.midRadius *= limbMult * 0.95;
    doc.lowerArm.endRadius *= limbMult * 0.92;
    doc.lowerArm.length *= 0.94;

    const femaleLegLimbMult = Math.max(0.84, limbMult * 1.08);
    doc.upperLeg.startRadius *= femaleLegLimbMult;
    doc.upperLeg.midRadius *= femaleLegLimbMult * 0.97;
    doc.upperLeg.endRadius *= femaleLegLimbMult * 0.95;
    doc.upperLeg.length *= 0.98;

    doc.lowerLeg.startRadius *= femaleLegLimbMult * 0.95;
    doc.lowerLeg.midRadius *= femaleLegLimbMult * 0.92;
    doc.lowerLeg.endRadius *= femaleLegLimbMult * 0.94;
    doc.lowerLeg.length *= 0.98;

    doc.handScale = (doc.handScale ?? 1.3) * 0.78;
    doc.footScale = (doc.footScale ?? 1.45) * 0.82;
    doc.earSize = (doc.earSize ?? 0.95) * 0.84;
    doc.noseSize = (doc.noseSize ?? 0.032) * 0.78;

    // Soft arched eyebrows, gentle almond eyes, warm lip color
    doc.eyebrowEnabled = true;
    doc.eyebrowExpression = 'friendly';
    doc.eyebrowThickness = Math.max(0.0045, (doc.eyebrowThickness ?? 0.006) * 0.78);
    doc.eyebrowWidth = (doc.eyebrowWidth ?? 0.052) * 0.90;
    doc.eyebrowArch = Math.max(doc.eyebrowArch ?? 0, 0.44);
    doc.eyebrowTiltDeg = 6;
    doc.eyebrowHeight = (doc.eyebrowHeight ?? 0.006) + 0.002;
    if (doc.eyebrowSideConfig) {
      for (const s of ['left', 'right'] as const) {
        doc.eyebrowSideConfig[s].thickness = doc.eyebrowThickness;
        doc.eyebrowSideConfig[s].width = doc.eyebrowWidth;
        doc.eyebrowSideConfig[s].arch = doc.eyebrowArch;
        doc.eyebrowSideConfig[s].tiltDeg = 6;
        doc.eyebrowSideConfig[s].height = doc.eyebrowHeight;
      }
    }

    doc.eyeSize = (doc.eyeSize ?? 0.026) * 1.06;
    doc.eyeAspectX = 1.04;
    doc.eyeAspectY = 0.96;
    doc.eyelidTiltDeg = 6;
    if (doc.eyeSideConfig) {
      for (const s of ['left', 'right'] as const) {
        doc.eyeSideConfig[s].size = doc.eyeSize;
        doc.eyeSideConfig[s].aspectX = doc.eyeAspectX;
        doc.eyeSideConfig[s].aspectY = doc.eyeAspectY;
        doc.eyeSideConfig[s].eyelidTiltDeg = 6;
      }
    }

    doc.mouthStyle = doc.mouthStyle === 'none' ? 'smile' : doc.mouthStyle;
    doc.mouthSize = (doc.mouthSize ?? 0.85) * 0.88;
    doc.mouthColor = profile.lipColor ?? '#C25E70';
    if (doc.mouthRecess) {
      doc.mouthRecess.lipColor = profile.lipColor ?? '#C25E70';
      doc.mouthRecess.lipTint = Math.max(doc.mouthRecess.lipTint ?? 0.32, 0.42);
      doc.mouthRecess.width *= 0.92;
      doc.mouthRecess.height *= 0.92;
    }

    // Strictly remove facial hair for women
    const cleanFH = createDefaultFacialHairConfig(hairColor);
    doc.facialHair = cleanFH;
  } else {
    const shMult = profile.shoulderMult ?? 1.0;
    const waistMult = profile.waistMult ?? 1.0;
    const limbMult = profile.limbMult ?? 1.0;

    if (shMult !== 1.0) {
      doc.shoulderWidth *= shMult;
      doc.torso.startRadius *= 0.98 + (shMult - 1) * 0.5;
      doc.torso.midRadius *= shMult;
      doc.torso.endRadius *= shMult;
    }
    if (waistMult !== 1.0) {
      doc.belly.startRadius *= waistMult;
      doc.belly.midRadius *= waistMult;
      doc.belly.endRadius *= waistMult;
      doc.belly.squashZ = (doc.belly.squashZ ?? 0.9) * (waistMult > 1 ? 1 + (waistMult - 1) * 0.72 : 0.94);
      doc.hips.midRadius *= 1 + (waistMult - 1) * 0.55;
      if (waistMult > 1.15 && doc.headJaw) {
        doc.headJaw.midRadius *= 1.06;
      }
    }
    if (limbMult !== 1.0) {
      doc.upperArm.startRadius *= limbMult;
      doc.upperArm.midRadius *= limbMult;
      doc.upperArm.endRadius *= limbMult;
      doc.lowerArm.startRadius *= limbMult;
      doc.lowerArm.midRadius *= limbMult;
      doc.lowerArm.endRadius *= limbMult;
      doc.handScale = (doc.handScale ?? 1.3) * (1 + (limbMult - 1) * 0.45);
      doc.upperLeg.startRadius *= limbMult;
      doc.upperLeg.midRadius *= limbMult;
      doc.lowerLeg.startRadius *= limbMult;
      doc.lowerLeg.midRadius *= limbMult;
    }

    // Apply explicit clean-shaven / mustache-only / beard combo
    const fh: CharacterFacialHairConfig = createDefaultFacialHairConfig(hairColor);
    fh.matchHairColor = true;
    fh.color = hairColor;
    const spec = profile.facialHair;
    if (spec) {
      fh.mustache = createMustachePresetConfig(spec.mustache ?? 'none');
      fh.beard = createBeardPresetConfig(spec.beard ?? 'none');
      fh.sideburns = createSideburnsPresetConfig(spec.sideburns ?? 'none');
      const st = createDefaultStubbleConfig();
      st.style = spec.stubble ?? 'none';
      st.opacity = spec.stubbleOpacity ?? 0.36;
      st.color = hairColor;
      fh.stubble = st;
    }
    doc.facialHair = fh;
  }

  // Configure built-in character addons (strictly zero glasses/goggles except explicitly on older men)
  const addons: CharacterAddonConfig = {
    ...createDefaultAddonConfig(),
    ...(doc.addons ?? {}),
    eyewear: 'none',
  };
  const allowEyewearForElderMan =
    profile.gender === 'male' && Boolean(profile.isElder || /old\s+toma|scholar|sterling/i.test(profile.key));
  if (allowEyewearForElderMan && profile.eyewear && profile.eyewear !== 'none') {
    addons.eyewear = profile.eyewear;
  }
  if (profile.headGear) {
    addons.headGear = profile.headGear;
    if (profile.headGearColor) addons.headGearColor = profile.headGearColor;
    if (profile.headGearAccentColor) addons.headGearAccentColor = profile.headGearAccentColor;
  }
  if (profile.bodyGear) {
    addons.bodyGear = profile.bodyGear;
    if (profile.bodyGearColor) addons.bodyGearColor = profile.bodyGearColor;
    if (profile.bodyGearAccentColor) addons.bodyGearAccentColor = profile.bodyGearAccentColor;
  }
  doc.addons = addons;

  return doc;
}

function buildPleatedSkirtGeometry(
  topRadiusX: number,
  topRadiusZ: number,
  bottomRadiusX: number,
  bottomRadiusZ: number,
  height: number,
  pleatCount: number,
  pleatDepth: number,
  asymmetry = 0
): THREE.BufferGeometry {
  const radialSegs = 28;
  const heightSegs = 8;
  const geom = new THREE.CylinderGeometry(1, 1, height, radialSegs, heightSegs, true);
  geom.translate(0, -height * 0.5, 0);

  const pos = geom.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const v = THREE.MathUtils.clamp(-y / Math.max(0.01, height), 0, 1); // 0 = waist, 1 = hem
    const theta = Math.atan2(z, x);

    const curve = Math.pow(v, 0.85);
    const rx = THREE.MathUtils.lerp(topRadiusX, bottomRadiusX, curve);
    const rz = THREE.MathUtils.lerp(topRadiusZ, bottomRadiusZ, curve);
    const pleat = Math.sin(theta * pleatCount) * pleatDepth * curve;
    const flutter = asymmetry > 0 ? Math.sin(theta * 3 + 0.6) * asymmetry * curve : 0;

    const unitX = Math.cos(theta);
    const unitZ = Math.sin(theta);
    pos.setX(i, unitX * (rx + pleat));
    pos.setZ(i, unitZ * (rz + pleat));
    pos.setY(i, y + flutter);
  }
  geom.computeVertexNormals();
  return geom;
}

function buildEnemyMeleeWeaponMesh(weapon: Exclude<HumanoidWeaponStyle, 'none'>): THREE.Group {
  const grp = new THREE.Group();
  grp.name = `HumanoidWeapon_${weapon}`;
  const steelMat = new THREE.MeshStandardMaterial({
    color: '#CBD5E1',
    roughness: 0.28,
    metalness: 0.82,
  });
  const guardMat = new THREE.MeshStandardMaterial({
    color: '#D97706',
    roughness: 0.36,
    metalness: 0.72,
  });
  const gripMat = new THREE.MeshStandardMaterial({
    color: '#451A03',
    roughness: 0.82,
  });

  if (weapon === 'sword') {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.019, 0.14, 8), gripMat);
    const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), guardMat);
    pommel.position.y = -0.078;
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.022, 0.032), guardMat);
    guard.position.y = 0.068;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.48, 0.012), steelMat);
    blade.position.y = 0.31;
    blade.castShadow = true;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.09, 4), steelMat);
    tip.rotation.y = Math.PI * 0.25;
    tip.position.y = 0.58;
    grp.add(grip, pommel, guard, blade, tip);
  } else if (weapon === 'axe') {
    const haft = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.021, 0.58, 8), gripMat);
    haft.position.y = 0.20;
    haft.castShadow = true;
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.08, 8), guardMat);
    collar.position.y = 0.44;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.14, 0.03), steelMat);
    head.position.set(0, 0.44, 0.075);
    head.castShadow = true;
    const edge = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.022, 10, 1, false, -0.7, 1.4), steelMat);
    edge.rotation.z = Math.PI * 0.5;
    edge.position.set(0, 0.44, 0.14);
    grp.add(haft, collar, head, edge);
  } else {
    // rogue dagger
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.11, 8), gripMat);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.018, 0.026), guardMat);
    guard.position.y = 0.055;
    const blade = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.28, 4), steelMat);
    blade.rotation.y = Math.PI * 0.25;
    blade.position.y = 0.20;
    blade.castShadow = true;
    grp.add(grip, guard, blade);
  }

  // Orient forward (+Z/+Y) out of the Standard Humanoid hand bone
  grp.rotation.x = Math.PI * 0.42;
  grp.position.set(0, -0.025, 0.025);
  return grp;
}

/**
 * Attaches sculpted 3D feminine skirts/dresses, waist sashes, worker aprons,
 * and enemy melee weapons onto the actual `Hips` and `RightHand` bones inside the
 * rig clone so sitting, walking, running, and combat swing naturally with the skeleton.
 */
export function decorateHumanoidCustomInstance(
  inst: CustomModelInstance,
  doc: CharacterMakerDoc,
  profile: HumanoidCastProfile
): void {
  const hipsBone = inst.modelRoot.getObjectByName('Hips');
  const rightHandBone = inst.modelRoot.getObjectByName('RightHand');

  if (hipsBone && profile.skirtStyle && profile.skirtStyle !== 'none') {
    const skirtColor = profile.skirtColor || profile.shirtColor || '#3B82F6';
    const trimColor = profile.skirtTrimColor || '#FEF3C7';
    const isDress = profile.skirtStyle === 'aLineDress' || profile.skirtStyle === 'midiPleated';
    const isRogue = profile.skirtStyle === 'rogueTunic';
    const skirtLen =
      profile.skirtStyle === 'midiPleated'
        ? 0.52
        : profile.skirtStyle === 'aLineDress'
        ? 0.46
        : isRogue
        ? 0.34
        : 0.44;
    const waistR = Math.max(0.115, doc.belly.endRadius * 1.06);
    const waistX = waistR * (doc.belly.squashX ?? 1.02) + 0.018;
    const waistZ = waistR * (doc.belly.squashZ ?? 0.90) + 0.016;
    const flareMult =
      profile.skirtStyle === 'midiPleated'
        ? 2.15
        : profile.skirtStyle === 'aLineDress'
        ? 1.95
        : isRogue
        ? 1.68
        : 2.05;

    const skirtMat = new THREE.MeshStandardMaterial({
      color: skirtColor,
      roughness: 0.72,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: trimColor,
      roughness: 0.65,
      metalness: 0.06,
      side: THREE.DoubleSide,
    });

    const skirtGroup = new THREE.Group();
    skirtGroup.name = 'FeminineSkirtAttachment';
    // Sit right above pelvis waist line on Hips bone
    skirtGroup.position.set(0, Math.max(0.055, doc.hips.length * 0.46), 0);

    const mainGeom = buildPleatedSkirtGeometry(
      waistX,
      waistZ,
      waistX * flareMult,
      waistZ * (flareMult * 0.94),
      skirtLen,
      isRogue ? 8 : 12,
      isRogue ? 0.012 : 0.022,
      isRogue ? 0.032 : 0
    );
    const mainMesh = new THREE.Mesh(mainGeom, skirtMat);
    mainMesh.castShadow = true;
    mainMesh.receiveShadow = true;
    skirtGroup.add(mainMesh);

    // Waist sash / belt band
    const sashGeom = new THREE.CylinderGeometry(waistX * 1.02, waistX * 1.03, 0.055, 20, 1, true);
    sashGeom.scale(1, 1, waistZ / Math.max(0.05, waistX));
    const sashMesh = new THREE.Mesh(sashGeom, isDress ? trimMat : new THREE.MeshStandardMaterial({ color: '#5C3A21', roughness: 0.7 }));
    sashMesh.position.y = -0.015;
    skirtGroup.add(sashMesh);

    // Subtle decorative lower hem ribbon
    if (!isRogue) {
      const hemGeom = buildPleatedSkirtGeometry(
        waistX * (flareMult * 0.94),
        waistZ * (flareMult * 0.94 * 0.94),
        waistX * flareMult * 1.015,
        waistZ * (flareMult * 0.94) * 1.015,
        0.045,
        12,
        0.022
      );
      const hemMesh = new THREE.Mesh(hemGeom, trimMat);
      hemMesh.position.y = -(skirtLen - 0.043);
      skirtGroup.add(hemMesh);
    }

    hipsBone.add(skirtGroup);
  }

  // Front worker/villager apron draped from lower Spine down past Hips
  if (hipsBone && profile.apronColor) {
    const apronMat = new THREE.MeshStandardMaterial({
      color: profile.apronColor,
      roughness: 0.78,
      side: THREE.DoubleSide,
    });
    const frontZ = (doc.belly.midRadius * (doc.belly.squashZ ?? 0.9)) + 0.032;
    const apronGroup = new THREE.Group();
    apronGroup.name = 'VillagerApronAttachment';

    const bib = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.02), apronMat);
    bib.position.set(0, doc.hips.length * 0.5 + 0.16, frontZ - 0.008);
    bib.rotation.x = -0.08;
    const skirtPanel = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.30, 0.024), apronMat);
    skirtPanel.position.set(0, doc.hips.length * 0.5 - 0.10, frontZ + 0.018);
    skirtPanel.rotation.x = -0.11;
    skirtPanel.castShadow = true;

    const strap = new THREE.Mesh(new THREE.TorusGeometry(Math.max(0.11, doc.belly.midRadius * 1.06), 0.014, 6, 18), apronMat);
    strap.rotation.x = Math.PI * 0.5;
    strap.scale.y = 0.86;
    strap.position.set(0, doc.hips.length * 0.5 + 0.04, 0);

    apronGroup.add(bib, skirtPanel, strap);
    hipsBone.add(apronGroup);
  }

  if (rightHandBone && profile.heldProp) {
    const propMesh = buildHumanoidHeldPropMesh(profile.heldProp);
    rightHandBone.add(propMesh);
  } else if (rightHandBone && profile.weapon && profile.weapon !== 'none') {
    const weaponMesh = buildEnemyMeleeWeaponMesh(profile.weapon);
    rightHandBone.add(weaponMesh);
  }
}

export function buildHumanoidHeldPropMesh(
  prop: 'broom' | 'breadBasket' | 'tongsHorseshoe' | 'witchStaff'
): THREE.Group {
  const grp = new THREE.Group();
  grp.name = `HumanoidHeldProp_${prop}`;
  const woodMat = new THREE.MeshStandardMaterial({ color: '#784A24', roughness: 0.82 });
  const strawMat = new THREE.MeshStandardMaterial({ color: '#E2BA64', roughness: 0.88 });
  const ironMat = new THREE.MeshStandardMaterial({ color: '#2E3238', roughness: 0.38, metalness: 0.82 });

  if (prop === 'broom') {
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 1.04, 8), woodMat);
    handle.position.set(0, -0.22, 0.04);
    handle.castShadow = true;
    const headBand = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.05, 8), ironMat);
    headBand.position.set(0, -0.68, 0.04);
    const bristles = new THREE.Mesh(new THREE.ConeGeometry(0.145, 0.28, 11), strawMat);
    bristles.position.set(0, -0.82, 0.04);
    bristles.castShadow = true;
    grp.add(handle, headBand, bristles);
    grp.rotation.x = 0.56;
    grp.position.set(0, -0.02, 0.02);
  } else if (prop === 'breadBasket') {
    const wickerMat = new THREE.MeshStandardMaterial({ color: '#A16E3B', roughness: 0.88 });
    const wickerRimMat = new THREE.MeshStandardMaterial({ color: '#835428', roughness: 0.86 });
    const crustMat = new THREE.MeshStandardMaterial({ color: '#D98A3A', roughness: 0.72 });
    const paleScoreMat = new THREE.MeshStandardMaterial({ color: '#F6DF9F', roughness: 0.78 });

    const basket = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.125, 0.13, 12), wickerMat);
    base.castShadow = true;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.018, 6, 16), wickerRimMat);
    rim.rotation.x = Math.PI * 0.5;
    rim.position.y = 0.065;
    const archHandle = new THREE.Mesh(
      new THREE.TorusGeometry(0.155, 0.014, 6, 16, Math.PI),
      wickerRimMat
    );
    archHandle.position.y = 0.065;
    basket.add(base, rim, archHandle);

    // Three golden crusty loaves nestled inside the basket
    const boule = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 8), crustMat);
    boule.scale.set(1.15, 0.78, 1.0);
    boule.position.set(-0.04, 0.075, 0.02);
    boule.castShadow = true;
    const boule2 = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 8), paleScoreMat);
    boule2.scale.set(1.08, 0.75, 0.95);
    boule2.position.set(0.055, 0.072, -0.03);
    const baguette = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.16, 4, 8), crustMat);
    baguette.rotation.set(0.18, 0.45, Math.PI * 0.42);
    baguette.position.set(0.04, 0.105, 0.045);
    baguette.castShadow = true;
    basket.add(boule, boule2, baguette);

    basket.position.set(0.02, -0.09, 0.13);
    grp.add(basket);
  } else if (prop === 'tongsHorseshoe') {
    // Long iron blacksmith tongs holding a glowing orange-hot U-shaped horseshoe out in front
    const gripLen = 0.76;
    for (const side of [-0.018, 0.018]) {
      const tongArm = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, gripLen, 6), ironMat);
      tongArm.position.set(side * 0.8, 0, gripLen * 0.42);
      tongArm.rotation.x = Math.PI * 0.5;
      tongArm.rotation.z = side > 0 ? -0.03 : 0.03;
      tongArm.castShadow = true;
      grp.add(tongArm);
    }
    const hingePin = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.045, 8), ironMat);
    hingePin.position.set(0, 0, 0.52);
    const hotShoeMat = new THREE.MeshStandardMaterial({
      color: '#FF8A2B',
      emissive: '#FF3D00',
      emissiveIntensity: 2.8,
      roughness: 0.25,
    });
    // U-shaped glowing horseshoe held squarely at the tip of the tongs
    const horseshoe = new THREE.Mesh(
      new THREE.TorusGeometry(0.095, 0.022, 8, 14, Math.PI * 1.45),
      hotShoeMat
    );
    horseshoe.rotation.x = Math.PI * 0.5;
    horseshoe.rotation.z = -Math.PI * 0.22;
    horseshoe.position.set(0, 0.005, 0.80);
    grp.add(hingePin, horseshoe);
    grp.position.set(0, -0.02, 0.03);
  } else if (prop === 'witchStaff') {
    const darkWoodMat = new THREE.MeshStandardMaterial({ color: '#1F1426', roughness: 0.9 });
    const orbMat = new THREE.MeshStandardMaterial({
      color: '#A3E635',
      emissive: '#65A30D',
      emissiveIntensity: 1.45,
      roughness: 0.2,
    });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 1.32, 7), darkWoodMat);
    shaft.position.set(0, 0.36, 0.02);
    shaft.castShadow = true;
    const forkL = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.015, 0.16, 6), darkWoodMat);
    forkL.position.set(-0.04, 1.05, 0.02);
    forkL.rotation.z = 0.45;
    const forkR = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.015, 0.16, 6), darkWoodMat);
    forkR.position.set(0.04, 1.05, 0.02);
    forkR.rotation.z = -0.45;
    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.068, 1), orbMat);
    orb.position.set(0, 1.12, 0.02);
    grp.add(shaft, forkL, forkR, orb);
    grp.rotation.x = 0.18;
    grp.position.set(0, -0.04, 0.03);
  }

  return grp;
}

/**
 * Instantiates the user's saved Standard Humanoid directly as the Hero rig
 * (Play Mode, World Editor, Cast Stage, Scale Stage).
 */
export function instantiateSavedStandardHumanoidHero(
  customAssets?: CustomAssetMeta[],
  opts?: {
    scaleAdjust?: number;
    offsetY?: number;
    visualStyle?: VisualStyleId;
    resolution?: number;
  }
): CustomModelInstance {
  const { doc, versionKey } = resolveSavedStandardHumanoidDoc(customAssets);
  return instantiateCharacterDocModel(doc, `hero:${versionKey}`, {
    scaleAdjust: opts?.scaleAdjust ?? 1,
    offsetY: opts?.offsetY ?? 0,
    visualStyle: opts?.visualStyle,
    resolution: opts?.resolution ?? 40,
  });
}

/**
 * Instantiates a Floating Island NPC or humanoid enemy directly on top of the
 * user's saved Standard Humanoid anatomy.
 */
export function instantiateFloatingIslandHumanoidEntity(
  entity: Pick<LevelEntity, 'id' | 'name' | 'kind' | 'styleTint' | 'modelScaleAdjust' | 'modelOffsetY'>,
  customAssets?: CustomAssetMeta[],
  opts?: {
    scaleAdjust?: number;
    offsetY?: number;
    visualStyle?: VisualStyleId;
    resolution?: number;
    cloneMaterials?: boolean;
  }
): CustomModelInstance {
  const { doc: baseDoc, versionKey } = resolveSavedStandardHumanoidDoc(customAssets);
  const profile = resolveCastProfileForEntity(entity);
  const adapted = adaptHumanoidDocForProfile(baseDoc, profile);
  const res = opts?.resolution ?? 34;
  const cacheKey = `fiHum:${versionKey}:${profile.key}:res${res}`;
  const inst = instantiateCharacterDocModel(adapted, cacheKey, {
    scaleAdjust: (opts?.scaleAdjust ?? entity.modelScaleAdjust ?? 1) * (profile.heightScale ?? 1),
    offsetY: opts?.offsetY ?? entity.modelOffsetY ?? 0,
    visualStyle: opts?.visualStyle,
    resolution: res,
    cloneMaterials: opts?.cloneMaterials ?? entity.kind === 'baddie',
  });
  decorateHumanoidCustomInstance(inst, adapted, profile);
  return inst;
}

export interface MiniHumanoidFigureHandle {
  root: THREE.Group;
  head: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  torso: THREE.Group;
  rightHandBone: THREE.Object3D | null;
  leftHandBone: THREE.Object3D | null;
  customInst: CustomModelInstance;
  profile: HumanoidCastProfile;
}

/**
 * Drop-in companion for `buildMiniVillagerFigure` in `rpgBuildings.ts` and
 * `playerBuildingRuntime.ts`, building the villager/worker/patron on the user's
 * saved Standard Humanoid rig with optional seated pose, apron, hat, or feminine dress.
 */
export function instantiateHumanoidMiniFigure(options: {
  profileKeyOrSeed: string;
  customAssets?: CustomAssetMeta[];
  tunicColor?: string;
  hairColor?: string;
  skinColor?: string;
  apronColor?: string;
  hatColor?: string;
  seated?: boolean;
  visualStyle?: VisualStyleId;
  resolution?: number;
}): MiniHumanoidFigureHandle {
  const { doc: baseDoc, versionKey } = resolveSavedStandardHumanoidDoc(options.customAssets);
  const seedKey = options.profileKeyOrSeed.trim().toLowerCase();
  const baseProfile =
    FLOATING_ISLAND_HUMANOID_PROFILES[seedKey] ??
    resolveCastProfileForEntity({
      id: seedKey,
      name: options.profileKeyOrSeed,
      kind: 'npc',
      styleTint: options.tunicColor,
    });

  const mergedProfile: HumanoidCastProfile = {
    ...baseProfile,
    shirtColor: options.tunicColor ?? baseProfile.shirtColor,
    hairColor: options.hairColor ?? baseProfile.hairColor,
    skinColor: options.skinColor ?? baseProfile.skinColor,
    apronColor: options.apronColor ?? baseProfile.apronColor,
    headGear: options.hatColor ? 'adventurerCap' : baseProfile.headGear,
    headGearColor: options.hatColor ?? baseProfile.headGearColor,
  };

  const adapted = adaptHumanoidDocForProfile(baseDoc, mergedProfile);
  const res = options.resolution ?? 28;
  const variantSig = hashString32(
    `${mergedProfile.shirtColor}|${mergedProfile.hairColor}|${mergedProfile.apronColor ?? ''}|${mergedProfile.headGearColor ?? ''}`
  ).toString(36);
  const cacheKey = `miniHum:${versionKey}:${mergedProfile.key}:${variantSig}:res${res}`;

  const customInst = instantiateCharacterDocModel(adapted, cacheKey, {
    scaleAdjust: mergedProfile.heightScale ?? 0.96,
    visualStyle: options.visualStyle,
    resolution: res,
  });
  decorateHumanoidCustomInstance(customInst, adapted, mergedProfile);

  if (options.seated) {
    customInst.setAction('sit', 0);
    customInst.update(0.016, 1);
  } else {
    customInst.setAction('idle', 0);
    customInst.update(0.016, 1);
  }

  const headBone = customInst.modelRoot.getObjectByName('Head');
  const armLBone = customInst.modelRoot.getObjectByName('LeftUpperArm');
  const armRBone = customInst.modelRoot.getObjectByName('RightUpperArm');
  const spineBone = customInst.modelRoot.getObjectByName('Spine');
  const rightHandBone = customInst.modelRoot.getObjectByName('RightHand') ?? null;
  const leftHandBone = customInst.modelRoot.getObjectByName('LeftHand') ?? null;

  const head = new THREE.Group();
  const armL = new THREE.Group();
  const armR = new THREE.Group();
  const torso = new THREE.Group();

  if (headBone) headBone.add(head);
  if (armLBone) armLBone.add(armL);
  if (armRBone) armRBone.add(armR);
  if (spineBone) spineBone.add(torso);

  return {
    root: customInst.group,
    head,
    armL,
    armR,
    torso,
    rightHandBone,
    leftHandBone,
    customInst,
    profile: mergedProfile,
  };
}

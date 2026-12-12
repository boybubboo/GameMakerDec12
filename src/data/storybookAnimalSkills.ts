import type {
  CustomAssetMeta,
  CustomClipSlot,
  CustomMotionPreset,
  GameProject,
  LevelEntity,
  RigBoneRole,
} from '../types/maker';
import { MOTION_SLOT_METADATA, buildStandardMotionPresetTemplate } from './motionLibrary';

/** All Character Maker preset IDs belonging to the Storybook Animals collection. */
export const STORYBOOK_ANIMAL_PRESET_IDS = [
  'storyHorse',
  'storySquirrel',
  'storyRabbit',
  'storyFox',
  'storyGecko',
  'storyBear',
  'storyOwl',
  'storyTweety',
] as const;

export type StorybookAnimalPresetId = (typeof STORYBOOK_ANIMAL_PRESET_IDS)[number];

const STORYBOOK_PRESET_SET = new Set<string>(STORYBOOK_ANIMAL_PRESET_IDS);
const STORYBOOK_NAME_RE =
  /\b(storybook\s+(bear|fox|rabbit|bunny|squirrel|horse|gecko|owl|tweety|bluebird|bird|animal)|chubby\s+bluebird)\b/i;
const STORYBOOK_BEAR_NAME_RE = /\bstorybook\s+bear\b/i;
const STORYBOOK_BLUEBIRD_NAME_RE = /\b(storybook\s+|chubby\s+)?(bluebird|tweety)\b/i;

/** Returns true if a saved asset or character recipe represents a Storybook Animal. */
export function isStorybookAnimalMeta(meta?: CustomAssetMeta | null): boolean {
  if (!meta) return false;
  const presetId = meta.characterRecipe?.presetId;
  if (presetId && STORYBOOK_PRESET_SET.has(presetId)) return true;
  return STORYBOOK_NAME_RE.test(meta.name || '');
}

/** Returns true specifically for the Storybook Bear preset/asset. */
export function isStorybookBearMeta(meta?: CustomAssetMeta | null): boolean {
  if (!meta) return false;
  if (meta.characterRecipe?.presetId === 'storyBear') return true;
  return STORYBOOK_BEAR_NAME_RE.test(meta.name || '');
}

/** Returns true specifically for the Storybook Bluebird (Chubby Bluebird / storyTweety) preset/asset. */
export function isStorybookBluebirdMeta(meta?: CustomAssetMeta | null): boolean {
  if (!meta) return false;
  if (meta.characterRecipe?.presetId === 'storyTweety') return true;
  return STORYBOOK_BLUEBIRD_NAME_RE.test(meta.name || '');
}

/** Returns true when the project's playable hero is the Storybook Bluebird character. */
export function isStorybookBluebirdHero(
  project?: Pick<GameProject, 'heroCustomAssetId' | 'heroName'> | null,
  customAssets?: CustomAssetMeta[]
): boolean {
  if (!project) return false;
  if (project.heroCustomAssetId && customAssets && customAssets.length > 0) {
    const heroMeta = customAssets.find((a) => a.id === project.heroCustomAssetId);
    if (isStorybookBluebirdMeta(heroMeta)) return true;
  }
  return STORYBOOK_BLUEBIRD_NAME_RE.test(project.heroName || '');
}

/**
 * Every humanoid/character motion skill slot available in the Motion Library
 * (locomotion, combat, reactions, social/emotes, buddy & object interactions).
 */
export const STORYBOOK_ALL_SKILL_SLOTS: CustomClipSlot[] = MOTION_SLOT_METADATA.filter(
  (m) =>
    m.categories.includes('hero') ||
    m.categories.includes('npc') ||
    m.categories.includes('buddy')
).map((m) => m.slot);

/**
 * Slots that do not have dedicated custom procedural branches in ProceduralRigController
 * and should automatically bind to their rich keyframe presets by default.
 */
export const AUTO_ASSIGN_DEFAULT_SLOTS = new Set<CustomClipSlot>([
  'wave',
  'talk',
  'laugh',
  'dance',
  'cheer',
  'celebrate',
  'shy',
  'grumpy',
  'misfitPower',
  'parry',
  'knockdown',
  'getUp',
  'hurt',
  'die',
  'sweep',
  'rake',
  'hoe',
  'waterGarden',
  'forage',
  'tinker',
  'eat',
  'sitObserve',
  'bask',
  'stretchYawn',
  'sitNodOff',
  'wakeUp',
  'lookAround',
  'warmUp',
  'listenNod',
  'greetBow',
  'chopWood',
  'gatherWood',
  'iceSkate',
  'throwSnowball',
  'pickFruit',
]);

/**
 * Populates a complete motion library containing all character skills for a Storybook Animal,
 * preserving any user-authored presets and slot assignments without duplicating slots.
 */
export function buildStorybookFullMotionLibrary(
  boneMap: Partial<Record<RigBoneRole, string>> = {},
  existingPresets: CustomMotionPreset[] = [],
  existingDefaults: Partial<Record<CustomClipSlot, string>> = {}
): {
  customAnimations: CustomMotionPreset[];
  defaultSlotPresets: Partial<Record<CustomClipSlot, string>>;
} {
  const customAnimations: CustomMotionPreset[] = [...existingPresets];
  const defaultSlotPresets: Partial<Record<CustomClipSlot, string>> = { ...existingDefaults };
  const existingBySlot = new Map<CustomClipSlot, CustomMotionPreset>();

  for (const preset of customAnimations) {
    if (!existingBySlot.has(preset.slot)) {
      existingBySlot.set(preset.slot, preset);
    }
  }

  for (const slot of STORYBOOK_ALL_SKILL_SLOTS) {
    let preset = existingBySlot.get(slot);
    if (!preset) {
      preset = buildStandardMotionPresetTemplate(slot, boneMap, {
        rigArchetype: 'humanoid',
        actorCategory: 'hero',
      });
      preset.id = `sb_skill_${slot}`;
      customAnimations.push(preset);
      existingBySlot.set(slot, preset);
    }
    if (AUTO_ASSIGN_DEFAULT_SLOTS.has(slot) && !defaultSlotPresets[slot]) {
      defaultSlotPresets[slot] = preset.id;
    }
  }

  return { customAnimations, defaultSlotPresets };
}

/**
 * Resolves whether the Stroll / Autonomous Village Routine skill is active for a placed entity
 * (default ON for Storybook Bear, or when enabled on the entity/asset, or when a liveVillageRoutine rule is present).
 */
export function resolveEffectiveStrollSkill(
  entity?: Pick<LevelEntity, 'kind' | 'strollSkillEnabled' | 'isBuddy' | 'cards'> | null,
  assetMeta?: CustomAssetMeta | null
): boolean {
  if (!entity || entity.kind !== 'npc') return false;
  if (entity.strollSkillEnabled !== undefined) return Boolean(entity.strollSkillEnabled);
  if (
    entity.cards?.some(
      (c) => c.isEnabled && c.actions?.some((a) => a.key === 'liveVillageRoutine')
    )
  ) {
    return true;
  }
  if (assetMeta?.defaultStrollSkill !== undefined) return Boolean(assetMeta.defaultStrollSkill);
  return isStorybookBearMeta(assetMeta);
}

/**
 * Resolves whether Auto Head Focus is active for a placed entity (default ON for all Storybook Animals).
 */
export function resolveEffectiveAutoHeadFocus(
  entity?: Pick<LevelEntity, 'kind' | 'autoHeadFocus'> | null,
  assetMeta?: CustomAssetMeta | null
): boolean {
  if (!entity || (entity.kind !== 'npc' && entity.kind !== 'baddie')) return false;
  if (entity.autoHeadFocus !== undefined) return Boolean(entity.autoHeadFocus);
  if (assetMeta?.defaultAutoHeadFocus !== undefined) return Boolean(assetMeta.defaultAutoHeadFocus);
  return isStorybookAnimalMeta(assetMeta);
}

import type {
  ContextualMotionTrigger,
  ContextualObjectMotionBinding,
  CustomClipSlot,
  GameProject,
  InventoryItemDef,
} from '../types/maker';
import { getProjectInventoryItems } from './registries';

export interface ContextTriggerMeta {
  trigger: ContextualMotionTrigger;
  label: string;
  badge: string;
  description: string;
  defaultSlot: CustomClipSlot;
}

export const CONTEXT_TRIGGER_METAS: Record<ContextualMotionTrigger, ContextTriggerMeta> = {
  defaultUse: {
    trigger: 'defaultUse',
    label: 'Standard Use (In Open Air)',
    badge: 'Open Air',
    description: 'When the player presses Use / Action without special nearby targets.',
    defaultSlot: 'swing',
  },
  nearStump: {
    trigger: 'nearStump',
    label: 'Near Chopping Stump',
    badge: 'Stump',
    description: 'When standing near a chopping log or tree stump.',
    defaultSlot: 'chopWood',
  },
  nearTree: {
    trigger: 'nearTree',
    label: 'Near Standing Tree',
    badge: 'Tree',
    description: 'When facing a standing forest or orchard tree.',
    defaultSlot: 'swing',
  },
  nearEnemy: {
    trigger: 'nearEnemy',
    label: 'Near Enemy / Foe',
    badge: 'Combat',
    description: 'When in combat range of a woodland baddie or boss.',
    defaultSlot: 'attack',
  },
  nearWater: {
    trigger: 'nearWater',
    label: 'Near Shore / River Water',
    badge: 'Water',
    description: 'When standing at a riverbank, pond, or ocean shore.',
    defaultSlot: 'fishingCast',
  },
  fishingCast: {
    trigger: 'fishingCast',
    label: 'Fishing: Cast Line Out',
    badge: 'Casting',
    description: 'Whips the fishing line forward toward the water.',
    defaultSlot: 'fishingCast',
  },
  fishingWait: {
    trigger: 'fishingWait',
    label: 'Fishing: Hold Pole Waiting',
    badge: 'Waiting',
    description: 'Holds the pole steady while watching ripples and waiting for a bite.',
    defaultSlot: 'fishing',
  },
  fishingBite: {
    trigger: 'fishingBite',
    label: 'Fishing: Fish Bite Tug',
    badge: 'Fish Bite',
    description: 'Quick reactive rod and torso tugs when the bobber dips underwater.',
    defaultSlot: 'fishingBite',
  },
  fishingReel: {
    trigger: 'fishingReel',
    label: 'Fishing: Pull & Reel In',
    badge: 'Reeling',
    description: 'Yanks the pole up and back toward the hero to land the catch.',
    defaultSlot: 'fishingReel',
  },
  nearInteractiveProp: {
    trigger: 'nearInteractiveProp',
    label: 'Near Interactive Prop',
    badge: 'World Prop',
    description: 'When facing earth mounds, garden patches, leaf piles, levers, etc.',
    defaultSlot: 'dig',
  },
  moving: {
    trigger: 'moving',
    label: 'While Walking or Running',
    badge: 'Moving',
    description: 'When moving forward while pressing Use / Action.',
    defaultSlot: 'stab',
  },
};

export interface ContextualObjectCatalogItem {
  key: string;
  name: string;
  category: 'tool' | 'weapon' | 'customProp';
  toolKind?: string;
  icon: string;
  defaultSlot: CustomClipSlot;
  description: string;
  supportedContexts: ContextualMotionTrigger[];
}

export const BUILTIN_CONTEXTUAL_OBJECTS: ContextualObjectCatalogItem[] = [
  {
    key: 'fishingPole',
    name: 'Bamboo Fishing Pole',
    category: 'tool',
    toolKind: 'fishingPole',
    icon: 'fish',
    defaultSlot: 'fishing',
    description: 'Casts out into river/ocean, waits for ripples, reacts to bite, and reels in catch.',
    supportedContexts: ['fishingCast', 'fishingWait', 'fishingBite', 'fishingReel'],
  },
  {
    key: 'axe',
    name: "Woodcutter's Axe",
    category: 'tool',
    toolKind: 'axe',
    icon: 'axe',
    defaultSlot: 'swing',
    description: 'Overhand downward chop at chopping stumps; horizontal sideways cleave against trees and enemies.',
    supportedContexts: ['nearStump', 'nearTree', 'nearEnemy', 'defaultUse'],
  },
  {
    key: 'sword',
    name: 'Iron Sword',
    category: 'weapon',
    toolKind: 'sword',
    icon: 'sword',
    defaultSlot: 'attack',
    description: 'Fast forehand blade slashes in combat; lunging forward thrust when running.',
    supportedContexts: ['defaultUse', 'nearEnemy', 'moving'],
  },
  {
    key: 'shovel',
    name: 'Iron Trail Shovel',
    category: 'tool',
    toolKind: 'shovel',
    icon: 'shovel',
    defaultSlot: 'dig',
    description: 'Two-handed dirt plunge and scoop at earth mounds.',
    supportedContexts: ['nearInteractiveProp', 'defaultUse'],
  },
  {
    key: 'wateringCan',
    name: 'Copper Watering Can',
    category: 'tool',
    toolKind: 'wateringCan',
    icon: 'droplets',
    defaultSlot: 'waterGarden',
    description: 'Gentle arching water shower over garden flower and herb patches.',
    supportedContexts: ['nearInteractiveProp', 'defaultUse'],
  },
  {
    key: 'rake',
    name: 'Woodland Leaf Rake',
    category: 'tool',
    toolKind: 'rake',
    icon: 'sparkles',
    defaultSlot: 'rake',
    description: 'Two-handed rake sweep pulling leaves across yards.',
    supportedContexts: ['nearInteractiveProp', 'defaultUse'],
  },
  {
    key: 'broom',
    name: 'Birch Hearth Broom',
    category: 'tool',
    toolKind: 'broom',
    icon: 'wind',
    defaultSlot: 'sweep',
    description: 'Rhythmic sweeping motion on porches and stone paths.',
    supportedContexts: ['nearInteractiveProp', 'defaultUse'],
  },
  {
    key: 'bow',
    name: "Ranger's Hunting Bow",
    category: 'weapon',
    toolKind: 'bow',
    icon: 'target',
    defaultSlot: 'bowPull',
    description: 'Draw bowstring smoothly back to cheek and release arrow.',
    supportedContexts: ['defaultUse'],
  },
];

export const DEFAULT_CONTEXTUAL_BINDINGS: Record<string, Partial<Record<ContextualMotionTrigger, CustomClipSlot>>> = {
  fishingPole: {
    fishingCast: 'fishingCast',
    fishingWait: 'fishing',
    fishingBite: 'fishingBite',
    fishingReel: 'fishingReel',
  },
  axe: {
    nearStump: 'chopWood',
    nearTree: 'swing',
    nearEnemy: 'swing',
    defaultUse: 'swing',
  },
  sword: {
    defaultUse: 'attack',
    nearEnemy: 'attack',
    moving: 'stab',
  },
  shovel: {
    nearInteractiveProp: 'dig',
    defaultUse: 'dig',
  },
  wateringCan: {
    nearInteractiveProp: 'waterGarden',
    defaultUse: 'waterGarden',
  },
  rake: {
    nearInteractiveProp: 'rake',
    defaultUse: 'rake',
  },
  broom: {
    nearInteractiveProp: 'sweep',
    defaultUse: 'sweep',
  },
  bow: {
    defaultUse: 'bowPull',
  },
};

/**
 * Returns canonical key for an inventory item or tool (e.g. 'fishingPole' or 'axe')
 */
export function normalizeObjectKey(keyOrDef?: InventoryItemDef | string | null): string {
  if (!keyOrDef) return 'unknown';
  if (typeof keyOrDef === 'string') {
    const k = keyOrDef.trim();
    if (k === 'fishing_pole' || k === 'fishingPole') return 'fishingPole';
    if (k === 'wood_axe' || k === 'axe') return 'axe';
    if (k === 'iron_sword' || k === 'sword') return 'sword';
    if (k === 'iron_shovel' || k === 'shovel') return 'shovel';
    if (k === 'copper_watering_can' || k === 'wateringCan') return 'wateringCan';
    if (k === 'garden_rake' || k === 'rake') return 'rake';
    if (k === 'birch_broom' || k === 'broom') return 'broom';
    if (k === 'hunting_bow' || k === 'bow') return 'bow';
    return k;
  }
  if (keyOrDef.toolKind) {
    return normalizeObjectKey(keyOrDef.toolKind);
  }
  return keyOrDef.id || 'unknown';
}

/**
 * Returns default contextual rules for an object key
 */
export function getDefaultRulesForObject(objectKey: string): ContextualObjectMotionBinding[] {
  const norm = normalizeObjectKey(objectKey);
  const catalogObj = BUILTIN_CONTEXTUAL_OBJECTS.find((o) => o.key === norm);
  const map = DEFAULT_CONTEXTUAL_BINDINGS[norm];
  if (!map) return [];
  const nowIso = new Date().toISOString();
  return (Object.entries(map) as [ContextualMotionTrigger, CustomClipSlot][]).map(([ctx, slot]) => ({
    id: `builtin_${norm}_${ctx}`,
    objectKey: norm,
    objectLabel: catalogObj?.name ?? norm,
    context: ctx,
    slot,
    updatedAt: nowIso,
  }));
}

/**
 * Returns all selectable contextual objects in project (built-in tools + project inventory/props)
 */
export function getAllContextualObjects(project?: GameProject | null): ContextualObjectCatalogItem[] {
  const list: ContextualObjectCatalogItem[] = [...BUILTIN_CONTEXTUAL_OBJECTS];
  const seenKeys = new Set(list.map((o) => o.key));

  if (project) {
    const invItems = getProjectInventoryItems(project);
    for (const item of invItems) {
      const norm = normalizeObjectKey(item);
      if (seenKeys.has(norm)) continue;
      seenKeys.add(norm);
      list.push({
        key: norm,
        name: item.name,
        category: item.category === 'weapon' ? 'weapon' : 'tool',
        toolKind: item.toolKind,
        icon: item.icon || 'box',
        defaultSlot: item.toolKind === 'sword' ? 'attack' : 'swing',
        description: item.description || 'Project inventory item',
        supportedContexts: ['defaultUse', 'nearEnemy', 'nearInteractiveProp'],
      });
    }
  }

  return list;
}

/**
 * Resolves the effective slot and optional custom/Mixamo preset for an object under a specific trigger context.
 */
export function resolveContextualObjectMotion(
  project: GameProject | null | undefined,
  objectOrKey: InventoryItemDef | string | null | undefined,
  context: ContextualMotionTrigger,
  fallbackSlot: CustomClipSlot = 'swing'
): { slot: CustomClipSlot; presetId?: string } {
  const norm = normalizeObjectKey(objectOrKey);
  const userBindings = project?.contextualObjectMotions ?? [];

  // 1. Direct user binding match (norm match or exact item id match)
  const exactMatch = userBindings.find(
    (b) =>
      b.context === context &&
      (b.objectKey === norm || (typeof objectOrKey === 'object' && objectOrKey?.id === b.objectKey))
  );
  if (exactMatch) {
    return { slot: exactMatch.slot, presetId: exactMatch.presetId };
  }

  // 2. Built-in contextual mapping table
  const defaultSlot = DEFAULT_CONTEXTUAL_BINDINGS[norm]?.[context];
  if (defaultSlot) {
    // Check if hero has a slot override for that slot
    const heroSlotPreset = project?.heroMotionSlots?.[defaultSlot];
    return { slot: defaultSlot, presetId: heroSlotPreset };
  }

  // 3. Fallback
  return { slot: fallbackSlot };
}

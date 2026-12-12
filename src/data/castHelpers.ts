import { MOTION_SLOT_META_BY_SLOT, MOTION_SLOT_METADATA } from './motionLibrary';
import { HERO_ARCHETYPE_PRESETS } from './heroTraits';
import type {
  BehaviorCard,
  CustomClipSlot,
  EntityKind,
  GameProject,
  HeroEquipment,
  HeroProfileConfig,
  InventoryItemDef,
  InventoryStack,
  LevelEntity,
  PropGripTransform,
} from '../types/maker';
import { uid } from '../utils/terrain';

export type CastSectionId = 'identity' | 'motions' | 'stats' | 'skills' | 'inventory' | 'behavior';

export const DEFAULT_STARTER_INVENTORY: InventoryStack[] = [
  { itemId: 'iron_sword', qty: 1, durability: 100, maxDurability: 100 },
  { itemId: 'oak_shield', qty: 1, durability: 120, maxDurability: 120 },
  { itemId: 'wood_axe', qty: 1, durability: 90, maxDurability: 90 },
  { itemId: 'grappling_hook', qty: 1, durability: 120, maxDurability: 120 },
  { itemId: 'parachute_blanket', qty: 1, durability: 100, maxDurability: 100 },
];

export const EMPTY_HERO_EQUIPMENT: HeroEquipment = {
  heldItemId: null,
  offhandItemId: null,
  headItemId: null,
  bodyItemId: null,
  accessoryItemId: null,
};

export function resolveProjectStartingInventory(
  project: GameProject | null | undefined
): InventoryStack[] {
  if (!project || !Array.isArray(project.startingItems)) {
    return DEFAULT_STARTER_INVENTORY.map((s) => ({ ...s }));
  }
  return project.startingItems.map((s) => ({ ...s }));
}

export function resolveProjectStartingEquipment(
  project: GameProject | null | undefined
): HeroEquipment {
  if (!project?.startingEquipment) {
    return { ...EMPTY_HERO_EQUIPMENT };
  }
  return {
    heldItemId: project.startingEquipment.heldItemId ?? null,
    offhandItemId: project.startingEquipment.offhandItemId ?? null,
    headItemId: project.startingEquipment.headItemId ?? null,
    bodyItemId: project.startingEquipment.bodyItemId ?? null,
    accessoryItemId: project.startingEquipment.accessoryItemId ?? null,
  };
}

export const DEFAULT_HERO_MOTION_BINDINGS: Partial<Record<CustomClipSlot, string>> = {
  idle: 'Auto',
  walk: 'WASD / Stick',
  run: 'Shift + Move',
  jump: 'Space',
  swim: 'Auto (Water)',
  attack: 'KeyF',
  swing: 'KeyF',
  block: 'KeyQ',
  parry: 'KeyQ',
  bowPull: 'KeyR',
  interact: 'KeyE',
  sit: 'KeyE',
  fishing: 'KeyF',
  fishingCast: 'KeyF',
  wave: 'Digit1',
  dance: 'Digit2',
  celebrate: 'Digit3',
  cheer: 'Digit4',
  hug: 'KeyG',
  rideHorse: 'KeyE',
};

export interface ControlBindingOption {
  code: string;
  label: string;
}

export const ACTION_BINDING_OPTIONS: ControlBindingOption[] = [
  { code: 'Auto', label: 'Auto' },
  { code: 'WASD / Stick', label: 'Move Stick' },
  { code: 'Space', label: 'Space' },
  { code: 'KeyF', label: 'F / Attack' },
  { code: 'KeyE', label: 'E / Use' },
  { code: 'KeyQ', label: 'Q / Special' },
  { code: 'KeyR', label: 'R / Magic' },
  { code: 'KeyG', label: 'G / Emote' },
  { code: 'ShiftLeft', label: 'Shift' },
  { code: 'Digit1', label: 'Key 1' },
  { code: 'Digit2', label: 'Key 2' },
  { code: 'Digit3', label: 'Key 3' },
  { code: 'Digit4', label: 'Key 4' },
];

export function formatBindingBadge(code: string | undefined): string {
  if (!code) return 'Auto';
  const found = ACTION_BINDING_OPTIONS.find((o) => o.code === code);
  if (found) return found.label;
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return `Key ${code.slice(5)}`;
  return code;
}

export type CastMotionCategoryId = 'locomotion' | 'combat' | 'tools' | 'social' | 'custom';

export interface CastMotionCategoryMeta {
  id: CastMotionCategoryId;
  label: string;
  hint: string;
}

export const CAST_MOTION_CATEGORIES: CastMotionCategoryMeta[] = [
  { id: 'locomotion', label: 'Move & Jump', hint: 'Walk, run, jump, swim, ride' },
  { id: 'combat', label: 'Combat & Power', hint: 'Sword, shield, bow, boss moves' },
  { id: 'tools', label: 'Tools & World', hint: 'Axe, fishing, broom, sit, pick' },
  { id: 'social', label: 'Emotes & Life', hint: 'Wave, dance, laugh, hug, rest' },
  { id: 'custom', label: 'My Studio Moves', hint: 'Saved custom clips & poses' },
];

export function mapSlotToCastCategory(slot: CustomClipSlot): CastMotionCategoryId {
  const meta = MOTION_SLOT_META_BY_SLOT[slot];
  if (!meta) return 'social';
  if (meta.roleCategory === 'locomotion') return 'locomotion';
  if (meta.roleCategory === 'combat' || meta.roleCategory === 'windup' || meta.roleCategory === 'reaction') {
    return 'combat';
  }
  if (meta.roleCategory === 'object') return 'tools';
  return 'social';
}

/** Suggests a matching inventory item prop whenever the user auditions a motion */
export function getDefaultPropItemIdForSlot(slot: CustomClipSlot): string | null {
  switch (slot) {
    case 'attack':
    case 'stab':
    case 'parry':
      return 'iron_sword';
    case 'block':
      return 'oak_shield';
    case 'swing':
    case 'chopWood':
      return 'wood_axe';
    case 'bowPull':
      return 'hunting_bow';
    case 'fishing':
    case 'fishingCast':
    case 'fishingBite':
    case 'fishingReel':
      return 'fishing_pole';
    case 'dig':
      return 'iron_shovel';
    case 'sweep':
      return 'birch_broom';
    case 'rake':
      return 'garden_rake';
    case 'hoe':
      return 'garden_hoe';
    case 'waterGarden':
      return 'copper_watering_can';
    case 'drink':
      return 'healing_tonic';
    case 'eat':
      return 'wild_berries';
    default:
      return null;
  }
}

export const DEFAULT_GRIP_TRANSFORM: PropGripTransform = {
  attachBodyPart: 'rightHand',
  position: [0, 0, 0],
  rotationDeg: [0, 0, 0],
  scale: 1,
};

/** Kid-friendly 4 main Playstyle presets mapping cleanly onto HERO_ARCHETYPE_PRESETS */
export interface CastPlaystylePreset {
  id: string;
  title: string;
  subtitle: string;
  accent: string;
  archetypeId: string;
}

export const CAST_PLAYSTYLE_PRESETS: CastPlaystylePreset[] = [
  {
    id: 'braveHero',
    title: 'Brave Hero',
    subtitle: 'Balanced health, speed & sword power',
    accent: '#2BB673',
    archetypeId: 'balanced',
  },
  {
    id: 'nimbleExplorer',
    title: 'Nimble Scout',
    subtitle: 'Super fast sprint, high jumps & agile dodge',
    accent: '#38BDF8',
    archetypeId: 'tideway',
  },
  {
    id: 'arcaneCaster',
    title: 'Magic Wizard',
    subtitle: 'High magic pool & sparkly spell punch',
    accent: '#A855F7',
    archetypeId: 'shadow',
  },
  {
    id: 'sturdyGuardian',
    title: 'Tank Knight',
    subtitle: 'Extra hearts & tough armor against hits',
    accent: '#F59E0B',
    archetypeId: 'pyre',
  },
];

export function applyPlaystylePresetToProfile(
  presetId: string
): HeroProfileConfig | null {
  const playMeta = CAST_PLAYSTYLE_PRESETS.find((p) => p.id === presetId);
  if (!playMeta) return null;
  const arch = HERO_ARCHETYPE_PRESETS.find((a) => a.id === playMeta.archetypeId);
  if (!arch) return null;
  return {
    ...arch.profile,
    stats: { ...arch.profile.stats },
    skills: [...arch.profile.skills],
    terrain: { ...arch.profile.terrain },
    temperature: { ...arch.profile.temperature },
    enemies: { ...arch.profile.enemies },
    environments: { ...arch.profile.environments },
  };
}

export function isCharacterEntityKind(kind: EntityKind | 'hero'): boolean {
  return kind === 'hero' || kind === 'npc' || kind === 'baddie';
}

export interface CastSlotSummary {
  slot: CustomClipSlot;
  label: string;
  category: CastMotionCategoryId;
  bindingCode: string;
  hasProp: boolean;
  propItemId: string | null;
}

export function getHeroCommittedSlots(
  project: GameProject,
  items: InventoryItemDef[]
): CastSlotSummary[] {
  const coreSlots: CustomClipSlot[] = [
    'idle',
    'walk',
    'run',
    'jump',
    'attack',
    'block',
    'interact',
    'wave',
    'dance',
  ];
  const slotSet = new Set<CustomClipSlot>(coreSlots);
  for (const s of Object.keys(project.heroMotionSlots ?? {}) as CustomClipSlot[]) {
    slotSet.add(s);
  }
  for (const s of Object.keys(project.heroMotionBindings ?? {}) as CustomClipSlot[]) {
    slotSet.add(s);
  }
  for (const s of Object.keys(project.heroPropGrips ?? {}) as CustomClipSlot[]) {
    slotSet.add(s);
  }
  const itemMap = new Map(items.map((i) => [i.id, i]));
  return Array.from(slotSet).map((slot) => {
    const meta = MOTION_SLOT_META_BY_SLOT[slot];
    const grip = project.heroPropGrips?.[slot];
    const propItemId = grip?.itemId ?? getDefaultPropItemIdForSlot(slot);
    return {
      slot,
      label: meta?.label ?? slot,
      category: mapSlotToCastCategory(slot),
      bindingCode: project.heroMotionBindings?.[slot] ?? DEFAULT_HERO_MOTION_BINDINGS[slot] ?? 'Auto',
      hasProp: Boolean(propItemId && itemMap.has(propItemId)),
      propItemId,
    };
  });
}

export function getEntityCommittedSlots(
  entity: LevelEntity,
  items: InventoryItemDef[]
): CastSlotSummary[] {
  const isMonsterOrBaddie = entity.kind === 'baddie' || Boolean(entity.monsterConfig);
  const baseSlots: CustomClipSlot[] = isCharacterEntityKind(entity.kind)
    ? isMonsterOrBaddie
      ? ['idle', 'walk', 'run', 'attack', 'windup_headSway3', 'fireBreath', 'stagger', 'dying']
      : ['idle', 'walk', 'wave', 'talk', 'celebrate', 'sweep', 'sit']
    : ['interact', 'idle'];

  const slotSet = new Set<CustomClipSlot>(baseSlots);
  for (const s of Object.keys(entity.motionSlotOverrides ?? {}) as CustomClipSlot[]) {
    slotSet.add(s);
  }
  for (const s of Object.keys(entity.motionBindings ?? {}) as CustomClipSlot[]) {
    slotSet.add(s);
  }
  for (const s of Object.keys(entity.propGrips ?? {}) as CustomClipSlot[]) {
    slotSet.add(s);
  }
  const itemMap = new Map(items.map((i) => [i.id, i]));
  return Array.from(slotSet).map((slot) => {
    const meta = MOTION_SLOT_META_BY_SLOT[slot];
    const grip = entity.propGrips?.[slot];
    const propItemId = grip?.itemId ?? getDefaultPropItemIdForSlot(slot);
    return {
      slot,
      label: meta?.label ?? slot,
      category: mapSlotToCastCategory(slot),
      bindingCode: entity.motionBindings?.[slot] ?? 'Auto',
      hasProp: Boolean(propItemId && itemMap.has(propItemId)),
      propItemId,
    };
  });
}

export interface CastBehaviorStarterRecipe {
  id: string;
  title: string;
  subtitle: string;
  accent: string;
  targets: ('hero' | 'npc' | 'baddie' | 'object')[];
  buildCard: () => BehaviorCard;
}

export const CAST_BEHAVIOR_RECIPES: CastBehaviorStarterRecipe[] = [
  {
    id: 'hero_sparkle_cheer',
    title: 'Victory Cheer & Sparkles',
    subtitle: 'Press 3 to cheer with golden magic bursts',
    accent: '#F59E0B',
    targets: ['hero'],
    buildCard: () => ({
      id: uid(),
      when: { id: uid(), key: 'heroKeyPress', detail: 'Digit3' },
      conditions: [],
      actions: [
        { id: uid(), key: 'playHeroMotion', detail: 'celebrate' },
        { id: uid(), key: 'spawnFx', detail: 'Magic Sparkles' },
        { id: uid(), key: 'say', detail: 'Ready for adventure!' },
      ],
      isOnce: false,
      isEnabled: true,
    }),
  },
  {
    id: 'hero_second_wind',
    title: 'Low-Health Second Wind',
    subtitle: 'Heal & glow when health runs low',
    accent: '#2BB673',
    targets: ['hero'],
    buildCard: () => ({
      id: uid(),
      when: { id: uid(), key: 'healthLow', detail: '' },
      conditions: [],
      actions: [
        { id: uid(), key: 'heal', detail: '2' },
        { id: uid(), key: 'spawnFx', detail: 'Heal Spell' },
        { id: uid(), key: 'say', detail: 'Second wind!' },
      ],
      isOnce: true,
      isEnabled: true,
    }),
  },
  {
    id: 'npc_friendly_greeter',
    title: 'Friendly Greeter',
    subtitle: 'Waves, smiles & says hello when you walk up',
    accent: '#38BDF8',
    targets: ['npc'],
    buildCard: () => ({
      id: uid(),
      when: { id: uid(), key: 'playerNear', detail: '5' },
      conditions: [],
      actions: [
        { id: uid(), key: 'playAnimation', detail: 'wave' },
        { id: uid(), key: 'say', detail: 'Hey friend! Nice to see you today!' },
      ],
      isOnce: false,
      isEnabled: true,
    }),
  },
  {
    id: 'npc_gift_giver',
    title: 'Kind Gift Giver',
    subtitle: 'Hands the player a treasure & cheers when spoken to',
    accent: '#F59E0B',
    targets: ['npc'],
    buildCard: () => ({
      id: uid(),
      when: { id: uid(), key: 'playerTalks', detail: '' },
      conditions: [],
      actions: [
        { id: uid(), key: 'say', detail: 'Take this to help on your quest!' },
        { id: uid(), key: 'giveTreasure', detail: '5 coins' },
        { id: uid(), key: 'spawnFx', detail: 'Magic Sparkles' },
      ],
      isOnce: true,
      isEnabled: true,
    }),
  },
  {
    id: 'npc_living_villager',
    title: 'Lives Naturally on Island',
    subtitle: 'Chores, strolls trails, sits & chats all day',
    accent: '#2BB673',
    targets: ['npc'],
    buildCard: () => ({
      id: uid(),
      when: { id: uid(), key: 'levelStarts', detail: '' },
      conditions: [],
      actions: [{ id: uid(), key: 'liveVillageRoutine', detail: 'auto' }],
      isOnce: false,
      isEnabled: true,
    }),
  },
  {
    id: 'baddie_guard_chase',
    title: 'Spot & Chase Hero',
    subtitle: 'Spots hero nearby, shouts & rushes in',
    accent: '#EF4444',
    targets: ['baddie'],
    buildCard: () => ({
      id: uid(),
      when: { id: uid(), key: 'seesPlayer', detail: '16' },
      conditions: [],
      actions: [
        { id: uid(), key: 'say', detail: 'Halt right there!' },
        { id: uid(), key: 'chase', detail: '' },
      ],
      isOnce: false,
      isEnabled: true,
    }),
  },
  {
    id: 'baddie_fire_spell',
    title: 'Fierce Boss Strike',
    subtitle: 'Roars with flame FX & attacks when health drops',
    accent: '#F97316',
    targets: ['baddie'],
    buildCard: () => ({
      id: uid(),
      when: { id: uid(), key: 'healthLow', detail: '' },
      conditions: [],
      actions: [
        { id: uid(), key: 'enrage', detail: '' },
        { id: uid(), key: 'spawnFx', detail: 'Fire Flames' },
        { id: uid(), key: 'attack', detail: 'fireBreath' },
      ],
      isOnce: true,
      isEnabled: true,
    }),
  },
  {
    id: 'object_treasure_pop',
    title: 'Pop Open + Reward',
    subtitle: 'Gives coins & sparkles when player uses it',
    accent: '#F59E0B',
    targets: ['object'],
    buildCard: () => ({
      id: uid(),
      when: { id: uid(), key: 'playerUses', detail: '' },
      conditions: [],
      actions: [
        { id: uid(), key: 'openDoor', detail: '' },
        { id: uid(), key: 'spawnFx', detail: 'Magic Sparkles' },
        { id: uid(), key: 'giveTreasure', detail: '5 coins' },
        { id: uid(), key: 'say', detail: 'Opened!' },
      ],
      isOnce: true,
      isEnabled: true,
    }),
  },
  {
    id: 'object_trap_zap',
    title: 'Hazard Shock',
    subtitle: 'Sparks & hurts anyone stepping close',
    accent: '#EF4444',
    targets: ['object'],
    buildCard: () => ({
      id: uid(),
      when: { id: uid(), key: 'playerTouches', detail: '' },
      conditions: [],
      actions: [
        { id: uid(), key: 'spawnFx', detail: 'Electric Shock' },
        { id: uid(), key: 'takeDamage', detail: '1' },
      ],
      isOnce: false,
      isEnabled: true,
    }),
  },
];

export interface RehearsalCue {
  slot?: CustomClipSlot;
  speech?: string;
  fxName?: string;
  soundEffect?: string;
  toast?: string;
}

/** Converts a BehaviorCard into a live stage rehearsal sequence for Cast preview */
export function buildRehearsalCuesForCard(
  card: BehaviorCard,
  actorName: string
): RehearsalCue[] {
  const cues: RehearsalCue[] = [];
  for (const act of card.actions ?? []) {
    const cue: RehearsalCue = {};
    const key = act.key;
    const detail = (act.detail || '').trim();
    if (key === 'say' || key === 'showMessage') {
      cue.speech = detail || `Hi! I'm ${actorName}!`;
      cue.slot = 'talk';
    } else if (key === 'playAnimation' || key === 'playHeroMotion') {
      const candidate = detail as CustomClipSlot;
      cue.slot = MOTION_SLOT_META_BY_SLOT[candidate] ? candidate : 'wave';
    } else if (key === 'doYardChore') {
      const candidate = (detail || 'sweep') as CustomClipSlot;
      cue.slot = MOTION_SLOT_META_BY_SLOT[candidate] ? candidate : 'sweep';
    } else if (key === 'doSeasonalActivity') {
      const candidate = (detail || 'chopWood') as CustomClipSlot;
      cue.slot = MOTION_SLOT_META_BY_SLOT[candidate] ? candidate : 'chopWood';
    } else if (key === 'eatOrDrink') {
      cue.slot = detail === 'eat' ? 'eat' : 'drink';
      cue.fxName = detail === 'drink' ? 'Coffee Steam' : undefined;
    } else if (key === 'restAtHome') {
      cue.slot = detail === 'sleep' ? 'sleep' : detail === 'bask' ? 'bask' : 'sitObserve';
    } else if (key === 'chatWithNeighbor') {
      cue.slot = 'wave';
      cue.speech = 'Nice seeing you!';
    } else if (key === 'chase') {
      cue.slot = 'run';
      cue.fxName = 'Gallop Dust';
    } else if (key === 'patrol') {
      cue.slot = 'walk';
    } else if (key === 'flee') {
      cue.slot = 'run';
      cue.speech = 'Whoa, run!';
    } else if (key === 'attack' || key === 'randomAttack' || key === 'landAndAttack') {
      const slotGuess = (detail || 'attack') as CustomClipSlot;
      cue.slot = MOTION_SLOT_META_BY_SLOT[slotGuess] ? slotGuess : 'attack';
      cue.fxName = slotGuess.includes('fire') ? 'Fire Flames' : 'Combat Sparks';
    } else if (key === 'enrage') {
      cue.slot = 'sonicRoar';
      cue.fxName = 'Fire Flames';
    } else if (key === 'heal') {
      cue.slot = 'celebrate';
      cue.fxName = 'Heal Spell';
      cue.toast = '+HP Restored!';
    } else if (key === 'takeDamage') {
      cue.slot = 'hurt';
      cue.fxName = 'Combat Sparks';
    } else if (key === 'spawnFx') {
      cue.fxName = detail || 'Magic Sparkles';
      cue.slot = 'celebrate';
    } else if (key === 'giveTreasure' || key === 'giveItem') {
      cue.slot = 'celebrate';
      cue.fxName = 'Magic Sparkles';
      cue.speech = `Here's ${detail || 'a gift'}!`;
    } else if (key === 'openDoor' || key === 'activateMechanism' || key === 'unlockPortal') {
      cue.slot = 'interact';
      cue.fxName = 'Magic Sparkles';
    } else if (key === 'destroySelf') {
      cue.slot = 'die';
      cue.fxName = 'Smoke Cloud';
    } else if (key === 'liveVillageRoutine') {
      cue.slot = 'walk';
      cue.speech = 'Doing my daily routine!';
    }
    if (key === 'playSound' && detail) {
      cue.soundEffect = detail;
    }
    if (cue.slot || cue.speech || cue.fxName || cue.toast || cue.soundEffect) {
      cues.push(cue);
    }
  }
  if (cues.length === 0) {
    cues.push({ slot: 'wave', fxName: 'Magic Sparkles', speech: `${actorName} is ready!` });
  }
  return cues;
}

export function resolveAllMotionSlotsForCast(category: 'hero' | 'npc' | 'buddy' | 'enemy') {
  return MOTION_SLOT_METADATA.filter((m) => m.categories.includes(category));
}

import type {
  ActionButtonBinding,
  ActionGroup,
  BehaviorCard,
  BindableStat,
  BiomeId,
  CameraMode,
  CharacterAction,
  ClauseDefinition,
  CompleteCondition,
  EntityKind,
  EntitySection,
  EnvironmentType,
  GameTemplate,
  HUDProfile,
  HUDWidget,
  LevelAudio,
  LevelEntity,
  MisfitAbilityId,
  MusicMood,
  RuleRecipe,
  SkyPresetId,
  SoundEffect,
  StorybookConfig,
  StorybookThemeId,
  VistaPresetId,
  VistaPropKind,
  WeatherKind,
  WidgetAnchor,
  WidgetKind,
} from '../../types/maker';
import {
  createDefaultFxEmitterConfig,
} from '../fxEmitterPresets';
import {
  uid,
} from '../../utils/terrain';

export const Palette = {
  background: '#0F1117',
  surface: '#171A23',
  surfaceAlt: '#1F2430',
  ink: '#F3F5FA',
  inkSoft: '#949BB0',
  inkFaint: '#6B7285',
  hairline: '#2A3040',
  accent: '#7C5CFF',
  plum: '#A855F7',
  amber: '#F59E0B',
  mint: '#20B46A',
  coral: '#F2545B',
  sky: '#38BDF8',
  gold: '#FACC15',
};

export const VisualStyles: {
  id: 'painterlyPBR' | 'celToon' | 'softFantasy';
  title: string;
  blurb: string;
}[] = [
  { id: 'painterlyPBR', title: 'Painterly PBR', blurb: 'Rich tactile PBR with atmospheric haze & sunlit bounce' },
  { id: 'celToon', title: 'BotW Stylized', blurb: 'Soft wrapped shading, cool shadow tint & sunlit sky rim' },
  { id: 'softFantasy', title: 'Soft Fantasy', blurb: 'Warm atmospheric bounce and gentle cozy highlights' },
];

export const CameraModes: {
  id: CameraMode;
  title: string;
  blurb: string;
}[] = [
  { id: 'front', title: 'Front', blurb: 'Close behind-the-hero view — hero stays right in front facing forward and the world turns with you' },
  { id: 'heroFront', title: 'Face View (Facing You)', blurb: 'Camera in front of your hero so you see them walk toward you with clear near foreground ahead' },
  { id: 'chase', title: 'Adventure Chase', blurb: 'Free look over-the-shoulder camera (drag sky to turn)' },
  { id: 'firstPerson', title: 'Character POV', blurb: 'First-person eye-level view from your character — drag mouse to look around' },
  { id: 'cozy', title: 'Cozy Close', blurb: 'Closer warm view framing your hero' },
  {
    id: 'close',
    title: 'Close View',
    blurb: 'Closer hero & interior perspective (auto-used inside cottages, taverns & caves)',
  },
  { id: 'isometric', title: 'Isometric Diorama', blurb: 'High angled classic adventure perspective' },
  { id: 'sideScroll', title: 'Side-Scroll 2.5D', blurb: 'Locked side-view camera showcasing 3D parallax layers' },
];

export const EnvironmentTypes: {
  id: EnvironmentType;
  title: string;
  blurb: string;
}[] = [
  { id: 'openWorld', title: 'Open World', blurb: 'Expansive 312m forested island with pine, oak & birch woods, winding river & dirt trail' },
  { id: 'dungeon', title: 'Dungeon', blurb: 'Damp stone chambers, craggy moss caves & wall torches' },
  { id: 'castle', title: 'Castle Hall', blurb: 'Grand stone courtyard, pillars, banners & throne dais' },
  { id: 'sideScroller', title: 'Platformer', blurb: 'Side-scrolling 3D cliff lane with multi-layer depth parallax' },
  { id: 'scifi', title: 'Sci-Fi Base', blurb: 'Alloy deck plating, energy conduits & crater rim' },
];

export const ActionButtonBindings: {
  id: ActionButtonBinding;
  title: string;
  shortcut: string;
  defaultColor: string;
}[] = [
  { id: 'jump', title: 'Jump', shortcut: 'Space / Shift', defaultColor: '#20B46A' },
  { id: 'attack', title: 'Hit / Sword', shortcut: 'F / Ctrl', defaultColor: '#F2545B' },
  { id: 'interact', title: 'Use / Talk', shortcut: 'E / Alt', defaultColor: '#F59E0B' },
  { id: 'magicBolt', title: 'Magic Bolt', shortcut: 'R', defaultColor: '#38BDF8' },
  { id: 'heal', title: 'Heal', shortcut: 'H', defaultColor: '#A855F7' },
];

export interface BiomeConfig {
  id: BiomeId;
  title: string;
  symbol: string;
  ground: string;
  detail: string;
  water: string;
}

export const Biomes: BiomeConfig[] = [
  { id: 'meadow', title: 'Meadow', symbol: 'leaf.fill', ground: '#8FD158', detail: '#5A9E38', water: '#2A88F0' },
  { id: 'island', title: 'Island', symbol: 'sun.max.fill', ground: '#EBD38F', detail: '#C4A552', water: '#2482EB' },
  { id: 'forest', title: 'Forest', symbol: 'tree.fill', ground: '#629952', detail: '#3D6E33', water: '#2B80E8' },
  { id: 'snow', title: 'Snow', symbol: 'snowflake', ground: '#DCE9F5', detail: '#B2C6DB', water: '#4696EA' },
  { id: 'desert', title: 'Desert', symbol: 'sun.dust.fill', ground: '#E8BC76', detail: '#C99048', water: '#2C84E6' },
  { id: 'cave', title: 'Cave', symbol: 'mountain.2.fill', ground: '#6A627A', detail: '#453F57', water: '#2A6BC4' },
  { id: 'swamp', title: 'Swamp', symbol: 'drop.fill', ground: '#738552', detail: '#4D5E34', water: '#3474C8' },
  { id: 'night', title: 'Night', symbol: 'moon.stars.fill', ground: '#4A557A', detail: '#313957', water: '#2560B8' },
];

export function getBiome(id: BiomeId): BiomeConfig {
  return Biomes.find((b) => b.id === id) ?? Biomes[0];
}

export interface SkyConfig {
  id: SkyPresetId;
  title: string;
  symbol: string;
  tint: string;
  bgHex: string;
  fogHex: string;
  sunColor: string;
  sunIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
}

export const SkyPresets: SkyConfig[] = [
  {
    id: 'sunny',
    title: 'Sunny noon',
    symbol: 'sun.max.fill',
    tint: Palette.sky,
    bgHex: '#8EC2E6',
    fogHex: '#A7CFE8',
    sunColor: '#FFF0D4',
    sunIntensity: 1.56,
    hemiSky: '#A8D2F0',
    hemiGround: '#4F663C',
    hemiIntensity: 0.66,
  },
  {
    id: 'golden',
    title: 'Golden hour',
    symbol: 'sunset.fill',
    tint: Palette.amber,
    bgHex: '#D88E5A',
    fogHex: '#C58258',
    sunColor: '#FFA95C',
    sunIntensity: 1.48,
    hemiSky: '#988DB2',
    hemiGround: '#3E3026',
    hemiIntensity: 0.62,
  },
  {
    id: 'night',
    title: 'Starry night',
    symbol: 'moon.stars.fill',
    tint: Palette.plum,
    bgHex: '#18213D',
    fogHex: '#1F2A4A',
    sunColor: '#B5C8FF',
    sunIntensity: 1.15,
    hemiSky: '#3A4D80',
    hemiGround: '#1E2438',
    hemiIntensity: 0.55,
  },
  {
    id: 'mist',
    title: 'Foggy morning',
    symbol: 'cloud.fog.fill',
    tint: Palette.inkSoft,
    bgHex: '#CBD8E2',
    fogHex: '#D5E0E8',
    sunColor: '#F4F7FA',
    sunIntensity: 1.3,
    hemiSky: '#DCE6EE',
    hemiGround: '#6A757D',
    hemiIntensity: 0.85,
  },
  {
    id: 'storm',
    title: 'Storm',
    symbol: 'cloud.bolt.fill',
    tint: '#5A6472',
    bgHex: '#435061',
    fogHex: '#505D70',
    sunColor: '#BFD0E8',
    sunIntensity: 1.1,
    hemiSky: '#68798F',
    hemiGround: '#2C3542',
    hemiIntensity: 0.65,
  },
  {
    id: 'cave',
    title: 'Underground',
    symbol: 'mountain.2.fill',
    tint: Palette.plum,
    bgHex: '#1D1829',
    fogHex: '#251F35',
    sunColor: '#D4B5FF',
    sunIntensity: 1.15,
    hemiSky: '#584480',
    hemiGround: '#221C30',
    hemiIntensity: 0.65,
  },
];

export function getSky(id: SkyPresetId): SkyConfig {
  return SkyPresets.find((s) => s.id === id) ?? SkyPresets[0];
}

export const WeatherOptions: { id: WeatherKind; title: string; symbol: string }[] = [
  { id: 'none', title: 'Clear', symbol: 'sun.max.fill' },
  { id: 'fireflies', title: 'Fireflies', symbol: 'sparkles' },
  { id: 'leaves', title: 'Leaves', symbol: 'leaf.fill' },
  { id: 'rain', title: 'Rain', symbol: 'cloud.rain.fill' },
  { id: 'storm', title: 'Stormy', symbol: 'cloud.bolt.fill' },
  { id: 'snow', title: 'Snow', symbol: 'snowflake' },
];

export const VistaPresets: { id: VistaPresetId; title: string; blurb: string }[] = [
  { id: 'alpineValley', title: 'Alpine Valley', blurb: 'Endless surrounding pine forests, rolling hills & snowy mountain peaks' },
  { id: 'coastalArchipelago', title: 'Archipelago', blurb: 'Distant forested islands & sea stacks dotted across the horizon' },
  { id: 'mistyHills', title: 'Misty Hills', blurb: 'Soft layered woodland hills stretching to the far horizon' },
  { id: 'volcanicPeaks', title: 'Craggy Peaks', blurb: 'Dramatic jagged mountains & rocky forest ridges' },
  { id: 'none', title: 'Ocean Only', blurb: 'Open endless sea horizon with no distant landmasses' },
];

export const VistaPropKinds: { id: VistaPropKind; title: string }[] = [
  { id: 'mountain', title: 'Mountain' },
  { id: 'pineCluster', title: 'Pines' },
  { id: 'oakCluster', title: 'Oaks' },
  { id: 'birchCluster', title: 'Birches' },
  { id: 'boulderRidge', title: 'Rocks' },
  { id: 'castleRuins', title: 'Tower' },
];

export const CompleteConditions: { id: CompleteCondition; title: string; symbol: string }[] = [
  { id: 'reachPortal', title: 'Reach the portal', symbol: 'sparkles' },
  { id: 'gatherBuddies', title: 'Gather all buddies & reach tavern', symbol: 'pawprint.fill' },
  { id: 'completeCourse', title: 'Drive through all checkpoints', symbol: 'car.fill' },
  { id: 'collectAll', title: 'Collect treasures', symbol: 'gift.fill' },
  { id: 'defeatAll', title: 'Defeat every baddie', symbol: 'bolt.fill' },
  { id: 'solvePuzzle', title: 'Solve the puzzle', symbol: 'square.grid.2x2.fill' },
  { id: 'collectKeys', title: 'Find the keys', symbol: 'key.fill' },
  { id: 'talkToNPC', title: 'Talk to someone', symbol: 'bubble.left.fill' },
];

export const EntitySectionMeta: {
  id: EntitySection;
  title: string;
  symbol: string;
  blurb: string;
}[] = [
  { id: 'cast', title: 'Cast', symbol: 'person.2.fill', blurb: 'Hero, friends and baddies.' },
  { id: 'things', title: 'Things', symbol: 'gift.fill', blurb: 'Chests, keys, doors and pickups.' },
  { id: 'hazards', title: 'Hazards', symbol: 'exclamationmark.triangle.fill', blurb: 'Traps and spawners.' },
  { id: 'puzzles', title: 'Puzzles', symbol: 'square.grid.2x2.fill', blurb: 'Plates, levers and torches.' },
  { id: 'scenery', title: 'Scenery', symbol: 'leaf.fill', blurb: 'Props, plants, platforms and lights.' },
  { id: 'markers', title: 'Markers', symbol: 'flag.fill', blurb: 'The portal and checkpoints.' },
];

export const EntityKindMeta: Record<
  EntityKind,
  {
    title: string;
    symbol: string;
    tint: string;
    section: EntitySection;
    defaultName: string;
    isAddable: boolean;
    usesStats: boolean;
  }
> = {
  hero: { title: 'Hero', symbol: 'figure.stand', tint: Palette.accent, section: 'cast', defaultName: 'Hero', isAddable: false, usesStats: false },
  npc: { title: 'NPC', symbol: 'bubble.left.fill', tint: Palette.sky, section: 'cast', defaultName: 'Friend', isAddable: true, usesStats: true },
  baddie: { title: 'Baddie', symbol: 'bolt.fill', tint: Palette.coral, section: 'cast', defaultName: 'Baddie', isAddable: true, usesStats: true },
  treasure: { title: 'Treasure', symbol: 'gift.fill', tint: Palette.gold, section: 'things', defaultName: 'Treasure chest', isAddable: true, usesStats: false },
  key: { title: 'Key', symbol: 'key.fill', tint: Palette.amber, section: 'things', defaultName: 'Gold key', isAddable: true, usesStats: false },
  door: { title: 'Door', symbol: 'lock.open.fill', tint: '#A9744F', section: 'things', defaultName: 'Locked door', isAddable: true, usesStats: false },
  pickup: { title: 'Pickup', symbol: 'bag.fill', tint: Palette.mint, section: 'things', defaultName: 'Pickup', isAddable: true, usesStats: false },
  trap: { title: 'Trap', symbol: 'exclamationmark.triangle.fill', tint: '#E4572E', section: 'hazards', defaultName: 'Spike trap', isAddable: true, usesStats: false },
  spawner: { title: 'Spawner', symbol: 'arrow.triangle.2.circlepath', tint: Palette.coral, section: 'hazards', defaultName: 'Spawner', isAddable: true, usesStats: false },
  puzzle: { title: 'Puzzle', symbol: 'square.grid.2x2.fill', tint: Palette.plum, section: 'puzzles', defaultName: 'Pressure plate', isAddable: true, usesStats: false },
  prop: { title: 'Prop', symbol: 'cube.fill', tint: Palette.mint, section: 'scenery', defaultName: 'Barrel', isAddable: true, usesStats: false },
  scenery: { title: 'Scenery', symbol: 'leaf.fill', tint: '#3E8E5A', section: 'scenery', defaultName: 'Tree', isAddable: true, usesStats: false },
  platform: { title: 'Platform', symbol: 'square.stack.3d.up.fill', tint: Palette.inkSoft, section: 'scenery', defaultName: 'Moving platform', isAddable: true, usesStats: false },
  sign: { title: 'Sign', symbol: 'text.bubble.fill', tint: '#C08A3E', section: 'scenery', defaultName: 'Sign', isAddable: true, usesStats: false },
  light: { title: 'Light', symbol: 'lightbulb.fill', tint: Palette.amber, section: 'scenery', defaultName: 'Torch', isAddable: true, usesStats: false },
  fxEmitter: { title: 'FX Emitter', symbol: 'sparkles', tint: Palette.sky, section: 'scenery', defaultName: 'FX Emitter', isAddable: true, usesStats: false },
  portal: { title: 'Portal', symbol: 'sparkles', tint: Palette.accent, section: 'markers', defaultName: 'Portal', isAddable: false, usesStats: false },
  checkpoint: { title: 'Checkpoint', symbol: 'flag.fill', tint: Palette.mint, section: 'markers', defaultName: 'Checkpoint', isAddable: true, usesStats: false },
};

export const ActionGroups: {
  id: ActionGroup;
  title: string;
  symbol: string;
  tint: string;
  blurb: string;
}[] = [
  { id: 'movement', title: 'Moving', symbol: 'figure.walk', tint: Palette.mint, blurb: 'Walk, run, jump and climb around the island.' },
  { id: 'combat', title: 'Fighting', symbol: 'bolt.fill', tint: Palette.coral, blurb: 'Punch, swing a sword, block and dodge.' },
  { id: 'interaction', title: 'Using things', symbol: 'hand.point.up.fill', tint: Palette.sky, blurb: 'Open doors, pick up treasure and talk to friends.' },
  { id: 'emotes', title: 'Showing off', symbol: 'hand.wave.fill', tint: Palette.amber, blurb: 'Wave, dance and celebrate.' },
  { id: 'skills', title: 'Magic & tricks', symbol: 'sparkles', tint: Palette.plum, blurb: 'Bolts, healing, shields and spin attacks.' },
];

export const ActionRegistry: CharacterAction[] = [
  // Movement
  { id: 'idle', title: 'Stand', symbol: 'figure.stand', group: 'movement', blurb: 'Breathe gently while waiting.', button: 'Automatic' },
  { id: 'walk', title: 'Walk', symbol: 'figure.walk', group: 'movement', blurb: 'Stroll across the island.', button: 'Stick / WASD' },
  { id: 'run', title: 'Run', symbol: 'figure.run', group: 'movement', blurb: 'Dash along the path.', button: 'Stick / Shift' },
  { id: 'sprint', title: 'Sprint', symbol: 'hare.fill', group: 'movement', blurb: 'Burst of fast running.', button: 'Hold Shift' },
  { id: 'jump', title: 'Jump', symbol: 'arrow.up', group: 'movement', blurb: 'Hop over gaps and traps.', button: 'A / Space' },
  { id: 'doubleJump', title: 'Double jump', symbol: 'arrow.up.circle.fill', group: 'movement', blurb: 'Jump a second time in mid-air.', button: 'Space in air' },
  { id: 'crouch', title: 'Crouch', symbol: 'arrow.down', group: 'movement', blurb: 'Duck low to sneak past.', button: 'C' },
  { id: 'climb', title: 'Climb', symbol: 'mountain.2.fill', group: 'movement', blurb: 'Scramble up steep hills.', button: 'Toward hill' },
  { id: 'swim', title: 'Swim', symbol: 'drop.fill', group: 'movement', blurb: 'Paddle in the sea around the island.', button: 'In water' },
  // Combat
  { id: 'punch', title: 'Punch', symbol: 'hand.raised.fill', group: 'combat', blurb: 'A quick close-up hit.', button: 'X / F' },
  { id: 'kick', title: 'Kick', symbol: 'figure.kickboxing', group: 'combat', blurb: 'Knocks baddies back.', button: 'X / F' },
  { id: 'swordLight', title: 'Sword swing', symbol: 'flame.fill', group: 'combat', blurb: 'Fast slash with your weapon.', button: 'Y / F' },
  { id: 'swordHeavy', title: 'Heavy smash', symbol: 'hammer.fill', group: 'combat', blurb: 'Big swing that deals extra damage.', button: 'Hold F' },
  { id: 'block', title: 'Block', symbol: 'shield.fill', group: 'combat', blurb: 'Hold up a shield against hits.', button: 'B / Q' },
  { id: 'parry', title: 'Parry', symbol: 'shield.checkerboard', group: 'combat', blurb: 'Deflect an attack at the last moment.', button: 'Tap Q' },
  { id: 'dodge', title: 'Dodge roll', symbol: 'arrow.right.circle.fill', group: 'combat', blurb: 'Roll out of the way in any direction.', button: 'B / Shift' },
  { id: 'shoot', title: 'Shoot', symbol: 'scope', group: 'combat', blurb: 'Fire an arrow or bolt at something far away.', button: 'Y with bow' },
  { id: 'throw', title: 'Throw', symbol: 'arrow.up.right', group: 'combat', blurb: 'Lob a rock or item.', button: 'Y with item' },
  { id: 'takeDamage', title: 'Get hit', symbol: 'heart.slash.fill', group: 'combat', blurb: 'The flinch when something hurts you.', button: 'Automatic' },
  { id: 'die', title: 'Fall over', symbol: 'heart.fill', group: 'combat', blurb: 'What happens when health runs out.', button: 'Automatic' },
  // Interaction
  { id: 'pickUp', title: 'Pick up', symbol: 'hand.point.up.fill', group: 'interaction', blurb: 'Grab coins, keys and treasure.', button: 'A / E near item' },
  { id: 'open', title: 'Open', symbol: 'lock.open.fill', group: 'interaction', blurb: 'Open doors, chests and gates.', button: 'E near door' },
  { id: 'talk', title: 'Talk', symbol: 'bubble.left.fill', group: 'interaction', blurb: 'Start a chat with an NPC.', button: 'E near friend' },
  { id: 'read', title: 'Read', symbol: 'book.fill', group: 'interaction', blurb: 'Read signs and books for hints.', button: 'E near sign' },
  { id: 'push', title: 'Push', symbol: 'arrow.right.to.line', group: 'interaction', blurb: 'Shove crates and boulders.', button: 'Walk into prop' },
  // Emotes
  { id: 'wave', title: 'Wave', symbol: 'hand.wave.fill', group: 'emotes', blurb: 'A friendly hello.', button: '1 / Emote' },
  { id: 'dance', title: 'Dance', symbol: 'figure.dance', group: 'emotes', blurb: 'A silly dance. Kids will press this a lot.', button: '2 / Emote' },
  { id: 'cheer', title: 'Cheer', symbol: 'hand.thumbsup.fill', group: 'emotes', blurb: 'Throw your arms up and celebrate.', button: '3 / Emote' },
  { id: 'laugh', title: 'Laugh', symbol: 'face.smiling.fill', group: 'emotes', blurb: 'A big cartoon laugh.', button: 'Emote' },
  // Skills
  { id: 'magicBolt', title: 'Magic bolt', symbol: 'sparkles', group: 'skills', blurb: 'Fires a glowing bolt. Costs magic.', button: 'R / Magic' },
  { id: 'heal', title: 'Heal', symbol: 'cross.case.fill', group: 'skills', blurb: 'Get some health back. Costs magic.', button: 'H / Heal' },
  { id: 'shieldSpell', title: 'Magic shield', symbol: 'shield.checkerboard', group: 'skills', blurb: 'A bubble that blocks hits for a while.', button: 'Spell' },
  { id: 'teleport', title: 'Teleport', symbol: 'sparkles', group: 'skills', blurb: 'Blink a short distance forwards.', button: 'Spell' },
  { id: 'spinAttack', title: 'Spin attack', symbol: 'arrow.triangle.2.circlepath', group: 'skills', blurb: 'Spin with your sword out to hit nearby baddies.', button: 'Hold F' },
  { id: 'stroll', title: 'Stroll', symbol: 'figure.walk', group: 'skills', blurb: 'Stroll roads & trails, look around, sit on rocks/logs/stumps & wave.', button: 'Auto Skill' },
  // Storybook Village Daily Life, Chores & Seasonal Skills
  { id: 'sweep', title: 'Sweep porch', symbol: 'sparkles', group: 'interaction', blurb: 'Sweep the yard, porch, or cave floor with a broom.', button: 'Village Chore' },
  { id: 'rake', title: 'Rake leaves', symbol: 'leaf.fill', group: 'interaction', blurb: 'Pull a garden rake to gather leaves and tidy soil.', button: 'Village Chore' },
  { id: 'hoe', title: 'Hoe garden', symbol: 'hammer.fill', group: 'interaction', blurb: 'Chop and turn garden soil with a two-handed hoe.', button: 'Village Chore' },
  { id: 'waterGarden', title: 'Water plants', symbol: 'drop.fill', group: 'interaction', blurb: 'Tilt a watering can to water flowers and garden beds.', button: 'Village Chore' },
  { id: 'forage', title: 'Forage & gather', symbol: 'leaf.fill', group: 'interaction', blurb: 'Kneel to pluck wild berries, herbs, and mushrooms.', button: 'Village Chore' },
  { id: 'tinker', title: 'Tinker & tidy', symbol: 'hammer.fill', group: 'interaction', blurb: 'Work with both hands at a table, nest, or workbench.', button: 'Village Chore' },
  { id: 'eat', title: 'Eat snack', symbol: 'heart.fill', group: 'emotes', blurb: 'Lift a tasty berry, apple, or snack to the mouth and chew.', button: 'Village Life' },
  { id: 'drink', title: 'Sip warm mug', symbol: 'drop.fill', group: 'emotes', blurb: 'Cradle a cozy wooden mug with both hands and take a sip.', button: 'Village Life' },
  { id: 'sitObserve', title: 'Sit & enjoy view', symbol: 'eye.fill', group: 'emotes', blurb: 'Sit comfortably on a rock, log, or bench and watch the world.', button: 'Village Life' },
  { id: 'bask', title: 'Bask in sun', symbol: 'sun.max.fill', group: 'emotes', blurb: 'Lean back with face tilted to the warm sunshine.', button: 'Village Life' },
  { id: 'stretchYawn', title: 'Stretch & yawn', symbol: 'figure.arms.open', group: 'emotes', blurb: 'Big morning or evening overhead stretch and yawn.', button: 'Village Life' },
  { id: 'sitNodOff', title: 'Doze off seated', symbol: 'moon.stars.fill', group: 'emotes', blurb: 'Drowsily nod off while seated, then gently catch yourself.', button: 'Village Life' },
  { id: 'wakeUp', title: 'Wake up & rub eyes', symbol: 'sun.max.fill', group: 'emotes', blurb: 'Rise from sleep, rub eyes, and stretch into the day.', button: 'Village Life' },
  { id: 'lookAround', title: 'Look around', symbol: 'eye.fill', group: 'emotes', blurb: 'Pause on the trail, shade eyes, and admire the forest vista.', button: 'Village Life' },
  { id: 'warmUp', title: 'Warm hands', symbol: 'flame.fill', group: 'emotes', blurb: 'Rub hands together and blow warm breath in chilly weather.', button: 'Winter Skill' },
  { id: 'listenNod', title: 'Listen & nod', symbol: 'bubble.left.fill', group: 'emotes', blurb: 'Attentive friendly nods while listening to a neighbor talk.', button: 'Social Skill' },
  { id: 'greetBow', title: 'Polite bow', symbol: 'hand.wave.fill', group: 'emotes', blurb: 'Warm storybook bow and tip of the hat when meeting a friend.', button: 'Social Skill' },
  { id: 'chopWood', title: 'Chop firewood', symbol: 'hammer.fill', group: 'skills', blurb: 'Split firewood logs with an axe for autumn and winter.', button: 'Fall / Winter' },
  { id: 'gatherWood', title: 'Gather firewood', symbol: 'leaf.fill', group: 'skills', blurb: 'Stoop to bundle split logs and carry firewood in both arms.', button: 'Fall / Winter' },
  { id: 'iceSkate', title: 'Ice skate', symbol: 'snowflake', group: 'movement', blurb: 'Glide gracefully across frozen rivers and streams in winter.', button: 'Winter Skill' },
  { id: 'throwSnowball', title: 'Throw snowball', symbol: 'snowflake', group: 'skills', blurb: 'Scoop up fresh snow, pack a snowball, and toss it playfully!', button: 'Winter Skill' },
  { id: 'pickFruit', title: 'Pick spring fruit', symbol: 'leaf.fill', group: 'skills', blurb: 'Reach up into fruit tree branches to pluck ripe spring fruit.', button: 'Spring Skill' },
];

export const StarterActions: string[] = [
  'idle',
  'walk',
  'run',
  'jump',
  'swim',
  'pickUp',
  'open',
  'talk',
  'punch',
  'swordLight',
  'block',
  'wave',
  'dance',
];

export const ActionPresets: { id: string; name: string; symbol: string; ids: string[] }[] = [
  {
    id: 'adventurer',
    name: 'Adventurer',
    symbol: 'figure.walk',
    ids: ['idle', 'walk', 'run', 'jump', 'climb', 'swim', 'pickUp', 'open', 'talk', 'punch', 'swordLight', 'block', 'wave', 'dance'],
  },
  {
    id: 'storybookVillager',
    name: 'Storybook Villager',
    symbol: 'pawprint.fill',
    ids: [
      'idle',
      'walk',
      'swim',
      'stroll',
      'sweep',
      'rake',
      'hoe',
      'waterGarden',
      'forage',
      'tinker',
      'eat',
      'drink',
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
      'wave',
      'talk',
      'laugh',
      'dance',
    ],
  },
  {
    id: 'ninja',
    name: 'Ninja',
    symbol: 'figure.run',
    ids: ['idle', 'walk', 'run', 'sprint', 'jump', 'doubleJump', 'crouch', 'climb', 'dodge', 'punch', 'kick', 'swordLight', 'throw', 'block', 'wave'],
  },
  {
    id: 'knight',
    name: 'Knight',
    symbol: 'shield.fill',
    ids: ['idle', 'walk', 'run', 'jump', 'block', 'parry', 'swordLight', 'swordHeavy', 'takeDamage', 'open', 'pickUp', 'wave'],
  },
  {
    id: 'wizard',
    name: 'Wizard',
    symbol: 'sparkles',
    ids: ['idle', 'walk', 'run', 'jump', 'magicBolt', 'heal', 'shieldSpell', 'teleport', 'read', 'talk', 'wave', 'dance'],
  },
];

export const PresetLibrary = {
  brains: ['Patroller', 'Chaser', 'Charger', 'Shooter', 'Flyer', 'Lurker', 'Boss'],
  puzzles: ['Pressure plate', 'Lever', 'Key & lock', 'Push block', 'Torch light', 'Rune order', 'Timer gate', 'Counter lock'],
  loot: ['Coins', 'Gems', 'Keys', 'Health', 'Magic', 'Nothing'],
  personalities: ['Friendly', 'Grumpy', 'Sleepy', 'Excited', 'Shy', 'Brave', 'Sneaky'],
  heroBodies: [
    'StandardHumanoid',
    'Adventurer',
    'Knight',
    'Explorer',
    'Ninja',
    'Wizard',
    'Robot',
    'Skunk',
    'Porcupine',
    'Mole Rat',
    'Vulture',
  ],
  themes: ['Adventure', 'Candy', 'Spooky', 'Sci-Fi', 'Paper', 'Neon', 'Nature', 'Pirate'],
};

export const BehaviorVocabulary = {
  events: [
    { key: 'levelStarts', label: 'the level starts', needsDetail: false, detailHint: '', symbol: 'flag.fill' },
    { key: 'playerTouches', label: 'the player touches me', needsDetail: false, detailHint: '', symbol: 'hand.tap.fill' },
    { key: 'playerNear', label: 'the player comes near', needsDetail: true, detailHint: '14m (optional range)', symbol: 'figure.walk' },
    { key: 'seesPlayer', label: 'I see the player', needsDetail: true, detailHint: '24m sight or spatial (optional)', symbol: 'eye.fill' },
    { key: 'takesDamage', label: 'I get hit', needsDetail: false, detailHint: '', symbol: 'heart.slash.fill' },
    { key: 'healthLow', label: 'my health gets low', needsDetail: false, detailHint: '', symbol: 'heart.fill' },
    { key: 'baddiesGone', label: 'all the baddies are gone', needsDetail: false, detailHint: '', symbol: 'bolt.fill' },
    { key: 'playerTalks', label: 'the player talks to me', needsDetail: false, detailHint: '', symbol: 'bubble.left.fill' },
    { key: 'playerUses', label: 'the player presses use near me', needsDetail: false, detailHint: '', symbol: 'hand.point.up.fill' },
    { key: 'misfitPowerUsed', label: 'a misfit power is used', needsDetail: true, detailHint: 'skunkScent', symbol: 'sparkles' },
    { key: 'puzzleSolved', label: 'this puzzle is solved', needsDetail: false, detailHint: '', symbol: 'checkmark.circle.fill' },
    { key: 'timer', label: 'a timer ticks', needsDetail: true, detailHint: 'every 3 seconds', symbol: 'timer' },
    { key: 'heroKeyPress', label: 'the player presses button', needsDetail: true, detailHint: 'Digit1 / KeyG / KeyF', symbol: 'hand.tap.fill' },
  ] as ClauseDefinition[],

  conditions: [
    { key: 'hasKey', label: 'the player has a key', needsDetail: false, detailHint: '', symbol: 'key.fill' },
    { key: 'playerClose', label: 'the player is close', needsDetail: false, detailHint: '', symbol: 'figure.stand' },
    { key: 'isFlying', label: 'I am flying', needsDetail: false, detailHint: '', symbol: 'wind' },
    { key: 'isGrounded', label: 'I am on the ground', needsDetail: false, detailHint: '', symbol: 'figure.stand' },
    { key: 'flagSet', label: 'something already happened', needsDetail: true, detailHint: 'found the sword', symbol: 'flag.fill' },
    { key: 'isBoss', label: 'this is a boss', needsDetail: false, detailHint: '', symbol: 'crown.fill' },
    { key: 'healthFull', label: 'the player is at full health', needsDetail: false, detailHint: '', symbol: 'heart.fill' },
    { key: 'isWinterSnow', label: 'it is winter / snowing', needsDetail: false, detailHint: '', symbol: 'snowflake' },
    { key: 'isAutumn', label: 'it is fall / autumn', needsDetail: false, detailHint: '', symbol: 'leaf.fill' },
    { key: 'isSpring', label: 'it is spring weather', needsDetail: false, detailHint: '', symbol: 'sun.max.fill' },
    { key: 'isSummer', label: 'it is warm summer weather', needsDetail: false, detailHint: '', symbol: 'drop.fill' },
    { key: 'isNightTime', label: 'it is night time', needsDetail: false, detailHint: '', symbol: 'moon.stars.fill' },
    { key: 'neighborNear', label: 'another villager is nearby', needsDetail: false, detailHint: '', symbol: 'person.2.fill' },
    { key: 'holdingItem', label: 'the player is holding', needsDetail: true, detailHint: 'fishingPole / axe / sword', symbol: 'bag.fill' },
    { key: 'fishingPhase', label: 'fishing is in phase', needsDetail: true, detailHint: 'waiting / bite / reeling', symbol: 'drop.fill' },
    { key: 'nearPropKind', label: 'the player is near prop', needsDetail: true, detailHint: 'choppingLog / tree / water', symbol: 'figure.stand' },
  ] as ClauseDefinition[],

  actions: [
    { key: 'chase', label: 'chase the player', needsDetail: false, detailHint: '', symbol: 'figure.run' },
    { key: 'patrol', label: 'walk my patrol path', needsDetail: false, detailHint: '', symbol: 'arrow.triangle.2.circlepath' },
    { key: 'flyPattern', label: 'fly a sky pattern', needsDetail: true, detailHint: 'figure8 / circle / swoop', symbol: 'wind' },
    { key: 'flee', label: 'run away', needsDetail: false, detailHint: '', symbol: 'arrow.left.circle.fill' },
    { key: 'attack', label: 'attack (library action)', needsDetail: true, detailHint: 'fireBreath / groundPound / clawSlash', symbol: 'flame.fill' },
    { key: 'randomAttack', label: 'pick primary or secondary attack', needsDetail: false, detailHint: '', symbol: 'sparkles' },
    { key: 'landAndAttack', label: 'land and ground-slam', needsDetail: true, detailHint: 'groundPound', symbol: 'hammer.fill' },
    { key: 'enrage', label: 'enrage (faster & fiercer)', needsDetail: false, detailHint: '', symbol: 'flame.fill' },
    { key: 'playAnimation', label: 'play an action', needsDetail: true, detailHint: 'sweep / chopWood / iceSkate / throwSnowball / pickFruit', symbol: 'figure.dance' },
    { key: 'playHeroMotion', label: 'hero plays a motion', needsDetail: true, detailHint: 'fishingCast / chopWood / swing / preset name', symbol: 'figure.dance' },
    { key: 'liveVillageRoutine', label: 'live autonomous village routine', needsDetail: true, detailHint: 'auto / cave / hollow / nest / cabin / rock', symbol: 'pawprint.fill' },
    { key: 'doYardChore', label: 'do a home or yard chore', needsDetail: true, detailHint: 'sweep / rake / hoe / waterGarden / forage / tinker', symbol: 'sparkles' },
    { key: 'doSeasonalActivity', label: 'do a seasonal activity', needsDetail: true, detailHint: 'chopWood / gatherWood / iceSkate / throwSnowball / pickFruit / swim', symbol: 'snowflake' },
    { key: 'eatOrDrink', label: 'have a snack or warm drink', needsDetail: true, detailHint: 'eat / drink', symbol: 'heart.fill' },
    { key: 'restAtHome', label: 'rest, bask, or sleep at home', needsDetail: true, detailHint: 'sitObserve / bask / sleep / stretchYawn', symbol: 'moon.stars.fill' },
    { key: 'chatWithNeighbor', label: 'greet and chat with nearby villager', needsDetail: true, detailHint: 'wave / talk / listenNod / laugh', symbol: 'bubble.left.fill' },
    { key: 'dualInteract', label: 'invite hero for physical interaction', needsDetail: true, detailHint: 'hug / handshake / partnerDance / ledgeBoost / carryRescue', symbol: 'figure.2.arms.open' },
    { key: 'say', label: 'say something', needsDetail: true, detailHint: 'Welcome, traveller!', symbol: 'bubble.left.fill' },
    { key: 'playSound', label: 'play a sound', needsDetail: true, detailHint: 'coin chime', symbol: 'speaker.wave.2.fill' },
    { key: 'playMusic', label: 'play or switch music', needsDetail: true, detailHint: 'battle / victory', symbol: 'speaker.wave.2.fill' },
    { key: 'stopAudio', label: 'stop music or sound', needsDetail: false, detailHint: '', symbol: 'speaker.slash.fill' },
    { key: 'openDoor', label: 'open the door', needsDetail: false, detailHint: '', symbol: 'lock.open.fill' },
    { key: 'activateMechanism', label: 'activate object mechanism', needsDetail: true, detailHint: 'lever_pulled', symbol: 'interaction.designer' },
    { key: 'unlockMisfitPower', label: 'unlock misfit power', needsDetail: true, detailHint: 'porcupineQuills', symbol: 'sparkles' },
    { key: 'giveTreasure', label: 'give a treasure', needsDetail: true, detailHint: '3 coins', symbol: 'gift.fill' },
    { key: 'giveItem', label: 'give the player an item', needsDetail: true, detailHint: 'Gold key', symbol: 'bag.fill' },
    { key: 'spawn', label: 'make a baddie appear', needsDetail: true, detailHint: 'Slime', symbol: 'plus.circle.fill' },
    { key: 'heal', label: 'get some health back', needsDetail: false, detailHint: '', symbol: 'heart.fill' },
    { key: 'takeDamage', label: 'take damage', needsDetail: true, detailHint: '1 heart', symbol: 'heart.slash.fill' },
    { key: 'setFlag', label: 'remember something happened', needsDetail: true, detailHint: 'torch lit', symbol: 'flag.fill' },
    { key: 'endLevel', label: 'finish the level', needsDetail: false, detailHint: '', symbol: 'sparkles' },
    { key: 'shakeCamera', label: 'shake the camera', needsDetail: false, detailHint: '', symbol: 'waveform.path' },
    { key: 'showMessage', label: 'show a message', needsDetail: true, detailHint: 'The gate is locked!', symbol: 'text.bubble.fill' },
    { key: 'unlockPortal', label: 'open the portal', needsDetail: false, detailHint: '', symbol: 'sparkles' },
    { key: 'playSkit', label: 'play a story skit', needsDetail: true, detailHint: 'Skit name', symbol: 'film' },
    { key: 'cutawayCamera', label: 'swoop camera to shot', needsDetail: true, detailHint: 'Camera shot name', symbol: 'eye.fill' },
    { key: 'spawnFx', label: 'spawn magic / dust VFX burst', needsDetail: true, detailHint: 'Magic Sparkles', symbol: 'sparkles' },
    { key: 'destroySelf', label: 'disappear', needsDetail: false, detailHint: '', symbol: 'xmark.circle.fill' },
  ] as ClauseDefinition[],
};

export interface MisfitAbilityMeta {
  id: MisfitAbilityId;
  title: string;
  shortTag: string;
  flawLabel: string;
  strengthLabel: string;
  blurb: string;
  colorHex: string;
  symbol: string;
  cooldownSec: number;
}

export const MisfitAbilityCatalog: MisfitAbilityMeta[] = [
  {
    id: 'skunkScent',
    title: 'Skunk Scent',
    shortTag: 'Scent',
    flawLabel: 'Too Stinky',
    strengthLabel: 'Clears Bramble & Shoos Pests',
    blurb: 'Puffs a breezy cloud that clears thorny briars and shoos grumpy pests away.',
    colorHex: '#A3E635',
    symbol: 'sparkles',
    cooldownSec: 1.6,
  },
  {
    id: 'porcupineQuills',
    title: 'Quill Shot',
    shortTag: 'Quills',
    flawLabel: 'Too Prickly',
    strengthLabel: 'Snaps Far Acorn Latches',
    blurb: 'Launches 3 fanned quills to pop high hanging latches and startle baddies.',
    colorHex: '#F59E0B',
    symbol: 'bolt.fill',
    cooldownSec: 1.0,
  },
  {
    id: 'moleSonar',
    title: 'Ear Sonar',
    shortTag: 'Sonar',
    flawLabel: 'Poor Eyesight',
    strengthLabel: 'Finds Buried Secrets & Trails',
    blurb: 'Sends golden echo waves that reveal hidden buddies, buried truffles, and chests.',
    colorHex: '#38BDF8',
    symbol: 'waveform.path',
    cooldownSec: 2.2,
  },
  {
    id: 'vultureSight',
    title: 'High Sight',
    shortTag: 'Lookout',
    flawLabel: 'Gliding Scavenger',
    strengthLabel: 'Spots Distant Buddies & Goals',
    blurb: 'Soars into a wide sky-lookout view, beaming golden beacons on far landmarks.',
    colorHex: '#C084FC',
    symbol: 'eye.fill',
    cooldownSec: 3.0,
  },
];

export const MisfitAbilityById: Record<MisfitAbilityId, MisfitAbilityMeta> = {
  skunkScent: MisfitAbilityCatalog[0],
  porcupineQuills: MisfitAbilityCatalog[1],
  moleSonar: MisfitAbilityCatalog[2],
  vultureSight: MisfitAbilityCatalog[3],
};

export interface StorybookThemeMeta {
  id: StorybookThemeId;
  title: string;
  paperBg: string;
  paperSurface: string;
  inkHex: string;
  mutedHex: string;
  accentHex: string;
  borderHex: string;
}

export const StorybookThemeCatalog: StorybookThemeMeta[] = [
  {
    id: 'woodland',
    title: 'Woodland Parchment',
    paperBg: '#F6EEDF',
    paperSurface: '#EFE3CE',
    inkHex: '#2B2118',
    mutedHex: '#6E5A47',
    accentHex: '#8C4A27',
    borderHex: '#D5C3A8',
  },
  {
    id: 'goldenMeadow',
    title: 'Golden Meadow',
    paperBg: '#FBF4DE',
    paperSurface: '#F3E7C5',
    inkHex: '#2A2315',
    mutedHex: '#6F6140',
    accentHex: '#B45309',
    borderHex: '#DEC99A',
  },
  {
    id: 'moonlitFable',
    title: 'Moonlit Fable',
    paperBg: '#1B1F2E',
    paperSurface: '#242A3E',
    inkHex: '#F3EFE4',
    mutedHex: '#B6B1A6',
    accentHex: '#E9B44C',
    borderHex: '#3B435E',
  },
];

export const StorybookThemeById: Record<StorybookThemeId, StorybookThemeMeta> = {
  woodland: StorybookThemeCatalog[0],
  goldenMeadow: StorybookThemeCatalog[1],
  moonlitFable: StorybookThemeCatalog[2],
};

export function defaultStorybookConfig(): StorybookConfig {
  return {
    enabled: false,
    theme: 'woodland',
    subtitle: 'An Interactive Forest Fable',
    authorCredit: '',
    prologueText: '',
    epilogueTitle: 'And So the Journey Continues…',
    epilogueText: '',
    moralLine: '',
  };
}

export function ruleSentence(card: BehaviorCard): string {
  const phrase = (def: ClauseDefinition | undefined, detail: string | undefined, fallback: string) => {
    if (!def) return fallback;
    const trimmed = (detail ?? '').trim();
    return trimmed ? `${def.label} (${trimmed})` : def.label;
  };
  const when = phrase(
    BehaviorVocabulary.events.find((e) => e.key === card.when?.key),
    card.when?.detail,
    'something happens'
  );
  const pieces = [`When ${when}`];
  const conditions = card.conditions ?? [];
  if (conditions.length > 0) {
    const words = conditions.map((c) =>
      phrase(
        BehaviorVocabulary.conditions.find((d) => d.key === c.key),
        c.detail,
        'something is true'
      )
    );
    pieces.push(`if ${joinList(words)}`);
  }
  const actions = card.actions ?? [];
  if (actions.length === 0) {
    pieces.push('then nothing yet');
  } else {
    const words = actions.map((a) => {
      const base = phrase(
        BehaviorVocabulary.actions.find((d) => d.key === a.key),
        a.detail,
        'do something'
      );
      if (a.key === 'playSound' || a.key === 'playMusic') {
        const extras: string[] = [];
        if (a.audioMode === 'loop') extras.push('loop');
        else if (a.audioMode === 'oneOff') extras.push('one-off');
        if (a.audioDurationSec && a.audioDurationSec > 0) extras.push(`for ${a.audioDurationSec}s`);
        return extras.length > 0 ? `${base} [${extras.join(', ')}]` : base;
      }
      return base;
    });
    pieces.push(`then ${joinList(words)}`);
  }
  let text = pieces.join(', ') + '.';
  if (card.isOnce) text += ' Only the first time.';
  return text;
}

function joinList(words: string[]): string {
  if (words.length <= 1) return words[0] ?? '';
  if (words.length === 2) return `${words[0]} and ${words[1]}`;
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

export const RecipeLibrary: RuleRecipe[] = [
  { id: 'chase', title: 'Chase the player', symbol: 'figure.run', blurb: 'Sees you, then runs after you.', whenKey: 'seesPlayer', conditionKeys: [], actionKeys: ['chase', 'say'], kinds: ['baddie'], category: 'threat' },
  { id: 'patrol', title: 'Guard a path', symbol: 'arrow.triangle.2.circlepath', blurb: 'Walks back and forth, then attacks.', whenKey: 'seesPlayer', conditionKeys: ['playerClose'], actionKeys: ['attack'], kinds: ['baddie'], category: 'threat' },
  { id: 'lockedDoor', title: 'Locked door', symbol: 'lock.open.fill', blurb: 'Only opens with a key.', whenKey: 'playerUses', conditionKeys: ['hasKey'], actionKeys: ['openDoor', 'playSound'], kinds: ['door'], category: 'travel' },
  { id: 'openWhenDone', title: 'Opens when all gone', symbol: 'bolt.fill', blurb: 'Opens once every baddie is beaten.', whenKey: 'baddiesGone', conditionKeys: [], actionKeys: ['openDoor', 'showMessage'], kinds: ['door', 'portal'], category: 'travel' },
  { id: 'chest', title: 'Treasure chest', symbol: 'gift.fill', blurb: 'Gives coins when you touch it.', whenKey: 'playerTouches', conditionKeys: [], actionKeys: ['giveTreasure', 'playSound', 'destroySelf'], kinds: ['treasure'], category: 'travel' },
  { id: 'chat', title: 'Friendly hello', symbol: 'bubble.left.fill', blurb: 'Says a line when you talk.', whenKey: 'playerTalks', conditionKeys: [], actionKeys: ['say', 'playAnimation'], kinds: ['npc'], category: 'social' },
  { id: 'quest', title: 'Give a quest', symbol: 'list.bullet', blurb: 'Asks for help and gives a key.', whenKey: 'playerTalks', conditionKeys: ['flagSet'], actionKeys: ['say', 'giveItem'], kinds: ['npc'], category: 'social' },
  { id: 'trap', title: 'Hidden trap', symbol: 'exclamationmark.triangle.fill', blurb: 'Hurts whoever steps on it.', whenKey: 'playerTouches', conditionKeys: [], actionKeys: ['takeDamage', 'playSound'], kinds: ['trap'], category: 'threat' },
  { id: 'plate', title: 'Plate opens door', symbol: 'square.grid.2x2.fill', blurb: 'Stand on it and a door opens.', whenKey: 'playerTouches', conditionKeys: [], actionKeys: ['setFlag', 'playSound'], kinds: ['puzzle'], category: 'travel' },
  { id: 'checkpoint', title: 'Checkpoint', symbol: 'flag.fill', blurb: 'Remembers you were here.', whenKey: 'playerTouches', conditionKeys: [], actionKeys: ['setFlag', 'playSound', 'showMessage'], kinds: ['checkpoint'], category: 'travel' },
  { id: 'bossPhase', title: 'Boss second phase', symbol: 'crown.fill', blurb: 'Gets angry and fierce when health is low.', whenKey: 'healthLow', conditionKeys: ['isBoss'], actionKeys: ['say', 'enrage', 'shakeCamera'], kinds: ['baddie'], category: 'threat' },
  { id: 'airborneHunt', title: 'Sight hunt & breath', symbol: 'wind', blurb: 'Spots hero by sight/range, chases & uses random action.', whenKey: 'seesPlayer', conditionKeys: [], actionKeys: ['chase', 'randomAttack'], kinds: ['baddie'], category: 'threat' },
  { id: 'flyerLandingSmash', title: 'Land & ground-slam', symbol: 'hammer.fill', blurb: 'When flying close to hero, lands to slam the earth.', whenKey: 'playerNear', conditionKeys: ['isFlying'], actionKeys: ['landAndAttack'], kinds: ['baddie'], category: 'threat' },
  { id: 'spawnWave', title: 'Summon a wave', symbol: 'plus.circle.fill', blurb: 'Calls for help when hurt.', whenKey: 'takesDamage', conditionKeys: [], actionKeys: ['spawn', 'say'], kinds: ['baddie', 'spawner'], category: 'threat' },
  // Storybook Village Living-World & Seasonal Presets
  { id: 'villagerDailyLife', title: 'Autonomous Villager Life', symbol: 'pawprint.fill', blurb: 'Does home & yard chores, strolls trails, sits on rocks, chats with neighbors & adapts to the season.', whenKey: 'levelStarts', conditionKeys: [], actionKeys: ['liveVillageRoutine'], kinds: ['npc'], category: 'work' },
  { id: 'homeBearCave', title: 'Bear in Cave Home', symbol: 'mountain.2.fill', blurb: 'Lives by cave home: stretches, forages, chops firewood, naps, then strolls trails & sits on boulders.', whenKey: 'levelStarts', conditionKeys: [], actionKeys: ['liveVillageRoutine', 'doYardChore'], kinds: ['npc'], category: 'leisure' },
  { id: 'homeOwlHollow', title: 'Owl in Tree Hollow', symbol: 'moon.stars.fill', blurb: 'Perches by tree hollow, sips tea, observes the forest, tidies nest, and strolls woodland paths.', whenKey: 'levelStarts', conditionKeys: [], actionKeys: ['liveVillageRoutine', 'restAtHome'], kinds: ['npc'], category: 'leisure' },
  { id: 'homeBirdNest', title: 'Bluebird in Tree Nest', symbol: 'leaf.fill', blurb: 'Tends tree nest, picks spring fruit, waters flowers, and hops along forest trails greeting friends.', whenKey: 'levelStarts', conditionKeys: [], actionKeys: ['liveVillageRoutine', 'doSeasonalActivity'], kinds: ['npc'], category: 'work' },
  { id: 'homeHorseCabin', title: 'Horse at Woodland Cabin', symbol: 'hammer.fill', blurb: 'Sweeps cabin porch, hoes & rakes the yard, chops & gathers firewood, then strolls over the bridge.', whenKey: 'levelStarts', conditionKeys: [], actionKeys: ['liveVillageRoutine', 'doYardChore'], kinds: ['npc'], category: 'work' },
  { id: 'homeLizardRock', title: 'Lizard on Sunning Rock', symbol: 'sun.max.fill', blurb: 'Basks in warm sun on rocks, stretches, forages herbs, and warms hands when chilly.', whenKey: 'levelStarts', conditionKeys: [], actionKeys: ['liveVillageRoutine', 'restAtHome'], kinds: ['npc'], category: 'leisure' },
  { id: 'seasonalFallWinterWood', title: 'Fall & Winter Woodcutter', symbol: 'hammer.fill', blurb: 'Chops firewood logs with an axe, gathers firewood bundles, and rakes autumn leaves.', whenKey: 'timer', conditionKeys: [], actionKeys: ['doSeasonalActivity', 'eatOrDrink'], kinds: ['npc'], category: 'work' },
  { id: 'seasonalWinterIceSnow', title: 'Winter Ice Skater & Snowballs', symbol: 'snowflake', blurb: 'When snowing, ice-skates on frozen rivers, tosses snowballs, and warms hands.', whenKey: 'timer', conditionKeys: ['isWinterSnow'], actionKeys: ['doSeasonalActivity'], kinds: ['npc'], category: 'moods' },
  { id: 'seasonalSpringFruit', title: 'Spring Fruit Picker & Gardener', symbol: 'leaf.fill', blurb: 'Reaches up to pick ripe fruit from trees, hoes garden soil, and waters blossoms.', whenKey: 'timer', conditionKeys: ['isSpring'], actionKeys: ['doSeasonalActivity', 'doYardChore'], kinds: ['npc'], category: 'work' },
  { id: 'seasonalSummerSwim', title: 'Summer River Swimmer', symbol: 'drop.fill', blurb: 'Goes for a refreshing summer swim in the river or stream, then basks in the sun.', whenKey: 'timer', conditionKeys: ['isSummer'], actionKeys: ['doSeasonalActivity', 'restAtHome'], kinds: ['npc'], category: 'leisure' },
  { id: 'villagerTrailChat', title: 'Friendly Trail Encounter', symbol: 'bubble.left.fill', blurb: 'Stops to wave, bow, chat, listen & nod, and share a laugh when meeting another villager.', whenKey: 'playerNear', conditionKeys: [], actionKeys: ['chatWithNeighbor'], kinds: ['npc'], category: 'social' },
];

export const StatLibrary: BindableStat[] = [
  { id: 'health', title: 'Health', symbol: 'heart.fill', isLive: true },
  { id: 'stamina', title: 'Stamina', symbol: 'figure.run', isLive: true },
  { id: 'energy', title: 'Energy', symbol: 'bolt.fill', isLive: true },
  { id: 'magic', title: 'Magic', symbol: 'sparkles', isLive: true },
  { id: 'coins', title: 'Coins', symbol: 'circle.fill', isLive: true },
  { id: 'gems', title: 'Gems', symbol: 'diamond.fill', isLive: false },
  { id: 'keys', title: 'Keys', symbol: 'key.fill', isLive: true },
  { id: 'timer', title: 'Timer', symbol: 'timer', isLive: true },
  { id: 'objectives', title: 'Objectives', symbol: 'list.bullet', isLive: true },
  { id: 'inventory', title: 'Inventory', symbol: 'bag.fill', isLive: false },
  { id: 'map', title: 'Minimap', symbol: 'map.fill', isLive: true },
  { id: 'pause', title: 'Pause', symbol: 'pause.fill', isLive: false },
];

export const WidgetKindMeta: Record<
  WidgetKind,
  {
    title: string;
    symbol: string;
    blurb: string;
    defaultWidth: number;
    defaultHeight: number;
    usesBinding: boolean;
  }
> = {
  bar: { title: 'Stat bar', symbol: 'chart.bar.fill', blurb: 'Shows health, stamina or magic.', defaultWidth: 190, defaultHeight: 28, usesBinding: true },
  counter: { title: 'Counter', symbol: 'number.circle.fill', blurb: 'Counts coins, gems or keys.', defaultWidth: 108, defaultHeight: 34, usesBinding: true },
  inventoryGrid: { title: 'Bag slots', symbol: 'square.grid.3x3.fill', blurb: 'A row of slots for items.', defaultWidth: 184, defaultHeight: 44, usesBinding: false },
  minimap: { title: 'Minimap', symbol: 'map.fill', blurb: 'A little map of where you are.', defaultWidth: 112, defaultHeight: 88, usesBinding: false },
  objectiveList: { title: 'To-do list', symbol: 'list.bullet', blurb: 'What to do next.', defaultWidth: 236, defaultHeight: 76, usesBinding: false },
  dialogue: { title: 'Speech box', symbol: 'bubble.left.fill', blurb: 'What a character is saying.', defaultWidth: 280, defaultHeight: 74, usesBinding: false },
  pauseButton: { title: 'Pause button', symbol: 'pause.fill', blurb: 'Stops the game.', defaultWidth: 42, defaultHeight: 42, usesBinding: false },
  timer: { title: 'Timer', symbol: 'timer', blurb: 'Counts down or up.', defaultWidth: 94, defaultHeight: 32, usesBinding: false },
  bossBar: { title: 'Boss bar', symbol: 'figure.arms.open', blurb: 'Big health bar for a boss.', defaultWidth: 240, defaultHeight: 32, usesBinding: true },
  tutorial: { title: 'Tip bubble', symbol: 'hand.tap.fill', blurb: 'A hint that pops up.', defaultWidth: 210, defaultHeight: 42, usesBinding: false },
  joystick: { title: 'Joystick', symbol: 'arrow.triangle.2.circlepath', blurb: 'Movable & resizable thumbstick for steering.', defaultWidth: 114, defaultHeight: 114, usesBinding: false },
  actionButton: { title: 'Action button', symbol: 'hand.tap.fill', blurb: 'Touch/click button for Jump, Hit, Use or Magic.', defaultWidth: 64, defaultHeight: 64, usesBinding: false },
};

export const WidgetAnchors: { id: WidgetAnchor; title: string }[] = [
  { id: 'topLeading', title: 'Top left' },
  { id: 'top', title: 'Top center' },
  { id: 'topTrailing', title: 'Top right' },
  { id: 'bottomLeading', title: 'Bottom left' },
  { id: 'bottom', title: 'Bottom center' },
  { id: 'bottomTrailing', title: 'Bottom right' },
  { id: 'center', title: 'Center' },
];

export function makeWidget(
  kind: WidgetKind,
  anchor: WidgetAnchor,
  binding = 'health',
  fillHex = Palette.accent,
  label = '',
  offsetX = 0,
  offsetY = 0,
  extra: Partial<HUDWidget> = {}
): HUDWidget {
  const meta = WidgetKindMeta[kind];
  return {
    id: uid(),
    kind,
    anchor,
    offsetX,
    offsetY,
    width: extra.width ?? meta.defaultWidth,
    height: extra.height ?? meta.defaultHeight,
    binding,
    fillHex,
    label,
    shape: kind === 'joystick' || kind === 'pauseButton' || kind === 'actionButton' ? 'circle' : 'rounded',
    opacity: 0.9,
    knobColorHex: kind === 'joystick' ? '#FFFFFF' : undefined,
    actionId: kind === 'actionButton' ? 'jump' : undefined,
    ...extra,
  };
}

export function defaultHUDProfile(): HUDProfile {
  return {
    id: uid(),
    name: 'Adventure',
    themeName: 'Adventure',
    widgets: [
      makeWidget('bar', 'topLeading', 'health', '#F2545B', 'Health', 0, 0),
      makeWidget('bar', 'topLeading', 'stamina', '#22B573', 'Stamina', 0, 34),
      makeWidget('bar', 'topLeading', 'magic', '#3AA0FF', 'Magic', 0, 68),
      makeWidget('bar', 'topLeading', 'energy', '#FACC15', 'Energy', 0, 102),
      makeWidget('counter', 'topTrailing', 'coins', '#F2C230', 'Coins', -52, 0),
      makeWidget('pauseButton', 'topTrailing', 'pause', '#F2545B', 'Pause', 0, 0),
      makeWidget('minimap', 'topTrailing', 'map', '#6C4CF1', 'Map', 0, 48),
      makeWidget('objectiveList', 'topLeading', 'objectives', '#6C4CF1', 'Objectives', 0, 138),
      makeWidget('joystick', 'bottomLeading', 'move', '#1E2434', 'Move', 8, -8, {
        width: 112,
        height: 112,
        knobColorHex: '#FFFFFF',
        opacity: 0.85,
      }),
      makeWidget('actionButton', 'bottomTrailing', 'action', '#20B46A', 'Jump', -8, -8, {
        width: 68,
        height: 68,
        actionId: 'jump',
        shape: 'circle',
      }),
      makeWidget('actionButton', 'bottomTrailing', 'action', '#F2545B', 'Hit', -86, -4, {
        width: 56,
        height: 56,
        actionId: 'attack',
        shape: 'circle',
      }),
      makeWidget('actionButton', 'bottomTrailing', 'action', '#F59E0B', 'Use', -18, -84, {
        width: 52,
        height: 52,
        actionId: 'interact',
        shape: 'rounded',
      }),
    ],
  };
}

export const MusicMoodOptions: { id: MusicMood; title: string; symbol: string }[] = [
  { id: 'none', title: 'No music', symbol: 'speaker.slash.fill' },
  { id: 'calm', title: 'Calm', symbol: 'leaf.fill' },
  { id: 'adventure', title: 'Adventure', symbol: 'map.fill' },
  { id: 'tense', title: 'Tense', symbol: 'exclamationmark.triangle.fill' },
  { id: 'battle', title: 'Battle', symbol: 'flame.fill' },
  { id: 'mystery', title: 'Mystery', symbol: 'moon.stars.fill' },
  { id: 'triumph', title: 'Triumph', symbol: 'crown.fill' },
];

export const SoundEffectOptions: { id: SoundEffect; title: string; symbol: string }[] = [
  { id: 'none', title: 'Silent', symbol: 'speaker.slash' },
  { id: 'coin', title: 'Coin chime', symbol: 'circle.fill' },
  { id: 'chime', title: 'Bell', symbol: 'bell.fill' },
  { id: 'hit', title: 'Thud', symbol: 'hammer.fill' },
  { id: 'creak', title: 'Door creak', symbol: 'lock.open.fill' },
  { id: 'whoosh', title: 'Whoosh', symbol: 'wind' },
  { id: 'jump', title: 'Hop', symbol: 'arrow.up' },
  { id: 'step', title: 'Footstep', symbol: 'figure.walk' },
  { id: 'fanfare', title: 'Fanfare', symbol: 'crown.fill' },
  { id: 'sparkle', title: 'Sparkle', symbol: 'sparkles' },
  { id: 'hurt', title: 'Ouch', symbol: 'heart.slash.fill' },
];

export const TemplateLibrary: GameTemplate[] = [
  {
    id: 'floatingIsland',
    name: 'Open World',
    symbol: 'sun.max.fill',
    colorHex: '#20B46A',
    blurb: '312m forested sky island with emerald lagoon, stone lifts, river crossing & cliff summit.',
    category: 'worlds',
    prototypeType: 'Open World Prototype',
    biomeLabel: 'Forest Island',
    highlights: [
      'River footbridge, mountain cave & eastern cove lagoon',
      'Moving stone lifts & elevated summit portal shrine',
      'Starter axe, fishing rod & gatherable ingredients',
    ],
  },
  {
    id: 'platformer',
    name: 'Platformer',
    symbol: 'figure.run',
    colorHex: '#22B573',
    blurb: 'Side-scrolling 2.5D cliff lanes, swinging bridges, checkpoints & treasure chests.',
    category: 'worlds',
    prototypeType: '2.5D Platformer',
    biomeLabel: 'Sunny Cliffs',
    highlights: [
      'Locked 2.5D side-scroll camera & parallax layers',
      'Swinging sky bridges across cliff chasms',
      'Patrolling crabs, checkpoint flag & cliff chest',
    ],
  },
  {
    id: 'driving',
    name: 'Driving',
    symbol: 'car.fill',
    colorHex: '#38BDF8',
    blurb: 'Blast through a banked forest rally circuit with selectable cars, physics presets, stunt ramps & driver types.',
    category: 'vehicles',
    prototypeType: 'Vehicle Prototype',
    biomeLabel: 'Forest Rally Loop',
    highlights: [
      '4 cars, 4 driving physics presets & 4 driver types',
      'Wide dirt rally loop with stunt ramps & drift bends',
      '6 checkpoint arches & live speedometer + boost HUD',
    ],
  },
  {
    id: 'roguelike',
    name: 'Roguelike',
    symbol: 'flame.fill',
    colorHex: '#E11D48',
    blurb: 'Procedural torchlit stone dungeon floors with escalating bosses, permadeath runs & post-room relic drafts.',
    category: 'worlds',
    prototypeType: 'Roguelike Dungeon',
    biomeLabel: 'Torchlit Crypt',
    highlights: [
      'Isometric diorama view in procedural stone chambers',
      'Escalating Floor Bosses every 3rd floor',
      'Permadeath runs with 3-choice Relic Drafts',
    ],
  },
];

export function defaultLevelAudio(mood: MusicMood = 'adventure'): LevelAudio {
  return {
    mood,
    coin: 'coin',
    hit: 'hit',
    door: 'creak',
    portal: 'whoosh',
    jump: 'jump',
    step: 'step',
  };
}

export function createEntity(
  kind: EntityKind,
  name: string,
  x: number,
  y: number,
  opts: Partial<LevelEntity> = {}
): LevelEntity {
  return {
    id: uid(),
    kind,
    name,
    position: { x, y },
    rotation: 0,
    scale: 1,
    isBoss: false,
    brain: 'Patroller',
    health: 3,
    speed: 3,
    damage: 1,
    loot: 'Coins',
    puzzleType: 'Pressure plate',
    dialogue: '',
    platformPreset: 'stoneLift',
    platformMotion: 'slide',
    platformSpeed: 1,
    platformWait: 1,
    platformRunning: true,
    conversation: [],
    notes: '',
    cards: [],
    ...(kind === 'fxEmitter' ? { fxEmitter: createDefaultFxEmitterConfig('fire') } : {}),
    ...opts,
  };
}


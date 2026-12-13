import type { CustomClipSlot, CustomMotionPreset } from '../motion';
import type { VertexPaintStroke } from './assets';
import type {
  CharacterBeakStyle,
  CharacterBellyPatchShape,
  CharacterEyePupilStyle,
  CharacterMaterialFinish,
  CharacterSurfaceCoatConfig,
} from './character';

// Quadruped / Multi-Legged Animal & Fantastical Monster Builder
// ============================================================================

export type MonsterHeadStyle = 'wolf' | 'dragon' | 'demon' | 'dino' | 'fluffy' | 'spider';
export type MonsterHornStyle =
  | 'none'
  | 'twinHorns'
  | 'ramCurl'
  | 'stagAntlers'
  | 'crownSpikes'
  | 'rhinoHorn'
  | 'unicorn'
  | 'devilSweep'
  | 'crystalCrown';
export type MonsterEarStyle =
  | 'none'
  | 'wolfPerk'
  | 'foxTall'
  | 'bearRound'
  | 'floppy'
  | 'batFin'
  | 'frill';
export type MonsterWingStyle =
  | 'none'
  | 'dragonBat'
  | 'feathered'
  | 'fairyInsect'
  | 'wyvern'
  | 'elementalEnergy';
export type MonsterTailStyle =
  | 'none'
  | 'bushy'
  | 'dragonSpiked'
  | 'club'
  | 'stinger'
  | 'shortStub'
  | 'whip'
  | 'bladeFin'
  | 'twinFork';
export type MonsterPawStyle = 'paw' | 'claw' | 'hoof' | 'talon' | 'arachnid' | 'stump';
export type MonsterSpikeStyle =
  | 'boneSpikes'
  | 'dorsalFins'
  | 'crystalSpines'
  | 'armoredPlates'
  | 'maneTufts';
export type MonsterRole = 'baddie' | 'npc' | 'buddy';
export type CreatureExpressionMood = 'closed' | 'open' | 'angry' | 'happy' | 'shy';

export type MonsterPartKey =
  | 'chest'
  | 'torso'
  | 'hips'
  | 'belly'
  | 'neck'
  | 'head'
  | 'headCrown'
  | 'headJaw'
  | 'muzzle'
  | 'beak'
  | 'nose'
  | 'mouth'
  | 'teeth'
  | 'eyes'
  | 'eyebrows'
  | 'browRidge'
  | 'ears'
  | 'horns'
  | 'frontLegs'
  | 'rearLegs'
  | 'midLegs'
  | 'wings'
  | 'tail'
  | 'spikes'
  | 'coat'
  | 'paint'
  | 'combat';

export type MonsterAttackType =
  | 'clawSlash'
  | 'groundPound'
  | 'tailSmash'
  | 'chargeGore'
  | 'sonicRoar'
  | 'fireBreath'
  | 'iceBreath'
  | 'waterJet'
  | 'electricShock'
  | 'poisonSpit'
  | 'shadowBeam'
  | 'solarBeam';

export type MonsterAbilityId =
  | 'none'
  | 'intimidate'
  | 'thickFat'
  | 'flameBody'
  | 'staticShell'
  | 'swiftStride'
  | 'galeWings'
  | 'berserk'
  | 'regenerator';

export type BaddieDetectionMode = 'spatial' | 'sight' | 'both';
export type BaddiePatrolPattern = 'pace' | 'wander' | 'orbit' | 'circuit' | 'guard';
export type BaddieFlightPattern = 'hover' | 'circle' | 'figure8' | 'swoop';
export type BaddieWindupClueStyle = 'auto' | 'headSway3' | 'footMarch' | 'wingFlare' | 'crouchPounce';
export type BaddieHeroEffectKind = 'none' | 'knockdown' | 'burn' | 'freeze' | 'shock' | 'poison' | 'soak' | 'stun';
export type HeroStatusEffectKind = 'burn' | 'freeze' | 'shock' | 'poison' | 'soak';

export interface BaddieAIConfig {
  detectionMode: BaddieDetectionMode;
  aggroRange: number;
  sightAngleDeg: number;
  territoryRadius: number;
  patrolPattern: BaddiePatrolPattern;
  flightPattern: BaddieFlightPattern;
  flightAltitude: number;
  hoverAttackHeight: number;
  landAfterAirAttack?: boolean; // when true, flying baddies perform 1 air attack, hover briefly, then land before attacking again
  windupClueStyle?: BaddieWindupClueStyle;
  canFly?: boolean;
  varietyFactor: number; // 0..1 randomness in attack choice, cadence & approach
  primaryAction: MonsterAttackType;
  secondaryAction: MonsterAttackType;
  actionPool?: MonsterAttackType[];
  bossRewardCoins?: number;
  bossRewardItems?: string[];
}

export interface MonsterSegmentProfile {
  startRadius: number;
  midRadius: number;
  endRadius: number;
  curvature: number;
  length: number;
  squashX: number;
  squashZ: number;
  offsetX: number;
  offsetY: number;
  offsetZ: number;
  blendScale: number;
  color: string;
}

export interface MonsterLegPairConfig {
  upper: MonsterSegmentProfile;
  lower: MonsterSegmentProfile;
  hipSpreadX: number;
  hipOffsetY: number;
  hipOffsetZ: number;
  stanceAngleDeg: number;
  kneeBendDeg: number;
  spiderSplay: number;
  pawStyle: MonsterPawStyle;
  pawScale: number;
  pawLength?: number;
  pawWidth?: number;
  pawHeight?: number;
  toeSpread?: number;
  clawColor: string;
}

export interface MonsterMuzzleConfig {
  enabled: boolean;
  length: number;
  width: number;
  height: number;
  taper: number;
  splitCleft: number;
  fangSize: number;
  nostrils: boolean;
  tiltDeg: number;
  offsetY: number;
  offsetZ: number;
  blendScale: number;
  color: string;
}

export type MonsterNoseStyle = 'none' | 'round' | 'oval' | 'triangle' | 'snoutPad' | 'nostrilsOnly';

export interface MonsterNoseConfig {
  enabled: boolean;
  style: MonsterNoseStyle;
  width: number;
  height: number;
  depth3D: number; // 0.06 (flat conformed) .. 1.3 (full 3D)
  shine: number;
  showNostrils: boolean;
  nostrilScale: number;
  posX: number;
  posY: number;
  posZ: number;
  embed: number;
  tiltDeg: number;
  color: string;
  nostrilColor: string;
}

export interface MonsterMouthConfig {
  mood: CreatureExpressionMood;
  mouthOpen: number;
  smileCurve: number;
  width: number;
  lipThickness: number;
  tongueVisible: boolean;
  tongueStickOut?: number;
  tongueColor: string;
  interiorColor: string;
  lipColor: string;
  blushColor: string;
  offsetY: number;
  offsetZ: number;
}

export type MonsterTeethStyle = 'none' | 'strips' | 'canine' | 'stripsAndCanine' | 'buck';

export interface MonsterTeethConfig {
  style: MonsterTeethStyle;
  sharpness: number; // 0 = dull rounded, 1 = sharp pointed
  size: number;
  spreadX: number;
  showTop: boolean;
  showBottom: boolean;
  topOffsetY: number;
  bottomOffsetY: number;
  offsetX: number;
  offsetY: number;
  offsetZ: number;
  color: string;
}

export interface MonsterEyebrowsConfig {
  enabled: boolean;
  mood: CreatureExpressionMood;
  width: number;
  thickness: number;
  arch: number;
  tiltDeg: number;
  spacing: number;
  height: number;
  color: string;
}

export interface MonsterBrowRidgeConfig {
  enabled: boolean;
  size: number;
  depth: number;
  posY: number;
  thickness: number;
  edgeThickness: number;
  width: number;
  span: number;
  backTaper: number;
  tipTaper: number;
  sharpness: number;
  tiltDeg: number;
  color: string;
}

export interface MonsterBeakConfig {
  enabled: boolean;
  style: CharacterBeakStyle;
  length: number;
  width: number;
  height: number;
  posY: number;
  pitchDeg: number;
  hook: number;
  open: number;
  color: string;
  lowerColor: string;
}

export interface MonsterEarsConfig {
  style: MonsterEarStyle;
  size: number;
  thickness?: number;
  softness?: number;
  baseScale?: number;
  tipScale?: number;
  lengthScale?: number;
  pointiness?: number;
  innerScale?: number;
  innerDepth?: number;
  offsetX?: number;
  tiltDeg: number;
  spreadDeg: number;
  offsetY: number;
  offsetZ: number;
  color: string;
  innerColor: string;
}

export interface MonsterEyesConfig {
  count: 1 | 2 | 3 | 4 | 6 | 8;
  pupilStyle: CharacterEyePupilStyle;
  size: number;
  aspectX: number;
  aspectY: number;
  flatness: number;
  spacing: number;
  height: number;
  depthOffset: number;
  eyelidRest: number;
  eyelidTiltDeg?: number;
  pupilSize?: number;
  pupilOffsetX?: number;
  pupilOffsetY?: number;
  scleraColor: string;
  irisColor: string;
  pupilColor: string;
  glowEmissive: number;
}

export interface MonsterHornsConfig {
  length: number;
  thickness: number;
  softness?: number;
  sweepDeg: number;
  spreadX: number;
  offsetY: number;
  offsetZ: number;
  color: string;
}

export interface MonsterWingsConfig {
  span: number;
  chordWidth: number;
  sweepBackDeg: number;
  liftDeg: number;
  foldDeg: number;
  offsetX: number;
  offsetY: number;
  offsetZ: number;
  ribCount: number;
  membraneOpacity?: number;
  wingColor: string;
  boneColor: string;
  tipColor: string;
}

export interface MonsterSpikesConfig {
  enabled: boolean;
  style: MonsterSpikeStyle;
  count: number;
  length: number;
  thickness: number;
  softness?: number;
  sinkDepth?: number;
  sweepDeg: number;
  startFrac: number;
  endFrac: number;
  color: string;
  tipColor: string;
}

export interface OrthogonalStroke {
  strokes?: { x: number; y: number }[][];
  points?: { x: number; y: number }[];
  softness: number; // 0..1
}

export interface MonsterSketchProfiles {
  enabled: boolean;
  part: 'body' | 'head' | 'frontLeg' | 'rearLeg' | 'arm' | 'wings';
  sideStroke: OrthogonalStroke;
  frontStroke: OrthogonalStroke;
  topStroke: OrthogonalStroke;
  mirrorLimbs: boolean;
}

export interface MonsterSculptSample {
  /** Base rest-pose position [x, y, z] in MonsterRoot local space */
  p: [number, number, number];
  /** Displacement delta [dx, dy, dz] */
  d: [number, number, number];
  /** Optional painted RGB color [r, g, b] in 0..1 */
  c?: [number, number, number];
}

export interface MonsterSculptSparseDelta {
  i: number;
  d: [number, number, number];
}

export interface MonsterSculptSparseColor {
  i: number;
  c: [number, number, number];
}

export interface MonsterSculptBoneOffset {
  boneName: string;
  delta: [number, number, number];
}

export interface MonsterSculptData {
  enabled: boolean;
  resolution: number;
  vertexCount: number;
  sparseDeltas: MonsterSculptSparseDelta[];
  sparseColors?: MonsterSculptSparseColor[];
  samples: MonsterSculptSample[];
  boneOffsets?: MonsterSculptBoneOffset[];
}

export type MonsterLobeAnchor =
  | 'chest'
  | 'torso'
  | 'hips'
  | 'neck'
  | 'head'
  | 'muzzle'
  | 'tail'
  | 'frontPaws'
  | 'rearPaws'
  | 'allPaws';

export interface MonsterAnatomicalLobe {
  id?: string;
  label?: string;
  /** Bone/body region this custom anatomical feature attaches to */
  anchor: MonsterLobeAnchor;
  /** SDF primitive blended seamlessly into the creature's clay body & fur coat */
  shape: 'ellipsoid' | 'capsule';
  /** Local offset [x, y, z] in meters relative to anchor center (+Y up, +Z forward, +X right) */
  offset: [number, number, number];
  /** For ellipsoid: [rx, ry, rz] radii in meters; for capsule: [startRadius, midRadius, endRadius] */
  radii: [number, number, number];
  /** For capsule: end-point offset [dx, dy, dz] relative to `offset` */
  endOffset?: [number, number, number];
  /** Curvature bend for capsule shapes (-0.6..0.6) */
  curvature?: number;
  /** Smooth SDF blend factor (0.15..0.95, default 0.52) */
  blendScale?: number;
  /** Optional hex color override (defaults to creature bodyColor) */
  color?: string;
  /** Mirror symmetrically across the X axis */
  mirrorX?: boolean;
  /** 'add' (default) builds clay volume; 'sub' carves indentations */
  op?: 'add' | 'sub';
}

export type MonsterGaitPattern =
  | 'auto'
  | 'pace'
  | 'trot'
  | 'lumber'
  | 'bound'
  | 'tripodScuttle'
  | 'waveRipple';

export interface MonsterGaitProfile {
  pattern: MonsterGaitPattern;
  strideLength: number;
  bodySwayRoll: number;
  hipBounce: number;
  neckBob: number;
  kneeLift: number;
  tailWag: number;
  speedScale: number;
}

export type CreatureSpecialVfxId =
  | 'fireBreath'
  | 'iceFrost'
  | 'waterSpout'
  | 'poisonSpray'
  | 'lightningArc'
  | 'sonicRings'
  | 'bubbleStream'
  | 'stinkFartCloud'
  | 'dustPuff'
  | 'smokePlume'
  | 'sporePoof'
  | 'happySparkles'
  | 'shockwaveRing'
  | 'radioactiveGlow'
  | 'frostShimmer'
  | 'emberHaze'
  | 'shadowMist'
  | 'goldenHalo'
  | 'staticAura'
  | 'fireTrail'
  | 'slimeDrip';

export type CreatureSpecialAnchor =
  | 'mouth'
  | 'head'
  | 'chest'
  | 'torso'
  | 'hips'
  | 'rear'
  | 'tailTip'
  | 'frontPaws'
  | 'allPaws'
  | 'wholeBody';

export type CreatureSpecialTrigger =
  | 'ambientIdle'
  | 'playerNear'
  | 'onAttack'
  | 'whenHappy'
  | 'onJumpStomp'
  | 'alwaysOnAura'
  | 'manualOnly';

export type CreatureSpecialImpact =
  | 'cosmetic'
  | 'knockback'
  | 'damage'
  | 'healBuff'
  | 'stinkSlow';

export type CreatureSpecialSfxId =
  | 'none'
  | 'roar'
  | 'fireWhoosh'
  | 'waterSplash'
  | 'tootPoot'
  | 'zap'
  | 'chime'
  | 'stompThud'
  | 'bubbles';

export interface CreatureSpecialDef {
  id: string;
  name: string;
  vfxId: CreatureSpecialVfxId;
  anchor: CreatureSpecialAnchor;
  offset: [number, number, number];
  rotationDeg: [number, number, number];
  scale: number;
  color: string;
  secondaryColor: string;
  intensity: number;
  spread: number;
  vfxStartFrac: number;
  vfxEndFrac: number;
  trigger: CreatureSpecialTrigger;
  triggerRadius: number;
  cooldownSec: number;
  impact: CreatureSpecialImpact;
  sfx: CreatureSpecialSfxId;
  motionClip?: CustomMotionPreset;
  enabled: boolean;
}

export interface MonsterBlueprint {
  id: string;
  name: string;
  presetId?: string;
  role: MonsterRole;
  /** Number of leg pairs: 2 = 4 legs, 3 = 6 legs, 4 = 8 legs */
  legPairs: 2 | 3 | 4;
  /** Number of heads: 1, 2, or 3 */
  headCount: 1 | 2 | 3;
  headStyle: MonsterHeadStyle;
  hornStyle: MonsterHornStyle;
  wingStyle: MonsterWingStyle;
  canFly: boolean;
  tailStyle: MonsterTailStyle;
  spineSpikes: boolean;
  bodyLength: number; // 0.75..1.65
  bodyWidth: number; // 0.75..1.55
  legHeight: number; // 0.65..1.55
  scale: number; // 0.65..2.2
  bodyColor: string;
  bellyColor: string;
  accentColor: string;
  eyeColor: string;
  wingColor: string;
  isBoss?: boolean;
  speed?: number;
  health?: number;
  dialogue?: string;

  /** Organic SDF Clay & Comprehensive Body Part Controls */
  materialFinish?: CharacterMaterialFinish;
  blendSmoothness?: number;
  chest?: MonsterSegmentProfile;
  torso?: MonsterSegmentProfile & { archY: number };
  hips?: MonsterSegmentProfile;
  belly?: MonsterSegmentProfile & {
    enabled: boolean;
    patchShape?: CharacterBellyPatchShape;
    topReach?: number;
    bottomReach?: number;
  };
  neck?: MonsterSegmentProfile & { segments: number; pitchDeg: number; spreadDeg: number };
  head?: MonsterSegmentProfile & {
    crownHeight: number;
    browFierce: number;
    jawWidth: number;
    jawDrop: number;
    craniumTiltDeg: number;
    cheekPuff?: number;
    cheekPosX?: number;
    cheekPosY?: number;
    cheekPosZ?: number;
  };
  headCrown?: MonsterSegmentProfile;
  headJaw?: MonsterSegmentProfile;
  muzzle?: MonsterMuzzleConfig;
  beak?: MonsterBeakConfig;
  nose?: MonsterNoseConfig;
  mouth?: MonsterMouthConfig;
  teeth?: MonsterTeethConfig;
  eyes?: MonsterEyesConfig;
  eyebrows?: MonsterEyebrowsConfig;
  browRidge?: MonsterBrowRidgeConfig;
  ears?: MonsterEarsConfig;
  horns?: MonsterHornsConfig;
  frontLegs?: MonsterLegPairConfig;
  rearLegs?: MonsterLegPairConfig;
  midLegs?: MonsterLegPairConfig;
  wings?: MonsterWingsConfig;
  tail?: MonsterSegmentProfile & {
    segments: number;
    curlUp: number;
    sCurve?: number;
    tipCurl?: number;
    pitchDeg?: number;
    tipScale: number;
    tipColor: string;
  };
  spikes?: MonsterSpikesConfig;
  surfaceCoat?: CharacterSurfaceCoatConfig;
  vertexPaintStrokes?: VertexPaintStroke[];

  /** 3D Orthogonal Sketch Extrusion Profiles (legacy) */
  sketchProfiles?: Record<string, MonsterSketchProfiles>;
  /** 3D Clay Sculpt & Texture Stamp Data */
  sculptData?: MonsterSculptData;
  /** Open-ended custom anatomical SDF lobes (humps, trunks, tusks, manes, padded feet, dorsal plates, etc.) */
  customAnatomicalLobes?: MonsterAnatomicalLobe[];

  /** Pokemon-style Special Attacks & Passive Abilities */
  primaryAttack?: MonsterAttackType;
  secondaryAttack?: MonsterAttackType;
  specialAbility?: MonsterAbilityId;
  attackPower?: number;
  attackRange?: number;
  attackCooldown?: number;
  /** Extensible AI behavior, territory, flight pattern & action library overrides */
  baddieAI?: BaddieAIConfig;
  /** Custom authored motion presets & slot overrides assigned directly to this monster/boss */
  customAnimations?: CustomMotionPreset[];
  defaultSlotPresets?: Partial<Record<CustomClipSlot, string>>;
  /** Procedural locomotion gait DNA (pace, trot, lumber, bound, tripodScuttle, waveRipple) */
  gaitProfile?: MonsterGaitProfile;
  /** Regional VFX + animation + trigger logic specials attached to this creature */
  creatureSpecials?: CreatureSpecialDef[];
}

export type HeroAffinityRating = -2 | -1 | 0 | 1 | 2;

export type HeroSkillId =
  | 'powerStrike'
  | 'swiftFootwork'
  | 'mountainClimber'
  | 'aquaLung'
  | 'ironResolve'
  | 'elementalWard'
  | 'giantSlayer'
  | 'acrobat'
  | 'applePicker'
  | 'frostBitten'
  | 'heatExhausted'
  | 'heavyArmorClumsy'
  | 'glassCannon';

export interface HeroStatsConfig {
  maxHealth: number; // 3..20
  baseAttack: number; // 1..8
  baseDefense: number; // 0..5
  moveSpeedMult: number; // 0.65..1.5
  jumpPowerMult: number; // 0.75..1.45
  staminaMax: number; // 60..160
  staminaRegenMult: number; // 0.6..1.8
  magicPower: number; // 1..8
  dodgeInvulnMult: number; // 0.7..1.5
}

export interface HeroTerrainAffinities {
  grassland: HeroAffinityRating;
  sandAndCoast: HeroAffinityRating;
  rockAndAlpine: HeroAffinityRating;
  mudAndSwamp: HeroAffinityRating;
  snowAndIce: HeroAffinityRating;
  waterAndSwim: HeroAffinityRating;
}

export interface HeroTemperatureProfile {
  preferredTemp: 'cold' | 'temperate' | 'warm';
  coldResistance: HeroAffinityRating;
  heatResistance: HeroAffinityRating;
}

export interface HeroEnemyMatchups {
  bosses: HeroAffinityRating;
  flying: HeroAffinityRating;
  beasts: HeroAffinityRating;
  elemental: HeroAffinityRating;
  heavyBrutes: HeroAffinityRating;
}

export interface HeroEnvironmentAffinities {
  openWilds: HeroAffinityRating;
  underground: HeroAffinityRating;
  stormAndRain: HeroAffinityRating;
  nightAndShadow: HeroAffinityRating;
  highAltitude: HeroAffinityRating;
}

export interface HeroProfileConfig {
  archetype?: string;
  bio?: string;
  stats: HeroStatsConfig;
  skills: HeroSkillId[];
  /** Default species skills the creator explicitly toggled off in Hero Inspector. */
  disabledDefaultSkills?: HeroSkillId[];
  terrain: HeroTerrainAffinities;
  temperature: HeroTemperatureProfile;
  enemies: HeroEnemyMatchups;
  environments: HeroEnvironmentAffinities;
}






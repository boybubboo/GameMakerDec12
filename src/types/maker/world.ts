import type {
  ContextualObjectMotionBinding,
  CreatureBodyId,
  CustomClipSlot,
  CustomMotionPreset,
  MotionSequencePreset,
  SavedPosePreset,
} from '../motion';
import type {
  CraftingRecipe,
  GameInventoryConfig,
  HeroEquipment,
  InventoryItemDef,
  InventoryStack,
  PropGripTransform,
} from '../inventory';
import type { PlayerBuildingConfig, PlayerBuiltPiece } from '../playerBuilding';
import type { CharacterWardrobe } from '../clothing';
import type { VisualStyleId, CameraMode, EnvironmentType, ObjectInteractionAttributeId, ObjectInteractionCalibration, BuiltinMechanismTemplate, ObjectMechanism, ExportedAssetBundle, ExportedVoiceBundle, SceneryTextureSlot, EntityMaterialVariant, SurfaceTextureSettings, ExportedTextureBundle, VertexPaintStroke, StageTab, MotionStudioSection, BiomeId, SkyPresetId, WeatherKind, MoonVisibilityMode, StarTintMode, VistaPresetId, VistaPropItem, LevelStyle, CompleteCondition, TemplateCategory, CritterAttitude, CritterWarmTrigger, MisfitAbilityId, PropPresetId, GameplayMode, RpgLevelConfig, BuildingBlockConfig, DoorConfig, WallColliderBox, RoguelikeTorchAnchor, DungeonPropStyle, DungeonTrapStyle, DungeonStyleConfig, DungeonRoomSpec, RoguelikeConfig, DrivingConfig, EntityKind, FxEmitterConfig, StylizedCanopyConfig, TreeMossConfig, AudioAssetKind } from './assets';
import type { BaddieAIConfig, MonsterBlueprint, HeroProfileConfig } from './creatureAndHero';

export interface BoardPoint {
  x: number; // 0..1 normalized
  y: number; // 0..1 normalized
}

export interface CardClause {
  id: string;
  key: string;
  detail: string;
  /** Optional audio library clip ID for playSound / playMusic / stopAudio clauses */
  audioClipId?: string;
  /** Playback mode override ('oneOff' vs 'loop') */
  audioMode?: 'oneOff' | 'loop';
  /** Maximum play duration in seconds (0 or undefined = natural length / until stopped) */
  audioDurationSec?: number;
  /** Fade-in duration in seconds */
  audioFadeInSec?: number;
  /** Fade-out duration in seconds */
  audioFadeOutSec?: number;
  /** Playback gain multiplier (0.1..1.5) */
  audioVolume?: number;
}

export interface BehaviorCard {
  id: string;
  when: CardClause;
  conditions: CardClause[];
  actions: CardClause[];
  isOnce: boolean;
  isEnabled: boolean;
}

export interface QuestStep {
  id: string;
  text: string;
  trigger: 'talkedTo' | 'foundKey' | 'openedTreasure' | 'beatBaddie' | 'touchedCheckpoint';
}

export interface Quest {
  title: string;
  steps: QuestStep[];
  rewardCoins: number;
  rewardKey: boolean;
}

export interface ConversationLine {
  id: string;
  isHero: boolean;
  words: string;
  replies: string[];
}

export type PlatformPreset =
  | 'stoneLift'
  | 'swingingBridge'
  | 'spinningDisc'
  | 'jungleVine'
  | 'bouncePad'
  | 'crumbleStone'
  | 'sawWheel';
export type PlatformMotionType = 'slide' | 'spin' | 'vertical' | 'pendulum';

export interface LevelEntity {
  id: string;
  kind: EntityKind;
  name: string;
  position: BoardPoint;
  rotation: number; // degrees
  scale: number;
  // Custom Tripo 3D / GLB model binding & interactive object mechanics
  customAssetId?: string;
  modelScaleAdjust?: number;
  modelOffsetY?: number;
  customAnimSpeed?: number;
  mechTemplate?: BuiltinMechanismTemplate;
  mechanisms?: ObjectMechanism[];
  interactionAttributes?: ObjectInteractionAttributeId[];
  interactionCalibrations?: Partial<Record<ObjectInteractionAttributeId, ObjectInteractionCalibration>>;
  // Particle & FX Emitter configuration
  fxEmitter?: FxEmitterConfig;
  // Stylized procedural / GLB treetop canopy tree configuration
  canopyTree?: StylizedCanopyConfig;
  // Hand-painted 3D vertex color & hue-shift strokes for non-tree objects/props
  vertexPaintStrokes?: VertexPaintStroke[];
  // Cast
  isBoss: boolean;
  brain: string;
  health: number;
  speed: number;
  damage: number;
  // Things / Puzzle / Pickupable Inventory Assignment
  loot: string;
  pickupable?: boolean;
  pickupItemId?: string;
  pickupQty?: number;
  spawnInCave?: boolean;
  puzzleType: string;
  dialogue: string;
  texture?: string;
  // Platforms
  platformPreset: PlatformPreset;
  platformMotion: PlatformMotionType;
  platformSpeed: number;
  platformWait: number;
  platformEnd?: BoardPoint;
  platformRunning: boolean;
  // Quests & Dialogue
  quest?: Quest;
  conversation: ConversationLine[];
  chatBubble?: ChatBubbleStyle;
  voiceConfig?: DialogueVoiceConfig;
  notes: string;
  cards: BehaviorCard[];
  // Prototype template specialization
  creatureType?: CreatureBodyId;
  propPreset?: PropPresetId;
  propStyle?: DungeonPropStyle;
  trapStyle?: DungeonTrapStyle;
  styleTint?: string;
  isBuddy?: boolean;
  buddyAreaLabel?: string;
  misfitAbility?: MisfitAbilityId;
  critterAttitude?: CritterAttitude;
  critterWarmOn?: CritterWarmTrigger;
  critterWarmFlag?: string;
  critterWarmLines?: string;
  puzzleRequires?: MisfitAbilityId;
  puzzleRewardText?: string;
  puzzleFlag?: string;
  checkpointOrder?: number;
  // Modular Dungeon & Masonry Building Kit
  elevationY?: number;
  buildingBlock?: BuildingBlockConfig;
  doorConfig?: DoorConfig;
  // Quadruped / Multi-Legged Animal & Fantastical Monster Blueprint
  monsterConfig?: MonsterBlueprint;
  // Extensible Baddie / Boss Combat AI, Territory, Flight & Action Library Config
  baddieAI?: BaddieAIConfig;
  // Per-entity custom motion overrides, saved variations, control bindings & fitted prop grips
  motionSlotOverrides?: Partial<Record<CustomClipSlot, string>>;
  motionCustomAnimations?: CustomMotionPreset[];
  motionBindings?: Partial<Record<CustomClipSlot, string>>;
  propGrips?: Partial<Record<CustomClipSlot, PropGripTransform & { itemId?: string }>>;
  // Autonomous life skills (Stroll along roads/trails + sit on rocks/logs/stumps & wave; Auto Head Focus on passersby)
  strollSkillEnabled?: boolean;
  autoHeadFocus?: boolean;
  // WebGPU r187 pipeline & zero-stutter material variant overrides
  meshletEnabled?: boolean;
  materialVariant?: EntityMaterialVariant;
  // Modular Platformer Add-On configuration
  platformerAddon?: PlatformerAddonConfig;
  /** Multi-slot organic wardrobe outfits & per-character auto-fit adjustments */
  wardrobe?: CharacterWardrobe;
}

export type PlatformerAddonCategory =
  | 'platforms'
  | 'traversal'
  | 'environment'
  | 'puzzles'
  | 'hazards'
  | 'nextgen'
  | 'flow';

export type PlatformerModuleId =
  | 'shuttlePlatform'
  | 'elevatorPlatform'
  | 'orbitPlatform'
  | 'splinePlatform'
  | 'crumblingPlatform'
  | 'oneWayPlatform'
  | 'seesawPlatform'
  | 'rhythmPlatform'
  | 'iceSurface'
  | 'stickySurface'
  | 'conveyorBelt'
  | 'speedBoostPad'
  | 'breakableBlock'
  | 'barrelCannon'
  | 'swingVine'
  | 'grappleAnchor'
  | 'bounceSpring'
  | 'wallSpring'
  | 'grindRail'
  | 'climbLadder'
  | 'monkeyBars'
  | 'boostRing'
  | 'windTunnel'
  | 'waterZone'
  | 'lowGravityZone'
  | 'gravityFlipPad'
  | 'warpPortal'
  | 'shadowZone'
  | 'lanternPickup'
  | 'triggerSwitch'
  | 'shootTarget'
  | 'lockedDoor'
  | 'followerKey'
  | 'pushCrate'
  | 'starGateway'
  | 'retractSpikes'
  | 'spikePendulum'
  | 'firebar'
  | 'thwompBlock'
  | 'enemyPatroller'
  | 'enemyFlyer'
  | 'enemyCharger'
  | 'enemyTurret'
  | 'enemySpiked'
  | 'dashCrystal'
  | 'bashLantern'
  | 'ghostEchoPad'
  | 'slingshotWeb'
  | 'sizeShiftGate'
  | 'checkpointFlag'
  | 'coinTrail'
  | 'starCoin'
  | 'secretWall'
  | 'finishGoal';

export interface PlatformerAddonConfig {
  moduleId: PlatformerModuleId;
  category: PlatformerAddonCategory;
  width?: number;
  height?: number;
  depth?: number;
  speed?: number;
  pauseSec?: number;
  distance?: number;
  triggerOnStep?: boolean;
  motionPattern?: 'shuttle' | 'elevator' | 'circular' | 'figure8' | 'spline';
  waypoints?: [number, number, number][];
  crumbleDelay?: number;
  respawnSec?: number;
  tiltStiffness?: number;
  beatDivision?: 1 | 2 | 4;
  phaseOffset?: number;
  toggleOnJump?: boolean;
  friction?: number;
  conveyorSpeed?: number;
  breakBy?: 'any' | 'groundPound' | 'dash' | 'headBonk' | 'giant';
  cannonAngleDeg?: number;
  cannonPower?: number;
  cannonAutoRotate?: boolean;
  cannonRotateSpeed?: number;
  ropeLength?: number;
  bounceForce?: number;
  bounceAngleDeg?: number;
  superBounceBonus?: number;
  railType?: 'rail' | 'zipline';
  climbType?: 'ladder' | 'grate' | 'monkeyBars';
  windDirX?: number;
  windDirY?: number;
  windForce?: number;
  gravityMode?: 'lowG' | 'zeroG' | 'flipCeiling';
  gravityScale?: number;
  oxygenEnabled?: boolean;
  oxygenMaxSec?: number;
  channelId?: string;
  colorTag?: string;
  switchType?: 'plate' | 'lever' | 'target';
  timerSec?: number;
  requiredTokens?: number;
  tokenType?: 'coins' | 'stars' | 'keys';
  firebarCount?: number;
  patrolRange?: number;
  sizeMode?: 'shrink' | 'grow' | 'toggle';
  starIndex?: 1 | 2 | 3;
  goalType?: 'flagpole' | 'tape' | 'secretExit';
  requiresLantern?: boolean;
}

export interface PlatformerMovementConfig {
  coyoteMs: number;
  jumpBufferMs: number;
  variableJumpCut: number;
  doubleJump: boolean;
  wallSlideJump: boolean;
  airDash: boolean;
  dashMode: 'horizontal' | 'omni';
  groundPound: boolean;
  ledgeMantle: boolean;
  glideHover: boolean;
  bpm: number;
  rhythmPulseEnabled: boolean;
  risingTideEnabled: boolean;
  risingTideType: 'lava' | 'toxic' | 'water';
  risingTideSpeed: number;
  risingTideMinY: number;
  risingTideMaxY: number;
}

export interface LevelObjective {
  id: string;
  text: string;
  isOptional: boolean;
}

export type CameraCutawayTransition = 'whipPan' | 'glide' | 'snapCut';

export interface StoryCameraShot {
  id: string;
  name: string;
  targetMode: 'entity' | 'point';
  targetEntityId?: string;
  point?: BoardPoint;
  yaw: number; // degrees (-180..180)
  pitch: number; // degrees (5..70)
  distance: number; // meters (3..28)
  heightOffset: number; // meters (0..6)
  fov?: number; // 32..68
}

export type SkitBeatSpeakerKind = 'entity' | 'hero' | 'narrator';

export type SkitBeatEmote =
  | 'none'
  | 'wave'
  | 'dance'
  | 'cheer'
  | 'laugh'
  | 'shock'
  | 'angry'
  | 'shy';

export interface SkitBeat {
  id: string;
  speakerKind: SkitBeatSpeakerKind;
  speakerEntityId?: string;
  speakerNameOverride?: string;
  text: string;
  voiceConfig?: DialogueVoiceConfig;
  cameraShotId?: string; // undefined = auto-frame speaker
  transition?: CameraCutawayTransition;
  emote?: SkitBeatEmote;
  lookAtKind?: 'camera' | 'hero' | 'entity';
  lookAtEntityId?: string;
  moveToPoint?: BoardPoint;
  durationSec: number;
  waitForVoice: boolean;
}

export type StorySkitTriggerKind =
  | 'manual'
  | 'levelStart'
  | 'nearEntity'
  | 'talkToEntity'
  | 'flagSet'
  | 'buddyCount';

export interface StorySkit {
  id: string;
  name: string;
  caption?: string;
  triggerKind: StorySkitTriggerKind;
  triggerEntityId?: string;
  triggerRadius?: number;
  triggerFlag?: string;
  triggerBuddyCount?: number;
  playOnce: boolean;
  pauseHeroMovement: boolean;
  showLetterbox: boolean;
  returnTransition: CameraCutawayTransition;
  setFlagOnComplete?: string;
  beats: SkitBeat[];
}

export type WorldDomainId =
  | 'select'
  | 'mountains'
  | 'water'
  | 'caves'
  | 'grass'
  | 'dirtRoads'
  | 'flora'
  | 'particleFx'
  | 'buildings'
  | 'platformerKit'
  | 'atmosphere';

export type WorldViewMode = '3d' | '2d';

export type WorldEditorScope = 'worldMap' | string;

export interface WorldLandRegion {
  id: string;
  /** Numeric grid code stored in WorldMapData.regionGrid (1..255) */
  code: number;
  name: string;
  colorHex: string;
  /** Linked GameLevel ID inside GameProject.levels */
  levelId: string;
  /** World-space [originX, originZ] center of this Land's local map inside the 4x World Map */
  origin?: [number, number];
  /** Custom or full-world half-extent in meters (e.g. 640m for entire world map) */
  worldRadius?: number;
}

export interface WorldMapData {
  gridSize: number;
  /** Half-extent world radius in meters (640m = 1280m x 1280m, 4x rounded-up Land radius) */
  worldRadius?: number;
  /** 0 = ocean, 1 = painted landmass (unassigned yellow terrain or assigned land) */
  landMask: number[];
  /** 0 = unassigned yellow terrain, >0 = WorldLandRegion.code */
  regionGrid: number[];
  regions: WorldLandRegion[];
  revision: number;
}

export type TerrainBrush =
  | 'terrain'
  | 'raiseGround'
  | 'lowerGround'
  | 'smoothGround'
  | 'flattenGround'
  | 'plateauCliff'
  | 'carveRiver'
  | 'carveCave'
  | 'cavePaintMoss'
  | 'cavePaintPuddles'
  | 'cavePaintGrass'
  | 'cavePaintStalactites'
  | 'cavePaintCrystals'
  | 'cavePlaceDrips'
  | 'cavePlaceBats'
  | 'cavePlaceTorch'
  | 'paintGrass'
  | 'paintGrassErase'
  | 'paintMoss'
  | 'paintCobble'
  | 'paintDirt'
  | 'paintRoad'
  | 'eraseRoad'
  | 'paintWaterLake'
  | 'eraseWater'
  | 'paintSand'
  | 'paintRock'
  | 'paintSnow'
  | 'paintLeaves'
  | 'paintClumpyDirt'
  | 'paintTallGrass'
  | 'weatherMoss'
  | 'weatherCracks'
  | 'weatherErode'
  | 'weatherScorch'
  | 'weatherMud'
  | 'weatherFrost'
  | 'weatherClear'
  | 'proceduralRidge'
  | 'proceduralMesa'
  | 'proceduralCrag'
  | 'sculptCracks'
  | 'hydraulicErosion'
  | 'selectTexture'
  | 'eraseTexture'
  | 'selectGrass'
  | 'selectWater'
  | 'scatterTree'
  | 'scatterRock'
  | 'scatterFlower'
  | 'scatterPlant'
  | 'scatterCustom'
  | 'paintVines'
  | 'paintRoots'
  | 'eraseVines';

export type TerrainBrushFalloff = 'smooth' | 'dome' | 'peak' | 'plateau';

export type TerrainTextureSlotId =
  | 'grass'
  | 'dirt'
  | 'soil'
  | 'sand'
  | 'rocks'
  | 'snow'
  | 'cracks'
  | 'pebbles'
  | 'moss'
  | 'leaves';

export type TerrainBrushEdgeStyle =
  | 'auto'
  | 'bladed'
  | 'craggy'
  | 'clumpy'
  | 'feathered'
  | 'sharp';

export interface TerrainTexturePaletteSettings {
  /** Which texture cards have their upper-right tick box checked for Magic Select Texture & altitude control */
  tickedTextures: Partial<Record<TerrainTextureSlotId, boolean>>;
  /** Outer brush edge organic shape (Auto matches active texture: bladed grass, craggy rock, clumpy moss/soil) */
  brushEdgeStyle: TerrainBrushEdgeStyle;
  /** 0..1 intensity of organic edge noise along the outer ring of the paint brush */
  brushEdgeNoise: number;
  /** 0..1 width/spread of the outer edge transition */
  brushEdgeSpread: number;
  /** Live elevation offset (in meters) applied ONLY to orange-highlighted selected texture cells */
  selectedElevationOffset: number;
  /** Independent elevation offset (in meters) raising or lowering ONLY the top edge of highlighted texture cells */
  selectedTopElevationOffset: number;
  /** Independent elevation offset (in meters) raising or lowering ONLY the bottom edge of highlighted texture cells */
  selectedBottomElevationOffset: number;
  /** 0..1 outer boundary blend (0 = high contrast / crisp step, 1 = wide blurred feather into neighbors) */
  selectedEdgeBlend: number;
  /** 0..1 environment & neighbor awareness (protects competing textures, steep slopes & water edges) */
  selectedEnvironmentGuard: number;

  snow: {
    finish: number; // 0 (powder) .. 0.5 (melted specular) .. 1 (icy crust)
    sparkle: number; // 0..1
    relief: number; // 0..1
  };
  moss: {
    style: number; // 0 (velvet clumps) .. 0.5 (stained lichen) .. 1 (fuzzy carpet)
    hueShift: number; // -0.5..0.5 (golden-olive to deep emerald-teal)
    clumpSpread: number; // 0..1
    fuzziness: number; // 0..1
  };
  rocks: {
    style: number; // 0 (craggy alpine) .. 0.35 (smooth river) .. 0.7 (stratified) .. 1 (cartoon pattern)
    reflectivity: number; // 0 (matte) .. 1 (wet/reflective)
    relief: number; // 0..1
  };
  cracks: {
    pattern: number; // 0 (hairline) .. 0.5 (deep chipped) .. 1 (spreading web)
    depthDarkness: number; // 0..1
    chipWidth: number; // 0..1
  };
  pebbles: {
    smoothness: number; // 0 (crushed gravel) .. 1 (smooth river stones)
    sizeUniformity: number; // 0 (random mixed) .. 1 (uniform size)
    density: number; // 0.1..1.5
    bump: number; // 0..1
  };
  sand: {
    warmthHue: number; // 0 (pale shell) .. 0.5 (golden beach) .. 1 (warm desert ochre)
    grainRipple: number; // 0..1
    wetSheen: number; // 0..1
  };
  soil: {
    earthTone: number; // 0 (dark fertile loam) .. 0.5 (rich garden brown) .. 1 (red clay earth)
    clumpFurrow: number; // 0..1
    gritRelief: number; // 0..1
  };
  dirt: {
    warmthTone: number; // 0..1
    trailGrit: number; // 0..1
    bumpRelief: number; // 0..1
  };
  grass: {
    hueVariation: number; // 0..1 (emerald to sunlit meadow gold-green)
    bladeDetail: number; // 0..1 (up-close non-tiling blade & tuft grain)
    patchDapple: number; // 0..1
  };
  leaves: {
    autumnHueMix: number; // 0 (golden birch) .. 0.5 (amber oak) .. 1 (crisp russet)
    crunchRelief: number; // 0..1
  };
}

export type RockSizeClass = 'largeBoulder' | 'boulder' | 'rock' | 'pebble';
export type RockPatternKind = 'solid' | 'speckled' | 'stratified' | 'marbled' | 'mossyCracks';
export type RockShapeKind = 'mixed' | 'crag' | 'cobble' | 'slab' | 'blocky';

export interface RockTierScaleRange {
  minSize: number;
  maxSize: number;
}

export interface RockScatterStyleConfig {
  enabledTiers: Record<RockSizeClass, boolean>;
  tierScales: Record<RockSizeClass, RockTierScaleRange>;
  colorMode: 'single' | 'gradient';
  primaryColor: string;
  secondaryColor: string;
  colorVariation: number; // 0..1
  pattern: RockPatternKind;
  patternNoise: number; // 0..1
  shape: RockShapeKind;
  shapeVariation: number; // 0..1
}

export type TreeScatterSpecies = 'pine' | 'oak' | 'birch';

export interface TreeScatterBrushConfig {
  enabledSpecies: Record<TreeScatterSpecies, boolean>;
  /** 0 = Sparse (wide airy groves), 1 = Dense (lush packed forest) */
  density: number;
  /** 0 = Similar (uniform height, width & style), 1 = Random (wild variety) */
  randomness: number;
  /** 0 = Straight (upright trunks), 1 = Gnarled (organic curves, S-curves & twists) */
  gnarl: number;
}

export type SurfaceVineKind = 'leafyVine' | 'hangingIvy' | 'gnarledRoot' | 'mossyRoot';

export interface SurfaceVineStroke {
  id: string;
  kind: SurfaceVineKind;
  /** World-space 3D surface sample points [x, y, z] */
  points: Array<[number, number, number]>;
  /** World-space surface normals [nx, ny, nz] at each sample point */
  normals: Array<[number, number, number]>;
  /** Base stem/root radius in meters */
  radius: number;
  /** 0..1.5 foliage density multiplier */
  leafDensity: number;
  /** 0..3.5 meters maximum downward drape for cascading hanging vines */
  hangLength: number;
  /** Deterministic RNG seed for branching rootlets, leaf curl & berries */
  seed: number;
}

export interface SurfaceVineBrushConfig {
  vineStyle: 'leafyVine' | 'hangingIvy';
  rootStyle: 'gnarledRoot' | 'mossyRoot';
  thickness: number;
  leafDensity: number;
  hangLength: number;
}

export interface FloraScatterSettings {
  rocks: RockScatterStyleConfig;
  trees: TreeScatterBrushConfig;
  flowerSlots: [string, string, string, string];
  flowerEnabledSlots?: [boolean, boolean, boolean, boolean];
  flowerPaintAll: boolean;
  activeFlowerSlot: number;
  plantSlots: [string, string, string, string];
  plantEnabledSlots?: [boolean, boolean, boolean, boolean];
  plantPaintAll: boolean;
  activePlantSlot: number;
  surfaceVineBrush?: SurfaceVineBrushConfig;
}

export interface TerrainBrushOptions {
  strength?: number; // 0.1..1.5 (default 0.65)
  falloff?: TerrainBrushFalloff;
  flattenHeight?: number | null;
  rockConfig?: RockScatterStyleConfig;
  treeConfig?: TreeScatterBrushConfig;
  botanicalVariantKey?: string;
  botanicalVariantKeys?: string[];
  worldRadius?: number;
  /** Unit travel direction of an active drag stroke for directional road ruts */
  strokeDirX?: number;
  strokeDirZ?: number;
  /** Snapshot of terrain heights taken when a stroke started so locked-depth road carving stays uniform */
  roadBaselineHeights?: number[];
  /** Active painted road stroke ID so drag samples append to one continuous live-editable polyline */
  roadStrokeId?: string;
  /** Active painted water stroke ID so drag samples append to one continuous live-editable river/lake */
  waterStrokeId?: string;
  /** Active Grass Preset stamped into grassPresetGrid when brushing with paintGrass */
  grassPresetId?: GrassPresetId;
  /** Dedicated custom grass style zone code (8..63) stamped into grassPresetGrid when brushing with paintGrass */
  grassZoneCode?: number;
  /** Per-stroke undertexture coverage (0..1) stamped into grassUnderlayerGrid when brushing with paintGrass */
  grassUnderlayerCoverage?: number;
}

export interface ScatterItem {
  id: string;
  kind:
    | 'tree'
    | 'pine'
    | 'oak'
    | 'birch'
    | 'deadTree'
    | 'rock'
    | 'flower'
    | 'plant'
    | 'bush'
    | 'berryBush'
    | 'fern'
    | 'broadleaf'
    | 'mushroom'
    | 'reed'
    | 'cattail'
    | 'lilypad'
    | 'tallGrass'
    | 'custom';
  customAssetId?: string;
  /** References a built-in premade flower/plant preset ID (e.g. 'flower:meadowBlossom', 'plant:bananaClump') */
  botanicalPresetId?: string;
  /** Gameplay tier & sculpted visual overrides for scattered rocks */
  rockClass?: RockSizeClass;
  rockPrimaryColor?: string;
  rockSecondaryColor?: string;
  rockColorHex?: string;
  rockPattern?: RockPatternKind;
  rockPatternNoise?: number;
  rockShape?: Exclude<RockShapeKind, 'mixed'>;
  rockShapeVariation?: number;
  /** Per-tree organic gnarl/curve intensity (0 = straight, 1 = curved/S-curved/twisted) */
  treeGnarl?: number;
  /** Per-tree variation level captured at paint time (0 = similar, 1 = random) */
  treeRandomness?: number;
  /** Per-tree painted moss override applied via In-Game Tree Moss Painter or Inspector */
  mossOverride?: TreeMossConfig;
  /** True when automatically spawned along a painted road shoulder (updated live when roadside settings change) */
  roadGenerated?: boolean;
  /** RoadsideScenerySlot ID that spawned this item */
  roadSlotId?: string;
  x: number;
  z: number;
  size: number;
  rotation: number;
}

export type MountainNoiseType = 'fbm' | 'ridged' | 'billow' | 'terraced';

export interface MountainProfileConfig {
  rockStartHeight: number; // e.g. 5.5
  snowStartHeight: number; // e.g. 10.5
  bandTransition: number; // 0.05..1.0 sharpness vs gradual
  roughness: number; // 0.1..1.0
  noiseType: MountainNoiseType;
  noiseScale: number; // 0.3..3.0
  randomness: number; // 0..1
  autoSlopeWeathering: number; // 0..1
}

export type ProceduralNoiseKind =
  | 'simplexFbm'
  | 'ridgedMultifractal'
  | 'domainWarped'
  | 'terracedMesa'
  | 'billowCrags';

export type ProceduralTerrainPresetId =
  | 'custom'
  | 'nottinghamHighlands'
  | 'alpineCrags'
  | 'riverGorge'
  | 'terracedCanyon'
  | 'volcanicCaldera';

export interface ProceduralNoiseLayerConfig {
  id: string;
  name: string;
  enabled: boolean;
  kind: ProceduralNoiseKind;
  frequency: number; // cycles per 100m, e.g. 0.4..4.5
  amplitude: number; // vertical meters contribution, e.g. 1.0..18.0
  octaves: number; // 1..6
  lacunarity: number; // 1.6..2.6
  gain: number; // 0.3..0.75
  warpStrength: number; // 0..2.0
  terraceSteps: number; // 2..12
  weight: number; // 0..2.0 blend weight
}

export interface ProceduralTerrainConfig {
  presetId: ProceduralTerrainPresetId;
  seed: number;
  cliffSlopeThreshold: number; // 0.2..0.85 slope threshold for triplanar strata rock
  autoSlopeBlend: number; // 0..1 strength of GPU slope & curvature biome splatting
  triplanarStrength: number; // 0..1.5 cliff strata sharpness
  microNormalStrength: number; // 0..1.5 GPU derivative micro-relief
  curvatureMoss: number; // 0..1.2 damp hollow moss/crevice darkening
  erosionStrength: number; // 0..1.0 thermal & hydraulic gully erosion pass
  preserveSettlements: boolean; // keep buildings, bridges, roads & caves clear
  islandFalloff: number; // 0..1 radial coast tapering
  noiseLayers: ProceduralNoiseLayerConfig[];
}

export type WaterBodyKind = 'lake' | 'river' | 'stream' | 'pond';

export interface WaterBodyConfig {
  id: string;
  name: string;
  kind: WaterBodyKind;
  center: [number, number];
  points?: [number, number][];
  radiusX: number;
  radiusZ: number;
  width: number;
  waterLevelOffset: number; // -1..1 relative to IslandTerrain.waterLevel
  waterColor: string;
  deepMurkColor: string;
  opacity: number; // 0.2..1.0
  /** Underwater optical clarity / transparency so riverbed pebbles, greenery & fish show through (0..1) */
  clarity?: number;
  /** Suspended silt / murky depth haze (0..1) */
  murkiness?: number;
  depth: number; // 0.3..5.0m
  foamAmount: number; // 0..1.5
  waveSpeed: number; // 0..2.5
  windRipple: number; // 0..2.0
  flowSpeed: number; // 0..3.0
  flowAngleDeg: number; // 0..360
  bankSlope: number; // 0.15 steep .. 1.0 gradual
  bankSmoothness: number; // 0..1
  shoreNoise: number; // 0..1
  /** Optional explicit swamp mist toggle for murky mires & bogs */
  swampMist?: boolean;
  /** True when this water body is currently highlighted in orange for scoped slider edits */
  highlighted?: boolean;
  /** Optional per-water-body ecosystem prop configuration */
  ecosystemProps?: WaterEcosystemPropSlot[];
}

export type WaterEcosystemPresetId =
  | 'scratch'
  | 'swamp'
  | 'creek'
  | 'stream'
  | 'river'
  | 'pond'
  | 'lake'
  | 'oceanReef';

export type WaterSoilType =
  | 'grass'
  | 'moss'
  | 'dirt'
  | 'mud'
  | 'sand'
  | 'pebbles'
  | 'rock';

export type WaterSurfaceStyle =
  | 'glassy'
  | 'rippling'
  | 'flowing'
  | 'rapids'
  | 'murkySwamp'
  | 'oceanSwell';

export type WaterEcosystemPropKind =
  | 'lilypads'
  | 'duckweed'
  | 'dragonflies'
  | 'reeds'
  | 'cattails'
  | 'largeRocks'
  | 'bankWeeds'
  | 'wildflowers'
  | 'ferns'
  | 'mossyLogs'
  | 'pebbles'
  | 'underwaterWeeds'
  | 'fish'
  | 'coral'
  | 'seaweed'
  | 'shells';

export interface WaterEcosystemPropSlot {
  id: string;
  enabled: boolean;
  kind: WaterEcosystemPropKind;
  /** 0.05 (sparse) .. 1.5 (dense) */
  density: number;
}

export interface PaintedWaterStroke {
  id: string;
  /** 'channel' = winding river/creek/stream polyline; 'basin' = lake/pond/swamp basin */
  mode: 'channel' | 'basin';
  points: [number, number][];
  widthScale?: number;
  /** True when this water stroke is highlighted in orange for per-area live slider edits */
  highlighted?: boolean;
  /** Independent snapshot of WaterMakerConfig for this painted water body so edits only affect highlighted water */
  config?: Partial<WaterMakerConfig>;
}

export interface WaterMakerConfig {
  presetId: WaterEcosystemPresetId;
  /** Default half-width (in meters) for painted channels & basins (live editable!) */
  defaultWidth: number;
  /** Channel/basin water depth in meters (0.3..4.8) */
  depth: number;
  /** Lock water carving depth uniformly relative to water level */
  lockDepth: boolean;
  /** Water surface elevation offset relative to IslandTerrain.waterLevel (-0.6..0.6) */
  waterLevelOffset: number;
  /** 0.1 (sharp undercut drop) .. 1.0 (gentle sloping beach shore) */
  bankSlope: number;
  /** 0 (direct plunge) .. 1 (broad shallow wading shelf for reeds, lilypads & pebbles) */
  bankBench: number;
  /** 0 (smooth floor) .. 1 (organic uneven rocky channel bed) */
  bedRoughness: number;
  /** 0 (smooth shoreline) .. 1 (organic jagged natural coves & meanders) */
  edgeRoughness: number;
  /** Soil / texture layer along the upper rim of the bank */
  topRimSoil: WaterSoilType;
  /** Soil / texture layer down the sloping bank walls */
  bankSoil: WaterSoilType;
  /** Soil / texture layer on the submerged water bed floor */
  bedSoil: WaterSoilType;
  /** Elevation above waterline (0.05..1.35m) where Top Rim soil begins */
  topRimAltitude: number;
  /** Elevation relative to waterline (-0.95..0.35m) where Bank soil transitions into Bed soil */
  bankTransitionAltitude: number;
  /** 0.15 (soft gradual blend) .. 1.5 (crisp contrasting soil tiers & grass lip) */
  layerContrast: number;
  /** Enable 3D overhanging grass lip at the top of water banks */
  grassOverhangEnabled: boolean;
  /** Tint color for bank soil/shore earth */
  bankTintColor: string;
  /** Tint color for riverbed pebbles & stones */
  bedTintColor: string;
  /** Water surface motion & character preset */
  surfaceStyle: WaterSurfaceStyle;
  /** Shallow / hero water tint */
  waterColor: string;
  /** Deep / murk water tint */
  deepColor: string;
  /** Underwater optical clarity (0..1) */
  clarity: number;
  /** Suspended silt & murkiness (0..1) */
  murkiness: number;
  /** Surface reflection & opacity (0.2..1.0) */
  opacity: number;
  /** Shoreline & whitewater foam intensity (0..1.5) */
  foamAmount: number;
  /** Wave oscillation speed (0..2.5) */
  waveSpeed: number;
  /** Wind ripple micro-chop (0..2.0) */
  windRipple: number;
  /** Directional current flow speed (0..3.0) */
  flowSpeed: number;
  /** Drifting low-lying swamp mist over murky water */
  swampMist: boolean;
  /** Tickable ecosystem props & wildlife with per-item density */
  ecosystemProps: WaterEcosystemPropSlot[];
  /** Also populate coastal ocean shallows with ticked ocean life (coral, seaweed, shells, reef fish) */
  includeOceanLife: boolean;
}

export type CaveSurfacePresetId =
  | 'mossyDrip'
  | 'crystalSanctum'
  | 'floodedPuddle'
  | 'stalactiteVault'
  | 'lushGrotto'
  | 'custom';

export interface CaveTunnelNode {
  id: string;
  parentNodeId?: string;
  x: number;
  z: number;
  floorY?: number;
  radius: number; // 2.2..12m chamber/tunnel radius
  height: number; // 2.8..7.5m vault height
  moss?: number; // 0..1.5
  puddle?: number; // 0..1.5
  grass?: number; // 0..1.5
  stalactites?: number; // 0..1.5
  stalagmites?: number; // 0..1.5
  crystals?: number; // 0..1.5
  hasDrips?: boolean;
  hasBats?: boolean;
  batCount?: number;
  hasTorch?: boolean;
}

export interface CaveStrokeSamplePoint {
  x: number;
  z: number;
  floorY: number;
  radius: number;
}

export interface CaveGrotto {
  id: string;
  name?: string;
  x: number;
  z: number;
  rotation: number;
  scale: number;
  entranceWidth?: number; // 0.5..2.4
  entranceHeight?: number; // 0.5..2.4
  archSharpness?: number; // 0.1..1.0
  cavityDepth?: number; // 0.5..2.5
  cavityWidth?: number; // 0.5..2.5
  surfacePreset?: CaveSurfacePresetId;
  mossDensity?: number; // 0..1.5
  puddleDensity?: number; // 0..1.5
  grassDensity?: number; // 0..1.5
  stalactiteDensity?: number; // 0..1.5
  stalagmiteDensity?: number; // 0..1.5
  crystalDensity?: number; // 0..1.5
  crystalColor?: string;
  hasSpring?: boolean;
  springFlow?: number; // 0.1..2.0
  hasCeilingDrips?: boolean;
  dripRate?: number; // 0.2..2.0
  hasHangingBats?: boolean;
  batCount?: number; // 1..24
  batScareRadius?: number; // 2..16m
  torchCount?: number; // 0..16
  floorElevation?: number; // Vertical cave floor height (Y) relative to sea level / mountain base
  tunnelNodes?: CaveTunnelNode[];
}

export type DirtNoiseKind = 'fineLoam' | 'crackedEarth' | 'rockyGritty' | 'patchy';
export type RoadSurfaceTextureStyle = 'smooth' | 'grooved' | 'bumpy' | 'puddles' | 'rocky';
export type RoadObjectPlacement = 'random' | 'middle';
export type RoadsideSceneryKind =
  | 'weeds'
  | 'grass'
  | 'flowers'
  | 'rocks'
  | 'ferns'
  | 'bushes'
  | 'berryBush'
  | 'reeds'
  | 'mushrooms'
  | 'broadleaf'
  | 'custom';

export interface RoadsideScenerySlot {
  id: string;
  enabled: boolean;
  kind: RoadsideSceneryKind;
  /** 0.05 (sparse) .. 1.5 (dense) */
  density: number;
  customAssetId?: string;
}

export type RoadBorderScatterKind = 'none' | 'wildflowers' | 'grass' | 'boulders' | 'mixed' | 'custom';

export interface RoadSpline {
  id: string;
  name: string;
  points: [number, number][];
  width: number; // 1.2..6.5
  recessDepth: number; // 0..1.0
  bankSlopeAngle: number; // 0.1..1.0
  edgeTransition: number; // 0.1..1.0
  borderScatter: RoadBorderScatterKind;
  borderDensity: number; // 0..1.5
  borderRandomness: number; // 0..1.0
  borderCustomAssetId?: string;
}

export interface PaintedRoadStroke {
  id: string;
  /** Ordered [x, z] world waypoints captured while painting a road/trail */
  points: [number, number][];
  /** Optional relative width multiplier (1.0 = uses live DirtAndRoadConfig.defaultRoadWidth) */
  widthScale?: number;
}

export interface DirtAndRoadConfig {
  heroColor: string;
  secondaryColor: string;
  shoreEarthColor?: string;
  /** 0..1 altitude mix weights controlling how Hero, Deep, and Shore earth colors blend by elevation */
  heroAltitudeMix?: number;
  secondaryAltitudeMix?: number;
  shoreAltitudeMix?: number;
  /** 0 (smooth border) .. 1 (fine detailed rocky/debris organic rough edge line) */
  edgeRoughness?: number;
  /** Primary road surface texture style (shader surface relief & pattern) */
  surfaceTextureStyle?: RoadSurfaceTextureStyle;
  noiseKind: DirtNoiseKind;
  noiseContrast: number; // 0..1
  bumpStrength: number; // 0..1
  degradeAmount: number; // 0..1
  puddleDensity?: number; // 0..1.5
  puddleScale?: number; // 0.4..2.0
  /** Toggle actual 3D glossy water puddle meshes nestled into the road surface */
  roadPuddleObjectsEnabled?: boolean;
  /** Toggle actual 3D small pebbles on the road surface (never boulders) */
  roadPebblesEnabled?: boolean;
  pebblePlacement?: RoadObjectPlacement;
  pebbleDensity: number; // 0..1.5
  pebbleSpread: number; // 0..1
  pebbleShapeRandomness: number; // 0..1
  pebbleColor: string;
  pebbleHueVariance: number; // 0..1
  /** Toggle actual 3D grass clumps growing on the road surface */
  roadGrassClumpsEnabled?: boolean;
  roadGrassPlacement?: RoadObjectPlacement;
  roadGrassDensity?: number; // 0..1.5
  roadGrassSpread?: number; // 0..1
  roadGrassShapeRandomness?: number; // 0..1
  roadGrassColor?: string;
  roadGrassHueVariance?: number; // 0..1
  /** Lock brush carving depth to a uniform recess relative to surrounding surface */
  lockRoadDepth?: boolean;
  /** 0..1 twin wheel-rut depth carved along both sides of the road center */
  roadRutDepth?: number;
  /** 0..1 raised middle ridge/crown height between the wheel ruts */
  roadCenterCrown?: number;
  /** Roadside flora & rocks automatically placed along road edges while drawing */
  roadsideScenery?: RoadsideScenerySlot[];
  defaultRoadWidth: number;
  defaultRoadRecess: number;
  defaultRoadBankAngle: number;
  defaultRoadEdgeTransition: number;
  defaultBorderKind: RoadBorderScatterKind;
  defaultBorderDensity: number;
  defaultBorderRandomness: number;
  defaultBorderAssetId?: string;
}

export interface TerrainData {
  size: number; // 64 (or legacy 48 auto-migrated)
  heights: number[]; // (size+1)*(size+1)
  layers: number[]; // 0=grass, 1=sand, 2=rock, 3=snow, 4=moss, 5=cobble, 6=dirt, 7=leaves, 8=clumpyDirt, 9=tallGrassPatch
  /** Optional custom tint color for painted longer-grass patches (layer 9) */
  tallGrassPatchColor?: string;
  /** Per-cell painted grass preset/zone code (0=default/active, 1..7=presets, 8..63=custom style zones) */
  grassPresetGrid?: number[];
  /** Per-cell undertexture coverage (0..1) beneath 3D grass so each painted or highlighted grass area keeps its own undertexture density */
  grassUnderlayerGrid?: number[];
  /** 0..1 per-vertex selection mask painted by the Highlight Grass brush (renders shaded orange highlight in 3D) */
  selectedGrassMask?: number[];
  /** 0..1 per-vertex selection mask painted by the Highlight Water brush (renders shaded orange highlight in 3D) */
  selectedWaterMask?: number[];
  /** Optional packed 5-channel weathering/degradation grid (moss, cracks, scorch, mud, frost) */
  weathering?: number[];
  scatter: ScatterItem[];
  caves?: CaveGrotto[];
  mountainConfig?: MountainProfileConfig;
  proceduralConfig?: ProceduralTerrainConfig;
  waterBodies?: WaterBodyConfig[];
  /** Live-editable Water & Ecosystem Maker settings (soil layers, profile, water surface & ecosystem props) */
  waterMakerConfig?: WaterMakerConfig;
  /** Live-editable hand-painted water channels & basins so width, depth, banks, soil & props update live */
  paintedWaterStrokes?: PaintedWaterStroke[];
  /** Baseline terrain heights captured before painted water strokes were carved */
  waterPreSculptHeights?: number[];
  /** Baseline terrain layers captured before painted water strokes were painted */
  waterPreSculptLayers?: number[];
  dirtAndRoadConfig?: DirtAndRoadConfig;
  roads?: RoadSpline[];
  /** Live-editable hand-painted road strokes so width, depth, edge shape, ruts, crown & roadside scenery update live */
  paintedRoadStrokes?: PaintedRoadStroke[];
  /** Baseline terrain heights captured before painted roads were carved (for non-destructive live edits & erasing) */
  roadPreSculptHeights?: number[];
  /** Baseline terrain layers captured before painted roads were painted (for non-destructive live edits & erasing) */
  roadPreSculptLayers?: number[];
  floraScatterSettings?: FloraScatterSettings;
  /** 0..1 per-vertex selection mask painted by the Magic Select Texture brush (renders faint orange highlight glow in 3D) */
  selectedTextureMask?: number[];
  /** Legacy baseline height snapshot (kept optional for saved project compatibility; never overwrites heights) */
  selectedTextureBaselineHeights?: number[];
  /** Baseline painted layers snapshot captured when selection is painted so Texture Altitude shifts painted layers non-destructively */
  selectedTextureBaselineLayers?: number[];
  /** Baseline weathering snapshot captured when selection is painted so weathering textures (e.g. Cracks, Moss) shift non-destructively */
  selectedTextureBaselineWeathering?: number[];
  /** Baseline selection mask snapshot captured when selection is painted so sliding altitude never loses the original selection */
  selectedTextureBaselineMask?: number[];
  /** Binary (0/1) per-vertex mask tracking cells explicitly painted with a texture so painting another texture won't overwrite them until erased */
  paintedTextureMask?: number[];
  /** Baseline paintedTextureMask snapshot captured when selection is painted */
  selectedTextureBaselinePaintedMask?: number[];
  /** Per-texture tactile material, brush edge style, tick boxes & selection altitude settings */
  texturePaletteSettings?: TerrainTexturePaletteSettings;
  /** Hand-painted 3D vines & gnarled roots clinging to terrain, cave rocks, walls, and buildings */
  surfaceVines?: SurfaceVineStroke[];
  /** True when created from scratch or synced from WorldMapData (removes circular shore cutoff) */
  freeformWorld?: boolean;
  /** Half-extent in meters for Lands larger than the default 156m island window */
  worldRadius?: number;
  revision: number;
}

export type MusicMood =
  | 'none'
  | 'calm'
  | 'adventure'
  | 'tense'
  | 'battle'
  | 'mystery'
  | 'triumph';

export type SoundEffect =
  | 'none'
  | 'coin'
  | 'chime'
  | 'hit'
  | 'creak'
  | 'whoosh'
  | 'jump'
  | 'step'
  | 'fanfare'
  | 'sparkle'
  | 'hurt'
  | 'splash'
  | 'chop'
  | 'bite'
  | 'reel'
  | 'bark'
  | 'whinny'
  | 'crunch'
  | 'hoof';

export type LevelSfxSlot = 'coin' | 'hit' | 'door' | 'portal' | 'jump' | 'step';

export interface LevelAudioZone {
  id: string;
  name: string;
  kind: AudioAssetKind;
  clipId?: string;
  fallbackMood?: MusicMood;
  position: BoardPoint;
  radiusMeters: number;
  trigger: 'whileInside' | 'onEnter';
  loop: boolean;
  /** Maximum play duration in seconds (0 = full clip or while inside zone) */
  maxDurationSec?: number;
  fadeInSec: number;
  fadeOutSec: number;
  volume: number;
  once?: boolean;
  colorHex?: string;
}

export interface LevelAudio {
  mood: MusicMood;
  musicTrackId?: string;
  musicVolume?: number;
  musicFadeInSec?: number;
  musicFadeOutSec?: number;
  musicMaxDurationSec?: number;
  musicLoop?: boolean;
  coin: SoundEffect;
  hit: SoundEffect;
  door: SoundEffect;
  portal: SoundEffect;
  jump: SoundEffect;
  step: SoundEffect;
  customSfx?: Partial<Record<LevelSfxSlot, string>>;
  zones?: LevelAudioZone[];
}

export type WidgetAnchor =
  | 'topLeading'
  | 'top'
  | 'topTrailing'
  | 'bottomLeading'
  | 'bottom'
  | 'bottomTrailing'
  | 'center';

export type ActionButtonBinding = 'jump' | 'attack' | 'interact' | 'magicBolt' | 'heal';

export type WidgetKind =
  | 'bar'
  | 'counter'
  | 'inventoryGrid'
  | 'minimap'
  | 'objectiveList'
  | 'dialogue'
  | 'pauseButton'
  | 'timer'
  | 'bossBar'
  | 'tutorial'
  | 'joystick'
  | 'actionButton';

export type HudSurfaceTexture =
  | 'smooth'
  | 'parchment'
  | 'wood'
  | 'brushedMetal'
  | 'forgedIron'
  | 'stone'
  | 'leather'
  | 'holoGlass'
  | 'circuitTech'
  | 'arcadePlastic'
  | 'comicHalftone'
  | 'fabricCanvas';

export type HudWidgetShape =
  | 'circle'
  | 'rounded'
  | 'sharp'
  | 'chamfer'
  | 'hex'
  | 'diamond'
  | 'shield'
  | 'scroll'
  | 'arch'
  | 'slant'
  | 'cloud'
  | 'tornOrganic';

export type HudBorderStyle =
  | 'solid'
  | 'double'
  | 'dashed'
  | 'etched'
  | 'ornate'
  | 'glowing'
  | 'none';

export type HudButtonStyle =
  | 'flat'
  | 'arcadeDome'
  | 'gamepad3d'
  | 'woodCarved'
  | 'sciFiHolokey'
  | 'waxSeal'
  | 'comicPop'
  | 'bevel3d';

export type HudJoystickStyle =
  | 'modern'
  | '3dThumbstick'
  | 'metalMachined'
  | 'woodenLever'
  | 'arcadeBall'
  | 'sciFiHolo'
  | 'stoneRune';

export type HudBarStyle =
  | 'smooth'
  | 'segmented'
  | 'beveled'
  | 'neon'
  | 'ornate';

export type HudThemePresetId =
  | 'medievalParchment'
  | 'sciFiHolo'
  | 'arcadeCabinet'
  | 'consoleGamepad'
  | 'comicGraphic'
  | 'ancientStone'
  | 'steampunkBrass'
  | 'ghostMinimal';

export interface HUDWidget {
  id: string;
  kind: WidgetKind;
  anchor: WidgetAnchor;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
  binding: string;
  fillHex: string;
  label: string;
  actionId?: ActionButtonBinding;
  shape?: HudWidgetShape;
  opacity?: number; // 0.08..1.0 (full ghost-back support)
  knobColorHex?: string;
  // Unrestricted Surface, Texture, Organic Wear & 3D Control styling
  surfaceTexture?: HudSurfaceTexture;
  bgHex?: string;
  textHex?: string;
  borderHex?: string;
  accentHex?: string;
  borderStyle?: HudBorderStyle;
  borderWidth?: number; // 0..6
  cornerRadius?: number; // 0..48
  edgeWear?: number; // 0..1 organic rough/chipped edge displacement
  burnedEdges?: number; // 0..1 scorched sepia/char vignette edges
  paperTears?: number; // 0..1 irregular deckled / torn paper bites
  organicWobble?: number; // 0..1 hand-drawn irregularity / tilt
  glowIntensity?: number; // 0..1 neon / magical outer aura
  glowHex?: string;
  shadowDepth?: number; // 0..1 3D extrusion & drop depth
  rotationDeg?: number; // -25..25
  fontFamily?: ChatFontId;
  fontSize?: number; // optional override (8..32 px)
  uppercase?: boolean;
  letterSpacing?: number; // kerning / tracking in px (-2..6)
  textGlow?: boolean;
  buttonStyle?: HudButtonStyle;
  joystickStyle?: HudJoystickStyle;
  knobSizePct?: number; // 25..65
  knobTexture?: HudSurfaceTexture;
  barStyle?: HudBarStyle;
}

export interface HudChromeElementStyle {
  surfaceTexture?: HudSurfaceTexture;
  shape?: HudWidgetShape;
  bgHex?: string;
  borderHex?: string;
  textHex?: string;
  accentHex?: string;
  glowHex?: string;
  borderStyle?: HudBorderStyle;
  borderWidth?: number; // 0..6
  cornerRadius?: number; // 0..32
  opacity?: number; // 0.15..1.0
  edgeWear?: number; // 0..1
  burnedEdges?: number; // 0..1
  paperTears?: number; // 0..1
  glowIntensity?: number; // 0..1
  shadowDepth?: number; // 0..1
  fontFamily?: ChatFontId;
  fontSize?: number; // 8..24
  letterSpacing?: number; // -2..6
  uppercase?: boolean;
  textGlow?: boolean;
}

export interface HudChromeConfig {
  /** When true (default), top bar & prompts inherit the active HUD theme unless overridden */
  matchHudTheme?: boolean;
  /** Style overrides for the Play Mode Top Action Bar (Level title, Map, Bag, View, Pause, Sound, Restart, Bubbles) */
  topBar?: HudChromeElementStyle;
  /** Style overrides for Interaction Prompts ("Press E..."), Control Hint strip, Tool/Power strip & Toasts */
  prompts?: HudChromeElementStyle;
  /** Toggle visibility of the player-facing top bar buttons (Back to Editor stays accessible) */
  showTopBar?: boolean;
  /** Toggle visibility of the bottom keyboard control hint strip */
  showControlHints?: boolean;
  /** Toggle visibility of inline keycap badges like [E], [M], [I], [V] */
  showKeycapBadges?: boolean;
}

export interface HUDProfile {
  id: string;
  name: string;
  themeName: string;
  presetId?: HudThemePresetId;
  defaultFontFamily?: ChatFontId;
  defaultFontSize?: number;
  defaultLetterSpacing?: number;
  defaultTexture?: HudSurfaceTexture;
  defaultOpacity?: number;
  chrome?: HudChromeConfig;
  widgets: HUDWidget[];
}

export interface HUDState {
  health: number;
  maxHealth: number;
  stamina: number;
  energy: number;
  magic: number;
  coins: number;
  keys: number;
  timeText: string;
  objectives: string[];
  heroPoint: BoardPoint;
  portalPoint: BoardPoint;
  baddiePoints: BoardPoint[];
  flashHealth: boolean;
  bossName?: string;
  bossHealth?: number;
  bossMaxHealth?: number;
  heldItemName?: string;
  heldItemColor?: string;
  bagCount?: number;
  hotbarItems?: {
    id: string;
    name: string;
    colorHex: string;
    icon: string;
    qty: number;
    held: boolean;
  }[];
  buddiesFound?: number;
  buddiesTotal?: number;
}

export interface PlayerTelemetry {
  levelId: string;
  point: BoardPoint;
  yaw: number;
  worldX?: number;
  worldZ?: number;
  speedKmh?: number;
  buddiesFound?: number;
  buddiesTotal?: number;
  recruitedBuddyIds?: string[];
  checkpointsHit?: number;
  checkpointsTotal?: number;
  clearedCheckpointIds?: string[];
  roguelikeFloorLevel?: GameLevel;
  trail: BoardPoint[];
}

export type GrassQuality = 'off' | 'light' | 'lush' | 'dense' | 'ultra';

export type GrassPresetId =
  | 'lawn'
  | 'meadow'
  | 'forest'
  | 'prairie'
  | 'cloverGlade'
  | 'wetland'
  | 'scratch';

export type GrassVarietyKind =
  | 'normal'
  | 'weedy'
  | 'indianGrass'
  | 'carex'
  | 'clover'
  | 'moss'
  | 'dandelions';

export interface GrassVarietySlot {
  kind: GrassVarietyKind;
  enabled: boolean;
  /** 0.1..1.5 sparse-to-dense multiplier */
  density: number;
}

export type GrassExtraPropKind =
  | 'mushrooms'
  | 'reeds'
  | 'cattails'
  | 'ferns'
  | 'wildflowers'
  | 'rocks'
  | 'twigsLeaves'
  | 'berryTufts'
  | 'custom';

export interface GrassExtraPropSlot {
  id: string;
  kind: GrassExtraPropKind;
  enabled: boolean;
  /** 0.1..1.5 sparse-to-dense multiplier */
  density: number;
  customAssetId?: string;
}

export interface GrassFieldConfig {
  enabled: boolean;
  quality: GrassQuality;
  /** Active preset style (or 'scratch' for custom mix) */
  presetId?: GrassPresetId;
  /** Overall grass cover density multiplier (0.2..2.5, default 1.5; >1.0 fills meadow gaps and thickens turf) */
  grassCoverage?: number;
  viewDistance: number; // 30..92m
  bladeHeight: number; // 0.14..1.85m
  bladeWidth: number; // 0.02..0.18m
  windWaveStrength: number; // 0.2..2.0
  tipGlow: number; // 0..1.2
  interactiveParting: boolean;
  primaryColor?: string;
  secondaryColor?: string;
  mixNoiseScale?: number; // 0.2..3.0
  carexMix?: number; // 0..1 (0 = lush short lawn, 1 = tall arching sedge/carex)
  tuftClumpiness?: number; // 0..1
  /** Distinct tickable grass varieties & per-variety density */
  grassVarieties?: GrassVarietySlot[];
  /** Customizable dropdown list of extra plants & props mixed into grass */
  extraProps?: GrassExtraPropSlot[];
  /** Per-preset user customizations so painting multiple grass presets side by side preserves each strip's unique style */
  presetOverrides?: Partial<Record<GrassPresetId, Partial<GrassFieldConfig>>>;
  /** Physical 3D overhanging sod/turf lip & rich undercut shadow along creek banks and grass-to-dirt edges */
  underlayerOverhang?: boolean;
  /** Thickness and protrusion of the 3D overhanging grassy sod lip (0.2..1.5) */
  underlayerThickness?: number;
  /** Depth and contrast of the grass-to-dirt underlayer root transition & undercut shadow (0.2..1.5) */
  underlayerContrast?: number;
  /** Undertexture coverage density beneath 3D grass (0 = bare earth, 0.35 = patchy & sparse, 1 = dense full cover) */
  underlayerCoverage?: number;
  /** Active zone code (8..63) stamped by paintGrass for the current brush configuration */
  activeZoneCode?: number;
  /** Per-zone frozen style configs (8..63) so previously painted grass strips never get overwritten by unhighlighted slider changes */
  customStyleZones?: Record<number, Partial<GrassFieldConfig>>;
}

export type SideScrollerLayoutStyle =
  | 'flat2D'
  | 'verticalClimber'
  | 'layeredJungle'
  | 'underwater'
  | 'skyTemple'
  | 'cavern';

export type SideScrollerThemeId =
  | 'sunnyCliffs'
  | 'jungleCanopy'
  | 'underwaterCoral'
  | 'volcanicForge'
  | 'crystalCavern'
  | 'skyTemple';

export type SideScrollerBackdropStyle =
  | 'cliffsAndPines'
  | 'jungleTreesAndVines'
  | 'coralReefAndKelp'
  | 'volcanicSpires'
  | 'crystalCaverns'
  | 'floatingTemples';

export type SidePlatformSegmentStyle =
  | 'cliff'
  | 'bridge'
  | 'stone'
  | 'jungleFloor'
  | 'branch'
  | 'girder'
  | 'coral'
  | 'crystal'
  | 'cloud';

export interface SidePlatformSegment {
  id?: string;
  minX: number;
  maxX: number;
  y: number;
  thickness: number;
  style: SidePlatformSegmentStyle;
  color?: string;
  oneWay?: boolean;
  isSecretFloor?: boolean;
  z?: number;
  depth?: number;
}

export interface SideScrollerVineOrLadder {
  id: string;
  kind: 'vine' | 'ladder' | 'bubbleStream';
  x: number;
  z?: number;
  bottomY: number;
  topY: number;
  color?: string;
}

export interface SideScrollerSecretRoom {
  id: string;
  name: string;
  entranceX: number;
  entranceY: number;
  roomCenterX: number;
  roomCenterY: number;
  width: number;
  height: number;
  floorColor?: string;
  wallColor?: string;
  accentColor?: string;
  exitX?: number;
  exitY?: number;
}

export interface SideScrollerLayersConfig {
  foregroundStyle:
    | 'shrubsAndRocks'
    | 'jungleFraming'
    | 'coralSilhouette'
    | 'cavernStalactites'
    | 'none';
  foregroundColor: string;
  heroLaneColor: string;
  heroTrimColor: string;
  midgroundStyle: SideScrollerBackdropStyle;
  midgroundColor: string;
  farStyle:
    | 'alpineMountains'
    | 'jungleMistCanopy'
    | 'deepOceanRays'
    | 'volcanoPeaks'
    | 'cavernVault'
    | 'cloudPillars';
  farColor: string;
  liquidType: 'water' | 'lava' | 'mist' | 'none';
  liquidLevelY: number;
  liquidColor: string;
}

export type PlatformerStyle = 'flat' | 'organic';
export type PlatformerLayerTarget = 'foreground' | 'hero' | 'background';

export interface SideScrollerConfig {
  layoutStyle: SideScrollerLayoutStyle;
  theme: SideScrollerThemeId;
  platformerStyle?: PlatformerStyle;
  heroLaneWidth?: number; // default 3.6m (12 feet wide)
  activeBuildLayer?: PlatformerLayerTarget;
  segments: SidePlatformSegment[];
  vines: SideScrollerVineOrLadder[];
  secretRooms: SideScrollerSecretRoom[];
  layers: SideScrollerLayersConfig;
  gravityScale?: number;
  swimPhysics?: boolean;
  movementTuning?: PlatformerMovementConfig;
}

export type SeasonId = 'spring' | 'summer' | 'fall' | 'winter';

export interface GameLevel {
  id: string;
  name: string;
  style: LevelStyle;
  /** Custom or full-world half-extent in meters (e.g. 640m for entire world map) */
  worldRadius?: number;
  environmentType?: EnvironmentType;
  visualStyle?: VisualStyleId;
  biome: BiomeId;
  sky: SkyPresetId;
  sunAngle: number;
  timeOfDay?: number; // 0..24 hours
  autoCycleTime?: boolean;
  /** 24-hour clock progression rate in game-hours per real second (default ~0.28) */
  dayCycleSpeed?: number;
  /** Active season for weather, snow cover, foliage ambience & seasonal hearth fire (default 'winter') */
  season?: SeasonId;
  autoCycleSeasons?: boolean;
  /** Duration of each season in real seconds when autoCycleSeasons is enabled */
  seasonDurationSec?: number;
  /** Customizable season sequence */
  seasonOrder?: SeasonId[];
  // Expanded Sun controls
  sunVisible?: boolean;
  sunSize?: number; // 0.4..2.4 (default 1.0)
  sunGlow?: number; // 0..2.0 (default 1.0)
  sunElevation?: number; // optional manual override -10..85 deg
  sunIntensityScale?: number; // 0.3..1.8
  ambientIntensityScale?: number; // 0.3..1.8
  atmosphereWarmth?: number; // -0.5..0.5
  // Expanded Moon controls
  moonMode?: MoonVisibilityMode; // 'auto' | 'always' | 'off'
  moonPhase?: number; // 0..1 (0=new, 0.25=quarter, 0.5=full, 0.75=waning)
  moonSize?: number; // 0.4..2.6 (default 1.0)
  moonGlow?: number; // 0..2.0 (default 0.95)
  moonColor?: string; // hex tint (default '#DDE8FF')
  moonAngle?: number; // 0..360 azimuth deg
  moonElevation?: number; // 5..80 elevation deg
  // Expanded Starfield controls
  starIntensity?: number; // 0..1.5
  starDensity?: number; // 0.1..1.5 (default 0.85)
  starSize?: number; // 0.4..2.4 (default 1.0)
  starTwinkle?: number; // 0..2.0 (default 0.85)
  starTint?: StarTintMode; // 'natural' | 'cool' | 'warm'
  // Aurora Borealis controls
  auroraEnabled?: boolean;
  auroraIntensity?: number; // 0..2.0 (default 1.0)
  auroraSpeed?: number; // 0..2.5 (default 0.85)
  auroraHeight?: number; // 0.12..0.75 (default 0.34)
  auroraSpread?: number; // 0.2..1.5 (default 0.75)
  auroraColorA?: string; // lower curtain hex (default '#34D399')
  auroraColorB?: string; // upper crown hex (default '#8B5CF6')
  // Expanded Cloud & Storm Cloud controls
  cloudDensity?: number; // 0..1
  cloudOpacity?: number; // 0..1 (default 0.88)
  cloudSoftness?: number; // 0..1 edge feather & resolution smoothness (default 0.68)
  cloudHeight?: number; // -20..60 altitude offset in meters (default 0)
  cloudSpeed?: number; // 0..3.0 drift speed multiplier (default 1.0)
  cloudScale?: number; // 0.5..2.0 cloud scale (default 1.0)
  stormClouds?: boolean; // explicit toggle; auto-active when weather === 'storm' or sky === 'storm'
  stormIntensity?: number; // 0..1 thunderhead darkness & billowing (default 0.85)
  stormLightning?: boolean; // soft periodic cloud-internal sheet lightning glow
  cameraMode?: CameraMode;
  /** When true, Play Mode hides all bars/minimap/top shortcuts and shows only joystick, action buttons & inventory button */
  minimalPlayControlsOnly?: boolean;
  fog: number;
  hasStart: boolean;
  hasPortal: boolean;
  completeCondition: CompleteCondition;
  requiredCount: number;
  nextLevelID?: string;
  objectives: LevelObjective[];
  entities: LevelEntity[];
  terrain?: TerrainData;
  grass?: GrassFieldConfig;
  audio: LevelAudio;
  weather: WeatherKind;
  snowAccumulation?: number; // 0..1 target snow blanket depth on terrain, trees, rocks, bushes, roads & grass
  snowAutoAccumulate?: boolean; // when true (default), snow builds up gradually while snowing
  snowDriftIntensity?: number; // 0..1 intermittent wind-blown sky snow drift sessions
  fallLeafAmount?: number; // 0..1 amount of falling autumn leaves from None (0) to Lots (1) (default 0.65)
  vistaPreset?: VistaPresetId;
  vistaDensity?: number;
  vistaTreeDensity?: number;
  vistaMountainScale?: number;
  vistaDistance?: number;
  vistaTreeScale?: number;
  vistaHeightFog?: number;
  volumetricFogEnabled?: boolean;
  volumetricFogDensity?: number; // 0..2.0 (default 1.0)
  volumetricFogHeight?: number; // -10..40 (elevation offset)
  volumetricFogSoftness?: number; // Transition spread thickness in meters (1..25, default 8.0)
  volumetricFogSharpness?: number; // Edge blur (0) to crisp sculpted wisps (1)
  volumetricFogNoise?: number; // Boundary noise amplitude (0..2.0, default 0.85)
  volumetricFogPatchiness?: number; // Fog separation into patches / banks (0..1.0, default 0.45)
  volumetricFogSpeed?: number; // Fog movement & drift speed (0.1..3.0, default 0.75)
  platformerTuning?: PlatformerMovementConfig;
  godRaysEnabled?: boolean;
  godRaysIntensity?: number; // 0..1.5 (default 0.75)
  atmosphericDust?: number; // 0..1.0 (default 0.5)
  vistaItems?: VistaPropItem[];
  canopyEngine?: StylizedCanopyConfig;
  sceneryTextures?: Partial<Record<SceneryTextureSlot, SurfaceTextureSettings>>;
  wind: number;
  canSwim: boolean;
  notes: string;
  gameplayMode?: GameplayMode;
  startWithDuckling?: boolean;
  heroIntroSpeech?: string;
  heroIntroVoice?: DialogueVoiceConfig;
  chapterNumber?: number;
  chapterTitle?: string;
  chapterSummary?: string;
  startPoint?: BoardPoint;
  startRotation?: number;
  portalPoint?: BoardPoint;
  drivingConfig?: DrivingConfig;
  roguelikeConfig?: RoguelikeConfig;
  rpgConfig?: RpgLevelConfig;
  dungeonStyle?: DungeonStyleConfig;
  dungeonRooms?: DungeonRoomSpec[];
  customWallBoxes?: WallColliderBox[];
  roguelikeTorchAnchors?: RoguelikeTorchAnchor[];
  sideScrollerConfig?: SideScrollerConfig;
  playerBuilding?: PlayerBuildingConfig;
  promotedVillagePieces?: PlayerBuiltPiece[];
  storyShots?: StoryCameraShot[];
  storySkits?: StorySkit[];
}

export type ColorGradingPresetId =
  | 'neutral'
  | 'goldenHour'
  | 'cinematicTealOrange'
  | 'fairyMeadow'
  | 'moonlitNoir'
  | 'vintageFilm'
  | 'arcticCrisp'
  | 'warmSunset'
  | 'noirMono'
  | 'sepiaRelic';

export interface PostProcessingConfig {
  enabled: boolean;
  // Bloom
  bloomEnabled: boolean;
  bloomIntensity: number; // 0..2.2
  bloomThreshold: number; // 0..1.2
  bloomRadius: number; // 0..1.2
  // Optical Lens Flare
  lensFlareEnabled: boolean;
  lensFlareIntensity: number; // 0..2.0
  lensFlareGhosts: number; // 0..1.5
  lensFlareHalo: number; // 0..1.5
  // Color Grading
  colorGradingEnabled: boolean;
  colorGradingPreset: ColorGradingPresetId;
  exposure: number; // 0.5..1.8
  contrast: number; // -0.5..0.6
  saturation: number; // -1.0..0.8
  temperature: number; // -1.0..1.0
  tint: number; // -1.0..1.0
  highlightsWarmth: number; // -0.5..0.5
  shadowsCoolness: number; // -0.5..0.5
  // Vignette
  vignetteEnabled?: boolean;
  vignette: number; // 0..1.0
  vignetteSoftness?: number; // 0.1..1.0
  // Screen-Space Reflections (r187 SSRNode, OFF by default)
  ssrEnabled?: boolean;
  ssrIntensity?: number; // 0..1.5
  ssrMaxRoughness?: number; // 0.1..0.9
  // Tone Mapping curve ('agx' for creamy AAA highlight roll-off, or 'aces')
  toneMapping?: 'agx' | 'aces';
  // Half-Res Ground-Truth Ambient Occlusion (r187 GTAONode)
  gtaoEnabled?: boolean;
  gtaoIntensity?: number; // 0..2.0
  gtaoRadius?: number; // 0.2..2.5
  // Screen-Space Volumetric Sun Shafts (God Rays)
  godRaysEnabled?: boolean;
  godRaysIntensity?: number; // 0..1.5
  // Volumetric Fog & Atmospheric Mist
  volumetricFogEnabled?: boolean;
  volumetricFogDensity?: number; // 0..2.0
  volumetricFogHeight?: number; // -10..40
  volumetricFogSoftness?: number; // 1..25m
  volumetricFogSharpness?: number; // 0..1.0
  volumetricFogNoise?: number; // 0..2.0
  volumetricFogPatchiness?: number; // 0..1.0
  volumetricFogSpeed?: number; // 0.1..3.0
  atmosphericDust?: number; // 0..1.0
  // Opt-In Temporal Reprojection Anti-Aliasing (r187 TRAANode, OFF by default)
  traaEnabled?: boolean;
  // Resolution Upscaling (r187 FSR1Node / TAAUNode + PassNode.setResolutionScale)
  upscaleMode?: 'off' | 'fsr1' | 'taau';
  upscaleScale?: number; // 0.55..0.95
  // Contrast-Adaptive Sharpening (r187 SharpenNode / RCAS)
  sharpenEnabled?: boolean;
  sharpenStrength?: number; // 0..1.0
  // Screen-Space Global Illumination Bounce Lighting (r187 SSGINode, opt-in)
  ssgiEnabled?: boolean;
  ssgiIntensity?: number; // 0..3.0
  ssgiRadius?: number; // 2..16m
  // Screen-Space Contact Shadows (r187 SSSNode complementing CSM shadows)
  contactShadowsEnabled?: boolean;
  contactShadowIntensity?: number; // 0..1.0
  // Bokeh Depth of Field (r187 DepthOfFieldNode)
  dofEnabled?: boolean;
  dofFocusDistance?: number; // 2..120m
  dofFocalLength?: number; // 2..60m
  dofBokehScale?: number; // 0.5..5.0
  // Filmic 3D Lookup Table Color Grading (r187 Lut3DNode)
  lutEnabled?: boolean;
  lutIntensity?: number; // 0..1.0
  // Subtle Lens Chromatic Aberration (r187 ChromaticAberrationNode)
  chromaticAberrationEnabled?: boolean;
  chromaticAberrationIntensity?: number; // 0..1.0
}

export interface GameProject {
  id: string;
  name: string;
  tagline: string;
  symbol: string;
  colorHex: string;
  updatedAt: string; // ISO
  levels: GameLevel[];
  worldMap?: WorldMapData;
  worldMapFogOfWar?: boolean;
  savePlinthAssetId?: string;
  heroName: string;
  heroBody: string;
  heroColors: {
    tunic: string;
    cloak: string;
    hair: string;
    skin: string;
  };
  heroCustomAssetId?: string;
  heroModelScale?: number;
  heroModelOffsetY?: number;
  heroAnimSpeed?: number;
  heroChatBubble?: ChatBubbleStyle;
  heroProfile?: HeroProfileConfig;
  chatSettings?: ChatDisplaySettings;
  enabledActions: string[];
  hud: HUDProfile;
  currencies: string[];
  inventoryItems?: InventoryItemDef[];
  craftingRecipes?: CraftingRecipe[];
  inventoryConfig?: GameInventoryConfig;
  /** Hero's starting backpack stack loadout & worn gear assigned in Cast */
  startingItems?: InventoryStack[];
  startingEquipment?: HeroEquipment;
  /** Multi-slot organic Hero wardrobe & per-character fit overrides */
  heroWardrobe?: CharacterWardrobe;
  /** Hero's own snap-block behavior rules (button triggers, combat reactions, powers) */
  heroCards?: BehaviorCard[];
  postProcessing?: PostProcessingConfig;
  storybook?: StorybookConfig;
  customMonsters?: MonsterBlueprint[];
  /** Universal Motion Studio project-wide variation library & slot defaults */
  customMotionLibrary?: CustomMotionPreset[];
  /** Saved reusable multi-step chained motion sequences */
  motionSequences?: MotionSequencePreset[];
  customPoseLibrary?: SavedPosePreset[];
  heroMotionSlots?: Partial<Record<CustomClipSlot, string>>;
  heroMotionBindings?: Partial<Record<CustomClipSlot, string>>;
  heroPropGrips?: Partial<Record<CustomClipSlot, PropGripTransform & { itemId?: string }>>;
  npcMotionSlots?: Partial<Record<CustomClipSlot, string>>;
  buddyMotionSlots?: Partial<Record<CustomClipSlot, string>>;
  buddyMotionSlotsByCreature?: Partial<Record<CreatureBodyId, Partial<Record<CustomClipSlot, string>>>>;
  baddieMotionSlots?: Partial<Record<CustomClipSlot, string>>;
  /** Per-object contextual Use/Action motion overrides (e.g. fishing phases, axe stump vs sideways) */
  contextualObjectMotions?: ContextualObjectMotionBinding[];
  coverTagline: string;
  difficulty: 'Easy' | 'Normal' | 'Tricky';
  published: boolean;
  sharedBy?: string;
}

export type StorybookThemeId = 'woodland' | 'goldenMeadow' | 'moonlitFable';

export interface StorybookConfig {
  enabled: boolean;
  theme: StorybookThemeId;
  subtitle?: string;
  authorCredit?: string;
  prologueText?: string;
  prologueVoice?: DialogueVoiceConfig;
  epilogueTitle?: string;
  epilogueText?: string;
  epilogueVoice?: DialogueVoiceConfig;
  moralLine?: string;
}

export type ChatBubbleShape =
  | 'rounded'
  | 'pill'
  | 'comic'
  | 'sharp'
  | 'thought'
  | 'shout'
  | 'scroll'
  | 'graphicNovel'
  | 'glass3d'
  | 'parchmentTorn'
  | 'sciFiHolo'
  | 'woodenPlaque';

export type ChatBubbleTailStyle = 'pointer' | 'curved' | 'dots' | 'none';

export type ChatFontId =
  | 'sans'
  | 'display'
  | 'serif'
  | 'cartoon'
  | 'comic'
  | 'handwritten'
  | 'pixel'
  | 'mono'
  | 'cinzel'
  | 'gothic'
  | 'orbitron'
  | 'arcade'
  | 'garamond'
  | 'tactical'
  | (string & {});

export type ChatBubbleShadow = 'none' | 'soft' | 'hard' | 'glow';
export type ChatBubbleAnim = 'pop' | 'float' | 'fade' | 'none';

export type ChatBubblePresetId =
  | 'classic'
  | 'comic'
  | 'parchment'
  | 'retroPixel'
  | 'thought'
  | 'shout'
  | 'sleekDark'
  | 'neonTerminal'
  | 'graphicNovel'
  | 'bubble3d'
  | 'burnedScroll'
  | 'woodenTavern'
  | 'holoHud';

export interface ChatBubbleStyle {
  presetId?: ChatBubblePresetId;
  shape: ChatBubbleShape;
  tailStyle: ChatBubbleTailStyle;
  bgColor: string;
  textColor: string;
  borderColor: string;
  speakerColor: string;
  opacity: number; // 0.1..1.0 (supports ghost-back)
  borderWidth: number; // 0..6
  borderRadius: number; // 0..32
  shadowStyle: ChatBubbleShadow;
  fontFamily: ChatFontId;
  fontSize: number; // 11..22
  fontWeight: 'normal' | 'semibold' | 'bold';
  italic: boolean;
  textAlign: 'left' | 'center';
  showSpeakerName: boolean;
  typewriterEffect: boolean;
  typewriterSpeed: number; // chars per second (16..95)
  entranceAnim: ChatBubbleAnim;
  maxWidth: number; // 180..380 px
  floatHeight: number; // 0..2.2m extra Y above character head
  autoShowOnApproach: boolean;
  autoShowDistance: number; // 2.5..9.5m
  // Material, organic edge wear, burns, tears & 3D extrusion
  surfaceTexture?: HudSurfaceTexture;
  edgeWear?: number; // 0..1
  burnedEdges?: number; // 0..1
  paperTears?: number; // 0..1
  depth3d?: number; // 0..1
  glowColor?: string;
  rotationDeg?: number; // -8..8
}

export type ChatDisplayMode = 'bubbles' | 'bottomPanel';
export type ChatPanelThemeId =
  | 'classic'
  | 'parchment'
  | 'retro'
  | 'light'
  | 'sciFi'
  | 'comic'
  | 'wood';

export type DialogueOutputMode = 'text' | 'audio' | 'both';

export type GibberishVoiceArchetype =
  | 'auto'
  | 'feminine'
  | 'masculine'
  | 'child'
  | 'elder'
  | 'villain'
  | 'monster'
  | 'whimsical';

export type GibberishVoiceMood =
  | 'auto'
  | 'whimsical'
  | 'friendly'
  | 'curious'
  | 'excited'
  | 'somber'
  | 'aggressive'
  | 'menacing';

export interface CharacterVoiceProfile {
  gibberishEnabled?: boolean;
  archetype?: GibberishVoiceArchetype;
  mood?: GibberishVoiceMood;
  pitchShift?: number; // 0.7..1.45 (1.0 default)
  speakingSpeed?: number; // 0.7..1.45 (1.0 default)
  expressiveness?: number; // 0.2..1.5 (1.0 default)
}

export interface DialogueVoiceConfig {
  mode?: 'inherit' | DialogueOutputMode;
  clipId?: string;
  lineClipIds?: Record<number, string>;
  volume?: number; // 0.1..1.5
  playbackRate?: number; // 0.7..1.4
  autoAdvance?: boolean;
  /** Procedural Animal Crossing / Banjo-style gibberish speech settings */
  gibberishEnabled?: boolean;
  voiceArchetype?: GibberishVoiceArchetype;
  voiceMood?: GibberishVoiceMood;
  pitchShift?: number; // 0.7..1.45
  speakingSpeed?: number; // 0.7..1.45
  expressiveness?: number; // 0.2..1.5
}

export interface ChatDisplaySettings {
  displayMode: ChatDisplayMode;
  dialogueMode?: DialogueOutputMode;
  panelTheme: ChatPanelThemeId;
  panelBgColor: string;
  panelBorderColor: string;
  panelTextColor: string;
  panelOpacity: number; // 0.15..1.0
  panelUseCharacterStyle: boolean;
  panelShowPortrait: boolean;
  panelShowHistory: boolean;
  panelPauseGame: boolean;
  panelCompact: boolean;
  panelTexture?: HudSurfaceTexture;
  panelShape?: HudWidgetShape;
  panelEdgeWear?: number;
  panelBurnedEdges?: number;
  panelPaperTears?: number;
  panelFontFamily?: ChatFontId;
}

export interface GameTemplate {
  id: string;
  name: string;
  symbol: string;
  colorHex: string;
  blurb: string;
  category?: Exclude<TemplateCategory, 'all'>;
  prototypeType?: string;
  biomeLabel?: string;
  highlights?: string[];
}

export interface MakerIssue {
  id: string;
  title: string;
  detail: string;
  symbol: string;
  tab: StageTab;
  motionSection?: MotionStudioSection;
  openPublish?: boolean;
  isBlocking: boolean;
}

export type ActionGroup = 'movement' | 'combat' | 'interaction' | 'emotes' | 'skills';

export interface CharacterAction {
  id: string;
  title: string;
  symbol: string;
  group: ActionGroup;
  blurb: string;
  button: string;
}

export interface ClauseDefinition {
  key: string;
  label: string;
  needsDetail: boolean;
  detailHint: string;
  symbol: string;
}

export interface RuleRecipe {
  id: string;
  title: string;
  symbol: string;
  blurb: string;
  whenKey: string;
  conditionKeys: string[];
  actionKeys: string[];
  kinds: EntityKind[];
  category?: 'social' | 'work' | 'leisure' | 'threat' | 'travel' | 'moods';
}

export interface BindableStat {
  id: string;
  title: string;
  symbol: string;
  isLive: boolean;
}

export type ViewportTool = 'move' | 'rotate' | 'scale' | 'terrain' | 'add';

export type ViewportShadowQuality = 'off' | 'low' | 'medium' | 'high';

export type ViewportResolutionScale = 0.5 | 0.75 | 1 | 1.25 | 1.5;

export type TerrainQualityTier = 'performance' | 'balanced' | 'ultra';

export type SavePresetScope = 'fullGame' | 'worldLevel' | 'treeStudio' | 'atmosphere';

export type TimeOfDayPresetId = 'dawn' | 'noon' | 'dusk' | 'night';

export interface AtmospherePresetPayload {
  sky: GameLevel['sky'];
  timeOfDay?: number;
  autoCycleTime?: boolean;
  cloudDensity?: number;
  sunIntensityScale?: number;
  ambientIntensityScale?: number;
  atmosphereWarmth?: number;
  starIntensity?: number;
  sunAngle: number;
  fog: number;
  weather: GameLevel['weather'];
  snowAccumulation?: number;
  snowAutoAccumulate?: boolean;
  snowDriftIntensity?: number;
  wind: number;
  visualStyle?: VisualStyleId;
  vistaPreset?: VistaPresetId;
  vistaDensity?: number;
  vistaTreeDensity?: number;
  vistaMountainScale?: number;
  vistaDistance?: number;
  vistaTreeScale?: number;
  vistaHeightFog?: number;
  postProcessing?: PostProcessingConfig;
}

export interface WorldLevelPresetPayload {
  level: GameLevel;
  postProcessing?: PostProcessingConfig;
}

export interface SavePresetEntry {
  id: string;
  name: string;
  notes?: string;
  scope: SavePresetScope;
  createdAt: string;
  updatedAt: string;
  summary: string;
  fullGame?: GameProject;
  worldLevel?: WorldLevelPresetPayload;
  treeStudio?: StylizedCanopyConfig;
  atmosphere?: AtmospherePresetPayload;
  assets?: ExportedAssetBundle[];
  textures?: ExportedTextureBundle[];
  voiceOvers?: ExportedVoiceBundle[];
}

export interface SavePresetsFileBundle {
  format: 'maker.savepresets.v1';
  exportedAt: string;
  presets: SavePresetEntry[];
}


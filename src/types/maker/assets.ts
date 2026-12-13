import type { CustomClipSlot, CustomMotionPreset, CustomRigSettings, MotionEasing, SavedPosePreset } from '../motion';
import type { ObjectAttachBodyPart } from '../inventory';
import type { GarmentTailoringSpec } from '../clothing';
import type { BoardPoint } from './world';
import type { CharacterMakerDoc } from './character';

export const HERO_START_ENTITY_ID = '__hero_start__';

export type StudioTheme = 'dark' | 'light';

export type VisualStyleId = 'painterlyPBR' | 'celToon' | 'softFantasy';

export type CameraMode =
  | 'front'
  | 'heroFront'
  | 'chase'
  | 'cozy'
  | 'close'
  | 'isometric'
  | 'sideScroll'
  | 'firstPerson';

export type EnvironmentType = 'openWorld' | 'dungeon' | 'castle' | 'sideScroller' | 'scifi';

export type AssetCategory = 'character' | 'prop' | 'scenery' | 'plant' | 'tree' | 'building';

export type ObjectInteractionAttributeId =
  | 'sit'
  | 'hold'
  | 'swing'
  | 'throw'
  | 'sleep'
  | 'jump'
  | 'fishing'
  | 'lift'
  | 'pull'
  | 'push'
  | 'dig'
  | 'climbVertical'
  | 'climbStairs'
  | 'crouch'
  | 'sneak'
  | 'stab'
  | 'bowPull';

export type CharacterInteractionMotionId = 'hug' | 'punch' | 'push' | 'kick';

export interface ObjectInteractionCalibration {
  offset: [number, number, number];
  yawDeg: number;
  presetId?: string;
}

export type MechanismKind =
  | 'hinge'
  | 'slider'
  | 'spinner'
  | 'pendulum'
  | 'springBounce'
  | 'transporter';
export type MechanismAxis = 'x' | 'y' | 'z';
export type MechanismPlaybackMode = 'toggle' | 'once' | 'autoReturn' | 'loop';
export type MechanismTriggerEvent =
  | 'playerUses'
  | 'playerNear'
  | 'playerTouches'
  | 'flagSet'
  | 'levelStarts';
export type MechanismConditionKind =
  | 'none'
  | 'hasKey'
  | 'hasItem'
  | 'flagSet'
  | 'baddiesGone';
export type MechanismActionMode = 'toggle' | 'open' | 'close';
export type BuiltinMechanismTemplate =
  | 'treasureChest'
  | 'slidingDoor'
  | 'leverSwitch'
  | 'drawbridge'
  | 'bounceSpring'
  | 'spinHazard'
  | 'pendulumVine'
  | 'warpCannon';

export interface MechanismTriggerRule {
  id: string;
  event: MechanismTriggerEvent;
  /** Interaction / proximity radius in world units */
  radius: number;
  /** Flag name watched when event === 'flagSet' */
  eventFlag?: string;
  condition: MechanismConditionKind;
  /** Flag name (flagSet) or inventory item ID (hasItem) */
  conditionValue?: string;
  /** Consume the key or required item on trigger */
  consumeRequired?: boolean;
  /** Feedback shown when player triggers interaction while condition is unmet */
  lockedMessage?: string;
  /** Action applied to this mechanism */
  action: MechanismActionMode;
  /** Optional game flag raised when mechanism opens (enables cross-object puzzle chains) */
  setFlagOnOpen?: string;
  /** Clear setFlagOnOpen when mechanism closes */
  clearFlagOnClose?: boolean;
  /** Optional coins awarded the first time this mechanism opens */
  rewardCoins?: number;
  /** Optional inventory item ID granted the first time this mechanism opens */
  rewardItemId?: string;
  /** Optional toast shown on activation */
  message?: string;
  /** Sound cue on activation */
  sound?: 'door' | 'coin' | 'sparkle' | 'chime' | 'jump' | 'whoosh' | 'none';
}

export interface ObjectMechanism {
  id: string;
  name: string;
  /** Stable hierarchical path to the movable child Object3D (e.g. "Chest_Lid") */
  targetNodePath: string;
  /** Human-readable display label of the targeted child mesh/group */
  targetLabel: string;
  kind: MechanismKind;
  axis: MechanismAxis;
  /** Local-space pivot coordinate [x, y, z] relative to model root (used by hinges) */
  pivot: [number, number, number];
  /** Hinge rest angle in degrees */
  restAngleDeg: number;
  /** Hinge activated/open angle in degrees */
  openAngleDeg: number;
  /** Linear slider rest offset in model units */
  restOffset: number;
  /** Linear slider activated/open offset in model units */
  openOffset: number;
  /** Motion duration in seconds */
  duration: number;
  easing: MotionEasing;
  playbackMode: MechanismPlaybackMode;
  /** Hold seconds before auto-return closes (when playbackMode === 'autoReturn') */
  autoReturnDelay?: number;
  /** Continuous angular speed in deg/s (used by 'spinner') */
  spinSpeedDegPerSec?: number;
  /** Peak swing amplitude in degrees (used by 'pendulum') */
  swingAmplitudeDeg?: number;
  /** Swing frequency in Hz (used by 'pendulum') */
  swingFrequencyHz?: number;
  /** Upward launch impulse m/s on touch/use (used by 'springBounce') */
  bounceVelocity?: number;
  /** Optional horizontal forward impulse m/s (used by 'springBounce' / 'transporter') */
  bounceForwardBoost?: number;
  /** Destination board coordinate when triggered (used by 'transporter') */
  transportTarget?: BoardPoint;
  /** Optional explicit destination world Y (used by 'transporter') */
  transportTargetY?: number;
  /** Optional secret room ID to warp inside (used by 'transporter') */
  transportToSecretRoomId?: string;
  /** Optional toast label shown on warp */
  transportLabel?: string;
  /** Marks spinning/pendulum contraption as hazardous on contact */
  isHazard?: boolean;
  /** Conditional game triggers controlling this mechanism */
  triggers: MechanismTriggerRule[];
}

export type EntityRolePreset = 'buddy' | 'enemy' | 'neutralSpeaker' | 'neutralSilent';

export interface CustomAssetMeta {
  id: string;
  name: string;
  category: AssetCategory;
  fileName: string;
  byteSize: number;
  hasSkeleton: boolean;
  boneNames?: string[];
  animationClips: string[];
  clipMap: Partial<Record<CustomClipSlot, string>>;
  rigSettings?: CustomRigSettings;
  customAnimations?: CustomMotionPreset[];
  savedPoses?: SavedPosePreset[];
  mechanisms?: ObjectMechanism[];
  interactionAttributes?: ObjectInteractionAttributeId[];
  interactionCalibrations?: Partial<Record<ObjectInteractionAttributeId, ObjectInteractionCalibration>>;
  objectRecipe?: ObjectMakerDoc;
  characterRecipe?: CharacterMakerDoc;
  treeRecipe?: StylizedCanopyConfig;
  buildingBlock?: BuildingBlockConfig;
  vertexPaintStrokes?: VertexPaintStroke[];
  favorite?: boolean;
  defaultRolePreset?: EntityRolePreset;
  defaultDialogue?: string;
  defaultPickupItemId?: string;
  defaultLoot?: string;
  defaultStrollSkill?: boolean;
  defaultAutoHeadFocus?: boolean;
  defaultSlotPresets?: Partial<Record<CustomClipSlot, string>>;
  attachBodyPart?: ObjectAttachBodyPart;
  gripTransform?: import('../inventory').PropGripTransform;
  linkedInventoryItemId?: string;
  groundOffset: number;
  defaultScale: number;
  animSpeed: number;
  thumbnailDataUrl?: string;
  /** Distinguishes Flower Maker and Bush Maker assets from foliage plants within category: 'plant' */
  plantSubKind?: 'plant' | 'flower' | 'bush';
  /** Parametric flower recipe when authored via Flower Maker */
  flowerRecipe?: FlowerMakerRecipe;
  /** Parametric bush recipe when authored via Bush Maker */
  bushRecipe?: BushMakerRecipe;
  /** Parametric clothing/wardrobe tailoring recipe authored via Object Maker */
  garmentConfig?: GarmentTailoringSpec;
  createdAt: string;
}

export interface BushSphereGroupSpec {
  id: string;
  /** Radius/size scale for this leaf sphere group (0.25..2.0) */
  size: number;
  /** Non-uniform [widthX, heightY, depthZ] proportion multiplier (0.4..2.0) */
  shapeScale: [number, number, number];
  /** Local [x, y, z] position offset for this sphere group */
  position: [number, number, number];
}

export interface BushMakerRecipe {
  id?: string;
  name: string;
  /** Overall horizontal width multiplier (0.4..3.0) */
  overallWidth: number;
  /** Overall vertical height multiplier (0.35..2.6) */
  overallHeight: number;
  /** Oak-canopy-style leaf cluster species */
  leafShape: BotwLeafSpecies;
  /** World diameter of each multi-leaf cluster card (0.18..1.2) */
  leafSize: number;
  /** Individual leaf size inside each cluster card (0.35..1.5) */
  individualLeafSize: number;
  /** Total multi-leaf cluster cards across the bush (40..600) */
  leafCount: number;
  /** 0 = lies tangent along sphere shell, 1 = bristles outward perpendicularly */
  perpendicular: number;
  /** Angular tilt & radial jitter across clusters (0..1) */
  randomness: number;
  /** Per-cluster size randomness (0..1) */
  sizeRandomness: number;
  /** Smooth shell normal transfer blend (0..1) */
  normalBlend: number;
  /** Optional recessed inner shade core to seal deep interior gaps */
  innerCoreEnabled: boolean;
  /** Base leaf hex tint */
  leafColor: string;
  /** Perceptual hue shift (-180..180 deg) */
  hueShift: number;
  /** Per-cluster organic hue variation spread (0..90 deg) */
  hueSpread: number;
  /** Saturation shift (-0.8..0.8) */
  saturationShift: number;
  /** Brightness / value shift (-0.5..0.5) */
  valueShift: number;
  /** Sunlit crown top lift (0..0.6) */
  sunCrownGradient: number;
  /** Number of grouped leaf spheres forming the bush (1..3) */
  sphereCount: 1 | 2 | 3;
  /** Transform & shape specs for each of the 1..3 leaf sphere groups */
  spheres: BushSphereGroupSpec[];
  /** Toggle tiny fruit spheres scattered across the outer bush */
  fruitEnabled: boolean;
  fruitCount: number;
  fruitSize: number;
  fruitColor: string;
  /** Toggle tiny 5-petal flowers scattered across the outer bush */
  flowersEnabled: boolean;
  flowerCount: number;
  flowerSize: number;
  flowerColor: string;
  flowerCenterColor: string;
  seed: number;
}

export interface FlowerMakerRecipe {
  id?: string;
  name: string;
  petalCount: number; // 3..18
  petalShape: 'petalRound' | 'petalPointed' | 'petalRuffled' | 'petalOrchid';
  colorMode: 'single' | 'gradient';
  primaryColor: string;
  secondaryColor: string;
  petalPattern: PlantLeafPatternId;
  textureNoise: number; // 0..1
  petalLength: number; // 0.3..1.1
  petalWidth: number; // 0.2..0.9
  petalDroop: number; // -0.45..0.65
  petalCup: number; // 0..0.9
  petalRuffle: number; // 0..1
  stamenColor: string;
  stamenSize: number; // 0.4..1.8
  stemHeight: number; // 0.45..2.2
  stemColor: string;
  stemDroop: number; // 0..0.65
  leafColor: string;
  leafCountMin: number; // 0..8
  leafCountMax: number; // 0..10
  leafScale: number; // 0.5..1.5
  seed: number;
}

export type PlantLeafPatternId =
  | 'solid'
  | 'veins'
  | 'ribs'
  | 'variegated'
  | 'spotted'
  | 'striped'
  | 'gradientTip'
  | 'bioluminescent';

export type PlantShapeId =
  | 'leafBanana'
  | 'leafElephantEar'
  | 'leafTeardrop'
  | 'leafBlade'
  | 'leafMonstera'
  | 'leafFern'
  | 'leafPinnateFern'
  | 'leafLotus'
  | 'leafHeartVine'
  | 'petalRound'
  | 'petalPointed'
  | 'petalRuffled'
  | 'petalOrchid'
  | 'flowerCenter'
  | 'stemCurved'
  | 'bulbCorm'
  | 'vineTendril'
  | 'fantasyBell'
  | 'fantasyMushroom'
  | 'fantasySpiralRibbon'
  | 'fantasySporeOrb'
  | 'fantasyTrumpet';

export interface PlantPartConfig {
  pattern?: PlantLeafPatternId;
  accentColor?: string;
  tipColor?: string;
  emissiveColor?: string;
  emissiveIntensity?: number;
  /** Downward arch (+1) or upward cup (-1) along leaf/petal length */
  droop?: number;
  /** Midrib V-fold / bowl cupping (0..1) */
  cup?: number;
  /** Sinusoidal edge frill / undulation (0..1) */
  ruffle?: number;
  /** Organic helical twist (-1..1) */
  twist?: number;
  /** Asymmetrical left/right lobe skew (-1..1) */
  asymSkew?: number;
  /** Natural splits, notches & weathered tip curl (0..1) */
  tatter?: number;
  /** Procedural rib/vein relief amplitude (0..1) */
  veinDepth?: number;
  /** Organic grain/speckle noise strength on procedural petal/leaf surface texture (0..1) */
  textureNoise?: number;
  noiseSeed?: number;
  doubleSided?: boolean;
}

export type PlantClusterTarget = 'leaf' | 'petal' | 'fantasy';
export type PlantClusterLayout = 'fan' | 'randomCenter' | 'spiral';

export interface PlantClusterRecipe {
  target: PlantClusterTarget;
  shape: PlantShapeId;
  /** Grouping limit from 1 to 20 parts */
  count: number;
  layout: PlantClusterLayout;
  symmetrical: boolean;
  /** Organic random jitter (0..1) in angle, size, pitch, twist & hue */
  randomness: number;
  /** Fan tilt angle in degrees (10..85) outward from center axis */
  fanAngleDeg: number;
  /** Radial arc span in degrees (60..360) */
  arcSpanDeg: number;
  /** Radial offset distance from center hub */
  centerRadius: number;
  /** Vertical hub height above floor */
  hubHeight: number;
  /** Size multiplier min & max */
  minScale: number;
  maxScale: number;
  /** Multi-ring layered tiers (1..3) */
  tierLayers: number;
  includeFlowerCore?: boolean;
  coreColor?: string;
  baseDimensions: [number, number, number];
  basePlant: PlantPartConfig;
  baseColor: string;
  seed: number;
}

export type ObjectPrimitiveShapeId =
  | 'cube'
  | 'halfCube'
  | 'sphere'
  | 'hemisphere'
  | 'cylinder'
  | 'cone'
  | 'capsule'
  | 'torus'
  | 'wedge'
  | 'arch'
  | 'prism'
  | 'plank'
  | 'beamLarge'
  | 'beamSmall'
  | 'stairs'
  | 'pillar'
  | 'fence'
  | 'roofAFrame'
  | 'roofSlope'
  | 'splineTube'
  | 'lathe'
  | 'sdfBlob'
  | 'csgResult'
  | PlantShapeId;

export interface ObjectSurfaceFinish {
  materialId?: BuildingMaterialId;
  color: string;
  roughness: number;
  metalness: number;
  emissive?: string;
  emissiveIntensity?: number;
  weathering?: WeatheringPreset;
  weatheringIntensity?: number;
  proceduralSurface?: 'logBark' | 'logRings';
}

export interface ObjectGeometryModifiers {
  bevel: number;
  chamfer: number;
  roundness: number;
  edgeWear: number;
  segments?: number;
  taperStart?: number;
  taperEnd?: number;
  taperSmoothStart?: number;
  taperSmoothEnd?: number;
  bendAngle?: number;
  bendAxis?: 'x' | 'z';
  twistAngle?: number;
}

export type ObjectSplineProfile = 'round' | 'oval' | 'flatStave' | 'beveledBar';

export interface ObjectSplineConfig {
  points: [number, number, number][];
  pointRadii?: number[];
  profile: ObjectSplineProfile;
  radius: number;
  ovalness?: number;
  taperStart: number;
  taperEnd: number;
  taperSmoothStart: number;
  taperSmoothEnd: number;
  closed?: boolean;
  steps?: number;
  radialSegments?: number;
  mirrorSymmetry?: 'none' | 'y' | 'x';
}

export interface ObjectSdfNode {
  kind: 'capsule' | 'ellipsoid' | 'roundedBox';
  op?: 'add' | 'sub';
  a: [number, number, number];
  b: [number, number, number];
  startRadius?: number;
  midRadius?: number;
  endRadius?: number;
  curvature?: number;
  blendScale?: number;
  roundness?: number;
}

export interface ObjectSdfBlobConfig {
  primitives: ObjectSdfNode[];
  resolution?: number;
  blendK?: number;
}

export interface ObjectSerializedGeometry {
  positions: number[];
  normals: number[];
  uvs: number[];
  indices?: number[];
}

export interface ObjectPartSpec {
  id: string;
  name: string;
  parentGroupId?: string | null;
  shape: ObjectPrimitiveShapeId;
  position: [number, number, number];
  rotation: [number, number, number];
  dimensions: [number, number, number];
  modifiers: ObjectGeometryModifiers;
  material: ObjectSurfaceFinish;
  splineConfig?: ObjectSplineConfig;
  latheProfile?: [number, number][];
  sdfBlobConfig?: ObjectSdfBlobConfig;
  plantParams?: PlantPartConfig;
  bakedGeometry?: ObjectSerializedGeometry;
  hidden?: boolean;
  isCutter?: boolean;
}

export interface ObjectGroupSpec {
  id: string;
  name: string;
  parentGroupId?: string | null;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  plantCluster?: PlantClusterRecipe;
}

export type CurveGuidePresetId = 'arc' | 'sCurve' | 'arch' | 'semiCircle' | 'circle' | 'free';

export interface CurveGuideConfig {
  preset: CurveGuidePresetId;
  points: [number, number, number][];
  closed: boolean;
  segments: number;
  radius: number;
  elevationArch: number;
  alignToTangent: boolean;
}

export interface ObjectMakerDoc {
  version: 1;
  parts: ObjectPartSpec[];
  groups: ObjectGroupSpec[];
  curveGuide?: CurveGuideConfig;
  vertexPaintStrokes?: VertexPaintStroke[];
  interactionAttributes?: ObjectInteractionAttributeId[];
  interactionCalibrations?: Partial<Record<ObjectInteractionAttributeId, ObjectInteractionCalibration>>;
  attachBodyPart?: ObjectAttachBodyPart;
  linkedInventoryItemId?: string;
  /** Parametric organic garment configuration when authoring wearable outfits */
  garmentConfig?: GarmentTailoringSpec;
}

export interface ExportedAssetBundle {
  meta: CustomAssetMeta;
  base64Glb: string;
}

export interface VoiceClipMeta {
  id: string;
  name: string;
  mimeType: string;
  byteSize: number;
  durationSec: number;
  createdAt: string;
  performance?: {
    script?: string;
    words?: unknown[];
    keys?: unknown[];
    face?: unknown;
    head?: unknown;
    mood?: string;
  };
}

export interface ExportedVoiceBundle {
  meta: VoiceClipMeta;
  mimeType: string;
  base64Audio: string;
}

export type AudioAssetKind = 'sfx' | 'music';

export type AudioSfxCategory =
  | 'jump'
  | 'hit'
  | 'pickup'
  | 'ui'
  | 'magic'
  | 'environment'
  | 'impact'
  | 'custom';

export type AudioMusicCategory =
  | 'adventure'
  | 'battle'
  | 'victory'
  | 'calm'
  | 'mystery'
  | 'tense'
  | 'custom';

export type AudioCategory = AudioSfxCategory | AudioMusicCategory;

export type AudioFadeCurve = 'smooth' | 'linear';
export type AudioBeatSignature = 3 | 4;

export interface AudioClipMeta {
  id: string;
  name: string;
  kind: AudioAssetKind;
  category: AudioCategory;
  source: 'library' | 'uploaded' | 'edited' | 'recorded';
  mimeType: string;
  byteSize: number;
  durationSec: number;
  loop: boolean;
  trimStartSec?: number;
  trimEndSec?: number;
  fadeInSec?: number;
  fadeOutSec?: number;
  fadeCurve?: AudioFadeCurve;
  loopCrossfadeSec?: number;
  volume?: number;
  bpm?: number;
  beatOffsetSec?: number;
  beatsPerBar?: AudioBeatSignature;
  waveformPeaks?: number[];
  parentClipId?: string;
  builtinPresetId?: string;
  createdAt: string;
}

export interface ExportedAudioBundle {
  meta: AudioClipMeta;
  mimeType: string;
  base64Audio: string;
}

export type SceneryTextureSlot =
  | 'treeCanopy'
  | 'treeBark'
  | 'fruit'
  | 'rocks'
  | 'grass'
  | 'bushes'
  | 'flowerPetals'
  | 'flowerStems'
  | 'pathRoad'
  | 'cave'
  | 'woodStructures';

export type CustomTextureResolution = 256 | 512 | 1024;

export interface CustomTextureAssetMeta {
  id: string;
  name: string;
  fileName: string;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
  byteSize: number;
  thumbnailDataUrl: string;
  createdAt: string;
}

export type WeatheringPreset =
  | 'none'
  | 'moss'
  | 'snow'
  | 'wet'
  | 'cracked'
  | 'chipped'
  | 'scorched'
  | 'muddy'
  | 'bleached'
  | 'rusted';

export interface EntityMaterialVariant {
  enabled?: boolean;
  colorHex?: string;
  roughness?: number;
  diffuseRoughness?: number;
  weathering?: WeatheringPreset;
  weatheringIntensity?: number;
  wearFactor?: number;
}

export interface SurfaceTextureSettings {
  textureId?: string;
  enabled: boolean;
  /** Horizontal tile repeat / inverse size (0.15..8.0) */
  repeatX: number;
  /** Vertical tile repeat / inverse size (0.15..8.0) */
  repeatY: number;
  /** Lock X/Y tile scale together */
  lockScale?: boolean;
  /** Horizontal UV position offset (-1..1) */
  offsetX: number;
  /** Vertical UV position offset (-1..1) */
  offsetY: number;
  /** UV rotation in degrees (0..360) */
  rotationDeg: number;
  /** Mirror texture horizontally */
  flipX: boolean;
  /** Mirror texture vertically */
  flipY: boolean;
  /** Auto-derived Sobel normal/bump relief intensity (0..1) */
  bumpStrength: number;
  /** Perceptual hue shift in degrees (-180..180) */
  hueShift: number;
  /** Saturation adjustment (-1..1) */
  saturation: number;
  /** Value / brightness adjustment (-0.6..0.6) */
  value: number;
  /** Contrast multiplier (0.5..1.8) */
  contrast: number;
  /** Surface roughness (0.05..1.0) */
  roughness: number;
  /** Energy-preserving diffuse roughness (EON) for matte stone, dirt, and wood (0..1) */
  diffuseRoughness?: number;
  /** Zero-stutter NodeMaterialInstance weathering preset */
  weathering?: WeatheringPreset;
  /** Weathering blend strength (0..1) */
  weatheringIntensity?: number;
  /** Blend with biome/palette tint (0 = pure custom texture, 1 = full biome tint) */
  tintStrength?: number;
}

export interface ExportedTextureBundle {
  meta: CustomTextureAssetMeta;
  mimeType: string;
  base64Image: string;
}

export type VertexPaintMode = 'paint' | 'hueShift' | 'organicJitter' | 'degrade' | 'erase';
export type VertexPaintTarget = 'all' | 'leaves' | 'branches';

export interface VertexPaintStroke {
  id: string;
  /** Local-space 3D dab points [x, y, z] sampled along the brush stroke */
  points: [number, number, number][];
  /** Brush sphere radius in local object units (0.12..2.5) */
  radius: number;
  /** Brush opacity / strength per dab (0.05..1.0) */
  opacity: number;
  /** Brush edge softness / radial falloff (0.1..1.0) */
  softness: number;
  mode: VertexPaintMode;
  target: VertexPaintTarget;
  /** Base brush hex color */
  color: string;
  /** Color hue shift in degrees (-180..+180) */
  hueShift: number;
  /** Optional saturation shift (-0.8..+0.8) */
  saturationShift?: number;
  /** Optional brightness/value shift (-0.5..+0.5) */
  valueShift?: number;
  /** Organic per-vertex random hue scatter in degrees (0..90) */
  hueJitter?: number;
  /** Weathering / degradation form applied when mode === 'degrade' */
  degradeForm?: WeatheringPreset;
  /** Physical vertex dent / chip depth (0..1) when degrading stone/wood geometry */
  degradeChipDepth?: number;
  seed: number;
}

export type StageTab =
  | 'world'
  | 'cast'
  | 'motion'
  | 'logic'
  | 'audio'
  | 'interface'
  | 'vfx';

export type MotionStudioSection = 'gait' | 'pose' | 'chain' | 'actions' | 'contexts' | 'voice';
export type LogicWorkspaceMode = 'rules' | 'flow';

export type BiomeId =
  | 'meadow'
  | 'island'
  | 'forest'
  | 'snow'
  | 'desert'
  | 'cave'
  | 'swamp'
  | 'night';

export type SkyPresetId =
  | 'sunny'
  | 'golden'
  | 'night'
  | 'mist'
  | 'storm'
  | 'cave';

export type WeatherKind = 'none' | 'fireflies' | 'leaves' | 'rain' | 'storm' | 'snow';

export type MoonVisibilityMode = 'auto' | 'always' | 'off';
export type StarTintMode = 'natural' | 'cool' | 'warm';

export type VistaPresetId =
  | 'alpineValley'
  | 'coastalArchipelago'
  | 'mistyHills'
  | 'volcanicPeaks'
  | 'none';

export type VistaPropKind =
  | 'mountain'
  | 'pineCluster'
  | 'oakCluster'
  | 'birchCluster'
  | 'boulderRidge'
  | 'castleRuins'
  | 'custom';

export interface VistaPropItem {
  id: string;
  kind: VistaPropKind;
  name: string;
  angle: number; // degrees 0..360
  distance: number; // 195..380
  scale: number; // 0.6..3.0
  customAssetId?: string;
}

export type LevelStyle = 'openWorld' | 'roomChain';

export type CompleteCondition =
  | 'reachPortal'
  | 'collectAll'
  | 'defeatAll'
  | 'solvePuzzle'
  | 'collectKeys'
  | 'talkToNPC'
  | 'gatherBuddies'
  | 'completeCourse';

export type TemplateCategory = 'all' | 'worlds' | 'stories' | 'vehicles';

export type CritterAttitude = 'none' | 'teasing' | 'nervous' | 'grumpy';
export type CritterWarmTrigger = 'nearbyPower' | 'allBuddies' | 'flagSet';

export type MisfitAbilityId = 'skunkScent' | 'porcupineQuills' | 'moleSonar' | 'vultureSight';

export type PropPresetId =
  | 'tavern'
  | 'cottage'
  | 'dock'
  | 'signpost'
  | 'campfire'
  | 'craftingBench'
  | 'ramp'
  | 'checkpointArch'
  | 'savePlinth'
  | 'flightCube'
  | 'boostPad'
  | 'roadBarrier'
  | 'choppingLog'
  | 'pullLever'
  | 'pullRope'
  | 'bed'
  | 'earthMound'
  | 'gardenPatch'
  | 'leafPile';

export type CarPresetId =
  | 'trailBuggy'
  | 'rallyCoupe'
  | 'forestTruck'
  | 'vintageRoadster'
  | 'flintstones'
  | 'f1Racer'
  | 'sportCoupe'
  | 'motorbike';

export type DrivingPhysicsId =
  | 'arcadeDrift'
  | 'grippyRally'
  | 'offroadCrawler'
  | 'turboSport';

export type DriverTypeId = 'ranger' | 'stunt' | 'skunk' | 'bot';

export type DrivingCameraView = 'driverPov' | 'closeChase' | 'farChase';

export type GameplayMode = 'adventure' | 'buddies' | 'driving' | 'roguelike' | 'rpg';

export type RpgScenarioId =
  | 'medievalVillage'
  | 'jungleRuins'
  | 'deepWoodedForest'
  | 'stoneTemple'
  | 'coastalVillage'
  | 'interiorCottage'
  | 'interiorTavern'
  | 'interiorCave';

export type RpgLootMode = 'both' | 'traditional' | 'fannedCards';

export type RpgPathStyle =
  | 'weatheredStone'
  | 'ropeBridgeSlats'
  | 'mossyCobble'
  | 'woodPlankWalkway';

export interface RpgLevelConfig {
  scenario: RpgScenarioId;
  lootMode: RpgLootMode;
  pathStyle: RpgPathStyle;
  isInterior?: boolean;
  volumetricLanterns?: boolean;
  cameraZoom?: number;
}

export type BuildingShapeId =
  | 'wallCube'
  | 'wallCubeHalf'
  | 'halfWall'
  | 'pillar'
  | 'floorTile'
  | 'stairsStraight'
  | 'stairsSpiral'
  | 'archway'
  | 'windowWall'
  | 'trapdoor'
  | 'wallTorch'
  | 'roofAFrame'
  | 'roofSlope'
  | 'roofGable'
  | 'fence'
  | 'porchSteps'
  | 'beamLarge'
  | 'beamSmall'
  | 'plankTrim';

export type BuildingMaterialId =
  | 'hewnStone'
  | 'sandstone'
  | 'goldenSandstone'
  | 'randomCobble'
  | 'squareFlagstone'
  | 'crackedSlate'
  | 'dryStackStone'
  | 'masonryBrick'
  | 'unevenTudorBrick'
  | 'wattlePlaster'
  | 'roughTrowelStucco'
  | 'weatheredDaubPlaster'
  | 'packedDirt'
  | 'timberPlank'
  | 'roundLogs'
  | 'weatheredSlats'
  | 'thatchedStraw'
  | 'heatherThatch'
  | 'clayTile'
  | 'weatheredClayTile'
  | 'woodShingle'
  | 'rustedIron'
  | 'agedWhitewash'
  | 'blueScallopSlate'
  | 'mossyThatch'
  | 'mossyFieldstone'
  | 'cedarShingle';

export type RoofStyleId = 'thatched' | 'tiled' | 'shingled' | 'woodSlats';
export type BeamOrientation = 'horizontal' | 'vertical' | 'diag45' | 'diagNeg45';
export type FenceStyleId = 'picket' | 'rail' | 'medieval';

export interface BuildingBlockConfig {
  shape: BuildingShapeId;
  material: BuildingMaterialId;
  archStyle?: 'arched' | 'rectangular';
  windowStyle?: 'open' | 'barred' | 'shuttered' | 'paned';
  roofStyle?: RoofStyleId;
  roofMedievalTruss?: boolean;
  beamOrientation?: BeamOrientation;
  fenceStyle?: FenceStyleId;
  scaleX?: number;
  scaleY?: number;
  scaleZ?: number;
  /** Organic edge bevel, chamfer & stone-joint erosion intensity (0..1) */
  edgeWear?: number;
  requiresKey?: boolean;
}

export type DoorFrameShape = 'rectangular' | 'arched';
export type DoorLeafStyle = 'woodPlank' | 'rusticWood' | 'solidMetal' | 'ironBars' | 'jailCage';
export type DoorOpenMode = 'hingedSide' | 'doubleSplit' | 'sliding';
export type DoorSlotStyle = 'none' | 'peepSlot' | 'barredWindow';

export interface DoorConfig {
  frameShape: DoorFrameShape;
  leafStyle: DoorLeafStyle;
  openMode: DoorOpenMode;
  slotStyle: DoorSlotStyle;
  frameMaterial?: BuildingMaterialId;
  requiresKey?: boolean;
}

export interface WallColliderBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
  kind?: 'stoneWall' | 'caveRock' | 'castleWall' | 'pillar' | 'bulkhead';
}

export interface RoguelikeTorchAnchor {
  x: number;
  y: number;
  z: number;
  nx: number;
  nz: number;
  light: boolean;
}

export type RoguelikeScenarioKind =
  | 'ancientCrypt'
  | 'cyberpunkLab'
  | 'overgrownJungle'
  | 'volcanicAbyss'
  | 'frostCitadel'
  | 'sunkenTemple'
  | 'desertPyramid'
  | 'astralVoid';

export type DungeonWallStyle =
  | 'dampMasonry'
  | 'obsidianBasalt'
  | 'mossyRuins'
  | 'gildedCrypt'
  | 'crimsonCatacombs'
  | 'cyberPanels'
  | 'overgrownStone'
  | 'glacialIce'
  | 'sunkenCoral'
  | 'sandstoneHieroglyphs'
  | 'astralVoid';

export type DungeonFloorStyle =
  | 'flagstone'
  | 'checkerMarble'
  | 'crackedSlate'
  | 'emberBasalt'
  | 'mossyCobble'
  | 'cyberGrid'
  | 'jungleEarth'
  | 'frozenPermafrost'
  | 'abyssalSand'
  | 'desertSandstone'
  | 'cosmicTiles';

export type DungeonPropStyle =
  | 'cryptBarrels'
  | 'arcaneBraziers'
  | 'boneRelics'
  | 'gildedUrns'
  | 'cyberTerminals'
  | 'jungleMonoliths'
  | 'glacialCrystals'
  | 'coralRelics'
  | 'desertSarcophagi'
  | 'astralPylons';

export type DungeonTrapStyle =
  | 'ironSpikes'
  | 'emberPlates'
  | 'cursedRunes'
  | 'sawBlades'
  | 'laserTripwires'
  | 'poisonDartPillars'
  | 'fireGeysers'
  | 'frostSpikes'
  | 'acidPuddles'
  | 'whirlpoolVortex';

export interface DungeonStyleConfig {
  scenarioKind?: RoguelikeScenarioKind;
  wallStyle: DungeonWallStyle;
  floorStyle: DungeonFloorStyle;
  propStyle: DungeonPropStyle;
  trapStyle: DungeonTrapStyle;
  wallTint?: string;
  floorTint?: string;
  propTint?: string;
  trapTint?: string;
}

export type DungeonRoomRole = 'entrance' | 'combat' | 'treasure' | 'boss';

export interface DungeonRoomSpec {
  id: string;
  role: DungeonRoomRole;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  centerX: number;
  centerZ: number;
  gx: number;
  gz: number;
  gw: number;
  gd: number;
}

export interface RoguelikeConfig {
  scenarioKind?: RoguelikeScenarioKind;
  bossInterval: number;
  difficultyScale: number;
  relicChoicesPerFloor: number;
  trapDensity: number;
  startingMaxHealth: number;
  seedMode: 'random' | 'fixed';
  fixedSeed?: number;
  dungeonStyle?: DungeonStyleConfig;
}

export type RoguelikeRelicCategory = 'offense' | 'defense' | 'mobility' | 'arcane';
export type RoguelikeRelicRarity = 'common' | 'rare' | 'mythic';

export interface RoguelikeRelicDef {
  id: string;
  name: string;
  category: RoguelikeRelicCategory;
  rarity: RoguelikeRelicRarity;
  symbol: string;
  colorHex: string;
  shortEffect: string;
  description: string;
  maxStacks?: number;
  modifiers: {
    attackBonus?: number;
    maxHealthBonus?: number;
    healNow?: number;
    defenseBonus?: number;
    speedBonus?: number;
    lifestealOnKill?: number;
    thornsDamage?: number;
    coinBonusOnKill?: number;
    staminaRegenMult?: number;
    magicBoltBonus?: number;
    portalHeal?: number;
  };
}

export type VehicleWheelStyle =
  | 'standard'
  | 'thickMag'
  | 'offroadKnobby'
  | 'stoneRoller'
  | 'slick';

export type VehicleRoofStyle =
  | 'standard'
  | 'openTop'
  | 'sunroof'
  | 'rollCage';

export type VehicleWingStyle =
  | 'none'
  | 'gliderWings'
  | 'aeroFins'
  | 'jetWing';

export interface VehicleCustomSpec {
  bodyColor?: string;
  accentColor?: string;
  rimColor?: string;
  wheelStyle?: VehicleWheelStyle;
  wheelScale?: number;
  roofStyle?: VehicleRoofStyle;
  wingStyle?: VehicleWingStyle;
  hasSpoiler?: boolean;
  hasBullbar?: boolean;
  hasTwinExhaust?: boolean;
}

export interface DrivingConfig {
  carId: CarPresetId;
  physicsId: DrivingPhysicsId;
  driverId: DriverTypeId;
  cameraView?: DrivingCameraView;
  customVehicle?: VehicleCustomSpec;
}

export type EntitySection =
  | 'cast'
  | 'things'
  | 'hazards'
  | 'puzzles'
  | 'scenery'
  | 'markers';

export type EntityKind =
  | 'hero'
  | 'npc'
  | 'baddie'
  | 'treasure'
  | 'key'
  | 'door'
  | 'pickup'
  | 'trap'
  | 'spawner'
  | 'puzzle'
  | 'prop'
  | 'scenery'
  | 'platform'
  | 'sign'
  | 'light'
  | 'fxEmitter'
  | 'portal'
  | 'checkpoint';

export type FxEmitterCategory =
  | 'classic'
  | 'customMesh'
  | 'burstArc'
  | 'weather'
  | 'critter'
  | 'arcane'
  | 'combat'
  | 'magic'
  | 'environment';

export type FxEmitterPresetId =
  | 'smoke'
  | 'fire'
  | 'sparks'
  | 'magic'
  | 'dust'
  | 'fallingLeaves'
  | 'waterSplash'
  | 'lightning'
  | 'rain'
  | 'snow'
  | 'fog'
  | 'bees'
  | 'flies'
  | 'butterflies'
  | 'dragonflies'
  | 'moths'
  | 'fireflies'
  | 'birds'
  | 'dimensionalPortal'
  | 'arcaneSigil'
  | 'crystalEruption'
  | 'energyPillar'
  | 'voidVortex'
  | 'meteorStrike'
  | 'combatSparks'
  | 'horseGallopDust'
  | 'coffeeSteam'
  | 'dragonFireBreath'
  | 'iceSpellCast'
  | 'electricSpellCast'
  | 'waterSpellCast'
  | 'poisonBadSmellCloud'
  | 'magicSparkleDust'
  | 'beesHive'
  | 'healGlowRing'
  | 'swordTrail'
  | 'bloodMagicHit'
  | 'dandelionFluff'
  | 'cherryBlossoms'
  | 'clouds'
  | 'starfield'
  | 'shootingStars'
  | 'whirlpool'
  | 'waterfall'
  | 'iceShards'
  | 'plasmaRay'
  | 'frostMist'
  | 'beesChasing'
  | 'forestSpores'
  | 'walkingDust'
  | 'auroraWisps'
  | 'fireball'
  | 'flamePillar'
  | 'iceLances'
  | 'rockSpikes'
  | 'arcaneMissiles'
  | 'spiritBlades';

export type BirdFlightPattern = 'wander' | 'vFormation' | 'flock' | 'circle';
export type BirdFlightMode = 'random' | 'directional';
export type FxEmitterSocket =
  | 'none'
  | 'rightPalm'
  | 'leftPalm'
  | 'head'
  | 'feet'
  | 'weaponTip'
  | 'ground';

export interface FxEmitterConfig {
  enabled: boolean;
  preset: FxEmitterPresetId;
  /** Vertical offset above terrain in world units */
  elevationY: number;
  /** Hard per-emitter pool cap for performance */
  maxParticles: number;

  // Precision local placement, aim & socket hints
  offsetX?: number;
  offsetZ?: number;
  emitYaw?: number; // degrees -180..180
  emitPitch?: number; // degrees -90..90
  attachSocket?: FxEmitterSocket;

  // Timing & emission envelope (seconds; emitDuration 0 = continuous)
  startDelay?: number;
  emitDuration?: number;
  cyclePause?: number;

  // Classic & shared ballistic controls
  spawnRate: number;
  lifetime: number;
  startSize: number;
  endSize: number;
  startColor: string;
  endColor: string;
  emissiveIntensity: number;
  speed: number;
  spreadAngle: number; // degrees 0..180
  gravity: number; // negative = pulls down, positive = buoyancy up
  turbulence: number;
  fadeIn: number; // 0..0.5 normalized life fraction
  fadeOut: number; // 0..0.8 normalized life fraction

  // Custom-object particle controls (Falling Leaves, Petals, Dandelion, Shards)
  customMeshAssetId?: string;
  fallSpeed: number;
  windDrift: number;
  swayAmplitude: number;
  swayFrequency: number;
  tumbleSpeed: number;
  scaleVariation: number;

  // Burst & Splash controls
  burstCount: number;
  burstInterval: number; // 0 = manual trigger only, >0 = repeating seconds
  splashSize: number;

  // Lightning arc controls
  boltLength: number;
  targetOffset: [number, number, number];
  branchAmount: number; // 0..1
  jitterAmount: number;
  boltThickness: number;
  flickerRate: number; // flashes per second

  // Weather / Atmosphere controls
  density: number;
  windAngle: number; // degrees 0..360
  areaRadius: number;
  areaHeight: number;

  // Living / Critter swarm & bird controls
  critterCount: number;
  roamRadius: number;
  moveSpeed: number;
  erraticness: number;
  flutterSpeed: number;
  /** Wing flap sweep angle in degrees (0..85) */
  wingFlapAmplitude?: number;
  critterSize: number;
  glowEnabled: boolean;
  /** Bird flock pattern */
  flightPattern?: BirdFlightPattern;
  /** Bird random local roam vs directional fly-by */
  flightMode?: BirdFlightMode;
  /** Directional flight heading in degrees (0..360) */
  flightHeading?: number;
  /** Whether birds occasionally descend and land on the ground */
  landingEnabled?: boolean;
  /** Probability/frequency of landing (0..1) */
  landingFrequency?: number;
  seed?: number;
}

export type CanopyCrownSilhouette = 'dome' | 'umbrella' | 'cypress' | 'tiered' | 'windswept';
export type CanopyTargetTrees = 'matching' | 'broadleaf' | 'oak' | 'all' | 'placedOnly';
export type TreeSpeciesType = 'oak' | 'conifer' | 'birch' | 'fantasy' | 'custom';
export type TreeBarkStyle =
  | 'oak'
  | 'plated'
  | 'craggyRidge'
  | 'timberSplits'
  | 'pine'
  | 'birch'
  | 'rough'
  | 'painterly'
  | 'textural'
  | 'cartoony'
  | 'knotty'
  | 'fantasy';
export type ConiferShapeStyle = 'classic' | 'spire' | 'snowDroop' | 'flatBough' | 'weeping';
export type FeatureFrequency = 'none' | 'some' | 'lots' | 'all';
export type FruitDistributionMode = 'outerCrown' | 'underCanopy' | 'hanging';
export type FoliageTextureStyle =
  | 'cleanBase'
  | 'painted'
  | 'clustered'
  | 'softBrush'
  | 'crispStylized';
export type CanopyBasePattern = 'smooth' | 'grain' | 'noise' | 'dappled';
export type CanopyBaseGradientScope = 'whole' | 'perPuff' | 'both';
export type CanopyLeafShape = 'basic' | 'oak' | 'maple' | 'triple';
export type LeafSeasonPresetId =
  | 'custom'
  | 'spring'
  | 'summer'
  | 'earlyFall'
  | 'peakAutumn'
  | 'winter'
  | 'blossom'
  | 'mystic';

export type TreeGeneratorMode = 'stylized' | 'ezTree';
export type EzTreeLeafStyle = 'oak' | 'ash' | 'aspen' | 'pine';
export type EzTreeBillboardMode = 'single' | 'double';
export type EzTreeFoliageMode = 'leafCards' | 'canopyPuffs' | 'both';
export type EzTreeGrowthType = 'deciduous' | 'evergreen';

export interface EzTreeParams {
  growthType: EzTreeGrowthType;
  /** Branch recursion depth beyond trunk (1..3 -> up to 4 generations total) */
  levels: number;
  /** Child branches spawned at parent levels [trunk->1, lvl1->2, lvl2->3] */
  children: [number, number, number];
  /** Split angle in degrees from parent tangent per level */
  angle: [number, number, number];
  /** Where along parent branch child limbs begin spawning (0..0.9) */
  start: [number, number, number];
  /** Organic directional gnarl/wobble per level [trunk, l1, l2, l3] */
  gnarliness: [number, number, number, number];
  /** Segment chain length in meters (pre-scale) per level [trunk, l1, l2, l3] */
  length: [number, number, number, number];
  /** Radius ratio / trunk base radius per level [trunk, l1, l2, l3] */
  radius: [number, number, number, number];
  /** End taper (0.1..0.98) per level [trunk, l1, l2, l3] */
  taper: [number, number, number, number];
  /** Spiral helical twist (-0.6..0.6) per level [trunk, l1, l2, l3] */
  twist: [number, number, number, number];
  /** Growth tropism direction [x, y, z] */
  forceDirection: [number, number, number];
  /** Growth pull strength (-0.16..0.16): negative droops (weeping), positive reaches skyward */
  forceStrength: number;
  /** Active preset id for UI highlighting */
  presetId?: string;
  /** Foliage rendering mode on top of EZ-Tree branch skeleton */
  foliageMode: EzTreeFoliageMode;
  leavesEnabled: boolean;
  leafStyle: EzTreeLeafStyle;
  billboard: EzTreeBillboardMode;
  /** Number of leaf cards distributed along each terminal branch */
  leafCount: number;
  /** Leaf card world size (0.3..2.6m) */
  leafSize: number;
  /** Maximum leaf tilt spread in degrees (10..85) */
  leafAngle: number;
  /** Starting fraction along terminal branch where leaves sprout (0..0.85) */
  leafStart: number;
  /** Alpha cutout threshold (0.15..0.72) */
  leafAlphaTest: number;
  /** Base leaf tint hex */
  leafTint: string;
}

export type BotwLeafSpecies = 'oak' | 'birch' | 'maple' | 'blossom' | 'willow' | 'pine';

export type TreeMossPlacement =
  | 'base'
  | 'lowerTrunk'
  | 'shadedSide'
  | 'fullTrunk'
  | 'trunkAndBranches'
  | 'branches';

export interface TreeMossConfig {
  enabled?: boolean;
  mode?: FeatureFrequency;
  /** Fraction of trees receiving moss (0..1) */
  treeChance?: number;
  placement?: TreeMossPlacement;
  /** 3D moss cushion thickness / protrusion (0.15..2.0) */
  thickness?: number;
  /** Coverage density across the target zone (0.15..1.0) */
  density?: number;
  /** Trunk climb height fraction (0.15..1.0) */
  heightReach?: number;
  /** Velvet moss color hex */
  color?: string;
  /** Preferred compass side in degrees for 'shadedSide' placement (0..360) */
  sideAngleDeg?: number;
}

export interface StylizedCanopyConfig {
  enabled: boolean;
  targetTrees: CanopyTargetTrees;
  /** Active tree species profile edited in Tree Studio */
  treeType?: TreeSpeciesType;
  /** Procedural geometry architecture: classic Stylized Canopy or EZ-Tree recursive branching */
  treeGeneratorMode?: TreeGeneratorMode;
  /** Full recursive EZ-Tree branch & leaf-cluster parameters when treeGeneratorMode === 'ezTree' */
  ezTree?: EzTreeParams;
  /** User-renameable label when treeType === 'custom' */
  customTypeName?: string;
  /** Optional per-species saved profiles so Oak, Conifer, Birch, Fantasy & Custom persist independently */
  speciesProfiles?: Partial<Record<TreeSpeciesType, Omit<StylizedCanopyConfig, 'speciesProfiles'>>>;

  /** Imported stylized sphere treetop GLB asset ID (optional; uses sculpted puff fallback) */
  canopyAssetId?: string;
  /** Optional custom trunk GLB asset ID (uses procedural organic trunk when omitted) */
  trunkAssetId?: string;
  /** Master deterministic seed for unique per-tree variation */
  seed: number;

  // --- TREE BASE MAKER: Bark, Trunk & Branches ---
  barkStyle?: TreeBarkStyle;
  barkColor: string;
  /** Uneven vertical bark highlight lines just lighter than barkColor (0..1) */
  barkLineIntensity?: number;
  /** Density of vertical bark lines (0.4..2.0) */
  barkLineDensity?: number;
  /** Bark bump/normal depth from bark texture (0..1) */
  barkBumpStrength?: number;

  trunkHeight: number;
  trunkThickness: number;
  /** Overall monument / tree scale multiplier inside Tree Maker (0.5..5.5, ideal for giant hero oaks) */
  treeScale?: number;
  /** Top-to-bottom taper ratio (0.15..0.85) */
  trunkTaper?: number;
  trunkLean: number;
  /** Per-tree organic variety in height, girth, twist, and bend (0..1) */
  trunkVariety?: number;

  /** Separate Major Canopy-Mount Branches */
  majorBranchCount?: number; // 0..7
  majorBranchLength?: number; // 0.4..2.8
  majorBranchThickness?: number; // 0.3..1.8
  /** Taper from base to tip (0 = thick blunt limbs, 1 = tapers to a fine point) */
  majorBranchTaper?: number; // 0..1
  majorBranchSpread?: number; // 0.2..1.4 (outward angle)
  majorBranchUpward?: number; // -0.3..1.0 (upward lift for obvious treetop cradle)
  /** Bidirectional droop: -1 = curves upward, 0 = neutral center, +1 = droops downward */
  majorBranchDroop?: number; // -1..1

  /** Gnarl & Knots (Oak, Fantasy, Custom) */
  gnarlAmount?: number; // 0..1
  /** Organic bark dents, crevices & twisted irregularities across trunk, branches & roots (0..1) */
  trunkNoise?: number; // 0..1
  /** Organic trunk bend curve mode: straight, simple arc, straightening S-curve, or helical twist */
  trunkBendStyle?: 'auto' | 'straight' | 'arc' | 'scurve' | 'twist';
  /** Controls forest archetype & scale uniformity (0 = similar, 1 = wild random variety) */
  forestRandomness?: number; // 0..1

  /** Owl Hollow Hole (Oak, Fantasy, Custom) */
  hollowMode?: FeatureFrequency;
  hollowHeight?: number; // 0.2..0.8 fraction of trunk height
  hollowSize?: number; // 0.4..2.8
  hollowRimThickness?: number; // 0.25..1.8 (multiplier on bulbous knot collar thickness)
  /** Special hero-tree opt-in: cuts open the trunk doorway & meshes a walk-in/fly-in hollow owl den chamber */
  hollowEnterable?: boolean;

  /** Curved Ground-Entering Roots (Oak, Fantasy, Custom) */
  rootMode?: FeatureFrequency;
  rootCount?: number; // 2..9
  /** How high the root collar starts on the trunk (-0.45..1.1m; negative/low lets roots sit partially underground) */
  rootBaseHeight?: number;
  /** How far roots grow away from the trunk before curving down into the ground (0.5..3.2m) */
  rootReach?: number;
  rootArchHeight?: number; // 0.0..1.1
  rootThickness?: number; // 0.4..1.8
  rootRandomness?: number; // 0..1

  /** Tree Moss Painter (3D velvety cushions across roots, trunk, shaded side & branches) */
  mossMode?: FeatureFrequency;
  /** Explicit probability (0..1) of trees receiving moss when mossMode is enabled */
  mossTreeChance?: number;
  /** Where on the tree moss grows */
  mossPlacement?: TreeMossPlacement;
  /** 3D cushion thickness / protrusion depth (0.15..2.0) */
  mossThickness?: number;
  /** Patch coverage density across the chosen placement zone (0.15..1.0) */
  mossDensity?: number;
  /** How high up the trunk moss climbs (0.15..1.0 fraction of trunk height) */
  mossHeightReach?: number;
  /** Base velvet moss tint color */
  mossColor?: string;
  /** Preferred compass side in degrees when placement === 'shadedSide' (0..360) */
  mossSideAngleDeg?: number;

  // --- CANOPY: Oak / Fantasy / Custom Clustering ---
  minPuffs: number;
  maxPuffs: number;
  silhouette: CanopyCrownSilhouette;
  clusterSpread: number;
  overlapTightness: number;
  verticalSpread: number;
  /** Preference to distribute smaller canopies onto prominent main branches (0 = central mass, 1 = branch crowns) */
  canopyBranchAttach?: number;
  /** Relative size of main-branch canopies compared to the primary central crown (0.4..0.95) */
  branchCanopyScale?: number;

  // Height & reshaping
  canopyHeight: number;
  heightVariation: number;
  basePuffSize: number;
  sizeVariation: number;
  squishY: number;
  ovalnessXZ: number;
  squishVariation: number;
  tiltAmount: number; // degrees 0..45

  /** Oak & Custom foliage texture style & texture-guided bump/normal intensity */
  foliageTextureStyle?: FoliageTextureStyle;
  foliageBaseColor?: string;
  /** Uses the foliage texture itself as a bump/normal guide (0..1) */
  foliageBumpStrength?: number;

  /** Leaf-free Canopy Base procedural grain/noise & top-to-bottom vertical gradient */
  canopyBasePattern?: CanopyBasePattern;
  canopyBaseGrainStrength?: number; // 0..1
  canopyBaseGrainScale?: number; // 0.4..3.0
  /** Organic billowing silhouette sculpt / lobe irregularity on canopy masses (0..1) */
  canopyNoise?: number; // 0..1
  canopyBaseTopColor?: string;
  canopyBaseBottomColor?: string;
  canopyBaseGradientStrength?: number; // 0..1
  canopyBaseGradientScope?: CanopyBaseGradientScope;

  /** 3D Contour-Following Canopy Leaves (added separately over the canopy base, like fruit) */
  canopyLeavesEnabled?: boolean;
  canopyLeafShape?: CanopyLeafShape;
  canopyLeafSeason?: LeafSeasonPresetId;
  canopyLeafColor?: string;
  canopyLeafCount?: number; // 20..650
  canopyLeafSize?: number; // 0.14..0.75m
  /** 0 = perfectly uniform size, 1 = wide organic randomness */
  canopyLeafSizeRandomness?: number; // 0..1
  /** Per-leaf hue spread in degrees (0..90) */
  canopyLeafHueSpread?: number; // 0..90
  /** Per-leaf brightness / lightness scatter (0..0.45) */
  canopyLeafValueSpread?: number; // 0..0.45
  /** Outward 3D lift outside the canopy base contour (0..0.42m) */
  canopyLeafSurfaceOffset?: number; // 0..0.42
  /** 0 = smoothly hugs canopy contour, 1 = fluttery outward 3D tilt */
  canopyLeafTiltRandomness?: number; // 0..1
  /** Leaf flutter response to scene wind & weather (0..2.2) */
  canopyLeafWindFlutter?: number; // 0..2.2

  /** Breath of the Wild / Ghibli Normal-Transferred Leaf Shell (replaces solid canopy spheres with a sculptural leaf cluster shell) */
  botwLeafShellEnabled?: boolean;
  /** Leaf silhouette species for the BotW Leaf Shell */
  botwLeafSpecies?: BotwLeafSpecies;
  /** Number of multi-leaf cluster cards wrapping the invisible oval layout (80..520) */
  botwLeafCount?: number;
  /** World diameter of each multi-leaf cluster card in meters (0.25..1.45) */
  botwLeafSize?: number;
  /** Individual leaf scale inside each BotW cluster card (0.35..1.5); smaller packs more fine leaves per cluster for dense delicate foliage */
  botwIndividualLeafSize?: number;
  /** 0 = lies flat/tangent along the invisible oval contour, 1 = bristles outward perpendicularly */
  botwLeafPerpendicular?: number;
  /** Angular chaos, tilt jitter & radial scatter between neighboring leaf clusters (0..1) */
  botwLeafRandomness?: number;
  /** Normal transfer blend: 0 = crisp card normals, 1 = 100% smooth BotW invisible-oval shell normals */
  botwLeafNormalBlend?: number;
  /** Optional recessed dark shaded inner core tucked inside the ovals to prevent empty sky pinholes */
  botwInnerCoreEnabled?: boolean;
  /** Relative scale of the recessed inner shade core (0.42..0.82) */
  botwInnerCoreScale?: number;

  // --- CANOPY: Conifer / Pine Layered Wind-Swaying Boughs ---
  coniferTiers?: number; // 3..11
  /** Amount of sculpted painted frond-leaves around the circumference of each tier (3..16) */
  coniferLeavesPerTier?: number;
  coniferShape?: ConiferShapeStyle;
  /** Spreads tiers further apart upward so wood trunk shows between layers (0..1) */
  coniferScarcity?: number;
  /** Leaf spread / droop angle (-1.0 nearly vertical upward .. 0 horizontal .. +1.0 steep downward droop) */
  coniferDroop?: number;
  coniferWidth?: number; // 0.6..2.4
  /** Per-tier vertical gradient from top to bottom of each individual layer */
  coniferTopColor?: string;
  coniferBottomColor?: string;
  coniferGradientStrength?: number; // 0..1
  /** Whole-tree vertical gradient across all tiers from crown top to lowest tier bottom */
  coniferWholeTopColor?: string;
  coniferWholeBottomColor?: string;
  coniferWholeGradientStrength?: number; // 0..1

  // --- CANOPY: Birch Fine Tapered Branches & Clustered Leaf Sprigs ---
  birchTwigDensity?: number; // 0.3..2.0
  birchLeafDensity?: number; // 0.3..2.0
  birchLeafSize?: number; // 0.5..2.0
  birchBranchDroop?: number; // 0..1.0
  birchLeafColor?: string;

  // --- FRUIT (Oak, Fantasy & Custom) ---
  fruitEnabled?: boolean;
  /** Optional uploaded .GLB model for fruit; defaults to stylized 3D spheres */
  fruitAssetId?: string;
  fruitCount?: number; // 0..32
  fruitSize?: number; // 0.08..0.48
  fruitColor?: string;
  fruitDistribution?: FruitDistributionMode;
  fruitGlow?: number; // 0..1.5 (great for Fantasy lantern fruit!)

  // --- COLOR: Hue, Saturation & Value ---
  hueShift: number; // degrees -180..180
  hueVariation: number; // degrees 0..90
  saturationShift: number; // -0.8..0.8
  valueShift: number; // -0.5..0.5
  valueVariation: number; // 0..0.35
  sunCrownGradient: number; // 0..0.6

  // Atmosphere
  windSway: number; // 0..2

  // Optional Custom Seamless Texture Overrides (directly editable in Tree Studio or Texture Studio)
  barkTexture?: SurfaceTextureSettings;
  canopyTexture?: SurfaceTextureSettings;
  fruitTexture?: SurfaceTextureSettings;
  /** Hand-painted 3D vertex color & hue-shift strokes applied onto tree leaves and branches */
  vertexPaintStrokes?: VertexPaintStroke[];
}


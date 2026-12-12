// Universal Motion Studio, Rigging & Animation Types

export type CustomClipSlot =
  | 'idle'
  | 'walk'
  | 'run'
  | 'jump'
  | 'swim'
  | 'rideHorse'
  | 'attack'
  | 'interact'
  | 'sit'
  | 'hold'
  | 'swing'
  | 'throw'
  | 'sleep'
  | 'fishing'
  | 'fishingCast'
  | 'fishingBite'
  | 'fishingReel'
  | 'lift'
  | 'pull'
  | 'push'
  | 'dig'
  | 'climbVertical'
  | 'climbStairs'
  | 'crouch'
  | 'sneak'
  | 'stab'
  | 'bowPull'
  | 'hug'
  | 'punch'
  | 'kick'
  // Hero defense, combat reactions & celebration
  | 'block'
  | 'parry'
  | 'knockdown'
  | 'getUp'
  | 'hurt'
  | 'die'
  | 'celebrate'
  | 'wave'
  | 'dance'
  // NPC & Buddy expressions / misfit skills
  | 'talk'
  | 'laugh'
  | 'cheer'
  | 'shy'
  | 'grumpy'
  | 'misfitPower'
  // Storybook Village Daily Life, Chores, Comforts & Seasonal Activities
  | 'sweep'
  | 'rake'
  | 'hoe'
  | 'waterGarden'
  | 'forage'
  | 'tinker'
  | 'eat'
  | 'drink'
  | 'sitObserve'
  | 'bask'
  | 'stretchYawn'
  | 'sitNodOff'
  | 'wakeUp'
  | 'lookAround'
  | 'warmUp'
  | 'listenNod'
  | 'greetBow'
  | 'chopWood'
  | 'gatherWood'
  | 'iceSkate'
  | 'throwSnowball'
  | 'pickFruit'
  // Enemies, Flyers & Bosses (windup clues, attacks, reactions & death)
  | 'fly'
  | 'windup_headSway3'
  | 'windup_footMarch'
  | 'windup_wingFlare'
  | 'windup_crouchPounce'
  | 'fireBreath'
  | 'iceBreath'
  | 'waterJet'
  | 'electricShock'
  | 'poisonSpit'
  | 'shadowBeam'
  | 'solarBeam'
  | 'groundPound'
  | 'clawSlash'
  | 'tailSmash'
  | 'chargeGore'
  | 'sonicRoar'
  | 'stagger'
  | 'dying';

export type MotionActorCategory = 'hero' | 'npc' | 'buddy' | 'enemy';

export type MotionRigArchetype = 'humanoid' | 'critter' | 'quadruped' | 'baddie';

export type MotionEventKind =
  | 'windupLock'
  | 'impactStart'
  | 'impactEnd'
  | 'footstep'
  | 'grounded'
  | 'impact'
  | 'recover'
  | 'collapse'
  | 'custom';

export interface MotionEventMarker {
  id: string;
  time: number; // normalized [0, 1]
  kind: MotionEventKind;
  label?: string;
}

export type MotionFitWarningCode =
  | 'tooLong'
  | 'tooShort'
  | 'floorClip'
  | 'extremeAngle'
  | 'boneMismatch'
  | 'missingOptionalPart'
  | 'loopSeamJump';

export interface MotionFitWarning {
  code: MotionFitWarningCode;
  severity: 'info' | 'caution';
  message: string;
}

export interface MotionFitReport {
  status: 'safe' | 'caution';
  warnings: MotionFitWarning[];
  matchedBoneCount: number;
  totalPresetBones: number;
  loopSeamDeg: number;
}

export type CreatureBodyId =
  | 'Skunk'
  | 'Porcupine'
  | 'Mole Rat'
  | 'Vulture'
  | 'Duckling'
  | 'Squirrel'
  | 'Badger'
  | 'Owl';

export type MotionActorTarget =
  | { kind: 'standardHumanoid'; category: 'hero'; label: string }
  | { kind: 'builtInHero'; category: 'hero'; label: string }
  | { kind: 'customAsset'; category: MotionActorCategory; assetId: string; label: string }
  | { kind: 'proceduralNpc'; category: 'npc'; entityId?: string; label: string }
  | { kind: 'buddyCritter'; category: 'buddy'; creatureType: CreatureBodyId; entityId?: string; label: string }
  | { kind: 'proceduralBaddie'; category: 'enemy'; variant: 'ground' | 'flyer' | 'boss'; entityId?: string; label: string }
  | { kind: 'monsterBlueprint'; category: 'enemy'; monsterId: string; entityId?: string; label: string };

export type MotionAssignmentScope =
  | 'heroDefault'
  | 'npcDefault'
  | 'buddyDefault'
  | 'baddieDefault'
  | 'monsterBlueprint'
  | 'entityOverride'
  | 'customAsset'
  | 'allCharacters';

export type RigBoneRole =
  | 'hips'
  | 'spine'
  | 'chest'
  | 'neck'
  | 'head'
  | 'leftShoulder'
  | 'leftUpperArm'
  | 'leftLowerArm'
  | 'leftHand'
  | 'rightShoulder'
  | 'rightUpperArm'
  | 'rightLowerArm'
  | 'rightHand'
  | 'leftUpperLeg'
  | 'leftLowerLeg'
  | 'leftFoot'
  | 'rightUpperLeg'
  | 'rightLowerLeg'
  | 'rightFoot';

export type RigAnimationMode = 'auto' | 'clips' | 'procedural';

export type RigSwingAxis = 'auto' | 'x' | '-x' | 'y' | '-y' | 'z' | '-z';

export interface SlotMotionTuning {
  speedMultiplier: number;
  strideLength: number;
  kneeBend: number;
  armSwing: number;
  armSideOffsetDeg: number;
  bounce: number;
  torsoLean: number;
}

export interface CustomRigSettings {
  mode: RigAnimationMode;
  boneMap: Partial<Record<RigBoneRole, string>>;
  invertedRoles?: Partial<Record<RigBoneRole, boolean>>;
  limbSwingAxis: RigSwingAxis;
  armRelaxAngle: number;
  armSpreadAngle: number;
  idleArmSpreadAngle: number;
  mirrorArmRelax: boolean;
  mirrorLimbSwing: boolean;
  motionStrength: number;
  headMotion: number;
  facingOffsetDeg: number;
  armRelaxAutoVersion?: number;
  /** Default hand grip curl (0 = open .. 1 = closed) when not actively holding a prop or swinging */
  defaultHandGrip?: number;
  slotTuning?: Partial<Record<CustomClipSlot, Partial<SlotMotionTuning>>>;
}

export type MotionEasing = 'linear' | 'smooth' | 'easeIn' | 'easeOut' | 'elastic';

/** Character-space Euler delta angles [rxDeg, ryDeg, rzDeg] relative to a bone's rest pose */
export type BonePoseAngles = [number, number, number];

export type HandGesturePresetId =
  | 'open'
  | 'relaxed'
  | 'grip'
  | 'fist'
  | 'thumbsUp'
  | 'point';

export interface HandPoseState {
  /** Hand / fingers bend (0 = open palm straight, 0.2 = relaxed, 0.78 = object grip, 1 = tight fist) */
  fingerBend: number;
  /** Independent thumb bend / opposition (0 = extended out / thumbs up .. 1 = locked across fingers) */
  thumbBend: number;
  /** Optional independent pointer/index finger bend (0 = pointing straight .. 1 = curled). Defaults to fingerBend. */
  indexBend?: number;
  /** Optional named gesture preset tag for UI selection state */
  preset?: HandGesturePresetId;
}

export interface KeyframeHandPoses {
  right?: HandPoseState;
  left?: HandPoseState;
}

export interface CustomPoseKeyframe {
  id: string;
  /** Normalized timeline position in [0, 1] */
  time: number;
  /** Map of boneName -> [rxDeg, ryDeg, rzDeg] character-space delta angles */
  bones: Record<string, BonePoseAngles>;
  /** Optional vertical hips bounce offset in model units */
  hipsOffsetY?: number;
  /** Optional per-hand sculpted grip & gesture pose keyed at this timeline point */
  handPoses?: KeyframeHandPoses;
  /** Optional per-segment easing override from this keyframe to the next */
  easing?: MotionEasing;
}

export type MotionLibraryCategory =
  | 'travel'
  | 'combat'
  | 'working'
  | 'pleasure'
  | 'social'
  | 'custom';

export interface MotionLibraryCategoryMeta {
  id: MotionLibraryCategory;
  label: string;
  accent: string;
  description: string;
}

export const MOTION_LIBRARY_CATEGORIES: MotionLibraryCategoryMeta[] = [
  { id: 'travel', label: 'Travel', accent: '#3B82F6', description: 'Walk, run, sprint, sneak, climb, swim, jump, skate' },
  { id: 'combat', label: 'Combat', accent: '#F2545B', description: 'Attacks, punches, kicks, bow draw, dodge, block, hit, defeat' },
  { id: 'working', label: 'Working', accent: '#F59E0B', description: 'Chop wood, dig, sweep, rake, water, harvest, lift, craft' },
  { id: 'pleasure', label: 'Pleasure', accent: '#20B46A', description: 'Drink, eat, sit, fish, dance, cheer, bask, sleep, snowballs' },
  { id: 'social', label: 'Social', accent: '#A855F7', description: 'Wave, talk, listen, greet, hug, laugh, look around, idle' },
  { id: 'custom', label: 'Uncategorized', accent: '#06B6D4', description: 'Uncategorized Mixamo imports and custom studio creations' },
];

export interface CustomMotionPreset {
  id: string;
  name: string;
  slot: CustomClipSlot;
  /** Visual browser category for organizing motions (Travel, Combat, Working, Pleasure, Social, Custom) */
  category?: MotionLibraryCategory;
  duration: number;
  loop: boolean;
  autoCloseLoop?: boolean;
  easing: MotionEasing;
  keyframes: CustomPoseKeyframe[];
  updatedAt: string;
  /** Optional Universal Motion Studio provenance & retargeting metadata */
  actorCategory?: MotionActorCategory;
  rigArchetype?: MotionRigArchetype;
  hipsHeightRef?: number;
  /** Canonical arm rest angle (deg from straight down -Y) used when retargeting; 0 = arms hanging straight down */
  canonicalArmRestDeg?: number;
  /** Smooth fade-in duration (seconds) when blending into this motion from idle/walk */
  blendInSec?: number;
  /** Smooth fade-out duration (seconds) when returning to idle/walk */
  blendOutSec?: number;
  /** Whether this motion can cleanly layer over walking/running legs (upper-body mask) */
  upperBodyFriendly?: boolean;
  /** Optional searchable tags */
  tags?: string[];
  sourcePresetId?: string;
  sourceType?: 'builtin' | 'custom' | 'ai' | 'mixamo';
  events?: MotionEventMarker[];
  /** Optional saved prop placement & grip override tuned for this specific motion */
  propPlacement?: import('./inventory').PropGripTransform & { heldObjectId?: string };
}

export interface SavedPosePreset {
  id: string;
  name: string;
  /** Map of boneName -> [rxDeg, ryDeg, rzDeg] character-space delta angles */
  bones: Record<string, BonePoseAngles>;
  /** Vertical hips bounce offset in model units */
  hipsOffsetY: number;
  /** Optional per-hand sculpted grip & gesture pose saved with this pose */
  handPoses?: KeyframeHandPoses;
  /** Captured studio 3D thumbnail data URL */
  thumbnailDataUrl?: string;
  createdAt: string;
}

export type HeldHandKind = 'none' | 'right' | 'left' | 'both';

export interface LogicChainStep {
  id: string;
  slot: CustomClipSlot;
  label: string;
  /** Optional specific CustomMotionPreset ID (e.g. Mixamo clip or custom library motion) */
  presetId?: string;
  durationSec: number;
  /** Crossfade blend duration transitioning OUT of this step into the next step (seconds) */
  transitionBlendSec: number;
  /** Optional free-hand wave overlay during this step (respects held-hand rule) */
  waveOverlay?: boolean;
  /** Held hand constraint applied during this step ('none' | 'right' | 'left' | 'both') */
  heldHand?: HeldHandKind;
  /** Play only on upper body so lower-body walk/run stride continues cleanly */
  upperBodyOnly?: boolean;
}

/** Reusable multi-step chained motion sequence saved into a project library */
export interface MotionSequencePreset {
  id: string;
  name: string;
  description: string;
  category: MotionLibraryCategory;
  steps: LogicChainStep[];
  /** If true, sequence loops continuously; if false, plays once then blends back to idle/walk */
  loopSequence?: boolean;
  updatedAt: string;
}

/** Portable JSON motion pack format for exporting/importing curated motion libraries */
export interface MotionPackExport {
  version: 1;
  packName: string;
  exportedAt: string;
  presets: CustomMotionPreset[];
  sequences?: MotionSequencePreset[];
}

export type ContextualMotionTrigger =
  | 'defaultUse'
  | 'nearStump'
  | 'nearTree'
  | 'nearEnemy'
  | 'nearWater'
  | 'fishingCast'
  | 'fishingWait'
  | 'fishingBite'
  | 'fishingReel'
  | 'nearInteractiveProp'
  | 'moving';

export interface ContextualObjectMotionBinding {
  id: string;
  /** Inventory item id (e.g. 'fishing_pole', 'wood_axe') or tool/heldObject key (e.g. 'fishingPole', 'axe') */
  objectKey: string;
  objectLabel: string;
  context: ContextualMotionTrigger;
  slot: CustomClipSlot;
  /** Optional custom or Mixamo preset ID to play for this exact object + context */
  presetId?: string;
  notes?: string;
  updatedAt: string;
}

import * as THREE from 'three';
import type {
  CharacterBellyPatchShape,
  CharacterMaterialFinish,
  CharacterSurfaceCoatConfig,
  CreatureExpressionMood,
  MonsterAbilityId,
  MonsterAttackType,
  MonsterBeakConfig,
  MonsterBlueprint,
  MonsterBrowRidgeConfig,
  MonsterEarsConfig,
  MonsterEyebrowsConfig,
  MonsterEyesConfig,
  MonsterHornsConfig,
  MonsterLegPairConfig,
  MonsterMouthConfig,
  MonsterMuzzleConfig,
  MonsterNoseConfig,
  MonsterPartKey,
  MonsterSegmentProfile,
  MonsterSpikesConfig,
  MonsterTeethConfig,
  MonsterWingsConfig,
  VertexPaintStroke,
} from '../../types/maker';

export type QuadrupedAnimState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'fly'
  | 'windup'
  | 'strike'
  | 'stagger'
  | 'dying'
  | 'celebrate';

export interface MonsterSegmentGuideRing {
  center: [number, number, number];
  axis: [number, number, number];
  rx: number;
  rz: number;
}

export interface MonsterSegmentGuide {
  partKey: MonsterPartKey;
  boneIndex: number;
  rings: MonsterSegmentGuideRing[];
  spine: [number, number, number][];
}

export interface MonsterEyelidRig {
  node: THREE.Group;
  minOpenRad: number;
  maxCloseRad: number;
  restClosedFrac: number;
}

export interface MonsterEarRig {
  side: -1 | 1;
  pivot: THREE.Group;
  baseRotX: number;
  baseRotZ: number;
}

export interface MonsterEyebrowRig {
  side: -1 | 1;
  pivot: THREE.Group;
  basePosY: number;
  baseRotZ: number;
  baseTiltRad: number;
}

export interface QuadrupedLegRig {
  side: -1 | 1; // -1 = left (-X), +1 = right (+X)
  pairIndex: number; // 0 = frontmost ... legPairs - 1 = rearmost
  hipPivot: THREE.Bone;
  kneePivot: THREE.Bone;
  pawGroup: THREE.Bone;
  baseHipX: number;
  baseKneeX: number;
  baseSpreadZ: number;
  baseYawY: number;
}

export interface QuadrupedHeadRig {
  neckBones: THREE.Bone[];
  neckPivot: THREE.Bone; // alias to neckBones[0]
  headPivot: THREE.Bone;
  jawPivot: THREE.Bone;
  mouthAnchor: THREE.Object3D;
  eyelids: MonsterEyelidRig[];
  eyebrows: MonsterEyebrowRig[];
  ears: MonsterEarRig[];
  blushMeshes: THREE.Mesh[];
  lipGroup?: THREE.Group;
  mouthMoodGroups?: Record<CreatureExpressionMood, THREE.Group>;
  tongueMesh?: THREE.Mesh;
  tongueStickMesh?: THREE.Mesh;
  baseNeckYaw: number;
  baseNeckPitch: number;
  headIndex: number;
}

export interface QuadrupedWingRig {
  side: -1 | 1;
  innerPivot: THREE.Bone;
  outerPivot: THREE.Bone;
  baseLiftRad: number;
  baseSweepRad: number;
  baseFoldRad: number;
}

export interface ResolvedMonsterBlueprint extends MonsterBlueprint {
  materialFinish: CharacterMaterialFinish;
  blendSmoothness: number;
  chest: MonsterSegmentProfile;
  torso: MonsterSegmentProfile & { archY: number };
  hips: MonsterSegmentProfile;
  belly: MonsterSegmentProfile & {
    enabled: boolean;
    patchShape: CharacterBellyPatchShape;
    topReach: number;
    bottomReach: number;
  };
  neck: MonsterSegmentProfile & { segments: number; pitchDeg: number; spreadDeg: number };
  head: MonsterSegmentProfile & {
    crownHeight: number;
    browFierce: number;
    jawWidth: number;
    jawDrop: number;
    craniumTiltDeg: number;
    cheekPuff: number;
    cheekPosX: number;
    cheekPosY: number;
    cheekPosZ: number;
  };
  headCrown: MonsterSegmentProfile;
  headJaw: MonsterSegmentProfile;
  muzzle: MonsterMuzzleConfig;
  beak: MonsterBeakConfig;
  nose: MonsterNoseConfig;
  mouth: MonsterMouthConfig;
  teeth: MonsterTeethConfig;
  ears: MonsterEarsConfig;
  eyes: MonsterEyesConfig;
  eyebrows: MonsterEyebrowsConfig;
  browRidge: MonsterBrowRidgeConfig;
  horns: MonsterHornsConfig;
  frontLegs: MonsterLegPairConfig;
  rearLegs: MonsterLegPairConfig;
  midLegs: MonsterLegPairConfig;
  wings: MonsterWingsConfig;
  tail: MonsterSegmentProfile & {
    segments: number;
    curlUp: number;
    sCurve: number;
    tipCurl: number;
    pitchDeg: number;
    tipScale: number;
    tipColor: string;
  };
  spikes: MonsterSpikesConfig;
  surfaceCoat: CharacterSurfaceCoatConfig;
  vertexPaintStrokes: VertexPaintStroke[];
  primaryAttack: MonsterAttackType;
  secondaryAttack: MonsterAttackType;
  specialAbility: MonsterAbilityId;
  attackPower: number;
  attackRange: number;
  attackCooldown: number;
}

export interface QuadrupedMonsterRig {
  root: THREE.Group;
  bodyPivot: THREE.Bone;
  chestBone: THREE.Bone;
  torsoBone: THREE.Bone;
  spineBackPivot: THREE.Bone;
  skinnedMesh: THREE.SkinnedMesh;
  skeleton: THREE.Skeleton;
  bones: THREE.Bone[];
  partWeights?: Uint8Array;
  seamZones?: Int16Array;
  seamGaps?: Float32Array;
  segmentGuides?: MonsterSegmentGuide[];
  partMeshes: Partial<Record<MonsterPartKey, THREE.Object3D[]>>;
  vertexCount: number;
  legs: QuadrupedLegRig[];
  heads: QuadrupedHeadRig[];
  tailSegments: THREE.Bone[];
  wingL?: QuadrupedWingRig;
  wingR?: QuadrupedWingRig;
  mouthAnchors: THREE.Object3D[];
  chestAnchor: THREE.Object3D;
  tailTipAnchor: THREE.Object3D;
  slashArc: THREE.Mesh;
  slashMat: THREE.MeshBasicMaterial;
  flashMaterials: THREE.MeshStandardMaterial[];
  groundClearance: number;
  topHeight: number;
  canFly: boolean;
  hasWings: boolean;
  legPairs: 2 | 3 | 4;
  isSpider: boolean;
  scale: number;
  mouthMood?: CreatureExpressionMood;
  eyebrowMood?: CreatureExpressionMood;
  blueprint: ResolvedMonsterBlueprint;
}

export interface MonsterPresetDef {
  id: string;
  label: string;
  category: 'animals' | 'monsters';
  blurb: string;
  blueprint: MonsterBlueprint;
}

/** Stable 15-slot part mask mapping matching sdfMarchingCubes.ts capacity */

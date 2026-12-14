import type { CharacterMouthStyle } from '../../types/maker';
import type * as THREE from 'three';
import type {
  CharacterAddonConfig,
  CharacterBeakStyle,
  CharacterBellyPatchShape,
  CharacterBodyPartKey,
  CharacterBrowRidgeSculptConfig,
  CharacterDetailMaterialSpec,
  CharacterEarStyle,
  CharacterEyebrowSculptConfig,
  CharacterEyeSculptConfig,
  CharacterFacialHairConfig,
  CharacterHairSculptConfig,
  CharacterHeadSegmentProfile,
  CharacterMakerDoc,
  CharacterMouthRecessConfig,
  CharacterMouthSculptConfig,
  CharacterMuzzleConfig,
  CharacterNoseStyle,
  CharacterNostrilStyle,
  CharacterPresetId,
  CharacterSpikesConfig,
  CharacterSurfaceCoatConfig,
  CharacterTeethStyle,
} from '../../types/maker';
import type { SdfFieldEvaluator } from '../world/sdfMarchingCubes';

export type CharacterPresetCategory = 'humans' | 'animals' | 'creatures';

export interface CharacterPresetInfo {
  id: CharacterPresetId;
  name: string;
  subtitle: string;
  accentHex: string;
  group: 'storybook' | 'hero';
  category: CharacterPresetCategory;
  build: () => CharacterMakerDoc;
}

export interface CharacterSegmentGuide {
  partKey: CharacterBodyPartKey;
  boneIndex: number;
  rings: {
    center: [number, number, number];
    axis: [number, number, number];
    rx: number;
    rz: number;
  }[];
  spine?: [[number, number, number], [number, number, number]];
}

export interface BuiltCharacterAsset {
  root: THREE.Group;
  skinnedMesh: THREE.SkinnedMesh;
  skeleton: THREE.Skeleton;
  bones: THREE.Bone[];
  bonesByName: Record<string, THREE.Bone>;
  eyelids: {
    node: THREE.Object3D;
    role: 'top' | 'bottom';
    minOpenRad: number;
    maxCloseRad: number;
    restClosedFrac: number;
  }[];
  partAnchors: { key: string; worldPos: THREE.Vector3 }[];
  vertexCount: number;
  triangleCount: number;
  partWeights?: Uint8Array;
  seamZones?: Int16Array;
  seamGaps?: Float32Array;
  segmentGuides?: CharacterSegmentGuide[];
}

export interface ResolvedCharacterExtras {
  muzzle: CharacterMuzzleConfig;
  beakStyle: CharacterBeakStyle;
  beakLength: number;
  beakWidth: number;
  beakHeight: number;
  beakPosY: number;
  beakPitchDeg: number;
  beakRootThickness: number;
  beakMidThickness: number;
  beakTipThickness: number;
  beakHook: number;
  beakJoinFlatness: number;
  beakOpen: number;
  beakOpenAtBase: boolean;
  beakColor: string;
  beakLowerColor: string;
  noseStyle: CharacterNoseStyle;
  noseSize: number;
  noseScaleX: number;
  noseScaleY: number;
  noseScaleZ: number;
  noseOffsetX: number;
  noseOffsetY: number;
  noseOffsetZ: number;
  noseColor: string;
  nostrilsEnabled: boolean;
  nostrilStyle: CharacterNostrilStyle;
  nostrilSideAngleDeg: number;
  nostrilHeightOffset: number;
  nostrilForwardOffset: number;
  nostrilSurfaceOffset: number;
  nostrilSize: number;
  nostrilDepth: number;
  nostrilEdgeSoftness: number;
  nostrilRimPuff: number;
  nostrilRimWidth: number;
  nostrilRimThickness: number;
  nostrilScaleX: number;
  nostrilScaleY: number;
  nostrilColor: string;
  mouthStyle: CharacterMouthStyle;
  mouthWidthScale: number;
  mouthOpenAmount: number;
  mouthOffsetY: number;
  mouthOffsetZ: number;
  mouthTiltDeg: number;
  mouthRecessEnabled: boolean;
  mouthRecess: CharacterMouthRecessConfig;
  mouthTongueEnabled: boolean;
  mouthTongueColor: string;
  mouthTeethStyle: CharacterTeethStyle;
  buckTeethSize: number;
  buckTeethTopWidth: number;
  buckTeethBottomWidth: number;
  wingFold: number;
  wingTipColor: string;
  hairAccentColor: string;
  hairOffsetX: number;
  hairOffsetY: number;
  hairOffsetZ: number;
  hairRotX: number;
  hairRotY: number;
  hairRotZ: number;
  hairScale: number;
  hairConfig: CharacterHairSculptConfig;
  surfaceCoat: CharacterSurfaceCoatConfig;
  spikes: CharacterSpikesConfig;
  addons: CharacterAddonConfig;
  headCrown: CharacterHeadSegmentProfile;
  headJaw: CharacterHeadSegmentProfile;
  cheekPuff: number;
  cheekPosY: number;
  cheekPosX: number;
  cheekPosZ: number;
  faceEyeSocketDepth: number;
  faceCheekRecessDepth: number;
  faceCheekFullness: number;
  faceMouthDimension: number;
  faceBrowSoftness: number;
  faceLowerWidth: number;
  faceLowerSquareness: number;
  faceChinFlatten: number;
  shoulderDrape: number;
  bellyForwardCurve: number;
  meshSmoothness: number;
  humanoidStyle: 'stylized' | 'realistic';
  browRidgeEnabled: boolean;
  browRidgeSize: number;
  browRidgeDepth: number;
  browRidgePosY: number;
  browRidgeThickness: number;
  browRidgeEdgeThickness: number;
  browRidgeWidth: number;
  browRidgeSpan: number;
  browRidgeBackTaper: number;
  browRidgeTipTaper: number;
  browRidgeSharpness: number;
  browRidgeTiltDeg: number;
  browRidgeApplyAllEyes: boolean;
  browRidgeColor: string;
  eyeSideConfig: CharacterEyeSculptConfig;
  browRidgeSideConfig: CharacterBrowRidgeSculptConfig;
  eyebrowSideConfig: CharacterEyebrowSculptConfig;
  mouthSideConfig: CharacterMouthSculptConfig;
  facialHair: CharacterFacialHairConfig;
  shoulderHeightOffset: number;
  headHeightOffset: number;
  earBaseScale: number;
  earTipScale: number;
  earLengthScale: number;
  earPointiness: number;
  earOffsetX: number;
  earOffsetY: number;
  earOffsetZ: number;
  handGrip: number;
  handLength: number;
  palmThickness: number;
  palmBaseThickness: number;
  palmRoundness: number;
  fingerLength: number;
  fingerThickness: number;
  fingertipPuff: number;
  fingerDepth: number;
  fingerRootSink: number;
  thumbLength: number;
  thumbBaseThickness: number;
  thumbDepth: number;
  thumbRootSink: number;
  ballSize: number;
  ballDepth: number;
  detailMaterials: {
    body: CharacterDetailMaterialSpec;
    hair: CharacterDetailMaterialSpec;
    facialHair: CharacterDetailMaterialSpec;
    eyebrows: CharacterDetailMaterialSpec;
    nose: CharacterDetailMaterialSpec;
    spikes: CharacterDetailMaterialSpec;
    addons: CharacterDetailMaterialSpec;
    coat: CharacterDetailMaterialSpec;
  };
}

export type CharacterFurArchetypeId =
  | 'velvetBunny'
  | 'fineSquirrel'
  | 'fluffyFox'
  | 'shaggyBear'
  | 'sleekCat'
  | 'woollyMammoth'
  | 'avianBluebird'
  | 'plushDowny';


export interface HeadHairSpatialContext {
  headSdf: SdfFieldEvaluator;
  bodyEvaluator?: SdfFieldEvaluator;
  headBonePos: THREE.Vector3;
  headBotY: number;
  crownEndY: number;
  neckBaseY?: number;
  headForwardTilt: number;
  crownOffsetZ: number;
  eyeLocalY: number;
  eyeSpacing: number;
  eyeRadius: number;
  deformHeadPoint?: (worldPt: THREE.Vector3) => THREE.Vector3;
}


export interface ExtraFurHostGeo {
  geometry: THREE.BufferGeometry;
  boneIndex: number;
  worldMatrix: THREE.Matrix4;
  seamZones: Int16Array;
  earCenterWorld?: THREE.Vector3;
}


export type SculptedBladeEarStyle =
  | 'human'
  | 'squirrelRound'
  | 'rabbitLong'
  | 'rabbitFloppy'
  | 'catFoxTriangle'
  | 'animalPerk'
  | 'horsePerked'
  | 'dogFloppy'
  | 'floppy'
  | 'elfPointed'
  | 'bat'
  | 'fin';

export interface EarSidePlacement {
  rootPt: THREE.Vector3;
  socketPt: THREE.Vector3;
  socketRadii: [number, number, number];
  earCenterOffset: THREE.Vector3;
  protectRadius: number;
}


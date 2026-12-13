import * as THREE from 'three';
import type { SpeechVisemeFrame } from '../../utils/audio/gibberishSpeech';
import {
  attachTeethSpeechMorphTargets,
  attachTongueSpeechMorphTargets,
} from './mouthInternalsBuilder';
import {
  MOUTH_MORPH_TARGET_NAMES,
  type MouthMorphMetrics,
  type MouthMorphTargetName,
} from './mouthRecessGeometry';

export interface ExternalMouthMorphChannels {
  open: number[];
  openExtreme: number[];
  close: number[];
  round: number[];
  pucker: number[];
  wide: number[];
  smile: number[];
  snarlUp: number[];
  snarlDown: number[];
  lowerDrop: number[];
  dental: number[];
  tongueOut: number[];
  tongueIn: number[];
  tongueUp: number[];
  tongueDown: number[];
  tongueTipUp: number[];
  tongueTipDown: number[];
  tongueWide: number[];
  tongueNarrow: number[];
  teethUpU: number[];
  teethDownU: number[];
  teethFwdU: number[];
  teethBackU: number[];
  teethUpD: number[];
  teethDownD: number[];
  teethFwdD: number[];
  teethBackD: number[];
}

interface MorphBinding {
  mesh: THREE.Mesh;
  indices: Record<MouthMorphTargetName, number>;
  mouthLowerCurveIdx: number;
  hasNative: boolean;
  /** External GLB blendshape channel indices (CC4/CC5 ExpressionSet 6, ARKit 52, VRM, Visemes). */
  ext: ExternalMouthMorphChannels;
}

interface ExternalBoneRigPart {
  bone: THREE.Bone;
  restQuat: THREE.Quaternion;
  restPos: THREE.Vector3;
  restScale: THREE.Vector3;
  /** Character-space +X axis expressed in bone.parent local coordinates (positive angle opens jaw / drops tip). */
  openAxisParent: THREE.Vector3;
  /** Character-space +Z axis expressed in bone.parent local coordinates (unit vector). */
  forwardAxisParent: THREE.Vector3;
  /** Character-space +Y (up) axis expressed in bone local coordinates (unit vector) for vertical height scaling. */
  upAxisBoneLocal: THREE.Vector3;
  /** Scale-compensated character-space +Y (up) displacement vector in bone.parent local units for slider=1.0. */
  upTravelParent: THREE.Vector3;
  /** Scale-compensated character-space +Z (forward) displacement vector in bone.parent local units for slider=1.0. */
  forwardTravelParent: THREE.Vector3;
}

export interface VoiceRigInspectionReport {
  mode: 'characterMaker' | 'blendshapes' | 'jawBone' | 'hybrid' | 'fallbackFlat' | 'none';
  isCCBaseHybrid: boolean;
  meshCount: number;
  meshesWithMorphs: { name: string; morphCount: number; sampleNames: string[] }[];
  totalMorphTargets: number;
  matchedMouthChannels: Record<string, string[]>;
  matchedFaceChannels: Record<string, string[]>;
  jawBoneName: string | null;
  tongueBoneNames: string[];
  teethBoneNames: string[];
  eyeBoneNames: string[];
  headBoneName: string | null;
  allMorphNames: string[];
  allBoneNames: string[];
  materials: {
    name: string;
    meshName: string;
    transparent: boolean;
    roughness: number;
    metalness: number;
  }[];
}

export interface MouthAnimTargets {
  morphBindings: MorphBinding[];
  hasNativeMouth: boolean;
  hasExternalJawOpenMorph: boolean;
  /** True for Reallusion CC4/CC5 rigs where Jaw_Open / V_Open require CC_Base_JawRoot bone rotation alongside morphs. */
  isCCBaseHybrid: boolean;
  lowerTeeth: THREE.Object3D | null;
  lowerTeethRestPos: THREE.Vector3;
  lowerTeethRestRotX: number;
  lowerTeethRestScale: THREE.Vector3;
  upperTeeth: THREE.Object3D | null;
  upperTeethRestPos: THREE.Vector3;
  upperTeethRestRotX: number;
  upperTeethRestScale: THREE.Vector3;
  tongue: THREE.Object3D | null;
  tongueRestPos: THREE.Vector3;
  tongueRestRotX: number;
  metrics: MouthMorphMetrics;
  fallbackFlatMouth: THREE.Object3D | null;
  fallbackFlatMouthRestScale: THREE.Vector3;
  fallbackFlatMouthRestPosY: number;
  fallbackJawBone: THREE.Bone | null;
  fallbackJawRestRotX: number;
  jawRig: ExternalBoneRigPart | null;
  upperTeethBoneRig: ExternalBoneRigPart | null;
  lowerTeethBoneRig: ExternalBoneRigPart | null;
  tongueBones: ExternalBoneRigPart[];
  /** Optional runtime override for external GLBs: null = auto (ON for CC_Base hybrid or bone-only rigs). */
  forceDriveJawBone: boolean | null;
  flipJawAxis: boolean;
  // Smoothed state (zero per-frame allocations)
  curClose: number;
  curOpenAh: number;
  curRoundOo: number;
  curWideEe: number;
  curSmile: number;
  curSnarl: number;
  curUpperMouthCurve: number;
  curUpperTeethCurve: number;
  curLowerTeethCurve: number;
  curMouthSize: number;
  curTeeth: number;
  curPursed: number;
  curUpperTeeth: number;
  curLowerTeeth: number;
  curUpperTeethDepth: number;
  curLowerTeethDepth: number;
  curUpperTeethThickness: number;
  curLowerTeethThickness: number;
  upperTeethRootY: number;
  lowerTeethRootY: number;
  curTongueWidth: number;
  curTongueOut: number;
  curTongueLift: number;
  curTongueTip: number;
  /** Direct raw GLB shape-key lookup across all non-native character meshes for exact custom viseme sculpting. */
  directMorphIndexMap: Map<string, { mesh: THREE.Mesh; idx: number }[]>;
  /** Smoothed current weights for sculpted morphOverrides (zero-pop transitions between visemes). */
  curMorphOverrides: Map<string, number>;
  /** Smoothed direct jaw bone drop amount (0..1) in Direct Morph mode. */
  curJawDirect: number;
  /** Smoothed 0..1 mix between auto-mapped channels (0) and direct sculpted morphs (1). */
  curDirectMix: number;
  hasActiveTarget: boolean;
}

const DEFAULT_METRICS: MouthMorphMetrics = {
  halfWidth: 0.048,
  dropHeight: 0.024,
  openTravel: 0.028,
  closeTravel: 0.023,
  safeDepth: 0.036,
  vCorner: 0.01,
  effSmile: 0.006,
  roundness: 2.0,
};

const _tmpAxis = new THREE.Vector3();
const _tmpAxisB = new THREE.Vector3();
const _tmpQuatA = new THREE.Quaternion();
const _tmpQuatB = new THREE.Quaternion();
const _tmpQuatC = new THREE.Quaternion();
const _tmpQuatDelta = new THREE.Quaternion();
const _tmpParentScale = new THREE.Vector3();
const _charX = new THREE.Vector3(1, 0, 0);
const _charY = new THREE.Vector3(0, 1, 0);
const _charZ = new THREE.Vector3(0, 0, 1);

function teethBoundY(obj: THREE.Object3D | null, edge: 'min' | 'max'): number {
  const mesh = obj as THREE.Mesh | null;
  if (!mesh || !mesh.geometry) return 0;
  if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
  const box = mesh.geometry.boundingBox;
  return box ? box[edge].y : 0;
}

/**
 * Normalizes morph target names across CC4/CC5 (e.g. `A25_Jaw_Open`, `Mouth_Smile_L`, `V_Explosive`),
 * ARKit (`jawOpen`, `mouthSmileLeft`), VRM (`vrc.v_aa`), and Blender exports.
 */
export function normalizeMorphKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/^(?:cc_?|std_?|arkit_?|head_?|mesh_?)/i, '')
    .replace(/^[a-z]\d{1,3}[_-]/i, '')
    .replace(/[^a-z0-9]/g, '');
}

function createEmptyExternalChannels(): ExternalMouthMorphChannels {
  return {
    open: [],
    openExtreme: [],
    close: [],
    round: [],
    pucker: [],
    wide: [],
    smile: [],
    snarlUp: [],
    snarlDown: [],
    lowerDrop: [],
    dental: [],
    tongueOut: [],
    tongueIn: [],
    tongueUp: [],
    tongueDown: [],
    tongueTipUp: [],
    tongueTipDown: [],
    tongueWide: [],
    tongueNarrow: [],
    teethUpU: [],
    teethDownU: [],
    teethFwdU: [],
    teethBackU: [],
    teethUpD: [],
    teethDownD: [],
    teethFwdD: [],
    teethBackD: [],
  };
}

/**
 * Classifies external GLB morph targets across CC4/CC5 Extended (ExpressionSet 6), ARKit 52, and VRM.
 * Uses prioritized family selection per channel so paired anatomical splits (`_L`/`_R` or `_UL`/`_UR`/`_DL`/`_DR`)
 * animate symmetrically together while redundant synonym families (e.g. `Jaw_Open` + `V_Open`, or
 * `Mouth_Corner_Pull_*` + `Mouth_SharpCorner_Pull_*`) never double-stack on the same mesh.
 */
function classifyExternalMouthMorphs(
  dict: Record<string, number>,
  outMatchedNames?: Record<string, string[]>
): ExternalMouthMorphChannels {
  const ch = createEmptyExternalChannels();
  const entries = Object.entries(dict).map(([rawName, idx]) => ({
    rawName,
    idx,
    norm: normalizeMorphKey(rawName),
  }));

  const pickBestFamily = (
    key: keyof ExternalMouthMorphChannels,
    families: ((norm: string) => boolean)[]
  ) => {
    for (let f = 0; f < families.length; f++) {
      const matcher = families[f];
      const hits = entries.filter((e) => matcher(e.norm));
      if (hits.length > 0) {
        for (let h = 0; h < hits.length; h++) {
          const hit = hits[h];
          if (!ch[key].includes(hit.idx)) ch[key].push(hit.idx);
          if (outMatchedNames) {
            if (!outMatchedNames[key]) outMatchedNames[key] = [];
            if (!outMatchedNames[key].includes(hit.rawName)) outMatchedNames[key].push(hit.rawName);
          }
        }
        return;
      }
    }
  };

  // 1. Jaw / Mouth Open (pick single best family so Jaw_Open + V_Open never double-stretch)
  pickBestFamily('open', [
    (n) => n === 'jawopen',
    (n) => n === 'vopen',
    (n) => n === 'mouthopen',
    (n) => n === 'vlipopen',
    (n) => n === 'visemeaa' || n === 'vrcvaa' || n === 'aa' || n === 'ah' || n === 'a',
  ]);
  pickBestFamily('openExtreme', [(n) => n === 'jawopenextreme']);

  // 2. Mouth Close / Pressed Lips (M, B, P)
  pickBestFamily('close', [
    (n) => n === 'vexplosive',
    (n) => n === 'mouthclose',
    (n) => n.startsWith('mouthlipstogether'),
    (n) => n.startsWith('mouthlipspress'),
    (n) => n.startsWith('mouthmouthpress'),
    (n) => n.startsWith('mouthpress'),
    (n) => n.startsWith('mouthlipstighten'),
    (n) => n === 'visemepp' || n === 'vrcvpp' || n === 'mouthshut',
  ]);

  // 3. Round / Funnel (O / OH / OO)
  pickBestFamily('round', [
    (n) => n.startsWith('mouthfunnel'),
    (n) => n === 'vtighto',
    (n) => n === 'visemeou' || n === 'visemeoh' || n === 'vrcvou' || n === 'vrcvoh',
    (n) => n === 'ou' || n === 'oh' || n === 'o' || n === 'moutho',
  ]);

  // 4. Pucker / Pursed (OO / W / whistle)
  pickBestFamily('pucker', [
    (n) => n.startsWith('mouthlipspurse'),
    (n) => n.startsWith('mouthpucker'),
    (n) => n === 'vtight',
    (n) => n === 'whistle' || n === 'mouthwhistle' || n === 'pucker',
  ]);

  // 5. Wide / Stretch (EE / E / IH)
  pickBestFamily('wide', [
    (n) => n === 'vwide',
    (n) => n.startsWith('mouthstretch') && !n.includes('close'),
    (n) => n.startsWith('mouthcornerwide'),
    (n) => n === 'visemeee' || n === 'visemeih' || n === 'visemee' || n === 'vrcve' || n === 'vrcvih',
    (n) => n === 'ee' || n === 'ih' || n.startsWith('mouthpull'),
  ]);

  // 6. Smile (CC5 Extended uses Mouth_Corner_Pull_L/R; ARKit uses mouthSmileLeft/Right)
  pickBestFamily('smile', [
    (n) => n.startsWith('mouthsmile'),
    (n) => n.startsWith('mouthcornerpull'),
    (n) => n.startsWith('mouthsharpcornerpull'),
    (n) => n.startsWith('mouthcornerup'),
    (n) => n === 'smile' || n === 'smilel' || n === 'smiler' || n === 'smileleft' || n === 'smileright' || n === 'happy',
  ]);

  // 7. Upper Lip Lift / Snarl (CC5 Extended uses Mouth_UpperLip_Raise_L/R; ARKit uses mouthUpperUpLeft/Right)
  pickBestFamily('snarlUp', [
    (n) => n.startsWith('mouthupperlipraise'),
    (n) => n.startsWith('mouthupperup'),
    (n) => n.startsWith('mouthshrugupper'),
    (n) => n.startsWith('nosesneer') || n.startsWith('nosewrinkle'),
    (n) => n.includes('mouthsnarl') || n.startsWith('lipupperup'),
  ]);

  // 8. Upper Lip Curl Down / Frown (CC5 Extended uses Mouth_Corner_Depress_L/R & Mouth_UpperLip_RollIn_L/R)
  pickBestFamily('snarlDown', [
    (n) => n.startsWith('mouthfrown'),
    (n) => n.startsWith('mouthcornerdepress'),
    (n) => n.startsWith('mouthcornerdown'),
    (n) => n.startsWith('mouthupperliprollin') || n.startsWith('mouthrollupper') || n.startsWith('mouthrollinupper'),
  ]);

  // 9. Lower Lip Drop (CC5 Extended uses Mouth_LowerLip_Depress_L/R; ARKit uses mouthLowerDownLeft/Right)
  pickBestFamily('lowerDrop', [
    (n) => n.startsWith('mouthlowerlipdepress'),
    (n) => n.startsWith('mouthlowerdown'),
    (n) => n.startsWith('mouthlowerliprollout'),
    (n) => n.startsWith('mouthshruglower') || n.startsWith('liplowerdown'),
  ]);

  // 10. Dental / F-V / Affricate
  pickBestFamily('dental', [
    (n) => n === 'vdentallip',
    (n) => n.startsWith('mouthlowerlipbite'),
    (n) => n === 'vaffricate',
    (n) => n === 'visemeff' || n === 'visemeth' || n === 'vrcvff',
    (n) => n.startsWith('mouthrolllower') || n.includes('bitelip'),
  ]);

  // 11. Tongue morphs (CC5 Extended Tongue_* & V_Tongue_* + ARKit tongueOut)
  pickBestFamily('tongueOut', [
    (n) => n === 'tongueout',
    (n) => n === 'vtongueout',
    (n) => n.includes('tongueextend') || n.includes('tongueprotrude'),
  ]);
  pickBestFamily('tongueIn', [(n) => n === 'tonguein']);
  pickBestFamily('tongueUp', [
    (n) => n === 'tongueup',
    (n) => n === 'vtongueraise' || n === 'vtongueup',
    (n) => n === 'tonguebendup',
  ]);
  pickBestFamily('tongueDown', [
    (n) => n === 'tonguedown',
    (n) => n === 'vtonguelower',
    (n) => n === 'tonguebenddown',
  ]);
  pickBestFamily('tongueTipUp', [
    (n) => n === 'tonguetipup',
    (n) => n === 'vtonguecurlu',
  ]);
  pickBestFamily('tongueTipDown', [
    (n) => n === 'tonguetipdown',
    (n) => n === 'vtonguecurld',
  ]);
  pickBestFamily('tongueWide', [(n) => n === 'tonguewide', (n) => n === 'tonguethick']);
  pickBestFamily('tongueNarrow', [
    (n) => n === 'tonguenarrow',
    (n) => n === 'vtonguenarrow',
    (n) => n === 'tonguethin',
  ]);

  // 12. CC5 Teeth offset morphs (Teeth_Up/Down/Fwd/Back_U & _D)
  pickBestFamily('teethUpU', [(n) => n === 'teethupu']);
  pickBestFamily('teethDownU', [(n) => n === 'teethdownu']);
  pickBestFamily('teethFwdU', [(n) => n === 'teethfwdu']);
  pickBestFamily('teethBackU', [(n) => n === 'teethbacku']);
  pickBestFamily('teethUpD', [(n) => n === 'teethupd']);
  pickBestFamily('teethDownD', [(n) => n === 'teethdownd']);
  pickBestFamily('teethFwdD', [(n) => n === 'teethfwdd']);
  pickBestFamily('teethBackD', [(n) => n === 'teethbackd']);

  return ch;
}

function hasAnyExternalMorph(ext: ExternalMouthMorphChannels): boolean {
  return (
    ext.open.length > 0 ||
    ext.openExtreme.length > 0 ||
    ext.close.length > 0 ||
    ext.round.length > 0 ||
    ext.pucker.length > 0 ||
    ext.wide.length > 0 ||
    ext.smile.length > 0 ||
    ext.snarlUp.length > 0 ||
    ext.snarlDown.length > 0 ||
    ext.lowerDrop.length > 0 ||
    ext.dental.length > 0 ||
    ext.tongueOut.length > 0 ||
    ext.tongueIn.length > 0 ||
    ext.tongueUp.length > 0 ||
    ext.tongueDown.length > 0 ||
    ext.tongueTipUp.length > 0 ||
    ext.tongueTipDown.length > 0 ||
    ext.tongueWide.length > 0 ||
    ext.tongueNarrow.length > 0 ||
    ext.teethUpU.length > 0 ||
    ext.teethDownU.length > 0 ||
    ext.teethFwdU.length > 0 ||
    ext.teethBackU.length > 0 ||
    ext.teethUpD.length > 0 ||
    ext.teethDownD.length > 0 ||
    ext.teethFwdD.length > 0 ||
    ext.teethBackD.length > 0
  );
}

function hasNativeMouthMorphs(geo: THREE.BufferGeometry): boolean {
  const posMorphs = geo.morphAttributes?.position;
  if (!posMorphs || posMorphs.length === 0) return false;
  return posMorphs.some((attr) =>
    MOUTH_MORPH_TARGET_NAMES.includes(attr.name as MouthMorphTargetName)
  );
}

function isJawBoneName(name: string): boolean {
  const low = name.toLowerCase();
  if (low.includes('upper') || low.includes('end') || low.includes('nub') || low.includes('tip')) {
    return false;
  }
  return (
    low === 'jaw' ||
    low === 'lowerjaw' ||
    low === 'lower_jaw' ||
    low.endsWith('_jaw') ||
    low.endsWith(':jaw') ||
    low.includes('jawroot') ||
    low.includes('jaw_root') ||
    low.includes('jawbone') ||
    /^cc_base_jaw/.test(low)
  );
}

function isTongueBoneName(name: string): boolean {
  const low = name.toLowerCase();
  if (low.includes('end') || low.includes('nub') || low.includes('effector')) return false;
  return low.includes('tongue');
}

function isTeethBoneName(name: string): boolean {
  const low = name.toLowerCase();
  if (low.includes('end') || low.includes('nub') || low.includes('effector')) return false;
  return low.includes('teeth') || low.includes('tooth');
}

function captureExternalBoneRigPart(
  bone: THREE.Bone,
  charRoot: THREE.Object3D,
  worldTravelMeters = 0.045
): ExternalBoneRigPart {
  if (!bone.userData._mouthAnimRestQuat) {
    bone.userData._mouthAnimRestQuat = bone.quaternion.clone();
    bone.userData._mouthAnimRestPos = bone.position.clone();
    bone.userData._mouthAnimRestScale = bone.scale.clone();
  }
  const restQuat = (bone.userData._mouthAnimRestQuat as THREE.Quaternion).clone();
  const restPos = (bone.userData._mouthAnimRestPos as THREE.Vector3).clone();
  const restScale = ((bone.userData._mouthAnimRestScale as THREE.Vector3 | undefined) ?? bone.scale).clone();

  charRoot.updateWorldMatrix(true, true);
  charRoot.getWorldQuaternion(_tmpQuatA); // charRoot -> world
  bone.getWorldQuaternion(_tmpQuatC); // bone -> world
  _tmpQuatC.invert().multiply(_tmpQuatA); // charRoot -> bone local
  const upAxisBoneLocal = _charY.clone().applyQuaternion(_tmpQuatC).normalize();
  if (bone.parent) {
    bone.parent.getWorldQuaternion(_tmpQuatB); // parent -> world
    bone.parent.getWorldScale(_tmpParentScale);
    _tmpQuatB.invert().multiply(_tmpQuatA); // charRoot -> parent
  } else {
    _tmpQuatB.copy(_tmpQuatA);
    _tmpParentScale.set(1, 1, 1);
  }
  const openAxisParent = _charX.clone().applyQuaternion(_tmpQuatB).normalize();
  const upAxisParent = _charY.clone().applyQuaternion(_tmpQuatB).normalize();
  const forwardAxisParent = _charZ.clone().applyQuaternion(_tmpQuatB).normalize();

  // Scale-compensated translation step in bone.parent local coordinates so centimeter (0.01)
  // and meter (1.0) FBX->GLB armatures move the exact same visible distance in world space.
  const sx = Math.max(1e-4, Math.abs(_tmpParentScale.x));
  const sy = Math.max(1e-4, Math.abs(_tmpParentScale.y));
  const sz = Math.max(1e-4, Math.abs(_tmpParentScale.z));
  const upTravelParent = new THREE.Vector3(
    (upAxisParent.x * worldTravelMeters) / sx,
    (upAxisParent.y * worldTravelMeters) / sy,
    (upAxisParent.z * worldTravelMeters) / sz
  );
  const forwardTravelParent = new THREE.Vector3(
    (forwardAxisParent.x * worldTravelMeters) / sx,
    (forwardAxisParent.y * worldTravelMeters) / sy,
    (forwardAxisParent.z * worldTravelMeters) / sz
  );

  return {
    bone,
    restQuat,
    restPos,
    restScale,
    openAxisParent,
    forwardAxisParent,
    upAxisBoneLocal,
    upTravelParent,
    forwardTravelParent,
  };
}

/**
 * Discovers all speech-animatable mouth structures on a character root:
 * 1. Sculpted 3D recessed mouth morph targets on `OrganicBodyMesh`
 * 2. External GLB blendshapes (CC4/CC5/iClone 8 ExPlus, ARKit 52, VRM/Visemes, including paired L/R targets)
 * 3. 3D `Mouth3DLowerTeeth`, `Mouth3DUpperTeeth`, and `Mouth3DTongue` inside `Mouth3DCavityContents`
 * 4. External jaw, upper/lower teeth & tongue bones (`CC_Base_JawRoot`, `CC_Base_Teeth01/02`, `CC_Base_Tongue01–03`, generic `Jaw`)
 * 5. Legacy flat `CharOpenMouth` / `CharMouth` fallback
 */
export function collectMouthAnimTargets(
  root: THREE.Object3D,
  charRoot: THREE.Object3D = root
): MouthAnimTargets {
  const morphBindings: MorphBinding[] = [];
  const candidateMeshes: THREE.Mesh[] = [];
  let lowerTeeth: THREE.Object3D | null = null;
  let upperTeeth: THREE.Object3D | null = null;
  let tongue: THREE.Object3D | null = null;
  let fallbackFlatMouth: THREE.Object3D | null = null;
  let fallbackJawBone: THREE.Bone | null = null;
  const detectedTongueBones: THREE.Bone[] = [];
  const detectedTeethBones: THREE.Bone[] = [];
  let metrics: MouthMorphMetrics = { ...DEFAULT_METRICS };

  root.traverse((obj) => {
    if (obj.name === 'Mouth3DCavityContents' && obj.userData?.mouthMetrics) {
      metrics = { ...DEFAULT_METRICS, ...(obj.userData.mouthMetrics as Partial<MouthMorphMetrics>) };
    } else if (obj.name === 'Mouth3DLowerTeeth') {
      lowerTeeth = obj;
    } else if (obj.name === 'Mouth3DUpperTeeth') {
      upperTeeth = obj;
    } else if (obj.name === 'Mouth3DTongue') {
      tongue = obj;
    } else if (obj.name === 'CharOpenMouth' || (obj.name === 'CharMouth' && !fallbackFlatMouth)) {
      fallbackFlatMouth = obj;
    }

    if ((obj as THREE.Bone).isBone) {
      const bone = obj as THREE.Bone;
      if (!fallbackJawBone && isJawBoneName(bone.name)) {
        fallbackJawBone = bone;
      } else if (isTeethBoneName(bone.name)) {
        detectedTeethBones.push(bone);
      } else if (isTongueBoneName(bone.name)) {
        detectedTongueBones.push(bone);
      }
    }

    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry) {
      if (mesh.geometry.userData?.mouthMetrics) {
        metrics = { ...DEFAULT_METRICS, ...(mesh.geometry.userData.mouthMetrics as Partial<MouthMorphMetrics>) };
      }
      candidateMeshes.push(mesh);
    }
  });

  // Sort external tongue bones so root comes first and tip comes last (e.g. Tongue01 -> Tongue02 -> Tongue03)
  detectedTongueBones.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

  // Identify upper vs lower teeth bones (CC_Base_Teeth01 = Upper, CC_Base_Teeth02 = Lower; fallback by world Y)
  let upperTeethBone: THREE.Bone | null = null;
  let lowerTeethBone: THREE.Bone | null = null;
  for (const tb of detectedTeethBones) {
    const low = tb.name.toLowerCase();
    if (!upperTeethBone && /(upper|top|teeth0?1|tooth0?1|teeth_?u\b|tooth_?u\b)/.test(low)) {
      upperTeethBone = tb;
    } else if (!lowerTeethBone && /(lower|bottom|teeth0?2|tooth0?2|teeth_?d\b|tooth_?d\b)/.test(low)) {
      lowerTeethBone = tb;
    }
  }
  if ((!upperTeethBone || !lowerTeethBone) && detectedTeethBones.length > 0) {
    charRoot.updateWorldMatrix(true, true);
    const remaining = detectedTeethBones.filter((b) => b !== upperTeethBone && b !== lowerTeethBone);
    remaining.sort((a, b) => {
      a.getWorldPosition(_tmpAxis);
      b.getWorldPosition(_tmpAxisB);
      return _tmpAxisB.y - _tmpAxis.y; // higher world Y first -> upper teeth
    });
    if (!upperTeethBone && remaining.length > 0) upperTeethBone = remaining.shift()!;
    if (!lowerTeethBone && remaining.length > 0) lowerTeethBone = remaining.shift()!;
  }

  // Ensure 3D teeth & tongue meshes always have the lip-sync morph targets (even on pre-exported GLBs)
  const ensurePartMorphs = (obj: THREE.Object3D | null, kind: 'upperTeeth' | 'lowerTeeth' | 'tongue') => {
    const mesh = obj as THREE.Mesh | null;
    if (!mesh || !mesh.isMesh || !mesh.geometry) return;
    const missingLowerCurve =
      kind === 'lowerTeeth' &&
      !mesh.geometry.morphAttributes?.position?.some((attr) => attr.name === 'mouthLowerCurve');
    if (!hasNativeMouthMorphs(mesh.geometry) || missingLowerCurve) {
      if (kind === 'upperTeeth') {
        attachTeethSpeechMorphTargets(mesh.geometry, metrics, false);
      } else if (kind === 'lowerTeeth') {
        attachTeethSpeechMorphTargets(mesh.geometry, metrics, true);
      } else {
        attachTongueSpeechMorphTargets(mesh.geometry, metrics);
      }
      mesh.updateMorphTargets();
    }
  };
  ensurePartMorphs(upperTeeth, 'upperTeeth');
  ensurePartMorphs(lowerTeeth, 'lowerTeeth');
  ensurePartMorphs(tongue, 'tongue');

  let hasNativeMouth = false;
  let hasExternalJawOpenMorph = false;
  const directMorphIndexMap = new Map<string, { mesh: THREE.Mesh; idx: number }[]>();

  for (let i = 0; i < candidateMeshes.length; i++) {
    const mesh = candidateMeshes[i];
    const posMorphs = mesh.geometry.morphAttributes?.position;
    if (posMorphs && posMorphs.length > 0 && (!mesh.morphTargetDictionary || !mesh.morphTargetInfluences)) {
      mesh.updateMorphTargets();
    }
    const dict = mesh.morphTargetDictionary;
    if (dict && mesh.morphTargetInfluences) {
      const indices: Record<MouthMorphTargetName, number> = {
        mouthClose: dict.mouthClose ?? -1,
        mouthOpenAh: dict.mouthOpenAh ?? -1,
        mouthRoundOo: dict.mouthRoundOo ?? -1,
        mouthWideEe: dict.mouthWideEe ?? -1,
        mouthSmile: dict.mouthSmile ?? -1,
        mouthSnarl: dict.mouthSnarl ?? -1,
        mouthUpperCurve: dict.mouthUpperCurve ?? -1,
        mouthScale: dict.mouthScale ?? -1,
      };
      const mouthLowerCurveIdx = dict.mouthLowerCurve ?? -1;
      const hasNative = MOUTH_MORPH_TARGET_NAMES.some((n) => indices[n] >= 0) || mouthLowerCurveIdx >= 0;
      if (hasNative) hasNativeMouth = true;

      if (!hasNative) {
        for (const [rawName, idx] of Object.entries(dict)) {
          let list = directMorphIndexMap.get(rawName);
          if (!list) {
            list = [];
            directMorphIndexMap.set(rawName, list);
          }
          list.push({ mesh, idx });
        }
      }

      const ext = hasNative ? createEmptyExternalChannels() : classifyExternalMouthMorphs(dict);
      if (ext.open.length > 0) hasExternalJawOpenMorph = true;

      if (hasNative || hasAnyExternalMorph(ext)) {
        morphBindings.push({
          mesh,
          indices,
          mouthLowerCurveIdx,
          hasNative,
          ext,
        });
      }
    }
  }

  // Preserve original rest transforms in userData so repeated controller creations never drift
  const captureRest = (
    obj: THREE.Object3D | null
  ): { pos: THREE.Vector3; rotX: number; scale: THREE.Vector3 } => {
    if (!obj) {
      return {
        pos: new THREE.Vector3(),
        rotX: 0,
        scale: new THREE.Vector3(1, 1, 1),
      };
    }
    if (!obj.userData._mouthAnimRestPos) {
      obj.userData._mouthAnimRestPos = obj.position.clone();
      obj.userData._mouthAnimRestRotX = obj.rotation.x;
      obj.userData._mouthAnimRestScale = obj.scale.clone();
    }
    return {
      pos: (obj.userData._mouthAnimRestPos as THREE.Vector3).clone(),
      rotX: obj.userData._mouthAnimRestRotX as number,
      scale: (obj.userData._mouthAnimRestScale as THREE.Vector3).clone(),
    };
  };

  const lowerRest = captureRest(lowerTeeth);
  const upperRest = captureRest(upperTeeth);
  const tongueRest = captureRest(tongue);
  const flatRest = captureRest(fallbackFlatMouth);
  const jawRest = captureRest(fallbackJawBone);

  const charHeight = (() => {
    const box = new THREE.Box3().setFromObject(charRoot);
    const h = box.isEmpty() ? 1.8 : box.getSize(_tmpAxis).y;
    return THREE.MathUtils.clamp(h, 0.3, 6.0);
  })();
  const teethWorldTravel = charHeight * 0.03; // ~5.4cm on a 1.8m character (full up/down & fwd/back range)
  const tongueWorldTravel = charHeight * 0.022;

  const jawRig = fallbackJawBone ? captureExternalBoneRigPart(fallbackJawBone, charRoot, teethWorldTravel) : null;
  const upperTeethBoneRig =
    !upperTeeth && upperTeethBone ? captureExternalBoneRigPart(upperTeethBone, charRoot, teethWorldTravel) : null;
  const lowerTeethBoneRig =
    !lowerTeeth && lowerTeethBone ? captureExternalBoneRigPart(lowerTeethBone, charRoot, teethWorldTravel) : null;
  const tongueBones = !tongue
    ? detectedTongueBones.map((b) => captureExternalBoneRigPart(b, charRoot, tongueWorldTravel))
    : [];

  // Reallusion CC4/CC5 rigs (CC_Base_JawRoot) rely on jaw bone rotation alongside Jaw_Open / V_Open morphs
  // to open the chin, lower teeth, and tongue properly.
  const isCCBaseHybrid =
    jawRig !== null &&
    !hasNativeMouth &&
    /^cc_base_jaw/i.test(jawRig.bone.name);

  const hasActiveTarget =
    morphBindings.length > 0 ||
    directMorphIndexMap.size > 0 ||
    upperTeeth !== null ||
    lowerTeeth !== null ||
    upperTeethBoneRig !== null ||
    lowerTeethBoneRig !== null ||
    tongue !== null ||
    fallbackFlatMouth !== null ||
    fallbackJawBone !== null ||
    tongueBones.length > 0;

  return {
    morphBindings,
    hasNativeMouth,
    hasExternalJawOpenMorph,
    isCCBaseHybrid,
    lowerTeeth,
    lowerTeethRestPos: lowerRest.pos,
    lowerTeethRestRotX: lowerRest.rotX,
    lowerTeethRestScale: lowerRest.scale,
    upperTeeth,
    upperTeethRestPos: upperRest.pos,
    upperTeethRestRotX: upperRest.rotX,
    upperTeethRestScale: upperRest.scale,
    tongue,
    tongueRestPos: tongueRest.pos,
    tongueRestRotX: tongueRest.rotX,
    metrics,
    fallbackFlatMouth,
    fallbackFlatMouthRestScale: flatRest.scale,
    fallbackFlatMouthRestPosY: flatRest.pos.y,
    fallbackJawBone,
    fallbackJawRestRotX: jawRest.rotX,
    jawRig,
    upperTeethBoneRig,
    lowerTeethBoneRig,
    tongueBones,
    forceDriveJawBone: null,
    flipJawAxis: false,
    curClose: 0,
    curOpenAh: 0,
    curRoundOo: 0,
    curWideEe: 0,
    curSmile: 0,
    curSnarl: 0,
    curUpperMouthCurve: 0,
    curUpperTeethCurve: 0,
    curLowerTeethCurve: 0,
    curMouthSize: 0,
    curTeeth: 0,
    curPursed: 0,
    curUpperTeeth: 0,
    curLowerTeeth: 0,
    curUpperTeethDepth: 0,
    curLowerTeethDepth: 0,
    curUpperTeethThickness: 0,
    curLowerTeethThickness: 0,
    upperTeethRootY: teethBoundY(upperTeeth, 'max'),
    lowerTeethRootY: teethBoundY(lowerTeeth, 'min'),
    curTongueWidth: 0,
    curTongueOut: 0,
    curTongueLift: 0,
    curTongueTip: 0,
    directMorphIndexMap,
    curMorphOverrides: new Map(),
    curJawDirect: 0,
    curDirectMix: 0,
    hasActiveTarget,
  };
}

function setAllMorphIndices(inf: number[], indices: number[], value: number) {
  const v = THREE.MathUtils.clamp(value, 0, 1.35);
  for (let i = 0; i < indices.length; i++) {
    inf[indices[i]] = v;
  }
}

/**
 * Smoothly applies the sampled `SpeechVisemeFrame` onto sculpted mouth morph targets,
 * CC4/CC5/ARKit/VRM external blendshapes, synchronized 3D upper teeth, lower teeth & tongue,
 * CC_Base_JawRoot / Tongue bones, or fallback flat mouth.
 * Zero heap allocations per call.
 */
export function applySpeechVisemeToMouth(
  targets: MouthAnimTargets,
  frame: SpeechVisemeFrame,
  dt: number
): void {
  if (!targets.hasActiveTarget) return;

  const safeDt = Math.min(Math.max(dt, 0.001), 0.1);

  const tgtClose = frame.isSpeaking ? THREE.MathUtils.clamp(frame.close, 0, 1) : 0;
  const openFade = 1 - tgtClose;
  const pursedIn = frame.isSpeaking ? THREE.MathUtils.clamp(frame.pursed ?? 0, 0, 1) : 0;
  const tgtOpenAh = frame.isSpeaking ? THREE.MathUtils.clamp(frame.openAh, 0, 1.4) * openFade * (1 - pursedIn * 0.85) : 0;
  const tgtRoundOo = frame.isSpeaking ? THREE.MathUtils.clamp(frame.roundOo + pursedIn * 0.9, 0, 1.4) * openFade : 0;
  const tgtWideEe = frame.isSpeaking ? THREE.MathUtils.clamp(frame.wideEe, 0, 1.4) * openFade * (1 - pursedIn) : 0;
  const tgtSmile = frame.isSpeaking ? THREE.MathUtils.clamp(frame.smile, 0, 1.4) * (1 - pursedIn * 0.8) : 0;
  const snarlIn = THREE.MathUtils.clamp(frame.snarl, -1, 1);
  const tgtSnarl = frame.isSpeaking ? snarlIn * openFade : 0;
  const upperMouthCurveIn = THREE.MathUtils.clamp(frame.upperMouthCurve ?? 0, -1, 1.35);
  const tgtUpperMouthCurve = frame.isSpeaking ? upperMouthCurveIn * openFade : 0;
  const upperTeethCurveIn = THREE.MathUtils.clamp(frame.upperTeethCurve ?? 0, -1, 1.35);
  const tgtUpperTeethCurve = frame.isSpeaking ? upperTeethCurveIn * openFade : 0;
  const lowerTeethCurveIn = THREE.MathUtils.clamp(frame.lowerTeethCurve ?? 0, -1.35, 1.35);
  const tgtLowerTeethCurve = frame.isSpeaking ? lowerTeethCurveIn * openFade : 0;
  const mouthSizeIn = THREE.MathUtils.clamp(frame.mouthSize ?? 0, -0.65, 0.55);
  const tgtMouthSize = frame.isSpeaking ? mouthSizeIn : 0;
  const tgtTeeth = frame.isSpeaking ? THREE.MathUtils.clamp(frame.teeth ?? 0, 0, 1.4) * openFade : 0;
  const tgtUpperTeeth = frame.isSpeaking ? THREE.MathUtils.clamp(frame.upperTeeth ?? 0, -1, 1) : 0;
  const tgtLowerTeeth = frame.isSpeaking ? THREE.MathUtils.clamp(frame.lowerTeeth ?? 0, -1, 1) : 0;
  const tgtUpperTeethDepth = frame.isSpeaking ? THREE.MathUtils.clamp(frame.upperTeethDepth ?? 0, -1, 1) : 0;
  const tgtLowerTeethDepth = frame.isSpeaking ? THREE.MathUtils.clamp(frame.lowerTeethDepth ?? 0, -1, 1) : 0;
  const tgtUpperTeethThickness = frame.isSpeaking ? THREE.MathUtils.clamp(frame.upperTeethThickness ?? 0, -1, 1) : 0;
  const tgtLowerTeethThickness = frame.isSpeaking ? THREE.MathUtils.clamp(frame.lowerTeethThickness ?? 0, -1, 1) : 0;
  const tgtTongueWidth = frame.isSpeaking ? THREE.MathUtils.clamp(frame.tongueWidth ?? 0, -1, 1) : 0;
  const tgtTongueOut = frame.isSpeaking ? THREE.MathUtils.clamp(frame.tongueOut ?? 0, -1, 1) : 0;
  const tgtTongueLift = frame.isSpeaking ? THREE.MathUtils.clamp(frame.tongueLift ?? 0, -1, 1) : 0;
  const tgtTongueTip = frame.isSpeaking ? THREE.MathUtils.clamp(frame.tongueTip ?? 0, -1, 1) : 0;

  // Snappy attack so consonant/vowel transitions read crisply; smooth release back to neutral
  const dampRate = (cur: number, tgt: number) => (tgt > cur ? 70 : 45);

  targets.curClose = THREE.MathUtils.damp(targets.curClose, tgtClose, dampRate(targets.curClose, tgtClose), safeDt);
  targets.curOpenAh = THREE.MathUtils.damp(targets.curOpenAh, tgtOpenAh, dampRate(targets.curOpenAh, tgtOpenAh), safeDt);
  targets.curRoundOo = THREE.MathUtils.damp(targets.curRoundOo, tgtRoundOo, dampRate(targets.curRoundOo, tgtRoundOo), safeDt);
  targets.curWideEe = THREE.MathUtils.damp(targets.curWideEe, tgtWideEe, dampRate(targets.curWideEe, tgtWideEe), safeDt);
  targets.curSmile = THREE.MathUtils.damp(targets.curSmile, tgtSmile, dampRate(targets.curSmile, tgtSmile), safeDt);
  targets.curSnarl = THREE.MathUtils.damp(targets.curSnarl, tgtSnarl, dampRate(targets.curSnarl, tgtSnarl), safeDt);
  targets.curUpperMouthCurve = THREE.MathUtils.damp(
    targets.curUpperMouthCurve,
    tgtUpperMouthCurve,
    dampRate(targets.curUpperMouthCurve, tgtUpperMouthCurve),
    safeDt
  );
  targets.curUpperTeethCurve = THREE.MathUtils.damp(
    targets.curUpperTeethCurve,
    tgtUpperTeethCurve,
    dampRate(targets.curUpperTeethCurve, tgtUpperTeethCurve),
    safeDt
  );
  targets.curLowerTeethCurve = THREE.MathUtils.damp(
    targets.curLowerTeethCurve,
    tgtLowerTeethCurve,
    dampRate(targets.curLowerTeethCurve, tgtLowerTeethCurve),
    safeDt
  );
  targets.curMouthSize = THREE.MathUtils.damp(targets.curMouthSize, tgtMouthSize, 60, safeDt);
  targets.curTeeth = THREE.MathUtils.damp(targets.curTeeth, tgtTeeth, dampRate(targets.curTeeth, tgtTeeth), safeDt);
  targets.curPursed = THREE.MathUtils.damp(targets.curPursed, pursedIn, 60, safeDt);
  targets.curUpperTeeth = THREE.MathUtils.damp(targets.curUpperTeeth, tgtUpperTeeth, 60, safeDt);
  targets.curLowerTeeth = THREE.MathUtils.damp(targets.curLowerTeeth, tgtLowerTeeth, 60, safeDt);
  targets.curUpperTeethDepth = THREE.MathUtils.damp(targets.curUpperTeethDepth, tgtUpperTeethDepth, 60, safeDt);
  targets.curLowerTeethDepth = THREE.MathUtils.damp(targets.curLowerTeethDepth, tgtLowerTeethDepth, 60, safeDt);
  targets.curUpperTeethThickness = THREE.MathUtils.damp(targets.curUpperTeethThickness, tgtUpperTeethThickness, 60, safeDt);
  targets.curLowerTeethThickness = THREE.MathUtils.damp(targets.curLowerTeethThickness, tgtLowerTeethThickness, 60, safeDt);
  targets.curTongueWidth = THREE.MathUtils.damp(targets.curTongueWidth, tgtTongueWidth, 60, safeDt);
  targets.curTongueOut = THREE.MathUtils.damp(targets.curTongueOut, tgtTongueOut, 60, safeDt);
  targets.curTongueLift = THREE.MathUtils.damp(targets.curTongueLift, tgtTongueLift, 60, safeDt);
  targets.curTongueTip = THREE.MathUtils.damp(targets.curTongueTip, tgtTongueTip, 60, safeDt);

  // Snap tiny residuals cleanly to exact 0 when silent so resting pose stays pristine
  if (!frame.isSpeaking) {
    if (targets.curClose < 1e-4) targets.curClose = 0;
    if (targets.curOpenAh < 1e-4) targets.curOpenAh = 0;
    if (targets.curRoundOo < 1e-4) targets.curRoundOo = 0;
    if (targets.curWideEe < 1e-4) targets.curWideEe = 0;
    if (targets.curSmile < 1e-4) targets.curSmile = 0;
    if (Math.abs(targets.curSnarl) < 1e-4) targets.curSnarl = 0;
    if (Math.abs(targets.curUpperMouthCurve) < 1e-4) targets.curUpperMouthCurve = 0;
    if (Math.abs(targets.curUpperTeethCurve) < 1e-4) targets.curUpperTeethCurve = 0;
    if (Math.abs(targets.curLowerTeethCurve) < 1e-4) targets.curLowerTeethCurve = 0;
    if (Math.abs(targets.curMouthSize) < 1e-4) targets.curMouthSize = 0;
    if (targets.curTeeth < 1e-4) targets.curTeeth = 0;
    if (targets.curPursed < 1e-4) targets.curPursed = 0;
    if (Math.abs(targets.curUpperTeeth) < 1e-4) targets.curUpperTeeth = 0;
    if (Math.abs(targets.curLowerTeeth) < 1e-4) targets.curLowerTeeth = 0;
    if (Math.abs(targets.curUpperTeethDepth) < 1e-4) targets.curUpperTeethDepth = 0;
    if (Math.abs(targets.curLowerTeethDepth) < 1e-4) targets.curLowerTeethDepth = 0;
    if (Math.abs(targets.curUpperTeethThickness) < 1e-4) targets.curUpperTeethThickness = 0;
    if (Math.abs(targets.curLowerTeethThickness) < 1e-4) targets.curLowerTeethThickness = 0;
    if (Math.abs(targets.curTongueWidth) < 1e-4) targets.curTongueWidth = 0;
    if (Math.abs(targets.curTongueOut) < 1e-4) targets.curTongueOut = 0;
    if (Math.abs(targets.curTongueLift) < 1e-4) targets.curTongueLift = 0;
    if (Math.abs(targets.curTongueTip) < 1e-4) targets.curTongueTip = 0;
  }

  const tgtDirectMix = frame.isSpeaking && frame.useDirectMorphs ? 1 : 0;
  targets.curDirectMix = THREE.MathUtils.damp(targets.curDirectMix, tgtDirectMix, 55, safeDt);
  if (targets.curDirectMix < 1e-4) targets.curDirectMix = 0;
  else if (targets.curDirectMix > 0.9999) targets.curDirectMix = 1;

  const tgtJawDirect =
    frame.isSpeaking && typeof frame.jawBoneAmount === 'number'
      ? THREE.MathUtils.clamp(frame.jawBoneAmount, 0, 1.35)
      : 0;
  targets.curJawDirect = THREE.MathUtils.damp(
    targets.curJawDirect,
    tgtJawDirect,
    dampRate(targets.curJawDirect, tgtJawDirect),
    safeDt
  );
  if (targets.curJawDirect < 1e-4) targets.curJawDirect = 0;

  const effScale = Math.max(0.35, 1 + targets.curMouthSize);
  const extIntensity = THREE.MathUtils.clamp(frame.mouthIntensity ?? 1, 0.15, 1.5);
  const autoScale = (1 - targets.curDirectMix) * extIntensity;

  // Clear previously-active direct override indices before writing auto channels so dragging sliders down
  // or crossfading Direct <-> Auto never leaves stale non-ext morph weights on the mesh.
  if (!targets.hasNativeMouth && targets.curMorphOverrides.size > 0) {
    targets.curMorphOverrides.forEach((_val, key) => {
      const bindings = targets.directMorphIndexMap.get(key);
      if (!bindings) return;
      for (let bIdx = 0; bIdx < bindings.length; bIdx++) {
        const { mesh, idx } = bindings[bIdx];
        if (mesh.morphTargetInfluences) mesh.morphTargetInfluences[idx] = 0;
      }
    });
  }

  // 1. Update GPU morph target influences on OrganicBodyMesh, Mouth3DUpperTeeth, Mouth3DLowerTeeth, Mouth3DTongue, or external CC5/ARKit/VRM meshes
  for (let i = 0; i < targets.morphBindings.length; i++) {
    const b = targets.morphBindings[i];
    const inf = b.mesh.morphTargetInfluences;
    if (!inf) continue;

    if (b.hasNative) {
      // Exact proportional scaling around mouth center:
      // P_scaled - C = effScale * (P_rest - C + sum w_i * d_i) = (P_rest - C) + (effScale - 1) * (P_rest - C) + sum (effScale * w_i) * d_i
      if (b.indices.mouthScale >= 0) inf[b.indices.mouthScale] = effScale - 1;
      if (b.indices.mouthClose >= 0) inf[b.indices.mouthClose] = targets.curClose * effScale;
      if (b.indices.mouthOpenAh >= 0) inf[b.indices.mouthOpenAh] = targets.curOpenAh * effScale;
      if (b.indices.mouthRoundOo >= 0) inf[b.indices.mouthRoundOo] = targets.curRoundOo * effScale;
      if (b.indices.mouthWideEe >= 0) inf[b.indices.mouthWideEe] = targets.curWideEe * effScale;
      if (b.indices.mouthSmile >= 0) inf[b.indices.mouthSmile] = targets.curSmile * effScale;
      if (b.indices.mouthSnarl >= 0) inf[b.indices.mouthSnarl] = targets.curSnarl * effScale;
      if (b.indices.mouthUpperCurve >= 0) {
        if (b.mesh.name === 'Mouth3DUpperTeeth') {
          inf[b.indices.mouthUpperCurve] = targets.curUpperTeethCurve * effScale;
        } else if (b.mesh.name === 'Mouth3DLowerTeeth' || b.mesh.name === 'Mouth3DTongue') {
          inf[b.indices.mouthUpperCurve] = 0;
        } else {
          inf[b.indices.mouthUpperCurve] = targets.curUpperMouthCurve * effScale;
        }
      }
      if (b.mouthLowerCurveIdx >= 0) {
        inf[b.mouthLowerCurveIdx] =
          b.mesh.name === 'Mouth3DLowerTeeth' ? targets.curLowerTeethCurve * effScale : 0;
      }
      continue;
    }

    // External GLB blendshapes (CC4/CC5 ExpressionSet 6, ARKit 52, VRM)
    // Scaled by autoScale = (1 - curDirectMix) * mouthIntensity so Direct Morph sculpts never fight auto presets.
    const ext = b.ext;
    const extAutoScale = autoScale * effScale;
    const rawOpenVal =
      targets.curOpenAh * 0.92 +
      targets.curRoundOo * 0.32 +
      targets.curWideEe * 0.22 +
      targets.curTeeth * 0.25 -
      targets.curClose * 0.65;
    if (ext.open.length > 0) {
      setAllMorphIndices(inf, ext.open, Math.min(1, rawOpenVal) * extAutoScale);
    }
    if (ext.openExtreme.length > 0) {
      setAllMorphIndices(inf, ext.openExtreme, Math.max(0, (rawOpenVal - 0.85) * 1.4) * extAutoScale);
    }
    if (ext.close.length > 0) {
      setAllMorphIndices(inf, ext.close, targets.curClose * autoScale);
    }
    if (ext.round.length > 0) {
      setAllMorphIndices(inf, ext.round, targets.curRoundOo * (1 - targets.curPursed * 0.35) * extAutoScale);
    }
    if (ext.pucker.length > 0) {
      const shrinkPurseBoost = Math.max(0, 1 - effScale) * 0.55;
      const enlargePurseDamp = effScale > 1 ? 1 / Math.sqrt(effScale) : 1;
      setAllMorphIndices(
        inf,
        ext.pucker,
        (Math.max(targets.curPursed, targets.curRoundOo * 0.6) * enlargePurseDamp + shrinkPurseBoost) * autoScale
      );
    }
    if (ext.wide.length > 0) {
      setAllMorphIndices(inf, ext.wide, targets.curWideEe * extAutoScale);
    }
    if (ext.smile.length > 0) {
      setAllMorphIndices(inf, ext.smile, targets.curSmile * extAutoScale);
    }
    if (ext.snarlUp.length > 0) {
      setAllMorphIndices(
        inf,
        ext.snarlUp,
        (Math.max(0, targets.curSnarl) +
          Math.max(0, targets.curUpperMouthCurve) * 0.75 +
          targets.curTeeth * 0.35) *
          extAutoScale
      );
    }
    if (ext.snarlDown.length > 0) {
      setAllMorphIndices(
        inf,
        ext.snarlDown,
        (Math.max(0, -targets.curSnarl) + Math.max(0, -targets.curUpperMouthCurve) * 0.55) * autoScale
      );
    }
    if (ext.lowerDrop.length > 0) {
      setAllMorphIndices(inf, ext.lowerDrop, (targets.curTeeth * 0.45 + targets.curOpenAh * 0.18) * autoScale);
    }
    if (ext.dental.length > 0) {
      setAllMorphIndices(inf, ext.dental, targets.curTeeth * 0.85 * autoScale);
    }
    if (ext.tongueOut.length > 0) {
      setAllMorphIndices(inf, ext.tongueOut, Math.max(0, targets.curTongueOut) * autoScale);
    }
    if (ext.tongueIn.length > 0) {
      setAllMorphIndices(inf, ext.tongueIn, Math.max(0, -targets.curTongueOut) * autoScale);
    }
    if (ext.tongueUp.length > 0) {
      setAllMorphIndices(
        inf,
        ext.tongueUp,
        Math.max(0, targets.curTongueLift + (ext.tongueTipUp.length === 0 ? targets.curTongueTip * 0.65 : 0)) * autoScale
      );
    }
    if (ext.tongueDown.length > 0) {
      setAllMorphIndices(
        inf,
        ext.tongueDown,
        Math.max(0, -targets.curTongueLift + (ext.tongueTipDown.length === 0 ? -targets.curTongueTip * 0.65 : 0)) * autoScale
      );
    }
    if (ext.tongueTipUp.length > 0) {
      setAllMorphIndices(inf, ext.tongueTipUp, Math.max(0, targets.curTongueTip) * autoScale);
    }
    if (ext.tongueTipDown.length > 0) {
      setAllMorphIndices(inf, ext.tongueTipDown, Math.max(0, -targets.curTongueTip) * autoScale);
    }
    if (ext.tongueWide.length > 0) {
      setAllMorphIndices(inf, ext.tongueWide, Math.max(0, targets.curTongueWidth) * autoScale);
    }
    if (ext.tongueNarrow.length > 0) {
      setAllMorphIndices(inf, ext.tongueNarrow, Math.max(0, -targets.curTongueWidth) * autoScale);
    }
    // CC5 Teeth offset morphs (Teeth_Up/Down/Fwd/Back_U & _D)
    if (ext.teethDownU.length > 0) {
      setAllMorphIndices(
        inf,
        ext.teethDownU,
        (Math.max(0, targets.curUpperTeeth) + Math.max(0, -targets.curUpperTeethCurve) * 0.35) * autoScale
      );
    }
    if (ext.teethUpU.length > 0) {
      setAllMorphIndices(
        inf,
        ext.teethUpU,
        (Math.max(0, -targets.curUpperTeeth) + Math.max(0, targets.curUpperTeethCurve) * 0.35) * autoScale
      );
    }
    if (ext.teethFwdU.length > 0) setAllMorphIndices(inf, ext.teethFwdU, Math.max(0, targets.curUpperTeethDepth) * autoScale);
    if (ext.teethBackU.length > 0) setAllMorphIndices(inf, ext.teethBackU, Math.max(0, -targets.curUpperTeethDepth) * autoScale);
    if (ext.teethUpD.length > 0) {
      setAllMorphIndices(
        inf,
        ext.teethUpD,
        (Math.max(0, targets.curLowerTeeth) + Math.max(0, targets.curLowerTeethCurve) * 0.35) * autoScale
      );
    }
    if (ext.teethDownD.length > 0) {
      setAllMorphIndices(
        inf,
        ext.teethDownD,
        (Math.max(0, -targets.curLowerTeeth) + Math.max(0, -targets.curLowerTeethCurve) * 0.35) * autoScale
      );
    }
    if (ext.teethFwdD.length > 0) setAllMorphIndices(inf, ext.teethFwdD, Math.max(0, targets.curLowerTeethDepth) * autoScale);
    if (ext.teethBackD.length > 0) setAllMorphIndices(inf, ext.teethBackD, Math.max(0, -targets.curLowerTeethDepth) * autoScale);
  }

  // 1b. Apply smooth direct native GLB shape-key overrides (e.g. artist-sculpted CC5/ARKit visemes)
  if (!targets.hasNativeMouth && targets.directMorphIndexMap.size > 0) {
    const incoming = frame.isSpeaking ? frame.morphOverrides : undefined;
    if (incoming) {
      for (const key in incoming) {
        if (!targets.curMorphOverrides.has(key) && targets.directMorphIndexMap.has(key)) {
          targets.curMorphOverrides.set(key, 0);
        }
      }
    }
    if (targets.curMorphOverrides.size > 0) {
      targets.curMorphOverrides.forEach((curVal, key) => {
        const rawTgt = incoming && typeof incoming[key] === 'number' ? incoming[key] : 0;
        const normKey = normalizeMorphKey(key);
        const isPurseOrTight =
          normKey.includes('pucker') ||
          normKey.includes('purse') ||
          normKey.includes('tight') ||
          normKey.includes('close') ||
          normKey.includes('press');
        const sizeMult = isPurseOrTight
          ? effScale < 1
            ? 1 + (1 - effScale) * 0.35
            : 1 / Math.sqrt(effScale)
          : effScale;
        const tgtVal = THREE.MathUtils.clamp(rawTgt * sizeMult, 0, 1.35);
        let nextVal = THREE.MathUtils.damp(curVal, tgtVal, dampRate(curVal, tgtVal), safeDt);
        if (tgtVal === 0 && nextVal < 1e-4) nextVal = 0;

        const bindings = targets.directMorphIndexMap.get(key);
        if (bindings) {
          for (let bIdx = 0; bIdx < bindings.length; bIdx++) {
            const { mesh, idx } = bindings[bIdx];
            const inf = mesh.morphTargetInfluences;
            if (!inf) continue;
            inf[idx] = Math.min(1.35, inf[idx] + nextVal);
          }
        }

        if (nextVal === 0 && tgtVal === 0) {
          targets.curMorphOverrides.delete(key);
        } else {
          targets.curMorphOverrides.set(key, nextVal);
        }
      });
    }
  }

  // 2. Synchronize sculpted 3D upper teeth, lower teeth & tongue rigid baseline inside Mouth3DCavityContents
  const { openTravel, closeTravel, dropHeight, vCorner, effSmile = 0.006 } = targets.metrics;
  const vMouthCenter = vCorner - 0.5 * (effSmile + dropHeight);

  if (targets.upperTeeth) {
    const upperLiftY =
      (targets.curOpenAh * (openTravel * 0.06) +
        targets.curTeeth * (openTravel * 0.12) -
        targets.curClose * (dropHeight * 0.05)) *
      effScale;
    const upperScaleY = Math.max(0.1, 1 + targets.curUpperTeethThickness * 0.9);
    const upperMorphedRootY = vMouthCenter + effScale * (targets.upperTeethRootY - vMouthCenter);
    targets.upperTeeth.scale.y = targets.upperTeethRestScale.y * upperScaleY;
    targets.upperTeeth.position.set(
      targets.upperTeethRestPos.x,
      targets.upperTeethRestPos.y +
        upperLiftY +
        targets.curUpperTeeth * -dropHeight * 0.9 * effScale +
        upperMorphedRootY * targets.upperTeethRestScale.y * (1 - upperScaleY),
      targets.upperTeethRestPos.z + targets.curUpperTeethDepth * dropHeight * 0.9 * effScale
    );
    targets.upperTeeth.rotation.x =
      targets.upperTeethRestRotX - targets.curOpenAh * 0.04 + targets.curClose * 0.03;
  }

  // Lower jaw vertical displacement in mouth-local V (+Y is up, -Y is down)
  const lowerRigidDropY =
    targets.curOpenAh * (openTravel * 0.22) + targets.curTeeth * (openTravel * 0.12);
  const lowerRigidRiseClose = targets.curClose * Math.min(closeTravel * 0.2, dropHeight * 0.2);
  const netLowerRigidY = (lowerRigidRiseClose - lowerRigidDropY) * effScale;

  if (targets.lowerTeeth) {
    const lowerScaleY = Math.max(0.1, 1 + targets.curLowerTeethThickness * 0.9);
    const lowerMorphedRootY = vMouthCenter + effScale * (targets.lowerTeethRootY - vMouthCenter);
    targets.lowerTeeth.scale.y = targets.lowerTeethRestScale.y * lowerScaleY;
    targets.lowerTeeth.position.set(
      targets.lowerTeethRestPos.x,
      targets.lowerTeethRestPos.y +
        netLowerRigidY +
        targets.curLowerTeeth * dropHeight * 0.9 * effScale +
        lowerMorphedRootY * targets.lowerTeethRestScale.y * (1 - lowerScaleY),
      targets.lowerTeethRestPos.z -
        targets.curOpenAh * (openTravel * 0.04) * effScale -
        targets.curClose * 0.0012 * effScale +
        targets.curLowerTeethDepth * dropHeight * 0.9 * effScale
    );
    targets.lowerTeeth.rotation.x =
      targets.lowerTeethRestRotX + targets.curOpenAh * 0.1 - targets.curClose * 0.04;
  }

  if (targets.tongue) {
    const fullJawDrop =
      targets.curOpenAh * openTravel * 0.72 +
      targets.curRoundOo * openTravel * 0.22 +
      targets.curSnarl * openTravel * 0.14;
    const fullJawRise = targets.curClose * Math.min(closeTravel * 0.36, dropHeight * 0.35);
    const tongueArticulateLift = targets.curWideEe * 0.0022 + targets.curRoundOo * 0.0012;
    const tongueY = ((fullJawRise - fullJawDrop) * 0.65 + tongueArticulateLift) * effScale;
    const tongueZ =
      targets.curOpenAh * 0.0018 +
      targets.curWideEe * 0.0015 -
      targets.curClose * 0.003 -
      targets.curRoundOo * 0.0016;
    targets.tongue.position.set(
      targets.tongueRestPos.x,
      targets.tongueRestPos.y + tongueY + targets.curTongueLift * dropHeight * 0.5 * effScale,
      targets.tongueRestPos.z + tongueZ + targets.curTongueOut * openTravel * 0.9
    );
    targets.tongue.rotation.x =
      targets.tongueRestRotX +
      targets.curOpenAh * 0.12 -
      targets.curWideEe * 0.1 -
      targets.curClose * 0.06 -
      targets.curTongueTip * 0.5;
    const restScale = targets.tongue.userData._mouthAnimRestScale as THREE.Vector3 | undefined;
    if (restScale) {
      const wide = 1 + targets.curTongueWidth * 0.45;
      targets.tongue.scale.set(
        restScale.x * wide,
        restScale.y * (1 + targets.curTongueWidth * 0.3),
        restScale.z
      );
    }
  }

  // 3. Fallback for legacy non-recessed flat/open mouths (only when no sculpted morph targets exist)
  if (targets.morphBindings.length === 0 && targets.fallbackFlatMouth) {
    const openAmt = THREE.MathUtils.clamp(
      targets.curOpenAh * 0.85 + targets.curRoundOo * 0.4 + targets.curWideEe * 0.25,
      0,
      1
    );
    const scaleY = Math.max(0.22, (1 + openAmt * 0.75 - targets.curClose * 0.68) * effScale);
    const scaleX = Math.max(0.35, (1 + targets.curWideEe * 0.28 + targets.curSmile * 0.14 - targets.curRoundOo * 0.34) * effScale);
    targets.fallbackFlatMouth.scale.set(
      targets.fallbackFlatMouthRestScale.x * scaleX,
      targets.fallbackFlatMouthRestScale.y * scaleY,
      targets.fallbackFlatMouthRestScale.z
    );
    targets.fallbackFlatMouth.position.y =
      targets.fallbackFlatMouthRestPosY - openAmt * 0.008 * effScale;
  }

  // 4. External Jaw bone (CC_Base_JawRoot, generic Jaw) — uses character-space hinge axis
  // Auto-drives when no jawOpen blendshape exists OR on CC_Base hybrid rigs (where Jaw_Open requires CC_Base_JawRoot
  // rotation to drop the chin, lower teeth, and tongue). Explicit forceDriveJawBone boolean overrides auto mode.
  const autoDriveJaw = !targets.hasExternalJawOpenMorph || targets.isCCBaseHybrid || targets.curJawDirect > 1e-4;
  const shouldDriveJaw =
    targets.jawRig !== null &&
    !targets.hasNativeMouth &&
    (targets.forceDriveJawBone === null ? autoDriveJaw : targets.forceDriveJawBone);
  if (shouldDriveJaw && targets.jawRig) {
    const dir = targets.flipJawAxis ? -1 : 1;
    // CC_Base_JawRoot uses ~22–28 deg (0.38–0.48 rad) for Jaw_Open; scale cleanly with vowel/consonant energy
    const jawScale = targets.isCCBaseHybrid ? 0.95 : targets.hasExternalJawOpenMorph ? 0.55 : 1.0;
    const autoJawAngle =
      dir *
      jawScale *
      extIntensity *
      effScale *
      (targets.curOpenAh * 0.36 +
        targets.curRoundOo * 0.16 +
        targets.curWideEe * 0.1 +
        targets.curTeeth * 0.1 +
        Math.max(0, targets.curSnarl) * 0.06) *
      (1 - targets.curClose * 0.92);
    const directJawAngle = dir * targets.curJawDirect * effScale * 0.45;
    const jawAngle = THREE.MathUtils.lerp(autoJawAngle, directJawAngle, targets.curDirectMix);
    _tmpQuatDelta.setFromAxisAngle(targets.jawRig.openAxisParent, jawAngle);
    targets.jawRig.bone.quaternion.copy(_tmpQuatDelta).multiply(targets.jawRig.restQuat);
  } else if (targets.jawRig && !targets.hasNativeMouth) {
    // Keep jaw bone cleanly at rest when blendshapes handle opening
    targets.jawRig.bone.quaternion.copy(targets.jawRig.restQuat);
  }

  // 5. External Upper & Lower Teeth bones (CC_Base_Teeth01 = Upper, CC_Base_Teeth02 = Lower)
  // Always active in both Simple Sliders and Character Morphs sculpt mode so top & bottom teeth
  // can be independently shifted up/down, forward/back, and scaled shorter/taller per viseme.
  if (targets.upperTeethBoneRig) {
    const uRig = targets.upperTeethBoneRig;
    // upperTeeth: -1 = up (tucked/hidden), +1 = down (dropped)
    // upperTeethDepth: -1 = back, +1 = forward
    // upperTeethThickness: -1 = short, +1 = tall
    _tmpAxis.copy(uRig.upTravelParent).multiplyScalar(-targets.curUpperTeeth);
    _tmpAxisB.copy(uRig.forwardTravelParent).multiplyScalar(targets.curUpperTeethDepth);
    uRig.bone.position.copy(uRig.restPos).add(_tmpAxis).add(_tmpAxisB);
    const upperHeightDelta = Math.max(0.15, 1 + targets.curUpperTeethThickness * 0.85) - 1;
    uRig.bone.scale.set(
      uRig.restScale.x * (1 + upperHeightDelta * Math.abs(uRig.upAxisBoneLocal.x)),
      uRig.restScale.y * (1 + upperHeightDelta * Math.abs(uRig.upAxisBoneLocal.y)),
      uRig.restScale.z * (1 + upperHeightDelta * Math.abs(uRig.upAxisBoneLocal.z))
    );
  }
  if (targets.lowerTeethBoneRig) {
    const lRig = targets.lowerTeethBoneRig;
    // lowerTeeth: -1 = down (tucked/hidden), +1 = up (raised)
    // lowerTeethDepth: -1 = back, +1 = forward
    // lowerTeethThickness: -1 = short, +1 = tall
    _tmpAxis.copy(lRig.upTravelParent).multiplyScalar(targets.curLowerTeeth);
    _tmpAxisB.copy(lRig.forwardTravelParent).multiplyScalar(targets.curLowerTeethDepth);
    lRig.bone.position.copy(lRig.restPos).add(_tmpAxis).add(_tmpAxisB);
    const lowerHeightDelta = Math.max(0.15, 1 + targets.curLowerTeethThickness * 0.85) - 1;
    lRig.bone.scale.set(
      lRig.restScale.x * (1 + lowerHeightDelta * Math.abs(lRig.upAxisBoneLocal.x)),
      lRig.restScale.y * (1 + lowerHeightDelta * Math.abs(lRig.upAxisBoneLocal.y)),
      lRig.restScale.z * (1 + lowerHeightDelta * Math.abs(lRig.upAxisBoneLocal.z))
    );
  }

  // 6. External Tongue bones (CC_Base_Tongue01..03)
  if (targets.tongueBones.length > 0 && !targets.tongue) {
    const dir = targets.flipJawAxis ? -1 : 1;
    const rootBone = targets.tongueBones[0];
    const liftAngle = dir * (-targets.curTongueLift * 0.32 + targets.curOpenAh * 0.06);
    _tmpQuatDelta.setFromAxisAngle(rootBone.openAxisParent, liftAngle);
    rootBone.bone.quaternion.copy(_tmpQuatDelta).multiply(rootBone.restQuat);
    _tmpAxis.copy(rootBone.forwardTravelParent).multiplyScalar(targets.curTongueOut);
    rootBone.bone.position.copy(rootBone.restPos).add(_tmpAxis);

    if (targets.tongueBones.length > 1) {
      const tipBone = targets.tongueBones[targets.tongueBones.length - 1];
      const tipAngle = dir * (-targets.curTongueTip * 0.45);
      _tmpQuatDelta.setFromAxisAngle(tipBone.openAxisParent, tipAngle);
      tipBone.bone.quaternion.copy(_tmpQuatDelta).multiply(tipBone.restQuat);
    }
  }
}

/**
 * Produces a human-readable diagnostic report of a loaded 3D character's facial bones & blendshapes
 * for the Voice Studio Rig Inspector (helps debug CC4/CC5/iClone/Blender GLB exports).
 */
export function inspectCharacterVoiceRig(root: THREE.Object3D): VoiceRigInspectionReport {
  let meshCount = 0;
  let totalMorphTargets = 0;
  let hasNative = false;
  let hasFlat = false;
  const meshesWithMorphs: { name: string; morphCount: number; sampleNames: string[] }[] = [];
  const allMorphSet = new Set<string>();
  const allBones: string[] = [];
  const matchedMouthChannels: Record<string, string[]> = {};
  const matchedFaceChannels: Record<string, string[]> = {};
  let jawBoneName: string | null = null;
  let headBoneName: string | null = null;
  const tongueBoneNames: string[] = [];
  const teethBoneNames: string[] = [];
  const eyeBoneNames: string[] = [];
  const materials: VoiceRigInspectionReport['materials'] = [];
  const seenMatKeys = new Set<string>();

  root.traverse((obj) => {
    if (obj.name === 'CharOpenMouth' || obj.name === 'CharMouth') hasFlat = true;
    if ((obj as THREE.Bone).isBone) {
      allBones.push(obj.name);
      const low = obj.name.toLowerCase();
      if (!jawBoneName && isJawBoneName(obj.name)) jawBoneName = obj.name;
      else if (isTongueBoneName(obj.name)) tongueBoneNames.push(obj.name);
      else if (low.includes('teeth') || low.includes('tooth')) teethBoneNames.push(obj.name);
      else if ((low.includes('eye') && !low.includes('brow') && !low.includes('lash') && !low.includes('lid'))) {
        eyeBoneNames.push(obj.name);
      }
      if (!headBoneName && low.includes('head') && !low.includes('end') && !low.includes('top') && !low.includes('nub')) {
        headBoneName = obj.name;
      }
    }

    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    meshCount++;
    const matArr = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of matArr) {
      if (!m) continue;
      const key = `${mesh.name || 'mesh'}::${m.name || 'mat'}`;
      if (seenMatKeys.has(key)) continue;
      seenMatKeys.add(key);
      const std = m as THREE.MeshStandardMaterial;
      materials.push({
        name: m.name || '(unnamed)',
        meshName: mesh.name || '(mesh)',
        transparent: Boolean(std.transparent),
        roughness: typeof std.roughness === 'number' ? Number(std.roughness.toFixed(2)) : 0,
        metalness: typeof std.metalness === 'number' ? Number(std.metalness.toFixed(2)) : 0,
      });
    }
    const dict = mesh.morphTargetDictionary;
    if (!dict) return;
    const names = Object.keys(dict);
    if (names.length === 0) return;

    totalMorphTargets += names.length;
    meshesWithMorphs.push({
      name: mesh.name || '(unnamed mesh)',
      morphCount: names.length,
      sampleNames: names.slice(0, 12),
    });
    names.forEach((n) => allMorphSet.add(n));

    if (MOUTH_MORPH_TARGET_NAMES.some((n) => dict[n] !== undefined)) {
      hasNative = true;
      for (const n of MOUTH_MORPH_TARGET_NAMES) {
        if (dict[n] !== undefined) {
          if (!matchedMouthChannels[n]) matchedMouthChannels[n] = [];
          matchedMouthChannels[n].push(`${mesh.name || 'mesh'}:${n}`);
        }
      }
      if (dict.mouthLowerCurve !== undefined) {
        if (!matchedMouthChannels.mouthLowerCurve) matchedMouthChannels.mouthLowerCurve = [];
        matchedMouthChannels.mouthLowerCurve.push(`${mesh.name || 'mesh'}:mouthLowerCurve`);
      }
    } else {
      classifyExternalMouthMorphs(dict, matchedMouthChannels);
    }

    // Also detect CC5 Extended / ARKit eye, blink, look & brow blendshapes for the report
    for (const rawName of names) {
      const norm = normalizeMorphKey(rawName);
      const pushFace = (k: string) => {
        if (!matchedFaceChannels[k]) matchedFaceChannels[k] = [];
        if (!matchedFaceChannels[k].includes(rawName)) matchedFaceChannels[k].push(rawName);
      };
      if (norm.includes('eyeblink') || norm === 'blink' || norm.includes('eyesclosed')) pushFace('eyeBlink');
      else if (norm.includes('eyewide') || norm.includes('eyeswide') || norm.startsWith('eyeupperlidup')) pushFace('eyeWide');
      else if (norm.startsWith('eyesquint') || norm.startsWith('eyecheekraise')) pushFace('eyeSquint');
      else if (norm.startsWith('eyelook')) pushFace('eyeLook');
      else if (norm.includes('browinnerup') || norm.includes('browraisein')) pushFace('browInnerUp');
      else if (norm.includes('browouterup') || norm.includes('browraiseouter') || norm === 'browraise' || norm === 'browup') pushFace('browOuterUp');
      else if (norm.includes('browdown') || norm.includes('browdrop') || norm.includes('browangry') || norm.includes('browfurrow') || norm.startsWith('browlateral')) pushFace('browDown');
    }
  });

  const hasExtMouth = Object.keys(matchedMouthChannels).length > 0;
  const isCCBaseHybrid = Boolean(jawBoneName && !hasNative && /^cc_base_jaw/i.test(jawBoneName));
  let mode: VoiceRigInspectionReport['mode'] = 'none';
  if (hasNative) mode = 'characterMaker';
  else if (hasExtMouth && (jawBoneName || tongueBoneNames.length > 0)) mode = 'hybrid';
  else if (hasExtMouth) mode = 'blendshapes';
  else if (jawBoneName) mode = 'jawBone';
  else if (hasFlat) mode = 'fallbackFlat';

  return {
    mode,
    isCCBaseHybrid,
    meshCount,
    meshesWithMorphs,
    totalMorphTargets,
    matchedMouthChannels,
    matchedFaceChannels,
    jawBoneName,
    tongueBoneNames,
    teethBoneNames,
    eyeBoneNames,
    headBoneName,
    allMorphNames: Array.from(allMorphSet),
    allBoneNames: allBones,
    materials,
  };
}

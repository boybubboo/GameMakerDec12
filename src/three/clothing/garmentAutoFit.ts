import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import type {
  CharacterWardrobe,
  CustomAssetMeta,
  GarmentSlot,
  GarmentTailoringSpec,
  ObjectAttachBodyPart,
  RigBoneRole,
  WardrobeSlotEntry,
} from '../../types/maker';
import { getCachedAssetSync, type CustomModelInstance } from '../rendering/gltfAssetManager';
import { buildObjectMakerSceneGroup } from '../rendering/objectMakerBuilder';
import { disposeObject3D } from '../islandScene';
import { resolveTailoringSpec } from './clothingCatalog';
import {
  buildOrganicGarmentAssembly,
  DEFAULT_GARMENT_METRICS,
  type GarmentAttachBoneKey,
  type GarmentFitMetrics,
} from './organicGarmentBuilder';
import {
  createGarmentCollisionSolver,
  type GarmentCollisionSolver,
} from './garmentCollisionEngine';

export const WARDROBE_SLOT_ORDER: GarmentSlot[] = [
  'head',
  'neck',
  'mask',
  'top',
  'bottom',
  'socks',
  'footwear',
  'gloves',
  'belt',
  'back',
];

export type ResolvedBonesMap = Partial<Record<GarmentAttachBoneKey | 'neck' | 'spine', THREE.Object3D>>;

export interface CharacterMeasurement {
  metrics: GarmentFitMetrics;
  bones: ResolvedBonesMap;
  fallbackRoot: THREE.Object3D;
  charScale: number;
  headSeatLocal: THREE.Vector3;
  maskEyeLocal: THREE.Vector3;
  chestCenterLocal: THREE.Vector3;
  hipsCenterLocal: THREE.Vector3;
  limbDirLocal: Partial<Record<GarmentAttachBoneKey, THREE.Vector3>>;
}

export interface WardrobeAttachmentHandle {
  measurement: CharacterMeasurement;
  mountedNodes: THREE.Object3D[];
  update: (dt: number) => void;
  dispose: () => void;
}

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _scaleVec = new THREE.Vector3();
const _downAxis = new THREE.Vector3(0, -1, 0);

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.floor(THREE.MathUtils.clamp(p, 0, 1) * (sorted.length - 1)))
  );
  return sorted[idx];
}

function isIgnoredClothingHelper(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur.userData?.isWardrobeGarment) return true;
    const nm = cur.name ?? '';
    if (
      nm.startsWith('HeroEquip_') ||
      nm.startsWith('CharAddon_') ||
      nm.startsWith('Garment') ||
      nm.includes('Sword') ||
      nm.includes('Shield') ||
      nm.includes('Axe') ||
      nm.includes('Torch')
    ) {
      return true;
    }
    cur = cur.parent;
  }
  return false;
}

const BONE_NAME_PATTERNS: Record<GarmentAttachBoneKey | 'neck' | 'spine', RegExp[]> = {
  head: [/^head$/i, /(^|[:_.\-\s])head($|[:_.\-\s])/i],
  neck: [/^neck$/i, /(^|[:_.\-\s])neck($|[:_.\-\s])/i],
  chest: [/^chest$/i, /upperchest/i, /spine2/i, /spine_?0?2/i, /chest/i],
  spine: [/^spine$/i, /spine1/i, /spine_?0?1/i, /abdomen/i],
  hips: [/^hips$/i, /pelvis/i, /root_?hips/i],
  leftUpperArm: [/^leftupperarm$/i, /(left|l)[_.\-\s]?(upperarm|arm|shoulder|humerus)/i, /upperarm[_.\-\s]?(l|left)/i],
  leftLowerArm: [/^leftlowerarm$/i, /(left|l)[_.\-\s]?(lowerarm|forearm|elbow)/i, /forearm[_.\-\s]?(l|left)/i],
  leftHand: [/^lefthand$/i, /(left|l)[_.\-\s]?(hand|wrist)/i, /hand[_.\-\s]?(l|left)/i],
  rightUpperArm: [/^rightupperarm$/i, /(right|r)[_.\-\s]?(upperarm|arm|shoulder|humerus)/i, /upperarm[_.\-\s]?(r|right)/i],
  rightLowerArm: [/^rightlowerarm$/i, /(right|r)[_.\-\s]?(lowerarm|forearm|elbow)/i, /forearm[_.\-\s]?(r|right)/i],
  rightHand: [/^righthand$/i, /(right|r)[_.\-\s]?(hand|wrist)/i, /hand[_.\-\s]?(r|right)/i],
  leftUpperLeg: [/^leftupperleg$/i, /(left|l)[_.\-\s]?(upperleg|thigh|upleg)/i, /thigh[_.\-\s]?(l|left)/i],
  leftLowerLeg: [/^leftlowerleg$/i, /(left|l)[_.\-\s]?(lowerleg|shin|calf|leg)/i, /shin[_.\-\s]?(l|left)/i],
  leftFoot: [/^leftfoot$/i, /(left|l)[_.\-\s]?(foot|ankle)/i, /foot[_.\-\s]?(l|left)/i],
  rightUpperLeg: [/^rightupperleg$/i, /(right|r)[_.\-\s]?(upperleg|thigh|upleg)/i, /thigh[_.\-\s]?(r|right)/i],
  rightLowerLeg: [/^rightlowerleg$/i, /(right|r)[_.\-\s]?(lowerleg|shin|calf|leg)/i, /shin[_.\-\s]?(r|right)/i],
  rightFoot: [/^rightfoot$/i, /(right|r)[_.\-\s]?(foot|ankle)/i, /foot[_.\-\s]?(r|right)/i],
};

function findBoneFallback(root: THREE.Object3D, key: GarmentAttachBoneKey | 'neck' | 'spine'): THREE.Object3D | undefined {
  const candidates: THREE.Object3D[] = [];
  root.traverse((obj) => {
    if (!obj.name) return;
    if (/finger|thumb|toe|twist|roll|tail|wing/i.test(obj.name)) return;
    if ((obj as THREE.Bone).isBone || /arm|hand|leg|foot|head|neck|chest|spine|hips|pelvis/i.test(obj.name)) {
      candidates.push(obj);
    }
  });
  for (const pat of BONE_NAME_PATTERNS[key]) {
    const boneMatch = candidates.find((c) => (c as THREE.Bone).isBone && pat.test(c.name));
    if (boneMatch) return boneMatch;
    const nodeMatch = candidates.find((c) => pat.test(c.name));
    if (nodeMatch) return nodeMatch;
  }
  return undefined;
}

export function resolveHumanoidBones(
  root: THREE.Object3D,
  customInstance?: CustomModelInstance | null
): ResolvedBonesMap {
  const bones: ResolvedBonesMap = {};
  const keys: (GarmentAttachBoneKey | 'neck' | 'spine')[] = [
    'head',
    'neck',
    'chest',
    'spine',
    'hips',
    'leftUpperArm',
    'leftLowerArm',
    'leftHand',
    'rightUpperArm',
    'rightLowerArm',
    'rightHand',
    'leftUpperLeg',
    'leftLowerLeg',
    'leftFoot',
    'rightUpperLeg',
    'rightLowerLeg',
    'rightFoot',
  ];

  for (const key of keys) {
    const role = key as RigBoneRole;
    const mapped = customInstance?.proceduralRig?.getRoleBoneNode(role);
    if (mapped) {
      bones[key] = mapped;
    } else {
      const found = findBoneFallback(root, key);
      if (found) bones[key] = found;
    }
  }
  return bones;
}

function getWorldScaleAvg(obj: THREE.Object3D | undefined): number {
  if (!obj) return 1;
  obj.getWorldScale(_scaleVec);
  const avg = (Math.abs(_scaleVec.x) + Math.abs(_scaleVec.y) + Math.abs(_scaleVec.z)) / 3;
  return avg > 1e-4 ? avg : 1;
}

/**
 * Measures any character model (StandardHumanoid, HeroRig, procedural NPC, or imported GLB)
 * by probing bone joint spans + skinned/unskinned vertex percentiles across anatomical bands.
 */
export function measureCharacterForGarments(
  targetRoot: THREE.Object3D,
  customInstance?: CustomModelInstance | null
): CharacterMeasurement {
  const measureRoot = customInstance?.scaledRoot ?? customInstance?.modelRoot ?? targetRoot;
  measureRoot.updateMatrixWorld(true);

  const bones = resolveHumanoidBones(targetRoot, customInstance);
  const overallBox = new THREE.Box3();
  const samplePts: THREE.Vector3[] = [];
  const headPts: THREE.Vector3[] = [];
  const torsoPts: THREE.Vector3[] = [];

  measureRoot.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry || isIgnoredClothingHelper(mesh)) return;
    const posAttr = mesh.geometry.attributes.position as THREE.BufferAttribute | undefined;
    if (!posAttr || posAttr.count === 0) return;

    const isHeadName = /head|face|hair|skull|ear/i.test(mesh.name || '');
    const skinned = mesh as THREE.SkinnedMesh;
    const step = Math.max(1, Math.floor(posAttr.count / 1800));

    if (
      skinned.isSkinnedMesh &&
      skinned.skeleton &&
      mesh.geometry.attributes.skinIndex &&
      mesh.geometry.attributes.skinWeight
    ) {
      skinned.skeleton.update();
      const idxAttr = mesh.geometry.attributes.skinIndex as THREE.BufferAttribute;
      const wAttr = mesh.geometry.attributes.skinWeight as THREE.BufferAttribute;
      const skBones = skinned.skeleton.bones;

      for (let i = 0; i < posAttr.count; i += step) {
        const w0 = wAttr.getX(i);
        const w1 = wAttr.getY(i);
        const w2 = wAttr.getZ(i);
        const w3 = wAttr.getW(i);
        let domIdx = idxAttr.getX(i);
        let maxW = w0;
        if (w1 > maxW) { maxW = w1; domIdx = idxAttr.getY(i); }
        if (w2 > maxW) { maxW = w2; domIdx = idxAttr.getZ(i); }
        if (w3 > maxW) { domIdx = idxAttr.getW(i); }
        const bone = skBones[domIdx];

        _v.fromBufferAttribute(posAttr, i);
        skinned.applyBoneTransform(i, _v);
        _v.applyMatrix4(skinned.matrixWorld);
        if (!Number.isFinite(_v.x) || !Number.isFinite(_v.y) || !Number.isFinite(_v.z)) continue;
        const pt = _v.clone();
        overallBox.expandByPoint(pt);
        samplePts.push(pt);
        if (bone === bones.head) headPts.push(pt);
        else if (bone === bones.chest || bone === bones.spine || bone === bones.hips) torsoPts.push(pt);
      }
    } else {
      for (let i = 0; i < posAttr.count; i += step) {
        _v.fromBufferAttribute(posAttr, i).applyMatrix4(mesh.matrixWorld);
        if (!Number.isFinite(_v.x) || !Number.isFinite(_v.y) || !Number.isFinite(_v.z)) continue;
        const pt = _v.clone();
        overallBox.expandByPoint(pt);
        samplePts.push(pt);
        if (isHeadName || obj.parent === bones.head) headPts.push(pt);
        else if (obj.parent === bones.chest || obj.parent === bones.hips || obj.parent === bones.spine) {
          torsoPts.push(pt);
        }
      }
    }
  });

  if (overallBox.isEmpty()) {
    overallBox.setFromObject(measureRoot);
  }

  const charSize = new THREE.Vector3();
  const charCenter = new THREE.Vector3();
  overallBox.getSize(charSize);
  overallBox.getCenter(charCenter);

  const charHeight = THREE.MathUtils.clamp(charSize.y || 1.65, 0.35, 8.0);
  const rootScale = getWorldScaleAvg(bones.hips ?? bones.chest ?? measureRoot);
  const baseUnitHeight = 1.62 * rootScale;
  const charScale = THREE.MathUtils.clamp(charHeight / Math.max(0.25, baseUnitHeight), 0.35, 3.5);

  const worldPos = (bone: THREE.Object3D | undefined, fallback: THREE.Vector3): THREE.Vector3 => {
    if (!bone) return fallback;
    return bone.getWorldPosition(new THREE.Vector3());
  };

  const hipsW = worldPos(bones.hips, new THREE.Vector3(charCenter.x, overallBox.min.y + charHeight * 0.50, charCenter.z));
  const chestW = worldPos(bones.chest ?? bones.spine, new THREE.Vector3(charCenter.x, overallBox.min.y + charHeight * 0.68, charCenter.z));
  const headW = worldPos(bones.head, new THREE.Vector3(charCenter.x, overallBox.min.y + charHeight * 0.86, charCenter.z));

  const lShoulderW = worldPos(bones.leftUpperArm, new THREE.Vector3(charCenter.x + 0.21 * charScale, chestW.y + 0.1 * charScale, charCenter.z));
  const lElbowW = worldPos(bones.leftLowerArm, lShoulderW.clone().add(new THREE.Vector3(0.2 * charScale, -0.14 * charScale, 0)));
  const lWristW = worldPos(bones.leftHand, lElbowW.clone().add(new THREE.Vector3(0.18 * charScale, -0.14 * charScale, 0)));

  const rShoulderW = worldPos(bones.rightUpperArm, new THREE.Vector3(charCenter.x - 0.21 * charScale, chestW.y + 0.1 * charScale, charCenter.z));
  const rElbowW = worldPos(bones.rightLowerArm, rShoulderW.clone().add(new THREE.Vector3(-0.2 * charScale, -0.14 * charScale, 0)));
  const rWristW = worldPos(bones.rightHand, rElbowW.clone().add(new THREE.Vector3(-0.18 * charScale, -0.14 * charScale, 0)));

  const lHipW = worldPos(bones.leftUpperLeg, new THREE.Vector3(charCenter.x + 0.095 * charScale, hipsW.y - 0.06 * charScale, charCenter.z));
  const lKneeW = worldPos(bones.leftLowerLeg, lHipW.clone().add(new THREE.Vector3(0, -0.34 * charScale, 0)));
  const lAnkleW = worldPos(bones.leftFoot, lKneeW.clone().add(new THREE.Vector3(0, -0.34 * charScale, 0)));

  const rHipW = worldPos(bones.rightUpperLeg, new THREE.Vector3(charCenter.x - 0.095 * charScale, hipsW.y - 0.06 * charScale, charCenter.z));
  const rKneeW = worldPos(bones.rightLowerLeg, rHipW.clone().add(new THREE.Vector3(0, -0.34 * charScale, 0)));
  const rAnkleW = worldPos(bones.rightFoot, rKneeW.clone().add(new THREE.Vector3(0, -0.34 * charScale, 0)));

  // Fallback anatomical band sampling for rigs without strict per-bone vertex splitting
  const effectiveHeadPts =
    headPts.length >= 12
      ? headPts
      : samplePts.filter((p) => p.y >= overallBox.min.y + charHeight * 0.76);
  const effectiveTorsoPts =
    torsoPts.length >= 12
      ? torsoPts
      : samplePts.filter(
          (p) =>
            p.y >= hipsW.y - charHeight * 0.06 &&
            p.y <= headW.y - charHeight * 0.08 &&
            Math.abs(p.x - charCenter.x) <= Math.max(0.24 * charScale, lShoulderW.distanceTo(rShoulderW) * 0.52)
        );

  const headBoneScale = getWorldScaleAvg(bones.head ?? measureRoot);
  let headRx = DEFAULT_GARMENT_METRICS.headRx * charScale;
  let headRz = DEFAULT_GARMENT_METRICS.headRz * charScale;
  let headHeight = DEFAULT_GARMENT_METRICS.headHeight * charScale;
  let skullTopW = overallBox.max.y;
  let headCenterXW = headW.x;
  let headCenterZW = headW.z;

  if (effectiveHeadPts.length >= 8) {
    const ys = effectiveHeadPts.map((p) => p.y);
    const minHY = percentile(ys, 0.05);
    skullTopW = percentile(ys, 0.96);
    headHeight = THREE.MathUtils.clamp(skullTopW - minHY, 0.16 * charScale, 0.55 * charScale);

    const band = effectiveHeadPts.filter(
      (p) =>
        p.y >= skullTopW - headHeight * 0.52 &&
        p.y <= skullTopW - headHeight * 0.08 &&
        Math.abs(p.x - headW.x) <= 0.38 * charScale
    );
    const pool = band.length >= 6 ? band : effectiveHeadPts;
    const xs = pool.map((p) => p.x);
    const zs = pool.map((p) => p.z);
    const minX = percentile(xs, 0.015);
    const maxX = percentile(xs, 0.985);
    const minZ = percentile(zs, 0.015);
    const maxZ = percentile(zs, 0.985);
    headCenterXW = (minX + maxX) * 0.5;
    headCenterZW = (minZ + maxZ) * 0.5;
    headRx = THREE.MathUtils.clamp((maxX - minX) * 0.5, 0.11 * charScale, 0.44 * charScale);
    headRz = THREE.MathUtils.clamp((maxZ - minZ) * 0.5, headRx * 0.78, headRx * 1.28);
  }

  const chestBoneScale = getWorldScaleAvg(bones.chest ?? bones.hips ?? measureRoot);
  let chestRx = DEFAULT_GARMENT_METRICS.chestRx * charScale;
  let chestRz = DEFAULT_GARMENT_METRICS.chestRz * charScale;
  let waistRx = DEFAULT_GARMENT_METRICS.waistRx * charScale;
  let waistRz = DEFAULT_GARMENT_METRICS.waistRz * charScale;
  let hipRx = DEFAULT_GARMENT_METRICS.hipRx * charScale;
  let hipRz = DEFAULT_GARMENT_METRICS.hipRz * charScale;
  let torsoCenterXW = chestW.x;
  let torsoCenterZW = chestW.z;

  if (effectiveTorsoPts.length >= 10) {
    const tYs = effectiveTorsoPts.map((p) => p.y);
    const tMinY = percentile(tYs, 0.03);
    const tMaxY = percentile(tYs, 0.97);
    const span = Math.max(0.2 * charScale, tMaxY - tMinY);
    const chestBand = effectiveTorsoPts.filter((p) => p.y >= tMinY + span * 0.55);
    const waistBand = effectiveTorsoPts.filter((p) => p.y >= tMinY + span * 0.25 && p.y <= tMinY + span * 0.6);
    const hipBand = effectiveTorsoPts.filter((p) => p.y <= tMinY + span * 0.35);

    const measureEllipse = (pts: THREE.Vector3[], fallbackRx: number, fallbackRz: number) => {
      if (pts.length < 5) return { rx: fallbackRx, rz: fallbackRz, cx: charCenter.x, cz: charCenter.z };
      const xs = pts.map((p) => p.x);
      const zs = pts.map((p) => p.z);
      const minX = percentile(xs, 0.015);
      const maxX = percentile(xs, 0.985);
      const minZ = percentile(zs, 0.015);
      const maxZ = percentile(zs, 0.985);
      return {
        rx: THREE.MathUtils.clamp((maxX - minX) * 0.5, 0.09 * charScale, 0.58 * charScale),
        rz: THREE.MathUtils.clamp((maxZ - minZ) * 0.5, 0.07 * charScale, 0.48 * charScale),
        cx: (minX + maxX) * 0.5,
        cz: (minZ + maxZ) * 0.5,
      };
    };

    const cM = measureEllipse(chestBand, chestRx, chestRz);
    chestRx = cM.rx;
    chestRz = cM.rz;
    const bilateralMidX = (lHipW.x + rHipW.x) * 0.5;
    torsoCenterXW = Math.abs(cM.cx - bilateralMidX) < 0.045 * charScale ? bilateralMidX : cM.cx;
    torsoCenterZW = cM.cz;

    const wM = measureEllipse(waistBand, waistRx, waistRz);
    waistRx = wM.rx;
    waistRz = wM.rz;

    const hM = measureEllipse(hipBand, hipRx, hipRz);
    hipRx = hM.rx;
    hipRz = hM.rz;
  }

  // Probe true arm and leg radial thickness from sampled skin vertices along limb segments,
  // rejecting vertices belonging to the opposite limb or adjacent torso/hands.
  const distToSeg = (p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3): number => {
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const abz = b.z - a.z;
    const lenSq = abx * abx + aby * aby + abz * abz;
    if (lenSq < 1e-8) return Math.hypot(p.x - a.x, p.y - a.y, p.z - a.z);
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / lenSq));
    return Math.hypot(p.x - (a.x + abx * t), p.y - (a.y + aby * t), p.z - (a.z + abz * t));
  };

  const measureSegmentRadiusW = (
    segA: THREE.Vector3,
    segB: THREE.Vector3,
    fallbackR: number,
    maxAcceptR: number,
    excludeSegs: Array<[THREE.Vector3, THREE.Vector3]>
  ): number => {
    const ab = _v.copy(segB).sub(segA);
    const lenSq = ab.lengthSq();
    if (lenSq < 1e-6 || samplePts.length < 16) return fallbackR;
    const rads: number[] = [];
    for (let i = 0; i < samplePts.length; i++) {
      const p = samplePts[i];
      const apx = p.x - segA.x;
      const apy = p.y - segA.y;
      const apz = p.z - segA.z;
      const t = (apx * ab.x + apy * ab.y + apz * ab.z) / lenSq;
      if (t < 0.2 || t > 0.8) continue;
      const cx = segA.x + ab.x * t;
      const cy = segA.y + ab.y * t;
      const cz = segA.z + ab.z * t;
      const dist = Math.hypot(p.x - cx, p.y - cy, p.z - cz);
      if (dist > maxAcceptR) continue;
      let belongsElsewhere = false;
      for (let e = 0; e < excludeSegs.length; e++) {
        if (distToSeg(p, excludeSegs[e][0], excludeSegs[e][1]) < dist * 1.05) {
          belongsElsewhere = true;
          break;
        }
      }
      if (!belongsElsewhere) {
        rads.push(dist);
      }
    }
    if (rads.length < 6) return fallbackR;
    return percentile(rads, 0.97);
  };

  const upperArmLenW = Math.max(0.14 * charScale, lShoulderW.distanceTo(lElbowW));
  const lowerArmLenW = Math.max(0.14 * charScale, lElbowW.distanceTo(lWristW));
  const thighLenW = Math.max(0.16 * charScale, lHipW.distanceTo(lKneeW));
  const shinLenW = Math.max(0.16 * charScale, lKneeW.distanceTo(lAnkleW));
  const torsoHeightW = Math.max(0.2 * charScale, (headW.y - headHeight * 0.45) - chestW.y);
  const pelvisHeightW = Math.max(0.1 * charScale, chestW.y - hipsW.y);
  const shoulderHalfSpanW = Math.max(chestRx * 0.95, lShoulderW.distanceTo(rShoulderW) * 0.5);
  const legStanceXW = Math.max(0.06 * charScale, lHipW.distanceTo(rHipW) * 0.5);

  const armMaxProbe = 0.14 * charScale;
  const legMaxProbe = Math.min(0.17 * charScale, Math.max(0.095 * charScale, legStanceXW * 1.15));

  const measuredArmRadW = THREE.MathUtils.clamp(
    Math.max(
      measureSegmentRadiusW(
        lShoulderW,
        lElbowW,
        DEFAULT_GARMENT_METRICS.armRadius * charScale,
        armMaxProbe,
        [[hipsW, chestW], [rShoulderW, rElbowW]]
      ),
      measureSegmentRadiusW(
        rShoulderW,
        rElbowW,
        DEFAULT_GARMENT_METRICS.armRadius * charScale,
        armMaxProbe,
        [[hipsW, chestW], [lShoulderW, lElbowW]]
      )
    ),
    0.032 * charScale,
    armMaxProbe
  );
  const measuredLegRadW = THREE.MathUtils.clamp(
    Math.max(
      measureSegmentRadiusW(
        lHipW,
        lKneeW,
        DEFAULT_GARMENT_METRICS.legRadius * charScale,
        legMaxProbe,
        [[rHipW, rKneeW], [lElbowW, lWristW], [hipsW, chestW]]
      ),
      measureSegmentRadiusW(
        rHipW,
        rKneeW,
        DEFAULT_GARMENT_METRICS.legRadius * charScale,
        legMaxProbe,
        [[lHipW, lKneeW], [rElbowW, rWristW], [hipsW, chestW]]
      )
    ),
    0.042 * charScale,
    legMaxProbe
  );

  const armBoneScale = getWorldScaleAvg(bones.leftUpperArm ?? bones.chest ?? measureRoot);
  const legBoneScale = getWorldScaleAvg(bones.leftUpperLeg ?? bones.hips ?? measureRoot);
  const footBoneScale = getWorldScaleAvg(bones.leftFoot ?? bones.hips ?? measureRoot);
  const hipsBoneScale = getWorldScaleAvg(bones.hips ?? measureRoot);

  // Probe true neck shaft radius above the collarbone/trapezius flare
  const neckAnchorY = bones.neck
    ? bones.neck.getWorldPosition(new THREE.Vector3()).y
    : chestW.y + torsoHeightW * 0.74;
  const neckBandPts = samplePts.filter(
    (p) =>
      p.y >= neckAnchorY + 0.01 * charScale &&
      p.y <= neckAnchorY + 0.085 * charScale &&
      Math.hypot(p.x - torsoCenterXW, p.z - torsoCenterZW) < chestRx * 0.55
  );
  let measuredNeckRadW = Math.min(chestRx * 0.31, 0.072 * charScale);
  if (neckBandPts.length >= 6) {
    const neckRads = neckBandPts.map((p) => Math.hypot(p.x - torsoCenterXW, p.z - torsoCenterZW));
    measuredNeckRadW = THREE.MathUtils.clamp(
      percentile(neckRads, 0.58),
      0.042 * charScale,
      chestRx * 0.34
    );
  }

  // Convert all dimensions cleanly into their target bone's local coordinate units
  const metrics: GarmentFitMetrics = {
    headRx: headRx / headBoneScale,
    headRz: headRz / headBoneScale,
    headHeight: headHeight / headBoneScale,
    neckRadius: Math.max(0.042, measuredNeckRadW / chestBoneScale),
    shoulderX: shoulderHalfSpanW / chestBoneScale,
    chestRx: chestRx / chestBoneScale,
    chestRz: chestRz / chestBoneScale,
    torsoHeight: torsoHeightW / chestBoneScale,
    waistRx: waistRx / chestBoneScale,
    waistRz: waistRz / chestBoneScale,
    hipRx: hipRx / hipsBoneScale,
    hipRz: hipRz / hipsBoneScale,
    pelvisHeight: pelvisHeightW / hipsBoneScale,
    upperArmLen: upperArmLenW / armBoneScale,
    lowerArmLen: lowerArmLenW / armBoneScale,
    armRadius: Math.max(0.032, measuredArmRadW / armBoneScale),
    handRadius: Math.max(0.028, (measuredArmRadW * 0.85) / armBoneScale),
    armSpreadDeg: DEFAULT_GARMENT_METRICS.armSpreadDeg,
    legStanceX: legStanceXW / hipsBoneScale,
    thighLen: thighLenW / legBoneScale,
    shinLen: shinLenW / legBoneScale,
    legRadius: Math.max(0.04, measuredLegRadW / legBoneScale),
    footLength: (DEFAULT_GARMENT_METRICS.footLength * charScale) / footBoneScale,
    footWidth: (DEFAULT_GARMENT_METRICS.footWidth * charScale) / footBoneScale,
    footHeight: (DEFAULT_GARMENT_METRICS.footHeight * charScale) / footBoneScale,
  };

  // Compute true hollow-hat brow rim anchor relative to `bones.head` origin:
  // innerCeilingY inside buildHollowHatOrHelmet is 0.115 * (headHeight / 0.29).
  // Placing brow rim at skullTop - innerCeiling * 0.78 lowers the skull cleanly inside the hollow dome!
  const innerCeilingW = 0.115 * (headHeight / 0.29);
  const hatSeatW = new THREE.Vector3(
    headCenterXW,
    skullTopW - innerCeilingW * 0.78,
    headCenterZW
  );
  const headSeatLocal = bones.head
    ? bones.head.worldToLocal(hatSeatW.clone())
    : new THREE.Vector3(0, headHeight * 0.12, 0);

  const maskEyeW = new THREE.Vector3(
    headCenterXW,
    skullTopW - headHeight * 0.44,
    headCenterZW + headRz * 0.96
  );
  const maskEyeLocal = bones.head
    ? bones.head.worldToLocal(maskEyeW.clone())
    : new THREE.Vector3(0, 0, metrics.headRz * 0.96);

  const chestAnchorW = new THREE.Vector3(torsoCenterXW, chestW.y, torsoCenterZW);
  const chestCenterLocal = (bones.chest ?? bones.hips)
    ? (bones.chest ?? bones.hips)!.worldToLocal(chestAnchorW.clone())
    : new THREE.Vector3(0, 0, 0);

  const hipsAnchorW = new THREE.Vector3(torsoCenterXW, hipsW.y, torsoCenterZW);
  const hipsCenterLocal = bones.hips
    ? bones.hips.worldToLocal(hipsAnchorW.clone())
    : new THREE.Vector3(0, 0, 0);

  // Per-limb local bone direction vectors (from parent joint toward child joint)
  const computeLimbDir = (parentBone: THREE.Object3D | undefined, childWorld: THREE.Vector3, parentWorld: THREE.Vector3): THREE.Vector3 => {
    if (!parentBone) {
      const dir = childWorld.clone().sub(parentWorld);
      return dir.lengthSq() > 1e-6 ? dir.normalize() : _downAxis.clone();
    }
    const localChild = parentBone.worldToLocal(childWorld.clone());
    return localChild.lengthSq() > 1e-6 ? localChild.normalize() : _downAxis.clone();
  };

  const limbDirLocal: Partial<Record<GarmentAttachBoneKey, THREE.Vector3>> = {
    leftUpperArm: computeLimbDir(bones.leftUpperArm, lElbowW, lShoulderW),
    leftLowerArm: computeLimbDir(bones.leftLowerArm, lWristW, lElbowW),
    leftHand: computeLimbDir(bones.leftHand ?? bones.leftLowerArm, lWristW.clone().add(lWristW.clone().sub(lElbowW).multiplyScalar(0.35)), lWristW),
    rightUpperArm: computeLimbDir(bones.rightUpperArm, rElbowW, rShoulderW),
    rightLowerArm: computeLimbDir(bones.rightLowerArm, rWristW, rElbowW),
    rightHand: computeLimbDir(bones.rightHand ?? bones.rightLowerArm, rWristW.clone().add(rWristW.clone().sub(rElbowW).multiplyScalar(0.35)), rWristW),
    leftUpperLeg: computeLimbDir(bones.leftUpperLeg, lKneeW, lHipW),
    leftLowerLeg: computeLimbDir(bones.leftLowerLeg, lAnkleW, lKneeW),
    rightUpperLeg: computeLimbDir(bones.rightUpperLeg, rKneeW, rHipW),
    rightLowerLeg: computeLimbDir(bones.rightLowerLeg, rAnkleW, rKneeW),
  };

  return {
    metrics,
    bones,
    fallbackRoot: measureRoot,
    charScale,
    headSeatLocal,
    maskEyeLocal,
    chestCenterLocal,
    hipsCenterLocal,
    limbDirLocal,
  };
}

function resolveBoneForAttachPart(
  bones: ResolvedBonesMap,
  part: ObjectAttachBodyPart | undefined,
  fallback: THREE.Object3D
): THREE.Object3D {
  switch (part) {
    case 'head':
      return bones.head ?? fallback;
    case 'neck':
      return bones.neck ?? bones.chest ?? bones.head ?? fallback;
    case 'chest':
      return bones.chest ?? bones.spine ?? bones.hips ?? fallback;
    case 'hips':
      return bones.hips ?? bones.spine ?? fallback;
    case 'leftArm':
      return bones.leftLowerArm ?? bones.leftUpperArm ?? fallback;
    case 'rightArm':
      return bones.rightLowerArm ?? bones.rightUpperArm ?? fallback;
    case 'leftHand':
      return bones.leftHand ?? bones.leftLowerArm ?? fallback;
    case 'rightHand':
      return bones.rightHand ?? bones.rightLowerArm ?? fallback;
    case 'leftFoot':
      return bones.leftFoot ?? bones.leftLowerLeg ?? fallback;
    case 'rightFoot':
      return bones.rightFoot ?? bones.rightLowerLeg ?? fallback;
    default:
      return bones.chest ?? bones.hips ?? fallback;
  }
}

function buildEffectiveMetricsForEntry(
  base: GarmentFitMetrics,
  entry: WardrobeSlotEntry
): GarmentFitMetrics {
  const s = THREE.MathUtils.clamp(entry.fitScale ?? 1, 0.65, 1.5);
  // fitSnugness > 0 pulls clothes tighter to skin; < 0 loosens clothes smoothly
  const snug = THREE.MathUtils.clamp(entry.fitSnugness ?? 0, -0.45, 0.45);
  const radMult = s * (1 - snug * 0.22);

  return {
    ...base,
    headRx: base.headRx * radMult,
    headRz: base.headRz * radMult,
    headHeight: base.headHeight * s,
    neckRadius: base.neckRadius * radMult,
    shoulderX: base.shoulderX * s,
    chestRx: base.chestRx * radMult,
    chestRz: base.chestRz * radMult,
    torsoHeight: base.torsoHeight * s,
    waistRx: base.waistRx * radMult,
    waistRz: base.waistRz * radMult,
    hipRx: base.hipRx * radMult,
    hipRz: base.hipRz * radMult,
    pelvisHeight: base.pelvisHeight * s,
    upperArmLen: base.upperArmLen * s,
    lowerArmLen: base.lowerArmLen * s,
    armRadius: base.armRadius * radMult,
    handRadius: base.handRadius * radMult,
    thighLen: base.thighLen * s,
    shinLen: base.shinLen * s,
    legRadius: base.legRadius * radMult,
    footLength: base.footLength * s,
    footWidth: base.footWidth * s,
    footHeight: base.footHeight * s,
  };
}

function resolveEntrySpec(
  entry: WardrobeSlotEntry,
  customAssets: CustomAssetMeta[]
): { spec: GarmentTailoringSpec | null; customAsset?: CustomAssetMeta } {
  if (entry.customAssetId && entry.source !== 'library') {
    const customAsset = customAssets.find((a) => a.id === entry.customAssetId);
    const savedSpec = customAsset?.objectRecipe?.garmentConfig ?? customAsset?.garmentConfig;
    if (savedSpec) {
      return {
        customAsset,
        spec: resolveTailoringSpec(savedSpec.kind, {
          ...savedSpec,
          ...(entry.tailoring ?? {}),
          ...(entry.primaryColor ? { primaryColor: entry.primaryColor } : {}),
          ...(entry.secondaryColor ? { secondaryColor: entry.secondaryColor } : {}),
          ...(entry.trimColor ? { trimColor: entry.trimColor } : {}),
        }),
      };
    }
    return { customAsset, spec: null };
  }
  if (entry.garmentKind) {
    return {
      spec: resolveTailoringSpec(entry.garmentKind, {
        ...(entry.tailoring ?? {}),
        ...(entry.primaryColor ? { primaryColor: entry.primaryColor } : {}),
        ...(entry.secondaryColor ? { secondaryColor: entry.secondaryColor } : {}),
        ...(entry.trimColor ? { trimColor: entry.trimColor } : {}),
      }),
    };
  }
  return { spec: null };
}

function mountEntryOntoCharacter(
  entry: WardrobeSlotEntry,
  slot: GarmentSlot,
  measurement: CharacterMeasurement,
  customAssets: CustomAssetMeta[]
): THREE.Object3D[] {
  const mounted: THREE.Object3D[] = [];
  const { bones, fallbackRoot } = measurement;

  const { spec: resolvedSpec, customAsset } = resolveEntrySpec(entry, customAssets);

  const offY = (entry.offsetY ?? 0) * measurement.charScale;
  const offZ = (entry.offsetZ ?? 0) * measurement.charScale;

  if (resolvedSpec) {
    const fittedMetrics = buildEffectiveMetricsForEntry(measurement.metrics, entry);
    const assembly = buildOrganicGarmentAssembly(resolvedSpec, fittedMetrics);

    for (const piece of assembly.pieces) {
      const targetBone =
        bones[piece.bone] ??
        (piece.bone === 'chest' ? bones.spine ?? bones.hips : undefined) ??
        fallbackRoot;

      const wrapper = new THREE.Group();
      wrapper.name = `Wardrobe_${slot}_${resolvedSpec.kind}_${piece.bone}`;
      wrapper.userData.isWardrobeGarment = true;
      wrapper.userData.garmentSlot = slot;
      wrapper.userData.garmentKind = resolvedSpec.kind;

      if (piece.bone === 'head') {
        if (resolvedSpec.kind === 'blackMask') {
          wrapper.position.copy(measurement.maskEyeLocal);
        } else {
          wrapper.position.copy(measurement.headSeatLocal);
        }
        wrapper.position.y += offY;
        wrapper.position.z += offZ;
      } else if (piece.bone === 'chest') {
        wrapper.position.copy(measurement.chestCenterLocal);
        wrapper.position.y += offY;
        wrapper.position.z += offZ;
      } else if (piece.bone === 'hips') {
        wrapper.position.copy(measurement.hipsCenterLocal);
        wrapper.position.y += offY;
        wrapper.position.z += offZ;
      } else if (piece.bone === 'leftFoot' || piece.bone === 'rightFoot') {
        wrapper.position.set(0, offY, offZ);
      } else {
        // Align piece's -Y limb axis directly along parent->child bone vector!
        const dir = measurement.limbDirLocal[piece.bone];
        if (dir) {
          wrapper.quaternion.setFromUnitVectors(_downAxis, dir);
        }
      }

      piece.group.userData.isWardrobeGarment = true;
      wrapper.add(piece.group);
      targetBone.add(wrapper);
      mounted.push(wrapper);
    }

    // Also include any custom user-sculpted embellishments saved inside Object Maker doc.parts!
    if (customAsset?.objectRecipe && customAsset.objectRecipe.parts.length > 0) {
      const extraDoc = { ...customAsset.objectRecipe, garmentConfig: undefined };
      const extraGrp = buildObjectMakerSceneGroup(extraDoc, false).root;
      extraGrp.userData.isWardrobeGarment = true;
      const extraScale = THREE.MathUtils.clamp((entry.fitScale ?? 1) * measurement.charScale, 0.2, 3.0);
      extraGrp.scale.setScalar(extraScale);
      const attachBone = resolveBoneForAttachPart(bones, customAsset.attachBodyPart, fallbackRoot);
      if (customAsset.attachBodyPart === 'head') {
        extraGrp.position.copy(measurement.headSeatLocal);
      } else if (customAsset.attachBodyPart === 'chest') {
        extraGrp.position.copy(measurement.chestCenterLocal);
      }
      extraGrp.position.y += offY;
      extraGrp.position.z += offZ;
      attachBone.add(extraGrp);
      mounted.push(extraGrp);
    }
    return mounted;
  }

  // Fallback for hand-sculpted Object Maker creations without `garmentConfig`
  if (customAsset) {
    let customGroup: THREE.Object3D | null = null;
    if (customAsset.objectRecipe && customAsset.objectRecipe.parts.length > 0) {
      customGroup = buildObjectMakerSceneGroup(customAsset.objectRecipe, false).root;
    } else {
      const cached = getCachedAssetSync(customAsset.id);
      if (cached) {
        customGroup = SkeletonUtils.clone(cached.scene);
      }
    }
    if (customGroup) {
      customGroup.userData.isWardrobeGarment = true;
      const attachBone = resolveBoneForAttachPart(bones, customAsset.attachBodyPart, fallbackRoot);
      const scale = THREE.MathUtils.clamp((entry.fitScale ?? 1) * measurement.charScale * 0.75, 0.2, 2.5);
      customGroup.scale.setScalar(scale);
      if (customAsset.attachBodyPart === 'head') {
        customGroup.position.copy(measurement.headSeatLocal);
      } else if (customAsset.attachBodyPart === 'chest') {
        customGroup.position.copy(measurement.chestCenterLocal);
      }
      customGroup.position.y += offY;
      customGroup.position.z += offZ;
      attachBone.add(customGroup);
      mounted.push(customGroup);
    }
  }

  return mounted;
}

type CanonicalSkinBoneRole =
  | 'hips'
  | 'spine'
  | 'chest'
  | 'lUpperArm'
  | 'rUpperArm'
  | 'lLowerArm'
  | 'rLowerArm'
  | 'lHand'
  | 'rHand'
  | 'lUpperLeg'
  | 'rUpperLeg'
  | 'lLowerLeg'
  | 'rLowerLeg'
  | 'lFoot'
  | 'rFoot';

function classifySkinBoneRole(name: string): CanonicalSkinBoneRole | null {
  const n = name.toLowerCase();
  if (n.includes('head') || n.includes('neck') || n.includes('eye') || n.includes('jaw') || n.includes('ear') || n.includes('tail')) {
    return null;
  }
  if (n.includes('hips') || n.includes('pelvis')) return 'hips';
  if (n.includes('spine')) return 'spine';
  if (n.includes('chest') || n.includes('torso') || n.includes('rib')) return 'chest';

  const isL = n.includes('left') || n.endsWith('_l') || n.endsWith('.l') || n.startsWith('l_');
  const isR = n.includes('right') || n.endsWith('_r') || n.endsWith('.r') || n.startsWith('r_');
  if (!isL && !isR) return null;

  if (n.includes('upperarm') || (n.includes('arm') && !n.includes('lower') && !n.includes('fore') && !n.includes('hand'))) {
    return isL ? 'lUpperArm' : 'rUpperArm';
  }
  if (n.includes('lowerarm') || n.includes('forearm')) {
    return isL ? 'lLowerArm' : 'rLowerArm';
  }
  if (n.includes('hand')) {
    return isL ? 'lHand' : 'rHand';
  }
  if (n.includes('upperleg') || n.includes('thigh')) {
    return isL ? 'lUpperLeg' : 'rUpperLeg';
  }
  if (n.includes('lowerleg') || n.includes('shin') || n.includes('calf')) {
    return isL ? 'lLowerLeg' : 'rLowerLeg';
  }
  if (n.includes('foot') || n.includes('ankle') || n.includes('toe')) {
    return isL ? 'lFoot' : 'rFoot';
  }
  return null;
}

function restoreUnderlyingSkinColors(targetRoot: THREE.Object3D): void {
  targetRoot.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const orig = mesh.geometry.userData.__origSkinColorArray as Float32Array | undefined;
    const colorAttr = mesh.geometry.attributes.color as THREE.BufferAttribute | undefined;
    if (!orig || !colorAttr) return;
    if (orig.length === colorAttr.array.length) {
      (colorAttr.array as Float32Array).set(orig);
      colorAttr.needsUpdate = true;
    }
  });
}

/**
 * Tints covered regions of the underlying body mesh (`SkinnedMesh` vertex colors) to match the
 * equipped clothing colors so any minor fabric flex or seam grazing never flashes contrasting skin.
 * Respects uncovered regions (head, neck, shorts bare knees, short-sleeve bare forearms, sandals, open apron).
 */
function syncUnderlyingSkinToWardrobe(
  targetRoot: THREE.Object3D,
  measurement: CharacterMeasurement,
  wardrobe: CharacterWardrobe | null | undefined,
  customAssets: CustomAssetMeta[]
): void {
  restoreUnderlyingSkinColors(targetRoot);
  if (!wardrobe) return;

  const topSpec = wardrobe.top ? resolveEntrySpec(wardrobe.top, customAssets).spec : null;
  const bottomSpec = wardrobe.bottom ? resolveEntrySpec(wardrobe.bottom, customAssets).spec : null;
  const footSpec = wardrobe.footwear ? resolveEntrySpec(wardrobe.footwear, customAssets).spec : null;
  const sockSpec = wardrobe.socks ? resolveEntrySpec(wardrobe.socks, customAssets).spec : null;
  const gloveSpec = wardrobe.gloves ? resolveEntrySpec(wardrobe.gloves, customAssets).spec : null;

  const topColor =
    topSpec && topSpec.kind !== 'blacksmithApron' ? new THREE.Color(topSpec.primaryColor) : null;
  const bottomColor = bottomSpec ? new THREE.Color(bottomSpec.primaryColor) : null;
  const footColor =
    footSpec && footSpec.kind !== 'sandals' ? new THREE.Color(footSpec.primaryColor) : null;
  const sockColor = sockSpec ? new THREE.Color(sockSpec.primaryColor) : null;
  const gloveColor = gloveSpec ? new THREE.Color(gloveSpec.primaryColor) : null;

  if (!topColor && !bottomColor && !footColor && !sockColor && !gloveColor) return;

  const { bones } = measurement;
  targetRoot.updateMatrixWorld(true);

  const worldPosOf = (b: THREE.Object3D | undefined): THREE.Vector3 | null =>
    b ? b.getWorldPosition(new THREE.Vector3()) : null;

  const lShoulderW = worldPosOf(bones.leftUpperArm);
  const lElbowW = worldPosOf(bones.leftLowerArm);
  const lWristW = worldPosOf(bones.leftHand);
  const rShoulderW = worldPosOf(bones.rightUpperArm);
  const rElbowW = worldPosOf(bones.rightLowerArm);
  const rWristW = worldPosOf(bones.rightHand);
  const lHipW = worldPosOf(bones.leftUpperLeg);
  const lKneeW = worldPosOf(bones.leftLowerLeg);
  const lAnkleW = worldPosOf(bones.leftFoot);
  const rHipW = worldPosOf(bones.rightUpperLeg);
  const rKneeW = worldPosOf(bones.rightLowerLeg);
  const rAnkleW = worldPosOf(bones.rightFoot);

  const upperArmFrac =
    topSpec && topSpec.sleeveLength > 0.04
      ? Math.max(0, THREE.MathUtils.clamp(topSpec.sleeveLength / 0.5, 0, 1) - 0.06)
      : 0;
  const lowerArmFrac =
    topSpec && topSpec.sleeveLength > 0.52
      ? Math.max(0, THREE.MathUtils.clamp((topSpec.sleeveLength - 0.5) / 0.5, 0.08, 1) - 0.06)
      : 0;

  const isPants = bottomSpec?.kind === 'pants';
  const isShorts = bottomSpec?.kind === 'shorts';
  const shortsCutFrac = isShorts
    ? Math.max(0.28, THREE.MathUtils.clamp(bottomSpec!.hemLength, 0.38, 1.05) - 0.07)
    : 0;
  const isTallBoot =
    footSpec?.kind === 'boots' || footSpec?.kind === 'knightBoots' || footSpec?.kind === 'spaceBoots';

  const segT = (p: THREE.Vector3, a: THREE.Vector3 | null, b: THREE.Vector3 | null): number => {
    if (!a || !b) return 0.5;
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const abz = b.z - a.z;
    const lenSq = abx * abx + aby * aby + abz * abz;
    if (lenSq < 1e-6) return 0.5;
    return THREE.MathUtils.clamp(
      ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / lenSq,
      0,
      1
    );
  };

  const _v = new THREE.Vector3();

  targetRoot.traverse((obj) => {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (cur.userData?.isWardrobeGarment) return;
      cur = cur.parent;
    }
    const sm = obj as THREE.SkinnedMesh;
    if (!sm.isSkinnedMesh || !sm.geometry || !sm.skeleton) return;
    const lname = (sm.name || '').toLowerCase();
    if (lname.includes('eye') || lname.includes('mouth') || lname.includes('hair') || lname.includes('pupil')) {
      return;
    }
    sm.skeleton.update();

    const posAttr = sm.geometry.attributes.position as THREE.BufferAttribute | undefined;
    const colAttr = sm.geometry.attributes.color as THREE.BufferAttribute | undefined;
    const skinIdxAttr = sm.geometry.attributes.skinIndex as THREE.BufferAttribute | undefined;
    const skinWAttr = sm.geometry.attributes.skinWeight as THREE.BufferAttribute | undefined;
    if (!posAttr || !colAttr || !skinIdxAttr || !skinWAttr) return;

    if (!sm.geometry.userData.__origSkinColorArray) {
      sm.geometry.userData.__origSkinColorArray = Float32Array.from(
        colAttr.array as ArrayLike<number>
      );
    }

    const boneRoles = sm.skeleton.bones.map((b) => classifySkinBoneRole(b.name));
    let dirty = false;

    for (let i = 0; i < posAttr.count; i++) {
      // Determine dominant skeletal bone for this skin vertex
      const w0 = skinWAttr.getX(i);
      const w1 = skinWAttr.getY(i);
      const w2 = skinWAttr.getZ(i);
      const w3 = skinWAttr.getW(i);
      let bestSlot = 0;
      let bestW = w0;
      if (w1 > bestW) { bestW = w1; bestSlot = 1; }
      if (w2 > bestW) { bestW = w2; bestSlot = 2; }
      if (w3 > bestW) { bestW = w3; bestSlot = 3; }

      const boneIdx =
        bestSlot === 0
          ? skinIdxAttr.getX(i)
          : bestSlot === 1
          ? skinIdxAttr.getY(i)
          : bestSlot === 2
          ? skinIdxAttr.getZ(i)
          : skinIdxAttr.getW(i);
      const role = boneRoles[boneIdx] ?? null;
      if (!role) continue;

      let matchColor: THREE.Color | null = null;

      if (role === 'chest' || role === 'spine') {
        if (topColor) matchColor = topColor;
      } else if (role === 'hips') {
        if (bottomColor) matchColor = bottomColor;
        else if (topSpec && (topSpec.kind === 'dress' || topSpec.kind === 'tunic') && topColor) {
          matchColor = topColor;
        }
      } else if (role === 'lUpperArm' || role === 'rUpperArm') {
        if (topColor && upperArmFrac > 0.02) {
          _v.fromBufferAttribute(posAttr, i);
          sm.applyBoneTransform(i, _v);
          _v.applyMatrix4(sm.matrixWorld);
          const t =
            role === 'lUpperArm'
              ? segT(_v, lShoulderW, lElbowW)
              : segT(_v, rShoulderW, rElbowW);
          if (t <= upperArmFrac) matchColor = topColor;
        }
      } else if (role === 'lLowerArm' || role === 'rLowerArm') {
        if (topColor && lowerArmFrac > 0.02) {
          _v.fromBufferAttribute(posAttr, i);
          sm.applyBoneTransform(i, _v);
          _v.applyMatrix4(sm.matrixWorld);
          const t =
            role === 'lLowerArm'
              ? segT(_v, lElbowW, lWristW)
              : segT(_v, rElbowW, rWristW);
          if (t <= lowerArmFrac) matchColor = topColor;
        }
      } else if (role === 'lHand' || role === 'rHand') {
        if (gloveColor) matchColor = gloveColor;
      } else if (role === 'lUpperLeg' || role === 'rUpperLeg') {
        if (isPants && bottomColor) {
          matchColor = bottomColor;
        } else if (isShorts && bottomColor) {
          _v.fromBufferAttribute(posAttr, i);
          sm.applyBoneTransform(i, _v);
          _v.applyMatrix4(sm.matrixWorld);
          const t =
            role === 'lUpperLeg' ? segT(_v, lHipW, lKneeW) : segT(_v, rHipW, rKneeW);
          if (t <= shortsCutFrac) matchColor = bottomColor;
        } else if (topSpec?.kind === 'dress' && topColor && topSpec.hemLength > 0.7) {
          _v.fromBufferAttribute(posAttr, i);
          sm.applyBoneTransform(i, _v);
          _v.applyMatrix4(sm.matrixWorld);
          const t =
            role === 'lUpperLeg' ? segT(_v, lHipW, lKneeW) : segT(_v, rHipW, rKneeW);
          if (t <= 0.45) matchColor = topColor;
        }
      } else if (role === 'lLowerLeg' || role === 'rLowerLeg') {
        if (isTallBoot && footColor) {
          _v.fromBufferAttribute(posAttr, i);
          sm.applyBoneTransform(i, _v);
          _v.applyMatrix4(sm.matrixWorld);
          const t =
            role === 'lLowerLeg' ? segT(_v, lKneeW, lAnkleW) : segT(_v, rKneeW, rAnkleW);
          if (t >= 0.35) matchColor = footColor;
          else if (isPants && bottomColor) matchColor = bottomColor;
        } else if (isPants && bottomColor) {
          matchColor = bottomColor;
        } else if (sockColor) {
          _v.fromBufferAttribute(posAttr, i);
          sm.applyBoneTransform(i, _v);
          _v.applyMatrix4(sm.matrixWorld);
          const t =
            role === 'lLowerLeg' ? segT(_v, lKneeW, lAnkleW) : segT(_v, rKneeW, rAnkleW);
          if (t >= 0.62) matchColor = sockColor;
        }
      } else if (role === 'lFoot' || role === 'rFoot') {
        if (footColor) matchColor = footColor;
        else if (sockColor) matchColor = sockColor;
      }

      if (matchColor) {
        colAttr.setXYZ(i, matchColor.r, matchColor.g, matchColor.b);
        dirty = true;
      }
    }

    if (dirty) {
      colAttr.needsUpdate = true;
    }
  });
}

/**
 * Measures any character model and dresses it in a full CharacterWardrobe (hats, masks,
 * shirts, dresses, armor, pants, skirts, socks, shoes, boots, gloves, belts, capes, backpacks).
 * Returns a clean `dispose()` handle for live swaps in Cast Dressing Room and Play Mode.
 */
export function mountWardrobeOnTarget(opts: {
  targetRoot: THREE.Object3D;
  customInstance?: CustomModelInstance | null;
  wardrobe?: CharacterWardrobe | null;
  customAssets: CustomAssetMeta[];
}): WardrobeAttachmentHandle {
  const { targetRoot, customInstance, wardrobe, customAssets } = opts;
  const measurement = measureCharacterForGarments(targetRoot, customInstance);
  const mountedNodes: THREE.Object3D[] = [];

  if (wardrobe) {
    for (const slot of WARDROBE_SLOT_ORDER) {
      const entry = wardrobe[slot];
      if (!entry) continue;
      const nodes = mountEntryOntoCharacter(entry, slot, measurement, customAssets);
      mountedNodes.push(...nodes);
    }
  }

  syncUnderlyingSkinToWardrobe(targetRoot, measurement, wardrobe, customAssets);

  let solver: GarmentCollisionSolver | null = null;
  if (mountedNodes.length > 0) {
    solver = createGarmentCollisionSolver(targetRoot, measurement, mountedNodes);
    solver.update(0);
  }

  const update = (dt: number) => {
    solver?.update(dt);
  };

  const dispose = () => {
    solver?.dispose();
    solver = null;
    restoreUnderlyingSkinColors(targetRoot);
    for (const node of mountedNodes) {
      node.removeFromParent();
      disposeObject3D(node);
    }
    mountedNodes.length = 0;
  };

  return { measurement, mountedNodes, update, dispose };
}

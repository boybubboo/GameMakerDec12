import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import type {
  CustomAssetMeta,
  InventoryItemDef,
  ObjectAttachBodyPart,
  PropGripTransform,
  RigBoneRole,
  VisualStyleId,
} from '../../types/maker';
import { getCachedAssetSync, type CustomModelInstance } from '../rendering/gltfAssetManager';
import { applyBotwStyleToObject } from '../rendering/botwStyleUtils';
import { buildPickupItemMesh, type BaddieRig, type HeroRig } from '../proceduralModels';
import type { QuadrupedMonsterRig } from '../quadrupedMonsterBuilder';
import { buildStylizedFireAssembly } from '../rendering/stylizedVfxMaterials';
import { buildGrapplingHookHandProp } from '../gameplay/grapplingHookSystem';
import {
  buildOrganicGarmentAssembly,
  DEFAULT_GARMENT_METRICS,
} from '../clothing/organicGarmentBuilder';
import { resolveTailoringSpec } from '../clothing/clothingCatalog';

export interface HeroEquipmentHandles {
  handGripL?: THREE.Object3D;
  handGripR?: THREE.Object3D;
  sword?: THREE.Group;
  axe?: THREE.Group;
  bow?: THREE.Group;
  shovel?: THREE.Group;
  rake?: THREE.Group;
  hoe?: THREE.Group;
  broom?: THREE.Group;
  wateringCan?: THREE.Group;
  fishingPole?: THREE.Group;
  fishingRodTip?: THREE.Object3D;
  torch?: THREE.Group;
  grapplingHook?: THREE.Group;
  heldGeneric?: THREE.Mesh;
  shield?: THREE.Group | THREE.Mesh;
  wearHeadHat?: THREE.Group;
  wearHeadCrown?: THREE.Group;
  wearBodyCloak?: THREE.Group | THREE.Mesh;
  wearAccessoryAmulet?: THREE.Group;
  builtinHeadAddonNodes?: THREE.Object3D[];
  /** Runtime cache for custom imported GLB / Object Maker props held in Play Mode */
  customHeldPropGroup?: THREE.Group | null;
  customHeldPropPivot?: THREE.Group | null;
  customHeldPropSig?: string | null;
  customHeldPropScale?: number;
}

type BodyRegion =
  | 'head'
  | 'neck'
  | 'torso'
  | 'rightHand'
  | 'rightForearm'
  | 'leftHand'
  | 'leftForearm';

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _matInv = new THREE.Matrix4();
const _identityQuat = new THREE.Quaternion();

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.floor(THREE.MathUtils.clamp(p, 0, 1) * (sorted.length - 1)))
  );
  return sorted[idx];
}

function findBoneByPatterns(
  root: THREE.Object3D,
  patterns: RegExp[],
  excludePattern?: RegExp
): THREE.Object3D | null {
  const candidates: THREE.Object3D[] = [];
  root.traverse((obj) => {
    if (!obj.name) return;
    if (excludePattern && excludePattern.test(obj.name)) return;
    if ((obj as THREE.Bone).isBone || /arm|hand|head|neck|chest|spine|hips/i.test(obj.name)) {
      candidates.push(obj);
    }
  });
  for (const pat of patterns) {
    const boneMatch = candidates.find((c) => (c as THREE.Bone).isBone && pat.test(c.name));
    if (boneMatch) return boneMatch;
    const nodeMatch = candidates.find((c) => pat.test(c.name));
    if (nodeMatch) return nodeMatch;
  }
  return null;
}

function resolveRoleBone(
  heroCustom: CustomModelInstance,
  role: RigBoneRole
): THREE.Object3D | null {
  const mapped = heroCustom.proceduralRig?.getRoleBoneNode(role);
  if (mapped) return mapped;

  const root = heroCustom.modelRoot;
  if (role === 'rightHand') {
    const explicit = findBoneByPatterns(
      root,
      [
        /(^|[:_.\-\s])(mixamorig\d*[:_.-]?)?(right|r)[_.\-\s]?(hand|wrist|palm)($|[:_.\-\s])/i,
        /(hand|wrist|palm)[_.\-\s]?(right|r)($|[:_.\-\s])/i,
        /right.*hand/i,
      ],
      /finger|thumb|index|middle|ring|pinky|tip|end|twist|roll/i
    );
    if (explicit) return explicit;
    const forearm = resolveRoleBone(heroCustom, 'rightLowerArm');
    if (forearm) {
      const childHand =
        forearm.children.find(
          (c) =>
            (c as THREE.Bone).isBone &&
            !/twist|roll|end|tip/i.test(c.name) &&
            /hand|wrist|palm/i.test(c.name)
        ) ??
        forearm.children.find(
          (c) => (c as THREE.Bone).isBone && !/twist|roll|end|tip/i.test(c.name)
        );
      return childHand ?? forearm;
    }
    return null;
  }

  if (role === 'leftHand') {
    const explicit = findBoneByPatterns(
      root,
      [
        /(^|[:_.\-\s])(mixamorig\d*[:_.-]?)?(left|l)[_.\-\s]?(hand|wrist|palm)($|[:_.\-\s])/i,
        /(hand|wrist|palm)[_.\-\s]?(left|l)($|[:_.\-\s])/i,
        /left.*hand/i,
      ],
      /finger|thumb|index|middle|ring|pinky|tip|end|twist|roll/i
    );
    if (explicit) return explicit;
    const forearm = resolveRoleBone(heroCustom, 'leftLowerArm');
    if (forearm) {
      const childHand =
        forearm.children.find(
          (c) =>
            (c as THREE.Bone).isBone &&
            !/twist|roll|end|tip/i.test(c.name) &&
            /hand|wrist|palm/i.test(c.name)
        ) ??
        forearm.children.find(
          (c) => (c as THREE.Bone).isBone && !/twist|roll|end|tip/i.test(c.name)
        );
      return childHand ?? forearm;
    }
    return null;
  }

  if (role === 'head') {
    return findBoneByPatterns(root, [/^(mixamorig\d*[:_.-]?)?head$/i, /head|skull|cranium/i], /hat|hair|eye|jaw|ear|end|top/i);
  }
  if (role === 'neck') {
    return findBoneByPatterns(root, [/neck/i]);
  }
  if (role === 'chest') {
    return findBoneByPatterns(root, [/^(mixamorig\d*[:_.-]?)?(chest|upper_?chest|spine_?0?2)$/i, /chest|thorax/i]);
  }
  if (role === 'spine') {
    return findBoneByPatterns(root, [/^(mixamorig\d*[:_.-]?)?(spine|spine_?0?1|torso|waist)$/i, /spine|torso|waist/i]);
  }
  if (role === 'hips') {
    return findBoneByPatterns(root, [/^(mixamorig\d*[:_.-]?)?(hips|pelvis|hip)$/i, /hips|pelvis/i]);
  }
  if (role === 'rightLowerArm') {
    return findBoneByPatterns(root, [/(right|r)[_.\-\s]*(forearm|lowerarm|elbow)/i], /hand|wrist|finger|twist/i);
  }
  if (role === 'leftLowerArm') {
    return findBoneByPatterns(root, [/(left|l)[_.\-\s]*(forearm|lowerarm|elbow)/i], /hand|wrist|finger|twist/i);
  }
  return null;
}

function mountOnBoneInHolderSpace(
  targetBone: THREE.Object3D,
  holderPos: THREE.Vector3,
  holderQuat: THREE.Quaternion,
  name: string
): THREE.Group {
  targetBone.updateWorldMatrix(true, false);
  _matInv.copy(targetBone.matrixWorld).invert();
  targetBone.matrixWorld.decompose(_v, _q, _s);
  const avgBoneScale = Math.max(
    0.0001,
    (Math.abs(_s.x) + Math.abs(_s.y) + Math.abs(_s.z)) / 3
  );

  const anchor = new THREE.Group();
  anchor.name = name;
  anchor.position.copy(holderPos).applyMatrix4(_matInv);
  anchor.quaternion.copy(_q).invert().multiply(holderQuat);
  anchor.scale.setScalar(1 / avgBoneScale);
  targetBone.add(anchor);
  return anchor;
}

function isIgnoredDecorativeMesh(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (!cur.visible) return true;
    const n = cur.name ?? '';
    if (
      n.startsWith('CharAddon_') ||
      /eyelid|cornea|pupil|iris|eyeball|lash|shadow|slash/i.test(n) ||
      (cur.userData as { eyelidRole?: string } | undefined)?.eyelidRole
    ) {
      return true;
    }
    cur = cur.parent;
  }
  return false;
}

function isHairNode(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    const n = cur.name ?? '';
    if (/^(hair|layeredhair|hairlayer)/i.test(n) || /facialhair/i.test(n)) {
      return true;
    }
    cur = cur.parent;
  }
  return false;
}

interface RegionSamples {
  headBodyPts: THREE.Vector3[];
  headHairPts: THREE.Vector3[];
  torsoPts: THREE.Vector3[];
  rightHandPts: THREE.Vector3[];
  rightForearmPts: THREE.Vector3[];
  builtinHeadAddonNodes: THREE.Object3D[];
}

function collectRegionSamples(
  heroCustom: CustomModelInstance,
  bones: {
    head: THREE.Object3D | null;
    neck: THREE.Object3D | null;
    chest: THREE.Object3D | null;
    spine: THREE.Object3D | null;
    hips: THREE.Object3D | null;
    rightLowerArm: THREE.Object3D | null;
    rightHand: THREE.Object3D | null;
    leftLowerArm: THREE.Object3D | null;
    leftHand: THREE.Object3D | null;
  }
): RegionSamples {
  const result: RegionSamples = {
    headBodyPts: [],
    headHairPts: [],
    torsoPts: [],
    rightHandPts: [],
    rightForearmPts: [],
    builtinHeadAddonNodes: [],
  };

  const boneRegionMap = new Map<THREE.Object3D, BodyRegion>();

  const markSubtree = (
    rootNode: THREE.Object3D | null,
    region: BodyRegion,
    stopAtSet?: Set<THREE.Object3D>
  ) => {
    if (!rootNode) return;
    const visit = (n: THREE.Object3D) => {
      if (stopAtSet && stopAtSet.has(n)) return;
      if (/tail|wing|extraarm|extraleg/i.test(n.name ?? '')) return;
      if ((n as THREE.Bone).isBone || n === rootNode) {
        boneRegionMap.set(n, region);
      }
      for (const ch of n.children) {
        visit(ch);
      }
    };
    visit(rootNode);
  };

  const headStop = new Set<THREE.Object3D>();
  const torsoStop = new Set<THREE.Object3D>();
  if (bones.neck) torsoStop.add(bones.neck);
  if (bones.head) torsoStop.add(bones.head);
  heroCustom.modelRoot.traverse((obj) => {
    if ((obj as THREE.Bone).isBone && /(arm|shoulder|clavicle|leg|thigh|hip_|tail)/i.test(obj.name)) {
      if (!/^(hips|pelvis)$/i.test(obj.name)) {
        torsoStop.add(obj);
      }
    }
  });

  if (bones.hips) boneRegionMap.set(bones.hips, 'torso');
  if (bones.spine) boneRegionMap.set(bones.spine, 'torso');
  if (bones.chest) markSubtree(bones.chest, 'torso', torsoStop);
  if (bones.neck) boneRegionMap.set(bones.neck, 'neck');
  if (bones.head) markSubtree(bones.head, 'head', headStop);

  if (bones.rightLowerArm) {
    const stopRightHand = bones.rightHand && bones.rightHand !== bones.rightLowerArm
      ? new Set<THREE.Object3D>([bones.rightHand])
      : undefined;
    markSubtree(bones.rightLowerArm, 'rightForearm', stopRightHand);
  }
  if (bones.rightHand) {
    markSubtree(bones.rightHand, 'rightHand');
  }

  if (bones.leftLowerArm) {
    const stopLeftHand = bones.leftHand && bones.leftHand !== bones.leftLowerArm
      ? new Set<THREE.Object3D>([bones.leftHand])
      : undefined;
    markSubtree(bones.leftLowerArm, 'leftForearm', stopLeftHand);
  }
  if (bones.leftHand) {
    markSubtree(bones.leftHand, 'leftHand');
  }

  const pushSample = (region: BodyRegion | undefined, hair: boolean, pt: THREE.Vector3) => {
    if (region === 'head') {
      if (hair) result.headHairPts.push(pt);
      else result.headBodyPts.push(pt);
    } else if (region === 'torso') {
      result.torsoPts.push(pt);
    } else if (region === 'rightHand') {
      result.rightHandPts.push(pt);
    } else if (region === 'rightForearm') {
      result.rightForearmPts.push(pt);
    }
  };

  const findAncestorRegion = (obj: THREE.Object3D): BodyRegion | undefined => {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      const reg = boneRegionMap.get(cur);
      if (reg) return reg;
      cur = cur.parent;
    }
    return undefined;
  };

  heroCustom.modelRoot.traverse((obj) => {
    if (obj.name === 'CharAddon_HeadGear') {
      result.builtinHeadAddonNodes.push(obj);
      return;
    }
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    if (isIgnoredDecorativeMesh(mesh)) return;

    const posAttr = mesh.geometry.attributes.position as THREE.BufferAttribute | undefined;
    if (!posAttr || posAttr.count === 0) return;

    const hair = isHairNode(mesh);
    const skinned = mesh as THREE.SkinnedMesh;
    const step = Math.max(1, Math.floor(posAttr.count / 3600));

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
        let domBoneIdx = idxAttr.getX(i);
        let maxW = w0;
        if (w1 > maxW) { maxW = w1; domBoneIdx = idxAttr.getY(i); }
        if (w2 > maxW) { maxW = w2; domBoneIdx = idxAttr.getZ(i); }
        if (w3 > maxW) { domBoneIdx = idxAttr.getW(i); }

        const domBone = skBones[domBoneIdx];
        const region = domBone ? boneRegionMap.get(domBone) : undefined;
        if (!region) continue;

        _v.fromBufferAttribute(posAttr, i);
        skinned.applyBoneTransform(i, _v);
        _v.applyMatrix4(skinned.matrixWorld);
        if (Number.isFinite(_v.x) && Number.isFinite(_v.y) && Number.isFinite(_v.z)) {
          pushSample(region, hair, _v.clone());
        }
      }
    } else {
      const region = findAncestorRegion(mesh);
      if (!region) return;
      for (let i = 0; i < posAttr.count; i += step) {
        _v.fromBufferAttribute(posAttr, i).applyMatrix4(mesh.matrixWorld);
        if (Number.isFinite(_v.x) && Number.isFinite(_v.y) && Number.isFinite(_v.z)) {
          pushSample(region, hair, _v.clone());
        }
      }
    }
  });

  return result;
}

function buildWearableHatGroup(fitRx: number, fitRz: number, heroScale: number): THREE.Group {
  const hat = new THREE.Group();
  hat.name = 'HeroEquip_WearHeadHat';

  const assembly = buildOrganicGarmentAssembly(
    resolveTailoringSpec('wideBrimHat', {
      primaryColor: '#9A5B2F',
      secondaryColor: '#2F855A',
      trimColor: '#F59E0B',
      hasFeather: true,
    }),
    {
      ...DEFAULT_GARMENT_METRICS,
      headRx: Math.max(0.11, fitRx * 0.96),
      headRz: Math.max(0.11, fitRz * 0.96),
      headHeight: 0.29 * heroScale,
    }
  );
  const piece = assembly.pieces[0]?.group ?? assembly.root;
  hat.add(piece);
  const tintMeshes: THREE.Mesh[] = [];
  piece.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && tintMeshes.length === 0) tintMeshes.push(m);
  });
  hat.userData.tintMeshes = tintMeshes;
  hat.userData.defaultHex = '#9A5B2F';
  hat.userData.heroScale = heroScale;
  hat.visible = false;
  return hat;
}

function buildWearableCrownGroup(fitRx: number, fitRz: number): THREE.Group {
  const crown = new THREE.Group();
  crown.name = 'HeroEquip_WearHeadCrown';

  const assembly = buildOrganicGarmentAssembly(
    resolveTailoringSpec('thickCrown', {
      primaryColor: '#F2C230',
      secondaryColor: '#EF4444',
    }),
    {
      ...DEFAULT_GARMENT_METRICS,
      headRx: Math.max(0.10, fitRx * 0.95),
      headRz: Math.max(0.10, fitRz * 0.95),
      headHeight: 0.29 * Math.max(0.6, fitRx / 0.17),
    }
  );
  const piece = assembly.pieces[0]?.group ?? assembly.root;
  crown.add(piece);
  const crownMeshes: THREE.Mesh[] = [];
  piece.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) crownMeshes.push(m);
  });
  crown.userData.tintMeshes = crownMeshes.slice(0, Math.max(1, crownMeshes.length));
  crown.userData.defaultHex = '#F2C230';
  crown.visible = false;
  return crown;
}

function buildWearableCloakGroup(
  torsoHalfW: number,
  torsoHalfD: number,
  capeLen: number,
  heroScale: number
): THREE.Group {
  const cloakGroup = new THREE.Group();
  cloakGroup.name = 'HeroEquip_WearBodyCloak';

  const targetTotalH = Math.max(0.32, capeLen);
  const chestRz = Math.max(0.08, torsoHalfD);
  const chestRx = Math.max(0.12, torsoHalfW);
  const torsoH = targetTotalH * 0.62;
  const pelvisH = targetTotalH * 0.28;

  const assembly = buildOrganicGarmentAssembly(
    resolveTailoringSpec('drapedCape', {
      primaryColor: '#256F3E',
      secondaryColor: '#F2C230',
      hemLength: 0.82,
      hemFlare: 0.36,
      hasCollar: true,
    }),
    {
      ...DEFAULT_GARMENT_METRICS,
      chestRx,
      chestRz,
      hipRx: chestRx * 1.05,
      hipRz: chestRz * 1.1,
      neckRadius: chestRx * 0.42,
      torsoHeight: torsoH,
      pelvisHeight: pelvisH,
    }
  );
  const piece = assembly.pieces[0]?.group ?? assembly.root;
  cloakGroup.add(piece);

  const tintMeshes: THREE.Mesh[] = [];
  piece.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && tintMeshes.length < 2) tintMeshes.push(m);
  });
  cloakGroup.userData.tintMeshes = tintMeshes;
  cloakGroup.userData.defaultHex = '#256F3E';
  cloakGroup.userData.heroScale = heroScale;
  cloakGroup.visible = false;
  return cloakGroup;
}

function buildWearableAmuletGroup(
  torsoHalfW: number,
  heroScale: number
): THREE.Group {
  const amulet = new THREE.Group();
  amulet.name = 'HeroEquip_WearAccessoryAmulet';

  const cordMat = new THREE.MeshStandardMaterial({
    color: '#5C4033',
    roughness: 0.82,
  });
  const ringMat = new THREE.MeshStandardMaterial({
    color: '#E7E5E4',
    roughness: 0.6,
    flatShading: true,
  });
  const gemMat = new THREE.MeshStandardMaterial({
    color: '#2DD4BF',
    emissive: '#14B8A6',
    emissiveIntensity: 1.1,
    roughness: 0.22,
  });

  const s = THREE.MathUtils.clamp(torsoHalfW / 0.24, 0.78, 1.55);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.068 * s, 0.018 * s, 6, 12), ringMat);
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.048 * s, 0), gemMat);
  gem.position.z = 0.014 * s;

  // Subtle neck cord rising back from pendant toward collarbone
  const cord = new THREE.Mesh(
    new THREE.TorusGeometry(0.11 * s, 0.011 * heroScale, 6, 16, Math.PI * 1.15),
    cordMat
  );
  cord.position.set(0, 0.065 * s, -0.07 * s);
  cord.rotation.set(Math.PI * 0.34, 0, Math.PI * 0.92);

  amulet.add(ring, gem, cord);
  amulet.userData.tintMeshes = [gem];
  amulet.userData.defaultHex = '#2DD4BF';
  amulet.visible = false;
  return amulet;
}

function buildHeldItemsInAnchor(anchor: THREE.Group, heroScale: number): {
  sword: THREE.Group;
  axe: THREE.Group;
  shovel: THREE.Group;
  rake: THREE.Group;
  hoe: THREE.Group;
  broom: THREE.Group;
  wateringCan: THREE.Group;
  fishingPole: THREE.Group;
  fishingRodTip: THREE.Object3D;
  torch: THREE.Group;
  grapplingHook: THREE.Group;
  heldGeneric: THREE.Mesh;
} {
  const hs = heroScale;
  const bootMat = new THREE.MeshStandardMaterial({ color: '#3B2B23', roughness: 0.8 });
  const goldMat = new THREE.MeshStandardMaterial({ color: '#F2C230', roughness: 0.28, metalness: 0.85 });
  const steelMat = new THREE.MeshStandardMaterial({ color: '#D0D7E2', roughness: 0.25, metalness: 0.88 });
  const axeWoodMat = new THREE.MeshStandardMaterial({ color: '#8F5A32', roughness: 0.82, flatShading: true });
  const axeSteelMat = new THREE.MeshStandardMaterial({ color: '#BCC7D6', roughness: 0.3, metalness: 0.82, flatShading: true });
  const axeEdgeMat = new THREE.MeshStandardMaterial({ color: '#EEF4FA', roughness: 0.18, metalness: 0.92, flatShading: true });

  // 1. Sword (grip centered inside palm, blade extending forward + slightly upward)
  const sword = new THREE.Group();
  sword.name = 'HeroEquip_Sword';
  sword.rotation.x = -0.14;
  sword.visible = false;
  const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.026 * hs, 0.028 * hs, 0.17 * hs, 8), bootMat);
  hilt.rotation.x = Math.PI / 2;
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.17 * hs, 0.038 * hs, 0.045 * hs), goldMat);
  guard.position.z = 0.08 * hs;
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.056 * hs, 0.028 * hs, 0.54 * hs), steelMat);
  blade.position.z = 0.36 * hs;
  blade.castShadow = true;
  sword.add(hilt, guard, blade);
  anchor.add(sword);

  // 2. Woodcutter's Axe (lower handle held in palm, heavy steel head extending forward)
  const axe = new THREE.Group();
  axe.name = 'HeroEquip_Axe';
  axe.rotation.x = -0.18;
  axe.visible = false;
  const axeHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.025 * hs, 0.032 * hs, 0.82 * hs, 7), axeWoodMat);
  axeHandle.rotation.x = Math.PI / 2;
  axeHandle.position.z = 0.28 * hs;
  axeHandle.castShadow = true;
  const axeCollar = new THREE.Mesh(new THREE.BoxGeometry(0.082 * hs, 0.1 * hs, 0.13 * hs), axeSteelMat);
  axeCollar.position.set(0, 0.015 * hs, 0.60 * hs);
  const axeHead = new THREE.Mesh(new THREE.BoxGeometry(0.055 * hs, 0.26 * hs, 0.21 * hs), axeSteelMat);
  axeHead.position.set(0, -0.085 * hs, 0.63 * hs);
  axeHead.castShadow = true;
  const axeBevel = new THREE.Mesh(new THREE.CylinderGeometry(0.018 * hs, 0.018 * hs, 0.27 * hs, 4), axeEdgeMat);
  axeBevel.position.set(0, -0.195 * hs, 0.64 * hs);
  axeBevel.rotation.x = Math.PI / 2;
  axe.add(axeHandle, axeCollar, axeHead, axeBevel);
  anchor.add(axe);

  // 3. Bamboo Fishing Pole
  const fishingPole = new THREE.Group();
  fishingPole.name = 'HeroEquip_FishingPole';
  fishingPole.rotation.x = -0.16;
  fishingPole.visible = false;
  const bambooMat = new THREE.MeshStandardMaterial({ color: '#C99B4E', roughness: 0.68, flatShading: true });
  const rodCorkMat = new THREE.MeshStandardMaterial({ color: '#7D4E2A', roughness: 0.85 });
  const rodGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.028 * hs, 0.032 * hs, 0.26 * hs, 6), rodCorkMat);
  rodGrip.rotation.x = Math.PI / 2;
  rodGrip.position.z = 0.06 * hs;
  const rodShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.008 * hs, 0.025 * hs, 1.78 * hs, 8), bambooMat);
  rodShaft.rotation.x = Math.PI / 2;
  rodShaft.position.set(0, 0, 1.03 * hs);
  rodShaft.castShadow = true;
  const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.05 * hs, 0.05 * hs, 0.04 * hs, 10), goldMat);
  reel.rotation.z = Math.PI / 2;
  reel.position.set(0.038 * hs, -0.045 * hs, 0.23 * hs);
  const fishingRodTip = new THREE.Object3D();
  fishingRodTip.position.set(0, 0, 1.92 * hs);
  fishingPole.add(rodGrip, rodShaft, reel, fishingRodTip);
  anchor.add(fishingPole);

  // 4. Pine Torch (angled upward ~32° from fist)
  const torch = new THREE.Group();
  torch.name = 'HeroEquip_Torch';
  torch.visible = false;
  const torchStick = new THREE.Mesh(new THREE.CylinderGeometry(0.032 * hs, 0.023 * hs, 0.58 * hs, 6), axeWoodMat);
  torchStick.rotation.x = Math.PI / 2 - 0.42;
  torchStick.position.set(0, 0.09 * hs, 0.20 * hs);
  const torchFlame = buildStylizedFireAssembly({
    variant: 'torch',
    width: 0.2 * hs,
    height: 0.3 * hs,
    glowRadius: 0.2 * hs,
    includeSideLicks: false,
  });
  torchFlame.position.set(0, 0.16 * hs, 0.41 * hs);
  // Keep torchLight mounted on the always-visible hand anchor with initial intensity 0
  // so WebGPU LightsNode never invalidates & recompiles scene shaders when equipping a torch.
  const torchLight = new THREE.PointLight('#FF9E44', 0, 14, 1.6);
  torchLight.position.set(0, 0.28 * hs, 0.45 * hs);
  torch.userData.torchLight = torchLight;
  torch.add(torchStick, torchFlame);
  anchor.add(torch, torchLight);

  // 5. Generic Held Item
  const heldGeneric = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.095 * hs, 0),
    new THREE.MeshStandardMaterial({ color: '#F59E0B', roughness: 0.45, flatShading: true })
  );
  heldGeneric.name = 'HeroEquip_HeldGeneric';
  heldGeneric.position.set(0, 0, 0.04 * hs);
  heldGeneric.visible = false;
  anchor.add(heldGeneric);

  // 6. Shovel
  const shovel = new THREE.Group();
  shovel.name = 'HeroEquip_Shovel';
  shovel.rotation.x = -0.18;
  shovel.visible = false;
  const shShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022 * hs, 0.028 * hs, 0.9 * hs, 6), axeWoodMat);
  shShaft.rotation.x = Math.PI / 2;
  shShaft.position.z = 0.34 * hs;
  shShaft.castShadow = true;
  const shBlade = new THREE.Mesh(new THREE.BoxGeometry(0.2 * hs, 0.028 * hs, 0.25 * hs), axeSteelMat);
  shBlade.position.z = 0.85 * hs;
  shBlade.castShadow = true;
  shovel.add(shShaft, shBlade);
  anchor.add(shovel);

  // 7. Garden Rake
  const rake = new THREE.Group();
  rake.name = 'HeroEquip_Rake';
  rake.rotation.x = -0.16;
  rake.visible = false;
  const rkShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022 * hs, 0.026 * hs, 1.05 * hs, 6), axeWoodMat);
  rkShaft.rotation.x = Math.PI / 2;
  rkShaft.position.z = 0.4 * hs;
  rkShaft.castShadow = true;
  const rkBar = new THREE.Mesh(new THREE.BoxGeometry(0.36 * hs, 0.036 * hs, 0.036 * hs), axeSteelMat);
  rkBar.position.z = 0.94 * hs;
  rake.add(rkShaft, rkBar);
  for (let ti = -2; ti <= 2; ti++) {
    const tine = new THREE.Mesh(new THREE.CylinderGeometry(0.009 * hs, 0.006 * hs, 0.11 * hs, 4), axeSteelMat);
    tine.position.set(ti * 0.075 * hs, -0.05 * hs, 0.94 * hs);
    rake.add(tine);
  }
  anchor.add(rake);

  // 8. Garden Hoe
  const hoe = new THREE.Group();
  hoe.name = 'HeroEquip_Hoe';
  hoe.rotation.x = -0.16;
  hoe.visible = false;
  const hoeShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022 * hs, 0.026 * hs, 0.98 * hs, 6), axeWoodMat);
  hoeShaft.rotation.x = Math.PI / 2;
  hoeShaft.position.z = 0.38 * hs;
  hoeShaft.castShadow = true;
  const hoeBlade = new THREE.Mesh(new THREE.BoxGeometry(0.16 * hs, 0.18 * hs, 0.028 * hs), axeSteelMat);
  hoeBlade.position.set(0, -0.09 * hs, 0.88 * hs);
  hoeBlade.rotation.x = 0.22;
  hoeBlade.castShadow = true;
  hoe.add(hoeShaft, hoeBlade);
  anchor.add(hoe);

  // 9. Birch Broom
  const broom = new THREE.Group();
  broom.name = 'HeroEquip_Broom';
  broom.rotation.x = -0.16;
  broom.visible = false;
  const brStick = new THREE.Mesh(new THREE.CylinderGeometry(0.02 * hs, 0.024 * hs, 1.0 * hs, 6), axeWoodMat);
  brStick.rotation.x = Math.PI / 2;
  brStick.position.z = 0.38 * hs;
  brStick.castShadow = true;
  const brStrawMat = new THREE.MeshStandardMaterial({ color: '#EAB308', roughness: 0.9, flatShading: true });
  const brBrush = new THREE.Mesh(new THREE.ConeGeometry(0.14 * hs, 0.31 * hs, 7), brStrawMat);
  brBrush.rotation.x = -Math.PI / 2;
  brBrush.scale.set(1.2, 1, 0.65);
  brBrush.position.z = 0.94 * hs;
  brBrush.castShadow = true;
  broom.add(brStick, brBrush);
  anchor.add(broom);

  // 10. Copper Watering Can
  const wateringCan = new THREE.Group();
  wateringCan.name = 'HeroEquip_WateringCan';
  wateringCan.position.set(0, -0.04 * hs, 0.08 * hs);
  wateringCan.visible = false;
  const copperMat = new THREE.MeshStandardMaterial({ color: '#D97706', roughness: 0.35, metalness: 0.65, flatShading: true });
  const wcBody = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * hs, 0.15 * hs, 0.23 * hs, 10), copperMat);
  wcBody.position.set(0, -0.11 * hs, 0.04 * hs);
  wcBody.castShadow = true;
  const wcSpout = new THREE.Mesh(new THREE.CylinderGeometry(0.022 * hs, 0.04 * hs, 0.26 * hs, 6), copperMat);
  wcSpout.position.set(0, -0.03 * hs, 0.22 * hs);
  wcSpout.rotation.x = Math.PI / 3;
  const wcRose = new THREE.Mesh(new THREE.CylinderGeometry(0.05 * hs, 0.022 * hs, 0.045 * hs, 8), goldMat);
  wcRose.position.set(0, 0.04 * hs, 0.33 * hs);
  wcRose.rotation.x = Math.PI / 3;
  const wcHandle = new THREE.Mesh(new THREE.TorusGeometry(0.10 * hs, 0.016 * hs, 6, 10, Math.PI), copperMat);
  wcHandle.rotation.y = Math.PI / 2;
  wcHandle.position.set(0, 0, 0.04 * hs);
  wateringCan.add(wcBody, wcSpout, wcRose, wcHandle);
  anchor.add(wateringCan);

  // 11. Grappling Hook Launcher (forged iron 3-prong claw + brass winch spool)
  const grapplingHook = buildGrapplingHookHandProp(hs);
  anchor.add(grapplingHook);

  return { sword, axe, shovel, rake, hoe, broom, wateringCan, fishingPole, fishingRodTip, torch, grapplingHook, heldGeneric };
}

/**
 * Measures the custom character's actual bones and skinned/rigid body geometry in resting idle pose,
 * then builds and attaches conformed held & worn equipment directly onto the character's head, torso,
 * and hand bones so items sit naturally on any Character Maker or imported GLB hero.
 */
export function attachEquipmentToCustomModel(
  heroCustom: CustomModelInstance,
  visualStyle: VisualStyleId
): HeroEquipmentHandles {
  const prevPos = heroCustom.group.position.clone();
  const prevQuat = heroCustom.group.quaternion.clone();
  const prevScale = heroCustom.group.scale.clone();

  heroCustom.group.position.set(0, 0, 0);
  heroCustom.group.quaternion.identity();
  heroCustom.group.scale.set(1, 1, 1);

  // Settle rig into relaxed standing idle pose so armRelaxAngle & idle clip transforms are active
  heroCustom.setAction('idle', 0);
  for (let i = 0; i < 14; i++) {
    heroCustom.update(0.08, 1);
  }
  heroCustom.group.updateMatrixWorld(true);

  const overallBox = new THREE.Box3();
  heroCustom.scaledRoot.traverse((obj) => {
    if (obj.name?.startsWith('CharAddon_')) return;
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.visible || !mesh.geometry) return;
    if (/shadow|slash/i.test(mesh.name ?? '')) return;
    mesh.geometry.computeBoundingBox();
    if (mesh.geometry.boundingBox) {
      const box = mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld);
      overallBox.union(box);
    }
  });
  if (overallBox.isEmpty()) {
    overallBox.set(new THREE.Vector3(-0.35, 0, -0.25), new THREE.Vector3(0.35, 1.65, 0.25));
  }

  const charSize = new THREE.Vector3();
  const charCenter = new THREE.Vector3();
  overallBox.getSize(charSize);
  overallBox.getCenter(charCenter);
  const charHeight = Math.max(0.65, charSize.y);
  const heroScale = THREE.MathUtils.clamp(charHeight / 1.65, 0.55, 2.3);

  const bones = {
    head: resolveRoleBone(heroCustom, 'head'),
    neck: resolveRoleBone(heroCustom, 'neck'),
    chest: resolveRoleBone(heroCustom, 'chest'),
    spine: resolveRoleBone(heroCustom, 'spine'),
    hips: resolveRoleBone(heroCustom, 'hips'),
    rightLowerArm: resolveRoleBone(heroCustom, 'rightLowerArm'),
    rightHand: resolveRoleBone(heroCustom, 'rightHand'),
    leftLowerArm: resolveRoleBone(heroCustom, 'leftLowerArm'),
    leftHand: resolveRoleBone(heroCustom, 'leftHand'),
  };

  const samples = collectRegionSamples(heroCustom, bones);

  // 1. Headwear Anchor (Hat & Crown conformed to upper skull + hair)
  const headTargetBone = bones.head ?? heroCustom.scaledRoot;
  const headBonePos = new THREE.Vector3();
  if (bones.head) {
    bones.head.getWorldPosition(headBonePos);
  } else {
    headBonePos.set(charCenter.x, overallBox.min.y + charHeight * 0.84, charCenter.z);
  }

  const headFallbackPts: THREE.Vector3[] = [];
  if (samples.headBodyPts.length < 8) {
    // Fallback for unrigged models: use upper 26% of overall box
    const minY = overallBox.min.y + charHeight * 0.74;
    heroCustom.scaledRoot.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || isIgnoredDecorativeMesh(mesh) || !mesh.geometry?.attributes.position) return;
      const posAttr = mesh.geometry.attributes.position as THREE.BufferAttribute;
      const step = Math.max(1, Math.floor(posAttr.count / 1200));
      for (let i = 0; i < posAttr.count; i += step) {
        _v.fromBufferAttribute(posAttr, i).applyMatrix4(mesh.matrixWorld);
        if (_v.y >= minY) headFallbackPts.push(_v.clone());
      }
    });
  }
  const headPts = samples.headBodyPts.length >= 8 ? samples.headBodyPts : headFallbackPts;

  let headCenterX = headBonePos.x;
  let headCenterZ = headBonePos.z;
  let skullTopY = overallBox.max.y;
  let fitRx = 0.22 * heroScale;
  let fitRz = 0.22 * heroScale;

  if (headPts.length >= 6) {
    const maxHeadY = percentile(headPts.map((p) => p.y), 0.99);
    const upperPts = headPts.filter((p) => p.y >= THREE.MathUtils.lerp(headBonePos.y, maxHeadY, 0.22));
    const upperPool = upperPts.length >= 6 ? upperPts : headPts;

    const centralPts = upperPool.filter(
      (p) =>
        Math.abs(p.x - headBonePos.x) <= 0.16 * heroScale &&
        p.z <= headBonePos.z + 0.22 * heroScale
    );
    const crownPool = centralPts.length >= 5 ? centralPts : upperPool;
    skullTopY = percentile(crownPool.map((p) => p.y), 0.96);

    const bandPts = headPts.filter(
      (p) =>
        p.y >= skullTopY - 0.14 * heroScale &&
        p.y <= skullTopY - 0.015 * heroScale &&
        Math.abs(p.x - headBonePos.x) <= 0.36 * heroScale
    );
    const bandPool = bandPts.length >= 6 ? bandPts : upperPool;

    const bandXs = bandPool.map((p) => p.x);
    const bandZs = bandPool.map((p) => p.z);
    const minX = percentile(bandXs, 0.06);
    const maxX = percentile(bandXs, 0.94);
    headCenterX = (minX + maxX) * 0.5;
    fitRx = THREE.MathUtils.clamp((maxX - minX) * 0.5, 0.13 * heroScale, 0.36 * heroScale);

    const backZ = percentile(bandZs, 0.06);
    const frontZRaw = percentile(bandZs, 0.94);
    const backExtentZ = Math.max(0.11 * heroScale, headBonePos.z - backZ);
    const frontZ = Math.min(frontZRaw, headBonePos.z + backExtentZ * 1.25);
    headCenterZ = (backZ + frontZ) * 0.5;
    fitRz = THREE.MathUtils.clamp((frontZ - backZ) * 0.5, fitRx * 0.80, fitRx * 1.22);
  }

  let hairLift = 0;
  if (samples.headHairPts.length > 0) {
    const centralHair = samples.headHairPts.filter(
      (p) => Math.abs(p.x - headCenterX) <= fitRx * 0.95 && p.y >= skullTopY - 0.06 * heroScale
    );
    if (centralHair.length > 0) {
      const hairTopY = percentile(centralHair.map((p) => p.y), 0.94);
      hairLift = THREE.MathUtils.clamp((hairTopY - skullTopY) * 0.42, 0, 0.045 * heroScale);
      if (hairLift > 0.005 * heroScale) {
        fitRx *= 1.06;
        fitRz *= 1.06;
      }
    }
  }

  // Hollow hat cavity allows skull apex to sit cleanly inside the hat rim rather than perching on top!
  const hatSeatPos = new THREE.Vector3(
    headCenterX,
    skullTopY + hairLift - 0.082 * heroScale,
    headCenterZ
  );
  const headAnchor = mountOnBoneInHolderSpace(
    headTargetBone,
    hatSeatPos,
    _identityQuat,
    'HeroEquip_HeadAnchor'
  );
  const wearHeadHat = buildWearableHatGroup(fitRx, fitRz, heroScale);
  const wearHeadCrown = buildWearableCrownGroup(fitRx * 0.94, fitRz * 0.94);
  wearHeadCrown.position.y = 0.042 * heroScale;
  headAnchor.add(wearHeadHat, wearHeadCrown);

  // 2. Torso Anchors (Woodland Cloak & Chest Amulet conformed to chest/back/front)
  const torsoTargetBone = bones.chest ?? bones.spine ?? bones.hips ?? heroCustom.scaledRoot;
  let torsoPts = samples.torsoPts;
  if (torsoPts.length < 8) {
    const tMinY = overallBox.min.y + charHeight * 0.34;
    const tMaxY = overallBox.min.y + charHeight * 0.72;
    const fallbackTorso: THREE.Vector3[] = [];
    heroCustom.scaledRoot.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || isIgnoredDecorativeMesh(mesh) || !mesh.geometry?.attributes.position) return;
      const posAttr = mesh.geometry.attributes.position as THREE.BufferAttribute;
      const step = Math.max(1, Math.floor(posAttr.count / 1200));
      for (let i = 0; i < posAttr.count; i += step) {
        _v.fromBufferAttribute(posAttr, i).applyMatrix4(mesh.matrixWorld);
        if (_v.y >= tMinY && _v.y <= tMaxY && Math.abs(_v.x - charCenter.x) <= charSize.x * 0.3) {
          fallbackTorso.push(_v.clone());
        }
      }
    });
    torsoPts = fallbackTorso;
  }

  let torsoCenterX = charCenter.x;
  let torsoMinY = overallBox.min.y + charHeight * 0.42;
  let torsoMaxY = overallBox.min.y + charHeight * 0.72;
  let torsoHalfW = 0.24 * heroScale;
  let torsoBackZ = charCenter.z - 0.16 * heroScale;
  let torsoFrontZ = charCenter.z + 0.16 * heroScale;
  let chestFrontCenterZ = torsoFrontZ;

  if (torsoPts.length >= 6) {
    const tYs = torsoPts.map((p) => p.y);
    torsoMinY = percentile(tYs, 0.04);
    torsoMaxY = percentile(tYs, 0.96);
    const torsoSpan = Math.max(0.28 * heroScale, torsoMaxY - torsoMinY);
    const upperPts = torsoPts.filter((p) => p.y >= torsoMaxY - torsoSpan * 0.36);
    const upperPool = upperPts.length >= 5 ? upperPts : torsoPts;
    const midUpperPts = torsoPts.filter((p) => p.y >= torsoMinY + torsoSpan * 0.26);
    const backPool = midUpperPts.length >= 5 ? midUpperPts : torsoPts;

    const upperXs = upperPool.map((p) => p.x);
    const minTX = percentile(upperXs, 0.06);
    const maxTX = percentile(upperXs, 0.94);
    torsoCenterX = (minTX + maxTX) * 0.5;
    torsoHalfW = THREE.MathUtils.clamp((maxTX - minTX) * 0.5, 0.16 * heroScale, 0.46 * heroScale);

    torsoBackZ = percentile(backPool.map((p) => p.z), 0.04);
    torsoFrontZ = percentile(upperPool.map((p) => p.z), 0.96);

    const frontCenterPts = upperPool.filter(
      (p) =>
        Math.abs(p.x - torsoCenterX) <= torsoHalfW * 0.45 &&
        p.y <= torsoMaxY - torsoSpan * 0.06
    );
    chestFrontCenterZ =
      frontCenterPts.length > 0
        ? percentile(frontCenterPts.map((p) => p.z), 0.96)
        : torsoFrontZ;
  }

  const torsoSpan = Math.max(0.30 * heroScale, torsoMaxY - torsoMinY);
  const shoulderTopY = torsoMaxY - torsoSpan * 0.04;
  const torsoMidZ = (torsoBackZ + torsoFrontZ) * 0.5;
  const torsoHalfD = THREE.MathUtils.clamp(
    (torsoFrontZ - torsoBackZ) * 0.5,
    torsoHalfW * 0.55,
    torsoHalfW * 1.25
  );
  const capeLen = THREE.MathUtils.clamp(torsoSpan * 1.08, 0.46 * heroScale, 0.92 * heroScale);

  const cloakAnchor = mountOnBoneInHolderSpace(
    torsoTargetBone,
    new THREE.Vector3(torsoCenterX, shoulderTopY, torsoMidZ),
    _identityQuat,
    'HeroEquip_CloakAnchor'
  );
  const wearBodyCloak = buildWearableCloakGroup(torsoHalfW, torsoHalfD, capeLen, heroScale);
  cloakAnchor.add(wearBodyCloak);

  const amuletY = shoulderTopY - Math.min(0.14 * heroScale, torsoSpan * 0.24);
  const amuletAnchor = mountOnBoneInHolderSpace(
    torsoTargetBone,
    new THREE.Vector3(torsoCenterX, amuletY, chestFrontCenterZ + 0.02 * heroScale),
    _identityQuat,
    'HeroEquip_AmuletAnchor'
  );
  const wearAccessoryAmulet = buildWearableAmuletGroup(torsoHalfW, heroScale);
  amuletAnchor.add(wearAccessoryAmulet);

  // 3. Right-Hand Grip Anchor (Sword, Axe, Fishing Pole, Torch, Generic Held Item)
  const handTargetBone = bones.rightHand ?? bones.rightLowerArm ?? heroCustom.scaledRoot;
  const hasDedicatedHandBone = Boolean(bones.rightHand && bones.rightHand !== bones.rightLowerArm);
  const gripPos = new THREE.Vector3();
  const rightPocketNode =
    bones.rightHand?.getObjectByName('RightHandGripPocket') ??
    heroCustom.scaledRoot.getObjectByName('RightHandGripPocket');
  if (rightPocketNode) {
    rightPocketNode.updateWorldMatrix(true, false);
    rightPocketNode.getWorldPosition(gripPos);
  } else if (samples.rightHandPts.length >= 4 && hasDedicatedHandBone && bones.rightHand) {
    const centroid = new THREE.Vector3();
    for (const pt of samples.rightHandPts) centroid.add(pt);
    centroid.divideScalar(samples.rightHandPts.length);

    bones.rightHand.getWorldPosition(_v2);
    const offset = centroid.clone().sub(_v2);
    const maxHandOffset = 0.22 * heroScale;
    if (offset.length() > maxHandOffset) {
      offset.setLength(maxHandOffset);
    }
    gripPos.copy(_v2).addScaledVector(offset, 0.65);
  } else if (samples.rightHandPts.length >= 4 && !bones.rightHand) {
    const centroid = new THREE.Vector3();
    for (const pt of samples.rightHandPts) centroid.add(pt);
    centroid.divideScalar(samples.rightHandPts.length);
    gripPos.copy(centroid);
  } else if (bones.rightHand) {
    bones.rightHand.getWorldPosition(gripPos);
    if (!hasDedicatedHandBone && samples.rightHandPts.length >= 4) {
      // Forearm-only rig (no wrist bone): pick distal tip furthest from elbow
      let furthest = samples.rightHandPts[0];
      let bestDistSq = 0;
      for (const pt of samples.rightHandPts) {
        const dSq = pt.distanceToSquared(gripPos);
        if (dSq > bestDistSq) {
          bestDistSq = dSq;
          furthest = pt;
        }
      }
      gripPos.lerp(furthest, 0.88);
    } else if (bones.rightLowerArm && bones.rightLowerArm !== bones.rightHand) {
      bones.rightLowerArm.getWorldPosition(_v2);
      const dir = gripPos.clone().sub(_v2);
      if (dir.lengthSq() > 1e-5) {
        dir.normalize();
        gripPos.addScaledVector(dir, 0.045 * heroScale);
      }
    }
  } else if (samples.rightForearmPts.length >= 4) {
    // Lowest/outermost point of right forearm
    let lowest = samples.rightForearmPts[0];
    for (const pt of samples.rightForearmPts) {
      if (pt.y < lowest.y) lowest = pt;
    }
    gripPos.copy(lowest);
  } else {
    gripPos.set(
      charCenter.x - Math.max(0.28 * heroScale, charSize.x * 0.34),
      overallBox.min.y + charHeight * 0.45,
      charCenter.z + 0.08 * heroScale
    );
  }

  const handAnchor = mountOnBoneInHolderSpace(
    handTargetBone,
    gripPos,
    _identityQuat,
    'HeroEquip_RightHandAnchor'
  );
  const held = buildHeldItemsInAnchor(handAnchor, heroScale);

  // Left-Hand Grip Anchor (used for two-handed Parachute Blanket corner grip)
  const leftHandTargetBone = bones.leftHand ?? bones.leftLowerArm ?? heroCustom.scaledRoot;
  const hasDedicatedLeftHandBone = Boolean(
    bones.leftHand && bones.leftHand !== bones.leftLowerArm
  );
  const leftGripPos = new THREE.Vector3();
  const leftPocketNode =
    bones.leftHand?.getObjectByName('LeftHandGripPocket') ??
    heroCustom.scaledRoot.getObjectByName('LeftHandGripPocket');
  if (leftPocketNode) {
    leftPocketNode.updateWorldMatrix(true, false);
    leftPocketNode.getWorldPosition(leftGripPos);
  } else if (bones.leftHand) {
    bones.leftHand.getWorldPosition(leftGripPos);
    if (hasDedicatedLeftHandBone && bones.leftLowerArm && bones.leftLowerArm !== bones.leftHand) {
      bones.leftLowerArm.getWorldPosition(_v2);
      const dir = leftGripPos.clone().sub(_v2);
      if (dir.lengthSq() > 1e-5) {
        dir.normalize();
        leftGripPos.addScaledVector(dir, 0.045 * heroScale);
      }
    }
  } else {
    leftGripPos.set(
      charCenter.x + Math.max(0.28 * heroScale, charSize.x * 0.34),
      gripPos.y,
      gripPos.z
    );
  }
  const leftHandAnchor = mountOnBoneInHolderSpace(
    leftHandTargetBone,
    leftGripPos,
    _identityQuat,
    'HeroEquip_LeftHandAnchor'
  );

  // Off-hand Shield attached to Left Hand / Forearm Anchor
  const customShield = new THREE.Group();
  customShield.name = 'HeroEquip_Shield';
  customShield.position.set(0.09 * heroScale, 0.02 * heroScale, 0.08 * heroScale);
  customShield.rotation.set(0.04, -0.22, 0);
  const shieldFaceMat = new THREE.MeshStandardMaterial({ color: '#B47634', roughness: 0.62, flatShading: true });
  const shieldRimMat = new THREE.MeshStandardMaterial({ color: '#94A3B8', roughness: 0.35, metalness: 0.52 });
  const shieldBoard = new THREE.Mesh(
    new THREE.CylinderGeometry(0.26 * heroScale, 0.21 * heroScale, 0.05 * heroScale, 8),
    shieldFaceMat
  );
  shieldBoard.rotation.z = Math.PI / 2;
  shieldBoard.scale.set(1.16, 1, 0.92);
  shieldBoard.castShadow = true;
  const shieldRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.24 * heroScale, 0.024 * heroScale, 6, 12),
    shieldRimMat
  );
  shieldRim.rotation.y = Math.PI / 2;
  shieldRim.scale.set(0.92, 1.12, 1);
  const shieldBoss = new THREE.Mesh(new THREE.SphereGeometry(0.062 * heroScale, 8, 6), shieldRimMat);
  shieldBoss.position.set(0.032 * heroScale, 0, 0);
  shieldBoss.scale.set(0.55, 1, 1);
  customShield.userData.tintMeshes = [shieldBoard];
  customShield.add(shieldBoard, shieldRim, shieldBoss);
  customShield.visible = false;
  leftHandAnchor.add(customShield);

  // Off-hand Hunting Bow attached to Left Hand Anchor (right hand pulls bowstring!)
  const customBow = new THREE.Group();
  customBow.name = 'HeroEquip_Bow';
  customBow.position.set(0.02 * heroScale, 0, 0.06 * heroScale);
  customBow.visible = false;
  const bowWoodMat = new THREE.MeshStandardMaterial({ color: '#8F5A32', roughness: 0.8, flatShading: true });
  const bowSteelMat = new THREE.MeshStandardMaterial({ color: '#D0D7E2', roughness: 0.25, metalness: 0.88 });
  const cBowCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.45 * heroScale, -0.04 * heroScale),
    new THREE.Vector3(0, -0.21 * heroScale, 0.11 * heroScale),
    new THREE.Vector3(0, 0, 0.17 * heroScale),
    new THREE.Vector3(0, 0.21 * heroScale, 0.11 * heroScale),
    new THREE.Vector3(0, 0.45 * heroScale, -0.04 * heroScale),
  ]);
  const cBowStave = new THREE.Mesh(new THREE.TubeGeometry(cBowCurve, 12, 0.025 * heroScale, 6, false), bowWoodMat);
  cBowStave.castShadow = true;
  const cBowStringGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0.45 * heroScale, -0.04 * heroScale),
    new THREE.Vector3(0, 0, -0.04 * heroScale),
    new THREE.Vector3(0, -0.45 * heroScale, -0.04 * heroScale),
  ]);
  const cBowStringLine = new THREE.Line(cBowStringGeo, new THREE.LineBasicMaterial({ color: '#F8FAFC' }));
  const cBowArrow = new THREE.Group();
  cBowArrow.visible = false;
  const cArrowShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.012 * heroScale, 0.012 * heroScale, 0.66 * heroScale, 5), bowWoodMat);
  cArrowShaft.rotation.x = Math.PI / 2;
  cArrowShaft.position.set(0.025 * heroScale, 0, 0.23 * heroScale);
  const cArrowTip = new THREE.Mesh(new THREE.ConeGeometry(0.03 * heroScale, 0.085 * heroScale, 4), bowSteelMat);
  cArrowTip.rotation.x = Math.PI / 2;
  cArrowTip.position.set(0.025 * heroScale, 0, 0.58 * heroScale);
  cBowArrow.add(cArrowShaft, cArrowTip);
  customBow.userData.bowStringLine = cBowStringLine;
  customBow.userData.bowArrowGroup = cBowArrow;
  customBow.userData.bowScale = heroScale;
  customBow.add(cBowStave, cBowStringLine, cBowArrow);
  leftHandAnchor.add(customBow);

  // Match project visual style on all newly constructed equipment meshes
  applyBotwStyleToObject(headAnchor, visualStyle, { skipWorldSnow: true });
  applyBotwStyleToObject(cloakAnchor, visualStyle, { skipWorldSnow: true });
  applyBotwStyleToObject(amuletAnchor, visualStyle, { skipWorldSnow: true });
  applyBotwStyleToObject(handAnchor, visualStyle, { skipWorldSnow: true });
  applyBotwStyleToObject(leftHandAnchor, visualStyle, { skipWorldSnow: true });

  // Restore original root transform cleanly
  heroCustom.group.position.copy(prevPos);
  heroCustom.group.quaternion.copy(prevQuat);
  heroCustom.group.scale.copy(prevScale);
  heroCustom.group.updateMatrixWorld(true);

  return {
    handGripL: leftHandAnchor,
    handGripR: handAnchor,
    sword: held.sword,
    axe: held.axe,
    bow: customBow,
    shovel: held.shovel,
    rake: held.rake,
    hoe: held.hoe,
    broom: held.broom,
    wateringCan: held.wateringCan,
    fishingPole: held.fishingPole,
    fishingRodTip: held.fishingRodTip,
    torch: held.torch,
    grapplingHook: held.grapplingHook,
    heldGeneric: held.heldGeneric,
    shield: customShield,
    wearHeadHat,
    wearHeadCrown,
    wearBodyCloak,
    wearAccessoryAmulet,
    builtinHeadAddonNodes: samples.builtinHeadAddonNodes,
  };
}

function applyTintToHandle(node: THREE.Object3D, hex: string) {
  const meshes = node.userData.tintMeshes as THREE.Mesh[] | undefined;
  if (meshes && meshes.length > 0) {
    for (const m of meshes) {
      const mat = Array.isArray(m.material) ? m.material[0] : m.material;
      if ((mat as THREE.MeshStandardMaterial | undefined)?.color) {
        (mat as THREE.MeshStandardMaterial).color.set(hex);
      }
    }
    return;
  }
  const mesh = node as THREE.Mesh;
  if (mesh.isMesh && mesh.material) {
    const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    if ((mat as THREE.MeshStandardMaterial | undefined)?.color) {
      (mat as THREE.MeshStandardMaterial).color.set(hex);
    }
  }
}

export const DEFAULT_PROP_GRIP_TRANSFORM: PropGripTransform = {
  attachBodyPart: 'rightHand',
  position: [0, 0, 0],
  rotationDeg: [0, 0, 0],
  scale: 1,
};

export function hasCustomPropGripOffset(grip: PropGripTransform | null | undefined): boolean {
  if (!grip) return false;
  const [px, py, pz] = grip.position ?? [0, 0, 0];
  const [rx, ry, rz] = grip.rotationDeg ?? [0, 0, 0];
  const sc = typeof grip.scale === 'number' ? grip.scale : 1;
  return (
    Math.abs(px) > 0.001 ||
    Math.abs(py) > 0.001 ||
    Math.abs(pz) > 0.001 ||
    Math.abs(rx) > 0.1 ||
    Math.abs(ry) > 0.1 ||
    Math.abs(rz) > 0.1 ||
    Math.abs(sc - 1) > 0.005
  );
}

export function resolveItemGripTransform(
  item: InventoryItemDef | null | undefined,
  customAssets?: CustomAssetMeta[],
  motionOverride?: PropGripTransform | null
): PropGripTransform {
  const assetMeta =
    item?.customAssetId && customAssets
      ? customAssets.find((a) => a.id === item.customAssetId)
      : undefined;
  const basePart =
    motionOverride?.attachBodyPart ??
    item?.gripTransform?.attachBodyPart ??
    assetMeta?.gripTransform?.attachBodyPart ??
    resolveItemAttachBodyPart(item, customAssets) ??
    'rightHand';
  const source = motionOverride ?? item?.gripTransform ?? assetMeta?.gripTransform;
  if (!source) {
    return {
      attachBodyPart: basePart,
      position: [0, 0, 0],
      rotationDeg: [0, 0, 0],
      scale: 1,
    };
  }
  return {
    attachBodyPart: basePart,
    position: [
      Number((source.position?.[0] ?? 0).toFixed(3)),
      Number((source.position?.[1] ?? 0).toFixed(3)),
      Number((source.position?.[2] ?? 0).toFixed(3)),
    ],
    rotationDeg: [
      Number((source.rotationDeg?.[0] ?? 0).toFixed(1)),
      Number((source.rotationDeg?.[1] ?? 0).toFixed(1)),
      Number((source.rotationDeg?.[2] ?? 0).toFixed(1)),
    ],
    scale: Number(THREE.MathUtils.clamp(source.scale ?? 1, 0.15, 4.0).toFixed(2)),
  };
}

export function applyPropGripTransformToPivot(
  pivot: THREE.Object3D,
  grip: PropGripTransform | null | undefined,
  charScale = 1
): void {
  const safeScale = Math.max(0.25, charScale || 1);
  if (!grip) {
    pivot.position.set(0, 0, 0);
    pivot.rotation.set(0, 0, 0, 'XYZ');
    pivot.scale.setScalar(1);
    return;
  }
  const [px, py, pz] = grip.position ?? [0, 0, 0];
  const [rx, ry, rz] = grip.rotationDeg ?? [0, 0, 0];
  const sc = THREE.MathUtils.clamp(grip.scale ?? 1, 0.15, 4.0);
  pivot.position.set(px * safeScale, py * safeScale, pz * safeScale);
  pivot.rotation.set(
    THREE.MathUtils.degToRad(rx),
    THREE.MathUtils.degToRad(ry),
    THREE.MathUtils.degToRad(rz),
    'XYZ'
  );
  pivot.scale.setScalar(sc);
}

export function readPropGripTransformFromPivot(
  pivot: THREE.Object3D,
  charScale = 1,
  attachBodyPart?: ObjectAttachBodyPart
): PropGripTransform {
  const safeScale = Math.max(0.25, charScale || 1);
  const avgScale = (Math.abs(pivot.scale.x) + Math.abs(pivot.scale.y) + Math.abs(pivot.scale.z)) / 3;
  return {
    attachBodyPart,
    position: [
      Number(THREE.MathUtils.clamp(pivot.position.x / safeScale, -1.5, 1.5).toFixed(3)),
      Number(THREE.MathUtils.clamp(pivot.position.y / safeScale, -1.5, 1.5).toFixed(3)),
      Number(THREE.MathUtils.clamp(pivot.position.z / safeScale, -1.5, 1.5).toFixed(3)),
    ],
    rotationDeg: [
      Number(THREE.MathUtils.radToDeg(pivot.rotation.x).toFixed(1)),
      Number(THREE.MathUtils.radToDeg(pivot.rotation.y).toFixed(1)),
      Number(THREE.MathUtils.radToDeg(pivot.rotation.z).toFixed(1)),
    ],
    scale: Number(THREE.MathUtils.clamp(avgScale, 0.15, 4.0).toFixed(2)),
  };
}

function applySavedGripOffsetToNativeHandle(
  node: THREE.Object3D | undefined,
  grip: PropGripTransform | null | undefined
) {
  if (!node) return;
  if (!node.userData._baseGripCaptured) {
    node.userData._baseGripCaptured = true;
    node.userData._basePos = node.position.clone();
    node.userData._baseRot = node.rotation.clone();
    node.userData._baseScale = node.scale.clone();
  }
  const bp = node.userData._basePos as THREE.Vector3;
  const br = node.userData._baseRot as THREE.Euler;
  const bs = node.userData._baseScale as THREE.Vector3;
  if (!grip || !hasCustomPropGripOffset(grip)) {
    node.position.copy(bp);
    node.rotation.copy(br);
    node.scale.copy(bs);
    return;
  }
  node.position.set(
    bp.x + (grip.position?.[0] ?? 0),
    bp.y + (grip.position?.[1] ?? 0),
    bp.z + (grip.position?.[2] ?? 0)
  );
  node.rotation.set(
    br.x + THREE.MathUtils.degToRad(grip.rotationDeg?.[0] ?? 0),
    br.y + THREE.MathUtils.degToRad(grip.rotationDeg?.[1] ?? 0),
    br.z + THREE.MathUtils.degToRad(grip.rotationDeg?.[2] ?? 0),
    'XYZ'
  );
  const mult = THREE.MathUtils.clamp(grip.scale ?? 1, 0.15, 4.0);
  node.scale.set(bs.x * mult, bs.y * mult, bs.z * mult);
}

export function syncHeroEquipmentVisuals(
  handles: HeroEquipmentHandles,
  opts: {
    heldDef: InventoryItemDef | null;
    offhandDef?: InventoryItemDef | null;
    headDef: InventoryItemDef | null;
    bodyDef: InventoryItemDef | null;
    accDef: InventoryItemDef | null;
    isSwimming: boolean;
    isAttacking: boolean;
    isFishingActive: boolean;
    isGliding?: boolean;
    isBlocking?: boolean;
    isRiding?: boolean;
    customAssets?: CustomAssetMeta[];
    visualStyle?: VisualStyleId;
    motionPropPlacement?: PropGripTransform | null;
  }
): void {
  const {
    heldDef,
    offhandDef,
    headDef,
    bodyDef,
    accDef,
    isSwimming,
    isAttacking,
    isFishingActive,
    isGliding,
    isBlocking,
    isRiding,
    customAssets,
    visualStyle = 'painterlyPBR',
    motionPropPlacement,
  } = opts;
  const heldTool = heldDef?.toolKind ?? null;
  const showHandProp = !isGliding && !isRiding && (!isSwimming || isAttacking);
  const twoHandedHeld =
    heldDef?.handedness === 'twoHand' ||
    heldTool === 'axe' ||
    heldTool === 'bow' ||
    heldTool === 'fishingPole' ||
    heldTool === 'shovel' ||
    heldTool === 'rake' ||
    heldTool === 'hoe' ||
    heldTool === 'broom';

  // Custom imported GLB / Object Maker held prop support in Play Mode with saved PropGripTransform
  const hasCustomGlbHeld = Boolean(heldDef?.customAssetId && getCachedAssetSync(heldDef.customAssetId));
  const activeHeldGrip = heldDef
    ? resolveItemGripTransform(heldDef, customAssets, motionPropPlacement)
    : null;

  if (hasCustomGlbHeld && heldDef && showHandProp) {
    const targetAnchor =
      activeHeldGrip?.attachBodyPart === 'leftHand'
        ? handles.handGripL ?? handles.handGripR
        : handles.handGripR ?? handles.handGripL;
    const desiredSig = `${heldDef.id}|${heldDef.customAssetId}|${activeHeldGrip?.attachBodyPart ?? 'rightHand'}`;
    if (targetAnchor) {
      if (handles.customHeldPropSig !== desiredSig) {
        if (handles.customHeldPropGroup) {
          disposeAttachedGroup(handles.customHeldPropGroup);
          handles.customHeldPropGroup = null;
          handles.customHeldPropPivot = null;
        }
        const attachPart = activeHeldGrip?.attachBodyPart === 'leftHand' ? 'leftHand' : 'rightHand';
        const built = buildNormalizedAttachmentMesh(heldDef, attachPart, 1, visualStyle, '');
        const pivot = new THREE.Group();
        pivot.name = 'PlayModePropGripPivot';
        pivot.add(built);
        targetAnchor.add(pivot);
        handles.customHeldPropGroup = pivot;
        handles.customHeldPropPivot = pivot;
        handles.customHeldPropSig = desiredSig;
      }
      if (handles.customHeldPropPivot) {
        handles.customHeldPropPivot.visible = true;
        applyPropGripTransformToPivot(handles.customHeldPropPivot, activeHeldGrip, 1);
      }
    }
  } else if (handles.customHeldPropPivot) {
    handles.customHeldPropPivot.visible = false;
  }

  const showNativeHeld = showHandProp && !hasCustomGlbHeld;
  if (handles.sword) {
    handles.sword.visible = showNativeHeld && heldTool === 'sword';
    if (handles.sword.visible) applySavedGripOffsetToNativeHandle(handles.sword, activeHeldGrip);
  }
  if (handles.axe) {
    handles.axe.visible = showNativeHeld && heldTool === 'axe';
    if (handles.axe.visible) applySavedGripOffsetToNativeHandle(handles.axe, activeHeldGrip);
  }
  if (handles.bow) {
    handles.bow.visible = showNativeHeld && heldTool === 'bow';
    if (handles.bow.visible) applySavedGripOffsetToNativeHandle(handles.bow, activeHeldGrip);
  }
  if (handles.shovel) {
    handles.shovel.visible = showNativeHeld && heldTool === 'shovel';
    if (handles.shovel.visible) applySavedGripOffsetToNativeHandle(handles.shovel, activeHeldGrip);
  }
  if (handles.rake) {
    handles.rake.visible = showNativeHeld && heldTool === 'rake';
    if (handles.rake.visible) applySavedGripOffsetToNativeHandle(handles.rake, activeHeldGrip);
  }
  if (handles.hoe) {
    handles.hoe.visible = showNativeHeld && heldTool === 'hoe';
    if (handles.hoe.visible) applySavedGripOffsetToNativeHandle(handles.hoe, activeHeldGrip);
  }
  if (handles.broom) {
    handles.broom.visible = showNativeHeld && heldTool === 'broom';
    if (handles.broom.visible) applySavedGripOffsetToNativeHandle(handles.broom, activeHeldGrip);
  }
  if (handles.wateringCan) {
    handles.wateringCan.visible = showNativeHeld && heldTool === 'wateringCan';
    if (handles.wateringCan.visible) {
      applySavedGripOffsetToNativeHandle(handles.wateringCan, activeHeldGrip);
    }
  }
  if (handles.fishingPole) {
    handles.fishingPole.visible =
      !isGliding && !isRiding && (showNativeHeld || isFishingActive) && heldTool === 'fishingPole';
    if (handles.fishingPole.visible) {
      applySavedGripOffsetToNativeHandle(handles.fishingPole, activeHeldGrip);
    }
  }
  if (handles.torch) {
    const torchOn = showNativeHeld && !isRiding && heldTool === 'torch';
    handles.torch.visible = torchOn;
    if (torchOn) applySavedGripOffsetToNativeHandle(handles.torch, activeHeldGrip);
    const torchLight = handles.torch.userData.torchLight as THREE.PointLight | undefined;
    if (torchLight) torchLight.intensity = torchOn ? 5.2 : 0;
  }
  if (handles.grapplingHook) {
    handles.grapplingHook.visible = showNativeHeld && !isRiding && heldTool === 'grapplingHook';
    if (handles.grapplingHook.visible) {
      applySavedGripOffsetToNativeHandle(handles.grapplingHook, activeHeldGrip);
    }
  }
  if (handles.heldGeneric) {
    const isGenericHeld = Boolean(heldDef && !heldTool && !hasCustomGlbHeld);
    handles.heldGeneric.visible = showNativeHeld && !isRiding && isGenericHeld;
    if (isGenericHeld && heldDef) {
      (handles.heldGeneric.material as THREE.MeshStandardMaterial).color.set(heldDef.colorHex);
      applySavedGripOffsetToNativeHandle(handles.heldGeneric, activeHeldGrip);
    }
  }
  if (handles.shield) {
    const showShield = Boolean(offhandDef) && !isGliding && !isSwimming && !isRiding && !twoHandedHeld;
    handles.shield.visible = showShield;
    if (showShield && offhandDef) {
      applyTintToHandle(handles.shield, offhandDef.wearColorHex ?? offhandDef.colorHex);
      // Turn shield face forward (+Z) across the front guard when actively raised
      handles.shield.rotation.set(
        isBlocking ? 0.35 : 0.04,
        isBlocking ? -0.18 : -0.22,
        isBlocking ? -0.38 : 0
      );
    }
  }

  const isCrownItem = Boolean(
    headDef && (headDef.id === 'golden_crown' || /\bcrown\b/i.test(headDef.name))
  );
  if (handles.wearHeadHat) {
    const showHat = Boolean(headDef && !isCrownItem);
    handles.wearHeadHat.visible = showHat;
    if (showHat && headDef) {
      const hex =
        headDef.id === 'ranger_hat'
          ? headDef.wearColorHex ?? '#9A5B2F'
          : headDef.wearColorHex ?? headDef.colorHex;
      applyTintToHandle(handles.wearHeadHat, hex);
    }
  }
  if (handles.wearHeadCrown) {
    handles.wearHeadCrown.visible = isCrownItem;
    if (isCrownItem && headDef) {
      const hex =
        headDef.id === 'golden_crown'
          ? '#F2C230'
          : headDef.wearColorHex ?? headDef.colorHex;
      applyTintToHandle(handles.wearHeadCrown, hex);
    }
  }
  if (handles.builtinHeadAddonNodes && handles.builtinHeadAddonNodes.length > 0) {
    const hideBuiltin = Boolean(headDef);
    for (const addon of handles.builtinHeadAddonNodes) {
      addon.visible = !hideBuiltin;
    }
  }

  if (handles.wearBodyCloak) {
    handles.wearBodyCloak.visible = Boolean(bodyDef);
    if (bodyDef) {
      applyTintToHandle(
        handles.wearBodyCloak,
        bodyDef.wearColorHex ?? bodyDef.colorHex ?? '#256F3E'
      );
    }
  }
  if (handles.wearAccessoryAmulet) {
    handles.wearAccessoryAmulet.visible = Boolean(accDef);
    if (accDef) {
      applyTintToHandle(
        handles.wearAccessoryAmulet,
        accDef.wearColorHex ?? accDef.colorHex ?? '#2DD4BF'
      );
    }
  }
}

export const OBJECT_BODY_PART_OPTIONS: {
  id: ObjectAttachBodyPart;
  label: string;
  short: string;
}[] = [
  { id: 'rightHand', label: 'Right Hand (Main Hand)', short: 'Right Hand' },
  { id: 'leftHand', label: 'Left Hand (Off-Hand)', short: 'Left Hand' },
  { id: 'head', label: 'Head / Skull', short: 'Head' },
  { id: 'chest', label: 'Chest / Torso', short: 'Chest' },
  { id: 'back', label: 'Back / Shoulders', short: 'Back' },
  { id: 'neck', label: 'Neck / Collar', short: 'Neck' },
  { id: 'hips', label: 'Hips / Waist', short: 'Hips' },
  { id: 'leftArm', label: 'Left Arm / Forearm', short: 'Left Arm' },
  { id: 'rightArm', label: 'Right Arm / Forearm', short: 'Right Arm' },
  { id: 'leftFoot', label: 'Left Foot / Boot', short: 'Left Foot' },
  { id: 'rightFoot', label: 'Right Foot / Boot', short: 'Right Foot' },
  { id: 'leftWing', label: 'Left Wing (Creatures)', short: 'Left Wing' },
  { id: 'rightWing', label: 'Right Wing (Creatures)', short: 'Right Wing' },
  { id: 'tail', label: 'Tail (Creatures & Monsters)', short: 'Tail' },
];

export const OBJECT_BODY_PART_LABELS: Record<ObjectAttachBodyPart, string> =
  OBJECT_BODY_PART_OPTIONS.reduce(
    (acc, opt) => {
      acc[opt.id] = opt.short;
      return acc;
    },
    {} as Record<ObjectAttachBodyPart, string>
  );

export function resolveItemAttachBodyPart(
  item: InventoryItemDef | null | undefined,
  customAssets?: CustomAssetMeta[]
): ObjectAttachBodyPart | null {
  if (!item) return null;
  if (item.attachBodyPart) return item.attachBodyPart;
  if (item.customAssetId && customAssets) {
    const meta = customAssets.find((a) => a.id === item.customAssetId);
    if (meta?.attachBodyPart) return meta.attachBodyPart;
  }
  if (item.toolKind === 'bow') return 'leftHand';
  if (item.toolKind) return 'rightHand';
  if (item.wearSlot === 'offhand') return 'leftHand';
  if (item.wearSlot === 'head') return 'head';
  if (item.wearSlot === 'body') return 'back';
  if (item.wearSlot === 'accessory') return 'neck';
  return null;
}

export function disposeAttachedGroup(group: THREE.Object3D | null | undefined) {
  if (!group) return;
  group.parent?.remove(group);
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        m.dispose();
      }
    }
  });
}

function clearNativeHeroRigEquipment(heroRig: HeroRig | undefined) {
  if (!heroRig) return;
  if (heroRig.sword) heroRig.sword.visible = false;
  if (heroRig.axe) heroRig.axe.visible = false;
  if (heroRig.bow) heroRig.bow.visible = false;
  if (heroRig.shovel) heroRig.shovel.visible = false;
  if (heroRig.rake) heroRig.rake.visible = false;
  if (heroRig.hoe) heroRig.hoe.visible = false;
  if (heroRig.broom) heroRig.broom.visible = false;
  if (heroRig.wateringCan) heroRig.wateringCan.visible = false;
  if (heroRig.fishingPole) heroRig.fishingPole.visible = false;
  if (heroRig.torch) {
    heroRig.torch.visible = false;
    const torchLight = heroRig.torch.userData.torchLight as THREE.PointLight | undefined;
    if (torchLight) torchLight.intensity = 0;
  }
  if (heroRig.grapplingHook) heroRig.grapplingHook.visible = false;
  if (heroRig.heldGeneric) heroRig.heldGeneric.visible = false;
  if (heroRig.shield) heroRig.shield.visible = false;
  if (heroRig.wearHeadHat) heroRig.wearHeadHat.visible = false;
  if (heroRig.wearHeadCrown) heroRig.wearHeadCrown.visible = false;
  if (heroRig.wearBodyCloak) heroRig.wearBodyCloak.visible = false;
  if (heroRig.wearAccessoryAmulet) heroRig.wearAccessoryAmulet.visible = false;
}

export function setHeroGrappleClawLoaded(
  handles: HeroEquipmentHandles | null | undefined,
  loaded: boolean
): void {
  const gh = handles?.grapplingHook;
  if (!gh) return;
  const clawHead = gh.userData.clawHead as THREE.Object3D | undefined;
  if (clawHead) {
    clawHead.visible = loaded;
  }
}

export function getHeroGrappleMuzzleWorldPos(
  handles: HeroEquipmentHandles | null | undefined,
  heroX: number,
  heroY: number,
  heroZ: number,
  heroYaw: number,
  out: THREE.Vector3
): THREE.Vector3 {
  const gh = handles?.grapplingHook;
  if (gh && gh.visible) {
    const muzzle = (gh.userData.muzzleNode as THREE.Object3D | undefined) ?? gh;
    muzzle.updateWorldMatrix(true, false);
    muzzle.getWorldPosition(out);
    if (Number.isFinite(out.x) && Number.isFinite(out.y) && Number.isFinite(out.z)) {
      return out;
    }
  }
  // Fallback right-hand muzzle position in front of hero's right shoulder
  const fwdX = Math.sin(heroYaw);
  const fwdZ = Math.cos(heroYaw);
  const rightX = Math.cos(heroYaw);
  const rightZ = -Math.sin(heroYaw);
  return out.set(
    heroX + fwdX * 0.55 - rightX * 0.28,
    heroY + 1.28,
    heroZ + fwdZ * 0.55 - rightZ * 0.28
  );
}

export function setHeroBowDrawVisual(
  handles: HeroEquipmentHandles | null | undefined,
  draw01: number,
  showArrow: boolean
): void {
  const bow = handles?.bow;
  if (!bow) return;
  const d = THREE.MathUtils.clamp(draw01, 0, 1);
  const hs = Number(bow.userData.bowScale) || 1;
  const strLine = bow.userData.bowStringLine as THREE.Line | undefined;
  if (strLine) {
    const pos = strLine.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (pos && pos.count >= 3) {
      const pullZ = (-0.04 - d * 0.34) * hs;
      pos.setXYZ(1, 0, 0, pullZ);
      pos.needsUpdate = true;
    }
  }
  const arrowGrp = bow.userData.bowArrowGroup as THREE.Group | undefined;
  if (arrowGrp) {
    arrowGrp.visible = showArrow;
    arrowGrp.position.z = -d * 0.32 * hs;
  }
}

function findNamedBoneInRoot(
  root: THREE.Object3D,
  patterns: RegExp[],
  exclude?: RegExp
): THREE.Object3D | null {
  const candidates: THREE.Object3D[] = [];
  root.traverse((obj) => {
    if (!obj.name) return;
    if (exclude && exclude.test(obj.name)) return;
    candidates.push(obj);
  });
  for (const pat of patterns) {
    const boneHit = candidates.find((c) => (c as THREE.Bone).isBone && pat.test(c.name));
    if (boneHit) return boneHit;
    const objHit = candidates.find((c) => pat.test(c.name));
    if (objHit) return objHit;
  }
  return null;
}

function resolveSculptedHandStudioAnchor(
  root: THREE.Object3D,
  side: 'right' | 'left'
): THREE.Object3D | null {
  const prefix = side === 'right' ? 'Right' : 'Left';
  const pocket = root.getObjectByName(`${prefix}HandGripPocket`);
  if (!pocket) return null;
  const anchorName = `StudioHandGripAnchor_${prefix}`;
  let anchor = pocket.getObjectByName(anchorName);
  if (!anchor) {
    anchor = new THREE.Object3D();
    anchor.name = anchorName;
    pocket.add(anchor);
  }
  const sculptedHand =
    pocket.parent?.name === `${prefix}SculptedHand`
      ? pocket.parent
      : root.getObjectByName(`${prefix}SculptedHand`);
  if (sculptedHand) {
    // Undo sculpted hand's local basis rotation so anchor axes match bind RightHand/LeftHand
    // (+Z = thumb/shaft forward, -Z = pinky/pommel, -Y = inner palm, ∓X = distal)
    // while inheriting the live non-penetrating GripPocket position every frame!
    anchor.quaternion.copy(sculptedHand.quaternion).invert();
  }
  return anchor;
}

export function resolveAttachmentBone(
  runtime: {
    instance: CustomModelInstance;
    heroRig?: HeroRig;
    baddieRig?: BaddieRig;
    quadrupedRig?: QuadrupedMonsterRig;
    customEquipmentHandles?: HeroEquipmentHandles | null;
  },
  part: ObjectAttachBodyPart
): THREE.Object3D {
  const root = runtime.instance.modelRoot;
  const rig = runtime.instance.proceduralRig;
  const heroRig = runtime.heroRig;
  const baddieRig = runtime.baddieRig;
  const customHandles = runtime.customEquipmentHandles;

  switch (part) {
    case 'rightHand':
      return (
        heroRig?.handGripR ??
        resolveSculptedHandStudioAnchor(root, 'right') ??
        customHandles?.handGripR ??
        resolveRoleBone(runtime.instance, 'rightHand') ??
        heroRig?.forearmR ??
        baddieRig?.armR ??
        rig?.getRoleBoneNode('rightLowerArm') ??
        rig?.getRoleBoneNode('rightUpperArm') ??
        findNamedBoneInRoot(root, [/claw.*r|front.*right|right.*paw|mouthanchor/i]) ??
        root
      );
    case 'leftHand':
      return (
        heroRig?.handGripL ??
        resolveSculptedHandStudioAnchor(root, 'left') ??
        customHandles?.handGripL ??
        resolveRoleBone(runtime.instance, 'leftHand') ??
        heroRig?.forearmL ??
        baddieRig?.armL ??
        rig?.getRoleBoneNode('leftLowerArm') ??
        rig?.getRoleBoneNode('leftUpperArm') ??
        findNamedBoneInRoot(root, [/claw.*l|front.*left|left.*paw/i]) ??
        root
      );
    case 'head':
      return (
        heroRig?.head ??
        baddieRig?.head ??
        rig?.getRoleBoneNode('head') ??
        resolveRoleBone(runtime.instance, 'head') ??
        findNamedBoneInRoot(root, [/monsterhead|head/i], /hat|hair|eye|jaw|end/i) ??
        root
      );
    case 'neck':
      return (
        rig?.getRoleBoneNode('neck') ??
        resolveRoleBone(runtime.instance, 'neck') ??
        findNamedBoneInRoot(root, [/neck/i]) ??
        rig?.getRoleBoneNode('chest') ??
        heroRig?.spinePivot ??
        baddieRig?.torso ??
        root
      );
    case 'chest':
    case 'back':
      return (
        rig?.getRoleBoneNode('chest') ??
        resolveRoleBone(runtime.instance, 'chest') ??
        heroRig?.torso ??
        baddieRig?.torso ??
        heroRig?.spinePivot ??
        rig?.getRoleBoneNode('spine') ??
        findNamedBoneInRoot(root, [/monsterchest|chest|torso|spine/i]) ??
        root
      );
    case 'hips':
      return (
        rig?.getRoleBoneNode('hips') ??
        resolveRoleBone(runtime.instance, 'hips') ??
        heroRig?.bodyPivot ??
        baddieRig?.bodyPivot ??
        findNamedBoneInRoot(root, [/monsterhips|monsterbodypivot|hips|pelvis/i]) ??
        root
      );
    case 'leftArm':
      return (
        heroRig?.forearmL ??
        heroRig?.armL ??
        baddieRig?.armL ??
        rig?.getRoleBoneNode('leftLowerArm') ??
        rig?.getRoleBoneNode('leftUpperArm') ??
        root
      );
    case 'rightArm':
      return (
        heroRig?.forearmR ??
        heroRig?.armR ??
        baddieRig?.armR ??
        rig?.getRoleBoneNode('rightLowerArm') ??
        rig?.getRoleBoneNode('rightUpperArm') ??
        root
      );
    case 'leftFoot':
      return (
        findNamedBoneInRoot(root, [/(left|l)[_.\-\s]*(foot|ankle|toe|paw|hoof)/i], /end|tip/i) ??
        rig?.getRoleBoneNode('leftLowerLeg') ??
        rig?.getRoleBoneNode('leftUpperLeg') ??
        heroRig?.legL ??
        root
      );
    case 'rightFoot':
      return (
        findNamedBoneInRoot(root, [/(right|r)[_.\-\s]*(foot|ankle|toe|paw|hoof)/i], /end|tip/i) ??
        rig?.getRoleBoneNode('rightLowerLeg') ??
        rig?.getRoleBoneNode('rightUpperLeg') ??
        heroRig?.legR ??
        root
      );
    case 'leftWing':
      return (
        baddieRig?.wingL ??
        findNamedBoneInRoot(root, [/left.*wing|wing.*l|wingl/i]) ??
        heroRig?.armL ??
        rig?.getRoleBoneNode('chest') ??
        root
      );
    case 'rightWing':
      return (
        baddieRig?.wingR ??
        findNamedBoneInRoot(root, [/right.*wing|wing.*r|wingr/i]) ??
        heroRig?.armR ??
        rig?.getRoleBoneNode('chest') ??
        root
      );
    case 'tail':
      return (
        findNamedBoneInRoot(root, [/tail/i]) ??
        heroRig?.bodyPivot ??
        baddieRig?.bodyPivot ??
        rig?.getRoleBoneNode('hips') ??
        root
      );
  }
}

function buildNormalizedAttachmentMesh(
  item: InventoryItemDef,
  part: ObjectAttachBodyPart,
  charScale: number,
  visualStyle: VisualStyleId,
  targetBoneName: string
): THREE.Group {
  const wrapper = new THREE.Group();
  wrapper.name = 'StudioInventoryAttachment';

  let content: THREE.Group | null = null;
  if (item.customAssetId) {
    const cached = getCachedAssetSync(item.customAssetId);
    if (cached) {
      content = SkeletonUtils.clone(cached.scene) as THREE.Group;
    }
  }
  if (!content) {
    content = buildPickupItemMesh(item.meshKind, item.wearColorHex ?? item.colorHex);
    content.position.set(0, 0, 0);
    content.userData.floatSpin = false;
  }

  content.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(content);
  const size = new THREE.Vector3(0.4, 0.4, 0.4);
  const center = new THREE.Vector3();
  if (!box.isEmpty()) {
    box.getSize(size);
    box.getCenter(center);
  }
  const maxDim = Math.max(0.08, size.x, size.y, size.z);
  const desiredMeters =
    item.meshKind === 'fishingPole'
      ? 1.15
      : item.meshKind === 'sword' || item.meshKind === 'axe' || item.meshKind === 'staff'
      ? 0.72
      : part === 'back'
      ? 0.56
      : part === 'head'
      ? 0.44
      : 0.38;
  const normScale = (desiredMeters * charScale) / maxDim;

  const normalized = new THREE.Group();
  normalized.scale.setScalar(normScale);
  content.position.set(-center.x, -box.min.y, -center.z);
  normalized.add(content);

  // Orient cleanly based on target body part
  switch (part) {
    case 'rightHand':
      normalized.rotation.set(Math.PI * 0.42, 0, 0);
      normalized.position.set(0, 0, 0.04 * charScale);
      break;
    case 'leftHand':
      normalized.rotation.set(Math.PI * 0.42, 0, 0);
      normalized.position.set(0, 0, 0.04 * charScale);
      break;
    case 'head':
      normalized.position.set(0, 0.22 * charScale, 0);
      break;
    case 'neck':
      normalized.position.set(0, -0.02 * charScale, 0.16 * charScale);
      break;
    case 'chest':
      normalized.position.set(0, 0.06 * charScale, 0.2 * charScale);
      break;
    case 'back':
      normalized.position.set(0, 0.08 * charScale, -0.24 * charScale);
      normalized.rotation.set(-0.18, Math.PI, 0);
      break;
    case 'hips':
      normalized.position.set(0.22 * charScale, 0, 0.04 * charScale);
      break;
    case 'leftArm':
      normalized.position.set(0.08 * charScale, -0.06 * charScale, 0);
      break;
    case 'rightArm':
      normalized.position.set(-0.08 * charScale, -0.06 * charScale, 0);
      break;
    case 'leftFoot':
    case 'rightFoot': {
      const isHipOrUpperLeg = /upperleg|thigh/i.test(targetBoneName);
      const isLowerLeg = /lowerleg|shin|calf|knee/i.test(targetBoneName);
      const footY = isHipOrUpperLeg
        ? -0.42 * charScale
        : isLowerLeg
        ? -0.32 * charScale
        : -0.04 * charScale;
      normalized.position.set(0, footY, 0.08 * charScale);
      break;
    }
    case 'leftWing':
    case 'rightWing':
      normalized.position.set(0, 0.06 * charScale, -0.06 * charScale);
      break;
    case 'tail':
      normalized.position.set(0, 0.02 * charScale, -0.14 * charScale);
      break;
  }

  wrapper.add(normalized);
  applyBotwStyleToObject(wrapper, visualStyle, { skipWorldSnow: true });
  return wrapper;
}

export function buildNormalizedCustomAssetPropMesh(
  assetId: string,
  part: ObjectAttachBodyPart,
  charScale: number,
  visualStyle: VisualStyleId,
  targetBoneName: string
): THREE.Group | null {
  const cached = getCachedAssetSync(assetId);
  if (!cached) return null;
  const fakeItem: InventoryItemDef = {
    id: `asset_${assetId}`,
    name: 'Custom Prop',
    category: 'tool',
    colorHex: '#94A3B8',
    icon: 'wrench',
    description: '',
    meshKind: 'sword',
    customAssetId: assetId,
    attachBodyPart: part,
  };
  return buildNormalizedAttachmentMesh(fakeItem, part, charScale, visualStyle, targetBoneName);
}

export function applyStudioInventoryAttachment(opts: {
  runtime: {
    descriptor: { target: { kind: string } };
    instance: CustomModelInstance;
    boundsSize: THREE.Vector3;
    heroRig?: HeroRig;
    baddieRig?: BaddieRig;
    quadrupedRig?: QuadrupedMonsterRig;
    customEquipmentHandles?: HeroEquipmentHandles | null;
    studioAttachedGroup?: THREE.Group | null;
    activePropPivot?: THREE.Group | null;
    activePropCharScale?: number;
  };
  item: InventoryItemDef | null;
  customAssets: CustomAssetMeta[];
  visualStyle: VisualStyleId;
  gripOverride?: PropGripTransform | null;
  forceEditablePivot?: boolean;
}): void {
  const {
    runtime,
    item,
    customAssets,
    visualStyle,
    gripOverride,
    forceEditablePivot = false,
  } = opts;

  if (runtime.studioAttachedGroup) {
    disposeAttachedGroup(runtime.studioAttachedGroup);
    runtime.studioAttachedGroup = null;
  }
  runtime.activePropPivot = null;

  clearNativeHeroRigEquipment(runtime.heroRig);
  if (runtime.customEquipmentHandles) {
    syncHeroEquipmentVisuals(runtime.customEquipmentHandles, {
      heldDef: null,
      offhandDef: null,
      headDef: null,
      bodyDef: null,
      accDef: null,
      isSwimming: false,
      isAttacking: false,
      isFishingActive: false,
    });
  }

  if (!item) return;

  const effectiveGrip = resolveItemGripTransform(item, customAssets, gripOverride);
  const part = effectiveGrip.attachBodyPart ?? resolveItemAttachBodyPart(item, customAssets) ?? 'rightHand';
  const useCustomPivot =
    forceEditablePivot ||
    Boolean(item.customAssetId) ||
    hasCustomPropGripOffset(effectiveGrip) ||
    Boolean(gripOverride?.attachBodyPart);

  const isCustomGlbActor =
    runtime.descriptor.target.kind === 'customAsset' ||
    runtime.descriptor.target.kind === 'standardHumanoid';
  const matchesNativeSlot =
    !useCustomPivot &&
    !item.customAssetId &&
    ((part === 'rightHand' && Boolean(item.toolKind)) ||
      (part === 'leftHand' && item.wearSlot === 'offhand') ||
      (part === 'head' && item.wearSlot === 'head') ||
      (part === 'back' && item.wearSlot === 'body') ||
      (part === 'neck' && item.wearSlot === 'accessory'));

  if (isCustomGlbActor && matchesNativeSlot) {
    if (!runtime.customEquipmentHandles) {
      runtime.customEquipmentHandles = attachEquipmentToCustomModel(
        runtime.instance,
        visualStyle
      );
    }
    syncHeroEquipmentVisuals(runtime.customEquipmentHandles, {
      heldDef: part === 'rightHand' || item.toolKind === 'bow' ? item : null,
      offhandDef: part === 'leftHand' && item.toolKind !== 'bow' ? item : null,
      headDef: part === 'head' ? item : null,
      bodyDef: part === 'back' ? item : null,
      accDef: part === 'neck' ? item : null,
      isSwimming: false,
      isAttacking: false,
      isFishingActive: false,
      customAssets,
      visualStyle,
      motionPropPlacement: effectiveGrip,
    });
    return;
  }

  const heroRig = runtime.heroRig;
  const hasBuiltInHeroHandles = Boolean(
    heroRig &&
      (heroRig.sword ||
        heroRig.bow ||
        heroRig.shield ||
        heroRig.wearHeadHat ||
        heroRig.wearHeadCrown ||
        heroRig.wearBodyCloak ||
        heroRig.wearAccessoryAmulet)
  );
  if (hasBuiltInHeroHandles && heroRig && matchesNativeSlot) {
    if (item.toolKind === 'bow' && heroRig.bow) {
      heroRig.bow.visible = true;
      return;
    }
    if (part === 'rightHand') {
      if (item.toolKind === 'sword' && heroRig.sword) heroRig.sword.visible = true;
      else if (item.toolKind === 'axe' && heroRig.axe) heroRig.axe.visible = true;
      else if (item.toolKind === 'shovel' && heroRig.shovel) heroRig.shovel.visible = true;
      else if (item.toolKind === 'rake' && heroRig.rake) heroRig.rake.visible = true;
      else if (item.toolKind === 'hoe' && heroRig.hoe) heroRig.hoe.visible = true;
      else if (item.toolKind === 'broom' && heroRig.broom) heroRig.broom.visible = true;
      else if (item.toolKind === 'wateringCan' && heroRig.wateringCan) heroRig.wateringCan.visible = true;
      else if (item.toolKind === 'fishingPole' && heroRig.fishingPole)
        heroRig.fishingPole.visible = true;
      else if (item.toolKind === 'torch' && heroRig.torch) {
        heroRig.torch.visible = true;
        const tl = heroRig.torch.userData.torchLight as THREE.PointLight | undefined;
        if (tl) tl.intensity = 5.2;
      } else if (item.toolKind === 'grapplingHook' && heroRig.grapplingHook) {
        heroRig.grapplingHook.visible = true;
      }
      return;
    }
    if (part === 'leftHand' && heroRig.shield) {
      heroRig.shield.visible = true;
      applyTintToHandle(heroRig.shield, item.wearColorHex ?? item.colorHex);
      return;
    }
    if (part === 'head') {
      const isCrown =
        item.id === 'golden_crown' || /\bcrown\b/i.test(item.name);
      if (isCrown && heroRig.wearHeadCrown) {
        heroRig.wearHeadCrown.visible = true;
        applyTintToHandle(heroRig.wearHeadCrown, item.wearColorHex ?? item.colorHex);
        return;
      }
      if (!isCrown && heroRig.wearHeadHat) {
        heroRig.wearHeadHat.visible = true;
        applyTintToHandle(heroRig.wearHeadHat, item.wearColorHex ?? item.colorHex);
        return;
      }
    }
    if (part === 'back' && heroRig.wearBodyCloak) {
      heroRig.wearBodyCloak.visible = true;
      applyTintToHandle(heroRig.wearBodyCloak, item.wearColorHex ?? item.colorHex);
      return;
    }
    if (part === 'neck' && heroRig.wearAccessoryAmulet) {
      heroRig.wearAccessoryAmulet.visible = true;
      applyTintToHandle(heroRig.wearAccessoryAmulet, item.wearColorHex ?? item.colorHex);
      return;
    }
  }

  // Universal direct bone attachment with an editable propGripPivot in normalized studio meter space
  const targetBone = resolveAttachmentBone(runtime, part);
  const charHeight = Math.max(0.75, runtime.boundsSize.y || 1.65);
  const charScale = THREE.MathUtils.clamp(charHeight / 1.65, 0.55, 2.2);

  targetBone.updateWorldMatrix(true, false);
  targetBone.matrixWorld.decompose(_v, _q, _s);
  const avgBoneScale = Math.max(
    0.0001,
    (Math.abs(_s.x) + Math.abs(_s.y) + Math.abs(_s.z)) / 3
  );

  const boneHost = new THREE.Group();
  boneHost.name = 'StudioInventoryBoneHost';
  boneHost.scale.setScalar(1 / avgBoneScale);

  const gripPivot = new THREE.Group();
  gripPivot.name = 'StudioPropGripPivot';
  gripPivot.userData.isPropGripPivot = true;
  gripPivot.userData.charScale = charScale;

  const attached = buildNormalizedAttachmentMesh(
    item,
    part,
    charScale,
    visualStyle,
    targetBone.name ?? ''
  );
  gripPivot.add(attached);
  applyPropGripTransformToPivot(gripPivot, effectiveGrip, charScale);

  boneHost.add(gripPivot);
  targetBone.add(boneHost);
  runtime.studioAttachedGroup = boneHost;
  runtime.activePropPivot = gripPivot;
  runtime.activePropCharScale = charScale;

  // Inform sculpted hand rig about the mounted inventory prop so fingers & thumb wrap without penetration
  const gripRadius = (item.toolKind === 'bow' ? 0.03 : 0.028) * charScale;
  if (part === 'rightHand') {
    runtime.instance.setHeldHand('right');
    runtime.instance.proceduralRig?.setHandObjectRadius('right', gripRadius);
    runtime.instance.proceduralRig?.setHandObjectRadius('left', 0);
  } else if (part === 'leftHand') {
    runtime.instance.setHeldHand('left');
    runtime.instance.proceduralRig?.setHandObjectRadius('left', gripRadius);
    runtime.instance.proceduralRig?.setHandObjectRadius('right', 0);
  } else {
    runtime.instance.setHeldHand('none');
    runtime.instance.proceduralRig?.setHandObjectRadius('right', 0);
    runtime.instance.proceduralRig?.setHandObjectRadius('left', 0);
  }
}


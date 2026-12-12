import * as THREE from 'three';
import type { CharacterMeasurement, ResolvedBonesMap } from './garmentAutoFit';

type ClothRole =
  | 'torso'
  | 'dress'
  | 'tunic'
  | 'apron'
  | 'collar'
  | 'skirt'
  | 'pantsPelvis'
  | 'belt'
  | 'legUpper'
  | 'legLower'
  | 'sleeveUpper'
  | 'sleeveLower'
  | 'cape';

type ColliderId =
  | 'hips'
  | 'spine'
  | 'chest'
  | 'head'
  | 'lUpperArm'
  | 'lForearm'
  | 'rUpperArm'
  | 'rForearm'
  | 'lThigh'
  | 'lShin'
  | 'rThigh'
  | 'rShin';

interface BodyColliderSpec {
  id: ColliderId;
  bone: THREE.Object3D;
  /** Segment endpoints & orthonormal frame (U = right/lateral, V = forward, W = bone axis) in `bone` local space */
  aLocal: THREE.Vector3;
  bLocal: THREE.Vector3;
  uLocal: THREE.Vector3;
  vLocal: THREE.Vector3;
  wLocal: THREE.Vector3;
  segLenLocal: number;
  rxA: number;
  rzA: number;
  rxB: number;
  rzB: number;
  isLimb: boolean;
  /** Live per-frame transforms into current mesh local space */
  aMesh: THREE.Vector3;
  uMesh: THREE.Vector3;
  vMesh: THREE.Vector3;
  wMesh: THREE.Vector3;
  segLenMesh: number;
  scaleU: number;
  scaleV: number;
}

interface ClothVertexBinding {
  boneIndices: [number, number, number];
  boneWeights: [number, number, number];
  bindPositions: [THREE.Vector3, THREE.Vector3, THREE.Vector3];
  /** Rest inward direction in mesh local space for preserving lining shell thickness */
  restCenterX: number;
  restCenterZ: number;
}

interface ClothShellBinding {
  mesh: THREE.Mesh;
  role: ClothRole;
  outerCount: number;
  liningThickness: number;
  ringCount: number;
  ringStride: number;
  isCapeGrid: boolean;
  gridRows: number;
  gridCols: number;
  activeColliderIds: ColliderId[];
  skinMargin: number;
  biasCapeBack: boolean;
  /** Influencing bones used by this mesh */
  bones: THREE.Object3D[];
  boneMats: THREE.Matrix4[];
  verts: ClothVertexBinding[];
  /** Reusable scratch buffers for relaxation & lining */
  workPos: Float32Array;
  collidedFlags: Uint8Array;
}

interface RigidAccentBinding {
  obj: THREE.Object3D;
  parentNode: THREE.Object3D;
  bones: [THREE.Object3D, THREE.Object3D];
  weights: [number, number];
  bindLocalPos: [THREE.Vector3, THREE.Vector3];
  colliders: ColliderId[];
  clearance: number;
}

export interface GarmentCollisionSolver {
  update: (dt: number) => void;
  dispose: () => void;
}

// Pre-allocated zero-GC scratch helpers
const _invMeshWorld = new THREE.Matrix4();
const _relMat = new THREE.Matrix4();
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vU = new THREE.Vector3();
const _vV = new THREE.Vector3();
const _vW = new THREE.Vector3();
const _vDelta = new THREE.Vector3();
const _vWorld = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);
const _worldFwd = new THREE.Vector3(0, 0, 1);

function getWorldPosSafe(obj: THREE.Object3D | undefined, out: THREE.Vector3): THREE.Vector3 {
  if (!obj) return out.set(0, 0, 0);
  return obj.getWorldPosition(out);
}

function buildColliderOnBone(
  id: ColliderId,
  bone: THREE.Object3D,
  worldA: THREE.Vector3,
  worldB: THREE.Vector3,
  rxAWorld: number,
  rzAWorld: number,
  rxBWorld: number,
  rzBWorld: number,
  isLimb: boolean
): BodyColliderSpec {
  const worldScaleVec = _vC;
  bone.getWorldScale(worldScaleVec);
  const bScale = Math.max(
    1e-4,
    (Math.abs(worldScaleVec.x) + Math.abs(worldScaleVec.y) + Math.abs(worldScaleVec.z)) / 3
  );

  const aLocal = bone.worldToLocal(worldA.clone());
  const bLocal = bone.worldToLocal(worldB.clone());
  const wLocal = bLocal.clone().sub(aLocal);
  const segLenLocal = Math.max(1e-4, wLocal.length());
  if (wLocal.lengthSq() > 1e-8) {
    wLocal.normalize();
  } else {
    wLocal.set(0, 1, 0);
  }

  // Construct stable orthonormal (U, V, W) in bone local space where U ~ lateral X and V ~ forward Z
  const invBoneRot = new THREE.Matrix4().copy(bone.matrixWorld).invert();
  const localFwdHint = _worldFwd.clone().transformDirection(invBoneRot).normalize();
  const localRightHint = new THREE.Vector3(1, 0, 0).transformDirection(invBoneRot).normalize();

  let uLocal = new THREE.Vector3().crossVectors(localFwdHint, wLocal);
  if (uLocal.lengthSq() < 1e-4) {
    uLocal = new THREE.Vector3().crossVectors(_worldUp, wLocal);
  }
  if (uLocal.lengthSq() < 1e-4) {
    uLocal.copy(localRightHint);
  }
  uLocal.normalize();
  // Ensure +U matches local +X direction consistently
  if (uLocal.dot(localRightHint) < 0) uLocal.negate();
  const vLocal = new THREE.Vector3().crossVectors(wLocal, uLocal).normalize();
  if (vLocal.dot(localFwdHint) < 0) {
    vLocal.negate();
    uLocal.negate();
  }

  return {
    id,
    bone,
    aLocal,
    bLocal,
    uLocal,
    vLocal,
    wLocal,
    segLenLocal,
    rxA: rxAWorld / bScale,
    rzA: rzAWorld / bScale,
    rxB: rxBWorld / bScale,
    rzB: rzBWorld / bScale,
    isLimb,
    aMesh: new THREE.Vector3(),
    uMesh: new THREE.Vector3(),
    vMesh: new THREE.Vector3(),
    wMesh: new THREE.Vector3(),
    segLenMesh: segLenLocal,
    scaleU: 1,
    scaleV: 1,
  };
}

function buildCharacterBodyColliders(measurement: CharacterMeasurement): Map<ColliderId, BodyColliderSpec> {
  const map = new Map<ColliderId, BodyColliderSpec>();
  const { bones, metrics, charScale, fallbackRoot } = measurement;

  const scaleOf = (b: THREE.Object3D | undefined) => {
    if (!b) return charScale;
    b.getWorldScale(_vC);
    const avg = (Math.abs(_vC.x) + Math.abs(_vC.y) + Math.abs(_vC.z)) / 3;
    return avg > 1e-4 ? avg : charScale;
  };

  const hipsBone = bones.hips ?? fallbackRoot;
  const spineBone = bones.spine ?? hipsBone;
  const chestBone = bones.chest ?? spineBone;
  const headBone = bones.head ?? chestBone;

  const chestS = scaleOf(chestBone);
  const hipsS = scaleOf(hipsBone);
  const armS = scaleOf(bones.leftUpperArm ?? chestBone);
  const legS = scaleOf(bones.leftUpperLeg ?? hipsBone);

  const chestAnchorW = chestBone.localToWorld(measurement.chestCenterLocal.clone());
  const hipsAnchorW = hipsBone.localToWorld(measurement.hipsCenterLocal.clone());

  // 1. Pelvis / Hips elliptical capsule (bounded to true pelvic girdle so it never pushes leg tubes downward)
  const pelvisHWorld = metrics.pelvisHeight * hipsS;
  map.set(
    'hips',
    buildColliderOnBone(
      'hips',
      hipsBone,
      hipsAnchorW.clone().add(new THREE.Vector3(0, -pelvisHWorld * 0.34, 0)),
      hipsAnchorW.clone().add(new THREE.Vector3(0, pelvisHWorld * 0.52, 0)),
      metrics.hipRx * hipsS * 0.97,
      metrics.hipRz * hipsS * 0.99,
      metrics.waistRx * chestS * 0.99,
      metrics.waistRz * chestS * 1.0,
      false
    )
  );

  // 2. Abdomen / Spine bridge capsule
  const torsoHWorld = metrics.torsoHeight * chestS;
  map.set(
    'spine',
    buildColliderOnBone(
      'spine',
      spineBone,
      hipsAnchorW.clone().add(new THREE.Vector3(0, pelvisHWorld * 0.28, 0)),
      chestAnchorW.clone().add(new THREE.Vector3(0, torsoHWorld * 0.08, 0)),
      metrics.waistRx * chestS * 0.98,
      metrics.waistRz * chestS * 0.99,
      metrics.chestRx * chestS * 0.97,
      metrics.chestRz * chestS * 0.98,
      false
    )
  );

  // 3. Upper Ribcage / Shoulder-line elliptical capsule (tapers cleanly below neck so shoulders slope inward!)
  map.set(
    'chest',
    buildColliderOnBone(
      'chest',
      chestBone,
      chestAnchorW.clone().add(new THREE.Vector3(0, -torsoHWorld * 0.14, 0)),
      chestAnchorW.clone().add(new THREE.Vector3(0, torsoHWorld * 0.46, 0)),
      metrics.chestRx * chestS * 0.99,
      metrics.chestRz * chestS * 1.0,
      Math.max(metrics.chestRx * 0.88, metrics.shoulderX * 0.92) * chestS,
      metrics.chestRz * chestS * 0.82,
      false
    )
  );

  // 4. Neck / Lower Skull capsule
  const headBaseW = getWorldPosSafe(headBone, new THREE.Vector3());
  const neckW = getWorldPosSafe(bones.neck, chestAnchorW.clone().add(new THREE.Vector3(0, torsoHWorld * 0.74, 0)));
  map.set(
    'head',
    buildColliderOnBone(
      'head',
      headBone,
      neckW.clone().add(new THREE.Vector3(0, -torsoHWorld * 0.02, 0)),
      headBaseW.clone().add(new THREE.Vector3(0, metrics.headHeight * scaleOf(headBone) * 0.25, 0)),
      metrics.neckRadius * chestS * 1.04,
      metrics.neckRadius * chestS * 1.04,
      metrics.headRx * scaleOf(headBone) * 0.96,
      metrics.headRz * scaleOf(headBone) * 0.96,
      false
    )
  );

  // 5. Left & Right Thigh + Shin capsules
  const thighR = metrics.legRadius * legS;
  const kneeR = thighR * 1.02;
  const ankleR = thighR * 0.78;

  const addLimbPair = (
    id: ColliderId,
    parentBone: THREE.Object3D | undefined,
    childBone: THREE.Object3D | undefined,
    fallbackDir: THREE.Vector3,
    lenW: number,
    rStart: number,
    rEnd: number,
    extendStartFrac = 0
  ) => {
    if (!parentBone) return;
    const pW = getWorldPosSafe(parentBone, new THREE.Vector3());
    const cW = childBone
      ? getWorldPosSafe(childBone, new THREE.Vector3())
      : pW.clone().addScaledVector(fallbackDir, lenW);
    if (cW.distanceToSquared(pW) < 1e-6) {
      cW.copy(pW).addScaledVector(fallbackDir, Math.max(0.12, lenW));
    }
    const dir = cW.clone().sub(pW).normalize();
    const startW = extendStartFrac > 0 ? pW.clone().addScaledVector(dir, -lenW * extendStartFrac) : pW;
    map.set(id, buildColliderOnBone(id, parentBone, startW, cW, rStart, rStart, rEnd, rEnd, true));
  };

  addLimbPair('lThigh', bones.leftUpperLeg, bones.leftLowerLeg, new THREE.Vector3(0, -1, 0), metrics.thighLen * legS, thighR * 1.16, kneeR, 0.08);
  addLimbPair('lShin', bones.leftLowerLeg, bones.leftFoot, new THREE.Vector3(0, -1, 0), metrics.shinLen * legS, kneeR, ankleR, 0.05);
  addLimbPair('rThigh', bones.rightUpperLeg, bones.rightLowerLeg, new THREE.Vector3(0, -1, 0), metrics.thighLen * legS, thighR * 1.16, kneeR, 0.08);
  addLimbPair('rShin', bones.rightLowerLeg, bones.rightFoot, new THREE.Vector3(0, -1, 0), metrics.shinLen * legS, kneeR, ankleR, 0.05);

  // 6. Left & Right UpperArm + Forearm capsules
  const armR = metrics.armRadius * armS;
  const elbowR = armR * 0.88;
  const wristR = armR * 0.72;
  addLimbPair('lUpperArm', bones.leftUpperArm, bones.leftLowerArm, new THREE.Vector3(0.7, -0.7, 0), metrics.upperArmLen * armS, armR * 1.04, elbowR, 0.05);
  addLimbPair('lForearm', bones.leftLowerArm, bones.leftHand, new THREE.Vector3(0.7, -0.7, 0), metrics.lowerArmLen * armS, elbowR, wristR, 0.04);
  addLimbPair('rUpperArm', bones.rightUpperArm, bones.rightLowerArm, new THREE.Vector3(-0.7, -0.7, 0), metrics.upperArmLen * armS, armR * 1.04, elbowR, 0.05);
  addLimbPair('rForearm', bones.rightLowerArm, bones.rightHand, new THREE.Vector3(-0.7, -0.7, 0), metrics.lowerArmLen * armS, elbowR, wristR, 0.04);

  return map;
}

function pushPointOutsideCollider(
  vx: number,
  vy: number,
  vz: number,
  c: BodyColliderSpec,
  margin: number,
  biasBackZ: boolean
): [number, number, number, boolean] {
  // Vector from A -> V in mesh local space
  const apx = vx - c.aMesh.x;
  const apy = vy - c.aMesh.y;
  const apz = vz - c.aMesh.z;

  const wDot = apx * c.wMesh.x + apy * c.wMesh.y + apz * c.wMesh.z;
  const clampedW = THREE.MathUtils.clamp(wDot, 0, c.segLenMesh);
  const t = clampedW / Math.max(1e-5, c.segLenMesh);

  // Closest point on capsule centerline + radial vector
  const cx = c.aMesh.x + c.wMesh.x * clampedW;
  const cy = c.aMesh.y + c.wMesh.y * clampedW;
  const cz = c.aMesh.z + c.wMesh.z * clampedW;

  const dx = vx - cx;
  const dy = vy - cy;
  const dz = vz - cz;

  if (c.isLimb) {
    const rWorld = THREE.MathUtils.lerp(c.rxA, c.rxB, t) * 0.5 * (c.scaleU + c.scaleV) + margin;
    const distSq = dx * dx + dy * dy + dz * dz;
    if (distSq >= rWorld * rWorld) return [vx, vy, vz, false];
    const dist = Math.sqrt(distSq);
    if (dist > 1e-5) {
      const push = rWorld / dist;
      return [cx + dx * push, cy + dy * push, cz + dz * push, true];
    }
    return [cx + c.vMesh.x * rWorld, cy + c.vMesh.y * rWorld, cz + c.vMesh.z * rWorld, true];
  }

  // Elliptical torso / hips capsule
  const du = dx * c.uMesh.x + dy * c.uMesh.y + dz * c.uMesh.z;
  const dv = dx * c.vMesh.x + dy * c.vMesh.y + dz * c.vMesh.z;
  const dw = dx * c.wMesh.x + dy * c.wMesh.y + dz * c.wMesh.z;

  const rx = THREE.MathUtils.lerp(c.rxA, c.rxB, t) * c.scaleU + margin;
  const rz = THREE.MathUtils.lerp(c.rzA, c.rzB, t) * c.scaleV + margin;
  const rCap = (rx + rz) * 0.5;

  const qx = du / Math.max(1e-4, rx);
  const qz = dv / Math.max(1e-4, rz);
  const qw = dw / Math.max(1e-4, rCap);
  const ellipDistSq = qx * qx + qz * qz + qw * qw;
  if (ellipDistSq >= 1.0) return [vx, vy, vz, false];

  const ellipDist = Math.sqrt(ellipDistSq);
  let nu = qx;
  let nv = qz;
  let nw = qw;
  if (ellipDist < 1e-4) {
    nu = 0;
    nv = biasBackZ ? -1 : 1;
    nw = 0;
  } else {
    nu /= ellipDist;
    nv /= ellipDist;
    nw /= ellipDist;
  }
  // Keep cape pushed cleanly onto posterior (-V) surface rather than popping frontward through chest
  if (biasBackZ && nv > -0.22 && (c.id === 'chest' || c.id === 'spine' || c.id === 'hips')) {
    nv = -Math.max(0.35, Math.abs(nv));
    const renorm = Math.hypot(nu, nv, nw) || 1;
    nu /= renorm;
    nv /= renorm;
    nw /= renorm;
  }

  const outDu = nu * rx;
  const outDv = nv * rz;
  const outDw = nw * rCap;

  const outX = cx + c.uMesh.x * outDu + c.vMesh.x * outDv + c.wMesh.x * outDw;
  const outY = cy + c.uMesh.y * outDu + c.vMesh.y * outDv + c.wMesh.y * outDw;
  const outZ = cz + c.uMesh.z * outDu + c.vMesh.z * outDv + c.wMesh.z * outDw;
  return [outX, outY, outZ, true];
}

function getActiveCollidersForRole(role: ClothRole, sideHint: 'left' | 'right' | 'center'): ColliderId[] {
  switch (role) {
    case 'torso':
      return ['hips', 'spine', 'chest', 'head'];
    case 'dress':
    case 'tunic':
    case 'apron':
      return ['hips', 'spine', 'chest', 'lThigh', 'rThigh', 'lShin', 'rShin'];
    case 'collar':
      return ['chest', 'head'];
    case 'skirt':
      return ['hips', 'spine', 'lThigh', 'rThigh', 'lShin', 'rShin'];
    case 'pantsPelvis':
      return ['hips', 'spine', 'lThigh', 'rThigh'];
    case 'belt':
      return ['hips', 'spine', 'lThigh', 'rThigh'];
    case 'legUpper':
      return sideHint === 'left' ? ['lThigh', 'lShin'] : ['rThigh', 'rShin'];
    case 'legLower':
      return sideHint === 'left' ? ['lThigh', 'lShin'] : ['rThigh', 'rShin'];
    case 'sleeveUpper':
      return sideHint === 'left' ? ['chest', 'lUpperArm', 'lForearm'] : ['chest', 'rUpperArm', 'rForearm'];
    case 'sleeveLower':
      return sideHint === 'left' ? ['lUpperArm', 'lForearm'] : ['rUpperArm', 'rForearm'];
    case 'cape':
      return ['hips', 'spine', 'chest', 'head', 'lThigh', 'rThigh', 'lShin', 'rShin', 'lUpperArm', 'rUpperArm'];
  }
}

function resolveWeightsForRole(
  role: ClothRole,
  sideHint: 'left' | 'right' | 'center',
  vWorld: THREE.Vector3,
  anchors: {
    hips: THREE.Object3D;
    spine: THREE.Object3D;
    chest: THREE.Object3D;
    head: THREE.Object3D;
    lThigh?: THREE.Object3D;
    rThigh?: THREE.Object3D;
    lShin?: THREE.Object3D;
    rShin?: THREE.Object3D;
    lFoot?: THREE.Object3D;
    rFoot?: THREE.Object3D;
    lUpperArm?: THREE.Object3D;
    lLowerArm?: THREE.Object3D;
    rUpperArm?: THREE.Object3D;
    rLowerArm?: THREE.Object3D;
    chestY: number;
    waistY: number;
    hipY: number;
    kneeY: number;
    charCenterX: number;
    upperArmStartW?: THREE.Vector3;
    upperArmEndW?: THREE.Vector3;
    lowerArmEndW?: THREE.Vector3;
    thighStartW?: THREE.Vector3;
    thighEndW?: THREE.Vector3;
  }
): { bones: THREE.Object3D[]; weights: number[] } {
  const { hips, spine, chest, head } = anchors;

  if (role === 'collar') {
    const tHead = THREE.MathUtils.clamp((vWorld.y - (anchors.chestY + 0.14)) / 0.16, 0, 0.22);
    return { bones: [chest, head, spine], weights: [1 - tHead, tHead, 0] };
  }

  if (role === 'belt') {
    const tSpine = THREE.MathUtils.clamp((vWorld.y - anchors.hipY) / Math.max(0.08, anchors.waistY - anchors.hipY), 0, 1) * 0.42;
    return { bones: [hips, spine, chest], weights: [1 - tSpine, tSpine, 0] };
  }

  if (role === 'pantsPelvis') {
    const dx = vWorld.x - anchors.charCenterX;
    const lowFrac = THREE.MathUtils.clamp((anchors.hipY - vWorld.y) / 0.14, 0, 1);
    if (dx > 0.028 && anchors.lThigh && lowFrac > 0.02) {
      const lw = 0.42 * lowFrac * THREE.MathUtils.clamp((dx - 0.028) / 0.08, 0, 1);
      return { bones: [hips, anchors.lThigh, spine], weights: [1 - lw, lw, 0] };
    }
    if (dx < -0.028 && anchors.rThigh && lowFrac > 0.02) {
      const rw = 0.42 * lowFrac * THREE.MathUtils.clamp((-dx - 0.028) / 0.08, 0, 1);
      return { bones: [hips, anchors.rThigh, spine], weights: [1 - rw, rw, 0] };
    }
    const upFrac = THREE.MathUtils.clamp((vWorld.y - anchors.hipY) / 0.14, 0, 1) * 0.25;
    return { bones: [hips, spine, chest], weights: [1 - upFrac, upFrac, 0] };
  }

  if (role === 'skirt') {
    const belowHip = THREE.MathUtils.clamp((anchors.hipY - vWorld.y) / 0.42, 0, 1);
    const dx = vWorld.x - anchors.charCenterX;
    // Slight outer-hip thigh responsiveness on side hem; capsule solver handles forward knee lift
    if (belowHip > 0.05 && dx > 0.05 && anchors.lThigh) {
      const wThigh = 0.26 * belowHip * THREE.MathUtils.clamp((dx - 0.05) / 0.12, 0, 1);
      return { bones: [hips, anchors.lThigh, spine], weights: [1 - wThigh, wThigh, 0] };
    }
    if (belowHip > 0.05 && dx < -0.05 && anchors.rThigh) {
      const wThigh = 0.26 * belowHip * THREE.MathUtils.clamp((-dx - 0.05) / 0.12, 0, 1);
      return { bones: [hips, anchors.rThigh, spine], weights: [1 - wThigh, wThigh, 0] };
    }
    return { bones: [hips, spine, chest], weights: [0.92, 0.08, 0] };
  }

  if (role === 'cape') {
    const spanY = Math.max(0.25, anchors.chestY - anchors.hipY);
    const tDown = THREE.MathUtils.clamp((anchors.chestY + 0.16 - vWorld.y) / (spanY * 1.45), 0, 1);
    const wHips = 0.68 * Math.pow(tDown, 1.15);
    const wSpine = 0.28 * Math.sin(tDown * Math.PI);
    const wChest = Math.max(0.05, 1 - wHips - wSpine);
    const sum = wChest + wSpine + wHips;
    return { bones: [chest, spine, hips], weights: [wChest / sum, wSpine / sum, wHips / sum] };
  }

  if (role === 'torso' || role === 'dress' || role === 'tunic' || role === 'apron') {
    if (vWorld.y >= anchors.chestY) {
      return { bones: [chest, spine, hips], weights: [1, 0, 0] };
    }
    if (vWorld.y >= anchors.waistY) {
      const t = THREE.MathUtils.smoothstep((anchors.chestY - vWorld.y) / Math.max(0.06, anchors.chestY - anchors.waistY), 0, 1);
      const wSpine = 0.55 * t;
      const wChest = 1 - wSpine;
      return { bones: [chest, spine, hips], weights: [wChest, wSpine, 0] };
    }
    if (vWorld.y >= anchors.hipY) {
      const t = THREE.MathUtils.smoothstep((anchors.waistY - vWorld.y) / Math.max(0.06, anchors.waistY - anchors.hipY), 0, 1);
      const wChest = THREE.MathUtils.lerp(0.45, 0.08, t);
      const wSpine = THREE.MathUtils.lerp(0.42, 0.26, t);
      const wHips = 1 - wChest - wSpine;
      return { bones: [chest, spine, hips], weights: [wChest, wSpine, wHips] };
    }
    // Skirt/hem tail below hips (dress / long tunic / blacksmith apron)
    const dx = vWorld.x - anchors.charCenterX;
    const belowHip = THREE.MathUtils.clamp((anchors.hipY - vWorld.y) / 0.42, 0, 1);
    if ((role === 'dress' || role === 'tunic' || role === 'apron') && belowHip > 0.04) {
      if (dx > 0.045 && anchors.lThigh) {
        const wThigh = 0.24 * belowHip * THREE.MathUtils.clamp((dx - 0.045) / 0.12, 0, 1);
        return { bones: [hips, anchors.lThigh, spine], weights: [0.9 - wThigh, wThigh, 0.1] };
      }
      if (dx < -0.045 && anchors.rThigh) {
        const wThigh = 0.24 * belowHip * THREE.MathUtils.clamp((-dx - 0.045) / 0.12, 0, 1);
        return { bones: [hips, anchors.rThigh, spine], weights: [0.9 - wThigh, wThigh, 0.1] };
      }
    }
    return { bones: [hips, spine, chest], weights: [0.88, 0.12, 0] };
  }

  if (role === 'legUpper') {
    const thighBone = (sideHint === 'left' ? anchors.lThigh : anchors.rThigh) ?? hips;
    const shinBone = (sideHint === 'left' ? anchors.lShin : anchors.rShin) ?? thighBone;
    if (anchors.thighStartW && anchors.thighEndW) {
      const seg = _vDelta.copy(anchors.thighEndW).sub(anchors.thighStartW);
      const lenSq = seg.lengthSq();
      const t = lenSq > 1e-6 ? THREE.MathUtils.clamp(_vA.copy(vWorld).sub(anchors.thighStartW).dot(seg) / lenSq, 0, 1) : 0.5;
      if (t < 0.22) {
        const wHips = 0.42 * (1 - t / 0.22);
        return { bones: [thighBone, hips, shinBone], weights: [1 - wHips, wHips, 0] };
      }
      if (t > 0.78) {
        const wKnee = 0.35 * ((t - 0.78) / 0.22);
        return { bones: [thighBone, shinBone, hips], weights: [1 - wKnee, wKnee, 0] };
      }
    }
    return { bones: [thighBone, hips, shinBone], weights: [1, 0, 0] };
  }

  if (role === 'legLower') {
    const thighBone = (sideHint === 'left' ? anchors.lThigh : anchors.rThigh) ?? hips;
    const shinBone = (sideHint === 'left' ? anchors.lShin : anchors.rShin) ?? thighBone;
    const footBone = (sideHint === 'left' ? anchors.lFoot : anchors.rFoot) ?? shinBone;
    const nearKnee = anchors.kneeY - vWorld.y < 0.07;
    if (nearKnee) {
      const wThigh = 0.34 * THREE.MathUtils.clamp(1 - Math.max(0, anchors.kneeY - vWorld.y) / 0.07, 0, 1);
      return { bones: [shinBone, thighBone, footBone], weights: [1 - wThigh, wThigh, 0] };
    }
    return { bones: [shinBone, thighBone, footBone], weights: [1, 0, 0] };
  }

  if (role === 'sleeveUpper') {
    const upBone = (sideHint === 'left' ? anchors.lUpperArm : anchors.rUpperArm) ?? chest;
    const loBone = (sideHint === 'left' ? anchors.lLowerArm : anchors.rLowerArm) ?? upBone;
    if (anchors.upperArmStartW && anchors.upperArmEndW) {
      const seg = _vDelta.copy(anchors.upperArmEndW).sub(anchors.upperArmStartW);
      const lenSq = seg.lengthSq();
      const t = lenSq > 1e-6 ? THREE.MathUtils.clamp(_vA.copy(vWorld).sub(anchors.upperArmStartW).dot(seg) / lenSq, 0, 1) : 0.5;
      if (t < 0.24) {
        const wChest = 0.36 * (1 - t / 0.24);
        return { bones: [upBone, chest, loBone], weights: [1 - wChest, wChest, 0] };
      }
      if (t > 0.76) {
        const wElbow = 0.32 * ((t - 0.76) / 0.24);
        return { bones: [upBone, loBone, chest], weights: [1 - wElbow, wElbow, 0] };
      }
    }
    return { bones: [upBone, chest, loBone], weights: [1, 0, 0] };
  }

  if (role === 'sleeveLower') {
    const upBone = (sideHint === 'left' ? anchors.lUpperArm : anchors.rUpperArm) ?? chest;
    const loBone = (sideHint === 'left' ? anchors.lLowerArm : anchors.rLowerArm) ?? upBone;
    if (anchors.upperArmEndW && anchors.lowerArmEndW) {
      const seg = _vDelta.copy(anchors.lowerArmEndW).sub(anchors.upperArmEndW);
      const lenSq = seg.lengthSq();
      const t = lenSq > 1e-6 ? THREE.MathUtils.clamp(_vA.copy(vWorld).sub(anchors.upperArmEndW).dot(seg) / lenSq, 0, 1) : 0.5;
      if (t < 0.26) {
        const wUpper = 0.34 * (1 - t / 0.26);
        return { bones: [loBone, upBone, chest], weights: [1 - wUpper, wUpper, 0] };
      }
    }
    return { bones: [loBone, upBone, chest], weights: [1, 0, 0] };
  }

  return { bones: [chest, spine, hips], weights: [1, 0, 0] };
}

/**
 * Creates a real-time multi-bone skinning + anatomical capsule cloth collision solver
 * that runs seamlessly each frame to keep outfits flowing smoothly around moving limbs & torso
 * with zero skin tear-through.
 */
export function createGarmentCollisionSolver(
  targetRoot: THREE.Object3D,
  measurement: CharacterMeasurement,
  mountedNodes: THREE.Object3D[]
): GarmentCollisionSolver {
  targetRoot.updateMatrixWorld(true);

  const colliders = buildCharacterBodyColliders(measurement);
  const { bones, fallbackRoot, metrics, charScale } = measurement;
  const hipsBone = bones.hips ?? fallbackRoot;
  const spineBone = bones.spine ?? hipsBone;
  const chestBone = bones.chest ?? spineBone;
  const headBone = bones.head ?? chestBone;

  const hipsW = getWorldPosSafe(hipsBone, new THREE.Vector3());
  const chestW = getWorldPosSafe(chestBone, new THREE.Vector3());
  const waistY = THREE.MathUtils.lerp(hipsW.y, chestW.y, 0.55);
  const lKneePosW = getWorldPosSafe(bones.leftLowerLeg, hipsW.clone().add(new THREE.Vector3(0, -metrics.thighLen * charScale, 0)));

  const lShoulderW = bones.leftUpperArm ? getWorldPosSafe(bones.leftUpperArm, new THREE.Vector3()) : undefined;
  const lElbowW = bones.leftLowerArm ? getWorldPosSafe(bones.leftLowerArm, new THREE.Vector3()) : undefined;
  const lWristW = bones.leftHand ? getWorldPosSafe(bones.leftHand, new THREE.Vector3()) : undefined;
  const rShoulderW = bones.rightUpperArm ? getWorldPosSafe(bones.rightUpperArm, new THREE.Vector3()) : undefined;
  const rElbowW = bones.rightLowerArm ? getWorldPosSafe(bones.rightLowerArm, new THREE.Vector3()) : undefined;
  const rWristW = bones.rightHand ? getWorldPosSafe(bones.rightHand, new THREE.Vector3()) : undefined;
  const lHipW = bones.leftUpperLeg ? getWorldPosSafe(bones.leftUpperLeg, new THREE.Vector3()) : undefined;
  const rHipW = bones.rightUpperLeg ? getWorldPosSafe(bones.rightUpperLeg, new THREE.Vector3()) : undefined;
  const rKneePosW = bones.rightLowerLeg ? getWorldPosSafe(bones.rightLowerLeg, new THREE.Vector3()) : undefined;

  const shellBindings: ClothShellBinding[] = [];
  const accentBindings: RigidAccentBinding[] = [];

  for (const wrapper of mountedNodes) {
    const slot = wrapper.userData?.garmentSlot as string | undefined;
    const isRigidSlot = slot === 'head' || slot === 'mask' || slot === 'footwear' || slot === 'socks' || slot === 'gloves';
    const wrapperName = wrapper.name || '';
    const sideHint: 'left' | 'right' | 'center' =
      wrapperName.includes('left') ? 'left' : wrapperName.includes('right') ? 'right' : 'center';

    const anchors = {
      hips: hipsBone,
      spine: spineBone,
      chest: chestBone,
      head: headBone,
      lThigh: bones.leftUpperLeg,
      rThigh: bones.rightUpperLeg,
      lShin: bones.leftLowerLeg,
      rShin: bones.rightLowerLeg,
      lFoot: bones.leftFoot,
      rFoot: bones.rightFoot,
      lUpperArm: bones.leftUpperArm,
      lLowerArm: bones.leftLowerArm,
      rUpperArm: bones.rightUpperArm,
      rLowerArm: bones.rightLowerArm,
      chestY: chestW.y,
      waistY,
      hipY: hipsW.y,
      kneeY: lKneePosW.y,
      charCenterX: hipsW.x,
      upperArmStartW: sideHint === 'left' ? lShoulderW : rShoulderW,
      upperArmEndW: sideHint === 'left' ? lElbowW : rElbowW,
      lowerArmEndW: sideHint === 'left' ? lWristW : rWristW,
      thighStartW: sideHint === 'left' ? lHipW : rHipW,
      thighEndW: sideHint === 'left' ? lKneePosW : rKneePosW,
    };

    wrapper.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry) return;

      if (mesh.userData?.isClothShell) {
        const role = (mesh.userData.clothRole as ClothRole | undefined) ?? 'torso';
        const geo = mesh.geometry;
        const posAttr = geo.attributes.position as THREE.BufferAttribute | undefined;
        if (!posAttr || posAttr.count === 0) return;

        // Avoid frustum disappearing on dynamic flared capes/skirts
        mesh.frustumCulled = false;

        const outerCount = (geo.userData?.outerVertCount as number | undefined) ?? posAttr.count;
        const liningThickness = (geo.userData?.liningThickness as number | undefined) ?? 0;
        const ringCount = (geo.userData?.ringCount as number | undefined) ?? 0;
        const ringStride = (geo.userData?.ringStride as number | undefined) ?? 0;
        const isCapeGrid = Boolean(geo.userData?.isCapeGrid);
        const gridRows = (geo.userData?.gridRows as number | undefined) ?? 0;
        const gridCols = (geo.userData?.gridCols as number | undefined) ?? 0;

        const boneMapIndex = new Map<THREE.Object3D, number>();
        const usedBones: THREE.Object3D[] = [];
        const regBone = (b: THREE.Object3D): number => {
          const existing = boneMapIndex.get(b);
          if (existing !== undefined) return existing;
          const idx = usedBones.length;
          boneMapIndex.set(b, idx);
          usedBones.push(b);
          return idx;
        };

        const verts: ClothVertexBinding[] = [];
        const meshCenterYAvg = (() => {
          let sum = 0;
          for (let i = 0; i < outerCount; i++) sum += posAttr.getY(i);
          return outerCount > 0 ? sum / outerCount : 0;
        })();
        void meshCenterYAvg;

        for (let i = 0; i < outerCount; i++) {
          _vA.fromBufferAttribute(posAttr, i);
          _vWorld.copy(_vA).applyMatrix4(mesh.matrixWorld);
          const { bones: bTriple, weights: wTriple } = resolveWeightsForRole(role, sideHint, _vWorld, anchors);
          const b0 = bTriple[0] ?? chestBone;
          const b1 = bTriple[1] ?? b0;
          const b2 = bTriple[2] ?? b0;

          const i0 = regBone(b0);
          const i1 = regBone(b1);
          const i2 = regBone(b2);

          verts.push({
            boneIndices: [i0, i1, i2],
            boneWeights: [wTriple[0] ?? 1, wTriple[1] ?? 0, wTriple[2] ?? 0],
            bindPositions: [
              b0.worldToLocal(_vWorld.clone()),
              b1.worldToLocal(_vWorld.clone()),
              b2.worldToLocal(_vWorld.clone()),
            ],
            restCenterX: 0,
            restCenterZ: 0,
          });
        }

        const activeColliderIds = getActiveCollidersForRole(role, sideHint).filter((id) => colliders.has(id));
        const skinMargin =
          (role === 'cape'
            ? 0.016
            : role === 'apron'
            ? 0.018
            : role === 'dress' || role === 'skirt' || role === 'tunic' || role === 'legUpper' || role === 'legLower'
            ? 0.015
            : role === 'belt'
            ? 0.014
            : 0.011) * charScale;

        shellBindings.push({
          mesh,
          role,
          outerCount,
          liningThickness,
          ringCount,
          ringStride,
          isCapeGrid,
          gridRows,
          gridCols,
          activeColliderIds,
          skinMargin,
          biasCapeBack: role === 'cape',
          bones: usedBones,
          boneMats: usedBones.map(() => new THREE.Matrix4()),
          verts,
          workPos: new Float32Array(outerCount * 3),
          collidedFlags: new Uint8Array(outerCount),
        });
      } else if (
        !isRigidSlot &&
        !wrapperName.includes('backpack') &&
        mesh.parent
      ) {
        // Rigid torso accents (buttons, pockets, belt buckle, clasps, pauldrons, breastplate)
        // Track their center bone-blend so they ride cleanly with waist/chest/hips motion!
        const parentNode = mesh.parent;
        _vWorld.setFromMatrixPosition(mesh.matrixWorld);
        const roleGuess: ClothRole =
          wrapperName.includes('belt') || wrapperName.includes('Pelvis')
            ? 'belt'
            : wrapperName.includes('Cape') || wrapperName.includes('drapedCape')
            ? 'cape'
            : 'torso';
        const { bones: bTriple, weights: wTriple } = resolveWeightsForRole(roleGuess, sideHint, _vWorld, anchors);
        const b0 = bTriple[0] ?? chestBone;
        const b1 = bTriple[1] ?? b0;
        const sum = (wTriple[0] ?? 1) + (wTriple[1] ?? 0);
        const w0 = sum > 1e-5 ? (wTriple[0] ?? 1) / sum : 1;
        const w1 = 1 - w0;
        if (w1 > 0.02 && b0 !== b1) {
          accentBindings.push({
            obj: mesh,
            parentNode,
            bones: [b0, b1],
            weights: [w0, w1],
            bindLocalPos: [
              b0.worldToLocal(_vWorld.clone()),
              b1.worldToLocal(_vWorld.clone()),
            ],
            colliders: roleGuess === 'belt' ? ['hips', 'spine'] : ['chest', 'spine', 'hips'],
            clearance: 0.01 * charScale,
          });
        }
      }
    });
  }

  // Track bone rotation/position fingerprint so pure idle paused frames cost zero CPU
  const trackedBones: THREE.Object3D[] = Array.from(
    new Set([
      hipsBone,
      spineBone,
      chestBone,
      headBone,
      bones.leftUpperArm,
      bones.leftLowerArm,
      bones.rightUpperArm,
      bones.rightLowerArm,
      bones.leftUpperLeg,
      bones.leftLowerLeg,
      bones.rightUpperLeg,
      bones.rightLowerLeg,
    ].filter((b): b is THREE.Object3D => Boolean(b)))
  );
  const lastBoneSigs = new Float32Array(trackedBones.length * 4);
  let hasRunOnce = false;

  const update = (_dt: number) => {
    if (shellBindings.length === 0 && accentBindings.length === 0) return;

    targetRoot.updateMatrixWorld(true);

    // Quick change detection across tracked local bone quaternions + positions
    let changed = !hasRunOnce;
    for (let i = 0; i < trackedBones.length; i++) {
      const q = trackedBones[i].quaternion;
      const p = trackedBones[i].position;
      const base = i * 4;
      const s0 = q.x + p.x;
      const s1 = q.y + p.y;
      const s2 = q.z + p.z;
      const s3 = q.w;
      if (
        Math.abs(lastBoneSigs[base] - s0) > 1e-4 ||
        Math.abs(lastBoneSigs[base + 1] - s1) > 1e-4 ||
        Math.abs(lastBoneSigs[base + 2] - s2) > 1e-4 ||
        Math.abs(lastBoneSigs[base + 3] - s3) > 1e-4
      ) {
        lastBoneSigs[base] = s0;
        lastBoneSigs[base + 1] = s1;
        lastBoneSigs[base + 2] = s2;
        lastBoneSigs[base + 3] = s3;
        changed = true;
      }
    }
    if (!changed) return;
    hasRunOnce = true;

    // 1. Deform & collide every cloth shell mesh
    for (let sIdx = 0; sIdx < shellBindings.length; sIdx++) {
      const sh = shellBindings[sIdx];
      const geo = sh.mesh.geometry;
      const posAttr = geo.attributes.position as THREE.BufferAttribute;

      _invMeshWorld.copy(sh.mesh.matrixWorld).invert();

      // Precompute bone-to-mesh local transform matrices
      for (let bi = 0; bi < sh.bones.length; bi++) {
        sh.boneMats[bi].multiplyMatrices(_invMeshWorld, sh.bones[bi].matrixWorld);
      }

      // Precompute collider frames in mesh local space
      for (let ci = 0; ci < sh.activeColliderIds.length; ci++) {
        const col = colliders.get(sh.activeColliderIds[ci]);
        if (!col) continue;
        _relMat.multiplyMatrices(_invMeshWorld, col.bone.matrixWorld);
        col.aMesh.copy(col.aLocal).applyMatrix4(_relMat);
        col.uMesh.copy(col.uLocal).transformDirection(_relMat);
        col.vMesh.copy(col.vLocal).transformDirection(_relMat);
        col.wMesh.copy(col.wLocal).transformDirection(_relMat);

        // Include exact uniform/per-bone scale ratio between collider bone & mesh
        col.bone.getWorldScale(_vA);
        sh.mesh.getWorldScale(_vB);
        const colS = (Math.abs(_vA.x) + Math.abs(_vA.y) + Math.abs(_vA.z)) / 3 || 1;
        const meshS = (Math.abs(_vB.x) + Math.abs(_vB.y) + Math.abs(_vB.z)) / 3 || 1;
        const relScale = colS / meshS;
        col.scaleU = relScale;
        col.scaleV = relScale;
        col.segLenMesh = col.segLenLocal * relScale;
      }

      const meshScaleAvg = (() => {
        sh.mesh.getWorldScale(_vB);
        return (Math.abs(_vB.x) + Math.abs(_vB.y) + Math.abs(_vB.z)) / 3 || 1;
      })();
      const localMargin = sh.skinMargin / meshScaleAvg;
      const wp = sh.workPos;
      const flags = sh.collidedFlags;
      flags.fill(0);

      // Step A: Multi-bone Linear Blend Skinning + Body Capsule Collision
      for (let vi = 0; vi < sh.outerCount; vi++) {
        const vb = sh.verts[vi];
        const m0 = sh.boneMats[vb.boneIndices[0]];
        const m1 = sh.boneMats[vb.boneIndices[1]];
        const m2 = sh.boneMats[vb.boneIndices[2]];
        const w0 = vb.boneWeights[0];
        const w1 = vb.boneWeights[1];
        const w2 = vb.boneWeights[2];

        _vA.copy(vb.bindPositions[0]).applyMatrix4(m0);
        let sx = _vA.x * w0;
        let sy = _vA.y * w0;
        let sz = _vA.z * w0;

        if (w1 > 1e-4) {
          _vB.copy(vb.bindPositions[1]).applyMatrix4(m1);
          sx += _vB.x * w1;
          sy += _vB.y * w1;
          sz += _vB.z * w1;
        }
        if (w2 > 1e-4) {
          _vC.copy(vb.bindPositions[2]).applyMatrix4(m2);
          sx += _vC.x * w2;
          sy += _vC.y * w2;
          sz += _vC.z * w2;
        }

        // Collide against every masked anatomical body capsule
        let hit = false;
        for (let ci = 0; ci < sh.activeColliderIds.length; ci++) {
          const col = colliders.get(sh.activeColliderIds[ci]);
          if (!col) continue;
          const [nx, ny, nz, pushed] = pushPointOutsideCollider(
            sx,
            sy,
            sz,
            col,
            localMargin,
            sh.biasCapeBack
          );
          if (pushed) {
            sx = nx;
            sy = ny;
            sz = nz;
            hit = true;
          }
        }

        const base3 = vi * 3;
        wp[base3] = sx;
        wp[base3 + 1] = sy;
        wp[base3 + 2] = sz;
        if (hit) flags[vi] = 1;
      }

      // Step B: Soft Cloth Neighbor Relaxation + Final Safety Push-Out (keeps pushed domes smooth)
      let anyHit = false;
      for (let i = 0; i < flags.length; i++) {
        if (flags[i]) {
          anyHit = true;
          break;
        }
      }

      // Write skinned + collided positions first so non-hit rows never keep stale positions
      for (let vi = 0; vi < sh.outerCount; vi++) {
        const base3 = vi * 3;
        posAttr.setXYZ(vi, wp[base3], wp[base3 + 1], wp[base3 + 2]);
      }

      if (anyHit && ((sh.ringCount > 1 && sh.ringStride > 2) || (sh.isCapeGrid && sh.gridRows > 2))) {
        const cols = sh.isCapeGrid ? sh.gridCols : sh.ringStride;
        const rows = sh.isCapeGrid ? sh.gridRows : sh.ringCount;
        const smoothBlend = sh.role === 'cape' || sh.role === 'dress' || sh.role === 'skirt' ? 0.36 : 0.24;

        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const idx = r * cols + c;
            if (idx >= sh.outerCount) continue;
            // Pin top neckline / collar / mantle row
            if (sh.isCapeGrid && r === 0) continue;

            const idxL = sh.isCapeGrid ? (c > 0 ? idx - 1 : idx) : r * cols + ((c - 1 + (cols - 1)) % (cols - 1));
            const idxR = sh.isCapeGrid ? (c < cols - 1 ? idx + 1 : idx) : r * cols + ((c + 1) % (cols - 1));
            const idxU = r + 1 < rows ? (r + 1) * cols + c : idx;
            const idxD = r - 1 >= 0 ? (r - 1) * cols + c : idx;

            if (!flags[idx] && !flags[idxL] && !flags[idxR] && !flags[idxU] && !flags[idxD]) {
              continue;
            }

            const b0 = idx * 3;
            const bL = idxL * 3;
            const bR = idxR * 3;
            const bU = idxU * 3;
            const bD = idxD * 3;

            const avgX = (wp[bL] + wp[bR] + wp[bU] + wp[bD]) * 0.25;
            const avgY = (wp[bL + 1] + wp[bR + 1] + wp[bU + 1] + wp[bD + 1]) * 0.25;
            const avgZ = (wp[bL + 2] + wp[bR + 2] + wp[bU + 2] + wp[bD + 2]) * 0.25;

            let rx = THREE.MathUtils.lerp(wp[b0], avgX, smoothBlend);
            let ry = THREE.MathUtils.lerp(wp[b0 + 1], avgY, smoothBlend);
            let rz = THREE.MathUtils.lerp(wp[b0 + 2], avgZ, smoothBlend);

            for (let ci = 0; ci < sh.activeColliderIds.length; ci++) {
              const col = colliders.get(sh.activeColliderIds[ci]);
              if (!col) continue;
              const [nx, ny, nz, pushed] = pushPointOutsideCollider(
                rx,
                ry,
                rz,
                col,
                localMargin,
                sh.biasCapeBack
              );
              if (pushed) {
                rx = nx;
                ry = ny;
                rz = nz;
              }
            }
            posAttr.setXYZ(idx, rx, ry, rz);
          }
        }
      }

      // Sync ring seam column (c === cols - 1 wraps to c === 0) on closed lofted cloth rings
      if (!sh.isCapeGrid && sh.ringCount > 1 && sh.ringStride > 2) {
        for (let r = 0; r < sh.ringCount; r++) {
          const firstIdx = r * sh.ringStride;
          const seamIdx = firstIdx + (sh.ringStride - 1);
          if (seamIdx < sh.outerCount) {
            posAttr.setXYZ(seamIdx, posAttr.getX(firstIdx), posAttr.getY(firstIdx), posAttr.getZ(firstIdx));
          }
        }
      }

      posAttr.needsUpdate = true;
      geo.computeVertexNormals();

      // Step C: Update Inner Lining Shell at exact inward normal thickness so lining NEVER Z-fights or pokes through outer cloth!
      if (sh.liningThickness > 0.001 && posAttr.count >= sh.outerCount * 2) {
        const normAttr = geo.attributes.normal as THREE.BufferAttribute | undefined;
        const innerOffset = Math.min(sh.liningThickness, localMargin * 0.65);
        for (let vi = 0; vi < sh.outerCount; vi++) {
          const ox = posAttr.getX(vi);
          const oy = posAttr.getY(vi);
          const oz = posAttr.getZ(vi);
          let nx = 0;
          let ny = 0;
          let nz = 1;
          if (normAttr) {
            nx = normAttr.getX(vi);
            ny = normAttr.getY(vi);
            nz = normAttr.getZ(vi);
          }
          const nLen = Math.hypot(nx, ny, nz) || 1;
          posAttr.setXYZ(
            sh.outerCount + vi,
            ox - (nx / nLen) * innerOffset,
            oy - (ny / nLen) * innerOffset,
            oz - (nz / nLen) * innerOffset
          );
        }
        geo.computeVertexNormals();
        if (geo.attributes.normal) {
          geo.attributes.normal.needsUpdate = true;
        }
      } else if (geo.attributes.normal) {
        geo.attributes.normal.needsUpdate = true;
      }
    }

    // 2. Keep small rigid accents (buttons, hip pockets, belt buckle) glued smoothly on the bending torso/belt
    for (let ai = 0; ai < accentBindings.length; ai++) {
      const ab = accentBindings[ai];
      _vA.copy(ab.bindLocalPos[0]).applyMatrix4(ab.bones[0].matrixWorld);
      _vB.copy(ab.bindLocalPos[1]).applyMatrix4(ab.bones[1].matrixWorld);
      _vWorld.set(
        _vA.x * ab.weights[0] + _vB.x * ab.weights[1],
        _vA.y * ab.weights[0] + _vB.y * ab.weights[1],
        _vA.z * ab.weights[0] + _vB.z * ab.weights[1]
      );
      _invMeshWorld.copy(ab.parentNode.matrixWorld).invert();
      _vDelta.copy(_vWorld).applyMatrix4(_invMeshWorld);
      ab.obj.position.copy(_vDelta);
    }
  };

  return {
    update,
    dispose: () => {
      shellBindings.length = 0;
      accentBindings.length = 0;
    },
  };
}

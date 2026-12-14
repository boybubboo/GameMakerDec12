import * as THREE from 'three';
import { NodeMaterial } from 'three/webgpu';
import {
  Fn,
  OnObjectUpdate,
  abs,
  add,
  attribute,
  batch,
  cross,
  dot,
  float,
  instancedMesh,
  int,
  inversesqrt,
  ivec2,
  length,
  mat3,
  mat4,
  materialReference,
  max,
  mix,
  morphReference,
  normalLocal,
  positionLocal,
  positionPrevious,
  reference,
  referenceBuffer,
  select,
  smoothstep,
  sqrt,
  subBuild,
  tangentLocal,
  texture,
  textureSize,
  vec3,
  vec4,
} from 'three/tsl';

const _dqsSkeletonsUpdated = new WeakMap<THREE.Skeleton, number>();
let _dqsInstalled = false;

/**
 * Creates a TSL accessor for bone matrices stored in a bone texture (matching Three.js r187).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function getBoneTextureMatrices(boneTexture: any) {
  return {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    element: (i: any) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const size = int((textureSize(boneTexture) as any).x).toConst();
      const j = int(i).mul(4).toConst();
      const y = j.div(size).toConst();
      const x = j.sub(y.mul(size)).toConst();

      return (mat4 as unknown as (...args: unknown[]) => unknown)(
        boneTexture.load(ivec2(x, y)),
        boneTexture.load(ivec2(x.add(1), y)),
        boneTexture.load(ivec2(x.add(2), y)),
        boneTexture.load(ivec2(x.add(3), y))
      );
    },
  };
}

/**
 * Selects uniform buffer or bone texture for skeleton matrices (matching Three.js r187).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function getBoneMatricesNode(builder: any, skeleton: THREE.Skeleton) {
  const uniformBufferSize = skeleton.bones.length * 16 * 4;
  if (uniformBufferSize <= builder.getUniformBufferLimit()) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (referenceBuffer as any)('skeleton.boneMatrices', 'mat4', skeleton.bones.length);
  }

  if (skeleton.boneTexture === null) skeleton.computeBoneTexture();
  const boneTexture = texture(skeleton.boneTexture!);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  OnObjectUpdate(({ object }: any) => {
    const skel = object.skeleton as THREE.Skeleton;
    if (skel.boneTexture === null) skel.computeBoneTexture();
    boneTexture.value = skel.boneTexture!;
  });

  return getBoneTextureMatrices(boneTexture);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function setupPreviousBoneData(skeleton: any) {
  if (skeleton.previousBoneMatrices === null) {
    skeleton.update();
    skeleton.previousBoneMatrices = new Float32Array(skeleton.boneMatrices);
  }
  if (skeleton.previousBoneTexture === null && skeleton.boneTexture !== null) {
    const { width, height } = skeleton.boneTexture.image;
    skeleton.previousBoneTexture = new THREE.DataTexture(
      skeleton.previousBoneMatrices,
      width,
      height,
      THREE.RGBAFormat,
      THREE.FloatType
    );
    skeleton.previousBoneTexture.needsUpdate = true;
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function getPreviousBoneMatricesNode(builder: any, skeleton: any) {
  setupPreviousBoneData(skeleton);
  const uniformBufferSize = skeleton.bones.length * 16 * 4;
  if (uniformBufferSize <= builder.getUniformBufferLimit()) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (referenceBuffer as any)('skeleton.previousBoneMatrices', 'mat4', skeleton.bones.length);
  }

  const previousBoneTexture = texture(skeleton.previousBoneTexture);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  OnObjectUpdate(({ object }: any) => {
    previousBoneTexture.value = object.skeleton.previousBoneTexture;
  });
  return getBoneTextureMatrices(previousBoneTexture);
}

/**
 * Converts a pure orthogonal 3x3 basis (column vectors c0, c1, c2) to a unit quaternion (x, y, z, w)
 * using branchless Shepperd selection (numerically stable across all angles including 180 deg).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const basisToQuat = /*@__PURE__*/ Fn(([c0, c1, c2]: [any, any, any]) => {
  const m00 = c0.x;
  const m10 = c0.y;
  const m20 = c0.z;
  const m01 = c1.x;
  const m11 = c1.y;
  const m21 = c1.z;
  const m02 = c2.x;
  const m12 = c2.y;
  const m22 = c2.z;

  const trace = m00.add(m11).add(m22);

  // Branch 0: trace > 0
  const s0 = float(0.5).div(sqrt(max(trace.add(1.0), 1e-8)));
  const q0 = vec4(m21.sub(m12).mul(s0), m02.sub(m20).mul(s0), m10.sub(m01).mul(s0), float(0.25).div(s0));

  // Branch 1: m00 largest diagonal
  const s1 = float(2.0).mul(sqrt(max(float(1.0).add(m00).sub(m11).sub(m22), 1e-8)));
  const invS1 = float(1.0).div(s1);
  const q1 = vec4(s1.mul(0.25), m01.add(m10).mul(invS1), m02.add(m20).mul(invS1), m21.sub(m12).mul(invS1));

  // Branch 2: m11 largest diagonal
  const s2 = float(2.0).mul(sqrt(max(float(1.0).add(m11).sub(m00).sub(m22), 1e-8)));
  const invS2 = float(1.0).div(s2);
  const q2 = vec4(m01.add(m10).mul(invS2), s2.mul(0.25), m12.add(m21).mul(invS2), m02.sub(m20).mul(invS2));

  // Branch 3: m22 largest diagonal
  const s3 = float(2.0).mul(sqrt(max(float(1.0).add(m22).sub(m00).sub(m11), 1e-8)));
  const invS3 = float(1.0).div(s3);
  const q3 = vec4(m02.add(m20).mul(invS3), m12.add(m21).mul(invS3), s3.mul(0.25), m10.sub(m01).mul(invS3));

  const q23 = select(m11.greaterThan(m22), q2, q3);
  const q123 = select(m00.greaterThan(m11).and(m00.greaterThan(m22)), q1, q23);
  const q = select(trace.greaterThan(0.0), q0, q123);

  return q.mul(inversesqrt(max(dot(q, q), 1e-10)));
});

/**
 * Computes the dual part qd = 0.5 * (t, 0) * qr of a rigid dual quaternion.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const makeDualPart = /*@__PURE__*/ Fn(([t, qr]: [any, any]) => {
  return vec4(
    t.x.mul(qr.w).add(t.y.mul(qr.z)).sub(t.z.mul(qr.y)),
    t.x.negate().mul(qr.z).add(t.y.mul(qr.w)).add(t.z.mul(qr.x)),
    t.x.mul(qr.y).sub(t.y.mul(qr.x)).add(t.z.mul(qr.w)),
    t.x.negate().mul(qr.x).sub(t.y.mul(qr.y)).sub(t.z.mul(qr.z))
  ).mul(0.5);
});

/**
 * Rotates a 3D vector v by unit quaternion q = (x, y, z, w).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rotateByQuat = /*@__PURE__*/ Fn(([v, q]: [any, any]) => {
  const qv = q.xyz;
  const t = cross(qv, v).add(v.mul(q.w));
  return v.add(cross(qv, t).mul(2.0));
});

/**
 * Extracts normalized dual quaternion (qr, qd) + per-bone non-uniform scale measure from a mat4 bone skin matrix.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractBoneDualQuat(m: any) {
  const col0 = m.element(int(0)).xyz.toConst();
  const col1 = m.element(int(1)).xyz.toConst();
  const col2 = m.element(int(2)).xyz.toConst();
  const t = m.element(int(3)).xyz.toConst();

  const sx = max(length(col0), 1e-6).toConst();
  const sy = max(length(col1), 1e-6).toConst();
  const sz = max(length(col2), 1e-6).toConst();

  const c0 = col0.div(sx).toConst();
  const c1 = col1.div(sy).toConst();
  const c2 = col2.div(sz).toConst();

  // Detect non-uniform scale or mirror reflection so breathing/scaled bones fall back cleanly to LBS
  const detSign = dot(cross(c0, c1), c2);
  const scaleDev = max(max(abs(sx.sub(1.0)), abs(sy.sub(1.0))), abs(sz.sub(1.0)));
  const mirrorDev = select(detSign.lessThan(0.0), float(1.0), float(0.0));
  const nonRigid = max(scaleDev, mirrorDev).toConst();

  const qr = basisToQuat(c0, c1, c2).toConst();
  const qd = makeDualPart(t, qr).toConst();
  return { qr, qd, nonRigid };
}

/**
 * Computes volume-preserving Dual Quaternion Skinned position (plus normals/tangents when requested).
 * Automatically falls back smoothly to LBS only if any influencing bone has non-rigid scaling or reflection.
 */
function evaluateDualQuaternionSkinning(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  boneMatrices: any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  position: any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  normal: any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tangent: any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  bindMatrix: any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  bindMatrixInverse: any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  skinIndex: any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  skinWeight: any,
  computeNormal: boolean,
  computeTangent: boolean
) {
  const m0 = boneMatrices.element(skinIndex.x).toConst();
  const m1 = boneMatrices.element(skinIndex.y).toConst();
  const m2 = boneMatrices.element(skinIndex.z).toConst();
  const m3 = boneMatrices.element(skinIndex.w).toConst();

  const dq0 = extractBoneDualQuat(m0);
  const dq1 = extractBoneDualQuat(m1);
  const dq2 = extractBoneDualQuat(m2);
  const dq3 = extractBoneDualQuat(m3);

  // Pick dominant influencing quaternion as antipodality hemisphere reference (handles unsorted weights safely)
  const w0 = skinWeight.x;
  const w1 = skinWeight.y;
  const w2 = skinWeight.z;
  const w3 = skinWeight.w;

  const ref01 = select(w1.greaterThan(w0), dq1.qr, dq0.qr).toConst();
  const maxW01 = max(w0, w1).toConst();
  const ref23 = select(w3.greaterThan(w2), dq3.qr, dq2.qr).toConst();
  const maxW23 = max(w2, w3).toConst();
  const qRef = select(maxW23.greaterThan(maxW01), ref23, ref01).toConst();

  // Shortest-path hemisphere sign alignment (prevents 180-deg flip artifacts)
  const bw0 = w0.mul(select(dot(qRef, dq0.qr).lessThan(0.0), float(-1.0), float(1.0))).toConst();
  const bw1 = w1.mul(select(dot(qRef, dq1.qr).lessThan(0.0), float(-1.0), float(1.0))).toConst();
  const bw2 = w2.mul(select(dot(qRef, dq2.qr).lessThan(0.0), float(-1.0), float(1.0))).toConst();
  const bw3 = w3.mul(select(dot(qRef, dq3.qr).lessThan(0.0), float(-1.0), float(1.0))).toConst();

  const blendR = add(
    dq0.qr.mul(bw0),
    dq1.qr.mul(bw1),
    dq2.qr.mul(bw2),
    dq3.qr.mul(bw3)
  ).toConst();
  const blendD = add(
    dq0.qd.mul(bw0),
    dq1.qd.mul(bw1),
    dq2.qd.mul(bw2),
    dq3.qd.mul(bw3)
  ).toConst();

  const invLen = inversesqrt(max(dot(blendR, blendR), 1e-10)).toConst();
  const qr = blendR.mul(invLen).toConst();
  const qd = blendD.mul(invLen).toConst();

  // Dual translation: t = 2 * (qr.w * qd.xyz - qd.w * qr.xyz + cross(qr.xyz, qd.xyz))
  const trans = qr.w
    .mul(qd.xyz)
    .sub(qd.w.mul(qr.xyz))
    .add(cross(qr.xyz, qd.xyz))
    .mul(2.0)
    .toConst();

  // Transform position into bind space -> apply DQS -> transform back via bindMatrixInverse
  const skinVertex4 = bindMatrix.mul(vec4(position, 1.0)).toConst();
  const dqsPosBind = rotateByQuat(skinVertex4.xyz, qr).add(trans).toConst();

  // Weighted non-rigid scale detector (0.0 for all standard limb/elbow/knee/shoulder/spine joints!)
  const nonRigidMetric = add(
    dq0.nonRigid.mul(w0),
    dq1.nonRigid.mul(w1),
    dq2.nonRigid.mul(w2),
    dq3.nonRigid.mul(w3)
  ).toConst();
  const lbsBlend = smoothstep(0.004, 0.025, nonRigidMetric).toConst();

  // LBS fallback only mixes in when bones actually carry scale/reflection (e.g. breathing chest or scaled teeth)
  const lbsPosBind4 = add(
    m0.mul(w0).mul(skinVertex4),
    m1.mul(w1).mul(skinVertex4),
    m2.mul(w2).mul(skinVertex4),
    m3.mul(w3).mul(skinVertex4)
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const finalBindPos = mix(dqsPosBind, (lbsPosBind4 as any).xyz, lbsBlend);
  const skinPosition = bindMatrixInverse.mul(vec4(finalBindPos, 1.0)).xyz;

  let skinNormal = normal;
  let skinTangent = tangent;
  if (computeNormal) {
    const bindMat3 = mat3(bindMatrix).toConst();
    const bindInvMat3 = mat3(bindMatrixInverse).toConst();
    skinNormal = bindInvMat3.mul(rotateByQuat(bindMat3.mul(normal), qr));
    if (computeTangent) {
      skinTangent = bindInvMat3.mul(rotateByQuat(bindMat3.mul(tangent), qr));
    }
  }

  return { skinPosition, skinNormal, skinTangent };
}

/**
 * TSL Dual-Quaternion Skinning node replacing Three.js's default Linear Blend Skinning.
 * Eliminates elbow/knee/wrist/shoulder candy-wrapper pinching and cross-section collapse on bends.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const dualQuaternionSkinning = /*@__PURE__*/ Fn(([skinnedMesh]: [any], builder: any) => {
  const skinIndexNode = attribute('skinIndex', 'uvec4');
  const skinWeightNode = attribute('skinWeight', 'vec4');
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const bindMatrixNode = (reference as any)('bindMatrix', 'mat4');
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const bindMatrixInverseNode = (reference as any)('bindMatrixInverse', 'mat4');
  const boneMatricesNode = getBoneMatricesNode(builder, skinnedMesh.skeleton);
  const needsPreviousData = builder.needsPreviousData();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  OnObjectUpdate(({ object, frameId }: any) => {
    const skeleton = object.skeleton;
    if (needsPreviousData) setupPreviousBoneData(skeleton);
    if (_dqsSkeletonsUpdated.get(skeleton) !== frameId) {
      _dqsSkeletonsUpdated.set(skeleton, frameId);
      if (skeleton.previousBoneMatrices !== null) {
        skeleton.previousBoneMatrices.set(skeleton.boneMatrices);
        if (skeleton.previousBoneTexture !== null) {
          skeleton.previousBoneTexture.needsUpdate = true;
        }
      }
      skeleton.update();
    }
  });

  if (needsPreviousData) {
    const prevBoneMatricesNode = getPreviousBoneMatricesNode(builder, skinnedMesh.skeleton);
    const prevRes = evaluateDualQuaternionSkinning(
      prevBoneMatricesNode,
      positionPrevious,
      normalLocal,
      tangentLocal,
      bindMatrixNode,
      bindMatrixInverseNode,
      skinIndexNode,
      skinWeightNode,
      false,
      false
    );
    positionPrevious.assign(prevRes.skinPosition);
  }

  const hasNormal = builder.hasGeometryAttribute('normal');
  const hasTangent = hasNormal && builder.hasGeometryAttribute('tangent');
  const res = evaluateDualQuaternionSkinning(
    boneMatricesNode,
    positionLocal,
    normalLocal,
    tangentLocal,
    bindMatrixNode,
    bindMatrixInverseNode,
    skinIndexNode,
    skinWeightNode,
    hasNormal,
    hasTangent
  );

  positionLocal.assign(res.skinPosition);
  if (hasNormal) {
    normalLocal.assign(res.skinNormal);
    if (hasTangent) {
      tangentLocal.assign(res.skinTangent);
    }
  }
}, 'void');

/**
 * Installs volume-preserving Dual Quaternion Skinning globally onto Three.js r187 `NodeMaterial.prototype.setupPosition`.
 * Idempotent: safe to call multiple times from any entry point or builder.
 * Applies identically to all SkinnedMeshes (body, hands, garments, fur, highlight overlays, and shadow depth passes).
 */
export function installDualQuaternionSkinning(): void {
  if (_dqsInstalled) return;
  _dqsInstalled = true;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const proto = NodeMaterial.prototype as any;
  if (!proto || typeof proto.setupPosition !== 'function') return;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  proto.setupPosition = function setupPositionWithDQS(builder: any) {
    const { object, geometry } = builder;

    if (
      geometry.morphAttributes.position ||
      geometry.morphAttributes.normal ||
      geometry.morphAttributes.color
    ) {
      morphReference(object);
    }

    if (object.isSkinnedMesh === true) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (dualQuaternionSkinning as any)(object);
    }

    if (this.displacementMap) {
      const displacementMap = materialReference('displacementMap', 'texture');
      const displacementScale = materialReference('displacementScale', 'float');
      const displacementBias = materialReference('displacementBias', 'float');

      positionLocal.addAssign(
        normalLocal
          .normalize()
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          .mul((displacementMap as any).x.mul(displacementScale).add(displacementBias))
      );
    }

    if (object.isBatchedMesh) {
      batch(object);
    }

    if (
      object.isInstancedMesh &&
      object.instanceMatrix &&
      object.instanceMatrix.isInstancedBufferAttribute === true
    ) {
      instancedMesh(object);
    }

    if (this.positionNode !== null) {
      positionLocal.assign(subBuild(this.positionNode, 'POSITION', 'vec3'));
    }

    return positionLocal;
  };
}

// ---------------------------------------------------------------------------
// Exact CPU Dual Quaternion Skinning helper (mirrors GPU TSL shader 1:1)
// Used by unit tests, geometry diagnostics, and CPU collision/raycast checks.
// ---------------------------------------------------------------------------
const _cpuSkinIdx = new THREE.Vector4();
const _cpuSkinWt = new THREE.Vector4();
const _cpuMat = new THREE.Matrix4();
const _cpuCol0 = new THREE.Vector3();
const _cpuCol1 = new THREE.Vector3();
const _cpuCol2 = new THREE.Vector3();
const _cpuTrans = new THREE.Vector3();
const _cpuRotMat = new THREE.Matrix4();
const _cpuQ = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
const _cpuD = [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()];
const _cpuBindPos = new THREE.Vector3();
const _cpuQv = new THREE.Vector3();
const _cpuT1 = new THREE.Vector3();
const _cpuT2 = new THREE.Vector3();
const _cpuLbsAcc = new THREE.Vector3();
const _cpuLbsTmp = new THREE.Vector3();

/**
 * Evaluates the exact same Dual Quaternion Skinning transform on CPU as the GPU TSL shader.
 */
export function applyDualQuaternionBoneTransform(
  skinnedMesh: THREE.SkinnedMesh,
  vertexIndex: number,
  target: THREE.Vector3
): THREE.Vector3 {
  const skeleton = skinnedMesh.skeleton;
  const boneMatrices = skeleton.boneMatrices;
  if (!boneMatrices) return target;

  const skinIdxAttr = skinnedMesh.geometry.getAttribute('skinIndex') as THREE.BufferAttribute;
  const skinWtAttr = skinnedMesh.geometry.getAttribute('skinWeight') as THREE.BufferAttribute;
  _cpuSkinIdx.fromBufferAttribute(skinIdxAttr, vertexIndex);
  _cpuSkinWt.fromBufferAttribute(skinWtAttr, vertexIndex);

  _cpuBindPos.copy(target).applyMatrix4(skinnedMesh.bindMatrix);

  const indices = [_cpuSkinIdx.x, _cpuSkinIdx.y, _cpuSkinIdx.z, _cpuSkinIdx.w];
  const weights = [_cpuSkinWt.x, _cpuSkinWt.y, _cpuSkinWt.z, _cpuSkinWt.w];

  let refIdx = 0;
  let maxW = weights[0];
  let nonRigidMetric = 0;

  for (let k = 0; k < 4; k++) {
    const w = weights[k];
    if (w > maxW) {
      maxW = w;
      refIdx = k;
    }
    _cpuMat.fromArray(boneMatrices, indices[k] * 16);
    const e = _cpuMat.elements;
    _cpuCol0.set(e[0], e[1], e[2]);
    _cpuCol1.set(e[4], e[5], e[6]);
    _cpuCol2.set(e[8], e[9], e[10]);
    _cpuTrans.set(e[12], e[13], e[14]);

    const colLen0 = _cpuCol0.length();
    const colLen1 = _cpuCol1.length();
    const colLen2 = _cpuCol2.length();
    const sx = Math.max(colLen0, 1e-6);
    const sy = Math.max(colLen1, 1e-6);
    const sz = Math.max(colLen2, 1e-6);
    _cpuCol0.divideScalar(sx);
    _cpuCol1.divideScalar(sy);
    _cpuCol2.divideScalar(sz);

    const detSign = _cpuT1.crossVectors(_cpuCol0, _cpuCol1).dot(_cpuCol2);
    const scaleDev = Math.max(Math.abs(sx - 1), Math.abs(sy - 1), Math.abs(sz - 1));
    const nonRigid = Math.max(scaleDev, detSign < 0 ? 1 : 0);
    nonRigidMetric += nonRigid * w;

    const q = _cpuQ[k];
    if (colLen0 < 1e-6 || colLen1 < 1e-6 || colLen2 < 1e-6) {
      q.set(0, 0, 0, 1);
    } else {
      _cpuRotMat.makeBasis(_cpuCol0, _cpuCol1, _cpuCol2);
      q.setFromRotationMatrix(_cpuRotMat);
      const qLen = q.length();
      if (qLen < 1e-6 || !Number.isFinite(qLen)) q.set(0, 0, 0, 1);
      else q.normalize();
    }

    const tx = _cpuTrans.x;
    const ty = _cpuTrans.y;
    const tz = _cpuTrans.z;
    _cpuD[k].set(
      0.5 * (tx * q.w + ty * q.z - tz * q.y),
      0.5 * (-tx * q.z + ty * q.w + tz * q.x),
      0.5 * (tx * q.y - ty * q.x + tz * q.w),
      0.5 * (-tx * q.x - ty * q.y - tz * q.z)
    );
  }

  const qRef = _cpuQ[refIdx];
  let rx = 0;
  let ry = 0;
  let rz = 0;
  let rw = 0;
  let dx = 0;
  let dy = 0;
  let dz = 0;
  let dw = 0;

  for (let k = 0; k < 4; k++) {
    const w = weights[k];
    if (w <= 0) continue;
    const q = _cpuQ[k];
    const d = _cpuD[k];
    const sign = qRef.x * q.x + qRef.y * q.y + qRef.z * q.z + qRef.w * q.w < 0 ? -1 : 1;
    const bw = w * sign;
    rx += q.x * bw;
    ry += q.y * bw;
    rz += q.z * bw;
    rw += q.w * bw;
    dx += d.x * bw;
    dy += d.y * bw;
    dz += d.z * bw;
    dw += d.w * bw;
  }

  const invLen = 1 / Math.sqrt(Math.max(rx * rx + ry * ry + rz * rz + rw * rw, 1e-10));
  rx *= invLen;
  ry *= invLen;
  rz *= invLen;
  rw *= invLen;
  dx *= invLen;
  dy *= invLen;
  dz *= invLen;
  dw *= invLen;

  // Rotate bind position by unit quaternion (rx, ry, rz, rw)
  _cpuQv.set(rx, ry, rz);
  _cpuT1.crossVectors(_cpuQv, _cpuBindPos).addScaledVector(_cpuBindPos, rw);
  _cpuT2.crossVectors(_cpuQv, _cpuT1);
  const px = _cpuBindPos.x + 2 * _cpuT2.x;
  const py = _cpuBindPos.y + 2 * _cpuT2.y;
  const pz = _cpuBindPos.z + 2 * _cpuT2.z;

  // Dual translation: 2 * (rw * d.xyz - dw * r.xyz + cross(r.xyz, d.xyz))
  const tx = 2 * (rw * dx - dw * rx + (ry * dz - rz * dy));
  const ty = 2 * (rw * dy - dw * ry + (rz * dx - rx * dz));
  const tz = 2 * (rw * dz - dw * rz + (rx * dy - ry * dx));

  target.set(px + tx, py + ty, pz + tz);

  if (nonRigidMetric > 0.004) {
    const lbsBlend = THREE.MathUtils.smoothstep(nonRigidMetric, 0.004, 0.025);
    _cpuLbsAcc.set(0, 0, 0);
    for (let k = 0; k < 4; k++) {
      const w = weights[k];
      if (w <= 0) continue;
      _cpuMat.fromArray(boneMatrices, indices[k] * 16);
      _cpuLbsTmp.copy(_cpuBindPos).applyMatrix4(_cpuMat);
      _cpuLbsAcc.addScaledVector(_cpuLbsTmp, w);
    }
    target.lerp(_cpuLbsAcc, lbsBlend);
  }

  return target.applyMatrix4(skinnedMesh.bindMatrixInverse);
}

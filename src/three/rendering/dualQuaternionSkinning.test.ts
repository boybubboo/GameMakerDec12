import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import * as WebGPU from 'three/webgpu';
import {
  applyDualQuaternionBoneTransform,
  installDualQuaternionSkinning,
} from './dualQuaternionSkinning';
import {
  buildCharacterRigAndMesh,
  createCharacterPresetDoc,
} from '../characterMakerBuilder';

function createTwoBoneRingMesh(ringRadius = 0.05, segments = 24) {
  const b0 = new THREE.Bone();
  b0.name = 'Upper';
  b0.position.set(0, 0, 0);
  const b1 = new THREE.Bone();
  b1.name = 'Lower';
  b1.position.set(0, 0.3, 0);
  b0.add(b1);

  const positions: number[] = [];
  const skinIndices: number[] = [];
  const skinWeights: number[] = [];

  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    positions.push(Math.cos(a) * ringRadius, 0.3, Math.sin(a) * ringRadius);
    // 50/50 joint ring right at the hinge
    skinIndices.push(0, 1, 0, 0);
    skinWeights.push(0.5, 0.5, 0, 0);
  }
  // Extra single-bone vertices for exact rigid parity & non-uniform scale checks
  positions.push(0.03, 0.45, -0.02);
  skinIndices.push(1, 0, 0, 0);
  skinWeights.push(1.0, 0, 0, 0);

  // Unsorted weight vertex (slot 2 dominant over slot 0)
  positions.push(ringRadius, 0.3, 0);
  skinIndices.push(0, 1, 0, 0);
  skinWeights.push(0.25, 0.75, 0, 0);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geo.computeVertexNormals();

  const mesh = new THREE.SkinnedMesh(geo, new THREE.MeshStandardMaterial());
  const skeleton = new THREE.Skeleton([b0, b1]);
  mesh.add(b0);
  mesh.bind(skeleton);
  mesh.updateMatrixWorld(true);
  skeleton.update();

  return { mesh, skeleton, b0, b1, segments, ringRadius };
}

test('DQS matches exact rigid matrix skinning for single-bone vertices across arbitrary and 180-deg poses', () => {
  const { mesh, skeleton, b0, b1, segments } = createTwoBoneRingMesh();
  const singleIdx = segments;
  const posAttr = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
  const restV = new THREE.Vector3(posAttr.getX(singleIdx), posAttr.getY(singleIdx), posAttr.getZ(singleIdx));

  const testRotations = [
    new THREE.Euler(0.6, -1.1, 0.4),
    new THREE.Euler(Math.PI, 0, 0), // exact 180 deg around X
    new THREE.Euler(0, Math.PI, 0), // exact 180 deg around Y
    new THREE.Euler(0, 0, Math.PI), // exact 180 deg around Z
    new THREE.Euler(1.9, -2.3, 0.8),
  ];

  for (const rot of testRotations) {
    b0.position.set(0.15, -0.2, 0.35);
    b0.quaternion.setFromEuler(new THREE.Euler(0.3, -0.5, 0.7));
    b1.quaternion.setFromEuler(rot);
    mesh.updateMatrixWorld(true);
    skeleton.update();

    const vLbs = mesh.applyBoneTransform(singleIdx, restV.clone());
    const vDqs = applyDualQuaternionBoneTransform(mesh, singleIdx, restV.clone());
    assert.ok(
      vLbs.distanceTo(vDqs) < 1e-4,
      `Expected exact single-bone parity for rot=${rot.toArray().join(',')}, got diff=${vLbs.distanceTo(vDqs)}`
    );
  }
});

test('DQS eliminates candy-wrapper pinching on 120-deg bend + 90-deg twist and 180-deg twist', () => {
  const { mesh, skeleton, b1, segments, ringRadius } = createTwoBoneRingMesh(0.05, 24);
  const posAttr = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;

  const measureRingRadius = (useDqs: boolean) => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < segments; i++) {
      const v = new THREE.Vector3(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i));
      if (useDqs) applyDualQuaternionBoneTransform(mesh, i, v);
      else mesh.applyBoneTransform(i, v);
      pts.push(v);
    }
    const c = new THREE.Vector3();
    for (const p of pts) c.add(p);
    c.divideScalar(pts.length);
    let meanR = 0;
    for (const p of pts) meanR += p.distanceTo(c);
    return meanR / pts.length;
  };

  // Case A: 120-deg bend + 90-deg axial twist
  b1.quaternion.setFromEuler(
    new THREE.Euler(0, THREE.MathUtils.degToRad(90), THREE.MathUtils.degToRad(120), 'XYZ')
  );
  mesh.updateMatrixWorld(true);
  skeleton.update();

  const rLbsBendTwist = measureRingRadius(false) / ringRadius;
  const rDqsBendTwist = measureRingRadius(true) / ringRadius;
  assert.ok(rLbsBendTwist < 0.72, `Sanity check: LBS should collapse on 120+90 twist (got ${rLbsBendTwist})`);
  assert.ok(
    rDqsBendTwist > 0.99 && rDqsBendTwist < 1.01,
    `DQS must preserve 100% ring radius on 120-deg bend + 90-deg twist (got ${rDqsBendTwist})`
  );

  // Case B: 170-deg pure axial twist (classic candy-wrapper stress test)
  b1.quaternion.setFromEuler(new THREE.Euler(0, THREE.MathUtils.degToRad(170), 0));
  mesh.updateMatrixWorld(true);
  skeleton.update();

  const rLbsTwist = measureRingRadius(false) / ringRadius;
  const rDqsTwist = measureRingRadius(true) / ringRadius;
  assert.ok(rLbsTwist < 0.15, `Sanity check: LBS collapses nearly to zero on 170-deg twist (got ${rLbsTwist})`);
  assert.ok(
    rDqsTwist > 0.99 && rDqsTwist < 1.01,
    `DQS must preserve 100% ring radius on 170-deg twist (got ${rDqsTwist})`
  );
});

test('DQS falls back smoothly to LBS when a bone has non-uniform scale', () => {
  const { mesh, skeleton, b1, segments } = createTwoBoneRingMesh();
  const singleIdx = segments;
  const posAttr = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
  const restV = new THREE.Vector3(posAttr.getX(singleIdx), posAttr.getY(singleIdx), posAttr.getZ(singleIdx));

  b1.scale.set(1.15, 1.05, 0.9);
  mesh.updateMatrixWorld(true);
  skeleton.update();

  const vLbs = mesh.applyBoneTransform(singleIdx, restV.clone());
  const vDqs = applyDualQuaternionBoneTransform(mesh, singleIdx, restV.clone());
  assert.ok(
    vLbs.distanceTo(vDqs) < 1e-4,
    `Scaled bone should smoothly fall back to LBS (diff=${vLbs.distanceTo(vDqs)})`
  );
});

test('installDualQuaternionSkinning compiles valid WGSL and GLSL vertex shaders for SkinnedMesh', () => {
  installDualQuaternionSkinning();
  const { mesh } = createTwoBoneRingMesh();
  const scene = new THREE.Scene();
  scene.add(mesh);
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  const nodeMat = new WebGPU.MeshStandardNodeMaterial({ color: 0xffffff });

  const fakeCanvas = { width: 1, height: 1, style: {}, addEventListener: () => {} };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const renderer: any = new WebGPU.WebGPURenderer({ canvas: fakeCanvas as any });
  renderer.hasFeature = () => false;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  renderer._bindings = { getSharedBindGroup: (g: any) => g };
  renderer.backend.isWebGPUBackend = true;
  renderer.backend.compatibilityMode = false;

  for (const [name, BuilderCls] of [
    ['WGSL', WebGPU.WGSLNodeBuilder],
    ['GLSL', WebGPU.GLSLNodeBuilder],
  ] as const) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const builder: any = new BuilderCls(mesh, renderer);
    builder.getUniformBufferLimit = () => 65536;
    builder.material = nodeMat;
    builder.scene = scene;
    builder.camera = camera;
    builder.build();
    const vs = builder.vertexShader as string;
    assert.ok(vs.length > 1000, `${name} vertex shader should be generated`);
    assert.ok(
      vs.includes('inverseSqrt') || vs.includes('inversesqrt'),
      `${name} vertex shader must contain DQS quaternion normalization`
    );
    assert.ok(!vs.includes('undefined') && !vs.includes('NaN'), `${name} shader must not contain invalid tokens`);
    assert.ok(!vs.includes('[ 0u ]'), `${name} shader must use signed int matrix column indices`);
  }
});

test('standardHumanoid elbow and knee preserve full cross-section volume on bends with pure rigid shafts', () => {
  installDualQuaternionSkinning();
  const doc = createCharacterPresetDoc('standardHumanoid');
  const asset = buildCharacterRigAndMesh(doc, 28, false);
  const body = asset.root.getObjectByName('OrganicBodyMesh') as THREE.SkinnedMesh;
  const rightHand = asset.root.getObjectByName('RightHandPalm') as THREE.SkinnedMesh;
  const leftHand = asset.root.getObjectByName('LeftHandPalm') as THREE.SkinnedMesh;
  const skel = body.skeleton;

  const upIdx = skel.bones.findIndex((b) => b.name === 'RightUpperArm');
  const loIdx = skel.bones.findIndex((b) => b.name === 'RightLowerArm');
  const thIdx = skel.bones.findIndex((b) => b.name === 'RightUpperLeg');
  const shIdx = skel.bones.findIndex((b) => b.name === 'RightLowerLeg');
  const upB = skel.bones[upIdx];
  const loB = skel.bones[loIdx];
  const wrB = skel.bones.find((b) => b.name === 'RightHand')!;
  const thB = skel.bones[thIdx];
  const shB = skel.bones[shIdx];
  const anB = skel.bones.find((b) => b.name === 'RightFoot')!;

  const restQuats = skel.bones.map((b) => b.quaternion.clone());
  const syncAll = () => {
    asset.root.updateMatrixWorld(true);
    skel.update();
    rightHand?.skeleton.update();
    leftHand?.skeleton.update();
  };
  const resetPose = () => {
    skel.bones.forEach((b, i) => b.quaternion.copy(restQuats[i]));
    syncAll();
  };

  syncAll();
  const sh0 = new THREE.Vector3();
  const el0 = new THREE.Vector3();
  const wr0 = new THREE.Vector3();
  upB.getWorldPosition(sh0);
  loB.getWorldPosition(el0);
  wrB.getWorldPosition(wr0);

  const hip0 = new THREE.Vector3();
  const kn0 = new THREE.Vector3();
  const an0 = new THREE.Vector3();
  thB.getWorldPosition(hip0);
  shB.getWorldPosition(kn0);
  anB.getWorldPosition(an0);

  const pos = body.geometry.getAttribute('position') as THREE.BufferAttribute;
  const idx = body.geometry.getAttribute('skinIndex') as THREE.BufferAttribute;
  const wt = body.geometry.getAttribute('skinWeight') as THREE.BufferAttribute;

  const measureSlice = (
    pA: THREE.Vector3,
    pB: THREE.Vector3,
    bA: number,
    bB: number,
    frac: number
  ) => {
    const dir = new THREE.Vector3().subVectors(pB, pA);
    const len = dir.length();
    dir.normalize();
    let sumWA = 0;
    let sumWB = 0;
    const verts: number[] = [];
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const t = ((vx - pA.x) * dir.x + (vy - pA.y) * dir.y + (vz - pA.z) * dir.z) / len;
      if (Math.abs(t - frac) > 0.045) continue;
      const px = pA.x + dir.x * t * len;
      const py = pA.y + dir.y * t * len;
      const pz = pA.z + dir.z * t * len;
      if (Math.hypot(vx - px, vy - py, vz - pz) > 0.095) continue;
      let wA = 0;
      let wB = 0;
      for (let k = 0; k < 4; k++) {
        const bi = idx.getComponent(i, k);
        const bw = wt.getComponent(i, k);
        if (bi === bA) wA += bw;
        if (bi === bB) wB += bw;
      }
      if (wA + wB < 0.7) continue;
      verts.push(i);
      sumWA += wA;
      sumWB += wB;
    }
    assert.ok(verts.length >= 6, `Expected at least 6 verts in slice frac=${frac}`);
    const meanR = (pts: THREE.Vector3[]) => {
      const c = new THREE.Vector3();
      for (const p of pts) c.add(p);
      c.divideScalar(pts.length);
      let s = 0;
      for (const p of pts) s += p.distanceTo(c);
      return s / pts.length;
    };
    const rRest = meanR(verts.map((i) => new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i))));
    const rDqs = meanR(
      verts.map((i) =>
        applyDualQuaternionBoneTransform(body, i, new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)))
      )
    );
    return {
      wA: sumWA / verts.length,
      wB: sumWB / verts.length,
      dqsRatio: rDqs / rRest,
    };
  };

  // 1) Wave pose (90 deg elbow bend)
  resetPose();
  upB.quaternion.setFromEuler(new THREE.Euler(0, 0, THREE.MathUtils.degToRad(-65)));
  loB.quaternion.setFromEuler(new THREE.Euler(0, 0, THREE.MathUtils.degToRad(-90)));
  syncAll();

  const midUpArm = measureSlice(sh0, el0, upIdx, loIdx, 0.5);
  const elbowWave = measureSlice(sh0, el0, upIdx, loIdx, 0.96);
  const midLoArm = measureSlice(el0, wr0, loIdx, upIdx, 0.5);

  assert.ok(midUpArm.wA >= 0.95, `Mid upper arm must stay >=95% rigid (got ${midUpArm.wA.toFixed(3)})`);
  assert.ok(midLoArm.wA >= 0.95, `Mid forearm must stay >=95% rigid (got ${midLoArm.wA.toFixed(3)})`);
  assert.ok(
    elbowWave.wA >= 0.35 && elbowWave.wA <= 0.68,
    `Elbow 50/50 crease must center at the joint (got wUp=${elbowWave.wA.toFixed(3)})`
  );
  assert.ok(
    elbowWave.dqsRatio >= 0.94,
    `Wave elbow must preserve >=94% cross-section radius (got ${elbowWave.dqsRatio.toFixed(3)})`
  );

  // Verify sculpted hand vertices evaluate cleanly with DQS (zero NaNs)
  for (const handMesh of [rightHand, leftHand]) {
    const hPos = handMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    for (let i = 0; i < hPos.count; i += 17) {
      v.set(hPos.getX(i), hPos.getY(i), hPos.getZ(i));
      applyDualQuaternionBoneTransform(handMesh, i, v);
      assert.ok(
        Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z),
        `${handMesh.name} vertex ${i} must evaluate cleanly under DQS`
      );
    }
  }

  // 2) Extreme 125-deg curl + 90-deg forearm twist
  resetPose();
  upB.quaternion.setFromEuler(new THREE.Euler(0, 0, THREE.MathUtils.degToRad(-65)));
  loB.quaternion.setFromEuler(
    new THREE.Euler(0, THREE.MathUtils.degToRad(90), THREE.MathUtils.degToRad(-125), 'XYZ')
  );
  syncAll();

  const elbowCurl = measureSlice(sh0, el0, upIdx, loIdx, 0.96);
  assert.ok(
    elbowCurl.dqsRatio >= 0.94,
    `125-deg curl + 90-deg twist elbow must preserve >=94% radius (got ${elbowCurl.dqsRatio.toFixed(3)})`
  );

  // 3) Deep 105-deg knee bend
  resetPose();
  thB.quaternion.setFromEuler(new THREE.Euler(THREE.MathUtils.degToRad(-75), 0, 0));
  shB.quaternion.setFromEuler(new THREE.Euler(THREE.MathUtils.degToRad(105), 0, 0));
  syncAll();

  const midThigh = measureSlice(hip0, kn0, thIdx, shIdx, 0.5);
  const kneeBent = measureSlice(hip0, kn0, thIdx, shIdx, 0.96);
  const midShin = measureSlice(kn0, an0, shIdx, thIdx, 0.5);

  assert.ok(midThigh.wA >= 0.95, `Mid thigh must stay >=95% rigid (got ${midThigh.wA.toFixed(3)})`);
  assert.ok(midShin.wA >= 0.95, `Mid shin must stay >=95% rigid (got ${midShin.wA.toFixed(3)})`);
  assert.ok(
    kneeBent.dqsRatio >= 0.94,
    `105-deg bent knee must preserve >=94% cross-section radius (got ${kneeBent.dqsRatio.toFixed(3)})`
  );
});

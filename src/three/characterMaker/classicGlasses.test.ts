import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  buildCharacterRigAndMesh,
  createCharacterPresetDoc,
} from '../characterMakerBuilder';
import { buildClassicGlassesGroup } from './addonBuilder';
import { createDefaultAddonConfig } from './defaults';

function assertFiniteGeometry(mesh: THREE.Mesh, label: string): void {
  const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
  const norm = mesh.geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
  assert.ok(pos && pos.count > 0, `${label}: expected non-empty position attribute`);
  assert.ok(norm && norm.count === pos.count, `${label}: expected valid vertex normals`);
  for (let i = 0; i < pos.count; i++) {
    assert.ok(
      Number.isFinite(pos.getX(i)) && Number.isFinite(pos.getY(i)) && Number.isFinite(pos.getZ(i)),
      `${label}: non-finite vertex at ${i}`
    );
  }
}

test('buildClassicGlassesGroup creates composite beveled keyhole frame, clear lens holes, hinge pins, nose pads, and curved temple arms', () => {
  const doc = createCharacterPresetDoc('standardHumanoid');
  const addons = {
    ...createDefaultAddonConfig(),
    eyewear: 'classicGlasses' as const,
    eyewearColor: '#18181B',
    eyewearLensColor: '#BAE6FD',
  };

  const group = buildClassicGlassesGroup(doc, addons, addons.eyewearColor, addons.eyewearLensColor);
  group.updateMatrixWorld(true);

  const expectedParts = [
    'ClassicGlasses_Frame',
    'ClassicGlasses_LensL',
    'ClassicGlasses_LensR',
    'ClassicGlasses_HingePinL',
    'ClassicGlasses_HingePinR',
    'ClassicGlasses_NosePadL',
    'ClassicGlasses_NosePadR',
    'ClassicGlasses_TempleArmL',
    'ClassicGlasses_TempleArmR',
    'ClassicGlasses_EarTipL',
    'ClassicGlasses_EarTipR',
  ];

  const byName = new Map<string, THREE.Mesh>();
  group.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (m.isMesh) {
      assertFiniteGeometry(m, m.name || 'unnamed');
      if (m.name) byName.set(m.name, m);
    }
  });

  for (const part of expectedParts) {
    assert.ok(byName.has(part), `Expected Classic Glasses part ${part}`);
  }

  const frameMesh = byName.get('ClassicGlasses_Frame')!;
  const lensL = byName.get('ClassicGlasses_LensL')!;
  const lensR = byName.get('ClassicGlasses_LensR')!;

  // Verify lens centers are open cutouts in the frame while the top bridge bar at x=0 is solid
  const raycaster = new THREE.Raycaster();
  raycaster.set(new THREE.Vector3(doc.eyeSpacing, 0, 1), new THREE.Vector3(0, 0, -1));
  assert.equal(
    raycaster.intersectObject(frameMesh, false).length,
    0,
    'Left eye center should be an open lens cutout inside the frame'
  );
  assert.ok(
    raycaster.intersectObject(lensL, false).length > 0,
    'Left optical lens should cover the left lens cutout'
  );

  raycaster.set(new THREE.Vector3(-doc.eyeSpacing, 0, 1), new THREE.Vector3(0, 0, -1));
  assert.equal(
    raycaster.intersectObject(frameMesh, false).length,
    0,
    'Right eye center should be an open lens cutout inside the frame'
  );
  assert.ok(
    raycaster.intersectObject(lensR, false).length > 0,
    'Right optical lens should cover the right lens cutout'
  );

  // Top bridge bar should be solid above the keyhole notch
  const frameBox = new THREE.Box3().setFromObject(frameMesh);
  const bridgeRayY = frameBox.max.y - 0.0045;
  raycaster.set(new THREE.Vector3(0, bridgeRayY, 1), new THREE.Vector3(0, 0, -1));
  assert.ok(
    raycaster.intersectObject(frameMesh, false).length > 0,
    `Expected solid top nose bridge at y=${bridgeRayY.toFixed(4)}`
  );

  // Keyhole opening below bridge bar at x=0, y=0 should remain open for nose clearance
  raycaster.set(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1));
  assert.equal(
    raycaster.intersectObject(frameMesh, false).length,
    0,
    'Expected open nose keyhole clearance below bridge bar at (0, 0)'
  );

  // Check front frame proportions match rounded-square classic shape (slightly wider than tall)
  const lensBox = new THREE.Box3().setFromObject(lensL);
  const lensSize = new THREE.Vector3();
  lensBox.getSize(lensSize);
  const aspect = lensSize.x / lensSize.y;
  assert.ok(
    aspect > 1.03 && aspect < 1.32,
    `Expected classic lens aspect ratio ~1.14 (got ${aspect.toFixed(2)})`
  );

  // Temple arms should extend cleanly back behind head/ears
  const armLBox = new THREE.Box3().setFromObject(byName.get('ClassicGlasses_TempleArmL')!);
  assert.ok(armLBox.min.z < -0.14, `Expected temple arm to extend back past ears (minZ=${armLBox.min.z.toFixed(3)})`);
});

test('classicGlasses mounts onto Head bone in full character rig and honors scale & offset controls', () => {
  const baseDoc = createCharacterPresetDoc('standardHumanoid');
  baseDoc.addons = {
    ...createDefaultAddonConfig(),
    eyewear: 'classicGlasses',
    eyewearColor: '#111827',
    eyewearLensColor: '#E0F2FE',
    eyewearScale: 1.0,
    eyewearOffsetY: 0,
    eyewearOffsetZ: 0,
  };

  const shiftedZDoc = createCharacterPresetDoc('standardHumanoid');
  shiftedZDoc.addons = {
    ...createDefaultAddonConfig(),
    eyewear: 'classicGlasses',
    eyewearColor: '#27272A',
    eyewearLensColor: '#BAE6FD',
    eyewearScale: 1.25,
    eyewearOffsetY: 0,
    eyewearOffsetZ: 0.025,
  };

  const shiftedYDoc = createCharacterPresetDoc('standardHumanoid');
  shiftedYDoc.addons = {
    ...createDefaultAddonConfig(),
    eyewear: 'classicGlasses',
    eyewearOffsetY: 0.03,
    eyewearOffsetZ: 0,
  };

  const elfDoc = createCharacterPresetDoc('forestElf');
  elfDoc.addons = {
    ...createDefaultAddonConfig(),
    eyewear: 'classicGlasses',
  };

  const rigBase = buildCharacterRigAndMesh(baseDoc, 26, false);
  const rigShiftedZ = buildCharacterRigAndMesh(shiftedZDoc, 26, false);
  const rigShiftedY = buildCharacterRigAndMesh(shiftedYDoc, 26, false);
  const rigElf = buildCharacterRigAndMesh(elfDoc, 26, false);

  const headBase = rigBase.root.getObjectByName('Head');
  const headShiftedZ = rigShiftedZ.root.getObjectByName('Head');
  const headShiftedY = rigShiftedY.root.getObjectByName('Head');
  const headElf = rigElf.root.getObjectByName('Head');
  assert.ok(headBase && headShiftedZ && headShiftedY && headElf, 'Expected Head bone on rigs');

  const ewBase = headBase.getObjectByName('CharAddon_Eyewear');
  const ewShiftedZ = headShiftedZ.getObjectByName('CharAddon_Eyewear');
  const ewShiftedY = headShiftedY.getObjectByName('CharAddon_Eyewear');
  const ewElf = headElf.getObjectByName('CharAddon_Eyewear');
  assert.ok(ewBase, 'Expected CharAddon_Eyewear mounted on standardHumanoid Head bone');
  assert.ok(ewShiftedZ, 'Expected CharAddon_Eyewear mounted on Z-shifted standardHumanoid Head bone');
  assert.ok(ewShiftedY, 'Expected CharAddon_Eyewear mounted on Y-shifted standardHumanoid Head bone');
  assert.ok(ewElf, 'Expected CharAddon_Eyewear mounted on forestElf Head bone');
  assert.ok(ewBase.getObjectByName('ClassicGlasses_Frame'), 'Expected ClassicGlasses_Frame child mesh');
  assert.ok(Math.abs(ewShiftedZ.scale.x - 1.25) < 1e-4, 'Expected eyewearScale to apply directly');
  assert.ok(
    ewShiftedZ.position.z > ewBase.position.z + 0.015,
    'Expected positive eyewearOffsetZ to push glasses forward cleanly'
  );
  assert.ok(
    ewShiftedY.position.y > ewBase.position.y + 0.015,
    'Expected positive eyewearOffsetY to lift glasses upward cleanly'
  );
});

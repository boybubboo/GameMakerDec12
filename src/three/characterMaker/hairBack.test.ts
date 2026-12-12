import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  createDefaultCharacterDoc,
  createHairPresetConfig,
  resolveCharacterExtras,
} from './defaults';
import { buildLayeredHairGroup } from './hairAndAddons';

function measureHairZones(group: THREE.Group): {
  frontMinY: number;
  backMinY: number;
  backMaxY: number;
  backMinZ: number;
  backSpanX: number;
} {
  group.updateMatrixWorld(true);
  let frontMinY = Infinity;
  let backMinY = Infinity;
  let backMaxY = -Infinity;
  let backMinZ = Infinity;
  let backMinX = Infinity;
  let backMaxX = -Infinity;
  const v = new THREE.Vector3();

  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!pos) return;
    for (let i = 0; i < pos.count; i++) {
      v.set(pos.getX(i), pos.getY(i), pos.getZ(i));
      if (v.z > 0.04) {
        frontMinY = Math.min(frontMinY, v.y);
      } else if (v.z < -0.095) {
        backMinY = Math.min(backMinY, v.y);
        backMaxY = Math.max(backMaxY, v.y);
        backMinZ = Math.min(backMinZ, v.z);
        if (v.z < -0.135 && v.y < -0.12) {
          backMinX = Math.min(backMinX, v.x);
          backMaxX = Math.max(backMaxX, v.x);
        }
      }
    }
  });

  return {
    frontMinY,
    backMinY,
    backMaxY,
    backMinZ,
    backSpanX: Number.isFinite(backMinX) && Number.isFinite(backMaxX) ? backMaxX - backMinX : 0,
  };
}

test('backLength independently lengthens and shortens back hair without altering front hair', () => {
  const shortDoc = createDefaultCharacterDoc();
  shortDoc.hairStyle = 'shortCrop';
  shortDoc.hairConfig = createHairPresetConfig('shortCrop');

  const shortBase = buildLayeredHairGroup(shortDoc, resolveCharacterExtras(shortDoc), 0.14, 0.16, 0.16);
  assert.ok(shortBase, 'Expected shortCrop hair group');
  const shortStats = measureHairZones(shortBase);

  const mulletDoc = createDefaultCharacterDoc();
  mulletDoc.hairStyle = 'shortCrop';
  mulletDoc.hairConfig = { ...createHairPresetConfig('shortCrop'), backLength: 2.0 };
  const mulletGroup = buildLayeredHairGroup(mulletDoc, resolveCharacterExtras(mulletDoc), 0.14, 0.16, 0.16);
  assert.ok(mulletGroup, 'Expected mullet hair group');
  const mulletStats = measureHairZones(mulletGroup);

  assert.ok(
    mulletStats.backMinY < shortStats.backMinY - 0.14,
    `Expected backLength=2.0 to extend back hair sharply lower (${mulletStats.backMinY} < ${shortStats.backMinY})`
  );
  assert.ok(
    Math.abs(mulletStats.frontMinY - shortStats.frontMinY) < 0.004,
    `Front bangs should remain unchanged when only backLength changes (${mulletStats.frontMinY} vs ${shortStats.frontMinY})`
  );

  const longDoc = createDefaultCharacterDoc();
  longDoc.hairStyle = 'longStraight';
  longDoc.hairConfig = createHairPresetConfig('longStraight');
  const longBase = buildLayeredHairGroup(longDoc, resolveCharacterExtras(longDoc), 0.14, 0.16, 0.16);
  assert.ok(longBase);
  const longStats = measureHairZones(longBase);

  const croppedBackDoc = createDefaultCharacterDoc();
  croppedBackDoc.hairStyle = 'longStraight';
  croppedBackDoc.hairConfig = { ...createHairPresetConfig('longStraight'), backLength: 0.25 };
  const croppedBack = buildLayeredHairGroup(
    croppedBackDoc,
    resolveCharacterExtras(croppedBackDoc),
    0.14,
    0.16,
    0.16
  );
  assert.ok(croppedBack);
  const croppedStats = measureHairZones(croppedBack);

  assert.ok(
    croppedStats.backMinY > longStats.backMinY + 0.12,
    `Expected backLength=0.25 to trim back hair noticeably higher (${croppedStats.backMinY} > ${longStats.backMinY})`
  );
});

test('backOffsetY, backOffsetZ, and backWidth shift back hair placement and wrap coverage cleanly', () => {
  const baseDoc = createDefaultCharacterDoc();
  baseDoc.hairStyle = 'longStraight';
  baseDoc.hairConfig = createHairPresetConfig('longStraight');
  const baseGroup = buildLayeredHairGroup(baseDoc, resolveCharacterExtras(baseDoc), 0.14, 0.16, 0.16);
  assert.ok(baseGroup);
  const baseStats = measureHairZones(baseGroup);

  const liftedBackDoc = createDefaultCharacterDoc();
  liftedBackDoc.hairStyle = 'longStraight';
  liftedBackDoc.hairConfig = {
    ...createHairPresetConfig('longStraight'),
    backOffsetY: 0.08,
    backOffsetZ: -0.07,
    backWidth: 0.52,
  };
  const liftedGroup = buildLayeredHairGroup(
    liftedBackDoc,
    resolveCharacterExtras(liftedBackDoc),
    0.14,
    0.16,
    0.16
  );
  assert.ok(liftedGroup);
  const liftedStats = measureHairZones(liftedGroup);

  assert.ok(
    liftedStats.backMaxY > baseStats.backMaxY + 0.02,
    `Expected positive backOffsetY to lift back hair (${liftedStats.backMaxY} > ${baseStats.backMaxY})`
  );
  assert.ok(
    liftedStats.backMinZ < baseStats.backMinZ - 0.03,
    `Expected negative backOffsetZ to shift back hair further back (${liftedStats.backMinZ} < ${baseStats.backMinZ})`
  );

  const narrowBackDoc = createDefaultCharacterDoc();
  narrowBackDoc.hairStyle = 'longStraight';
  narrowBackDoc.hairConfig = {
    ...createHairPresetConfig('longStraight'),
    backWidth: 0.52,
  };
  const narrowGroup = buildLayeredHairGroup(
    narrowBackDoc,
    resolveCharacterExtras(narrowBackDoc),
    0.14,
    0.16,
    0.16
  );
  assert.ok(narrowGroup);
  const narrowStats = measureHairZones(narrowGroup);

  const wideBackDoc = createDefaultCharacterDoc();
  wideBackDoc.hairStyle = 'longStraight';
  wideBackDoc.hairConfig = {
    ...createHairPresetConfig('longStraight'),
    backWidth: 1.38,
  };
  const wideGroup = buildLayeredHairGroup(
    wideBackDoc,
    resolveCharacterExtras(wideBackDoc),
    0.14,
    0.16,
    0.16
  );
  assert.ok(wideGroup);
  const wideStats = measureHairZones(wideGroup);

  assert.ok(
    narrowStats.backSpanX < baseStats.backSpanX && wideStats.backSpanX > narrowStats.backSpanX + 0.04,
    `Expected backWidth to control nape drape width monotonically (narrow=${narrowStats.backSpanX.toFixed(3)}, base=${baseStats.backSpanX.toFixed(3)}, wide=${wideStats.backSpanX.toFixed(3)})`
  );
});

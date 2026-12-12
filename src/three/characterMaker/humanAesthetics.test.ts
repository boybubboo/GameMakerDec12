import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  buildCharacterRigAndMesh,
  createCharacterPresetDoc,
} from '../characterMakerBuilder';
import {
  adaptHumanoidDocForProfile,
  resolveCastProfileForEntity,
  shouldUseFloatingIslandHumanoidForEntity,
} from '../characters/floatingIslandHumanoidCast';
import { createDefaultCharacterDoc } from './defaults';
import { createEntity } from '../../data/registries/catalogs';
import { projectFromTemplate, starterProjects } from '../../data/registries/starterProjects';

function sampleLowestFootVertexColors(root: THREE.Object3D): Array<{ r: number; g: number; b: number }> {
  const colors: Array<{ r: number; g: number; b: number }> = [];
  root.updateMatrixWorld(true);

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    const col = mesh.geometry.getAttribute('color') as THREE.BufferAttribute | undefined;
    if (!pos || !col) return;

    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.set(pos.getX(i), pos.getY(i), pos.getZ(i));
      // Sample forward toe/sole region of biped feet (low Y and forward Z)
      if (v.y < 0.065 && v.z > 0.05) {
        colors.push({ r: col.getX(i), g: col.getY(i), b: col.getZ(i) });
      }
    }
  });
  return colors;
}

test('biped footStyle uses extremityTipColor directly on foot vertices', () => {
  const redDoc = createCharacterPresetDoc('standardHumanoid');
  redDoc.footStyle = 'biped';
  redDoc.lowerLeg.color = '#1F2937';
  redDoc.extremityTipColor = '#EF4444';

  const redRig = buildCharacterRigAndMesh(redDoc, 26, false);
  const redFootCols = sampleLowestFootVertexColors(redRig.root);
  assert.ok(redFootCols.length > 0, 'Expected foot vertices in sole/toe region');
  const avgRed = redFootCols.reduce(
    (acc, c) => ({ r: acc.r + c.r, g: acc.g + c.g, b: acc.b + c.b }),
    { r: 0, g: 0, b: 0 }
  );
  avgRed.r /= redFootCols.length;
  avgRed.g /= redFootCols.length;
  avgRed.b /= redFootCols.length;

  const blueDoc = createCharacterPresetDoc('standardHumanoid');
  blueDoc.footStyle = 'biped';
  blueDoc.lowerLeg.color = '#1F2937';
  blueDoc.extremityTipColor = '#2563EB';

  const blueRig = buildCharacterRigAndMesh(blueDoc, 26, false);
  const blueFootCols = sampleLowestFootVertexColors(blueRig.root);
  assert.ok(blueFootCols.length > 0);
  const avgBlue = blueFootCols.reduce(
    (acc, c) => ({ r: acc.r + c.r, g: acc.g + c.g, b: acc.b + c.b }),
    { r: 0, g: 0, b: 0 }
  );
  avgBlue.r /= blueFootCols.length;
  avgBlue.g /= blueFootCols.length;
  avgBlue.b /= blueFootCols.length;

  assert.ok(
    avgRed.r > avgRed.b + 0.25,
    `Expected red foot color when extremityTipColor=#EF4444 (r=${avgRed.r.toFixed(2)}, b=${avgRed.b.toFixed(2)})`
  );
  assert.ok(
    avgBlue.b > avgBlue.r + 0.25,
    `Expected blue foot color when extremityTipColor=#2563EB (r=${avgBlue.r.toFixed(2)}, b=${avgBlue.b.toFixed(2)})`
  );
});

test('humanoid presets follow hero jaw, ankle taper, facial placement, mouth recess, and thick back hair', () => {
  for (const presetId of ['standardHumanoid', 'adventurer', 'forestElf'] as const) {
    const doc = createCharacterPresetDoc(presetId);
    assert.ok(doc.headJaw && doc.headJaw.endRadius > 0.08, `${presetId}: expected sculpted headJaw`);
    assert.ok(doc.mouthRecess?.enabled, `${presetId}: expected animated mouthRecess enabled`);
    assert.ok(
      doc.lowerLeg.endRadius > doc.lowerLeg.midRadius,
      `${presetId}: expected hero ankle flare (end ${doc.lowerLeg.endRadius} > mid ${doc.lowerLeg.midRadius})`
    );
    const minFootScale = presetId === 'forestElf' ? 1.18 : 1.4;
    assert.ok(
      doc.footScale >= minFootScale,
      `${presetId}: expected grounded boot footScale >= ${minFootScale} (${doc.footScale})`
    );
    assert.ok(
      doc.hairConfig && doc.hairConfig.left.fullness >= 1.48 && doc.hairConfig.right.fullness >= 1.48,
      `${presetId}: expected thick hero-grade hair fullness (${doc.hairConfig?.left.fullness})`
    );
    assert.ok(
      doc.hairConfig && (doc.hairConfig.backLength ?? 0) >= 0.85,
      `${presetId}: expected substantial back hair coverage (${doc.hairConfig?.backLength})`
    );
  }
});

test('female adaptation creates feminine proportions without facial hair and backfills legacy docs', () => {
  // Simulate a stripped legacy StandardHumanoid without headJaw or mouthRecess
  const legacyDoc = createDefaultCharacterDoc();
  legacyDoc.presetId = 'standardHumanoid';
  legacyDoc.headJaw = undefined;
  legacyDoc.mouthRecess = undefined;

  const miraProfile = resolveCastProfileForEntity({
    id: 'mira',
    name: 'Mira the Merchant',
    kind: 'npc',
  });
  assert.equal(miraProfile.gender, 'female');

  const adaptedFemale = adaptHumanoidDocForProfile(legacyDoc, miraProfile);
  assert.ok(adaptedFemale.headJaw && adaptedFemale.headJaw.endRadius > 0.08, 'Expected headJaw backfilled');
  assert.ok(adaptedFemale.mouthRecess?.enabled, 'Expected mouthRecess backfilled');
  assert.ok(adaptedFemale.shoulderWidth < 0.185, `Expected narrower female shoulders (${adaptedFemale.shoulderWidth})`);
  assert.ok(adaptedFemale.belly.midRadius < 0.13, `Expected trimmer female waist (${adaptedFemale.belly.midRadius})`);
  assert.equal(adaptedFemale.facialHair?.beard.style, 'none');
  assert.equal(adaptedFemale.facialHair?.mustache.style, 'none');
  assert.equal(adaptedFemale.facialHair?.sideburns.style, 'none');
  assert.equal(adaptedFemale.facialHair?.stubble.style, 'none');

  const maleProfile = resolveCastProfileForEntity({
    id: 'guard_1',
    name: 'Guard',
    kind: 'npc',
  });
  assert.equal(maleProfile.gender, 'male');
  const adaptedMale = adaptHumanoidDocForProfile(legacyDoc, maleProfile);
  assert.ok(
    adaptedFemale.shoulderWidth < adaptedMale.shoulderWidth - 0.02,
    `Expected female shoulder (${adaptedFemale.shoulderWidth}) narrower than male (${adaptedMale.shoulderWidth})`
  );
  assert.ok(
    (miraProfile.heightScale ?? 1) < (maleProfile.heightScale ?? 1),
    'Expected female heightScale slightly shorter than male'
  );
});

test('cross-template humanoid routing includes human NPCs/enemies across worlds while excluding creatures', () => {
  const humanEntities = [
    createEntity('npc', 'Garrick the Lumberjack', 0, 0),
    createEntity('npc', 'Mira the Merchant', 0, 0),
    createEntity('baddie', 'Bandit Raider', 0, 0),
    createEntity('baddie', 'Dark Forest Cultist', 0, 0),
    createEntity('npc', 'Sir Alden (Companion Knight)', 0, 0),
    createEntity('npc', 'Morgana the Bog Witch', 0, 0),
  ];
  for (const ent of humanEntities) {
    assert.equal(
      shouldUseFloatingIslandHumanoidForEntity(ent),
      true,
      `Expected ${ent.name} to route to sculpted StandardHumanoid`
    );
  }

  const creatureEntities = [
    createEntity('baddie', 'Crab', 0, 0),
    createEntity('baddie', 'Ogre Brute Warlord', 0, 0),
    createEntity('npc', 'Digby the Mole Rat', 0, 0),
    createEntity('baddie', 'Sentry Bot', 0, 0),
    createEntity('npc', 'Pigeon', 0, 0),
  ];
  for (const ent of creatureEntities) {
    assert.equal(
      shouldUseFloatingIslandHumanoidForEntity(ent),
      false,
      `Expected non-human ${ent.name} NOT to route to StandardHumanoid`
    );
  }
});

test('starter human templates default heroBody to StandardHumanoid', () => {
  for (const proj of starterProjects()) {
    assert.equal(
      proj.heroBody,
      'StandardHumanoid',
      `Expected starter project ${proj.name} heroBody to be StandardHumanoid, got ${proj.heroBody}`
    );
  }
  for (const id of ['floatingIsland', 'platformer', 'quest', 'driving', 'adventure', 'blank']) {
    const proj = projectFromTemplate(id, {
      id,
      name: id,
      symbol: 'star.fill',
      colorHex: '#38BDF8',
      blurb: 'Starter template',
    });
    assert.equal(
      proj.heroBody,
      'StandardHumanoid',
      `Expected template ${id} heroBody to be StandardHumanoid, got ${proj.heroBody}`
    );
  }
});

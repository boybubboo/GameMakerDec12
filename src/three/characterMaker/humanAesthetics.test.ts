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
import { createDefaultCharacterDoc, resolveCharacterExtras } from './defaults';
import { buildSculptedMuzzleNostrilGroup } from './faceGeometry';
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
      doc.lowerLeg.endRadius < doc.lowerLeg.midRadius,
      `${presetId}: expected sleek tapered nude ankle (end ${doc.lowerLeg.endRadius} < mid ${doc.lowerLeg.midRadius})`
    );
    assert.ok(
      doc.footScale >= 0.78 && doc.footScale <= 0.96,
      `${presetId}: expected sleek proportional bare footScale in [0.78..0.96] (${doc.footScale})`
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

test('Stylized blueprint provides gentle shoulder drape, curvy belly flow, and toggles cleanly with Realistic', async () => {
  const { applyHumanoidStyleToDoc } = await import('../characterMakerBuilder');
  const stylized = createCharacterPresetDoc('stylizedHumanoid');
  const realistic = createCharacterPresetDoc('standardHumanoid');

  assert.equal(stylized.humanoidStyle, 'stylized');
  assert.equal(realistic.humanoidStyle, 'realistic');
  assert.ok((stylized.shoulderDrape ?? 0) >= 0.75, `Stylized should have gentle shoulder drape (${stylized.shoulderDrape})`);
  assert.ok((stylized.bellyForwardCurve ?? 0) >= 0.5, `Stylized should have curvy forward belly flow (${stylized.bellyForwardCurve})`);
  assert.ok(
    stylized.shoulderWidth < realistic.shoulderWidth - 0.03,
    `Stylized shoulders (${stylized.shoulderWidth}) should be gentler/narrower than Realistic (${realistic.shoulderWidth})`
  );

  // Customize colors & wardrobe, then toggle Stylized -> Realistic -> Stylized
  stylized.hairColor = '#B91C1C';
  stylized.head.color = '#D4A582';
  stylized.wardrobe = {
    head: { source: 'library', garmentKind: 'baseballCap', tailoring: { primaryColor: '#2563EB' } },
  };
  const switchedToRealistic = applyHumanoidStyleToDoc(stylized, 'realistic');
  assert.equal(switchedToRealistic.humanoidStyle, 'realistic');
  assert.equal(switchedToRealistic.hairColor, '#B91C1C');
  assert.equal(switchedToRealistic.head.color, '#D4A582');
  assert.equal(switchedToRealistic.wardrobe?.head?.garmentKind, 'baseballCap');
  assert.ok(switchedToRealistic.shoulderWidth > stylized.shoulderWidth + 0.02);

  const switchedBack = applyHumanoidStyleToDoc(switchedToRealistic, 'stylized');
  assert.equal(switchedBack.humanoidStyle, 'stylized');
  assert.equal(switchedBack.hairColor, '#B91C1C');
  assert.equal(switchedBack.wardrobe?.head?.garmentKind, 'baseballCap');
});

test('Facial plane sculpting measurably recesses eye sockets and soft cheek valleys vs flat baseline', () => {
  const flatDoc = createCharacterPresetDoc('stylizedHumanoid');
  flatDoc.hairStyle = 'none';
  flatDoc.faceEyeSocketDepth = 0;
  flatDoc.faceCheekRecessDepth = 0;
  flatDoc.faceCheekFullness = 0;
  flatDoc.faceMouthDimension = 0;
  flatDoc.faceBrowSoftness = 0;

  const sculptedDoc = createCharacterPresetDoc('stylizedHumanoid');
  sculptedDoc.hairStyle = 'none';
  sculptedDoc.faceEyeSocketDepth = 0.85;
  sculptedDoc.faceCheekRecessDepth = 0.85;
  sculptedDoc.faceCheekFullness = 0.75;
  sculptedDoc.faceMouthDimension = 0.75;

  const measureFaceRegionZ = (doc: typeof flatDoc): { socketZ: number; cheekZ: number } => {
    const built = buildCharacterRigAndMesh(doc, 36, false, false);
    const body = built.root.getObjectByName('OrganicBodyMesh') as THREE.SkinnedMesh;
    assert.ok(body);
    const pos = body.geometry.getAttribute('position') as THREE.BufferAttribute;
    const headBone = built.bonesByName['Head'];
    assert.ok(headBone);
    built.root.updateMatrixWorld(true);
    const headWorld = new THREE.Vector3();
    headBone.getWorldPosition(headWorld);
    const headR = doc.head.midRadius;
    const eyeY = headWorld.y + doc.eyeHeight;
    const eyeX = doc.eyeSpacing;

    let socketSumZ = 0;
    let socketCount = 0;
    let cheekSumZ = 0;
    let cheekCount = 0;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      if (z <= headR * 0.4) continue;
      const dxE = (Math.abs(x) - eyeX) / (headR * 0.26);
      const dyE = (y - eyeY) / (headR * 0.20);
      if (dxE * dxE + dyE * dyE < 1) {
        socketSumZ += z;
        socketCount++;
      }
      const dxC = (Math.abs(x) - headR * 0.46) / (headR * 0.24);
      const dyC = (y - (eyeY - headR * 0.25)) / (headR * 0.20);
      if (dxC * dxC + dyC * dyC < 1) {
        cheekSumZ += z;
        cheekCount++;
      }
    }
    assert.ok(socketCount >= 4, `Expected eye socket surface vertices (got ${socketCount})`);
    assert.ok(cheekCount >= 4, `Expected cheek surface vertices (got ${cheekCount})`);
    return { socketZ: socketSumZ / socketCount, cheekZ: cheekSumZ / cheekCount };
  };

  const flat = measureFaceRegionZ(flatDoc);
  const sculpted = measureFaceRegionZ(sculptedDoc);
  assert.ok(
    sculpted.socketZ < flat.socketZ - 0.004,
    `Sculpted eye socket Z (${sculpted.socketZ.toFixed(4)}) should sit deeper than flat baseline (${flat.socketZ.toFixed(4)})`
  );
  assert.ok(
    sculpted.cheekZ - sculpted.socketZ > flat.cheekZ - flat.socketZ + 0.005,
    `Sculpted cheek-to-socket relief (${(sculpted.cheekZ - sculpted.socketZ).toFixed(4)}) should stand prouder than flat (${(flat.cheekZ - flat.socketZ).toFixed(4)})`
  );
});

test('Lower face width and curved-rectangle controls deform whole head smoothly without seams and keep ears aligned', () => {
  const realistic = createCharacterPresetDoc('standardHumanoid');
  assert.equal(realistic.faceLowerWidth ?? 0, 0);
  assert.equal(realistic.faceLowerSquareness ?? 0, 0);

  const ovalDoc = createCharacterPresetDoc('stylizedHumanoid');
  ovalDoc.hairStyle = 'none';
  ovalDoc.faceLowerWidth = 0;
  ovalDoc.faceLowerSquareness = 0;

  const wideRectDoc = createCharacterPresetDoc('stylizedHumanoid');
  wideRectDoc.hairStyle = 'none';
  wideRectDoc.faceLowerWidth = 0.72;
  wideRectDoc.faceLowerSquareness = 0.95;

  const measureHeadSlices = (doc: typeof ovalDoc) => {
    const built = buildCharacterRigAndMesh(doc, 36, false, false);
    const body = built.root.getObjectByName('OrganicBodyMesh') as THREE.SkinnedMesh;
    const leftEar = built.root.getObjectByName('SculptedLeftEar') as THREE.Mesh;
    assert.ok(body && leftEar);
    built.root.updateMatrixWorld(true);
    const pos = body.geometry.getAttribute('position') as THREE.BufferAttribute;
    const headBone = built.bonesByName['Head'];
    assert.ok(headBone);
    const headPos = new THREE.Vector3();
    headBone.getWorldPosition(headPos);
    const headR = doc.head.midRadius;

    let jawMaxX = 0;
    let midMaxX = 0;
    let templeMaxX = 0;
    for (let i = 0; i < pos.count; i++) {
      const ax = Math.abs(pos.getX(i));
      const y = pos.getY(i);
      if (y < headPos.y - headR * 0.25 && y > headPos.y - headR * 0.95) {
        if (ax > jawMaxX) jawMaxX = ax;
      } else if (y >= headPos.y - headR * 0.15 && y <= headPos.y + headR * 0.15) {
        if (ax > midMaxX) midMaxX = ax;
      } else if (y > headPos.y + headR * 0.25 && y < headPos.y + headR * 0.65) {
        if (ax > templeMaxX) templeMaxX = ax;
      }
    }
    const earWorld = new THREE.Vector3();
    leftEar.getWorldPosition(earWorld);
    return { jawMaxX, midMaxX, templeMaxX, earX: Math.abs(earWorld.x) };
  };

  const oval = measureHeadSlices(ovalDoc);
  const wideRect = measureHeadSlices(wideRectDoc);

  const jawGain = wideRect.jawMaxX - oval.jawMaxX;
  const midGain = wideRect.midMaxX - oval.midMaxX;
  const templeGain = wideRect.templeMaxX - oval.templeMaxX;

  assert.ok(jawGain > 0.03, `Expected lower jaw/cheek to widen noticeably (+${jawGain.toFixed(4)}m)`);
  assert.ok(
    midGain > 0.008 && midGain < jawGain,
    `Expected mid face to react smoothly (+${midGain.toFixed(4)}m) < jaw (+${jawGain.toFixed(4)}m)`
  );
  assert.ok(
    templeGain >= 0 && templeGain < midGain,
    `Expected monotonic smooth taper from mid (+${midGain.toFixed(4)}m) up to temples (+${templeGain.toFixed(4)}m)`
  );
  assert.ok(
    wideRect.earX > oval.earX + 0.012,
    `Expected sculpted ear (${wideRect.earX.toFixed(4)}) to stay aligned outward with widened head (${oval.earX.toFixed(4)})`
  );
});

test('faceChinFlatten levels the stylized head bottom into a horizontal soft-cornered base without breaking normals', () => {
  const realistic = createCharacterPresetDoc('standardHumanoid');
  assert.equal(realistic.faceChinFlatten ?? 0, 0);

  const roundChin = createCharacterPresetDoc('stylizedHumanoid');
  roundChin.hairStyle = 'none';
  roundChin.faceChinFlatten = 0;

  const flatChin = createCharacterPresetDoc('stylizedHumanoid');
  flatChin.hairStyle = 'none';
  flatChin.faceChinFlatten = 0.95;

  const measureChinProfile = (doc: typeof roundChin) => {
    const built = buildCharacterRigAndMesh(doc, 36, false, false);
    const body = built.root.getObjectByName('OrganicBodyMesh') as THREE.SkinnedMesh;
    const pos = body.geometry.getAttribute('position') as THREE.BufferAttribute;
    const nrm = body.geometry.getAttribute('normal') as THREE.BufferAttribute;
    const headBone = built.bonesByName['Head'];
    assert.ok(headBone && nrm);
    built.root.updateMatrixWorld(true);
    const hp = new THREE.Vector3();
    headBone.getWorldPosition(hp);

    let centerMinY = Infinity;
    let outerCornerMinY = Infinity;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const nx = nrm.getX(i);
      const ny = nrm.getY(i);
      const nz = nrm.getZ(i);
      assert.ok(Number.isFinite(nx) && Number.isFinite(ny) && Number.isFinite(nz));

      if (y > hp.y - 0.05 || y < hp.y - 0.27) continue;
      // Front-chin band clear of the slender neck stem
      if (Math.abs(x) < 0.042 && z > 0.045) {
        if (y < centerMinY) centerMinY = y;
      }
      if (Math.abs(x) >= 0.135 && Math.abs(x) <= 0.185) {
        if (y < outerCornerMinY) outerCornerMinY = y;
      }
    }
    return { centerMinY, outerCornerMinY };
  };

  const round = measureChinProfile(roundChin);
  const flat = measureChinProfile(flatChin);
  const roundDrop = round.outerCornerMinY - round.centerMinY;
  const flatDrop = flat.outerCornerMinY - flat.centerMinY;

  assert.ok(
    flat.centerMinY > round.centerMinY + 0.008,
    `Expected flattened chin center (${flat.centerMinY.toFixed(4)}) higher than round (${round.centerMinY.toFixed(4)})`
  );
  assert.ok(
    flatDrop < roundDrop - 0.015,
    `Expected flat chin center-to-corner drop (${flatDrop.toFixed(4)}) to be noticeably flatter than round (${roundDrop.toFixed(4)})`
  );
});

test('Stylized & Realistic defaults save/reset cleanly and drive internal AI blueprints and sanitization', async () => {
  const store = new Map<string, string>();
  const prevWindow = (globalThis as unknown as { window?: unknown }).window;
  (globalThis as unknown as { window: unknown }).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    },
    dispatchEvent: () => true,
  };

  try {
    const presetsMod = await import('../../utils/vaults/defaultCharacterPresets');
    const { buildContextualAiPrompts } = await import('../../ai/contextPacks');
    const { sanitizeCharacterMakerResult } = await import('../../ai/aiAppliers');

    presetsMod.resetStylizedHumanoidDefault();
    presetsMod.resetRealisticHumanoidDefault();

    const customStylized = createCharacterPresetDoc('stylizedHumanoid');
    customStylized.shoulderDrape = 0.91;
    customStylized.bellyForwardCurve = 0.77;
    customStylized.faceChinFlatten = 1.05;
    customStylized.faceLowerWidth = 0.22;
    customStylized.head.color = '#E5B494';
    presetsMod.saveStylizedHumanoidDefault(customStylized, 'My Custom Stylized Boy');

    const customRealistic = createCharacterPresetDoc('standardHumanoid');
    customRealistic.shoulderWidth = 0.235;
    customRealistic.head.color = '#C68B6B';
    presetsMod.saveRealisticHumanoidDefault(customRealistic, 'My Hero Realistic');

    assert.equal(presetsMod.hasSavedStylizedHumanoidDefault(), true);
    assert.equal(presetsMod.hasSavedRealisticHumanoidDefault(), true);

    const loadedStylized = createCharacterPresetDoc('stylizedHumanoid');
    assert.equal(loadedStylized.humanoidStyle, 'stylized');
    assert.equal(loadedStylized.faceChinFlatten, 1.05);
    assert.equal(loadedStylized.shoulderDrape, 0.91);

    const prompts = buildContextualAiPrompts({
      context: 'character',
      userRequest: 'Stylized knight with gleaming steel armor',
      snapshot: { presetId: 'stylizedHumanoid', humanoidStyle: 'stylized' },
      characterGuide: {
        humanoidStyle: 'stylized',
        archetype: 'humanoid',
        extremities: 'hands',
        surface: 'armor',
        extras: [],
      },
    });
    assert.ok(prompts.userPrompt.includes('USER SAVED STYLIZED DEFAULT'));
    assert.ok(prompts.userPrompt.includes('My Custom Stylized Boy'));
    assert.ok(prompts.userPrompt.includes('USER SAVED REALISTIC DEFAULT'));
    assert.ok(prompts.userPrompt.includes('"faceChinFlatten":1.05'));

    // AI echoes stock realistic shoulder/hip/spread numbers -> sanitizer preserves saved stylized blueprint
    const aiStylized = sanitizeCharacterMakerResult(
      {
        name: 'Sir Pip',
        summary: 'Stylized knight',
        presetId: 'stylizedHumanoid',
        humanoidStyle: 'stylized',
        shoulderWidth: 0.215,
        hipWidth: 0.125,
        legStanceWidth: 0.12,
        armSpreadDeg: 34,
        coatColor: '#94A3B8',
      },
      undefined,
      {
        humanoidStyle: 'stylized',
        archetype: 'humanoid',
        extremities: 'hands',
        surface: 'armor',
        extras: [],
      },
      'Stylized knight'
    );
    assert.equal(aiStylized.doc.presetId, 'stylizedHumanoid');
    assert.equal(aiStylized.doc.humanoidStyle, 'stylized');
    assert.ok(aiStylized.doc.shoulderWidth < 0.12, `Expected stylized shoulderWidth preserved, got ${aiStylized.doc.shoulderWidth}`);
    assert.equal(aiStylized.doc.faceChinFlatten, 1.05);
    assert.equal(aiStylized.doc.shoulderDrape, 0.91);
    assert.equal(aiStylized.doc.torso.color.toUpperCase(), '#94A3B8');

    const aiRealistic = sanitizeCharacterMakerResult(
      {
        name: 'Sir Aldric',
        summary: 'Realistic knight',
        coatColor: '#475569',
      },
      undefined,
      {
        humanoidStyle: 'realistic',
        archetype: 'humanoid',
        extremities: 'hands',
        surface: 'armor',
        extras: [],
      },
      'Realistic knight'
    );
    assert.equal(aiRealistic.doc.presetId, 'standardHumanoid');
    assert.equal(aiRealistic.doc.humanoidStyle, 'realistic');
    assert.equal(aiRealistic.doc.shoulderWidth, 0.235);

    presetsMod.resetStylizedHumanoidDefault();
    presetsMod.resetRealisticHumanoidDefault();
    assert.equal(presetsMod.hasSavedStylizedHumanoidDefault(), false);
    assert.equal(presetsMod.hasSavedRealisticHumanoidDefault(), false);
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as unknown as { window?: unknown }).window;
    } else {
      (globalThis as unknown as { window: unknown }).window = prevWindow;
    }
  }
});

test('Stylized nose & mouth remain strictly centered on X=0 and noseOffsetX shifts nose cleanly left/right', () => {
  const centeredDoc = createCharacterPresetDoc('stylizedHumanoid');
  centeredDoc.faceChinFlatten = 1.0;
  centeredDoc.faceLowerWidth = 0.4;
  centeredDoc.faceLowerSquareness = 0.85;
  centeredDoc.noseOffsetX = 0;

  const centeredRig = buildCharacterRigAndMesh(centeredDoc, 30, false, false);
  centeredRig.root.updateMatrixWorld(true);
  const noseObj = centeredRig.root.getObjectByName('CharNose');
  const mouthCavityObj = centeredRig.root.getObjectByName('Mouth3DCavityContents');
  assert.ok(noseObj, 'Expected CharNose to be built on stylizedHumanoid');
  assert.ok(mouthCavityObj, 'Expected Mouth3DCavityContents to be built on stylizedHumanoid');

  const nosePos = new THREE.Vector3();
  const mouthPos = new THREE.Vector3();
  noseObj.getWorldPosition(nosePos);
  mouthCavityObj.getWorldPosition(mouthPos);
  assert.ok(
    Math.abs(nosePos.x) < 1e-4,
    `Expected stylized nose X to be centered (<1e-4), got ${nosePos.x.toFixed(6)}`
  );
  assert.ok(
    Math.abs(mouthPos.x) < 1e-4,
    `Expected stylized mouth X to be centered (<1e-4), got ${mouthPos.x.toFixed(6)}`
  );

  const leftDoc = createCharacterPresetDoc('stylizedHumanoid');
  leftDoc.noseOffsetX = -0.025;
  const leftRig = buildCharacterRigAndMesh(leftDoc, 24, false, false);
  leftRig.root.updateMatrixWorld(true);
  const leftNose = leftRig.root.getObjectByName('CharNose');
  assert.ok(leftNose);
  const leftPos = new THREE.Vector3();
  leftNose.getWorldPosition(leftPos);
  assert.ok(leftPos.x < -0.02, `Expected noseOffsetX=-0.025 to move nose left, got ${leftPos.x.toFixed(4)}`);

  const rightDoc = createCharacterPresetDoc('stylizedHumanoid');
  rightDoc.noseOffsetX = 0.025;
  const rightRig = buildCharacterRigAndMesh(rightDoc, 24, false, false);
  rightRig.root.updateMatrixWorld(true);
  const rightNose = rightRig.root.getObjectByName('CharNose');
  assert.ok(rightNose);
  const rightPos = new THREE.Vector3();
  rightNose.getWorldPosition(rightPos);
  assert.ok(rightPos.x > 0.02, `Expected noseOffsetX=+0.025 to move nose right, got ${rightPos.x.toFixed(4)}`);
});

test('Detail texture & finish settings drive material roughness/metalness and hair strand UVs across character parts', async () => {
  const { sanitizeCharacterMakerResult } = await import('../../ai/aiAppliers');
  const { createDefaultAddonConfig } = await import('../characterMakerBuilder');
  const { createDefaultFacialHairConfig, createBeardPresetConfig } = await import(
    '../characters/facialHairBuilder'
  );
  const doc = createCharacterPresetDoc('stylizedHumanoid');
  doc.hairStyle = 'messySpiky';
  doc.addons = { ...createDefaultAddonConfig(), eyewear: 'roundGlasses' };
  doc.facialHair = {
    ...createDefaultFacialHairConfig(doc.hairColor),
    beard: createBeardPresetConfig('shortBoxed'),
  };
  doc.noseOffsetX = -0.012;
  doc.detailMaterials = {
    hair: { preset: 'glossy', roughness: 0.14, metalness: 0.08, textureGrain: 0.45 },
    body: { preset: 'matte', roughness: 0.91, metalness: 0.0, textureGrain: 0.25 },
    nose: { preset: 'metallic', roughness: 0.22, metalness: 0.88, textureGrain: 0.2 },
    eyebrows: { preset: 'matte', roughness: 0.89, metalness: 0.0, textureGrain: 0.35 },
    facialHair: { preset: 'silk', roughness: 0.27, metalness: 0.06, textureGrain: 0.5 },
    addons: { preset: 'metallic', roughness: 0.18, metalness: 0.92, textureGrain: 0.15 },
  };

  const built = buildCharacterRigAndMesh(doc, 22, false, false);

  const firstMat = (obj: THREE.Object3D | undefined): THREE.MeshStandardMaterial | undefined => {
    let found: THREE.MeshStandardMaterial | undefined;
    obj?.traverse((child) => {
      if (found) return;
      const mesh = child as THREE.Mesh;
      if (mesh.isMesh) {
        const m = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
        if (m instanceof THREE.MeshStandardMaterial) found = m;
      }
    });
    return found;
  };

  const bodyMat = firstMat(built.root.getObjectByName('OrganicBodyMesh'));
  const hairMesh = built.root.getObjectByName('CharHairMerged') as THREE.Mesh | undefined;
  const hairMat = firstMat(hairMesh);
  const noseMat = firstMat(built.root.getObjectByName('CharNose'));
  const browMat = firstMat(built.root.getObjectByName('CharEyebrow_0'));
  const fhMesh = built.root.getObjectByName('CharFacialHairStrands') as THREE.Mesh | undefined;
  const fhMat = firstMat(fhMesh);
  const addonMat = firstMat(built.root.getObjectByName('CharAddon_Eyewear'));

  assert.ok(bodyMat && hairMesh && hairMat && noseMat && browMat && fhMesh && fhMat && addonMat);
  assert.ok(Math.abs(bodyMat.roughness - 0.91) < 1e-3, `Expected body roughness 0.91, got ${bodyMat.roughness}`);
  assert.ok(Math.abs(hairMat.roughness - 0.14) < 1e-3, `Expected hair roughness 0.14, got ${hairMat.roughness}`);
  assert.ok(Math.abs(hairMat.metalness - 0.08) < 1e-3);
  assert.ok(Math.abs(noseMat.metalness - 0.88) < 1e-3, `Expected nose metalness 0.88, got ${noseMat.metalness}`);
  assert.ok(Math.abs(browMat.roughness - 0.89) < 1e-3);
  assert.ok(Math.abs(fhMat.roughness - 0.27) < 1e-3);
  assert.ok(Math.abs(addonMat.metalness - 0.92) < 1e-3);

  // Verify sculpted hair lock & facial hair UVs are populated for strand grain maps
  const checkUvSpan = (geo: THREE.BufferGeometry, label: string) => {
    const uv = geo.getAttribute('uv') as THREE.BufferAttribute | undefined;
    assert.ok(uv && uv.count > 0, `Expected UV attribute on ${label}`);
    let maxU = 0;
    let maxV = 0;
    for (let i = 0; i < uv.count; i++) {
      maxU = Math.max(maxU, uv.getX(i));
      maxV = Math.max(maxV, uv.getY(i));
    }
    assert.ok(maxU > 0.5 && maxV > 0.5, `Expected non-degenerate UVs on ${label} (maxU=${maxU}, maxV=${maxV})`);
  };
  checkUvSpan(hairMesh.geometry, 'CharHairMerged');
  checkUvSpan(fhMesh.geometry, 'CharFacialHairStrands');

  // Verify AI sanitizer preserves custom detailMaterials & noseOffsetX when modifying an existing doc
  const sanitized = sanitizeCharacterMakerResult(
    { name: 'Glossy Hair Hero', summary: 'Updated hero' },
    doc,
    undefined,
    'keep finish'
  );
  assert.equal(sanitized.doc.noseOffsetX, -0.012);
  assert.equal(sanitized.doc.detailMaterials?.hair?.preset, 'glossy');
  assert.equal(sanitized.doc.detailMaterials?.hair?.roughness, 0.14);
});

test('sculpted muzzle nostrils support recess depth, edge softness, rim puff, dimensions and species muzzles', () => {
  const baseDoc = createCharacterPresetDoc('storyHorse');
  const ext = resolveCharacterExtras(baseDoc);

  // Verify storyHorse starts with Nigel's flared muzzle and nostril configuration
  assert.equal(baseDoc.presetId, 'storyHorse');
  assert.ok(baseDoc.muzzle);
  assert.equal(baseDoc.muzzle.preset, 'horseMuzzle');
  assert.ok(baseDoc.muzzle.length >= 0.18, `Expected long horse muzzle length >= 0.18, got ${baseDoc.muzzle.length}`);
  assert.equal(baseDoc.nostrilsEnabled, true);
  assert.ok(ext.nostrilDepth >= 0.5, `Expected horse nostril depth >= 0.5, got ${ext.nostrilDepth}`);
  assert.ok(ext.nostrilRimPuff >= 0.5, `Expected horse nostril rim puff >= 0.5, got ${ext.nostrilRimPuff}`);
  assert.ok(ext.nostrilEdgeSoftness >= 0.5, `Expected horse nostril edge softness >= 0.5, got ${ext.nostrilEdgeSoftness}`);
  assert.equal(baseDoc.mouthTeethStyle, 'strips');

  // Verify other animal presets start with species-appropriate muzzles & beaks
  const rabbit = createCharacterPresetDoc('storyRabbit');
  assert.ok(rabbit.muzzle);
  assert.equal(rabbit.muzzle.preset, 'bunnySplit');
  assert.ok(rabbit.muzzle.length <= 0.08, 'Rabbit should have short muzzle');

  const squirrel = createCharacterPresetDoc('storySquirrel');
  assert.ok(squirrel.muzzle);
  assert.equal(squirrel.muzzle.preset, 'squirrelPuff');
  assert.ok(squirrel.muzzle.length <= 0.08, 'Squirrel should have short muzzle');

  const cat = createCharacterPresetDoc('storyCat');
  assert.ok(cat.muzzle);
  assert.equal(cat.muzzle.preset, 'catWhiskerPad');
  assert.ok(cat.muzzle.length <= 0.08, 'Cat should have short fat muzzle');

  const dog = createCharacterPresetDoc('storyDog');
  assert.ok(dog.muzzle);
  assert.equal(dog.muzzle.preset, 'dogSnout');
  assert.ok(dog.muzzle.length >= 0.12, 'Dog should have longer snout');

  const fox = createCharacterPresetDoc('storyFox');
  assert.ok(fox.muzzle);
  assert.equal(fox.muzzle.preset, 'foxTaper');
  assert.ok(fox.muzzle.length >= 0.13, 'Fox should have longer tapered snout');

  const bird = createCharacterPresetDoc('storyTweety');
  assert.equal(bird.beakStyle, 'songbird');

  const owl = createCharacterPresetDoc('storyOwl');
  assert.equal(owl.beakStyle, 'owl');

  // Verify 3D Geometry of buildSculptedMuzzleNostrilGroup:
  // 1. Recess pit geometry sinks into negative Z
  const horseNostril = buildSculptedMuzzleNostrilGroup(ext, 1, '#E6AC85');
  const pitMesh = horseNostril.getObjectByName('NostrilPit') as THREE.Mesh | undefined;
  assert.ok(pitMesh && pitMesh.geometry, 'Expected NostrilPit mesh with geometry');

  const pitPos = pitMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
  let minZ = 0;
  let maxZ = 0;
  for (let i = 0; i < pitPos.count; i++) {
    const z = pitPos.getZ(i);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  }
  assert.ok(minZ < -0.015, `Expected pit cavity to sink into negative Z < -0.015, got ${minZ}`);
  assert.ok(maxZ <= 1e-4, `Expected pit cavity aperture to end at Z <= 0, got ${maxZ}`);

  // 2. Fleshy rim geometry bulges into positive Z
  const rimMesh = horseNostril.getObjectByName('NostrilRim') as THREE.Mesh | undefined;
  assert.ok(rimMesh && rimMesh.geometry, 'Expected NostrilRim mesh with geometry');
  const rimPos = rimMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
  let rimMaxZ = 0;
  for (let i = 0; i < rimPos.count; i++) {
    rimMaxZ = Math.max(rimMaxZ, rimPos.getZ(i));
  }
  assert.ok(rimMaxZ > 0.003, `Expected rim to bulge into positive Z > 0.003, got ${rimMaxZ}`);

  // 3. Test rimPuff = 0 (flush nostril with no protruding rim)
  const flushExt = { ...ext, nostrilRimPuff: 0, nostrilEdgeSoftness: 0 };
  const flushNostril = buildSculptedMuzzleNostrilGroup(flushExt, 1, '#E6AC85');
  const flushRim = flushNostril.getObjectByName('NostrilRim');
  assert.equal(flushRim, undefined, 'Expected no rim mesh when rimPuff=0 and edgeSoftness=0');

  // 4. Test width and height scaling
  const wideExt = { ...ext, nostrilScaleX: 2.0, nostrilScaleY: 0.5 };
  const wideNostril = buildSculptedMuzzleNostrilGroup(wideExt, 1, '#E6AC85');
  const widePit = wideNostril.getObjectByName('NostrilPit') as THREE.Mesh;
  const wideBox = new THREE.Box3().setFromObject(widePit);
  const wideWidth = wideBox.max.x - wideBox.min.x;
  const wideHeight = wideBox.max.y - wideBox.min.y;
  assert.ok(wideWidth > wideHeight * 1.5, `Expected wide nostril (width ${wideWidth} > height ${wideHeight} * 1.5)`);

  // 5. Test half-embedded donut border width/thickness & outward crest normals
  const thickBorderExt = { ...ext, nostrilRimWidth: 1.8, nostrilRimThickness: 1.8 };
  const thinBorderExt = { ...ext, nostrilRimWidth: 0.45, nostrilRimThickness: 0.35 };
  const thickRim = buildSculptedMuzzleNostrilGroup(thickBorderExt, 1, '#E6AC85').getObjectByName('NostrilRim') as THREE.Mesh;
  const thinRim = buildSculptedMuzzleNostrilGroup(thinBorderExt, 1, '#E6AC85').getObjectByName('NostrilRim') as THREE.Mesh;
  const thickBox = new THREE.Box3().setFromObject(thickRim);
  const thinBox = new THREE.Box3().setFromObject(thinRim);
  assert.ok(
    thickBox.max.z > thinBox.max.z * 1.8,
    `Expected thick donut border to protrude more (${thickBox.max.z} > ${thinBox.max.z * 1.8})`
  );
  assert.ok(
    thickBox.max.x - thickBox.min.x > thinBox.max.x - thinBox.min.x,
    'Expected wider donut border to expand outer footprint'
  );
  const thickNorm = thickRim.geometry.getAttribute('normal') as THREE.BufferAttribute;
  const thickPos = thickRim.geometry.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < thickPos.count; i++) {
    if (thickPos.getZ(i) > 0.002) {
      assert.ok(thickNorm.getZ(i) > 0, `Expected front-facing donut crest normal at vertex ${i}`);
    }
  }

  // 6. Test carved watertight cavity in OrganicBodyMesh + full [-1, 1] pupil reach
  const fullRigDoc = createCharacterPresetDoc('storyHorse');
  fullRigDoc.pupilOffsetX = 1.0;
  fullRigDoc.pupilOffsetY = -1.0;
  const rig = buildCharacterRigAndMesh(fullRigDoc, 32);
  const bodyMesh = rig.root.getObjectByName('OrganicBodyMesh') as THREE.SkinnedMesh;
  assert.ok(bodyMesh && bodyMesh.geometry.getIndex(), 'Expected indexed OrganicBodyMesh');
  const idxArr = bodyMesh.geometry.getIndex()!.array;
  const directed = new Set<string>();
  const edgeList: Array<[number, number]> = [];
  for (let t = 0; t < idxArr.length; t += 3) {
    const a = idxArr[t], b = idxArr[t + 1], c = idxArr[t + 2];
    for (const [u, v] of [[a, b], [b, c], [c, a]] as const) {
      directed.add(`${u}_${v}`);
      edgeList.push([u, v]);
    }
  }
  const openEdges = edgeList.filter(([u, v]) => !directed.has(`${v}_${u}`)).length;
  assert.equal(openEdges, 0, `Expected 0 open directed half-edges after nostril cavity carving, got ${openEdges}`);
  const bodyVertCount = bodyMesh.geometry.getAttribute('position').count;
  for (const mAttr of bodyMesh.geometry.morphAttributes.position ?? []) {
    assert.equal(mAttr.count, bodyVertCount, `Expected morph attribute ${mAttr.name} count === ${bodyVertCount}`);
  }

  const gaze0 = rig.root.getObjectByName('CharEye_0_GazeFrame');
  assert.ok(gaze0, 'Expected CharEye_0_GazeFrame');
  assert.ok(Math.abs(gaze0.rotation.y) > 1.15, `Expected full-eye yaw reach > 1.15 rad, got ${gaze0.rotation.y}`);
  assert.ok(Math.abs(gaze0.rotation.x) > 1.1, `Expected full-eye pitch reach > 1.1 rad, got ${gaze0.rotation.x}`);
});




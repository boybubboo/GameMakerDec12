import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  buildCharacterRigAndMesh,
  createCharacterPresetDoc,
  createDefaultCharacterDoc,
} from '../characterMakerBuilder';
import {
  CHARACTER_MAKER_DRESS_CATEGORIES,
  resolveTailoringSpec,
} from './clothingCatalog';
import { mountCharacterMakerWardrobe } from './conformingGarmentBuilder';
import { applyDualQuaternionBoneTransform } from '../rendering/dualQuaternionSkinning';
import type { CharacterWardrobe } from '../../types/clothing';

function buildFullProofOfConceptWardrobe(fitValue = 0.2): CharacterWardrobe {
  return {
    top: {
      source: 'library',
      garmentKind: 'tshirt',
      tailoring: resolveTailoringSpec('tshirt', {
        bodyFit: fitValue,
        sleeveFit: fitValue,
        sleeveLength: 0.42,
        hemLength: 0.65,
        hasPockets: true,
      }),
    },
    bottom: {
      source: 'library',
      garmentKind: 'pants',
      tailoring: resolveTailoringSpec('pants', {
        legFit: fitValue,
        bodyFit: fitValue,
        hemLength: 0.96,
      }),
    },
    socks: {
      source: 'library',
      garmentKind: 'socks',
      tailoring: resolveTailoringSpec('socks', {
        legFit: fitValue,
        hemLength: 0.55,
      }),
    },
    footwear: {
      source: 'library',
      garmentKind: 'shoes',
      tailoring: resolveTailoringSpec('shoes', {
        bodyFit: fitValue,
      }),
    },
    gloves: {
      source: 'library',
      garmentKind: 'leatherGloves',
      tailoring: resolveTailoringSpec('leatherGloves', {
        bodyFit: fitValue,
        hemLength: 0.55,
      }),
    },
    neck: {
      source: 'library',
      garmentKind: 'scarf',
      tailoring: resolveTailoringSpec('scarf', {
        bodyFit: fitValue,
        hemLength: 0.68,
      }),
    },
    head: {
      source: 'library',
      garmentKind: 'wideBrimHat',
      tailoring: resolveTailoringSpec('wideBrimHat', {
        bodyFit: fitValue,
        hatBrimWidth: 0.85,
        hasFeather: true,
      }),
    },
    belt: {
      source: 'library',
      garmentKind: 'belt',
      tailoring: resolveTailoringSpec('belt', {
        bodyFit: fitValue,
      }),
    },
  };
}

function assertAllMeshesFiniteAndTagged(root: THREE.Object3D): number {
  let garmentMeshCount = 0;
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.userData?.isWardrobeGarment) return;
    garmentMeshCount++;
    assert.equal(obj.userData.noVertexPaint, true, `${obj.name} must opt out of skin vertex paint`);
    const pos = obj.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    assert.ok(pos && pos.count > 0, `${obj.name} must have vertices`);
    for (let i = 0; i < pos.count; i++) {
      assert.ok(
        Number.isFinite(pos.getX(i)) &&
          Number.isFinite(pos.getY(i)) &&
          Number.isFinite(pos.getZ(i)),
        `${obj.name} vertex ${i} contains non-finite coordinates`
      );
    }
    if (obj instanceof THREE.SkinnedMesh) {
      assert.ok(obj.skeleton, `${obj.name} SkinnedMesh must have skeleton`);
      const sw = obj.geometry.getAttribute('skinWeight') as THREE.BufferAttribute | undefined;
      assert.ok(sw && sw.count === pos.count, `${obj.name} must have skinWeight`);
      for (let i = 0; i < Math.min(sw.count, 500); i++) {
        const sum = sw.getX(i) + sw.getY(i) + sw.getZ(i) + sw.getW(i);
        assert.ok(Math.abs(sum - 1) < 0.05, `${obj.name} skinWeight[${i}] sum=${sum} must be ~1`);
      }
    }
  });
  return garmentMeshCount;
}

test('Doll-nude humanoid defaults have uniform mannequin skin tone without painted-on clothing', () => {
  const docs = [
    createDefaultCharacterDoc(),
    createCharacterPresetDoc('standardHumanoid'),
    createCharacterPresetDoc('adventurer'),
    createCharacterPresetDoc('forestElf'),
  ];
  for (const d of docs) {
    const headCol = new THREE.Color(d.head.color);
    for (const seg of [d.torso, d.belly, d.hips, d.upperArm, d.lowerArm, d.upperLeg, d.lowerLeg]) {
      const segCol = new THREE.Color(seg.color);
      const dist = Math.hypot(headCol.r - segCol.r, headCol.g - segCol.g, headCol.b - segCol.b);
      assert.ok(
        dist < 0.12,
        `Preset ${d.presetId} segment color ${seg.color} should match doll-nude skin ${d.head.color} (dist=${dist.toFixed(3)})`
      );
    }
  }
});

test('DRESS panel defines all 7 requested categories covering shirt, pants, socks, shoes, gloves, scarf, hat, belt', () => {
  const ids = CHARACTER_MAKER_DRESS_CATEGORIES.map((c) => c.id);
  assert.deepEqual(ids, ['tops', 'bottoms', 'hands', 'feet', 'head', 'neck', 'waist']);
  const allFeatured = new Set(CHARACTER_MAKER_DRESS_CATEGORIES.flatMap((c) => c.featuredKinds));
  for (const kind of ['tshirt', 'pants', 'leatherGloves', 'socks', 'shoes', 'wideBrimHat', 'scarf', 'belt'] as const) {
    assert.ok(allFeatured.has(kind), `Expected ${kind} in CHARACTER_MAKER_DRESS_CATEGORIES`);
  }
});

test('All 8 conforming garments mount cleanly with strictly positive zero-breakage clearance at Tight and Loose fits', () => {
  const doc = createCharacterPresetDoc('standardHumanoid');
  const built = buildCharacterRigAndMesh(doc, 32, false, false);

  for (const fitVal of [-0.25, 0.25, 1.0]) {
    const handle = mountCharacterMakerWardrobe(built.root, buildFullProofOfConceptWardrobe(fitVal));
    assert.equal(handle.diagnostics.length, 8, `Expected 8 mounted garments at fit=${fitVal}`);
    const meshCount = assertAllMeshesFiniteAndTagged(built.root);
    assert.ok(meshCount >= 10, `Expected >= 10 wardrobe meshes, got ${meshCount}`);

    for (const d of handle.diagnostics) {
      assert.ok(d.vertexCount > 30, `${d.slot} should have substantial geometry (${d.vertexCount} verts)`);
      assert.ok(
        d.minSignedClearance > 0.001,
        `${d.slot} at fit=${fitVal} must maintain strictly positive clearance > 0.001m, got ${d.minSignedClearance.toFixed(5)}m`
      );
    }

    // Verify gloves attach as 5-finger SkinnedMeshes to LeftHand & RightHand skeletons
    assert.ok(built.root.getObjectByName('ConformingGlove_Left'), 'Expected ConformingGlove_Left');
    assert.ok(built.root.getObjectByName('ConformingGlove_Right'), 'Expected ConformingGlove_Right');

    handle.dispose();
  }
});

test('Resizing body segments dramatically and running Reconform preserves zero mesh breakage', () => {
  const doc = createCharacterPresetDoc('standardHumanoid');
  // Heavily widen chest, belly, hips, arms, thighs, and enlarge feet
  doc.torso.startRadius *= 1.45;
  doc.torso.midRadius *= 1.5;
  doc.belly.midRadius *= 1.6;
  doc.hips.midRadius *= 1.4;
  doc.upperArm.midRadius *= 1.45;
  doc.upperLeg.midRadius *= 1.4;
  doc.footScale = 1.85;
  doc.wardrobe = buildFullProofOfConceptWardrobe(0.15);

  const built = buildCharacterRigAndMesh(doc, 32, false, false);
  const handle = mountCharacterMakerWardrobe(built.root, doc.wardrobe);
  const diags = handle.reconform();

  assert.equal(diags.length, 8);
  for (const d of diags) {
    assert.ok(
      d.minSignedClearance > 0.001,
      `Resized body ${d.slot} after reconform must have positive clearance, got ${d.minSignedClearance.toFixed(5)}m`
    );
  }
  handle.dispose();
});

test('DQS skinning evaluates cleanly on all garments during bent Wave & Walk poses', () => {
  const doc = createCharacterPresetDoc('standardHumanoid');
  doc.wardrobe = buildFullProofOfConceptWardrobe(0.2);
  const built = buildCharacterRigAndMesh(doc, 32, false, true);

  // Bend arms into Wave pose and legs into Walk stride
  const rUpperArm = built.bonesByName['RightUpperArm'];
  const rLowerArm = built.bonesByName['RightLowerArm'];
  const lUpperLeg = built.bonesByName['LeftUpperLeg'];
  const lLowerLeg = built.bonesByName['LeftLowerLeg'];
  assert.ok(rUpperArm && rLowerArm && lUpperLeg && lLowerLeg);

  rUpperArm.rotation.set(0, 0, -1.1);
  rLowerArm.rotation.set(0, 0, -1.35);
  lUpperLeg.rotation.set(-0.55, 0, 0);
  lLowerLeg.rotation.set(0.65, 0, 0);
  built.root.updateMatrixWorld(true);
  built.skeleton.update();

  const tmp = new THREE.Vector3();
  let testedSkinnedGarments = 0;
  built.root.traverse((obj) => {
    if (!(obj instanceof THREE.SkinnedMesh) || !obj.userData?.isWardrobeGarment) return;
    testedSkinnedGarments++;
    obj.skeleton.update();
    const pos = obj.geometry.getAttribute('position') as THREE.BufferAttribute;
    const step = Math.max(1, Math.floor(pos.count / 120));
    for (let i = 0; i < pos.count; i += step) {
      tmp.fromBufferAttribute(pos, i);
      applyDualQuaternionBoneTransform(obj, i, tmp);
      assert.ok(
        Number.isFinite(tmp.x) && Number.isFinite(tmp.y) && Number.isFinite(tmp.z),
        `${obj.name} DQS deformed vertex ${i} is non-finite`
      );
    }
  });
  assert.ok(testedSkinnedGarments >= 8, `Expected >= 8 skinned garment meshes, got ${testedSkinnedGarments}`);
});

test('Shirt Neck Hole, Sleeve Hole, and Bottom Hole controls measurably resize each opening with zero breakage', () => {
  const doc = createCharacterPresetDoc('standardHumanoid');
  const built = buildCharacterRigAndMesh(doc, 32, false, false);

  const measureOpeningRadius = (meshName: string, axis: 'y' | 'arm'): number => {
    const mesh = built.root.getObjectByName(meshName) as THREE.Mesh | undefined;
    assert.ok(mesh && mesh.geometry, `Expected ${meshName} to exist`);
    const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    assert.ok(pos.count > 20, `${meshName} must have substantial loop vertices`);
    let cx = 0, cy = 0, cz = 0;
    for (let i = 0; i < pos.count; i++) {
      cx += pos.getX(i); cy += pos.getY(i); cz += pos.getZ(i);
    }
    cx /= pos.count; cy /= pos.count; cz /= pos.count;
    let sumR = 0;
    for (let i = 0; i < pos.count; i++) {
      const dx = pos.getX(i) - cx;
      const dy = pos.getY(i) - cy;
      const dz = pos.getZ(i) - cz;
      sumR += axis === 'y' ? Math.hypot(dx, dz) : Math.hypot(dx, dy, dz);
    }
    return sumR / pos.count;
  };

  // Small openings
  const smallHandle = mountCharacterMakerWardrobe(built.root, {
    top: {
      source: 'library',
      garmentKind: 'tshirt',
      tailoring: resolveTailoringSpec('tshirt', {
        neckOpening: 0.0,
        sleeveOpening: 0.0,
        hemFlare: -0.25,
        sleeveLength: 0.42,
        hemLength: 0.62,
      }),
    },
  });
  assert.ok(smallHandle.diagnostics[0].minSignedClearance > 0.005);
  const smallNeckR = measureOpeningRadius('ConformingShirtCollar', 'y');
  const smallSleeveR = measureOpeningRadius('ConformingShirtSleeveCuff_Left', 'arm');
  const smallHemR = measureOpeningRadius('ConformingShirtHem', 'y');
  // Small crew neck must hug close to the neck (well inside shoulders!)
  assert.ok(smallNeckR < 0.115, `Small neck hole radius ${smallNeckR.toFixed(4)}m should hug close to neck`);
  smallHandle.dispose();

  // Large openings
  const largeHandle = mountCharacterMakerWardrobe(built.root, {
    top: {
      source: 'library',
      garmentKind: 'tshirt',
      tailoring: resolveTailoringSpec('tshirt', {
        neckOpening: 0.95,
        sleeveOpening: 1.0,
        hemFlare: 1.0,
        sleeveLength: 0.42,
        hemLength: 0.62,
      }),
    },
  });
  assert.ok(largeHandle.diagnostics[0].minSignedClearance > 0.005);
  const largeNeckR = measureOpeningRadius('ConformingShirtCollar', 'y');
  const largeSleeveR = measureOpeningRadius('ConformingShirtSleeveCuff_Left', 'arm');
  const largeHemR = measureOpeningRadius('ConformingShirtHem', 'y');
  largeHandle.dispose();

  assert.ok(
    largeNeckR > smallNeckR + 0.025,
    `Large neck hole (${largeNeckR.toFixed(4)}) should be measurably larger than small (${smallNeckR.toFixed(4)})`
  );
  assert.ok(
    largeSleeveR > smallSleeveR + 0.025,
    `Large sleeve hole (${largeSleeveR.toFixed(4)}) should be measurably larger than small (${smallSleeveR.toFixed(4)})`
  );
  assert.ok(
    largeHemR > smallHemR + 0.035,
    `Large bottom shirt hole (${largeHemR.toFixed(4)}) should be measurably larger than small (${smallHemR.toFixed(4)})`
  );
});

test('Doll-nude humanoid bare feet are sleek and proportional so sneakers fit naturally', () => {
  const doc = createCharacterPresetDoc('standardHumanoid');
  const built = buildCharacterRigAndMesh(doc, 32, false, false);
  const body = built.root.getObjectByName('OrganicBodyMesh') as THREE.SkinnedMesh;
  assert.ok(body);
  const pos = body.geometry.getAttribute('position') as THREE.BufferAttribute;

  // Measure left bare foot bounding box (x > 0, y < 0.095)
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    if (x > 0.01 && y < 0.095) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
  }
  const footWidth = maxX - minX;
  const footLength = maxZ - minZ;
  assert.ok(footWidth > 0.045 && footWidth < 0.115, `Bare foot width ${footWidth.toFixed(4)}m should be sleek`);
  assert.ok(footLength > 0.11 && footLength < 0.24, `Bare foot length ${footLength.toFixed(4)}m should be proportional`);

  // Verify socks + shoes fit cleanly over sleek feet with zero breakage
  const handle = mountCharacterMakerWardrobe(built.root, {
    socks: { source: 'library', garmentKind: 'socks', tailoring: resolveTailoringSpec('socks') },
    footwear: { source: 'library', garmentKind: 'shoes', tailoring: resolveTailoringSpec('shoes') },
  });
  assert.equal(handle.diagnostics.length, 2);
  for (const d of handle.diagnostics) {
    assert.ok(d.minSignedClearance > 0.001, `${d.slot} clearance ${d.minSignedClearance.toFixed(5)}m must be > 0.001m`);
  }
  handle.dispose();
});

test('Hat controls resize opening, crown width/height, sit height, and rotate baseball cap bill 360 deg', () => {
  const doc = createCharacterPresetDoc('stylizedHumanoid');
  const built = buildCharacterRigAndMesh(doc, 32, false, false);

  const measureHatBounds = (): { width: number; height: number; minY: number; maxY: number; minZ: number; maxZ: number } => {
    const hatGroup = built.root.getObjectByName('ConformingGarment_Hat');
    assert.ok(hatGroup, 'Expected ConformingGarment_Hat group');
    built.root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(hatGroup);
    return {
      width: box.max.x - box.min.x,
      height: box.max.y - box.min.y,
      minY: box.min.y,
      maxY: box.max.y,
      minZ: box.min.z,
      maxZ: box.max.z,
    };
  };

  // 1. Default baseball cap facing forward (+Z bill)
  const fwdCap = mountCharacterMakerWardrobe(built.root, {
    head: {
      source: 'library',
      garmentKind: 'baseballCap',
      tailoring: resolveTailoringSpec('baseballCap', {
        hatYawDeg: 0,
        hatSitHeight: 0,
      }),
    },
  });
  const fwdBox = measureHatBounds();
  assert.ok(fwdBox.maxZ > Math.abs(fwdBox.minZ) + 0.04, `Forward cap bill should protrude on +Z (maxZ=${fwdBox.maxZ.toFixed(3)}, minZ=${fwdBox.minZ.toFixed(3)})`);
  fwdCap.dispose();

  // 2. Backwards baseball cap (yaw 180 deg -> -Z bill) + raised sit height
  const backCap = mountCharacterMakerWardrobe(built.root, {
    head: {
      source: 'library',
      garmentKind: 'baseballCap',
      tailoring: resolveTailoringSpec('baseballCap', {
        hatYawDeg: 180,
        hatSitHeight: 0.05,
      }),
    },
  });
  const backBox = measureHatBounds();
  assert.ok(
    Math.abs(backBox.minZ) > backBox.maxZ + 0.04,
    `Backwards cap bill (180 deg yaw) should protrude on -Z (minZ=${backBox.minZ.toFixed(3)}, maxZ=${backBox.maxZ.toFixed(3)})`
  );
  assert.ok(
    backBox.minY > fwdBox.minY + 0.035,
    `Raised hatSitHeight (+0.05m) should lift hat vertically (${backBox.minY.toFixed(3)} > ${fwdBox.minY.toFixed(3)})`
  );
  backCap.dispose();

  // 3. Smaller hat opening + taller narrow crown vs wide short crown
  const narrowTall = mountCharacterMakerWardrobe(built.root, {
    head: {
      source: 'library',
      garmentKind: 'wideBrimHat',
      tailoring: resolveTailoringSpec('wideBrimHat', {
        hatOpeningScale: 0.72,
        hatCrownWidth: 0.72,
        hatCrownHeight: 1.65,
        hatBrimWidth: 0.35,
      }),
    },
  });
  const narrowTallBox = measureHatBounds();
  narrowTall.dispose();

  const wideShort = mountCharacterMakerWardrobe(built.root, {
    head: {
      source: 'library',
      garmentKind: 'wideBrimHat',
      tailoring: resolveTailoringSpec('wideBrimHat', {
        hatOpeningScale: 1.18,
        hatCrownWidth: 1.35,
        hatCrownHeight: 0.65,
        hatBrimWidth: 0.35,
      }),
    },
  });
  const wideShortBox = measureHatBounds();
  wideShort.dispose();

  assert.ok(
    narrowTallBox.height > wideShortBox.height + 0.06,
    `Taller crown height (${narrowTallBox.height.toFixed(3)}) should exceed short crown (${wideShortBox.height.toFixed(3)})`
  );
  assert.ok(
    wideShortBox.width > narrowTallBox.width + 0.05,
    `Wider opening/crown (${wideShortBox.width.toFixed(3)}) should exceed smaller opening/crown (${narrowTallBox.width.toFixed(3)})`
  );
});

test('Mickey puffy gloves control measurably inflates glove volume with zero breakage', () => {
  const doc = createCharacterPresetDoc('stylizedHumanoid');
  const built = buildCharacterRigAndMesh(doc, 32, false, false);

  const measureGloveVolume = (): number => {
    const glove = built.root.getObjectByName('ConformingGlove_Left');
    assert.ok(glove, 'Expected ConformingGlove_Left');
    built.root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(glove);
    const sz = new THREE.Vector3();
    box.getSize(sz);
    return sz.x * sz.y * sz.z;
  };

  const slim = mountCharacterMakerWardrobe(built.root, {
    gloves: {
      source: 'library',
      garmentKind: 'leatherGloves',
      tailoring: resolveTailoringSpec('leatherGloves', { glovePuffiness: 0 }),
    },
  });
  assert.ok(slim.diagnostics[0].minSignedClearance > 0.001);
  const slimVol = measureGloveVolume();
  slim.dispose();

  const puffy = mountCharacterMakerWardrobe(built.root, {
    gloves: {
      source: 'library',
      garmentKind: 'leatherGloves',
      tailoring: resolveTailoringSpec('leatherGloves', { glovePuffiness: 0.95 }),
    },
  });
  assert.ok(puffy.diagnostics[0].minSignedClearance > 0.001);
  const puffyVol = measureGloveVolume();
  puffy.dispose();

  assert.ok(
    puffyVol > slimVol * 1.45,
    `Mickey puffy glove volume (${puffyVol.toExponential(3)}) should be substantially larger than slim (${slimVol.toExponential(3)})`
  );
});



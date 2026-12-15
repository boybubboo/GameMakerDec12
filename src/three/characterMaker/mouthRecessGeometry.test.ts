import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import type { CharacterMouthTeethMode, CharacterMouthTongueStyle } from '../../types/maker';
import {
  buildCharacterRigAndMesh,
  createCharacterPresetDoc,
  createDefaultMouthRecessConfig,
  createDefaultMouthTeethConfig,
  createDefaultMouthTongueConfig,
} from '../characterMakerBuilder';
import { MOUTH_CAVITY_SEAM_ZONE } from './mouthRecessGeometry';
import { NOSTRIL_CAVITY_SEAM_ZONE } from './nostrilRecessGeometry';

function assertClosedIndexedGeometry(geo: THREE.BufferGeometry, label: string, checkSkin = false): void {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const norm = geo.getAttribute('normal') as THREE.BufferAttribute;
  const skinW = geo.getAttribute('skinWeight') as THREE.BufferAttribute | undefined;
  const idx = geo.getIndex();
  assert.ok(idx, `${label}: geometry must be indexed`);
  assert.ok(pos && norm, `${label}: geometry must have positions & normals`);

  for (let i = 0; i < pos.count; i++) {
    assert.ok(Number.isFinite(pos.getX(i)) && Number.isFinite(pos.getY(i)) && Number.isFinite(pos.getZ(i)), `${label}: NaN position at ${i}`);
    assert.ok(Number.isFinite(norm.getX(i)) && Number.isFinite(norm.getY(i)) && Number.isFinite(norm.getZ(i)), `${label}: NaN normal at ${i}`);
    const nl = Math.hypot(norm.getX(i), norm.getY(i), norm.getZ(i));
    assert.ok(nl > 0.85 && nl < 1.15, `${label}: non-unit normal (${nl}) at ${i}`);
    if (checkSkin && skinW) {
      const wSum = skinW.getX(i) + skinW.getY(i) + skinW.getZ(i) + skinW.getW(i);
      assert.ok(Math.abs(wSum - 1) < 0.02, `${label}: skin weight sum ${wSum} at ${i}`);
    }
  }

  const directed = new Set<string>();
  const triCount = Math.floor(idx.count / 3);
  for (let t = 0; t < triCount; t++) {
    const a = idx.getX(t * 3);
    const b = idx.getX(t * 3 + 1);
    const c = idx.getX(t * 3 + 2);
    assert.ok(a !== b && b !== c && a !== c, `${label}: degenerate tri at ${t}`);
    directed.add(`${a}_${b}`);
    directed.add(`${b}_${c}`);
    directed.add(`${c}_${a}`);
  }

  let openHalfEdges = 0;
  directed.forEach((k) => {
    const sep = k.indexOf('_');
    const a = k.slice(0, sep);
    const b = k.slice(sep + 1);
    if (!directed.has(`${b}_${a}`)) {
      openHalfEdges++;
    }
  });
  assert.equal(openHalfEdges, 0, `${label}: expected 0 open boundary edges (100% watertight), got ${openHalfEdges}`);
}

test('3D smiling semi-circle mouth recess carves watertight cavity on human & animal characters at res 32 and 56', () => {
  const cases = [
    { preset: 'adventurer' as const, res: 32 },
    { preset: 'adventurer' as const, res: 56 },
    { preset: 'storyHorse' as const, res: 36 },
    { preset: 'storyRabbit' as const, res: 36 },
    { preset: 'storyFox' as const, res: 36 },
  ];

  for (const c of cases) {
    const doc = createCharacterPresetDoc(c.preset);
    doc.mouthRecess = {
      ...createDefaultMouthRecessConfig(),
      enabled: true,
      width: 0.048,
      height: 0.036,
      depth: 0.044,
      smileCurve: 0.007,
    };

    const built = buildCharacterRigAndMesh(doc, c.res, true);
    const label = `${c.preset}@${c.res}`;
    assertClosedIndexedGeometry(built.skinnedMesh.geometry, label, true);

    assert.ok(built.partWeights && built.partWeights.length === built.vertexCount * 15, `${label}: partWeights size mismatch`);
    assert.ok(built.seamZones && built.seamZones.length === built.vertexCount, `${label}: seamZones size mismatch`);
    assert.ok(built.seamGaps && built.seamGaps.length === built.vertexCount, `${label}: seamGaps size mismatch`);

    const pos = built.skinnedMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    let cavityCount = 0;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < built.vertexCount; i++) {
      if (built.seamZones![i] === MOUTH_CAVITY_SEAM_ZONE) {
        cavityCount++;
        const z = pos.getZ(i);
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
      }
    }
    assert.ok(cavityCount >= 200, `${label}: expected >=200 sculpted cavity vertices, got ${cavityCount}`);
    const hollowDepth = maxZ - minZ;
    assert.ok(hollowDepth >= 0.015, `${label}: expected genuine hollowed depth >= 1.5cm, got ${(hollowDepth * 100).toFixed(2)}cm`);

    // Legacy 2D CharMouth should NOT be attached when 3D recess is active
    let foundCharMouth = false;
    built.root.traverse((obj) => {
      if (obj.name === 'CharMouth') foundCharMouth = true;
    });
    assert.equal(foundCharMouth, false, `${label}: CharMouth 2D sticker should be suppressed`);
  }
});

test('3D Tongue and Teeth build watertight geometries across all shape styles and respond to size & placement controls', () => {
  const tongueStyles: CharacterMouthTongueStyle[] = ['rounded', 'pointed', 'wideFlat', 'cleft', 'longBlep'];
  const teethStyles: CharacterMouthTeethMode[] = ['roundedTeeth', 'smoothArch', 'pointedTeeth', 'buck', 'fangs', 'tusks'];

  for (let i = 0; i < Math.max(tongueStyles.length, teethStyles.length); i++) {
    const tStyle = tongueStyles[i % tongueStyles.length];
    const kStyle = teethStyles[i % teethStyles.length];
    const doc = createCharacterPresetDoc(i % 2 === 0 ? 'adventurer' : 'storyFox');
    doc.mouthRecess = {
      ...createDefaultMouthRecessConfig(),
      enabled: true,
      tongue: {
        ...createDefaultMouthTongueConfig(),
        enabled: true,
        style: tStyle,
        width: 0.9,
        length: 1.05,
        thickness: 1.1,
      },
      teeth: {
        ...createDefaultMouthTeethConfig(),
        enabled: true,
        style: kStyle,
        archMode: 'both',
        toothCount: 6,
      },
    };

    const built = buildCharacterRigAndMesh(doc, 32, false);
    const contents = built.bonesByName.Head.getObjectByName('Mouth3DCavityContents');
    assert.ok(contents, `${tStyle}/${kStyle}: expected Mouth3DCavityContents under Head bone`);

    const tongueMesh = contents.getObjectByName('Mouth3DTongue') as THREE.Mesh | undefined;
    assert.ok(tongueMesh, `${tStyle}: expected Mouth3DTongue mesh`);
    assertClosedIndexedGeometry(tongueMesh.geometry, `tongue-${tStyle}`);

    const upperTeeth = contents.getObjectByName('Mouth3DUpperTeeth') as THREE.Mesh | undefined;
    const lowerTeeth = contents.getObjectByName('Mouth3DLowerTeeth') as THREE.Mesh | undefined;
    assert.ok(upperTeeth, `${kStyle}: expected Mouth3DUpperTeeth mesh`);
    assert.ok(lowerTeeth, `${kStyle}: expected Mouth3DLowerTeeth mesh`);
    assertClosedIndexedGeometry(upperTeeth.geometry, `upperTeeth-${kStyle}`);
    assertClosedIndexedGeometry(lowerTeeth.geometry, `lowerTeeth-${kStyle}`);
  }

  // Verify size, placement, and jawGap changes measurably transform Tongue & Teeth
  const baseDoc = createCharacterPresetDoc('adventurer');
  baseDoc.mouthRecess = {
    ...createDefaultMouthRecessConfig(),
    enabled: true,
    tongue: { ...createDefaultMouthTongueConfig(), enabled: true, width: 0.6, offsetZ: 0, offsetX: 0 },
    teeth: { ...createDefaultMouthTeethConfig(), enabled: true, archMode: 'both', heightScale: 0.7, jawGap: 0, offsetZ: 0 },
  };
  const movedDoc = createCharacterPresetDoc('adventurer');
  movedDoc.mouthRecess = {
    ...createDefaultMouthRecessConfig(),
    enabled: true,
    tongue: { ...createDefaultMouthTongueConfig(), enabled: true, width: 1.25, offsetZ: 0.025, offsetX: 0.014 },
    teeth: { ...createDefaultMouthTeethConfig(), enabled: true, archMode: 'both', heightScale: 1.5, jawGap: 0.016, offsetZ: 0.012 },
  };

  const baseBuilt = buildCharacterRigAndMesh(baseDoc, 32, false);
  const movedBuilt = buildCharacterRigAndMesh(movedDoc, 32, false);

  const baseTongue = baseBuilt.bonesByName.Head.getObjectByName('Mouth3DTongue') as THREE.Mesh;
  const movedTongue = movedBuilt.bonesByName.Head.getObjectByName('Mouth3DTongue') as THREE.Mesh;
  const baseTongueBox = baseTongue.geometry.boundingBox!;
  const movedTongueBox = movedTongue.geometry.boundingBox!;
  assert.ok(
    movedTongueBox.max.x - movedTongueBox.min.x > (baseTongueBox.max.x - baseTongueBox.min.x) * 1.6,
    'Tongue width slider must widen 3D tongue mesh'
  );
  assert.ok(movedTongue.position.x > baseTongue.position.x + 0.01, 'Tongue offsetX must move tongue');
  assert.ok(movedTongue.position.z > baseTongue.position.z + 0.02, 'Tongue offsetZ must push tongue outward');

  const baseTeethGroup = baseBuilt.bonesByName.Head.getObjectByName('Mouth3DTeeth')!;
  const movedTeethGroup = movedBuilt.bonesByName.Head.getObjectByName('Mouth3DTeeth')!;
  assert.ok(movedTeethGroup.position.z > baseTeethGroup.position.z + 0.01, 'Teeth offsetZ must shift teeth depth');

  const baseUpper = baseTeethGroup.getObjectByName('Mouth3DUpperTeeth') as THREE.Mesh;
  const movedUpper = movedTeethGroup.getObjectByName('Mouth3DUpperTeeth') as THREE.Mesh;
  assert.ok(movedUpper.position.y > baseUpper.position.y + 0.005, 'Teeth jawGap must separate upper/lower rows');
  const baseUpperH = baseUpper.geometry.boundingBox!.max.y - baseUpper.geometry.boundingBox!.min.y;
  const movedUpperH = movedUpper.geometry.boundingBox!.max.y - movedUpper.geometry.boundingBox!.min.y;
  assert.ok(movedUpperH > baseUpperH * 1.6, 'Teeth heightScale must lengthen 3D teeth crowns');
});

test('storyHorse has crisp localized beige muzzle pad, furry chestnut bridge, and watertight side-cutting mouth recess with wrapped teeth morphs', () => {
  const doc = createCharacterPresetDoc('storyHorse');
  assert.ok((doc.mouthRecess?.sideWrapRadius ?? 0) > 0.03, 'storyHorse must configure cylindrical mouth sideWrapRadius');

  const built = buildCharacterRigAndMesh(doc, 40, true);
  assertClosedIndexedGeometry(built.skinnedMesh.geometry, 'storyHorse-default@40', true);

  const pos = built.skinnedMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
  const col = built.skinnedMesh.geometry.getAttribute('color') as THREE.BufferAttribute;
  const fur = built.skinnedMesh.geometry.getAttribute('aFurCover') as THREE.BufferAttribute | undefined;
  assert.ok(fur, 'storyHorse must include aFurCover attribute');
  const zones = built.seamZones!;

  // 1. Mouth cavity wraps cleanly around both left & right muzzle flanks
  let cavMinX = Infinity;
  let cavMaxX = -Infinity;
  let cavFrontMaxZ = -Infinity;
  let cavCornerMinZ = Infinity;
  for (let i = 0; i < built.vertexCount; i++) {
    if (zones[i] !== MOUTH_CAVITY_SEAM_ZONE) continue;
    const x = pos.getX(i);
    const z = pos.getZ(i);
    cavMinX = Math.min(cavMinX, x);
    cavMaxX = Math.max(cavMaxX, x);
    if (Math.abs(x) < 0.02 && z > cavFrontMaxZ) cavFrontMaxZ = z;
    if (Math.abs(x) > 0.065 && z < cavCornerMinZ) cavCornerMinZ = z;
  }
  assert.ok(cavMinX <= -0.065 && cavMaxX >= 0.065, `Expected wide side-wrapping mouth cavity X span, got [${cavMinX}, ${cavMaxX}]`);
  assert.ok(
    cavFrontMaxZ - cavCornerMinZ >= 0.025,
    `Expected mouth corners to wrap >= 2.5cm backward along snout flanks, got ${(cavFrontMaxZ - cavCornerMinZ).toFixed(4)}`
  );

  // 2. Crisp separation: chestnut nasal bridge (zone 98) retains fur & chestnut coat, while front muzzle tip (zone 103) is bare beige skin
  let bridgeFurSum = 0;
  let bridgeCnt = 0;
  let padFurSum = 0;
  let padCnt = 0;
  let tipBeigeCnt = 0;
  let tipTotalCnt = 0;
  for (let i = 0; i < built.vertexCount; i++) {
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (zones[i] === 98 && y > 1.45 && z > 0.16 && z < 0.25) {
      bridgeCnt++;
      bridgeFurSum += fur.getX(i);
    }
    if (zones[i] === 103) {
      padCnt++;
      padFurSum += fur.getX(i);
    }
    if (z > 0.334 && zones[i] !== MOUTH_CAVITY_SEAM_ZONE && zones[i] !== NOSTRIL_CAVITY_SEAM_ZONE && y > 1.38) {
      tipTotalCnt++;
      if (col.getY(i) > 0.25) tipBeigeCnt++;
    }
  }
  assert.ok(bridgeCnt >= 10, `Expected chestnut bridge vertices, got ${bridgeCnt}`);
  assert.ok(bridgeFurSum / bridgeCnt > 0.85, 'Expected chestnut nasal bridge to retain face coat fur');
  assert.ok(padCnt >= 150, `Expected bare beige muzzle pad vertices, got ${padCnt}`);
  assert.ok(padFurSum / padCnt < 0.05, 'Expected beige muzzle pad to stay bare skin');
  assert.ok(tipTotalCnt >= 5 && tipBeigeCnt === tipTotalCnt, `Expected 100% of front muzzle tip (${tipBeigeCnt}/${tipTotalCnt}) to be beige`);

  // 3. Wrapped upper & lower teeth must carry synchronized lip-sync morph targets
  const upperTeeth = built.bonesByName.Head.getObjectByName('Mouth3DUpperTeeth') as THREE.Mesh | undefined;
  const lowerTeeth = built.bonesByName.Head.getObjectByName('Mouth3DLowerTeeth') as THREE.Mesh | undefined;
  assert.ok(upperTeeth && lowerTeeth, 'storyHorse must attach 3D upper and lower teeth');
  assertClosedIndexedGeometry(upperTeeth.geometry, 'storyHorse-upperTeeth');
  assertClosedIndexedGeometry(lowerTeeth.geometry, 'storyHorse-lowerTeeth');
  assert.ok((upperTeeth.geometry.morphAttributes.position?.length ?? 0) >= 8, 'Upper teeth must have speech morph targets');
  assert.ok((lowerTeeth.geometry.morphAttributes.position?.length ?? 0) >= 8, 'Lower teeth must have speech morph targets');
});

test('teeth verticalCurve flattens lower teeth arc across roundedTeeth and smoothArch while staying watertight', () => {
  for (const style of ['roundedTeeth', 'smoothArch'] as const) {
    const curvedDoc = createCharacterPresetDoc('storyHorse');
    curvedDoc.mouthRecess = {
      ...curvedDoc.mouthRecess!,
      enabled: true,
      teeth: {
        ...curvedDoc.mouthRecess!.teeth!,
        enabled: true,
        style,
        archMode: 'both',
        lower: {
          ...(curvedDoc.mouthRecess!.teeth?.lower ?? {}),
          style,
          widthScale: 1.0,
          verticalCurve: 1.0,
        },
      },
    };

    const flatDoc = createCharacterPresetDoc('storyHorse');
    flatDoc.mouthRecess = {
      ...flatDoc.mouthRecess!,
      enabled: true,
      teeth: {
        ...flatDoc.mouthRecess!.teeth!,
        enabled: true,
        style,
        archMode: 'both',
        lower: {
          ...(flatDoc.mouthRecess!.teeth?.lower ?? {}),
          style,
          widthScale: 1.0,
          verticalCurve: 0,
        },
      },
    };

    const curvedBuilt = buildCharacterRigAndMesh(curvedDoc, 32, false);
    const flatBuilt = buildCharacterRigAndMesh(flatDoc, 32, false);

    const curvedLower = curvedBuilt.bonesByName.Head.getObjectByName('Mouth3DLowerTeeth') as THREE.Mesh;
    const flatLower = flatBuilt.bonesByName.Head.getObjectByName('Mouth3DLowerTeeth') as THREE.Mesh;
    assert.ok(curvedLower && flatLower, `${style}: expected Mouth3DLowerTeeth mesh`);
    assertClosedIndexedGeometry(flatLower.geometry, `flatLower-${style}`);
    assert.ok((flatLower.geometry.morphAttributes.position?.length ?? 0) >= 8, `${style}: flat lower teeth keep morphs`);

    const curvedSpanY = curvedLower.geometry.boundingBox!.max.y - curvedLower.geometry.boundingBox!.min.y;
    const flatSpanY = flatLower.geometry.boundingBox!.max.y - flatLower.geometry.boundingBox!.min.y;
    assert.ok(
      flatSpanY < curvedSpanY * 0.72,
      `${style}: expected verticalCurve=0 to noticeably flatten vertical Y span (curved=${curvedSpanY.toFixed(4)}, flat=${flatSpanY.toFixed(4)})`
    );
  }
});

test('buck teeth tipFlatness flattens biting ends and rootWidthScale/tipWidthScale widen top & bottom cleanly', () => {
  const baseDoc = createCharacterPresetDoc('storyHorse');
  baseDoc.mouthRecess = {
    ...baseDoc.mouthRecess!,
    enabled: true,
    teeth: {
      ...baseDoc.mouthRecess!.teeth!,
      enabled: true,
      archMode: 'both',
      upper: {
        style: 'buck',
        tipFlatness: 0,
        rootWidthScale: 1.0,
        tipWidthScale: 1.0,
      },
    },
  };

  const flatWideDoc = createCharacterPresetDoc('storyHorse');
  flatWideDoc.mouthRecess = {
    ...flatWideDoc.mouthRecess!,
    enabled: true,
    teeth: {
      ...flatWideDoc.mouthRecess!.teeth!,
      enabled: true,
      archMode: 'both',
      upper: {
        style: 'buck',
        tipFlatness: 1.0,
        rootWidthScale: 1.65,
        tipWidthScale: 1.75,
      },
    },
  };

  const baseBuilt = buildCharacterRigAndMesh(baseDoc, 32, false);
  const flatWideBuilt = buildCharacterRigAndMesh(flatWideDoc, 32, false);

  const baseUpper = baseBuilt.bonesByName.Head.getObjectByName('Mouth3DUpperTeeth') as THREE.Mesh;
  const flatWideUpper = flatWideBuilt.bonesByName.Head.getObjectByName('Mouth3DUpperTeeth') as THREE.Mesh;
  assert.ok(baseUpper && flatWideUpper, 'Expected Mouth3DUpperTeeth meshes for buck comparison');
  assertClosedIndexedGeometry(baseUpper.geometry, 'buck-base');
  assertClosedIndexedGeometry(flatWideUpper.geometry, 'buck-flat-wide');
  assert.ok((flatWideUpper.geometry.morphAttributes.position?.length ?? 0) >= 8, 'Wide flat buck teeth keep morphs');

  const baseSpanX = baseUpper.geometry.boundingBox!.max.x - baseUpper.geometry.boundingBox!.min.x;
  const wideSpanX = flatWideUpper.geometry.boundingBox!.max.x - flatWideUpper.geometry.boundingBox!.min.x;
  assert.ok(wideSpanX > baseSpanX * 1.4, `Expected widened buck teeth X span (${wideSpanX.toFixed(4)} > ${baseSpanX.toFixed(4)})`);

  // Verify the tip ring itself stays wide at the bottom biting edge when tipFlatness=1 vs rounded tipFlatness=0
  const measureBottomRightWidth = (geo: THREE.BufferGeometry): number => {
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const minY = geo.boundingBox!.min.y;
    let minTipX = Infinity;
    let maxTipX = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      if (x > 0 && y <= minY + 0.0018) {
        if (x < minTipX) minTipX = x;
        if (x > maxTipX) maxTipX = x;
      }
    }
    return maxTipX - minTipX;
  };

  const baseTipW = measureBottomRightWidth(baseUpper.geometry);
  const flatWideTipW = measureBottomRightWidth(flatWideUpper.geometry);
  assert.ok(
    flatWideTipW > baseTipW * 2.0,
    `Expected flat + wide tip ring to be substantially wider at biting end (${flatWideTipW.toFixed(4)} vs ${baseTipW.toFixed(4)})`
  );
});


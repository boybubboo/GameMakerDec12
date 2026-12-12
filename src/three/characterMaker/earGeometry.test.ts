import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  buildCharacterRigAndMesh,
  createCharacterPresetDoc,
  createDefaultSurfaceCoat,
  getEarPresetShapeDefaults,
} from '../characterMakerBuilder';
import { buildSculptedBladeEarGeometry } from './earGeometry';
import type { SculptedBladeEarStyle } from './types';

const ALL_SCULPTED_EAR_STYLES: SculptedBladeEarStyle[] = [
  'human',
  'squirrelRound',
  'elfPointed',
  'catFoxTriangle',
  'animalPerk',
  'rabbitLong',
  'rabbitFloppy',
  'dogFloppy',
  'floppy',
  'horsePerked',
  'bat',
  'fin',
];

function assertWatertightPinnaGeometry(geo: THREE.BufferGeometry, label: string): void {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const norm = geo.getAttribute('normal') as THREE.BufferAttribute;
  const idx = geo.getIndex();
  assert.ok(idx, `${label}: geometry must be indexed`);
  assert.ok(pos && norm, `${label}: geometry must have positions & normals`);

  // Weld coincident UV-seam / pole positions so topological closure checks exact manifold surface
  const posKey = (vi: number) =>
    `${Math.round(pos.getX(vi) * 1e5)}_${Math.round(pos.getY(vi) * 1e5)}_${Math.round(pos.getZ(vi) * 1e5)}`;

  for (let i = 0; i < pos.count; i++) {
    assert.ok(
      Number.isFinite(pos.getX(i)) &&
        Number.isFinite(pos.getY(i)) &&
        Number.isFinite(pos.getZ(i)),
      `${label}: non-finite position at ${i}`
    );
    const nl = Math.hypot(norm.getX(i), norm.getY(i), norm.getZ(i));
    assert.ok(nl > 0.85 && nl < 1.15, `${label}: non-unit normal (${nl}) at ${i}`);
  }

  const directedCount = new Map<string, number>();
  const triCount = Math.floor(idx.count / 3);
  for (let t = 0; t < triCount; t++) {
    const a = posKey(idx.getX(t * 3));
    const b = posKey(idx.getX(t * 3 + 1));
    const c = posKey(idx.getX(t * 3 + 2));
    if (a === b || b === c || a === c) continue; // Degenerate pole fan triangles at u=0 / u=1 are expected
    const edges: [string, string][] = [
      [a, b],
      [b, c],
      [c, a],
    ];
    for (const [u, v] of edges) {
      directedCount.set(`${u}->${v}`, (directedCount.get(`${u}->${v}`) ?? 0) + 1);
    }
  }

  let openEdges = 0;
  for (const [edge, count] of directedCount.entries()) {
    const [u, v] = edge.split('->');
    const opp = directedCount.get(`${v}->${u}`) ?? 0;
    if (count !== opp) openEdges++;
  }
  assert.equal(openEdges, 0, `${label}: expected 0 open boundary edges, got ${openEdges}`);
}

test('all sculpted ear styles produce watertight curved meshes with valid normals', () => {
  const coat = createDefaultSurfaceCoat();
  for (const style of ALL_SCULPTED_EAR_STYLES) {
    for (const side of [-1, 1] as const) {
      const def = getEarPresetShapeDefaults(style);
      const { geometry, seamZones } = buildSculptedBladeEarGeometry(
        style,
        side,
        1.0,
        0.15,
        '#F3C7A4',
        '#F9A8D4',
        '#3B2F2F',
        true,
        0.65,
        0.74,
        coat,
        {
          baseScale: def.earBaseScale,
          tipScale: def.earTipScale,
          lengthScale: def.earLengthScale,
          pointiness: def.earPointiness,
        }
      );
      assertWatertightPinnaGeometry(geometry, `${style}_side${side}`);
      assert.equal(
        seamZones.length,
        geometry.getAttribute('position').count,
        `${style}: seamZones length must match vertex count`
      );
      geometry.dispose();
    }
  }
});

test('classic curved ear controls adjust base size, outward end size, reach, and pointiness independently', () => {
  const coat = createDefaultSurfaceCoat();
  const buildForShape = (
    baseScale: number,
    tipScale: number,
    lengthScale: number,
    pointiness: number
  ) =>
    buildSculptedBladeEarGeometry(
      'human',
      1,
      1.0,
      0.1,
      '#F3C7A4',
      '#F9A8D4',
      '#F3C7A4',
      true,
      0.55,
      0.74,
      coat,
      { baseScale, tipScale, lengthScale, pointiness }
    );

  // Measure vertical chord Y span in base band (u ~ 0.14) vs outer belly band (u ~ 0.50)
  const measureBandHeight = (geo: THREE.BufferGeometry, uMin: number, uMax: number) => {
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const u = uv.getY(i);
      if (u >= uMin && u <= uMax) {
        minY = Math.min(minY, pos.getY(i));
        maxY = Math.max(maxY, pos.getY(i));
      }
    }
    return maxY - minY;
  };

  const narrowBase = buildForShape(0.55, 1.25, 1.0, 0.0);
  const wideBase = buildForShape(1.55, 1.25, 1.0, 0.0);
  assert.ok(
    measureBandHeight(wideBase.geometry, 0.10, 0.20) >
      measureBandHeight(narrowBase.geometry, 0.10, 0.20) * 1.4,
    'Ear Base Size should enlarge the ear where it joins the head'
  );

  const narrowOut = buildForShape(1.0, 0.6, 1.0, 0.0);
  const wideOut = buildForShape(1.0, 1.75, 1.0, 0.0);
  assert.ok(
    measureBandHeight(wideOut.geometry, 0.45, 0.62) >
      measureBandHeight(narrowOut.geometry, 0.45, 0.62) * 1.6,
    'Outward End Size should expand the curved outer lobe independently'
  );

  const roundEar = buildForShape(1.0, 1.2, 1.0, 0.0);
  const pointedEar = buildForShape(1.0, 1.2, 1.0, 0.95);
  roundEar.geometry.computeBoundingBox();
  pointedEar.geometry.computeBoundingBox();
  assert.ok(
    pointedEar.geometry.boundingBox!.max.x > roundEar.geometry.boundingBox!.max.x + 0.025,
    'Increasing Tip Pointiness should extend a sculpted curved elf point outward'
  );
  // Classic curved default locks snugger at head and swells outward before closing in a semi-circle
  assert.ok(
    measureBandHeight(wideOut.geometry, 0.45, 0.62) >
      measureBandHeight(narrowBase.geometry, 0.10, 0.20),
    'Classic semi-circle ear grows outward from a tighter base into a fuller curve'
  );

  [narrowBase, wideBase, narrowOut, wideOut, roundEar, pointedEar].forEach((r) =>
    r.geometry.dispose()
  );
});

test('inner ear inset pushes pocket deeper without puncturing back wall and scales with innerEarScale', () => {
  const coat = createDefaultSurfaceCoat();
  const shallow = buildSculptedBladeEarGeometry(
    'human',
    1,
    1.0,
    0.1,
    '#F3C7A4',
    '#F9A8D4',
    '#F3C7A4',
    true,
    0.05,
    0.75,
    coat
  );
  const deep = buildSculptedBladeEarGeometry(
    'human',
    1,
    1.0,
    0.1,
    '#F3C7A4',
    '#F9A8D4',
    '#F3C7A4',
    true,
    0.98,
    0.75,
    coat
  );

  const vSegs = 36;
  const stride = vSegs + 1;
  const uCenterRow = 17; // u ~ 0.47
  const frontMidIdx = uCenterRow * stride + 9; // theta = PI/2 (front center)
  const backMidIdx = uCenterRow * stride + 27; // theta = 3*PI/2 (back center)

  const posS = shallow.geometry.getAttribute('position') as THREE.BufferAttribute;
  const posD = deep.geometry.getAttribute('position') as THREE.BufferAttribute;

  const frontZShallow = posS.getZ(frontMidIdx);
  const frontZDeep = posD.getZ(frontMidIdx);
  const backZDeep = posD.getZ(backMidIdx);

  assert.ok(
    frontZDeep < frontZShallow - 0.012,
    `Deep innerEarDepth should push front pocket noticeably backward (${frontZDeep} < ${frontZShallow})`
  );
  assert.ok(
    frontZDeep > backZDeep + 0.002,
    `Inner ear pocket must never puncture through the back wall (${frontZDeep} > ${backZDeep})`
  );

  const smallInner = buildSculptedBladeEarGeometry(
    'human',
    1,
    1.0,
    0.1,
    '#F3C7A4',
    '#F9A8D4',
    '#F3C7A4',
    true,
    0.65,
    0.32,
    coat
  );
  const largeInner = buildSculptedBladeEarGeometry(
    'human',
    1,
    1.0,
    0.1,
    '#F3C7A4',
    '#F9A8D4',
    '#F3C7A4',
    true,
    0.65,
    1.05,
    coat
  );
  const countInner = (zones: Int16Array) => {
    let n = 0;
    for (let i = 0; i < zones.length; i++) if (zones[i] === 89) n++;
    return n;
  };
  assert.ok(
    countInner(largeInner.seamZones) > countInner(smallInner.seamZones) * 1.8,
    'Larger innerEarScale must expand the sculpted inner ear pocket relative to the outer ear'
  );

  [shallow, deep, smallInner, largeInner].forEach((r) => r.geometry.dispose());
});

test('character rig attaches sculpted curved ears for human and forestElf presets', () => {
  for (const presetId of ['adventurer', 'forestElf'] as const) {
    const doc = createCharacterPresetDoc(presetId);
    const built = buildCharacterRigAndMesh(doc, 28, false);
    const leftEar = built.root.getObjectByName('SculptedLeftEar');
    const rightEar = built.root.getObjectByName('SculptedRightEar');
    assert.ok(leftEar instanceof THREE.Mesh, `${presetId}: missing SculptedLeftEar`);
    assert.ok(rightEar instanceof THREE.Mesh, `${presetId}: missing SculptedRightEar`);
  }
});

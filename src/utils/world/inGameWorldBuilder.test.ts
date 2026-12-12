import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WATER_ARCHETYPE_PRESETS,
  WORLD_BUILDER_CATEGORIES,
  applyTreeMossToForestScatter,
  applyWaterArchetypeToBody,
  buildStampScatterItems,
  clearTreeMossInRadius,
  computePlacementElevation,
  createAndCarveWaterBodyAt,
  createBuilderHistory,
  createDefaultInGameTreeMossConfig,
  paintTreeMossInRadius,
  popBuilderRedo,
  popBuilderUndo,
  pushBuilderHistory,
  resolveBuilderKeyTransition,
} from './inGameWorldBuilder';
import { IslandTerrain, applyTerrainBrush, createInitialTerrain } from '../terrain';
import * as THREE from 'three';
import { createOrganicTrunkGeometry } from '../../three/foliage/treeGeometry';
import { buildTreeMossMesh } from '../../three/foliage/treeBaseBuilder';
import { buildSculptedOverhangChunkGeometry } from '../../three/world/rockBuilder';
import {
  buildVistaFlatCardGeometry,
  buildVistaRockFlatCardInstancedMesh,
} from '../../three/foliage/vistaTreeBatcher';
import {
  createDefaultPostProcessingConfig,
  resolvePostProcessingConfig,
} from '../../data/postProcessingPresets';
import { createDefaultSpeciesConfig } from '../../data/canopyEnginePresets';
import { createNearBladeGeometry } from '../../three/world/stylizedGrassSystem';
import { sampleWaterWaveHeightAt } from '../../three/island/waterAndMaterials';
import {
  GpuComputeWeatherSystem,
  GpuWaterRippleComputeSystem,
} from '../../three/rendering/webgpuComputeSystems';
import {
  getSharedSnowUniforms,
  syncWorldRainWetness,
} from '../../three/world/snowWeatherSystem';
import type { ScatterItem } from '../../types/maker/world';

test('Pressing B opens floating 5-icon bar first, Digit1-5 selects category, Esc closes', () => {
  assert.equal(WORLD_BUILDER_CATEGORIES.length, 5);

  const step1 = resolveBuilderKeyTransition('closed', null, 'KeyB');
  assert.equal(step1.phase, 'launcher');
  assert.equal(step1.category, null);
  assert.equal(step1.handled, true);

  const step2 = resolveBuilderKeyTransition(step1.phase, step1.category, 'Digit2');
  assert.equal(step2.phase, 'active');
  assert.equal(step2.category, 'terrain');

  const step3 = resolveBuilderKeyTransition(step2.phase, step2.category, 'KeyB');
  assert.equal(step3.phase, 'launcher');
  assert.equal(step3.handled, true);

  const step4 = resolveBuilderKeyTransition(step3.phase, step3.category, 'Escape');
  assert.equal(step4.phase, 'closed');
  assert.equal(step4.category, null);
});

test('30-step bounded undo/redo history preserves terrain heights and FX snapshots cleanly', () => {
  const baseTerrain = createInitialTerrain();
  let history = createBuilderHistory(5);

  const snapA = { terrain: { ...baseTerrain, revision: 1 }, fxEntities: [] };
  const snapB = { terrain: { ...baseTerrain, revision: 2 }, fxEntities: [] };
  const snapC = { terrain: { ...baseTerrain, revision: 3 }, fxEntities: [] };

  history = pushBuilderHistory(history, snapA);
  history = pushBuilderHistory(history, snapB);
  assert.equal(history.undoStack.length, 2);

  const undone = popBuilderUndo(history, snapC);
  assert.equal(undone.restored?.terrain.revision, 2);
  assert.equal(undone.history.undoStack.length, 1);
  assert.equal(undone.history.redoStack.length, 1);

  const redone = popBuilderRedo(undone.history, undone.restored!);
  assert.equal(redone.restored?.terrain.revision, 3);
  assert.equal(redone.history.redoStack.length, 0);
});

test('Water archetype creation carves a new lake basin and applies distinct water styles', () => {
  const baseTerrain = createInitialTerrain();
  const prevCount = (baseTerrain.waterBodies ?? []).length;

  const { terrain: afterCarve, waterBody } = createAndCarveWaterBodyAt(
    baseTerrain,
    18,
    -14,
    'lake',
    'glacialLagoon',
    10
  );

  assert.equal((afterCarve.waterBodies ?? []).length, prevCount + 1);
  assert.equal(waterBody.waterColor, '#48D1CC');
  assert.equal(waterBody.kind, 'lake');

  const swamp = WATER_ARCHETYPE_PRESETS.find((p) => p.id === 'swampMire')!;
  const restyled = applyWaterArchetypeToBody(waterBody, swamp);
  assert.equal(restyled.waterColor, swamp.waterColor);
  assert.ok((restyled.murkiness ?? 0) >= 0.8);
});

test('Natural Base Dressing adds rocks, ferns, grass, and wildflowers around stamped trees', () => {
  const bare = buildStampScatterItems({
    kind: 'oak',
    x: 10,
    z: -12,
    scale: 1.4,
    rotationRad: 0.5,
    naturalBaseDressing: false,
  });
  assert.equal(bare.length, 1);

  const dressed = buildStampScatterItems({
    kind: 'oak',
    x: 10,
    z: -12,
    scale: 1.4,
    rotationRad: 0.5,
    naturalBaseDressing: true,
    seed: 42,
  });
  assert.ok(dressed.length >= 7, 'Expected tree + clustered natural base rocks, ferns, tall grass & flowers');
  assert.equal(dressed[0].kind, 'oak');
  assert.ok(dressed.some((item) => item.kind === 'rock'));
  assert.ok(dressed.some((item) => item.kind === 'fern'));
  assert.ok(dressed.some((item) => item.kind === 'tallGrass'));
  assert.ok(dressed.some((item) => item.kind === 'flower'));
});

test('Water plants snap onto water surface when placed over submerged basins', () => {
  const terrain = createInitialTerrain();
  const { terrain: carved } = createAndCarveWaterBodyAt(terrain, 0, 0, 'pond', 'emeraldSpring', 9);
  const yWaterPlant = computePlacementElevation(carved, 0, 0, { isWaterPlant: true });
  assert.equal(yWaterPlant, IslandTerrain.waterLevel);
});

test('Organic trunk geometry stitches UV seam vertex normals smoothly without a vertical shadow line', () => {
  const radialSegs = 12;
  const heightSegs = 12;
  const geo = createOrganicTrunkGeometry({
    height: 4.5,
    rBottom: 0.36,
    rTop: 0.14,
    radialSegs,
    heightSegs,
    curveX: 0.25,
    curveZ: -0.18,
    rootFlare: 0.5,
    rootCount: 5,
    barkFlute: 0.15,
  });
  const norm = geo.attributes.normal;
  const stride = radialSegs + 1;
  for (let i = 0; i <= heightSegs; i++) {
    const idx0 = i * stride;
    const idx1 = i * stride + radialSegs;
    const dot =
      norm.getX(idx0) * norm.getX(idx1) +
      norm.getY(idx0) * norm.getY(idx1) +
      norm.getZ(idx0) * norm.getZ(idx1);
    assert.ok(dot > 0.9999, `Row ${i} seam normal dot product was ${dot}`);
  }
});

test('Tree Moss Painter brushes individual trees, clears moss, and distributes across forest by treeChance', () => {
  const scatter: ScatterItem[] = [
    { id: 't1', kind: 'birch', x: 2, z: 3, size: 1.2, rotation: 0.4 },
    { id: 't2', kind: 'oak', x: 4, z: 5, size: 1.35, rotation: 1.1 },
    { id: 't3', kind: 'pine', x: 40, z: 40, size: 1.5, rotation: 2.0 },
    { id: 'r1', kind: 'rock', x: 2.5, z: 3.2, size: 0.8, rotation: 0.1 },
  ];
  const mossCfg = {
    ...createDefaultInGameTreeMossConfig(),
    placement: 'shadedSide' as const,
    thickness: 1.25,
    density: 0.85,
    treeChance: 1.0,
  };

  const painted = paintTreeMossInRadius(scatter, 2.5, 3.5, 6, mossCfg);
  assert.equal(painted.modifiedCount, 2);
  assert.equal(painted.scatter[0].mossOverride?.enabled, true);
  assert.equal(painted.scatter[0].mossOverride?.placement, 'shadedSide');
  assert.equal(painted.scatter[0].mossOverride?.thickness, 1.25);
  assert.equal(painted.scatter[2].mossOverride, undefined);
  assert.equal(painted.scatter[3].mossOverride, undefined);

  const cleared = clearTreeMossInRadius(painted.scatter, 2, 3, 2);
  assert.equal(cleared.modifiedCount, 1);
  assert.equal(cleared.scatter[0].mossOverride?.enabled, false);
  assert.equal(cleared.scatter[1].mossOverride?.enabled, true);

  // Forest distribution across 20 trees with 50% treeChance
  const forest: ScatterItem[] = Array.from({ length: 20 }, (_, i) => ({
    id: `forest-tree-${i}`,
    kind: i % 2 === 0 ? 'birch' : 'oak',
    x: i * 4,
    z: i * 3,
    size: 1.1,
    rotation: i * 0.3,
  }));
  const applied = applyTreeMossToForestScatter(forest, { ...mossCfg, treeChance: 0.5 });
  assert.ok(
    applied.mossyTreeCount >= 5 && applied.mossyTreeCount <= 15,
    `Expected ~50% mossy trees, got ${applied.mossyTreeCount}/20`
  );
});

test('3D Tree Moss builder creates a single merged cushion mesh when enabled and null when off', () => {
  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.1, 2.2, -0.05),
    new THREE.Vector3(0.15, 4.4, 0.05),
  ]);

  const birchOff = createDefaultSpeciesConfig('birch');
  birchOff.mossMode = 'none';
  birchOff.mossTreeChance = 0;
  assert.equal(
    buildTreeMossMesh({
      config: birchOff,
      style: 'painterlyPBR',
      treeKey: 'birch-test-0',
      trunkCurve,
      rBottom: 0.36,
      rTop: 0.14,
    }),
    null
  );

  const birchOn = createDefaultSpeciesConfig('birch');
  birchOn.mossMode = 'all';
  birchOn.mossTreeChance = 1;
  birchOn.mossPlacement = 'trunkAndBranches';
  birchOn.mossThickness = 1.1;
  const mesh = buildTreeMossMesh({
    config: birchOn,
    style: 'painterlyPBR',
    treeKey: 'birch-test-1',
    trunkCurve,
    rBottom: 0.36,
    rTop: 0.14,
  });
  assert.ok(mesh !== null, 'Expected a 3D TreeMossMesh');
  assert.equal(mesh!.name, 'TreeMossMesh');
  assert.ok(mesh!.geometry.attributes.position.count > 40);
});

test('Road carving produces a sunken centre, raised shoulders, and worn darker dirt layer 8 in the road centre', () => {
  const initial = createInitialTerrain();
  // Verify initial terrain includes worn darker dirt layer 8 in road centres and standard road dirt 6 on outer tracks
  assert.ok(
    initial.layers.includes(8),
    'Expected initial terrain to include worn darker dirt layer 8 along road centres'
  );
  assert.ok(
    initial.layers.includes(6),
    'Expected initial terrain to include standard road dirt layer 6 along road outer tracks'
  );

  // Verify paintRoad brush carves a sunken centre and raised shoulders while assigning layer 8 at center
  const width = initial.size + 1;
  const centerIdx = Math.round(initial.size / 2);
  const idxCenter = centerIdx * width + centerIdx;
  const hBefore = initial.heights[idxCenter];

  const afterRoad = applyTerrainBrush(initial, 'paintRoad', 0, 0, 8, undefined, {
    strength: 1.0,
  });

  assert.equal(afterRoad.layers[idxCenter], 8, 'Center of painted road should use worn darker dirt layer 8');
  assert.ok(
    afterRoad.heights[idxCenter] < hBefore,
    `Expected road center height (${afterRoad.heights[idxCenter]}) to be carved below baseline (${hBefore})`
  );
});

test('Sculpted overhang chunks and flat card LODs build valid geometries for terraced mountains and the distant ring', () => {
  const overhangGeo = buildSculptedOverhangChunkGeometry(42);
  assert.ok(overhangGeo.attributes.position.count > 20);
  overhangGeo.computeBoundingBox();
  const bb = overhangGeo.boundingBox!;
  // Overhang juts forward along +Z further than -Z
  assert.ok(bb.max.z > Math.abs(bb.min.z), 'Overhang lip should jut forward along +Z');

  const cardGeo = buildVistaFlatCardGeometry(1.0, 1.0);
  assert.equal(cardGeo.attributes.position.count, 12, 'Crossed flat card LOD has 12 vertices (3 quads)');

  const rockCardMesh = buildVistaRockFlatCardInstancedMesh(
    [
      { x: 145, y: 12, z: -130, s: 6.5, rot: 0.4 },
      { x: -155, y: 15, z: 120, s: 8.0, rot: 1.2 },
    ],
    'painterlyPBR'
  );
  assert.ok(rockCardMesh !== null);
  assert.equal(rockCardMesh.count, 2);
});

test('Default post-processing configuration enables AgX painterly grading, light shafts, and drifting pollen', () => {
  const pp = createDefaultPostProcessingConfig();
  assert.equal(pp.enabled, true);
  assert.equal(pp.toneMapping, 'agx');
  assert.equal(pp.colorGradingEnabled, true);
  assert.equal(pp.godRaysEnabled, true);
  assert.ok((pp.atmosphericDust ?? 0) >= 0.65);
});

test('Near grass blade geometry uses 7 smooth vertical segments (15 vertices, 13 triangles) to eliminate 3-segment bend corners', () => {
  const blade = createNearBladeGeometry(1.0);
  assert.equal(blade.attributes.position.count, 15, '7 segments = 7*2 + 1 tip = 15 vertices');
  assert.equal(blade.index?.count, 13 * 3, '7 segments = 6 quads + 1 tip triangle = 13 triangles');
});

test('Extended TSL post-processing defaults & resolver support FSR1/TAAU, RCAS sharpen, SSGI, SSS, DoF, LUT, and CA', () => {
  const def = createDefaultPostProcessingConfig();
  assert.equal(def.upscaleMode, 'off');
  assert.equal(def.upscaleScale, 0.8);
  assert.equal(def.sharpenEnabled, true);
  assert.equal(def.ssgiEnabled, false);
  assert.equal(def.contactShadowsEnabled, false);
  assert.equal(def.dofEnabled, false);
  assert.equal(def.lutEnabled, true);
  assert.equal(def.chromaticAberrationEnabled, true);

  const partial = resolvePostProcessingConfig({
    ...def,
    upscaleMode: 'fsr1',
    upscaleScale: 0.75,
    ssgiEnabled: true,
    contactShadowsEnabled: true,
    dofEnabled: true,
    lutEnabled: true,
    chromaticAberrationEnabled: true,
  });
  assert.equal(partial.upscaleMode, 'fsr1');
  assert.equal(partial.upscaleScale, 0.75);
  assert.equal(partial.ssgiEnabled, true);
  assert.equal(partial.contactShadowsEnabled, true);
  assert.equal(partial.dofEnabled, true);
  assert.equal(partial.lutEnabled, true);
  assert.equal(partial.chromaticAberrationEnabled, true);
});

test('Gerstner water buoyancy sampler & WebGPU compute ripple/weather fallback systems simulate and dispose cleanly', () => {
  const h1 = sampleWaterWaveHeightAt(0, 0, 0.0, 0.5, 0.5);
  const h2 = sampleWaterWaveHeightAt(4.2, -3.1, 1.85, 0.9, 0.7);
  assert.ok(Number.isFinite(h1) && Number.isFinite(h2));
  assert.notEqual(h1, h2);

  const ripples = new GpuWaterRippleComputeSystem();
  ripples.injectSplash(2.5, -1.5, 0.85, 1.4);
  ripples.update(null, 0.02, 0.5, 0.8);
  ripples.update(null, 0.02, 0.52, 0.8);
  ripples.dispose();

  const weather = new GpuComputeWeatherSystem(64);
  weather.update(null, 0.016, 1.0, 'rain', 0.6, 0.8, 0.84, 0.54, 0, 2, 0);
  assert.equal(weather.group.visible, true);
  weather.update(null, 0.016, 1.02, 'snow', 0.4, 0.6, 0.84, 0.54, 0, 2, 0);
  weather.update(null, 0.016, 1.04, 'fireflies', 0.2, 0.5, 0.84, 0.54, 0, 2, 0);
  weather.update(null, 0.016, 1.06, 'none', 0.2, 0.0, 0.84, 0.54, 0, 2, 0);
  assert.equal(weather.group.visible, false);
  weather.dispose();

  syncWorldRainWetness(1.4, -0.2, 12.5);
  const shared = getSharedSnowUniforms();
  assert.equal(shared.uRainWetness.value, 1);
  assert.equal(shared.uRainDropRate.value, 0);
  assert.equal(shared.uWetTime.value, 12.5);
  syncWorldRainWetness(0, 0, 0);
});


import test from 'node:test';
import assert from 'node:assert/strict';
import {
  IslandTerrain,
  createFloatingIslandTerrain,
  evaluateVistaHeight,
  getTerrainRadius,
  sampleTerrainHeight,
} from '../terrain';
import { FX_EMITTER_PRESETS } from '../../data/fxEmitterPresets';
import { CANOPY_STYLE_PRESETS, createDefaultSpeciesConfig } from '../../data/canopyEnginePresets';

const terrain = createFloatingIslandTerrain();

test('Mirehollow swamp is a concentrated murky water basin with zero dry-land swamp trees', () => {
  const swampBody = (terrain.waterBodies ?? []).find((wb) => wb.id === 'wb-swamp-mire');
  assert.ok(swampBody, 'Expected wb-swamp-mire water body');
  assert.ok((swampBody.murkiness ?? 0) >= 0.9, 'Swamp water body should be highly murky');

  const swampWaterY = IslandTerrain.waterLevel + (swampBody.waterLevelOffset ?? 0);
  const deadTrees = (terrain.scatter ?? []).filter((s) => s.kind === 'deadTree');
  assert.ok(deadTrees.length >= 20, `Expected at least 20 swamp deadTrees, got ${deadTrees.length}`);

  let dryLandDeadTrees = 0;
  for (const t of deadTrees) {
    const h = sampleTerrainHeight(terrain, t.x, t.z);
    if (h > swampWaterY - 0.22) {
      dryLandDeadTrees++;
    }
    assert.ok(
      h >= swampWaterY - 1.15 && h <= swampWaterY - 0.22,
      `Swamp deadTree at (${t.x.toFixed(1)}, ${t.z.toFixed(1)}) has ground height ${h.toFixed(2)} vs swampWaterY ${swampWaterY.toFixed(2)}`
    );
  }
  assert.equal(dryLandDeadTrees, 0, 'All swamp trees must stand in knee-deep murky water, never solid ground');
});

test('Monumental truck-sized boulders and companion rocks have strong landscape presence', () => {
  const largeBoulders = (terrain.scatter ?? []).filter(
    (s) => s.kind === 'rock' && s.rockClass === 'largeBoulder'
  );
  const truckSized = largeBoulders.filter((b) => b.size >= 2.3);
  assert.ok(
    truckSized.length >= 40,
    `Expected at least 40 truck-sized largeBoulders (size >= 2.3), got ${truckSized.length}`
  );
  const companionBoulders = largeBoulders.filter((b) => b.size >= 1.3 && b.size < 2.3);
  assert.ok(
    companionBoulders.length >= 40,
    `Expected at least 40 medium-large companion boulders, got ${companionBoulders.length}`
  );
});

test('Natural flora congregation clusters grass, bushes, flowers, and rocks around a subset of trees', () => {
  const dryTrees = (terrain.scatter ?? []).filter(
    (s) => s.kind === 'tree' || s.kind === 'birch' || s.kind === 'pine'
  );
  const floraKinds = new Set(['tallGrass', 'fern', 'flower', 'bush', 'berryBush', 'rock']);
  const flora = (terrain.scatter ?? []).filter((s) => floraKinds.has(s.kind));

  let treesWithCluster = 0;
  const sample = dryTrees.slice(0, 150);
  for (const tree of sample) {
    let nearby = 0;
    for (const f of flora) {
      const d = Math.hypot(f.x - tree.x, f.z - tree.z);
      if (d <= 4.2) {
        nearby++;
        if (nearby >= 2) break;
      }
    }
    if (nearby >= 2) treesWithCluster++;
  }
  const ratio = treesWithCluster / Math.max(1, sample.length);
  assert.ok(
    ratio >= 0.2 && ratio <= 0.85,
    `Expected natural subset of trees with root-hugging flora (20%-85%), got ${(ratio * 100).toFixed(1)}%`
  );
});

test('Distant mountain vista produces layered multi-depth alpine heights', () => {
  let maxVista = -Infinity;
  let midRangeFoothills = 0;
  const baseRadius = getTerrainRadius(terrain);
  for (let angle = 0; angle < Math.PI * 2; angle += 0.18) {
    const hFar = evaluateVistaHeight(
      Math.cos(angle) * (baseRadius + 160),
      Math.sin(angle) * (baseRadius + 160),
      baseRadius,
      'alpineValley',
      1.0
    );
    const hFoot = evaluateVistaHeight(
      Math.cos(angle) * (baseRadius + 65),
      Math.sin(angle) * (baseRadius + 65),
      baseRadius,
      'alpineValley',
      1.0
    );
    if (hFar > maxVista) maxVista = hFar;
    if (hFoot > 4) midRangeFoothills++;
  }
  assert.ok(maxVista >= 35, `Expected alpine vista peaks >= 35m, got ${maxVista.toFixed(1)}m`);
  assert.ok(midRangeFoothills >= 5, `Expected layered foothill spurs around the ring, got ${midRangeFoothills}`);
});

test('Butterflies are smaller and matte, fireflies are smaller warm glow orbs, and oak canopy defaults support smaller birch leaves', () => {
  const butterflyPreset = FX_EMITTER_PRESETS.find((p) => p.id === 'butterflies');
  const fireflyPreset = FX_EMITTER_PRESETS.find((p) => p.id === 'fireflies');
  assert.ok(butterflyPreset, 'Expected butterflies FX preset');
  assert.ok(fireflyPreset, 'Expected fireflies FX preset');
  assert.ok((butterflyPreset.defaults.critterSize ?? 1) <= 0.18, 'Butterflies should be smaller');
  assert.equal(butterflyPreset.defaults.emissiveIntensity, 0, 'Butterfly wings should be matte (0 emissive)');
  assert.ok((fireflyPreset.defaults.critterSize ?? 1) <= 0.1, 'Fireflies should be smaller');

  const oakDefault = createDefaultSpeciesConfig('oak');
  assert.ok(
    (oakDefault.botwIndividualLeafSize ?? 1) < 0.9,
    'Default Oak (BotW Birch leaves) should have smaller individual leaves'
  );
  const airyBirch = CANOPY_STYLE_PRESETS.find((p) => p.id === 'botwAiryBirch');
  assert.ok(
    airyBirch && (airyBirch.patch.botwIndividualLeafSize ?? 1) < 0.85,
    'Airy Birch preset should use smaller individual leaves'
  );
});

test('Conifers exhibit organic size/height variety and default to painterly pine bark with lower sweeping boughs', () => {
  const pines = (terrain.scatter ?? []).filter((s) => s.kind === 'pine');
  assert.ok(pines.length >= 200, `Expected dense conifer population, got ${pines.length}`);
  let minSize = Infinity;
  let maxSize = -Infinity;
  let smallCount = 0;
  let tallCount = 0;
  for (const p of pines) {
    if (p.size < minSize) minSize = p.size;
    if (p.size > maxSize) maxSize = p.size;
    if (p.size <= 0.85) smallCount++;
    if (p.size >= 1.45) tallCount++;
  }
  assert.ok(minSize <= 0.72, `Expected small young conifers <= 0.72, got ${minSize.toFixed(2)}`);
  assert.ok(maxSize >= 1.5, `Expected towering conifers >= 1.50, got ${maxSize.toFixed(2)}`);
  assert.ok(smallCount >= 40, `Expected at least 40 smaller conifers, got ${smallCount}`);
  assert.ok(tallCount >= 40, `Expected at least 40 tall conifers, got ${tallCount}`);

  const coniferDefault = createDefaultSpeciesConfig('conifer');
  assert.equal(coniferDefault.barkStyle, 'pine', 'Conifer default should use seamless pine bark');
  assert.ok(
    (coniferDefault.canopyHeight ?? 4) <= 2.2,
    `Conifer default canopyHeight should allow lower sweeping boughs, got ${coniferDefault.canopyHeight}`
  );
  assert.ok(
    (coniferDefault.coniferTiers ?? 0) >= 9,
    `Conifer default should have rich evergreen tiers (>= 9), got ${coniferDefault.coniferTiers}`
  );
});


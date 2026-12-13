import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  ARCHITECTURAL_SCALE,
  generateBuildingPlan,
  validateBuildingPlan,
  type BuildingArchetypeId,
} from './buildingPlan';
import { compileBuildingPlanToMesh } from './buildingMeshCompiler';

const ARCHETYPES: BuildingArchetypeId[] = [
  'timberCottage',
  'cantileverTavern',
  'stoneWatchtower',
];

const slopedTerrain = (x: number, z: number) => 2.5 + Math.sin(x * 0.22) * 0.85 + z * 0.14;

test('generateBuildingPlan is deterministic and JSON-serializable across all archetypes', () => {
  for (const archetype of ARCHETYPES) {
    const planA = generateBuildingPlan({ seed: 4242, archetype, worldX: 10, worldZ: -6 }, slopedTerrain);
    const planB = generateBuildingPlan({ seed: 4242, archetype, worldX: 10, worldZ: -6 }, slopedTerrain);
    assert.deepEqual(planA, planB, `${archetype} plan should be deterministic for identical seeds`);

    const roundTrip = JSON.parse(JSON.stringify(planA));
    assert.deepEqual(roundTrip, planA, `${archetype} plan must survive JSON round-trip cleanly`);
  }
});

test('validateBuildingPlan enforces sloped foundation grounding, SDF door clearances, and non-overlapping props', () => {
  for (const archetype of ARCHETYPES) {
    for (const seed of [101, 202, 303, 777]) {
      const plan = generateBuildingPlan(
        { seed, archetype, worldX: 12, worldZ: 8, propDensity: 1.0 },
        slopedTerrain
      );
      const res = validateBuildingPlan(plan);
      assert.equal(
        res.valid,
        true,
        `${archetype} (seed ${seed}) failed validation: ${res.errors.join('; ')}`
      );
      assert.ok(
        plan.terrainBaseY - plan.foundationSkirtDepth <= plan.minCornerTerrainY - 0.3,
        'Foundation skirt must extend below lowest sloped terrain corner'
      );

      const doors = plan.stories.flatMap((s) => s.bays.filter((b) => b.kind === 'door'));
      assert.ok(doors.length >= 1, `${archetype} must have at least one doorway`);
      for (const d of doors) {
        assert.ok(d.width >= ARCHITECTURAL_SCALE.minDoorWidth);
        assert.ok(d.height >= ARCHITECTURAL_SCALE.minDoorHeight);
      }
    }
  }
});

test('compileBuildingPlanToMesh produces valid merged geometries, finite normals/bounds, and instanced props', () => {
  for (const archetype of ARCHETYPES) {
    const plan = generateBuildingPlan(
      { seed: 9001, archetype, worldX: 0, worldZ: 0, propDensity: 1.0 },
      slopedTerrain
    );
    const compiled = compileBuildingPlanToMesh(plan, { useNodeMaterial: false });
    assert.equal(compiled.validationErrors.length, 0);
    assert.ok(compiled.mergedMeshCount >= 3, `${archetype} should merge multiple material slots`);
    assert.ok(compiled.instancedMeshCount >= 1, `${archetype} should emit InstancedMesh batches`);

    let meshChecked = 0;
    compiled.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.geometry) {
        meshChecked++;
        const pos = obj.geometry.attributes.position;
        const norm = obj.geometry.attributes.normal;
        assert.ok(pos && pos.count > 0, 'Mesh must have position vertices');
        assert.ok(norm && norm.count === pos.count, 'Mesh must have matching vertex normals');
        obj.geometry.computeBoundingBox();
        const bb = obj.geometry.boundingBox;
        assert.ok(bb && !bb.isEmpty(), 'Mesh bounding box must be non-empty');
        assert.ok(Number.isFinite(bb.min.x) && Number.isFinite(bb.max.y), 'Bounds must be finite');
      }
    });
    assert.ok(meshChecked >= 4);
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHandcraftedStructureFromPrompt,
  compileAiBuildingBlueprint,
  computePieceWorldBox3,
  normalizeBuildingPrecheckManifest,
  validateAndRepairBuilding,
} from './buildingMakerAi';
import {
  STARTER_BLUEPRINTS_2D,
  blueprint2DToStructuralOverlay,
  computeBlueprint2DStats,
} from '../types/blueprint2d';
import { createInitialTerrain } from '../utils/terrain';
import type { PlayerBuiltPiece } from '../types/maker';

const slopedTerrain = (x: number, z: number) => 1.8 + Math.sin(x * 0.25) * 0.4 + z * 0.08;

test('castle turret cone and pitched roofs snap flush onto supporting pieces with zero floating gaps', () => {
  const res = buildHandcraftedStructureFromPrompt(
    'Weathered stone castle keep with corner turret and battlements',
    [0, 1.8, 0],
    slopedTerrain
  );
  assert.equal(res.validation.valid, true, res.validation.errors.join('; '));

  const turrets = res.pieces.filter((p) => p.pieceId === 'cottageTurret');
  const cones = res.pieces.filter((p) => p.pieceId === 'conicalTurretRoof');
  assert.ok(turrets.length >= 6 && cones.length >= 2, 'Castle should include multi-tier turrets and conical roofs');

  for (const cone of cones) {
    const coneBox = computePieceWorldBox3(cone);
    const matchingTurrets = turrets.filter(
      (t) => Math.hypot(t.worldPos[0] - cone.worldPos[0], t.worldPos[2] - cone.worldPos[2]) < 0.5
    );
    assert.ok(matchingTurrets.length >= 2, 'Each turret cone must sit atop a multi-tier turret stack');
    const highestTurretTop = Math.max(...matchingTurrets.map((t) => computePieceWorldBox3(t).max.y));
    const verticalGap = coneBox.min.y - highestTurretTop;
    assert.ok(verticalGap <= 0.001, `Turret cone must not float above top turret tier (gap=${verticalGap.toFixed(3)}m)`);
    assert.ok(verticalGap >= -0.1, `Turret cone should sit cleanly on top turret tier (gap=${verticalGap.toFixed(3)}m)`);
  }

  // Unified single main keep roof (never overlapping multi-gable fragments)
  const mainRoofs = res.pieces.filter(
    (p) => p.pieceId === 'scallopedSlateRoof' || p.pieceId === 'mossyThatchRoof'
  );
  assert.equal(mainRoofs.length, 1, 'Castle should have one unified main keep roof');

  // Zero open-post timberPorchShelter on castles
  assert.equal(
    res.pieces.some((p) => p.pieceId === 'timberPorchShelter'),
    false,
    'Castle must not stack open-post timberPorchShelter'
  );

  // Enclosed 2nd-story stone keep walls above ground floor
  const foundation = res.pieces.find((p) => p.pieceId === 'cottageFoundation')!;
  const upperWalls = res.pieces.filter(
    (p) =>
      (p.pieceId === 'ashlarBankWall' || p.pieceId === 'archedWindowWall') &&
      p.worldPos[1] > foundation.worldPos[1] + 2.0
  );
  assert.ok(upperWalls.length >= 8, `Castle must have enclosed upper-story stone walls (got ${upperWalls.length})`);
});

test('validateAndRepairBuilding removes beams cutting across doorways and props inside door swing', () => {
  const res = buildHandcraftedStructureFromPrompt(
    'Cozy woodland tavern with oak beams',
    [4, 2.0, -3],
    slopedTerrain
  );
  const door = res.pieces.find((p) => p.pieceId === 'archedDoorway' || p.pieceId === 'hobbitDoor');
  assert.ok(door, 'Tavern must include a doorway');

  // Deliberately inject a chest-high horizontal beam across the doorway and a table in the door swing
  const injectedBeam: PlayerBuiltPiece = {
    id: 'bad_door_beam',
    pieceId: 'wallBeamHorizontal',
    worldPos: [door.worldPos[0], door.worldPos[1] + 1.15, door.worldPos[2] + 0.1],
    rotationDeg: door.rotationDeg,
    scale: 1,
    material: 'timberPlank',
    stylePackId: 'timberLodge',
    variantSeed: 1,
    placedAt: Date.now(),
  };
  const injectedProp: PlayerBuiltPiece = {
    id: 'bad_door_table',
    pieceId: 'cottageTable',
    worldPos: [door.worldPos[0], door.worldPos[1], door.worldPos[2] + 0.65],
    rotationDeg: 0,
    scale: 1,
    material: 'timberPlank',
    stylePackId: 'timberLodge',
    variantSeed: 2,
    placedAt: Date.now(),
  };

  const repaired = validateAndRepairBuilding([...res.pieces, injectedBeam, injectedProp], slopedTerrain);
  assert.equal(repaired.valid, true);
  assert.ok(
    repaired.removedForClearance.some((s) => s.includes('bad_door_beam')),
    'Horizontal beam intersecting doorway OpeningClearanceVolume must be removed'
  );
  assert.ok(
    repaired.removedForClearance.some((s) => s.includes('bad_door_table')),
    'Prop inside door-swing OpeningClearanceVolume must be removed'
  );
  assert.equal(repaired.pieces.some((p) => p.id === 'bad_door_beam'), false);
  assert.equal(repaired.pieces.some((p) => p.id === 'bad_door_table'), false);
});

test('all Building Maker AI archetypes pass grounding, stacking, and opening clearance validation', () => {
  const prompts = [
    'Weathered stone castle keep',
    'Timber woodland tavern',
    'Mossy hobbit cottage with ivy',
    'Stone blacksmith forge',
    'Artisan hearth bakery',
    'Herb apothecary cottage',
  ];
  for (const prompt of prompts) {
    const res = buildHandcraftedStructureFromPrompt(prompt, [2, 1.5, 2], slopedTerrain);
    assert.equal(res.validation.valid, true, `${prompt}: ${res.validation.errors.join('; ')}`);
    assert.ok(res.validation.openingVolumes.some((v) => v.kind === 'door'), `${prompt} must register door volume`);
    assert.ok(res.validation.openingVolumes.some((v) => v.kind === 'window'), `${prompt} must register window volume`);
  }
});

test('compileAiBuildingBlueprint builds hero-scale castle with courtyard, multi-tier turrets, carved terrain moat, and drawbridge', () => {
  const terrain = createInitialTerrain();
  const llmJson = {
    name: 'Highwater Citadel',
    summary: 'Grand 3-story castle keep with enclosed courtyard, towering turrets, water moat, and drawbridge.',
    archetype: 'castle',
    wings: [
      {
        id: 'main_keep',
        role: 'mainKeep',
        offsetX: 0,
        offsetZ: -3,
        widthTiles: 6,
        depthTiles: 4,
        stories: 3,
        wallStyle: 'stone',
        roofStyle: 'gableSlate',
        doorSide: 'front',
        doorStyle: 'arched',
        hasPorch: false,
        hasChimney: true,
        interiorRoom: 'throneHall',
      },
    ],
    towers: [
      { id: 'keep_nw', offsetX: -6.2, offsetZ: -7.0, radiusScale: 1.35, stories: 3, roofStyle: 'conicalSlate' },
      { id: 'keep_ne', offsetX: 6.2, offsetZ: -7.0, radiusScale: 1.35, stories: 3, roofStyle: 'conicalSlate' },
    ],
    site: {
      courtyard: {
        enabled: true,
        widthTiles: 11,
        depthTiles: 11,
        perimeterWalls: true,
        wallStories: 2,
        gatehouse: true,
        cornerTowers: true,
        towerStories: 3,
        paving: true,
        fountain: true,
      },
      moat: { enabled: true, width: 3.5, depth: 2.2, margin: 4.8 },
      bridge: { enabled: true, style: 'drawbridge', width: 3.8 },
      exteriorProps: ['lanterns', 'ivy'],
    },
    craftsmanship: {
      stylePack: 'storybookStone',
      wallMaterial: 'mossyFieldstone',
      roofMaterial: 'blueScallopSlate',
      foundationMaterial: 'hewnStone',
      weathering: 0.75,
      mossiness: 0.6,
    },
  };

  const res = compileAiBuildingBlueprint(llmJson, [0, 1.5, 0], terrain);
  assert.equal(res.validation.valid, true, res.validation.errors.join('; '));
  assert.equal(res.moatCarved, true, 'Moat should be carved into terrain');
  assert.equal(res.bridgePlaced, true, 'Drawbridge should span the moat');
  assert.ok(res.nextTerrain?.paintedWaterStrokes?.some((s) => s.id.startsWith('ai_moat_')), 'Moat water stroke must be added to terrain');
  assert.ok(res.pieces.some((p) => p.pieceId === 'timberFootbridge'), 'Drawbridge piece must be placed');
  assert.equal(res.pieces.some((p) => p.pieceId === 'villageEntranceArch'), false, 'Castle gatehouse must NOT use villageEntranceArch');
  const gateDoor = res.pieces.find((p) => p.pieceId === 'archedDoorway' && p.scale >= 1.35);
  assert.ok(gateDoor, 'Castle gatehouse must have a grand scaled arched wooden doorway');
  // Verify ZERO stone walls intersect any doorway OpeningClearanceVolume!
  const doorVols = res.validation.openingVolumes.filter((v) => v.kind === 'door');
  for (const wall of res.pieces.filter((p) => p.pieceId === 'ashlarBankWall')) {
    const wb = computePieceWorldBox3(wall);
    const wcx = (wb.min.x + wb.max.x) * 0.5;
    const wcz = (wb.min.z + wb.max.z) * 0.5;
    for (const dv of doorVols) {
      const inCenter = wcx > dv.box.min.x && wcx < dv.box.max.x && wcz > dv.box.min.z && wcz < dv.box.max.z;
      assert.equal(inCenter && wb.intersectsBox(dv.box), false, `Wall ${wall.id} must NOT block doorway ${dv.sourceId}`);
    }
  }
  assert.ok(res.pieces.filter((p) => p.pieceId === 'cottageTurret').length >= 12, 'Multi-tier castle turrets should stack multiple stories');
});

test('3-tier compiler builds spiral turret stairs, underground dungeon, red carpet runner, and custom 3D throne prop', () => {
  const precheck = normalizeBuildingPrecheckManifest(
    {
      title: 'Royal Keep with Dungeon & Turret Stairs',
      visualNotes: 'Observed tall stone keep with twin slate turrets and arched wood gate.',
      checklist: [
        { id: 'c1', category: 'stairsAndUnderground', label: 'Spiral Turret Stairs', detail: 'Ascends NW turret to lookout', included: true },
        { id: 'c2', category: 'stairsAndUnderground', label: 'Underground Dungeon', detail: 'Stone cellar beneath keep with descending stairs', included: true },
        { id: 'c3', category: 'customProps', label: 'Golden Throne & Red Carpet', detail: 'Custom multi-part throne + crimson runner', included: true },
      ],
    },
    'castle'
  );
  assert.equal(precheck.checklist.length, 3);

  const res = compileAiBuildingBlueprint(
    {
      name: 'Royal Citadel',
      summary: 'Keep with spiral turret stairs, dungeon, red carpet, and golden throne.',
      wings: [
        {
          id: 'keep',
          role: 'mainKeep',
          offsetX: 0,
          offsetZ: 0,
          widthTiles: 6,
          depthTiles: 4,
          stories: 2,
          wallStyle: 'stone',
          roofStyle: 'gableSlate',
          doorSide: 'front',
          interiorRoom: 'throneHall',
        },
      ],
      stairs: [
        { style: 'spiral', offsetX: -5.5, offsetZ: -3.5, baseYOffset: 0, rise: 6.5, radius: 1.2 },
      ],
      runners: [
        { offsetX: 0, offsetZ: 0, yOffset: 0.02, width: 1.8, length: 6.0, colorHex: '#9B1B2B', trimHex: '#D9A441' },
      ],
      undergroundChambers: [
        { label: 'Dungeon', offsetX: 0, offsetZ: -1, widthTiles: 4, depthTiles: 3, depthBelowFloor: 3.4, includeStairs: true },
      ],
      customProps: [
        {
          name: 'Royal Golden Throne',
          offsetX: 0,
          offsetZ: -2.8,
          parts: [
            { shape: 'box', pos: [0, 0.35, 0], size: [1.1, 0.7, 0.9], color: '#C89B3C', metalness: 0.6 },
            { shape: 'box', pos: [0, 1.35, -0.36], size: [1.1, 1.5, 0.18], color: '#C89B3C', metalness: 0.6 },
            { shape: 'box', pos: [0, 0.75, 0.02], size: [0.9, 0.18, 0.75], color: '#9B1B2B', roughness: 0.9 },
          ],
        },
      ],
    },
    [0, 1.0, 0],
    null
  );

  assert.equal(res.validation.valid, true, res.validation.errors.join('; '));
  assert.ok(res.pieces.some((p) => p.pieceId === 'parametricStairs' && p.stairConfig?.style === 'spiral'), 'Spiral staircase must be built');
  assert.ok(res.pieces.some((p) => p.pieceId === 'parametricStairs' && p.stairConfig?.style === 'straight'), 'Descending dungeon stairs must be built');
  assert.ok(res.pieces.some((p) => p.pieceId === 'carpetRunner' && p.customColorHex === '#9B1B2B'), 'Red carpet runner must be built');
  const throne = res.pieces.find((p) => p.pieceId === 'customCraftedProp');
  assert.ok(throne && (throne.customPropParts?.length ?? 0) === 3, 'Custom 3D throne prop must be built from multi-part primitives');
});

test('2D Blueprint starters (Castle, Dungeon, Spaceport, Cottage) compute exact stats and compile cleanly to 3D', () => {
  for (const [key, doc] of Object.entries(STARTER_BLUEPRINTS_2D)) {
    const stats = computeBlueprint2DStats(doc);
    assert.ok(stats.totalSqFt > 200, `${key} blueprint must report realistic sq ft`);
    assert.ok(stats.roomCount >= 2, `${key} blueprint must have rooms`);

    const overlay = blueprint2DToStructuralOverlay(doc);
    const compiled = compileAiBuildingBlueprint(
      overlay,
      [0, 1.0, 0],
      null,
      undefined,
      stats.roomLabels.join(' ')
    );
    assert.equal(compiled.validation.valid, true, `${key} compiled blueprint must pass validation`);
    assert.ok(compiled.pieces.length >= 15, `${key} should compile into modular 3D pieces`);
  }
});

test('two-bedroom cottage home NEVER gets hallucinated moat, drawbridge, or castle turrets', () => {
  const terrain = createInitialTerrain();
  // Simulate an LLM that hallucinated moat, drawbridge, and turrets on a cottage prompt
  const hallucinatedLlmJson = {
    name: 'Two Bedroom Cottage Home',
    wings: [{ id: 'home', widthTiles: 4, depthTiles: 4, stories: 1, wallStyle: 'timberPlaster', roofStyle: 'gableThatch', doorSide: 'front' }],
    towers: [{ id: 'bad_t1', offsetX: -4, offsetZ: 0, stories: 2 }],
    site: {
      moat: { enabled: true, width: 3.5, depth: 2.2 },
      bridge: { enabled: true, style: 'drawbridge' },
    },
  };
  const compiled = compileAiBuildingBlueprint(
    hallucinatedLlmJson,
    [0, 1.0, 0],
    terrain,
    undefined,
    'ORIGINAL USER REQUEST: two bedroom cottage without a moat and without a drawbridge'
  );
  assert.equal(compiled.moatCarved, false, 'Cottage home must NOT carve a moat');
  assert.equal(compiled.bridgePlaced, false, 'Cottage home must NOT place a drawbridge');
  assert.equal(
    compiled.pieces.filter((p) => p.pieceId === 'cottageTurret').length,
    0,
    'Cottage home must NOT spawn castle turrets'
  );
  assert.equal(
    compiled.pieces.filter((p) => p.pieceId === 'timberFootbridge').length,
    0,
    'Cottage home must NOT spawn bridge pieces when user says without a drawbridge'
  );
});

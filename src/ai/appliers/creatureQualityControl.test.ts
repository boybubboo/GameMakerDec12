import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeMonsterResult } from './characterAndCreature';

test('Two-hump fat fluffy camel passes anatomical QC even if LLM fell back to grizzly_bear preset', () => {
  const prompt = 'fat fluffy extra large two hump camel. extra furry. fat feet.';
  const llmBareFallback = {
    name: 'Extra-Fluffy Two-Hump Camel',
    summary: 'A huge, soft, broad-bodied camel with an exceptionally fluffy coat and fat padded feet.',
    presetId: 'grizzly_bear',
    role: 'buddy',
    bodyColor: '#B57B4C',
    bellyColor: '#DFB68C',
    accentColor: '#7A4C2B',
    surfaceCoatMode: 'furLong',
  };

  const { blueprint, summary } = sanitizeMonsterResult(llmBareFallback, undefined, prompt);

  // Must start from tall ungulate rig, NOT short-necked bear, and have zero stag antlers
  assert.equal(blueprint.presetId, 'forest_stag');
  assert.equal(blueprint.hornStyle, 'none');

  // Must have a long S-curved camel neck
  assert.ok(blueprint.neck.length >= 0.66, `Expected camel neck length >= 0.66, got ${blueprint.neck.length}`);
  assert.equal(blueprint.neck.segments, 3);
  assert.ok(blueprint.neck.curvature < 0, `Expected negative camel U/S-dip neck curvature, got ${blueprint.neck.curvature}`);

  // Must have 2 distinct dorsal humps in customAnatomicalLobes
  const humps = (blueprint.customAnatomicalLobes ?? []).filter(
    (l) => l.anchor === 'torso' && l.offset[1] >= 0.12
  );
  assert.equal(humps.length, 2, `Expected 2 distinct dorsal humps, got ${humps.length}`);
  assert.ok(
    Math.abs(humps[0].offset[2] - humps[1].offset[2]) >= 0.4,
    'Two camel humps should be clearly separated front-to-back along the spine'
  );

  // Must satisfy XL scale, fat body, extra-furry coat, and fat padded feet
  assert.ok(blueprint.scale >= 1.5, `Expected XL scale >= 1.5, got ${blueprint.scale}`);
  assert.ok(blueprint.bodyWidth >= 1.3, `Expected fat bodyWidth >= 1.3, got ${blueprint.bodyWidth}`);
  assert.equal(blueprint.surfaceCoat.mode, 'furThickBear');
  assert.ok(blueprint.surfaceCoat.intensity >= 0.85);
  assert.ok(blueprint.frontLegs.pawScale >= 1.55);
  assert.ok((blueprint.frontLegs.pawWidth ?? 1) >= 1.5);
  assert.ok(
    (blueprint.customAnatomicalLobes ?? []).some((l) => l.anchor === 'allPaws'),
    'Expected wide padded foot lobes on allPaws'
  );
  assert.match(summary, /QC Verified/i);
});

test('Woolly mammoth receives curved trunk, ivory tusks, and thick shaggy fur', () => {
  const { blueprint } = sanitizeMonsterResult(
    {
      name: 'Ancient Woolly Mammoth',
      presetId: 'grizzly_bear',
      bodyColor: '#5B3E2B',
    },
    undefined,
    'giant shaggy woolly mammoth with huge curved tusks'
  );

  const lobes = blueprint.customAnatomicalLobes ?? [];
  assert.ok(lobes.some((l) => /trunk/i.test(`${l.id ?? ''} ${l.label ?? ''}`)), 'Expected trunk lobe');
  assert.ok(
    lobes.some((l) => /tusk/i.test(`${l.id ?? ''} ${l.label ?? ''}`) && l.mirrorX),
    'Expected mirrored ivory tusks'
  );
  assert.equal(blueprint.surfaceCoat.mode, 'furThickBear');
  assert.equal(blueprint.frontLegs.pawStyle, 'stump');
});

test('Tall giraffe receives elongated upright neck and mirrored ossicones', () => {
  const { blueprint } = sanitizeMonsterResult(
    {
      name: 'Savannah Giraffe',
      presetId: 'forest_stag',
      bodyColor: '#D9A441',
      accentColor: '#6B3E1E',
    },
    undefined,
    'tall spotted savannah giraffe'
  );

  assert.ok(blueprint.neck.length >= 1.15, `Expected giraffe neck >= 1.15, got ${blueprint.neck.length}`);
  assert.ok(blueprint.neck.pitchDeg >= 60);
  assert.equal(blueprint.hornStyle, 'none');
  assert.ok(
    (blueprint.customAnatomicalLobes ?? []).some(
      (l) => l.anchor === 'head' && /ossicone/i.test(`${l.id ?? ''} ${l.label ?? ''}`)
    ),
    'Expected giraffe ossicone lobes'
  );
});

test('LLM-authored customAnatomicalLobes are sanitized and preserved cleanly', () => {
  const { blueprint } = sanitizeMonsterResult(
    {
      name: 'Crystal Backed Salamander',
      presetId: 'timber_wolf',
      bodyColor: '#225566',
      customAnatomicalLobes: [
        {
          id: 'glow_crest',
          label: 'Dorsal Crystal Crest',
          anchor: 'torso',
          shape: 'capsule',
          offset: [0, 0.2, 0.1],
          endOffset: [0, 0.28, -0.15],
          radii: [0.09, 0.11, 0.04],
          color: '#38BDF8',
        },
      ],
    },
    undefined,
    'glowing blue salamander with a dorsal crystal crest'
  );

  const lobes = blueprint.customAnatomicalLobes ?? [];
  assert.equal(lobes.length, 1);
  assert.equal(lobes[0].id, 'glow_crest');
  assert.equal(lobes[0].color, '#38BDF8');
});

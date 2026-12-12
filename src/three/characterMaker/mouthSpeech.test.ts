import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  buildCharacterRigAndMesh,
  createCharacterPresetDoc,
  createDefaultMouthRecessConfig,
  createDefaultMouthTeethConfig,
  createDefaultMouthTongueConfig,
} from '../characterMakerBuilder';
import { MOUTH_MORPH_TARGET_NAMES } from './mouthRecessGeometry';
import { collectMouthAnimTargets, applySpeechVisemeToMouth } from './mouthAnimator';
import {
  createNeutralSpeechVisemeFrame,
  inferVoiceArchetype,
  inferLineMood,
  planGibberishUtterance,
  SpeechVisemeBus,
} from '../../utils/audio/gibberishSpeech';
import {
  ProceduralRigController,
  createDefaultRigSettings,
  inspectModelSkeleton,
} from '../animation/proceduralRigAnimator';
import { computeCharacterMakerRigSettings } from './rigSettings';

test('inferVoiceArchetype maps character roles, presets, and names to expected archetypes', () => {
  assert.equal(
    inferVoiceArchetype({ presetId: 'feminine', name: 'Lady Aria', entityKind: 'npc' }),
    'feminine',
  );
  assert.equal(
    inferVoiceArchetype({ presetId: 'standardHumanoid', name: 'Blacksmith', entityKind: 'npc' }),
    'masculine',
  );
  assert.equal(
    inferVoiceArchetype({ presetId: 'heavyOrc', name: 'Bandit Guard', entityKind: 'baddie' }),
    'villain',
  );
  assert.equal(
    inferVoiceArchetype({ presetId: 'colossus', name: 'Shadow Overlord', entityKind: 'baddie', isBoss: true }),
    'monster',
  );
  assert.equal(
    inferVoiceArchetype({ presetId: 'storyFox', name: 'Fennec', entityKind: 'npc' }),
    'whimsical',
  );
  assert.equal(
    inferVoiceArchetype({ presetId: 'chibi', name: 'Pip', entityKind: 'npc' }),
    'child',
  );
});

test('inferLineMood detects whimsical, curious, excited, somber, and aggressive tones', () => {
  assert.equal(
    inferLineMood('What brings you to our village today?', 'npc'),
    'curious',
  );
  assert.equal(
    inferLineMood('Hooray, magicsparkles and treasure!', 'npc'),
    'whimsical',
  );
  assert.equal(
    inferLineMood('Watch out, the bridge is collapsing!', 'npc'),
    'excited',
  );
  assert.equal(
    inferLineMood('Alas... we lost the ancient relic...', 'npc'),
    'somber',
  );
  assert.equal(
    inferLineMood('Crush the intruder!', 'baddie'),
    'aggressive',
  );
  assert.equal(
    inferLineMood('You dare enter my lair?', 'baddie', undefined, undefined, true),
    'menacing',
  );
});

test('planGibberishUtterance orders pitches by archetype and maps vowels and question prosody', () => {
  const text = 'Hello friend, how are you doing today?';
  const femPlan = planGibberishUtterance(text, {
    characterVoice: { archetype: 'feminine', mood: 'friendly' },
  });
  const mascPlan = planGibberishUtterance(text, {
    characterVoice: { archetype: 'masculine', mood: 'friendly' },
  });
  const villainPlan = planGibberishUtterance(text, {
    characterVoice: { archetype: 'villain', mood: 'aggressive' },
  });
  const monsterPlan = planGibberishUtterance(text, {
    characterVoice: { archetype: 'monster', mood: 'menacing' },
  });

  assert.ok(femPlan.syllables.length > 4, 'Should generate syllables for words');
  assert.ok(femPlan.basePitchHz > mascPlan.basePitchHz, 'Feminine pitch should be higher than masculine');
  assert.ok(mascPlan.basePitchHz > villainPlan.basePitchHz, 'Masculine pitch should be higher than villain');
  assert.ok(villainPlan.basePitchHz > monsterPlan.basePitchHz, 'Villain pitch should be higher than monster');

  // Question sentence should have rising pitch on final syllable
  const lastSyllable = femPlan.syllables[femPlan.syllables.length - 1];
  assert.ok(
    lastSyllable.pitchEndHz > lastSyllable.pitchHz,
    `Question should rise in pitch at end (${lastSyllable.pitchHz} -> ${lastSyllable.pitchEndHz})`,
  );

  // Check that consecutive takes of the same text produce varied pitch contours and vowel coloration
  const takeA = planGibberishUtterance('Hello there traveler, welcome to Hanklin Village!', {
    characterVoice: { archetype: 'masculine', mood: 'friendly' },
  });
  const takeB = planGibberishUtterance('Hello there traveler, welcome to Hanklin Village!', {
    characterVoice: { archetype: 'masculine', mood: 'friendly' },
  });
  const takeAPitches = takeA.syllables.map((s) => Math.round(s.pitchHz)).join(',');
  const takeBPitches = takeB.syllables.map((s) => Math.round(s.pitchHz)).join(',');
  assert.notEqual(takeAPitches, takeBPitches, 'Consecutive takes of the same line should vary their melodic pitch contour');

  // Verify slower cadence scaling: slowest (0.35) is much slower than default (1.0), and fastest (1.25) is controlled
  const defaultPlan = planGibberishUtterance('Welcome to Hanklin Village!', {
    characterVoice: { archetype: 'masculine', mood: 'friendly', speakingSpeed: 1.0 },
  });
  const slowPlan = planGibberishUtterance('Welcome to Hanklin Village!', {
    characterVoice: { archetype: 'masculine', mood: 'friendly', speakingSpeed: 0.35 },
  });
  const fastPlan = planGibberishUtterance('Welcome to Hanklin Village!', {
    characterVoice: { archetype: 'masculine', mood: 'friendly', speakingSpeed: 1.25 },
  });
  assert.ok(
    slowPlan.totalDurationSec > defaultPlan.totalDurationSec * 1.6,
    `Slowest cadence should be significantly slower than default (${slowPlan.totalDurationSec.toFixed(2)}s vs ${defaultPlan.totalDurationSec.toFixed(2)}s)`,
  );
  assert.ok(
    defaultPlan.totalDurationSec > fastPlan.totalDurationSec,
    `Default cadence should be slower than max speed (${defaultPlan.totalDurationSec.toFixed(2)}s vs ${fastPlan.totalDurationSec.toFixed(2)}s)`,
  );
});

test('3D sculpted mouth generates 6 localized relative morph targets and synchronizes teeth & tongue during speech', () => {
  const doc = createCharacterPresetDoc('standardHumanoid');
  doc.mouthStyle = 'smile';
  doc.mouthOpenAmount = 0.25;
  doc.mouthRecessEnabled = true;
  doc.mouthRecess = {
    ...createDefaultMouthRecessConfig(),
    enabled: true,
    depth: 0.04,
    tongue: {
      ...createDefaultMouthTongueConfig(),
      enabled: true,
    },
    teeth: {
      ...createDefaultMouthTeethConfig(),
      enabled: true,
      archMode: 'both',
    },
  };

  const built = buildCharacterRigAndMesh(doc);
  const geo = built.skinnedMesh.geometry;

  assert.equal(geo.morphTargetsRelative, true, 'Mouth morph targets must be relative');
  assert.ok(Array.isArray(geo.morphAttributes.position), 'Geometry should have position morph attributes');
  assert.equal(
    geo.morphAttributes.position.length,
    MOUTH_MORPH_TARGET_NAMES.length,
    'Should generate all 6 mouth morph targets',
  );

  for (const name of MOUTH_MORPH_TARGET_NAMES) {
    assert.ok(
      typeof built.skinnedMesh.morphTargetDictionary?.[name] === 'number',
      `Morph target dictionary should include ${name}`,
    );
  }

  // Verify morph deltas are strictly localized to the mouth area (feet and crown of head have zero delta)
  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < posAttr.count; i++) {
    const y = posAttr.getY(i);
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  for (let m = 0; m < geo.morphAttributes.position.length; m++) {
    const morphAttr = geo.morphAttributes.position[m] as THREE.BufferAttribute;
    let nonZeroCount = 0;
    for (let i = 0; i < posAttr.count; i++) {
      const y = posAttr.getY(i);
      const dx = morphAttr.getX(i);
      const dy = morphAttr.getY(i);
      const dz = morphAttr.getZ(i);
      const mag = Math.hypot(dx, dy, dz);
      if (mag > 1e-6) nonZeroCount++;
      // Top of cranium or feet must have zero morph displacement
      if (y < minY + 0.4 || y > maxY - 0.04) {
        assert.equal(mag, 0, `Vertex outside mouth region (y=${y.toFixed(3)}) must have 0 morph delta`);
      }
    }
    assert.ok(nonZeroCount > 10, `Morph target ${MOUTH_MORPH_TARGET_NAMES[m]} should displace mouth vertices`);
  }

  // Test mouthAnimator driving morph influences + 3D upper teeth, lower teeth & tongue
  const targets = collectMouthAnimTargets(built.root);
  assert.ok(targets.morphBindings.length >= 4, 'Should bind morph targets on body, upper teeth, lower teeth, and tongue');
  assert.ok(targets.upperTeeth, 'Should locate Mouth3DUpperTeeth');
  assert.ok(targets.lowerTeeth, 'Should locate Mouth3DLowerTeeth');
  assert.ok(targets.tongue, 'Should locate Mouth3DTongue');

  const upperMesh = targets.upperTeeth as THREE.Mesh;
  const lowerMesh = targets.lowerTeeth as THREE.Mesh;
  for (const name of MOUTH_MORPH_TARGET_NAMES) {
    assert.ok(
      typeof upperMesh.morphTargetDictionary?.[name] === 'number',
      `Upper teeth should have morph target ${name}`,
    );
    assert.ok(
      typeof lowerMesh.morphTargetDictionary?.[name] === 'number',
      `Lower teeth should have morph target ${name}`,
    );
  }

  const restUpperY = targets.upperTeeth!.position.y;
  const restLowerY = targets.lowerTeeth!.position.y;
  const restTongueY = targets.tongue!.position.y;

  // Step several frames of active 'ah' vowel viseme with friendly mood
  for (let i = 0; i < 10; i++) {
    applySpeechVisemeToMouth(
      targets,
      {
        openAh: 0.9,
        roundOo: 0,
        wideEe: 0,
        close: 0,
        smile: 0.45,
        snarl: 0,
        energy: 0.85,
        headBob: 0.3,
        headTilt: 0.1,
        isSpeaking: true,
        mood: 'friendly',
      },
      0.032,
    );
  }

  const dict = built.skinnedMesh.morphTargetDictionary!;
  const infl = built.skinnedMesh.morphTargetInfluences!;
  const upperInfl = upperMesh.morphTargetInfluences!;
  const lowerInfl = lowerMesh.morphTargetInfluences!;

  assert.ok(infl[dict.mouthOpenAh] > 0.5, `mouthOpenAh should be active on skin (got ${infl[dict.mouthOpenAh]})`);
  assert.ok(
    upperInfl[upperMesh.morphTargetDictionary!.mouthOpenAh] > 0.5,
    'Upper teeth mouthOpenAh morph should track skin morph',
  );
  assert.ok(
    lowerInfl[lowerMesh.morphTargetDictionary!.mouthOpenAh] > 0.5,
    'Lower teeth mouthOpenAh morph should track skin morph',
  );
  assert.ok(
    upperInfl[upperMesh.morphTargetDictionary!.mouthSmile] > 0.15,
    'Upper teeth mouthSmile morph should curve with smile',
  );
  assert.ok(
    targets.upperTeeth!.position.y > restUpperY + 0.0005,
    `Upper teeth should lift with upper lip during 'ah' (${targets.upperTeeth!.position.y} > ${restUpperY})`,
  );
  assert.ok(
    targets.lowerTeeth!.position.y < restLowerY - 0.002,
    `Lower teeth should drop with lower jaw during 'ah' (${targets.lowerTeeth!.position.y} < ${restLowerY})`,
  );
  assert.ok(
    targets.tongue!.position.y < restTongueY - 0.001,
    `Tongue should drop with lower jaw during 'ah' (${targets.tongue!.position.y} < ${restTongueY})`,
  );

  // Return to silent rest state
  const neutralFrame = createNeutralSpeechVisemeFrame();
  for (let i = 0; i < 20; i++) {
    applySpeechVisemeToMouth(targets, neutralFrame, 0.05);
  }
  assert.ok(infl[dict.mouthOpenAh] < 0.01, 'mouthOpenAh should return to 0 at rest');
  assert.ok(
    upperInfl[upperMesh.morphTargetDictionary!.mouthOpenAh] < 0.01,
    'Upper teeth morph should return to 0 at rest',
  );
  assert.ok(
    Math.abs(targets.upperTeeth!.position.y - restUpperY) < 0.001,
    'Upper teeth should return to rest Y',
  );
  assert.ok(
    Math.abs(targets.lowerTeeth!.position.y - restLowerY) < 0.001,
    'Lower teeth should return to rest Y',
  );
});

test('ProceduralRigController integrates with SpeechVisemeBus for live lip-sync and head bob', () => {
  const doc = createCharacterPresetDoc('standardHumanoid');
  doc.mouthRecessEnabled = true;
  const built = buildCharacterRigAndMesh(doc);

  const info = inspectModelSkeleton(built.root);
  const rigSettings = computeCharacterMakerRigSettings(
    doc,
    createDefaultRigSettings(info, false),
    undefined,
    true,
  );
  const rig = new ProceduralRigController(built.root, built.root, rigSettings);
  rig.setSpeechOwnerKey('npc_villager_1');

  const plan = planGibberishUtterance('Welcome to the castle, traveler!', {
    characterVoice: { archetype: 'feminine', mood: 'whimsical' },
  });

  SpeechVisemeBus.startUtterance('npc_villager_1', plan);
  rig.update(0.04, 'idle', 1);
  rig.update(0.04, 'idle', 1);

  const dict = built.skinnedMesh.morphTargetDictionary!;
  const infl = built.skinnedMesh.morphTargetInfluences!;
  const totalMouthInfluence =
    infl[dict.mouthClose] +
    infl[dict.mouthOpenAh] +
    infl[dict.mouthRoundOo] +
    infl[dict.mouthWideEe] +
    infl[dict.mouthSmile] +
    infl[dict.mouthSnarl];

  assert.ok(totalMouthInfluence > 0.05, 'Mouth morphs should be driven while SpeechVisemeBus utterance is active');

  SpeechVisemeBus.stopUtterance('npc_villager_1');
  for (let i = 0; i < 15; i++) {
    rig.update(0.05, 'idle', 1);
  }

  const settledInfluence =
    infl[dict.mouthClose] +
    infl[dict.mouthOpenAh] +
    infl[dict.mouthRoundOo] +
    infl[dict.mouthWideEe];
  assert.ok(settledInfluence < 0.02, 'Mouth morphs should settle back to 0 when speech stops');
});

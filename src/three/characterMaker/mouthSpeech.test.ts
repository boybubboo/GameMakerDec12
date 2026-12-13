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
import { PHONEME_LIBRARY, guessPhonemes } from '../animation/voiceDirector';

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

test('3D sculpted mouth generates all localized relative morph targets and synchronizes teeth & tongue during speech', () => {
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
    'Should generate all mouth morph targets',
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

  // Verify O/W viseme: roundOo + independent upperMouthCurve & upperTeethCurve (side-locked inverted smile)
  for (let i = 0; i < 12; i++) {
    applySpeechVisemeToMouth(
      targets,
      {
        openAh: 0.45,
        roundOo: 0.9,
        wideEe: 0,
        close: 0,
        smile: 0,
        snarl: 0,
        upperMouthCurve: 0.95,
        upperTeethCurve: 0.65,
        energy: 0.85,
        headBob: 0,
        headTilt: 0,
        isSpeaking: true,
        mood: 'friendly',
      },
      0.032,
    );
  }
  const upperDict = upperMesh.morphTargetDictionary!;
  const lowerDict = lowerMesh.morphTargetDictionary!;
  assert.ok(upperInfl[upperDict.mouthRoundOo] > 0.5, 'Upper teeth mouthRoundOo should track roundOo phoneme');
  assert.ok(lowerInfl[lowerDict.mouthRoundOo] > 0.5, 'Lower teeth mouthRoundOo should track roundOo phoneme');
  assert.ok(
    infl[dict.mouthUpperCurve] > 0.75,
    `Body mouthUpperCurve should track upperMouthCurve (${infl[dict.mouthUpperCurve]})`,
  );
  assert.ok(
    upperInfl[upperDict.mouthUpperCurve] > 0.45 && upperInfl[upperDict.mouthUpperCurve] < 0.8,
    `Upper teeth mouthUpperCurve should independently track upperTeethCurve (${upperInfl[upperDict.mouthUpperCurve]})`,
  );
  assert.equal(
    lowerInfl[lowerDict.mouthUpperCurve],
    0,
    'Lower teeth mouthUpperCurve should stay 0',
  );

  // Verify geometry side-locking on mouthUpperCurve: center arches UP (+Y), sides lock at 0
  const metrics = geo.userData.mouthMetrics as { halfWidth: number };
  const bodyCurveAttr = geo.morphAttributes.position[dict.mouthUpperCurve] as THREE.BufferAttribute;
  let maxCenterLift = 0;
  let maxSideDelta = 0;
  for (let i = 0; i < posAttr.count; i++) {
    const absX = Math.abs(posAttr.getX(i));
    const dy = bodyCurveAttr.getY(i);
    if (absX < metrics.halfWidth * 0.2 && dy > maxCenterLift) maxCenterLift = dy;
    if (absX >= metrics.halfWidth * 0.93) maxSideDelta = Math.max(maxSideDelta, Math.abs(dy));
  }
  assert.ok(maxCenterLift > 0.005, `Upper lip center must arch up in mouthUpperCurve (got ${maxCenterLift})`);
  assert.equal(maxSideDelta, 0, 'Mouth corners/sides must lock at 0 in mouthUpperCurve');

  const teethPosAttr = upperMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
  assert.ok(Array.isArray(upperMesh.geometry.morphAttributes.position));
  const teethCurveAttr = upperMesh.geometry.morphAttributes.position[upperDict.mouthUpperCurve] as THREE.BufferAttribute;
  let teethCenterLift = 0;
  let teethEdgeDelta = 0;
  let maxTeethX = 0;
  for (let i = 0; i < teethPosAttr.count; i++) {
    maxTeethX = Math.max(maxTeethX, Math.abs(teethPosAttr.getX(i)));
  }
  for (let i = 0; i < teethPosAttr.count; i++) {
    const absX = Math.abs(teethPosAttr.getX(i));
    const dy = teethCurveAttr.getY(i);
    if (absX < maxTeethX * 0.25 && dy > teethCenterLift) teethCenterLift = dy;
    if (absX >= maxTeethX * 0.985) teethEdgeDelta = Math.max(teethEdgeDelta, Math.abs(dy));
  }
  assert.ok(teethCenterLift > 0.005, `Upper teeth center must arch up in mouthUpperCurve (got ${teethCenterLift})`);
  assert.equal(teethEdgeDelta, 0, 'Outermost upper teeth sides must lock at 0 in mouthUpperCurve');

  // Verify lowerTeethCurve drives Mouth3DLowerTeeth's side-locked mouthLowerCurve morph independently
  for (let i = 0; i < 12; i++) {
    applySpeechVisemeToMouth(
      targets,
      {
        openAh: 0.45,
        roundOo: 0.9,
        wideEe: 0,
        close: 0,
        smile: 0,
        snarl: 0,
        upperTeethCurve: 0.4,
        lowerTeethCurve: -0.85,
        energy: 0.85,
        headBob: 0,
        headTilt: 0,
        isSpeaking: true,
        mood: 'friendly',
      },
      0.032,
    );
  }
  assert.ok(
    lowerInfl[lowerDict.mouthLowerCurve] < -0.6,
    `Lower teeth mouthLowerCurve should track negative lowerTeethCurve (${lowerInfl[lowerDict.mouthLowerCurve]})`,
  );
  assert.equal(
    upperInfl[upperDict.mouthLowerCurve],
    0,
    'Upper teeth mouthLowerCurve should stay 0',
  );
  const lowerPosAttr = lowerMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
  assert.ok(Array.isArray(lowerMesh.geometry.morphAttributes.position));
  const lowerCurveAttr = lowerMesh.geometry.morphAttributes.position[lowerDict.mouthLowerCurve] as THREE.BufferAttribute;
  let lowerCenterLift = 0;
  let lowerEdgeDelta = 0;
  let maxLowerX = 0;
  for (let i = 0; i < lowerPosAttr.count; i++) {
    maxLowerX = Math.max(maxLowerX, Math.abs(lowerPosAttr.getX(i)));
  }
  for (let i = 0; i < lowerPosAttr.count; i++) {
    const absX = Math.abs(lowerPosAttr.getX(i));
    const dy = lowerCurveAttr.getY(i);
    if (absX < maxLowerX * 0.25 && dy > lowerCenterLift) lowerCenterLift = dy;
    if (absX >= maxLowerX * 0.985) lowerEdgeDelta = Math.max(lowerEdgeDelta, Math.abs(dy));
  }
  assert.ok(lowerCenterLift > 0.005, `Lower teeth center must curve in mouthLowerCurve (got ${lowerCenterLift})`);
  assert.equal(lowerEdgeDelta, 0, 'Outermost lower teeth sides must lock at 0 in mouthLowerCurve');

  // Verify upperTeethThickness & lowerTeethThickness adjust crown height while keeping gum line anchored
  for (let i = 0; i < 15; i++) {
    applySpeechVisemeToMouth(
      targets,
      {
        openAh: 0,
        roundOo: 0,
        wideEe: 0,
        close: 0,
        smile: 0,
        snarl: 0,
        upperTeethThickness: -0.6,
        lowerTeethThickness: 0.7,
        energy: 0.5,
        headBob: 0,
        headTilt: 0,
        isSpeaking: true,
        mood: 'friendly',
      },
      0.032,
    );
  }
  assert.ok(targets.upperTeeth!.scale.y < 0.65, `Upper teeth scale.y should shrink when short (${targets.upperTeeth!.scale.y})`);
  assert.ok(targets.lowerTeeth!.scale.y > 1.45, `Lower teeth scale.y should grow when tall (${targets.lowerTeeth!.scale.y})`);
  const upperGumWorldY = targets.upperTeethRootY * targets.upperTeeth!.scale.y + targets.upperTeeth!.position.y;
  const lowerGumWorldY = targets.lowerTeethRootY * targets.lowerTeeth!.scale.y + targets.lowerTeeth!.position.y;
  assert.ok(
    Math.abs(upperGumWorldY - (targets.upperTeethRestPos.y + targets.upperTeethRootY)) < 0.001,
    'Upper teeth gum line should remain anchored while upper teeth height changes',
  );
  assert.ok(
    Math.abs(lowerGumWorldY - (targets.lowerTeethRestPos.y + targets.lowerTeethRootY)) < 0.001,
    'Lower teeth gum line should remain anchored while lower teeth height changes',
  );

  // Also verify external GLB teeth bone rigs scale vertically with upperTeethThickness / lowerTeethThickness
  const extRoot = new THREE.Group();
  const extHead = new THREE.Bone();
  extHead.name = 'CC_Base_Head';
  const extUpperToothBone = new THREE.Bone();
  extUpperToothBone.name = 'CC_Base_Teeth01';
  extUpperToothBone.position.set(0, 0.05, 0.02);
  const extLowerToothBone = new THREE.Bone();
  extLowerToothBone.name = 'CC_Base_Teeth02';
  extLowerToothBone.position.set(0, -0.05, 0.02);
  extHead.add(extUpperToothBone, extLowerToothBone);
  extRoot.add(extHead);
  const extTargets = collectMouthAnimTargets(extRoot);
  for (let i = 0; i < 15; i++) {
    applySpeechVisemeToMouth(
      extTargets,
      {
        openAh: 0,
        roundOo: 0,
        wideEe: 0,
        close: 0,
        smile: 0,
        snarl: 0,
        upperTeethThickness: 0.8,
        lowerTeethThickness: -0.7,
        energy: 0.5,
        headBob: 0,
        headTilt: 0,
        isSpeaking: true,
        mood: 'friendly',
      },
      0.032,
    );
  }
  assert.ok(extUpperToothBone.scale.y > 1.4, `External upper teeth bone should scale taller (${extUpperToothBone.scale.y})`);
  assert.ok(extLowerToothBone.scale.y < 0.6, `External lower teeth bone should scale shorter (${extLowerToothBone.scale.y})`);

  // Verify mouthSize scales the exact active mouth pose proportionally around mouth center (e.g. pursed W/Wow)
  for (let i = 0; i < 20; i++) {
    applySpeechVisemeToMouth(
      targets,
      {
        openAh: 0.6,
        roundOo: 0.9,
        wideEe: 0,
        close: 0,
        smile: 0,
        snarl: 0,
        upperMouthCurve: 0.7,
        upperTeethCurve: 0.5,
        mouthSize: 0,
        energy: 0.8,
        headBob: 0,
        headTilt: 0,
        isSpeaking: true,
        mood: 'friendly',
      },
      0.032,
    );
  }
  const baseOpenAh = infl[dict.mouthOpenAh];
  const baseRoundOo = infl[dict.mouthRoundOo];
  const baseUpperCurve = infl[dict.mouthUpperCurve];
  assert.ok(Math.abs(infl[dict.mouthScale]) < 0.02, `Base mouthScale should be ~0 (got ${infl[dict.mouthScale]})`);

  for (let i = 0; i < 20; i++) {
    applySpeechVisemeToMouth(
      targets,
      {
        openAh: 0.6,
        roundOo: 0.9,
        wideEe: 0,
        close: 0,
        smile: 0,
        snarl: 0,
        upperMouthCurve: 0.7,
        upperTeethCurve: 0.5,
        mouthSize: -0.4,
        energy: 0.8,
        headBob: 0,
        headTilt: 0,
        isSpeaking: true,
        mood: 'friendly',
      },
      0.032,
    );
  }
  assert.ok(infl[dict.mouthScale] < -0.35, `Shrinking mouthSize should drive negative mouthScale (${infl[dict.mouthScale]})`);
  assert.ok(upperInfl[upperDict.mouthScale] < -0.35, 'Upper teeth mouthScale should shrink with mouthSize');
  assert.ok(lowerInfl[lowerDict.mouthScale] < -0.35, 'Lower teeth mouthScale should shrink with mouthSize');
  assert.ok(
    Math.abs(infl[dict.mouthOpenAh] - baseOpenAh * 0.6) < 0.05 &&
      Math.abs(infl[dict.mouthRoundOo] - baseRoundOo * 0.6) < 0.06 &&
      Math.abs(infl[dict.mouthUpperCurve] - baseUpperCurve * 0.6) < 0.05,
    'Active mouth morphs should scale proportionally (~0.6x) when mouthSize = -0.4',
  );

  for (let i = 0; i < 20; i++) {
    applySpeechVisemeToMouth(
      targets,
      {
        openAh: 0.6,
        roundOo: 0.9,
        wideEe: 0,
        close: 0,
        smile: 0,
        snarl: 0,
        upperMouthCurve: 0.7,
        upperTeethCurve: 0.5,
        mouthSize: 0.4,
        energy: 0.8,
        headBob: 0,
        headTilt: 0,
        isSpeaking: true,
        mood: 'friendly',
      },
      0.032,
    );
  }
  assert.ok(infl[dict.mouthScale] > 0.35, `Enlarging mouthSize should drive positive mouthScale (${infl[dict.mouthScale]})`);
  assert.ok(
    Math.abs(infl[dict.mouthOpenAh] - baseOpenAh * 1.4) < 0.07 &&
      Math.abs(infl[dict.mouthRoundOo] - baseRoundOo * 1.4) < 0.09 &&
      Math.abs(infl[dict.mouthUpperCurve] - baseUpperCurve * 1.4) < 0.07,
    'Active mouth morphs should scale proportionally (~1.4x) when mouthSize = +0.4',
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

test('Lower teeth build by default on all preset characters and R viseme is separated from C D G', () => {
  const doc = createCharacterPresetDoc('standardHumanoid');
  doc.mouthRecessEnabled = true;
  if (doc.mouthRecess) doc.mouthRecess.enabled = true;
  assert.equal(
    doc.mouthRecess?.teeth?.archMode,
    'both',
    'Default character teeth archMode should include both upper and lower teeth',
  );
  const built = buildCharacterRigAndMesh(doc);
  const targets = collectMouthAnimTargets(built.root);
  assert.ok(targets.upperTeeth, 'Default character should build Mouth3DUpperTeeth');
  assert.ok(targets.lowerTeeth, 'Default character should build Mouth3DLowerTeeth');

  const rPhoneme = PHONEME_LIBRARY.find((p) => p.id === 'r');
  const cdgPhoneme = PHONEME_LIBRARY.find((p) => p.id === 'cdg');
  assert.ok(rPhoneme && rPhoneme.label === 'R', 'PHONEME_LIBRARY should include a dedicated R viseme');
  assert.ok(
    cdgPhoneme && !cdgPhoneme.label.split(/\s+/).includes('R'),
    `C D G K N S T viseme label should not contain R (got "${cdgPhoneme?.label}")`,
  );
  assert.deepEqual(guessPhonemes('run'), ['r', 'u', 'cdg']);
});

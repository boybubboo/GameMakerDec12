import {
  CHARACTER_PRESETS,
  createCharacterPresetDoc,
  createDefaultAddonConfig,
  createDefaultSpikesConfig,
  createHairPresetConfig,
  createMuzzlePreset,
} from '../../three/characterMakerBuilder';
import { hasSavedCharacterSpeciesDefault } from '../../utils/vaults/defaultCharacterPresets';
import {
  createBeardPresetConfig,
  createMustachePresetConfig,
  createSideburnsPresetConfig,
  resolveFacialHairConfig,
} from '../../three/characters/facialHairBuilder';
import {
  MONSTER_PRESETS,
  createDefaultMonsterBlueprint,
  resolveMonsterBlueprint,
  type ResolvedMonsterBlueprint,
} from '../../three/quadrupedMonsterBuilder';
import {
  MONSTER_ABILITY_CATALOG,
  MONSTER_ATTACK_CATALOG,
} from '../../three/rendering/monsterAttackVfx';
import {
  sanitizeCustomAnatomicalLobes,
  validateAndRefineCreatureBlueprint,
} from './creatureQualityControl';
import type {
  BaddieWindupClueStyle,
  BonePoseAngles,
  CharacterBeardStyle,
  CharacterBeakStyle,
  CharacterBodyGearStyle,
  CharacterDetailMaterialSpec,
  CharacterDetailMaterialsConfig,
  CharacterEarStyle,
  CharacterEyebrowExpression,
  CharacterEyewearStyle,
  CharacterFootStyle,
  CharacterHairStyle,
  CharacterHandStyle,
  CharacterHeadGearStyle,
  CharacterHornStyle,
  CharacterLimbProfile,
  CharacterMakerDoc,
  CharacterMaterialFinish,
  CharacterMouthStyle,
  CharacterSurfaceFinishPreset,
  CharacterMustacheStyle,
  CharacterMuzzlePresetId,
  CharacterNoseStyle,
  CharacterNostrilStyle,
  CharacterPresetId,
  CharacterSideburnsStyle,
  CharacterSpikesStyle,
  CharacterSpikesZone,
  CharacterSurfaceCoatMode,
  CharacterTailStyle,
  CharacterWingStyle,
  CreatureExpressionMood,
  CustomClipSlot,
  CustomMotionPreset,
  CustomPoseKeyframe,
  MonsterAbilityId,
  MonsterAttackType,
  MonsterBlueprint,
  MonsterEarStyle,
  MonsterHeadStyle,
  MonsterHornStyle,
  MonsterPawStyle,
  MonsterTailStyle,
  MonsterWingStyle,
  MotionEasing,
  RigBoneRole,
} from '../../types/maker';
import type {
  CharacterPromptGuide,
} from '../studioBridge';
import {
  uid,
} from '../../utils/terrain';
import { num, str, hexColor, oneOf, vec3 } from './shared';

const VALID_CHAR_PRESETS = CHARACTER_PRESETS.map((p) => p.id);

export interface SanitizedCharacterResult {
  name: string;
  summary: string;
  doc: CharacterMakerDoc;
}

function normalizeMeterWidth(
  rawVal: unknown,
  baseMeter: number,
  minMeter: number,
  maxMeter: number
): number {
  const n = typeof rawVal === 'number' && Number.isFinite(rawVal) ? rawVal : Number(rawVal);
  if (!Number.isFinite(n) || n <= 0) {
    return Math.max(minMeter, Math.min(maxMeter, baseMeter));
  }
  // If AI mistakenly output a scale multiplier (> 0.45) instead of half-width meters, convert relative to baseMeter
  const meters = n > 0.45 ? baseMeter * Math.max(0.65, Math.min(1.55, n)) : n;
  return Number(Math.max(minMeter, Math.min(maxMeter, meters)).toFixed(3));
}

function resolvePreferredHumanoidPreset(
  requestedStyle?: 'stylized' | 'realistic' | null
): CharacterPresetId {
  if (requestedStyle === 'stylized') return 'stylizedHumanoid';
  if (requestedStyle === 'realistic') return 'standardHumanoid';
  const hasStylized = hasSavedCharacterSpeciesDefault('stylizedHumanoid');
  const hasRealistic = hasSavedCharacterSpeciesDefault('standardHumanoid');
  if (hasStylized && !hasRealistic) return 'stylizedHumanoid';
  return 'standardHumanoid';
}

function inferDefaultCharacterPreset(
  raw: Record<string, unknown>,
  guide?: CharacterPromptGuide,
  userPrompt?: string,
  requestedStyle?: 'stylized' | 'realistic' | null
): CharacterPresetId {
  if (guide?.archetype === 'humanoid') {
    return resolvePreferredHumanoidPreset(requestedStyle);
  }
  if (guide?.archetype === 'bird') return 'storyTweety';
  if (guide?.archetype === 'bug') return 'pocketCritter';
  if (guide?.archetype === 'fantasy') return 'hornedMonster';
  if (guide?.archetype === 'animal') return 'storyBear';

  const text = `${userPrompt ?? ''} ${String(raw.name ?? '')} ${String(raw.summary ?? '')}`.toLowerCase();
  if (/\b(elf|ranger|fairy)\b/.test(text) && requestedStyle !== 'stylized') return 'forestElf';
  if (/\b(owl)\b/.test(text)) return 'storyOwl';
  if (/\b(bird|bluebird|songbird|canary|tweety|robin|sparrow|eagle|falcon|hawk|duck|chicken)\b/.test(text)) return 'storyTweety';
  if (/\b(bear|panda)\b/.test(text)) return 'storyBear';
  if (/\b(fox|wolf)\b/.test(text)) return 'storyFox';
  if (/\b(rabbit|bunny|hare)\b/.test(text)) return 'storyRabbit';
  if (/\b(horse|pony|unicorn|nigel)\b/.test(text)) return 'storyHorse';
  if (/\b(cat|kitten|kitty|feline)\b/.test(text)) return 'storyCat';
  if (/\b(dog|puppy|pup|canine|hound)\b/.test(text)) return 'storyDog';
  if (/\b(squirrel|chipmunk)\b/.test(text)) return 'storySquirrel';
  if (/\b(dragon|lizard|gecko|dino|reptile)\b/.test(text)) return 'storyGecko';
  if (/\b(demon|monster|ogre|gargoyle|goblin|troll)\b/.test(text)) return 'hornedMonster';
  if (
    /\b(knight|paladin|warrior|soldier|wizard|mage|archer|king|queen|prince|princess|pirate|human|girl|boy|man|woman|villager|hero|adventurer|sailor|chef|witch|rogue)\b/.test(
      text
    )
  ) {
    return resolvePreferredHumanoidPreset(requestedStyle);
  }
  return resolvePreferredHumanoidPreset(requestedStyle);
}

export function sanitizeCharacterMakerResult(
  raw: Record<string, unknown>,
  baseDoc?: CharacterMakerDoc,
  characterGuide?: CharacterPromptGuide,
  userPrompt?: string
): SanitizedCharacterResult {
  const cueText = `${userPrompt ?? ''} ${String(raw.name ?? '')} ${String(raw.summary ?? '')}`.toLowerCase();
  const promptMentionsStylized = /\b(stylized|stylised|cartoon|toony)\b/.test(cueText);
  const promptMentionsRealistic = /\b(realistic|realism)\b/.test(cueText);
  const guideStyle =
    characterGuide?.humanoidStyle && characterGuide.humanoidStyle !== 'auto'
      ? characterGuide.humanoidStyle
      : null;
  const rawStyle =
    raw.humanoidStyle === 'stylized' || raw.humanoidStyle === 'realistic'
      ? raw.humanoidStyle
      : raw.presetId === 'stylizedHumanoid'
        ? 'stylized'
        : null;
  const baseStyle =
    baseDoc?.humanoidStyle ??
    (baseDoc?.presetId === 'stylizedHumanoid' ? 'stylized' : null);

  const requestedStyle: 'stylized' | 'realistic' | null =
    guideStyle ??
    (promptMentionsStylized && !promptMentionsRealistic ? 'stylized' : null) ??
    (promptMentionsRealistic && !promptMentionsStylized ? 'realistic' : null) ??
    rawStyle ??
    baseStyle;

  const promptInferredPreset = inferDefaultCharacterPreset(
    raw,
    characterGuide,
    userPrompt,
    requestedStyle
  );
  const promptMentionsExplicitSpecies =
    /\b(horse|pony|unicorn|nigel|cat|kitten|kitty|feline|dog|puppy|pup|canine|hound|rabbit|bunny|hare|fox|wolf|bear|panda|squirrel|chipmunk|bird|tweety|owl|eagle|falcon|hawk|duck|chicken|gecko|lizard|dragon|monster|elf|human|girl|boy|man|woman)\b/i.test(
      cueText
    );

  const inferredFallback =
    (promptMentionsExplicitSpecies && baseDoc?.presetId !== promptInferredPreset
      ? promptInferredPreset
      : null) ??
    baseDoc?.presetId ??
    promptInferredPreset;

  let presetId = oneOf<CharacterPresetId>(
    raw.presetId,
    VALID_CHAR_PRESETS,
    inferredFallback
  );
  const isHumanoidCandidate = (id: CharacterPresetId) =>
    id === 'stylizedHumanoid' ||
    id === 'standardHumanoid' ||
    id === 'adventurer' ||
    id === 'forestElf';

  const speciesChanged = Boolean(baseDoc && baseDoc.presetId !== presetId);
  const isModify = Boolean(baseDoc && !speciesChanged);

  if (!baseDoc || speciesChanged) {
    if (characterGuide?.archetype === 'humanoid') {
      if (!isHumanoidCandidate(presetId)) {
        presetId = resolvePreferredHumanoidPreset(requestedStyle);
      }
      if (guideStyle === 'stylized') {
        presetId = 'stylizedHumanoid';
      } else if (guideStyle === 'realistic') {
        presetId = 'standardHumanoid';
      }
    } else if (characterGuide?.archetype === 'bird') {
      if (presetId !== 'storyOwl' && presetId !== 'storyTweety') {
        presetId = 'storyTweety';
      }
    } else if (isHumanoidCandidate(presetId)) {
      if (requestedStyle === 'stylized') {
        presetId = 'stylizedHumanoid';
      } else if (requestedStyle === 'realistic' && (guideStyle === 'realistic' || promptMentionsRealistic)) {
        presetId = 'standardHumanoid';
      } else if (
        presetId === 'standardHumanoid' &&
        !promptMentionsRealistic &&
        !rawStyle &&
        hasSavedCharacterSpeciesDefault('stylizedHumanoid') &&
        !hasSavedCharacterSpeciesDefault('standardHumanoid')
      ) {
        presetId = 'stylizedHumanoid';
      }
    }
  }

  const base = isModify && baseDoc ? baseDoc : createCharacterPresetDoc(presetId);
  const isHumanoidPreset = isHumanoidCandidate(presetId);
  const isStylizedHumanoid =
    presetId === 'stylizedHumanoid' ||
    (isHumanoidPreset && (requestedStyle === 'stylized' || base.humanoidStyle === 'stylized'));
  const hasSavedStyleDefault =
    !isModify &&
    (presetId === 'stylizedHumanoid' || presetId === 'standardHumanoid') &&
    hasSavedCharacterSpeciesDefault(presetId);

  const hasExplicitCoat =
    typeof raw.coatColor === 'string' || typeof raw.torsoColor === 'string';
  const hasExplicitHead =
    typeof raw.headColor === 'string' || typeof raw.skinColor === 'string';
  const hasExplicitLimbs = typeof raw.limbsColor === 'string';

  const coatColor = hexColor(
    raw.coatColor ?? raw.torsoColor,
    base.torso.color || base.head.color || '#64748B'
  );
  const headColor = hasExplicitHead
    ? hexColor(raw.headColor ?? raw.skinColor, base.head.color)
    : !isModify && hasExplicitCoat && !isHumanoidPreset
      ? coatColor
      : undefined;
  const headColorChanged =
    Boolean(headColor) && headColor!.toLowerCase() !== base.head.color.toLowerCase();
  const limbsColor = hasExplicitLimbs
    ? hexColor(raw.limbsColor, base.upperLeg.color)
    : !isModify && hasExplicitCoat && !isHumanoidPreset
      ? coatColor
      : undefined;

  const partScales =
    raw.partScales && typeof raw.partScales === 'object'
      ? (raw.partScales as Record<string, unknown>)
      : {};

  const applyScale = <T extends CharacterLimbProfile>(
    part: T,
    key: string,
    overrideColor?: string
  ): T => {
    const rawScale = partScales[key];
    if (rawScale === undefined && !overrideColor) return part;
    if (rawScale === undefined && overrideColor) {
      return { ...part, color: overrideColor };
    }
    const s = vec3(rawScale, [1, 1, 1], 0.72, 1.48);
    const avgXZ = Math.max(0.7, (s[0] + s[2]) * 0.5);
    return {
      ...part,
      startRadius: Number((part.startRadius * avgXZ).toFixed(3)),
      midRadius: Number((part.midRadius * avgXZ).toFixed(3)),
      endRadius: Number((part.endRadius * avgXZ).toFixed(3)),
      length: Number((part.length * s[1]).toFixed(3)),
      squashX: Number(
        Math.max(0.55, Math.min(1.65, (part.squashX ?? 1) * (s[0] / avgXZ))).toFixed(3)
      ),
      squashZ: Number(
        Math.max(0.55, Math.min(1.65, (part.squashZ ?? 1) * (s[2] / avgXZ))).toFixed(3)
      ),
      color: overrideColor ?? part.color,
    };
  };

  const torsoColor = !isModify || hasExplicitCoat ? coatColor : undefined;
  const upperArmColor = limbsColor ?? torsoColor;
  const lowerArmColor = limbsColor ?? (hasExplicitCoat && !isHumanoidPreset ? coatColor : undefined);
  const hipsAndLegColor = limbsColor ?? (!isHumanoidPreset && hasExplicitCoat ? coatColor : undefined);
  const partBellyColor =
    !isModify || typeof raw.bellyColor === 'string'
      ? hexColor(raw.bellyColor, base.bellyColor)
      : undefined;

  const muzzlePresetRaw = oneOf<CharacterMuzzlePresetId>(
    raw.muzzlePreset,
    [
      'none',
      'bunnySplit',
      'squirrelPuff',
      'catWhiskerPad',
      'foxTaper',
      'dogSnout',
      'horseMuzzle',
      'bearBroad',
      'lizardSnout',
      'custom',
    ],
    base.muzzle?.preset ?? 'none'
  );
  const snoutColorResolved = hexColor(
    raw.snoutColor,
    headColor ?? base.snoutColor ?? base.head.color
  );
  const resolvedMuzzle =
    typeof raw.muzzlePreset === 'string' && muzzlePresetRaw !== 'custom'
      ? createMuzzlePreset(muzzlePresetRaw, snoutColorResolved)
      : base.muzzle
        ? { ...base.muzzle, color: snoutColorResolved }
        : createMuzzlePreset('none', snoutColorResolved);

  const normalizedSnoutWidth = (() => {
    const rawW = typeof raw.snoutWidth === 'number' ? raw.snoutWidth : Number(raw.snoutWidth);
    if (!Number.isFinite(rawW)) return base.snoutWidth;
    const scaled = rawW > 0.3 ? base.snoutWidth * Math.min(1.6, rawW) : rawW;
    return Number(Math.max(0.035, Math.min(0.16, scaled)).toFixed(3));
  })();
  const normalizedSnoutLength = (() => {
    if (muzzlePresetRaw === 'none' && typeof raw.snoutLength !== 'number') {
      return isHumanoidPreset ? 0 : base.snoutLength;
    }
    const rawL = typeof raw.snoutLength === 'number' ? raw.snoutLength : Number(raw.snoutLength);
    if (!Number.isFinite(rawL)) return resolvedMuzzle.length || base.snoutLength;
    const scaled = rawL > 0.35 ? 0.14 * Math.min(1.5, rawL) : rawL;
    return Number(Math.max(0, Math.min(0.24, scaled)).toFixed(3));
  })();

  const beakStyle = oneOf<CharacterBeakStyle>(
    raw.beakStyle,
    ['none', 'songbird', 'duck', 'owl', 'eagleHawk', 'storkCrane', 'pelican'],
    base.beakStyle ?? 'none'
  );
  const noseStyle = oneOf<CharacterNoseStyle>(
    raw.noseStyle,
    [
      'none',
      'buttonSphere',
      'oval',
      'flatButton',
      'longHuman',
      'bulbous',
      'triangleAnimal',
      'wideSnoutNose',
    ],
    base.noseStyle ?? (isHumanoidPreset ? 'longHuman' : 'buttonSphere')
  );

  // Addons (eyewear, headgear, bodyGear)
  const rawAddons =
    raw.addons && typeof raw.addons === 'object'
      ? (raw.addons as Record<string, unknown>)
      : {};
  const baseAddons = base.addons ?? createDefaultAddonConfig();
  const addons = {
    ...baseAddons,
    eyewear: oneOf<CharacterEyewearStyle>(
      rawAddons.eyewear,
      ['none', 'classicGlasses', 'roundGlasses', 'goggles', 'cyberVisor', 'monocle'],
      baseAddons.eyewear
    ),
    eyewearColor: hexColor(rawAddons.eyewearColor, baseAddons.eyewearColor),
    eyewearLensColor: hexColor(rawAddons.eyewearLensColor, baseAddons.eyewearLensColor),
    headGear: oneOf<CharacterHeadGearStyle>(
      rawAddons.headGear,
      ['none', 'adventurerCap', 'wizardHat', 'witchHat', 'strawHat', 'beret', 'crown', 'halo', 'flowerCrown'],
      baseAddons.headGear
    ),
    headGearColor: hexColor(rawAddons.headGearColor, baseAddons.headGearColor),
    headGearAccentColor: hexColor(
      rawAddons.headGearAccentColor,
      baseAddons.headGearAccentColor
    ),
    bodyGear: oneOf<CharacterBodyGearStyle>(
      rawAddons.bodyGear,
      ['none', 'backpack', 'quiver', 'cape', 'scarf', 'pauldrons'],
      baseAddons.bodyGear
    ),
    bodyGearColor: hexColor(rawAddons.bodyGearColor, baseAddons.bodyGearColor),
    bodyGearAccentColor: hexColor(
      rawAddons.bodyGearAccentColor,
      baseAddons.bodyGearAccentColor
    ),
  };

  // Spikes
  const rawSpikes =
    raw.spikes && typeof raw.spikes === 'object'
      ? (raw.spikes as Record<string, unknown>)
      : {};
  const baseSpikes = base.spikes ?? createDefaultSpikesConfig();
  const spikes = {
    ...baseSpikes,
    enabled:
      typeof rawSpikes.enabled === 'boolean' ? rawSpikes.enabled : baseSpikes.enabled,
    style: oneOf<CharacterSpikesStyle>(
      rawSpikes.style,
      ['porcupineQuills', 'boneSpikes', 'dorsalFins', 'crystalSpines'],
      baseSpikes.style
    ),
    zone: oneOf<CharacterSpikesZone>(
      rawSpikes.zone,
      ['spine', 'headAndBack', 'shouldersAndBack', 'fullBody'],
      baseSpikes.zone
    ),
    color: hexColor(rawSpikes.color, baseSpikes.color),
    tipColor: hexColor(rawSpikes.tipColor, baseSpikes.tipColor),
  };

  // Hair & Facial Hair
  const hairStyle = (() => {
    const aliasMap: Record<string, CharacterHairStyle> = {
      tuft: 'spikyTufts',
      bob: 'bobCut',
      spiky: 'messySpiky',
      curly: 'curlyAfro',
      longFlowing: 'longStraight',
      twinTails: 'twinPigtails',
    };
    const rawHair =
      typeof raw.hairStyle === 'string'
        ? aliasMap[raw.hairStyle] ?? raw.hairStyle
        : raw.hairStyle;
    return oneOf<CharacterHairStyle>(
      rawHair,
      [
        'none',
        'shortCrop',
        'sidePart',
        'sweptSidePart',
        'pompadour',
        'messySpiky',
        'undercut',
        'buzzFade',
        'surferCurtains',
        'longStraight',
        'longEndCurls',
        'bobCut',
        'bobFlip',
        'wavyShoulder',
        'twinPigtails',
        'highBun',
        'braidedCrown',
        'ponytail',
        'curlyAfro',
        'spikyTufts',
        'mohawk',
        'curlSwirl',
        'mushroomCap',
        'horseMane',
        'lionMane',
        'featherTuft',
        'fluffyBangs',
      ],
      base.hairStyle
    );
  })();
  const hairColor = hexColor(raw.hairColor, base.hairColor);

  const rawFacialHair =
    raw.facialHair && typeof raw.facialHair === 'object'
      ? (raw.facialHair as Record<string, unknown>)
      : null;
  const resolvedBaseFacial = resolveFacialHairConfig({ ...base, hairColor });
  const mustacheStyle = oneOf<CharacterMustacheStyle>(
    rawFacialHair?.mustacheStyle,
    [
      'none',
      'pencil',
      'classicStraight',
      'chevron',
      'handlebar',
      'imperial',
      'dali',
      'walrus',
      'bushyBrush',
      'horseshoe',
      'fuManchu',
      'toothbrush',
    ],
    resolvedBaseFacial.mustache.style
  );
  const beardStyle = oneOf<CharacterBeardStyle>(
    rawFacialHair?.beardStyle,
    [
      'none',
      'soulPatch',
      'goatee',
      'vanDyke',
      'circleBeard',
      'chinStrap',
      'chinCurtain',
      'shortBoxed',
      'fullTrimmed',
      'bushyLumberjack',
      'ducktail',
      'wizardLong',
      'vikingBraided',
      'muttonChops',
    ],
    resolvedBaseFacial.beard.style
  );
  const sideburnsStyle = oneOf<CharacterSideburnsStyle>(
    rawFacialHair?.sideburnsStyle,
    ['none', 'shortNeat', 'pointed', 'flared', 'muttonChops', 'connectedFull'],
    resolvedBaseFacial.sideburns.style
  );
  const facialHairColor = hexColor(rawFacialHair?.color, hairColor);
  const facialHair = {
    ...resolvedBaseFacial,
    color: facialHairColor,
    matchHairColor: !rawFacialHair?.color,
    mustache: createMustachePresetConfig(mustacheStyle),
    beard: createBeardPresetConfig(beardStyle),
    sideburns: createSideburnsPresetConfig(sideburnsStyle),
  };

  const extremityTipColor = hexColor(raw.extremityTipColor, base.extremityTipColor);

  const rawShoulderNum = Number(raw.shoulderWidth);
  const rawHipNum = Number(raw.hipWidth);
  const rawStanceNum = Number(raw.legStanceWidth);
  const rawSpreadNum = Number(raw.armSpreadDeg);

  // Protect stylized (or user-saved stylized) silhouettes if AI echoes stock realistic defaults (0.215/0.125/0.12/34)
  const effectiveRawShoulder =
    isStylizedHumanoid &&
    !isModify &&
    base.shoulderWidth < 0.145 &&
    Number.isFinite(rawShoulderNum) &&
    rawShoulderNum >= 0.19 &&
    rawShoulderNum <= 0.24
      ? base.shoulderWidth
      : raw.shoulderWidth;
  const effectiveRawHip =
    isStylizedHumanoid &&
    !isModify &&
    base.hipWidth < 0.10 &&
    Number.isFinite(rawHipNum) &&
    rawHipNum >= 0.112 &&
    rawHipNum <= 0.145
      ? base.hipWidth
      : raw.hipWidth;
  const effectiveRawStance =
    isStylizedHumanoid &&
    !isModify &&
    base.legStanceWidth < 0.10 &&
    Number.isFinite(rawStanceNum) &&
    rawStanceNum >= 0.108 &&
    rawStanceNum <= 0.145
      ? base.legStanceWidth
      : raw.legStanceWidth;
  const effectiveRawSpread =
    isStylizedHumanoid &&
    !isModify &&
    (base.armSpreadDeg ?? 34) >= 48 &&
    Number.isFinite(rawSpreadNum) &&
    rawSpreadNum >= 26 &&
    rawSpreadNum <= 38
      ? base.armSpreadDeg
      : raw.armSpreadDeg;

  const minShoulderMeter = isStylizedHumanoid
    ? Math.min(0.072, base.shoulderWidth)
    : hasSavedStyleDefault
      ? Math.min(0.135, base.shoulderWidth)
      : 0.135;
  const minHipMeter = isStylizedHumanoid
    ? Math.min(0.062, base.hipWidth)
    : hasSavedStyleDefault
      ? Math.min(0.09, base.hipWidth)
      : 0.09;
  const minStanceMeter = isStylizedHumanoid
    ? Math.min(0.065, base.legStanceWidth)
    : hasSavedStyleDefault
      ? Math.min(0.1, base.legStanceWidth)
      : 0.1;
  const maxSpreadDeg = isStylizedHumanoid ? 68 : Math.max(50, base.armSpreadDeg || 34);

  const resolvedIrisColor = hexColor(raw.irisColor ?? raw.eyeColor, base.irisColor);
  const resolvedEyebrowExpression = (() => {
    const aliasMap: Record<string, CharacterEyebrowExpression> = {
      angry: 'determined',
      sad: 'neutral',
      happy: 'friendly',
      worried: 'surprised',
    };
    const rawExpr =
      typeof raw.eyebrowExpression === 'string'
        ? aliasMap[raw.eyebrowExpression] ?? raw.eyebrowExpression
        : raw.eyebrowExpression;
    return oneOf<CharacterEyebrowExpression>(
      rawExpr,
      ['neutral', 'determined', 'friendly', 'surprised', 'sly'],
      base.eyebrowExpression
    );
  })();
  const resolvedEyebrowColor =
    typeof raw.eyebrowColor === 'string'
      ? hexColor(raw.eyebrowColor, base.eyebrowColor)
      : typeof raw.hairColor === 'string' && !hasSavedStyleDefault
        ? hairColor
        : base.eyebrowColor;

  const doc: CharacterMakerDoc = {
    ...base,
    presetId,
    humanoidStyle: isHumanoidPreset
      ? isStylizedHumanoid
        ? 'stylized'
        : 'realistic'
      : base.humanoidStyle,
    materialFinish: oneOf<CharacterMaterialFinish>(
      raw.materialFinish,
      ['clay', 'toonSatin', 'glossySlime', 'velvetCreature'],
      base.materialFinish
    ),
    blendSmoothness: num(raw.blendSmoothness, base.blendSmoothness, 0.018, 0.095),
    shoulderWidth: normalizeMeterWidth(effectiveRawShoulder, base.shoulderWidth, minShoulderMeter, 0.31),
    shoulderHeightOffset: num(
      raw.shoulderHeightOffset,
      base.shoulderHeightOffset ?? 0,
      -0.08,
      0.18
    ),
    shoulderDrape: num(
      raw.shoulderDrape,
      base.shoulderDrape ?? (isStylizedHumanoid ? 0.96 : 0),
      0,
      1
    ),
    bellyForwardCurve: num(
      raw.bellyForwardCurve,
      base.bellyForwardCurve ?? (isStylizedHumanoid ? 0.68 : 0),
      0,
      1
    ),
    hipWidth: normalizeMeterWidth(effectiveRawHip, base.hipWidth, minHipMeter, 0.19),
    legStanceWidth: normalizeMeterWidth(
      effectiveRawStance,
      base.legStanceWidth,
      minStanceMeter,
      0.22
    ),
    headHeightOffset: num(
      raw.headHeightOffset,
      base.headHeightOffset ?? 0,
      -0.28,
      0.16
    ),
    headForwardTilt: num(
      raw.headForwardTilt,
      base.headForwardTilt ?? 0.01,
      -0.25,
      0.35
    ),
    armSpreadDeg: num(effectiveRawSpread, base.armSpreadDeg || 32, 18, maxSpreadDeg),
    faceEyeSocketDepth: num(
      raw.faceEyeSocketDepth,
      base.faceEyeSocketDepth ?? (isStylizedHumanoid ? 0.72 : 0.44),
      0,
      1
    ),
    faceCheekRecessDepth: num(
      raw.faceCheekRecessDepth,
      base.faceCheekRecessDepth ?? (isStylizedHumanoid ? 0.66 : 0.4),
      0,
      1
    ),
    faceCheekFullness: num(
      raw.faceCheekFullness,
      base.faceCheekFullness ?? (isStylizedHumanoid ? 0.74 : 0.44),
      0,
      1
    ),
    faceMouthDimension: num(
      raw.faceMouthDimension,
      base.faceMouthDimension ?? (isStylizedHumanoid ? 0.68 : 0.48),
      0,
      1
    ),
    faceBrowSoftness: num(
      raw.faceBrowSoftness,
      base.faceBrowSoftness ?? (isStylizedHumanoid ? 0.52 : 0.36),
      0,
      1
    ),
    faceLowerWidth: num(
      raw.faceLowerWidth,
      base.faceLowerWidth ?? (isStylizedHumanoid ? 0.14 : 0),
      -0.45,
      1
    ),
    faceLowerSquareness: num(
      raw.faceLowerSquareness,
      base.faceLowerSquareness ?? (isStylizedHumanoid ? 0.62 : 0),
      0,
      1.25
    ),
    faceChinFlatten: num(
      raw.faceChinFlatten,
      base.faceChinFlatten ?? (isStylizedHumanoid ? 0.92 : 0),
      -0.4,
      1.3
    ),
    bellyPatchEnabled:
      typeof raw.bellyPatchEnabled === 'boolean'
        ? raw.bellyPatchEnabled
        : base.bellyPatchEnabled,
    bellyPatchTopReach: num(raw.bellyPatchTopReach, base.bellyPatchTopReach ?? 0, 0, 1),
    bellyPatchWidth: num(raw.bellyPatchWidth, base.bellyPatchWidth ?? 1.0, 0.45, 1.65),
    bellyColor: hexColor(raw.bellyColor, base.bellyColor),
    extremityTipColor,
    browRidgeEnabled:
      typeof raw.browRidgeEnabled === 'boolean'
        ? raw.browRidgeEnabled
        : base.browRidgeEnabled ?? false,
    browRidgeSize: num(raw.browRidgeSize, base.browRidgeSize ?? 1.0, 0.65, 1.65),
    browRidgeDepth: num(raw.browRidgeDepth, base.browRidgeDepth ?? 1.0, 0.1, 2.5),
    browRidgePosY: num(raw.browRidgePosY, base.browRidgePosY ?? 0.0, -0.05, 0.05),
    browRidgeThickness: num(raw.browRidgeThickness, base.browRidgeThickness ?? 1.0, 0.25, 2.2),
    browRidgeEdgeThickness: num(raw.browRidgeEdgeThickness, base.browRidgeEdgeThickness ?? 1.0, 0.15, 2.4),
    browRidgeWidth: num(raw.browRidgeWidth, base.browRidgeWidth ?? 1.0, 0.6, 1.85),
    browRidgeSpan: num(raw.browRidgeSpan, base.browRidgeSpan ?? 1.0, 0.4, 1.7),
    browRidgeBackTaper: num(raw.browRidgeBackTaper, base.browRidgeBackTaper ?? 1.0, 0.3, 2.2),
    browRidgeTipTaper: num(raw.browRidgeTipTaper, base.browRidgeTipTaper ?? 1.0, 0.2, 1.8),
    browRidgeSharpness: num(raw.browRidgeSharpness, base.browRidgeSharpness ?? 0.65, 0.0, 1.0),
    browRidgeTiltDeg: num(raw.browRidgeTiltDeg, base.browRidgeTiltDeg ?? 0, -35, 35),
    browRidgeApplyAllEyes:
      typeof raw.browRidgeApplyAllEyes === 'boolean'
        ? raw.browRidgeApplyAllEyes
        : base.browRidgeApplyAllEyes ?? true,
    browRidgeColor:
      typeof raw.browRidgeColor === 'string'
        ? hexColor(raw.browRidgeColor, base.browRidgeColor || base.head.color)
        : headColorChanged
          ? headColor
          : base.browRidgeColor || base.head.color,
    snoutLength: normalizedSnoutLength,
    snoutWidth: normalizedSnoutWidth,
    snoutColor: snoutColorResolved,
    muzzle: resolvedMuzzle,
    nostrilsEnabled:
      typeof raw.nostrilsEnabled === 'boolean'
        ? raw.nostrilsEnabled
        : (base.nostrilsEnabled ?? false),
    nostrilStyle: oneOf<CharacterNostrilStyle>(
      raw.nostrilStyle,
      ['teardrop', 'round', 'slit', 'oval'],
      base.nostrilStyle ?? 'teardrop'
    ),
    nostrilDepth: num(raw.nostrilDepth, base.nostrilDepth ?? 0.55, 0, 1),
    nostrilEdgeSoftness: num(raw.nostrilEdgeSoftness, base.nostrilEdgeSoftness ?? 0.65, 0, 1),
    nostrilRimPuff: num(raw.nostrilRimPuff, base.nostrilRimPuff ?? 0.65, 0, 1.5),
    nostrilRimWidth: num(raw.nostrilRimWidth, base.nostrilRimWidth ?? 1.0, 0.3, 2.2),
    nostrilRimThickness: num(raw.nostrilRimThickness, base.nostrilRimThickness ?? 1.0, 0.2, 2.2),
    nostrilScaleX: num(raw.nostrilScaleX, base.nostrilScaleX ?? 1.0, 0.4, 2.5),
    nostrilScaleY: num(raw.nostrilScaleY, base.nostrilScaleY ?? 1.0, 0.4, 2.5),
    nostrilSize: num(raw.nostrilSize, base.nostrilSize ?? 1.0, 0.4, 2.5),
    nostrilSideAngleDeg: num(raw.nostrilSideAngleDeg, base.nostrilSideAngleDeg ?? 36, 2, 98),
    nostrilHeightOffset: num(raw.nostrilHeightOffset, base.nostrilHeightOffset ?? 0.015, -0.05, 0.05),
    nostrilForwardOffset: num(raw.nostrilForwardOffset, base.nostrilForwardOffset ?? 0, -0.06, 0.05),
    nostrilSurfaceOffset: num(raw.nostrilSurfaceOffset, base.nostrilSurfaceOffset ?? 0, -0.014, 0.014),
    nostrilColor: hexColor(raw.nostrilColor, base.nostrilColor ?? '#1B1112'),
    head: applyScale(base.head, 'head', headColor),
    headCrown: base.headCrown
      ? {
          ...base.headCrown,
          color: headColorChanged ? headColor! : base.headCrown.color,
        }
      : undefined,
    headJaw: base.headJaw
      ? {
          ...base.headJaw,
          color: headColorChanged ? headColor! : base.headJaw.color,
        }
      : undefined,
    neck: applyScale(base.neck, 'neck', headColorChanged ? headColor : undefined),
    torso: applyScale(base.torso, 'torso', torsoColor),
    belly: applyScale(base.belly, 'belly', partBellyColor),
    hips: applyScale(base.hips, 'hips', hipsAndLegColor),
    upperArm: applyScale(base.upperArm, 'upperArm', upperArmColor),
    lowerArm: applyScale(base.lowerArm, 'lowerArm', lowerArmColor),
    upperLeg: applyScale(base.upperLeg, 'upperLeg', hipsAndLegColor),
    lowerLeg: applyScale(base.lowerLeg, 'lowerLeg', hipsAndLegColor),
    beakStyle,
    beakLength: beakStyle !== 'none' ? Math.max(base.beakLength ?? 0.07, 0.065) : base.beakLength,
    beakPosY: num(raw.beakPosY, base.beakPosY ?? 0, -0.08, 0.08),
    beakPitchDeg: num(raw.beakPitchDeg, base.beakPitchDeg ?? 0, -40, 40),
    beakRootThickness: num(raw.beakRootThickness, base.beakRootThickness ?? 1.0, 0.35, 2.2),
    beakMidThickness: num(raw.beakMidThickness, base.beakMidThickness ?? 1.0, 0.35, 2.2),
    beakTipThickness: num(raw.beakTipThickness, base.beakTipThickness ?? 1.0, 0.35, 2.2),
    beakJoinFlatness: num(raw.beakJoinFlatness, base.beakJoinFlatness ?? 0.88, 0, 1),
    beakOpenAtBase:
      typeof raw.beakOpenAtBase === 'boolean'
        ? raw.beakOpenAtBase
        : base.beakOpenAtBase ?? true,
    beakColor: hexColor(raw.beakColor, base.beakColor ?? '#F59E0B'),
    noseStyle,
    noseOffsetX: num(raw.noseOffsetX, base.noseOffsetX ?? 0, -0.06, 0.06),
    noseColor:
      typeof raw.noseColor === 'string'
        ? hexColor(raw.noseColor, base.noseColor ?? base.head.color)
        : headColorChanged
          ? headColor
          : base.noseColor,
    handStyle: oneOf<CharacterHandStyle>(
      raw.handStyle,
      ['fingers5', 'fingers4', 'fingers3', 'fingers2', 'birdWing', 'paw', 'claw', 'hoof', 'nub'],
      base.handStyle
    ),
    handScale: num(raw.handScale, base.handScale, 0.75, 1.45),
    fingerThickness:
      raw.fingerThickness !== undefined
        ? num(raw.fingerThickness, base.fingerThickness ?? 1.0, 0.5, 2.6)
        : base.fingerThickness,
    fingertipPuff:
      raw.fingertipPuff !== undefined
        ? num(raw.fingertipPuff, base.fingertipPuff ?? 0.0, 0, 2.0)
        : base.fingertipPuff,
    footStyle: oneOf<CharacterFootStyle>(
      raw.footStyle,
      ['biped', 'paw', 'claw', 'hoof'],
      base.footStyle
    ),
    footScale: num(raw.footScale, base.footScale, 0.8, 1.45),
    earStyle: oneOf<CharacterEarStyle>(
      raw.earStyle,
      [
        'none',
        'rabbitLong',
        'rabbitFloppy',
        'squirrelRound',
        'catFoxTriangle',
        'dogFloppy',
        'horsePerked',
        'human',
        'elfPointed',
        'animalPerk',
        'floppy',
        'bat',
        'fin',
        'antennae',
      ],
      base.earStyle
    ),
    earSize: num(raw.earSize, base.earSize, 0.4, 1.8),
    ...(raw.earBaseScale !== undefined
      ? { earBaseScale: num(raw.earBaseScale, 1.0, 0.4, 1.9) }
      : base.earBaseScale !== undefined
        ? { earBaseScale: base.earBaseScale }
        : {}),
    ...(raw.earTipScale !== undefined
      ? { earTipScale: num(raw.earTipScale, 1.0, 0.4, 2.1) }
      : base.earTipScale !== undefined
        ? { earTipScale: base.earTipScale }
        : {}),
    ...(raw.earLengthScale !== undefined
      ? { earLengthScale: num(raw.earLengthScale, 1.0, 0.45, 1.85) }
      : base.earLengthScale !== undefined
        ? { earLengthScale: base.earLengthScale }
        : {}),
    ...(raw.earPointiness !== undefined
      ? { earPointiness: num(raw.earPointiness, 0.0, 0, 1) }
      : base.earPointiness !== undefined
        ? { earPointiness: base.earPointiness }
        : {}),
    earOffsetX: num(raw.earOffsetX, base.earOffsetX ?? 0, -0.09, 0.09),
    earOffsetY: num(raw.earOffsetY, base.earOffsetY ?? 0, -0.14, 0.14),
    earOffsetZ: num(raw.earOffsetZ, base.earOffsetZ ?? 0, -0.09, 0.09),
    earColor:
      typeof raw.earColor === 'string'
        ? hexColor(raw.earColor, base.earColor)
        : headColorChanged
          ? headColor!
          : base.earColor,
    innerEarEnabled:
      typeof raw.innerEarEnabled === 'boolean'
        ? raw.innerEarEnabled
        : (base.innerEarEnabled ?? true),
    innerEarScale: num(raw.innerEarScale, base.innerEarScale ?? 0.74, 0.25, 1.15),
    innerEarDepth: num(raw.innerEarDepth, base.innerEarDepth ?? 0.42, 0, 1),
    innerEarColor:
      typeof raw.innerEarColor === 'string'
        ? hexColor(raw.innerEarColor, base.innerEarColor ?? '#F9A8D4')
        : (base.innerEarColor ?? '#F9A8D4'),
    tailStyle: oneOf<CharacterTailStyle>(
      raw.tailStyle,
      [
        'none',
        'bunnyCotton',
        'squirrelPlume',
        'horseTail',
        'catTail',
        'dogTail',
        'foxBrush',
        'lionTail',
        'geckoTail',
        'dragonTail',
        'fishTail',
        'birdTail',
        'smooth',
        'bulbTip',
        'spiky',
        'fluffy',
        'fin',
      ],
      base.tailStyle
    ),
    tailCurl: num(raw.tailCurl, base.tailCurl, -0.6, 1.4),
    tailSCurve:
      raw.tailSCurve !== undefined
        ? num(raw.tailSCurve, base.tailSCurve ?? 0.45, -0.4, 1.5)
        : base.tailSCurve,
    tailTipCurl:
      raw.tailTipCurl !== undefined
        ? num(raw.tailTipCurl, base.tailTipCurl ?? 0.55, -0.4, 1.6)
        : base.tailTipCurl,
    tailPitchDeg:
      raw.tailPitchDeg !== undefined
        ? num(raw.tailPitchDeg, base.tailPitchDeg ?? 0, -60, 60)
        : base.tailPitchDeg,
    hornCount: ([0, 1, 2, 4].includes(Number(raw.hornCount))
      ? Number(raw.hornCount)
      : base.hornCount) as 0 | 1 | 2 | 4,
    hornStyle: oneOf<CharacterHornStyle>(
      raw.hornStyle,
      ['straight', 'curvedBack', 'ramSpiral', 'devilSweep', 'antler'],
      base.hornStyle
    ),
    hornColor: hexColor(raw.hornColor, base.hornColor),
    wingStyle: oneOf<CharacterWingStyle>(
      raw.wingStyle,
      [
        'none',
        'birdRound',
        'birdSoaring',
        'birdLong',
        'dragon',
        'bat',
        'feather',
        'fairy',
        'fairyButterfly',
        'angelFeather',
      ],
      base.wingStyle
    ),
    wingSpan: num(raw.wingSpan, base.wingSpan, 0.45, 1.8),
    wingColor: hexColor(raw.wingColor, base.wingColor),
    hairStyle,
    hairColor,
    hairConfig:
      hairStyle !== base.hairStyle ? createHairPresetConfig(hairStyle) : base.hairConfig,
    facialHair,
    addons,
    spikes,
    irisColor: resolvedIrisColor,
    eyelidColor: headColorChanged ? headColor! : base.eyelidColor,
    eyeSideConfig: base.eyeSideConfig
      ? {
          ...base.eyeSideConfig,
          left: {
            ...base.eyeSideConfig.left,
            irisColor: resolvedIrisColor,
            eyelidColor: headColorChanged ? headColor! : base.eyeSideConfig.left.eyelidColor,
          },
          right: {
            ...base.eyeSideConfig.right,
            irisColor: resolvedIrisColor,
            eyelidColor: headColorChanged ? headColor! : base.eyeSideConfig.right.eyelidColor,
          },
        }
      : undefined,
    eyebrowExpression: resolvedEyebrowExpression,
    eyebrowColor: resolvedEyebrowColor,
    eyebrowSideConfig: base.eyebrowSideConfig
      ? {
          ...base.eyebrowSideConfig,
          left: {
            ...base.eyebrowSideConfig.left,
            expression: resolvedEyebrowExpression,
            color: resolvedEyebrowColor,
          },
          right: {
            ...base.eyebrowSideConfig.right,
            expression: resolvedEyebrowExpression,
            color: resolvedEyebrowColor,
          },
        }
      : undefined,
    mouthStyle: (() => {
      const aliasMap: Record<string, CharacterMouthStyle> = {
        neutral: 'smirk',
        grin: 'openGrin',
        snarl: 'fangs',
        open: 'openSmile',
      };
      const rawMouth =
        typeof raw.mouthStyle === 'string'
          ? aliasMap[raw.mouthStyle] ?? raw.mouthStyle
          : raw.mouthStyle;
      return oneOf<CharacterMouthStyle>(
        rawMouth,
        [
          'none',
          'smile',
          'wideLine',
          'smirk',
          'frown',
          'catW',
          'fangs',
          'openSmile',
          'openSurprised',
          'openWorried',
          'openGrin',
          'beak',
        ],
        base.mouthStyle
      );
    })(),
    surfaceCoat: {
      ...(base.surfaceCoat ?? {}),
      mode: oneOf<CharacterSurfaceCoatMode>(
        raw.surfaceCoatMode,
        [
          'none',
          'furFine',
          'furShort',
          'furLong',
          'furThickBear',
          'furClumped',
          'scalesFish',
          'scalesDragon',
          'scalesHex',
        ],
        base.surfaceCoat?.mode ?? 'none'
      ),
      intensity: base.surfaceCoat?.intensity ?? 0.78,
      density: base.surfaceCoat?.density ?? 1.15,
      scaleSize: base.surfaceCoat?.scaleSize ?? 1.0,
      clumpiness: base.surfaceCoat?.clumpiness ?? 0.45,
      tipColor: extremityTipColor,
    },
    detailMaterials: (() => {
      const merged: CharacterDetailMaterialsConfig = { ...(base.detailMaterials ?? {}) };
      const rawDm =
        raw.detailMaterials && typeof raw.detailMaterials === 'object'
          ? (raw.detailMaterials as Record<string, unknown>)
          : undefined;
      if (rawDm) {
        const keys = [
          'body',
          'hair',
          'facialHair',
          'eyebrows',
          'nose',
          'spikes',
          'addons',
          'coat',
        ] as const;
        for (const k of keys) {
          const entry = rawDm[k];
          if (!entry || typeof entry !== 'object') continue;
          const e = entry as Record<string, unknown>;
          const fallback = merged[k];
          const spec: CharacterDetailMaterialSpec = {
            preset: oneOf<CharacterSurfaceFinishPreset>(
              e.preset,
              ['matte', 'clay', 'satin', 'silk', 'glossy', 'metallic'],
              fallback?.preset ?? 'clay'
            ),
            roughness: num(e.roughness, fallback?.roughness ?? 0.6, 0.05, 0.98),
            metalness: num(e.metalness, fallback?.metalness ?? 0.02, 0, 1),
            textureGrain: num(e.textureGrain, fallback?.textureGrain ?? 0.1, 0, 1),
          };
          merged[k] = spec;
        }
      }
      return Object.keys(merged).length > 0 ? merged : undefined;
    })(),
  };

  // Enforce ticked Prompt Helper overrides cleanly
  if (characterGuide) {
    if (characterGuide.extremities === 'hands') {
      doc.handStyle = 'fingers5';
      doc.footStyle = 'biped';
    } else if (characterGuide.extremities === 'paw') {
      doc.handStyle = 'paw';
      doc.footStyle = 'paw';
    } else if (characterGuide.extremities === 'claw') {
      doc.handStyle = 'claw';
      doc.footStyle = 'claw';
    } else if (characterGuide.extremities === 'hoof') {
      doc.handStyle = 'hoof';
      doc.footStyle = 'hoof';
    } else if (characterGuide.extremities === 'nub') {
      doc.handStyle = 'nub';
    }

    if (characterGuide.surface === 'smooth') {
      doc.surfaceCoat = { ...doc.surfaceCoat!, mode: 'none' };
      doc.materialFinish = 'clay';
    } else if (characterGuide.surface === 'armor') {
      doc.surfaceCoat = { ...doc.surfaceCoat!, mode: 'none' };
      doc.materialFinish = 'toonSatin';
    } else if (characterGuide.surface === 'furShort') {
      doc.surfaceCoat = { ...doc.surfaceCoat!, mode: 'furShort' };
      doc.materialFinish = 'velvetCreature';
    } else if (characterGuide.surface === 'furLong') {
      doc.surfaceCoat = { ...doc.surfaceCoat!, mode: 'furLong' };
      doc.materialFinish = 'velvetCreature';
    } else if (characterGuide.surface === 'scales') {
      doc.surfaceCoat = { ...doc.surfaceCoat!, mode: 'scalesDragon' };
      doc.materialFinish = 'toonSatin';
    }

    const extras = new Set(characterGuide.extras);
    if (extras.has('helmetOrHat') && doc.addons && doc.addons.headGear === 'none') {
      doc.addons.headGear = 'adventurerCap';
    }
    if (extras.has('pauldronsOrArmor') && doc.addons) {
      doc.addons.bodyGear = 'pauldrons';
    }
    if (extras.has('capeOrCloak') && doc.addons && doc.addons.bodyGear === 'none') {
      doc.addons.bodyGear = 'cape';
    }
    if (
      extras.has('beardOrMustache') &&
      doc.facialHair &&
      doc.facialHair.beard.style === 'none' &&
      doc.facialHair.mustache.style === 'none'
    ) {
      doc.facialHair = {
        ...doc.facialHair,
        beard: createBeardPresetConfig('shortBoxed'),
        mustache: createMustachePresetConfig('classicStraight'),
      };
    }
    if (extras.has('eyewear') && doc.addons && doc.addons.eyewear === 'none') {
      doc.addons.eyewear = 'cyberVisor';
    }
    if (extras.has('wings') && doc.wingStyle === 'none') {
      doc.wingStyle = 'feather';
    }
    if (extras.has('horns') && doc.hornCount === 0) {
      doc.hornCount = 2;
    }
    if (extras.has('tail') && doc.tailStyle === 'none') {
      doc.tailStyle = 'smooth';
    }
    if (extras.has('spikes') && doc.spikes) {
      doc.spikes.enabled = true;
    }
  }

  // HARD ANATOMICAL INVARIANTS (prevent detached forearms/hands & fused knee-level crotch,
  // while preserving Stylized slender proportions and user-saved custom style defaults)
  const clampLimbMin = (
    prof: CharacterLimbProfile,
    minStart: number,
    minMid: number,
    minEnd: number,
    minLen: number,
    maxLen: number
  ) => {
    prof.startRadius = Number(Math.max(minStart, Math.min(0.24, prof.startRadius)).toFixed(3));
    prof.midRadius = Number(Math.max(minMid, Math.min(0.24, prof.midRadius)).toFixed(3));
    prof.endRadius = Number(Math.max(minEnd, Math.min(0.2, prof.endRadius)).toFixed(3));
    prof.length = Number(Math.max(minLen, Math.min(maxLen, prof.length)).toFixed(3));
  };

  if (isStylizedHumanoid || hasSavedStyleDefault) {
    clampLimbMin(
      doc.upperArm,
      Math.min(isStylizedHumanoid ? 0.024 : 0.04, base.upperArm.startRadius),
      Math.min(isStylizedHumanoid ? 0.022 : 0.036, base.upperArm.midRadius),
      Math.min(isStylizedHumanoid ? 0.020 : 0.032, base.upperArm.endRadius),
      Math.min(isStylizedHumanoid ? 0.12 : 0.16, base.upperArm.length),
      0.4
    );
    clampLimbMin(
      doc.lowerArm,
      Math.min(
        Math.max(isStylizedHumanoid ? 0.020 : 0.035, doc.upperArm.endRadius * 0.8),
        base.lowerArm.startRadius
      ),
      Math.min(isStylizedHumanoid ? 0.019 : 0.033, base.lowerArm.midRadius),
      Math.min(isStylizedHumanoid ? 0.017 : 0.028, base.lowerArm.endRadius),
      Math.min(isStylizedHumanoid ? 0.11 : 0.15, base.lowerArm.length),
      0.38
    );
    clampLimbMin(
      doc.upperLeg,
      Math.min(isStylizedHumanoid ? 0.042 : 0.06, base.upperLeg.startRadius),
      Math.min(isStylizedHumanoid ? 0.036 : 0.052, base.upperLeg.midRadius),
      Math.min(isStylizedHumanoid ? 0.028 : 0.044, base.upperLeg.endRadius),
      Math.min(isStylizedHumanoid ? 0.12 : 0.18, base.upperLeg.length),
      0.48
    );
    clampLimbMin(
      doc.lowerLeg,
      Math.min(
        Math.max(isStylizedHumanoid ? 0.028 : 0.044, doc.upperLeg.endRadius * 0.8),
        base.lowerLeg.startRadius
      ),
      Math.min(isStylizedHumanoid ? 0.024 : 0.038, base.lowerLeg.midRadius),
      Math.min(isStylizedHumanoid ? 0.020 : 0.032, base.lowerLeg.endRadius),
      Math.min(isStylizedHumanoid ? 0.11 : 0.18, base.lowerLeg.length),
      0.46
    );
  } else {
    clampLimbMin(doc.upperArm, 0.04, 0.036, 0.032, 0.16, 0.4);
    clampLimbMin(doc.lowerArm, Math.max(0.035, doc.upperArm.endRadius * 0.8), 0.033, 0.028, 0.15, 0.38);
    clampLimbMin(doc.upperLeg, 0.06, 0.052, 0.044, 0.18, 0.48);
    clampLimbMin(doc.lowerLeg, Math.max(0.044, doc.upperLeg.endRadius * 0.8), 0.038, 0.032, 0.18, 0.46);
  }

  // Keep hips/pelvis & upper thighs within bounds so legs separate cleanly above knees
  const minHipStart = isStylizedHumanoid || hasSavedStyleDefault ? Math.min(0.072, base.hips.startRadius) : 0.085;
  const minHipMid = isStylizedHumanoid || hasSavedStyleDefault ? Math.min(0.076, base.hips.midRadius) : 0.095;
  const minHipEnd = isStylizedHumanoid || hasSavedStyleDefault ? Math.min(0.068, base.hips.endRadius) : 0.08;
  const minHipLen = isStylizedHumanoid || hasSavedStyleDefault ? Math.min(0.075, base.hips.length) : 0.1;
  doc.hips.startRadius = Number(Math.min(0.21, Math.max(minHipStart, doc.hips.startRadius)).toFixed(3));
  doc.hips.midRadius = Number(Math.min(0.21, Math.max(minHipMid, doc.hips.midRadius)).toFixed(3));
  doc.hips.endRadius = Number(Math.min(0.185, Math.max(minHipEnd, doc.hips.endRadius)).toFixed(3));
  doc.hips.length = Number(Math.min(0.2, Math.max(minHipLen, doc.hips.length)).toFixed(3));
  doc.upperLeg.startRadius = Number(Math.min(0.125, doc.upperLeg.startRadius).toFixed(3));
  doc.upperLeg.midRadius = Number(Math.min(0.105, doc.upperLeg.midRadius).toFixed(3));

  // Keep shoulder sockets anchored inside chest width so arms never float away from torso
  const torsoHalfX = doc.torso.midRadius * (doc.torso.squashX ?? (isStylizedHumanoid ? 1.05 : 1.15));
  doc.shoulderWidth = Number(
    Math.max(minShoulderMeter, Math.min(0.31, torsoHalfX + 0.045, doc.shoulderWidth)).toFixed(3)
  );
  doc.hipWidth = Number(
    Math.max(minHipMeter, Math.min(0.19, doc.hips.midRadius * 1.02, doc.hipWidth)).toFixed(3)
  );

  // Guarantee clear thigh separation gap so smooth-min blend never welds thighs to knees
  const minStanceForThighs = isStylizedHumanoid
    ? Math.max(
        minStanceMeter,
        doc.upperLeg.midRadius + 0.022,
        doc.upperLeg.startRadius * 0.88,
        doc.hips.midRadius * 0.6
      )
    : Math.max(
        minStanceMeter,
        doc.upperLeg.midRadius + 0.028,
        doc.upperLeg.startRadius * 0.92,
        doc.hips.midRadius * 0.64
      );
  doc.legStanceWidth = Number(
    Math.max(minStanceForThighs, Math.min(0.22, doc.legStanceWidth)).toFixed(3)
  );
  const thighHalfGap = Math.max(0.014, doc.legStanceWidth - doc.upperLeg.midRadius * 0.88);
  const maxSafeBlend = isStylizedHumanoid
    ? Math.max(0.048, Math.min(0.085, thighHalfGap * 1.45))
    : Math.max(0.024, Math.min(0.085, thighHalfGap * 1.15));
  doc.blendSmoothness = Number(
    Math.max(0.018, Math.min(maxSafeBlend, doc.blendSmoothness)).toFixed(3)
  );

  if (doc.wardrobe && Object.values(doc.wardrobe).some(Boolean)) {
    doc.wardrobeConformNonce = (doc.wardrobeConformNonce ?? 0) + 1;
  }

  const defaultCharName =
    /\bnigel\b/i.test(cueText) && presetId === 'storyHorse'
      ? 'Nigel (Storybook Horse)'
      : CHARACTER_PRESETS.find((p) => p.id === presetId)?.name ?? 'AI Character';

  return {
    name: str(raw.name, defaultCharName),
    summary: str(
      raw.summary,
      `Sculpted ${presetId === 'storyHorse' ? 'Nigel the horse' : `${isStylizedHumanoid ? 'stylized ' : ''}${presetId}`} character`
    ),
    doc,
  };
}

// ---------------------------------------------------------------------------
// 5. MONSTER / CREATURE SANITIZER
// ---------------------------------------------------------------------------
const VALID_MONSTER_ATTACKS = MONSTER_ATTACK_CATALOG.map((a) => a.id);
const VALID_MONSTER_ABILITIES = MONSTER_ABILITY_CATALOG.map((a) => a.id);

export interface SanitizedMonsterResult {
  summary: string;
  blueprint: ResolvedMonsterBlueprint;
}

function detectMonsterPreset(
  raw: Record<string, unknown>,
  fallback = 'forest_stag',
  userPrompt?: string
): string {
  const allowedPresets = MONSTER_PRESETS.map((p) => p.id);
  const rawPreset =
    typeof raw.presetId === 'string' ? raw.presetId.trim().toLowerCase() : '';

  const textCues = [
    userPrompt ? userPrompt.toLowerCase() : '',
    rawPreset,
    typeof raw.name === 'string' ? raw.name.toLowerCase() : '',
    typeof raw.summary === 'string' ? raw.summary.toLowerCase() : '',
    typeof raw.headStyle === 'string' ? raw.headStyle.toLowerCase() : '',
    typeof raw.role === 'string' ? raw.role.toLowerCase() : '',
  ].join(' ');

  // Override mismatched base rigs for tall ungulates (camels, giraffes, horses, llamas) so they start
  // from the long-legged ungulate rig instead of a short-necked bear even when "fat/fluffy" is requested.
  if (
    /\b(camel|dromedary|bactrian|giraffe|horse|stallion|mare|pony|unicorn|pegasus|llama|alpaca|zebra|donkey|mule)\b/.test(
      textCues
    )
  ) {
    return 'forest_stag';
  }
  if (/\b(elephant|mammoth|mastodon|rhino|rhinoceros|hippo|hippopotamus)\b/.test(textCues)) {
    return 'grizzly_bear';
  }

  if (allowedPresets.includes(rawPreset as never)) {
    return rawPreset;
  }

  if (/\b(moose|elk|stag|deer|caribou|reindeer|buck|antelope|gazelle)\b/.test(textCues)) {
    return 'forest_stag';
  }
  if (/\b(bear|grizzly|panda|polar|ursine|badger|wolverine)\b/.test(textCues)) {
    return 'grizzly_bear';
  }
  if (/\b(wolf|hound|canine|coyote|jackal|dingo|dog|hyena)\b/.test(textCues)) {
    return 'timber_wolf';
  }
  if (/\b(fox|vixen|kitsune|fennec)\b/.test(textCues)) {
    return 'red_fox';
  }
  if (/\b(spider|arachnid|weaver|scorpion|crawler|tick)\b/.test(textCues)) {
    return 'eight_leg_weaver';
  }
  if (/\b(hydra|3-head|three-head|swamp beast)\b/.test(textCues)) {
    return 'hydra_beast';
  }
  if (/\b(manticore|chimera|griffin|gryphon|winged lion)\b/.test(textCues)) {
    return 'winged_manticore';
  }
  if (/\b(shadow hound|six-leg|6-leg)\b/.test(textCues)) {
    return 'six_leg_hound';
  }
  if (/\b(dragon|drake|wyvern|wyrm)\b/.test(textCues)) {
    return 'twin_dragon';
  }

  if (allowedPresets.includes(fallback as never)) {
    return fallback;
  }
  return 'timber_wolf';
}

function resolveMonsterHornStyle(
  rawVal: unknown,
  presetId: string,
  fallback: MonsterHornStyle
): MonsterHornStyle {
  if (typeof rawVal === 'string') {
    const s = rawVal.toLowerCase();
    if (s.includes('none') || s === 'no' || s === 'no horn' || s === 'no horns') return 'none';
    if (
      s.includes('antler') ||
      s.includes('moose') ||
      s.includes('elk') ||
      s.includes('stag') ||
      s.includes('deer') ||
      s.includes('branch')
    ) {
      return 'stagAntlers';
    }
    if (s.includes('ram') || s.includes('curl') || s.includes('spiral') || s.includes('sheep') || s.includes('goat')) {
      return 'ramCurl';
    }
    if (s.includes('twin') || s.includes('horns') || s.includes('double')) return 'twinHorns';
    if (s.includes('crown') || s.includes('spikes')) return 'crownSpikes';
    if (s.includes('rhino')) return 'rhinoHorn';
    if (s.includes('unicorn') || s.includes('spire') || s.includes('single')) return 'unicorn';
    if (s.includes('devil') || s.includes('sweep')) return 'devilSweep';
    if (s.includes('crystal')) return 'crystalCrown';
  }
  if (presetId === 'forest_stag') return 'stagAntlers';
  return fallback;
}

function resolveMonsterHeadStyle(
  rawVal: unknown,
  presetId: string,
  fallback: MonsterHeadStyle
): MonsterHeadStyle {
  if (typeof rawVal === 'string') {
    const s = rawVal.toLowerCase();
    if (
      s.includes('moose') ||
      s.includes('elk') ||
      s.includes('stag') ||
      s.includes('deer') ||
      s.includes('wolf') ||
      s.includes('fox') ||
      s.includes('dog') ||
      s.includes('hound') ||
      s.includes('horse')
    ) {
      return 'wolf';
    }
    if (s.includes('bear') || s.includes('fluffy') || s.includes('furry') || s.includes('round') || s.includes('cat')) {
      return 'fluffy';
    }
    if (s.includes('spider') || s.includes('bug') || s.includes('arachnid')) return 'spider';
    if (s.includes('dino') || s.includes('raptor') || s.includes('t-rex') || s.includes('croc') || s.includes('alligator')) {
      return 'dino';
    }
    if (s.includes('demon') || s.includes('gargoyle') || s.includes('beast')) return 'demon';
    if (s.includes('dragon') || s.includes('drake') || s.includes('lizard') || s.includes('reptile')) return 'dragon';
  }
  if (presetId === 'forest_stag' || presetId === 'timber_wolf' || presetId === 'red_fox') return 'wolf';
  if (presetId === 'grizzly_bear') return 'fluffy';
  if (presetId === 'eight_leg_weaver') return 'spider';
  return fallback;
}

function resolveMonsterPawStyle(
  rawVal: unknown,
  presetId: string,
  fallback: MonsterPawStyle
): MonsterPawStyle {
  if (typeof rawVal === 'string') {
    const s = rawVal.toLowerCase();
    if (
      s.includes('hoof') ||
      s.includes('hooves') ||
      s.includes('moose') ||
      s.includes('elk') ||
      s.includes('stag') ||
      s.includes('deer') ||
      s.includes('horse') ||
      s.includes('goat')
    ) {
      return 'hoof';
    }
    if (s.includes('claw') || s.includes('sharp')) return 'claw';
    if (s.includes('talon') || s.includes('raptor') || s.includes('bird')) return 'talon';
    if (s.includes('arachnid') || s.includes('spider') || s.includes('point')) return 'arachnid';
    if (s.includes('stump')) return 'stump';
    if (s.includes('paw') || s.includes('pad')) return 'paw';
  }
  if (presetId === 'forest_stag') return 'hoof';
  return fallback;
}

function resolveMonsterWingStyle(
  rawVal: unknown,
  presetId: string,
  fallback: MonsterWingStyle
): MonsterWingStyle {
  if (typeof rawVal === 'string') {
    const s = rawVal.toLowerCase();
    if (s.includes('none') || s === 'no' || s === 'ground' || s === 'no wings') return 'none';
    if (s.includes('feather') || s.includes('bird') || s.includes('angel')) return 'feathered';
    if (s.includes('dragon') || s.includes('bat') || s.includes('leather')) return 'dragonBat';
    if (s.includes('fairy') || s.includes('insect') || s.includes('bee') || s.includes('bug')) return 'fairyInsect';
    if (s.includes('wyvern')) return 'wyvern';
    if (s.includes('energy') || s.includes('elemental')) return 'elementalEnergy';
  }
  if (['forest_stag', 'grizzly_bear', 'timber_wolf', 'red_fox'].includes(presetId)) {
    return 'none';
  }
  return fallback;
}

function resolveMonsterTailStyle(
  rawVal: unknown,
  presetId: string,
  fallback: MonsterTailStyle
): MonsterTailStyle {
  if (typeof rawVal === 'string') {
    const s = rawVal.toLowerCase();
    if (s.includes('none') || s === 'no') return 'none';
    if (
      s.includes('short') ||
      s.includes('stub') ||
      s.includes('bob') ||
      s.includes('deer') ||
      s.includes('moose') ||
      s.includes('bear')
    ) {
      return 'shortStub';
    }
    if (s.includes('bushy') || s.includes('fluffy') || s.includes('plume') || s.includes('fox') || s.includes('wolf')) {
      return 'bushy';
    }
    if (s.includes('stinger') || s.includes('scorpion')) return 'stinger';
    if (s.includes('club') || s.includes('mace')) return 'club';
    if (s.includes('whip') || s.includes('long')) return 'whip';
    if (s.includes('spike') || s.includes('dragon')) return 'dragonSpiked';
    if (s.includes('fin') || s.includes('blade')) return 'bladeFin';
    if (s.includes('fork') || s.includes('twin')) return 'twinFork';
  }
  if (presetId === 'forest_stag' || presetId === 'grizzly_bear') return 'shortStub';
  if (presetId === 'timber_wolf' || presetId === 'red_fox') return 'bushy';
  return fallback;
}

function resolveMonsterEarStyle(
  rawVal: unknown,
  presetId: string,
  fallback: MonsterEarStyle
): MonsterEarStyle {
  if (typeof rawVal === 'string') {
    const s = rawVal.toLowerCase();
    if (s.includes('none') || s === 'no') return 'none';
    if (s.includes('round') || s.includes('bear')) return 'bearRound';
    if (s.includes('tall') || s.includes('fox')) return 'foxTall';
    if (
      s.includes('wolf') ||
      s.includes('perk') ||
      s.includes('point') ||
      s.includes('moose') ||
      s.includes('stag') ||
      s.includes('deer')
    ) {
      return 'wolfPerk';
    }
    if (s.includes('flop') || s.includes('hound')) return 'floppy';
    if (s.includes('bat') || s.includes('fin')) return 'batFin';
    if (s.includes('frill') || s.includes('dragon')) return 'frill';
  }
  if (presetId === 'forest_stag') return 'wolfPerk';
  if (presetId === 'grizzly_bear') return 'bearRound';
  if (presetId === 'red_fox') return 'foxTall';
  if (presetId === 'timber_wolf') return 'wolfPerk';
  return fallback;
}

export function sanitizeMonsterResult(
  raw: Record<string, unknown>,
  baseBlueprint?: MonsterBlueprint,
  userPrompt?: string
): SanitizedMonsterResult {
  const isModify = Boolean(baseBlueprint);
  const detectedPreset = detectMonsterPreset(
    raw,
    baseBlueprint?.presetId ?? 'forest_stag',
    userPrompt
  );
  const presetId = detectedPreset;
  const templateBase = createDefaultMonsterBlueprint(presetId);
  const resolvedBase = baseBlueprint ? resolveMonsterBlueprint(baseBlueprint) : undefined;
  // If modifying, merge with resolvedBase; if fresh creation, start clean from templateBase!
  const base = isModify && resolvedBase ? resolvedBase : templateBase;

  const isLandAnimal = ['forest_stag', 'grizzly_bear', 'timber_wolf', 'red_fox'].includes(presetId);

  const legPairs = ([2, 3, 4].includes(Number(raw.legPairs))
    ? Number(raw.legPairs)
    : isLandAnimal
    ? 2
    : base.legPairs) as 2 | 3 | 4;

  const rawHeadCount = Number(raw.headCount);
  const headCount = ([1, 2, 3].includes(rawHeadCount)
    ? rawHeadCount
    : isLandAnimal || !isModify
    ? 1
    : base.headCount) as 1 | 2 | 3;

  const pawStyle = resolveMonsterPawStyle(
    raw.pawStyle,
    presetId,
    base.frontLegs?.pawStyle ?? (isLandAnimal && presetId === 'forest_stag' ? 'hoof' : 'paw')
  );

  const wingStyle = resolveMonsterWingStyle(
    raw.wingStyle,
    presetId,
    !isModify && isLandAnimal ? 'none' : base.wingStyle
  );

  const resolvedRole = oneOf(raw.role, ['baddie', 'buddy', 'npc'] as const, base.role);

  const canFly =
    resolvedRole === 'baddie'
      ? false
      : typeof raw.canFly === 'boolean'
        ? raw.canFly
        : wingStyle === 'none'
        ? false
        : !isModify && isLandAnimal
        ? false
        : Boolean(base.canFly);

  const spineSpikes =
    typeof raw.spineSpikes === 'boolean'
      ? raw.spineSpikes
      : !isModify && isLandAnimal
      ? false
      : Boolean(base.spineSpikes);

  const hornStyle = resolveMonsterHornStyle(raw.hornStyle, presetId, base.hornStyle);
  const headStyle = resolveMonsterHeadStyle(raw.headStyle, presetId, base.headStyle);
  const tailStyle = resolveMonsterTailStyle(raw.tailStyle, presetId, base.tailStyle);

  const defaultCoatMode: CharacterSurfaceCoatMode =
    presetId === 'forest_stag' || presetId === 'timber_wolf' || presetId === 'red_fox'
      ? 'furShort'
      : presetId === 'grizzly_bear'
      ? 'furLong'
      : 'none';

  const coatMode = oneOf<CharacterSurfaceCoatMode>(
    raw.surfaceCoatMode,
    [
      'none',
      'furFine',
      'furShort',
      'furLong',
      'furThickBear',
      'furClumped',
      'scalesFish',
      'scalesDragon',
      'scalesHex',
    ],
    !isModify && isLandAnimal ? defaultCoatMode : (base.surfaceCoat?.mode ?? defaultCoatMode)
  );

  const defaultBodyColor =
    presetId === 'forest_stag'
      ? '#6D442B'
      : presetId === 'grizzly_bear'
      ? '#5C3826'
      : presetId === 'timber_wolf'
      ? '#6B7280'
      : presetId === 'red_fox'
      ? '#D95F28'
      : base.bodyColor;

  const defaultBellyColor =
    presetId === 'forest_stag'
      ? '#C89B6D'
      : presetId === 'grizzly_bear'
      ? '#9A7456'
      : presetId === 'timber_wolf'
      ? '#E5E7EB'
      : presetId === 'red_fox'
      ? '#FFF3E0'
      : base.bellyColor;

  const defaultAccentColor =
    presetId === 'forest_stag'
      ? '#E2C799'
      : presetId === 'grizzly_bear'
      ? '#3B2314'
      : presetId === 'timber_wolf'
      ? '#374151'
      : presetId === 'red_fox'
      ? '#2B211B'
      : base.accentColor;

  const blueprintRaw: MonsterBlueprint = {
    ...base,
    id: isModify && baseBlueprint ? baseBlueprint.id : uid(),
    name: str(
      raw.name,
      isLandAnimal && presetId === 'forest_stag' ? 'Forest Moose' : base.name || 'AI Beast'
    ),
    presetId,
    role: resolvedRole,
    isBoss: typeof raw.isBoss === 'boolean' ? raw.isBoss : Boolean(base.isBoss),
    health: Math.round(num(raw.health, base.health ?? 5, 1, 35)),
    speed: num(raw.speed, base.speed ?? 4, 1, 10),
    dialogue: typeof raw.dialogue === 'string' ? raw.dialogue.trim() : base.dialogue,
    legPairs,
    headCount,
    headStyle,
    hornStyle,
    wingStyle,
    canFly,
    tailStyle,
    spineSpikes,
    bodyLength: num(raw.bodyLength, base.bodyLength, 0.7, 1.7),
    bodyWidth: num(raw.bodyWidth, base.bodyWidth, 0.7, 1.6),
    legHeight: num(raw.legHeight, base.legHeight, 0.6, 1.6),
    scale: num(raw.scale, base.scale, 0.6, 2.4),
    bodyColor: hexColor(raw.bodyColor, defaultBodyColor),
    bellyColor: hexColor(raw.bellyColor, defaultBellyColor),
    accentColor: hexColor(raw.accentColor, defaultAccentColor),
    eyeColor: hexColor(raw.eyeColor, base.eyeColor),
    wingColor: hexColor(raw.wingColor, base.wingColor),
    // Reset sculpt stamps when creating fresh so previous dragon/beast sculpt deformations don't pollute new animal
    sculptData: isModify ? base.sculptData : undefined,
    neck: (() => {
      const rawNeck =
        raw.neck && typeof raw.neck === 'object'
          ? (raw.neck as Record<string, unknown>)
          : undefined;
      return {
        color: hexColor(rawNeck?.color, hexColor(raw.bodyColor, defaultBodyColor)),
        startRadius: num(rawNeck?.startRadius, base.neck?.startRadius ?? 0.3, 0.06, 0.52),
        midRadius: num(rawNeck?.midRadius, base.neck?.midRadius ?? 0.25, 0.05, 0.48),
        endRadius: num(rawNeck?.endRadius, base.neck?.endRadius ?? 0.2, 0.05, 0.42),
        curvature: num(rawNeck?.curvature, base.neck?.curvature ?? 0.1, -0.45, 0.45),
        length: num(rawNeck?.length, base.neck?.length ?? 0.3, 0.12, 1.55),
        squashX: num(rawNeck?.squashX, base.neck?.squashX ?? 1, 0.5, 1.8),
        squashZ: num(rawNeck?.squashZ, base.neck?.squashZ ?? 1, 0.5, 1.8),
        offsetX: num(rawNeck?.offsetX, base.neck?.offsetX ?? 0, -0.3, 0.3),
        offsetY: num(rawNeck?.offsetY, base.neck?.offsetY ?? 0, -0.35, 0.45),
        offsetZ: num(rawNeck?.offsetZ, base.neck?.offsetZ ?? 0, -0.3, 0.35),
        blendScale: num(rawNeck?.blendScale, base.neck?.blendScale ?? 0.8, 0.2, 1.2),
        segments: Math.round(num(rawNeck?.segments, base.neck?.segments ?? 2, 2, 3)),
        pitchDeg: num(rawNeck?.pitchDeg, base.neck?.pitchDeg ?? 20, -25, 82),
        spreadDeg: headCount === 1 ? 0 : num(rawNeck?.spreadDeg, base.neck?.spreadDeg ?? 22, 0, 55),
      };
    })(),
    customAnatomicalLobes:
      raw.customAnatomicalLobes !== undefined
        ? sanitizeCustomAnatomicalLobes(
            raw.customAnatomicalLobes,
            hexColor(raw.bodyColor, defaultBodyColor)
          )
        : isModify
          ? base.customAnatomicalLobes
          : [],
    primaryAttack: oneOf<MonsterAttackType>(
      raw.primaryAttack,
      VALID_MONSTER_ATTACKS,
      base.primaryAttack ?? (presetId === 'forest_stag' ? 'chargeGore' : 'clawSlash')
    ),
    secondaryAttack: oneOf<MonsterAttackType>(
      raw.secondaryAttack,
      VALID_MONSTER_ATTACKS,
      base.secondaryAttack ?? (presetId === 'forest_stag' ? 'groundPound' : 'groundPound')
    ),
    specialAbility: oneOf<MonsterAbilityId>(
      raw.specialAbility,
      VALID_MONSTER_ABILITIES,
      base.specialAbility ?? (presetId === 'forest_stag' ? 'thickFat' : 'none')
    ),
  };

  const resolved = resolveMonsterBlueprint(blueprintRaw);
  resolved.ears.style = resolveMonsterEarStyle(raw.earStyle, presetId, resolved.ears.style);
  resolved.frontLegs.pawStyle = pawStyle;
  resolved.rearLegs.pawStyle = pawStyle;
  resolved.midLegs.pawStyle = pawStyle;
  resolved.surfaceCoat.mode = coatMode;

  // Apply granular LLM proportion & coat overrides if provided
  if (raw.surfaceCoat && typeof raw.surfaceCoat === 'object') {
    const sc = raw.surfaceCoat as Record<string, unknown>;
    if (sc.mode !== undefined) {
      resolved.surfaceCoat.mode = oneOf<CharacterSurfaceCoatMode>(
        sc.mode,
        [
          'none',
          'furFine',
          'furShort',
          'furLong',
          'furThickBear',
          'furClumped',
          'scalesFish',
          'scalesDragon',
          'scalesHex',
        ],
        resolved.surfaceCoat.mode
      );
    }
    if (sc.intensity !== undefined) {
      resolved.surfaceCoat.intensity = num(sc.intensity, resolved.surfaceCoat.intensity, 0.1, 1.0);
    }
    if (sc.density !== undefined) {
      resolved.surfaceCoat.density = num(sc.density, resolved.surfaceCoat.density, 0.4, 2.2);
    }
    if (sc.scaleSize !== undefined) {
      resolved.surfaceCoat.scaleSize = num(sc.scaleSize, resolved.surfaceCoat.scaleSize, 0.4, 2.2);
    }
    if (sc.clumpiness !== undefined) {
      resolved.surfaceCoat.clumpiness = num(sc.clumpiness, resolved.surfaceCoat.clumpiness, 0, 1.0);
    }
    if (sc.tipColor !== undefined) {
      resolved.surfaceCoat.tipColor = hexColor(sc.tipColor, resolved.surfaceCoat.tipColor);
    }
  }
  if (raw.muzzle && typeof raw.muzzle === 'object') {
    const mz = raw.muzzle as Record<string, unknown>;
    if (typeof mz.enabled === 'boolean') resolved.muzzle.enabled = mz.enabled;
    if (mz.length !== undefined) resolved.muzzle.length = num(mz.length, resolved.muzzle.length, 0.04, 0.55);
    if (mz.width !== undefined) resolved.muzzle.width = num(mz.width, resolved.muzzle.width, 0.05, 0.38);
    if (mz.height !== undefined) resolved.muzzle.height = num(mz.height, resolved.muzzle.height, 0.05, 0.34);
    if (mz.taper !== undefined) resolved.muzzle.taper = num(mz.taper, resolved.muzzle.taper, 0.35, 1.2);
    if (mz.tiltDeg !== undefined) resolved.muzzle.tiltDeg = num(mz.tiltDeg, resolved.muzzle.tiltDeg, -25, 35);
    if (mz.splitCleft !== undefined) resolved.muzzle.splitCleft = num(mz.splitCleft, resolved.muzzle.splitCleft, 0, 1);
  }
  if (raw.torso && typeof raw.torso === 'object') {
    const tr = raw.torso as Record<string, unknown>;
    if (tr.archY !== undefined) resolved.torso.archY = num(tr.archY, resolved.torso.archY, -0.25, 0.35);
    if (tr.midRadius !== undefined) resolved.torso.midRadius = num(tr.midRadius, resolved.torso.midRadius, 0.14, 0.62);
    if (tr.squashX !== undefined) resolved.torso.squashX = num(tr.squashX, resolved.torso.squashX, 0.65, 1.75);
  }
  if (raw.pawScale !== undefined || raw.pawWidth !== undefined || raw.pawLength !== undefined) {
    for (const lp of [resolved.frontLegs, resolved.rearLegs, resolved.midLegs]) {
      if (raw.pawScale !== undefined) lp.pawScale = num(raw.pawScale, lp.pawScale, 0.55, 2.2);
      if (raw.pawWidth !== undefined) lp.pawWidth = num(raw.pawWidth, lp.pawWidth ?? 1, 0.55, 2.2);
      if (raw.pawLength !== undefined) lp.pawLength = num(raw.pawLength, lp.pawLength ?? 1, 0.55, 2.2);
    }
  }
  if (raw.expressionMood !== undefined) {
    const resolvedMood = oneOf<CreatureExpressionMood>(
      raw.expressionMood,
      ['closed', 'open', 'angry', 'happy', 'shy'],
      resolved.mouth.mood
    );
    resolved.mouth.mood = resolvedMood;
    resolved.eyebrows.mood = resolvedMood;
  }

  if (raw.windupClueStyle || raw.windupClue || raw.telegraphDuration) {
    const clueAlias: Record<string, BaddieWindupClueStyle> = {
      crouchShake: 'crouchPounce',
      wingFlare: 'wingFlare',
      roarWave: 'headSway3',
      groundRing: 'footMarch',
      glowingEyes: 'headSway3',
      sparkCharge: 'crouchPounce',
    };
    const rawClue = raw.windupClueStyle ?? raw.windupClue;
    const mappedClue =
      typeof rawClue === 'string' ? clueAlias[rawClue] ?? rawClue : rawClue;
    resolved.baddieAI = {
      ...(resolved.baddieAI ?? {
        detectionMode: 'both',
        aggroRange: 16,
        sightAngleDeg: 140,
        territoryRadius: 18,
        patrolPattern: 'wander',
        flightPattern: 'hover',
        flightAltitude: resolvedRole === 'baddie' ? 0 : 3.2,
        hoverAttackHeight: resolvedRole === 'baddie' ? 0 : 2.2,
        varietyFactor: 0.45,
        primaryAction: resolved.primaryAttack,
        secondaryAction: resolved.secondaryAttack,
      }),
      windupClueStyle: oneOf<BaddieWindupClueStyle>(
        mappedClue,
        ['auto', 'headSway3', 'footMarch', 'wingFlare', 'crouchPounce'],
        resolved.baddieAI?.windupClueStyle ?? 'auto'
      ),
      canFly: resolved.canFly,
    };
  }

  // Mandatory Anatomical Quality-Control Verification & Repair Pass
  const qc = validateAndRefineCreatureBlueprint(resolved, userPrompt);
  const baseSummary = str(raw.summary, `Generated ${qc.blueprint.name}`);
  const qcBadge =
    qc.qcChecks.length > 0 ? ` [QC Verified: ${qc.qcChecks.join(', ')}]` : '';

  return {
    summary: `${baseSummary}${qcBadge}`,
    blueprint: qc.blueprint,
  };
}

// ---------------------------------------------------------------------------
// 6. MOTION PRESET SANITIZER (WITH GLB BONE REMAPPING)
// ---------------------------------------------------------------------------
const VALID_CLIP_SLOTS: CustomClipSlot[] = [
  'idle',
  'walk',
  'run',
  'jump',
  'swim',
  'rideHorse',
  'attack',
  'interact',
  'sit',
  'swing',
  'chopWood',
  'throw',
  'sleep',
  'fishing',
  'fishingCast',
  'fishingBite',
  'fishingReel',
  'crouch',
  'sneak',
  'stab',
  'dying',
  'celebrate',
  'windup_headSway3',
  'windup_footMarch',
  'windup_wingFlare',
  'windup_crouchPounce',
  'groundPound',
  'clawSlash',
  'tailSmash',
  'chargeGore',
  'sonicRoar',
  'block',
];

function matchClosestBoneName(
  requested: string,
  validBones: string[],
  autoMap: Partial<Record<RigBoneRole, string>>
): string | null {
  if (validBones.length === 0) return requested;
  if (validBones.includes(requested)) return requested;
  const lower = requested.toLowerCase().replace(/[^a-z0-9]/g, '');
  const exactInsensitive = validBones.find(
    (b) => b.toLowerCase().replace(/[^a-z0-9]/g, '') === lower
  );
  if (exactInsensitive) return exactInsensitive;

  // Check semantic autoBoneMap roles
  const roleAlias: [RegExp, RigBoneRole][] = [
    [/head|skull|cranium/, 'head'],
    [/neck/, 'neck'],
    [/chest|uppertorso|rib/, 'chest'],
    [/spine|torso|back|waist/, 'spine'],
    [/hip|pelvis|root/, 'hips'],
    [/(left|l_).*(clavicle|collar|shoulder)/, 'leftShoulder'],
    [/(left|l_).*(upperarm|arm)/, 'leftUpperArm'],
    [/(left|l_).*(forearm|lowerarm|elbow)/, 'leftLowerArm'],
    [/(left|l_).*(hand|wrist|palm)/, 'leftHand'],
    [/(right|r_).*(clavicle|collar|shoulder)/, 'rightShoulder'],
    [/(right|r_).*(upperarm|arm)/, 'rightUpperArm'],
    [/(right|r_).*(forearm|lowerarm|elbow)/, 'rightLowerArm'],
    [/(right|r_).*(hand|wrist|palm)/, 'rightHand'],
    [/(left|l_).*(thigh|upperleg|upleg|hip)/, 'leftUpperLeg'],
    [/(left|l_).*(shin|calf|lowerleg|knee)/, 'leftLowerLeg'],
    [/(left|l_).*(foot|ankle|paw)/, 'leftFoot'],
    [/(right|r_).*(thigh|upperleg|upleg|hip)/, 'rightUpperLeg'],
    [/(right|r_).*(shin|calf|lowerleg|knee)/, 'rightLowerLeg'],
    [/(right|r_).*(foot|ankle|paw)/, 'rightFoot'],
  ];
  for (const [pattern, role] of roleAlias) {
    if (pattern.test(lower) && autoMap[role]) {
      return autoMap[role]!;
    }
  }

  const partial = validBones.find((b) =>
    b.toLowerCase().replace(/[^a-z0-9]/g, '').includes(lower)
  );
  return partial ?? null;
}

export interface SanitizedMotionResult {
  summary: string;
  preset: CustomMotionPreset;
}

export function sanitizeMotionResult(
  raw: Record<string, unknown>,
  validBoneNames: string[],
  autoBoneMap: Partial<Record<RigBoneRole, string>> = {},
  basePreset?: CustomMotionPreset
): SanitizedMotionResult {
  const isModify = Boolean(basePreset);
  const slotAlias = raw.slot === 'windup' ? 'windup_crouchPounce' : raw.slot;
  const slot = oneOf<CustomClipSlot>(
    slotAlias,
    VALID_CLIP_SLOTS,
    basePreset?.slot ?? 'attack'
  );
  const duration = num(raw.duration, basePreset?.duration ?? 1.0, 0.25, 4.5);
  const easingAlias =
    raw.easing === 'snappy'
      ? 'easeOut'
      : raw.easing === 'bounce'
        ? 'elastic'
        : raw.easing;
  const easing = oneOf<MotionEasing>(
    easingAlias,
    ['linear', 'smooth', 'easeIn', 'easeOut', 'elastic'],
    basePreset?.easing ?? 'smooth'
  );
  const loop =
    typeof raw.loop === 'boolean'
      ? raw.loop
      : isModify && basePreset
        ? basePreset.loop
        : slot !== 'attack' && slot !== 'dying';
  const autoCloseLoop =
    typeof raw.autoCloseLoop === 'boolean'
      ? raw.autoCloseLoop
      : isModify && basePreset
        ? basePreset.autoCloseLoop
        : loop;

  const rawKeys = Array.isArray(raw.keyframes) ? raw.keyframes : [];
  let keyframes: CustomPoseKeyframe[] = [];

  rawKeys.slice(0, 10).forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object') return;
    const k = entry as Record<string, unknown>;
    const bonesRaw =
      k.bones && typeof k.bones === 'object' ? (k.bones as Record<string, unknown>) : {};
    const bones: Record<string, BonePoseAngles> = {};
    for (const [bName, anglesRaw] of Object.entries(bonesRaw)) {
      const targetBone = matchClosestBoneName(bName, validBoneNames, autoBoneMap);
      if (!targetBone || !anglesRaw) continue;
      if (Array.isArray(anglesRaw)) {
        bones[targetBone] = [
          num(anglesRaw[0], 0, -165, 165),
          num(anglesRaw[1], 0, -165, 165),
          num(anglesRaw[2], 0, -165, 165),
        ];
      } else if (typeof anglesRaw === 'object') {
        const a = anglesRaw as Record<string, unknown>;
        bones[targetBone] = [
          num(a.rx, 0, -165, 165),
          num(a.ry, 0, -165, 165),
          num(a.rz, 0, -165, 165),
        ];
      }
    }

    const fallbackTime = rawKeys.length > 1 ? idx / (rawKeys.length - 1) : 0;
    keyframes.push({
      id: uid(),
      time: num(k.time, fallbackTime, 0, 1),
      hipsOffsetY: num(k.hipsOffsetY, 0, -0.7, 0.9),
      bones,
    });
  });

  if (keyframes.length === 0) {
    if (isModify && basePreset && basePreset.keyframes.length > 0) {
      keyframes = basePreset.keyframes.map((kf) => ({
        ...kf,
        bones: { ...kf.bones },
      }));
    } else {
      keyframes.push(
        { id: uid(), time: 0, hipsOffsetY: 0, bones: {} },
        { id: uid(), time: 0.5, hipsOffsetY: 0.08, bones: {} },
        { id: uid(), time: 1, hipsOffsetY: 0, bones: {} }
      );
    }
  }
  keyframes.sort((a, b) => a.time - b.time);
  keyframes[0].time = 0;

  const preset: CustomMotionPreset = {
    id: isModify && basePreset ? basePreset.id : uid(),
    name: str(raw.name, basePreset?.name ?? `AI ${slot}`),
    slot,
    duration,
    loop,
    autoCloseLoop,
    easing,
    keyframes,
    updatedAt: new Date().toISOString(),
  };

  return {
    summary: str(
      raw.summary,
      `${isModify ? 'Modified' : 'Generated'} ${keyframes.length}-keyframe "${preset.name}" motion`
    ),
    preset,
  };
}

// ---------------------------------------------------------------------------
// 7. WORLD TERRAFORM APPLIER
// ---------------------------------------------------------------------------

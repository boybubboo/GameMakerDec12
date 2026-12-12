import * as THREE from 'three';
import type {
  CharacterMakerDoc,
  CreatureBodyId,
  PropPresetId,
} from '../../types/maker';
import { buildCharacterRigAndMesh } from '../characterMakerBuilder';
import {
  createDefaultAddonConfig,
  createDefaultMouthRecessConfig,
  createDefaultSpikesConfig,
  createDefaultSurfaceCoat,
} from '../characterMaker/defaults';
import { createCharacterPresetDoc } from '../characterMaker/presets';
import {
  adaptHumanoidDocForProfile,
  buildHumanoidHeldPropMesh,
  resolveCastProfileForEntity,
  resolveSavedStandardHumanoidDoc,
} from '../characters/floatingIslandHumanoidCast';
import { buildGrapplingHookHandProp } from '../gameplay/grapplingHookSystem';
import {
  buildOrganicGarmentAssembly,
  DEFAULT_GARMENT_METRICS,
} from '../clothing/organicGarmentBuilder';
import { resolveTailoringSpec } from '../clothing/clothingCatalog';
import {
  polygonizeSdfToGeometry,
  SdfFieldEvaluator,
  type SdfPrimitive,
} from '../world/sdfMarchingCubes';
import { getOrBuildOrganicFlyerBatGeos } from './sdfBatBuilder';

const sdfCreatureDetailGeoCache = new Map<string, THREE.BufferGeometry>();
function getOrBuildSdfCreatureDetailGeo(
  key: string,
  prims: SdfPrimitive[],
  _halfExtents: [number, number, number],
  res = 12
): THREE.BufferGeometry {
  const cached = sdfCreatureDetailGeoCache.get(key);
  if (cached) return cached;
  const evalFn = new SdfFieldEvaluator(prims, 0.012);
  const geo = polygonizeSdfToGeometry(evalFn, 0, res, false).geometry;
  sdfCreatureDetailGeoCache.set(key, geo);
  return geo;
}

export interface CreatureAnimRefs {
  creatureType: CreatureBodyId;
  tail?: THREE.Group;
  wingL?: THREE.Group;
  wingR?: THREE.Group;
  head?: THREE.Group;
}

export interface HeroRig {
  group: THREE.Group;
  bodyPivot: THREE.Group;
  spinePivot?: THREE.Group;
  shadowDisc: THREE.Mesh;
  head: THREE.Group;
  torso: THREE.Mesh;
  armL: THREE.Group;
  armR: THREE.Group;
  forearmL?: THREE.Group;
  forearmR?: THREE.Group;
  handGripL?: THREE.Object3D;
  handGripR?: THREE.Object3D;
  legL: THREE.Group;
  legR: THREE.Group;
  sword?: THREE.Group;
  axe?: THREE.Group;
  bow?: THREE.Group;
  shovel?: THREE.Group;
  rake?: THREE.Group;
  hoe?: THREE.Group;
  broom?: THREE.Group;
  wateringCan?: THREE.Group;
  fishingPole?: THREE.Group;
  fishingRodTip?: THREE.Object3D;
  torch?: THREE.Group;
  grapplingHook?: THREE.Group;
  heldGeneric?: THREE.Mesh;
  shield?: THREE.Group | THREE.Mesh;
  wearHeadHat?: THREE.Group;
  wearHeadCrown?: THREE.Group;
  wearBodyCloak?: THREE.Group | THREE.Mesh;
  wearAccessoryAmulet?: THREE.Group;
}

export interface BaddieRig {
  isFlyer: boolean;
  bodyPivot: THREE.Group;
  torso?: THREE.Object3D;
  armR?: THREE.Group;
  armL?: THREE.Group;
  head?: THREE.Group;
  wingL?: THREE.Group;
  wingR?: THREE.Group;
  slashArc: THREE.Mesh;
  slashMat: THREE.MeshBasicMaterial;
  flashMaterials: THREE.MeshStandardMaterial[];
}

export function resolveCreatureType(name?: string, explicit?: CreatureBodyId): CreatureBodyId | undefined {
  if (explicit) return explicit;
  const lower = (name ?? '').toLowerCase();
  if (lower.includes('duckling') || lower.includes('duck')) return 'Duckling';
  if (lower.includes('skunk')) return 'Skunk';
  if (lower.includes('porcupine')) return 'Porcupine';
  if (lower.includes('mole')) return 'Mole Rat';
  if (lower.includes('vulture')) return 'Vulture';
  if (lower.includes('squirrel') || lower.includes('nutkin')) return 'Squirrel';
  if (lower.includes('badger') || lower.includes('barnaby')) return 'Badger';
  if (lower.includes('owl') || lower.includes('hoot')) return 'Owl';
  return undefined;
}

export function resolvePropPreset(name?: string, explicit?: PropPresetId): PropPresetId | undefined {
  if (explicit) return explicit;
  const lower = (name ?? '').toLowerCase();
  if (lower.includes('crafting') || lower.includes('workbench') || lower.includes('anvil') || lower.includes('bench')) {
    return 'craftingBench';
  }
  if (lower.includes('tavern') || lower.includes('inn')) return 'tavern';
  if (lower.includes('cottage') || lower.includes('burrow') || lower.includes('home')) return 'cottage';
  if (lower.includes('dock') || lower.includes('pier') || lower.includes('jetty')) return 'dock';
  if (lower.includes('campfire') || lower.includes('bonfire')) return 'campfire';
  if (lower.includes('plinth') || lower.includes('waystone') || lower.includes('save point')) {
    return 'savePlinth';
  }
  if (lower.includes('ramp') || lower.includes('jump')) return 'ramp';
  if (lower.includes('flight') || lower.includes('fly cube') || lower.includes('wing cube')) {
    return 'flightCube';
  }
  if (lower.includes('boost') || lower.includes('turbo pad')) return 'boostPad';
  if (lower.includes('barrier') || lower.includes('barricade')) return 'roadBarrier';
  if (lower.includes('arch') || lower.includes('gate')) return 'checkpointArch';
  if (lower.includes('chopping log') || lower.includes('chop log') || lower.includes('split log') || lower.includes('firewood log')) return 'choppingLog';
  if (lower.includes('lever') || lower.includes('switch')) return 'pullLever';
  if (lower.includes('pull rope') || lower.includes('bell rope') || lower.includes('rope pull')) return 'pullRope';
  if (/\b(bed|cot|bunk)\b/.test(lower)) return 'bed';
  if (lower.includes('mound') || lower.includes('dig spot') || lower.includes('buried') || lower.includes('earth pile')) return 'earthMound';
  if (lower.includes('garden') || lower.includes('flowerbed') || lower.includes('crop patch') || lower.includes('planter')) return 'gardenPatch';
  if (lower.includes('leaf pile') || lower.includes('autumn leaves') || lower.includes('leaves pile')) return 'leafPile';
  if (lower.includes('signpost')) return 'signpost';
  return undefined;
}

function defaultPaletteForCreature(creature: CreatureBodyId): {
  tunic: string;
  cloak: string;
  hair: string;
  skin: string;
} {
  switch (creature) {
    case 'Skunk':
      return { tunic: '#1E2028', cloak: '#F8FAFC', hair: '#1A1B22', skin: '#1E2028' };
    case 'Porcupine':
      return { tunic: '#6D442B', cloak: '#D6C3A5', hair: '#3B281E', skin: '#8D5B3C' };
    case 'Mole Rat':
      return { tunic: '#D99B8C', cloak: '#785542', hair: '#A17C6B', skin: '#E8B3A4' };
    case 'Vulture':
      return { tunic: '#38303E', cloak: '#EDE7DE', hair: '#524957', skin: '#E57373' };
    case 'Duckling':
      return { tunic: '#FACC15', cloak: '#FEF08A', hair: '#F59E0B', skin: '#FDE047' };
    case 'Squirrel':
      return { tunic: '#C25E28', cloak: '#F6E5C9', hair: '#9A4319', skin: '#D47338' };
    case 'Badger':
      return { tunic: '#343A46', cloak: '#F1F5F9', hair: '#1E293B', skin: '#272C36' };
    case 'Owl':
      return { tunic: '#7C5A40', cloak: '#F5EAD8', hair: '#4E3626', skin: '#8D6748' };
  }
}

function tintLimbColor<T extends { color: string }>(profile: T, color: string): T {
  return { ...profile, color };
}

function buildSdfCreatureDoc(
  creature: CreatureBodyId,
  colors: { tunic: string; cloak: string; hair: string; skin: string }
): CharacterMakerDoc {
  const addons = createDefaultAddonConfig();
  const baseCoat = createDefaultSurfaceCoat();
  const baseSpikes = createDefaultSpikesConfig();
  const smileMouth = {
    ...createDefaultMouthRecessConfig(),
    enabled: true,
    width: 0.044,
    height: 0.018,
    depth: 0.022,
    smileCurve: 0.008,
  };

  if (creature === 'Skunk') {
    const doc = createCharacterPresetDoc('storyFox');
    const black = colors.tunic || '#1A1B22';
    const white = colors.cloak || '#F8FAFC';
    return {
      ...doc,
      head: tintLimbColor(doc.head, black),
      neck: tintLimbColor(doc.neck, black),
      torso: tintLimbColor(doc.torso, black),
      belly: tintLimbColor(doc.belly, white),
      hips: tintLimbColor(doc.hips, black),
      upperArm: tintLimbColor(doc.upperArm, black),
      lowerArm: tintLimbColor(doc.lowerArm, black),
      upperLeg: tintLimbColor(doc.upperLeg, black),
      lowerLeg: tintLimbColor(doc.lowerLeg, black),
      snoutColor: black,
      bellyPatchEnabled: true,
      bellyPatchShape: 'teardrop',
      bellyColor: white,
      extremityTipColor: white,
      earStyle: 'animalPerk',
      earSize: 0.85,
      earColor: black,
      innerEarEnabled: true,
      innerEarColor: '#F48FB1',
      noseStyle: 'buttonSphere',
      noseSize: 0.95,
      noseColor: '#F48FB1',
      hairStyle: 'mohawk',
      hairSize: 0.85,
      hairColor: white,
      tailStyle: 'squirrelPlume',
      tailCurl: 0.58,
      tailSCurve: 0.95,
      tailProfile: { ...doc.tailProfile, length: 0.72, startRadius: 0.08, midRadius: 0.145, endRadius: 0.11, color: black },
      surfaceCoat: { ...baseCoat, mode: 'furShort', intensity: 0.52, density: 0.85, tipColor: white, faceLengthScale: 0.45 },
      addons,
    };
  }

  if (creature === 'Porcupine') {
    const doc = createCharacterPresetDoc('storyBear');
    const brown = colors.skin || '#8D5B3C';
    const tunic = colors.tunic || '#6D442B';
    const cream = colors.cloak || '#D6C3A5';
    return {
      ...doc,
      head: tintLimbColor(doc.head, brown),
      neck: tintLimbColor(doc.neck, brown),
      torso: tintLimbColor(doc.torso, tunic),
      belly: tintLimbColor(doc.belly, cream),
      hips: tintLimbColor(doc.hips, tunic),
      upperArm: tintLimbColor(doc.upperArm, brown),
      lowerArm: tintLimbColor(doc.lowerArm, brown),
      upperLeg: tintLimbColor(doc.upperLeg, tunic),
      lowerLeg: tintLimbColor(doc.lowerLeg, brown),
      snoutColor: brown,
      bellyPatchEnabled: true,
      bellyColor: cream,
      earStyle: 'animalPerk',
      earSize: 0.78,
      earColor: brown,
      noseStyle: 'buttonSphere',
      noseColor: '#E88D8D',
      hairStyle: 'none',
      tailStyle: 'bunnyCotton',
      tailProfile: { ...doc.tailProfile, length: 0.2, startRadius: 0.055, midRadius: 0.045, endRadius: 0.025, color: brown },
      spikes: {
        ...baseSpikes,
        enabled: true,
        style: 'porcupineQuills',
        zone: 'headAndBack',
        density: 1.35,
        length: 0.24,
        thickness: 1.15,
        sweepDeg: 44,
        color: '#292524',
        tipColor: '#F5E6C8',
      },
      surfaceCoat: { ...baseCoat, mode: 'furShort', intensity: 0.4, density: 0.72, tipColor: '#B89574', faceLengthScale: 0.38 },
      addons,
    };
  }

  if (creature === 'Mole Rat') {
    const doc = createCharacterPresetDoc('pocketCritter');
    const skin = colors.skin || '#E8B3A4';
    const tunic = colors.tunic || '#D99B8C';
    return {
      ...doc,
      head: { ...doc.head, startRadius: 0.165, midRadius: 0.175, endRadius: 0.14, color: skin },
      neck: tintLimbColor(doc.neck, skin),
      torso: tintLimbColor(doc.torso, tunic),
      belly: tintLimbColor(doc.belly, '#F5CBC0'),
      hips: tintLimbColor(doc.hips, tunic),
      upperArm: tintLimbColor(doc.upperArm, skin),
      lowerArm: tintLimbColor(doc.lowerArm, skin),
      upperLeg: tintLimbColor(doc.upperLeg, tunic),
      lowerLeg: tintLimbColor(doc.lowerLeg, skin),
      snoutLength: 0.14,
      snoutWidth: 0.125,
      snoutColor: skin,
      bellyPatchEnabled: true,
      bellyColor: '#F7D4C8',
      extremityTipColor: '#E2D4C0',
      handStyle: 'claw',
      handScale: 1.3,
      footStyle: 'paw',
      footScale: 1.15,
      earStyle: 'none',
      hairStyle: 'none',
      noseStyle: 'buttonSphere',
      noseSize: 1.18,
      noseColor: '#F06292',
      eyelidRestHeight: 0.36,
      mouthRecessEnabled: true,
      mouthRecess: smileMouth,
      mouthTeethStyle: 'buck',
      buckTeethSize: 1.28,
      tailStyle: 'catTail',
      tailCurl: 0.15,
      tailProfile: { ...doc.tailProfile, length: 0.38, startRadius: 0.036, midRadius: 0.025, endRadius: 0.015, color: skin },
      surfaceCoat: { ...baseCoat, mode: 'none' },
      addons: {
        ...addons,
        eyewear: 'goggles',
        eyewearColor: '#5D4037',
        eyewearLensColor: '#67E8F9',
        eyewearOffsetY: 0.11,
        eyewearOffsetZ: 0.035,
        eyewearScale: 1.05,
      },
    };
  }

  if (creature === 'Duckling') {
    const doc = createCharacterPresetDoc('storyTweety');
    const yellow = colors.skin || '#FDE047';
    const tunic = colors.tunic || '#FACC15';
    const cream = colors.cloak || '#FEF9C3';
    return {
      ...doc,
      head: tintLimbColor(doc.head, yellow),
      neck: tintLimbColor(doc.neck, yellow),
      torso: tintLimbColor(doc.torso, tunic),
      belly: tintLimbColor(doc.belly, cream),
      hips: tintLimbColor(doc.hips, tunic),
      upperArm: tintLimbColor(doc.upperArm, yellow),
      lowerArm: tintLimbColor(doc.lowerArm, yellow),
      upperLeg: tintLimbColor(doc.upperLeg, '#FB923C'),
      lowerLeg: tintLimbColor(doc.lowerLeg, '#FB923C'),
      bellyPatchEnabled: true,
      bellyColor: cream,
      extremityTipColor: '#FB923C',
      beakStyle: 'duck',
      beakLength: 0.15,
      beakWidth: 0.13,
      beakHeight: 0.075,
      beakColor: '#FB923C',
      beakLowerColor: '#EA580C',
      hairStyle: 'featherTuft',
      hairSize: 0.95,
      hairColor: yellow,
      handStyle: 'birdWing',
      footStyle: 'biped',
      wingStyle: 'angelFeather',
      wingSpan: 0.36,
      wingColor: yellow,
      wingTipColor: cream,
      tailStyle: 'birdTail',
      tailProfile: { ...doc.tailProfile, length: 0.24, color: yellow },
      surfaceCoat: { ...baseCoat, mode: 'feathersPlush', intensity: 0.45, density: 0.85, tipColor: cream },
      addons,
    };
  }

  if (creature === 'Squirrel') {
    const doc = createCharacterPresetDoc('storySquirrel');
    const russet = colors.tunic || '#C25E28';
    const cream = colors.cloak || '#F6E5C9';
    return {
      ...doc,
      head: tintLimbColor(doc.head, colors.skin || russet),
      neck: tintLimbColor(doc.neck, russet),
      torso: tintLimbColor(doc.torso, russet),
      belly: tintLimbColor(doc.belly, cream),
      hips: tintLimbColor(doc.hips, russet),
      upperArm: tintLimbColor(doc.upperArm, russet),
      lowerArm: tintLimbColor(doc.lowerArm, russet),
      upperLeg: tintLimbColor(doc.upperLeg, russet),
      lowerLeg: tintLimbColor(doc.lowerLeg, russet),
      bellyPatchEnabled: true,
      bellyColor: cream,
      earColor: russet,
      innerEarColor: cream,
      tailProfile: { ...doc.tailProfile, color: russet },
      extremityTipColor: cream,
      addons,
    };
  }

  if (creature === 'Badger') {
    const doc = createCharacterPresetDoc('storyBear');
    const charcoal = colors.skin || '#272C36';
    const slate = colors.tunic || '#343A46';
    const white = colors.cloak || '#F1F5F9';
    return {
      ...doc,
      head: tintLimbColor(doc.head, charcoal),
      neck: tintLimbColor(doc.neck, slate),
      torso: tintLimbColor(doc.torso, slate),
      belly: tintLimbColor(doc.belly, '#64748B'),
      hips: tintLimbColor(doc.hips, slate),
      upperArm: tintLimbColor(doc.upperArm, charcoal),
      lowerArm: tintLimbColor(doc.lowerArm, charcoal),
      upperLeg: tintLimbColor(doc.upperLeg, charcoal),
      lowerLeg: tintLimbColor(doc.lowerLeg, charcoal),
      snoutColor: white,
      bellyPatchEnabled: true,
      bellyPatchShape: 'chestBib',
      bellyColor: '#94A3B8',
      extremityTipColor: white,
      earStyle: 'animalPerk',
      earSize: 0.8,
      earColor: charcoal,
      innerEarEnabled: true,
      innerEarColor: white,
      hairStyle: 'mohawk',
      hairSize: 0.72,
      hairColor: white,
      noseStyle: 'buttonSphere',
      noseColor: '#1E293B',
      handStyle: 'claw',
      tailStyle: 'bunnyCotton',
      tailProfile: { ...doc.tailProfile, length: 0.24, color: white },
      surfaceCoat: { ...baseCoat, mode: 'furShort', intensity: 0.48, density: 0.85, tipColor: '#CBD5E1' },
      addons,
    };
  }

  if (creature === 'Owl') {
    const doc = createCharacterPresetDoc('storyOwl');
    const brown = colors.skin || '#7C5A40';
    const cream = colors.cloak || '#F5EAD8';
    return {
      ...doc,
      head: tintLimbColor(doc.head, brown),
      neck: tintLimbColor(doc.neck, brown),
      torso: tintLimbColor(doc.torso, colors.tunic || brown),
      belly: tintLimbColor(doc.belly, cream),
      hips: tintLimbColor(doc.hips, brown),
      upperArm: tintLimbColor(doc.upperArm, brown),
      lowerArm: tintLimbColor(doc.lowerArm, colors.hair || '#4E3626'),
      bellyPatchEnabled: true,
      bellyColor: cream,
      earColor: colors.hair || '#4E3626',
      wingColor: brown,
      wingTipColor: colors.hair || '#4E3626',
      addons,
    };
  }

  // Vulture
  const vultureDoc = createCharacterPresetDoc('storyOwl');
  const darkFeather = colors.tunic || '#38303E';
  const ruffCream = colors.cloak || '#EDE7DE';
  const baldHead = colors.skin || '#E57373';
  return {
    ...vultureDoc,
    head: { ...vultureDoc.head, startRadius: 0.145, midRadius: 0.15, endRadius: 0.125, length: 0.24, color: baldHead },
    neck: { ...vultureDoc.neck, startRadius: 0.085, midRadius: 0.075, endRadius: 0.07, length: 0.16, color: baldHead },
    torso: tintLimbColor(vultureDoc.torso, darkFeather),
    belly: tintLimbColor(vultureDoc.belly, '#524957'),
    hips: tintLimbColor(vultureDoc.hips, darkFeather),
    upperArm: tintLimbColor(vultureDoc.upperArm, darkFeather),
    lowerArm: tintLimbColor(vultureDoc.lowerArm, '#2E2832'),
    upperLeg: tintLimbColor(vultureDoc.upperLeg, '#334155'),
    lowerLeg: tintLimbColor(vultureDoc.lowerLeg, '#334155'),
    bellyPatchEnabled: true,
    bellyPatchShape: 'chestBib',
    bellyColor: ruffCream,
    earStyle: 'none',
    hairStyle: 'none',
    beakStyle: 'eagleHawk',
    beakLength: 0.22,
    beakWidth: 0.095,
    beakHeight: 0.085,
    beakHook: 0.85,
    beakColor: '#EAB308',
    beakLowerColor: '#334155',
    eyeSize: 0.042,
    irisColor: '#FACC15',
    wingStyle: 'bat',
    wingSpan: 0.72,
    wingColor: '#2E2832',
    wingTipColor: '#524957',
    handStyle: 'birdWing',
    tailStyle: 'birdTail',
    tailProfile: { ...vultureDoc.tailProfile, length: 0.36, color: '#2E2832' },
    surfaceCoat: { ...baseCoat, mode: 'feathersAvian', intensity: 0.5, density: 0.82, tipColor: '#6B6073', faceLengthScale: 0.05 },
    addons,
  };
}

function buildSdfHeroDoc(
  heroBody: string,
  colors: { tunic: string; cloak: string; hair: string; skin: string }
): CharacterMakerDoc {
  const base = createCharacterPresetDoc(
    heroBody === 'Explorer' || heroBody === 'Adventurer' ? 'adventurer' : 'standardHumanoid'
  );
  const baseAddons = createDefaultAddonConfig();
  const baseCoat = createDefaultSurfaceCoat();
  const smileMouth = {
    ...createDefaultMouthRecessConfig(),
    enabled: true,
    width: 0.044,
    height: 0.017,
    depth: 0.02,
    smileCurve: 0.009,
  };

  const isMetal = heroBody === 'Knight' || heroBody === 'Robot';
  const skinColor = heroBody === 'Robot' ? '#94A3B8' : colors.skin;
  const tunicColor = colors.tunic;
  const hairColor = heroBody === 'Ninja' ? '#1F1F24' : colors.hair;
  const bootColor = heroBody === 'Robot' ? '#475569' : '#3B2B23';

  let headGear = baseAddons.headGear;
  let headGearColor = tunicColor;
  let headGearAccentColor = '#F2C230';
  let bodyGear = baseAddons.bodyGear;
  let bodyGearColor = colors.cloak;
  let bodyGearAccentColor = bootColor;
  let eyewear = baseAddons.eyewear;
  let eyewearColor = '#1E293B';
  let eyewearLensColor = '#3AA0FF';
  let hairStyle = base.hairStyle;

  if (heroBody === 'Wizard') {
    headGear = 'wizardHat';
    headGearColor = tunicColor;
    headGearAccentColor = '#F2C230';
    bodyGear = 'cape';
    bodyGearColor = colors.cloak;
    hairStyle = 'wavyShoulder';
  } else if (heroBody === 'Knight') {
    headGear = 'none';
    bodyGear = 'cape';
    bodyGearColor = colors.cloak;
    hairStyle = 'shortCrop';
  } else if (heroBody === 'Ninja') {
    hairStyle = 'messySpiky';
    bodyGear = 'scarf';
    bodyGearColor = colors.cloak;
  } else if (heroBody === 'Explorer') {
    headGear = 'strawHat';
    headGearColor = '#D4A86A';
    headGearAccentColor = '#78350F';
    bodyGear = 'backpack';
    bodyGearColor = '#5C4033';
    bodyGearAccentColor = '#D4A86A';
  } else if (heroBody === 'Adventurer') {
    headGear = 'adventurerCap';
    headGearColor = tunicColor;
    headGearAccentColor = '#F2C230';
    bodyGear = 'cape';
    bodyGearColor = colors.cloak;
  } else if (heroBody === 'Robot') {
    hairStyle = 'none';
    eyewear = 'cyberVisor';
    eyewearColor = '#334155';
    eyewearLensColor = '#3AA0FF';
  }

  return {
    ...base,
    materialFinish: isMetal ? 'toonSatin' : 'clay',
    head: tintLimbColor(base.head, skinColor),
    neck: tintLimbColor(base.neck, skinColor),
    torso: tintLimbColor(base.torso, tunicColor),
    belly: tintLimbColor(base.belly, tunicColor),
    hips: tintLimbColor(base.hips, heroBody === 'Knight' ? '#64748B' : '#2D3748'),
    upperArm: tintLimbColor(base.upperArm, tunicColor),
    lowerArm: tintLimbColor(base.lowerArm, skinColor),
    upperLeg: tintLimbColor(base.upperLeg, heroBody === 'Knight' ? '#64748B' : '#2D3748'),
    lowerLeg: tintLimbColor(base.lowerLeg, bootColor),
    snoutColor: skinColor,
    extremityTipColor: heroBody === 'Robot' ? '#64748B' : skinColor,
    hairStyle,
    hairColor,
    irisColor: heroBody === 'Robot' ? '#3AA0FF' : '#2563EB',
    mouthRecessEnabled: heroBody !== 'Robot',
    mouthRecess: { ...smileMouth, enabled: heroBody !== 'Robot' },
    surfaceCoat: { ...baseCoat, mode: 'none' },
    addons: {
      ...baseAddons,
      eyewear,
      eyewearColor,
      eyewearLensColor,
      headGear,
      headGearColor,
      headGearAccentColor,
      bodyGear,
      bodyGearColor,
      bodyGearAccentColor,
    },
  };
}

function attachHeroEquipmentAndWearables(
  heroBody: string,
  head: THREE.Object3D,
  hipsBone: THREE.Object3D,
  chestBone: THREE.Object3D,
  handLBone: THREE.Object3D,
  handRBone: THREE.Object3D,
  colors: { tunic: string; cloak: string; hair: string; skin: string }
) {
  const bootMat = new THREE.MeshStandardMaterial({ color: '#3B2B23', roughness: 0.8 });
  const goldMat = new THREE.MeshStandardMaterial({ color: '#F2C230', roughness: 0.28, metalness: 0.85 });
  const steelMat = new THREE.MeshStandardMaterial({ color: '#D0D7E2', roughness: 0.25, metalness: 0.88 });
  const axeWoodMat = new THREE.MeshStandardMaterial({ color: '#8F5A32', roughness: 0.82, flatShading: true });
  const axeSteelMat = new THREE.MeshStandardMaterial({ color: '#BCC7D6', roughness: 0.3, metalness: 0.82, flatShading: true });
  const axeEdgeMat = new THREE.MeshStandardMaterial({ color: '#EEF4FA', roughness: 0.18, metalness: 0.92, flatShading: true });

  // Knight plume crest / Robot antenna (organic SDF sculpted)
  if (heroBody === 'Knight') {
    const plume = new THREE.Mesh(
      getOrBuildSdfCreatureDetailGeo(
        'hero_knight_plume',
        [
          {
            kind: 'capsule',
            a: [0, -0.09, 0],
            b: [0, 0.09, 0],
            startRadius: 0.038,
            midRadius: 0.052,
            endRadius: 0.042,
            curvature: 0.015,
            blendScale: 1,
            color: [1, 1, 1],
            boneA: 0,
          },
        ],
        [0.09, 0.16, 0.09],
        12
      ),
      new THREE.MeshStandardMaterial({ color: colors.cloak, roughness: 0.65 })
    );
    plume.rotation.x = Math.PI / 2;
    plume.position.set(0, 0.2, -0.02);
    plume.castShadow = true;
    head.add(plume);
  } else if (heroBody === 'Robot') {
    const stem = new THREE.Mesh(
      getOrBuildSdfCreatureDetailGeo(
        'hero_robot_antenna_stem',
        [
          {
            kind: 'capsule',
            a: [0, -0.07, 0],
            b: [0, 0.07, 0],
            startRadius: 0.02,
            midRadius: 0.017,
            endRadius: 0.014,
            curvature: 0,
            blendScale: 1,
            color: [1, 1, 1],
            boneA: 0,
          },
        ],
        [0.05, 0.11, 0.05],
        10
      ),
      steelMat
    );
    stem.position.set(0, 0.2, 0);
    const tip = new THREE.Mesh(
      getOrBuildSdfCreatureDetailGeo(
        'hero_robot_antenna_tip',
        [
          {
            kind: 'ellipsoid',
            a: [0, 0, 0],
            b: [0.036, 0.036, 0.036],
            startRadius: 0.036,
            midRadius: 0.036,
            endRadius: 0.036,
            curvature: 0,
            blendScale: 1,
            color: [1, 1, 1],
            boneA: 0,
          },
        ],
        [0.06, 0.06, 0.06],
        10
      ),
      new THREE.MeshStandardMaterial({ color: '#3AA0FF', emissive: '#3AA0FF', emissiveIntensity: 1.1 })
    );
    tip.position.set(0, 0.28, 0);
    head.add(stem, tip);
  }

  const handGripR = new THREE.Object3D();
  handGripR.position.set(0, -0.02, 0.02);
  handRBone.add(handGripR);

  const handGripL = new THREE.Object3D();
  handGripL.position.set(0, -0.02, 0.02);
  handLBone.add(handGripL);

  // Sword
  const sword = new THREE.Group();
  sword.position.set(0, -0.02, 0.05);
  const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.16, 8), bootMat);
  hilt.rotation.x = Math.PI / 2;
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 0.05), goldMat);
  guard.position.z = 0.08;
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, 0.54), steelMat);
  blade.position.z = 0.36;
  blade.castShadow = true;
  sword.add(hilt, guard, blade);
  handRBone.add(sword);

  // Axe
  const axe = new THREE.Group();
  axe.position.set(0, -0.02, 0.06);
  axe.visible = false;
  const axeHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.036, 0.84, 6), axeWoodMat);
  axeHandle.rotation.x = Math.PI / 2;
  axeHandle.position.z = 0.3;
  axeHandle.castShadow = true;
  const axeCollar = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.11, 0.14), axeSteelMat);
  axeCollar.position.set(0, 0.02, 0.62);
  const axeHead = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.28, 0.22), axeSteelMat);
  axeHead.position.set(0, -0.09, 0.65);
  axeHead.castShadow = true;
  const axeBevel = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.29, 4), axeEdgeMat);
  axeBevel.position.set(0, -0.21, 0.66);
  axeBevel.rotation.x = Math.PI / 2;
  axe.add(axeHandle, axeCollar, axeHead, axeBevel);
  handRBone.add(axe);

  // Fishing Pole
  const fishingPole = new THREE.Group();
  fishingPole.position.set(0, -0.02, 0.06);
  fishingPole.visible = false;
  const bambooMat = new THREE.MeshStandardMaterial({ color: '#C99B4E', roughness: 0.68, flatShading: true });
  const rodCorkMat = new THREE.MeshStandardMaterial({ color: '#7D4E2A', roughness: 0.85 });
  const rodGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.28, 6), rodCorkMat);
  rodGrip.rotation.x = Math.PI / 2;
  rodGrip.position.z = 0.08;
  const rodShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.028, 1.84, 8), bambooMat);
  rodShaft.rotation.x = Math.PI / 2;
  rodShaft.position.set(0, 0, 1.08);
  rodShaft.castShadow = true;
  const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.045, 10), goldMat);
  reel.rotation.z = Math.PI / 2;
  reel.position.set(0.04, -0.05, 0.26);
  const fishingRodTip = new THREE.Object3D();
  fishingRodTip.position.set(0, 0, 2.0);
  fishingPole.add(rodGrip, rodShaft, reel, fishingRodTip);
  handRBone.add(fishingPole);

  // Pine Torch + pre-mounted PointLight (intensity 0 initially so WebGPU shader never recompiles)
  const torch = new THREE.Group();
  torch.position.set(0, -0.02, 0.06);
  torch.visible = false;
  const torchStick = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.025, 0.62, 6), axeWoodMat);
  torchStick.rotation.x = Math.PI / 2 - 0.35;
  torchStick.position.set(0, 0.08, 0.22);
  const torchFlame = new THREE.Mesh(
    new THREE.ConeGeometry(0.095, 0.24, 6),
    new THREE.MeshStandardMaterial({ color: '#FFBA49', emissive: '#FF6B00', emissiveIntensity: 2.0, roughness: 0.2, flatShading: true })
  );
  torchFlame.position.set(0, 0.22, 0.44);
  const torchLight = new THREE.PointLight('#FF9E44', 0, 14, 1.6);
  torchLight.position.set(0, 0.24, 0.56);
  torch.userData.torchLight = torchLight;
  torch.add(torchStick, torchFlame);
  handRBone.add(torch, torchLight);

  // Generic held parcel/orb
  const heldGeneric = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.11, 0),
    new THREE.MeshStandardMaterial({ color: '#F59E0B', roughness: 0.45, flatShading: true })
  );
  heldGeneric.position.set(0, -0.04, 0.12);
  heldGeneric.visible = false;
  handRBone.add(heldGeneric);

  // Shovel
  const shovel = new THREE.Group();
  shovel.position.set(0, -0.02, 0.06);
  shovel.visible = false;
  const shShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.96, 6), axeWoodMat);
  shShaft.rotation.x = Math.PI / 2;
  shShaft.position.z = 0.36;
  shShaft.castShadow = true;
  const shBlade = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.032, 0.28), axeSteelMat);
  shBlade.position.z = 0.9;
  shBlade.castShadow = true;
  shovel.add(shShaft, shBlade);
  handRBone.add(shovel);

  // Garden Rake
  const rake = new THREE.Group();
  rake.position.set(0, -0.02, 0.06);
  rake.visible = false;
  const rkShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 1.12, 6), axeWoodMat);
  rkShaft.rotation.x = Math.PI / 2;
  rkShaft.position.z = 0.44;
  rkShaft.castShadow = true;
  const rkBar = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.04, 0.04), axeSteelMat);
  rkBar.position.z = 1.0;
  rake.add(rkShaft, rkBar);
  for (let ti = -2; ti <= 2; ti++) {
    const tine = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.007, 0.12, 4), axeSteelMat);
    tine.position.set(ti * 0.08, -0.055, 1.0);
    rake.add(tine);
  }
  handRBone.add(rake);

  // Garden Hoe
  const hoe = new THREE.Group();
  hoe.position.set(0, -0.02, 0.06);
  hoe.visible = false;
  const hoeShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 1.05, 6), axeWoodMat);
  hoeShaft.rotation.x = Math.PI / 2;
  hoeShaft.position.z = 0.42;
  hoeShaft.castShadow = true;
  const hoeBlade = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.2, 0.032), axeSteelMat);
  hoeBlade.position.set(0, -0.1, 0.94);
  hoeBlade.rotation.x = 0.22;
  hoeBlade.castShadow = true;
  hoe.add(hoeShaft, hoeBlade);
  handRBone.add(hoe);

  // Birch Broom
  const broom = new THREE.Group();
  broom.position.set(0, -0.02, 0.06);
  broom.visible = false;
  const brStick = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 1.08, 6), axeWoodMat);
  brStick.rotation.x = Math.PI / 2;
  brStick.position.z = 0.42;
  brStick.castShadow = true;
  const strawMat = new THREE.MeshStandardMaterial({ color: '#EAB308', roughness: 0.9, flatShading: true });
  const brBrush = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.34, 7), strawMat);
  brBrush.rotation.x = -Math.PI / 2;
  brBrush.scale.set(1.2, 1, 0.65);
  brBrush.position.z = 1.02;
  brBrush.castShadow = true;
  broom.add(brStick, brBrush);
  handRBone.add(broom);

  // Copper Watering Can
  const wateringCan = new THREE.Group();
  wateringCan.position.set(0, -0.04, 0.12);
  wateringCan.visible = false;
  const copperMat = new THREE.MeshStandardMaterial({ color: '#D97706', roughness: 0.35, metalness: 0.65, flatShading: true });
  const wcBody = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.25, 10), copperMat);
  wcBody.position.set(0, -0.12, 0.04);
  wcBody.castShadow = true;
  const wcSpout = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.044, 0.28, 6), copperMat);
  wcSpout.position.set(0, -0.04, 0.24);
  wcSpout.rotation.x = Math.PI / 3;
  const wcRose = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.024, 0.05, 8), goldMat);
  wcRose.position.set(0, 0.04, 0.36);
  wcRose.rotation.x = Math.PI / 3;
  const wcHandle = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.018, 6, 10, Math.PI), copperMat);
  wcHandle.rotation.y = Math.PI / 2;
  wcHandle.position.set(0, 0.0, 0.04);
  wateringCan.add(wcBody, wcSpout, wcRose, wcHandle);
  handRBone.add(wateringCan);

  // Grappling Hook Launcher
  const grapplingHook = buildGrapplingHookHandProp(1.0);
  grapplingHook.position.set(0, -0.02, 0.06);
  handRBone.add(grapplingHook);

  // Hunting Bow on left hand
  const bow = new THREE.Group();
  bow.position.set(0.04, -0.02, 0.1);
  bow.visible = false;
  const bowCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.46, -0.04),
    new THREE.Vector3(0, -0.22, 0.12),
    new THREE.Vector3(0, 0, 0.18),
    new THREE.Vector3(0, 0.22, 0.12),
    new THREE.Vector3(0, 0.46, -0.04),
  ]);
  const bowStave = new THREE.Mesh(new THREE.TubeGeometry(bowCurve, 12, 0.026, 6, false), axeWoodMat);
  bowStave.castShadow = true;
  const bowStringGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0.46, -0.04),
    new THREE.Vector3(0, 0, -0.04),
    new THREE.Vector3(0, -0.46, -0.04),
  ]);
  const bowStringLine = new THREE.Line(
    bowStringGeo,
    new THREE.LineBasicMaterial({ color: '#F8FAFC' })
  );
  const bowArrowGroup = new THREE.Group();
  bowArrowGroup.visible = false;
  const nockShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.68, 5), axeWoodMat);
  nockShaft.rotation.x = Math.PI / 2;
  nockShaft.position.set(0.025, 0, 0.24);
  const nockTip = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.09, 4), axeSteelMat);
  nockTip.rotation.x = Math.PI / 2;
  nockTip.position.set(0.025, 0, 0.6);
  bowArrowGroup.add(nockShaft, nockTip);
  bow.userData.bowStringLine = bowStringLine;
  bow.userData.bowArrowGroup = bowArrowGroup;
  bow.userData.bowScale = 1;
  bow.add(bowStave, bowStringLine, bowArrowGroup);
  handLBone.add(bow);

  // Off-Hand Shield
  const shield = new THREE.Group();
  shield.position.set(0.11, 0.02, 0.06);
  shield.rotation.set(0.04, -0.22, 0);
  const shieldFaceMat = new THREE.MeshStandardMaterial({ color: '#B47634', roughness: 0.62, flatShading: true });
  const shieldRimMat = new THREE.MeshStandardMaterial({ color: '#94A3B8', roughness: 0.35, metalness: 0.52 });
  const shieldBoard = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.22, 0.05, 8), shieldFaceMat);
  shieldBoard.rotation.z = Math.PI / 2;
  shieldBoard.scale.set(1.16, 1, 0.92);
  shieldBoard.castShadow = true;
  const shieldRim = new THREE.Mesh(new THREE.TorusGeometry(0.245, 0.025, 6, 12), shieldRimMat);
  shieldRim.rotation.y = Math.PI / 2;
  shieldRim.scale.set(0.92, 1.12, 1);
  const shieldBoss = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 6), shieldRimMat);
  shieldBoss.position.set(0.032, 0, 0);
  shieldBoss.scale.set(0.55, 1, 1);
  shield.userData.tintMeshes = [shieldBoard];
  shield.add(shieldBoard, shieldRim, shieldBoss);
  handLBone.add(shield);

  // Wearable Body Cloak (curved multi-rib organic drape, never flat cardboard)
  const cloakAssembly = buildOrganicGarmentAssembly(
    resolveTailoringSpec('drapedCape', {
      primaryColor: '#256F3E',
      secondaryColor: '#F2C230',
      hemLength: 0.72,
      hemFlare: 0.38,
      hasCollar: true,
    }),
    DEFAULT_GARMENT_METRICS
  );
  const wearBodyCloak = cloakAssembly.pieces[0]?.group ?? cloakAssembly.root;
  wearBodyCloak.name = 'HeroLegacy_DrapedCape';
  wearBodyCloak.position.set(0, 0.44, 0);
  const cloakTint: THREE.Mesh[] = [];
  wearBodyCloak.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && cloakTint.length === 0) cloakTint.push(m);
  });
  wearBodyCloak.userData.tintMeshes = cloakTint;
  wearBodyCloak.visible = false;
  hipsBone.add(wearBodyCloak);

  // Wearable Chest Amulet
  const wearAccessoryAmulet = new THREE.Group();
  wearAccessoryAmulet.position.set(0, 0.08, 0.22);
  wearAccessoryAmulet.visible = false;
  const amuletRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.08, 0.022, 6, 10),
    new THREE.MeshStandardMaterial({ color: '#E7E5E4', roughness: 0.7, flatShading: true })
  );
  const amuletGem = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.055, 0),
    new THREE.MeshStandardMaterial({ color: '#2DD4BF', emissive: '#14B8A6', emissiveIntensity: 1.2, roughness: 0.2 })
  );
  amuletGem.position.z = 0.015;
  wearAccessoryAmulet.userData.tintMeshes = [amuletGem];
  wearAccessoryAmulet.add(amuletRing, amuletGem);
  chestBone.add(wearAccessoryAmulet);

  // Wearable Hat & Crown (true hollow-cavity bases so the skull sits inside naturally)
  const hatAssembly = buildOrganicGarmentAssembly(
    resolveTailoringSpec('wideBrimHat', {
      primaryColor: '#9A5B2F',
      secondaryColor: '#2F855A',
      trimColor: '#F59E0B',
      hasFeather: true,
    }),
    { ...DEFAULT_GARMENT_METRICS, headRx: 0.22, headRz: 0.22, headHeight: 0.32 }
  );
  const wearHeadHat = hatAssembly.pieces[0]?.group ?? hatAssembly.root;
  wearHeadHat.name = 'HeroLegacy_HollowHat';
  wearHeadHat.position.set(0, 0.09, 0);
  const hatTint: THREE.Mesh[] = [];
  wearHeadHat.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && hatTint.length === 0) hatTint.push(m);
  });
  wearHeadHat.userData.tintMeshes = hatTint;
  wearHeadHat.visible = false;
  head.add(wearHeadHat);

  const crownAssembly = buildOrganicGarmentAssembly(
    resolveTailoringSpec('thickCrown', {
      primaryColor: '#F2C230',
      secondaryColor: '#991B1B',
    }),
    { ...DEFAULT_GARMENT_METRICS, headRx: 0.20, headRz: 0.20, headHeight: 0.30 }
  );
  const wearHeadCrown = crownAssembly.pieces[0]?.group ?? crownAssembly.root;
  wearHeadCrown.name = 'HeroLegacy_Crown';
  wearHeadCrown.position.set(0, 0.13, 0);
  const crownTintMeshes: THREE.Mesh[] = [];
  wearHeadCrown.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) crownTintMeshes.push(m);
  });
  wearHeadCrown.userData.tintMeshes = crownTintMeshes;
  wearHeadCrown.visible = false;
  head.add(wearHeadCrown);

  return {
    handGripL,
    handGripR,
    sword,
    axe,
    bow,
    shovel,
    rake,
    hoe,
    broom,
    wateringCan,
    fishingPole,
    fishingRodTip,
    torch,
    grapplingHook,
    heldGeneric,
    shield,
    wearHeadHat,
    wearHeadCrown,
    wearBodyCloak,
    wearAccessoryAmulet,
  };
}

export function buildCreatureMesh(
  creature: CreatureBodyId,
  paletteOverride?: Partial<{ tunic: string; cloak: string; hair: string; skin: string }>
): THREE.Group {
  const base = defaultPaletteForCreature(creature);
  const rig = buildHeroModel(creature, {
    tunic: paletteOverride?.tunic ?? base.tunic,
    cloak: paletteOverride?.cloak ?? base.cloak,
    hair: paletteOverride?.hair ?? base.hair,
    skin: paletteOverride?.skin ?? base.skin,
  });
  if (rig.sword) rig.sword.visible = false;
  if (rig.shield) rig.shield.visible = false;
  if (rig.axe) rig.axe.visible = false;
  if (rig.fishingPole) rig.fishingPole.visible = false;
  if (rig.torch) rig.torch.visible = false;
  if (rig.heldGeneric) rig.heldGeneric.visible = false;
  rig.group.userData.heroRig = rig;
  return rig.group;
}

export function buildDucklingCompanionMesh(): THREE.Group {
  const mesh = buildCreatureMesh('Duckling');
  mesh.scale.setScalar(0.58);
  return mesh;
}

export function buildHeroModel(
  heroBody: string,
  colors: { tunic: string; cloak: string; hair: string; skin: string }
): HeroRig {
  const creatureType = resolveCreatureType(heroBody);
  const doc = creatureType
    ? buildSdfCreatureDoc(creatureType, colors)
    : buildSdfHeroDoc(heroBody, colors);
  const built = buildCharacterRigAndMesh(doc, 36, false);

  const group = new THREE.Group();
  group.name = creatureType ? `SdfCreature_${creatureType}` : `SdfHero_${heroBody}`;

  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.42, 20),
    new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.28, depthWrite: false })
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.02;
  group.add(shadowDisc);

  // Wrap built.root inside bodyPivot (at y=0.85) with inverse -0.85 offset so PlayModeView
  // ground-bounce / swim leaning moves & pivots the whole character cleanly without squashing Hips!
  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'BodyPivot';
  bodyPivot.position.set(0, 0.85, 0);
  const bodyRoot = new THREE.Group();
  bodyRoot.position.set(0, -0.85, 0);
  bodyRoot.add(built.root);
  bodyPivot.add(bodyRoot);
  group.add(bodyPivot);

  const bones = built.bonesByName;
  const hipsBone = bones.Hips ?? bodyRoot;
  const spinePivot = (bones.Spine ?? hipsBone) as unknown as THREE.Group;
  const chestBone = bones.Chest ?? spinePivot;
  const head = (bones.Head ?? chestBone) as unknown as THREE.Group;
  const armL = (bones.LeftUpperArm ?? chestBone) as unknown as THREE.Group;
  const armR = (bones.RightUpperArm ?? chestBone) as unknown as THREE.Group;
  const forearmL = (bones.LeftLowerArm ?? armL) as unknown as THREE.Group;
  const forearmR = (bones.RightLowerArm ?? armR) as unknown as THREE.Group;
  const handLBone = bones.LeftHand ?? forearmL;
  const handRBone = bones.RightHand ?? forearmR;
  const legL = (bones.LeftUpperLeg ?? hipsBone) as unknown as THREE.Group;
  const legR = (bones.RightUpperLeg ?? hipsBone) as unknown as THREE.Group;

  if (creatureType) {
    const tailBone = (bones.Tail_01 ?? hipsBone) as unknown as THREE.Group;
    const isWinged = creatureType === 'Duckling' || creatureType === 'Owl' || creatureType === 'Vulture';
    group.userData.creatureAnim = {
      creatureType,
      tail: tailBone,
      wingL: isWinged ? armL : undefined,
      wingR: isWinged ? armR : undefined,
      head,
    } satisfies CreatureAnimRefs;
  }

  const equip = attachHeroEquipmentAndWearables(
    heroBody,
    head,
    hipsBone,
    chestBone,
    handLBone,
    handRBone,
    colors
  );

  const heroRigOut: HeroRig = {
    group,
    bodyPivot,
    spinePivot,
    shadowDisc,
    head,
    torso: built.skinnedMesh,
    armL,
    armR,
    forearmL,
    forearmR,
    handGripL: equip.handGripL,
    handGripR: equip.handGripR,
    legL,
    legR,
    sword: equip.sword,
    axe: equip.axe,
    bow: equip.bow,
    shovel: equip.shovel,
    rake: equip.rake,
    hoe: equip.hoe,
    broom: equip.broom,
    wateringCan: equip.wateringCan,
    fishingPole: equip.fishingPole,
    fishingRodTip: equip.fishingRodTip,
    torch: equip.torch,
    grapplingHook: equip.grapplingHook,
    heldGeneric: equip.heldGeneric,
    shield: equip.shield,
    wearHeadHat: equip.wearHeadHat,
    wearHeadCrown: equip.wearHeadCrown,
    wearBodyCloak: equip.wearBodyCloak,
    wearAccessoryAmulet: equip.wearAccessoryAmulet,
  };
  group.userData.heroRig = heroRigOut;
  return heroRigOut;
}

/**
 * Builds an articulated Townsperson NPC rig directly from the user's saved Standard Humanoid
 * template with natural human hair, varied heights/builds, women & men, hats, beards,
 * and zero eyewear except explicitly for elder men.
 */
export function buildProceduralNpcRig(styleTint?: string, entityName?: string): HeroRig {
  const safeName = entityName?.trim() || `Villager_${styleTint || 'default'}`;
  const { doc: baseDoc } = resolveSavedStandardHumanoidDoc();
  const profile = resolveCastProfileForEntity({
    id: safeName,
    name: safeName,
    kind: 'npc',
    styleTint,
  });
  const adaptedDoc = adaptHumanoidDocForProfile(baseDoc, profile);
  const built = buildCharacterRigAndMesh(adaptedDoc, 38, false);
  const group = new THREE.Group();
  group.name = 'HumanoidNpcRoot';
  if (profile.heightScale && Math.abs(profile.heightScale - 1) > 0.005) {
    built.root.scale.setScalar(profile.heightScale);
  }

  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'BodyPivot';
  bodyPivot.position.set(0, 0.85, 0);
  const bodyRoot = new THREE.Group();
  bodyRoot.position.set(0, -0.85, 0);
  bodyRoot.add(built.root);
  bodyPivot.add(bodyRoot);
  group.add(bodyPivot);

  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.45, 20),
    new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.25, depthWrite: false })
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.02;
  group.add(shadowDisc);

  const bones = built.bonesByName;
  const rightHandBone = bones.RightHand ?? bones.RightLowerArm ?? bones.RightUpperArm;
  if (rightHandBone && profile.heldProp) {
    rightHandBone.add(buildHumanoidHeldPropMesh(profile.heldProp));
  }

  const hipsBone = bones.Hips ?? bodyRoot;
  const spinePivot = (bones.Spine ?? hipsBone) as unknown as THREE.Group;
  const head = (bones.Head ?? spinePivot) as unknown as THREE.Group;
  const torso = built.skinnedMesh;
  const armL = (bones.LeftUpperArm ?? bones.Chest ?? spinePivot) as unknown as THREE.Group;
  const armR = (bones.RightUpperArm ?? bones.Chest ?? spinePivot) as unknown as THREE.Group;
  const forearmL = (bones.LeftLowerArm ?? armL) as unknown as THREE.Group;
  const forearmR = (bones.RightLowerArm ?? armR) as unknown as THREE.Group;
  const legL = (bones.LeftUpperLeg ?? hipsBone) as unknown as THREE.Group;
  const legR = (bones.RightUpperLeg ?? hipsBone) as unknown as THREE.Group;

  const npcRig: HeroRig = {
    group,
    bodyPivot,
    spinePivot,
    shadowDisc,
    head,
    torso,
    armL,
    armR,
    forearmL,
    forearmR,
    legL,
    legR,
  };
  group.userData.heroRig = npcRig;
  group.userData.npcRig = npcRig;
  return npcRig;
}

interface FlyerSdfGeos {
  body: THREE.BufferGeometry;
  wingL: THREE.BufferGeometry;
  wingR: THREE.BufferGeometry;
}

function getOrBuildFlyerSdfGeos(): FlyerSdfGeos {
  return getOrBuildOrganicFlyerBatGeos();
}

/**
 * Builds an articulated procedural SDF Baddie model (Ground Fighter, Winged Flyer, or Boss Warlord)
 * with canonical bone/pivot names so it can be posed & keyframe-animated in Motion Studio and Play Mode.
 */
export function buildProceduralBaddieModel(
  variant: 'ground' | 'flyer' | 'boss' = 'ground',
  styleTint?: string
): { group: THREE.Group; rig: BaddieRig } {
  const group = new THREE.Group();
  group.name = `ProceduralBaddie_${variant}`;
  const isBoss = variant === 'boss';
  const isFlyer = variant === 'flyer';

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(isBoss ? 0.9 : 0.55, 18),
    new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.25, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  group.add(shadow);

  const bodyColor = styleTint || (isBoss ? '#9B2242' : isFlyer ? '#524175' : '#D9434E');
  const armorColor = isBoss ? '#F2C230' : '#32323D';
  const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.52 });
  const darkMat = new THREE.MeshStandardMaterial({ color: armorColor, roughness: 0.4, metalness: 0.42 });
  const bladeMat = new THREE.MeshStandardMaterial({ color: '#D6DEE8', roughness: 0.25, metalness: 0.85, flatShading: true });

  const slashGeo = new THREE.RingGeometry(0.55, 1.32, 16, 1, -0.95, 1.9);
  slashGeo.rotateX(-Math.PI / 2);
  const slashMat = new THREE.MeshBasicMaterial({
    color: '#FF5E3A',
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const slashArc = new THREE.Mesh(slashGeo, slashMat);
  slashArc.visible = false;

  if (isFlyer) {
    const flyerGeos = getOrBuildFlyerSdfGeos();
    const wingMat = new THREE.MeshStandardMaterial({
      color: armorColor,
      roughness: 0.62,
      metalness: 0.08,
      side: THREE.DoubleSide,
    });
    const bodyPivot = new THREE.Group();
    bodyPivot.name = 'Hips';
    bodyPivot.position.y = 0.45;

    const core = new THREE.Mesh(flyerGeos.body, bodyMat);
    core.castShadow = true;

    const wingL = new THREE.Group();
    wingL.name = 'LeftWing';
    wingL.position.set(-0.2, 0.46, 0.02);
    const wingLMesh = new THREE.Mesh(flyerGeos.wingL, wingMat);
    wingLMesh.castShadow = true;
    wingL.add(wingLMesh);

    const wingR = new THREE.Group();
    wingR.name = 'RightWing';
    wingR.position.set(0.2, 0.46, 0.02);
    const wingRMesh = new THREE.Mesh(flyerGeos.wingR, wingMat);
    wingRMesh.castShadow = true;
    wingR.add(wingRMesh);

    const eyeMat = new THREE.MeshStandardMaterial({ color: '#FFE066', emissive: '#FF9F1C', emissiveIntensity: 0.9 });
    const eyeGeo = getOrBuildSdfCreatureDetailGeo(
      'flyer_baddie_eye',
      [
        {
          kind: 'ellipsoid',
          a: [0, 0, 0],
          b: [0.044, 0.044, 0.044],
          startRadius: 0.044,
          midRadius: 0.044,
          endRadius: 0.044,
          curvature: 0,
          blendScale: 1,
          color: [1, 1, 1],
          boneA: 0,
        },
      ],
      [0.07, 0.07, 0.07],
      10
    );
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(-0.085, 0.58, 0.34);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.085;

    slashArc.position.set(0, 0.34, 0.45);
    bodyPivot.add(core, wingL, wingR, eyeL, eyeR, slashArc);
    group.add(bodyPivot);

    const rig: BaddieRig = {
      isFlyer: true,
      bodyPivot,
      wingL,
      wingR,
      slashArc,
      slashMat,
      flashMaterials: [bodyMat, wingMat],
    };
    darkMat.dispose();
    group.userData.baddieRig = rig;
    return { group, rig };
  }

  // Ground Fighter & Boss Warlord: SDF Horned Monster rig with custom spear & boss crown
  const monsterBase = createCharacterPresetDoc('hornedMonster');
  const baddieDoc: CharacterMakerDoc = {
    ...monsterBase,
    head: { ...monsterBase.head, color: bodyColor },
    neck: { ...monsterBase.neck, color: bodyColor },
    torso: { ...monsterBase.torso, color: bodyColor },
    belly: { ...monsterBase.belly, color: armorColor },
    hips: { ...monsterBase.hips, color: armorColor },
    upperArm: { ...monsterBase.upperArm, color: bodyColor },
    lowerArm: { ...monsterBase.lowerArm, color: armorColor },
    upperLeg: { ...monsterBase.upperLeg, color: armorColor },
    lowerLeg: { ...monsterBase.lowerLeg, color: armorColor },
    hornColor: armorColor,
    irisColor: '#FF4D4D',
    scleraColor: '#FFF7ED',
    browRidgeEnabled: true,
    eyebrowExpression: 'determined',
    eyebrowTiltDeg: -26,
    wingStyle: 'none',
    spikes: {
      ...createDefaultSpikesConfig(),
      enabled: true,
      style: 'boneSpikes',
      zone: 'shouldersAndBack',
      density: isBoss ? 1.15 : 0.85,
      length: isBoss ? 0.16 : 0.11,
      thickness: 1.0,
      sweepDeg: 35,
      color: armorColor,
      tipColor: '#FDE68A',
    },
    addons: {
      ...createDefaultAddonConfig(),
      headGear: isBoss ? 'crown' : 'none',
      headGearColor: '#F2C230',
      headGearAccentColor: '#EF4444',
    },
  };

  const built = buildCharacterRigAndMesh(baddieDoc, 34, false);
  const scale = isBoss ? 1.45 : 1.0;
  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'Hips';
  bodyPivot.scale.setScalar(scale);
  bodyPivot.add(built.root);
  group.add(bodyPivot);

  const bones = built.bonesByName;
  const spine = (bones.Spine ?? bones.Hips ?? bodyPivot) as THREE.Object3D;
  const head = (bones.Head ?? spine) as unknown as THREE.Group;
  const armL = (bones.LeftUpperArm ?? bones.Chest ?? spine) as unknown as THREE.Group;
  const armR = (bones.RightUpperArm ?? bones.Chest ?? spine) as unknown as THREE.Group;
  const rightHand = bones.RightHand ?? bones.RightLowerArm ?? armR;

  const weapon = new THREE.Group();
  weapon.position.set(0, -0.02, 0.06);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 1.38, 6), darkMat);
  shaft.position.set(0, 0.26, 0.12);
  shaft.rotation.x = 0.32;
  shaft.castShadow = true;
  const spearTip = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.36, 5), bladeMat);
  spearTip.position.set(0, 0.96, 0.35);
  spearTip.rotation.x = 0.32;
  spearTip.castShadow = true;
  weapon.add(shaft, spearTip);
  rightHand.add(weapon);

  slashArc.position.set(0, 0.88, 0.32);
  bodyPivot.add(slashArc);

  const meshMats = Array.isArray(built.skinnedMesh.material)
    ? built.skinnedMesh.material
    : [built.skinnedMesh.material];
  const flashMaterials: THREE.MeshStandardMaterial[] = [
    ...meshMats.filter((m): m is THREE.MeshStandardMaterial => m instanceof THREE.MeshStandardMaterial),
    darkMat,
  ];

  const rig: BaddieRig = {
    isFlyer: false,
    bodyPivot,
    torso: spine,
    armR,
    armL,
    head,
    slashArc,
    slashMat,
    flashMaterials,
  };
  group.userData.baddieRig = rig;
  return { group, rig };
}

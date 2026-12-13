import type { MonsterBlueprint } from '../types/maker';
import { createDefaultMonsterBlueprint, resolveMonsterBlueprint } from '../three/quadrupedMonsterBuilder';
import { createDefaultCreatureSpecial } from '../three/quadruped/creatureSpecialVfx';

export type CreatureRideLocomotionStyle =
  | 'pace'
  | 'spider'
  | 'lowHover'
  | 'bound'
  | 'lumber'
  | 'trot';

export interface CreatureRacerStats {
  speed: number;     // 40..100
  accel: number;     // 40..100
  handling: number;  // 40..100
  boost: number;     // 40..100
}

export interface CreatureRacerCard {
  id: string;
  name: string;
  title: string;
  elementBadge: string;
  cardGradient: string;
  accentHex: string;
  locomotionStyle: CreatureRideLocomotionStyle;
  locomotionLabel: string;
  locomotionEmoji: string;
  traitTitle: string;
  traitBlurb: string;
  specialName: string;
  stats: CreatureRacerStats;
  blueprint: MonsterBlueprint;
  isCustom?: boolean;
}

function makeStarterCamel(): MonsterBlueprint {
  const base = resolveMonsterBlueprint(createDefaultMonsterBlueprint('forest_stag'));
  base.id = 'racer_barnaby_camel';
  base.name = 'Barnaby the Turbo Camel';
  base.hornStyle = 'none';
  base.wingStyle = 'none';
  base.canFly = false;
  base.spineSpikes = false;
  base.scale = 1.18;
  base.bodyLength = 1.2;
  base.bodyWidth = 1.24;
  base.legHeight = 1.1;
  base.bodyColor = '#D4A36A';
  base.bellyColor = '#F3DFC1';
  base.accentColor = '#8C5B2E';
  base.eyeColor = '#3B2314';
  base.neck.length = 0.72;
  base.neck.segments = 3;
  base.neck.pitchDeg = 46;
  base.neck.curvature = -0.26;
  base.muzzle.enabled = true;
  base.muzzle.length = 0.25;
  base.muzzle.splitCleft = 0.3;
  base.ears.style = 'bearRound';
  base.ears.size = 0.68;
  base.frontLegs.pawStyle = 'paw';
  base.rearLegs.pawStyle = 'paw';
  base.frontLegs.pawScale = 1.48;
  base.rearLegs.pawScale = 1.48;
  base.surfaceCoat.mode = 'furThickBear';
  base.surfaceCoat.intensity = 0.85;
  base.surfaceCoat.density = 1.4;
  base.surfaceCoat.scaleSize = 1.3;
  base.customAnatomicalLobes = [
    {
      id: 'camel_hump_front',
      label: 'Front Hump',
      anchor: 'torso',
      shape: 'capsule',
      offset: [0, 0.14, 0.25],
      endOffset: [0, 0.32, 0.02],
      radii: [0.26, 0.23, 0.14],
      blendScale: 0.6,
      color: '#D4A36A',
    },
    {
      id: 'camel_hump_rear',
      label: 'Rear Hump',
      anchor: 'torso',
      shape: 'capsule',
      offset: [0, 0.14, -0.27],
      endOffset: [0, 0.31, -0.03],
      radii: [0.26, 0.23, 0.14],
      blendScale: 0.6,
      color: '#D4A36A',
    },
  ];
  base.gaitProfile = {
    pattern: 'pace',
    strideLength: 1.18,
    bodySwayRoll: 1.45,
    hipBounce: 0.9,
    neckBob: 1.35,
    kneeLift: 1.05,
    tailWag: 1.1,
    speedScale: 1.05,
  };
  base.creatureSpecials = [createDefaultCreatureSpecial('stinkFartCloud', 'Turbo Toot Boost')];
  return base;
}

function makeStarterSpider(): MonsterBlueprint {
  const base = resolveMonsterBlueprint(createDefaultMonsterBlueprint('eight_leg_weaver'));
  base.id = 'racer_skitter_spider';
  base.name = 'Skitter-Zip';
  base.scale = 1.08;
  base.bodyColor = '#4C1D95';
  base.bellyColor = '#A78BFA';
  base.accentColor = '#22D3EE';
  base.eyeColor = '#FDE047';
  base.gaitProfile = {
    pattern: 'waveRipple',
    strideLength: 1.12,
    bodySwayRoll: 0.45,
    hipBounce: 0.55,
    neckBob: 0.7,
    kneeLift: 1.35,
    tailWag: 0.8,
    speedScale: 1.4,
  };
  base.creatureSpecials = [createDefaultCreatureSpecial('lightningArc', 'Static Zip')];
  return base;
}

function makeStarterHoverDragon(): MonsterBlueprint {
  const base = resolveMonsterBlueprint(createDefaultMonsterBlueprint('twin_dragon'));
  base.id = 'racer_puff_dragon';
  base.name = 'Puff the Hover Drake';
  base.headCount = 1;
  base.scale = 1.08;
  base.canFly = true;
  base.wingStyle = 'dragonBat';
  base.bodyColor = '#059669';
  base.bellyColor = '#FEF08A';
  base.accentColor = '#F97316';
  base.wingColor = '#10B981';
  base.eyeColor = '#FACC15';
  base.gaitProfile = {
    pattern: 'bound',
    strideLength: 1.2,
    bodySwayRoll: 0.8,
    hipBounce: 1.15,
    neckBob: 1.0,
    kneeLift: 1.0,
    tailWag: 1.3,
    speedScale: 1.15,
  };
  base.creatureSpecials = [createDefaultCreatureSpecial('fireBreath', 'Spark Sneeze Boost')];
  return base;
}

function makeStarterStag(): MonsterBlueprint {
  const base = resolveMonsterBlueprint(createDefaultMonsterBlueprint('forest_stag'));
  base.id = 'racer_bramble_stag';
  base.name = 'Bramble the Spring Stag';
  base.scale = 1.12;
  base.hornStyle = 'stagAntlers';
  base.bodyColor = '#8B5A2B';
  base.bellyColor = '#F5DEB3';
  base.accentColor = '#FBBF24';
  base.gaitProfile = {
    pattern: 'bound',
    strideLength: 1.32,
    bodySwayRoll: 0.6,
    hipBounce: 1.4,
    neckBob: 1.15,
    kneeLift: 1.28,
    tailWag: 1.2,
    speedScale: 1.18,
  };
  base.creatureSpecials = [createDefaultCreatureSpecial('happySparkles', 'Meadow Leap')];
  return base;
}

function makeStarterBear(): MonsterBlueprint {
  const base = resolveMonsterBlueprint(createDefaultMonsterBlueprint('grizzly_bear'));
  base.id = 'racer_boulders_bear';
  base.name = 'Boulders the Turbo Bear';
  base.scale = 1.18;
  base.bodyColor = '#6B4226';
  base.bellyColor = '#C49A6C';
  base.accentColor = '#F59E0B';
  base.gaitProfile = {
    pattern: 'lumber',
    strideLength: 0.96,
    bodySwayRoll: 1.55,
    hipBounce: 1.25,
    neckBob: 0.9,
    kneeLift: 0.9,
    tailWag: 1.0,
    speedScale: 0.95,
  };
  base.creatureSpecials = [createDefaultCreatureSpecial('shockwaveRing', 'Belly Rumble Boost')];
  return base;
}

export function getStarterCreatureRacers(): CreatureRacerCard[] {
  return [
    {
      id: 'starter_camel',
      name: 'Barnaby',
      title: 'Two-Hump Turbo Camel',
      elementBadge: 'DESERT',
      cardGradient: 'from-amber-400 via-orange-400 to-amber-600',
      accentHex: '#F59E0B',
      locomotionStyle: 'pace',
      locomotionLabel: 'Desert Pacer',
      locomotionEmoji: '🐪',
      traitTitle: 'Fast When Full',
      traitBlurb: 'Dramatic when hungry, unstoppable after a snack. Toots green clouds for turbo!',
      specialName: 'Turbo Toot Boost',
      stats: { speed: 84, accel: 80, handling: 78, boost: 95 },
      blueprint: makeStarterCamel(),
    },
    {
      id: 'starter_spider',
      name: 'Skitter-Zip',
      title: '8-Leg Neon Weaver',
      elementBadge: 'VOLT',
      cardGradient: 'from-violet-500 via-purple-600 to-cyan-500',
      accentHex: '#22D3EE',
      locomotionStyle: 'spider',
      locomotionLabel: '8-Leg Scuttler',
      locomotionEmoji: '🕷️',
      traitTitle: 'Cornering Demon',
      traitBlurb: 'Hugs hairpin turns on 8 zippy legs — refuses to get its fuzzy feet wet!',
      specialName: 'Static Zip',
      stats: { speed: 86, accel: 93, handling: 96, boost: 76 },
      blueprint: makeStarterSpider(),
    },
    {
      id: 'starter_dragon',
      name: 'Puff',
      title: 'Low-Hover Baby Drake',
      elementBadge: 'FLAME',
      cardGradient: 'from-emerald-400 via-teal-500 to-orange-500',
      accentHex: '#10B981',
      locomotionStyle: 'lowHover',
      locomotionLabel: 'Low-Ground Hover',
      locomotionEmoji: '🐉',
      traitTitle: 'Skims the Grass',
      traitBlurb: 'Hovers a foot off the dirt so rough grass barely slows it down!',
      specialName: 'Spark Sneeze Boost',
      stats: { speed: 90, accel: 82, handling: 85, boost: 90 },
      blueprint: makeStarterHoverDragon(),
    },
    {
      id: 'starter_stag',
      name: 'Bramble',
      title: 'Springy Forest Stag',
      elementBadge: 'MEADOW',
      cardGradient: 'from-lime-400 via-emerald-500 to-green-700',
      accentHex: '#84CC16',
      locomotionStyle: 'bound',
      locomotionLabel: 'Bouncy Bounder',
      locomotionEmoji: '🦌',
      traitTitle: 'Ramp Addict',
      traitBlurb: 'Gets extra hang-time off wooden stunt ramps and never touches the brakes.',
      specialName: 'Meadow Leap',
      stats: { speed: 88, accel: 86, handling: 84, boost: 83 },
      blueprint: makeStarterStag(),
    },
    {
      id: 'starter_bear',
      name: 'Boulders',
      title: 'Fluffy Heavy Grizzly',
      elementBadge: 'EARTH',
      cardGradient: 'from-amber-600 via-yellow-700 to-stone-700',
      accentHex: '#D97706',
      locomotionStyle: 'lumber',
      locomotionLabel: 'Heavy Roller',
      locomotionEmoji: '🐻',
      traitTitle: 'Downhill Tank',
      traitBlurb: 'Bumps rival racers out of the way and builds massive speed rolling downhill!',
      specialName: 'Belly Rumble Boost',
      stats: { speed: 82, accel: 70, handling: 74, boost: 96 },
      blueprint: makeStarterBear(),
    },
  ];
}

/**
 * Converts any user-created Creature Maker MonsterBlueprint into a playable
 * Pokémon-style Creature Racer Card!
 */
export function buildRacerCardFromCustomMonster(bp: MonsterBlueprint): CreatureRacerCard {
  const isHover = Boolean(bp.canFly && bp.wingStyle !== 'none');
  const isSpider = bp.legPairs >= 4;
  const gait = bp.gaitProfile?.pattern;
  const locoStyle: CreatureRideLocomotionStyle = isHover
    ? 'lowHover'
    : isSpider
      ? 'spider'
      : gait === 'pace'
        ? 'pace'
        : gait === 'lumber'
          ? 'lumber'
          : gait === 'bound'
            ? 'bound'
            : 'trot';

  const locoMeta: Record<CreatureRideLocomotionStyle, { label: string; emoji: string }> = {
    pace: { label: 'Desert Pacer', emoji: '🐪' },
    spider: { label: '8-Leg Scuttler', emoji: '🕷️' },
    lowHover: { label: 'Low-Ground Hover', emoji: '🐉' },
    bound: { label: 'Bouncy Bounder', emoji: '🦌' },
    lumber: { label: 'Heavy Roller', emoji: '🐻' },
    trot: { label: 'Nimble Trotter', emoji: '🐾' },
  };

  const spd = Math.round(74 + Math.min(22, (bp.speed ?? 4.5) * 3.2));
  const acc = Math.round(78 + (bp.scale < 1.1 ? 12 : 4));
  const hnd = Math.round(76 + (isSpider ? 16 : isHover ? 10 : 6));
  const bst = Math.round(80 + ((bp.creatureSpecials?.length ?? 0) > 0 ? 14 : 6));

  return {
    id: `custom_${bp.id}`,
    name: bp.name,
    title: 'Your Custom Creation',
    elementBadge: 'CUSTOM',
    cardGradient: 'from-fuchsia-500 via-pink-500 to-amber-400',
    accentHex: bp.accentColor || '#EC4899',
    locomotionStyle: locoStyle,
    locomotionLabel: locoMeta[locoStyle].label,
    locomotionEmoji: locoMeta[locoStyle].emoji,
    traitTitle: 'Hand-Crafted Ride',
    traitBlurb: 'Fresh from your Creature Maker — ready to tear up the Grand Meadow Circuit!',
    specialName: bp.creatureSpecials?.[0]?.name ?? 'Turbo Dash',
    stats: { speed: spd, accel: acc, handling: hnd, boost: bst },
    blueprint: resolveMonsterBlueprint(bp),
    isCustom: true,
  };
}

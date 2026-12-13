import * as THREE from 'three';
import type {
  CreatureSpecialAnchor,
  CreatureSpecialDef,
  CreatureSpecialSfxId,
  CreatureSpecialVfxId,
  MonsterGaitPattern,
  MonsterGaitProfile,
} from '../../types/maker';
import type { QuadrupedMonsterRig } from './types';

export type CreatureVfxCategory = 'streams' | 'clouds' | 'auras' | 'trails';

export interface CreatureVfxPresetMeta {
  id: CreatureSpecialVfxId;
  label: string;
  category: CreatureVfxCategory;
  emoji: string;
  description: string;
  defaultColor: string;
  defaultSecondary: string;
  defaultAnchor: CreatureSpecialAnchor;
  defaultSfx: CreatureSpecialSfxId;
  defaultScale: number;
  defaultSpread: number;
  isContinuousAura?: boolean;
}

export const CREATURE_VFX_CATALOG: CreatureVfxPresetMeta[] = [
  // Streams & Jets
  {
    id: 'fireBreath',
    label: 'Fire Breath',
    category: 'streams',
    emoji: '🔥',
    description: 'Roaring cone of flames & glowing embers',
    defaultColor: '#FF5A1F',
    defaultSecondary: '#FDE047',
    defaultAnchor: 'mouth',
    defaultSfx: 'fireWhoosh',
    defaultScale: 1.0,
    defaultSpread: 0.9,
  },
  {
    id: 'iceFrost',
    label: 'Ice Frost Jet',
    category: 'streams',
    emoji: '❄️',
    description: 'Swirling blizzard stream of frost shards',
    defaultColor: '#38BDF8',
    defaultSecondary: '#E0F2FE',
    defaultAnchor: 'mouth',
    defaultSfx: 'fireWhoosh',
    defaultScale: 1.0,
    defaultSpread: 0.95,
  },
  {
    id: 'waterSpout',
    label: 'Water Spout',
    category: 'streams',
    emoji: '💦',
    description: 'High-pressure arcing splash jet of water',
    defaultColor: '#0EA5E9',
    defaultSecondary: '#BAE6FD',
    defaultAnchor: 'mouth',
    defaultSfx: 'waterSplash',
    defaultScale: 1.0,
    defaultSpread: 0.7,
  },
  {
    id: 'poisonSpray',
    label: 'Poison / Slime Spray',
    category: 'streams',
    emoji: '🧪',
    description: 'Bubbling toxic green mist & acid droplets',
    defaultColor: '#4ADE80',
    defaultSecondary: '#A3E635',
    defaultAnchor: 'mouth',
    defaultSfx: 'bubbles',
    defaultScale: 1.0,
    defaultSpread: 1.0,
  },
  {
    id: 'lightningArc',
    label: 'Lightning Bolt',
    category: 'streams',
    emoji: '⚡',
    description: 'Crackling electric arcs & spark bursts',
    defaultColor: '#FACC15',
    defaultSecondary: '#60A5FA',
    defaultAnchor: 'head',
    defaultSfx: 'zap',
    defaultScale: 1.0,
    defaultSpread: 0.75,
  },
  {
    id: 'sonicRings',
    label: 'Sonic Roar Rings',
    category: 'streams',
    emoji: '📣',
    description: 'Expanding concentric soundwave rings',
    defaultColor: '#C084FC',
    defaultSecondary: '#F5D0FE',
    defaultAnchor: 'mouth',
    defaultSfx: 'roar',
    defaultScale: 1.05,
    defaultSpread: 1.0,
  },
  {
    id: 'bubbleStream',
    label: 'Bubble Stream',
    category: 'streams',
    emoji: '🫧',
    description: 'Playful floating iridescent soap bubbles',
    defaultColor: '#7DD3FC',
    defaultSecondary: '#F0ABFC',
    defaultAnchor: 'mouth',
    defaultSfx: 'bubbles',
    defaultScale: 0.95,
    defaultSpread: 1.15,
  },

  // Clouds & Bursts
  {
    id: 'stinkFartCloud',
    label: 'Green Stink / Toot Cloud',
    category: 'clouds',
    emoji: '💨',
    description: 'Billowing cartoon green stink puffs & fumes',
    defaultColor: '#65A30D',
    defaultSecondary: '#BEF264',
    defaultAnchor: 'rear',
    defaultSfx: 'tootPoot',
    defaultScale: 1.15,
    defaultSpread: 1.25,
  },
  {
    id: 'dustPuff',
    label: 'Dust Kick / Dirt Puff',
    category: 'clouds',
    emoji: '🏜️',
    description: 'Sandy dust burst for stomps, hoof scrapes & shakes',
    defaultColor: '#D6B28D',
    defaultSecondary: '#F5E6D3',
    defaultAnchor: 'allPaws',
    defaultSfx: 'stompThud',
    defaultScale: 1.0,
    defaultSpread: 1.2,
  },
  {
    id: 'smokePlume',
    label: 'Smoke Plume',
    category: 'clouds',
    emoji: '🌫️',
    description: 'Rising dark soot or steam clouds',
    defaultColor: '#64748B',
    defaultSecondary: '#CBD5E1',
    defaultAnchor: 'mouth',
    defaultSfx: 'fireWhoosh',
    defaultScale: 1.0,
    defaultSpread: 1.05,
  },
  {
    id: 'sporePoof',
    label: 'Pollen / Spore Poof',
    category: 'clouds',
    emoji: '🍄',
    description: 'Floating glowing forest spores & fairy pollen',
    defaultColor: '#A78BFA',
    defaultSecondary: '#FDE047',
    defaultAnchor: 'torso',
    defaultSfx: 'chime',
    defaultScale: 1.1,
    defaultSpread: 1.3,
  },
  {
    id: 'happySparkles',
    label: 'Happy Sparkles & Hearts',
    category: 'clouds',
    emoji: '✨',
    description: 'Joyful rising golden stars & warm sparkles',
    defaultColor: '#F472B6',
    defaultSecondary: '#FDE047',
    defaultAnchor: 'head',
    defaultSfx: 'chime',
    defaultScale: 1.0,
    defaultSpread: 1.2,
  },
  {
    id: 'shockwaveRing',
    label: 'Ground Shockwave',
    category: 'clouds',
    emoji: '💥',
    description: 'Expanding radial slam ring around feet',
    defaultColor: '#F59E0B',
    defaultSecondary: '#FEF08A',
    defaultAnchor: 'frontPaws',
    defaultSfx: 'stompThud',
    defaultScale: 1.25,
    defaultSpread: 1.35,
  },

  // Body Auras & Glows
  {
    id: 'radioactiveGlow',
    label: 'Radioactive Green Glow',
    category: 'auras',
    emoji: '☢️',
    description: 'Pulsing neon-green radiation aura & rising motes',
    defaultColor: '#22C55E',
    defaultSecondary: '#BEF264',
    defaultAnchor: 'wholeBody',
    defaultSfx: 'zap',
    defaultScale: 1.25,
    defaultSpread: 1.1,
    isContinuousAura: true,
  },
  {
    id: 'frostShimmer',
    label: 'Frost Aura Shimmer',
    category: 'auras',
    emoji: '🧊',
    description: 'Chilly crystalline ice mist wrapping the body',
    defaultColor: '#38BDF8',
    defaultSecondary: '#F0F9FF',
    defaultAnchor: 'wholeBody',
    defaultSfx: 'chime',
    defaultScale: 1.2,
    defaultSpread: 1.05,
    isContinuousAura: true,
  },
  {
    id: 'emberHaze',
    label: 'Ember / Flame Aura',
    category: 'auras',
    emoji: '🌋',
    description: 'Rising volcanic embers & warm flame shimmer',
    defaultColor: '#EA580C',
    defaultSecondary: '#FDE047',
    defaultAnchor: 'torso',
    defaultSfx: 'fireWhoosh',
    defaultScale: 1.2,
    defaultSpread: 1.1,
    isContinuousAura: true,
  },
  {
    id: 'shadowMist',
    label: 'Shadow / Void Mist',
    category: 'auras',
    emoji: '🌑',
    description: 'Swirling dark purple phantom smoke',
    defaultColor: '#7C3AED',
    defaultSecondary: '#1E1B4B',
    defaultAnchor: 'wholeBody',
    defaultSfx: 'roar',
    defaultScale: 1.2,
    defaultSpread: 1.1,
    isContinuousAura: true,
  },
  {
    id: 'goldenHalo',
    label: 'Golden Magic Halo',
    category: 'auras',
    emoji: '🌟',
    description: 'Radiant golden stardust aura for magical beasts',
    defaultColor: '#FBBF24',
    defaultSecondary: '#FEF9C3',
    defaultAnchor: 'head',
    defaultSfx: 'chime',
    defaultScale: 1.05,
    defaultSpread: 1.0,
    isContinuousAura: true,
  },
  {
    id: 'staticAura',
    label: 'Electric Static Field',
    category: 'auras',
    emoji: '🔋',
    description: 'Crackling cyan-gold static sparks across fur/scales',
    defaultColor: '#38BDF8',
    defaultSecondary: '#FACC15',
    defaultAnchor: 'wholeBody',
    defaultSfx: 'zap',
    defaultScale: 1.2,
    defaultSpread: 1.1,
    isContinuousAura: true,
  },

  // Trails
  {
    id: 'fireTrail',
    label: 'Blazing Trail',
    category: 'trails',
    emoji: '☄️',
    description: 'Glowing fiery sparks trailing behind tail or paws',
    defaultColor: '#F97316',
    defaultSecondary: '#FDE047',
    defaultAnchor: 'tailTip',
    defaultSfx: 'fireWhoosh',
    defaultScale: 0.95,
    defaultSpread: 0.85,
    isContinuousAura: true,
  },
  {
    id: 'slimeDrip',
    label: 'Slime / Drool Drip',
    category: 'trails',
    emoji: '🟢',
    description: 'Oozing glowing droplets falling from mouth or body',
    defaultColor: '#84CC16',
    defaultSecondary: '#D9F99D',
    defaultAnchor: 'mouth',
    defaultSfx: 'bubbles',
    defaultScale: 0.9,
    defaultSpread: 0.75,
    isContinuousAura: true,
  },
];

export const DEFAULT_MONSTER_GAIT_PROFILE: MonsterGaitProfile = {
  pattern: 'auto',
  strideLength: 1.0,
  bodySwayRoll: 1.0,
  hipBounce: 1.0,
  neckBob: 1.0,
  kneeLift: 1.0,
  tailWag: 1.0,
  speedScale: 1.0,
};

export const GAIT_PATTERN_PRESETS: Array<{
  pattern: MonsterGaitPattern;
  label: string;
  emoji: string;
  blurb: string;
  defaults: Partial<MonsterGaitProfile>;
}> = [
  {
    pattern: 'auto',
    label: 'Auto Species',
    emoji: '✨',
    blurb: 'Automatically picks the best gait for this creature',
    defaults: {},
  },
  {
    pattern: 'pace',
    label: 'Camel Pace',
    emoji: '🐪',
    blurb: 'Left legs swing together, then right — classic rolling desert sway',
    defaults: { strideLength: 1.15, bodySwayRoll: 1.45, hipBounce: 0.85, neckBob: 1.35, kneeLift: 1.05 },
  },
  {
    pattern: 'trot',
    label: 'Brisk Trot',
    emoji: '🐺',
    blurb: 'Diagonal leg pairs move together — nimble wolf/horse trot',
    defaults: { strideLength: 1.05, bodySwayRoll: 0.75, hipBounce: 1.0, neckBob: 0.9, kneeLift: 1.1 },
  },
  {
    pattern: 'lumber',
    label: 'Heavy Lumber',
    emoji: '🐻',
    blurb: 'Weighty shoulder-rolling stomp for bears, mammoths & rhinos',
    defaults: { strideLength: 0.92, bodySwayRoll: 1.55, hipBounce: 1.25, neckBob: 0.85, kneeLift: 0.85, speedScale: 0.82 },
  },
  {
    pattern: 'bound',
    label: 'Gallop / Bound',
    emoji: '🦌',
    blurb: 'Front pair reaches together while rear pushes off with spine flex',
    defaults: { strideLength: 1.3, bodySwayRoll: 0.55, hipBounce: 1.45, neckBob: 1.2, kneeLift: 1.25 },
  },
  {
    pattern: 'tripodScuttle',
    label: '6-Leg Tripod',
    emoji: '🪲',
    blurb: 'Crisp alternating tripod insect scuttle',
    defaults: { strideLength: 1.0, bodySwayRoll: 0.6, hipBounce: 0.65, kneeLift: 1.2, speedScale: 1.3 },
  },
  {
    pattern: 'waveRipple',
    label: '8-Leg Ripple',
    emoji: '🕷️',
    blurb: 'Hypnotic travelling wave down all 8 spider/arachnid legs',
    defaults: { strideLength: 1.05, bodySwayRoll: 0.45, hipBounce: 0.5, kneeLift: 1.35, speedScale: 1.35 },
  },
];

export function createDefaultCreatureSpecial(
  vfxId: CreatureSpecialVfxId = 'fireBreath',
  name?: string
): CreatureSpecialDef {
  const meta = CREATURE_VFX_CATALOG.find((m) => m.id === vfxId) ?? CREATURE_VFX_CATALOG[0];
  return {
    id: `spec_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: name || meta.label,
    vfxId: meta.id,
    anchor: meta.defaultAnchor,
    offset:
      meta.defaultAnchor === 'rear'
        ? [0, 0.06, -0.35]
        : meta.defaultAnchor === 'mouth'
          ? [0, 0, 0.08]
          : [0, 0.08, 0],
    rotationDeg: meta.defaultAnchor === 'rear' ? [0, 180, 0] : [0, 0, 0],
    scale: meta.defaultScale,
    color: meta.defaultColor,
    secondaryColor: meta.defaultSecondary,
    intensity: 1.0,
    spread: meta.defaultSpread,
    vfxStartFrac: meta.isContinuousAura ? 0.0 : 0.25,
    vfxEndFrac: meta.isContinuousAura ? 1.0 : 0.85,
    trigger: meta.isContinuousAura ? 'alwaysOnAura' : 'ambientIdle',
    triggerRadius: 5.5,
    cooldownSec: meta.isContinuousAura ? 0 : 7,
    impact:
      meta.id === 'stinkFartCloud'
        ? 'stinkSlow'
        : meta.id === 'happySparkles' || meta.id === 'goldenHalo'
          ? 'healBuff'
          : meta.category === 'streams' && meta.id !== 'bubbleStream'
            ? 'damage'
            : 'cosmetic',
    sfx: meta.defaultSfx,
    enabled: true,
  };
}

/**
 * Resolves a semantic CreatureSpecialAnchor onto the exact Three.js bone/object
 * inside a built QuadrupedMonsterRig so VFX moves naturally with the creature.
 */
export function resolveCreatureSpecialAnchorObject(
  rig: QuadrupedMonsterRig,
  anchor: CreatureSpecialAnchor
): THREE.Object3D {
  switch (anchor) {
    case 'mouth':
      return rig.heads[0]?.mouthAnchor ?? rig.heads[0]?.headPivot ?? rig.bodyPivot;
    case 'head':
      return rig.heads[0]?.headPivot ?? rig.bodyPivot;
    case 'chest':
      return rig.chestBone;
    case 'torso':
    case 'wholeBody':
      return rig.torsoBone;
    case 'hips':
    case 'rear':
      return rig.root.getObjectByName('MonsterHips') ?? rig.torsoBone;
    case 'tailTip':
      return rig.tailSegments[rig.tailSegments.length - 1] ?? rig.root.getObjectByName('MonsterHips') ?? rig.torsoBone;
    case 'frontPaws':
      return rig.legs[0]?.pawGroup ?? rig.chestBone;
    case 'allPaws':
      return rig.bodyPivot;
    default:
      return rig.torsoBone;
  }
}

interface ParticleState {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  life: number;
  baseScale: number;
  seed: number;
}

type VfxSpriteKind = 'flame' | 'cloud' | 'sparkle' | 'bubble' | 'droplet';
const cachedSpriteTextures = new Map<VfxSpriteKind, THREE.CanvasTexture>();

function getPainterlyVfxTexture(kind: VfxSpriteKind): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const hit = cachedSpriteTextures.get(kind);
  if (hit) return hit;

  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const cx = size * 0.5;
  const cy = size * 0.5;

  if (kind === 'flame') {
    // Multi-lobe painterly flickering flame tongue with white-hot core & feathery wispy edges
    const grad = ctx.createRadialGradient(cx, cy * 1.08, 4, cx, cy * 0.92, size * 0.48);
    grad.addColorStop(0.0, 'rgba(255,255,255,1.0)');
    grad.addColorStop(0.28, 'rgba(255,245,200,0.92)');
    grad.addColorStop(0.58, 'rgba(255,190,120,0.52)');
    grad.addColorStop(0.84, 'rgba(255,120,60,0.16)');
    grad.addColorStop(1.0, 'rgba(0,0,0,0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(cx, size * 0.06);
    ctx.bezierCurveTo(size * 0.88, size * 0.34, size * 0.86, size * 0.88, cx, size * 0.96);
    ctx.bezierCurveTo(size * 0.14, size * 0.88, size * 0.12, size * 0.34, cx, size * 0.06);
    ctx.fill();
  } else if (kind === 'cloud') {
    // Soft multi-lobe volumetric cartoon puff cloud (for stink, smoke, dust, frost mist)
    const lobes = [
      [0.5, 0.52, 0.34],
      [0.34, 0.56, 0.25],
      [0.66, 0.56, 0.25],
      [0.42, 0.38, 0.24],
      [0.58, 0.4, 0.22],
    ];
    for (const [lx, ly, lr] of lobes) {
      const g = ctx.createRadialGradient(
        lx * size,
        ly * size,
        2,
        lx * size,
        ly * size,
        lr * size
      );
      g.addColorStop(0, 'rgba(255,255,255,0.82)');
      g.addColorStop(0.55, 'rgba(255,255,255,0.38)');
      g.addColorStop(1, 'rgba(255,255,255,0.0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(lx * size, ly * size, lr * size, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'sparkle') {
    // Crisp 4-point glowing star flare with soft radial halo
    const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, size * 0.46);
    g.addColorStop(0, 'rgba(255,255,255,1.0)');
    g.addColorStop(0.25, 'rgba(255,255,255,0.68)');
    g.addColorStop(0.6, 'rgba(255,255,255,0.16)');
    g.addColorStop(1, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);

    ctx.fillStyle = 'rgba(255,255,255,0.98)';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const ang = (i * Math.PI) / 4;
      const r = i % 2 === 0 ? size * 0.47 : size * 0.08;
      const x = cx + Math.cos(ang) * r;
      const y = cy + Math.sin(ang) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
  } else if (kind === 'bubble') {
    // Translucent iridescent soap bubble with glossy specular highlight
    const rim = ctx.createRadialGradient(cx, cy, size * 0.24, cx, cy, size * 0.47);
    rim.addColorStop(0, 'rgba(255,255,255,0.06)');
    rim.addColorStop(0.72, 'rgba(255,255,255,0.22)');
    rim.addColorStop(0.9, 'rgba(255,255,255,0.92)');
    rim.addColorStop(1, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = rim;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.47, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath();
    ctx.ellipse(size * 0.36, size * 0.33, size * 0.1, size * 0.055, -0.6, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // droplet: glossy water/slime teardrop splash
    const g = ctx.createRadialGradient(cx * 0.92, cy * 0.95, 2, cx, cy, size * 0.44);
    g.addColorStop(0, 'rgba(255,255,255,1.0)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.82)');
    g.addColorStop(0.8, 'rgba(255,255,255,0.28)');
    g.addColorStop(1, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(cx, size * 0.1);
    ctx.bezierCurveTo(size * 0.82, size * 0.42, size * 0.84, size * 0.86, cx, size * 0.92);
    ctx.bezierCurveTo(size * 0.16, size * 0.86, size * 0.18, size * 0.42, cx, size * 0.1);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedSpriteTextures.set(kind, tex);
  return tex;
}

function getStreamCoreTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0.0, 'rgba(255,255,255,0.0)');
  grad.addColorStop(0.15, 'rgba(255,255,255,0.92)');
  grad.addColorStop(0.65, 'rgba(255,255,255,0.52)');
  grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  // Flowing longitudinal streaks
  for (let i = 0; i < 14; i++) {
    const x = (i / 14) * size + (i % 2) * 3;
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fillRect(x, 8, 3.5, size - 16);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function buildIceShardGeometry(): THREE.BufferGeometry {
  // Elongated, sharp faceted crystalline ice dagger (NOT a sphere!)
  const geo = new THREE.OctahedronGeometry(0.12, 0);
  geo.scale(0.42, 0.42, 2.35);
  geo.computeVertexNormals();
  return geo;
}

function spriteKindForVfx(vfxId: CreatureSpecialVfxId): VfxSpriteKind {
  switch (vfxId) {
    case 'fireBreath':
    case 'emberHaze':
    case 'fireTrail':
      return 'flame';
    case 'bubbleStream':
      return 'bubble';
    case 'happySparkles':
    case 'goldenHalo':
    case 'sporePoof':
    case 'lightningArc':
    case 'staticAura':
    case 'radioactiveGlow':
      return 'sparkle';
    case 'waterSpout':
    case 'poisonSpray':
    case 'slimeDrip':
      return 'droplet';
    default:
      return 'cloud';
  }
}

/**
 * Spectacular Multi-Layer 3D VFX Emitter for Creature Specials (WebGL + WebGPU compatible).
 * Combines painterly camera-facing volumetric sprites (flames, clouds, bubbles, sparkles, droplets),
 * jagged 3D crystalline ice shards, crackling multi-segment lightning bolts, flowing stream cones,
 * expanding sonic/shockwave rings, and pulsing body aura halos.
 */
export class CreatureSpecialVfxInstance {
  public readonly group: THREE.Group;
  private readonly particles: ParticleState[] = [];
  private readonly count = 56;
  private readonly pointsGeo: THREE.BufferGeometry;
  private readonly pointsPos: Float32Array;
  private readonly pointsCol: Float32Array;
  private readonly pointsMat: THREE.PointsMaterial;
  private readonly pointsMesh: THREE.Points;

  // Secondary bespoke 3D layer: crystalline ice shards OR expanding rings
  private readonly accentMesh: THREE.InstancedMesh | null = null;
  private readonly accentMat: THREE.MeshStandardMaterial | THREE.MeshBasicMaterial | null = null;
  private readonly accentParticles: ParticleState[] = [];
  private readonly accentCount = 24;

  // Flowing inner core cone (Fire Breath / Water Spout / Poison Spray)
  private readonly streamCone: THREE.Mesh | null = null;
  private readonly streamConeMat: THREE.MeshBasicMaterial | null = null;
  private readonly streamTex: THREE.CanvasTexture | null = null;

  // Crackling multi-segment 3D Lightning Bolts (Lightning Bolt / Static Aura)
  private readonly bolts: Array<{ line: THREE.Line; posAttr: THREE.BufferAttribute }> = [];
  private readonly boltMat: THREE.LineBasicMaterial | null = null;
  private boltRefreshAccum = 0;

  // Pulsing volumetric aura halo rings (Radioactive Glow, Frost Shimmer, Golden Halo, etc.)
  private readonly auraRings: THREE.Mesh[] = [];
  private readonly auraMat: THREE.MeshBasicMaterial | null = null;

  private readonly dummy = new THREE.Object3D();
  private readonly tmpCol = new THREE.Color();
  private readonly colA = new THREE.Color();
  private readonly colB = new THREE.Color();
  private readonly hotWhite = new THREE.Color('#FFFBEB');
  private active = false;
  private elapsed = 0;

  constructor(private def: CreatureSpecialDef) {
    this.group = new THREE.Group();
    this.group.name = `CreatureSpecialVfx_${def.id}`;

    const meta = CREATURE_VFX_CATALOG.find((m) => m.id === def.vfxId);
    const spriteKind = spriteKindForVfx(def.vfxId);
    const spriteTex = getPainterlyVfxTexture(spriteKind);
    const isSmokeLike =
      def.vfxId === 'stinkFartCloud' ||
      def.vfxId === 'dustPuff' ||
      def.vfxId === 'smokePlume' ||
      def.vfxId === 'shadowMist';

    // 1. Primary Volumetric Painterly Sprite Cloud/Flame/Sparkle/Bubble Layer
    this.pointsPos = new Float32Array(this.count * 3);
    this.pointsCol = new Float32Array(this.count * 3);
    this.pointsGeo = new THREE.BufferGeometry();
    this.pointsGeo.setAttribute('position', new THREE.BufferAttribute(this.pointsPos, 3));
    this.pointsGeo.setAttribute('color', new THREE.BufferAttribute(this.pointsCol, 3));

    this.pointsMat = new THREE.PointsMaterial({
      size:
        def.vfxId === 'fireBreath'
          ? 0.56
          : isSmokeLike
            ? 0.62
            : def.vfxId === 'bubbleStream'
              ? 0.34
              : 0.42,
      map: spriteTex ?? undefined,
      vertexColors: true,
      transparent: true,
      opacity: isSmokeLike ? 0.78 : 0.94,
      depthWrite: false,
      sizeAttenuation: true,
      blending: isSmokeLike ? THREE.NormalBlending : THREE.AdditiveBlending,
    });
    this.pointsMesh = new THREE.Points(this.pointsGeo, this.pointsMat);
    this.pointsMesh.frustumCulled = false;
    this.pointsMesh.renderOrder = 8;
    this.group.add(this.pointsMesh);

    // 2. Flowing Inner Stream Core Cone (Fire Breath, Water Spout, Poison Spray, Ice Frost)
    if (
      def.vfxId === 'fireBreath' ||
      def.vfxId === 'waterSpout' ||
      def.vfxId === 'poisonSpray' ||
      def.vfxId === 'iceFrost'
    ) {
      const coneGeo = new THREE.CylinderGeometry(0.36, 0.06, 1.85, 16, 6, true);
      coneGeo.translate(0, 0.92, 0);
      coneGeo.rotateX(Math.PI * 0.5);
      this.streamTex = getStreamCoreTexture();
      this.streamConeMat = new THREE.MeshBasicMaterial({
        color: def.secondaryColor || '#FDE047',
        map: this.streamTex ?? undefined,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      this.streamCone = new THREE.Mesh(coneGeo, this.streamConeMat);
      this.streamCone.visible = false;
      this.streamCone.renderOrder = 7;
      this.group.add(this.streamCone);
    }

    // 3. Bespoke 3D Geometry Accent Layer: Jagged Ice Shards OR Expanding Sonic/Shockwave Rings
    const isIce = def.vfxId === 'iceFrost' || def.vfxId === 'frostShimmer';
    const isRing = def.vfxId === 'sonicRings' || def.vfxId === 'shockwaveRing';
    if (isIce || isRing) {
      const geo = isIce ? buildIceShardGeometry() : new THREE.TorusGeometry(0.3, 0.036, 10, 28);
      this.accentMat = isIce
        ? new THREE.MeshStandardMaterial({
            color: '#E0F2FE',
            emissive: def.color,
            emissiveIntensity: 0.65,
            roughness: 0.14,
            metalness: 0.18,
            transparent: true,
            opacity: 0.88,
          })
        : new THREE.MeshBasicMaterial({
            color: '#FFFFFF',
            transparent: true,
            opacity: 0.85,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          });
      this.accentMesh = new THREE.InstancedMesh(geo, this.accentMat, this.accentCount);
      this.accentMesh.frustumCulled = false;
      this.accentMesh.renderOrder = 9;
      this.group.add(this.accentMesh);
      for (let i = 0; i < this.accentCount; i++) {
        this.accentParticles.push({
          pos: new THREE.Vector3(),
          vel: new THREE.Vector3(),
          age: Math.random(),
          life: isRing ? 0.85 : 0.65 + Math.random() * 0.45,
          baseScale: 0.7 + Math.random() * 0.7,
          seed: i * 2.137,
        });
      }
    }

    // 4. Crackling 3D Lightning Bolts (Lightning Bolt & Static Aura)
    if (def.vfxId === 'lightningArc' || def.vfxId === 'staticAura') {
      this.boltMat = new THREE.LineBasicMaterial({
        color: def.color || '#FACC15',
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
      });
      const boltCount = 6;
      const segs = 10;
      for (let b = 0; b < boltCount; b++) {
        const arr = new Float32Array((segs + 1) * 3);
        const geo = new THREE.BufferGeometry();
        const attr = new THREE.BufferAttribute(arr, 3);
        geo.setAttribute('position', attr);
        const line = new THREE.Line(geo, this.boltMat);
        line.frustumCulled = false;
        line.visible = false;
        this.group.add(line);
        this.bolts.push({ line, posAttr: attr });
      }
    }

    // 5. Pulsing Volumetric Halo Rings for Auras (Radioactive Green Glow, Golden Halo, etc.)
    if (meta?.category === 'auras') {
      this.auraMat = new THREE.MeshBasicMaterial({
        color: def.color,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      for (let r = 0; r < 3; r++) {
        const ringGeo = new THREE.TorusGeometry(0.42 + r * 0.14, 0.022, 8, 32);
        const ringMesh = new THREE.Mesh(ringGeo, this.auraMat);
        ringMesh.rotation.set(r * 0.9, r * 1.1, 0);
        ringMesh.visible = false;
        this.group.add(ringMesh);
        this.auraRings.push(ringMesh);
      }
    }

    for (let i = 0; i < this.count; i++) {
      this.particles.push({
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        age: Math.random(),
        life: 0.55 + Math.random() * 0.55,
        baseScale: 0.65 + Math.random() * 0.75,
        seed: i * 1.6180339,
      });
    }
    this.applyDef(def);
  }

  public applyDef(def: CreatureSpecialDef): void {
    this.def = def;
    this.colA.set(def.color || '#FF5A1F');
    this.colB.set(def.secondaryColor || '#FDE047');
    if (this.auraMat) this.auraMat.color.copy(this.colA);
    if (this.boltMat) this.boltMat.color.copy(this.colA);
    if (this.streamConeMat) this.streamConeMat.color.copy(this.colB);
    if (this.accentMat && 'emissive' in this.accentMat) {
      this.accentMat.emissive.copy(this.colA);
    }
    this.group.position.set(def.offset[0], def.offset[1], def.offset[2]);
    this.group.rotation.set(
      THREE.MathUtils.degToRad(def.rotationDeg[0]),
      THREE.MathUtils.degToRad(def.rotationDeg[1]),
      THREE.MathUtils.degToRad(def.rotationDeg[2])
    );
    const s = THREE.MathUtils.clamp(def.scale, 0.25, 3.0);
    this.group.scale.setScalar(s);
  }

  public setActive(isActive: boolean): void {
    this.active = isActive;
  }

  private respawnParticle(p: ParticleState, isAccent = false): void {
    const spread = THREE.MathUtils.clamp(this.def.spread, 0.25, 2.2);
    const meta = CREATURE_VFX_CATALOG.find((m) => m.id === this.def.vfxId);
    const cat = meta?.category ?? 'streams';
    p.age = 0;
    p.life = cat === 'auras' ? 1.15 + Math.random() * 0.75 : isAccent ? 0.55 + Math.random() * 0.45 : 0.48 + Math.random() * 0.55;
    p.baseScale = (0.6 + Math.random() * 0.85) * THREE.MathUtils.clamp(this.def.intensity, 0.3, 2.0);

    if (this.def.vfxId === 'sonicRings' && isAccent) {
      p.pos.set(0, 0, 0.05);
      p.vel.set(0, 0, 2.5);
    } else if (this.def.vfxId === 'shockwaveRing' && isAccent) {
      p.pos.set(0, 0.04, 0);
      p.vel.set(0, 0.04, 0);
    } else if (cat === 'streams') {
      p.pos.set((Math.random() - 0.5) * 0.09, (Math.random() - 0.5) * 0.09, 0);
      const speed = this.def.vfxId === 'bubbleStream' ? 1.15 : isAccent ? 3.2 : 2.55;
      p.vel.set(
        (Math.random() - 0.5) * 0.72 * spread,
        (Math.random() - 0.5) * 0.62 * spread + (this.def.vfxId === 'waterSpout' ? 0.75 : 0.14),
        speed * (0.75 + Math.random() * 0.48)
      );
    } else if (cat === 'clouds') {
      p.pos.set(
        (Math.random() - 0.5) * 0.24 * spread,
        (Math.random() - 0.5) * 0.16 * spread,
        (Math.random() - 0.5) * 0.24 * spread
      );
      p.vel.set(
        (Math.random() - 0.5) * 0.95 * spread,
        0.38 + Math.random() * 0.8,
        0.32 + (Math.random() - 0.35) * 0.85 * spread
      );
    } else if (cat === 'auras') {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const rad = (0.3 + Math.random() * 0.38) * spread;
      p.pos.set(
        Math.sin(phi) * Math.cos(theta) * rad,
        Math.cos(phi) * rad * 0.85,
        Math.sin(phi) * Math.sin(theta) * rad
      );
      p.vel.set((Math.random() - 0.5) * 0.22, 0.26 + Math.random() * 0.36, (Math.random() - 0.5) * 0.22);
    } else {
      p.pos.set((Math.random() - 0.5) * 0.14, (Math.random() - 0.5) * 0.14, (Math.random() - 0.5) * 0.14);
      p.vel.set(
        (Math.random() - 0.5) * 0.38 * spread,
        this.def.vfxId === 'slimeDrip' ? -0.95 - Math.random() * 0.45 : 0.4 + Math.random() * 0.35,
        -0.45 - Math.random() * 0.4
      );
    }
  }

  public update(dt: number): void {
    const safeDt = Math.min(dt, 0.05);
    this.elapsed += safeDt;
    const intensity = THREE.MathUtils.clamp(this.def.intensity, 0.3, 2.0);
    const spread = THREE.MathUtils.clamp(this.def.spread, 0.3, 2.2);

    // 1. Update Flowing Stream Core Cone (Fire Breath / Water Spout / Ice Frost / Poison)
    if (this.streamCone && this.streamConeMat) {
      this.streamCone.visible = this.active;
      if (this.active) {
        const flicker = 0.9 + Math.sin(this.elapsed * 28) * 0.12 + Math.cos(this.elapsed * 17) * 0.08;
        this.streamCone.scale.set(spread * 0.85 * flicker, spread * 0.85 * flicker, 0.85 + intensity * 0.35);
        this.streamCone.rotation.z = this.elapsed * 3.5;
        this.streamConeMat.opacity = THREE.MathUtils.clamp(0.32 * intensity * flicker, 0.12, 0.72);
        if (this.streamTex) {
          this.streamTex.offset.y = -(this.elapsed * 3.8) % 1;
        }
      }
    }

    // 2. Update Pulsing Halo Rings for Auras
    for (let r = 0; r < this.auraRings.length; r++) {
      const ring = this.auraRings[r];
      ring.visible = this.active;
      if (this.active) {
        ring.rotation.x += safeDt * (0.9 + r * 0.45);
        ring.rotation.y += safeDt * (1.2 - r * 0.3);
        const pulse = (0.92 + Math.sin(this.elapsed * 4.5 + r * 2.1) * 0.12) * spread;
        ring.scale.setScalar(pulse);
      }
    }
    if (this.auraMat) {
      this.auraMat.opacity = THREE.MathUtils.clamp(0.28 * intensity, 0.08, 0.62);
    }

    // 3. Update Crackling 3D Lightning Bolts
    if (this.bolts.length > 0) {
      this.boltRefreshAccum += safeDt;
      const shouldRegen = this.boltRefreshAccum >= 0.042;
      if (shouldRegen) this.boltRefreshAccum = 0;
      const isStatic = this.def.vfxId === 'staticAura';

      for (let b = 0; b < this.bolts.length; b++) {
        const bolt = this.bolts[b];
        bolt.line.visible = this.active;
        if (this.active && shouldRegen) {
          const arr = bolt.posAttr.array as Float32Array;
          const segs = arr.length / 3 - 1;
          const len = (isStatic ? 0.65 : 2.1) * spread;
          const ang = (b / this.bolts.length) * Math.PI * 2 + this.elapsed * 2;
          const endX = isStatic ? Math.cos(ang) * len : (Math.random() - 0.5) * 0.75 * spread;
          const endY = isStatic ? Math.sin(ang * 1.3) * len * 0.8 : (Math.random() - 0.5) * 0.65 * spread;
          const endZ = isStatic ? Math.sin(ang) * len : len;
          for (let s = 0; s <= segs; s++) {
            const f = s / segs;
            const jitter = Math.sin(f * Math.PI) * (isStatic ? 0.14 : 0.22) * spread;
            arr[s * 3] = endX * f + (Math.random() - 0.5) * jitter;
            arr[s * 3 + 1] = endY * f + (Math.random() - 0.5) * jitter;
            arr[s * 3 + 2] = endZ * f + (Math.random() - 0.5) * jitter;
          }
          bolt.posAttr.needsUpdate = true;
        }
      }
    }

    // 4. Update Primary Volumetric Painterly Sprite Points
    let anyPt = false;
    for (let i = 0; i < this.count; i++) {
      const p = this.particles[i];
      p.age += safeDt;
      if (p.age >= p.life) {
        if (this.active) {
          this.respawnParticle(p, false);
        } else {
          this.pointsPos[i * 3] = 0;
          this.pointsPos[i * 3 + 1] = -999;
          this.pointsPos[i * 3 + 2] = 0;
          continue;
        }
      }

      const f = THREE.MathUtils.clamp(p.age / Math.max(0.05, p.life), 0, 1);
      if (this.def.vfxId === 'waterSpout') {
        p.vel.y -= 2.4 * safeDt;
      } else if (this.def.vfxId === 'stinkFartCloud' || this.def.vfxId === 'smokePlume') {
        p.vel.y += 0.42 * safeDt;
      } else if (this.def.vfxId === 'bubbleStream') {
        p.pos.x += Math.sin(this.elapsed * 5 + p.seed) * 0.35 * safeDt;
        p.vel.y += 0.35 * safeDt;
      } else if (this.def.vfxId === 'fireBreath') {
        p.vel.y += 0.55 * safeDt;
      }
      p.pos.addScaledVector(p.vel, safeDt);

      this.pointsPos[i * 3] = p.pos.x;
      this.pointsPos[i * 3 + 1] = p.pos.y;
      this.pointsPos[i * 3 + 2] = p.pos.z;

      const fade = Math.sin(f * Math.PI);
      if (this.def.vfxId === 'fireBreath') {
        // White-hot core -> golden flame -> orange/red ember fade
        if (f < 0.25) {
          this.tmpCol.copy(this.hotWhite).lerp(this.colB, f / 0.25);
        } else {
          this.tmpCol.copy(this.colB).lerp(this.colA, (f - 0.25) / 0.75);
        }
        this.tmpCol.multiplyScalar(0.55 + fade * 0.7);
      } else {
        this.tmpCol.copy(this.colA).lerp(this.colB, f).multiplyScalar(0.45 + fade * 0.65);
      }
      this.pointsCol[i * 3] = this.tmpCol.r;
      this.pointsCol[i * 3 + 1] = this.tmpCol.g;
      this.pointsCol[i * 3 + 2] = this.tmpCol.b;
      anyPt = true;
    }

    this.pointsMesh.visible = anyPt;
    (this.pointsGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.pointsGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;

    // 5. Update Bespoke 3D Geometry Accent Layer (Ice Shards / Sonic Rings / Shockwave Rings)
    if (this.accentMesh) {
      const isRing = this.def.vfxId === 'sonicRings' || this.def.vfxId === 'shockwaveRing';
      let anyAcc = false;
      for (let i = 0; i < this.accentCount; i++) {
        const p = this.accentParticles[i];
        p.age += safeDt;
        if (p.age >= p.life) {
          if (this.active) {
            this.respawnParticle(p, true);
          } else {
            this.dummy.scale.setScalar(0.0001);
            this.dummy.updateMatrix();
            this.accentMesh.setMatrixAt(i, this.dummy.matrix);
            continue;
          }
        }
        const f = THREE.MathUtils.clamp(p.age / Math.max(0.05, p.life), 0, 1);
        p.pos.addScaledVector(p.vel, safeDt);
        this.dummy.position.copy(p.pos);

        if (isRing) {
          if (this.def.vfxId === 'shockwaveRing') {
            this.dummy.rotation.set(Math.PI * 0.5, 0, 0);
          } else {
            this.dummy.rotation.set(0, 0, this.elapsed * 2 + p.seed);
          }
          const ringScale = (0.35 + f * 3.1) * spread;
          this.dummy.scale.set(ringScale, ringScale, Math.max(0.08, (1 - f) * 0.9));
        } else {
          // Jagged spinning 3D ice shards pointing along flight velocity!
          this.dummy.rotation.set(
            this.elapsed * 4.2 + p.seed,
            this.elapsed * 3.5 + p.seed,
            this.elapsed * 2.8
          );
          const env = Math.sin(f * Math.PI);
          this.dummy.scale.setScalar(Math.max(0.001, p.baseScale * (0.4 + env * 1.15)));
        }
        this.dummy.updateMatrix();
        this.accentMesh.setMatrixAt(i, this.dummy.matrix);
        this.tmpCol.copy(this.colA).lerp(this.colB, f);
        this.accentMesh.setColorAt(i, this.tmpCol);
        anyAcc = true;
      }
      this.accentMesh.visible = anyAcc;
      this.accentMesh.instanceMatrix.needsUpdate = true;
      if (this.accentMesh.instanceColor) {
        this.accentMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  public dispose(): void {
    this.pointsGeo.dispose();
    this.pointsMat.dispose();
    if (this.accentMesh) this.accentMesh.geometry.dispose();
    this.accentMat?.dispose();
    if (this.streamCone) this.streamCone.geometry.dispose();
    this.streamConeMat?.dispose();
    this.streamTex?.dispose();
    for (const b of this.bolts) b.line.geometry.dispose();
    this.boltMat?.dispose();
    for (const r of this.auraRings) r.geometry.dispose();
    this.auraMat?.dispose();
  }
}

let sharedAudioCtx: AudioContext | null = null;

/**
 * Lightweight zero-asset procedural WebAudio SFX player for Creature Specials.
 */
export function playCreatureSpecialSfx(sfx: CreatureSpecialSfxId): void {
  if (sfx === 'none' || typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedAudioCtx) sharedAudioCtx = new AudioCtx();
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume();
    }
    const ctx = sharedAudioCtx;
    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.connect(ctx.destination);

    if (sfx === 'tootPoot') {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(145, now);
      osc.frequency.exponentialRampToValueAtTime(68, now + 0.14);
      osc.frequency.exponentialRampToValueAtTime(92, now + 0.24);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.42);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.18, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
      osc.connect(gain);
      osc.start(now);
      osc.stop(now + 0.46);
    } else if (sfx === 'roar') {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(135, now);
      osc.frequency.exponentialRampToValueAtTime(62, now + 0.55);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.2, now + 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
      osc.connect(gain);
      osc.start(now);
      osc.stop(now + 0.62);
    } else if (sfx === 'zap') {
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.exponentialRampToValueAtTime(190, now + 0.22);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.connect(gain);
      osc.start(now);
      osc.stop(now + 0.26);
    } else if (sfx === 'chime') {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.exponentialRampToValueAtTime(1320, now + 0.35);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
      osc.connect(gain);
      osc.start(now);
      osc.stop(now + 0.44);
    } else if (sfx === 'stompThud') {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(110, now);
      osc.frequency.exponentialRampToValueAtTime(34, now + 0.26);
      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(gain);
      osc.start(now);
      osc.stop(now + 0.3);
    } else {
      // fireWhoosh / waterSplash / bubbles
      const bufferSize = Math.floor(ctx.sampleRate * 0.42);
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = sfx === 'bubbles' ? 'bandpass' : 'lowpass';
      filter.frequency.setValueAtTime(sfx === 'waterSplash' ? 1400 : sfx === 'bubbles' ? 950 : 620, now);
      filter.frequency.exponentialRampToValueAtTime(sfx === 'fireWhoosh' ? 240 : 1800, now + 0.38);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
      noise.connect(filter);
      filter.connect(gain);
      noise.start(now);
    }
  } catch {
    // Ignore autoplay-blocked audio
  }
}

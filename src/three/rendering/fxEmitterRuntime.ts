import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn,
  If,
  attribute,
  cameraProjectionMatrix,
  clamp,
  cos,
  float,
  length,
  mix,
  modelViewMatrix,
  positionGeometry,
  pow,
  sin,
  smoothstep,
  texture,
  time,
  uniform,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { getFxPresetMeta } from '../../data/fxEmitterPresets';
import type { FxEmitterConfig, FxEmitterPresetId } from '../../types/maker';
import { ArcaneVfxController, isArcanePreset } from './arcaneVfxSystem';
import { getCachedAssetSync, loadCustomAssetToCache } from './gltfAssetManager';
import {
  polygonizeSdfToGeometry,
  SdfFieldEvaluator,
  type SdfPrimitive,
} from '../world/sdfMarchingCubes';

type SpriteKind =
  | 'puff'
  | 'flame'
  | 'spark'
  | 'star'
  | 'glow'
  | 'droplet'
  | 'rainStreak'
  | 'snowflake'
  | 'steam'
  | 'fume'
  | 'cloud'
  | 'shard'
  | 'ring'
  | 'dust';

const spriteTextureCache = new Map<SpriteKind, THREE.CanvasTexture>();

function getSpriteTexture(kind: SpriteKind): THREE.CanvasTexture {
  const existing = spriteTextureCache.get(kind);
  if (existing) return existing;

  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;

  ctx.clearRect(0, 0, size, size);

  if (kind === 'puff') {
    // Soft multi-lobe billowy cloud puff for smoke and volumetric mist cards
    const lobes: [number, number, number, number][] = [
      [0, 0, half * 0.92, 0.72],
      [-14, -8, half * 0.62, 0.42],
      [15, -6, half * 0.58, 0.38],
      [-8, 13, half * 0.54, 0.36],
      [12, 11, half * 0.52, 0.34],
    ];
    for (const [ox, oy, rad, alpha] of lobes) {
      const grad = ctx.createRadialGradient(half + ox, half + oy, 2, half + ox, half + oy, rad);
      grad.addColorStop(0, `rgba(255,255,255,${alpha})`);
      grad.addColorStop(0.5, `rgba(255,255,255,${alpha * 0.45})`);
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(half + ox, half + oy, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'steam') {
    // Airy curling translucent vapor curl for coffee/kettle/geyser steam
    const curls: [number, number, number, number][] = [
      [-6, -12, half * 0.62, 0.48],
      [10, -2, half * 0.54, 0.38],
      [-10, 12, half * 0.56, 0.34],
      [4, 2, half * 0.72, 0.32],
    ];
    for (const [ox, oy, rad, alpha] of curls) {
      const grad = ctx.createRadialGradient(half + ox, half + oy, 1, half + ox, half + oy, rad);
      grad.addColorStop(0, `rgba(255,255,255,${alpha})`);
      grad.addColorStop(0.45, `rgba(255,255,255,${alpha * 0.4})`);
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(half + ox, half + oy, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'fume') {
    // Swirling ethereal gaseous pockets for poison / bad-smell clouds
    const pockets: [number, number, number, number][] = [
      [0, -4, half * 0.84, 0.58],
      [-18, 6, half * 0.52, 0.46],
      [18, -10, half * 0.5, 0.44],
      [8, 16, half * 0.46, 0.4],
    ];
    for (const [ox, oy, rad, alpha] of pockets) {
      const grad = ctx.createRadialGradient(half + ox, half + oy, 4, half + ox, half + oy, rad);
      grad.addColorStop(0, `rgba(255,255,255,${alpha})`);
      grad.addColorStop(0.55, `rgba(255,255,255,${alpha * 0.32})`);
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(half + ox, half + oy, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'cloud') {
    // Fluffy cumulus cluster with sunlit crown and soft flat underside
    const puffs: [number, number, number, number][] = [
      [0, -10, half * 0.58, 0.86],
      [-24, 4, half * 0.46, 0.78],
      [24, 5, half * 0.46, 0.78],
      [0, 10, half * 0.64, 0.72],
    ];
    for (const [ox, oy, rad, alpha] of puffs) {
      const grad = ctx.createRadialGradient(half + ox, half + oy - 6, 4, half + ox, half + oy, rad);
      grad.addColorStop(0, `rgba(255,255,255,${alpha})`);
      grad.addColorStop(0.62, `rgba(245,250,255,${alpha * 0.55})`);
      grad.addColorStop(1, 'rgba(235,245,255,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(half + ox, half + oy, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'dust') {
    // Soft aerated earth/pollen cloudlet with suspended grit motes
    const main = ctx.createRadialGradient(half, half, 2, half, half, half * 0.88);
    main.addColorStop(0, 'rgba(255,255,255,0.68)');
    main.addColorStop(0.48, 'rgba(255,255,255,0.34)');
    main.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = main;
    ctx.beginPath();
    ctx.arc(half, half, half * 0.88, 0, Math.PI * 2);
    ctx.fill();
    const specs: [number, number, number][] = [
      [-18, -14, 4], [20, -10, 3.5], [-12, 18, 4], [15, 16, 3], [2, -24, 3],
    ];
    for (const [sx, sy, sr] of specs) {
      const g = ctx.createRadialGradient(half + sx, half + sy, 0, half + sx, half + sy, sr * 2.2);
      g.addColorStop(0, 'rgba(255,255,255,0.75)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(half + sx, half + sy, sr * 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'ring') {
    // Luminous radial healing / shockwave halo ring
    const ringGrad = ctx.createRadialGradient(half, half, half * 0.42, half, half, half * 0.94);
    ringGrad.addColorStop(0, 'rgba(255,255,255,0)');
    ringGrad.addColorStop(0.42, 'rgba(255,255,255,0.28)');
    ringGrad.addColorStop(0.68, 'rgba(255,255,255,0.98)');
    ringGrad.addColorStop(0.84, 'rgba(255,255,255,0.42)');
    ringGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = ringGrad;
    ctx.beginPath();
    ctx.arc(half, half, half * 0.94, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'shard') {
    // Crisp diamond frost/crystal glint with radial halo
    const aura = ctx.createRadialGradient(half, half, 2, half, half, half * 0.85);
    aura.addColorStop(0, 'rgba(255,255,255,0.85)');
    aura.addColorStop(0.4, 'rgba(200,245,255,0.3)');
    aura.addColorStop(1, 'rgba(200,245,255,0)');
    ctx.fillStyle = aura;
    ctx.fillRect(0, 0, size, size);

    ctx.fillStyle = 'rgba(255,255,255,0.96)';
    ctx.beginPath();
    ctx.moveTo(half, half - half * 0.82);
    ctx.lineTo(half + half * 0.38, half);
    ctx.lineTo(half, half + half * 0.82);
    ctx.lineTo(half - half * 0.38, half);
    ctx.closePath();
    ctx.fill();
  } else if (kind === 'flame') {
    // Multi-layered organic teardrop flame tongue with luminous core & licking wisp filaments
    const aura = ctx.createRadialGradient(half, half * 1.08, 4, half, half, half * 0.94);
    aura.addColorStop(0, 'rgba(255,255,255,0.98)');
    aura.addColorStop(0.28, 'rgba(255,248,225,0.88)');
    aura.addColorStop(0.62, 'rgba(255,190,110,0.42)');
    aura.addColorStop(1, 'rgba(255,110,20,0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(half, half, half * 0.94, 0, Math.PI * 2);
    ctx.fill();

    const tongues: [number, number, number, number, number][] = [
      [0, 4, half * 0.42, half * 0.78, 0.85],
      [-10, 8, half * 0.26, half * 0.56, 0.52],
      [10, 6, half * 0.25, half * 0.54, 0.48],
    ];
    for (const [ox, oy, rx, ry, al] of tongues) {
      ctx.save();
      ctx.translate(half + ox, half + oy);
      ctx.scale(1, ry / Math.max(1, rx));
      const tg = ctx.createRadialGradient(0, 2, 1, 0, 0, rx);
      tg.addColorStop(0, `rgba(255,255,255,${al})`);
      tg.addColorStop(0.45, `rgba(255,244,210,${al * 0.65})`);
      tg.addColorStop(1, 'rgba(255,180,90,0)');
      ctx.fillStyle = tg;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  } else if (kind === 'spark' || kind === 'rainStreak') {
    // High-dynamic-range incandescent spark core / sleek needle streak
    const grad = ctx.createRadialGradient(half, half, 1, half, half, half * 0.92);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.22, 'rgba(255,252,235,0.94)');
    grad.addColorStop(0.52, 'rgba(255,215,150,0.38)');
    grad.addColorStop(1, 'rgba(255,170,70,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    ctx.fillStyle = 'rgba(255,255,255,0.94)';
    ctx.beginPath();
    ctx.moveTo(half, half - half * 0.9);
    ctx.quadraticCurveTo(half + 4, half - 5, half + half * 0.34, half);
    ctx.quadraticCurveTo(half + 4, half + 5, half, half + half * 0.9);
    ctx.quadraticCurveTo(half - 4, half + 5, half - half * 0.34, half);
    ctx.quadraticCurveTo(half - 4, half - 5, half, half - half * 0.9);
    ctx.fill();
  } else if (kind === 'star') {
    // Glowing core + crisp 4-point magic star glint
    const core = ctx.createRadialGradient(half, half, 2, half, half, half * 0.86);
    core.addColorStop(0, 'rgba(255,255,255,1)');
    core.addColorStop(0.22, 'rgba(255,255,255,0.85)');
    core.addColorStop(0.55, 'rgba(255,255,255,0.22)');
    core.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = core;
    ctx.fillRect(0, 0, size, size);

    ctx.save();
    ctx.translate(half, half);
    ctx.fillStyle = 'rgba(255,255,255,0.96)';
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(0, -half * 0.94);
      ctx.quadraticCurveTo(6, -10, 12, 0);
      ctx.quadraticCurveTo(6, 10, 0, half * 0.94);
      ctx.quadraticCurveTo(-6, 10, -12, 0);
      ctx.quadraticCurveTo(-6, -10, 0, -half * 0.94);
      ctx.fill();
    }
    ctx.restore();
  } else if (kind === 'glow') {
    // Pure soft radial glowing light orb for fireflies (zero star spikes)
    const orb = ctx.createRadialGradient(half, half, 1, half, half, half * 0.92);
    orb.addColorStop(0, 'rgba(255,255,245,1)');
    orb.addColorStop(0.2, 'rgba(255,246,196,0.92)');
    orb.addColorStop(0.46, 'rgba(255,224,120,0.44)');
    orb.addColorStop(0.75, 'rgba(255,196,72,0.14)');
    orb.addColorStop(1, 'rgba(255,180,50,0)');
    ctx.fillStyle = orb;
    ctx.beginPath();
    ctx.arc(half, half, half * 0.92, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'droplet') {
    const grad = ctx.createRadialGradient(half - 6, half - 8, 4, half, half, half * 0.85);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.45, 'rgba(235,250,255,0.86)');
    grad.addColorStop(0.8, 'rgba(180,230,255,0.28)');
    grad.addColorStop(1, 'rgba(160,220,255,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(half, half, half * 0.86, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Snowflake crystal
    ctx.save();
    ctx.translate(half, half);
    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, half * 0.82);
    glow.addColorStop(0, 'rgba(255,255,255,0.95)');
    glow.addColorStop(0.45, 'rgba(255,255,255,0.35)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, half * 0.82, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      ctx.rotate(Math.PI / 3);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -half * 0.72);
      ctx.moveTo(0, -half * 0.42);
      ctx.lineTo(10, -half * 0.56);
      ctx.moveTo(0, -half * 0.42);
      ctx.lineTo(-10, -half * 0.56);
      ctx.stroke();
    }
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  spriteTextureCache.set(kind, tex);
  return tex;
}

// Reusable procedural sculpted 3D leaf, petal, dandelion seed, and ice shard geometries
let cachedLeafGeo: THREE.BufferGeometry | null = null;
let cachedPetalGeo: THREE.BufferGeometry | null = null;
let cachedDandelionGeo: THREE.BufferGeometry | null = null;
let cachedIceShardGeo: THREE.BufferGeometry | null = null;

function getFallbackLeafGeometry(): THREE.BufferGeometry {
  if (cachedLeafGeo) return cachedLeafGeo;
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.5);
  shape.quadraticCurveTo(0.36, -0.18, 0.3, 0.14);
  shape.quadraticCurveTo(0.18, 0.38, 0, 0.55);
  shape.quadraticCurveTo(-0.18, 0.38, -0.3, 0.14);
  shape.quadraticCurveTo(-0.36, -0.18, 0, -0.5);
  const geo = new THREE.ShapeGeometry(shape, 5);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const curl = Math.abs(x) * 0.18 - y * y * 0.12;
    pos.setZ(i, curl);
  }
  geo.computeVertexNormals();
  cachedLeafGeo = geo;
  return geo;
}

function getCherryBlossomPetalGeometry(): THREE.BufferGeometry {
  if (cachedPetalGeo) return cachedPetalGeo;
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.34);
  shape.bezierCurveTo(0.32, -0.22, 0.38, 0.22, 0.16, 0.4);
  shape.lineTo(0, 0.28); // characteristic sakura tip notch
  shape.lineTo(-0.16, 0.4);
  shape.bezierCurveTo(-0.38, 0.22, -0.32, -0.22, 0, -0.34);
  const geo = new THREE.ShapeGeometry(shape, 5);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    pos.setZ(i, (x * x + y * y) * 0.26);
  }
  geo.computeVertexNormals();
  cachedPetalGeo = geo;
  return geo;
}

function getDandelionSeedGeometry(): THREE.BufferGeometry {
  if (cachedDandelionGeo) return cachedDandelionGeo;
  // Crossed delicate parachute tuft + slender downward seed stem
  const positions: number[] = [];
  const pushTri = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number
  ) => {
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
  };
  // Stem
  pushTri(-0.025, -0.42, 0, 0.025, -0.42, 0, 0, 0.16, 0);
  pushTri(0, -0.42, -0.025, 0, -0.42, 0.025, 0, 0.16, 0);
  // Pappus filaments radiating upward like a parachute crown
  const spokes = 8;
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2;
    const tx = Math.cos(a) * 0.38;
    const tz = Math.sin(a) * 0.38;
    const px = -Math.sin(a) * 0.032;
    const pz = Math.cos(a) * 0.032;
    pushTri(0, 0.14, 0, tx - px, 0.36, tz - pz, tx + px, 0.36, tz + pz);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  cachedDandelionGeo = geo;
  return geo;
}

function getIceCrystalShardGeometry(): THREE.BufferGeometry {
  if (cachedIceShardGeo) return cachedIceShardGeo;
  // Sculpted 6-sided double-terminated hexagonal quartz/ice crystal prism (no chunky low-poly octahedron)
  const sides = 6;
  const positions: number[] = [];
  const uvs: number[] = [];
  const pushTri = (
    ax: number, ay: number, az: number, au: number, av: number,
    bx: number, by: number, bz: number, bu: number, bv: number,
    cx: number, cy: number, cz: number, cu: number, cv: number
  ) => {
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    uvs.push(au, av, bu, bv, cu, cv);
  };
  const rMid = 0.16;
  const yLow = -0.26;
  const yHigh = 0.26;
  const yTipTop = 0.56;
  const yTipBot = -0.56;
  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * Math.PI * 2;
    const a1 = ((i + 1) / sides) * Math.PI * 2;
    const x0 = Math.cos(a0) * rMid;
    const z0 = Math.sin(a0) * rMid;
    const x1 = Math.cos(a1) * rMid;
    const z1 = Math.sin(a1) * rMid;
    const u0 = i / sides;
    const u1 = (i + 1) / sides;
    // Hexagonal shaft
    pushTri(x0, yLow, z0, u0, 0.25, x1, yLow, z1, u1, 0.25, x1, yHigh, z1, u1, 0.75);
    pushTri(x0, yLow, z0, u0, 0.25, x1, yHigh, z1, u1, 0.75, x0, yHigh, z0, u0, 0.75);
    // Upper faceted crown
    pushTri(x0, yHigh, z0, u0, 0.75, x1, yHigh, z1, u1, 0.75, 0, yTipTop, 0, (u0 + u1) * 0.5, 1.0);
    // Lower faceted termination
    pushTri(x1, yLow, z1, u1, 0.25, x0, yLow, z0, u0, 0.25, 0, yTipBot, 0, (u0 + u1) * 0.5, 0.0);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  cachedIceShardGeo = geo;
  return geo;
}

function getCustomShapeGeometryForPreset(preset: FxEmitterPresetId): THREE.BufferGeometry {
  if (preset === 'cherryBlossoms') return getCherryBlossomPetalGeometry();
  if (preset === 'dandelionFluff') return getDandelionSeedGeometry();
  if (preset === 'iceShards') return getIceCrystalShardGeometry();
  return getFallbackLeafGeometry();
}

function isSharedCustomShapeGeo(geo: THREE.BufferGeometry): boolean {
  return (
    geo === cachedLeafGeo ||
    geo === cachedPetalGeo ||
    geo === cachedDandelionGeo ||
    geo === cachedIceShardGeo
  );
}

// Pre-allocated scratch math helpers (zero per-frame allocations)
const _dummy = new THREE.Object3D();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _wingQuat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _vecRight = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _fwd = new THREE.Vector3(0, 0, 1);
const _colStart = new THREE.Color();
const _colEnd = new THREE.Color();
const _colMix = new THREE.Color();
const _camPosLocal = new THREE.Vector3();
const _invRootMat = new THREE.Matrix4();
const _emitConeLocal = new THREE.Vector3();
const _emitConeWorld = new THREE.Vector3();
const _aimQuat = new THREE.Quaternion();
const _aimEuler = new THREE.Euler();

function spriteForPreset(preset: FxEmitterPresetId): SpriteKind {
  switch (preset) {
    case 'fire':
    case 'dragonFireBreath':
      return 'flame';
    case 'sparks':
    case 'combatSparks':
    case 'electricSpellCast':
    case 'plasmaRay':
    case 'swordTrail':
    case 'shootingStars':
      return 'spark';
    case 'magic':
    case 'magicSparkleDust':
    case 'starfield':
    case 'fireflies':
      return preset === 'fireflies' ? 'glow' : 'star';
    case 'rain':
      return 'rainStreak';
    case 'waterSplash':
    case 'waterfall':
    case 'whirlpool':
    case 'waterSpellCast':
      return 'droplet';
    case 'snow':
      return 'snowflake';
    case 'coffeeSteam':
      return 'steam';
    case 'poisonBadSmellCloud':
      return 'fume';
    case 'clouds':
      return 'cloud';
    case 'iceSpellCast':
      return 'shard';
    case 'healGlowRing':
    case 'bloodMagicHit':
      return preset === 'healGlowRing' ? 'ring' : 'spark';
    case 'horseGallopDust':
    case 'walkingDust':
    case 'dust':
      return 'dust';
    case 'forestSpores':
      return 'glow';
    default:
      return 'puff';
  }
}

function isAdditivePreset(preset: FxEmitterPresetId): boolean {
  return (
    preset === 'fire' ||
    preset === 'dragonFireBreath' ||
    preset === 'sparks' ||
    preset === 'combatSparks' ||
    preset === 'magic' ||
    preset === 'magicSparkleDust' ||
    preset === 'electricSpellCast' ||
    preset === 'plasmaRay' ||
    preset === 'healGlowRing' ||
    preset === 'swordTrail' ||
    preset === 'bloodMagicHit' ||
    preset === 'iceSpellCast' ||
    preset === 'starfield' ||
    preset === 'shootingStars' ||
    preset === 'auroraWisps' ||
    preset === 'forestSpores'
  );
}

function stretchForPreset(preset: FxEmitterPresetId): number {
  switch (preset) {
    case 'shootingStars':
      return 1.25;
    case 'plasmaRay':
      return 0.95;
    case 'combatSparks':
    case 'electricSpellCast':
      return 0.82;
    case 'swordTrail':
      return 0.75;
    case 'rain':
      return 0.45;
    case 'sparks':
      return 0.65;
    case 'dragonFireBreath':
      return 0.36;
    case 'fire':
      return 0.24;
    case 'waterfall':
      return 0.48;
    default:
      return 0.0;
  }
}

interface BillboardMaterialHandle {
  material: MeshBasicNodeMaterial;
  emissiveBoostUniform: { value: number };
}

function createBillboardShaderMaterial(
  sprite: SpriteKind,
  additive: boolean,
  stretchFactor: number,
  emissiveBoost: number
): BillboardMaterialHandle {
  const spriteTex = getSpriteTexture(sprite);
  const uStretch = uniform(stretchFactor);
  const uEmissiveBoost = uniform(1 + Math.max(0, emissiveBoost) * 0.65);

  const vUv = varying(vec2());
  const vColor = varying(vec4());
  const vSeed = varying(float());

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
    fog: false,
  });

  mat.vertexNode = Fn(() => {
    const aOffset = attribute('aOffset', 'vec3');
    const aScale = attribute('aScale', 'vec2');
    const aColor = attribute('aColor', 'vec4');
    const aRoll = attribute('aRoll', 'float');
    const aVel = attribute('aVel', 'vec3');

    vUv.assign(uv());
    vColor.assign(aColor);
    vSeed.assign(aRoll);

    const clipOut = vec4(2.0, 2.0, 2.0, 1.0).toVar();
    const visibleCond = aColor.a.greaterThan(0.001).and(aScale.x.greaterThan(0.0001));

    If(visibleCond, () => {
      const mvCenter = modelViewMatrix.mul(vec4(aOffset, 1.0)).toVar();
      const localPos = positionGeometry.xy.mul(aScale);

      If(uStretch.greaterThan(0.01), () => {
        const mvVel = modelViewMatrix.mul(vec4(aVel, 0.0)).xyz;
        const speed2d = length(mvVel.xy);
        If(speed2d.greaterThan(0.05), () => {
          const dir = mvVel.xy.div(speed2d);
          const perp = vec2(dir.y.negate(), dir.x);
          const stretchLen = clamp(speed2d.mul(uStretch), 1.0, 5.8);
          const aligned = perp.mul(localPos.x).add(dir.mul(localPos.y.mul(stretchLen)));
          mvCenter.xy.addAssign(aligned);
        }).Else(() => {
          mvCenter.xy.addAssign(localPos);
        });
      }).Else(() => {
        const c = cos(aRoll);
        const s = sin(aRoll);
        mvCenter.xy.addAssign(
          vec2(localPos.x.mul(c).sub(localPos.y.mul(s)), localPos.x.mul(s).add(localPos.y.mul(c)))
        );
      });

      clipOut.assign(cameraProjectionMatrix.mul(mvCenter));
    });

    return clipOut;
  })();

  mat.colorNode = Fn(() => {
    const p = vUv.sub(vec2(0.5, 0.5)).mul(2.0);
    const r = length(p);
    const t = time;

    if (sprite === 'flame') {
      // Procedural 4-octave FBM Volumetric Flame Tongue Shader with Blackbody Thermal Grading
      const phase = vSeed.mul(3.7);
      // Taper width from rounded bottom (y = -0.8) to licking flame tip (y = +0.95)
      const hNorm = clamp(vUv.y, float(0.0), float(1.0));
      const widthEnv = mix(float(0.75), float(1.35), smoothstep(float(0.0), float(0.42), hNorm)).mul(
        mix(float(1.0), float(2.4), smoothstep(float(0.35), float(1.0), hNorm))
      );

      // Multi-octave upward-scrolling turbulent FBM domain warp
      const scrollY = hNorm.mul(7.5).sub(t.mul(9.2)).add(phase);
      const n1 = sin(scrollY.add(p.x.mul(4.2))).mul(cos(hNorm.mul(5.2).sub(t.mul(6.8)).sub(p.x.mul(3.6))));
      const n2 = sin(scrollY.mul(2.15).sub(p.x.mul(8.4)).add(1.7)).mul(0.48);
      const n3 = cos(scrollY.mul(3.8).add(p.x.mul(13.0)).sub(phase)).mul(0.24);
      const fbm = n1.add(n2).add(n3).mul(0.5).add(0.5);

      // Lateral licking sway increases toward top of flame tongue
      const swayX = p.x.add(n1.mul(0.26).add(n2.mul(0.18)).mul(smoothstep(float(0.05), float(0.95), hNorm)));
      const radDist = length(vec2(swayX.mul(widthEnv), p.y.mul(1.04)));

      // Erode outer silhouette with FBM tongues so it never looks like a round card
      const erosion = fbm.mul(0.44).mul(smoothstep(float(0.12), float(0.92), hNorm));
      const flameField = clamp(float(1.05).sub(radDist).sub(erosion), float(0.0), float(1.0));
      const flameMask = smoothstep(float(0.04), float(0.52), flameField);

      const alpha = flameMask.mul(vColor.a);
      alpha.lessThan(0.008).discard();

      // Thermal gradient: outer ember rim -> vibrant user flame color -> incandescent white-hot plasma core
      const coreHeat = pow(clamp(flameField.mul(1.32), float(0.0), float(1.0)), float(2.4));
      const outerRimCol = vColor.rgb.mul(vec3(0.72, 0.34, 0.16));
      const midFlameCol = vColor.rgb.mul(uEmissiveBoost.mul(1.18));
      const whiteHotCore = vec3(1.0, 0.99, 0.91).mul(uEmissiveBoost.mul(1.65));

      const colA = mix(outerRimCol, midFlameCol, smoothstep(float(0.08), float(0.58), flameField));
      const finalCol = mix(colA, whiteHotCore, smoothstep(float(0.45), float(0.92), coreHeat));
      return vec4(finalCol, alpha);
    }

    if (sprite === 'rainStreak') {
      // Dual-mode rain shader: crisp refractive needle rain streaks + ground impact splash rings (when vSeed > 50)
      const isGroundSplash = vSeed.greaterThan(50.0);
      const outCol = vec3(0.0).toVar();
      const outAlpha = float(0.0).toVar();

      If(isGroundSplash, () => {
        // Expanding water impact ripple crown on the ground
        const ring1 = float(1.0).sub(smoothstep(float(0.03), float(0.16), p.x.mul(p.x).add(p.y.mul(p.y)).sqrt().sub(0.68).abs()));
        const ring2 = float(1.0).sub(smoothstep(float(0.025), float(0.14), p.x.mul(p.x).add(p.y.mul(p.y)).sqrt().sub(0.36).abs())).mul(0.65);
        const splashMask = clamp(ring1.add(ring2), float(0.0), float(1.0)).mul(float(1.0).sub(smoothstep(float(0.84), float(1.0), r)));
        outAlpha.assign(splashMask.mul(vColor.a));
        outCol.assign(mix(vColor.rgb, vec3(0.94, 0.99, 1.0), ring1.mul(0.6)).mul(uEmissiveBoost));
      }).Else(() => {
        // Razor-thin refractive raindrop needle with bright leading bead & motion-blurred tail
        const needleWidth = clamp(float(1.0).sub(p.x.abs().mul(3.4)), float(0.0), float(1.0));
        const crossProfile = pow(needleWidth, float(2.8));
        // Leading droplet head near y = -0.55..0.85, tapering cleanly at both tips
        const tipFade = smoothstep(float(-0.98), float(-0.35), p.y).mul(
          float(1.0).sub(smoothstep(float(0.45), float(0.98), p.y))
        );
        const headHighlight = pow(clamp(float(1.0).sub(length(vec2(p.x.mul(3.2), p.y.add(0.28).mul(2.2)))), float(0.0), float(1.0)), float(2.4));
        const streakMask = clamp(crossProfile.mul(tipFade).add(headHighlight.mul(0.55)), float(0.0), float(1.0));
        outAlpha.assign(streakMask.mul(vColor.a));
        outCol.assign(
          mix(vColor.rgb, vec3(0.95, 0.99, 1.0), clamp(headHighlight.add(crossProfile.mul(0.4)), float(0.0), float(1.0))).mul(uEmissiveBoost)
        );
      });

      outAlpha.lessThan(0.008).discard();
      return vec4(outCol, outAlpha);
    }

    if (sprite === 'spark') {
      // Analytical HDR incandescent energy filament: razor-sharp white-hot core + saturated chromatic plasma corona
      // Exponential Gaussian profile eliminates any two-tone "white diamond inside a beige oval" artifact
      const gaussX = float(1.0).sub(smoothstep(float(0.0), float(0.92), p.x.abs()));
      const gaussY = float(1.0).sub(smoothstep(float(0.0), float(0.98), p.y.abs()));
      const needleCore = pow( clamp(float(1.0).sub(p.x.abs().mul(3.6)), float(0.0), float(1.0)), float(3.4) ).mul(
        pow(gaussY, float(1.8))
      );
      const coronaProfile = pow(gaussX, float(2.6)).mul(pow(gaussY, float(1.5)));
      const hotCenter = pow(clamp(float(1.0).sub(r.mul(1.25)), float(0.0), float(1.0)), float(3.6));

      const intensity = clamp(coronaProfile.mul(0.82).add(needleCore.mul(0.95)).add(hotCenter.mul(0.75)), float(0.0), float(1.0));
      const alpha = pow(intensity, float(1.35)).mul(vColor.a);
      alpha.lessThan(0.008).discard();

      // Amplify chromatic saturation for outer corona so pale colors (#FEF9C3, #E0F2FE) glow with rich gold/cyan instead of muddy grey
      const satCol = pow(clamp(vColor.rgb, float(0.04), float(1.0)), vec3(2.4)).mul(uEmissiveBoost.mul(1.35));
      const midCol = vColor.rgb.mul(uEmissiveBoost.mul(1.45));
      const whiteCore = vec3(1.0, 0.99, 0.96).mul(uEmissiveBoost.mul(2.1));
      const coreMix = clamp(needleCore.add(hotCenter.mul(0.85)), float(0.0), float(1.0));
      const colGrad = mix(satCol, midCol, smoothstep(float(0.15), float(0.65), intensity));
      const finalCol = mix(colGrad, whiteCore, smoothstep(float(0.38), float(0.92), coreMix));
      return vec4(finalCol, alpha);
    }

    const isVaporOrSmoke =
      sprite === 'puff' || sprite === 'steam' || sprite === 'fume' || sprite === 'cloud' || sprite === 'dust';

    const sampleUv = isVaporOrSmoke
      ? (() => {
          // Animated turbulent FBM vapor swirl inside smoke, mist, steam & poison clouds
          const phase = vSeed.mul(2.1);
          const wX = sin(vUv.y.mul(8.5).sub(t.mul(1.8)).add(phase)).mul(0.06);
          const wY = cos(vUv.x.mul(8.5).add(t.mul(1.5)).sub(phase)).mul(0.06);
          return clamp(
            vUv.add(vec2(wX, wY).mul(smoothstep(float(0.98), float(0.1), r))),
            vec2(0.02, 0.02),
            vec2(0.98, 0.98)
          );
        })()
      : vUv;

    const tex = texture(spriteTex, sampleUv);
    const vaporNoise = isVaporOrSmoke
      ? sin(vUv.x.mul(11.0).add(t.mul(1.4)).add(vSeed)).mul(cos(vUv.y.mul(11.0).sub(t.mul(1.6)))).mul(0.16).add(0.92)
      : float(1.0);
    const alpha = clamp(tex.a.mul(vaporNoise).mul(vColor.a), float(0.0), float(1.0));
    alpha.lessThan(0.008).discard();

    const baseCol = tex.rgb.mul(vColor.rgb).mul(uEmissiveBoost);
    if (additive) {
      // Rich saturated chromatic corona grading into an incandescent white-hot thermal core
      const satCorona = pow(clamp(vColor.rgb, float(0.04), float(1.0)), vec3(2.1)).mul(tex.rgb).mul(uEmissiveBoost.mul(1.25));
      const hotCore = pow(clamp(float(1.0).sub(r), float(0.0), float(1.0)), float(2.4)).mul(tex.a);
      const chromaBlend = mix(satCorona, baseCol, smoothstep(float(0.15), float(0.65), tex.a));
      const finalCol = mix(
        chromaBlend,
        vec3(1.0, 0.99, 0.95).mul(uEmissiveBoost.mul(1.6)),
        clamp(hotCore.mul(0.75), float(0.0), float(1.0))
      );
      return vec4(finalCol, alpha);
    }
    return vec4(baseCol, alpha);
  })();

  return { material: mat, emissiveBoostUniform: uEmissiveBoost };
}

interface LightningMaterialHandle {
  material: MeshBasicNodeMaterial;
  flashUniform: { value: number };
  emissiveUniform: { value: number };
  startColorUniform: { value: THREE.Color };
  endColorUniform: { value: THREE.Color };
}

/**
 * TSL Mitered Plasma Discharge Ribbon Shader for Lightning Bolts & Electric Arcs.
 * Uses attribute `aRibbonUv` = vec3(u, v, intensity) where u in [-1, +1] across width,
 * v in [0, 1] along arc length, and intensity in [0.15, 1.0] (trunk vs forked sub-branches).
 * Completely eliminates rectangular segments by feathering lateral alpha to 0 before |u| = 1
 * and warping the internal plasma core with high-frequency animated TSL jitter waves.
 */
function createLightningPlasmaRibbonMaterial(
  startHex: string,
  endHex: string,
  emissiveIntensity: number
): LightningMaterialHandle {
  const uFlash = uniform(1.0);
  const uEmissive = uniform(1.0 + Math.max(0, emissiveIntensity) * 0.75);
  const uStartCol = uniform(new THREE.Color(startHex));
  const uEndCol = uniform(new THREE.Color(endHex));

  const vRibbonUv = varying(vec3());

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
    fog: false,
  });

  mat.vertexNode = Fn(() => {
    const aRibbonUv = attribute('aRibbonUv', 'vec3');
    vRibbonUv.assign(aRibbonUv);
    return cameraProjectionMatrix.mul(modelViewMatrix.mul(vec4(positionGeometry, 1.0)));
  })();

  mat.colorNode = Fn(() => {
    const u = vRibbonUv.x; // [-1, +1] across ribbon width
    const v = vRibbonUv.y; // [0, 1] along branch length
    const branchWeight = vRibbonUv.z; // 1.0 for primary trunk, 0.25..0.75 for forked branches
    const t = time;

    // Discard unallocated degenerate triangles
    branchWeight.lessThan(0.01).discard();

    // High-frequency animated TSL micro-arc plasma oscillation inside the ribbon envelope
    // Pin wave to 0 at endpoints so branches stay welded to trunk joints
    const endPin = smoothstep(float(0.0), float(0.08), v).mul(
      float(1.0).sub(smoothstep(float(0.88), float(1.0), v))
    );
    const wave1 = sin(v.mul(68.0).sub(t.mul(52.0)).add(branchWeight.mul(13.0))).mul(0.11);
    const wave2 = cos(v.mul(155.0).add(t.mul(78.0)).sub(branchWeight.mul(7.0))).mul(0.055);
    const jitterOffset = wave1.add(wave2).mul(endPin);

    // Distance from writhing plasma core centerline
    const dc = u.add(jitterOffset).abs();
    const edgeDist = u.abs();

    // Three-stage physical plasma profile:
    // 1. Razor-sharp incandescent white-hot filament core
    const coreFilament = pow(clamp(float(1.0).sub(dc.mul(4.6)), float(0.0), float(1.0)), float(3.0));
    // 2. Electric inner plasma sheath with axial energy pulses
    const axialPulse = sin(v.mul(38.0).sub(t.mul(36.0))).mul(0.14).add(0.92);
    const innerPlasma = pow(clamp(float(1.0).sub(dc.mul(1.95)), float(0.0), float(1.0)), float(2.3)).mul(axialPulse);
    // 3. Soft atmospheric bloom that reaches 0.0 cleanly before edgeDist = 1.0 (zero rectangular edges)
    const outerCorona = pow(clamp(float(1.0).sub(edgeDist), float(0.0), float(1.0)), float(3.6));

    // Taper tip of forked branches smoothly to a needle point
    const tipFade = mix(
      float(1.0).sub(smoothstep(float(0.65), float(1.0), v)),
      float(1.0).sub(smoothstep(float(0.92), float(1.0), v).mul(0.5)),
      smoothstep(float(0.75), float(0.98), branchWeight)
    );

    const totalAlpha = clamp(
      outerCorona.mul(0.46).add(innerPlasma.mul(0.85)).add(coreFilament),
      float(0.0),
      float(1.0)
    )
      .mul(tipFade)
      .mul(clamp(branchWeight.mul(1.15), float(0.25), float(1.0)))
      .mul(clamp(uFlash, float(0.0), float(1.5)));

    totalAlpha.lessThan(0.006).discard();

    // Saturated chromatic electric corona so pale yellow/blue inputs still produce rich plasma glow
    const baseHue = mix(uStartCol, uEndCol, clamp(v, float(0.0), float(1.0)));
    const satCorona = pow(clamp(baseHue, float(0.04), float(1.0)), vec3(2.2)).mul(uEmissive.mul(1.4));
    const midPlasma = baseHue.mul(uEmissive.mul(1.65));
    const whiteHot = vec3(1.0, 0.99, 0.97).mul(uEmissive.mul(2.4));

    const colSheath = mix(satCorona, midPlasma, clamp(innerPlasma.mul(1.2), float(0.0), float(1.0)));
    const finalCol = mix(colSheath, whiteHot, clamp(coreFilament.mul(1.15), float(0.0), float(1.0)));

    return vec4(finalCol, clamp(totalAlpha, float(0.0), float(1.0)));
  })();

  return {
    material: mat,
    flashUniform: uFlash,
    emissiveUniform: uEmissive,
    startColorUniform: uStartCol,
    endColorUniform: uEndCol,
  };
}

/**
 * TSL Radial Plasma Discharge Flare used at the origin & impact point of lightning bolts.
 */
function createLightningTerminalFlareMaterial(
  startColorUniform: { value: THREE.Color },
  flashUniform: { value: number },
  emissiveUniform: { value: number }
): MeshBasicNodeMaterial {
  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
    fog: false,
  });

  mat.colorNode = Fn(() => {
    const p = uv().sub(vec2(0.5, 0.5)).mul(2.0);
    const r = length(p);
    const t = time;

    // Radial starburst rays + soft exponential plasma halo
    const angle = sin(p.x.mul(6.0).add(t.mul(24.0))).mul(cos(p.y.mul(6.0).sub(t.mul(19.0)))).mul(0.12);
    const halo = pow(clamp(float(1.0).sub(r.add(angle.mul(r))), float(0.0), float(1.0)), float(3.2));
    const hotCore = pow(clamp(float(1.0).sub(r.mul(2.4)), float(0.0), float(1.0)), float(3.4));
    const crossSpike = pow(clamp(float(1.0).sub(p.x.abs().mul(5.5)), float(0.0), float(1.0)), float(3.5))
      .mul(pow(clamp(float(1.0).sub(p.y.abs()), float(0.0), float(1.0)), float(2.2)))
      .add(
        pow(clamp(float(1.0).sub(p.y.abs().mul(5.5)), float(0.0), float(1.0)), float(3.5)).mul(
          pow(clamp(float(1.0).sub(p.x.abs()), float(0.0), float(1.0)), float(2.2))
        )
      )
      .mul(0.55);

    const alpha = clamp(halo.mul(0.65).add(hotCore).add(crossSpike), float(0.0), float(1.0)).mul(
      clamp(flashUniform as unknown as ReturnType<typeof float>, float(0.0), float(1.4))
    );
    alpha.lessThan(0.008).discard();

    const colNode = startColorUniform as unknown as ReturnType<typeof vec3>;
    const emNode = emissiveUniform as unknown as ReturnType<typeof float>;
    const satCol = pow(clamp(colNode, float(0.04), float(1.0)), vec3(2.1)).mul(emNode.mul(1.35));
    const whiteCore = vec3(1.0, 0.99, 0.96).mul(emNode.mul(2.1));
    const finalCol = mix(satCol, whiteCore, clamp(hotCore.add(crossSpike.mul(0.6)), float(0.0), float(1.0)));

    return vec4(finalCol, clamp(alpha, float(0.0), float(1.0)));
  })();

  return mat;
}

/**
 * Builds a 3-plane crossed volumetric TSL fire core + base ember glow for stationary fire emitters.
 */
function buildVolumetricFireCoreGroup(cfg: FxEmitterConfig): THREE.Group {
  const group = new THREE.Group();
  group.name = 'VolumetricFireCore';

  const uStartCol = uniform(new THREE.Color(cfg.startColor));
  const uEndCol = uniform(new THREE.Color(cfg.endColor));
  const uEmissive = uniform(1.0 + Math.max(0, cfg.emissiveIntensity) * 0.65);

  const flameMat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
    fog: false,
  });

  flameMat.colorNode = Fn(() => {
    const uvCoord = uv();
    const h = clamp(uvCoord.y, float(0.0), float(1.0));
    const px = uvCoord.x.sub(0.5).mul(2.0);
    const t = time;

    // Teardrop silhouette wider near bottom, tapering to licking tongues at top
    const widthProfile = mix(float(0.75), float(1.4), smoothstep(float(0.0), float(0.32), h)).mul(
      mix(float(1.0), float(2.5), smoothstep(float(0.32), float(1.0), h))
    );

    const scroll = h.mul(8.2).sub(t.mul(9.6));
    const n1 = sin(scroll.add(px.mul(4.5))).mul(cos(h.mul(5.8).sub(t.mul(7.1)).sub(px.mul(3.8))));
    const n2 = sin(scroll.mul(2.25).sub(px.mul(8.6)).add(1.4)).mul(0.46);
    const fbm = n1.add(n2).mul(0.5).add(0.5);

    const swayX = px.add(n1.mul(0.24).mul(smoothstep(float(0.05), float(0.95), h)));
    const dist = length(vec2(swayX.mul(widthProfile), h.sub(0.36).mul(1.38)));
    const erosion = fbm.mul(0.45).mul(smoothstep(float(0.14), float(0.95), h));
    const bottomFade = smoothstep(float(0.0), float(0.14), h);
    const field = clamp(float(1.02).sub(dist).sub(erosion), float(0.0), float(1.0)).mul(bottomFade);
    const mask = smoothstep(float(0.05), float(0.55), field);
    mask.lessThan(0.008).discard();

    const coreHeat = pow(clamp(field.mul(1.35), float(0.0), float(1.0)), float(2.4));
    const outerCol = uEndCol.mul(uEmissive.mul(0.95));
    const midCol = uStartCol.mul(uEmissive.mul(1.35));
    const whiteHot = vec3(1.0, 0.99, 0.92).mul(uEmissive.mul(1.85));

    const c1 = mix(outerCol, midCol, smoothstep(float(0.08), float(0.6), field));
    const finalCol = mix(c1, whiteHot, smoothstep(float(0.42), float(0.9), coreHeat));
    return vec4(finalCol, mask.mul(0.82));
  })();

  const baseW = Math.max(0.28, cfg.startSize * 1.45);
  const baseH = Math.max(0.48, cfg.startSize * 2.25);
  const planeGeo = new THREE.PlaneGeometry(baseW, baseH);
  planeGeo.translate(0, baseH * 0.42, 0);

  for (let i = 0; i < 3; i++) {
    const m = new THREE.Mesh(planeGeo, flameMat);
    m.rotation.y = (i * Math.PI) / 3;
    m.renderOrder = 7;
    m.frustumCulled = false;
    group.add(m);
  }

  return group;
}

function buildEditorBeacon(accentHex: string): THREE.Group {
  const marker = new THREE.Group();
  marker.name = 'FxEmitterBeacon';
  const color = new THREE.Color(accentHex);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.42, 0.032, 10, 28),
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.78,
    })
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.06;

  const core = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.24, 0),
    new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.9,
      roughness: 0.25,
      metalness: 0.35,
      transparent: true,
      opacity: 0.88,
    })
  );
  core.position.y = 0.42;
  core.userData.floatSpin = true;

  // Hit cylinder so clicking anywhere on the beacon is easy in the 3D editor
  const hitProxy = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.55, 1.0, 10),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitProxy.position.y = 0.5;

  marker.add(ring, core, hitProxy);
  return marker;
}

interface ClassicParticle {
  alive: boolean;
  age: number;
  life: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  roll: number;
  rollSpeed: number;
  seed: number;
  sizeMul: number;
}

interface LeafParticle {
  alive: boolean;
  age: number;
  life: number;
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  scale: number;
  seed: number;
  colorMix: number;
}

interface CritterAgent {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  tx: number;
  ty: number;
  tz: number;
  phase: number;
  sizeMul: number;
  colorMix: number;
  glowPhase: number;
  // Bird & wing dynamics
  wingPhase: number;
  bankAngle: number;
  glideTimer: number;
  isGliding: boolean;
  birdState: 'flying' | 'descending' | 'landed' | 'takeoff';
  stateTimer: number;
  landCooldown: number;
  landX: number;
  landZ: number;
  orbitAngle: number;
  orbitAlt: number;
  headingYaw: number;
}

function getCategoryForPreset(
  preset: FxEmitterPresetId
): 'billboard' | 'customMesh' | 'lightning' | 'critter' | 'arcane' {
  if (isArcanePreset(preset)) return 'arcane';
  if (
    preset === 'fallingLeaves' ||
    preset === 'cherryBlossoms' ||
    preset === 'dandelionFluff' ||
    preset === 'iceShards'
  ) {
    return 'customMesh';
  }
  if (preset === 'lightning') return 'lightning';
  if (
    preset === 'bees' ||
    preset === 'beesHive' ||
    preset === 'beesChasing' ||
    preset === 'flies' ||
    preset === 'butterflies' ||
    preset === 'dragonflies' ||
    preset === 'moths' ||
    preset === 'fireflies' ||
    preset === 'birds'
  ) {
    return 'critter';
  }
  return 'billboard';
}

function mirrorGeometryX(src: THREE.BufferGeometry): THREE.BufferGeometry {
  const geo = src.clone();
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    pos.setX(i, -pos.getX(i));
  }
  const idx = geo.getIndex();
  if (idx) {
    const arr = idx.array;
    for (let i = 0; i < arr.length; i += 3) {
      const tmp = arr[i + 1];
      (arr as Uint16Array | Uint32Array)[i + 1] = arr[i + 2];
      (arr as Uint16Array | Uint32Array)[i + 2] = tmp;
    }
    idx.needsUpdate = true;
  } else {
    for (let i = 0; i < pos.count; i += 3) {
      const x1 = pos.getX(i + 1);
      const y1 = pos.getY(i + 1);
      const z1 = pos.getZ(i + 1);
      pos.setXYZ(i + 1, pos.getX(i + 2), pos.getY(i + 2), pos.getZ(i + 2));
      pos.setXYZ(i + 2, x1, y1, z1);
    }
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function buildSculptedBirdBodyGeometry(): THREE.BufferGeometry {
  // Organic SDF streamlined bird body facing +Z (beak at +Z, fanned tail at -Z)
  const white: [number, number, number] = [1, 1, 1];
  const prims: SdfPrimitive[] = [
    {
      kind: 'capsule',
      a: [0, 0.02, -0.32],
      b: [0, 0.05, 0.28],
      oval: [0.95, 1.02],
      startRadius: 0.1,
      midRadius: 0.185,
      endRadius: 0.135,
      curvature: 0.02,
      blendScale: 0.45,
      color: white,
      boneA: 0,
    },
    {
      kind: 'ellipsoid',
      a: [0, 0.09, 0.4],
      b: [0.125, 0.12, 0.14],
      startRadius: 0.12,
      midRadius: 0.12,
      endRadius: 0.12,
      curvature: 0,
      blendScale: 0.35,
      color: white,
      boneA: 0,
    },
    {
      kind: 'capsule',
      a: [0, 0.085, 0.48],
      b: [0, 0.075, 0.72],
      startRadius: 0.055,
      midRadius: 0.036,
      endRadius: 0.015,
      curvature: 0,
      blendScale: 0.2,
      color: white,
      boneA: 0,
    },
    {
      kind: 'capsule',
      a: [0, 0.02, -0.32],
      b: [-0.18, 0.05, -0.74],
      oval: [1.35, 0.32],
      startRadius: 0.07,
      midRadius: 0.08,
      endRadius: 0.032,
      curvature: 0,
      blendScale: 0.25,
      color: white,
      boneA: 0,
    },
    {
      kind: 'capsule',
      a: [0, 0.02, -0.32],
      b: [0.18, 0.05, -0.74],
      oval: [1.35, 0.32],
      startRadius: 0.07,
      midRadius: 0.08,
      endRadius: 0.032,
      curvature: 0,
      blendScale: 0.25,
      color: white,
      boneA: 0,
    },
  ];
  const geo = polygonizeSdfToGeometry(new SdfFieldEvaluator(prims, 0.055), 1, 22, false).geometry;
  geo.deleteAttribute('color');
  return geo;
}

function buildDragonflyBodyGeometry(): THREE.BufferGeometry {
  // Organic SDF dragonfly: compound-eye head (+Z) -> muscular thorax -> slender segmented abdomen (-Z)
  const headCol: [number, number, number] = [0.24, 0.3, 0.36];
  const thoraxCol: [number, number, number] = [0.88, 0.96, 1.0];
  const tailCol: [number, number, number] = [0.42, 0.56, 0.66];
  const prims: SdfPrimitive[] = [
    {
      kind: 'ellipsoid',
      a: [0, 0.015, 0.42],
      b: [0.09, 0.068, 0.075],
      startRadius: 0.075,
      midRadius: 0.075,
      endRadius: 0.075,
      curvature: 0,
      blendScale: 0.2,
      color: headCol,
      boneA: 0,
    },
    {
      kind: 'ellipsoid',
      a: [0, 0.02, 0.22],
      b: [0.096, 0.092, 0.135],
      startRadius: 0.095,
      midRadius: 0.095,
      endRadius: 0.095,
      curvature: 0,
      blendScale: 0.25,
      color: thoraxCol,
      boneA: 0,
    },
    {
      kind: 'capsule',
      a: [0, 0.005, 0.08],
      b: [0, -0.005, -0.88],
      startRadius: 0.052,
      midRadius: 0.032,
      endRadius: 0.022,
      curvature: 0,
      blendScale: 0.2,
      color: tailCol,
      boneA: 0,
    },
  ];
  return polygonizeSdfToGeometry(new SdfFieldEvaluator(prims, 0.04), 1, 24, false).geometry;
}

function buildButterflyBodyGeometry(): THREE.BufferGeometry {
  // Organic SDF velvety butterfly body + delicate clubbed antennae
  const darkVelvet: [number, number, number] = [0.24, 0.22, 0.26];
  const thoraxCol: [number, number, number] = [0.3, 0.27, 0.32];
  const prims: SdfPrimitive[] = [
    {
      kind: 'ellipsoid',
      a: [0, 0.02, 0.24],
      b: [0.046, 0.044, 0.05],
      startRadius: 0.045,
      midRadius: 0.045,
      endRadius: 0.045,
      curvature: 0,
      blendScale: 0.16,
      color: darkVelvet,
      boneA: 0,
    },
    {
      kind: 'ellipsoid',
      a: [0, 0.01, 0.08],
      b: [0.058, 0.056, 0.105],
      startRadius: 0.058,
      midRadius: 0.058,
      endRadius: 0.058,
      curvature: 0,
      blendScale: 0.2,
      color: thoraxCol,
      boneA: 0,
    },
    {
      kind: 'capsule',
      a: [0, 0.0, -0.02],
      b: [0, -0.01, -0.36],
      startRadius: 0.042,
      midRadius: 0.046,
      endRadius: 0.022,
      curvature: 0,
      blendScale: 0.18,
      color: darkVelvet,
      boneA: 0,
    },
  ];
  for (const side of [-1, 1] as const) {
    prims.push({
      kind: 'capsule',
      a: [side * 0.02, 0.045, 0.26],
      b: [side * 0.16, 0.2, 0.5],
      startRadius: 0.014,
      midRadius: 0.012,
      endRadius: 0.02,
      curvature: 0.04,
      blendScale: 0.1,
      color: darkVelvet,
      boneA: 0,
    });
  }
  return polygonizeSdfToGeometry(new SdfFieldEvaluator(prims, 0.035), 1, 22, false).geometry;
}

function buildFireflyBodyGeometry(): THREE.BufferGeometry {
  // Organic SDF firefly beetle: hooded pronotum -> elytra -> luminous golden-lime abdomen tip
  const darkHead: [number, number, number] = [0.24, 0.24, 0.28];
  const shellCol: [number, number, number] = [0.34, 0.28, 0.26];
  const lanternCol: [number, number, number] = [0.95, 1.0, 0.65];
  const prims: SdfPrimitive[] = [
    {
      kind: 'ellipsoid',
      a: [0, 0.012, 0.16],
      b: [0.068, 0.052, 0.085],
      startRadius: 0.06,
      midRadius: 0.06,
      endRadius: 0.06,
      curvature: 0,
      blendScale: 0.18,
      color: darkHead,
      boneA: 0,
    },
    {
      kind: 'capsule',
      a: [0, 0.01, 0.08],
      b: [0, 0.005, -0.14],
      oval: [1.1, 0.85],
      startRadius: 0.066,
      midRadius: 0.062,
      endRadius: 0.052,
      curvature: 0,
      blendScale: 0.18,
      color: shellCol,
      boneA: 0,
    },
    {
      kind: 'capsule',
      a: [0, 0.0, -0.14],
      b: [0, -0.006, -0.29],
      startRadius: 0.052,
      midRadius: 0.044,
      endRadius: 0.026,
      curvature: 0,
      blendScale: 0.14,
      color: lanternCol,
      boneA: 0,
    },
  ];
  return polygonizeSdfToGeometry(new SdfFieldEvaluator(prims, 0.032), 1, 22, false).geometry;
}

function buildBeeBodyGeometry(): THREE.BufferGeometry {
  // Organic SDF plump honeybee / hoverfly: compact head (+Z) -> fuzzy thorax -> striped rounded abdomen (-Z)
  const headCol: [number, number, number] = [0.16, 0.14, 0.14];
  const thoraxCol: [number, number, number] = [0.92, 0.68, 0.12];
  const bandCol: [number, number, number] = [0.18, 0.14, 0.12];
  const prims: SdfPrimitive[] = [
    {
      kind: 'ellipsoid',
      a: [0, 0.015, 0.16],
      b: [0.078, 0.068, 0.065],
      startRadius: 0.07,
      midRadius: 0.07,
      endRadius: 0.07,
      curvature: 0,
      blendScale: 0.2,
      color: headCol,
      boneA: 0,
    },
    {
      kind: 'ellipsoid',
      a: [0, 0.02, 0.03],
      b: [0.105, 0.095, 0.095],
      startRadius: 0.095,
      midRadius: 0.095,
      endRadius: 0.095,
      curvature: 0,
      blendScale: 0.25,
      color: thoraxCol,
      boneA: 0,
    },
    {
      kind: 'capsule',
      a: [0, 0.0, -0.07],
      b: [0, -0.015, -0.28],
      oval: [1.05, 0.96],
      startRadius: 0.1,
      midRadius: 0.115,
      endRadius: 0.032,
      curvature: -0.02,
      blendScale: 0.22,
      color: bandCol,
      boneA: 0,
    },
  ];
  return polygonizeSdfToGeometry(new SdfFieldEvaluator(prims, 0.034), 1, 20, false).geometry;
}

function buildButterflyRightWingGeometry(): THREE.BufferGeometry {
  // Two-lobed butterfly forewing (+Z) + scalloped hindwing (-Z) extending along +X, vertex-colored veins/margins
  const ws = new THREE.Shape();
  ws.moveTo(0, 0.16);
  ws.bezierCurveTo(0.22, 0.56, 0.76, 0.78, 1.08, 0.56); // graceful curved forewing costa -> apex
  ws.bezierCurveTo(1.2, 0.36, 1.0, 0.12, 0.66, -0.02); // outer forewing margin -> cleft
  ws.bezierCurveTo(0.92, -0.14, 0.94, -0.44, 0.68, -0.62); // rounded hindwing sweep
  ws.bezierCurveTo(0.46, -0.74, 0.24, -0.58, 0.08, -0.34); // inner margin -> scalloped tail notch
  ws.quadraticCurveTo(0.02, -0.2, 0, -0.14);
  ws.closePath();

  const geo = new THREE.ShapeGeometry(ws, 7);
  geo.rotateX(Math.PI / 2); // XY (+Y forward) -> XZ (-Y becomes +Z? Wait: rotateX(+PI/2) maps +Y -> +Z!)
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const cols = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    // Natural delicate membrane camber (arch gently upwards mid-span, slight downward feather at tip)
    const spanT = Math.min(1, Math.max(0, x / 1.15));
    const camber = Math.sin(spanT * Math.PI) * 0.065 + (z < -0.3 ? -0.03 : 0);
    pos.setY(i, camber);

    // Painterly wing venation & dark margin border multiplied seamlessly with instanceColor
    const radial = Math.hypot(x * 0.85, z);
    const isOuterMargin = radial > 0.86 || spanT > 0.84;
    const vein = Math.pow(Math.max(0, Math.sin((z / Math.max(0.18, x + 0.15)) * 12.0)), 6) * 0.24;
    const shade = isOuterMargin ? 0.32 : Math.max(0.45, 1.06 - spanT * 0.22 - vein);
    cols[i * 3] = shade;
    cols[i * 3 + 1] = shade;
    cols[i * 3 + 2] = Math.min(1, shade * (isOuterMargin ? 1.05 : 0.98));
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  return geo;
}

function buildDragonflyRightWingGeometry(): THREE.BufferGeometry {
  // Paired Forewing + Hindwing slender iridescent dragonfly wings extending cleanly along +X
  const fore = new THREE.Shape();
  fore.moveTo(0, 0.15);
  fore.bezierCurveTo(0.36, 0.25, 0.86, 0.26, 1.18, 0.17);
  fore.bezierCurveTo(1.24, 0.13, 1.15, 0.05, 0.78, 0.03);
  fore.bezierCurveTo(0.42, 0.01, 0.16, 0.06, 0, 0.09);
  fore.closePath();

  const hind = new THREE.Shape();
  hind.moveTo(0, 0.04);
  hind.bezierCurveTo(0.32, 0.06, 0.8, -0.02, 1.08, -0.08);
  hind.bezierCurveTo(1.13, -0.14, 0.92, -0.25, 0.56, -0.22);
  hind.bezierCurveTo(0.24, -0.19, 0.08, -0.08, 0, -0.03);
  hind.closePath();

  const foreGeo = new THREE.ShapeGeometry(fore, 5);
  foreGeo.rotateX(Math.PI / 2);
  const hindGeo = new THREE.ShapeGeometry(hind, 5);
  hindGeo.rotateX(Math.PI / 2);

  // Merge non-indexed fore & hind wings with slight dihedral angle & delicate iridescent/stigma vertex color
  const g1 = foreGeo.index ? foreGeo.toNonIndexed() : foreGeo;
  const g2 = hindGeo.index ? hindGeo.toNonIndexed() : hindGeo;
  foreGeo.dispose();
  hindGeo.dispose();

  const p1 = g1.attributes.position as THREE.BufferAttribute;
  const p2 = g2.attributes.position as THREE.BufferAttribute;
  const totalV = p1.count + p2.count;
  const posArr = new Float32Array(totalV * 3);
  const colArr = new Float32Array(totalV * 3);

  const writeWing = (src: THREE.BufferAttribute, offset: number, yLift: number, tiltZ: number) => {
    for (let i = 0; i < src.count; i++) {
      const x = src.getX(i);
      const z = src.getZ(i);
      const spanT = Math.min(1, x / 1.2);
      const y = yLift + x * tiltZ + Math.sin(spanT * Math.PI) * 0.025;
      const vi = offset + i;
      posArr[vi * 3] = x;
      posArr[vi * 3 + 1] = y;
      posArr[vi * 3 + 2] = z;

      // Subtle dark pterostigma cell near outer leading edge, luminous iridescent sheen inland
      const isPtero = x > 0.86 && x < 1.06 && z > 0.09;
      const sheen = isPtero ? 0.36 : 0.88 + spanT * 0.16;
      colArr[vi * 3] = sheen * (isPtero ? 0.9 : 0.94);
      colArr[vi * 3 + 1] = sheen;
      colArr[vi * 3 + 2] = sheen * 1.06;
    }
  };

  writeWing(p1, 0, 0.02, 0.045);
  writeWing(p2, p1.count, -0.01, -0.03);
  g1.dispose();
  g2.dispose();

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  geo.computeVertexNormals();
  return geo;
}

export class FxEmitterRuntime {
  public readonly group: THREE.Group;
  private readonly fxRoot: THREE.Group;
  private readonly beacon: THREE.Group | null;
  private config: FxEmitterConfig;
  private readonly isEditor: boolean;
  private elapsed = 0;
  private spawnAccum = 0;
  private burstTimer = 0;
  private paused = false;

  // Pool A: Instanced billboard shader particles (Classic, Splash, Rain, Snow, Fog)
  private billboardMesh: THREE.Mesh | null = null;
  private billboardMat: MeshBasicNodeMaterial | null = null;
  private billboardEmissiveUniform: { value: number } | null = null;
  private aOffset: THREE.InstancedBufferAttribute | null = null;
  private aScale: THREE.InstancedBufferAttribute | null = null;
  private aColor: THREE.InstancedBufferAttribute | null = null;
  private aRoll: THREE.InstancedBufferAttribute | null = null;
  private aVel: THREE.InstancedBufferAttribute | null = null;
  private particles: ClassicParticle[] = [];

  // Pool B: Instanced 3D Custom-Object particles (Falling Leaves)
  private leafMesh: THREE.InstancedMesh | null = null;
  private leafCustomMatCloned = false;
  private leafParticles: LeafParticle[] = [];
  private loadedCustomAssetId: string | undefined = undefined;

  // Pool C: Dynamic fractal mitered TSL plasma lightning ribbons + terminal flares
  private lightningRibbonMesh: THREE.Mesh | null = null;
  private lightningRibbonPos: Float32Array | null = null;
  private lightningRibbonUv: Float32Array | null = null;
  private lightningMatHandle: LightningMaterialHandle | null = null;
  private lightningOriginFlare: THREE.Mesh | null = null;
  private lightningTargetFlare: THREE.Mesh | null = null;
  private lightningLight: THREE.PointLight | null = null;
  private lightningFlickerTimer = 0;
  private lightningFlashIntensity = 1;
  private lightningRestrikeCount = 0;
  private lightningRestrikeTimer = 0;
  // Each chain is an ordered array of [x, y, z, widthScale, vCoord, branchWeight]
  private lightningChains: [number, number, number, number, number, number][][] = [];

  // Pool D: Living Critter Swarms & Birds (body + mirrored left/right flapping wings + optional glow)
  private critterBodyMesh: THREE.InstancedMesh | null = null;
  private critterLeftWingMesh: THREE.InstancedMesh | null = null;
  private critterRightWingMesh: THREE.InstancedMesh | null = null;
  private critterGlowMesh: THREE.Mesh | null = null;
  private critterGlowOffset: THREE.InstancedBufferAttribute | null = null;
  private critterGlowScale: THREE.InstancedBufferAttribute | null = null;
  private critterGlowColor: THREE.InstancedBufferAttribute | null = null;
  private critters: CritterAgent[] = [];
  private flockDirProgress = 0;

  // Pool E: Procedural TSL Arcane, Portal & Spell Ability VFX
  private arcaneController: ArcaneVfxController | null = null;

  private activeMode: 'billboard' | 'customMesh' | 'lightning' | 'critter' | 'arcane' = 'billboard';
  private activeCap = 0;

  constructor(config: FxEmitterConfig, entityId: string, isEditor: boolean) {
    this.config = { ...config, targetOffset: [...config.targetOffset] as [number, number, number] };
    this.isEditor = isEditor;
    this.group = new THREE.Group();
    this.group.userData.entityId = entityId;
    this.group.userData.isFxEmitter = true;

    this.fxRoot = new THREE.Group();
    this.fxRoot.position.set(
      config.offsetX ?? 0,
      config.elevationY ?? 0.3,
      config.offsetZ ?? 0
    );
    this.group.add(this.fxRoot);

    if (isEditor) {
      const meta = getFxPresetMeta(config.preset);
      this.beacon = buildEditorBeacon(meta.accentHex);
      this.group.add(this.beacon);
    } else {
      this.beacon = null;
    }

    this.rebuildPools();
  }

  public getConfig(): Readonly<FxEmitterConfig> {
    return this.config;
  }

  public setPaused(p: boolean): void {
    this.paused = p;
  }

  public resetTimeline(): void {
    this.elapsed = 0;
    this.spawnAccum = 0;
    this.burstTimer = 0;
  }

  public isWithinEmissionWindow(): boolean {
    const delay = Math.max(0, this.config.startDelay ?? 0);
    if (this.elapsed < delay) return false;
    const activeDur = Math.max(0, this.config.emitDuration ?? 0);
    if (activeDur <= 0.001) return true;
    const pause = Math.max(0, this.config.cyclePause ?? 0);
    const activeTime = this.elapsed - delay;
    if (pause <= 0.001) {
      return activeTime <= activeDur;
    }
    const cycleLen = activeDur + pause;
    return (activeTime % cycleLen) <= activeDur;
  }

  public updateConfig(next: FxEmitterConfig): void {
    const prev = this.config;
    const prevMode = getCategoryForPreset(prev.preset);
    const nextMode = getCategoryForPreset(next.preset);
    const capChanged = Math.max(4, Math.round(prev.maxParticles)) !== Math.max(4, Math.round(next.maxParticles));
    const critterCountChanged =
      nextMode === 'critter' &&
      Math.max(1, Math.round(prev.critterCount)) !== Math.max(1, Math.round(next.critterCount));
    const presetChanged = prev.preset !== next.preset;
    const customMeshChanged = prev.customMeshAssetId !== next.customMeshAssetId;
    const glowChanged = prev.glowEnabled !== next.glowEnabled;
    const colorChanged = prev.startColor !== next.startColor || prev.endColor !== next.endColor;

    const arcaneGeomChanged =
      nextMode === 'arcane' &&
      (Math.abs((prev.areaRadius || 2) - (next.areaRadius || 2)) > 0.01 ||
        Math.abs((prev.areaHeight || 3) - (next.areaHeight || 3)) > 0.01);

    this.config = { ...next, targetOffset: [...next.targetOffset] as [number, number, number] };
    this.fxRoot.position.set(
      next.offsetX ?? 0,
      next.elevationY ?? 0,
      next.offsetZ ?? 0
    );

    if (
      prevMode !== nextMode ||
      capChanged ||
      critterCountChanged ||
      presetChanged ||
      customMeshChanged ||
      arcaneGeomChanged ||
      (nextMode === 'critter' && (glowChanged || colorChanged))
    ) {
      this.rebuildPools();
      return;
    }

    // Live uniform updates without rebuilding pools
    if (this.arcaneController) {
      this.arcaneController.syncUniformsFromConfig(next);
    }
    if (this.billboardEmissiveUniform) {
      this.billboardEmissiveUniform.value = 1 + Math.max(0, next.emissiveIntensity) * 0.65;
    }
    if (this.lightningMatHandle) {
      this.lightningMatHandle.startColorUniform.value.set(next.startColor);
      this.lightningMatHandle.endColorUniform.value.set(next.endColor);
      this.lightningMatHandle.emissiveUniform.value = 1.0 + Math.max(0, next.emissiveIntensity) * 0.75;
    }
    if (this.lightningLight) {
      this.lightningLight.color.set(next.startColor);
    }
  }

  public triggerBurst(): void {
    const cfg = this.config;
    if (this.activeMode === 'lightning') {
      this.regenerateLightningBolt();
      this.lightningFlashIntensity = 1.4;
      this.lightningFlickerTimer = 0;
      return;
    }
    if (this.activeMode === 'billboard') {
      const count =
        cfg.preset === 'waterSplash'
          ? Math.min(this.activeCap, Math.max(6, Math.round(cfg.burstCount)))
          : Math.min(this.activeCap, Math.max(10, Math.round(this.activeCap * 0.45)));
      for (let i = 0; i < count; i++) {
        this.spawnClassicParticle(true);
      }
      return;
    }
    if (this.activeMode === 'customMesh') {
      const count = Math.min(this.activeCap, 16);
      for (let i = 0; i < count; i++) {
        this.spawnLeafParticle(true);
      }
      return;
    }
    if (this.activeMode === 'arcane') {
      this.arcaneController?.triggerBurst();
      return;
    }
    if (this.activeMode === 'critter') {
      // Excite swarm outward briefly on burst
      for (let i = 0; i < this.critters.length; i++) {
        const a = this.critters[i];
        a.vx += (Math.random() - 0.5) * cfg.moveSpeed * 2.4;
        a.vy += Math.random() * cfg.moveSpeed * 1.4;
        a.vz += (Math.random() - 0.5) * cfg.moveSpeed * 2.4;
      }
    }
  }

  private clearPools(): void {
    if (this.arcaneController) {
      this.arcaneController.dispose();
      this.arcaneController = null;
    }

    while (this.fxRoot.children.length > 0) {
      const ch = this.fxRoot.children[0];
      this.fxRoot.remove(ch);
      ch.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry && !isSharedCustomShapeGeo(mesh.geometry)) {
          mesh.geometry.dispose();
        }
        if (mesh.material) {
          if (Array.isArray(mesh.material)) {
            mesh.material.forEach((m) => m.dispose());
          } else {
            mesh.material.dispose();
          }
        }
      });
    }
    this.billboardMesh = null;
    this.billboardMat = null;
    this.aOffset = null;
    this.aScale = null;
    this.aColor = null;
    this.aRoll = null;
    this.aVel = null;
    this.particles = [];

    this.leafMesh = null;
    this.leafParticles = [];
    this.leafCustomMatCloned = false;

    this.lightningRibbonMesh = null;
    this.lightningRibbonPos = null;
    this.lightningRibbonUv = null;
    this.lightningMatHandle = null;
    this.lightningOriginFlare = null;
    this.lightningTargetFlare = null;
    this.lightningLight = null;
    this.lightningChains = [];

    this.critterBodyMesh = null;
    this.critterLeftWingMesh = null;
    this.critterRightWingMesh = null;
    this.critterGlowMesh = null;
    this.critterGlowOffset = null;
    this.critterGlowScale = null;
    this.critterGlowColor = null;
    this.critters = [];
  }

  private rebuildPools(): void {
    this.clearPools();
    const cfg = this.config;
    const mode = getCategoryForPreset(cfg.preset);
    this.activeMode = mode;
    this.activeCap = Math.max(4, Math.min(260, Math.round(cfg.maxParticles || 64)));
    this.spawnAccum = 0;
    this.burstTimer = 0;

    if (mode === 'billboard') {
      this.initBillboardPool();
    } else if (mode === 'customMesh') {
      this.initCustomMeshPool();
    } else if (mode === 'lightning') {
      this.initLightningPool();
    } else if (mode === 'arcane') {
      this.arcaneController = new ArcaneVfxController(cfg);
      this.fxRoot.add(this.arcaneController.root);
    } else {
      this.initCritterPool();
    }
  }

  private initBillboardPool(): void {
    const cfg = this.config;
    const cap = this.activeCap;
    const baseQuad = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = baseQuad.index;
    geo.attributes.position = baseQuad.attributes.position;
    geo.attributes.uv = baseQuad.attributes.uv;
    baseQuad.dispose();
    geo.instanceCount = cap;

    const offsets = new Float32Array(cap * 3);
    const scales = new Float32Array(cap * 2);
    const colors = new Float32Array(cap * 4);
    const rolls = new Float32Array(cap);
    const vels = new Float32Array(cap * 3);

    this.aOffset = new THREE.InstancedBufferAttribute(offsets, 3);
    this.aScale = new THREE.InstancedBufferAttribute(scales, 2);
    this.aColor = new THREE.InstancedBufferAttribute(colors, 4);
    this.aRoll = new THREE.InstancedBufferAttribute(rolls, 1);
    this.aVel = new THREE.InstancedBufferAttribute(vels, 3);

    geo.setAttribute('aOffset', this.aOffset);
    geo.setAttribute('aScale', this.aScale);
    geo.setAttribute('aColor', this.aColor);
    geo.setAttribute('aRoll', this.aRoll);
    geo.setAttribute('aVel', this.aVel);

    const stretch = stretchForPreset(cfg.preset);
    const handle = createBillboardShaderMaterial(
      spriteForPreset(cfg.preset),
      isAdditivePreset(cfg.preset),
      stretch,
      cfg.emissiveIntensity
    );
    this.billboardMat = handle.material;
    this.billboardEmissiveUniform = handle.emissiveBoostUniform;

    const mesh = new THREE.Mesh(geo, handle.material);
    mesh.frustumCulled = false;
    mesh.renderOrder = cfg.preset === 'fog' || cfg.preset === 'clouds' ? 4 : 8;
    this.billboardMesh = mesh;
    this.fxRoot.add(mesh);

    // Attach 3D crossed-ribbon volumetric TSL fire core for stationary fire emitters
    if (cfg.preset === 'fire') {
      const fireCoreGroup = buildVolumetricFireCoreGroup(cfg);
      this.fxRoot.add(fireCoreGroup);
    }

    this.particles = [];
    for (let i = 0; i < cap; i++) {
      this.particles.push({
        alive: false,
        age: 0,
        life: 1,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        roll: 0,
        rollSpeed: 0,
        seed: Math.random() * 100,
        sizeMul: 0.75 + Math.random() * 0.5,
      });
    }

    // Pre-warm weather volumes (rain, snow, fog, clouds, starfield) & splash so they appear right away
    if (
      cfg.preset === 'rain' ||
      cfg.preset === 'snow' ||
      cfg.preset === 'fog' ||
      cfg.preset === 'clouds' ||
      cfg.preset === 'starfield'
    ) {
      const targetCount = Math.min(cap, Math.max(4, Math.round(cfg.density)));
      for (let i = 0; i < targetCount; i++) {
        this.spawnWeatherParticle(this.particles[i], true);
      }
    } else if (cfg.preset === 'waterSplash' || cfg.preset === 'bloodMagicHit') {
      const count = Math.min(cap, Math.max(8, Math.round(cfg.burstCount)));
      for (let i = 0; i < count; i++) {
        this.spawnClassicParticle(true);
      }
    } else if ((cfg.startDelay ?? 0) <= 0.01) {
      // Pre-seed a few classic particles mid-life so editor shows FX immediately
      const prewarm = Math.min(cap, Math.max(6, Math.round(cfg.spawnRate * cfg.lifetime * 0.4)));
      for (let i = 0; i < prewarm; i++) {
        const p = this.spawnClassicParticle(false);
        if (p) {
          const frac = Math.random() * 0.75;
          p.age = p.life * frac;
          p.x += p.vx * p.age;
          p.y += p.vy * p.age + 0.5 * cfg.gravity * p.age * p.age;
          p.z += p.vz * p.age;
        }
      }
    }
  }

  private initCustomMeshPool(): void {
    const cfg = this.config;
    const cap = this.activeCap;
    this.loadedCustomAssetId = cfg.customMeshAssetId;

    let meshGeo: THREE.BufferGeometry = getCustomShapeGeometryForPreset(cfg.preset);
    const isIceShard = cfg.preset === 'iceShards';
    let meshMat: THREE.Material = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      roughness: isIceShard ? 0.15 : 0.68,
      metalness: isIceShard ? 0.25 : 0.05,
      emissive: isIceShard ? '#0EA5E9' : '#000000',
      emissiveIntensity: isIceShard ? 0.45 : 0,
      transparent: isIceShard,
      opacity: isIceShard ? 0.88 : 1.0,
      side: THREE.DoubleSide,
    });
    let useInstanceColors = true;

    if (cfg.customMeshAssetId) {
      const cached = getCachedAssetSync(cfg.customMeshAssetId);
      if (cached) {
        let firstMesh: THREE.Mesh | null = null;
        cached.scene.traverse((obj) => {
          if (!firstMesh && (obj as THREE.Mesh).isMesh) {
            firstMesh = obj as THREE.Mesh;
          }
        });
        if (firstMesh) {
          const fm = firstMesh as THREE.Mesh;
          const clonedGeo = fm.geometry.clone();
          clonedGeo.computeBoundingBox();
          const bb = clonedGeo.boundingBox;
          if (bb) {
            const sz = new THREE.Vector3();
            const cen = new THREE.Vector3();
            bb.getSize(sz);
            bb.getCenter(cen);
            const maxDim = Math.max(sz.x, sz.y, sz.z, 0.001);
            clonedGeo.translate(-cen.x, -cen.y, -cen.z);
            clonedGeo.scale(1 / maxDim, 1 / maxDim, 1 / maxDim);
          }
          meshGeo = clonedGeo;
          const srcMat = Array.isArray(fm.material) ? fm.material[0] : fm.material;
          if (srcMat) {
            meshMat = srcMat.clone();
            this.leafCustomMatCloned = true;
            useInstanceColors = false;
          }
        }
      } else {
        void loadCustomAssetToCache(cfg.customMeshAssetId, 'prop');
      }
    }

    const inst = new THREE.InstancedMesh(meshGeo, meshMat, cap);
    inst.frustumCulled = false;
    inst.castShadow = false;
    inst.receiveShadow = false;

    _colStart.set(cfg.startColor);
    _colEnd.set(cfg.endColor);

    this.leafParticles = [];
    for (let i = 0; i < cap; i++) {
      this.leafParticles.push({
        alive: false,
        age: 0,
        life: cfg.lifetime,
        x: 0,
        y: 0,
        z: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        vrx: 0,
        vry: 0,
        vrz: 0,
        scale: 1,
        seed: Math.random() * 100,
        colorMix: Math.random(),
      });
      _mat4.makeScale(0, 0, 0);
      inst.setMatrixAt(i, _mat4);
      if (useInstanceColors) {
        _colMix.copy(_colStart).lerp(_colEnd, Math.random());
        inst.setColorAt(i, _colMix);
      }
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;

    this.leafMesh = inst;
    this.fxRoot.add(inst);

    // Pre-seed leaves across the drop volume
    const prewarm = Math.min(cap, Math.max(6, Math.round(cfg.spawnRate * cfg.lifetime * 0.45)));
    for (let i = 0; i < prewarm; i++) {
      const lp = this.spawnLeafParticle(false);
      if (lp) {
        lp.age = lp.life * Math.random() * 0.8;
        lp.y -= cfg.fallSpeed * lp.age;
      }
    }
  }

  private initLightningPool(): void {
    const cfg = this.config;
    const maxSegs = 256; // 32 primary fractal trunk + 24 secondary plasma strand + up to 200 forked branch segments
    const vertsPerSeg = 6; // 2 mitered triangles per ribbon segment

    const ribbonPos = new Float32Array(maxSegs * vertsPerSeg * 3);
    const ribbonUv = new Float32Array(maxSegs * vertsPerSeg * 3);
    this.lightningRibbonPos = ribbonPos;
    this.lightningRibbonUv = ribbonUv;

    const ribbonGeo = new THREE.BufferGeometry();
    ribbonGeo.setAttribute('position', new THREE.BufferAttribute(ribbonPos, 3));
    ribbonGeo.setAttribute('aRibbonUv', new THREE.BufferAttribute(ribbonUv, 3));

    const matHandle = createLightningPlasmaRibbonMaterial(
      cfg.startColor,
      cfg.endColor,
      cfg.emissiveIntensity
    );
    this.lightningMatHandle = matHandle;

    const ribbonMesh = new THREE.Mesh(ribbonGeo, matHandle.material);
    ribbonMesh.frustumCulled = false;
    ribbonMesh.renderOrder = 11;
    this.lightningRibbonMesh = ribbonMesh;

    // Origin & terminal radial plasma discharge flare billboards
    const flareMat = createLightningTerminalFlareMaterial(
      matHandle.startColorUniform,
      matHandle.flashUniform,
      matHandle.emissiveUniform
    );
    const flareSz = Math.max(0.45, cfg.boltThickness * 4.2);
    const flareGeo = new THREE.PlaneGeometry(flareSz, flareSz);

    const originFlare = new THREE.Mesh(flareGeo, flareMat);
    originFlare.renderOrder = 12;
    originFlare.frustumCulled = false;
    this.lightningOriginFlare = originFlare;

    const targetFlare = new THREE.Mesh(flareGeo.clone(), flareMat);
    targetFlare.renderOrder = 12;
    targetFlare.frustumCulled = false;
    this.lightningTargetFlare = targetFlare;

    const light = new THREE.PointLight(cfg.startColor, 0, 14, 1.8);
    light.position.set(0, 1.4, 0);
    this.lightningLight = light;

    this.fxRoot.add(ribbonMesh, originFlare, targetFlare, light);

    this.regenerateLightningBolt();
  }

  private initCritterPool(): void {
    const cfg = this.config;
    const cap = Math.min(this.activeCap, Math.max(1, Math.round(cfg.critterCount)));
    const preset = cfg.preset;
    const isBird = preset === 'birds';
    const isDragonfly = preset === 'dragonflies';
    const isFirefly = preset === 'fireflies';
    const isBeeOrFly = preset === 'bees' || preset === 'beesHive' || preset === 'beesChasing' || preset === 'flies';
    const isBroadWing = preset === 'butterflies' || preset === 'moths';
    const hasVertexColorBody = isDragonfly || isBroadWing || isFirefly || isBeeOrFly;
    const hasVertexColorWing = isDragonfly || isBroadWing;

    // Body geometry (faces +Z)
    const bodyGeo = isBird
      ? buildSculptedBirdBodyGeometry()
      : isDragonfly
      ? buildDragonflyBodyGeometry()
      : isBeeOrFly
      ? buildBeeBodyGeometry()
      : isBroadWing
      ? buildButterflyBodyGeometry()
      : isFirefly
      ? buildFireflyBodyGeometry()
      : buildButterflyBodyGeometry();

    const bodyMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      vertexColors: hasVertexColorBody,
      emissive: cfg.glowEnabled ? cfg.startColor : '#000000',
      emissiveIntensity: cfg.glowEnabled ? (isFirefly ? 0.5 : Math.max(0.8, cfg.emissiveIntensity)) : 0,
      roughness: isBroadWing ? 0.98 : isDragonfly ? 0.28 : isBird ? 0.62 : 0.58,
      metalness: isBroadWing ? 0.0 : isDragonfly ? 0.42 : 0.06,
      envMapIntensity: isBroadWing ? 0.0 : 1.0,
      side: isBird || isBroadWing ? THREE.DoubleSide : THREE.FrontSide,
    });
    const bodyMesh = new THREE.InstancedMesh(bodyGeo, bodyMat, cap);
    bodyMesh.frustumCulled = false;

    // Right wing geometry (extends outward along +X, leading edge toward +Z, hinges cleanly along x = 0)
    let rightWingGeo: THREE.BufferGeometry;
    if (isBird) {
      // Swept feathered avian wing
      const ws = new THREE.Shape();
      ws.moveTo(0, 0.24);
      ws.quadraticCurveTo(0.52, 0.34, 1.15, 0.06);
      ws.quadraticCurveTo(1.55, -0.14, 1.75, -0.34);
      ws.quadraticCurveTo(1.22, -0.36, 0.82, -0.26);
      ws.quadraticCurveTo(0.42, -0.22, 0, -0.24);
      ws.closePath();
      rightWingGeo = new THREE.ShapeGeometry(ws, 5);
      rightWingGeo.rotateX(Math.PI / 2);
    } else if (isDragonfly) {
      rightWingGeo = buildDragonflyRightWingGeometry();
    } else if (isBroadWing) {
      rightWingGeo = buildButterflyRightWingGeometry();
    } else {
      // Delicate gossamer hindwing for fireflies / bees / flies
      const ws = new THREE.Shape();
      ws.moveTo(0, 0.04);
      ws.quadraticCurveTo(0.28, 0.16, 0.56, 0.03);
      ws.quadraticCurveTo(0.36, -0.12, 0, -0.04);
      ws.closePath();
      rightWingGeo = new THREE.ShapeGeometry(ws, 3);
      rightWingGeo.rotateX(Math.PI / 2);
    }

    // True mirrored left wing geometry (extends along -X, leading edge STILL toward +Z!)
    const leftWingGeo = mirrorGeometryX(rightWingGeo);

    const wingMatL = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      vertexColors: hasVertexColorWing,
      emissive: cfg.glowEnabled && !isFirefly ? cfg.endColor : isDragonfly ? cfg.endColor : '#000000',
      emissiveIntensity: cfg.glowEnabled && !isFirefly ? 0.45 : isDragonfly ? 0.14 : 0,
      roughness: isBroadWing ? 0.99 : isDragonfly ? 0.16 : isBird ? 0.65 : 0.55,
      metalness: isBroadWing ? 0.0 : isDragonfly ? 0.32 : 0.02,
      envMapIntensity: isBroadWing ? 0.0 : 1.0,
      transparent: !isBird,
      opacity: isBroadWing ? 0.95 : isBird ? 0.96 : isDragonfly ? 0.62 : isFirefly ? 0.18 : 0.54,
      side: THREE.DoubleSide,
      depthWrite: isBroadWing || isBird,
    });
    const wingMatR = wingMatL.clone();

    const leftWingMesh = new THREE.InstancedMesh(leftWingGeo, wingMatL, cap);
    const rightWingMesh = new THREE.InstancedMesh(rightWingGeo, wingMatR, cap);
    leftWingMesh.frustumCulled = false;
    rightWingMesh.frustumCulled = false;

    _colStart.set(cfg.startColor);
    _colEnd.set(cfg.endColor);

    this.flockDirProgress = 0;
    this.critters = [];
    const headingRad = THREE.MathUtils.degToRad(cfg.flightHeading ?? 40);
    const dirX = Math.cos(headingRad);
    const dirZ = Math.sin(headingRad);
    const rightX = -dirZ;
    const rightZ = dirX;

    for (let i = 0; i < cap; i++) {
      const ang = (i / Math.max(1, cap)) * Math.PI * 2 + Math.random() * 0.5;
      const rad = isBird
        ? (0.35 + Math.random() * 0.65) * cfg.roamRadius
        : Math.random() * cfg.roamRadius;
      const h = (Math.random() - 0.5) * Math.min(isBird ? 3.5 : 2.6, cfg.roamRadius * 0.65);
      const mix = Math.random();

      let sx = Math.cos(ang) * rad;
      let sy = h;
      let sz = Math.sin(ang) * rad;
      let vx = (Math.random() - 0.5) * cfg.moveSpeed;
      let vy = (Math.random() - 0.5) * cfg.moveSpeed * 0.3;
      let vz = (Math.random() - 0.5) * cfg.moveSpeed;

      if (isBird && (cfg.flightPattern ?? 'flock') === 'vFormation') {
        const rank = Math.ceil(i / 2);
        const side = i === 0 ? 0 : i % 2 === 1 ? 1 : -1;
        const spacing = Math.max(1.3, cfg.critterSize * 3.1);
        sx = -dirX * rank * spacing * 0.95 + rightX * side * rank * spacing * 0.85;
        sz = -dirZ * rank * spacing * 0.95 + rightZ * side * rank * spacing * 0.85;
        sy = (Math.random() - 0.5) * 0.35;
        vx = dirX * cfg.moveSpeed;
        vy = 0;
        vz = dirZ * cfg.moveSpeed;
      } else if (isBird && (cfg.flightMode ?? 'random') === 'directional') {
        const spreadAlong = (Math.random() - 0.5) * cfg.roamRadius * 1.6;
        const spreadLat = (Math.random() - 0.5) * cfg.roamRadius * 0.9;
        sx = dirX * spreadAlong + rightX * spreadLat;
        sz = dirZ * spreadAlong + rightZ * spreadLat;
        vx = dirX * cfg.moveSpeed;
        vz = dirZ * cfg.moveSpeed;
      }

      this.critters.push({
        x: sx,
        y: sy,
        z: sz,
        vx,
        vy,
        vz,
        tx: (Math.random() - 0.5) * cfg.roamRadius * 1.4,
        ty: (Math.random() - 0.5) * Math.min(2.4, cfg.roamRadius * 0.7),
        tz: (Math.random() - 0.5) * cfg.roamRadius * 1.4,
        phase: Math.random() * Math.PI * 2,
        sizeMul: isBird ? 0.88 + Math.random() * 0.24 : 0.78 + Math.random() * 0.45,
        colorMix: mix,
        glowPhase: Math.random() * Math.PI * 2,
        wingPhase: Math.random() * Math.PI * 2,
        bankAngle: 0,
        glideTimer: 1.4 + Math.random() * 2.8,
        isGliding: false,
        birdState: 'flying',
        stateTimer: 0,
        landCooldown: 3.5 + Math.random() * 8.0,
        landX: (Math.random() - 0.5) * cfg.roamRadius * 0.7,
        landZ: (Math.random() - 0.5) * cfg.roamRadius * 0.7,
        orbitAngle: ang,
        orbitAlt: (Math.random() - 0.5) * 1.8,
        headingYaw: Math.atan2(vx, vz),
      });

      _colMix
        .copy(_colStart)
        .lerp(
          _colEnd,
          preset === 'bees' || preset === 'beesHive' || preset === 'beesChasing'
            ? i % 2 === 0
              ? 0.05
              : 0.2
            : isBird
            ? mix * 0.32
            : isDragonfly
            ? mix * 0.45
            : isFirefly
            ? mix * 0.35
            : mix * 0.5
        );
      bodyMesh.setColorAt(i, _colMix);

      if (preset === 'butterflies') {
        const bPalette = ['#F97316', '#38BDF8', '#F472B6', '#FACC15', '#A78BFA', '#FB7185'];
        _colMix.set(bPalette[i % bPalette.length]).lerp(_colStart, 0.25 + mix * 0.25);
      } else {
        _colMix
          .copy(_colStart)
          .lerp(_colEnd, isBroadWing ? mix : isDragonfly ? 0.55 + mix * 0.4 : isBird ? 0.45 + mix * 0.45 : 0.75);
      }
      leftWingMesh.setColorAt(i, _colMix);
      rightWingMesh.setColorAt(i, _colMix);
    }
    if (bodyMesh.instanceColor) bodyMesh.instanceColor.needsUpdate = true;
    if (leftWingMesh.instanceColor) leftWingMesh.instanceColor.needsUpdate = true;
    if (rightWingMesh.instanceColor) rightWingMesh.instanceColor.needsUpdate = true;

    this.critterBodyMesh = bodyMesh;
    this.critterLeftWingMesh = leftWingMesh;
    this.critterRightWingMesh = rightWingMesh;
    this.fxRoot.add(bodyMesh, leftWingMesh, rightWingMesh);

    if (cfg.glowEnabled) {
      const baseQuad = new THREE.PlaneGeometry(1, 1);
      const gGeo = new THREE.InstancedBufferGeometry();
      gGeo.index = baseQuad.index;
      gGeo.attributes.position = baseQuad.attributes.position;
      gGeo.attributes.uv = baseQuad.attributes.uv;
      baseQuad.dispose();
      gGeo.instanceCount = cap;

      this.critterGlowOffset = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
      this.critterGlowScale = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2);
      this.critterGlowColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
      const dummyRoll = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1);
      const dummyVel = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);

      gGeo.setAttribute('aOffset', this.critterGlowOffset);
      gGeo.setAttribute('aScale', this.critterGlowScale);
      gGeo.setAttribute('aColor', this.critterGlowColor);
      gGeo.setAttribute('aRoll', dummyRoll);
      gGeo.setAttribute('aVel', dummyVel);

      const gHandle = createBillboardShaderMaterial(
        isFirefly ? 'glow' : 'star',
        true,
        0,
        Math.max(1.2, cfg.emissiveIntensity)
      );
      const gMesh = new THREE.Mesh(gGeo, gHandle.material);
      gMesh.frustumCulled = false;
      gMesh.renderOrder = 9;
      this.critterGlowMesh = gMesh;
      this.fxRoot.add(gMesh);
    }
  }

  private spawnClassicParticle(isBurst: boolean): ClassicParticle | null {
    const cfg = this.config;
    let slot: ClassicParticle | null = null;
    for (let i = 0; i < this.particles.length; i++) {
      if (!this.particles[i].alive) {
        slot = this.particles[i];
        break;
      }
    }
    if (!slot) return null;

    const spreadRad = THREE.MathUtils.degToRad(Math.max(2, cfg.spreadAngle));
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.random() * spreadRad;
    const sinPhi = Math.sin(phi);
    const spd = cfg.speed * (0.65 + Math.random() * 0.7) * (isBurst && cfg.preset !== 'waterSplash' ? 1.25 : 1);

    const originR =
      cfg.preset === 'magic' || cfg.preset === 'magicSparkleDust' || cfg.preset === 'forestSpores'
        ? 0.58
        : cfg.preset === 'dust' || cfg.preset === 'horseGallopDust' || cfg.preset === 'walkingDust'
        ? 0.55
        : cfg.preset === 'whirlpool'
        ? Math.max(0.6, cfg.areaRadius || 2.2)
        : cfg.preset === 'waterfall'
        ? Math.max(0.4, cfg.areaRadius || 1.0)
        : cfg.preset === 'auroraWisps'
        ? 3.2
        : cfg.preset === 'shootingStars'
        ? 3.6
        : 0.16;
    slot.alive = true;
    slot.age = 0;
    slot.life = Math.max(0.18, cfg.lifetime * (0.72 + Math.random() * 0.56));
    const rPos = cfg.preset === 'whirlpool' ? (0.45 + Math.random() * 0.55) * originR : Math.random() * originR;
    slot.x = Math.cos(theta) * rPos;
    slot.y = cfg.preset === 'shootingStars' ? (Math.random() - 0.5) * 1.4 : Math.random() * 0.12;
    slot.z = Math.sin(theta) * rPos;

    if (cfg.preset === 'whirlpool') {
      // Tangential spiral velocity inward
      const tangX = -Math.sin(theta);
      const tangZ = Math.cos(theta);
      slot.vx = (tangX * 0.9 - Math.cos(theta) * 0.35) * spd;
      slot.vy = (Math.random() - 0.4) * spd * 0.18;
      slot.vz = (tangZ * 0.9 - Math.sin(theta) * 0.35) * spd;
    } else if (cfg.preset === 'healGlowRing') {
      slot.x = (Math.random() - 0.5) * 0.12;
      slot.y = 0.04;
      slot.z = (Math.random() - 0.5) * 0.12;
      slot.vx = 0;
      slot.vy = spd * (0.85 + Math.random() * 0.3);
      slot.vz = 0;
    } else {
      _emitConeLocal.set(
        Math.cos(theta) * sinPhi * spd,
        Math.cos(phi) * spd,
        Math.sin(theta) * sinPhi * spd
      );
      const pitchRad = THREE.MathUtils.degToRad(cfg.emitPitch ?? 0);
      const yawRad = THREE.MathUtils.degToRad(cfg.emitYaw ?? 0);
      if (Math.abs(pitchRad) > 0.001 || Math.abs(yawRad) > 0.001) {
        _aimEuler.set(pitchRad, yawRad, 0, 'YXZ');
        _aimQuat.setFromEuler(_aimEuler);
        _emitConeWorld.copy(_emitConeLocal).applyQuaternion(_aimQuat);
        slot.vx = _emitConeWorld.x;
        slot.vy = _emitConeWorld.y;
        slot.vz = _emitConeWorld.z;
      } else {
        slot.vx = _emitConeLocal.x;
        slot.vy = _emitConeLocal.y;
        slot.vz = _emitConeLocal.z;
      }
    }

    slot.roll = Math.random() * Math.PI * 2;
    slot.rollSpeed =
      cfg.preset === 'smoke' ||
      cfg.preset === 'dust' ||
      cfg.preset === 'coffeeSteam' ||
      cfg.preset === 'poisonBadSmellCloud' ||
      cfg.preset === 'horseGallopDust' ||
      cfg.preset === 'walkingDust'
        ? (Math.random() - 0.5) * 0.85
        : (Math.random() - 0.5) * 2.2;
    slot.seed = Math.random() * 100;
    slot.sizeMul = 0.72 + Math.random() * 0.58;
    return slot;
  }

  private spawnWeatherParticle(slot: ClassicParticle, randomHeight: boolean): void {
    const cfg = this.config;
    const r = Math.sqrt(Math.random()) * Math.max(0.8, cfg.areaRadius);
    const a = Math.random() * Math.PI * 2;
    const h = Math.max(1.2, cfg.areaHeight);
    const windRad = THREE.MathUtils.degToRad(cfg.windAngle);
    const wx = Math.cos(windRad) * cfg.windDrift;
    const wz = Math.sin(windRad) * cfg.windDrift;

    slot.alive = true;
    slot.age = randomHeight ? Math.random() * 4 : 0;
    slot.life =
      cfg.preset === 'fog' || cfg.preset === 'clouds'
        ? 7 + Math.random() * 5
        : cfg.preset === 'starfield'
        ? 3.5 + Math.random() * 3.5
        : 4 + Math.random() * 3;
    slot.x = Math.cos(a) * r;
    slot.z = Math.sin(a) * r;
    slot.y =
      randomHeight || cfg.preset === 'fog' || cfg.preset === 'clouds' || cfg.preset === 'starfield'
        ? Math.random() * h
        : h;
    slot.vx = wx + (Math.random() - 0.5) * (cfg.preset === 'starfield' ? 0.04 : 0.25);
    slot.vy =
      cfg.preset === 'fog' || cfg.preset === 'clouds' || cfg.preset === 'starfield'
        ? (Math.random() - 0.5) * 0.05
        : -Math.max(0.2, cfg.fallSpeed) * (0.8 + Math.random() * 0.4);
    slot.vz = wz + (Math.random() - 0.5) * (cfg.preset === 'starfield' ? 0.04 : 0.25);
    slot.roll = Math.random() * Math.PI * 2;
    slot.rollSpeed =
      cfg.preset === 'fog' || cfg.preset === 'clouds'
        ? (Math.random() - 0.5) * 0.1
        : (Math.random() - 0.5) * 1.1;
    slot.seed = Math.random() * 100;
    slot.sizeMul = 0.75 + Math.random() * 0.5;
  }

  private spawnLeafParticle(isBurst: boolean): LeafParticle | null {
    const cfg = this.config;
    let slot: LeafParticle | null = null;
    for (let i = 0; i < this.leafParticles.length; i++) {
      if (!this.leafParticles[i].alive) {
        slot = this.leafParticles[i];
        break;
      }
    }
    if (!slot) return null;

    const r = Math.sqrt(Math.random()) * Math.max(0.6, cfg.areaRadius || 4.0);
    const a = Math.random() * Math.PI * 2;
    slot.alive = true;
    slot.age = 0;
    slot.life = Math.max(0.8, cfg.lifetime * (0.75 + Math.random() * 0.5));
    slot.x = Math.cos(a) * r;
    slot.y = isBurst ? (Math.random() - 0.3) * 1.2 : Math.random() * 0.8;
    slot.z = Math.sin(a) * r;
    slot.rx = Math.random() * Math.PI * 2;
    slot.ry = Math.random() * Math.PI * 2;
    slot.rz = Math.random() * Math.PI * 2;
    slot.vrx = (Math.random() - 0.5) * cfg.tumbleSpeed * 2;
    slot.vry = (Math.random() - 0.5) * cfg.tumbleSpeed * 2;
    slot.vrz = (Math.random() - 0.5) * cfg.tumbleSpeed * 2;
    const v = Math.max(0, Math.min(0.85, cfg.scaleVariation));
    slot.scale = Math.max(0.08, cfg.startSize * (1 - v * 0.5 + Math.random() * v));
    slot.seed = Math.random() * 100;
    slot.colorMix = Math.random();
    return slot;
  }

  private regenerateLightningBolt(): void {
    const cfg = this.config;
    this.lightningChains.length = 0;

    // Direction & length
    const ox = cfg.targetOffset[0];
    const oy = cfg.targetOffset[1];
    const oz = cfg.targetOffset[2];
    const rawLen = Math.hypot(ox, oy, oz);
    const scale = rawLen > 0.05 ? cfg.boltLength / rawLen : 1;
    const ex = rawLen > 0.05 ? ox * scale : 0;
    const ey = rawLen > 0.05 ? oy * scale : cfg.boltLength;
    const ez = rawLen > 0.05 ? oz * scale : 0;

    const baseDisplacement = Math.max(0.06, cfg.jitterAmount) * (cfg.boltLength * 0.22);

    // Helper: recursive midpoint displacement between two 3D points
    const buildFractalPolyline = (
      x0: number,
      y0: number,
      z0: number,
      x1: number,
      y1: number,
      z1: number,
      generations: number,
      dispScale: number,
      startWidth: number,
      endWidth: number,
      branchWeight: number
    ): [number, number, number, number, number, number][] => {
      let pts: [number, number, number][] = [
        [x0, y0, z0],
        [x1, y1, z1],
      ];
      let curDisp = dispScale;
      for (let g = 0; g < generations; g++) {
        const nextPts: [number, number, number][] = [];
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i];
          const b = pts[i + 1];
          const mx = (a[0] + b[0]) * 0.5 + (Math.random() - 0.5) * 2.0 * curDisp;
          const my = (a[1] + b[1]) * 0.5 + (Math.random() - 0.5) * 1.4 * curDisp;
          const mz = (a[2] + b[2]) * 0.5 + (Math.random() - 0.5) * 2.0 * curDisp;
          nextPts.push(a, [mx, my, mz]);
        }
        nextPts.push(pts[pts.length - 1]);
        pts = nextPts;
        curDisp *= 0.54;
      }

      const n = pts.length;
      const chain: [number, number, number, number, number, number][] = [];
      for (let i = 0; i < n; i++) {
        const v = i / Math.max(1, n - 1);
        const w = THREE.MathUtils.lerp(startWidth, endWidth, v);
        chain.push([pts[i][0], pts[i][1], pts[i][2], w, v, branchWeight]);
      }
      return chain;
    };

    // 1. Primary fractal trunk (5 generations = 32 connected fractal segments)
    const mainTrunk = buildFractalPolyline(
      0,
      0,
      0,
      ex,
      ey,
      ez,
      5,
      baseDisplacement,
      1.0,
      0.88,
      1.0
    );
    this.lightningChains.push(mainTrunk);

    // 2. Secondary intertwined plasma filament dancing around the main trunk (4 generations = 16 segments)
    const secondaryStrand = buildFractalPolyline(
      0,
      0,
      0,
      ex,
      ey,
      ez,
      4,
      baseDisplacement * 1.15,
      0.48,
      0.35,
      0.68
    );
    this.lightningChains.push(secondaryStrand);

    // 3. Forked fractal branches sprouting from trunk nodes and tapering to needle points
    const branchProb = Math.min(0.85, Math.max(0.12, cfg.branchAmount * 0.45));
    const trunkLen = mainTrunk.length;
    for (let i = 3; i < trunkLen - 3; i += 2) {
      if (Math.random() < branchProb && this.lightningChains.length < 16) {
        const node = mainTrunk[i];
        const progress = i / trunkLen;
        const reach = cfg.boltLength * (0.18 + Math.random() * 0.24) * (1 - progress * 0.35);

        // Branch roughly forward along bolt direction + outward lateral spread
        const fwdX = ex / Math.max(0.1, cfg.boltLength);
        const fwdY = ey / Math.max(0.1, cfg.boltLength);
        const fwdZ = ez / Math.max(0.1, cfg.boltLength);
        const bDirX = fwdX * 0.65 + (Math.random() - 0.5) * 1.85;
        const bDirY = fwdY * 0.65 + (Math.random() - 0.5) * 1.35;
        const bDirZ = fwdZ * 0.65 + (Math.random() - 0.5) * 1.85;
        const bNorm = Math.hypot(bDirX, bDirY, bDirZ) || 1;

        const bx1 = node[0] + (bDirX / bNorm) * reach;
        const by1 = node[1] + (bDirY / bNorm) * reach;
        const bz1 = node[2] + (bDirZ / bNorm) * reach;

        const branchChain = buildFractalPolyline(
          node[0],
          node[1],
          node[2],
          bx1,
          by1,
          bz1,
          3, // 8 fractal segments per branch
          baseDisplacement * 0.42,
          0.62,
          0.06,
          0.65
        );
        this.lightningChains.push(branchChain);

        // Occasional tertiary twig off the mid-point of a primary branch
        if (Math.random() < cfg.branchAmount * 0.45 && this.lightningChains.length < 18) {
          const midNode = branchChain[Math.floor(branchChain.length * 0.5)];
          const twigReach = reach * 0.48;
          const tx1 = midNode[0] + ((bDirX / bNorm) * 0.5 + (Math.random() - 0.5) * 1.6) * twigReach;
          const ty1 = midNode[1] + ((bDirY / bNorm) * 0.5 + (Math.random() - 0.5) * 1.2) * twigReach;
          const tz1 = midNode[2] + ((bDirZ / bNorm) * 0.5 + (Math.random() - 0.5) * 1.6) * twigReach;
          const twigChain = buildFractalPolyline(
            midNode[0],
            midNode[1],
            midNode[2],
            tx1,
            ty1,
            tz1,
            2, // 4 fractal segments
            baseDisplacement * 0.22,
            0.34,
            0.03,
            0.42
          );
          this.lightningChains.push(twigChain);
        }
      }
    }

    // Position terminal flares at bolt origin and impact point
    if (this.lightningOriginFlare) {
      this.lightningOriginFlare.position.set(0, 0, 0);
    }
    if (this.lightningTargetFlare) {
      this.lightningTargetFlare.position.set(ex, ey, ez);
    }
    if (this.lightningLight) {
      this.lightningLight.position.set(ex * 0.4, ey * 0.4, ez * 0.4);
    }
  }

  private writeLightningRibbons(camera: THREE.Camera | null): void {
    if (
      !this.lightningRibbonMesh ||
      !this.lightningRibbonPos ||
      !this.lightningRibbonUv ||
      !this.lightningMatHandle
    ) {
      return;
    }
    const cfg = this.config;
    const posArr = this.lightningRibbonPos;
    const uvArr = this.lightningRibbonUv;
    posArr.fill(0);
    uvArr.fill(0);

    // Compute camera position in fxRoot local space for crisp billboarding
    if (camera) {
      this.fxRoot.updateMatrixWorld(false);
      _invRootMat.copy(this.fxRoot.matrixWorld).invert();
      _camPosLocal.copy(camera.position).applyMatrix4(_invRootMat);
    } else {
      _camPosLocal.set(0, 3, 8);
    }

    // Generous envelope half-width so the TSL core + inner plasma + outer bloom feather to 0 inside the ribbon
    const baseHalfW = Math.max(0.06, cfg.boltThickness * 1.65);
    const maxSegs = 256;
    let segCursor = 0;

    // Pre-allocate scratch miter right-vectors for up to 34 vertices per chain
    const miterRx = new Float32Array(40);
    const miterRy = new Float32Array(40);
    const miterRz = new Float32Array(40);

    for (let c = 0; c < this.lightningChains.length; c++) {
      const chain = this.lightningChains[c];
      const nPts = chain.length;
      if (nPts < 2) continue;

      // 1. Compute camera-facing mitered right vector at every vertex of the polyline chain
      // so adjacent segments share exact vertex positions with zero gaps or rectangular elbows
      for (let i = 0; i < nPts; i++) {
        const pt = chain[i];
        _vecA.set(pt[0], pt[1], pt[2]);

        // Tangent direction at node i (average of incoming and outgoing segment directions)
        let tx = 0;
        let ty = 0;
        let tz = 0;
        if (i > 0) {
          const prev = chain[i - 1];
          let dx = pt[0] - prev[0];
          let dy = pt[1] - prev[1];
          let dz = pt[2] - prev[2];
          const l = Math.hypot(dx, dy, dz) || 1;
          tx += dx / l;
          ty += dy / l;
          tz += dz / l;
        }
        if (i < nPts - 1) {
          const next = chain[i + 1];
          let dx = next[0] - pt[0];
          let dy = next[1] - pt[1];
          let dz = next[2] - pt[2];
          const l = Math.hypot(dx, dy, dz) || 1;
          tx += dx / l;
          ty += dy / l;
          tz += dz / l;
        }
        _vecC.set(tx, ty, tz);
        _vecRight.copy(_camPosLocal).sub(_vecA).cross(_vecC);
        if (_vecRight.lengthSq() < 0.00001) _vecRight.set(1, 0, 0);
        else _vecRight.normalize();

        const hw = baseHalfW * pt[3];
        miterRx[i] = _vecRight.x * hw;
        miterRy[i] = _vecRight.y * hw;
        miterRz[i] = _vecRight.z * hw;
      }

      // 2. Emit connected mitered ribbon segments with continuous (u, v, branchWeight) coordinates
      for (let i = 0; i < nPts - 1 && segCursor < maxSegs; i++) {
        const pA = chain[i];
        const pB = chain[i + 1];
        const rxA = miterRx[i];
        const ryA = miterRy[i];
        const rzA = miterRz[i];
        const rxB = miterRx[i + 1];
        const ryB = miterRy[i + 1];
        const rzB = miterRz[i + 1];

        const vA = pA[4];
        const vB = pB[4];
        const bw = pA[5];

        const baseIdx = segCursor * 18;
        segCursor++;

        // Tri 1: A(-1), A(+1), B(+1)
        posArr[baseIdx + 0] = pA[0] - rxA;
        posArr[baseIdx + 1] = pA[1] - ryA;
        posArr[baseIdx + 2] = pA[2] - rzA;
        uvArr[baseIdx + 0] = -1.0;
        uvArr[baseIdx + 1] = vA;
        uvArr[baseIdx + 2] = bw;

        posArr[baseIdx + 3] = pA[0] + rxA;
        posArr[baseIdx + 4] = pA[1] + ryA;
        posArr[baseIdx + 5] = pA[2] + rzA;
        uvArr[baseIdx + 3] = 1.0;
        uvArr[baseIdx + 4] = vA;
        uvArr[baseIdx + 5] = bw;

        posArr[baseIdx + 6] = pB[0] + rxB;
        posArr[baseIdx + 7] = pB[1] + ryB;
        posArr[baseIdx + 8] = pB[2] + rzB;
        uvArr[baseIdx + 6] = 1.0;
        uvArr[baseIdx + 7] = vB;
        uvArr[baseIdx + 8] = bw;

        // Tri 2: A(-1), B(+1), B(-1)
        posArr[baseIdx + 9] = pA[0] - rxA;
        posArr[baseIdx + 10] = pA[1] - ryA;
        posArr[baseIdx + 11] = pA[2] - rzA;
        uvArr[baseIdx + 9] = -1.0;
        uvArr[baseIdx + 10] = vA;
        uvArr[baseIdx + 11] = bw;

        posArr[baseIdx + 12] = pB[0] + rxB;
        posArr[baseIdx + 13] = pB[1] + ryB;
        posArr[baseIdx + 14] = pB[2] + rzB;
        uvArr[baseIdx + 12] = 1.0;
        uvArr[baseIdx + 13] = vB;
        uvArr[baseIdx + 14] = bw;

        posArr[baseIdx + 15] = pB[0] - rxB;
        posArr[baseIdx + 16] = pB[1] - ryB;
        posArr[baseIdx + 17] = pB[2] - rzB;
        uvArr[baseIdx + 15] = -1.0;
        uvArr[baseIdx + 16] = vB;
        uvArr[baseIdx + 17] = bw;
      }
    }

    (this.lightningRibbonMesh.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.lightningRibbonMesh.geometry.attributes.aRibbonUv as THREE.BufferAttribute).needsUpdate = true;

    // Orient terminal flares toward camera
    if (camera) {
      if (this.lightningOriginFlare) {
        this.lightningOriginFlare.quaternion.copy(camera.quaternion);
      }
      if (this.lightningTargetFlare) {
        this.lightningTargetFlare.quaternion.copy(camera.quaternion);
      }
    }

    const vis = Math.max(0, Math.min(1.4, this.lightningFlashIntensity));
    this.lightningMatHandle.flashUniform.value = vis;
    if (this.lightningLight) {
      this.lightningLight.intensity = vis * (1.4 + cfg.emissiveIntensity * 1.6);
    }
  }

  public update(dt: number, camera: THREE.Camera | null = null): void {
    const cfg = this.config;
    this.fxRoot.visible = cfg.enabled;

    if (this.beacon) {
      this.beacon.visible = this.isEditor;
    }
    if (!cfg.enabled || this.paused) return;

    const safeDt = Math.min(0.06, Math.max(0.001, dt));
    this.elapsed += safeDt;

    // If custom mesh finished async loading into cache, upgrade fallingLeaves pool
    if (
      this.activeMode === 'customMesh' &&
      cfg.customMeshAssetId &&
      !this.leafCustomMatCloned &&
      getCachedAssetSync(cfg.customMeshAssetId)
    ) {
      this.rebuildPools();
    }

    if (this.activeMode === 'billboard') {
      this.stepBillboardPool(safeDt);
    } else if (this.activeMode === 'customMesh') {
      this.stepCustomMeshPool(safeDt);
    } else if (this.activeMode === 'lightning') {
      this.stepLightningPool(safeDt, camera);
    } else if (this.activeMode === 'arcane') {
      this.arcaneController?.update(safeDt, cfg);
    } else {
      this.stepCritterPool(safeDt);
    }
  }

  private stepBillboardPool(dt: number): void {
    if (!this.aOffset || !this.aScale || !this.aColor || !this.aRoll || !this.aVel) return;
    const cfg = this.config;
    const isWeather =
      cfg.preset === 'rain' ||
      cfg.preset === 'snow' ||
      cfg.preset === 'fog' ||
      cfg.preset === 'clouds' ||
      cfg.preset === 'starfield';
    const isSplash = cfg.preset === 'waterSplash' || cfg.preset === 'bloodMagicHit';
    const canEmit = this.isWithinEmissionWindow();

    if (canEmit) {
      if (isSplash) {
        if (cfg.burstInterval > 0.05) {
          this.burstTimer += dt;
          if (this.burstTimer >= cfg.burstInterval) {
            this.burstTimer = 0;
            const cnt = Math.min(this.activeCap, Math.max(4, Math.round(cfg.burstCount)));
            for (let i = 0; i < cnt; i++) this.spawnClassicParticle(true);
          }
        }
      } else if (isWeather) {
        const desired = Math.min(this.activeCap, Math.max(2, Math.round(cfg.density)));
        let activeCount = 0;
        for (let i = 0; i < this.particles.length; i++) {
          if (this.particles[i].alive) activeCount++;
        }
        for (let i = 0; i < this.particles.length && activeCount < desired; i++) {
          if (!this.particles[i].alive) {
            this.spawnWeatherParticle(this.particles[i], false);
            activeCount++;
          }
        }
      } else {
        this.spawnAccum += cfg.spawnRate * dt;
        let toSpawn = Math.min(16, Math.floor(this.spawnAccum));
        this.spawnAccum -= toSpawn;
        while (toSpawn-- > 0) {
          this.spawnClassicParticle(false);
        }
      }
    }

    _colStart.set(cfg.startColor);
    _colEnd.set(cfg.endColor);

    const offsets = this.aOffset.array as Float32Array;
    const scales = this.aScale.array as Float32Array;
    const colors = this.aColor.array as Float32Array;
    const rolls = this.aRoll.array as Float32Array;
    const vels = this.aVel.array as Float32Array;
    const windRad = THREE.MathUtils.degToRad(cfg.windAngle);
    const windX = Math.cos(windRad) * cfg.windDrift;
    const windZ = Math.sin(windRad) * cfg.windDrift;

    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      const o3 = i * 3;
      const o2 = i * 2;
      const o4 = i * 4;

      if (!p.alive) {
        colors[o4 + 3] = 0;
        scales[o2] = 0;
        scales[o2 + 1] = 0;
        continue;
      }

      p.age += dt;
      if (isWeather) {
        const rad = Math.max(0.8, cfg.areaRadius);
        if (cfg.preset === 'fog' || cfg.preset === 'clouds' || cfg.preset === 'starfield') {
          if (cfg.preset === 'starfield') {
            p.x += Math.sin(this.elapsed * 0.1 + p.seed) * 0.02 * dt;
            p.z += Math.cos(this.elapsed * 0.1 + p.seed) * 0.02 * dt;
          } else {
            p.x += (windX * 0.45 + Math.sin(this.elapsed * 0.35 + p.seed) * 0.18) * dt;
            p.z += (windZ * 0.45 + Math.cos(this.elapsed * 0.3 + p.seed) * 0.18) * dt;
            p.y += Math.sin(this.elapsed * 0.4 + p.seed) * 0.06 * dt;
            p.roll += p.rollSpeed * dt;
          }
          if (p.age >= p.life || Math.hypot(p.x, p.z) > rad * 1.45) {
            if (canEmit) {
              this.spawnWeatherParticle(p, true);
              p.age = 0;
            } else {
              p.alive = false;
            }
          }
        } else {
          const swirl = cfg.preset === 'snow' ? cfg.turbulence * 0.85 : 0;
          p.vx = windX + (swirl > 0 ? Math.sin(this.elapsed * 1.6 + p.seed) * swirl : 0);
          p.vz = windZ + (swirl > 0 ? Math.cos(this.elapsed * 1.4 + p.seed) * swirl : 0);
          p.vy = -Math.max(0.25, cfg.fallSpeed);
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.z += p.vz * dt;
          p.roll += p.rollSpeed * dt;

          if (p.y < -0.2 || Math.hypot(p.x, p.z) > rad * 1.55) {
            if (canEmit) {
              this.spawnWeatherParticle(p, false);
            } else {
              p.alive = false;
            }
          }
        }

        const t = Math.min(1, p.age / Math.max(0.1, p.life));
        let alpha =
          cfg.preset === 'fog'
            ? 0.22
            : cfg.preset === 'clouds'
            ? 0.56
            : cfg.preset === 'starfield'
            ? 0.45 + 0.55 * Math.pow(Math.max(0, Math.sin(this.elapsed * 2.8 + p.seed * 3.1)), 2)
            : cfg.preset === 'rain'
            ? 0.72
            : 0.88;
        if (cfg.preset === 'fog' || cfg.preset === 'clouds' || cfg.preset === 'starfield') {
          const fIn = Math.max(0.05, cfg.fadeIn);
          const fOut = Math.max(0.05, cfg.fadeOut);
          if (t < fIn) alpha *= t / fIn;
          else if (t > 1 - fOut) alpha *= (1 - t) / fOut;
        }
        const sz =
          THREE.MathUtils.lerp(
            cfg.startSize,
            cfg.endSize,
            cfg.preset === 'fog' || cfg.preset === 'clouds' ? t : 0
          ) * p.sizeMul;

        _colMix.copy(_colStart).lerp(_colEnd, cfg.preset === 'fog' || cfg.preset === 'clouds' ? t : 0.35);
        if (cfg.preset === 'rain' && i % 6 === 0) {
          // Every 6th rain particle renders as an expanding ground-level water splash ripple crown
          const splashCycle = (this.elapsed * 2.8 + p.seed) % 1.0;
          const splashSz = sz * (1.4 + splashCycle * 3.2);
          offsets[o3] = p.x;
          offsets[o3 + 1] = -(cfg.elevationY ?? 0) + 0.03;
          offsets[o3 + 2] = p.z;
          scales[o2] = splashSz;
          scales[o2 + 1] = splashSz * 0.58;
          colors[o4] = _colMix.r;
          colors[o4 + 1] = _colMix.g;
          colors[o4 + 2] = _colMix.b;
          colors[o4 + 3] = Math.max(0, (1.0 - splashCycle) * 0.78);
          rolls[i] = 60.0; // triggers isGroundSplash branch in rainStreak TSL shader
          vels[o3] = 0;
          vels[o3 + 1] = 0;
          vels[o3 + 2] = 0;
          continue;
        }
        offsets[o3] = p.x;
        offsets[o3 + 1] = p.y;
        offsets[o3 + 2] = p.z;
        scales[o2] = cfg.preset === 'rain' ? sz * 0.22 : cfg.preset === 'clouds' ? sz * 1.35 : sz;
        scales[o2 + 1] = cfg.preset === 'rain' ? sz * 2.4 : cfg.preset === 'clouds' ? sz * 0.78 : sz;
        colors[o4] = _colMix.r;
        colors[o4 + 1] = _colMix.g;
        colors[o4 + 2] = _colMix.b;
        colors[o4 + 3] = Math.max(0, alpha);
        rolls[i] = cfg.preset === 'rain' ? 0 : p.roll;
        vels[o3] = p.vx;
        vels[o3 + 1] = p.vy;
        vels[o3 + 2] = p.vz;
        continue;
      }

      if (p.age >= p.life) {
        p.alive = false;
        colors[o4 + 3] = 0;
        scales[o2] = 0;
        scales[o2 + 1] = 0;
        continue;
      }

      // Classic & Splash physics + swirl turbulence
      p.vy += cfg.gravity * dt;
      if (cfg.turbulence > 0.01) {
        const turb = cfg.turbulence;
        const phase = this.elapsed * 2.6 + p.seed;
        if (
          cfg.preset === 'magic' ||
          cfg.preset === 'whirlpool' ||
          cfg.preset === 'waterSpellCast' ||
          cfg.preset === 'iceSpellCast'
        ) {
          // Cohesive inward spiral vortex around Y axis
          const pullStrength = cfg.preset === 'whirlpool' ? 2.6 : 1.5;
          const swirlFactor = cfg.preset === 'whirlpool' ? 3.2 : 1.4;
          p.vx += (-p.z * swirlFactor - p.x * (cfg.preset === 'whirlpool' ? pullStrength * 0.45 : 0) + Math.sin(phase) * 0.7) * turb * dt;
          p.vz += (p.x * swirlFactor - p.z * (cfg.preset === 'whirlpool' ? pullStrength * 0.45 : 0) + Math.cos(phase) * 0.7) * turb * dt;
        } else if (cfg.preset === 'coffeeSteam') {
          // Graceful laminar S-wave ribbon curl
          p.vx += Math.sin(p.age * 3.4 + p.seed) * turb * 0.65 * dt;
          p.vz += Math.cos(p.age * 2.9 + p.seed * 1.3) * turb * 0.65 * dt;
        } else {
          p.vx += Math.sin(phase) * turb * 1.6 * dt;
          p.vz += Math.cos(phase * 0.85) * turb * 1.6 * dt;
        }
      }

      // Gentle air drag for smoke, dust, steam, and fumes
      if (
        cfg.preset === 'smoke' ||
        cfg.preset === 'dust' ||
        cfg.preset === 'horseGallopDust' ||
        cfg.preset === 'walkingDust' ||
        cfg.preset === 'coffeeSteam' ||
        cfg.preset === 'poisonBadSmellCloud' ||
        cfg.preset === 'frostMist'
      ) {
        const drag = Math.max(0, 1 - dt * 0.8);
        p.vx *= drag;
        p.vz *= drag;
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.roll += p.rollSpeed * dt;

      // Ground bounce for sparks, droplets, dust & impact hits
      if (
        (cfg.preset === 'sparks' ||
          cfg.preset === 'combatSparks' ||
          cfg.preset === 'horseGallopDust' ||
          cfg.preset === 'walkingDust' ||
          cfg.preset === 'waterfall' ||
          isSplash) &&
        p.y < -cfg.elevationY
      ) {
        p.y = -cfg.elevationY;
        p.vy = Math.abs(p.vy) * (cfg.preset === 'horseGallopDust' || cfg.preset === 'walkingDust' ? 0.12 : 0.3);
        p.vx *= 0.65;
        p.vz *= 0.65;
      }

      const lifeT = p.age / p.life;
      const fIn = Math.max(0.001, Math.min(0.49, cfg.fadeIn));
      const fOut = Math.max(0.001, Math.min(0.85, cfg.fadeOut));
      let alpha = 1;
      if (lifeT < fIn) alpha = lifeT / fIn;
      else if (lifeT > 1 - fOut) alpha = (1 - lifeT) / fOut;

      if (cfg.preset === 'smoke') alpha *= 0.56;
      else if (cfg.preset === 'dust' || cfg.preset === 'horseGallopDust' || cfg.preset === 'walkingDust') alpha *= 0.52;
      else if (cfg.preset === 'coffeeSteam') alpha *= 0.42;
      else if (cfg.preset === 'poisonBadSmellCloud') alpha *= 0.54;
      else if (cfg.preset === 'frostMist' || cfg.preset === 'auroraWisps') alpha *= 0.48;
      else if (cfg.preset === 'magic' || cfg.preset === 'magicSparkleDust' || cfg.preset === 'forestSpores') {
        // Twinkle shimmer on magic sparkles & spores
        alpha *= 0.72 + Math.sin(this.elapsed * 12 + p.seed) * 0.28;
      }

      const baseStart = isSplash ? cfg.splashSize : cfg.startSize;
      const baseEnd = isSplash ? cfg.splashSize * 0.35 : cfg.endSize;
      const sz = Math.max(0.01, THREE.MathUtils.lerp(baseStart, baseEnd, lifeT) * p.sizeMul);

      _colMix.copy(_colStart).lerp(_colEnd, lifeT);

      offsets[o3] = p.x;
      offsets[o3 + 1] = p.y;
      offsets[o3 + 2] = p.z;
      const isSparkPreset =
        cfg.preset === 'sparks' ||
        cfg.preset === 'combatSparks' ||
        cfg.preset === 'electricSpellCast' ||
        cfg.preset === 'plasmaRay' ||
        cfg.preset === 'swordTrail' ||
        cfg.preset === 'shootingStars' ||
        cfg.preset === 'bloodMagicHit';
      scales[o2] = cfg.preset === 'auroraWisps' ? sz * 1.9 : isSparkPreset ? sz * 0.28 : sz;
      scales[o2 + 1] = cfg.preset === 'auroraWisps' ? sz * 0.55 : isSparkPreset ? sz * 0.92 : sz;
      colors[o4] = _colMix.r;
      colors[o4 + 1] = _colMix.g;
      colors[o4 + 2] = _colMix.b;
      colors[o4 + 3] = Math.max(0, Math.min(1, alpha));
      rolls[i] = p.roll;
      vels[o3] = p.vx;
      vels[o3 + 1] = p.vy;
      vels[o3 + 2] = p.vz;
    }

    this.aOffset.needsUpdate = true;
    this.aScale.needsUpdate = true;
    this.aColor.needsUpdate = true;
    this.aRoll.needsUpdate = true;
    this.aVel.needsUpdate = true;
  }

  private stepCustomMeshPool(dt: number): void {
    if (!this.leafMesh) return;
    const cfg = this.config;

    if (this.isWithinEmissionWindow()) {
      this.spawnAccum += cfg.spawnRate * dt;
      let toSpawn = Math.min(8, Math.floor(this.spawnAccum));
      this.spawnAccum -= toSpawn;
      while (toSpawn-- > 0) {
        this.spawnLeafParticle(false);
      }
    }

    const windRad = THREE.MathUtils.degToRad(cfg.windAngle);
    const windX = Math.cos(windRad) * cfg.windDrift;
    const windZ = Math.sin(windRad) * cfg.windDrift;
    const floorY = -(cfg.elevationY ?? 0) + 0.04;
    const isIceShards = cfg.preset === 'iceShards';
    const isDandelion = cfg.preset === 'dandelionFluff';

    for (let i = 0; i < this.leafParticles.length; i++) {
      const lp = this.leafParticles[i];
      if (!lp.alive) {
        _mat4.makeScale(0, 0, 0);
        this.leafMesh.setMatrixAt(i, _mat4);
        continue;
      }

      lp.age += dt;
      if (lp.age >= lp.life) {
        lp.alive = false;
        _mat4.makeScale(0, 0, 0);
        this.leafMesh.setMatrixAt(i, _mat4);
        continue;
      }

      const lifeT = lp.age / lp.life;
      if (lp.y > floorY || isDandelion) {
        const swayPhase = this.elapsed * cfg.swayFrequency + lp.seed;
        const swayX = Math.cos(swayPhase) * cfg.swayAmplitude;
        const swayZ = Math.sin(swayPhase * 0.78) * cfg.swayAmplitude * 0.65;
        if (isIceShards) {
          // Explosive outward radial burst + gravity settle
          const ang = lp.seed * 2.3;
          lp.x += Math.cos(ang) * cfg.speed * (1 - lifeT * 0.5) * 0.45 * dt;
          lp.z += Math.sin(ang) * cfg.speed * (1 - lifeT * 0.5) * 0.45 * dt;
          lp.y += (cfg.speed * 0.35 - cfg.fallSpeed * 2.2 * lifeT) * dt;
        } else {
          lp.x += (windX + swayX) * dt;
          lp.z += (windZ + swayZ) * dt;
          lp.y -= cfg.fallSpeed * (0.85 + Math.sin(swayPhase * 2) * 0.2) * dt;
          if (lp.y < floorY) lp.y = floorY;
        }
        lp.rx += lp.vrx * dt;
        lp.ry += lp.vry * dt;
        lp.rz += lp.vrz * dt;
      } else {
        lp.y = floorY;
      }

      let env = 1;
      if (lifeT < 0.1) env = lifeT / 0.1;
      else if (lifeT > 0.8) env = (1 - lifeT) / 0.2;

      _dummy.position.set(lp.x, lp.y, lp.z);
      _dummy.rotation.set(lp.rx, lp.ry, lp.rz);
      _dummy.scale.setScalar(Math.max(0.001, lp.scale * env));
      _dummy.updateMatrix();
      this.leafMesh.setMatrixAt(i, _dummy.matrix);
    }

    this.leafMesh.instanceMatrix.needsUpdate = true;
  }

  private stepLightningPool(dt: number, camera: THREE.Camera | null): void {
    const cfg = this.config;
    const rate = Math.max(0.25, cfg.flickerRate);
    this.lightningFlickerTimer += dt;

    if (cfg.burstInterval > 0.05) {
      // Repeating storm bursts with realistic multi-stroke return flashes
      this.burstTimer += dt;
      if (this.burstTimer >= cfg.burstInterval) {
        this.burstTimer = 0;
        this.regenerateLightningBolt();
        this.lightningFlashIntensity = 1.45;
        this.lightningRestrikeCount = 2;
        this.lightningRestrikeTimer = 0.07;
      } else if (this.lightningRestrikeCount > 0) {
        this.lightningRestrikeTimer -= dt;
        if (this.lightningRestrikeTimer <= 0) {
          this.lightningRestrikeCount--;
          this.lightningRestrikeTimer = 0.06 + Math.random() * 0.05;
          this.regenerateLightningBolt();
          this.lightningFlashIntensity = 1.15;
        }
      }
      this.lightningFlashIntensity = Math.max(0, this.lightningFlashIntensity - dt * 3.4);
    } else {
      // Continuous crackling plasma arc at flickerRate Hz
      const interval = 1 / rate;
      if (this.lightningFlickerTimer >= interval) {
        this.lightningFlickerTimer = 0;
        this.regenerateLightningBolt();
        this.lightningFlashIntensity = 0.92 + Math.random() * 0.38;
      } else {
        this.lightningFlashIntensity = Math.max(0.45, this.lightningFlashIntensity - dt * 1.2);
      }
    }

    this.writeLightningRibbons(camera);
  }

  private stepCritterPool(dt: number): void {
    if (!this.critterBodyMesh || !this.critterLeftWingMesh || !this.critterRightWingMesh) return;
    const cfg = this.config;
    const isBird = cfg.preset === 'birds';
    const isButterfly = cfg.preset === 'butterflies' || cfg.preset === 'moths';
    const isDragonfly = cfg.preset === 'dragonflies';
    const isFirefly = cfg.preset === 'fireflies';
    const radius = Math.max(0.5, cfg.roamRadius);
    const maxH = isBird ? Math.min(6.0, radius * 0.45) : isDragonfly ? Math.min(1.8, radius * 0.45) : Math.min(3.2, radius * 0.85);
    const maxSpeed = Math.max(0.2, cfg.moveSpeed);
    const erratic = Math.max(0, cfg.erraticness);
    const flapAmpRad = THREE.MathUtils.degToRad(
      THREE.MathUtils.clamp(
        cfg.wingFlapAmplitude ?? (isButterfly ? 74 : isBird ? 56 : isDragonfly ? 24 : 38),
        0,
        85
      )
    );
    const groundLocalY = -(cfg.elevationY ?? 0);

    _colStart.set(cfg.startColor);
    _colEnd.set(cfg.endColor);

    const glowOffsets = this.critterGlowOffset?.array as Float32Array | undefined;
    const glowScales = this.critterGlowScale?.array as Float32Array | undefined;
    const glowColors = this.critterGlowColor?.array as Float32Array | undefined;

    // Precompute flock center & directional heading for birds
    const flightPattern = cfg.flightPattern ?? 'flock';
    const flightMode = cfg.flightMode ?? 'random';
    const headingRad = THREE.MathUtils.degToRad(cfg.flightHeading ?? 40);
    const dirX = Math.cos(headingRad);
    const dirZ = Math.sin(headingRad);
    const rightX = -dirZ;
    const rightZ = dirX;

    let flockCx = 0;
    let flockCy = 0;
    let flockCz = 0;
    let flockVx = 0;
    let flockVz = 0;
    let flyingCount = 0;

    if (isBird) {
      this.flockDirProgress += maxSpeed * dt;
      const span = radius * 2.4;
      if (this.flockDirProgress > span) this.flockDirProgress -= span * 2;
      for (let i = 0; i < this.critters.length; i++) {
        const b = this.critters[i];
        if (b.birdState === 'flying') {
          flockCx += b.x;
          flockCy += b.y;
          flockCz += b.z;
          flockVx += b.vx;
          flockVz += b.vz;
          flyingCount++;
        }
      }
      if (flyingCount > 0) {
        flockCx /= flyingCount;
        flockCy /= flyingCount;
        flockCz /= flyingCount;
        flockVx /= flyingCount;
        flockVz /= flyingCount;
      }
    }

    // Leader trajectory for V-Formation
    let vLeadX = 0;
    let vLeadY = 0;
    let vLeadZ = 0;
    let vFwdX = dirX;
    let vFwdZ = dirZ;
    if (isBird && flightPattern === 'vFormation') {
      if (flightMode === 'directional') {
        vLeadX = dirX * this.flockDirProgress;
        vLeadZ = dirZ * this.flockDirProgress;
        vLeadY = Math.sin(this.elapsed * 0.7) * 0.65;
        vFwdX = dirX;
        vFwdZ = dirZ;
      } else {
        const orbitR = radius * 0.72;
        const omega = maxSpeed / Math.max(3.0, orbitR);
        const ang = this.elapsed * omega;
        vLeadX = Math.cos(ang) * orbitR;
        vLeadZ = Math.sin(ang) * orbitR;
        vLeadY = Math.sin(this.elapsed * 0.65) * 1.1;
        vFwdX = -Math.sin(ang);
        vFwdZ = Math.cos(ang);
      }
    }

    const vRightX = -vFwdZ;
    const vRightZ = vFwdX;
    const canLand = isBird && Boolean(cfg.landingEnabled);
    const landFreq = THREE.MathUtils.clamp(cfg.landingFrequency ?? 0.35, 0.02, 1.0);

    for (let i = 0; i < this.critters.length; i++) {
      const a = this.critters[i];
      const sz = Math.max(0.05, cfg.critterSize * a.sizeMul);
      const prevVx = a.vx;
      const prevVz = a.vz;
      let wingFoldBlend = 0; // 0 = flying outstretched, 1 = perched folded
      let flapRateMul = 1.0;

      if (isBird) {
        const perchY = groundLocalY + sz * 0.24;

        // Bird state machine: flying -> descending -> landed -> takeoff -> flying
        if (a.birdState === 'landed') {
          a.stateTimer -= dt;
          wingFoldBlend = 1;
          a.vx = 0;
          a.vy = 0;
          a.vz = 0;
          // Gentle perched hop & head-look rotation
          const hop = Math.max(0, Math.sin(this.elapsed * 4.5 + a.phase * 5)) > 0.92 ? 0.12 * sz : 0;
          a.y = perchY + hop;
          a.headingYaw += Math.sin(this.elapsed * 1.4 + a.phase) * 0.55 * dt;
          if (!canLand || a.stateTimer <= 0) {
            a.birdState = 'takeoff';
            a.stateTimer = 1.05;
            const takeAng = a.headingYaw;
            a.vx = Math.sin(takeAng) * maxSpeed * 0.75;
            a.vz = Math.cos(takeAng) * maxSpeed * 0.75;
            a.vy = maxSpeed * 0.65;
          }
        } else if (a.birdState === 'descending') {
          const ldx = a.landX - a.x;
          const ldy = perchY - a.y;
          const ldz = a.landZ - a.z;
          const hDist = Math.hypot(ldx, ldz);
          const approachSpeed = Math.max(1.2, Math.min(maxSpeed * 0.85, hDist * 1.4 + 0.8));
          const invH = hDist > 0.01 ? 1 / hDist : 0;
          a.vx = THREE.MathUtils.damp(a.vx, ldx * invH * approachSpeed, 3.8, dt);
          a.vz = THREE.MathUtils.damp(a.vz, ldz * invH * approachSpeed, 3.8, dt);
          a.vy = THREE.MathUtils.damp(a.vy, Math.max(-maxSpeed * 0.7, ldy * 1.8), 4.0, dt);
          a.x += a.vx * dt;
          a.y += a.vy * dt;
          a.z += a.vz * dt;
          flapRateMul = 1.35; // braking flutter on landing approach
          if (!canLand) {
            a.birdState = 'flying';
          } else if (hDist < 0.55 && a.y <= perchY + 0.25) {
            a.y = perchY;
            a.birdState = 'landed';
            a.stateTimer = 2.6 + Math.random() * 4.4;
          }
        } else if (a.birdState === 'takeoff') {
          a.stateTimer -= dt;
          a.vy = THREE.MathUtils.damp(a.vy, maxSpeed * 0.55, 3.5, dt);
          a.x += a.vx * dt;
          a.y += a.vy * dt;
          a.z += a.vz * dt;
          flapRateMul = 1.5; // strong climb wingbeats
          if (a.stateTimer <= 0 || a.y >= -0.4) {
            a.birdState = 'flying';
            a.landCooldown = 5.0 + Math.random() * 8.0 / Math.max(0.2, landFreq);
          }
        } else {
          // 'flying' state
          if (canLand) {
            a.landCooldown -= dt;
            if (a.landCooldown <= 0 && Math.random() < dt * landFreq * 0.45) {
              const lang = Math.random() * Math.PI * 2;
              const lrad = Math.random() * Math.min(radius * 0.72, 10);
              a.landX = Math.cos(lang) * lrad;
              a.landZ = Math.sin(lang) * lrad;
              a.birdState = 'descending';
              a.isGliding = false;
            }
          }

          if (flightPattern === 'vFormation') {
            const rank = Math.ceil(i / 2);
            const side = i === 0 ? 0 : i % 2 === 1 ? 1 : -1;
            const spacing = Math.max(1.35, cfg.critterSize * 3.1);
            const slotX =
              vLeadX - vFwdX * rank * spacing * 0.92 + vRightX * side * rank * spacing * 0.85;
            const slotZ =
              vLeadZ - vFwdZ * rank * spacing * 0.92 + vRightZ * side * rank * spacing * 0.85;
            const slotY = vLeadY + Math.sin(this.elapsed * 1.4 + a.phase) * 0.22;

            // Wrap cleanly if leader wrapped across directional bounds
            if (Math.hypot(slotX - a.x, slotZ - a.z) > radius * 1.9) {
              a.x = slotX;
              a.y = slotY;
              a.z = slotZ;
            } else {
              const sdx = slotX - a.x;
              const sdy = slotY - a.y;
              const sdz = slotZ - a.z;
              a.vx = THREE.MathUtils.damp(a.vx, vFwdX * maxSpeed + sdx * 2.4, 4.5, dt);
              a.vy = THREE.MathUtils.damp(a.vy, sdy * 2.6, 4.0, dt);
              a.vz = THREE.MathUtils.damp(a.vz, vFwdZ * maxSpeed + sdz * 2.4, 4.5, dt);
            }
          } else if (flightPattern === 'circle') {
            const orbitR = Math.max(2.5, radius * (0.55 + (a.colorMix * 0.4)));
            const omega = (maxSpeed / orbitR) * (i % 2 === 0 ? 1 : 0.92);
            a.orbitAngle += omega * dt;
            const tx = Math.cos(a.orbitAngle) * orbitR;
            const tz = Math.sin(a.orbitAngle) * orbitR;
            const ty = a.orbitAlt + Math.sin(this.elapsed * 0.6 + a.phase) * 0.9;
            const tangX = -Math.sin(a.orbitAngle) * maxSpeed;
            const tangZ = Math.cos(a.orbitAngle) * maxSpeed;
            a.vx = THREE.MathUtils.damp(a.vx, tangX + (tx - a.x) * 1.5, 3.6, dt);
            a.vy = THREE.MathUtils.damp(a.vy, (ty - a.y) * 1.4, 3.0, dt);
            a.vz = THREE.MathUtils.damp(a.vz, tangZ + (tz - a.z) * 1.5, 3.6, dt);
          } else if (flightPattern === 'flock') {
            // Cohesive Boids flock (separation + alignment + cohesion)
            let sepX = 0;
            let sepY = 0;
            let sepZ = 0;
            const sepDist = Math.max(1.2, cfg.critterSize * 2.8);
            for (let j = 0; j < this.critters.length; j++) {
              if (j === i) continue;
              const o = this.critters[j];
              if (o.birdState !== 'flying') continue;
              const ox = a.x - o.x;
              const oy = a.y - o.y;
              const oz = a.z - o.z;
              const dSq = ox * ox + oy * oy + oz * oz;
              if (dSq > 0.0001 && dSq < sepDist * sepDist) {
                const inv = 1 / Math.sqrt(dSq);
                const push = (sepDist - Math.sqrt(dSq)) * inv;
                sepX += ox * push;
                sepY += oy * push;
                sepZ += oz * push;
              }
            }
            a.vx += sepX * 5.2 * dt;
            a.vy += sepY * 3.8 * dt;
            a.vz += sepZ * 5.2 * dt;

            if (flyingCount > 1) {
              a.vx += (flockCx - a.x) * 0.75 * dt + (flockVx - a.vx) * 1.4 * dt;
              a.vy += (flockCy - a.y) * 0.65 * dt;
              a.vz += (flockCz - a.z) * 0.75 * dt + (flockVz - a.vz) * 1.4 * dt;
            }

            if (flightMode === 'directional') {
              a.vx += (dirX * maxSpeed - a.vx) * 1.8 * dt;
              a.vz += (dirZ * maxSpeed - a.vz) * 1.8 * dt;
              a.vy += Math.sin(this.elapsed * 1.5 + a.phase) * 0.6 * dt;
            } else {
              // Gentle flock wheeling inside roam radius
              a.vx += (-a.z * 0.35 + Math.sin(this.elapsed * 0.9 + a.phase) * erratic * 2.2) * dt;
              a.vz += (a.x * 0.35 + Math.cos(this.elapsed * 0.8 + a.phase) * erratic * 2.2) * dt;
              a.vy += (-a.y * 0.55 + Math.sin(this.elapsed * 1.1 + a.phase) * 0.9) * dt;
            }
          } else {
            // 'wander' free flight
            if (flightMode === 'directional') {
              a.vx += (dirX * maxSpeed - a.vx) * 1.6 * dt + Math.sin(this.elapsed * 1.8 + a.phase) * erratic * 2.4 * dt;
              a.vz += (dirZ * maxSpeed - a.vz) * 1.6 * dt + Math.cos(this.elapsed * 1.6 + a.phase) * erratic * 2.4 * dt;
              a.vy += (-a.y * 0.4 + Math.sin(this.elapsed * 1.3 + a.phase) * 1.1) * dt;
            } else {
              const dx = a.tx - a.x;
              const dy = a.ty - a.y;
              const dz = a.tz - a.z;
              const distSq = dx * dx + dy * dy + dz * dz;
              if (distSq < 1.2 || Math.random() < dt * (0.28 + erratic * 0.85)) {
                const ang = Math.random() * Math.PI * 2;
                const r = (0.25 + Math.random() * 0.75) * radius;
                a.tx = Math.cos(ang) * r;
                a.ty = (Math.random() - 0.5) * maxH;
                a.tz = Math.sin(ang) * r;
              }
              const invD = distSq > 0.001 ? 1 / Math.sqrt(distSq) : 0;
              a.vx += dx * invD * maxSpeed * 1.9 * dt;
              a.vy += dy * invD * maxSpeed * 1.2 * dt;
              a.vz += dz * invD * maxSpeed * 1.9 * dt;
            }
          }

          // Directional boundary wrap vs local radius leash
          if (flightMode === 'directional' && flightPattern !== 'vFormation') {
            const along = a.x * dirX + a.z * dirZ;
            const lat = a.x * rightX + a.z * rightZ;
            const wrapSpan = radius * 1.6;
            if (along > wrapSpan) {
              a.x -= dirX * wrapSpan * 2;
              a.z -= dirZ * wrapSpan * 2;
            }
            if (Math.abs(lat) > radius * 0.95) {
              const pull = (Math.abs(lat) - radius * 0.95) * Math.sign(lat) * 2.8 * dt;
              a.vx -= rightX * pull;
              a.vz -= rightZ * pull;
            }
          } else if (flightPattern !== 'vFormation') {
            const curR = Math.hypot(a.x, a.z);
            if (curR > radius) {
              const pull = (curR - radius) * 3.4 * dt;
              a.vx -= (a.x / curR) * pull;
              a.vz -= (a.z / curR) * pull;
            }
          }

          // Maintain graceful cruise speed (birds stall if too slow)
          const spd = Math.hypot(a.vx, a.vy, a.vz);
          const minCruise = maxSpeed * 0.58;
          if (spd > maxSpeed) {
            const f = maxSpeed / spd;
            a.vx *= f;
            a.vy *= f;
            a.vz *= f;
          } else if (spd < minCruise && spd > 0.01) {
            const f = minCruise / spd;
            a.vx *= f;
            a.vy *= f;
            a.vz *= f;
          }

          a.x += a.vx * dt;
          a.y += a.vy * dt;
          a.z += a.vz * dt;

          // Keep flying birds comfortably above ground
          const minFlyY = groundLocalY + 0.85;
          if (a.y < minFlyY) {
            a.y = minFlyY;
            a.vy = Math.abs(a.vy) * 0.6 + 0.5;
          }
          if (a.y > maxH) {
            a.vy -= (a.y - maxH) * 2.0 * dt;
          }

          // Natural flap-and-glide rhythm for birds (longer soaring glides in circle mode)
          a.glideTimer -= dt;
          if (a.glideTimer <= 0) {
            a.isGliding = !a.isGliding;
            if (a.isGliding) {
              a.glideTimer =
                flightPattern === 'circle'
                  ? 1.8 + Math.random() * 2.4
                  : 0.75 + Math.random() * 1.15;
            } else {
              a.glideTimer =
                flightPattern === 'circle'
                  ? 0.9 + Math.random() * 1.0
                  : 1.4 + Math.random() * 2.0;
            }
          }
          // Climb forces active flapping
          if (a.vy > 0.45) a.isGliding = false;
        }
      } else if (isDragonfly) {
        // Dragonfly dart-and-hover water-skimming flight
        a.glideTimer -= dt;
        if (a.glideTimer <= 0) {
          a.isGliding = !a.isGliding; // isGliding = mid-air hover pause
          if (a.isGliding) {
            a.glideTimer = 0.8 + Math.random() * 1.4;
          } else {
            a.glideTimer = 0.45 + Math.random() * 0.75;
            const ang = Math.random() * Math.PI * 2;
            const r = (0.2 + Math.random() * 0.78) * radius;
            a.tx = Math.cos(ang) * r;
            a.tz = Math.sin(ang) * r;
            a.ty = (Math.random() - 0.5) * maxH * 0.85;
          }
        }

        if (a.isGliding) {
          // Steady mid-air hover with delicate micro-drift
          a.vx = THREE.MathUtils.damp(a.vx, 0, 8.5, dt);
          a.vy = THREE.MathUtils.damp(a.vy, Math.sin(this.elapsed * 3.1 + a.phase) * 0.08, 7.5, dt);
          a.vz = THREE.MathUtils.damp(a.vz, 0, 8.5, dt);
          a.x += a.vx * dt;
          a.y += a.vy * dt;
          a.z += a.vz * dt;
        } else {
          // Crisp rapid dart toward water-skim waypoint
          const dx = a.tx - a.x;
          const dy = a.ty - a.y;
          const dz = a.tz - a.z;
          const d = Math.hypot(dx, dy, dz);
          if (d < 0.45) {
            a.isGliding = true;
            a.glideTimer = 0.9 + Math.random() * 1.2;
          } else {
            const invD = 1 / d;
            a.vx = THREE.MathUtils.damp(a.vx, dx * invD * maxSpeed * 1.35, 9.5, dt);
            a.vy = THREE.MathUtils.damp(a.vy, dy * invD * maxSpeed * 0.9, 8.0, dt);
            a.vz = THREE.MathUtils.damp(a.vz, dz * invD * maxSpeed * 1.35, 9.5, dt);
          }
          a.x += a.vx * dt;
          a.y += a.vy * dt;
          a.z += a.vz * dt;
        }
        const curR = Math.hypot(a.x, a.z);
        if (curR > radius) {
          a.x *= radius / curR;
          a.z *= radius / curR;
        }
        const minY = groundLocalY + 0.16;
        if (a.y < minY) {
          a.y = minY;
          a.vy = Math.abs(a.vy) * 0.4;
        }
      } else if (isButterfly && cfg.landingEnabled && a.birdState === 'landed') {
        // Brief flower-nectaring rest pause
        a.stateTimer -= dt;
        a.vx = 0;
        a.vy = 0;
        a.vz = 0;
        if (a.stateTimer <= 0) {
          a.birdState = 'flying';
          a.landCooldown = 4.5 + Math.random() * 7.0;
          a.vy = 0.55;
        }
      } else {
        // Non-bird insects (butterflies, moths, fireflies, bees, flies)
        if (isButterfly && cfg.landingEnabled) {
          a.landCooldown -= dt;
          if (a.landCooldown <= 0 && a.y < groundLocalY + 0.95 && Math.random() < dt * 0.45) {
            a.birdState = 'landed';
            a.stateTimer = 1.6 + Math.random() * 2.2;
          }
        }
        const dx = a.tx - a.x;
        const dy = a.ty - a.y;
        const dz = a.tz - a.z;
        const distSq = dx * dx + dy * dy + dz * dz;
        if (distSq < 0.35 || Math.random() < dt * (isFirefly ? 0.32 : 0.45 + erratic * 1.6)) {
          const ang = Math.random() * Math.PI * 2;
          const r = Math.cbrt(Math.random()) * radius;
          a.tx = Math.cos(ang) * r;
          a.ty = (Math.random() - 0.5) * maxH;
          a.tz = Math.sin(ang) * r;
        }

        const invD = distSq > 0.001 ? 1 / Math.sqrt(distSq) : 0;
        const steer = isFirefly ? 1.5 : 2.4 + erratic * 3.2;
        a.vx += dx * invD * maxSpeed * steer * dt;
        a.vy += dy * invD * maxSpeed * steer * 0.7 * dt;
        a.vz += dz * invD * maxSpeed * steer * dt;

        a.vx += -a.z * (isFirefly ? 0.25 : 0.55) * dt;
        a.vz += a.x * (isFirefly ? 0.25 : 0.55) * dt;

        if (isButterfly) {
          // Buoyant figure-8 / petal-weave meadow motion
          a.vx += Math.sin(this.elapsed * 2.7 + a.phase * 2.1) * maxSpeed * 1.15 * dt;
          a.vz += Math.cos(this.elapsed * 2.3 + a.phase * 1.7) * maxSpeed * 1.15 * dt;
          a.vy += Math.sin(this.elapsed * 3.2 + a.phase) * maxSpeed * 0.55 * dt;
        } else if (cfg.preset === 'beesChasing') {
          // Aggressive surging chase pulses toward outer perimeter & back
          const lunge = Math.sin(this.elapsed * 2.4 + a.phase * 1.3);
          a.vx += (Math.cos(a.orbitAngle + this.elapsed * 1.6) * lunge + Math.sin(this.elapsed * 7.2 + a.phase) * erratic) * maxSpeed * 2.6 * dt;
          a.vz += (Math.sin(a.orbitAngle + this.elapsed * 1.6) * lunge + Math.cos(this.elapsed * 6.8 + a.phase) * erratic) * maxSpeed * 2.6 * dt;
          a.vy += Math.sin(this.elapsed * 5.2 + a.phase) * maxSpeed * 1.4 * dt;
        } else if (cfg.preset === 'beesHive') {
          // Cohesive swirling orbit tightly centered around the hive
          const orbitSpeed = 2.4;
          a.vx += (-a.z * orbitSpeed + Math.sin(this.elapsed * 5.0 + a.phase) * erratic) * dt;
          a.vz += (a.x * orbitSpeed + Math.cos(this.elapsed * 4.7 + a.phase) * erratic) * dt;
          a.vy += Math.sin(this.elapsed * 3.8 + a.phase) * 0.9 * dt;
        } else if (erratic > 0.05) {
          a.vx += Math.sin(this.elapsed * 5.7 + a.phase * 3.1) * erratic * maxSpeed * 2.2 * dt;
          a.vy += Math.cos(this.elapsed * 6.3 + a.phase * 2.3) * erratic * maxSpeed * 1.4 * dt;
          a.vz += Math.cos(this.elapsed * 5.1 + a.phase * 4.1) * erratic * maxSpeed * 2.2 * dt;
        }

        const curR = Math.hypot(a.x, a.z);
        if (curR > radius) {
          const pull = (curR - radius) * 4.2 * dt;
          a.vx -= (a.x / curR) * pull;
          a.vz -= (a.z / curR) * pull;
        }

        const spd = Math.hypot(a.vx, a.vy, a.vz);
        if (spd > maxSpeed) {
          const f = maxSpeed / spd;
          a.vx *= f;
          a.vy *= f;
          a.vz *= f;
        }

        a.x += a.vx * dt;
        a.y += a.vy * dt;
        a.z += a.vz * dt;

        const minY = groundLocalY + 0.22;
        if (a.y < minY) {
          a.y = minY;
          a.vy = Math.abs(a.vy) * 0.5;
        }
      }

      // Advance wingbeat phase monotonically & compute symmetric flap angle!
      const isActivelyFlapping = !(
        (isBird && (a.isGliding || a.birdState === 'landed')) ||
        (isButterfly && a.birdState === 'landed')
      );
      if (isActivelyFlapping) {
        a.wingPhase += dt * cfg.flutterSpeed * flapRateMul;
      } else if (isBird && a.isGliding) {
        // Settle gently toward flat/slight-dihedral glide angle
        const targetGlide = Math.PI * 0.06;
        a.wingPhase = THREE.MathUtils.damp(Math.sin(a.wingPhase), Math.sin(targetGlide), 6, dt);
      }

      let flapAngle: number;
      if (wingFoldBlend > 0.5) {
        flapAngle = -1.18;
      } else if (isButterfly && a.birdState === 'landed') {
        // Slowly fan wings open & closed while resting on a wildflower
        flapAngle = 0.65 + Math.sin(this.elapsed * 2.2 + a.phase) * 0.42;
      } else if (isBird && a.isGliding) {
        flapAngle = 0.14;
      } else if (isButterfly) {
        // Butterflies lift wings high above back (+1.0) and sweep gently below horizontal (-0.55)
        const s = Math.sin(a.wingPhase);
        flapAngle = (s * 0.8 + 0.22) * flapAmpRad;
      } else {
        flapAngle = Math.sin(a.wingPhase) * flapAmpRad;
      }

      // Subtle vertical bob synced to butterfly downstroke
      const bodyBobY = isButterfly && a.birdState !== 'landed' ? -Math.sin(a.wingPhase) * sz * 0.16 : 0;

      // Smooth bank angle into turns (for birds, butterflies & dragonflies)
      const turnCross = prevVx * a.vz - prevVz * a.vx;
      const targetBank =
        wingFoldBlend > 0.5 || (isButterfly && a.birdState === 'landed')
          ? 0
          : THREE.MathUtils.clamp(turnCross * (isBird ? 0.22 : isDragonfly ? 0.18 : 0.12), -0.52, 0.52);
      a.bankAngle = THREE.MathUtils.damp(a.bankAngle, targetBank, 6.5, dt);

      // Compute clean upright yaw/pitch/bank orientation
      const horizSpd = Math.hypot(a.vx, a.vz);
      if (horizSpd > 0.05) {
        a.headingYaw = Math.atan2(a.vx, a.vz);
      }
      const pitch =
        wingFoldBlend > 0.5
          ? -0.06
          : isDragonfly
          ? THREE.MathUtils.clamp(-Math.atan2(a.vy, Math.max(0.6, horizSpd)) * 0.35, -0.25, 0.25)
          : THREE.MathUtils.clamp(-Math.atan2(a.vy, Math.max(0.4, horizSpd)) * 0.65, -0.55, 0.55);

      _euler.set(pitch, a.headingYaw, a.bankAngle, 'YXZ');
      _quat.setFromEuler(_euler);

      const bodyScale = isFirefly ? sz * 0.62 : isButterfly ? sz * 0.82 : sz;
      _dummy.position.set(a.x, a.y + bodyBobY, a.z);
      _dummy.quaternion.copy(_quat);
      _dummy.scale.setScalar(bodyScale);
      _dummy.updateMatrix();
      this.critterBodyMesh.setMatrixAt(i, _dummy.matrix);

      // True symmetric Left & Right wing flapping around body centerline (+Z)!
      const wingScale = isBird
        ? sz * 1.15
        : isDragonfly
        ? sz * 1.18
        : isFirefly
        ? sz * 0.65
        : isButterfly
        ? sz * 0.96
        : sz * 1.2;
      const wingOffsetY = isBird ? sz * 0.08 : isDragonfly ? sz * 0.035 : sz * 0.03;
      const wingTuckScaleX = wingFoldBlend > 0.5 ? wingScale * 0.45 : wingScale;
      const wingFoldPitchY = wingFoldBlend > 0.5 ? 0.35 : 0;

      // Right wing
      _euler.set(0, -wingFoldPitchY, flapAngle, 'YXZ');
      _wingQuat.setFromEuler(_euler);
      _dummy.position.set(a.x, a.y + bodyBobY + wingOffsetY, a.z);
      _dummy.quaternion.copy(_quat).multiply(_wingQuat);
      _dummy.scale.set(wingTuckScaleX, wingScale, wingScale);
      _dummy.updateMatrix();
      this.critterRightWingMesh.setMatrixAt(i, _dummy.matrix);

      // Left wing
      _euler.set(0, wingFoldPitchY, -flapAngle, 'YXZ');
      _wingQuat.setFromEuler(_euler);
      _dummy.position.set(a.x, a.y + bodyBobY + wingOffsetY, a.z);
      _dummy.quaternion.copy(_quat).multiply(_wingQuat);
      _dummy.scale.set(wingTuckScaleX, wingScale, wingScale);
      _dummy.updateMatrix();
      this.critterLeftWingMesh.setMatrixAt(i, _dummy.matrix);

      if (glowOffsets && glowScales && glowColors) {
        let pulse = 0.72 + Math.sin(this.elapsed * 4.5 + a.glowPhase) * 0.22;
        if (isFirefly) {
          // Natural asynchronous warm pulsing glow (smooth lantern rise & slow fade)
          const cycle = (this.elapsed * 0.58 + a.glowPhase) % (Math.PI * 2);
          const wave = Math.max(0, Math.sin(cycle));
          pulse = 0.14 + Math.pow(wave, 2.4) * 0.92;
        }
        const tailOffset = isFirefly ? -sz * 0.12 : 0;
        const gx = a.x + Math.sin(a.headingYaw) * tailOffset;
        const gz = a.z + Math.cos(a.headingYaw) * tailOffset;
        const gSz = (isFirefly ? sz * 2.35 : sz * 3.4) * (0.68 + pulse * 0.52);
        _colMix.copy(_colStart).lerp(_colEnd, a.colorMix);

        glowOffsets[i * 3] = gx;
        glowOffsets[i * 3 + 1] = a.y + bodyBobY - sz * 0.01;
        glowOffsets[i * 3 + 2] = gz;
        glowScales[i * 2] = gSz;
        glowScales[i * 2 + 1] = gSz;
        glowColors[i * 4] = _colMix.r;
        glowColors[i * 4 + 1] = _colMix.g;
        glowColors[i * 4 + 2] = _colMix.b;
        glowColors[i * 4 + 3] = pulse;
      }
    }

    this.critterBodyMesh.instanceMatrix.needsUpdate = true;
    this.critterLeftWingMesh.instanceMatrix.needsUpdate = true;
    this.critterRightWingMesh.instanceMatrix.needsUpdate = true;
    if (this.critterGlowOffset && this.critterGlowScale && this.critterGlowColor) {
      this.critterGlowOffset.needsUpdate = true;
      this.critterGlowScale.needsUpdate = true;
      this.critterGlowColor.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.clearPools();
    if (this.beacon) {
      this.group.remove(this.beacon);
      this.beacon.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (mesh.material) {
          if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose());
          else mesh.material.dispose();
        }
      });
    }
  }
}

export function buildFxEmitterFallbackGroup(entityId: string, config?: FxEmitterConfig): THREE.Group {
  const g = new THREE.Group();
  g.userData.entityId = entityId;
  const meta = getFxPresetMeta(config?.preset ?? 'fire');
  g.add(buildEditorBeacon(meta.accentHex));
  return g;
}

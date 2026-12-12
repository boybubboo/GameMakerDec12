import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn,
  If,
  attribute,
  clamp,
  cos,
  dot,
  float,
  fract,
  mix,
  normalWorld,
  positionWorld,
  sin,
  smoothstep,
  texture,
  uniform,
  uv,
  vec3,
  vec4,
} from 'three/tsl';
import type { WeatherKind } from '../../types/maker';

export const RESET_SNOW_ACCUMULATION_EVENT = 'maker:reset-snow-accumulation';

export function dispatchResetSnowAccumulation(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(RESET_SNOW_ACCUMULATION_EVENT));
  }
}

function createSharedSnowUniforms() {
  return {
    uSnowCoverage: uniform(0),
    uSnowTint: uniform(new THREE.Color('#EEF5FF')),
    uSnowShadowTint: uniform(new THREE.Color('#C8DCF2')),
    uSnowWindDir: uniform(new THREE.Vector2(0.84, 0.54)),
    uFallAmount: uniform(0),
    uRainWetness: uniform(0),
    uRainDropRate: uniform(0),
    uWetTime: uniform(0),
  };
}

export type SharedSnowUniforms = ReturnType<typeof createSharedSnowUniforms>;

let _snowUniforms: SharedSnowUniforms | null = null;

/**
 * Shared global TSL snow, rain-wetness & seasonal foliage uniforms so terrain, mountains, roads,
 * grass, trees, rocks, bushes, roofs, and distant vista mountains all respond cohesively with zero recompiles.
 */
export function getSharedSnowUniforms(): SharedSnowUniforms {
  if (_snowUniforms) return _snowUniforms;
  _snowUniforms = createSharedSnowUniforms();
  return _snowUniforms;
}

export function syncWorldSnowCoverage(coverage: number, windDirX = 0.84, windDirZ = 0.54): void {
  const u = getSharedSnowUniforms();
  u.uSnowCoverage.value = THREE.MathUtils.clamp(coverage, 0, 1);
  u.uSnowWindDir.value.set(windDirX, windDirZ);
}

export function syncWorldFallFoliage(amount: number): void {
  const u = getSharedSnowUniforms();
  u.uFallAmount.value = THREE.MathUtils.clamp(amount, 0, 1);
}

export function syncWorldRainWetness(wetness: number, rainDropRate: number, elapsedTime: number): void {
  const u = getSharedSnowUniforms();
  u.uRainWetness.value = THREE.MathUtils.clamp(wetness, 0, 1);
  u.uRainDropRate.value = THREE.MathUtils.clamp(rainDropRate, 0, 1);
  u.uWetTime.value = elapsedTime;
}

export interface WorldSnowMaskOptions {
  isFoliage?: boolean;
  isLeafCard?: boolean;
  isEvergreen?: boolean;
  isBranch?: boolean;
  slopeStrength?: number;
  heightBoost?: number;
}

/**
 * Computes a world-space top-down snow accumulation mask [0..1] using world normal + organic
 * multi-frequency snow drift patches so snow settles naturally on upward faces, ridges, leaves,
 * bare winter branches, bushes, rocks, and roofs before deepening into a full winter blanket.
 */
export function computeWorldSnowMaskTsl(opts: WorldSnowMaskOptions = {}) {
  const isFoliage = Boolean(opts.isFoliage);
  const isBranch = Boolean(opts.isBranch);
  const slopeStrength = opts.slopeStrength ?? (isFoliage ? 0.72 : isBranch ? 0.88 : 0.92);
  const heightBoost = opts.heightBoost ?? 0.08;

  return Fn(() => {
    const u = getSharedSnowUniforms();
    const maskOut = float(0.0).toVar();
    If(u.uSnowCoverage.greaterThan(0.002), () => {
      const wp = positionWorld;
      const nW = normalWorld.normalize();

      // Lightweight multi-frequency organic drift noise (zero texture fetches)
      const n1 = sin(wp.x.mul(0.19).add(cos(wp.z.mul(0.16)).mul(1.35)))
        .mul(cos(wp.z.mul(0.21).sub(wp.x.mul(0.13))))
        .mul(0.5)
        .add(0.5);
      const n2 = sin(wp.x.mul(0.82).sub(wp.z.mul(0.71)).add(1.4))
        .mul(cos(wp.x.mul(0.57).add(wp.z.mul(0.93))))
        .mul(0.5)
        .add(0.5);
      const driftNoise = n1.mul(0.64).add(n2.mul(0.36));

      // Subtle elevation bonus so mountains & upper boughs frost slightly earlier than lowlands
      const elevBonus = clamp(wp.y.sub(1.0).mul(0.032), -0.06, 0.24).mul(heightBoost > 0 ? 1.0 : 0.0);
      const effCov = clamp(
        u.uSnowCoverage.add(elevBonus.mul(u.uSnowCoverage)).add(isBranch ? u.uSnowCoverage.mul(0.14) : float(0.0)),
        0.0,
        1.0
      );

      // Bare tree branches catch a crisp, generous ribbon of snow along their upward-facing tops
      const upLo = isFoliage ? float(-0.08) : isBranch ? float(0.08) : float(0.26);
      const upHi = isFoliage ? float(0.62) : isBranch ? float(0.54) : float(0.78);
      const upFacing = smoothstep(
        mix(upLo, isBranch ? float(-0.02) : float(-0.22), effCov.mul(0.65)),
        upHi,
        nW.y.add(driftNoise.sub(0.5).mul(isBranch ? 0.18 : 0.26))
      );

      const threshold = float(1.0).sub(effCov);
      const patchMask = smoothstep(
        threshold.sub(isBranch ? 0.34 : 0.24),
        threshold.add(0.16),
        driftNoise.mul(isBranch ? 0.42 : 0.58).add(upFacing.mul(isBranch ? 0.78 : 0.56))
      );

      const slopeFactor = mix(float(1.0), upFacing, float(slopeStrength));
      maskOut.assign(
        clamp(patchMask.mul(slopeFactor).mul(smoothstep(0.0, 0.14, u.uSnowCoverage)), 0.0, isBranch ? 0.98 : 0.94)
      );
    });
    return maskOut;
  })();
}

interface WinterDeciduousCache {
  foliage: THREE.Object3D[];
  proxies: THREE.Object3D[];
  trunks: Array<{ mesh: THREE.Mesh; origCastShadow: boolean }>;
  lastChildCount: number;
  lastAppliedWinter: boolean | null;
}

const _winterDeciduousCache = new WeakMap<THREE.Object3D, WinterDeciduousCache>();

/**
 * Enforces winter dormancy on oak & birch trees across the island and distant vista:
 * hides deciduous leaves & leafy shadow proxies while enabling crisp bare-branch shadows
 * on oak/birch trunks so only snow-dusted branches remain in winter.
 */
export function syncWinterDeciduousTrees(
  root: THREE.Object3D | null | undefined,
  isWinter: boolean
): void {
  if (!root) return;
  let cache = _winterDeciduousCache.get(root);
  // Count direct + 2nd-level children so async vista/forest additions trigger a clean refresh
  let sigCount = root.children.length;
  for (let i = 0; i < root.children.length; i++) {
    sigCount += root.children[i].children.length * 7;
  }

  if (!cache || cache.lastChildCount !== sigCount) {
    const foliage: THREE.Object3D[] = [];
    const proxies: THREE.Object3D[] = [];
    const trunks: Array<{ mesh: THREE.Mesh; origCastShadow: boolean }> = [];
    root.traverse((obj) => {
      if (obj.userData?.isWinterDeciduousFoliage) {
        foliage.push(obj);
      } else if (obj.userData?.isWinterDeciduousShadowProxy) {
        proxies.push(obj);
      } else if (obj.userData?.isWinterDeciduousTrunk && (obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        const orig =
          typeof m.userData.__origCastShadow === 'boolean'
            ? (m.userData.__origCastShadow as boolean)
            : m.castShadow;
        m.userData.__origCastShadow = orig;
        trunks.push({ mesh: m, origCastShadow: orig });
      }
    });
    cache = {
      foliage,
      proxies,
      trunks,
      lastChildCount: sigCount,
      lastAppliedWinter: null,
    };
    _winterDeciduousCache.set(root, cache);
  }

  if (cache.lastAppliedWinter === isWinter) return;
  cache.lastAppliedWinter = isWinter;

  for (let i = 0; i < cache.foliage.length; i++) {
    cache.foliage[i].visible = !isWinter;
  }
  for (let i = 0; i < cache.proxies.length; i++) {
    cache.proxies[i].visible = !isWinter;
  }
  for (let i = 0; i < cache.trunks.length; i++) {
    const entry = cache.trunks[i];
    entry.mesh.castShadow = isWinter ? true : entry.origCastShadow;
  }
}

/**
 * Blends seasonal autumn foliage palette (wide range of deep orange to deep brown canopies;
 * yellow/orange/red individual leaves, while keeping evergreen conifers green) and crisp
 * powdery snow albedo over any linear RGB TSL color node.
 */
export function applyWorldSnowRgbTsl(baseRgbNode: unknown, opts: WorldSnowMaskOptions = {}) {
  const isFoliage = Boolean(opts.isFoliage);
  const isLeafCard = Boolean(opts.isLeafCard);
  const isEvergreen = Boolean(opts.isEvergreen);
  return Fn(() => {
    const u = getSharedSnowUniforms();
    const out = vec3(baseRgbNode as THREE.Vector3).toVar();

    if ((isFoliage || isLeafCard) && !isEvergreen) {
      If(u.uFallAmount.greaterThan(0.002), () => {
        const wp = positionWorld;
        // Preserve original lighting, veins, and vertical gradient luminance contrast
        const lum = clamp(
          dot(out, vec3(0.299, 0.587, 0.114)).mul(2.05),
          0.36,
          1.26
        );
        // Multi-scale signed waves [-1..1] across trees, canopy puffs/lobes, and individual leaves
        const nTreeA = sin(wp.x.mul(0.17).add(cos(wp.z.mul(0.15)).mul(1.85))).mul(
          cos(wp.z.mul(0.19).sub(wp.x.mul(0.14)))
        );
        const nTreeB = sin(wp.x.mul(0.39).sub(wp.z.mul(0.33)).add(1.4)).mul(
          cos(wp.x.mul(0.29).add(wp.z.mul(0.42)))
        );
        const nLobe = sin(wp.x.mul(0.95).add(wp.y.mul(1.15)).sub(wp.z.mul(0.88)));
        const nLeaf = fract(
          sin(dot(wp, vec3(12.9898, 78.233, 37.719))).mul(43758.5453)
        );

        if (isLeafCard) {
          // Leaves hue range: Golden Yellow -> Vibrant Tangerine Orange -> Crimson Autumn Red
          const rawLeaf = nTreeA
            .mul(0.28)
            .add(nLobe.mul(0.32))
            .add(nLeaf.sub(0.5).mul(1.15))
            .mul(0.5)
            .add(0.5);
          const tLeaf = smoothstep(0.14, 0.86, rawLeaf);
          const colYellow = vec3(0.96, 0.66, 0.045);
          const colOrange = vec3(0.88, 0.26, 0.028);
          const colRed = vec3(0.64, 0.062, 0.032);
          const lowToMid = mix(colYellow, colOrange, smoothstep(0.0, 0.52, tLeaf));
          const leafAutumn = mix(lowToMid, colRed, smoothstep(0.46, 1.0, tLeaf)).mul(lum);
          out.assign(mix(out, leafAutumn, u.uFallAmount));
        } else {
          // Tree canopy mass range: Full contrast span from Deep Woodland Umber & Chestnut Brown
          // through Warm Sienna/Russet to Deep Burnt Copper & Vivid Deep Autumn Orange
          const rawSignal = nTreeA.mul(0.52).add(nTreeB.mul(0.36)).add(nLobe.mul(0.38));
          const tCanopy = smoothstep(-0.68, 0.68, rawSignal);

          const colDarkUmber = vec3(0.042, 0.014, 0.004);     // deep dark woodland brown (#3A1E0E)
          const colChestnutBrown = vec3(0.105, 0.032, 0.007); // rich chocolate/chestnut brown (#5B3016)
          const colSiennaBrown = vec3(0.215, 0.056, 0.009);   // warm sienna/cinnamon brown (#7E411A)
          const colBurntOrange = vec3(0.42, 0.088, 0.008);    // deep burnt copper orange (#AC5018)
          const colDeepOrange = vec3(0.68, 0.145, 0.009);     // rich deep autumn orange (#D6661A)

          const c01 = mix(colDarkUmber, colChestnutBrown, smoothstep(0.0, 0.28, tCanopy));
          const c12 = mix(c01, colSiennaBrown, smoothstep(0.24, 0.54, tCanopy));
          const c23 = mix(c12, colBurntOrange, smoothstep(0.48, 0.78, tCanopy));
          const canopyAutumn = mix(c23, colDeepOrange, smoothstep(0.72, 1.0, tCanopy)).mul(lum);
          out.assign(mix(out, canopyAutumn, u.uFallAmount));
        }
      });
    }

    If(u.uSnowCoverage.greaterThan(0.002), () => {
      const mask = computeWorldSnowMaskTsl(opts);
      const wp = positionWorld;
      const microTone = sin(wp.x.mul(1.7).add(wp.z.mul(1.3))).mul(0.025).add(0.985);
      const snowRgb = vec3(u.uSnowTint.r, u.uSnowTint.g, u.uSnowTint.b).mul(microTone);
      out.assign(mix(out, snowRgb, mask));
    });
    return out;
  })();
}

/**
 * Tracks real-time snow buildup on world surfaces as snow falls, supports instant slider scrubbing,
 * "Fresh Dusting" reset, and smooth thawing when switching away from Snow weather.
 */
export class SnowAccumulationController {
  public coverage = 0;
  private initialized = false;
  private lastWeather: WeatherKind = 'none';
  private lastTargetSlider = -1;

  public resetToFreshDusting(): void {
    this.coverage = 0.02;
  }

  public update(
    dt: number,
    weather: WeatherKind,
    targetSlider: number | undefined,
    autoAccumulate: boolean | undefined,
    wind: number
  ): number {
    const clampedTarget = THREE.MathUtils.clamp(targetSlider ?? 0.78, 0, 1);
    const useAuto = autoAccumulate ?? true;

    if (!this.initialized) {
      this.initialized = true;
      this.lastWeather = weather;
      this.lastTargetSlider = clampedTarget;
      // On initial load into an already-snowy level, start with visible dusting if auto, or full target if manual
      this.coverage = weather === 'snow' ? (useAuto ? Math.min(clampedTarget, 0.34) : clampedTarget) : 0;
      return this.coverage;
    }

    if (weather !== 'snow') {
      this.lastWeather = weather;
      // Smooth natural melt when switching weather away from snow
      if (this.coverage > 0.0005) {
        this.coverage = Math.max(0, this.coverage - dt * 0.28);
      } else {
        this.coverage = 0;
      }
      return this.coverage;
    }

    // Just switched into snow weather: start with gentle dusting and build up smoothly
    if (this.lastWeather !== 'snow') {
      this.lastWeather = 'snow';
      this.lastTargetSlider = clampedTarget;
      if (useAuto) {
        this.coverage = Math.max(this.coverage, Math.min(clampedTarget, 0.06));
      } else {
        this.coverage = clampedTarget;
      }
      return this.coverage;
    }

    const sliderChanged = Math.abs(clampedTarget - this.lastTargetSlider) > 0.004;
    if (sliderChanged) {
      this.lastTargetSlider = clampedTarget;
      // Instant responsive scrub when user moves Snow Cover slider
      this.coverage = clampedTarget;
      return this.coverage;
    }

    if (!useAuto) {
      this.coverage = THREE.MathUtils.damp(this.coverage, clampedTarget, 7.0, dt);
      return this.coverage;
    }

    // Gradual realistic snowfall buildup (~28–36s from bare ground to full target blanket)
    if (this.coverage < clampedTarget) {
      const rate = 0.024 + THREE.MathUtils.clamp(wind, 0, 2) * 0.008;
      this.coverage = Math.min(clampedTarget, this.coverage + dt * rate);
    } else if (this.coverage > clampedTarget) {
      this.coverage = THREE.MathUtils.damp(this.coverage, clampedTarget, 3.5, dt);
    }

    return this.coverage;
  }
}

let _cachedSnowflakeTex: THREE.Texture | null = null;
let _cachedSnowWispTex: THREE.CanvasTexture | null = null;

export function getSnowflakeSpriteTexture(): THREE.Texture {
  if (_cachedSnowflakeTex) return _cachedSnowflakeTex;
  if (typeof document === 'undefined') {
    const data = new Uint8Array([255, 255, 255, 255]);
    const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
    tex.needsUpdate = true;
    _cachedSnowflakeTex = tex;
    return tex;
  }
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size * 0.5;
    // Crisp, tangible icy snow crystal flake with tight edge instead of a soft blurred sphere
    const grad = ctx.createRadialGradient(cx, cx, 0, cx, cx, cx);
    grad.addColorStop(0, 'rgba(255,255,255,1.0)');
    grad.addColorStop(0.46, 'rgba(252,254,255,1.0)');
    grad.addColorStop(0.64, 'rgba(238,247,255,0.94)');
    grad.addColorStop(0.76, 'rgba(225,240,255,0.22)');
    grad.addColorStop(1, 'rgba(220,238,255,0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Subtle crisp 6-point snow crystal glint inside the solid flake core
    ctx.save();
    ctx.translate(cx, cx);
    ctx.strokeStyle = 'rgba(255,255,255,0.96)';
    ctx.lineWidth = 2.0;
    ctx.lineCap = 'round';
    for (let a = 0; a < 3; a++) {
      ctx.rotate(Math.PI / 3);
      ctx.beginPath();
      ctx.moveTo(-cx * 0.52, 0);
      ctx.lineTo(cx * 0.52, 0);
      ctx.stroke();
    }
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  _cachedSnowflakeTex = tex;
  return tex;
}

let _cachedFallingLeafTex: THREE.CanvasTexture | null = null;

export function getFallingLeafSpriteTexture(): THREE.CanvasTexture {
  if (_cachedFallingLeafTex) return _cachedFallingLeafTex;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.translate(size * 0.5, size * 0.5);
    ctx.rotate(-0.35);

    // Crisp stylized pointed autumn leaf silhouette (white so vertex colors tint yellow/orange/red)
    ctx.fillStyle = 'rgba(255,255,255,0.98)';
    ctx.beginPath();
    ctx.moveTo(0, -size * 0.38);
    ctx.bezierCurveTo(size * 0.26, -size * 0.24, size * 0.28, size * 0.12, 0, size * 0.34);
    ctx.bezierCurveTo(-size * 0.28, size * 0.12, -size * 0.26, -size * 0.24, 0, -size * 0.38);
    ctx.closePath();
    ctx.fill();

    // Subtle stem & midrib vein
    ctx.strokeStyle = 'rgba(215,190,165,0.92)';
    ctx.lineWidth = 2.0;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -size * 0.26);
    ctx.lineTo(0, size * 0.42);
    ctx.stroke();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  _cachedFallingLeafTex = tex;
  return tex;
}

export function getSnowDriftWispTexture(): THREE.CanvasTexture {
  if (_cachedSnowWispTex) return _cachedSnowWispTex;
  const w = 128;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    // Elongated soft wind-sheared snow spindrift cloudlet
    ctx.save();
    ctx.translate(w * 0.5, h * 0.5);
    ctx.scale(1.0, 0.44);
    const g1 = ctx.createRadialGradient(0, 0, 2, 0, 0, w * 0.48);
    g1.addColorStop(0, 'rgba(255,255,255,0.58)');
    g1.addColorStop(0.45, 'rgba(236,246,255,0.32)');
    g1.addColorStop(0.8, 'rgba(220,238,255,0.09)');
    g1.addColorStop(1, 'rgba(215,235,255,0.0)');
    ctx.fillStyle = g1;
    ctx.beginPath();
    ctx.arc(0, 0, w * 0.48, 0, Math.PI * 2);
    ctx.fill();

    // Secondary offset tuft for organic ragged drift feel
    const g2 = ctx.createRadialGradient(-w * 0.16, -h * 0.1, 1, -w * 0.16, -h * 0.1, w * 0.32);
    g2.addColorStop(0, 'rgba(255,255,255,0.36)');
    g2.addColorStop(1, 'rgba(225,240,255,0.0)');
    ctx.fillStyle = g2;
    ctx.beginPath();
    ctx.arc(-w * 0.16, -h * 0.1, w * 0.32, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  _cachedSnowWispTex = tex;
  return tex;
}

interface DriftCell {
  active: boolean;
  age: number;
  duration: number;
  cooldown: number;
  originX: number;
  originY: number;
  originZ: number;
  radiusXZ: number;
  radiusY: number;
  speedMult: number;
  swirlPhase: number;
  peakStrength: number;
  flakeStart: number;
  flakeCount: number;
  wispStart: number;
  wispCount: number;
}

interface DriftParticleSeed {
  lx: number;
  ly: number;
  lz: number;
  phase: number;
  scale: number;
  speedJitter: number;
}

const _driftDummyObj = new THREE.Object3D();
const _driftCamQuat = new THREE.Quaternion();
const _driftRollQuat = new THREE.Quaternion();
const _driftZAxis = new THREE.Vector3(0, 0, 1);

/**
 * Intermittent, wind-driven localized sky snow-drift system.
 * Spawns small, organic pockets/streams of wind-whipped snow crystals & misty spindrift wisps
 * across scattered regions of the sky in realistic gust sessions separated by calm lulls.
 * Uses only 2 InstancedMesh draw calls (WebGPU + WebGL compatible, zero per-frame allocations).
 */
export class SnowDriftGustSystem {
  public readonly group = new THREE.Group();
  public currentGustSurge = 0;

  private readonly cells: DriftCell[] = [];
  private readonly flakeSeeds: DriftParticleSeed[] = [];
  private readonly wispSeeds: DriftParticleSeed[] = [];
  private readonly flakeMesh: THREE.InstancedMesh;
  private readonly wispMesh: THREE.InstancedMesh;
  private readonly flakeAlphaAttr: THREE.InstancedBufferAttribute;
  private readonly wispAlphaAttr: THREE.InstancedBufferAttribute;
  private readonly flakeCountTotal: number;
  private readonly wispCountTotal: number;
  private readonly uDriftIntensity = uniform(0.68);

  // Macro session scheduler alternates between quiet lulls and active gust sessions
  private sessionActive = true;
  private sessionTimer = 4.2;
  private uploadAccumDt = 0;
  private buffersClearedInLull = true;

  constructor(cellCount = 6, flakesPerCell = 56, wispsPerCell = 14) {
    this.group.name = 'SnowDriftGustSystem';
    this.flakeCountTotal = cellCount * flakesPerCell;
    this.wispCountTotal = cellCount * wispsPerCell;

    for (let c = 0; c < cellCount; c++) {
      this.cells.push({
        active: false,
        age: 0,
        duration: 4.5,
        cooldown: 0.4 + c * 0.85 + Math.random() * 1.4,
        originX: 0,
        originY: 14,
        originZ: 0,
        radiusXZ: 10,
        radiusY: 3.5,
        speedMult: 1,
        swirlPhase: Math.random() * Math.PI * 2,
        peakStrength: 0.85,
        flakeStart: c * flakesPerCell,
        flakeCount: flakesPerCell,
        wispStart: c * wispsPerCell,
        wispCount: wispsPerCell,
      });
    }

    for (let i = 0; i < this.flakeCountTotal; i++) {
      // Cluster densely near the ribbon core with feathered tails
      const u1 = Math.random() * 2 - 1;
      const u2 = Math.random() * 2 - 1;
      const u3 = Math.random() * 2 - 1;
      this.flakeSeeds.push({
        lx: u1 * (0.4 + Math.random() * 0.85),
        ly: u2 * (0.35 + Math.random() * 0.65),
        lz: u3 * (0.4 + Math.random() * 0.75),
        phase: Math.random() * Math.PI * 2,
        scale: 0.048 + Math.random() * 0.068,
        speedJitter: 0.78 + Math.random() * 0.48,
      });
    }

    for (let i = 0; i < this.wispCountTotal; i++) {
      this.wispSeeds.push({
        lx: (Math.random() * 2 - 1) * 0.9,
        ly: (Math.random() * 2 - 1) * 0.55,
        lz: (Math.random() * 2 - 1) * 0.75,
        phase: Math.random() * Math.PI * 2,
        scale: 2.8 + Math.random() * 3.8,
        speedJitter: 0.85 + Math.random() * 0.34,
      });
    }

    const flakeGeo = new THREE.PlaneGeometry(1, 1);
    const flakeAlphas = new Float32Array(this.flakeCountTotal);
    this.flakeAlphaAttr = new THREE.InstancedBufferAttribute(flakeAlphas, 1);
    this.flakeAlphaAttr.setUsage(THREE.DynamicDrawUsage);
    flakeGeo.setAttribute('aDriftAlpha', this.flakeAlphaAttr);

    const flakeTex = getSnowflakeSpriteTexture();
    const flakeMat = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const flakeSample = texture(flakeTex, uv());
    const flakeAlphaNode = attribute('aDriftAlpha', 'float');
    flakeMat.colorNode = vec4(vec3(0.99, 1.0, 1.0), float(1.0));
    flakeMat.opacityNode = flakeSample.a.mul(flakeAlphaNode).mul(1.0);

    this.flakeMesh = new THREE.InstancedMesh(flakeGeo, flakeMat, this.flakeCountTotal);
    this.flakeMesh.frustumCulled = false;
    this.flakeMesh.renderOrder = 14;

    const wispGeo = new THREE.PlaneGeometry(2.1, 0.95);
    const wispAlphas = new Float32Array(this.wispCountTotal);
    this.wispAlphaAttr = new THREE.InstancedBufferAttribute(wispAlphas, 1);
    this.wispAlphaAttr.setUsage(THREE.DynamicDrawUsage);
    wispGeo.setAttribute('aDriftAlpha', this.wispAlphaAttr);

    const wispTex = getSnowDriftWispTexture();
    const wispMat = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const wispSample = texture(wispTex, uv());
    const wispAlphaNode = attribute('aDriftAlpha', 'float');
    wispMat.colorNode = vec4(vec3(0.92, 0.96, 1.0), float(1.0));
    wispMat.opacityNode = wispSample.a.mul(wispAlphaNode).mul(0.36);

    this.wispMesh = new THREE.InstancedMesh(wispGeo, wispMat, this.wispCountTotal);
    this.wispMesh.frustumCulled = false;
    this.wispMesh.renderOrder = 13;

    // Initialize all instances collapsed/invisible
    _driftDummyObj.position.set(0, -500, 0);
    _driftDummyObj.scale.setScalar(0.0001);
    _driftDummyObj.updateMatrix();
    for (let i = 0; i < this.flakeCountTotal; i++) {
      this.flakeMesh.setMatrixAt(i, _driftDummyObj.matrix);
    }
    for (let i = 0; i < this.wispCountTotal; i++) {
      this.wispMesh.setMatrixAt(i, _driftDummyObj.matrix);
    }
    this.flakeMesh.instanceMatrix.needsUpdate = true;
    this.wispMesh.instanceMatrix.needsUpdate = true;

    this.group.add(this.wispMesh, this.flakeMesh);
  }

  private spawnCell(
    cell: DriftCell,
    centerX: number,
    centerY: number,
    centerZ: number,
    wind: number,
    driftIntensity: number
  ): void {
    // Place each drift pocket in a localized area of the sky & upper ridges around the viewer
    const angle = Math.random() * Math.PI * 2;
    const dist = 12 + Math.random() * 44;
    cell.active = true;
    cell.age = 0;
    cell.duration = THREE.MathUtils.lerp(5.8, 3.0, THREE.MathUtils.clamp(wind * 0.45, 0, 1)) + Math.random() * 2.2;
    cell.originX = centerX + Math.cos(angle) * dist - 14 * (0.4 + wind * 0.65);
    cell.originY = Math.max(4.5, centerY + 3.5 + Math.random() * 19.5);
    cell.originZ = centerZ + Math.sin(angle) * dist - 8 * (0.4 + wind * 0.65);
    cell.radiusXZ = (6.5 + Math.random() * 9.5) * (0.75 + driftIntensity * 0.45);
    cell.radiusY = 2.0 + Math.random() * 3.2;
    cell.speedMult = 0.78 + Math.random() * 0.52;
    cell.swirlPhase = Math.random() * Math.PI * 2;
    cell.peakStrength = (0.55 + Math.random() * 0.45) * driftIntensity;
  }

  public update(
    dt: number,
    elapsed: number,
    windRaw: number,
    driftIntensityRaw: number,
    camera: THREE.Camera,
    focusX: number,
    focusY: number,
    focusZ: number
  ): void {
    const driftIntensity = THREE.MathUtils.clamp(driftIntensityRaw, 0, 1);
    const wind = THREE.MathUtils.clamp(windRaw, 0, 2);
    this.uDriftIntensity.value = driftIntensity;

    if (driftIntensity <= 0.01) {
      this.group.visible = false;
      this.currentGustSurge = 0;
      return;
    }
    this.group.visible = true;

    // Intermittent macro sessions: quiet air lulls alternating with localized gust bursts
    this.sessionTimer -= dt;
    if (this.sessionTimer <= 0) {
      this.sessionActive = !this.sessionActive;
      if (this.sessionActive) {
        // Active gust session lasts ~4.5–9s
        this.sessionTimer = 4.5 + Math.random() * 4.5 + driftIntensity * 2.0;
      } else {
        // Calm lull between drift sessions lasts ~2.2–6.0s (shorter in strong gales, longer in calm air)
        const calmFactor = 1.0 - THREE.MathUtils.clamp(wind * 0.35 + driftIntensity * 0.25, 0, 0.7);
        this.sessionTimer = 2.0 + Math.random() * 4.0 * (0.55 + calmFactor);
      }
    }

    // Wind vector (matches meadow & cloud drift direction)
    const dirX = 0.84;
    const dirZ = 0.54;
    const baseSpeed = 2.2 + wind * 10.5;
    // Max simultaneous pockets in sky depends on session state + driftIntensity + wind
    const maxConcurrent = this.sessionActive
      ? Math.max(1, Math.min(this.cells.length, Math.round(1 + driftIntensity * 3.4 + wind * 0.8)))
      : driftIntensity > 0.7 && wind > 0.8
      ? 1
      : 0;

    let activeCount = 0;
    for (let c = 0; c < this.cells.length; c++) {
      if (this.cells[c].active) activeCount++;
    }

    let surgeSum = 0;
    let anyCellActive = false;
    for (let c = 0; c < this.cells.length; c++) {
      const cell = this.cells[c];
      if (!cell.active) {
        cell.cooldown -= dt;
        if (cell.cooldown <= 0 && activeCount < maxConcurrent) {
          this.spawnCell(cell, focusX, focusY, focusZ, wind, driftIntensity);
          activeCount++;
        }
      }

      if (cell.active) {
        cell.age += dt;
        if (cell.age >= cell.duration) {
          cell.active = false;
          // Randomized lull before this sky pocket can re-spawn
          cell.cooldown = 1.6 + Math.random() * (4.8 - driftIntensity * 2.0);
        } else {
          anyCellActive = true;
        }
      }
    }

    // During calm lulls with zero active pockets, skip GPU instance matrix/alpha uploads once collapsed
    if (!anyCellActive && this.buffersClearedInLull) {
      this.currentGustSurge = 0;
      return;
    }

    // Throttle GPU instance buffer uploads to ~30Hz while active
    this.uploadAccumDt += dt;
    if (anyCellActive && this.uploadAccumDt < 0.032) {
      return;
    }
    this.uploadAccumDt = 0;

    _driftCamQuat.copy(camera.quaternion);
    const flakeAlphas = this.flakeAlphaAttr.array as Float32Array;
    const wispAlphas = this.wispAlphaAttr.array as Float32Array;

    for (let c = 0; c < this.cells.length; c++) {
      const cell = this.cells[c];

      // Compute smooth bell envelope (quick gust attack, lingering wispy fade-out)
      let env = 0;
      if (cell.active) {
        const u = THREE.MathUtils.clamp(cell.age / Math.max(0.1, cell.duration), 0, 1);
        const fadeIn = THREE.MathUtils.smoothstep(u, 0.0, 0.24);
        const fadeOut = 1.0 - THREE.MathUtils.smoothstep(u, 0.52, 1.0);
        env = fadeIn * fadeOut * cell.peakStrength;
      }

      surgeSum += env;

      const travel = cell.age * baseSpeed * cell.speedMult;
      const cellCx = cell.originX + dirX * travel;
      const cellCz = cell.originZ + dirZ * travel;
      const cellCy =
        cell.originY +
        Math.sin(elapsed * (0.9 + wind * 0.5) + cell.swirlPhase) * (0.8 + wind * 0.75) -
        cell.age * (0.32 + (1.0 - Math.min(1, wind)) * 0.45);

      const windStretch = 1.0 + wind * 0.85;

      // Update swirling crystals inside this localized sky cell
      for (let k = 0; k < cell.flakeCount; k++) {
        const idx = cell.flakeStart + k;
        if (env <= 0.008) {
          flakeAlphas[idx] = 0;
          _driftDummyObj.position.set(0, -500, 0);
          _driftDummyObj.scale.setScalar(0.0001);
          _driftDummyObj.updateMatrix();
          this.flakeMesh.setMatrixAt(idx, _driftDummyObj.matrix);
          continue;
        }
        const seed = this.flakeSeeds[idx];
        const swirlT = elapsed * (1.6 + wind * 1.1) * seed.speedJitter + seed.phase;
        const along = seed.lx * cell.radiusXZ * windStretch + Math.sin(swirlT * 0.7) * 1.6;
        const across = seed.lz * cell.radiusXZ * 0.65 + Math.cos(swirlT * 0.9) * 1.3;
        const px = cellCx + dirX * along - dirZ * across;
        const pz = cellCz + dirZ * along + dirX * across;
        const py = cellCy + seed.ly * cell.radiusY + Math.sin(swirlT * 1.35) * (0.55 + wind * 0.45);

        // Soft twinkle as flakes catch sunlight/skylight
        const shimmer = 0.72 + 0.28 * Math.sin(swirlT * 2.1 + seed.phase);
        flakeAlphas[idx] = env * shimmer;

        _driftDummyObj.position.set(px, py, pz);
        _driftDummyObj.quaternion.copy(_driftCamQuat);
        const s = seed.scale * (0.8 + env * 0.45);
        _driftDummyObj.scale.set(s * (1.0 + wind * 0.42), s, 1);
        _driftDummyObj.updateMatrix();
        this.flakeMesh.setMatrixAt(idx, _driftDummyObj.matrix);
      }

      // Update soft wind-blown snow mist wisps inside this localized sky cell
      for (let k = 0; k < cell.wispCount; k++) {
        const idx = cell.wispStart + k;
        if (env <= 0.008) {
          wispAlphas[idx] = 0;
          _driftDummyObj.position.set(0, -500, 0);
          _driftDummyObj.scale.setScalar(0.0001);
          _driftDummyObj.updateMatrix();
          this.wispMesh.setMatrixAt(idx, _driftDummyObj.matrix);
          continue;
        }
        const seed = this.wispSeeds[idx];
        const swirlT = elapsed * (0.85 + wind * 0.65) * seed.speedJitter + seed.phase;
        const along = seed.lx * cell.radiusXZ * windStretch;
        const across = seed.lz * cell.radiusXZ * 0.55;
        const px = cellCx + dirX * along - dirZ * across;
        const pz = cellCz + dirZ * along + dirX * across;
        const py = cellCy + seed.ly * cell.radiusY + Math.sin(swirlT) * 0.9;

        wispAlphas[idx] = env * (0.7 + 0.3 * Math.sin(swirlT));
        _driftDummyObj.position.set(px, py, pz);
        _driftRollQuat.setFromAxisAngle(_driftZAxis, -0.14 * wind + Math.sin(swirlT * 0.6) * 0.12);
        _driftDummyObj.quaternion.copy(_driftCamQuat).multiply(_driftRollQuat);
        const s = seed.scale * (0.85 + wind * 0.28);
        _driftDummyObj.scale.set(s * (1.0 + wind * 0.35), s * 0.78, 1);
        _driftDummyObj.updateMatrix();
        this.wispMesh.setMatrixAt(idx, _driftDummyObj.matrix);
      }
    }

    this.buffersClearedInLull = !anyCellActive;
    this.currentGustSurge = THREE.MathUtils.clamp(surgeSum * 0.45, 0, 1.5);
    this.flakeAlphaAttr.needsUpdate = true;
    this.wispAlphaAttr.needsUpdate = true;
    this.flakeMesh.instanceMatrix.needsUpdate = true;
    this.wispMesh.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    this.flakeMesh.geometry.dispose();
    (this.flakeMesh.material as THREE.Material).dispose();
    this.wispMesh.geometry.dispose();
    (this.wispMesh.material as THREE.Material).dispose();
  }
}

/**
 * Builds a classic pointed botanical leaf geometry formed by two smooth symmetric curves joining
 * at both the stem end and the pointed apex tip, with subtle 3D midrib cupping and natural arch.
 */
export function createCurvedLeafGeometry(
  width = 0.24,
  length = 0.44,
  cupDepth = 0.022
): THREE.BufferGeometry {
  const hw = width * 0.5;
  const hl = length * 0.5;
  // 13 vertices along 5 span stations (stem tip, lower curve, widest mid belly, upper curve, apex tip)
  // Two symmetric parabolic/sine curves joining cleanly at both ends: w(t) = sin(pi * t)^0.88
  const stations = [
    { t: 0.0, w: 0.0, arch: 0.0 },
    { t: 0.23, w: 0.66, arch: 0.45 },
    { t: 0.5, w: 1.0, arch: 0.85 },
    { t: 0.77, w: 0.64, arch: 0.52 },
    { t: 1.0, w: 0.0, arch: -0.15 },
  ];

  const positions: number[] = [];
  const uvs: number[] = [];

  // 0: Stem end point (two curves meet here)
  positions.push(0, 0.004, -hl);
  uvs.push(0.5, 0.0);

  // 1..9: 3 interior stations × (left curve edge, center midrib vein, right curve edge)
  for (let s = 1; s <= 3; s++) {
    const st = stations[s];
    const z = -hl + st.t * length;
    const xEdge = hw * st.w;
    const yMid = st.arch * cupDepth * 0.55;
    const yEdge = yMid + st.w * cupDepth;

    // Left curve vertex
    positions.push(-xEdge, yEdge, z);
    uvs.push(0.5 - 0.5 * st.w, st.t);

    // Center midrib vertex
    positions.push(0, yMid, z);
    uvs.push(0.5, st.t);

    // Right curve vertex
    positions.push(xEdge, yEdge, z);
    uvs.push(0.5 + 0.5 * st.w, st.t);
  }

  // 10: Pointed apex tip (two curves meet here)
  positions.push(0, 0.002, hl);
  uvs.push(0.5, 1.0);

  const indices = [
    // Stem fan (station 0 -> station 1: L=1, M=2, R=3)
    0, 1, 2,
    0, 2, 3,
    // Segment 1 -> 2 (L1=1, M1=2, R1=3 -> L2=4, M2=5, R2=6)
    1, 4, 5,
    1, 5, 2,
    2, 5, 6,
    2, 6, 3,
    // Segment 2 -> 3 (L2=4, M2=5, R2=6 -> L3=7, M3=8, R3=9)
    4, 7, 8,
    4, 8, 5,
    5, 8, 9,
    5, 9, 6,
    // Apex fan (station 3: L3=7, M3=8, R3=9 -> tip=10)
    7, 10, 8,
    8, 10, 9,
  ];

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

interface FallingLeafParticle {
  x: number;
  y: number;
  z: number;
  fallSpeed: number;
  swayAmpX: number;
  swayAmpZ: number;
  swayFreq: number;
  phase: number;
  tumbleSpeedX: number;
  tumbleSpeedY: number;
  tumbleSpeedZ: number;
  scale: number;
}

const _leafDummy = new THREE.Object3D();

/**
 * 3D tumbling autumn leaf snowfall/drift system using a single `THREE.InstancedMesh` of classic
 * two-curve pointed leaves in a vivid yellow/orange/red palette.
 * Supports live density control (`amount` from `0 = None` to `1 = Lots`, up to 420 leaves).
 */
export class FallLeafDriftSystem {
  public readonly group = new THREE.Group();
  private readonly maxLeaves: number;
  private readonly mesh: THREE.InstancedMesh;
  private readonly particles: FallingLeafParticle[] = [];
  private initializedFocus = false;

  constructor(maxLeaves = 420) {
    this.group.name = 'FallLeafDriftSystem';
    this.maxLeaves = maxLeaves;

    const geo = createCurvedLeafGeometry(0.23, 0.41, 0.028);
    const mat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      roughness: 0.78,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });

    this.mesh = new THREE.InstancedMesh(geo, mat, maxLeaves);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;

    const palette = [
      new THREE.Color('#FACC15'), // golden yellow
      new THREE.Color('#F59E0B'), // warm amber gold
      new THREE.Color('#FB923C'), // bright tangerine
      new THREE.Color('#EA580C'), // deep autumn orange
      new THREE.Color('#C2410C'), // russet burnt orange
      new THREE.Color('#EF4444'), // bright scarlet red
      new THREE.Color('#DC2626'), // crimson maple red
      new THREE.Color('#991B1B'), // deep burgundy red
    ];
    const cTmp = new THREE.Color();

    for (let i = 0; i < maxLeaves; i++) {
      this.particles.push({
        x: (Math.random() - 0.5) * 88,
        y: 0.5 + Math.random() * 21,
        z: (Math.random() - 0.5) * 88,
        fallSpeed: 1.05 + Math.random() * 0.95,
        swayAmpX: 0.85 + Math.random() * 1.45,
        swayAmpZ: 0.75 + Math.random() * 1.35,
        swayFreq: 0.9 + Math.random() * 1.15,
        phase: Math.random() * Math.PI * 2,
        tumbleSpeedX: (Math.random() - 0.5) * 2.8,
        tumbleSpeedY: (Math.random() - 0.5) * 2.4,
        tumbleSpeedZ: (Math.random() - 0.5) * 2.6,
        scale: 0.78 + Math.random() * 0.68,
      });

      cTmp
        .copy(palette[i % palette.length])
        .offsetHSL((Math.random() - 0.5) * 0.03, (Math.random() - 0.5) * 0.1, (Math.random() - 0.5) * 0.08);
      this.mesh.setColorAt(i, cTmp);
    }
    if (this.mesh.instanceColor) {
      this.mesh.instanceColor.needsUpdate = true;
    }

    this.group.add(this.mesh);
  }

  public update(
    dt: number,
    elapsed: number,
    windRaw: number,
    amountRaw: number,
    focusX: number,
    focusY: number,
    focusZ: number
  ): void {
    const amount = THREE.MathUtils.clamp(amountRaw, 0, 1);
    const activeCount = Math.round(
      amount <= 0.005 ? 0 : Math.min(this.maxLeaves, Math.max(8, Math.pow(amount, 0.9) * this.maxLeaves))
    );

    if (activeCount <= 0) {
      this.mesh.visible = false;
      this.mesh.count = 0;
      return;
    }

    this.mesh.visible = true;
    this.mesh.count = activeCount;

    const halfSpan = 44;
    const minY = Math.max(-1.0, focusY - 2.5);
    const maxY = Math.max(16, focusY + 19.5);
    const wind = THREE.MathUtils.clamp(windRaw, 0, 2.5);
    const stepDt = Math.min(0.1, dt);

    if (!this.initializedFocus) {
      this.initializedFocus = true;
      for (let i = 0; i < this.maxLeaves; i++) {
        const p = this.particles[i];
        p.x = focusX + (Math.random() - 0.5) * halfSpan * 2;
        p.y = minY + 1.0 + Math.random() * (maxY - minY);
        p.z = focusZ + (Math.random() - 0.5) * halfSpan * 2;
      }
    }

    for (let i = 0; i < activeCount; i++) {
      const p = this.particles[i];
      const t = elapsed * p.swayFreq + p.phase;

      // Gentlependulum glide + wind drift
      const glideLift = Math.sin(t * 1.7) * 0.28;
      p.y -= (p.fallSpeed + glideLift) * stepDt;
      p.x += (Math.sin(t) * p.swayAmpX + wind * 1.15) * stepDt;
      p.z += (Math.cos(t * 0.84 + p.phase) * p.swayAmpZ + wind * 0.62) * stepDt;

      // Respawn above viewer when leaf touches ground
      if (p.y < minY) {
        p.y = maxY - Math.random() * 3.5;
        p.x = focusX + (Math.random() - 0.5) * halfSpan * 2;
        p.z = focusZ + (Math.random() - 0.5) * halfSpan * 2;
      }

      // Keep leaves wrapped inside local box around hero/camera
      if (p.x < focusX - halfSpan) p.x += halfSpan * 2;
      else if (p.x > focusX + halfSpan) p.x -= halfSpan * 2;
      if (p.z < focusZ - halfSpan) p.z += halfSpan * 2;
      else if (p.z > focusZ + halfSpan) p.z -= halfSpan * 2;

      _leafDummy.position.set(p.x, p.y, p.z);
      _leafDummy.rotation.set(
        elapsed * p.tumbleSpeedX + Math.sin(t) * 0.65,
        elapsed * p.tumbleSpeedY + p.phase,
        elapsed * p.tumbleSpeedZ + Math.cos(t * 0.9) * 0.65
      );
      _leafDummy.scale.setScalar(p.scale);
      _leafDummy.updateMatrix();
      this.mesh.setMatrixAt(i, _leafDummy.matrix);
    }

    this.mesh.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

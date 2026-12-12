import * as THREE from 'three';
import { SpriteNodeMaterial, StorageTexture, type WebGPURenderer } from 'three/webgpu';
import {
  Fn,
  If,
  atan,
  clamp,
  cos,
  float,
  floor,
  fract,
  instanceIndex,
  instancedArray,
  int,
  ivec2,
  length,
  max,
  min,
  mix,
  mod,
  modelViewMatrix,
  select,
  sin,
  smoothstep,
  texture,
  textureStore,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { WeatherKind } from '../../types/maker';
import { getSnowflakeSpriteTexture } from '../world/snowWeatherSystem';

function isWebGpuActive(renderer: WebGPURenderer | null | undefined): boolean {
  return Boolean((renderer as unknown as { backend?: { isWebGPUBackend?: boolean } })?.backend?.isWebGPUBackend);
}

// ============================================================================
// 1. GPU Compute 2D Wave-Equation Water Ripple System (instancedArray + StorageTexture)
// ============================================================================

const RIPPLE_GRID = 64;
const RIPPLE_WORLD_EXTENT = 32.0; // 32m toroidal world patch (~0.5m texel resolution)

interface RippleSplashImpulse {
  x: number;
  z: number;
  strength: number;
  radius: number;
}

class SharedWaterRippleState {
  public readonly uExtent = uniform(RIPPLE_WORLD_EXTENT);
  public readonly uStrength = uniform(1.0);
  public readonly fallbackData: Uint8Array;
  public readonly fallbackTexture: THREE.DataTexture;
  public readonly textureNode: ReturnType<typeof texture<'vec4'>>;

  constructor() {
    this.fallbackData = new Uint8Array(RIPPLE_GRID * RIPPLE_GRID * 4);
    for (let i = 0; i < RIPPLE_GRID * RIPPLE_GRID; i++) {
      const o = i * 4;
      this.fallbackData[o] = 128; // height (0.5 = flat)
      this.fallbackData[o + 1] = 128; // nx (0.5 = 0)
      this.fallbackData[o + 2] = 128; // nz (0.5 = 0)
      this.fallbackData[o + 3] = 255;
    }
    this.fallbackTexture = new THREE.DataTexture(
      this.fallbackData,
      RIPPLE_GRID,
      RIPPLE_GRID,
      THREE.RGBAFormat,
      THREE.UnsignedByteType
    );
    this.fallbackTexture.minFilter = THREE.LinearFilter;
    this.fallbackTexture.magFilter = THREE.LinearFilter;
    this.fallbackTexture.wrapS = THREE.RepeatWrapping;
    this.fallbackTexture.wrapT = THREE.RepeatWrapping;
    this.fallbackTexture.needsUpdate = true;

    this.textureNode = texture(this.fallbackTexture);
  }
}

let _sharedRippleState: SharedWaterRippleState | null = null;
let _activeRippleComputeSystem: GpuWaterRippleComputeSystem | null = null;

export function getSharedWaterRippleNodes() {
  if (!_sharedRippleState) {
    _sharedRippleState = new SharedWaterRippleState();
  }
  return _sharedRippleState;
}

export function injectWaterSurfaceSplash(
  worldX: number,
  worldZ: number,
  strength = 0.65,
  radius = 1.15
): void {
  _activeRippleComputeSystem?.injectSplash(worldX, worldZ, strength, radius);
}

/**
 * Real-time GPU Compute 2D damped shallow-water wave-equation simulator:
 * - On WebGPU: simulates two 64x64 ping-pong `instancedArray` buffers + writes height & slope normals
 *   directly into a GPU `StorageTexture` via `textureStore`, updating water waves/ripples on GPU.
 * - On WebGL2: runs the exact same compact 64x64 wave step in typed arrays and updates the shared DataTexture.
 */
export class GpuWaterRippleComputeSystem {
  public readonly gridSize = RIPPLE_GRID;
  public readonly worldExtent = RIPPLE_WORLD_EXTENT;

  private readonly state = getSharedWaterRippleNodes();
  private readonly hCurrBuf = instancedArray(RIPPLE_GRID * RIPPLE_GRID, 'float');
  private readonly hPrevBuf = instancedArray(RIPPLE_GRID * RIPPLE_GRID, 'float');
  private readonly storageTex: StorageTexture;

  private readonly cpuCurr = new Float32Array(RIPPLE_GRID * RIPPLE_GRID);
  private readonly cpuPrev = new Float32Array(RIPPLE_GRID * RIPPLE_GRID);
  private readonly pendingSplashes: RippleSplashImpulse[] = [];

  private readonly uDamping = uniform(0.955);
  private readonly uWaveC2 = uniform(0.22);
  private readonly uSplashPos = uniform(new THREE.Vector2(0, 0));
  private readonly uSplashParams = uniform(new THREE.Vector2(0, 1.0)); // x=strength, y=radius
  private readonly uTime = uniform(0);
  private readonly uRainDropRate = uniform(0);
  private readonly uRainSeed = uniform(0);

  private readonly computeStepA: any;
  private readonly computeStepB: any;
  private readonly computeSwapAndWriteTex: any;
  private stepParity = 0;
  private accumDt = 0;
  private usingGpuTexture = false;
  private rainAccum = 0;
  private disposed = false;

  constructor() {
    this.storageTex = new StorageTexture(RIPPLE_GRID, RIPPLE_GRID);
    this.storageTex.wrapS = THREE.RepeatWrapping;
    this.storageTex.wrapT = THREE.RepeatWrapping;
    this.storageTex.minFilter = THREE.LinearFilter;
    this.storageTex.magFilter = THREE.LinearFilter;

    const uExtent = this.state.uExtent;
    const uDamping = this.uDamping;
    const uWaveC2 = this.uWaveC2;
    const uSplashPos = this.uSplashPos;
    const uSplashParams = this.uSplashParams;
    const uRainDropRate = this.uRainDropRate;
    const uRainSeed = this.uRainSeed;
    const hCurrBuf = this.hCurrBuf;
    const hPrevBuf = this.hPrevBuf;
    const storageTex = this.storageTex;

    const makeWaveStep = (readCurr: typeof hCurrBuf, readWriteNext: typeof hPrevBuf) =>
      Fn(() => {
        const idx = int(instanceIndex);
        const gx = idx.mod(RIPPLE_GRID);
        const gy = idx.div(RIPPLE_GRID);

        const xm = gx.add(RIPPLE_GRID - 1).mod(RIPPLE_GRID);
        const xp = gx.add(1).mod(RIPPLE_GRID);
        const ym = gy.add(RIPPLE_GRID - 1).mod(RIPPLE_GRID);
        const yp = gy.add(1).mod(RIPPLE_GRID);

        const c = readCurr.element(idx);
        const p = readWriteNext.element(idx);
        const l = readCurr.element(gy.mul(RIPPLE_GRID).add(xm));
        const r = readCurr.element(gy.mul(RIPPLE_GRID).add(xp));
        const d = readCurr.element(ym.mul(RIPPLE_GRID).add(gx));
        const u = readCurr.element(yp.mul(RIPPLE_GRID).add(gx));

        const lap = l.add(r).add(d).add(u).sub(c.mul(4.0));
        const nextH = float(2.0).mul(c).sub(p).add(lap.mul(uWaveC2)).mul(uDamping).toVar();

        // Interactive splash impulse in toroidal world space
        If(uSplashParams.x.abs().greaterThan(0.0001), () => {
          const cellUv = vec2(float(gx).add(0.5), float(gy).add(0.5)).div(float(RIPPLE_GRID));
          const splashUv = fract(uSplashPos.div(uExtent));
          const delta = fract(cellUv.sub(splashUv).add(0.5)).sub(0.5).mul(uExtent);
          const dist = length(delta);
          const rad = max(float(0.35), uSplashParams.y);
          const impulse = float(1.0).sub(smoothstep(float(0.0), rad, dist));
          nextH.addAssign(impulse.mul(uSplashParams.x));
        });

        // Stochastic GPU raindrop impacts across the toroidal water patch
        If(uRainDropRate.greaterThan(0.01), () => {
          const rx = fract(sin(uRainSeed.mul(12.9898)).mul(43758.5453));
          const rz = fract(cos(uRainSeed.mul(78.233)).mul(28461.713));
          const cellUvR = vec2(float(gx).add(0.5), float(gy).add(0.5)).div(float(RIPPLE_GRID));
          const dRain = fract(cellUvR.sub(vec2(rx, rz)).add(0.5)).sub(0.5).mul(uExtent);
          const dropDist = length(dRain);
          const dropPulse = float(1.0).sub(smoothstep(float(0.0), float(0.85), dropDist));
          nextH.subAssign(dropPulse.mul(uRainDropRate).mul(0.24));
        });

        readWriteNext.element(idx).assign(clamp(nextH, float(-1.25), float(1.25)));
      })().compute(RIPPLE_GRID * RIPPLE_GRID);

    this.computeStepA = makeWaveStep(hCurrBuf, hPrevBuf);
    this.computeStepB = makeWaveStep(hPrevBuf, hCurrBuf);

    const makeTexWrite = (sourceBuf: typeof hCurrBuf) =>
      Fn(() => {
        const idx = int(instanceIndex);
        const gx = idx.mod(RIPPLE_GRID);
        const gy = idx.div(RIPPLE_GRID);

        const xm = gx.add(RIPPLE_GRID - 1).mod(RIPPLE_GRID);
        const xp = gx.add(1).mod(RIPPLE_GRID);
        const ym = gy.add(RIPPLE_GRID - 1).mod(RIPPLE_GRID);
        const yp = gy.add(1).mod(RIPPLE_GRID);

        const h = sourceBuf.element(idx);
        const hl = sourceBuf.element(gy.mul(RIPPLE_GRID).add(xm));
        const hr = sourceBuf.element(gy.mul(RIPPLE_GRID).add(xp));
        const hd = sourceBuf.element(ym.mul(RIPPLE_GRID).add(gx));
        const hu = sourceBuf.element(yp.mul(RIPPLE_GRID).add(gx));

        const nx = clamp(hl.sub(hr).mul(0.85).mul(0.5).add(0.5), float(0.0), float(1.0));
        const nz = clamp(hd.sub(hu).mul(0.85).mul(0.5).add(0.5), float(0.0), float(1.0));
        const hEnc = clamp(h.mul(0.5).add(0.5), float(0.0), float(1.0));

        textureStore(storageTex, ivec2(gx, gy), vec4(hEnc, nx, nz, float(1.0))).toWriteOnly();
      })().compute(RIPPLE_GRID * RIPPLE_GRID);

    this.computeSwapAndWriteTex = {
      writeFromPrev: makeTexWrite(hPrevBuf),
      writeFromCurr: makeTexWrite(hCurrBuf),
    };

    _activeRippleComputeSystem = this;
  }

  public injectSplash(worldX: number, worldZ: number, strength = 0.6, radius = 1.1): void {
    if (this.pendingSplashes.length < 8) {
      this.pendingSplashes.push({ x: worldX, z: worldZ, strength, radius });
    }
  }

  public update(
    renderer: WebGPURenderer | null | undefined,
    dt: number,
    elapsedTime: number,
    rainDropRate = 0
  ): void {
    if (this.disposed) return;

    this.uTime.value = elapsedTime;
    const clampedDt = Math.min(0.05, Math.max(0.001, dt));
    this.accumDt += clampedDt;
    if (this.accumDt < 1 / 60) {
      return;
    }
    this.accumDt = 0;

    const nextSplash = this.pendingSplashes.shift();
    if (nextSplash) {
      this.uSplashPos.value.set(nextSplash.x, nextSplash.z);
      this.uSplashParams.value.set(
        THREE.MathUtils.clamp(nextSplash.strength, -1.2, 1.2),
        THREE.MathUtils.clamp(nextSplash.radius, 0.35, 4.5)
      );
    } else {
      this.uSplashParams.value.set(0, 1.0);
    }

    const clampedRain = THREE.MathUtils.clamp(rainDropRate, 0, 1);
    this.rainAccum += clampedRain * clampedDt * 18.0;
    if (this.rainAccum >= 1.0) {
      this.rainAccum -= Math.floor(this.rainAccum);
      this.uRainDropRate.value = clampedRain;
      this.uRainSeed.value = elapsedTime * 3.713 + 1.17;
    } else {
      this.uRainDropRate.value = 0;
    }

    if (isWebGpuActive(renderer)) {
      if (!this.usingGpuTexture) {
        this.usingGpuTexture = true;
        this.state.textureNode.value = this.storageTex;
      }
      const rCompute = renderer as WebGPURenderer & { compute: (node: unknown) => void };
      if (this.stepParity === 0) {
        rCompute.compute(this.computeStepA);
        rCompute.compute(this.computeSwapAndWriteTex.writeFromPrev);
        this.stepParity = 1;
      } else {
        rCompute.compute(this.computeStepB);
        rCompute.compute(this.computeSwapAndWriteTex.writeFromCurr);
        this.stepParity = 0;
      }
      return;
    }

    // WebGL2 compact CPU fallback keeping identical toroidal world-space behavior
    this.stepCpuFallback(nextSplash, clampedRain > 0 && this.uRainDropRate.value > 0 ? clampedRain : 0);
  }

  private stepCpuFallback(splash: RippleSplashImpulse | undefined, rainPulse: number): void {
    const n = RIPPLE_GRID;
    const damp = 0.955;
    const c2 = 0.22;
    const curr = this.cpuCurr;
    const prev = this.cpuPrev;

    const sStrength = splash ? THREE.MathUtils.clamp(splash.strength, -1.2, 1.2) : 0;
    const sRad = splash ? THREE.MathUtils.clamp(splash.radius, 0.35, 4.5) : 1.0;
    const sU = splash ? (((splash.x / RIPPLE_WORLD_EXTENT) % 1) + 1) % 1 : 0;
    const sV = splash ? (((splash.z / RIPPLE_WORLD_EXTENT) % 1) + 1) % 1 : 0;

    const rU = rainPulse > 0 ? Math.abs(Math.sin(this.uRainSeed.value * 12.9898) * 43758.5453) % 1 : 0;
    const rV = rainPulse > 0 ? Math.abs(Math.cos(this.uRainSeed.value * 78.233) * 28461.713) % 1 : 0;

    for (let y = 0; y < n; y++) {
      const ym = (y + n - 1) % n;
      const yp = (y + 1) % n;
      const row = y * n;
      const rowM = ym * n;
      const rowP = yp * n;
      for (let x = 0; x < n; x++) {
        const xm = (x + n - 1) % n;
        const xp = (x + 1) % n;
        const i = row + x;
        const h = curr[i];
        const lap = curr[row + xm] + curr[row + xp] + curr[rowM + x] + curr[rowP + x] - 4 * h;
        let next = (2 * h - prev[i] + c2 * lap) * damp;

        if (sStrength !== 0) {
          let du = ((x + 0.5) / n - sU + 1.5) % 1 - 0.5;
          let dv = ((y + 0.5) / n - sV + 1.5) % 1 - 0.5;
          if (du < -0.5) du += 1;
          if (dv < -0.5) dv += 1;
          const dist = Math.hypot(du, dv) * RIPPLE_WORLD_EXTENT;
          if (dist < sRad) {
            const w = 1 - THREE.MathUtils.smoothstep(dist, 0, sRad);
            next += w * sStrength;
          }
        }
        if (rainPulse > 0) {
          let du = ((x + 0.5) / n - rU + 1.5) % 1 - 0.5;
          let dv = ((y + 0.5) / n - rV + 1.5) % 1 - 0.5;
          if (du < -0.5) du += 1;
          if (dv < -0.5) dv += 1;
          const dist = Math.hypot(du, dv) * RIPPLE_WORLD_EXTENT;
          if (dist < 0.85) {
            next -= (1 - THREE.MathUtils.smoothstep(dist, 0, 0.85)) * rainPulse * 0.24;
          }
        }
        prev[i] = THREE.MathUtils.clamp(next, -1.25, 1.25);
      }
    }

    // Swap CPU arrays cleanly
    this.cpuCurr.set(prev);
    this.cpuPrev.set(curr);

    const texData = this.state.fallbackData;
    for (let y = 0; y < n; y++) {
      const ym = (y + n - 1) % n;
      const yp = (y + 1) % n;
      for (let x = 0; x < n; x++) {
        const xm = (x + n - 1) % n;
        const xp = (x + 1) % n;
        const i = y * n + x;
        const h = this.cpuCurr[i];
        const nx = (this.cpuCurr[y * n + xm] - this.cpuCurr[y * n + xp]) * 0.85;
        const nz = (this.cpuCurr[ym * n + x] - this.cpuCurr[yp * n + x]) * 0.85;
        const o = i * 4;
        texData[o] = Math.round(THREE.MathUtils.clamp(h * 0.5 + 0.5, 0, 1) * 255);
        texData[o + 1] = Math.round(THREE.MathUtils.clamp(nx * 0.5 + 0.5, 0, 1) * 255);
        texData[o + 2] = Math.round(THREE.MathUtils.clamp(nz * 0.5 + 0.5, 0, 1) * 255);
        texData[o + 3] = 255;
      }
    }
    this.state.fallbackTexture.needsUpdate = true;
  }

  public dispose(): void {
    this.disposed = true;
    if (_activeRippleComputeSystem === this) {
      _activeRippleComputeSystem = null;
    }
    if (this.usingGpuTexture && _sharedRippleState) {
      _sharedRippleState.textureNode.value = _sharedRippleState.fallbackTexture;
    }
    this.storageTex.dispose();
  }
}

// ============================================================================
// 2. GPU Compute Weather Particle System (instancedArray + .compute() + SpriteNodeMaterial)
// ============================================================================

const WEATHER_HALF_SPAN = 34.0;
const WEATHER_HEIGHT_SPAN = 22.0;

/**
 * Pure WebGPU Compute shader particle system for Rain, Storm Streaks, Snowflakes, Fireflies,
 * Falling Leaves, and Cinder Embers. Runs zero-CPU physics simulation on WebGPU (`renderer.compute`)
 * with an automatic compact buffer fallback on WebGL2.
 */
export class GpuComputeWeatherSystem {
  public readonly group = new THREE.Group();
  public readonly particleCount: number;
  public readonly sprite: THREE.Sprite;
  private readonly material: SpriteNodeMaterial;

  private readonly posVelBuf = instancedArray(1, 'vec4');
  private readonly seedBuf = instancedArray(1, 'vec4');
  private readonly computeKernel: any;

  private readonly uDt = uniform(0.016);
  private readonly uElapsed = uniform(0);
  private readonly uMode = uniform(0); // 0=none, 1=rain, 2=storm, 3=snow, 4=leaves, 5=embers, 6=fireflies
  private readonly uWindX = uniform(0.84);
  private readonly uWindZ = uniform(0.54);
  private readonly uWindStrength = uniform(0.35);
  private readonly uAmount = uniform(0.6);
  private readonly uFocusPos = uniform(new THREE.Vector3(0, 6, 0));
  private readonly uOpacityMult = uniform(1.0);
  private disposed = false;
  private gpuComputeFailed = false;

  constructor(maxParticles = 1400) {
    this.group.name = 'GpuComputeWeatherSystem';
    this.group.visible = false;
    this.particleCount = maxParticles;

    const posVelBufInit = instancedArray(maxParticles, 'vec4');
    const seedBufInit = instancedArray(maxParticles, 'vec4');
    (this as unknown as { posVelBuf: typeof posVelBufInit }).posVelBuf = posVelBufInit;
    (this as unknown as { seedBuf: typeof seedBufInit }).seedBuf = seedBufInit;

    const posArr = this.posVelBuf.value.array as Float32Array;
    const seedArr = this.seedBuf.value.array as Float32Array;
    for (let i = 0; i < maxParticles; i++) {
      const o = i * 4;
      posArr[o] = (Math.random() - 0.5) * WEATHER_HALF_SPAN * 2;
      posArr[o + 1] = Math.random() * WEATHER_HEIGHT_SPAN;
      posArr[o + 2] = (Math.random() - 0.5) * WEATHER_HALF_SPAN * 2;
      posArr[o + 3] = Math.random() * Math.PI * 2; // phase / active seed

      seedArr[o] = 0.72 + Math.random() * 0.62; // speed multiplier
      seedArr[o + 1] = 0.65 + Math.random() * 0.75; // size multiplier
      seedArr[o + 2] = 0.8 + Math.random() * 1.4; // swirl frequency
      seedArr[o + 3] = i / maxParticles; // normalized rank [0..1] for smooth amount cutoff
    }
    this.posVelBuf.value.needsUpdate = true;
    this.seedBuf.value.needsUpdate = true;

    const posVelBuf = this.posVelBuf;
    const seedBuf = this.seedBuf;
    const uDt = this.uDt;
    const uElapsed = this.uElapsed;
    const uMode = this.uMode;
    const uWindX = this.uWindX;
    const uWindZ = this.uWindZ;
    const uWindStrength = this.uWindStrength;
    const uFocusPos = this.uFocusPos;

    this.computeKernel = Fn(() => {
      const idx = instanceIndex;
      const pv = posVelBuf.element(idx);
      const sd = seedBuf.element(idx);

      const dt = min(uDt, float(0.05));
      const speedMult = sd.x;
      const swirlFreq = sd.z;
      const phase = pv.w;
      const t = uElapsed.mul(swirlFreq).add(phase);

      const isRain = uMode.greaterThan(0.5).and(uMode.lessThan(1.5));
      const isStorm = uMode.greaterThan(1.5).and(uMode.lessThan(2.5));
      const isRainLike = isRain.or(isStorm);
      const isSnow = uMode.greaterThan(2.5).and(uMode.lessThan(3.5));
      const isEmbers = uMode.greaterThan(4.5).and(uMode.lessThan(5.5));
      const isFireflies = uMode.greaterThan(5.5);

      const fallVel = select(
        isStorm,
        float(-24.0).mul(speedMult),
        select(
          isRain,
          float(-18.5).mul(speedMult),
          select(
            isSnow,
            float(-1.95).mul(speedMult),
            select(
              isEmbers,
              float(2.2).mul(speedMult),
              select(isFireflies, sin(t.mul(1.7)).mul(0.55), float(-1.6).mul(speedMult))
            )
          )
        )
      );

      // Rain/storm drift scales with speedMult and has zero flutter so every drop travels along a crisp straight ray
      const rainWindSpeed = select(
        isStorm,
        float(3.5).add(uWindStrength.mul(11.5)),
        uWindStrength.mul(9.5)
      ).mul(speedMult);

      const windDrift = select(
        isFireflies,
        float(0.35),
        select(isRainLike, rainWindSpeed, float(1.4).add(uWindStrength.mul(4.5)))
      );

      const flutterAmp = select(
        isRainLike,
        float(0.0),
        select(isFireflies, float(1.35), float(0.95))
      );

      const vx = uWindX.mul(windDrift).add(sin(t).mul(flutterAmp));
      const vz = uWindZ.mul(windDrift).add(cos(t.mul(0.87)).mul(flutterAmp));

      const minY = uFocusPos.y.sub(2.5);
      const maxY = uFocusPos.y.add(WEATHER_HEIGHT_SPAN - 2.5);
      const nx = pv.x.add(vx.mul(dt));
      const nyRaw = pv.y.add(fallVel.mul(dt));
      const nz = pv.z.add(vz.mul(dt));

      // Toroidal wrapping around viewer focus
      const relX = mod(nx.sub(uFocusPos.x).add(WEATHER_HALF_SPAN), float(WEATHER_HALF_SPAN * 2.0)).sub(WEATHER_HALF_SPAN);
      const relZ = mod(nz.sub(uFocusPos.z).add(WEATHER_HALF_SPAN), float(WEATHER_HALF_SPAN * 2.0)).sub(WEATHER_HALF_SPAN);
      const wrappedX = uFocusPos.x.add(relX);
      const wrappedZ = uFocusPos.z.add(relZ);

      const wrappedY = select(
        nyRaw.lessThan(minY),
        nyRaw.add(WEATHER_HEIGHT_SPAN),
        select(nyRaw.greaterThan(maxY), nyRaw.sub(WEATHER_HEIGHT_SPAN), nyRaw)
      );

      posVelBuf.element(idx).assign(vec4(wrappedX, wrappedY, wrappedZ, phase));
    })().compute(maxParticles);

    const pAttr = this.posVelBuf.toAttribute();
    const sAttr = this.seedBuf.toAttribute();
    const flakeTex = getSnowflakeSpriteTexture();

    this.material = new SpriteNodeMaterial({
      transparent: true,
      depthWrite: false,
    });
    this.material.positionNode = pAttr.xyz;

    // Helper: compute perspective-projected 2D screen-plane velocity of a rain/storm drop in view space
    const computeProjectedRainScreenVel = () => {
      const isStorm = uMode.greaterThan(1.5).and(uMode.lessThan(2.5));
      const fallY = select(isStorm, float(-24.0), float(-18.5));
      const driftH = select(isStorm, float(3.5).add(uWindStrength.mul(11.5)), uWindStrength.mul(9.5));
      const vWorld = vec3(uWindX.mul(driftH), fallY, uWindZ.mul(driftH));
      const pView = modelViewMatrix.mul(vec4(pAttr.xyz, 1.0));
      const vView = modelViewMatrix.mul(vec4(vWorld, 0.0)).xyz;
      const depth = max(pView.z.negate(), float(0.25));
      const screenVel = vView.xy.mul(depth).add(pView.xy.mul(vView.z));
      const totalSpeed = max(length(vView).mul(depth), float(0.001));
      const foreshorten = clamp(length(screenVel).div(totalSpeed), float(0.28), float(1.0));
      return { screenVel, foreshorten, isStorm };
    };

    // Shape particle dynamically by weather mode: crisp velocity-foreshortened rain streaks vs snowflakes/fireflies
    this.material.scaleNode = Fn(() => {
      const rank = sAttr.w;
      const baseSz = sAttr.y;
      const activeMask = smoothstep(this.uAmount, this.uAmount.sub(0.06), rank);
      const isRainLike = uMode.greaterThan(0.5).and(uMode.lessThan(2.5));
      const isSnowLike = uMode.greaterThan(2.5).and(uMode.lessThan(3.5));
      const isFirefly = uMode.greaterThan(5.5);
      const { foreshorten, isStorm } = computeProjectedRainScreenVel();

      const rainLen = select(isStorm, baseSz.mul(0.46), baseSz.mul(0.36)).mul(foreshorten);
      const sx = select(
        isRainLike,
        baseSz.mul(0.022),
        select(isSnowLike, baseSz.mul(0.115), select(isFirefly, baseSz.mul(0.14), baseSz.mul(0.095)))
      ).mul(activeMask);
      const sy = select(
        isRainLike,
        rainLen,
        select(isSnowLike, baseSz.mul(0.115), select(isFirefly, baseSz.mul(0.14), baseSz.mul(0.095)))
      ).mul(activeMask);
      return vec2(sx, sy);
    })();

    // Align rain/storm sprite axis strictly with its exact perspective-projected 2D fall trajectory
    this.material.rotationNode = Fn(() => {
      const isRainLike = uMode.greaterThan(0.5).and(uMode.lessThan(2.5));
      const { screenVel } = computeProjectedRainScreenVel();
      const sLen = length(screenVel);
      // Sprite arrow tip is (0, -1); RotateNode maps (0, -1) -> (+sin(r), -cos(r))
      // Setting r = atan2(screenVel.x, -screenVel.y) aligns the streak dead-on with the fall ray
      const rainAngle = select(
        sLen.greaterThan(0.001),
        atan(screenVel.x, screenVel.y.negate()),
        float(0.0)
      );
      return select(isRainLike, rainAngle, float(0.0));
    })();

    this.material.colorNode = Fn(() => {
      const isRainLike = uMode.greaterThan(0.5).and(uMode.lessThan(2.5));
      const isSnowLike = uMode.greaterThan(2.5).and(uMode.lessThan(3.5));
      const isEmber = uMode.greaterThan(4.5).and(uMode.lessThan(5.5));
      const isFirefly = uMode.greaterThan(5.5);
      const isLeaf = uMode.greaterThan(3.5).and(uMode.lessThan(4.5));

      const snowCol = vec3(0.95, 0.98, 1.0);
      const rainCol = vec3(0.76, 0.86, 0.98);
      const fireflyCol = vec3(1.6, 1.35, 0.45);
      const emberCol = vec3(1.85, 0.68, 0.16);
      const leafCol = mix(vec3(0.92, 0.56, 0.08), vec3(0.76, 0.18, 0.06), fract(sAttr.x));

      return select(
        isRainLike,
        rainCol,
        select(
          isSnowLike,
          snowCol,
          select(isFirefly, fireflyCol, select(isEmber, emberCol, select(isLeaf, leafCol, snowCol)))
        )
      );
    })();

    this.material.opacityNode = Fn(() => {
      const vUv = uv();
      const d = length(vUv.sub(0.5)).mul(2.0);
      const softOrb = float(1.0).sub(smoothstep(0.08, 1.0, d));
      const spriteAlpha = texture(flakeTex, vUv).a;
      const isRainLike = uMode.greaterThan(0.5).and(uMode.lessThan(2.5));
      const isFireflyOrEmber = uMode.greaterThan(4.5);

      // Tapered directional raindrop streak: crisp leading head (vUv.y -> 0) with smooth motion tail (vUv.y -> 1)
      const rainCapsuleX = float(1.0).sub(smoothstep(0.15, 0.92, vUv.x.sub(0.5).abs().mul(2.0)));
      const rainHead = smoothstep(0.0, 0.16, vUv.y);
      const rainTail = float(1.0).sub(smoothstep(0.24, 1.0, vUv.y));
      const rainAlpha = rainCapsuleX.mul(rainHead).mul(rainTail).mul(0.62);

      const pulse = float(0.65).add(
        float(0.35).mul(sin(uElapsed.mul(3.2).add(pAttr.w.mul(2.0))))
      );
      const alphaBase = select(
        isRainLike,
        rainAlpha,
        select(isFireflyOrEmber, softOrb.mul(softOrb).mul(pulse), spriteAlpha.mul(0.88))
      );

      // Distance fade from camera focus
      const distXZ = length(vec2(pAttr.x.sub(uFocusPos.x), pAttr.z.sub(uFocusPos.z)));
      const distFade = float(1.0).sub(smoothstep(WEATHER_HALF_SPAN * 0.55, WEATHER_HALF_SPAN * 0.98, distXZ));
      const rank = sAttr.w;
      const rankActive = smoothstep(this.uAmount, this.uAmount.sub(0.04), rank);
      return alphaBase.mul(distFade).mul(rankActive).mul(this.uOpacityMult);
    })();

    this.sprite = new THREE.Sprite(this.material);
    this.sprite.count = maxParticles;
    this.sprite.frustumCulled = false;
    this.sprite.renderOrder = 12;
    this.group.add(this.sprite);
  }

  private mapMode(weather: WeatherKind | 'embers'): number {
    switch (weather) {
      case 'rain':
        return 1;
      case 'storm':
        return 2;
      case 'snow':
        return 3;
      case 'leaves':
        return 4;
      case 'embers':
        return 5;
      case 'fireflies':
        return 6;
      default:
        return 0;
    }
  }

  public update(
    renderer: WebGPURenderer | null | undefined,
    dt: number,
    elapsed: number,
    weather: WeatherKind | 'embers',
    wind: number,
    amount: number,
    windDirX: number,
    windDirZ: number,
    focusX: number,
    focusY: number,
    focusZ: number
  ): void {
    if (this.disposed) return;

    const mode = this.mapMode(weather);
    const clampedAmt = THREE.MathUtils.clamp(amount, 0, 1);
    if (mode === 0 || clampedAmt <= 0.005) {
      this.group.visible = false;
      return;
    }

    this.group.visible = true;
    const stepDt = Math.min(0.05, Math.max(0.001, dt));
    this.uDt.value = stepDt;
    this.uElapsed.value = elapsed;
    this.uMode.value = mode;
    this.uWindX.value = windDirX;
    this.uWindZ.value = windDirZ;
    this.uWindStrength.value = THREE.MathUtils.clamp(wind, 0, 2.5);
    this.uAmount.value = clampedAmt;
    this.uFocusPos.value.set(focusX, focusY, focusZ);
    this.uOpacityMult.value = mode <= 2 ? 0.85 : 0.92;

    if (isWebGpuActive(renderer) && !this.gpuComputeFailed) {
      try {
        const rCompute = renderer as WebGPURenderer & { compute: (node: unknown) => void };
        rCompute.compute(this.computeKernel);
        return;
      } catch (err) {
        console.warn('GpuComputeWeatherSystem compute failed; falling back to CPU particle step:', err);
        this.gpuComputeFailed = true;
      }
    }

    // WebGL2 compact CPU fallback updating exact same instancedArray backing Float32Array
    const posArr = this.posVelBuf.value.array as Float32Array;
    const seedArr = this.seedBuf.value.array as Float32Array;
    const activeCount = Math.min(this.particleCount, Math.ceil(clampedAmt * this.particleCount));
    const minY = focusY - 2.5;
    const maxY = focusY + WEATHER_HEIGHT_SPAN - 2.5;

    const isRain = mode === 1;
    const isStorm = mode === 2;
    const isSnow = mode === 3;
    const isEmbers = mode === 5;
    const isFireflies = mode === 6;

    const baseFall = isStorm ? -24.0 : isRain ? -18.5 : isSnow ? -1.95 : isEmbers ? 2.2 : isFireflies ? 0 : -1.6;
    const isRainLike = isRain || isStorm;
    const baseWindDrift = isFireflies
      ? 0.35
      : isStorm
      ? 3.5 + this.uWindStrength.value * 11.5
      : isRain
      ? this.uWindStrength.value * 9.5
      : 1.4 + this.uWindStrength.value * 4.5;
    const flutterAmp = isRainLike ? 0.0 : isFireflies ? 1.35 : 0.95;

    for (let i = 0; i < activeCount; i++) {
      const o = i * 4;
      const speedMult = seedArr[o];
      const swirlFreq = seedArr[o + 2];
      const phase = posArr[o + 3];
      const t = elapsed * swirlFreq + phase;

      const fallVel = isFireflies ? Math.sin(t * 1.7) * 0.55 : baseFall * speedMult;
      const dropDrift = isRainLike ? baseWindDrift * speedMult : baseWindDrift;
      const vx = windDirX * dropDrift + Math.sin(t) * flutterAmp;
      const vz = windDirZ * dropDrift + Math.cos(t * 0.87) * flutterAmp;

      let nx = posArr[o] + vx * stepDt;
      let ny = posArr[o + 1] + fallVel * stepDt;
      let nz = posArr[o + 2] + vz * stepDt;

      if (nx < focusX - WEATHER_HALF_SPAN) nx += WEATHER_HALF_SPAN * 2;
      else if (nx > focusX + WEATHER_HALF_SPAN) nx -= WEATHER_HALF_SPAN * 2;
      if (nz < focusZ - WEATHER_HALF_SPAN) nz += WEATHER_HALF_SPAN * 2;
      else if (nz > focusZ + WEATHER_HALF_SPAN) nz -= WEATHER_HALF_SPAN * 2;
      if (ny < minY) ny += WEATHER_HEIGHT_SPAN;
      else if (ny > maxY) ny -= WEATHER_HEIGHT_SPAN;

      posArr[o] = nx;
      posArr[o + 1] = ny;
      posArr[o + 2] = nz;
    }
    this.posVelBuf.value.needsUpdate = true;
  }

  public dispose(): void {
    this.disposed = true;
    this.material.dispose();
  }
}

import * as THREE from 'three';
import {
  MeshBasicNodeMaterial,
  PMREMGenerator,
  WebGPURenderer,
} from 'three/webgpu';
import {
  Fn,
  If,
  Loop,
  abs,
  cameraPosition,
  clamp,
  cos,
  cross,
  dot,
  exp,
  float,
  floor,
  fract,
  length,
  max,
  min,
  mix,
  normalWorld,
  normalize,
  positionLocal,
  positionWorld,
  pow,
  select,
  sin,
  smoothstep,
  sqrt,
  texture,
  uniform,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import {
  RoomEnvironment,
} from 'three/addons/environments/RoomEnvironment.js';
import {
  mergeGeometries,
} from 'three/addons/utils/BufferGeometryUtils.js';
import {
  getSharedBotwUniforms,
  syncBotwSceneFog,
  syncBotwStyleUniforms,
  syncBotwTime,
  syncTerrainAtmosphereQuality,
} from '../rendering/botwStyleUtils';
import {
  getSky,
} from '../../data/registries';
import {
  initBvhAcceleration,
} from '../gameplay/bvhAcceleration';
import {
  configureGltfRendererSupport,
} from '../rendering/gltfAssetManager';
import type {
  GameLevel,
  TerrainQualityTier,
  ViewportShadowQuality,
  VisualStyleId,
} from '../../types/maker';
import {
  getEnvironmentType,
  IslandTerrain,
} from '../../utils/terrain';
import {
  createHardwareWebGL2Context,
  getRendererMaxTextureArrayLayers,
  isIOSDevice,
  probeHardwareWebGL2,
  recordWebGPUMaxTextureArrayLayers,
} from '../rendering/webglUtils';
import {
  VolumetricAtmosphereSystem,
} from '../world/volumetricAtmosphereSystem';
import type { ComputedAtmosphere } from './types';

export function detectSoftwareGl(): boolean {
  return probeHardwareWebGL2().isSoftwareGl;
}

export function computeEffectivePixelRatio(
  width: number,
  height: number,
  isSoftwareGl: boolean,
  resolutionScale = 1
): number {
  if (isSoftwareGl) return 1;
  const isIOS = isIOSDevice();
  const rawDpr = isIOS
    ? 1
    : Math.min(window.devicePixelRatio || 1, resolutionScale <= 1 ? 1.25 : 1.5);
  let targetPr = rawDpr * (isIOS ? Math.min(resolutionScale, 1) : resolutionScale);
  // Cap total rasterized pixel count around ~1.05M pixels on desktop (560k on iOS) when scale <= 1 for locked 60 FPS & mobile GPU stability
  if (resolutionScale <= 1 || isIOS) {
    const maxPixels = isIOS ? 560_000 : 1_050_000;
    const area = Math.max(1, width * height);
    const maxBudgetPr = Math.sqrt(maxPixels / area);
    targetPr = Math.min(targetPr, Math.max(isIOS ? 0.65 : 0.72, maxBudgetPr));
  }
  return THREE.MathUtils.clamp(targetPr, 0.5, isIOS ? 1 : 2.25);
}

export function createMakerRenderer(isSoftwareGl: boolean, forceWebGL = false): WebGPURenderer {
  const isIOS = isIOSDevice();
  // On iOS Safari/WebKit, WebGPU consumes significantly more Metal/pipeline VRAM and triggers GPU-process Jetsam kills
  // on large open-world scenes; WebGPURenderer's WebGL2 backend runs all TSL node shaders cleanly with lower memory footprint.
  const effectiveForceWebGL = forceWebGL || isIOS;
  const useAntialias = !isSoftwareGl && !isIOS;
  let canvas: HTMLCanvasElement | undefined;
  let glContext: WebGL2RenderingContext | undefined;

  if (effectiveForceWebGL && typeof document !== 'undefined') {
    canvas = document.createElement('canvas');
    const { gl } = createHardwareWebGL2Context(canvas, {
      antialias: useAntialias,
      alpha: true,
      depth: true,
      stencil: false,
      isSoftwareGl,
    });
    if (gl) {
      glContext = gl;
    }
  }

  const renderer = new WebGPURenderer({
    canvas,
    context: glContext,
    antialias: useAntialias,
    powerPreference: 'high-performance',
    forceWebGL: effectiveForceWebGL,
  });
  initBvhAcceleration();
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.setPixelRatio(
    isSoftwareGl || isIOS ? 1 : Math.min(window.devicePixelRatio || 1, 1.5)
  );
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  return renderer;
}

/**
 * Initializes a `WebGPURenderer` created by `createMakerRenderer`, inspecting the WebGPU
 * adapter's `limits.maxTextureArrayLayers` prior to device creation so geometries with >256
 * morph targets or array textures can allocate full-resolution layers (e.g. 2048) cleanly
 * when supported, while keeping a safe fallback on hardware capped at 256.
 */
export async function initMakerRenderer(
  renderer: WebGPURenderer,
  desiredMaxTextureArrayLayers = 2048
): Promise<WebGPURenderer> {
  const backend = renderer.backend as
    | {
        isWebGPUBackend?: boolean;
        parameters?: {
          powerPreference?: GPUPowerPreference;
          requiredLimits?: Record<string, number>;
        };
        device?: GPUDevice;
      }
    | undefined;

  if (
    backend?.isWebGPUBackend === true &&
    typeof navigator !== 'undefined' &&
    navigator.gpu &&
    typeof navigator.gpu.requestAdapter === 'function'
  ) {
    try {
      const adapterOptions = {
        powerPreference: backend.parameters?.powerPreference ?? 'high-performance',
        featureLevel: 'compatibility',
      } as GPURequestAdapterOptions;
      const adapter = await navigator.gpu.requestAdapter(adapterOptions);
      const nextLimits: Record<string, number> = {
        ...(backend.parameters?.requiredLimits ?? {}),
      };
      let hasLimitOverrides = false;
      const adapterMaxLayers = adapter?.limits?.maxTextureArrayLayers;
      if (typeof adapterMaxLayers === 'number' && adapterMaxLayers > 256) {
        const clampedTarget = Math.min(desiredMaxTextureArrayLayers, adapterMaxLayers);
        if (clampedTarget > 256) {
          nextLimits.maxTextureArrayLayers = clampedTarget;
          hasLimitOverrides = true;
        }
      }
      const adapterMaxInterStage = adapter?.limits?.maxInterStageShaderVariables;
      if (typeof adapterMaxInterStage === 'number' && adapterMaxInterStage > 16) {
        const targetInterStage = Math.min(32, adapterMaxInterStage);
        if (targetInterStage > 16) {
          nextLimits.maxInterStageShaderVariables = targetInterStage;
          hasLimitOverrides = true;
        }
      }
      if (hasLimitOverrides && backend.parameters) {
        backend.parameters.requiredLimits = nextLimits;
      }
    } catch {
      // Proceed with default limits if pre-inspection fails
    }
  }

  await renderer.init();
  configureGltfRendererSupport(renderer);

  if (backend?.isWebGPUBackend === true) {
    recordWebGPUMaxTextureArrayLayers(getRendererMaxTextureArrayLayers(renderer));
  }

  return renderer;
}

export function setupSceneEnvironment(scene: THREE.Scene, renderer: WebGPURenderer): THREE.Texture {
  const pmrem = new PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmrem.dispose();
  return envTex;
}

interface OutdoorPmremRig {
  envScene: THREE.Scene;
  domeGeo: THREE.SphereGeometry;
  sunMesh: THREE.Mesh;
  sunMat: THREE.MeshBasicMaterial;
  lastZenR: number;
  lastZenG: number;
  lastZenB: number;
  lastHorR: number;
  lastHorG: number;
  lastHorB: number;
  lastSunX: number;
  lastSunY: number;
  lastSunZ: number;
  lastBakeAtMs: number;
}

const _pmremTopCol = new THREE.Color();
const _pmremMidCol = new THREE.Color();
const _pmremHorCol = new THREE.Color();
const _pmremGndCol = new THREE.Color();
const _pmremTmpCol = new THREE.Color();

function getOrCreateOutdoorPmremRig(scene: THREE.Scene): OutdoorPmremRig {
  const existing = scene.userData.__makerOutdoorPmremRig as OutdoorPmremRig | undefined;
  if (existing) return existing;

  const envScene = new THREE.Scene();
  const domeGeo = new THREE.SphereGeometry(16, 16, 10);
  const count = domeGeo.attributes.position.count;
  domeGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  const domeMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.BackSide,
    depthWrite: false,
  });
  const domeMesh = new THREE.Mesh(domeGeo, domeMat);
  envScene.add(domeMesh);

  const sunGeo = new THREE.SphereGeometry(1.65, 10, 8);
  const sunMat = new THREE.MeshBasicMaterial({ color: '#FFF5E0' });
  const sunMesh = new THREE.Mesh(sunGeo, sunMat);
  envScene.add(sunMesh);

  const rig: OutdoorPmremRig = {
    envScene,
    domeGeo,
    sunMesh,
    sunMat,
    lastZenR: -1,
    lastZenG: -1,
    lastZenB: -1,
    lastHorR: -1,
    lastHorG: -1,
    lastHorB: -1,
    lastSunX: 0,
    lastSunY: 1,
    lastSunZ: 0,
    lastBakeAtMs: 0,
  };
  scene.userData.__makerOutdoorPmremRig = rig;
  return rig;
}

export function disposeOutdoorSceneEnvironment(scene: THREE.Scene): void {
  const tex = scene.userData.__makerOutdoorEnvTex as THREE.Texture | undefined;
  if (tex) {
    if (scene.environment === tex) {
      scene.environment = null;
    }
    tex.dispose();
    delete scene.userData.__makerOutdoorEnvTex;
  }
  const rig = scene.userData.__makerOutdoorPmremRig as OutdoorPmremRig | undefined;
  if (rig) {
    rig.envScene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
    delete scene.userData.__makerOutdoorPmremRig;
  }
}

function syncOutdoorSkyEnvironmentPMREM(
  scene: THREE.Scene,
  renderer: WebGPURenderer,
  atmo: ComputedAtmosphere,
  env: string
): void {
  if (env !== 'openWorld' && env !== 'castle' && env !== 'sideScroller') return;
  const rendererReady = Boolean((renderer as unknown as { backend?: { device?: unknown; gl?: unknown } }).backend?.device || (renderer as unknown as { _initialized?: boolean })._initialized !== false);
  if (!rendererReady) return;

  const rig = getOrCreateOutdoorPmremRig(scene);
  const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const sunLen = Math.max(0.001, atmo.sunPos.length());
  const sx = atmo.sunPos.x / sunLen;
  const sy = atmo.sunPos.y / sunLen;
  const sz = atmo.sunPos.z / sunLen;

  const colorDelta =
    Math.abs(rig.lastZenR - atmo.zenithColor.r) +
    Math.abs(rig.lastZenG - atmo.zenithColor.g) +
    Math.abs(rig.lastZenB - atmo.zenithColor.b) +
    Math.abs(rig.lastHorR - atmo.horizonColor.r) +
    Math.abs(rig.lastHorG - atmo.horizonColor.g) +
    Math.abs(rig.lastHorB - atmo.horizonColor.b);
  const sunDelta =
    Math.abs(rig.lastSunX - sx) + Math.abs(rig.lastSunY - sy) + Math.abs(rig.lastSunZ - sz);

  const hasExisting = Boolean(scene.userData.__makerOutdoorEnvTex);
  if (hasExisting && colorDelta < 0.24 && sunDelta < 0.32) return;
  if (hasExisting && nowMs - rig.lastBakeAtMs < 15000 && colorDelta < 0.55) return;

  rig.lastZenR = atmo.zenithColor.r;
  rig.lastZenG = atmo.zenithColor.g;
  rig.lastZenB = atmo.zenithColor.b;
  rig.lastHorR = atmo.horizonColor.r;
  rig.lastHorG = atmo.horizonColor.g;
  rig.lastHorB = atmo.horizonColor.b;
  rig.lastSunX = sx;
  rig.lastSunY = sy;
  rig.lastSunZ = sz;
  rig.lastBakeAtMs = nowMs;

  _pmremTopCol.copy(atmo.zenithColor);
  _pmremMidCol.copy(atmo.midColor);
  _pmremHorCol.copy(atmo.horizonColor);
  // Warm lush meadow & earth bounce below horizon instead of white RoomEnvironment floor
  _pmremGndCol.copy(atmo.hemiGround).lerp(atmo.horizonColor, 0.25);

  const posAttr = rig.domeGeo.attributes.position as THREE.BufferAttribute;
  const colAttr = rig.domeGeo.attributes.color as THREE.BufferAttribute;
  for (let i = 0; i < posAttr.count; i++) {
    const ny = posAttr.getY(i) / 16;
    if (ny >= 0) {
      if (ny < 0.35) {
        _pmremTmpCol.copy(_pmremHorCol).lerp(_pmremMidCol, ny / 0.35);
      } else {
        _pmremTmpCol.copy(_pmremMidCol).lerp(_pmremTopCol, Math.min(1, (ny - 0.35) / 0.65));
      }
    } else {
      const gt = Math.min(1, (-ny) / 0.55);
      _pmremTmpCol.copy(_pmremHorCol).lerp(_pmremGndCol, gt);
    }
    colAttr.setXYZ(i, _pmremTmpCol.r, _pmremTmpCol.g, _pmremTmpCol.b);
  }
  colAttr.needsUpdate = true;

  rig.sunMesh.position.set(sx * 13.5, sy * 13.5, sz * 13.5);
  const sunBoost = (1.0 - atmo.nightFactor * 0.72) * (1.8 + atmo.warmGlow * 1.2);
  rig.sunMat.color.copy(atmo.sunColor).multiplyScalar(sunBoost);
  rig.sunMesh.visible = sy > -0.06;

  try {
    const pmrem = new PMREMGenerator(renderer);
    const nextEnvTex = pmrem.fromScene(rig.envScene, 0.03).texture;
    pmrem.dispose();
    const prevOutdoor = scene.userData.__makerOutdoorEnvTex as THREE.Texture | undefined;
    scene.environment = nextEnvTex;
    scene.userData.__makerOutdoorEnvTex = nextEnvTex;
    if (prevOutdoor && prevOutdoor !== nextEnvTex) {
      prevOutdoor.dispose();
    }
  } catch {
    // Keep existing environment texture if renderer context is mid-init or disposed
  }
}

const _liveQualitySize = new THREE.Vector2();

export function applyLiveRendererQuality(
  renderer: WebGPURenderer,
  shadowLight: THREE.DirectionalLight | null,
  postPipeline: { setSize: (w: number, h: number) => void } | null,
  width: number,
  height: number,
  isSoftwareGl: boolean,
  resolutionScale = 1,
  shadowQuality: ViewportShadowQuality = 'medium'
): void {
  const w = Math.max(1, Math.floor(width));
  const h = Math.max(1, Math.floor(height));
  const nextPr = computeEffectivePixelRatio(w, h, isSoftwareGl, resolutionScale);
  const prChanged = Math.abs(renderer.getPixelRatio() - nextPr) > 0.001;
  renderer.getSize(_liveQualitySize);
  const sizeChanged = Math.floor(_liveQualitySize.x) !== w || Math.floor(_liveQualitySize.y) !== h;

  if (prChanged) {
    renderer.setPixelRatio(nextPr);
  }
  if (prChanged || sizeChanged) {
    renderer.setSize(w, h);
    postPipeline?.setSize(w, h);
  }

  const shadowsActive = shadowQuality !== 'off' && !isSoftwareGl;
  renderer.shadowMap.enabled = shadowsActive;
  if (shadowLight) {
    shadowLight.castShadow = shadowsActive;
    const baseRes =
      shadowQuality === 'high' ? 1536 : shadowQuality === 'low' ? 512 : 768;
    const targetRes = isIOSDevice() ? Math.min(baseRes, 512) : baseRes;
    if (
      shadowLight.shadow.mapSize.x !== targetRes ||
      shadowLight.shadow.mapSize.y !== targetRes
    ) {
      shadowLight.shadow.mapSize.set(targetRes, targetRes);
      const csmNode = (shadowLight.shadow as unknown as {
        shadowNode?: { lights?: THREE.DirectionalLight[] };
      }).shadowNode;
      if (csmNode?.lights) {
        for (const lw of csmNode.lights) {
          if (lw.shadow) {
            lw.shadow.mapSize.set(targetRes, targetRes);
            lw.shadow.needsUpdate = true;
          }
        }
      }
      shadowLight.shadow.needsUpdate = true;
    }
  }
}

export function computeAtmosphereState(level: GameLevel, overrideTime?: number): ComputedAtmosphere {
  const sky = getSky(level.sky);
  const style: VisualStyleId = level.visualStyle ?? 'painterlyPBR';
  const env = getEnvironmentType(level);

  // Enclosed dark subterranean dungeon overrides outdoor sky brightness
  if (env === 'dungeon') {
    return {
      zenithColor: new THREE.Color('#090B10'),
      midColor: new THREE.Color('#0D1017'),
      horizonColor: new THREE.Color('#11141D'),
      fogColor: new THREE.Color('#0E1118'),
      sunColor: new THREE.Color('#9AA8C7'),
      sunIntensity: 0.42,
      sunPos: new THREE.Vector3(14, 34, 22),
      hemiSky: new THREE.Color('#424D6B'),
      hemiGround: new THREE.Color('#191D26'),
      hemiIntensity: 0.58,
      nightFactor: 0,
      envIntensity: 0.16,
      warmGlow: 0,
    };
  }

  const hasDynamicTime = level.timeOfDay !== undefined || overrideTime !== undefined;

  const isStormActive =
    level.stormClouds !== undefined
      ? level.stormClouds
      : level.weather === 'storm' || level.sky === 'storm';
  const stormFactor = isStormActive
    ? THREE.MathUtils.clamp(level.stormIntensity ?? 0.85, 0, 1)
    : 0;

  const baseCloudDensity = THREE.MathUtils.clamp(
    level.cloudDensity ?? (isStormActive ? 0.88 : level.sky === 'mist' ? 0.72 : 0.58),
    0,
    1
  );
  const cloudDensity =
    level.weather === 'storm' && level.stormClouds !== false
      ? Math.max(baseCloudDensity, 0.58)
      : baseCloudDensity;
  const sunScale = THREE.MathUtils.clamp(level.sunIntensityScale ?? 1, 0.3, 1.8);
  const ambientScale = THREE.MathUtils.clamp(level.ambientIntensityScale ?? 1, 0.3, 1.8);
  const warmth = THREE.MathUtils.clamp(level.atmosphereWarmth ?? 0, -0.5, 0.5);
  const overcastDamp = (1 - Math.max(0, cloudDensity - 0.55) * 0.48) * (1 - stormFactor * 0.28);

  const applySunElevationOverride = (pos: THREE.Vector3): THREE.Vector3 => {
    if (level.sunElevation === undefined) return pos;
    const azRad = ((level.sunAngle ?? 38) * Math.PI) / 180;
    const elRad = (THREE.MathUtils.clamp(level.sunElevation, -10, 85) * Math.PI) / 180;
    const dist = 80;
    const cosEl = Math.cos(elRad);
    return new THREE.Vector3(
      Math.cos(azRad) * cosEl * dist,
      Math.sin(elRad) * dist,
      Math.sin(azRad) * cosEl * dist
    );
  };

  const applyTuning = (base: ComputedAtmosphere): ComputedAtmosphere => {
    if (warmth !== 0) {
      const targetWarm = warmth > 0 ? new THREE.Color('#FFAD66') : new THREE.Color('#78B7FF');
      const amt = Math.abs(warmth);
      base.horizonColor.lerp(targetWarm, amt * 0.42);
      base.midColor.lerp(targetWarm, amt * 0.25);
      base.fogColor.lerp(targetWarm, amt * 0.35);
      base.sunColor.lerp(targetWarm, amt * 0.38);
      base.warmGlow = THREE.MathUtils.clamp(base.warmGlow + warmth * 0.55, 0, 1.25);
    }
    if (cloudDensity > 0.65) {
      const hazeAmt = (cloudDensity - 0.65) * 0.55;
      const cloudGrey = new THREE.Color(base.nightFactor > 0.5 ? '#263452' : '#9AA9BA');
      base.zenithColor.lerp(cloudGrey, hazeAmt);
      base.midColor.lerp(cloudGrey, hazeAmt * 0.75);
    }
    if (stormFactor > 0.01) {
      const sAmt = stormFactor * 0.58;
      base.zenithColor.lerp(new THREE.Color('#1E2636'), sAmt);
      base.midColor.lerp(new THREE.Color('#2E384B'), sAmt);
      base.horizonColor.lerp(new THREE.Color('#424F63'), sAmt * 0.85);
      base.fogColor.lerp(new THREE.Color('#3C485B'), sAmt * 0.75);
      base.sunColor.lerp(new THREE.Color('#B8C8DF'), sAmt * 0.65);
      base.warmGlow *= 1 - stormFactor * 0.55;
    }
    base.sunIntensity = base.sunIntensity * sunScale * overcastDamp;
    base.hemiIntensity = base.hemiIntensity * ambientScale * (1 + Math.max(0, cloudDensity - 0.55) * 0.14);
    base.envIntensity = base.envIntensity * THREE.MathUtils.lerp(1, ambientScale, 0.55);
    return base;
  };

  if (!hasDynamicTime) {
    const rad = ((level.sunAngle || 38) * Math.PI) / 180;
    const isNight = level.sky === 'night' || level.sky === 'cave' || env === 'scifi';
    const isGolden = level.sky === 'golden';
    const isStorm = level.sky === 'storm';
    const isMist = level.sky === 'mist';

    const sunPos = applySunElevationOverride(
      isGolden
        ? new THREE.Vector3(Math.cos(rad) * 72, 16 + Math.sin(rad) * 10, 46)
        : new THREE.Vector3(Math.cos(rad) * 58, 34 + Math.sin(rad) * 22, 34)
    );

    const horizon = new THREE.Color(env === 'scifi' ? '#0C1222' : sky.bgHex);
    let zenith: THREE.Color;
    let midColor: THREE.Color;
    let envIntensity = 0.38;
    let warmGlow = 0.25;

    if (isNight) {
      zenith = new THREE.Color('#080D1F');
      midColor = new THREE.Color('#141E3B');
      envIntensity = 0.18;
      warmGlow = 0.05;
    } else if (isGolden) {
      // Rich late-afternoon twilight-slate zenith -> dusty rose-amber mid -> warm golden horizon
      zenith = new THREE.Color('#34466E');
      midColor = new THREE.Color('#A66E64');
      envIntensity = 0.26;
      warmGlow = 0.9;
    } else if (isStorm) {
      zenith = new THREE.Color('#283242');
      midColor = new THREE.Color('#3B4759');
      envIntensity = 0.24;
      warmGlow = 0.1;
    } else if (isMist) {
      zenith = new THREE.Color('#8BA0B2');
      midColor = new THREE.Color('#B3C2CE');
      envIntensity = 0.34;
      warmGlow = 0.2;
    } else {
      zenith = new THREE.Color('#3572B8');
      midColor = new THREE.Color('#6CA4DA');
      envIntensity = 0.4;
      warmGlow = 0.32;
    }

    return applyTuning({
      zenithColor: zenith,
      midColor,
      horizonColor: horizon,
      fogColor: new THREE.Color(env === 'scifi' ? '#0F172A' : sky.fogHex),
      sunColor: new THREE.Color(sky.sunColor),
      sunIntensity: style === 'softFantasy' ? sky.sunIntensity * 1.1 : sky.sunIntensity,
      sunPos,
      hemiSky: new THREE.Color(sky.hemiSky),
      hemiGround: new THREE.Color(sky.hemiGround),
      hemiIntensity: style === 'softFantasy' ? sky.hemiIntensity * 1.15 : sky.hemiIntensity,
      nightFactor: env === 'scifi' ? 0.95 : isNight ? 0.85 : 0,
      envIntensity,
      warmGlow,
    });
  }

  const hour = ((overrideTime ?? level.timeOfDay ?? 12) % 24 + 24) % 24;
  const sunAngleRad = ((hour - 6) / 24) * Math.PI * 2;
  const sunElev = Math.sin(sunAngleRad);
  const sunHoriz = Math.cos(sunAngleRad);
  const azOffsetRad = (((level.sunAngle ?? 38) - 38) * Math.PI) / 180;
  const cosA = Math.cos(azOffsetRad);
  const sinA = Math.sin(azOffsetRad);

  const rawSunX = sunHoriz * 64;
  const rawSunZ = 32;
  _atmoSolarPos.set(
    rawSunX * cosA - rawSunZ * sinA,
    Math.max(-24, sunElev * 56) + 12,
    rawSunX * sinA + rawSunZ * cosA
  );

  // Opposite-orbit 24h Moon trajectory (rises at sunset ~18:00, peaks midnight 00:00, sets dawn ~06:00)
  const moonOrbitRad = sunAngleRad + Math.PI;
  const moonElevSin = Math.sin(moonOrbitRad);
  const moonHorizCos = Math.cos(moonOrbitRad);
  const moonAzBias = (((level.moonAngle ?? 215) - 215) * Math.PI) / 180;
  const mCos = Math.cos(azOffsetRad + moonAzBias * 0.45);
  const mSin = Math.sin(azOffsetRad + moonAzBias * 0.45);
  const rawMoonX = moonHorizCos * 64;
  const rawMoonZ = -26;
  _atmoLunarPos.set(
    rawMoonX * mCos - rawMoonZ * mSin,
    Math.max(10, moonElevSin * 56 + 18),
    rawMoonX * mSin + rawMoonZ * mCos
  );

  const nightFactor = THREE.MathUtils.clamp(1 - (sunElev + 0.12) / 0.45, 0, 1);
  const moonLightBlend = THREE.MathUtils.smoothstep(nightFactor, 0.2, 0.85);
  const sunPos = applySunElevationOverride(
    _atmoSunPosOut.copy(_atmoSolarPos).lerp(_atmoLunarPos, moonLightBlend)
  );

  let a = ATMO_TIME_STOPS[0];
  let b = ATMO_TIME_STOPS[ATMO_TIME_STOPS.length - 1];
  for (let i = 0; i < ATMO_TIME_STOPS.length - 1; i++) {
    if (hour >= ATMO_TIME_STOPS[i].h && hour <= ATMO_TIME_STOPS[i + 1].h) {
      a = ATMO_TIME_STOPS[i];
      b = ATMO_TIME_STOPS[i + 1];
      break;
    }
  }
  const span = Math.max(0.001, b.h - a.h);
  const t = THREE.MathUtils.clamp((hour - a.h) / span, 0, 1);

  const zenith = _atmoZenithOut.set(a.zen).lerp(_atmoTmpCol.set(b.zen), t);
  const midColor = _atmoMidOut.set(a.mid).lerp(_atmoTmpCol.set(b.mid), t);
  const horizon = _atmoHorizonOut.set(a.hor).lerp(_atmoTmpCol.set(b.hor), t);
  const sunColor = _atmoSunColOut.set(a.sun).lerp(_atmoTmpCol.set(b.sun), t);
  const hemiSky = _atmoHemiSkyOut.set(a.hSky).lerp(_atmoTmpCol.set(b.hSky), t);
  const hemiGround = _atmoHemiGndOut.set(a.hGnd).lerp(_atmoTmpCol.set(b.hGnd), t);

  if (level.sky === 'cave') {
    zenith.lerp(_atmoCaveZen, 0.75);
    midColor.lerp(_atmoCaveMid, 0.75);
    horizon.lerp(_atmoCaveHor, 0.75);
  } else if (level.sky === 'storm') {
    zenith.lerp(_atmoStormZen, 0.65);
    midColor.lerp(_atmoStormMid, 0.65);
    horizon.lerp(_atmoStormHor, 0.65);
  }

  return applyTuning({
    zenithColor: zenith,
    midColor,
    horizonColor: horizon,
    fogColor: _atmoFogOut.copy(horizon).lerp(midColor, 0.22),
    sunColor,
    sunIntensity: THREE.MathUtils.lerp(a.sInt, b.sInt, t) * (style === 'softFantasy' ? 1.1 : 1),
    sunPos,
    hemiSky,
    hemiGround,
    hemiIntensity: THREE.MathUtils.lerp(a.hInt, b.hInt, t) * (style === 'softFantasy' ? 1.15 : 1),
    nightFactor,
    envIntensity: THREE.MathUtils.lerp(a.envInt, b.envInt, t),
    warmGlow: THREE.MathUtils.lerp(a.glow, b.glow, t),
  });
}

const ATMO_TIME_STOPS: {
  h: number;
  zen: string;
  mid: string;
  hor: string;
  sun: string;
  sInt: number;
  hSky: string;
  hGnd: string;
  hInt: number;
  envInt: number;
  glow: number;
}[] = [
  { h: 0, zen: '#090F26', mid: '#132042', hor: '#1A2950', sun: '#B4CEFF', sInt: 0.96, hSky: '#394E8C', hGnd: '#192036', hInt: 0.58, envInt: 0.22, glow: 0.04 },
  { h: 5, zen: '#162044', mid: '#443B64', hor: '#7A546D', sun: '#FFA97A', sInt: 0.88, hSky: '#6C5E96', hGnd: '#2A2740', hInt: 0.58, envInt: 0.22, glow: 0.55 },
  { h: 6.5, zen: '#2D4E88', mid: '#B5727A', hor: '#F2A36F', sun: '#FFC188', sInt: 1.32, hSky: '#D2A6A0', hGnd: '#4A3B36', hInt: 0.64, envInt: 0.29, glow: 0.88 },
  { h: 12, zen: '#3674BA', mid: '#6CA5DA', hor: '#93C4E8', sun: '#FFF1D8', sInt: 1.58, hSky: '#A8D2F0', hGnd: '#4E663C', hInt: 0.68, envInt: 0.4, glow: 0.3 },
  { h: 16.2, zen: '#2C6CB5', mid: '#63A5DC', hor: '#A8D4F0', sun: '#FFF0D4', sInt: 1.66, hSky: '#8ECAE6', hGnd: '#4A5D3F', hInt: 0.76, envInt: 0.38, glow: 0.56 },
  { h: 17.8, zen: '#34466E', mid: '#A66E64', hor: '#D88E5A', sun: '#FFA95C', sInt: 1.48, hSky: '#988DB2', hGnd: '#3E3026', hInt: 0.62, envInt: 0.26, glow: 0.92 },
  { h: 19.5, zen: '#162148', mid: '#3A345D', hor: '#5E4668', sun: '#B9CCFF', sInt: 0.94, hSky: '#464F8C', hGnd: '#20223A', hInt: 0.57, envInt: 0.22, glow: 0.38 },
  { h: 24, zen: '#090F26', mid: '#132042', hor: '#1A2950', sun: '#B4CEFF', sInt: 0.96, hSky: '#394E8C', hGnd: '#192036', hInt: 0.58, envInt: 0.22, glow: 0.04 },
];
const _atmoSolarPos = new THREE.Vector3();
const _atmoLunarPos = new THREE.Vector3();
const _atmoSunPosOut = new THREE.Vector3();
const _atmoZenithOut = new THREE.Color();
const _atmoMidOut = new THREE.Color();
const _atmoHorizonOut = new THREE.Color();
const _atmoFogOut = new THREE.Color();
const _atmoSunColOut = new THREE.Color();
const _atmoHemiSkyOut = new THREE.Color();
const _atmoHemiGndOut = new THREE.Color();
const _atmoTmpCol = new THREE.Color();
const _atmoCaveZen = new THREE.Color('#191326');
const _atmoCaveMid = new THREE.Color('#201830');
const _atmoCaveHor = new THREE.Color('#251C38');
const _atmoStormZen = new THREE.Color('#2A3444');
const _atmoStormMid = new THREE.Color('#3B4759');
const _atmoStormHor = new THREE.Color('#4B586B');

const _atmoMoonDir = new THREE.Vector3();
const _atmoCloudTint = new THREE.Color();
const _atmoNightCloudCol = new THREE.Color('#475A7E');
const _atmoStormCloudCol = new THREE.Color('#49556B');

export function applyAtmosphere(
  scene: THREE.Scene,
  sunLight: THREE.DirectionalLight,
  hemiLight: THREE.HemisphereLight,
  level: GameLevel,
  renderer?: WebGPURenderer,
  overrideTime?: number,
  options?: { isWorldMapMode?: boolean; skipPmremUpdate?: boolean }
): ComputedAtmosphere {
  const atmo = computeAtmosphereState(level, overrideTime);
  const style: VisualStyleId = level.visualStyle ?? 'painterlyPBR';
  const env = getEnvironmentType(level);
  const isWmMode = Boolean(options?.isWorldMapMode);
  const isStormActive =
    level.stormClouds !== undefined
      ? level.stormClouds
      : level.weather === 'storm' || level.sky === 'storm';
  const stormFactor = isStormActive
    ? THREE.MathUtils.clamp(level.stormIntensity ?? 0.85, 0, 1)
    : 0;
  const stormLightning = isStormActive && (level.stormLightning ?? true);
  const baseCloudDensity = THREE.MathUtils.clamp(
    level.cloudDensity ?? (isStormActive ? 0.88 : level.sky === 'mist' ? 0.72 : isWmMode ? 0 : 0.58),
    0,
    1
  );
  const cloudDensity =
    level.weather === 'storm' && level.stormClouds !== false
      ? Math.max(baseCloudDensity, 0.58)
      : baseCloudDensity;
  const cloudOpacity = THREE.MathUtils.clamp(level.cloudOpacity ?? 0.88, 0, 1);
  const cloudSoftness = THREE.MathUtils.clamp(level.cloudSoftness ?? 0.68, 0, 1);
  const cloudHeightOffset = THREE.MathUtils.clamp(level.cloudHeight ?? 0, -20, 60);
  const cloudSpeed = THREE.MathUtils.clamp(level.cloudSpeed ?? 1.0, 0, 3.0);
  const cloudScale = THREE.MathUtils.clamp(level.cloudScale ?? 1.0, 0.5, 2.0);

  const sunVisible = level.sunVisible !== false;
  const sunSize = THREE.MathUtils.clamp(level.sunSize ?? 1.0, 0.4, 2.4);
  const sunGlow = THREE.MathUtils.clamp(level.sunGlow ?? 1.0, 0, 2.0);

  const moonMode = level.moonMode ?? 'auto';
  const moonVis =
    moonMode === 'off'
      ? 0
      : moonMode === 'always'
      ? 1
      : THREE.MathUtils.clamp((atmo.nightFactor - 0.08) * 1.55, 0, 1);
  const moonPhase = THREE.MathUtils.clamp(level.moonPhase ?? 0.54, 0, 1);
  const moonSize = THREE.MathUtils.clamp(level.moonSize ?? 1.45, 0.4, 2.6);
  const moonGlow = THREE.MathUtils.clamp(level.moonGlow ?? 1.25, 0, 2.0);
  const hasDynTime = level.timeOfDay !== undefined || overrideTime !== undefined;
  if (hasDynTime && level.moonElevation === undefined) {
    const dynHour = ((overrideTime ?? level.timeOfDay ?? 12) % 24 + 24) % 24;
    const moonOrbitRad = ((dynHour - 6) / 24) * Math.PI * 2 + Math.PI;
    const azOff = (((level.sunAngle ?? 38) - 38) * Math.PI) / 180 + (((level.moonAngle ?? 215) - 215) * Math.PI) / 180 * 0.45;
    const rawMX = Math.cos(moonOrbitRad) * 64;
    const rawMZ = -26;
    _atmoMoonDir
      .set(
        rawMX * Math.cos(azOff) - rawMZ * Math.sin(azOff),
        Math.max(-8, Math.sin(moonOrbitRad) * 56 + 16),
        rawMX * Math.sin(azOff) + rawMZ * Math.cos(azOff)
      )
      .normalize();
  } else {
    const moonAzRad = ((level.moonAngle ?? 215) * Math.PI) / 180;
    const moonElRad = (THREE.MathUtils.clamp(level.moonElevation ?? 34, 5, 82) * Math.PI) / 180;
    _atmoMoonDir
      .set(
        Math.cos(moonAzRad) * Math.cos(moonElRad),
        Math.sin(moonElRad),
        Math.sin(moonAzRad) * Math.cos(moonElRad)
      )
      .normalize();
  }
  const moonDir = _atmoMoonDir;

  const starScale = THREE.MathUtils.clamp(level.starIntensity ?? 1, 0, 1.5);
  const starDensity = THREE.MathUtils.clamp(level.starDensity ?? 0.85, 0.1, 1.5);
  const starSize = THREE.MathUtils.clamp(level.starSize ?? 1.0, 0.4, 2.4);
  const starTwinkle = THREE.MathUtils.clamp(level.starTwinkle ?? 0.85, 0, 2.0);
  const starTint = level.starTint ?? 'natural';

  const auroraEnabled = Boolean(level.auroraEnabled);
  const auroraIntensityRaw = auroraEnabled
    ? THREE.MathUtils.clamp(level.auroraIntensity ?? 1.0, 0, 2.0)
    : 0;
  // Vivid at night/twilight, subtly visible even in daylight when user explicitly enables aurora
  const auroraVisMult = auroraEnabled
    ? THREE.MathUtils.lerp(0.38, 1.15, THREE.MathUtils.clamp(atmo.nightFactor * 1.15, 0, 1))
    : 0;
  const auroraIntensity = auroraIntensityRaw * auroraVisMult;
  const auroraSpeed = THREE.MathUtils.clamp(level.auroraSpeed ?? 0.85, 0, 2.5);
  const auroraHeight = THREE.MathUtils.clamp(level.auroraHeight ?? 0.34, 0.12, 0.75);
  const auroraSpread = THREE.MathUtils.clamp(level.auroraSpread ?? 0.75, 0.2, 1.5);

  if (scene.background instanceof THREE.Color) {
    scene.background.copy(atmo.horizonColor);
  } else {
    scene.background = atmo.horizonColor.clone();
  }
  if (renderer && !isWmMode && !(options?.skipPmremUpdate && scene.userData.__makerOutdoorEnvTex)) {
    syncOutdoorSkyEnvironmentPMREM(scene, renderer, atmo, env);
  }
  scene.environmentIntensity = atmo.envIntensity;
  syncBotwStyleUniforms(style, atmo, env, cloudDensity, isStormActive ? 'storm' : level.sky);
  syncBotwSceneFog(
    scene,
    atmo,
    env,
    level.fog,
    cloudDensity,
    isStormActive ? 'storm' : level.sky,
    IslandTerrain.waterLevel,
    level.vistaHeightFog ?? 1,
    {
      heightFogLevel:
        level.volumetricFogHeight !== undefined
          ? level.volumetricFogHeight
          : IslandTerrain.waterLevel + 3.4,
      softness: level.volumetricFogSoftness ?? 8.0,
      noise: level.volumetricFogNoise ?? 0.85,
      patchiness: level.volumetricFogPatchiness ?? 0.45,
      wind: level.wind ?? 0.45,
    }
  );
  if (isWmMode) {
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.density *= 0.14;
    }
    const fogU = scene.userData.botwFogUniforms as
      | {
          uFogDensity: { value: number };
          uHeightFogDensity: { value: number };
          uSunInscatterStrength: { value: number };
        }
      | undefined;
    if (fogU) {
      fogU.uFogDensity.value *= 0.14;
      fogU.uHeightFogDensity.value *= 0.1;
      fogU.uSunInscatterStrength.value *= 0.35;
    }
  }

  sunLight.color.copy(atmo.sunColor);
  sunLight.intensity = atmo.sunIntensity;
  sunLight.position.copy(atmo.sunPos);

  hemiLight.color.copy(atmo.hemiSky);
  hemiLight.groundColor.copy(atmo.hemiGround);
  hemiLight.intensity = atmo.hemiIntensity;

  if (renderer) {
    const goldenScale = level.sky === 'golden' ? 0.94 : 1.0;
    renderer.toneMappingExposure =
      (env === 'dungeon'
        ? 1.14
        : style === 'softFantasy'
        ? 1.05
        : style === 'celToon'
        ? 0.98
        : 0.99) * goldenScale;
  }

  _atmoCloudTint
    .set('#F5EDE4')
    .lerp(atmo.horizonColor, atmo.warmGlow * 0.42)
    .lerp(atmo.sunColor, 0.22);
  if (atmo.nightFactor > 0) {
    _atmoCloudTint.lerp(_atmoNightCloudCol, atmo.nightFactor * 0.72);
  }
  if (stormFactor > 0.01) {
    _atmoCloudTint.lerp(_atmoStormCloudCol, stormFactor * 0.78);
  }
  const cloudTint = _atmoCloudTint;

  // Persist live motion & storm parameters on scene.userData for zero-alloc per-frame updates
  scene.userData.__makerCloudSpeed = cloudSpeed;
  scene.userData.__makerCloudHeightOffset = cloudHeightOffset;
  scene.userData.__makerAuroraSpeed = auroraSpeed;
  scene.userData.__makerStormFactor = stormFactor;
  scene.userData.__makerStormLightning = stormLightning;
  scene.userData.__makerStarTwinkle = starTwinkle;

  const skyDome =
    (scene.userData.__makerSkyDome as THREE.Mesh | undefined) ??
    (scene.getObjectByName('maker-skydome') as THREE.Mesh | undefined);
  if (skyDome) {
    scene.userData.__makerSkyDome = skyDome;
    skyDome.visible = env !== 'dungeon';
    const skyU = skyDome.userData?.skyUniforms as
      | {
          uZenith: { value: THREE.Color };
          uMidSky: { value: THREE.Color };
          uHorizon: { value: THREE.Color };
          uSunDir: { value: THREE.Vector3 };
          uSunColor: { value: THREE.Color };
          uSunVisible: { value: number };
          uSunSize: { value: number };
          uSunGlow: { value: number };
          uWarmGlow: { value: number };
          uMoonDir: { value: THREE.Vector3 };
          uMoonVis: { value: number };
          uMoonPhase: { value: number };
          uMoonSize: { value: number };
          uMoonGlow: { value: number };
          uMoonColor: { value: THREE.Color };
          uAuroraIntensity: { value: number };
          uAuroraTime: { value: number };
          uAuroraHeight: { value: number };
          uAuroraSpread: { value: number };
          uAuroraColorA: { value: THREE.Color };
          uAuroraColorB: { value: THREE.Color };
          uCloudDensity: { value: number };
          uCloudOpacity: { value: number };
          uCloudSoftness: { value: number };
          uCloudHeightNorm: { value: number };
          uCloudScale: { value: number };
          uCloudColor: { value: THREE.Color };
          uStormFactor: { value: number };
          uLightningFlash: { value: number };
          uTime: { value: number };
        }
      | undefined;
    if (skyU) {
      skyU.uZenith.value.copy(atmo.zenithColor);
      skyU.uMidSky.value.copy(atmo.midColor);
      skyU.uHorizon.value.copy(atmo.horizonColor);
      skyU.uSunDir.value.copy(atmo.sunPos).normalize();
      skyU.uSunColor.value.copy(atmo.sunColor);
      skyU.uSunVisible.value = sunVisible ? Math.max(0, 1 - atmo.nightFactor * 0.92) : 0;
      skyU.uSunSize.value = sunSize;
      skyU.uSunGlow.value = sunGlow;
      skyU.uWarmGlow.value = atmo.warmGlow;
      skyU.uMoonDir.value.copy(moonDir);
      skyU.uMoonVis.value = moonVis;
      skyU.uMoonPhase.value = moonPhase;
      skyU.uMoonSize.value = moonSize;
      skyU.uMoonGlow.value = moonGlow;
      skyU.uMoonColor.value.set(level.moonColor || '#DDE8FF');
      skyU.uAuroraIntensity.value = auroraIntensity;
      skyU.uAuroraHeight.value = auroraHeight;
      skyU.uAuroraSpread.value = auroraSpread;
      skyU.uAuroraColorA.value.set(level.auroraColorA || '#34D399');
      skyU.uAuroraColorB.value.set(level.auroraColorB || '#8B5CF6');
      skyU.uCloudDensity.value = env === 'sideScroller' ? cloudDensity * 0.45 : cloudDensity;
      skyU.uCloudOpacity.value = cloudOpacity;
      skyU.uCloudSoftness.value = cloudSoftness;
      skyU.uCloudHeightNorm.value = THREE.MathUtils.clamp((cloudHeightOffset + 20) / 80, 0, 1);
      skyU.uCloudScale.value = cloudScale;
      skyU.uCloudColor.value.copy(cloudTint);
      skyU.uStormFactor.value = stormFactor;
      if (!stormLightning) {
        skyU.uLightningFlash.value = 0;
      }
    }
  }

  const stars =
    (scene.userData.__makerStars as THREE.Points | undefined) ??
    (scene.getObjectByName('maker-stars') as THREE.Points | undefined);
  if (stars && stars.material instanceof THREE.PointsMaterial) {
    scene.userData.__makerStars = stars;
    const baseStarOpacity = THREE.MathUtils.clamp(
      atmo.nightFactor * 0.94 * starScale * (1 - cloudDensity * cloudOpacity * 0.52),
      0,
      1
    );
    stars.userData.baseOpacity = baseStarOpacity;
    stars.material.opacity = baseStarOpacity;
    const baseStarPx = (stars.userData.baseSize as number | undefined) ?? 8.5;
    stars.material.size = baseStarPx * starSize;
    if (starTint === 'cool') {
      stars.material.color.set('#CFE6FF');
    } else if (starTint === 'warm') {
      stars.material.color.set('#FFE9C2');
    } else {
      stars.material.color.set('#FFFFFF');
    }
    const maxStars = (stars.userData.maxCount as number | undefined) ?? 1100;
    const activeStarCount = Math.max(
      20,
      Math.min(maxStars, Math.round(maxStars * THREE.MathUtils.clamp(starDensity / 1.25, 0.08, 1)))
    );
    stars.geometry.setDrawRange(0, activeStarCount);
    stars.visible = env !== 'dungeon' && baseStarOpacity > 0.02;
  }

  const clouds =
    (scene.userData.__makerClouds as THREE.Group | undefined) ??
    (scene.getObjectByName('maker-clouds') as THREE.Group | undefined);
  scene.userData.__makerCloudDensity = cloudDensity;
  if (clouds) {
    scene.userData.__makerClouds = clouds;
    clouds.visible =
      !isWmMode &&
      env !== 'dungeon' &&
      env !== 'sideScroller' &&
      cloudDensity > 0.015 &&
      cloudOpacity > 0.015;
    const cloudU = clouds.userData?.cloudUniforms as
      | {
          uCloudColor: { value: THREE.Color };
          uEmissiveColor: { value: THREE.Color };
          uEmissiveIntensity: { value: number };
          uSoftness: { value: number };
          uOpacity: { value: number };
          uStorm: { value: number };
        }
      | undefined;
    if (cloudU) {
      cloudU.uCloudColor.value.copy(cloudTint);
      cloudU.uEmissiveColor.value.copy(atmo.horizonColor).multiplyScalar(atmo.warmGlow * 0.22);
      const baseEmissiveIntensity =
        stormFactor > 0.2
          ? 0.05
          : atmo.nightFactor > 0.35
          ? 0.04
          : atmo.warmGlow > 0.4
          ? 0.44
          : 0.14;
      cloudU.uEmissiveIntensity.value = baseEmissiveIntensity;
      clouds.userData.baseEmissiveIntensity = baseEmissiveIntensity;
      if (!(clouds.userData.baseEmissiveColor instanceof THREE.Color)) {
        clouds.userData.baseEmissiveColor = new THREE.Color();
      }
      (clouds.userData.baseEmissiveColor as THREE.Color).copy(cloudU.uEmissiveColor.value);
      cloudU.uSoftness.value = cloudSoftness;
      cloudU.uOpacity.value = cloudOpacity;
      cloudU.uStorm.value = stormFactor;
    }
    const qualityTier = (scene.userData.__makerTerrainQuality as TerrainQualityTier | undefined) ?? 'balanced';
    const maxBand = qualityTier === 'performance' ? 0 : qualityTier === 'balanced' ? 1 : 2;
    const cloudRadiusScale = (clouds.userData.radiusScale as number | undefined) ?? 1.0;
    const fullnessScale = (0.72 + cloudDensity * 0.52) * cloudScale * (1 + stormFactor * 0.16);
    for (const child of clouds.children) {
      const ud = child.userData as {
        priority?: number;
        baseScale?: number;
        band?: number;
        baseY?: number;
      };
      const priority = ud.priority ?? 0.5;
      const baseScale = ud.baseScale ?? 3.0;
      const band = ud.band ?? 0;
      const isVisible = band <= maxBand && priority < cloudDensity;
      child.visible = isVisible;
      if (isVisible) {
        const edgeFade = THREE.MathUtils.clamp((cloudDensity - priority) / 0.14, 0.35, 1);
        const s = baseScale * fullnessScale * edgeFade;
        child.scale.set(s, s * (1 + stormFactor * 0.24), s);
        // Only initialize Y before updateSkyClouds takes over; overwriting Y here every 0.4s
        // strips the smooth vertical bob and causes visible cloud jerkiness!
        if (ud.baseY !== undefined && !(clouds.userData.__bobbingActive as boolean | undefined)) {
          child.position.y = ud.baseY + cloudHeightOffset * cloudRadiusScale;
        }
      }
    }
  }

  const volAtmo = scene.userData.volumetricAtmosphere as VolumetricAtmosphereSystem | undefined;
  if (volAtmo) {
    volAtmo.applyConfig(level);
    volAtmo.syncAtmosphere(atmo, level);
  }

  return atmo;
}

export function applyAtmosphereQualityToScene(scene: THREE.Scene, tier: TerrainQualityTier): void {
  syncTerrainAtmosphereQuality(tier);
  scene.userData.__makerTerrainQuality = tier;
  const volAtmo = scene.userData.volumetricAtmosphere as VolumetricAtmosphereSystem | undefined;
  if (volAtmo) {
    volAtmo.setQuality(tier);
  }
  const clouds =
    (scene.userData.__makerClouds as THREE.Group | undefined) ??
    (scene.getObjectByName('maker-clouds') as THREE.Group | undefined);
  if (!clouds) return;
  const maxBand = tier === 'performance' ? 0 : tier === 'balanced' ? 1 : 2;
  const cloudDensity =
    typeof scene.userData.__makerCloudDensity === 'number'
      ? (scene.userData.__makerCloudDensity as number)
      : 0.58;
  for (const child of clouds.children) {
    const ud = child.userData as { priority?: number; band?: number };
    const priority = ud.priority ?? 0.5;
    const band = ud.band ?? 0;
    child.visible = band <= maxBand && priority < cloudDensity;
  }
}

let _sharedSoftCloudUnitGeo: THREE.BufferGeometry | null = null;
function getSharedSoftCloudPuffGeometry(): THREE.BufferGeometry {
  if (!_sharedSoftCloudUnitGeo) {
    // Smooth organic cumulus lobe with gently flattened bottom plane (no harsh polyhedral facets)
    const geo = new THREE.SphereGeometry(1.0, 18, 12);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const billow = 1.0 + Math.sin(x * 3.1 + z * 2.4) * 0.06 + Math.cos(y * 2.8 - x * 1.9) * 0.05;
      const flatBaseY = y < 0 ? y * 0.62 : y * (0.94 + Math.cos(x * 2.2) * 0.06);
      pos.setXYZ(i, x * billow, flatBaseY * billow, z * billow);
    }
    geo.computeVertexNormals();
    _sharedSoftCloudUnitGeo = geo;
  }
  return _sharedSoftCloudUnitGeo;
}

let _sharedStarSpriteTex: THREE.CanvasTexture | null = null;
function getSharedStarSpriteTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  if (_sharedStarSpriteTex) return _sharedStarSpriteTex;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
    grad.addColorStop(0.0, 'rgba(255,255,255,1.0)');
    grad.addColorStop(0.22, 'rgba(255,255,255,0.92)');
    grad.addColorStop(0.55, 'rgba(220,235,255,0.28)');
    grad.addColorStop(1.0, 'rgba(200,220,255,0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  _sharedStarSpriteTex = tex;
  return tex;
}

const _sharedMergedCloudGeos: (THREE.BufferGeometry | null)[] = [null, null, null];

function getSharedMergedCloudGeometry(variant = 0): THREE.BufferGeometry {
  const idx = Math.abs(variant) % 3;
  const cached = _sharedMergedCloudGeos[idx];
  if (cached) return cached;

  const puffLayouts: [number, number, number, number, number, number, number][][] = [
    [
      [0, 0.25, 0, 2.35, 1.35, 0.74, 1.08],
      [-2.15, -0.15, 0.35, 1.65, 1.15, 0.68, 0.96],
      [2.25, -0.1, -0.25, 1.75, 1.2, 0.7, 1.0],
      [-0.85, 0.95, 0.18, 1.55, 1.05, 0.88, 0.95],
      [1.05, 0.82, -0.15, 1.45, 1.0, 0.84, 0.92],
    ],
    [
      [0, 0.15, 0, 2.55, 1.45, 0.7, 1.05],
      [-2.45, -0.15, -0.2, 1.7, 1.15, 0.64, 0.95],
      [2.4, -0.18, 0.3, 1.65, 1.12, 0.66, 0.94],
      [0.35, 1.08, 0.1, 1.68, 1.08, 0.9, 0.98],
      [-1.15, 0.72, -0.22, 1.38, 1.0, 0.82, 0.9],
    ],
    [
      [-0.4, 0.18, 0, 2.15, 1.25, 0.72, 1.0],
      [1.55, 0.08, 0.25, 1.88, 1.18, 0.7, 0.96],
      [-2.15, -0.2, 0.2, 1.35, 1.08, 0.64, 0.88],
      [0.55, 0.92, -0.12, 1.48, 1.02, 0.88, 0.94],
    ],
  ];

  const unitGeo = getSharedSoftCloudPuffGeometry();
  const layout = puffLayouts[idx];
  const parts: THREE.BufferGeometry[] = [];
  const mat4 = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const scl = new THREE.Vector3();

  for (let i = 0; i < layout.length; i++) {
    const [px, py, pz, r, sx, sy, sz] = layout[i];
    const g = unitGeo.clone();
    pos.set(px, py, pz);
    euler.set(((i * 0.7 + idx) % 1) * 0.45, (i * 1.1 + idx) % Math.PI, 0);
    quat.setFromEuler(euler);
    scl.set(r * sx, r * sy, r * sz);
    mat4.compose(pos, quat, scl);
    g.applyMatrix4(mat4);
    parts.push(g);
  }

  const merged = mergeGeometries(parts, false) ?? unitGeo.clone();
  for (const p of parts) p.dispose();
  merged.computeBoundingSphere();
  _sharedMergedCloudGeos[idx] = merged;
  return merged;
}

export function createFacetedCloudMesh(mat: THREE.Material, variant = 0): THREE.Mesh {
  const cloud = new THREE.Mesh(getSharedMergedCloudGeometry(variant), mat);
  cloud.castShadow = false;
  cloud.receiveShadow = false;
  cloud.userData.skipBotwStyle = true;
  return cloud;
}

const _lightningColor = new THREE.Color('#B8DCFF');

export function updateSkyClouds(scene: THREE.Scene, elapsed: number, wind = 0.3) {
  syncBotwTime(elapsed, scene);
  const cloudSpeedMult =
    typeof scene.userData.__makerCloudSpeed === 'number'
      ? (scene.userData.__makerCloudSpeed as number)
      : 1.0;
  const auroraSpeedMult =
    typeof scene.userData.__makerAuroraSpeed === 'number'
      ? (scene.userData.__makerAuroraSpeed as number)
      : 0.85;
  const heightOffset =
    typeof scene.userData.__makerCloudHeightOffset === 'number'
      ? (scene.userData.__makerCloudHeightOffset as number)
      : 0;
  const stormFactor =
    typeof scene.userData.__makerStormFactor === 'number'
      ? (scene.userData.__makerStormFactor as number)
      : 0;
  const stormLightning = Boolean(scene.userData.__makerStormLightning);
  const starTwinkle =
    typeof scene.userData.__makerStarTwinkle === 'number'
      ? (scene.userData.__makerStarTwinkle as number)
      : 0.85;

  // Periodic soft internal cloud sheet-lightning pulse during storms
  let flash = 0;
  if (stormLightning && stormFactor > 0.15) {
    const cycle = elapsed % 7.3;
    if (cycle > 5.8 && cycle < 6.08) {
      flash = Math.sin(((cycle - 5.8) / 0.28) * Math.PI) * 0.95;
    } else if (cycle > 6.18 && cycle < 6.32) {
      flash = Math.sin(((cycle - 6.18) / 0.14) * Math.PI) * 0.65;
    }
  }

  let skyDome = scene.userData.__makerSkyDome as THREE.Mesh | undefined;
  if (!skyDome) {
    skyDome = scene.getObjectByName('maker-skydome') as THREE.Mesh | undefined;
    if (skyDome) scene.userData.__makerSkyDome = skyDome;
  }
  const skyU = skyDome?.userData?.skyUniforms as
    | {
        uTime?: { value: number };
        uAuroraTime?: { value: number };
        uLightningFlash?: { value: number };
      }
    | undefined;
  if (skyDome && skyDome.visible && skyU) {
    if (skyU.uTime) {
      skyU.uTime.value = elapsed * (0.35 + wind * 0.9) * cloudSpeedMult;
    }
    if (skyU.uAuroraTime) {
      skyU.uAuroraTime.value = elapsed * auroraSpeedMult;
    }
    if (skyU.uLightningFlash) {
      skyU.uLightningFlash.value = flash;
    }
  }

  // Selective intermittent star twinkle: only a sparse subset of stars sparkle briefly with quiet gaps
  let stars = scene.userData.__makerStars as THREE.Points | undefined;
  if (!stars) {
    stars = scene.getObjectByName('maker-stars') as THREE.Points | undefined;
    if (stars) scene.userData.__makerStars = stars;
  }
  if (stars && stars.visible && stars.material instanceof THREE.PointsMaterial) {
    const baseOp = (stars.userData.baseOpacity as number | undefined) ?? stars.material.opacity;
    stars.material.opacity = baseOp;
    const baseColors = stars.userData.baseColors as Float32Array | undefined;
    const nextAt = stars.userData.twinkleNextAt as Float32Array | undefined;
    const durArr = stars.userData.twinkleDur as Float32Array | undefined;
    const speedArr = stars.userData.twinkleSpeed as Float32Array | undefined;
    const maskArr = stars.userData.twinkleMask as Uint8Array | undefined;
    const colAttr = stars.geometry.getAttribute('color') as THREE.BufferAttribute | undefined;
    const lastTick = (stars.userData.lastStarTwinkleTick as number | undefined) ?? -1;
    if (baseColors && nextAt && durArr && speedArr && maskArr && colAttr && elapsed - lastTick >= 0.066) {
      stars.userData.lastStarTwinkleTick = elapsed;
      const arr = colAttr.array as Float32Array;
      const drawCount = stars.geometry.drawRange.count > 0
        ? Math.min(colAttr.count, stars.geometry.drawRange.count)
        : colAttr.count;
      const twinkleAmt = THREE.MathUtils.clamp(starTwinkle, 0, 2.0);
      let anyColorChanged = false;
      for (let i = 0; i < drawCount; i++) {
        const i3 = i * 3;
        let nr = baseColors[i3];
        let ng = baseColors[i3 + 1];
        let nb = baseColors[i3 + 2];
        if (twinkleAmt > 0.01 && maskArr[i] !== 0) {
          const tStart = nextAt[i];
          const dur = durArr[i];
          if (elapsed >= tStart) {
            const localT = elapsed - tStart;
            if (localT < dur) {
              const u = localT / dur;
              const env = Math.sin(u * Math.PI); // smooth 0 -> 1 -> 0 envelope
              const wave = Math.sin(localT * speedArr[i]);
              const mult = 1.0 + env * wave * 0.62 * Math.min(1.4, twinkleAmt);
              nr = Math.min(1.5, nr * mult);
              ng = Math.min(1.5, ng * mult);
              nb = Math.min(1.5, nb * mult);
            } else {
              // Schedule next quiet gap (3.5s..14s) so not all stars twinkle continuously
              const gapScale = twinkleAmt > 0.2 ? 1 / Math.min(1.5, Math.max(0.45, twinkleAmt)) : 2.2;
              const pseudo = Math.abs(Math.sin(i * 12.9898 + elapsed * 0.37) * 43758.5453) % 1;
              nextAt[i] = elapsed + (3.6 + pseudo * 10.4) * gapScale;
            }
          }
        }
        if (
          Math.abs(arr[i3] - nr) > 0.004 ||
          Math.abs(arr[i3 + 1] - ng) > 0.004 ||
          Math.abs(arr[i3 + 2] - nb) > 0.004
        ) {
          arr[i3] = nr;
          arr[i3 + 1] = ng;
          arr[i3 + 2] = nb;
          anyColorChanged = true;
        }
      }
      if (anyColorChanged) {
        colAttr.needsUpdate = true;
      }
    }
  }

  let clouds = scene.userData.__makerClouds as THREE.Group | undefined;
  if (!clouds) {
    clouds = scene.getObjectByName('maker-clouds') as THREE.Group | undefined;
    if (clouds) scene.userData.__makerClouds = clouds;
  }
  if (!clouds || !clouds.visible) return;

  const cloudU = clouds.userData?.cloudUniforms as
    | {
        uTime?: { value: number };
        uEmissiveColor?: { value: THREE.Color };
        uEmissiveIntensity?: { value: number };
      }
    | undefined;
  if (cloudU?.uTime) {
    cloudU.uTime.value = elapsed * (0.4 + wind * 0.7) * Math.max(0.1, cloudSpeedMult);
  }
  if (cloudU?.uEmissiveColor && cloudU?.uEmissiveIntensity) {
    const baseEmInt = (clouds.userData.baseEmissiveIntensity as number | undefined) ?? 0.14;
    const baseEmCol = clouds.userData.baseEmissiveColor as THREE.Color | undefined;
    if (flash > 0.02) {
      cloudU.uEmissiveColor.value.copy(_lightningColor);
      cloudU.uEmissiveIntensity.value = baseEmInt + flash * 0.55 * stormFactor;
    } else if (baseEmCol) {
      cloudU.uEmissiveColor.value.copy(baseEmCol);
      cloudU.uEmissiveIntensity.value = baseEmInt;
    }
  }

  const speedBoost = (0.35 + wind * 1.15) * cloudSpeedMult;
  const cloudRadiusScale = (clouds.userData.radiusScale as number | undefined) ?? 1.0;
  clouds.userData.__bobbingActive = true;
  for (const child of clouds.children) {
    if (!child.visible) continue;
    const ud = child.userData as {
      baseAngle?: number;
      radius?: number;
      baseY?: number;
      driftSpeed?: number;
      bobPhase?: number;
    };
    if (ud.baseAngle === undefined || ud.radius === undefined || ud.baseY === undefined) continue;
    const ang = ud.baseAngle + elapsed * (ud.driftSpeed ?? 0.008) * speedBoost;
    child.position.set(
      Math.cos(ang) * ud.radius,
      ud.baseY +
        heightOffset * cloudRadiusScale +
        Math.sin(elapsed * 0.45 + (ud.bobPhase ?? 0)) * 0.9 * cloudRadiusScale,
      Math.sin(ang) * ud.radius
    );
    child.rotation.y = -ang + Math.PI * 0.5;
  }
}

const _syncSunDirTmp = new THREE.Vector3();
const _syncMoonDirTmp = new THREE.Vector3();

/**
 * Ultra-lightweight 60Hz celestial position updater (zero allocations, ~0.001ms/frame).
 * Keeps the sun & moon discs gliding smoothly across the sky and horizon between full
 * atmosphere/lighting sync ticks so neither body ever steps or stutters.
 */
export function syncSkyCelestialPositions(
  scene: THREE.Scene,
  level: GameLevel,
  liveHour: number
): void {
  const skyDome =
    (scene.userData.__makerSkyDome as THREE.Mesh | undefined) ??
    (scene.getObjectByName('maker-skydome') as THREE.Mesh | undefined);
  if (!skyDome || !skyDome.visible) return;
  const skyU = skyDome.userData?.skyUniforms as
    | {
        uSunDir?: { value: THREE.Vector3 };
        uMoonDir?: { value: THREE.Vector3 };
        uSunVisible?: { value: number };
        uMoonVis?: { value: number };
      }
    | undefined;
  if (!skyU) return;

  const dynHour = ((liveHour % 24) + 24) % 24;
  const sunAngleRad = ((dynHour - 6) / 24) * Math.PI * 2;
  const sunElev = Math.sin(sunAngleRad);
  const sunHoriz = Math.cos(sunAngleRad);
  const azOffsetRad = (((level.sunAngle ?? 38) - 38) * Math.PI) / 180;
  const cosA = Math.cos(azOffsetRad);
  const sinA = Math.sin(azOffsetRad);

  const rawSunX = sunHoriz * 64;
  const rawSunZ = 32;
  _syncSunDirTmp.set(
    rawSunX * cosA - rawSunZ * sinA,
    Math.max(-24, sunElev * 56) + 12,
    rawSunX * sinA + rawSunZ * cosA
  );

  // Opposite-orbit 24h Moon trajectory matching applyAtmosphere()
  const moonOrbitRad = sunAngleRad + Math.PI;
  const moonElevSin = Math.sin(moonOrbitRad);
  const moonHorizCos = Math.cos(moonOrbitRad);
  const moonAzBias = (((level.moonAngle ?? 215) - 215) * Math.PI) / 180;
  const mCos = Math.cos(azOffsetRad + moonAzBias * 0.45);
  const mSin = Math.sin(azOffsetRad + moonAzBias * 0.45);
  const rawMoonX = moonHorizCos * 64;
  const rawMoonZ = -26;

  if (level.moonElevation === undefined) {
    _syncMoonDirTmp
      .set(
        rawMoonX * mCos - rawMoonZ * mSin,
        Math.max(-8, moonElevSin * 56 + 16),
        rawMoonX * mSin + rawMoonZ * mCos
      )
      .normalize();
  } else {
    const moonAzRad = ((level.moonAngle ?? 215) * Math.PI) / 180;
    const moonElRad = (THREE.MathUtils.clamp(level.moonElevation, 5, 82) * Math.PI) / 180;
    _syncMoonDirTmp
      .set(
        Math.cos(moonAzRad) * Math.cos(moonElRad),
        Math.sin(moonElRad),
        Math.sin(moonAzRad) * Math.cos(moonElRad)
      )
      .normalize();
  }

  const nightFactor = THREE.MathUtils.clamp(1 - (sunElev + 0.12) / 0.45, 0, 1);
  if (level.sunElevation !== undefined) {
    const elRad = (THREE.MathUtils.clamp(level.sunElevation, 2, 85) * Math.PI) / 180;
    const hLen = Math.hypot(_syncSunDirTmp.x, _syncSunDirTmp.z) || 1;
    const targetH = Math.cos(elRad);
    _syncSunDirTmp.set(
      (_syncSunDirTmp.x / hLen) * targetH,
      Math.sin(elRad),
      (_syncSunDirTmp.z / hLen) * targetH
    );
  } else {
    const moonLightBlend = THREE.MathUtils.smoothstep(nightFactor, 0.2, 0.85);
    const lunarY = Math.max(10, moonElevSin * 56 + 18);
    _syncSunDirTmp.set(
      THREE.MathUtils.lerp(_syncSunDirTmp.x, rawMoonX * mCos - rawMoonZ * mSin, moonLightBlend),
      THREE.MathUtils.lerp(_syncSunDirTmp.y, lunarY, moonLightBlend),
      THREE.MathUtils.lerp(_syncSunDirTmp.z, rawMoonX * mSin + rawMoonZ * mCos, moonLightBlend)
    );
  }
  _syncSunDirTmp.normalize();

  if (skyU.uSunDir) {
    skyU.uSunDir.value.copy(_syncSunDirTmp);
  }
  if (skyU.uMoonDir) {
    skyU.uMoonDir.value.copy(_syncMoonDirTmp);
  }
  if (skyU.uSunVisible) {
    const isStorm =
      level.stormClouds !== undefined
        ? level.stormClouds
        : level.weather === 'storm' || level.sky === 'storm';
    const stormFac = isStorm ? THREE.MathUtils.clamp(level.stormIntensity ?? 0.85, 0, 1) : 0;
    const sunVisBase = level.sunVisible === false ? 0 : 1 - THREE.MathUtils.clamp(nightFactor * 1.15, 0, 1);
    skyU.uSunVisible.value = sunVisBase * (1 - stormFac * 0.85);
  }
  if (skyU.uMoonVis) {
    const moonMode = level.moonMode ?? 'auto';
    skyU.uMoonVis.value =
      moonMode === 'off'
        ? 0
        : moonMode === 'always'
        ? 1
        : THREE.MathUtils.clamp((nightFactor - 0.08) * 1.55, 0, 1);
  }
}

export function syncSkyDomeToCamera(scene: THREE.Scene, cameraPos: THREE.Vector3) {
  let skyDome = scene.userData.__makerSkyDome as THREE.Mesh | undefined;
  if (!skyDome) {
    skyDome = scene.getObjectByName('maker-skydome') as THREE.Mesh | undefined;
    if (skyDome) scene.userData.__makerSkyDome = skyDome;
  }
  if (skyDome) {
    skyDome.position.set(cameraPos.x, 0, cameraPos.z);
  }
  let stars = scene.userData.__makerStars as THREE.Points | undefined;
  if (!stars) {
    stars = scene.getObjectByName('maker-stars') as THREE.Points | undefined;
    if (stars) scene.userData.__makerStars = stars;
  }
  if (stars) {
    stars.position.set(cameraPos.x, 0, cameraPos.z);
  }
}

const skyHash21Tsl = Fn(([pIn]: [any]) => {
  const p = vec2(fract(vec2(pIn).mul(vec2(123.34, 456.21)))).toVar();
  p.addAssign(dot(p, p.add(45.32)));
  return fract(p.x.mul(p.y));
});

const skyValueNoiseTsl = Fn(([p]: [any]) => {
  const pv = vec2(p);
  const i = floor(pv);
  const fRaw = fract(pv);
  // Fast cubic Hermite smoothstep for smooth sky cloud gradients
  const f = fRaw.mul(fRaw).mul(vec2(3.0, 3.0).sub(fRaw.mul(2.0)));
  const a = skyHash21Tsl(i);
  const b = skyHash21Tsl(i.add(vec2(1.0, 0.0)));
  const c = skyHash21Tsl(i.add(vec2(0.0, 1.0)));
  const d = skyHash21Tsl(i.add(vec2(1.0, 1.0)));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
});

const skyFbmCloudTsl = Fn(([pIn]: [any]) => {
  const v = float(0.0).toVar();
  const amp = float(0.54).toVar();
  const p = vec2(pIn).toVar();
  Loop(3, () => {
    v.addAssign(amp.mul(skyValueNoiseTsl(p)));
    const nextP = vec2(p.x.mul(0.8).sub(p.y.mul(0.6)), p.x.mul(0.6).add(p.y.mul(0.8)))
      .mul(2.04)
      .add(vec2(1.7, 9.2));
    p.assign(nextP);
    amp.mulAssign(0.46);
  });
  return v;
});

export function ensureSkyDome(scene: THREE.Scene, radiusScale = 1.0) {
  const domeR = 2400 * radiusScale;
  if (!scene.userData.__makerSkyDome && !scene.getObjectByName('maker-skydome')) {
    const skyGeo = new THREE.SphereGeometry(domeR, 48, 32);
    const uZenith = uniform(new THREE.Color('#34466E'));
    const uMidSky = uniform(new THREE.Color('#A66E64'));
    const uHorizon = uniform(new THREE.Color('#D88E5A'));
    const uSunDir = uniform(new THREE.Vector3(0.6, 0.28, 0.45).normalize());
    const uSunColor = uniform(new THREE.Color('#FFA95C'));
    const uSunVisible = uniform(1.0);
    const uSunSize = uniform(1.0);
    const uSunGlow = uniform(1.0);
    const uWarmGlow = uniform(0.9);
    const uMoonDir = uniform(new THREE.Vector3(-0.6, 0.45, -0.5).normalize());
    const uMoonVis = uniform(0.0);
    const uMoonPhase = uniform(0.62);
    const uMoonSize = uniform(1.0);
    const uMoonGlow = uniform(0.95);
    const uMoonColor = uniform(new THREE.Color('#DDE8FF'));
    const uAuroraIntensity = uniform(0.0);
    const uAuroraTime = uniform(0.0);
    const uAuroraHeight = uniform(0.34);
    const uAuroraSpread = uniform(0.75);
    const uAuroraColorA = uniform(new THREE.Color('#34D399'));
    const uAuroraColorB = uniform(new THREE.Color('#8B5CF6'));
    const uCloudDensity = uniform(0.58);
    const uCloudOpacity = uniform(0.88);
    const uCloudSoftness = uniform(0.68);
    const uCloudHeightNorm = uniform(0.25);
    const uCloudScale = uniform(1.0);
    const uCloudColor = uniform(new THREE.Color('#F5EDE4'));
    const uStormFactor = uniform(0.0);
    const uLightningFlash = uniform(0.0);
    const uTime = uniform(0);

    const skyMat = new MeshBasicNodeMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      toneMapped: true,
    });

    const sharedAtmoU = getSharedBotwUniforms();

    skyMat.colorNode = Fn(() => {
      const dir = normalize(positionLocal);
      const elev = clamp(dir.y, 0.0, 1.0);
      const lowerT = smoothstep(0.0, 0.34, elev);
      const upperT = smoothstep(0.24, 0.95, elev);
      const col = mix(uHorizon, uMidSky, lowerT).toVar();
      col.assign(mix(col, uZenith, pow(upperT, 0.85)));

      const sunDirN = normalize(uSunDir);
      const sunDot = max(0.0, dot(dir, sunDirN));
      const horizonBand = pow(float(1.0).sub(clamp(elev.mul(2.4), 0.0, 1.0)), 2.4);
      const sunAzimuth = max(
        0.0,
        dot(
          normalize(vec3(dir.x, 0.0, dir.z).add(vec3(0.0001))),
          normalize(vec3(sunDirN.x, 0.0, sunDirN.z).add(vec3(0.0001)))
        )
      );

      // Physical Rayleigh optical depth + Henyey-Greenstein Mie forward scattering
      const cosTheta = dot(dir, sunDirN);
      const opticalAirMass = float(1.0).div(max(0.06, elev.add(0.11)));
      const rayleighHorizonLift = float(1.0)
        .sub(exp(opticalAirMass.mul(-0.22)))
        .mul(float(1.0).sub(elev));
      const rayleighTint = mix(uHorizon, uSunColor, float(0.28).add(uWarmGlow.mul(0.32)));
      col.assign(mix(col, rayleighTint, clamp(rayleighHorizonLift.mul(0.45), 0.0, 0.55)));

      const g = float(0.78);
      const g2 = g.mul(g);
      const hgPhase = float(1.0)
        .sub(g2)
        .div(pow(max(0.04, float(1.0).add(g2).sub(g.mul(2.0).mul(cosTheta))), 1.5))
        .mul(0.0795);
      const mieScatter = clamp(hgPhase, 0.0, 2.8)
        .mul(float(0.12).add(uWarmGlow.mul(0.22)))
        .mul(uSunGlow);

      col.addAssign(
        uSunColor
          .mul(horizonBand)
          .mul(float(0.08).add(pow(sunAzimuth, 2.2).mul(0.22)))
          .mul(uWarmGlow)
      );
      col.addAssign(uSunColor.mul(mieScatter).mul(uSunVisible));

      // Controllable Sun Corona + Clean Luminous Solar Disc (no rim darkening)
      If(uSunVisible.greaterThan(0.01), () => {
        const invSize = float(1.0).div(max(0.35, uSunSize));
        col.addAssign(
          uSunColor
            .mul(pow(sunDot, float(12.0).mul(invSize)))
            .mul(float(0.16).add(uWarmGlow.mul(0.16)))
            .mul(uSunGlow)
            .mul(uSunVisible)
        );
        col.addAssign(
          uSunColor
            .mul(pow(sunDot, float(68.0).mul(invSize)))
            .mul(0.38)
            .mul(uSunGlow)
            .mul(uSunVisible)
        );
        const sunRadiusCos = cos(float(0.028).mul(uSunSize));
        const sunCore = smoothstep(sunRadiusCos.sub(0.0042), sunRadiusCos.add(0.0012), sunDot);
        col.addAssign(uSunColor.mul(sunCore.mul(1.38)).mul(uSunVisible));
      });

      // Analytical 3D Phased Moon + Soft Lunar Halo (no dark drop/rim shadow over sky)
      If(uMoonVis.greaterThan(0.01), () => {
        const mDir = normalize(uMoonDir);
        const mCos = dot(dir, mDir);
        const mInvSize = float(1.0).div(max(0.4, uMoonSize));
        const mHalo = pow(max(0.0, mCos), float(18.0).mul(mInvSize))
          .mul(0.24)
          .add(pow(max(0.0, mCos), float(84.0).mul(mInvSize)).mul(0.38))
          .mul(uMoonGlow)
          .mul(uMoonVis);
        col.addAssign(uMoonColor.mul(mHalo));

        const mRadius = float(0.056).mul(uMoonSize);
        const upRef = select(abs(mDir.y).lessThan(0.95), vec3(0.0, 1.0, 0.0), vec3(1.0, 0.0, 0.0));
        const mRight = normalize(cross(upRef, mDir));
        const mUp = normalize(cross(mDir, mRight));
        const offsetVec = dir.sub(mDir.mul(mCos));
        const mx = dot(offsetVec, mRight).div(mRadius);
        const my = dot(offsetVec, mUp).div(mRadius);
        const r2 = mx.mul(mx).add(my.mul(my));

        If(mCos.greaterThan(0.0).and(r2.lessThan(1.04)), () => {
          const discMask = float(1.0).sub(smoothstep(0.92, 1.01, r2));
          const nz = sqrt(max(0.0, float(1.0).sub(min(r2, 1.0))));
          const sphereN = normalize(vec3(mx, my, nz));
          const pAng = uMoonPhase.mul(6.2831853);
          const phaseLight = normalize(vec3(sin(pAng), float(0.18), cos(pAng).negate()));
          const litPhase = smoothstep(-0.06, 0.24, dot(sphereN, phaseLight));
          const maria = skyFbmCloudTsl(vec2(mx, my).mul(2.3).add(vec2(3.1, 1.7)));
          const surfaceShade = mix(0.82, 1.12, maria);
          // Blend strictly toward brighter lunar radiance so the unlit crescent/edge blends seamlessly into sky (no dark shadow ring)
          const litMoonCol = uMoonColor.mul(surfaceShade).mul(litPhase).mul(1.58);
          const moonBlend = discMask.mul(litPhase).mul(uMoonVis);
          col.assign(mix(col, max(col, litMoonCol), moonBlend));
        });
      });

      // Animated Aurora Borealis Ribbons & Vertical Shimmering Curtains
      If(uAuroraIntensity.greaterThan(0.005).and(dir.y.greaterThan(0.02)), () => {
        const aUv = vec2(dir.x, dir.z).div(dir.y.add(0.36));
        const tA = uAuroraTime;
        const wave1 = sin(aUv.x.mul(1.85).add(tA.mul(0.45)))
          .mul(0.34)
          .add(cos(aUv.x.mul(3.4).sub(tA.mul(0.3))).mul(0.14));
        const wave2 = cos(aUv.x.mul(1.4).sub(tA.mul(0.38)).add(1.7))
          .mul(0.38)
          .add(sin(aUv.x.mul(2.8).add(tA.mul(0.24))).mul(0.15));

        const bandDist1 = abs(aUv.y.sub(wave1).add(0.42));
        const bandDist2 = abs(aUv.y.sub(wave2).sub(0.35));
        const ribbonWidth = float(0.22).add(uAuroraSpread.mul(0.32));
        const rw2 = max(0.05, ribbonWidth.mul(ribbonWidth));
        const ribbon1 = exp(bandDist1.mul(bandDist1).negate().div(rw2));
        const ribbon2 = exp(bandDist2.mul(bandDist2).negate().div(rw2.mul(1.35)));

        const rayNoise1 = skyFbmCloudTsl(
          vec2(aUv.x.mul(4.5).add(tA.mul(0.28)), dir.y.mul(1.25).sub(tA.mul(0.16)))
        );
        const rayNoise2 = skyFbmCloudTsl(
          vec2(aUv.x.mul(7.2).sub(tA.mul(0.36)), dir.y.mul(1.65).sub(tA.mul(0.22)))
        );
        const curtainRays = smoothstep(0.22, 0.84, rayNoise1.mul(0.62).add(rayNoise2.mul(0.38)));

        const botEdge = max(0.04, uAuroraHeight.sub(0.14));
        const topEdge = min(0.98, uAuroraHeight.add(uAuroraSpread.mul(0.48)));
        const vertLower = smoothstep(botEdge, botEdge.add(0.14), dir.y);
        const vertUpper = float(1.0).sub(smoothstep(uAuroraHeight.add(0.04), topEdge, dir.y));
        const vertMask = vertLower.mul(vertUpper);

        const auroraField = clamp(ribbon1.add(ribbon2.mul(0.75)), 0.0, 1.35)
          .mul(float(0.35).add(curtainRays.mul(0.95)))
          .mul(vertMask);

        const colorT = clamp(dir.y.sub(botEdge).div(max(0.12, topEdge.sub(botEdge))), 0.0, 1.0);
        const auroraCol = mix(uAuroraColorA, uAuroraColorB, pow(colorT, 0.85));
        col.addAssign(auroraCol.mul(auroraField).mul(uAuroraIntensity).mul(0.95));
      });

      // High-Res Volumetric Sky Cloud Strata with Softness, Opacity, Height & Storm Thunderheads
      If(
        uCloudDensity.greaterThan(0.01).and(uCloudOpacity.greaterThan(0.01)).and(dir.y.greaterThan(0.008)),
        () => {
          const heightProj = mix(float(0.11), float(0.28), uCloudHeightNorm);
          const uvScale = float(1.42).div(max(0.45, uCloudScale));
          const skyUV = vec2(dir.x, dir.z).div(dir.y.add(heightProj)).mul(uvScale);
          const drift = vec2(uTime.mul(0.024), uTime.mul(0.011));

          // Domain warp for silky, organic cloud edges (single warp + 3-oct FBM + wisp + sun shadow = ~5.5x faster)
          const warpN = skyValueNoiseTsl(skyUV.mul(1.5).add(drift.mul(0.8)));
          const warpedUV = skyUV.add(vec2(warpN.sub(0.5), warpN.mul(0.7).sub(0.35)).mul(mix(0.18, 0.48, uCloudSoftness)));

          const n1 = skyFbmCloudTsl(warpedUV.add(drift));
          const n2 = skyValueNoiseTsl(warpedUV.mul(2.25).sub(drift.mul(1.38)));
          const rawCloud = n1.mul(0.72).add(n2.mul(0.28)).toVar();
          const sunOffset = vec2(sunDirN.x, sunDirN.z).mul(0.16);
          const opticalThickness = float(0.45).toVar();

          If(sharedAtmoU.uCloudDetailLevel.greaterThan(0.55), () => {
            const shadowSample = skyValueNoiseTsl(warpedUV.add(drift).add(sunOffset.mul(0.95)));
            opticalThickness.assign(
              clamp(
                shadowSample.mul(0.92).sub(rawCloud.mul(0.32)),
                0.0,
                1.2
              )
            );
          });

          const threshold = mix(0.82, 0.25, uCloudDensity);
          const featherSpan = mix(0.08, 0.44, uCloudSoftness);
          const cloudMask = smoothstep(threshold, threshold.add(featherSpan), rawCloud);
          const horizonFade = smoothstep(0.008, 0.21, dir.y);
          const alpha = cloudMask
            .mul(horizonFade)
            .mul(float(0.34).add(uCloudDensity.mul(0.58)))
            .mul(uCloudOpacity);

          const beer = exp(opticalThickness.mul(mix(-2.15, -3.45, uStormFactor)));
          const powder = float(1.0).sub(exp(cloudMask.mul(-2.8)));
          const litEnergy = clamp(beer.mul(float(0.45).add(powder.mul(0.75))).add(0.22), 0.12, 1.15);

          const clearShadow = mix(uCloudColor.mul(0.56), uMidSky.mul(0.76), 0.42);
          const stormShadow = vec3(0.11, 0.14, 0.21);
          const shadowCol = mix(clearShadow, stormShadow, uStormFactor.mul(0.85));

          const clearTop = uCloudColor.mul(1.08);
          const stormTop = mix(uCloudColor.mul(0.68), vec3(0.36, 0.42, 0.52), 0.65);
          const topCol = mix(clearTop, stormTop, uStormFactor.mul(0.78));

          const bodyCloud = mix(shadowCol, topCol, clamp(litEnergy, 0.0, 1.0)).toVar();

          // Internal storm sheet-lightning illumination inside thick thunderheads
          If(uLightningFlash.greaterThan(0.01).and(uStormFactor.greaterThan(0.1)), () => {
            const boltPocket = smoothstep(0.52, 0.86, rawCloud)
              .mul(uLightningFlash)
              .mul(uStormFactor);
            bodyCloud.addAssign(vec3(0.76, 0.88, 1.0).mul(boltPocket).mul(1.7));
          });

          const silverRim = clamp(hgPhase.mul(0.42), 0.0, 1.15)
            .mul(float(1.0).sub(cloudMask.mul(0.54)))
            .mul(float(0.32).add(uWarmGlow.mul(0.35)))
            .mul(float(1.0).sub(uStormFactor.mul(0.65)));
          const litCloud = mix(bodyCloud, uSunColor.mul(1.28), clamp(silverRim, 0.0, 0.88));
          const distBlend = mix(litCloud, uHorizon, float(1.0).sub(horizonFade).mul(0.52));
          col.assign(mix(col, distBlend, clamp(alpha, 0.0, 0.94)));

          // Layered moving clouds: Secondary mid-altitude stratocumulus deck drifting at parallax speed & angle
          If(dir.y.greaterThan(0.03).and(uStormFactor.lessThan(0.92)), () => {
            const midDeckUV = vec2(dir.x, dir.z)
              .div(dir.y.add(heightProj.mul(1.42)))
              .mul(uvScale.mul(1.36))
              .add(vec2(drift.x.mul(0.64).add(4.7), drift.y.negate().mul(0.52).add(2.3)));
            const midNoise = skyFbmCloudTsl(midDeckUV);
            const midMask = smoothstep(threshold.add(0.08), threshold.add(featherSpan.mul(0.92)).add(0.08), midNoise);
            const midFade = smoothstep(0.03, 0.26, dir.y).mul(float(1.0).sub(cloudMask.mul(0.75)));
            const midDeckCol = mix(
              mix(uCloudColor.mul(0.76), uMidSky.mul(0.88), 0.38),
              mix(uCloudColor.mul(1.04), uSunColor, 0.18),
              smoothstep(0.32, 0.78, midNoise)
            );
            col.assign(mix(col, midDeckCol, clamp(midMask.mul(midFade).mul(uCloudOpacity).mul(0.54), 0.0, 0.78)));
          });

          // High-altitude feathery cirrus wisps above cumulus & stratocumulus layers
          If(dir.y.greaterThan(0.08).and(uStormFactor.lessThan(0.75)), () => {
            const cirrusUV = vec2(dir.x, dir.z).div(dir.y.add(0.45)).mul(2.15).add(vec2(drift.x.mul(0.48), drift.y.mul(0.28)));
            const shearUV = vec2(cirrusUV.x.mul(0.52).add(cirrusUV.y.mul(0.85)), cirrusUV.y.mul(2.85).sub(cirrusUV.x.mul(1.15)));
            const cNoise = skyValueNoiseTsl(shearUV);
            const cStreak = smoothstep(0.52, 0.86, cNoise);
            const cFade = smoothstep(0.08, 0.34, dir.y).mul(float(1.0).sub(uStormFactor));
            const cirrusCol = mix(uCloudColor, uSunColor, 0.25);
            col.assign(mix(col, cirrusCol, cStreak.mul(cFade).mul(uCloudOpacity).mul(0.34)));
          });
        }
      );

      // Subtle anti-banding dither across smooth horizon gradients
      const dither = skyHash21Tsl(dir.xz.mul(1600.0)).sub(0.5).mul(0.0035);
      col.addAssign(dither);

      return vec4(col, 1.0);
    })();

    const dome = new THREE.Mesh(skyGeo, skyMat);
    dome.name = 'maker-skydome';
    dome.frustumCulled = false;
    dome.userData.skyUniforms = {
      uZenith,
      uMidSky,
      uHorizon,
      uSunDir,
      uSunColor,
      uSunVisible,
      uSunSize,
      uSunGlow,
      uWarmGlow,
      uMoonDir,
      uMoonVis,
      uMoonPhase,
      uMoonSize,
      uMoonGlow,
      uMoonColor,
      uAuroraIntensity,
      uAuroraTime,
      uAuroraHeight,
      uAuroraSpread,
      uAuroraColorA,
      uAuroraColorB,
      uCloudDensity,
      uCloudOpacity,
      uCloudSoftness,
      uCloudHeightNorm,
      uCloudScale,
      uCloudColor,
      uStormFactor,
      uLightningFlash,
      uTime,
    };
    scene.userData.__makerSkyDome = dome;
    scene.add(dome);
  } else if (!scene.userData.__makerSkyDome) {
    scene.userData.__makerSkyDome = scene.getObjectByName('maker-skydome');
  }

  if (!scene.userData.__makerStars && !scene.getObjectByName('maker-stars')) {
    const count = 1100;
    const pos = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const baseColors = new Float32Array(count * 3);
    const twinkleNextAt = new Float32Array(count);
    const twinkleDur = new Float32Array(count);
    const twinkleSpeed = new Float32Array(count);
    const twinkleMask = new Uint8Array(count);
    const starPalette = [
      new THREE.Color('#FFFFFF'),
      new THREE.Color('#D6E8FF'),
      new THREE.Color('#FFF2D6'),
      new THREE.Color('#BFD9FF'),
      new THREE.Color('#FFE0B8'),
    ];
    const starR = 2200 * radiusScale;
    for (let i = 0; i < count; i++) {
      // Deterministic golden-angle + seeded height so stars spread evenly at any density drawRange
      const seed = (i * 0.61803398875) % 1;
      const seed2 = ((i * 0.75487766624 + 0.17) % 1);
      const seed3 = ((i * 0.437585453 + 0.31) % 1);
      const theta = seed * Math.PI * 2;
      const phi = Math.acos(1 - seed2 * 0.92) * 0.52;
      pos[i * 3] = starR * Math.sin(phi) * Math.cos(theta);
      pos[i * 3 + 1] = starR * Math.cos(phi) + 8 * radiusScale;
      pos[i * 3 + 2] = starR * Math.sin(phi) * Math.sin(theta);

      const c = starPalette[i % starPalette.length];
      const bright = 0.66 + ((i * 0.381966) % 1) * 0.34;
      colors[i * 3] = c.r * bright;
      colors[i * 3 + 1] = c.g * bright;
      colors[i * 3 + 2] = c.b * bright;
      baseColors[i * 3] = colors[i * 3];
      baseColors[i * 3 + 1] = colors[i * 3 + 1];
      baseColors[i * 3 + 2] = colors[i * 3 + 2];

      // Only ~34% of stars ever enter twinkle schedule, each with wide staggered rest intervals
      twinkleMask[i] = seed3 < 0.34 ? 1 : 0;
      twinkleNextAt[i] = 0.4 + seed2 * 14.0;
      twinkleDur[i] = 0.95 + seed * 0.95;
      twinkleSpeed[i] = 7.5 + seed3 * 8.0;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const starTex = getSharedStarSpriteTexture();
    const baseSize = 11.5 * radiusScale;
    const mat = new THREE.PointsMaterial({
      color: '#FFFFFF',
      map: starTex ?? undefined,
      vertexColors: true,
      size: baseSize,
      transparent: true,
      opacity: 0,
      fog: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const stars = new THREE.Points(geo, mat);
    stars.name = 'maker-stars';
    stars.frustumCulled = false;
    stars.visible = false;
    stars.userData.maxCount = count;
    stars.userData.baseSize = baseSize;
    stars.userData.baseOpacity = 0;
    stars.userData.baseColors = baseColors;
    stars.userData.twinkleNextAt = twinkleNextAt;
    stars.userData.twinkleDur = twinkleDur;
    stars.userData.twinkleSpeed = twinkleSpeed;
    stars.userData.twinkleMask = twinkleMask;
    stars.userData.lastStarTwinkleTick = -1;
    scene.userData.__makerStars = stars;
    scene.add(stars);
  } else if (!scene.userData.__makerStars) {
    scene.userData.__makerStars = scene.getObjectByName('maker-stars');
  }

  if (!scene.userData.__makerClouds && !scene.getObjectByName('maker-clouds')) {
    const cloudsGroup = new THREE.Group();
    cloudsGroup.name = 'maker-clouds';
    const uCloudColor = uniform(new THREE.Color('#FFFFFF'));
    const uEmissiveColor = uniform(new THREE.Color('#000000'));
    const uEmissiveIntensity = uniform(0.14);
    const uSoftness = uniform(0.68);
    const uOpacity = uniform(0.88);
    const uStorm = uniform(0.0);
    const uCloudTime = uniform(0.0);
    const botwU = getSharedBotwUniforms();

    // Lightweight analytically sun-lit MeshBasicNodeMaterial (skips PBR shadow-map sampling & CSM overhead on 3D sky clouds)
    const cloudMat = new MeshBasicNodeMaterial({
      color: '#FFFFFF',
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
      toneMapped: true,
      fog: true,
    });
    cloudMat.userData.botwPatched = true;

    cloudMat.colorNode = Fn(() => {
      const nW = normalize(normalWorld);
      const sunN = normalize(botwU.uSunDir);
      const sunWrap = clamp(dot(nW, sunN).mul(0.55).add(0.58), 0.18, 1.08);
      const topLift = smoothstep(-0.35, 0.75, nW.y);
      const cloudCol = uCloudColor.rgb;
      const shadowTint = mix(botwU.uShadowCoolColor.rgb, vec3(0.76, 0.84, 0.94), 0.55);
      const litBase = mix(
        cloudCol.mul(shadowTint).mul(0.88),
        cloudCol.mul(1.06),
        sunWrap.mul(0.72).add(topLift.mul(0.28))
      );
      const viewDir = normalize(cameraPosition.sub(positionWorld).add(vec3(0.0001)));
      const rim = pow(float(1.0).sub(clamp(abs(dot(nW, viewDir)), 0.0, 1.0)), 2.6)
        .mul(topLift)
        .mul(botwU.uSunColor.rgb)
        .mul(0.22);
      const stormUnder = mix(vec3(1.0), vec3(0.68, 0.72, 0.82), uStorm.mul(float(1.0).sub(topLift)).mul(0.65));
      return litBase.mul(stormUnder).add(rim).add(uEmissiveColor.rgb.mul(uEmissiveIntensity));
    })();

    // Soft Fresnel + fast analytic wispy edge feathering for fluffy/storm clouds
    cloudMat.opacityNode = Fn(() => {
      const viewDir = normalize(cameraPosition.sub(positionWorld).add(vec3(0.0001)));
      const ndv = clamp(abs(dot(normalize(normalWorld), viewDir)), 0.0, 1.0);
      const softPow = mix(float(0.18), float(2.35), uSoftness);
      const edgeFeather = pow(ndv, softPow);
      const wP = positionWorld.xz.mul(0.22).add(vec2(uCloudTime.mul(0.15), positionWorld.y.mul(0.18)));
      const wispWave = sin(wP.x.add(cos(wP.y.mul(1.3)).mul(0.9))).mul(cos(wP.y.sub(wP.x.mul(0.6)))).mul(0.5).add(0.5);
      const wispyMask = mix(
        float(1.0),
        smoothstep(0.12, 0.84, wispWave.mul(0.55).add(ndv.mul(0.68))),
        uSoftness.mul(0.85)
      );
      const stormThickness = mix(float(1.0), float(1.18), uStorm);
      return clamp(edgeFeather.mul(wispyMask).mul(uOpacity).mul(stormThickness), 0.0, 0.98);
    })();

    cloudsGroup.userData.material = cloudMat;
    cloudsGroup.userData.radiusScale = radiusScale;
    cloudsGroup.userData.cloudUniforms = {
      uCloudColor,
      uEmissiveColor,
      uEmissiveIntensity,
      uSoftness,
      uOpacity,
      uStorm,
      uTime: uCloudTime,
    };

    const totalClouds = 42;
    for (let i = 0; i < totalClouds; i++) {
      const baseAngle = (i / totalClouds) * Math.PI * 2 + (i % 3) * 0.14;
      const band = i % 3;
      const radius =
        (band === 0 ? 124 + (i % 5) * 18 : band === 1 ? 224 + (i % 7) * 18 : 335 + (i % 5) * 20) *
        radiusScale;
      const baseY =
        (band === 0 ? 44 + (i % 4) * 6 : band === 1 ? 66 + (i % 5) * 7 : 86 + (i % 4) * 9) *
        radiusScale;
      const baseScale =
        (band === 0 ? 2.5 + (i % 3) * 0.65 : band === 1 ? 3.5 + (i % 3) * 0.85 : 4.5 + (i % 4) * 0.8) *
        radiusScale;
      const priority = (i * 0.61803398875) % 1;
      // Layered moving clouds: distinct parallax drift speed per altitude deck (low deck faster, high deck stately)
      const deckDriftSpeed =
        band === 0
          ? 0.0074 + (i % 4) * 0.0019
          : band === 1
          ? 0.0052 + (i % 4) * 0.0014
          : 0.0036 + (i % 4) * 0.0011;

      const cloud = createFacetedCloudMesh(cloudMat, i);
      cloud.scale.set(baseScale * 1.12, baseScale * (band === 2 ? 0.78 : 0.92), baseScale);
      cloud.position.set(Math.cos(baseAngle) * radius, baseY, Math.sin(baseAngle) * radius);
      cloud.rotation.y = -baseAngle + Math.PI * 0.5;
      cloud.userData = {
        baseAngle,
        radius,
        baseY,
        baseScale,
        band,
        priority,
        driftSpeed: deckDriftSpeed,
        bobPhase: i * 0.9,
      };
      cloudsGroup.add(cloud);
    }
    scene.userData.__makerClouds = cloudsGroup;
    scene.add(cloudsGroup);
  } else if (!scene.userData.__makerClouds) {
    scene.userData.__makerClouds = scene.getObjectByName('maker-clouds');
  }
}

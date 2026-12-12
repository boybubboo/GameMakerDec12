import type { WorldMapRenderContext } from './types';
import * as THREE from 'three';
import {
  MeshStandardNodeMaterial,
} from 'three/webgpu';
import {
  Fn,
  If,
  Loop,
  abs,
  attribute,
  cameraPosition,
  clamp,
  cos,
  dFdx,
  dFdy,
  dot,
  exp,
  float,
  floor,
  fract,
  length,
  materialRoughness,
  max,
  min,
  mix,
  normalWorld,
  normalize,
  positionLocal,
  positionWorld,
  pow,
  reflect,
  screenUV,
  select,
  sin,
  smoothstep,
  sqrt,
  step,
  texture,
  transformNormalToView,
  uniform,
  vec2,
  vec3,
  vec4,
  viewportSharedTexture,
} from 'three/tsl';
import {
  applyDegradeLayersTsl,
  applyDegradeRoughnessTsl,
} from '../rendering/nodeMaterialUtils';
import {
  attachBotwPainterlyShader,
  createDriftingCloudShadowNode,
  getSharedBotwUniforms,
} from '../rendering/botwStyleUtils';
import { getSharedSnowUniforms } from '../world/snowWeatherSystem';
import { getSharedWaterRippleNodes } from '../rendering/webgpuComputeSystems';
import type {
  DirtAndRoadConfig,
  MountainProfileConfig,
  ProceduralTerrainConfig,
  SceneryTextureSlot,
  SurfaceTextureSettings,
  TerrainData,
  TerrainQualityTier,
  TerrainTexturePaletteSettings,
  VisualStyleId,
} from '../../types/maker';
import {
  resolveTerrainQualityThresholds,
  type TerrainBrushArea,
} from '../world/chunkedTerrainSystem';
import {
  createDefaultProceduralConfig,
} from '../../utils/world/proceduralTerrain';
import {
  getProcessedSurfaceTextures,
} from '../rendering/customTextureManager';
import {
  createDefaultDirtAndRoadConfig,
  createDefaultMountainConfig,
  getTerrainRadius,
  resolveTexturePaletteSettings,
  sampleTerrainHeight,
} from '../../utils/terrain';
import {
  getTerrainTextureAtlas,
} from '../rendering/proceduralTextures';
import {
  CLIMATE_TEX_SIZE,
} from '../world/regionalClimateMap';

export const tHash21Tsl = Fn(([pIn]: [any]) => {
  const pv = vec2(pIn).add(vec2(19.371, 47.619));
  const p3 = vec3(fract(vec3(pv.x, pv.y, pv.x).mul(vec3(0.10313, 0.10307, 0.09731)))).toVar();
  p3.addAssign(dot(p3, vec3(p3.y, p3.z, p3.x).add(33.337)));
  return fract(p3.x.add(p3.y).mul(p3.z));
});

export const tNoise2DTsl = Fn(([p]: [any]) => {
  const i = floor(p);
  const fRaw = fract(p);
  const f = fRaw.mul(fRaw).mul(vec2(3.0).sub(fRaw.mul(2.0)));
  const a = tHash21Tsl(i);
  const b = tHash21Tsl(i.add(vec2(1.0, 0.0)));
  const c = tHash21Tsl(i.add(vec2(0.0, 1.0)));
  const d = tHash21Tsl(i.add(vec2(1.0, 1.0)));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
});

export const tFbm2DTsl = Fn(([pIn]: [any]) => {
  const v = float(0.0).toVar();
  const a = float(0.5).toVar();
  const p = vec2(pIn).toVar();
  Loop(3, () => {
    v.addAssign(a.mul(tNoise2DTsl(p)));
    const nextP = vec2(p.x.mul(0.8).sub(p.y.mul(0.6)), p.x.mul(0.6).add(p.y.mul(0.8)))
      .mul(2.08)
      .add(vec2(3.1, 7.4));
    p.assign(nextP);
    a.mulAssign(0.48);
  });
  return v;
});

export interface WaterSurfaceNodesParams {
  waterDepthTex: THREE.DataTexture;
  waterDepthTexSize: number;
  terrainWorldRadius: number;
  surfaceYNode: any;
  timeNode: any;
  baseColorNode: any;
  deepColorNode: any;
  maxDepthNode: any;
  opacityNode: any;
  clarityNode?: any;
  murkinessNode?: any;
  foamAmountNode: any;
  waveSpeedNode: any;
  windRippleNode: any;
  flowVecNode: any;
  selectedGlowNode?: any;
  boundsFade?: boolean;
}

const GERSTNER_COMPONENTS = [
  { dx: 0.86, dz: 0.51, freq: 0.34, speed: 1.45, amp: 0.022, steep: 0.38 },
  { dx: -0.62, dz: 0.78, freq: 0.48, speed: 1.18, amp: 0.017, steep: 0.34 },
  { dx: 0.41, dz: -0.91, freq: 0.72, speed: 1.78, amp: 0.012, steep: 0.28 },
  { dx: -0.94, dz: -0.34, freq: 1.05, speed: 2.15, amp: 0.008, steep: 0.22 },
  { dx: 0.19, dz: 0.98, freq: 1.48, speed: 2.65, amp: 0.005, steep: 0.16 },
  { dx: -0.52, dz: -0.85, freq: 2.02, speed: 3.12, amp: 0.0035, steep: 0.12 },
] as const;

/**
 * Analytic CPU wave height sampler matching the 6-component TSL Gerstner spectrum for buoyancy
 * queries (boats, floating props, swimming actors).
 */
export function sampleWaterWaveHeightAt(
  x: number,
  z: number,
  time: number,
  windRipple = 0.5,
  waveSpeed = 0.5
): number {
  const ampScale = (0.35 + Math.max(0, windRipple) * 0.85);
  const speedScale = 0.45 + Math.max(0, waveSpeed) * 1.15;
  let y = 0;
  for (let i = 0; i < GERSTNER_COMPONENTS.length; i++) {
    const c = GERSTNER_COMPONENTS[i];
    const phase = (x * c.dx + z * c.dz) * c.freq + time * c.speed * speedScale;
    y += Math.sin(phase) * c.amp * ampScale;
  }
  return y;
}

/**
 * Unified WebGPU/WebGL2 Water Pro TSL shader shared across ocean/river planes and water bodies:
 * - 6-component directional Gerstner swell + Jacobian crest whitecap folding
 * - Interactive 2D wave-equation ripple height/slope perturbation
 * - Beer-Lambert exponential optical depth absorption + user-tunable Clarity & Murkiness
 * - Counter-scrolling shallow-bed sunlight caustics, backlit turquoise SSS & sky Fresnel glints
 * - Stylized BotW lacy shoreline edge foam, lapping wavelets & crystal shallow riverbed clarity
 */
export function createWaterSurfaceNodes(params: WaterSurfaceNodesParams) {
  const sharedU = getSharedBotwUniforms();
  const snowU = getSharedSnowUniforms();
  const rippleState = getSharedWaterRippleNodes();
  const {
    waterDepthTex,
    waterDepthTexSize,
    terrainWorldRadius,
    surfaceYNode,
    timeNode,
    baseColorNode,
    deepColorNode,
    maxDepthNode,
    opacityNode,
    clarityNode = float(0.76),
    murkinessNode = float(0.22),
    foamAmountNode,
    waveSpeedNode,
    windRippleNode,
    flowVecNode,
    selectedGlowNode,
    boundsFade = false,
  } = params;

  // Pure helper invoked only inside Fn() blocks so every .toVar()/.addAssign() has a valid TSL stack
  const evalWaveNormalAndJacobian = (wpXZ: any, tVal: any, withCapillary: boolean) => {
    const iceFreeze = smoothstep(0.03, 0.26, snowU.uSnowCoverage);
    const liquidWaveFactor = float(1.0).sub(iceFreeze.mul(0.97));
    const speedScaleV = waveSpeedNode.mul(1.15).add(0.45);
    const flowP = wpXZ.sub(flowVecNode.mul(tVal.mul(0.75)));
    const detailGain = mix(0.55, 1.15, sharedU.uWaterDetailLevel);
    const slopeScale = float(0.45).add(windRippleNode.mul(0.92)).mul(detailGain).mul(liquidWaveFactor);

    const dHx = float(0.0).toVar();
    const dHz = float(0.0).toVar();
    const jacobianCompress = float(0.0).toVar();

    for (let i = 0; i < GERSTNER_COMPONENTS.length; i++) {
      const gc = GERSTNER_COMPONENTS[i];
      const ph = flowP.x
        .mul(gc.dx)
        .add(flowP.y.mul(gc.dz))
        .mul(gc.freq)
        .add(tVal.mul(gc.speed).mul(speedScaleV));
      const slopeBase = gc.amp * gc.freq * 1.45;
      const c = cos(ph);
      const s = sin(ph);
      dHx.addAssign(c.mul(gc.dx * slopeBase));
      dHz.addAssign(c.mul(gc.dz * slopeBase));
      jacobianCompress.addAssign(s.mul(gc.steep).mul(float(0.35).add(windRippleNode.mul(0.65))));
    }

    // Add interactive 2D wave-equation ripple slope normals
    const rippleSampleUv = fract(wpXZ.div(rippleState.uExtent));
    const rippleTexel = rippleState.textureNode.sample(rippleSampleUv);
    const rNx = rippleTexel.g.sub(0.5).mul(0.85).mul(rippleState.uStrength).mul(liquidWaveFactor);
    const rNz = rippleTexel.b.sub(0.5).mul(0.85).mul(rippleState.uStrength).mul(liquidWaveFactor);
    const rHeight = abs(rippleTexel.r.sub(0.5)).mul(2.0).mul(liquidWaveFactor);

    // Subtle static crystalline ice micro-facets when frozen
    const iceFacetX = sin(wpXZ.x.mul(3.4).add(cos(wpXZ.y.mul(2.7)).mul(1.2))).mul(0.014).mul(iceFreeze);
    const iceFacetZ = cos(wpXZ.y.mul(3.1).sub(sin(wpXZ.x.mul(2.9)).mul(1.2))).mul(0.014).mul(iceFreeze);

    const totalDx = dHx.mul(slopeScale).add(rNx).add(iceFacetX).toVar();
    const totalDz = dHz.mul(slopeScale).add(rNz).add(iceFacetZ).toVar();

    if (withCapillary) {
      const camDistXZ = length(vec2(cameraPosition.x, cameraPosition.z).sub(wpXZ));
      const closeCapillaryFade = float(1.0)
        .sub(smoothstep(10.0, 42.0, camDistXZ))
        .mul(smoothstep(0.25, 0.8, sharedU.uWaterDetailLevel))
        .mul(liquidWaveFactor);
      const capUv = wpXZ.mul(2.35).sub(flowVecNode.mul(tVal.mul(1.85)));
      const capX = cos(capUv.x.mul(1.7).add(sin(capUv.y.mul(1.4)).mul(0.8)).add(tVal.mul(2.8)))
        .mul(0.024)
        .mul(closeCapillaryFade);
      const capZ = sin(capUv.y.mul(1.9).sub(cos(capUv.x.mul(1.3)).mul(0.8)).sub(tVal.mul(2.3)))
        .mul(0.024)
        .mul(closeCapillaryFade);
      totalDx.addAssign(capX);
      totalDz.addAssign(capZ);
    }

    const whitecap = smoothstep(0.48, 0.86, jacobianCompress.mul(liquidWaveFactor).add(rHeight.mul(0.45)));
    return {
      normalWorld: normalize(vec3(totalDx.negate(), float(1.0), totalDz.negate())),
      whitecap,
      rippleHeight: rHeight,
    };
  };

  const positionNode = Fn(() => {
    const iceFreeze = smoothstep(0.03, 0.26, snowU.uSnowCoverage);
    const liquidWaveFactor = float(1.0).sub(iceFreeze.mul(0.97));
    const ampScaleV = float(0.35).add(windRippleNode.mul(0.85)).mul(liquidWaveFactor);
    const speedScaleV = waveSpeedNode.mul(1.15).add(0.45);

    const gx = float(0.0).toVar();
    const gy = float(0.0).toVar();
    const gz = float(0.0).toVar();
    for (let i = 0; i < 4; i++) {
      const gc = GERSTNER_COMPONENTS[i];
      const ph = positionLocal.x
        .mul(gc.dx)
        .add(positionLocal.z.mul(gc.dz))
        .mul(gc.freq)
        .add(timeNode.mul(gc.speed).mul(speedScaleV));
      const a = float(gc.amp).mul(ampScaleV);
      const s = float(gc.steep).mul(a);
      gx.addAssign(cos(ph).mul(s.mul(gc.dx)));
      gz.addAssign(cos(ph).mul(s.mul(gc.dz)));
      gy.addAssign(sin(ph).mul(a));
    }

    // Add live splash/rain ripple displacement in toroidal world space
    const rippleVertexUv = fract(vec2(positionWorld.x, positionWorld.z).div(rippleState.uExtent));
    const rippleVertexH = rippleState.textureNode.sample(rippleVertexUv).r.sub(0.5).mul(0.22).mul(liquidWaveFactor);

    return vec3(
      positionLocal.x.add(gx),
      positionLocal.y.add(gy).add(rippleVertexH),
      positionLocal.z.add(gz)
    );
  })();

  const normalNode = Fn(() => {
    const wave = evalWaveNormalAndJacobian(vec2(positionWorld.x, positionWorld.z), timeNode, true);
    return transformNormalToView(wave.normalWorld);
  })();

  const colorNode = Fn(() => {
    const iceFreeze = smoothstep(0.03, 0.26, snowU.uSnowCoverage);
    const liquidWaveFactor = float(1.0).sub(iceFreeze.mul(0.97));

    const wp = positionWorld;
    const wpXZ = vec2(wp.x, wp.z);
    const waveEval = evalWaveNormalAndJacobian(wpXZ, timeNode, true);
    const waveN = waveEval.normalWorld;

    const meshRadiusNode = float(terrainWorldRadius);
    const meshDiameterNode = float(terrainWorldRadius * 2.0);
    const terrainUv = wpXZ.add(meshRadiusNode).div(meshDiameterNode);

    // Single-tap hardware bilinear lookup on HalfFloat waterDepthTex (4x fewer fetches than manual 4-tap)
    const texRes = float(waterDepthTexSize);
    const depthUv = clamp(terrainUv, vec2(0.0), vec2(1.0))
      .mul(texRes.sub(1.0))
      .add(0.5)
      .div(texRes);
    const sampledTerrainY = texture(waterDepthTex, depthUv).r;

    let terrainY = sampledTerrainY;
    if (boundsFade) {
      const inBounds = smoothstep(0.0, 0.015, terrainUv.x)
        .mul(smoothstep(0.0, 0.015, terrainUv.y))
        .mul(float(1.0).sub(smoothstep(0.985, 1.0, terrainUv.x)))
        .mul(float(1.0).sub(smoothstep(0.985, 1.0, terrainUv.y)));
      terrainY = mix(float(-14.0), sampledTerrainY, inBounds);
    }

    const waterDepth = max(0.0, surfaceYNode.sub(terrainY));
    const depthNorm = clamp(waterDepth.div(max(0.35, maxDepthNode)), 0.0, 1.0);

    // 1. Beer-Lambert optical absorption modulated by Clarity & Murkiness (clear crystalline riverbeds & fish in shallows)
    const clarityClamped = clamp(clarityNode, 0.0, 1.0);
    const murkClamped = clamp(murkinessNode, 0.0, 1.0);
    const murkRate = float(0.42).add(murkClamped.mul(1.22)).mul(float(1.18).sub(clarityClamped.mul(0.56)));
    const absorption = exp(waterDepth.negate().mul(vec3(0.30, 0.11, 0.055)).mul(murkRate));
    const shallowCol = mix(baseColorNode, vec3(0.32, 0.90, 0.92), 0.52);
    const beerTint = mix(
      deepColorNode,
      mix(baseColorNode, shallowCol, absorption.g),
      clamp(absorption.r.mul(0.5).add(absorption.b.mul(0.5)), 0.0, 1.0)
    );
    const siltTint = mix(beerTint, deepColorNode, clamp(murkClamped.mul(0.52), 0.0, 0.68));
    const opticalCol = mix(
      shallowCol,
      mix(siltTint, deepColorNode, smoothstep(0.38, 1.0, depthNorm)),
      smoothstep(0.08, 0.56, depthNorm)
    );

    // 2. Flowing current streaks (zero-hash analytic wave) & branch-gated BotW shallow-bed solar caustics
    const flowShift = flowVecNode.mul(timeNode.mul(1.12));
    const rippleUv = wpXZ.mul(0.34).sub(flowShift);
    const flowStrength = length(flowVecNode);
    const flowWave = sin(rippleUv.x.mul(2.1).add(cos(rippleUv.y.mul(1.65)).mul(0.85)))
      .mul(cos(rippleUv.y.mul(1.85).sub(rippleUv.x.mul(0.65))))
      .mul(0.5)
      .add(0.5);
    const flowStreak = smoothstep(0.52, 0.88, flowWave)
      .mul(float(0.08).add(min(float(0.24), flowStrength.mul(0.16))))
      .mul(float(0.55).add(windRippleNode.mul(0.45)))
      .mul(liquidWaveFactor);

    const causticLight = vec3(0.0).toVar();
    If(
      waterDepth
        .lessThan(4.8)
        .and(sharedU.uWaterDetailLevel.greaterThan(0.32))
        .and(iceFreeze.lessThan(0.85)),
      () => {
        const cUv1 = wpXZ.mul(0.66).sub(flowShift.mul(0.95)).add(vec2(timeNode.mul(0.2), timeNode.mul(-0.15)));
        const cUv2 = wpXZ.mul(0.84).sub(flowShift.mul(1.2)).add(vec2(timeNode.mul(-0.17), timeNode.mul(0.22)));
        const ca1 = abs(
          sin(cUv1.x.add(sin(cUv1.y.mul(1.3)).mul(0.65))).mul(
            sin(cUv1.y.add(cos(cUv1.x.mul(1.15)).mul(0.65)))
          )
        );
        const ca2 = abs(
          sin(cUv2.x.mul(1.27).sub(cos(cUv2.y.mul(1.35)).mul(0.55))).mul(
            sin(cUv2.y.mul(1.19).add(sin(cUv2.x.mul(1.22)).mul(0.55)))
          )
        );
        const causticRidge = pow(float(1.0).sub(clamp(min(ca1, ca2), 0.0, 1.0)), 4.2);
        const causticCamDist = length(cameraPosition.sub(wp));
        const causticDistFade = float(1.0).sub(smoothstep(65.0, 165.0, causticCamDist));
        const causticMask = exp(waterDepth.negate().mul(0.38))
          .mul(smoothstep(0.03, 0.22, waterDepth))
          .mul(causticDistFade)
          .mul(float(1.0).sub(sharedU.uNightFactor.mul(0.78)))
          .mul(float(1.0).sub(murkClamped.mul(0.62)))
          .mul(float(0.55).add(clarityClamped.mul(0.65)))
          .mul(smoothstep(0.32, 0.78, sharedU.uWaterDetailLevel))
          .mul(liquidWaveFactor);
        causticLight.assign(sharedU.uSunColor.mul(causticRidge).mul(causticMask).mul(0.46));
      }
    );

    // 3. Planar atmospheric sky reflection, backlit turquoise SSS & diamond solar sparkle
    const viewDir = normalize(cameraPosition.sub(wp));
    const reflDir = normalize(reflect(viewDir.negate(), waveN));
    const reflElev = clamp(reflDir.y, 0.0, 1.0);
    const reflMid = mix(sharedU.uSkyHorizon, sharedU.uSkyMid, smoothstep(0.0, 0.36, reflElev));
    const skyReflBase = mix(reflMid, sharedU.uSkyZenith, smoothstep(0.28, 0.92, reflElev));

    const sunDirN = normalize(sharedU.uSunDir);
    const reflSunDot = max(0.0, dot(reflDir, sunDirN));
    const sunGlint = pow(reflSunDot, 96.0).mul(0.78);
    const diamondGlint = pow(reflSunDot, 280.0).mul(1.2);
    const sunSheen = pow(reflSunDot, 16.0).mul(0.18);
    const skyReflCol = skyReflBase.add(sharedU.uSunColor.mul(sunGlint.add(diamondGlint).add(sunSheen)));

    // Physical Schlick Fresnel (IOR 1.333 -> F0 = 0.02) + shallow backlit turquoise subsurface scatter
    const ndv = clamp(dot(waveN, viewDir), 0.0, 1.0);
    const fresnel = float(0.02).add(float(0.98).mul(pow(float(1.0).sub(ndv), 4.6)));
    const backLight = pow(clamp(dot(viewDir.negate(), sunDirN), 0.0, 1.0), 3.0);
    const sssWaveMask = smoothstep(0.05, 0.65, float(1.0).sub(depthNorm))
      .mul(float(0.35).add(backLight.mul(0.65)))
      .mul(float(1.0).sub(sharedU.uNightFactor.mul(0.85)));
    const sssTurquoise = vec3(0.09, 0.46, 0.5).mul(sssWaveMask).mul(0.42);

    // Screen-space Beer-Lambert underwater refraction distorted by live wave normals
    const refractStrength = clamp(waterDepth.mul(0.011), float(0.0018), float(0.024)).mul(liquidWaveFactor);
    const refractUv = clamp(
      screenUV.add(vec2(waveN.x, waveN.z).mul(refractStrength)),
      vec2(0.002),
      vec2(0.998)
    );
    const refractedBg = viewportSharedTexture(refractUv).rgb;
    const beerRefractWeight = clamp(
      absorption.g.mul(float(0.35).add(clarityClamped.mul(0.65))).mul(float(1.0).sub(murkClamped.mul(0.65))).mul(liquidWaveFactor),
      0.0,
      0.86
    );
    const refractedFloor = refractedBg.mul(mix(vec3(0.58, 0.88, 0.94), vec3(1.0), absorption.r));
    const opticalWithRefract = mix(opticalCol, refractedFloor, beerRefractWeight);

    const waterWithCaustics = opticalWithRefract
      .add(causticLight)
      .add(sssTurquoise)
      .add(vec3(0.14, 0.25, 0.32).mul(flowStreak));
    const reflMixAmt = clamp(
      fresnel.mul(mix(0.80, 0.52, clarityClamped.mul(float(1.0).sub(depthNorm)))),
      0.0,
      0.84
    );
    const reflectedWater = mix(waterWithCaustics, skyReflCol, reflMixAmt);

    // 4. Stylized Breath-of-the-Wild lacy shoreline edge foam, lapping wavelets & Jacobian whitecaps
    const shoreFoam = float(0.0).toVar();
    If(waterDepth.lessThan(2.45), () => {
      const n1 = sin(wpXZ.x.mul(1.08).add(wpXZ.y.mul(0.84)).add(timeNode.mul(1.35).mul(liquidWaveFactor))).mul(0.5).add(0.5);
      const n2 = cos(wpXZ.x.mul(1.92).sub(wpXZ.y.mul(1.48)).sub(timeNode.mul(1.1).mul(liquidWaveFactor))).mul(0.5).add(0.5);
      const foamLace = sin(wpXZ.x.mul(3.35).add(cos(wpXZ.y.mul(2.95)).mul(1.35)).sub(timeNode.mul(1.6).mul(liquidWaveFactor))).mul(0.5).add(0.5);
      const organicNoise = mix(n1, n2, 0.5);

      const contactLine = float(1.0)
        .sub(smoothstep(0.015, 0.24, waterDepth))
        .mul(smoothstep(0.0, 0.018, waterDepth));
      const edgeBand = float(1.0)
        .sub(smoothstep(0.02, 0.58, waterDepth))
        .mul(smoothstep(0.0, 0.028, waterDepth));
      const lacyEdge = max(
        contactLine.mul(0.96),
        edgeBand.mul(smoothstep(0.14, 0.54, organicNoise.mul(0.52).add(foamLace.mul(0.48)).add(edgeBand.mul(0.5))))
      );

      const waveBand = smoothstep(0.06, 0.32, waterDepth).mul(
        float(1.0).sub(smoothstep(1.15, 2.35, waterDepth))
      );
      const ripplePhase = sin(waterDepth.mul(8.6).sub(timeNode.mul(2.55).mul(liquidWaveFactor)).add(organicNoise.mul(2.4)))
        .mul(0.5)
        .add(0.5);
      const rippleWave = smoothstep(0.44, 0.76, ripplePhase);
      const secondaryRipple = smoothstep(
        0.58,
        0.86,
        sin(waterDepth.mul(14.2).sub(timeNode.mul(3.4).mul(liquidWaveFactor)).sub(foamLace.mul(2.1)))
          .mul(0.5)
          .add(0.5)
      ).mul(float(1.0).sub(smoothstep(0.45, 1.25, waterDepth)));
      const stylizedWaveFoam = waveBand.mul(max(rippleWave, secondaryRipple.mul(0.75))).mul(float(0.58).add(foamLace.mul(0.42)));

      shoreFoam.assign(
        clamp(
          lacyEdge.mul(1.08).add(stylizedWaveFoam.mul(0.82)).mul(foamAmountNode),
          0.0,
          1.0
        )
      );
    });

    // Combine shoreline foam with Jacobian wave-crest whitecaps + splash ring froth
    const whitecapFoam = clamp(
      waveEval.whitecap.mul(0.72).mul(foamAmountNode).add(waveEval.rippleHeight.mul(0.38)),
      0.0,
      0.85
    );
    const totalFoam = clamp(max(shoreFoam, whitecapFoam), 0.0, 1.0);

    let shadedWater = reflectedWater;
    if (selectedGlowNode) {
      const orangeHighlight = vec3(0.98, 0.42, 0.04);
      shadedWater = mix(shadedWater, orangeHighlight, clamp(selectedGlowNode.mul(0.76), 0.0, 0.85)).add(
        vec3(0.24, 0.08, 0.01).mul(selectedGlowNode)
      );
    }

    const foamTint = mix(vec3(0.95, 0.99, 1.0), sharedU.uSunColor, 0.1);
    const outRgb = min(mix(shadedWater, foamTint, totalFoam.mul(0.86)), vec3(1.55)).toVar();

    // Clarity-driven underwater visibility alpha: crystal riverbed & swimming fish in shallows, rich depth absorption deeper down
    const shoreFeather = smoothstep(0.0, 0.24, waterDepth);
    const deepOpacityCurve = smoothstep(0.22, 3.45, waterDepth.mul(float(0.58).add(murkClamped.mul(1.08))));
    const clearWindowFloor = mix(0.68, 0.18, clarityClamped).add(murkClamped.mul(0.28));
    const depthAlphaMult = mix(clamp(clearWindowFloor, 0.16, 0.92), 1.0, deepOpacityCurve);
    const viewAngleBoost = fresnel.mul(0.32);
    const outAlpha = clamp(
      opacityNode
        .mul(shoreFeather)
        .mul(depthAlphaMult)
        .add(viewAngleBoost.mul(shoreFeather))
        .add(totalFoam.mul(0.44)),
      0.0,
      1.0
    ).toVar();

    // 5. Winter Frozen River & Stream Ice Sheet (glacial translucent ice, crystalline stress fractures & snow drift banks)
    If(iceFreeze.greaterThan(0.002), () => {
      const bankProximity = float(1.0).sub(smoothstep(0.04, 1.95, waterDepth));
      const deepGlacialIce = vec3(0.58, 0.78, 0.91);
      const paleFrostIce = vec3(0.81, 0.91, 0.98);
      const baseIceCol = mix(deepGlacialIce, paleFrostIce, bankProximity.mul(0.75).add(0.18));

      const nIce1 = sin(wpXZ.x.mul(0.42).add(cos(wpXZ.y.mul(0.37)).mul(1.6)))
        .mul(cos(wpXZ.y.mul(0.46).sub(wpXZ.x.mul(0.29))))
        .mul(0.5)
        .add(0.5);
      const nIce2 = sin(wpXZ.x.mul(1.38).sub(wpXZ.y.mul(1.14)).add(nIce1.mul(3.4)))
        .mul(cos(wpXZ.x.mul(0.94).add(wpXZ.y.mul(1.52)).sub(nIce1.mul(2.6))))
        .mul(0.5)
        .add(0.5);
      const crackLine1 = float(1.0).sub(smoothstep(0.0, 0.048, abs(nIce1.sub(0.5))));
      const crackLine2 = float(1.0).sub(smoothstep(0.0, 0.055, abs(nIce2.sub(0.48)))).mul(0.65);
      const frostVeins = clamp(crackLine1.add(crackLine2), 0.0, 1.0);

      const driftField = sin(wpXZ.x.mul(0.17).add(cos(wpXZ.y.mul(0.15)).mul(1.4)))
        .mul(cos(wpXZ.y.mul(0.19).sub(wpXZ.x.mul(0.12))))
        .mul(0.5)
        .add(0.5);
      const snowDriftOnIce = smoothstep(0.54, 0.84, driftField.mul(0.72).add(nIce1.mul(0.28))).mul(
        smoothstep(0.15, 0.72, snowU.uSnowCoverage)
      );
      const bankSnowRim = float(1.0)
        .sub(smoothstep(0.02, 0.68, waterDepth))
        .mul(float(0.68).add(nIce2.mul(0.32)));
      const snowCoatMask = clamp(max(snowDriftOnIce.mul(0.76), bankSnowRim.mul(0.92)), 0.0, 0.94);

      const snowTintRgb = vec3(snowU.uSnowTint.r, snowU.uSnowTint.g, snowU.uSnowTint.b);
      const iceWithVeins = mix(baseIceCol, vec3(0.94, 0.98, 1.0), frostVeins.mul(0.62));
      const glossyIceRefl = mix(
        iceWithVeins,
        skyReflCol,
        clamp(fresnel.mul(0.56).add(0.14), 0.0, 0.72)
      );
      const frozenSurfaceCol = mix(glossyIceRefl, snowTintRgb, snowCoatMask);

      outRgb.assign(mix(outRgb, min(frozenSurfaceCol, vec3(1.45)), iceFreeze));
      const frozenAlpha = clamp(smoothstep(0.0, 0.16, waterDepth).mul(0.96), 0.0, 0.97);
      outAlpha.assign(mix(outAlpha, max(outAlpha, frozenAlpha), iceFreeze));
    });

    return vec4(outRgb as unknown as THREE.Vector3, outAlpha as unknown as number);
  })();

  return { positionNode, normalNode, colorNode };
}

export function xformTerrainUvTsl(uvNode: any, params: THREE.Vector4, rotRad: number) {
  const c = cos(float(rotRad));
  const s = sin(float(rotRad));
  const rx = uvNode.x.mul(c).sub(uvNode.y.mul(s));
  const ry = uvNode.x.mul(s).add(uvNode.y.mul(c));
  return vec2(rx, ry).mul(vec2(params.x, params.y)).add(vec2(params.z, params.w));
}

const _sampleIslandFloatUniform = uniform(0);

export function asIslandFloatUniformNode(
  u?: { value: number },
  fallback = 0
): typeof _sampleIslandFloatUniform {
  if (u && (u as unknown as { isNode?: boolean }).isNode) {
    return u as typeof _sampleIslandFloatUniform;
  }
  return uniform(u?.value ?? fallback);
}

export function resolveMountainNoiseIndex(noiseType?: MountainProfileConfig['noiseType']): number {
  if (noiseType === 'ridged') return 1;
  if (noiseType === 'billow') return 2;
  if (noiseType === 'terraced') return 3;
  return 0;
}

export function resolveDirtNoiseIndex(kind?: DirtAndRoadConfig['noiseKind']): number {
  if (kind === 'crackedEarth') return 1;
  if (kind === 'rockyGritty') return 2;
  if (kind === 'patchy') return 3;
  return 0;
}

function resolveRoadSurfaceStyleIndex(style?: DirtAndRoadConfig['surfaceTextureStyle']): number {
  if (style === 'smooth') return 0;
  if (style === 'grooved') return 1;
  if (style === 'bumpy') return 2;
  if (style === 'puddles') return 3;
  if (style === 'rocky') return 4;
  return 1;
}

export interface TerrainMaterialBundle {
  material: THREE.Material;
  updateMountainUniforms: (cfg?: MountainProfileConfig) => void;
  updateProceduralUniforms: (cfg?: ProceduralTerrainConfig) => void;
  updateTerrainQualityUniforms: (tier: TerrainQualityTier) => void;
  updateDirtUniforms: (cfg?: DirtAndRoadConfig) => void;
  updateTexturePaletteUniforms: (cfg?: TerrainTexturePaletteSettings) => void;
  updateUnderlayerUniforms: (contrast?: number, coverage?: number) => void;
  setCaveXRayMode: (enabled: boolean) => void;
  updateWorldMapUniforms: (ctx?: WorldMapRenderContext) => void;
  updateTallGrassColor: (hex?: string) => void;
}

export function createTerrainMaterial(
  biomeGroundHex: string,
  biomeDetailHex: string,
  style: VisualStyleId,
  sceneryTextures?: Partial<Record<SceneryTextureSlot, SurfaceTextureSettings>>,
  timeUniform?: { value: number },
  windUniform?: { value: number },
  mountainConfig?: MountainProfileConfig,
  dirtConfig?: DirtAndRoadConfig,
  worldMapContext?: WorldMapRenderContext,
  tallGrassPatchHex = '#76BD44',
  proceduralConfig?: ProceduralTerrainConfig,
  terrainQuality: TerrainQualityTier = 'balanced',
  underlayerContrast = 0.92,
  climateTex?: THREE.DataTexture,
  terrainWorldRadius = 156,
  texturePaletteSettings?: TerrainTexturePaletteSettings,
  isFreeformBareEarth = false,
  underlayerCoverage = 1.0
): TerrainMaterialBundle {
  const atlas = getTerrainTextureAtlas();
  const grassTint = new THREE.Color(biomeGroundHex);
  const mossTint = new THREE.Color(biomeDetailHex).lerp(new THREE.Color('#3C8D4B'), 0.45);
  const mtnCfg = mountainConfig ?? createDefaultMountainConfig();
  const procCfg = proceduralConfig ?? createDefaultProceduralConfig();
  const dCfg = dirtConfig ?? createDefaultDirtAndRoadConfig();
  const palCfg = resolveTexturePaletteSettings(texturePaletteSettings);
  const uTallGrassPatchCol = uniform(new THREE.Color(tallGrassPatchHex));

  // Per-texture tactile material & up-close gameplay uniforms
  const uSnowStyle = uniform(new THREE.Vector3(palCfg.snow.finish, palCfg.snow.sparkle, palCfg.snow.relief));
  const uMossStyle = uniform(
    new THREE.Vector4(palCfg.moss.style, palCfg.moss.hueShift, palCfg.moss.clumpSpread, palCfg.moss.fuzziness)
  );
  const uRockStyle = uniform(new THREE.Vector3(palCfg.rocks.style, palCfg.rocks.reflectivity, palCfg.rocks.relief));
  const uCracksStyle = uniform(
    new THREE.Vector3(palCfg.cracks.pattern, palCfg.cracks.depthDarkness, palCfg.cracks.chipWidth)
  );
  const uPebblesStyle = uniform(
    new THREE.Vector4(
      palCfg.pebbles.smoothness,
      palCfg.pebbles.sizeUniformity,
      palCfg.pebbles.density,
      palCfg.pebbles.bump
    )
  );
  const uSandStyle = uniform(new THREE.Vector3(palCfg.sand.warmthHue, palCfg.sand.grainRipple, palCfg.sand.wetSheen));
  const uSoilStyle = uniform(new THREE.Vector3(palCfg.soil.earthTone, palCfg.soil.clumpFurrow, palCfg.soil.gritRelief));
  const uDirtStyle = uniform(new THREE.Vector3(palCfg.dirt.warmthTone, palCfg.dirt.trailGrit, palCfg.dirt.bumpRelief));
  const uGrassStyle = uniform(
    new THREE.Vector3(palCfg.grass.hueVariation, palCfg.grass.bladeDetail, palCfg.grass.patchDapple)
  );
  const uLeavesStyle = uniform(new THREE.Vector3(palCfg.leaves.autumnHueMix, palCfg.leaves.crunchRelief, 0));

  const uMtnRockH = uniform(mtnCfg.rockStartHeight);
  const uMtnSnowH = uniform(mtnCfg.snowStartHeight);
  const uMtnBandSoftness = uniform(Math.max(0.18, mtnCfg.bandTransition * 3.8));
  const uMtnNoiseScale = uniform(mtnCfg.noiseScale);
  const uMtnNoiseMode = uniform(resolveMountainNoiseIndex(mtnCfg.noiseType));
  const uMtnRoughness = uniform(mtnCfg.roughness);
  const uMtnRandomness = uniform(mtnCfg.randomness);

  const uProcCliffThreshold = uniform(procCfg.cliffSlopeThreshold);
  const uProcAutoSlopeBlend = uniform(procCfg.autoSlopeBlend);
  const uProcTriplanarStrength = uniform(procCfg.triplanarStrength);
  const uProcMicroNormal = uniform(procCfg.microNormalStrength);
  const uProcCurvatureMoss = uniform(procCfg.curvatureMoss);
  const uTerrainDetailLevel = uniform(resolveTerrainQualityThresholds(terrainQuality).detailLevel);

  const uDirtHeroCol = uniform(new THREE.Color(dCfg.heroColor));
  const uDirtSecCol = uniform(new THREE.Color(dCfg.secondaryColor));
  const uDirtShoreCol = uniform(new THREE.Color(dCfg.shoreEarthColor ?? '#5C3E2B'));
  const uDirtAltMix = uniform(
    new THREE.Vector3(
      dCfg.heroAltitudeMix ?? 0.55,
      dCfg.secondaryAltitudeMix ?? 0.45,
      dCfg.shoreAltitudeMix ?? 0.35
    )
  );
  const uDirtEdgeRoughness = uniform(dCfg.edgeRoughness ?? 0.62);
  const uDirtSurfaceStyle = uniform(resolveRoadSurfaceStyleIndex(dCfg.surfaceTextureStyle));
  const uDirtRutStrength = uniform(dCfg.roadRutDepth ?? 0.42);
  const uDirtUseCustom = uniform(1);
  const uDirtNoiseKind = uniform(resolveDirtNoiseIndex(dCfg.noiseKind));
  const uDirtNoiseContrast = uniform(dCfg.noiseContrast);
  const uDirtBumpStrength = uniform(dCfg.bumpStrength);
  const uDirtDegrade = uniform(dCfg.degradeAmount);
  const uDirtPuddleDensity = uniform(dCfg.puddleDensity ?? 0.48);
  const uDirtPuddleScale = uniform(Math.max(0.35, dCfg.puddleScale ?? 1.0));
  const uIsFreeformBareEarth = uniform(isFreeformBareEarth ? 1.0 : 0.0);
  const uUnderlayerContrast = uniform(underlayerContrast);
  const uUnderlayerCoverage = uniform(THREE.MathUtils.clamp(underlayerCoverage, 0, 1));
  const uCaveXRayMode = uniform(0);

  const uWorldMapMode = uniform(worldMapContext?.mode === 'worldMap' ? 1 : 0);
  const uGrayOtherLand = uniform(
    worldMapContext?.mode === 'land' &&
      worldMapContext?.worldMap &&
      (worldMapContext.activeRegionCode ?? 0) > 0
      ? 1
      : 0
  );

  const customGrass = getProcessedSurfaceTextures(sceneryTextures?.grass);
  const customPath = getProcessedSurfaceTextures(sceneryTextures?.pathRoad);
  const customRock = getProcessedSurfaceTextures(sceneryTextures?.rocks);

  const grassUv = customGrass
    ? new THREE.Vector4(
        customGrass.settings.repeatX,
        customGrass.settings.repeatY,
        customGrass.settings.offsetX,
        customGrass.settings.offsetY
      )
    : new THREE.Vector4(1.85, 1.85, 0, 0);
  const grassRot = customGrass ? THREE.MathUtils.degToRad(customGrass.settings.rotationDeg ?? 0) : 0;
  const grassTintStrength = customGrass ? THREE.MathUtils.clamp(customGrass.settings.tintStrength ?? 0.22, 0, 1) : 0.44;

  const pathUv = customPath
    ? new THREE.Vector4(
        customPath.settings.repeatX,
        customPath.settings.repeatY,
        customPath.settings.offsetX,
        customPath.settings.offsetY
      )
    : new THREE.Vector4(1.25, 1.25, 0, 0);
  const cobbleUv = customPath ? pathUv.clone() : new THREE.Vector4(1.35, 1.35, 0, 0);
  const pathRot = customPath ? THREE.MathUtils.degToRad(customPath.settings.rotationDeg ?? 0) : 0;

  const rockUv = customRock
    ? new THREE.Vector4(
        customRock.settings.repeatX,
        customRock.settings.repeatY,
        customRock.settings.offsetX,
        customRock.settings.offsetY
      )
    : new THREE.Vector4(1.15, 1.15, 0, 0);
  const rockRot = customRock ? THREE.MathUtils.degToRad(customRock.settings.rotationDeg ?? 0) : 0;

  const uTime = asIslandFloatUniformNode(timeUniform, 0);
  const uWind = asIslandFloatUniformNode(windUniform, 0.45);
  const texGrass = customGrass ? customGrass.map : atlas.grass;
  const texRock = customRock ? customRock.map : atlas.rock;
  const texPath = customPath ? customPath.map : atlas.cobble;
  const texDirt = customPath ? customPath.map : atlas.dirt;
  const isToon = style === 'celToon';

  // Shared bounded rain puddle mask: strictly flat dirt & rock surfaces (zero on grass),
  // discrete organic pools between ~0.75m (half human) and ~1.30m (3/4 human) wide that never merge.
  const evalRainPuddle = (
    wpXZ: any,
    vW0: any,
    vW1: any,
    vW2: any,
    slopeSin: any,
    wpY: any,
    rainStrength: any,
    notSnow: any
  ) => {
    const dirtAndRock = clamp(
      vW1.z.add(vW2.y).add(vW1.y).add(vW0.y.mul(0.85)).add(vW0.z),
      0.0,
      1.0
    );
    const grassAndFoliage = clamp(vW0.x.add(vW1.x).add(vW2.z).add(vW2.x), 0.0, 1.0);
    const surfaceMask = smoothstep(0.45, 0.72, dirtAndRock).mul(
      float(1.0).sub(smoothstep(0.12, 0.36, grassAndFoliage))
    );
    const flatGround = float(1.0).sub(smoothstep(0.04, 0.2, slopeSin));
    const aboveShore = step(-1.42, wpY);
    const eligible = surfaceMask.mul(flatGround).mul(aboveShore).mul(notSnow);

    const pCellSize = float(3.4);
    const pGrid = wpXZ.div(pCellSize);
    const pCellId = vec2(floor(pGrid.x), floor(pGrid.y));
    const pLocal = vec2(
      fract(pGrid.x).sub(0.5).mul(pCellSize),
      fract(pGrid.y).sub(0.5).mul(pCellSize)
    );

    const hSpawn = tHash21Tsl(pCellId.add(vec2(3.1, 7.7)));
    const hOffX = tHash21Tsl(pCellId.add(vec2(19.3, 5.1))).sub(0.5).mul(1.36);
    const hOffZ = tHash21Tsl(pCellId.add(vec2(11.7, 27.9))).sub(0.5).mul(1.36);
    const hSize = tHash21Tsl(pCellId.add(vec2(41.7, 13.5)));
    const hAngle = tHash21Tsl(pCellId.add(vec2(53.1, 29.4))).mul(6.28318);
    const hAspect = tHash21Tsl(pCellId.add(vec2(71.3, 17.9)));

    const rainGrow = smoothstep(0.08, 0.85, rainStrength);
    const spawnMask = step(mix(float(0.82), float(0.36), rainGrow), hSpawn);

    const ca = cos(hAngle);
    const sa = sin(hAngle);
    const dx = pLocal.x.sub(hOffX);
    const dz = pLocal.y.sub(hOffZ);
    const rx = dx.mul(ca).sub(dz.mul(sa));
    const rz = dx.mul(sa).add(dz.mul(ca));
    const aspect = mix(float(0.88), float(1.12), hAspect);
    const ellDist = length(vec2(rx.mul(aspect), rz.div(aspect)));

    const wobble = tNoise2DTsl(wpXZ.mul(1.85).add(vec2(5.2, 11.8)))
      .sub(0.5)
      .mul(0.15)
      .add(tNoise2DTsl(wpXZ.mul(3.9).sub(vec2(9.1, 4.3))).sub(0.5).mul(0.06));
    const distWarped = ellDist.add(wobble);

    // Radius 0.37m..0.58m -> diameter ~0.75m (half human) to ~1.30m (3/4 human), never larger
    const rad = mix(float(0.37), float(0.58), hSize).mul(
      mix(float(0.72), float(1.0), smoothstep(0.06, 0.72, rainStrength))
    );
    const mask = smoothstep(rad.add(0.045), rad.sub(0.03), distWarped).mul(spawnMask).mul(eligible);
    const rim = smoothstep(rad.add(0.13), rad.add(0.01), distWarped)
      .mul(float(1.0).sub(mask))
      .mul(spawnMask)
      .mul(eligible);

    return { eligible, mask, rim };
  };

  const terrainColorNode = Fn(() => {
    const vW0 = attribute('aW0', 'vec4');
    const vW1 = attribute('aW1', 'vec3');
    const vW2 = attribute('aW2', 'vec3');
    const wp = positionWorld;
    const wn = normalize(normalWorld);
    const wpXZ = vec2(wp.x, wp.z);

    // Fast 2-tap shared procedural fields (8 hashes total instead of 16, reused across all layers, banks, mountains & detail)
    const uvW = wpXZ.mul(0.16);
    const orgMacro = tNoise2DTsl(wpXZ.mul(0.22));
    const orgFine = tNoise2DTsl(wpXZ.mul(0.76).add(vec2(11.3, 4.7)));
    const tuftGrain = sin(wp.x.mul(1.9).add(cos(wp.z.mul(1.6)).mul(1.2))).mul(cos(wp.z.mul(1.8).sub(wp.x.mul(0.9)))).mul(0.5).add(0.5);
    const tuftNoise = orgFine.mul(0.65).add(tuftGrain.mul(0.35));
    const edgeJitter = orgMacro.sub(0.5).mul(0.38).add(orgFine.sub(0.5).mul(0.22));

    const dapple1 = sin(wp.x.mul(0.075).add(sin(wp.z.mul(0.055)).mul(1.4))).mul(cos(wp.z.mul(0.068).add(0.6)));
    const dapple2 = sin(wp.x.mul(0.14).sub(wp.z.mul(0.11)).add(1.8)).mul(0.5);
    const meadowVar = float(0.94).add(dapple1.add(dapple2).mul(0.055)).add(orgFine.sub(0.5).mul(0.09));

    const slopeAmt = clamp(float(1.0).sub(abs(wn.y)), 0.0, 1.0);
    // True sine of slope angle (sin(theta) = sqrt(1 - ny^2)): 25 deg = 0.42, 35 deg = 0.57, 45 deg = 0.71
    const slopeSin = sqrt(clamp(float(1.0).sub(wn.y.mul(wn.y)), 0.0, 1.0));

    // Precompute bank, mountain rock, moss crevice, and snow masks so texture fetches are strictly branch-gated
    const waterElev = wp.y.add(1.65);
    const bankMask = float(1.0)
      .sub(
        smoothstep(
          float(0.14).add(edgeJitter.mul(0.4)),
          float(1.22).add(edgeJitter.mul(0.65)),
          waterElev
        )
      )
      .mul(smoothstep(-0.85, -0.05, waterElev));

    const mNoiseBase = orgMacro;
    const mRidged = float(1.0).sub(abs(mNoiseBase.mul(2.0).sub(1.0)));
    const mFineRidged = float(1.0).sub(abs(orgFine.mul(2.0).sub(1.0)));
    const mBillow = abs(mNoiseBase.mul(2.0).sub(1.0));
    const mTerraced = floor(mNoiseBase.mul(5.0)).div(5.0);
    const mNoise = select(
      uMtnNoiseMode.lessThan(0.5),
      mNoiseBase,
      select(
        uMtnNoiseMode.lessThan(1.5),
        mRidged,
        select(uMtnNoiseMode.lessThan(2.5), mBillow, mTerraced)
      )
    );
    const mAlt = wp.y.add(mNoise.sub(0.5).mul(3.6).mul(uMtnRandomness));
    const mRockBand = smoothstep(uMtnRockH.sub(uMtnBandSoftness), uMtnRockH.add(uMtnBandSoftness), mAlt);
    const mSnowBand = smoothstep(uMtnSnowH.sub(uMtnBandSoftness), uMtnSnowH.add(uMtnBandSoftness), mAlt);
    const slopeTrig = clamp(uProcCliffThreshold.add(edgeJitter.mul(0.09)), 0.22, 0.76);

    // Craggy mountain ridge ribs & terrace cliff risers that shed snow and expose chiseled granite
    const terraceStepPhase = fract(wp.y.mul(0.26).add(orgMacro.mul(0.75)).add(sin(wp.x.mul(0.05).sub(wp.z.mul(0.04))).mul(0.35)));
    const terraceRiserMask = smoothstep(0.54, 0.86, terraceStepPhase).mul( float(1.0).sub(smoothstep(0.90, 0.99, terraceStepPhase)) );
    const cragRibMask = smoothstep(0.46, 0.80, mRidged.mul(0.62).add(mFineRidged.mul(0.38)));
    const snowShedMask = clamp(
      smoothstep(0.24, 0.56, slopeSin)
        .mul(0.78)
        .add(cragRibMask.mul(smoothstep(0.14, 0.38, slopeSin)).mul(0.68))
        .add(terraceRiserMask.mul(0.64)),
      0.0,
      0.94
    );

    // Slope-driven switching between Grass (gentle), Scree (mid-slope talus), and Cliff (steep rock wall)
    // IMPORTANT: Preserve hand-painted textures (Grass, Sand, Rocks, Snow, Moss, Pebbles, Dirt, Leaves, Soil) so painted colors pop vividly in 3D!
    const handPaintedNonRockWeight = clamp(
      vW0.x.add(vW0.y).add(vW0.w).add(vW1.x).add(vW1.y).add(vW1.z).add(vW2.x).add(vW2.y).add(vW2.z),
      0.0,
      1.0
    );
    const dirtRoadPreserve = float(1.0)
      .sub(smoothstep(0.12, 0.52, clamp(vW1.z.add(vW2.y.mul(0.92)), 0.0, 1.0)).mul(0.95))
      .mul(float(1.0).sub(handPaintedNonRockWeight.mul(0.84)));
    const screeSlopeBand = smoothstep(slopeTrig.sub(0.16), slopeTrig.sub(0.02), slopeSin)
      .mul(float(1.0).sub(smoothstep(slopeTrig.add(0.06), slopeTrig.add(0.22), slopeSin)))
      .mul(uProcAutoSlopeBlend);
    const highScreeApron = smoothstep(uMtnRockH.sub(uMtnBandSoftness.mul(1.35)), uMtnRockH.add(1.5), mAlt)
      .mul(smoothstep(0.16, 0.34, slopeSin))
      .mul(float(1.0).sub(smoothstep(slopeTrig.add(0.04), slopeTrig.add(0.20), slopeSin)));
    const screeCov = clamp(
      max(screeSlopeBand, highScreeApron.mul(0.78))
        .mul(smoothstep(0.28, 0.62, orgFine.mul(0.6).add(tuftNoise.mul(0.4)).add(0.18)))
        .mul(float(1.0).sub(mSnowBand.mul(float(1.0).sub(snowShedMask)).mul(0.75)))
        .mul(dirtRoadPreserve),
      0.0,
      1.0
    );
    const rockSlope = smoothstep(slopeTrig.sub(0.02), slopeTrig.add(0.18), slopeSin).mul(uProcAutoSlopeBlend);
    const highOutcropRock = mSnowBand.mul(snowShedMask).mul(0.55);
    const rockCov = clamp(
      max(rockSlope, highOutcropRock)
        .mul(float(1.0).sub(mSnowBand.mul(float(1.0).sub(snowShedMask)).mul(0.76)))
        .mul(dirtRoadPreserve),
      0.0,
      1.0
    );
    const snowCov = mSnowBand
      .mul(float(1.0).sub(snowShedMask.mul(0.84)))
      .mul(dirtRoadPreserve)
      .mul(0.25);

    // Dynamic weather snowfall coverage (branch-gated: 0 ALU when uSnowCoverage <= 0.002)
    const uSnow = getSharedSnowUniforms();
    const snowCovWeather = float(0.0).toVar();
    If(uSnow.uSnowCoverage.greaterThan(0.002), () => {
      const snowDriftField = orgMacro.mul(0.66).add(orgFine.mul(0.34));
      const elevFrost = clamp(wp.y.sub(0.8).mul(0.036), -0.05, 0.28);
      const effSnowCov = clamp(uSnow.uSnowCoverage.add(elevFrost.mul(uSnow.uSnowCoverage)), 0.0, 1.0);
      // Steep rocky cliffs shed snow more than gentle slopes/ledges, while roads keep subtle tracks until deeper snow
      const slopeResist = float(1.0).sub(smoothstep(0.32, 0.78, slopeSin).mul(float(0.86).sub(effSnowCov.mul(0.28))));
      const roadPresence = clamp(vW1.y.add(vW1.z.mul(0.75)).add(vW2.y.mul(0.55)), 0.0, 1.0);
      const roadThresholdOffset = roadPresence.mul(0.16).mul(float(1.0).sub(effSnowCov.mul(0.55)));
      const snowThresh = float(1.0).sub(effSnowCov).add(roadThresholdOffset);
      const patch = smoothstep(snowThresh.sub(0.26), snowThresh.add(0.16), snowDriftField.mul(0.68).add(slopeResist.mul(0.46)));
      const aboveWater = smoothstep(-1.42, -0.78, wp.y);
      snowCovWeather.assign(
        clamp(patch.mul(slopeResist).mul(aboveWater).mul(smoothstep(0.0, 0.12, uSnow.uSnowCoverage)), 0.0, 0.95)
      );
    });
    const totalSnowCov = max(snowCov, snowCovWeather);

    const creviceMossMask = smoothstep(0.2, 0.52, slopeSin)
      .mul(float(1.0).sub(smoothstep(0.54, 0.86, slopeSin)))
      .mul(smoothstep(0.46, 0.78, orgMacro))
      .mul(clamp(uProcCurvatureMoss, 0.0, 1.2))
      .mul(float(1.0).sub(mSnowBand))
      .mul(dirtRoadPreserve);

    const grassPresence = clamp(
      vW0.x.add(vW1.x.mul(0.75)).add(vW2.z).sub(bankMask.mul(0.65)),
      0.0,
      1.0
    );
    const dirtOrBankPresence = clamp(
      vW0.y.add(vW1.z).add(vW2.y).add(bankMask.mul(0.95)),
      0.0,
      1.0
    );
    const sodEdgeActive = grassPresence.greaterThan(0.02).and(dirtOrBankPresence.greaterThan(0.02));

    // Precompute UVs and screen-space partial derivatives in uniform control flow
    // so branch-gated texture().grad(dx, dy) calls compile to textureSampleGrad in WGSL (100% legal inside non-uniform If blocks)
    const dUvWX = dFdx(uvW);
    const dUvWY = dFdy(uvW);
    const grassWarp = vec2(orgMacro.sub(0.5), orgFine.sub(0.5)).mul(0.055);
    const uvGrass = xformTerrainUvTsl(uvW.add(grassWarp), grassUv, grassRot);
    const dUvGrassX = dFdx(uvGrass);
    const dUvGrassY = dFdy(uvGrass);
    const uvGrassAlt = xformTerrainUvTsl(uvW.mul(0.63).add(vec2(17.3, 9.1)).sub(grassWarp.mul(0.7)), grassUv, grassRot + 0.73);
    const dUvGrassAltX = dFdx(uvGrassAlt);
    const dUvGrassAltY = dFdy(uvGrassAlt);
    const uvGrassMacro = xformTerrainUvTsl(uvW.mul(0.39).add(vec2(29.7, 43.2)), grassUv, grassRot - 1.14);
    const dUvGrassMacroX = dFdx(uvGrassMacro);
    const dUvGrassMacroY = dFdy(uvGrassMacro);
    const rockWarp = vec2(orgMacro.sub(0.5), orgFine.sub(0.5)).mul(0.045);
    const uvRock = xformTerrainUvTsl(uvW.mul(1.35).add(rockWarp), rockUv, rockRot);
    const dUvRockX = dFdx(uvRock);
    const dUvRockY = dFdy(uvRock);
    const uvRockAlt = xformTerrainUvTsl(uvW.mul(0.62).add(vec2(13.7, 21.4)).sub(rockWarp), rockUv, rockRot + 0.64);
    const dUvRockAltX = dFdx(uvRockAlt);
    const dUvRockAltY = dFdy(uvRockAlt);
    const uvRockTriX = xformTerrainUvTsl(vec2(wp.z, wp.y).mul(0.24), rockUv, rockRot);
    const dUvRockTriXX = dFdx(uvRockTriX);
    const dUvRockTriXY = dFdy(uvRockTriX);
    const uvRockTriZ = xformTerrainUvTsl(vec2(wp.x, wp.y).mul(0.24), rockUv, rockRot);
    const dUvRockTriZX = dFdx(uvRockTriZ);
    const dUvRockTriZY = dFdy(uvRockTriZ);
    const uvSnow = uvW.mul(0.95).add(rockWarp.mul(0.8));
    const dUvSnowX = dFdx(uvSnow);
    const dUvSnowY = dFdy(uvSnow);
    const uvSnowAlt = xformTerrainUvTsl(uvW.mul(0.52).add(vec2(23.1, 14.8)), new THREE.Vector4(1, 1, 0, 0), 0.71);
    const dUvSnowAltX = dFdx(uvSnowAlt);
    const dUvSnowAltY = dFdy(uvSnowAlt);
    const uvCobble = xformTerrainUvTsl(uvW, cobbleUv, pathRot);
    const dUvCobbleX = dFdx(uvCobble);
    const dUvCobbleY = dFdy(uvCobble);
    const uvDirt = xformTerrainUvTsl(uvW, pathUv, pathRot);
    const dUvDirtX = dFdx(uvDirt);
    const dUvDirtY = dFdy(uvDirt);
    const uvDirtAlt = xformTerrainUvTsl(uvW.mul(0.59).add(vec2(7.9, 15.2)), pathUv, pathRot + 0.68);
    const dUvDirtAltX = dFdx(uvDirtAlt);
    const dUvDirtAltY = dFdy(uvDirtAlt);

    const antiTileBlend = smoothstep(0.22, 0.78, orgMacro.mul(0.7).add(orgFine.mul(0.3)));

    // 1-tap hardware bilinear lookup on regional climate ecotone map
    const climRes = float(CLIMATE_TEX_SIZE);
    const climateUvRaw = clamp(
      wpXZ.add(float(terrainWorldRadius)).div(float(terrainWorldRadius * 2.0)),
      vec2(0.0),
      vec2(1.0)
    );
    const climateUv = climateUvRaw.mul(climRes.sub(1.0)).add(0.5).div(climRes);
    const climateSample = climateTex
      ? texture(climateTex, climateUv)
      : vec4(0.75, 0.56, 0.28, 0.18);
    const climLush = climateSample.r;
    const climWarm = climateSample.g;
    const climHumid = climateSample.b;
    const climShade = climateSample.a;

    // Branch-gated splat layer texture samples with custom per-texture material controls
    const cGrass = vec3(0.32, 0.64, 0.25).toVar();
    const cGrassFineVar = vec3(0.32, 0.64, 0.25).toVar();
    const grassNeeded = vW0.x
      .greaterThan(0.002)
      .or(vW1.x.greaterThan(0.002))
      .or(vW2.z.greaterThan(0.002))
      .or(bankMask.greaterThan(0.01))
      .or(creviceMossMask.greaterThan(0.01))
      .or(sodEdgeActive);
    If(grassNeeded, () => {
      const gTint = mix(
        vec3(1.0),
        vec3(grassTint.r, grassTint.g, grassTint.b),
        float(grassTintStrength)
      );
      const cGrassA = texture(texGrass, uvGrass).grad(dUvGrassX, dUvGrassY).rgb;
      const cGrassB = texture(texGrass, uvGrassAlt).grad(dUvGrassAltX, dUvGrassAltY).rgb;
      const cGrassC = texture(texGrass, uvGrassMacro).grad(dUvGrassMacroX, dUvGrassMacroY).rgb;
      const antiTileBlend2 = smoothstep(0.18, 0.82, orgFine.mul(0.62).add(dapple1.mul(0.24).add(0.24)));
      const cGrassNear = mix(cGrassA, cGrassB, antiTileBlend.mul(0.56));
      const cGrassMacro = customGrass
        ? mix(cGrassNear, cGrassC, antiTileBlend2.mul(0.28))
        : mix(cGrassNear, cGrassC, antiTileBlend2.mul(0.38))
            .mul(1.12)
            .add(vec3(0.022, 0.048, 0.010));
      // Up-close non-tiling blade & tuft grain detail (uGrassStyle.y) + sunlit patch dapple (uGrassStyle.z) + hue variation (uGrassStyle.x)
      const bladeMicroStreak = sin(wp.x.mul(7.8).add(cos(wp.z.mul(6.4)).mul(1.9)))
        .mul(cos(wp.z.mul(8.2).sub(wp.x.mul(5.1))))
        .mul(0.5)
        .add(0.5);
      const grassUnderlay = float(0.84)
        .add(tuftNoise.mul(float(0.18).add(uGrassStyle.y.mul(0.28))))
        .add(bladeMicroStreak.sub(0.5).mul(uGrassStyle.y.mul(0.22)))
        .mul(float(0.88).add(orgMacro.mul(float(0.12).add(uGrassStyle.z.mul(0.24)))));
      const userGrassHueTint = mix(
        vec3(0.82, 1.06, 0.86),
        vec3(1.16, 1.08, 0.72),
        clamp(uGrassStyle.x, 0.0, 1.0)
      );
      const warmMeadowShift = mix(
        vec3(1.0),
        vec3(1.12, 1.05, 0.79),
        smoothstep(0.52, 0.88, climWarm).mul(0.45)
      );
      const regionalGrassTint = customGrass
        ? mix(vec3(1.0), warmMeadowShift.mul(userGrassHueTint), float(grassTintStrength))
        : warmMeadowShift.mul(userGrassHueTint);
      const customUnderlay = customGrass
        ? mix(float(1.0), grassUnderlay, float(0.35 + grassTintStrength * 0.45))
        : grassUnderlay;
      cGrassFineVar.assign(cGrassMacro);
      cGrass.assign(cGrassMacro.mul(gTint).mul(regionalGrassTint).mul(meadowVar).mul(customUnderlay));
    });

    // SAND (Layer 1): Vivid shell-white / golden beach / desert ochre sand with wind ripples & sparkle
    const cSand = vec3(0.86, 0.73, 0.51).toVar();
    const sandNeeded = vW0.y.greaterThan(0.002).or(bankMask.greaterThan(0.01));
    If(sandNeeded, () => {
      const cSandMacro = texture(atlas.sand, uvW).grad(dUvWX, dUvWY).rgb;
      const sandTonePalette = mix(
        vec3(0.95, 0.90, 0.78),
        mix(vec3(0.92, 0.77, 0.49), vec3(0.86, 0.57, 0.31), smoothstep(0.5, 1.0, uSandStyle.x)),
        smoothstep(0.0, 0.5, uSandStyle.x)
      );
      const rippleWave = sin(
        wp.x.mul(3.4).add(wp.z.mul(2.1)).add(sin(wp.z.mul(1.2)).mul(1.6)).add(orgFine.mul(2.2))
      )
        .mul(0.5)
        .add(0.5);
      const rippleShade = mix(
        float(1.0),
        float(0.86).add(rippleWave.mul(0.26)),
        clamp(uSandStyle.y, 0.0, 1.0)
      );
      const sandSparkle = smoothstep(0.76, 0.96, tuftNoise).mul(uSandStyle.z.mul(0.24));
      const cSandRaw = mix(cSandMacro, sandTonePalette, 0.68)
        .mul(sandTonePalette.mul(1.18))
        .mul(rippleShade)
        .add(vec3(sandSparkle));
      cSand.assign(cSandRaw);
    });

    // ROCKS (Layer 2): Craggy Alpine (0.0) ↔ Smooth River Stone (0.33) ↔ Stratified Layers (0.67) ↔ Cartoon Pattern (1.0)
    const cRock = vec3(0.52, 0.55, 0.60).toVar();
    const cScree = vec3(0.46, 0.44, 0.41).toVar();
    const rockNeeded = vW0.z
      .greaterThan(0.002)
      .or(vW0.w.greaterThan(0.002))
      .or(rockCov.greaterThan(0.005))
      .or(screeCov.greaterThan(0.005));
    If(rockNeeded, () => {
      const cRockFlatA = texture(texRock, uvRock).grad(dUvRockX, dUvRockY).rgb;
      const cRockFlatB = texture(texRock, uvRockAlt).grad(dUvRockAltX, dUvRockAltY).rgb;
      const cRockFlat = mix(cRockFlatA, cRockFlatB, antiTileBlend.mul(0.54));
      const cRockFinal = cRockFlat.toVar();
      If(slopeSin.greaterThan(0.12), () => {
        const triWeightsRaw = pow(abs(wn).add(vec3(0.05)), vec3(3.4));
        const triWeights = triWeightsRaw.div(
          triWeightsRaw.x.add(triWeightsRaw.y).add(triWeightsRaw.z).add(0.0001)
        );
        const cRockTri = texture(texRock, uvRockTriX)
          .grad(dUvRockTriXX, dUvRockTriXY)
          .rgb.mul(triWeights.x)
          .add(cRockFlat.mul(triWeights.y))
          .add(texture(texRock, uvRockTriZ).grad(dUvRockTriZX, dUvRockTriZY).rgb.mul(triWeights.z));
        const rockWallMix = mix(cRockFlat, cRockTri, clamp(uProcTriplanarStrength, 0.0, 1.0));
        cRockFinal.assign(mix(cRockFlat, rockWallMix, smoothstep(0.12, 0.42, slopeSin)));
      });
      const rockStyleV = clamp(uRockStyle.x, 0.0, 1.0);
      const rockReliefV = clamp(uRockStyle.z, 0.0, 1.0);
      const isSmoothStone = smoothstep(0.12, 0.36, rockStyleV).mul(float(1.0).sub(smoothstep(0.48, 0.68, rockStyleV)));
      const isStratified = smoothstep(0.45, 0.68, rockStyleV).mul(float(1.0).sub(smoothstep(0.78, 0.95, rockStyleV)));
      const isCartoonRock = smoothstep(0.72, 0.96, rockStyleV);

      const bandElev = wp.y.add(orgMacro.sub(0.5).mul(2.8)).add(sin(wp.x.mul(0.045).sub(wp.z.mul(0.038))).mul(1.35));
      const bandPhase = fract(bandElev.mul(mix(float(0.32), float(0.85), isStratified)));
      const lowerGraniteBand = smoothstep(0.0, 0.26, bandPhase).mul(float(1.0).sub(smoothstep(0.30, 0.54, bandPhase)));
      const midQuartzVein = smoothstep(0.44, 0.54, bandPhase).mul(float(1.0).sub(smoothstep(0.56, 0.68, bandPhase)));
      const upperBasaltBand = smoothstep(0.66, 0.86, bandPhase);
      const heightColorBand = mix(
        vec3(0.84, 0.88, 0.94),
        vec3(1.06, 0.98, 0.88),
        lowerGraniteBand.mul(0.78)
      );
      const heightColorBand2 = mix(
        heightColorBand,
        vec3(1.18, 1.16, 1.10),
        midQuartzVein.mul(0.76)
      );
      const heightColorBandFinal = mix(
        heightColorBand2,
        vec3(0.64, 0.72, 0.84),
        upperBasaltBand.mul(0.80)
      );

      const strataWave = sin(wp.y.mul(mix(float(2.35), float(5.2), isStratified)).add(orgMacro.mul(5.2)))
        .mul(mix(float(0.22), float(0.42), isStratified))
        .add(sin(wp.y.mul(5.4).add(orgFine.mul(3.8))).mul(0.11));
      const chiseledFacet = mRidged.mul(0.55).add(mFineRidged.mul(0.45)).sub(0.48).mul(mix(float(0.52), float(0.08), isSmoothStone)).mul(float(0.55).add(rockReliefV.mul(0.75)));
      const cartoonSteps = floor(mRidged.mul(4.0)).div(3.0).sub(0.5).mul(0.45);
      const strata = clamp(
        float(0.96).add(strataWave.mul(float(1.0).sub(isSmoothStone.mul(0.75)))).add(mix(chiseledFacet, cartoonSteps, isCartoonRock)),
        0.52,
        1.42
      );

      const shelfUndercut = smoothstep(0.68, 0.95, fract(bandElev.mul(0.44))).mul(smoothstep(0.22, 0.64, slopeSin));
      const fractureCrevice = float(1.0)
        .sub(smoothstep(0.16, 0.54, mRidged.mul(0.65).add(mFineRidged.mul(0.35))))
        .mul(float(0.68).add(float(1.0).sub(orgFine).mul(0.32)));
      const creviceDarkMask = clamp(
        fractureCrevice
          .mul(0.64)
          .add(shelfUndercut.mul(0.52))
          .mul(float(0.45).add(rockReliefV.mul(0.75)))
          .mul(float(1.0).sub(isSmoothStone.mul(0.65))),
        0.0,
        0.84
      );
      const creviceTint = mix(vec3(1.08, 1.10, 1.14), vec3(0.24, 0.29, 0.38), creviceDarkMask);
      const baseRockShaded = cRockFinal
        .mul(heightColorBandFinal)
        .mul(strata)
        .mul(creviceTint)
        .mul(float(1.0).add(mNoise.sub(0.5).mul(0.38).mul(uMtnRoughness)));
      cRock.assign(baseRockShaded);

      const screePebble = smoothstep(0.34, 0.74, tuftNoise.mul(0.65).add(orgFine.mul(0.35)));
      const screeTalusCol = mix(
        baseRockShaded.mul(vec3(0.78, 0.75, 0.70)),
        baseRockShaded.mul(vec3(1.08, 1.03, 0.95)),
        screePebble
      ).mul(mix(vec3(1.0), vec3(0.46, 0.45, 0.44), float(1.0).sub(screePebble).mul(0.48)));
      cScree.assign(screeTalusCol);
    });

    // SNOW (Layer 3): Soft Flat Powder (0.0) ↔ Melted Specular Slush (0.5) ↔ Sparkling Icy Blue-White Crust (1.0)
    const cSnow = vec3(0.95, 0.98, 1.0).toVar();
    If(vW0.w.greaterThan(0.002).or(totalSnowCov.greaterThan(0.005)), () => {
      const snowA = texture(atlas.snow, uvSnow).grad(dUvSnowX, dUvSnowY).rgb;
      const snowB = texture(atlas.snow, uvSnowAlt).grad(dUvSnowAltX, dUvSnowAltY).rgb;
      const snowBase = mix(snowA, snowB, antiTileBlend.mul(0.52)).mul(float(0.96).add(orgFine.mul(0.09)));
      const sastrugiStreak = sin(
        wp.x.mul(0.28).add(wp.z.mul(0.21)).add(orgMacro.mul(5.2)).add(sin(wp.z.mul(0.09)).mul(1.8))
      )
        .mul(0.5)
        .add(0.5);
      const driftRidge = smoothstep(0.16, 0.84, sastrugiStreak.mul(0.64).add(mFineRidged.mul(0.36)));
      const icyTint = mix(
        vec3(0.84, 0.90, 0.97),
        vec3(0.62, 0.82, 0.99),
        clamp(uSnowStyle.x, 0.0, 1.0)
      );
      const driftedSnow = mix(
        icyTint,
        snowBase.mul(vec3(1.06, 1.08, 1.12)),
        mix(float(0.65), driftRidge, clamp(uSnowStyle.z, 0.0, 1.0))
      );
      const sparkleGrain = sin(wp.x.mul(18.5).add(cos(wp.z.mul(17.2)).mul(4.1)))
        .mul(cos(wp.z.mul(19.4).sub(wp.x.mul(14.7))))
        .mul(0.5)
        .add(0.5);
      const powderSheen = smoothstep(0.68, 0.95, sparkleGrain.mul(0.65).add(tuftNoise.mul(0.35)))
        .mul(float(0.05).add(uSnowStyle.y.mul(0.25)));
      cSnow.assign(driftedSnow.add(vec3(powderSheen)));
    });

    // MOSS (Layer 4 & Weathering Moss): Velvet Clumps (0.0) ↔ Thin Stained Lichen (0.5) ↔ Fuzzy Forest Carpet (1.0)
    const cMoss = vec3(0.22, 0.56, 0.24).toVar();
    const mossNeeded = vW1.x
      .greaterThan(0.002)
      .or(bankMask.greaterThan(0.01))
      .or(creviceMossMask.greaterThan(0.005))
      .or(sodEdgeActive);
    If(mossNeeded, () => {
      const clumpScale = mix(float(2.4), float(0.75), clamp(uMossStyle.z, 0.0, 1.0));
      const clumpField = sin(wp.x.mul(clumpScale).add(cos(wp.z.mul(clumpScale)).mul(1.5)))
        .mul(cos(wp.z.mul(clumpScale.mul(1.1)).sub(wp.x.mul(clumpScale.mul(0.6)))))
        .mul(0.5)
        .add(0.5);
      const deepEmerald = vec3(0.14, 0.48, 0.22);
      const goldenLichen = vec3(0.52, 0.72, 0.18);
      const mossTargetHue = mix(deepEmerald, goldenLichen, clamp(uMossStyle.y.mul(0.8).add(clumpField.mul(0.25)), 0.0, 1.0));
      const cMossRaw = texture(atlas.moss, uvW.mul(1.15)).grad(dUvWX.mul(1.15), dUvWY.mul(1.15)).rgb;
      const clumpCushionShade = mix(
        float(0.78).add(smoothstep(0.25, 0.82, clumpField).mul(0.44)),
        float(0.92).add(tuftNoise.sub(0.5).mul(uMossStyle.w.mul(0.36))),
        clamp(uMossStyle.x, 0.0, 1.0)
      );
      cMoss.assign(mix(cMossRaw, mossTargetHue, 0.66).mul(clumpCushionShade).mul(1.14));
    });

    // PEBBLES (Layer 5): Crushed Gravel ↔ Smooth River Stones, Mixed ↔ Uniform Size, Density & 3D Bump
    const cCobble = vec3(0.58, 0.56, 0.53).toVar();
    If(vW1.y.greaterThan(0.002), () => {
      const cCobbleTex = texture(texPath, uvCobble).grad(dUvCobbleX, dUvCobbleY).rgb;
      const pebScale = mix(float(5.2), float(3.4), clamp(uPebblesStyle.y, 0.0, 1.0));
      const pebGrid = wpXZ.mul(pebScale);
      const pebCell = floor(pebGrid);
      const pebLocal = fract(pebGrid).sub(0.5);
      const pebHash = tHash21Tsl(pebCell);
      const pebJitter = vec2(pebHash.sub(0.5), fract(pebHash.mul(17.3)).sub(0.5)).mul(
        mix(float(0.45), float(0.12), clamp(uPebblesStyle.y, 0.0, 1.0))
      );
      const pebDist = length(pebLocal.sub(pebJitter));
      const pebRad = mix(float(0.24), float(0.44), clamp(uPebblesStyle.z, 0.0, 1.0)).mul(
        mix(float(0.72).add(pebHash.mul(0.5)), float(1.0), clamp(uPebblesStyle.y, 0.0, 1.0))
      );
      const stoneMask = smoothstep(pebRad.add(0.06), pebRad.sub(0.08), pebDist);
      const stoneDome = clamp(float(1.0).sub(pebDist.div(max(0.1, pebRad))), 0.0, 1.0);
      const stoneHue = mix(
        vec3(0.46, 0.44, 0.42),
        mix(vec3(0.68, 0.64, 0.58), vec3(0.52, 0.58, 0.64), fract(pebHash.mul(7.9))),
        pebHash
      );
      const riverSmoothHighlight = pow(stoneDome, mix(float(0.6), float(1.8), uPebblesStyle.x)).mul(0.32);
      const proceduralPebbleCol = mix(
        cCobbleTex.mul(0.62),
        stoneHue.add(vec3(riverSmoothHighlight)),
        stoneMask
      );
      cCobble.assign(mix(cCobbleTex, proceduralPebbleCol, 0.76));
    });

    const vWeather0 = attribute('aWeather0', 'vec4');
    const vWeather1 = attribute('aWeather1', 'vec3');
    const wFrost = vWeather1.x;
    const wSelectMask = vWeather1.y;
    const vGrassUnderlayerCov = clamp(vWeather1.z, 0.0, 1.0);

    // DIRT & ROADS (Layer 6 bare earth / shoulder & Layer 8 road bed):
    // Altitude-mixed Hero / Deep / Shore road colors + 5 unmistakable surface texture modes
    const cDirt = vec3(0.105, 0.055, 0.025).toVar();
    const cRoadSurface = vec3(0.48, 0.33, 0.22).toVar();
    const cBareEarthSoil = vec3(0.098, 0.051, 0.023).toVar();
    const isUnderlayerSparse = vW0.x.greaterThan(0.002).and(vGrassUnderlayerCov.lessThan(0.995));
    const isRoadDirtActive = vW1.z.greaterThan(0.002).or(vW2.y.greaterThan(0.002)).or(isUnderlayerSparse);
    If(isRoadDirtActive, () => {
      const dFbm = orgMacro;
      const dFine = orgFine;
      const dGritHigh = tNoise2DTsl(wpXZ.mul(5.6).add(vec2(13.2, 7.4)));
      const dPebbleGrain = smoothstep(0.56, 0.86, tuftNoise.mul(0.55).add(dGritHigh.mul(0.45)));

      const cDirtA = texture(texDirt, uvDirt).grad(dUvDirtX, dUvDirtY).rgb;
      const cDirtB = texture(texDirt, uvDirtAlt).grad(dUvDirtAltX, dUvDirtAltY).rgb;
      const cDirtBase = mix(cDirtA, cDirtB, antiTileBlend.mul(0.42));
      const dirtTexLum = dot(cDirtBase, vec3(0.35, 0.45, 0.2));

      // Rich dark brown organic soil for unpainted freeform Open World land (Layer 6)
      const cSoilA = texture(atlas.clumpyDirt, uvDirt.mul(1.25))
        .grad(dUvDirtX.mul(1.25), dUvDirtY.mul(1.25))
        .rgb;
      const cSoilB = texture(atlas.clumpyDirt, uvDirtAlt.mul(0.82))
        .grad(dUvDirtAltX.mul(0.82), dUvDirtAltY.mul(0.82))
        .rgb;
      const cSoilTex = mix(cSoilA, cSoilB, antiTileBlend.mul(0.46));
      const soilTexLum = dot(cSoilTex, vec3(0.35, 0.45, 0.2));
      const soilGrainContrast = clamp(float(0.62).add(soilTexLum.mul(7.6)), 0.64, 1.42);
      const soilClodMod = float(0.86)
        .add(tNoise2DTsl(wpXZ.mul(2.45).add(vec2(4.2, 9.1))).mul(0.28))
        .add(dGritHigh.sub(0.5).mul(0.16));
      const bareEarthPalette = mix(
        vec3(0.118, 0.062, 0.029),
        vec3(0.070, 0.035, 0.016),
        smoothstep(0.24, 0.78, dFbm.mul(0.62).add(dFine.mul(0.38)))
      );
      const cBareEarth = mix(
        cSoilTex.mul(1.48),
        bareEarthPalette.mul(soilGrainContrast),
        0.56
      ).mul(soilClodMod);
      cBareEarthSoil.assign(cBareEarth);

      // Elevation-driven color mixing across Hero (high/mid), Deep (mid/packed), and Shore (lowland/damp)
      const dirtElevN = clamp(wp.y.add(1.6).div(13.5), 0.0, 1.0);
      const wShoreAlt = float(1.0)
        .sub(smoothstep(0.0, 0.42, dirtElevN))
        .mul(uDirtAltMix.z.mul(1.65))
        .add(uDirtAltMix.z.mul(0.14));
      const wDeepAlt = clamp(float(1.0).sub(abs(dirtElevN.sub(0.36)).mul(2.1)), 0.0, 1.0)
        .mul(uDirtAltMix.y.mul(1.45))
        .add(dFbm.mul(uDirtNoiseContrast).mul(0.75))
        .add(uDirtAltMix.y.mul(0.22));
      const wHeroAlt = smoothstep(0.12, 0.78, dirtElevN)
        .mul(uDirtAltMix.x.mul(1.65))
        .add(uDirtAltMix.x.mul(0.38))
        .add(0.16);
      const wDirtColSum = wHeroAlt.add(wDeepAlt).add(wShoreAlt).add(0.001);
      const altBlendedEarth = uDirtHeroCol.rgb
        .mul(wHeroAlt)
        .add(uDirtSecCol.rgb.mul(wDeepAlt))
        .add(uDirtShoreCol.rgb.mul(wShoreAlt))
        .div(wDirtColSum);

      const dirtPalette = mix(
        altBlendedEarth,
        mix(uDirtSecCol.rgb, vec3(0.38, 0.25, 0.16), smoothstep(0.5, 1.0, uDirtStyle.x)),
        smoothstep(0.35, 1.0, uDirtStyle.x).mul(0.18)
      );

      const noiseMod = float(1.0).add(
        dFine.sub(0.5).mul(float(0.22).add(uDirtNoiseContrast.mul(0.42)))
      );
      const dirtTinted = mix(
        cDirtBase.mul(dirtPalette.mul(1.48)),
        dirtPalette.mul(float(0.68).add(dirtTexLum.mul(2.05))),
        0.78
      )
        .mul(noiseMod)
        .toVar();

      // Surface Texture Modes: 0=Smooth, 1=Grooved (wheel ruts + lighter crown), 2=Bumpy, 3=Puddles, 4=Rocky
      const isSmooth = float(1.0).sub(smoothstep(0.2, 0.8, abs(uDirtSurfaceStyle.sub(0.0))));
      const isGrooved = float(1.0).sub(smoothstep(0.2, 0.8, abs(uDirtSurfaceStyle.sub(1.0))));
      const isBumpy = float(1.0).sub(smoothstep(0.2, 0.8, abs(uDirtSurfaceStyle.sub(2.0))));
      const isPuddleMode = float(1.0).sub(smoothstep(0.2, 0.8, abs(uDirtSurfaceStyle.sub(3.0))));
      const isRockyMode = float(1.0).sub(smoothstep(0.2, 0.8, abs(uDirtSurfaceStyle.sub(4.0))));

      // Smooth: softly homogenized fine swept earth
      dirtTinted.assign(mix(dirtTinted, dirtPalette.mul(float(0.95).add(dFine.mul(0.12))), isSmooth.mul(0.48)));

      // Grooved: compacted dark dual wheel-track bands with dusty raised center ridge
      const grooveWave = sin(
        wp.x.mul(3.4).add(wp.z.mul(3.4)).add(dFbm.mul(3.8))
      )
        .mul(0.5)
        .add(0.5);
      const rutTrackContrast = smoothstep(0.12, 0.72, vW2.y).mul(float(0.6).add(uDirtRutStrength.mul(0.4)));
      const grooveCol = mix(
        dirtTinted.mul(float(0.66).add(grooveWave.mul(0.32))),
        dirtTinted.mul(1.18),
        smoothstep(0.58, 0.90, grooveWave).mul(0.58)
      );
      dirtTinted.assign(mix(dirtTinted, grooveCol, isGrooved.mul(float(0.48).add(rutTrackContrast.mul(0.44)))));

      // Bumpy: clod mounds and recessed hollows
      const clodField = tNoise2DTsl(wpXZ.mul(2.35).add(vec2(4.2, 9.1)))
        .mul(0.62)
        .add(dGritHigh.mul(0.38));
      dirtTinted.assign(
        mix(dirtTinted, dirtTinted.mul(float(0.68).add(clodField.mul(0.62))), isBumpy.mul(0.82))
      );

      // Puddles mode: damp darkened compacted mud basins
      const dampPatch = smoothstep(0.32, 0.70, dFbm.mul(0.62).add(dFine.mul(0.38)));
      dirtTinted.assign(mix(dirtTinted, dirtTinted.mul(0.62), isPuddleMode.mul(dampPatch.mul(0.66))));

      // Rocky mode: dense packed gravel chips & light/dark aggregate stones
      const gravelFine = tNoise2DTsl(wpXZ.mul(11.4).sub(vec2(6.3, 14.8)));
      const gravelChip = smoothstep(0.48, 0.82, dGritHigh.mul(0.5).add(gravelFine.mul(0.5)));
      const gravelStoneCol = mix(vec3(0.44, 0.40, 0.35), vec3(0.74, 0.69, 0.62), gravelFine);
      dirtTinted.assign(
        mix(dirtTinted, gravelStoneCol, isRockyMode.mul(gravelChip.mul(0.74)))
      );

      // Ground weathering & natural soil variation
      const weatherDark = smoothstep(0.42, 0.84, dFbm.mul(0.5).add(dGritHigh.mul(0.5))).mul(uDirtDegrade);
      dirtTinted.assign(mix(dirtTinted, dirtTinted.mul(0.70), weatherDark.mul(0.52)));

      cRoadSurface.assign(
        mix(
          dirtTinted,
          vec3(0.62, 0.56, 0.48),
          dPebbleGrain.mul(uDirtStyle.y.mul(0.34).add(isRockyMode.mul(0.28)))
        )
      );
      cDirt.assign(mix(cRoadSurface, cBareEarth, uIsFreeformBareEarth));
    });

    // SPARSE / PATCHY <-> DENSE GRASS UNDERTEXTURE COVERAGE (blends turf undertexture into natural earth patches per cell)
    If(isUnderlayerSparse, () => {
      const cov = vGrassUnderlayerCov;
      const patchMid = tNoise2DTsl(wpXZ.mul(0.52).add(vec2(7.3, 19.1)));
      const patchClump = tNoise2DTsl(wpXZ.mul(1.65).sub(vec2(11.4, 5.8)));
      const patchField = orgMacro
        .mul(0.42)
        .add(patchMid.mul(0.36))
        .add(patchClump.mul(0.22))
        .add(tuftNoise.sub(0.5).mul(0.16));
      const thresh = float(1.04).sub(cov.mul(1.22));
      const edgeW = mix(float(0.08), float(0.16), cov);
      const rawPatchMask = smoothstep(thresh.sub(edgeW), thresh.add(edgeW), patchField);
      const patchMask = mix(
        rawPatchMask.mul(smoothstep(0.0, 0.04, cov)),
        float(1.0),
        smoothstep(0.95, 1.0, cov)
      );
      // Subtle earthy root rim right around each patchy grass clump so sparse patches look grounded
      const patchRim = patchMask.mul(float(1.0).sub(patchMask)).mul(4.0);
      const earthWithRootRim = mix(cBareEarthSoil, cBareEarthSoil.mul(0.72), patchRim.mul(0.42));
      cGrass.assign(mix(earthWithRootRim, cGrass, patchMask));
    });

    // LEAVES (Layer 7): Golden Birch ↔ Amber Oak ↔ Crisp Russet
    const cLeaves = vec3(0.76, 0.44, 0.18).toVar();
    If(vW2.x.greaterThan(0.002), () => {
      const rawLeaves = texture(atlas.leavesFloor, uvW.mul(1.08))
        .grad(dUvWX.mul(1.08), dUvWY.mul(1.08))
        .rgb;
      const leafHue = mix(
        vec3(0.88, 0.64, 0.18),
        mix(vec3(0.82, 0.42, 0.16), vec3(0.66, 0.24, 0.14), smoothstep(0.5, 1.0, uLeavesStyle.x)),
        smoothstep(0.0, 0.5, uLeavesStyle.x)
      );
      const leafScatterVar = mix(leafHue.mul(0.78), leafHue.mul(1.24), smoothstep(0.25, 0.78, tuftNoise));
      cLeaves.assign(
        mix(rawLeaves, leafScatterVar, 0.72).mul(float(0.86).add(orgFine.sub(0.5).mul(uLeavesStyle.y.mul(0.42))))
      );
    });

    // ROAD BED / WORN SOIL (Layer 8): Full Road & Trail Maker surface texture + packed loam micro-grain
    const cClumpyDirt = vec3(0.24, 0.16, 0.10).toVar();
    const clumpyNeeded = vW2.y.greaterThan(0.002).or(vW1.z.greaterThan(0.35)).or(bankMask.greaterThan(0.01)).or(sodEdgeActive);
    If(clumpyNeeded, () => {
      const uvClump = uvDirt.mul(1.15);
      const rawClump = texture(atlas.clumpyDirt, uvClump)
        .grad(dUvDirtX.mul(1.15), dUvDirtY.mul(1.15))
        .rgb;
      const clumpLum = dot(rawClump, vec3(0.35, 0.45, 0.2));
      const roadGrainBoost = float(0.78).add(clumpLum.mul(0.62)).add(tuftNoise.sub(0.5).mul(0.22));
      // Blend Road & Trail Maker's configured colors & 5 surface styles directly onto painted road beds
      const styledRoadBed = cRoadSurface.mul(roadGrainBoost).mul(0.92);
      cClumpyDirt.assign(mix(styledRoadBed, rawClump.mul(cRoadSurface.mul(1.6)), 0.24));
    });

    const cTallGrassPatch = mix(
      cGrass.mul(0.9),
      cGrassFineVar.mul(uTallGrassPatchCol).mul(float(0.9).add(tuftNoise.mul(0.28))),
      0.78
    );

    // Blend layers by height plus noise, with a narrow band, so edges are crisped ragged at the exact same shader cost!
    // When Snow (vW0.w) is explicitly painted by the user, keep it bright snow rather than replacing 88% of it with rock!
    const vW0Eff = vec4(
      vW0.x,
      vW0.y,
      clamp(vW0.z.add(vW0.w.mul(snowShedMask.mul(0.22))), 0.0, 1.0),
      vW0.w.mul(float(1.0).sub(snowShedMask.mul(0.18)))
    );
    const raggedNoise = edgeJitter.add(tuftNoise.sub(0.5).mul(0.36));
    const hGrass = float(0.58).add(orgFine.mul(0.38)).add(tuftNoise.mul(0.18));
    const hSand = float(0.46).add(orgMacro.mul(0.28));
    const hRock = float(0.62).add(orgMacro.mul(0.36));
    const hDirt = float(0.48).add(orgFine.mul(0.30));
    const hWornDirt = float(0.46).add(orgFine.mul(0.28)).sub(tuftNoise.mul(0.12));

    // Fine detailed player-scale debris/rock/soil rough edge noise for road & dirt borders
    const debrisMid = tNoise2DTsl(wpXZ.mul(2.85).add(vec2(5.1, 13.7))).sub(0.5);
    const debrisFine = tNoise2DTsl(wpXZ.mul(7.2).sub(vec2(17.3, 8.9))).sub(0.5);
    const debrisMicro = tNoise2DTsl(wpXZ.mul(15.6).add(vec2(3.7, 21.4))).sub(0.5);
    const fineRoadEdgeNoise = debrisMid
      .mul(0.52)
      .add(debrisFine.mul(0.36))
      .add(debrisMicro.mul(0.24));
    const roadEdgeBreakup = fineRoadEdgeNoise.mul(uDirtEdgeRoughness.mul(1.65));

    const w0x = select(vW0Eff.x.greaterThan(0.01), raggedNoise.mul(0.74).add(hGrass.sub(0.5).mul(0.32)).sub(roadEdgeBreakup.mul(0.38)), 0.0);
    const w0y = select(vW0Eff.y.greaterThan(0.01), raggedNoise.mul(-0.55).add(hSand.sub(0.5).mul(0.28)), 0.0);
    const w0z = select(vW0Eff.z.greaterThan(0.01), raggedNoise.mul(0.66).add(hRock.sub(0.5).mul(0.34)), 0.0);
    const w0w = select(vW0Eff.w.greaterThan(0.01), raggedNoise.mul(0.62), 0.0);
    const w1x = select(vW1.x.greaterThan(0.01), raggedNoise.mul(0.68).add(hGrass.sub(0.5).mul(0.24)), 0.0);
    const w1y = select(vW1.y.greaterThan(0.01), raggedNoise.mul(-0.45), 0.0);
    // Smooth (edgeRoughness=0) keeps clean gradual road edge; Rough (edgeRoughness=1) creates fine rocky/debris crumbly border
    const w1z = select(
      vW1.z.greaterThan(0.01),
      mix(float(0.0), raggedNoise.mul(-0.32).add(hDirt.sub(0.5).mul(0.18)).add(roadEdgeBreakup), uDirtEdgeRoughness),
      0.0
    );
    const w2x = select(vW2.x.greaterThan(0.01), raggedNoise.mul(0.60), 0.0);
    const w2y = select(
      vW2.y.greaterThan(0.01),
      mix(float(0.0), raggedNoise.mul(-0.28).add(hWornDirt.sub(0.5).mul(0.16)).add(roadEdgeBreakup.mul(0.92)), uDirtEdgeRoughness),
      0.0
    );
    const w2z = select(vW2.z.greaterThan(0.01), raggedNoise.mul(0.70).add(hGrass.sub(0.5).mul(0.28)), 0.0);

    // Natural organic splat blending with crisp fine debris breakup along road borders
    const w0Band = clamp(vW0Eff.add(vec4(w0x, w0y, w0z, w0w).mul(0.24)), 0.0, 1.0);
    const roadEdgeGain = mix(float(0.16), float(0.46), uDirtEdgeRoughness);
    const w1Band = clamp(
      vW1.add(vec3(w1x.mul(0.24), w1y.mul(0.24), w1z.mul(roadEdgeGain))),
      0.0,
      1.0
    );
    const w2Band = clamp(
      vW2.add(vec3(w2x.mul(0.24), w2y.mul(roadEdgeGain), w2z.mul(0.24))),
      0.0,
      1.0
    );

    const w0 = w0Band.mul(w0Band).mul(step(0.001, vW0Eff));
    const w1 = w1Band.mul(w1Band).mul(step(0.001, vW1));
    const w2 = w2Band.mul(w2Band).mul(step(0.001, vW2));
    const sumW = w0.x
      .add(w0.y)
      .add(w0.z)
      .add(w0.w)
      .add(w1.x)
      .add(w1.y)
      .add(w1.z)
      .add(w2.x)
      .add(w2.y)
      .add(w2.z)
      .add(0.0001);

    // Keep DIRT (w1.z) and SOIL (w2.y) visually distinct so painting Soil gives rich dark garden loam while Dirt gives warm trail earth
    const cRoadDirtMerged = mix(
      cDirt,
      cClumpyDirt,
      clamp(
        smoothstep(0.45, 0.90, orgMacro.mul(0.65).add(orgFine.mul(0.35))).mul(0.16),
        0.0,
        0.24
      )
    );

    const texCol = cGrass
      .mul(w0.x)
      .add(cSand.mul(w0.y))
      .add(cRock.mul(w0.z))
      .add(cSnow.mul(w0.w))
      .add(cMoss.mul(w1.x))
      .add(cCobble.mul(w1.y))
      .add(cRoadDirtMerged.mul(w1.z))
      .add(cLeaves.mul(w2.x))
      .add(cClumpyDirt.mul(w2.y))
      .add(cTallGrassPatch.mul(w2.z))
      .div(sumW)
      .toVar();

    // River & lake banks (only evaluated near shoreline band)
    If(bankMask.greaterThan(0.005), () => {
      const paintedSandRatio = smoothstep(0.08, 0.42, vW0.y);
      const chocolateLoam = mix(cClumpyDirt.mul(0.84), cSand.mul(0.95), 0.55);
      const naturalBankCol = mix(
        mix(cMoss.mul(0.84), chocolateLoam, float(0.42).add(orgFine.mul(0.32))),
        mix(cSand, chocolateLoam, float(0.38).add(orgFine.mul(0.24))),
        paintedSandRatio
      );
      texCol.assign(mix(texCol, naturalBankCol, bankMask.mul(mix(0.46, 0.68, paintedSandRatio))));
    });

    // --- ORGANIC CURVED GRASS-TO-DIRT UNDERLAYER & CREEK-BANK SOD LIP TRANSITION (branch-gated to boundaries only!) ---
    If(sodEdgeActive.and(uUnderlayerContrast.greaterThan(0.01)), () => {
      const turfMacroCurve = orgMacro.sub(0.5).mul(0.46);
      const turfFineClump = tNoise2DTsl(wpXZ.mul(1.85).add(vec2(orgMacro.mul(1.4), orgFine.mul(1.2)))).sub(0.5).mul(0.24);
      const turfMicroRoot = tuftNoise.sub(0.5).mul(0.14);
      const turfOrganicWarp = turfMacroCurve.add(turfFineClump).add(turfMicroRoot);
      const grassBoundaryField = grassPresence.sub(dirtOrBankPresence.mul(0.85)).add(turfOrganicWarp);

      const sodLipMask = smoothstep(-0.04, 0.11, grassBoundaryField)
        .mul(float(1.0).sub(smoothstep(0.14, 0.38, grassBoundaryField)))
        .mul(smoothstep(0.06, 0.26, dirtOrBankPresence))
        .mul(clamp(uUnderlayerContrast, 0.0, 1.5));
      const sodBevelHighlight = float(0.86)
        .add(smoothstep(0.02, 0.16, grassBoundaryField).mul(0.28))
        .add(turfMicroRoot.mul(0.5));
      const fibrousSodCol = mix(
        cGrass.mul(vec3(0.76, 0.88, 0.64)),
        mix(cMoss.mul(0.82), cClumpyDirt.mul(0.95), smoothstep(0.5, 0.85, turfFineClump.add(0.5))),
        tuftNoise
      ).mul(sodBevelHighlight);
      texCol.assign(mix(texCol, fibrousSodCol, clamp(sodLipMask.mul(0.86), 0.0, 0.92)));

      const undercutShadowMask = smoothstep(-0.36, -0.1, grassBoundaryField)
        .mul(float(1.0).sub(smoothstep(-0.06, 0.06, grassBoundaryField)))
        .mul(smoothstep(0.06, 0.28, grassPresence))
        .mul(clamp(uUnderlayerContrast, 0.0, 1.5));
      const darkUndercutSoil = mix(
        vec3(0.17, 0.11, 0.07),
        mix(uDirtShoreCol.mul(0.48), cClumpyDirt.mul(0.45), 0.5),
        tuftNoise
      );
      texCol.assign(
        mix(
          texCol,
          mix(texCol.mul(0.44), darkUndercutSoil, 0.68),
          clamp(undercutShadowMask.mul(float(0.76).add(slopeAmt.mul(0.48))), 0.0, 0.88)
        )
      );
    });

    // --- PROCEDURAL DIRT & TRAIL WATER PUDDLES (branch-gated to flat dirt/trail pixels only!) ---
    const isPuddleTextureStyle = float(1.0).sub(smoothstep(0.2, 0.8, abs(uDirtSurfaceStyle.sub(3.0))));
    const effectivePuddleDensity = clamp(
      max(uDirtPuddleDensity, isPuddleTextureStyle.mul(0.62)),
      0.0,
      1.5
    );
    const dirtPuddleLayerW = w2.y.add(w1.z.mul(float(1.0).sub(uIsFreeformBareEarth)));
    const dirtActiveMask = clamp(
      dirtPuddleLayerW.div(sumW),
      0.0,
      1.0
    )
      .mul(float(1.0).sub(smoothstep(0.16, 0.38, slopeAmt)))
      .mul(step(-1.45, wp.y))
      .mul(float(1.0).sub(snowCovWeather));
    If(dirtActiveMask.greaterThan(0.02).and(effectivePuddleDensity.greaterThan(0.01)), () => {
      const puddleUv = wpXZ.mul(float(0.26).div(uDirtPuddleScale));
      const puddleNoise = tNoise2DTsl(puddleUv.add(vec2(19.4, 7.8)))
        .mul(0.72)
        .add(orgFine.mul(0.28));
      const puddleThresh = clamp(float(0.76).sub(effectivePuddleDensity.mul(0.24)), 0.36, 0.85);
      const puddleWetRim = smoothstep(puddleThresh.sub(0.11), puddleThresh.add(0.02), puddleNoise).mul(dirtActiveMask);
      const puddleWaterCore = smoothstep(puddleThresh, puddleThresh.add(0.045), puddleNoise).mul(dirtActiveMask);
      texCol.assign(mix(texCol, texCol.mul(0.54), puddleWetRim.mul(0.68)));
      const viewDir = normalize(cameraPosition.sub(wp));
      const puddleFresnel = clamp(pow(float(1.0).sub(clamp(dot(wn, viewDir), 0.0, 1.0)), 2.6), 0.18, 0.88);
      const puddleRipple = sin(wp.x.mul(6.5).add(wp.z.mul(5.2)).add(uTime.mul(2.4))).mul(0.04);
      const puddleSkyCol = vec3(0.44, 0.58, 0.72).add(vec3(puddleRipple));
      const puddleCol = mix(texCol.mul(0.38), puddleSkyCol, puddleFresnel.mul(0.76));
      texCol.assign(mix(texCol, puddleCol, puddleWaterCore.mul(0.86)));
    });

    // Slope-driven switching: Grass -> Scree (talus mid-slopes) -> Cliff (steep triplanar rock)
    texCol.assign(mix(texCol, cScree, screeCov.mul(isToon ? 0.86 : 0.90)));
    texCol.assign(mix(texCol, cRock, rockCov.mul(isToon ? 0.90 : 0.95)));
    texCol.assign(mix(texCol, cMoss.mul(0.92), clamp(creviceMossMask.mul(0.58), 0.0, 0.65)));
    texCol.assign(mix(texCol, cSnow, totalSnowCov.mul(0.88)));

    const meadowCov = clamp(w0.x.add(w1.x.mul(0.85)).add(w2.z).div(sumW), 0.0, 1.0)
      .mul(float(1.0).sub(rockCov))
      .mul(float(1.0).sub(screeCov.mul(0.75)))
      .mul(float(1.0).sub(totalSnowCov));
    If(meadowCov.greaterThan(0.05), () => {
      const wDirT = normalize(vec2(0.84, 0.54));
      const wSpeedT = float(0.85).add(uWind.mul(0.95));
      const wUvT = wpXZ.mul(0.052).sub(wDirT.mul(uTime.mul(wSpeedT).mul(0.62)));
      const distantWave = smoothstep(0.32, 0.84, tNoise2DTsl(wUvT));
      texCol.addAssign(
        vec3(0.055, 0.075, 0.015).mul(distantWave).mul(meadowCov).mul(clamp(uWind.mul(0.7).add(0.35), 0.25, 1.2))
      );
    });

    // Zero-hash micro-cavity & tactile contrast (physical close-up normal relief handled by branch-gated mat.normalNode)
    const microCavity = float(1.0).sub(
      clamp(float(0.48).sub(orgMacro).mul(0.32).mul(rockCov).mul(uTerrainDetailLevel), 0.0, 0.22)
    );
    const microDetail = float(0.96)
      .add(orgFine.sub(0.5).mul(0.11))
      .add(tuftNoise.sub(0.5).mul(mix(float(0.06), float(0.12), rockCov)));
    const canopyHollowAo = float(1.0).sub(climShade.mul(0.11));
    const lushTintBoost = mix(float(0.94), float(1.05), climLush);
    texCol.mulAssign(microDetail.mul(microCavity).mul(canopyHollowAo).mul(lushTintBoost));

    const weatherSum = vWeather0.x.add(vWeather0.y).add(vWeather0.z).add(vWeather0.w).add(wFrost);
    If(weatherSum.greaterThan(0.005), () => {
      const chipFromCrack = vWeather0.y.mul(float(0.35).add(uCracksStyle.z.mul(0.65)));
      const mudWet = vWeather0.w.mul(0.32);
      const baseDegraded = applyDegradeLayersTsl(
        texCol,
        vWeather0.x,
        vWeather0.y.mul(float(0.55).add(uCracksStyle.y.mul(0.65))),
        chipFromCrack,
        vWeather0.z,
        vWeather0.w,
        wFrost,
        float(0.0),
        float(0.0),
        mudWet
      );
      texCol.assign(baseDegraded);

      // Custom Moss & Crack Texture Style overrides on painted weathering channels
      If(vWeather0.x.greaterThan(0.01), () => {
        const lichenThinMask = smoothstep(0.2, 0.7, uMossStyle.x);
        const mossBlendW = clamp(vWeather0.x.mul(mix(float(0.92), float(0.65), lichenThinMask)), 0.0, 0.95);
        texCol.assign(mix(texCol, cMoss, mossBlendW));
      });
      If(vWeather0.y.greaterThan(0.01), () => {
        const crackFreq = mix(float(5.2), float(2.1), clamp(uCracksStyle.x, 0.0, 1.0));
        const crackField1 = abs(
          sin(wp.x.mul(crackFreq).add(cos(wp.z.mul(crackFreq.mul(0.85))).mul(1.8)).add(orgFine.mul(3.4)))
        );
        const crackField2 = abs(
          cos(wp.z.mul(crackFreq.mul(1.15)).sub(sin(wp.x.mul(crackFreq.mul(0.92))).mul(1.7)).sub(orgMacro.mul(3.1)))
        );
        const minCrack = min(crackField1, crackField2);
        const crackWidth = mix(float(0.08), float(0.24), clamp(uCracksStyle.z, 0.0, 1.0));
        const crackCrevice = float(1.0).sub(smoothstep(0.0, crackWidth, minCrack));
        const chipHalo = smoothstep(crackWidth, crackWidth.mul(2.4), minCrack).mul(
          float(1.0).sub(smoothstep(crackWidth.mul(2.4), crackWidth.mul(4.2), minCrack))
        );
        const crackDarkCol = texCol.mul(mix(float(0.45), float(0.12), clamp(uCracksStyle.y, 0.0, 1.0)));
        const chipHighlightCol = texCol.mul(1.18);
        texCol.assign(
          mix(
            mix(texCol, chipHighlightCol, chipHalo.mul(vWeather0.y).mul(uCracksStyle.z.mul(0.75))),
            crackDarkCol,
            clamp(crackCrevice.mul(vWeather0.y).mul(float(0.65).add(uCracksStyle.y.mul(0.45))), 0.0, 0.95)
          )
        );
      });
    });

    const wet = float(1.0).sub(smoothstep(-1.72, float(-1.12).add(edgeJitter.mul(0.25)), wp.y));
    texCol.assign(mix(texCol, texCol.mul(isToon ? 0.64 : 0.6), wet.mul(isToon ? 0.52 : 0.58)));
    const submerged = float(1.0).sub(smoothstep(-2.08, -1.52, wp.y));
    texCol.assign(mix(texCol, vec3(0.11, 0.28, 0.58), submerged.mul(0.78)));

    // Projected animated underwater riverbed & shore bank solar caustics (when submerged)
    If(wp.y.lessThan(-1.35).and(uSnow.uSnowCoverage.lessThan(0.55)), () => {
      const subDepthMask = float(1.0).sub(smoothstep(-1.68, -1.35, wp.y));
      const cUvA = wpXZ.mul(0.62).add(vec2(uTime.mul(0.24), uTime.mul(-0.18)));
      const cUvB = wpXZ.mul(0.86).add(vec2(uTime.mul(-0.19), uTime.mul(0.27)));
      const cnA = abs(sin(cUvA.x.add(sin(cUvA.y.mul(1.3)).mul(0.65))).mul(sin(cUvA.y.add(cos(cUvA.x.mul(1.2)).mul(0.65)))));
      const cnB = abs(sin(cUvB.x.mul(1.25).sub(cos(cUvB.y.mul(1.3)).mul(0.55))).mul(sin(cUvB.y.mul(1.18).add(sin(cUvB.x.mul(1.22)).mul(0.55)))));
      const bedCaustic = pow(float(1.0).sub(clamp(min(cnA, cnB), 0.0, 1.0)), 4.6);
      const depthAtten = exp(max(float(0.0), float(-1.4).sub(wp.y)).mul(-0.34));
      const bedCamFade = float(1.0).sub(smoothstep(65.0, 165.0, length(cameraPosition.sub(wp))));
      texCol.addAssign(vec3(0.26, 0.42, 0.48).mul(bedCaustic).mul(subDepthMask).mul(depthAtten).mul(bedCamFade).mul(0.75));
    });

    // Live rainstorm ground darkening & small discrete reflective rainwater puddles on flat dirt & rock (none on grass)
    If(uSnow.uRainWetness.greaterThan(0.005), () => {
      const dryMask = float(1.0).sub(totalSnowCov);
      const rainStrength = clamp(uSnow.uRainWetness.mul(dryMask), 0.0, 1.0);
      const rainDarkMask = rainStrength.mul(0.36);
      texCol.assign(mix(texCol, texCol.mul(0.74), rainDarkMask));

      const puddle = evalRainPuddle(wpXZ, vW0, vW1, vW2, slopeSin, wp.y, rainStrength, dryMask);
      If(puddle.eligible.greaterThan(0.01), () => {
        // Dark saturated soil/stone rim bordering each puddle
        texCol.assign(mix(texCol, texCol.mul(0.56), puddle.rim.mul(0.68)));

        // Calm rainwater mirror reflection of the sky over darkened wet ground
        const sharedAtmo = getSharedBotwUniforms();
        const viewToCam = normalize(cameraPosition.sub(wp).add(vec3(0.0001)));
        const ndvPuddle = clamp(viewToCam.y, 0.0, 1.0);
        const pFresnel = float(0.08).add(float(0.86).mul(pow(max(float(0.0001), float(1.0).sub(ndvPuddle)), 3.2)));
        const pSkyRefl = mix(sharedAtmo.uSkyHorizon, sharedAtmo.uSkyZenith, clamp(ndvPuddle.mul(0.75).add(0.15), 0.0, 1.0));
        const pDay = float(1.0).sub(sharedAtmo.uNightFactor.mul(0.68));
        const puddleBed = texCol.mul(0.46);
        const puddleCol = mix(puddleBed, pSkyRefl.mul(pDay.mul(0.82).add(0.12)), clamp(pFresnel, 0.16, 0.88));
        texCol.assign(mix(texCol, puddleCol, puddle.mask));
      });
    });

    const vColorAttr = attribute('color', 'vec3');
    // Apply per-vertex height tint ONLY in standard terrain mode; in Land/WorldMap modes vertex color carries mask/region RGB directly
    const useHeightVertexShade = float(1.0).sub(max(uWorldMapMode, uGrayOtherLand));
    texCol.mulAssign(mix(vec3(1.0), vColorAttr, useHeightVertexShade));

    const otherLandMask = step(0.85, vColorAttr.r)
      .mul(uGrayOtherLand)
      .mul(float(1.0).sub(uWorldMapMode));
    const grayLandTone = mix(
      vec3(0.50, 0.44, 0.36),
      vec3(0.42, 0.46, 0.44),
      smoothstep(0.35, 0.75, orgFine)
    )
      .mul(float(0.90).add(clamp(wp.y.mul(0.02), 0.0, 0.12)))
      .mul(float(0.92).add(clamp(wn.y, 0.0, 1.0).mul(0.08)));
    texCol.assign(mix(texCol, grayLandTone, otherLandMask));

    const worldMapShaded = vColorAttr.mul(float(0.93).add(clamp(wn.y, 0.0, 1.0).mul(0.08)));
    texCol.assign(mix(texCol, worldMapShaded, uWorldMapMode));

    // Gentle drifting world-space cloud shadows across open sunlit terrain
    texCol.mulAssign(createDriftingCloudShadowNode(wpXZ));

    // Shaded opaque orange clay overlay for Magic "Select Texture" highlighted regions (wSelectMask).
    // Preserves full 3D terrain dimension (sunlight, slopes, ridges, shadows) while remaining unmistakably solid orange.
    If(wSelectMask.greaterThan(0.01), () => {
      const selMask = smoothstep(0.18, 0.68, wSelectMask);
      const sunDirSel = normalize(getSharedBotwUniforms().uSunDir);
      const ndlSel = clamp(dot(wn, sunDirSel).mul(0.5).add(0.5), 0.0, 1.0);
      const crestUp = clamp(wn.y, 0.0, 1.0);
      const slopeShadeSel = mix(float(0.62), float(1.08), ndlSel)
        .mul(float(1.0).sub(slopeSin.mul(0.22)))
        .mul(clamp(float(0.86).add(wp.y.mul(0.014)), 0.80, 1.14));
      const orangeShadedDiffuse = mix(
        vec3(0.58, 0.14, 0.008),
        vec3(0.98, 0.40, 0.035),
        clamp(ndlSel.mul(0.72).add(crestUp.mul(0.28)), 0.0, 1.0)
      ).mul(slopeShadeSel);
      texCol.assign(mix(texCol, orangeShadedDiffuse, selMask));
    });

    // Live X-Ray Mountain Cave Carver topographic elevation contour rings (gated so 0 ALU outside cave mode)
    If(uCaveXRayMode.greaterThan(0.5), () => {
      const elevMask = smoothstep(1.65, 3.4, wp.y);
      const contourBand = smoothstep(0.84, 0.98, abs(sin(wp.y.mul(Math.PI * 1.35)))).mul(elevMask);
      const gridBand = max(
        smoothstep(0.955, 0.995, abs(sin(wp.x.mul(Math.PI * 0.45)))),
        smoothstep(0.955, 0.995, abs(sin(wp.z.mul(Math.PI * 0.45))))
      ).mul(elevMask);
      texCol.assign(
        mix(
          texCol,
          vec3(0.24, 0.82, 1.0),
          clamp(contourBand.mul(0.45).add(gridBand.mul(0.16)), 0.0, 0.55)
        )
      );
    });

    return vec4(texCol.mul(isToon ? 1.12 : 1.16), float(1.0));
  })();

  const baseTerrainRoughness = customGrass
    ? THREE.MathUtils.clamp(Math.max(0.92, customGrass.settings.roughness ?? 0.96), 0.88, 1.0)
    : 0.97;
  // vertexColors MUST be false because terrainColorNode already consumes attribute('color') explicitly;
  // leaving it true causes WebGPU NodeMaterial to multiply colorNode by vertexColor() a second time (blackening active Land!).
  const mat = new MeshStandardNodeMaterial({
    vertexColors: false,
    roughness: baseTerrainRoughness,
    metalness: 0.0,
    envMapIntensity: 0.16,
    flatShading: false,
  });
  mat.colorNode = terrainColorNode;
  // Physical 3D normal relief: full-range (0..260m) craggy mountain strata/rock relief + close-up (0..28m) grass-blade micro-bump
  mat.normalNode = Fn(() => {
    const wp = positionWorld;
    const wn = normalize(normalWorld);
    const vW0 = attribute('aW0', 'vec4');
    const vW1 = attribute('aW1', 'vec3');
    const vW2 = attribute('aW2', 'vec3');
    const wpXZ = vec2(wp.x, wp.z);
    const slopeSin = sqrt(clamp(float(1.0).sub(wn.y.mul(wn.y)), 0.0, 1.0));
    const uvGrassBump = xformTerrainUvTsl(wpXZ.mul(0.16), grassUv, grassRot);
    const dUvGrassBumpX = dFdx(uvGrassBump);
    const dUvGrassBumpY = dFdy(uvGrassBump);
    const uvGrassBumpAlt = xformTerrainUvTsl(wpXZ.mul(0.16 * 0.63).add(vec2(17.3, 9.1)), grassUv, grassRot + 0.73);
    const dUvGrassBumpAltX = dFdx(uvGrassBumpAlt);
    const dUvGrassBumpAltY = dFdy(uvGrassBumpAlt);
    const grassWeight = clamp(vW0.x.add(vW1.x.mul(0.75)).add(vW2.z), 0.0, 1.0)
      .mul(float(1.0).sub(smoothstep(0.28, 0.62, slopeSin)));

    const camDist = length(cameraPosition.sub(wp));
    const closeFade = float(1.0).sub(smoothstep(10.0, 42.0, camDist)).mul(uTerrainDetailLevel).mul(uProcMicroNormal);
    const mtnPresence = clamp(
      max(
        vW0.z.add(vW0.w.mul(0.85)),
        max(smoothstep(0.24, 0.55, slopeSin), smoothstep(7.5, 16.0, wp.y))
      ),
      0.0,
      1.0
    );
    const mtnRangeFade = float(1.0)
      .sub(smoothstep(95.0, 265.0, camDist))
      .mul(mtnPresence)
      .mul(clamp(uProcMicroNormal.mul(0.85).add(0.35), 0.35, 1.4));

    // Per-layer tactile normal boost (Pebbles, Rocks, Soil, Dirt, Moss, Sand, Snow) so up-close gameplay feels 3D & high-res
    const layerReliefBoost = clamp(
      vW0.z.mul(uRockStyle.z.mul(1.35))
        .add(vW1.y.mul(uPebblesStyle.w.mul(1.55)))
        .add(vW2.y.mul(uSoilStyle.z.mul(1.25)))
        .add(vW1.z.mul(mix(uDirtStyle.z.mul(1.15), uSoilStyle.z.mul(1.25), uIsFreeformBareEarth)))
        .add(vW1.x.mul(uMossStyle.w.mul(1.15)))
        .add(vW0.y.mul(uSandStyle.y.mul(0.95)))
        .add(vW0.w.mul(uSnowStyle.z.mul(0.85))),
      0.0,
      1.8
    );

    const perturbedWorld = wn.toVar();
    If(closeFade.greaterThan(0.01).or(mtnRangeFade.greaterThan(0.01)).or(layerReliefBoost.greaterThan(0.02)), () => {
      // 1. Multi-scale craggy rock facet & geological strata 3D normal perturbation (visible across entire mountain)
      const cragFreq = float(0.42);
      const cragP = wpXZ.mul(cragFreq).add(vec2(wp.y.mul(0.28), wp.y.mul(-0.22)));
      const crag0 = float(1.0).sub(abs(tNoise2DTsl(cragP).mul(2.0).sub(1.0)));
      const cragX = float(1.0).sub(abs(tNoise2DTsl(cragP.add(vec2(0.14, 0.0))).mul(2.0).sub(1.0))).sub(crag0);
      const cragZ = float(1.0).sub(abs(tNoise2DTsl(cragP.add(vec2(0.0, 0.14))).mul(2.0).sub(1.0))).sub(crag0);

      const fineFreq = mix(float(2.2), float(4.2), max(slopeSin, clamp(layerReliefBoost.mul(0.5), 0.0, 1.0)));
      const fineP = wpXZ.mul(fineFreq).add(vec2(wp.y.mul(1.15), wp.y.mul(-0.95)));
      const fine0 = tNoise2DTsl(fineP);
      const fineX = tNoise2DTsl(fineP.add(vec2(0.11, 0.0))).sub(fine0);
      const fineZ = tNoise2DTsl(fineP.add(vec2(0.0, 0.11))).sub(fine0);

      // Horizontal geological strata & terrace ledge normal step
      const strataPhase = wp.y.mul(2.35).add(crag0.mul(3.4)).add(sin(wp.x.mul(0.08).sub(wp.z.mul(0.06))).mul(1.8));
      const strataDy = cos(strataPhase).mul(0.42).add(cos(wp.y.mul(5.4).add(fine0.mul(2.6))).mul(0.24)).mul(mtnRangeFade);

      const mtnStr = mtnRangeFade.mul(mix(float(0.65), float(1.45), slopeSin)).mul(float(0.6).add(uRockStyle.z.mul(0.8)));
      const closeStr = closeFade.mul(mix(float(0.48), float(1.15), max(slopeSin, layerReliefBoost.mul(0.65))));

      const totalDx = cragX.mul(mtnStr.mul(1.35)).add(fineX.mul(max(mtnStr.mul(0.85), closeStr))).toVar();
      const totalDz = cragZ.mul(mtnStr.mul(1.35)).add(fineZ.mul(max(mtnStr.mul(0.85), closeStr))).toVar();

      If(closeFade.mul(grassWeight).greaterThan(0.01), () => {
        const bumpEps = float(0.006);
        const gH0 = texture(atlas.grassBump, uvGrassBump).grad(dUvGrassBumpX, dUvGrassBumpY).r
          .mul(0.62)
          .add(texture(atlas.grassBump, uvGrassBumpAlt).grad(dUvGrassBumpAltX, dUvGrassBumpAltY).r.mul(0.38));
        const gHx = texture(atlas.grassBump, uvGrassBump.add(vec2(bumpEps, 0.0))).grad(dUvGrassBumpX, dUvGrassBumpY).r
          .mul(0.62)
          .add(texture(atlas.grassBump, uvGrassBumpAlt.add(vec2(bumpEps, 0.0))).grad(dUvGrassBumpAltX, dUvGrassBumpAltY).r.mul(0.38))
          .sub(gH0);
        const gHz = texture(atlas.grassBump, uvGrassBump.add(vec2(0.0, bumpEps))).grad(dUvGrassBumpX, dUvGrassBumpY).r
          .mul(0.62)
          .add(texture(atlas.grassBump, uvGrassBumpAlt.add(vec2(0.0, bumpEps))).grad(dUvGrassBumpAltX, dUvGrassBumpAltY).r.mul(0.38))
          .sub(gH0);
        const grassBumpStr = grassWeight.mul(closeFade).mul(float(0.85).add(uGrassStyle.y.mul(0.95)));
        totalDx.addAssign(gHx.mul(grassBumpStr));
        totalDz.addAssign(gHz.mul(grassBumpStr));
      });

      // Road & Dirt tactile surface normal relief (Smooth / Grooved / Bumpy / Puddles / Rocky)
      const roadDirtW = clamp(vW2.y.add(vW1.z.mul(float(1.0).sub(uIsFreeformBareEarth))), 0.0, 1.0);
      If(roadDirtW.greaterThan(0.04).and(closeFade.greaterThan(0.01)), () => {
        const isSmoothN = float(1.0).sub(smoothstep(0.2, 0.8, abs(uDirtSurfaceStyle.sub(0.0))));
        const isGroovedN = float(1.0).sub(smoothstep(0.2, 0.8, abs(uDirtSurfaceStyle.sub(1.0))));
        const isBumpyN = float(1.0).sub(smoothstep(0.2, 0.8, abs(uDirtSurfaceStyle.sub(2.0))));
        const isRockyN = float(1.0).sub(smoothstep(0.2, 0.8, abs(uDirtSurfaceStyle.sub(4.0))));

        const bumpFreq = mix(
          float(2.4),
          float(7.8),
          clamp(isRockyN.mul(0.9).add(isBumpyN.mul(0.35)), 0.0, 1.0)
        );
        const rP = wpXZ.mul(bumpFreq);
        const r0 = tNoise2DTsl(rP);
        const rDx = tNoise2DTsl(rP.add(vec2(0.12, 0.0))).sub(r0);
        const rDz = tNoise2DTsl(rP.add(vec2(0.0, 0.12))).sub(r0);
        const rutRidgeDx = cos(wp.x.mul(3.4).add(wp.z.mul(3.4)).add(r0.mul(2.6))).mul(0.32).mul(isGroovedN).mul(float(0.45).add(uDirtRutStrength.mul(0.55)));
        const styleReliefGain = mix(
          float(0.22),
          float(0.95).add(isBumpyN.mul(0.65)).add(isRockyN.mul(0.85)),
          float(1.0).sub(isSmoothN)
        );
        const roadBumpStr = roadDirtW.mul(closeFade).mul(uDirtBumpStrength).mul(styleReliefGain);
        totalDx.addAssign(rDx.mul(roadBumpStr.mul(1.8)).add(rutRidgeDx.mul(roadDirtW).mul(closeFade)));
        totalDz.addAssign(rDz.mul(roadBumpStr.mul(1.8)).add(rutRidgeDx.mul(roadDirtW).mul(closeFade)));
      });

      // Unpainted Open World bare soil clod & crumb micro-relief
      const bareSoilW = clamp(vW1.z.mul(uIsFreeformBareEarth), 0.0, 1.0);
      If(bareSoilW.greaterThan(0.02).and(closeFade.greaterThan(0.01)), () => {
        const soilClodP = wpXZ.mul(2.65);
        const soilC0 = tNoise2DTsl(soilClodP);
        const soilCx = tNoise2DTsl(soilClodP.add(vec2(0.14, 0.0))).sub(soilC0);
        const soilCz = tNoise2DTsl(soilClodP.add(vec2(0.0, 0.14))).sub(soilC0);
        const soilGritP = wpXZ.mul(7.4).add(vec2(4.1, 9.3));
        const soilG0 = tNoise2DTsl(soilGritP);
        const soilGx = tNoise2DTsl(soilGritP.add(vec2(0.11, 0.0))).sub(soilG0);
        const soilGz = tNoise2DTsl(soilGritP.add(vec2(0.0, 0.11))).sub(soilG0);
        const soilBumpStr = bareSoilW.mul(closeFade).mul(float(0.65).add(uSoilStyle.z.mul(0.75)));
        totalDx.addAssign(soilCx.mul(1.15).add(soilGx.mul(0.85)).mul(soilBumpStr));
        totalDz.addAssign(soilCz.mul(1.15).add(soilGz.mul(0.85)).mul(soilBumpStr));
      });

      perturbedWorld.assign(normalize(wn.add(vec3(totalDx.negate(), strataDy.negate(), totalDz.negate()))));
    });

    // Flatten rainwater puddle normals to mirror-level water + fine raindrop impact ripples (dirt & rock only)
    const uSnowNorm = getSharedSnowUniforms();
    If(uSnowNorm.uRainWetness.greaterThan(0.005), () => {
      const notSnowNorm = float(1.0).sub(smoothstep(0.15, 0.65, uSnowNorm.uSnowCoverage));
      const rainStrNorm = clamp(uSnowNorm.uRainWetness.mul(notSnowNorm), 0.0, 1.0);
      const puddleN = evalRainPuddle(wpXZ, vW0, vW1, vW2, slopeSin, wp.y, rainStrNorm, notSnowNorm);
      If(puddleN.eligible.greaterThan(0.01), () => {
        // Fine tiled circular raindrop splash rings scaled for small puddles
        const cellUv = fract(wpXZ.mul(1.85)).sub(0.5);
        const cellId = floor(wpXZ.mul(1.85));
        const cellSeed = tHash21Tsl(cellId);
        const dropPhase = fract(uTime.mul(1.25).add(cellSeed));
        const ringDist = length(cellUv);
        const ringWave = sin(ringDist.mul(26.0).sub(dropPhase.mul(14.0)))
          .mul(float(1.0).sub(smoothstep(0.02, 0.44, ringDist)))
          .mul(float(1.0).sub(dropPhase))
          .mul(0.055)
          .mul(rainStrNorm);
        const rippleDir = normalize(vec2(cellUv.x.add(0.0001), cellUv.y.add(0.0001)));
        const calmPuddleN = normalize(vec3(rippleDir.x.mul(ringWave), float(1.0), rippleDir.y.mul(ringWave)));
        perturbedWorld.assign(normalize(mix(perturbedWorld, calmPuddleN, puddleN.mask)));
      });
    });

    const wSelNorm = attribute('aWeather1', 'vec3').y;
    If(wSelNorm.greaterThan(0.01), () => {
      const selMaskNorm = smoothstep(0.18, 0.68, wSelNorm);
      // Keep true geometric terrain normal + 35% surface relief so sculpted hills, ridges & crags read clearly in 3D
      perturbedWorld.assign(normalize(mix(perturbedWorld, wn, selMaskNorm.mul(0.65))));
    });

    return transformNormalToView(perturbedWorld);
  })();
  mat.roughnessNode = Fn(() => {
    const vW0 = attribute('aW0', 'vec4');
    const vW1 = attribute('aW1', 'vec3');
    const vW2 = attribute('aW2', 'vec3');
    const wp = positionWorld;
    const wn = normalize(normalWorld);
    const vWeather0 = attribute('aWeather0', 'vec4');
    const vWeather1 = attribute('aWeather1', 'vec3');
    const wFrostR = vWeather1.x;
    const finalRough = float(baseTerrainRoughness).toVar();
    const weatherSum = vWeather0.x.add(vWeather0.y).add(vWeather0.z).add(vWeather0.w).add(wFrostR);
    If(weatherSum.greaterThan(0.005), () => {
      finalRough.assign(
        applyDegradeRoughnessTsl(
          float(baseTerrainRoughness),
          vWeather0.x,
          vWeather0.y,
          vWeather0.y.mul(0.55),
          vWeather0.z,
          vWeather0.w,
          wFrostR,
          float(0.0),
          float(0.0),
          vWeather0.w.mul(0.32)
        )
      );
    });

    // Apply per-texture specular / reflectivity controls (Melted/Icy Snow, Reflective Rocks, Wet Sand, Smooth River Pebbles)
    const snowSpecRough = mix(float(0.95), float(0.24), clamp(uSnowStyle.x.mul(0.75).add(uSnowStyle.y.mul(0.35)), 0.0, 1.0));
    const rockSpecRough = mix(float(0.94), float(0.28), clamp(uRockStyle.y, 0.0, 1.0));
    const sandSpecRough = mix(float(0.92), float(0.36), clamp(uSandStyle.z, 0.0, 1.0));
    const pebbleSpecRough = mix(float(0.92), float(0.38), clamp(uPebblesStyle.x, 0.0, 1.0));
    finalRough.assign(mix(finalRough, snowSpecRough, clamp(vW0.w, 0.0, 1.0)));
    finalRough.assign(mix(finalRough, rockSpecRough, clamp(vW0.z, 0.0, 1.0)));
    finalRough.assign(mix(finalRough, sandSpecRough, clamp(vW0.y, 0.0, 1.0)));
    finalRough.assign(mix(finalRough, pebbleSpecRough, clamp(vW1.y, 0.0, 1.0)));

    const slopeAmt = clamp(float(1.0).sub(abs(wn.y)), 0.0, 1.0);
    const slopeSinR = sqrt(clamp(float(1.0).sub(wn.y.mul(wn.y)), 0.0, 1.0));
    const uSnowRough = getSharedSnowUniforms();
    If(uSnowRough.uSnowCoverage.greaterThan(0.002), () => {
      const upFlat = float(1.0).sub(smoothstep(0.36, 0.84, slopeAmt));
      const aboveWaterRough = smoothstep(-1.42, -0.78, wp.y);
      finalRough.assign(mix(finalRough, float(0.92), uSnowRough.uSnowCoverage.mul(upFlat).mul(aboveWaterRough)));
    });
    // Only create mirror-smooth reflective puddles on flat dirt & rock when actively raining; keep grass completely puddle-free and matte
    If(uSnowRough.uRainWetness.greaterThan(0.005), () => {
      const notSnowy = float(1.0).sub(smoothstep(0.15, 0.65, uSnowRough.uSnowCoverage));
      const rainStrR = clamp(uSnowRough.uRainWetness.mul(notSnowy), 0.0, 1.0);
      const wpXZ = vec2(wp.x, wp.z);
      const puddleR = evalRainPuddle(wpXZ, vW0, vW1, vW2, slopeSinR, wp.y, rainStrR, notSnowy);
      If(puddleR.eligible.greaterThan(0.01), () => {
        // Slightly damp surrounding dirt/rock without adding sheen to grass
        finalRough.assign(mix(finalRough, float(0.84), rainStrR.mul(0.4).mul(puddleR.eligible)));
        finalRough.assign(mix(finalRough, float(0.04), puddleR.mask));
      });
    });
    const wSelRough = vWeather1.y;
    If(wSelRough.greaterThan(0.01), () => {
      const selMaskRough = smoothstep(0.18, 0.68, wSelRough);
      finalRough.assign(mix(finalRough, float(0.86), selMaskRough));
    });
    return clamp(finalRough, float(0.04), float(1.0));
  })();
  // Subtle shaded warm-orange shadow floor so dark valleys stay readable orange without washing out 3D light & shadows
  mat.emissiveNode = Fn(() => {
    const wSelEm = attribute('aWeather1', 'vec3').y;
    const selMaskEm = smoothstep(0.18, 0.68, wSelEm);
    const upShade = float(0.42).add(clamp(normalize(normalWorld).y, 0.0, 1.0).mul(0.58));
    return vec3(0.14, 0.032, 0.002).mul(upShade).mul(selMaskEm);
  })();
  // Zero Fresnel rim sheen on terrain so grass, dirt, and rock stay naturally matte in direct sunlight
  attachBotwPainterlyShader(mat, { rimStrengthScale: 0.0, shadowLiftScale: 0.85, skipWorldSnow: true });
  return {
    material: mat,
    updateMountainUniforms: (cfg?: MountainProfileConfig) => {
      const m = cfg ?? createDefaultMountainConfig();
      uMtnRockH.value = m.rockStartHeight;
      uMtnSnowH.value = m.snowStartHeight;
      uMtnBandSoftness.value = Math.max(0.18, m.bandTransition * 3.8);
      uMtnNoiseScale.value = m.noiseScale;
      uMtnNoiseMode.value = resolveMountainNoiseIndex(m.noiseType);
      uMtnRoughness.value = m.roughness;
      uMtnRandomness.value = m.randomness;
    },
    updateProceduralUniforms: (cfg?: ProceduralTerrainConfig) => {
      const p = cfg ?? createDefaultProceduralConfig();
      uProcCliffThreshold.value = p.cliffSlopeThreshold;
      uProcAutoSlopeBlend.value = p.autoSlopeBlend;
      uProcTriplanarStrength.value = p.triplanarStrength;
      uProcMicroNormal.value = p.microNormalStrength;
      uProcCurvatureMoss.value = p.curvatureMoss;
    },
    updateTerrainQualityUniforms: (tier: TerrainQualityTier) => {
      uTerrainDetailLevel.value = resolveTerrainQualityThresholds(tier).detailLevel;
    },
    updateDirtUniforms: (cfg?: DirtAndRoadConfig) => {
      const dc = cfg ?? createDefaultDirtAndRoadConfig();
      uDirtHeroCol.value.set(dc.heroColor);
      uDirtSecCol.value.set(dc.secondaryColor);
      uDirtShoreCol.value.set(dc.shoreEarthColor ?? '#5C3E2B');
      uDirtAltMix.value.set(
        dc.heroAltitudeMix ?? 0.55,
        dc.secondaryAltitudeMix ?? 0.45,
        dc.shoreAltitudeMix ?? 0.35
      );
      uDirtEdgeRoughness.value = dc.edgeRoughness ?? 0.62;
      uDirtSurfaceStyle.value = resolveRoadSurfaceStyleIndex(dc.surfaceTextureStyle);
      uDirtRutStrength.value = dc.roadRutDepth ?? 0.42;
      uDirtUseCustom.value = 1;
      uDirtNoiseKind.value = resolveDirtNoiseIndex(dc.noiseKind);
      uDirtNoiseContrast.value = dc.noiseContrast;
      uDirtBumpStrength.value = dc.bumpStrength;
      uDirtDegrade.value = dc.degradeAmount;
      uDirtPuddleDensity.value = dc.puddleDensity ?? 0.48;
      uDirtPuddleScale.value = Math.max(0.35, dc.puddleScale ?? 1.0);
    },
    updateTexturePaletteUniforms: (cfg?: TerrainTexturePaletteSettings) => {
      const pal = resolveTexturePaletteSettings(cfg);
      uSnowStyle.value.set(pal.snow.finish, pal.snow.sparkle, pal.snow.relief);
      uMossStyle.value.set(pal.moss.style, pal.moss.hueShift, pal.moss.clumpSpread, pal.moss.fuzziness);
      uRockStyle.value.set(pal.rocks.style, pal.rocks.reflectivity, pal.rocks.relief);
      uCracksStyle.value.set(pal.cracks.pattern, pal.cracks.depthDarkness, pal.cracks.chipWidth);
      uPebblesStyle.value.set(
        pal.pebbles.smoothness,
        pal.pebbles.sizeUniformity,
        pal.pebbles.density,
        pal.pebbles.bump
      );
      uSandStyle.value.set(pal.sand.warmthHue, pal.sand.grainRipple, pal.sand.wetSheen);
      uSoilStyle.value.set(pal.soil.earthTone, pal.soil.clumpFurrow, pal.soil.gritRelief);
      uDirtStyle.value.set(pal.dirt.warmthTone, pal.dirt.trailGrit, pal.dirt.bumpRelief);
      uGrassStyle.value.set(pal.grass.hueVariation, pal.grass.bladeDetail, pal.grass.patchDapple);
      uLeavesStyle.value.set(pal.leaves.autumnHueMix, pal.leaves.crunchRelief, 0);
    },
    updateUnderlayerUniforms: (contrast?: number, coverage?: number) => {
      if (contrast !== undefined) uUnderlayerContrast.value = contrast;
      if (coverage !== undefined) uUnderlayerCoverage.value = THREE.MathUtils.clamp(coverage, 0, 1);
    },
    setCaveXRayMode: (enabled: boolean) => {
      uCaveXRayMode.value = enabled ? 1 : 0;
    },
    updateWorldMapUniforms: (ctx?: WorldMapRenderContext) => {
      uWorldMapMode.value = ctx?.mode === 'worldMap' ? 1 : 0;
      uGrayOtherLand.value =
        ctx?.mode === 'land' && ctx.worldMap && (ctx.activeRegionCode ?? 0) > 0 ? 1 : 0;
    },
    updateTallGrassColor: (hex?: string) => {
      uTallGrassPatchCol.value.set(hex || '#76BD44');
    },
  };
}

export function packFloatRgbaToHalfFloat(src: Float32Array, dst: Uint16Array): void {
  const len = src.length;
  for (let i = 0; i < len; i += 4) {
    const h = THREE.DataUtils.toHalfFloat(src[i]);
    dst[i] = h;
    dst[i + 1] = h;
    dst[i + 2] = h;
    dst[i + 3] = 15360; // 1.0 in IEEE 754 binary16
  }
}

export function populateWaterDepthTexture(
  terrain: TerrainData,
  data: Float32Array,
  size: number,
  brushArea?: TerrainBrushArea,
  halfData?: Uint16Array
): void {
  const worldRadius = getTerrainRadius(terrain);
  const worldDiameter = worldRadius * 2;
  const maxIdx = size - 1;
  let rStart = 0;
  let rEnd = maxIdx;
  let cStart = 0;
  let cEnd = maxIdx;

  if (brushArea) {
    const pad = ('radius' in brushArea ? brushArea.radius : 0) + 12.0;
    const minX = 'minX' in brushArea ? brushArea.minX : brushArea.x;
    const maxX = 'maxX' in brushArea ? brushArea.maxX : brushArea.x;
    const minZ = 'minZ' in brushArea ? brushArea.minZ : brushArea.z;
    const maxZ = 'maxZ' in brushArea ? brushArea.maxZ : brushArea.z;
    cStart = Math.max(0, Math.floor(((minX - pad + worldRadius) / worldDiameter) * maxIdx));
    cEnd = Math.min(maxIdx, Math.ceil(((maxX + pad + worldRadius) / worldDiameter) * maxIdx));
    rStart = Math.max(0, Math.floor(((minZ - pad + worldRadius) / worldDiameter) * maxIdx));
    rEnd = Math.min(maxIdx, Math.ceil(((maxZ + pad + worldRadius) / worldDiameter) * maxIdx));
  }

  for (let row = rStart; row <= rEnd; row++) {
    const wz = -worldRadius + (row / maxIdx) * worldDiameter;
    const rowOff = row * size;
    for (let col = cStart; col <= cEnd; col++) {
      const wx = -worldRadius + (col / maxIdx) * worldDiameter;
      const idx = (rowOff + col) * 4;
      const h = sampleTerrainHeight(terrain, wx, wz);
      data[idx] = h;
      data[idx + 1] = h;
      data[idx + 2] = h;
      data[idx + 3] = 1.0;
      if (halfData) {
        const hh = THREE.DataUtils.toHalfFloat(h);
        halfData[idx] = hh;
        halfData[idx + 1] = hh;
        halfData[idx + 2] = hh;
        halfData[idx + 3] = 15360;
      }
    }
  }
}


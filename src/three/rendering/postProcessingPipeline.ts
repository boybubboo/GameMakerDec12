import * as THREE from 'three';
import { RenderPipeline, type WebGPURenderer } from 'three/webgpu';
import {
  Fn,
  If,
  Loop,
  abs,
  atan,
  clamp,
  cos,
  compute,
  convertToTexture,
  dot,
  exp,
  float,
  floor,
  fract,
  getViewPosition,
  int,
  interleavedGradientNoise,
  isBackgroundDepth,
  length,
  log2,
  max,
  metalness,
  min,
  mix,
  mrt,
  normalView,
  normalize,
  output,
  pass,
  pow,
  roughness,
  screenCoordinate,
  screenUV,
  select,
  sin,
  smoothstep,
  step,
  texture3D,
  uniform,
  vec2,
  vec3,
  vec4,
  velocity,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { ssr } from 'three/addons/tsl/display/SSRNode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { traa } from 'three/addons/tsl/display/TRAANode.js';
import { taau } from 'three/addons/tsl/display/TAAUNode.js';
import { fsr1 } from 'three/addons/tsl/display/FSR1Node.js';
import { ssgi } from 'three/addons/tsl/display/SSGINode.js';
import { sss } from 'three/addons/tsl/display/SSSNode.js';
import { lut3D } from 'three/addons/tsl/display/Lut3DNode.js';
import { sharpen } from 'three/addons/tsl/display/SharpenNode.js';
import { chromaticAberration } from 'three/addons/tsl/display/ChromaticAberrationNode.js';
import { bilateralBlur } from 'three/addons/tsl/display/BilateralBlurNode.js';
import { boxBlur } from 'three/addons/tsl/display/boxBlur.js';
import { resolvePostProcessingConfig } from '../../data/postProcessingPresets';
import type { PostProcessingConfig } from '../../types/maker';
import { isIOSDevice } from './webglUtils';

export interface VolumetricFogRenderConfig {
  enabled?: boolean;
  density?: number;
  height?: number;
  softness?: number;
  sharpness?: number;
  noise?: number;
  patchiness?: number;
  speed?: number;
  wind?: number;
  fogColor?: THREE.Color;
  inscatterColor?: THREE.Color;
}

export interface PostProcessingRenderContext {
  config?: PostProcessingConfig;
  volumetricFog?: VolumetricFogRenderConfig;
  sunLight?: THREE.DirectionalLight;
  waterLevel?: number;
  dofFocusOverride?: number;
  sunPosition: THREE.Vector3;
  sunColor: THREE.Color;
  sunIntensity?: number;
  isDungeon?: boolean;
  dt: number;
  elapsedTime: number;
}

function createProceduralLut3DTexture(size = 16): THREE.Data3DTexture {
  const data = new Uint8Array(size * size * size * 4);
  let idx = 0;
  for (let b = 0; b < size; b++) {
    const fb = b / (size - 1);
    for (let g = 0; g < size; g++) {
      const fg = g / (size - 1);
      for (let r = 0; r < size; r++) {
        const fr = r / (size - 1);
        const luma = 0.2126 * fr + 0.7152 * fg + 0.0722 * fb;
        // Filmic S-curve contrast + warm sunlit highlights + cool cerulean shadows
        const sR = fr * fr * (3 - 2 * fr);
        const sG = fg * fg * (3 - 2 * fg);
        const sB = fb * fb * (3 - 2 * fb);
        let nr = fr * 0.72 + sR * 0.28;
        let ng = fg * 0.75 + sG * 0.25;
        let nb = fb * 0.72 + sB * 0.28;

        const shadowW = Math.max(0, 1 - luma * 1.9);
        const highW = Math.max(0, (luma - 0.45) * 1.65);
        nr = Math.min(1, Math.max(0, nr - 0.025 * shadowW + 0.045 * highW));
        ng = Math.min(1, Math.max(0, ng + 0.01 * shadowW + 0.02 * highW));
        nb = Math.min(1, Math.max(0, nb + 0.048 * shadowW - 0.032 * highW));

        data[idx++] = Math.round(nr * 255);
        data[idx++] = Math.round(ng * 255);
        data[idx++] = Math.round(nb * 255);
        data[idx++] = 255;
      }
    }
  }
  const tex = new THREE.Data3DTexture(data, size, size, size);
  tex.format = THREE.RGBAFormat;
  tex.type = THREE.UnsignedByteType;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.wrapR = THREE.ClampToEdgeWrapping;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Three.js r187 WebGPURenderer RenderPipeline combining:
 * 1. Linear-HDR scene pass (`pass(scene, camera)`)
 * 2. TSL Bloom (`bloom(...)`)
 * 3. Optical Sun Lens Flare + Anamorphic Streak Glint
 * 4. ACES Filmic Tone Mapping + sRGB Encoding
 * 5. Lightroom-style Color Grading & Cinematic Vignette
 */
type TraaPassLike = ReturnType<typeof traa> & {
  getTextureNode: () => unknown;
  setSize: (width: number, height: number) => void;
  dispose: () => void;
};

type ResizablePassLike = {
  setSize: (width: number, height: number) => void;
  dispose: () => void;
  getTextureNode?: () => unknown;
};

type PipelineBuiltFlags = {
  enableBloom: boolean;
  enableSsr: boolean;
  enableGtao: boolean;
  enableTraa: boolean;
  enableTaau: boolean;
  enableFsr1: boolean;
  renderScale: number;
  enableSsgi: boolean;
  enableSss: boolean;
  enableDof: boolean;
  enableLut: boolean;
  enableSharpen: boolean;
  enableCa: boolean;
  sunLight: THREE.DirectionalLight | null;
};

export class PostProcessingPipeline {
  private static ssrGloballyUnsupported = false;
  private static gtaoGloballyUnsupported = false;
  private static traaGloballyUnsupported = false;
  private static taauGloballyUnsupported = false;
  private static fsr1GloballyUnsupported = false;
  private static ssgiGloballyUnsupported = false;
  private static sssGloballyUnsupported = false;
  private static dofGloballyUnsupported = false;
  private static lutGloballyUnsupported = false;
  private static sharpenGloballyUnsupported = false;
  private static caGloballyUnsupported = false;

  private readonly renderer: WebGPURenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.Camera;
  private readonly isSoftwareGl: boolean;

  private renderPipeline: RenderPipeline | null = null;
  private scenePass: ReturnType<typeof pass> | null = null;
  private bloomPass: ReturnType<typeof bloom> | null = null;
  private ssrPass: ReturnType<typeof ssr> | null = null;
  private gtaoPass: ReturnType<typeof ao> | null = null;
  private traaPass: TraaPassLike | null = null;
  private taauPass: ReturnType<typeof taau> | null = null;
  private fsr1Pass: ResizablePassLike | null = null;
  private ssgiPass: (ReturnType<typeof ssgi> & ResizablePassLike) | null = null;
  private giBlurPass: ResizablePassLike | null = null;
  private sssPass: ResizablePassLike | null = null;
  private dofPass: ResizablePassLike | null = null;
  private sharpenPass: ReturnType<typeof sharpen> | null = null;
  private lutDataTexture: THREE.Data3DTexture;

  private bloomBuilt = false;
  private ssrBuilt = false;
  private gtaoBuilt = false;
  private traaBuilt = false;
  private taauBuilt = false;
  private fsr1Built = false;
  private ssgiBuilt = false;
  private sssBuilt = false;
  private dofBuilt = false;
  private lutBuilt = false;
  private sharpenBuilt = false;
  private caBuilt = false;
  private builtRenderScale = 1.0;
  private builtSunLight: THREE.DirectionalLight | null = null;

  private ssrFailed = PostProcessingPipeline.ssrGloballyUnsupported;
  private gtaoFailed = PostProcessingPipeline.gtaoGloballyUnsupported;
  private traaFailed = PostProcessingPipeline.traaGloballyUnsupported;
  private taauFailed = PostProcessingPipeline.taauGloballyUnsupported;
  private fsr1Failed = PostProcessingPipeline.fsr1GloballyUnsupported;
  private ssgiFailed = PostProcessingPipeline.ssgiGloballyUnsupported;
  private sssFailed = PostProcessingPipeline.sssGloballyUnsupported;
  private dofFailed = PostProcessingPipeline.dofGloballyUnsupported;
  private lutFailed = PostProcessingPipeline.lutGloballyUnsupported;
  private sharpenFailed = PostProcessingPipeline.sharpenGloballyUnsupported;
  private caFailed = PostProcessingPipeline.caGloballyUnsupported;
  private pipelineFailed = false;

  private disposed = false;
  private activeCompileCount = 0;
  private compileQueue: Promise<void> = Promise.resolve();
  private pendingResize: { width: number; height: number } | null = null;
  private lastAppliedScaledW = -1;
  private lastAppliedScaledH = -1;

  private width = 1;
  private height = 1;
  private smoothedFlareVis = 0;

  // Live TSL uniforms updated per-frame with zero allocations
  private readonly uAspect = uniform(1.5);
  private readonly uTime = uniform(0);
  private readonly uBaseExposure = uniform(1.0);
  private readonly uBloomEnabled = uniform(0.0);
  private readonly uSsrMaxRoughness = uniform(0.55);
  private readonly uToneMappingMode = uniform(1.0); // 1.0 = AgX, 0.0 = ACES Filmic
  private readonly uGtaoStrength = uniform(0.0);
  private readonly uSsgiStrength = uniform(0.0);
  private readonly uSssStrength = uniform(0.0);
  private readonly uSharpenAmount = uniform(1.0); // FSR1/RCAS: 0 = max, 2 = none
  private readonly uDofFocus = uniform(18.0);
  private readonly uDofFocalLength = uniform(24.0);
  private readonly uDofBokehScale = uniform(3.5);
  private readonly uLutIntensity = uniform(0.65);
  private readonly uCaStrength = uniform(0.0);
  private readonly uUnderwaterBlend = uniform(0.0);
  private readonly uUnderwaterDepth = uniform(0.0);
  private readonly uGodRaysEnabled = uniform(0.0);
  private readonly uGodRaysIntensity = uniform(0.52);

  private readonly uFlareEnabled = uniform(0.0);
  private readonly uFlareIntensity = uniform(0.65);
  private readonly uFlareGhosts = uniform(0.6);
  private readonly uFlareHalo = uniform(0.55);
  private readonly uSunScreenPos = uniform(new THREE.Vector2(0.5, 0.25));
  private readonly uSunVisibility = uniform(0.0);
  private readonly uSunColor = uniform(new THREE.Color('#FFF2D6'));

  private readonly uGradeEnabled = uniform(0.0);
  private readonly uExposure = uniform(1.0);
  private readonly uContrast = uniform(0.0);
  private readonly uSaturation = uniform(0.0);
  private readonly uTemperature = uniform(0.0);
  private readonly uTint = uniform(0.0);
  private readonly uHighlightsWarmth = uniform(0.0);
  private readonly uShadowsCoolness = uniform(0.0);
  private readonly uVignette = uniform(0.0);
  private readonly uVignetteSoftness = uniform(0.55);

  // Volumetric 3D ray-marched height fog uniforms
  private readonly uCamWorldMatrix = uniform(new THREE.Matrix4());
  private readonly uCamProjInv = uniform(new THREE.Matrix4());
  private readonly uCamPos = uniform(new THREE.Vector3());
  private readonly uSunDir3D = uniform(new THREE.Vector3(0.45, 0.72, 0.42));
  private readonly uVolFogEnabled = uniform(0.0);
  private readonly uVolFogDensity = uniform(1.0);
  private readonly uVolFogHeight = uniform(2.2);
  private readonly uVolFogSoftness = uniform(8.5);
  private readonly uVolFogSharpness = uniform(0.3);
  private readonly uVolFogNoise = uniform(0.95);
  private readonly uVolFogPatchiness = uniform(0.45);
  private readonly uVolFogSpeed = uniform(0.75);
  private readonly uVolFogWind = uniform(0.45);
  private readonly uVolFogColor = uniform(new THREE.Color('#B8CDE0'));
  private readonly uVolFogInscatterColor = uniform(new THREE.Color('#FFE8BC'));

  // Reusable zero-GC math scratch vectors
  private readonly _sunDir = new THREE.Vector3();
  private readonly _sunWorld = new THREE.Vector3();
  private readonly _camForward = new THREE.Vector3();
  private readonly _projected = new THREE.Vector3();
  private readonly _drawingSize = new THREE.Vector2();
  private readonly _defaultFogCol = new THREE.Color('#B8CDE0');
  private readonly _defaultInscatterCol = new THREE.Color('#FFE8BC');

  constructor(
    renderer: WebGPURenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    width: number,
    height: number,
    isSoftwareGl: boolean
  ) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.isSoftwareGl = isSoftwareGl;
    this.width = Math.max(1, Math.floor(width));
    this.height = Math.max(1, Math.floor(height));
    this.lutDataTexture = createProceduralLut3DTexture(16);
  }

  private disposePipelineNodes(): void {
    if (this.sharpenPass) {
      this.sharpenPass.dispose();
      this.sharpenPass = null;
    }
    if (this.dofPass) {
      this.dofPass.dispose();
      this.dofPass = null;
    }
    if (this.sssPass) {
      this.sssPass.dispose();
      this.sssPass = null;
    }
    if (this.giBlurPass) {
      this.giBlurPass.dispose();
      this.giBlurPass = null;
    }
    if (this.ssgiPass) {
      this.ssgiPass.dispose();
      this.ssgiPass = null;
    }
    if (this.fsr1Pass) {
      this.fsr1Pass.dispose();
      this.fsr1Pass = null;
    }
    if (this.taauPass) {
      this.taauPass.dispose();
      this.taauPass = null;
    }
    if (this.traaPass) {
      this.traaPass.dispose();
      this.traaPass = null;
    }
    if (this.gtaoPass) {
      this.gtaoPass.dispose();
      this.gtaoPass = null;
    }
    if (this.ssrPass) {
      this.ssrPass.dispose();
      this.ssrPass = null;
    }
    if (this.bloomPass) {
      this.bloomPass.dispose();
      this.bloomPass = null;
    }
    if (this.scenePass) {
      this.scenePass.dispose();
      this.scenePass = null;
    }
    if (this.renderPipeline) {
      this.renderPipeline.dispose();
      this.renderPipeline = null;
    }
    this.bloomBuilt = false;
    this.ssrBuilt = false;
    this.gtaoBuilt = false;
    this.traaBuilt = false;
    this.taauBuilt = false;
    this.fsr1Built = false;
    this.ssgiBuilt = false;
    this.sssBuilt = false;
    this.dofBuilt = false;
    this.lutBuilt = false;
    this.sharpenBuilt = false;
    this.caBuilt = false;
    this.builtRenderScale = 1.0;
    this.builtSunLight = null;
  }

  private initPipeline(flags: PipelineBuiltFlags): void {
    const {
      enableBloom,
      enableSsr,
      enableGtao,
      enableTraa,
      enableTaau,
      enableFsr1,
      renderScale,
      enableSsgi,
      enableSss,
      enableDof,
      enableLut,
      enableSharpen,
      enableCa,
      sunLight,
    } = flags;
    this.disposePipelineNodes();

    const pipeline = new RenderPipeline(this.renderer);
    // Custom final TSL pass performs AgX / ACES Filmic + linear-to-sRGB + Color Grading cleanly
    pipeline.outputColorTransform = false;

    const scenePass = pass(this.scene, this.camera);
    if (renderScale < 0.999) {
      scenePass.setResolutionScale(renderScale);
    }
    const uSsrMaxRoughness = this.uSsrMaxRoughness;

    const needNormals = enableSsr || enableSsgi;
    const needVelocity = enableTraa || enableTaau;
    if (needNormals || needVelocity) {
      const mrtTargets: Record<string, any> = { output };
      if (needNormals) {
        mrtTargets.normal = normalView;
      }
      if (enableSsr) {
        mrtTargets.metalrough = vec2(metalness, roughness);
      }
      if (needVelocity) {
        mrtTargets.velocity = velocity;
      }
      scenePass.setMRT(mrt(mrtTargets));
    }

    const sceneColorTex = scenePass.getTextureNode('output');
    const sceneDepthTex = scenePass.getTextureNode('depth');

    let ssrPass: ReturnType<typeof ssr> | null = null;
    let scenePassMetalRough: ReturnType<typeof scenePass.getTextureNode> | null = null;
    const scenePassNormal = needNormals ? scenePass.getTextureNode('normal') : null;
    if (enableSsr) {
      scenePassMetalRough = scenePass.getTextureNode('metalrough');
      const pbrSurfaceMask = smoothstep(0.015, 0.05, scenePassMetalRough.g);
      const dielectricGloss = smoothstep(
        uSsrMaxRoughness,
        0.04,
        scenePassMetalRough.g
      )
        .mul(pbrSurfaceMask)
        .mul(0.55);
      const reflectWeight = max(scenePassMetalRough.r, dielectricGloss);

      ssrPass = ssr(
        sceneColorTex,
        sceneDepthTex,
        scenePassNormal as unknown as Parameters<typeof ssr>[2],
        {
          metalnessNode: reflectWeight,
          roughnessNode: scenePassMetalRough.g,
          stochastic: false,
          reflectNonMetals: true,
          camera: this.camera,
        }
      );
      ssrPass.resolutionScale = 0.5;
      ssrPass.maxDistance.value = 18;
      ssrPass.thickness.value = 0.25;
      ssrPass.quality.value = 0.45;
      ssrPass.intensity.value = 0.65;
    }

    // Opt-in Temporal Anti-Aliasing & Spatial Upscaling (TAAU > TRAA > FSR1 > native)
    let traaPass: TraaPassLike | null = null;
    let taauPass: ReturnType<typeof taau> | null = null;
    let fsr1Pass: ResizablePassLike | null = null;
    let beautyColorTex: ReturnType<typeof scenePass.getTextureNode> = sceneColorTex;
    if (enableTaau) {
      const sceneVelocityTex = scenePass.getTextureNode('velocity');
      taauPass = taau(sceneColorTex, sceneDepthTex, sceneVelocityTex, this.camera);
      beautyColorTex = taauPass.getTextureNode() as unknown as ReturnType<
        typeof scenePass.getTextureNode
      >;
    } else if (enableTraa) {
      const sceneVelocityTex = scenePass.getTextureNode('velocity');
      traaPass = traa(
        sceneColorTex,
        sceneDepthTex,
        sceneVelocityTex,
        this.camera
      ) as unknown as TraaPassLike;
      beautyColorTex = traaPass.getTextureNode() as unknown as ReturnType<
        typeof scenePass.getTextureNode
      >;
    } else if (enableFsr1) {
      const fsrRaw = fsr1(sceneColorTex, this.uSharpenAmount, false) as unknown as ResizablePassLike;
      fsr1Pass = fsrRaw;
      beautyColorTex = (fsrRaw.getTextureNode ? fsrRaw.getTextureNode() : fsrRaw) as unknown as ReturnType<
        typeof scenePass.getTextureNode
      >;
    }

    // Half-res Ground-Truth Ambient Occlusion
    let gtaoPass: ReturnType<typeof ao> | null = null;
    let gtaoTex: ReturnType<ReturnType<typeof ao>['getTextureNode']> | null = null;
    if (enableGtao) {
      gtaoPass = ao(
        sceneDepthTex,
        (scenePassNormal as unknown as Parameters<typeof ao>[1]) ?? null,
        this.camera
      );
      gtaoPass.resolutionScale = 0.35;
      gtaoPass.samples.value = 2;
      gtaoPass.radius.value = 0.85;
      gtaoPass.thickness.value = 1.0;
      gtaoPass.scale.value = 1.05;
      gtaoTex = gtaoPass.getTextureNode();
    }

    // Half-res Screen-Space Global Illumination (SSGI + bilateral blur)
    let ssgiPass: (ReturnType<typeof ssgi> & ResizablePassLike) | null = null;
    let giBlurPass: ResizablePassLike | null = null;
    let ssgiGiTex: any = null;
    let ssgiAoTex: any = null;
    if (enableSsgi) {
      const rawSsgi = ssgi(
        sceneColorTex,
        sceneDepthTex,
        scenePassNormal as unknown as Parameters<typeof ssgi>[2],
        this.camera as THREE.PerspectiveCamera
      );
      rawSsgi.resolutionScale = 0.5;
      rawSsgi.sliceCount.value = 1;
      rawSsgi.stepCount.value = 10;
      rawSsgi.useTemporalFiltering = enableTraa || enableTaau;
      const rawGiBlur = bilateralBlur(
        rawSsgi.getGINode() as unknown as Parameters<typeof bilateralBlur>[0],
        undefined,
        3,
        0.14
      ) as ReturnType<typeof bilateralBlur> & { resolutionScale?: number } & ResizablePassLike;
      rawGiBlur.resolutionScale = 0.5;
      ssgiPass = rawSsgi as unknown as ReturnType<typeof ssgi> & ResizablePassLike;
      giBlurPass = rawGiBlur as unknown as ResizablePassLike;
      ssgiGiTex = rawGiBlur.getTextureNode();
      ssgiAoTex = rawSsgi.getAONode();
    }

    // Half-res Screen-Space Contact Shadows (SSS + gentle boxBlur)
    let sssPass: ResizablePassLike | null = null;
    let sssSoftNode: any = null;
    if (enableSss && sunLight) {
      const rawSss = sss(sceneDepthTex, this.camera, sunLight);
      rawSss.resolutionScale = 0.5;
      rawSss.maxDistance.value = 0.48;
      rawSss.thickness.value = 0.025;
      rawSss.quality.value = 0.45;
      rawSss.shadowIntensity.value = 1.0;
      sssPass = rawSss as unknown as ResizablePassLike;
      sssSoftNode = boxBlur(rawSss.getTextureNode(), { size: int(1), separation: int(1) });
    }

    const bloomPass = enableBloom ? bloom(beautyColorTex, 0.48, 0.55, 0.72) : null;
    if (bloomPass) {
      // Quarter-res bloom mip chain cuts bloom GPU fillrate 4x while producing smoother glow
      (bloomPass as unknown as { _resolutionScale?: number })._resolutionScale = 0.25;
    }

    const uAspect = this.uAspect;
    const uTime = this.uTime;
    const uBaseExposure = this.uBaseExposure;
    const uBloomEnabled = this.uBloomEnabled;
    const uToneMappingMode = this.uToneMappingMode;
    const uGtaoStrength = this.uGtaoStrength;
    const uSsgiStrength = this.uSsgiStrength;
    const uSssStrength = this.uSssStrength;
    const uUnderwaterBlend = this.uUnderwaterBlend;
    const uUnderwaterDepth = this.uUnderwaterDepth;
    const uGodRaysEnabled = this.uGodRaysEnabled;
    const uGodRaysIntensity = this.uGodRaysIntensity;
    const uFlareEnabled = this.uFlareEnabled;
    const uFlareIntensity = this.uFlareIntensity;
    const uFlareGhosts = this.uFlareGhosts;
    const uFlareHalo = this.uFlareHalo;
    const uSunScreenPos = this.uSunScreenPos;
    const uSunVisibility = this.uSunVisibility;
    const uSunColor = this.uSunColor;
    const uGradeEnabled = this.uGradeEnabled;
    const uExposure = this.uExposure;
    const uContrast = this.uContrast;
    const uSaturation = this.uSaturation;
    const uTemperature = this.uTemperature;
    const uTint = this.uTint;
    const uHighlightsWarmth = this.uHighlightsWarmth;
    const uShadowsCoolness = this.uShadowsCoolness;
    const uVignette = this.uVignette;
    const uVignetteSoftness = this.uVignetteSoftness;
    const uCamWorldMatrix = this.uCamWorldMatrix;
    const uCamProjInv = this.uCamProjInv;
    const uCamPos = this.uCamPos;
    const uSunDir3D = this.uSunDir3D;
    const uVolFogEnabled = this.uVolFogEnabled;
    const uVolFogDensity = this.uVolFogDensity;
    const uVolFogHeight = this.uVolFogHeight;
    const uVolFogSoftness = this.uVolFogSoftness;
    const uVolFogSharpness = this.uVolFogSharpness;
    const uVolFogNoise = this.uVolFogNoise;
    const uVolFogPatchiness = this.uVolFogPatchiness;
    const uVolFogSpeed = this.uVolFogSpeed;
    const uVolFogWind = this.uVolFogWind;
    const uVolFogColor = this.uVolFogColor;
    const uVolFogInscatterColor = this.uVolFogInscatterColor;

    // Fast zero-hash organic dual-wave turbulence for volumetric height fog (silky painterly clouds, ~5x faster than value-noise hashes)
    const fastFogNoise = (p: any) => {
      const w1 = cos(p.x.mul(1.85).add(cos(p.y.mul(1.35).sub(p.x.mul(0.55))).mul(0.85)))
        .mul(cos(p.y.mul(1.55).sub(p.x.mul(0.72))));
      const w2 = cos(p.x.mul(3.4).sub(p.y.mul(2.8)).add(1.3));
      return clamp(float(0.5).add(w1.mul(0.32)).add(w2.mul(0.16)), float(0.0), float(1.0));
    };

    const ghostDisc = (uvA: any, posA: any, radius: number, sharpness: number) => {
      const d = length(uvA.sub(posA));
      const inner = Math.min(radius - 0.0005, Math.max(0.0001, radius * (1.0 - sharpness)));
      const core = float(1.0).sub(smoothstep(inner, radius, d));
      const rim = float(1.0)
        .sub(smoothstep(radius * 0.84, radius * 1.08, d))
        .mul(smoothstep(radius * 0.62, radius * 0.88, d));
      return core.mul(0.55).add(rim.mul(0.45));
    };

    const acesFilmicTsl = (cIn: any) => {
      const c = vec3(cIn).mul(0.6);
      const rIn = float(0.59719).mul(c.r).add(float(0.35458).mul(c.g)).add(float(0.04823).mul(c.b));
      const gIn = float(0.076).mul(c.r).add(float(0.90834).mul(c.g)).add(float(0.01566).mul(c.b));
      const bIn = float(0.0284).mul(c.r).add(float(0.13383).mul(c.g)).add(float(0.83777).mul(c.b));
      const v = vec3(rIn, gIn, bIn);

      const a = v.mul(v.add(0.0245786)).sub(0.000090537);
      const b = v.mul(v.mul(0.983729).add(0.432951)).add(0.238081);
      const o = a.div(b);

      const rOut = float(1.60475).mul(o.r).add(float(-0.53108).mul(o.g)).add(float(-0.07367).mul(o.b));
      const gOut = float(-0.10208).mul(o.r).add(float(1.10813).mul(o.g)).add(float(-0.00605).mul(o.b));
      const bOut = float(-0.00327).mul(o.r).add(float(-0.07276).mul(o.g)).add(float(1.07602).mul(o.b));
      return clamp(vec3(rOut, gOut, bOut), 0.0, 1.0);
    };

    // Troy Sobotka AgX Filmic tone mapper in pure TSL (creamy highlight roll-off, no neon sunset clipping)
    const agxToneMappingTsl = (cIn: any) => {
      const c = max(vec3(cIn), vec3(1e-6));
      // AgX inset matrix (Linear Rec.709 -> AgX log working space)
      const rIn = float(0.842479062253094).mul(c.r).add(float(0.0784335999999992).mul(c.g)).add(float(0.0792237451477643).mul(c.b));
      const gIn = float(0.0423282422610123).mul(c.r).add(float(0.878468636469772).mul(c.g)).add(float(0.0791661274605434).mul(c.b));
      const bIn = float(0.0423756549057051).mul(c.r).add(float(0.0784336).mul(c.g)).add(float(0.879142973793104).mul(c.b));
      const inset = max(vec3(rIn, gIn, bIn), vec3(1e-6));
      const ev = clamp(log2(inset), vec3(-12.47393), vec3(4.026069));
      const x = ev.sub(-12.47393).div(16.5);
      // 6th-order AgX default contrast approximation sigmoid
      const x2 = x.mul(x);
      const x4 = x2.mul(x2);
      const sig = x4
        .mul(x2)
        .mul(15.5)
        .sub(x4.mul(x).mul(40.14))
        .add(x4.mul(31.96))
        .sub(x2.mul(x).mul(6.868))
        .add(x2.mul(0.4298))
        .add(x.mul(0.1191))
        .sub(0.00232);
      // AgX outset matrix back to Linear Rec.709 (preserving rich stylized/realistic chroma)
      const rOut = float(1.19687900512017).mul(sig.r).add(float(-0.0980208811401368).mul(sig.g)).add(float(-0.0990297440797205).mul(sig.b));
      const gOut = float(-0.0528968517574562).mul(sig.r).add(float(1.15190312990417).mul(sig.g)).add(float(-0.0989611768448433).mul(sig.b));
      const bOut = float(-0.0529716355144438).mul(sig.r).add(float(-0.0980434501171241).mul(sig.g)).add(float(1.15107367264116).mul(sig.b));
      // Undo sRGB power inside AgX output so our downstream linearToSrgbTsl remains uniform
      return pow(clamp(vec3(rOut, gOut, bOut), 0.0, 1.0), vec3(2.2));
    };

    const linearToSrgbTsl = (c: any) => {
      const lo = c.mul(12.92);
      const hi = pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)).mul(1.055).sub(0.055);
      return mix(lo, hi, step(vec3(0.0031308), c));
    };

    const finalOutputNode = Fn(() => {
      const uvCoord = screenUV;
      const baseTexel = beautyColorTex.sample(uvCoord);
      const col = baseTexel.rgb.toVar();

      // 0a. Ground-Truth Ambient Occlusion + Screen-Space Contact Shadows + SSGI Indirect Bounce
      const centerDepth = sceneDepthTex.sample(uvCoord).r;
      const skyProtect = smoothstep(0.9992, 0.996, centerDepth);

      if (gtaoTex) {
        If(uGtaoStrength.greaterThan(0.001), () => {
          const stepUv = vec2(0.0022, 0.0028);
          const aoC = gtaoTex.sample(uvCoord).r;
          const ao1 = gtaoTex.sample(clamp(uvCoord.sub(stepUv), vec2(0.001), vec2(0.999))).r;
          const ao2 = gtaoTex.sample(clamp(uvCoord.add(stepUv), vec2(0.001), vec2(0.999))).r;
          const aoSmooth = clamp(aoC.mul(0.5).add(ao1.add(ao2).mul(0.25)), 0.0, 1.0);
          const aoFactor = mix(float(1.0), aoSmooth, clamp(uGtaoStrength, 0.0, 1.6).mul(skyProtect));
          const aoTint = mix(vec3(0.76, 0.82, 0.94), vec3(1.0), aoFactor);
          col.mulAssign(mix(vec3(aoFactor), aoTint.mul(aoFactor), 0.35));
        });
      }

      if (sssSoftNode) {
        If(uSssStrength.greaterThan(0.001), () => {
          const rawSss = sssSoftNode.r;
          const contactShadow = select(
            rawSss.greaterThanEqual(0.0),
            clamp(rawSss, float(0.0), float(1.0)),
            float(1.0)
          );
          const csFactor = mix(float(1.0), contactShadow, clamp(uSssStrength, 0.0, 1.0).mul(skyProtect));
          col.mulAssign(mix(vec3(0.74, 0.78, 0.86), vec3(1.0), csFactor));
        });
      }

      if (ssgiGiTex && ssgiAoTex) {
        If(uSsgiStrength.greaterThan(0.001), () => {
          const giCol = max(vec3(0.0), ssgiGiTex.sample(uvCoord).rgb);
          const giAo = clamp(ssgiAoTex.sample(uvCoord).r, float(0.25), float(1.0));
          col.mulAssign(mix(float(1.0), giAo, clamp(uSsgiStrength.mul(0.45), 0.0, 0.65).mul(skyProtect)));
          col.addAssign(min(giCol, vec3(2.2)).mul(uSsgiStrength).mul(0.62).mul(skyProtect));
        });
      }

      // 0b. Optional r187 Screen-Space Reflections blended in linear HDR space (ignore unlit roughness=0 surfaces like grass/sky)
      if (ssrPass && scenePassMetalRough) {
        const mr = scenePassMetalRough.sample(uvCoord);
        const pbrValid = smoothstep(0.015, 0.05, mr.g);
        const surfMask = max(mr.r, smoothstep(uSsrMaxRoughness, 0.04, mr.g).mul(pbrValid));
        col.addAssign(min(ssrPass.rgb, vec3(1.6)).mul(surfMask));
      }

      // 0c. True 3D Screen-Space Ray-Marched Volumetric Height Fog (analytic slab-clipped 3-step march in full resolution)
      If(uVolFogEnabled.greaterThan(0.5).and(uVolFogDensity.greaterThan(0.005)), () => {
        const cDepth = sceneDepthTex.sample(uvCoord).r;
        const isSky = isBackgroundDepth(cDepth);
        const midView = getViewPosition(uvCoord, float(0.5), uCamProjInv);
        const midWorld = uCamWorldMatrix.mul(vec4(midView, 1.0)).xyz;
        const rayDir = normalize(midWorld.sub(uCamPos));

        const spread = max(float(1.2), uVolFogSoftness);
        const maxFogCeiling = uVolFogHeight.add(spread.mul(1.65)).add(2.5);

        const clampedDepth = select(isSky, float(0.5), cDepth);
        const hitView = getViewPosition(uvCoord, clampedDepth, uCamProjInv);
        const hitWorld = uCamWorldMatrix.mul(vec4(hitView, 1.0)).xyz;
        const hitDist = length(hitWorld.sub(uCamPos));
        const maxMarchDist = select(isSky, float(125.0), min(hitDist, float(125.0)));

        const skyZenithFade = select(
          isSky,
          float(1.0).sub(smoothstep(float(0.04), float(0.42), max(float(0.0), rayDir.y))),
          float(1.0)
        );

        // Analytically clip the ray to y <= maxFogCeiling so upper sky & high-altitude rays skip the loop entirely
        const camAboveFog = uCamPos.y.greaterThan(maxFogCeiling);
        const headingDown = rayDir.y.lessThan(float(-0.001));
        const headingUp = rayDir.y.greaterThan(float(0.001));
        const tHitCeiling = maxFogCeiling.sub(uCamPos.y).div(select(abs(rayDir.y).greaterThan(0.001), rayDir.y, float(0.001)));

        const tStart = select(
          camAboveFog,
          select(headingDown, max(float(0.0), tHitCeiling), float(9999.0)),
          float(0.0)
        );
        const tEnd = select(
          camAboveFog,
          maxMarchDist,
          select(headingUp, min(maxMarchDist, max(float(0.0), tHitCeiling)), maxMarchDist)
        );
        const slabLen = tEnd.sub(tStart);

        If(slabLen.greaterThan(0.35).and(skyZenithFade.greaterThan(0.005)), () => {
          // Gentle centered jitter (0.38..0.62) eliminates banding without visible stipple or halftone dots
          const jitter = float(0.38).add(interleavedGradientNoise(screenCoordinate.xy).mul(0.24));
          const marchSteps = float(3.0);
          const stepLen = slabLen.div(marchSteps);

          const windSpeed = float(0.45).add(uVolFogWind.mul(0.65));
          const driftPhase = uTime.mul(uVolFogSpeed).mul(windSpeed);
          const driftW1 = vec2(0.72, 0.34).mul(driftPhase);

          const sharp = clamp(uVolFogSharpness, 0.0, 1.0);
          const bandHalf = mix(float(0.50), float(0.13), sharp);
          const patchActive = smoothstep(float(0.0), float(0.08), uVolFogPatchiness);
          const patchCut = uVolFogPatchiness.mul(0.58);
          const patchEdge = mix(float(0.28), float(0.09), sharp);

          const cosTheta = dot(rayDir, uSunDir3D);
          const mie = pow(max(float(0.0001), cosTheta.mul(0.5).add(0.5)), float(4.5))
            .mul(0.85)
            .add(0.15);
          const stepScatterCol = mix(uVolFogColor, uVolFogInscatterColor, mie.mul(0.68));

          const transmittance = float(1.0).toVar();
          const fogAccum = vec3(0.0).toVar();

          Loop({ start: int(0), end: int(3), type: 'int', condition: '<' }, ({ i }) => {
            const stepDist = tStart.add(float(i).add(jitter).mul(stepLen));
            const samplePos = uCamPos.add(rayDir.mul(stepDist));

            const uvMacro = vec2(samplePos.x, samplePos.z)
              .mul(0.042)
              .add(vec2(samplePos.y.mul(0.075), samplePos.y.negate().mul(0.052)))
              .sub(driftW1.mul(0.062));
            const fbm = fastFogNoise(uvMacro);

            const ceilingWave = fbm
              .sub(0.5)
              .mul(uVolFogNoise)
              .mul(max(float(2.4), spread.mul(0.95)));
            const relY = samplePos.y.sub(uVolFogHeight.add(ceilingWave));
            const halfSpread = spread.mul(0.55);
            const hNorm = relY.add(halfSpread).div(max(float(1.0), spread.mul(1.1)));
            const noisePerturb = fbm.sub(0.5).mul(0.48).mul(uVolFogNoise);
            const perturbedH = clamp(hNorm.sub(noisePerturb), float(-0.5), float(1.5));

            const rawHeightMask = float(1.0).sub(
              smoothstep(float(0.5).sub(bandHalf), float(0.5).add(bandHalf), perturbedH)
            );
            const softPow = pow(max(float(0.0001), rawHeightMask), float(1.45));
            const blurCurve = mix(softPow, rawHeightMask, sharp);
            const wispErode = smoothstep(
              mix(float(0.02), float(0.32), sharp),
              mix(float(0.45), float(0.68), sharp),
              fbm
            );
            const edgeDetail = mix(wispErode, float(1.0), smoothstep(float(0.24), float(0.76), blurCurve));

            const rawPatchMask = smoothstep(patchCut.sub(patchEdge), patchCut.add(0.26), fbm);
            const patchMask = mix(float(1.0), rawPatchMask, patchActive);

            const nearFade = smoothstep(float(1.2), float(6.5), stepDist);
            const farFade = float(1.0).sub(smoothstep(float(80.0), float(125.0), stepDist));

            const stepDensity = blurCurve
              .mul(edgeDetail)
              .mul(patchMask)
              .mul(nearFade)
              .mul(farFade)
              .mul(skyZenithFade);

            const sigma = stepDensity.mul(uVolFogDensity).mul(0.052);
            const stepTrans = exp(sigma.mul(stepLen).negate());

            fogAccum.addAssign(stepScatterCol.mul(transmittance).mul(float(1.0).sub(stepTrans)));
            transmittance.mulAssign(stepTrans);
          });

          col.assign(col.mul(transmittance).add(fogAccum));
        });

        // Subtle painterly Rayleigh blue aerial perspective: gently lowers contrast on far mountains
        // while keeping craggy rock crevices, strata, snow ribs, and distant alpine trees clearly readable
        If(isSky.not(), () => {
          const midLayerHaze = smoothstep(float(78.0), float(220.0), hitDist).mul(0.11);
          const farLayerHaze = smoothstep(float(185.0), float(460.0), hitDist).mul(0.19);
          const ridgeBand = smoothstep(float(-2.0), float(34.0), hitWorld.y);
          const blueHazeTone = mix(
            vec3(0.36, 0.54, 0.8),
            mix(uVolFogColor, vec3(0.46, 0.66, 0.88), 0.68),
            ridgeBand
          );
          const totalBlueHaze = clamp(midLayerHaze.add(farLayerHaze), 0.0, 0.28);
          col.assign(mix(col, blueHazeTone, totalBlueHaze));
        });
      });

      // 0c-2. Underwater camera immersion post: Beer-Lambert absorption, Snell's window & god-ray scatter
      If(uUnderwaterBlend.greaterThan(0.001), () => {
        const uwView = getViewPosition(uvCoord, select(isBackgroundDepth(centerDepth), float(0.92), centerDepth), uCamProjInv);
        const uwDist = clamp(length(uwView), float(0.2), float(48.0));
        const absCoeff = vec3(0.28, 0.085, 0.045);
        const uwTrans = exp(absCoeff.mul(uwDist.negate()));
        const deepWaterScatter = mix(vec3(0.02, 0.24, 0.34), vec3(0.01, 0.11, 0.22), clamp(uUnderwaterDepth.mul(0.14), 0.0, 1.0));
        const causticWave = sin(uvCoord.x.mul(18.0).add(uTime.mul(1.7)))
          .mul(cos(uvCoord.y.mul(14.0).sub(uTime.mul(1.3))))
          .mul(0.5)
          .add(0.5);
        const snellWindow = float(1.0).sub(smoothstep(0.18, 0.72, uvCoord.y)).mul(0.24);
        const uwCol = col.mul(uwTrans).add(deepWaterScatter.mul(float(1.0).sub(uwTrans)))
          .add(vec3(0.16, 0.48, 0.56).mul(causticWave.mul(0.09).add(snellWindow)));
        col.assign(mix(col, uwCol, clamp(uUnderwaterBlend, 0.0, 1.0)));
      });

      // 0d. Depth-Occluded Volumetric Sun Shafts (6-tap gentle-dithered radial scatter toward sun)
      If(uGodRaysEnabled.greaterThan(0.5).and(uGodRaysIntensity.greaterThan(0.001)).and(uSunVisibility.greaterThan(0.005)), () => {
        const toSun = uSunScreenPos.sub(uvCoord);
        const aspectVec = vec2(uAspect, 1.0);
        const sunDist = length(toSun.mul(aspectVec));
        const jitter = interleavedGradientNoise(screenCoordinate.xy).mul(0.12);
        const shaftAccum = float(0.0).toVar();
        const decay = float(1.0).toVar();
        Loop({ start: int(0), end: int(6), type: 'int', condition: '<' }, ({ i }) => {
          const t = float(i).add(0.44).add(jitter).div(6.0).mul(0.82);
          const sampleUv = clamp(uvCoord.add(toSun.mul(t)), vec2(0.002), vec2(0.998));
          const dSample = sceneDepthTex.sample(sampleUv).r;
          const skyMask = smoothstep(0.993, 0.9992, dSample);
          shaftAccum.addAssign(skyMask.mul(decay));
          decay.mulAssign(0.78);
        });
        const radialFalloff = exp(sunDist.mul(-1.85)).mul(float(1.0).sub(smoothstep(0.82, 1.45, sunDist)));
        const godRayEnergy = shaftAccum.div(3.1).mul(radialFalloff).mul(uSunVisibility).mul(uGodRaysIntensity);
        col.addAssign(uSunColor.mul(godRayEnergy).mul(0.58));
      });

      // Add optional Bloom contribution in linear HDR space (only wired when Bloom is enabled)
      if (bloomPass) {
        If(uBloomEnabled.greaterThan(0.5), () => {
          col.addAssign(bloomPass.rgb);
        });
      }

      // 1. Optical sun lens flare + horizontal anamorphic highlight streak in linear HDR
      If(uFlareEnabled.greaterThan(0.5).and(uFlareIntensity.greaterThan(0.001)), () => {
        If(uSunVisibility.greaterThan(0.001), () => {
          const aspectScale = vec2(uAspect, 1.0);
          const uvA = uvCoord.sub(0.5).mul(aspectScale);
          const sunA = uSunScreenPos.sub(0.5).mul(aspectScale);
          const diff = uvA.sub(sunA);
          const dist = length(diff);
          const angle = atan(diff.y, diff.x);

          const flare = vec3(0.0).toVar();
          const core = exp(dist.mul(-7.5)).mul(0.72).add(exp(dist.mul(-2.4)).mul(0.28));
          const rot = uTime.mul(0.04);
          const rays6 = pow(max(0.0, cos(angle.add(rot).mul(6.0)).mul(0.5).add(0.5)), 10.0);
          const rays12 = pow(
            max(0.0, cos(angle.sub(rot.mul(0.6)).mul(12.0).add(0.5)).mul(0.5).add(0.5)),
            16.0
          );
          const rayFalloff = exp(dist.mul(-3.1));
          const starburst = rays6.mul(0.68).add(rays12.mul(0.38)).mul(rayFalloff);
          flare.addAssign(uSunColor.mul(core.add(starburst.mul(0.95))));

          const streakY = exp(abs(diff.y).mul(-28.0));
          const streakX = exp(abs(diff.x).mul(-1.55));
          const streakTint = mix(uSunColor, vec3(0.72, 0.88, 1.0), 0.35);
          flare.addAssign(streakTint.mul(streakY).mul(streakX).mul(float(0.45).add(uFlareHalo.mul(0.75))));

          If(uFlareGhosts.greaterThan(0.001), () => {
            const axis = sunA.negate();
            const ghosts = vec3(0.0).toVar();

            const g1 = mix(sunA, axis, 0.32);
            ghosts.addAssign(vec3(1.0, 0.78, 0.48).mul(ghostDisc(uvA, g1, 0.11, 0.45)).mul(0.22));

            const g2 = mix(sunA, axis, 0.58);
            const chDir = normalize(axis.sub(sunA).add(vec2(0.0001, 0.0001)));
            const g2r = ghostDisc(uvA, g2.add(chDir.mul(0.012)), 0.075, 0.5);
            const g2g = ghostDisc(uvA, g2, 0.075, 0.5);
            const g2b = ghostDisc(uvA, g2.sub(chDir.mul(0.012)), 0.075, 0.5);
            ghosts.addAssign(vec3(g2r.mul(0.85), g2g, g2b.mul(1.15)).mul(0.24));

            const g3 = mix(sunA, axis, 0.86);
            ghosts.addAssign(vec3(0.45, 0.92, 0.88).mul(ghostDisc(uvA, g3, 0.048, 0.65)).mul(0.32));

            const g4 = mix(sunA, axis, 1.18);
            ghosts.addAssign(vec3(1.0, 0.62, 0.74).mul(ghostDisc(uvA, g4, 0.145, 0.35)).mul(0.18));

            const g5 = mix(sunA, axis, 1.48);
            ghosts.addAssign(vec3(0.58, 0.72, 1.0).mul(ghostDisc(uvA, g5, 0.095, 0.4)).mul(0.22));

            flare.addAssign(ghosts.mul(uSunColor).mul(uFlareGhosts));
          });

          If(uFlareHalo.greaterThan(0.001), () => {
            const haloCenter = sunA.mul(-0.68);
            const hDiff = uvA.sub(haloCenter);
            const hDist = length(hDiff);
            const rRing = exp(pow(hDist.sub(0.34).mul(16.0), 2.0).negate());
            const gRing = exp(pow(hDist.sub(0.325).mul(16.0), 2.0).negate());
            const bRing = exp(pow(hDist.sub(0.31).mul(16.0), 2.0).negate());
            const rainbowHalo = vec3(rRing.mul(1.05), gRing.mul(0.96), bRing.mul(1.12));
            const haloArc = float(0.55).add(
              float(0.45).mul(cos(atan(hDiff.y, hDiff.x).sub(atan(sunA.y, sunA.x))))
            );
            flare.addAssign(rainbowHalo.mul(haloArc).mul(0.18).mul(uFlareHalo));
          });

          col.addAssign(flare.mul(uSunVisibility).mul(uFlareIntensity));

          // Horizontal anamorphic highlight streak (only evaluated when sun is visible, 5 weighted taps)
          const streakAccum = vec3(0.0).toVar();
          const totalW = float(0.0).toVar();
          const texelX = float(0.011 * 2.2);
          Loop({ start: int(-2), end: int(3), type: 'int', condition: '<' }, ({ i }) => {
            const fi = float(i);
            const w = exp(abs(fi).mul(-0.52));
            const sampleUv = clamp(uvCoord.add(vec2(fi.mul(texelX), 0.0)), vec2(0.001), vec2(0.999));
            const s = beautyColorTex.sample(sampleUv).rgb;
            const lum = dot(s, vec3(0.2126, 0.7152, 0.0722));
            const bright = max(s.sub(vec3(0.78)), vec3(0.0)).mul(smoothstep(0.65, 1.25, lum));
            streakAccum.addAssign(bright.mul(w));
            totalW.addAssign(w);
          });
          const glintTint = mix(uSunColor, vec3(0.76, 0.9, 1.0), 0.38);
          col.addAssign(
            streakAccum
              .div(max(0.001, totalW))
              .mul(glintTint)
              .mul(float(0.28).add(uFlareHalo.mul(0.45)))
              .mul(uFlareIntensity)
              .mul(uSunVisibility)
          );
        });
      });

      // 2. Exposure + AgX (default) or ACES Filmic tone mapping (branch-gated so only ONE curve evaluates per pixel!)
      const expMult = uBaseExposure.mul(select(uGradeEnabled.greaterThan(0.5), uExposure, float(1.0)));
      col.mulAssign(expMult);
      If(uToneMappingMode.greaterThan(0.5), () => {
        col.assign(agxToneMappingTsl(col));
      }).Else(() => {
        col.assign(acesFilmicTsl(col));
      });

      // 3. Linear -> sRGB encoding
      col.assign(linearToSrgbTsl(col));

      // 4. Painterly Perceptual sRGB Color Grading (using AgX + split-tone grade pass)
      If(uGradeEnabled.greaterThan(0.5), () => {
        const wb = vec3(
          float(1.0).add(uTemperature.mul(0.22)).add(uTint.mul(0.12)),
          float(1.0).add(uTemperature.mul(0.03)).sub(uTint.mul(0.14)),
          float(1.0).sub(uTemperature.mul(0.24)).add(uTint.mul(0.12))
        );
        col.assign(clamp(col.mul(wb), 0.0, 1.0));

        // Soft painterly S-curve contrast that preserves velvety shadow detail and creamy AgX highlights
        const cFactor = float(1.0).add(uContrast.mul(1.15));
        const contrasted = clamp(col.sub(0.5).mul(cFactor).add(0.5), 0.0, 1.0);
        const softS = contrasted.mul(contrasted).mul(vec3(3.0).sub(contrasted.mul(2.0)));
        col.assign(mix(contrasted, softS, 0.22));

        const luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
        // Vibrance-weighted painterly saturation boost (enriches midtone foliage & sky without clipping skin/highlights)
        const maxCh = max(col.r, max(col.g, col.b));
        const minCh = min(col.r, min(col.g, col.b));
        const chroma = maxCh.sub(minCh);
        const vibranceWeight = float(1.0).add(float(1.0).sub(chroma).mul(0.24));
        col.assign(clamp(mix(vec3(luma, luma, luma), col, float(1.0).add(uSaturation.mul(vibranceWeight))), 0.0, 1.0));

        const shadowMask = float(1.0).sub(smoothstep(0.0, 0.58, luma));
        const midMask = smoothstep(0.18, 0.52, luma).mul(float(1.0).sub(smoothstep(0.52, 0.88, luma)));
        const highlightMask = smoothstep(0.42, 1.0, luma);
        // Cool cerulean-indigo shadow lift + golden-ochre sunlit highlights
        const shadowShift = vec3(-0.14, 0.03, 0.24).mul(uShadowsCoolness);
        const midPainterlyShift = vec3(0.02, 0.025, -0.01).mul(uHighlightsWarmth.mul(0.45));
        const highlightShift = vec3(0.22, 0.11, -0.14).mul(uHighlightsWarmth);
        col.assign(
          clamp(
            col
              .add(shadowShift.mul(shadowMask))
              .add(midPainterlyShift.mul(midMask))
              .add(highlightShift.mul(highlightMask)),
            0.0,
            1.0
          )
        );
      });

      // 5. Independent Cinematic Vignette
      If(uVignette.greaterThan(0.001), () => {
        const vPos = uvCoord.sub(0.5).mul(vec2(uAspect.min(1.48), 1.0));
        const vDist = dot(vPos, vPos);
        const soft = clamp(uVignetteSoftness, 0.1, 1.0);
        const innerEdge = mix(0.26, 0.08, soft);
        const outerEdge = mix(0.64, 1.02, soft);
        const vig = float(1.0).sub(smoothstep(innerEdge, outerEdge, vDist).mul(uVignette).mul(0.86));
        col.mulAssign(clamp(vig, 0.06, 1.0));
      });

      return vec4(col, baseTexel.a);
    })();

    let postNode: any = finalOutputNode;
    const dofPass: ResizablePassLike | null = null;

    if (enableLut) {
      postNode = lut3D(postNode, texture3D(this.lutDataTexture), 16, this.uLutIntensity);
    }

    let sharpenPass: ReturnType<typeof sharpen> | null = null;
    if (enableSharpen && !enableFsr1) {
      sharpenPass = sharpen(postNode, this.uSharpenAmount, false);
      postNode = sharpenPass.getTextureNode();
    }

    if (enableCa) {
      postNode = chromaticAberration(postNode, this.uCaStrength, vec2(0.5, 0.5), float(1.1));
    }

    pipeline.outputNode = postNode;
    this.renderPipeline = pipeline;
    this.scenePass = scenePass;
    this.bloomPass = bloomPass;
    this.ssrPass = ssrPass;
    this.gtaoPass = gtaoPass;
    this.traaPass = traaPass;
    this.taauPass = taauPass;
    this.fsr1Pass = fsr1Pass;
    this.ssgiPass = ssgiPass;
    this.giBlurPass = giBlurPass;
    this.sssPass = sssPass;
    this.dofPass = dofPass;
    this.sharpenPass = sharpenPass;

    this.bloomBuilt = enableBloom;
    this.ssrBuilt = enableSsr;
    this.gtaoBuilt = enableGtao;
    this.traaBuilt = enableTraa;
    this.taauBuilt = enableTaau;
    this.fsr1Built = enableFsr1;
    this.ssgiBuilt = enableSsgi;
    this.sssBuilt = enableSss && Boolean(sunLight);
    this.dofBuilt = enableDof;
    this.lutBuilt = enableLut;
    this.sharpenBuilt = enableSharpen;
    this.caBuilt = enableCa;
    this.builtRenderScale = renderScale;
    this.builtSunLight = sunLight;

    const pr = this.renderer.getPixelRatio();
    const scaledW = Math.max(1, Math.floor(this.width * pr));
    const scaledH = Math.max(1, Math.floor(this.height * pr));
    const rt = (this.scenePass as unknown as { renderTarget?: THREE.RenderTarget }).renderTarget;
    if (rt) rt.samples = 0;
    this.scenePass.setSize(scaledW, scaledH);
    this.ssrPass?.setSize(scaledW, scaledH);
    this.gtaoPass?.setSize(scaledW, scaledH);
    this.traaPass?.setSize(scaledW, scaledH);
    this.taauPass?.setSize(scaledW, scaledH);
    this.fsr1Pass?.setSize(scaledW, scaledH);
    this.ssgiPass?.setSize(scaledW, scaledH);
    this.giBlurPass?.setSize(scaledW, scaledH);
    this.sssPass?.setSize(scaledW, scaledH);
    this.sharpenPass?.setSize(scaledW, scaledH);
    this.lastAppliedScaledW = scaledW;
    this.lastAppliedScaledH = scaledH;
  }

  public isPrecompiling(): boolean {
    return this.activeCompileCount > 0;
  }

  private applyPassTargetSize(w: number, h: number): void {
    this.width = Math.max(1, Math.floor(w));
    this.height = Math.max(1, Math.floor(h));
    const pr = this.renderer.getPixelRatio();
    const scaledW = Math.max(1, Math.floor(this.width * pr));
    const scaledH = Math.max(1, Math.floor(this.height * pr));
    if (scaledW === this.lastAppliedScaledW && scaledH === this.lastAppliedScaledH) {
      return;
    }
    this.lastAppliedScaledW = scaledW;
    this.lastAppliedScaledH = scaledH;
    this.scenePass?.setSize(scaledW, scaledH);
    this.ssrPass?.setSize(scaledW, scaledH);
    this.gtaoPass?.setSize(scaledW, scaledH);
    this.traaPass?.setSize(scaledW, scaledH);
    this.taauPass?.setSize(scaledW, scaledH);
    this.fsr1Pass?.setSize(scaledW, scaledH);
    this.ssgiPass?.setSize(scaledW, scaledH);
    this.giBlurPass?.setSize(scaledW, scaledH);
    this.sssPass?.setSize(scaledW, scaledH);
    this.dofPass?.setSize(scaledW, scaledH);
    this.sharpenPass?.setSize(scaledW, scaledH);
  }

  public setSize(width: number, height: number): void {
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    // Never dispose RenderTarget/depthTexture mid-compileAsync while WebGPU pipelines are queued
    if (this.activeCompileCount > 0) {
      this.pendingResize = { width: w, height: h };
      return;
    }
    this.applyPassTargetSize(w, h);
  }

  private supportsSsgi(): boolean {
    const r = this.renderer as unknown as {
      backend?: { isWebGPUBackend?: boolean };
      hasFeature?: (f: string) => boolean;
    };
    if (r.backend?.isWebGPUBackend) {
      return typeof r.hasFeature === 'function' ? Boolean(r.hasFeature('rg11b10ufloat-renderable')) : false;
    }
    return false;
  }

  private resolveFlags(
    config?: PostProcessingConfig,
    volumetricFog?: VolumetricFogRenderConfig,
    sunLight?: THREE.DirectionalLight
  ): {
    cfg: ReturnType<typeof resolvePostProcessingConfig>;
    masterPostOn: boolean;
    bloomRequested: boolean;
    vignetteOn: boolean;
    ssrRequested: boolean;
    gtaoRequested: boolean;
    traaRequested: boolean;
    taauRequested: boolean;
    fsr1Requested: boolean;
    renderScale: number;
    ssgiRequested: boolean;
    sssRequested: boolean;
    dofRequested: boolean;
    lutRequested: boolean;
    sharpenRequested: boolean;
    caRequested: boolean;
    godRaysOn: boolean;
    volFogOn: boolean;
    anyEffectActive: boolean;
    sunLight: THREE.DirectionalLight | null;
  } {
    const cfg = resolvePostProcessingConfig(config);
    const isIOS = isIOSDevice();
    // On iOS Safari/WebKit, offscreen HDR RenderPipeline passes (scenePass + depth + 5-mip Bloom chain + ray-marched fog)
    // consume >150MB of GPU memory and trigger Jetsam tab crashes on large open-world scenes.
    // Bypassing the offscreen pipeline renders directly to the swapchain with native AgX tone mapping & scene fog.
    const masterPostOn = !isIOS && Boolean(cfg.enabled);
    const bloomRequested = masterPostOn && Boolean(cfg.bloomEnabled) && cfg.bloomIntensity > 0.001;
    const vignetteOn = masterPostOn && (cfg.vignetteEnabled ?? true) && cfg.vignette > 0.001;
    const ssrRequested =
      masterPostOn &&
      !isIOS &&
      !this.ssrFailed &&
      !PostProcessingPipeline.ssrGloballyUnsupported &&
      Boolean(cfg.ssrEnabled) &&
      (cfg.ssrIntensity ?? 0.65) > 0.001;
    const gtaoRequested =
      masterPostOn &&
      !isIOS &&
      !this.gtaoFailed &&
      !PostProcessingPipeline.gtaoGloballyUnsupported &&
      Boolean(cfg.gtaoEnabled) &&
      (cfg.gtaoIntensity ?? 0.72) > 0.001;

    // Phase 3 (3D LUT, RCAS Sharpen, Chromatic Aberration) active at native 1.0 resolution.
    // Phase 4 passes (SSGI, SSS Contact Shadows, FSR1/TAAU upscaling) and DoF are disabled:
    // - SSGI requires normalView MRT + rg11b10ufloat-renderable targets which exceed WebGPU inter-stage / MRT limits on multi-layer terrain & tree shaders.
    // - SSS Contact Shadows triggered a synchronous 2.7s Frame-1 pipeline rebuild when sunLight attached after precompileAsync.
    // - FSR1/TAAU scenePass.setResolutionScale(<1.0) conflicts with viewportSharedTexture water refraction and drops opaque terrain/tree draws.
    void cfg.dofEnabled;
    void cfg.upscaleMode;
    void cfg.ssgiEnabled;
    void cfg.contactShadowsEnabled;
    void sunLight;
    const taauRequested = false;
    const fsr1Requested = false;
    const ssgiRequested = false;
    const traaRequested =
      masterPostOn &&
      !isIOS &&
      !this.traaFailed &&
      !PostProcessingPipeline.traaGloballyUnsupported &&
      !ssrRequested &&
      Boolean(cfg.traaEnabled);
    const renderScale = 1.0;
    const resolvedSunLight: THREE.DirectionalLight | null = null;
    const sssRequested = false;
    const dofRequested = false;
    const lutRequested =
      masterPostOn &&
      !isIOS &&
      !this.lutFailed &&
      !PostProcessingPipeline.lutGloballyUnsupported &&
      Boolean(cfg.lutEnabled) &&
      (cfg.lutIntensity ?? 0.38) > 0.001;
    const sharpenRequested =
      masterPostOn &&
      !isIOS &&
      !this.sharpenFailed &&
      !PostProcessingPipeline.sharpenGloballyUnsupported &&
      Boolean(cfg.sharpenEnabled) &&
      (cfg.sharpenStrength ?? 0.38) > 0.01;
    const caRequested =
      masterPostOn &&
      !isIOS &&
      !this.caFailed &&
      !PostProcessingPipeline.caGloballyUnsupported &&
      Boolean(cfg.chromaticAberrationEnabled) &&
      (cfg.chromaticAberrationIntensity ?? 0.08) > 0.001;

    const godRaysOn =
      masterPostOn && Boolean(cfg.godRaysEnabled) && (cfg.godRaysIntensity ?? 0.52) > 0.001;
    const volFogOn =
      !isIOS &&
      (volumetricFog?.enabled ?? cfg.volumetricFogEnabled ?? true) &&
      (volumetricFog?.density ?? cfg.volumetricFogDensity ?? 1.0) > 0.005;
    const anyEffectActive =
      !isIOS &&
      (volFogOn ||
        (masterPostOn &&
          (bloomRequested ||
            cfg.lensFlareEnabled ||
            cfg.colorGradingEnabled ||
            vignetteOn ||
            ssrRequested ||
            gtaoRequested ||
            traaRequested ||
            taauRequested ||
            fsr1Requested ||
            ssgiRequested ||
            sssRequested ||
            dofRequested ||
            lutRequested ||
            sharpenRequested ||
            caRequested ||
            godRaysOn)));
    return {
      cfg,
      masterPostOn,
      bloomRequested,
      vignetteOn,
      ssrRequested,
      gtaoRequested,
      traaRequested,
      taauRequested,
      fsr1Requested,
      renderScale,
      ssgiRequested,
      sssRequested,
      dofRequested,
      lutRequested,
      sharpenRequested,
      caRequested,
      godRaysOn,
      volFogOn,
      anyEffectActive,
      sunLight: resolvedSunLight,
    };
  }

  private markAdvancedPassFailed(flags: PipelineBuiltFlags): void {
    if (flags.enableSsr) {
      this.ssrFailed = true;
      PostProcessingPipeline.ssrGloballyUnsupported = true;
    }
    if (flags.enableGtao) {
      this.gtaoFailed = true;
      PostProcessingPipeline.gtaoGloballyUnsupported = true;
    }
    if (flags.enableTraa) {
      this.traaFailed = true;
      PostProcessingPipeline.traaGloballyUnsupported = true;
    }
    if (flags.enableTaau) {
      this.taauFailed = true;
      PostProcessingPipeline.taauGloballyUnsupported = true;
    }
    if (flags.enableFsr1) {
      this.fsr1Failed = true;
      PostProcessingPipeline.fsr1GloballyUnsupported = true;
    }
    if (flags.enableSsgi) {
      this.ssgiFailed = true;
      PostProcessingPipeline.ssgiGloballyUnsupported = true;
    }
    if (flags.enableSss) {
      this.sssFailed = true;
      PostProcessingPipeline.sssGloballyUnsupported = true;
    }
    if (flags.enableDof) {
      this.dofFailed = true;
      PostProcessingPipeline.dofGloballyUnsupported = true;
    }
    if (flags.enableLut) {
      this.lutFailed = true;
      PostProcessingPipeline.lutGloballyUnsupported = true;
    }
    if (flags.enableSharpen) {
      this.sharpenFailed = true;
      PostProcessingPipeline.sharpenGloballyUnsupported = true;
    }
    if (flags.enableCa) {
      this.caFailed = true;
      PostProcessingPipeline.caGloballyUnsupported = true;
    }
  }

  private ensurePipeline(flags: PipelineBuiltFlags): void {
    const scaleChanged = Math.abs(flags.renderScale - this.builtRenderScale) > 0.015;
    const sunChanged = flags.enableSss && flags.sunLight !== this.builtSunLight;
    if (
      !this.renderPipeline ||
      flags.enableBloom !== this.bloomBuilt ||
      flags.enableSsr !== this.ssrBuilt ||
      flags.enableGtao !== this.gtaoBuilt ||
      flags.enableTraa !== this.traaBuilt ||
      flags.enableTaau !== this.taauBuilt ||
      flags.enableFsr1 !== this.fsr1Built ||
      scaleChanged ||
      flags.enableSsgi !== this.ssgiBuilt ||
      flags.enableSss !== this.sssBuilt ||
      sunChanged ||
      flags.enableDof !== this.dofBuilt ||
      flags.enableLut !== this.lutBuilt ||
      flags.enableSharpen !== this.sharpenBuilt ||
      flags.enableCa !== this.caBuilt
    ) {
      try {
        this.initPipeline(flags);
      } catch (pipeErr) {
        console.warn('Post-processing pipeline init failed; retrying with safe fallback:', pipeErr);
        this.markAdvancedPassFailed(flags);
        this.initPipeline({
          enableBloom: flags.enableBloom,
          enableSsr: false,
          enableGtao: false,
          enableTraa: false,
          enableTaau: false,
          enableFsr1: false,
          renderScale: 1.0,
          enableSsgi: false,
          enableSss: false,
          enableDof: false,
          enableLut: false,
          enableSharpen: false,
          enableCa: false,
          sunLight: null,
        });
      }
    }
  }

  public precompileAsync(
    config?: PostProcessingConfig,
    targetObject?: THREE.Object3D
  ): Promise<void> {
    if (this.disposed) return Promise.resolve();

    const task = this.compileQueue.then(() => this.runPrecompileAsync(config, targetObject));
    this.compileQueue = task.catch(() => {});
    return task;
  }

  private async runPrecompileAsync(
    config?: PostProcessingConfig,
    targetObject?: THREE.Object3D
  ): Promise<void> {
    if (this.disposed) return;
    if (targetObject) return;

    const resolved = this.resolveFlags(config);
    if (!resolved.anyEffectActive || this.isSoftwareGl) {
      this.activeCompileCount++;
      try {
        await this.renderer.compileAsync(this.scene, this.camera);
      } catch {
        // ignore precompile failures on fallback/disposed targets
      } finally {
        this.activeCompileCount = Math.max(0, this.activeCompileCount - 1);
      }
      return;
    }

    const builtFlags: PipelineBuiltFlags = {
      enableBloom: resolved.bloomRequested,
      enableSsr: resolved.ssrRequested,
      enableGtao: resolved.gtaoRequested,
      enableTraa: resolved.traaRequested,
      enableTaau: resolved.taauRequested,
      enableFsr1: resolved.fsr1Requested,
      renderScale: resolved.renderScale,
      enableSsgi: resolved.ssgiRequested,
      enableSss: resolved.sssRequested,
      enableDof: resolved.dofRequested,
      enableLut: resolved.lutRequested,
      enableSharpen: resolved.sharpenRequested,
      enableCa: resolved.caRequested,
      sunLight: resolved.sunLight,
    };
    this.ensurePipeline(builtFlags);
    if (this.disposed || !this.scenePass) return;

    const passNode = this.scenePass as unknown as {
      renderTarget: THREE.RenderTarget;
      getMRT: () => unknown;
      setSize: (w: number, h: number) => void;
      compileAsync: (r: WebGPURenderer) => Promise<void>;
    };

    const outputTypeFn = (this.renderer as unknown as { getOutputBufferType?: () => THREE.TextureDataType })
      .getOutputBufferType;
    if (typeof outputTypeFn === 'function') {
      passNode.renderTarget.texture.type = outputTypeFn.call(this.renderer);
    }
    passNode.renderTarget.samples = 0;
    this.renderer.getDrawingBufferSize(this._drawingSize);
    const dbW = Math.max(1, Math.floor(this._drawingSize.x));
    const dbH = Math.max(1, Math.floor(this._drawingSize.y));
    const expectedW = Math.max(1, Math.floor(dbW * this.builtRenderScale));
    const expectedH = Math.max(1, Math.floor(dbH * this.builtRenderScale));
    if (passNode.renderTarget.width !== expectedW || passNode.renderTarget.height !== expectedH) {
      passNode.setSize(dbW, dbH);
      this.ssrPass?.setSize(dbW, dbH);
      this.gtaoPass?.setSize(dbW, dbH);
      this.traaPass?.setSize(dbW, dbH);
      this.taauPass?.setSize(dbW, dbH);
      this.fsr1Pass?.setSize(dbW, dbH);
      this.ssgiPass?.setSize(dbW, dbH);
      this.giBlurPass?.setSize(dbW, dbH);
      this.sssPass?.setSize(dbW, dbH);
      this.dofPass?.setSize(dbW, dbH);
      this.sharpenPass?.setSize(dbW, dbH);
      this.lastAppliedScaledW = dbW;
      this.lastAppliedScaledH = dbH;
    }

    this.activeCompileCount++;
    try {
      try {
        await passNode.compileAsync(this.renderer);
      } catch (err) {
        if (
          this.ssrBuilt ||
          this.gtaoBuilt ||
          this.traaBuilt ||
          this.taauBuilt ||
          this.fsr1Built ||
          this.ssgiBuilt ||
          this.sssBuilt ||
          this.dofBuilt
        ) {
          console.warn('Advanced TSL pass precompile failed; falling back and retrying:', err);
          this.markAdvancedPassFailed(builtFlags);
          this.initPipeline({
            enableBloom: resolved.bloomRequested,
            enableSsr: false,
            enableGtao: false,
            enableTraa: false,
            enableTaau: false,
            enableFsr1: false,
            renderScale: 1.0,
            enableSsgi: false,
            enableSss: false,
            enableDof: false,
            enableLut: resolved.lutRequested,
            enableSharpen: resolved.sharpenRequested,
            enableCa: resolved.caRequested,
            sunLight: null,
          });
          if (!this.disposed && this.scenePass) {
            await (this.scenePass as unknown as typeof passNode).compileAsync(this.renderer);
          }
        }
      }
    } finally {
      this.activeCompileCount = Math.max(0, this.activeCompileCount - 1);
      if (this.activeCompileCount === 0 && this.pendingResize && !this.disposed) {
        const next = this.pendingResize;
        this.pendingResize = null;
        this.applyPassTargetSize(next.width, next.height);
      }
    }
  }

  public render(ctx: PostProcessingRenderContext): void {
    if (this.disposed) return;
    const resolved = this.resolveFlags(ctx.config, ctx.volumetricFog, ctx.sunLight);
    const {
      cfg,
      masterPostOn,
      bloomRequested,
      vignetteOn,
      ssrRequested,
      gtaoRequested,
      traaRequested,
      taauRequested,
      fsr1Requested,
      renderScale,
      ssgiRequested,
      sssRequested,
      dofRequested,
      lutRequested,
      sharpenRequested,
      caRequested,
      godRaysOn,
      volFogOn,
      anyEffectActive,
      sunLight,
    } = resolved;

    // Ensure main canvas swapchain target (null) and null MRT are bound before drawing
    if (this.renderer.getRenderTarget() !== null) {
      this.renderer.setRenderTarget(null);
    }
    if (this.renderer.getMRT() !== null) {
      this.renderer.setMRT(null);
    }

    try {
      // Zero-overhead bypass when neither Post-Processing nor Volumetric Fog is active (or on software WebGL / fallback)
      if (!anyEffectActive || this.isSoftwareGl || this.pipelineFailed) {
        this.renderer.render(this.scene, this.camera);
        return;
      }

      const builtFlags: PipelineBuiltFlags = {
        enableBloom: bloomRequested,
        enableSsr: ssrRequested,
        enableGtao: gtaoRequested,
        enableTraa: traaRequested,
        enableTaau: taauRequested,
        enableFsr1: fsr1Requested,
        renderScale,
        enableSsgi: ssgiRequested,
        enableSss: sssRequested,
        enableDof: dofRequested,
        enableLut: lutRequested,
        enableSharpen: sharpenRequested,
        enableCa: caRequested,
        sunLight,
      };

      this.ensurePipeline(builtFlags);

      if (!this.renderPipeline) {
        this.renderer.render(this.scene, this.camera);
        return;
      }

      // 0a. Update GTAO / SSGI / SSS / SSR parameters when active
      if (this.gtaoPass && gtaoRequested) {
        this.gtaoPass.radius.value = THREE.MathUtils.clamp(cfg.gtaoRadius ?? 0.85, 0.2, 2.5);
        this.uGtaoStrength.value = THREE.MathUtils.clamp(cfg.gtaoIntensity ?? 0.72, 0, 1.6);
      } else {
        this.uGtaoStrength.value = 0;
      }

      if (this.ssgiPass && ssgiRequested) {
        this.ssgiPass.radius.value = THREE.MathUtils.clamp(cfg.ssgiRadius ?? 8.0, 2.0, 22.0);
        this.uSsgiStrength.value = THREE.MathUtils.clamp(cfg.ssgiIntensity ?? 0.85, 0.0, 2.5);
      } else {
        this.uSsgiStrength.value = 0;
      }

      if (this.sssPass && sssRequested) {
        this.uSssStrength.value = THREE.MathUtils.clamp(cfg.contactShadowIntensity ?? 0.65, 0.0, 1.0);
      } else {
        this.uSssStrength.value = 0;
      }

      if (this.ssrPass && ssrRequested) {
        this.ssrPass.intensity.value = THREE.MathUtils.clamp(cfg.ssrIntensity ?? 0.65, 0, 1.5);
        this.uSsrMaxRoughness.value = THREE.MathUtils.clamp(cfg.ssrMaxRoughness ?? 0.55, 0.1, 0.9);
      }

      // 0a-2. Sharpen / DoF / 3D LUT / Chromatic Aberration uniforms
      const sharpStr = THREE.MathUtils.clamp(cfg.sharpenStrength ?? 0.42, 0, 1);
      // RCAS: 2.0 = no sharpening, 0.0 = max sharpening
      this.uSharpenAmount.value = sharpenRequested || fsr1Requested ? 2.0 - sharpStr * 1.85 : 2.0;
      this.uDofFocus.value = THREE.MathUtils.clamp(
        ctx.dofFocusOverride ?? cfg.dofFocusDistance ?? 18.0,
        1.0,
        250.0
      );
      this.uDofFocalLength.value = THREE.MathUtils.clamp(cfg.dofFocalLength ?? 24.0, 2.0, 120.0);
      this.uDofBokehScale.value = dofRequested
        ? THREE.MathUtils.clamp(cfg.dofBokehScale ?? 3.5, 0.0, 8.0)
        : 0.0;
      this.uLutIntensity.value = lutRequested
        ? THREE.MathUtils.clamp(cfg.lutIntensity ?? 0.65, 0.0, 1.0)
        : 0.0;
      this.uCaStrength.value = caRequested
        ? THREE.MathUtils.clamp(cfg.chromaticAberrationIntensity ?? 0.35, 0.0, 1.5)
        : 0.0;

      // 0b. Underwater camera immersion factor when camera dips below water surface
      const waterLevel = ctx.waterLevel;
      if (typeof waterLevel === 'number' && this.camera.position.y < waterLevel) {
        const submergeDepth = waterLevel - this.camera.position.y;
        this.uUnderwaterBlend.value = THREE.MathUtils.smoothstep(submergeDepth, 0.0, 0.45);
        this.uUnderwaterDepth.value = submergeDepth;
      } else {
        this.uUnderwaterBlend.value = 0.0;
        this.uUnderwaterDepth.value = 0.0;
      }

      // 0c. Tone mapping curve (1.0 = AgX, 0.0 = ACES Filmic)
      this.uToneMappingMode.value = cfg.toneMapping === 'aces' ? 0.0 : 1.0;

      // 0d. Volumetric 3D ray-marched height fog uniforms (also populate camera matrices for underwater scatter)
      this.uVolFogEnabled.value = volFogOn ? 1.0 : 0.0;
      if (volFogOn || this.uUnderwaterBlend.value > 0.001) {
        this.camera.updateMatrixWorld();
        this.uCamWorldMatrix.value.copy(this.camera.matrixWorld);
        this.uCamProjInv.value.copy(this.camera.projectionMatrixInverse);
        this.uCamPos.value.copy(this.camera.position);
      }
      if (volFogOn) {
        const vf = ctx.volumetricFog;
        this.uVolFogDensity.value = THREE.MathUtils.clamp(
          vf?.density ?? cfg.volumetricFogDensity ?? 1.0,
          0,
          2.5
        );
        this.uVolFogHeight.value = THREE.MathUtils.clamp(
          vf?.height ?? cfg.volumetricFogHeight ?? 2.2,
          -12,
          40
        );
        this.uVolFogSoftness.value = THREE.MathUtils.clamp(
          vf?.softness ?? cfg.volumetricFogSoftness ?? 8.5,
          1.0,
          25.0
        );
        this.uVolFogSharpness.value = THREE.MathUtils.clamp(
          vf?.sharpness ?? cfg.volumetricFogSharpness ?? 0.3,
          0.0,
          1.0
        );
        this.uVolFogNoise.value = THREE.MathUtils.clamp(
          vf?.noise ?? cfg.volumetricFogNoise ?? 0.95,
          0.0,
          2.0
        );
        this.uVolFogPatchiness.value = THREE.MathUtils.clamp(
          vf?.patchiness ?? cfg.volumetricFogPatchiness ?? 0.45,
          0.0,
          1.0
        );
        this.uVolFogSpeed.value = THREE.MathUtils.clamp(
          vf?.speed ?? cfg.volumetricFogSpeed ?? 0.75,
          0.0,
          3.0
        );
        this.uVolFogWind.value = THREE.MathUtils.clamp(vf?.wind ?? 0.45, 0.0, 2.0);
        this.uVolFogColor.value.copy(vf?.fogColor ?? this._defaultFogCol);
        this.uVolFogInscatterColor.value.copy(vf?.inscatterColor ?? this._defaultInscatterCol);
      }

      // 1. Update Bloom pass parameters
      const bloomOn = bloomRequested && Boolean(this.bloomPass);
      this.uBloomEnabled.value = bloomOn ? 1.0 : 0.0;
      if (bloomOn && this.bloomPass) {
        this.bloomPass.strength.value = THREE.MathUtils.clamp(cfg.bloomIntensity, 0, 2.5);
        this.bloomPass.threshold.value = THREE.MathUtils.clamp(cfg.bloomThreshold, 0, 1.5);
        this.bloomPass.radius.value = THREE.MathUtils.clamp(cfg.bloomRadius, 0, 1.5);
      }

      // 2. Update Lens Flare + Volumetric Sun Shafts uniforms (screenUV has y=0 at top, y=1 at bottom)
      this.uAspect.value = this.width / Math.max(1, this.height);
      this.uTime.value = ctx.elapsedTime;
      this.uBaseExposure.value = this.renderer.toneMappingExposure || 1.0;

      const flareOn = masterPostOn && cfg.lensFlareEnabled && cfg.lensFlareIntensity > 0.001;
      this.uFlareEnabled.value = flareOn ? 1.0 : 0.0;
      this.uFlareIntensity.value = THREE.MathUtils.clamp(cfg.lensFlareIntensity, 0, 2.5);
      this.uFlareGhosts.value = THREE.MathUtils.clamp(cfg.lensFlareGhosts, 0, 1.8);
      this.uFlareHalo.value = THREE.MathUtils.clamp(cfg.lensFlareHalo, 0, 1.8);
      this.uGodRaysEnabled.value = godRaysOn ? 1.0 : 0.0;
      this.uGodRaysIntensity.value = THREE.MathUtils.clamp(cfg.godRaysIntensity ?? 0.52, 0, 1.5);
      this.uSunColor.value.copy(ctx.sunColor);

      if (flareOn || godRaysOn || volFogOn) {
        this._sunDir.copy(ctx.sunPosition);
        if (this._sunDir.lengthSq() < 0.0001) {
          this._sunDir.set(0.4, 0.6, 0.5);
        }
        this._sunDir.normalize();
        this.uSunDir3D.value.copy(this._sunDir);
      }

      if (flareOn || godRaysOn) {
        this.camera.getWorldDirection(this._camForward);
        const facing = this._camForward.dot(this._sunDir);

        let targetVis = 0;
        if (!ctx.isDungeon && facing > 0.02) {
          this._sunWorld.copy(this.camera.position).addScaledVector(this._sunDir, 500);
          this._projected.copy(this._sunWorld).project(this.camera);

          if (this._projected.z < 1.0) {
            const sx = this._projected.x * 0.5 + 0.5;
            const sy = 0.5 - this._projected.y * 0.5;
            this.uSunScreenPos.value.set(sx, sy);

            const edgeX = Math.max(0, Math.abs(sx - 0.5) - 0.42);
            const edgeY = Math.max(0, Math.abs(sy - 0.5) - 0.42);
            const edgeFade = 1.0 - THREE.MathUtils.smoothstep(Math.hypot(edgeX, edgeY), 0.0, 0.62);
            const elevFade = THREE.MathUtils.smoothstep(this._sunDir.y, -0.08, 0.14);
            const intensityScale = THREE.MathUtils.clamp((ctx.sunIntensity ?? 1.4) / 1.35, 0.25, 1.25);

            targetVis = THREE.MathUtils.clamp(
              edgeFade * elevFade * intensityScale * THREE.MathUtils.smoothstep(facing, 0.02, 0.24),
              0,
              1.15
            );
          }
        }

        this.smoothedFlareVis = THREE.MathUtils.damp(
          this.smoothedFlareVis,
          targetVis,
          12,
          Math.min(0.1, Math.max(0.001, ctx.dt))
        );
        this.uSunVisibility.value = this.smoothedFlareVis;
      } else {
        this.smoothedFlareVis = 0;
        this.uSunVisibility.value = 0;
      }

      // 3. Update Color Grading & Vignette uniforms
      this.uGradeEnabled.value = masterPostOn && cfg.colorGradingEnabled ? 1.0 : 0.0;
      this.uExposure.value = THREE.MathUtils.clamp(cfg.exposure, 0.4, 2.2);
      this.uContrast.value = THREE.MathUtils.clamp(cfg.contrast, -0.6, 0.8);
      this.uSaturation.value = THREE.MathUtils.clamp(cfg.saturation, -1.0, 1.0);
      this.uTemperature.value = THREE.MathUtils.clamp(cfg.temperature, -1.0, 1.0);
      this.uTint.value = THREE.MathUtils.clamp(cfg.tint, -1.0, 1.0);
      this.uHighlightsWarmth.value = THREE.MathUtils.clamp(cfg.highlightsWarmth, -0.6, 0.6);
      this.uShadowsCoolness.value = THREE.MathUtils.clamp(cfg.shadowsCoolness, -0.6, 0.6);
      this.uVignette.value = vignetteOn ? THREE.MathUtils.clamp(cfg.vignette, 0, 1.0) : 0.0;
      this.uVignetteSoftness.value = THREE.MathUtils.clamp(cfg.vignetteSoftness ?? 0.55, 0.1, 1.0);

      // 4. Execute r187 RenderPipeline (auto-fallback if any optional advanced pass fails on an incompatible driver)
      try {
        this.renderPipeline.render();
      } catch (err) {
        if (
          this.ssrBuilt ||
          this.gtaoBuilt ||
          this.traaBuilt ||
          this.taauBuilt ||
          this.fsr1Built ||
          this.ssgiBuilt ||
          this.sssBuilt ||
          this.dofBuilt ||
          this.lutBuilt ||
          this.sharpenBuilt ||
          this.caBuilt
        ) {
          console.warn('Advanced post-processing pass render failed at runtime; falling back and retrying:', err);
          this.markAdvancedPassFailed(builtFlags);
          this.initPipeline({
            enableBloom: bloomRequested,
            enableSsr: false,
            enableGtao: false,
            enableTraa: false,
            enableTaau: false,
            enableFsr1: false,
            renderScale: 1.0,
            enableSsgi: false,
            enableSss: false,
            enableDof: false,
            enableLut: false,
            enableSharpen: false,
            enableCa: false,
            sunLight: null,
          });
          try {
            this.renderPipeline?.render();
          } catch (fallbackErr) {
            console.warn('Base post-processing pipeline failed; bypassing to direct render:', fallbackErr);
            this.pipelineFailed = true;
            this.renderer.setRenderTarget(null);
            this.renderer.setMRT(null);
            this.renderer.render(this.scene, this.camera);
          }
        } else {
          console.warn('Post-processing pipeline failed; bypassing to direct render:', err);
          this.pipelineFailed = true;
          this.renderer.setRenderTarget(null);
          this.renderer.setMRT(null);
          this.renderer.render(this.scene, this.camera);
        }
      }
    } finally {
      if (!this.disposed) {
        if (this.renderer.getRenderTarget() !== null) {
          this.renderer.setRenderTarget(null);
        }
        if (this.renderer.getMRT() !== null) {
          this.renderer.setMRT(null);
        }
      }
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.pendingResize = null;
    this.disposePipelineNodes();
    this.lutDataTexture.dispose();
  }
}

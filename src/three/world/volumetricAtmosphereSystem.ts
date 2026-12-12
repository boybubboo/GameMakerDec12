import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn,
  abs,
  cameraPosition,
  cameraWorldMatrix,
  clamp,
  cos,
  dot,
  float,
  fract,
  instanceIndex,
  length,
  max,
  mix,
  normalize,
  normalView,
  positionLocal,
  positionViewDirection,
  positionWorld,
  pow,
  sin,
  smoothstep,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { GameLevel, TerrainQualityTier } from '../../types/maker';
import type { ComputedAtmosphere } from '../islandScene';

// Reusable math helpers to guarantee 0 heap allocations in per-frame update
const _camPos = new THREE.Vector3();
const _camFwd = new THREE.Vector3();
const _sunDir = new THREE.Vector3();
const _antiSunDir = new THREE.Vector3();
const _shaftOffset = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);
const _tempColor = new THREE.Color();

export interface VolumetricAtmosphereConfig {
  volumetricFogEnabled?: boolean;
  volumetricFogDensity?: number;
  volumetricFogHeight?: number;
  volumetricFogSoftness?: number;
  volumetricFogNoise?: number;
  volumetricFogPatchiness?: number;
  volumetricFogSpeed?: number;
  godRaysEnabled?: boolean;
  godRaysIntensity?: number;
  atmosphericDust?: number;
}

/**
 * Volumetric Atmosphere System:
 * - 3D Volumetric Light Shafts (Crepuscular Rays / God Rays) streaming along sun vector with forward Mie scattering.
 * - 100% GPU-animated InstancedMesh dust motes, drifting sunlit pollen & twilight motes (zero CPU vertex uploads, works natively on WebGPU & WebGL2).
 */
export class VolumetricAtmosphereSystem {
  public readonly group: THREE.Group;

  // Sub-groups
  private readonly shaftsGroup: THREE.Group;
  private readonly dustMesh: THREE.InstancedMesh;
  private readonly dustGeo: THREE.PlaneGeometry;
  private readonly dustMaterial: MeshBasicNodeMaterial;

  // Live TSL uniforms
  private readonly uTime = uniform(0.0);
  private readonly uSunDir = uniform(new THREE.Vector3(0.5, 0.72, 0.42));
  private readonly uSunColor = uniform(new THREE.Color('#FFF5DB'));
  private readonly uHorizonColor = uniform(new THREE.Color('#98BCD8'));
  private readonly uInscatterColor = uniform(new THREE.Color('#FFE2A8'));
  private readonly uGodRaysIntensity = uniform(0.75);
  private readonly uGodRaysEnabled = uniform(1.0);
  private readonly uDustIntensity = uniform(0.5);
  private readonly uNightFactor = uniform(0.0);
  private readonly uWind = uniform(new THREE.Vector2(0.35, 0.15));
  private readonly uFocusPos = uniform(new THREE.Vector3(0, 4, 0));

  // Materials for clean disposal
  private readonly shaftMaterial: MeshBasicNodeMaterial;
  private readonly dustCount: number;

  private qualityTier: TerrainQualityTier = 'balanced';
  private isDungeon = false;
  private isNight = false;

  constructor(level: GameLevel, isSoftwareGl = false) {
    this.group = new THREE.Group();
    this.group.name = 'volumetric-atmosphere-root';

    this.isDungeon = level.biome === 'cave' || level.sky === 'cave';
    this.dustCount = isSoftwareGl ? 120 : 280;
    this.applyConfig(level);

    // 1. Volumetric Light Shafts
    this.shaftsGroup = new THREE.Group();
    this.shaftsGroup.name = 'volumetric-light-shafts';
    this.shaftMaterial = this.createLightShaftMaterial();
    this.buildShaftMeshes(isSoftwareGl);
    this.group.add(this.shaftsGroup);

    // 2. Pure-GPU Instanced Billboard Dust Motes & Sunlit Pollen
    this.dustGeo = new THREE.PlaneGeometry(1, 1);
    this.dustMaterial = this.createGpuDustMaterial();
    this.dustMesh = new THREE.InstancedMesh(this.dustGeo, this.dustMaterial, this.dustCount);
    this.dustMesh.name = 'gpu-atmospheric-motes';
    this.dustMesh.frustumCulled = false;
    this.dustMesh.renderOrder = 19;
    this.dustMesh.userData.skipBotwStyle = true;

    const identMat = new THREE.Matrix4();
    for (let i = 0; i < this.dustCount; i++) {
      this.dustMesh.setMatrixAt(i, identMat);
    }
    this.dustMesh.instanceMatrix.needsUpdate = true;
    this.group.add(this.dustMesh);

    if (this.isDungeon) {
      this.shaftsGroup.visible = false;
      this.dustMesh.visible = false;
    } else {
      this.shaftsGroup.visible =
        this.uGodRaysEnabled.value > 0.5 && this.uGodRaysIntensity.value > 0.01;
      this.dustMesh.visible = this.uDustIntensity.value > 0.02;
    }
  }

  private createGpuDustMaterial(): MeshBasicNodeMaterial {
    const uTime = this.uTime;
    const uSunDir = this.uSunDir;
    const uSunColor = this.uSunColor;
    const uInscatterColor = this.uInscatterColor;
    const uDustIntensity = this.uDustIntensity;
    const uNightFactor = this.uNightFactor;
    const uWind = this.uWind;
    const uFocusPos = this.uFocusPos;

    const mat = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    mat.userData.skipBotwStyle = true;

    const hashIdx = (idx: any, salt: number) =>
      fract(sin(float(idx).add(salt).mul(12.9898)).mul(43758.5453));

    mat.positionNode = Fn(() => {
      const i = instanceIndex;
      const rx = hashIdx(i, 1.37);
      const ry = hashIdx(i, 7.91);
      const rz = hashIdx(i, 13.53);
      const speedScale = float(0.45).add(hashIdx(i, 21.17).mul(0.85));

      const spanXZ = float(44.0);
      const spanY = float(15.0);

      // Smooth wind + curl float wrapped around hero/camera focus in GPU space
      const driftX = uTime.mul(uWind.x.mul(1.6).add(0.18)).mul(speedScale);
      const driftZ = uTime.mul(uWind.y.mul(1.6).add(0.12)).mul(speedScale);
      const driftY = uTime.mul(0.24).mul(speedScale);

      const uX = fract(rx.add(driftX.div(spanXZ)).sub(uFocusPos.x.div(spanXZ))).sub(0.5).mul(spanXZ);
      const uZ = fract(rz.add(driftZ.div(spanXZ)).sub(uFocusPos.z.div(spanXZ))).sub(0.5).mul(spanXZ);
      const uY = fract(ry.add(driftY.div(spanY)).sub(uFocusPos.y.div(spanY))).sub(0.5).mul(spanY).add(2.4);

      const swayX = sin(uTime.mul(0.85).mul(speedScale).add(rx.mul(6.283))).mul(0.55);
      const swayY = cos(uTime.mul(0.68).mul(speedScale).add(ry.mul(6.283))).mul(0.38);
      const swayZ = sin(uTime.mul(0.76).mul(speedScale).add(rz.mul(6.283))).mul(0.55);

      const centerW = uFocusPos.add(vec3(uX.add(swayX), uY.add(swayY), uZ.add(swayZ)));

      const pulse = sin(uTime.mul(1.9).mul(speedScale).add(rx.mul(12.56))).mul(0.24).add(0.92);
      const size = float(0.14).add(hashIdx(i, 31.4).mul(0.21)).mul(pulse);

      // Camera-aligned world-space billboard offset via cameraWorldMatrix
      const billboardOffset = cameraWorldMatrix.mul(
        vec4(positionLocal.x.mul(size), positionLocal.y.mul(size), 0.0, 0.0)
      ).xyz;

      return centerW.add(billboardOffset);
    })();

    mat.colorNode = Fn(() => {
      const p = uv().sub(0.5).mul(2.0);
      const r = length(p);
      const radialGlow = pow(max(float(0.0), float(1.0).sub(r)), float(2.0));

      const viewVec = positionWorld.sub(cameraPosition);
      const dist = length(viewVec);
      const viewDir = normalize(viewVec.add(vec3(0.0001)));
      const forwardScatter = pow(max(float(0.0), dot(viewDir, uSunDir).mul(0.5).add(0.5)), float(2.8));

      const distFade = smoothstep(float(1.4), float(4.6), dist)
        .mul(float(1.0).sub(smoothstep(float(16.0), float(26.0), dist)));

      // Warm golden-chartreuse drifting pollen glow in daylight, soft bioluminescent motes at night
      const goldenPollenTint = mix(vec3(1.0, 0.93, 0.56), uSunColor, 0.45);
      const dayTint = mix(uInscatterColor, goldenPollenTint, forwardScatter.mul(0.62).add(0.32));
      const nightTint = vec3(0.58, 0.88, 0.72);
      const moteCol = mix(dayTint, nightTint, uNightFactor.mul(0.7));

      const alpha = clamp(
        radialGlow
          .mul(distFade)
          .mul(float(0.54).add(forwardScatter.mul(0.78)))
          .mul(uDustIntensity)
          .mul(0.78),
        float(0.0),
        float(1.0)
      );
      return vec4(moteCol, alpha);
    })();

    return mat;
  }

  /**
   * Creates the custom TSL node material for physical volumetric light shafts (god rays).
   */
  private createLightShaftMaterial(): MeshBasicNodeMaterial {
    const uTime = this.uTime;
    const uSunDir = this.uSunDir;
    const uSunColor = this.uSunColor;
    const uHorizonColor = this.uHorizonColor;
    const uGodRaysIntensity = this.uGodRaysIntensity;
    const uGodRaysEnabled = this.uGodRaysEnabled;

    const mat = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    mat.userData.skipBotwStyle = true;

    mat.colorNode = Fn(() => {
      const posW = positionWorld;
      const viewVec = posW.sub(cameraPosition);
      const distToCam = length(viewVec);
      const viewDir = normalize(viewVec.add(vec3(0.0001)));

      const cosTheta = dot(viewDir, uSunDir);
      const mieScatter = pow(max(float(0.0), cosTheta.mul(0.5).add(0.5)), float(3.8))
        .mul(1.55)
        .add(0.24);

      // True view-space Gaussian Fresnel silhouette dissolution eliminates hard geometric cone borders
      const ndotv = clamp(abs(dot(normalView, positionViewDirection)), float(0.0), float(1.0));
      const edgeFade = pow(smoothstep(float(0.0), float(0.92), ndotv), float(3.2));

      // Cubic top & bottom vertical diffusion
      const topFade = pow(smoothstep(float(0.0), float(0.22), uv().y), float(1.4));
      const btmFade = pow(smoothstep(float(1.0), float(0.68), uv().y), float(1.6));
      const vertFade = topFade.mul(btmFade);

      // Crepuscular ray striations & drifting canopy light-shaft ribbons
      const flow = sin(posW.y.mul(0.14).sub(uTime.mul(0.95)))
        .mul(cos(posW.x.mul(0.08).add(posW.z.mul(0.08)).add(uTime.mul(0.65))));
      const rayStriation = sin(uv().x.mul(18.8495).add(uTime.mul(0.28))).mul(0.22).add(0.88);
      const turbulence = flow.mul(0.26).add(1.0).mul(rayStriation);

      const camFade = smoothstep(float(2.2), float(7.8), distToCam);
      const shaftCol = mix(uHorizonColor, uSunColor, mieScatter.mul(0.68).add(0.32));

      const alpha = clamp(
        edgeFade
          .mul(vertFade)
          .mul(mieScatter)
          .mul(turbulence)
          .mul(camFade)
          .mul(uGodRaysIntensity)
          .mul(uGodRaysEnabled)
          .mul(0.36),
        float(0.0),
        float(1.0)
      );

      return vec4(shaftCol, alpha);
    })();

    return mat;
  }

  private buildShaftMeshes(isSoftwareGl: boolean): void {
    while (this.shaftsGroup.children.length > 0) {
      const child = this.shaftsGroup.children[0];
      this.shaftsGroup.remove(child);
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
      }
    }

    const beamCount = isSoftwareGl ? 5 : 8;
    const beamRadii = [5.8, 9.2, 7.2, 10.8, 8.0, 11.6, 6.4, 9.8];
    const beamLengths = [125, 150, 135, 160, 140, 152, 130, 146];
    const beamAngles = [0, 0.785, 1.57, 2.356, 3.141, 3.927, 4.712, 5.497];
    const tiltSeeds = [-0.04, 0.03, -0.025, 0.045, -0.035, 0.02, -0.03, 0.035];

    for (let i = 0; i < beamCount; i++) {
      const topR = (beamRadii[i % beamRadii.length] ?? 6) * 0.28;
      const btmR = (beamRadii[i % beamRadii.length] ?? 6) * 1.68;
      const len = beamLengths[i % beamLengths.length] ?? 135;
      const angle = beamAngles[i % beamAngles.length] ?? (i * Math.PI * 2) / beamCount;

      const geo = new THREE.CylinderGeometry(topR, btmR, len, 24, 6, true);
      geo.translate(0, -len * 0.5, 0);

      const mesh = new THREE.Mesh(geo, this.shaftMaterial);
      const spreadR = 11 + (i % 4) * 9.0;
      mesh.position.set(Math.cos(angle) * spreadR, 0, Math.sin(angle) * spreadR);

      mesh.rotation.x = tiltSeeds[i % tiltSeeds.length] ?? 0;
      mesh.rotation.z = tiltSeeds[(i + 2) % tiltSeeds.length] ?? 0;
      mesh.renderOrder = 18;
      mesh.userData.skipBotwStyle = true;

      this.shaftsGroup.add(mesh);
    }
  }

  public applyConfig(cfg: VolumetricAtmosphereConfig): void {
    const raysOn = cfg.godRaysEnabled ?? true;
    const raysIntensity = THREE.MathUtils.clamp(cfg.godRaysIntensity ?? 0.82, 0, 1.8);
    const dustAmt = THREE.MathUtils.clamp(cfg.atmosphericDust ?? 0.72, 0, 1.0);

    this.uGodRaysEnabled.value = raysOn ? 1.0 : 0.0;
    this.uGodRaysIntensity.value = raysIntensity;
    this.uDustIntensity.value = dustAmt;
  }

  public setQuality(tier: TerrainQualityTier): void {
    if (tier === this.qualityTier) return;
    this.qualityTier = tier;
    const isLow = tier === 'performance';

    this.shaftsGroup.visible =
      !this.isDungeon &&
      this.uGodRaysEnabled.value > 0.5 &&
      this.uGodRaysIntensity.value > 0.01 &&
      (!isLow || this.uGodRaysIntensity.value > 0.05);
    this.dustMesh.visible =
      !this.isDungeon &&
      this.uDustIntensity.value > 0.02 &&
      (tier === 'ultra' || tier === 'balanced');
    this.dustMesh.count = tier === 'ultra' ? this.dustCount : Math.round(this.dustCount * 0.65);
  }

  public syncAtmosphere(atmo: ComputedAtmosphere, level: GameLevel): void {
    this.isDungeon = level.biome === 'cave' || level.sky === 'cave';
    this.isNight = atmo.nightFactor > 0.55;
    this.uNightFactor.value = atmo.nightFactor;

    if (this.isDungeon) {
      this.shaftsGroup.visible = false;
      this.dustMesh.visible = false;
      return;
    }

    this.shaftsGroup.visible = this.uGodRaysEnabled.value > 0.5 && this.uGodRaysIntensity.value > 0.01;
    this.dustMesh.visible = this.uDustIntensity.value > 0.02;

    this.uSunColor.value.copy(atmo.sunColor);
    this.uHorizonColor.value.copy(atmo.horizonColor);

    _tempColor.copy(atmo.horizonColor).lerp(atmo.sunColor, 0.55 + atmo.warmGlow * 0.35);
    this.uInscatterColor.value.copy(_tempColor);

    const windSpeed = THREE.MathUtils.clamp(level.wind ?? 0.45, 0.05, 2.0);
    const speedMult = level.volumetricFogSpeed ?? 0.75;
    this.uWind.value.set(windSpeed * 0.38 * speedMult, windSpeed * 0.18 * speedMult);

    if (this.isNight) {
      this.uInscatterColor.value.set('#A4C4E8');
    }
  }

  public update(
    camera: THREE.Camera,
    _dt: number,
    timeSec: number,
    atmo: ComputedAtmosphere,
    heroPosition?: THREE.Vector3
  ): void {
    if (this.isDungeon) return;

    this.uTime.value = timeSec;

    camera.getWorldPosition(_camPos);
    camera.getWorldDirection(_camFwd);

    const focusX = heroPosition ? heroPosition.x : _camPos.x;
    const focusY = heroPosition ? heroPosition.y : _camPos.y;
    const focusZ = heroPosition ? heroPosition.z : _camPos.z;
    this.uFocusPos.value.set(focusX, focusY, focusZ);

    _sunDir.copy(atmo.sunPos);
    if (_sunDir.lengthSq() < 0.0001) {
      _sunDir.set(0.45, 0.72, 0.42);
    }
    _sunDir.normalize();
    this.uSunDir.value.copy(_sunDir);

    const shaftDistOverhead = 85.0;
    _shaftOffset.copy(_sunDir).multiplyScalar(shaftDistOverhead);
    this.shaftsGroup.position.set(
      focusX + _shaftOffset.x * 0.6,
      focusY + _shaftOffset.y,
      focusZ + _shaftOffset.z * 0.6
    );

    _antiSunDir.copy(_sunDir).negate();
    _quat.setFromUnitVectors(_up, _antiSunDir);
    this.shaftsGroup.quaternion.copy(_quat);
  }

  public dispose(): void {
    if (this.shaftMaterial) this.shaftMaterial.dispose();
    if (this.dustMaterial) this.dustMaterial.dispose();
    if (this.dustGeo) this.dustGeo.dispose();

    while (this.shaftsGroup.children.length > 0) {
      const c = this.shaftsGroup.children[0];
      this.shaftsGroup.remove(c);
      if (c instanceof THREE.Mesh) c.geometry.dispose();
    }
  }
}

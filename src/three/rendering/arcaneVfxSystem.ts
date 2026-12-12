import * as THREE from 'three';
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu';
import {
  Fn,
  abs,
  atan,
  clamp,
  cos,
  dot,
  exp,
  float,
  fract,
  length,
  max,
  min,
  mix,
  normalView,
  positionViewDirection,
  pow,
  sin,
  smoothstep,
  time,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { FxEmitterConfig, FxEmitterPresetId } from '../../types/maker';

export type ArcanePresetId =
  | 'dimensionalPortal'
  | 'arcaneSigil'
  | 'crystalEruption'
  | 'energyPillar'
  | 'voidVortex'
  | 'meteorStrike'
  | 'fireball'
  | 'flamePillar'
  | 'iceLances'
  | 'rockSpikes'
  | 'arcaneMissiles'
  | 'spiritBlades';

export function isArcanePreset(preset: FxEmitterPresetId): preset is ArcanePresetId {
  return (
    preset === 'dimensionalPortal' ||
    preset === 'arcaneSigil' ||
    preset === 'crystalEruption' ||
    preset === 'energyPillar' ||
    preset === 'voidVortex' ||
    preset === 'meteorStrike' ||
    preset === 'fireball' ||
    preset === 'flamePillar' ||
    preset === 'iceLances' ||
    preset === 'rockSpikes' ||
    preset === 'arcaneMissiles' ||
    preset === 'spiritBlades'
  );
}

// Reusable scratch transforms (zero per-frame heap allocations)
const _dummy = new THREE.Object3D();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _vecA = new THREE.Vector3();
const _colA = new THREE.Color();
const _colB = new THREE.Color();

interface OrbitShard {
  angle: number;
  radius: number;
  height: number;
  speed: number;
  bobPhase: number;
  scale: number;
  tiltX: number;
  tiltZ: number;
}

interface CrystalSpireSpec {
  x: number;
  z: number;
  rotY: number;
  tiltX: number;
  tiltZ: number;
  radius: number;
  height: number;
  delay: number;
}

interface MeteorDebris {
  vx: number;
  vy: number;
  vz: number;
  rotSpeedX: number;
  rotSpeedY: number;
  scale: number;
}

/**
 * Builds a tapered hexagonal faceted crystal prism with base at y = 0 and sharp apex at y = 1.
 */
function createHexCrystalGeometry(): THREE.BufferGeometry {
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

  const baseR = 0.24;
  const shoulderR = 0.28;
  const shoulderY = 0.68;
  const tipY = 1.0;

  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * Math.PI * 2;
    const a1 = ((i + 1) / sides) * Math.PI * 2;
    const u0 = i / sides;
    const u1 = (i + 1) / sides;

    const bx0 = Math.cos(a0) * baseR;
    const bz0 = Math.sin(a0) * baseR;
    const bx1 = Math.cos(a1) * baseR;
    const bz1 = Math.sin(a1) * baseR;

    const sx0 = Math.cos(a0) * shoulderR;
    const sz0 = Math.sin(a0) * shoulderR;
    const sx1 = Math.cos(a1) * shoulderR;
    const sz1 = Math.sin(a1) * shoulderR;

    // Lower hexagonal prism shaft
    pushTri(bx0, 0, bz0, u0, 0, bx1, 0, bz1, u1, 0, sx1, shoulderY, sz1, u1, shoulderY);
    pushTri(bx0, 0, bz0, u0, 0, sx1, shoulderY, sz1, u1, shoulderY, sx0, shoulderY, sz0, u0, shoulderY);

    // Tapered pyramidal crown
    pushTri(sx0, shoulderY, sz0, u0, shoulderY, sx1, shoulderY, sz1, u1, shoulderY, 0, tipY, 0, (u0 + u1) * 0.5, 1.0);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds a coiled 3D helix tube wrapping around Y from y = 0 to y = 1.
 */
function createHelixTubeGeometry(
  radius: number,
  turns: number,
  phaseOffset: number,
  tubeRadius: number
): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  const steps = 44;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = t * Math.PI * 2 * turns + phaseOffset;
    const taper = 1 - Math.abs(t - 0.5) * 0.28;
    pts.push(new THREE.Vector3(Math.cos(a) * radius * taper, t, Math.sin(a) * radius * taper));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const geo = new THREE.TubeGeometry(curve, 48, tubeRadius, 6, false);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds a funnel-sculpted accretion disc (radius 1, slight vortex dip in the center).
 */
function createVortexFunnelGeometry(): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(2.2, 2.2, 24, 24);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    const dip = -Math.exp(-r * r * 3.8) * 0.42;
    pos.setY(i, dip);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds an uneven stepped 6-faceted broken crystalline rock/ice spike (iamtechartist style).
 */
function createSpikeGeometry(seed: number, slim = false): THREE.BufferGeometry {
  let s = seed >>> 0;
  const rng = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const rings = slim
    ? [1, 0.86 + 0.06 * rng(), 0.7 + 0.08 * rng(), 0.5 + 0.08 * rng(), 0.26 + 0.06 * rng(), 0.0]
    : [1, 0.8 + 0.1 * rng(), 0.6 + 0.12 * rng(), 0.4 + 0.1 * rng(), 0.2 + 0.08 * rng(), 0.0];
  const hts = [0, 0.18 + 0.05 * rng(), 0.38 + 0.06 * rng(), 0.58 + 0.06 * rng(), 0.8 + 0.05 * rng(), 1];
  const sides = 6;
  const ph = rng() * 6.28;
  const bend = (rng() - 0.5) * (slim ? 0.05 : 0.12);
  const sq = Array.from({ length: sides }, () => 0.75 + 0.45 * rng());
  const pos: number[] = [];
  const uvs: number[] = [];

  const ring = (k: number) =>
    Array.from({ length: sides }, (_, j) => {
      const a = ph + (j / sides) * Math.PI * 2 + (rng() - 0.5) * 0.25;
      const rr = rings[k] * sq[j] * (0.92 + 0.16 * rng());
      return [
        Math.cos(a) * rr + bend * hts[k] * hts[k],
        hts[k] + (k > 0 && k < 5 ? (rng() - 0.5) * 0.04 : 0),
        Math.sin(a) * rr,
      ];
    });

  const R = rings.map((_, k) => ring(k));
  for (let k = 0; k < 5; k++) {
    for (let j = 0; j < sides; j++) {
      const a = R[k][j];
      const b = R[k][(j + 1) % sides];
      const c = R[k + 1][j];
      const d = R[k + 1][(j + 1) % sides];
      if (k < 4) {
        pos.push(...a, ...c, ...b, ...b, ...c, ...d);
        uvs.push(
          j / sides, hts[k],
          j / sides, hts[k + 1],
          (j + 1) / sides, hts[k],
          (j + 1) / sides, hts[k],
          j / sides, hts[k + 1],
          (j + 1) / sides, hts[k + 1]
        );
      } else {
        pos.push(...a, ...c, ...b);
        uvs.push(j / sides, hts[k], (j + 0.5) / sides, hts[k + 1], (j + 1) / sides, hts[k]);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds distorted physical rock/ice chunk geometry with tumbling facets (iamtechartist style).
 */
function createChunkGeometry(seed: number): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, 0);
  let s = seed >>> 0;
  const rng = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const seen = new Map<string, number>();
  for (let i = 0; i < pos.count; i++) {
    const key = `${pos.getX(i).toFixed(2)},${pos.getY(i).toFixed(2)},${pos.getZ(i).toFixed(2)}`;
    if (!seen.has(key)) seen.set(key, 0.72 + 0.4 * rng());
    const sc = seen.get(key)!;
    pos.setXYZ(i, pos.getX(i) * sc, pos.getY(i) * sc * 0.8, pos.getZ(i) * sc);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds faceted spectral blade geometry with fuller and crossguard (iamtechartist style).
 */
function createSpectralBladeGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const uvs: number[] = [];
  const pushTri = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number
  ) => {
    pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    uvs.push(ax * 2 + 0.5, ay * 0.5, bx * 2 + 0.5, by * 0.5, cx * 2 + 0.5, cy * 0.5);
  };
  const tipY = 1.85, shoulderY = 0.35, pommelY = -0.3;
  const edgeW = 0.14, thick = 0.038;
  // Front face left edge
  pushTri(0, shoulderY, thick, -edgeW, shoulderY, 0, 0, tipY, 0);
  // Front face right edge
  pushTri(0, shoulderY, thick, 0, tipY, 0, edgeW, shoulderY, 0);
  // Back face left edge
  pushTri(0, shoulderY, -thick, 0, tipY, 0, -edgeW, shoulderY, 0);
  // Back face right edge
  pushTri(0, shoulderY, -thick, edgeW, shoulderY, 0, 0, tipY, 0);
  // Crossguard
  const gw = 0.28, gh = 0.06;
  pushTri(-gw, shoulderY, thick * 1.5, gw, shoulderY, thick * 1.5, 0, shoulderY - gh, thick * 1.5);
  pushTri(-gw, shoulderY, -thick * 1.5, 0, shoulderY - gh, -thick * 1.5, gw, shoulderY, -thick * 1.5);
  // Grip
  pushTri(-0.03, shoulderY - gh, thick, 0.03, shoulderY - gh, thick, 0, pommelY, thick);
  pushTri(-0.03, shoulderY - gh, -thick, 0, pommelY, -thick, 0.03, shoulderY - gh, -thick);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Procedural TSL Arcane, Portal & Spell Ability VFX controller.
 * Inspired by shader-driven game ability VFX (LinearAbilityExtThreeJS):
 *  - 100% WebGPU + WebGL2 compatible via Three.js TSL node materials
 *  - Zero external textures, zero per-frame allocations, clean full disposal
 */
export class ArcaneVfxController {
  public readonly root = new THREE.Group();
  private readonly preset: ArcanePresetId;

  // Shared live TSL uniforms
  private readonly uTime = uniform(0);
  private readonly uSpeed = uniform(1);
  private readonly uEmissive = uniform(2.0);
  private readonly uBurst = uniform(0);
  private readonly uProgress = uniform(0);
  private readonly uColorA = uniform(new THREE.Color('#A855F7'));
  private readonly uColorB = uniform(new THREE.Color('#22D3EE'));

  private elapsed = 0;
  private burstEnergy = 0;
  private cycleTimer = 0;

  // Dynamic sub-elements animated per-frame
  private pointLight: THREE.PointLight | null = null;
  private ringOuter: THREE.Mesh | null = null;
  private ringInner: THREE.Mesh | null = null;
  private runeRingMesh: THREE.InstancedMesh | null = null;
  private shardMesh: THREE.InstancedMesh | null = null;
  private shards: OrbitShard[] = [];

  // Arcane sigil / energy pillar meshes
  private sigilInnerMesh: THREE.Mesh | null = null;
  private curtainMesh: THREE.Mesh | null = null;
  private helixA: THREE.Mesh | null = null;
  private helixB: THREE.Mesh | null = null;

  // Crystal eruption
  private crystalMesh: THREE.InstancedMesh | null = null;
  private crystalSpecs: CrystalSpireSpec[] = [];

  // Void vortex
  private vortexCore: THREE.Mesh | null = null;
  private vortexCorona: THREE.Mesh | null = null;
  private vortexHalo: THREE.Mesh | null = null;

  // Meteor strike
  private meteorGroup: THREE.Group | null = null;
  private meteorDome: THREE.Mesh | null = null;
  private meteorShockRing: THREE.Mesh | null = null;
  private meteorDebrisMesh: THREE.InstancedMesh | null = null;
  private meteorDebris: MeteorDebris[] = [];
  private meteorImpactAge = 99;
  private meteorCyclePhase = 0;

  // Fireball (iamtechartist style)
  private fireballGroup: THREE.Group | null = null;
  private fireballCoreMesh: THREE.Mesh | null = null;
  private fireballComaMesh: THREE.Mesh | null = null;
  private fireballTailMesh: THREE.InstancedMesh | null = null;
  private fireballGroundDisc: THREE.Mesh | null = null;
  private fireballShockRing: THREE.Mesh | null = null;
  private fireballRockChunksMesh: THREE.InstancedMesh | null = null;
  private fireballRockChunks: MeteorDebris[] = [];
  private fireballCyclePhase = 0;

  // Flame Pillar (iamtechartist style)
  private pillarSealMesh: THREE.Mesh | null = null;
  private pillarColumnMesh: THREE.Mesh | null = null;
  private pillarSparksMesh: THREE.InstancedMesh | null = null;
  private pillarShockRingA: THREE.Mesh | null = null;
  private pillarShockRingB: THREE.Mesh | null = null;
  private pillarCyclePhase = 0;

  // Ice Lances (iamtechartist style)
  private iceFrostDisc: THREE.Mesh | null = null;
  private iceSpikesMesh: THREE.InstancedMesh | null = null;
  private iceSpikeSpecs: CrystalSpireSpec[] = [];
  private iceShardsMesh: THREE.InstancedMesh | null = null;
  private iceShards: MeteorDebris[] = [];
  private iceCyclePhase = 0;

  // Rock Spikes (iamtechartist style)
  private rockFissureDisc: THREE.Mesh | null = null;
  private rockSpikesMesh: THREE.InstancedMesh | null = null;
  private rockSpikeSpecs: CrystalSpireSpec[] = [];
  private rockDebrisMesh: THREE.InstancedMesh | null = null;
  private rockDebris: MeteorDebris[] = [];
  private rockCyclePhase = 0;

  // Arcane Missiles (iamtechartist style)
  private missilesMesh: THREE.InstancedMesh | null = null;
  private missileBurstMesh: THREE.InstancedMesh | null = null;
  private missileCyclePhase = 0;

  // Spirit Blades (iamtechartist style)
  private bladesMesh: THREE.InstancedMesh | null = null;
  private bladeShockRing: THREE.Mesh | null = null;
  private bladeCyclePhase = 0;

  constructor(config: FxEmitterConfig) {
    this.preset = isArcanePreset(config.preset) ? config.preset : 'dimensionalPortal';
    this.syncUniformsFromConfig(config);

    switch (this.preset) {
      case 'dimensionalPortal':
        this.buildDimensionalPortal(config);
        break;
      case 'arcaneSigil':
        this.buildArcaneSigil(config);
        break;
      case 'crystalEruption':
        this.buildCrystalEruption(config);
        break;
      case 'energyPillar':
        this.buildEnergyPillar(config);
        break;
      case 'voidVortex':
        this.buildVoidVortex(config);
        break;
      case 'meteorStrike':
        this.buildMeteorStrike(config);
        break;
      case 'fireball':
        this.buildFireball(config);
        break;
      case 'flamePillar':
        this.buildFlamePillar(config);
        break;
      case 'iceLances':
        this.buildIceLances(config);
        break;
      case 'rockSpikes':
        this.buildRockSpikes(config);
        break;
      case 'arcaneMissiles':
        this.buildArcaneMissiles(config);
        break;
      case 'spiritBlades':
        this.buildSpiritBlades(config);
        break;
    }
  }

  public syncUniformsFromConfig(config: FxEmitterConfig): void {
    _colA.set(config.startColor || '#A855F7');
    _colB.set(config.endColor || '#22D3EE');
    this.uColorA.value.copy(_colA);
    this.uColorB.value.copy(_colB);
    this.uSpeed.value = Math.max(0.1, config.speed || 1.0);
    this.uEmissive.value = Math.max(0.2, config.emissiveIntensity || 1.8);
    if (this.pointLight) {
      this.pointLight.color.copy(_colA).lerp(_colB, 0.35);
    }
  }

  public triggerBurst(): void {
    this.burstEnergy = 1.0;
    if (this.preset === 'crystalEruption') {
      this.cycleTimer = 0.25;
    } else if (this.preset === 'meteorStrike') {
      this.meteorCyclePhase = 0.05;
      this.meteorImpactAge = 99;
    } else if (this.preset === 'fireball') {
      this.fireballCyclePhase = 0.0;
    } else if (this.preset === 'flamePillar') {
      this.pillarCyclePhase = 0.18;
    } else if (this.preset === 'iceLances') {
      this.iceCyclePhase = 0.15;
    } else if (this.preset === 'rockSpikes') {
      this.rockCyclePhase = 0.15;
    } else if (this.preset === 'arcaneMissiles') {
      this.missileCyclePhase = 0.0;
    } else if (this.preset === 'spiritBlades') {
      this.bladeCyclePhase = 0.35;
    }
  }

  // ---------------------------------------------------------------------------
  // TSL SHADER FACTORIES (WebGPU WGSL + WebGL2 GLSL native)
  // ---------------------------------------------------------------------------

  private createPortalVortexMaterial(): MeshBasicNodeMaterial {
    const uTime = this.uTime;
    const uSpeed = this.uSpeed;
    const uEmissive = this.uEmissive;
    const uBurst = this.uBurst;
    const uColorA = this.uColorA;
    const uColorB = this.uColorB;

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
      const angle = atan(p.y, p.x);
      const t = uTime.mul(uSpeed);

      // 3-arm primary spiral + 5-arm counter-harmonic plasma wave
      const s1 = sin(angle.mul(3.0).add(r.mul(13.0)).sub(t.mul(3.4))).mul(0.5).add(0.5);
      const s2 = sin(angle.mul(5.0).sub(r.mul(9.0)).add(t.mul(2.2))).mul(0.5).add(0.5);
      const swirl = pow(s1.mul(0.65).add(s2.mul(0.35)), float(1.4));

      // Crisp blazing outer event-horizon ring + bright shockwave pulse on burst
      const rimRing = smoothstep(float(0.68), float(0.92), r).mul(
        float(1.0).sub(smoothstep(float(0.92), float(1.0), r))
      );
      const innerRipple = sin(r.mul(18.0).sub(t.mul(5.2))).mul(0.5).add(0.5);
      const burstWave = smoothstep(float(0.0), float(0.14), float(0.14).sub(abs(r.sub(float(1.0).sub(uBurst))))).mul(uBurst);

      // Dark mysterious dimensional core opening into luminous plasma
      const coreMask = smoothstep(float(0.12), float(0.42), r);
      const outerFade = float(1.0).sub(smoothstep(float(0.86), float(1.0), r));

      const col = mix(uColorA, uColorB, swirl.mul(0.75).add(rimRing.mul(0.45))).toVar();
      col.addAssign(vec3(1.0, 0.96, 1.0).mul(rimRing.mul(0.85).add(burstWave.mul(1.2))));

      const intensity = coreMask
        .mul(swirl.mul(0.85).add(innerRipple.mul(0.22)))
        .add(rimRing.mul(1.4))
        .add(burstWave.mul(1.3))
        .add(float(0.16).mul(outerFade));

      const glow = uEmissive.mul(0.55).add(0.55);
      const alpha = clamp(intensity.mul(outerFade), float(0.0), float(1.0));
      return vec4(col.mul(glow).mul(alpha), alpha);
    })();

    return mat;
  }

  private createArcaneSigilMaterial(isTargetLock = false): MeshBasicNodeMaterial {
    const uTime = this.uTime;
    const uSpeed = this.uSpeed;
    const uEmissive = this.uEmissive;
    const uBurst = this.uBurst;
    const uColorA = this.uColorA;
    const uColorB = this.uColorB;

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
      const angle = atan(p.y, p.x);
      const t = uTime.mul(uSpeed);

      // Outer double SDF ring
      const ringOuter = float(1.0).sub(smoothstep(float(0.012), float(0.042), abs(r.sub(0.92))));
      const ringTrack = float(1.0).sub(smoothstep(float(0.01), float(0.032), abs(r.sub(0.78))));
      const ringInner = float(1.0).sub(smoothstep(float(0.012), float(0.038), abs(r.sub(0.48))));

      // Procedural segmented rune notches between r = 0.78 and 0.92
      const bandMask = smoothstep(float(0.77), float(0.80), r).mul(
        float(1.0).sub(smoothstep(float(0.89), float(0.92), r))
      );
      const runeTicks = smoothstep(
        float(0.25),
        float(0.65),
        sin(angle.mul(18.0).add(t.mul(1.1))).mul(cos(angle.mul(6.0).sub(t.mul(0.6))))
      );
      const runeBand = bandMask.mul(runeTicks).mul(0.85);

      // Rotating 6-point sacred star polygon SDF via polar angular modulation
      const starAngle = angle.add(t.mul(0.55));
      const starWave = abs(sin(starAngle.mul(3.0))).mul(0.18).add(0.48);
      const starLine = float(1.0).sub(smoothstep(float(0.012), float(0.042), abs(r.sub(starWave))));

      // Counter-rotating 3-point inner triangle wave
      const triAngle = angle.sub(t.mul(0.8));
      const triWave = abs(cos(triAngle.mul(1.5))).mul(0.22).add(0.26);
      const triLine = float(1.0).sub(smoothstep(float(0.012), float(0.04), abs(r.sub(triWave))));

      // Expanding pulse shockwave ring
      const pulseR = isTargetLock
        ? float(0.94).sub(fract(t.mul(0.55)).mul(0.88))
        : fract(t.mul(0.38)).mul(0.96);
      const pulseRing = float(1.0)
        .sub(smoothstep(float(0.015), float(0.075), abs(r.sub(pulseR))))
        .mul(float(1.0).sub(pulseR.mul(0.65)));

      // Soft radial ambient glow fill
      const centerGlow = pow(clamp(float(1.0).sub(r), float(0.0), float(1.0)), float(2.4)).mul(0.35);

      const lineSum = clamp(
        ringOuter
          .add(ringTrack.mul(0.85))
          .add(ringInner.mul(0.9))
          .add(runeBand)
          .add(starLine.mul(0.95))
          .add(triLine.mul(0.8))
          .add(pulseRing.mul(1.1))
          .add(centerGlow)
          .add(uBurst.mul(0.6).mul(float(1.0).sub(smoothstep(float(0.7), float(1.0), r)))),
        float(0.0),
        float(1.6)
      );

      const edgeClip = float(1.0).sub(smoothstep(float(0.95), float(1.0), r));
      const col = mix(uColorA, uColorB, clamp(r.mul(0.75).add(pulseRing.mul(0.5)), float(0.0), float(1.0))).toVar();
      col.addAssign(vec3(0.95, 0.98, 1.0).mul(ringOuter.add(starLine).mul(0.45)));

      const glow = uEmissive.mul(0.5).add(0.6);
      const alpha = clamp(lineSum.mul(edgeClip), float(0.0), float(1.0));
      return vec4(col.mul(glow).mul(alpha), alpha);
    })();

    return mat;
  }

  private createEnergyCurtainMaterial(spiralTwist: number, scrollSpeed: number): MeshBasicNodeMaterial {
    const uTime = this.uTime;
    const uSpeed = this.uSpeed;
    const uEmissive = this.uEmissive;
    const uBurst = this.uBurst;
    const uColorA = this.uColorA;
    const uColorB = this.uColorB;

    const mat = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
      fog: false,
    });

    mat.colorNode = Fn(() => {
      const uvCoord = uv();
      const t = uTime.mul(uSpeed).mul(scrollSpeed);

      // Vertical fade cleanly at bottom and top edges (zero harsh cylinder seam)
      const vFade = smoothstep(float(0.0), float(0.14), uvCoord.y).mul(
        float(1.0).sub(smoothstep(float(0.68), float(1.0), uvCoord.y))
      );

      // Scrolling plasma filaments wrapping around the cylinder
      const theta = uvCoord.x.mul(6.2831853);
      const s1 = sin(theta.mul(4.0).add(uvCoord.y.mul(spiralTwist)).sub(t.mul(3.8))).mul(0.5).add(0.5);
      const s2 = sin(theta.mul(9.0).sub(uvCoord.y.mul(spiralTwist * 0.65)).sub(t.mul(5.4))).mul(0.5).add(0.5);
      const streaks = pow(s1.mul(0.62).add(s2.mul(0.38)), float(1.6));

      // Subtle rising pulse bands
      const band = sin(uvCoord.y.mul(10.0).sub(t.mul(4.5))).mul(0.5).add(0.5);
      const energy = streaks.mul(0.75).add(band.mul(0.25)).add(float(0.22)).add(uBurst.mul(0.55));

      const col = mix(uColorA, uColorB, uvCoord.y.mul(0.65).add(streaks.mul(0.35))).toVar();
      col.addAssign(vec3(1.0, 0.98, 1.0).mul(pow(streaks, float(3.0)).mul(0.6)));

      const glow = uEmissive.mul(0.48).add(0.52);
      const alpha = clamp(energy.mul(vFade).mul(0.85), float(0.0), float(1.0));
      return vec4(col.mul(glow).mul(alpha), alpha);
    })();

    return mat;
  }

  private createCrystalShaderMaterial(): MeshStandardNodeMaterial {
    const uTime = this.uTime;
    const uSpeed = this.uSpeed;
    const uEmissive = this.uEmissive;
    const uColorA = this.uColorA;
    const uColorB = this.uColorB;

    const mat = new MeshStandardNodeMaterial({
      color: '#FFFFFF',
      roughness: 0.16,
      metalness: 0.22,
      transparent: true,
      opacity: 0.92,
    });

    mat.colorNode = Fn(() => {
      const uvCoord = uv();
      return mix(uColorB, uColorA, uvCoord.y);
    })();

    mat.emissiveNode = Fn(() => {
      const uvCoord = uv();
      const t = uTime.mul(uSpeed);
      // View-space Fresnel rim glow so crystal edges blaze luminously
      const ndv = clamp(abs(dot(normalView, positionViewDirection)), float(0.0), float(1.0));
      const fresnel = pow(float(1.0).sub(ndv), float(2.2));
      // Scrolling harmonic crystal shimmer band
      const shimmer = sin(uvCoord.y.mul(14.0).sub(t.mul(3.4))).mul(0.5).add(0.5);
      const tipGlow = smoothstep(float(0.45), float(1.0), uvCoord.y);
      const energy = fresnel.mul(1.35).add(tipGlow.mul(0.65)).add(shimmer.mul(0.32));
      const col = mix(uColorB, uColorA, tipGlow.mul(0.6).add(fresnel.mul(0.4)));
      return col.mul(energy).mul(uEmissive.mul(0.48).add(0.35));
    })();

    return mat;
  }

  private createFresnelDomeMaterial(): MeshBasicNodeMaterial {
    const uTime = this.uTime;
    const uSpeed = this.uSpeed;
    const uEmissive = this.uEmissive;
    const uProgress = this.uProgress;
    const uColorA = this.uColorA;
    const uColorB = this.uColorB;

    const mat = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
      fog: false,
    });

    mat.colorNode = Fn(() => {
      const uvCoord = uv();
      const t = uTime.mul(uSpeed);
      const ndv = clamp(abs(dot(normalView, positionViewDirection)), float(0.0), float(1.0));
      const fresnel = pow(float(1.0).sub(ndv), float(2.1));
      const ripple = sin(uvCoord.y.mul(22.0).sub(t.mul(7.0))).mul(0.5).add(0.5);
      const fadeOut = float(1.0).sub(smoothstep(float(0.35), float(1.0), uProgress));
      const alpha = clamp(fresnel.mul(1.25).add(ripple.mul(0.22)).mul(fadeOut), float(0.0), float(1.0));
      const col = mix(uColorA, uColorB, fresnel).add(vec3(1.0, 0.96, 0.92).mul(pow(fresnel, float(3.0)).mul(0.7)));
      const glow = uEmissive.mul(0.5).add(0.6);
      return vec4(col.mul(glow).mul(alpha), alpha);
    })();

    return mat;
  }

  private createMeteorMagmaCoreMaterial(): MeshStandardNodeMaterial {
    const uTime = this.uTime;
    const uSpeed = this.uSpeed;
    const uEmissive = this.uEmissive;
    const uColorA = this.uColorA;
    const uColorB = this.uColorB;

    const mat = new MeshStandardNodeMaterial({
      color: '#1C0A02',
      roughness: 0.35,
      metalness: 0.15,
    });

    mat.emissiveNode = Fn(() => {
      const uvCoord = uv();
      const t = uTime.mul(uSpeed);
      const ndv = clamp(abs(dot(normalView, positionViewDirection)), float(0.0), float(1.0));
      const fresnel = pow(float(1.0).sub(ndv), float(1.9));

      // Molten FBM magma fissures across the meteor surface
      const n1 = sin(uvCoord.x.mul(18.0).add(t.mul(3.5))).mul(cos(uvCoord.y.mul(18.0).sub(t.mul(2.8))));
      const n2 = sin(uvCoord.x.mul(34.0).sub(uvCoord.y.mul(29.0)).add(t.mul(5.2))).mul(0.5);
      const cracks = smoothstep(float(0.12), float(0.68), n1.add(n2).mul(0.5).add(0.5));

      const magmaCol = mix(uColorB, uColorA, cracks);
      const whiteCore = vec3(1.0, 0.98, 0.9).mul(pow(cracks, float(2.6)));
      const heat = cracks.mul(1.35).add(fresnel.mul(1.45));
      return magmaCol.add(whiteCore).mul(heat).mul(uEmissive.mul(0.65).add(0.8));
    })();

    return mat;
  }

  private createDoubleEndedSpindleGeometry(radius: number, halfLen: number): THREE.BufferGeometry {
    const geo = createHexCrystalGeometry();
    geo.translate(0, -0.5, 0);
    geo.scale(radius * 3.6, halfLen * 2.2, radius * 3.6);
    return geo;
  }

  private createBasaltMagmaMaterial(): MeshStandardNodeMaterial {
    const uTime = this.uTime;
    const uSpeed = this.uSpeed;
    const uEmissive = this.uEmissive;
    const uColorA = this.uColorA;
    const uColorB = this.uColorB;

    const mat = new MeshStandardNodeMaterial({
      color: '#151318',
      roughness: 0.82,
      metalness: 0.18,
    });

    mat.emissiveNode = Fn(() => {
      const uvCoord = uv();
      const t = uTime.mul(uSpeed);
      const ndv = clamp(abs(dot(normalView, positionViewDirection)), float(0.0), float(1.0));
      const fresnel = pow(float(1.0).sub(ndv), float(2.4));

      // Dual-frequency procedural jagged magma veins
      const n1 = sin(uvCoord.x.mul(22.0).add(t.mul(1.8))).mul(cos(uvCoord.y.mul(28.0).sub(t.mul(1.4))));
      const n2 = sin(uvCoord.x.mul(45.0).sub(uvCoord.y.mul(40.0)).add(t.mul(3.2))).mul(0.5);
      const veins = smoothstep(float(0.18), float(0.72), n1.add(n2).mul(0.5).add(0.5));

      const hotMagma = mix(uColorA, uColorB, veins);
      const whiteCore = vec3(1.0, 0.95, 0.85).mul(pow(veins, float(3.0)));
      const heat = veins.mul(1.6).add(fresnel.mul(0.95));
      return hotMagma.add(whiteCore).mul(heat).mul(uEmissive.mul(0.55).add(0.65));
    })();

    return mat;
  }

  private createIceLanceMaterial(): MeshStandardNodeMaterial {
    const uTime = this.uTime;
    const uSpeed = this.uSpeed;
    const uEmissive = this.uEmissive;
    const uColorA = this.uColorA;
    const uColorB = this.uColorB;

    const mat = new MeshStandardNodeMaterial({
      color: '#D8F3FF',
      roughness: 0.12,
      metalness: 0.15,
      transparent: true,
      opacity: 0.92,
    });

    mat.colorNode = Fn(() => {
      const uvCoord = uv();
      return mix(uColorB, uColorA, uvCoord.y.mul(0.75));
    })();

    mat.emissiveNode = Fn(() => {
      const uvCoord = uv();
      const t = uTime.mul(uSpeed);
      const ndv = clamp(abs(dot(normalView, positionViewDirection)), float(0.0), float(1.0));
      const fresnel = pow(float(1.0).sub(ndv), float(2.2));
      const shimmer = sin(uvCoord.y.mul(24.0).sub(t.mul(4.0))).mul(0.5).add(0.5);
      const frostFissure = sin(uvCoord.x.mul(16.0).add(uvCoord.y.mul(32.0))).mul(0.5).add(0.5);
      const tipGlow = smoothstep(float(0.5), float(1.0), uvCoord.y);
      const intensity = fresnel.mul(1.5).add(tipGlow.mul(0.7)).add(shimmer.mul(frostFissure).mul(0.4));
      const col = mix(uColorB, uColorA, tipGlow.mul(0.5).add(fresnel.mul(0.5)));
      return col.add(vec3(0.85, 0.95, 1.0).mul(fresnel.mul(0.6))).mul(intensity).mul(uEmissive.mul(0.5).add(0.4));
    })();

    return mat;
  }

  private createVolumetricFlameMaterial(spiralTwist = 3.5, scrollSpeed = 2.2): MeshBasicNodeMaterial {
    const uTime = this.uTime;
    const uSpeed = this.uSpeed;
    const uEmissive = this.uEmissive;
    const uColorA = this.uColorA;
    const uColorB = this.uColorB;

    const mat = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
      fog: false,
    });

    mat.colorNode = Fn(() => {
      const uvCoord = uv();
      const t = uTime.mul(uSpeed).mul(scrollSpeed);

      // Vertical attenuation (bright base, turbulent tapered tip)
      const vFade = smoothstep(float(0.0), float(0.08), uvCoord.y).mul(
        pow(float(1.0).sub(uvCoord.y), float(1.2))
      );

      // Turbulent multi-octave flame swirl
      const theta = uvCoord.x.mul(6.2831853);
      const f1 = sin(theta.mul(3.0).add(uvCoord.y.mul(spiralTwist)).sub(t.mul(4.5))).mul(0.5).add(0.5);
      const f2 = sin(theta.mul(7.0).sub(uvCoord.y.mul(spiralTwist * 1.4)).sub(t.mul(7.2))).mul(0.5).add(0.5);
      const f3 = cos(theta.mul(13.0).add(t.mul(9.0))).mul(0.5).add(0.5);
      const flame = pow(f1.mul(0.55).add(f2.mul(0.32)).add(f3.mul(0.13)), float(1.5));

      const col = mix(uColorA, uColorB, uvCoord.y.mul(0.7).add(flame.mul(0.3))).toVar();
      col.addAssign(vec3(1.0, 0.95, 0.8).mul(pow(flame, float(2.8)).mul(1.2)));

      const alpha = clamp(flame.mul(vFade).mul(1.4), float(0.0), float(1.0));
      const glow = uEmissive.mul(0.6).add(0.65);
      return vec4(col.mul(glow).mul(alpha), alpha);
    })();

    return mat;
  }

  private createSpectralBladeMaterial(): MeshStandardNodeMaterial {
    const uTime = this.uTime;
    const uSpeed = this.uSpeed;
    const uEmissive = this.uEmissive;
    const uColorA = this.uColorA;
    const uColorB = this.uColorB;

    const mat = new MeshStandardNodeMaterial({
      color: '#E0F2FE',
      roughness: 0.15,
      metalness: 0.75,
      transparent: true,
      opacity: 0.94,
    });

    mat.emissiveNode = Fn(() => {
      const uvCoord = uv();
      const t = uTime.mul(uSpeed);
      const ndv = clamp(abs(dot(normalView, positionViewDirection)), float(0.0), float(1.0));
      const fresnel = pow(float(1.0).sub(ndv), float(2.0));

      const edgeGlow = abs(uvCoord.x.sub(0.5)).mul(2.0);
      const wave = sin(uvCoord.y.mul(12.0).sub(t.mul(5.0))).mul(0.5).add(0.5);
      const energy = edgeGlow.mul(1.4).add(fresnel.mul(1.2)).add(wave.mul(0.35));

      const col = mix(uColorA, uColorB, edgeGlow.mul(0.6).add(uvCoord.y.mul(0.4)));
      return col.add(vec3(0.9, 0.98, 1.0).mul(edgeGlow.mul(0.8))).mul(energy).mul(uEmissive.mul(0.6).add(0.5));
    })();

    return mat;
  }

  private createShockwaveRingMaterial(): MeshBasicNodeMaterial {
    const uTime = this.uTime;
    const uSpeed = this.uSpeed;
    const uEmissive = this.uEmissive;
    const uProgress = this.uProgress;
    const uColorA = this.uColorA;
    const uColorB = this.uColorB;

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
      const t = uTime.mul(uSpeed);

      const ringDist = abs(r.sub(uProgress));
      const ringBand = exp(ringDist.mul(ringDist).mul(-64.0));
      const ripple = sin(r.mul(28.0).sub(t.mul(8.0))).mul(0.5).add(0.5);
      const fadeOut = pow(float(1.0).sub(clamp(uProgress, float(0.0), float(1.0))), float(1.5));

      const col = mix(uColorA, uColorB, r).add(vec3(1.0, 0.96, 0.9).mul(ringBand.mul(0.85)));
      const alpha = clamp(ringBand.mul(ripple.mul(0.3).add(0.7)).mul(fadeOut), float(0.0), float(1.0));
      const glow = uEmissive.mul(0.7).add(0.6);
      return vec4(col.mul(glow).mul(alpha), alpha);
    })();

    return mat;
  }

  private createRunicSealMaterial(): MeshBasicNodeMaterial {
    const uTime = this.uTime;
    const uSpeed = this.uSpeed;
    const uEmissive = this.uEmissive;
    const uBurst = this.uBurst;
    const uColorA = this.uColorA;
    const uColorB = this.uColorB;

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
      const angle = atan(p.y, p.x);
      const t = uTime.mul(uSpeed);

      const r1 = float(1.0).sub(smoothstep(float(0.015), float(0.038), abs(r.sub(0.92))));
      const r2 = float(1.0).sub(smoothstep(float(0.012), float(0.032), abs(r.sub(0.80))));
      const r3 = float(1.0).sub(smoothstep(float(0.015), float(0.036), abs(r.sub(0.48))));

      const spokeAngle = angle.add(t.mul(0.2));
      const spokes = float(1.0).sub(smoothstep(float(0.02), float(0.06), abs(sin(spokeAngle.mul(4.0)))));
      const spokeMask = smoothstep(float(0.45), float(0.52), r).mul(
        float(1.0).sub(smoothstep(float(0.88), float(0.94), r))
      );

      const glyphTicks = smoothstep(
        float(0.2),
        float(0.6),
        sin(angle.mul(16.0).sub(t.mul(0.7))).mul(cos(angle.mul(8.0).add(t.mul(0.4))))
      );
      const glyphBand = smoothstep(float(0.79), float(0.81), r)
        .mul(float(1.0).sub(smoothstep(float(0.91), float(0.93), r)))
        .mul(glyphTicks);

      const centerGlow = pow(clamp(float(1.0).sub(r.mul(1.5)), float(0.0), float(1.0)), float(2.0)).mul(0.4);
      const sum = clamp(
        r1.add(r2.mul(0.8)).add(r3.mul(0.9)).add(spokes.mul(spokeMask).mul(0.85)).add(glyphBand).add(centerGlow),
        float(0.0),
        float(1.5)
      );

      const edgeClip = float(1.0).sub(smoothstep(float(0.96), float(1.0), r));
      const col = mix(uColorA, uColorB, r.mul(0.8)).toVar();
      col.addAssign(vec3(1.0, 0.98, 0.92).mul(r1.add(spokes.mul(spokeMask)).mul(0.4)));

      const alpha = clamp(sum.mul(edgeClip), float(0.0), float(1.0));
      const glow = uEmissive.mul(0.5).add(0.55).add(uBurst.mul(0.6));
      return vec4(col.mul(glow).mul(alpha), alpha);
    })();

    return mat;
  }

  // ---------------------------------------------------------------------------
  // EFFECT BUILDERS
  // ---------------------------------------------------------------------------

  private buildDimensionalPortal(config: FxEmitterConfig): void {
    const r = Math.max(0.6, config.areaRadius || 2.0);
    const centerY = r * 1.05;

    // 1. Vertical swirling event-horizon vortex disc
    const vortexGeo = new THREE.CircleGeometry(r * 0.94, 48);
    const vortexMat = this.createPortalVortexMaterial();
    const vortexMesh = new THREE.Mesh(vortexGeo, vortexMat);
    vortexMesh.position.y = centerY;
    vortexMesh.renderOrder = 9;
    this.root.add(vortexMesh);

    // 2. Outer sculpted beveled portal frame ring with TSL Fresnel crystal shader
    const outerGeo = new THREE.TorusGeometry(r, r * 0.06, 14, 56);
    const outerMat = this.createCrystalShaderMaterial();
    this.ringOuter = new THREE.Mesh(outerGeo, outerMat);
    this.ringOuter.position.y = centerY;
    this.root.add(this.ringOuter);

    // 3. Inner counter-rotating filigree energy ring
    const innerGeo = new THREE.TorusGeometry(r * 0.88, r * 0.026, 10, 48);
    const innerMat = new THREE.MeshBasicMaterial({
      color: config.endColor,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.ringInner = new THREE.Mesh(innerGeo, innerMat);
    this.ringInner.position.y = centerY;
    this.root.add(this.ringInner);

    // 4. 12 instanced faceted hexagonal runic keystones around the portal rim
    const runeCount = 12;
    const runeGeo = this.createDoubleEndedSpindleGeometry(r * 0.045, r * 0.11);
    const runeMat = this.createCrystalShaderMaterial();
    this.runeRingMesh = new THREE.InstancedMesh(runeGeo, runeMat, runeCount);
    this.runeRingMesh.position.y = centerY;
    this.runeRingMesh.frustumCulled = false;
    this.root.add(this.runeRingMesh);

    // 5. Horizontal ground energy spill sigil beneath the gateway
    const groundGeo = new THREE.PlaneGeometry(r * 2.2, r * 2.2);
    groundGeo.rotateX(-Math.PI / 2);
    const groundMesh = new THREE.Mesh(groundGeo, this.createArcaneSigilMaterial(false));
    groundMesh.position.y = 0.04;
    groundMesh.renderOrder = 7;
    this.root.add(groundMesh);

    // 6. 18 orbiting luminous hexagonal quartz crystal spindles spiraling around the portal
    const shardCount = 18;
    const shardGeo = this.createDoubleEndedSpindleGeometry(r * 0.032, r * 0.085);
    const shardMat = this.createCrystalShaderMaterial();
    this.shardMesh = new THREE.InstancedMesh(shardGeo, shardMat, shardCount);
    this.shardMesh.position.y = centerY;
    this.shardMesh.frustumCulled = false;
    this.shards = [];
    for (let i = 0; i < shardCount; i++) {
      this.shards.push({
        angle: (i / shardCount) * Math.PI * 2,
        radius: r * (0.98 + (i % 4) * 0.14),
        height: ((i % 5) - 2) * r * 0.16,
        speed: (0.75 + (i % 5) * 0.22) * (i % 2 === 0 ? 1 : -0.8),
        bobPhase: i * 1.43,
        scale: 0.65 + (i % 4) * 0.24,
        tiltX: i * 0.7,
        tiltZ: i * 1.1,
      });
    }
    this.root.add(this.shardMesh);

    // 7. Dynamic portal glow light
    this.pointLight = new THREE.PointLight(config.startColor, 2.8, r * 5.2, 1.6);
    this.pointLight.position.set(0, centerY, 0.35);
    this.root.add(this.pointLight);
  }

  private buildArcaneSigil(config: FxEmitterConfig): void {
    const r = Math.max(0.8, config.areaRadius || 2.8);
    const h = Math.max(0.8, config.areaHeight || 2.4);

    // 1. Primary ground SDF magic circle
    const baseGeo = new THREE.PlaneGeometry(r * 2.0, r * 2.0);
    baseGeo.rotateX(-Math.PI / 2);
    const baseMesh = new THREE.Mesh(baseGeo, this.createArcaneSigilMaterial(false));
    baseMesh.position.y = 0.04;
    baseMesh.renderOrder = 8;
    this.root.add(baseMesh);

    // 2. Elevated counter-rotating secondary sigil ring
    const innerGeo = new THREE.PlaneGeometry(r * 1.25, r * 1.25);
    innerGeo.rotateX(-Math.PI / 2);
    this.sigilInnerMesh = new THREE.Mesh(innerGeo, this.createArcaneSigilMaterial(true));
    this.sigilInnerMesh.position.y = 0.14;
    this.sigilInnerMesh.renderOrder = 9;
    this.root.add(this.sigilInnerMesh);

    // 3. Rising translucent energy veil cylinder around perimeter
    const curtainGeo = new THREE.CylinderGeometry(r * 0.92, r * 0.92, h, 36, 1, true);
    curtainGeo.translate(0, h * 0.5, 0);
    this.curtainMesh = new THREE.Mesh(curtainGeo, this.createEnergyCurtainMaterial(4.5, 0.75));
    this.curtainMesh.renderOrder = 8;
    this.root.add(this.curtainMesh);

    // 4. 24 rising luminous faceted crystal motes with Fresnel rim glow
    const shardCount = 24;
    const shardGeo = this.createDoubleEndedSpindleGeometry(0.045, 0.12);
    const shardMat = this.createCrystalShaderMaterial();
    this.shardMesh = new THREE.InstancedMesh(shardGeo, shardMat, shardCount);
    this.shardMesh.frustumCulled = false;
    this.shards = [];
    for (let i = 0; i < shardCount; i++) {
      this.shards.push({
        angle: (i / shardCount) * Math.PI * 2,
        radius: r * (0.45 + (i % 5) * 0.12),
        height: (i / shardCount) * h,
        speed: 0.55 + (i % 4) * 0.22,
        bobPhase: i * 1.91,
        scale: 0.6 + (i % 3) * 0.35,
        tiltX: i * 0.5,
        tiltZ: i * 0.8,
      });
    }
    this.root.add(this.shardMesh);

    this.pointLight = new THREE.PointLight(config.startColor, 2.2, r * 4.0, 1.7);
    this.pointLight.position.set(0, 0.9, 0);
    this.root.add(this.pointLight);
  }

  private buildCrystalEruption(config: FxEmitterConfig): void {
    const r = Math.max(0.8, config.areaRadius || 2.2);
    const h = Math.max(1.0, config.areaHeight || 3.4);

    // 1. Arcane fracture sigil on the ground
    const groundGeo = new THREE.PlaneGeometry(r * 2.3, r * 2.3);
    groundGeo.rotateX(-Math.PI / 2);
    const groundMesh = new THREE.Mesh(groundGeo, this.createArcaneSigilMaterial(false));
    groundMesh.position.y = 0.04;
    groundMesh.renderOrder = 7;
    this.root.add(groundMesh);

    // 2. Cluster of 18 sculpted hexagonal crystal spires with TSL Fresnel rim glow
    const crystalGeo = createHexCrystalGeometry();
    const crystalMat = this.createCrystalShaderMaterial();
    const count = 18;
    this.crystalMesh = new THREE.InstancedMesh(crystalGeo, crystalMat, count);
    this.crystalMesh.frustumCulled = false;
    this.crystalSpecs = [];

    // Hero central spire
    this.crystalSpecs.push({
      x: 0,
      z: 0,
      rotY: 0.3,
      tiltX: 0.05,
      tiltZ: -0.04,
      radius: r * 0.58,
      height: h,
      delay: 0.0,
    });
    // Mid ring (6 angled towering crystals)
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.25;
      const dist = r * (0.28 + (i % 2) * 0.12);
      this.crystalSpecs.push({
        x: Math.cos(a) * dist,
        z: Math.sin(a) * dist,
        rotY: a,
        tiltX: Math.sin(a) * 0.32,
        tiltZ: -Math.cos(a) * 0.32,
        radius: r * (0.34 + (i % 3) * 0.06),
        height: h * (0.64 + (i % 3) * 0.12),
        delay: 0.08 + i * 0.03,
      });
    }
    // Outer ring (11 jagged emerging shards leaning outward)
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2 + 0.12;
      const dist = r * (0.58 + (i % 3) * 0.12);
      this.crystalSpecs.push({
        x: Math.cos(a) * dist,
        z: Math.sin(a) * dist,
        rotY: a + 0.4,
        tiltX: Math.sin(a) * 0.52,
        tiltZ: -Math.cos(a) * 0.52,
        radius: r * (0.22 + (i % 3) * 0.05),
        height: h * (0.35 + (i % 4) * 0.09),
        delay: 0.18 + (i % 5) * 0.04,
      });
    }
    this.root.add(this.crystalMesh);

    // 3. 20 hovering faceted quartz crystal spindles
    const shardCount = 20;
    const shardGeo = this.createDoubleEndedSpindleGeometry(0.048, 0.13);
    const shardMat = this.createCrystalShaderMaterial();
    this.shardMesh = new THREE.InstancedMesh(shardGeo, shardMat, shardCount);
    this.shardMesh.frustumCulled = false;
    this.shards = [];
    for (let i = 0; i < shardCount; i++) {
      this.shards.push({
        angle: (i / shardCount) * Math.PI * 2,
        radius: r * (0.35 + (i % 5) * 0.16),
        height: 0.4 + (i % 6) * (h * 0.16),
        speed: 0.65 + (i % 4) * 0.25,
        bobPhase: i * 1.61,
        scale: 0.6 + (i % 3) * 0.3,
        tiltX: i * 0.9,
        tiltZ: i * 0.4,
      });
    }
    this.root.add(this.shardMesh);

    this.pointLight = new THREE.PointLight(config.startColor, 2.4, r * 4.5, 1.7);
    this.pointLight.position.set(0, h * 0.45, 0);
    this.root.add(this.pointLight);
  }

  private buildEnergyPillar(config: FxEmitterConfig): void {
    const r = Math.max(0.6, config.areaRadius || 2.1);
    const h = Math.max(3.0, config.areaHeight || 11.0);

    // 1. Blazing inner energy core shaft
    const coreGeo = new THREE.CylinderGeometry(r * 0.24, r * 0.34, h, 24, 1, true);
    coreGeo.translate(0, h * 0.5, 0);
    const coreMesh = new THREE.Mesh(coreGeo, this.createEnergyCurtainMaterial(2.0, 1.8));
    coreMesh.renderOrder = 10;
    this.root.add(coreMesh);

    // 2. Wider swirling plasma outer sheath
    const outerGeo = new THREE.CylinderGeometry(r * 0.55, r * 0.72, h, 32, 1, true);
    outerGeo.translate(0, h * 0.5, 0);
    this.curtainMesh = new THREE.Mesh(outerGeo, this.createEnergyCurtainMaterial(-7.5, 1.25));
    this.curtainMesh.renderOrder = 9;
    this.root.add(this.curtainMesh);

    // 3. Counter-coiled 3D double-helix energy ribbons with TSL energy curtain shader
    const helixGeoA = createHelixTubeGeometry(r * 0.58, 3.2, 0, Math.max(0.045, r * 0.032));
    helixGeoA.scale(1, h, 1);
    const helixMatA = this.createEnergyCurtainMaterial(5.0, 2.2);
    this.helixA = new THREE.Mesh(helixGeoA, helixMatA);
    this.helixA.renderOrder = 10;
    this.root.add(this.helixA);

    const helixGeoB = createHelixTubeGeometry(r * 0.64, 3.2, Math.PI, Math.max(0.038, r * 0.026));
    helixGeoB.scale(1, h, 1);
    const helixMatB = this.createEnergyCurtainMaterial(-5.0, 1.9);
    this.helixB = new THREE.Mesh(helixGeoB, helixMatB);
    this.helixB.renderOrder = 10;
    this.root.add(this.helixB);

    // 4. Ground impact shockwave sigil
    const groundGeo = new THREE.PlaneGeometry(r * 2.5, r * 2.5);
    groundGeo.rotateX(-Math.PI / 2);
    const groundMesh = new THREE.Mesh(groundGeo, this.createArcaneSigilMaterial(false));
    groundMesh.position.y = 0.04;
    groundMesh.renderOrder = 8;
    this.root.add(groundMesh);

    // 5. 24 upward-spiraling crystalline energy needles
    const shardCount = 24;
    const shardGeo = this.createDoubleEndedSpindleGeometry(0.036, 0.14);
    const shardMat = this.createCrystalShaderMaterial();
    this.shardMesh = new THREE.InstancedMesh(shardGeo, shardMat, shardCount);
    this.shardMesh.frustumCulled = false;
    this.shards = [];
    for (let i = 0; i < shardCount; i++) {
      this.shards.push({
        angle: (i / shardCount) * Math.PI * 2,
        radius: r * (0.45 + (i % 4) * 0.16),
        height: (i / shardCount) * h,
        speed: 1.6 + (i % 5) * 0.35,
        bobPhase: i * 1.17,
        scale: 0.6 + (i % 3) * 0.32,
        tiltX: i * 0.4,
        tiltZ: i * 0.7,
      });
    }
    this.root.add(this.shardMesh);

    this.pointLight = new THREE.PointLight(config.startColor, 3.2, r * 5.8, 1.5);
    this.pointLight.position.set(0, 1.6, 0);
    this.root.add(this.pointLight);
  }

  private buildVoidVortex(config: FxEmitterConfig): void {
    const r = Math.max(0.8, config.areaRadius || 2.5);

    // 1. Dark event-horizon singularity sphere
    const coreGeo = new THREE.SphereGeometry(r * 0.24, 24, 18);
    const coreMat = new THREE.MeshBasicMaterial({ color: '#05020A' });
    this.vortexCore = new THREE.Mesh(coreGeo, coreMat);
    this.root.add(this.vortexCore);

    // 2. Blazing TSL Fresnel corona shell hugging the dark core
    const coronaGeo = new THREE.SphereGeometry(r * 0.31, 24, 18);
    this.vortexCorona = new THREE.Mesh(coronaGeo, this.createFresnelDomeMaterial());
    this.vortexCorona.renderOrder = 10;
    this.root.add(this.vortexCorona);

    // 3. Funnel-sculpted accretion disc with swirling TSL vortex shader
    const discGeo = createVortexFunnelGeometry();
    discGeo.scale(r, r * 0.75, r);
    const discMesh = new THREE.Mesh(discGeo, this.createPortalVortexMaterial());
    discMesh.renderOrder = 9;
    this.root.add(discMesh);

    // 4. Tilted outer gravitational halo ring
    const haloGeo = new THREE.TorusGeometry(r * 0.82, r * 0.025, 10, 48);
    const haloMat = this.createFresnelDomeMaterial();
    this.vortexHalo = new THREE.Mesh(haloGeo, haloMat);
    this.vortexHalo.rotation.set(0.68, 0, 0.35);
    this.root.add(this.vortexHalo);

    // 5. 28 inward-spiraling faceted void crystal shards with Fresnel rim glow
    const shardCount = 28;
    const shardGeo = this.createDoubleEndedSpindleGeometry(0.05, 0.14);
    const shardMat = this.createCrystalShaderMaterial();
    this.shardMesh = new THREE.InstancedMesh(shardGeo, shardMat, shardCount);
    this.shardMesh.frustumCulled = false;
    this.shards = [];
    for (let i = 0; i < shardCount; i++) {
      this.shards.push({
        angle: (i / shardCount) * Math.PI * 2,
        radius: 0.25 + (i / shardCount) * 0.95, // normalized 0..1.2 orbital progress
        height: ((i % 7) - 3) * 0.14,
        speed: 1.15 + (i % 4) * 0.28,
        bobPhase: i * 1.53,
        scale: 0.5 + (i % 4) * 0.24,
        tiltX: i * 0.8,
        tiltZ: i * 1.3,
      });
    }
    this.root.add(this.shardMesh);

    this.pointLight = new THREE.PointLight(config.startColor, 2.8, r * 5.0, 1.6);
    this.pointLight.position.set(0, 0.4, 0);
    this.root.add(this.pointLight);
  }

  private buildMeteorStrike(config: FxEmitterConfig): void {
    const r = Math.max(0.8, config.areaRadius || 2.6);

    // 1. Lock-on SDF ground targeting circle
    const targetGeo = new THREE.PlaneGeometry(r * 2.0, r * 2.0);
    targetGeo.rotateX(-Math.PI / 2);
    const targetMesh = new THREE.Mesh(targetGeo, this.createArcaneSigilMaterial(true));
    targetMesh.position.y = 0.04;
    targetMesh.renderOrder = 7;
    this.root.add(targetMesh);

    // 2. Descending blazing volcanic magma meteor core + TSL plasma coma + dual flame tail cones
    const meteorGrp = new THREE.Group();
    const rockGeo = new THREE.IcosahedronGeometry(r * 0.24, 2);
    const rockMat = this.createMeteorMagmaCoreMaterial();
    const rockMesh = new THREE.Mesh(rockGeo, rockMat);
    meteorGrp.add(rockMesh);

    // Incandescent Fresnel plasma coma enveloping the meteor head
    const comaGeo = new THREE.SphereGeometry(r * 0.31, 20, 16);
    const comaMesh = new THREE.Mesh(comaGeo, this.createFresnelDomeMaterial());
    comaMesh.renderOrder = 10;
    meteorGrp.add(comaMesh);

    const tailGeo = new THREE.ConeGeometry(r * 0.34, r * 1.75, 20, 1, true);
    tailGeo.translate(0, r * 0.86, 0);
    const tailMesh = new THREE.Mesh(tailGeo, this.createEnergyCurtainMaterial(6.0, 2.6));
    tailMesh.renderOrder = 10;
    meteorGrp.add(tailMesh);

    // Tilt along the diagonal descent vector
    meteorGrp.rotation.z = -0.34;
    this.meteorGroup = meteorGrp;
    this.root.add(meteorGrp);

    // 3. Expanding impact energy shockwave hemisphere dome
    const domeGeo = new THREE.SphereGeometry(r, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.5);
    this.meteorDome = new THREE.Mesh(domeGeo, this.createFresnelDomeMaterial());
    this.meteorDome.visible = false;
    this.meteorDome.renderOrder = 11;
    this.root.add(this.meteorDome);

    // 4. Flat expanding ground blast ring
    const ringGeo = new THREE.RingGeometry(0.68, 1.0, 40);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: config.startColor,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.meteorShockRing = new THREE.Mesh(ringGeo, ringMat);
    this.meteorShockRing.position.y = 0.08;
    this.meteorShockRing.visible = false;
    this.meteorShockRing.renderOrder = 10;
    this.root.add(this.meteorShockRing);

    // 5. 24 radial ballistic molten crystal shards
    const debCount = 24;
    const debGeo = this.createDoubleEndedSpindleGeometry(0.06, 0.16);
    const debMat = this.createMeteorMagmaCoreMaterial();
    this.meteorDebrisMesh = new THREE.InstancedMesh(debGeo, debMat, debCount);
    this.meteorDebrisMesh.frustumCulled = false;
    this.meteorDebris = [];
    for (let i = 0; i < debCount; i++) {
      const a = (i / debCount) * Math.PI * 2 + (i % 3) * 0.17;
      const horiz = 2.6 + (i % 5) * 1.1;
      this.meteorDebris.push({
        vx: Math.cos(a) * horiz,
        vy: 3.4 + (i % 4) * 1.35,
        vz: Math.sin(a) * horiz,
        rotSpeedX: 3.5 + (i % 4) * 1.5,
        rotSpeedY: 2.8 + (i % 5) * 1.2,
        scale: 0.65 + (i % 4) * 0.25,
      });
    }
    this.root.add(this.meteorDebrisMesh);

    this.pointLight = new THREE.PointLight(config.startColor, 1.5, r * 6.0, 1.5);
    this.pointLight.position.set(0, 1.2, 0);
    this.root.add(this.pointLight);
  }

  private buildFireball(config: FxEmitterConfig): void {
    const r = Math.max(0.6, config.areaRadius || 2.2);

    // 1. Moving fireball core projectile group
    const grp = new THREE.Group();
    const coreGeo = new THREE.IcosahedronGeometry(r * 0.22, 2);
    const coreMat = this.createBasaltMagmaMaterial();
    this.fireballCoreMesh = new THREE.Mesh(coreGeo, coreMat);
    grp.add(this.fireballCoreMesh);

    const comaGeo = new THREE.SphereGeometry(r * 0.32, 20, 16);
    this.fireballComaMesh = new THREE.Mesh(comaGeo, this.createFresnelDomeMaterial());
    this.fireballComaMesh.renderOrder = 10;
    grp.add(this.fireballComaMesh);

    this.fireballGroup = grp;
    this.root.add(grp);

    // 2. Trailing flame spark chunks
    const tailCount = 18;
    const tailGeo = createChunkGeometry(42);
    tailGeo.scale(r * 0.08, r * 0.08, r * 0.08);
    const tailMat = this.createVolumetricFlameMaterial(4.0, 3.0);
    this.fireballTailMesh = new THREE.InstancedMesh(tailGeo, tailMat, tailCount);
    this.fireballTailMesh.frustumCulled = false;
    this.root.add(this.fireballTailMesh);

    // 3. Molten impact crater ground decal
    const discGeo = new THREE.PlaneGeometry(r * 2.2, r * 2.2);
    discGeo.rotateX(-Math.PI / 2);
    this.fireballGroundDisc = new THREE.Mesh(discGeo, this.createRunicSealMaterial());
    this.fireballGroundDisc.position.y = 0.04;
    this.fireballGroundDisc.visible = false;
    this.fireballGroundDisc.renderOrder = 7;
    this.root.add(this.fireballGroundDisc);

    // 4. Expanding shockwave ring
    const ringGeo = new THREE.PlaneGeometry(r * 2.8, r * 2.8);
    ringGeo.rotateX(-Math.PI / 2);
    this.fireballShockRing = new THREE.Mesh(ringGeo, this.createShockwaveRingMaterial());
    this.fireballShockRing.position.y = 0.08;
    this.fireballShockRing.visible = false;
    this.fireballShockRing.renderOrder = 11;
    this.root.add(this.fireballShockRing);

    // 5. 20 ballistic basalt rock chunks
    const chunkCount = 20;
    const chunkGeo = createChunkGeometry(99);
    chunkGeo.scale(r * 0.12, r * 0.12, r * 0.12);
    const chunkMat = this.createBasaltMagmaMaterial();
    this.fireballRockChunksMesh = new THREE.InstancedMesh(chunkGeo, chunkMat, chunkCount);
    this.fireballRockChunksMesh.frustumCulled = false;
    this.fireballRockChunks = [];
    for (let i = 0; i < chunkCount; i++) {
      const a = (i / chunkCount) * Math.PI * 2 + (i % 3) * 0.2;
      const horiz = 2.4 + (i % 4) * 0.9;
      this.fireballRockChunks.push({
        vx: Math.cos(a) * horiz,
        vy: 2.8 + (i % 5) * 1.1,
        vz: Math.sin(a) * horiz,
        rotSpeedX: 4.0 + (i % 3) * 1.5,
        rotSpeedY: 3.2 + (i % 4) * 1.2,
        scale: 0.6 + (i % 4) * 0.3,
      });
    }
    this.root.add(this.fireballRockChunksMesh);

    this.pointLight = new THREE.PointLight(config.startColor, 2.0, r * 5.5, 1.6);
    this.pointLight.position.set(0, 1.0, 0);
    this.root.add(this.pointLight);
  }

  private buildFlamePillar(config: FxEmitterConfig): void {
    const r = Math.max(0.6, config.areaRadius || 2.2);
    const h = Math.max(2.5, config.areaHeight || 8.0);

    const sealGeo = new THREE.PlaneGeometry(r * 2.4, r * 2.4);
    sealGeo.rotateX(-Math.PI / 2);
    this.pillarSealMesh = new THREE.Mesh(sealGeo, this.createRunicSealMaterial());
    this.pillarSealMesh.position.y = 0.04;
    this.pillarSealMesh.renderOrder = 8;
    this.root.add(this.pillarSealMesh);

    const colGeo = new THREE.CylinderGeometry(r * 0.32, r * 0.58, h, 28, 1, true);
    colGeo.translate(0, h * 0.5, 0);
    this.pillarColumnMesh = new THREE.Mesh(colGeo, this.createVolumetricFlameMaterial(3.5, 2.6));
    this.pillarColumnMesh.renderOrder = 10;
    this.root.add(this.pillarColumnMesh);

    const ringGeoA = new THREE.PlaneGeometry(r * 2.6, r * 2.6);
    ringGeoA.rotateX(-Math.PI / 2);
    this.pillarShockRingA = new THREE.Mesh(ringGeoA, this.createShockwaveRingMaterial());
    this.pillarShockRingA.position.y = 0.08;
    this.pillarShockRingA.renderOrder = 9;
    this.root.add(this.pillarShockRingA);

    const ringGeoB = new THREE.PlaneGeometry(r * 2.2, r * 2.2);
    ringGeoB.rotateX(-Math.PI / 2);
    this.pillarShockRingB = new THREE.Mesh(ringGeoB, this.createShockwaveRingMaterial());
    this.pillarShockRingB.position.y = 0.12;
    this.pillarShockRingB.renderOrder = 9;
    this.root.add(this.pillarShockRingB);

    const sparkCount = 24;
    const sparkGeo = this.createDoubleEndedSpindleGeometry(0.035, 0.11);
    const sparkMat = this.createVolumetricFlameMaterial(2.0, 3.5);
    this.pillarSparksMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, sparkCount);
    this.pillarSparksMesh.frustumCulled = false;
    this.shards = [];
    for (let i = 0; i < sparkCount; i++) {
      this.shards.push({
        angle: (i / sparkCount) * Math.PI * 2,
        radius: r * (0.2 + (i % 4) * 0.14),
        height: (i / sparkCount) * h,
        speed: 1.2 + (i % 4) * 0.35,
        bobPhase: i * 1.33,
        scale: 0.5 + (i % 3) * 0.3,
        tiltX: i * 0.6,
        tiltZ: i * 0.9,
      });
    }
    this.root.add(this.pillarSparksMesh);

    this.pointLight = new THREE.PointLight(config.startColor, 3.0, r * 5.8, 1.5);
    this.pointLight.position.set(0, 1.6, 0);
    this.root.add(this.pointLight);
  }

  private buildIceLances(config: FxEmitterConfig): void {
    const r = Math.max(0.7, config.areaRadius || 2.4);
    const h = Math.max(1.2, config.areaHeight || 3.8);

    const frostGeo = new THREE.PlaneGeometry(r * 2.5, r * 2.5);
    frostGeo.rotateX(-Math.PI / 2);
    this.iceFrostDisc = new THREE.Mesh(frostGeo, this.createRunicSealMaterial());
    this.iceFrostDisc.position.y = 0.04;
    this.iceFrostDisc.renderOrder = 7;
    this.root.add(this.iceFrostDisc);

    const spikeCount = 16;
    const spikeGeo = createSpikeGeometry(1234, true);
    const spikeMat = this.createIceLanceMaterial();
    this.iceSpikesMesh = new THREE.InstancedMesh(spikeGeo, spikeMat, spikeCount);
    this.iceSpikesMesh.frustumCulled = false;
    this.iceSpikeSpecs = [];

    this.iceSpikeSpecs.push({
      x: 0,
      z: 0,
      rotY: 0.2,
      tiltX: 0.04,
      tiltZ: -0.03,
      radius: r * 0.45,
      height: h,
      delay: 0.0,
    });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.18;
      const d = r * (0.32 + (i % 2) * 0.12);
      this.iceSpikeSpecs.push({
        x: Math.cos(a) * d,
        z: Math.sin(a) * d,
        rotY: a,
        tiltX: Math.sin(a) * 0.28,
        tiltZ: -Math.cos(a) * 0.28,
        radius: r * (0.28 + (i % 3) * 0.05),
        height: h * (0.65 + (i % 3) * 0.12),
        delay: 0.06 + i * 0.025,
      });
    }
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.35;
      const d = r * (0.62 + (i % 3) * 0.12);
      this.iceSpikeSpecs.push({
        x: Math.cos(a) * d,
        z: Math.sin(a) * d,
        rotY: a + 0.5,
        tiltX: Math.sin(a) * 0.42,
        tiltZ: -Math.cos(a) * 0.42,
        radius: r * (0.2 + (i % 2) * 0.05),
        height: h * (0.38 + (i % 3) * 0.1),
        delay: 0.14 + (i % 4) * 0.03,
      });
    }
    this.root.add(this.iceSpikesMesh);

    const debCount = 20;
    const debGeo = createChunkGeometry(555);
    debGeo.scale(r * 0.1, r * 0.1, r * 0.1);
    this.iceShardsMesh = new THREE.InstancedMesh(debGeo, spikeMat, debCount);
    this.iceShardsMesh.frustumCulled = false;
    this.iceShards = [];
    for (let i = 0; i < debCount; i++) {
      const a = (i / debCount) * Math.PI * 2 + (i % 3) * 0.22;
      const horiz = 2.8 + (i % 4) * 1.0;
      this.iceShards.push({
        vx: Math.cos(a) * horiz,
        vy: 2.6 + (i % 4) * 1.2,
        vz: Math.sin(a) * horiz,
        rotSpeedX: 4.5 + (i % 3) * 1.8,
        rotSpeedY: 3.8 + (i % 4) * 1.5,
        scale: 0.6 + (i % 3) * 0.25,
      });
    }
    this.root.add(this.iceShardsMesh);

    this.pointLight = new THREE.PointLight(config.startColor, 2.2, r * 4.6, 1.6);
    this.pointLight.position.set(0, h * 0.4, 0);
    this.root.add(this.pointLight);
  }

  private buildRockSpikes(config: FxEmitterConfig): void {
    const r = Math.max(0.7, config.areaRadius || 2.4);
    const h = Math.max(1.2, config.areaHeight || 3.6);

    const fissureGeo = new THREE.PlaneGeometry(r * 2.5, r * 2.5);
    fissureGeo.rotateX(-Math.PI / 2);
    this.rockFissureDisc = new THREE.Mesh(fissureGeo, this.createRunicSealMaterial());
    this.rockFissureDisc.position.y = 0.04;
    this.rockFissureDisc.renderOrder = 7;
    this.root.add(this.rockFissureDisc);

    const count = 16;
    const spikeGeo = createSpikeGeometry(9876, false);
    const spikeMat = this.createBasaltMagmaMaterial();
    this.rockSpikesMesh = new THREE.InstancedMesh(spikeGeo, spikeMat, count);
    this.rockSpikesMesh.frustumCulled = false;
    this.rockSpikeSpecs = [];

    this.rockSpikeSpecs.push({
      x: 0,
      z: 0,
      rotY: 0.1,
      tiltX: 0.05,
      tiltZ: -0.04,
      radius: r * 0.52,
      height: h,
      delay: 0.0,
    });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.22;
      const d = r * (0.34 + (i % 2) * 0.1);
      this.rockSpikeSpecs.push({
        x: Math.cos(a) * d,
        z: Math.sin(a) * d,
        rotY: a,
        tiltX: Math.sin(a) * 0.32,
        tiltZ: -Math.cos(a) * 0.32,
        radius: r * (0.34 + (i % 3) * 0.06),
        height: h * (0.68 + (i % 3) * 0.1),
        delay: 0.07 + i * 0.028,
      });
    }
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.4;
      const d = r * (0.64 + (i % 3) * 0.1);
      this.rockSpikeSpecs.push({
        x: Math.cos(a) * d,
        z: Math.sin(a) * d,
        rotY: a + 0.45,
        tiltX: Math.sin(a) * 0.48,
        tiltZ: -Math.cos(a) * 0.48,
        radius: r * (0.24 + (i % 2) * 0.06),
        height: h * (0.42 + (i % 3) * 0.1),
        delay: 0.15 + (i % 4) * 0.035,
      });
    }
    this.root.add(this.rockSpikesMesh);

    const debCount = 20;
    const debGeo = createChunkGeometry(789);
    debGeo.scale(r * 0.12, r * 0.12, r * 0.12);
    this.rockDebrisMesh = new THREE.InstancedMesh(debGeo, spikeMat, debCount);
    this.rockDebrisMesh.frustumCulled = false;
    this.rockDebris = [];
    for (let i = 0; i < debCount; i++) {
      const a = (i / debCount) * Math.PI * 2 + (i % 3) * 0.2;
      const horiz = 2.5 + (i % 4) * 0.85;
      this.rockDebris.push({
        vx: Math.cos(a) * horiz,
        vy: 2.7 + (i % 4) * 1.1,
        vz: Math.sin(a) * horiz,
        rotSpeedX: 4.2 + (i % 3) * 1.5,
        rotSpeedY: 3.5 + (i % 4) * 1.2,
        scale: 0.65 + (i % 3) * 0.25,
      });
    }
    this.root.add(this.rockDebrisMesh);

    this.pointLight = new THREE.PointLight(config.startColor, 2.4, r * 4.8, 1.6);
    this.pointLight.position.set(0, h * 0.4, 0);
    this.root.add(this.pointLight);
  }

  private buildArcaneMissiles(config: FxEmitterConfig): void {
    const r = Math.max(0.7, config.areaRadius || 2.4);
    const h = Math.max(1.0, config.areaHeight || 3.0);

    const missileCount = 5;
    const missileGeo = new THREE.IcosahedronGeometry(r * 0.15, 2);
    const missileMat = this.createPortalVortexMaterial();
    this.missilesMesh = new THREE.InstancedMesh(missileGeo, missileMat, missileCount);
    this.missilesMesh.frustumCulled = false;
    this.root.add(this.missilesMesh);

    const burstCount = 30;
    const burstGeo = this.createDoubleEndedSpindleGeometry(0.042, 0.12);
    const burstMat = this.createCrystalShaderMaterial();
    this.missileBurstMesh = new THREE.InstancedMesh(burstGeo, burstMat, burstCount);
    this.missileBurstMesh.frustumCulled = false;
    this.root.add(this.missileBurstMesh);

    this.pointLight = new THREE.PointLight(config.startColor, 2.2, r * 4.5, 1.6);
    this.pointLight.position.set(0, h * 0.5, 0);
    this.root.add(this.pointLight);
  }

  private buildSpiritBlades(config: FxEmitterConfig): void {
    const r = Math.max(0.7, config.areaRadius || 2.2);

    const bladeCount = 6;
    const bladeGeo = createSpectralBladeGeometry();
    const bladeMat = this.createSpectralBladeMaterial();
    this.bladesMesh = new THREE.InstancedMesh(bladeGeo, bladeMat, bladeCount);
    this.bladesMesh.frustumCulled = false;
    this.root.add(this.bladesMesh);

    const ringGeo = new THREE.PlaneGeometry(r * 2.6, r * 2.6);
    ringGeo.rotateX(-Math.PI / 2);
    this.bladeShockRing = new THREE.Mesh(ringGeo, this.createShockwaveRingMaterial());
    this.bladeShockRing.position.y = 0.85;
    this.bladeShockRing.renderOrder = 10;
    this.root.add(this.bladeShockRing);

    const shardCount = 18;
    const shardGeo = this.createDoubleEndedSpindleGeometry(0.038, 0.1);
    const shardMat = this.createCrystalShaderMaterial();
    this.shardMesh = new THREE.InstancedMesh(shardGeo, shardMat, shardCount);
    this.shardMesh.frustumCulled = false;
    this.shards = [];
    for (let i = 0; i < shardCount; i++) {
      this.shards.push({
        angle: (i / shardCount) * Math.PI * 2,
        radius: r * (0.85 + (i % 3) * 0.15),
        height: 0.65 + ((i % 5) - 2) * 0.12,
        speed: 1.1 + (i % 4) * 0.25,
        bobPhase: i * 1.4,
        scale: 0.5 + (i % 3) * 0.25,
        tiltX: i * 0.7,
        tiltZ: i * 1.1,
      });
    }
    this.root.add(this.shardMesh);

    this.pointLight = new THREE.PointLight(config.startColor, 2.5, r * 4.8, 1.6);
    this.pointLight.position.set(0, 1.1, 0);
    this.root.add(this.pointLight);
  }

  // ---------------------------------------------------------------------------
  // PER-FRAME ANIMATION UPDATE (ZERO ALLOCATIONS)
  // ---------------------------------------------------------------------------

  public update(dt: number, config: FxEmitterConfig): void {
    const spd = Math.max(0.1, config.speed || 1.0);
    this.elapsed += dt;
    this.uTime.value = this.elapsed;

    // Smoothly decay burst flare
    if (this.burstEnergy > 0.001) {
      this.burstEnergy = Math.max(0, this.burstEnergy - dt * 1.45);
    }
    this.uBurst.value = this.burstEnergy;

    const r = Math.max(0.6, config.areaRadius || 2.0);
    const h = Math.max(1.0, config.areaHeight || 3.5);
    const em = Math.max(0.2, config.emissiveIntensity || 1.8);

    if (this.preset === 'dimensionalPortal') {
      if (this.ringOuter) {
        this.ringOuter.rotation.z = this.elapsed * 0.35 * spd;
      }
      if (this.ringInner) {
        this.ringInner.rotation.z = -this.elapsed * 0.9 * spd;
        const s = 1 + Math.sin(this.elapsed * 3.2 * spd) * 0.025 + this.burstEnergy * 0.08;
        this.ringInner.scale.setScalar(s);
      }
      if (this.runeRingMesh) {
        const count = this.runeRingMesh.count;
        const spin = this.elapsed * 0.55 * spd;
        for (let i = 0; i < count; i++) {
          const a = (i / count) * Math.PI * 2 + spin;
          const rad = r * (1.07 + Math.sin(this.elapsed * 2.4 + i) * 0.03 + this.burstEnergy * 0.12);
          _dummy.position.set(Math.cos(a) * rad, Math.sin(a) * rad, Math.sin(this.elapsed * 2.0 + i * 1.3) * 0.08);
          _euler.set(0, 0, a + Math.PI * 0.5);
          _dummy.quaternion.setFromEuler(_euler);
          _dummy.scale.setScalar(1 + this.burstEnergy * 0.25);
          _dummy.updateMatrix();
          this.runeRingMesh.setMatrixAt(i, _dummy.matrix);
        }
        this.runeRingMesh.instanceMatrix.needsUpdate = true;
      }
      if (this.shardMesh) {
        for (let i = 0; i < this.shards.length; i++) {
          const s = this.shards[i];
          const a = s.angle + this.elapsed * s.speed * spd;
          const rad = s.radius * (1 + Math.sin(this.elapsed * 2.0 + s.bobPhase) * 0.08);
          _dummy.position.set(
            Math.cos(a) * rad,
            Math.sin(a) * rad,
            s.height + Math.cos(this.elapsed * 1.7 + s.bobPhase) * 0.18
          );
          _euler.set(this.elapsed * 1.8 + s.tiltX, this.elapsed * 2.2, s.tiltZ);
          _dummy.quaternion.setFromEuler(_euler);
          _dummy.scale.setScalar(s.scale * (0.85 + 0.25 * Math.sin(this.elapsed * 3.5 + s.bobPhase)));
          _dummy.updateMatrix();
          this.shardMesh.setMatrixAt(i, _dummy.matrix);
        }
        this.shardMesh.instanceMatrix.needsUpdate = true;
      }
      if (this.pointLight) {
        this.pointLight.intensity = (1.6 + em * 0.8 + Math.sin(this.elapsed * 4.2) * 0.35 + this.burstEnergy * 2.5);
      }
      return;
    }

    if (this.preset === 'arcaneSigil') {
      if (config.burstInterval > 0.2) {
        this.cycleTimer += dt;
        if (this.cycleTimer >= config.burstInterval) {
          this.cycleTimer = 0;
          this.burstEnergy = 0.85;
        }
      }
      if (this.sigilInnerMesh) {
        this.sigilInnerMesh.rotation.y = -this.elapsed * 0.45 * spd;
        this.sigilInnerMesh.position.y = 0.14 + Math.sin(this.elapsed * 2.2) * 0.04;
      }
      if (this.shardMesh) {
        for (let i = 0; i < this.shards.length; i++) {
          const s = this.shards[i];
          const yNorm = (s.height / h + this.elapsed * 0.28 * spd * s.speed) % 1.0;
          const a = s.angle + this.elapsed * 0.75 * spd * s.speed;
          const rad = s.radius * (1 - yNorm * 0.22);
          const fadeScale = Math.sin(yNorm * Math.PI) * s.scale;
          _dummy.position.set(Math.cos(a) * rad, 0.12 + yNorm * h, Math.sin(a) * rad);
          _euler.set(this.elapsed * 2.0 + s.tiltX, a, s.tiltZ);
          _dummy.quaternion.setFromEuler(_euler);
          _dummy.scale.setScalar(Math.max(0.001, fadeScale));
          _dummy.updateMatrix();
          this.shardMesh.setMatrixAt(i, _dummy.matrix);
        }
        this.shardMesh.instanceMatrix.needsUpdate = true;
      }
      if (this.pointLight) {
        this.pointLight.intensity = 1.4 + em * 0.65 + this.burstEnergy * 2.0;
      }
      return;
    }

    if (this.preset === 'crystalEruption') {
      const cycleLen = config.burstInterval > 0.5 ? config.burstInterval : 4.8;
      this.cycleTimer = (this.cycleTimer + dt * spd) % cycleLen;
      const phase = this.cycleTimer / cycleLen; // 0..1

      if (this.crystalMesh) {
        for (let i = 0; i < this.crystalSpecs.length; i++) {
          const sp = this.crystalSpecs[i];
          let grow = 1.0;
          if (phase < 0.16) {
            // Snappy staggered eruption out of ground
            const localT = THREE.MathUtils.clamp((phase - sp.delay * 0.35) / 0.12, 0, 1);
            // Overshoot back-out curve
            const inv = 1 - localT;
            grow = localT <= 0 ? 0.001 : 1 - inv * inv * inv;
          } else if (phase < 0.76) {
            // Hum & crystalline harmonic pulse
            grow = 1.0 + Math.sin(this.elapsed * 4.5 + i * 0.9) * 0.035 + this.burstEnergy * 0.12;
          } else {
            // Smooth shatter-retract back into earth
            const retractT = THREE.MathUtils.clamp((phase - 0.76 - sp.delay * 0.25) / 0.18, 0, 1);
            grow = Math.max(0.001, 1 - retractT * retractT);
          }

          _dummy.position.set(sp.x, 0, sp.z);
          _euler.set(sp.tiltX, sp.rotY, sp.tiltZ, 'YXZ');
          _dummy.quaternion.setFromEuler(_euler);
          const xzScale = sp.radius * (0.25 + 0.75 * grow);
          _dummy.scale.set(xzScale, sp.height * grow, xzScale);
          _dummy.updateMatrix();
          this.crystalMesh.setMatrixAt(i, _dummy.matrix);
        }
        this.crystalMesh.instanceMatrix.needsUpdate = true;
      }

      if (this.shardMesh) {
        for (let i = 0; i < this.shards.length; i++) {
          const s = this.shards[i];
          const a = s.angle + this.elapsed * s.speed * spd;
          const bob = Math.sin(this.elapsed * 2.8 + s.bobPhase) * 0.25;
          _dummy.position.set(Math.cos(a) * s.radius, Math.max(0.15, s.height + bob), Math.sin(a) * s.radius);
          _euler.set(this.elapsed * 2.4 + s.tiltX, this.elapsed * 1.9, s.tiltZ);
          _dummy.quaternion.setFromEuler(_euler);
          _dummy.scale.setScalar(s.scale * (0.75 + 0.3 * Math.sin(this.elapsed * 4.0 + s.bobPhase)));
          _dummy.updateMatrix();
          this.shardMesh.setMatrixAt(i, _dummy.matrix);
        }
        this.shardMesh.instanceMatrix.needsUpdate = true;
      }

      if (this.pointLight) {
        const eruptFlash = phase < 0.2 ? 1.5 : 0;
        this.pointLight.intensity = 1.4 + em * 0.7 + eruptFlash + this.burstEnergy * 1.8;
      }
      return;
    }

    if (this.preset === 'energyPillar') {
      if (config.burstInterval > 0.2) {
        this.cycleTimer += dt;
        if (this.cycleTimer >= config.burstInterval) {
          this.cycleTimer = 0;
          this.burstEnergy = 0.9;
        }
      }
      const pulseScale = 1 + Math.sin(this.elapsed * 7.5 * spd) * 0.04 + this.burstEnergy * 0.22;
      if (this.helixA) {
        this.helixA.rotation.y = this.elapsed * 2.8 * spd;
        this.helixA.scale.set(pulseScale, 1, pulseScale);
      }
      if (this.helixB) {
        this.helixB.rotation.y = -this.elapsed * 2.1 * spd;
        this.helixB.scale.set(pulseScale, 1, pulseScale);
      }
      if (this.curtainMesh) {
        this.curtainMesh.scale.set(pulseScale, 1, pulseScale);
      }
      if (this.shardMesh) {
        for (let i = 0; i < this.shards.length; i++) {
          const s = this.shards[i];
          const yNorm = (s.height / h + this.elapsed * 0.42 * spd * (0.6 + (i % 3) * 0.2)) % 1.0;
          const a = s.angle + this.elapsed * s.speed * spd;
          const rad = s.radius * (0.72 + 0.35 * Math.sin(yNorm * Math.PI));
          _dummy.position.set(Math.cos(a) * rad, yNorm * h, Math.sin(a) * rad);
          _euler.set(this.elapsed * 3.0, a, s.tiltZ);
          _dummy.quaternion.setFromEuler(_euler);
          _dummy.scale.setScalar(Math.max(0.001, Math.sin(yNorm * Math.PI) * s.scale));
          _dummy.updateMatrix();
          this.shardMesh.setMatrixAt(i, _dummy.matrix);
        }
        this.shardMesh.instanceMatrix.needsUpdate = true;
      }
      if (this.pointLight) {
        this.pointLight.intensity = 2.0 + em * 0.95 + Math.sin(this.elapsed * 9.0) * 0.35 + this.burstEnergy * 2.8;
      }
      return;
    }

    if (this.preset === 'voidVortex') {
      this.uProgress.value = 0.0; // keep Fresnel corona permanently visible
      if (this.vortexCorona) {
        const s = 1 + Math.sin(this.elapsed * 3.8 * spd) * 0.06 + this.burstEnergy * 0.22;
        this.vortexCorona.scale.setScalar(s);
      }
      if (this.vortexHalo) {
        this.vortexHalo.rotation.z = this.elapsed * 1.15 * spd;
        this.vortexHalo.rotation.x = 0.68 + Math.sin(this.elapsed * 0.9) * 0.14;
      }
      if (this.shardMesh) {
        for (let i = 0; i < this.shards.length; i++) {
          const s = this.shards[i];
          // Spiral inward toward singularity, accelerate near center, then respawn on rim
          s.radius -= dt * 0.24 * spd * (0.6 + (1.2 - s.radius) * 1.1);
          if (s.radius < 0.24) {
            s.radius = 1.12 + (i % 4) * 0.06;
          }
          const angVel = s.speed * spd * (0.9 + (1.2 - s.radius) * 2.4);
          s.angle += dt * angVel;
          const worldRad = s.radius * r;
          const funnelY = -Math.exp(-s.radius * s.radius * 3.2) * r * 0.32 + s.height * s.radius;
          _dummy.position.set(Math.cos(s.angle) * worldRad, funnelY, Math.sin(s.angle) * worldRad);
          _euler.set(this.elapsed * 2.6 + s.tiltX, s.angle, this.elapsed * 1.8 + s.tiltZ);
          _dummy.quaternion.setFromEuler(_euler);
          const sc = s.scale * Math.min(1, (s.radius - 0.22) * 3.5);
          _dummy.scale.setScalar(Math.max(0.001, sc));
          _dummy.updateMatrix();
          this.shardMesh.setMatrixAt(i, _dummy.matrix);
        }
        this.shardMesh.instanceMatrix.needsUpdate = true;
      }
      if (this.pointLight) {
        this.pointLight.intensity = 1.8 + em * 0.8 + Math.sin(this.elapsed * 5.0) * 0.4 + this.burstEnergy * 2.6;
      }
      return;
    }

    if (this.preset === 'meteorStrike') {
      const cycleLen = config.burstInterval > 0.8 ? config.burstInterval : 3.8;
      const prevPhase = this.meteorCyclePhase;
      this.meteorCyclePhase = (this.meteorCyclePhase + (dt * spd) / cycleLen) % 1.0;

      // Impact occurs at phase = 0.42
      const impactPhase = 0.42;
      if (prevPhase < impactPhase && this.meteorCyclePhase >= impactPhase) {
        this.meteorImpactAge = 0;
        this.burstEnergy = 1.0;
      }
      this.meteorImpactAge += dt * spd;

      if (this.meteorGroup) {
        if (this.meteorCyclePhase < impactPhase) {
          this.meteorGroup.visible = true;
          const t = this.meteorCyclePhase / impactPhase; // 0 -> 1 descent
          const easeT = t * t; // accelerating fall
          const dropY = (1 - easeT) * h + 0.15;
          const offsetX = (1 - easeT) * h * 0.36;
          this.meteorGroup.position.set(offsetX, dropY, 0);
          // Spin rock core child
          if (this.meteorGroup.children[0]) {
            this.meteorGroup.children[0].rotation.x += dt * 6;
            this.meteorGroup.children[0].rotation.y += dt * 4.5;
          }
        } else {
          this.meteorGroup.visible = false;
        }
      }

      const blastDur = 1.35;
      const blastNorm = THREE.MathUtils.clamp(this.meteorImpactAge / blastDur, 0, 1);
      this.uProgress.value = blastNorm;

      if (this.meteorDome) {
        if (this.meteorImpactAge < blastDur) {
          this.meteorDome.visible = true;
          const easeOut = 1 - Math.pow(1 - blastNorm, 3);
          this.meteorDome.scale.setScalar(0.15 + easeOut * 1.15);
        } else {
          this.meteorDome.visible = false;
        }
      }

      if (this.meteorShockRing) {
        if (this.meteorImpactAge < blastDur * 0.85) {
          this.meteorShockRing.visible = true;
          const rNorm = THREE.MathUtils.clamp(this.meteorImpactAge / (blastDur * 0.85), 0, 1);
          const easeOut = 1 - Math.pow(1 - rNorm, 2.5);
          this.meteorShockRing.scale.setScalar(0.2 + easeOut * r * 1.45);
          (this.meteorShockRing.material as THREE.MeshBasicMaterial).opacity = (1 - rNorm) * 0.9;
        } else {
          this.meteorShockRing.visible = false;
        }
      }

      if (this.meteorDebrisMesh) {
        const active = this.meteorImpactAge < 1.6;
        for (let i = 0; i < this.meteorDebris.length; i++) {
          const d = this.meteorDebris[i];
          if (!active) {
            _dummy.scale.setScalar(0.0001);
            _dummy.position.set(0, -50, 0);
          } else {
            const t = this.meteorImpactAge;
            const y = Math.max(0.06, d.vy * t - 4.9 * t * t);
            const fade = Math.max(0.001, (1 - t / 1.6) * d.scale);
            _dummy.position.set(d.vx * t, y, d.vz * t);
            _euler.set(d.rotSpeedX * t, d.rotSpeedY * t, 0);
            _dummy.quaternion.setFromEuler(_euler);
            _dummy.scale.setScalar(fade);
          }
          _dummy.updateMatrix();
          this.meteorDebrisMesh.setMatrixAt(i, _dummy.matrix);
        }
        this.meteorDebrisMesh.instanceMatrix.needsUpdate = true;
      }

      if (this.pointLight) {
        const blastGlow = this.meteorImpactAge < blastDur ? (1 - blastNorm) * 5.2 : 0;
        this.pointLight.intensity = 1.0 + em * 0.4 + blastGlow;
      }
      return;
    }

    if (this.preset === 'fireball') {
      this.updateFireball(dt, config, r, h, em, spd);
      return;
    }
    if (this.preset === 'flamePillar') {
      this.updateFlamePillar(dt, config, r, h, em, spd);
      return;
    }
    if (this.preset === 'iceLances') {
      this.updateIceLances(dt, config, r, h, em, spd);
      return;
    }
    if (this.preset === 'rockSpikes') {
      this.updateRockSpikes(dt, config, r, h, em, spd);
      return;
    }
    if (this.preset === 'arcaneMissiles') {
      this.updateArcaneMissiles(dt, config, r, h, em, spd);
      return;
    }
    if (this.preset === 'spiritBlades') {
      this.updateSpiritBlades(dt, config, r, h, em, spd);
      return;
    }
  }

  private updateFireball(dt: number, config: FxEmitterConfig, r: number, h: number, em: number, spd: number): void {
    const cycleLen = config.burstInterval > 0.8 ? config.burstInterval : 3.2;
    this.fireballCyclePhase = (this.fireballCyclePhase + (dt * spd) / cycleLen) % 1.0;
    const phase = this.fireballCyclePhase;
    const impactPhase = 0.38;

    const inFlight = phase < impactPhase;
    const impactAge = inFlight ? 0 : (phase - impactPhase) * cycleLen;
    const postImpactNorm = THREE.MathUtils.clamp(impactAge / (cycleLen * (1 - impactPhase)), 0, 1);
    this.uProgress.value = postImpactNorm;

    if (this.fireballGroup) {
      if (inFlight) {
        this.fireballGroup.visible = true;
        const t = phase / impactPhase;
        const flightX = (1 - t) * -r * 1.8;
        const flightY = 0.12 + Math.sin((1 - t) * Math.PI * 0.5) * h * 0.85;
        const flightZ = (1 - t) * -r * 1.8;
        this.fireballGroup.position.set(flightX, flightY, flightZ);
        if (this.fireballCoreMesh) {
          this.fireballCoreMesh.rotation.x += dt * 6.5;
          this.fireballCoreMesh.rotation.y += dt * 5.0;
        }
      } else {
        this.fireballGroup.visible = false;
      }
    }

    if (this.fireballTailMesh) {
      if (inFlight) {
        this.fireballTailMesh.visible = true;
        const t = phase / impactPhase;
        const count = this.fireballTailMesh.count;
        for (let i = 0; i < count; i++) {
          const lag = (i / count) * 0.16;
          const trailT = Math.max(0, t - lag);
          const px = (1 - trailT) * -r * 1.8 + Math.sin(this.elapsed * 12 + i) * 0.12;
          const py = 0.12 + Math.sin((1 - trailT) * Math.PI * 0.5) * h * 0.85 + Math.cos(this.elapsed * 10 + i) * 0.12;
          const pz = (1 - trailT) * -r * 1.8 + Math.sin(this.elapsed * 8 + i * 2) * 0.12;
          const sc = (1 - i / count) * 0.85;
          _dummy.position.set(px, py, pz);
          _euler.set(this.elapsed * 4 + i, this.elapsed * 3, 0);
          _dummy.quaternion.setFromEuler(_euler);
          _dummy.scale.setScalar(Math.max(0.001, sc));
          _dummy.updateMatrix();
          this.fireballTailMesh.setMatrixAt(i, _dummy.matrix);
        }
        this.fireballTailMesh.instanceMatrix.needsUpdate = true;
      } else {
        this.fireballTailMesh.visible = false;
      }
    }

    if (this.fireballGroundDisc) {
      this.fireballGroundDisc.visible = !inFlight && postImpactNorm < 0.95;
      if (this.fireballGroundDisc.visible) {
        const sc = 0.4 + Math.min(1.0, postImpactNorm * 4.0) * 0.6;
        this.fireballGroundDisc.scale.setScalar(sc);
      }
    }

    if (this.fireballShockRing) {
      this.fireballShockRing.visible = !inFlight && postImpactNorm < 0.75;
      if (this.fireballShockRing.visible) {
        const rNorm = postImpactNorm / 0.75;
        const easeOut = 1 - Math.pow(1 - rNorm, 2.5);
        this.fireballShockRing.scale.setScalar(0.2 + easeOut * r * 1.5);
      }
    }

    if (this.fireballRockChunksMesh) {
      const active = !inFlight && impactAge < 1.5;
      for (let i = 0; i < this.fireballRockChunks.length; i++) {
        const d = this.fireballRockChunks[i];
        if (!active) {
          _dummy.scale.setScalar(0.0001);
          _dummy.position.set(0, -50, 0);
        } else {
          const t = impactAge;
          const y = Math.max(0.06, d.vy * t - 4.9 * t * t);
          const fade = Math.max(0.001, (1 - t / 1.5) * d.scale);
          _dummy.position.set(d.vx * t, y, d.vz * t);
          _euler.set(d.rotSpeedX * t, d.rotSpeedY * t, 0);
          _dummy.quaternion.setFromEuler(_euler);
          _dummy.scale.setScalar(fade);
        }
        _dummy.updateMatrix();
        this.fireballRockChunksMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.fireballRockChunksMesh.instanceMatrix.needsUpdate = true;
    }

    if (this.pointLight) {
      if (inFlight) {
        this.pointLight.intensity = 1.6 + em * 0.7 + Math.sin(this.elapsed * 12) * 0.4;
      } else {
        const blast = (1 - postImpactNorm) * 4.5;
        this.pointLight.intensity = 0.8 + em * 0.3 + blast;
      }
    }
  }

  private updateFlamePillar(dt: number, config: FxEmitterConfig, r: number, h: number, em: number, spd: number): void {
    const cycleLen = config.burstInterval > 0.8 ? config.burstInterval : 3.5;
    this.pillarCyclePhase = (this.pillarCyclePhase + (dt * spd) / cycleLen) % 1.0;
    const phase = this.pillarCyclePhase;

    if (this.pillarSealMesh) {
      this.pillarSealMesh.rotation.y = this.elapsed * 0.65 * spd;
      const pulse = 1.0 + Math.sin(this.elapsed * 6.0) * 0.05 + this.burstEnergy * 0.15;
      this.pillarSealMesh.scale.setScalar(pulse);
    }

    if (this.pillarColumnMesh) {
      let colScaleY = 0.001;
      let colScaleXZ = 1.0;
      if (phase < 0.18) {
        colScaleY = 0.001;
      } else if (phase < 0.4) {
        const t = (phase - 0.18) / 0.22;
        const inv = 1 - t;
        colScaleY = Math.min(1.05, 1 - inv * inv * inv * 1.1);
        colScaleXZ = 0.85 + t * 0.25;
      } else if (phase < 0.75) {
        colScaleY = 1.0 + Math.sin(this.elapsed * 8.0) * 0.04 + this.burstEnergy * 0.12;
        colScaleXZ = 1.0 + Math.cos(this.elapsed * 6.0) * 0.05;
      } else {
        const t = (phase - 0.75) / 0.25;
        colScaleY = Math.max(0.001, (1 - t * t) * 1.0);
        colScaleXZ = Math.max(0.1, 1 - t * 0.6);
      }
      this.pillarColumnMesh.scale.set(colScaleXZ, colScaleY, colScaleXZ);
      this.pillarColumnMesh.rotation.y = -this.elapsed * 2.4 * spd;
    }

    const ringT = THREE.MathUtils.clamp((phase - 0.2) / 0.65, 0, 1);
    this.uProgress.value = ringT;
    if (this.pillarShockRingA) {
      const active = phase >= 0.2 && phase < 0.85;
      this.pillarShockRingA.visible = active;
      if (active) {
        const ease = 1 - Math.pow(1 - ringT, 2.0);
        this.pillarShockRingA.scale.setScalar(0.2 + ease * r * 1.4);
      }
    }
    if (this.pillarShockRingB) {
      const ringTB = THREE.MathUtils.clamp((phase - 0.3) / 0.6, 0, 1);
      const active = phase >= 0.3 && phase < 0.9;
      this.pillarShockRingB.visible = active;
      if (active) {
        const ease = 1 - Math.pow(1 - ringTB, 2.0);
        this.pillarShockRingB.scale.setScalar(0.2 + ease * r * 1.2);
      }
    }

    if (this.pillarSparksMesh) {
      const erupting = phase >= 0.18 && phase < 0.85;
      for (let i = 0; i < this.shards.length; i++) {
        const s = this.shards[i];
        if (!erupting) {
          _dummy.scale.setScalar(0.0001);
          _dummy.position.set(0, -50, 0);
        } else {
          const yNorm = (s.height / h + this.elapsed * 0.45 * spd * s.speed) % 1.0;
          const a = s.angle + this.elapsed * 1.2 * spd;
          const rad = s.radius * (0.8 + 0.35 * Math.sin(yNorm * Math.PI));
          _dummy.position.set(Math.cos(a) * rad, 0.15 + yNorm * h, Math.sin(a) * rad);
          _euler.set(this.elapsed * 3.5 + s.tiltX, a, s.tiltZ);
          _dummy.quaternion.setFromEuler(_euler);
          _dummy.scale.setScalar(Math.max(0.001, Math.sin(yNorm * Math.PI) * s.scale));
        }
        _dummy.updateMatrix();
        this.pillarSparksMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.pillarSparksMesh.instanceMatrix.needsUpdate = true;
    }

    if (this.pointLight) {
      const blast = phase >= 0.2 && phase < 0.75 ? 3.8 : 0.8;
      this.pointLight.intensity = blast + em * 0.8 + Math.sin(this.elapsed * 8.0) * 0.4;
    }
  }

  private updateIceLances(dt: number, config: FxEmitterConfig, r: number, h: number, em: number, spd: number): void {
    const cycleLen = config.burstInterval > 0.8 ? config.burstInterval : 3.6;
    this.iceCyclePhase = (this.iceCyclePhase + (dt * spd) / cycleLen) % 1.0;
    const phase = this.iceCyclePhase;

    if (this.iceFrostDisc) {
      this.iceFrostDisc.rotation.y = this.elapsed * 0.2 * spd;
      const pulse = 1.0 + Math.sin(this.elapsed * 4.0) * 0.04;
      this.iceFrostDisc.scale.setScalar(pulse);
    }

    if (this.iceSpikesMesh) {
      for (let i = 0; i < this.iceSpikeSpecs.length; i++) {
        const sp = this.iceSpikeSpecs[i];
        let grow = 1.0;
        if (phase < 0.15) {
          grow = 0.001;
        } else if (phase < 0.35) {
          const t = THREE.MathUtils.clamp((phase - 0.15 - sp.delay * 0.3) / 0.12, 0, 1);
          const inv = 1 - t;
          grow = t <= 0 ? 0.001 : 1 - inv * inv * inv;
        } else if (phase < 0.72) {
          grow = 1.0 + Math.sin(this.elapsed * 5.0 + i) * 0.025 + this.burstEnergy * 0.08;
        } else {
          const t = THREE.MathUtils.clamp((phase - 0.72 - sp.delay * 0.2) / 0.18, 0, 1);
          grow = Math.max(0.001, 1 - t * t);
        }
        _dummy.position.set(sp.x, 0, sp.z);
        _euler.set(sp.tiltX, sp.rotY, sp.tiltZ, 'YXZ');
        _dummy.quaternion.setFromEuler(_euler);
        const xz = sp.radius * (0.3 + 0.7 * grow);
        _dummy.scale.set(xz, sp.height * grow, xz);
        _dummy.updateMatrix();
        this.iceSpikesMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.iceSpikesMesh.instanceMatrix.needsUpdate = true;
    }

    if (this.iceShardsMesh) {
      const shatterPhase = 0.68;
      const active = phase >= shatterPhase && phase < 0.98;
      const t = active ? (phase - shatterPhase) * cycleLen : 0;
      for (let i = 0; i < this.iceShards.length; i++) {
        const d = this.iceShards[i];
        if (!active) {
          _dummy.scale.setScalar(0.0001);
          _dummy.position.set(0, -50, 0);
        } else {
          const y = Math.max(0.04, d.vy * t - 5.5 * t * t);
          const fade = Math.max(0.001, (1 - t / 1.4) * d.scale);
          _dummy.position.set(d.vx * t, y, d.vz * t);
          _euler.set(d.rotSpeedX * t, d.rotSpeedY * t, 0);
          _dummy.quaternion.setFromEuler(_euler);
          _dummy.scale.setScalar(fade);
        }
        _dummy.updateMatrix();
        this.iceShardsMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.iceShardsMesh.instanceMatrix.needsUpdate = true;
    }

    if (this.pointLight) {
      const flash = phase >= 0.15 && phase < 0.35 ? 2.5 : 0;
      this.pointLight.intensity = 1.4 + em * 0.6 + flash;
    }
  }

  private updateRockSpikes(dt: number, config: FxEmitterConfig, r: number, h: number, em: number, spd: number): void {
    const cycleLen = config.burstInterval > 0.8 ? config.burstInterval : 3.8;
    this.rockCyclePhase = (this.rockCyclePhase + (dt * spd) / cycleLen) % 1.0;
    const phase = this.rockCyclePhase;

    if (this.rockFissureDisc) {
      this.rockFissureDisc.rotation.y = -this.elapsed * 0.15 * spd;
      const pulse = 1.0 + Math.sin(this.elapsed * 3.5) * 0.05 + this.burstEnergy * 0.15;
      this.rockFissureDisc.scale.setScalar(pulse);
    }

    if (this.rockSpikesMesh) {
      for (let i = 0; i < this.rockSpikeSpecs.length; i++) {
        const sp = this.rockSpikeSpecs[i];
        let grow = 1.0;
        if (phase < 0.15) {
          grow = 0.001;
        } else if (phase < 0.38) {
          const t = THREE.MathUtils.clamp((phase - 0.15 - sp.delay * 0.35) / 0.14, 0, 1);
          const inv = 1 - t;
          grow = t <= 0 ? 0.001 : 1 - inv * inv * inv;
        } else if (phase < 0.74) {
          grow = 1.0 + Math.sin(this.elapsed * 4.2 + i * 0.8) * 0.03 + this.burstEnergy * 0.08;
        } else {
          const t = THREE.MathUtils.clamp((phase - 0.74 - sp.delay * 0.2) / 0.2, 0, 1);
          grow = Math.max(0.001, 1 - t * t);
        }
        _dummy.position.set(sp.x, 0, sp.z);
        _euler.set(sp.tiltX, sp.rotY, sp.tiltZ, 'YXZ');
        _dummy.quaternion.setFromEuler(_euler);
        const xz = sp.radius * (0.35 + 0.65 * grow);
        _dummy.scale.set(xz, sp.height * grow, xz);
        _dummy.updateMatrix();
        this.rockSpikesMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.rockSpikesMesh.instanceMatrix.needsUpdate = true;
    }

    if (this.rockDebrisMesh) {
      const shatterPhase = 0.7;
      const active = phase >= shatterPhase && phase < 0.98;
      const t = active ? (phase - shatterPhase) * cycleLen : 0;
      for (let i = 0; i < this.rockDebris.length; i++) {
        const d = this.rockDebris[i];
        if (!active) {
          _dummy.scale.setScalar(0.0001);
          _dummy.position.set(0, -50, 0);
        } else {
          const y = Math.max(0.05, d.vy * t - 4.9 * t * t);
          const fade = Math.max(0.001, (1 - t / 1.5) * d.scale);
          _dummy.position.set(d.vx * t, y, d.vz * t);
          _euler.set(d.rotSpeedX * t, d.rotSpeedY * t, 0);
          _dummy.quaternion.setFromEuler(_euler);
          _dummy.scale.setScalar(fade);
        }
        _dummy.updateMatrix();
        this.rockDebrisMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.rockDebrisMesh.instanceMatrix.needsUpdate = true;
    }

    if (this.pointLight) {
      const heaveFlash = phase >= 0.15 && phase < 0.38 ? 2.8 : 0;
      this.pointLight.intensity = 1.5 + em * 0.7 + heaveFlash;
    }
  }

  private updateArcaneMissiles(dt: number, config: FxEmitterConfig, r: number, h: number, em: number, spd: number): void {
    const cycleLen = config.burstInterval > 0.8 ? config.burstInterval : 3.0;
    this.missileCyclePhase = (this.missileCyclePhase + (dt * spd) / cycleLen) % 1.0;
    const phase = this.missileCyclePhase;

    if (this.missilesMesh) {
      const count = this.missilesMesh.count;
      for (let i = 0; i < count; i++) {
        const offset = (i / count) * 0.25;
        const t = (phase + offset) % 1.0;
        const helixR = r * (1 - t * 0.85);
        const a = t * Math.PI * 4.0 + (i / count) * Math.PI * 2.0;
        const my = 0.2 + (1 - t) * h * 0.75 + Math.sin(t * Math.PI * 6.0) * 0.15;
        _dummy.position.set(Math.cos(a) * helixR, my, Math.sin(a) * helixR);
        _euler.set(this.elapsed * 5.0 + i, a, this.elapsed * 4.0);
        _dummy.quaternion.setFromEuler(_euler);
        const sc = (1 - t * 0.35) * (0.8 + 0.2 * Math.sin(this.elapsed * 10 + i));
        _dummy.scale.setScalar(Math.max(0.001, sc));
        _dummy.updateMatrix();
        this.missilesMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.missilesMesh.instanceMatrix.needsUpdate = true;
    }

    if (this.missileBurstMesh) {
      const count = this.missileBurstMesh.count;
      for (let i = 0; i < count; i++) {
        const mIdx = i % 5;
        const lag = (i / count) * 0.18;
        const t = Math.max(0, (phase + (mIdx / 5) * 0.25 - lag) % 1.0);
        const helixR = r * (1 - t * 0.85) * (0.9 + Math.sin(i * 1.5) * 0.2);
        const a = t * Math.PI * 4.0 + (mIdx / 5) * Math.PI * 2.0;
        const my = 0.2 + (1 - t) * h * 0.75 + Math.cos(i * 2.2) * 0.12;
        _dummy.position.set(Math.cos(a) * helixR, my, Math.sin(a) * helixR);
        _euler.set(this.elapsed * 3.0 + i, this.elapsed * 2.5, 0);
        _dummy.quaternion.setFromEuler(_euler);
        const fade = (1 - t) * 0.6;
        _dummy.scale.setScalar(Math.max(0.001, fade));
        _dummy.updateMatrix();
        this.missileBurstMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.missileBurstMesh.instanceMatrix.needsUpdate = true;
    }

    if (this.pointLight) {
      this.pointLight.intensity = 1.8 + em * 0.75 + Math.sin(this.elapsed * 10.0) * 0.45;
    }
  }

  private updateSpiritBlades(dt: number, config: FxEmitterConfig, r: number, _h: number, em: number, spd: number): void {
    const cycleLen = config.burstInterval > 0.8 ? config.burstInterval : 3.2;
    this.bladeCyclePhase = (this.bladeCyclePhase + (dt * spd) / cycleLen) % 1.0;
    const phase = this.bladeCyclePhase;

    if (this.bladesMesh) {
      const count = this.bladesMesh.count;
      for (let i = 0; i < count; i++) {
        const baseAngle = (i / count) * Math.PI * 2;
        let curR = r * 0.95;
        let curY = 0.85 + Math.sin(this.elapsed * 2.8 + i) * 0.12;
        let curRotY = baseAngle + this.elapsed * 0.8 * spd;
        let curTiltZ = 0.15;

        if (phase >= 0.4 && phase < 0.7) {
          const slashT = (phase - 0.4) / 0.3;
          curR = r * (0.95 + Math.sin(slashT * Math.PI) * 0.85);
          curY = 0.85 + Math.cos(slashT * Math.PI * 2 + i) * 0.25;
          curRotY = baseAngle + this.elapsed * 0.8 * spd + slashT * Math.PI * 3.0;
          curTiltZ = Math.PI * 0.45;
        }

        _dummy.position.set(Math.cos(curRotY) * curR, curY, Math.sin(curRotY) * curR);
        _euler.set(0.1, curRotY + Math.PI * 0.5, curTiltZ);
        _dummy.quaternion.setFromEuler(_euler);
        _dummy.scale.setScalar(0.9 + this.burstEnergy * 0.2);
        _dummy.updateMatrix();
        this.bladesMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.bladesMesh.instanceMatrix.needsUpdate = true;
    }

    if (this.bladeShockRing) {
      const slashing = phase >= 0.42 && phase < 0.72;
      this.bladeShockRing.visible = slashing;
      if (slashing) {
        const slashT = (phase - 0.42) / 0.3;
        this.uProgress.value = slashT;
        const ease = 1 - Math.pow(1 - slashT, 2.5);
        this.bladeShockRing.scale.setScalar(0.4 + ease * r * 1.5);
      }
    }

    if (this.shardMesh) {
      for (let i = 0; i < this.shards.length; i++) {
        const s = this.shards[i];
        const a = s.angle + this.elapsed * s.speed * spd;
        const rad = s.radius * (1 + Math.sin(this.elapsed * 2.2 + s.bobPhase) * 0.08);
        _dummy.position.set(Math.cos(a) * rad, s.height + Math.sin(this.elapsed * 2.5 + s.bobPhase) * 0.15, Math.sin(a) * rad);
        _euler.set(this.elapsed * 2.0, a, s.tiltZ);
        _dummy.quaternion.setFromEuler(_euler);
        _dummy.scale.setScalar(s.scale * (0.8 + 0.25 * Math.sin(this.elapsed * 4.0 + s.bobPhase)));
        _dummy.updateMatrix();
        this.shardMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.shardMesh.instanceMatrix.needsUpdate = true;
    }

    if (this.pointLight) {
      const slashGlow = phase >= 0.4 && phase < 0.7 ? 2.8 : 0;
      this.pointLight.intensity = 1.6 + em * 0.75 + slashGlow;
    }
  }

  public dispose(): void {
    this.root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      if (mesh.material) {
        if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose());
        else mesh.material.dispose();
      }
    });
    this.root.clear();
    this.shards = [];
    this.crystalSpecs = [];
    this.meteorDebris = [];
    this.pointLight = null;
    this.ringOuter = null;
    this.ringInner = null;
    this.runeRingMesh = null;
    this.shardMesh = null;
    this.sigilInnerMesh = null;
    this.curtainMesh = null;
    this.helixA = null;
    this.helixB = null;
    this.crystalMesh = null;
    this.vortexCore = null;
    this.vortexCorona = null;
    this.vortexHalo = null;
    this.meteorGroup = null;
    this.meteorDome = null;
    this.meteorShockRing = null;
    this.meteorDebrisMesh = null;
    this.fireballGroup = null;
    this.fireballCoreMesh = null;
    this.fireballComaMesh = null;
    this.fireballTailMesh = null;
    this.fireballGroundDisc = null;
    this.fireballShockRing = null;
    this.fireballRockChunksMesh = null;
    this.fireballRockChunks = [];
    this.pillarSealMesh = null;
    this.pillarColumnMesh = null;
    this.pillarSparksMesh = null;
    this.pillarShockRingA = null;
    this.pillarShockRingB = null;
    this.iceFrostDisc = null;
    this.iceSpikesMesh = null;
    this.iceSpikeSpecs = [];
    this.iceShardsMesh = null;
    this.iceShards = [];
    this.rockFissureDisc = null;
    this.rockSpikesMesh = null;
    this.rockSpikeSpecs = [];
    this.rockDebrisMesh = null;
    this.rockDebris = [];
    this.missilesMesh = null;
    this.missileBurstMesh = null;
    this.bladesMesh = null;
    this.bladeShockRing = null;
  }
}

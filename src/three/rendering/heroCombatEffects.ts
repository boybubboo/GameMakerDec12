import * as THREE from 'three';
import { MeshBasicNodeMaterial, MeshPhysicalNodeMaterial } from 'three/webgpu';
import {
  Fn,
  abs,
  cameraPosition,
  clamp,
  cos,
  dot,
  float,
  materialEmissive,
  max,
  mix,
  normalView,
  normalWorld,
  normalize,
  positionLocal,
  positionViewDirection,
  positionWorld,
  pow,
  sin,
  time,
  uniform,
  vec3,
  vec4,
} from 'three/tsl';

export interface ActiveHeroEffectTimers {
  burn: number;
  freeze: number;
  shock: number;
  poison: number;
  soak: number;
}

export interface CombatHitRimController {
  setFlash: (intensity: number) => void;
  dispose: () => void;
}

/**
 * Attaches an additive TSL Fresnel impact-rim uniform node onto NodeMaterials in a character/enemy
 * hierarchy so hits produce a responsive stylized rim flash without swapping materials.
 */
export function attachCombatHitRimTsl(
  root: THREE.Object3D,
  rimColorHex = '#FACC15'
): CombatHitRimController {
  const uFlash = uniform(0);
  const uRimCol = uniform(new THREE.Color(rimColorHex));
  const patched: { mat: MeshPhysicalNodeMaterial; prev: unknown }[] = [];

  const viewDir = normalize(cameraPosition.sub(positionWorld).add(vec3(0.0001)));
  const nW = normalize(normalWorld);
  const fresnel = pow(max(float(0.0001), float(1.0).sub(clamp(abs(dot(nW, viewDir)), 0.0, 1.0))), 2.2);
  const rimAdd = vec3(uRimCol.r, uRimCol.g, uRimCol.b).mul(fresnel.mul(0.85).add(0.25)).mul(uFlash);

  root.traverse((obj) => {
    const m = (obj as THREE.Mesh).material as MeshPhysicalNodeMaterial | undefined;
    if (!m || !(m as unknown as { isNodeMaterial?: boolean }).isNodeMaterial) return;
    if (m.userData?.combatRimPatched) return;
    const prev = m.emissiveNode ?? null;
    m.emissiveNode = prev
      ? vec3(prev as unknown as ReturnType<typeof vec3>).add(rimAdd)
      : materialEmissive.add(rimAdd);
    m.userData.combatRimPatched = true;
    m.needsUpdate = true;
    patched.push({ mat: m, prev });
  });

  return {
    setFlash: (intensity: number) => {
      uFlash.value = THREE.MathUtils.clamp(intensity, 0, 1.5);
    },
    dispose: () => {
      uFlash.value = 0;
      for (const entry of patched) {
        entry.mat.emissiveNode = (entry.prev as typeof entry.mat.emissiveNode) ?? null;
        delete entry.mat.userData.combatRimPatched;
        entry.mat.needsUpdate = true;
      }
    },
  };
}

interface PooledMote {
  mesh: THREE.Mesh;
  mat: MeshBasicNodeMaterial;
  uCol: { value: THREE.Color };
  uOpacity: { value: number };
  uHotBoost: { value: number };
  vel: THREE.Vector3;
  age: number;
  life: number;
  startScale: number;
  endScale: number;
  gravity: number;
  active: boolean;
}

interface PooledShockArc {
  line: THREE.Line;
  mat: THREE.LineBasicMaterial;
  posAttr: THREE.BufferAttribute;
  age: number;
  life: number;
  active: boolean;
}

interface PooledShockRing {
  mesh: THREE.Mesh;
  mat: MeshBasicNodeMaterial;
  uCol: { value: THREE.Color };
  uOpacity: { value: number };
  age: number;
  life: number;
  startScale: number;
  endScale: number;
  active: boolean;
}

const _pt = new THREE.Vector3();
const _start = new THREE.Vector3();
const _end = new THREE.Vector3();

function createVolumetricStatusMoteMaterial(): {
  material: MeshBasicNodeMaterial;
  uCol: { value: THREE.Color };
  uOpacity: { value: number };
  uHotBoost: { value: number };
} {
  const uCol = uniform(new THREE.Color('#F97316'));
  const uOpacity = uniform(0.0);
  const uHotBoost = uniform(1.0);

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    toneMapped: false,
  });
  mat.userData.isStylizedVfxMaterial = true;

  mat.colorNode = Fn(() => {
    const ndotv = clamp(abs(dot(normalView, positionViewDirection)), float(0.0), float(1.0));
    const t = time;
    const pW = positionWorld;

    // 3D turbulent domain-warped flame/frost/smoke billow
    const n1 = sin(pW.x.mul(8.5).add(pW.y.mul(6.2)).sub(t.mul(10.5)));
    const n2 = cos(pW.z.mul(8.8).sub(pW.y.mul(7.1)).add(t.mul(8.8)));
    const n3 = sin(positionLocal.x.mul(15.0).add(positionLocal.z.mul(15.0)).sub(t.mul(14.0)));
    const turb = n1.mul(0.45).add(n2.mul(0.35)).add(n3.mul(0.2)).mul(0.5).add(0.5);

    const radialFeather = pow(ndotv, float(1.85));
    const hotCore = pow(ndotv, float(4.0)).mul(uHotBoost);
    const baseCol = vec3(uCol.r, uCol.g, uCol.b);
    const coreCol = vec3(1.0, 0.99, 0.92).mul(1.85);
    const col = mix(baseCol.mul(float(0.95).add(uHotBoost.mul(0.45))), coreCol, clamp(hotCore.mul(0.75), float(0.0), float(1.0)));

    const density = clamp(radialFeather.mul(float(0.65).add(turb.mul(0.5))), float(0.0), float(1.0));
    const alpha = clamp(density.mul(uOpacity), float(0.0), float(0.96));
    return vec4(col.mul(alpha), alpha);
  })();

  return { material: mat, uCol, uOpacity, uHotBoost };
}

/**
 * Pooled zero-GC combat status & celebratory VFX attached to world space:
 * - Fire Burn: clinging volumetric orange-gold flames + dark soot & rising smoke puffs
 * - Ice Freeze: orbiting frost crystal plumes + icy chill mist
 * - Electric Shock: crackling jagged arcs pulsing around hero + dark soot smoke
 * - Poison / Soak: bubbling venom or splashing droplets
 * - Knockdown Dust + Shockwave Ring, Boss Death Ember/Smoke Explosion, & Hero Victory Golden Sparkles
 */
export class HeroCombatEffectsController {
  private readonly parent: THREE.Object3D;
  private readonly container: THREE.Group;
  private readonly sphereGeo: THREE.SphereGeometry;
  private readonly ringGeo: THREE.TorusGeometry;
  private readonly motes: PooledMote[] = [];
  private readonly arcs: PooledShockArc[] = [];
  private readonly rings: PooledShockRing[] = [];
  private statusEmitAccum = 0;
  private victoryEmitAccum = 0;

  constructor(parent: THREE.Object3D) {
    this.parent = parent;
    this.container = new THREE.Group();
    this.container.name = 'HeroCombatEffectsContainer';
    this.parent.add(this.container);

    this.sphereGeo = new THREE.SphereGeometry(0.14, 12, 10);
    this.ringGeo = new THREE.TorusGeometry(0.52, 0.042, 10, 32);
    this.ringGeo.rotateX(Math.PI / 2);

    const maxMotes = 56;
    for (let i = 0; i < maxMotes; i++) {
      const handle = createVolumetricStatusMoteMaterial();
      const mesh = new THREE.Mesh(this.sphereGeo, handle.material);
      mesh.visible = true;
      mesh.frustumCulled = false;
      mesh.renderOrder = 8;
      mesh.position.set(0, -500, 0);
      mesh.scale.setScalar(0.0001);
      this.container.add(mesh);
      this.motes.push({
        mesh,
        mat: handle.material,
        uCol: handle.uCol,
        uOpacity: handle.uOpacity,
        uHotBoost: handle.uHotBoost,
        vel: new THREE.Vector3(),
        age: 0,
        life: 0.5,
        startScale: 1,
        endScale: 0.2,
        gravity: 0,
        active: false,
      });
    }

    const maxArcs = 12;
    for (let i = 0; i < maxArcs; i++) {
      const positions = new Float32Array(10 * 3);
      const geo = new THREE.BufferGeometry();
      const posAttr = new THREE.BufferAttribute(positions, 3);
      geo.setAttribute('position', posAttr);
      const mat = new THREE.LineBasicMaterial({
        color: '#FACC15',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
      });
      const line = new THREE.Line(geo, mat);
      line.visible = true;
      line.frustumCulled = false;
      this.container.add(line);
      this.arcs.push({ line, mat, posAttr, age: 0, life: 0.16, active: false });
    }

    const maxRings = 6;
    for (let i = 0; i < maxRings; i++) {
      const uCol = uniform(new THREE.Color('#FBBF24'));
      const uOpacity = uniform(0.0);
      const mat = new MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      });
      mat.colorNode = Fn(() => {
        const ndotv = clamp(abs(dot(normalView, positionViewDirection)), float(0.0), float(1.0));
        const soft = pow(ndotv, float(1.25));
        const col = mix(vec3(uCol.r, uCol.g, uCol.b), vec3(1.0, 0.99, 0.92).mul(1.7), pow(ndotv, float(3.0)));
        const a = clamp(soft.mul(uOpacity), float(0.0), float(0.95));
        return vec4(col.mul(a), a);
      })();
      const mesh = new THREE.Mesh(this.ringGeo, mat);
      mesh.visible = true;
      mesh.frustumCulled = false;
      mesh.renderOrder = 8;
      mesh.position.set(0, -500, 0);
      mesh.scale.setScalar(0.0001);
      this.container.add(mesh);
      this.rings.push({
        mesh,
        mat,
        uCol,
        uOpacity,
        age: 0,
        life: 0.42,
        startScale: 0.35,
        endScale: 3.4,
        active: false,
      });
    }
  }

  private spawnMote(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    colorHex: string,
    life: number,
    startScale: number,
    endScale: number,
    gravity = 0,
    isAdditive = true
  ) {
    for (const m of this.motes) {
      if (m.active) continue;
      m.active = true;
      m.age = 0;
      m.life = life;
      m.startScale = startScale;
      m.endScale = endScale;
      m.gravity = gravity;
      m.mesh.position.set(x, y, z);
      m.vel.set(vx, vy, vz);
      m.mesh.scale.setScalar(startScale);
      m.uCol.value.set(colorHex);
      m.uOpacity.value = 0.92;
      m.uHotBoost.value = isAdditive ? 1.0 : 0.0;
      m.mat.blending = isAdditive ? THREE.AdditiveBlending : THREE.NormalBlending;
      return;
    }
  }

  private spawnShockRing(
    x: number,
    y: number,
    z: number,
    colorHex: string,
    life = 0.42,
    startScale = 0.35,
    endScale = 3.2
  ) {
    for (const r of this.rings) {
      if (r.active) continue;
      r.active = true;
      r.age = 0;
      r.life = life;
      r.startScale = startScale;
      r.endScale = endScale;
      r.mesh.position.set(x, y, z);
      r.mesh.scale.setScalar(startScale);
      r.uCol.value.set(colorHex);
      r.uOpacity.value = 0.92;
      return;
    }
  }

  private spawnShockArc(cx: number, cy: number, cz: number, radius: number, colorHex: string) {
    for (const a of this.arcs) {
      if (a.active) continue;
      a.active = true;
      a.age = 0;
      a.life = 0.12 + Math.random() * 0.08;
      const theta1 = Math.random() * Math.PI * 2;
      const theta2 = theta1 + (Math.random() - 0.5) * 2.2;
      _start.set(
        cx + Math.cos(theta1) * radius,
        cy + 0.35 + Math.random() * 1.15,
        cz + Math.sin(theta1) * radius
      );
      _end.set(
        cx + Math.cos(theta2) * radius,
        cy + 0.3 + Math.random() * 1.25,
        cz + Math.sin(theta2) * radius
      );
      const arr = a.posAttr.array as Float32Array;
      const segs = 9;
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        _pt.lerpVectors(_start, _end, t);
        if (i > 0 && i < segs) {
          const jitter = 0.25 * Math.sin(t * Math.PI);
          _pt.x += (Math.random() - 0.5) * jitter * 2;
          _pt.y += (Math.random() - 0.5) * jitter * 2;
          _pt.z += (Math.random() - 0.5) * jitter * 2;
        }
        arr[i * 3] = _pt.x;
        arr[i * 3 + 1] = _pt.y;
        arr[i * 3 + 2] = _pt.z;
      }
      a.posAttr.needsUpdate = true;
      a.mat.color.set(colorHex);
      a.mat.opacity = 0.98;
      return;
    }
  }

  public updateHeroStatuses(
    hx: number,
    hy: number,
    hz: number,
    dt: number,
    timers: ActiveHeroEffectTimers
  ) {
    this.statusEmitAccum += dt;
    if (this.statusEmitAccum < 0.044) return;
    this.statusEmitAccum = 0;

    if (timers.burn > 0) {
      // Volumetric flames licking upward + dark soot/smoke billowing off hero
      const ang = Math.random() * Math.PI * 2;
      const r = 0.22 + Math.random() * 0.36;
      this.spawnMote(
        hx + Math.cos(ang) * r,
        hy + 0.35 + Math.random() * 0.9,
        hz + Math.sin(ang) * r,
        (Math.random() - 0.5) * 0.5,
        1.5 + Math.random() * 1.3,
        (Math.random() - 0.5) * 0.5,
        Math.random() < 0.65 ? '#F97316' : '#FDE047',
        0.38 + Math.random() * 0.2,
        1.05,
        0.2,
        -0.6,
        true
      );
      if (Math.random() < 0.72) {
        this.spawnMote(
          hx + (Math.random() - 0.5) * 0.55,
          hy + 0.95 + Math.random() * 0.5,
          hz + (Math.random() - 0.5) * 0.55,
          (Math.random() - 0.5) * 0.45,
          1.2 + Math.random() * 0.8,
          (Math.random() - 0.5) * 0.45,
          Math.random() < 0.5 ? '#292524' : '#57534E',
          0.65 + Math.random() * 0.25,
          0.85,
          1.75,
          -0.4,
          false
        );
      }
    }

    if (timers.freeze > 0) {
      // Icy blue crystal plumes + pale chill mist hugging the hero
      const ang = Math.random() * Math.PI * 2;
      const r = 0.42 + Math.random() * 0.28;
      this.spawnMote(
        hx + Math.cos(ang) * r,
        hy + 0.25 + Math.random() * 1.15,
        hz + Math.sin(ang) * r,
        Math.cos(ang + 1.5) * 0.6,
        0.35 + Math.random() * 0.4,
        Math.sin(ang + 1.5) * 0.6,
        Math.random() < 0.6 ? '#38BDF8' : '#BAE6FD',
        0.48 + Math.random() * 0.22,
        0.95,
        0.22,
        0.2,
        true
      );
      if (Math.random() < 0.55) {
        this.spawnMote(
          hx + (Math.random() - 0.5) * 0.6,
          hy + 0.2 + Math.random() * 0.7,
          hz + (Math.random() - 0.5) * 0.6,
          (Math.random() - 0.5) * 0.4,
          0.2,
          (Math.random() - 0.5) * 0.4,
          '#E0F2FE',
          0.55,
          0.9,
          1.55,
          0.1,
          true
        );
      }
    }

    if (timers.shock > 0) {
      this.spawnShockArc(hx, hy, hz, 0.58, Math.random() < 0.65 ? '#FACC15' : '#7DD3FC');
      if (Math.random() < 0.6) {
        this.spawnShockArc(hx, hy, hz, 0.68, '#FEF08A');
      }
      if (Math.random() < 0.68) {
        this.spawnMote(
          hx + (Math.random() - 0.5) * 0.55,
          hy + 0.75 + Math.random() * 0.7,
          hz + (Math.random() - 0.5) * 0.55,
          (Math.random() - 0.5) * 0.5,
          0.95 + Math.random() * 0.65,
          (Math.random() - 0.5) * 0.5,
          Math.random() < 0.55 ? '#1F2937' : '#4B5563',
          0.58,
          0.75,
          1.5,
          -0.3,
          false
        );
      }
    }

    if (timers.poison > 0) {
      this.spawnMote(
        hx + (Math.random() - 0.5) * 0.65,
        hy + 0.4 + Math.random() * 0.9,
        hz + (Math.random() - 0.5) * 0.65,
        (Math.random() - 0.5) * 0.3,
        0.95 + Math.random() * 0.5,
        (Math.random() - 0.5) * 0.3,
        Math.random() < 0.6 ? '#4ADE80' : '#A855F7',
        0.5,
        0.72,
        0.18,
        -0.2,
        true
      );
    }

    if (timers.soak > 0 && Math.random() < 0.65) {
      this.spawnMote(
        hx + (Math.random() - 0.5) * 0.55,
        hy + 0.6 + Math.random() * 0.8,
        hz + (Math.random() - 0.5) * 0.55,
        (Math.random() - 0.5) * 0.5,
        -0.6,
        (Math.random() - 0.5) * 0.5,
        '#38BDF8',
        0.35,
        0.6,
        0.22,
        6.5,
        true
      );
    }
  }

  public emitKnockdownImpact(hx: number, hy: number, hz: number) {
    this.spawnShockRing(hx, hy + 0.12, hz, '#FDE68A', 0.38, 0.35, 2.8);
    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * Math.PI * 2 + Math.random() * 0.25;
      const spd = 1.6 + Math.random() * 2.0;
      this.spawnMote(
        hx + Math.cos(ang) * 0.25,
        hy + 0.16,
        hz + Math.sin(ang) * 0.25,
        Math.cos(ang) * spd,
        0.75 + Math.random() * 0.9,
        Math.sin(ang) * spd,
        i % 2 === 0 ? '#D6D3D1' : '#A8A29E',
        0.46 + Math.random() * 0.2,
        0.9,
        1.6,
        2.6,
        false
      );
    }
  }

  public emitBossDeathBurst(bx: number, by: number, bz: number, primaryHex = '#EA580C', accentHex = '#FBBF24') {
    this.spawnShockRing(bx, by + 0.45, bz, accentHex, 0.52, 0.45, 4.6);
    for (let i = 0; i < 16; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.6 + Math.random() * 4.5;
      const isSmoke = i % 3 === 0;
      this.spawnMote(
        bx + (Math.random() - 0.5) * 1.4,
        by + 0.5 + Math.random() * 1.2,
        bz + (Math.random() - 0.5) * 1.4,
        Math.cos(ang) * spd,
        1.6 + Math.random() * 3.4,
        Math.sin(ang) * spd,
        isSmoke ? '#3F3F46' : i % 2 === 0 ? primaryHex : accentHex,
        isSmoke ? 0.95 : 0.76,
        isSmoke ? 1.45 : 1.25,
        isSmoke ? 2.5 : 0.22,
        isSmoke ? -0.4 : 4.2,
        !isSmoke
      );
    }
  }

  public emitVictorySparkles(hx: number, hy: number, hz: number, dt: number) {
    this.victoryEmitAccum += dt;
    if (this.victoryEmitAccum < 0.052) return;
    this.victoryEmitAccum = 0;

    for (let i = 0; i < 2; i++) {
      const ang = Math.random() * Math.PI * 2;
      const r = 0.55 + Math.random() * 1.1;
      this.spawnMote(
        hx + Math.cos(ang) * r,
        hy + 0.5 + Math.random() * 1.6,
        hz + Math.sin(ang) * r,
        (Math.random() - 0.5) * 0.6,
        1.6 + Math.random() * 1.5,
        (Math.random() - 0.5) * 0.6,
        Math.random() < 0.65 ? '#FDE047' : '#F59E0B',
        0.72 + Math.random() * 0.3,
        0.92,
        0.12,
        1.4,
        true
      );
    }
  }

  public tick(dt: number) {
    for (const m of this.motes) {
      if (!m.active) continue;
      m.age += dt;
      if (m.age >= m.life) {
        m.active = false;
        m.uOpacity.value = 0;
        m.mesh.scale.setScalar(0.0001);
        m.mesh.position.set(0, -500, 0);
        continue;
      }
      const u = m.age / m.life;
      m.vel.y -= m.gravity * dt;
      m.mesh.position.addScaledVector(m.vel, dt);
      m.mesh.rotation.y += 2.2 * dt;
      m.mesh.scale.setScalar(THREE.MathUtils.lerp(m.startScale, m.endScale, u));
      m.uOpacity.value = Math.sin(Math.min(1, u * 4.5) * Math.PI * 0.5) * (1 - u) * 0.92;
    }

    for (const a of this.arcs) {
      if (!a.active) continue;
      a.age += dt;
      if (a.age >= a.life) {
        a.active = false;
        a.mat.opacity = 0;
        continue;
      }
      a.mat.opacity = 1 - a.age / a.life;
    }

    for (const r of this.rings) {
      if (!r.active) continue;
      r.age += dt;
      if (r.age >= r.life) {
        r.active = false;
        r.uOpacity.value = 0;
        r.mesh.scale.setScalar(0.0001);
        r.mesh.position.set(0, -500, 0);
        continue;
      }
      const u = r.age / r.life;
      const easeOut = 1 - (1 - u) * (1 - u);
      r.mesh.scale.setScalar(THREE.MathUtils.lerp(r.startScale, r.endScale, easeOut));
      r.uOpacity.value = (1 - u) * 0.9;
    }
  }

  public clear() {
    for (const m of this.motes) {
      m.active = false;
      m.uOpacity.value = 0;
      m.mesh.scale.setScalar(0.0001);
      m.mesh.position.set(0, -500, 0);
    }
    for (const a of this.arcs) {
      a.active = false;
      a.mat.opacity = 0;
    }
    for (const r of this.rings) {
      r.active = false;
      r.uOpacity.value = 0;
      r.mesh.scale.setScalar(0.0001);
      r.mesh.position.set(0, -500, 0);
    }
  }

  public dispose() {
    this.clear();
    this.sphereGeo.dispose();
    this.ringGeo.dispose();
    for (const m of this.motes) m.mat.dispose();
    for (const a of this.arcs) {
      a.line.geometry.dispose();
      a.mat.dispose();
    }
    for (const r of this.rings) r.mat.dispose();
    this.parent.remove(this.container);
  }
}

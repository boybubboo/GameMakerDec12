import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn,
  abs,
  clamp,
  cos,
  dot,
  float,
  length,
  max,
  mix,
  normalView,
  positionLocal,
  positionViewDirection,
  positionWorld,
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
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type StylizedFireVariant = 'hearth' | 'forge' | 'torch' | 'campfire';

// Shared O(1) TSL uniform driving village lantern halos & soft light shafts across dusk/night
const uVillageNightLampFactor = uniform(0.85);

/**
 * Updates shared night-fade uniform for all stylized village lantern halos & light pools in O(1).
 */
export function updateStylizedVfxUniforms(nightLampFactor: number): void {
  uVillageNightLampFactor.value = THREE.MathUtils.clamp(nightLampFactor, 0, 1.35);
}

// ---------------------------------------------------------------------------
// GEOMETRY HELPERS (100% procedural, zero allocations at runtime)
// ---------------------------------------------------------------------------

/**
 * Radial subdivided flat disc in XZ plane (y = 0) with clean [0..1] planar UVs centered at (0.5, 0.5).
 * Allows smooth GPU vertex ripples and crisp concentric splash rings without polygonal artifacts.
 */
function createRadialWaterDiscGeometry(radius: number, radialSegs = 36, ringSegs = 9): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r <= ringSegs; r++) {
    const frac = r / ringSegs;
    const rad = frac * radius;
    for (let s = 0; s <= radialSegs; s++) {
      const ang = (s / radialSegs) * Math.PI * 2;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      positions.push(ca * rad, 0, sa * rad);
      normals.push(0, 1, 0);
      uvs.push(0.5 + ca * frac * 0.5, 0.5 + sa * frac * 0.5);
    }
  }

  const stride = radialSegs + 1;
  for (let r = 0; r < ringSegs; r++) {
    for (let s = 0; s < radialSegs; s++) {
      const a = r * stride + s;
      const b = (r + 1) * stride + s;
      const c = (r + 1) * stride + (s + 1);
      const d = r * stride + (s + 1);
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Tapered curved water stream tube following a 3D parabolic Bezier curve.
 * uv.y flows 0 -> 1 from start (spout/lip) to end (splash impact), uv.x wraps around circumference.
 */
function createTaperedStreamTubeGeometry(
  curve: THREE.Curve<THREE.Vector3>,
  tubularSegs: number,
  radialSegs: number,
  startRadius: number,
  midRadius: number,
  endRadius: number
): THREE.BufferGeometry {
  const frames = curve.computeFrenetFrames(tubularSegs, false);
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const pt = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  const vert = new THREE.Vector3();

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    curve.getPointAt(t, pt);
    // Smooth quadratic radius profile along arc
    const oneMinusT = 1 - t;
    const rad =
      oneMinusT * oneMinusT * startRadius +
      2 * oneMinusT * t * midRadius +
      t * t * endRadius;

    const N = frames.normals[i];
    const B = frames.binormals[i];

    for (let j = 0; j <= radialSegs; j++) {
      const u = j / radialSegs;
      const theta = u * Math.PI * 2;
      const ct = Math.cos(theta);
      const st = Math.sin(theta);

      nrm.set(
        ct * N.x + st * B.x,
        ct * N.y + st * B.y,
        ct * N.z + st * B.z
      ).normalize();

      vert.copy(pt).addScaledVector(nrm, rad);
      positions.push(vert.x, vert.y, vert.z);
      normals.push(nrm.x, nrm.y, nrm.z);
      uvs.push(u, t);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Low organic flared splash crown ring placed where a water stream impacts a basin.
 * uv.y goes 0 at water surface -> 1 at mist tips.
 */
function createSplashCrownGeometry(
  innerR: number,
  outerR: number,
  height: number,
  radialSegs = 16
): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(innerR * 0.65, 0.0),
    new THREE.Vector2(innerR, 0.015),
    new THREE.Vector2(THREE.MathUtils.lerp(innerR, outerR, 0.55), height * 0.55),
    new THREE.Vector2(outerR, height),
  ];
  const geo = new THREE.LatheGeometry(pts, radialSegs);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Normalizes geometry attributes to non-indexed position + normal + uv for clean merging.
 */
function normalizeForMerge(src: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = src.index ? src.toNonIndexed() : src.clone();
  for (const attr of Object.keys(g.attributes)) {
    if (attr !== 'position' && attr !== 'normal' && attr !== 'uv') {
      g.deleteAttribute(attr);
    }
  }
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  if (!g.getAttribute('uv')) {
    const count = g.getAttribute('position').count;
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
  }
  return g;
}

// ---------------------------------------------------------------------------
// 1. BOTW STYLIZED FOUNTAIN WATER MATERIALS & ASSEMBLY
// ---------------------------------------------------------------------------

let _fountainBasinLowerMat: MeshBasicNodeMaterial | null = null;
let _fountainBasinUpperMat: MeshBasicNodeMaterial | null = null;
let _fountainStreamMat: MeshBasicNodeMaterial | null = null;
let _fountainSplashMat: MeshBasicNodeMaterial | null = null;

function buildFountainBasinMaterial(
  impactRadiusNorm: number,
  pedestalRadiusNorm: number,
  rippleSpeed: number
): MeshBasicNodeMaterial {
  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  mat.userData.isStylizedVfxMaterial = true;
  mat.userData.isSharedPooledMaterial = true;

  // Gentle GPU vertical wave breathing on subdivided basin water disc
  mat.positionNode = Fn(() => {
    const pos = positionLocal.toVar();
    const p = uv().sub(vec2(0.5, 0.5)).mul(2.0);
    const r = length(p);
    const t = time;
    const waveA = sin(r.mul(15.0).sub(t.mul(rippleSpeed))).mul(0.011);
    const waveB = cos(p.x.mul(9.0).add(t.mul(2.4))).mul(sin(p.y.mul(9.0).sub(t.mul(2.1)))).mul(0.006);
    const edgeDamp = smoothstep(float(1.0), float(0.65), r);
    return vec3(pos.x, pos.y.add(waveA.add(waveB).mul(edgeDamp)), pos.z);
  })();

  mat.colorNode = Fn(() => {
    const p = uv().sub(vec2(0.5, 0.5)).mul(2.0);
    const r = length(p);
    const t = time;

    // Deep Hyrule cerulean -> vibrant turquoise -> shallow luminous aqua gradient
    const deepCol = vec3(0.06, 0.42, 0.58);
    const midCol = vec3(0.14, 0.72, 0.84);
    const shallowCol = vec3(0.45, 0.91, 0.95);
    const foamCol = vec3(0.95, 0.99, 1.0);

    const radialGrad = smoothstep(float(0.18), float(0.95), r);
    const baseWater = mix(deepCol, mix(midCol, shallowCol, smoothstep(float(0.5), float(0.98), r)), radialGrad);

    // Dual-layer stylized painterly caustic ribbons (drifting rotated wave interference)
    const ca1 = sin(p.x.mul(11.5).add(p.y.mul(6.5)).add(t.mul(1.8)));
    const ca2 = cos(p.x.mul(-7.5).add(p.y.mul(12.0)).sub(t.mul(1.5)));
    const ca3 = sin(p.x.mul(8.0).sub(p.y.mul(9.5)).add(t.mul(2.3)));
    const causticRaw = abs(ca1.add(ca2).mul(0.5).add(ca3.mul(0.35)));
    const causticRibbon = smoothstep(float(0.28), float(0.04), causticRaw).mul(0.38);

    // 4 concentric expanding splash rings centered right under the 4 pouring water arcs!
    const imp = float(impactRadiusNorm);
    const d0 = length(p.sub(vec2(imp, 0.0)));
    const d1 = length(p.sub(vec2(imp.negate(), 0.0)));
    const d2 = length(p.sub(vec2(0.0, imp)));
    const d3 = length(p.sub(vec2(0.0, imp.negate())));

    const makeRing = (distNode: ReturnType<typeof length>) => {
      const wave = sin(distNode.mul(26.0).sub(t.mul(rippleSpeed)));
      const ringLine = smoothstep(float(0.55), float(0.94), wave);
      const env = smoothstep(float(0.52), float(0.04), distNode);
      const splashDot = smoothstep(float(0.16), float(0.03), distNode).mul(0.75);
      return ringLine.mul(env).mul(0.68).add(splashDot);
    };

    const splashRipples = clamp(
      makeRing(d0).add(makeRing(d1)).add(makeRing(d2)).add(makeRing(d3)),
      float(0.0),
      float(1.0)
    );

    // Wavy BotW painterly foam collar at stone coping rim & center pedestal
    const rimWobble = sin(p.x.mul(14.0).add(t.mul(2.1)))
      .mul(cos(p.y.mul(14.0).sub(t.mul(1.9))))
      .mul(0.032);
    const outerFoam = smoothstep(float(0.84), float(0.96), r.add(rimWobble));
    const innerFoam = smoothstep(
      float(pedestalRadiusNorm + 0.12),
      float(pedestalRadiusNorm),
      r.sub(rimWobble.mul(0.8))
    );
    const foamMask = clamp(outerFoam.mul(0.82).add(innerFoam.mul(0.65)).add(splashRipples.mul(0.85)), float(0.0), float(1.0));

    // Subtle Fresnel sky-sheen sparkle at grazing angles
    const ndotv = clamp(abs(dot(normalView, positionViewDirection)), float(0.0), float(1.0));
    const fresnel = pow(float(1.0).sub(ndotv), float(2.6)).mul(0.28);

    const litWater = baseWater
      .add(vec3(0.42, 0.88, 0.96).mul(causticRibbon))
      .add(vec3(0.62, 0.92, 1.0).mul(fresnel));

    const finalRgb = mix(litWater, foamCol, foamMask);
    const alpha = clamp(float(0.84).add(foamMask.mul(0.14)).add(fresnel.mul(0.1)), float(0.0), float(0.97));
    return vec4(finalRgb, alpha);
  })();

  return mat;
}

export function getStylizedFountainBasinMaterial(tier: 'lower' | 'upper'): MeshBasicNodeMaterial {
  if (tier === 'lower') {
    if (!_fountainBasinLowerMat) {
      _fountainBasinLowerMat = buildFountainBasinMaterial(0.69, 0.25, 6.2);
    }
    return _fountainBasinLowerMat;
  }
  if (!_fountainBasinUpperMat) {
    _fountainBasinUpperMat = buildFountainBasinMaterial(0.64, 0.22, 7.2);
  }
  return _fountainBasinUpperMat;
}

export function getStylizedFountainStreamMaterial(): MeshBasicNodeMaterial {
  if (_fountainStreamMat) return _fountainStreamMat;
  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  mat.userData.isStylizedVfxMaterial = true;
  mat.userData.isSharedPooledMaterial = true;

  // Subtle flowing shimmer along the curved stream tubes
  mat.positionNode = Fn(() => {
    const pos = positionLocal.toVar();
    const v = uv().y;
    const t = time;
    const pulse = sin(v.mul(16.0).sub(t.mul(11.0))).mul(0.008);
    const sway = cos(v.mul(10.0).sub(t.mul(7.5))).mul(0.007);
    const midMask = smoothstep(float(0.0), float(0.2), v).mul(smoothstep(float(1.0), float(0.85), v));
    return vec3(pos.x.add(pulse.mul(midMask)), pos.y, pos.z.add(sway.mul(midMask)));
  })();

  mat.colorNode = Fn(() => {
    const u = uv().x;
    const v = uv().y;
    const t = time;

    // Dual-speed downward rushing frothy streaks
    const flow1 = v.mul(6.5).sub(t.mul(3.4));
    const flow2 = v.mul(11.0).sub(t.mul(5.2));
    const streakA = sin(u.mul(18.84).add(sin(flow1).mul(1.2))).mul(0.5).add(0.5);
    const streakB = sin(u.mul(31.4).sub(flow2.mul(1.4))).mul(0.5).add(0.5);
    const droplet = smoothstep(float(0.42), float(0.82), streakA.mul(0.6).add(streakB.mul(0.55)));
    const mistWave = sin(flow2).mul(0.5).add(0.5);

    const aquaCol = vec3(0.26, 0.82, 0.94);
    const foamCol = vec3(0.95, 0.99, 1.0);
    const foamStrength = clamp(droplet.mul(0.82).add(smoothstep(float(0.76), float(1.0), v).mul(0.55)), float(0.0), float(1.0));
    const col = mix(aquaCol, foamCol, foamStrength);

    // Soft feathered entry/exit and Fresnel edge softening so stream never looks like a hard plastic tube
    const ndotv = clamp(abs(dot(normalView, positionViewDirection)), float(0.0), float(1.0));
    const edgeSoft = pow(ndotv, float(0.65));
    const endFade = smoothstep(float(0.0), float(0.07), v).mul(smoothstep(float(1.0), float(0.91), v));
    const alpha = clamp(
      endFade.mul(edgeSoft).mul(float(0.46).add(droplet.mul(0.44)).add(mistWave.mul(0.08))),
      float(0.0),
      float(0.92)
    );

    return vec4(col, alpha);
  })();

  _fountainStreamMat = mat;
  return mat;
}

export function getStylizedFountainSplashMaterial(): MeshBasicNodeMaterial {
  if (_fountainSplashMat) return _fountainSplashMat;
  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  mat.userData.isStylizedVfxMaterial = true;
  mat.userData.isSharedPooledMaterial = true;

  // Bubbling splash crown jump
  mat.positionNode = Fn(() => {
    const pos = positionLocal.toVar();
    const u = uv().x;
    const v = uv().y;
    const t = time;
    const pop = sin(u.mul(25.13).add(t.mul(8.5))).mul(0.022).mul(v);
    const lift = sin(t.mul(6.8).add(positionWorld.x.mul(3.1)).add(positionWorld.z.mul(2.7))).mul(0.018).mul(v);
    return vec3(pos.x, pos.y.add(pop).add(lift), pos.z);
  })();

  mat.colorNode = Fn(() => {
    const u = uv().x;
    const v = uv().y;
    const t = time;

    // Animated dancing white spray petals dissolving upward into mist
    const petalA = sin(u.mul(31.4).add(t.mul(7.2)).add(v.mul(4.0))).mul(0.5).add(0.5);
    const petalB = cos(u.mul(18.84).sub(t.mul(5.4)).add(v.mul(7.0))).mul(0.5).add(0.5);
    const froth = smoothstep(float(0.25), float(0.78), petalA.mul(0.6).add(petalB.mul(0.55)));
    const tipMask = smoothstep(float(1.0), float(0.22), v);
    const baseMask = smoothstep(float(0.0), float(0.14), v);

    const col = mix(vec3(0.68, 0.94, 0.99), vec3(0.98, 1.0, 1.0), froth);
    const alpha = clamp(froth.mul(tipMask).mul(baseMask).mul(0.85), float(0.0), float(0.9));
    return vec4(col, alpha);
  })();

  _fountainSplashMat = mat;
  return mat;
}

/**
 * Builds the complete Breath of the Wild-inspired stylized fountain water assembly:
 * - Rippling caustic lower & upper basin discs with 4 concentric splash ripple systems
 * - Curved parabolic pouring water arcs (upper finial -> upper bowl -> lower basin) + sculpted bubbling crown plume
 * - Pulsing frothy splash crowns at every impact point
 * Total draw calls: 4 tiny meshes, 100% GPU-animated via TSL, castShadow = false.
 */
export function buildStylizedFountainWaterAssembly(): THREE.Group {
  const waterRoot = new THREE.Group();
  waterRoot.userData.isStylizedVfx = true;
  waterRoot.userData.gpuAnimatedFountain = true;

  // 1. Rippling stylized lower basin water disc (radius 1.48 at y = 0.78)
  const lowerDisc = new THREE.Mesh(
    createRadialWaterDiscGeometry(1.48, 36, 10),
    getStylizedFountainBasinMaterial('lower')
  );
  lowerDisc.position.y = 0.78;
  lowerDisc.castShadow = false;
  lowerDisc.receiveShadow = false;
  lowerDisc.renderOrder = 2;
  lowerDisc.userData.noUvNormalize = true;
  lowerDisc.userData.isStylizedVfx = true;
  waterRoot.add(lowerDisc);

  // 2. Rippling stylized upper bowl water disc (radius 0.68 at y = 1.83)
  const upperDisc = new THREE.Mesh(
    createRadialWaterDiscGeometry(0.68, 28, 7),
    getStylizedFountainBasinMaterial('upper')
  );
  upperDisc.position.y = 1.83;
  upperDisc.castShadow = false;
  upperDisc.receiveShadow = false;
  upperDisc.renderOrder = 2;
  upperDisc.userData.noUvNormalize = true;
  upperDisc.userData.isStylizedVfx = true;
  waterRoot.add(upperDisc);

  // 3. Curved parabolic pouring streams + sculpted bubbling central crown bell (all merged into 1 draw call!)
  const streamGeos: THREE.BufferGeometry[] = [];

  // Central bubbling crown bell at top finial (y = 2.33 -> 2.74)
  const bellProfile = [
    new THREE.Vector2(0.05, 0.0),
    new THREE.Vector2(0.095, 0.14),
    new THREE.Vector2(0.155, 0.30),
    new THREE.Vector2(0.125, 0.40),
    new THREE.Vector2(0.03, 0.44),
  ];
  const crownBell = new THREE.LatheGeometry(bellProfile, 14);
  crownBell.translate(0, 2.32, 0);
  streamGeos.push(normalizeForMerge(crownBell));
  crownBell.dispose();

  // 4 delicate upper-tier parabolic jets: finial tip (y = 2.38) -> upper bowl impact (r = 0.44, y = 1.82)
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const upperCurve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(ca * 0.04, 2.38, sa * 0.04),
      new THREE.Vector3(ca * 0.28, 2.72, sa * 0.28),
      new THREE.Vector3(ca * 0.44, 1.81, sa * 0.44)
    );
    const tube = createTaperedStreamTubeGeometry(upperCurve, 16, 7, 0.022, 0.034, 0.048);
    streamGeos.push(normalizeForMerge(tube));
    tube.dispose();
  }

  // 4 lush lower-tier parabolic spillway arcs: upper bowl lip (r = 0.67, y = 1.80) -> lower basin impact (r = 1.02, y = 0.76)
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const lowerCurve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(ca * 0.66, 1.80, sa * 0.66),
      new THREE.Vector3(ca * 0.96, 1.62, sa * 0.96),
      new THREE.Vector3(ca * 1.02, 0.75, sa * 1.02)
    );
    const tube = createTaperedStreamTubeGeometry(lowerCurve, 18, 7, 0.042, 0.056, 0.072);
    streamGeos.push(normalizeForMerge(tube));
    tube.dispose();
  }

  const mergedStreamsGeo = mergeGeometries(streamGeos, false);
  for (const g of streamGeos) g.dispose();
  if (mergedStreamsGeo) {
    const streamsMesh = new THREE.Mesh(mergedStreamsGeo, getStylizedFountainStreamMaterial());
    streamsMesh.castShadow = false;
    streamsMesh.receiveShadow = false;
    streamsMesh.renderOrder = 3;
    streamsMesh.userData.noUvNormalize = true;
    streamsMesh.userData.isStylizedVfx = true;
    waterRoot.add(streamsMesh);
  }

  // 4. Frothy animated splash crowns at all 4 lower impacts, 4 upper impacts, and top spout (1 draw call!)
  const splashGeos: THREE.BufferGeometry[] = [];
  const addSplashAt = (x: number, y: number, z: number, innerR: number, outerR: number, height: number) => {
    const sg = createSplashCrownGeometry(innerR, outerR, height, 14);
    sg.translate(x, y, z);
    splashGeos.push(normalizeForMerge(sg));
    sg.dispose();
  };

  // Top finial bubbling collar
  addSplashAt(0, 2.33, 0, 0.06, 0.17, 0.16);
  // 4 upper bowl splash rings
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2;
    addSplashAt(Math.cos(ang) * 0.44, 1.83, Math.sin(ang) * 0.44, 0.05, 0.15, 0.12);
  }
  // 4 lower basin splash rings
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2;
    addSplashAt(Math.cos(ang) * 1.02, 0.78, Math.sin(ang) * 1.02, 0.08, 0.24, 0.18);
  }

  const mergedSplashGeo = mergeGeometries(splashGeos, false);
  for (const g of splashGeos) g.dispose();
  if (mergedSplashGeo) {
    const splashMesh = new THREE.Mesh(mergedSplashGeo, getStylizedFountainSplashMaterial());
    splashMesh.castShadow = false;
    splashMesh.receiveShadow = false;
    splashMesh.renderOrder = 4;
    splashMesh.userData.noUvNormalize = true;
    splashMesh.userData.isStylizedVfx = true;
    waterRoot.add(splashMesh);
  }

  return waterRoot;
}

// ---------------------------------------------------------------------------
// 2. BOTW STYLIZED PAINTERLY FIRE MATERIALS & ASSEMBLY (ZERO CONES!)
// ---------------------------------------------------------------------------

const _flameMaterials = new Map<StylizedFireVariant, MeshBasicNodeMaterial>();
const _fireGlowMaterials = new Map<StylizedFireVariant, MeshBasicNodeMaterial>();
const _fireEmberBedMaterials = new Map<StylizedFireVariant, MeshBasicNodeMaterial>();

export function getStylizedFlameMaterial(variant: StylizedFireVariant): MeshBasicNodeMaterial {
  const existing = _flameMaterials.get(variant);
  if (existing) return existing;

  const isForge = variant === 'forge';
  const isTorch = variant === 'torch';
  const speed = isForge ? 5.2 : isTorch ? 4.6 : 3.9;
  const swayAmp = isForge ? 0.095 : isTorch ? 0.062 : 0.082;
  const coreBoost = isForge ? 1.85 : isTorch ? 1.62 : 1.55;

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  mat.userData.isStylizedVfxMaterial = true;
  mat.userData.isSharedPooledMaterial = true;

  // Fluid GPU 3D ribbon curl & wind shear anchored cleanly at base (uv.y = 0)
  mat.positionNode = Fn(() => {
    const pos = positionLocal.toVar();
    const vy = uv().y;
    const t = time;
    const worldPhase = positionWorld.x.mul(1.73).add(positionWorld.z.mul(2.19));
    const swayMask = pow(vy, float(1.35));
    const waveX = sin(t.mul(speed * 1.48).sub(vy.mul(5.6)).add(worldPhase)).mul(swayAmp);
    const waveZ = cos(t.mul(speed * 1.28).sub(vy.mul(4.9)).add(worldPhase.mul(1.3))).mul(swayAmp * 0.88);
    const flutter = sin(t.mul(speed * 2.95).add(vy.mul(10.5)).add(worldPhase)).mul(swayAmp * 0.32);
    const liftBreath = sin(t.mul(speed * 1.9).add(worldPhase)).mul(0.025).mul(vy);
    return vec3(
      pos.x.add(waveX.add(flutter).mul(swayMask)),
      pos.y.add(liftBreath),
      pos.z.add(waveZ.sub(flutter.mul(0.6)).mul(swayMask))
    );
  })();

  // Multi-octave turbulent fire tongues + white-hot thermal core + detaching flame wisps + rising embers
  mat.colorNode = Fn(() => {
    const u = uv().x;
    const v = uv().y;
    const t = time;
    const worldPhase = positionWorld.x.mul(1.9).add(positionWorld.z.mul(2.7));

    // Centered X [-1..1]
    const cx = u.sub(0.5).mul(2.0);

    // 4-octave scrolling upward FBM domain warp for realistic licking flame tongues
    const rise1 = v.mul(5.6).sub(t.mul(speed));
    const rise2 = v.mul(10.8).sub(t.mul(speed * 1.68));
    const rise3 = v.mul(17.5).sub(t.mul(speed * 2.42));
    const rise4 = v.mul(26.0).sub(t.mul(speed * 3.15));

    const warpX = sin(rise1.add(worldPhase)).mul(0.24)
      .add(cos(rise2.add(cx.mul(3.2)).sub(worldPhase)).mul(0.15))
      .add(sin(rise3.sub(cx.mul(5.1))).mul(0.08))
      .mul(smoothstep(float(0.03), float(0.72), v));

    const nA = sin(cx.mul(4.8).add(rise1).add(worldPhase)).mul(cos(rise2.sub(cx.mul(3.6))));
    const nB = sin(cx.mul(9.2).sub(rise2).add(worldPhase.mul(0.7))).mul(0.52);
    const nC = cos(cx.mul(14.5).add(rise3)).mul(0.30);
    const nD = sin(cx.mul(21.0).sub(rise4).add(worldPhase.mul(1.4))).mul(0.16);
    const turb = nA.mul(0.48).add(nB.mul(0.28)).add(nC.mul(0.15)).add(nD.mul(0.09));

    // Plump teardrop silhouette tapering into licking multi-forked tips
    const baseBulge = smoothstep(float(0.0), float(0.14), v);
    const taperWidth = mix(float(0.90), float(0.12), pow(clamp(v, float(0.0), float(1.0)), float(0.78)));
    const distFromSpine = abs(cx.add(warpX)).div(max(taperWidth, float(0.06)));

    // Flame density field with detaching upper flame islands
    const verticalFalloff = smoothstep(float(0.98), float(0.14), v.sub(turb.mul(0.26)));
    const shapeField = float(1.0).sub(distFromSpine).add(turb.mul(0.38).mul(smoothstep(float(0.04), float(0.58), v)));
    const rawFire = shapeField.mul(verticalFalloff).mul(baseBulge);

    // Rich blackbody thermal gradient: deep crimson-orange -> blazing amber -> molten gold -> white-hot plasma core
    const outerMask = smoothstep(float(0.05), float(0.22), rawFire);
    const midMask = smoothstep(float(0.22), float(0.44), rawFire);
    const innerMask = smoothstep(float(0.46), float(0.68), rawFire);
    const coreMask = smoothstep(float(0.66), float(0.86), rawFire).mul(smoothstep(float(0.64), float(0.08), v));
    const blueBaseMask = smoothstep(float(0.24), float(0.02), v).mul(smoothstep(float(0.55), float(0.82), rawFire));

    const tipCol = isForge ? vec3(0.98, 0.24, 0.04) : vec3(0.92, 0.16, 0.03);
    const midCol = isForge ? vec3(1.0, 0.58, 0.08) : vec3(1.0, 0.46, 0.06);
    const innerCol = isForge ? vec3(1.0, 0.92, 0.38) : vec3(1.0, 0.84, 0.24);
    const coreCol = vec3(1.0, 0.99, 0.92).mul(coreBoost);
    const blueOxidationCol = vec3(0.32, 0.68, 1.0).mul(1.25);

    const flameRgb = mix(
      mix(tipCol, midCol, midMask),
      mix(innerCol, coreCol, coreMask),
      innerMask
    );
    const withBlueBase = mix(flameRgb, blueOxidationCol, blueBaseMask.mul(0.42));

    // Dual-layer rising glowing ember sparks in upper UV zone
    const sparkZone = smoothstep(float(0.38), float(0.68), v).mul(smoothstep(float(0.99), float(0.80), v));
    const sparkGridX1 = sin(cx.mul(15.0).add(sin(v.mul(9.0).sub(t.mul(4.1))).mul(1.9)).add(worldPhase));
    const sparkGridY1 = sin(v.mul(24.0).sub(t.mul(speed * 2.35)).add(worldPhase.mul(1.5)));
    const sparkDot1 = smoothstep(float(0.84), float(0.96), sparkGridX1.mul(sparkGridY1)).mul(sparkZone);

    const sparkGridX2 = cos(cx.mul(21.0).sub(cos(v.mul(11.0).sub(t.mul(3.4))).mul(1.6)).sub(worldPhase));
    const sparkGridY2 = cos(v.mul(31.0).sub(t.mul(speed * 2.85)).add(worldPhase.mul(0.8)));
    const sparkDot2 = smoothstep(float(0.87), float(0.97), sparkGridX2.mul(sparkGridY2)).mul(sparkZone);
    const sparkDot = clamp(sparkDot1.add(sparkDot2), float(0.0), float(1.0));

    // View-angle Fresnel edge softening so crossed ribbons blend seamlessly without a seam
    const ndotv = clamp(abs(dot(normalView, positionViewDirection)), float(0.0), float(1.0));
    const angleBlend = smoothstep(float(0.0), float(0.28), ndotv).mul(0.75).add(0.25);

    const finalRgb = mix(withBlueBase, vec3(1.0, 0.94, 0.62).mul(1.8), sparkDot);
    const alpha = clamp(outerMask.mul(0.95).add(sparkDot.mul(0.95)).mul(angleBlend), float(0.0), float(0.98));
    return vec4(finalRgb.mul(alpha), alpha);
  })();

  _flameMaterials.set(variant, mat);
  return mat;
}

export function getStylizedFireGlowOrbMaterial(variant: StylizedFireVariant): MeshBasicNodeMaterial {
  const existing = _fireGlowMaterials.get(variant);
  if (existing) return existing;

  const isForge = variant === 'forge';
  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    toneMapped: false,
  });
  mat.userData.isStylizedVfxMaterial = true;
  mat.userData.isSharedPooledMaterial = true;

  mat.colorNode = Fn(() => {
    const ndotv = clamp(abs(dot(normalView, positionViewDirection)), float(0.0), float(1.0));
    const t = time;
    const phase = positionWorld.x.mul(2.3).add(positionWorld.z.mul(1.9));
    const flicker = float(0.90)
      .add(sin(t.mul(10.2).add(phase)).mul(0.06))
      .add(cos(t.mul(16.4).sub(phase)).mul(0.04));

    const core = pow(ndotv, float(4.0)).mul(isForge ? 0.64 : 0.48);
    const halo = pow(ndotv, float(1.9)).mul(isForge ? 0.38 : 0.30);
    const col = mix(vec3(1.0, 0.38, 0.06), vec3(1.0, 0.90, 0.48), pow(ndotv, float(2.2)));
    const alpha = clamp(core.add(halo).mul(flicker), float(0.0), float(0.88));
    return vec4(col.mul(flicker), alpha);
  })();

  _fireGlowMaterials.set(variant, mat);
  return mat;
}

function getStylizedFireEmberBedMaterial(variant: StylizedFireVariant): MeshBasicNodeMaterial {
  const existing = _fireEmberBedMaterials.get(variant);
  if (existing) return existing;

  const isForge = variant === 'forge';
  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  mat.userData.isStylizedVfxMaterial = true;
  mat.userData.isSharedPooledMaterial = true;

  mat.colorNode = Fn(() => {
    const p = uv().sub(vec2(0.5, 0.5)).mul(2.0);
    const r = length(p);
    const t = time;
    const phase = positionWorld.x.mul(1.7).add(positionWorld.z.mul(2.3));
    const coalNoise = sin(p.x.mul(11.0).add(t.mul(2.2)).add(phase))
      .mul(cos(p.y.mul(11.0).sub(t.mul(1.8))))
      .mul(0.5)
      .add(0.5);
    const radial = pow(smoothstep(float(1.0), float(0.0), r), float(1.65));
    const pulse = float(0.88).add(sin(t.mul(6.5).add(phase)).mul(0.12));
    const col = mix(
      vec3(0.95, 0.22, 0.03),
      isForge ? vec3(1.0, 0.88, 0.36) : vec3(1.0, 0.72, 0.18),
      coalNoise.mul(0.65).add(radial.mul(0.35))
    );
    const alpha = clamp(radial.mul(0.58).mul(pulse), float(0.0), float(0.75));
    return vec4(col.mul(1.35), alpha);
  })();

  _fireEmberBedMaterials.set(variant, mat);
  return mat;
}

/**
 * Builds a single organic crossed-ribbon flame geometry (zero cones!).
 * Intersecting sculpted S-curved & cupped ribbons ensure rich volume from every camera angle including top-down.
 */
function createCrossedFlameGeometry(
  width: number,
  height: number,
  includeSideLicks: boolean
): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  const addCurvedRibbon = (
    w: number,
    h: number,
    rotY: number,
    offsetX: number,
    offsetY: number,
    offsetZ: number,
    cupDepth: number
  ) => {
    const plane = new THREE.PlaneGeometry(w, h, 6, 12);
    const pos = plane.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i) + h * 0.5; // shift base to y = 0
      const uNorm = px / (w * 0.5); // -1..1
      const vNorm = py / h; // 0..1
      // Organic cup + helical twist + S-curve so ribbons look like 3D volumetric fire sheets
      const sCurveX = Math.sin(vNorm * Math.PI * 1.35) * w * 0.06;
      const pz =
        (1 - uNorm * uNorm) * cupDepth * Math.sin(vNorm * Math.PI) +
        uNorm * Math.sin(vNorm * Math.PI) * cupDepth * 0.35;
      pos.setXYZ(i, px + sCurveX, py, pz);
    }
    pos.needsUpdate = true;
    plane.rotateY(rotY);
    plane.translate(offsetX, offsetY, offsetZ);
    plane.computeVertexNormals();
    parts.push(normalizeForMerge(plane));
    plane.dispose();
  };

  // Primary 4-way star-crossed volumetric ribbons (45 deg apart)
  addCurvedRibbon(width, height, 0.12, 0, 0, 0, width * 0.16);
  addCurvedRibbon(width * 0.96, height * 0.97, Math.PI * 0.25 + 0.12, 0, 0, 0, -width * 0.14);
  addCurvedRibbon(width * 0.92, height * 0.94, Math.PI * 0.5 + 0.12, 0, 0, 0, width * 0.14);
  addCurvedRibbon(width * 0.9, height * 0.91, Math.PI * 0.75 + 0.12, 0, 0, 0, -width * 0.13);

  // Side flame licks for fireplaces, blacksmith forges, and campfires so firebed fills naturally
  if (includeSideLicks) {
    addCurvedRibbon(width * 0.66, height * 0.76, 0.45, -width * 0.32, 0, width * 0.08, width * 0.10);
    addCurvedRibbon(width * 0.62, height * 0.72, -0.55, width * 0.32, 0, -width * 0.07, -width * 0.10);
    addCurvedRibbon(width * 0.58, height * 0.68, 1.35, 0.04, 0, width * 0.26, width * 0.09);
    addCurvedRibbon(width * 0.55, height * 0.64, -1.25, -0.04, 0, -width * 0.24, -width * 0.09);
  }

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged ?? new THREE.PlaneGeometry(width, height, 4, 8);
}

export interface StylizedFireOptions {
  variant: StylizedFireVariant;
  width?: number;
  height?: number;
  glowRadius?: number;
  includeSideLicks?: boolean;
}

/**
 * Builds a complete stylized fire assembly (1 merged crossed-ribbon flame mesh + 1 soft additive warm glow orb + 1 glowing ember bed disc).
 * Zero cones, 100% GPU-animated via TSL, castShadow = false.
 */
export function buildStylizedFireAssembly(opts: StylizedFireOptions): THREE.Group {
  const {
    variant,
    width = variant === 'torch' ? 0.36 : variant === 'forge' ? 0.56 : 0.66,
    height = variant === 'torch' ? 0.58 : variant === 'forge' ? 0.72 : 0.78,
    glowRadius = variant === 'torch' ? 0.38 : variant === 'forge' ? 0.64 : 0.68,
    includeSideLicks = variant !== 'torch',
  } = opts;

  const fireGroup = new THREE.Group();
  fireGroup.userData.isStylizedVfx = true;
  fireGroup.userData.gpuAnimatedFire = true;

  const flameMesh = new THREE.Mesh(
    createCrossedFlameGeometry(width, height, includeSideLicks),
    getStylizedFlameMaterial(variant)
  );
  flameMesh.castShadow = false;
  flameMesh.receiveShadow = false;
  flameMesh.renderOrder = 4;
  flameMesh.userData.noUvNormalize = true;
  flameMesh.userData.isStylizedVfx = true;

  const glowOrb = new THREE.Mesh(
    new THREE.SphereGeometry(glowRadius, 12, 10),
    getStylizedFireGlowOrbMaterial(variant)
  );
  glowOrb.position.y = height * 0.35;
  glowOrb.castShadow = false;
  glowOrb.receiveShadow = false;
  glowOrb.renderOrder = 3;
  glowOrb.userData.noUvNormalize = true;
  glowOrb.userData.isStylizedVfx = true;

  fireGroup.add(glowOrb, flameMesh);

  if (variant !== 'torch') {
    const emberDisc = new THREE.Mesh(
      new THREE.PlaneGeometry(width * 1.35, width * 1.35),
      getStylizedFireEmberBedMaterial(variant)
    );
    emberDisc.rotation.x = -Math.PI / 2;
    emberDisc.position.y = 0.02;
    emberDisc.castShadow = false;
    emberDisc.receiveShadow = false;
    emberDisc.renderOrder = 2;
    emberDisc.userData.noUvNormalize = true;
    emberDisc.userData.isStylizedVfx = true;
    fireGroup.add(emberDisc);
  }

  return fireGroup;
}

// ---------------------------------------------------------------------------
// 2B. TSL WEAPON SLASH CRESCENT & ARCANE SPELL PROJECTILE ASSEMBLIES
// ---------------------------------------------------------------------------

export interface WeaponSlashHandle {
  mesh: THREE.Mesh;
  material: MeshBasicNodeMaterial;
  setSlashStyle: (colorHex: string, opacity: number) => void;
}

/**
 * Builds a TSL shader-driven crescent weapon slash ribbon for hero & enemy melee attacks.
 * Replaces flat solid-colored RingGeometry slashes with a razor-sharp white-hot leading edge,
 * turbulent elemental wake streaks, and smooth radial/angular alpha feathering.
 */
export function buildStylizedWeaponSlashMesh(
  innerRadius = 0.62,
  outerRadius = 1.64,
  thetaStart = -1.2,
  thetaLength = 2.4
): WeaponSlashHandle {
  const geo = new THREE.RingGeometry(innerRadius, outerRadius, 36, 3, thetaStart, thetaLength);
  geo.rotateX(-Math.PI / 2);

  // Compute clean polar UVs: uv.x = angular progress [0=tail .. 1=leading blade tip], uv.y = radial [0=inner .. 1=outer]
  const pos = geo.getAttribute('position');
  const uvAttr = geo.getAttribute('uv');
  const midR = (innerRadius + outerRadius) * 0.5;
  const spanR = Math.max(0.01, outerRadius - innerRadius);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    const ang = Math.atan2(-z, x);
    let uNorm = (ang - thetaStart) / thetaLength;
    uNorm = THREE.MathUtils.clamp(uNorm, 0, 1);
    const vNorm = THREE.MathUtils.clamp((r - innerRadius) / spanR, 0, 1);
    uvAttr.setXY(i, uNorm, vNorm);
    // Subtle 3D blade camber so the slash ribbon has volume from side angles
    const yCamber = Math.sin(uNorm * Math.PI) * (1 - Math.abs(r - midR) / (spanR * 0.5)) * 0.045;
    pos.setY(i, yCamber);
  }
  pos.needsUpdate = true;
  uvAttr.needsUpdate = true;

  const uSlashColor = uniform(new THREE.Color('#FFF2B8'));
  const uSlashOpacity = uniform(0.0);

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  mat.userData.isStylizedVfxMaterial = true;

  mat.colorNode = Fn(() => {
    const u = uv().x; // 0 = trailing tail, 1 = leading slash edge
    const v = uv().y; // 0 = inner radius, 1 = outer blade tip
    const t = time;

    // Razor-sharp outer crescent rim + feathered inner wake
    const radialArc = smoothstep(float(0.04), float(0.68), v).mul(
      smoothstep(float(1.0), float(0.84), v)
    );
    const outerBladeEdge = smoothstep(float(0.62), float(0.92), v).mul(
      smoothstep(float(1.0), float(0.91), v)
    );

    // Angular sweep: smooth tail fade-in -> blazing leading head
    const angularEnvelope = pow(smoothstep(float(0.02), float(0.92), u), float(1.45)).mul(
      smoothstep(float(1.0), float(0.93), u)
    );
    const leadingFlash = smoothstep(float(0.72), float(0.96), u).mul(
      smoothstep(float(1.0), float(0.94), u)
    );

    // High-speed wind-shear streaks along the arc
    const streakA = sin(v.mul(28.0).add(u.mul(14.0)).sub(t.mul(24.0))).mul(0.5).add(0.5);
    const streakB = cos(v.mul(44.0).sub(u.mul(19.0)).add(t.mul(18.0))).mul(0.5).add(0.5);
    const shearStreaks = smoothstep(float(0.32), float(0.86), streakA.mul(0.6).add(streakB.mul(0.45)));

    const baseCol = vec3(uSlashColor.r, uSlashColor.g, uSlashColor.b);
    const hotCoreCol = vec3(1.0, 0.99, 0.94).mul(1.85);
    const coreWeight = clamp(
      outerBladeEdge.mul(0.75).add(leadingFlash.mul(0.85)).add(shearStreaks.mul(0.35)),
      float(0.0),
      float(1.0)
    );
    const finalCol = mix(baseCol.mul(1.25), hotCoreCol, coreWeight);

    const alpha = clamp(
      radialArc
        .mul(angularEnvelope)
        .mul(float(0.55).add(shearStreaks.mul(0.45)).add(outerBladeEdge.mul(0.55)))
        .mul(uSlashOpacity),
      float(0.0),
      float(0.98)
    );
    return vec4(finalCol.mul(alpha), alpha);
  })();

  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = 9;
  mesh.userData.noUvNormalize = true;
  mesh.userData.isStylizedVfx = true;

  return {
    mesh,
    material: mat,
    setSlashStyle: (colorHex: string, opacity: number) => {
      uSlashColor.value.set(colorHex);
      uSlashOpacity.value = THREE.MathUtils.clamp(opacity, 0, 1.2);
    },
  };
}

let _spellCoreMat: MeshBasicNodeMaterial | null = null;
let _spellTailMat: MeshBasicNodeMaterial | null = null;
let _spellRingMat: MeshBasicNodeMaterial | null = null;

/**
 * Builds a multi-layered TSL shader-driven Arcane Spell Projectile (plasma core + Fresnel corona +
 * counter-rotating arcane rings + turbulent comet-tail wake) oriented along +Z / velocity vector.
 */
export function buildArcaneSpellProjectileAssembly(yaw: number): THREE.Group {
  if (!_spellCoreMat) {
    const mat = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
      toneMapped: false,
    });
    mat.userData.isStylizedVfxMaterial = true;
    mat.userData.isSharedPooledMaterial = true;
    mat.colorNode = Fn(() => {
      const ndotv = clamp(abs(dot(normalView, positionViewDirection)), float(0.0), float(1.0));
      const t = time;
      const swirl = sin(positionLocal.x.mul(14.0).add(t.mul(12.0)))
        .mul(cos(positionLocal.y.mul(14.0).sub(t.mul(9.5))))
        .mul(0.5)
        .add(0.5);
      const hotCenter = pow(ndotv, float(2.6));
      const rimCorona = pow(float(1.0).sub(ndotv), float(1.8));
      const col = mix(
        vec3(0.48, 0.26, 1.0),
        mix(vec3(0.18, 0.84, 1.0), vec3(1.0, 0.99, 1.0).mul(1.9), hotCenter),
        swirl.mul(0.45).add(hotCenter.mul(0.55))
      );
      const alpha = clamp(hotCenter.mul(0.95).add(rimCorona.mul(0.75)), float(0.0), float(0.98));
      return vec4(col.mul(1.45), alpha);
    })();
    _spellCoreMat = mat;
  }

  if (!_spellTailMat) {
    const mat = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    mat.userData.isStylizedVfxMaterial = true;
    mat.userData.isSharedPooledMaterial = true;
    mat.colorNode = Fn(() => {
      const u = uv().x;
      const v = uv().y; // 1 near head, 0 at trailing tip
      const t = time;
      const streamA = sin(u.mul(25.13).add(v.mul(14.0)).sub(t.mul(22.0))).mul(0.5).add(0.5);
      const streamB = cos(u.mul(37.7).sub(v.mul(18.0)).sub(t.mul(16.0))).mul(0.5).add(0.5);
      const plasma = smoothstep(float(0.24), float(0.84), streamA.mul(0.6).add(streamB.mul(0.45)));
      const tailFade = pow(smoothstep(float(0.0), float(0.92), v), float(1.5)).mul(
        smoothstep(float(1.0), float(0.85), v)
      );
      const ndotv = clamp(abs(dot(normalView, positionViewDirection)), float(0.0), float(1.0));
      const edgeSoft = pow(ndotv, float(0.75));
      const col = mix(vec3(0.58, 0.22, 0.98), vec3(0.28, 0.92, 1.0).mul(1.6), plasma.mul(v));
      const alpha = clamp(tailFade.mul(edgeSoft).mul(float(0.35).add(plasma.mul(0.65))), float(0.0), float(0.92));
      return vec4(col.mul(alpha), alpha);
    })();
    _spellTailMat = mat;
  }

  if (!_spellRingMat) {
    const mat = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    mat.userData.isStylizedVfxMaterial = true;
    mat.userData.isSharedPooledMaterial = true;
    mat.colorNode = Fn(() => {
      const p = uv().sub(vec2(0.5, 0.5)).mul(2.0);
      const r = length(p);
      const ring = float(1.0).sub(smoothstep(float(0.04), float(0.18), abs(r.sub(0.78))));
      const ticks = sin(p.x.mul(18.0).add(time.mul(14.0))).mul(cos(p.y.mul(18.0).sub(time.mul(11.0)))).mul(0.5).add(0.5);
      const col = mix(vec3(0.65, 0.35, 1.0), vec3(0.55, 0.96, 1.0).mul(1.7), ticks);
      const alpha = clamp(ring.mul(float(0.55).add(ticks.mul(0.45))), float(0.0), float(0.95));
      return vec4(col.mul(alpha), alpha);
    })();
    _spellRingMat = mat;
  }

  const group = new THREE.Group();
  group.rotation.y = yaw;
  group.userData.isStylizedVfx = true;

  // 1. Plasma core sphere
  const coreMesh = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), _spellCoreMat);
  coreMesh.renderOrder = 9;
  coreMesh.userData.noUvNormalize = true;
  group.add(coreMesh);

  // 2. Comet plasma wake tail extending backward along -Z
  const tailGeo = new THREE.CylinderGeometry(0.02, 0.22, 1.35, 14, 4, true);
  tailGeo.rotateX(Math.PI / 2);
  tailGeo.translate(0, 0, -0.68);
  const tailMesh = new THREE.Mesh(tailGeo, _spellTailMat);
  tailMesh.renderOrder = 8;
  tailMesh.userData.noUvNormalize = true;
  group.add(tailMesh);

  // 3. Dual tilted arcane orbit rings
  const ringA = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.78), _spellRingMat);
  ringA.rotation.set(0.55, 0.25, 0);
  ringA.renderOrder = 9;
  ringA.userData.noUvNormalize = true;
  ringA.userData.isSpellOrbitRingA = true;
  group.add(ringA);

  const ringB = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 0.64), _spellRingMat);
  ringB.rotation.set(-0.6, -0.35, 0.8);
  ringB.renderOrder = 9;
  ringB.userData.noUvNormalize = true;
  ringB.userData.isSpellOrbitRingB = true;
  group.add(ringB);

  return group;
}

// ---------------------------------------------------------------------------
// 3. SOFT VOLUMETRIC LANTERN HALOS & EDGE-FREE LIGHT SHAFTS (ZERO HARD CONES!)
// ---------------------------------------------------------------------------

let _villageLanternHaloMat: MeshBasicNodeMaterial | null = null;
let _alwaysOnLanternHaloMat: MeshBasicNodeMaterial | null = null;
let _villageLightPoolMat: MeshBasicNodeMaterial | null = null;
let _alwaysOnLightPoolMat: MeshBasicNodeMaterial | null = null;

/**
 * Shared Fresnel-faded golden atmospheric lantern halo material.
 * Because every village lantern halo shares this exact singleton material and relies purely on
 * normalView + positionViewDirection + positionWorld, rebuildStaticBatch merges ALL village lantern halos
 * into ONE single draw call for the entire town!
 */
export function getStylizedLanternHaloMaterial(useNightFactor = true): MeshBasicNodeMaterial {
  if (useNightFactor && _villageLanternHaloMat) return _villageLanternHaloMat;
  if (!useNightFactor && _alwaysOnLanternHaloMat) return _alwaysOnLanternHaloMat;

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
  });
  mat.userData.isStylizedVfxMaterial = true;
  mat.userData.isSharedPooledMaterial = true;

  mat.colorNode = Fn(() => {
    const ndotv = clamp(abs(dot(normalView, positionViewDirection)), float(0.0), float(1.0));
    const t = time;
    const phase = positionWorld.x.mul(1.7).add(positionWorld.z.mul(2.1));
    const flicker = float(0.93).add(sin(t.mul(4.8).add(phase)).mul(0.05)).add(cos(t.mul(8.1).sub(phase)).mul(0.02));
    const nightScale = useNightFactor ? smoothstep(float(0.02), float(0.75), uVillageNightLampFactor) : float(1.0);

    // Tight cream-white lantern core + silky wide golden twilight aura (zero hard sphere edges!)
    const core = pow(ndotv, float(5.4)).mul(0.54);
    const aura = pow(ndotv, float(2.25)).mul(0.32);
    const outerMist = pow(ndotv, float(1.35)).mul(0.08);
    const warmCol = mix(vec3(1.0, 0.64, 0.22), vec3(1.0, 0.94, 0.72), pow(ndotv, float(3.2)));
    const alpha = clamp(core.add(aura).add(outerMist).mul(flicker).mul(nightScale), float(0.0), float(0.88));
    return vec4(warmCol, alpha);
  })();

  if (useNightFactor) {
    _villageLanternHaloMat = mat;
  } else {
    _alwaysOnLanternHaloMat = mat;
  }
  return mat;
}

/**
 * Shared edge-free volumetric lantern light mist shaft (replaces rigid ConeGeometry light cones).
 * Uses strong Fresnel view-angle dissolution + top/bottom vertical feathering + drifting warm dust shimmer
 * so NO geometric cone edge is ever visible from any camera angle!
 */
export function getVolumetricLightConeMaterial(useNightFactor = true): MeshBasicNodeMaterial {
  if (useNightFactor && _villageLightPoolMat) return _villageLightPoolMat;
  if (!useNightFactor && _alwaysOnLightPoolMat) return _alwaysOnLightPoolMat;

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
  });
  mat.userData.isStylizedVfxMaterial = true;
  mat.userData.isSharedPooledMaterial = true;

  mat.colorNode = Fn(() => {
    const u = uv().x;
    const v = uv().y; // 1 = top at lantern, 0 = bottom near ground
    const t = time;
    const phase = positionWorld.x.mul(1.3).add(positionWorld.z.mul(1.9));
    const nightScale = useNightFactor ? smoothstep(float(0.04), float(0.82), uVillageNightLampFactor) : float(1.0);

    // Strong Gaussian Fresnel silhouette dissolution erases any cone/cylinder edge from every angle
    const ndotv = clamp(abs(dot(normalView, positionViewDirection)), float(0.0), float(1.0));
    const edgeSoft = pow(smoothstep(float(0.0), float(0.92), ndotv), float(3.2));

    // Smooth vertical melt: bright warm mist below lantern -> dissolves invisibly before ground
    const topFeather = smoothstep(float(1.0), float(0.82), v);
    const bottomMelt = pow(smoothstep(float(0.0), float(0.88), v), float(1.55));

    // Subtle drifting golden dust-mote shimmer inside the warm lantern mist
    const moteA = sin(u.mul(18.84).add(t.mul(0.55)).add(v.mul(7.0)).add(phase)).mul(0.5).add(0.5);
    const moteB = cos(v.mul(14.0).sub(t.mul(0.75)).add(u.mul(12.56))).mul(0.5).add(0.5);
    const dustGlow = float(0.90).add(moteA.mul(moteB).mul(0.24));

    const col = mix(vec3(1.0, 0.66, 0.24), vec3(1.0, 0.88, 0.56), v);
    const alpha = clamp(
      edgeSoft.mul(topFeather).mul(bottomMelt).mul(dustGlow).mul(0.26).mul(nightScale),
      float(0.0),
      float(0.36)
    );
    return vec4(col, alpha);
  })();

  if (useNightFactor) {
    _villageLightPoolMat = mat;
  } else {
    _alwaysOnLightPoolMat = mat;
  }
  return mat;
}

/**
 * Creates a soft golden volumetric halo orb centered on a lantern.
 * Batch-safe: shares singleton TSL material so all village lantern halos
 * merge into 1 single draw call during world static batching!
 */
export function createStylizedLanternHaloMesh(
  radius = 0.52,
  useNightFactor = true
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 12, 10),
    getStylizedLanternHaloMaterial(useNightFactor)
  );
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = 3;
  mesh.userData.noUvNormalize = true;
  mesh.userData.isLanternHalo = true;
  mesh.userData.isStylizedVfx = true;
  return mesh;
}

/**
 * Creates an edge-free atmospheric warm light mist pool beneath a tall street lamp.
 * Completely eliminates the hard geometric cone silhouette from every viewing angle.
 */
export function createSoftVolumetricLightPoolMesh(
  topRadius = 0.24,
  bottomRadius = 1.48,
  height = 2.35,
  useNightFactor = true
): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(topRadius, bottomRadius, height, 24, 6, true);
  const mesh = new THREE.Mesh(geo, getVolumetricLightConeMaterial(useNightFactor));
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = 2;
  mesh.userData.noUvNormalize = true;
  mesh.userData.isLanternHalo = true;
  mesh.userData.isStylizedVfx = true;
  return mesh;
}

let _softGroundGlowMat: MeshBasicNodeMaterial | null = null;

/**
 * Shared radial-feathered warm ground light pool (eliminates sharp CircleGeometry edges).
 */
export function createSoftGroundLightPoolMesh(radius = 1.48): THREE.Mesh {
  if (!_softGroundGlowMat) {
    const mat = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    mat.userData.isStylizedVfxMaterial = true;
    mat.userData.isSharedPooledMaterial = true;
    mat.colorNode = Fn(() => {
      const p = uv().sub(vec2(0.5, 0.5)).mul(2.0);
      const r = length(p);
      const falloff = pow(smoothstep(float(1.0), float(0.0), r), float(2.1));
      const col = mix(vec3(1.0, 0.65, 0.22), vec3(1.0, 0.90, 0.56), smoothstep(float(0.65), float(0.0), r));
      return vec4(col, falloff.mul(0.28));
    })();
    _softGroundGlowMat = mat;
  }
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), _softGroundGlowMat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = 2;
  mesh.userData.noUvNormalize = true;
  mesh.userData.isLanternHalo = true;
  return mesh;
}

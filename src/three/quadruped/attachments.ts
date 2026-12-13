import * as THREE from 'three';
import type {
  MonsterBrowRidgeConfig,
  MonsterEarsConfig,
  MonsterWingStyle,
} from '../../types/maker';
import {
  polygonizeSdfToGeometry,
  SdfFieldEvaluator,
  type SdfPrimitive,
} from '../world/sdfMarchingCubes';
import {
  buildSculptedBrowRidgeMesh,
  createLoftedMandibleGeometry,
} from '../characterMaker/faceGeometry';
import { MONSTER_SDF_PART_INDEX } from './presetsAndResolve';
import type { ResolvedMonsterBlueprint } from './types';
import { hashInt01, hexToRgbTuple, tupleVec } from './surfaceCoat';

let cachedOrganicSdfSphereGeo: THREE.BufferGeometry | null = null;
export function getCachedOrganicSdfSphereGeo(): THREE.BufferGeometry {
  if (cachedOrganicSdfSphereGeo) return cachedOrganicSdfSphereGeo;
  const prim: SdfPrimitive = {
    kind: 'ellipsoid',
    a: [0, 0, 0],
    b: [0.46, 0.46, 0.46],
    startRadius: 0.46,
    midRadius: 0.46,
    endRadius: 0.46,
    curvature: 0,
    blendScale: 0.5,
    color: [1, 1, 1],
    boneA: 0,
  };
  const evaluator = new SdfFieldEvaluator([prim], 0.04);
  const res = polygonizeSdfToGeometry(evaluator, 1, 26, false);
  const geo = res.geometry;
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  if (bb) {
    const center = new THREE.Vector3();
    bb.getCenter(center);
    const size = new THREE.Vector3();
    bb.getSize(size);
    const maxR = Math.max(0.001, Math.max(size.x, size.y, size.z) * 0.5);
    geo.translate(-center.x, -center.y, -center.z);
    geo.scale(1 / maxR, 1 / maxR, 1 / maxR);
  }
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  cachedOrganicSdfSphereGeo = geo;
  return geo;
}

let cachedCrystalSdfGeo: THREE.BufferGeometry | null = null;
function getCachedCrystalSdfGeo(): THREE.BufferGeometry {
  if (cachedCrystalSdfGeo) return cachedCrystalSdfGeo;
  const prims: SdfPrimitive[] = [
    {
      kind: 'capsule',
      a: [0, 0.04, 0],
      b: [0, 0.92, -0.05],
      oval: [1.0, 0.85],
      startRadius: 0.24,
      midRadius: 0.32,
      endRadius: 0.04,
      curvature: 0.04,
      blendScale: 0.25,
      color: [1, 1, 1],
      boneA: 0,
    },
    {
      kind: 'capsule',
      a: [-0.14, 0.05, 0.04],
      b: [-0.22, 0.56, -0.04],
      oval: [0.9, 0.9],
      startRadius: 0.14,
      midRadius: 0.15,
      endRadius: 0.03,
      curvature: 0,
      blendScale: 0.22,
      color: [1, 1, 1],
      boneA: 0,
    },
  ];
  const evaluator = new SdfFieldEvaluator(prims, 0.03);
  const geo = polygonizeSdfToGeometry(evaluator, 1, 26, false).geometry;
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  if (bb) {
    const c = new THREE.Vector3();
    bb.getCenter(c);
    const s = new THREE.Vector3();
    bb.getSize(s);
    const rx = Math.max(0.001, s.x * 0.5);
    const rz = Math.max(0.001, s.z * 0.5);
    const h = Math.max(0.001, s.y);
    geo.translate(-c.x, -bb.min.y, -c.z);
    geo.scale(1 / rx, 1 / h, 1 / rz);
  }
  geo.computeVertexNormals();
  cachedCrystalSdfGeo = geo;
  return geo;
}

export function createConformingDiscGeo(
  rx: number,
  ry: number,
  shellRadius: number,
  segTheta = 24,
  segRings = 8,
  offX = 0,
  offY = 0
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const verts: number[] = [];
  const norms: number[] = [];
  const indices: number[] = [];

  const cSq = offX * offX + offY * offY;
  const cz = Math.sqrt(Math.max(0.01, shellRadius * shellRadius - cSq));
  const cLen = Math.sqrt(cSq + cz * cz) || 1;
  verts.push(offX, offY, cz);
  norms.push(offX / cLen, offY / cLen, cz / cLen);

  for (let r = 1; r <= segRings; r++) {
    const f = r / segRings;
    for (let s = 0; s < segTheta; s++) {
      const a = (s / segTheta) * Math.PI * 2;
      const x = offX + Math.cos(a) * rx * f;
      const y = offY + Math.sin(a) * ry * f;
      const rSq = x * x + y * y;
      const z = Math.sqrt(Math.max(0.01, shellRadius * shellRadius - rSq));
      verts.push(x, y, z);
      const len = Math.sqrt(x * x + y * y + z * z) || 1;
      norms.push(x / len, y / len, z / len);
    }
  }

  for (let s = 0; s < segTheta; s++) {
    const next = (s + 1) % segTheta;
    indices.push(0, 1 + s, 1 + next);
  }
  for (let r = 1; r < segRings; r++) {
    const prevRing = 1 + (r - 1) * segTheta;
    const curRing = 1 + r * segTheta;
    for (let s = 0; s < segTheta; s++) {
      const next = (s + 1) % segTheta;
      indices.push(prevRing + s, curRing + s, curRing + next);
      indices.push(prevRing + s, curRing + next, prevRing + next);
    }
  }

  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norms, 3));
  geo.setIndex(indices);
  return geo;
}

export function createConformingStarGeo(
  outerRx: number,
  outerRy: number,
  points: number,
  innerRatio: number,
  shellRadius: number,
  offX = 0,
  offY = 0
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const verts: number[] = [];
  const norms: number[] = [];
  const indices: number[] = [];

  const cSq = offX * offX + offY * offY;
  const cz = Math.sqrt(Math.max(0.01, shellRadius * shellRadius - cSq));
  const cLen = Math.sqrt(cSq + cz * cz) || 1;
  verts.push(offX, offY, cz);
  norms.push(offX / cLen, offY / cLen, cz / cLen);

  const totalSeg = points * 2;
  for (let i = 0; i < totalSeg; i++) {
    const a = (i / totalSeg) * Math.PI * 2 + Math.PI * 0.25;
    const mult = i % 2 === 0 ? 1.0 : innerRatio;
    const x = offX + Math.cos(a) * outerRx * mult;
    const y = offY + Math.sin(a) * outerRy * mult;
    const rSq = x * x + y * y;
    const z = Math.sqrt(Math.max(0.01, shellRadius * shellRadius - rSq));
    verts.push(x, y, z);
    const len = Math.sqrt(x * x + y * y + z * z) || 1;
    norms.push(x / len, y / len, z / len);
  }

  for (let i = 0; i < totalSeg; i++) {
    const next = (i + 1) % totalSeg;
    indices.push(0, 1 + i, 1 + next);
  }

  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norms, 3));
  geo.setIndex(indices);
  return geo;
}

/** Smoothly curved sculpted pin/fin geometry with continuous C1 rounded tip cap (no sharp apex rim) */
export function createSculptedPinGeometry(
  baseRx: number,
  baseRz: number,
  height: number,
  softness: number,
  curveBack = 0,
  radialSegs = 14,
  heightSegs = 12
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const s = THREE.MathUtils.clamp(softness, 0, 1);
  const verts: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= heightSegs; iy++) {
    const t = iy / heightSegs;
    // Continuous rounded dome curve near top so tip softens smoothly without faceted corners
    const tipSmooth = Math.sin(Math.min(1, t) * Math.PI * 0.5);
    const sharpProfile = Math.pow(Math.max(0, 1 - t), 0.92);
    const softProfile = Math.sqrt(Math.max(0, 1 - Math.pow(t, 1.85)));
    const tipRoundCap = t > 0.82 ? Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.82) / 0.18, 2))) : 1;
    const baseBlend = THREE.MathUtils.lerp(sharpProfile, softProfile, s);
    const rProfile = iy === heightSegs ? 0 : baseBlend * (s > 0.05 ? THREE.MathUtils.lerp(1, tipRoundCap, Math.min(1, s * 1.4)) : 1);
    const yPos = THREE.MathUtils.lerp(t, tipSmooth, s * 0.22) * height;
    const zCurve = -curveBack * Math.pow(t, 1.55) * height;

    for (let ix = 0; ix < radialSegs; ix++) {
      const a = (ix / radialSegs) * Math.PI * 2;
      verts.push(
        Math.cos(a) * baseRx * rProfile,
        yPos,
        Math.sin(a) * baseRz * rProfile + zCurve
      );
    }
  }

  for (let iy = 0; iy < heightSegs; iy++) {
    const r0 = iy * radialSegs;
    const r1 = (iy + 1) * radialSegs;
    for (let ix = 0; ix < radialSegs; ix++) {
      const next = (ix + 1) % radialSegs;
      indices.push(r0 + ix, r0 + next, r1 + next);
      indices.push(r0 + ix, r1 + next, r1 + ix);
    }
  }

  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Smooth organic ear geometry that puffs from thin leaf/pinna to thick, plush, pillowed lobe
 * with zero harsh angled edges or flat corners at any thickness or softness setting.
 */
export function createOrganicEarGeometry(
  baseWidth: number,
  baseThick: number,
  height: number,
  softness: number,
  thicknessFactor: number,
  curveBack = 0.12,
  hollowFront = 0.25,
  radialSegs = 22,
  heightSegs = 14,
  baseScale = 1.0,
  tipScale = 1.0,
  pointiness = 0.5
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const s = THREE.MathUtils.clamp(softness, 0, 1);
  const thick = THREE.MathUtils.clamp(thicknessFactor, 0.35, 2.5);
  const pointExp = THREE.MathUtils.lerp(0.55, 1.45, THREE.MathUtils.clamp(pointiness, 0, 1));
  // Fattening gently puffs width & rounds edges so thickened ears feel plump and soft, never boxy
  const plumpGain = Math.max(0, thick - 1.0);
  const effSoft = THREE.MathUtils.clamp(Math.max(0.22, s) + plumpGain * 0.26, 0.22, 1.0);
  const effWidth = baseWidth * (1 + plumpGain * 0.22);
  const effThick = baseThick * thick;
  const effHollow = hollowFront * THREE.MathUtils.clamp(1.25 - thick * 0.62, 0, 1);

  const verts: number[] = [];
  const indices: number[] = [];

  // Bottom rounded pole so underside never shows a sharp cut edge
  const bottomDepth = Math.min(effThick * 0.65, height * 0.14);
  verts.push(0, -bottomDepth, 0);

  for (let iy = 0; iy <= heightSegs; iy++) {
    const t = iy / heightSegs;
    const widthProfile = THREE.MathUtils.lerp(baseScale, tipScale, Math.pow(t, 0.85));
    // Organic pinna longitudinal silhouette: slight belly swell near lower-mid, then C1 rounded crown dome
    const swell = Math.sin(t * Math.PI) * (0.14 + plumpGain * 0.12);
    const sharpPinna = Math.pow(Math.max(0, 1 - t), 0.78 * pointExp) * (1 + swell);
    const pillowLobe = Math.pow(Math.max(0, 1 - Math.pow(t, 1.85 / Math.max(0.65, pointExp))), 0.54) * (1 + swell * 1.15);
    let rHoriz = THREE.MathUtils.lerp(sharpPinna, pillowLobe, effSoft) * widthProfile;
    let rDepth = THREE.MathUtils.lerp(
      Math.pow(Math.max(0, 1 - t), 0.7) * (1 + swell * 0.9),
      pillowLobe,
      Math.max(effSoft, 0.45)
    );
    // Smooth dome crown cap over top 22% so tip has continuous C1 surface normals
    if (t > 0.78) {
      const u = (t - 0.78) / 0.22;
      const dome = Math.sqrt(Math.max(0, 1 - u * u));
      rHoriz *= dome;
      rDepth *= dome;
    }
    if (iy === heightSegs) {
      rHoriz = 0;
      rDepth = 0;
    }
    const yPos = t * height;
    const zCurve = -curveBack * Math.pow(t, 1.45) * height;

    for (let ix = 0; ix < radialSegs; ix++) {
      const a = (ix / radialSegs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      // Smooth super-ellipse / organic pinna cross-section: gentle anterior bowl when thin, convex pillow when thick
      const frontPinch = sa > 0 ? -effHollow * Math.pow(ca * ca < 0.75 ? 1 - ca * ca : 0, 1.2) * (1 - t * 0.5) : 0;
      const backPillow = sa < 0 ? 0.16 * (1 + plumpGain * 0.4) * Math.sin(t * Math.PI) : 0;
      const x = ca * effWidth * rHoriz;
      const z = (sa + frontPinch - backPillow) * effThick * rDepth + zCurve;
      verts.push(x, yPos, z);
    }
  }

  // Cap bottom pole smoothly to ring 0
  const ring0Start = 1;
  for (let ix = 0; ix < radialSegs; ix++) {
    const next = (ix + 1) % radialSegs;
    indices.push(0, ring0Start + next, ring0Start + ix);
  }

  for (let iy = 0; iy < heightSegs; iy++) {
    const r0 = ring0Start + iy * radialSegs;
    const r1 = ring0Start + (iy + 1) * radialSegs;
    for (let ix = 0; ix < radialSegs; ix++) {
      const next = (ix + 1) % radialSegs;
      indices.push(r0 + ix, r0 + next, r1 + next);
      indices.push(r0 + ix, r1 + next, r1 + ix);
    }
  }

  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export interface SdfSnapResult {
  point: THREE.Vector3;
  normal: THREE.Vector3;
}

export function snapToSdfSurface(
  evaluator: SdfFieldEvaluator,
  interiorOrigin: THREE.Vector3,
  rayDir: THREE.Vector3,
  fallbackWorldPt: THREE.Vector3,
  maxDist = 0.8
): SdfSnapResult {
  const dir = rayDir.clone();
  if (dir.lengthSq() < 1e-8) dir.set(0, 1, 0);
  else dir.normalize();
  const hit = evaluator.projectOutwardFromInterior(interiorOrigin, dir, maxDist);
  if (hit) return hit;
  return evaluator.projectPointToSurface(fallbackWorldPt, dir, 24);
}

export function isUnifiedSdfHornStyle(style: ResolvedMonsterBlueprint['hornStyle']): boolean {
  // All horn styles now emit skull-fused SDF root sockets + solid parametric meshes in buildHornAttachment
  // so no horn tip or branch ever drops Marching Cubes voxels at any scale/thickness.
  void style;
  return false;
}

/**
 * Builds a solid, closed, smoothly tapered 3D tube along a CatmullRomCurve3
 * with optional helical spiral fluting (for unicorn spires) and rounded tip cap.
 * Unlike Marching Cubes SDF capsules, this never drops thin tips or breaks apart.
 */
function createTaperedBranchGeometry(
  curve: THREE.CatmullRomCurve3,
  rStart: number,
  rEnd: number,
  tubularSegments = 20,
  radialSegments = 12,
  spiralOpts?: { turns: number; depth: number }
): THREE.BufferGeometry {
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const pt = new THREE.Vector3();
  const nVec = new THREE.Vector3();
  const bVec = new THREE.Vector3();

  const ringStride = radialSegments + 1;
  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    curve.getPointAt(t, pt);
    nVec.copy(frames.normals[i]);
    bVec.copy(frames.binormals[i]);

    // Smooth sculptural taper (slightly fuller mid-shaft, graceful taper toward tip)
    const baseRad = THREE.MathUtils.lerp(rStart, rEnd, Math.pow(t, 0.88));
    // Rounded tip dome on the final segment
    const tipFade = t > 0.94 ? Math.cos(((t - 0.94) / 0.06) * Math.PI * 0.42) : 1.0;

    for (let j = 0; j <= radialSegments; j++) {
      const u = j / radialSegments;
      const theta = u * Math.PI * 2;
      let r = Math.max(0.0025, baseRad * tipFade);
      if (spiralOpts && spiralOpts.depth > 0) {
        const fluteFade = Math.sin(Math.min(1, t * 5) * Math.PI * 0.5) * (1 - t * 0.35);
        const groove = Math.sin(theta * 1 + t * Math.PI * 2 * spiralOpts.turns);
        r *= 1 + groove * spiralOpts.depth * fluteFade;
      }
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      positions.push(
        pt.x + (nVec.x * cosT + bVec.x * sinT) * r,
        pt.y + (nVec.y * cosT + bVec.y * sinT) * r,
        pt.z + (nVec.z * cosT + bVec.z * sinT) * r
      );
      uvs.push(u, t);
    }
  }

  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * ringStride + j;
      const b = (i + 1) * ringStride + j;
      const c = a + 1;
      const d = b + 1;
      indices.push(a, b, c, c, b, d);
    }
  }

  // Solid tip apex cap so the horn tip is completely closed
  const tipCenterIdx = positions.length / 3;
  const tipPt = curve.getPointAt(1);
  const tipTan = curve.getTangentAt(1).normalize();
  const tipApex = tipPt.clone().addScaledVector(tipTan, rEnd * 0.75);
  positions.push(tipApex.x, tipApex.y, tipApex.z);
  uvs.push(0.5, 1);
  const lastRingStart = tubularSegments * ringStride;
  for (let j = 0; j < radialSegments; j++) {
    indices.push(lastRingStart + j, tipCenterIdx, lastRingStart + j + 1);
  }

  // Solid base cap
  const baseCenterIdx = positions.length / 3;
  const basePt = curve.getPointAt(0);
  positions.push(basePt.x, basePt.y, basePt.z);
  uvs.push(0.5, 0);
  for (let j = 0; j < radialSegments; j++) {
    indices.push(0 + j + 1, baseCenterIdx, 0 + j);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function isUnifiedSdfSpikeStyle(bp: ResolvedMonsterBlueprint): boolean {
  if (!bp.spikes.enabled) return false;
  const soft = THREE.MathUtils.clamp(bp.spikes.softness ?? 0.2, 0, 1);
  return bp.spikes.style !== 'crystalSpines' || soft > 0.35;
}

function computeHornAnchorOnSkull(
  bp: ResolvedMonsterBlueprint,
  evaluator: SdfFieldEvaluator,
  originWorld: THREE.Vector3,
  headFwd: THREE.Vector3,
  sideRight: THREE.Vector3,
  lateralOffset: number,
  upDirWeight: number,
  fwdDirWeight: number,
  embed: number
): THREE.Vector3 {
  const hc = bp.horns;
  const upVec = new THREE.Vector3(0, 1, 0);
  const ray = upVec
    .clone()
    .multiplyScalar(upDirWeight)
    .addScaledVector(sideRight, lateralOffset)
    .addScaledVector(headFwd, fwdDirWeight)
    .add(new THREE.Vector3(0, hc.offsetY * 0.45, hc.offsetZ * 0.45));
  const fallback = originWorld
    .clone()
    .addScaledVector(sideRight, lateralOffset * bp.head.midRadius)
    .addScaledVector(upVec, bp.head.midRadius * 0.72 + bp.head.crownHeight + hc.offsetY)
    .addScaledVector(headFwd, fwdDirWeight * bp.head.length * 0.25 + hc.offsetZ);
  const hit = snapToSdfSurface(evaluator, originWorld, ray, fallback, 0.85);
  return hit.point.clone().addScaledVector(hit.normal, -embed);
}

/**
 * Emits unified skull-fused SDF horn/antler primitives (matching Character Maker horn parity)
 * so horns fillet seamlessly out of the skull clay and deform cleanly with the head bone.
 * Crystal crowns still receive an SDF skull-seat socket pad while keeping crystalline shards separate.
 */
export function appendHornSdfPrimitives(
  prims: SdfPrimitive[],
  bp: ResolvedMonsterBlueprint,
  evaluatorPre: SdfFieldEvaluator,
  headIdx: number,
  headCenter: THREE.Vector3,
  headFwd: THREE.Vector3,
  sideRight: THREE.Vector3,
  muzzleTopAnchor: THREE.Vector3,
  yawRad: number
): void {
  const style = bp.hornStyle;
  if (style === 'none') return;
  const hc = bp.horns;
  const L = THREE.MathUtils.clamp(hc.length, 0.08, 0.9);
  const T = THREE.MathUtils.clamp(hc.thickness, 0.4, 2.2);
  const soft = THREE.MathUtils.clamp(hc.softness ?? 0.14, 0, 1);
  const sweepRad = THREE.MathUtils.degToRad(hc.sweepDeg);
  const spreadDirScale = hc.spreadX / Math.max(0.06, bp.head.midRadius);
  const hCol = hexToRgbTuple(hc.color);
  const skullCol = hexToRgbTuple(bp.head.color);
  const hornBlend = THREE.MathUtils.lerp(0.24, 0.42, soft);

  const pushHornChain = (
    anchorWorld: THREE.Vector3,
    localPts: THREE.Vector3[],
    localEuler: THREE.Euler | null,
    rStart: number,
    rEnd: number,
    blendScale = hornBlend,
    curvature = -0.04
  ) => {
    const qRot = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(0, yawRad, 0, 'YXZ')
    );
    if (localEuler) {
      qRot.multiply(new THREE.Quaternion().setFromEuler(localEuler));
    }
    const worldPts = localPts.map((p) => p.clone().applyQuaternion(qRot).add(anchorWorld));
    const segs = worldPts.length - 1;
    for (let i = 0; i < segs; i++) {
      const f0 = i / segs;
      const f1 = (i + 1) / segs;
      const sharp0 = THREE.MathUtils.lerp(rStart, rEnd, f0);
      const soft0 = THREE.MathUtils.lerp(rEnd, rStart, Math.pow(Math.max(0, 1 - Math.pow(f0, 1.85)), 0.52));
      const sharp1 = THREE.MathUtils.lerp(rStart, rEnd, f1);
      const soft1 = THREE.MathUtils.lerp(rEnd, rStart, Math.pow(Math.max(0, 1 - Math.pow(f1, 1.85)), 0.52));
      const ra = Math.max(0.005, THREE.MathUtils.lerp(sharp0, soft0, soft));
      const rb = Math.max(0.004, THREE.MathUtils.lerp(sharp1, soft1, soft));
      prims.push({
        kind: 'capsule',
        a: tupleVec(worldPts[i]),
        b: tupleVec(worldPts[i + 1]),
        startRadius: ra,
        midRadius: (ra + rb) * 0.52,
        endRadius: rb,
        curvature,
        blendScale: i === 0 ? Math.max(blendScale, 0.32) : blendScale,
        color: hCol,
        boneA: headIdx,
        partIndex: MONSTER_SDF_PART_INDEX.horns,
        seamZone: 13,
        sdfGroup: 0,
        skinGroup: 0,
      });
    }
  };

  if (style === 'crystalCrown') {
    const count = 5;
    for (let i = 0; i < count; i++) {
      const frac = i / (count - 1) - 0.5;
      const anchor = computeHornAnchorOnSkull(
        bp,
        evaluatorPre,
        headCenter,
        headFwd,
        sideRight,
        frac * spreadDirScale * 1.4,
        1.0,
        -0.24 - Math.abs(frac) * 0.35 + hc.offsetZ * 2.0,
        0.008
      );
      const padR = Math.max(0.014, 0.03 * T);
      prims.push({
        kind: 'ellipsoid',
        a: tupleVec(anchor),
        b: [padR * 1.15, padR * 0.65, padR * 1.15],
        startRadius: padR,
        midRadius: padR,
        endRadius: padR,
        curvature: 0,
        blendScale: 0.34,
        color: skullCol,
        boneA: headIdx,
        partIndex: MONSTER_SDF_PART_INDEX.horns,
        seamZone: 13,
        sdfGroup: 0,
        skinGroup: 0,
      });
    }
    return;
  }

  if (style === 'twinHorns' || style === 'devilSweep') {
    const baseR = 0.04 * T;
    ([-1, 1] as const).forEach((s) => {
      const anchor = computeHornAnchorOnSkull(
        bp,
        evaluatorPre,
        headCenter,
        headFwd,
        sideRight,
        s * spreadDirScale * 0.72,
        1.0,
        -0.18 + hc.offsetZ * 2.2,
        0.016
      );
      prims.push({
        kind: 'ellipsoid',
        a: tupleVec(anchor.clone().add(new THREE.Vector3(0, 0.01, 0))),
        b: [baseR * 1.32, baseR * 0.72, baseR * 1.32],
        startRadius: baseR * 1.2,
        midRadius: baseR * 1.2,
        endRadius: baseR * 1.2,
        curvature: 0,
        blendScale: 0.36,
        color: skullCol,
        boneA: headIdx,
        partIndex: MONSTER_SDF_PART_INDEX.horns,
        seamZone: 13,
        sdfGroup: 0,
        skinGroup: 0,
      });
    });
  } else if (style === 'ramCurl') {
    const baseR = 0.048 * T;
    ([-1, 1] as const).forEach((s) => {
      const anchor = computeHornAnchorOnSkull(
        bp,
        evaluatorPre,
        headCenter,
        headFwd,
        sideRight,
        s * spreadDirScale * 0.85,
        0.82,
        -0.15 + hc.offsetZ * 2.0,
        0.018
      );
      prims.push({
        kind: 'ellipsoid',
        a: tupleVec(anchor.clone().add(new THREE.Vector3(0, 0.008, 0))),
        b: [baseR * 1.28, baseR * 0.8, baseR * 1.28],
        startRadius: baseR * 1.18,
        midRadius: baseR * 1.18,
        endRadius: baseR * 1.18,
        curvature: 0,
        blendScale: 0.38,
        color: skullCol,
        boneA: headIdx,
        partIndex: MONSTER_SDF_PART_INDEX.horns,
        seamZone: 13,
        sdfGroup: 0,
        skinGroup: 0,
      });
    });
  } else if (style === 'stagAntlers') {
    // Emit only the skull-fused coronet burr sockets into SDF; the branching antlers themselves
    // are built as solid parametric tubes in buildHornAttachment so thin tines never drop voxels.
    const baseR = 0.038 * T;
    ([-1, 1] as const).forEach((s) => {
      const anchor = computeHornAnchorOnSkull(
        bp,
        evaluatorPre,
        headCenter,
        headFwd,
        sideRight,
        s * spreadDirScale * 0.7,
        1.0,
        -0.22 + hc.offsetZ * 2.0,
        0.016
      );
      prims.push({
        kind: 'ellipsoid',
        a: tupleVec(anchor.clone().add(new THREE.Vector3(0, 0.012, 0))),
        b: [baseR * 1.42, baseR * 0.72, baseR * 1.42],
        startRadius: baseR * 1.28,
        midRadius: baseR * 1.28,
        endRadius: baseR * 1.28,
        curvature: 0,
        blendScale: 0.36,
        color: skullCol,
        boneA: headIdx,
        partIndex: MONSTER_SDF_PART_INDEX.horns,
        seamZone: 13,
        sdfGroup: 0,
        skinGroup: 0,
      });
    });
  } else if (style === 'crownSpikes') {
    const count = 5;
    const baseR = 0.036 * T;
    for (let i = 0; i < count; i++) {
      const frac = i / (count - 1) - 0.5;
      const anchor = computeHornAnchorOnSkull(
        bp,
        evaluatorPre,
        headCenter,
        headFwd,
        sideRight,
        frac * spreadDirScale * 1.4,
        1.0,
        -0.24 - Math.abs(frac) * 0.35 + hc.offsetZ * 2.0,
        0.015
      );
      prims.push({
        kind: 'ellipsoid',
        a: tupleVec(anchor),
        b: [baseR * 1.2, baseR * 0.65, baseR * 1.2],
        startRadius: baseR * 1.1,
        midRadius: baseR * 1.1,
        endRadius: baseR * 1.1,
        curvature: 0,
        blendScale: 0.34,
        color: skullCol,
        boneA: headIdx,
        partIndex: MONSTER_SDF_PART_INDEX.horns,
        seamZone: 13,
        sdfGroup: 0,
        skinGroup: 0,
      });
    }
  } else if (style === 'unicorn') {
    // Emit a smooth skull-fused forehead socket boss; the solid spiraled unicorn spire is built in buildHornAttachment.
    const baseR = 0.044 * T;
    const anchor = computeHornAnchorOnSkull(
      bp,
      evaluatorPre,
      headCenter,
      headFwd,
      sideRight,
      0,
      0.92,
      0.45 + hc.offsetZ * 2.0,
      0.018
    );
    prims.push({
      kind: 'ellipsoid',
      a: tupleVec(anchor.clone().add(new THREE.Vector3(0, 0.01, 0.01))),
      b: [baseR * 1.32, baseR * 0.78, baseR * 1.32],
      startRadius: baseR * 1.2,
      midRadius: baseR * 1.2,
      endRadius: baseR * 1.2,
      curvature: 0,
      blendScale: 0.38,
      color: skullCol,
      boneA: headIdx,
      partIndex: MONSTER_SDF_PART_INDEX.horns,
      seamZone: 13,
      sdfGroup: 0,
      skinGroup: 0,
    });
  } else if (style === 'rhinoHorn') {
    const baseR = 0.048 * T;
    const anchor = computeHornAnchorOnSkull(
      bp,
      evaluatorPre,
      muzzleTopAnchor,
      headFwd,
      sideRight,
      0,
      0.75,
      0.72,
      0.018
    );
    prims.push({
      kind: 'ellipsoid',
      a: tupleVec(anchor),
      b: [baseR * 1.25, baseR * 0.75, baseR * 1.35],
      startRadius: baseR * 1.15,
      midRadius: baseR * 1.15,
      endRadius: baseR * 1.15,
      curvature: 0,
      blendScale: 0.38,
      color: skullCol,
      boneA: headIdx,
      partIndex: MONSTER_SDF_PART_INDEX.horns,
      seamZone: 13,
      sdfGroup: 0,
      skinGroup: 0,
    });
  }
}

export function computeEarSkullHit(
  bp: ResolvedMonsterBlueprint,
  evaluator: SdfFieldEvaluator,
  headCenter: THREE.Vector3,
  headFwd: THREE.Vector3,
  sideRight: THREE.Vector3,
  side: -1 | 1
): SdfSnapResult {
  const worldUp = new THREE.Vector3(0, 1, 0);
  const earRay = sideRight
    .clone()
    .multiplyScalar(side * (0.78 + (bp.ears.offsetX ?? 0) * 3.5))
    .addScaledVector(worldUp, 0.64 + bp.ears.offsetY * 3.5)
    .addScaledVector(headFwd, -0.22 + bp.ears.offsetZ * 3.5);
  const earFallback = headCenter
    .clone()
    .addScaledVector(sideRight, side * (bp.head.midRadius * 0.78 + (bp.ears.offsetX ?? 0)))
    .addScaledVector(worldUp, bp.head.midRadius * 0.65 + bp.ears.offsetY)
    .addScaledVector(headFwd, -bp.head.length * 0.12 + bp.ears.offsetZ);
  return snapToSdfSurface(evaluator, headCenter, earRay, earFallback, 0.82);
}

/**
 * Adds a compact SDF ear-socket root blend inside the skull so articulated curved outer/inner
 * ear blades fillet seamlessly into the head clay without visible pinna insertion gaps.
 */
export function appendEarSocketSdfPrimitives(
  prims: SdfPrimitive[],
  bp: ResolvedMonsterBlueprint,
  evaluatorPre: SdfFieldEvaluator,
  headIdx: number,
  headCenter: THREE.Vector3,
  headFwd: THREE.Vector3,
  sideRight: THREE.Vector3
): Record<-1 | 1, SdfSnapResult> | null {
  if (bp.ears.style === 'none') return null;
  const earCol = hexToRgbTuple(bp.ears.color);
  const earBaseR = THREE.MathUtils.clamp(0.024 * bp.ears.size * (bp.ears.baseScale ?? 1.0), 0.012, 0.065);
  const hits: Record<-1 | 1, SdfSnapResult> = {} as Record<-1 | 1, SdfSnapResult>;
  ([-1, 1] as const).forEach((s) => {
    const hit = computeEarSkullHit(bp, evaluatorPre, headCenter, headFwd, sideRight, s);
    hits[s] = hit;
    const socketPos = hit.point.clone().addScaledVector(hit.normal, -0.008);
    prims.push({
      kind: 'ellipsoid',
      a: tupleVec(socketPos),
      b: [earBaseR * 0.92, earBaseR * 0.86, earBaseR * 0.88],
      startRadius: earBaseR,
      midRadius: earBaseR,
      endRadius: earBaseR,
      curvature: 0,
      blendScale: 0.32,
      color: earCol,
      boneA: headIdx,
      partIndex: MONSTER_SDF_PART_INDEX.head,
      seamZone: 88,
      sdfGroup: 0,
      skinGroup: 0,
    });
  });
  return hits;
}

/**
 * Emits unified spine-skinned SDF dorsal spikes/fins/plates/mane tufts onto chest/torso/hips
 * so dorsal formations fillet smoothly out of the spine and flex with spine motion.
 */
export function appendDorsalSpikesSdfPrimitives(
  prims: SdfPrimitive[],
  bp: ResolvedMonsterBlueprint,
  chestPos: THREE.Vector3,
  torsoPos: THREE.Vector3,
  hipsPos: THREE.Vector3,
  chestIdx: number,
  torsoIdx: number,
  hipsIdx: number,
  evaluatorPre: SdfFieldEvaluator
): void {
  if (!bp.spikes.enabled) return;
  const sc = bp.spikes;
  const count = THREE.MathUtils.clamp(Math.round(sc.count), 2, 14);
  const soft = THREE.MathUtils.clamp(sc.softness ?? 0.2, 0, 1);
  const sinkDepth = THREE.MathUtils.clamp(sc.sinkDepth ?? 0.016, 0, 0.14);
  const sweepRad = THREE.MathUtils.degToRad(sc.sweepDeg);
  const zFront = chestPos.z + bp.chest.length * 0.35;
  const zBack = hipsPos.z - bp.hips.length * 0.3;
  const totalSpineSpan = Math.abs(zFront - zBack) * Math.max(0.1, sc.endFrac - sc.startFrac);
  const stepZ = totalSpineSpan / Math.max(1, count - 1);
  const upAxis = new THREE.Vector3(0, 1, 0);
  const xAxis = new THREE.Vector3(1, 0, 0);
  const baseCol = hexToRgbTuple(sc.color);
  const tipCol = hexToRgbTuple(sc.tipColor);
  const unifiedSdf = isUnifiedSdfSpikeStyle(bp);

  for (let i = 0; i < count; i++) {
    const f = count === 1 ? 0.5 : i / (count - 1);
    const t = THREE.MathUtils.lerp(sc.startFrac, sc.endFrac, f);
    const zPos = THREE.MathUtils.lerp(zFront, zBack, t);
    const bodyR = THREE.MathUtils.lerp(bp.chest.midRadius, bp.hips.midRadius, t);
    const arch = Math.sin(t * Math.PI) * bp.torso.archY;
    const spineY =
      t < 0.5
        ? THREE.MathUtils.lerp(chestPos.y, torsoPos.y, t * 2)
        : THREE.MathUtils.lerp(torsoPos.y, hipsPos.y, (t - 0.5) * 2);
    const spineOrigin = new THREE.Vector3(0, spineY, zPos);

    const hMult = 0.72 + Math.sin(f * Math.PI) * 0.45;
    const sLen = sc.length * hMult;
    const thickMult = THREE.MathUtils.clamp(sc.thickness, 0.4, 2.8);
    const sRadX = 0.034 * thickMult * hMult;
    const sRadZ = Math.min(0.034 * thickMult * hMult, stepZ * 0.43);

    const boneA = t < 0.34 ? chestIdx : t < 0.68 ? torsoIdx : hipsIdx;
    const boneB = t < 0.5 ? torsoIdx : hipsIdx;
    const boneLerp = t < 0.34 ? t * 1.4 : t < 0.68 ? 0.25 : (t - 0.68) * 1.5;

    const fallbackTop = new THREE.Vector3(0, spineY + bodyR * 0.8 + arch, zPos);
    const upHit = snapToSdfSurface(evaluatorPre, spineOrigin, upAxis, fallbackTop, 0.75);

    if (!unifiedSdf) {
      // Crystal spikes keep emissive shader mesh, anchored smoothly via an SDF base socket
      const sockR = Math.max(0.012, Math.min(sRadX, sRadZ) * 0.85);
      const sockPos = upHit.point.clone().addScaledVector(upHit.normal, -sinkDepth * 0.5);
      prims.push({
        kind: 'ellipsoid',
        a: tupleVec(sockPos),
        b: [sockR * 1.15, sockR * 0.55, sockR * 1.15],
        startRadius: sockR,
        midRadius: sockR,
        endRadius: sockR,
        curvature: 0,
        blendScale: 0.28,
        color: baseCol,
        boneA,
        boneB,
        boneLerp: THREE.MathUtils.clamp(boneLerp, 0, 0.5),
        partIndex: MONSTER_SDF_PART_INDEX.spikes,
        seamZone: 14,
        sdfGroup: 0,
        skinGroup: 0,
      });
      continue;
    }

    const qFlush = new THREE.Quaternion().setFromUnitVectors(upAxis, upHit.normal);
    const qSweep = new THREE.Quaternion().setFromAxisAngle(xAxis, -sweepRad);
    const qWorld = qFlush.clone().multiply(qSweep);
    const spikeUp = new THREE.Vector3(0, 1, 0).applyQuaternion(qWorld).normalize();
    const spikeBack = new THREE.Vector3(0, 0, -1).applyQuaternion(qWorld).normalize();
    const rootPt = upHit.point.clone().addScaledVector(upHit.normal, -(0.012 + sinkDepth));
    const useColor = i % 2 === 0 ? baseCol : tipCol;
    const tipR = Math.max(0.004, sRadX * THREE.MathUtils.lerp(0.14, 0.48, soft));

    if (sc.style === 'armoredPlates') {
      const plateH = Math.max(0.016, sLen * 0.38);
      const plateCenter = rootPt.clone().addScaledVector(spikeUp, plateH * 0.42);
      const plateRx = sRadX * 2.15;
      const plateRz = Math.min(sRadZ * 1.9, stepZ * 0.45);
      prims.push({
        kind: 'ellipsoid',
        a: tupleVec(plateCenter),
        b: [plateRx, plateH * 0.62, plateRz],
        quat: [qWorld.x, qWorld.y, qWorld.z, qWorld.w],
        startRadius: plateRx,
        midRadius: plateRx,
        endRadius: plateRx,
        curvature: 0,
        blendScale: soft > 0.3 ? 0.36 : 0.22,
        color: useColor,
        boneA,
        boneB,
        boneLerp: THREE.MathUtils.clamp(boneLerp, 0, 0.5),
        partIndex: MONSTER_SDF_PART_INDEX.spikes,
        seamZone: 14,
        sdfGroup: 0,
        skinGroup: 0,
      });
    } else if (sc.style === 'dorsalFins') {
      const finLen = sLen * 1.12;
      const midPt = rootPt.clone().addScaledVector(spikeUp, finLen * 0.52).addScaledVector(spikeBack, finLen * 0.14);
      const tipPt = rootPt.clone().addScaledVector(spikeUp, finLen).addScaledVector(spikeBack, finLen * 0.34);
      const ox = THREE.MathUtils.clamp(0.55, 0.4, 0.9);
      const oz = THREE.MathUtils.clamp((Math.min(sRadZ * 1.9, stepZ * 0.45)) / Math.max(0.012, sRadX), 1.1, 2.2);
      prims.push({
        kind: 'capsule',
        a: tupleVec(rootPt),
        b: tupleVec(midPt),
        oval: [ox, oz],
        startRadius: sRadX * 0.96,
        midRadius: sRadX * 0.88,
        endRadius: sRadX * 0.68,
        curvature: 0.12,
        blendScale: THREE.MathUtils.lerp(0.24, 0.38, soft),
        color: baseCol,
        boneA,
        boneB,
        boneLerp: THREE.MathUtils.clamp(boneLerp, 0, 0.5),
        partIndex: MONSTER_SDF_PART_INDEX.spikes,
        seamZone: 14,
        sdfGroup: 0,
        skinGroup: 0,
      });
      prims.push({
        kind: 'capsule',
        a: tupleVec(midPt),
        b: tupleVec(tipPt),
        oval: [ox, oz * 0.88],
        startRadius: sRadX * 0.68,
        midRadius: sRadX * 0.44,
        endRadius: Math.max(0.005, tipR * 0.85),
        curvature: 0.12,
        blendScale: THREE.MathUtils.lerp(0.2, 0.34, soft),
        color: useColor,
        boneA,
        boneB,
        boneLerp: THREE.MathUtils.clamp(boneLerp, 0, 0.5),
        partIndex: MONSTER_SDF_PART_INDEX.spikes,
        seamZone: 14,
        sdfGroup: 0,
        skinGroup: 0,
      });
    } else {
      // boneSpikes / maneTufts / soft crystalSpines
      const isMane = sc.style === 'maneTufts';
      const lenMult = isMane ? 1.12 : 1.0;
      const radMult = isMane ? 1.32 : 1.0;
      const totalL = sLen * lenMult;
      const midPt = rootPt.clone().addScaledVector(spikeUp, totalL * 0.52).addScaledVector(spikeBack, totalL * 0.08);
      const tipPt = rootPt.clone().addScaledVector(spikeUp, totalL).addScaledVector(spikeBack, totalL * 0.22);
      const baseR = Math.min(sRadX * radMult, Math.max(0.012, sRadZ * 1.15));
      prims.push({
        kind: 'capsule',
        a: tupleVec(rootPt),
        b: tupleVec(midPt),
        startRadius: baseR,
        midRadius: baseR * 0.78,
        endRadius: baseR * 0.54,
        curvature: isMane ? 0.15 : 0.08,
        blendScale: THREE.MathUtils.lerp(0.24, 0.42, isMane ? Math.max(0.45, soft) : soft),
        color: baseCol,
        boneA,
        boneB,
        boneLerp: THREE.MathUtils.clamp(boneLerp, 0, 0.5),
        partIndex: MONSTER_SDF_PART_INDEX.spikes,
        seamZone: 14,
        sdfGroup: 0,
        skinGroup: 0,
      });
      prims.push({
        kind: 'capsule',
        a: tupleVec(midPt),
        b: tupleVec(tipPt),
        startRadius: baseR * 0.54,
        midRadius: baseR * 0.32,
        endRadius: Math.max(0.005, tipR * radMult),
        curvature: 0.06,
        blendScale: THREE.MathUtils.lerp(0.2, 0.36, isMane ? Math.max(0.45, soft) : soft),
        color: useColor,
        boneA,
        boneB,
        boneLerp: THREE.MathUtils.clamp(boneLerp, 0, 0.5),
        partIndex: MONSTER_SDF_PART_INDEX.spikes,
        seamZone: 14,
        sdfGroup: 0,
        skinGroup: 0,
      });

      if (isMane) {
        ([-1, 1] as const).forEach((side) => {
          const sideRay = new THREE.Vector3(side * 0.46, 0.88, 0);
          const sideFallback = new THREE.Vector3(side * bodyR * 0.36, spineY + bodyR * 0.68, zPos);
          const sHit = snapToSdfSurface(evaluatorPre, spineOrigin, sideRay, sideFallback, 0.75);
          const qSideFlush = new THREE.Quaternion().setFromUnitVectors(upAxis, sHit.normal);
          const qSideTilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(-sweepRad * 0.9, 0, -side * 0.22));
          const qSideW = qSideFlush.multiply(qSideTilt);
          const sideUp = new THREE.Vector3(0, 1, 0).applyQuaternion(qSideW).normalize();
          const sideRoot = sHit.point.clone().addScaledVector(sHit.normal, -(0.01 + sinkDepth));
          const sideTip = sideRoot.clone().addScaledVector(sideUp, totalL * 0.72);
          prims.push({
            kind: 'capsule',
            a: tupleVec(sideRoot),
            b: tupleVec(sideTip),
            startRadius: baseR * 0.82,
            midRadius: baseR * 0.55,
            endRadius: Math.max(0.008, tipR * 1.15),
            curvature: 0.14,
            blendScale: 0.4,
            color: side < 0 ? baseCol : tipCol,
            boneA,
            boneB,
            boneLerp: THREE.MathUtils.clamp(boneLerp, 0, 0.5),
            partIndex: MONSTER_SDF_PART_INDEX.spikes,
            seamZone: 14,
            sdfGroup: 0,
            skinGroup: 0,
          });
        });
      }
    }
  }
}

export function buildHornAttachment(
  bp: ResolvedMonsterBlueprint,
  hornMat: THREE.MeshStandardMaterial,
  crystalMat: THREE.MeshStandardMaterial,
  evaluator: SdfFieldEvaluator,
  headBone: THREE.Bone,
  headCenter: THREE.Vector3,
  headFwd: THREE.Vector3,
  sideRight: THREE.Vector3,
  muzzleTopAnchor: THREE.Vector3,
  yawRad: number
): THREE.Group {
  void muzzleTopAnchor;
  const g = new THREE.Group();
  const style = bp.hornStyle;
  if (style === 'none' || isUnifiedSdfHornStyle(style)) return g;
  const hc = bp.horns;
  const L = THREE.MathUtils.clamp(hc.length, 0.08, 0.9);
  const T = THREE.MathUtils.clamp(hc.thickness, 0.4, 2.2);
  const soft = THREE.MathUtils.clamp(hc.softness ?? 0.14, 0, 1);
  const sweepRad = THREE.MathUtils.degToRad(hc.sweepDeg);
  const spreadX = hc.spreadX;
  const spreadDirScale = spreadX / Math.max(0.06, bp.head.midRadius);

  // Solid, robust Twin Horns & Devil Sweep (smooth curved tapered meshes, zero voxel dropout)
  if (style === 'twinHorns' || style === 'devilSweep') {
    const isDevil = style === 'devilSweep';
    const curlScale = isDevil ? 1.55 : 0.75;
    const baseR = 0.042 * T;
    const tipR = Math.max(0.0085, baseR * THREE.MathUtils.lerp(0.18, 0.38, soft));
    const ringGeo = new THREE.TorusGeometry(baseR * 1.04, baseR * 0.28, 10, 18);
    ringGeo.rotateX(Math.PI * 0.5);

    ([-1, 1] as const).forEach((s) => {
      const anchorWorld = computeHornAnchorOnSkull(
        bp,
        evaluator,
        headCenter,
        headFwd,
        sideRight,
        s * spreadDirScale * 0.72,
        1.0,
        -0.18 + hc.offsetZ * 2.2,
        0.022
      );
      const pivot = new THREE.Group();
      pivot.position.copy(headBone.worldToLocal(anchorWorld));
      pivot.rotation.order = 'YXZ';
      pivot.rotation.set(0, yawRad, -s * (isDevil ? 0.34 : 0.26));

      const baseRing = new THREE.Mesh(ringGeo, hornMat);
      baseRing.position.set(0, 0.008, 0);
      baseRing.castShadow = true;
      pivot.add(baseRing);

      const pts: THREE.Vector3[] = [new THREE.Vector3(0, -0.024, 0)];
      const steps = 6;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const x = s * (t * 0.065 + Math.sin(t * Math.PI) * 0.045 * curlScale);
        const y = t * L * (isDevil ? 1.15 : 1.02) * Math.cos(sweepRad * 0.5) + Math.sin(t * Math.PI) * 0.032 * curlScale;
        const z =
          -t * L * Math.sin(sweepRad) * (isDevil ? 0.92 : 0.75) +
          (isDevil ? Math.sin(t * Math.PI * 1.35) * 0.045 : -Math.pow(t, 1.8) * 0.03);
        pts.push(new THREE.Vector3(x, y, z));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const hornMesh = new THREE.Mesh(
        createTaperedBranchGeometry(curve, baseR, tipR, 24, 14, isDevil ? { turns: 2.2, depth: 0.08 } : undefined),
        hornMat
      );
      hornMesh.castShadow = true;
      hornMesh.receiveShadow = true;
      pivot.add(hornMesh);
      g.add(pivot);
    });
    return g;
  }

  // Solid, robust Ram Curl Horns
  if (style === 'ramCurl') {
    const baseR = 0.048 * T;
    const tipR = Math.max(0.014, baseR * THREE.MathUtils.lerp(0.42, 0.68, soft));
    ([-1, 1] as const).forEach((s) => {
      const anchorWorld = computeHornAnchorOnSkull(
        bp,
        evaluator,
        headCenter,
        headFwd,
        sideRight,
        s * spreadDirScale * 0.85,
        0.82,
        -0.15 + hc.offsetZ * 2.0,
        0.022
      );
      const pivot = new THREE.Group();
      pivot.position.copy(headBone.worldToLocal(anchorWorld));
      pivot.rotation.order = 'YXZ';
      pivot.rotation.y = yawRad;

      const pts: THREE.Vector3[] = [];
      const steps = 10;
      for (let i = 0; i <= steps; i++) {
        const f = i / steps;
        const ang = f * Math.PI * 1.6;
        pts.push(
          new THREE.Vector3(
            s * (0.01 + f * 0.12 * T),
            Math.sin(ang) * L * 0.5 - 0.01,
            -Math.cos(ang) * L * 0.44 + L * 0.44
          )
        );
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const hornMesh = new THREE.Mesh(
        createTaperedBranchGeometry(curve, baseR, tipR, 28, 14, { turns: 6.5, depth: 0.09 }),
        hornMat
      );
      hornMesh.castShadow = true;
      hornMesh.receiveShadow = true;
      pivot.add(hornMesh);
      g.add(pivot);
    });
    return g;
  }

  // Solid, robust Crown Spikes
  if (style === 'crownSpikes') {
    const count = 5;
    const baseR = 0.036 * T;
    const tipR = Math.max(0.008, baseR * THREE.MathUtils.lerp(0.18, 0.35, soft));
    for (let i = 0; i < count; i++) {
      const frac = i / (count - 1) - 0.5;
      const len = L * (1.0 - Math.abs(frac) * 0.32);
      const anchorWorld = computeHornAnchorOnSkull(
        bp,
        evaluator,
        headCenter,
        headFwd,
        sideRight,
        frac * spreadDirScale * 1.4,
        1.0,
        -0.24 - Math.abs(frac) * 0.35 + hc.offsetZ * 2.0,
        0.02
      );
      const pivot = new THREE.Group();
      pivot.position.copy(headBone.worldToLocal(anchorWorld));
      pivot.rotation.order = 'YXZ';
      pivot.rotation.set(-sweepRad * 0.8, yawRad, -frac * 0.72);
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, -0.02, 0),
        new THREE.Vector3(0, len * 0.52, -0.04 * len),
        new THREE.Vector3(0, len, -0.12 * len),
      ]);
      const spikeMesh = new THREE.Mesh(
        createTaperedBranchGeometry(curve, baseR, tipR, 18, 12),
        hornMat
      );
      spikeMesh.castShadow = true;
      spikeMesh.receiveShadow = true;
      pivot.add(spikeMesh);
      g.add(pivot);
    }
    return g;
  }

  // Solid, robust Rhino Horn
  if (style === 'rhinoHorn') {
    const len = L * 1.02;
    const baseR = 0.052 * T;
    const tipR = Math.max(0.011, baseR * THREE.MathUtils.lerp(0.2, 0.38, soft));
    const anchorWorld = computeHornAnchorOnSkull(
      bp,
      evaluator,
      muzzleTopAnchor,
      headFwd,
      sideRight,
      0,
      0.75,
      0.72,
      0.024
    );
    const pivot = new THREE.Group();
    pivot.position.copy(headBone.worldToLocal(anchorWorld));
    pivot.rotation.order = 'YXZ';
    pivot.rotation.set(0.55, yawRad, 0);
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.024, 0),
      new THREE.Vector3(0, len * 0.38, 0.015),
      new THREE.Vector3(0, len * 0.75, -0.02),
      new THREE.Vector3(0, len, -0.065),
    ]);
    const rhinoMesh = new THREE.Mesh(
      createTaperedBranchGeometry(curve, baseR, tipR, 22, 14),
      hornMat
    );
    rhinoMesh.castShadow = true;
    rhinoMesh.receiveShadow = true;
    pivot.add(rhinoMesh);
    g.add(pivot);
    return g;
  }

  // Solid, robust parametric Stag Antlers (zero voxel dropout at any scale/thickness)
  if (style === 'stagAntlers') {
    const baseR = 0.038 * T;
    const tipR = Math.max(0.009, 0.011 * T);
    const coronetGeo = new THREE.TorusGeometry(baseR * 1.15, baseR * 0.38, 10, 18);
    coronetGeo.rotateX(Math.PI * 0.5);

    ([-1, 1] as const).forEach((s) => {
      const anchorWorld = computeHornAnchorOnSkull(
        bp,
        evaluator,
        headCenter,
        headFwd,
        sideRight,
        s * spreadDirScale * 0.7,
        1.0,
        -0.22 + hc.offsetZ * 2.0,
        0.022
      );
      const antlerPivot = new THREE.Group();
      antlerPivot.position.copy(headBone.worldToLocal(anchorWorld));
      antlerPivot.rotation.order = 'YXZ';
      antlerPivot.rotation.y = yawRad;

      // Sculpted coronet burr ring at skull root
      const coronet = new THREE.Mesh(coronetGeo, hornMat);
      coronet.position.set(0, 0.012, 0);
      coronet.castShadow = true;
      antlerPivot.add(coronet);

      // Main swept curved antler beam (embedded deep into skull socket so zero gap)
      const beamPts = [
        new THREE.Vector3(0, -0.022, 0),
        new THREE.Vector3(s * 0.04, L * 0.32, -L * 0.06 * Math.sin(sweepRad)),
        new THREE.Vector3(s * 0.12, L * 0.72, -L * 0.14 * Math.sin(sweepRad)),
        new THREE.Vector3(s * 0.18, L * 1.12, -L * 0.07 * Math.sin(sweepRad)),
        new THREE.Vector3(s * 0.15, L * 1.4, L * 0.05),
      ];
      const beamCurve = new THREE.CatmullRomCurve3(beamPts);
      const beamMesh = new THREE.Mesh(
        createTaperedBranchGeometry(beamCurve, baseR, tipR, 24, 12),
        hornMat
      );
      beamMesh.castShadow = true;
      beamMesh.receiveShadow = true;
      antlerPivot.add(beamMesh);

      // Robust branching tines (brow, bez, royal) rooted cleanly inside the main beam
      const addSolidTine = (
        tFork: number,
        offMid: THREE.Vector3,
        offTip: THREE.Vector3,
        rScale: number
      ) => {
        const rootPt = beamCurve.getPointAt(tFork);
        const tangent = beamCurve.getTangentAt(tFork).normalize();
        const rFork = Math.max(0.016, THREE.MathUtils.lerp(baseR, tipR, tFork) * 0.96 * rScale);
        const tineTipR = Math.max(0.0075, tipR * 0.85);
        const p0 = rootPt.clone().addScaledVector(tangent, -0.012);
        const p1 = rootPt.clone().addScaledVector(tangent, L * 0.045).addScaledVector(offMid, 0.38);
        const p2 = rootPt.clone().add(offMid);
        const p3 = rootPt.clone().add(offTip);
        const tineCurve = new THREE.CatmullRomCurve3([p0, p1, p2, p3]);
        const tineMesh = new THREE.Mesh(
          createTaperedBranchGeometry(tineCurve, rFork, tineTipR, 14, 10),
          hornMat
        );
        tineMesh.castShadow = true;
        tineMesh.receiveShadow = true;
        antlerPivot.add(tineMesh);
      };

      addSolidTine(
        0.24,
        new THREE.Vector3(s * 0.032, L * 0.14, L * 0.15),
        new THREE.Vector3(s * 0.058, L * 0.34, L * 0.26),
        0.95
      );
      addSolidTine(
        0.52,
        new THREE.Vector3(s * 0.055, L * 0.19, L * 0.12),
        new THREE.Vector3(s * 0.088, L * 0.44, L * 0.2),
        0.92
      );
      addSolidTine(
        0.74,
        new THREE.Vector3(s * 0.08, L * 0.17, -L * 0.04),
        new THREE.Vector3(s * 0.14, L * 0.38, -L * 0.07),
        0.86
      );

      g.add(antlerPivot);
    });
    return g;
  }

  // Solid, robust spiraled Unicorn Spire (zero voxel dropout, crisp helical grooves)
  if (style === 'unicorn') {
    const len = L * 1.42;
    const baseR = 0.042 * T;
    const tipR = Math.max(0.008, baseR * THREE.MathUtils.lerp(0.18, 0.32, soft));
    const anchorWorld = computeHornAnchorOnSkull(
      bp,
      evaluator,
      headCenter,
      headFwd,
      sideRight,
      0,
      0.92,
      0.45 + hc.offsetZ * 2.0,
      0.024
    );
    const spirePivot = new THREE.Group();
    spirePivot.position.copy(headBone.worldToLocal(anchorWorld));
    spirePivot.rotation.order = 'YXZ';
    spirePivot.rotation.set(0.38 - sweepRad * 0.35, yawRad, 0);

    // Sculpted base collar ring seated into the forehead boss
    const collarGeo = new THREE.TorusGeometry(baseR * 1.05, baseR * 0.3, 10, 18);
    collarGeo.rotateX(Math.PI * 0.5);
    const collar = new THREE.Mesh(collarGeo, hornMat);
    collar.position.set(0, 0.01, 0);
    collar.castShadow = true;
    spirePivot.add(collar);

    const spirePts = [
      new THREE.Vector3(0, -0.026, 0),
      new THREE.Vector3(0, len * 0.33, 0),
      new THREE.Vector3(0, len * 0.67, 0),
      new THREE.Vector3(0, len, 0),
    ];
    const spireCurve = new THREE.CatmullRomCurve3(spirePts);
    const spireMesh = new THREE.Mesh(
      createTaperedBranchGeometry(spireCurve, baseR, tipR, 28, 16, {
        turns: 5.0,
        depth: 0.14,
      }),
      hornMat
    );
    spireMesh.castShadow = true;
    spireMesh.receiveShadow = true;
    spirePivot.add(spireMesh);

    g.add(spirePivot);
    return g;
  }

  const count = 5;
  for (let i = 0; i < count; i++) {
    const frac = i / (count - 1) - 0.5;
    const len = L * (1.0 - Math.abs(frac) * 0.35);
    const geo = createSculptedPinGeometry(
      0.032 * T,
      0.032 * T,
      len,
      Math.min(0.35, soft),
      0.12,
      6,
      8
    );
    const sp = new THREE.Mesh(geo, crystalMat);
    sp.rotation.set(-sweepRad * 0.8, 0, -frac * 0.72);
    sp.castShadow = true;

    const upVec = new THREE.Vector3(0, 1, 0);
    const lateralOffset = frac * spreadDirScale * 1.4;
    const fwdDirWeight = -0.24 - Math.abs(frac) * 0.35 + hc.offsetZ * 2.0;
    const ray = upVec
      .clone()
      .multiplyScalar(1.0)
      .addScaledVector(sideRight, lateralOffset)
      .addScaledVector(headFwd, fwdDirWeight)
      .add(new THREE.Vector3(0, hc.offsetY * 0.45, hc.offsetZ * 0.45));
    const fallback = headCenter
      .clone()
      .addScaledVector(sideRight, lateralOffset * bp.head.midRadius)
      .addScaledVector(upVec, bp.head.midRadius * 0.72 + bp.head.crownHeight + hc.offsetY)
      .addScaledVector(headFwd, fwdDirWeight * bp.head.length * 0.25 + hc.offsetZ);
    const hit = snapToSdfSurface(evaluator, headCenter, ray, fallback, 0.85);
    const worldPlaced = hit.point.clone().addScaledVector(hit.normal, -0.014);
    sp.position.copy(headBone.worldToLocal(worldPlaced));
    sp.rotation.order = 'YXZ';
    sp.rotation.y += yawRad;
    g.add(sp);
  }
  return g;
}

export function buildEarAttachment(
  side: -1 | 1,
  cfg: MonsterEarsConfig,
  outerMat: THREE.MeshStandardMaterial,
  innerMat: THREE.MeshStandardMaterial
): THREE.Group {
  const g = new THREE.Group();
  const s = THREE.MathUtils.clamp(cfg.size, 0.35, 2.2);
  const thick = THREE.MathUtils.clamp(cfg.thickness ?? 1.0, 0.35, 2.5);
  const soft = THREE.MathUtils.clamp(cfg.softness ?? 0.2, 0, 1);
  const baseS = THREE.MathUtils.clamp(cfg.baseScale ?? 1.0, 0.45, 2.0);
  const tipS = THREE.MathUtils.clamp(cfg.tipScale ?? 1.0, 0.25, 2.0);
  const lenS = THREE.MathUtils.clamp(cfg.lengthScale ?? 1.0, 0.45, 2.2);
  const pointiness = THREE.MathUtils.clamp(cfg.pointiness ?? 0.5, 0, 1);
  const innerScale = THREE.MathUtils.clamp(cfg.innerScale ?? 0.65, 0.25, 1.0);
  const innerDepth = THREE.MathUtils.clamp(cfg.innerDepth ?? 0.28, 0, 1);
  if (cfg.style === 'none') return g;

  if (cfg.style === 'bearRound') {
    const outerH = 0.118 * s * lenS;
    const outerGeo = createOrganicEarGeometry(
      0.068 * s,
      0.036 * s,
      outerH,
      Math.max(0.86, soft),
      Math.max(1.15, thick * 1.1),
      0.03,
      innerDepth * 0.35,
      22,
      14,
      baseS,
      tipS,
      0.16
    );
    const outer = new THREE.Mesh(outerGeo, outerMat);
    outer.position.y = -outerH * 0.44;
    outer.castShadow = true;
    outer.userData.isSculptedEar = true;
    outer.userData.isOuterEar = true;

    const innerGeo = createOrganicEarGeometry(
      0.048 * s * innerScale,
      0.022 * s,
      outerH * (0.62 + innerScale * 0.14),
      Math.max(0.9, soft),
      Math.max(0.85, thick * 0.9),
      0.02,
      0,
      16,
      10,
      baseS,
      tipS,
      0.14
    );
    const inner = new THREE.Mesh(innerGeo, innerMat);
    inner.position.set(0, -outerH * 0.34, 0.036 * s * thick * 0.42);
    g.add(outer, inner);
  } else if (cfg.style === 'floppy') {
    const zScale = THREE.MathUtils.clamp(0.46 * thick, 0.22, 1.02);
    const lobeGeo = createOrganicEarGeometry(
      0.046 * s,
      0.042 * s,
      0.165 * s * lenS,
      Math.max(0.62, soft),
      thick,
      -0.06,
      innerDepth * 0.3,
      20,
      12,
      baseS,
      tipS,
      pointiness * 0.65
    );
    const lobe = new THREE.Mesh(lobeGeo, outerMat);
    lobe.position.set(side * 0.022 * s, -0.015 * s, 0);
    lobe.rotation.set(0.18, 0, Math.PI - side * 0.28);
    lobe.castShadow = true;
    lobe.userData.isSculptedEar = true;
    lobe.userData.isOuterEar = true;

    const innerGeo = createOrganicEarGeometry(
      0.032 * s * innerScale,
      0.022 * s,
      0.132 * s * lenS * (0.65 + innerScale * 0.35),
      Math.max(0.68, soft),
      Math.max(0.75, thick * 0.85),
      -0.04,
      0.0,
      16,
      10,
      baseS,
      tipS,
      pointiness * 0.65
    );
    const inner = new THREE.Mesh(innerGeo, innerMat);
    inner.position.copy(lobe.position);
    inner.position.z += 0.042 * s * zScale * 0.45;
    inner.position.y -= 0.012 * s;
    inner.rotation.copy(lobe.rotation);
    g.add(lobe, inner);
  } else if (cfg.style === 'batFin' || cfg.style === 'frill') {
    const finGeo = createOrganicEarGeometry(
      0.076 * s,
      0.024 * s,
      0.175 * s * lenS,
      Math.max(soft, 0.28),
      thick,
      0.2,
      innerDepth * 0.9,
      22,
      14,
      baseS,
      tipS,
      pointiness
    );
    const fin = new THREE.Mesh(finGeo, outerMat);
    fin.position.set(side * 0.018 * s, -0.015 * s, -0.01);
    fin.rotation.set(-0.2, side * 0.28, -side * 0.88);
    fin.castShadow = true;
    fin.userData.isSculptedEar = true;
    fin.userData.isOuterEar = true;

    const ribGeo = createOrganicEarGeometry(
      0.052 * s * innerScale,
      0.015 * s,
      0.148 * s * lenS * (0.65 + innerScale * 0.35),
      Math.max(soft, 0.35),
      Math.max(0.75, thick * 0.85),
      0.16,
      0.05,
      16,
      10,
      baseS,
      tipS,
      pointiness
    );
    const rib = new THREE.Mesh(ribGeo, innerMat);
    rib.position.copy(fin.position);
    rib.position.z += 0.024 * s * thick * 0.48;
    rib.rotation.copy(fin.rotation);
    g.add(fin, rib);
  } else {
    // wolfPerk / foxTall: smooth curved pinna with plump rounded lobe thickness support
    const hMult = (cfg.style === 'foxTall' ? 1.36 : 1.0) * lenS;
    const outerGeo = createOrganicEarGeometry(
      0.058 * s,
      0.032 * s,
      0.148 * s * hMult,
      soft,
      thick,
      0.11,
      innerDepth * 1.15,
      22,
      14,
      baseS,
      tipS,
      pointiness
    );
    const outer = new THREE.Mesh(outerGeo, outerMat);
    outer.position.y = -0.008 * s;
    outer.castShadow = true;
    outer.userData.isSculptedEar = true;
    outer.userData.isOuterEar = true;

    const innerGeo = createOrganicEarGeometry(
      0.044 * s * innerScale,
      0.017 * s,
      0.115 * s * hMult * (0.62 + innerScale * 0.35),
      Math.max(soft, 0.3),
      Math.max(0.8, thick * 0.86),
      0.09,
      0.04,
      16,
      10,
      baseS,
      tipS,
      pointiness
    );
    const inner = new THREE.Mesh(innerGeo, innerMat);
    inner.position.set(0, 0.004 * s, 0.032 * s * thick * 0.48);
    g.add(outer, inner);
  }
  return g;
}

export function createWingMembraneTexture(
  wingColor: string,
  tipColor: string,
  style: MonsterWingStyle
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const baseCol = new THREE.Color(wingColor || '#EA580C');
  const tipCol = new THREE.Color(tipColor || '#F59E0B');
  const darkCol = baseCol.clone().multiplyScalar(0.55);
  const warmCol = baseCol.clone().lerp(new THREE.Color('#FFFBEB'), 0.28);

  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0.0, `#${darkCol.getHexString()}`);
  grad.addColorStop(0.32, `#${baseCol.getHexString()}`);
  grad.addColorStop(0.75, `#${warmCol.getHexString()}`);
  grad.addColorStop(1.0, `#${tipCol.getHexString()}`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Darker edge vein shadow along left/right finger borders (u=0 and u=1)
  const edgeL = ctx.createLinearGradient(0, 0, size * 0.22, 0);
  edgeL.addColorStop(0, `rgba(${Math.round(darkCol.r * 255)},${Math.round(darkCol.g * 255)},${Math.round(darkCol.b * 255)},0.58)`);
  edgeL.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = edgeL;
  ctx.fillRect(0, 0, size * 0.22, size);

  const edgeR = ctx.createLinearGradient(size, 0, size * 0.78, 0);
  edgeR.addColorStop(0, `rgba(${Math.round(darkCol.r * 255)},${Math.round(darkCol.g * 255)},${Math.round(darkCol.b * 255)},0.58)`);
  edgeR.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = edgeR;
  ctx.fillRect(size * 0.78, 0, size * 0.22, size);

  // Branching organic skin veins & leathery creases / fairy veinlets
  const isFairy = style === 'fairyInsect' || style === 'elementalEnergy';
  ctx.strokeStyle = isFairy
    ? `rgba(255,255,255,0.42)`
    : `rgba(${Math.round(darkCol.r * 190)},${Math.round(darkCol.g * 190)},${Math.round(darkCol.b * 190)},0.34)`;
  ctx.lineCap = 'round';
  const veinCount = isFairy ? 22 : 16;
  for (let i = 0; i < veinCount; i++) {
    const startX = i % 2 === 0 ? 4 : size - 4;
    const dir = i % 2 === 0 ? 1 : -1;
    const startY = ((i + 0.5) / veinCount) * size * 0.9;
    ctx.lineWidth = isFairy ? 1.4 : 2.1;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    const midX = startX + dir * (40 + hashInt01(i * 19 + 3) * 75);
    const midY = startY + (hashInt01(i * 31 + 7) - 0.35) * 44;
    const endX = midX + dir * (25 + hashInt01(i * 47 + 11) * 55);
    const endY = midY + (hashInt01(i * 61 + 13) - 0.3) * 38;
    ctx.quadraticCurveTo(midX, midY, endX, endY);
    ctx.stroke();
  }

  // Subtle horizontal membrane tension wrinkles across leathery dragon wings
  if (!isFairy) {
    ctx.strokeStyle = `rgba(20,12,8,0.16)`;
    ctx.lineWidth = 1.6;
    for (let w = 1; w <= 7; w++) {
      const y = (w / 8) * size;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.quadraticCurveTo(size * 0.5, y + 14, size, y);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.ownedByMaterial = true;
  tex.needsUpdate = true;
  return tex;
}

/** Builds a curved, cambered, concave-scalloped membrane panel directly between two 3D bone splines */
export function buildMembranePanelGeometry(
  curveA: THREE.Curve<THREE.Vector3>,
  curveB: THREE.Curve<THREE.Vector3>,
  scallopDepth = 0.24,
  camberHeight = 0.025,
  uSegs = 10,
  tSegs = 10
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const verts: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const pA = new THREE.Vector3();
  const pB = new THREE.Vector3();
  const pt = new THREE.Vector3();

  for (let it = 0; it <= tSegs; it++) {
    const t = it / tSegs;
    for (let iu = 0; iu <= uSegs; iu++) {
      const u = iu / uSegs;
      const tEffective = THREE.MathUtils.clamp(
        t * (1 - scallopDepth * Math.pow(t, 1.4) * Math.sin(u * Math.PI)),
        0,
        1
      );
      curveA.getPoint(tEffective, pA);
      curveB.getPoint(tEffective, pB);
      pt.lerpVectors(pA, pB, u);
      pt.y += Math.sin(u * Math.PI) * Math.sin(t * Math.PI) * camberHeight;
      verts.push(pt.x, pt.y, pt.z);
      uvs.push(u, t);
    }
  }

  const row = uSegs + 1;
  for (let it = 0; it < tSegs; it++) {
    for (let iu = 0; iu < uSegs; iu++) {
      const a = it * row + iu;
      const b = a + 1;
      const c = (it + 1) * row + iu;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Builds a realistic organic feather vane whose sides curve gracefully out in the middle and taper cleanly back in to a rounded tip */
export function createFeatherBladeGeometry(
  length: number,
  width: number,
  camber = 0.018
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const segsV = 14;
  const uNorms = [-1, -0.45, 0, 0.45, 1];
  const cols = uNorms.length;
  const verts: number[] = [];
  const indices: number[] = [];

  for (let iv = 0; iv <= segsV; iv++) {
    const v = iv / segsV;
    // Narrow quill entry -> graceful outward mid-blade swell -> smooth inward curve to convex rounded tip
    const midArch = Math.pow(Math.sin(THREE.MathUtils.clamp(v, 0, 1) * Math.PI), 0.65);
    const widthProfile = 0.28 * Math.pow(1 - v, 1.6) + 0.92 * midArch;
    const droop = -Math.pow(v, 1.75) * length * 0.07 + Math.sin(v * Math.PI) * camber;
    for (let ic = 0; ic < cols; ic++) {
      const u = uNorms[ic];
      const x = u * width * 0.5 * widthProfile;
      const archCross = (1 - u * u) * 0.0045 * (1 - v * 0.45);
      const quillBump = Math.abs(u) < 0.08 ? 0.0038 * (1 - v * 0.5) : 0;
      const y = droop + archCross + quillBump;
      const z = -v * length;
      verts.push(x, y, z);
    }
  }

  for (let iv = 0; iv < segsV; iv++) {
    const r0 = iv * cols;
    const r1 = (iv + 1) * cols;
    for (let ic = 0; ic < cols - 1; ic++) {
      indices.push(r0 + ic, r1 + ic, r0 + ic + 1);
      indices.push(r0 + ic + 1, r1 + ic, r1 + ic + 1);
    }
  }

  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function buildTaperedBoneMesh(
  pts: THREE.Vector3[],
  rStart: number,
  rEnd: number,
  mat: THREE.Material
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(pts);
  const segs = 12;
  const radSegs = 8;
  const geo = new THREE.TubeGeometry(curve, segs, rStart, radSegs, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  const ratio = rEnd / Math.max(0.001, rStart);
  for (let i = 0; i < pos.count; i++) {
    const ringIdx = Math.floor(i / (radSegs + 1));
    const frac = THREE.MathUtils.clamp(ringIdx / segs, 0, 1);
    const cPt = curve.getPointAt(frac);
    v.fromBufferAttribute(pos, i).sub(cPt);
    v.multiplyScalar(THREE.MathUtils.lerp(1.0, ratio, frac));
    v.add(cPt);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  return mesh;
}

export function buildMonsterWingSide(
  side: -1 | 1,
  bp: ResolvedMonsterBlueprint,
  innerPivot: THREE.Bone,
  outerPivot: THREE.Bone,
  boneMat: THREE.MeshStandardMaterial,
  membraneMat: THREE.MeshStandardMaterial,
  tipMat: THREE.MeshStandardMaterial
): THREE.Object3D[] {
  const created: THREE.Object3D[] = [];
  const style = bp.wingStyle;
  if (style === 'none') return created;

  const wc = bp.wings;
  const span = THREE.MathUtils.clamp(wc.span, 0.35, 2.4);
  const chord = THREE.MathUtils.clamp(wc.chordWidth, 0.22, 1.2);
  const innerLen = span * 0.44;
  const outerLen = span * 0.62;
  const ribCount = Math.max(3, Math.min(6, Math.round(wc.ribCount)));
  const memOpacity = THREE.MathUtils.clamp(wc.membraneOpacity ?? 0.76, 0.15, 0.98);

  const isFeather = style === 'feathered';
  const isFairy = style === 'fairyInsect' || style === 'elementalEnergy';

  const wingTex = createWingMembraneTexture(wc.wingColor, wc.tipColor, style);

  if (isFairy) {
    // Thin cambered translucent veined fairy / dragonfly / elemental membrane wings
    const fairyMat = style === 'elementalEnergy'
      ? new THREE.MeshStandardMaterial({
          color: wc.wingColor,
          map: wingTex ?? undefined,
          emissive: wc.wingColor,
          emissiveIntensity: 0.92,
          transparent: true,
          opacity: memOpacity,
          roughness: 0.25,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      : new THREE.MeshPhysicalMaterial({
          color: wc.wingColor,
          map: wingTex ?? undefined,
          emissive: wc.tipColor,
          emissiveIntensity: 0.24,
          transparent: true,
          opacity: Math.min(0.88, memOpacity * 0.9),
          roughness: 0.28,
          side: THREE.DoubleSide,
          depthWrite: false,
        });

    // Forewing: leading curve + trailing scalloped petal curve
    const foreLead = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(side * span * 0.45, chord * 0.26, chord * 0.16),
      new THREE.Vector3(side * span * 0.92, chord * 0.32, chord * 0.04),
      new THREE.Vector3(side * span * 1.02, chord * 0.12, -chord * 0.14),
    ]);
    const foreTrail = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, -chord * 0.08),
      new THREE.Vector3(side * span * 0.34, chord * 0.06, -chord * 0.42),
      new THREE.Vector3(side * span * 0.72, chord * 0.02, -chord * 0.46),
      new THREE.Vector3(side * span * 1.02, chord * 0.12, -chord * 0.14),
    ]);
    const foreGeo = buildMembranePanelGeometry(foreLead, foreTrail, 0.06, 0.032, 12, 10);
    const foreMesh = new THREE.Mesh(foreGeo, fairyMat);
    innerPivot.add(foreMesh);
    created.push(foreMesh);

    const leadSpar = buildTaperedBoneMesh(foreLead.getPoints(5), 0.015, 0.005, boneMat);
    innerPivot.add(leadSpar);
    created.push(leadSpar);

    // Delicate internal fairy veins
    for (let vIdx = 0; vIdx < 3; vIdx++) {
      const f = (vIdx + 1) / 4;
      const veinStart = foreLead.getPoint(f * 0.65);
      const veinEnd = foreTrail.getPoint(0.28 + f * 0.56);
      const veinMid = veinStart.clone().lerp(veinEnd, 0.5);
      veinMid.y += 0.016;
      const vein = buildTaperedBoneMesh([veinStart, veinMid, veinEnd], 0.006, 0.0025, boneMat);
      innerPivot.add(vein);
      created.push(vein);
    }

    // Hindwing petal
    const hindLead = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.015, -chord * 0.08),
      new THREE.Vector3(side * span * 0.36, -chord * 0.02, -chord * 0.22),
      new THREE.Vector3(side * span * 0.74, -chord * 0.08, -chord * 0.38),
    ]);
    const hindTrail = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.02, -chord * 0.24),
      new THREE.Vector3(side * span * 0.25, -chord * 0.12, -chord * 0.72),
      new THREE.Vector3(side * span * 0.58, -chord * 0.14, -chord * 0.68),
      new THREE.Vector3(side * span * 0.74, -chord * 0.08, -chord * 0.38),
    ]);
    const hindGeo = buildMembranePanelGeometry(hindLead, hindTrail, 0.08, 0.02, 10, 8);
    const hindMesh = new THREE.Mesh(hindGeo, fairyMat);
    innerPivot.add(hindMesh);
    created.push(hindMesh);
    const hindSpar = buildTaperedBoneMesh(hindLead.getPoints(4), 0.011, 0.004, boneMat);
    innerPivot.add(hindSpar);
    created.push(hindSpar);

    return created;
  }

  // Articulated anatomical shoulder -> elbow -> raised wrist arm skeleton
  const shoulderPt = new THREE.Vector3(0, 0, 0);
  const elbowPt = new THREE.Vector3(side * innerLen * 0.44, -innerLen * 0.14, -chord * 0.22);
  const wristPt = outerPivot.position.clone(); // matches wristOffset (side*innerLen, innerLen*0.34, chord*0.08)

  const armBoneMesh = buildTaperedBoneMesh([shoulderPt, elbowPt, wristPt], 0.032, 0.021, boneMat);
  innerPivot.add(armBoneMesh);
  created.push(armBoneMesh);

  const elbowJoint = new THREE.Mesh(getCachedOrganicSdfSphereGeo(), boneMat);
  elbowJoint.scale.setScalar(0.032);
  elbowJoint.position.copy(elbowPt);
  innerPivot.add(elbowJoint);
  created.push(elbowJoint);

  const wristJoint = new THREE.Mesh(getCachedOrganicSdfSphereGeo(), boneMat);
  wristJoint.scale.setScalar(0.028);
  wristJoint.position.copy(wristPt);
  innerPivot.add(wristJoint);
  created.push(wristJoint);

  if (isFeather) {
    // Cohesive dual-layer cambered flight feathers (upper coverts + top flight layer + offset lower under-layer)
    const underLayerMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(wc.wingColor).lerp(new THREE.Color(wc.tipColor), 0.35),
      roughness: 0.84,
      metalness: 0.0,
      envMapIntensity: 0.2,
      side: THREE.DoubleSide,
    });

    // Sculpted fluffy arm plumage bolster bridging shoulder -> elbow -> wrist so roots don't look bare
    const armCoverGeo = buildTaperedBoneMesh([shoulderPt, elbowPt, wristPt], 0.056, 0.038, membraneMat);
    innerPivot.add(armCoverGeo);
    created.push(armCoverGeo);

    const secCount = ribCount + 5;
    for (let i = 0; i < secCount; i++) {
      const f = i / Math.max(1, secCount - 1);
      const tPos = new THREE.Vector3().lerpVectors(shoulderPt, wristPt, f * 0.94);
      tPos.y += Math.sin(f * Math.PI) * -0.055;
      const flen = chord * (0.76 + 0.34 * Math.sin(f * Math.PI));
      const fGeo = createFeatherBladeGeometry(flen, chord * 0.28, 0.022);
      const feather = new THREE.Mesh(fGeo, i % 3 === 0 ? tipMat : membraneMat);
      feather.position.copy(tPos);
      feather.rotation.set(0.05, -side * (0.04 + f * 0.16), side * 0.04);
      feather.castShadow = true;
      innerPivot.add(feather);
      created.push(feather);

      // Offset lower secondary feather layer peeking beneath spaces between upper feathers
      if (i < secCount - 1) {
        const fMid = (i + 0.5) / Math.max(1, secCount - 1);
        const uPos = new THREE.Vector3().lerpVectors(shoulderPt, wristPt, fMid * 0.94);
        uPos.y += Math.sin(fMid * Math.PI) * -0.055 - 0.015;
        uPos.z -= 0.012;
        const uLen = chord * (0.64 + 0.28 * Math.sin(fMid * Math.PI));
        const uGeo = createFeatherBladeGeometry(uLen, chord * 0.25, 0.016);
        const uFeather = new THREE.Mesh(uGeo, underLayerMat);
        uFeather.position.copy(uPos);
        uFeather.rotation.set(0.02, -side * (0.05 + fMid * 0.17), side * 0.04);
        innerPivot.add(uFeather);
        created.push(uFeather);
      }

      // Shorter overlapping upper covert plumage along the leading arm
      if (i % 2 === 0) {
        const covGeo = createFeatherBladeGeometry(flen * 0.52, chord * 0.25, 0.015);
        const cov = new THREE.Mesh(covGeo, tipMat);
        cov.position.copy(tPos).add(new THREE.Vector3(0, 0.013, 0.004));
        cov.rotation.set(0.09, -side * (0.04 + f * 0.15), side * 0.04);
        innerPivot.add(cov);
        created.push(cov);
      }
    }

    const primCount = ribCount + 6;
    for (let i = 0; i < primCount; i++) {
      const f = i / Math.max(1, primCount - 1);
      const flen = chord * (1.06 - f * 0.44);
      const fGeo = createFeatherBladeGeometry(flen, chord * 0.27, 0.024);
      const feather = new THREE.Mesh(fGeo, f > 0.62 ? tipMat : membraneMat);
      feather.position.set(side * (f * outerLen * 0.95), -f * 0.045, -f * 0.075);
      feather.rotation.set(0.04, -side * (0.14 + f * 0.62), -side * f * 0.11);
      feather.castShadow = true;
      outerPivot.add(feather);
      created.push(feather);

      // Offset lower primary feather layer beneath between upper primary gaps
      if (i < primCount - 1) {
        const fMid = (i + 0.5) / Math.max(1, primCount - 1);
        const uLen = chord * (0.9 - fMid * 0.38);
        const uGeo = createFeatherBladeGeometry(uLen, chord * 0.24, 0.018);
        const uFeather = new THREE.Mesh(uGeo, underLayerMat);
        uFeather.position.set(side * (fMid * outerLen * 0.95), -fMid * 0.045 - 0.015, -fMid * 0.075 - 0.012);
        uFeather.rotation.set(0.01, -side * (0.15 + fMid * 0.62), -side * fMid * 0.11);
        outerPivot.add(uFeather);
        created.push(uFeather);
      }
    }
    return created;
  }

  // Dragon / Bat / Wyvern: Semitransparent veined membrane + articulated bone framework
  const transMemMat = new THREE.MeshStandardMaterial({
    color: wc.wingColor,
    map: wingTex ?? undefined,
    transparent: true,
    opacity: memOpacity,
    roughness: 0.74,
    metalness: 0.02,
    envMapIntensity: 0.25,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  // 1. Inner wing membrane panel connecting flank/elbow to wrist & inner edge
  const innerShoulderToFlank = new THREE.CatmullRomCurve3([
    shoulderPt,
    elbowPt.clone().add(new THREE.Vector3(0, -0.03, -chord * 0.15)),
    new THREE.Vector3(side * innerLen * 0.14, -chord * 0.28, -chord * 0.65),
    new THREE.Vector3(side * innerLen * 0.02, -chord * 0.42, -chord * 0.95),
  ]);
  const innerWristToTrail = new THREE.CatmullRomCurve3([
    wristPt,
    wristPt.clone().add(new THREE.Vector3(side * 0.06, -chord * 0.22, -chord * 0.38)),
    wristPt.clone().add(new THREE.Vector3(side * 0.08, -chord * 0.56, -chord * 0.92)),
  ]);
  const innerMemGeo = buildMembranePanelGeometry(innerShoulderToFlank, innerWristToTrail, 0.26, 0.028, 10, 10);
  const innerMem = new THREE.Mesh(innerMemGeo, transMemMat);
  innerMem.renderOrder = 2;
  innerPivot.add(innerMem);
  created.push(innerMem);

  // 2. Hooked thumb spur claw at the raised wrist apex
  const thumbCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(side * 0.035, 0.068, 0.042),
    new THREE.Vector3(side * 0.048, 0.11, 0.095),
  ]);
  const thumbMesh = buildTaperedBoneMesh(thumbCurve.getPoints(4), 0.022, 0.004, tipMat);
  outerPivot.add(thumbMesh);
  created.push(thumbMesh);

  // 3. Articulated curved finger bones radiating from wrist apex
  const fingerCurves: THREE.CatmullRomCurve3[] = [];
  for (let r = 0; r < ribCount; r++) {
    const f = r / Math.max(1, ribCount - 1);
    const sweepAngle = -0.18 + f * 1.42;
    const fLen = outerLen * (1.06 - f * 0.28);
    const endX = side * Math.cos(sweepAngle) * fLen;
    const endY = -f * chord * 0.55 - Math.sin(f * Math.PI * 0.6) * chord * 0.16;
    const endZ = -Math.sin(sweepAngle) * fLen * 0.72 - f * chord * 0.42;

    const mid1 = new THREE.Vector3(
      endX * 0.42,
      endY * 0.2 + (r === 0 ? 0.09 : 0.05 * (1 - f)),
      endZ * 0.35 + (r === 0 ? 0.06 : 0)
    );
    const mid2 = new THREE.Vector3(
      endX * 0.76,
      endY * 0.66 + 0.02,
      endZ * 0.74
    );
    const endPt = new THREE.Vector3(endX, endY, endZ);

    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), mid1, mid2, endPt]);
    fingerCurves.push(curve);

    const fingerMesh = buildTaperedBoneMesh(curve.getPoints(5), 0.021 * (1 - f * 0.25), 0.0055, boneMat);
    outerPivot.add(fingerMesh);
    created.push(fingerMesh);

    // Subtle organic SDF mid-knuckle + sculpted tip claw spur
    const knuckle = new THREE.Mesh(getCachedOrganicSdfSphereGeo(), boneMat);
    knuckle.scale.setScalar(0.017 * (1 - f * 0.2));
    knuckle.position.copy(mid1);
    outerPivot.add(knuckle);
    created.push(knuckle);

    const tipDir = endPt.clone().sub(mid2).normalize();
    const tipClaw = new THREE.Mesh(
      createSculptedPinGeometry(0.0085, 0.0085, 0.048, 0.14, 0.24, 8, 6),
      tipMat
    );
    tipClaw.position.copy(endPt).addScaledVector(tipDir, -0.004);
    tipClaw.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tipDir);
    outerPivot.add(tipClaw);
    created.push(tipClaw);
  }

  // 4. Scalloped curved membrane bays between every pair of adjacent fingers
  for (let r = 0; r < fingerCurves.length - 1; r++) {
    const bayGeo = buildMembranePanelGeometry(
      fingerCurves[r],
      fingerCurves[r + 1],
      0.22,
      0.026,
      10,
      10
    );
    const bay = new THREE.Mesh(bayGeo, transMemMat);
    bay.renderOrder = 2;
    outerPivot.add(bay);
    created.push(bay);
  }

  // 5. Trailing bridge bay closing innermost finger smoothly to the inner trailing edge
  const innermostFinger = fingerCurves[fingerCurves.length - 1];
  const innerBridgeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(side * 0.04, -chord * 0.22, -chord * 0.38),
    new THREE.Vector3(side * 0.06, -chord * 0.52, -chord * 0.88),
  ]);
  const bridgeGeo = buildMembranePanelGeometry(innermostFinger, innerBridgeCurve, 0.25, 0.024, 9, 9);
  const bridgeBay = new THREE.Mesh(bridgeGeo, transMemMat);
  bridgeBay.renderOrder = 2;
  outerPivot.add(bridgeBay);
  created.push(bridgeBay);

  return created;
}

export function buildDorsalSpikes(
  bp: ResolvedMonsterBlueprint,
  chestPos: THREE.Vector3,
  torsoPos: THREE.Vector3,
  hipsPos: THREE.Vector3,
  bodyPivotBone: THREE.Bone,
  evaluator: SdfFieldEvaluator,
  spikeMat: THREE.MeshStandardMaterial,
  tipMat: THREE.MeshStandardMaterial,
  spineBones?: { chestBone: THREE.Bone; torsoBone: THREE.Bone; hipsBone: THREE.Bone }
): THREE.Object3D[] {
  const created: THREE.Object3D[] = [];
  if (!bp.spikes.enabled || isUnifiedSdfSpikeStyle(bp)) return created;

  const sc = bp.spikes;
  const count = THREE.MathUtils.clamp(Math.round(sc.count), 2, 14);
  const sinkDepth = THREE.MathUtils.clamp(sc.sinkDepth ?? 0.016, 0, 0.14);
  const sweepRad = THREE.MathUtils.degToRad(sc.sweepDeg);
  const zFront = chestPos.z + bp.chest.length * 0.35;
  const zBack = hipsPos.z - bp.hips.length * 0.3;
  const totalSpineSpan = Math.abs(zFront - zBack) * Math.max(0.1, sc.endFrac - sc.startFrac);
  const stepZ = totalSpineSpan / Math.max(1, count - 1);
  const upAxis = new THREE.Vector3(0, 1, 0);
  const xAxis = new THREE.Vector3(1, 0, 0);

  for (let i = 0; i < count; i++) {
    const f = count === 1 ? 0.5 : i / (count - 1);
    const t = THREE.MathUtils.lerp(sc.startFrac, sc.endFrac, f);
    const zPos = THREE.MathUtils.lerp(zFront, zBack, t);
    const bodyR = THREE.MathUtils.lerp(bp.chest.midRadius, bp.hips.midRadius, t);
    const arch = Math.sin(t * Math.PI) * bp.torso.archY;
    const spineY =
      t < 0.5
        ? THREE.MathUtils.lerp(chestPos.y, torsoPos.y, t * 2)
        : THREE.MathUtils.lerp(torsoPos.y, hipsPos.y, (t - 0.5) * 2);
    const spineOrigin = new THREE.Vector3(0, spineY, zPos);

    const hMult = 0.72 + Math.sin(f * Math.PI) * 0.45;
    const sLen = sc.length * hMult;
    const thickMult = THREE.MathUtils.clamp(sc.thickness, 0.4, 2.8);
    const sRadX = 0.034 * thickMult * hMult;
    const sRadZ = Math.min(0.034 * thickMult * hMult, stepZ * 0.43);
    const rootSkirt = 0.028;

    const geo = getCachedCrystalSdfGeo().clone();
    geo.scale(sRadX * 1.05, sLen + rootSkirt, sRadZ * 1.05);

    const fallbackTop = new THREE.Vector3(0, spineY + bodyR * 0.8 + arch, zPos);
    const upHit = snapToSdfSurface(evaluator, spineOrigin, upAxis, fallbackTop, 0.75);
    const sinkOffset = -(rootSkirt * 0.65 + sinkDepth);

    const attachBone = spineBones
      ? t < 0.34
        ? spineBones.chestBone
        : t < 0.68
        ? spineBones.torsoBone
        : spineBones.hipsBone
      : bodyPivotBone;

    const mesh = new THREE.Mesh(geo, i % 2 === 0 ? spikeMat : tipMat);
    mesh.position.copy(
      attachBone.worldToLocal(upHit.point.clone().addScaledVector(upHit.normal, sinkOffset))
    );
    const qFlush = new THREE.Quaternion().setFromUnitVectors(upAxis, upHit.normal);
    const qSweep = new THREE.Quaternion().setFromAxisAngle(xAxis, -sweepRad);
    mesh.quaternion.copy(qFlush).multiply(qSweep);
    mesh.castShadow = true;
    attachBone.add(mesh);
    created.push(mesh);
  }
  return created;
}

export function buildMonsterBeakAttachment(
  bp: ResolvedMonsterBlueprint,
  evaluator: SdfFieldEvaluator,
  headBone: THREE.Bone,
  headCenter: THREE.Vector3,
  muzzleTip: THREE.Vector3,
  headFwd: THREE.Vector3,
  muzzleDir: THREE.Vector3,
  yawRad: number
): THREE.Group | null {
  const bc = bp.beak;
  if (!bc.enabled) return null;

  const beakAnchor = new THREE.Group();
  beakAnchor.name = 'MonsterBeakGroup';

  const interior = bp.muzzle.enabled
    ? muzzleTip.clone().addScaledVector(muzzleDir, -bp.muzzle.length * 0.32)
    : headCenter.clone();
  const baseFallback = bp.muzzle.enabled
    ? muzzleTip.clone()
    : headCenter.clone().addScaledVector(headFwd, bp.head.midRadius * 0.95);
  const hit = snapToSdfSurface(evaluator, interior, muzzleDir, baseFallback, 0.8);
  const mountWorld = hit.point
    .clone()
    .addScaledVector(hit.normal, -0.012)
    .add(new THREE.Vector3(0, bc.posY, 0));

  beakAnchor.position.copy(headBone.worldToLocal(mountWorld));
  beakAnchor.rotation.order = 'YXZ';
  beakAnchor.rotation.y = yawRad;

  const L = THREE.MathUtils.clamp(bc.length, 0.04, 0.45);
  const W = THREE.MathUtils.clamp(bc.width, 0.025, 0.26) * 0.5;
  const H = THREE.MathUtils.clamp(bc.height, 0.02, 0.24) * 0.5;
  const hook = THREE.MathUtils.clamp(bc.hook, 0, 1.4);
  const openFrac = THREE.MathUtils.clamp(bc.open, 0, 1);

  const anglePivot = new THREE.Group();
  anglePivot.rotation.x = -THREE.MathUtils.degToRad(THREE.MathUtils.clamp(bc.pitchDeg, -45, 45));

  const upperPivot = new THREE.Group();
  upperPivot.rotation.x = -openFrac * 0.16;
  const lowerPivot = new THREE.Group();
  lowerPivot.rotation.x = openFrac * 0.72;

  const matTop = new THREE.MeshStandardMaterial({
    color: bc.color,
    roughness: 0.34,
    metalness: 0.04,
  });
  const matBot = new THREE.MeshStandardMaterial({
    color: bc.lowerColor,
    roughness: 0.4,
    metalness: 0.02,
  });

  const upperGeo = createLoftedMandibleGeometry({
    isUpper: true,
    style: bc.style,
    L,
    W,
    H,
    hook,
    rootThick: 1.0,
    midThick: 1.0,
    tipThick: 1.0,
    joinFlatness: 0.92,
  });
  const upperMesh = new THREE.Mesh(upperGeo, matTop);
  upperMesh.castShadow = true;
  upperMesh.receiveShadow = true;
  upperPivot.add(upperMesh);

  if (
    bc.style === 'songbird' ||
    bc.style === 'owl' ||
    bc.style === 'eagleHawk' ||
    bc.style === 'storkCrane'
  ) {
    const nostrilMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(bc.color).multiplyScalar(0.32),
      roughness: 0.7,
    });
    const nostR = Math.max(0.0022, Math.min(W, H) * 0.07);
    ([-1, 1] as const).forEach((s) => {
      const nd = new THREE.Mesh(getCachedOrganicSdfSphereGeo(), nostrilMat);
      nd.scale.set(nostR * 0.75, nostR * 0.95, nostR * 1.25);
      nd.position.set(s * W * 0.38, H * 0.46, L * 0.2);
      upperPivot.add(nd);
    });
  }

  const lowerGeo = createLoftedMandibleGeometry({
    isUpper: false,
    style: bc.style,
    L,
    W,
    H,
    hook,
    rootThick: 1.0,
    midThick: 1.0,
    tipThick: 1.0,
    joinFlatness: 0.92,
  });
  const lowerMesh = new THREE.Mesh(lowerGeo, matBot);
  lowerMesh.castShadow = true;
  lowerMesh.receiveShadow = true;
  lowerPivot.add(lowerMesh);

  if (openFrac > 0.03) {
    const cavityMat = new THREE.MeshBasicMaterial({ color: '#380810' });
    const cavity = new THREE.Mesh(getCachedOrganicSdfSphereGeo(), cavityMat);
    cavity.scale.set(W * 0.6, H * (0.18 + openFrac * 0.28), L * 0.28);
    cavity.position.set(0, -openFrac * H * 0.16, L * 0.11);
    anglePivot.add(cavity);

    const tongueMat = new THREE.MeshStandardMaterial({
      color: bp.mouth.tongueColor || '#F472B6',
      roughness: 0.42,
      metalness: 0.02,
    });
    const tongue = new THREE.Mesh(getCachedOrganicSdfSphereGeo(), tongueMat);
    tongue.scale.set(W * 0.34, H * 0.13, L * 0.24);
    tongue.position.set(0, -H * 0.08, L * 0.26);
    lowerPivot.add(tongue);
  }

  anglePivot.add(upperPivot, lowerPivot);
  beakAnchor.add(anglePivot);
  headBone.add(beakAnchor);
  return beakAnchor;
}

export function buildMonsterBrowRidgeAttachment(opts: {
  slotSide: 'left' | 'right' | 'center';
  r: number;
  ex: number;
  ey: number;
  ez: number;
  eyelidEnabled: boolean;
  cfg: MonsterBrowRidgeConfig;
  headColorHex: string;
  eyeSocket: THREE.Object3D;
  headWorldInverse: THREE.Matrix4;
  headInteriorCenter: THREE.Vector3;
  evaluator: SdfFieldEvaluator;
  slotIndex: number;
}): THREE.Mesh | null {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.9,
    metalness: 0.0,
    envMapIntensity: 0.18,
  });
  return buildSculptedBrowRidgeMesh({
    ...opts,
    boundsMinY: -4,
    material: mat,
  });
}


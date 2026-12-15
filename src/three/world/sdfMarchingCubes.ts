import * as THREE from 'three';
import { edgeTable, triTable } from 'three/addons/objects/MarchingCubes.js';
import type { CharacterBodyPartKey } from '../../types/maker';

export const CHARACTER_PART_KEYS: readonly CharacterBodyPartKey[] = [
  'head',
  'headCrown',
  'headJaw',
  'muzzle',
  'neck',
  'torso',
  'belly',
  'hips',
  'upperArm',
  'lowerArm',
  'upperLeg',
  'lowerLeg',
  'tail',
  'extraArm',
  'extraLeg',
] as const;

export const CHARACTER_PART_INDEX: Record<CharacterBodyPartKey, number> = {
  head: 0,
  headCrown: 1,
  headJaw: 2,
  muzzle: 3,
  neck: 4,
  torso: 5,
  belly: 6,
  hips: 7,
  upperArm: 8,
  lowerArm: 9,
  upperLeg: 10,
  lowerLeg: 11,
  tail: 12,
  extraArm: 13,
  extraLeg: 14,
};

export type SdfPrimitiveKind = 'capsule' | 'ellipsoid' | 'roundedBox' | 'muzzleLoft';

export interface SdfPrimitive {
  kind: SdfPrimitiveKind;
  op?: 'add' | 'sub';
  /** Start point (or center for ellipsoid / roundedBox) */
  a: [number, number, number];
  /** End point (for capsule / muzzleLoft) or half-extents [rx, ry, rz] (for ellipsoid / roundedBox) */
  b: [number, number, number];
  /** Optional local X/Z ovalness for capsules [scaleX, scaleZ] */
  oval?: [number, number];
  /** Optional 5-station elliptical cross-section [rx, ry] pairs along 'muzzleLoft' axis a -> b */
  loftRadii?: Array<[number, number]>;
  /** Optional 5-station local Y centerline offsets (m) along 'muzzleLoft' axis a -> b */
  loftCenterY?: number[];
  /** Optional orientation axes (flattened 3x3 column-major basis or unit quaternion [x,y,z,w]) */
  quat?: [number, number, number, number];
  /** Radial profile along capsule t in [0..1] */
  startRadius: number;
  midRadius: number;
  endRadius: number;
  /** Curvature factor [-1..+1]: concave scoop to convex bulge between control points */
  curvature: number;
  /** Blend smoothness multiplier relative to global blendK (e.g. 1.0 body, 0.25 fingers) */
  blendScale?: number;
  /** Linear-ready RGB [0..1] color */
  color: [number, number, number];
  /** Primary bone index at t=0 (or whole primitive) */
  boneA: number;
  /** Secondary bone index at t=1 (for smooth joint interpolation along capsule) */
  boneB?: number;
  /** How much vertex weights favor boneA vs boneB (0 = pure boneA, 1 = blend along t) */
  boneLerp?: number;
  /** Corner roundness for roundedBox */
  roundness?: number;
  /** Optional semantic body part key for editor highlight masks */
  partKey?: CharacterBodyPartKey;
  /** Optional explicit part mask slot index (0..14) for custom SDF builders such as Monster Maker */
  partIndex?: number;
  /** Optional segment seam zone ID (>= 0) for surface segment boundary lines */
  seamZone?: number;
  /** Optional SDF union island ID (0 = core body/legs, 1..N = independent limb chains) */
  sdfGroup?: number;
  /** Optional skinning/color isolation group ID (0 = core body, 1..4 = arms, 5..8 = legs) */
  skinGroup?: number;
  /** Joint socket bridge target group (>= 0 enables smooth cross-group blending near this joint) */
  skinJointBridgeGroup?: number;
  /** If true, paints vertex color and seamZone without altering SDF geometry or bone skin weights */
  colorOnly?: boolean;
  /** Optional smooth upper Y cutoff plane for colorOnly primitives (e.g. stop belly patch cleanly at mouth base) */
  paintClipMaxY?: number;
  /** Reference Z coordinate for optional paintClipSlopeZ */
  paintClipRefZ?: number;
  /** Optional Z-slope for paintClipMaxY: effClipY = paintClipMaxY + (pz - paintClipRefZ) * paintClipSlopeZ */
  paintClipSlopeZ?: number;
  /** Optional tight feather width (m) for crisp colorOnly boundaries (e.g. horse muzzle pad) */
  paintFeather?: number;
}

interface CompiledPrimitive {
  kind: SdfPrimitiveKind;
  op: 'add' | 'sub';
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  // Capsule vector ab & invLenSq
  abx: number;
  aby: number;
  abz: number;
  abLenSq: number;
  ovalX: number;
  ovalZ: number;
  // Inverse quaternion for ellipsoid/box/muzzleLoft local space
  iqx: number;
  iqy: number;
  iqz: number;
  iqw: number;
  hasQuat: boolean;
  // 5-station PCHIP loft data for muzzleLoft
  loftLen: number;
  loftRx?: Float64Array;
  loftRxM?: Float64Array;
  loftRy?: Float64Array;
  loftRyM?: Float64Array;
  loftCy?: Float64Array;
  loftCyM?: Float64Array;
  startR: number;
  midR: number;
  endR: number;
  curvature: number;
  blendScale: number;
  roundness: number;
  r: number;
  g: number;
  b: number;
  boneA: number;
  boneB: number;
  boneLerp: number;
  partIdx: number;
  seamZone: number;
  seamSlot: number;
  sdfGroup: number;
  skinGroup: number;
  skinJointBridgeGroup: number;
  colorOnly: boolean;
  paintClipMaxY: number;
  paintClipRefZ: number;
  paintClipSlopeZ: number;
  paintFeather: number;
  // Expanded AABB for fast culling
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

export interface SdfMarchingCubesResult {
  geometry: THREE.BufferGeometry;
  vertexCount: number;
  triangleCount: number;
  bounds: THREE.Box3;
  /** Quantized [0..255] per-vertex influence for each CHARACTER_PART_KEYS entry (len = vertexCount * 15) */
  partWeights?: Uint8Array;
  /** Dominant segment seam zone ID per vertex (-1 if untagged) */
  seamZones?: Int16Array;
  /** Signed-distance margin to the second-nearest seam zone (for exact boundary interpolation) */
  seamGaps?: Float32Array;
}

function evalProfileRadius(
  t: number,
  r0: number,
  r1: number,
  r2: number,
  curvature: number
): number {
  const half = t <= 0.5;
  const u = half ? t * 2 : (t - 0.5) * 2;
  const ra = half ? r0 : r1;
  const rb = half ? r1 : r2;
  // C1 cosine blend hits exact radii at t = 0, 0.5, 1
  const smooth = 0.5 - 0.5 * Math.cos(u * Math.PI);
  const baseR = ra + (rb - ra) * smooth;
  const bowS = Math.sin(u * Math.PI);
  const bow = curvature * bowS * bowS * 0.22 * ((ra + rb) * 0.5);
  return Math.max(0.004, baseR + bow);
}

function computePchip5Tangents(y: Float64Array): Float64Array {
  const m = new Float64Array(5);
  const d0 = (y[1] - y[0]) * 4;
  const d1 = (y[2] - y[1]) * 4;
  const d2 = (y[3] - y[2]) * 4;
  const d3 = (y[4] - y[3]) * 4;
  m[0] = d0 * 0.72;
  m[1] = d0 * d1 > 0 ? (2 * d0 * d1) / (d0 + d1) : 0;
  m[2] = d1 * d2 > 0 ? (2 * d1 * d2) / (d1 + d2) : 0;
  m[3] = d2 * d3 > 0 ? (2 * d2 * d3) / (d2 + d3) : 0;
  m[4] = d3 * 0.38;
  return m;
}

function evalPchip5(u: number, y: Float64Array, m: Float64Array): number {
  const scaled = u <= 0 ? 0 : u >= 1 ? 4 : u * 4;
  const seg = scaled < 1 ? 0 : scaled < 2 ? 1 : scaled < 3 ? 2 : 3;
  const t = scaled - seg;
  const t2 = t * t;
  const t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;
  return h00 * y[seg] + h10 * 0.25 * m[seg] + h01 * y[seg + 1] + h11 * 0.25 * m[seg + 1];
}

function evalPrimitiveDist(
  prim: CompiledPrimitive,
  px: number,
  py: number,
  pz: number
): { d: number; t: number } {
  if (prim.kind === 'capsule') {
    const apx = px - prim.ax;
    const apy = py - prim.ay;
    const apz = pz - prim.az;
    let t = 0;
    if (prim.abLenSq > 1e-8) {
      t = (apx * prim.abx + apy * prim.aby + apz * prim.abz) / prim.abLenSq;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
    }
    const dx = apx - prim.abx * t;
    const dy = apy - prim.aby * t;
    const dz = apz - prim.abz * t;
    const sx = dx / prim.ovalX;
    const sz = dz / prim.ovalZ;
    const dist = Math.sqrt(sx * sx + dy * dy + sz * sz);
    const rad = evalProfileRadius(t, prim.startR, prim.midR, prim.endR, prim.curvature);
    return { d: dist - rad, t };
  }

  // Transform point into local primitive space
  let lx = px - prim.ax;
  let ly = py - prim.ay;
  let lz = pz - prim.az;
  if (prim.hasQuat) {
    // Rotate vector by inverse quaternion iquat
    const qx = prim.iqx;
    const qy = prim.iqy;
    const qz = prim.iqz;
    const qw = prim.iqw;
    const ix = qw * lx + qy * lz - qz * ly;
    const iy = qw * ly + qz * lx - qx * lz;
    const iz = qw * lz + qx * ly - qy * lx;
    const iw = -qx * lx - qy * ly - qz * lz;
    lx = ix * qw + iw * -qx + iy * -qz - iz * -qy;
    ly = iy * qw + iw * -qy + iz * -qx - ix * -qz;
    lz = iz * qw + iw * -qz + ix * -qy - iy * -qx;
  }

  if (prim.kind === 'muzzleLoft' && prim.loftRx && prim.loftRxM && prim.loftRy && prim.loftRyM) {
    const L = Math.max(0.01, prim.loftLen);
    const u = lz <= 0 ? 0 : lz >= L ? 1 : lz / L;
    const rx = Math.max(0.008, evalPchip5(u, prim.loftRx, prim.loftRxM));
    const ry = Math.max(0.008, evalPchip5(u, prim.loftRy, prim.loftRyM));
    const cy = prim.loftCy && prim.loftCyM ? evalPchip5(u, prim.loftCy, prim.loftCyM) : 0;
    const dy = ly - cy;
    const dzCap = lz < 0 ? -lz : lz > L ? lz - L : 0;
    const rCapZ = Math.max(0.008, Math.min(rx, ry) * 0.85);
    const qx = lx / rx;
    const qy = dy / ry;
    const qz = dzCap / rCapZ;
    const k0 = Math.sqrt(qx * qx + qy * qy + qz * qz);
    if (k0 < 1e-6) {
      return { d: -Math.min(rx, ry, rCapZ), t: u };
    }
    const px2 = lx / (rx * rx);
    const py2 = dy / (ry * ry);
    const pz2 = dzCap / (rCapZ * rCapZ);
    const k1 = Math.sqrt(px2 * px2 + py2 * py2 + pz2 * pz2);
    return { d: (k0 * (k0 - 1)) / Math.max(1e-6, k1), t: u };
  }

  if (prim.kind === 'ellipsoid') {
    const rx = Math.max(0.01, prim.bx);
    const ry = Math.max(0.01, prim.by);
    const rz = Math.max(0.01, prim.bz);
    const qx = lx / rx;
    const qy = ly / ry;
    const qz = lz / rz;
    const k0 = Math.sqrt(qx * qx + qy * qy + qz * qz);
    if (k0 < 1e-6) {
      return { d: -Math.min(rx, ry, rz), t: 0.5 };
    }
    const rx2 = rx * rx;
    const ry2 = ry * ry;
    const rz2 = rz * rz;
    const px2 = lx / rx2;
    const py2 = ly / ry2;
    const pz2 = lz / rz2;
    const k1 = Math.sqrt(px2 * px2 + py2 * py2 + pz2 * pz2);
    return { d: (k0 * (k0 - 1)) / Math.max(1e-6, k1), t: 0.5 };
  }

  // roundedBox
  const r = prim.roundness;
  const ex = Math.max(0.005, prim.bx - r);
  const ey = Math.max(0.005, prim.by - r);
  const ez = Math.max(0.005, prim.bz - r);
  const qx = Math.abs(lx) - ex;
  const qy = Math.abs(ly) - ey;
  const qz = Math.abs(lz) - ez;
  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  const oz = Math.max(qz, 0);
  const outDist = Math.sqrt(ox * ox + oy * oy + oz * oz);
  const inDist = Math.min(Math.max(qx, qy, qz), 0);
  return { d: outDist + inDist - r, t: 0.5 };
}

function sminPoly(a: number, b: number, k: number): number {
  if (k <= 1e-5) return a < b ? a : b;
  const diff = a - b;
  const absDiff = diff < 0 ? -diff : diff;
  if (absDiff >= k) return a < b ? a : b;
  const h = (k - absDiff) / k;
  return (a < b ? a : b) - h * h * k * 0.25;
}

function smaxPoly(a: number, b: number, k: number): number {
  if (k <= 1e-5) return a > b ? a : b;
  const diff = a - b;
  const absDiff = diff < 0 ? -diff : diff;
  if (absDiff >= k) return a > b ? a : b;
  const h = (k - absDiff) / k;
  return (a > b ? a : b) + h * h * k * 0.25;
}

function compilePrimitives(
  primitives: SdfPrimitive[],
  blendK: number
): {
  addPrims: CompiledPrimitive[];
  addPrimsByGroup: CompiledPrimitive[][];
  subPrims: CompiledPrimitive[];
  subPrimsByGroup: CompiledPrimitive[][];
  socketPrimsByGroup: CompiledPrimitive[][];
  paintPrims: CompiledPrimitive[];
  bounds: THREE.Box3;
  groupBounds: THREE.Box3[];
  maxSdfGroup: number;
  seamZoneBySlot: number[];
  seamPartIdxBySlot: number[];
} {
  const addPrims: CompiledPrimitive[] = [];
  const subPrims: CompiledPrimitive[] = [];
  const paintPrims: CompiledPrimitive[] = [];
  const bounds = new THREE.Box3();
  const groupBounds: THREE.Box3[] = [];
  const padMargin = Math.max(0.08, blendK * 1.6);
  const seamSlotMap = new Map<number, number>();
  const seamZoneBySlot: number[] = [];
  const seamPartIdxBySlot: number[] = [];
  let maxSdfGroup = 0;

  for (let i = 0; i < primitives.length; i++) {
    const p = primitives[i];
    const op = p.op ?? 'add';
    const ovalX = Math.max(0.35, p.oval?.[0] ?? 1);
    const ovalZ = Math.max(0.35, p.oval?.[1] ?? 1);
    const maxR = Math.max(p.startRadius, p.midRadius, p.endRadius) *
      (1 + Math.max(0, p.curvature) * 0.26) *
      Math.max(1, ovalX, ovalZ);

    let minX = p.a[0];
    let minY = p.a[1];
    let minZ = p.a[2];
    let maxX = p.a[0];
    let maxY = p.a[1];
    let maxZ = p.a[2];

    let loftLen = 0.01;
    let loftRx: Float64Array | undefined;
    let loftRxM: Float64Array | undefined;
    let loftRy: Float64Array | undefined;
    let loftRyM: Float64Array | undefined;
    let loftCy: Float64Array | undefined;
    let loftCyM: Float64Array | undefined;

    if (p.kind === 'capsule') {
      minX = Math.min(p.a[0], p.b[0]) - maxR;
      minY = Math.min(p.a[1], p.b[1]) - maxR;
      minZ = Math.min(p.a[2], p.b[2]) - maxR;
      maxX = Math.max(p.a[0], p.b[0]) + maxR;
      maxY = Math.max(p.a[1], p.b[1]) + maxR;
      maxZ = Math.max(p.a[2], p.b[2]) + maxR;
    } else if (p.kind === 'muzzleLoft') {
      loftRx = new Float64Array(5);
      loftRy = new Float64Array(5);
      loftCy = new Float64Array(5);
      let maxLoftR = maxR;
      let maxAbsCy = 0;
      for (let k = 0; k < 5; k++) {
        const pair = p.loftRadii?.[k];
        const rxk = pair ? Math.max(0.008, pair[0]) : Math.max(0.008, p.midRadius);
        const ryk = pair ? Math.max(0.008, pair[1]) : Math.max(0.008, p.midRadius);
        const cyk = p.loftCenterY?.[k] ?? 0;
        loftRx[k] = rxk;
        loftRy[k] = ryk;
        loftCy[k] = cyk;
        if (rxk > maxLoftR) maxLoftR = rxk;
        if (ryk > maxLoftR) maxLoftR = ryk;
        if (Math.abs(cyk) > maxAbsCy) maxAbsCy = Math.abs(cyk);
      }
      loftRxM = computePchip5Tangents(loftRx);
      loftRyM = computePchip5Tangents(loftRy);
      loftCyM = computePchip5Tangents(loftCy);
      loftLen = Math.max(0.01, Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1], p.b[2] - p.a[2]));
      const loftPad = maxLoftR + maxAbsCy + 0.02;
      minX = Math.min(p.a[0], p.b[0]) - loftPad;
      minY = Math.min(p.a[1], p.b[1]) - loftPad;
      minZ = Math.min(p.a[2], p.b[2]) - loftPad;
      maxX = Math.max(p.a[0], p.b[0]) + loftPad;
      maxY = Math.max(p.a[1], p.b[1]) + loftPad;
      maxZ = Math.max(p.a[2], p.b[2]) + loftPad;
    } else {
      const ext = Math.max(p.b[0], p.b[1], p.b[2]) * 1.15;
      minX = p.a[0] - ext;
      minY = p.a[1] - ext;
      minZ = p.a[2] - ext;
      maxX = p.a[0] + ext;
      maxY = p.a[1] + ext;
      maxZ = p.a[2] + ext;
    }

    let iqx = 0;
    let iqy = 0;
    let iqz = 0;
    let iqw = 1;
    let hasQuat = false;
    if (p.quat) {
      hasQuat = true;
      iqx = -p.quat[0];
      iqy = -p.quat[1];
      iqz = -p.quat[2];
      iqw = p.quat[3];
    }

    const abx = p.b[0] - p.a[0];
    const aby = p.b[1] - p.a[1];
    const abz = p.b[2] - p.a[2];

    const partIdx =
      p.partIndex !== undefined
        ? p.partIndex
        : p.partKey
          ? CHARACTER_PART_INDEX[p.partKey] ?? 0
          : 0;
    const seamZone = p.seamZone !== undefined ? p.seamZone : partIdx;
    let seamSlot = -1;
    if (seamZone >= 0) {
      const existingSlot = seamSlotMap.get(seamZone);
      if (existingSlot !== undefined) {
        seamSlot = existingSlot;
      } else {
        seamSlot = seamZoneBySlot.length;
        seamSlotMap.set(seamZone, seamSlot);
        seamZoneBySlot.push(seamZone);
        seamPartIdxBySlot.push(partIdx);
      }
    }

    const compiled: CompiledPrimitive = {
      kind: p.kind,
      op,
      ax: p.a[0],
      ay: p.a[1],
      az: p.a[2],
      bx: p.b[0],
      by: p.b[1],
      bz: p.b[2],
      abx,
      aby,
      abz,
      abLenSq: abx * abx + aby * aby + abz * abz,
      ovalX,
      ovalZ,
      iqx,
      iqy,
      iqz,
      iqw,
      hasQuat,
      loftLen,
      loftRx,
      loftRxM,
      loftRy,
      loftRyM,
      loftCy,
      loftCyM,
      startR: p.startRadius,
      midR: p.midRadius,
      endR: p.endRadius,
      curvature: p.curvature,
      blendScale: p.blendScale ?? 1,
      roundness: p.roundness ?? 0.04,
      r: p.color[0],
      g: p.color[1],
      b: p.color[2],
      boneA: p.boneA,
      boneB: p.boneB ?? p.boneA,
      boneLerp: p.boneLerp ?? 0,
      partIdx,
      seamZone,
      seamSlot,
      sdfGroup: Math.max(0, p.sdfGroup ?? 0),
      skinGroup: Math.max(0, p.skinGroup ?? 0),
      skinJointBridgeGroup: p.skinJointBridgeGroup ?? -1,
      colorOnly: Boolean(p.colorOnly),
      paintClipMaxY: p.paintClipMaxY !== undefined ? p.paintClipMaxY : 1e6,
      paintClipRefZ: p.paintClipRefZ ?? 0,
      paintClipSlopeZ: p.paintClipSlopeZ ?? 0,
      paintFeather: p.paintFeather ?? 0,
      minX: minX - padMargin,
      minY: minY - padMargin,
      minZ: minZ - padMargin,
      maxX: maxX + padMargin,
      maxY: maxY + padMargin,
      maxZ: maxZ + padMargin,
    };

    if (compiled.colorOnly) {
      paintPrims.push(compiled);
    } else if (op === 'sub') {
      subPrims.push(compiled);
    } else {
      addPrims.push(compiled);
      if (compiled.sdfGroup > maxSdfGroup) maxSdfGroup = compiled.sdfGroup;
      while (groupBounds.length <= compiled.sdfGroup) {
        groupBounds.push(new THREE.Box3());
      }
      const pMin = new THREE.Vector3(minX, minY, minZ);
      const pMax = new THREE.Vector3(maxX, maxY, maxZ);
      bounds.expandByPoint(pMin);
      bounds.expandByPoint(pMax);
      groupBounds[compiled.sdfGroup].expandByPoint(pMin);
      groupBounds[compiled.sdfGroup].expandByPoint(pMax);
    }
  }

  // Sort larger-blend core primitives first so finer details (fingers/claws) fillet smoothly onto them
  addPrims.sort((a, b) => b.blendScale - a.blendScale);

  const addPrimsByGroup: CompiledPrimitive[][] = Array.from({ length: maxSdfGroup + 1 }, () => []);
  const subPrimsByGroup: CompiledPrimitive[][] = Array.from({ length: maxSdfGroup + 1 }, () => []);
  const socketPrimsByGroup: CompiledPrimitive[][] = Array.from({ length: maxSdfGroup + 1 }, () => []);
  for (let i = 0; i < addPrims.length; i++) {
    const p = addPrims[i];
    addPrimsByGroup[p.sdfGroup].push(p);
    if (p.sdfGroup === 0 && p.skinJointBridgeGroup > 0 && p.skinJointBridgeGroup <= maxSdfGroup) {
      socketPrimsByGroup[p.skinJointBridgeGroup].push(p);
    }
  }
  for (let i = 0; i < subPrims.length; i++) {
    const s = subPrims[i];
    const g = s.sdfGroup <= maxSdfGroup ? s.sdfGroup : 0;
    subPrimsByGroup[g].push(s);
  }

  return {
    addPrims,
    addPrimsByGroup,
    subPrims,
    subPrimsByGroup,
    socketPrimsByGroup,
    paintPrims,
    bounds,
    groupBounds,
    maxSdfGroup,
    seamZoneBySlot,
    seamPartIdxBySlot,
  };
}

export interface SdfFieldOptions {
  /** Core body partIdx values allowed to smoothly bridge with limb sockets (Character Maker defaults to arms->5, legs->7). */
  coreBridgePartIndices?: number[];
}

export class SdfFieldEvaluator {
  private readonly addPrims: CompiledPrimitive[];
  private readonly addPrimsByGroup: CompiledPrimitive[][];
  private readonly subPrims: CompiledPrimitive[];
  private readonly subPrimsByGroup: CompiledPrimitive[][];
  private readonly socketPrimsByGroup: CompiledPrimitive[][];
  private readonly paintPrims: CompiledPrimitive[];
  private readonly blendK: number;
  private readonly seamZoneBySlot: number[];
  private readonly seamPartIdxBySlot: number[];
  private readonly _partMinD = new Float32Array(CHARACTER_PART_KEYS.length);
  private readonly _seamMinD: Float32Array;
  private readonly _sdfGroupD: Float64Array;
  public readonly hasSdfGroups: boolean;
  public readonly maxSdfGroup: number;
  public readonly groupBounds: THREE.Box3[];
  private readonly _bridgeMinD: Float32Array;
  private readonly hasSkinGroups: boolean;
  private readonly coreBridgePartSet: Set<number> | null;
  public readonly bounds: THREE.Box3;

  constructor(primitives: SdfPrimitive[], blendK: number, options?: SdfFieldOptions) {
    this.blendK = Math.max(0.005, blendK);
    const compiled = compilePrimitives(primitives, this.blendK);
    this.addPrims = compiled.addPrims;
    this.addPrimsByGroup = compiled.addPrimsByGroup;
    this.subPrims = compiled.subPrims;
    this.subPrimsByGroup = compiled.subPrimsByGroup;
    this.socketPrimsByGroup = compiled.socketPrimsByGroup;
    this.paintPrims = compiled.paintPrims;
    this.bounds = compiled.bounds;
    this.groupBounds = compiled.groupBounds;
    this.maxSdfGroup = compiled.maxSdfGroup;
    this.seamZoneBySlot = compiled.seamZoneBySlot;
    this.seamPartIdxBySlot = compiled.seamPartIdxBySlot;
    this._seamMinD = new Float32Array(Math.max(1, this.seamZoneBySlot.length));
    let maxSkinGroup = 0;
    for (let i = 0; i < this.addPrims.length; i++) {
      const p = this.addPrims[i];
      if (p.skinGroup > maxSkinGroup) maxSkinGroup = p.skinGroup;
      if (p.skinJointBridgeGroup > maxSkinGroup) maxSkinGroup = p.skinJointBridgeGroup;
    }
    this.hasSdfGroups = compiled.maxSdfGroup > 0;
    this._sdfGroupD = new Float64Array(compiled.maxSdfGroup + 1);
    this.hasSkinGroups = maxSkinGroup > 0;
    this._bridgeMinD = new Float32Array(maxSkinGroup + 1);
    this.coreBridgePartSet =
      options?.coreBridgePartIndices && options.coreBridgePartIndices.length > 0
        ? new Set(options.coreBridgePartIndices)
        : null;
  }

  public hasGroupPrimitives(groupId: number): boolean {
    return groupId >= 0 && groupId < this.addPrimsByGroup.length && this.addPrimsByGroup[groupId].length > 0;
  }

  /**
   * Evaluates ONLY a single anatomical SDF island (e.g. core body = 0, left arm = 1, left leg = 5)
   * so closely-spaced limbs never smooth-union or topologically weld across air gaps.
   */
  public evaluateGroup(px: number, py: number, pz: number, groupId: number): number {
    const adds = this.addPrimsByGroup[groupId];
    if (!adds || adds.length === 0) return 10;

    let d = 1e6;
    const baseK = this.blendK;
    for (let i = 0; i < adds.length; i++) {
      const p = adds[i];
      const kLocal = baseK * p.blendScale;
      if (d < 1e4) {
        const dx = px < p.minX ? p.minX - px : px > p.maxX ? px - p.maxX : 0;
        const dy = py < p.minY ? p.minY - py : py > p.maxY ? py - p.maxY : 0;
        const dz = pz < p.minZ ? p.minZ - pz : pz > p.maxZ ? pz - p.maxZ : 0;
        if (dx * dx + dy * dy + dz * dz > (Math.max(0, d) + kLocal + 0.05) ** 2) {
          continue;
        }
      }
      const { d: pd } = evalPrimitiveDist(p, px, py, pz);
      d = d > 1e4 ? pd : sminPoly(d, pd, kLocal);
    }

    const subs = this.subPrimsByGroup[groupId];
    if (subs && subs.length > 0) {
      for (let i = 0; i < subs.length; i++) {
        const s = subs[i];
        if (
          px < s.minX ||
          px > s.maxX ||
          py < s.minY ||
          py > s.maxY ||
          pz < s.minZ ||
          pz > s.maxZ
        ) {
          continue;
        }
        const { d: sd } = evalPrimitiveDist(s, px, py, pz);
        d = smaxPoly(d, -sd, baseK * s.blendScale);
      }
    }
    return d;
  }

  public evaluate(px: number, py: number, pz: number): number {
    const adds = this.addPrims;
    const len = adds.length;
    if (len === 0) return 10;

    let d = 1e6;
    const baseK = this.blendK;

    if (!this.hasSdfGroups) {
      for (let i = 0; i < len; i++) {
        const p = adds[i];
        // Fast coarse box skip when already closer to another primitive than this box
        const kLocal = baseK * p.blendScale;
        if (d < 1e4) {
          const dx = px < p.minX ? p.minX - px : px > p.maxX ? px - p.maxX : 0;
          const dy = py < p.minY ? p.minY - py : py > p.maxY ? py - p.maxY : 0;
          const dz = pz < p.minZ ? p.minZ - pz : pz > p.maxZ ? pz - p.maxZ : 0;
          if (dx * dx + dy * dy + dz * dz > (Math.max(0, d) + kLocal + 0.05) ** 2) {
            continue;
          }
        }
        const { d: pd } = evalPrimitiveDist(p, px, py, pz);
        d = d > 1e4 ? pd : sminPoly(d, pd, kLocal);
      }
    } else {
      const groupD = this._sdfGroupD;
      groupD.fill(1e6);
      for (let i = 0; i < len; i++) {
        const p = adds[i];
        const g = p.sdfGroup;
        const curD = groupD[g];
        const kLocal = baseK * p.blendScale;
        if (curD < 1e4) {
          const dx = px < p.minX ? p.minX - px : px > p.maxX ? px - p.maxX : 0;
          const dy = py < p.minY ? p.minY - py : py > p.maxY ? py - p.maxY : 0;
          const dz = pz < p.minZ ? p.minZ - pz : pz > p.maxZ ? pz - p.maxZ : 0;
          if (dx * dx + dy * dy + dz * dz > (Math.max(0, curD) + kLocal + 0.05) ** 2) {
            continue;
          }
        }
        const { d: pd } = evalPrimitiveDist(p, px, py, pz);
        groupD[g] = curD > 1e4 ? pd : sminPoly(curD, pd, kLocal);
      }
      d = groupD[0];
      // Exact sharp CSG union across independent limb islands (zero cross-limb metaball webbing)
      for (let g = 1; g < groupD.length; g++) {
        const dg = groupD[g];
        if (dg < d) d = dg;
      }
    }

    for (let i = 0; i < this.subPrims.length; i++) {
      const s = this.subPrims[i];
      if (
        px < s.minX ||
        px > s.maxX ||
        py < s.minY ||
        py > s.maxY ||
        pz < s.minZ ||
        pz > s.maxZ
      ) {
        continue;
      }
      const { d: sd } = evalPrimitiveDist(s, px, py, pz);
      d = smaxPoly(d, -sd, baseK * s.blendScale);
    }

    return d;
  }

  public evaluateNormal(px: number, py: number, pz: number, eps: number): [number, number, number] {
    const gx = this.evaluate(px + eps, py, pz) - this.evaluate(px - eps, py, pz);
    const gy = this.evaluate(px, py + eps, pz) - this.evaluate(px, py - eps, pz);
    const gz = this.evaluate(px, py, pz + eps) - this.evaluate(px, py, pz - eps);
    const len = Math.sqrt(gx * gx + gy * gy + gz * gz);
    if (len < 1e-8) return [0, 1, 0];
    return [gx / len, gy / len, gz / len];
  }

  /**
   * Evaluates shading normal for a specific SDF island. Right around an anatomical joint socket
   * (shoulder or hip anchor), smoothly blends the lighting normal with the core+limb smooth-union
   * gradient so the joint looks sculpted and seamless while keeping zero topological webbing
   * anywhere in the armpit, mid-arm, crotch, or inner thighs.
   */
  public evaluateGroupNormal(
    px: number,
    py: number,
    pz: number,
    eps: number,
    groupId: number
  ): [number, number, number] {
    const gx = this.evaluateGroup(px + eps, py, pz, groupId) - this.evaluateGroup(px - eps, py, pz, groupId);
    const gy = this.evaluateGroup(px, py + eps, pz, groupId) - this.evaluateGroup(px, py - eps, pz, groupId);
    const gz = this.evaluateGroup(px, py, pz + eps, groupId) - this.evaluateGroup(px, py, pz - eps, groupId);
    const len = Math.sqrt(gx * gx + gy * gy + gz * gz);
    const nx0 = len < 1e-8 ? 0 : gx / len;
    const ny0 = len < 1e-8 ? 1 : gy / len;
    const nz0 = len < 1e-8 ? 0 : gz / len;

    if (!this.hasSdfGroups) return [nx0, ny0, nz0];

    const socketBlendStart = Math.max(0.008, this.blendK * 0.16);
    const socketBlendEnd = Math.max(0.032, this.blendK * 0.62);

    const minSocketDistFor = (limbG: number): number => {
      const sPrims = this.socketPrimsByGroup[limbG];
      if (!sPrims || sPrims.length === 0) return 99;
      let best = 99;
      for (let i = 0; i < sPrims.length; i++) {
        const sp = sPrims[i];
        if (
          px < sp.minX ||
          px > sp.maxX ||
          py < sp.minY ||
          py > sp.maxY ||
          pz < sp.minZ ||
          pz > sp.maxZ
        ) {
          continue;
        }
        const d = evalPrimitiveDist(sp, px, py, pz).d;
        if (d < best) best = d;
      }
      return best;
    };

    let partnerLimbG = -1;
    let bestSocketD = 99;
    if (groupId > 0) {
      bestSocketD = minSocketDistFor(groupId);
      if (bestSocketD < socketBlendEnd) partnerLimbG = groupId;
    } else {
      for (let g = 1; g <= this.maxSdfGroup; g++) {
        const d = minSocketDistFor(g);
        if (d < bestSocketD) {
          bestSocketD = d;
          partnerLimbG = g;
        }
      }
      if (bestSocketD >= socketBlendEnd) partnerLimbG = -1;
    }

    if (partnerLimbG <= 0) return [nx0, ny0, nz0];

    const wSocket = 1 - THREE.MathUtils.smoothstep(bestSocketD, socketBlendStart, socketBlendEnd);
    if (wSocket <= 0.01) return [nx0, ny0, nz0];

    const kJoint = Math.max(0.016, this.blendK * 0.42);
    const evalJoint = (x: number, y: number, z: number) =>
      sminPoly(this.evaluateGroup(x, y, z, 0), this.evaluateGroup(x, y, z, partnerLimbG), kJoint);

    const jx = evalJoint(px + eps, py, pz) - evalJoint(px - eps, py, pz);
    const jy = evalJoint(px, py + eps, pz) - evalJoint(px, py - eps, pz);
    const jz = evalJoint(px, py, pz + eps) - evalJoint(px, py, pz - eps);
    const jLen = Math.sqrt(jx * jx + jy * jy + jz * jz);
    if (jLen < 1e-8) return [nx0, ny0, nz0];

    const bx = nx0 + (jx / jLen - nx0) * wSocket;
    const by = ny0 + (jy / jLen - ny0) * wSocket;
    const bz = nz0 + (jz / jLen - nz0) * wSocket;
    const bLen = Math.sqrt(bx * bx + by * by + bz * bz);
    if (bLen < 1e-8) return [nx0, ny0, nz0];
    return [bx / bLen, by / bLen, bz / bLen];
  }

  /**
   * Computes smoothly blended vertex color AND top-4 bone weights from nearby primitives,
   * and optionally computes per-part glow weights + segment seam zone/gap for editor overlays.
   * When `forcedSdfGroup >= 0`, locks anatomical ownership to that island so closely-spaced
   * limbs can never steal weights/colors from each other even when touching.
   */
  public evaluateColorAndWeights(
    px: number,
    py: number,
    pz: number,
    boneCount: number,
    outPartWeights?: Uint8Array,
    outPartOffset = 0,
    forcedSdfGroup = -1
  ): {
    color: [number, number, number];
    skinIndices: [number, number, number, number];
    skinWeights: [number, number, number, number];
    seamZone: number;
    seamGap: number;
  } {
    const adds = this.addPrims;
    const sharpnessColor = 1 / Math.max(0.02, this.blendK * 0.55);
    const sharpnessSkin = 1 / Math.max(0.035, this.blendK * 0.9 + 0.035);
    const lockOwnerGroup = this.hasSkinGroups && forcedSdfGroup >= 0;

    let minD = 1e6;
    let winnerSkinGroup = lockOwnerGroup ? forcedSdfGroup : 0;
    let winnerPartIdx = 0;
    let winnerIsBridgeSocket = false;
    let winnerR = 0.045;
    const dists: number[] = new Array(adds.length);
    const ts: number[] = new Array(adds.length);

    const partMinD = this._partMinD;
    const seamMinD = this._seamMinD;
    const slotCount = this.seamZoneBySlot.length;
    if (outPartWeights) {
      partMinD.fill(99);
      seamMinD.fill(99);
    }
    const bridgeMinD = this._bridgeMinD;
    if (this.hasSkinGroups) {
      bridgeMinD.fill(99);
    }

    for (let i = 0; i < adds.length; i++) {
      const p = adds[i];
      const dx = px < p.minX ? p.minX - px : px > p.maxX ? px - p.maxX : 0;
      const dy = py < p.minY ? p.minY - py : py > p.maxY ? py - p.maxY : 0;
      const dz = pz < p.minZ ? p.minZ - pz : pz > p.maxZ ? pz - p.maxZ : 0;
      if (dx * dx + dy * dy + dz * dz > 0.65) {
        dists[i] = 99;
        ts[i] = 0.5;
        continue;
      }
      const res = evalPrimitiveDist(p, px, py, pz);
      dists[i] = res.d;
      ts[i] = res.t;
      if (!lockOwnerGroup || p.skinGroup === winnerSkinGroup) {
        if (res.d < minD) {
          minD = res.d;
          if (!lockOwnerGroup) winnerSkinGroup = p.skinGroup;
          winnerPartIdx = p.partIdx;
          winnerIsBridgeSocket = p.skinJointBridgeGroup > 0;
          const wt = res.t;
          winnerR =
            wt < 0.5
              ? p.startR + (p.midR - p.startR) * (wt * 2)
              : p.midR + (p.endR - p.midR) * ((wt - 0.5) * 2);
        }
      }
      if (this.hasSkinGroups && p.skinJointBridgeGroup > 0 && res.d < bridgeMinD[p.skinJointBridgeGroup]) {
        bridgeMinD[p.skinJointBridgeGroup] = res.d;
      }
      if (outPartWeights && (!lockOwnerGroup || p.skinGroup === winnerSkinGroup)) {
        if (p.partIdx >= 0 && res.d < partMinD[p.partIdx]) {
          partMinD[p.partIdx] = res.d;
        }
        if (p.seamSlot >= 0 && res.d < seamMinD[p.seamSlot]) {
          seamMinD[p.seamSlot] = res.d;
        }
      }
    }

    let cWeightSum = 0;
    let rAcc = 0;
    let gAcc = 0;
    let bAcc = 0;

    // Accumulate bone influences in a small flat array (characters typically have 18-32 bones)
    const boneAcc = new Float32Array(Math.max(1, boneCount));
    const bridgeStart = Math.min(0.012, Math.max(0.004, this.blendK * 0.15));
    const bridgeEnd = Math.min(0.028, Math.max(0.015, this.blendK * 0.36));

    let bestCoreBridgeGroup = -1;
    let bestCoreBridgeD = 99;
    let secondCoreBridgeD = 99;
    if (this.hasSkinGroups) {
      for (let g = 1; g < bridgeMinD.length; g++) {
        const bgd = bridgeMinD[g];
        if (bgd < bestCoreBridgeD) {
          secondCoreBridgeD = bestCoreBridgeD;
          bestCoreBridgeD = bgd;
          bestCoreBridgeGroup = g;
        } else if (bgd < secondCoreBridgeD) {
          secondCoreBridgeD = bgd;
        }
      }
    }

    for (let i = 0; i < adds.length; i++) {
      const di = dists[i];
      if (di > 50) continue;
      const p = adds[i];

      // Strict anatomical skin/color group isolation:
      // Arms (1..4) and Legs (5..8) never leak weights/colors onto each other or across armpit/crotch;
      // cross-group skinning is gated strictly to each limb's own joint socket, never overlapping torso/hips.
      let colorGate = 1.0;
      let skinGate = 1.0;
      if (this.hasSkinGroups) {
        const pg = p.skinGroup;
        const wg = winnerSkinGroup;
        if (pg === wg) {
          // On core body (wg === 0), prevent Left & Right joint sockets from leaking across the midline
          // or onto the opposite side / lower crotch pelvis.
          if (wg === 0 && p.skinJointBridgeGroup > 0) {
            const bpg = p.skinJointBridgeGroup;
            if (bpg !== bestCoreBridgeGroup) {
              colorGate = 0;
              skinGate = 0;
            } else {
              const bd = bridgeMinD[bpg];
              const prox = bd < 50 ? 1 - THREE.MathUtils.smoothstep(bd, bridgeStart, bridgeEnd) : 0;
              const midlineSep = THREE.MathUtils.clamp((secondCoreBridgeD - bd) / 0.018, 0, 1);
              colorGate = prox;
              skinGate = prox * midlineSep;
            }
          }
        } else if (this.coreBridgePartSet) {
          // Generalized creature/animal island bridging: every limb island (pg >= 1) isolates cleanly
          // from other limbs while bridging smoothly into its own chest/torso/hips socket.
          if (wg === 0 && pg >= 1) {
            if (
              p.skinJointBridgeGroup === 0 &&
              pg === bestCoreBridgeGroup &&
              (this.coreBridgePartSet.has(winnerPartIdx) || winnerIsBridgeSocket)
            ) {
              const bd = bridgeMinD[pg];
              const prox = bd < 50 ? 1 - THREE.MathUtils.smoothstep(bd, bridgeStart, bridgeEnd) : 0;
              const midlineSep = THREE.MathUtils.clamp((secondCoreBridgeD - bd) / 0.018, 0, 1);
              colorGate = prox;
              skinGate = prox * midlineSep;
            } else {
              colorGate = 0;
              skinGate = 0;
            }
          } else if (wg >= 1 && pg === 0) {
            const bd = bridgeMinD[wg];
            const prox = bd < 50 ? 1 - THREE.MathUtils.smoothstep(bd, bridgeStart, bridgeEnd) : 0;
            colorGate =
              p.skinJointBridgeGroup === wg || this.coreBridgePartSet.has(p.partIdx) ? prox : 0;
            skinGate = p.skinJointBridgeGroup === wg ? prox * 0.55 : 0;
          } else {
            colorGate = 0;
            skinGate = 0;
          }
        } else {
          const pIsArm = pg >= 1 && pg <= 4;
          const wIsArm = wg >= 1 && wg <= 4;
          const pIsLeg = pg >= 5;
          const wIsLeg = wg >= 5;

          if (wg === 0 && pIsArm) {
            if (
              p.skinJointBridgeGroup === 0 &&
              pg === bestCoreBridgeGroup &&
              (winnerPartIdx === 5 || winnerIsBridgeSocket)
            ) {
              const bd = bridgeMinD[pg];
              const prox = bd < 50 ? 1 - THREE.MathUtils.smoothstep(bd, bridgeStart, bridgeEnd) : 0;
              const midlineSep = THREE.MathUtils.clamp((secondCoreBridgeD - bd) / 0.018, 0, 1);
              colorGate = prox;
              skinGate = prox * midlineSep;
            } else {
              colorGate = 0;
              skinGate = 0;
            }
          } else if (wIsArm && pg === 0) {
            const bd = bridgeMinD[wg];
            const prox = bd < 50 ? 1 - THREE.MathUtils.smoothstep(bd, bridgeStart, bridgeEnd) : 0;
            colorGate = p.skinJointBridgeGroup === wg || p.partIdx === 5 ? prox : 0;
            skinGate = p.skinJointBridgeGroup === wg ? prox * 0.55 : 0;
          } else if (wg === 0 && pIsLeg) {
            if (
              p.skinJointBridgeGroup === 0 &&
              pg === bestCoreBridgeGroup &&
              (winnerPartIdx === 7 || winnerIsBridgeSocket)
            ) {
              const bd = bridgeMinD[pg];
              const prox = bd < 50 ? 1 - THREE.MathUtils.smoothstep(bd, bridgeStart, bridgeEnd) : 0;
              const midlineSep = THREE.MathUtils.clamp((secondCoreBridgeD - bd) / 0.018, 0, 1);
              colorGate = prox;
              skinGate = prox * midlineSep;
            } else {
              colorGate = 0;
              skinGate = 0;
            }
          } else if (wIsLeg && pg === 0) {
            const bd = bridgeMinD[wg];
            const prox = bd < 50 ? 1 - THREE.MathUtils.smoothstep(bd, bridgeStart, bridgeEnd) : 0;
            colorGate = p.skinJointBridgeGroup === wg || p.partIdx === 7 ? prox : 0;
            skinGate = p.skinJointBridgeGroup === wg ? prox * 0.55 : 0;
          } else {
            // Disallow all limb-to-limb leakage (leftLeg <-> rightLeg, arm <-> leg, leftArm <-> rightArm)
            colorGate = 0;
            skinGate = 0;
          }
        }
      }
      if (colorGate <= 1e-4 && skinGate <= 1e-4) continue;

      const delta = Math.max(0, di - minD);

      if (colorGate > 1e-4) {
        const cw = Math.exp(-delta * sharpnessColor / Math.max(0.35, p.blendScale)) * colorGate;
        if (cw > 1e-4) {
          rAcc += p.r * cw;
          gAcc += p.g * cw;
          bAcc += p.b * cw;
          cWeightSum += cw;
        }
      }

      if (skinGate > 1e-4) {
        const isIntraLimb =
          this.hasSkinGroups && winnerSkinGroup > 0 && p.skinGroup === winnerSkinGroup;
        const skinDelta =
          this.hasSkinGroups && p.skinGroup === 0 && winnerSkinGroup > 0
            ? Math.max(0.008, di - minD)
            : delta;
        let sw: number;
        if (isIntraLimb) {
          // Recover true linear axial distance |s| from the shared joint plane via |s| = sqrt(d*(d + 2R)).
          // Raw SDF delta is quadratic (~s^2 / 2R) near a capsule endcap, which stalls weights at 50/50
          // across the joint and creates two sharp kinks above/below the bend. Evaluating smoothstep(-H, +H, s)
          // in true axial distance places peak smooth curvature right at the joint pivot while landing with
          // zero slope (C1 tangent continuity) into the rigid bicep/forearm shafts and wrist sleeve.
          const pt = ts[i];
          const primR =
            pt < 0.5
              ? p.startR + (p.midR - p.startR) * (pt * 2)
              : p.midR + (p.endR - p.midR) * ((pt - 0.5) * 2);
          const jointR = Math.max(0.022, 0.5 * (winnerR + primR));
          // Half-band ~1.25 * R is the exact sweet spot for DQS: wide enough for a round, smooth outer elbow/knee
          // while preventing the inner bicep/forearm from dipping downward (s*sin(phi)) into a radical drop-off.
          const halfBand = Math.min(0.088, Math.max(0.036, jointR * 1.25));
          const axialS = skinDelta > 0 ? Math.sqrt(skinDelta * (skinDelta + 2 * jointR)) : 0;
          if (axialS >= halfBand) {
            sw = 0;
          } else {
            const v = 0.5 * (1 - axialS / halfBand);
            const alpha = v * v * (3 - 2 * v);
            sw = (alpha / Math.max(1e-4, 1 - alpha)) * skinGate;
          }
        } else {
          sw = Math.exp(-skinDelta * sharpnessSkin) * skinGate;
        }
        if (sw > 1e-4) {
          const bA = Math.min(boneCount - 1, Math.max(0, p.boneA));
          const bB = Math.min(boneCount - 1, Math.max(0, p.boneB));
          if (p.boneLerp > 0 && bA !== bB) {
            // Inside limb chains (skinGroup > 0), keep the rigid shaft pure and only ramp
            // toward the distal bone right next to the joint instead of smearing from t = 0.
            const rawT = p.skinGroup > 0 ? THREE.MathUtils.smoothstep(ts[i], 0.72, 1.0) : ts[i];
            const lerpFrac = THREE.MathUtils.clamp(rawT * p.boneLerp, 0, 1);
            boneAcc[bA] += sw * (1 - lerpFrac);
            boneAcc[bB] += sw * lerpFrac;
          } else {
            boneAcc[bA] += sw;
          }
        }
      }
    }

    // Surface colorOnly paint primitives (e.g. contour-following hourglass belly-to-mouth patch or crisp muzzle pad)
    const paints = this.paintPrims;
    if (paints.length > 0 && cWeightSum > 1e-6) {
      let paintD = 1e6;
      let paintR = 0;
      let paintG = 0;
      let paintB = 0;
      let bestPaintD = 1e6;
      let bestSeamSlot = -1;
      let bestFeather = 0;
      let blendSum = 0;
      let blendCount = 0;

      for (let i = 0; i < paints.length; i++) {
        const pt = paints[i];
        const dx = px < pt.minX ? pt.minX - px : px > pt.maxX ? px - pt.maxX : 0;
        const dy = py < pt.minY ? pt.minY - py : py > pt.maxY ? py - pt.maxY : 0;
        const dz = pz < pt.minZ ? pt.minZ - pz : pz > pt.maxZ ? pz - pt.maxZ : 0;
        if (dx * dx + dy * dy + dz * dz > 0.35) continue;

        const res = evalPrimitiveDist(pt, px, py, pz);
        let primD = res.d;
        if (pt.paintClipMaxY < 1e5) {
          const effClipY = pt.paintClipMaxY + (pz - pt.paintClipRefZ) * pt.paintClipSlopeZ;
          primD = smaxPoly(primD, py - effClipY, 0.012);
        }
        const kPaint =
          pt.paintFeather > 0
            ? Math.min(0.008, pt.paintFeather * 1.4)
            : Math.max(0.012, this.blendK * pt.blendScale);
        paintD = paintD > 1e4 ? primD : sminPoly(paintD, primD, kPaint);
        blendSum += pt.blendScale;
        blendCount++;
        if (primD < bestPaintD) {
          bestPaintD = primD;
          paintR = pt.r;
          paintG = pt.g;
          paintB = pt.b;
          bestSeamSlot = pt.seamSlot;
          bestFeather = pt.paintFeather;
        }
      }

      if (paintD < 1e4) {
        const avgBlend = blendCount > 0 ? blendSum / blendCount : 0.4;
        const feather =
          bestFeather > 0 ? bestFeather : Math.max(0.01, this.blendK * avgBlend * 0.42);
        const innerFeather = bestFeather > 0 ? -Math.min(0.002, bestFeather * 0.4) : -0.002;
        if (paintD < feather) {
          const alpha = 1 - THREE.MathUtils.smoothstep(paintD, innerFeather, feather);
          if (alpha > 1e-3) {
            const baseR = rAcc / cWeightSum;
            const baseG = gAcc / cWeightSum;
            const baseB = bAcc / cWeightSum;
            rAcc = (baseR + (paintR - baseR) * alpha) * cWeightSum;
            gAcc = (baseG + (paintG - baseG) * alpha) * cWeightSum;
            bAcc = (baseB + (paintB - baseB) * alpha) * cWeightSum;
            if (outPartWeights && alpha > 0.42 && bestSeamSlot >= 0 && -0.04 < seamMinD[bestSeamSlot]) {
              seamMinD[bestSeamSlot] = -0.04;
            }
          }
        }
      }
    }

    // Carved cavities (e.g. inner ear cup, nostril hollows, eye sockets) contribute color & seam zone
    const subs = this.subPrims;
    for (let i = 0; i < subs.length; i++) {
      const s = subs[i];
      if (s.seamSlot < 0 && s.r === 0 && s.g === 0 && s.b === 0) continue;
      const dx = px < s.minX ? s.minX - px : px > s.maxX ? px - s.maxX : 0;
      const dy = py < s.minY ? s.minY - py : py > s.maxY ? py - s.maxY : 0;
      const dz = pz < s.minZ ? s.minZ - pz : pz > s.maxZ ? pz - s.maxZ : 0;
      if (dx * dx + dy * dy + dz * dz > 0.65) continue;

      const res = evalPrimitiveDist(s, px, py, pz);
      // res.d <= 0 inside the carved cavity, near 0 on the carved wall
      const outsideDist = Math.max(0, res.d);
      const carveReach = Math.max(0.014, s.blendScale * 0.055);
      if (outsideDist < carveReach) {
        if (s.r !== 0 || s.g !== 0 || s.b !== 0) {
          const cw = Math.exp(-outsideDist / Math.max(0.006, s.blendScale * 0.024)) * 5.5 * Math.max(0.2, cWeightSum);
          if (cw > 1e-4) {
            rAcc += s.r * cw;
            gAcc += s.g * cw;
            bAcc += s.b * cw;
            cWeightSum += cw;
          }
        }
        // Negative bias ensures carved inner-ear/cavity seamZone wins over the outer primitive's negative interior distance
        if (outPartWeights && s.seamSlot >= 0) {
          const effCarveD = outsideDist - 0.035;
          if (effCarveD < seamMinD[s.seamSlot]) {
            seamMinD[s.seamSlot] = effCarveD;
          }
        }
      }
    }

    const color: [number, number, number] =
      cWeightSum > 1e-6
        ? [rAcc / cWeightSum, gAcc / cWeightSum, bAcc / cWeightSum]
        : [0.85, 0.78, 0.72];

    // Pick top 4 bone weights
    const topIdx: [number, number, number, number] = [0, 0, 0, 0];
    const topW: [number, number, number, number] = [0, 0, 0, 0];

    for (let b = 0; b < boneCount; b++) {
      const w = boneAcc[b];
      if (w <= topW[3]) continue;
      if (w > topW[0]) {
        topW[3] = topW[2]; topIdx[3] = topIdx[2];
        topW[2] = topW[1]; topIdx[2] = topIdx[1];
        topW[1] = topW[0]; topIdx[1] = topIdx[0];
        topW[0] = w; topIdx[0] = b;
      } else if (w > topW[1]) {
        topW[3] = topW[2]; topIdx[3] = topIdx[2];
        topW[2] = topW[1]; topIdx[2] = topIdx[1];
        topW[1] = w; topIdx[1] = b;
      } else if (w > topW[2]) {
        topW[3] = topW[2]; topIdx[3] = topIdx[2];
        topW[2] = w; topIdx[2] = b;
      } else {
        topW[3] = w; topIdx[3] = b;
      }
    }

    const totalW = topW[0] + topW[1] + topW[2] + topW[3];
    if (totalW > 1e-6) {
      topW[0] /= totalW;
      topW[1] /= totalW;
      topW[2] /= totalW;
      topW[3] /= totalW;
    } else {
      topW[0] = 1;
    }

    let seamZone = -1;
    let seamGap = 0;
    if (outPartWeights) {
      const partCount = CHARACTER_PART_KEYS.length;
      const sharpPart = 1 / Math.max(0.011, this.blendK * 0.24);
      // Closest non-cranial part distance prevents headCrown/headJaw from spilling onto neck or muzzle
      let nonHeadMinD = 99;
      for (let k = 3; k < partCount; k++) {
        if (partMinD[k] < nonHeadMinD) nonHeadMinD = partMinD[k];
      }

      for (let k = 0; k < partCount; k++) {
        const pd = partMinD[k];
        if (pd > 20) {
          outPartWeights[outPartOffset + k] = 0;
          continue;
        }
        let w = 0;
        if (k === 1 || k === 2) {
          // headCrown & headJaw: glow even when slightly recessed inside the main skull
          const rawGap = Math.max(0, pd - 0.012);
          const otherDelta = Math.max(0, pd - nonHeadMinD);
          w = Math.exp(-rawGap / 0.018) * Math.exp(-otherDelta / 0.015);
        } else {
          const delta = Math.max(0, pd - minD);
          w = Math.exp(-delta * sharpPart);
        }
        outPartWeights[outPartOffset + k] = Math.min(255, Math.max(0, Math.round(w * 255)));
      }

      // Find best & second-best distinct seam zones (bias headCrown/headJaw slightly so subtle chin/brow seams appear)
      let bestSlot = -1;
      let bestEffD = 99;
      let secondEffD = 99;
      for (let s = 0; s < slotCount; s++) {
        let sd = seamMinD[s];
        if (sd > 20) continue;
        // Clamp interior add-primitive distances to >= -0.012 so carved cavity sub-primitives (-0.035) cleanly claim their recess zone
        if (this.seamZoneBySlot[s] !== 89 && sd < -0.012) {
          sd = -0.012;
        }
        const sPart = this.seamPartIdxBySlot[s];
        if ((sPart === 1 || sPart === 2) && sd < 0.025) {
          sd -= 0.016;
        }
        if (sd < bestEffD) {
          secondEffD = bestEffD;
          bestEffD = sd;
          bestSlot = s;
        } else if (sd < secondEffD) {
          secondEffD = sd;
        }
      }
      if (bestSlot >= 0) {
        seamZone = this.seamZoneBySlot[bestSlot];
        seamGap = secondEffD < 20 ? Math.max(0, secondEffD - bestEffD) : 0.25;
      }
    }

    return { color, skinIndices: topIdx, skinWeights: topW, seamZone, seamGap };
  }

  /**
   * Projects a point onto the SDF zero-isosurface by marching along its gradient/ray
   * so surface-mounted details (eyes, eyebrows, whiskers) sit flush against any sculpted head.
   */
  public projectPointToSurface(
    origin: THREE.Vector3,
    outwardDir: THREE.Vector3,
    maxSteps = 20
  ): { point: THREE.Vector3; normal: THREE.Vector3 } {
    const dir = outwardDir.clone().normalize();
    const p = origin.clone();
    // Walk toward SDF d == 0 along dir when well-aligned, falling back to negative gradient near silhouettes
    for (let i = 0; i < maxSteps; i++) {
      const d = this.evaluate(p.x, p.y, p.z);
      if (Math.abs(d) < 0.0012) break;
      const g = this.evaluateNormal(p.x, p.y, p.z, 0.005);
      const gradVec = new THREE.Vector3(g[0], g[1], g[2]);
      const align = gradVec.dot(dir);
      if (align > 0.35) {
        const step = THREE.MathUtils.clamp((-d / align) * 0.65, -0.14, 0.14);
        p.addScaledVector(dir, step);
      } else {
        const step = THREE.MathUtils.clamp(-d * 0.68, -0.14, 0.14);
        p.addScaledVector(gradVec, step);
      }
    }
    const nArr = this.evaluateNormal(p.x, p.y, p.z, 0.006);
    return {
      point: p,
      normal: new THREE.Vector3(nArr[0], nArr[1], nArr[2]).normalize(),
    };
  }

  /**
   * Traces strictly forward (+outwardDir) starting inside the skull/body SDF until the FIRST
   * surface zero-crossing (d >= 0), then bisects to sub-millimeter precision.
   * Prevents cranial eyes and eyebrows from jumping across empty space onto a protruding muzzle tip.
   */
  public projectOutwardFromInterior(
    interiorOrigin: THREE.Vector3,
    outwardDir: THREE.Vector3,
    maxDist = 0.65
  ): { point: THREE.Vector3; normal: THREE.Vector3 } | null {
    const dir = outwardDir.clone().normalize();
    let d0 = this.evaluate(interiorOrigin.x, interiorOrigin.y, interiorOrigin.z);
    if (d0 >= 0) {
      return null;
    }

    let t = 0;
    let tPrev = 0;
    const probe = new THREE.Vector3();
    while (t < maxDist) {
      const step = Math.max(0.0035, Math.min(0.022, -d0 * 0.72));
      tPrev = t;
      t += step;
      probe.copy(interiorOrigin).addScaledVector(dir, t);
      const d = this.evaluate(probe.x, probe.y, probe.z);
      if (d >= 0) {
        let lo = tPrev;
        let hi = t;
        for (let b = 0; b < 9; b++) {
          const mid = (lo + hi) * 0.5;
          probe.copy(interiorOrigin).addScaledVector(dir, mid);
          if (this.evaluate(probe.x, probe.y, probe.z) < 0) lo = mid;
          else hi = mid;
        }
        const finalPt = interiorOrigin.clone().addScaledVector(dir, (lo + hi) * 0.5);
        const nArr = this.evaluateNormal(finalPt.x, finalPt.y, finalPt.z, 0.006);
        return {
          point: finalPt,
          normal: new THREE.Vector3(nArr[0], nArr[1], nArr[2]).normalize(),
        };
      }
      d0 = d;
    }
    return null;
  }
}

/**
 * Polygonizes an SdfFieldEvaluator into a watertight, smoothly-shaded, vertex-colored,
 * skin-weighted THREE.BufferGeometry using edge-indexed Marching Cubes.
 */
export function polygonizeSdfToGeometry(
  evaluator: SdfFieldEvaluator,
  boneCount: number,
  targetResolution: number,
  includePartMasks = false
): SdfMarchingCubesResult {
  const bounds = evaluator.bounds.clone();
  if (bounds.isEmpty()) {
    bounds.set(new THREE.Vector3(-0.5, 0, -0.5), new THREE.Vector3(0.5, 1.5, 0.5));
  }
  // Mirror-symmetric X bounds & odd nx guarantee exact left/right symmetry on ears, limbs & face
  const maxAbsX = Math.max(Math.abs(bounds.min.x), Math.abs(bounds.max.x), 0.25);
  bounds.min.x = -maxAbsX;
  bounds.max.x = maxAbsX;

  const size = new THREE.Vector3();
  bounds.getSize(size);
  const maxDim = Math.max(0.25, size.x, size.y, size.z);
  const res = THREE.MathUtils.clamp(Math.round(targetResolution), 18, 84);

  // Uniform cubic voxel size preserves exact proportions without distortion
  const pad = maxDim * 0.08 + 0.05;
  bounds.expandByScalar(pad);
  bounds.getSize(size);
  const maxSpan = Math.max(size.x, size.y, size.z);
  const cellSize = maxSpan / res;

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const skinIndices: number[] = [];
  const skinWeights: number[] = [];
  const indices: number[] = [];
  const partWeightsList: number[] | null = includePartMasks ? [] : null;
  const seamZonesList: number[] | null = includePartMasks ? [] : null;
  const seamGapsList: number[] | null = includePartMasks ? [] : null;
  const scratchPartW = includePartMasks ? new Uint8Array(CHARACTER_PART_KEYS.length) : undefined;

  const gradEps = Math.max(0.004, cellSize * 0.45);
  const tmpColor = new THREE.Color();
  const cellVerts = new Int32Array(12);

  /**
   * Runs Marching Cubes over a single voxel box for either the whole field (groupId = -1)
   * or an isolated anatomical SDF island (groupId >= 0) so close limbs never bridge topologically.
   */
  const runMarchingCubesPass = (
    originX: number,
    originY: number,
    originZ: number,
    nx: number,
    ny: number,
    nz: number,
    groupId: number,
    passCellSize = cellSize
  ) => {
    const passGradEps = Math.max(0.0035, passCellSize * 0.45);
    const strideY = nx;
    const strideZ = nx * ny;
    const totalVoxels = nx * ny * nz;
    const field = new Float32Array(totalVoxels);

    for (let z = 0; z < nz; z++) {
      const wz = originZ + z * passCellSize;
      const zOff = z * strideZ;
      for (let y = 0; y < ny; y++) {
        const wy = originY + y * passCellSize;
        const yOff = zOff + y * strideY;
        for (let x = 0; x < nx; x++) {
          const wx = originX + x * passCellSize;
          field[yOff + x] =
            groupId >= 0
              ? evaluator.evaluateGroup(wx, wy, wz, groupId)
              : evaluator.evaluate(wx, wy, wz);
        }
      }
    }

    // Fresh per-pass edge deduplication map ensures distinct islands never share vertices
    const edgeVertexMap = new Map<number, number>();
    const getOrCreateEdgeVertex = (
      axis: 0 | 1 | 2,
      ix: number,
      iy: number,
      iz: number,
      d0: number,
      d1: number
    ): number => {
      const baseIdx = iz * strideZ + iy * strideY + ix;
      const key = axis * 16_777_216 + baseIdx;
      const existing = edgeVertexMap.get(key);
      if (existing !== undefined) return existing;

      const denom = d1 - d0;
      const mu = Math.abs(denom) > 1e-7 ? THREE.MathUtils.clamp(-d0 / denom, 0, 1) : 0.5;

      const px = originX + (ix + (axis === 0 ? mu : 0)) * passCellSize;
      const py = originY + (iy + (axis === 1 ? mu : 0)) * passCellSize;
      const pz = originZ + (iz + (axis === 2 ? mu : 0)) * passCellSize;

      const [nxv, nyv, nzv] =
        groupId >= 0
          ? evaluator.evaluateGroupNormal(px, py, pz, passGradEps, groupId)
          : evaluator.evaluateNormal(px, py, pz, passGradEps);
      const {
        color,
        skinIndices: si,
        skinWeights: sw,
        seamZone,
        seamGap,
      } = evaluator.evaluateColorAndWeights(
        px,
        py,
        pz,
        boneCount,
        scratchPartW,
        0,
        groupId
      );

      const vIdx = positions.length / 3;
      positions.push(px, py, pz);
      normals.push(nxv, nyv, nzv);

      // Seamless symmetric UV projection (no back seam jump; smooth pole blend on crowns/shoulders)
      const radialXZ = Math.hypot(px, pz);
      const uAz = Math.abs(Math.atan2(px, pz)) / Math.PI;
      const uPlanar = 0.5 + THREE.MathUtils.clamp(px * 1.8, -0.5, 0.5);
      const poleBlend = THREE.MathUtils.smoothstep(radialXZ, 0.015, 0.08);
      const u = THREE.MathUtils.lerp(uPlanar, uAz, poleBlend);
      const v = (py - bounds.min.y) * 1.35 + (1 - poleBlend) * Math.abs(pz) * 0.6;
      uvs.push(u, v);

      // Store linear RGB for MeshStandardMaterial vertexColors
      tmpColor.setRGB(color[0], color[1], color[2], THREE.SRGBColorSpace);
      colors.push(tmpColor.r, tmpColor.g, tmpColor.b);

      skinIndices.push(si[0], si[1], si[2], si[3]);
      skinWeights.push(sw[0], sw[1], sw[2], sw[3]);

      if (partWeightsList && scratchPartW && seamZonesList && seamGapsList) {
        for (let k = 0; k < scratchPartW.length; k++) {
          partWeightsList.push(scratchPartW[k]);
        }
        seamZonesList.push(seamZone);
        seamGapsList.push(seamGap);
      }

      edgeVertexMap.set(key, vIdx);
      return vIdx;
    };

    for (let z = 0; z < nz - 1; z++) {
      const zOff = z * strideZ;
      for (let y = 0; y < ny - 1; y++) {
        const yOff = zOff + y * strideY;
        for (let x = 0; x < nx - 1; x++) {
          const q = yOff + x;
          const q1 = q + 1;
          const qy = q + strideY;
          const q1y = q1 + strideY;
          const qz = q + strideZ;
          const q1z = q1 + strideZ;
          const qyz = qy + strideZ;
          const q1yz = q1y + strideZ;

          const f0 = field[q];
          const f1 = field[q1];
          const f2 = field[qy];
          const f3 = field[q1y];
          const f4 = field[qz];
          const f5 = field[q1z];
          const f6 = field[qyz];
          const f7 = field[q1yz];

          let cubeindex = 0;
          if (f0 > 0) cubeindex |= 1;
          if (f1 > 0) cubeindex |= 2;
          if (f3 > 0) cubeindex |= 4;
          if (f2 > 0) cubeindex |= 8;
          if (f4 > 0) cubeindex |= 16;
          if (f5 > 0) cubeindex |= 32;
          if (f7 > 0) cubeindex |= 64;
          if (f6 > 0) cubeindex |= 128;

          const bits = edgeTable[cubeindex];
          if (bits === 0) continue;

          if (bits & 1) cellVerts[0] = getOrCreateEdgeVertex(0, x, y, z, f0, f1);
          if (bits & 2) cellVerts[1] = getOrCreateEdgeVertex(1, x + 1, y, z, f1, f3);
          if (bits & 4) cellVerts[2] = getOrCreateEdgeVertex(0, x, y + 1, z, f2, f3);
          if (bits & 8) cellVerts[3] = getOrCreateEdgeVertex(1, x, y, z, f0, f2);

          if (bits & 16) cellVerts[4] = getOrCreateEdgeVertex(0, x, y, z + 1, f4, f5);
          if (bits & 32) cellVerts[5] = getOrCreateEdgeVertex(1, x + 1, y, z + 1, f5, f7);
          if (bits & 64) cellVerts[6] = getOrCreateEdgeVertex(0, x, y + 1, z + 1, f6, f7);
          if (bits & 128) cellVerts[7] = getOrCreateEdgeVertex(1, x, y, z + 1, f4, f6);

          if (bits & 256) cellVerts[8] = getOrCreateEdgeVertex(2, x, y, z, f0, f4);
          if (bits & 512) cellVerts[9] = getOrCreateEdgeVertex(2, x + 1, y, z, f1, f5);
          if (bits & 1024) cellVerts[10] = getOrCreateEdgeVertex(2, x + 1, y + 1, z, f3, f7);
          if (bits & 2048) cellVerts[11] = getOrCreateEdgeVertex(2, x, y + 1, z, f2, f6);

          const row = cubeindex << 4;
          for (let i = 0; triTable[row + i] !== -1; i += 3) {
            const i0 = cellVerts[triTable[row + i]];
            const i1 = cellVerts[triTable[row + i + 1]];
            const i2 = cellVerts[triTable[row + i + 2]];
            if (i0 !== i1 && i1 !== i2 && i0 !== i2) {
              indices.push(i0, i1, i2);
            }
          }
        }
      }
    }
  };

  if (!evaluator.hasSdfGroups) {
    let nx = Math.max(9, Math.ceil(size.x / cellSize) + 2);
    if (nx % 2 === 0) nx += 1;
    const ny = Math.max(8, Math.ceil(size.y / cellSize) + 2);
    const nz = Math.max(8, Math.ceil(size.z / cellSize) + 2);
    const originX = -((nx - 1) * 0.5) * cellSize;
    const originY = bounds.min.y - cellSize * 0.5;
    const originZ = bounds.min.z - cellSize * 0.5;
    runMarchingCubesPass(originX, originY, originZ, nx, ny, nz, -1);
  } else {
    // Polygonize each articulated anatomical island (core body, left/right arms, left/right legs)
    // on its own tight lattice-aligned box so close limbs NEVER form webbing blobs across gaps.
    const limbPad = cellSize * 2.2 + 0.035;
    for (let g = 0; g <= evaluator.maxSdfGroup; g++) {
      if (!evaluator.hasGroupPrimitives(g)) continue;
      const gb = evaluator.groupBounds[g];
      if (!gb || gb.isEmpty()) continue;

      if (g === 0) {
        const gMaxX = Math.max(Math.abs(gb.min.x), Math.abs(gb.max.x), 0.15) + limbPad;
        let nx = Math.max(9, Math.ceil((gMaxX * 2) / cellSize) + 2);
        if (nx % 2 === 0) nx += 1;
        const iyMin = Math.floor((gb.min.y - limbPad) / cellSize);
        const iyMax = Math.ceil((gb.max.y + limbPad) / cellSize);
        const izMin = Math.floor((gb.min.z - limbPad) / cellSize);
        const izMax = Math.ceil((gb.max.z + limbPad) / cellSize);
        const ny = Math.max(6, iyMax - iyMin + 1);
        const nz = Math.max(6, izMax - izMin + 1);
        runMarchingCubesPass(
          -((nx - 1) * 0.5) * cellSize,
          iyMin * cellSize,
          izMin * cellSize,
          nx,
          ny,
          nz,
          0
        );
      } else {
        // Refine isolated limb islands (arms & legs) for smooth elbow/knee bend contours and clean wrists
        // while snapping bounds to global 0-centered lattice so left/right limb pairs stay 100% mirror-symmetric
        const limbCellSize = Math.min(cellSize, Math.max(0.0125, cellSize * 0.36));
        const finePad = limbCellSize * 2.4 + 0.035;
        const ixMin = Math.floor((gb.min.x - finePad) / limbCellSize);
        const ixMax = Math.ceil((gb.max.x + finePad) / limbCellSize);
        const iyMin = Math.floor((gb.min.y - finePad) / limbCellSize);
        const iyMax = Math.ceil((gb.max.y + finePad) / limbCellSize);
        const izMin = Math.floor((gb.min.z - finePad) / limbCellSize);
        const izMax = Math.ceil((gb.max.z + finePad) / limbCellSize);
        const nx = Math.max(5, ixMax - ixMin + 1);
        const ny = Math.max(5, iyMax - iyMin + 1);
        const nz = Math.max(5, izMax - izMin + 1);
        const limbVertStart = positions.length / 3;
        const limbIdxStart = indices.length;
        runMarchingCubesPass(
          ixMin * limbCellSize,
          iyMin * limbCellSize,
          izMin * limbCellSize,
          nx,
          ny,
          nz,
          g,
          limbCellSize
        );
        const limbVertEnd = positions.length / 3;
        const limbIdxEnd = indices.length;
        if (limbVertEnd - limbVertStart > 8 && limbIdxEnd > limbIdxStart) {
          smoothLimbIslandSkinWeights(
            skinIndices,
            skinWeights,
            indices,
            limbVertStart,
            limbVertEnd,
            limbIdxStart,
            limbIdxEnd,
            boneCount,
            2
          );
        }
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geometry.setIndex(indices);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  return {
    geometry,
    vertexCount: positions.length / 3,
    triangleCount: indices.length / 3,
    bounds: geometry.boundingBox ? geometry.boundingBox.clone() : bounds,
    partWeights: partWeightsList ? new Uint8Array(partWeightsList) : undefined,
    seamZones: seamZonesList ? new Int16Array(seamZonesList) : undefined,
    seamGaps: seamGapsList ? new Float32Array(seamGapsList) : undefined,
  };
}

export interface HeadRefineOptions {
  headBoneIndex: number;
  neckBoneIndex: number;
  minY: number;
  frontMinY: number;
  frontMinZ: number;
  passes: number;
  snapBaseVertices?: boolean;
}

/**
 * Conformally subdivides the head/face/muzzle region (1->4 interior, 1->2/1->3 border, zero T-junctions)
 * and projects vertices directly onto the exact analytic SDF d=0 isosurface. Gives ultra-smooth
 * face/muzzle resolution even at interactive drag grid sizes without slowing down body/limb voxels.
 */
export function refineHeadRegionOnSdf(
  result: SdfMarchingCubesResult,
  evaluator: SdfFieldEvaluator,
  boneCount: number,
  options: HeadRefineOptions
): void {
  const geo = result.geometry;
  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute | undefined;
  const normAttr = geo.getAttribute('normal') as THREE.BufferAttribute | undefined;
  const uvAttr = geo.getAttribute('uv') as THREE.BufferAttribute | undefined;
  const colAttr = geo.getAttribute('color') as THREE.BufferAttribute | undefined;
  const skinIdxAttr = geo.getAttribute('skinIndex') as THREE.BufferAttribute | undefined;
  const skinWtAttr = geo.getAttribute('skinWeight') as THREE.BufferAttribute | undefined;
  const indexAttr = geo.getIndex();
  if (!posAttr || !normAttr || !uvAttr || !colAttr || !skinIdxAttr || !skinWtAttr || !indexAttr) {
    return;
  }

  const passes = Math.max(0, Math.min(2, Math.round(options.passes)));
  if (passes === 0) return;

  const positions = Array.from(posAttr.array as Float32Array);
  const normals = Array.from(normAttr.array as Float32Array);
  const uvs = Array.from(uvAttr.array as Float32Array);
  const colors = Array.from(colAttr.array as Float32Array);
  const skinIndices = Array.from(skinIdxAttr.array as Uint16Array);
  const skinWeights = Array.from(skinWtAttr.array as Float32Array);
  let tris: number[] = Array.from(indexAttr.array as ArrayLike<number>);
  const partWeights = result.partWeights ? Array.from(result.partWeights) : null;
  const seamZones = result.seamZones ? Array.from(result.seamZones) : null;
  const seamGaps = result.seamGaps ? Array.from(result.seamGaps) : null;
  const hasPartMasks = Boolean(partWeights && seamZones && seamGaps);
  const pCount = CHARACTER_PART_KEYS.length;
  const scratchPartW = hasPartMasks ? new Uint8Array(pCount) : undefined;
  const tmpColor = new THREE.Color();
  const minBoundY = result.bounds.min.y;
  const gradEps = 0.0032;

  const snapAndSampleAt = (
    px0: number,
    py0: number,
    pz0: number,
    maxSnapDist: number,
    targetIdx: number
  ) => {
    let px = px0;
    let py = py0;
    let pz = pz0;
    let totalMoveSq = 0;
    for (let s = 0; s < 3; s++) {
      const d = evaluator.evaluateGroup(px, py, pz, 0);
      if (Math.abs(d) < 0.00035) break;
      const [gnx, gny, gnz] = evaluator.evaluateGroupNormal(px, py, pz, gradEps, 0);
      const step = THREE.MathUtils.clamp(-d * 0.85, -maxSnapDist, maxSnapDist);
      const dx = gnx * step;
      const dy = gny * step;
      const dz = gnz * step;
      const nextMoveSq =
        (px + dx - px0) * (px + dx - px0) +
        (py + dy - py0) * (py + dy - py0) +
        (pz + dz - pz0) * (pz + dz - pz0);
      if (nextMoveSq > maxSnapDist * maxSnapDist) break;
      px += dx;
      py += dy;
      pz += dz;
      totalMoveSq = nextMoveSq;
    }
    void totalMoveSq;

    const [nxv, nyv, nzv] = evaluator.evaluateGroupNormal(px, py, pz, gradEps, 0);
    const {
      color,
      skinIndices: si,
      skinWeights: sw,
      seamZone,
      seamGap,
    } = evaluator.evaluateColorAndWeights(px, py, pz, boneCount, scratchPartW, 0, 0);

    const p3 = targetIdx * 3;
    const p2 = targetIdx * 2;
    const p4 = targetIdx * 4;
    positions[p3] = px;
    positions[p3 + 1] = py;
    positions[p3 + 2] = pz;
    normals[p3] = nxv;
    normals[p3 + 1] = nyv;
    normals[p3 + 2] = nzv;

    const radialXZ = Math.hypot(px, pz);
    const uAz = Math.abs(Math.atan2(px, pz)) / Math.PI;
    const uPlanar = 0.5 + THREE.MathUtils.clamp(px * 1.8, -0.5, 0.5);
    const poleBlend = THREE.MathUtils.smoothstep(radialXZ, 0.015, 0.08);
    uvs[p2] = THREE.MathUtils.lerp(uPlanar, uAz, poleBlend);
    uvs[p2 + 1] = (py - minBoundY) * 1.35 + (1 - poleBlend) * Math.abs(pz) * 0.6;

    tmpColor.setRGB(color[0], color[1], color[2], THREE.SRGBColorSpace);
    colors[p3] = tmpColor.r;
    colors[p3 + 1] = tmpColor.g;
    colors[p3 + 2] = tmpColor.b;

    skinIndices[p4] = si[0];
    skinIndices[p4 + 1] = si[1];
    skinIndices[p4 + 2] = si[2];
    skinIndices[p4 + 3] = si[3];
    skinWeights[p4] = sw[0];
    skinWeights[p4 + 1] = sw[1];
    skinWeights[p4 + 2] = sw[2];
    skinWeights[p4 + 3] = sw[3];

    if (partWeights && scratchPartW && seamZones && seamGaps) {
      const pp = targetIdx * pCount;
      for (let k = 0; k < pCount; k++) partWeights[pp + k] = scratchPartW[k];
      seamZones[targetIdx] = seamZone;
      seamGaps[targetIdx] = seamGap;
    }
  };

  const isHeadOrNeckVert = (vi: number): boolean => {
    const dom = skinIndices[vi * 4];
    return dom === options.headBoneIndex || dom === options.neckBoneIndex;
  };

  if (options.snapBaseVertices) {
    const vCnt = positions.length / 3;
    for (let vi = 0; vi < vCnt; vi++) {
      if (!isHeadOrNeckVert(vi)) continue;
      const p3 = vi * 3;
      if (positions[p3 + 1] < options.minY + 0.02) continue;
      snapAndSampleAt(positions[p3], positions[p3 + 1], positions[p3 + 2], 0.008, vi);
    }
  }

  for (let pass = 0; pass < passes; pass++) {
    const triCount = Math.floor(tris.length / 3);
    const triMarked = new Uint8Array(triCount);
    const edgeMid = new Map<string, number>();

    const isMarkedVertex = (vi: number): boolean => {
      if (!isHeadOrNeckVert(vi)) return false;
      const p3 = vi * 3;
      const py = positions[p3 + 1];
      if (pass === 0) return py >= options.minY;
      return py >= options.frontMinY && positions[p3 + 2] >= options.frontMinZ;
    };

    for (let t = 0; t < triCount; t++) {
      const i0 = tris[t * 3];
      const i1 = tris[t * 3 + 1];
      const i2 = tris[t * 3 + 2];
      if (isMarkedVertex(i0) || isMarkedVertex(i1) || isMarkedVertex(i2)) {
        triMarked[t] = 1;
      }
    }

    const markedEdges = new Set<string>();
    for (let t = 0; t < triCount; t++) {
      if (!triMarked[t]) continue;
      const a = tris[t * 3];
      const b = tris[t * 3 + 1];
      const c = tris[t * 3 + 2];
      markedEdges.add(a < b ? `${a}_${b}` : `${b}_${a}`);
      markedEdges.add(b < c ? `${b}_${c}` : `${c}_${b}`);
      markedEdges.add(c < a ? `${c}_${a}` : `${a}_${c}`);
    }
    if (markedEdges.size === 0) break;

    const getMidVertex = (a: number, b: number): number => {
      const lo = a < b ? a : b;
      const hi = a < b ? b : a;
      const key = `${lo}_${hi}`;
      const existing = edgeMid.get(key);
      if (existing !== undefined) return existing;
      const idx = positions.length / 3;
      const a3 = lo * 3;
      const b3 = hi * 3;
      const mx = (positions[a3] + positions[b3]) * 0.5;
      const my = (positions[a3 + 1] + positions[b3 + 1]) * 0.5;
      const mz = (positions[a3 + 2] + positions[b3 + 2]) * 0.5;
      positions.push(mx, my, mz);
      normals.push(0, 1, 0);
      uvs.push(0, 0);
      colors.push(0, 0, 0);
      skinIndices.push(0, 0, 0, 0);
      skinWeights.push(1, 0, 0, 0);
      if (partWeights && seamZones && seamGaps) {
        for (let k = 0; k < pCount; k++) partWeights.push(0);
        seamZones.push(-1);
        seamGaps.push(0);
      }
      snapAndSampleAt(mx, my, mz, pass === 0 ? 0.022 : 0.012, idx);
      edgeMid.set(key, idx);
      return idx;
    };

    const nextTris: number[] = [];
    for (let t = 0; t < triCount; t++) {
      const i0 = tris[t * 3];
      const i1 = tris[t * 3 + 1];
      const i2 = tris[t * 3 + 2];
      const e01 = markedEdges.has(i0 < i1 ? `${i0}_${i1}` : `${i1}_${i0}`);
      const e12 = markedEdges.has(i1 < i2 ? `${i1}_${i2}` : `${i2}_${i1}`);
      const e20 = markedEdges.has(i2 < i0 ? `${i2}_${i0}` : `${i0}_${i2}`);

      if (!e01 && !e12 && !e20) {
        nextTris.push(i0, i1, i2);
      } else if (e01 && e12 && e20) {
        const m01 = getMidVertex(i0, i1);
        const m12 = getMidVertex(i1, i2);
        const m20 = getMidVertex(i2, i0);
        nextTris.push(i0, m01, m20, m01, i1, m12, m20, m12, i2, m01, m12, m20);
      } else if ((e01 && e12) || (e12 && e20) || (e20 && e01)) {
        let a = i0;
        let b = i1;
        let c = i2;
        if (e01 && e12) {
          a = i1;
          b = i2;
          c = i0;
        } else if (e12 && e20) {
          a = i2;
          b = i0;
          c = i1;
        }
        const mab = getMidVertex(a, b);
        const mca = getMidVertex(c, a);
        nextTris.push(a, mab, mca, mab, b, c, mab, c, mca);
      } else {
        let a = i0;
        let b = i1;
        let c = i2;
        if (e12) {
          a = i1;
          b = i2;
          c = i0;
        } else if (e20) {
          a = i2;
          b = i0;
          c = i1;
        }
        const mab = getMidVertex(a, b);
        nextTris.push(a, mab, c, mab, b, c);
      }
    }
    tris = nextTris;
  }

  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geo.setIndex(tris);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();

  result.vertexCount = positions.length / 3;
  result.triangleCount = tris.length / 3;
  if (geo.boundingBox) result.bounds = geo.boundingBox.clone();
  if (partWeights && seamZones && seamGaps) {
    result.partWeights = new Uint8Array(partWeights);
    result.seamZones = new Int16Array(seamZones);
    result.seamGaps = new Float32Array(seamGaps);
  }
}

/**
 * Runs fast topological Laplacian smoothing on skin weights strictly within a single isolated limb island.
 * Smooths out discrete marching-cubes weight gradient steps across elbow/knee/wrist/ankle bends while
 * leaving pure single-bone mid-shafts untouched and changing rest-pose straight geometry by 0mm.
 */
function smoothLimbIslandSkinWeights(
  skinIndices: number[],
  skinWeights: number[],
  indices: number[],
  vertStart: number,
  vertEnd: number,
  idxStart: number,
  idxEnd: number,
  boneCount: number,
  passes: number
): void {
  const count = vertEnd - vertStart;
  if (count <= 0 || passes <= 0) return;

  // Build compact local 1-ring adjacency inside this limb island
  const adj: number[][] = Array.from({ length: count }, () => []);
  const addEdge = (u: number, v: number) => {
    const lu = u - vertStart;
    const lv = v - vertStart;
    if (lu < 0 || lu >= count || lv < 0 || lv >= count || lu === lv) return;
    if (!adj[lu].includes(lv)) adj[lu].push(lv);
    if (!adj[lv].includes(lu)) adj[lv].push(lu);
  };
  for (let i = idxStart; i < idxEnd; i += 3) {
    const a = indices[i];
    const b = indices[i + 1];
    const c = indices[i + 2];
    addEdge(a, b);
    addEdge(b, c);
    addEdge(c, a);
  }

  // Only sparse bones actually referenced inside this limb island need dense columns (typically 2-5 bones!)
  const boneToLocal = new Int16Array(Math.max(1, boneCount)).fill(-1);
  const localToBone: number[] = [];
  for (let lv = 0; lv < count; lv++) {
    const base = (vertStart + lv) * 4;
    for (let k = 0; k < 4; k++) {
      const w = skinWeights[base + k];
      if (w <= 1e-5) continue;
      const bi = skinIndices[base + k];
      if (bi >= 0 && bi < boneToLocal.length && boneToLocal[bi] === -1) {
        boneToLocal[bi] = localToBone.length;
        localToBone.push(bi);
      }
    }
  }
  const B = localToBone.length;
  if (B <= 1) return;

  let cur = new Float32Array(count * B);
  let next = new Float32Array(count * B);
  for (let lv = 0; lv < count; lv++) {
    const base = (vertStart + lv) * 4;
    const row = lv * B;
    for (let k = 0; k < 4; k++) {
      const w = skinWeights[base + k];
      if (w <= 1e-5) continue;
      const lb = boneToLocal[skinIndices[base + k]];
      if (lb >= 0) cur[row + lb] += w;
    }
  }

  const lambda = 0.45;
  for (let pass = 0; pass < passes; pass++) {
    for (let lv = 0; lv < count; lv++) {
      const nbrs = adj[lv];
      const row = lv * B;
      const nLen = nbrs.length;
      if (nLen === 0) {
        for (let b = 0; b < B; b++) next[row + b] = cur[row + b];
        continue;
      }
      const invN = 1 / nLen;
      let sum = 0;
      for (let b = 0; b < B; b++) {
        let avg = 0;
        for (let j = 0; j < nLen; j++) avg += cur[nbrs[j] * B + b];
        avg *= invN;
        const val = cur[row + b] * (1 - lambda) + avg * lambda;
        next[row + b] = val;
        sum += val;
      }
      if (sum > 1e-6) {
        const invSum = 1 / sum;
        for (let b = 0; b < B; b++) next[row + b] *= invSum;
      }
    }
    const swap = cur;
    cur = next;
    next = swap;
  }

  // Write top-4 weights back per vertex
  const topI = [0, 0, 0, 0];
  const topW = [0, 0, 0, 0];
  for (let lv = 0; lv < count; lv++) {
    const row = lv * B;
    topI[0] = topI[1] = topI[2] = topI[3] = localToBone[0];
    topW[0] = topW[1] = topW[2] = topW[3] = 0;
    for (let b = 0; b < B; b++) {
      const w = cur[row + b];
      if (w <= 1e-5) continue;
      const boneIdx = localToBone[b];
      for (let s = 0; s < 4; s++) {
        if (w > topW[s]) {
          for (let sh = 3; sh > s; sh--) {
            topW[sh] = topW[sh - 1];
            topI[sh] = topI[sh - 1];
          }
          topW[s] = w;
          topI[s] = boneIdx;
          break;
        }
      }
    }
    const wSum = topW[0] + topW[1] + topW[2] + topW[3];
    const base = (vertStart + lv) * 4;
    if (wSum > 1e-6) {
      const inv = 1 / wSum;
      for (let s = 0; s < 4; s++) {
        skinIndices[base + s] = topI[s];
        skinWeights[base + s] = topW[s] * inv;
      }
    }
  }
}


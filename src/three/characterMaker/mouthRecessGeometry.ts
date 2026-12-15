import * as THREE from 'three';
import type { CharacterMouthRecessConfig } from '../../types/maker';
import {
  CHARACTER_PART_KEYS,
  type SdfFieldEvaluator,
  type SdfMarchingCubesResult,
} from '../world/sdfMarchingCubes';

export const MOUTH_CAVITY_SEAM_ZONE = 95;

export const MOUTH_MORPH_TARGET_NAMES = [
  'mouthClose',
  'mouthOpenAh',
  'mouthRoundOo',
  'mouthWideEe',
  'mouthSmile',
  'mouthSnarl',
  'mouthUpperCurve',
  'mouthScale',
] as const;

export type MouthMorphTargetName = (typeof MOUTH_MORPH_TARGET_NAMES)[number];

export interface MouthMorphMetrics {
  halfWidth: number;
  dropHeight: number;
  openTravel: number;
  closeTravel: number;
  safeDepth: number;
  vCorner: number;
  effSmile?: number;
  roundness?: number;
  wrapRadius?: number;
  upperVerticalCurve?: number;
  lowerVerticalCurve?: number;
}

export interface MouthRecessBuildParams {
  mcResult: SdfMarchingCubesResult;
  evaluator: SdfFieldEvaluator;
  config: CharacterMouthRecessConfig;
  boneCount: number;
  headBoneIndex: number;
  excludedLimbBones: Set<number>;
  mouthAnchorY: number;
  mouthAnchorZ: number;
  tipSkinPad: number;
  interiorFallback: THREE.Vector3;
  deformHeadPoint?: (worldPt: THREE.Vector3) => THREE.Vector3;
}

export interface MouthRecessFrame {
  centerWorld: THREE.Vector3;
  axisU: THREE.Vector3;
  axisV: THREE.Vector3;
  axisN: THREE.Vector3;
  halfWidth: number;
  dropHeight: number;
  vCorner: number;
  effSmile: number;
  roundness: number;
  safeDepth: number;
  sharpDrop: number;
  wrapRadius?: number;
}

interface Vec2 {
  x: number;
  y: number;
}

interface LipLoopData {
  pts: Vec2[];
  outNormals: Vec2[];
  smoothNormals: Vec2[];
  center: Vec2;
  vCorner: number;
  effSmile: number;
  roundness: number;
}

function buildSmilingSemiCircleLoop(cfg: CharacterMouthRecessConfig): LipLoopData {
  const halfW = THREE.MathUtils.clamp(cfg.width, 0.015, 0.14);
  const dropH = THREE.MathUtils.clamp(cfg.height, 0.008, 0.1);
  const roundness = THREE.MathUtils.clamp(cfg.roundness, 1.25, 3.2);
  const smileCurve = THREE.MathUtils.clamp(cfg.smileCurve, -0.025, 0.032);
  const cornerSharp = THREE.MathUtils.clamp(cfg.cornerSharpness, 0.05, 1.0);

  // Place corners slightly above v=0 so the visual center of the D-shape lands cleanly on mouthAnchor
  const vCorner = 0.4 * dropH;
  const maxSafeSmile = Math.max(0.001, dropH - 0.003);
  const effSmile = Math.min(smileCurve, maxSafeSmile * 0.72);

  const evalTopV = (t: number): number => {
    const absT = Math.min(1, Math.abs(t));
    return vCorner - effSmile * (1 - absT * absT);
  };

  const evalBotV = (t: number): number => {
    const absT = Math.min(1, Math.abs(t));
    const drop = dropH * Math.pow(Math.max(0, 1 - Math.pow(absT, roundness)), 1 / roundness);
    return vCorner - drop;
  };

  // Sample CCW perimeter: Left corner (-W, vCorner) -> Bottom semi-circle -> Right corner (+W, vCorner) -> Top smiling curve
  const rawPts: Vec2[] = [];
  const botSteps = 40;
  for (let i = 0; i <= botSteps; i++) {
    const theta = Math.PI + (i / botSteps) * Math.PI; // PI -> 2*PI
    const t = Math.cos(theta); // -1 -> +1
    const u = t * halfW;
    const v = Math.min(evalTopV(t) - 0.0005, evalBotV(t));
    rawPts.push({ x: u, y: i === 0 || i === botSteps ? vCorner : v });
  }

  const topSteps = 28;
  for (let i = 1; i < topSteps; i++) {
    // cos(alpha) concentrates extra points near corners for crisp silhouettes
    const alpha = (i / topSteps) * Math.PI; // 0 -> PI
    const t = Math.cos(alpha); // +1 -> -1
    const u = t * halfW;
    const v = Math.max(evalBotV(t) + 0.0016, evalTopV(t));
    rawPts.push({ x: u, y: v });
  }

  // Insert small tangent-preserving corner bevel arcs around the 2 corners so outer rings never pinch/fold
  const cornerRadius = Math.max(0.0006, (1 - cornerSharp) * Math.min(halfW, dropH) * 0.24);
  const leftIdx = 0;
  const rightIdx = botSteps;
  const cornerIndices = new Set<number>([leftIdx, rightIdx]);
  const refinedPts: Vec2[] = [];
  const nRaw = rawPts.length;

  for (let i = 0; i < nRaw; i++) {
    const curr = rawPts[i];
    if (!cornerIndices.has(i)) {
      refinedPts.push(curr);
      continue;
    }
    const prev = rawPts[(i - 1 + nRaw) % nRaw];
    const next = rawPts[(i + 1) % nRaw];
    const dPrev = Math.hypot(curr.x - prev.x, curr.y - prev.y);
    const dNext = Math.hypot(next.x - curr.x, next.y - curr.y);
    const backLen = Math.min(dPrev * 0.45, cornerRadius);
    const fwdLen = Math.min(dNext * 0.45, cornerRadius);
    if (backLen < 1e-5 || fwdLen < 1e-5) {
      refinedPts.push(curr);
      continue;
    }
    const pIn = {
      x: curr.x + ((prev.x - curr.x) / dPrev) * backLen,
      y: curr.y + ((prev.y - curr.y) / dPrev) * backLen,
    };
    const pOut = {
      x: curr.x + ((next.x - curr.x) / dNext) * fwdLen,
      y: curr.y + ((next.y - curr.y) / dNext) * fwdLen,
    };
    const subCount = 3;
    for (let s = 0; s <= subCount; s++) {
      const f = s / subCount;
      const omt = 1 - f;
      refinedPts.push({
        x: omt * omt * pIn.x + 2 * omt * f * curr.x + f * f * pOut.x,
        y: omt * omt * pIn.y + 2 * omt * f * curr.y + f * f * pOut.y,
      });
    }
  }

  // Deduplicate ultra-close points while preserving strict CCW loop
  const pts: Vec2[] = [];
  for (let i = 0; i < refinedPts.length; i++) {
    const p = refinedPts[i];
    const prev = pts[pts.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > 1e-5) {
      pts.push(p);
    }
  }
  if (pts.length > 2 && Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) <= 1e-5) {
    pts.pop();
  }

  // Centroid inside cavity for outward radial fallback & back-pole placement
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < pts.length; i++) {
    cx += pts[i].x;
    cy += pts[i].y;
  }
  cx /= Math.max(1, pts.length);
  cy /= Math.max(1, pts.length);
  const center: Vec2 = { x: cx, y: cy };

  // Compute crisp outward 2D normals for CCW loop: edge tangent (tx, ty) -> right-hand outward normal (ty, -tx)
  const n = pts.length;
  const outNormals: Vec2[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const pPrev = pts[(i - 1 + n) % n];
    const pCurr = pts[i];
    const pNext = pts[(i + 1) % n];
    const e1x = pCurr.x - pPrev.x;
    const e1y = pCurr.y - pPrev.y;
    const e2x = pNext.x - pCurr.x;
    const e2y = pNext.y - pCurr.y;
    const l1 = Math.hypot(e1x, e1y) || 1;
    const l2 = Math.hypot(e2x, e2y) || 1;
    let nx = e1y / l1 + e2y / l2;
    let ny = -(e1x / l1) - e2x / l2;
    const nl = Math.hypot(nx, ny);
    if (nl < 1e-5) {
      const rx = pCurr.x - center.x;
      const ry = pCurr.y - center.y;
      const rl = Math.hypot(rx, ry) || 1;
      nx = rx / rl;
      ny = ry / rl;
    } else {
      nx /= nl;
      ny /= nl;
    }
    outNormals[i] = { x: nx, y: ny };
  }

  // Smooth radial normals for outer cheek stitch margin (prevents overlaps even on strong concave smile curves)
  let smoothNormals: Vec2[] = outNormals.map((v, i) => {
    const rx = pts[i].x - center.x;
    const ry = pts[i].y - center.y;
    const rl = Math.hypot(rx, ry) || 1;
    const bx = v.x * 0.65 + (rx / rl) * 0.35;
    const by = v.y * 0.65 + (ry / rl) * 0.35;
    const bl = Math.hypot(bx, by) || 1;
    return { x: bx / bl, y: by / bl };
  });
  for (let pass = 0; pass < 2; pass++) {
    const nextN: Vec2[] = new Array(n);
    for (let i = 0; i < n; i++) {
      const a = smoothNormals[(i - 1 + n) % n];
      const b = smoothNormals[i];
      const c = smoothNormals[(i + 1) % n];
      const sx = a.x * 0.25 + b.x * 0.5 + c.x * 0.25;
      const sy = a.y * 0.25 + b.y * 0.5 + c.y * 0.25;
      const sl = Math.hypot(sx, sy) || 1;
      nextN[i] = { x: sx / sl, y: sy / sl };
    }
    smoothNormals = nextN;
  }

  return {
    pts,
    outNormals,
    smoothNormals,
    center,
    vCorner,
    effSmile,
    roundness,
  };
}

/** Exact signed distance to closed CCW 2D polygon (<0 inside, >0 outside). */
function evalPolygonSDF(u: number, v: number, pts: Vec2[]): number {
  const n = pts.length;
  let minDistSq = Infinity;
  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const ax = pts[j].x;
    const ay = pts[j].y;
    const bx = pts[i].x;
    const by = pts[i].y;

    const ex = bx - ax;
    const ey = by - ay;
    const wx = u - ax;
    const wy = v - ay;
    const eLenSq = ex * ex + ey * ey;
    const t = eLenSq > 1e-12 ? THREE.MathUtils.clamp((wx * ex + wy * ey) / eLenSq, 0, 1) : 0;
    const dx = wx - ex * t;
    const dy = wy - ey * t;
    const dSq = dx * dx + dy * dy;
    if (dSq < minDistSq) minDistSq = dSq;

    if ((ay > v) !== (by > v)) {
      const xCross = ((bx - ax) * (v - ay)) / (by - ay) + ax;
      if (u < xCross) inside = !inside;
    }
  }
  const dist = Math.sqrt(minDistSq);
  return inside ? -dist : dist;
}

interface DynamicMeshBuffers {
  positions: number[];
  normals: number[];
  uvs: number[];
  colors: number[];
  skinIndices: number[];
  skinWeights: number[];
  partWeights: number[] | null;
  seamZones: number[] | null;
  seamGaps: number[] | null;
}

function appendInterpolatedVertex(
  buf: DynamicMeshBuffers,
  vA: number,
  vB: number,
  t: number
): number {
  const idx = buf.positions.length / 3;
  const a3 = vA * 3;
  const b3 = vB * 3;
  buf.positions.push(
    buf.positions[a3] + (buf.positions[b3] - buf.positions[a3]) * t,
    buf.positions[a3 + 1] + (buf.positions[b3 + 1] - buf.positions[a3 + 1]) * t,
    buf.positions[a3 + 2] + (buf.positions[b3 + 2] - buf.positions[a3 + 2]) * t
  );

  let nx = buf.normals[a3] + (buf.normals[b3] - buf.normals[a3]) * t;
  let ny = buf.normals[a3 + 1] + (buf.normals[b3 + 1] - buf.normals[a3 + 1]) * t;
  let nz = buf.normals[a3 + 2] + (buf.normals[b3 + 2] - buf.normals[a3 + 2]) * t;
  const nl = Math.hypot(nx, ny, nz) || 1;
  buf.normals.push(nx / nl, ny / nl, nz / nl);

  const a2 = vA * 2;
  const b2 = vB * 2;
  buf.uvs.push(
    buf.uvs[a2] + (buf.uvs[b2] - buf.uvs[a2]) * t,
    buf.uvs[a2 + 1] + (buf.uvs[b2 + 1] - buf.uvs[a2 + 1]) * t
  );

  buf.colors.push(
    buf.colors[a3] + (buf.colors[b3] - buf.colors[a3]) * t,
    buf.colors[a3 + 1] + (buf.colors[b3 + 1] - buf.colors[a3 + 1]) * t,
    buf.colors[a3 + 2] + (buf.colors[b3 + 2] - buf.colors[a3 + 2]) * t
  );

  // Pick dominant skin weights or blend accurately across top 4 bones
  const bones: number[] = [];
  const weights: number[] = [];
  const accum = (v: number, s: number) => {
    const base = v * 4;
    for (let k = 0; k < 4; k++) {
      const bi = buf.skinIndices[base + k];
      const bw = buf.skinWeights[base + k] * s;
      if (bw <= 1e-5) continue;
      const found = bones.indexOf(bi);
      if (found >= 0) weights[found] += bw;
      else {
        bones.push(bi);
        weights.push(bw);
      }
    }
  };
  accum(vA, 1 - t);
  accum(vB, t);
  const order = bones.map((_, i) => i).sort((a, b) => weights[b] - weights[a]);
  const sIdx = [0, 0, 0, 0];
  const sW = [0, 0, 0, 0];
  let wSum = 0;
  for (let k = 0; k < Math.min(4, order.length); k++) {
    const src = order[k];
    sIdx[k] = bones[src];
    sW[k] = weights[src];
    wSum += sW[k];
  }
  if (wSum > 1e-6) {
    for (let k = 0; k < 4; k++) sW[k] /= wSum;
  } else {
    sW[0] = 1;
  }
  buf.skinIndices.push(sIdx[0], sIdx[1], sIdx[2], sIdx[3]);
  buf.skinWeights.push(sW[0], sW[1], sW[2], sW[3]);

  if (buf.partWeights) {
    const pCount = CHARACTER_PART_KEYS.length;
    const pa = vA * pCount;
    const pb = vB * pCount;
    for (let k = 0; k < pCount; k++) {
      buf.partWeights.push(Math.round(buf.partWeights[pa + k] + (buf.partWeights[pb + k] - buf.partWeights[pa + k]) * t));
    }
  }
  if (buf.seamZones && buf.seamGaps) {
    buf.seamZones.push(t < 0.5 ? buf.seamZones[vA] : buf.seamZones[vB]);
    buf.seamGaps.push(buf.seamGaps[vA] + (buf.seamGaps[vB] - buf.seamGaps[vA]) * t);
  }
  return idx;
}

/**
 * Cuts a crisp, hollowed-out smiling semi-circle 3D mouth cavity into `mcResult.geometry`,
 * replacing Coarse Marching Cubes skin inside the aperture with a high-resolution, watertight
 * parametric mouth lip bevel + oral pocket ready for Stage 2 3D teeth/tongue & Stage 3 morphs.
 */
export function applyMouthRecessToGeometry(params: MouthRecessBuildParams): MouthRecessFrame | null {
  const {
    mcResult,
    evaluator,
    config,
    boneCount,
    headBoneIndex,
    excludedLimbBones,
    mouthAnchorY,
    mouthAnchorZ,
    tipSkinPad,
    interiorFallback,
    deformHeadPoint,
  } = params;

  if (!config.enabled) return null;

  const geo = mcResult.geometry;
  const posAttr = geo.attributes.position as THREE.BufferAttribute | undefined;
  const normAttr = geo.attributes.normal as THREE.BufferAttribute | undefined;
  const uvAttr = geo.attributes.uv as THREE.BufferAttribute | undefined;
  const colAttr = geo.attributes.color as THREE.BufferAttribute | undefined;
  const skinIdxAttr = geo.attributes.skinIndex as THREE.BufferAttribute | undefined;
  const skinWtAttr = geo.attributes.skinWeight as THREE.BufferAttribute | undefined;
  const indexAttr = geo.index;
  if (!posAttr || !normAttr || !uvAttr || !colAttr || !skinIdxAttr || !skinWtAttr || !indexAttr) {
    return null;
  }

  // 1. Locate uncarved face/muzzle surface frame at mouth center
  const rayOrigin = new THREE.Vector3(config.offsetX, mouthAnchorY + config.offsetY, mouthAnchorZ + tipSkinPad);
  const baseDir = new THREE.Vector3(0, -0.06, 1).normalize();
  const surfHit = evaluator.projectPointToSurface(rayOrigin, baseDir, 26);

  const N = surfHit.normal.clone();
  // Gently keep mouth facing forward-down rather than straight at floor on rounded chins
  if (N.y < -0.52) {
    N.y = -0.52;
    N.z = Math.max(0.35, N.z);
    N.normalize();
  } else if (N.z < 0.25) {
    N.lerp(new THREE.Vector3(0, -0.05, 1), 0.35).normalize();
  }
  const U = new THREE.Vector3(1, 0, 0).addScaledVector(N, -N.x);
  if (U.lengthSq() < 1e-5) U.set(1, 0, 0);
  U.normalize();
  const V = new THREE.Vector3().crossVectors(N, U).normalize();

  const tiltRad = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(config.tiltDeg, -45, 45));
  if (Math.abs(tiltRad) > 1e-4) {
    N.applyAxisAngle(U, tiltRad).normalize();
    V.applyAxisAngle(U, tiltRad).normalize();
  }

  const sdfCenter = surfHit.point.clone().addScaledVector(N, config.offsetZ);
  const C = deformHeadPoint ? deformHeadPoint(sdfCenter.clone()) : sdfCenter.clone();

  // Pick a safe interior focus point inside head/muzzle for radial-converging SDF projection
  let interiorFocus = surfHit.point.clone().addScaledVector(N, -0.14);
  if (evaluator.evaluate(interiorFocus.x, interiorFocus.y, interiorFocus.z) >= -0.01) {
    interiorFocus = surfHit.point.clone().addScaledVector(N, -0.055);
    if (evaluator.evaluate(interiorFocus.x, interiorFocus.y, interiorFocus.z) >= -0.005) {
      interiorFocus = interiorFallback.clone();
    }
  }

  // Build 2D lip contour & outer cheek margins
  const loop = buildSmilingSemiCircleLoop(config);
  const K = loop.pts.length;
  const halfW = THREE.MathUtils.clamp(config.width, 0.015, 0.14);
  const dropH = THREE.MathUtils.clamp(config.height, 0.008, 0.1);
  const lipBevel = THREE.MathUtils.clamp(config.lipBevel, 0.0012, 0.014);
  const outerMargin = Math.max(0.012, lipBevel + 0.0085);
  const clipMargin = outerMargin + 0.0045;
  const sharpenRad = THREE.MathUtils.lerp(0.0034, 0.0006, THREE.MathUtils.clamp(config.edgeSharpness, 0.05, 1));

  const buf: DynamicMeshBuffers = {
    positions: Array.from(posAttr.array as Float32Array),
    normals: Array.from(normAttr.array as Float32Array),
    uvs: Array.from(uvAttr.array as Float32Array),
    colors: Array.from(colAttr.array as Float32Array),
    skinIndices: Array.from(skinIdxAttr.array as Uint16Array),
    skinWeights: Array.from(skinWtAttr.array as Float32Array),
    partWeights: mcResult.partWeights ? Array.from(mcResult.partWeights) : null,
    seamZones: mcResult.seamZones ? Array.from(mcResult.seamZones) : null,
    seamGaps: mcResult.seamGaps ? Array.from(mcResult.seamGaps) : null,
  };

  let tris: number[] = Array.from(indexAttr.array as ArrayLike<number>);

  const wrapR = THREE.MathUtils.clamp(config.sideWrapRadius ?? 0, 0, 0.14);
  const isWrapped = wrapR > 0.008;
  const wrapPivot = C.clone().addScaledVector(N, -wrapR);
  const tmpRDir = new THREE.Vector3();
  const tmpTDir = new THREE.Vector3();
  const evalWrappedFrameDirs = (uCoord: number, outR: THREE.Vector3, outT: THREE.Vector3): void => {
    if (!isWrapped) {
      outR.copy(N);
      outT.copy(U);
      return;
    }
    const theta = uCoord / wrapR;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    outR.set(
      U.x * sinT + N.x * cosT,
      U.y * sinT + N.y * cosT,
      U.z * sinT + N.z * cosT
    ).normalize();
    outT.set(
      U.x * cosT - N.x * sinT,
      U.y * cosT - N.y * sinT,
      U.z * cosT - N.z * sinT
    ).normalize();
  };

  // Helper converting vertex index to local mouth coords (u, v, nDist)
  const localUV = (vi: number): { u: number; v: number; nDist: number; theta: number; radXZ: number } => {
    const p3 = vi * 3;
    if (!isWrapped) {
      const dx = buf.positions[p3] - C.x;
      const dy = buf.positions[p3 + 1] - C.y;
      const dz = buf.positions[p3 + 2] - C.z;
      const u = dx * U.x + dy * U.y + dz * U.z;
      const v = dx * V.x + dy * V.y + dz * V.z;
      const nDist = dx * N.x + dy * N.y + dz * N.z;
      return { u, v, nDist, theta: 0, radXZ: Math.abs(nDist) };
    }
    const dx = buf.positions[p3] - wrapPivot.x;
    const dy = buf.positions[p3 + 1] - wrapPivot.y;
    const dz = buf.positions[p3 + 2] - wrapPivot.z;
    const dxU = dx * U.x + dy * U.y + dz * U.z;
    const dv = dx * V.x + dy * V.y + dz * V.z;
    const dzN = dx * N.x + dy * N.y + dz * N.z;
    const radXZ = Math.hypot(dxU, dzN);
    const theta = Math.atan2(dxU, dzN);
    return {
      u: theta * wrapR,
      v: dv,
      nDist: radXZ - wrapR,
      theta,
      radXZ,
    };
  };

  const refineBandR = clipMargin + 0.068;
  const maxBoxU = halfW + refineBandR + 0.03;
  const maxBoxV = dropH + refineBandR + 0.03;
  const maxWrapTheta = isWrapped ? Math.min(2.35, maxBoxU / wrapR + 0.18) : Math.PI;

  const isFrontMouthZoneVertex = (vi: number): boolean => {
    const domBone = buf.skinIndices[vi * 4];
    if (excludedLimbBones.has(domBone)) return false;
    const { u, v, nDist, theta, radXZ } = localUV(vi);
    if (isWrapped) {
      if (Math.abs(theta) > maxWrapTheta || radXZ < wrapR * 0.28) return false;
      if (nDist < -Math.max(0.05, wrapR * 0.78)) return false;
    } else if (nDist < -0.065) {
      return false;
    }
    return Math.abs(u) <= maxBoxU && Math.abs(v) <= maxBoxV;
  };

  // 2. Local conformal 1->4 / 1->2 edge subdivision inside mouth neighborhood so even low-res
  // draft MC grids (res=32) always contain multiple interior vertices cleanly inside clipMargin
  const edgeSplitMap = new Map<string, number>();
  const getOrCreateMidVertex = (a: number, b: number): number => {
    const lo = a < b ? a : b;
    const hi = a < b ? b : a;
    const key = `${lo}_${hi}`;
    const cached = edgeSplitMap.get(key);
    if (cached !== undefined) return cached;
    const mid = appendInterpolatedVertex(buf, lo, hi, 0.5);
    edgeSplitMap.set(key, mid);
    return mid;
  };

  const triCountInitial = Math.floor(tris.length / 3);
  const refinedTris: number[] = [];

  for (let t = 0; t < triCountInitial; t++) {
    const i0 = tris[t * 3];
    const i1 = tris[t * 3 + 1];
    const i2 = tris[t * 3 + 2];
    const f0 = isFrontMouthZoneVertex(i0);
    const f1 = isFrontMouthZoneVertex(i1);
    const f2 = isFrontMouthZoneVertex(i2);
    if (!f0 && !f1 && !f2) {
      refinedTris.push(i0, i1, i2);
      continue;
    }

    const uv0 = localUV(i0);
    const uv1 = localUV(i1);
    const uv2 = localUV(i2);
    const s0 = f0 && evalPolygonSDF(uv0.u, uv0.v, loop.pts) < refineBandR;
    const s1 = f1 && evalPolygonSDF(uv1.u, uv1.v, loop.pts) < refineBandR;
    const s2 = f2 && evalPolygonSDF(uv2.u, uv2.v, loop.pts) < refineBandR;

    const e01 = s0 || s1;
    const e12 = s1 || s2;
    const e20 = s2 || s0;

    if (!e01 && !e12 && !e20) {
      refinedTris.push(i0, i1, i2);
    } else if (e01 && e12 && e20) {
      const m01 = getOrCreateMidVertex(i0, i1);
      const m12 = getOrCreateMidVertex(i1, i2);
      const m20 = getOrCreateMidVertex(i2, i0);
      refinedTris.push(i0, m01, m20, m01, i1, m12, m20, m12, i2, m01, m12, m20);
    } else if ((e01 && e12) || (e12 && e20) || (e20 && e01)) {
      let a = i0;
      let b = i1;
      let c = i2;
      if (e01 && e20) {
        a = i0;
        b = i1;
        c = i2;
      } else if (e01 && e12) {
        a = i1;
        b = i2;
        c = i0;
      } else {
        a = i2;
        b = i0;
        c = i1;
      }
      const mab = getOrCreateMidVertex(a, b);
      const mca = getOrCreateMidVertex(c, a);
      refinedTris.push(a, mab, mca, mab, b, c, mab, c, mca);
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
      const mab = getOrCreateMidVertex(a, b);
      refinedTris.push(a, mab, c, mab, b, c);
    }
  }
  tris = refinedTris;

  // Record any pre-existing open edges on the base MC mesh (usually empty) so we only bridge our own cut
  const vCountPreClip = buf.positions.length / 3;
  const preStride = vCountPreClip + 16;
  const preEdges = new Set<number>();
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t];
    const b = tris[t + 1];
    const c = tris[t + 2];
    preEdges.add(a * preStride + b);
    preEdges.add(b * preStride + c);
    preEdges.add(c * preStride + a);
  }
  const preExistingOpen = new Set<number>();
  preEdges.forEach((key) => {
    const a = Math.floor(key / preStride);
    const b = key - a * preStride;
    if (!preEdges.has(b * preStride + a)) preExistingOpen.add(key);
  });

  // 3. Clip front-face triangles cleanly using a continuous per-vertex scalar phi3D = max(phi2D, backClip)
  // Using a pure per-vertex scalar guarantees 100% consistent split decisions across shared edges.
  const vertexPhi = new Float32Array(vCountPreClip);
  const backClipPlane = isWrapped ? -Math.min(0.068, Math.max(0.042, wrapR * 0.85)) : -0.068;
  for (let vi = 0; vi < vCountPreClip; vi++) {
    const domBone = buf.skinIndices[vi * 4];
    if (excludedLimbBones.has(domBone)) {
      vertexPhi[vi] = 10;
      continue;
    }
    const { u, v, nDist, theta, radXZ } = localUV(vi);
    if (
      (isWrapped && (Math.abs(theta) > maxWrapTheta + 0.1 || radXZ < wrapR * 0.24)) ||
      nDist < backClipPlane - 0.04 ||
      Math.abs(u) > maxBoxU + 0.04 ||
      Math.abs(v) > maxBoxV + 0.04
    ) {
      vertexPhi[vi] = 10;
      continue;
    }
    const phi2D = evalPolygonSDF(u, v, loop.pts) - clipMargin;
    const phiBack = backClipPlane - nDist; // positive when behind backClipPlane
    let phi = Math.max(phi2D, phiBack);
    if (Math.abs(phi) < 1e-4) {
      phi = phi >= 0 ? 1e-4 : -1e-4;
    }
    vertexPhi[vi] = phi;
  }

  const clipEdgeMap = new Map<string, number>();
  const getClipBoundaryVertex = (vOut: number, vIn: number): number => {
    const lo = vOut < vIn ? vOut : vIn;
    const hi = vOut < vIn ? vIn : vOut;
    const key = `${lo}_${hi}`;
    const cached = clipEdgeMap.get(key);
    if (cached !== undefined) return cached;
    const phiOut = vertexPhi[vOut];
    const phiIn = vertexPhi[vIn];
    const t = THREE.MathUtils.clamp(phiOut / (phiOut - phiIn), 0.02, 0.98);
    const nv = appendInterpolatedVertex(buf, vOut, vIn, t);
    clipEdgeMap.set(key, nv);
    return nv;
  };

  const keptTris: number[] = [];
  const triCountPreClip = Math.floor(tris.length / 3);
  for (let t = 0; t < triCountPreClip; t++) {
    const i0 = tris[t * 3];
    const i1 = tris[t * 3 + 1];
    const i2 = tris[t * 3 + 2];

    const s0 = vertexPhi[i0] > 0;
    const s1 = vertexPhi[i1] > 0;
    const s2 = vertexPhi[i2] > 0;
    const outCount = (s0 ? 1 : 0) + (s1 ? 1 : 0) + (s2 ? 1 : 0);

    if (outCount === 3) {
      keptTris.push(i0, i1, i2);
    } else if (outCount === 0) {
      // Strictly inside mouth aperture -> drop
    } else if (outCount === 1) {
      let a = i0;
      let b = i1;
      let c = i2;
      if (s1) {
        a = i1;
        b = i2;
        c = i0;
      } else if (s2) {
        a = i2;
        b = i0;
        c = i1;
      }
      const mab = getClipBoundaryVertex(a, b);
      const mac = getClipBoundaryVertex(a, c);
      keptTris.push(a, mab, mac);
    } else {
      let a = i0;
      let b = i1;
      let c = i2;
      if (!s0) {
        a = i1;
        b = i2;
        c = i0;
      } else if (!s1) {
        a = i2;
        b = i0;
        c = i1;
      }
      const mac = getClipBoundaryVertex(a, c);
      const mbc = getClipBoundaryVertex(b, c);
      keptTris.push(a, b, mbc, a, mbc, mac);
    }
  }

  // 4. Extract open boundary edge loop(s) created by our cut across ALL kept triangles
  const vStride = buf.positions.length / 3 + 16;
  const directedEdges = new Set<number>();
  const keptCount = Math.floor(keptTris.length / 3);
  for (let t = 0; t < keptCount; t++) {
    const a = keptTris[t * 3];
    const b = keptTris[t * 3 + 1];
    const c = keptTris[t * 3 + 2];
    directedEdges.add(a * vStride + b);
    directedEdges.add(b * vStride + c);
    directedEdges.add(c * vStride + a);
  }

  const nextEdgeByStart = new Map<number, number[]>();
  const boundaryEdgePairs: [number, number][] = [];
  directedEdges.forEach((key) => {
    const a = Math.floor(key / vStride);
    const b = key - a * vStride;
    if (!directedEdges.has(b * vStride + a)) {
      if (a < vCountPreClip && b < vCountPreClip && preExistingOpen.has(a * preStride + b)) {
        return;
      }
      // Clipped MC edge (a->b) traverses CW around the hole; reversing to (b->a) gives CCW!
      boundaryEdgePairs.push([b, a]);
      const list = nextEdgeByStart.get(b);
      if (list) list.push(a);
      else nextEdgeByStart.set(b, [a]);
    }
  });

  // Chain boundary edges into closed CCW loop(s) and select the main loop enclosing mouth center
  const usedHalfEdges = new Set<string>();
  const boundaryLoops: number[][] = [];
  for (const [startV, secondV] of boundaryEdgePairs) {
    const firstKey = `${startV}_${secondV}`;
    if (usedHalfEdges.has(firstKey)) continue;
    const chain: number[] = [startV];
    usedHalfEdges.add(firstKey);
    let curr = secondV;
    let prev = startV;
    let safety = 0;
    while (curr !== startV && safety++ < boundaryEdgePairs.length + 4) {
      chain.push(curr);
      const candidates = nextEdgeByStart.get(curr) ?? [];
      let picked = -1;
      let bestScore = -Infinity;
      const prevUV = localUV(prev);
      const currUV = localUV(curr);
      const inDx = currUV.u - prevUV.u;
      const inDy = currUV.v - prevUV.v;
      const inLen = Math.hypot(inDx, inDy) || 1;
      for (const nxt of candidates) {
        if (usedHalfEdges.has(`${curr}_${nxt}`)) continue;
        if (candidates.length === 1) {
          picked = nxt;
          break;
        }
        const nxtUV = localUV(nxt);
        const outDx = nxtUV.u - currUV.u;
        const outDy = nxtUV.v - currUV.v;
        const outLen = Math.hypot(outDx, outDy) || 1;
        // Prefer smoothest continuation along boundary CCW path
        const dotFwd = (inDx * outDx + inDy * outDy) / (inLen * outLen);
        if (dotFwd > bestScore) {
          bestScore = dotFwd;
          picked = nxt;
        }
      }
      if (picked < 0) break;
      usedHalfEdges.add(`${curr}_${picked}`);
      prev = curr;
      curr = picked;
    }
    if (curr === startV && chain.length >= 3) {
      boundaryLoops.push(chain);
    }
  }

  let outerCCW: number[] = [];
  if (boundaryLoops.length > 0) {
    let bestArea = -1;
    for (const lp of boundaryLoops) {
      let signedArea2 = 0;
      for (let i = 0; i < lp.length; i++) {
        const p0 = localUV(lp[i]);
        const p1 = localUV(lp[(i + 1) % lp.length]);
        signedArea2 += p0.u * p1.v - p1.u * p0.v;
      }
      const score = signedArea2 > 0 ? signedArea2 : Math.abs(signedArea2) * 0.25;
      if (score > bestArea) {
        bestArea = score;
        outerCCW = signedArea2 >= 0 ? lp : lp.slice().reverse();
      }
    }
  }

  if (outerCCW.length < 3) {
    // Nothing was clipped (e.g. invalid mouth bounds) — restore unclipped geometry safely
    return null;
  }

  // 5. Project each mouth perimeter ray onto exact uncarved SDF face & measure safe cavity depth
  const pCount = CHARACTER_PART_KEYS.length;
  const scratchPartW = buf.partWeights ? new Uint8Array(pCount) : undefined;
  const rayStart = new THREE.Vector3();
  const rayVec = new THREE.Vector3();
  const qSample = new THREE.Vector3();

  interface ProjectedSkinSample {
    pos: THREE.Vector3;
    sdfNormal: THREE.Vector3;
    color: THREE.Color;
    skinIndices: [number, number, number, number];
    skinWeights: [number, number, number, number];
    partW: Uint8Array | null;
  }

  const sdfWrapPivot = sdfCenter.clone().addScaledVector(N, -wrapR);
  const projectUVOnSkin = (u: number, v: number): ProjectedSkinSample => {
    let maxDist: number;
    if (isWrapped) {
      evalWrappedFrameDirs(u, tmpRDir, tmpTDir);
      const axisPt = rayVec.copy(sdfWrapPivot).addScaledVector(V, v);
      rayStart.copy(axisPt).addScaledVector(tmpRDir, wrapR + 0.095);
      const targetPt = axisPt.clone().addScaledVector(tmpRDir, Math.max(0.006, wrapR * 0.14));
      rayVec.copy(targetPt).sub(rayStart);
      maxDist = Math.max(0.11, rayVec.length());
      rayVec.normalize();
    } else {
      rayStart
        .copy(sdfCenter)
        .addScaledVector(U, u * 1.04)
        .addScaledVector(V, v * 1.04)
        .addScaledVector(N, 0.11);
      const targetPt = rayVec
        .copy(sdfCenter)
        .addScaledVector(U, u * 0.86)
        .addScaledVector(V, v * 0.86)
        .addScaledVector(N, -0.14);
      targetPt.lerp(interiorFocus, 0.12);
      rayVec.sub(rayStart);
      maxDist = Math.max(0.16, rayVec.length());
      rayVec.normalize();
    }

    let hitPos: THREE.Vector3 | null = null;
    let prevT = 0;
    let prevD = evaluator.evaluate(rayStart.x, rayStart.y, rayStart.z);
    const step = isWrapped ? 0.0035 : 0.004;
    for (let t = step; t <= maxDist; t += step) {
      qSample.copy(rayStart).addScaledVector(rayVec, t);
      const d = evaluator.evaluate(qSample.x, qSample.y, qSample.z);
      if (prevD > 0 && d <= 0) {
        let lo = prevT;
        let hi = t;
        for (let iter = 0; iter < 6; iter++) {
          const mid = 0.5 * (lo + hi);
          qSample.copy(rayStart).addScaledVector(rayVec, mid);
          if (evaluator.evaluate(qSample.x, qSample.y, qSample.z) <= 0) hi = mid;
          else lo = mid;
        }
        hitPos = rayStart.clone().addScaledVector(rayVec, 0.5 * (lo + hi));
        break;
      }
      prevT = t;
      prevD = d;
    }

    if (!hitPos) {
      if (isWrapped) {
        evalWrappedFrameDirs(u, tmpRDir, tmpTDir);
        const fb = evaluator.projectPointToSurface(
          sdfWrapPivot.clone().addScaledVector(V, v).addScaledVector(tmpRDir, wrapR + 0.08),
          tmpRDir.clone().negate(),
          18
        );
        hitPos = fb.point;
      } else {
        const fb = evaluator.projectPointToSurface(
          sdfCenter.clone().addScaledVector(U, u).addScaledVector(V, v).addScaledVector(N, 0.09),
          N.clone().negate(),
          18
        );
        hitPos = fb.point;
      }
    }

    if (Math.abs(config.offsetZ) > 1e-5) {
      if (isWrapped) {
        evalWrappedFrameDirs(u, tmpRDir, tmpTDir);
        hitPos.addScaledVector(tmpRDir, config.offsetZ);
      } else {
        hitPos.addScaledVector(N, config.offsetZ);
      }
    }

    const [nx, ny, nz] = evaluator.evaluateGroupNormal(hitPos.x, hitPos.y, hitPos.z, 0.0025, 0);
    const sdfNormal = new THREE.Vector3(nx, ny, nz).normalize();
    const res = evaluator.evaluateColorAndWeights(
      hitPos.x,
      hitPos.y,
      hitPos.z,
      boneCount,
      scratchPartW,
      0,
      0
    );
    const color = new THREE.Color().setRGB(res.color[0], res.color[1], res.color[2], THREE.SRGBColorSpace);

    if (deformHeadPoint) {
      deformHeadPoint(hitPos);
    }

    return {
      pos: hitPos,
      sdfNormal,
      color,
      skinIndices: res.skinIndices,
      skinWeights: res.skinWeights,
      partW: scratchPartW ? new Uint8Array(scratchPartW) : null,
    };
  };

  // Measure safe hollow cavity depth inward along -N (or radial -R_dir when wrapped)
  const measureSafeDepth = (u: number, v: number, surfPt: THREE.Vector3): number => {
    const reqDepth = THREE.MathUtils.clamp(config.depth, 0.01, 0.085);
    const minStayInside = 0.007;
    const probeStart = surfPt.clone();
    evalWrappedFrameDirs(u, tmpRDir, tmpTDir);
    const probeDir = isWrapped && Math.abs(u) > 0.002 ? tmpRDir : N;
    let deepestInside = 0.012;
    const maxProbe = reqDepth + 0.02;
    for (let d = 0.01; d <= maxProbe; d += 0.004) {
      const px = probeStart.x - probeDir.x * d;
      const py = probeStart.y - probeDir.y * d;
      const pz = probeStart.z - probeDir.z * d;
      const sdfVal = evaluator.evaluate(px, py, pz);
      if (sdfVal <= -minStayInside) {
        deepestInside = d;
      } else if (d > 0.014) {
        break;
      }
    }
    const clamped = Math.min(reqDepth, Math.max(0.012, deepestInside * 0.88));
    void v;
    return clamped;
  };

  const skinOuterSamples: ProjectedSkinSample[] = new Array(K);
  const skinShoulderSamples: ProjectedSkinSample[] = new Array(K);
  const skinCrestSamples: ProjectedSkinSample[] = new Array(K);
  const safeDepthPerCol = new Float32Array(K);

  for (let i = 0; i < K; i++) {
    const p = loop.pts[i];
    const sn = loop.smoothNormals[i];
    const on = loop.outNormals[i];
    skinOuterSamples[i] = projectUVOnSkin(p.x + sn.x * outerMargin, p.y + sn.y * outerMargin);
    skinShoulderSamples[i] = projectUVOnSkin(p.x + on.x * lipBevel, p.y + on.y * lipBevel);
    skinCrestSamples[i] = projectUVOnSkin(p.x + on.x * sharpenRad, p.y + on.y * sharpenRad);
    safeDepthPerCol[i] = measureSafeDepth(p.x, p.y, skinCrestSamples[i].pos);
  }

  // Ensure center back-wall depth matches conservative interior check so floor is smoothly concave
  const centerSample = projectUVOnSkin(loop.center.x, loop.center.y);
  const centerSafeDepth = measureSafeDepth(loop.center.x, loop.center.y, centerSample.pos);

  // Compute smooth target colors across the lip rim and cavity bowl
  const lipTargetColor = new THREE.Color(config.lipColor || '#C26A6A');
  const cavityTargetColor = new THREE.Color(config.cavityColor || '#19070D');
  const innerLipMidColor = lipTargetColor.clone().lerp(cavityTargetColor, 0.45);
  const deepCavityColor = cavityTargetColor.clone().multiplyScalar(0.55);
  const lipTint = THREE.MathUtils.clamp(config.lipTint ?? 0.32, 0, 1);
  const lipPuff = THREE.MathUtils.clamp(config.lipPuff ?? 0.0014, -0.002, 0.006);
  const sharpDrop = THREE.MathUtils.lerp(0.0035, 0.0065, THREE.MathUtils.clamp(config.edgeSharpness, 0.05, 1));

  // Helper appending one vertex into `buf` inheriting skinning/partMasks from its perimeter sample
  const pushMouthVertex = (
    worldPos: THREE.Vector3,
    normalVec: THREE.Vector3,
    uCoord: number,
    vCoord: number,
    col: THREE.Color,
    sample: ProjectedSkinSample,
    seamZoneId: number
  ): number => {
    const idx = buf.positions.length / 3;
    buf.positions.push(worldPos.x, worldPos.y, worldPos.z);
    buf.normals.push(normalVec.x, normalVec.y, normalVec.z);

    // Match SDF planar/azimuthal UV projection formula
    const radialXZ = Math.hypot(worldPos.x, worldPos.z);
    const uAz = Math.abs(Math.atan2(worldPos.x, worldPos.z)) / Math.PI;
    const uPlanar = 0.5 + THREE.MathUtils.clamp(worldPos.x * 1.8, -0.5, 0.5);
    const poleBlend = THREE.MathUtils.smoothstep(radialXZ, 0.015, 0.08);
    const uvU = THREE.MathUtils.lerp(uPlanar, uAz, poleBlend);
    const uvV = (worldPos.y - mcResult.bounds.min.y) * 1.35 + (1 - poleBlend) * Math.abs(worldPos.z) * 0.6;
    buf.uvs.push(uvU, uvV);

    buf.colors.push(col.r, col.g, col.b);
    buf.skinIndices.push(
      sample.skinIndices[0] ?? headBoneIndex,
      sample.skinIndices[1] ?? 0,
      sample.skinIndices[2] ?? 0,
      sample.skinIndices[3] ?? 0
    );
    buf.skinWeights.push(
      sample.skinWeights[0] ?? 1,
      sample.skinWeights[1] ?? 0,
      sample.skinWeights[2] ?? 0,
      sample.skinWeights[3] ?? 0
    );

    if (buf.partWeights) {
      if (sample.partW) {
        for (let k = 0; k < pCount; k++) buf.partWeights.push(sample.partW[k]);
      } else {
        for (let k = 0; k < pCount; k++) buf.partWeights.push(k === 0 ? 255 : 0);
      }
    }
    if (buf.seamZones && buf.seamGaps) {
      buf.seamZones.push(seamZoneId);
      buf.seamGaps.push(seamZoneId === MOUTH_CAVITY_SEAM_ZONE ? 0.02 : 0.05);
    }
    void uCoord;
    void vCoord;
    return idx;
  };

  // Build 7 concentric mouth rings (R0..R6) + BackPole
  const numRings = 7;
  const ringVerts: number[][] = Array.from({ length: numRings }, () => new Array(K));
  const backPolePos = centerSample.pos.clone().addScaledVector(N, -centerSafeDepth);

  const tmpVec = new THREE.Vector3();
  const tmpCol = new THREE.Color();

  for (let i = 0; i < K; i++) {
    const p = loop.pts[i];
    const on = loop.outNormals[i];
    const sOut = skinOuterSamples[i];
    const sShld = skinShoulderSamples[i];
    const sCrst = skinCrestSamples[i];
    const dMax = safeDepthPerCol[i];
    evalWrappedFrameDirs(p.x, tmpRDir, tmpTDir);

    // Ring 0: Outer cheek/muzzle stitch margin seamlessly matching SDF skin
    ringVerts[0][i] = pushMouthVertex(
      sOut.pos,
      sOut.sdfNormal,
      p.x,
      p.y,
      sOut.color,
      sOut,
      -1
    );

    // Ring 1: Outer vermilion lip shoulder
    tmpVec.copy(sShld.pos).addScaledVector(sShld.sdfNormal, lipPuff * 0.45);
    tmpCol.copy(sShld.color).lerp(lipTargetColor, lipTint * 0.45);
    ringVerts[1][i] = pushMouthVertex(tmpVec, sShld.sdfNormal, p.x, p.y, tmpCol, sShld, -1);

    // Ring 2: Crisp lip crest edge
    tmpVec.copy(sCrst.pos).addScaledVector(sCrst.sdfNormal, lipPuff);
    tmpCol.copy(sCrst.color).lerp(lipTargetColor, lipTint);
    ringVerts[2][i] = pushMouthVertex(
      tmpVec,
      sCrst.sdfNormal,
      p.x,
      p.y,
      tmpCol,
      sCrst,
      MOUTH_CAVITY_SEAM_ZONE
    );

    // Ring 3: Sharp inward cut lip drop edge (-sharpDrop inward along -R_dir / -N)
    const r3Pos = sCrst.pos
      .clone()
      .addScaledVector(tmpTDir, -on.x * sharpenRad)
      .addScaledVector(V, -on.y * sharpenRad)
      .addScaledVector(tmpRDir, -sharpDrop);
    tmpCol.copy(sCrst.color).lerp(lipTargetColor, Math.min(1, lipTint * 1.15)).lerp(innerLipMidColor, 0.55);
    ringVerts[3][i] = pushMouthVertex(
      r3Pos,
      tmpRDir.clone(),
      p.x,
      p.y,
      tmpCol,
      sCrst,
      MOUTH_CAVITY_SEAM_ZONE
    );

    // Ring 4: Expanded inner oral wall pocket, leaving real hollow room for teeth & tongue
    const pocketExpand = Math.min(0.0032, halfW * 0.08);
    const step4 = isWrapped
      ? Math.min(0.015, Math.max(sharpDrop + 0.0035, dMax * 0.25)) - sharpDrop
      : Math.max(sharpDrop + 0.004, dMax * 0.36) - sharpDrop;
    const r4Pos = r3Pos
      .clone()
      .addScaledVector(tmpTDir, on.x * pocketExpand)
      .addScaledVector(V, on.y * pocketExpand)
      .addScaledVector(tmpRDir, -Math.max(0.0025, step4));
    tmpCol.copy(innerLipMidColor).lerp(cavityTargetColor, 0.72);
    ringVerts[4][i] = pushMouthVertex(
      r4Pos,
      tmpRDir.clone(),
      p.x,
      p.y,
      tmpCol,
      sCrst,
      MOUTH_CAVITY_SEAM_ZONE
    );

    // Ring 5 & Ring 6: Deep cavity walls
    if (isWrapped) {
      // Funnel smoothly from the curved 3D side/front rim toward central deep oral throat pole
      // so the mouth cuts deeply across both left & right muzzle flanks without crossing midline.
      const r5u = THREE.MathUtils.lerp(loop.center.x, p.x, 0.56);
      const r5v = THREE.MathUtils.lerp(loop.center.y, p.y, 0.56);
      const r5Pos = r4Pos.clone().lerp(backPolePos, 0.46);
      tmpCol.copy(cavityTargetColor).lerp(deepCavityColor, 0.45);
      ringVerts[5][i] = pushMouthVertex(
        r5Pos,
        N.clone(),
        r5u,
        r5v,
        tmpCol,
        sCrst,
        MOUTH_CAVITY_SEAM_ZONE
      );

      const r6u = THREE.MathUtils.lerp(loop.center.x, p.x, 0.26);
      const r6v = THREE.MathUtils.lerp(loop.center.y, p.y, 0.26);
      const r6Pos = r4Pos.clone().lerp(backPolePos, 0.78);
      ringVerts[6][i] = pushMouthVertex(
        r6Pos,
        N.clone(),
        r6u,
        r6v,
        deepCavityColor,
        sCrst,
        MOUTH_CAVITY_SEAM_ZONE
      );
    } else {
      const r5u = THREE.MathUtils.lerp(loop.center.x, p.x, 0.76);
      const r5v = THREE.MathUtils.lerp(loop.center.y, p.y, 0.76);
      const r5Depth = Math.max(sharpDrop + 0.008, dMax * 0.74);
      const r5SurfZ = sCrst.pos.dot(N);
      const r5Pos = C.clone()
        .addScaledVector(U, r5u)
        .addScaledVector(V, r5v)
        .addScaledVector(N, r5SurfZ - C.dot(N) - r5Depth);
      tmpCol.copy(cavityTargetColor).lerp(deepCavityColor, 0.45);
      ringVerts[5][i] = pushMouthVertex(
        r5Pos,
        N.clone(),
        r5u,
        r5v,
        tmpCol,
        sCrst,
        MOUTH_CAVITY_SEAM_ZONE
      );

      const r6u = THREE.MathUtils.lerp(loop.center.x, p.x, 0.36);
      const r6v = THREE.MathUtils.lerp(loop.center.y, p.y, 0.36);
      const r6Depth = Math.max(sharpDrop + 0.01, THREE.MathUtils.lerp(centerSafeDepth, dMax, 0.36) * 0.94);
      const r6SurfZ = THREE.MathUtils.lerp(centerSample.pos.dot(N), r5SurfZ, 0.36);
      const r6Pos = C.clone()
        .addScaledVector(U, r6u)
        .addScaledVector(V, r6v)
        .addScaledVector(N, r6SurfZ - C.dot(N) - r6Depth);
      ringVerts[6][i] = pushMouthVertex(
        r6Pos,
        N.clone(),
        r6u,
        r6v,
        deepCavityColor,
        sCrst,
        MOUTH_CAVITY_SEAM_ZONE
      );
    }
  }

  // Back throat pole vertex
  const backPoleIdx = pushMouthVertex(
    backPolePos,
    N.clone(),
    loop.center.x,
    loop.center.y,
    deepCavityColor,
    centerSample,
    MOUTH_CAVITY_SEAM_ZONE
  );

  // 6. Stitch outerCCW (clipped MC hole) cleanly to Ring 0 (innerCCW) via minimal-perimeter advancing strip
  const M = outerCCW.length;
  const distSqVert = (va: number, vb: number): number => {
    const a3 = va * 3;
    const b3 = vb * 3;
    const dx = buf.positions[a3] - buf.positions[b3];
    const dy = buf.positions[a3 + 1] - buf.positions[b3 + 1];
    const dz = buf.positions[a3 + 2] - buf.positions[b3 + 2];
    return dx * dx + dy * dy + dz * dz;
  };

  let bestI0 = 0;
  let bestJ0 = 0;
  let bestD0 = Infinity;
  for (let i = 0; i < M; i++) {
    for (let j = 0; j < K; j++) {
      const d = distSqVert(outerCCW[i], ringVerts[0][j]);
      if (d < bestD0) {
        bestD0 = d;
        bestI0 = i;
        bestJ0 = j;
      }
    }
  }

  const outOrd: number[] = new Array(M + 1);
  for (let s = 0; s <= M; s++) outOrd[s] = outerCCW[(bestI0 + s) % M];
  const inOrd: number[] = new Array(K + 1);
  for (let s = 0; s <= K; s++) inOrd[s] = ringVerts[0][(bestJ0 + s) % K];

  // Dynamic Programming minimum-surface-area advancing bridge between the two CCW loops
  const dpCost = new Float64Array((M + 1) * (K + 1));
  const dpChoice = new Uint8Array((M + 1) * (K + 1)); // 1 = advance outer i, 2 = advance inner j
  dpCost.fill(Infinity);
  dpCost[0] = 0;

  const stride = K + 1;
  const progressPenalty = 0.0025;
  for (let i = 0; i <= M; i++) {
    for (let j = 0; j <= K; j++) {
      const curCost = dpCost[i * stride + j];
      if (!Number.isFinite(curCost)) continue;
      if (i < M) {
        const edgeCost =
          Math.sqrt(distSqVert(outOrd[i + 1], inOrd[j])) +
          Math.abs((i + 1) / M - j / K) * progressPenalty;
        const nextIdx = (i + 1) * stride + j;
        if (curCost + edgeCost < dpCost[nextIdx]) {
          dpCost[nextIdx] = curCost + edgeCost;
          dpChoice[nextIdx] = 1;
        }
      }
      if (j < K) {
        const edgeCost =
          Math.sqrt(distSqVert(outOrd[i], inOrd[j + 1])) +
          Math.abs(i / M - (j + 1) / K) * progressPenalty;
        const nextIdx = i * stride + (j + 1);
        if (curCost + edgeCost < dpCost[nextIdx]) {
          dpCost[nextIdx] = curCost + edgeCost;
          dpChoice[nextIdx] = 2;
        }
      }
    }
  }

  // Reconstruct optimal advancing bridge from (M, K) back to (0, 0)
  const bridgeTris: number[] = [];
  let ci = M;
  let cj = K;
  while (ci > 0 || cj > 0) {
    const ch = dpChoice[ci * stride + cj];
    if (ch === 1) {
      // outer[ci - 1] -> outer[ci] with inner[cj] (CCW outward)
      bridgeTris.push(outOrd[ci - 1], outOrd[ci], inOrd[cj]);
      ci--;
    } else {
      // inner[cj - 1] -> inner[cj] with outer[ci] -> (outOrd[ci], inOrd[cj], inOrd[cj - 1])
      bridgeTris.push(outOrd[ci], inOrd[cj], inOrd[cj - 1]);
      cj--;
    }
  }
  for (let k = 0; k < bridgeTris.length; k++) keptTris.push(bridgeTris[k]);

  // 7. Connect concentric cavity rings (R0..R6) & BackPole
  const cavityTriStart = keptTris.length;
  for (let r = 0; r < numRings - 1; r++) {
    const rOuter = ringVerts[r];
    const rInner = ringVerts[r + 1];
    for (let i = 0; i < K; i++) {
      const iNext = (i + 1) % K;
      const o0 = rOuter[i];
      const o1 = rOuter[iNext];
      const n0 = rInner[i];
      const n1 = rInner[iNext];
      keptTris.push(o0, o1, n0, o1, n1, n0);
    }
  }
  const rLast = ringVerts[numRings - 1];
  for (let i = 0; i < K; i++) {
    const iNext = (i + 1) % K;
    keptTris.push(rLast[i], rLast[iNext], backPoleIdx);
  }

  // 8. Recompute crisp sculpted surface normals for inner rings (Ring 2 .. BackPole)
  // Ring 0 keeps exact SDF skin normal; Ring 1 blends SDF normal with crisp bevel normal;
  // Rings 3..BackPole get area-weighted smooth cavity normals so hollow wall highlights pop!
  const accumN = new Float32Array(K * 5 * 3 + 3); // rings 2..6 + backPole
  const vToLocalIdx = new Map<number, number>();
  for (let r = 2; r < numRings; r++) {
    for (let i = 0; i < K; i++) {
      vToLocalIdx.set(ringVerts[r][i], (r - 2) * K + i);
    }
  }
  vToLocalIdx.set(backPoleIdx, 5 * K);

  for (let t = cavityTriStart; t < keptTris.length; t += 3) {
    const ia = keptTris[t];
    const ib = keptTris[t + 1];
    const ic = keptTris[t + 2];
    const a3 = ia * 3;
    const b3 = ib * 3;
    const c3 = ic * 3;
    const ux = buf.positions[b3] - buf.positions[a3];
    const uy = buf.positions[b3 + 1] - buf.positions[a3 + 1];
    const uz = buf.positions[b3 + 2] - buf.positions[a3 + 2];
    const vx = buf.positions[c3] - buf.positions[a3];
    const vy = buf.positions[c3 + 1] - buf.positions[a3 + 1];
    const vz = buf.positions[c3 + 2] - buf.positions[a3 + 2];
    const fnx = uy * vz - uz * vy;
    const fny = uz * vx - ux * vz;
    const fnz = ux * vy - uy * vx;

    for (const vIdx of [ia, ib, ic]) {
      const slot = vToLocalIdx.get(vIdx);
      if (slot !== undefined) {
        accumN[slot * 3] += fnx;
        accumN[slot * 3 + 1] += fny;
        accumN[slot * 3 + 2] += fnz;
      }
    }
  }

  const edgeSharp = THREE.MathUtils.clamp(config.edgeSharpness ?? 0.9, 0.05, 1);
  // Keep Ring 2 (lip crest) facing smoothly forward like the outer lip bevel while Rings 3..BackPole
  // face cleanly into the sculpted hollow mouth cavity!
  for (let r = 2; r < numRings; r++) {
    for (let i = 0; i < K; i++) {
      const vi = ringVerts[r][i];
      const slot = (r - 2) * K + i;
      let ax = accumN[slot * 3];
      let ay = accumN[slot * 3 + 1];
      let az = accumN[slot * 3 + 2];
      const al = Math.hypot(ax, ay, az);
      if (al > 1e-8) {
        ax /= al;
        ay /= al;
        az /= al;
        const v3 = vi * 3;
        if (r === 2) {
          // Outer lip crest retains crisp forward-facing bevel shading
          const keepSdf = THREE.MathUtils.lerp(0.35, 0.85, edgeSharp);
          const mx = buf.normals[v3] * keepSdf + ax * (1 - keepSdf);
          const my = buf.normals[v3 + 1] * keepSdf + ay * (1 - keepSdf);
          const mz = buf.normals[v3 + 2] * keepSdf + az * (1 - keepSdf);
          const ml = Math.hypot(mx, my, mz) || 1;
          buf.normals[v3] = mx / ml;
          buf.normals[v3 + 1] = my / ml;
          buf.normals[v3 + 2] = mz / ml;
        } else {
          buf.normals[v3] = ax;
          buf.normals[v3 + 1] = ay;
          buf.normals[v3 + 2] = az;
        }
      }
    }
  }
  {
    const slot = 5 * K;
    const al = Math.hypot(accumN[slot * 3], accumN[slot * 3 + 1], accumN[slot * 3 + 2]);
    if (al > 1e-8) {
      buf.normals[backPoleIdx * 3] = accumN[slot * 3] / al;
      buf.normals[backPoleIdx * 3 + 1] = accumN[slot * 3 + 1] / al;
      buf.normals[backPoleIdx * 3 + 2] = accumN[slot * 3 + 2] / al;
    }
  }

  // 9. Write updated attributes & index back onto mcResult
  geo.setAttribute('position', new THREE.Float32BufferAttribute(buf.positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(buf.normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(buf.uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(buf.colors, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(buf.skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(buf.skinWeights, 4));
  geo.setIndex(keptTris);

  // 9b. Generate 8 smooth, localized relative GPU morph targets for real-time speech lip-sync
  const finalVertCount = buf.positions.length / 3;
  const dClose = new Float32Array(finalVertCount * 3);
  const dOpenAh = new Float32Array(finalVertCount * 3);
  const dRoundOo = new Float32Array(finalVertCount * 3);
  const dWideEe = new Float32Array(finalVertCount * 3);
  const dSmile = new Float32Array(finalVertCount * 3);
  const dSnarl = new Float32Array(finalVertCount * 3);
  const dUpperCurve = new Float32Array(finalVertCount * 3);
  const dMouthScale = new Float32Array(finalVertCount * 3);

  const vMouthCenter = loop.vCorner - 0.5 * (loop.effSmile + dropH);

  const openTravel = THREE.MathUtils.clamp(Math.max(dropH * 1.15, 0.024), 0.018, 0.056);
  const closeTravel = dropH * 0.96;
  const lipSpanU = Math.max(0.014, halfW);
  const lipSpanV = Math.max(0.012, dropH);
  const uLimit = lipSpanU * 1.95 + 0.024;
  const vTopLimit = loop.vCorner + lipSpanV * 0.95 + 0.024;
  const vBotLimit = loop.vCorner - lipSpanV * 2.15 - 0.032;
  const nMinLimit = -(centerSafeDepth + 0.028);
  const nMaxLimit = 0.06;

  const writeDelta = (
    arr: Float32Array,
    idx3: number,
    du: number,
    dv: number,
    dn: number,
    uLocal: number
  ) => {
    if (isWrapped) {
      evalWrappedFrameDirs(uLocal, tmpRDir, tmpTDir);
      arr[idx3] = tmpTDir.x * du + V.x * dv + tmpRDir.x * dn;
      arr[idx3 + 1] = tmpTDir.y * du + V.y * dv + tmpRDir.y * dn;
      arr[idx3 + 2] = tmpTDir.z * du + V.z * dv + tmpRDir.z * dn;
    } else {
      arr[idx3] = U.x * du + V.x * dv + N.x * dn;
      arr[idx3 + 1] = U.y * du + V.y * dv + N.y * dn;
      arr[idx3 + 2] = U.z * du + V.z * dv + N.z * dn;
    }
  };

  for (let vi = 0; vi < finalVertCount; vi++) {
    const domBone = buf.skinIndices[vi * 4];
    if (excludedLimbBones.has(domBone)) continue;

    const { u, v, nDist, theta, radXZ } = localUV(vi);
    const absU = Math.abs(u);
    if (
      (isWrapped && (Math.abs(theta) > maxWrapTheta || radXZ < wrapR * 0.25)) ||
      absU > uLimit ||
      v > vTopLimit ||
      v < vBotLimit ||
      nDist < nMinLimit ||
      nDist > nMaxLimit
    ) {
      continue;
    }

    const tU = THREE.MathUtils.clamp(u / lipSpanU, -1, 1);
    const absT = Math.abs(tU);
    const vTop = loop.vCorner - loop.effSmile * (1 - tU * tU);
    const vBot =
      loop.vCorner -
      dropH * Math.pow(Math.max(0, 1 - Math.pow(absT, loop.roundness)), 1 / loop.roundness);
    const vMid = 0.5 * (vTop + vBot);
    const localGap = Math.max(0.001, vTop - vBot);

    const curvedN = isWrapped ? nDist : nDist + (u * u * 1.3 + v * v * 0.65);
    const frontMask = THREE.MathUtils.smoothstep(nDist, nMinLimit, -centerSafeDepth * 0.85);
    const lipDepthWeight =
      frontMask *
      THREE.MathUtils.lerp(0.18, 1.0, THREE.MathUtils.smoothstep(curvedN, -centerSafeDepth, -sharpDrop * 0.25));
    if (lipDepthWeight <= 1e-5) continue;

    const uMaskBroad = 1 - THREE.MathUtils.smoothstep(absU, lipSpanU * 0.72, uLimit);
    const uMaskLip = 1 - THREE.MathUtils.smoothstep(absU, lipSpanU * 0.82, lipSpanU * 1.48 + 0.012);
    const archNorm = Math.min(1, absU / (lipSpanU * 1.08));
    const archCenter = Math.max(0, 1 - archNorm * archNorm);

    const splitHalf = Math.max(0.0035, localGap * 0.42);
    const lowerSide = 1 - THREE.MathUtils.smoothstep(v, vMid - splitHalf, vMid + splitHalf);
    const upperSide = 1 - lowerSide;

    const upperVertFade = 1 - THREE.MathUtils.smoothstep(v, vTop + 0.004, vTopLimit);
    const lowerVertFade = 1 - THREE.MathUtils.smoothstep(-v, -(vBot - 0.006), -vBotLimit);
    const lipBandVert = upperSide * upperVertFade + lowerSide * lowerVertFade;

    const cornerU =
      THREE.MathUtils.smoothstep(absU, lipSpanU * 0.22, lipSpanU * 0.88) *
      (1 - THREE.MathUtils.smoothstep(absU, lipSpanU * 1.05, uLimit));
    const cornerV =
      1 - THREE.MathUtils.smoothstep(Math.abs(v - loop.vCorner), dropH * 0.55 + 0.008, dropH * 1.35 + 0.024);
    const cornerMask = cornerU * cornerV * lipDepthWeight;
    const signU = u >= 0 ? 1 : -1;

    const idx3 = vi * 3;

    // 1. mouthClose: draw lower lip cleanly up to upper lip & slightly dip upper lip
    const closeLowerDv =
      lowerSide * lowerVertFade * uMaskLip * lipDepthWeight * (localGap * 0.84 + 0.0012 * archCenter);
    const closeUpperDv = -upperSide * upperVertFade * uMaskLip * lipDepthWeight * (localGap * 0.22);
    const closeDn = lipBandVert * archCenter * uMaskLip * lipDepthWeight * 0.0014;
    writeDelta(dClose, idx3, 0, closeLowerDv + closeUpperDv, closeDn, u);

    // 2. mouthOpenAh: hinge lower lip/chin downward & lift upper lip along natural jaw & lip arch
    const lowerJawW = lowerSide * lowerVertFade * uMaskBroad * lipDepthWeight;
    const openLowerDv = -lowerJawW * openTravel * (0.45 + 0.55 * archCenter);
    const openLowerDn = -lowerJawW * openTravel * 0.16 * (0.4 + 0.6 * archCenter);
    const openUpperDv =
      upperSide * upperVertFade * uMaskLip * lipDepthWeight * (openTravel * (0.06 + 0.18 * archCenter));
    const openDu = -signU * cornerMask * lipSpanU * 0.08;
    writeDelta(dOpenAh, idx3, openDu, openLowerDv + openUpperDv, openLowerDn, u);

    // 3. mouthRoundOo: purse corners inward, puff outer lips forward, round vertical opening
    const ooWeight = lipBandVert * uMaskBroad * lipDepthWeight;
    const ooDu = -u * 0.34 * ooWeight;
    const ooPuckerAmt = Math.min(0.012, Math.max(0.006, lipSpanU * 0.19));
    const ooFrontSurface = THREE.MathUtils.smoothstep(curvedN, -sharpDrop * 2.5, -sharpDrop * 0.2);
    const ooDn = ooPuckerAmt * (0.35 + 0.65 * archCenter) * lipBandVert * uMaskLip * ooFrontSurface;
    const ooDvOpen =
      (upperSide * upperVertFade * 0.16 - lowerSide * lowerVertFade * 0.2) *
      openTravel *
      archCenter *
      uMaskLip *
      lipDepthWeight;
    // Both lips curl in toward the mouth line at the sides while the middle stays open, so the
    // opening becomes a ring (tiny circle when pursed, big circle with the jaw open)
    const ooSidePinch = THREE.MathUtils.smoothstep(archNorm, 0.12, 0.85);
    const ooDvPinch =
      -(v - vMid) * 0.62 * ooSidePinch * lipBandVert * uMaskLip * frontMask;
    writeDelta(dRoundOo, idx3, ooDu, ooDvOpen + ooDvPinch, ooDn, u);

    // 4. mouthWideEe: stretch corners wide horizontally & lift upper lip slightly
    const eeDu = signU * cornerMask * lipSpanU * 0.24;
    const eeDn = -cornerMask * lipSpanU * 0.06;
    const eeDv =
      (upperSide * upperVertFade * 0.18 + lowerSide * lowerVertFade * 0.12) *
      lipSpanV *
      archCenter *
      uMaskLip *
      lipDepthWeight;
    writeDelta(dWideEe, idx3, eeDu, eeDv, eeDn, u);

    // 5. mouthSmile: lift mouth corners up and back along cheek curve
    const smileLift = Math.min(0.018, Math.max(0.0085, lipSpanU * 0.26));
    const smileDv = cornerMask * smileLift;
    const smileDu = signU * cornerMask * lipSpanU * 0.14;
    const smileDn = -cornerMask * lipSpanU * 0.08;
    writeDelta(dSmile, idx3, smileDu, smileDv, smileDn, u);

    // 6. mouthSnarl: pull corners down, flare upper lip around canines, tense lower lip down
    const canineU =
      THREE.MathUtils.smoothstep(absU, lipSpanU * 0.1, lipSpanU * 0.42) *
      (1 - THREE.MathUtils.smoothstep(absU, lipSpanU * 0.65, lipSpanU * 1.15));
    const snarlFlareW = upperSide * upperVertFade * canineU * lipDepthWeight;
    const snarlDrop = Math.min(0.016, Math.max(0.008, lipSpanU * 0.22));
    const upperArchW =
      THREE.MathUtils.smoothstep(v, vMid - 0.004, vMid + 0.004) *
      upperVertFade *
      (1 - THREE.MathUtils.smoothstep(absU, lipSpanU * 1.15, lipSpanU * 1.7)) *
      frontMask;
    const archParabola = 1.2 * archNorm * archNorm - 0.2;
    const snarlDv =
      -cornerMask * snarlDrop * 0.5 +
      snarlFlareW * (openTravel * 0.2) +
      upperArchW * openTravel * archParabola * 1.4 -
      lowerSide * lowerVertFade * archCenter * uMaskLip * lipDepthWeight * (openTravel * 0.04);
    const snarlDn = snarlFlareW * 0.0065;
    const snarlDu = signU * cornerMask * lipSpanU * 0.08;
    writeDelta(dSnarl, idx3, snarlDu, snarlDv, snarlDn, u);

    // 7. mouthUpperCurve: side-locked inverted-smile arch for O / W visemes (negative curves down)
    const sideArchNorm = Math.min(1, absU / (lipSpanU * 0.92));
    const sideLockedDome = Math.pow(Math.max(0, 1 - sideArchNorm * sideArchNorm), 0.85);
    const upperCurveLift = loop.effSmile + Math.max(lipSpanV * 0.72, openTravel * 0.56);
    const upperCurveDv = upperSide * upperVertFade * frontMask * sideLockedDome * upperCurveLift;
    const upperCurveDn = upperSide * upperVertFade * ooFrontSurface * sideLockedDome * (ooPuckerAmt * 0.35);
    writeDelta(dUpperCurve, idx3, 0, upperCurveDv, upperCurveDn, u);

    // 8. mouthScale: uniform radial scale around mouth center (0, vMouthCenter) so any pose shrinks or enlarges cleanly
    const sizeMaskU = 1 - THREE.MathUtils.smoothstep(absU, lipSpanU * 1.05, uLimit);
    const sizeMaskVTop = 1 - THREE.MathUtils.smoothstep(v, vTop + 0.004, vTopLimit);
    const sizeMaskVBot = 1 - THREE.MathUtils.smoothstep(-v, -(vBot - 0.005), -vBotLimit);
    const sizeMask = sizeMaskU * (upperSide * sizeMaskVTop + lowerSide * sizeMaskVBot) * frontMask;
    writeDelta(dMouthScale, idx3, u * sizeMask, (v - vMouthCenter) * sizeMask, 0, u);
  }

  const morphBuffers: Array<[MouthMorphTargetName, Float32Array]> = [
    ['mouthClose', dClose],
    ['mouthOpenAh', dOpenAh],
    ['mouthRoundOo', dRoundOo],
    ['mouthWideEe', dWideEe],
    ['mouthSmile', dSmile],
    ['mouthSnarl', dSnarl],
    ['mouthUpperCurve', dUpperCurve],
    ['mouthScale', dMouthScale],
  ];
  geo.morphAttributes.position = morphBuffers.map(([name, arr]) => {
    const attr = new THREE.Float32BufferAttribute(arr, 3);
    attr.name = name;
    return attr;
  });
  geo.morphTargetsRelative = true;
  geo.userData.mouthMetrics = {
    halfWidth: halfW,
    dropHeight: dropH,
    openTravel,
    closeTravel,
    safeDepth: centerSafeDepth,
    vCorner: loop.vCorner,
    effSmile: loop.effSmile,
    roundness: loop.roundness,
    wrapRadius: isWrapped ? wrapR : undefined,
  } satisfies MouthMorphMetrics;

  geo.computeBoundingBox();
  geo.computeBoundingSphere();

  mcResult.vertexCount = buf.positions.length / 3;
  mcResult.triangleCount = keptTris.length / 3;
  if (geo.boundingBox) mcResult.bounds.copy(geo.boundingBox);
  if (buf.partWeights) mcResult.partWeights = new Uint8Array(buf.partWeights);
  if (buf.seamZones) mcResult.seamZones = new Int16Array(buf.seamZones);
  if (buf.seamGaps) mcResult.seamGaps = new Float32Array(buf.seamGaps);

  return {
    centerWorld: centerSample.pos.clone(),
    axisU: U.clone(),
    axisV: V.clone(),
    axisN: N.clone(),
    halfWidth: halfW,
    dropHeight: dropH,
    vCorner: loop.vCorner,
    effSmile: loop.effSmile,
    roundness: loop.roundness,
    safeDepth: centerSafeDepth,
    sharpDrop,
    wrapRadius: isWrapped ? wrapR : undefined,
  };
}

import * as THREE from 'three';
import type { ResolvedCharacterExtras } from './types';
import {
  CHARACTER_PART_KEYS,
  type SdfFieldEvaluator,
  type SdfMarchingCubesResult,
} from '../world/sdfMarchingCubes';

export const NOSTRIL_CAVITY_SEAM_ZONE = 96;

export interface NostrilFrame {
  side: -1 | 1;
  centerWorld: THREE.Vector3;
  axisU: THREE.Vector3;
  axisV: THREE.Vector3;
  axisN: THREE.Vector3;
  rx: number;
  ry: number;
  recessDepth: number;
  sampleSurfaceOffset: (localX: number, localY: number) => number;
}

interface Vec2 {
  x: number;
  y: number;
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
  morphPositions: Array<{ name: string; data: number[] }>;
}

function appendInterpolatedVertex(
  buf: DynamicMeshBuffers,
  a: number,
  b: number,
  t: number
): number {
  const idx = buf.positions.length / 3;
  const a3 = a * 3;
  const b3 = b * 3;
  buf.positions.push(
    buf.positions[a3] + (buf.positions[b3] - buf.positions[a3]) * t,
    buf.positions[a3 + 1] + (buf.positions[b3 + 1] - buf.positions[a3 + 1]) * t,
    buf.positions[a3 + 2] + (buf.positions[b3 + 2] - buf.positions[a3 + 2]) * t
  );

  let nx = buf.normals[a3] + (buf.normals[b3] - buf.normals[a3]) * t;
  let ny = buf.normals[a3 + 1] + (buf.normals[b3 + 1] - buf.normals[a3 + 1]) * t;
  let nz = buf.normals[a3 + 2] + (buf.normals[b3 + 2] - buf.normals[a3 + 2]) * t;
  const nLen = Math.hypot(nx, ny, nz) || 1;
  buf.normals.push(nx / nLen, ny / nLen, nz / nLen);

  const a2 = a * 2;
  const b2 = b * 2;
  buf.uvs.push(
    buf.uvs[a2] + (buf.uvs[b2] - buf.uvs[a2]) * t,
    buf.uvs[a2 + 1] + (buf.uvs[b2 + 1] - buf.uvs[a2 + 1]) * t
  );

  buf.colors.push(
    buf.colors[a3] + (buf.colors[b3] - buf.colors[a3]) * t,
    buf.colors[a3 + 1] + (buf.colors[b3 + 1] - buf.colors[a3 + 1]) * t,
    buf.colors[a3 + 2] + (buf.colors[b3 + 2] - buf.colors[a3 + 2]) * t
  );

  const src = t < 0.5 ? a : b;
  const src4 = src * 4;
  buf.skinIndices.push(
    buf.skinIndices[src4],
    buf.skinIndices[src4 + 1],
    buf.skinIndices[src4 + 2],
    buf.skinIndices[src4 + 3]
  );

  const a4 = a * 4;
  const b4 = b * 4;
  let w0 = buf.skinWeights[a4] + (buf.skinWeights[b4] - buf.skinWeights[a4]) * t;
  let w1 = buf.skinWeights[a4 + 1] + (buf.skinWeights[b4 + 1] - buf.skinWeights[a4 + 1]) * t;
  let w2 = buf.skinWeights[a4 + 2] + (buf.skinWeights[b4 + 2] - buf.skinWeights[a4 + 2]) * t;
  let w3 = buf.skinWeights[a4 + 3] + (buf.skinWeights[b4 + 3] - buf.skinWeights[a4 + 3]) * t;
  const wSum = w0 + w1 + w2 + w3;
  if (wSum > 1e-5) {
    w0 /= wSum;
    w1 /= wSum;
    w2 /= wSum;
    w3 /= wSum;
  } else {
    w0 = 1;
    w1 = 0;
    w2 = 0;
    w3 = 0;
  }
  buf.skinWeights.push(w0, w1, w2, w3);

  if (buf.partWeights) {
    const pCount = CHARACTER_PART_KEYS.length;
    const ap = a * pCount;
    const bp = b * pCount;
    for (let k = 0; k < pCount; k++) {
      buf.partWeights.push(Math.round(buf.partWeights[ap + k] + (buf.partWeights[bp + k] - buf.partWeights[ap + k]) * t));
    }
  }
  if (buf.seamZones && buf.seamGaps) {
    const szA = buf.seamZones[a];
    const szB = buf.seamZones[b];
    buf.seamZones.push(t < 0.5 ? szA : szB);
    buf.seamGaps.push(buf.seamGaps[a] + (buf.seamGaps[b] - buf.seamGaps[a]) * t);
  }
  for (const mp of buf.morphPositions) {
    mp.data.push(
      mp.data[a3] + (mp.data[b3] - mp.data[a3]) * t,
      mp.data[a3 + 1] + (mp.data[b3 + 1] - mp.data[a3 + 1]) * t,
      mp.data[a3 + 2] + (mp.data[b3 + 2] - mp.data[a3 + 2]) * t
    );
  }
  return idx;
}

export function getNostrilBaseRadii(ext: ResolvedCharacterExtras): { rx: number; ry: number } {
  const ns = Math.max(0.2, ext.nostrilSize);
  const sx = Math.max(0.2, ext.nostrilScaleX);
  const sy = Math.max(0.2, ext.nostrilScaleY);
  const baseRx =
    ext.nostrilStyle === 'slit'
      ? 0.0042
      : ext.nostrilStyle === 'teardrop'
        ? 0.0072
        : ext.nostrilStyle === 'oval'
          ? 0.0062
          : 0.0082;
  const baseRy =
    ext.nostrilStyle === 'slit'
      ? 0.0125
      : ext.nostrilStyle === 'teardrop'
        ? 0.0112
        : ext.nostrilStyle === 'oval'
          ? 0.0092
          : 0.0082;
  return { rx: baseRx * sx * ns, ry: baseRy * sy * ns };
}

function buildNostrilLoopPoints(
  ext: ResolvedCharacterExtras,
  rx: number,
  ry: number,
  segCount = 36
): { pts: Vec2[]; outNormals: Vec2[] } {
  const pts: Vec2[] = [];
  for (let i = 0; i < segCount; i++) {
    const ang = (i / segCount) * Math.PI * 2;
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    let shapeX = cosA;
    if (ext.nostrilStyle === 'teardrop') {
      shapeX *= 1.0 - 0.22 * sinA;
    }
    pts.push({ x: rx * shapeX, y: ry * sinA });
  }
  const outNormals: Vec2[] = new Array(segCount);
  for (let i = 0; i < segCount; i++) {
    const pPrev = pts[(i - 1 + segCount) % segCount];
    const pNext = pts[(i + 1) % segCount];
    const tx = pNext.x - pPrev.x;
    const ty = pNext.y - pPrev.y;
    const len = Math.hypot(tx, ty) || 1;
    outNormals[i] = { x: ty / len, y: -tx / len };
  }
  return { pts, outNormals };
}

function evalPolygonSDF(u: number, v: number, pts: Vec2[]): number {
  let minD2 = Infinity;
  let inside = false;
  const n = pts.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const ax = pts[j].x;
    const ay = pts[j].y;
    const bx = pts[i].x;
    const by = pts[i].y;
    if ((ay > v) !== (by > v)) {
      const xInt = ((bx - ax) * (v - ay)) / (by - ay) + ax;
      if (u < xInt) inside = !inside;
    }
    const ex = bx - ax;
    const ey = by - ay;
    const wx = u - ax;
    const wy = v - ay;
    const e2 = ex * ex + ey * ey;
    const proj = e2 > 1e-12 ? THREE.MathUtils.clamp((wx * ex + wy * ey) / e2, 0, 1) : 0;
    const dx = wx - ex * proj;
    const dy = wy - ey * proj;
    const d2 = dx * dx + dy * dy;
    if (d2 < minD2) minD2 = d2;
  }
  const dist = Math.sqrt(minD2);
  return inside ? -dist : dist;
}

export function computeNostrilFrame(params: {
  ext: ResolvedCharacterExtras;
  evaluator: SdfFieldEvaluator;
  axisCenter: THREE.Vector3;
  side: -1 | 1;
  deformHeadPoint?: (worldPt: THREE.Vector3) => THREE.Vector3;
}): NostrilFrame {
  const { ext, evaluator, axisCenter, side, deformHeadPoint } = params;
  const ang = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(ext.nostrilSideAngleDeg, 2, 98));
  const dir = new THREE.Vector3(side * Math.sin(ang), 0.12, Math.cos(ang)).normalize();
  const hit =
    evaluator.projectOutwardFromInterior(axisCenter, dir, 0.65) ??
    evaluator.projectPointToSurface(axisCenter, dir, 20);

  const blendedFwd = hit.normal
    .clone()
    .multiplyScalar(1 - 0.12)
    .add(new THREE.Vector3(0, 0, 0.12))
    .normalize();
  const qWorld = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 0, 1),
    blendedFwd
  );
  if (ext.nostrilStyle === 'teardrop') {
    const qRoll = new THREE.Quaternion().setFromAxisAngle(blendedFwd, side * 0.22);
    qWorld.premultiply(qRoll);
  }

  const axisU = new THREE.Vector3(1, 0, 0).applyQuaternion(qWorld).normalize();
  const axisV = new THREE.Vector3(0, 1, 0).applyQuaternion(qWorld).normalize();
  const axisN = blendedFwd.clone().normalize();

  const surfOffset = THREE.MathUtils.clamp(ext.nostrilSurfaceOffset, -0.015, 0.015);
  const sdfSurfCenter = hit.point.clone().addScaledVector(axisN, -0.0008 + surfOffset);
  const centerWorld = deformHeadPoint
    ? deformHeadPoint(sdfSurfCenter.clone())
    : sdfSurfCenter.clone();

  const { rx, ry } = getNostrilBaseRadii(ext);
  const ns = Math.max(0.2, ext.nostrilSize);
  const depthNorm = THREE.MathUtils.clamp(ext.nostrilDepth, 0, 1);
  const recessDepth = (0.004 + 0.025 * depthNorm) * ns;

  // Sample exact local muzzle curvature relative to hit.point so the donut rim hugs the snout 360°
  const basePlaneN = hit.point.dot(axisN);
  const rayOrig = new THREE.Vector3();
  const rayDirNeg = axisN.clone().negate();
  const probe = new THREE.Vector3();
  const sampleSurfaceOffset = (localX: number, localY: number): number => {
    rayOrig
      .copy(hit.point)
      .addScaledVector(axisU, localX)
      .addScaledVector(axisV, localY)
      .addScaledVector(axisN, 0.032);
    let prevT = 0;
    let prevD = evaluator.evaluate(rayOrig.x, rayOrig.y, rayOrig.z);
    const step = 0.003;
    for (let t = step; t <= 0.068; t += step) {
      probe.copy(rayOrig).addScaledVector(rayDirNeg, t);
      const d = evaluator.evaluate(probe.x, probe.y, probe.z);
      if (prevD > 0 && d <= 0) {
        let lo = prevT;
        let hi = t;
        for (let k = 0; k < 5; k++) {
          const mid = 0.5 * (lo + hi);
          probe.copy(rayOrig).addScaledVector(rayDirNeg, mid);
          if (evaluator.evaluate(probe.x, probe.y, probe.z) <= 0) hi = mid;
          else lo = mid;
        }
        probe.copy(rayOrig).addScaledVector(rayDirNeg, 0.5 * (lo + hi));
        const delta = probe.dot(axisN) - basePlaneN;
        return THREE.MathUtils.clamp(delta, -0.015, 0.008);
      }
      prevT = t;
      prevD = d;
    }
    return 0;
  };

  return {
    side,
    centerWorld,
    axisU,
    axisV,
    axisN,
    rx,
    ry,
    recessDepth,
    sampleSurfaceOffset,
  };
}

/**
 * Carves real watertight recessed nostril cavities directly into the Marching Cubes muzzle mesh
 * so the dark nostril pit actually sinks inside the snout with zero solid skin occlusion.
 */
export function applyNostrilRecessToGeometry(params: {
  mcResult: SdfMarchingCubesResult;
  evaluator: SdfFieldEvaluator;
  ext: ResolvedCharacterExtras;
  frame: NostrilFrame;
  boneCount: number;
  headBoneIndex: number;
  excludedLimbBones: Set<number>;
  deformHeadPoint?: (worldPt: THREE.Vector3) => THREE.Vector3;
}): boolean {
  const {
    mcResult,
    evaluator,
    ext,
    frame,
    boneCount,
    headBoneIndex,
    excludedLimbBones,
    deformHeadPoint,
  } = params;

  const geo = mcResult.geometry;
  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute | undefined;
  const normAttr = geo.getAttribute('normal') as THREE.BufferAttribute | undefined;
  const uvAttr = geo.getAttribute('uv') as THREE.BufferAttribute | undefined;
  const colAttr = geo.getAttribute('color') as THREE.BufferAttribute | undefined;
  const skinIdxAttr = geo.getAttribute('skinIndex') as THREE.BufferAttribute | undefined;
  const skinWtAttr = geo.getAttribute('skinWeight') as THREE.BufferAttribute | undefined;
  const indexAttr = geo.getIndex();
  if (!posAttr || !normAttr || !uvAttr || !colAttr || !skinIdxAttr || !skinWtAttr || !indexAttr) {
    return false;
  }

  const { centerWorld: C, axisU: U, axisV: V, axisN: N, rx, ry, recessDepth } = frame;
  const rimPuff = THREE.MathUtils.clamp(ext.nostrilRimPuff, 0, 1.5);
  const edgeSoftness = THREE.MathUtils.clamp(ext.nostrilEdgeSoftness, 0, 1);
  const hasRim = rimPuff > 0.01 || edgeSoftness > 0.05;
  // Slightly inset the carved opening under the donut's inner lip when rim is present so the donut overlaps & hides the cut seam
  const cutScale = hasRim ? 0.90 : 1.0;
  const cutRx = Math.max(0.0025, rx * cutScale);
  const cutRy = Math.max(0.0025, ry * cutScale);
  const loop = buildNostrilLoopPoints(ext, cutRx, cutRy, 36);
  const K = loop.pts.length;
  const outerMargin = hasRim ? 0.0018 : 0.0022;
  const clipMargin = outerMargin + 0.0016;
  const maxR = Math.max(cutRx, cutRy);
  const refineBandR = maxR + clipMargin + 0.022;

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
    morphPositions: (geo.morphAttributes.position ?? []).map((attr) => ({
      name: attr.name,
      data: Array.from(attr.array as Float32Array),
    })),
  };

  let tris: number[] = Array.from(indexAttr.array as ArrayLike<number>);

  const localUV = (vi: number): { u: number; v: number; nDist: number } => {
    const p3 = vi * 3;
    const dx = buf.positions[p3] - C.x;
    const dy = buf.positions[p3 + 1] - C.y;
    const dz = buf.positions[p3 + 2] - C.z;
    return {
      u: dx * U.x + dy * U.y + dz * U.z,
      v: dx * V.x + dy * V.y + dz * V.z,
      nDist: dx * N.x + dy * N.y + dz * N.z,
    };
  };

  // Distance from a triangle's bounding region in (U, V) to nostril center
  const isTriNearNostril = (i0: number, i1: number, i2: number, radius: number): boolean => {
    if (
      excludedLimbBones.has(buf.skinIndices[i0 * 4]) &&
      excludedLimbBones.has(buf.skinIndices[i1 * 4]) &&
      excludedLimbBones.has(buf.skinIndices[i2 * 4])
    ) {
      return false;
    }
    const p0 = localUV(i0);
    const p1 = localUV(i1);
    const p2 = localUV(i2);
    if (Math.max(p0.nDist, p1.nDist, p2.nDist) < -0.025) return false;
    if (Math.min(p0.nDist, p1.nDist, p2.nDist) > 0.045) return false;
    const minU = Math.min(p0.u, p1.u, p2.u);
    const maxU = Math.max(p0.u, p1.u, p2.u);
    const minV = Math.min(p0.v, p1.v, p2.v);
    const maxV = Math.max(p0.v, p1.v, p2.v);
    const cu = THREE.MathUtils.clamp(0, minU, maxU);
    const cv = THREE.MathUtils.clamp(0, minV, maxV);
    return cu * cu + cv * cv <= radius * radius;
  };

  // Up to 2 passes of conformal midpoint subdivision in nostril neighborhood (skip if mesh is already refined <= 4.2mm)
  for (let pass = 0; pass < 2; pass++) {
    const passRadius = pass === 0 ? refineBandR : maxR + clipMargin + 0.012;
    const triCountPass = Math.floor(tris.length / 3);
    const triMarked = new Uint8Array(triCountPass);
    const edgeMid = new Map<string, number>();

    let nearEdgeSum = 0;
    let nearEdgeCnt = 0;
    for (let t = 0; t < triCountPass; t++) {
      const i0 = tris[t * 3];
      const i1 = tris[t * 3 + 1];
      const i2 = tris[t * 3 + 2];
      if (isTriNearNostril(i0, i1, i2, passRadius)) {
        triMarked[t] = 1;
        const p0 = i0 * 3;
        const p1 = i1 * 3;
        const p2 = i2 * 3;
        nearEdgeSum +=
          Math.hypot(buf.positions[p1] - buf.positions[p0], buf.positions[p1 + 1] - buf.positions[p0 + 1], buf.positions[p1 + 2] - buf.positions[p0 + 2]) +
          Math.hypot(buf.positions[p2] - buf.positions[p1], buf.positions[p2 + 1] - buf.positions[p1 + 1], buf.positions[p2 + 2] - buf.positions[p1 + 2]);
        nearEdgeCnt += 2;
      }
    }
    if (nearEdgeCnt === 0 || nearEdgeSum / nearEdgeCnt <= 0.0042) break;

    const markEdge = (a: number, b: number): number => {
      const lo = a < b ? a : b;
      const hi = a < b ? b : a;
      const key = `${lo}_${hi}`;
      let m = edgeMid.get(key);
      if (m === undefined) {
        m = appendInterpolatedVertex(buf, lo, hi, 0.5);
        edgeMid.set(key, m);
      }
      return m;
    };

    // Split any edge belonging to a marked triangle cleanly across adjacent triangles (zero T-junctions)
    const markedEdges = new Set<string>();
    for (let t = 0; t < triCountPass; t++) {
      if (!triMarked[t]) continue;
      const a = tris[t * 3];
      const b = tris[t * 3 + 1];
      const c = tris[t * 3 + 2];
      markedEdges.add(a < b ? `${a}_${b}` : `${b}_${a}`);
      markedEdges.add(b < c ? `${b}_${c}` : `${c}_${b}`);
      markedEdges.add(c < a ? `${c}_${a}` : `${a}_${c}`);
    }

    const nextTris: number[] = [];
    for (let t = 0; t < triCountPass; t++) {
      const i0 = tris[t * 3];
      const i1 = tris[t * 3 + 1];
      const i2 = tris[t * 3 + 2];
      const e01 = markedEdges.has(i0 < i1 ? `${i0}_${i1}` : `${i1}_${i0}`);
      const e12 = markedEdges.has(i1 < i2 ? `${i1}_${i2}` : `${i2}_${i1}`);
      const e20 = markedEdges.has(i2 < i0 ? `${i2}_${i0}` : `${i0}_${i2}`);

      if (!e01 && !e12 && !e20) {
        nextTris.push(i0, i1, i2);
      } else if (e01 && e12 && e20) {
        const m01 = markEdge(i0, i1);
        const m12 = markEdge(i1, i2);
        const m20 = markEdge(i2, i0);
        nextTris.push(i0, m01, m20, m01, i1, m12, m20, m12, i2, m01, m12, m20);
      } else if ((e01 && e12) || (e12 && e20) || (e20 && e01)) {
        let a = i0, b = i1, c = i2;
        if (e01 && e12) { a = i1; b = i2; c = i0; }
        else if (e12 && e20) { a = i2; b = i0; c = i1; }
        const mab = markEdge(a, b);
        const mca = markEdge(c, a);
        nextTris.push(a, mab, mca, mab, b, c, mab, c, mca);
      } else {
        let a = i0, b = i1, c = i2;
        if (e12) { a = i1; b = i2; c = i0; }
        else if (e20) { a = i2; b = i0; c = i1; }
        const mab = markEdge(a, b);
        nextTris.push(a, mab, c, mab, b, c);
      }
    }
    tris = nextTris;
  }

  const vCountPreClip = buf.positions.length / 3;
  const preStride = vCountPreClip + 16;
  const preEdges = new Set<number>();
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t], b = tris[t + 1], c = tris[t + 2];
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

  const vertexPhi = new Float32Array(vCountPreClip);
  const backClipPlane = -0.022;
  for (let vi = 0; vi < vCountPreClip; vi++) {
    if (excludedLimbBones.has(buf.skinIndices[vi * 4])) {
      vertexPhi[vi] = 10;
      continue;
    }
    const { u, v, nDist } = localUV(vi);
    if (nDist < backClipPlane - 0.015 || Math.abs(u) > refineBandR || Math.abs(v) > refineBandR) {
      vertexPhi[vi] = 10;
      continue;
    }
    const phi2D = evalPolygonSDF(u, v, loop.pts) - clipMargin;
    const phiBack = backClipPlane - nDist;
    let phi = Math.max(phi2D, phiBack);
    if (Math.abs(phi) < 1e-4) phi = phi >= 0 ? 1e-4 : -1e-4;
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
      // Dropped inside nostril aperture
    } else if (outCount === 1) {
      let a = i0, b = i1, c = i2;
      if (s1) { a = i1; b = i2; c = i0; }
      else if (s2) { a = i2; b = i0; c = i1; }
      const mab = getClipBoundaryVertex(a, b);
      const mac = getClipBoundaryVertex(a, c);
      keptTris.push(a, mab, mac);
    } else {
      let a = i0, b = i1, c = i2;
      if (!s0) { a = i1; b = i2; c = i0; }
      else if (!s1) { a = i2; b = i0; c = i1; }
      const mac = getClipBoundaryVertex(a, c);
      const mbc = getClipBoundaryVertex(b, c);
      keptTris.push(a, b, mbc, a, mbc, mac);
    }
  }

  const vStride = buf.positions.length / 3 + 16;
  const directedEdges = new Set<number>();
  for (let t = 0; t < keptTris.length; t += 3) {
    const a = keptTris[t], b = keptTris[t + 1], c = keptTris[t + 2];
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
      if (a < vCountPreClip && b < vCountPreClip && preExistingOpen.has(a * preStride + b)) return;
      boundaryEdgePairs.push([b, a]);
      const list = nextEdgeByStart.get(b);
      if (list) list.push(a);
      else nextEdgeByStart.set(b, [a]);
    }
  });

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
    if (curr === startV && chain.length >= 3) boundaryLoops.push(chain);
  }

  let outerCCW: number[] = [];
  let chosenRawLoop: number[] | null = null;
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
        chosenRawLoop = lp;
        outerCCW = signedArea2 >= 0 ? lp : lp.slice().reverse();
      }
    }
  }
  if (outerCCW.length < 3) return false;

  // Fan-cap any secondary boundary loops so the clipped shell stays 100% watertight
  for (const lp of boundaryLoops) {
    if (lp === chosenRawLoop || lp.length < 3) continue;
    const nL = lp.length;
    const cIdx = buf.positions.length / 3;
    let px = 0, py = 0, pz = 0;
    let nx = 0, ny = 0, nz = 0;
    let uSum = 0, vSum = 0;
    let cr = 0, cg = 0, cb = 0;
    for (let i = 0; i < nL; i++) {
      const vi = lp[i];
      const v3 = vi * 3;
      const v2 = vi * 2;
      px += buf.positions[v3]; py += buf.positions[v3 + 1]; pz += buf.positions[v3 + 2];
      nx += buf.normals[v3]; ny += buf.normals[v3 + 1]; nz += buf.normals[v3 + 2];
      uSum += buf.uvs[v2]; vSum += buf.uvs[v2 + 1];
      cr += buf.colors[v3]; cg += buf.colors[v3 + 1]; cb += buf.colors[v3 + 2];
    }
    const nLen = Math.hypot(nx, ny, nz) || 1;
    buf.positions.push(px / nL, py / nL, pz / nL);
    buf.normals.push(nx / nLen, ny / nLen, nz / nLen);
    buf.uvs.push(uSum / nL, vSum / nL);
    buf.colors.push(cr / nL, cg / nL, cb / nL);
    const s4 = lp[0] * 4;
    buf.skinIndices.push(buf.skinIndices[s4], buf.skinIndices[s4 + 1], buf.skinIndices[s4 + 2], buf.skinIndices[s4 + 3]);
    buf.skinWeights.push(buf.skinWeights[s4], buf.skinWeights[s4 + 1], buf.skinWeights[s4 + 2], buf.skinWeights[s4 + 3]);
    if (buf.partWeights) {
      const pCountL = CHARACTER_PART_KEYS.length;
      const baseP = lp[0] * pCountL;
      for (let k = 0; k < pCountL; k++) buf.partWeights.push(buf.partWeights[baseP + k]);
    }
    if (buf.seamZones && buf.seamGaps) {
      buf.seamZones.push(buf.seamZones[lp[0]]);
      buf.seamGaps.push(buf.seamGaps[lp[0]]);
    }
    for (const mp of buf.morphPositions) mp.data.push(0, 0, 0);
    for (let i = 0; i < nL; i++) {
      keptTris.push(cIdx, lp[i], lp[(i + 1) % nL]);
    }
  }

  // Project perimeter samples on SDF muzzle
  const pCount = CHARACTER_PART_KEYS.length;
  const scratchPartW = buf.partWeights ? new Uint8Array(pCount) : undefined;
  const rayStart = new THREE.Vector3();
  const rayVec = new THREE.Vector3();
  const qSample = new THREE.Vector3();

  interface SamplePt {
    pos: THREE.Vector3;
    sdfNormal: THREE.Vector3;
    color: THREE.Color;
    skinIndices: [number, number, number, number];
    skinWeights: [number, number, number, number];
    partW: Uint8Array | null;
  }

  const projectUV = (u: number, v: number): SamplePt => {
    rayStart.copy(C).addScaledVector(U, u).addScaledVector(V, v).addScaledVector(N, 0.04);
    rayVec.copy(N).negate();
    let hitPos: THREE.Vector3 | null = null;
    let prevT = 0;
    let prevD = evaluator.evaluate(rayStart.x, rayStart.y, rayStart.z);
    for (let t = 0.0025; t <= 0.095; t += 0.0025) {
      qSample.copy(rayStart).addScaledVector(rayVec, t);
      const d = evaluator.evaluate(qSample.x, qSample.y, qSample.z);
      if (prevD > 0 && d <= 0) {
        let lo = prevT;
        let hi = t;
        for (let k = 0; k < 5; k++) {
          const mid = 0.5 * (lo + hi);
          qSample.copy(rayStart).addScaledVector(rayVec, mid);
          if (evaluator.evaluate(qSample.x, qSample.y, qSample.z) <= 0) hi = mid;
          else lo = mid;
        }
        hitPos = rayStart.clone().addScaledVector(rayDirNegOrDefault(rayVec), 0.5 * (lo + hi));
        break;
      }
      prevT = t;
      prevD = d;
    }
    if (!hitPos) {
      hitPos = evaluator.projectPointToSurface(
        C.clone().addScaledVector(U, u).addScaledVector(V, v).addScaledVector(N, 0.03),
        N.clone().negate(),
        14
      ).point;
    }
    const [nx, ny, nz] = evaluator.evaluateGroupNormal(hitPos.x, hitPos.y, hitPos.z, 0.002, 0);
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
    const color = new THREE.Color().setRGB(
      res.color[0],
      res.color[1],
      res.color[2],
      THREE.SRGBColorSpace
    );
    if (deformHeadPoint) deformHeadPoint(hitPos);
    return {
      pos: hitPos,
      sdfNormal,
      color,
      skinIndices: res.skinIndices,
      skinWeights: res.skinWeights,
      partW: scratchPartW ? new Uint8Array(scratchPartW) : null,
    };
  };

  function rayDirNegOrDefault(v: THREE.Vector3): THREE.Vector3 {
    return v;
  }

  // Clamp cavity depth so it stays strictly inside the muzzle skin
  const measureSafeDepth = (surfPt: THREE.Vector3): number => {
    let deepest = 0.004;
    const maxProbe = recessDepth + 0.01;
    for (let d = 0.004; d <= maxProbe; d += 0.003) {
      const px = surfPt.x - N.x * d;
      const py = surfPt.y - N.y * d;
      const pz = surfPt.z - N.z * d;
      if (evaluator.evaluate(px, py, pz) <= -0.004) deepest = d;
      else if (d > 0.008) break;
    }
    return Math.min(recessDepth, Math.max(0.004, deepest * 0.88));
  };

  const holeColor = new THREE.Color(ext.nostrilColor || '#1E1112');
  const midPitColor = holeColor.clone().multiplyScalar(0.75);
  const deepPitColor = holeColor.clone().multiplyScalar(0.42);

  const pushVert = (
    worldPos: THREE.Vector3,
    normalVec: THREE.Vector3,
    col: THREE.Color,
    sample: SamplePt,
    seamZoneId: number
  ): number => {
    const idx = buf.positions.length / 3;
    buf.positions.push(worldPos.x, worldPos.y, worldPos.z);
    buf.normals.push(normalVec.x, normalVec.y, normalVec.z);

    const radialXZ = Math.hypot(worldPos.x, worldPos.z);
    const uAz = Math.abs(Math.atan2(worldPos.x, worldPos.z)) / Math.PI;
    const uPlanar = 0.5 + THREE.MathUtils.clamp(worldPos.x * 1.8, -0.5, 0.5);
    const poleBlend = THREE.MathUtils.smoothstep(radialXZ, 0.015, 0.08);
    buf.uvs.push(
      THREE.MathUtils.lerp(uPlanar, uAz, poleBlend),
      (worldPos.y - mcResult.bounds.min.y) * 1.35 + (1 - poleBlend) * Math.abs(worldPos.z) * 0.6
    );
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
      buf.seamGaps.push(seamZoneId === NOSTRIL_CAVITY_SEAM_ZONE ? 0.015 : 0.05);
    }
    for (const mp of buf.morphPositions) {
      mp.data.push(0, 0, 0);
    }
    return idx;
  };

  const numRings = 5;
  const ringVerts: number[][] = Array.from({ length: numRings }, () => new Array(K));
  const centerSample = projectUV(0, 0);
  const centerDepth = measureSafeDepth(centerSample.pos);

  for (let i = 0; i < K; i++) {
    const p = loop.pts[i];
    const on = loop.outNormals[i];
    const sOut = projectUV(p.x + on.x * outerMargin, p.y + on.y * outerMargin);
    const sEdge = projectUV(p.x, p.y);
    const dSafe = measureSafeDepth(sEdge.pos);

    // Ring 0: Outer skin stitch ring
    ringVerts[0][i] = pushVert(sOut.pos, sOut.sdfNormal, sOut.color, sOut, -1);

    // Ring 1: Inner aperture throat entry
    const r1Pos = sEdge.pos.clone().addScaledVector(N, -0.0022);
    const r1Col = hasRim ? holeColor.clone() : sEdge.color.clone().lerp(holeColor, 0.72);
    ringVerts[1][i] = pushVert(r1Pos, N.clone(), r1Col, sEdge, NOSTRIL_CAVITY_SEAM_ZONE);

    // Ring 2: Mid-upper dark pit wall
    const r2Pos = C.clone()
      .addScaledVector(U, p.x * 0.84)
      .addScaledVector(V, p.y * 0.84)
      .addScaledVector(N, sEdge.pos.dot(N) - C.dot(N) - dSafe * 0.36);
    ringVerts[2][i] = pushVert(r2Pos, N.clone(), holeColor, sEdge, NOSTRIL_CAVITY_SEAM_ZONE);

    // Ring 3: Mid-deep dark pit wall
    const r3Pos = C.clone()
      .addScaledVector(U, p.x * 0.58)
      .addScaledVector(V, p.y * 0.58)
      .addScaledVector(N, sEdge.pos.dot(N) - C.dot(N) - dSafe * 0.74);
    ringVerts[3][i] = pushVert(r3Pos, N.clone(), midPitColor, sEdge, NOSTRIL_CAVITY_SEAM_ZONE);

    // Ring 4: Deep floor ring
    const r4Pos = C.clone()
      .addScaledVector(U, p.x * 0.26)
      .addScaledVector(V, p.y * 0.26)
      .addScaledVector(N, THREE.MathUtils.lerp(centerSample.pos.dot(N), sEdge.pos.dot(N), 0.26) - C.dot(N) - THREE.MathUtils.lerp(centerDepth, dSafe, 0.26) * 0.94);
    ringVerts[4][i] = pushVert(r4Pos, N.clone(), deepPitColor, sEdge, NOSTRIL_CAVITY_SEAM_ZONE);
  }

  const backPolePos = centerSample.pos.clone().addScaledVector(N, -centerDepth);
  const backPoleIdx = pushVert(backPolePos, N.clone(), deepPitColor, centerSample, NOSTRIL_CAVITY_SEAM_ZONE);

  // Stitch outerCCW to Ring 0 via minimal-area advancing bridge
  const M = outerCCW.length;
  const distSqVert = (va: number, vb: number): number => {
    const a3 = va * 3, b3 = vb * 3;
    const dx = buf.positions[a3] - buf.positions[b3];
    const dy = buf.positions[a3 + 1] - buf.positions[b3 + 1];
    const dz = buf.positions[a3 + 2] - buf.positions[b3 + 2];
    return dx * dx + dy * dy + dz * dz;
  };
  let bestI0 = 0, bestJ0 = 0, bestD0 = Infinity;
  for (let i = 0; i < M; i++) {
    for (let j = 0; j < K; j++) {
      const d = distSqVert(outerCCW[i], ringVerts[0][j]);
      if (d < bestD0) { bestD0 = d; bestI0 = i; bestJ0 = j; }
    }
  }
  const outOrd: number[] = new Array(M + 1);
  for (let s = 0; s <= M; s++) outOrd[s] = outerCCW[(bestI0 + s) % M];
  const inOrd: number[] = new Array(K + 1);
  for (let s = 0; s <= K; s++) inOrd[s] = ringVerts[0][(bestJ0 + s) % K];

  const stride = K + 1;
  const dpCost = new Float64Array((M + 1) * (K + 1));
  const dpChoice = new Uint8Array((M + 1) * (K + 1));
  dpCost.fill(Infinity);
  dpCost[0] = 0;
  for (let i = 0; i <= M; i++) {
    for (let j = 0; j <= K; j++) {
      const cur = dpCost[i * stride + j];
      if (!Number.isFinite(cur)) continue;
      if (i < M) {
        const c = Math.sqrt(distSqVert(outOrd[i + 1], inOrd[j])) + Math.abs((i + 1) / M - j / K) * 0.002;
        const ni = (i + 1) * stride + j;
        if (cur + c < dpCost[ni]) { dpCost[ni] = cur + c; dpChoice[ni] = 1; }
      }
      if (j < K) {
        const c = Math.sqrt(distSqVert(outOrd[i], inOrd[j + 1])) + Math.abs(i / M - (j + 1) / K) * 0.002;
        const nj = i * stride + (j + 1);
        if (cur + c < dpCost[nj]) { dpCost[nj] = cur + c; dpChoice[nj] = 2; }
      }
    }
  }

  let ci = M, cj = K;
  while (ci > 0 || cj > 0) {
    if (dpChoice[ci * stride + cj] === 1) {
      keptTris.push(outOrd[ci - 1], outOrd[ci], inOrd[cj]);
      ci--;
    } else {
      keptTris.push(outOrd[ci], inOrd[cj], inOrd[cj - 1]);
      cj--;
    }
  }

  const cavityTriStart = keptTris.length;
  for (let r = 0; r < numRings - 1; r++) {
    const rOut = ringVerts[r], rIn = ringVerts[r + 1];
    for (let i = 0; i < K; i++) {
      const iN = (i + 1) % K;
      keptTris.push(rOut[i], rOut[iN], rIn[i], rOut[iN], rIn[iN], rIn[i]);
    }
  }
  const rLast = ringVerts[numRings - 1];
  for (let i = 0; i < K; i++) {
    keptTris.push(rLast[i], rLast[(i + 1) % K], backPoleIdx);
  }

  // Recompute smooth area-weighted normals for inner cavity rings
  const accumN = new Float32Array((K * (numRings - 1) + 1) * 3);
  const vToLocal = new Map<number, number>();
  for (let r = 1; r < numRings; r++) {
    for (let i = 0; i < K; i++) vToLocal.set(ringVerts[r][i], (r - 1) * K + i);
  }
  vToLocal.set(backPoleIdx, (numRings - 1) * K);

  for (let t = cavityTriStart; t < keptTris.length; t += 3) {
    const ia = keptTris[t], ib = keptTris[t + 1], ic = keptTris[t + 2];
    const a3 = ia * 3, b3 = ib * 3, c3 = ic * 3;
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
      const li = vToLocal.get(vIdx);
      if (li !== undefined) {
        accumN[li * 3] += fnx;
        accumN[li * 3 + 1] += fny;
        accumN[li * 3 + 2] += fnz;
      }
    }
  }
  vToLocal.forEach((li, vIdx) => {
    const ax = accumN[li * 3], ay = accumN[li * 3 + 1], az = accumN[li * 3 + 2];
    const len = Math.hypot(ax, ay, az);
    if (len > 1e-8) {
      buf.normals[vIdx * 3] = ax / len;
      buf.normals[vIdx * 3 + 1] = ay / len;
      buf.normals[vIdx * 3 + 2] = az / len;
    }
  });

  geo.setAttribute('position', new THREE.Float32BufferAttribute(buf.positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(buf.normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(buf.uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(buf.colors, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(buf.skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(buf.skinWeights, 4));
  geo.setIndex(keptTris);
  if (buf.morphPositions.length > 0) {
    geo.morphAttributes.position = buf.morphPositions.map((mp) => {
      const attr = new THREE.Float32BufferAttribute(mp.data, 3);
      attr.name = mp.name;
      return attr;
    });
  }
  geo.computeBoundingBox();
  geo.computeBoundingSphere();

  mcResult.vertexCount = buf.positions.length / 3;
  mcResult.triangleCount = keptTris.length / 3;
  if (geo.boundingBox) mcResult.bounds.copy(geo.boundingBox);
  if (buf.partWeights) mcResult.partWeights = new Uint8Array(buf.partWeights);
  if (buf.seamZones) mcResult.seamZones = new Int16Array(buf.seamZones);
  if (buf.seamGaps) mcResult.seamGaps = new Float32Array(buf.seamGaps);

  return true;
}

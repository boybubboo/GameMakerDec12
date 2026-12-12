import * as THREE from 'three';
import type { TerrainData, TerrainQualityTier, WorldMapData } from '../../types/maker';
import { getWorldMapRadius, sampleWorldMapInto, WORLD_TERRAIN_YELLOW, type WorldMapSample } from '../../utils/world/worldMap';
import {
  getCavePortalCutouts,
  getTerrainRadius,
  getTerrainShoreRadius,
  IslandTerrain,
  sampleTerrainHeight,
  sampleTerrainWeathering,
  type CavePortalCutout,
} from '../../utils/terrain';
import { disposeObjectBVH, initBvhAcceleration } from '../gameplay/bvhAcceleration';
import { isIOSDevice } from '../rendering/webglUtils';

export interface TerrainWorldMapContext {
  worldMap?: WorldMapData;
  mode: 'worldMap' | 'land';
  activeRegionCode?: number;
  activeRegionOrigin?: [number, number];
}

export interface TerrainLodThresholds {
  lod0Dist: number;
  lod1Dist: number;
  detailLevel: number; // 0..1 fed to TSL shader micro-normals / octaves
}

export function resolveTerrainQualityThresholds(tier: TerrainQualityTier = 'balanced'): TerrainLodThresholds {
  if (tier === 'performance') {
    return { lod0Dist: 58, lod1Dist: 120, detailLevel: 0.42 };
  }
  if (tier === 'ultra') {
    return { lod0Dist: 132, lod1Dist: 240, detailLevel: 1.0 };
  }
  return { lod0Dist: 88, lod1Dist: 170, detailLevel: 0.76 };
}

export const TERRAIN_CHUNK_GRID = 8; // 8x8 = 64 chunks
export const TERRAIN_CHUNK_CELLS = 72; // divisible cleanly by 1 (LOD0), 2 (LOD1), and 4 (LOD2) for smooth riverbanks & hollows
export const TERRAIN_RENDER_SIZE = TERRAIN_CHUNK_GRID * TERRAIN_CHUNK_CELLS; // 576

const SKIRT_DROP_METERS = 1.65;

interface LodRange {
  start: number;
  count: number;
}

interface SharedChunkIndexBundle {
  indexAttr: THREE.BufferAttribute;
  ranges: [LodRange, LodRange, LodRange];
}

const _sharedChunkIndexBundles = new Map<number, SharedChunkIndexBundle>();

function buildSharedChunkIndexBundle(chunkCells: number = TERRAIN_CHUNK_CELLS): SharedChunkIndexBundle {
  const cached = _sharedChunkIndexBundles.get(chunkCells);
  if (cached) return cached;

  const chunkStride = chunkCells + 1;
  const surfaceVertCount = chunkStride * chunkStride;
  const skirtEdgeLen = chunkStride;

  const indices: number[] = [];
  const ranges: LodRange[] = [];

  const skirtTopStart = surfaceVertCount;
  const skirtBottomStart = surfaceVertCount + skirtEdgeLen;
  const skirtLeftStart = surfaceVertCount + skirtEdgeLen * 2;
  const skirtRightStart = surfaceVertCount + skirtEdgeLen * 3;

  const strides = [1, 2, 4] as const;
  for (let lod = 0; lod < strides.length; lod++) {
    const s = strides[lod];
    const start = indices.length;

    // 1. Checkerboard alternating-diagonal surface quads
    for (let r = 0; r < chunkCells; r += s) {
      const rNext = r + s;
      const rowA = r * chunkStride;
      const rowB = rNext * chunkStride;
      for (let c = 0; c < chunkCells; c += s) {
        const a = rowA + c;
        const b = a + s;
        const p = rowB + c;
        const d = p + s;
        if (((r / s + c / s) & 1) === 0) {
          indices.push(a, p, b, b, p, d);
        } else {
          indices.push(a, p, d, a, d, b);
        }
      }
    }

    // 2. Four seam-hiding downward skirts around chunk perimeter
    // North edge (r = 0, outward normal -Z): surface c -> c+s, skirt dropped -Y
    for (let c = 0; c < chunkCells; c += s) {
      const t0 = c;
      const t1 = c + s;
      const s0 = skirtTopStart + c;
      const s1 = skirtTopStart + c + s;
      indices.push(t0, t1, s0, t1, s1, s0);
    }
    // South edge (r = chunkCells, outward normal +Z)
    const botRowOffset = chunkCells * chunkStride;
    for (let c = 0; c < chunkCells; c += s) {
      const t0 = botRowOffset + c;
      const t1 = botRowOffset + c + s;
      const s0 = skirtBottomStart + c;
      const s1 = skirtBottomStart + c + s;
      indices.push(t0, s0, t1, t1, s0, s1);
    }
    // West edge (c = 0, outward normal -X)
    for (let r = 0; r < chunkCells; r += s) {
      const t0 = r * chunkStride;
      const t1 = (r + s) * chunkStride;
      const s0 = skirtLeftStart + r;
      const s1 = skirtLeftStart + r + s;
      indices.push(t0, s0, t1, t1, s0, s1);
    }
    // East edge (c = chunkCells, outward normal +X)
    for (let r = 0; r < chunkCells; r += s) {
      const t0 = r * chunkStride + chunkCells;
      const t1 = (r + s) * chunkStride + chunkCells;
      const s0 = skirtRightStart + r;
      const s1 = skirtRightStart + r + s;
      indices.push(t0, t1, s0, t1, s1, s0);
    }

    ranges.push({ start, count: indices.length - start });
  }

  const indexArray = new Uint16Array(indices);
  const indexAttr = new THREE.BufferAttribute(indexArray, 1);
  const bundle: SharedChunkIndexBundle = {
    indexAttr,
    ranges: [ranges[0], ranges[1], ranges[2]],
  };
  _sharedChunkIndexBundles.set(chunkCells, bundle);
  return bundle;
}

interface TerrainChunkNode {
  cx: number;
  cz: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  centerX: number;
  centerY: number;
  centerZ: number;
  currentLod: 0 | 1 | 2;
  customRanges: [LodRange, LodRange, LodRange] | null;
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  positions: Float32Array;
  normals: Float32Array;
  colors: Float32Array;
  w0: Float32Array;
  w1: Float32Array;
  w2: Float32Array;
  weather0: Float32Array;
  weather1: Float32Array;
}

const ARCH_Z_STATIONS: ReadonlyArray<{ lz: number; radScale: number; hScale: number; yDrop: number }> = [
  { lz: -2.4, radScale: 0.995, hScale: 0.995, yDrop: -0.14 },
  { lz: -1.4, radScale: 1.05, hScale: 1.04, yDrop: -0.32 },
  { lz: -0.42, radScale: 1.18, hScale: 1.14, yDrop: -0.5 },
  { lz: 0.28, radScale: 1.2, hScale: 1.15, yDrop: -0.52 },
  { lz: 0.85, radScale: 1.1, hScale: 1.06, yDrop: -0.36 },
];

const ARCH_MAX_RAD_SCALE = 1.2;
const ARCH_MAX_FWD = 0.85;

function getArchPortalSlice(
  c: CavePortalCutout,
  fwd: number
): { cullR: number; cullH: number; yDrop: number } {
  const R = Math.max(2.0, c.halfW);
  const H = Math.max(2.8, c.height ?? 4.2);
  const s0 = ARCH_Z_STATIONS[0];
  if (fwd <= s0.lz) {
    return { cullR: R * s0.radScale, cullH: H * s0.hScale, yDrop: s0.yDrop };
  }
  for (let i = 1; i < ARCH_Z_STATIONS.length; i++) {
    const a = ARCH_Z_STATIONS[i - 1];
    const b = ARCH_Z_STATIONS[i];
    if (fwd <= b.lz || i === ARCH_Z_STATIONS.length - 1) {
      const t = Math.max(0, Math.min(1, (fwd - a.lz) / Math.max(1e-4, b.lz - a.lz)));
      return {
        cullR: R * (a.radScale + (b.radScale - a.radScale) * t),
        cullH: H * (a.hScale + (b.hScale - a.hScale) * t),
        yDrop: a.yDrop + (b.yDrop - a.yDrop) * t,
      };
    }
  }
  const sLast = ARCH_Z_STATIONS[ARCH_Z_STATIONS.length - 1];
  return { cullR: R * sLast.radScale, cullH: H * sLast.hScale, yDrop: sLast.yDrop };
}

function getArchPortalRoofY(c: CavePortalCutout, fwd: number, lat: number): number {
  const minFwd = -(Math.max(2.0, c.halfW) * 1.65 + 2.2);
  if (fwd < minFwd || fwd > ARCH_MAX_FWD) return -Infinity;
  const { cullR, cullH, yDrop } = getArchPortalSlice(c, fwd);
  const absLat = Math.abs(lat);
  if (absLat >= cullR) return -Infinity;
  const tLat = Math.min(0.9995, absLat / Math.max(0.5, cullR));
  const vert = Math.sqrt(Math.max(0, 1 - tLat * tLat));
  return (c.floorY ?? 0) + yDrop + Math.pow(vert, 0.82) * (cullH - yDrop);
}

function isPointInPortalCutout(x: number, z: number, cutouts: CavePortalCutout[], y?: number): boolean {
  for (let i = 0; i < cutouts.length; i++) {
    const c = cutouts[i];
    const dx = x - c.cx;
    const dz = z - c.cz;
    if (Math.abs(dx) > c.radius + 1.5 || Math.abs(dz) > c.radius + 1.5) continue;
    if (c.kind === 'archPortal') {
      const outX = c.outX ?? 0;
      const outZ = c.outZ ?? 1;
      const rx = c.rx ?? -outZ;
      const rz = c.rz ?? outX;
      const fwd = dx * outX + dz * outZ;
      const lat = dx * rx + dz * rz;
      const minFwd = -(Math.max(2.0, c.halfW) * 1.65 + 2.2);
      if (fwd < minFwd || fwd > ARCH_MAX_FWD) continue;
      if (y === undefined) {
        if (Math.abs(lat) < getArchPortalSlice(c, fwd).cullR) return true;
        continue;
      }
      const roofY = getArchPortalRoofY(c, fwd, lat);
      if (y <= roofY) return true;
    } else if (c.kind === 'circle') {
      if (dx * dx + dz * dz <= c.radius * c.radius) return true;
    } else {
      const lx = dx * c.cos - dz * c.sin;
      const lz = dx * c.sin + dz * c.cos;
      if (Math.abs(lx) <= c.halfW && Math.abs(lz) <= c.halfD) return true;
    }
  }
  return false;
}

interface PortalClipVert {
  f: number;
  l: number;
  y: number;
}

function clipPolyAgainstPlane(
  src: PortalClipVert[],
  srcLen: number,
  dst: PortalClipVert[],
  axis: 'f' | 'l',
  bound: number,
  keepGreater: boolean
): number {
  if (srcLen === 0) return 0;
  let dstLen = 0;
  const isInside = (v: PortalClipVert) =>
    keepGreater ? v[axis] >= bound : v[axis] <= bound;
  let prev = src[srcLen - 1];
  let prevIn = isInside(prev);
  for (let i = 0; i < srcLen; i++) {
    const cur = src[i];
    const curIn = isInside(cur);
    if (curIn !== prevIn) {
      const denom = cur[axis] - prev[axis];
      const t = Math.abs(denom) < 1e-7 ? 0.5 : (bound - prev[axis]) / denom;
      dst[dstLen++] = {
        f: prev.f + (cur.f - prev.f) * t,
        l: prev.l + (cur.l - prev.l) * t,
        y: prev.y + (cur.y - prev.y) * t,
      };
    }
    if (curIn) {
      dst[dstLen++] = { f: cur.f, l: cur.l, y: cur.y };
    }
    prev = cur;
    prevIn = curIn;
  }
  return dstLen;
}

function isSkirtSegmentInArchPortal(
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  c: CavePortalCutout
): boolean {
  const outX = c.outX ?? 0;
  const outZ = c.outZ ?? 1;
  const rx = c.rx ?? -outZ;
  const rz = c.rz ?? outX;
  const minFwd = -(Math.max(2.0, c.halfW) * 1.65 + 2.2);
  const maxLat = Math.max(2.0, c.halfW) * ARCH_MAX_RAD_SCALE;

  const dx0 = x0 - c.cx;
  const dz0 = z0 - c.cz;
  const dx1 = x1 - c.cx;
  const dz1 = z1 - c.cz;
  const f0 = dx0 * outX + dz0 * outZ;
  const f1 = dx1 * outX + dz1 * outZ;
  const l0 = dx0 * rx + dz0 * rz;
  const l1 = dx1 * rx + dz1 * rz;

  let tMin = 0;
  let tMax = 1;
  const clipRange = (vA: number, vB: number, lo: number, hi: number): boolean => {
    const dv = vB - vA;
    if (Math.abs(dv) < 1e-6) {
      return vA >= lo && vA <= hi;
    }
    let a = (lo - vA) / dv;
    let b = (hi - vA) / dv;
    if (a > b) {
      const tmp = a;
      a = b;
      b = tmp;
    }
    tMin = Math.max(tMin, a);
    tMax = Math.min(tMax, b);
    return tMin <= tMax;
  };

  if (!clipRange(f0, f1, minFwd, ARCH_MAX_FWD)) return false;
  if (!clipRange(l0, l1, -maxLat, maxLat)) return false;

  const floorY = c.floorY ?? 0;
  const span = tMax - tMin;
  for (let si = 0; si <= 4; si++) {
    const t = tMin + (span * si) / 4;
    const f = f0 + (f1 - f0) * t;
    const l = l0 + (l1 - l0) * t;
    const yTop = y0 + (y1 - y0) * t;
    const yBot = yTop - SKIRT_DROP_METERS;
    const roofY = getArchPortalRoofY(c, f, l);
    if (yBot <= roofY && (f < -0.45 || yTop > floorY + 0.28)) {
      return true;
    }
  }
  return false;
}

function buildFilteredChunkIndexBundle(
  positions: Float32Array,
  cutouts: CavePortalCutout[],
  chunkCells: number = TERRAIN_CHUNK_CELLS
): { indexAttr: THREE.BufferAttribute; ranges: [LodRange, LodRange, LodRange] } {
  const chunkStride = chunkCells + 1;
  const surfaceVertCount = chunkStride * chunkStride;
  const skirtEdgeLen = chunkStride;

  const indices: number[] = [];
  const ranges: LodRange[] = [];

  const skirtTopStart = surfaceVertCount;
  const skirtBottomStart = surfaceVertCount + skirtEdgeLen;
  const skirtLeftStart = surfaceVertCount + skirtEdgeLen * 2;
  const skirtRightStart = surfaceVertCount + skirtEdgeLen * 3;

  const clipBufA: PortalClipVert[] = new Array(8);
  const clipBufB: PortalClipVert[] = new Array(8);

  const isTriInPortalCutout = (i0: number, i1: number, i2: number): boolean => {
    const x0 = positions[i0 * 3];
    const y0 = positions[i0 * 3 + 1];
    const z0 = positions[i0 * 3 + 2];
    const x1 = positions[i1 * 3];
    const y1 = positions[i1 * 3 + 1];
    const z1 = positions[i1 * 3 + 2];
    const x2 = positions[i2 * 3];
    const y2 = positions[i2 * 3 + 1];
    const z2 = positions[i2 * 3 + 2];
    const cx = (x0 + x1 + x2) / 3;
    const cy = (y0 + y1 + y2) / 3;
    const cz = (z0 + z1 + z2) / 3;

    for (let ci = 0; ci < cutouts.length; ci++) {
      const c = cutouts[ci];
      if (c.kind === 'archPortal') {
        if (
          Math.max(x0, x1, x2) < c.cx - c.radius - 2.5 ||
          Math.min(x0, x1, x2) > c.cx + c.radius + 2.5 ||
          Math.max(z0, z1, z2) < c.cz - c.radius - 2.5 ||
          Math.min(z0, z1, z2) > c.cz + c.radius + 2.5
        ) {
          continue;
        }
        const outX = c.outX ?? 0;
        const outZ = c.outZ ?? 1;
        const rx = c.rx ?? -outZ;
        const rz = c.rz ?? outX;
        const R = Math.max(2.0, c.halfW);
        const H = Math.max(2.8, c.height ?? 4.2);
        const floorY = c.floorY ?? 0;
        const minFwd = -(R * 1.65 + 2.2);
        const maxLat = R * ARCH_MAX_RAD_SCALE;

        const d0x = x0 - c.cx;
        const d0z = z0 - c.cz;
        const d1x = x1 - c.cx;
        const d1z = z1 - c.cz;
        const d2x = x2 - c.cx;
        const d2z = z2 - c.cz;

        const f0 = d0x * outX + d0z * outZ;
        const f1 = d1x * outX + d1z * outZ;
        const f2 = d2x * outX + d2z * outZ;
        if (Math.max(f0, f1, f2) < minFwd || Math.min(f0, f1, f2) > ARCH_MAX_FWD) {
          continue;
        }

        const l0 = d0x * rx + d0z * rz;
        const l1 = d1x * rx + d1z * rz;
        const l2 = d2x * rx + d2z * rz;
        if (Math.max(l0, l1, l2) <= -maxLat || Math.min(l0, l1, l2) >= maxLat) {
          continue;
        }

        clipBufA[0] = { f: f0, l: l0, y: y0 };
        clipBufA[1] = { f: f1, l: l1, y: y1 };
        clipBufA[2] = { f: f2, l: l2, y: y2 };
        let polyLen = clipPolyAgainstPlane(clipBufA, 3, clipBufB, 'f', minFwd, true);
        polyLen = clipPolyAgainstPlane(clipBufB, polyLen, clipBufA, 'f', ARCH_MAX_FWD, false);
        polyLen = clipPolyAgainstPlane(clipBufA, polyLen, clipBufB, 'l', -maxLat, true);
        polyLen = clipPolyAgainstPlane(clipBufB, polyLen, clipBufA, 'l', maxLat, false);
        if (polyLen < 3) continue;

        let minClipFwd = Infinity;
        let maxClipY = -Infinity;
        let polyF = 0;
        let polyL = 0;
        let polyY = 0;
        for (let pi = 0; pi < polyLen; pi++) {
          const pv = clipBufA[pi];
          if (pv.f < minClipFwd) minClipFwd = pv.f;
          if (pv.y > maxClipY) maxClipY = pv.y;
          polyF += pv.f;
          polyL += pv.l;
          polyY += pv.y;
        }
        polyF /= polyLen;
        polyL /= polyLen;
        polyY /= polyLen;

        // Preserve flat threshold floor triangles so the walkable entrance apron stays airtight
        if (minClipFwd >= -0.45 && maxClipY <= floorY + 0.32) {
          continue;
        }

        const maxTriFwd = Math.max(f0, f1, f2);
        const minTriFwd = Math.min(f0, f1, f2);
        const extendsPastSleeve = maxTriFwd > ARCH_MAX_FWD && minTriFwd >= -0.45;
        if (extendsPastSleeve && maxClipY <= floorY + 0.32) {
          continue;
        }

        const hitsOpening = (f: number, l: number, y: number): boolean => {
          const roofY = getArchPortalRoofY(c, f, l);
          if (y > roofY) return false;
          if (extendsPastSleeve && f >= 0.35 && y <= floorY + 0.24) return false;
          return true;
        };

        if (hitsOpening(polyF, polyL, polyY)) {
          return true;
        }

        for (let pi = 0; pi < polyLen; pi++) {
          const a = clipBufA[pi];
          const b = clipBufA[(pi + 1) % polyLen];
          if (hitsOpening(a.f, a.l, a.y)) return true;
          if (hitsOpening((a.f + polyF) * 0.5, (a.l + polyL) * 0.5, (a.y + polyY) * 0.5)) {
            return true;
          }
          // Sample clipped edges plus mid-arch height crossings so steep cliffs never skip between samples
          for (let s = 1; s <= 7; s++) {
            const t = s / 8;
            if (
              hitsOpening(
                a.f + (b.f - a.f) * t,
                a.l + (b.l - a.l) * t,
                a.y + (b.y - a.y) * t
              )
            ) {
              return true;
            }
          }
          const dy = b.y - a.y;
          if (Math.abs(dy) > 0.5) {
            for (const hFrac of [0.25, 0.5, 0.75, 0.92]) {
              const targetY = floorY + H * hFrac;
              const tCross = (targetY - a.y) / dy;
              if (tCross > 0 && tCross < 1) {
                if (
                  hitsOpening(
                    a.f + (b.f - a.f) * tCross,
                    a.l + (b.l - a.l) * tCross,
                    targetY
                  )
                ) {
                  return true;
                }
              }
            }
          }
        }
      } else {
        if (
          isPointInPortalCutout(cx, cz, [c], cy) ||
          isPointInPortalCutout(x0, z0, [c], y0) ||
          isPointInPortalCutout(x1, z1, [c], y1) ||
          isPointInPortalCutout(x2, z2, [c], y2)
        ) {
          return true;
        }
      }
    }
    return false;
  };

  const pushSurfaceTriIfVisible = (i0: number, i1: number, i2: number) => {
    if (!isTriInPortalCutout(i0, i1, i2)) {
      indices.push(i0, i1, i2);
    }
  };

  const isSkirtEdgeInCutout = (t0: number, t1: number): boolean => {
    const x0 = positions[t0 * 3];
    const y0 = positions[t0 * 3 + 1];
    const z0 = positions[t0 * 3 + 2];
    const x1 = positions[t1 * 3];
    const y1 = positions[t1 * 3 + 1];
    const z1 = positions[t1 * 3 + 2];
    for (let ci = 0; ci < cutouts.length; ci++) {
      const c = cutouts[ci];
      if (c.kind === 'archPortal') {
        if (isSkirtSegmentInArchPortal(x0, y0, z0, x1, y1, z1, c)) {
          return true;
        }
      } else if (
        isPointInPortalCutout(x0, z0, [c], y0) ||
        isPointInPortalCutout(x1, z1, [c], y1)
      ) {
        return true;
      }
    }
    return false;
  };

  const strides = [1, 2, 4] as const;
  for (let lod = 0; lod < strides.length; lod++) {
    const s = strides[lod];
    const start = indices.length;

    for (let r = 0; r < chunkCells; r += s) {
      const rNext = r + s;
      const rowA = r * chunkStride;
      const rowB = rNext * chunkStride;
      for (let c = 0; c < chunkCells; c += s) {
        const a = rowA + c;
        const b = a + s;
        const p = rowB + c;
        const d = p + s;
        if (((r / s + c / s) & 1) === 0) {
          pushSurfaceTriIfVisible(a, p, b);
          pushSurfaceTriIfVisible(b, p, d);
        } else {
          pushSurfaceTriIfVisible(a, p, d);
          pushSurfaceTriIfVisible(a, d, b);
        }
      }
    }

    for (let c = 0; c < chunkCells; c += s) {
      const t0 = c;
      const t1 = c + s;
      if (isSkirtEdgeInCutout(t0, t1)) continue;
      const s0 = skirtTopStart + c;
      const s1 = skirtTopStart + c + s;
      indices.push(t0, t1, s0, t1, s1, s0);
    }
    const botRowOffset = chunkCells * chunkStride;
    for (let c = 0; c < chunkCells; c += s) {
      const t0 = botRowOffset + c;
      const t1 = botRowOffset + c + s;
      if (isSkirtEdgeInCutout(t0, t1)) continue;
      const s0 = skirtBottomStart + c;
      const s1 = skirtBottomStart + c + s;
      indices.push(t0, s0, t1, t1, s0, s1);
    }
    for (let r = 0; r < chunkCells; r += s) {
      const t0 = r * chunkStride;
      const t1 = (r + s) * chunkStride;
      if (isSkirtEdgeInCutout(t0, t1)) continue;
      const s0 = skirtLeftStart + r;
      const s1 = skirtLeftStart + r + s;
      indices.push(t0, s0, t1, t1, s0, s1);
    }
    for (let r = 0; r < chunkCells; r += s) {
      const t0 = r * chunkStride + chunkCells;
      const t1 = (r + s) * chunkStride + chunkCells;
      if (isSkirtEdgeInCutout(t0, t1)) continue;
      const s0 = skirtRightStart + r;
      const s1 = skirtRightStart + r + s;
      indices.push(t0, t1, s0, t1, s1, s0);
    }

    ranges.push({ start, count: indices.length - start });
  }

  return {
    indexAttr: new THREE.BufferAttribute(new Uint16Array(indices), 1),
    ranges: [ranges[0], ranges[1], ranges[2]],
  };
}

const _chunkOceanCol = new THREE.Color('#1B6B93');
const _chunkYellowCol = new THREE.Color(WORLD_TERRAIN_YELLOW);
const _chunkTmpCol = new THREE.Color();
const _chunkRegionColMap = new Map<number, THREE.Color>();
const _chunkAcc = new Float32Array(10);
const _chunkWmScratch: WorldMapSample = { land: 0, regionCode: 0, isBorder: false };

export type TerrainBrushArea =
  | { x: number; z: number; radius: number }
  | { minX: number; maxX: number; minZ: number; maxZ: number };

export class ChunkedTerrainSystem {
  public readonly group: THREE.Group;
  public readonly worldRadius: number;
  public readonly renderStep: number;
  public readonly terrainRenderSize: number;
  private readonly chunkCells: number;
  private readonly chunkStride: number;
  private readonly surfaceVertCount: number;
  private readonly skirtEdgeLen: number;
  private readonly totalChunkVerts: number;
  private readonly chunks: TerrainChunkNode[] = [];
  private readonly sharedIndices: SharedChunkIndexBundle;
  private lastCamX = Number.NaN;
  private lastCamZ = Number.NaN;
  private lastQualityTier: TerrainQualityTier = 'balanced';
  private isFreeform: boolean;
  private material: THREE.Material;

  constructor(
    terrain: TerrainData,
    material: THREE.Material,
    isFreeform: boolean,
    worldRadius: number,
    worldMapContext?: TerrainWorldMapContext
  ) {
    this.group = new THREE.Group();
    this.group.name = 'chunked-terrain-root';
    this.material = material;
    this.isFreeform = isFreeform;
    this.worldRadius = worldRadius;
    // On iOS Safari/WebKit, 36 cells/chunk (divisible by 1, 2, 4) cuts terrain CPU+GPU vertex memory by 73% (~55MB saved)
    this.chunkCells = isIOSDevice() ? 36 : TERRAIN_CHUNK_CELLS;
    this.chunkStride = this.chunkCells + 1;
    this.surfaceVertCount = this.chunkStride * this.chunkStride;
    this.skirtEdgeLen = this.chunkStride;
    this.totalChunkVerts = this.surfaceVertCount + this.skirtEdgeLen * 4;
    this.terrainRenderSize = TERRAIN_CHUNK_GRID * this.chunkCells;
    this.renderStep = (2 * worldRadius) / this.terrainRenderSize;
    this.sharedIndices = buildSharedChunkIndexBundle(this.chunkCells);

    const chunkWorldSpan = (2 * worldRadius) / TERRAIN_CHUNK_GRID;
    const isWorldMap = worldMapContext?.mode === 'worldMap' && Boolean(worldMapContext.worldMap);
    const shoreRadius = getTerrainShoreRadius(terrain);
    const shorePadSq = Math.pow(shoreRadius + chunkWorldSpan * 0.85, 2);

    for (let cz = 0; cz < TERRAIN_CHUNK_GRID; cz++) {
      const minZ = -worldRadius + cz * chunkWorldSpan;
      const maxZ = minZ + chunkWorldSpan;
      const centerZ = (minZ + maxZ) * 0.5;

      for (let cx = 0; cx < TERRAIN_CHUNK_GRID; cx++) {
        const minX = -worldRadius + cx * chunkWorldSpan;
        const maxX = minX + chunkWorldSpan;
        const centerX = (minX + maxX) * 0.5;

        // Skip chunks far outside classic circular islands
        if (!isFreeform && !isWorldMap) {
          const nearX = Math.max(minX, Math.min(0, maxX));
          const nearZ = Math.max(minZ, Math.min(0, maxZ));
          if (nearX * nearX + nearZ * nearZ > shorePadSq) continue;
        }

        const totalVerts = this.totalChunkVerts;
        const positions = new Float32Array(totalVerts * 3);
        const normals = new Float32Array(totalVerts * 3);
        const colors = new Float32Array(totalVerts * 3);
        const w0 = new Float32Array(totalVerts * 4);
        const w1 = new Float32Array(totalVerts * 3);
        const w2 = new Float32Array(totalVerts * 3);
        const weather0 = new Float32Array(totalVerts * 4);
        const weather1 = new Float32Array(totalVerts * 3);

        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        geometry.setAttribute('aW0', new THREE.BufferAttribute(w0, 4));
        geometry.setAttribute('aW1', new THREE.BufferAttribute(w1, 3));
        geometry.setAttribute('aW2', new THREE.BufferAttribute(w2, 3));
        geometry.setAttribute('aWeather0', new THREE.BufferAttribute(weather0, 4));
        geometry.setAttribute('aWeather1', new THREE.BufferAttribute(weather1, 3));
        geometry.setIndex(new THREE.BufferAttribute(this.sharedIndices.indexAttr.array as Uint16Array, 1));
        geometry.setDrawRange(this.sharedIndices.ranges[0].start, this.sharedIndices.ranges[0].count);

        const mesh = new THREE.Mesh(geometry, material);
        mesh.receiveShadow = true;
        mesh.castShadow = false;
        mesh.frustumCulled = true;
        mesh.userData.isGround = true;
        mesh.userData.terrainChunk = { cx, cz };
        this.group.add(mesh);

        const node: TerrainChunkNode = {
          cx,
          cz,
          minX,
          maxX,
          minZ,
          maxZ,
          centerX,
          centerY: 1.0,
          centerZ,
          currentLod: 0,
          customRanges: null,
          mesh,
          geometry,
          positions,
          normals,
          colors,
          w0,
          w1,
          w2,
          weather0,
          weather1,
        };
        this.populateChunk(node, terrain, worldMapContext);
        this.chunks.push(node);
      }
    }
  }

  public setMaterial(nextMat: THREE.Material): void {
    this.material = nextMat;
    for (let i = 0; i < this.chunks.length; i++) {
      this.chunks[i].mesh.material = nextMat;
    }
  }

  /**
   * Rebuilds only the 1..4 chunks touched by a sculpt/paint brush stroke (or all chunks if no bounds).
   */
  public updateFromTerrain(
    terrain: TerrainData,
    brushArea?: TerrainBrushArea,
    worldMapContext?: TerrainWorldMapContext
  ): number {
    this.isFreeform = Boolean(terrain.freeformWorld) || worldMapContext?.mode === 'worldMap';
    // Generous pad so neighbor chunks participating in 5x5 Gaussian blur & normal finite difference always update
    const pad = brushArea
      ? ('radius' in brushArea ? brushArea.radius : 0) + (this.renderStep * 4) + 16.0
      : 0;
    const minBx = brushArea
      ? ('minX' in brushArea ? brushArea.minX - pad : brushArea.x - pad)
      : -Infinity;
    const maxBx = brushArea
      ? ('maxX' in brushArea ? brushArea.maxX + pad : brushArea.x + pad)
      : Infinity;
    const minBz = brushArea
      ? ('minZ' in brushArea ? brushArea.minZ - pad : brushArea.z - pad)
      : -Infinity;
    const maxBz = brushArea
      ? ('maxZ' in brushArea ? brushArea.maxZ + pad : brushArea.z + pad)
      : Infinity;

    let updatedCount = 0;
    for (let i = 0; i < this.chunks.length; i++) {
      const ch = this.chunks[i];
      if (brushArea) {
        if (ch.maxX < minBx || ch.minX > maxBx || ch.maxZ < minBz || ch.minZ > maxBz) {
          continue;
        }
      }
      this.populateChunk(ch, terrain, worldMapContext);
      updatedCount++;
    }
    return updatedCount;
  }

  /**
   * Switches each chunk's active LOD drawRange with hysteresis based on camera distance and Quality Tier.
   */
  public updateLOD(cameraPos: THREE.Vector3, qualityTier: TerrainQualityTier = 'balanced'): void {
    const dxCam = cameraPos.x - this.lastCamX;
    const dzCam = cameraPos.z - this.lastCamZ;
    if (
      qualityTier === this.lastQualityTier &&
      dxCam * dxCam + dzCam * dzCam < 9.0
    ) {
      return;
    }
    this.lastCamX = cameraPos.x;
    this.lastCamZ = cameraPos.z;
    this.lastQualityTier = qualityTier;

    const worldScale = Math.max(1, this.worldRadius / 156);
    const thresh = resolveTerrainQualityThresholds(qualityTier);
    const d0 = thresh.lod0Dist * worldScale;
    const d1 = thresh.lod1Dist * worldScale;
    const hyst = 10 * worldScale;

    for (let i = 0; i < this.chunks.length; i++) {
      const ch = this.chunks[i];
      const d = Math.hypot(ch.centerX - cameraPos.x, ch.centerZ - cameraPos.z);
      let nextLod = ch.currentLod;

      if (ch.currentLod === 0) {
        if (d > d1 + hyst) nextLod = 2;
        else if (d > d0 + hyst) nextLod = 1;
      } else if (ch.currentLod === 1) {
        if (d < d0 - hyst) nextLod = 0;
        else if (d > d1 + hyst) nextLod = 2;
      } else {
        if (d < d0 - hyst) nextLod = 0;
        else if (d < d1 - hyst) nextLod = 1;
      }

      if (nextLod !== ch.currentLod) {
        ch.currentLod = nextLod;
        const r = (ch.customRanges ?? this.sharedIndices.ranges)[nextLod];
        ch.geometry.setDrawRange(r.start, r.count);
      }
    }
  }

  public sampleWaterDepthGrid(
    outData: Float32Array,
    size: number,
    worldRadius: number
  ): void {
    const maxIdx = size - 1;
    const worldDiameter = worldRadius * 2;
    // Fast lookup via terrain/positions when called on full world-map rebuild
    for (let row = 0; row <= maxIdx; row++) {
      const wz = -worldRadius + (row / maxIdx) * worldDiameter;
      const rowOff = row * size;
      for (let col = 0; col <= maxIdx; col++) {
        const wx = -worldRadius + (col / maxIdx) * worldDiameter;
        const h = this.sampleHeightApprox(wx, wz);
        const idx = (rowOff + col) * 4;
        outData[idx] = h;
        outData[idx + 1] = h;
        outData[idx + 2] = h;
        outData[idx + 3] = 1.0;
      }
    }
  }

  private sampleHeightApprox(x: number, z: number): number {
    const worldDiameter = this.worldRadius * 2;
    const u = Math.max(0, Math.min(0.9999, (x + this.worldRadius) / worldDiameter));
    const v = Math.max(0, Math.min(0.9999, (z + this.worldRadius) / worldDiameter));
    const cx = Math.floor(u * TERRAIN_CHUNK_GRID);
    const cz = Math.floor(v * TERRAIN_CHUNK_GRID);
    const chunk = this.chunks.find((c) => c.cx === cx && c.cz === cz);
    if (!chunk) return IslandTerrain.seaFloor;
    const lc = Math.min(
      this.chunkCells,
      Math.max(0, Math.round((u * TERRAIN_CHUNK_GRID - cx) * this.chunkCells))
    );
    const lr = Math.min(
      this.chunkCells,
      Math.max(0, Math.round((v * TERRAIN_CHUNK_GRID - cz) * this.chunkCells))
    );
    return chunk.positions[(lr * this.chunkStride + lc) * 3 + 1];
  }

  private populateChunk(
    chunk: TerrainChunkNode,
    terrain: TerrainData,
    worldMapContext?: TerrainWorldMapContext
  ): void {
    const srcSize = terrain.size;
    const srcWidth = srcSize + 1;
    const worldRadius = this.worldRadius;
    const step = this.renderStep;
    const hasWeathering =
      Boolean(terrain.weathering) && terrain.weathering!.length === srcWidth * srcWidth;
    const selectTexArr = terrain.selectedTextureMask;
    const selectGrassArr = terrain.selectedGrassMask;
    const selectWaterArr = terrain.selectedWaterMask;
    const hasSelectMask =
      (Boolean(selectTexArr) && selectTexArr!.length === srcWidth * srcWidth) ||
      (Boolean(selectGrassArr) && selectGrassArr!.length === srcWidth * srcWidth) ||
      (Boolean(selectWaterArr) && selectWaterArr!.length === srcWidth * srcWidth);
    const underlayerArr = terrain.grassUnderlayerGrid;
    const hasUnderlayerGrid =
      Boolean(underlayerArr) && underlayerArr!.length === srcWidth * srcWidth;

    const wm = worldMapContext?.worldMap;
    const isWorldMap = worldMapContext?.mode === 'worldMap' && Boolean(wm);
    const activeRegionCode = worldMapContext?.activeRegionCode ?? 0;
    const activeOriginX = worldMapContext?.activeRegionOrigin?.[0] ?? 0;
    const activeOriginZ = worldMapContext?.activeRegionOrigin?.[1] ?? 0;
    const checkOtherLand = worldMapContext?.mode === 'land' && Boolean(wm) && activeRegionCode > 0;

    if (isWorldMap && wm) {
      _chunkRegionColMap.clear();
      for (const r of wm.regions) {
        _chunkRegionColMap.set(r.code, new THREE.Color(r.colorHex));
      }
    }

    const { positions, normals, colors, w0, w1, w2, weather0, weather1 } = chunk;
    const chunkCells = this.chunkCells;
    const chunkStride = this.chunkStride;
    const terrainRenderSize = this.terrainRenderSize;
    const globalRowStart = chunk.cz * chunkCells;
    const globalColStart = chunk.cx * chunkCells;

    let minY = Infinity;
    let maxY = -Infinity;

    const cutouts = !isWorldMap ? getCavePortalCutouts(terrain) : [];
    const chunkCutouts = cutouts.filter(
      (c) =>
        c.cx + c.radius + 3.2 >= chunk.minX &&
        c.cx - c.radius - 3.2 <= chunk.maxX &&
        c.cz + c.radius + 3.2 >= chunk.minZ &&
        c.cz - c.radius - 3.2 <= chunk.maxZ
    );
    const archCutouts = chunkCutouts.filter((c) => c.kind === 'archPortal');

    const samplePortalAdjustedH = (wx: number, wz: number): number => {
      let hVal = sampleTerrainHeight(terrain, wx, wz);
      for (let ci = 0; ci < archCutouts.length; ci++) {
        const c = archCutouts[ci];
        const dx = wx - c.cx;
        const dz = wz - c.cz;
        if (Math.abs(dx) > c.radius + 3.5 || Math.abs(dz) > c.radius + 3.5) continue;
        const outX = c.outX ?? 0;
        const outZ = c.outZ ?? 1;
        const rx = c.rx ?? -outZ;
        const rz = c.rz ?? outX;
        const fwd = dx * outX + dz * outZ;
        if (fwd < -0.75 || fwd > 3.2) continue;
        const absLat = Math.abs(dx * rx + dz * rz);
        const floorY = c.floorY ?? 0;
        if (hVal <= floorY) continue;
        const latLimit =
          fwd <= ARCH_MAX_FWD ? getArchPortalSlice(c, fwd).cullR : c.halfW * 1.1;
        if (absLat >= latLimit) continue;
        const archRoofY = getArchPortalRoofY(c, Math.min(ARCH_MAX_FWD, fwd), absLat);
        // Preserve mountain brow vertices above the arch roof behind/at the portal collar
        if (fwd <= 0.35 && hVal > archRoofY) continue;
        const latInner = c.halfW * 0.96;
        const latW =
          absLat <= latInner
            ? 1
            : 1 - Math.min(1, (absLat - latInner) / Math.max(0.15, latLimit - latInner));
        const latSmooth = latW * latW * (3 - 2 * latW);
        const fwdIn = fwd >= -0.35 ? 1 : Math.max(0, Math.min(1, (fwd + 0.75) / 0.4));
        const fwdOut = fwd <= 2.35 ? 1 : Math.max(0, Math.min(1, (3.2 - fwd) / 0.85));
        const w = latSmooth * fwdIn * fwdOut;
        if (w > 0) {
          hVal = hVal + (floorY - hVal) * w;
        }
      }
      return hVal;
    };

    const sampleH = (wx: number, wz: number): number => {
      if (isWorldMap && wm) {
        const wmS = sampleWorldMapInto(wm, wx, wz, _chunkWmScratch);
        return wmS.land === 1 ? (wmS.isBorder ? 0.55 : IslandTerrain.baseTop) : IslandTerrain.seaFloor;
      }
      return archCutouts.length > 0 ? samplePortalAdjustedH(wx, wz) : sampleTerrainHeight(terrain, wx, wz);
    };

    for (let lr = 0; lr < chunkStride; lr++) {
      const grow = globalRowStart + lr;
      const vz = -worldRadius + grow * step;
      const srcFZ = (grow / terrainRenderSize) * srcSize;
      const baseR = Math.round(srcFZ);

      for (let lc = 0; lc < chunkStride; lc++) {
        const gcol = globalColStart + lc;
        const vx = -worldRadius + gcol * step;
        const idx = lr * chunkStride + lc;

        let h: number;
        let wmSample: WorldMapSample | null = null;
        if (isWorldMap && wm) {
          wmSample = sampleWorldMapInto(wm, vx, vz, _chunkWmScratch);
          h = wmSample.land === 1 ? (wmSample.isBorder ? 0.55 : IslandTerrain.baseTop) : IslandTerrain.seaFloor;
        } else {
          h = archCutouts.length > 0 ? samplePortalAdjustedH(vx, vz) : sampleTerrainHeight(terrain, vx, vz);
          if (checkOtherLand && wm) {
            wmSample = sampleWorldMapInto(wm, activeOriginX + vx, activeOriginZ + vz, _chunkWmScratch);
          }
        }

        if (h < minY) minY = h;
        if (h > maxY) maxY = h;

        positions[idx * 3] = vx;
        positions[idx * 3 + 1] = h;
        positions[idx * 3 + 2] = vz;

        // Cross-chunk seamless finite-difference normal computed in continuous world coordinates
        const hL = sampleH(vx - step, vz);
        const hR = sampleH(vx + step, vz);
        const hU = sampleH(vx, vz - step);
        const hD = sampleH(vx, vz + step);
        const nx = -(hR - hL) / (2 * step);
        const ny = 1.0;
        const nz = -(hD - hU) / (2 * step);
        const invLen = 1 / Math.hypot(nx, ny, nz);
        normals[idx * 3] = nx * invLen;
        normals[idx * 3 + 1] = ny * invLen;
        normals[idx * 3 + 2] = nz * invLen;

        const srcFX = (gcol / terrainRenderSize) * srcSize;
        const baseC = Math.round(srcFX);

        const centerL = terrain.layers[baseR * srcWidth + baseC] ?? 0;
        let isUniform = centerL >= 0 && centerL < 10;
        if (isUniform) {
          for (let dr = -3; dr <= 3 && isUniform; dr++) {
            const nr = Math.max(0, Math.min(srcSize, baseR + dr));
            const rowOff = nr * srcWidth;
            for (let dc = -3; dc <= 3; dc++) {
              const nc = Math.max(0, Math.min(srcSize, baseC + dc));
              if ((terrain.layers[rowOff + nc] ?? 0) !== centerL) {
                isUniform = false;
                break;
              }
            }
          }
        }

        if (isUniform) {
          w0[idx * 4 + 0] = centerL === 0 ? 1 : 0;
          w0[idx * 4 + 1] = centerL === 1 ? 1 : 0;
          w0[idx * 4 + 2] = centerL === 2 ? 1 : 0;
          w0[idx * 4 + 3] = centerL === 3 ? 1 : 0;
          w1[idx * 3 + 0] = centerL === 4 ? 1 : 0;
          w1[idx * 3 + 1] = centerL === 5 ? 1 : 0;
          w1[idx * 3 + 2] = centerL === 6 ? 1 : 0;
          w2[idx * 3 + 0] = centerL === 7 ? 1 : 0;
          w2[idx * 3 + 1] = centerL === 8 ? 1 : 0;
          w2[idx * 3 + 2] = centerL === 9 ? 1 : 0;
        } else {
          for (let k = 0; k < 10; k++) _chunkAcc[k] = 0;
          let totalW = 0;
          // Continuous sub-cell Gaussian kernel centered at exact (srcFX, srcFZ) so diagonal & curved edges never stair-step
          const invTwoSigmaSq = 1 / (2 * 1.25 * 1.25);
          for (let dr = -3; dr <= 3; dr++) {
            const nr = Math.max(0, Math.min(srcSize, baseR + dr));
            const dz = (baseR + dr) - srcFZ;
            const wy = Math.exp(-(dz * dz) * invTwoSigmaSq);
            const rowOff = nr * srcWidth;
            for (let dc = -3; dc <= 3; dc++) {
              const nc = Math.max(0, Math.min(srcSize, baseC + dc));
              const dx = (baseC + dc) - srcFX;
              const wt = wy * Math.exp(-(dx * dx) * invTwoSigmaSq);
              const l = terrain.layers[rowOff + nc] ?? 0;
              if (l >= 0 && l < 10) {
                _chunkAcc[l] += wt;
                totalW += wt;
              }
            }
          }
          const inv = totalW > 0 ? 1 / totalW : 1;
          w0[idx * 4 + 0] = _chunkAcc[0] * inv;
          w0[idx * 4 + 1] = _chunkAcc[1] * inv;
          w0[idx * 4 + 2] = _chunkAcc[2] * inv;
          w0[idx * 4 + 3] = _chunkAcc[3] * inv;
          w1[idx * 3 + 0] = _chunkAcc[4] * inv;
          w1[idx * 3 + 1] = _chunkAcc[5] * inv;
          w1[idx * 3 + 2] = _chunkAcc[6] * inv;
          w2[idx * 3 + 0] = _chunkAcc[7] * inv;
          w2[idx * 3 + 1] = _chunkAcc[8] * inv;
          w2[idx * 3 + 2] = _chunkAcc[9] * inv;
        }

        if (isWorldMap && wmSample) {
          if (wmSample.land === 0) {
            _chunkTmpCol.copy(_chunkOceanCol);
          } else {
            const regCol = wmSample.regionCode > 0 ? _chunkRegionColMap.get(wmSample.regionCode) : undefined;
            _chunkTmpCol.copy(regCol ?? _chunkYellowCol);
            if (wmSample.isBorder) _chunkTmpCol.multiplyScalar(0.74);
          }
          colors[idx * 3] = _chunkTmpCol.r;
          colors[idx * 3 + 1] = _chunkTmpCol.g;
          colors[idx * 3 + 2] = _chunkTmpCol.b;
        } else if (checkOtherLand && wmSample) {
          const distFromCenter = Math.hypot(vx, vz);
          const isDefinitelyActiveLand = distFromCenter < worldRadius * 0.88 && h > IslandTerrain.waterLevel - 0.2;
          const isOther =
            !isDefinitelyActiveLand &&
            wmSample.land === 1 &&
            wmSample.regionCode > 0 &&
            wmSample.regionCode !== activeRegionCode
              ? 1.0
              : 0.0;
          colors[idx * 3] = isOther;
          colors[idx * 3 + 1] = isOther;
          colors[idx * 3 + 2] = isOther;
        } else {
          const shade = THREE.MathUtils.clamp(0.92 + h * 0.017, 0.82, 1.14);
          colors[idx * 3] = shade;
          colors[idx * 3 + 1] = shade;
          colors[idx * 3 + 2] = shade;
        }

        if (hasWeathering) {
          const ws = sampleTerrainWeathering(terrain, vx, vz);
          weather0[idx * 4 + 0] = ws.moss;
          weather0[idx * 4 + 1] = ws.cracks;
          weather0[idx * 4 + 2] = ws.scorch;
          weather0[idx * 4 + 3] = ws.mud;
          weather1[idx * 3 + 0] = ws.frost;
        } else {
          weather0[idx * 4 + 0] = 0;
          weather0[idx * 4 + 1] = 0;
          weather0[idx * 4 + 2] = 0;
          weather0[idx * 4 + 3] = 0;
          weather1[idx * 3 + 0] = 0;
        }

        const r0 = Math.max(0, Math.min(srcSize, Math.floor(srcFZ)));
        const r1 = Math.min(srcSize, r0 + 1);
        const c0 = Math.max(0, Math.min(srcSize, Math.floor(srcFX)));
        const c1 = Math.min(srcSize, c0 + 1);
        const ty = srcFZ - r0;
        const tx = srcFX - c0;
        const i00 = r0 * srcWidth + c0;
        const i10 = r0 * srcWidth + c1;
        const i01 = r1 * srcWidth + c0;
        const i11 = r1 * srcWidth + c1;

        if (hasSelectMask) {
          const sampleMaskCell = (cellIdx: number): number => {
            const mt = selectTexArr?.[cellIdx] ?? 0;
            const mg = selectGrassArr?.[cellIdx] ?? 0;
            const mw = selectWaterArr?.[cellIdx] ?? 0;
            return Math.max(mt, mg, mw);
          };
          const m00 = sampleMaskCell(i00);
          const m10 = sampleMaskCell(i10);
          const m01 = sampleMaskCell(i01);
          const m11 = sampleMaskCell(i11);
          const mTop = m00 + (m10 - m00) * tx;
          const mBot = m01 + (m11 - m01) * tx;
          weather1[idx * 3 + 1] = mTop + (mBot - mTop) * ty;
        } else {
          weather1[idx * 3 + 1] = 0;
        }

        if (hasUnderlayerGrid && underlayerArr) {
          const u00 = underlayerArr[i00] ?? 1.0;
          const u10 = underlayerArr[i10] ?? 1.0;
          const u01 = underlayerArr[i01] ?? 1.0;
          const u11 = underlayerArr[i11] ?? 1.0;
          const uTop = u00 + (u10 - u00) * tx;
          const uBot = u01 + (u11 - u01) * tx;
          weather1[idx * 3 + 2] = uTop + (uBot - uTop) * ty;
        } else {
          weather1[idx * 3 + 2] = 1.0;
        }
      }
    }

    // Copy boundary vertex attributes into the 4 skirt vertex strips dropped by SKIRT_DROP_METERS
    const copySkirtVertex = (srcIdx: number, dstIdx: number) => {
      positions[dstIdx * 3] = positions[srcIdx * 3];
      positions[dstIdx * 3 + 1] = positions[srcIdx * 3 + 1] - SKIRT_DROP_METERS;
      positions[dstIdx * 3 + 2] = positions[srcIdx * 3 + 2];

      normals[dstIdx * 3] = normals[srcIdx * 3];
      normals[dstIdx * 3 + 1] = normals[srcIdx * 3 + 1];
      normals[dstIdx * 3 + 2] = normals[srcIdx * 3 + 2];

      colors[dstIdx * 3] = colors[srcIdx * 3];
      colors[dstIdx * 3 + 1] = colors[srcIdx * 3 + 1];
      colors[dstIdx * 3 + 2] = colors[srcIdx * 3 + 2];

      w0[dstIdx * 4 + 0] = w0[srcIdx * 4 + 0];
      w0[dstIdx * 4 + 1] = w0[srcIdx * 4 + 1];
      w0[dstIdx * 4 + 2] = w0[srcIdx * 4 + 2];
      w0[dstIdx * 4 + 3] = w0[srcIdx * 4 + 3];

      w1[dstIdx * 3 + 0] = w1[srcIdx * 3 + 0];
      w1[dstIdx * 3 + 1] = w1[srcIdx * 3 + 1];
      w1[dstIdx * 3 + 2] = w1[srcIdx * 3 + 2];

      w2[dstIdx * 3 + 0] = w2[srcIdx * 3 + 0];
      w2[dstIdx * 3 + 1] = w2[srcIdx * 3 + 1];
      w2[dstIdx * 3 + 2] = w2[srcIdx * 3 + 2];

      weather0[dstIdx * 4 + 0] = weather0[srcIdx * 4 + 0];
      weather0[dstIdx * 4 + 1] = weather0[srcIdx * 4 + 1];
      weather0[dstIdx * 4 + 2] = weather0[srcIdx * 4 + 2];
      weather0[dstIdx * 4 + 3] = weather0[srcIdx * 4 + 3];
      weather1[dstIdx * 3 + 0] = weather1[srcIdx * 3 + 0];
      weather1[dstIdx * 3 + 1] = weather1[srcIdx * 3 + 1];
      weather1[dstIdx * 3 + 2] = weather1[srcIdx * 3 + 2];
    };

    const skirtTopStart = this.surfaceVertCount;
    const skirtBottomStart = this.surfaceVertCount + this.skirtEdgeLen;
    const skirtLeftStart = this.surfaceVertCount + this.skirtEdgeLen * 2;
    const skirtRightStart = this.surfaceVertCount + this.skirtEdgeLen * 3;
    const botRowOff = chunkCells * chunkStride;

    for (let i = 0; i < chunkStride; i++) {
      copySkirtVertex(i, skirtTopStart + i);
      copySkirtVertex(botRowOff + i, skirtBottomStart + i);
      copySkirtVertex(i * chunkStride, skirtLeftStart + i);
      copySkirtVertex(i * chunkStride + chunkCells, skirtRightStart + i);
    }

    // Punch clean cave entrance portals on chunks overlapping open cave mouths while sharing indices everywhere else
    if (chunkCutouts.length > 0) {
      const bundle = buildFilteredChunkIndexBundle(positions, chunkCutouts, chunkCells);
      chunk.customRanges = bundle.ranges;
      chunk.geometry.setIndex(bundle.indexAttr);
      const rActive = bundle.ranges[chunk.currentLod];
      chunk.geometry.setDrawRange(rActive.start, rActive.count);
    } else if (chunk.customRanges !== null) {
      chunk.customRanges = null;
      chunk.geometry.setIndex(new THREE.BufferAttribute(this.sharedIndices.indexAttr.array as Uint16Array, 1));
      const rActive = this.sharedIndices.ranges[chunk.currentLod];
      chunk.geometry.setDrawRange(rActive.start, rActive.count);
    }

    chunk.centerY = (minY + maxY) * 0.5;
    // Only steep cliff/mountain chunks (>12m vertical relief) cast shadows onto lower valleys;
    // gentle hills self-shadow needlessly and inflate CSM shadow-pass triangle counts.
    chunk.mesh.castShadow = !isWorldMap && (maxY - minY) > 12.0;
    chunk.geometry.attributes.position.needsUpdate = true;
    chunk.geometry.attributes.normal.needsUpdate = true;
    chunk.geometry.attributes.color.needsUpdate = true;
    chunk.geometry.attributes.aW0.needsUpdate = true;
    chunk.geometry.attributes.aW1.needsUpdate = true;
    chunk.geometry.attributes.aW2.needsUpdate = true;
    chunk.geometry.attributes.aWeather0.needsUpdate = true;
    chunk.geometry.attributes.aWeather1.needsUpdate = true;
    chunk.geometry.computeBoundingBox();
    chunk.geometry.computeBoundingSphere();

    // Maintain O(log N) MeshBVH on LOD0 surface range for fast sculpting & Play Mode raycasting
    initBvhAcceleration();
    const bvhGeo = chunk.geometry as THREE.BufferGeometry & {
      boundsTree?: unknown;
      computeBoundsTree?: (opts?: Record<string, unknown>) => void;
      disposeBoundsTree?: () => void;
    };
    if (bvhGeo.boundsTree && typeof bvhGeo.disposeBoundsTree === 'function') {
      bvhGeo.disposeBoundsTree();
    }
    if (typeof bvhGeo.computeBoundsTree === 'function') {
      try {
        const lod0 = (chunk.customRanges ?? this.sharedIndices.ranges)[0];
        bvhGeo.computeBoundsTree({
          range: { start: lod0.start, count: lod0.count },
          maxLeafSize: 16,
        });
      } catch {
        // Fallback safely to standard raycast
      }
    }
  }

  public dispose(): void {
    disposeObjectBVH(this.group);
    for (let i = 0; i < this.chunks.length; i++) {
      this.chunks[i].geometry.dispose();
    }
    this.chunks.length = 0;
  }
}

export function computeEffectiveWorldMapRadius(worldMap?: WorldMapData): number {
  return getWorldMapRadius(worldMap);
}

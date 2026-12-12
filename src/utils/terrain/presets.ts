import { catmullRom1D, quinticSmooth } from './core';
import type {
  BoardPoint,
  PlatformMotionType,
  RoadSpline,
  ScatterItem,
  TerrainData,
  WaterBodyConfig,
} from '../../types/maker';
import {
  MountainCave,
  toMountainCaveLocal,
  fromMountainCaveLocal,
  isLocalInsideMountainCave,
  isNearMountainCaveEntrance,
  IslandTerrain,
  IslandRiver,
  getTerrainRadius,
  uid,
  applyMountainCaveToTerrain,
  createDefaultDirtAndRoadConfig,
  createInitialTerrain,
  ensureUpgradedTerrain,
  evaluateRoadCrossSectionOffset,
  resolveRoadEdgeBounds,
} from './core';

export const PlatformMotion = {
  presets: [
    { id: 'stoneLift', title: 'Stone lift' },
    { id: 'swingingBridge', title: 'Swinging bridge' },
    { id: 'spinningDisc', title: 'Spinning disc' },
    { id: 'jungleVine', title: 'Jungle canopy platform' },
    { id: 'bouncePad', title: 'Giant bounce pad' },
    { id: 'crumbleStone', title: 'Mossy ledge' },
    { id: 'sawWheel', title: 'Spinning saw wheel' },
  ] as const,

  hover(preset: string): number {
    if (preset === 'spinningDisc' || preset === 'sawWheel') return 0.45;
    if (preset === 'bouncePad') return 0.15;
    return 0.55;
  },

  halfExtent(preset: string): number {
    if (preset === 'swingingBridge' || preset === 'jungleVine') return 1.45;
    if (preset === 'spinningDisc' || preset === 'sawWheel') return 1.25;
    if (preset === 'bouncePad') return 1.1;
    return 1.2;
  },

  pose(
    time: number,
    start: [number, number, number],
    end: [number, number, number],
    speed: number,
    wait: number,
    spinOrMotion: boolean | PlatformMotionType
  ): { position: [number, number, number]; yaw: number; swingAngle?: number } {
    const motion: PlatformMotionType =
      typeof spinOrMotion === 'boolean'
        ? spinOrMotion
          ? 'spin'
          : 'slide'
        : spinOrMotion;

    if (motion === 'spin') {
      const yaw = (time * Math.max(0.2, speed) * 1.4) % (Math.PI * 2);
      return { position: start, yaw };
    }

    if (motion === 'pendulum') {
      const freq = Math.max(0.25, speed * 0.7);
      const phase = Math.sin(time * freq * 2.0);
      const radiusX = Math.abs(end[0] - start[0]) > 0.2 ? end[0] - start[0] : 3.2;
      const arcDrop = Math.abs(Math.cos(phase * 0.65)) * 0.65 - 0.65;
      return {
        position: [start[0] + phase * radiusX, start[1] + arcDrop, start[2]],
        yaw: 0,
        swingAngle: phase * 0.38,
      };
    }

    const effEnd: [number, number, number] =
      motion === 'vertical' && Math.hypot(end[0] - start[0], end[1] - start[1], end[2] - start[2]) <= 0.1
        ? [start[0], start[1] + 4.4, start[2]]
        : end;

    const dx = effEnd[0] - start[0];
    const dy = effEnd[1] - start[1];
    const dz = effEnd[2] - start[2];
    const dist = Math.hypot(dx, dy, dz);
    if (dist <= 0.05) return { position: start, yaw: 0 };

    const travel = dist / Math.max(0.15, speed);
    const pause = Math.max(0, wait);
    const cycle = Math.max(0.2, travel * 2 + pause * 2);
    const t = Math.max(0, time) % cycle;

    const smooth = (v: number) => {
      const c = Math.min(1, Math.max(0, v));
      return c * c * (3 - 2 * c);
    };

    let fraction = 0;
    if (t < travel) {
      fraction = smooth(t / travel);
    } else if (t < travel + pause) {
      fraction = 1;
    } else if (t < travel * 2 + pause) {
      fraction = 1 - smooth((t - travel - pause) / travel);
    }
    return {
      position: [
        start[0] + dx * fraction,
        start[1] + dy * fraction,
        start[2] + dz * fraction,
      ],
      yaw: 0,
    };
  },
};

export interface SplineSample {
  x: number;
  z: number;
  tx: number;
  tz: number;
}

function samplePolylineSpline(waypoints: [number, number][], totalSamples = 140): SplineSample[] {
  if (waypoints.length < 2) return [];
  const raw: { x: number; z: number }[] = [];
  const segs = waypoints.length - 1;
  for (let i = 0; i < totalSamples; i++) {
    const u = (i / (totalSamples - 1)) * segs;
    const idx = Math.min(segs - 1, Math.floor(u));
    const t = u - idx;
    const p0 = waypoints[Math.max(0, idx - 1)];
    const p1 = waypoints[idx];
    const p2 = waypoints[idx + 1];
    const p3 = waypoints[Math.min(segs, idx + 2)];
    raw.push({
      x: catmullRom1D(p0[0], p1[0], p2[0], p3[0], t),
      z: catmullRom1D(p0[1], p1[1], p2[1], p3[1], t),
    });
  }
  return raw.map((pt, i) => {
    const prev = raw[Math.max(0, i - 1)];
    const next = raw[Math.min(raw.length - 1, i + 1)];
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.max(0.001, Math.hypot(dx, dz));
    return { x: pt.x, z: pt.z, tx: dx / len, tz: dz / len };
  });
}

function distToSpline(samples: SplineSample[], x: number, z: number): number {
  let bestSq = Number.POSITIVE_INFINITY;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const dx = s.x - x;
    const dz = s.z - z;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestSq) bestSq = dSq;
  }
  return Math.sqrt(bestSq);
}

/**
 * Spatial hash grid over one or more road splines for O(1) exact `isNearAnyRoad(x, z, tol)` checks.
 */
function buildSplineProximityTester(splines: SplineSample[][], cellSize = 14) {
  const buckets = new Map<number, number[]>();
  const packKey = (gx: number, gz: number) => ((gx + 32768) << 16) | ((gz + 32768) & 0xffff);
  const invCell = 1 / cellSize;
  for (let sIdx = 0; sIdx < splines.length; sIdx++) {
    const samples = splines[sIdx];
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const gx = Math.floor(s.x * invCell);
      const gz = Math.floor(s.z * invCell);
      const key = packKey(gx, gz);
      let arr = buckets.get(key);
      if (!arr) {
        arr = [];
        buckets.set(key, arr);
      }
      arr.push(s.x, s.z);
    }
  }
  return (x: number, z: number, tol: number): boolean => {
    if (tol <= 0) return false;
    const tolSq = tol * tol;
    const gx0 = Math.floor((x - tol) * invCell);
    const gx1 = Math.floor((x + tol) * invCell);
    const gz0 = Math.floor((z - tol) * invCell);
    const gz1 = Math.floor((z + tol) * invCell);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const arr = buckets.get(packKey(gx, gz));
        if (!arr) continue;
        for (let i = 0; i < arr.length; i += 2) {
          const dx = arr[i] - x;
          const dz = arr[i + 1] - z;
          if (dx * dx + dz * dz < tolSq) return true;
        }
      }
    }
    return false;
  };
}

function carveRoadCorridor(
  heights: number[],
  layers: number[],
  samples: SplineSample[],
  innerHalfW: number,
  outerHalfW: number,
  layerIdx: number,
  recessDepth = 0.28,
  minSafeHeight = IslandTerrain.waterLevel + 0.55,
  terrainSize = IslandTerrain.gridSize,
  worldRadius = IslandTerrain.radius
) {
  if (samples.length === 0) return;
  const size = terrainSize;
  const width = size + 1;
  const step = (2 * worldRadius) / size;
  const invStep = 1 / step;
  const outerHalfWSq = outerHalfW * outerHalfW;

  // Compute tight bounding box of the spline padded by outerHalfW
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    if (s.x < minX) minX = s.x;
    if (s.x > maxX) maxX = s.x;
    if (s.z < minZ) minZ = s.z;
    if (s.z > maxZ) maxZ = s.z;
  }
  const bCol0 = Math.max(0, Math.floor((minX - outerHalfW + worldRadius) * invStep));
  const bCol1 = Math.min(size, Math.ceil((maxX + outerHalfW + worldRadius) * invStep));
  const bRow0 = Math.max(0, Math.floor((minZ - outerHalfW + worldRadius) * invStep));
  const bRow1 = Math.min(size, Math.ceil((maxZ + outerHalfW + worldRadius) * invStep));
  if (bCol0 > bCol1 || bRow0 > bRow1) return;

  const boxW = bCol1 - bCol0 + 1;
  const boxH = bRow1 - bRow0 + 1;
  const minDistSq = new Float32Array(boxW * boxH);
  minDistSq.fill(Number.POSITIVE_INFINITY);
  const touched: number[] = [];

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const c0 = Math.max(bCol0, Math.floor((s.x - outerHalfW + worldRadius) * invStep));
    const c1 = Math.min(bCol1, Math.ceil((s.x + outerHalfW + worldRadius) * invStep));
    const r0 = Math.max(bRow0, Math.floor((s.z - outerHalfW + worldRadius) * invStep));
    const r1 = Math.min(bRow1, Math.ceil((s.z + outerHalfW + worldRadius) * invStep));
    for (let row = r0; row <= r1; row++) {
      const vz = -worldRadius + row * step;
      const dz = vz - s.z;
      const dzSq = dz * dz;
      const rowOff = (row - bRow0) * boxW;
      for (let col = c0; col <= c1; col++) {
        const vx = -worldRadius + col * step;
        const dx = vx - s.x;
        const dSq = dx * dx + dzSq;
        if (dSq > outerHalfWSq) continue;
        const bIdx = rowOff + (col - bCol0);
        if (dSq < minDistSq[bIdx]) {
          if (minDistSq[bIdx] === Number.POSITIVE_INFINITY) touched.push(bIdx);
          minDistSq[bIdx] = dSq;
        }
      }
    }
  }

  for (let t = 0; t < touched.length; t++) {
    const bIdx = touched[t];
    const localRow = Math.floor(bIdx / boxW);
    const localCol = bIdx - localRow * boxW;
    const row = bRow0 + localRow;
    const col = bCol0 + localCol;
    const vx = -worldRadius + col * step;
    const vz = -worldRadius + row * step;
    const rDist = IslandRiver.distanceTo(vx, vz);
    if (rDist < 6.4) continue;
    const d = Math.sqrt(minDistSq[bIdx]);
    const idx = row * width + col;
    if (d <= innerHalfW) {
      const u = d / Math.max(0.001, innerHalfW);
      // Sunken centre rut deepest along the middle of the road
      const centerTrough = recessDepth * (1.28 - 0.36 * u * u);
      heights[idx] = Math.max(minSafeHeight, heights[idx] - centerTrough);
      // Worn, darker dirt layer (8) in the road centre; standard road dirt (6) along outer track
      layers[idx] = layerIdx === 6 && u <= 0.54 ? 8 : layerIdx;
    } else {
      const s = (d - innerHalfW) / Math.max(0.001, outerHalfW - innerHalfW);
      // Transition from sunken edge up onto raised road shoulders before feathering back into surrounding terrain
      const edgeDip = s < 0.24 ? (1 - s / 0.24) * recessDepth * 0.45 : 0;
      const shoulderPhase = Math.max(0, Math.min(1, (s - 0.12) / 0.88));
      const shoulderBerm = Math.sin(shoulderPhase * Math.PI) * (1 - shoulderPhase * 0.28) * Math.max(0.12, recessDepth * 0.65);
      heights[idx] = Math.max(minSafeHeight, heights[idx] - edgeDip + shoulderBerm);
      if (s < 0.22) layers[idx] = layerIdx;
    }
  }
}

function levelPlazaCircle(
  heights: number[],
  layers: number[],
  cx: number,
  cz: number,
  flatRadius: number,
  blendRadius: number,
  targetH: number,
  layerIdx?: number,
  terrainSize = IslandTerrain.gridSize,
  worldRadius = IslandTerrain.radius
) {
  const size = terrainSize;
  const width = size + 1;
  const step = (2 * worldRadius) / size;
  const invStep = 1 / step;
  const blendSq = blendRadius * blendRadius;
  const r0 = Math.max(0, Math.floor((cz - blendRadius + worldRadius) * invStep));
  const r1 = Math.min(size, Math.ceil((cz + blendRadius + worldRadius) * invStep));
  const c0 = Math.max(0, Math.floor((cx - blendRadius + worldRadius) * invStep));
  const c1 = Math.min(size, Math.ceil((cx + blendRadius + worldRadius) * invStep));
  for (let row = r0; row <= r1; row++) {
    const vz = -worldRadius + row * step;
    const dz = vz - cz;
    const dzSq = dz * dz;
    const rowOff = row * width;
    for (let col = c0; col <= c1; col++) {
      const vx = -worldRadius + col * step;
      const dx = vx - cx;
      const dSq = dx * dx + dzSq;
      if (dSq > blendSq) continue;
      const d = Math.sqrt(dSq);
      const idx = rowOff + col;
      if (d <= flatRadius) {
        heights[idx] = targetH;
        if (layerIdx !== undefined) layers[idx] = layerIdx;
      } else {
        const s = quinticSmooth((d - flatRadius) / Math.max(0.01, blendRadius - flatRadius));
        heights[idx] = targetH * (1 - s) + heights[idx] * s;
        if (layerIdx !== undefined && s < 0.35) layers[idx] = layerIdx;
      }
    }
  }
}

function carveLakeBasin(
  heights: number[],
  layers: number[],
  cx: number,
  cz: number,
  rx: number,
  rz: number,
  bedHeight: number,
  terrainSize = IslandTerrain.gridSize,
  worldRadius = IslandTerrain.radius
) {
  const size = terrainSize;
  const width = size + 1;
  const step = (2 * worldRadius) / size;
  const invStep = 1 / step;
  const r0 = Math.max(0, Math.floor((cz - rz * 1.55 + worldRadius) * invStep));
  const r1 = Math.min(size, Math.ceil((cz + rz * 1.55 + worldRadius) * invStep));
  const c0 = Math.max(0, Math.floor((cx - rx * 1.55 + worldRadius) * invStep));
  const c1 = Math.min(size, Math.ceil((cx + rx * 1.55 + worldRadius) * invStep));
  for (let row = r0; row <= r1; row++) {
    const vz = -worldRadius + row * step;
    const uz = (vz - cz) / rz;
    const uzSq = uz * uz;
    const rowOff = row * width;
    for (let col = c0; col <= c1; col++) {
      const vx = -worldRadius + col * step;
      const ux = (vx - cx) / rx;
      const uSq = ux * ux + uzSq;
      if (uSq > 1.55 * 1.55) continue;
      const u = Math.sqrt(uSq);
      const idx = rowOff + col;
      if (u <= 0.72) {
        heights[idx] = bedHeight;
        layers[idx] = 1; // sandy lake bed
      } else {
        const t = quinticSmooth((u - 0.72) / (1.55 - 0.72));
        heights[idx] = bedHeight * (1 - t) + heights[idx] * t;
        if (u < 1.12) layers[idx] = 1; // sandy shoreline
        else if (u < 1.32 && layers[idx] === 0) layers[idx] = 4; // mossy bank
      }
    }
  }
}

export const BuddiesLandmarks = {
  get startWorld(): [number, number] { return [-112, 93]; },
  get caveMouthWorld(): [number, number] { return [MountainCave.x, MountainCave.z + 4.5]; },
  get caveInteriorWorld(): [number, number] { return fromMountainCaveLocal(0.6, -7.8); },
  get homeClearingWorld(): [number, number] { return [34, 92]; },
  get lakeCenterWorld(): [number, number] { return [-48, -62]; },
  get dockSpotWorld(): [number, number] { return [-31, -55]; },
  get campfireWorld(): [number, number] { return [-23, -46]; },
  get tavernWorld(): [number, number] { return [104, -71]; },
  get portalWorld(): [number, number] { return [115, -77]; },
  get startBoard(): BoardPoint { return IslandTerrain.worldToBoard(-112, 93); },
  get caveSignBoard(): BoardPoint { return IslandTerrain.worldToBoard(-90, 79); },
  get caveInteriorBoard(): BoardPoint { return IslandTerrain.worldToBoard(...fromMountainCaveLocal(0.6, -7.8)); },
  get homeSignBoard(): BoardPoint { return IslandTerrain.worldToBoard(-16, 63); },
  get homeCottageBoard(): BoardPoint { return IslandTerrain.worldToBoard(38, 96); },
  get porcupineBoard(): BoardPoint { return IslandTerrain.worldToBoard(31, 88); },
  get lakeSignBoard(): BoardPoint { return IslandTerrain.worldToBoard(6, 4); },
  get dockBoard(): BoardPoint { return IslandTerrain.worldToBoard(-31, -55); },
  get campfireBoard(): BoardPoint { return IslandTerrain.worldToBoard(-23, -46); },
  get vultureBoard(): BoardPoint { return IslandTerrain.worldToBoard(-27, -51); },
  get tavernBoard(): BoardPoint { return IslandTerrain.worldToBoard(104, -71); },
  get portalBoard(): BoardPoint { return IslandTerrain.worldToBoard(115, -77); },
};

export function createBuddiesTerrain(): TerrainData {
  const base = createInitialTerrain();
  const heights = base.heights.slice();
  const layers = base.layers.slice();

  // 1. Detour spur into the Mountain Cave mouth (SW trail -> cave)
  const caveSpur = samplePolylineSpline(
    [
      [-94, 83],
      [-86, 76],
      [MountainCave.x + 2, MountainCave.z + 5.5],
      [MountainCave.x, MountainCave.z + 1.5],
    ],
    60
  );
  carveRoadCorridor(heights, layers, caveSpur, 1.8, 3.8, 6, 0.2);

  // 2. Detour spur off-road South-Southeast to Porcupine's Home Clearing
  const homeSpur = samplePolylineSpline(
    [
      [-20, 62],
      [-2, 71],
      [17, 83],
      [33, 91],
    ],
    80
  );
  carveRoadCorridor(heights, layers, homeSpur, 1.9, 4.0, 6, 0.24);
  levelPlazaCircle(heights, layers, 35, 92, 11.5, 19.5, 1.45, 0);
  // Subtle sandy garden path inside clearing
  levelPlazaCircle(heights, layers, 32, 89, 5.2, 8.5, 1.45, 6);

  // 3. Long scenic Northern Detour off the main road to Whispering Forest Lake & Village Dock
  const lakeSpur = samplePolylineSpline(
    [
      [12, 0],
      [-4, -18],
      [-18, -38],
      [-28, -50],
    ],
    80
  );
  carveRoadCorridor(heights, layers, lakeSpur, 1.9, 4.1, 6, 0.25);

  // Carve shimmering natural Forest Lake basin below waterLevel (-1.65)
  carveLakeBasin(heights, layers, -48, -62, 22, 16, IslandTerrain.waterLevel - 1.75);
  // Level cozy lakeside Village Clearing beside the dock
  levelPlazaCircle(heights, layers, -24, -47, 9.0, 15.5, 1.15, 4);

  // 4. Final Destination Courtyard for Woodland Tavern + Feast Reward Altar
  levelPlazaCircle(heights, layers, 108, -73, 14.5, 23.0, 1.55, 5);

  // Add lush cattails/reeds/flowers around the lake & clearings while keeping paths/plazas clean
  const extraScatter: ScatterItem[] = [];
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const rx = -48 + Math.cos(a) * (20.5 + (i % 3) * 1.4);
    const rz = -62 + Math.sin(a) * (15.0 + (i % 3) * 1.2);
    // Keep dock & village approach clear
    if (Math.hypot(rx - -30, rz - -54) < 5.2) continue;
    extraScatter.push({
      id: uid(),
      kind: i % 3 === 0 ? 'cattail' : i % 3 === 1 ? 'reed' : 'fern',
      x: rx,
      z: rz,
      size: 0.95 + (i % 4) * 0.14,
      rotation: a,
    });
  }
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    extraScatter.push({
      id: uid(),
      kind: i % 2 === 0 ? 'flower' : 'berryBush',
      x: 35 + Math.cos(a) * 12.2,
      z: 92 + Math.sin(a) * 12.2,
      size: 0.9 + (i % 3) * 0.12,
      rotation: a * 1.3,
    });
  }

  const clearedScatter = base.scatter.filter((item) => {
    const isTree = item.kind === 'tree' || item.kind === 'pine' || item.kind === 'oak' || item.kind === 'birch';
    if (distToSpline(caveSpur, item.x, item.z) < (isTree ? 3.8 : 2.1)) return false;
    if (distToSpline(homeSpur, item.x, item.z) < (isTree ? 4.0 : 2.2)) return false;
    if (distToSpline(lakeSpur, item.x, item.z) < (isTree ? 4.2 : 2.2)) return false;
    if (Math.hypot(item.x - 35, item.z - 92) < (isTree ? 12.5 : 8.5)) return false;
    if (Math.hypot((item.x + 48) / 24, (item.z + 62) / 18) < 1.08) return false;
    if (Math.hypot(item.x - -24, item.z - -47) < (isTree ? 9.5 : 5.5)) return false;
    if (Math.hypot(item.x - 108, item.z - -73) < (isTree ? 15.5 : 9.0)) return false;
    return true;
  });

  return {
    ...base,
    heights,
    layers,
    scatter: [...clearedScatter, ...extraScatter],
    revision: base.revision + 1,
  };
}

export function applyRiverhavenVillageToTerrain(base: TerrainData): TerrainData {
  const heights = base.heights.slice();
  const layers = base.layers.slice();
  const terrainSize = base.size;
  const terrainRadius = getTerrainRadius(base);

  // Safe plaza leveling that never fills in the meandering river channel
  const levelDryPad = (
    cx: number,
    cz: number,
    flatRadius: number,
    blendRadius: number,
    targetH: number,
    layerIdx?: number,
    minRiverDist = 6.2
  ) => {
    const size = terrainSize;
    const width = size + 1;
    const worldRadius = terrainRadius;
    const step = (2 * worldRadius) / size;
    const invStep = 1 / step;
    const blendSq = blendRadius * blendRadius;
    const r0 = Math.max(0, Math.floor((cz - blendRadius + worldRadius) * invStep));
    const r1 = Math.min(size, Math.ceil((cz + blendRadius + worldRadius) * invStep));
    const c0 = Math.max(0, Math.floor((cx - blendRadius + worldRadius) * invStep));
    const c1 = Math.min(size, Math.ceil((cx + blendRadius + worldRadius) * invStep));
    for (let row = r0; row <= r1; row++) {
      const vz = -worldRadius + row * step;
      const dz = vz - cz;
      const dzSq = dz * dz;
      const rowOff = row * width;
      for (let col = c0; col <= c1; col++) {
        const vx = -worldRadius + col * step;
        const dx = vx - cx;
        const dSq = dx * dx + dzSq;
        if (dSq > blendSq) continue;
        const rDist = IslandRiver.distanceTo(vx, vz);
        if (rDist < minRiverDist) continue;
        const d = Math.sqrt(dSq);
        const idx = rowOff + col;
        const riverFade = rDist < minRiverDist + 3.0 ? quinticSmooth((rDist - minRiverDist) / 3.0) : 1.0;
        if (d <= flatRadius) {
          heights[idx] = targetH * riverFade + heights[idx] * (1 - riverFade);
          if (layerIdx !== undefined && riverFade > 0.55) layers[idx] = layerIdx;
        } else {
          const s = quinticSmooth((d - flatRadius) / Math.max(0.01, blendRadius - flatRadius));
          const w = (1 - s) * riverFade;
          heights[idx] = targetH * w + heights[idx] * (1 - w);
          if (layerIdx !== undefined && s < 0.32 && riverFade > 0.65) layers[idx] = layerIdx;
        }
      }
    }
  };

  // 1. Gently grade wide flat dry pads for all 2× Hanklin Village buildings, Market Plaza & Boulevard (~1.38m elevation)
  // Central Market Plaza cobblestone pocket (-7.5, 74.0)
  levelDryPad(-7.5, 74.0, 7.8, 12.6, 1.38, 6);
  levelDryPad(-7.5, 74.0, 5.4, 8.2, 1.38, 5);

  // North Row (Riverside) 2× shop & workshop pads neatly lining the swinging boulevard
  levelDryPad(-44.0, 46.5, 7.4, 12.2, 1.40, 6); // Lumber Mill & Chopping Yard
  levelDryPad(-28.0, 46.5, 7.8, 12.6, 1.38, 0); // Meadowsweet Greengrocer (12m × 8m)
  levelDryPad(-12.5, 44.0, 7.2, 11.8, 1.38, 6); // Ironhearth Blacksmith Forge
  levelDryPad(2.5, 40.5, 6.6, 10.8, 1.38, 0, 6.2); // Elderberry Apothecary & Herbalist (8m × 8m)
  levelDryPad(-14.2, 24.5, 4.2, 7.4, 0.95, 0, 6.2); // Grain Silo courtyard mound

  // South Row (Meadow) 2× shop pads — Tavern relocated to (-35.0, 78.0) in open meadow with dedicated front approach terrace!
  levelDryPad(-35.0, 78.0, 9.8, 16.0, 1.40, 0); // Golden Tankard Tavern (12m × 8m, 2-story)
  levelDryPad(-36.5, 68.0, 6.2, 10.5, 1.40, 6); // Tavern Welcome Lane / Front Courtyard Terrace
  levelDryPad(-42.5, 75.0, 4.6, 7.8, 1.40, 6);  // Tavern Hitching Yard
  levelDryPad(-23.5, 77.5, 8.0, 13.2, 1.40, 0); // Honeycrust Bakery (12m × 8m)
  levelDryPad(6.5, 70.5, 8.0, 13.2, 1.40, 0);   // Crossroads Mercantile Store (12m × 8m)
  levelDryPad(24.5, 66.0, 8.0, 13.2, 1.42, 5);  // Hanklin Town Bank (12m × 8m)
  levelDryPad(40.5, 70.5, 6.8, 11.2, 1.38, 0);  // Cleaver & Hearth Butcher (8m × 8m)

  // Riverside Boathouse (8m × 8m) on IslandRiver
  levelDryPad(-20.5, 16.5, 6.4, 10.6, 1.12, 6, 5.6);

  // Sculpted Riverside Watermill Embankment & Millrace Channel at (-7.5, 28.5, rot -49°):
  // Mill house (lx ∈ [-4, +4], lz ∈ [-4, +4]) sits 100% high & dry on solid bank (+0.15m = +1.80m above water),
  // while immediately behind the river-facing back wall (lz < -4.2) the bank drops cleanly into deep flowing river
  // water (-3.50m bed, -1.65m water surface) so ONLY the spinning waterwheel dips cleanly into the river!
  {
    const wmCx = -7.5;
    const wmCz = 28.5;
    const wmRad = (-49 * Math.PI) / 180;
    const wmCos = Math.cos(wmRad);
    const wmSin = Math.sin(wmRad);
    const wmBankY = 0.55;
    const wmBedY = IslandTerrain.waterLevel - 1.95;
    const size = terrainSize;
    const width = size + 1;
    const worldRadius = terrainRadius;
    const stepM = (2 * worldRadius) / size;
    const invStepM = 1 / stepM;
    const wmR0 = Math.max(0, Math.floor((wmCz - 19.5 + worldRadius) * invStepM));
    const wmR1 = Math.min(size, Math.ceil((wmCz + 19.5 + worldRadius) * invStepM));
    const wmC0 = Math.max(0, Math.floor((wmCx - 19.5 + worldRadius) * invStepM));
    const wmC1 = Math.min(size, Math.ceil((wmCx + 19.5 + worldRadius) * invStepM));
    for (let row = wmR0; row <= wmR1; row++) {
      for (let col = wmC0; col <= wmC1; col++) {
        const vx = -worldRadius + col * stepM;
        const vz = -worldRadius + row * stepM;
        const dx = vx - wmCx;
        const dz = vz - wmCz;
        if (dx * dx + dz * dz > 19.5 * 19.5) continue;
        // Transform into Watermill local space (local +Z faces village SW, local -Z faces IslandRiver NE)
        const lx = dx * wmCos - dz * wmSin;
        const lz = dx * wmSin + dz * wmCos;
        if (Math.abs(lx) > 10.5 || lz < -10.5 || lz > 11.5) continue;
        const idx = row * width + col;
        const xFlat = 5.6;
        const xBlend = 10.2;
        const wxFactor =
          Math.abs(lx) <= xFlat
            ? 1.0
            : 1.0 - quinticSmooth((Math.abs(lx) - xFlat) / (xBlend - xFlat));
        if (lz >= -4.85) {
          // Dry solid mill embankment under the 8m×8m Watermill footprint (with 2.5m grid-interpolation buffer)
          const zFactor =
            lz <= 5.8
              ? 1.0
              : 1.0 - quinticSmooth((lz - 5.8) / (11.5 - 5.8));
          const w = wxFactor * zFactor;
          if (w > 0.001) {
            heights[idx] = wmBankY * w + heights[idx] * (1 - w);
            if (w > 0.55) layers[idx] = 6;
          }
        } else {
          // Steep riverward stone/earth drop-off directly under the waterwheel (lz = -5.85) into flowing river!
          const dropT = quinticSmooth(Math.min(1, (-4.85 - lz) / 1.15));
          const zBackFade = lz >= -8.2 ? 1.0 : 1.0 - quinticSmooth((-8.2 - lz) / 2.2);
          const w = wxFactor * zBackFade;
          if (w > 0.001) {
            const targetChannelH = wmBankY * (1 - dropT) + wmBedY * dropT;
            heights[idx] =
              dropT > 0.5
                ? Math.min(heights[idx], targetChannelH * w + heights[idx] * (1 - w))
                : targetChannelH * w + heights[idx] * (1 - w);
            if (dropT > 0.45 && w > 0.4) layers[idx] = 1;
          }
        }
      }
    }
  }

  // Covered Wooden Bridge abutments (South Bank -> North Bank across IslandRiver at (16, 39))
  levelDryPad(10.5, 44.8, 3.4, 6.6, 1.32, 6, 5.3);
  levelDryPad(21.5, 32.8, 3.4, 6.6, 1.32, 6, 5.3);

  // North Bank Orchard & Gardens (30, 22) and Livestock Pasture Yards (34, -2)
  levelDryPad(30, 22, 9.5, 15.5, 1.38, 0, 6.6);
  levelDryPad(34, -2, 10.5, 16.5, 1.42, 0, 7.0);

  // 2. Carve smooth swinging Hanklin Village Boulevard from Entrance Arch (-58, 61) to Covered Bridge (10.8, 44.7)
  const mainApproachRoad = samplePolylineSpline(
    [
      [-106, 84],
      [-92, 78],
      [-78, 70],
      [-66, 63],
      [-58.0, 61.0],
      [-46.0, 60.8],
      [-34.0, 60.8],
      [-22.0, 60.0],
      [-11.0, 57.6],
      [-1.0, 53.6],
      [5.8, 49.4],
      [10.8, 44.7],
    ],
    240
  );
  const marketPlazaSpur = samplePolylineSpline(
    [
      [-9.5, 57.2],
      [-8.5, 65.5],
      [-7.5, 73.5],
    ],
    45
  );
  const tavernSpur = samplePolylineSpline(
    [
      [-38.0, 61.0],
      [-36.5, 66.5],
      [-35.0, 71.5],
    ],
    35
  );
  const eastBridgeVillageRoad = samplePolylineSpline(
    [
      [7.5, 47.8],
      [19.0, 51.8],
      [33.5, 56.2],
      [48.3, 57.5],
    ],
    95
  );
  const northBankRoad = samplePolylineSpline(
    [
      [21.2, 33.0],
      [26, 26],
      [30, 22],
      [32, 10],
      [34, -2],
    ],
    100
  );
  const northBridgeLinkRoad = samplePolylineSpline(
    [
      [26, 26],
      [35, 34],
      [43.7, 41.0],
    ],
    65
  );
  const boathouseRiverLane = samplePolylineSpline(
    [
      [-20.0, 59.8],
      [-20.0, 48.0],
      [-19.5, 34.5],
      [-19.5, 23.0],
      [-18.8, 17.5],
    ],
    95
  );
  const watermillSpur = samplePolylineSpline(
    [
      [-19.5, 34.5],
      [-14.5, 33.5],
      [-11.0, 31.6],
    ],
    40
  );

  carveRoadCorridor(heights, layers, mainApproachRoad, 2.55, 4.6, 6, 0.12, IslandTerrain.waterLevel + 0.55, terrainSize, terrainRadius);
  carveRoadCorridor(heights, layers, marketPlazaSpur, 2.3, 4.2, 5, 0.08, IslandTerrain.waterLevel + 0.55, terrainSize, terrainRadius);
  carveRoadCorridor(heights, layers, tavernSpur, 2.1, 3.8, 6, 0.10, IslandTerrain.waterLevel + 0.55, terrainSize, terrainRadius);
  carveRoadCorridor(heights, layers, eastBridgeVillageRoad, 2.35, 4.3, 6, 0.12, IslandTerrain.waterLevel + 0.55, terrainSize, terrainRadius);
  carveRoadCorridor(heights, layers, northBankRoad, 2.15, 4.0, 6, 0.14, IslandTerrain.waterLevel + 0.55, terrainSize, terrainRadius);
  carveRoadCorridor(heights, layers, northBridgeLinkRoad, 2.1, 3.9, 6, 0.12, IslandTerrain.waterLevel + 0.55, terrainSize, terrainRadius);
  carveRoadCorridor(heights, layers, boathouseRiverLane, 1.95, 3.6, 6, 0.12, IslandTerrain.waterLevel + 0.55, terrainSize, terrainRadius);
  carveRoadCorridor(heights, layers, watermillSpur, 1.85, 3.4, 6, 0.08, IslandTerrain.waterLevel + 0.45, terrainSize, terrainRadius);

  // Re-stamp cobblestone center over Market Plaza after road grading
  levelDryPad(-7.5, 74.0, 5.4, 8.2, 1.38, 5);

  // 3. Clear blocking wild scatter from all 2× town pads, streets, bridge, dock, orchard & pastures
  const clearCircles: [number, number, number, number][] = [
    // [cx, cz, treeClearR, floraClearR]
    [-58.0, 61.0, 7.0, 4.8],  // Entrance Arch
    [-53.5, 56.8, 4.8, 3.4],  // Notice Board
    [-44.0, 46.5, 11.0, 9.2], // Lumber Mill (2×)
    [-28.0, 46.5, 11.2, 9.4], // Greengrocer (2×)
    [-12.5, 44.0, 10.4, 8.6], // Blacksmith (1.75×)
    [0.5, 39.5, 9.8, 8.0],    // Apothecary (2×)
    [-7.5, 28.5, 10.2, 8.4],  // Riverside Watermill (2×)
    [-14.2, 24.5, 5.8, 4.4],  // Grain Silo
    [-35.0, 78.0, 12.0, 8.5], // Tavern (2×)
    [-36.5, 68.0, 6.5, 5.0],  // Tavern Front Courtyard & Walkway
    [-42.5, 75.0, 5.5, 4.2],  // Tavern Hitching Yard
    [-24.5, 76.5, 11.4, 9.6], // Bakery (2×)
    [-7.5, 74.0, 11.2, 9.0],  // Market Plaza (Fountain & Market Carts)
    [7.5, 69.5, 11.2, 9.4],   // Mercantile (2×)
    [22.5, 65.5, 11.2, 9.4],  // Town Bank (2×)
    [36.5, 69.5, 9.8, 8.0],   // Butcher (2×)
    [-20.5, 16.5, 9.8, 8.0],  // Boathouse (2×)
    [-14.2, 10.4, 6.0, 4.6],  // River Dock
    [16.0, 39.0, 10.5, 8.8],  // Covered Bridge & approaches
    [46.0, 49.2, 11.2, 9.0],  // East Stone Arch Bridge & approaches
    [30.0, 22.0, 12.2, 10.2], // Orchard & Gardens
    [34.0, -2.0, 13.2, 10.8], // Livestock Pastures
  ];

  const allRoads = [
    mainApproachRoad,
    marketPlazaSpur,
    tavernSpur,
    eastBridgeVillageRoad,
    northBankRoad,
    northBridgeLinkRoad,
    boathouseRiverLane,
    watermillSpur,
  ];
  const isNearVillageRoad = buildSplineProximityTester(allRoads, 12);
  const clearedScatter = base.scatter.filter((item) => {
    const isTree =
      item.kind === 'tree' ||
      item.kind === 'pine' ||
      item.kind === 'oak' ||
      item.kind === 'birch' ||
      item.kind === 'deadTree';
    const isRoadDetail =
      (item.kind === 'rock' && item.rockClass === 'pebble') ||
      ((item.kind === 'tallGrass' || item.kind === 'flower' || item.kind === 'fern') &&
        Math.hypot(item.x + 7.5, item.z - 74.0) > 13.0);
    for (const [cx, cz, tr, fr] of clearCircles) {
      const lim = isTree ? tr : isRoadDetail ? Math.min(4.8, fr) : fr;
      const dx = item.x - cx;
      const dz = item.z - cz;
      if (dx * dx + dz * dz < lim * lim) {
        return false;
      }
    }
    const roadLim = isTree ? 4.8 : isRoadDetail ? 0.0 : 2.4;
    if (roadLim > 0 && isNearVillageRoad(item.x, item.z, roadLim)) {
      return false;
    }
    return true;
  });

  // 4. Plant neat rows of climbable & shakeable fruit-bearing Orchard Oak Trees + scenic village greenery
  const villageScatter: ScatterItem[] = [];
  const orchardTreeSpots: [number, number, number][] = [
    [25.5, 25.5, 0.94],
    [30.5, 26.8, 1.02],
    [35.2, 25.0, 0.96],
    [25.8, 17.5, 1.0],
    [31.0, 17.0, 0.92],
    [35.8, 18.2, 1.04],
  ];
  for (let i = 0; i < orchardTreeSpots.length; i++) {
    const [ox, oz, sz] = orchardTreeSpots[i];
    villageScatter.push({
      id: uid(),
      kind: 'oak',
      x: ox,
      z: oz,
      size: sz,
      rotation: (i * 1.15) % (Math.PI * 2),
    });
  }

  // Framing storybook village perimeter trees, wildflowers & riverside reeds (kept far clear of all 2× shop rows)
  const scenicTrees: [number, number, 'oak' | 'birch', number][] = [
    [-64, 52, 'oak', 1.14],
    [-62, 72, 'birch', 1.06],
    [-53, 88, 'oak', 1.16],
    [-34, 90, 'birch', 1.08],
    [-16, 89, 'oak', 1.14],
    [4, 85, 'birch', 1.06],
    [24, 80, 'oak', 1.10],
    [46, 78, 'birch', 1.04],
    [-55, 36, 'oak', 1.18],
    [-37, 33, 'birch', 1.02],
    [-31, 20, 'birch', 0.98],
    [45, 22, 'oak', 1.12],
    [46, -4, 'oak', 1.16],
    [22, -10, 'birch', 1.0],
  ];
  for (let i = 0; i < scenicTrees.length; i++) {
    const [tx, tz, kind, sz] = scenicTrees[i];
    villageScatter.push({
      id: uid(),
      kind,
      x: tx,
      z: tz,
      size: sz,
      rotation: (i * 1.61) % (Math.PI * 2),
    });
  }

  const floralBorders: [number, number, ScatterItem['kind']][] = [
    [-55.5, 56.5, 'flower'],
    [-55.5, 65.2, 'flower'],
    [-36.0, 56.6, 'flower'],
    [-35.0, 65.4, 'flower'],
    [-25.5, 65.2, 'flower'],
    [-14.0, 63.0, 'flower'],
    [-2.0, 59.5, 'flower'],
    [13.5, 57.5, 'flower'],
    [27, 22.5, 'berryBush'],
    [33.5, 21.8, 'berryBush'],
    [-11, 13.5, 'cattail'],
    [-12.2, 11.8, 'reed'],
    [-17, 9.2, 'cattail'],
    [-0.5, 21.8, 'reed'],
    [4.2, 28.0, 'cattail'],
    [13.5, 42.5, 'reed'],
  ];
  for (let i = 0; i < floralBorders.length; i++) {
    const [fx, fz, kind] = floralBorders[i];
    villageScatter.push({
      id: uid(),
      kind,
      x: fx,
      z: fz,
      size: 0.92 + (i % 3) * 0.14,
      rotation: i * 0.9,
    });
  }

  return {
    ...base,
    heights,
    layers,
    scatter: [...clearedScatter, ...villageScatter],
    revision: base.revision + 1,
  };
}

let cachedFloatingIslandTerrainTemplate: TerrainData | null = null;
let cachedHash2Lut: Float64Array | null = null;
const HASH2_LUT_HALF = 128;
const HASH2_LUT_SIZE = 256;

function getHash2Lut(): Float64Array {
  if (cachedHash2Lut) return cachedHash2Lut;
  const lut = new Float64Array(HASH2_LUT_SIZE * HASH2_LUT_SIZE);
  for (let iz = -HASH2_LUT_HALF; iz < HASH2_LUT_HALF; iz++) {
    const rowOff = (iz + HASH2_LUT_HALF) * HASH2_LUT_SIZE;
    for (let ix = -HASH2_LUT_HALF; ix < HASH2_LUT_HALF; ix++) {
      const s = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
      lut[rowOff + (ix + HASH2_LUT_HALF)] = s - Math.floor(s);
    }
  }
  cachedHash2Lut = lut;
  return lut;
}

function cloneFloatingIslandTerrainTemplate(tpl: TerrainData): TerrainData {
  return {
    ...tpl,
    heights: tpl.heights.slice(),
    layers: tpl.layers.slice(),
    scatter: tpl.scatter.map((item) => ({ ...item, id: uid() })),
    waterBodies: tpl.waterBodies?.map((wb) => ({
      ...wb,
      center: [wb.center[0], wb.center[1]] as [number, number],
      points: wb.points?.map((pt) => [pt[0], pt[1]] as [number, number]),
    })),
    roads: tpl.roads?.map((r) => ({
      ...r,
      points: r.points.map((pt) => [pt[0], pt[1]] as [number, number]),
    })),
    mountainConfig: tpl.mountainConfig ? { ...tpl.mountainConfig } : undefined,
    caves: tpl.caves?.map((c) => ({ ...c })),
  };
}

export function createFloatingIslandTerrain(): TerrainData {
  if (cachedFloatingIslandTerrainTemplate) {
    return cloneFloatingIslandTerrainTemplate(cachedFloatingIslandTerrainTemplate);
  }
  const size = 540;
  const worldRadius = 640;
  const width = size + 1;
  const step = (2 * worldRadius) / size;
  const heights = new Array<number>(width * width).fill(0);
  const layers = new Array<number>(width * width).fill(0);

  // Deterministic multi-octave BotW-style value noise helpers (bit-identical via integer LUT)
  const hashLut = getHash2Lut();
  const hash2 = (x: number, z: number): number => {
    const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
    return s - Math.floor(s);
  };
  const hashInt = (ix: number, iz: number): number => {
    const lx = ix + HASH2_LUT_HALF;
    const lz = iz + HASH2_LUT_HALF;
    if ((lx | lz) >= 0 && lx < HASH2_LUT_SIZE && lz < HASH2_LUT_SIZE) {
      return hashLut[(lz << 8) | lx];
    }
    const s = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
    return s - Math.floor(s);
  };
  const vNoise = (x: number, z: number): number => {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const fx = x - ix;
    const fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx);
    const uz = fz * fz * (3 - 2 * fz);
    const a = hashInt(ix, iz);
    const b = hashInt(ix + 1, iz);
    const c = hashInt(ix, iz + 1);
    const d = hashInt(ix + 1, iz + 1);
    return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
  };
  const fbm = (x: number, z: number, octaves = 4): number => {
    let val = 0;
    let amp = 0.5;
    let freq = 1;
    for (let o = 0; o < octaves; o++) {
      val += (vNoise(x * freq, z * freq) * 2 - 1) * amp;
      freq *= 2.04;
      amp *= 0.5;
    }
    return val;
  };
  const ridgedFbm = (x: number, z: number, octaves = 4): number => {
    let sum = 0;
    let amp = 0.55;
    let freq = 1;
    let weight = 1;
    for (let o = 0; o < octaves; o++) {
      let n = 1 - Math.abs(vNoise(x * freq, z * freq) * 2 - 1);
      n = n * n * weight;
      weight = Math.max(0.15, Math.min(1, n * 1.45));
      sum += n * amp;
      freq *= 2.12;
      amp *= 0.5;
    }
    return sum;
  };

  // Regional geometry constants
  const lakeCx = 272;
  const lakeCz = -195;
  const lakeRx = 112;
  const lakeRz = 88;
  const lakeWaterY = IslandTerrain.waterLevel + 0.22; // -1.43m emerald alpine surface

  const pondCx = 235;
  const pondCz = 215;
  const pondRx = 34;
  const pondRz = 27;
  const pondWaterY = IslandTerrain.waterLevel + 2.35; // +0.70m tranquil hillside spring pond

  const swampCx = -365;
  const swampCz = 228;
  const swampRx = 78;
  const swampRz = 84;
  const swampWaterY = IslandTerrain.waterLevel + 0.14; // -1.51m murky dark mire water

  // Extended winding west & northeast river extensions connecting IslandRiver to sea cove & lake valley
  const islandRiverCenterZ = (x: number): number =>
    Math.sin(x * 0.036) * 32 + Math.cos(x * 0.017) * 16 + 6;
  const getFullRiverCenterZ = (vx: number): number => {
    if (vx >= -164 && vx <= 164) return islandRiverCenterZ(vx);
    if (vx < -164) {
      const dx = vx + 164;
      return islandRiverCenterZ(-164) - dx * 0.24 + Math.sin(dx * 0.025) * 14;
    }
    const dx = vx - 164;
    return islandRiverCenterZ(164) - dx * 0.55 + Math.cos(dx * 0.022) * 18;
  };
  const getFullRiverDist = (vx: number, vz: number): number => {
    if (vx >= -162 && vx <= 162) return IslandRiver.distanceTo(vx, vz);
    if (vx < -280 || vx > 250) return 999;
    return Math.abs(vz - getFullRiverCenterZ(vx)) * 0.88;
  };

  // Complete BotW open-world dirt road network linking Hero Start -> Cavern -> Hanklin Village -> Bridges -> every biome & Titanspine Peak!
  const heroToTownRoadPts: [number, number][] = [
    [-106, 84], // Hero Start & Skipper's Glade
    [-92, 78],
    [-78, 70],  // Past Shadowrock Cavern entrance trail
    [-66, 63],  // Wildflower fork
    [-58.0, 61.0], // Hanklin Village Entrance Arch
  ];
  const villageBoulevardPts: [number, number][] = [
    [-58.0, 61.0],
    [-46.0, 60.8],
    [-34.0, 60.8],
    [-22.0, 60.0],
    [-11.0, 57.6],
    [-1.0, 53.6],
    [5.8, 49.4],
    [10.8, 44.7], // Covered Wooden Bridge South Abutment
  ];
  const heroToTownRoad = samplePolylineSpline(heroToTownRoadPts, 100);

  const lakeRoadPts: [number, number][] = [
    [43.7, 41.0], // North abutment of East Stone Arch Bridge
    [56, 26],
    [78, 6],
    [108, -28],
    [132, -88],
    [146, -148], // Lakeside Cabin Cottage & Azure Pine Lake Cove
  ];
  const lakeRoad = samplePolylineSpline(lakeRoadPts, 150);

  const pondRoadPts: [number, number][] = [
    [48.3, 57.5], // South abutment of East Stone Arch Bridge
    [82, 86],
    [132, 138],
    [182, 184],
    [194, 194], // Pondside Glade Cottage & Whispering Lilypond
  ];
  const pondRoad = samplePolylineSpline(pondRoadPts, 145);

  const downsRoadPts: [number, number][] = [
    [-64, 64],
    [-68, 128],
    [-72, 202],
    [-72, 258], // Meadowbrook Thatch Cottage in Wildflower Downs
    [-12, 314],
    [70, 342], // Southern Sea-Bluff Cottage
  ];
  const downsRoad = samplePolylineSpline(downsRoadPts, 170);

  const westBridgeSouthPts: [number, number][] = [
    [-106, 84],
    [-126, 62],
    [-136, 46],
    [-144.1, 32.0], // South abutment of West Creek Stone Arch Bridge (-140, 24.7)
  ];
  const westBridgeNorthPts: [number, number][] = [
    [-135.9, 17.4], // North abutment of West Creek Stone Arch Bridge
    [-124, -18],
    [-104, -76],
    [-68, -135],
    [10, -162],
    [64, -172], // Joins North Mountain Approach Road
  ];
  const westBridgeRoad = [
    ...samplePolylineSpline(westBridgeSouthPts, 85),
    ...samplePolylineSpline(westBridgeNorthPts, 150),
  ];

  const swampTrailPts: [number, number][] = [
    [-126, 62], // Forks cleanly southwest from Hero -> West Bridge trail
    [-182, 96],
    [-242, 134],
    [-298, 172],
    [-350, 218],
    [-374, 236], // Witch Morgana's Dark Hollow Cottage
  ];
  const swampTrail = samplePolylineSpline(swampTrailPts, 170);

  const mountainApproachPts: [number, number][] = [
    [78, 6], // Forks north off Azure Pine Lake Road
    [72, -55],
    [64, -125],
    [64, -195],
    [74, -210], // Alpine Overlook Sky Lift base
    [88, -248],
    [95, -265], // Smoothly feeds base of Titanspine Spiral Road!
  ];
  const mountainApproachRoad = samplePolylineSpline(mountainApproachPts, 165);

  // Titanspine Peak (-45, -345) Spiral Mountain Road — 1.65 gentle switchback turns climbing to the summit overlook!
  const spiralPeakX = -45;
  const spiralPeakZ = -345;
  const spiralRx0 = 179.3;
  const spiralRz0 = 128.06;
  const spiralTheta0 = Math.atan2(80 / spiralRz0, 140 / spiralRx0);
  const mountainSpiralPts: [number, number][] = [];
  const spiralControlCount = 56;
  for (let i = 0; i <= spiralControlCount; i++) {
    const t = i / spiralControlCount;
    const ang = spiralTheta0 + t * Math.PI * 2 * 1.65;
    const shrinkX = 1 - 0.93 * t;
    const shrinkZ = 1 - 0.92 * t;
    mountainSpiralPts.push([
      Math.round((spiralPeakX + Math.cos(ang) * spiralRx0 * shrinkX) * 100) / 100,
      Math.round((spiralPeakZ + Math.sin(ang) * spiralRz0 * shrinkZ) * 100) / 100,
    ]);
  }
  const mountainSpiralRoad = samplePolylineSpline(mountainSpiralPts, 260);

  // 1. Sculpt organic continent topography across 640m radius
  const invCaveRx = 1 / 42;
  const invCaveRz = 1 / 34;
  const invDownsRx = 1 / 195;
  const invDownsRz = 1 / 165;
  const invPondRx = 1 / pondRx;
  const invPondRz = 1 / pondRz;
  const invLakeDropRx = 1 / (lakeRx + 55);
  const invLakeDropRz = 1 / (lakeRz + 45);
  const invSpringRx = 1 / 14;
  const invSpringRz = 1 / 12;
  for (let row = 0; row < width; row++) {
    const vz = -worldRadius + row * step;
    const rowOff = row * width;
    const nearSwampZ = Math.abs(vz - swampCz) < swampRz * 1.85;
    const nearLakeZ = Math.abs(vz - lakeCz) < lakeRz * 1.85;
    const nearPondZ = Math.abs(vz - pondCz) < pondRz * 1.95;
    const nearCaveZ = Math.abs(vz - 50) < 43;
    const nearDownsZ = Math.abs(vz - 285) < 192;
    const nearSpringZ = Math.abs(vz - 221) < 14.5;
    const nearHubZ = Math.abs(vz - 46) < 128;

    for (let col = 0; col < width; col++) {
      const vx = -worldRadius + col * step;
      const idx = rowOff + col;

      const rad = Math.sqrt(vx * vx + vz * vz);
      const ang = Math.atan2(vz, vx);
      // Natural coves, headlands & peninsulas near full 640m radius
      const coastRadius =
        595 +
        Math.sin(ang * 3 + 0.4) * 18 +
        Math.cos(ang * 5 - 1.1) * 12 +
        Math.sin(ang * 9 + 0.7) * 6;
      const coastRatio = rad / coastRadius;

      // Rolling natural terrain baseline
      const macroRoll =
        fbm(vx * 0.0048 + 4.1, vz * 0.0048 - 2.3, 4) * 6.8 +
        fbm(vx * 0.014 - 1.7, vz * 0.014 + 3.4, 3) * 2.2;
      let h = 2.6 + macroRoll;
      let layer = 0;

      // Blend down smoothly toward Riverhaven central river basin around (-10, 50)
      if (nearHubZ && Math.abs(vx + 6) < 128) {
        const hx = vx + 6;
        const hz = vz - 46;
        const hubDistSq = hx * hx + hz * hz;
        if (hubDistSq < 128 * 128) {
          const hubDist = Math.sqrt(hubDistSq);
          const w = 1 - quinticSmooth(Math.max(0, (hubDist - 62) / 66));
          const valleyH = 1.42 + fbm(vx * 0.016, vz * 0.016, 2) * 0.45;
          h = h * (1 - w) + valleyH * w;
        }
      }

      // Colossal Northern Alpine Mountain Range (z < -45) dwarfing the landscape!
      let mtnCragOutcrop = false;
      if (vz < -45) {
        const northEnvelope = quinticSmooth(Math.min(1, (-45 - vz) / 170));
        const eastWestFade = 1 - quinticSmooth(Math.max(0, (Math.abs(vx + 30) - 380) / 180));
        // Multi-peak spine: Titanspine (-45,-340), Frostcrest (-295,-275), Pinecrest (165,-365)
        const p1 = Math.exp(-((vx + 45) ** 2 / 29000 + (vz + 345) ** 2 / 18000)) * 84;
        const p2 = Math.exp(-((vx + 295) ** 2 / 22000 + (vz + 275) ** 2 / 16000)) * 68;
        const p3 = Math.exp(-((vx - 165) ** 2 / 20000 + (vz + 365) ** 2 / 15000)) * 64;
        const spine = Math.exp(-((vz + 325 + Math.sin(vx * 0.009) * 42) ** 2) / 14500) * 34;
        const ridgeDetail = ridgedFbm(vx * 0.0065 + 7.2, vz * 0.0065 - 3.8, 4);
        // Medium & fine craggy mountain spurs, rocky ribs & gullies for rich 3D morphology
        const cragSpurs = ridgedFbm(vx * 0.0185 - 2.9, vz * 0.0185 + 4.8, 3);
        const fineCrags = ridgedFbm(vx * 0.042 + 1.7, vz * 0.042 - 3.3, 2);
        const ridgeSculpt = 0.52 + ridgeDetail * 0.64 + (cragSpurs - 0.35) * 0.28;
        const mountainAdd =
          (p1 + p2 * 0.92 + p3 * 0.9 + spine) * northEnvelope * eastWestFade * ridgeSculpt;
        // Keep the Grand Conifer Lake valley open east of x = 135, z > -295
        const ldx = (vx - lakeCx) * invLakeDropRx;
        const ldz = (vz - lakeCz) * invLakeDropRz;
        const lakeDropMask =
          1 -
          0.92 *
            (1 - quinticSmooth(Math.min(1, Math.sqrt(ldx * ldx + ldz * ldz))));
        const effMtn = mountainAdd * Math.max(0.08, lakeDropMask);
        // Terraced, ridged geological shelves & craggy rock ribs across mid-to-upper mountain flanks
        if (effMtn > 4.2) {
          const stepH = 3.8;
          const shelfPhase = (effMtn + ridgeDetail * 1.25 + (cragSpurs - 0.4) * 0.9) / stepH;
          const shelfFloor = Math.floor(shelfPhase);
          const shelfFrac = shelfPhase - shelfFloor;
          // Crisp bench terrace with chiseled outward lip ridge & vertical cliff riser
          const terracedFrac =
            shelfFrac < 0.52
              ? shelfFrac * 0.18
              : 0.0936 + ((shelfFrac - 0.52) / 0.48) * 0.9064 + Math.sin(shelfFrac * Math.PI) * 0.08;
          const cragButtress = (cragSpurs - 0.42) * 3.4 + (fineCrags - 0.45) * 1.45;
          const terracedMtn = (shelfFloor + terracedFrac) * stepH - ridgeDetail * 0.75 + cragButtress;
          const shelfBlend = Math.min(0.76, ((effMtn - 4.2) / 18.0) * 0.76);
          h += effMtn * (1 - shelfBlend) + terracedMtn * shelfBlend;
          if (shelfFrac >= 0.52 || cragSpurs > 0.56 || fineCrags > 0.62) {
            mtnCragOutcrop = true;
          }
        } else {
          h += effMtn;
        }
      }

      // Southern foothill shoulder cradling Shadowrock Cavern at (-80, 67) with terraced ridged crags
      if (nearCaveZ && Math.abs(vx + 86) < 53) {
        const cxn = (vx + 86) * invCaveRx;
        const czn = (vz - 50) * invCaveRz;
        const dCaveHillSq = cxn * cxn + czn * czn;
        if (dCaveHillSq < 1.25 * 1.25) {
          const dCaveHill = Math.sqrt(dCaveHillSq);
          const cw = 1 - quinticSmooth(Math.max(0, (dCaveHill - 0.35) / 0.9));
          const rawCrag = 14.5 + ridgedFbm(vx * 0.03, vz * 0.03, 3) * 5.2;
          const cragStep = 2.4;
          const cPhase = rawCrag / cragStep;
          const cFloor = Math.floor(cPhase);
          const cFrac = cPhase - cFloor;
          const terracedCrag = (cFloor + (cFrac < 0.52 ? cFrac * 0.25 : 0.13 + ((cFrac - 0.52) / 0.48) * 0.87)) * cragStep;
          h = h * (1 - cw * 0.7) + (rawCrag * 0.45 + terracedCrag * 0.55) * (cw * 0.7);
        }
      }

      // Wildflower Downs (South-Central & South-West rolling sunlit meadows)
      let dDowns = 2.0;
      if (nearDownsZ && Math.abs(vx + 20) < 226) {
        const dxn = (vx + 20) * invDownsRx;
        const dzn = (vz - 285) * invDownsRz;
        const dDownsSq = dxn * dxn + dzn * dzn;
        if (dDownsSq < 1.15 * 1.15) {
          dDowns = Math.sqrt(dDownsSq);
          const dw = 1 - quinticSmooth(Math.max(0, (dDowns - 0.3) / 0.85));
          const gentleDowns =
            3.4 +
            Math.sin(vx * 0.015 + 0.5) * 1.65 +
            Math.cos(vz * 0.018 - 0.4) * 1.45 +
            fbm(vx * 0.025, vz * 0.025, 3) * 1.2;
          h = h * (1 - dw * 0.78) + gentleDowns * (dw * 0.78);
        }
      }

      // Concentrated Mirehollow Swamp — continuous knee-deep murky mire basin & squelchy mud banks
      if (nearSwampZ && Math.abs(vx - swampCx) < swampRx * 1.85) {
        const swampAng = Math.atan2(vz - swampCz, vx - swampCx);
        const swampWobble =
          1 +
          0.13 * Math.sin(swampAng * 3 - 0.6) +
          0.08 * Math.cos(swampAng * 5 + 1.1) +
          fbm(vx * 0.045 + 6.2, vz * 0.045 - 3.4, 2) * 0.12;
        const sxn = (vx - swampCx) / (swampRx * swampWobble);
        const szn = (vz - swampCz) / (swampRz * swampWobble);
        const uSwampSq = sxn * sxn + szn * szn;
        if (uSwampSq < 1.28 * 1.28) {
          const uSwamp = Math.sqrt(uSwampSq);
          // Knee-deep murky mire floor (0.44m..0.78m below swampWaterY) with submerged mud bars
          const mudRipple =
            fbm(vx * 0.055 + 9.4, vz * 0.055 - 5.1, 2) * 0.16 +
            Math.sin(vx * 0.09) * Math.cos(vz * 0.085) * 0.07;
          const kneeDeepFloor = swampWaterY - 0.60 + mudRipple;
          if (uSwamp < 0.84) {
            h = kneeDeepFloor;
            layer = 8; // dark waterlogged mud & mire silt
          } else {
            const bt = quinticSmooth((uSwamp - 0.84) / (1.28 - 0.84));
            const bankMudH = Math.min(h, swampWaterY + 0.95);
            h = kneeDeepFloor * (1 - bt) + bankMudH * bt;
            layer = bt < 0.62 ? 8 : 4; // squelchy mud shoreline transitioning to damp bog moss
          }
        }
      }

      // North-East Grand Conifer Lake & Central Island
      if (nearLakeZ && Math.abs(vx - lakeCx) < lakeRx * 1.85) {
        const lakeAng = Math.atan2(vz - lakeCz, vx - lakeCx);
        const lakeShoreWobble =
          1 + 0.14 * Math.sin(lakeAng * 3 + 0.8) + 0.08 * Math.cos(lakeAng * 5 - 1.4);
        const lxn = (vx - lakeCx) / (lakeRx * lakeShoreWobble);
        const lzn = (vz - lakeCz) / (lakeRz * lakeShoreWobble);
        const uLakeSq = lxn * lxn + lzn * lzn;
        if (uLakeSq < 1.38 * 1.38) {
          const uLake = Math.sqrt(uLakeSq);
          const ixn = (vx - lakeCx) / 28;
          const izn = (vz - lakeCz) / 23;
          const dIsland = Math.sqrt(ixn * ixn + izn * izn);
          const islWobble = 1 + 0.12 * Math.sin(lakeAng * 4 - 0.5);
          const uIsl = dIsland / islWobble;
          const sandbarBlend =
            vx < lakeCx - 20 && vx > lakeCx - lakeRx * 0.95 && Math.abs(vz - lakeCz) < 12
              ? Math.exp(-((vz - lakeCz) ** 2) / 52) * 2.15
              : 0;
          const deepBedY = lakeWaterY - 3.6 + sandbarBlend;
          if (uIsl < 1.18) {
            // Central Pine Island rising proudly from the middle of the lake!
            if (uIsl < 0.62) {
              h = 5.4 + fbm(vx * 0.08, vz * 0.08, 3) * 1.9;
              layer = 4;
            } else {
              const it = quinticSmooth((uIsl - 0.62) / (1.18 - 0.62));
              h = (5.4 + fbm(vx * 0.08, vz * 0.08, 3) * 1.4) * (1 - it) + deepBedY * it;
              layer = it > 0.68 ? 1 : 0;
            }
          } else if (uLake < 0.82) {
            h = deepBedY;
            layer = 1;
          } else {
            const lt = quinticSmooth((uLake - 0.82) / (1.38 - 0.82));
            h = deepBedY * (1 - lt) + Math.max(h, lakeWaterY + 1.8) * lt;
            if (lt < 0.42) layer = 1;
            else if (lt < 0.72) layer = 4;
          }
        }
      }

      // South-East Serene Lilypad Pond (elevated tranquil hillside spring at +0.70m)
      if (nearPondZ && Math.abs(vx - pondCx) < pondRx * 1.95) {
        const pxn = (vx - pondCx) * invPondRx;
        const pzn = (vz - pondCz) * invPondRz;
        const uPond = Math.sqrt(pxn * pxn + pzn * pzn);
        const pondWobble = uPond + fbm(vx * 0.09, vz * 0.09, 2) * 0.11;
        if (pondWobble < 1.55) {
          const pondBedY = pondWaterY - 1.35;
          const rimTarget = pondWaterY + 0.95;
          if (pondWobble < 0.74) {
            h = pondBedY;
            layer = 1;
          } else if (pondWobble < 1.08) {
            const pt = quinticSmooth((pondWobble - 0.74) / (1.08 - 0.74));
            h = pondBedY * (1 - pt) + rimTarget * pt;
            layer = pt < 0.45 ? 1 : 4;
          } else {
            const rt = quinticSmooth((pondWobble - 1.08) / (1.55 - 1.08));
            h = rimTarget * (1 - rt) + h * rt;
            if (rt < 0.55) layer = 4;
          }
        }
      }

      // Mossy Granite Spring Shelf on East Lip of Whispering Lilypond feeding the Sylvan Spring Cascade
      if (nearSpringZ && Math.abs(vx - 273) < 16.5) {
        const spx = (vx - 273) * invSpringRx;
        const spz = (vz - 221) * invSpringRz;
        const dSpringSq = spx * spx + spz * spz;
        if (dSpringSq < 1.15 * 1.15) {
          const dSpringLedge = Math.sqrt(dSpringSq);
          const lw = 1 - quinticSmooth(Math.max(0, (dSpringLedge - 0.28) / 0.87));
          const ledgeH = 6.3 + ridgedFbm(vx * 0.06, vz * 0.06, 2) * 1.4;
          h = h * (1 - lw) + ledgeH * lw;
          if (lw > 0.42) layer = 2;
        }
      }

      // Carve flowing IslandRiver channel cleanly through central valley + connect toward Lake & West cove
      const dRiv = getFullRiverDist(vx, vz);
      const rivHalfW = vx >= -162 && vx <= 162 ? 5.2 : 4.4;
      if (dRiv < rivHalfW + 5.8) {
        const rivBed = IslandTerrain.waterLevel - 1.85;
        if (dRiv <= rivHalfW * 0.72) {
          h = Math.min(h, rivBed);
          layer = 1;
        } else {
          const rt = quinticSmooth((dRiv - rivHalfW * 0.72) / (rivHalfW + 5.8 - rivHalfW * 0.72));
          h = rivBed * (1 - rt) + Math.max(h, IslandTerrain.waterLevel + 0.9) * rt;
          if (rt < 0.44) layer = 1;
          else if (rt < 0.76 && layer === 0) layer = 4;
        }
      }

      // Organic ocean coastline falloff near 600m radius
      if (coastRatio > 0.87) {
        const ct = quinticSmooth(Math.min(1, (coastRatio - 0.87) / 0.14));
        const seaBed = IslandTerrain.waterLevel - 3.3;
        h = h * (1 - ct) + seaBed * ct;
        if (h < IslandTerrain.waterLevel + 0.75) layer = 1;
      }

      // Natural elevation & biome splatting (snowy alpine bowls interleaved with craggy granite ribs & cliff risers)
      const rockCheck = fbm(vx * 0.04, vz * 0.04, 2) * 3.5;
      if (h > 36 + rockCheck) {
        layer = mtnCragOutcrop ? 2 : 3; // craggy rock ribs & cliff risers break through alpine snow!
      } else if ((h > 13.5 + rockCheck * 0.8 || (mtnCragOutcrop && h > 9.5)) && coastRatio <= 0.94) {
        layer = 2; // rugged cliff stone
      } else if (layer === 0) {
        const floorNoise = fbm(vx * 0.022 + 3.1, vz * 0.022 - 1.9, 2);
        if (vx > 110 && vz < -20 && floorNoise > 0.08) {
          layer = 7; // conifer pine needle & leaf forest floor
        } else if (floorNoise < -0.22) {
          layer = 4; // mossy hollows
        } else if (floorNoise > 0.24 && dDowns < 1.0) {
          layer = 9; // lush vibrant wildflower meadow patches
        }
      }

      heights[idx] = Math.round(h * 1000) / 1000;
      layers[idx] = layer;
    }
  }

  // 2. Grade Scenic BotW Country Roads, Bridge Abutments, Summit Overlook & Walkable Spiral Mountain Road
  const padHeightAt = (wx: number, wz: number, fallback: number): number => {
    const col = Math.max(0, Math.min(size, Math.round(((wx + worldRadius) / (2 * worldRadius)) * size)));
    const row = Math.max(0, Math.min(size, Math.round(((wz + worldRadius) / (2 * worldRadius)) * size)));
    return Math.max(IslandTerrain.waterLevel + 0.75, heights[row * width + col] ?? fallback);
  };

  // Level bridge abutments right up to the riverbank lip without filling the river channel
  const levelBridgeAbutment = (cx: number, cz: number, targetH: number) => {
    const stepM = (2 * worldRadius) / size;
    const invStepM = 1 / stepM;
    const flatR = 3.2;
    const blendR = 6.2;
    const blendSq = blendR * blendR;
    const r0 = Math.max(0, Math.floor((cz - blendR + worldRadius) * invStepM));
    const r1 = Math.min(size, Math.ceil((cz + blendR + worldRadius) * invStepM));
    const c0 = Math.max(0, Math.floor((cx - blendR + worldRadius) * invStepM));
    const c1 = Math.min(size, Math.ceil((cx + blendR + worldRadius) * invStepM));
    for (let row = r0; row <= r1; row++) {
      const vz = -worldRadius + row * stepM;
      const dz = vz - cz;
      const dzSq = dz * dz;
      const rowOff = row * width;
      for (let col = c0; col <= c1; col++) {
        const vx = -worldRadius + col * stepM;
        const dx = vx - cx;
        const dSq = dx * dx + dzSq;
        if (dSq > blendSq) continue;
        if (IslandRiver.distanceTo(vx, vz) < 4.9) continue;
        const d = Math.sqrt(dSq);
        const idx = rowOff + col;
        if (d <= flatR) {
          heights[idx] = targetH;
          layers[idx] = 6;
        } else {
          const s = quinticSmooth((d - flatR) / (blendR - flatR));
          heights[idx] = targetH * (1 - s) + heights[idx] * s;
          if (s < 0.42) layers[idx] = 6;
        }
      }
    }
  };

  // Grade a smooth, flat-cross-section walkable mountain trail shelf along any steep climb spline
  const carveGradedMountainShelf = (
    samples: SplineSample[],
    enforceMonotonicClimb: boolean,
    anchorEndH?: number
  ) => {
    const n = samples.length;
    if (n < 2) return;
    const rawH = samples.map((s) => padHeightAt(s.x, s.z, 12));
    if (anchorEndH !== undefined) rawH[n - 1] = anchorEndH;
    // 11-tap Gaussian-style smoothing pass across sample heights
    const smoothH = new Array<number>(n);
    for (let i = 0; i < n; i++) {
      let acc = 0;
      let wSum = 0;
      for (let k = -5; k <= 5; k++) {
        const j = Math.max(0, Math.min(n - 1, i + k));
        const w = 6 - Math.abs(k);
        acc += rawH[j] * w;
        wSum += w;
      }
      smoothH[i] = acc / wSum;
    }
    smoothH[0] = rawH[0];
    if (anchorEndH !== undefined) smoothH[n - 1] = anchorEndH;
    if (enforceMonotonicClimb) {
      const targetEnd = anchorEndH ?? Math.max(...smoothH);
      const startH = smoothH[0];
      for (let i = 1; i < n; i++) {
        const t = i / (n - 1);
        const eased = startH + (targetEnd - startH) * (t * t * (3 - 2 * t));
        const blended = smoothH[i] * 0.42 + eased * 0.58;
        smoothH[i] = Math.max(smoothH[i - 1] + 0.02, blended);
      }
    }

    const innerHalf = 2.55;
    const shoulderOuter = 3.55;
    const blendOuter = 7.4;
    const blendOuterSq = blendOuter * blendOuter;
    const invStep = 1 / step;

    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let minZ = Number.POSITIVE_INFINITY;
    let maxZ = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < n; i++) {
      const s = samples[i];
      if (s.x < minX) minX = s.x;
      if (s.x > maxX) maxX = s.x;
      if (s.z < minZ) minZ = s.z;
      if (s.z > maxZ) maxZ = s.z;
    }
    const bCol0 = Math.max(0, Math.floor((minX - blendOuter + worldRadius) * invStep));
    const bCol1 = Math.min(size, Math.ceil((maxX + blendOuter + worldRadius) * invStep));
    const bRow0 = Math.max(0, Math.floor((minZ - blendOuter + worldRadius) * invStep));
    const bRow1 = Math.min(size, Math.ceil((maxZ + blendOuter + worldRadius) * invStep));
    if (bCol0 > bCol1 || bRow0 > bRow1) return;

    const boxW = bCol1 - bCol0 + 1;
    const boxH = bRow1 - bRow0 + 1;
    const minDistSq = new Float32Array(boxW * boxH);
    minDistSq.fill(Number.POSITIVE_INFINITY);
    const bestSampleIdx = new Int32Array(boxW * boxH);
    const touched: number[] = [];

    for (let i = 0; i < n; i++) {
      const sp = samples[i];
      const c0 = Math.max(bCol0, Math.floor((sp.x - blendOuter + worldRadius) * invStep));
      const c1 = Math.min(bCol1, Math.ceil((sp.x + blendOuter + worldRadius) * invStep));
      const r0 = Math.max(bRow0, Math.floor((sp.z - blendOuter + worldRadius) * invStep));
      const r1 = Math.min(bRow1, Math.ceil((sp.z + blendOuter + worldRadius) * invStep));
      for (let row = r0; row <= r1; row++) {
        const vz = -worldRadius + row * step;
        const dz = vz - sp.z;
        const dzSq = dz * dz;
        const rowOff = (row - bRow0) * boxW;
        for (let col = c0; col <= c1; col++) {
          const vx = -worldRadius + col * step;
          const dx = vx - sp.x;
          const dSq = dx * dx + dzSq;
          if (dSq > blendOuterSq) continue;
          const bIdx = rowOff + (col - bCol0);
          if (dSq < minDistSq[bIdx]) {
            if (minDistSq[bIdx] === Number.POSITIVE_INFINITY) touched.push(bIdx);
            minDistSq[bIdx] = dSq;
            bestSampleIdx[bIdx] = i;
          }
        }
      }
    }

    for (let t = 0; t < touched.length; t++) {
      const bIdx = touched[t];
      const localRow = Math.floor(bIdx / boxW);
      const localCol = bIdx - localRow * boxW;
      const row = bRow0 + localRow;
      const col = bCol0 + localCol;
      const vx = -worldRadius + col * step;
      const vz = -worldRadius + row * step;
      if (IslandRiver.distanceTo(vx, vz) < 6.0) continue;
      const bestD = Math.sqrt(minDistSq[bIdx]);
      const bestIdx = bestSampleIdx[bIdx];
      const idx = row * width + col;
      const targetH = Math.max(IslandTerrain.waterLevel + 0.75, smoothH[bestIdx]);
      if (bestD <= innerHalf) {
        const u = bestD / innerHalf;
        // Sunken road centre grading smoothly up toward the road edges
        heights[idx] = targetH - 0.22 + 0.14 * (u * u);
        layers[idx] = u <= 0.54 ? 8 : 6;
      } else {
        const s = (bestD - innerHalf) / (blendOuter - innerHalf);
        const w = 1 - quinticSmooth(s);
        const shoulderU = Math.min(1, (bestD - innerHalf) / (shoulderOuter - innerHalf));
        const shoulderBerm = bestD <= shoulderOuter ? Math.sin(shoulderU * Math.PI) * 0.14 : 0;
        heights[idx] = (targetH - 0.06 + shoulderBerm) * w + heights[idx] * (1 - w);
        if (bestD <= shoulderOuter) {
          layers[idx] = bestD <= innerHalf + 0.35 ? 6 : layers[idx];
        }
      }
    }
  };

  carveRoadCorridor(heights, layers, heroToTownRoad, 2.4, 4.5, 6, 0.14, IslandTerrain.waterLevel + 0.65, size, worldRadius);
  carveRoadCorridor(heights, layers, lakeRoad, 2.35, 4.4, 6, 0.14, IslandTerrain.waterLevel + 0.65, size, worldRadius);
  carveRoadCorridor(heights, layers, pondRoad, 2.3, 4.3, 6, 0.12, IslandTerrain.waterLevel + 0.65, size, worldRadius);
  carveRoadCorridor(heights, layers, downsRoad, 2.35, 4.4, 6, 0.14, IslandTerrain.waterLevel + 0.65, size, worldRadius);
  carveRoadCorridor(heights, layers, westBridgeRoad, 2.3, 4.3, 6, 0.14, IslandTerrain.waterLevel + 0.65, size, worldRadius);
  carveRoadCorridor(heights, layers, swampTrail, 2.15, 4.1, 8, 0.12, IslandTerrain.waterLevel + 0.35, size, worldRadius);
  carveRoadCorridor(heights, layers, mountainApproachRoad, 2.35, 4.4, 6, 0.14, IslandTerrain.waterLevel + 0.65, size, worldRadius);

  // Smoothly grade the upper mountain approach & the 1.65-turn Spiral Road all the way to Titanspine Peak!
  const summitH = Math.max(76, padHeightAt(spiralPeakX, spiralPeakZ, 82));
  carveGradedMountainShelf(mountainApproachRoad.slice(72), false);
  carveGradedMountainShelf(mountainSpiralRoad, true, summitH - 0.6);

  // Titanspine Peak Summit Overlook Pad (-45, -345)
  levelPlazaCircle(heights, layers, spiralPeakX, spiralPeakZ, 8.0, 14.5, summitH, 3, size, worldRadius);
  // Stamp dirt trail landing right at summit signpost (-42, -335)
  levelPlazaCircle(heights, layers, -42, -335, 3.4, 6.2, summitH - 0.15, 6, size, worldRadius);

  // East Stone Arch Bridge near Riverhaven (46, 49.2, rot 16) dry flush abutments
  levelBridgeAbutment(48.3, 57.5, 1.38);
  levelBridgeAbutment(43.7, 41.0, 1.38);

  // West Creek Stone Arch Bridge (-140, 24.7, rot -29) dry flush abutments over IslandRiver
  levelBridgeAbutment(-144.1, 32.0, 1.38);
  levelBridgeAbutment(-135.9, 17.4, 1.38);

  // Witch's Hollow mud-bank knoll perched in Mirehollow Swamp (-378, 232) — wide flat pad for 2× cottage
  levelPlazaCircle(heights, layers, -378, 232, 8.6, 13.8, swampWaterY + 0.78, 8, size, worldRadius);
  // Wildflower Downs Cottage (-72, 265)
  levelPlazaCircle(heights, layers, -72, 265, 8.6, 14.5, padHeightAt(-72, 265, 3.2), 0, size, worldRadius);
  // Southern Bluff Cottage (74, 345)
  levelPlazaCircle(heights, layers, 74, 345, 7.6, 13.5, padHeightAt(74, 345, 3.5), 0, size, worldRadius);
  // Lakeside Conifer Cottage (146, -152)
  levelPlazaCircle(heights, layers, 146, -152, 8.6, 14.5, Math.max(1.8, padHeightAt(146, -152, 2.4)), 7, size, worldRadius);
  // Pondside Glade Cottage (192, 198)
  levelPlazaCircle(heights, layers, 192, 198, 7.6, 13.2, pondWaterY + 1.15, 0, size, worldRadius);
  // Central Island Treasure Shrine Nook (272, -195)
  levelPlazaCircle(heights, layers, lakeCx, lakeCz, 6.5, 11.5, 5.45, 5, size, worldRadius);
  // Mountain Overlook Sky Lift Landing Nooks
  levelPlazaCircle(heights, layers, 74, -210, 6.5, 11.5, 14.2, 6, size, worldRadius);
  levelPlazaCircle(heights, layers, 86, -242, 7.2, 12.5, 24.5, 6, size, worldRadius);

  // Carve Shadowrock Cavern accessible mouth pocket at (-80, 67)
  {
    const invStep = 1 / step;
    const caveR0 = Math.max(0, Math.floor((MountainCave.z - 22 + worldRadius) * invStep));
    const caveR1 = Math.min(size, Math.ceil((MountainCave.z + 22 + worldRadius) * invStep));
    const caveC0 = Math.max(0, Math.floor((MountainCave.x - 22 + worldRadius) * invStep));
    const caveC1 = Math.min(size, Math.ceil((MountainCave.x + 22 + worldRadius) * invStep));
    for (let row = caveR0; row <= caveR1; row++) {
      for (let col = caveC0; col <= caveC1; col++) {
        const vx = -worldRadius + col * step;
        const vz = -worldRadius + row * step;
        const loc = toMountainCaveLocal(vx, vz);
        if (loc.lz <= 10.5 && loc.lz >= -6.5 && Math.abs(loc.lx) <= 8.5) {
          const edgeFadeX = Math.max(0, 1 - Math.abs(loc.lx) / 8.5);
          const edgeFadeZ = loc.lz > 5.0 ? Math.max(0, 1 - (loc.lz - 5.0) / 5.5) : 1;
          const w = Math.min(1, edgeFadeX * edgeFadeZ * 1.4);
          const idx = row * width + col;
          heights[idx] = heights[idx] * (1 - w) + (MountainCave.floorY - 0.14) * w;
          if (w > 0.4) layers[idx] = 2;
        }
      }
    }
  }

  // 3. Populate Rich Regional Scatter Across Every Biome
  const scatter: ScatterItem[] = [];
  const sampleH = (wx: number, wz: number): number => {
    const col = Math.max(0, Math.min(size, Math.round(((wx + worldRadius) / (2 * worldRadius)) * size)));
    const row = Math.max(0, Math.min(size, Math.round(((wz + worldRadius) / (2 * worldRadius)) * size)));
    return heights[row * width + col] ?? 0;
  };
  const isNearRoad = buildSplineProximityTester(
    [
      heroToTownRoad,
      lakeRoad,
      pondRoad,
      downsRoad,
      westBridgeRoad,
      swampTrail,
      mountainApproachRoad,
      mountainSpiralRoad,
    ],
    14
  );

  const isClearingPad = (wx: number, wz: number): boolean =>
    Math.hypot(wx + 378, wz - 232) < 13.5 || // Witch's Cottage (2×)
    Math.hypot(wx + 72, wz - 265) < 13.0 || // Wildflower Cottage (2×)
    Math.hypot(wx - 74, wz - 345) < 12.0 || // Bluff Cottage (2×)
    Math.hypot(wx - 146, wz + 152) < 13.0 || // Lakeside Cottage (2×)
    Math.hypot(wx - 192, wz - 198) < 12.0 || // Pondside Cottage (2×)
    Math.hypot(wx - 46, wz - 49.2) < 12.0 || // East Stone Arch Bridge
    Math.hypot(wx + 140, wz - 24.7) < 12.0 || // West Creek Stone Arch Bridge
    Math.hypot(wx + 106, wz - 84) < 8.5 || // Hero Start & Skipper clearing
    Math.hypot(wx + 80, wz - 67) < 12.5 || // MountainCave mouth
    Math.hypot(wx - 74, wz + 210) < 8.0 ||
    Math.hypot(wx - 86, wz + 242) < 8.0 ||
    Math.hypot(wx - spiralPeakX, wz - spiralPeakZ) < 12.5 || // Titanspine Summit overlook
    (wx > -66 && wx < 54 && wz > -12 && wz < 92); // Hanklin Village central town (handled by applyRiverhavenVillageToTerrain)

  // Deterministic pseudo-random scatter generator (Fibonacci / golden-angle organic spacing)
  const goldenAngle = 2.399963229728653;

  // A) Grand Conifer Lake District (ultra-dense towering pine forests blanketing coves, shores & eastern ridges)
  for (let i = 0; i < 5400; i++) {
    const a = i * goldenAngle;
    const dist = 34 + Math.sqrt(i / 5400) * 310;
    const wx = lakeCx + Math.cos(a) * dist * 1.15;
    const wz = lakeCz + Math.sin(a) * dist * 0.96;
    if (wx < 45 || wx > 595 || wz < -555 || wz > 65) continue;
    if (isClearingPad(wx, wz) || isNearRoad(wx, wz, 4.5) || getFullRiverDist(wx, wz) < 7.5) continue;
    const h = sampleH(wx, wz);
    if (h < lakeWaterY + 0.55 || h > 47) continue;
    const groveNoise = fbm(wx * 0.014 + 1.4, wz * 0.014 - 2.8, 2);
    const r = hash2(wx, wz);
    // Keep only tiny scenic clearings in an otherwise deep, towering evergreen forest
    if (groveNoise < -0.44 && r < 0.35) continue;
    const kind: ScatterItem['kind'] =
      r < 0.78
        ? 'pine'
        : r < 0.85
        ? 'birch'
        : r < 0.9
        ? 'rock'
        : r < 0.95
        ? 'fern'
        : r < 0.98
        ? 'bush'
        : 'mushroom';
    scatter.push({
      id: uid(),
      kind,
      x: wx,
      z: wz,
      size:
        kind === 'pine'
          ? 0.62 + hash2(wz, wx) * 1.12
          : kind === 'birch'
          ? 0.92 + hash2(wz, wx) * 0.54
          : 0.8 + hash2(wz, wx) * 0.55,
      rotation: (r * Math.PI * 2) % (Math.PI * 2),
    });
  }

  // Central Conifer Island trees & boulders
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2 + 0.2;
    const rDist = 6.2 + (i % 5) * 3.1;
    const wx = lakeCx + Math.cos(a) * rDist;
    const wz = lakeCz + Math.sin(a) * rDist * 0.84;
    if (Math.hypot(wx - lakeCx, wz - lakeCz) < 5.5) continue;
    scatter.push({
      id: uid(),
      kind: i % 6 === 0 ? 'rock' : i % 7 === 0 ? 'fern' : 'pine',
      x: wx,
      z: wz,
      size: 0.66 + (i % 5) * 0.24,
      rotation: a * 1.3,
    });
  }

  // Grand Lake shoreline reeds & cattails
  for (let i = 0; i < 84; i++) {
    const a = (i / 84) * Math.PI * 2;
    const wob = 1 + 0.14 * Math.sin(a * 3 + 0.8) + 0.08 * Math.cos(a * 5 - 1.4);
    const wx = lakeCx + Math.cos(a) * (lakeRx * wob * (0.95 + (i % 3) * 0.04));
    const wz = lakeCz + Math.sin(a) * (lakeRz * wob * (0.95 + (i % 3) * 0.04));
    if (Math.hypot(wx - 146, wz + 152) < 12) continue;
    scatter.push({
      id: uid(),
      kind: i % 2 === 0 ? 'cattail' : 'reed',
      x: wx,
      z: wz,
      size: 0.9 + (i % 4) * 0.14,
      rotation: a,
    });
  }

  // B) South-East Serene Lilypad Pond — dense floating lilypads + lotus blooms + reeds + cattails
  for (let i = 0; i < 72; i++) {
    const a = i * goldenAngle;
    const rr = 0.16 + Math.sqrt(i / 72) * 0.72;
    const wx = pondCx + Math.cos(a) * pondRx * rr;
    const wz = pondCz + Math.sin(a) * pondRz * rr;
    scatter.push({
      id: uid(),
      kind: 'lilypad',
      x: wx,
      z: wz,
      size: 0.82 + hash2(wx * 3, wz * 3) * 0.56,
      rotation: (hash2(wz, wx) * Math.PI * 2) % (Math.PI * 2),
    });
  }
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    const rScale = 0.94 + (i % 3) * 0.06;
    const wx = pondCx + Math.cos(a) * pondRx * rScale;
    const wz = pondCz + Math.sin(a) * pondRz * rScale;
    scatter.push({
      id: uid(),
      kind: i % 3 === 0 ? 'cattail' : i % 3 === 1 ? 'reed' : 'fern',
      x: wx,
      z: wz,
      size: 0.92 + (i % 4) * 0.16,
      rotation: a + 0.4,
    });
  }

  // B2) Whispering Lilypond Glade Woods — lush dense birches, oaks & pines framing the pond & cottage
  for (let i = 0; i < 920; i++) {
    const a = i * goldenAngle + 0.35;
    const dist = 31 + Math.sqrt(i / 920) * 135;
    const wx = pondCx + Math.cos(a) * dist * 1.08;
    const wz = pondCz + Math.sin(a) * dist * 0.98;
    if (Math.hypot((wx - pondCx) / (pondRx + 5.0), (wz - pondCz) / (pondRz + 5.0)) < 1.0) continue;
    if (isClearingPad(wx, wz) || isNearRoad(wx, wz, 4.2)) continue;
    const h = sampleH(wx, wz);
    if (h < IslandTerrain.waterLevel + 0.65 || h > 24) continue;
    const r = hash2(wx * 1.5, wz * 1.9);
    const kind: ScatterItem['kind'] =
      r < 0.38 ? 'birch' : r < 0.68 ? 'oak' : r < 0.84 ? 'pine' : r < 0.92 ? 'fern' : 'berryBush';
    scatter.push({
      id: uid(),
      kind,
      x: wx,
      z: wz,
      size: 0.92 + hash2(wz, wx) * 0.58,
      rotation: (r * Math.PI * 2) % (Math.PI * 2),
    });
  }

  // C) Wildflower Downs — lush undulating meadows full of colorful flower drifts & tallGrass
  for (let i = 0; i < 1450; i++) {
    const a = i * goldenAngle + 0.5;
    const dist = 24 + Math.sqrt(i / 1450) * 335;
    const wx = -15 + Math.cos(a) * dist * 1.05;
    const wz = 245 + Math.sin(a) * dist * 0.9;
    if (wx < -235 || wx > 390 || wz < 75 || wz > 555) continue;
    if (Math.hypot((wx - pondCx) / (pondRx + 6), (wz - pondCz) / (pondRz + 6)) < 1.05) continue;
    if (isClearingPad(wx, wz) || isNearRoad(wx, wz, 4.0)) continue;
    const h = sampleH(wx, wz);
    if (h < IslandTerrain.waterLevel + 0.65 || h > 20) continue;
    const r = hash2(wx * 1.7, wz * 1.3);
    scatter.push({
      id: uid(),
      kind:
        r < 0.52
          ? 'flower'
          : r < 0.78
          ? 'tallGrass'
          : r < 0.88
          ? 'bush'
          : 'berryBush',
      x: wx,
      z: wz,
      size: 0.88 + hash2(wz, wx) * 0.48,
      rotation: (r * Math.PI * 2) % (Math.PI * 2),
    });
  }

  // C2) Dense Countryside Woodland Groves & Copses weaving around sunlit Wildflower Downs clearings
  for (let i = 0; i < 2900; i++) {
    const a = i * goldenAngle + 1.85;
    const dist = 20 + Math.sqrt(i / 2900) * 350;
    const wx = 10 + Math.cos(a) * dist * 1.08;
    const wz = 250 + Math.sin(a) * dist * 0.92;
    if (wx < -245 || wx > 440 || wz < 65 || wz > 565) continue;
    if (Math.hypot((wx - pondCx) / (pondRx + 6), (wz - pondCz) / (pondRz + 6)) < 1.08) continue;
    if (isClearingPad(wx, wz) || isNearRoad(wx, wz, 4.4) || getFullRiverDist(wx, wz) < 7.2) continue;
    const h = sampleH(wx, wz);
    if (h < IslandTerrain.waterLevel + 0.7 || h > 26) continue;
    // Domain-modulated copses: dense wooded belts framing open flower-meadow clearings
    const copseNoise = fbm(wx * 0.0115 - 2.3, wz * 0.0115 + 1.9, 2);
    if (copseNoise < -0.2) continue;
    const r = hash2(wx * 2.3, wz * 1.1);
    const kind: ScatterItem['kind'] =
      r < 0.44 ? 'oak' : r < 0.76 ? 'birch' : r < 0.9 ? 'pine' : r < 0.96 ? 'bush' : 'berryBush';
    scatter.push({
      id: uid(),
      kind,
      x: wx,
      z: wz,
      size: 0.94 + hash2(wz, wx) * 0.64,
      rotation: (r * Math.PI * 2) % (Math.PI * 2),
    });
  }

  // D) Concentrated Mirehollow Swamp — ALL swamp trees stand strictly in knee-deep murky water (zero trees on dry swamp land!)
  for (let i = 0; i < 1100; i++) {
    const a = i * goldenAngle + 1.1;
    const dist = 6 + Math.sqrt(i / 1100) * 92;
    const wx = swampCx + Math.cos(a) * dist * 0.96;
    const wz = swampCz + Math.sin(a) * dist * 1.04;
    if (isClearingPad(wx, wz) || isNearRoad(wx, wz, 4.4)) continue;
    const h = sampleH(wx, wz);
    const r = hash2(wx * 2.1, wz * 2.7);

    // Strictly knee-deep murky water band (0.30m..0.95m submerged beneath swampWaterY)
    const inKneeDeepMire = h <= swampWaterY - 0.30 && h >= swampWaterY - 0.95;
    if (inKneeDeepMire) {
      if (r < 0.34) {
        // Brooding mossy swamp cypress / deadwood rising directly out of knee-deep murky water
        scatter.push({
          id: uid(),
          kind: 'deadTree',
          x: wx,
          z: wz,
          size: 0.96 + hash2(wz, wx) * 0.72,
          rotation: (r * Math.PI * 2) % (Math.PI * 2),
        });
      } else if (r < 0.62) {
        scatter.push({
          id: uid(),
          kind: r < 0.45 ? 'lilypad' : r < 0.54 ? 'reed' : 'cattail',
          x: wx,
          z: wz,
          size: 0.92 + hash2(wz, wx) * 0.44,
          rotation: (r * Math.PI * 2) % (Math.PI * 2),
        });
      } else if (r < 0.7) {
        // Half-submerged mossy mire stepping stones
        scatter.push({
          id: uid(),
          kind: 'rock',
          rockClass: r < 0.67 ? 'rock' : 'boulder',
          x: wx,
          z: wz,
          size: 0.56 + hash2(wz, wx) * 0.55,
          rotation: (r * Math.PI * 2) % (Math.PI * 2),
        });
      }
    } else if (h > swampWaterY - 0.30 && h <= swampWaterY + 1.25) {
      // Wet squelchy mud bank rim & swamp hummocks: dead marsh grass tufts (tallGrass), low reeds, cattails, ferns & bog mushrooms (never dry-ground trees!)
      if (r < 0.78) {
        scatter.push({
          id: uid(),
          kind:
            r < 0.42
              ? 'tallGrass'
              : r < 0.54
              ? 'cattail'
              : r < 0.64
              ? 'reed'
              : r < 0.72
              ? 'fern'
              : 'mushroom',
          x: wx,
          z: wz,
          size: r < 0.42 ? 0.68 + hash2(wz, wx) * 0.38 : 0.85 + hash2(wz, wx) * 0.42,
          rotation: (r * Math.PI * 2) % (Math.PI * 2),
        });
      }
    }
  }

  // D2) Mirehollow Mud-Bank Dead Grass Drifts, Fairy Mushroom Clusters & Shoreline Sedges
  for (let i = 0; i < 340; i++) {
    const a = i * goldenAngle + 0.63;
    const dist = 42 + Math.sqrt(i / 340) * 68;
    const wx = swampCx + Math.cos(a) * dist * 0.96;
    const wz = swampCz + Math.sin(a) * dist * 1.04;
    if (isClearingPad(wx, wz) || isNearRoad(wx, wz, 4.4)) continue;
    const h = sampleH(wx, wz);
    const r = hash2(wx * 3.1, wz * 1.9);
    if (h >= swampWaterY - 0.25 && h <= swampWaterY + 0.75) {
      scatter.push({
        id: uid(),
        kind: r < 0.48 ? 'tallGrass' : r < 0.72 ? 'cattail' : r < 0.9 ? 'reed' : 'rock',
        rockClass: r >= 0.9 ? 'rock' : undefined,
        x: wx,
        z: wz,
        size:
          r >= 0.9
            ? 0.52 + hash2(wz, wx) * 0.42
            : r < 0.48
            ? 0.65 + hash2(wz, wx) * 0.36
            : 0.96 + hash2(wz, wx) * 0.45,
        rotation: (r * Math.PI * 2) % (Math.PI * 2),
      });
    } else if (h > swampWaterY + 0.75 && h < 3.6) {
      if (r < 0.58) {
        scatter.push({
          id: uid(),
          kind: 'tallGrass',
          x: wx,
          z: wz,
          size: 0.64 + hash2(wz, wx) * 0.38,
          rotation: (r * Math.PI * 2) % (Math.PI * 2),
        });
      } else if (r < 0.82) {
        const ringCount = 3 + (i % 3);
        const ringR = 0.62 + (i % 4) * 0.2;
        for (let m = 0; m < ringCount; m++) {
          const ma = (m / ringCount) * Math.PI * 2 + r * 3.1;
          scatter.push({
            id: uid(),
            kind: 'mushroom',
            x: wx + Math.cos(ma) * ringR,
            z: wz + Math.sin(ma) * ringR,
            size: 0.72 + hash2(wx + m, wz - m) * 0.48,
            rotation: ma,
          });
        }
      }
    }
  }

  // E1) Colossal Northern Mountain Range — thick evergreen conifer forests blanketing ridges, flanks & alpine slopes
  for (let i = 0; i < 3600; i++) {
    const a = i * goldenAngle + 0.77;
    const dist = 30 + Math.sqrt(i / 3600) * 435;
    const wx = -90 + Math.cos(a) * dist * 1.18;
    const wz = -270 + Math.sin(a) * dist * 0.62;
    if (wx < -560 || wx > 215 || wz < -550 || wz > -36) continue;
    if (isClearingPad(wx, wz) || isNearRoad(wx, wz, 4.5) || getFullRiverDist(wx, wz) < 7.5) continue;
    const h = sampleH(wx, wz);
    if (h < IslandTerrain.waterLevel + 0.7 || h > 48) continue;
    const slopeNoise = fbm(wx * 0.015 + 3.1, wz * 0.015 - 1.7, 2);
    const r = hash2(wx * 1.37, wz * 1.91);
    if (slopeNoise < -0.46 && r < 0.35) continue;
    const kind: ScatterItem['kind'] =
      r < 0.84 ? 'pine' : r < 0.91 ? 'birch' : r < 0.97 ? 'rock' : 'bush';
    scatter.push({
      id: uid(),
      kind,
      x: wx,
      z: wz,
      size:
        kind === 'pine'
          ? 0.58 + hash2(wz, wx) * 1.14
          : kind === 'birch'
          ? 0.9 + hash2(wz, wx) * 0.48
          : 0.82 + hash2(wz, wx) * 0.55,
      rotation: (r * Math.PI * 2) % (Math.PI * 2),
    });
  }

  // E1b) Alpine Krummholz Timberline (36m-54m) & High-Peak Glacial Granite Scree (45m-84m)
  for (let i = 0; i < 1650; i++) {
    const a = i * goldenAngle + 1.91;
    const dist = 12 + Math.sqrt(i / 1650) * 395;
    const wx = -85 + Math.cos(a) * dist * 1.18;
    const wz = -310 + Math.sin(a) * dist * 0.52;
    if (wx < -545 || wx > 245 || wz < -555 || wz > -135) continue;
    if (isClearingPad(wx, wz) || isNearRoad(wx, wz, 4.4)) continue;
    const h = sampleH(wx, wz);
    if (h < 34) continue;
    const screeCluster = ridgedFbm(wx * 0.022 + 4.4, wz * 0.022 - 2.1, 2);
    const r = hash2(wx * 2.71, wz * 1.53);
    if (h <= 53.5) {
      // Hardy stunted alpine krummholz pines, mountain scrub & granite outcrops along timberline
      if (r < 0.44) {
        scatter.push({
          id: uid(),
          kind: 'pine',
          x: wx,
          z: wz,
          size: 0.46 + (1 - Math.min(1, (h - 34) / 20)) * 0.36 + hash2(wz, wx) * 0.22,
          rotation: (r * Math.PI * 2) % (Math.PI * 2),
        });
      } else if (r < 0.58 && h < 45) {
        scatter.push({
          id: uid(),
          kind: 'bush',
          x: wx,
          z: wz,
          size: 0.55 + hash2(wz, wx) * 0.3,
          rotation: (r * Math.PI * 2) % (Math.PI * 2),
        });
      } else if (screeCluster > 0.28 || r > 0.72) {
        scatter.push({
          id: uid(),
          kind: 'rock',
          rockClass: r > 0.88 ? 'boulder' : 'rock',
          x: wx,
          z: wz,
          size: 0.55 + hash2(wz, wx) * 0.95,
          rotation: (r * Math.PI * 2) % (Math.PI * 2),
        });
      }
    } else {
      // High glacial snow crests & sheer mountain ridges: weathered boulders, angular talus & frost pebbles
      if (screeCluster < 0.22 && r < 0.58) continue;
      const isBoulder = r > 0.72;
      const isPebble = r < 0.26;
      scatter.push({
        id: uid(),
        kind: 'rock',
        rockClass: isBoulder ? 'boulder' : isPebble ? 'pebble' : 'rock',
        x: wx,
        z: wz,
        size: isBoulder
          ? 0.95 + hash2(wz, wx) * 1.25
          : isPebble
          ? 0.22 + hash2(wz, wx) * 0.16
          : 0.52 + hash2(wz, wx) * 0.58,
        rotation: (r * Math.PI * 2) % (Math.PI * 2),
      });
    }
  }

  // F1) Dense Riverhaven Oak Woods — lush storybook oak forests ringing the village & nearby bridges
  for (let i = 0; i < 1250; i++) {
    const a = i * goldenAngle + 1.42;
    const dist = 44 + Math.sqrt(i / 1250) * 128;
    const wx = -2 + Math.cos(a) * dist;
    const wz = 42 + Math.sin(a) * dist;
    if (isClearingPad(wx, wz) || isNearRoad(wx, wz, 4.2) || getFullRiverDist(wx, wz) < 7.2) continue;
    const h = sampleH(wx, wz);
    if (h < IslandTerrain.waterLevel + 0.65 || h > 24) continue;
    const gladeNoise = fbm(wx * 0.016 - 4.1, wz * 0.016 + 2.6, 2);
    const r = hash2(wx * 2.13, wz * 1.73);
    if (gladeNoise < -0.4 && r < 0.4) continue;
    const kind: ScatterItem['kind'] =
      r < 0.72 ? 'oak' : r < 0.88 ? 'birch' : r < 0.95 ? 'bush' : 'fern';
    scatter.push({
      id: uid(),
      kind,
      x: wx,
      z: wz,
      size:
        kind === 'oak' || kind === 'birch'
          ? 0.94 + hash2(wz, wx) * 0.62
          : 0.85 + hash2(wz, wx) * 0.45,
      rotation: (r * Math.PI * 2) % (Math.PI * 2),
    });
  }

  // E2) Western Woods, River Valleys & Outer Coastal Bluffs (dense mixed BotW forests across remaining landmass)
  for (let i = 0; i < 3600; i++) {
    const a = i * goldenAngle + 2.1;
    const dist = 54 + Math.sqrt(i / 3600) * 530;
    const wx = Math.cos(a) * dist;
    const wz = Math.sin(a) * dist;
    if (wx > 55 && wz < 58) continue; // NE lake district covered above
    if (Math.hypot((wx - swampCx) / 104, (wz - swampCz) / 112) < 1.0) continue; // Concentrated swamp basin + mud rim covered above
    if (wz < -38 && wx > -555 && wx < 210) continue; // Mountain range covered above
    if (wx > -235 && wx < 420 && wz > 70 && wz < 555) continue; // Wildflower Downs covered above
    if (Math.hypot(wx + 2, wz - 42) < 162) continue; // Village Oak Belt covered above
    if (isClearingPad(wx, wz) || isNearRoad(wx, wz, 4.4) || getFullRiverDist(wx, wz) < 7.6) continue;
    const h = sampleH(wx, wz);
    if (h < IslandTerrain.waterLevel + 0.6 || h > 42) continue;
    const forestNoise = fbm(wx * 0.011 + 5.2, wz * 0.011 - 3.7, 2);
    const r = hash2(wx * 0.9, wz * 1.1);
    if (forestNoise < -0.4 && r < 0.35) continue;
    const kind: ScatterItem['kind'] =
      h > 13.5
        ? r < 0.78
          ? 'pine'
          : r < 0.9
          ? 'birch'
          : 'rock'
        : r < 0.42
        ? 'oak'
        : r < 0.68
        ? 'birch'
        : r < 0.88
        ? 'pine'
        : r < 0.94
        ? 'bush'
        : r < 0.98
        ? 'rock'
        : 'fern';
    scatter.push({
      id: uid(),
      kind,
      x: wx,
      z: wz,
      size:
        kind === 'pine' || kind === 'oak' || kind === 'birch'
          ? 0.94 + hash2(wz, wx) * 0.68
          : 0.84 + hash2(wz, wx) * 0.48,
      rotation: (r * Math.PI * 2) % (Math.PI * 2),
    });
  }

  // F3) Natural Tree Flora Congregation Rules — clumps of grass, rocks, bushes, flowers & ferns naturally gather around ~36% of trees
  const existingTrees = scatter.filter(
    (s) => s.kind === 'oak' || s.kind === 'pine' || s.kind === 'birch'
  );
  let congregatedTrees = 0;
  for (let ti = 0; ti < existingTrees.length && congregatedTrees < 480; ti++) {
    const t = existingTrees[ti];
    const roll = hash2(t.x * 1.91 + 3.7, t.z * 2.37 - 1.9);
    if (roll > 0.36) continue;
    if (Math.hypot((t.x - swampCx) / 104, (t.z - swampCz) / 112) < 1.0) continue;
    if (isClearingPad(t.x, t.z) || isNearRoad(t.x, t.z, 4.8)) continue;
    const baseH = sampleH(t.x, t.z);
    if (baseH < IslandTerrain.waterLevel + 0.65 || baseH > 38) continue;
    congregatedTrees++;

    const count = 2 + Math.floor(hash2(t.z * 3.11, t.x * 1.73) * 4); // 2..5 organic companions
    const baseAngle = hash2(t.x * 0.87, t.z * 1.29) * Math.PI * 2;
    for (let c = 0; c < count; c++) {
      const ca = baseAngle + (c / count) * Math.PI * 2 + (hash2(t.x + c * 5.3, t.z - c * 3.1) - 0.5) * 0.72;
      const dist = (1.05 + hash2(t.z - c * 2.7, t.x + c * 4.1) * 1.95) * Math.max(0.85, t.size);
      const cx = t.x + Math.cos(ca) * dist;
      const cz = t.z + Math.sin(ca) * dist;
      if (isClearingPad(cx, cz) || isNearRoad(cx, cz, 3.8) || getFullRiverDist(cx, cz) < 6.5) continue;
      const ch = sampleH(cx, cz);
      if (ch < IslandTerrain.waterLevel + 0.4 || Math.abs(ch - baseH) > 2.2) continue;

      const kr = hash2(cx * 2.83, cz * 1.49);
      let kind: ScatterItem['kind'];
      let rockClass: ScatterItem['rockClass'] | undefined;
      let sz: number;
      if (kr < 0.34) {
        kind = 'tallGrass';
        sz = 0.75 + hash2(cz, cx) * 0.58;
      } else if (kr < 0.54) {
        kind = 'fern';
        sz = 0.78 + hash2(cz, cx) * 0.48;
      } else if (kr < 0.72) {
        kind = t.kind === 'pine' ? 'rock' : 'flower';
        rockClass = kind === 'rock' ? (kr < 0.65 ? 'rock' : 'boulder') : undefined;
        sz = kind === 'rock' ? 0.38 + hash2(cz, cx) * 0.48 : 0.82 + hash2(cz, cx) * 0.38;
      } else if (kr < 0.87) {
        kind = kr < 0.81 ? 'bush' : 'berryBush';
        sz = 0.62 + hash2(cz, cx) * 0.42;
      } else {
        kind = 'rock';
        rockClass = kr < 0.95 ? 'rock' : 'boulder';
        sz = rockClass === 'boulder' ? 0.62 + hash2(cz, cx) * 0.38 : 0.32 + hash2(cz, cx) * 0.28;
      }
      scatter.push({
        id: uid(),
        kind,
        rockClass,
        x: cx,
        z: cz,
        size: sz,
        rotation: (kr * Math.PI * 2) % (Math.PI * 2),
      });
    }
  }

  // G2) Monumental Truck-Sized Landscape Boulders (3.5m-6.3m) & Companion Rock Outcrops across the island
  const rockShapes: NonNullable<ScatterItem['rockShape']>[] = ['crag', 'cobble', 'slab', 'crag'];
  const rockPatterns: NonNullable<ScatterItem['rockPattern']>[] = ['stratified', 'mossyCracks', 'speckled'];
  const rockPalettes = ['#8B939D', '#7E8690', '#968F84', '#7C847E', '#908B84'];
  let placedBoulderFormations = 0;
  for (let i = 0; i < 420 && placedBoulderFormations < 118; i++) {
    const a = i * goldenAngle + 0.41;
    const dist = 68 + Math.sqrt(i / 420) * 505;
    const wx = Math.cos(a) * dist;
    const wz = Math.sin(a) * dist;
    if (Math.hypot((wx - swampCx) / 96, (wz - swampCz) / 104) < 1.0) continue;
    if (Math.hypot(wx + 10, wz - 54) < 62) continue; // Keep Riverhaven village square open
    if (isClearingPad(wx, wz) || isNearRoad(wx, wz, 8.2) || getFullRiverDist(wx, wz) < 9.5) continue;
    const h = sampleH(wx, wz);
    if (h < IslandTerrain.waterLevel + 0.85 || h > 56) continue;
    const r0 = hash2(wx * 1.31, wz * 2.17);
    const r1 = hash2(wz * 1.79, wx * 0.93);
    // Favor dramatic outcrops on hillsides, mountain skirts, coastal bluffs & meadow knolls
    if (h < 4.5 && r0 > 0.56) continue;
    placedBoulderFormations++;

    // Main truck-sized boulder (diameter ~1.44 * size => size 2.35..4.35 = 3.4m..6.3m wide!)
    const mainSize = 2.35 + r0 * 2.0;
    const shape = rockShapes[i % rockShapes.length];
    const pattern = rockPatterns[(i + 1) % rockPatterns.length];
    const color = rockPalettes[i % rockPalettes.length];
    scatter.push({
      id: uid(),
      kind: 'rock',
      rockClass: 'largeBoulder',
      rockShape: shape,
      rockPattern: pattern,
      rockColorHex: color,
      x: wx,
      z: wz,
      size: mainSize,
      rotation: r1 * Math.PI * 2,
    });

    // 1-2 slightly smaller companion boulders (2.0m..3.3m) nestled beside the giant boulder
    const companionCount = r1 > 0.42 ? 2 : 1;
    for (let c = 0; c < companionCount; c++) {
      const ca = r1 * Math.PI * 2 + c * 2.15 + 0.45;
      const compSize = 1.35 + hash2(wx + c * 7.1, wz - c * 4.3) * 0.92;
      const sep = mainSize * 0.62 + compSize * 0.55;
      const cx = wx + Math.cos(ca) * sep;
      const cz = wz + Math.sin(ca) * sep;
      if (isClearingPad(cx, cz) || isNearRoad(cx, cz, 5.2)) continue;
      const ch = sampleH(cx, cz);
      if (ch < IslandTerrain.waterLevel + 0.4) continue;
      scatter.push({
        id: uid(),
        kind: 'rock',
        rockClass: 'largeBoulder',
        rockShape: rockShapes[(i + c + 1) % rockShapes.length],
        rockPattern: pattern,
        rockColorHex: color,
        x: cx,
        z: cz,
        size: compSize,
        rotation: (ca + 1.1) % (Math.PI * 2),
      });
    }

    // 2-3 hugging grass clumps, ferns, shrubs or field stones grounding the boulder base
    const accentCount = 2 + (i % 2);
    for (let k = 0; k < accentCount; k++) {
      const ka = r0 * Math.PI * 2 + k * 2.25 + 1.1;
      const rad = mainSize * 0.78 + 0.55 + hash2(wx - k * 3.1, wz + k * 5.7) * 0.95;
      const ax = wx + Math.cos(ka) * rad;
      const az = wz + Math.sin(ka) * rad;
      if (isNearRoad(ax, az, 4.0) || sampleH(ax, az) < IslandTerrain.waterLevel + 0.4) continue;
      const ak = hash2(ax * 2.1, az * 2.9);
      scatter.push({
        id: uid(),
        kind: ak < 0.42 ? 'tallGrass' : ak < 0.68 ? 'fern' : ak < 0.85 ? 'bush' : 'rock',
        rockClass: ak >= 0.85 ? 'rock' : undefined,
        x: ax,
        z: az,
        size: ak >= 0.85 ? 0.35 + ak * 0.25 : 0.78 + ak * 0.45,
        rotation: ka,
      });
    }
  }

  // G) Riverbank Gravel Pebbles, Pondside Lotus Verges & Woodland Understory Micro-Details
  for (let i = 0; i < 640; i++) {
    const t = i / 640;
    const rx = -220 + t * 440;
    const rzCenter = getFullRiverCenterZ(rx);
    const side = i % 2 === 0 ? 1 : -1;
    const r0 = hash2(rx * 1.93, i * 0.71);
    const r1 = hash2(i * 1.17, rx * 0.83);
    const bankOff = 4.6 + r0 * 3.8;
    const wx = rx;
    const wz = rzCenter + side * bankOff;
    if (isClearingPad(wx, wz) || Math.hypot(wx - 46, wz - 49.2) < 9.5 || Math.hypot(wx + 140, wz - 24.7) < 9.5) continue;
    const h = sampleH(wx, wz);
    if (h < IslandTerrain.waterLevel - 0.15 || h > 10) continue;
    const kind: ScatterItem['kind'] =
      r1 < 0.36 ? 'rock' : r1 < 0.62 ? 'reed' : r1 < 0.82 ? 'fern' : r1 < 0.92 ? 'cattail' : 'flower';
    scatter.push({
      id: uid(),
      kind,
      rockClass: kind === 'rock' ? (r0 < 0.65 ? 'pebble' : 'rock') : undefined,
      x: wx,
      z: wz,
      size:
        kind === 'rock'
          ? r0 < 0.65
            ? 0.19 + r1 * 0.14
            : 0.42 + r1 * 0.35
          : 0.82 + r0 * 0.42,
      rotation: (r0 * Math.PI * 2) % (Math.PI * 2),
    });
  }

  // F2) BotW Road Details — Pebbles, Roadside Rocks, Weeds, Odd Wildflowers & Intermittent Center-Strip Grass Rows
  const decorateBotwDirtRoad = (
    samples: SplineSample[],
    opts: {
      sampleStep?: number;
      flowerChance?: number;
      allowCenterGrass?: boolean;
      maxElevation?: number;
    } = {}
  ) => {
    const stepN = opts.sampleStep ?? 1;
    const flowerChance = opts.flowerChance ?? 0.22;
    const allowCenter = opts.allowCenterGrass ?? true;
    const maxElev = opts.maxElevation ?? 38;
    for (let i = 2; i < samples.length - 2; i += stepN) {
      const s = samples[i];
      if (getFullRiverDist(s.x, s.z) < 7.6) continue;
      if (Math.hypot(s.x + 10, s.z - 54) < 28) continue; // Keep Village center clean
      if (Math.hypot(s.x - 46, s.z - 49.2) < 10.2) continue; // Keep East Stone Bridge clear
      if (Math.hypot(s.x + 140, s.z - 24.7) < 10.2) continue; // Keep West Stone Bridge clear
      if (isClearingPad(s.x, s.z)) continue;
      const h = sampleH(s.x, s.z);
      if (h < IslandTerrain.waterLevel + 0.35 || h > maxElev) continue;

      const nx = -s.tz;
      const nz = s.tx;
      const r0 = hash2(s.x * 1.13, s.z * 1.71);
      const r1 = hash2(s.x * 2.31 + 7.1, s.z * 0.93);
      const r2 = hash2(s.x * 0.67, s.z * 2.47 - 4.3);

      // 1. Intermittent small rows of grass right down the middle of worn two-track dirt roads
      if (allowCenter && h < 28) {
        const medianField = fbm(s.x * 0.048 + 2.1, s.z * 0.048 - 1.7, 2);
        if (medianField > 0.14 && r0 < 0.78) {
          const jitterLat = (r1 - 0.5) * 0.36;
          scatter.push({
            id: uid(),
            kind: 'tallGrass',
            x: s.x + nx * jitterLat,
            z: s.z + nz * jitterLat,
            size: 0.48 + r2 * 0.3,
            rotation: (r0 * Math.PI * 2) % (Math.PI * 2),
          });
        }
      }

      // 2. Shoulder pebbles (non-blocking), roadside weeds (tallGrass/fern), odd wildflowers & occasional rocks
      for (const side of [-1, 1]) {
        const rs = side < 0 ? r1 : r2;
        const rs2 = side < 0 ? r2 : r0;
        // Pebbles tucked naturally along the edge of the dirt track
        if (rs < 0.68) {
          const pebOff = 1.75 + rs2 * 1.25;
          scatter.push({
            id: uid(),
            kind: 'rock',
            rockClass: 'pebble',
            x: s.x + nx * side * pebOff + (r0 - 0.5) * 0.6,
            z: s.z + nz * side * pebOff + (r1 - 0.5) * 0.6,
            size: 0.18 + rs2 * 0.15,
            rotation: (rs * Math.PI * 2) % (Math.PI * 2),
          });
        }
        // Weeds, ferns & odd wildflowers along grassy verges
        if (rs2 < 0.62) {
          const vergeOff = 2.45 + rs * 1.45;
          const vx = s.x + nx * side * vergeOff;
          const vz = s.z + nz * side * vergeOff;
          let kind: ScatterItem['kind'] = 'tallGrass';
          if (s.x < -215 && s.z > 80) {
            kind = rs < 0.45 ? 'fern' : rs < 0.78 ? 'tallGrass' : 'mushroom';
          } else if (rs < flowerChance) {
            kind = 'flower';
          } else if (rs < flowerChance + 0.24) {
            kind = 'fern';
          }
          scatter.push({
            id: uid(),
            kind,
            x: vx,
            z: vz,
            size: kind === 'flower' ? 0.8 + rs2 * 0.35 : 0.68 + rs2 * 0.42,
            rotation: (rs2 * Math.PI * 2) % (Math.PI * 2),
          });
        }
        // Occasional small/medium boulders along outer verge or alpine bends
        if (rs > 0.86 || (h > 14 && rs > 0.74)) {
          const rockOff = 3.25 + rs2 * 1.1;
          scatter.push({
            id: uid(),
            kind: 'rock',
            rockClass: rs > 0.94 ? 'boulder' : 'rock',
            x: s.x + nx * side * rockOff,
            z: s.z + nz * side * rockOff,
            size: 0.42 + rs2 * 0.46,
            rotation: (r0 * Math.PI * 2) % (Math.PI * 2),
          });
        }
      }
    }
  };

  decorateBotwDirtRoad(heroToTownRoad, { flowerChance: 0.28 });
  decorateBotwDirtRoad(lakeRoad, { flowerChance: 0.22 });
  decorateBotwDirtRoad(pondRoad, { flowerChance: 0.34 });
  decorateBotwDirtRoad(downsRoad, { flowerChance: 0.38 });
  decorateBotwDirtRoad(westBridgeRoad, { flowerChance: 0.22 });
  decorateBotwDirtRoad(swampTrail, { flowerChance: 0.08, allowCenterGrass: true });
  decorateBotwDirtRoad(mountainApproachRoad, { flowerChance: 0.16, maxElevation: 42 });
  decorateBotwDirtRoad(mountainSpiralRoad, {
    sampleStep: 2,
    flowerChance: 0.1,
    allowCenterGrass: true,
    maxElevation: 72,
  });

  // 4. WaterBodies (Emerald Conifer Lake, Hillside Lilypad Pond, 3 Dark Swamp Bayous)
  const waterBodies: WaterBodyConfig[] = [
    {
      id: 'wb-conifer-lake',
      name: 'Azure Pine Lake',
      kind: 'lake',
      center: [lakeCx, lakeCz],
      radiusX: lakeRx,
      radiusZ: lakeRz,
      width: 24,
      waterLevelOffset: 0.22,
      waterColor: '#1E828E',
      deepMurkColor: '#0A2C3B',
      opacity: 0.88,
      clarity: 0.72,
      murkiness: 0.2,
      depth: 3.6,
      foamAmount: 0.72,
      waveSpeed: 0.82,
      windRipple: 0.68,
      flowSpeed: 0.14,
      flowAngleDeg: 35,
      bankSlope: 0.48,
      bankSmoothness: 0.7,
      shoreNoise: 0.28,
    },
    {
      id: 'wb-lilypad-pond',
      name: 'Whispering Lilypond',
      kind: 'pond',
      center: [pondCx, pondCz],
      radiusX: pondRx,
      radiusZ: pondRz,
      width: 12,
      waterLevelOffset: 2.35,
      waterColor: '#2E917B',
      deepMurkColor: '#123B32',
      opacity: 0.84,
      clarity: 0.78,
      murkiness: 0.18,
      depth: 1.5,
      foamAmount: 0.26,
      waveSpeed: 0.42,
      windRipple: 0.35,
      flowSpeed: 0.05,
      flowAngleDeg: 0,
      bankSlope: 0.55,
      bankSmoothness: 0.8,
      shoreNoise: 0.18,
    },
    {
      id: 'wb-swamp-mire',
      name: 'Mirehollow Murky Mire',
      kind: 'pond',
      center: [swampCx, swampCz],
      radiusX: swampRx,
      radiusZ: swampRz,
      width: 14,
      waterLevelOffset: 0.14,
      waterColor: '#25331E',
      deepMurkColor: '#0C1309',
      opacity: 0.96,
      clarity: 0.08,
      murkiness: 0.96,
      depth: 0.74,
      foamAmount: 0.03,
      waveSpeed: 0.12,
      windRipple: 0.1,
      flowSpeed: 0.01,
      flowAngleDeg: 180,
      bankSlope: 0.65,
      bankSmoothness: 0.75,
      shoreNoise: 0.28,
    },
  ];

  // Store authored RoadSplines on terrain so minimap & village walkers follow every island trail
  const toRoadSpline = (name: string, points: [number, number][], width = 4.6): RoadSpline => ({
    id: `road-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    name,
    points,
    width,
    recessDepth: 0.14,
    bankSlopeAngle: 0.55,
    edgeTransition: 0.5,
    borderScatter: 'mixed',
    borderDensity: 0.45,
    borderRandomness: 0.55,
  });
  const worldRoads: RoadSpline[] = [
    toRoadSpline('Hero Trail to Hanklin Village', heroToTownRoadPts, 4.8),
    toRoadSpline('Hanklin Village Boulevard', villageBoulevardPts, 4.9),
    toRoadSpline('Azure Pine Lake Road', lakeRoadPts, 4.7),
    toRoadSpline('Whispering Lilypond Road', pondRoadPts, 4.6),
    toRoadSpline('Wildflower Downs Lane', downsRoadPts, 4.7),
    toRoadSpline('West Creek Bridge Road', westBridgeSouthPts, 4.6),
    toRoadSpline('North Foothills Road', westBridgeNorthPts, 4.6),
    toRoadSpline('Mirehollow Swamp Trail', swampTrailPts, 4.3),
    toRoadSpline('Titanspine Mountain Approach', mountainApproachPts, 4.7),
    toRoadSpline('Titanspine Summit Spiral', mountainSpiralPts, 4.9),
  ];

  const shapedBase: TerrainData = {
    size,
    worldRadius,
    freeformWorld: true,
    heights,
    layers,
    scatter,
    waterBodies,
    roads: worldRoads,
    tallGrassPatchColor: '#7AC449',
    mountainConfig: {
      rockStartHeight: 14,
      snowStartHeight: 35,
      bandTransition: 0.35,
      roughness: 0.72,
      noiseType: 'ridged',
      noiseScale: 1.15,
      randomness: 0.6,
      autoSlopeWeathering: 0.75,
    },
    caves: [
      {
        id: 'cave-shadowrock-main',
        name: 'Shadowrock Cavern',
        x: MountainCave.x,
        z: MountainCave.z,
        rotation: 0,
        scale: 1,
        surfacePreset: 'mossyDrip',
        floorElevation: MountainCave.floorY,
      },
    ],
    revision: 7,
  };
  const result = applyRiverhavenVillageToTerrain(shapedBase);
  cachedFloatingIslandTerrainTemplate = result;
  return cloneFloatingIslandTerrainTemplate(result);
}

export const DrivingWaypoints: [number, number][] = [
  [-98, 72],
  [-48, 88],
  [22, 84],
  [78, 48],
  [92, -16],
  [66, -74],
  [-4, -92],
  [-68, -68],
  [-98, -12],
  [-96, 42],
  [-98, 72],
];

export function createDrivingTerrain(): TerrainData {
  const base = createInitialTerrain();
  const heights = base.heights.slice();
  const layers = base.layers.slice();
  const trackSamples = samplePolylineSpline(DrivingWaypoints, 240);

  const size = IslandTerrain.gridSize;
  const width = size + 1;
  const worldRadius = IslandTerrain.radius;
  const step = (2 * worldRadius) / size;

  // Grade a fast, smooth, driveable forest rally loop (including raised earthen river causeways where loop crosses the river)
  for (let row = 0; row < width; row++) {
    for (let col = 0; col < width; col++) {
      const vx = -worldRadius + col * step;
      const vz = -worldRadius + row * step;
      const d = distToSpline(trackSamples, vx, vz);
      if (d > 9.8) continue;
      const idx = row * width + col;
      // Target gentle banked elevation (~1.2m, gently rising near scenic ridges)
      const targetTrackH = 1.15 + Math.sin(vx * 0.025) * 0.35 + Math.cos(vz * 0.025) * 0.3;
      if (d <= 4.4) {
        heights[idx] = targetTrackH;
        layers[idx] = 6; // wide packed forest dirt rally surface
      } else {
        const s = quinticSmooth((d - 4.4) / (9.8 - 4.4));
        heights[idx] = targetTrackH * (1 - s) + heights[idx] * s;
        if (d < 5.6) layers[idx] = 6;
      }
    }
  }

  // Clear trees & tall rocks cleanly off the racing corridor so vehicles never get snagged
  const cleared = base.scatter.filter((item) => {
    const isTree = item.kind === 'tree' || item.kind === 'pine' || item.kind === 'oak' || item.kind === 'birch';
    const d = distToSpline(trackSamples, item.x, item.z);
    if (d < (isTree ? 7.6 : 5.4)) return false;
    return true;
  });

  return {
    ...base,
    heights,
    layers,
    scatter: cleared,
    revision: base.revision + 1,
  };
}

export interface DrivingChasmGap {
  x: number;
  z: number;
  yawRad: number;
  width: number;
  length: number;
}

export interface CustomDrivingTrackOptions {
  waypoints: [number, number][];
  trackHalfWidth?: number;
  elevationBoost?: number;
  surfaceLayer?: number;
  chasmGaps?: DrivingChasmGap[];
  baseTerrain?: TerrainData;
}

export function createCustomDrivingTrackTerrain(options: CustomDrivingTrackOptions): TerrainData {
  const base = options.baseTerrain
    ? ensureUpgradedTerrain(options.baseTerrain)
    : createInitialTerrain();
  const heights = base.heights.slice();
  const layers = base.layers.slice();
  const pts = options.waypoints.length >= 2 ? options.waypoints : DrivingWaypoints;
  const trackSamples = samplePolylineSpline(pts, Math.max(200, pts.length * 24));

  const size = base.size;
  const width = size + 1;
  const worldRadius = getTerrainRadius(base);
  const step = (2 * worldRadius) / size;
  const trackHalfW = Math.max(3.2, Math.min(7.5, options.trackHalfWidth ?? 4.5));
  const shoulderW = trackHalfW + 5.2;
  const surfaceLayer = options.surfaceLayer ?? 6;
  const elevBoost = options.elevationBoost ?? 0.55;
  const chasms = options.chasmGaps ?? [];

  for (let row = 0; row < width; row++) {
    for (let col = 0; col < width; col++) {
      const vx = -worldRadius + col * step;
      const vz = -worldRadius + row * step;
      const d = distToSpline(trackSamples, vx, vz);
      const idx = row * width + col;

      if (d <= shoulderW) {
        const scenicWave =
          1.28 +
          elevBoost *
            (Math.sin(vx * 0.032) * 0.75 + Math.cos(vz * 0.028) * 0.65);
        const targetTrackH = Math.max(0.95, scenicWave);
        if (d <= trackHalfW) {
          heights[idx] = targetTrackH;
          layers[idx] = surfaceLayer;
        } else {
          const s = quinticSmooth((d - trackHalfW) / (shoulderW - trackHalfW));
          heights[idx] = targetTrackH * (1 - s) + Math.max(0.25, heights[idx]) * s;
          if (d < trackHalfW + 1.1) layers[idx] = surfaceLayer;
        }
      }

      // Carve jumpable canyon/water chasms across track segments
      for (const ch of chasms) {
        const dx = vx - ch.x;
        const dz = vz - ch.z;
        const sy = Math.sin(ch.yawRad);
        const cy = Math.cos(ch.yawRad);
        const along = dx * sy + dz * cy;
        const perp = dx * cy - dz * sy;
        const hl = Math.max(4.5, ch.length * 0.5);
        const hw = Math.max(6.0, ch.width * 0.5);
        const ax = Math.abs(along) / hl;
        const az = Math.abs(perp) / hw;
        if (ax <= 1.25 && az <= 1.18) {
          const rim = Math.max(ax, az);
          if (rim <= 0.78) {
            heights[idx] = IslandTerrain.waterLevel - 4.4;
            layers[idx] = 1;
          } else {
            const blend = quinticSmooth((rim - 0.78) / 0.47);
            const canyonFloor = IslandTerrain.waterLevel - 4.0;
            heights[idx] = canyonFloor * (1 - blend) + heights[idx] * blend;
            if (blend < 0.6) layers[idx] = 2; // rocky cliff rim
          }
        }
      }
    }
  }

  const cleared = base.scatter.filter((item) => {
    const isTree =
      item.kind === 'tree' || item.kind === 'pine' || item.kind === 'oak' || item.kind === 'birch';
    const d = distToSpline(trackSamples, item.x, item.z);
    if (d < (isTree ? trackHalfW + 3.4 : trackHalfW + 1.2)) return false;
    for (const ch of chasms) {
      if (Math.hypot(item.x - ch.x, item.z - ch.z) < Math.max(ch.width, ch.length) * 0.65) {
        return false;
      }
    }
    return true;
  });

  return {
    ...base,
    heights,
    layers,
    scatter: cleared,
    revision: base.revision + 1,
  };
}

export function carveWaterBodyIntoTerrain(
  rawTerrain: TerrainData,
  wb: WaterBodyConfig
): TerrainData {
  const terrain = ensureUpgradedTerrain(rawTerrain);
  const size = terrain.size;
  const width = size + 1;
  const worldRadius = getTerrainRadius(terrain);
  const step = (2 * worldRadius) / size;
  const heights = [...terrain.heights];
  const layers = [...terrain.layers];

  const waterY = IslandTerrain.waterLevel + wb.waterLevelOffset;
  const bedY = waterY - Math.max(0.5, wb.depth * 0.82);
  const bankSpread = 0.24 + wb.bankSlope * 0.9; // steeper = smaller shoulder
  const outerMult = 1 + bankSpread;

  if (wb.kind === 'river' || wb.kind === 'stream') {
    const pts: [number, number][] =
      wb.points && wb.points.length >= 2
        ? wb.points
        : [
            [wb.center[0] - wb.radiusX * 0.5, wb.center[1]],
            [wb.center[0] + wb.radiusX * 0.5, wb.center[1]],
          ];
    const samples = samplePolylineSpline(pts, 120);
    const innerHalf = Math.max(1.2, wb.width * 0.5);
    const outerHalf = innerHalf * (1 + 0.55 + wb.bankSlope * 1.1);
    for (let row = 0; row < width; row++) {
      for (let col = 0; col < width; col++) {
        const vx = -worldRadius + col * step;
        const vz = -worldRadius + row * step;
        const noise =
          wb.shoreNoise *
          (Math.sin(vx * 0.35 + vz * 0.28) * 0.8 + Math.cos(vz * 0.5 - vx * 0.2) * 0.5);
        const d = distToSpline(samples, vx, vz) + noise;
        if (d > outerHalf) continue;
        const idx = row * width + col;
        if (d <= innerHalf) {
          heights[idx] = Math.min(heights[idx], bedY);
          layers[idx] = 1;
        } else {
          const t = (d - innerHalf) / Math.max(0.1, outerHalf - innerHalf);
          const shaped = Math.pow(quinticSmooth(t), 1.35 - wb.bankSmoothness * 0.65);
          heights[idx] = bedY * (1 - shaped) + heights[idx] * shaped;
          if (t < 0.52) layers[idx] = 1;
          else if (t < 0.78 && layers[idx] === 0) layers[idx] = 4;
        }
      }
    }
  } else {
    const rx = Math.max(2, wb.radiusX);
    const rz = Math.max(2, wb.radiusZ);
    for (let row = 0; row < width; row++) {
      for (let col = 0; col < width; col++) {
        const vx = -worldRadius + col * step;
        const vz = -worldRadius + row * step;
        const ang = Math.atan2(vz - wb.center[1], vx - wb.center[0]);
        const wobble =
          1 +
          wb.shoreNoise *
            0.22 *
            (Math.sin(ang * 3 + wb.center[0] * 0.1) + Math.cos(ang * 5 - wb.center[1] * 0.1));
        const u = Math.hypot((vx - wb.center[0]) / (rx * wobble), (vz - wb.center[1]) / (rz * wobble));
        if (u > outerMult) continue;
        const idx = row * width + col;
        if (u <= 0.68) {
          heights[idx] = bedY;
          layers[idx] = 1;
        } else {
          const t = (u - 0.68) / Math.max(0.05, outerMult - 0.68);
          const shaped = Math.pow(quinticSmooth(t), 1.35 - wb.bankSmoothness * 0.65);
          heights[idx] = bedY * (1 - shaped) + heights[idx] * shaped;
          if (t < 0.45) layers[idx] = 1;
          else if (t < 0.75 && layers[idx] === 0) layers[idx] = 4;
        }
      }
    }
  }

  return {
    ...terrain,
    heights,
    layers,
    revision: terrain.revision + 1,
  };
}

/**
 * Carves the Nottingham Forest RPG Valley:
 * - Craggy 18-26m outer mountain perimeter framing the forest
 * - Meandering variable-width river with gravel ford, mossy banks (zero sand beach!), & stone-arch bridge crossing at (0, -14)
 * - Twin mountain crag peaks (-32, -26) & (-32, -40) separated by a steep chasm at (-32, -33) for the peak-to-peak rope bridge
 * - Level crossroads at (0, 34), village plaza terraces, sawmill riverbank, hilltop windmill mound, and trail to The Cursed Caves
 * - Lush leaves, dark clumpy dirt, moss, long grass patches, dense riverbank reeds/cattails & hedgerow borders
 */
export function carveRpgRiverGorgeTerrain(
  rawTerrain: TerrainData,
  bridgeX = 0,
  bridgeZ = -14
): TerrainData {
  const terrain = ensureUpgradedTerrain(rawTerrain);
  const size = terrain.size;
  const width = size + 1;
  const worldRadius = getTerrainRadius(terrain);
  const step = (2 * worldRadius) / size;
  const heights = [...terrain.heights];
  const layers = [...terrain.layers];

  const riverWaterY = IslandTerrain.waterLevel + 0.15;
  const riverBedY = riverWaterY - 2.25;
  const southBankTargetY = 1.65;
  const northBankTargetY = 1.85;

  const getRiverCenterZ = (vx: number): number => {
    const dxB = vx - bridgeX;
    // Passes directly under (bridgeX, bridgeZ) with smooth natural bends upstream & downstream
    return (
      bridgeZ +
      Math.sin(dxB * 0.062) * 3.65 * Math.min(1, Math.abs(dxB) / 7.5) +
      Math.sin(dxB * 0.145) * 1.15 * Math.min(1, Math.abs(dxB) / 14.0)
    );
  };

  const getRiverInnerHalfW = (vx: number): number => {
    // Variable width: wide pool near sawmill (x~20), tighter narrows under bridge
    const varMod = 0.5 + 0.5 * Math.sin(vx * 0.095 + 0.7);
    return 3.7 + varMod * 1.45;
  };

  // Helper distance to polyline for forest trails
  const distToPathSegs = (px: number, pz: number, pts: [number, number][]): number => {
    let minD = Infinity;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const abx = bx - ax;
      const abz = bz - az;
      const lenSq = abx * abx + abz * abz || 1;
      const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq));
      const cx = ax + abx * t;
      const cz = az + abz * t;
      const d = Math.hypot(px - cx, pz - cz);
      if (d < minD) minD = d;
    }
    return minD;
  };

  const mainVillageRoad: [number, number][] = [
    [0, 42],
    [0, 34], // Hero Forest Crossroads
    [0, 14], // Village Plaza
    [0, -4],
    [bridgeX, bridgeZ], // Stone Arch Bridge
    [0, -25],
    [0, -34], // North Temple
  ];
  const caveTrail: [number, number][] = [
    [0, 34], // Branches west from Forest Crossroads
    [-16, 40],
    [-38, 49],
    [-62, 59],
    [-77, 66], // Mouth of The Cursed Caves
  ];
  const millTrail: [number, number][] = [
    [0, 34],
    [16, 30],
    [28, 27], // Windmill Hilltop
  ];
  const sawmillTrail: [number, number][] = [
    [0, 14],
    [14, 7],
    [22, -4], // River Sawmill
  ];
  const peakRampTrail: [number, number][] = [
    [0, -24],
    [-18, -24],
    [-32, -25], // Approach up to South Crag Peak for the Rope Bridge
  ];

  for (let row = 0; row < width; row++) {
    for (let col = 0; col < width; col++) {
      const vx = -worldRadius + col * step;
      const vz = -worldRadius + row * step;
      const idx = row * width + col;

      const radialDist = Math.hypot(vx, vz);
      if (radialDist > worldRadius * 0.92) continue;

      const riverCenterZ = getRiverCenterZ(vx);
      const dzRiver = vz - riverCenterZ;
      const absDz = Math.abs(dzRiver);
      const innerWaterHalfW = getRiverInnerHalfW(vx);
      const bankRimHalfW = innerWaterHalfW + 2.15;
      const plateauBlendHalfW = bankRimHalfW + 6.5;

      let h = Math.max(1.5, heights[idx]);
      let layer = 0;

      // Craggy Mountain Perimeter Ring (18-26m tall rugged forest rim beyond radius 54m)
      if (radialDist > 54 && absDz > 9.0) {
        const rimT = Math.min(1, (radialDist - 54) / 28);
        const ridgeNoise =
          0.68 +
          0.32 * Math.sin(vx * 0.08 + vz * 0.06) +
          0.18 * Math.cos(vx * 0.19 - vz * 0.17);
        const cragH = 1.65 + quinticSmooth(rimT) * (20.5 * ridgeNoise);
        h = Math.max(h, cragH);
      }

      // Twin High Crag Peaks connected by Peak-to-Peak Mountain Rope Bridge at (-32, -33)
      const dSouthPeak = Math.hypot((vx + 32) / 9.2, (vz + 25) / 6.8);
      const dNorthPeak = Math.hypot((vx + 32) / 9.2, (vz + 41) / 6.8);
      const dChasm = Math.hypot((vx + 32) / 6.2, (vz + 33) / 4.2);
      if (dSouthPeak < 1.35) {
        const pt = quinticSmooth(Math.max(0, 1 - dSouthPeak / 1.35));
        const plateauY = 8.4 + Math.sin(vx * 0.3) * 0.12;
        h = Math.max(h, 1.85 * (1 - pt) + plateauY * pt);
      }
      if (dNorthPeak < 1.35) {
        const pt = quinticSmooth(Math.max(0, 1 - dNorthPeak / 1.35));
        const plateauY = 8.6 + Math.cos(vz * 0.3) * 0.12;
        h = Math.max(h, 1.85 * (1 - pt) + plateauY * pt);
      }
      if (dChasm < 1.0) {
        // Steep craggy drop between the two mountain peaks so ONLY the rope bridge connects them
        const ct = quinticSmooth(1 - dChasm);
        h = h * (1 - ct) + (riverWaterY - 0.8) * ct;
      }

      // Sloped access trail climbing from (-16, -24) up to (-32, -25)
      if (vx <= -10 && vx >= -31 && Math.abs(vz + 24.5) < 4.2) {
        const climbU = Math.max(0, Math.min(1, (-10 - vx) / 18));
        const rampH = 1.85 + quinticSmooth(climbU) * 6.5;
        const sideW = 1 - quinticSmooth(Math.abs(vz + 24.5) / 4.2);
        h = h * (1 - sideW * 0.85) + rampH * (sideW * 0.85);
      }

      // Hilltop Windmill Mound at (28, 28)
      const dWindmill = Math.hypot((vx - 28) / 13.5, (vz - 28) / 13.5);
      if (dWindmill < 1.0) {
        const wt = quinticSmooth(1 - dWindmill);
        h = Math.max(h, 1.65 * (1 - wt) + 4.45 * wt);
      }

      // Meandering Nottingham River Channel & Mossy Banks (ZERO forced sand beach!)
      if (absDz <= innerWaterHalfW) {
        const depthFactor = 1 - Math.pow(absDz / innerWaterHalfW, 2) * 0.35;
        // Shallow gravel ford zone around vx in [14, 21] so heroes can wade or cross stone arch bridge
        const fordT =
          vx > 13 && vx < 22 ? Math.sin(((vx - 13) / 9) * Math.PI) : 0;
        const localBedY = riverBedY + fordT * 1.45;
        h = localBedY * depthFactor + (riverWaterY - 0.52) * (1 - depthFactor);
        layer = fordT > 0.35 ? 5 : 8; // cobble ford / dark river earth bed
      } else if (absDz <= bankRimHalfW) {
        const t = (absDz - innerWaterHalfW) / (bankRimHalfW - innerWaterHalfW);
        const s = quinticSmooth(t);
        const bankHighY = dzRiver >= 0 ? southBankTargetY : northBankTargetY;
        h = (riverWaterY - 0.45) * (1 - s) + bankHighY * s;
        // Lush mossy banks & dark damp clumpy earth meeting the water cleanly (no sand!)
        layer = t < 0.45 ? 8 : t < 0.82 ? 4 : 0;
      } else if (absDz <= plateauBlendHalfW) {
        const t = (absDz - bankRimHalfW) / (plateauBlendHalfW - bankRimHalfW);
        const s = quinticSmooth(t);
        const bankHighY = dzRiver >= 0 ? southBankTargetY : northBankTargetY;
        h = bankHighY * (1 - s) + Math.max(h, bankHighY) * s;
      } else {
        const minLandY = dzRiver >= 0 ? southBankTargetY - 0.15 : northBankTargetY - 0.1;
        if (radialDist < 54 && h < minLandY) {
          h = minLandY;
        }
      }

      // Level Oakhollow Village Plaza, Tavern/Blacksmith/Cottage Lots, Crossroads & Sawmill Pad
      const dPlaza = Math.hypot(vx / 22, (vz - 11) / 14);
      const dCrossroads = Math.hypot(vx / 11, (vz - 34) / 8);
      const dSawmill = Math.hypot((vx - 23) / 7, (vz + 5.5) / 5.5);
      if (dPlaza < 1.0 && absDz > bankRimHalfW) {
        const pt = quinticSmooth(1 - dPlaza);
        h = h * (1 - pt * 0.9) + 1.65 * (pt * 0.9);
      }
      if (dCrossroads < 1.0) {
        const ct = quinticSmooth(1 - dCrossroads);
        h = h * (1 - ct * 0.92) + 1.55 * (ct * 0.92);
      }
      if (dSawmill < 1.0 && absDz > innerWaterHalfW + 0.6) {
        const st = quinticSmooth(1 - dSawmill);
        h = h * (1 - st * 0.88) + 1.62 * (st * 0.88);
      }

      // Surface layers: Roads, Leaves, Clumpy Dirt, Moss, Tall Grass Patches & Crag Rock
      const dMainRoad = distToPathSegs(vx, vz, mainVillageRoad);
      const dCaveRoad = distToPathSegs(vx, vz, caveTrail);
      const dMillRoad = distToPathSegs(vx, vz, millTrail);
      const dSawRoad = distToPathSegs(vx, vz, sawmillTrail);
      const dPeakRoad = distToPathSegs(vx, vz, peakRampTrail);

      if (absDz > bankRimHalfW - 0.2) {
        if (h > 6.8 && dPeakRoad > 2.2) {
          layer = 2; // rocky mountain crags
        } else if (dMainRoad < 2.25) {
          // Weathered village cobble inside town, worn clumpy dirt road outside town
          layer = vz > -6 && vz < 24 ? 5 : 6;
          h = Math.max(riverWaterY + 0.6, h - 0.08);
        } else if (dCaveRoad < 2.05 || dMillRoad < 1.85 || dSawRoad < 1.8 || dPeakRoad < 1.85) {
          layer = 8; // dark organic clumpy woodland trail
          h = Math.max(riverWaterY + 0.6, h - 0.08);
        } else if (
          Math.hypot(vx - 11, vz - 19) < 4.5 ||
          Math.hypot(vx - 11, vz - 2) < 4.8 ||
          Math.hypot(vx + 11, vz - 12) < 3.5
        ) {
          // Livestock pens & tavern hitching yard -> dark textured clumpy earth
          layer = 8;
        } else {
          // Organic forest floor mosaic: fallen leaves near woods, lush long-grass patches in meadows, moss near banks
          const patchN = Math.sin(vx * 0.14 + vz * 0.11) + Math.cos(vx * 0.09 - vz * 0.16);
          const leafN = Math.sin(vx * 0.18 - vz * 0.13) + Math.cos(vx * 0.07 + vz * 0.21);
          if (radialDist > 33 && leafN > 0.72) {
            layer = 7; // woodland leaf litter
          } else if (patchN > 0.78 && radialDist < 50) {
            layer = 9; // vibrant customizable longer-grass patch
          } else if (absDz < bankRimHalfW + 3.2 || patchN < -0.75) {
            layer = 4; // shaded forest moss
          } else {
            layer = 0; // lush meadow grass
          }
        }
      }

      // Preserve MountainCave floor cleanly
      const caveLoc = toMountainCaveLocal(vx, vz);
      if (isLocalInsideMountainCave(caveLoc.lx, caveLoc.lz, 0.8)) {
        h = MountainCave.floorY;
        layer = 2;
      }

      heights[idx] = Math.round(h * 1000) / 1000;
      layers[idx] = layer;
    }
  }

  // Flowing variable-width meandering river spline
  const riverPoints: [number, number][] = [];
  for (let vx = -worldRadius * 0.86; vx <= worldRadius * 0.86; vx += 14) {
    riverPoints.push([vx, getRiverCenterZ(vx)]);
  }

  const existingWater = (terrain.waterBodies ?? []).filter((w) => w.id !== 'wb-rpg-gorge-river');
  const gorgeRiver: WaterBodyConfig = {
    id: 'wb-rpg-gorge-river',
    name: 'Nottingham Emerald River',
    kind: 'river',
    center: [bridgeX, bridgeZ],
    points: riverPoints,
    radiusX: worldRadius * 1.65,
    radiusZ: 5.2,
    width: 9.0,
    waterLevelOffset: 0.15,
    waterColor: '#248F84',
    deepMurkColor: '#0F3D3A',
    opacity: 0.86,
    depth: 2.25,
    foamAmount: 0.68,
    waveSpeed: 0.95,
    windRipple: 0.65,
    flowSpeed: 0.95,
    flowAngleDeg: 0,
    bankSlope: 0.35,
    bankSmoothness: 0.65,
    shoreNoise: 0.16,
  };

  // Clear trees from river, roads, village structures & cave; keep fine ground plants & dense riverbank reeds/hedgerows
  const clearZone = (x: number, z: number): boolean => {
    const rZ = getRiverCenterZ(x);
    if (Math.abs(z - rZ) < getRiverInnerHalfW(x) + 1.8) return true;
    if (distToPathSegs(x, z, mainVillageRoad) < 3.6) return true;
    if (distToPathSegs(x, z, caveTrail) < 3.4) return true;
    if (distToPathSegs(x, z, millTrail) < 3.2) return true;
    if (distToPathSegs(x, z, sawmillTrail) < 3.2) return true;
    if (Math.hypot(x - -13, z - 11) < 9.5) return true; // Tavern
    if (Math.hypot(x - 13, z - 11) < 8.5) return true; // Blacksmith
    if (Math.hypot(x - -16.5, z - -1.5) < 7.8) return true; // Cottage
    if (Math.hypot(x - 0, z - -33) < 8.5) return true; // Temple
    if (Math.hypot(x - 28, z - 28) < 7.5) return true; // Windmill
    if (Math.hypot(x - 23, z - -5) < 7.5) return true; // Sawmill
    if (Math.hypot(x - 11, z - 19) < 6.5) return true; // Chicken pen
    if (Math.hypot(x - 11, z - 2) < 6.5) return true; // Cow/Pig pasture
    if (Math.hypot(x - 0, z - 34) < 6.5) return true; // Hero Crossroads
    if (Math.hypot(x + 32, z + 33) < 12) return true; // Twin peaks & rope bridge
    if (isNearMountainCaveEntrance(x, z)) return true;
    return false;
  };

  const filteredScatter = (terrain.scatter ?? []).filter((item) => !clearZone(item.x, item.z));

  // Add lush riverbank reeds, cattails, ferns, wildflowers, boulders & hedgerow bushes right up to water's edge
  const extraFlora: ScatterItem[] = [];
  for (let vx = -72; vx <= 72; vx += 3.2) {
    if (Math.abs(vx) < 4.5) continue; // keep main stone arch bridge opening clear
    const rZ = getRiverCenterZ(vx);
    const wHalf = getRiverInnerHalfW(vx);
    for (const side of [-1, 1]) {
      const bz = rZ + side * (wHalf + 0.65 + (Math.abs(Math.sin(vx * 1.7 + side)) * 1.1));
      if (Math.hypot(vx - 23, bz + 5) < 5.2) continue; // keep sawmill dock open
      const pick = Math.abs(Math.sin(vx * 3.1 + side * 2.1));
      extraFlora.push({
        id: uid(),
        kind: pick < 0.42 ? 'cattail' : pick < 0.72 ? 'reed' : pick < 0.88 ? 'fern' : 'rock',
        x: vx + Math.cos(vx * 2.3) * 0.55,
        z: bz,
        size: 0.78 + pick * 0.48,
        rotation: (vx * 0.9 + side) % (Math.PI * 2),
      });
    }
  }

  // Organic hedgerow bush lines bordering the village lane & cottage yard
  const hedgerowLines: [number, number, number, number][] = [
    [-7.5, 24.0, -7.5, 16.5],
    [7.2, 25.0, 7.2, 16.5],
    [-19.5, 4.5, -19.5, -5.5],
    [6.5, -26.0, 14.5, -26.0],
  ];
  for (const [ax, az, bx, bz] of hedgerowLines) {
    const steps = 6;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const hx = ax + (bx - ax) * t + Math.sin(s * 2.1) * 0.25;
      const hz = az + (bz - az) * t + Math.cos(s * 1.7) * 0.25;
      extraFlora.push({
        id: uid(),
        kind: s % 3 === 0 ? 'berryBush' : 'bush',
        x: hx,
        z: hz,
        size: 0.88 + (s % 2) * 0.18,
        rotation: s * 0.8,
      });
    }
  }

  // Re-ensure main MountainCave is registered in terrain.caves
  const nextTerrain: TerrainData = applyMountainCaveToTerrain({
    ...terrain,
    heights,
    layers,
    tallGrassPatchColor: terrain.tallGrassPatchColor ?? '#76BD44',
    scatter: [...filteredScatter, ...extraFlora].slice(0, 3600),
    waterBodies: [...existingWater, gorgeRiver],
    revision: terrain.revision + 1,
  });

  return nextTerrain;
}

export function applyRoadSplineToTerrain(
  rawTerrain: TerrainData,
  road: RoadSpline,
  regenerateBorder = true
): TerrainData {
  const terrain = ensureUpgradedTerrain(rawTerrain);
  if (road.points.length < 2) return terrain;
  const samples = samplePolylineSpline(road.points, Math.max(48, road.points.length * 16));
  const size = terrain.size;
  const width = size + 1;
  const worldRadius = getTerrainRadius(terrain);
  const step = (2 * worldRadius) / size;
  const heights = [...terrain.heights];
  const layers = [...terrain.layers];

  const roadCfg = terrain.dirtAndRoadConfig ?? createDefaultDirtAndRoadConfig();
  const splineProfileCfg = {
    defaultRoadRecess: road.recessDepth,
    defaultRoadBankAngle: road.bankSlopeAngle,
    roadRutDepth: roadCfg.roadRutDepth ?? 0.42,
    roadCenterCrown: roadCfg.roadCenterCrown ?? 0.45,
  };
  const { trackEdge } = resolveRoadEdgeBounds(splineProfileCfg);
  const innerHalf = Math.max(0.6, road.width * 0.5);
  const bankSpread = Math.max(0.35, (1.1 - road.bankSlopeAngle) * 1.4 + road.edgeTransition * 1.6);
  const outerHalf = innerHalf + bankSpread;
  const minSafeH = IslandTerrain.waterLevel + 0.45;

  for (let row = 0; row < width; row++) {
    for (let col = 0; col < width; col++) {
      const vx = -worldRadius + col * step;
      const vz = -worldRadius + row * step;
      const d = distToSpline(samples, vx, vz);
      if (d > outerHalf) continue;
      if (IslandRiver.distanceTo(vx, vz) < 5.2) continue;
      const idx = row * width + col;
      const uNorm = Math.min(1, d / Math.max(0.1, outerHalf));
      const offsetY = evaluateRoadCrossSectionOffset(uNorm, splineProfileCfg);
      heights[idx] = Math.max(minSafeH, heights[idx] + offsetY);
      if (uNorm <= trackEdge * 0.62) {
        layers[idx] = 8;
      } else if (uNorm <= trackEdge * 1.04) {
        layers[idx] = 6;
      }
    }
  }

  let scatter = terrain.scatter;
  if (regenerateBorder && road.borderScatter !== 'none') {
    const rand = Math.max(0, Math.min(1, road.borderRandomness));
    const stepIdx = Math.max(2, Math.round(7 - road.borderDensity * 3.5));
    const added: ScatterItem[] = [];
    for (let i = 2; i < samples.length - 2; i += stepIdx) {
      const s = samples[i];
      if (IslandRiver.distanceTo(s.x, s.z) < 6.0) continue;
      const nx = -s.tz;
      const nz = s.tx;
      for (const side of [-1, 1]) {
        if (Math.random() > Math.min(1, road.borderDensity * 0.82)) continue;
        const offset = innerHalf + 0.65 + Math.random() * (0.8 + rand * 1.4);
        const sx = s.x + nx * side * offset + (Math.random() - 0.5) * rand * 0.8;
        const sz = s.z + nz * side * offset + (Math.random() - 0.5) * rand * 0.8;
        if (
          terrain.freeformWorld
            ? Math.abs(sx) > worldRadius * 0.95 || Math.abs(sz) > worldRadius * 0.95
            : Math.hypot(sx, sz) > worldRadius * 0.93
        ) {
          continue;
        }
        let kind: ScatterItem['kind'] = 'flower';
        if (road.borderScatter === 'grass') kind = 'tallGrass';
        else if (road.borderScatter === 'boulders') kind = 'rock';
        else if (road.borderScatter === 'custom' && road.borderCustomAssetId) kind = 'custom';
        else if (road.borderScatter === 'mixed') {
          const pick = Math.random();
          kind = pick < 0.42 ? 'flower' : pick < 0.78 ? 'tallGrass' : 'rock';
        }
        added.push({
          id: uid(),
          kind,
          customAssetId: kind === 'custom' ? road.borderCustomAssetId : undefined,
          x: sx,
          z: sz,
          size: 0.78 + Math.random() * (0.25 + rand * 0.45),
          rotation: Math.random() * Math.PI * 2,
        });
      }
    }
    scatter = [...scatter.slice(0, Math.max(0, 3600 - added.length)), ...added];
  }

  return {
    ...terrain,
    heights,
    layers,
    scatter,
    revision: terrain.revision + 1,
  };
}


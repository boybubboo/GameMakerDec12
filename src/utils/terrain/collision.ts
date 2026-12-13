import * as THREE from 'three';
import type {
  CaveGrotto,
  CaveTunnelNode,
  EnvironmentType,
  GameLevel,
  ScatterItem,
  TerrainData,
  WallColliderBox,
} from '../../types/maker';
import {
  MountainCave,
  toMountainCaveLocal,
  fromMountainCaveLocal,
  MOUNTAIN_CAVE_ROOMS,
  sampleMountainCaveLocalSurface,
  isLocalInsideMountainCave,
  isInsideCarvedCave,
  terrainHasMainMountainCave,
  IslandTerrain,
  getEnvironmentType,
  getTerrainShoreRadius,
  getLevelWorldRadius,
  levelBoardToWorld,
  inferPropPresetForCollision,
  getWalkInBuildingSpec,
  isRopeBridgeEntity,
  isStoneArchBridgeEntity,
  sampleTerrainHeight,
  sampleLevelHeight,
  getEntitySpawnGroundY,
} from './core';

export const DUNGEON_WALL_BOXES: WallColliderBox[] = [
  // Outer stone perimeter walls (south parapet lower so front camera never clips)
  { minX: -43, maxX: 43, minZ: -43, maxZ: -39.5, height: 8.5, kind: 'stoneWall' },
  { minX: -43, maxX: -39.5, minZ: -43, maxZ: 43, height: 8.5, kind: 'stoneWall' },
  { minX: 39.5, maxX: 43, minZ: -43, maxZ: 43, height: 8.5, kind: 'stoneWall' },
  { minX: -43, maxX: 43, minZ: 39.5, maxZ: 43, height: 2.3, kind: 'stoneWall' },

  // West chamber wall at X = -8 (wide archways at Z in [-16,-4] and [14,28])
  { minX: -9.4, maxX: -6.6, minZ: -39.5, maxZ: -16, height: 7.4, kind: 'stoneWall' },
  { minX: -9.4, maxX: -6.6, minZ: -4, maxZ: 14, height: 7.4, kind: 'stoneWall' },
  { minX: -9.4, maxX: -6.6, minZ: 28, maxZ: 39.5, height: 5.5, kind: 'stoneWall' },

  // East chamber wall at X = +17 (wide archways at Z in [-22,-8] and [10,24])
  { minX: 15.6, maxX: 18.4, minZ: -39.5, maxZ: -22, height: 7.4, kind: 'stoneWall' },
  { minX: 15.6, maxX: 18.4, minZ: -8, maxZ: 10, height: 7.4, kind: 'stoneWall' },
  { minX: 15.6, maxX: 18.4, minZ: 24, maxZ: 39.5, height: 5.5, kind: 'stoneWall' },

  // Organic craggy cave rock grottos (corners & northern alcove wall)
  { minX: -39.5, maxX: -32.5, minZ: -39.5, maxZ: -32.5, height: 6.2, kind: 'caveRock' },
  { minX: -22, maxX: -14, minZ: -39.5, maxZ: -33, height: 5.8, kind: 'caveRock' },
  { minX: 29, maxX: 39.5, minZ: 29, maxZ: 39.5, height: 6.0, kind: 'caveRock' },
  { minX: 0, maxX: 8, minZ: -27, maxZ: -22, height: 5.6, kind: 'caveRock' },

  // Vaulted hall pillars
  { minX: 2.5, maxX: 5.5, minZ: -5.5, maxZ: -2.5, height: 8.0, kind: 'pillar' },
  { minX: 2.5, maxX: 5.5, minZ: 12.5, maxZ: 15.5, height: 8.0, kind: 'pillar' },
];

export const CASTLE_WALL_BOXES: WallColliderBox[] = [
  // Outer castle walls (south parapet low for clear camera sightlines)
  { minX: -47, maxX: 47, minZ: -47, maxZ: -43.5, height: 9.0, kind: 'castleWall' },
  { minX: -47, maxX: -43.5, minZ: -47, maxZ: 47, height: 8.5, kind: 'castleWall' },
  { minX: 43.5, maxX: 47, minZ: -47, maxZ: 47, height: 8.5, kind: 'castleWall' },
  { minX: -47, maxX: 47, minZ: 43.5, maxZ: 47, height: 2.2, kind: 'castleWall' },

  // Grand colonnade pillars
  { minX: -18, maxX: -15.5, minZ: -22, maxZ: -19.5, height: 8.0, kind: 'pillar' },
  { minX: 15.5, maxX: 18, minZ: -22, maxZ: -19.5, height: 8.0, kind: 'pillar' },
  { minX: -18, maxX: -15.5, minZ: 4, maxZ: 6.5, height: 8.0, kind: 'pillar' },
  { minX: 15.5, maxX: 18, minZ: 4, maxZ: 6.5, height: 8.0, kind: 'pillar' },
];

export const SCIFI_WALL_BOXES: WallColliderBox[] = [
  { minX: -52, maxX: 52, minZ: -52, maxZ: -49, height: 6.0, kind: 'bulkhead' },
  { minX: -52, maxX: -49, minZ: -52, maxZ: 52, height: 6.0, kind: 'bulkhead' },
  { minX: 49, maxX: 52, minZ: -52, maxZ: 52, height: 6.0, kind: 'bulkhead' },
  { minX: -52, maxX: 52, minZ: 49, maxZ: 52, height: 2.0, kind: 'bulkhead' },
];

export function getLevelWallBoxes(level?: Partial<GameLevel> | null): WallColliderBox[] {
  if (level?.customWallBoxes && level.customWallBoxes.length > 0) {
    return level.customWallBoxes;
  }
  const env = getEnvironmentType(level);
  if (env === 'dungeon') return DUNGEON_WALL_BOXES;
  if (env === 'castle') return CASTLE_WALL_BOXES;
  if (env === 'scifi') return SCIFI_WALL_BOXES;
  return [];
}

export interface CollisionFilterContext {
  choppedTreeIds?: ReadonlySet<string>;
  openedDoorIds?: ReadonlySet<string>;
  removedEntityIds?: ReadonlySet<string>;
  actorY?: number;
}

interface CircleCollider {
  kind: 'circle';
  x: number;
  z: number;
  r: number;
  stumpR?: number;
  treeId?: string;
  doorId?: string;
  entityId?: string;
  /** True for door side pillars that remain solid after door opens; false for main closed door leaf */
  openOnly?: boolean;
  minY?: number;
  maxY?: number;
  stamp: number;
}

interface ObbCollider {
  kind: 'obb';
  x: number;
  z: number;
  cos: number;
  sin: number;
  hw: number;
  hd: number;
  doorId?: string;
  entityId?: string;
  minY?: number;
  maxY?: number;
  stamp: number;
}

type LevelCollider = CircleCollider | ObbCollider;

interface CachedLevelColliderGrid {
  env: EnvironmentType;
  scatterRef: ScatterItem[] | undefined;
  cavesRef: CaveGrotto[] | undefined;
  entitiesRef: GameLevel['entities'] | undefined;
  cells: Map<number, LevelCollider[]>;
}

const COLLIDER_CELL_SIZE = 8;
const levelColliderCache = new WeakMap<GameLevel, CachedLevelColliderGrid>();
let nextColliderQueryStamp = 1;

function packCellKey(cx: number, cz: number): number {
  return ((cx + 512) << 12) ^ (cz + 512);
}


export interface GrassExclusionRect {
  x: number;
  z: number;
  hw: number;
  hd: number;
  yaw: number;
}

export function getLevelGrassExclusionRects(level: GameLevel): GrassExclusionRect[] {
  const rects: GrassExclusionRect[] = [];
  if (terrainHasMainMountainCave(level.terrain)) {
    const [mcx, mcz] = fromMountainCaveLocal(0, -1.65);
    rects.push({
      x: mcx,
      z: mcz,
      hw: 3.1,
      hd: 2.8,
      yaw: MountainCave.yaw,
    });
  }
  if (level.entities && level.entities.length > 0) {
    for (const ent of level.entities) {
      if (ent.kind !== 'prop') continue;
      const [wx, wz] = levelBoardToWorld(level, ent.position);
      const s = Math.max(0.5, ent.scale ?? 1);
      const yaw = ((ent.rotation ?? 0) * Math.PI) / 180;
      const walkInSpec = getWalkInBuildingSpec(ent);
      if (walkInSpec) {
        rects.push({
          x: wx,
          z: wz,
          hw: walkInSpec.halfW + 0.55,
          hd: walkInSpec.halfD + 0.55,
          yaw,
        });
        continue;
      }
      if (isRopeBridgeEntity(ent)) {
        rects.push({ x: wx, z: wz, hw: 2.1 * s, hd: 7.0 * s, yaw });
        continue;
      }
      if (isStoneArchBridgeEntity(ent)) {
        rects.push({ x: wx, z: wz, hw: 2.4 * s, hd: 7.8 * s, yaw });
      }
    }
  }

  // Exclude 3D grass across all modular village building foundations, porches, decks, sawmills, bridges & cobbles
  // so grass blades never tear through interior floors or stone flagstones!
  if (level.promotedVillagePieces && level.promotedVillagePieces.length > 0) {
    for (const p of level.promotedVillagePieces) {
      const s = Math.max(0.4, p.scale || 1);
      const [wx, , wz] = p.worldPos;
      const yaw = ((p.rotationDeg ?? 0) * Math.PI) / 180;
      const cw = p.customDimensions?.width;
      const cd = p.customDimensions?.length;
      switch (p.pieceId) {
        case 'cottageFoundation':
          rects.push({
            x: wx,
            z: wz,
            hw: ((cw ?? 2.0) * 0.5) * s + 1.05,
            hd: ((cd ?? 2.0) * 0.5) * s + 1.05,
            yaw,
          });
          break;
        case 'blacksmithPlatform':
          rects.push({
            x: wx,
            z: wz,
            hw: 2.9 * s + 0.95,
            hd: 3.45 * s + 0.95,
            yaw,
          });
          break;
        case 'stonePorchSteps':
        case 'timberPorchShelter':
          rects.push({
            x: wx,
            z: wz,
            hw: ((cw ?? 2.2) * 0.5) * s + 0.65,
            hd: ((cd ?? 1.8) * 0.5) * s + 0.65,
            yaw,
          });
          break;
        case 'cottageTurret':
        case 'grainSilo':
          rects.push({
            x: wx,
            z: wz,
            hw: 1.85 * s + 0.75,
            hd: 1.85 * s + 0.75,
            yaw,
          });
          break;
        case 'lumberSawmillYard':
          rects.push({
            x: wx,
            z: wz,
            hw: 2.8 * s + 0.75,
            hd: 2.5 * s + 0.75,
            yaw,
          });
          break;
        case 'coveredWoodBridge':
        case 'ropeSlatBridge':
        case 'stoneArchBridge':
        case 'timberFootbridge':
        case 'logCrossingBridge': {
          const bw = p.customDimensions?.width ?? (p.pieceId === 'ropeSlatBridge' ? 2.6 : p.pieceId === 'logCrossingBridge' ? 2.4 : 4.0);
          const bl = p.customDimensions?.length ?? (p.pieceId === 'coveredWoodBridge' ? 15.6 : 13.0);
          rects.push({
            x: wx,
            z: wz,
            hw: (bw * 0.5) * s + 0.6,
            hd: (bl * 0.5) * s + 0.6,
            yaw,
          });
          break;
        }
        case 'riverDock':
          rects.push({
            x: wx,
            z: wz,
            hw: 2.1 * s + 0.5,
            hd: 4.0 * s + 0.5,
            yaw,
          });
          break;
        case 'cobbleRoadPatch':
          rects.push({
            x: wx,
            z: wz,
            hw: 2.1 * s + 0.45,
            hd: 2.1 * s + 0.45,
            yaw,
          });
          break;
        case 'townSquareFountain':
          rects.push({
            x: wx,
            z: wz,
            hw: 2.4 * s + 0.65,
            hd: 2.4 * s + 0.65,
            yaw,
          });
          break;
        case 'horseHitchingArea':
          rects.push({
            x: wx,
            z: wz,
            hw: 2.1 * s + 0.5,
            hd: 1.3 * s + 0.5,
            yaw,
          });
          break;
        default:
          break;
      }
    }
  }
  return rects;
}


function insertColliderIntoGrid(
  cells: Map<number, LevelCollider[]>,
  col: LevelCollider,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number
): void {
  const cx0 = Math.floor(minX / COLLIDER_CELL_SIZE);
  const cx1 = Math.floor(maxX / COLLIDER_CELL_SIZE);
  const cz0 = Math.floor(minZ / COLLIDER_CELL_SIZE);
  const cz1 = Math.floor(maxZ / COLLIDER_CELL_SIZE);
  for (let cx = cx0; cx <= cx1; cx++) {
    for (let cz = cz0; cz <= cz1; cz++) {
      const key = packCellKey(cx, cz);
      let bucket = cells.get(key);
      if (!bucket) {
        bucket = [];
        cells.set(key, bucket);
      }
      bucket.push(col);
    }
  }
}

function addCircleCollider(
  cells: Map<number, LevelCollider[]>,
  x: number,
  z: number,
  r: number,
  extra?: Partial<Pick<CircleCollider, 'stumpR' | 'treeId' | 'doorId' | 'entityId' | 'openOnly' | 'minY' | 'maxY'>>
): void {
  if (r <= 0.01) return;
  const col: CircleCollider = { kind: 'circle', x, z, r, stamp: 0, ...extra };
  insertColliderIntoGrid(cells, col, x - r, x + r, z - r, z + r);
}

function addObbCollider(
  cells: Map<number, LevelCollider[]>,
  x: number,
  z: number,
  yawRad: number,
  hw: number,
  hd: number,
  doorId?: string,
  minY?: number,
  maxY?: number,
  entityId?: string
): void {
  if (hw <= 0.01 || hd <= 0.01) return;
  const cos = Math.cos(yawRad);
  const sin = Math.sin(yawRad);
  const extX = Math.abs(hw * cos) + Math.abs(hd * sin);
  const extZ = Math.abs(hw * sin) + Math.abs(hd * cos);
  const col: ObbCollider = { kind: 'obb', x, z, cos, sin, hw, hd, doorId, entityId, minY, maxY, stamp: 0 };
  insertColliderIntoGrid(cells, col, x - extX, x + extX, z - extZ, z + extZ);
}

function buildLevelColliderGrid(level: GameLevel): CachedLevelColliderGrid {
  const env = getEnvironmentType(level);
  const cells = new Map<number, LevelCollider[]>();

  // 1. Open-world scatter obstacles (trees, rocks, bushes, berry bushes, custom GLBs)
  if (env === 'openWorld' && level.terrain?.scatter) {
    const terrain = level.terrain;
    const carvedCaves = (terrain.caves ?? []).filter(
      (c) => c.tunnelNodes && c.tunnelNodes.length > 0 && Math.hypot(c.x - MountainCave.x, c.z - MountainCave.z) >= 6
    );
    const isBlockedByCarvedCave = (sx: number, sz: number, sy: number): boolean => {
      if (carvedCaves.length === 0) return false;
      for (let ci = 0; ci < carvedCaves.length; ci++) {
        const cave = carvedCaves[ci];
        const col = getCarvedTunnelCollider(cave, terrain);
        if (!col) continue;
        if (sy > col.maxCeilY + 0.85) continue;
        if (sx < col.minX - 4 || sx > col.maxX + 4 || sz < col.minZ - 4 || sz > col.maxZ + 4) continue;
        const samples = col.samples;
        // Check open entrance & exit portal corridors so buried/slope scatter never blocks cave mouths
        if (col.startOpen && samples.length > 0) {
          const s0 = samples[0];
          const outX = -s0.tx;
          const outZ = -s0.tz;
          const fwd = (sx - s0.x) * outX + (sz - s0.z) * outZ;
          const lat = Math.abs((sx - s0.x) * s0.rx + (sz - s0.z) * s0.rz);
          if (fwd >= -1.2 && fwd <= s0.radius * 2.2 + 2.4 && lat <= s0.radius + 1.6) {
            return true;
          }
        }
        if (col.endOpen && samples.length > 1) {
          const sLast = samples[samples.length - 1];
          const outX = sLast.tx;
          const outZ = sLast.tz;
          const fwd = (sx - sLast.x) * outX + (sz - sLast.z) * outZ;
          const lat = Math.abs((sx - sLast.x) * sLast.rx + (sz - sLast.z) * sLast.rz);
          if (fwd >= -1.2 && fwd <= sLast.radius * 2.2 + 2.4 && lat <= sLast.radius + 1.6) {
            return true;
          }
        }
        // Check tunnel spline interior
        for (let si = 0; si < samples.length; si++) {
          const a = samples[si];
          const b = samples[Math.min(samples.length - 1, si + 1)];
          const segDx = b.x - a.x;
          const segDz = b.z - a.z;
          const segLenSq = segDx * segDx + segDz * segDz;
          const t =
            segLenSq > 0.0001
              ? Math.max(0, Math.min(1, ((sx - a.x) * segDx + (sz - a.z) * segDz) / segLenSq))
              : 0;
          const px = a.x + segDx * t;
          const pz = a.z + segDz * t;
          const rad = a.radius + (b.radius - a.radius) * t;
          if (Math.hypot(sx - px, sz - pz) <= rad + 0.95) {
            return true;
          }
        }
      }
      return false;
    };

    for (const item of terrain.scatter) {
      const size = Math.max(0.25, item.size || 1);
      const y = sampleTerrainHeight(terrain, item.x, item.z);
      const minY =
        item.kind === 'deadTree'
          ? IslandTerrain.waterLevel - 1.15
          : item.kind === 'rock'
          ? IslandTerrain.waterLevel - 0.95
          : IslandTerrain.waterLevel + 0.15;
      if (y < minY) continue;
      if (isBlockedByCarvedCave(item.x, item.z, y)) continue;

      if (item.kind === 'oak') {
        addCircleCollider(cells, item.x, item.z, 0.48 * size, {
          treeId: item.id,
          stumpR: 0.32 * size,
          minY: y - 0.5,
          maxY: y + 6.8 * size,
        });
      } else if (item.kind === 'pine' || item.kind === 'tree') {
        addCircleCollider(cells, item.x, item.z, 0.38 * size, {
          treeId: item.id,
          stumpR: 0.26 * size,
          minY: y - 0.5,
          maxY: y + 8.2 * size,
        });
      } else if (item.kind === 'birch') {
        addCircleCollider(cells, item.x, item.z, 0.28 * size, {
          treeId: item.id,
          stumpR: 0.2 * size,
          minY: y - 0.5,
          maxY: y + 6.4 * size,
        });
      } else if (item.kind === 'deadTree') {
        addCircleCollider(cells, item.x, item.z, 0.42 * size, {
          treeId: item.id,
          stumpR: 0.28 * size,
          minY: y - 0.5,
          maxY: y + 6.2 * size,
        });
      } else if (item.kind === 'rock') {
        if (item.rockClass !== 'pebble') {
          const rockRadiusMul = item.rockClass === 'largeBoulder' ? 0.72 : 0.82;
          const rockHeightMul = item.rockClass === 'largeBoulder' ? 1.45 : 1.15;
          addCircleCollider(cells, item.x, item.z, rockRadiusMul * size, {
            minY: y - 0.5,
            maxY: y + rockHeightMul * size,
          });
        }
      } else if (item.kind === 'bush' || item.kind === 'berryBush') {
        // Bushes deleted per user request - no collider
      } else if (item.kind === 'custom') {
        addCircleCollider(cells, item.x, item.z, 0.72 * size, {
          minY: y - 0.4,
          maxY: y + 2.8 * size,
        });
      }
    }
  }

  // 2. Carved Cave Grottos & Main MountainCave exterior rock walls
  if (env === 'openWorld' && level.terrain?.caves) {
    for (const cave of level.terrain.caves) {
      // Main MountainCave entrance buttresses & deep subterranean chamber columns/altar plinth (height-aware!)
      if (Math.hypot(cave.x - MountainCave.x, cave.z - MountainCave.z) < 6) {
        const yaw = MountainCave.yaw;
        const addCaveWall = (
          lx: number,
          lz: number,
          hw: number,
          hd: number,
          minY: number,
          maxY: number
        ) => {
          const [wx, wz] = fromMountainCaveLocal(lx, lz);
          addObbCollider(cells, wx, wz, yaw, hw, hd, undefined, minY, maxY);
        };
        const addCavePillar = (
          lx: number,
          lz: number,
          rad: number,
          minY: number,
          maxY: number
        ) => {
          const [wx, wz] = fromMountainCaveLocal(lx, lz);
          addCircleCollider(cells, wx, wz, rad, { minY, maxY });
        };

        // Mouth flanking chiseled stone buttresses (blocking hillside walk-throughs outside mouth |lx| > 3.15)
        addCaveWall(-6.8, -0.8, 3.6, 2.2, -1.5, 9.5);
        addCaveWall(6.8, -0.8, 3.6, 2.2, -1.5, 9.5);
        // Echo Crossroads twin sculpted pillars
        addCavePillar(-6.2, -31.0, 1.25, -7.2, 4.5);
        addCavePillar(6.2, -31.0, 1.25, -7.2, 4.5);
        // Grand Stairwell flanking carved balustrades
        addCaveWall(-4.55, -49.0, 0.55, 9.6, -18.0, -3.5);
        addCaveWall(4.55, -49.0, 0.55, 9.6, -18.0, -3.5);
        // Abyssal Cathedral four colossal stone columns
        addCavePillar(-9.2, -66.5, 1.55, -18.2, -3.8);
        addCavePillar(9.2, -66.5, 1.55, -18.2, -3.8);
        addCavePillar(-9.2, -79.5, 1.55, -18.2, -3.8);
        addCavePillar(9.2, -79.5, 1.55, -18.2, -3.8);
        // Forgotten Beast Tomb raised ancient beast altar slab
        addCaveWall(-24.2, -72.5, 3.1, 2.1, -18.0, -14.8);
        // Sunken Mirror Lake central crystal shrine spire
        addCavePillar(25.2, -72.5, 1.05, -18.6, -12.0);
        continue;
      }

      // Spline-carved tunnels have dedicated continuous spline collision (skip fake circle blockers at mouth)
      if (cave.tunnelNodes && cave.tunnelNodes.length > 0) continue;

      const s = Math.max(0.35, cave.scale || 1);
      const ew = cave.entranceWidth ?? 1.0;
      const eh = cave.entranceHeight ?? 1.0;
      const cw = cave.cavityWidth ?? 1.0;
      const cd = cave.cavityDepth ?? 1.0;
      const rot = cave.rotation || 0;
      const cos = Math.cos(rot);
      const sin = Math.sin(rot);
      const toWorld = (lx: number, lz: number): [number, number] => [
        cave.x + lx * cos + lz * sin,
        cave.z - lx * sin + lz * cos,
      ];
      const grottoY = cave.floorElevation ?? sampleTerrainHeight(level.terrain, cave.x, cave.z);
      const minY = grottoY - 0.8;
      const maxY = grottoY + 3.2 * eh * s;
      // Left and right stone entrance pillars matching visual pillar positions
      const [lpX, lpZ] = toWorld(-1.65 * ew * s, 0);
      const [rpX, rpZ] = toWorld(1.65 * ew * s, 0);
      addCircleCollider(cells, lpX, lpZ, 0.95 * s, { minY, maxY });
      addCircleCollider(cells, rpX, rpZ, 0.95 * s, { minY, maxY });
      // Solid back cave wall and left/right chamber walls matching visual cavity dimensions
      const [bwX, bwZ] = toWorld(0, -1.9 * cd * s);
      const [blX, blZ] = toWorld(-1.75 * cw * s, -1.2 * cd * s);
      const [brX, brZ] = toWorld(1.75 * cw * s, -1.2 * cd * s);
      addObbCollider(cells, bwX, bwZ, rot, 1.65 * cw * s, 0.85 * s, undefined, minY, maxY);
      addObbCollider(cells, blX, blZ, rot, 0.72 * s, 1.45 * cd * s, undefined, minY, maxY);
      addObbCollider(cells, brX, brZ, rot, 0.72 * s, 1.45 * cd * s, undefined, minY, maxY);
    }
  }

  // 3. Placed solid entities (trees, buildings, props, locked doors, chests, signs, spawners)
  if (level.entities && level.entities.length > 0) {
    for (const ent of level.entities) {
      const s = Math.max(0.25, ent.scale ?? 1);
      const [wx, wz] = levelBoardToWorld(level, ent.position);
      const yaw = ((ent.rotation ?? 0) * Math.PI) / 180;
      const baseY = getEntitySpawnGroundY(level, ent, wx, wz) + (ent.elevationY ?? 0);

      if (ent.buildingBlock) {
        const shape = ent.buildingBlock.shape;
        const bx = s * Math.max(0.1, Math.min(8, ent.buildingBlock.scaleX ?? 1));
        const by = s * Math.max(0.1, Math.min(8, ent.buildingBlock.scaleY ?? 1));
        const bz = s * Math.max(0.1, Math.min(8, ent.buildingBlock.scaleZ ?? 1));
        if (
          shape === 'floorTile' ||
          shape === 'stairsStraight' ||
          shape === 'porchSteps' ||
          shape === 'beamLarge' ||
          shape === 'beamSmall' ||
          shape === 'plankTrim' ||
          shape === 'trapdoor' ||
          shape === 'wallTorch'
        ) {
          continue; // Walkable surfaces / trim beams / wall sconces
        }
        if (shape === 'wallCube') {
          addObbCollider(cells, wx, wz, yaw, 1.0 * bx, 1.0 * bz, undefined, baseY, baseY + 2.0 * by);
        } else if (shape === 'wallCubeHalf') {
          addObbCollider(cells, wx, wz, yaw, 0.5 * bx, 0.5 * bz, undefined, baseY, baseY + 1.0 * by);
        } else if (shape === 'halfWall') {
          addObbCollider(cells, wx, wz, yaw, 1.0 * bx, 0.35 * bz, undefined, baseY, baseY + 1.0 * by);
        } else if (shape === 'fence') {
          addObbCollider(cells, wx, wz, yaw, 1.0 * bx, 0.2 * bz, undefined, baseY, baseY + 1.0 * by);
        } else if (shape === 'pillar') {
          if (Math.abs(bx - bz) > 0.15) {
            addObbCollider(cells, wx, wz, yaw, 0.42 * bx, 0.42 * bz, undefined, baseY, baseY + 2.0 * by);
          } else {
            addCircleCollider(cells, wx, wz, 0.42 * Math.max(bx, bz), { minY: baseY, maxY: baseY + 2.0 * by });
          }
        } else if (shape === 'windowWall') {
          addObbCollider(cells, wx, wz, yaw, 1.0 * bx, 0.28 * bz, undefined, baseY, baseY + 2.0 * by);
        } else if (shape === 'roofGable') {
          addObbCollider(cells, wx, wz, yaw, 1.0 * bx, 0.26 * bz, undefined, baseY, baseY + 1.35 * by);
        } else if (shape === 'roofAFrame' || shape === 'roofSlope') {
          addObbCollider(cells, wx, wz, yaw, 1.08 * bx, 1.04 * bz, undefined, baseY + 0.1 * by, baseY + 1.38 * by);
        } else if (shape === 'archway') {
          const cos = Math.cos(yaw);
          const sin = Math.sin(yaw);
          addObbCollider(
            cells,
            wx - 0.8 * bx * cos,
            wz + 0.8 * bx * sin,
            yaw,
            0.22 * bx,
            0.36 * bz,
            undefined,
            baseY,
            baseY + 2.2 * by
          );
          addObbCollider(
            cells,
            wx + 0.8 * bx * cos,
            wz - 0.8 * bx * sin,
            yaw,
            0.22 * bx,
            0.36 * bz,
            undefined,
            baseY,
            baseY + 2.2 * by
          );
        } else if (shape === 'stairsSpiral') {
          addCircleCollider(cells, wx, wz, 0.25 * Math.max(bx, bz), { minY: baseY, maxY: baseY + 2.1 * by });
        }
        continue;
      }

      if (ent.kind === 'scenery') {
        const cfg = ent.canopyTree;
        const trunkMult = cfg?.trunkThickness ?? 1;
        const treeScale = cfg?.treeScale ?? 1;
        const totalScale = s * treeScale;
        if (cfg?.hollowEnterable && cfg.hollowMode && cfg.hollowMode !== 'none') {
          // Leave the +Z hollow archway completely open so the owl/hero can fly or walk right inside!
          const trunkR = Math.max(0.55, 0.34 * trunkMult * totalScale);
          const trunkH = Math.max(4.8, cfg.trunkHeight ?? 5.6) * totalScale;
          const hFrac = Math.max(0.16, Math.min(0.78, cfg.hollowHeight ?? 0.42));
          const hSize = Math.max(0.4, Math.min(2.8, cfg.hollowSize ?? 1.45));
          const cavityW = Math.min(trunkR * 0.82, Math.max(0.28, 0.22 * hSize * Math.max(0.85, trunkMult)) * totalScale);
          const cavityH = cavityW * 1.42;
          const floorY = baseY + trunkH * hFrac - cavityH * 0.76;
          const cos = Math.cos(yaw);
          const sin = Math.sin(yaw);
          const wallRingR = trunkR * 0.86;
          const pillarR = Math.max(0.16, trunkR * 0.22);
          // Ring of curved trunk wall pillars around the back/sides (angles 65°..295°, leaving front 0°/+Z open!)
          const wallAngles = [1.22, 1.82, 2.48, Math.PI, -2.48, -1.82, -1.22];
          for (const a of wallAngles) {
            const lx = Math.sin(a) * wallRingR;
            const lz = Math.cos(a) * wallRingR;
            const px = wx + lx * cos + lz * sin;
            const pz = wz - lx * sin + lz * cos;
            addCircleCollider(cells, px, pz, pillarR, {
              minY: baseY - 0.5,
              maxY: baseY + trunkH,
            });
          }
          // Solid lower trunk core below elevated hollow openings
          if (floorY > baseY + 0.65) {
            addCircleCollider(cells, wx, wz, trunkR * 0.82, {
              minY: baseY - 0.5,
              maxY: floorY - 0.12,
            });
          }
        } else {
          addCircleCollider(cells, wx, wz, 0.45 * totalScale * trunkMult, {
            minY: baseY - 0.5,
            maxY: baseY + Math.max(5.2, (cfg?.trunkHeight ?? 5.6) * totalScale),
          });
        }
      } else if (ent.kind === 'door') {
        // Closed door blocks full archway; once opened, only side stone pillars remain solid
        addObbCollider(cells, wx, wz, yaw, 0.96 * s, 0.26 * s, ent.id, baseY, baseY + 2.2 * s);
        const cos = Math.cos(yaw);
        const sin = Math.sin(yaw);
        addCircleCollider(cells, wx - 0.86 * s * cos, wz + 0.86 * s * sin, 0.2 * s, {
          doorId: ent.id,
          openOnly: true,
          minY: baseY,
          maxY: baseY + 2.2 * s,
        });
        addCircleCollider(cells, wx + 0.86 * s * cos, wz - 0.86 * s * sin, 0.2 * s, {
          doorId: ent.id,
          openOnly: true,
          minY: baseY,
          maxY: baseY + 2.2 * s,
        });
      } else if (ent.kind === 'prop') {
        const lowerName = (ent.name ?? '').toLowerCase();
        const lowerNotes = (ent.notes ?? '').toLowerCase();
        const walkInSpec = getWalkInBuildingSpec(ent);
        if (walkInSpec) {
          const cos = Math.cos(yaw);
          const sin = Math.sin(yaw);
          const toWorld = (lx: number, lz: number): [number, number] => [
            wx + lx * cos + lz * sin,
            wz - lx * sin + lz * cos,
          ];
          const wt = walkInSpec.wallThick * 0.5;
          const hw = walkInSpec.halfW;
          const hd = walkInSpec.halfD;
          const dhw = walkInSpec.doorHalfW;
          const minY = baseY - 0.2;
          const maxY = baseY + walkInSpec.wallHeight;

          // 1. Back wall (lz = -hd)
          const [bx, bz] = toWorld(0, -hd);
          addObbCollider(cells, bx, bz, yaw, hw, wt, undefined, minY, maxY);
          // 2. Left wall (lx = -hw)
          const [lxW, lzW] = toWorld(-hw, 0);
          addObbCollider(cells, lxW, lzW, yaw, wt, hd, undefined, minY, maxY);
          // 3. Right wall (lx = +hw)
          const [rxW, rzW] = toWorld(hw, 0);
          addObbCollider(cells, rxW, rzW, yaw, wt, hd, undefined, minY, maxY);
          // 4. Front-left wall segment (lx from -hw to -dhw at lz = +hd)
          const segHalfW = Math.max(0.3, (hw - dhw) * 0.5);
          const segCenter = dhw + segHalfW;
          const [flx, flz] = toWorld(-segCenter, hd);
          addObbCollider(cells, flx, flz, yaw, segHalfW, wt, undefined, minY, maxY);
          // 5. Front-right wall segment (lx from +dhw to +hw at lz = +hd)
          const [frx, frz] = toWorld(segCenter, hd);
          addObbCollider(cells, frx, frz, yaw, segHalfW, wt, undefined, minY, maxY);
          // 6. Hinged Front Door Leaf OBB (tagged with doorId: ent.id so opening with E unlocks the doorway)
          const [dx, dz] = toWorld(0, hd);
          addObbCollider(cells, dx, dz, yaw, dhw * 0.96, wt * 1.1, ent.id, minY, maxY);

          // 7. Interior solid furniture colliders (leave spacious center floor walkable)
          if (walkInSpec.buildingType === 'tavern') {
            const [barX, barZ] = toWorld(2.2 * s, -2.9 * s);
            addObbCollider(cells, barX, barZ, yaw, 2.5 * s, 0.58 * s, undefined, minY, baseY + 1.5 * s);
            const [fpX, fpZ] = toWorld(-3.2 * s, -4.8 * s);
            addObbCollider(cells, fpX, fpZ, yaw, 1.45 * s, 0.72 * s, undefined, minY, baseY + 3.2 * s);
          } else if (walkInSpec.buildingType === 'blacksmith') {
            const [fgX, fgZ] = toWorld(-2.3 * s, -2.5 * s);
            addObbCollider(cells, fgX, fgZ, yaw, 1.35 * s, 1.15 * s, undefined, minY, baseY + 3.2 * s);
            const [anX, anZ] = toWorld(-0.4 * s, -0.8 * s);
            addCircleCollider(cells, anX, anZ, 0.58 * s);
          } else if (walkInSpec.buildingType === 'apothecary') {
            const [ctX, ctZ] = toWorld(-0.8 * s, -2.3 * s);
            addObbCollider(cells, ctX, ctZ, yaw, 1.9 * s, 0.52 * s, undefined, minY, baseY + 1.4 * s);
            const [cdX, cdZ] = toWorld(1.8 * s, -1.6 * s);
            addCircleCollider(cells, cdX, cdZ, 0.65 * s);
          } else if (walkInSpec.buildingType === 'bakery') {
            const [ovX, ovZ] = toWorld(-2.4 * s, -3.2 * s);
            addObbCollider(cells, ovX, ovZ, yaw, 1.25 * s, 1.05 * s, undefined, minY, baseY + 3.0 * s);
            const [ctX, ctZ] = toWorld(1.6 * s, -1.5 * s);
            addObbCollider(cells, ctX, ctZ, yaw, 1.8 * s, 0.52 * s, undefined, minY, baseY + 1.4 * s);
          } else if (walkInSpec.buildingType === 'butcher') {
            const [ctX, ctZ] = toWorld(-1.2 * s, -2.1 * s);
            addObbCollider(cells, ctX, ctZ, yaw, 1.9 * s, 0.52 * s, undefined, minY, baseY + 1.4 * s);
            const [cbX, cbZ] = toWorld(1.8 * s, -1.2 * s);
            addCircleCollider(cells, cbX, cbZ, 0.55 * s);
          } else if (walkInSpec.buildingType === 'greengrocer') {
            const [stX, stZ] = toWorld(0.6 * s, -2.1 * s);
            addObbCollider(cells, stX, stZ, yaw, 2.1 * s, 0.55 * s, undefined, minY, baseY + 1.4 * s);
          } else if (walkInSpec.buildingType === 'castle') {
            // Courtyard / Great Hall dividing wall at lz = 2.2 * s with central arched opening (|lx| <= 2.2 * s)
            const divLw = (hw - wt - 2.2 * s) * 0.5;
            const divMid = 2.2 * s + divLw;
            const [dwlx, dwlz] = toWorld(-divMid, 2.2 * s);
            addObbCollider(cells, dwlx, dwlz, yaw, divLw, wt, undefined, minY, maxY);
            const [dwrx, dwrz] = toWorld(divMid, 2.2 * s);
            addObbCollider(cells, dwrx, dwrz, yaw, divLw, wt, undefined, minY, maxY);

            // Great Hall West Fireplace
            const [fpX, fpZ] = toWorld(-6.6 * s, -3.5 * s);
            addObbCollider(cells, fpX, fpZ, yaw, 1.35 * s, 1.85 * s, undefined, minY, maxY);

            // Banquet Table in center
            const [tblX, tblZ] = toWorld(0, -4.2 * s);
            addObbCollider(cells, tblX, tblZ, yaw, 1.15 * s, 2.75 * s, undefined, minY, baseY + 1.25 * s);

            // Lord's Throne Dais at south end
            const [thX, thZ] = toWorld(0, -9.5 * s);
            addObbCollider(cells, thX, thZ, yaw, 2.45 * s, 0.95 * s, undefined, minY, baseY + 2.2 * s);

            // Courtyard Stone Well
            const [wellX, wellZ] = toWorld(-3.8 * s, 5.2 * s);
            addCircleCollider(cells, wellX, wellZ, 1.35 * s, { minY, maxY: baseY + 1.4 * s });

            // Ground Floor Stairwell Safety Parapet (prevents falling into dungeon staircase opening from side)
            const stairWellMidZ = (1.6 * s - 4.6 * s) * 0.5;
            const stairWellHalfLen = (1.6 * s - (-4.6 * s)) * 0.5;
            const [spX, spZ] = toWorld(-5.6 * s, stairWellMidZ);
            addObbCollider(cells, spX, spZ, yaw, 0.22 * s, stairWellHalfLen, undefined, minY, baseY + 1.15 * s);

            // Subterranean Dungeon Colliders
            const dFloorY = baseY + (walkInSpec.dungeonFloorOffset ?? -5.8 * s);
            const dMinY = dFloorY - 0.2;
            const dMaxY = dFloorY + 3.2 * s;

            // Dungeon Perimeter Walls
            const [dbx, dbz] = toWorld(0, -10.2 * s);
            addObbCollider(cells, dbx, dbz, yaw, hw, wt, undefined, dMinY, dMaxY);
            const [dlx, dlz] = toWorld(-hw, -4.5 * s);
            addObbCollider(cells, dlx, dlz, yaw, wt, 6.2 * s, undefined, dMinY, dMaxY);
            const [drx, drz] = toWorld(hw, -4.5 * s);
            addObbCollider(cells, drx, drz, yaw, wt, 6.2 * s, undefined, dMinY, dMaxY);
            const [dfx, dfz] = toWorld(0, 1.2 * s);
            addObbCollider(cells, dfx, dfz, yaw, hw, wt, undefined, dMinY, dMaxY);

            // Dungeon Cell Dividers (east side)
            const [cd1X, cd1Z] = toWorld(5.8 * s, -3.2 * s);
            addObbCollider(cells, cd1X, cd1Z, yaw, 2.2 * s, 0.25 * s, undefined, dMinY, dMaxY);
            const [cd2X, cd2Z] = toWorld(5.8 * s, -6.8 * s);
            addObbCollider(cells, cd2X, cd2Z, yaw, 2.2 * s, 0.25 * s, undefined, dMinY, dMaxY);

            // Iron Bar Front Wall with openings
            const [bar1X, bar1Z] = toWorld(3.6 * s, -1.6 * s);
            addObbCollider(cells, bar1X, bar1Z, yaw, 0.2 * s, 0.9 * s, undefined, dMinY, dMaxY);
            const [bar2X, bar2Z] = toWorld(3.6 * s, -5.0 * s);
            addObbCollider(cells, bar2X, bar2Z, yaw, 0.2 * s, 0.9 * s, undefined, dMinY, dMaxY);
            const [bar3X, bar3Z] = toWorld(3.6 * s, -8.6 * s);
            addObbCollider(cells, bar3X, bar3Z, yaw, 0.2 * s, 0.9 * s, undefined, dMinY, dMaxY);

            // Dungeon Guard Desk / Torture Table
            const [gtX, gtZ] = toWorld(-1.8 * s, -4.0 * s);
            addObbCollider(cells, gtX, gtZ, yaw, 1.15 * s, 0.85 * s, undefined, dMinY, dFloorY + 1.2 * s);
          }

          // 8. Second-Story Mezzanine Safety Balustrade Collider
          if (walkInSpec.hasSecondStory && walkInSpec.secondStoryDeck && walkInSpec.staircase) {
            const deck = walkInSpec.secondStoryDeck;
            const st = walkInSpec.staircase;
            const secondFloorY = baseY + (walkInSpec.secondStoryFloorOffset ?? 2.8 * s);
            const railingMinY = secondFloorY;
            const railingMaxY = secondFloorY + 1.25 * s;

            // Mezzanine railing along the front edge of the upper floor (lz = deck.maxZ)
            if (st.minX < 0) {
              // Staircase is on left wall: railing extends from stairs right edge to right wall
              const railMinX = st.maxX + 0.15 * s;
              const railMaxX = hw - wt - 0.15 * s;
              if (railMaxX > railMinX + 0.4) {
                const midX = (railMinX + railMaxX) * 0.5;
                const halfLen = (railMaxX - railMinX) * 0.5;
                const [rcX, rcZ] = toWorld(midX, deck.maxZ);
                addObbCollider(cells, rcX, rcZ, yaw, halfLen, 0.12 * s, undefined, railingMinY, railingMaxY);
              }
            } else {
              // Staircase is on right wall: railing extends from left wall to stairs left edge
              const railMinX = -hw + wt + 0.15 * s;
              const railMaxX = st.minX - 0.15 * s;
              if (railMaxX > railMinX + 0.4) {
                const midX = (railMinX + railMaxX) * 0.5;
                const halfLen = (railMaxX - railMinX) * 0.5;
                const [rcX, rcZ] = toWorld(midX, deck.maxZ);
                addObbCollider(cells, rcX, rcZ, yaw, halfLen, 0.12 * s, undefined, railingMinY, railingMaxY);
              }
            }
          }
          continue;
        }

        if (isRopeBridgeEntity(ent)) {
          // Walkable slat bridge deck: add left & right rope handrail colliders at deck level so swimmers pass underneath
          const cos = Math.cos(yaw);
          const sin = Math.sin(yaw);
          const railX = 1.88 * s;
          const halfLen = 6.6 * s;
          for (const side of [-1, 1]) {
            const rx = wx + side * railX * cos;
            const rz = wz - side * railX * sin;
            addObbCollider(cells, rx, rz, yaw, 0.22 * s, halfLen, undefined, baseY - 0.15, baseY + 3.4 * s);
          }
          continue;
        }

        if (isStoneArchBridgeEntity(ent)) {
          // Stone parapets begin at deck height so the arched river opening underneath stays open for swimming & skating
          const cos = Math.cos(yaw);
          const sin = Math.sin(yaw);
          const railX = 2.08 * s;
          const halfLen = 7.5 * s;
          for (const side of [-1, 1]) {
            const rx = wx + side * railX * cos;
            const rz = wz - side * railX * sin;
            addObbCollider(cells, rx, rz, yaw, 0.28 * s, halfLen, undefined, baseY - 0.15, baseY + 3.8 * s);
          }
          continue;
        }

        if (
          lowerName.includes('weathered stone') ||
          lowerName.includes('stone path') ||
          lowerNotes.includes('weatheredstone') ||
          lowerNotes.includes('stonepath') ||
          lowerName.includes('chicken') ||
          lowerNotes.includes('chicken') ||
          lowerName.includes('exotic') ||
          lowerName.includes('fern') ||
          lowerNotes.includes('exoticplant')
        ) {
          continue; // Walkable flagstones, small chickens, and soft jungle ferns don't block movement
        }

        if (lowerName.includes('fence') || lowerNotes.includes('fence')) {
          addObbCollider(cells, wx, wz, yaw, 1.15 * s, 0.22 * s, undefined, baseY, baseY + 1.2 * s);
          continue;
        }

        if (
          lowerNotes.includes('freepasturehorse') ||
          lowerNotes.includes('pasturehorse') ||
          lowerName.includes('free pasture horse') ||
          lowerNotes.includes('villagedog') ||
          lowerName.includes('village dog')
        ) {
          continue; // Dynamic roaming animals handle their own live movement & mounting clearance
        }

        if (lowerName.includes('horse') || lowerNotes.includes('tetheredhorses')) {
          addObbCollider(cells, wx, wz, yaw, 1.45 * s, 0.95 * s, undefined, baseY, baseY + 1.8 * s);
          continue;
        }

        const preset = inferPropPresetForCollision(ent.name, ent.propPreset);
        if (
          preset === 'dock' ||
          preset === 'ramp' ||
          preset === 'flightCube' ||
          preset === 'boostPad'
        ) {
          continue; // Walkable / drivable / collect-through surfaces
        } else if (preset === 'roadBarrier') {
          addObbCollider(cells, wx, wz, yaw, 1.45 * s, 0.34 * s, undefined, baseY, baseY + 1.25 * s);
        } else if (preset === 'checkpointArch') {
          const cos = Math.cos(yaw);
          const sin = Math.sin(yaw);
          addCircleCollider(cells, wx - 3.8 * s * cos, wz + 3.8 * s * sin, 0.28 * s);
          addCircleCollider(cells, wx + 3.8 * s * cos, wz - 3.8 * s * sin, 0.28 * s);
        } else if (preset === 'campfire') {
          addCircleCollider(cells, wx, wz, 0.86 * s);
        } else if (preset === 'craftingBench') {
          addObbCollider(cells, wx, wz, yaw, 1.1 * s, 0.62 * s);
        } else if (preset === 'signpost') {
          addCircleCollider(cells, wx, wz, 0.32 * s);
        } else if (preset === 'savePlinth') {
          addCircleCollider(cells, wx, wz, 0.45 * s);
        } else if ((ent.name ?? '').toLowerCase().includes('crate')) {
          addObbCollider(cells, wx, wz, yaw, 0.44 * s, 0.44 * s, undefined, undefined, undefined, ent.id);
        } else {
          const customMult = ent.customAssetId ? Math.max(0.5, ent.modelScaleAdjust ?? 1) * 1.55 : 1;
          addCircleCollider(cells, wx, wz, 0.44 * s * customMult, { entityId: ent.id });
        }
      } else if (ent.kind === 'treasure') {
        addObbCollider(cells, wx, wz, yaw, 0.45 * s, 0.34 * s);
      } else if (ent.kind === 'sign') {
        addCircleCollider(cells, wx, wz, 0.32 * s);
      } else if (ent.kind === 'light') {
        const isCampfire = inferPropPresetForCollision(ent.name, ent.propPreset) === 'campfire';
        addCircleCollider(cells, wx, wz, (isCampfire ? 0.86 : 0.3) * s);
      } else if (ent.kind === 'spawner') {
        addCircleCollider(cells, wx, wz, 0.65 * s);
      }
    }
  }

  return {
    env,
    scatterRef: level.terrain?.scatter,
    cavesRef: level.terrain?.caves,
    entitiesRef: level.entities,
    cells,
  };
}

function getLevelColliderGrid(level: GameLevel): Map<number, LevelCollider[]> {
  const env = getEnvironmentType(level);
  const cached = levelColliderCache.get(level);
  if (
    cached &&
    cached.env === env &&
    cached.scatterRef === level.terrain?.scatter &&
    cached.cavesRef === level.terrain?.caves &&
    cached.entitiesRef === level.entities
  ) {
    return cached.cells;
  }
  const built = buildLevelColliderGrid(level);
  levelColliderCache.set(level, built);
  return built.cells;
}

function resolveGridObstacles(
  grid: Map<number, LevelCollider[]>,
  x: number,
  z: number,
  radius: number,
  context?: CollisionFilterContext
): [number, number] {
  if (grid.size === 0) return [x, z];
  let nx = x;
  let nz = z;
  const searchPad = radius + 4.0;

  for (let pass = 0; pass < 2; pass++) {
    const queryStamp = nextColliderQueryStamp++;
    const cx0 = Math.floor((nx - searchPad) / COLLIDER_CELL_SIZE);
    const cx1 = Math.floor((nx + searchPad) / COLLIDER_CELL_SIZE);
    const cz0 = Math.floor((nz - searchPad) / COLLIDER_CELL_SIZE);
    const cz1 = Math.floor((nz + searchPad) / COLLIDER_CELL_SIZE);

    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cz = cz0; cz <= cz1; cz++) {
        const bucket = grid.get(packCellKey(cx, cz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const col = bucket[i];
          if (col.stamp === queryStamp) continue;
          col.stamp = queryStamp;

          if (col.entityId && context?.removedEntityIds?.has(col.entityId)) {
            continue;
          }

          if (col.doorId) {
            const isOpen = context?.openedDoorIds?.has(col.doorId) ?? false;
            if (col.kind === 'obb' && isOpen) continue;
            if (col.kind === 'circle' && col.openOnly && !isOpen) continue;
          }

          if (context?.actorY !== undefined && col.minY !== undefined && col.maxY !== undefined) {
            if (context.actorY >= col.maxY - 0.15 || context.actorY + 1.55 <= col.minY) {
              continue;
            }
          }

          if (col.kind === 'circle') {
            const rEff =
              col.treeId && col.stumpR !== undefined && context?.choppedTreeIds?.has(col.treeId)
                ? col.stumpR
                : col.r;
            const minDist = rEff + radius;
            const dx = nx - col.x;
            const dz = nz - col.z;
            const distSq = dx * dx + dz * dz;
            if (distSq < minDist * minDist) {
              if (distSq > 0.00001) {
                const dist = Math.sqrt(distSq);
                const push = minDist - dist;
                nx += (dx / dist) * push;
                nz += (dz / dist) * push;
              } else {
                nx += minDist;
              }
            }
          } else {
            // Oriented Bounding Box in entity local XZ space
            const dxW = nx - col.x;
            const dzW = nz - col.z;
            const lx = dxW * col.cos - dzW * col.sin;
            const lz = dxW * col.sin + dzW * col.cos;

            const clampedX = Math.max(-col.hw, Math.min(lx, col.hw));
            const clampedZ = Math.max(-col.hd, Math.min(lz, col.hd));
            const diffX = lx - clampedX;
            const diffZ = lz - clampedZ;
            const distSq = diffX * diffX + diffZ * diffZ;

            if (distSq < radius * radius) {
              let nextLx = lx;
              let nextLz = lz;
              if (distSq > 0.00001) {
                const dist = Math.sqrt(distSq);
                const push = radius - dist;
                nextLx += (diffX / dist) * push;
                nextLz += (diffZ / dist) * push;
              } else {
                const penX = col.hw - Math.abs(lx);
                const penZ = col.hd - Math.abs(lz);
                if (penX < penZ) {
                  nextLx = (lx >= 0 ? 1 : -1) * (col.hw + radius);
                } else {
                  nextLz = (lz >= 0 ? 1 : -1) * (col.hd + radius);
                }
              }
              nx = col.x + nextLx * col.cos + nextLz * col.sin;
              nz = col.z - nextLx * col.sin + nextLz * col.cos;
            }
          }
        }
      }
    }
  }

  return [nx, nz];
}

interface CachedTunnelSample {
  x: number;
  z: number;
  tx: number;
  tz: number;
  rx: number;
  rz: number;
  radius: number;
  height: number;
}

interface CachedCarvedTunnelCollider {
  nodesRef: CaveTunnelNode[];
  floorElevation: number | undefined;
  scale: number;
  rotation: number;
  baseFloorY: number;
  maxCeilY: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  samples: CachedTunnelSample[];
  startOpen: boolean;
  endOpen: boolean;
}

const carvedTunnelColliderCache = new WeakMap<CaveGrotto, CachedCarvedTunnelCollider>();

function getCarvedTunnelCollider(
  cave: CaveGrotto,
  terrain: TerrainData
): CachedCarvedTunnelCollider | null {
  const nodes = cave.tunnelNodes;
  if (!nodes || nodes.length === 0) return null;
  const cached = carvedTunnelColliderCache.get(cave);
  if (
    cached &&
    cached.nodesRef === nodes &&
    cached.floorElevation === cave.floorElevation &&
    cached.scale === cave.scale &&
    cached.rotation === cave.rotation
  ) {
    return cached;
  }

  const baseFloorY =
    cave.floorElevation ??
    nodes[0]?.floorY ??
    sampleTerrainHeight(terrain, cave.x, cave.z);

  const rawPts = nodes.map((n) => ({
    x: n.x,
    z: n.z,
    radius: Math.max(2.0, n.radius || 3.4),
    height: Math.max(2.8, n.height || 4.2),
  }));

  let totalDist = 0;
  for (let i = 1; i < rawPts.length; i++) {
    totalDist += Math.hypot(rawPts[i].x - rawPts[i - 1].x, rawPts[i].z - rawPts[i - 1].z);
  }

  const pts: typeof rawPts = [];
  for (let i = 0; i < rawPts.length; i++) {
    const p = rawPts[i];
    const prev = pts[pts.length - 1];
    if (prev && Math.hypot(p.x - prev.x, p.z - prev.z) < 0.25) {
      if (i === rawPts.length - 1 && pts.length > 1) {
        pts[pts.length - 1] = p;
      }
      continue;
    }
    pts.push(p);
  }

  const samples: CachedTunnelSample[] = [];
  if (pts.length <= 1 || totalDist < 0.75) {
    const p0 = rawPts[0];
    const rot = cave.rotation || 0;
    const tx = -Math.sin(rot);
    const tz = -Math.cos(rot);
    samples.push({
      x: p0.x,
      z: p0.z,
      tx,
      tz,
      rx: -tz,
      rz: tx,
      radius: p0.radius,
      height: p0.height,
    });
  } else {
    const ctrl = pts.map((p) => new THREE.Vector3(p.x, baseFloorY, p.z));
    const curve = new THREE.CatmullRomCurve3(ctrl, false, 'centripetal', 0.5);
    const len = curve.getLength();
    const numSteps = Math.max(12, Math.min(72, Math.ceil(len / 1.4)));
    const cumDists: number[] = [0];
    let acc = 0;
    for (let i = 1; i < pts.length; i++) {
      acc += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
      cumDists.push(acc);
    }

    for (let i = 0; i <= numSteps; i++) {
      const u = i / numSteps;
      const pos = curve.getPointAt(u);
      const tan = curve.getTangentAt(u);
      const tLen = Math.hypot(tan.x, tan.z) || 1;
      const tx = tan.x / tLen;
      const tz = tan.z / tLen;

      const targetD = u * acc;
      let rad = pts[pts.length - 1].radius;
      let height = pts[pts.length - 1].height;
      for (let k = 1; k < cumDists.length; k++) {
        if (cumDists[k] >= targetD || k === cumDists.length - 1) {
          const segStart = cumDists[k - 1];
          const segLen = Math.max(0.0001, cumDists[k] - segStart);
          const lt = Math.max(0, Math.min(1, (targetD - segStart) / segLen));
          rad = pts[k - 1].radius + (pts[k].radius - pts[k - 1].radius) * lt;
          height = pts[k - 1].height + (pts[k].height - pts[k - 1].height) * lt;
          break;
        }
      }

      samples.push({
        x: pos.x,
        z: pos.z,
        tx,
        tz,
        rx: -tz,
        rz: tx,
        radius: rad,
        height,
      });
    }

    // Guard endpoint tangents against Catmull-Rom inversions
    if (samples.length > 1) {
      const s0 = samples[0];
      const s1 = samples[1];
      const cd0x = s1.x - s0.x;
      const cd0z = s1.z - s0.z;
      const cLen0 = Math.hypot(cd0x, cd0z);
      if (cLen0 > 0.001 && s0.tx * cd0x + s0.tz * cd0z <= 0) {
        s0.tx = cd0x / cLen0;
        s0.tz = cd0z / cLen0;
        s0.rx = -s0.tz;
        s0.rz = s0.tx;
      }
      const sLast = samples[samples.length - 1];
      const sPrev = samples[samples.length - 2];
      const cdLx = sLast.x - sPrev.x;
      const cdLz = sLast.z - sPrev.z;
      const cLenL = Math.hypot(cdLx, cdLz);
      if (cLenL > 0.001 && sLast.tx * cdLx + sLast.tz * cdLz <= 0) {
        sLast.tx = cdLx / cLenL;
        sLast.tz = cdLz / cLenL;
        sLast.rx = -sLast.tz;
        sLast.rz = sLast.tx;
      }
    }
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let maxHeight = 4.4;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const pad = s.radius + 3.2;
    if (s.x - pad < minX) minX = s.x - pad;
    if (s.x + pad > maxX) maxX = s.x + pad;
    if (s.z - pad < minZ) minZ = s.z - pad;
    if (s.z + pad > maxZ) maxZ = s.z + pad;
    if (s.height > maxHeight) maxHeight = s.height;
  }

  const sLast = samples[samples.length - 1];
  const endRoofAtNode = sampleTerrainHeight(terrain, sLast.x, sLast.z);
  const endRoofOut1 = sampleTerrainHeight(
    terrain,
    sLast.x + sLast.tx * 1.4,
    sLast.z + sLast.tz * 1.4
  );
  const endRoofOut2 = sampleTerrainHeight(
    terrain,
    sLast.x + sLast.tx * 2.4,
    sLast.z + sLast.tz * 2.4
  );
  const minEndRoof = Math.min(endRoofAtNode, endRoofOut1, endRoofOut2);

  const built: CachedCarvedTunnelCollider = {
    nodesRef: nodes,
    floorElevation: cave.floorElevation,
    scale: cave.scale,
    rotation: cave.rotation,
    baseFloorY,
    maxCeilY: baseFloorY + maxHeight + 0.5,
    minX,
    maxX,
    minZ,
    maxZ,
    samples,
    startOpen: true, // User-carved cave grottos start at an open mountain portal mouth
    endOpen:
      samples.length > 1 &&
      minEndRoof <= baseFloorY + sLast.height * 1.25,
  };
  carvedTunnelColliderCache.set(cave, built);
  return built;
}

function resolveCarvedTunnelCollisions(
  caves: CaveGrotto[],
  terrain: TerrainData,
  x: number,
  z: number,
  radius: number,
  actorY?: number
): [number, number] {
  let nx = x;
  let nz = z;

  for (let ci = 0; ci < caves.length; ci++) {
    const cave = caves[ci];
    if (!cave.tunnelNodes || cave.tunnelNodes.length === 0) continue;
    const col = getCarvedTunnelCollider(cave, terrain);
    if (!col) continue;
    if (actorY !== undefined && actorY > col.maxCeilY) continue;
    if (nx < col.minX || nx > col.maxX || nz < col.minZ || nz > col.maxZ) continue;

    const samples = col.samples;
    if (samples.length === 1) {
      const s0 = samples[0];
      const dx = nx - s0.x;
      const dz = nz - s0.z;
      const d = Math.hypot(dx, dz);
      const walkableR = Math.max(0.35, s0.radius - radius);
      const cos = Math.cos(col.rotation || 0);
      const sin = Math.sin(col.rotation || 0);
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;
      const portalReach1 = Math.max(5.5, s0.radius + 3.2 + radius);
      const inEntrance =
        col.startOpen && lz >= -0.65 && lz <= portalReach1 + 1.2 && Math.abs(lx) <= walkableR;
      const inApproachCorr =
        col.startOpen &&
        lz >= -0.65 &&
        lz <= portalReach1 + 1.8 &&
        Math.abs(lx) <= s0.radius + 2.2 + radius;
      if (inEntrance || (col.startOpen && lz > 0.95 && lz <= portalReach1 + 1.2 && Math.abs(lx) <= s0.radius + 1.8 + radius)) {
        continue;
      }
      if (!inEntrance && d <= s0.radius + 0.95) {
        if (d > walkableR && d > 0.0001) {
          nx = s0.x + (dx / d) * walkableR;
          nz = s0.z + (dz / d) * walkableR;
        }
      } else if (!inApproachCorr && d > s0.radius + 0.95 && d < s0.radius + 1.25 + radius) {
        if (sampleTerrainHeight(terrain, nx, nz) < col.baseFloorY + s0.height * 0.75 && d > 0.0001) {
          nx = s0.x + (dx / d) * (s0.radius + 1.25 + radius);
          nz = s0.z + (dz / d) * (s0.radius + 1.25 + radius);
        }
      }
      continue;
    }

    // Multi-segment spline tunnel projection
    let bestD2 = Infinity;
    let bestPx = samples[0].x;
    let bestPz = samples[0].z;
    let bestRad = samples[0].radius;
    let bestHeight = samples[0].height;

    for (let i = 0; i < samples.length - 1; i++) {
      const a = samples[i];
      const b = samples[i + 1];
      const segDx = b.x - a.x;
      const segDz = b.z - a.z;
      const segLenSq = segDx * segDx + segDz * segDz;
      const t =
        segLenSq > 0.0001
          ? Math.max(0, Math.min(1, ((nx - a.x) * segDx + (nz - a.z) * segDz) / segLenSq))
          : 0;
      const px = a.x + segDx * t;
      const pz = a.z + segDz * t;
      const d2 = (nx - px) * (nx - px) + (nz - pz) * (nz - pz);
      if (d2 < bestD2) {
        bestD2 = d2;
        bestPx = px;
        bestPz = pz;
        bestRad = a.radius + (b.radius - a.radius) * t;
        bestHeight = a.height + (b.height - a.height) * t;
      }
    }

    const dist = Math.sqrt(bestD2);
    const walkableR = Math.max(0.35, bestRad - radius);

    // Handle open entrance/exit portals cleanly: allow walking through mouth, clamp against portal jambs
    let handledPortal = false;
    let inOpenPortalCorridor = false;
    let inOpenPortalMouthExterior = false;

    const handleOpenPortal = (
      p: CachedTunnelSample,
      outX: number,
      outZ: number
    ): void => {
      const fwd = (nx - p.x) * outX + (nz - p.z) * outZ;
      const lat = (nx - p.x) * p.rx + (nz - p.z) * p.rz;
      const absLat = Math.abs(lat);
      const portalReach = Math.max(5.5, p.radius + 3.2 + radius);
      const walkR = Math.max(0.45, p.radius - radius);
      const inDist = Math.min(2.2, p.radius * 0.65);

      if (fwd >= -0.75 && fwd <= portalReach + 1.8 && absLat <= p.radius + 2.2 + radius) {
        inOpenPortalCorridor = true;
      }
      if (fwd > 0.25 && fwd <= portalReach + 1.8 && absLat <= portalReach + 1.5) {
        inOpenPortalMouthExterior = true;
      }

      if (handledPortal) return;

      if (fwd >= -inDist && fwd <= portalReach + 1.2 && absLat <= portalReach + 1.5) {
        if (absLat <= walkR) {
          // Open doorway passage: character passes freely without collision obstruction
          handledPortal = true;
        } else if (fwd > 0.95 && absLat <= p.radius + 1.8 + radius) {
          // Wide open approach zone in front of framing boulders
          handledPortal = true;
        } else if (fwd <= 0.95 && absLat <= p.radius + 0.95) {
          // Portal rock jamb: guide laterally into doorway when inside throat/jambs
          handledPortal = true;
          if (fwd <= 0.55 || dist <= bestRad + 0.95) {
            const clampedLat = Math.sign(lat || 1) * walkR;
            nx = p.x + outX * fwd + p.rx * clampedLat;
            nz = p.z + outZ * fwd + p.rz * clampedLat;
          }
        } else if (
          fwd >= -1.2 &&
          fwd <= 0.45 &&
          absLat > p.radius + 0.95 &&
          absLat <= p.radius * 1.65 + radius &&
          dist > bestRad + 0.95 &&
          sampleTerrainHeight(terrain, nx, nz) < col.baseFloorY + p.height * 0.75
        ) {
          // Exterior cliff wall next to portal boulders: keep outside
          handledPortal = true;
          nx = p.x + outX * 0.45 + p.rx * lat;
          nz = p.z + outZ * 0.45 + p.rz * lat;
        }
      }
    };

    const s0 = samples[0];
    const sLast = samples[samples.length - 1];
    const dStart2 = (nx - s0.x) * (nx - s0.x) + (nz - s0.z) * (nz - s0.z);
    const dEnd2 = (nx - sLast.x) * (nx - sLast.x) + (nz - sLast.z) * (nz - sLast.z);
    if (col.startOpen && col.endOpen && dEnd2 < dStart2) {
      handleOpenPortal(sLast, sLast.tx, sLast.tz);
      handleOpenPortal(s0, -s0.tx, -s0.tz);
    } else {
      if (col.startOpen) {
        handleOpenPortal(s0, -s0.tx, -s0.tz);
      }
      if (col.endOpen) {
        handleOpenPortal(sLast, sLast.tx, sLast.tz);
      }
    }

    if (handledPortal) continue;

    // Inside tunnel cavity or hitting solid curved rock walls / capped dead-end
    if (!inOpenPortalMouthExterior && dist <= bestRad + 0.95) {
      if (dist > walkableR && dist > 0.0001) {
        const dx = (nx - bestPx) / dist;
        const dz = (nz - bestPz) / dist;
        nx = bestPx + dx * walkableR;
        nz = bestPz + dz * walkableR;
      }
    } else if (!inOpenPortalCorridor && dist > bestRad + 0.95 && dist < bestRad + 1.25 + radius) {
      // Exterior rock wall collider when tunnel shell protrudes out of hillside
      if (sampleTerrainHeight(terrain, nx, nz) < col.baseFloorY + bestHeight * 0.75 && dist > 0.0001) {
        const dx = (nx - bestPx) / dist;
        const dz = (nz - bestPz) / dist;
        const outR = bestRad + 1.25 + radius;
        nx = bestPx + dx * outR;
        nz = bestPz + dz * outR;
      }
    }
  }

  return [nx, nz];
}

export function resolveHorizontalCollision(
  level: GameLevel,
  x: number,
  z: number,
  radius = 0.65,
  allowOffshore = false,
  context?: CollisionFilterContext
): [number, number] {
  const env = getEnvironmentType(level);
  let nx = x;
  let nz = z;

  if (env === 'sideScroller') {
    nx = Math.max(-54.5, Math.min(54.5, nx));
    nz = Math.max(-2.6, Math.min(2.6, nz));
    return [nx, nz];
  }

  const obstacleGrid = getLevelColliderGrid(level);

  if (env === 'openWorld') {
    const worldRadius = getLevelWorldRadius(level);
    const isFreeform = Boolean(level.terrain?.freeformWorld);
    if (isFreeform) {
      // Freeform or rectangular world map: bounded across the full terrain extent
      const maxExt =
        allowOffshore && level.canSwim !== false
          ? worldRadius * 1.05 + 24
          : worldRadius * 0.985;
      nx = Math.max(-maxExt, Math.min(maxExt, nx));
      nz = Math.max(-maxExt, Math.min(maxExt, nz));
    } else {
      // Circular island: radial distance bound dynamically scaled to actual worldRadius / shoreRadius
      const shoreRadius = getTerrainShoreRadius(level.terrain ?? { worldRadius });
      const maxR =
        allowOffshore && level.canSwim !== false
          ? shoreRadius + 24
          : worldRadius * 0.985;
      const dist = Math.hypot(nx, nz);
      if (dist > maxR && dist > 0.001) {
        nx = (nx / dist) * maxR;
        nz = (nz / dist) * maxR;
      }
    }

    // Multi-branching subterranean MountainCave interior & entrance pillar collision (height-aware so surface overhead stays free)
    if (terrainHasMainMountainCave(level.terrain)) {
      const carvedHit = isInsideCarvedCave(level.terrain, nx, nz, 0.25);
      const local = toMountainCaveLocal(nx, nz);
      let { lx, lz } = local;
      const inDedicatedCarvedTunnel =
        carvedHit.inside &&
        (context?.actorY === undefined || context.actorY <= carvedHit.ceilingY + 0.35) &&
        !isLocalInsideMountainCave(lx, lz, -radius);
      if (!inDedicatedCarvedTunnel && lz <= 2.6 && lz >= -MountainCave.depth - 2.0 && Math.abs(lx) <= MountainCave.chamberHalfWidth + 2.0) {
        const localSurf = sampleMountainCaveLocalSurface(lx, lz, 0.85);
        const underCavernRoof =
          context?.actorY === undefined
            ? lz >= -3.6 && Math.abs(lx) <= 4.2
            : context.actorY <= localSurf.ceilingY + 0.35;
        if (underCavernRoof) {
          if (lz > -1.8 && lz < 1.65) {
            // Entrance arch flanking chiseled stone jambs
            const minOpenX = Math.max(0.6, MountainCave.mouthHalfWidth - radius * 0.55);
            const outerPillarX = 10.4;
            if (Math.abs(lx) > minOpenX && Math.abs(lx) < outerPillarX) {
              if (Math.abs(lx) < 5.0) {
                lx = Math.sign(lx || 1) * minOpenX;
              } else if (lz > 0.6) {
                lz = 1.65;
              } else {
                lx = Math.sign(lx || 1) * outerPillarX;
              }
            }
          } else if (lz <= -1.8) {
            const nearWalkableInterior = isLocalInsideMountainCave(lx, lz, 0.95);
            if (nearWalkableInterior && !isLocalInsideMountainCave(lx, lz, -radius)) {
              // Project cleanly onto the nearest shrunk walkable chamber (3.0m+ overlaps guarantee wide doorways)
              let bestX = lx;
              let bestZ = lz;
              let bestD2 = Infinity;
              for (let i = 0; i < MOUNTAIN_CAVE_ROOMS.length; i++) {
                const r = MOUNTAIN_CAVE_ROOMS[i];
                const cx = Math.max(r.xMin + radius, Math.min(r.xMax - radius, lx));
                const cz = Math.max(r.zMin + radius, Math.min(r.zMax - radius, lz));
                const d2 = (cx - lx) * (cx - lx) + (cz - lz) * (cz - lz);
                if (d2 < bestD2) {
                  bestD2 = d2;
                  bestX = cx;
                  bestZ = cz;
                }
              }
              if (bestD2 < 16.0) {
                lx = bestX;
                lz = bestZ;
              }
            }
          }
          const [wx, wz] = fromMountainCaveLocal(lx, lz);
          nx = wx;
          nz = wz;
        }
      }
    }

    // Continuous spline-tunnel wall, dead-end cap & open-portal jamb collision for carved caves
    if (level.terrain?.caves && level.terrain.caves.length > 0) {
      [nx, nz] = resolveCarvedTunnelCollisions(
        level.terrain.caves,
        level.terrain,
        nx,
        nz,
        radius,
        context?.actorY
      );
    }

    return resolveGridObstacles(obstacleGrid, nx, nz, radius, context);
  }

  const boxes = getLevelWallBoxes(level);
  for (let pass = 0; pass < 2; pass++) {
    for (const box of boxes) {
      const closestX = Math.max(box.minX, Math.min(nx, box.maxX));
      const closestZ = Math.max(box.minZ, Math.min(nz, box.maxZ));
      const dx = nx - closestX;
      const dz = nz - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < radius * radius) {
        if (distSq > 0.00001) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          nx += (dx / dist) * push;
          nz += (dz / dist) * push;
        } else {
          // Inside box: push out along nearest edge
          const leftPen = Math.abs(nx - box.minX);
          const rightPen = Math.abs(box.maxX - nx);
          const backPen = Math.abs(nz - box.minZ);
          const frontPen = Math.abs(box.maxZ - nz);
          const minPen = Math.min(leftPen, rightPen, backPen, frontPen);
          if (minPen === leftPen) nx = box.minX - radius;
          else if (minPen === rightPen) nx = box.maxX + radius;
          else if (minPen === backPen) nz = box.minZ - radius;
          else nz = box.maxZ + radius;
        }
      }
    }
  }
  return resolveGridObstacles(obstacleGrid, nx, nz, radius, context);
}


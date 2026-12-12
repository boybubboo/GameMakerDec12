import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn,
  If,
  abs,
  attribute,
  cameraPosition,
  cameraProjectionMatrix,
  cameraViewMatrix,
  clamp,
  cos,
  dot,
  exp,
  float,
  floor,
  fract,
  frontFacing,
  length,
  max,
  min,
  mix,
  modelWorldMatrix,
  normalize,
  pow,
  select,
  sin,
  smoothstep,
  sqrt,
  texture,
  uniform,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type {
  BiomeId,
  GrassFieldConfig,
  GrassQuality,
  TerrainData,
  VisualStyleId,
  WorldMapData,
} from '../../types/maker';
import type { TerrainBrushArea } from './chunkedTerrainSystem';
import {
  type BotwFogUniformBundle,
  createDriftingCloudShadowNode,
  getSharedBotwUniforms,
} from '../rendering/botwStyleUtils';
import { getSharedSnowUniforms } from './snowWeatherSystem';
import {
  ensureUpgradedTerrain,
  getTerrainRadius,
  grassPresetCodeToId,
  type GrassExclusionRect,
  IslandTerrain,
  isInsideCarvedCave,
  isInsideMountainCave,
  resolveEffectiveGrassPresetConfig,
  resolveGrassZoneConfig,
  sampleTerrainHeight,
  terrainHasMainMountainCave,
} from '../../utils/terrain';
import { sampleWorldMapAtWorld } from '../../utils/world/worldMap';
import { isIOSDevice } from '../rendering/webglUtils';
import { getOrBuildRegionalClimateTexture } from './regionalClimateMap';

export function createDefaultGrassConfig(): GrassFieldConfig {
  return {
    enabled: true,
    quality: 'ultra',
    presetId: 'lawn',
    viewDistance: 116,
    bladeHeight: 0.44,
    bladeWidth: 0.028,
    windWaveStrength: 0.9,
    tipGlow: 0.64,
    interactiveParting: true,
    primaryColor: '#36A844',
    secondaryColor: '#8AE254',
    mixNoiseScale: 1.0,
    carexMix: 0.18,
    tuftClumpiness: 0.16,
    grassCoverage: 2.0,
    underlayerCoverage: 1.0,
  };
}

export function resolveGrassConfig(cfg?: Partial<GrassFieldConfig> | null): GrassFieldConfig {
  const base = createDefaultGrassConfig();
  if (!cfg) return base;
  const merged: GrassFieldConfig = {
    ...base,
    ...cfg,
  };
  return merged;
}

function resolveNormalGrassDensityFactor(cfg: GrassFieldConfig): number {
  const list = cfg.grassVarieties;
  if (!list || list.length === 0) return 1.0;
  const normalSlot = list.find((v) => v.kind === 'normal');
  if (!normalSlot) return 1.0;
  if (!normalSlot.enabled) return 0.0;
  return THREE.MathUtils.clamp(normalSlot.density, 0.05, 1.6);
}

interface BiomeGrassPalette {
  rootHex: string;
  midHex: string;
  tipHex: string;
  crestHex: string;
  densityBias: number;
}

export function getBiomeGrassPalette(
  biome: BiomeId,
  biomeGroundHex: string,
  biomeDetailHex: string
): BiomeGrassPalette {
  switch (biome) {
    case 'meadow':
      return {
        rootHex: '#3B7C30',
        midHex: '#59A63B',
        tipHex: '#B6DF5B',
        crestHex: '#E8F78A',
        densityBias: 1.0,
      };
    case 'island':
      return {
        rootHex: '#37823B',
        midHex: '#54B049',
        tipHex: '#AEE05B',
        crestHex: '#E6FA8C',
        densityBias: 1.0,
      };
    case 'forest':
      return {
        rootHex: '#2B622F',
        midHex: '#448B3B',
        tipHex: '#8CC951',
        crestHex: '#CBE87B',
        densityBias: 1.0,
      };
    case 'swamp':
      return {
        rootHex: '#4A3B21',
        midHex: '#8E7542',
        tipHex: '#C2A86B',
        crestHex: '#D8C28A',
        densityBias: 1.0,
      };
    case 'snow':
      return {
        rootHex: '#5F847B',
        midHex: '#86ADA1',
        tipHex: '#CBE2DC',
        crestHex: '#EFFAF8',
        densityBias: 0.62,
      };
    case 'desert':
      return {
        rootHex: '#8A7B3D',
        midHex: '#B8A24F',
        tipHex: '#DFCC78',
        crestHex: '#F7E9A6',
        densityBias: 0.48,
      };
    case 'cave':
      return {
        rootHex: '#324A40',
        midHex: '#4A7260',
        tipHex: '#7FB29A',
        crestHex: '#B4DFCA',
        densityBias: 0.65,
      };
    case 'night':
      return {
        rootHex: '#254C46',
        midHex: '#37736A',
        tipHex: '#6DB9A5',
        crestHex: '#A9EAD6',
        densityBias: 0.94,
      };
    default: {
      const root = new THREE.Color(biomeGroundHex).multiplyScalar(0.84);
      const mid = new THREE.Color(biomeGroundHex).lerp(new THREE.Color(biomeDetailHex), 0.35);
      const tip = mid.clone().lerp(new THREE.Color('#D5EC6E'), 0.45);
      const crest = tip.clone().lerp(new THREE.Color('#F3FA9A'), 0.45);
      return {
        rootHex: `#${root.getHexString()}`,
        midHex: `#${mid.getHexString()}`,
        tipHex: `#${tip.getHexString()}`,
        crestHex: `#${crest.getHexString()}`,
        densityBias: 0.92,
      };
    }
  }
}

/**
 * Builds a smooth, continuously curved grass blade geometry with 5 vertical segments
 * (11 vertices, 9 triangles) so wind and natural arch bends flow in a seamless arc
 * with zero visible corners or segment kinks.
 */
export function createNearBladeGeometry(widthScale = 1.0): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const hw = 0.38 * widthScale;
  const segs = 7;

  const positions: number[] = [];
  const spinePositions: number[] = [];
  const widthVecs: number[] = [];
  const clusterRoots: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < segs; i++) {
    const t = i / segs;
    // Slender botanical grass blade: slender base sheath emerging from ground,
    // widening gently to parallel ribbon, then tapering gracefully to a pointed tip
    const baseTaper = THREE.MathUtils.lerp(0.36, 1.0, THREE.MathUtils.smoothstep(t, 0.0, 0.28));
    const tipTaper = Math.cos(THREE.MathUtils.smoothstep(t, 0.62, 1.0) * Math.PI * 0.5);
    const taper = baseTaper * tipTaper;
    const w = hw * taper;
    // C2-continuous natural cantilever baseline curve
    const z = 0.16 * (t * t * (1.4 - 0.4 * t));

    positions.push(-w, t, z, w, t, z);
    spinePositions.push(0, t, z, 0, t, z);
    widthVecs.push(-w, 0, 0, w, 0, 0);
    clusterRoots.push(0, 0, 0, 0);
    uvs.push(0.0, t, 1.0, t);
  }

  // Pointed blade tip at t = 1.0 (vertex index = segs * 2)
  const tipIndex = segs * 2;
  positions.push(0.0, 1.0, 0.16);
  spinePositions.push(0.0, 1.0, 0.16);
  widthVecs.push(0.0, 0.0, 0.0);
  clusterRoots.push(0.0, 0.0);
  uvs.push(0.5, 1.0);

  for (let i = 0; i < segs - 1; i++) {
    const r0 = i * 2;
    const r1 = (i + 1) * 2;
    indices.push(r0, r0 + 1, r1, r1, r0 + 1, r1 + 1);
  }
  const lastRow = (segs - 1) * 2;
  indices.push(lastRow, lastRow + 1, tipIndex);

  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute('aBladeSpine', new THREE.BufferAttribute(new Float32Array(spinePositions), 3));
  geo.setAttribute('aBladeWidthVec', new THREE.BufferAttribute(new Float32Array(widthVecs), 3));
  geo.setAttribute('aClusterRoot', new THREE.BufferAttribute(new Float32Array(clusterRoots), 2));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
  geo.setIndex(new THREE.BufferAttribute(new Uint16Array(indices), 1));
  return geo;
}

/**
 * Builds a fine multi-blade fanned micro-cluster geometry (2 slender blades for Dense, 3 slender blades for Ultra)
 * spread apart so Ultra creates a lush, ultra-fine carpet instead of thick chunky stalks.
 * Separates cluster root spread (world meters), height-scaled spine arch, and width-scaled lateral edge vectors
 * so yawed cluster sub-blades scale cleanly down to razor-thin needles without leaking width into Z.
 */
function createNearClusterBladeGeometry(
  bladesInCluster: 2 | 3,
  widthScale = 1.0
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const hw = 0.34 * widthScale;
  const segs = 5;

  const specs =
    bladesInCluster === 3
      ? [
          { ox: -0.022, oz: -0.012, yaw: -0.56, hMul: 0.92, wMul: 0.95, arch: 0.19 },
          { ox: 0.002, oz: 0.016, yaw: 0.10, hMul: 1.06, wMul: 1.0, arch: 0.15 },
          { ox: 0.023, oz: -0.010, yaw: 0.62, hMul: 0.88, wMul: 0.94, arch: 0.20 },
        ]
      : [
          { ox: -0.016, oz: -0.008, yaw: -0.40, hMul: 0.94, wMul: 0.98, arch: 0.18 },
          { ox: 0.016, oz: 0.010, yaw: 0.44, hMul: 1.04, wMul: 1.0, arch: 0.17 },
        ];

  const positions: number[] = [];
  const spinePositions: number[] = [];
  const widthVecs: number[] = [];
  const clusterRoots: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (const sp of specs) {
    const vStart = positions.length / 3;
    const cY = Math.cos(sp.yaw);
    const sY = Math.sin(sp.yaw);
    for (let i = 0; i < segs; i++) {
      const t = i / segs;
      const baseTaper = THREE.MathUtils.lerp(0.36, 1.0, THREE.MathUtils.smoothstep(t, 0.0, 0.28));
      const tipTaper = Math.cos(THREE.MathUtils.smoothstep(t, 0.62, 1.0) * Math.PI * 0.5);
      const taper = baseTaper * tipTaper;
      const w = hw * sp.wMul * taper;
      const localZ = sp.arch * (t * t * (1.4 - 0.4 * t));
      const py = t * sp.hMul;

      const spineX = localZ * sY;
      const spineZ = localZ * cY;
      const wx0 = -w * cY;
      const wz0 = w * sY;
      const wx1 = w * cY;
      const wz1 = -w * sY;

      positions.push(
        sp.ox + spineX + wx0,
        py,
        sp.oz + spineZ + wz0,
        sp.ox + spineX + wx1,
        py,
        sp.oz + spineZ + wz1
      );
      spinePositions.push(spineX, py, spineZ, spineX, py, spineZ);
      widthVecs.push(wx0, 0, wz0, wx1, 0, wz1);
      clusterRoots.push(sp.ox, sp.oz, sp.ox, sp.oz);
      uvs.push(0.0, t, 1.0, t);
    }
    const tipIndex = vStart + segs * 2;
    const tipSpineX = sp.arch * sY;
    const tipSpineZ = sp.arch * cY;
    positions.push(sp.ox + tipSpineX, sp.hMul, sp.oz + tipSpineZ);
    spinePositions.push(tipSpineX, sp.hMul, tipSpineZ);
    widthVecs.push(0, 0, 0);
    clusterRoots.push(sp.ox, sp.oz);
    uvs.push(0.5, 1.0);

    for (let i = 0; i < segs - 1; i++) {
      const r0 = vStart + i * 2;
      const r1 = (i + 1) * 2 + vStart;
      indices.push(r0, r0 + 1, r1, r1, r0 + 1, r1 + 1);
    }
    const lastRow = vStart + (segs - 1) * 2;
    indices.push(lastRow, lastRow + 1, tipIndex);
  }

  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute('aBladeSpine', new THREE.BufferAttribute(new Float32Array(spinePositions), 3));
  geo.setAttribute('aBladeWidthVec', new THREE.BufferAttribute(new Float32Array(widthVecs), 3));
  geo.setAttribute('aClusterRoot', new THREE.BufferAttribute(new Float32Array(clusterRoots), 2));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
  geo.setIndex(new THREE.BufferAttribute(new Uint16Array(indices), 1));
  return geo;
}

/**
 * Builds a 3-blade fanned grass tuft card (3 smooth vertical segments per sub-blade, zero alpha overdraw)
 * for the camera-facing far LOD tier, eliminating mid-blade corners while keeping 3x distant meadow density.
 */
function createFarTuftCardGeometry(widthScale = 1.0): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const hw = 0.38 * widthScale;
  const segs = 3;

  // 3 fanned sub-blades: left lean, tall center, right lean
  const specs: { baseOffX: number; leanX: number; heightScale: number; bladeW: number; archZ: number }[] = [
    { baseOffX: -0.024, leanX: -0.055, heightScale: 0.86, bladeW: hw * 0.84, archZ: 0.08 },
    { baseOffX: 0.0,    leanX: 0.0,    heightScale: 1.04, bladeW: hw * 0.92, archZ: 0.14 },
    { baseOffX: 0.024,  leanX: 0.055,  heightScale: 0.88, bladeW: hw * 0.84, archZ: 0.08 },
  ];

  const positions: number[] = [];
  const spinePositions: number[] = [];
  const widthVecs: number[] = [];
  const clusterRoots: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  specs.forEach((sp) => {
    const vStart = positions.length / 3;
    const h = sp.heightScale;

    for (let i = 0; i < segs; i++) {
      const t = i / segs;
      const smoothCurve = t * t * (1.4 - 0.4 * t);
      const baseTaper = THREE.MathUtils.lerp(0.40, 1.0, THREE.MathUtils.smoothstep(t, 0.0, 0.30));
      const tipTaper = Math.cos(THREE.MathUtils.smoothstep(t, 0.60, 1.0) * Math.PI * 0.5);
      const taper = baseTaper * tipTaper;
      const w = sp.bladeW * taper;
      const lean = sp.leanX * (0.35 * t + 0.65 * smoothCurve);
      const cy = h * t;
      const cz = sp.archZ * smoothCurve;

      positions.push(sp.baseOffX + lean - w, cy, cz, sp.baseOffX + lean + w, cy, cz);
      spinePositions.push(lean, cy, cz, lean, cy, cz);
      widthVecs.push(-w, 0, 0, w, 0, 0);
      clusterRoots.push(sp.baseOffX, 0, sp.baseOffX, 0);
      uvs.push(0.0, t, 1.0, t);
    }

    const tipIndex = vStart + segs * 2;
    positions.push(sp.baseOffX + sp.leanX, h, sp.archZ);
    spinePositions.push(sp.leanX, h, sp.archZ);
    widthVecs.push(0, 0, 0);
    clusterRoots.push(sp.baseOffX, 0);
    uvs.push(0.5, 1.0);

    for (let i = 0; i < segs - 1; i++) {
      const r0 = vStart + i * 2;
      const r1 = vStart + (i + 1) * 2;
      indices.push(r0, r0 + 1, r1, r1, r0 + 1, r1 + 1);
    }
    const lastRow = vStart + (segs - 1) * 2;
    indices.push(lastRow, lastRow + 1, tipIndex);
  });

  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute('aBladeSpine', new THREE.BufferAttribute(new Float32Array(spinePositions), 3));
  geo.setAttribute('aBladeWidthVec', new THREE.BufferAttribute(new Float32Array(widthVecs), 3));
  geo.setAttribute('aClusterRoot', new THREE.BufferAttribute(new Float32Array(clusterRoots), 2));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
  geo.setIndex(new THREE.BufferAttribute(new Uint16Array(indices), 1));
  return geo;
}

/**
 * Generates integer cell offsets (dx, dz) inside a single spatial grass tile
 * ([0..cellsPerSide-1] x [0..cellsPerSide-1]), plus a per-blade sub-index.
 */
function buildChunkInstancedGeometry(
  baseBlade: THREE.BufferGeometry,
  cellsPerSide: number,
  bladesPerCell: number,
  chunkSize: number
): { geometry: THREE.InstancedBufferGeometry; instanceCount: number } {
  const totalInstances = cellsPerSide * cellsPerSide * bladesPerCell;
  const offsets = new Float32Array(totalInstances * 2);
  const subIndices = new Float32Array(totalInstances);

  let o = 0;
  let s = 0;
  for (let dz = 0; dz < cellsPerSide; dz++) {
    for (let dx = 0; dx < cellsPerSide; dx++) {
      for (let b = 0; b < bladesPerCell; b++) {
        offsets[o++] = dx;
        offsets[o++] = dz;
        subIndices[s++] = b;
      }
    }
  }

  const instGeo = new THREE.InstancedBufferGeometry();
  instGeo.index = baseBlade.index;
  instGeo.attributes.position = baseBlade.attributes.position;
  instGeo.attributes.aBladeSpine = baseBlade.attributes.aBladeSpine;
  instGeo.attributes.aBladeWidthVec = baseBlade.attributes.aBladeWidthVec;
  instGeo.attributes.aClusterRoot = baseBlade.attributes.aClusterRoot;
  instGeo.attributes.uv = baseBlade.attributes.uv;
  instGeo.setAttribute('aCellOffset', new THREE.InstancedBufferAttribute(offsets, 2));
  instGeo.setAttribute('aBladeSub', new THREE.InstancedBufferAttribute(subIndices, 1));
  instGeo.instanceCount = totalInstances;

  const half = chunkSize * 0.5;
  instGeo.boundingSphere = new THREE.Sphere(
    new THREE.Vector3(half, 0, half),
    chunkSize * 0.95
  );

  return { geometry: instGeo, instanceCount: totalInstances };
}

export interface GrassWorldMapMaskContext {
  worldMap?: WorldMapData;
  activeRegionCode?: number;
  activeRegionOrigin?: [number, number];
}

/**
 * Packs terrain height (R), feathered grass mask (G), surface slope normal (B=nx, A=nz),
 * AND ground paint tint color map (`groundColorData`, RGBA8) for terrain-matched meadow coloring.
 */
function populateTerrainAndColorTextures(
  terrain: TerrainData,
  texData: Float32Array,
  groundColorData: Uint8Array,
  densityBias: number,
  biomeGroundHex: string,
  biomeDetailHex: string,
  bounds?: { minRow: number; maxRow: number; minCol: number; maxCol: number },
  worldMapCtx?: GrassWorldMapMaskContext,
  excludeRects?: GrassExclusionRect[]
): void {
  const size = terrain.size;
  const width = size + 1;
  const worldRadius = getTerrainRadius(terrain);
  const step = (2 * worldRadius) / size;
  const waterLevel = IslandTerrain.waterLevel;
  const caves = terrain.caves ?? [];
  const hasMainCave = terrainHasMainMountainCave(terrain);

  const rStart = bounds ? Math.max(0, bounds.minRow) : 0;
  const rEnd = bounds ? Math.min(size, bounds.maxRow) : size;
  const cStart = bounds ? Math.max(0, bounds.minCol) : 0;
  const cEnd = bounds ? Math.min(size, bounds.maxCol) : size;

  const k = [1, 2, 1];

  // Ground layer tint colors (matches terrain shader palette for seamless blade root integration)
  const cGrass = new THREE.Color(biomeGroundHex).lerp(new THREE.Color('#7AC44E'), 0.25);
  const cMoss = new THREE.Color(biomeDetailHex).lerp(new THREE.Color('#4A7C3A'), 0.45);
  const cSand = new THREE.Color('#DFCA8B');
  const cRock = new THREE.Color('#7D848B');
  const cSnow = new THREE.Color('#E8F3F6');
  const cCobble = new THREE.Color('#9A9589');
  const cDirt = new THREE.Color('#9C784E');
  const cLeaves = new THREE.Color('#7B4E2D');
  const cClumpyDirt = new THREE.Color('#4E3724');
  const cTallGrassPatch = new THREE.Color(terrain.tallGrassPatchColor ?? '#76BD44');

  const hGridRStart = Math.max(0, rStart - 1);
  const hGridREnd = Math.min(size, rEnd + 1);
  const hGridCStart = Math.max(0, cStart - 1);
  const hGridCEnd = Math.min(size, cEnd + 1);
  const hGridCols = hGridCEnd - hGridCStart + 1;
  const hGridRows = hGridREnd - hGridRStart + 1;
  const heightCache = new Float32Array(hGridRows * hGridCols);

  for (let r = hGridRStart; r <= hGridREnd; r++) {
    const wz = -worldRadius + r * step;
    const rowOff = (r - hGridRStart) * hGridCols;
    for (let c = hGridCStart; c <= hGridCEnd; c++) {
      const wx = -worldRadius + c * step;
      heightCache[rowOff + (c - hGridCStart)] = sampleTerrainHeight(terrain, wx, wz);
    }
  }

  const getCachedHeight = (r: number, c: number, wx: number, wz: number): number => {
    if (r >= hGridRStart && r <= hGridREnd && c >= hGridCStart && c <= hGridCEnd) {
      return heightCache[(r - hGridRStart) * hGridCols + (c - hGridCStart)];
    }
    return sampleTerrainHeight(terrain, wx, wz);
  };

  const compiledExcludeRects =
    excludeRects && excludeRects.length > 0
      ? excludeRects.map((er) => ({
          x: er.x,
          z: er.z,
          hw: er.hw,
          hd: er.hd,
          cos: Math.cos(er.yaw),
          sin: Math.sin(er.yaw),
          maxR: Math.hypot(er.hw, er.hd) + 0.25,
        }))
      : null;

  for (let row = rStart; row <= rEnd; row++) {
    const wz = -worldRadius + row * step;
    for (let col = cStart; col <= cEnd; col++) {
      const wx = -worldRadius + col * step;
      const idx = row * width + col;
      const h = getCachedHeight(row, col, wx, wz);

      const hL = col > 0 ? getCachedHeight(row, col - 1, wx - step, wz) : sampleTerrainHeight(terrain, wx - step, wz);
      const hR = col < size ? getCachedHeight(row, col + 1, wx + step, wz) : sampleTerrainHeight(terrain, wx + step, wz);
      const hD = row > 0 ? getCachedHeight(row - 1, col, wx, wz - step) : sampleTerrainHeight(terrain, wx, wz - step);
      const hU = row < size ? getCachedHeight(row + 1, col, wx, wz + step) : sampleTerrainHeight(terrain, wx, wz + step);
      let nx = hL - hR;
      let ny = 2.0 * step;
      let nz = hD - hU;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;

      let grassW = 0;
      let tallW = 0;
      let totalW = 0;
      let colR = 0;
      let colG = 0;
      let colB = 0;
      let roadW = 0;

      const isFloatingIsland =
        worldRadius >= 580 &&
        Boolean(terrain.freeformWorld) &&
        ((terrain.waterBodies?.length ?? 0) > 0 || (terrain.caves?.length ?? 0) > 0);
      const dSwamp = isFloatingIsland
        ? Math.hypot((wx + 372) / 168, (wz - 226) / 182)
        : 999;
      const swampZoneW = isFloatingIsland
        ? 1.0 - THREE.MathUtils.smoothstep(dSwamp, 0.56, 1.02)
        : 0.0;
      const cDeadMarsh = new THREE.Color('#8E7542');

      for (let dr = -1; dr <= 1; dr++) {
        const nr = Math.max(0, Math.min(size, row + dr));
        const wy = k[dr + 1];
        const rowOff = nr * width;
        for (let dc = -1; dc <= 1; dc++) {
          const nc = Math.max(0, Math.min(size, col + dc));
          const wt = wy * k[dc + 1];
          const layer = terrain.layers[rowOff + nc] ?? 0;
          let contrib = layer === 0 ? 1.0 : layer === 4 ? 0.92 : layer === 9 ? 1.0 : 0.0;
          if (swampZoneW > 0.02 && (layer === 8 || layer === 6 || layer === 4 || layer === 0)) {
            contrib = Math.max(contrib, 0.94 * swampZoneW);
          }
          grassW += contrib * wt;
          if (layer === 9) tallW += wt;
          if ((layer === 6 || layer === 8) && swampZoneW < 0.35) roadW += wt;
          totalW += wt;

          const baseLc =
            layer === 1
              ? cSand
              : layer === 2
              ? cRock
              : layer === 3
              ? cSnow
              : layer === 4
              ? cMoss
              : layer === 5
              ? cCobble
              : layer === 6
              ? cDirt
              : layer === 7
              ? cLeaves
              : layer === 8
              ? cClumpyDirt
              : layer === 9
              ? cTallGrassPatch
              : cGrass;
          const lc = swampZoneW > 0.02 ? baseLc.clone().lerp(cDeadMarsh, swampZoneW * 0.78) : baseLc;
          colR += lc.r * wt;
          colG += lc.g * wt;
          colB += lc.b * wt;
        }
      }

      const centerLayer = terrain.layers[row * width + col] ?? 0;
      const isCenterRoad = (centerLayer === 6 || centerLayer === 8 || centerLayer === 5) && swampZoneW < 0.35;
      // Stand grass tufts along the road edge: detect grass/shoulder cells bordering road dirt within 1..2 grid cells
      let roadEdgeTuft = 0;
      if (!isCenterRoad && (centerLayer === 0 || centerLayer === 4 || centerLayer === 9 || grassW > 0.08)) {
        const directRoadFrac = totalW > 0 ? roadW / totalW : 0;
        let outerRoadHits = 0;
        for (let dr = -2; dr <= 2; dr++) {
          const nr = Math.max(0, Math.min(size, row + dr));
          const rowOff = nr * width;
          for (let dc = -2; dc <= 2; dc++) {
            if (Math.abs(dr) <= 1 && Math.abs(dc) <= 1) continue;
            const nc = Math.max(0, Math.min(size, col + dc));
            const l = terrain.layers[rowOff + nc] ?? 0;
            if (l === 6 || l === 8) outerRoadHits++;
          }
        }
        if (directRoadFrac > 0.02 || outerRoadHits > 0) {
          roadEdgeTuft = Math.min(1.0, directRoadFrac * 2.2 + (outerRoadHits / 16) * 0.85);
        }
      }

      let mask = totalW > 0 ? grassW / totalW : 0;
      if (roadEdgeTuft > 0.05) {
        // Stand crisp grass tufts right along the raised road shoulder verge
        mask = Math.max(mask, Math.min(0.96, 0.58 + roadEdgeTuft * 0.42));
      }
      const tallFrac = Math.max(totalW > 0 ? tallW / totalW : 0, roadEdgeTuft * 0.9, swampZoneW * 0.45);
      const invW = totalW > 0 ? 1 / totalW : 1;

      const waterMin = THREE.MathUtils.lerp(waterLevel + 0.18, waterLevel - 0.12, swampZoneW);
      const waterMax = THREE.MathUtils.lerp(waterLevel + 0.88, waterLevel + 0.18, swampZoneW);
      const aboveWater = THREE.MathUtils.smoothstep(h, waterMin, waterMax);
      mask *= aboveWater;

      // Suppress grass above alpine timberline so snowy granite peaks stay crisp & bare
      const belowTimberline = 1.0 - THREE.MathUtils.smoothstep(h, 25.5, 35.5);
      mask *= belowTimberline;

      const flatEnough = THREE.MathUtils.smoothstep(ny, 0.68, 0.88);
      mask *= flatEnough;

      if (mask > 0.01 && caves.length > 0) {
        for (let ci = 0; ci < caves.length; ci++) {
          const c = caves[ci];
          const caveRadius = 4.2 * (c.scale || 1);
          const cd = Math.hypot(wx - c.x, wz - c.z);
          if (cd < caveRadius * 1.35) {
            mask *= THREE.MathUtils.smoothstep(cd, caveRadius * 0.82, caveRadius * 1.35);
          }
        }
        if (mask > 0.01 && isInsideCarvedCave(terrain, wx, wz, 0.35).inside) {
          mask = 0;
        }
      }

      // Exclude 3D grass inside the multi-room MountainCave or walk-in building/bridge footprints
      if (mask > 0.01 && hasMainCave && isInsideMountainCave(wx, wz)) {
        mask = 0;
      }
      if (mask > 0.01 && compiledExcludeRects) {
        for (let ri = 0; ri < compiledExcludeRects.length; ri++) {
          const er = compiledExcludeRects[ri];
          const dxE = wx - er.x;
          if (dxE > er.maxR || dxE < -er.maxR) continue;
          const dzE = wz - er.z;
          if (dzE > er.maxR || dzE < -er.maxR) continue;
          const lxE = dxE * er.cos - dzE * er.sin;
          const lzE = dxE * er.sin + dzE * er.cos;
          if (Math.abs(lxE) <= er.hw && Math.abs(lzE) <= er.hd) {
            mask = 0;
            break;
          }
        }
      }

      const edgeDist = Math.max(Math.abs(wx), Math.abs(wz));
      const insideIsland = 1.0 - THREE.MathUtils.smoothstep(edgeDist, worldRadius - 6.0, worldRadius - 1.2);
      mask *= insideIsland * densityBias;

      if (worldMapCtx?.worldMap && worldMapCtx.activeRegionCode && worldMapCtx.activeRegionCode > 0) {
        const ox = worldMapCtx.activeRegionOrigin?.[0] ?? 0;
        const oz = worldMapCtx.activeRegionOrigin?.[1] ?? 0;
        const wm = sampleWorldMapAtWorld(worldMapCtx.worldMap, ox + wx, oz + wz);
        if (wm.land === 1 && wm.regionCode !== worldMapCtx.activeRegionCode) {
          mask = 0;
        }
      }

      // Pack [0..1] normal density + up to +0.8 tall-grass patch boost when tallFrac > 0
      const packedMask =
        mask > 0.05 && tallFrac > 0.05
          ? THREE.MathUtils.clamp(mask, 0, 1) + tallFrac * 0.8
          : THREE.MathUtils.clamp(mask, 0, 1);

      const o = idx * 4;
      texData[o] = h;
      texData[o + 1] = packedMask;
      texData[o + 2] = nx * 0.5 + 0.5;
      texData[o + 3] = nz * 0.5 + 0.5;

      // Subtle warm/dry organic 2D noise baked into the ground color map (no axial sine stripes)
      const gHash = (gx: number, gz: number) => {
        const px = (gx + 17.31) * 127.1;
        const py = (gz + 43.87) * 311.7;
        const s = Math.sin(px + py) * 43758.5453123;
        return s - Math.floor(s);
      };
      const gValNoise = (nx: number, nz: number) => {
        const ix = Math.floor(nx);
        const iz = Math.floor(nz);
        const fx = nx - ix;
        const fz = nz - iz;
        const ux = fx * fx * (3 - 2 * fx);
        const uz = fz * fz * (3 - 2 * fz);
        const a = gHash(ix, iz);
        const b = gHash(ix + 1, iz);
        const c = gHash(ix, iz + 1);
        const d = gHash(ix + 1, iz + 1);
        return (a + (b - a) * ux) * (1 - uz) + (c + (d - c) * ux) * uz;
      };
      const patchDry = gValNoise(wx * 0.045, wz * 0.045) * 0.65 + gValNoise(wx * 0.11 + 5.7, wz * 0.11 - 3.2) * 0.35;
      const rFin = THREE.MathUtils.clamp(colR * invW + patchDry * 0.06, 0, 1);
      const gFin = THREE.MathUtils.clamp(colG * invW + (1 - patchDry) * 0.04, 0, 1);
      const bFin = THREE.MathUtils.clamp(colB * invW, 0, 1);

      groundColorData[o] = Math.round(rFin * 255);
      groundColorData[o + 1] = Math.round(gFin * 255);
      groundColorData[o + 2] = Math.round(bFin * 255);
      groundColorData[o + 3] = 255;
    }
  }
}

/**
 * Populates per-cell painted Grass Preset style textures so multiple painted grass strips
 * (Lawn, Wildflower Meadow, Forest Floor, Golden Prairie, Clover Glade, Marsh & Reeds, Scratch)
 * keep their own distinct height, density, blade width, clumpiness, and base/tip colors simultaneously!
 *
 * presetStyleData RGBA8: R = height/1.8, G = coverage/2.6, B = clumpiness, A = 255 if painted preset else 0
 * presetColorData RGBA8: RGB = sunlit tip color, A = bladeWidth/0.08
 * groundColorData RGB (when A=255): base grass color for that painted preset
 */
function populatePresetStyleTextures(
  terrain: TerrainData,
  rootCfg: GrassFieldConfig,
  presetStyleData: Uint8Array,
  presetColorData: Uint8Array,
  groundColorData: Uint8Array,
  bounds?: { minRow: number; maxRow: number; minCol: number; maxCol: number }
): void {
  const size = terrain.size;
  const width = size + 1;
  const rStart = bounds ? Math.max(0, bounds.minRow) : 0;
  const rEnd = bounds ? Math.min(size, bounds.maxRow) : size;
  const cStart = bounds ? Math.max(0, bounds.minCol) : 0;
  const cEnd = bounds ? Math.min(size, bounds.maxCol) : size;

  const packEntry = (cfg: GrassFieldConfig) => {
    const nf = resolveNormalGrassDensityFactor(cfg);
    const prim = new THREE.Color(cfg.primaryColor ?? '#48A042');
    const sec = new THREE.Color(cfg.secondaryColor ?? '#8CD252');
    return {
      hByte: Math.round(THREE.MathUtils.clamp((cfg.bladeHeight ?? 0.22) / 1.8, 0.03, 1.0) * 255),
      covByte: Math.round(THREE.MathUtils.clamp(((cfg.grassCoverage ?? 1.8) * nf) / 2.6, 0.0, 1.0) * 255),
      clumpByte: Math.round(THREE.MathUtils.clamp(cfg.tuftClumpiness ?? 0.2, 0.0, 1.0) * 255),
      wByte: Math.round(THREE.MathUtils.clamp((cfg.bladeWidth ?? 0.028) / 0.14, 0.001, 1.0) * 255),
      pr: Math.round(prim.r * 255),
      pg: Math.round(prim.g * 255),
      pb: Math.round(prim.b * 255),
      sr: Math.round(sec.r * 255),
      sg: Math.round(sec.g * 255),
      sb: Math.round(sec.b * 255),
    };
  };

  const fallbackEntry = packEntry(rootCfg);
  const entryCache = new Map<number, ReturnType<typeof packEntry>>();
  entryCache.set(0, fallbackEntry);
  for (let code = 1; code <= 7; code++) {
    const pid = grassPresetCodeToId(code);
    entryCache.set(
      code,
      pid ? packEntry(resolveEffectiveGrassPresetConfig(pid, rootCfg)) : fallbackEntry
    );
  }
  const getEntryForCode = (code: number) => {
    const existing = entryCache.get(code);
    if (existing) return existing;
    const built = packEntry(resolveGrassZoneConfig(code, rootCfg));
    entryCache.set(code, built);
    return built;
  };

  const presetGrid = terrain.grassPresetGrid;
  const hasGrid = Boolean(presetGrid && presetGrid.length === width * width);
  const selectGrassArr = terrain.selectedGrassMask;
  const hasSelectGrass = Boolean(selectGrassArr && selectGrassArr.length === width * width);

  for (let row = rStart; row <= rEnd; row++) {
    const rowOff = row * width;
    for (let col = cStart; col <= cEnd; col++) {
      const idx = rowOff + col;
      const o = idx * 4;
      const code = hasGrid ? (presetGrid![idx] ?? 0) : 0;
      const selW = hasSelectGrass ? THREE.MathUtils.clamp(selectGrassArr![idx] ?? 0, 0, 1) : 0;

      if (code >= 1) {
        const e = getEntryForCode(code);
        presetStyleData[o] = e.hByte;
        presetStyleData[o + 1] = e.covByte;
        presetStyleData[o + 2] = e.clumpByte;
        presetStyleData[o + 3] = 255;
        presetColorData[o] = e.sr;
        presetColorData[o + 1] = e.sg;
        presetColorData[o + 2] = e.sb;
        presetColorData[o + 3] = e.wByte;
        groundColorData[o] = e.pr;
        groundColorData[o + 1] = e.pg;
        groundColorData[o + 2] = e.pb;
      } else {
        // Fill RGB with active fallback so bilinear border blending never fades to black or 0-height
        presetStyleData[o] = fallbackEntry.hByte;
        presetStyleData[o + 1] = fallbackEntry.covByte;
        presetStyleData[o + 2] = fallbackEntry.clumpByte;
        presetStyleData[o + 3] = selW > 0.12 ? 255 : 0;
        presetColorData[o] = fallbackEntry.sr;
        presetColorData[o + 1] = fallbackEntry.sg;
        presetColorData[o + 2] = fallbackEntry.sb;
        presetColorData[o + 3] = fallbackEntry.wByte;
      }

      if (selW > 0.12) {
        const t = THREE.MathUtils.smoothstep(selW, 0.12, 0.72) * 0.86;
        groundColorData[o] = Math.round(THREE.MathUtils.lerp(groundColorData[o], 216, t));
        groundColorData[o + 1] = Math.round(THREE.MathUtils.lerp(groundColorData[o + 1], 74, t));
        groundColorData[o + 2] = Math.round(THREE.MathUtils.lerp(groundColorData[o + 2], 12, t));
        presetColorData[o] = Math.round(THREE.MathUtils.lerp(presetColorData[o], 255, t));
        presetColorData[o + 1] = Math.round(THREE.MathUtils.lerp(presetColorData[o + 1], 148, t));
        presetColorData[o + 2] = Math.round(THREE.MathUtils.lerp(presetColorData[o + 2], 38, t));
      }
    }
  }
}

function packTerrainHalfFloat(
  floatData: Float32Array,
  halfData: Uint16Array,
  texSize: number,
  bounds?: { minRow: number; maxRow: number; minCol: number; maxCol: number }
): void {
  const maxIdx = texSize - 1;
  const rStart = bounds ? Math.max(0, bounds.minRow) : 0;
  const rEnd = bounds ? Math.min(maxIdx, bounds.maxRow) : maxIdx;
  const cStart = bounds ? Math.max(0, bounds.minCol) : 0;
  const cEnd = bounds ? Math.min(maxIdx, bounds.maxCol) : maxIdx;
  const toHalf = THREE.DataUtils.toHalfFloat;
  for (let row = rStart; row <= rEnd; row++) {
    const rowOff = row * texSize;
    for (let col = cStart; col <= cEnd; col++) {
      const o = (rowOff + col) * 4;
      halfData[o] = toHalf(floatData[o]);
      halfData[o + 1] = toHalf(floatData[o + 1]);
      halfData[o + 2] = toHalf(floatData[o + 2]);
      halfData[o + 3] = toHalf(floatData[o + 3]);
    }
  }
}

interface GrassMaterialBundle {
  material: MeshBasicNodeMaterial;
  uniforms: {
    uLodInnerStart: { value: number };
    uLodInnerEnd: { value: number };
    uLodOuterStart: { value: number };
    uLodOuterEnd: { value: number };
    uBladeHeight: { value: number };
    uBladeWidth: { value: number };
    uWindWaveStrength: { value: number };
    uTipGlow: { value: number };
    uPrimaryCol: { value: THREE.Color };
    uSecondaryCol: { value: THREE.Color };
    uUseCustomDualTone: { value: number };
    uMixNoiseScale: { value: number };
    uCarexMix: { value: number };
    uTuftClumpiness: { value: number };
    uGrassCoverage: { value: number };
    uCameraPos: { value: THREE.Vector3 };
    uTime: { value: number };
    uWindStrength: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uSunIntensity: { value: number };
    uSkyColor: { value: THREE.Color };
    uGroundHemiColor: { value: THREE.Color };
    uHemiIntensity: { value: number };
    uFogColor: { value: THREE.Color };
    uFogDensity: { value: number };
    uFogNear: { value: number };
    uFogFar: { value: number };
    uFogMode: { value: number };
    uHeightFogDensity: { value: number };
    uHeightFogLevel: { value: number };
    uSunInscatterColor: { value: THREE.Color };
    uSunInscatterStrength: { value: number };
    uShadowCoolColor: { value: THREE.Color };
    uShadowLiftStrength: { value: number };
    uRimStrength: { value: number };
    uHeroActive: { value: number };
    uHeroPos: { value: THREE.Vector3 };
  };
}

const gHash21Tsl = Fn(([pIn]: [any]) => {
  const pv = vec2(pIn).add(vec2(17.317, 43.873));
  const p3 = vec3(fract(vec3(pv.x, pv.y, pv.x).mul(vec3(0.10313, 0.10307, 0.09731)))).toVar();
  p3.addAssign(dot(p3, vec3(p3.y, p3.z, p3.x).add(33.337)));
  return fract(p3.x.add(p3.y).mul(p3.z));
});

const gHash22Tsl = Fn(([p]: [any]) => {
  const pv = vec2(p).add(vec2(31.73, 19.41));
  const p3 = vec3(fract(vec3(pv.x, pv.y, pv.x).mul(vec3(0.1031, 0.103, 0.0973)))).toVar();
  p3.addAssign(dot(p3, vec3(p3.y, p3.z, p3.x).add(33.33)));
  return fract(vec2(p3.x.add(p3.y), p3.y.add(p3.z)).mul(vec2(p3.z, p3.y)));
});

const gNoise2DTsl = Fn(([p]: [any]) => {
  const i = floor(p);
  const fRaw = fract(p);
  const f = fRaw.mul(fRaw).mul(vec2(3.0).sub(fRaw.mul(2.0)));
  const a = gHash21Tsl(i);
  const b = gHash21Tsl(i.add(vec2(1.0, 0.0)));
  const c = gHash21Tsl(i.add(vec2(0.0, 1.0)));
  const d = gHash21Tsl(i.add(vec2(1.0, 1.0)));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
});

function createGrassNodeMaterial(opts: {
  terrainTex: THREE.DataTexture;
  groundColorTex: THREE.DataTexture;
  presetStyleTex: THREE.DataTexture;
  presetColorTex: THREE.DataTexture;
  trailTex: THREE.DataTexture;
  climateTex: THREE.DataTexture;
  terrainTexSize: number;
  trailTexSize: number;
  worldRadius: number;
  cellSpacing: number;
  isFarTuft: boolean;
  innerStart: number;
  innerEnd: number;
  outerStart: number;
  outerEnd: number;
  bladeHeight: number;
  bladeWidth: number;
  windWaveStrength: number;
  tipGlow: number;
  celMode: boolean;
  rootHex: string;
  midHex: string;
  tipHex: string;
  crestHex: string;
  primaryColorHex?: string;
  secondaryColorHex?: string;
  useCustomDualTone?: boolean;
  mixNoiseScale?: number;
  carexMix?: number;
  tuftClumpiness?: number;
  grassCoverage?: number;
}): GrassMaterialBundle {
  const safeOuterEnd = Math.max(opts.outerEnd, opts.outerStart + 0.01);
  const hasInnerFade = opts.innerEnd > opts.innerStart + 0.001 && opts.innerStart > 0.0;

  const uTerrainTexSize = float(opts.terrainTexSize);
  const uTrailTexSize = float(opts.trailTexSize);
  const uWorldRadius = float(opts.worldRadius);
  const uCellSpacing = float(opts.cellSpacing);
  const uLodInnerStart = uniform(opts.innerStart);
  const uLodInnerEnd = uniform(Math.max(opts.innerEnd, opts.innerStart + 0.01));
  const uLodOuterStart = uniform(opts.outerStart);
  const uLodOuterEnd = uniform(safeOuterEnd);
  const uBladeHeight = uniform(opts.bladeHeight);
  const uBladeWidth = uniform(opts.bladeWidth);
  const uWindWaveStrength = uniform(opts.windWaveStrength);
  const uTipGlow = uniform(opts.tipGlow);
  const uPrimaryCol = uniform(new THREE.Color(opts.primaryColorHex ?? opts.midHex));
  const uSecondaryCol = uniform(new THREE.Color(opts.secondaryColorHex ?? opts.tipHex));
  const uUseCustomDualTone = uniform(opts.useCustomDualTone ? 1.0 : 0.0);
  const uMixNoiseScale = uniform(opts.mixNoiseScale ?? 1.0);
  const uCarexMix = uniform(opts.carexMix ?? 0.32);
  const uTuftClumpiness = uniform(opts.tuftClumpiness ?? 0.45);
  const uGrassCoverage = uniform(opts.grassCoverage ?? 1.0);

  const toColorVec3 = (hex: string) => {
    const c = new THREE.Color(hex);
    return vec3(c.r, c.g, c.b);
  };
  const uRootColor = toColorVec3(opts.rootHex);
  const uMidColor = toColorVec3(opts.midHex);
  const uTipColor = toColorVec3(opts.tipHex);
  const uCrestColor = toColorVec3(opts.crestHex);

  const uCameraPos = uniform(new THREE.Vector3(0, 12, 30));
  const uTime = uniform(0);
  const uWindStrength = uniform(0.45);
  const uSunDir = uniform(new THREE.Vector3(0.4, 0.75, 0.5).normalize());
  const uSunColor = uniform(new THREE.Color('#FFF5E0'));
  const uSunIntensity = uniform(1.5);
  const uSkyColor = uniform(new THREE.Color('#B8E4FF'));
  const uGroundHemiColor = uniform(new THREE.Color('#5F7844'));
  const uHemiIntensity = uniform(0.75);
  const uFogColor = uniform(new THREE.Color('#B9DCFA'));
  const uFogDensity = uniform(0.0022);
  const uFogNear = uniform(50);
  const uFogFar = uniform(220);
  const uFogMode = uniform(2.0);
  const uHeightFogDensity = uniform(0.0);
  const uHeightFogLevel = uniform(1.8);
  const uSunInscatterColor = uniform(new THREE.Color('#FFD29D'));
  const uSunInscatterStrength = uniform(0.32);
  const uShadowCoolColor = uniform(new THREE.Color('#34528A'));
  const uShadowLiftStrength = uniform(0.14);
  const uRimStrength = uniform(0.14);
  const uHeroActive = uniform(0.0);
  const uHeroPos = uniform(new THREE.Vector3(0, -999, 0));

  // Pack all per-blade & per-cell attributes into 7 inter-stage varyings (<= 16 WebGPU limit with DoubleSide + MRT)
  const vBladeMeta = varying(vec4()); // x: hT, y: side, z: waveCrest, w: colorVar
  const vFieldMeta = varying(vec4()); // x: meadowVar, y: dualBlend, z: cloudShade, w: swampDeadMask
  const vGroundMeta = varying(vec4()); // xyz: groundTint, w: hasPreset
  const vPresetTipTnX = varying(vec4()); // xyz: presetTipTint, w: terrainNormal.x
  const vClimateTnZ = varying(vec4()); // xyz: climateTint, w: terrainNormal.z
  const vWorldPos = varying(vec3());
  const vBladeNormal = varying(vec3());

  const mat = new MeshBasicNodeMaterial({
    side: THREE.DoubleSide,
    toneMapped: true,
    fog: false,
  });

  mat.vertexNode = Fn(() => {
    const aCellOffset = attribute('aCellOffset', 'vec2');
    const aBladeSub = attribute('aBladeSub', 'float');

    const chunkOrigin = modelWorldMatrix.mul(vec4(0, 0, 0, 1)).xyz;
    const chunkOriginXZ = vec2(chunkOrigin.x, chunkOrigin.z);
    const baseCell = floor(chunkOriginXZ.div(uCellSpacing).add(0.5)).add(aCellOffset);

    // Golden-angle phyllotaxis spiral per sub-blade index to cleanly distribute blades in 2D
    const goldenAngle = aBladeSub.mul(2.3999632);
    const subRadius = sqrt(aBladeSub.add(0.5).div(float(5.0)));
    const phyllotaxis = vec2(cos(goldenAngle), sin(goldenAngle)).mul(subRadius).mul(0.48);

    // High-entropy per-blade non-repeating hash seed & jitter
    const hashSeed = baseCell.add(vec2(aBladeSub.mul(47.23).add(13.1), aBladeSub.mul(83.67).add(29.7)));
    const jitter = gHash22Tsl(hashSeed).sub(0.5);

    // Continuous smooth multi-frequency organic domain warp across space (completely seamless across cell borders)
    const warpAngle = gNoise2DTsl(baseCell.mul(0.16).add(vec2(17.4, 43.1))).mul(6.2831853);
    const warpMag = gNoise2DTsl(baseCell.mul(0.12).add(vec2(81.9, 29.5))).mul(0.52);
    const domainWarp = vec2(cos(warpAngle), sin(warpAngle)).mul(warpMag);

    const bladeCellOffset = phyllotaxis.add(jitter.mul(0.76)).add(domainWarp);
    const rawWorldXZ = baseCell.add(0.5).add(bladeCellOffset).mul(uCellSpacing);
    const clipPos = vec4(2.0, 2.0, 2.0, 1.0).toVar();

    // Early bounds & LOD range rejection BEFORE any clumping, noise, or texture fetches
    const insideWorld = abs(rawWorldXZ.x)
      .lessThanEqual(uWorldRadius.sub(1.5))
      .and(abs(rawWorldXZ.y).lessThanEqual(uWorldRadius.sub(1.5)));
    const rawDistXZ = length(rawWorldXZ.sub(vec2(uCameraPos.x, uCameraPos.z)));
    const insideLodRange =
      opts.innerStart > 0.0
        ? rawDistXZ.lessThanEqual(uLodOuterEnd.add(2.0)).and(rawDistXZ.greaterThanEqual(max(float(0.0), uLodInnerStart.sub(2.0))))
        : rawDistXZ.lessThanEqual(uLodOuterEnd.add(2.0));

    If(insideWorld.and(insideLodRange), () => {
      // Continuous organic wind-drift flow without discrete grid cells or rectilinear alleys
      const flowAngle = gNoise2DTsl(rawWorldXZ.mul(0.32).add(vec2(5.2, 11.8))).mul(6.2831853);
      const flowMag = gNoise2DTsl(rawWorldXZ.mul(0.55).add(vec2(31.4, 9.6)))
        .mul(clamp(uTuftClumpiness, 0.0, 1.0))
        .mul(0.22);
      const worldXZ = rawWorldXZ.add(vec2(cos(flowAngle), sin(flowAngle)).mul(flowMag));
      const distXZ = length(worldXZ.sub(vec2(uCameraPos.x, uCameraPos.z)));

      const worldNormUv = clamp(
        worldXZ.add(vec2(uWorldRadius, uWorldRadius)).div(uWorldRadius.mul(2.0)),
        0.0,
        1.0
      );
      // Single-tap hardware bilinear lookup on HalfFloat terrain + GroundColor DataTextures
      const tUv = worldNormUv
        .mul(uTerrainTexSize.sub(1.0))
        .add(0.5)
        .div(uTerrainTexSize);
      const tData = texture(opts.terrainTex, tUv);
      const presetStyle = texture(opts.presetStyleTex, tUv);
      const presetCol = texture(opts.presetColorTex, tUv);
      const hasPreset = clamp(float(presetStyle.a), 0.0, 1.0);
      const effCoverage = mix(uGrassCoverage, float(presetStyle.g).mul(2.6), hasPreset);
      const effBladeHeight = mix(uBladeHeight, float(presetStyle.r).mul(1.8), hasPreset);
      const effBladeWidth = mix(uBladeWidth, float(presetCol.a).mul(0.14), hasPreset);
      const effClump = mix(uTuftClumpiness, float(presetStyle.b), hasPreset);

      const terrainY = float(tData.r);
      const grassMask = float(tData.g);

      If(grassMask.mul(effCoverage).greaterThanEqual(0.02), () => {
        const densityRnd = float(gHash21Tsl(hashSeed.add(vec2(17.3, 5.9))));
        // Single shared organic meadow noise drives density drift, LOD breakup, height variation & species patches
        const meadowNoise = gNoise2DTsl(worldXZ.mul(0.09).add(vec2(3.1, 8.7)));
        const baseNaturalDensity = mix(0.95, 1.0, smoothstep(0.1, 0.78, meadowNoise));
        const covBoost = clamp(effCoverage, 0.0, 2.8);
        const covMask = smoothstep(0.01, 0.18, grassMask.mul(max(float(1.0), covBoost)));
        const covKeep = clamp(covMask.mul(baseNaturalDensity).mul(min(float(1.0), covBoost)), 0.0, 1.0);
        const maskKeep = densityRnd.lessThanEqual(covKeep);

        If(maskKeep, () => {
          const clumpNoise = meadowNoise;
          const bladeRnd = gHash21Tsl(hashSeed.add(vec2(43.1, 88.4)));

            // Break up circular LOD arcs with low-frequency meadow patch wobble + per-blade scatter
            const organicDist = distXZ
              .add(clumpNoise.sub(0.5).mul(6.8))
              .add(bladeRnd.sub(0.5).mul(2.4));

            const fadeIn = hasInnerFade
              ? smoothstep(uLodInnerStart, uLodInnerEnd, organicDist)
              : float(1.0);
            const fadeOut = float(1.0).sub(smoothstep(uLodOuterStart, uLodOuterEnd, organicDist));
            const baseFade = fadeIn.mul(fadeOut);

            // Soft diffuse stochastic fade: stagger each blade's dissolve window instead of shrinking all at one line
            const staggerOffset = bladeRnd.mul(0.68).add(clumpNoise.mul(0.12));
            const lodScale = smoothstep(
              staggerOffset,
              min(float(1.0), staggerOffset.add(0.32)),
              baseFade
            );

            If(lodScale.greaterThanEqual(0.03), () => {
              const groundSample = texture(opts.groundColorTex, tUv).rgb;
              const trailUv = worldNormUv
                .mul(uTrailTexSize.sub(1.0))
                .add(0.5)
                .div(uTrailTexSize);
              const trailData = texture(opts.trailTex, trailUv);
              const trampleAmt = float(trailData.r);

              // Dual species selection: Carex / Tall Sedge vs Lush Short Lawn (continuous organic noise)
              const speciesNoise = gNoise2DTsl(worldXZ.mul(0.15).add(vec2(63.1, 84.7)));
              const speciesPatch = clamp(meadowNoise.mul(0.62).add(speciesNoise.mul(0.38)), 0.0, 1.0);
              const isCarex = smoothstep(
                float(0.68).sub(uCarexMix.mul(0.65)),
                float(0.95).sub(uCarexMix.mul(0.5)),
                speciesPatch.mul(0.62).add(bladeRnd.mul(0.38))
              ).mul(clamp(uCarexMix.mul(1.35), 0.0, 1.0));

              const patchHeightVar = gNoise2DTsl(worldXZ.mul(0.22).add(vec2(9.8, 51.3)));
              const clumpHeightSpan = mix(0.10, 0.44, clamp(effClump, 0.0, 1.0));
              const clumpScaledMul = float(1.0).sub(clumpHeightSpan.mul(0.35)).add(patchHeightVar.mul(clumpHeightSpan));

            // Thinner & taller wispy wild-meadow blade variety (~25% of blades rise slender & airy above the turf)
            const wispyRnd = gHash21Tsl(hashSeed.add(vec2(61.3, 19.7)));
            const isWispy = smoothstep(0.68, 0.93, wispyRnd).mul(smoothstep(0.06, 0.35, effClump.add(uCarexMix)));

            const borderShrink = smoothstep(0.04, 0.22, grassMask);
            const tallPatchBoost = clamp(grassMask.sub(1.0).div(0.8), 0.0, 1.0);
            const speciesHeightMul = mix(1.0, 1.25, isCarex)
              .mul(mix(1.0, 1.32, tallPatchBoost))
              .mul(mix(float(1.0), float(1.18).add(bladeRnd.mul(0.22)), isWispy));
            const heightScale = effBladeHeight
              .mul(float(0.92).add(meadowNoise.mul(0.18)).add(bladeRnd.mul(0.12)))
              .mul(clumpScaledMul)
              .mul(speciesHeightMul)
              .mul(borderShrink)
              .mul(lodScale);
            const widthScale = effBladeWidth
              .mul(mix(1.0, 0.85, isCarex))
              .mul(mix(float(1.0), float(0.65).add(bladeRnd.mul(0.15)), isWispy))
              .mul(float(0.90).add(bladeRnd.mul(0.20)))
              .mul(float(0.85).add(lodScale.mul(0.15)));

            const tnx = tData.b.mul(2.0).sub(1.0);
            const tnz = tData.a.mul(2.0).sub(1.0);
            const tny = sqrt(max(0.05, float(1.0).sub(tnx.mul(tnx)).sub(tnz.mul(tnz))));
            const terrainN = normalize(vec3(tnx, tny, tnz));

            const toCamXZ = normalize(vec2(uCameraPos.x, uCameraPos.z).sub(worldXZ).add(vec2(0.0001)));

            // Natural randomized yaw orientation with gentle broad flow (no identical repeating clumps)
            const indivYaw = gHash21Tsl(hashSeed.add(vec2(9.2, 61.7))).mul(6.2831853);
            const flowYaw = gNoise2DTsl(worldXZ.mul(0.14).add(vec2(44.2, 18.6))).mul(6.2831853);
            const yaw = indivYaw.add(flowYaw.mul(0.28));

            // For far billboarded tuft cards: orient card toward camera with subtle normalized tilt
            const farBasis = normalize(
              vec2(
                toCamXZ.y.add(indivYaw.sin().mul(0.18)),
                toCamXZ.x.negate().add(indivYaw.cos().mul(0.18))
              )
            );
            const cy = opts.isFarTuft ? farBasis.x : cos(yaw);
            const sy = opts.isFarTuft ? farBasis.y : sin(yaw);

            const bladeUv = uv();
            const hT = bladeUv.y;
            const side = bladeUv.x.mul(2.0).sub(1.0);

            // Subtle edge-on thickening so slender blades stay crisp without looking chunky
            const faceAlign = abs(dot(vec2(sy.negate(), cy), toCamXZ));
            const edgeThicken = opts.isFarTuft
              ? float(1.08)
              : float(1.0).add(pow(float(1.0).sub(faceAlign), 2.0).mul(0.36));

            // Smooth C2 cantilever beam deflection profile (zero curvature jump along blade height)
            const bendProfile = hT.mul(hT).mul(float(1.45).sub(hT.mul(0.45)));
            const curveRnd = gHash21Tsl(hashSeed.add(vec2(71.9, 13.4)));
            const archBend = bendProfile
              .mul(heightScale)
              .mul(float(0.11).add(curveRnd.mul(0.22)).add(isCarex.mul(0.21)).add(isWispy.mul(0.21)));

            const aBladeSpine = attribute('aBladeSpine', 'vec3');
            const aBladeWidthVec = attribute('aBladeWidthVec', 'vec3');
            const aClusterRoot = attribute('aClusterRoot', 'vec2');
            const clusterScale = borderShrink.mul(lodScale);
            const archScale = heightScale.mul(float(0.72).add(bladeRnd.mul(0.48)));
            const widthMul = widthScale.mul(edgeThicken);

            const localX = aClusterRoot.x
              .mul(clusterScale)
              .add(aBladeSpine.x.mul(archScale))
              .add(aBladeWidthVec.x.mul(widthMul));
            const localY = aBladeSpine.y.mul(heightScale);
            const localZ = aClusterRoot.y
              .mul(clusterScale)
              .add(aBladeSpine.z.mul(archScale))
              .add(aBladeWidthVec.z.mul(widthMul))
              .add(archBend);

            const rotX = localX.mul(cy).sub(localZ.mul(sy)).toVar();
            const rotY = localY.toVar();
            const rotZ = localX.mul(sy).add(localZ.mul(cy)).toVar();

            const windDir = normalize(vec2(0.84, 0.54));
            const windPerp = vec2(windDir.y.negate(), windDir.x);
            const windDrive = max(float(0.0), uWindStrength).mul(clamp(uWindWaveStrength, 0.0, 2.0));
            const wSpeed = float(0.82).add(min(uWindStrength, 3.8).mul(0.72));

            // Coherent rolling wind wave fronts sweeping across the meadow
            const waveCoord = worldXZ.mul(0.055).sub(windDir.mul(uTime.mul(wSpeed).mul(0.62)));
            const waveAlong = dot(worldXZ, windDir).mul(0.095).sub(uTime.mul(wSpeed).mul(1.75));
            const waveCross = dot(worldXZ, windPerp).mul(0.042);
            const rollingWaveTrain = sin(waveAlong.add(sin(waveCross.add(uTime.mul(0.42))).mul(1.25)))
              .mul(0.5)
              .add(0.5);
            const macroWave = gNoise2DTsl(waveCoord)
              .mul(0.54)
              .add(rollingWaveTrain.mul(0.46));
            const wavePulse = smoothstep(0.18, 0.84, macroWave);

            const phase = worldXZ.x.mul(0.24).add(worldXZ.y.mul(0.19)).add(bladeRnd.mul(6.283));
            const flutter = sin(
              uTime.mul(float(2.1).add(min(uWindStrength, 3.5).mul(1.05))).add(phase)
            );

            // Smoothly saturating bend angle (radians):
            // Light breeze (~0.5-0.9): ~6°-12° gentle lean; Rain (~1.9): ~20°-26°; Storm (~3.5+): caps at ~44°-48°
            const baseBendAngle = float(0.78).mul(float(1.0).sub(exp(windDrive.mul(-0.28))));
            const gustMod = float(0.46)
              .add(macroWave.mul(0.46))
              .add(wavePulse.mul(0.18))
              .add(flutter.mul(0.12));
            const idleSway = sin(uTime.mul(1.55).add(phase))
              .mul(0.032)
              .mul(clamp(uWindWaveStrength, 0.0, 1.5));
            const alongAngle = clamp(baseBendAngle.mul(gustMod).add(idleSway), -0.12, 0.82);
            const crossAngle = sin(uTime.mul(1.65).add(phase.mul(0.7)))
              .mul(float(0.025).add(baseBendAngle.mul(0.12)));

            const bendVec = windDir.mul(alongAngle).add(windPerp.mul(crossAngle));
            const rawTheta = length(bendVec);
            const theta = min(rawTheta, float(0.84));
            const bendDir = select(
              rawTheta.greaterThan(0.0001),
              bendVec.div(max(rawTheta, 0.0001)),
              windDir
            );

            // Exact circular-arc length conservation along blade spine (zero elongation at any wind speed):
            // y(s) = s * sinc(alpha), d(s) = s * cosc(alpha), where alpha = theta * hT
            const alpha = theta.mul(hT);
            const a2 = alpha.mul(alpha);
            const a4 = a2.mul(a2);
            const sincA = float(1.0).sub(a2.mul(1.0 / 6.0)).add(a4.mul(1.0 / 120.0));
            const coscA = alpha.mul(
              float(0.5).sub(a2.mul(1.0 / 24.0)).add(a4.mul(1.0 / 720.0))
            );

            // Relax random rest-arch slightly as strong storm wind streamlines blades
            const restRelax = float(1.0).sub(theta.mul(0.32));
            rotX.mulAssign(restRelax);
            rotZ.mulAssign(restRelax);

            const arcHoriz = localY.mul(coscA);
            rotX.addAssign(bendDir.x.mul(arcHoriz));
            rotZ.addAssign(bendDir.y.mul(arcHoriz));
            rotY.assign(localY.mul(sincA));

            // Persistent trampled trail compression & directional bend from trailTex
            const smoothPartProfile = hT.mul(float(0.35).add(hT.mul(0.65)));
            If(trampleAmt.greaterThan(0.02), () => {
              const tDirRaw = trailData.gb.mul(2.0).sub(1.0);
              const tDirLen = max(0.001, length(tDirRaw));
              const tDir = tDirRaw.div(tDirLen);
              const tBend = trampleAmt.mul(0.68).mul(heightScale).mul(smoothPartProfile);
              rotX.addAssign(tDir.x.mul(tBend));
              rotZ.addAssign(tDir.y.mul(tBend));
              rotY.mulAssign(float(1.0).sub(trampleAmt.mul(0.62).mul(smoothPartProfile)));
            });

            // Immediate radial hero parting spring
            If(uHeroActive.greaterThan(0.5), () => {
              const fromHero = worldXZ.sub(vec2(uHeroPos.x, uHeroPos.z));
              const hDist = length(fromHero);
              const vertGap = abs(terrainY.sub(uHeroPos.y));
              If(hDist.lessThan(1.8).and(vertGap.lessThan(2.5)), () => {
                const pushAmt = float(1.0).sub(smoothstep(0.18, 1.8, hDist));
                const pushDir = select(
                  hDist.greaterThan(0.001),
                  fromHero.div(max(hDist, 0.001)),
                  vec2(cy, sy)
                );
                const pushMag = pushAmt.mul(0.84).mul(heightScale).mul(smoothPartProfile);
                rotX.addAssign(pushDir.x.mul(pushMag));
                rotZ.addAssign(pushDir.y.mul(pushMag));
                rotY.mulAssign(float(1.0).sub(pushAmt.mul(0.56).mul(smoothPartProfile)));
              });
            });

            const worldPos = vec3(
              worldXZ.x.add(rotX),
              terrainY.sub(0.01).add(rotY),
              worldXZ.y.add(rotZ)
            );

            // Smooth curved blade normal from root to tip for specular wind glint & soft lighting
            const localN = normalize(vec3(side.mul(0.44), float(0.48).add(hT.mul(0.44)), -0.7));
            const bladeN = normalize(
              vec3(
                localN.x.mul(cy).sub(localN.z.mul(sy)),
                localN.y,
                localN.x.mul(sy).add(localN.z.mul(cy))
              )
            );

            const waveCrestVal = wavePulse.mul(clamp(uWindStrength.mul(0.85).add(0.35), 0.0, 1.35));
            const colorVarVal = clumpNoise.mul(0.65).add(bladeRnd.mul(0.35));
            vBladeMeta.assign(vec4(hT, side, waveCrestVal, colorVarVal));
            // Hoist per-fragment meadow variation & dual-tone patch blend to vertex shader (saves 12 hashes/fragment!)
            const dappleV = sin(worldXZ.x.mul(0.09).add(sin(worldXZ.y.mul(0.07)).mul(1.2))).mul(0.5);
            const meadowVarVal = float(0.95).add(dappleV.mul(0.11)).add(clumpNoise.sub(0.5).mul(0.09));
            const patchNoiseV = gNoise2DTsl(worldXZ.mul(float(0.045).mul(uMixNoiseScale)));
            const dualBlendVal = smoothstep(0.22, 0.78, patchNoiseV.mul(0.72).add(isCarex.mul(0.28)));
            const cloudShadeVal = createDriftingCloudShadowNode(vec2(worldPos.x, worldPos.z));
            const climateData = texture(opts.climateTex, worldNormUv);
            const cLush = float(climateData.r);
            const cWarmth = float(climateData.g);
            const cHumidity = float(climateData.b);
            const cShade = float(climateData.a);
            const warmGolden = mix(vec3(0.9, 0.96, 0.92), vec3(1.07, 1.04, 0.85), smoothstep(0.32, 0.88, cWarmth));
            const bogOlive = mix(warmGolden, vec3(0.75, 0.87, 0.66), smoothstep(0.55, 0.94, cHumidity));
            const climateTintVal = bogOlive.mul(mix(float(1.0), float(0.86), cShade));
            // Mirehollow Swamp signature: high bog humidity + low warmth/lushness -> withered dead marsh grass
            const swampDead = smoothstep(0.68, 0.9, cHumidity)
              .mul(float(1.0).sub(smoothstep(0.32, 0.62, cWarmth)))
              .mul(float(1.0).sub(smoothstep(0.46, 0.78, cLush)));
            const swampDeadMaskVal = clamp(swampDead, 0.0, 1.0);

            vFieldMeta.assign(vec4(meadowVarVal, dualBlendVal, cloudShadeVal, swampDeadMaskVal));
            vGroundMeta.assign(vec4(groundSample.r, groundSample.g, groundSample.b, hasPreset));
            vPresetTipTnX.assign(vec4(presetCol.r, presetCol.g, presetCol.b, terrainN.x));
            vClimateTnZ.assign(vec4(climateTintVal.x, climateTintVal.y, climateTintVal.z, terrainN.z));
            vWorldPos.assign(worldPos);
            vBladeNormal.assign(bladeN);

            clipPos.assign(cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(worldPos, 1.0)));
          });
        });
      });
    });

    return clipPos;
  })();

  mat.colorNode = Fn(() => {
    const vHeight = vBladeMeta.x;
    const vSide = vBladeMeta.y;
    const vWaveCrest = vBladeMeta.z;
    const vColorVar = vBladeMeta.w;
    const meadowVar = vFieldMeta.x;
    const dualBlend = vFieldMeta.y;
    const vCloudShade = vFieldMeta.z;
    const vSwampDeadMask = vFieldMeta.w;
    const vGroundTint = vGroundMeta.xyz;
    const vHasPreset = vGroundMeta.w;
    const vPresetTipTint = vPresetTipTnX.xyz;
    const vClimateTint = vClimateTnZ.xyz;
    const tnx = vPresetTipTnX.w;
    const tnz = vClimateTnZ.w;
    const tny = sqrt(max(float(0.001), float(1.0).sub(tnx.mul(tnx)).sub(tnz.mul(tnz))));
    const vTerrainNormal = vec3(tnx, tny, tnz);

    const stripPrimary = mix(uPrimaryCol, vGroundTint, vHasPreset);
    const stripSecondary = mix(uSecondaryCol, vPresetTipTint, vHasPreset);
    const customRoot = mix(stripPrimary.mul(0.58), stripSecondary.mul(0.58), dualBlend.mul(0.35));
    const customMid = mix(stripPrimary, stripSecondary, dualBlend.mul(0.55));
    const customTip = mix(stripPrimary.mul(1.16), stripSecondary.mul(1.22), float(0.45).add(dualBlend.mul(0.55)));
    const useDualTone = max(uUseCustomDualTone, vHasPreset);

    const liveRoot = mix(uRootColor, customRoot, useDualTone);
    const liveMid = mix(uMidColor, customMid, useDualTone);
    const liveTip = mix(uTipColor, customTip, useDualTone);

    // Dead withered marsh straw palette for Mirehollow Swamp
    const deadRoot = vec3(0.28, 0.22, 0.12);
    const deadMid = mix(vec3(0.52, 0.42, 0.23), vec3(0.61, 0.51, 0.29), dualBlend);
    const deadTip = mix(vec3(0.73, 0.63, 0.39), vec3(0.82, 0.73, 0.48), dualBlend);

    const effRoot = mix(liveRoot, deadRoot, vSwampDeadMask);
    const effMid = mix(liveMid, deadMid, vSwampDeadMask);
    const effTip = mix(liveTip, deadTip, vSwampDeadMask);

    const gradCol = mix(effRoot, effMid, smoothstep(0.0, 0.55, vHeight));
    const baseTip = mix(gradCol, effTip, smoothstep(0.45, 1.0, vHeight));

    const warmShift = mix(vec3(0.92, 0.97, 0.94), vec3(1.1, 1.04, 0.88), vColorVar);
    const crestMask = vWaveCrest
      .mul(smoothstep(0.22, 0.95, vHeight))
      .mul(clamp(uTipGlow.mul(1.15), 0.0, 1.55))
      .mul(mix(float(1.0), float(0.45), vSwampDeadMask));
    const ridgeShade = float(0.94).add(float(1.0).sub(abs(vSide)).mul(0.1));
    const effClimateTint = mix(vClimateTint, vec3(1.02, 0.96, 0.86), vSwampDeadMask);
    const effCrestCol = mix(uCrestColor.mul(1.08), vec3(0.88, 0.79, 0.54), vSwampDeadMask);
    const styledCol = mix(
      baseTip.mul(warmShift).mul(meadowVar).mul(effClimateTint),
      effCrestCol,
      clamp(crestMask.mul(0.54), 0.0, 0.68)
    ).mul(ridgeShade);

    // Keep 3D grass blades 100% independent of ground undertexture sparsity so sparse undertexture never darkens or thins 3D grass
    const groundBlendFactor = clamp(float(0.08).sub(vHeight.mul(0.06)), 0.0, 0.08).mul(
      float(1.0).sub(vHasPreset)
    );
    const groundMatched = styledCol.mul(vGroundTint).mul(1.26);
    const baseCol = mix(styledCol, groundMatched, groundBlendFactor).toVar();

    // Dynamic snowfall frosting on grass blades (tips frost first, meadows blanket smoothly)
    const uSnow = getSharedSnowUniforms();
    const grassSnowAmt = float(0.0).toVar();
    If(uSnow.uSnowCoverage.greaterThan(0.002), () => {
      const sN1 = sin(vWorldPos.x.mul(0.21).add(cos(vWorldPos.z.mul(0.18)).mul(1.2)))
        .mul(cos(vWorldPos.z.mul(0.23).sub(vWorldPos.x.mul(0.15))))
        .mul(0.5)
        .add(0.5);
      const sN2 = sin(vWorldPos.x.mul(0.78).sub(vWorldPos.z.mul(0.64))).mul(0.5).add(0.5);
      const drift = sN1.mul(0.65).add(sN2.mul(0.35));
      const tipBias = smoothstep(0.1, 0.88, vHeight).mul(0.42).add(0.58);
      const thresh = float(1.0).sub(uSnow.uSnowCoverage);
      const mask = smoothstep(thresh.sub(0.25), thresh.add(0.18), drift.mul(0.55).add(tipBias.mul(0.58)))
        .mul(smoothstep(0.0, 0.12, uSnow.uSnowCoverage));
      grassSnowAmt.assign(clamp(mask, 0.0, 0.94));
      baseCol.assign(mix(baseCol, vec3(uSnow.uSnowTint.r, uSnow.uSnowTint.g, uSnow.uSnowTint.b), grassSnowAmt));
    });

    const camDist = length(cameraPosition.sub(vWorldPos));
    const nearNormalMix = float(1.0).sub(smoothstep(9.0, 28.0, camDist));
    const faceSign = select(frontFacing, float(1.0), float(-0.32));
    const norm = normalize(
      mix(vTerrainNormal, vBladeNormal.mul(faceSign), vHeight.mul(0.32).mul(nearNormalMix))
    );

    const viewDir = normalize(cameraPosition.sub(vWorldPos).add(vec3(0.0001)));
    const ndl = dot(norm, uSunDir);
    const rawWrapDiff = clamp(ndl.add(0.48).div(1.48), 0.0, 1.0);
    const wrapDiff = opts.celMode
      ? mix(rawWrapDiff, smoothstep(0.06, 0.86, rawWrapDiff), 0.55)
      : rawWrapDiff;

    const hemiMix = clamp(norm.y.mul(0.5).add(0.5), 0.0, 1.0);
    const ambientLight = mix(uGroundHemiColor, uSkyColor, hemiMix).mul(uHemiIntensity).mul(0.8);
    const cloudShade = vCloudShade;
    const directLight = uSunColor.mul(uSunIntensity).mul(wrapDiff).mul(0.68).mul(cloudShade);

    // Natural matte botanical grass lighting (soft backlit translucency only, no glossy sun/rim sheen)
    const backScatter = pow(clamp(dot(viewDir.negate(), uSunDir), 0.0, 1.0), 3.4);
    const sssDistScale = mix(1.0, 0.42, smoothstep(10.0, 34.0, camDist));
    const sssGlow = vec3(uSunColor.r, uSunColor.g, uSunColor.b)
      .mul(uCrestColor)
      .mul(backScatter.mul(0.28))
      .mul(vHeight)
      .mul(uTipGlow)
      .mul(sssDistScale)
      .mul(cloudShade)
      .mul(clamp(uSunIntensity.mul(0.55), 0.15, 1.0))
      .mul(float(1.0).sub(grassSnowAmt.mul(0.82)));

    const shadowMask = clamp(float(0.52).sub(ndl.mul(0.52)), 0.0, 1.0);
    const coolShadowTint = baseCol.mul(uShadowCoolColor).mul(shadowMask).mul(uShadowLiftStrength);

    const rootAo = mix(0.78, 1.04, smoothstep(0.0, 0.58, vHeight));
    const litCol = baseCol
      .mul(ambientLight.add(directLight))
      .mul(rootAo)
      .add(coolShadowTint)
      .add(sssGlow)
      .toVar();

    // Soft HDR shoulder so thin waving blade tips never fire isolated bloom/flare fireflies
    const hdrExcess = max(litCol.sub(vec3(0.84)), vec3(0.0));
    litCol.assign(litCol.min(vec3(0.84)).add(hdrExcess.div(vec3(1.0).add(hdrExcess.mul(2.4)))));

    // Aerial perspective distance + valley height mist matching scene.fogNode
    const fogFactor = float(0.0).toVar();
    If(uFogMode.greaterThan(1.5), () => {
      fogFactor.assign(
        float(1.0).sub(exp(uFogDensity.mul(uFogDensity).mul(camDist).mul(camDist).negate()))
      );
    }).ElseIf(uFogMode.greaterThan(0.5), () => {
      fogFactor.assign(smoothstep(uFogNear, uFogFar, camDist));
    });
    const hBelow = max(0.0, uHeightFogLevel.sub(vWorldPos.y));
    const hProd = uHeightFogDensity.mul(hBelow).mul(camDist);
    const heightFog = float(1.0).sub(exp(hProd.mul(hProd).negate()));
    const combinedFog = clamp(
      float(1.0).sub(float(1.0).sub(fogFactor).mul(float(1.0).sub(heightFog))),
      0.0,
      1.0
    );
    const viewAway = normalize(vWorldPos.sub(cameraPosition).add(vec3(0.0001)));
    const sunInscatter = pow(max(0.0, dot(viewAway, uSunDir)), 5.0).mul(uSunInscatterStrength);
    const aerialColor = mix(uFogColor, uSunInscatterColor, clamp(sunInscatter, 0.0, 0.72));
    litCol.assign(mix(litCol, aerialColor, combinedFog));

    return vec4(litCol, 1.0);
  })();

  return {
    material: mat,
    uniforms: {
      uLodInnerStart,
      uLodInnerEnd,
      uLodOuterStart,
      uLodOuterEnd,
      uBladeHeight,
      uBladeWidth,
      uWindWaveStrength,
      uTipGlow,
      uPrimaryCol,
      uSecondaryCol,
      uUseCustomDualTone,
      uMixNoiseScale,
      uCarexMix,
      uTuftClumpiness,
      uGrassCoverage,
      uCameraPos,
      uTime,
      uWindStrength,
      uSunDir,
      uSunColor,
      uSunIntensity,
      uSkyColor,
      uGroundHemiColor,
      uHemiIntensity,
      uFogColor,
      uFogDensity,
      uFogNear,
      uFogFar,
      uFogMode,
      uHeightFogDensity,
      uHeightFogLevel,
      uSunInscatterColor,
      uSunInscatterStrength,
      uShadowCoolColor,
      uShadowLiftStrength,
      uRimStrength,
      uHeroActive,
      uHeroPos,
    },
  };
}

/** Spatial tile edge length in world meters (exact multiple of all LOD cell spacings). */
const GRASS_CHUNK_SIZE = 18.0;
const TRAIL_TEX_SIZE = 256;

export interface LodTierSpec {
  nearCellsPerSide: number;
  nearSpacing: number;
  nearBladesPerCell: number;
  nearClusterBlades: 1 | 2 | 3;
  nearWidthBoost: number;
  farCellsPerSide: number;
  farSpacing: number;
  farBladesPerCell: number;
  farWidthBoost: number;
}

export function getLodTierSpec(quality: GrassQuality): LodTierSpec {
  switch (quality) {
    case 'light':
      return {
        nearCellsPerSide: 24,
        nearSpacing: GRASS_CHUNK_SIZE / 24, // 0.75m × 4 × 2 blades (~14.2 clusters/m² = ~28 blades/m²)
        nearBladesPerCell: 4,
        nearClusterBlades: 2,
        nearWidthBoost: 1.15,
        farCellsPerSide: 12,
        farSpacing: GRASS_CHUNK_SIZE / 12,
        farBladesPerCell: 3,
        farWidthBoost: 1.1,
      };
    case 'lush':
      return {
        nearCellsPerSide: 32,
        nearSpacing: GRASS_CHUNK_SIZE / 32, // 0.56m × 5 × 2 fanned blades (~31.9 clusters/m² = ~64 blades/m²)
        nearBladesPerCell: 5,
        nearClusterBlades: 2,
        nearWidthBoost: 1.18,
        farCellsPerSide: 18,
        farSpacing: GRASS_CHUNK_SIZE / 18,
        farBladesPerCell: 3,
        farWidthBoost: 1.15,
      };
    case 'dense':
      return {
        nearCellsPerSide: 38,
        nearSpacing: GRASS_CHUNK_SIZE / 38, // 0.47m × 5 × 3 fanned blades (~67 clusters/m² = ~200 blades/m²)
        nearBladesPerCell: 5,
        nearClusterBlades: 3,
        nearWidthBoost: 1.12,
        farCellsPerSide: 24,
        farSpacing: GRASS_CHUNK_SIZE / 24,
        farBladesPerCell: 4,
        farWidthBoost: 1.12,
      };
    case 'ultra':
    default:
      return {
        nearCellsPerSide: 44,
        nearSpacing: GRASS_CHUNK_SIZE / 44, // 0.41m × 6 × 3 fine blades (~107 clusters/m² = ~320 blades/m²)
        nearBladesPerCell: 6,
        nearClusterBlades: 3,
        nearWidthBoost: 1.15,
        farCellsPerSide: 28,
        farSpacing: GRASS_CHUNK_SIZE / 28,
        farBladesPerCell: 4,
        farWidthBoost: 1.15,
      };
  }
}

interface FloatingGrassTile {
  ox: number;
  oz: number;
  lastNearX: number;
  lastNearZ: number;
  lastFarX: number;
  lastFarZ: number;
  nearMesh: THREE.Mesh;
  farMesh: THREE.Mesh;
}

export interface GrassCullingStats {
  totalChunks: number;
  grassChunks: number;
  visibleNearChunks: number;
  visibleFarChunks: number;
  culledChunks: number;
  activeInstances: number;
}

interface BakedGrassMapSnapshot {
  heightsRef: TerrainData['heights'];
  layersRef: TerrainData['layers'];
  grassPresetGridRef: TerrainData['grassPresetGrid'];
  revision: number;
  size: number;
  worldRadius: number;
  biome: BiomeId;
  biomeGroundHex: string;
  biomeDetailHex: string;
  maxBladeHeightMilli: number;
  worldMapRevision: number;
  activeRegionCode: number;
  activeRegionOriginX: number;
  activeRegionOriginZ: number;
  terrainTexData: Float32Array;
  terrainTexHalfData: Uint16Array;
  groundColorData: Uint8Array;
  worldGridOrigin: number;
  worldGridCols: number;
  worldCellHasGrass: Uint8Array;
  worldCellMinY: Float32Array;
  worldCellMaxY: Float32Array;
  grassWorldCells: number;
}

const bakedGrassMapCache: BakedGrassMapSnapshot[] = [];

export class StylizedGrassSystem {
  public readonly group: THREE.Group;
  private terrainTex: THREE.DataTexture;
  private terrainTexData: Float32Array;
  private terrainTexHalfData: Uint16Array;
  private groundColorTex: THREE.DataTexture;
  private groundColorData: Uint8Array;
  private presetStyleTex: THREE.DataTexture;
  private presetStyleData: Uint8Array;
  private presetColorTex: THREE.DataTexture;
  private presetColorData: Uint8Array;
  private lastTerrainRef: TerrainData;
  private buffersSharedFromCache = false;
  private readonly trailTex: THREE.DataTexture;
  private readonly trailData: Uint8Array;
  private readonly activeTrailIndices: number[] = [];
  private readonly inActiveTrail: Uint8Array;
  private trailDecayAccum = 0;
  private pendingTrailUpload = false;
  private lastTrailUploadTime = -1;
  private prevHeroX = 0;
  private prevHeroZ = 0;
  private hasPrevHero = false;

  private readonly terrainTexSize: number;
  private readonly terrainWorldRadius: number;
  private readonly densityBias: number;
  private readonly biomeGroundHex: string;
  private readonly biomeDetailHex: string;

  private readonly nearMat: MeshBasicNodeMaterial;
  private readonly farMat: MeshBasicNodeMaterial;
  private readonly nearUniforms: GrassMaterialBundle['uniforms'];
  private readonly farUniforms: GrassMaterialBundle['uniforms'];
  private readonly nearGeo: THREE.InstancedBufferGeometry;
  private readonly farGeo: THREE.InstancedBufferGeometry;
  private readonly nearBaseBlade: THREE.BufferGeometry;
  private readonly farBaseBlade: THREE.BufferGeometry;
  private readonly nearInstancesPerChunk: number;
  private readonly farInstancesPerChunk: number;

  // Coarse O(1) world-cell height/grass lookup grid + compact camera-snapped floating tile pool
  private readonly worldGridOrigin: number;
  private readonly worldGridCols: number;
  private worldCellHasGrass: Uint8Array;
  private worldCellMinY: Float32Array;
  private worldCellMaxY: Float32Array;
  private grassWorldCells = 0;
  private readonly floatingTiles: FloatingGrassTile[] = [];

  private config: GrassFieldConfig;
  private readonly baseViewDist: number;
  private viewDist: number;
  private nearEnd: number;
  private farStart: number;
  private dynamicViewScale = 1;
  private readonly maxBladeHeight: number;

  private lastStats: GrassCullingStats = {
    totalChunks: 0,
    grassChunks: 0,
    visibleNearChunks: 0,
    visibleFarChunks: 0,
    culledChunks: 0,
    activeInstances: 0,
  };

  private readonly _frustum = new THREE.Frustum();
  private readonly _projScreenMatrix = new THREE.Matrix4();
  private readonly _sunDir = new THREE.Vector3();
  private readonly _tileBox = new THREE.Box3();

  private worldMapCtx?: GrassWorldMapMaskContext;
  private excludeRects?: GrassExclusionRect[];

  constructor(opts: {
    terrain: TerrainData;
    biome: BiomeId;
    biomeGroundHex: string;
    biomeDetailHex: string;
    visualStyle: VisualStyleId;
    config?: Partial<GrassFieldConfig>;
    isSoftwareGl?: boolean;
    worldMapCtx?: GrassWorldMapMaskContext;
    excludeRects?: GrassExclusionRect[];
  }) {
    this.group = new THREE.Group();
    this.group.name = 'StylizedGrassSystem';
    this.group.userData.disposeExtra = () => this.dispose();
    this.worldMapCtx = opts.worldMapCtx;
    this.excludeRects = opts.excludeRects;

    const resolved = resolveGrassConfig(opts.config);
    const isIOS = isIOSDevice();
    if (isIOS && resolved.quality !== 'off') {
      resolved.quality = 'light';
      resolved.viewDistance = Math.min(resolved.viewDistance, 38);
    } else if (opts.isSoftwareGl && resolved.quality !== 'off') {
      if (resolved.quality === 'ultra') {
        resolved.quality = 'dense';
      }
      resolved.viewDistance = Math.min(resolved.viewDistance, 68);
    }
    this.config = resolved;
    this.biomeGroundHex = opts.biomeGroundHex;
    this.biomeDetailHex = opts.biomeDetailHex;

    const palette = getBiomeGrassPalette(opts.biome, opts.biomeGroundHex, opts.biomeDetailHex);
    this.densityBias = palette.densityBias;

    const clampedBladeHeight = THREE.MathUtils.clamp(resolved.bladeHeight, 0.08, 1.85);
    this.maxBladeHeight = Math.max(clampedBladeHeight, 0.65) * 2.15;
    const maxBladeHeightMilli = Math.round(this.maxBladeHeight * 1000);

    const upgraded = ensureUpgradedTerrain(opts.terrain);
    this.lastTerrainRef = upgraded;
    this.terrainTexSize = upgraded.size + 1;
    this.terrainWorldRadius = getTerrainRadius(upgraded);
    const texLen = this.terrainTexSize * this.terrainTexSize * 4;

    const halfSpanChunks = Math.ceil(this.terrainWorldRadius / GRASS_CHUNK_SIZE);
    this.worldGridOrigin = -halfSpanChunks * GRASS_CHUNK_SIZE;
    this.worldGridCols = halfSpanChunks * 2;
    const totalWorldCells = this.worldGridCols * this.worldGridCols;

    const wmRev = opts.worldMapCtx?.worldMap?.revision ?? 0;
    const wmCode = opts.worldMapCtx?.activeRegionCode ?? 0;
    const wmOriginX = opts.worldMapCtx?.activeRegionOrigin?.[0] ?? 0;
    const wmOriginZ = opts.worldMapCtx?.activeRegionOrigin?.[1] ?? 0;
    const hasExcl = (opts.excludeRects?.length ?? 0) > 0;
    const hasPresetGrid = Boolean(upgraded.grassPresetGrid && upgraded.grassPresetGrid.length > 0);

    const cacheIdx = hasExcl || hasPresetGrid
      ? -1
      : bakedGrassMapCache.findIndex(
      (c) =>
        c.heightsRef === upgraded.heights &&
        c.layersRef === upgraded.layers &&
        c.grassPresetGridRef === upgraded.grassPresetGrid &&
        c.revision === (upgraded.revision ?? 0) &&
        c.size === upgraded.size &&
        c.worldRadius === this.terrainWorldRadius &&
        c.biome === opts.biome &&
        c.biomeGroundHex === this.biomeGroundHex &&
        c.biomeDetailHex === this.biomeDetailHex &&
        c.maxBladeHeightMilli === maxBladeHeightMilli &&
        c.worldMapRevision === wmRev &&
        c.activeRegionCode === wmCode &&
        c.activeRegionOriginX === wmOriginX &&
        c.activeRegionOriginZ === wmOriginZ
    );

    if (cacheIdx >= 0) {
      const hit = bakedGrassMapCache[cacheIdx];
      this.terrainTexData = hit.terrainTexData;
      this.terrainTexHalfData = hit.terrainTexHalfData;
      this.groundColorData = hit.groundColorData;
      this.worldCellHasGrass = hit.worldCellHasGrass;
      this.worldCellMinY = hit.worldCellMinY;
      this.worldCellMaxY = hit.worldCellMaxY;
      this.grassWorldCells = hit.grassWorldCells;
      this.lastStats.grassChunks = hit.grassWorldCells;
      this.buffersSharedFromCache = true;
    } else {
      this.terrainTexData = new Float32Array(texLen);
      this.terrainTexHalfData = new Uint16Array(texLen);
      this.groundColorData = new Uint8Array(texLen);

      populateTerrainAndColorTextures(
        upgraded,
        this.terrainTexData,
        this.groundColorData,
        this.densityBias,
        this.biomeGroundHex,
        this.biomeDetailHex,
        undefined,
        this.worldMapCtx,
        this.excludeRects
      );
      packTerrainHalfFloat(this.terrainTexData, this.terrainTexHalfData, this.terrainTexSize);

      this.worldCellHasGrass = new Uint8Array(totalWorldCells);
      this.worldCellMinY = new Float32Array(totalWorldCells);
      this.worldCellMaxY = new Float32Array(totalWorldCells);
      this.recomputeChunkBounds();

      if (!hasExcl && !hasPresetGrid) {
        bakedGrassMapCache.unshift({
        heightsRef: upgraded.heights,
        layersRef: upgraded.layers,
        grassPresetGridRef: upgraded.grassPresetGrid,
        revision: upgraded.revision ?? 0,
        size: upgraded.size,
        worldRadius: this.terrainWorldRadius,
        biome: opts.biome,
        biomeGroundHex: this.biomeGroundHex,
        biomeDetailHex: this.biomeDetailHex,
        maxBladeHeightMilli,
        worldMapRevision: wmRev,
        activeRegionCode: wmCode,
        activeRegionOriginX: wmOriginX,
        activeRegionOriginZ: wmOriginZ,
        terrainTexData: this.terrainTexData,
        terrainTexHalfData: this.terrainTexHalfData,
        groundColorData: this.groundColorData,
        worldGridOrigin: this.worldGridOrigin,
        worldGridCols: this.worldGridCols,
        worldCellHasGrass: this.worldCellHasGrass,
        worldCellMinY: this.worldCellMinY,
        worldCellMaxY: this.worldCellMaxY,
          grassWorldCells: this.grassWorldCells,
        });
        if (bakedGrassMapCache.length > 1) {
          bakedGrassMapCache.length = 1;
        }
        this.buffersSharedFromCache = true;
      }
    }

    this.presetStyleData = new Uint8Array(texLen);
    this.presetColorData = new Uint8Array(texLen);
    populatePresetStyleTextures(
      upgraded,
      resolved,
      this.presetStyleData,
      this.presetColorData,
      this.groundColorData
    );

    this.terrainTex = new THREE.DataTexture(
      this.terrainTexHalfData,
      this.terrainTexSize,
      this.terrainTexSize,
      THREE.RGBAFormat,
      THREE.HalfFloatType
    );
    this.terrainTex.minFilter = THREE.LinearFilter;
    this.terrainTex.magFilter = THREE.LinearFilter;
    this.terrainTex.wrapS = THREE.ClampToEdgeWrapping;
    this.terrainTex.wrapT = THREE.ClampToEdgeWrapping;
    this.terrainTex.generateMipmaps = false;
    this.terrainTex.needsUpdate = true;

    this.groundColorTex = new THREE.DataTexture(
      this.groundColorData,
      this.terrainTexSize,
      this.terrainTexSize,
      THREE.RGBAFormat,
      THREE.UnsignedByteType
    );
    this.groundColorTex.colorSpace = THREE.NoColorSpace;
    this.groundColorTex.minFilter = THREE.LinearFilter;
    this.groundColorTex.magFilter = THREE.LinearFilter;
    this.groundColorTex.wrapS = THREE.ClampToEdgeWrapping;
    this.groundColorTex.wrapT = THREE.ClampToEdgeWrapping;
    this.groundColorTex.generateMipmaps = false;
    this.groundColorTex.needsUpdate = true;

    this.presetStyleTex = new THREE.DataTexture(
      this.presetStyleData,
      this.terrainTexSize,
      this.terrainTexSize,
      THREE.RGBAFormat,
      THREE.UnsignedByteType
    );
    this.presetStyleTex.colorSpace = THREE.NoColorSpace;
    this.presetStyleTex.minFilter = THREE.LinearFilter;
    this.presetStyleTex.magFilter = THREE.LinearFilter;
    this.presetStyleTex.wrapS = THREE.ClampToEdgeWrapping;
    this.presetStyleTex.wrapT = THREE.ClampToEdgeWrapping;
    this.presetStyleTex.generateMipmaps = false;
    this.presetStyleTex.needsUpdate = true;

    this.presetColorTex = new THREE.DataTexture(
      this.presetColorData,
      this.terrainTexSize,
      this.terrainTexSize,
      THREE.RGBAFormat,
      THREE.UnsignedByteType
    );
    this.presetColorTex.colorSpace = THREE.NoColorSpace;
    this.presetColorTex.minFilter = THREE.LinearFilter;
    this.presetColorTex.magFilter = THREE.LinearFilter;
    this.presetColorTex.wrapS = THREE.ClampToEdgeWrapping;
    this.presetColorTex.wrapT = THREE.ClampToEdgeWrapping;
    this.presetColorTex.generateMipmaps = false;
    this.presetColorTex.needsUpdate = true;

    const trailPixels = TRAIL_TEX_SIZE * TRAIL_TEX_SIZE;
    this.trailData = new Uint8Array(trailPixels * 4);
    this.inActiveTrail = new Uint8Array(trailPixels);
    for (let i = 0; i < trailPixels; i++) {
      const o = i * 4;
      this.trailData[o] = 0;
      this.trailData[o + 1] = 128;
      this.trailData[o + 2] = 128;
      this.trailData[o + 3] = 255;
    }
    this.trailTex = new THREE.DataTexture(
      this.trailData,
      TRAIL_TEX_SIZE,
      TRAIL_TEX_SIZE,
      THREE.RGBAFormat,
      THREE.UnsignedByteType
    );
    this.trailTex.minFilter = THREE.LinearFilter;
    this.trailTex.magFilter = THREE.LinearFilter;
    this.trailTex.wrapS = THREE.ClampToEdgeWrapping;
    this.trailTex.wrapT = THREE.ClampToEdgeWrapping;
    this.trailTex.generateMipmaps = false;
    this.trailTex.needsUpdate = true;

    const viewDist = THREE.MathUtils.clamp(resolved.viewDistance, 26, 136);
    const spec = getLodTierSpec(resolved.quality);

    // Push Near->Far transition well past the 3rd-person character with wide overlapping diffuse bands
    const nearEnd = viewDist * 0.64;
    const nearFadeStart = viewDist * 0.48;
    const farStart = viewDist * 0.44;
    const farFadeInEnd = viewDist * 0.60;
    const farFadeOutStart = viewDist * 0.72;

    this.baseViewDist = viewDist;
    this.viewDist = viewDist;
    this.nearEnd = nearEnd;
    this.farStart = farStart;

    this.nearBaseBlade =
      spec.nearClusterBlades === 1
        ? createNearBladeGeometry(spec.nearWidthBoost)
        : createNearClusterBladeGeometry(spec.nearClusterBlades, spec.nearWidthBoost);
    this.farBaseBlade = createFarTuftCardGeometry(spec.farWidthBoost);

    const normalFactor = resolveNormalGrassDensityFactor(resolved);
    const grassCoverage = THREE.MathUtils.clamp((resolved.grassCoverage ?? 1.95) * normalFactor, 0.0, 2.8);

    const nearInst = buildChunkInstancedGeometry(
      this.nearBaseBlade,
      spec.nearCellsPerSide,
      spec.nearBladesPerCell,
      GRASS_CHUNK_SIZE
    );
    const farInst = buildChunkInstancedGeometry(
      this.farBaseBlade,
      spec.farCellsPerSide,
      spec.farBladesPerCell,
      GRASS_CHUNK_SIZE
    );
    this.nearGeo = nearInst.geometry;
    this.farGeo = farInst.geometry;
    this.nearInstancesPerChunk = nearInst.instanceCount;
    this.farInstancesPerChunk = farInst.instanceCount;

    const bladeWidthBase = THREE.MathUtils.clamp(resolved.bladeWidth, 0.001, 0.14);
    const windWaveStr = THREE.MathUtils.clamp(resolved.windWaveStrength, 0.1, 2.5);
    const tipGlowVal = THREE.MathUtils.clamp(resolved.tipGlow, 0, 1.4);
    const celMode = opts.visualStyle === 'celToon';
    const useCustomDualTone = Boolean(resolved.primaryColor || resolved.secondaryColor);
    const primaryColorHex = resolved.primaryColor ?? palette.midHex;
    const secondaryColorHex = resolved.secondaryColor ?? palette.tipHex;
    const mixNoiseScale = THREE.MathUtils.clamp(resolved.mixNoiseScale ?? 1.0, 0.2, 3.0);
    const carexMix = THREE.MathUtils.clamp(resolved.carexMix ?? 0.32, 0.0, 1.0);
    const tuftClumpiness = THREE.MathUtils.clamp(resolved.tuftClumpiness ?? 0.45, 0.0, 1.0);
    const climateTex = getOrBuildRegionalClimateTexture(upgraded);

    const nearBundle = createGrassNodeMaterial({
      terrainTex: this.terrainTex,
      groundColorTex: this.groundColorTex,
      presetStyleTex: this.presetStyleTex,
      presetColorTex: this.presetColorTex,
      trailTex: this.trailTex,
      climateTex,
      terrainTexSize: this.terrainTexSize,
      trailTexSize: TRAIL_TEX_SIZE,
      worldRadius: this.terrainWorldRadius,
      cellSpacing: spec.nearSpacing,
      isFarTuft: false,
      innerStart: 0.0,
      innerEnd: 0.0,
      outerStart: nearFadeStart,
      outerEnd: nearEnd,
      bladeHeight: clampedBladeHeight,
      bladeWidth: bladeWidthBase,
      windWaveStrength: windWaveStr,
      tipGlow: tipGlowVal,
      celMode,
      rootHex: palette.rootHex,
      midHex: palette.midHex,
      tipHex: palette.tipHex,
      crestHex: palette.crestHex,
      primaryColorHex,
      secondaryColorHex,
      useCustomDualTone,
      mixNoiseScale,
      carexMix,
      tuftClumpiness,
      grassCoverage,
    });
    this.nearMat = nearBundle.material;
    this.nearUniforms = nearBundle.uniforms;

    const farBundle = createGrassNodeMaterial({
      terrainTex: this.terrainTex,
      groundColorTex: this.groundColorTex,
      presetStyleTex: this.presetStyleTex,
      presetColorTex: this.presetColorTex,
      trailTex: this.trailTex,
      climateTex,
      terrainTexSize: this.terrainTexSize,
      trailTexSize: TRAIL_TEX_SIZE,
      worldRadius: this.terrainWorldRadius,
      cellSpacing: spec.farSpacing,
      isFarTuft: true,
      innerStart: farStart,
      innerEnd: farFadeInEnd,
      outerStart: farFadeOutStart,
      outerEnd: viewDist,
      bladeHeight: clampedBladeHeight,
      bladeWidth: bladeWidthBase,
      windWaveStrength: windWaveStr,
      tipGlow: tipGlowVal,
      celMode,
      rootHex: palette.rootHex,
      midHex: palette.midHex,
      tipHex: palette.tipHex,
      crestHex: palette.crestHex,
      primaryColorHex,
      secondaryColorHex,
      useCustomDualTone,
      mixNoiseScale,
      carexMix,
      tuftClumpiness,
      grassCoverage,
    });
    this.farMat = farBundle.material;
    this.farUniforms = farBundle.uniforms;

    // 2. Allocate compact camera-snapped floating tile ring covering only the active circular view radius
    const maxRing = Math.ceil((viewDist + 6.0) / GRASS_CHUNK_SIZE);
    const maxRangeSq = (viewDist + 6.0 + GRASS_CHUNK_SIZE * 0.72) ** 2;

    for (let oz = -maxRing; oz <= maxRing; oz++) {
      for (let ox = -maxRing; ox <= maxRing; ox++) {
        // Skip outer corner tiles that never intersect the view circle around the camera cell
        const nearDx = Math.max(0, Math.abs(ox) - 1) * GRASS_CHUNK_SIZE;
        const nearDz = Math.max(0, Math.abs(oz) - 1) * GRASS_CHUNK_SIZE;
        if (nearDx * nearDx + nearDz * nearDz > maxRangeSq) continue;

        const nearMesh = new THREE.Mesh(this.nearGeo, this.nearMat);
        nearMesh.matrixAutoUpdate = false;
        nearMesh.frustumCulled = false;
        nearMesh.castShadow = false;
        nearMesh.receiveShadow = false;
        nearMesh.visible = false;

        const farMesh = new THREE.Mesh(this.farGeo, this.farMat);
        farMesh.matrixAutoUpdate = false;
        farMesh.frustumCulled = false;
        farMesh.castShadow = false;
        farMesh.receiveShadow = false;
        farMesh.visible = false;

        this.group.add(nearMesh, farMesh);
        this.floatingTiles.push({
          ox,
          oz,
          lastNearX: Number.NaN,
          lastNearZ: Number.NaN,
          lastFarX: Number.NaN,
          lastFarZ: Number.NaN,
          nearMesh,
          farMesh,
        });
      }
    }

    this.lastStats.totalChunks = this.floatingTiles.length;
    this.group.visible = resolved.enabled && resolved.quality !== 'off';
  }

  private recomputeChunkBounds(brushArea?: TerrainBrushArea): void {
    const worldRadius = this.terrainWorldRadius;
    const texSize = this.terrainTexSize;
    const gridMax = texSize - 1;
    const data = this.terrainTexData;
    const brushPad = brushArea ? ('radius' in brushArea ? brushArea.radius : 0) + 12.0 : 0;
    const minBx = brushArea ? ('minX' in brushArea ? brushArea.minX - brushPad : brushArea.x - brushPad) : -Infinity;
    const maxBx = brushArea ? ('maxX' in brushArea ? brushArea.maxX + brushPad : brushArea.x + brushPad) : Infinity;
    const minBz = brushArea ? ('minZ' in brushArea ? brushArea.minZ - brushPad : brushArea.z - brushPad) : -Infinity;
    const maxBz = brushArea ? ('maxZ' in brushArea ? brushArea.maxZ + brushPad : brushArea.z + brushPad) : Infinity;

    let grassCells = 0;

    for (let gz = 0; gz < this.worldGridCols; gz++) {
      const minZ = this.worldGridOrigin + gz * GRASS_CHUNK_SIZE;
      const maxZ = minZ + GRASS_CHUNK_SIZE;
      for (let gx = 0; gx < this.worldGridCols; gx++) {
        const minX = this.worldGridOrigin + gx * GRASS_CHUNK_SIZE;
        const maxX = minX + GRASS_CHUNK_SIZE;
        const cellIdx = gz * this.worldGridCols + gx;

        if (
          maxX < -worldRadius ||
          minX > worldRadius ||
          maxZ < -worldRadius ||
          minZ > worldRadius
        ) {
          this.worldCellHasGrass[cellIdx] = 0;
          continue;
        }

        if (brushArea) {
          const outsideBrush =
            maxX < minBx ||
            minX > maxBx ||
            maxZ < minBz ||
            minZ > maxBz;
          if (outsideBrush) {
            if (this.worldCellHasGrass[cellIdx]) grassCells++;
            continue;
          }
        }

        const minCol = Math.max(
          0,
          Math.floor(((minX - 1.5 + worldRadius) / (2 * worldRadius)) * gridMax)
        );
        const maxCol = Math.min(
          gridMax,
          Math.ceil(((maxX + 1.5 + worldRadius) / (2 * worldRadius)) * gridMax)
        );
        const minRow = Math.max(
          0,
          Math.floor(((minZ - 1.5 + worldRadius) / (2 * worldRadius)) * gridMax)
        );
        const maxRow = Math.min(
          gridMax,
          Math.ceil(((maxZ + 1.5 + worldRadius) / (2 * worldRadius)) * gridMax)
        );

        let minY = Infinity;
        let maxY = -Infinity;
        let hasGrass = false;

        for (let row = minRow; row <= maxRow; row++) {
          const rowOff = row * texSize;
          for (let col = minCol; col <= maxCol; col++) {
            const o = (rowOff + col) * 4;
            const h = data[o];
            const mask = data[o + 1];
            if (mask >= 0.08) {
              hasGrass = true;
              if (h < minY) minY = h;
              if (h > maxY) maxY = h;
            }
          }
        }

        this.worldCellHasGrass[cellIdx] = hasGrass ? 1 : 0;
        if (hasGrass) {
          grassCells++;
          this.worldCellMinY[cellIdx] = minY - 0.5;
          this.worldCellMaxY[cellIdx] = maxY + this.maxBladeHeight + 0.75;
        }
      }
    }

    this.grassWorldCells = grassCells;
    this.lastStats.grassChunks = grassCells;
  }

  public updateTerrainData(
    rawTerrain: TerrainData,
    brushArea?: TerrainBrushArea,
    worldMapCtx?: GrassWorldMapMaskContext
  ): void {
    if (worldMapCtx) {
      this.worldMapCtx = worldMapCtx;
    }
    const terrain = ensureUpgradedTerrain(rawTerrain);
    if (terrain.size + 1 !== this.terrainTexSize) return;
    this.lastTerrainRef = terrain;

    if (this.buffersSharedFromCache) {
      this.terrainTexData = this.terrainTexData.slice();
      this.terrainTexHalfData = this.terrainTexHalfData.slice();
      this.groundColorData = this.groundColorData.slice();
      this.worldCellHasGrass = this.worldCellHasGrass.slice();
      this.worldCellMinY = this.worldCellMinY.slice();
      this.worldCellMaxY = this.worldCellMaxY.slice();
      (this.terrainTex.image as { data: Uint16Array }).data = this.terrainTexHalfData;
      (this.groundColorTex.image as { data: Uint8Array }).data = this.groundColorData;
      this.buffersSharedFromCache = false;
    }

    let bounds: { minRow: number; maxRow: number; minCol: number; maxCol: number } | undefined;
    if (brushArea) {
      const worldRadius = getTerrainRadius(terrain);
      const pad = ('radius' in brushArea ? brushArea.radius : 0) + 12.0;
      const minX = 'minX' in brushArea ? brushArea.minX : brushArea.x;
      const maxX = 'maxX' in brushArea ? brushArea.maxX : brushArea.x;
      const minZ = 'minZ' in brushArea ? brushArea.minZ : brushArea.z;
      const maxZ = 'maxZ' in brushArea ? brushArea.maxZ : brushArea.z;
      const size = terrain.size;
      bounds = {
        minCol: Math.max(0, Math.floor(((minX - pad + worldRadius) / (2 * worldRadius)) * size)),
        maxCol: Math.min(size, Math.ceil(((maxX + pad + worldRadius) / (2 * worldRadius)) * size)),
        minRow: Math.max(0, Math.floor(((minZ - pad + worldRadius) / (2 * worldRadius)) * size)),
        maxRow: Math.min(size, Math.ceil(((maxZ + pad + worldRadius) / (2 * worldRadius)) * size)),
      };
    }

    populateTerrainAndColorTextures(
      terrain,
      this.terrainTexData,
      this.groundColorData,
      this.densityBias,
      this.biomeGroundHex,
      this.biomeDetailHex,
      bounds,
      this.worldMapCtx,
      this.excludeRects
    );
    populatePresetStyleTextures(
      terrain,
      this.config,
      this.presetStyleData,
      this.presetColorData,
      this.groundColorData,
      bounds
    );
    packTerrainHalfFloat(this.terrainTexData, this.terrainTexHalfData, this.terrainTexSize, bounds);
    this.terrainTex.needsUpdate = true;
    this.groundColorTex.needsUpdate = true;
    this.presetStyleTex.needsUpdate = true;
    this.presetColorTex.needsUpdate = true;
    this.recomputeChunkBounds(brushArea);
    this.syncVisibility();
  }

  public syncVisibility(): void {
    const normalFactor = resolveNormalGrassDensityFactor(this.config);
    const hasPaintedStrips = Boolean(
      this.lastTerrainRef?.grassPresetGrid?.some((code) => code > 0)
    );
    this.group.visible =
      this.config.enabled &&
      this.config.quality !== 'off' &&
      (normalFactor > 0.01 || hasPaintedStrips);
  }

  public applyConfigUniforms(cfg?: Partial<GrassFieldConfig> | null): void {
    const resolved = resolveGrassConfig(cfg);
    this.config = resolved;
    const normalFactor = resolveNormalGrassDensityFactor(resolved);
    this.syncVisibility();
    const bladeH = THREE.MathUtils.clamp(resolved.bladeHeight, 0.08, 1.85);
    const bladeW = THREE.MathUtils.clamp(resolved.bladeWidth, 0.001, 0.14);
    const windStr = THREE.MathUtils.clamp(resolved.windWaveStrength, 0.1, 2.5);
    const tipGlow = THREE.MathUtils.clamp(resolved.tipGlow, 0, 1.4);
    const useDual = resolved.primaryColor || resolved.secondaryColor ? 1.0 : 0.0;
    const mixScale = THREE.MathUtils.clamp(resolved.mixNoiseScale ?? 1.0, 0.2, 3.0);
    const carex = THREE.MathUtils.clamp(resolved.carexMix ?? 0.28, 0.0, 1.0);
    const clump = THREE.MathUtils.clamp(resolved.tuftClumpiness ?? 0.36, 0.0, 1.0);
    const coverage = THREE.MathUtils.clamp((resolved.grassCoverage ?? 1.95) * normalFactor, 0.0, 2.8);

    for (const u of [this.nearUniforms, this.farUniforms]) {
      u.uBladeHeight.value = bladeH;
      u.uBladeWidth.value = bladeW;
      u.uWindWaveStrength.value = windStr;
      u.uTipGlow.value = tipGlow;
      u.uUseCustomDualTone.value = useDual;
      if (resolved.primaryColor) u.uPrimaryCol.value.set(resolved.primaryColor);
      if (resolved.secondaryColor) u.uSecondaryCol.value.set(resolved.secondaryColor);
      u.uMixNoiseScale.value = mixScale;
      u.uCarexMix.value = carex;
      u.uTuftClumpiness.value = clump;
      u.uGrassCoverage.value = coverage;
    }

    // Refresh per-cell painted grass strip styles live so editing a preset updates only its strips!
    if (this.lastTerrainRef) {
      if (this.buffersSharedFromCache) {
        this.groundColorData = this.groundColorData.slice();
        (this.groundColorTex.image as { data: Uint8Array }).data = this.groundColorData;
        this.buffersSharedFromCache = false;
      }
      populatePresetStyleTextures(
        this.lastTerrainRef,
        resolved,
        this.presetStyleData,
        this.presetColorData,
        this.groundColorData
      );
      this.presetStyleTex.needsUpdate = true;
      this.presetColorTex.needsUpdate = true;
      this.groundColorTex.needsUpdate = true;
    }
  }

  public setDynamicViewScale(scale: number): void {
    const clamped = THREE.MathUtils.clamp(scale, 0.52, 1.0);
    if (Math.abs(clamped - this.dynamicViewScale) < 0.02) return;
    this.dynamicViewScale = clamped;
    const vd = this.baseViewDist * clamped;
    this.viewDist = vd;
    this.nearEnd = vd * 0.64;
    this.farStart = vd * 0.44;

    this.nearUniforms.uLodOuterStart.value = vd * 0.48;
    this.nearUniforms.uLodOuterEnd.value = this.nearEnd;
    this.farUniforms.uLodInnerStart.value = this.farStart;
    this.farUniforms.uLodInnerEnd.value = vd * 0.60;
    this.farUniforms.uLodOuterStart.value = vd * 0.72;
    this.farUniforms.uLodOuterEnd.value = vd;
  }

  private updateTrailMap(
    elapsedTime: number,
    heroPosition?: THREE.Vector3 | null
  ): void {
    const dt = Math.min(0.1, Math.max(0, elapsedTime - this.trailDecayAccum));
    let dirty = false;

    // 1. Decay active trampled texels smoothly back upright (~5.5s recovery) at ~18Hz
    if (dt >= 0.055) {
      this.trailDecayAccum = elapsedTime;
      if (this.activeTrailIndices.length > 0) {
        const stepDown = Math.max(1, Math.round(dt * 44));
        for (let i = this.activeTrailIndices.length - 1; i >= 0; i--) {
          const pIdx = this.activeTrailIndices[i];
          const o = pIdx * 4;
          const next = Math.max(0, this.trailData[o] - stepDown);
          if (next !== this.trailData[o]) {
            this.trailData[o] = next;
            dirty = true;
          }
          if (next === 0) {
            this.inActiveTrail[pIdx] = 0;
            const last = this.activeTrailIndices.pop()!;
            if (i < this.activeTrailIndices.length) {
              this.activeTrailIndices[i] = last;
            }
          }
        }
      }
    }

    // 2. Stamp hero movement trail footprint into the active DataTexture
    if (this.config.interactiveParting && heroPosition) {
      const worldRadius = this.terrainWorldRadius;
      const hx = heroPosition.x;
      const hz = heroPosition.z;
      let moveDx = 0;
      let moveDz = 0;
      let movedSq = 1;
      if (this.hasPrevHero) {
        moveDx = hx - this.prevHeroX;
        moveDz = hz - this.prevHeroZ;
        movedSq = moveDx * moveDx + moveDz * moveDz;
      }
      this.prevHeroX = hx;
      this.prevHeroZ = hz;
      this.hasPrevHero = true;

      if (movedSq > 0.0002 && Math.abs(hx) < worldRadius && Math.abs(hz) < worldRadius) {
        const moveLen = Math.sqrt(movedSq);
        const dirX = moveDx / moveLen;
        const dirZ = moveDz / moveLen;
        const encG = Math.round((dirX * 0.5 + 0.5) * 255);
        const encB = Math.round((dirZ * 0.5 + 0.5) * 255);

        const texMax = TRAIL_TEX_SIZE - 1;
        const fx = ((hx + worldRadius) / (2 * worldRadius)) * texMax;
        const fz = ((hz + worldRadius) / (2 * worldRadius)) * texMax;
        const cx = Math.round(fx);
        const cz = Math.round(fz);
        const stampRad = 1; // ~1.25m per texel -> 3x3 soft footprint brush

        for (let dz = -stampRad; dz <= stampRad; dz++) {
          const rz = cz + dz;
          if (rz < 0 || rz >= TRAIL_TEX_SIZE) continue;
          for (let dx = -stampRad; dx <= stampRad; dx++) {
            const rx = cx + dx;
            if (rx < 0 || rx >= TRAIL_TEX_SIZE) continue;
            const d2 = dx * dx + dz * dz;
            if (d2 > 2) continue;
            const strength = d2 === 0 ? 235 : d2 === 1 ? 185 : 115;
            const pIdx = rz * TRAIL_TEX_SIZE + rx;
            const o = pIdx * 4;
            if (strength > this.trailData[o]) {
              this.trailData[o] = strength;
              this.trailData[o + 1] = encG;
              this.trailData[o + 2] = encB;
              dirty = true;
            } else if (this.trailData[o] > 40) {
              this.trailData[o + 1] = Math.round((this.trailData[o + 1] + encG) * 0.5);
              this.trailData[o + 2] = Math.round((this.trailData[o + 2] + encB) * 0.5);
              dirty = true;
            }
            if (this.inActiveTrail[pIdx] === 0 && this.trailData[o] > 0) {
              this.inActiveTrail[pIdx] = 1;
              this.activeTrailIndices.push(pIdx);
            }
          }
        }
      }
    } else {
      this.hasPrevHero = false;
    }

    if (dirty) {
      this.pendingTrailUpload = true;
    }
    if (
      this.pendingTrailUpload &&
      (this.lastTrailUploadTime < 0 || elapsedTime - this.lastTrailUploadTime >= 0.065)
    ) {
      this.trailTex.needsUpdate = true;
      this.pendingTrailUpload = false;
      this.lastTrailUploadTime = elapsedTime;
    }
  }

  public getCullingStats(): GrassCullingStats {
    return { ...this.lastStats };
  }

  public update(
    camera: THREE.PerspectiveCamera,
    sun: THREE.DirectionalLight,
    hemi: THREE.HemisphereLight,
    scene: THREE.Scene,
    elapsedTime: number,
    windFactor: number,
    heroPosition?: THREE.Vector3 | null
  ): void {
    if (!this.group.visible) return;

    this.updateTrailMap(elapsedTime, heroPosition);

    camera.updateMatrixWorld();
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    this._projScreenMatrix.multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse
    );
    const camWithDepth = camera as THREE.PerspectiveCamera & { reversedDepth?: boolean };
    this._frustum.setFromProjectionMatrix(
      this._projScreenMatrix,
      camera.coordinateSystem,
      camWithDepth.reversedDepth
    );

    const camX = camera.position.x;
    const camZ = camera.position.z;
    const snapCol = Math.floor((camX - this.worldGridOrigin) / GRASS_CHUNK_SIZE);
    const snapRow = Math.floor((camZ - this.worldGridOrigin) / GRASS_CHUNK_SIZE);

    const maxDistCutoff = this.viewDist + 5.0;
    const nearCutoff = this.nearEnd + 5.0;
    const farMinCutoff = Math.max(0, this.farStart - 5.0);
    const padXZ = 1.25;

    let visibleNearChunks = 0;
    let visibleFarChunks = 0;
    let culledChunks = 0;

    for (let i = 0; i < this.floatingTiles.length; i++) {
      const tile = this.floatingTiles[i];
      const gx = snapCol + tile.ox;
      const gz = snapRow + tile.oz;

      if (gx < 0 || gx >= this.worldGridCols || gz < 0 || gz >= this.worldGridCols) {
        tile.nearMesh.visible = false;
        tile.farMesh.visible = false;
        culledChunks++;
        continue;
      }

      const cellIdx = gz * this.worldGridCols + gx;
      if (this.worldCellHasGrass[cellIdx] === 0) {
        tile.nearMesh.visible = false;
        tile.farMesh.visible = false;
        culledChunks++;
        continue;
      }

      const minX = this.worldGridOrigin + gx * GRASS_CHUNK_SIZE;
      const minZ = this.worldGridOrigin + gz * GRASS_CHUNK_SIZE;
      const maxX = minX + GRASS_CHUNK_SIZE;
      const maxZ = minZ + GRASS_CHUNK_SIZE;

      const closestX = camX < minX ? minX : camX > maxX ? maxX : camX;
      const closestZ = camZ < minZ ? minZ : camZ > maxZ ? maxZ : camZ;
      const minDistXZ = Math.hypot(camX - closestX, camZ - closestZ);

      if (minDistXZ > maxDistCutoff) {
        tile.nearMesh.visible = false;
        tile.farMesh.visible = false;
        culledChunks++;
        continue;
      }

      this._tileBox.min.set(minX - padXZ, this.worldCellMinY[cellIdx], minZ - padXZ);
      this._tileBox.max.set(maxX + padXZ, this.worldCellMaxY[cellIdx], maxZ + padXZ);
      if (!this._frustum.intersectsBox(this._tileBox)) {
        tile.nearMesh.visible = false;
        tile.farMesh.visible = false;
        culledChunks++;
        continue;
      }

      const farX = Math.abs(camX - minX) > Math.abs(camX - maxX) ? minX : maxX;
      const farZ = Math.abs(camZ - minZ) > Math.abs(camZ - maxZ) ? minZ : maxZ;
      const maxDistXZ = Math.hypot(camX - farX, camZ - farZ);

      const showNear = minDistXZ <= nearCutoff;
      const showFar = maxDistXZ >= farMinCutoff && minDistXZ <= maxDistCutoff;

      if (showNear) {
        if (tile.lastNearX !== minX || tile.lastNearZ !== minZ) {
          tile.nearMesh.position.set(minX, 0, minZ);
          tile.nearMesh.updateMatrix();
          tile.nearMesh.updateMatrixWorld(true);
          tile.lastNearX = minX;
          tile.lastNearZ = minZ;
        }
        tile.nearMesh.visible = true;
        visibleNearChunks++;
      } else {
        tile.nearMesh.visible = false;
      }

      if (showFar) {
        if (tile.lastFarX !== minX || tile.lastFarZ !== minZ) {
          tile.farMesh.position.set(minX, 0, minZ);
          tile.farMesh.updateMatrix();
          tile.farMesh.updateMatrixWorld(true);
          tile.lastFarX = minX;
          tile.lastFarZ = minZ;
        }
        tile.farMesh.visible = true;
        visibleFarChunks++;
      } else {
        tile.farMesh.visible = false;
      }

      if (!showNear && !showFar) culledChunks++;
    }

    this.lastStats.grassChunks = this.grassWorldCells;
    this.lastStats.visibleNearChunks = visibleNearChunks;
    this.lastStats.visibleFarChunks = visibleFarChunks;
    this.lastStats.culledChunks = culledChunks;
    this.lastStats.activeInstances =
      visibleNearChunks * this.nearInstancesPerChunk +
      visibleFarChunks * this.farInstancesPerChunk;

    if (visibleNearChunks === 0 && visibleFarChunks === 0) return;

    this._sunDir.copy(sun.position).sub(sun.target.position);
    if (this._sunDir.lengthSq() < 0.0001) {
      this._sunDir.set(0.4, 0.75, 0.5);
    }
    this._sunDir.normalize();

    const fog = scene.fog;
    let fogMode = 0.0;
    let fogDensity = 0.002;
    let fogNear = 50;
    let fogFar = 220;
    if (fog instanceof THREE.FogExp2) {
      fogMode = 2.0;
      fogDensity = fog.density;
    } else if (fog instanceof THREE.Fog) {
      fogMode = 1.0;
      fogNear = fog.near;
      fogFar = fog.far;
    }

    const heroOn = Boolean(this.config.interactiveParting && heroPosition);
    const botwU = getSharedBotwUniforms();
    const fogBundle = scene.userData?.botwFogUniforms as BotwFogUniformBundle | undefined;

    const applyUniforms = (u: GrassMaterialBundle['uniforms']) => {
      u.uCameraPos.value.copy(camera.position);
      u.uTime.value = elapsedTime;
      u.uWindStrength.value = windFactor;
      u.uSunDir.value.copy(this._sunDir);
      u.uSunColor.value.copy(sun.color);
      u.uSunIntensity.value = sun.intensity;
      u.uSkyColor.value.copy(hemi.color);
      u.uGroundHemiColor.value.copy(hemi.groundColor);
      u.uHemiIntensity.value = hemi.intensity;
      u.uFogMode.value = fogMode;
      u.uFogDensity.value = fogDensity;
      u.uFogNear.value = fogNear;
      u.uFogFar.value = Math.max(fogFar, fogNear + 0.01);
      if (fog) {
        u.uFogColor.value.copy(fog.color);
      }
      if (fogBundle) {
        u.uHeightFogDensity.value = fogBundle.uHeightFogDensity.value;
        u.uHeightFogLevel.value = fogBundle.uHeightFogLevel.value;
        u.uSunInscatterColor.value.copy(fogBundle.uSunInscatterColor.value);
        u.uSunInscatterStrength.value = fogBundle.uSunInscatterStrength.value;
      }
      u.uShadowCoolColor.value.copy(botwU.uShadowCoolColor.value);
      u.uShadowLiftStrength.value = botwU.uShadowLiftStrength.value;
      u.uRimStrength.value = botwU.uRimStrength.value;
      u.uHeroActive.value = heroOn ? 1.0 : 0.0;
      if (heroPosition) {
        u.uHeroPos.value.copy(heroPosition);
      }
    };

    if (visibleNearChunks > 0) applyUniforms(this.nearUniforms);
    if (visibleFarChunks > 0) applyUniforms(this.farUniforms);
  }

  public dispose(): void {
    this.terrainTex.dispose();
    this.groundColorTex.dispose();
    this.presetStyleTex.dispose();
    this.presetColorTex.dispose();
    this.trailTex.dispose();
    this.nearGeo.dispose();
    this.farGeo.dispose();
    this.nearBaseBlade.dispose();
    this.farBaseBlade.dispose();
    this.nearMat.dispose();
    this.farMat.dispose();
    this.floatingTiles.length = 0;
    this.activeTrailIndices.length = 0;
  }
}

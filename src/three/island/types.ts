import * as THREE from 'three';
import {
  type BatchEntryRef,
} from '../foliage/batchedScatterBuilder';
import type {
  CustomAssetMeta,
  DirtAndRoadConfig,
  GameLevel,
  MountainProfileConfig,
  ProceduralTerrainConfig,
  RockSizeClass,
  SurfaceVineStroke,
  TerrainData,
  TerrainQualityTier,
  TerrainTexturePaletteSettings,
  WaterBodyConfig,
  WorldMapData,
} from '../../types/maker';
import {
  ChunkedTerrainSystem,
} from '../world/chunkedTerrainSystem';
import {
  StylizedGrassSystem,
} from '../world/stylizedGrassSystem';
import {
  VolumetricAtmosphereSystem,
} from '../world/volumetricAtmosphereSystem';

export interface TorchLightHandle {
  light: THREE.PointLight;
  baseIntensity: number;
  phase: number;
}

export interface ChoppableTreeHandle {
  id: string;
  kind: 'pine' | 'oak' | 'birch';
  x: number;
  y: number;
  z: number;
  size: number;
  rotation: number;
  colorHex: string;
  instanceIndex: number;
  meshes: THREE.InstancedMesh[];
  batchedEntries?: BatchEntryRef[];
  baseScale?: number;
  treeGroup?: THREE.Group;
  canopyPuffMeshes?: THREE.InstancedMesh[];
  canopyPuffIndices?: number[];
  canopyPuffLocalMatrices?: THREE.Matrix4[];
  hp: number;
  maxHp: number;
  chopped: boolean;
  shakeTimer: number;
  shakeDirX: number;
  shakeDirZ: number;
  hasFruit?: boolean;
  fruitCount?: number;
  fruitLabel?: string;
  fruitMeshes?: THREE.InstancedMesh[];
  fruitStemMesh?: THREE.InstancedMesh | null;
  fruitHolder?: THREE.Group;
  fruitInstanceRange?: {
    start: number;
    count: number;
    localAppleMatrices: THREE.Matrix4[];
    localStemMatrices: THREE.Matrix4[];
  };
  fruitTotalInstances?: number;
  fruitPickedCount?: number;
  /** World-space Y offset from tree base (tr.y) to the bottom/top of its raised canopy. */
  canopyBottomOffsetY?: number;
  canopyTopOffsetY?: number;
}

export interface HarvestableScatterHandle {
  id: string;
  scatterKind: 'mushroom' | 'berryBush' | 'bush' | 'fern' | 'broadleaf' | 'flower' | 'rock';
  rockClass?: RockSizeClass;
  x: number;
  y: number;
  z: number;
  size: number;
  collected: boolean;
  hp?: number;
  maxHp?: number;
  batchedEntries: BatchEntryRef[];
  group?: THREE.Object3D;
}

export interface WorldMapRenderContext {
  worldMap?: WorldMapData;
  mode: 'worldMap' | 'land';
  activeRegionCode?: number;
  activeRegionOrigin?: [number, number];
}

export interface RiverSwimSplineSample {
  x: number;
  z: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  safeHalfW: number;
  safeLeft: number;
  safeRight: number;
  bedY: number;
}

export interface RiverSwimSpline {
  samples: RiverSwimSplineSample[];
  length: number;
  isLoop: boolean;
  levelY: number;
  halfWidth: number;
  terrain: TerrainData;
}

export interface RiverFishHandle {
  group: THREE.Group;
  bodyGroup: THREE.Group;
  midBodyGroup: THREE.Group;
  tailGroup: THREE.Group;
  pectoralL?: THREE.Object3D;
  pectoralR?: THREE.Object3D;
  spline: RiverSwimSpline;
  riverPoints: [number, number][];
  baseProgress: number;
  speed: number;
  lateralOffset: number;
  depthY: number;
  phase: number;
  // Stateful smooth swimming kinematics
  s: number;
  dir: 1 | -1;
  wx: number;
  wy: number;
  wz: number;
  yaw: number;
  yawRate: number;
  pitch: number;
  roll: number;
  currentSpeed: number;
  cruiseSpeed: number;
  cyclePeriod: number;
  swimPhase: number;
  lat: number;
  targetLat: number;
  latTimer: number;
  depthOffset: number;
  targetDepthOffset: number;
  lastElapsed: number;
}

export interface CaveDripRuntimeHandle {
  dropMesh: THREE.Mesh;
  rippleMesh: THREE.Mesh;
  startY: number;
  endY: number;
  x: number;
  z: number;
  speed: number;
  phase: number;
}

export interface CaveBatRuntimeHandle {
  caveId: string;
  group: THREE.Group;
  leftWing: THREE.Object3D;
  rightWing: THREE.Object3D;
  leftWingOuter?: THREE.Object3D;
  rightWingOuter?: THREE.Object3D;
  baseScale?: number;
  roostPos: [number, number, number];
  roostWorldPos: [number, number, number];
  scareRadius: number;
  phase: number;
  state: 'hanging' | 'flying';
  scareTime: number;
  flightDir: [number, number, number];
}

export interface CaveInteractiveHandles {
  drips: CaveDripRuntimeHandle[];
  bats: CaveBatRuntimeHandle[];
  xRayOverlays?: THREE.Object3D[];
}

export interface IslandSceneHandles {
  group: THREE.Group;
  timeUniform: { value: number };
  windUniform: { value: number };
  customScatterGroups: THREE.Group;
  torchLights: TorchLightHandle[];
  flameMeshes: { mesh: THREE.Object3D; baseY: number; phase: number }[];
  riverFish?: RiverFishHandle[];
  caveInteractiveHandles?: CaveInteractiveHandles;
  choppableTrees: ChoppableTreeHandle[];
  harvestableScatter: HarvestableScatterHandle[];
  terrainMesh?: THREE.Object3D;
  chunkedTerrain?: ChunkedTerrainSystem;
  terrainRenderSize?: number;
  terrainWorldRadius?: number;
  grassSystem?: StylizedGrassSystem;
  waterDepthTex?: THREE.DataTexture;
  waterDepthTexData?: Float32Array;
  waterDepthTexHalfData?: Uint16Array;
  waterDepthTexSize?: number;
  pendingFoliagePromise?: Promise<void>;
  updateMountainUniforms?: (cfg?: MountainProfileConfig) => void;
  updateProceduralUniforms?: (cfg?: ProceduralTerrainConfig) => void;
  updateTerrainQualityUniforms?: (tier: TerrainQualityTier) => void;
  updateDirtUniforms?: (cfg?: DirtAndRoadConfig) => void;
  updateTexturePaletteUniforms?: (cfg?: TerrainTexturePaletteSettings) => void;
  updateUnderlayerUniforms?: (contrast?: number, coverage?: number) => void;
  setCaveXRayMode?: (enabled: boolean) => void;
  updateCavesInPlace?: (level: GameLevel) => void;
  reseatScatterInPlace?: (
    level: GameLevel,
    customAssets: CustomAssetMeta[],
    signal?: AbortSignal
  ) => Promise<void>;
  setSceneryVisible?: (visible: boolean) => void;
  updateWaterBodiesUniforms?: (bodies?: WaterBodyConfig[], selectedWaterBodyId?: string | null) => void;
  rebuildWaterBodiesInPlace?: (bodies?: WaterBodyConfig[], selectedWaterBodyId?: string | null) => void;
  refreshWaterDepthInPlace?: (terrain: TerrainData) => void;
  updateWorldMapUniforms?: (ctx?: WorldMapRenderContext) => void;
  updateTallGrassColor?: (hex?: string) => void;
  updateGrassEcosystemInPlace?: (nextLevel: GameLevel) => void;
  updateSurfaceVinesInPlace?: (strokes?: SurfaceVineStroke[]) => void;
  volumetricAtmosphere?: VolumetricAtmosphereSystem;
}

export interface BuildIslandMeshOptions {
  deferFoliage?: boolean;
  deferFoliageSignal?: AbortSignal;
  onDeferredBatchReady?: (obj: THREE.Object3D) => Promise<void> | void;
  worldMapContext?: WorldMapRenderContext;
  terrainQuality?: TerrainQualityTier;
}

export interface ComputedAtmosphere {
  zenithColor: THREE.Color;
  midColor: THREE.Color;
  horizonColor: THREE.Color;
  fogColor: THREE.Color;
  sunColor: THREE.Color;
  sunIntensity: number;
  sunPos: THREE.Vector3;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  nightFactor: number;
  envIntensity: number;
  warmGlow: number;
}

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type {
  BuildingMaterialId,
  BuildingStylePackId,
  BuilderHudSnapshot,
  CottageInteractAction,
  CottagePieceCategory,
  CottagePieceId,
  CottageResourceCost,
  CustomAssetMeta,
  PieceSurfaceTreatment,
  PlayerBuildingConfig,
  PlayerBuiltPiece,
  PlayerCottageCluster,
  PlayerVillageSaveData,
  SeasonId,
  SurfaceBrushKind,
  SurfaceDetailPoint,
  SurfaceDetailStroke,
} from '../../types/maker';
import { DEFAULT_SURFACE_TREATMENT } from '../../types/maker';
import {
  COTTAGE_PIECES,
  COTTAGE_PIECE_BY_ID,
  COTTAGE_WOODLAND_NAMES,
  RESOURCE_DISPLAY_NAMES,
  STYLE_PACK_BY_ID,
  WOODLAND_VILLAGER_PROFILES,
  getDefaultMaterialForPieceInPack,
} from '../../data/cottageBuildingCatalog';
import { HANKLIN_VILLAGE_LAYOUT_VERSION } from '../../data/floatingIslandVillageBlueprint';
import {
  buildCottagePieceMesh,
  getSharedTexturedVertexColorMaterialFor,
  getSharedVertexColorMaterialFor,
  hashPieceSeed,
  resolvePlayerPiecesCollision,
  samplePlayerPieceSurfaceY,
  updatePooledCottageGlowMaterials,
} from './cottageBuilderMeshes';
import {
  applyDoorOpenAnimation,
  applyMeshSurfaceGrungeAndWeathering,
  createCustomBuildingSurfaceMaterial,
  sampleCobbleRoadCreviceFactor,
  sampleMaterialBumpLuminance,
  WORLD_TEX_TILE_METERS,
  type DoorAnimationControl,
} from './buildingBlocks';
import { buildSurfaceDetailStrokeMesh } from './architecturalElements';
import { buildMiniVillagerFigure } from '../procedural/rpgBuildings';
import type { CustomModelInstance } from '../rendering/gltfAssetManager';
import { applyBotwStyleToObject } from '../rendering/botwStyleUtils';
import type { WalkInBuildingSpec } from '../../utils/terrain';
import { AudioEngine } from '../../utils/audio/audio';

const STORAGE_KEY = 'maker.playerBuilds.v1';
const EXT_ARCH_STORAGE_KEY = 'maker.playerExtArch.v1';
const SURFACE_DETAILS_STORAGE_KEY = 'maker.playerSurfaceDetails.v1';

// Module-scoped zero-GC scratch objects
const _raycaster = new THREE.Raycaster();
const _ndcVec = new THREE.Vector2();
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _hitPoint = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _tmpVec = new THREE.Vector3();
const _tmpBox = new THREE.Box3();
const _tmpPartBox = new THREE.Box3();

export interface InteractivePieceTarget {
  id: string;
  pieceId: CottagePieceId;
  label: string;
  action: CottageInteractAction;
  promptText: string;
  isOpen?: boolean;
  targetX: number;
  targetY: number;
  targetZ: number;
  facingYaw: number;
}

interface PlacedEntry {
  piece: PlayerBuiltPiece;
  mesh: THREE.Group;
  proxy: THREE.Mesh;
  baseY: number;
  settleT: number; // 0 -> 1 elastic settle
  roofFade: number; // 0 opaque -> 1 faded
  glowMeshes: THREE.Mesh[];
  lanternLocalOffsets: THREE.Vector3[];
  hearthFireGroup: THREE.Group | null;
  spinningWaterwheel: THREE.Object3D | null;
  bellowsPivot: THREE.Object3D | null;
  fountainStream: THREE.Object3D | null;
  swayNodes: THREE.Object3D[];
  chimneyWorldPos: THREE.Vector3 | null;
}

interface DustPuff {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  active: boolean;
}

interface SmokePuff {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  active: boolean;
  startScale: number;
}

interface VillageResident {
  clusterId: string;
  name: string;
  role: string;
  greetings: string[];
  greetingIndex: number;
  root: THREE.Group;
  head: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  torso: THREE.Group;
  customInst?: CustomModelInstance;
  x: number;
  y: number;
  z: number;
  yaw: number;
  homeX: number;
  homeZ: number;
  waypoints: [number, number][];
  waypointIdx: number;
  pauseTimer: number;
  walkPhase: number;
  waveFactor: number;
}

export interface PlayerBuildingCallbacks {
  sampleGroundY: (x: number, z: number) => number;
  canAfford: (costs: CottageResourceCost[]) => { ok: boolean; missingText: string | null };
  spendResources: (costs: CottageResourceCost[]) => boolean;
  refundResources: (costs: CottageResourceCost[]) => void;
  onHudChange: (snapshot: BuilderHudSnapshot, clusters: PlayerCottageCluster[]) => void;
  onCottageCompleted?: (cluster: PlayerCottageCluster) => void;
  onToast?: (message: string) => void;
}

type RoofHandleKind = 'widthPos' | 'widthNeg' | 'lengthPos' | 'lengthNeg' | 'heightPos';
type MoveHandleKind = 'moveX' | 'moveY' | 'moveZ' | 'moveXZ' | 'rotateY';

type UndoEntry =
  | { type: 'place'; piece: PlayerBuiltPiece }
  | { type: 'remove'; piece: PlayerBuiltPiece }
  | { type: 'modify'; piece: PlayerBuiltPiece }
  | { type: 'addStroke'; stroke: SurfaceDetailStroke }
  | { type: 'removeStrokes'; strokes: SurfaceDetailStroke[] }
  | { type: 'replaceStrokes'; previousStrokes: SurfaceDetailStroke[] }
  | {
      type: 'paintPieces';
      items: Array<{
        id: string;
        material: BuildingMaterialId;
        surfaceTreatment?: PieceSurfaceTreatment;
      }>;
    }
  | {
      type: 'paintExternals';
      items: Array<{
        id: string;
        material: BuildingMaterialId | null;
        surfaceTreatment?: PieceSurfaceTreatment;
      }>;
    };

interface RoofMetrics {
  kind: 'pitched' | 'conical';
  width: number;
  length: number;
  height: number;
  halfSpan?: number;
  radius?: number;
  eaveY: number;
  peakY: number;
}

interface GhostTransform {
  x: number;
  y: number;
  z: number;
  rotationDeg: number;
  slopeRad: number;
  valid: boolean;
  status: 'valid' | 'blocked' | 'insufficient';
  reason: string | null;
  snappedLabel: string | null;
  isUpperStory?: boolean;
  attachedToRoofId?: string;
  attachedToTurretId?: string;
  roofAttachAnchor?: PlayerBuiltPiece['roofAttachAnchor'];
  inheritedMaterial?: BuildingMaterialId;
  customDimensions?: { width: number; length: number; height: number };
  roofWingMaterial?: BuildingMaterialId;
  roofDropDepth?: number;
  hasFlowerBox?: boolean;
  depthOffset?: number;
  flipElement?: boolean;
  beamThickness?: number;
}

interface CopiedPieceTemplate {
  pieceId: CottagePieceId;
  material: BuildingMaterialId;
  stylePackId: BuildingStylePackId;
  rotationDeg: number;
  variantSeed: number;
  scale: number;
  hasFlowerBox?: boolean;
  customDimensions?: { width: number; length: number; height: number };
  roofWingMaterial?: BuildingMaterialId;
  roofDropDepth?: number;
  depthOffset?: number;
  flipElement?: boolean;
  beamThickness?: number;
  surfaceTreatment?: PieceSurfaceTreatment;
  label: string;
}

interface ExternalArchTarget {
  id: string;
  buildingId: string;
  buildingName: string;
  partId: string;
  partLabel: string;
  role: 'wall' | 'roof' | 'stone' | 'trim' | 'door' | 'sign' | 'floor';
  isExterior: boolean;
  meshes: THREE.Mesh[];
  originalMaterials: (THREE.Material | THREE.Material[])[];
  material: BuildingMaterialId | null;
  surfaceTreatment?: PieceSurfaceTreatment;
}

interface ExternalBuildingRecord {
  id: string;
  name: string;
  rootObject: THREE.Object3D;
  walkInSpec?: WalkInBuildingSpec;
  partIds: string[];
  centerX: number;
  centerY: number;
  centerZ: number;
  spanRadius: number;
}

interface ExternalArchSavedPart {
  material: BuildingMaterialId | null;
  surfaceTreatment?: PieceSurfaceTreatment;
}

function loadSavedExternalArch(storageSubKey: string): Record<string, ExternalArchSavedPart> {
  try {
    const raw = window.localStorage.getItem(EXT_ARCH_STORAGE_KEY);
    if (!raw) return {};
    const map = JSON.parse(raw) as Record<string, Record<string, ExternalArchSavedPart>>;
    return map[storageSubKey] ?? {};
  } catch {
    return {};
  }
}

function persistSavedExternalArch(
  storageSubKey: string,
  parts: Record<string, ExternalArchSavedPart>
): void {
  try {
    const raw = window.localStorage.getItem(EXT_ARCH_STORAGE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, Record<string, ExternalArchSavedPart>>) : {};
    map[storageSubKey] = parts;
    window.localStorage.setItem(EXT_ARCH_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

function loadSavedSurfaceStrokes(storageSubKey: string): SurfaceDetailStroke[] {
  try {
    const raw = window.localStorage.getItem(SURFACE_DETAILS_STORAGE_KEY);
    if (!raw) return [];
    const map = JSON.parse(raw) as Record<string, SurfaceDetailStroke[]>;
    const list = map[storageSubKey];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function persistSavedSurfaceStrokes(storageSubKey: string, strokes: SurfaceDetailStroke[]): void {
  try {
    const raw = window.localStorage.getItem(SURFACE_DETAILS_STORAGE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, SurfaceDetailStroke[]>) : {};
    map[storageSubKey] = strokes;
    window.localStorage.setItem(SURFACE_DETAILS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

function disposeObject3D(obj: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry && !mesh.geometry.userData?.isSharedPooledGeometry) {
      geometries.add(mesh.geometry);
    }
    if (mesh.material) {
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((m) => {
          if (!m.userData?.isSharedPooledMaterial) materials.add(m);
        });
      } else if (!mesh.material.userData?.isSharedPooledMaterial) {
        materials.add(mesh.material);
      }
    }
  });
  geometries.forEach((g) => g.dispose());
  materials.forEach((m) => m.dispose());
}

function loadSavedVillage(storageSubKey: string): PlayerVillageSaveData | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, PlayerVillageSaveData>;
    return map[storageSubKey] ?? null;
  } catch {
    return null;
  }
}

function persistSavedVillage(storageSubKey: string, data: PlayerVillageSaveData): void {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, PlayerVillageSaveData>) : {};
    map[storageSubKey] = data;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota / private mode errors gracefully
  }
}

export class PlayerBuildingRuntime {
  private scene: THREE.Scene;
  private rootGroup: THREE.Group;
  private piecesGroup: THREE.Group;
  private surfaceDetailsGroup: THREE.Group;
  private staticBatchGroup: THREE.Group;
  private staticOpaqueBundle: THREE.Group;
  private proxyGroup: THREE.Group;
  private residentsGroup: THREE.Group;
  private fxGroup: THREE.Group;

  private projectId: string;
  private levelId: string;
  private storageSubKey: string;
  private config: PlayerBuildingConfig;
  private cb: PlayerBuildingCallbacks;

  private entries = new Map<string, PlacedEntry>();
  private proxyMeshes: THREE.Mesh[] = [];
  private externalBuildings = new Map<string, ExternalBuildingRecord>();
  private externalTargets = new Map<string, ExternalArchTarget>();
  private externalPickMeshes: THREE.Mesh[] = [];
  private externalSavedOverrides: Record<string, ExternalArchSavedPart> = {};
  private openedDoors = new Set<string>();
  private clusters: PlayerCottageCluster[] = [];
  private cottageNames: Record<string, string> = {};
  private celebratedClusterKeys = new Set<string>();
  private residents = new Map<string, VillageResident>();

  // Performance batching & cached runtime index arrays (eliminates per-frame GC & full-village scans)
  private staticBatchDirty = true;
  private lastBatchedEditKey = '';
  private hiddenBatchedMeshes: THREE.Object3D[] = [];
  private staticShadowBatches: Array<{ mesh: THREE.Mesh; cx: number; cz: number; r: number }> = [];
  private indexCachesDirty = true;
  private solidPiecesCache: PlayerBuiltPiece[] = [];
  private walkablePiecesCache: PlayerBuiltPiece[] = [];
  private settlingEntriesCache: PlacedEntry[] = [];
  private doorEntriesCache: PlacedEntry[] = [];
  private customGlowEntriesCache: PlacedEntry[] = [];
  private hearthEntriesCache: PlacedEntry[] = [];
  private mechanicalEntriesCache: PlacedEntry[] = [];
  private lanternEntriesCache: PlacedEntry[] = [];
  private swayEntriesCache: PlacedEntry[] = [];
  private chimneyEntriesCache: PlacedEntry[] = [];
  private interactiveEntriesCache: PlacedEntry[] = [];

  // Builder state
  private active = false;
  private birdEye = false;
  private detachedCam = true;
  private navigateMode = false;
  private removeMode = false;
  private copyMode = false;
  private resizeMode = false;
  private moveMode = false;
  private paintMode = false;
  private selectedPaintId: string | null = null;
  private selectedExternalId: string | null = null;
  private selectedClusterId: string | null = null;
  private paintOutline: THREE.LineSegments;
  private activeSurfaceTreatment: PieceSurfaceTreatment = { ...DEFAULT_SURFACE_TREATMENT };
  private freePlace = false;
  private selectedCategory: CottagePieceCategory = 'structure';
  private selectedPieceId: CottagePieceId = 'cottageFoundation';
  private selectedMaterial: BuildingMaterialId = 'mossyFieldstone';
  private stylePackId: BuildingStylePackId = 'woodlandCottage';
  private rotationDeg = 0;
  private elevationStep = 0;
  private variantSeed = 1;
  private undoStack: UndoEntry[] = [];

  // Copy & Paste clipboard + pasted brush overrides + architectural element defaults
  private clipboard: CopiedPieceTemplate | null = null;
  private hoveredCopyId: string | null = null;
  private activeCustomDimensions?: { width: number; length: number; height: number };
  private activeRoofWingMaterial?: BuildingMaterialId;
  private activeHasFlowerBox?: boolean;
  private previewFlipElement = false;
  private previewDepthOffset = 0;
  private previewBeamThickness = 0.16;

  // Freestyle 3D Surface Detail Brushes (clumped moss, ivy vines, crevice weeds, 3D cracks, chips, paint chips & path brushes)
  private surfaceStrokes: SurfaceDetailStroke[] = [];
  private strokeMeshes = new Map<string, THREE.Group>();
  private cobbleKeysByStroke = new Map<string, Set<string>>();
  private activeSurfaceBrush: SurfaceBrushKind | null = null;
  private surfaceBrushSize = 0.55;
  private surfaceBrushDensity = 0.85;
  private surfaceBrushCreviceLock = true;
  private groundPickTargets: THREE.Object3D[] = [];
  private activeBrushStroke: SurfaceDetailStroke | null = null;
  private eraseDragSnapshot: SurfaceDetailStroke[] | null = null;
  private eraseDragDidChange = false;
  private brushDragLastPt = new THREE.Vector3();
  private brushDragLastRebuildAt = 0;
  private brushHoverRing: THREE.Mesh;

  // Roof interactive 3D resize handles & drag state
  private selectedRoofId: string | null = null;
  private resizeHandlesGroup: THREE.Group;
  private handleVisualMeshes = new Map<RoofHandleKind, THREE.Mesh>();
  private handlePickMeshes: THREE.Mesh[] = [];
  private resizeOutline: THREE.LineSegments;
  private handleMatDefault: THREE.MeshStandardMaterial;
  private handleMatHover: THREE.MeshStandardMaterial;
  private handleMatActive: THREE.MeshStandardMaterial;
  private hoveredHandleKind: RoofHandleKind | null = null;
  private activeDragHandle: RoofHandleKind | null = null;
  private dragStartDims = { width: 2.35, length: 2.24, height: 1.48 };
  private dragStartPos: [number, number, number] = [0, 0, 0];
  private dragStartWorldPt = new THREE.Vector3();
  private dragPlane = new THREE.Plane();
  private dragLastRebuildAt = 0;
  private dragStartSnapshot: PlayerBuiltPiece | null = null;

  // Interactive 3D Move Gizmo (X / Y / Z axes + XZ free horizontal handle, X-ray visible through objects)
  private selectedMoveId: string | null = null;
  private moveGizmoGroup: THREE.Group;
  private moveOutline: THREE.LineSegments;
  private moveAxisMeshes = new Map<MoveHandleKind, THREE.Mesh[]>();
  private movePickMeshes: THREE.Mesh[] = [];
  private moveAxisMatDefault = new Map<MoveHandleKind, THREE.MeshBasicMaterial>();
  private moveAxisMatHover = new Map<MoveHandleKind, THREE.MeshBasicMaterial>();
  private hoveredMoveHandle: MoveHandleKind | null = null;
  private activeMoveHandle: MoveHandleKind | null = null;
  private moveDragAxisDir = new THREE.Vector3();
  private moveDragAnchorWorld = new THREE.Vector3();
  private moveDragStartT = 0;
  private moveDragStartYaw = 0;
  private moveDragStartAngle = 0;
  private moveDragOriginPos: [number, number, number] = [0, 0, 0];
  private moveDragSnapshot: PlayerBuiltPiece | null = null;

  // Keyboard precision block-nudge state (directional keys move piece while hero stays stationary)
  private manualNudgeActive = false;
  private manualPos = new THREE.Vector3();

  // Ghost & highlight visuals
  private ghostGroup: THREE.Group | null = null;
  private ghostSignature = '';
  private ghostMatValid: THREE.MeshStandardMaterial;
  private ghostMatInvalid: THREE.MeshStandardMaterial;
  private alignRing: THREE.Mesh;
  private removeOutline: THREE.LineSegments;
  private copyOutline: THREE.LineSegments;
  private hoveredRemoveId: string | null = null;
  private ghostTransform: GhostTransform = {
    x: 0,
    y: 0,
    z: 0,
    rotationDeg: 0,
    slopeRad: 0,
    valid: true,
    status: 'valid',
    reason: null,
    snappedLabel: null,
  };

  // Roof auto-fade state
  private insideClusterId: string | null = null;
  private insideCottageName: string | null = null;

  // Detached Build Camera & Bird's-Eye orbit/pan/zoom state
  public buildCamTarget = new THREE.Vector3();
  public buildCamYaw = 0.65;
  public buildCamPitch = 0.52;
  public buildCamDistance = 12.5;
  public buildCamHeightOffset = 1.15;
  public birdEyeTargetX = 0;
  public birdEyeTargetZ = 0;
  public birdEyeYaw = 0.65;
  public birdEyeDistance = 18;
  public birdEyePitch = 0.92;

  // Pooled dust & chimney smoke
  private dustPool: DustPuff[] = [];
  private smokePool: SmokePuff[] = [];
  private smokeEmitAccum = 0;
  private sharedDustGeo: THREE.BufferGeometry;
  private sharedSmokeGeo: THREE.BufferGeometry;
  private sharedProxyMat: THREE.MeshBasicMaterial;
  // Pooled dynamic lights for dusk/night lanterns & seasonal hearths
  private lampLightPool: THREE.PointLight[] = [];
  private hearthLightPool: THREE.PointLight[] = [];
  private _lampCandidates: { x: number; y: number; z: number; distSq: number }[] = [];
  private _hearthCandidates: { x: number; y: number; z: number; distSq: number }[] = [];
  private _lightScanAccum = 99;
  private _lightScanHeroX = NaN;
  private _lightScanHeroZ = NaN;

  // 2D Spatial Hash Grids (8m cells) for O(1) collision & Foot-IK walkable surface queries
  private readonly spatialCellSize = 8;
  private solidSpatialGrid = new Map<number, PlayerBuiltPiece[]>();
  private walkableSpatialGrid = new Map<number, PlayerBuiltPiece[]>();

  // Cached screen pointer NDC & camera
  private lastNdcX = 0;
  private lastNdcY = 0;
  private hasPointerAim = false;
  private lastCamera: THREE.Camera | null = null;

  private customAssets?: CustomAssetMeta[];

  constructor(options: {
    scene: THREE.Scene;
    projectId: string;
    levelId: string;
    config: PlayerBuildingConfig;
    initialPromotedPieces?: PlayerBuiltPiece[];
    customAssets?: CustomAssetMeta[];
    callbacks: PlayerBuildingCallbacks;
  }) {
    this.scene = options.scene;
    this.projectId = options.projectId;
    this.levelId = options.levelId;
    this.customAssets = options.customAssets;
    this.storageSubKey = `${options.projectId}::${options.levelId}`;
    this.config = { ...options.config };
    this.stylePackId = options.config.defaultStylePack ?? 'woodlandCottage';
    this.selectedMaterial = getDefaultMaterialForPieceInPack(this.selectedPieceId, this.stylePackId);
    this.cb = options.callbacks;

    this.rootGroup = new THREE.Group();
    this.rootGroup.name = 'PlayerVillageRoot';
    this.piecesGroup = new THREE.Group();
    this.piecesGroup.name = 'PlayerVillageDynamicPieces';
    this.surfaceDetailsGroup = new THREE.Group();
    this.surfaceDetailsGroup.name = 'PlayerVillageSurfaceDetails';
    this.staticBatchGroup = new THREE.Group();
    this.staticBatchGroup.name = 'PlayerVillageStaticBatch';
    this.staticOpaqueBundle = new THREE.Group();
    this.staticOpaqueBundle.name = 'PlayerVillageStaticOpaqueBundle';
    this.staticBatchGroup.add(this.staticOpaqueBundle);
    this.proxyGroup = new THREE.Group();
    this.proxyGroup.name = 'PlayerVillageBuildProxies';
    this.proxyGroup.visible = false;
    this.residentsGroup = new THREE.Group();
    this.residentsGroup.name = 'PlayerVillageResidents';
    this.fxGroup = new THREE.Group();
    this.fxGroup.name = 'PlayerVillageFX';
    this.rootGroup.add(
      this.piecesGroup,
      this.surfaceDetailsGroup,
      this.staticBatchGroup,
      this.proxyGroup,
      this.residentsGroup,
      this.fxGroup
    );
    this.scene.add(this.rootGroup);

    const brushRingGeo = new THREE.RingGeometry(0.84, 1.0, 28);
    this.brushHoverRing = new THREE.Mesh(
      brushRingGeo,
      new THREE.MeshBasicMaterial({
        color: '#74B44B',
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        depthWrite: false,
        depthTest: false,
      })
    );
    this.brushHoverRing.renderOrder = 1001;
    this.brushHoverRing.visible = false;
    this.rootGroup.add(this.brushHoverRing);

    this.ghostMatValid = new THREE.MeshStandardMaterial({
      color: '#E8A849',
      emissive: '#B8741E',
      emissiveIntensity: 0.42,
      transparent: true,
      opacity: 0.54,
      depthWrite: false,
      roughness: 0.55,
    });
    this.ghostMatValid.userData.isSharedPooledMaterial = true;
    this.ghostMatInvalid = new THREE.MeshStandardMaterial({
      color: '#E05A47',
      emissive: '#8C2719',
      emissiveIntensity: 0.48,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      roughness: 0.55,
    });
    this.ghostMatInvalid.userData.isSharedPooledMaterial = true;

    const ringGeo = new THREE.RingGeometry(0.95, 1.12, 28);
    ringGeo.rotateX(-Math.PI / 2);
    this.alignRing = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: '#F2B857',
        transparent: true,
        opacity: 0.58,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.alignRing.visible = false;
    this.rootGroup.add(this.alignRing);

    const outlineGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
    this.removeOutline = new THREE.LineSegments(
      outlineGeo,
      new THREE.LineBasicMaterial({ color: '#FF6B57', transparent: true, opacity: 0.95 })
    );
    this.removeOutline.visible = false;
    this.rootGroup.add(this.removeOutline);

    this.copyOutline = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)),
      new THREE.LineBasicMaterial({ color: '#4FD1C5', transparent: true, opacity: 0.95 })
    );
    this.copyOutline.visible = false;
    this.rootGroup.add(this.copyOutline);

    this.paintOutline = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)),
      new THREE.LineBasicMaterial({ color: '#F6C166', transparent: true, opacity: 0.95, depthTest: false })
    );
    this.paintOutline.renderOrder = 999;
    this.paintOutline.visible = false;
    this.rootGroup.add(this.paintOutline);

    // 3D Roof Drag-to-Resize Gizmos (5 glowing golden handles + roof wireframe outline, X-ray visible through objects)
    this.resizeHandlesGroup = new THREE.Group();
    this.resizeHandlesGroup.visible = false;
    this.resizeHandlesGroup.renderOrder = 998;
    this.rootGroup.add(this.resizeHandlesGroup);

    this.handleMatDefault = new THREE.MeshStandardMaterial({
      color: '#F2B857',
      emissive: '#B87216',
      emissiveIntensity: 0.72,
      roughness: 0.32,
      metalness: 0.15,
      transparent: true,
      opacity: 0.94,
      depthTest: false,
      depthWrite: false,
    });
    this.handleMatHover = new THREE.MeshStandardMaterial({
      color: '#FFE299',
      emissive: '#E09F3E',
      emissiveIntensity: 1.15,
      roughness: 0.25,
      metalness: 0.2,
      transparent: true,
      opacity: 1.0,
      depthTest: false,
      depthWrite: false,
    });
    this.handleMatActive = new THREE.MeshStandardMaterial({
      color: '#FFF6D6',
      emissive: '#F5B841',
      emissiveIntensity: 1.4,
      roughness: 0.2,
      metalness: 0.25,
      transparent: true,
      opacity: 1.0,
      depthTest: false,
      depthWrite: false,
    });

    const resizeOutlineGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
    this.resizeOutline = new THREE.LineSegments(
      resizeOutlineGeo,
      new THREE.LineBasicMaterial({
        color: '#F2B857',
        transparent: true,
        opacity: 0.78,
        depthTest: false,
        depthWrite: false,
      })
    );
    this.resizeOutline.renderOrder = 998;
    this.resizeHandlesGroup.add(this.resizeOutline);

    const handleKinds: RoofHandleKind[] = ['widthPos', 'widthNeg', 'lengthPos', 'lengthNeg', 'heightPos'];
    const handlePickMat = new THREE.MeshBasicMaterial({ visible: false });
    const pickSphereGeo = new THREE.SphereGeometry(0.44, 8, 8);
    for (const kind of handleKinds) {
      const visGeo =
        kind === 'heightPos'
          ? new THREE.OctahedronGeometry(0.24, 0)
          : new THREE.BoxGeometry(0.32, 0.24, 0.32);
      const vis = new THREE.Mesh(visGeo, this.handleMatDefault);
      vis.renderOrder = 1000;
      vis.userData.roofHandleKind = kind;
      this.resizeHandlesGroup.add(vis);
      this.handleVisualMeshes.set(kind, vis);

      const pick = new THREE.Mesh(pickSphereGeo, handlePickMat);
      pick.userData.roofHandleKind = kind;
      this.resizeHandlesGroup.add(pick);
      this.handlePickMeshes.push(pick);
    }

    // 3D X-Ray Move Gizmo (Red X, Green Y, Blue Z arrows + Gold XZ center diamond, visible through any object)
    this.moveGizmoGroup = new THREE.Group();
    this.moveGizmoGroup.visible = false;
    this.moveGizmoGroup.renderOrder = 998;
    this.rootGroup.add(this.moveGizmoGroup);

    this.moveOutline = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)),
      new THREE.LineBasicMaterial({
        color: '#FACC15',
        transparent: true,
        opacity: 0.96,
        depthTest: false,
        depthWrite: false,
      })
    );
    const yellowFill = new THREE.Mesh(
      new THREE.BoxGeometry(1.01, 1.01, 1.01),
      new THREE.MeshBasicMaterial({
        color: '#FACC15',
        transparent: true,
        opacity: 0.16,
        depthTest: false,
        depthWrite: false,
      })
    );
    yellowFill.renderOrder = 997;
    this.moveOutline.add(yellowFill);
    this.moveOutline.renderOrder = 998;
    this.moveGizmoGroup.add(this.moveOutline);

    const axisConfigs: { kind: MoveHandleKind; color: string; hoverColor: string }[] = [
      { kind: 'moveX', color: '#F25F5C', hoverColor: '#FF9A98' },
      { kind: 'moveY', color: '#68D968', hoverColor: '#B2F5B2' },
      { kind: 'moveZ', color: '#56A3FF', hoverColor: '#A6D0FF' },
      { kind: 'moveXZ', color: '#F2B857', hoverColor: '#FFF0C2' },
      { kind: 'rotateY', color: '#C78BFF', hoverColor: '#EAD4FF' },
    ];
    const shaftGeo = new THREE.CylinderGeometry(0.052, 0.052, 1.32, 10);
    const coneGeo = new THREE.ConeGeometry(0.145, 0.36, 12);
    const axisPickGeo = new THREE.CylinderGeometry(0.28, 0.28, 1.85, 8);
    const centerOrbGeo = new THREE.OctahedronGeometry(0.26, 0);
    const centerRingGeo = new THREE.RingGeometry(0.32, 0.4, 24);
    centerRingGeo.rotateX(-Math.PI / 2);
    const centerPickGeo = new THREE.SphereGeometry(0.42, 8, 8);
    const rotArcGeo = new THREE.TorusGeometry(1.42, 0.048, 10, 28, Math.PI * 0.8);
    const rotPickGeo = new THREE.TorusGeometry(1.42, 0.25, 8, 20, Math.PI * 0.8);

    for (const cfg of axisConfigs) {
      const baseMat = new THREE.MeshBasicMaterial({
        color: cfg.color,
        transparent: true,
        opacity: 0.94,
        depthTest: false,
        depthWrite: false,
      });
      const hoverMat = new THREE.MeshBasicMaterial({
        color: cfg.hoverColor,
        transparent: true,
        opacity: 1.0,
        depthTest: false,
        depthWrite: false,
      });
      this.moveAxisMatDefault.set(cfg.kind, baseMat);
      this.moveAxisMatHover.set(cfg.kind, hoverMat);

      if (cfg.kind === 'moveXZ') {
        const orb = new THREE.Mesh(centerOrbGeo, baseMat);
        orb.renderOrder = 1003;
        const ring = new THREE.Mesh(
          centerRingGeo,
          new THREE.MeshBasicMaterial({
            color: cfg.color,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.85,
            depthTest: false,
            depthWrite: false,
          })
        );
        ring.renderOrder = 1001;
        this.moveGizmoGroup.add(orb, ring);
        this.moveAxisMeshes.set(cfg.kind, [orb, ring]);

        const pick = new THREE.Mesh(centerPickGeo, handlePickMat);
        pick.userData.moveHandleKind = cfg.kind;
        this.moveGizmoGroup.add(pick);
        this.movePickMeshes.push(pick);
      } else if (cfg.kind === 'rotateY') {
        const rotHolder = new THREE.Group();
        const arcMesh = new THREE.Mesh(rotArcGeo, baseMat);
        arcMesh.rotation.set(Math.PI / 2, 0, Math.PI * 0.85);
        arcMesh.renderOrder = 1002;
        const pick = new THREE.Mesh(rotPickGeo, handlePickMat);
        pick.rotation.set(Math.PI / 2, 0, Math.PI * 0.85);
        pick.userData.moveHandleKind = cfg.kind;

        rotHolder.add(arcMesh, pick);
        this.moveGizmoGroup.add(rotHolder);
        this.moveAxisMeshes.set(cfg.kind, [arcMesh]);
        this.movePickMeshes.push(pick);
      } else {
        const axisHolder = new THREE.Group();
        const shaft = new THREE.Mesh(shaftGeo, baseMat);
        shaft.position.y = 0.72;
        shaft.renderOrder = 1002;
        const tip = new THREE.Mesh(coneGeo, baseMat);
        tip.position.y = 1.52;
        tip.renderOrder = 1002;
        const pick = new THREE.Mesh(axisPickGeo, handlePickMat);
        pick.position.y = 0.94;
        pick.userData.moveHandleKind = cfg.kind;

        axisHolder.add(shaft, tip, pick);
        if (cfg.kind === 'moveX') {
          axisHolder.rotation.z = -Math.PI / 2;
        } else if (cfg.kind === 'moveZ') {
          axisHolder.rotation.x = Math.PI / 2;
        }
        this.moveGizmoGroup.add(axisHolder);
        this.moveAxisMeshes.set(cfg.kind, [shaft, tip]);
        this.movePickMeshes.push(pick);
      }
    }

    this.sharedProxyMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    this.sharedDustGeo = new THREE.DodecahedronGeometry(0.14, 0);
    this.sharedSmokeGeo = new THREE.DodecahedronGeometry(0.22, 1);

    for (let i = 0; i < 32; i++) {
      const m = new THREE.Mesh(
        this.sharedDustGeo,
        new THREE.MeshStandardMaterial({
          color: '#DFD2BC',
          transparent: true,
          opacity: 0.72,
          roughness: 0.95,
          depthWrite: false,
        })
      );
      m.visible = false;
      this.fxGroup.add(m);
      this.dustPool.push({ mesh: m, vx: 0, vy: 0, vz: 0, age: 0, maxAge: 0.5, active: false });
    }

    for (let i = 0; i < 48; i++) {
      const m = new THREE.Mesh(
        this.sharedSmokeGeo,
        new THREE.MeshStandardMaterial({
          color: '#EFEAE2',
          transparent: true,
          opacity: 0.42,
          roughness: 0.96,
          depthWrite: false,
        })
      );
      m.visible = false;
      this.fxGroup.add(m);
      this.smokePool.push({
        mesh: m,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        maxAge: 3.4,
        active: false,
        startScale: 0.65,
      });
    }

    for (let i = 0; i < 6; i++) {
      const pl = new THREE.PointLight('#FFB45E', 0, 11.5, 1.6);
      this.fxGroup.add(pl);
      this.lampLightPool.push(pl);
      this._lampCandidates.push({ x: 0, y: 0, z: 0, distSq: Infinity });
    }
    for (let i = 0; i < 3; i++) {
      const hl = new THREE.PointLight('#FF7D2C', 0, 11.5, 1.6);
      this.fxGroup.add(hl);
      this.hearthLightPool.push(hl);
      this._hearthCandidates.push({ x: 0, y: 0, z: 0, distSq: Infinity });
    }

    // Load saved village & external architectural surface customizations
    this.externalSavedOverrides = loadSavedExternalArch(this.storageSubKey);
    const saved = loadSavedVillage(this.storageSubKey);
    const hasInitialRhv = Boolean(options.initialPromotedPieces?.some((p) => p.id.startsWith('rhv_')));
    const rhvLayoutKey = `maker.rhvLayoutVersion::${this.storageSubKey}`;
    let storedRhvVersion = 0;
    try {
      storedRhvVersion = Number(localStorage.getItem(rhvLayoutKey) || '0');
    } catch {
      storedRhvVersion = 0;
    }

    if (saved && Array.isArray(saved.pieces)) {
      this.cottageNames = { ...(saved.cottageNames ?? {}) };
      const savedHasRhv = saved.pieces.some((p) => p.id.startsWith('rhv_'));
      const savedHasOldUnscaledRhv = saved.pieces.some(
        (p) =>
          p.id.startsWith('rhv_') &&
          ((p.pieceId === 'villageEntranceArch' && p.worldPos[0] > -52) ||
            (p.pieceId === 'cottageFoundation' && (p.scale ?? 1) < 1.5))
      );
      const shouldRefreshRhv =
        hasInitialRhv && (storedRhvVersion < HANKLIN_VILLAGE_LAYOUT_VERSION || savedHasOldUnscaledRhv);

      if (shouldRefreshRhv && options.initialPromotedPieces) {
        // Keep all custom player-built pieces intact while refreshing built-in rhv_* village template pieces
        const customSavedPieces = saved.pieces.filter((p) => !p.id.startsWith('rhv_'));
        for (const p of customSavedPieces) {
          if (COTTAGE_PIECE_BY_ID[p.pieceId]) {
            this.spawnPieceEntry(p, false);
          }
        }
        for (const p of options.initialPromotedPieces) {
          if (!p.id.startsWith('rhv_') || !COTTAGE_PIECE_BY_ID[p.pieceId]) continue;
          const overlapsCustom = customSavedPieces.some(
            (ep) => Math.hypot(ep.worldPos[0] - p.worldPos[0], ep.worldPos[2] - p.worldPos[2]) < 2.2
          );
          if (!overlapsCustom) {
            this.spawnPieceEntry({ ...p }, false);
          }
        }
        try {
          localStorage.setItem(rhvLayoutKey, String(HANKLIN_VILLAGE_LAYOUT_VERSION));
        } catch {
          // ignore storage quota
        }
        this.saveAll();
      } else {
        for (const p of saved.pieces) {
          if (COTTAGE_PIECE_BY_ID[p.pieceId]) {
            this.spawnPieceEntry(p, false);
          }
        }
        // One-time merge for newly introduced Hanklin Village template pieces on pre-existing saves without rhv_*
        if (options.initialPromotedPieces && options.initialPromotedPieces.length > 0 && !savedHasRhv) {
          const rhvSyncKey = `maker.rhvMerged.v1::${this.storageSubKey}`;
          let alreadySynced = false;
          try {
            alreadySynced = localStorage.getItem(rhvSyncKey) === '1';
          } catch {
            alreadySynced = false;
          }
          if (!alreadySynced) {
            let mergedAny = false;
            for (const p of options.initialPromotedPieces) {
              if (!p.id.startsWith('rhv_') || !COTTAGE_PIECE_BY_ID[p.pieceId]) continue;
              const overlapsExisting = saved.pieces.some(
                (ep) =>
                  Math.hypot(ep.worldPos[0] - p.worldPos[0], ep.worldPos[2] - p.worldPos[2]) < 2.2
              );
              if (!overlapsExisting) {
                this.spawnPieceEntry({ ...p }, false);
                mergedAny = true;
              }
            }
            try {
              localStorage.setItem(rhvSyncKey, '1');
              localStorage.setItem(rhvLayoutKey, String(HANKLIN_VILLAGE_LAYOUT_VERSION));
            } catch {
              // ignore storage quota
            }
            if (mergedAny) {
              this.saveAll();
            }
          }
        }
      }
    } else if (options.initialPromotedPieces && options.initialPromotedPieces.length > 0) {
      for (const p of options.initialPromotedPieces) {
        if (COTTAGE_PIECE_BY_ID[p.pieceId]) {
          this.spawnPieceEntry({ ...p }, false);
        }
      }
      if (hasInitialRhv) {
        try {
          localStorage.setItem(rhvLayoutKey, String(HANKLIN_VILLAGE_LAYOUT_VERSION));
        } catch {
          // ignore storage quota
        }
      }
    }

    // Load saved 3D freestyle surface detail strokes (moss, ivy, crevice weeds, cracks, chips)
    const savedStrokes = loadSavedSurfaceStrokes(this.storageSubKey);
    for (const stroke of savedStrokes) {
      this.surfaceStrokes.push(stroke);
      this.spawnStrokeMesh(stroke);
    }

    this.recomputeClusters(false);
    this.rebuildIndexCaches();
    this.rebuildStaticBatch();
    this.emitHud();
  }

  public isActive(): boolean {
    return this.active;
  }

  public isBirdEye(): boolean {
    return this.active && this.birdEye;
  }

  public isCameraDetached(): boolean {
    return this.active && (this.detachedCam || this.birdEye);
  }

  public isNavigateMode(): boolean {
    return this.active && this.navigateMode;
  }

  public getPieces(): PlayerBuiltPiece[] {
    const out: PlayerBuiltPiece[] = [];
    this.entries.forEach((e) => out.push({ ...e.piece }));
    return out;
  }

  public sampleGroundY(x: number, z: number): number {
    return this.cb.sampleGroundY(x, z);
  }

  /**
   * Returns true if world point (x, y, z) is sheltered underneath any placed roof piece
   * (used to prevent rain/snow particles from falling inside roofed buildings).
   */
  public isPointUnderRoof(x: number, y: number, z: number): boolean {
    let sheltered = false;
    this.entries.forEach((entry) => {
      if (sheltered) return;
      const p = entry.piece;
      const def = COTTAGE_PIECE_BY_ID[p.pieceId];
      if (!def?.isRoof) return;
      const s = Math.max(0.25, p.scale || 1);
      const rw = (p.customDimensions?.width ?? def.footprint[0]) * s;
      const rl = (p.customDimensions?.length ?? def.footprint[2]) * s;
      const rh = (p.customDimensions?.height ?? def.footprint[1]) * s;
      if (y > p.worldPos[1] + rh + 0.5 || y < p.worldPos[1] - 9.0) return;
      const dx = x - p.worldPos[0];
      const dz = z - p.worldPos[2];
      const rad = -((p.rotationDeg || 0) * Math.PI) / 180;
      const lx = dx * Math.cos(rad) - dz * Math.sin(rad);
      const lz = dx * Math.sin(rad) + dz * Math.cos(rad);
      if (Math.abs(lx) <= rw * 0.52 && Math.abs(lz) <= rl * 0.52) {
        sheltered = true;
      }
    });
    return sheltered;
  }

  /**
   * Replaces or appends a batch of handcrafted PlayerBuiltPiece elements (from Building Maker AI)
   * piece-by-piece into the live scene, cleanly removing previous AI pieces when !keepExisting
   * so old walls never overlap new doorways.
   */
  public appendBuiltPieces(pieces: PlayerBuiltPiece[], keepExisting = true): number {
    if (!keepExisting) {
      const oldAiIds: string[] = [];
      this.entries.forEach((_, id) => {
        if (id.startsWith('ai_bldg_')) oldAiIds.push(id);
      });
      for (const id of oldAiIds) {
        this.removePieceInternal(id, false, false);
      }
    }
    let added = 0;
    for (const p of pieces) {
      if (!COTTAGE_PIECE_BY_ID[p.pieceId]) continue;
      this.spawnPieceEntry({ ...p }, false);
      added++;
    }
    if (added > 0 || !keepExisting) {
      this.saveAll();
      this.recomputeClusters(true);
      this.rebuildIndexCaches();
      this.rebuildStaticBatch();
      this.emitHud();
    }
    return added;
  }

  public getClusters(): PlayerCottageCluster[] {
    return this.clusters;
  }

  public setActive(
    nextActive: boolean,
    heroX?: number,
    heroZ?: number,
    heroYaw?: number,
    heroY?: number
  ): void {
    if (this.active === nextActive) return;
    this.active = nextActive;
    this.proxyGroup.visible = nextActive;
    if (!nextActive) {
      this.birdEye = false;
      this.navigateMode = false;
      this.paintMode = false;
      this.removeMode = false;
      this.copyMode = false;
      this.resizeMode = false;
      this.moveMode = false;
      this.activeSurfaceBrush = null;
      this.activeBrushStroke = null;
      this.brushHoverRing.visible = false;
      this.selectedRoofId = null;
      this.selectedMoveId = null;
      this.selectedPaintId = null;
      this.selectedExternalId = null;
      this.selectedClusterId = null;
      this.hoveredHandleKind = null;
      this.activeDragHandle = null;
      this.hoveredMoveHandle = null;
      this.activeMoveHandle = null;
      this.hoveredRemoveId = null;
      this.hoveredCopyId = null;
      this.manualNudgeActive = false;
      if (this.ghostGroup) this.ghostGroup.visible = false;
      this.alignRing.visible = false;
      this.removeOutline.visible = false;
      this.copyOutline.visible = false;
      this.paintOutline.visible = false;
      this.resizeHandlesGroup.visible = false;
      this.moveGizmoGroup.visible = false;
    } else {
      // Auto-detach camera around the current structure or hero view when Build Mode engages
      this.detachedCam = true;
      this.navigateMode = false;
      this.copyMode = false;
      this.hoveredCopyId = null;
      this.copyOutline.visible = false;
      this.focusStructure(heroX, heroY, heroZ, heroYaw);
      this.ensureGhostMesh();
      this.updateResizeHandles();
      this.updateMoveGizmo();
    }
    this.emitHud();
  }

  public toggleActive(heroX: number, heroZ: number, heroYaw: number, heroY?: number): boolean {
    this.setActive(!this.active, heroX, heroZ, heroYaw, heroY);
    return this.active;
  }

  public focusStructure(heroX?: number, heroY?: number, heroZ?: number, camYaw?: number): void {
    let targetX = heroX ?? 0;
    let targetZ = heroZ ?? 0;
    let targetY = heroY ?? this.cb.sampleGroundY(targetX, targetZ);
    let targetDist = 11.5;

    // When a hero position is supplied, look at whichever village structure (built cluster or walk-in building)
    // is closest to the hero — or keep focus right where the hero is standing if none is immediate.
    let bestExt: ExternalBuildingRecord | null = null;
    let bestExtDist = Infinity;
    this.externalBuildings.forEach((rec) => {
      const d =
        heroX !== undefined && heroZ !== undefined
          ? Math.hypot(rec.centerX - heroX, rec.centerZ - heroZ)
          : 0;
      if (d < bestExtDist) {
        bestExtDist = d;
        bestExt = rec;
      }
    });

    let bestCluster: PlayerCottageCluster | null = null;
    let bestClusterDist = Infinity;
    for (const c of this.clusters) {
      const d =
        heroX !== undefined && heroZ !== undefined
          ? Math.hypot(c.centerX - heroX, c.centerZ - heroZ)
          : (c.isComplete ? 0 : 4) - c.pieceIds.length * 0.1;
      if (d < bestClusterDist) {
        bestClusterDist = d;
        bestCluster = c;
      }
    }

    const useExternal =
      bestExt !== null &&
      (bestCluster === null || bestExtDist < bestClusterDist);

    if (heroX !== undefined && heroZ !== undefined) {
      // Only frame the nearby building if the player is reasonably near it; otherwise keep current hero position
      const nearestDist = useExternal ? bestExtDist : bestClusterDist;
      if (useExternal && bestExt && nearestDist < 18) {
        const ext = bestExt as ExternalBuildingRecord;
        targetX = ext.centerX;
        targetZ = ext.centerZ;
        targetY = ext.centerY;
        targetDist = THREE.MathUtils.clamp(ext.spanRadius * 2.0 + 5.5, 9.5, 24.0);
      } else if (!useExternal && bestCluster && nearestDist < 18) {
        targetX = bestCluster.centerX;
        targetZ = bestCluster.centerZ;
        const spanX = Math.max(2.5, bestCluster.maxX - bestCluster.minX);
        const spanZ = Math.max(2.5, bestCluster.maxZ - bestCluster.minZ);
        const rad = Math.hypot(spanX, spanZ) * 0.5;
        targetY = bestCluster.floorY + 1.25;
        targetDist = THREE.MathUtils.clamp(rad * 2.0 + 5.8, 9.5, 24.0);
      } else {
        targetY += 1.4;
      }
    } else if (useExternal && bestExt) {
      const ext = bestExt as ExternalBuildingRecord;
      targetX = ext.centerX;
      targetZ = ext.centerZ;
      targetY = ext.centerY;
      targetDist = THREE.MathUtils.clamp(ext.spanRadius * 2.0 + 5.5, 9.5, 24.0);
    } else if (bestCluster) {
      targetX = bestCluster.centerX;
      targetZ = bestCluster.centerZ;
      const spanX = Math.max(2.5, bestCluster.maxX - bestCluster.minX);
      const spanZ = Math.max(2.5, bestCluster.maxZ - bestCluster.minZ);
      const rad = Math.hypot(spanX, spanZ) * 0.5;
      targetY = bestCluster.floorY + 1.25;
      targetDist = THREE.MathUtils.clamp(rad * 2.0 + 5.8, 9.5, 24.0);
    } else if (this.entries.size > 0) {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      this.entries.forEach((e) => {
        const [wx, wy, wz] = e.piece.worldPos;
        if (wx < minX) minX = wx;
        if (wx > maxX) maxX = wx;
        if (wy < minY) minY = wy;
        if (wy > maxY) maxY = wy;
        if (wz < minZ) minZ = wz;
        if (wz > maxZ) maxZ = wz;
      });
      targetX = (minX + maxX) * 0.5;
      targetZ = (minZ + maxZ) * 0.5;
      targetY = (minY + maxY) * 0.5 + 0.8;
      const rad = Math.hypot(maxX - minX, maxZ - minZ) * 0.5;
      targetDist = THREE.MathUtils.clamp(rad * 1.9 + 6.0, 9.5, 25.0);
    } else {
      targetY += 1.15;
    }

    const gy = this.cb.sampleGroundY(targetX, targetZ);
    this.buildCamHeightOffset = THREE.MathUtils.clamp(targetY - gy, 0.5, 6.5);
    this.buildCamTarget.set(targetX, gy + this.buildCamHeightOffset, targetZ);
    this.birdEyeTargetX = targetX;
    this.birdEyeTargetZ = targetZ;
    if (camYaw !== undefined) {
      this.buildCamYaw = camYaw;
      this.birdEyeYaw = camYaw;
    }
    this.buildCamPitch = this.birdEye ? 0.92 : 0.52;
    this.buildCamDistance = this.birdEye ? Math.max(16.5, targetDist) : targetDist;
    this.birdEyeDistance = this.buildCamDistance;
  }

  public setDetachedCam(
    nextDetached: boolean,
    heroX?: number,
    heroY?: number,
    heroZ?: number,
    camYaw?: number
  ): void {
    if (!this.active) return;
    if (this.detachedCam === nextDetached) return;
    this.detachedCam = nextDetached;
    if (!nextDetached) {
      this.birdEye = false;
    } else {
      this.focusStructure(heroX, heroY, heroZ, camYaw);
    }
    this.emitHud();
  }

  public toggleDetachedCam(
    heroX?: number,
    heroY?: number,
    heroZ?: number,
    camYaw?: number
  ): boolean {
    this.setDetachedCam(!this.detachedCam, heroX, heroY, heroZ, camYaw);
    return this.detachedCam;
  }

  public setBirdEye(nextBirdEye: boolean, heroX?: number, heroZ?: number, camYaw?: number): void {
    if (!this.active) return;
    if (this.birdEye === nextBirdEye) return;
    this.birdEye = nextBirdEye;
    if (nextBirdEye) {
      this.detachedCam = true;
      if (this.entries.size === 0 && heroX !== undefined && heroZ !== undefined) {
        const gy = this.cb.sampleGroundY(heroX, heroZ);
        this.buildCamTarget.set(heroX, gy + 1.1, heroZ);
        this.birdEyeTargetX = heroX;
        this.birdEyeTargetZ = heroZ;
      }
      if (camYaw !== undefined && this.entries.size === 0) {
        this.buildCamYaw = camYaw;
        this.birdEyeYaw = camYaw;
      }
      this.buildCamPitch = 0.94;
      this.buildCamDistance = Math.max(16.5, this.buildCamDistance);
      this.birdEyeDistance = this.buildCamDistance;
    } else {
      this.buildCamPitch = 0.52;
      this.buildCamDistance = THREE.MathUtils.clamp(this.buildCamDistance, 6.5, 16.0);
    }
    this.emitHud();
  }

  public toggleBirdEye(heroX: number, heroZ: number, camYaw: number): boolean {
    this.setBirdEye(!this.birdEye, heroX, heroZ, camYaw);
    return this.birdEye;
  }

  public setNavigateMode(next: boolean): void {
    this.navigateMode = next;
    if (next) {
      this.detachedCam = true;
      this.activeSurfaceBrush = null;
      this.brushHoverRing.visible = false;
      this.paintMode = false;
      this.removeMode = false;
      this.copyMode = false;
      this.resizeMode = false;
      this.moveMode = false;
      this.selectedRoofId = null;
      this.selectedMoveId = null;
      this.hoveredHandleKind = null;
      this.activeDragHandle = null;
      this.hoveredMoveHandle = null;
      this.activeMoveHandle = null;
      this.hoveredRemoveId = null;
      this.hoveredCopyId = null;
      this.manualNudgeActive = false;
      if (this.ghostGroup) this.ghostGroup.visible = false;
      this.alignRing.visible = false;
      this.removeOutline.visible = false;
      this.copyOutline.visible = false;
      this.resizeHandlesGroup.visible = false;
      this.moveGizmoGroup.visible = false;
      this.updatePaintOutline();
    } else if (this.active && !this.removeMode && !this.copyMode && !this.resizeMode && !this.moveMode && !this.paintMode && !this.activeSurfaceBrush) {
      this.ensureGhostMesh();
    }
    this.emitHud();
  }

  public toggleNavigateMode(): void {
    this.setNavigateMode(!this.navigateMode);
  }

  public setRemoveMode(next: boolean): void {
    this.removeMode = next;
    this.hoveredRemoveId = null;
    this.manualNudgeActive = false;
    if (next) {
      this.activeSurfaceBrush = null;
      this.brushHoverRing.visible = false;
      this.paintMode = false;
      this.navigateMode = false;
      this.resizeMode = false;
      this.moveMode = false;
      this.copyMode = false;
      this.hoveredCopyId = null;
      this.copyOutline.visible = false;
      this.selectedRoofId = null;
      this.selectedMoveId = null;
      this.resizeHandlesGroup.visible = false;
      this.moveGizmoGroup.visible = false;
      if (this.ghostGroup) this.ghostGroup.visible = false;
      this.alignRing.visible = false;
    } else {
      this.removeOutline.visible = false;
      if (this.active && !this.navigateMode && !this.moveMode && !this.resizeMode && !this.paintMode && !this.activeSurfaceBrush) this.ensureGhostMesh();
    }
    this.emitHud();
  }

  public toggleRemoveMode(): void {
    this.setRemoveMode(!this.removeMode);
  }

  public setCopyMode(next: boolean): void {
    this.copyMode = next;
    this.hoveredCopyId = null;
    this.manualNudgeActive = false;
    if (next) {
      this.activeSurfaceBrush = null;
      this.brushHoverRing.visible = false;
      this.paintMode = false;
      this.navigateMode = false;
      this.removeMode = false;
      this.resizeMode = false;
      this.moveMode = false;
      this.removeOutline.visible = false;
      this.resizeHandlesGroup.visible = false;
      this.moveGizmoGroup.visible = false;
      if (this.ghostGroup) this.ghostGroup.visible = false;
      this.alignRing.visible = false;
    } else {
      this.copyOutline.visible = false;
      if (this.active && !this.navigateMode && !this.removeMode && !this.resizeMode && !this.moveMode && !this.activeSurfaceBrush) {
        this.ensureGhostMesh();
      }
    }
    this.emitHud();
  }

  public toggleCopyMode(): void {
    const activeSelId = this.moveMode ? this.selectedMoveId : this.selectedRoofId;
    if (!this.copyMode && activeSelId && this.entries.has(activeSelId)) {
      const sel = this.entries.get(activeSelId)!;
      if (this.copyEntryToClipboard(sel)) {
        this.pasteFromClipboard(false);
        return;
      }
    }
    this.setCopyMode(!this.copyMode);
  }

  private copyEntryToClipboard(entry: PlacedEntry): boolean {
    const def = COTTAGE_PIECE_BY_ID[entry.piece.pieceId];
    if (!def) return false;
    const dims = entry.piece.customDimensions;
    const dimTag = dims
      ? ` (${dims.width.toFixed(1)}×${dims.height.toFixed(1)}m)`
      : '';
    this.clipboard = {
      pieceId: entry.piece.pieceId,
      material: entry.piece.material,
      stylePackId: entry.piece.stylePackId,
      rotationDeg: ((Math.round(entry.piece.rotationDeg) % 360) + 360) % 360,
      variantSeed: entry.piece.variantSeed,
      scale: entry.piece.scale || 1,
      hasFlowerBox: entry.piece.hasFlowerBox,
      customDimensions: dims ? { ...dims } : undefined,
      roofWingMaterial: entry.piece.roofWingMaterial,
      roofDropDepth: entry.piece.roofDropDepth,
      depthOffset: entry.piece.depthOffset,
      flipElement: entry.piece.flipElement,
      beamThickness: entry.piece.beamThickness,
      surfaceTreatment: entry.piece.surfaceTreatment ? { ...entry.piece.surfaceTreatment } : undefined,
      label: `${def.shortLabel}${dimTag}`,
    };
    AudioEngine.playSound('chime');
    this.emitHud();
    return true;
  }

  public copyAtCursor(): boolean {
    if (!this.active) return false;
    // 1. Selected roof/move piece takes priority
    const activeSelId = this.moveMode ? this.selectedMoveId : this.selectedRoofId;
    if (activeSelId && this.entries.has(activeSelId)) {
      const sel = this.entries.get(activeSelId)!;
      if (this.copyEntryToClipboard(sel)) {
        this.cb.onToast?.(`Copied ${this.clipboard!.label} · Ctrl+V or Paste to place`);
        return true;
      }
    }
    // 2. Raycast piece directly under cursor
    let targetId: string | null = this.hoveredCopyId ?? this.hoveredRemoveId;
    if (!targetId && this.lastCamera && this.proxyMeshes.length > 0) {
      _ndcVec.set(
        this.hasPointerAim ? this.lastNdcX : 0,
        this.hasPointerAim ? this.lastNdcY : -0.05
      );
      _raycaster.setFromCamera(_ndcVec, this.lastCamera);
      const hits = _raycaster.intersectObjects(this.proxyMeshes, false);
      if (hits.length > 0) {
        targetId = (hits[0].object.userData.playerBuiltPieceId as string | undefined) ?? null;
      }
    }
    const entry = targetId ? this.entries.get(targetId) : undefined;
    if (entry && this.copyEntryToClipboard(entry)) {
      this.cb.onToast?.(`Copied ${this.clipboard!.label} · Ctrl+V or Paste to place`);
      return true;
    }
    // Fallback: toggle Copy-Pick eyedropper mode so user can click any piece
    this.setCopyMode(true);
    this.cb.onToast?.('Point & click any placed piece to copy it');
    return false;
  }

  public pasteFromClipboard(stampIfReady = false): boolean {
    if (!this.active) return false;
    if (!this.clipboard) {
      this.cb.onToast?.('Copy a piece first (Ctrl+C or Copy button)');
      return false;
    }
    const clip = this.clipboard;
    const alreadyHoldingCopy =
      !this.copyMode &&
      !this.removeMode &&
      !this.resizeMode &&
      !this.moveMode &&
      !this.navigateMode &&
      this.selectedPieceId === clip.pieceId &&
      this.selectedMaterial === clip.material &&
      this.rotationDeg === clip.rotationDeg &&
      JSON.stringify(this.activeCustomDimensions ?? null) === JSON.stringify(clip.customDimensions ?? null);

    if (stampIfReady && alreadyHoldingCopy) {
      return this.handlePrimaryClick();
    }

    const def = COTTAGE_PIECE_BY_ID[clip.pieceId];
    if (!def) return false;

    this.selectedPieceId = clip.pieceId;
    this.selectedCategory = def.category;
    this.selectedMaterial = clip.material;
    this.stylePackId = clip.stylePackId;
    this.rotationDeg = clip.rotationDeg;
    this.variantSeed = clip.variantSeed;
    this.activeCustomDimensions = clip.customDimensions ? { ...clip.customDimensions } : undefined;
    this.activeRoofWingMaterial = clip.roofWingMaterial;
    this.activeHasFlowerBox = clip.hasFlowerBox;
    if (clip.depthOffset !== undefined) this.previewDepthOffset = clip.depthOffset;
    if (clip.flipElement !== undefined) this.previewFlipElement = clip.flipElement;
    if (clip.beamThickness !== undefined) this.previewBeamThickness = clip.beamThickness;
    if (clip.surfaceTreatment) {
      this.activeSurfaceTreatment = { ...clip.surfaceTreatment };
    }

    this.activeSurfaceBrush = null;
    this.brushHoverRing.visible = false;
    this.navigateMode = false;
    this.paintMode = false;
    this.copyMode = false;
    this.removeMode = false;
    this.resizeMode = false;
    this.moveMode = false;
    this.selectedRoofId = null;
    this.selectedMoveId = null;
    this.hoveredCopyId = null;
    this.hoveredRemoveId = null;
    this.copyOutline.visible = false;
    this.removeOutline.visible = false;
    this.resizeHandlesGroup.visible = false;
    this.moveGizmoGroup.visible = false;
    this.manualNudgeActive = false;

    this.ensureGhostMesh(true);
    this.emitHud();
    this.cb.onToast?.(`Pasting ${clip.label} — click or press Space to place`);
    return true;
  }

  public setResizeMode(next: boolean): void {
    const prevMoveId = this.selectedMoveId;
    this.resizeMode = next;
    this.hoveredHandleKind = null;
    this.activeDragHandle = null;
    this.manualNudgeActive = false;
    if (next) {
      this.activeSurfaceBrush = null;
      this.brushHoverRing.visible = false;
      this.paintMode = false;
      this.navigateMode = false;
      this.removeMode = false;
      this.copyMode = false;
      this.moveMode = false;
      this.selectedMoveId = null;
      this.hoveredMoveHandle = null;
      this.activeMoveHandle = null;
      this.moveGizmoGroup.visible = false;
      this.hoveredCopyId = null;
      this.removeOutline.visible = false;
      this.copyOutline.visible = false;
      if (this.ghostGroup) this.ghostGroup.visible = false;
      this.alignRing.visible = false;
      if (prevMoveId && this.entries.has(prevMoveId)) {
        const mEntry = this.entries.get(prevMoveId)!;
        if (this.isResizableRoof(mEntry.piece.pieceId)) {
          this.selectedRoofId = prevMoveId;
        }
      }
      if (!this.selectedRoofId || !this.entries.has(this.selectedRoofId)) {
        let latest: PlacedEntry | null = null;
        this.entries.forEach((e) => {
          if (this.isResizableRoof(e.piece.pieceId)) {
            if (!latest || e.piece.placedAt >= latest.piece.placedAt) latest = e;
          }
        });
        this.selectedRoofId = latest ? (latest as PlacedEntry).piece.id : null;
      }
      this.updateResizeHandles();
    } else {
      this.selectedRoofId = null;
      this.resizeHandlesGroup.visible = false;
      if (this.active && !this.navigateMode && !this.removeMode && !this.copyMode && !this.moveMode && !this.paintMode && !this.activeSurfaceBrush) {
        this.ensureGhostMesh();
      }
    }
    this.emitHud();
  }

  public toggleResizeMode(): void {
    this.setResizeMode(!this.resizeMode);
  }

  public clearSelectedRoof(): void {
    this.selectedRoofId = null;
    this.resizeMode = false;
    this.hoveredHandleKind = null;
    this.activeDragHandle = null;
    this.resizeHandlesGroup.visible = false;
    if (this.active && !this.navigateMode && !this.removeMode && !this.copyMode && !this.moveMode && !this.paintMode && !this.activeSurfaceBrush) {
      this.ensureGhostMesh();
    }
    this.emitHud();
  }

  public setMoveMode(next: boolean): void {
    const prevRoofId = this.selectedRoofId;
    this.moveMode = next;
    this.hoveredMoveHandle = null;
    this.activeMoveHandle = null;
    this.manualNudgeActive = false;
    if (next) {
      this.activeSurfaceBrush = null;
      this.brushHoverRing.visible = false;
      this.paintMode = false;
      this.navigateMode = false;
      this.removeMode = false;
      this.copyMode = false;
      this.resizeMode = false;
      this.selectedRoofId = null;
      this.hoveredHandleKind = null;
      this.activeDragHandle = null;
      this.resizeHandlesGroup.visible = false;
      this.hoveredCopyId = null;
      this.removeOutline.visible = false;
      this.copyOutline.visible = false;
      if (this.ghostGroup) this.ghostGroup.visible = false;
      this.alignRing.visible = false;
      if (prevRoofId && this.entries.has(prevRoofId)) {
        this.selectedMoveId = prevRoofId;
      }
      if (!this.selectedMoveId || !this.entries.has(this.selectedMoveId)) {
        let latest: PlacedEntry | null = null;
        this.entries.forEach((e) => {
          if (!latest || e.piece.placedAt >= latest.piece.placedAt) latest = e;
        });
        this.selectedMoveId = latest ? (latest as PlacedEntry).piece.id : null;
      }
      this.updateMoveGizmo();
    } else {
      this.selectedMoveId = null;
      this.moveGizmoGroup.visible = false;
      if (this.active && !this.navigateMode && !this.removeMode && !this.copyMode && !this.resizeMode && !this.paintMode && !this.activeSurfaceBrush) {
        this.ensureGhostMesh();
      }
    }
    this.emitHud();
  }

  public toggleMoveMode(): void {
    this.setMoveMode(!this.moveMode);
  }

  public clearSelectedMove(): void {
    this.selectedMoveId = null;
    this.moveMode = false;
    this.hoveredMoveHandle = null;
    this.activeMoveHandle = null;
    this.moveGizmoGroup.visible = false;
    if (this.active && !this.navigateMode && !this.removeMode && !this.copyMode && !this.resizeMode && !this.paintMode && !this.activeSurfaceBrush) {
      this.ensureGhostMesh();
    }
    this.emitHud();
  }

  public setPaintMode(next: boolean): void {
    const wasPainting = this.paintMode;
    this.paintMode = next;
    this.manualNudgeActive = false;
    if (next) {
      this.activeSurfaceBrush = null;
      this.brushHoverRing.visible = false;
      this.navigateMode = false;
      this.removeMode = false;
      this.copyMode = false;
      this.resizeMode = false;
      this.moveMode = false;
      this.selectedRoofId = null;
      this.selectedMoveId = null;
      this.resizeHandlesGroup.visible = false;
      this.moveGizmoGroup.visible = false;
      this.removeOutline.visible = false;
      this.copyOutline.visible = false;
      if (this.ghostGroup) this.ghostGroup.visible = false;
      this.alignRing.visible = false;
      this.updatePaintOutline();
    } else {
      if (wasPainting) {
        this.selectedPaintId = null;
        this.selectedExternalId = null;
        this.paintOutline.visible = false;
        if (this.active && !this.removeMode && !this.copyMode && !this.resizeMode && !this.moveMode && !this.activeSurfaceBrush) {
          this.navigateMode = true;
          if (this.ghostGroup) this.ghostGroup.visible = false;
          this.alignRing.visible = false;
        }
      } else if (!this.navigateMode) {
        this.paintOutline.visible = false;
      }
      if (this.active && !this.navigateMode && !this.removeMode && !this.copyMode && !this.resizeMode && !this.moveMode && !this.activeSurfaceBrush) {
        this.ensureGhostMesh();
      }
    }
    this.emitHud();
  }

  public togglePaintMode(): void {
    const next = !this.paintMode;
    this.setPaintMode(next);
    if (next) {
      if (this.selectedExternalId && this.externalTargets.has(this.selectedExternalId)) {
        const ext = this.externalTargets.get(this.selectedExternalId)!;
        this.cb.onToast?.(`Paint ON · ${ext.buildingName} · ${ext.partLabel}`);
      } else if (this.selectedPaintId && this.entries.has(this.selectedPaintId)) {
        const entry = this.entries.get(this.selectedPaintId)!;
        const label = COTTAGE_PIECE_BY_ID[entry.piece.pieceId]?.label ?? 'Piece';
        const cluster = this.clusters.find((c) => c.pieceIds.includes(this.selectedPaintId!));
        this.cb.onToast?.(`Paint ON · ${cluster?.name ? `${cluster.name} · ` : ''}${label}`);
      } else {
        this.cb.onToast?.('Paint Mode ON');
      }
    } else {
      this.cb.onToast?.('Paint OFF — deselected');
    }
  }

  public registerExternalBuilding(
    entityId: string,
    name: string,
    rootObject: THREE.Object3D,
    walkInSpec?: WalkInBuildingSpec
  ): void {
    // Clean any previously registered parts for this entity ID first
    const existing = this.externalBuildings.get(entityId);
    if (existing) {
      for (const tid of existing.partIds) {
        this.externalTargets.delete(tid);
      }
      this.externalPickMeshes = this.externalPickMeshes.filter(
        (m) => m.userData.externalBuildingId !== entityId
      );
      this.externalBuildings.delete(entityId);
    }

    rootObject.updateMatrixWorld(true);
    const grouped = new Map<string, ExternalArchTarget>();
    const partIds: string[] = [];

    rootObject.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (mesh.userData?.skipArchPick) return;
      const partId = mesh.userData?.archPartId as string | undefined;
      if (!partId) return;

      const targetId = `${entityId}::${partId}`;
      let rec = grouped.get(partId);
      if (!rec) {
        rec = {
          id: targetId,
          buildingId: entityId,
          buildingName: name,
          partId,
          partLabel: (mesh.userData.archPartLabel as string | undefined) ?? partId,
          role: (mesh.userData.archRole as ExternalArchTarget['role'] | undefined) ?? 'wall',
          isExterior: mesh.userData.archExterior !== false,
          meshes: [],
          originalMaterials: [],
          material: null,
        };
        grouped.set(partId, rec);
        partIds.push(targetId);
      }
      mesh.userData.externalBuildingId = entityId;
      mesh.userData.externalArchTargetId = targetId;
      rec.meshes.push(mesh);
      rec.originalMaterials.push(mesh.material);
      this.externalPickMeshes.push(mesh);
    });

    if (partIds.length === 0) return;

    _tmpBox.setFromObject(rootObject);
    const center = _tmpBox.getCenter(_tmpVec);
    const size = _tmpBox.getSize(_hitPoint);
    const spanRadius = Math.max(3.5, Math.hypot(size.x, size.z) * 0.5);

    const record: ExternalBuildingRecord = {
      id: entityId,
      name,
      rootObject,
      walkInSpec,
      partIds,
      centerX: center.x,
      centerY: center.y,
      centerZ: center.z,
      spanRadius,
    };
    this.externalBuildings.set(entityId, record);

    grouped.forEach((target) => {
      this.externalTargets.set(target.id, target);
      const saved = this.externalSavedOverrides[target.id];
      if (saved && (saved.material || saved.surfaceTreatment)) {
        this.applyExternalMaterialAndTreatment(
          target,
          saved.material,
          saved.surfaceTreatment ?? DEFAULT_SURFACE_TREATMENT,
          false
        );
      }
    });

    this.emitHud();
  }

  private isObjectChainVisible(obj: THREE.Object3D): boolean {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (!cur.visible) return false;
      cur = cur.parent;
    }
    return true;
  }

  private normalizeExternalMeshWorldUVs(mesh: THREE.Mesh): void {
    if (mesh.userData.worldUvNormalized || !mesh.geometry) return;
    const geo = mesh.geometry;
    const pos = geo.getAttribute('position');
    const norm = geo.getAttribute('normal');
    if (!pos || pos.count === 0) return;

    mesh.updateWorldMatrix(true, false);
    const worldScale = _tmpVec;
    mesh.getWorldScale(worldScale);
    const sx = Math.abs(worldScale.x) || 1;
    const sy = Math.abs(worldScale.y) || 1;
    const sz = Math.abs(worldScale.z) || 1;

    let uvAttr = geo.getAttribute('uv') as THREE.BufferAttribute | undefined;
    if (!uvAttr || uvAttr.count !== pos.count) {
      uvAttr = new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2);
      geo.setAttribute('uv', uvAttr);
    }

    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i) * sx;
      const py = pos.getY(i) * sy;
      const pz = pos.getZ(i) * sz;
      const ax = norm ? Math.abs(norm.getX(i)) : 0;
      const ay = norm ? Math.abs(norm.getY(i)) : 1;
      const az = norm ? Math.abs(norm.getZ(i)) : 0;

      if (ax >= ay && ax >= az) {
        uvAttr.setXY(i, pz / WORLD_TEX_TILE_METERS + 0.5, py / WORLD_TEX_TILE_METERS + 0.5);
      } else if (az >= ay && az >= ax) {
        uvAttr.setXY(i, px / WORLD_TEX_TILE_METERS + 0.5, py / WORLD_TEX_TILE_METERS + 0.5);
      } else {
        uvAttr.setXY(i, px / WORLD_TEX_TILE_METERS + 0.5, pz / WORLD_TEX_TILE_METERS + 0.5);
      }
    }
    uvAttr.needsUpdate = true;
    mesh.userData.worldUvNormalized = true;
  }

  private getDefaultMaterialForExtRole(role: ExternalArchTarget['role']): BuildingMaterialId {
    switch (role) {
      case 'roof':
        return 'clayTile';
      case 'stone':
        return 'mossyFieldstone';
      case 'trim':
      case 'door':
      case 'floor':
        return 'timberPlank';
      case 'sign':
        return 'goldenSandstone';
      default:
        return 'wattlePlaster';
    }
  }

  private applyExternalMaterialAndTreatment(
    target: ExternalArchTarget,
    materialId: BuildingMaterialId | null,
    treatment: PieceSurfaceTreatment,
    save = true
  ): void {
    const matId = materialId ?? target.material ?? this.getDefaultMaterialForExtRole(target.role);
    const cleanTreatment: PieceSurfaceTreatment = { ...treatment };

    target.meshes.forEach((mesh, idx) => {
      this.normalizeExternalMeshWorldUVs(mesh);
      // Reset geometry vertex color attribute to neutral white before computing weathering so edits don't compound
      const geo = mesh.geometry;
      const pos = geo?.getAttribute('position');
      if (pos && pos.count > 0) {
        let colAttr = geo.getAttribute('color') as THREE.BufferAttribute | undefined;
        if (!colAttr || colAttr.count !== pos.count) {
          colAttr = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
          geo.setAttribute('color', colAttr);
        }
        for (let vi = 0; vi < pos.count; vi++) {
          colAttr.setXYZ(vi, 1.0, 1.0, 1.0);
        }
        applyMeshSurfaceGrungeAndWeathering(mesh, cleanTreatment);
      }

      const nextMat = createCustomBuildingSurfaceMaterial(matId, idx + 1, cleanTreatment, 0.04);
      if (mesh.userData.ownsPaintMaterial && mesh.material && !Array.isArray(mesh.material)) {
        mesh.material.dispose();
      }
      mesh.material = nextMat;
      mesh.userData.ownsPaintMaterial = true;
    });

    target.material = matId;
    target.surfaceTreatment = cleanTreatment;

    if (save) {
      this.externalSavedOverrides[target.id] = {
        material: matId,
        surfaceTreatment: cleanTreatment,
      };
      persistSavedExternalArch(this.storageSubKey, this.externalSavedOverrides);
    }
  }

  private restoreExternalTargetOriginal(target: ExternalArchTarget): void {
    target.meshes.forEach((mesh, idx) => {
      if (mesh.userData.ownsPaintMaterial && mesh.material && !Array.isArray(mesh.material)) {
        mesh.material.dispose();
      }
      const orig = target.originalMaterials[idx];
      if (orig) {
        mesh.material = orig;
      }
      mesh.userData.ownsPaintMaterial = false;
    });
    target.material = null;
    target.surfaceTreatment = undefined;
    delete this.externalSavedOverrides[target.id];
    persistSavedExternalArch(this.storageSubKey, this.externalSavedOverrides);
  }

  private cloneSurfaceStrokes(strokes: SurfaceDetailStroke[]): SurfaceDetailStroke[] {
    return strokes.map((s) => ({
      ...s,
      points: s.points.map((p) => ({
        pos: [...p.pos] as [number, number, number],
        normal: [...p.normal] as [number, number, number],
        seed: p.seed,
        size: p.size,
      })),
    }));
  }

  private pushUndo(entry: UndoEntry): void {
    this.undoStack.push(entry);
    if (this.undoStack.length > 40) this.undoStack.shift();
  }

  public updatePaintOutline(): void {
    if (this.selectedExternalId && this.externalTargets.has(this.selectedExternalId)) {
      const target = this.externalTargets.get(this.selectedExternalId)!;
      _tmpBox.makeEmpty();
      let hasAny = false;
      for (const m of target.meshes) {
        if (!this.isObjectChainVisible(m)) continue;
        m.updateWorldMatrix(true, false);
        _tmpPartBox.setFromObject(m);
        _tmpBox.union(_tmpPartBox);
        hasAny = true;
      }
      if (!hasAny) {
        this.paintOutline.visible = false;
        return;
      }
      const size = _tmpBox.getSize(_tmpVec);
      const center = _tmpBox.getCenter(_hitPoint);
      this.paintOutline.position.copy(center);
      this.paintOutline.rotation.set(0, 0, 0);
      this.paintOutline.scale.set(
        Math.max(0.45, size.x + 0.14),
        Math.max(0.45, size.y + 0.14),
        Math.max(0.45, size.z + 0.14)
      );
      this.paintOutline.visible = true;
      return;
    }

    if (!this.selectedPaintId || !this.entries.has(this.selectedPaintId)) {
      this.paintOutline.visible = false;
      return;
    }
    const entry = this.entries.get(this.selectedPaintId)!;
    const def = COTTAGE_PIECE_BY_ID[entry.piece.pieceId];
    if (!def) {
      this.paintOutline.visible = false;
      return;
    }
    const dims = entry.piece.customDimensions;
    const scl = entry.piece.scale ?? 1.0;
    const boxW = Math.max(0.65, (dims ? dims.width : def.footprint[0]) * scl);
    const boxH = Math.max(0.65, (dims ? dims.height : def.footprint[1]) * scl);
    const boxL = Math.max(0.65, (dims ? dims.length : def.footprint[2]) * scl);

    this.paintOutline.position.set(
      entry.piece.worldPos[0],
      entry.piece.worldPos[1] + boxH * 0.5,
      entry.piece.worldPos[2]
    );
    this.paintOutline.rotation.set(0, (entry.piece.rotationDeg * Math.PI) / 180, 0);
    this.paintOutline.scale.set(boxW + 0.12, boxH + 0.12, boxL + 0.12);
    this.paintOutline.visible = true;
  }

  public selectExternalArchTarget(
    targetId: string,
    focusCam = false,
    syncBrushFromTarget = false
  ): boolean {
    const target = this.externalTargets.get(targetId);
    if (!target) return false;

    this.selectedPaintId = null;
    this.selectedExternalId = targetId;
    this.selectedClusterId = target.buildingId;

    if (syncBrushFromTarget) {
      if (target.material) {
        this.selectedMaterial = target.material;
      }
      if (target.surfaceTreatment) {
        this.activeSurfaceTreatment = { ...target.surfaceTreatment };
      }
    }

    this.updatePaintOutline();

    if (focusCam && this.detachedCam) {
      const rec = this.externalBuildings.get(target.buildingId);
      if (rec) {
        const targetDist = THREE.MathUtils.clamp(rec.spanRadius * 2.0 + 5.0, 9.0, 24.0);
        this.focusOnPoint(rec.centerX, rec.centerY + 0.4, rec.centerZ, targetDist);
      }
    }

    this.emitHud();
    return true;
  }

  public selectPieceForPainting(pieceId: string, focusCam = false, syncBrushFromPiece = false): boolean {
    const entry = this.entries.get(pieceId);
    if (!entry) return false;

    this.selectedExternalId = null;
    this.selectedPaintId = pieceId;
    if (syncBrushFromPiece) {
      this.selectedMaterial = entry.piece.material;
      if (entry.piece.surfaceTreatment) {
        this.activeSurfaceTreatment = { ...entry.piece.surfaceTreatment };
      }
    }

    // Find parent building cluster
    const cluster = this.clusters.find((c) => c.pieceIds.includes(pieceId));
    if (cluster) {
      this.selectedClusterId = cluster.id;
    }

    this.updatePaintOutline();

    if (focusCam && this.detachedCam) {
      this.focusOnPiece(entry);
    }

    this.emitHud();
    return true;
  }

  public selectBuildingCluster(clusterId: string, focusCam = true): boolean {
    const extBuilding = this.externalBuildings.get(clusterId);
    if (extBuilding) {
      this.selectedClusterId = extBuilding.id;
      const pickId =
        extBuilding.partIds.find((pid) => {
          const t = this.externalTargets.get(pid);
          return t && t.isExterior && (t.role === 'wall' || t.role === 'roof');
        }) ?? extBuilding.partIds[0];
      if (pickId) {
        this.selectExternalArchTarget(pickId, false);
      }
      if (focusCam && this.detachedCam) {
        const targetDist = THREE.MathUtils.clamp(extBuilding.spanRadius * 2.0 + 5.5, 9.0, 24.0);
        this.focusOnPoint(extBuilding.centerX, extBuilding.centerY + 0.5, extBuilding.centerZ, targetDist);
      }
      AudioEngine.playSound('sparkle');
      this.cb.onToast?.(`${extBuilding.name} selected`);
      this.emitHud();
      return true;
    }

    const cluster = this.clusters.find((c) => c.id === clusterId);
    if (!cluster) return false;

    this.selectedClusterId = cluster.id;

    // Pick first exterior wall or roof piece in cluster (never interior props when picking a building)
    let pickId = cluster.pieceIds.find((pid) => {
      const ent = this.entries.get(pid);
      const def = ent ? COTTAGE_PIECE_BY_ID[ent.piece.pieceId] : null;
      return ent && def && this.isExteriorShellPiece(ent.piece) && (def.isPerimeter || def.isRoof);
    });
    if (!pickId) {
      pickId = cluster.pieceIds.find((pid) => {
        const ent = this.entries.get(pid);
        return ent && this.isExteriorShellPiece(ent.piece);
      });
    }
    if (!pickId && cluster.pieceIds.length > 0) {
      pickId = cluster.pieceIds[0];
    }
    if (pickId) {
      this.selectPieceForPainting(pickId, false);
    }

    if (focusCam && this.detachedCam) {
      const spanX = Math.max(2.5, cluster.maxX - cluster.minX);
      const spanZ = Math.max(2.5, cluster.maxZ - cluster.minZ);
      const rad = Math.hypot(spanX, spanZ) * 0.5;
      const targetDist = THREE.MathUtils.clamp(rad * 2.0 + 5.5, 9.0, 24.0);
      this.focusOnPoint(cluster.centerX, cluster.floorY + 1.8, cluster.centerZ, targetDist);
    }

    AudioEngine.playSound('sparkle');
    this.cb.onToast?.(`${cluster.name} selected (${cluster.pieceIds.length} pieces)`);
    this.emitHud();
    return true;
  }

  private isPointInsideCluster(
    x: number,
    y: number,
    z: number,
    cluster: PlayerCottageCluster,
    pad = -0.1
  ): boolean {
    if (cluster.roofPieceIds.length === 0) return false;
    const ceilY = cluster.ceilingY ?? cluster.floorY + 2.2;
    return (
      x >= cluster.minX - pad &&
      x <= cluster.maxX + pad &&
      z >= cluster.minZ - pad &&
      z <= cluster.maxZ + pad &&
      y >= cluster.floorY - 1.1 &&
      y <= ceilY + 0.35
    );
  }

  private isPointInsideWalkInBuilding(
    x: number,
    y: number,
    z: number,
    rec: ExternalBuildingRecord,
    pad = 0.15
  ): boolean {
    const spec = rec.walkInSpec;
    if (!spec) return false;
    const dx = x - rec.rootObject.position.x;
    const dz = z - rec.rootObject.position.z;
    const yaw = -rec.rootObject.rotation.y;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    const baseY = rec.rootObject.position.y + spec.floorOffset;
    return (
      Math.abs(lx) <= spec.halfW + pad &&
      Math.abs(lz) <= spec.halfD + pad &&
      y >= baseY - 0.8 &&
      y <= baseY + spec.wallHeight + 0.4
    );
  }

  public getInteriorClusterKeyAt(x: number, y: number, z: number): string | null {
    for (let i = 0; i < this.clusters.length; i++) {
      const cluster = this.clusters[i];
      if (this.isPointInsideCluster(x, y, z, cluster, 0.05)) {
        return `cluster:${cluster.id}`;
      }
    }
    for (const rec of this.externalBuildings.values()) {
      if (this.isPointInsideWalkInBuilding(x, y, z, rec, 0.05)) {
        return `ext:${rec.id}`;
      }
    }
    return null;
  }

  private isExteriorShellPiece(piece: PlayerBuiltPiece): boolean {
    const def = COTTAGE_PIECE_BY_ID[piece.pieceId];
    if (!def) return true;
    if (def.category === 'interior' || def.isFloor) return false;
    const pid = piece.pieceId;
    if (
      pid.includes('Counter') ||
      pid.includes('Bench') ||
      pid.includes('Table') ||
      pid.includes('Chair') ||
      pid.includes('Bed') ||
      pid.includes('Hearth') ||
      pid.includes('Oven') ||
      pid.includes('Forge') ||
      pid.includes('Rack') ||
      pid.includes('Stall') ||
      pid.includes('Shelf')
    ) {
      return false;
    }
    return true;
  }

  private pickTargetAtRay(
    ndcX: number,
    ndcY: number,
    camera: THREE.Camera
  ): { kind: 'piece' | 'external'; id: string; distance: number } | null {
    const targets: THREE.Object3D[] = [];
    if (this.proxyMeshes.length > 0) {
      for (let i = 0; i < this.proxyMeshes.length; i++) targets.push(this.proxyMeshes[i]);
    }
    if (this.externalPickMeshes.length > 0) {
      for (let i = 0; i < this.externalPickMeshes.length; i++) targets.push(this.externalPickMeshes[i]);
    }
    if (targets.length === 0) return null;

    _ndcVec.set(ndcX, ndcY);
    _raycaster.setFromCamera(_ndcVec, camera);
    const rawHits = _raycaster.intersectObjects(targets, false);
    if (rawHits.length === 0) return null;

    type ResolvedHit = {
      kind: 'piece' | 'external';
      id: string;
      distance: number;
      isExterior: boolean;
    };

    const validHits: ResolvedHit[] = [];
    for (let i = 0; i < rawHits.length; i++) {
      const h = rawHits[i];
      if (h.distance >= 78) break;
      const extId = h.object.userData.externalArchTargetId as string | undefined;
      if (extId) {
        const ext = this.externalTargets.get(extId);
        if (!ext || !this.isObjectChainVisible(h.object)) continue;
        validHits.push({
          kind: 'external',
          id: extId,
          distance: h.distance,
          isExterior: ext.isExterior,
        });
        continue;
      }
      const pid = h.object.userData.playerBuiltPieceId as string | undefined;
      if (pid) {
        const entry = this.entries.get(pid);
        if (!entry || entry.roofFade >= 0.7) continue;
        validHits.push({
          kind: 'piece',
          id: pid,
          distance: h.distance,
          isExterior: this.isExteriorShellPiece(entry.piece),
        });
      }
    }

    if (validHits.length === 0) return null;

    const first = validHits[0];
    if (first.isExterior) {
      return { kind: first.kind, id: first.id, distance: first.distance };
    }

    const camPos = camera.position;
    let camInsideFirst = false;
    if (first.kind === 'external') {
      const extTarget = this.externalTargets.get(first.id);
      const extRec = extTarget ? this.externalBuildings.get(extTarget.buildingId) : undefined;
      camInsideFirst = extRec
        ? this.isPointInsideWalkInBuilding(camPos.x, camPos.y, camPos.z, extRec, 0.25)
        : false;
    } else {
      const firstCluster = this.clusters.find((c) => c.pieceIds.includes(first.id));
      camInsideFirst = firstCluster
        ? this.isPointInsideCluster(camPos.x, camPos.y, camPos.z, firstCluster, 0.25)
        : false;
    }

    if (camInsideFirst) {
      return { kind: first.kind, id: first.id, distance: first.distance };
    }

    // Camera is outside: if an exterior wall/roof/door is hit close behind an interior edge, prefer the exterior shell
    for (let i = 1; i < validHits.length && i < 6; i++) {
      if (validHits[i].distance - first.distance > 2.4) break;
      if (validHits[i].isExterior) {
        return { kind: validHits[i].kind, id: validHits[i].id, distance: validHits[i].distance };
      }
    }

    return { kind: first.kind, id: first.id, distance: first.distance };
  }

  /**
   * Raycasts placed proxies under cursor/tap while respecting inside vs. outside visibility:
   * when camera is outside a building, exterior walls/roofs are preferred over interior floors/furniture.
   */
  private pickPieceAtRay(ndcX: number, ndcY: number, camera: THREE.Camera): string | null {
    const hit = this.pickTargetAtRay(ndcX, ndcY, camera);
    return hit && hit.kind === 'piece' ? hit.id : null;
  }

  public findClusterInFrontOfHero(
    heroX: number,
    heroY: number,
    heroZ: number,
    heroYaw: number,
    maxDist = 16
  ): PlayerCottageCluster | null {
    if (this.clusters.length === 0) return null;

    // 0. If the hero is clearly standing inside a roofed building, return that building right away
    if (this.insideClusterId) {
      const insideCluster = this.clusters.find((c) => c.id === this.insideClusterId);
      if (insideCluster && this.isPointInsideCluster(heroX, heroY, heroZ, insideCluster, 0.05)) {
        return insideCluster;
      }
    }

    // Hero forward unit vector matches PlayModeView (+sin(yaw), +cos(yaw))
    const fwdX = Math.sin(heroYaw);
    const fwdZ = Math.cos(heroYaw);

    // 1. Cast short-step forward probe rays and STOP on the first building encountered (never leak behind buildings)
    const probeDists = [0.5, 1.2, 2.0, 3.0, 4.2, 5.5, 7.0, 8.8, 10.8, 13.0];
    const firstHitDistByCluster = new Map<string, number>();
    let earliestHitD: number | null = null;
    for (const d of probeDists) {
      if (d > maxDist) break;
      if (earliestHitD !== null && d > earliestHitD + 1.1) break;
      const px = heroX + fwdX * d;
      const pz = heroZ + fwdZ * d;
      for (const cluster of this.clusters) {
        if (firstHitDistByCluster.has(cluster.id)) continue;
        if (Math.abs(cluster.floorY - heroY) > 6.5) continue;
        if (
          px >= cluster.minX - 1.15 &&
          px <= cluster.maxX + 1.15 &&
          pz >= cluster.minZ - 1.15 &&
          pz <= cluster.maxZ + 1.15
        ) {
          firstHitDistByCluster.set(cluster.id, d);
          if (earliestHitD === null) {
            earliestHitD = d;
          }
        }
      }
    }

    if (firstHitDistByCluster.size > 0) {
      let bestHitCluster: PlayerCottageCluster | null = null;
      let bestHitScore = -Infinity;
      for (const cluster of this.clusters) {
        const hitDist = firstHitDistByCluster.get(cluster.id);
        if (hitDist === undefined) continue;
        const multiPieceBonus = cluster.pieceIds.length >= 4 ? 10 : 0;
        const sizeBonus = Math.min(4, cluster.pieceIds.length * 0.25);
        const score = 40 - hitDist * 3.0 + multiPieceBonus + sizeBonus;
        if (score > bestHitScore) {
          bestHitScore = score;
          bestHitCluster = cluster;
        }
      }
      if (bestHitCluster) return bestHitCluster;
    }

    // 2. Cone fallback using closest point on each cluster's bounding box
    let bestCluster: PlayerCottageCluster | null = null;
    let bestScore = -Infinity;

    for (const cluster of this.clusters) {
      if (Math.abs(cluster.floorY - heroY) > 6.5) continue;
      const clampedX = THREE.MathUtils.clamp(heroX, cluster.minX, cluster.maxX);
      const clampedZ = THREE.MathUtils.clamp(heroZ, cluster.minZ, cluster.maxZ);
      const dx = clampedX - heroX;
      const dz = clampedZ - heroZ;
      const edgeDist = Math.hypot(dx, dz);
      if (edgeDist > maxDist) continue;

      const cx = cluster.centerX - heroX;
      const cz = cluster.centerZ - heroZ;
      const centerDist = Math.hypot(cx, cz) || 1;
      const aimDx = edgeDist > 0.25 ? dx / edgeDist : cx / centerDist;
      const aimDz = edgeDist > 0.25 ? dz / edgeDist : cz / centerDist;
      const dot = aimDx * fwdX + aimDz * fwdZ;

      if (dot > 0.25 || (edgeDist < 2.2 && dot > -0.05)) {
        const multiPieceBonus = cluster.pieceIds.length >= 4 ? 4 : 0;
        const score = dot * 14 - edgeDist * 1.4 + multiPieceBonus;
        if (score > bestScore) {
          bestScore = score;
          bestCluster = cluster;
        }
      }
    }

    return bestCluster;
  }

  public findPieceInFrontOfHero(
    heroX: number,
    heroY: number,
    heroZ: number,
    heroYaw: number,
    maxDist = 12,
    preferredCluster?: PlayerCottageCluster | null
  ): PlacedEntry | null {
    if (this.entries.size === 0) return null;

    // Hero forward unit vector matches PlayModeView (+sin(yaw), +cos(yaw))
    const fwdX = Math.sin(heroYaw);
    const fwdZ = Math.cos(heroYaw);

    const heroIsInside = preferredCluster
      ? this.isPointInsideCluster(heroX, heroY, heroZ, preferredCluster, -0.05)
      : Boolean(this.insideClusterId);

    const searchEntries = (allowedIds: Set<string> | null, exteriorOnly: boolean): PlacedEntry | null => {
      let bestEntry: PlacedEntry | null = null;
      let bestScore = -Infinity;

      for (const entry of this.entries.values()) {
        if (allowedIds && !allowedIds.has(entry.piece.id)) continue;
        if (exteriorOnly && !this.isExteriorShellPiece(entry.piece)) continue;
        const [px, py, pz] = entry.piece.worldPos;
        const dx = px - heroX;
        const dy = py - heroY;
        const dz = pz - heroZ;
        const dist = Math.hypot(dx, dz);
        if (dist > maxDist || Math.abs(dy) > 5.5) continue;

        const dirX = dx / (dist || 1);
        const dirZ = dz / (dist || 1);
        const dot = dirX * fwdX + dirZ * fwdZ;

        if (dot > 0.14 || (dist < 2.2 && dot > -0.1)) {
          const def = COTTAGE_PIECE_BY_ID[entry.piece.pieceId];
          const shellBonus = def && (def.isPerimeter || def.isRoof) ? 3.0 : 0;
          // Strongly favor frontmost visible surface closest to hero over back/interior walls
          const score = dot * 10 - dist * 1.7 + shellBonus;
          if (score > bestScore) {
            bestScore = score;
            bestEntry = entry;
          }
        }
      }
      return bestEntry;
    };

    if (preferredCluster && preferredCluster.pieceIds.length > 0) {
      const idSet = new Set(preferredCluster.pieceIds);
      // When outside, strictly ignore interior props/floors first so outside walls/roofs/doors always win
      if (!heroIsInside) {
        const exteriorHit = searchEntries(idSet, true);
        if (exteriorHit) return exteriorHit;
      }
      const anyClusterHit = searchEntries(idSet, false);
      if (anyClusterHit) return anyClusterHit;
    }

    if (!heroIsInside) {
      const exteriorGlobal = searchEntries(null, true);
      if (exteriorGlobal) return exteriorGlobal;
    }

    return searchEntries(null, false);
  }

  public targetBuildingInFront(heroX: number, heroY: number, heroZ: number, heroYaw: number): boolean {
    const cluster = this.findClusterInFrontOfHero(heroX, heroY, heroZ, heroYaw);
    if (cluster) {
      return this.selectBuildingCluster(cluster.id, true);
    }
    const facingPiece = this.findPieceInFrontOfHero(heroX, heroY, heroZ, heroYaw);
    if (facingPiece) {
      return this.selectPieceForPainting(facingPiece.piece.id, true);
    }
    this.cb.onToast?.('Walk closer or face toward a village building');
    return false;
  }

  public cyclePieceInCluster(dir: 1 | -1): void {
    const extId =
      (this.selectedClusterId && this.externalBuildings.has(this.selectedClusterId)
        ? this.selectedClusterId
        : null) ??
      (this.selectedExternalId
        ? this.externalTargets.get(this.selectedExternalId)?.buildingId ?? null
        : null);
    if (extId) {
      const rec = this.externalBuildings.get(extId)!;
      if (rec.partIds.length === 0) return;
      const curIdx = this.selectedExternalId ? rec.partIds.indexOf(this.selectedExternalId) : -1;
      let nextIdx = curIdx + dir;
      if (nextIdx < 0) nextIdx = rec.partIds.length - 1;
      if (nextIdx >= rec.partIds.length) nextIdx = 0;
      const nextPartId = rec.partIds[nextIdx];
      this.selectExternalArchTarget(nextPartId, false);
      const target = this.externalTargets.get(nextPartId);
      this.cb.onToast?.(`${target?.partLabel ?? 'Part'} (${nextIdx + 1}/${rec.partIds.length})`);
      return;
    }

    let cluster: PlayerCottageCluster | undefined;
    if (this.selectedClusterId) {
      cluster = this.clusters.find((c) => c.id === this.selectedClusterId);
    }
    if (!cluster && this.selectedPaintId) {
      cluster = this.clusters.find((c) => c.pieceIds.includes(this.selectedPaintId!));
    }
    if (!cluster && this.clusters.length > 0) {
      cluster = this.clusters[0];
    }
    if (!cluster || cluster.pieceIds.length === 0) return;

    let curIdx = this.selectedPaintId ? cluster.pieceIds.indexOf(this.selectedPaintId) : -1;
    let nextIdx = curIdx + dir;
    if (nextIdx < 0) nextIdx = cluster.pieceIds.length - 1;
    if (nextIdx >= cluster.pieceIds.length) nextIdx = 0;

    const nextId = cluster.pieceIds[nextIdx];
    this.selectPieceForPainting(nextId, false);
    const entry = this.entries.get(nextId);
    const label = entry ? (COTTAGE_PIECE_BY_ID[entry.piece.pieceId]?.label ?? 'Piece') : 'Piece';
    this.cb.onToast?.(`${label} (${nextIdx + 1}/${cluster.pieceIds.length})`);
  }

  public applyMaterialToSelected(): void {
    if (this.selectedExternalId && this.externalTargets.has(this.selectedExternalId)) {
      const target = this.externalTargets.get(this.selectedExternalId)!;
      this.pushUndo({
        type: 'paintExternals',
        items: [
          {
            id: target.id,
            material: target.material,
            surfaceTreatment: target.surfaceTreatment ? { ...target.surfaceTreatment } : undefined,
          },
        ],
      });
      this.applyExternalMaterialAndTreatment(
        target,
        this.selectedMaterial,
        this.activeSurfaceTreatment,
        true
      );
      AudioEngine.playSound('chime');
      this.cb.onToast?.(
        `Painted ${target.buildingName} · ${target.partLabel} with ${this.selectedMaterial}`
      );
      this.emitHud();
      return;
    }

    if (!this.selectedPaintId || !this.entries.has(this.selectedPaintId)) {
      this.cb.onToast?.('Select a wall, roof, or piece first');
      return;
    }
    const entry = this.entries.get(this.selectedPaintId)!;
    this.pushUndo({
      type: 'paintPieces',
      items: [
        {
          id: entry.piece.id,
          material: entry.piece.material,
          surfaceTreatment: entry.piece.surfaceTreatment
            ? { ...entry.piece.surfaceTreatment }
            : undefined,
        },
      ],
    });
    entry.piece.material = this.selectedMaterial;
    entry.piece.surfaceTreatment = { ...this.activeSurfaceTreatment };
    this.rebuildPieceEntry(this.selectedPaintId);
    this.rebuildStaticBatch();
    this.saveAll();
    AudioEngine.playSound('chime');
    const label = COTTAGE_PIECE_BY_ID[entry.piece.pieceId]?.label ?? 'Piece';
    this.cb.onToast?.(`Painted ${label} with ${this.selectedMaterial}`);
    this.emitHud();
  }

  public openBuilderAtBuildingInFront(
    heroX: number,
    heroY: number,
    heroZ: number,
    heroYaw: number,
    camYaw?: number
  ): boolean {
    const resolvedCamYaw = camYaw ?? Math.atan2(-Math.sin(heroYaw), -Math.cos(heroYaw));

    const wasActive = this.active;
    this.setActive(true, heroX, heroZ, resolvedCamYaw, heroY);
    if (wasActive) {
      this.buildCamYaw = resolvedCamYaw;
      this.birdEyeYaw = resolvedCamYaw;
    }
    // Never auto-detect or pre-select any building on entry; user clicks/taps their chosen target directly
    this.selectedClusterId = null;
    this.selectedPaintId = null;
    this.selectedExternalId = null;
    this.setPaintMode(true);
    this.focusOnPoint(
      heroX + Math.sin(heroYaw) * 2.5,
      heroY + 1.5,
      heroZ + Math.cos(heroYaw) * 2.5,
      10.5
    );

    this.cb.onToast?.('Paint Mode ON');
    this.emitHud();
    return true;
  }

  public openSelectMode(
    heroX: number,
    heroY: number,
    heroZ: number,
    heroYaw: number,
    camYaw?: number
  ): boolean {
    const resolvedCamYaw = camYaw ?? Math.atan2(-Math.sin(heroYaw), -Math.cos(heroYaw));

    const wasActive = this.active;
    this.setActive(true, heroX, heroZ, resolvedCamYaw, heroY);
    if (wasActive) {
      this.buildCamYaw = resolvedCamYaw;
      this.birdEyeYaw = resolvedCamYaw;
    }
    // Never auto-detect or pre-select any building on entry; player sees selection only after clicking a target
    this.selectedClusterId = null;
    this.selectedPaintId = null;
    this.selectedExternalId = null;
    this.setNavigateMode(true);
    this.focusOnPoint(
      heroX + Math.sin(heroYaw) * 2.5,
      heroY + 1.5,
      heroZ + Math.cos(heroYaw) * 2.5,
      10.5
    );

    this.cb.onToast?.('Select Mode ON');
    this.emitHud();
    return true;
  }

  public trySelectBuildingAtNdc(
    ndcX: number,
    ndcY: number,
    camera: THREE.Camera,
    camYaw?: number
  ): boolean {
    if (this.proxyMeshes.length === 0 && this.externalPickMeshes.length === 0) return false;
    const prevProxyVisible = this.proxyGroup.visible;
    this.proxyGroup.visible = true;
    this.rootGroup.updateMatrixWorld(true);

    const hit = this.pickTargetAtRay(ndcX, ndcY, camera);
    if (!hit) {
      this.proxyGroup.visible = prevProxyVisible;
      return false;
    }

    if (hit.kind === 'external') {
      const target = this.externalTargets.get(hit.id);
      if (!target) {
        this.proxyGroup.visible = prevProxyVisible;
        return false;
      }
      if (!this.active) {
        this.active = true;
        this.proxyGroup.visible = true;
        this.detachedCam = true;
        this.copyMode = false;
        this.removeMode = false;
        this.resizeMode = false;
        this.moveMode = false;
        this.paintMode = false;
        this.hoveredCopyId = null;
        this.copyOutline.visible = false;
        if (camYaw !== undefined) {
          this.buildCamYaw = camYaw;
          this.birdEyeYaw = camYaw;
        }
      }
      this.setNavigateMode(true);
      this.selectExternalArchTarget(hit.id, true);
      AudioEngine.playSound('sparkle');
      this.cb.onToast?.(`${target.buildingName} · ${target.partLabel} selected — press Paint [P]`);
      this.emitHud();
      return true;
    }

    const hitId = hit.id;
    if (!this.entries.has(hitId)) {
      this.proxyGroup.visible = prevProxyVisible;
      return false;
    }

    const entry = this.entries.get(hitId)!;
    const cluster = this.clusters.find((c) => c.pieceIds.includes(hitId)) ?? null;

    if (!this.active) {
      this.active = true;
      this.proxyGroup.visible = true;
      this.detachedCam = true;
      this.copyMode = false;
      this.removeMode = false;
      this.resizeMode = false;
      this.moveMode = false;
      this.paintMode = false;
      this.hoveredCopyId = null;
      this.copyOutline.visible = false;
      if (camYaw !== undefined) {
        this.buildCamYaw = camYaw;
        this.birdEyeYaw = camYaw;
      }
    }

    this.setNavigateMode(true);
    if (cluster) {
      this.selectedClusterId = cluster.id;
      const spanX = Math.max(2.5, cluster.maxX - cluster.minX);
      const spanZ = Math.max(2.5, cluster.maxZ - cluster.minZ);
      const rad = Math.hypot(spanX, spanZ) * 0.5;
      const targetDist = THREE.MathUtils.clamp(rad * 2.0 + 5.0, 8.5, 22.0);
      this.focusOnPoint(cluster.centerX, cluster.floorY + 1.8, cluster.centerZ, targetDist);
    } else {
      this.focusOnPiece(entry);
    }
    this.selectPieceForPainting(hitId, false);

    AudioEngine.playSound('sparkle');
    const pieceLabel = COTTAGE_PIECE_BY_ID[entry.piece.pieceId]?.label ?? 'Piece';
    const title = cluster ? cluster.name : pieceLabel;
    this.cb.onToast?.(`${title} · ${pieceLabel} selected — press Brush [P] to paint`);
    this.emitHud();
    return true;
  }

  public focusOnPiece(entry: PlacedEntry): void {
    const [wx, wy, wz] = entry.piece.worldPos;
    const def = COTTAGE_PIECE_BY_ID[entry.piece.pieceId];
    const h = def ? def.footprint[1] * 0.5 : 1.2;
    this.focusOnPoint(wx, wy + h, wz, 10.5);
  }

  public focusOnPoint(targetX: number, targetY: number, targetZ: number, targetDist = 12.0): void {
    const gy = this.cb.sampleGroundY(targetX, targetZ);
    this.buildCamHeightOffset = THREE.MathUtils.clamp(targetY - gy, 0.5, 6.5);
    this.buildCamTarget.set(targetX, gy + this.buildCamHeightOffset, targetZ);
    this.birdEyeTargetX = targetX;
    this.birdEyeTargetZ = targetZ;
    this.buildCamDistance = targetDist;
    this.buildCamPitch = 0.52;
    this.detachedCam = true;
  }

  public setSurfaceTreatment(patch: Partial<PieceSurfaceTreatment>, applyToSelected = true): void {
    this.activeSurfaceTreatment = {
      ...this.activeSurfaceTreatment,
      ...patch,
    };
    if (applyToSelected) {
      if (this.selectedExternalId && this.externalTargets.has(this.selectedExternalId)) {
        const target = this.externalTargets.get(this.selectedExternalId)!;
        this.applyExternalMaterialAndTreatment(
          target,
          target.material,
          this.activeSurfaceTreatment,
          true
        );
      } else {
        const targetId = this.selectedPaintId ?? this.selectedMoveId ?? this.selectedRoofId;
        if (targetId && this.entries.has(targetId)) {
          const entry = this.entries.get(targetId)!;
          entry.piece.surfaceTreatment = { ...this.activeSurfaceTreatment };
          this.rebuildPieceEntry(targetId);
          this.rebuildStaticBatch();
          this.saveAll();
        }
      }
    }
    this.emitHud();
  }

  public applySurfaceTreatmentToCluster(): void {
    const extBuildingId =
      (this.selectedClusterId && this.externalBuildings.has(this.selectedClusterId)
        ? this.selectedClusterId
        : null) ??
      (this.selectedExternalId
        ? this.externalTargets.get(this.selectedExternalId)?.buildingId ?? null
        : null);
    if (extBuildingId) {
      const rec = this.externalBuildings.get(extBuildingId)!;
      const undoItems: Array<{
        id: string;
        material: BuildingMaterialId | null;
        surfaceTreatment?: PieceSurfaceTreatment;
      }> = [];
      let count = 0;
      for (const tid of rec.partIds) {
        const t = this.externalTargets.get(tid);
        if (t && (t.isExterior || t.role === 'wall' || t.role === 'roof' || t.role === 'stone' || t.role === 'trim')) {
          undoItems.push({
            id: t.id,
            material: t.material,
            surfaceTreatment: t.surfaceTreatment ? { ...t.surfaceTreatment } : undefined,
          });
          this.applyExternalMaterialAndTreatment(
            t,
            this.selectedMaterial,
            this.activeSurfaceTreatment,
            true
          );
          count++;
        }
      }
      if (count > 0) {
        this.pushUndo({ type: 'paintExternals', items: undoItems });
        AudioEngine.playSound('chime');
        this.cb.onToast?.(`Applied ${this.selectedMaterial} & surface finish to ${rec.name}`);
        this.emitHud();
        return;
      }
    }

    const targetId = this.selectedPaintId ?? this.selectedMoveId ?? this.selectedRoofId;
    let cluster: PlayerCottageCluster | undefined;
    if (targetId) {
      cluster = this.clusters.find((c) => c.pieceIds.includes(targetId));
    }
    if (!cluster && this.selectedClusterId) {
      cluster = this.clusters.find((c) => c.id === this.selectedClusterId);
    }
    if (!cluster && this.clusters.length > 0) {
      cluster = this.clusters[0];
    }
    if (!cluster) {
      this.cb.onToast?.('Select a building or structure first');
      return;
    }
    const pieceUndoItems: Array<{
      id: string;
      material: BuildingMaterialId;
      surfaceTreatment?: PieceSurfaceTreatment;
    }> = [];
    for (const pid of cluster.pieceIds) {
      const entry = this.entries.get(pid);
      if (entry) {
        pieceUndoItems.push({
          id: entry.piece.id,
          material: entry.piece.material,
          surfaceTreatment: entry.piece.surfaceTreatment
            ? { ...entry.piece.surfaceTreatment }
            : undefined,
        });
        const def = COTTAGE_PIECE_BY_ID[entry.piece.pieceId];
        if (def && (def.isPerimeter || def.isRoof || def.category === 'structure' || def.category === 'roofs')) {
          entry.piece.material = this.selectedMaterial;
        }
        entry.piece.surfaceTreatment = { ...this.activeSurfaceTreatment };
        this.rebuildPieceEntry(pid);
      }
    }
    if (pieceUndoItems.length > 0) {
      this.pushUndo({ type: 'paintPieces', items: pieceUndoItems });
    }
    this.rebuildStaticBatch();
    this.saveAll();
    AudioEngine.playSound('chime');
    this.cb.onToast?.(`Applied ${this.selectedMaterial} & surface finish to ${cluster.name}`);
    this.emitHud();
  }

  public stepSelectedPieceScale(delta: number): void {
    const targetId = this.selectedMoveId ?? this.selectedRoofId ?? this.selectedPaintId;
    if (!targetId || !this.entries.has(targetId)) {
      this.cb.onToast?.('Select a piece (Move, Roof, or Paint) to scale');
      return;
    }
    const entry = this.entries.get(targetId)!;
    const curScale = entry.piece.scale || 1;
    const nextScale = Math.min(2.5, Math.max(0.5, Math.round((curScale + delta) * 10) / 10));
    entry.piece.scale = nextScale;
    this.rebuildPieceEntry(targetId);
    this.rebuildStaticBatch();
    this.saveAll();
    AudioEngine.playSound('step');
    this.emitHud();
  }

  public isSelectedMoveResizable(): boolean {
    if (!this.selectedMoveId) return false;
    const entry = this.entries.get(this.selectedMoveId);
    return entry ? this.isResizableRoof(entry.piece.pieceId) : false;
  }

  public nudgeSelectedMovePos(patch: Partial<{ x: number; y: number; z: number }>): void {
    if (!this.selectedMoveId) return;
    const entry = this.entries.get(this.selectedMoveId);
    if (!entry) return;
    const snapBefore: PlayerBuiltPiece = {
      ...entry.piece,
      worldPos: [...entry.piece.worldPos],
      customDimensions: entry.piece.customDimensions ? { ...entry.piece.customDimensions } : undefined,
      roofAttachAnchor: entry.piece.roofAttachAnchor ? { ...entry.piece.roofAttachAnchor } : undefined,
    };
    const nextX = patch.x !== undefined ? Number(patch.x.toFixed(3)) : entry.piece.worldPos[0];
    const nextY = patch.y !== undefined ? Number(patch.y.toFixed(3)) : entry.piece.worldPos[1];
    const nextZ = patch.z !== undefined ? Number(patch.z.toFixed(3)) : entry.piece.worldPos[2];
    this.applyMovedPiecePosition(entry, nextX, nextY, nextZ, true);
    this.undoStack.push({ type: 'modify', piece: snapBefore });
    if (this.undoStack.length > 40) this.undoStack.shift();
    this.updateMoveGizmo();
    this.saveAll();
    this.recomputeClusters(false);
    this.emitHud();
  }

  public rotateSelectedMove(deltaDeg: number): void {
    if (!this.selectedMoveId) return;
    const entry = this.entries.get(this.selectedMoveId);
    if (!entry) return;
    const snapBefore: PlayerBuiltPiece = {
      ...entry.piece,
      worldPos: [...entry.piece.worldPos],
    };
    entry.piece.rotationDeg = ((entry.piece.rotationDeg + deltaDeg) % 360 + 360) % 360;
    entry.mesh.rotation.y = (entry.piece.rotationDeg * Math.PI) / 180;
    entry.proxy.rotation.y = entry.mesh.rotation.y;
    this.undoStack.push({ type: 'modify', piece: snapBefore });
    if (this.undoStack.length > 40) this.undoStack.shift();
    this.indexCachesDirty = true;
    this.staticBatchDirty = true;
    this.updateMoveGizmo();
    this.saveAll();
    this.recomputeClusters(false);
    this.emitHud();
  }

  public scaleSelectedMove(nextScale: number): void {
    if (!this.selectedMoveId) return;
    const entry = this.entries.get(this.selectedMoveId);
    if (!entry) return;
    const clamped = Number(THREE.MathUtils.clamp(nextScale, 0.35, 3.0).toFixed(2));
    const snapBefore: PlayerBuiltPiece = {
      ...entry.piece,
      worldPos: [...entry.piece.worldPos],
    };
    entry.piece.scale = clamped;
    entry.mesh.scale.setScalar(clamped);
    entry.proxy.scale.setScalar(clamped);
    this.undoStack.push({ type: 'modify', piece: snapBefore });
    if (this.undoStack.length > 40) this.undoStack.shift();
    this.indexCachesDirty = true;
    this.staticBatchDirty = true;
    this.updateMoveGizmo();
    this.saveAll();
    this.recomputeClusters(false);
    this.emitHud();
  }

  public snapSelectedMoveDownToSupport(): void {
    if (!this.selectedMoveId) return;
    const entry = this.entries.get(this.selectedMoveId);
    if (!entry) return;
    const p = entry.piece;
    const def = COTTAGE_PIECE_BY_ID[p.pieceId];
    const s = Math.max(0.25, p.scale || 1);
    const pw = (p.customDimensions?.width ?? def?.footprint[0] ?? 2.0) * s;
    const pd = (p.customDimensions?.length ?? def?.footprint[2] ?? 2.0) * s;
    const halfW = Math.max(pw, pd) * 0.5;

    let bestTopY: number | null = null;
    this.entries.forEach((other, oid) => {
      if (oid === p.id) return;
      const op = other.piece;
      const odef = COTTAGE_PIECE_BY_ID[op.pieceId];
      const os = Math.max(0.25, op.scale || 1);
      const ow = (op.customDimensions?.width ?? odef?.footprint[0] ?? 2.0) * os;
      const oh = (op.customDimensions?.height ?? odef?.footprint[1] ?? 2.0) * os;
      const od = (op.customDimensions?.length ?? odef?.footprint[2] ?? 2.0) * os;
      const oTop = op.worldPos[1] + oh;
      if (oTop > p.worldPos[1] + 0.15) return;
      const distX = Math.abs(op.worldPos[0] - p.worldPos[0]);
      const distZ = Math.abs(op.worldPos[2] - p.worldPos[2]);
      if (distX <= halfW + Math.max(ow, od) * 0.5 && distZ <= halfW + Math.max(ow, od) * 0.5) {
        if (bestTopY === null || oTop > bestTopY) bestTopY = oTop;
      }
    });

    const targetY =
      bestTopY !== null
        ? bestTopY - 0.03
        : this.cb.sampleGroundY(p.worldPos[0], p.worldPos[2]);
    this.nudgeSelectedMovePos({ y: targetY });
  }

  public getEffectiveInteractAction(piece: PlayerBuiltPiece): CottageInteractAction {
    if (piece.interactAction) return piece.interactAction;
    return COTTAGE_PIECE_BY_ID[piece.pieceId]?.interactAction ?? 'none';
  }

  public setPieceInteractAction(pieceId: string, action: CottageInteractAction): void {
    const entry = this.entries.get(pieceId);
    if (!entry) return;
    const snapBefore: PlayerBuiltPiece = {
      ...entry.piece,
      worldPos: [...entry.piece.worldPos],
      customDimensions: entry.piece.customDimensions ? { ...entry.piece.customDimensions } : undefined,
      roofAttachAnchor: entry.piece.roofAttachAnchor ? { ...entry.piece.roofAttachAnchor } : undefined,
    };
    entry.piece.interactAction = action;
    this.indexCachesDirty = true;
    this.undoStack.push({ type: 'modify', piece: snapBefore });
    if (this.undoStack.length > 40) this.undoStack.shift();
    this.saveAll();
    this.emitHud();
  }

  public isDraggingRoofHandle(): boolean {
    return this.activeDragHandle !== null || this.activeMoveHandle !== null;
  }

  public setFreePlace(next: boolean): void {
    this.freePlace = next;
    this.emitHud();
  }

  public toggleFreePlace(): void {
    this.setFreePlace(!this.freePlace);
  }

  public selectCategory(cat: CottagePieceCategory): void {
    this.selectedCategory = cat;
    this.activeSurfaceBrush = null;
    this.brushHoverRing.visible = false;
    this.navigateMode = false;
    this.paintMode = false;
    this.selectedPaintId = null;
    this.selectedExternalId = null;
    this.paintOutline.visible = false;
    this.moveMode = false;
    this.selectedMoveId = null;
    this.moveGizmoGroup.visible = false;
    const first = COTTAGE_PIECES.find((p) => p.category === cat);
    if (first && COTTAGE_PIECE_BY_ID[this.selectedPieceId]?.category !== cat) {
      this.selectPiece(first.id);
      return;
    }
    if (this.active && !this.removeMode && !this.copyMode && !this.resizeMode && !this.moveMode) {
      this.ensureGhostMesh();
    }
    this.emitHud();
  }

  public selectPiece(pieceId: CottagePieceId): void {
    const def = COTTAGE_PIECE_BY_ID[pieceId];
    if (!def) return;
    this.selectedPieceId = pieceId;
    this.selectedCategory = def.category;
    this.activeSurfaceBrush = null;
    this.brushHoverRing.visible = false;
    this.navigateMode = false;
    this.paintMode = false;
    this.selectedPaintId = null;
    this.selectedExternalId = null;
    this.removeMode = false;
    this.copyMode = false;
    this.resizeMode = false;
    this.moveMode = false;
    this.selectedMoveId = null;
    this.moveGizmoGroup.visible = false;
    this.manualNudgeActive = false;
    this.activeCustomDimensions = undefined;
    this.activeRoofWingMaterial = undefined;
    this.activeHasFlowerBox = undefined;
    this.hoveredCopyId = null;
    this.removeOutline.visible = false;
    this.copyOutline.visible = false;
    this.paintOutline.visible = false;
    if (!this.isResizableRoof(pieceId) || this.isRoofAttachmentPiece(pieceId) || def.category === 'elements') {
      this.selectedRoofId = null;
      this.resizeHandlesGroup.visible = false;
    }
    if (def.snapKind !== 'wall' && def.snapKind !== 'roof') {
      this.elevationStep = 0;
    }
    this.selectedMaterial = getDefaultMaterialForPieceInPack(pieceId, this.stylePackId);
    if (!def.allowedMaterials.includes(this.selectedMaterial)) {
      this.selectedMaterial = def.defaultMaterial;
    }
    if (this.active) {
      this.ensureGhostMesh(true);
    }
    this.emitHud();
  }

  public selectMaterial(mat: BuildingMaterialId): void {
    const isInspectingOrPainting =
      this.paintMode || this.navigateMode || this.selectedPaintId !== null || this.selectedExternalId !== null;
    const def = COTTAGE_PIECE_BY_ID[this.selectedPieceId];
    if (!isInspectingOrPainting) {
      if (!def) return;
      if (!def.allowedMaterials.includes(mat)) return;
    }
    this.selectedMaterial = mat;
    if (this.active && !this.paintMode && !this.navigateMode && !this.removeMode && !this.copyMode && !this.resizeMode && !this.moveMode) {
      this.ensureGhostMesh(true);
    }
    this.emitHud();
  }

  public selectStylePack(packId: BuildingStylePackId): void {
    if (!STYLE_PACK_BY_ID[packId]) return;
    this.stylePackId = packId;
    this.selectedMaterial = getDefaultMaterialForPieceInPack(this.selectedPieceId, packId);
    if (this.active) {
      this.ensureGhostMesh(true);
    }
    this.emitHud();
  }

  private applyPlacedPieceRotation(entry: PlacedEntry, newRotDeg: number): void {
    entry.piece.rotationDeg = ((Math.round(newRotDeg) % 360) + 360) % 360;
    const yRad = (entry.piece.rotationDeg * Math.PI) / 180;
    entry.mesh.rotation.y = yRad;
    entry.proxy.rotation.y = yRad;
    const dims = entry.piece.customDimensions;
    if (entry.piece.pieceId === 'cottageGable' && dims && dims.length > 0.68) {
      const localMidZ = (0.2 - dims.length) * 0.5;
      entry.proxy.position.x = entry.piece.worldPos[0] + localMidZ * Math.sin(yRad);
      entry.proxy.position.z = entry.piece.worldPos[2] + localMidZ * Math.cos(yRad);
    }
    entry.proxy.updateMatrix();
    if (!entry.mesh.visible) {
      this.staticBatchDirty = true;
    }
    if (entry.piece.pieceId === 'cottageTurret') {
      this.syncAttachedTurretCaps(entry.piece.id);
    } else if (this.isRoofSurfaceHost(entry.piece)) {
      this.syncAttachedRoofAccessories(entry.piece.id);
    }
  }

  public rotateStep(dir: 1 | -1 = 1): void {
    const step = this.freePlace ? 15 : 90;
    const targetId =
      this.moveMode && this.selectedMoveId
        ? this.selectedMoveId
        : this.selectedRoofId && this.entries.has(this.selectedRoofId)
        ? this.selectedRoofId
        : null;
    if (targetId) {
      const entry = this.entries.get(targetId);
      if (entry) {
        const snapBefore: PlayerBuiltPiece = {
          ...entry.piece,
          worldPos: [...entry.piece.worldPos],
          customDimensions: entry.piece.customDimensions ? { ...entry.piece.customDimensions } : undefined,
        };
        this.applyPlacedPieceRotation(entry, entry.piece.rotationDeg + dir * step);
        this.undoStack.push({ type: 'modify', piece: snapBefore });
        if (this.undoStack.length > 40) this.undoStack.shift();
        this.updateMoveGizmo();
        this.updateResizeHandles();
        this.saveAll();
        this.recomputeClusters(false);
        AudioEngine.playSound('step');
        this.emitHud();
        return;
      }
    }
    this.rotationDeg = ((this.rotationDeg + dir * step) % 360 + 360) % 360;
    this.emitHud();
  }

  public cycleVariantSeed(): void {
    this.variantSeed = (this.variantSeed % 12) + 1;
    if (this.active) {
      this.ensureGhostMesh(true);
    }
    this.emitHud();
  }

  private getElevationOffsetMeters(): number {
    const steps = [0, 1.1, 2.15, 3.25, 4.3];
    return steps[this.elevationStep] ?? 0;
  }

  private getStackLevelLabel(): string {
    const labels = ['Auto', '+1.1m Half', 'Story 2', 'Story 2½', 'Story 3'];
    return labels[this.elevationStep] ?? 'Auto';
  }

  public stepElevation(delta: 1 | -1): void {
    this.elevationStep = THREE.MathUtils.clamp(this.elevationStep + delta, 0, 4);
    this.emitHud();
  }

  private isResizableRoof(pieceId: CottagePieceId): boolean {
    if (COTTAGE_PIECE_BY_ID[pieceId]?.category === 'elements') return true;
    return (
      pieceId === 'mossyThatchRoof' ||
      pieceId === 'scallopedSlateRoof' ||
      pieceId === 'cottageGable' ||
      pieceId === 'eyebrowDormer' ||
      pieceId === 'roofGableWindow' ||
      pieceId === 'conicalTurretRoof' ||
      pieceId === 'cottageTurret' ||
      pieceId === 'stoneChimney' ||
      pieceId === 'timberPorchShelter'
    );
  }

  private getResizableBounds(pieceId: CottagePieceId): {
    minW: number;
    maxW: number;
    minL: number;
    maxL: number;
    minH: number;
    maxH: number;
    isRadial: boolean;
    isSquare: boolean;
    isCentered: boolean;
  } {
    if (COTTAGE_PIECE_BY_ID[pieceId]?.category === 'elements') {
      return { minW: 0.25, maxW: 9.0, minL: 0.06, maxL: 1.2, minH: 0.12, maxH: 5.5, isRadial: false, isSquare: false, isCentered: true };
    }
    switch (pieceId) {
      case 'eyebrowDormer':
        return { minW: 0.75, maxW: 4.2, minL: 0.9, maxL: 5.0, minH: 0.75, maxH: 3.6, isRadial: false, isSquare: false, isCentered: true };
      case 'roofGableWindow':
        return { minW: 0.78, maxW: 4.5, minL: 0.95, maxL: 5.2, minH: 0.8, maxH: 3.8, isRadial: false, isSquare: false, isCentered: true };
      case 'timberPorchShelter':
        return { minW: 1.5, maxW: 6.0, minL: 1.1, maxL: 4.5, minH: 2.1, maxH: 4.6, isRadial: false, isSquare: false, isCentered: true };
      case 'cottageGable':
        return { minW: 1.2, maxW: 14.0, minL: 0.45, maxL: 16.0, minH: 0.65, maxH: 4.8, isRadial: false, isSquare: false, isCentered: false };
      case 'conicalTurretRoof':
        return { minW: 1.08, maxW: 9.5, minL: 1.08, maxL: 9.5, minH: 0.94, maxH: 6.5, isRadial: true, isSquare: false, isCentered: true };
      case 'cottageTurret':
        return { minW: 1.35, maxW: 5.2, minL: 1.35, maxL: 5.2, minH: 0.9, maxH: 7.5, isRadial: true, isSquare: false, isCentered: true };
      case 'stoneChimney':
        return { minW: 0.65, maxW: 2.4, minL: 0.65, maxL: 2.4, minH: 1.3, maxH: 6.5, isRadial: false, isSquare: true, isCentered: true };
      default:
        return { minW: 1.6, maxW: 16.0, minL: 1.6, maxL: 16.0, minH: 0.8, maxH: 5.2, isRadial: false, isSquare: false, isCentered: false };
    }
  }

  private isRoofSurfaceHost(piece: PlayerBuiltPiece): boolean {
    if (
      piece.pieceId === 'mossyThatchRoof' ||
      piece.pieceId === 'scallopedSlateRoof' ||
      piece.pieceId === 'conicalTurretRoof'
    ) {
      return true;
    }
    if (piece.pieceId === 'cottageGable' && (piece.customDimensions?.length ?? 0.52) > 0.65) {
      return true;
    }
    return false;
  }

  private isRoofAttachmentPiece(pieceId: CottagePieceId): boolean {
    return (
      pieceId === 'eyebrowDormer' ||
      pieceId === 'roofGableWindow' ||
      pieceId === 'stoneChimney' ||
      pieceId === 'cottageTurret' ||
      pieceId === 'conicalTurretRoof'
    );
  }

  private getRoofDims(piece: PlayerBuiltPiece): { width: number; length: number; height: number } {
    if (piece.customDimensions) {
      return {
        width: piece.customDimensions.width,
        length: piece.customDimensions.length,
        height: piece.customDimensions.height,
      };
    }
    const def = COTTAGE_PIECE_BY_ID[piece.pieceId];
    if (def && def.category === 'elements') {
      return { width: def.footprint[0], length: def.footprint[2], height: def.footprint[1] };
    }
    if (piece.pieceId === 'cottageTurret') {
      const h = piece.attachedToRoofId || (piece.roofDropDepth ?? 0) > 0.05 ? 1.95 : 3.05;
      return { width: 2.3, length: 2.3, height: h };
    }
    if (piece.pieceId === 'stoneChimney') {
      return { width: 0.96, length: 0.96, height: 2.65 };
    }
    if (piece.pieceId === 'conicalTurretRoof') {
      return { width: 2.7, length: 2.7, height: 2.38 };
    }
    if (piece.pieceId === 'cottageGable') {
      return { width: 2.04, length: 0.52, height: 1.48 };
    }
    if (piece.pieceId === 'eyebrowDormer') {
      return { width: 1.35, length: 1.65, height: 1.25 };
    }
    if (piece.pieceId === 'roofGableWindow') {
      return { width: 1.38, length: 1.75, height: 1.38 };
    }
    if (piece.pieceId === 'timberPorchShelter') {
      return { width: 2.25, length: 1.65, height: 2.85 };
    }
    if (piece.pieceId === 'scallopedSlateRoof') {
      return { width: 2.35, length: 2.24, height: 1.52 };
    }
    return { width: 2.35, length: 2.24, height: 1.48 };
  }

  private getActiveElementEntry(): PlacedEntry | null {
    const candidateIds = [this.selectedMoveId, this.selectedRoofId, this.selectedPaintId];
    for (const id of candidateIds) {
      if (!id) continue;
      const e = this.entries.get(id);
      if (e && COTTAGE_PIECE_BY_ID[e.piece.pieceId]?.category === 'elements') {
        return e;
      }
    }
    return null;
  }

  public setElementParams(
    patch: Partial<{
      width: number;
      height: number;
      length: number;
      depthOffset: number;
      flipElement: boolean;
      beamThickness: number;
    }>
  ): void {
    const entry = this.getActiveElementEntry();
    if (entry) {
      const snapBefore: PlayerBuiltPiece = {
        ...entry.piece,
        worldPos: [...entry.piece.worldPos],
        customDimensions: entry.piece.customDimensions ? { ...entry.piece.customDimensions } : undefined,
      };
      const cur = this.getRoofDims(entry.piece);
      const nextW = THREE.MathUtils.clamp(Number((patch.width ?? cur.width).toFixed(2)), 0.25, 9.0);
      const nextH = THREE.MathUtils.clamp(Number((patch.height ?? cur.height).toFixed(2)), 0.12, 5.5);
      const nextL = THREE.MathUtils.clamp(Number((patch.length ?? cur.length).toFixed(2)), 0.06, 1.2);
      entry.piece.customDimensions = { width: nextW, length: nextL, height: nextH };
      if (patch.depthOffset !== undefined) {
        entry.piece.depthOffset = THREE.MathUtils.clamp(Number(patch.depthOffset.toFixed(3)), -0.22, 0.28);
      }
      if (patch.flipElement !== undefined) {
        entry.piece.flipElement = patch.flipElement;
      }
      if (patch.beamThickness !== undefined) {
        entry.piece.beamThickness = THREE.MathUtils.clamp(Number(patch.beamThickness.toFixed(3)), 0.08, 0.42);
      }
      this.undoStack.push({ type: 'modify', piece: snapBefore });
      if (this.undoStack.length > 40) this.undoStack.shift();
      this.rebuildPieceEntry(entry.piece.id);
      this.rebuildStaticBatch();
      this.updateResizeHandles();
      this.updateMoveGizmo();
      this.saveAll();
      this.emitHud();
      return;
    }

    const def = COTTAGE_PIECE_BY_ID[this.selectedPieceId];
    if (patch.width !== undefined || patch.height !== undefined || patch.length !== undefined) {
      const base = this.activeCustomDimensions ?? {
        width: def?.footprint[0] ?? 2.0,
        height: def?.footprint[1] ?? 1.8,
        length: def?.footprint[2] ?? 0.16,
      };
      this.activeCustomDimensions = {
        width: THREE.MathUtils.clamp(Number((patch.width ?? base.width).toFixed(2)), 0.25, 9.0),
        height: THREE.MathUtils.clamp(Number((patch.height ?? base.height).toFixed(2)), 0.12, 5.5),
        length: THREE.MathUtils.clamp(Number((patch.length ?? base.length).toFixed(2)), 0.06, 1.2),
      };
    }
    if (patch.depthOffset !== undefined) {
      this.previewDepthOffset = THREE.MathUtils.clamp(Number(patch.depthOffset.toFixed(3)), -0.22, 0.28);
    }
    if (patch.flipElement !== undefined) {
      this.previewFlipElement = patch.flipElement;
    }
    if (patch.beamThickness !== undefined) {
      this.previewBeamThickness = THREE.MathUtils.clamp(Number(patch.beamThickness.toFixed(3)), 0.08, 0.42);
    }
    if (this.active && !this.activeSurfaceBrush) {
      this.ensureGhostMesh(true);
    }
    this.emitHud();
  }

  public toggleFlipElement(): void {
    const entry = this.getActiveElementEntry();
    const curFlip = entry ? Boolean(entry.piece.flipElement) : this.previewFlipElement;
    this.setElementParams({ flipElement: !curFlip });
    AudioEngine.playSound('step');
  }

  public autoFitSelectedElement(): void {
    const entry = this.getActiveElementEntry();
    if (!entry) {
      this.cb.onToast?.('Place or select a beam, brace, or trim element first.');
      return;
    }
    const dims = this.getRoofDims(entry.piece);
    const rotRad = (entry.piece.rotationDeg * Math.PI) / 180;
    const outX = Math.sin(rotRad);
    const outZ = Math.cos(rotRad);
    const center = new THREE.Vector3(
      entry.piece.worldPos[0] + outX * 0.65,
      entry.piece.worldPos[1] + dims.height * 0.5,
      entry.piece.worldPos[2] + outZ * 0.65
    );
    const dir = new THREE.Vector3(-outX, 0, -outZ).normalize();
    _raycaster.set(center, dir);
    const targets: THREE.Object3D[] = [
      ...this.proxyMeshes.filter((p) => p.userData.playerBuiltPieceId !== entry.piece.id),
      ...this.externalPickMeshes.filter((m) => this.isObjectChainVisible(m)),
    ];
    const hits = _raycaster.intersectObjects(targets, false);
    if (hits.length === 0 || hits[0].distance > 3.2) {
      this.cb.onToast?.('Move element near a wall to auto-fit it to that bay.');
      return;
    }

    const hit = hits[0];
    const snapBefore: PlayerBuiltPiece = {
      ...entry.piece,
      worldPos: [...entry.piece.worldPos],
      customDimensions: entry.piece.customDimensions ? { ...entry.piece.customDimensions } : undefined,
    };

    const pid = hit.object.userData.playerBuiltPieceId as string | undefined;
    const extId = hit.object.userData.externalArchTargetId as string | undefined;

    let wallW = dims.width;
    let wallH = dims.height;
    let targetCenterY = entry.piece.worldPos[1] + dims.height * 0.5;
    let wallName = 'wall bay';

    if (pid && this.entries.has(pid)) {
      const host = this.entries.get(pid)!;
      const hDef = COTTAGE_PIECE_BY_ID[host.piece.pieceId];
      const hDims = host.piece.customDimensions;
      wallW = hDims ? hDims.width : hDef?.footprint[0] ?? 2.05;
      wallH = hDims ? hDims.height : hDef?.footprint[1] ?? 2.15;
      targetCenterY = host.piece.worldPos[1] + wallH * 0.5;
      wallName = hDef?.shortLabel ?? 'cottage wall';
    } else if (extId && this.externalTargets.has(extId)) {
      const ext = this.externalTargets.get(extId)!;
      wallName = `${ext.buildingName} ${ext.partLabel}`;
      hit.object.updateWorldMatrix(true, false);
      _tmpBox.setFromObject(hit.object);
      const size = _tmpBox.getSize(_tmpVec);
      const boxCenter = _tmpBox.getCenter(_hitPoint);
      const horizSpan = Math.abs(dir.x) > Math.abs(dir.z) ? size.z : size.x;
      wallW = THREE.MathUtils.clamp(Number(horizSpan.toFixed(2)), 1.1, 4.2);
      wallH = THREE.MathUtils.clamp(Number(size.y.toFixed(2)), 1.0, 3.6);
      targetCenterY = boxCenter.y;
    }

    const pidElem = entry.piece.pieceId;
    const keepSlimH =
      pidElem === 'wallBeamHorizontal' ||
      pidElem === 'windowLedgeSill' ||
      pidElem === 'scallopedEaveTrim' ||
      pidElem === 'ironWallStrap' ||
      pidElem === 'logEndBracket';
    const keepSlimW =
      pidElem === 'wallBeamVertical' ||
      pidElem === 'stoneCornerQuoin' ||
      pidElem === 'roofRidgeFinial' ||
      pidElem === 'logEndBracket';

    const newW = keepSlimW ? dims.width : THREE.MathUtils.clamp(Number(wallW.toFixed(2)), 0.35, 6.0);
    const newH = keepSlimH ? dims.height : THREE.MathUtils.clamp(Number(wallH.toFixed(2)), 0.25, 4.5);

    entry.piece.customDimensions = {
      width: newW,
      height: newH,
      length: dims.length,
    };
    const surfPt = hit.point;
    const hitNorm = hit.face
      ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize()
      : new THREE.Vector3(outX, 0, outZ);
    if (hitNorm.dot(dir) > 0) hitNorm.negate();

    entry.piece.worldPos = [
      Number((surfPt.x + hitNorm.x * 0.015).toFixed(3)),
      Number((keepSlimH ? entry.piece.worldPos[1] : targetCenterY - newH * 0.5).toFixed(3)),
      Number((surfPt.z + hitNorm.z * 0.015).toFixed(3)),
    ];
    entry.piece.rotationDeg = Number(((Math.atan2(hitNorm.x, hitNorm.z) * 180) / Math.PI).toFixed(1));

    this.undoStack.push({ type: 'modify', piece: snapBefore });
    if (this.undoStack.length > 40) this.undoStack.shift();
    this.rebuildPieceEntry(entry.piece.id);
    this.rebuildStaticBatch();
    this.updateResizeHandles();
    this.updateMoveGizmo();
    this.saveAll();
    this.emitHud();
    AudioEngine.playSound('whoosh');
    this.cb.onToast?.(`Fitted to ${wallName} (${newW.toFixed(1)}×${newH.toFixed(1)}m)`);
  }

  public registerGroundTargets(objs: THREE.Object3D[]): void {
    this.groundPickTargets = objs.filter(Boolean);
  }

  public setSurfaceBrush(kind: SurfaceBrushKind | null): void {
    if (this.activeSurfaceBrush === kind) return;
    this.activeSurfaceBrush = kind;
    this.activeBrushStroke = null;
    if (kind !== null) {
      this.navigateMode = false;
      this.paintMode = false;
      this.removeMode = false;
      this.copyMode = false;
      this.resizeMode = false;
      this.moveMode = false;
      this.selectedRoofId = null;
      this.selectedMoveId = null;
      this.resizeHandlesGroup.visible = false;
      this.moveGizmoGroup.visible = false;
      this.removeOutline.visible = false;
      this.copyOutline.visible = false;
      this.paintOutline.visible = false;
      if (this.ghostGroup) this.ghostGroup.visible = false;
      this.alignRing.visible = false;
      const labels: Record<SurfaceBrushKind, string> = {
        moss: 'Moss Clumps Brush ON — drag across walls or stonework',
        ivy: 'Climbing Ivy Brush ON — drag vines along walls',
        weeds: 'Crevice Weeds Brush ON — paint grass & cobble weeds',
        crack: '3D Cracks Brush ON — draw fractured wall fissures',
        chip: 'Chipped Wall Brush ON — dab fractured cavities onto stone/plaster',
        paintChip: 'Chipped Paint Brush ON — dab delicate off-white peeling paint onto walls',
        grassPatch: 'Path Grass Clumps ON — paint rounded grass mound masses along path centers',
        pebbles: 'Path Pebbles ON — scatter small multi-hue pebbles along roads & edges',
        cobblestone: 'Path Cobblestone ON — paint complete non-overlapping 3D cobblestones',
        puddle: 'Path Puddle ON — click or drag to stamp unique reflective puddles',
        erase: 'Detail Eraser ON — drag over wall or path painted details to remove',
      };
      this.cb.onToast?.(labels[kind]);
    } else {
      this.brushHoverRing.visible = false;
      if (this.active && !this.navigateMode && !this.removeMode && !this.copyMode && !this.resizeMode && !this.moveMode && !this.paintMode) {
        this.ensureGhostMesh();
      }
    }
    this.emitHud();
  }

  private isGroundPathBrush(kind: SurfaceBrushKind | null): boolean {
    return kind === 'grassPatch' || kind === 'pebbles' || kind === 'cobblestone' || kind === 'puddle';
  }

  public setSurfaceBrushSettings(
    patch: Partial<{ size: number; density: number; creviceLock: boolean }>
  ): void {
    if (patch.size !== undefined) {
      this.surfaceBrushSize = THREE.MathUtils.clamp(Number(patch.size.toFixed(2)), 0.18, 1.8);
    }
    if (patch.density !== undefined) {
      this.surfaceBrushDensity = THREE.MathUtils.clamp(Number(patch.density.toFixed(2)), 0.25, 1.5);
    }
    if (patch.creviceLock !== undefined) {
      this.surfaceBrushCreviceLock = patch.creviceLock;
    }
    this.emitHud();
  }

  public clearSurfaceDetails(): void {
    if (this.surfaceStrokes.length === 0) return;
    this.undoStack.push({
      type: 'removeStrokes',
      strokes: this.surfaceStrokes.map((s) => ({
        ...s,
        points: s.points.map((p) => ({ pos: [...p.pos], normal: [...p.normal], seed: p.seed, size: p.size })),
      })),
    });
    if (this.undoStack.length > 40) this.undoStack.shift();
    this.strokeMeshes.forEach((grp) => {
      this.surfaceDetailsGroup.remove(grp);
      disposeObject3D(grp);
    });
    this.strokeMeshes.clear();
    this.cobbleKeysByStroke.clear();
    this.surfaceStrokes = [];
    persistSavedSurfaceStrokes(this.storageSubKey, this.surfaceStrokes);
    AudioEngine.playSound('step');
    this.emitHud();
    this.cb.onToast?.('Cleared painted wall & path details');
  }

  private spawnStrokeMesh(stroke: SurfaceDetailStroke): void {
    const existing = this.strokeMeshes.get(stroke.id);
    if (existing) {
      this.surfaceDetailsGroup.remove(existing);
      disposeObject3D(existing);
      this.strokeMeshes.delete(stroke.id);
    }
    this.cobbleKeysByStroke.delete(stroke.id);
    if (stroke.points.length === 0) return;

    let excludeCobbleKeys: Set<string> | undefined;
    if (stroke.kind === 'cobblestone' && this.cobbleKeysByStroke.size > 0) {
      excludeCobbleKeys = new Set<string>();
      this.cobbleKeysByStroke.forEach((keys, sid) => {
        if (sid === stroke.id) return;
        keys.forEach((k) => excludeCobbleKeys!.add(k));
      });
    }

    const grp = buildSurfaceDetailStrokeMesh(stroke, {
      sampleGroundY: this.cb.sampleGroundY,
      excludeCobbleKeys,
      onClaimCobbleKeys:
        stroke.kind === 'cobblestone'
          ? (keys) => {
              this.cobbleKeysByStroke.set(stroke.id, new Set(keys));
            }
          : undefined,
    });
    this.surfaceDetailsGroup.add(grp);
    this.strokeMeshes.set(stroke.id, grp);
  }

  private rayIntersectTerrainExact(
    ray: THREE.Ray,
    maxDist = 64
  ): { point: THREE.Vector3; normal: THREE.Vector3; dist: number } | null {
    if (ray.direction.y > -0.02 && ray.origin.y > this.cb.sampleGroundY(ray.origin.x, ray.origin.z) + 0.5) {
      // Looking nearly parallel or upward above terrain
      _groundPlane.set(new THREE.Vector3(0, 1, 0), -this.buildCamTarget.y);
      const planeHit = ray.intersectPlane(_groundPlane, _hitPoint);
      if (!planeHit) return null;
      const dist = planeHit.distanceTo(ray.origin);
      if (dist > maxDist) return null;
    }

    const steps = 28;
    const stepLen = maxDist / steps;
    let prevT = 0;
    let prevDiff = ray.origin.y - this.cb.sampleGroundY(ray.origin.x, ray.origin.z);
    for (let i = 1; i <= steps; i++) {
      const t = i * stepLen;
      const px = ray.origin.x + ray.direction.x * t;
      const pz = ray.origin.z + ray.direction.z * t;
      const py = ray.origin.y + ray.direction.y * t;
      const diff = py - this.cb.sampleGroundY(px, pz);
      if (diff <= 0 && prevDiff > 0) {
        // Binary refine between prevT and t
        let lo = prevT;
        let hi = t;
        for (let b = 0; b < 5; b++) {
          const mid = (lo + hi) * 0.5;
          const mx = ray.origin.x + ray.direction.x * mid;
          const mz = ray.origin.z + ray.direction.z * mid;
          const my = ray.origin.y + ray.direction.y * mid;
          if (my - this.cb.sampleGroundY(mx, mz) > 0) {
            lo = mid;
          } else {
            hi = mid;
          }
        }
        const hitT = (lo + hi) * 0.5;
        const hx = ray.origin.x + ray.direction.x * hitT;
        const hz = ray.origin.z + ray.direction.z * hitT;
        const hy = this.cb.sampleGroundY(hx, hz);
        const hL = this.cb.sampleGroundY(hx - 0.14, hz);
        const hR = this.cb.sampleGroundY(hx + 0.14, hz);
        const hD = this.cb.sampleGroundY(hx, hz - 0.14);
        const hU = this.cb.sampleGroundY(hx, hz + 0.14);
        const norm = new THREE.Vector3(hL - hR, 0.28, hD - hU).normalize();
        return { point: new THREE.Vector3(hx, hy, hz), normal: norm, dist: hitT };
      }
      prevT = t;
      prevDiff = diff;
    }
    return null;
  }

  private pickSurfaceBrushHit(
    ndcX: number,
    ndcY: number,
    camera: THREE.Camera
  ): {
    point: THREE.Vector3;
    normal: THREE.Vector3;
    isGround: boolean;
    hitMaterialId?: BuildingMaterialId;
  } | null {
    _ndcVec.set(ndcX, ndcY);
    _raycaster.setFromCamera(_ndcVec, camera);

    const meshTargets: THREE.Object3D[] = [];
    for (let i = 0; i < this.externalPickMeshes.length; i++) {
      const m = this.externalPickMeshes[i];
      if (this.isObjectChainVisible(m)) meshTargets.push(m);
    }
    this.entries.forEach((e) => {
      if (e.roofFade >= 0.7) return;
      if (COTTAGE_PIECE_BY_ID[e.piece.pieceId]?.category === 'elements') {
        meshTargets.push(e.mesh);
      } else {
        meshTargets.push(e.mesh);
      }
    });

    let bestMeshHit: {
      point: THREE.Vector3;
      normal: THREE.Vector3;
      dist: number;
      matId?: BuildingMaterialId;
    } | null = null;

    if (meshTargets.length > 0) {
      const hits = _raycaster.intersectObjects(meshTargets, true);
      for (let i = 0; i < hits.length; i++) {
        const h = hits[i];
        if (h.distance > 64) break;
        if (
          h.object.userData?.isTransparentGlass ||
          h.object.userData?.isLanternHalo ||
          h.object.userData?.isLanternSource
        ) {
          continue;
        }
        if (!this.isObjectChainVisible(h.object)) continue;
        const n = h.face
          ? h.face.normal.clone().transformDirection(h.object.matrixWorld).normalize()
          : new THREE.Vector3(0, 1, 0);
        if (n.dot(_raycaster.ray.direction) > 0) n.negate();

        // Keep Path brushes (grass clumps, pebbles, cobblestones, puddles) on horizontal ground/walkways, never climbing vertical walls
        if (this.isGroundPathBrush(this.activeSurfaceBrush) && n.y < 0.55) {
          continue;
        }

        let matId: BuildingMaterialId | undefined;
        let cur: THREE.Object3D | null = h.object;
        while (cur) {
          const extId = cur.userData?.externalArchTargetId as string | undefined;
          if (extId) {
            matId = this.externalTargets.get(extId)?.material ?? undefined;
            break;
          }
          if (cur.parent === this.piecesGroup) {
            this.entries.forEach((e) => {
              if (e.mesh === cur) matId = e.piece.material;
            });
            break;
          }
          cur = cur.parent;
        }
        bestMeshHit = { point: h.point.clone(), normal: n, dist: h.distance, matId };
        break;
      }
    }

    const terrainHit = this.rayIntersectTerrainExact(_raycaster.ray, 64);
    if (bestMeshHit && (!terrainHit || bestMeshHit.dist <= terrainHit.dist + 0.08)) {
      return {
        point: bestMeshHit.point,
        normal: bestMeshHit.normal,
        isGround: bestMeshHit.normal.y > 0.85,
        hitMaterialId: bestMeshHit.matId,
      };
    }
    if (terrainHit) {
      return {
        point: terrainHit.point,
        normal: terrainHit.normal,
        isGround: true,
      };
    }
    return null;
  }

  private sampleCreviceAdjustedPoint(
    hit: { point: THREE.Vector3; normal: THREE.Vector3; isGround: boolean; hitMaterialId?: BuildingMaterialId },
    kind: Exclude<SurfaceBrushKind, 'erase'>
  ): SurfaceDetailPoint | null {
    const brushR = this.surfaceBrushSize;
    const posHash =
      (Math.abs(Math.floor(hit.point.x * 73856093)) ^
        Math.abs(Math.floor(hit.point.y * 19349663)) ^
        Math.abs(Math.floor(hit.point.z * 83492791))) >>>
      0;
    // Puddles & chipped paint receive fresh random entropy on every stamp so each dab is uniquely shaped
    const baseSeed =
      kind === 'puddle' || kind === 'paintChip'
        ? (posHash ^ ((Math.random() * 0xffffffff) >>> 0) ^ (Date.now() & 0xffff)) >>> 0
        : posHash;

    if (kind === 'weeds' && this.surfaceBrushCreviceLock) {
      if (hit.hitMaterialId) {
        const checkLum = (px: number, py: number, pz: number): number => {
          const u = Math.abs(hit.normal.y) > 0.7 ? px / WORLD_TEX_TILE_METERS : (px + pz) / WORLD_TEX_TILE_METERS;
          const v = Math.abs(hit.normal.y) > 0.7 ? pz / WORLD_TEX_TILE_METERS : py / WORLD_TEX_TILE_METERS;
          return sampleMaterialBumpLuminance(hit.hitMaterialId!, u, v);
        };
        let bestPt = hit.point.clone();
        let bestLum = checkLum(bestPt.x, bestPt.y, bestPt.z);
        if (bestLum > 0.44) {
          const right = new THREE.Vector3();
          const up = new THREE.Vector3();
          const ref = Math.abs(hit.normal.y) < 0.85 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
          right.crossVectors(ref, hit.normal).normalize();
          up.crossVectors(hit.normal, right).normalize();
          for (let i = 1; i <= 18; i++) {
            const ang = i * 2.39996;
            const r = Math.sqrt(i / 18) * brushR * 0.85;
            const cand = hit.point
              .clone()
              .addScaledVector(right, Math.cos(ang) * r)
              .addScaledVector(up, Math.sin(ang) * r);
            const lum = checkLum(cand.x, cand.y, cand.z);
            if (lum < bestLum) {
              bestLum = lum;
              bestPt = cand;
            }
          }
          if (bestLum > 0.48) return null;
        }
        return {
          pos: [Number(bestPt.x.toFixed(3)), Number(bestPt.y.toFixed(3)), Number(bestPt.z.toFixed(3))],
          normal: [Number(hit.normal.x.toFixed(3)), Number(hit.normal.y.toFixed(3)), Number(hit.normal.z.toFixed(3))],
          seed: baseSeed,
          size: Number(brushR.toFixed(3)),
        };
      }

      if (hit.isGround) {
        let bestX = hit.point.x;
        let bestZ = hit.point.z;
        let bestFactor = sampleCobbleRoadCreviceFactor(bestX, bestZ);
        if (bestFactor < 0.34) {
          for (let i = 1; i <= 22; i++) {
            const ang = i * 2.39996;
            const r = Math.sqrt(i / 22) * brushR * 0.92;
            const cx = hit.point.x + Math.cos(ang) * r;
            const cz = hit.point.z + Math.sin(ang) * r;
            const f = sampleCobbleRoadCreviceFactor(cx, cz);
            if (f > bestFactor) {
              bestFactor = f;
              bestX = cx;
              bestZ = cz;
            }
          }
          if (bestFactor < 0.28) return null;
        }
        const bestY = this.cb.sampleGroundY(bestX, bestZ);
        return {
          pos: [Number(bestX.toFixed(3)), Number(bestY.toFixed(3)), Number(bestZ.toFixed(3))],
          normal: [Number(hit.normal.x.toFixed(3)), Number(hit.normal.y.toFixed(3)), Number(hit.normal.z.toFixed(3))],
          seed: baseSeed,
          size: Number(brushR.toFixed(3)),
        };
      }
    }

    return {
      pos: [Number(hit.point.x.toFixed(3)), Number(hit.point.y.toFixed(3)), Number(hit.point.z.toFixed(3))],
      normal: [Number(hit.normal.x.toFixed(3)), Number(hit.normal.y.toFixed(3)), Number(hit.normal.z.toFixed(3))],
      seed: baseSeed,
      size: Number(brushR.toFixed(3)),
    };
  }

  private eraseSurfaceDetailsNear(point: THREE.Vector3, radius: number): boolean {
    const rSq = radius * radius;
    let changed = false;
    const nextStrokes: SurfaceDetailStroke[] = [];
    for (const stroke of this.surfaceStrokes) {
      const kept = stroke.points.filter((p) => {
        const dx = p.pos[0] - point.x;
        const dy = p.pos[1] - point.y;
        const dz = p.pos[2] - point.z;
        return dx * dx + dy * dy + dz * dz > rSq;
      });
      if (kept.length !== stroke.points.length) {
        changed = true;
        if (kept.length > 0) {
          const updated: SurfaceDetailStroke = { ...stroke, points: kept };
          nextStrokes.push(updated);
          this.spawnStrokeMesh(updated);
        } else {
          const oldGrp = this.strokeMeshes.get(stroke.id);
          if (oldGrp) {
            this.surfaceDetailsGroup.remove(oldGrp);
            disposeObject3D(oldGrp);
            this.strokeMeshes.delete(stroke.id);
          }
          this.cobbleKeysByStroke.delete(stroke.id);
        }
      } else {
        nextStrokes.push(stroke);
      }
    }
    if (changed) {
      this.surfaceStrokes = nextStrokes;
    }
    return changed;
  }

  private sampleRoofSurfaceLocalY(roofEntry: PlacedEntry, lx: number, lz: number): number {
    const dims = this.getRoofDims(roofEntry.piece);
    const metrics = roofEntry.mesh.userData.roofMetrics as RoofMetrics | undefined;
    if (metrics?.kind === 'conical' || roofEntry.piece.pieceId === 'conicalTurretRoof') {
      const radius = metrics?.radius ?? dims.width * 0.52;
      const peakY = metrics?.peakY ?? dims.height;
      const t = THREE.MathUtils.clamp(Math.hypot(lx, lz) / Math.max(0.3, radius), 0, 1);
      return peakY * (1 - t) + 0.04;
    }
    const halfSpan = metrics?.halfSpan ?? dims.width * 0.5 + 0.16;
    const peakY = metrics?.peakY ?? dims.height;
    const eaveY = metrics?.eaveY ?? -0.06;
    const v = THREE.MathUtils.clamp(Math.abs(lx) / Math.max(0.3, halfSpan), 0, 1);
    return peakY - v * (peakY - eaveY) - Math.sin(v * Math.PI) * 0.06;
  }

  private computeRoofDropProfile(
    roofEntry: PlacedEntry,
    centerLX: number,
    centerLZ: number,
    footprintRadius: number
  ): { anchorLocalY: number; dropDepth: number } {
    const dims = this.getRoofDims(roofEntry.piece);
    const metrics = roofEntry.mesh.userData.roofMetrics as RoofMetrics | undefined;
    const halfSpan = metrics?.halfSpan ?? dims.width * 0.5 + 0.16;
    const halfLen = dims.length * 0.5;
    const isGableWing = roofEntry.piece.pieceId === 'cottageGable';
    const minZ = isGableWing ? -dims.length : -halfLen;
    const maxZ = isGableWing ? 0.15 : halfLen;
    const maxRad = metrics?.kind === 'conical' ? metrics.radius ?? dims.width * 0.52 : halfSpan;

    let minY = this.sampleRoofSurfaceLocalY(roofEntry, centerLX, centerLZ);
    let maxY = minY;
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      let sx = centerLX + Math.cos(ang) * footprintRadius;
      let sz = centerLZ + Math.sin(ang) * footprintRadius;
      if (metrics?.kind === 'conical') {
        const r = Math.hypot(sx, sz);
        if (r > maxRad) {
          sx = (sx / r) * maxRad;
          sz = (sz / r) * maxRad;
        }
      } else {
        sx = THREE.MathUtils.clamp(sx, -halfSpan, halfSpan);
        sz = THREE.MathUtils.clamp(sz, minZ, maxZ);
      }
      const sy = this.sampleRoofSurfaceLocalY(roofEntry, sx, sz);
      if (sy < minY) minY = sy;
      if (sy > maxY) maxY = sy;
    }

    const anchorLocalY = maxY - 0.12;
    const dropDepth = THREE.MathUtils.clamp(maxY - minY + 0.48, 0.52, 3.2);
    return {
      anchorLocalY: Number(anchorLocalY.toFixed(3)),
      dropDepth: Number(dropDepth.toFixed(3)),
    };
  }

  private computeCrossGableAutoConnect(
    gableX: number,
    gableY: number,
    gableZ: number,
    gableRotDeg: number,
    gableWidth: number
  ): {
    length: number;
    height: number;
    y: number;
    roofWingMaterial: BuildingMaterialId;
    label: string;
  } | null {
    const gYaw = (gableRotDeg * Math.PI) / 180;
    // Front face points along +Z local; wing projects inward along -Z local
    const inX = -Math.sin(gYaw);
    const inZ = -Math.cos(gYaw);

    let bestScore = Infinity;
    let bestResult: {
      length: number;
      height: number;
      y: number;
      roofWingMaterial: BuildingMaterialId;
      label: string;
    } | null = null;

    this.entries.forEach((roofEntry) => {
      if (
        roofEntry.piece.pieceId !== 'mossyThatchRoof' &&
        roofEntry.piece.pieceId !== 'scallopedSlateRoof'
      ) {
        return;
      }
      const rDims = this.getRoofDims(roofEntry.piece);
      const [rx, ry, rz] = roofEntry.piece.worldPos;
      if (Math.abs(gableY - ry) > 1.75) return;

      const rYaw = (roofEntry.piece.rotationDeg * Math.PI) / 180;
      const rCos = Math.cos(rYaw);
      const rSin = Math.sin(rYaw);

      const relX = gableX - rx;
      const relZ = gableZ - rz;
      const gRx = relX * rCos - relZ * rSin;
      const gRz = relX * rSin + relZ * rCos;

      const inRx = inX * rCos - inZ * rSin;
      const inRz = inX * rSin + inZ * rCos;

      // Case 1: Perpendicular cross-gable pointing inward toward main roof's ridge line (x = 0)
      if (Math.abs(inRx) > 0.55) {
        if (Math.abs(gRz) > rDims.length * 0.5 + gableWidth * 0.65) return;
        const tRidge = -gRx / inRx;
        if (tRidge < 0.35 || tRidge > rDims.width + 4.5) return;
        const reachLen = THREE.MathUtils.clamp(
          Number((tRidge + 0.12).toFixed(2)),
          1.2,
          rDims.width * 0.88 + 3.5
        );
        const peakH = THREE.MathUtils.clamp(
          Number(Math.min(rDims.height - 0.04, Math.max(1.24, gableWidth * 0.58)).toFixed(2)),
          0.9,
          4.6
        );
        const score = Math.abs(gRx) + Math.abs(gRz) * 0.25;
        if (score < bestScore) {
          bestScore = score;
          bestResult = {
            length: reachLen,
            height: peakH,
            y: Math.abs(gableY - ry) <= 1.25 ? ry : gableY,
            roofWingMaterial: roofEntry.piece.material,
            label: 'Cross-gable auto-connected to main roof',
          };
        }
      } else if (Math.abs(inRz) > 0.55) {
        // Case 2: Inline gable pointing into main roof's Z end
        if (Math.abs(gRx) > rDims.width * 0.5 + gableWidth * 0.5) return;
        const tToEnd = (-Math.sign(inRz) * (rDims.length * 0.5) - gRz) / inRz;
        const distIntoMain =
          tToEnd > 0 ? tToEnd + 0.6 : Math.max(0.65, Math.abs(gRz) - rDims.length * 0.5 + 0.65);
        if (distIntoMain > 5.0 || Math.abs(gRz) > rDims.length * 0.5 + 4.2) return;
        const reachLen = THREE.MathUtils.clamp(Number(distIntoMain.toFixed(2)), 0.72, 4.5);
        const peakH = THREE.MathUtils.clamp(Number(rDims.height.toFixed(2)), 0.9, 4.6);
        const score = Math.abs(gRz) + Math.abs(gRx) * 0.25;
        if (score < bestScore) {
          bestScore = score;
          bestResult = {
            length: reachLen,
            height: peakH,
            y: Math.abs(gableY - ry) <= 1.25 ? ry : gableY,
            roofWingMaterial: roofEntry.piece.material,
            label: 'Gable auto-connected to main roof',
          };
        }
      }
    });

    return bestResult;
  }

  private updateResizeHandles(): void {
    if (!this.active || !this.selectedRoofId) {
      this.resizeHandlesGroup.visible = false;
      return;
    }
    const entry = this.entries.get(this.selectedRoofId);
    if (!entry || !this.isResizableRoof(entry.piece.pieceId)) {
      this.selectedRoofId = null;
      this.resizeHandlesGroup.visible = false;
      return;
    }

    const dims = this.getRoofDims(entry.piece);
    const metrics = entry.mesh.userData.roofMetrics as RoofMetrics | undefined;
    const isConical = entry.piece.pieceId === 'conicalTurretRoof';
    const isTurret = entry.piece.pieceId === 'cottageTurret';
    const isChimney = entry.piece.pieceId === 'stoneChimney';
    const isGable = entry.piece.pieceId === 'cottageGable';
    const isDormer = entry.piece.pieceId === 'eyebrowDormer' || entry.piece.pieceId === 'roofGableWindow';
    const isPorch = entry.piece.pieceId === 'timberPorchShelter';
    const isElement = COTTAGE_PIECE_BY_ID[entry.piece.pieceId]?.category === 'elements';
    const isRadial = isConical || isTurret;
    const halfSpan =
      metrics?.halfSpan ??
      (isConical ? dims.width * 0.52 : isTurret ? dims.width * 0.51 : isElement ? dims.width * 0.5 + 0.14 : dims.width * 0.5 + 0.14);
    const halfLen = isRadial ? halfSpan : dims.length * 0.5;
    const peakY = metrics?.peakY ?? dims.height;
    const eaveY = metrics?.eaveY ?? 0.0;

    this.resizeHandlesGroup.visible = true;
    this.resizeHandlesGroup.position.set(
      entry.piece.worldPos[0],
      entry.piece.worldPos[1],
      entry.piece.worldPos[2]
    );
    this.resizeHandlesGroup.rotation.y = (entry.piece.rotationDeg * Math.PI) / 180;

    const gableCenterZ = (0.22 - dims.length) * 0.5;
    this.resizeOutline.position.set(0, (peakY + eaveY) * 0.5, isGable ? gableCenterZ : 0);
    this.resizeOutline.scale.set(
      Math.max(0.4, halfSpan * 2),
      Math.max(0.3, peakY - eaveY + 0.1),
      Math.max(0.24, isGable ? dims.length + 0.22 : halfLen * 2)
    );

    const sideHandleY =
      isTurret || isChimney || isDormer || isElement
        ? Math.max(0.22, (peakY + eaveY) * 0.5)
        : isPorch
        ? Math.max(0.6, eaveY)
        : isGable
        ? Math.max(0.32, eaveY + 0.35)
        : eaveY + 0.24;

    const handleCoords: Record<RoofHandleKind, [number, number, number, boolean]> = {
      widthPos: [halfSpan + 0.26, sideHandleY, 0, true],
      widthNeg: [-halfSpan - 0.26, sideHandleY, 0, true],
      lengthPos: [
        0,
        isDormer || isPorch ? sideHandleY : (peakY + eaveY) * 0.45,
        isGable ? 0.5 : halfLen + 0.32,
        !isRadial && !isChimney && !isElement,
      ],
      lengthNeg: [
        0,
        isGable ? peakY + 0.14 : isDormer || isPorch ? sideHandleY : (peakY + eaveY) * 0.45,
        isGable ? -dims.length - 0.28 : -halfLen - 0.32,
        !isRadial && !isChimney && !isElement,
      ],
      heightPos: [0, peakY + 0.34, isGable && dims.length > 0.7 ? -dims.length * 0.35 : 0, true],
    };

    for (const pick of this.handlePickMeshes) {
      const kind = pick.userData.roofHandleKind as RoofHandleKind;
      const [hx, hy, hz, vis] = handleCoords[kind];
      pick.visible = vis;
      pick.position.set(hx, hy, hz);
      const visMesh = this.handleVisualMeshes.get(kind);
      if (visMesh) {
        visMesh.visible = vis;
        visMesh.position.set(hx, hy, hz);
        const isActive = this.activeDragHandle === kind;
        const isHover = this.hoveredHandleKind === kind;
        visMesh.material = isActive
          ? this.handleMatActive
          : isHover
          ? this.handleMatHover
          : this.handleMatDefault;
        visMesh.renderOrder = isActive ? 1003 : isHover ? 1002 : 1000;
        visMesh.scale.setScalar(isActive ? 1.32 : isHover ? 1.18 : 1.0);
      }
    }
  }

  private updateMoveGizmo(): void {
    if (!this.active || !this.moveMode || !this.selectedMoveId) {
      this.moveGizmoGroup.visible = false;
      return;
    }
    const entry = this.entries.get(this.selectedMoveId);
    if (!entry) {
      this.selectedMoveId = null;
      this.moveGizmoGroup.visible = false;
      return;
    }

    const def = COTTAGE_PIECE_BY_ID[entry.piece.pieceId];
    const dims = entry.piece.customDimensions;
    const isGable = entry.piece.pieceId === 'cottageGable';
    const boxW = Math.max(0.55, dims ? dims.width + 0.12 : def ? def.footprint[0] : 1.2);
    const boxH = Math.max(0.45, dims ? dims.height + 0.1 : def ? def.footprint[1] : 1.2);
    const boxL = Math.max(0.5, dims ? dims.length + 0.12 : def ? def.footprint[2] : 1.2);
    const centerLocalY = boxH * 0.5;
    const centerLocalZ = isGable && dims ? (0.22 - dims.length) * 0.5 : 0;
    const rYaw = (entry.piece.rotationDeg * Math.PI) / 180;
    const cos = Math.cos(rYaw);
    const sin = Math.sin(rYaw);
    const gx = entry.piece.worldPos[0] + centerLocalZ * sin;
    const gy = entry.piece.worldPos[1] + centerLocalY;
    const gz = entry.piece.worldPos[2] + centerLocalZ * cos;

    this.moveGizmoGroup.visible = true;
    this.moveGizmoGroup.position.set(gx, gy, gz);
    this.moveGizmoGroup.rotation.y = rYaw;
    this.moveOutline.position.set(0, 0, 0);
    this.moveOutline.scale.set(boxW, boxH, boxL);

    const camDist = this.lastCamera
      ? Math.hypot(
          this.lastCamera.position.x - gx,
          this.lastCamera.position.y - gy,
          this.lastCamera.position.z - gz
        )
      : this.buildCamDistance;
    const gScale = THREE.MathUtils.clamp(camDist * 0.085, 0.9, 1.85);

    this.moveAxisMeshes.forEach((meshes, kind) => {
      const isHighlighted = this.activeMoveHandle === kind || this.hoveredMoveHandle === kind;
      const mat = isHighlighted
        ? this.moveAxisMatHover.get(kind)!
        : this.moveAxisMatDefault.get(kind)!;
      const parentHolder =
        kind === 'moveXZ' ? null : (meshes[0]?.parent as THREE.Group | null);
      if (parentHolder) {
        parentHolder.scale.setScalar(gScale * (isHighlighted ? 1.1 : 1.0));
      }
      for (const m of meshes) {
        if (kind !== 'moveXZ' || m === meshes[0]) {
          m.material = mat;
        }
        if (kind === 'moveXZ') {
          m.scale.setScalar(gScale * (isHighlighted ? 1.2 : 1.0));
        }
        m.renderOrder = isHighlighted ? 1004 : 1002;
      }
    });
    for (const pick of this.movePickMeshes) {
      if (pick.userData.moveHandleKind === 'moveXZ') {
        pick.scale.setScalar(gScale);
      }
    }
  }

  private applyMovedPiecePosition(
    entry: PlacedEntry,
    newX: number,
    newY: number,
    newZ: number,
    updateRoofAttachment: boolean
  ): void {
    entry.piece.worldPos = [
      Number(newX.toFixed(3)),
      Number(newY.toFixed(3)),
      Number(newZ.toFixed(3)),
    ];
    if (updateRoofAttachment && entry.piece.attachedToRoofId) {
      const hostRoof = this.entries.get(entry.piece.attachedToRoofId);
      if (hostRoof && entry.piece.roofAttachAnchor) {
        const [rx, , rz] = hostRoof.piece.worldPos;
        const rYaw = (hostRoof.piece.rotationDeg * Math.PI) / 180;
        const rCos = Math.cos(rYaw);
        const rSin = Math.sin(rYaw);
        const dx = newX - rx;
        const dz = newZ - rz;
        const lx = dx * rCos - dz * rSin;
        const lz = dx * rSin + dz * rCos;
        const rDims = this.getRoofDims(hostRoof.piece);
        const metrics = hostRoof.mesh.userData.roofMetrics as RoofMetrics | undefined;
        const halfSpan = metrics?.halfSpan ?? rDims.width * 0.5 + 0.16;
        const halfLen = rDims.length * 0.5;
        if (metrics?.kind === 'conical' || hostRoof.piece.pieceId === 'conicalTurretRoof') {
          const rad = metrics?.radius ?? rDims.width * 0.52;
          if (Math.hypot(lx, lz) <= rad + 0.8) {
            entry.piece.roofAttachAnchor = {
              side: 1,
              uLength: Math.atan2(lz, lx),
              vSlope: THREE.MathUtils.clamp(Math.hypot(lx, lz) / Math.max(0.3, rad), 0.12, 0.85),
            };
          } else {
            entry.piece.attachedToRoofId = undefined;
            entry.piece.roofAttachAnchor = undefined;
          }
        } else if (Math.abs(lx) <= halfSpan + 0.8 && Math.abs(lz) <= halfLen + 0.8) {
          entry.piece.roofAttachAnchor = {
            side: lx >= 0 ? 1 : -1,
            uLength: THREE.MathUtils.clamp(lz / Math.max(0.4, halfLen), -0.88, 0.88),
            vSlope: THREE.MathUtils.clamp(Math.abs(lx) / Math.max(0.3, halfSpan), 0.04, 0.82),
          };
        } else {
          entry.piece.attachedToRoofId = undefined;
          entry.piece.roofAttachAnchor = undefined;
        }
      }
    }
    entry.mesh.position.set(newX, newY, newZ);
    entry.baseY = newY;
    const def = COTTAGE_PIECE_BY_ID[entry.piece.pieceId];
    const dims = entry.piece.customDimensions;
    const ph = Math.max(0.45, dims ? dims.height + 0.15 : def ? def.footprint[1] : 1.0);
    let pxOff = 0;
    let pzOff = 0;
    if (entry.piece.pieceId === 'cottageGable' && dims && dims.length > 0.68) {
      const localMidZ = (0.2 - dims.length) * 0.5;
      const yRad = (entry.piece.rotationDeg * Math.PI) / 180;
      pxOff = localMidZ * Math.sin(yRad);
      pzOff = localMidZ * Math.cos(yRad);
    }
    entry.proxy.position.set(newX + pxOff, newY + Math.max(0.25, ph * 0.5), newZ + pzOff);
    entry.proxy.updateMatrix();
    if (!entry.mesh.visible) {
      this.staticBatchDirty = true;
    }
    if (entry.chimneyWorldPos && def) {
      const topY = (entry.mesh.userData.chimneyTopLocalY as number | undefined) ?? def.footprint[1] + 0.15;
      entry.chimneyWorldPos.set(newX, newY + topY * (entry.piece.scale || 1), newZ);
    }
    if (entry.piece.pieceId === 'cottageTurret') {
      this.syncAttachedTurretCaps(entry.piece.id);
    } else if (this.isRoofSurfaceHost(entry.piece)) {
      this.syncAttachedRoofAccessories(entry.piece.id);
    }
  }

  private rebuildPieceEntry(id: string): void {
    const entry = this.entries.get(id);
    if (!entry) return;
    const piece = entry.piece;
    const def = COTTAGE_PIECE_BY_ID[piece.pieceId];
    if (!def) return;

    this.piecesGroup.remove(entry.mesh);
    disposeObject3D(entry.mesh);

    const mesh = buildCottagePieceMesh(piece);
    mesh.position.set(piece.worldPos[0], piece.worldPos[1], piece.worldPos[2]);
    mesh.rotation.y = (piece.rotationDeg * Math.PI) / 180;
    mesh.scale.setScalar(piece.scale || 1);

    const glowMeshes: THREE.Mesh[] = [];
    const lanternLocalOffsets: THREE.Vector3[] = [];
    const bakedLanterns = mesh.userData.bakedLanternOffsets as THREE.Vector3[] | undefined;
    if (bakedLanterns && bakedLanterns.length > 0) {
      for (let i = 0; i < bakedLanterns.length; i++) {
        lanternLocalOffsets.push(bakedLanterns[i].clone());
      }
    }
    const swayNodes: THREE.Object3D[] = [];
    mesh.traverse((child) => {
      if (child.userData?.cottageGlowMesh && (child as THREE.Mesh).isMesh) {
        glowMeshes.push(child as THREE.Mesh);
      }
      if (!bakedLanterns && child.userData?.isLanternSource) {
        const lPos = new THREE.Vector3();
        let cur: THREE.Object3D | null = child;
        while (cur && cur !== mesh) {
          lPos.add(cur.position);
          cur = cur.parent;
        }
        lanternLocalOffsets.push(lPos);
      }
      if (child.userData?.breezeSway) {
        swayNodes.push(child);
      }
    });
    const hearthFireGroup = (mesh.userData.hearthFireGroup as THREE.Group | undefined) ?? null;
    const spinningWaterwheel = (mesh.userData.spinningWaterwheel as THREE.Object3D | undefined) ?? null;
    const bellowsPivot = (mesh.userData.bellowsPivot as THREE.Object3D | undefined) ?? null;
    const fountainStream = (mesh.userData.fountainStream as THREE.Object3D | undefined) ?? null;

    let chimneyWorldPos: THREE.Vector3 | null = null;
    if (def.hasChimneySmoke || typeof mesh.userData.chimneyTopLocalY === 'number') {
      const topY = (mesh.userData.chimneyTopLocalY as number | undefined) ?? def.footprint[1] + 0.15;
      chimneyWorldPos = new THREE.Vector3(
        piece.worldPos[0],
        piece.worldPos[1] + topY * (piece.scale || 1),
        piece.worldPos[2]
      );
    }

    const dims = piece.customDimensions;
    const pw = Math.max(0.55, dims ? dims.width + 0.35 : def.footprint[0]);
    const ph = Math.max(0.45, dims ? dims.height + 0.15 : def.footprint[1]);
    const pd = Math.max(0.45, dims ? dims.length + 0.25 : def.footprint[2]);
    entry.proxy.geometry.dispose();
    entry.proxy.geometry = new THREE.BoxGeometry(pw, ph, pd);
    let pxOff = 0;
    let pzOff = 0;
    if (piece.pieceId === 'cottageGable' && dims && dims.length > 0.68) {
      const localMidZ = (0.2 - dims.length) * 0.5;
      const yRad = (piece.rotationDeg * Math.PI) / 180;
      pxOff = localMidZ * Math.sin(yRad);
      pzOff = localMidZ * Math.cos(yRad);
    }
    entry.proxy.position.set(
      piece.worldPos[0] + pxOff,
      piece.worldPos[1] + Math.max(0.25, ph * 0.5),
      piece.worldPos[2] + pzOff
    );
    entry.proxy.rotation.y = (piece.rotationDeg * Math.PI) / 180;
    entry.proxy.updateMatrix();

    this.piecesGroup.add(mesh);
    entry.mesh = mesh;
    entry.baseY = piece.worldPos[1];
    entry.roofFade = 0;
    entry.glowMeshes = glowMeshes;
    entry.lanternLocalOffsets = lanternLocalOffsets;
    entry.hearthFireGroup = hearthFireGroup;
    entry.spinningWaterwheel = spinningWaterwheel;
    entry.bellowsPivot = bellowsPivot;
    entry.fountainStream = fountainStream;
    entry.swayNodes = swayNodes;
    entry.chimneyWorldPos = chimneyWorldPos;
    this.indexCachesDirty = true;
    this.staticBatchDirty = true;
  }

  private computeRoofAttachmentWorldPose(
    roofEntry: PlacedEntry,
    pieceId: CottagePieceId,
    anchor: NonNullable<PlayerBuiltPiece['roofAttachAnchor']>,
    fallbackRotDeg: number,
    customWidth?: number
  ): { x: number; y: number; z: number; rotationDeg: number; roofDropDepth: number } {
    const dims = this.getRoofDims(roofEntry.piece);
    const metrics = roofEntry.mesh.userData.roofMetrics as RoofMetrics | undefined;
    const [rx, ry, rz] = roofEntry.piece.worldPos;
    const rYaw = (roofEntry.piece.rotationDeg * Math.PI) / 180;
    const cos = Math.cos(rYaw);
    const sin = Math.sin(rYaw);

    const footprintRadius =
      pieceId === 'cottageTurret'
        ? (customWidth ?? 2.3) * 0.52
        : pieceId === 'conicalTurretRoof'
        ? (customWidth ?? 2.7) * 0.44
        : pieceId === 'stoneChimney'
        ? 0.5
        : 0.56;

    if (metrics?.kind === 'conical' || roofEntry.piece.pieceId === 'conicalTurretRoof') {
      const radius = metrics?.radius ?? dims.width * 0.52;
      const v = THREE.MathUtils.clamp(anchor.vSlope, 0.12, 0.85);
      const localAngle = anchor.uLength; // radians stored in uLength for conical roofs
      const radialDist = v * radius + (pieceId === 'stoneChimney' || pieceId === 'cottageTurret' || pieceId === 'conicalTurretRoof' ? 0 : 0.08);
      const lx = Math.cos(localAngle) * radialDist;
      const lz = Math.sin(localAngle) * radialDist;
      const wx = rx + lx * cos + lz * sin;
      const wz = rz - lx * sin + lz * cos;
      const outDirX = lx * cos + lz * sin;
      const outDirZ = -lx * sin + lz * cos;
      const rotDeg =
        pieceId === 'stoneChimney' || pieceId === 'cottageTurret' || pieceId === 'conicalTurretRoof'
          ? fallbackRotDeg
          : ((Math.atan2(outDirX, outDirZ) * 180) / Math.PI + 360) % 360;

      if (pieceId === 'cottageTurret' || pieceId === 'conicalTurretRoof' || pieceId === 'stoneChimney') {
        const prof = this.computeRoofDropProfile(roofEntry, lx, lz, footprintRadius);
        return {
          x: wx,
          y: ry + prof.anchorLocalY,
          z: wz,
          rotationDeg: rotDeg,
          roofDropDepth: prof.dropDepth,
        };
      }
      const surfY = this.sampleRoofSurfaceLocalY(roofEntry, lx, lz);
      const prof = this.computeRoofDropProfile(roofEntry, lx, lz, footprintRadius);
      return {
        x: wx,
        y: ry + surfY - 0.32,
        z: wz,
        rotationDeg: rotDeg,
        roofDropDepth: prof.dropDepth,
      };
    }

    const halfSpan = metrics?.halfSpan ?? dims.width * 0.5 + 0.16;
    const isGableWing = roofEntry.piece.pieceId === 'cottageGable';
    const halfLen = dims.length * 0.5;
    const v = THREE.MathUtils.clamp(anchor.vSlope, 0.04, 0.82);
    const u = THREE.MathUtils.clamp(anchor.uLength, -0.88, 0.88);

    const isVerticalRoofPiece =
      pieceId === 'stoneChimney' || pieceId === 'cottageTurret' || pieceId === 'conicalTurretRoof';
    const lx = anchor.side * (v * halfSpan + (isVerticalRoofPiece ? 0 : 0.12));
    const lz = isGableWing
      ? THREE.MathUtils.lerp(-dims.length + 0.25, -0.25, (u + 0.88) / 1.76)
      : u * halfLen;

    const wx = rx + lx * cos + lz * sin;
    const wz = rz - lx * sin + lz * cos;
    const rotDeg = isVerticalRoofPiece
      ? fallbackRotDeg
      : anchor.side > 0
      ? (roofEntry.piece.rotationDeg + 90) % 360
      : (roofEntry.piece.rotationDeg + 270) % 360;

    const prof = this.computeRoofDropProfile(roofEntry, lx, lz, footprintRadius);
    if (isVerticalRoofPiece) {
      return {
        x: wx,
        y: ry + prof.anchorLocalY,
        z: wz,
        rotationDeg: rotDeg,
        roofDropDepth: prof.dropDepth,
      };
    }
    const surfY = this.sampleRoofSurfaceLocalY(roofEntry, lx, lz);
    return {
      x: wx,
      y: ry + surfY - 0.34,
      z: wz,
      rotationDeg: rotDeg,
      roofDropDepth: prof.dropDepth,
    };
  }

  private syncAttachedRoofAccessories(roofId: string): void {
    const roofEntry = this.entries.get(roofId);
    if (!roofEntry) return;
    this.entries.forEach((child) => {
      if (child.piece.attachedToRoofId !== roofId || !child.piece.roofAttachAnchor) return;
      const pose = this.computeRoofAttachmentWorldPose(
        roofEntry,
        child.piece.pieceId,
        child.piece.roofAttachAnchor,
        child.piece.rotationDeg,
        child.piece.customDimensions?.width
      );
      child.piece.worldPos = [
        Number(pose.x.toFixed(3)),
        Number(pose.y.toFixed(3)),
        Number(pose.z.toFixed(3)),
      ];
      child.piece.rotationDeg = Math.round(pose.rotationDeg);
      const prevDrop = child.piece.roofDropDepth ?? 0;
      child.piece.roofDropDepth = pose.roofDropDepth;
      if (Math.abs(prevDrop - pose.roofDropDepth) > 0.04) {
        this.rebuildPieceEntry(child.piece.id);
      } else {
        child.mesh.position.set(pose.x, pose.y, pose.z);
        child.mesh.rotation.y = (child.piece.rotationDeg * Math.PI) / 180;
        child.baseY = pose.y;
        const def = COTTAGE_PIECE_BY_ID[child.piece.pieceId];
        if (def) {
          const ph = child.piece.customDimensions?.height ?? def.footprint[1];
          child.proxy.position.set(pose.x, pose.y + Math.max(0.25, ph * 0.5), pose.z);
          child.proxy.rotation.y = child.mesh.rotation.y;
        }
        if (child.chimneyWorldPos && def) {
          const topY = (child.mesh.userData.chimneyTopLocalY as number | undefined) ?? def.footprint[1] + 0.15;
          child.chimneyWorldPos.set(pose.x, pose.y + topY * (child.piece.scale || 1), pose.z);
        }
      }
      if (child.piece.pieceId === 'cottageTurret') {
        this.syncAttachedTurretCaps(child.piece.id);
      }
    });
  }

  private syncAttachedTurretCaps(turretId: string): void {
    const turretEntry = this.entries.get(turretId);
    if (!turretEntry || turretEntry.piece.pieceId !== 'cottageTurret') return;
    const tDims = this.getRoofDims(turretEntry.piece);
    const [tx, ty, tz] = turretEntry.piece.worldPos;
    const targetY = Number((ty + tDims.height - 0.02).toFixed(3));
    const targetCapDiam = Number(THREE.MathUtils.clamp(tDims.width * 1.17, 1.55, 6.4).toFixed(2));

    this.entries.forEach((capEntry) => {
      if (capEntry.piece.pieceId !== 'conicalTurretRoof') return;
      const isLinked =
        capEntry.piece.attachedToTurretId === turretId ||
        (!capEntry.piece.attachedToRoofId &&
          Math.hypot(capEntry.piece.worldPos[0] - tx, capEntry.piece.worldPos[2] - tz) <= 0.55);
      if (!isLinked) return;

      capEntry.piece.attachedToTurretId = turretId;
      const capCur = this.getRoofDims(capEntry.piece);
      const widthChanged = Math.abs(capCur.width - targetCapDiam) > 0.03;
      capEntry.piece.worldPos = [tx, targetY, tz];
      capEntry.piece.rotationDeg = turretEntry.piece.rotationDeg;
      capEntry.piece.customDimensions = {
        width: targetCapDiam,
        length: targetCapDiam,
        height: capCur.height,
      };
      if (widthChanged) {
        this.rebuildPieceEntry(capEntry.piece.id);
      } else {
        capEntry.mesh.position.set(tx, targetY, tz);
        capEntry.mesh.rotation.y = (capEntry.piece.rotationDeg * Math.PI) / 180;
        capEntry.baseY = targetY;
        capEntry.proxy.position.set(tx, targetY + Math.max(0.25, capCur.height * 0.5), tz);
      }
      this.syncAttachedRoofAccessories(capEntry.piece.id);
    });
  }

  /**
   * Closest parameter t along 3D line (origin + t * axisDir) to pointer ray.
   */
  private computeRayAxisClosestT(
    ray: THREE.Ray,
    axisOrigin: THREE.Vector3,
    axisDir: THREE.Vector3
  ): number | null {
    const b = ray.direction.dot(axisDir);
    const denom = 1 - b * b;
    if (denom <= 0.015) return null;
    _tmpVec.subVectors(ray.origin, axisOrigin);
    const d = ray.direction.dot(_tmpVec);
    const e = axisDir.dot(_tmpVec);
    return (e - b * d) / denom;
  }

  /**
   * Called on left pointer-down in Build Mode.
   * Returns 'handleDrag' if dragging a 3D resize or move gizmo handle, 'selectRoof' if selecting a piece, or 'none'.
   */
  public beginPointerAction(
    ndcX: number,
    ndcY: number,
    camera: THREE.Camera
  ): 'handleDrag' | 'selectRoof' | 'none' {
    if (!this.active) return 'none';

    // Freestyle 3D Detail Brush Drag Painting (moss, ivy, crevice weeds, 3D cracks, chips, eraser)
    if (this.activeSurfaceBrush) {
      const hit = this.pickSurfaceBrushHit(ndcX, ndcY, camera);
      if (!hit) return 'none'; // Clicking empty sky/space still lets user drag to orbit!
      if (this.activeSurfaceBrush === 'erase') {
        this.eraseDragSnapshot = this.cloneSurfaceStrokes(this.surfaceStrokes);
        this.eraseDragDidChange = false;
        const erased = this.eraseSurfaceDetailsNear(hit.point, this.surfaceBrushSize * 1.15);
        this.brushDragLastPt.copy(hit.point);
        this.brushDragLastRebuildAt = performance.now();
        if (erased) {
          this.eraseDragDidChange = true;
          persistSavedSurfaceStrokes(this.storageSubKey, this.surfaceStrokes);
          this.emitHud();
        }
        return 'handleDrag';
      }
      const pt = this.sampleCreviceAdjustedPoint(hit, this.activeSurfaceBrush);
      const stroke: SurfaceDetailStroke = {
        id: `sd_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        kind: this.activeSurfaceBrush,
        points: pt ? [pt] : [],
        brushRadius: this.surfaceBrushSize,
        density: this.surfaceBrushDensity,
        creviceLock: this.surfaceBrushCreviceLock,
        createdAt: Date.now(),
      };
      this.activeBrushStroke = stroke;
      this.surfaceStrokes.push(stroke);
      this.brushDragLastPt.copy(hit.point);
      this.brushDragLastRebuildAt = performance.now();
      if (stroke.points.length > 0) {
        this.spawnStrokeMesh(stroke);
      }
      return 'handleDrag';
    }

    if (this.removeMode || this.copyMode || this.navigateMode || this.paintMode) return 'none';
    _ndcVec.set(ndcX, ndcY);
    _raycaster.setFromCamera(_ndcVec, camera);

    // 0. Check 3D Move Gizmo handles when Move Mode is active
    if (this.moveMode && this.selectedMoveId && this.moveGizmoGroup.visible) {
      const mHits = _raycaster.intersectObjects(this.movePickMeshes, false);
      if (mHits.length > 0) {
        const mKind = mHits[0].object.userData.moveHandleKind as MoveHandleKind | undefined;
        const entry = this.entries.get(this.selectedMoveId);
        if (mKind && entry) {
          this.activeMoveHandle = mKind;
          this.hoveredMoveHandle = mKind;
          this.moveDragOriginPos = [...entry.piece.worldPos];
          this.moveDragSnapshot = {
            ...entry.piece,
            worldPos: [...entry.piece.worldPos],
            customDimensions: entry.piece.customDimensions ? { ...entry.piece.customDimensions } : undefined,
            roofAttachAnchor: entry.piece.roofAttachAnchor ? { ...entry.piece.roofAttachAnchor } : undefined,
          };
          this.moveDragAnchorWorld.copy(this.moveGizmoGroup.position);

          const rYaw = (entry.piece.rotationDeg * Math.PI) / 180;
          const cos = Math.cos(rYaw);
          const sin = Math.sin(rYaw);
          if (mKind === 'moveX') {
            this.moveDragAxisDir.set(cos, 0, -sin).normalize();
            this.moveDragStartT =
              this.computeRayAxisClosestT(_raycaster.ray, this.moveDragAnchorWorld, this.moveDragAxisDir) ?? 0;
          } else if (mKind === 'moveY') {
            this.moveDragAxisDir.set(0, 1, 0);
            this.moveDragStartT =
              this.computeRayAxisClosestT(_raycaster.ray, this.moveDragAnchorWorld, this.moveDragAxisDir) ?? 0;
          } else if (mKind === 'moveZ') {
            this.moveDragAxisDir.set(sin, 0, cos).normalize();
            this.moveDragStartT =
              this.computeRayAxisClosestT(_raycaster.ray, this.moveDragAnchorWorld, this.moveDragAxisDir) ?? 0;
          } else if (mKind === 'rotateY') {
            this.dragPlane.set(new THREE.Vector3(0, 1, 0), -this.moveDragAnchorWorld.y);
            if (!_raycaster.ray.intersectPlane(this.dragPlane, _hitPoint)) {
              _hitPoint.copy(mHits[0].point);
            }
            this.moveDragStartYaw = entry.piece.rotationDeg;
            this.moveDragStartAngle = Math.atan2(
              _hitPoint.x - this.moveDragAnchorWorld.x,
              _hitPoint.z - this.moveDragAnchorWorld.z
            );
          } else {
            this.dragPlane.set(new THREE.Vector3(0, 1, 0), -mHits[0].point.y);
            if (!_raycaster.ray.intersectPlane(this.dragPlane, this.dragStartWorldPt)) {
              this.dragStartWorldPt.copy(mHits[0].point);
            }
          }
          this.updateMoveGizmo();
          return 'handleDrag';
        }
      }

      // Clicking any placed piece in Move Mode selects it for moving; empty space orbits 360°!
      const pieceHits = _raycaster.intersectObjects(this.proxyMeshes, false);
      if (pieceHits.length > 0) {
        const foundId = pieceHits[0].object.userData.playerBuiltPieceId as string | undefined;
        if (foundId && this.entries.has(foundId)) {
          this.selectedMoveId = foundId;
          this.updateMoveGizmo();
          AudioEngine.playSound('step');
          this.emitHud();
          return 'selectRoof';
        }
      }
      return 'none';
    }

    // 1. Check 3D resize handles first whenever any piece is selected
    if (this.selectedRoofId && this.resizeHandlesGroup.visible) {
      const visiblePicks = this.handlePickMeshes.filter((m) => m.visible);
      const hits = _raycaster.intersectObjects(visiblePicks, false);
      if (hits.length > 0) {
        const kind = hits[0].object.userData.roofHandleKind as RoofHandleKind | undefined;
        const entry = this.entries.get(this.selectedRoofId);
        if (kind && entry) {
          this.activeDragHandle = kind;
          this.hoveredHandleKind = kind;
          this.dragStartDims = this.getRoofDims(entry.piece);
          this.dragStartPos = [...entry.piece.worldPos];
          this.dragLastRebuildAt = 0;
          this.dragStartSnapshot = {
            ...entry.piece,
            worldPos: [...entry.piece.worldPos],
            customDimensions: entry.piece.customDimensions ? { ...entry.piece.customDimensions } : undefined,
            roofAttachAnchor: entry.piece.roofAttachAnchor ? { ...entry.piece.roofAttachAnchor } : undefined,
          };

          if (kind === 'heightPos') {
            // Vertical plane facing camera through the grabbed handle point
            camera.getWorldDirection(_tmpVec);
            _tmpVec.y = 0;
            if (_tmpVec.lengthSq() < 0.001) {
              _tmpVec.set(Math.sin(this.buildCamYaw), 0, Math.cos(this.buildCamYaw));
            }
            _tmpVec.normalize();
            this.dragPlane.setFromNormalAndCoplanarPoint(_tmpVec, hits[0].point);
          } else {
            // Horizontal plane passing directly through the grabbed handle Y
            this.dragPlane.set(new THREE.Vector3(0, 1, 0), -hits[0].point.y);
          }
          if (!_raycaster.ray.intersectPlane(this.dragPlane, this.dragStartWorldPt)) {
            this.dragStartWorldPt.copy(hits[0].point);
          }
          this.updateResizeHandles();
          return 'handleDrag';
        }
      }
    }

    // 2. In Resize Mode, clicking any placed roof/gable/dormer/turret/chimney/porch selects it;
    // clicking empty space returns 'none' so left-drag still orbits smoothly!
    if (this.resizeMode) {
      const roofMeshes: THREE.Object3D[] = [];
      this.entries.forEach((e) => {
        if (this.isResizableRoof(e.piece.pieceId)) {
          e.mesh.userData.__pickRoofId = e.piece.id;
          roofMeshes.push(e.mesh);
        }
      });
      const hits = _raycaster.intersectObjects(roofMeshes, true);
      if (hits.length > 0) {
        let obj: THREE.Object3D | null = hits[0].object;
        let foundId: string | null = null;
        while (obj) {
          if (typeof obj.userData.__pickRoofId === 'string') {
            foundId = obj.userData.__pickRoofId;
            break;
          }
          obj = obj.parent;
        }
        if (foundId) {
          this.selectedRoofId = foundId;
          this.updateResizeHandles();
          AudioEngine.playSound('step');
          this.emitHud();
          return 'selectRoof';
        }
      }
      return 'none';
    }

    return 'none';
  }

  public updateHandleDrag(ndcX: number, ndcY: number, camera: THREE.Camera): boolean {
    if (this.activeSurfaceBrush) {
      const hit = this.pickSurfaceBrushHit(ndcX, ndcY, camera);
      if (!hit) return true;
      const stepDist =
        this.activeSurfaceBrush === 'puddle'
          ? Math.max(0.55, this.surfaceBrushSize * 1.35)
          : this.activeSurfaceBrush === 'paintChip'
          ? Math.max(0.16, this.surfaceBrushSize * 0.55)
          : Math.max(0.11, this.surfaceBrushSize * 0.34);
      if (hit.point.distanceTo(this.brushDragLastPt) < stepDist) return true;
      this.brushDragLastPt.copy(hit.point);

      if (this.activeSurfaceBrush === 'erase') {
        if (this.eraseSurfaceDetailsNear(hit.point, this.surfaceBrushSize * 1.15)) {
          this.eraseDragDidChange = true;
          const now = performance.now();
          if (now - this.brushDragLastRebuildAt >= 65) {
            this.brushDragLastRebuildAt = now;
            persistSavedSurfaceStrokes(this.storageSubKey, this.surfaceStrokes);
            this.emitHud();
          }
        }
        return true;
      }

      if (this.activeBrushStroke) {
        const pt = this.sampleCreviceAdjustedPoint(hit, this.activeBrushStroke.kind);
        if (pt && this.activeBrushStroke.points.length < 180) {
          this.activeBrushStroke.points.push(pt);
          const now = performance.now();
          if (now - this.brushDragLastRebuildAt >= 55) {
            this.brushDragLastRebuildAt = now;
            this.spawnStrokeMesh(this.activeBrushStroke);
          }
        }
      }
      return true;
    }

    if (this.activeMoveHandle && this.selectedMoveId) {
      const entry = this.entries.get(this.selectedMoveId);
      if (!entry) return false;
      _ndcVec.set(ndcX, ndcY);
      _raycaster.setFromCamera(_ndcVec, camera);

      if (this.activeMoveHandle === 'rotateY') {
        if (_raycaster.ray.intersectPlane(this.dragPlane, _hitPoint)) {
          const curAngle = Math.atan2(
            _hitPoint.x - this.moveDragAnchorWorld.x,
            _hitPoint.z - this.moveDragAnchorWorld.z
          );
          let deltaDeg = ((curAngle - this.moveDragStartAngle) * 180) / Math.PI;
          const snapInc = this.freePlace ? 5 : 15;
          deltaDeg = Math.round(deltaDeg / snapInc) * snapInc;
          const nextRot = ((this.moveDragStartYaw + deltaDeg) % 360 + 360) % 360;
          if (Math.abs(nextRot - entry.piece.rotationDeg) > 0.05) {
            this.applyPlacedPieceRotation(entry, nextRot);
            this.updateMoveGizmo();
            const now = performance.now();
            if (now - this.dragLastRebuildAt >= 50) {
              this.dragLastRebuildAt = now;
              this.emitHud();
            }
          }
        }
        return true;
      }

      const round05 = (v: number) => Math.round(v * 20) / 20;
      let nextX = this.moveDragOriginPos[0];
      let nextY = this.moveDragOriginPos[1];
      let nextZ = this.moveDragOriginPos[2];

      if (this.activeMoveHandle === 'moveXZ') {
        if (_raycaster.ray.intersectPlane(this.dragPlane, _hitPoint)) {
          nextX = round05(this.moveDragOriginPos[0] + (_hitPoint.x - this.dragStartWorldPt.x));
          nextZ = round05(this.moveDragOriginPos[2] + (_hitPoint.z - this.dragStartWorldPt.z));
        }
      } else {
        const curT = this.computeRayAxisClosestT(
          _raycaster.ray,
          this.moveDragAnchorWorld,
          this.moveDragAxisDir
        );
        if (curT !== null) {
          const dt = THREE.MathUtils.clamp(curT - this.moveDragStartT, -24, 24);
          nextX = round05(this.moveDragOriginPos[0] + this.moveDragAxisDir.x * dt);
          nextY = round05(this.moveDragOriginPos[1] + this.moveDragAxisDir.y * dt);
          nextZ = round05(this.moveDragOriginPos[2] + this.moveDragAxisDir.z * dt);
        }
      }

      const minGround = this.cb.sampleGroundY(nextX, nextZ) - 1.2;
      if (nextY < minGround) nextY = minGround;

      this.applyMovedPiecePosition(entry, nextX, nextY, nextZ, false);
      this.updateMoveGizmo();
      const now = performance.now();
      if (now - this.dragLastRebuildAt >= 65) {
        this.dragLastRebuildAt = now;
        this.emitHud();
      }
      return true;
    }

    if (!this.activeDragHandle || !this.selectedRoofId) return false;
    const entry = this.entries.get(this.selectedRoofId);
    if (!entry) return false;

    _ndcVec.set(ndcX, ndcY);
    _raycaster.setFromCamera(_ndcVec, camera);
    if (!_raycaster.ray.intersectPlane(this.dragPlane, _hitPoint)) return true;

    const dxW = _hitPoint.x - this.dragStartWorldPt.x;
    const dyW = _hitPoint.y - this.dragStartWorldPt.y;
    const dzW = _hitPoint.z - this.dragStartWorldPt.z;

    const rYaw = (entry.piece.rotationDeg * Math.PI) / 180;
    const cos = Math.cos(rYaw);
    const sin = Math.sin(rYaw);
    // Project world delta into piece's local X (width) and Z (length) axes
    const dLocalX = dxW * cos - dzW * sin;
    const dLocalZ = dxW * sin + dzW * cos;

    const bounds = this.getResizableBounds(entry.piece.pieceId);
    const isTurret = entry.piece.pieceId === 'cottageTurret';
    const isGable = entry.piece.pieceId === 'cottageGable';
    let nextW = this.dragStartDims.width;
    let nextL = this.dragStartDims.length;
    let nextH = this.dragStartDims.height;
    let shiftLocalX = 0;
    let shiftLocalZ = 0;

    if (this.activeDragHandle === 'heightPos') {
      nextH = THREE.MathUtils.clamp(this.dragStartDims.height + dyW, bounds.minH, bounds.maxH);
    } else if (bounds.isRadial || bounds.isSquare) {
      const radialDelta =
        this.activeDragHandle === 'widthPos'
          ? dLocalX * 2
          : this.activeDragHandle === 'widthNeg'
          ? -dLocalX * 2
          : this.activeDragHandle === 'lengthPos'
          ? dLocalZ * 2
          : -dLocalZ * 2;
      const nextDiam = THREE.MathUtils.clamp(this.dragStartDims.width + radialDelta, bounds.minW, bounds.maxW);
      nextW = nextDiam;
      nextL = nextDiam;
    } else if (isGable) {
      if (this.activeDragHandle === 'widthPos') {
        nextW = THREE.MathUtils.clamp(this.dragStartDims.width + dLocalX, bounds.minW, bounds.maxW);
        shiftLocalX = (nextW - this.dragStartDims.width) * 0.5;
      } else if (this.activeDragHandle === 'widthNeg') {
        nextW = THREE.MathUtils.clamp(this.dragStartDims.width - dLocalX, bounds.minW, bounds.maxW);
        shiftLocalX = -(nextW - this.dragStartDims.width) * 0.5;
      } else if (this.activeDragHandle === 'lengthNeg') {
        nextL = THREE.MathUtils.clamp(this.dragStartDims.length - dLocalZ, bounds.minL, bounds.maxL);
        shiftLocalZ = 0;
      } else if (this.activeDragHandle === 'lengthPos') {
        nextL = THREE.MathUtils.clamp(this.dragStartDims.length + dLocalZ, bounds.minL, bounds.maxL);
        shiftLocalZ = nextL - this.dragStartDims.length;
      }
    } else if (bounds.isCentered) {
      // Dormers & porches stay centered on their roof/door attachment point while resizing symmetrically
      if (this.activeDragHandle === 'widthPos') {
        nextW = THREE.MathUtils.clamp(this.dragStartDims.width + dLocalX * 2, bounds.minW, bounds.maxW);
      } else if (this.activeDragHandle === 'widthNeg') {
        nextW = THREE.MathUtils.clamp(this.dragStartDims.width - dLocalX * 2, bounds.minW, bounds.maxW);
      } else if (this.activeDragHandle === 'lengthPos') {
        nextL = THREE.MathUtils.clamp(this.dragStartDims.length + dLocalZ * 2, bounds.minL, bounds.maxL);
      } else if (this.activeDragHandle === 'lengthNeg') {
        nextL = THREE.MathUtils.clamp(this.dragStartDims.length - dLocalZ * 2, bounds.minL, bounds.maxL);
      }
    } else if (this.activeDragHandle === 'widthPos') {
      nextW = THREE.MathUtils.clamp(this.dragStartDims.width + dLocalX, bounds.minW, bounds.maxW);
      shiftLocalX = (nextW - this.dragStartDims.width) * 0.5;
    } else if (this.activeDragHandle === 'widthNeg') {
      nextW = THREE.MathUtils.clamp(this.dragStartDims.width - dLocalX, bounds.minW, bounds.maxW);
      shiftLocalX = -(nextW - this.dragStartDims.width) * 0.5;
    } else if (this.activeDragHandle === 'lengthPos') {
      nextL = THREE.MathUtils.clamp(this.dragStartDims.length + dLocalZ, bounds.minL, bounds.maxL);
      shiftLocalZ = (nextL - this.dragStartDims.length) * 0.5;
    } else if (this.activeDragHandle === 'lengthNeg') {
      nextL = THREE.MathUtils.clamp(this.dragStartDims.length - dLocalZ, bounds.minL, bounds.maxL);
      shiftLocalZ = -(nextL - this.dragStartDims.length) * 0.5;
    }

    const round1 = (v: number) => Math.round(v * 20) / 20; // crisp 0.05m increments
    nextW = round1(nextW);
    nextL = round1(nextL);
    nextH = round1(nextH);

    const newWorldX = this.dragStartPos[0] + shiftLocalX * cos + shiftLocalZ * sin;
    const newWorldZ = this.dragStartPos[2] - shiftLocalX * sin + shiftLocalZ * cos;

    entry.piece.customDimensions = { width: nextW, length: nextL, height: nextH };
    entry.piece.worldPos = [
      Number(newWorldX.toFixed(3)),
      this.dragStartPos[1],
      Number(newWorldZ.toFixed(3)),
    ];

    const now = performance.now();
    if (now - this.dragLastRebuildAt >= 42) {
      this.dragLastRebuildAt = now;
      if (entry.piece.attachedToRoofId && entry.piece.roofAttachAnchor) {
        const hostRoof = this.entries.get(entry.piece.attachedToRoofId);
        if (hostRoof) {
          const pose = this.computeRoofAttachmentWorldPose(
            hostRoof,
            entry.piece.pieceId,
            entry.piece.roofAttachAnchor,
            entry.piece.rotationDeg,
            nextW
          );
          entry.piece.roofDropDepth = pose.roofDropDepth;
          entry.piece.worldPos[1] = Number(pose.y.toFixed(3));
        }
      }
      this.rebuildPieceEntry(entry.piece.id);
      if (isTurret) {
        this.syncAttachedTurretCaps(entry.piece.id);
      } else {
        this.syncAttachedRoofAccessories(entry.piece.id);
      }
      this.updateResizeHandles();
      this.emitHud();
    }
    return true;
  }

  public endHandleDrag(): void {
    if (this.activeSurfaceBrush) {
      if (this.activeBrushStroke) {
        const finalized = this.activeBrushStroke;
        this.activeBrushStroke = null;
        if (finalized.points.length === 0) {
          const idx = this.surfaceStrokes.indexOf(finalized);
          if (idx >= 0) this.surfaceStrokes.splice(idx, 1);
          this.cb.onToast?.('No stone/cobble crevices in that spot — aim over cobble joints or disable Crevice-Lock');
        } else {
          this.spawnStrokeMesh(finalized);
          this.undoStack.push({ type: 'addStroke', stroke: finalized });
          if (this.undoStack.length > 40) this.undoStack.shift();
          persistSavedSurfaceStrokes(this.storageSubKey, this.surfaceStrokes);
          AudioEngine.playSound('step');
        }
      } else if (this.activeSurfaceBrush === 'erase') {
        if (this.eraseDragDidChange && this.eraseDragSnapshot) {
          this.pushUndo({ type: 'replaceStrokes', previousStrokes: this.eraseDragSnapshot });
        }
        this.eraseDragSnapshot = null;
        this.eraseDragDidChange = false;
        persistSavedSurfaceStrokes(this.storageSubKey, this.surfaceStrokes);
      }
      this.emitHud();
      return;
    }

    if (this.activeMoveHandle) {
      const moveId = this.selectedMoveId;
      const wasRotate = this.activeMoveHandle === 'rotateY';
      this.activeMoveHandle = null;
      const entry = moveId ? this.entries.get(moveId) : undefined;
      if (moveId && entry) {
        if (!wasRotate) {
          this.applyMovedPiecePosition(
            entry,
            entry.piece.worldPos[0],
            entry.piece.worldPos[1],
            entry.piece.worldPos[2],
            true
          );
        }
        const posChanged =
          this.moveDragSnapshot &&
          (Math.abs(this.moveDragSnapshot.worldPos[0] - entry.piece.worldPos[0]) > 0.005 ||
            Math.abs(this.moveDragSnapshot.worldPos[1] - entry.piece.worldPos[1]) > 0.005 ||
            Math.abs(this.moveDragSnapshot.worldPos[2] - entry.piece.worldPos[2]) > 0.005);
        const rotChanged =
          this.moveDragSnapshot &&
          Math.abs(((entry.piece.rotationDeg - this.moveDragSnapshot.rotationDeg + 540) % 360) - 180) > 0.1;
        if (this.moveDragSnapshot && (posChanged || rotChanged)) {
          this.undoStack.push({ type: 'modify', piece: this.moveDragSnapshot });
          if (this.undoStack.length > 40) this.undoStack.shift();
        }
        this.moveDragSnapshot = null;
        this.updateMoveGizmo();
        this.saveAll();
        this.recomputeClusters(false);
        AudioEngine.playSound('step');
      }
      this.emitHud();
      return;
    }

    if (!this.activeDragHandle) return;
    const roofId = this.selectedRoofId;
    this.activeDragHandle = null;
    const entry = roofId ? this.entries.get(roofId) : undefined;
    if (roofId && entry) {
      if (entry.piece.attachedToRoofId && entry.piece.roofAttachAnchor) {
        const hostRoof = this.entries.get(entry.piece.attachedToRoofId);
        if (hostRoof) {
          const pose = this.computeRoofAttachmentWorldPose(
            hostRoof,
            entry.piece.pieceId,
            entry.piece.roofAttachAnchor,
            entry.piece.rotationDeg,
            entry.piece.customDimensions?.width
          );
          entry.piece.roofDropDepth = pose.roofDropDepth;
          entry.piece.worldPos[1] = Number(pose.y.toFixed(3));
        }
      }
      if (this.dragStartSnapshot) {
        this.undoStack.push({ type: 'modify', piece: this.dragStartSnapshot });
        if (this.undoStack.length > 40) this.undoStack.shift();
        this.dragStartSnapshot = null;
      }
      this.rebuildPieceEntry(roofId);
      if (entry.piece.pieceId === 'cottageTurret') {
        this.syncAttachedTurretCaps(roofId);
      } else {
        this.syncAttachedRoofAccessories(roofId);
      }
      this.updateResizeHandles();
      this.saveAll();
      this.recomputeClusters(false);
      AudioEngine.playSound('step');
    }
    this.emitHud();
  }

  public setSelectedRoofDimensions(
    patch: Partial<{ width: number; length: number; height: number }>
  ): void {
    if (!this.selectedRoofId) return;
    const entry = this.entries.get(this.selectedRoofId);
    if (!entry || !this.isResizableRoof(entry.piece.pieceId)) return;
    const cur = this.getRoofDims(entry.piece);
    const bounds = this.getResizableBounds(entry.piece.pieceId);
    const isTurret = entry.piece.pieceId === 'cottageTurret';

    const nextW = THREE.MathUtils.clamp(Number((patch.width ?? cur.width).toFixed(2)), bounds.minW, bounds.maxW);
    const nextL =
      bounds.isRadial || bounds.isSquare
        ? nextW
        : THREE.MathUtils.clamp(Number((patch.length ?? cur.length).toFixed(2)), bounds.minL, bounds.maxL);
    const nextH = THREE.MathUtils.clamp(Number((patch.height ?? cur.height).toFixed(2)), bounds.minH, bounds.maxH);
    entry.piece.customDimensions = { width: nextW, length: nextL, height: nextH };
    if (entry.piece.attachedToRoofId && entry.piece.roofAttachAnchor) {
      const hostRoof = this.entries.get(entry.piece.attachedToRoofId);
      if (hostRoof) {
        const pose = this.computeRoofAttachmentWorldPose(
          hostRoof,
          entry.piece.pieceId,
          entry.piece.roofAttachAnchor,
          entry.piece.rotationDeg,
          nextW
        );
        entry.piece.roofDropDepth = pose.roofDropDepth;
        entry.piece.worldPos[1] = Number(pose.y.toFixed(3));
      }
    }
    this.rebuildPieceEntry(entry.piece.id);
    if (isTurret) {
      this.syncAttachedTurretCaps(entry.piece.id);
    } else {
      this.syncAttachedRoofAccessories(entry.piece.id);
    }
    this.updateResizeHandles();
    this.saveAll();
    this.recomputeClusters(false);
    this.emitHud();
  }

  /**
   * Automatically sizes & centers the selected roof so it wraps the entire cottage footprint & tallest wall story!
   */
  public autoFitSelectedRoof(): void {
    if (!this.selectedRoofId) return;
    const roofEntry = this.entries.get(this.selectedRoofId);
    if (!roofEntry || !this.isResizableRoof(roofEntry.piece.pieceId)) return;

    const cur = this.getRoofDims(roofEntry.piece);
    const [rx, ry, rz] = roofEntry.piece.worldPos;

    if (roofEntry.piece.pieceId === 'cottageGable') {
      const conn = this.computeCrossGableAutoConnect(
        rx,
        ry,
        rz,
        roofEntry.piece.rotationDeg,
        cur.width
      );
      if (!conn) {
        this.cb.onToast?.('Place a main Mossy Thatch or Slate roof behind this gable to connect.');
        return;
      }
      roofEntry.piece.worldPos[1] = Number(conn.y.toFixed(3));
      roofEntry.piece.roofWingMaterial = conn.roofWingMaterial;
      roofEntry.piece.customDimensions = {
        width: cur.width,
        length: conn.length,
        height: conn.height,
      };
      this.rebuildPieceEntry(roofEntry.piece.id);
      this.syncAttachedRoofAccessories(roofEntry.piece.id);
      this.updateResizeHandles();
      this.saveAll();
      this.recomputeClusters(false);
      this.emitHud();
      AudioEngine.playSound('whoosh');
      this.cb.onToast?.(conn.label);
      return;
    }

    if (roofEntry.piece.pieceId === 'conicalTurretRoof' && roofEntry.piece.attachedToTurretId) {
      this.syncAttachedTurretCaps(roofEntry.piece.attachedToTurretId);
      this.updateResizeHandles();
      this.saveAll();
      this.recomputeClusters(false);
      this.emitHud();
      AudioEngine.playSound('whoosh');
      this.cb.onToast?.('Turret cap fitted cleanly to turret tower');
      return;
    }

    if (roofEntry.piece.pieceId === 'cottageTurret' || roofEntry.piece.pieceId === 'stoneChimney') {
      this.cb.onToast?.('Drag golden 3D handles or use H +/- to adjust tower height.');
      return;
    }

    const rYaw = (roofEntry.piece.rotationDeg * Math.PI) / 180;
    const cos = Math.cos(rYaw);
    const sin = Math.sin(rYaw);

    // Gather all structural walls & foundations belonging to this cottage via BFS
    const candidates: PlacedEntry[] = [];
    this.entries.forEach((e) => {
      const d = COTTAGE_PIECE_BY_ID[e.piece.pieceId];
      if (!d) return;
      if (d.snapKind === 'wall' || e.piece.pieceId === 'cottageFoundation') {
        candidates.push(e);
      }
    });

    // Find closest structural seed to the roof
    let seed: PlacedEntry | null = null;
    let bestD = 7.0;
    for (const c of candidates) {
      const dist = Math.hypot(c.piece.worldPos[0] - rx, c.piece.worldPos[2] - rz);
      if (dist < bestD) {
        bestD = dist;
        seed = c;
      }
    }
    if (!seed) {
      this.cb.onToast?.('Place walls or a foundation beneath this roof first to Auto-Fit.');
      return;
    }

    const visited = new Set<string>([seed.piece.id]);
    const queue: PlacedEntry[] = [seed];
    const homePieces: PlacedEntry[] = [];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      homePieces.push(cur);
      const [cx, , cz] = cur.piece.worldPos;
      for (const other of candidates) {
        if (visited.has(other.piece.id)) continue;
        const [ox, , oz] = other.piece.worldPos;
        if (Math.hypot(cx - ox, cz - oz) <= 3.1) {
          visited.add(other.piece.id);
          queue.push(other);
        }
      }
    }

    let minLX = Infinity;
    let maxLX = -Infinity;
    let minLZ = Infinity;
    let maxLZ = -Infinity;
    let maxWallTopY = -Infinity;
    let foundationTopY = -Infinity;

    for (const p of homePieces) {
      const d = COTTAGE_PIECE_BY_ID[p.piece.pieceId]!;
      const [px, py, pz] = p.piece.worldPos;
      const pYaw = (p.piece.rotationDeg * Math.PI) / 180;
      const pCos = Math.cos(pYaw);
      const pSin = Math.sin(pYaw);
      const hw = d.footprint[0] * 0.5;
      const hd = d.footprint[2] * 0.5;
      const corners: [number, number][] = [
        [-hw, -hd],
        [hw, -hd],
        [hw, hd],
        [-hw, hd],
      ];
      for (const [clx, clz] of corners) {
        const wx = px + clx * pCos + clz * pSin;
        const wz = pz - clx * pSin + clz * pCos;
        const relX = wx - rx;
        const relZ = wz - rz;
        // Convert world offset into roof's local (X, Z) axes
        const lx = relX * cos - relZ * sin;
        const lz = relX * sin + relZ * cos;
        if (lx < minLX) minLX = lx;
        if (lx > maxLX) maxLX = lx;
        if (lz < minLZ) minLZ = lz;
        if (lz > maxLZ) maxLZ = lz;
      }
      if (d.snapKind === 'wall') {
        const effH = d.isDoor ? Math.min(d.footprint[1], 2.15) : d.footprint[1];
        maxWallTopY = Math.max(maxWallTopY, py + effH);
      } else if (p.piece.pieceId === 'cottageFoundation') {
        foundationTopY = Math.max(foundationTopY, py + 0.34);
      }
    }

    const spanX = Math.max(1.8, maxLX - minLX);
    const spanZ = Math.max(1.8, maxLZ - minLZ);
    const midLX = (minLX + maxLX) * 0.5;
    const midLZ = (minLZ + maxLZ) * 0.5;

    const newW = THREE.MathUtils.clamp(Number((spanX + 0.52).toFixed(2)), 2.0, 16.0);
    const newL = THREE.MathUtils.clamp(Number((spanZ + 0.44).toFixed(2)), 2.0, 16.0);
    const newH = THREE.MathUtils.clamp(Number(Math.max(1.45, newW * 0.42).toFixed(2)), 1.0, 4.8);

    const newWorldX = rx + midLX * cos + midLZ * sin;
    const newWorldZ = rz - midLX * sin + midLZ * cos;
    const newWorldY = Number.isFinite(maxWallTopY)
      ? maxWallTopY - 0.05
      : Number.isFinite(foundationTopY)
      ? foundationTopY + 2.1
      : ry;

    roofEntry.piece.worldPos = [
      Number(newWorldX.toFixed(3)),
      Number(newWorldY.toFixed(3)),
      Number(newWorldZ.toFixed(3)),
    ];
    roofEntry.piece.customDimensions =
      roofEntry.piece.pieceId === 'conicalTurretRoof'
        ? { width: Math.max(newW, newL), length: Math.max(newW, newL), height: newH }
        : { width: newW, length: newL, height: newH };

    this.rebuildPieceEntry(roofEntry.piece.id);
    this.syncAttachedRoofAccessories(roofEntry.piece.id);
    this.updateResizeHandles();
    this.saveAll();
    this.recomputeClusters(false);
    this.emitHud();
    AudioEngine.playSound('whoosh');
    this.cb.onToast?.(`Roof fitted to cottage (${newW.toFixed(1)}m × ${newL.toFixed(1)}m)`);
  }

  public undo(): void {
    const last = this.undoStack.pop();
    if (!last) {
      this.cb.onToast?.('Nothing to undo');
      return;
    }
    if (last.type === 'place') {
      const existing = this.entries.get(last.piece.id);
      if (existing) {
        this.removePieceInternal(last.piece.id, true, false);
        AudioEngine.playSound('step');
        const label = COTTAGE_PIECE_BY_ID[last.piece.pieceId]?.label ?? 'piece';
        this.cb.onToast?.(`Undid placing ${label}`);
      }
    } else if (last.type === 'remove') {
      const def = COTTAGE_PIECE_BY_ID[last.piece.pieceId];
      if (this.config.economyMode === 'gatherResources' && def) {
        const afford = this.cb.canAfford(def.costs);
        if (!afford.ok) {
          this.cb.onToast?.(`Cannot restore: ${afford.missingText ?? 'need resources'}`);
          return;
        }
        this.cb.spendResources(def.costs);
      }
      this.spawnPieceEntry(last.piece, true);
      this.saveAll();
      this.recomputeClusters(false);
      AudioEngine.playSound('chime');
      this.cb.onToast?.(`Restored ${def?.label ?? 'piece'}`);
    } else if (last.type === 'modify') {
      const existing = this.entries.get(last.piece.id);
      if (existing) {
        existing.piece.worldPos = [...last.piece.worldPos];
        existing.piece.rotationDeg = last.piece.rotationDeg;
        existing.piece.customDimensions = last.piece.customDimensions
          ? { ...last.piece.customDimensions }
          : undefined;
        existing.piece.roofAttachAnchor = last.piece.roofAttachAnchor
          ? { ...last.piece.roofAttachAnchor }
          : undefined;
        existing.piece.roofDropDepth = last.piece.roofDropDepth;
        existing.piece.isUpperStory = last.piece.isUpperStory;
        existing.piece.depthOffset = last.piece.depthOffset;
        existing.piece.flipElement = last.piece.flipElement;
        existing.piece.beamThickness = last.piece.beamThickness;
        this.rebuildPieceEntry(existing.piece.id);
        if (existing.piece.pieceId === 'cottageTurret') {
          this.syncAttachedTurretCaps(existing.piece.id);
        } else if (this.isRoofSurfaceHost(existing.piece)) {
          this.syncAttachedRoofAccessories(existing.piece.id);
        }
        this.updateResizeHandles();
        this.updateMoveGizmo();
        this.saveAll();
        this.recomputeClusters(false);
        AudioEngine.playSound('step');
        this.cb.onToast?.('Undid piece transform');
      }
    } else if (last.type === 'addStroke') {
      const idx = this.surfaceStrokes.findIndex((s) => s.id === last.stroke.id);
      if (idx >= 0) {
        this.surfaceStrokes.splice(idx, 1);
      }
      const grp = this.strokeMeshes.get(last.stroke.id);
      if (grp) {
        this.surfaceDetailsGroup.remove(grp);
        disposeObject3D(grp);
        this.strokeMeshes.delete(last.stroke.id);
      }
      this.cobbleKeysByStroke.delete(last.stroke.id);
      persistSavedSurfaceStrokes(this.storageSubKey, this.surfaceStrokes);
      AudioEngine.playSound('step');
      const kindNames: Record<Exclude<SurfaceBrushKind, 'erase'>, string> = {
        moss: 'moss',
        ivy: 'ivy',
        weeds: 'weeds',
        crack: 'crack',
        chip: 'wall chip',
        paintChip: 'chipped paint',
        grassPatch: 'grass clumps',
        pebbles: 'pebbles',
        cobblestone: 'cobblestone',
        puddle: 'puddle',
      };
      this.cb.onToast?.(`Undid ${kindNames[last.stroke.kind] ?? 'surface'} stroke`);
    } else if (last.type === 'removeStrokes') {
      for (const s of last.strokes) {
        this.surfaceStrokes.push(s);
        this.spawnStrokeMesh(s);
      }
      persistSavedSurfaceStrokes(this.storageSubKey, this.surfaceStrokes);
      AudioEngine.playSound('chime');
      this.cb.onToast?.('Restored surface details');
    } else if (last.type === 'replaceStrokes') {
      this.strokeMeshes.forEach((grp) => {
        this.surfaceDetailsGroup.remove(grp);
        disposeObject3D(grp);
      });
      this.strokeMeshes.clear();
      this.cobbleKeysByStroke.clear();
      this.surfaceStrokes = this.cloneSurfaceStrokes(last.previousStrokes);
      for (const s of this.surfaceStrokes) {
        this.spawnStrokeMesh(s);
      }
      persistSavedSurfaceStrokes(this.storageSubKey, this.surfaceStrokes);
      AudioEngine.playSound('chime');
      this.cb.onToast?.('Undid detail erase');
    } else if (last.type === 'paintPieces') {
      for (const item of last.items) {
        const entry = this.entries.get(item.id);
        if (!entry) continue;
        entry.piece.material = item.material;
        entry.piece.surfaceTreatment = item.surfaceTreatment
          ? { ...item.surfaceTreatment }
          : undefined;
        this.rebuildPieceEntry(item.id);
      }
      this.rebuildStaticBatch();
      this.saveAll();
      AudioEngine.playSound('step');
      this.cb.onToast?.('Undid surface paint');
    } else if (last.type === 'paintExternals') {
      for (const item of last.items) {
        const target = this.externalTargets.get(item.id);
        if (!target) continue;
        if (!item.material && !item.surfaceTreatment) {
          this.restoreExternalTargetOriginal(target);
        } else {
          this.applyExternalMaterialAndTreatment(
            target,
            item.material,
            item.surfaceTreatment ?? DEFAULT_SURFACE_TREATMENT,
            true
          );
        }
      }
      AudioEngine.playSound('step');
      this.cb.onToast?.('Undid building paint');
    }
    this.emitHud();
  }

  public resetVillage(): void {
    this.entries.forEach((entry) => {
      this.piecesGroup.remove(entry.mesh);
      this.proxyGroup.remove(entry.proxy);
      disposeObject3D(entry.mesh);
      entry.proxy.geometry.dispose();
    });
    this.entries.clear();
    this.proxyMeshes.length = 0;
    this.strokeMeshes.forEach((grp) => {
      this.surfaceDetailsGroup.remove(grp);
      disposeObject3D(grp);
    });
    this.strokeMeshes.clear();
    this.cobbleKeysByStroke.clear();
    this.surfaceStrokes = [];
    persistSavedSurfaceStrokes(this.storageSubKey, this.surfaceStrokes);
    this.openedDoors.clear();
    this.undoStack.length = 0;
    this.cottageNames = {};
    this.celebratedClusterKeys.clear();
    this.clearResidents();
    this.clusters = [];
    this.insideClusterId = null;
    this.insideCottageName = null;
    this.selectedRoofId = null;
    this.selectedMoveId = null;
    this.resizeMode = false;
    this.moveMode = false;
    this.resizeHandlesGroup.visible = false;
    this.moveGizmoGroup.visible = false;
    this.saveAll();
    this.emitHud();
    this.cb.onToast?.('Village cleared');
  }

  public panBirdEye(forwardInput: number, rightInput: number, dt: number): void {
    if (!this.isCameraDetached()) return;
    const speed = THREE.MathUtils.clamp(this.buildCamDistance * 0.72, 6, 26);
    const sinY = Math.sin(this.buildCamYaw);
    const cosY = Math.cos(this.buildCamYaw);
    const fx = -sinY;
    const fz = -cosY;
    const rx = cosY;
    const rz = -sinY;
    this.buildCamTarget.x += (fx * forwardInput + rx * rightInput) * speed * dt;
    this.buildCamTarget.z += (fz * forwardInput + rz * rightInput) * speed * dt;
    const gy = this.cb.sampleGroundY(this.buildCamTarget.x, this.buildCamTarget.z);
    this.buildCamTarget.y = gy + this.buildCamHeightOffset;
    this.birdEyeTargetX = this.buildCamTarget.x;
    this.birdEyeTargetZ = this.buildCamTarget.z;
  }

  public orbitBuildCamera(deltaYaw: number, deltaPitch: number): void {
    if (!this.isCameraDetached()) return;
    this.buildCamYaw -= deltaYaw;
    this.buildCamPitch = THREE.MathUtils.clamp(this.buildCamPitch + deltaPitch, 0.08, 1.42);
    this.birdEyeYaw = this.buildCamYaw;
    this.birdEyePitch = this.buildCamPitch;
  }

  public panBuildCamera(dxScreen: number, dyScreen: number): void {
    if (!this.isCameraDetached()) return;
    const scale = THREE.MathUtils.clamp(this.buildCamDistance * 0.0016, 0.006, 0.065);
    const sinY = Math.sin(this.buildCamYaw);
    const cosY = Math.cos(this.buildCamYaw);
    // Screen right along XZ: (cosY, -sinY); screen up moves target forward away from camera: (-sinY, -cosY)
    const rx = cosY;
    const rz = -sinY;
    const fx = -sinY;
    const fz = -cosY;
    this.buildCamTarget.x += (-dxScreen * rx + dyScreen * fx) * scale;
    this.buildCamTarget.z += (-dxScreen * rz + dyScreen * fz) * scale;
    const gy = this.cb.sampleGroundY(this.buildCamTarget.x, this.buildCamTarget.z);
    this.buildCamTarget.y = gy + this.buildCamHeightOffset;
    this.birdEyeTargetX = this.buildCamTarget.x;
    this.birdEyeTargetZ = this.buildCamTarget.z;
  }

  public zoomBuildCamera(delta: number, isPinch = false): void {
    if (!this.isCameraDetached()) return;
    const mult = isPinch ? 1.0 : 1.0;
    this.buildCamDistance = THREE.MathUtils.clamp(this.buildCamDistance + delta * mult, 2.4, 42.0);
    this.birdEyeDistance = this.buildCamDistance;
  }

  public orbitBirdEye(deltaYaw: number, deltaPitch = 0): void {
    this.orbitBuildCamera(deltaYaw, deltaPitch);
  }

  public zoomBirdEye(deltaY: number): void {
    this.zoomBuildCamera(deltaY * 0.015, false);
  }

  public getBuildCameraPose(outPos: THREE.Vector3, outLook: THREE.Vector3): void {
    const gy = this.cb.sampleGroundY(this.buildCamTarget.x, this.buildCamTarget.z);
    const lookY = Math.max(gy + 0.35, this.buildCamTarget.y);
    const horiz = Math.cos(this.buildCamPitch) * this.buildCamDistance;
    const vert = Math.sin(this.buildCamPitch) * this.buildCamDistance;
    outLook.set(this.buildCamTarget.x, lookY, this.buildCamTarget.z);
    const px = this.buildCamTarget.x + Math.sin(this.buildCamYaw) * horiz;
    const pz = this.buildCamTarget.z + Math.cos(this.buildCamYaw) * horiz;
    const pGround = this.cb.sampleGroundY(px, pz);
    const py = Math.max(pGround + 0.55, lookY + vert);
    outPos.set(px, py, pz);
  }

  public getBirdEyeCameraPose(outPos: THREE.Vector3, outLook: THREE.Vector3): void {
    this.getBuildCameraPose(outPos, outLook);
  }

  public setPointerNdc(ndcX: number, ndcY: number): void {
    this.lastNdcX = ndcX;
    this.lastNdcY = ndcY;
    this.hasPointerAim = true;
  }

  /**
   * Moves the active architecture block directly in 3D using keyboard directional keys
   * (camera-relative forward/back, left/right, and vertical up/down) for exact placement.
   */
  public nudgePiece(
    forwardInput: number,
    rightInput: number,
    upInput: number,
    camera: THREE.Camera,
    dt: number
  ): void {
    if (!this.active || this.removeMode || this.copyMode || this.resizeMode || this.activeDragHandle || this.activeMoveHandle) {
      return;
    }
    const safeDt = Math.min(dt, 0.05);

    if (this.moveMode && this.selectedMoveId) {
      const entry = this.entries.get(this.selectedMoveId);
      if (!entry) return;
      camera.getWorldDirection(_tmpVec);
      _tmpVec.y = 0;
      if (_tmpVec.lengthSq() < 1e-4) _tmpVec.set(0, 0, -1);
      else _tmpVec.normalize();
      const fx = _tmpVec.x;
      const fz = _tmpVec.z;
      const rx = -fz;
      const rz = fx;
      const horizSpeed = 3.2;
      const vertSpeed = 2.4;
      const nx = entry.piece.worldPos[0] + (fx * forwardInput + rx * rightInput) * horizSpeed * safeDt;
      const nz = entry.piece.worldPos[2] + (fz * forwardInput + rz * rightInput) * horizSpeed * safeDt;
      const minG = this.cb.sampleGroundY(nx, nz) - 1.2;
      const ny = Math.max(minG, entry.piece.worldPos[1] + upInput * vertSpeed * safeDt);
      this.applyMovedPiecePosition(entry, nx, ny, nz, true);
      this.updateMoveGizmo();
      const now = performance.now();
      if (now - this.dragLastRebuildAt >= 80) {
        this.dragLastRebuildAt = now;
        this.saveAll();
        this.emitHud();
      }
      return;
    }

    if (!this.manualNudgeActive) {
      this.manualNudgeActive = true;
      this.manualPos.set(this.ghostTransform.x, this.ghostTransform.y, this.ghostTransform.z);
      // Preserve snapped orientation when transitioning seamlessly from mouse-snap into keyboard nudge
      this.rotationDeg = ((Math.round(this.ghostTransform.rotationDeg) % 360) + 360) % 360;
    }

    camera.getWorldDirection(_tmpVec);
    _tmpVec.y = 0;
    if (_tmpVec.lengthSq() < 1e-4) {
      _tmpVec.set(0, 0, -1);
    } else {
      _tmpVec.normalize();
    }
    // Right vector in horizontal XZ plane: forward × up = (-fz, 0, fx)
    const fx = _tmpVec.x;
    const fz = _tmpVec.z;
    const rx = -fz;
    const rz = fx;

    const horizSpeed = 3.5;
    const vertSpeed = 2.6;
    this.manualPos.x += (fx * forwardInput + rx * rightInput) * horizSpeed * safeDt;
    this.manualPos.z += (fz * forwardInput + rz * rightInput) * horizSpeed * safeDt;
    this.manualPos.y += upInput * vertSpeed * safeDt;

    const minGround = this.cb.sampleGroundY(this.manualPos.x, this.manualPos.z) - 0.6;
    if (this.manualPos.y < minGround) {
      this.manualPos.y = minGround;
    }

    // Gently keep detached build camera centered if nudged piece travels far outside the focus radius
    if (this.isCameraDetached()) {
      const dx = this.manualPos.x - this.buildCamTarget.x;
      const dz = this.manualPos.z - this.buildCamTarget.z;
      if (Math.hypot(dx, dz) > Math.max(8.5, this.buildCamDistance * 0.72)) {
        this.buildCamTarget.x = THREE.MathUtils.damp(this.buildCamTarget.x, this.manualPos.x, 3.2, safeDt);
        this.buildCamTarget.z = THREE.MathUtils.damp(this.buildCamTarget.z, this.manualPos.z, 3.2, safeDt);
        this.birdEyeTargetX = this.buildCamTarget.x;
        this.birdEyeTargetZ = this.buildCamTarget.z;
      }
    }
  }

  public releaseManualNudge(): void {
    if (this.manualNudgeActive) {
      this.manualNudgeActive = false;
    }
  }

  public isManualNudging(): boolean {
    return this.manualNudgeActive;
  }

  /**
   * Computes live magnetic snap & ghost preview transform from current pointer ray.
   */
  public updateAim(
    camera: THREE.Camera,
    heroX: number,
    heroY: number,
    heroZ: number,
    heroYaw: number
  ): void {
    if (!this.active) return;
    this.lastCamera = camera;

    const ndcX = this.hasPointerAim ? this.lastNdcX : 0;
    const ndcY = this.hasPointerAim ? this.lastNdcY : -0.05;
    _ndcVec.set(ndcX, ndcY);
    _raycaster.setFromCamera(_ndcVec, camera);

    // If actively dragging a 3D resize or move gizmo handle, keep handles bright & hide placement ghost
    if (this.activeDragHandle || this.activeMoveHandle) {
      if (this.ghostGroup) this.ghostGroup.visible = false;
      this.alignRing.visible = false;
      return;
    }

    // Check hover on visible 3D Move Gizmo handles
    if (this.moveMode && this.selectedMoveId && this.moveGizmoGroup.visible) {
      if (this.ghostGroup) this.ghostGroup.visible = false;
      this.alignRing.visible = false;
      const mHits = _raycaster.intersectObjects(this.movePickMeshes, false);
      const nextMoveHover =
        mHits.length > 0
          ? ((mHits[0].object.userData.moveHandleKind as MoveHandleKind | undefined) ?? null)
          : null;
      if (nextMoveHover !== this.hoveredMoveHandle) {
        this.hoveredMoveHandle = nextMoveHover;
      }
      this.updateMoveGizmo();
      return;
    } else if (this.hoveredMoveHandle !== null) {
      this.hoveredMoveHandle = null;
    }

    // Check hover on visible 3D roof resize handles (works right after placing a roof OR in Resize Mode!)
    if (!this.removeMode && !this.copyMode && this.selectedRoofId && this.resizeHandlesGroup.visible) {
      const visiblePicks = this.handlePickMeshes.filter((m) => m.visible);
      const handleHits = _raycaster.intersectObjects(visiblePicks, false);
      const nextHover =
        handleHits.length > 0
          ? ((handleHits[0].object.userData.roofHandleKind as RoofHandleKind | undefined) ?? null)
          : null;
      if (nextHover !== this.hoveredHandleKind) {
        this.hoveredHandleKind = nextHover;
        this.updateResizeHandles();
      }
      if (nextHover) {
        if (this.ghostGroup) this.ghostGroup.visible = false;
        this.alignRing.visible = false;
        return;
      }
    } else if (this.hoveredHandleKind !== null) {
      this.hoveredHandleKind = null;
      this.updateResizeHandles();
    }

    // Navigate / Select / Paint Mode: keep placement ghost hidden & highlight hovered piece or external building part under cursor
    if (this.navigateMode || this.paintMode) {
      if (this.ghostGroup) this.ghostGroup.visible = false;
      this.alignRing.visible = false;
      this.removeOutline.visible = false;
      if (this.hoveredHandleKind !== null) {
        this.hoveredHandleKind = null;
        this.updateResizeHandles();
      }
      const hit = this.pickTargetAtRay(ndcX, ndcY, camera);
      if (hit && hit.kind === 'external' && hit.id !== this.selectedExternalId) {
        const target = this.externalTargets.get(hit.id);
        if (target && target.meshes.length > 0) {
          _tmpBox.makeEmpty();
          let hasAny = false;
          for (const m of target.meshes) {
            if (!this.isObjectChainVisible(m)) continue;
            m.updateWorldMatrix(true, false);
            _tmpPartBox.setFromObject(m);
            _tmpBox.union(_tmpPartBox);
            hasAny = true;
          }
          if (hasAny) {
            const size = _tmpBox.getSize(_tmpVec);
            const center = _tmpBox.getCenter(_hitPoint);
            this.copyOutline.position.copy(center);
            this.copyOutline.scale.set(
              Math.max(0.4, size.x + 0.14),
              Math.max(0.4, size.y + 0.14),
              Math.max(0.4, size.z + 0.14)
            );
            this.copyOutline.visible = true;
            return;
          }
        }
      }
      const hitEntry =
        hit && hit.kind === 'piece' && hit.id !== this.selectedPaintId
          ? this.entries.get(hit.id)
          : undefined;
      if (hitEntry) {
        _tmpBox.setFromObject(hitEntry.mesh);
        const size = _tmpBox.getSize(_tmpVec);
        const center = _tmpBox.getCenter(_hitPoint);
        this.copyOutline.position.copy(center);
        this.copyOutline.scale.set(
          Math.max(0.4, size.x + 0.14),
          Math.max(0.4, size.y + 0.14),
          Math.max(0.4, size.z + 0.14)
        );
        this.copyOutline.visible = true;
      } else {
        this.copyOutline.visible = false;
      }
      return;
    }

    // Resize Roof Mode: hide placement ghost so player can cleanly pick & drag any architectural piece
    if (this.resizeMode) {
      if (this.ghostGroup) this.ghostGroup.visible = false;
      this.alignRing.visible = false;
      return;
    }

    // Copy-Pick Eyedropper Mode hover raycast
    if (this.copyMode) {
      if (this.ghostGroup) this.ghostGroup.visible = false;
      this.alignRing.visible = false;
      const hits = _raycaster.intersectObjects(this.proxyMeshes, false);
      if (hits.length > 0) {
        const hitId = hits[0].object.userData.playerBuiltPieceId as string | undefined;
        const entry = hitId ? this.entries.get(hitId) : undefined;
        if (hitId && entry) {
          if (this.hoveredCopyId !== hitId) {
            this.hoveredCopyId = hitId;
            this.emitHud();
          }
          _tmpBox.setFromObject(entry.mesh);
          const size = _tmpBox.getSize(_tmpVec);
          const center = _tmpBox.getCenter(_hitPoint);
          this.copyOutline.position.copy(center);
          this.copyOutline.scale.set(
            Math.max(0.4, size.x + 0.14),
            Math.max(0.4, size.y + 0.14),
            Math.max(0.4, size.z + 0.14)
          );
          this.copyOutline.visible = true;
          return;
        }
      }
      if (this.hoveredCopyId !== null) {
        this.hoveredCopyId = null;
        this.emitHud();
      }
      this.copyOutline.visible = false;
      return;
    }
    this.copyOutline.visible = false;

    // Handle Remove Mode hover raycast
    if (this.removeMode) {
      const hits = _raycaster.intersectObjects(this.proxyMeshes, false);
      if (hits.length > 0) {
        const hitId = hits[0].object.userData.playerBuiltPieceId as string | undefined;
        const entry = hitId ? this.entries.get(hitId) : undefined;
        if (hitId && entry) {
          if (this.hoveredRemoveId !== hitId) {
            this.hoveredRemoveId = hitId;
            this.emitHud();
          }
          _tmpBox.setFromObject(entry.mesh);
          const size = _tmpBox.getSize(_tmpVec);
          const center = _tmpBox.getCenter(_hitPoint);
          this.removeOutline.position.copy(center);
          this.removeOutline.scale.set(
            Math.max(0.4, size.x + 0.14),
            Math.max(0.4, size.y + 0.14),
            Math.max(0.4, size.z + 0.14)
          );
          this.removeOutline.visible = true;
          return;
        }
      }
      if (this.hoveredRemoveId !== null) {
        this.hoveredRemoveId = null;
        this.emitHud();
      }
      this.removeOutline.visible = false;
      return;
    }

    // Freestyle 3D Detail Brush Hover Ring
    if (this.activeSurfaceBrush) {
      if (this.ghostGroup) this.ghostGroup.visible = false;
      this.alignRing.visible = false;
      this.removeOutline.visible = false;
      this.copyOutline.visible = false;
      const hit = this.pickSurfaceBrushHit(ndcX, ndcY, camera);
      if (hit) {
        this.brushHoverRing.position.copy(hit.point).addScaledVector(hit.normal, 0.03);
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), hit.normal);
        this.brushHoverRing.quaternion.copy(q);
        this.brushHoverRing.scale.setScalar(this.surfaceBrushSize);
        const ringColor =
          this.activeSurfaceBrush === 'moss'
            ? '#74B44B'
            : this.activeSurfaceBrush === 'ivy'
            ? '#4E9F4A'
            : this.activeSurfaceBrush === 'weeds'
            ? '#B5B852'
            : this.activeSurfaceBrush === 'crack'
            ? '#F2B857'
            : this.activeSurfaceBrush === 'chip'
            ? '#E68A4C'
            : '#FF6B57';
        (this.brushHoverRing.material as THREE.MeshBasicMaterial).color.set(ringColor);
        this.brushHoverRing.visible = true;
      } else {
        this.brushHoverRing.visible = false;
      }
      return;
    }
    this.brushHoverRing.visible = false;

    const def = COTTAGE_PIECE_BY_ID[this.selectedPieceId];
    if (!def) return;

    // Keyboard Exact-Placement Mode: hold exact manualPos without magnetic snap fighting the player
    if (this.manualNudgeActive) {
      const mx = this.manualPos.x;
      const my = this.manualPos.y;
      const mz = this.manualPos.z;
      const gy = this.cb.sampleGroundY(mx, mz);
      const isUpper = my > gy + 1.15;
      let status: 'valid' | 'blocked' | 'insufficient' = 'valid';
      let reason: string | null = `Exact position (Height ${(my - gy).toFixed(1)}m) · Space or Click to place`;

      if (this.config.economyMode === 'gatherResources') {
        const afford = this.cb.canAfford(def.costs);
        if (!afford.ok) {
          status = 'insufficient';
          reason = afford.missingText ?? 'Not enough resources';
        }
      }

      const prevStatus = this.ghostTransform.status;
      const prevReason = this.ghostTransform.reason;
      const prevUpper = this.ghostTransform.isUpperStory;
      this.ghostTransform = {
        x: mx,
        y: my,
        z: mz,
        rotationDeg: this.rotationDeg,
        slopeRad: 0,
        valid: status === 'valid',
        status,
        reason,
        snappedLabel: reason,
        isUpperStory: isUpper || undefined,
      };

      this.ensureGhostMesh(prevUpper !== this.ghostTransform.isUpperStory);
      if (this.ghostGroup) {
        this.ghostGroup.visible = true;
        this.ghostGroup.position.set(mx, my, mz);
        this.ghostGroup.rotation.y = (this.rotationDeg * Math.PI) / 180;
        const targetMat = status === 'valid' ? this.ghostMatValid : this.ghostMatInvalid;
        this.ghostGroup.traverse((c) => {
          const mesh = c as THREE.Mesh;
          if (mesh.isMesh) {
            mesh.material = targetMat;
          }
        });
      }

      const ringScale = Math.max(0.55, Math.max(def.footprint[0], def.footprint[2]) * 0.56);
      this.alignRing.position.set(mx, my + 0.04, mz);
      this.alignRing.scale.setScalar(ringScale);
      (this.alignRing.material as THREE.MeshBasicMaterial).color.set(
        status === 'valid' ? '#F2B857' : '#E05A47'
      );
      this.alignRing.visible = true;

      if (prevStatus !== status || prevReason !== reason) {
        this.emitHud();
      }
      return;
    }

    // Direct 3D roof-slope raycast for dormers, chimneys, turrets & cupolas so they seat/autofill onto any built roof!
    let roofSlopeHit: {
      roofEntry: PlacedEntry;
      point: THREE.Vector3;
    } | null = null;

    if (this.isRoofAttachmentPiece(def.id)) {
      const roofMeshRoots: THREE.Object3D[] = [];
      this.entries.forEach((e) => {
        if (this.isRoofSurfaceHost(e.piece)) {
          e.mesh.userData.__attachRoofId = e.piece.id;
          roofMeshRoots.push(e.mesh);
        }
      });
      if (roofMeshRoots.length > 0) {
        const rHits = _raycaster.intersectObjects(roofMeshRoots, true);
        const maxRoofHit = this.isCameraDetached() ? 64 : 24;
        if (rHits.length > 0 && rHits[0].distance < maxRoofHit) {
          let obj: THREE.Object3D | null = rHits[0].object;
          let foundId: string | null = null;
          while (obj) {
            if (typeof obj.userData.__attachRoofId === 'string') {
              foundId = obj.userData.__attachRoofId;
              break;
            }
            obj = obj.parent;
          }
          const roofEntry = foundId ? this.entries.get(foundId) : undefined;
          if (roofEntry) {
            let turretTakesPriority = false;
            if (def.id === 'conicalTurretRoof') {
              this.entries.forEach((te) => {
                if (te.piece.pieceId !== 'cottageTurret') return;
                const d = Math.hypot(rHits[0].point.x - te.piece.worldPos[0], rHits[0].point.z - te.piece.worldPos[2]);
                if (d < 2.2) turretTakesPriority = true;
              });
            }
            if (!turretTakesPriority) {
              roofSlopeHit = { roofEntry, point: rHits[0].point.clone() };
            }
          }
        }
      }
    }

    // Placement Mode: raycast against placed pieces + external buildings (for wall elements) first, then ground plane
    const pickTargets: THREE.Object3D[] =
      def.snapKind === 'wallElement'
        ? [
            ...this.proxyMeshes,
            ...this.externalPickMeshes.filter((m) => this.isObjectChainVisible(m)),
          ]
        : this.proxyMeshes;
    const pieceHits = roofSlopeHit ? [] : _raycaster.intersectObjects(pickTargets, false);
    const detached = this.isCameraDetached();
    let aimX = detached ? this.buildCamTarget.x : heroX + Math.sin(heroYaw) * 4.2;
    let aimZ = detached ? this.buildCamTarget.z : heroZ + Math.cos(heroYaw) * 4.2;
    let aimY = this.cb.sampleGroundY(aimX, aimZ);
    let hitEntry: PlacedEntry | null = null;
    let hitNormal: THREE.Vector3 | null = null;

    const maxPieceHit = detached ? 64 : 24;
    if (roofSlopeHit) {
      hitEntry = roofSlopeHit.roofEntry;
      aimX = roofSlopeHit.point.x;
      aimY = roofSlopeHit.point.y;
      aimZ = roofSlopeHit.point.z;
    } else if (pieceHits.length > 0 && pieceHits[0].distance < maxPieceHit) {
      const hitId = pieceHits[0].object.userData.playerBuiltPieceId as string | undefined;
      hitEntry = hitId ? (this.entries.get(hitId) ?? null) : null;
      aimX = pieceHits[0].point.x;
      aimY = pieceHits[0].point.y;
      aimZ = pieceHits[0].point.z;
      if (pieceHits[0].face) {
        hitNormal = pieceHits[0].face.normal.clone().transformDirection(pieceHits[0].object.matrixWorld).normalize();
        if (hitNormal.dot(_raycaster.ray.direction) > 0) hitNormal.negate();
      }
    } else {
      const refGround = detached
        ? this.cb.sampleGroundY(this.buildCamTarget.x, this.buildCamTarget.z)
        : heroY;
      _groundPlane.set(new THREE.Vector3(0, 1, 0), -refGround);
      const hit = _raycaster.ray.intersectPlane(_groundPlane, _hitPoint);
      if (hit) {
        aimX = _hitPoint.x;
        aimZ = _hitPoint.z;
        for (let iter = 0; iter < 2; iter++) {
          const gy = this.cb.sampleGroundY(aimX, aimZ);
          _groundPlane.constant = -gy;
          if (_raycaster.ray.intersectPlane(_groundPlane, _hitPoint)) {
            aimX = _hitPoint.x;
            aimZ = _hitPoint.z;
          }
        }
        aimY = this.cb.sampleGroundY(aimX, aimZ);
      } else {
        _rayOrigin.copy(_raycaster.ray.origin);
        _rayDir.copy(_raycaster.ray.direction);
        aimX = detached ? this.buildCamTarget.x : heroX + Math.sin(heroYaw) * 4.2;
        aimZ = detached ? this.buildCamTarget.z : heroZ + Math.cos(heroYaw) * 4.2;
        aimY = this.cb.sampleGroundY(aimX, aimZ);
      }
    }

    const anchorX = detached ? this.buildCamTarget.x : heroX;
    const anchorZ = detached ? this.buildCamTarget.z : heroZ;
    const maxReach = detached ? Math.max(26, this.buildCamDistance * 1.45) : 16.5;
    const dxReach = aimX - anchorX;
    const dzReach = aimZ - anchorZ;
    const distReach = Math.hypot(dxReach, dzReach);
    if (distReach > maxReach && !roofSlopeHit && def.snapKind !== 'wallElement') {
      aimX = anchorX + (dxReach / distReach) * maxReach;
      aimZ = anchorZ + (dzReach / distReach) * maxReach;
      aimY = this.cb.sampleGroundY(aimX, aimZ);
    }

    const snapped = this.computeSnappedTransform(
      def.id,
      aimX,
      aimY,
      aimZ,
      hitEntry,
      hitNormal,
      roofSlopeHit,
      _raycaster.ray
    );

    let status: 'valid' | 'blocked' | 'insufficient' = 'valid';
    let reason: string | null = snapped.snappedLabel;

    if (def.isSolid && !detached && !snapped.attachedToRoofId) {
      const heroDist = Math.hypot(snapped.x - heroX, snapped.z - heroZ);
      const minClear = Math.min(0.85, Math.max(def.footprint[0], def.footprint[2]) * 0.28);
      if (heroDist < minClear && Math.abs(snapped.y - heroY) < 1.6) {
        status = 'blocked';
        reason = 'Step back slightly to place here';
      }
    }

    if (status === 'valid' && this.config.economyMode === 'gatherResources') {
      const afford = this.cb.canAfford(def.costs);
      if (!afford.ok) {
        status = 'insufficient';
        reason = afford.missingText ?? 'Not enough resources';
      }
    }

    const prevStatus = this.ghostTransform.status;
    const prevReason = this.ghostTransform.reason;
    const prevUpper = this.ghostTransform.isUpperStory;
    const prevDimsKey = this.ghostTransform.customDimensions
      ? `${this.ghostTransform.customDimensions.width}:${this.ghostTransform.customDimensions.length}:${this.ghostTransform.customDimensions.height}`
      : '';
    const nextDimsKey = snapped.customDimensions
      ? `${snapped.customDimensions.width}:${snapped.customDimensions.length}:${snapped.customDimensions.height}`
      : '';
    const prevDropKey = `${this.ghostTransform.roofDropDepth ?? 0}:${this.ghostTransform.roofWingMaterial ?? ''}`;
    const nextDropKey = `${snapped.roofDropDepth ?? 0}:${snapped.roofWingMaterial ?? ''}`;
    this.ghostTransform = {
      ...snapped,
      valid: status === 'valid',
      status,
      reason,
    };

    this.ensureGhostMesh(
      (Math.abs(snapped.slopeRad) > 0.04 && def.snapKind === 'fence') ||
        prevUpper !== snapped.isUpperStory ||
        prevDimsKey !== nextDimsKey ||
        prevDropKey !== nextDropKey
    );
    if (this.ghostGroup) {
      this.ghostGroup.visible = true;
      this.ghostGroup.position.set(snapped.x, snapped.y, snapped.z);
      this.ghostGroup.rotation.y = (snapped.rotationDeg * Math.PI) / 180;
      const targetMat = status === 'valid' ? this.ghostMatValid : this.ghostMatInvalid;
      this.ghostGroup.traverse((c) => {
        const mesh = c as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.material = targetMat;
        }
      });
    }

    const ringScale = Math.max(0.55, Math.max(def.footprint[0], def.footprint[2]) * 0.56);
    this.alignRing.position.set(snapped.x, snapped.y + 0.04, snapped.z);
    this.alignRing.scale.setScalar(ringScale);
    (this.alignRing.material as THREE.MeshBasicMaterial).color.set(
      status === 'valid' ? '#F2B857' : '#E05A47'
    );
    this.alignRing.visible = !snapped.attachedToRoofId && def.snapKind !== 'wallElement';

    if (prevStatus !== status || prevReason !== reason) {
      this.emitHud();
    }
  }

  /**
   * Smart magnetic snapping solver across all cottage pieces, including multi-story wall/half-wall
   * stacking, dynamic roofline heights, and click-anywhere roof dormers/windows.
   */
  private computeSnappedTransform(
    pieceId: CottagePieceId,
    rawX: number,
    rawY: number,
    rawZ: number,
    hitEntry: PlacedEntry | null,
    _hitNormal: THREE.Vector3 | null,
    roofSlopeHit: { roofEntry: PlacedEntry; point: THREE.Vector3 } | null = null,
    aimRay: THREE.Ray | null = null
  ): Omit<GhostTransform, 'valid' | 'status' | 'reason'> {
    const def = COTTAGE_PIECE_BY_ID[pieceId];
    const groundY = this.cb.sampleGroundY(rawX, rawZ);
    const elevOffset = this.getElevationOffsetMeters();
    let x = rawX;
    let y = groundY + elevOffset;
    let z = rawZ;
    let rotDeg = this.rotationDeg;
    let slopeRad = 0;
    let snappedLabel: string | null = this.elevationStep > 0 ? this.getStackLevelLabel() : null;
    let isUpperStory = this.elevationStep > 0;
    let attachedToRoofId: string | undefined;
    let attachedToTurretId: string | undefined;
    let roofAttachAnchor: PlayerBuiltPiece['roofAttachAnchor'] | undefined;
    let inheritedMaterial: BuildingMaterialId | undefined;
    let customDimensions: { width: number; length: number; height: number } | undefined;
    let roofWingMaterial: BuildingMaterialId | undefined;
    let roofDropDepth: number | undefined;

    const useSnap = !this.freePlace;
    const allEntries = Array.from(this.entries.values());

    // Helper: effective stackable top of a wall piece (taller doorway lintels keep 1-story eave line aligned!)
    const getWallTopHeight = (e: PlacedEntry): number => {
      const eDef = COTTAGE_PIECE_BY_ID[e.piece.pieceId];
      if (!eDef) return 2.15;
      if (eDef.isDoor) return Math.min(eDef.footprint[1], 2.15);
      return eDef.footprint[1];
    };

    // Helper: find tallest existing wall sitting at (cx, cz) within tolerance
    const findTopWallAt = (cx: number, cz: number, tol = 0.65): { entry: PlacedEntry; topY: number } | null => {
      let best: { entry: PlacedEntry; topY: number } | null = null;
      for (const e of allEntries) {
        const eDef = COTTAGE_PIECE_BY_ID[e.piece.pieceId];
        if (!eDef || eDef.snapKind !== 'wall') continue;
        if (Math.hypot(e.piece.worldPos[0] - cx, e.piece.worldPos[2] - cz) <= tol) {
          const topY = e.piece.worldPos[1] + getWallTopHeight(e);
          if (!best || topY > best.topY) {
            best = { entry: e, topY };
          }
        }
      }
      return best;
    };

    // Helper: check if a wall already occupies exact 3D slot (cx, cy, cz)
    const hasWallAt3D = (cx: number, cy: number, cz: number): boolean => {
      for (const e of allEntries) {
        const eDef = COTTAGE_PIECE_BY_ID[e.piece.pieceId];
        if (!eDef || eDef.snapKind !== 'wall') continue;
        if (
          Math.hypot(e.piece.worldPos[0] - cx, e.piece.worldPos[2] - cz) <= 0.58 &&
          Math.abs(e.piece.worldPos[1] - cy) <= 0.55
        ) {
          return true;
        }
      }
      return false;
    };

    // Helper: find highest wall top within radius (so roofs land on top of 1-story, 1.5-story, or 2+ story walls!)
    const findHighestWallTopNear = (cx: number, cz: number, radius = 3.4): number | null => {
      let maxTop: number | null = null;
      for (const e of allEntries) {
        const eDef = COTTAGE_PIECE_BY_ID[e.piece.pieceId];
        if (!eDef || eDef.snapKind !== 'wall') continue;
        if (Math.hypot(e.piece.worldPos[0] - cx, e.piece.worldPos[2] - cz) <= radius) {
          const topY = e.piece.worldPos[1] + getWallTopHeight(e);
          if (maxTop === null || topY > maxTop) maxTop = topY;
        }
      }
      return maxTop;
    };

    // 0. Click-anywhere roof attachment (Dormers, Chimneys, Roof Turrets & Cupolas) with automatic downward roof-drop autofill!
    if (this.isRoofAttachmentPiece(pieceId) && roofSlopeHit) {
      const roofEntry = roofSlopeHit.roofEntry;
      const dims = this.getRoofDims(roofEntry.piece);
      const metrics = roofEntry.mesh.userData.roofMetrics as RoofMetrics | undefined;
      const [rx, , rz] = roofEntry.piece.worldPos;
      const rYaw = (roofEntry.piece.rotationDeg * Math.PI) / 180;
      const cos = Math.cos(rYaw);
      const sin = Math.sin(rYaw);
      const relX = roofSlopeHit.point.x - rx;
      const relZ = roofSlopeHit.point.z - rz;
      const lx = relX * cos - relZ * sin;
      const lz = relX * sin + relZ * cos;

      if (metrics?.kind === 'conical' || roofEntry.piece.pieceId === 'conicalTurretRoof') {
        const radius = metrics?.radius ?? dims.width * 0.52;
        const localAngle = Math.atan2(lz, lx);
        const vSlope = THREE.MathUtils.clamp(Math.hypot(lx, lz) / Math.max(0.4, radius), 0.16, 0.78);
        roofAttachAnchor = { side: 1, uLength: localAngle, vSlope };
      } else if (roofEntry.piece.pieceId === 'cottageGable') {
        const halfSpan = metrics?.halfSpan ?? dims.width * 0.5 + 0.14;
        const side: 1 | -1 = lx >= 0 ? 1 : -1;
        const vSlope = THREE.MathUtils.clamp(Math.abs(lx) / Math.max(0.4, halfSpan), 0.08, 0.75);
        const lenSpan = Math.max(0.4, dims.length - 0.5);
        const fracZ = THREE.MathUtils.clamp((lz + dims.length - 0.25) / lenSpan, 0, 1);
        const uLength = -0.88 + fracZ * 1.76;
        roofAttachAnchor = { side, uLength, vSlope };
      } else {
        const halfSpan = metrics?.halfSpan ?? dims.width * 0.5 + 0.16;
        const halfLen = Math.max(0.4, dims.length * 0.5);
        const side: 1 | -1 = lx >= 0 ? 1 : -1;
        const vSlope = THREE.MathUtils.clamp(Math.abs(lx) / Math.max(0.4, halfSpan), 0.08, 0.75);
        const uLength = THREE.MathUtils.clamp(lz / halfLen, -0.78, 0.78);
        roofAttachAnchor = { side, uLength, vSlope };
      }

      attachedToRoofId = roofEntry.piece.id;
      if (
        (pieceId === 'eyebrowDormer' || pieceId === 'roofGableWindow' || pieceId === 'conicalTurretRoof') &&
        def.allowedMaterials.includes(roofEntry.piece.material)
      ) {
        inheritedMaterial = roofEntry.piece.material;
      }
      const pose = this.computeRoofAttachmentWorldPose(roofEntry, pieceId, roofAttachAnchor, this.rotationDeg);
      const turretDefaultDims =
        pieceId === 'cottageTurret'
          ? { width: 2.3, length: 2.3, height: 1.95 }
          : pieceId === 'conicalTurretRoof'
          ? { width: 2.3, length: 2.3, height: 2.15 }
          : undefined;
      return {
        x: pose.x,
        y: pose.y,
        z: pose.z,
        rotationDeg: pose.rotationDeg,
        slopeRad: 0,
        snappedLabel:
          pieceId === 'cottageTurret'
            ? 'Fitted to rooftop · drag golden diamond to pull taller'
            : pieceId === 'stoneChimney'
            ? 'Fitted downward to rooftop'
            : pieceId === 'conicalTurretRoof'
            ? 'Cupola fitted to rooftop'
            : 'Merged into roof slope',
        isUpperStory: true,
        attachedToRoofId,
        roofAttachAnchor,
        inheritedMaterial,
        customDimensions: turretDefaultDims,
        roofDropDepth: pose.roofDropDepth,
      };
    }

    if (useSnap) {
      if (def.snapKind === 'foundation') {
        // Snap 2.0m edge-to-edge against nearest existing foundation
        let bestDist = 2.6;
        for (const e of allEntries) {
          if (e.piece.pieceId !== 'cottageFoundation') continue;
          const [fx, fy, fz] = e.piece.worldPos;
          const fYaw = (e.piece.rotationDeg * Math.PI) / 180;
          const cos = Math.cos(fYaw);
          const sin = Math.sin(fYaw);
          const candidates: [number, number][] = [
            [2.0, 0],
            [-2.0, 0],
            [0, 2.0],
            [0, -2.0],
          ];
          for (const [lx, lz] of candidates) {
            const cx = fx + lx * cos + lz * sin;
            const cz = fz - lx * sin + lz * cos;
            const d = Math.hypot(rawX - cx, rawZ - cz);
            if (d < bestDist) {
              bestDist = d;
              x = cx;
              z = cz;
              y = fy + elevOffset;
              rotDeg = e.piece.rotationDeg;
              snappedLabel = 'Snapped to plinth edge';
            }
          }
        }
      } else if (def.snapKind === 'wall') {
        const isHalfPiece = pieceId === 'cottageHalfWall' || pieceId === 'cottageLoftWindow';
        const myH = def.footprint[1];
        let lockedWallSnap = false;

        // 0A. Direct hit on ANY existing wall always stacks cleanly onto the top of that wall column!
        if (hitEntry) {
          const hitDef = COTTAGE_PIECE_BY_ID[hitEntry.piece.pieceId];
          if (hitDef && hitDef.snapKind === 'wall') {
            const stack = findTopWallAt(hitEntry.piece.worldPos[0], hitEntry.piece.worldPos[2]);
            const topWall = stack ? stack.entry : hitEntry;
            const topY = stack ? stack.topY : hitEntry.piece.worldPos[1] + hitDef.footprint[1];
            x = topWall.piece.worldPos[0];
            z = topWall.piece.worldPos[2];
            y = topY;
            rotDeg = topWall.piece.rotationDeg;
            isUpperStory = true;
            snappedLabel = isHalfPiece
              ? 'Stacked half-wall on upper level'
              : 'Stacked on upper level';
            lockedWallSnap = true;
          }
        }

        // 0B. 3D Ray-to-Upper-Slot Snap: aiming in the air right above ANY 1st-story wall OR beside
        // an existing 2nd-story wall immediately locks onto that open upper-level slot from ANY side!
        if (!lockedWallSnap && aimRay) {
          interface WallSlotCandidate {
            sx: number;
            sy: number;
            sz: number;
            rot: number;
            label: string;
          }
          const slots: WallSlotCandidate[] = [];
          const seenCols: [number, number][] = [];

          for (const e of allEntries) {
            const eDef = COTTAGE_PIECE_BY_ID[e.piece.pieceId];
            if (!eDef || eDef.snapKind !== 'wall') continue;
            const [wx, wy, wz] = e.piece.worldPos;

            // Add top-of-column stack slot once per wall column
            if (!seenCols.some(([cx, cz]) => Math.hypot(cx - wx, cz - wz) <= 0.55)) {
              seenCols.push([wx, wz]);
              const stack = findTopWallAt(wx, wz);
              if (stack) {
                slots.push({
                  sx: stack.entry.piece.worldPos[0],
                  sy: stack.topY,
                  sz: stack.entry.piece.worldPos[2],
                  rot: stack.entry.piece.rotationDeg,
                  label: isHalfPiece
                    ? 'Stacked half-wall on upper level'
                    : 'Stacked on upper level',
                });
              }
            }

            // Also add open neighbor continuation slots around existing upper-story walls
            if (e.piece.isUpperStory) {
              const wYaw = (e.piece.rotationDeg * Math.PI) / 180;
              const cos = Math.cos(wYaw);
              const sin = Math.sin(wYaw);
              const neighbors: [number, number, number][] = [
                [2.0, 0, 0],
                [-2.0, 0, 0],
                [1.0, 1.0, 90],
                [-1.0, 1.0, 270],
                [1.0, -1.0, 90],
                [-1.0, -1.0, 270],
              ];
              for (const [lx, lz, addDeg] of neighbors) {
                const cx = wx + lx * cos + lz * sin;
                const cz = wz - lx * sin + lz * cos;
                if (!hasWallAt3D(cx, wy, cz)) {
                  slots.push({
                    sx: cx,
                    sy: wy,
                    sz: cz,
                    rot: (e.piece.rotationDeg + addDeg) % 360,
                    label: 'Snapped to upper level wall',
                  });
                }
              }
            }
          }

          let bestScore = Infinity;
          let bestSlot: WallSlotCandidate | null = null;
          const maxRayDist = this.isCameraDetached() ? 64 : 24;
          for (const slot of slots) {
            _tmpVec.set(slot.sx, slot.sy + myH * 0.5, slot.sz);
            const toCenterX = _tmpVec.x - aimRay.origin.x;
            const toCenterY = _tmpVec.y - aimRay.origin.y;
            const toCenterZ = _tmpVec.z - aimRay.origin.z;
            const along =
              toCenterX * aimRay.direction.x +
              toCenterY * aimRay.direction.y +
              toCenterZ * aimRay.direction.z;
            if (along <= 0.4 || along > maxRayDist) continue;
            const perp = aimRay.distanceToPoint(_tmpVec);
            if (perp < 0.96) {
              const score = perp + along * 0.012;
              if (score < bestScore) {
                bestScore = score;
                bestSlot = slot;
              }
            }
          }

          if (bestSlot) {
            x = bestSlot.sx;
            y = bestSlot.sy;
            z = bestSlot.sz;
            rotDeg = bestSlot.rot;
            isUpperStory = true;
            snappedLabel = bestSlot.label;
            lockedWallSnap = true;
          }
        }

        // 1. Snap onto nearest foundation's 4 perimeter edges (and auto-stack if a wall already sits on that edge!)
        if (!lockedWallSnap) {
          let bestDist = 1.75;
          for (const e of allEntries) {
            if (e.piece.pieceId !== 'cottageFoundation') continue;
            const [fx, fy, fz] = e.piece.worldPos;
            const fYaw = (e.piece.rotationDeg * Math.PI) / 180;
            const cos = Math.cos(fYaw);
            const sin = Math.sin(fYaw);
            const edges: [number, number, number][] = [
              [0, 1.0, 0],
              [0, -1.0, 180],
              [1.0, 0, 90],
              [-1.0, 0, 270],
            ];
            for (const [lx, lz, addDeg] of edges) {
              const cx = fx + lx * cos + lz * sin;
              const cz = fz - lx * sin + lz * cos;
              const d = Math.hypot(rawX - cx, rawZ - cz);
              if (d < bestDist) {
                bestDist = d;
                x = cx;
                z = cz;
                const existingStack = findTopWallAt(cx, cz);
                if (this.elevationStep > 0) {
                  y = fy + 0.34 + elevOffset;
                  isUpperStory = true;
                  rotDeg = (e.piece.rotationDeg + addDeg) % 360;
                  snappedLabel = `Upper level (${this.getStackLevelLabel()})`;
                } else if (existingStack) {
                  y = existingStack.topY;
                  isUpperStory = true;
                  rotDeg = existingStack.entry.piece.rotationDeg;
                  snappedLabel = isHalfPiece
                    ? 'Stacked half-wall on upper level'
                    : 'Stacked on upper level';
                } else {
                  y = fy + 0.34;
                  isUpperStory = false;
                  rotDeg = (e.piece.rotationDeg + addDeg) % 360;
                  snappedLabel = 'Snapped to cottage plinth';
                }
                lockedWallSnap = true;
              }
            }
          }
        }

        // 2. Snap end-to-end, corner, or stacked onto any existing wall (works even without foundations!)
        if (!lockedWallSnap) {
          let bestDist = 1.75;
          for (const e of allEntries) {
            const eDef = COTTAGE_PIECE_BY_ID[e.piece.pieceId];
            if (!eDef || eDef.snapKind !== 'wall') continue;
            const [wx, wy, wz] = e.piece.worldPos;
            const wYaw = (e.piece.rotationDeg * Math.PI) / 180;
            const cos = Math.cos(wYaw);
            const sin = Math.sin(wYaw);
            const candidates: [number, number, number][] = [
              [0, 0, 0],
              [2.0, 0, 0],
              [-2.0, 0, 0],
              [1.0, 1.0, 90],
              [-1.0, 1.0, 270],
              [1.0, -1.0, 90],
              [-1.0, -1.0, 270],
            ];
            for (const [lx, lz, addDeg] of candidates) {
              const cx = wx + lx * cos + lz * sin;
              const cz = wz - lx * sin + lz * cos;
              const d = Math.hypot(rawX - cx, rawZ - cz);
              if (d < bestDist) {
                bestDist = d;
                x = cx;
                z = cz;
                const existingAtSpot = findTopWallAt(cx, cz);
                if (existingAtSpot) {
                  y = existingAtSpot.topY;
                  isUpperStory = true;
                  rotDeg = existingAtSpot.entry.piece.rotationDeg;
                  snappedLabel = isHalfPiece
                    ? 'Stacked half-wall on upper level'
                    : 'Stacked on upper level';
                } else {
                  y = wy + (e.piece.isUpperStory ? 0 : elevOffset);
                  isUpperStory = Boolean(e.piece.isUpperStory) || this.elevationStep > 0;
                  rotDeg = (e.piece.rotationDeg + addDeg) % 360;
                  snappedLabel = isUpperStory ? 'Snapped to upper wall' : 'Snapped to wall corner';
                }
              }
            }
          }
        }
      } else if (def.snapKind === 'turret') {
        let bestDist = 2.0;
        for (const e of allEntries) {
          if (e.piece.pieceId !== 'cottageFoundation') continue;
          const [fx, fy, fz] = e.piece.worldPos;
          const fYaw = (e.piece.rotationDeg * Math.PI) / 180;
          const cos = Math.cos(fYaw);
          const sin = Math.sin(fYaw);
          const corners: [number, number][] = [
            [1.15, 1.15],
            [-1.15, 1.15],
            [1.15, -1.15],
            [-1.15, -1.15],
          ];
          for (const [lx, lz] of corners) {
            const cx = fx + lx * cos + lz * sin;
            const cz = fz - lx * sin + lz * cos;
            const d = Math.hypot(rawX - cx, rawZ - cz);
            if (d < bestDist) {
              bestDist = d;
              x = cx;
              z = cz;
              y = Math.min(fy, this.cb.sampleGroundY(cx, cz));
              snappedLabel = 'Snapped to cottage corner';
            }
          }
        }
      } else if (def.snapKind === 'turretRoof') {
        // Snap cleanly onto the peak of nearest round turret (respecting resized turret height & diameter),
        // or fallback onto nearest main roof peak/slope as a cupola if no turret tower is nearby!
        let bestDist = 3.4;
        let matchedTurret = false;
        for (const e of allEntries) {
          if (e.piece.pieceId !== 'cottageTurret') continue;
          const [tx, ty, tz] = e.piece.worldPos;
          const tDims = this.getRoofDims(e.piece);
          const d = Math.hypot(rawX - tx, rawZ - tz);
          if (d < bestDist) {
            bestDist = d;
            x = tx;
            z = tz;
            y = ty + tDims.height - 0.02;
            rotDeg = e.piece.rotationDeg;
            attachedToTurretId = e.piece.id;
            const capDiam = Number(THREE.MathUtils.clamp(tDims.width * 1.17, 1.55, 6.4).toFixed(2));
            customDimensions = { width: capDiam, length: capDiam, height: 2.38 };
            snappedLabel = 'Crowned on round turret';
            matchedTurret = true;
          }
        }
        if (!matchedTurret) {
          let bestRoofDist = 3.4;
          for (const e of allEntries) {
            if (e.piece.pieceId !== 'mossyThatchRoof' && e.piece.pieceId !== 'scallopedSlateRoof') continue;
            const [rx, , rz] = e.piece.worldPos;
            const d = Math.hypot(rawX - rx, rawZ - rz);
            if (d < bestRoofDist) {
              bestRoofDist = d;
              const anchor: NonNullable<PlayerBuiltPiece['roofAttachAnchor']> = {
                side: 1,
                uLength: 0,
                vSlope: 0.25,
              };
              const pose = this.computeRoofAttachmentWorldPose(e, pieceId, anchor, this.rotationDeg);
              x = pose.x;
              y = pose.y;
              z = pose.z;
              rotDeg = pose.rotationDeg;
              attachedToRoofId = e.piece.id;
              roofAttachAnchor = anchor;
              roofDropDepth = pose.roofDropDepth;
              customDimensions = { width: 2.3, length: 2.3, height: 2.15 };
              if (def.allowedMaterials.includes(e.piece.material)) {
                inheritedMaterial = e.piece.material;
              }
              snappedLabel = 'Cupola fitted to rooftop';
            }
          }
        }
      } else if (def.snapKind === 'roof') {
        if (pieceId === 'eyebrowDormer' || pieceId === 'roofGableWindow') {
          // Fallback if aiming near a roof edge without directly hitting the slope mesh
          let bestDist = 3.2;
          for (const e of allEntries) {
            if (
              e.piece.pieceId !== 'mossyThatchRoof' &&
              e.piece.pieceId !== 'scallopedSlateRoof' &&
              e.piece.pieceId !== 'conicalTurretRoof' &&
              !(e.piece.pieceId === 'cottageGable' && (e.piece.customDimensions?.length ?? 0.52) > 0.65)
            ) {
              continue;
            }
            const [rx, , rz] = e.piece.worldPos;
            const d = Math.hypot(rawX - rx, rawZ - rz);
            if (d < bestDist) {
              bestDist = d;
              const anchor: NonNullable<PlayerBuiltPiece['roofAttachAnchor']> = {
                side: 1,
                uLength: 0,
                vSlope: 0.45,
              };
              const pose = this.computeRoofAttachmentWorldPose(e, pieceId, anchor, this.rotationDeg);
              x = pose.x;
              y = pose.y;
              z = pose.z;
              rotDeg = pose.rotationDeg;
              attachedToRoofId = e.piece.id;
              roofAttachAnchor = anchor;
              roofDropDepth = pose.roofDropDepth;
              if (def.allowedMaterials.includes(e.piece.material)) {
                inheritedMaterial = e.piece.material;
              }
              snappedLabel = 'Merged into roof slope';
            }
          }
        } else if (pieceId === 'stoneChimney') {
          let bestDist = 2.8;
          for (const e of allEntries) {
            const eDef = COTTAGE_PIECE_BY_ID[e.piece.pieceId];
            if (!eDef || (!eDef.isRoof && eDef.snapKind !== 'wall')) continue;
            const [rx, ry, rz] = e.piece.worldPos;
            const d = Math.hypot(rawX - rx, rawZ - rz);
            if (d < bestDist) {
              bestDist = d;
              x = rawX;
              z = rawZ;
              y = eDef.isRoof ? ry + 0.12 : ry + getWallTopHeight(e) - 0.8;
              roofDropDepth = 0.75;
              snappedLabel = 'Anchored to cottage roofline';
            }
          }
        } else {
          // Standard thatch / scalloped slate roof / gable snaps onto highest wall story OR main roof eave!
          let bestDist = 2.6;
          let snappedGableOrRoof = false;
          for (const e of allEntries) {
            if (e.piece.pieceId === 'cottageFoundation') {
              const [fx, fy, fz] = e.piece.worldPos;
              const d = Math.hypot(rawX - fx, rawZ - fz);
              if (d < bestDist) {
                bestDist = d;
                x = fx;
                z = fz;
                const highestWall = findHighestWallTopNear(fx, fz, 3.4);
                y = (highestWall !== null ? highestWall - 0.04 : fy + 0.34 + 2.1) + elevOffset;
                rotDeg = (e.piece.rotationDeg + this.rotationDeg) % 360;
                snappedLabel = highestWall !== null ? 'Snapped to top roofline' : 'Snapped to cottage eaves';
                snappedGableOrRoof = true;
              }
            } else {
              const eDef = COTTAGE_PIECE_BY_ID[e.piece.pieceId];
              if (eDef && eDef.snapKind === 'wall') {
                const [wx, wy, wz] = e.piece.worldPos;
                const d = Math.hypot(rawX - wx, rawZ - wz);
                if (d < bestDist) {
                  bestDist = d;
                  x = wx;
                  z = wz;
                  if (pieceId === 'cottageGable') {
                    rotDeg = e.piece.rotationDeg;
                  }
                  const highestAtWall = findHighestWallTopNear(wx, wz, 2.2);
                  y = (highestAtWall !== null ? highestAtWall - 0.04 : wy + getWallTopHeight(e) - 0.04) + elevOffset;
                  snappedLabel = 'Snapped onto top wall';
                  snappedGableOrRoof = true;
                }
              }
            }
          }

          // For cottageGable, also allow snapping straight onto a main roof's side eave if no wall was right under the cursor!
          if (pieceId === 'cottageGable' && !snappedGableOrRoof) {
            let bestEaveDist = 3.0;
            for (const e of allEntries) {
              if (e.piece.pieceId !== 'mossyThatchRoof' && e.piece.pieceId !== 'scallopedSlateRoof') continue;
              const rDims = this.getRoofDims(e.piece);
              const [rx, ry, rz] = e.piece.worldPos;
              const rYaw = (e.piece.rotationDeg * Math.PI) / 180;
              const rCos = Math.cos(rYaw);
              const rSin = Math.sin(rYaw);
              const relX = rawX - rx;
              const relZ = rawZ - rz;
              const lx = relX * rCos - relZ * rSin;
              const lz = relX * rSin + relZ * rCos;

              // Nearest point on either side eave (±rDims.width/2 along X) or gable end (±rDims.length/2 along Z)
              const sideX = lx >= 0 ? 1 : -1;
              const clampedZ = THREE.MathUtils.clamp(lz, -rDims.length * 0.45, rDims.length * 0.45);
              const eaveLX = sideX * (rDims.width * 0.5);
              const exW = rx + eaveLX * rCos + clampedZ * rSin;
              const ezW = rz - eaveLX * rSin + clampedZ * rCos;
              const dSide = Math.hypot(rawX - exW, rawZ - ezW);
              if (dSide < bestEaveDist) {
                bestEaveDist = dSide;
                x = exW;
                z = ezW;
                y = ry + elevOffset;
                rotDeg = (e.piece.rotationDeg + (sideX > 0 ? 90 : 270)) % 360;
                snappedLabel = 'Snapped to roof eave';
                snappedGableOrRoof = true;
              }
            }
          }

          // Auto-connect cross-gable wing backward to meet & splice into the nearest main roof!
          if (pieceId === 'cottageGable') {
            const autoFit = this.computeCrossGableAutoConnect(x, y, z, rotDeg, 2.04);
            if (autoFit) {
              y = autoFit.y + elevOffset;
              customDimensions = {
                width: 2.04,
                length: autoFit.length,
                height: autoFit.height,
              };
              roofWingMaterial = autoFit.roofWingMaterial;
              snappedLabel = autoFit.label;
            }
          }
        }
      } else if (def.snapKind === 'porch') {
        // Porch shelter & flagstone steps snap neatly in front of arched/Hobbit doors or plinths!
        let bestDist = 2.6;
        for (const e of allEntries) {
          const eDef = COTTAGE_PIECE_BY_ID[e.piece.pieceId];
          if (!eDef || (!eDef.isDoor && e.piece.pieceId !== 'cottageFoundation')) continue;
          const [dx, dy, dz] = e.piece.worldPos;
          const dYaw = (e.piece.rotationDeg * Math.PI) / 180;
          const forwardOffset = pieceId === 'timberPorchShelter' ? 0.96 : 1.15;
          const cx = dx + Math.sin(dYaw) * forwardOffset;
          const cz = dz + Math.cos(dYaw) * forwardOffset;
          const dist = Math.hypot(rawX - cx, rawZ - cz);
          if (dist < bestDist) {
            bestDist = dist;
            x = cx;
            z = cz;
            y = pieceId === 'stonePorchSteps' ? this.cb.sampleGroundY(cx, cz) : dy - (eDef.isDoor ? 0.34 : 0);
            rotDeg = e.piece.rotationDeg;
            snappedLabel = eDef.isDoor ? 'Aligned with cottage doorway' : 'Aligned with cottage plinth';
          }
        }
      } else if (def.snapKind === 'wallAccent') {
        // Flower box, climbing ivy, wall lantern hug the nearest wall surface!
        let bestDist = 2.4;
        const targetList = hitEntry ? [hitEntry, ...allEntries] : allEntries;
        for (const e of targetList) {
          const eDef = COTTAGE_PIECE_BY_ID[e.piece.pieceId];
          if (!eDef || (eDef.snapKind !== 'wall' && eDef.snapKind !== 'turret')) continue;
          const [wx, wy, wz] = e.piece.worldPos;
          const d = Math.hypot(rawX - wx, rawZ - wz);
          if (d < bestDist) {
            bestDist = d;
            const wYaw = (e.piece.rotationDeg * Math.PI) / 180;
            const cos = Math.cos(wYaw);
            const sin = Math.sin(wYaw);
            // Determine which side of the wall the aim point is on
            const relX = rawX - wx;
            const relZ = rawZ - wz;
            const localZ = relX * sin + relZ * cos;
            const side = localZ >= 0 ? 1 : -1;
            const offset = eDef.snapKind === 'turret' ? 1.16 : 0.25;
            x = wx + sin * offset * side;
            z = wz + cos * offset * side;
            const hOffset =
              pieceId === 'windowFlowerBox'
                ? 0.92
                : pieceId === 'cottageLantern'
                ? 1.52
                : 0.24;
            y = wy + hOffset;
            rotDeg = side >= 0 ? e.piece.rotationDeg : (e.piece.rotationDeg + 180) % 360;
            snappedLabel = 'Mounted to cottage wall';
            break;
          }
        }
      } else if (def.snapKind === 'fence') {
        // Post-to-post snapping for organically imperfect white picket fences & garden gates!
        const myHalf = def.footprint[0] * 0.5;
        let bestDist = 1.9;
        for (const e of allEntries) {
          const eDef = COTTAGE_PIECE_BY_ID[e.piece.pieceId];
          if (!eDef || eDef.snapKind !== 'fence') continue;
          const [fx, _fy, fz] = e.piece.worldPos;
          const fHalf = eDef.footprint[0] * 0.5;
          const fYaw = (e.piece.rotationDeg * Math.PI) / 180;
          const cos = Math.cos(fYaw);
          const sin = Math.sin(fYaw);
          // End posts of existing fence in world space
          const posts: [number, number, number][] = [
            [fx + fHalf * cos, fz - fHalf * sin, 1],
            [fx - fHalf * cos, fz + fHalf * sin, -1],
          ];
          for (const [px, pz, endSign] of posts) {
            // Try continuing straight OR turning at user rotationDeg
            const userYaw = (this.rotationDeg * Math.PI) / 180;
            const straightX = px + endSign * myHalf * cos;
            const straightZ = pz - endSign * myHalf * sin;
            const dStraight = Math.hypot(rawX - straightX, rawZ - straightZ);
            if (dStraight < bestDist) {
              bestDist = dStraight;
              x = straightX;
              z = straightZ;
              y = this.cb.sampleGroundY(x, z);
              rotDeg = e.piece.rotationDeg;
              snappedLabel = 'Snapped to fence post';
            }

            // Corner turn using current user rotation
            const turnX = px + Math.cos(userYaw) * myHalf;
            const turnZ = pz - Math.sin(userYaw) * myHalf;
            const dTurn = Math.hypot(rawX - turnX, rawZ - turnZ);
            if (dTurn < bestDist) {
              bestDist = dTurn;
              x = turnX;
              z = turnZ;
              y = this.cb.sampleGroundY(x, z);
              rotDeg = this.rotationDeg;
              snappedLabel = 'Snapped fence corner';
            }
          }
        }
      } else if (def.snapKind === 'interior') {
        // Rest cleanly on top of any cottage floor plinth underneath
        const floorY = this.sampleSurfaceY(rawX, rawZ, rawY + 0.5);
        if (floorY !== null) {
          y = floorY;
          snappedLabel = 'Resting on cottage floor';
        }
      }
    } else if (def.snapKind === 'interior') {
      const floorY = this.sampleSurfaceY(rawX, rawZ, rawY + 0.5);
      if (floorY !== null) {
        y = floorY;
      }
    }

    // Compute organic hillside slope for picket fences & garden gates
    if (def.snapKind === 'fence') {
      const yawRad = (rotDeg * Math.PI) / 180;
      const halfW = def.footprint[0] * 0.5;
      const leftX = x - Math.cos(yawRad) * halfW;
      const leftZ = z + Math.sin(yawRad) * halfW;
      const rightX = x + Math.cos(yawRad) * halfW;
      const rightZ = z - Math.sin(yawRad) * halfW;
      const yL = this.cb.sampleGroundY(leftX, leftZ);
      const yR = this.cb.sampleGroundY(rightX, rightZ);
      y = (yL + yR) * 0.5;
      slopeRad = THREE.MathUtils.clamp(Math.atan2(yR - yL, Math.max(0.5, def.footprint[0])), -0.36, 0.36);
    }

    // Apply pasted piece custom dimensions & accents if holding a copied piece
    if (this.activeCustomDimensions && !customDimensions) {
      customDimensions = { ...this.activeCustomDimensions };
    }
    if (this.activeRoofWingMaterial && !roofWingMaterial) {
      roofWingMaterial = this.activeRoofWingMaterial;
    }

    let depthOffset: number | undefined;
    let flipElement: boolean | undefined;
    let beamThickness: number | undefined;
    if (def.snapKind === 'wallElement') {
      depthOffset = this.previewDepthOffset;
      flipElement = this.previewFlipElement;
      beamThickness = this.previewBeamThickness;
      const elemH = customDimensions?.height ?? def.footprint[1];
      if (_hitNormal && Math.hypot(_hitNormal.x, _hitNormal.z) > 0.2) {
        const horizLen = Math.hypot(_hitNormal.x, _hitNormal.z);
        const nx = _hitNormal.x / horizLen;
        const nz = _hitNormal.z / horizLen;
        let outDeg = (Math.atan2(nx, nz) * 180) / Math.PI;
        if (useSnap) {
          const nearest90 = Math.round(outDeg / 90) * 90;
          if (Math.abs(outDeg - nearest90) < 12) outDeg = nearest90;
        }
        rotDeg = ((outDeg % 360) + 360) % 360;
        x = rawX + nx * 0.014;
        z = rawZ + nz * 0.014;
        y = rawY - elemH * 0.5;
        if (useSnap) {
          y = Math.round(y * 10) / 10;
        }
        snappedLabel = 'Attached flush to wall surface (Shift: free · Flip: mirror ±45°)';
      } else if (_hitNormal && _hitNormal.y > 0.7 && pieceId === 'roofRidgeFinial') {
        x = rawX;
        y = rawY;
        z = rawZ;
        snappedLabel = 'Mounted onto roof ridge';
      } else {
        x = rawX;
        y = rawY;
        z = rawZ;
        snappedLabel = 'Aim at any Tavern or Cottage wall to mount flush';
      }
    }

    return {
      x,
      y,
      z,
      rotationDeg: rotDeg,
      slopeRad,
      snappedLabel,
      isUpperStory: isUpperStory || undefined,
      attachedToRoofId,
      attachedToTurretId,
      roofAttachAnchor,
      inheritedMaterial,
      customDimensions,
      roofWingMaterial,
      roofDropDepth,
      hasFlowerBox: this.activeHasFlowerBox,
      depthOffset,
      flipElement,
      beamThickness,
    };
  }

  /**
   * Executes primary click in Build Mode (Copy Pick, Remove, or Place).
   */
  public handlePrimaryClick(): boolean {
    if (!this.active) return false;

    if (this.copyMode) {
      if (!this.hoveredCopyId) return false;
      const entry = this.entries.get(this.hoveredCopyId);
      if (entry && this.copyEntryToClipboard(entry)) {
        this.pasteFromClipboard(false);
        return true;
      }
      return false;
    }

    if (this.navigateMode) {
      const hit = this.lastCamera
        ? this.pickTargetAtRay(
            this.hasPointerAim ? this.lastNdcX : 0,
            this.hasPointerAim ? this.lastNdcY : -0.05,
            this.lastCamera
          )
        : null;
      if (hit && hit.kind === 'external') {
        const target = this.externalTargets.get(hit.id);
        if (target) {
          this.selectExternalArchTarget(hit.id, false);
          AudioEngine.playSound('sparkle');
          this.cb.onToast?.(`${target.buildingName} · ${target.partLabel} selected — press Paint [P]`);
          return true;
        }
      }
      const targetId = hit && hit.kind === 'piece' ? hit.id : null;
      if (targetId && this.entries.has(targetId)) {
        this.selectPieceForPainting(targetId, false);
        const entry = this.entries.get(targetId)!;
        const label = COTTAGE_PIECE_BY_ID[entry.piece.pieceId]?.label ?? 'Piece';
        const cluster = this.clusters.find((c) => c.pieceIds.includes(targetId));
        AudioEngine.playSound('sparkle');
        this.cb.onToast?.(`${cluster?.name ?? 'Building'} · ${label} selected — press Brush [P] to paint`);
        return true;
      }
      return false;
    }

    if (this.paintMode) {
      const hit = this.lastCamera
        ? this.pickTargetAtRay(
            this.hasPointerAim ? this.lastNdcX : 0,
            this.hasPointerAim ? this.lastNdcY : -0.05,
            this.lastCamera
          )
        : null;
      if (hit && hit.kind === 'external') {
        const target = this.externalTargets.get(hit.id);
        if (target) {
          this.pushUndo({
            type: 'paintExternals',
            items: [
              {
                id: target.id,
                material: target.material,
                surfaceTreatment: target.surfaceTreatment
                  ? { ...target.surfaceTreatment }
                  : undefined,
              },
            ],
          });
          this.applyExternalMaterialAndTreatment(
            target,
            this.selectedMaterial,
            this.activeSurfaceTreatment,
            true
          );
          this.selectExternalArchTarget(hit.id, false);
          AudioEngine.playSound('chime');
          this.cb.onToast?.(
            `Painted ${target.buildingName} · ${target.partLabel} with ${this.selectedMaterial}`
          );
          this.emitHud();
          return true;
        }
      }
      const targetId = hit && hit.kind === 'piece' ? hit.id : null;
      if (targetId && this.entries.has(targetId)) {
        // Fluid 1-click painting in Paint Mode: paint the clicked piece immediately and keep it selected for live slider tweaks
        const entry = this.entries.get(targetId)!;
        this.pushUndo({
          type: 'paintPieces',
          items: [
            {
              id: entry.piece.id,
              material: entry.piece.material,
              surfaceTreatment: entry.piece.surfaceTreatment
                ? { ...entry.piece.surfaceTreatment }
                : undefined,
            },
          ],
        });
        entry.piece.material = this.selectedMaterial;
        entry.piece.surfaceTreatment = { ...this.activeSurfaceTreatment };
        this.rebuildPieceEntry(targetId);
        this.rebuildStaticBatch();
        this.saveAll();
        this.selectPieceForPainting(targetId, false);
        AudioEngine.playSound('chime');
        const label = COTTAGE_PIECE_BY_ID[entry.piece.pieceId]?.label ?? 'piece';
        const cluster = this.clusters.find((c) => c.pieceIds.includes(targetId));
        this.cb.onToast?.(`Painted ${cluster?.name ? `${cluster.name} · ` : ''}${label} with ${this.selectedMaterial}`);
        this.emitHud();
        return true;
      }
      return false;
    }

    if (this.removeMode) {
      if (!this.hoveredRemoveId) return false;
      const removed = this.removePieceInternal(this.hoveredRemoveId, true, true);
      if (removed) {
        AudioEngine.playSound('step');
        this.hoveredRemoveId = null;
        this.removeOutline.visible = false;
        this.emitHud();
        return true;
      }
      return false;
    }

    if (this.resizeMode || this.moveMode || this.hoveredHandleKind || this.hoveredMoveHandle) {
      return false;
    }

    const def = COTTAGE_PIECE_BY_ID[this.selectedPieceId];
    if (!def) return false;

    if (!this.ghostTransform.valid) {
      if (this.ghostTransform.reason) {
        this.cb.onToast?.(this.ghostTransform.reason);
      }
      AudioEngine.playSound('hurt');
      return false;
    }

    if (this.config.economyMode === 'gatherResources') {
      const ok = this.cb.spendResources(def.costs);
      if (!ok) {
        this.cb.onToast?.('Gather more woodland materials to build this piece.');
        return false;
      }
    }

    const placedMaterial = this.ghostTransform.inheritedMaterial ?? this.selectedMaterial;

    const piece: PlayerBuiltPiece = {
      id: `pb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      pieceId: this.selectedPieceId,
      material: placedMaterial,
      stylePackId: this.stylePackId,
      worldPos: [
        Number(this.ghostTransform.x.toFixed(3)),
        Number(this.ghostTransform.y.toFixed(3)),
        Number(this.ghostTransform.z.toFixed(3)),
      ],
      rotationDeg: Math.round(this.ghostTransform.rotationDeg),
      scale: 1,
      variantSeed: this.variantSeed,
      hasFlowerBox: this.ghostTransform.hasFlowerBox ?? this.activeHasFlowerBox,
      slopeRad: this.ghostTransform.slopeRad
        ? Number(this.ghostTransform.slopeRad.toFixed(4))
        : undefined,
      customDimensions: this.ghostTransform.customDimensions
        ? { ...this.ghostTransform.customDimensions }
        : this.activeCustomDimensions
        ? { ...this.activeCustomDimensions }
        : undefined,
      roofWingMaterial: this.ghostTransform.roofWingMaterial ?? this.activeRoofWingMaterial,
      roofDropDepth: this.ghostTransform.roofDropDepth,
      depthOffset:
        def.category === 'elements'
          ? this.ghostTransform.depthOffset ?? this.previewDepthOffset
          : undefined,
      flipElement:
        def.category === 'elements'
          ? this.ghostTransform.flipElement ?? this.previewFlipElement
          : undefined,
      beamThickness:
        def.category === 'elements'
          ? this.ghostTransform.beamThickness ?? this.previewBeamThickness
          : undefined,
      isUpperStory: this.ghostTransform.isUpperStory || undefined,
      attachedToRoofId: this.ghostTransform.attachedToRoofId,
      attachedToTurretId: this.ghostTransform.attachedToTurretId,
      roofAttachAnchor: this.ghostTransform.roofAttachAnchor,
      surfaceTreatment: { ...this.activeSurfaceTreatment },
      placedAt: Date.now(),
    };

    this.spawnPieceEntry(piece, true);
    this.undoStack.push({ type: 'place', piece });
    if (this.undoStack.length > 40) this.undoStack.shift();

    // Auto-select newly placed resizable roofs, cross-gables, turrets, and elements so 3D drag handles appear immediately!
    if (this.isResizableRoof(piece.pieceId)) {
      this.selectedRoofId = piece.id;
      this.updateResizeHandles();
    }

    this.variantSeed = (this.variantSeed % 12) + 1;
    this.ensureGhostMesh(true);

    this.spawnDustBurst(piece.worldPos[0], piece.worldPos[1] + 0.25, piece.worldPos[2], 7);
    AudioEngine.playSound(def.isRoof ? 'whoosh' : 'chime');

    this.saveAll();
    this.recomputeClusters(true);
    this.emitHud();
    return true;
  }

  private spawnPieceEntry(piece: PlayerBuiltPiece, animateIn: boolean): void {
    const def = COTTAGE_PIECE_BY_ID[piece.pieceId];
    if (!def) return;

    const mesh = buildCottagePieceMesh(piece);
    mesh.position.set(piece.worldPos[0], piece.worldPos[1], piece.worldPos[2]);
    mesh.rotation.y = (piece.rotationDeg * Math.PI) / 180;
    if (animateIn) {
      mesh.scale.setScalar(0.86 * (piece.scale || 1));
    }

    const glowMeshes: THREE.Mesh[] = [];
    const lanternLocalOffsets: THREE.Vector3[] = [];
    const bakedLanterns = mesh.userData.bakedLanternOffsets as THREE.Vector3[] | undefined;
    if (bakedLanterns && bakedLanterns.length > 0) {
      for (let i = 0; i < bakedLanterns.length; i++) {
        lanternLocalOffsets.push(bakedLanterns[i].clone());
      }
    }
    const swayNodes: THREE.Object3D[] = [];
    mesh.traverse((child) => {
      if (child.userData?.cottageGlowMesh && (child as THREE.Mesh).isMesh) {
        glowMeshes.push(child as THREE.Mesh);
      }
      if (!bakedLanterns && child.userData?.isLanternSource) {
        const lPos = new THREE.Vector3();
        let cur: THREE.Object3D | null = child;
        while (cur && cur !== mesh) {
          lPos.add(cur.position);
          cur = cur.parent;
        }
        lanternLocalOffsets.push(lPos);
      }
      if (child.userData?.breezeSway) {
        swayNodes.push(child);
      }
    });
    const hearthFireGroup = (mesh.userData.hearthFireGroup as THREE.Group | undefined) ?? null;
    const spinningWaterwheel = (mesh.userData.spinningWaterwheel as THREE.Object3D | undefined) ?? null;
    const bellowsPivot = (mesh.userData.bellowsPivot as THREE.Object3D | undefined) ?? null;
    const fountainStream = (mesh.userData.fountainStream as THREE.Object3D | undefined) ?? null;

    let chimneyWorldPos: THREE.Vector3 | null = null;
    if (def.hasChimneySmoke || typeof mesh.userData.chimneyTopLocalY === 'number') {
      const topY = (mesh.userData.chimneyTopLocalY as number | undefined) ?? def.footprint[1] + 0.15;
      chimneyWorldPos = new THREE.Vector3(
        piece.worldPos[0],
        piece.worldPos[1] + topY * (piece.scale || 1),
        piece.worldPos[2]
      );
    }

    // Invisible proxy box for snappy raycasting (respecting customDimensions for resized roofs & cross-gables!)
    const dims = piece.customDimensions;
    const fw = dims ? dims.width + 0.35 : def.footprint[0];
    const fh = dims ? dims.height + 0.15 : def.footprint[1];
    const fd = dims ? dims.length + 0.25 : def.footprint[2];
    const proxyGeo = new THREE.BoxGeometry(
      Math.max(0.55, fw),
      Math.max(0.45, fh),
      Math.max(0.45, fd)
    );
    const proxy = new THREE.Mesh(proxyGeo, this.sharedProxyMat);
    let pxOff = 0;
    let pzOff = 0;
    if (piece.pieceId === 'cottageGable' && dims && dims.length > 0.68) {
      const localMidZ = (0.2 - dims.length) * 0.5;
      const yRad = (piece.rotationDeg * Math.PI) / 180;
      pxOff = localMidZ * Math.sin(yRad);
      pzOff = localMidZ * Math.cos(yRad);
    }
    proxy.position.set(
      piece.worldPos[0] + pxOff,
      piece.worldPos[1] + Math.max(0.25, fh * 0.5),
      piece.worldPos[2] + pzOff
    );
    proxy.rotation.y = (piece.rotationDeg * Math.PI) / 180;
    proxy.matrixAutoUpdate = false;
    proxy.updateMatrix();
    proxy.userData.playerBuiltPieceId = piece.id;

    this.piecesGroup.add(mesh);
    this.proxyGroup.add(proxy);
    this.proxyMeshes.push(proxy);

    this.entries.set(piece.id, {
      piece,
      mesh,
      proxy,
      baseY: piece.worldPos[1],
      settleT: animateIn ? 0 : 1,
      roofFade: 0,
      glowMeshes,
      lanternLocalOffsets,
      hearthFireGroup,
      spinningWaterwheel,
      bellowsPivot,
      fountainStream,
      swayNodes,
      chimneyWorldPos,
    });
    this.indexCachesDirty = true;
    this.staticBatchDirty = true;
  }

  private removePieceInternal(id: string, refund: boolean, pushUndo: boolean): boolean {
    const entry = this.entries.get(id);
    if (!entry) return false;

    const def = COTTAGE_PIECE_BY_ID[entry.piece.pieceId];
    this.spawnDustBurst(entry.piece.worldPos[0], entry.piece.worldPos[1] + 0.35, entry.piece.worldPos[2], 6);

    this.piecesGroup.remove(entry.mesh);
    this.proxyGroup.remove(entry.proxy);
    const idx = this.proxyMeshes.indexOf(entry.proxy);
    if (idx >= 0) this.proxyMeshes.splice(idx, 1);

    disposeObject3D(entry.mesh);
    entry.proxy.geometry.dispose();
    this.entries.delete(id);
    this.openedDoors.delete(id);
    if (this.selectedRoofId === id) {
      this.selectedRoofId = null;
      this.resizeHandlesGroup.visible = false;
    }
    if (this.selectedMoveId === id) {
      this.selectedMoveId = null;
      this.moveGizmoGroup.visible = false;
    }
    this.indexCachesDirty = true;
    this.staticBatchDirty = true;

    if (refund && this.config.economyMode === 'gatherResources' && def) {
      this.cb.refundResources(def.costs);
    }
    if (pushUndo) {
      this.undoStack.push({ type: 'remove', piece: entry.piece });
      if (this.undoStack.length > 40) this.undoStack.shift();
    }

    this.saveAll();
    this.recomputeClusters(false);
    return true;
  }

  private ensureGhostMesh(forceRebuild = false): void {
    const dimsKey = this.ghostTransform.customDimensions
      ? `${this.ghostTransform.customDimensions.width}:${this.ghostTransform.customDimensions.length}:${this.ghostTransform.customDimensions.height}`
      : '';
    const elemKey =
      COTTAGE_PIECE_BY_ID[this.selectedPieceId]?.category === 'elements'
        ? `:${this.previewDepthOffset}:${this.previewFlipElement ? 1 : 0}:${this.previewBeamThickness}`
        : '';
    const sig = `${this.selectedPieceId}:${this.selectedMaterial}:${this.variantSeed}:${Math.round(
      this.ghostTransform.slopeRad * 20
    )}:${this.ghostTransform.isUpperStory ? 1 : 0}:${dimsKey}:${this.ghostTransform.roofDropDepth ?? 0}:${
      this.ghostTransform.roofWingMaterial ?? ''
    }${elemKey}`;
    if (!forceRebuild && this.ghostGroup && this.ghostSignature === sig) {
      return;
    }
    if (this.ghostGroup) {
      this.rootGroup.remove(this.ghostGroup);
      disposeObject3D(this.ghostGroup);
      this.ghostGroup = null;
    }
    const isElem = COTTAGE_PIECE_BY_ID[this.selectedPieceId]?.category === 'elements';
    const previewPiece: PlayerBuiltPiece = {
      id: '__ghost__',
      pieceId: this.selectedPieceId,
      material: this.ghostTransform.inheritedMaterial ?? this.selectedMaterial,
      stylePackId: this.stylePackId,
      worldPos: [0, 0, 0],
      rotationDeg: 0,
      scale: 1,
      variantSeed: this.variantSeed,
      hasFlowerBox: this.ghostTransform.hasFlowerBox ?? this.activeHasFlowerBox,
      slopeRad: this.ghostTransform.slopeRad,
      customDimensions: this.ghostTransform.customDimensions ?? this.activeCustomDimensions,
      roofWingMaterial: this.ghostTransform.roofWingMaterial ?? this.activeRoofWingMaterial,
      roofDropDepth: this.ghostTransform.roofDropDepth,
      depthOffset: isElem ? this.previewDepthOffset : undefined,
      flipElement: isElem ? this.previewFlipElement : undefined,
      beamThickness: isElem ? this.previewBeamThickness : undefined,
      isUpperStory: this.ghostTransform.isUpperStory,
      attachedToRoofId: this.ghostTransform.attachedToRoofId,
      placedAt: 0,
    };
    const grp = buildCottagePieceMesh(previewPiece);
    grp.traverse((child) => {
      const m = child as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = false;
        m.receiveShadow = false;
        m.material = this.ghostMatValid;
      }
    });
    grp.visible = this.active && !this.navigateMode && !this.removeMode && !this.copyMode && !this.resizeMode && !this.moveMode && !this.activeSurfaceBrush;
    this.ghostGroup = grp;
    this.ghostSignature = sig;
    this.rootGroup.add(grp);
  }

  /**
   * Connected-component solver recognizing cottages, roof groups, and yard completion.
   */
  private recomputeClusters(celebrateNew: boolean): void {
    const structuralEntries: PlacedEntry[] = [];
    const yardEntries: PlacedEntry[] = [];

    this.entries.forEach((e) => {
      const def = COTTAGE_PIECE_BY_ID[e.piece.pieceId];
      if (!def) return;
      const pid = e.piece.pieceId;
      if (
        def.isFloor ||
        def.isPerimeter ||
        def.isRoof ||
        def.hasChimneySmoke ||
        def.snapKind === 'porch' ||
        pid.startsWith('sign') ||
        pid.includes('Counter') ||
        pid.includes('Forge') ||
        pid.includes('Oven') ||
        pid.includes('Rack') ||
        pid.includes('Stall')
      ) {
        structuralEntries.push(e);
      } else if (def.category === 'yard') {
        yardEntries.push(e);
      }
    });

    const visited = new Set<string>();
    const nextClusters: PlayerCottageCluster[] = [];

    for (let i = 0; i < structuralEntries.length; i++) {
      const seed = structuralEntries[i];
      if (visited.has(seed.piece.id)) continue;

      const queue: PlacedEntry[] = [seed];
      const component: PlacedEntry[] = [];
      visited.add(seed.piece.id);

      while (queue.length > 0) {
        const cur = queue.shift()!;
        component.push(cur);
        const [cx, , cz] = cur.piece.worldPos;
        const curScale = Math.max(0.5, cur.piece.scale || 1);
        for (const other of structuralEntries) {
          if (visited.has(other.piece.id)) continue;
          const [ox, , oz] = other.piece.worldPos;
          const otherScale = Math.max(0.5, other.piece.scale || 1);
          const linkRadius = Math.max(5.2, (curScale + otherScale) * 2.35);
          if (Math.hypot(cx - ox, cz - oz) <= linkRadius) {
            visited.add(other.piece.id);
            queue.push(other);
          }
        }
      }

      if (component.length === 0) continue;

      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      let wallMinX = Infinity;
      let wallMaxX = -Infinity;
      let wallMinZ = Infinity;
      let wallMaxZ = -Infinity;
      let floorY = Infinity;
      let minRoofBaseY = Infinity;
      let maxWallTopY = -Infinity;
      let roofCount = 0;
      let doorCount = 0;
      let structureCount = 0;
      let maxPieceScale = 1;
      const pieceIds: string[] = [];
      const roofPieceIds: string[] = [];
      const chimneyAnchors: [number, number, number][] = [];
      let doorPos: [number, number, number] | undefined;

      // Detect prominent village landmark or shop type within component
      let shopName: string | null = null;

      for (const e of component) {
        const def = COTTAGE_PIECE_BY_ID[e.piece.pieceId];
        if (!def) continue;
        const [wx, wy, wz] = e.piece.worldPos;
        const s = Math.max(0.4, e.piece.scale || 1);
        if (s > maxPieceScale) maxPieceScale = s;
        const dims = e.piece.customDimensions;
        const halfW = Math.max(0.8 * s, (dims ? dims.width : def.footprint[0]) * 0.5 * s);
        const halfD = Math.max(0.8 * s, (dims ? dims.length : def.footprint[2]) * 0.5 * s);
        minX = Math.min(minX, wx - halfW);
        maxX = Math.max(maxX, wx + halfW);
        minZ = Math.min(minZ, wz - halfD);
        maxZ = Math.max(maxZ, wz + halfD);
        if (def.isFloor) {
          floorY = Math.min(floorY, wy + (def.walkableHeight ?? 0.365) * s);
          wallMinX = Math.min(wallMinX, wx - 1.0 * s);
          wallMaxX = Math.max(wallMaxX, wx + 1.0 * s);
          wallMinZ = Math.min(wallMinZ, wz - 1.0 * s);
          wallMaxZ = Math.max(wallMaxZ, wz + 1.0 * s);
        }
        if (def.isPerimeter) {
          const rotRad = (e.piece.rotationDeg * Math.PI) / 180;
          const absCos = Math.abs(Math.cos(rotRad));
          const absSin = Math.abs(Math.sin(rotRad));
          const spanX = (def.footprint[0] * absCos + def.footprint[2] * absSin) * 0.5 * s;
          const spanZ = (def.footprint[0] * absSin + def.footprint[2] * absCos) * 0.5 * s;
          wallMinX = Math.min(wallMinX, wx - spanX);
          wallMaxX = Math.max(wallMaxX, wx + spanX);
          wallMinZ = Math.min(wallMinZ, wz - spanZ);
          wallMaxZ = Math.max(wallMaxZ, wz + spanZ);
          maxWallTopY = Math.max(maxWallTopY, wy + def.footprint[1] * s);
        }
        if (def.isRoof || e.piece.attachedToRoofId) {
          if (def.isRoof) {
            roofCount++;
            minRoofBaseY = Math.min(minRoofBaseY, wy);
          }
          roofPieceIds.push(e.piece.id);
        }
        if (def.isDoor) {
          doorCount++;
          const yaw = (e.piece.rotationDeg * Math.PI) / 180;
          const frontOut = Math.max(2.1, 2.35 * s);
          doorPos = [wx + Math.sin(yaw) * frontOut, wy, wz + Math.cos(yaw) * frontOut];
        }
        if (def.isFloor || def.isPerimeter) structureCount++;
        if (e.chimneyWorldPos) {
          chimneyAnchors.push([e.chimneyWorldPos.x, e.chimneyWorldPos.y, e.chimneyWorldPos.z]);
        }
        pieceIds.push(e.piece.id);

        const pid = e.piece.pieceId;
        if (pid === 'signTavern' || pid === 'tavernBarCounter') shopName = 'Hanklin Lantern Tavern';
        else if (pid === 'signBlacksmith' || pid === 'blacksmithForge' || pid === 'blacksmithPlatform') shopName = 'Ironhearth Blacksmith Forge';
        else if (pid === 'signBakery' || pid === 'bakeryBrickOven' || pid === 'bakeryDisplayRack') shopName = 'Hanklin Hearth Bakery';
        else if (pid === 'signBank' || pid === 'bankTellerCounter') shopName = 'Hanklin Merchant Bank';
        else if (pid === 'signMercantile' || pid === 'mercantileCounter') shopName = 'Hanklin General Mercantile';
        else if (pid === 'signApothecary' || pid === 'apothecaryPotionShelf' || pid === 'hangingHerbBundles') shopName = 'Silverleaf Apothecary & Herbs';
        else if (pid === 'signGreengrocer' || pid === 'greengrocerProduceStall') shopName = 'Hanklin Produce & Orchard';
        else if (pid === 'signButcher' || pid === 'butcherCounterBlock') shopName = 'Cloverfield Butcher Shop';
        else if (pid === 'watermillWheel') shopName = 'Hanklin Old Watermill';
        else if (pid === 'grainSilo') shopName = 'Hanklin Grain Storehouse';
        else if (pid === 'lumberSawmillYard') shopName = 'Whispering Woods Sawmill';
      }

      const centerX = (minX + maxX) * 0.5;
      const centerZ = (minZ + maxZ) * 0.5;
      if (!Number.isFinite(floorY)) {
        floorY = this.cb.sampleGroundY(centerX, centerZ);
      }
      const ceilingY = Math.max(
        floorY + 1.85 * maxPieceScale,
        Number.isFinite(minRoofBaseY)
          ? minRoofBaseY + 0.15
          : maxWallTopY > -Infinity
          ? maxWallTopY
          : floorY + 2.15 * maxPieceScale
      );
      const interiorMinX = Number.isFinite(wallMinX) ? wallMinX : minX;
      const interiorMaxX = Number.isFinite(wallMaxX) ? wallMaxX : maxX;
      const interiorMinZ = Number.isFinite(wallMinZ) ? wallMinZ : minZ;
      const interiorMaxZ = Number.isFinite(wallMaxZ) ? wallMaxZ : maxZ;

      // Coordinate proximity fallback for known Hanklin Village 2× buildings
      if (!shopName) {
        if (Math.hypot(centerX - (-42.0), centerZ - 76.5) <= 11.0) shopName = 'Hanklin Lantern Tavern';
        else if (Math.hypot(centerX - (-12.5), centerZ - 44.0) <= 10.0) shopName = 'Ironhearth Blacksmith Forge';
        else if (Math.hypot(centerX - (-24.5), centerZ - 76.5) <= 11.0) shopName = 'Hanklin Hearth Bakery';
        else if (Math.hypot(centerX - 22.5, centerZ - 65.5) <= 11.0) shopName = 'Hanklin Merchant Bank';
        else if (Math.hypot(centerX - 7.5, centerZ - 69.5) <= 11.0) shopName = 'Hanklin General Mercantile';
        else if (Math.hypot(centerX - 0.5, centerZ - 39.5) <= 10.0) shopName = 'Silverleaf Apothecary & Herbs';
        else if (Math.hypot(centerX - (-28.0), centerZ - 46.5) <= 11.0) shopName = 'Hanklin Produce & Orchard';
        else if (Math.hypot(centerX - 36.5, centerZ - 69.5) <= 10.0) shopName = 'Cloverfield Butcher Shop';
        else if (Math.hypot(centerX - (-7.5), centerZ - 28.5) <= 10.0) shopName = 'Hanklin Old Watermill';
        else if (Math.hypot(centerX - (-44.0), centerZ - 46.5) <= 11.0) shopName = 'Whispering Woods Sawmill';
        else if (Math.hypot(centerX - (-20.5), centerZ - 16.5) <= 10.0) shopName = "Boatman's Hanklin Haven";
        else if (Math.hypot(centerX - 30, centerZ - 22) <= 10.0) shopName = 'Orchard Meadow Cottage';
        else if (Math.hypot(centerX - 34, centerZ - (-2)) <= 10.0) shopName = 'Pastoral Hill Cottage';
      }

      const hasYard = yardEntries.some((ye) => {
        const [yx, , yz] = ye.piece.worldPos;
        return Math.hypot(yx - centerX, yz - centerZ) <= 7.5 * maxPieceScale;
      });

      const isComplete = roofCount >= 1 && doorCount >= 1 && structureCount >= 3;

      // Stable cluster key based on rounded footprint center
      const clusterKey = `c_${Math.round(centerX * 0.5)}_${Math.round(centerZ * 0.5)}`;
      if (shopName) {
        this.cottageNames[clusterKey] = shopName;
      } else if (!this.cottageNames[clusterKey]) {
        const usedNames = new Set(Object.values(this.cottageNames));
        const pick =
          COTTAGE_WOODLAND_NAMES.find((n) => !usedNames.has(n)) ??
          COTTAGE_WOODLAND_NAMES[nextClusters.length % COTTAGE_WOODLAND_NAMES.length];
        this.cottageNames[clusterKey] = pick;
      }

      const cluster: PlayerCottageCluster = {
        id: clusterKey,
        name: this.cottageNames[clusterKey],
        centerX,
        centerZ,
        minX: interiorMinX,
        maxX: interiorMaxX,
        minZ: interiorMinZ,
        maxZ: interiorMaxZ,
        floorY,
        ceilingY,
        pieceIds,
        roofPieceIds,
        doorPos,
        chimneyAnchors,
        hasYard,
        isComplete,
      };
      nextClusters.push(cluster);
    }

    // Associate remaining pieces (signs, interior counters, furnishings, decor) with closest building cluster
    for (const e of this.entries.values()) {
      const pid = e.piece.id;
      let alreadyInCluster = false;
      for (const cl of nextClusters) {
        if (cl.pieceIds.includes(pid)) {
          alreadyInCluster = true;
          break;
        }
      }
      if (!alreadyInCluster) {
        const [wx, , wz] = e.piece.worldPos;
        for (const cl of nextClusters) {
          const pad = Math.max(2.8, Math.min(4.8, (cl.maxX - cl.minX) * 0.32));
          if (
            wx >= cl.minX - pad &&
            wx <= cl.maxX + pad &&
            wz >= cl.minZ - pad &&
            wz <= cl.maxZ + pad
          ) {
            cl.pieceIds.push(pid);
            break;
          }
        }
      }
    }

    this.clusters = nextClusters;
    this.syncResidents(celebrateNew);
  }

  private syncResidents(celebrateNew: boolean): void {
    const completed = this.clusters.filter((c) => c.isComplete);
    const activeIds = new Set(completed.map((c) => c.id));

    // Remove villagers whose cottage was dismantled
    for (const [cid, res] of Array.from(this.residents.entries())) {
      if (!activeIds.has(cid)) {
        this.residentsGroup.remove(res.root);
        disposeObject3D(res.root);
        this.residents.delete(cid);
      }
    }

    if (!this.config.livingVillagers) {
      this.clearResidents();
      return;
    }

    // Spawn a friendly Woodland Villager for each completed cottage (up to 6)
    completed.forEach((cluster, idx) => {
      if (this.residents.has(cluster.id)) {
        const existing = this.residents.get(cluster.id)!;
        cluster.residentName = existing.name;
        cluster.residentRole = existing.role;
        return;
      }
      if (this.residents.size >= WOODLAND_VILLAGER_PROFILES.length) return;

      const profile = WOODLAND_VILLAGER_PROFILES[idx % WOODLAND_VILLAGER_PROFILES.length];
      const fig = buildMiniVillagerFigure({
        profileKeyOrSeed: profile.name,
        customAssets: this.customAssets,
        tunicColor: profile.tunicColor,
        hairColor: profile.hairColor,
        apronColor: profile.apronColor,
        hatColor: profile.hatColor,
      });

      // Compute outward direction from building center through doorway so villagers stroll safely in front yard!
      const rawX = cluster.doorPos ? cluster.doorPos[0] : cluster.maxX + 2.2;
      const rawZ = cluster.doorPos ? cluster.doorPos[2] : cluster.maxZ + 2.2;
      let outDx = rawX - cluster.centerX;
      let outDz = rawZ - cluster.centerZ;
      const outLen = Math.hypot(outDx, outDz) || 1;
      outDx /= outLen;
      outDz /= outLen;
      const rightDx = -outDz;
      const rightDz = outDx;

      const sampleSafeY = (wx: number, wz: number): number => {
        const gy = this.cb.sampleGroundY(wx, wz);
        const sy = this.sampleSurfaceY(wx, wz, gy + 0.85);
        return sy !== null ? Math.max(gy, sy) : gy;
      };

      const startX = rawX + outDx * 1.4;
      const startZ = rawZ + outDz * 1.4;
      const startGroundY = sampleSafeY(startX, startZ);
      const [homeX, homeZ] = this.resolveCollision(startX, startZ, startGroundY, 0.48);
      const homeY = sampleSafeY(homeX, homeZ);
      fig.root.position.set(homeX, homeY, homeZ);
      this.residentsGroup.add(fig.root);

      // Build collision-validated outdoor front-yard patrol waypoints (strictly outside walls & on dry ground)
      const candidateOffsets: [number, number][] = [
        [0, 0],
        [2.4, 0.9],
        [0.4, 2.5],
        [-2.3, 1.1],
      ];
      const waypoints: [number, number][] = [];
      for (const [lat, fwd] of candidateOffsets) {
        const cx = homeX + rightDx * lat + outDx * fwd;
        const cz = homeZ + rightDz * lat + outDz * fwd;
        const cy = sampleSafeY(cx, cz);
        // Never place a waypoint in water (below waterLevel + 0.35)
        if (cy < -1.3) continue;
        const [rx, rz] = this.resolveCollision(cx, cz, cy, 0.48);
        if (Math.hypot(rx - cx, rz - cz) < 0.35) {
          waypoints.push([rx, rz]);
        }
      }
      if (waypoints.length < 2) {
        waypoints.push([homeX, homeZ]);
      }

      this.residents.set(cluster.id, {
        clusterId: cluster.id,
        name: profile.name,
        role: profile.role,
        greetings: profile.greetings,
        greetingIndex: 0,
        root: fig.root,
        head: fig.head,
        armL: fig.armL,
        armR: fig.armR,
        torso: fig.torso,
        customInst: fig.customInst,
        x: homeX,
        y: homeY,
        z: homeZ,
        yaw: Math.atan2(outDx, outDz),
        homeX,
        homeZ,
        waypoints,
        waypointIdx: waypoints.length > 1 ? 1 : 0,
        pauseTimer: 1.5,
        walkPhase: idx * 1.4,
        waveFactor: 0,
      });

      cluster.residentName = profile.name;
      cluster.residentRole = profile.role;

      if (celebrateNew && !this.celebratedClusterKeys.has(cluster.id)) {
        this.celebratedClusterKeys.add(cluster.id);
        AudioEngine.playSound('fanfare');
        this.cb.onCottageCompleted?.(cluster);
      }
    });
  }

  private clearResidents(): void {
    this.residents.forEach((res) => {
      this.residentsGroup.remove(res.root);
      disposeObject3D(res.root);
    });
    this.residents.clear();
  }

  /**
   * Rebuilds flat cached index arrays whenever pieces are added, removed, or edited.
   * Eliminates per-frame Map traversals and per-call collision array allocations.
   */
  private rebuildIndexCaches(): void {
    this.solidPiecesCache.length = 0;
    this.walkablePiecesCache.length = 0;
    this.settlingEntriesCache.length = 0;
    this.doorEntriesCache.length = 0;
    this.customGlowEntriesCache.length = 0;
    this.hearthEntriesCache.length = 0;
    this.mechanicalEntriesCache.length = 0;
    this.lanternEntriesCache.length = 0;
    this.swayEntriesCache.length = 0;
    this.chimneyEntriesCache.length = 0;
    this.interactiveEntriesCache.length = 0;

    this.solidSpatialGrid.clear();
    this.walkableSpatialGrid.clear();

    const cellSz = this.spatialCellSize;
    const insertSpatial = (
      grid: Map<number, PlayerBuiltPiece[]>,
      piece: PlayerBuiltPiece,
      padRadius: number
    ) => {
      const [wx, , wz] = piece.worldPos;
      const minCX = Math.floor((wx - padRadius) / cellSz);
      const maxCX = Math.floor((wx + padRadius) / cellSz);
      const minCZ = Math.floor((wz - padRadius) / cellSz);
      const maxCZ = Math.floor((wz + padRadius) / cellSz);
      for (let cx = minCX; cx <= maxCX; cx++) {
        for (let cz = minCZ; cz <= maxCZ; cz++) {
          const key = (cx + 16384) * 32768 + (cz + 16384);
          let bucket = grid.get(key);
          if (!bucket) {
            bucket = [];
            grid.set(key, bucket);
          }
          bucket.push(piece);
        }
      }
    };

    this.entries.forEach((entry) => {
      const def = COTTAGE_PIECE_BY_ID[entry.piece.pieceId];
      if (!def) return;
      const s = Math.max(0.4, entry.piece.scale || 1);
      const effW = entry.piece.customDimensions?.width ?? def.footprint[0];
      const effD = entry.piece.customDimensions?.length ?? def.footprint[2];
      const reachR = (effW + effD) * 0.6 * s + 1.6;
      if (def.isSolid) {
        this.solidPiecesCache.push(entry.piece);
        insertSpatial(this.solidSpatialGrid, entry.piece, reachR);
      }
      if (def.walkableHeight) {
        this.walkablePiecesCache.push(entry.piece);
        insertSpatial(this.walkableSpatialGrid, entry.piece, reachR);
      }
      if (entry.settleT < 1) this.settlingEntriesCache.push(entry);
      if (def.isDoor || def.interactAction === 'toggleShutter') this.doorEntriesCache.push(entry);
      if (entry.hearthFireGroup) this.hearthEntriesCache.push(entry);
      if (entry.spinningWaterwheel || entry.bellowsPivot || entry.fountainStream) {
        this.mechanicalEntriesCache.push(entry);
      }
      if (entry.lanternLocalOffsets.length > 0) this.lanternEntriesCache.push(entry);
      if (entry.swayNodes.length > 0) this.swayEntriesCache.push(entry);
      if (entry.chimneyWorldPos) this.chimneyEntriesCache.push(entry);
      if (this.getEffectiveInteractAction(entry.piece) !== 'none') {
        this.interactiveEntriesCache.push(entry);
      }
      // Track only entries with non-pooled custom glow meshes (hearths, forge coals, glowing potions)
      for (let g = 0; g < entry.glowMeshes.length; g++) {
        const m = entry.glowMeshes[g].material as THREE.Material | undefined;
        if (!m?.userData?.isPooledNightGlow) {
          this.customGlowEntriesCache.push(entry);
          break;
        }
      }
    });
    this.indexCachesDirty = false;
    this._lightScanAccum = 99;
  }

  private isEntryEditableOrSettling(entry: PlacedEntry): boolean {
    if (entry.settleT < 1) return true;
    const selMove = this.selectedMoveId;
    const selRoof = this.selectedRoofId;
    if (entry.piece.id === selMove || entry.piece.id === selRoof) return true;
    if (
      selMove &&
      (entry.piece.attachedToRoofId === selMove || entry.piece.attachedToTurretId === selMove)
    ) {
      return true;
    }
    if (
      selRoof &&
      (entry.piece.attachedToRoofId === selRoof || entry.piece.attachedToTurretId === selRoof)
    ) {
      return true;
    }
    return false;
  }

  private collectProtectedAnimatedRoots(entry: PlacedEntry): Set<THREE.Object3D> {
    const protectedRoots = new Set<THREE.Object3D>();
    const dc = entry.mesh.userData.doorControl as DoorAnimationControl | undefined;
    if (dc) {
      if (dc.pivotLeft) protectedRoots.add(dc.pivotLeft);
      if (dc.pivotRight) protectedRoots.add(dc.pivotRight);
      if (dc.slidingLeaf) protectedRoots.add(dc.slidingLeaf);
    }
    if (entry.hearthFireGroup) protectedRoots.add(entry.hearthFireGroup);
    if (entry.spinningWaterwheel) protectedRoots.add(entry.spinningWaterwheel);
    if (entry.bellowsPivot) protectedRoots.add(entry.bellowsPivot);
    if (entry.fountainStream) protectedRoots.add(entry.fountainStream);
    for (let i = 0; i < entry.swayNodes.length; i++) {
      const swayNode = entry.swayNodes[i];
      protectedRoots.add(swayNode);
      swayNode.traverse((ch) => {
        const m = ch as THREE.Mesh;
        if (m.isMesh && m.castShadow) m.castShadow = false;
      });
    }
    for (let i = 0; i < entry.glowMeshes.length; i++) {
      const gm = entry.glowMeshes[i];
      if (gm.castShadow) gm.castShadow = false;
      const m = gm.material as THREE.Material | undefined;
      if (!m?.userData?.isPooledNightGlow) {
        protectedRoots.add(gm);
      }
    }
    entry.mesh.traverse((child) => {
      if (
        child !== entry.mesh &&
        (child.userData?.isStylizedVfx || (child as THREE.InstancedMesh).isInstancedMesh)
      ) {
        protectedRoots.add(child);
      }
    });
    return protectedRoots;
  }

  private clearStaticBatch(): void {
    for (let i = 0; i < this.hiddenBatchedMeshes.length; i++) {
      this.hiddenBatchedMeshes[i].visible = true;
    }
    this.hiddenBatchedMeshes.length = 0;
    this.staticShadowBatches.length = 0;
    for (let i = this.staticOpaqueBundle.children.length - 1; i >= 0; i--) {
      const ch = this.staticOpaqueBundle.children[i] as THREE.Mesh;
      if (ch.geometry) ch.geometry.dispose();
      this.staticOpaqueBundle.remove(ch);
    }
    for (let i = this.staticBatchGroup.children.length - 1; i >= 0; i--) {
      const ch = this.staticBatchGroup.children[i];
      if (ch === this.staticOpaqueBundle) continue;
      if ((ch as THREE.Mesh).geometry) (ch as THREE.Mesh).geometry.dispose();
      this.staticBatchGroup.remove(ch);
    }
  }

  /**
   * Merges all static village geometry (including static frames/walls of doors, shuttered windows,
   * flowerbox windows, hearths, mills, and trees) into ~18-30 world-space draw calls grouped by
   * visual PBR material signature & shadow flags, while leaving animated pivots and selected pieces live.
   */
  private rebuildStaticBatch(): void {
    this.clearStaticBatch();
    this.lastBatchedEditKey = `${this.selectedMoveId ?? ''}|${this.selectedRoofId ?? ''}`;
    this.staticBatchDirty = false;

    this.rootGroup.updateMatrixWorld(true);
    const invBatch = this.staticBatchGroup.matrixWorld.clone().invert();
    const relMatrix = new THREE.Matrix4();

    interface GlobalBucket {
      mat: THREE.Material;
      castShadow: boolean;
      receiveShadow: boolean;
      renderOrder: number;
      geos: THREE.BufferGeometry[];
    }
    const buckets = new Map<string, GlobalBucket>();
    const matIds = new WeakMap<THREE.Material, number>();
    let nextMatId = 1;
    const getMatId = (m: THREE.Material) => {
      let id = matIds.get(m);
      if (!id) {
        id = nextMatId++;
        matIds.set(m, id);
      }
      return id;
    };

    const getVisualMatSignature = (m: THREE.Material): string => {
      const stdLike = m as THREE.MeshStandardMaterial & {
        isMeshStandardNodeMaterial?: boolean;
        colorNode?: unknown;
        positionNode?: unknown;
        normalNode?: unknown;
        roughnessNode?: unknown;
        metalnessNode?: unknown;
        opacityNode?: unknown;
      };
      const isPlainStandard =
        m instanceof THREE.MeshStandardMaterial ||
        (Boolean(stdLike.isMeshStandardNodeMaterial) &&
          !stdLike.colorNode &&
          !stdLike.positionNode &&
          !stdLike.normalNode &&
          !stdLike.roughnessNode &&
          !stdLike.metalnessNode &&
          !stdLike.opacityNode);
      if (isPlainStandard && stdLike.color && stdLike.emissive) {
        const mapId = stdLike.map?.uuid ?? '';
        const normId = stdLike.normalMap?.uuid ?? '';
        const bumpId = stdLike.bumpMap?.uuid ?? '';
        const roughId = stdLike.roughnessMap?.uuid ?? '';
        const alphaId = stdLike.alphaMap?.uuid ?? '';
        const emMapId = stdLike.emissiveMap?.uuid ?? '';
        const rQ = Math.round((stdLike.roughness ?? 1) * 10);
        const mQ = Math.round((stdLike.metalness ?? 0) * 10);
        const eQ = Math.round((stdLike.emissiveIntensity ?? 1) * 10);
        const opQ = Math.round((stdLike.opacity ?? 1) * 20);
        const glowTag = stdLike.userData?.isPooledNightGlow
          ? `g${stdLike.userData.glowPhaseBucket ?? 0}`
          : '';
        return `std|${mapId}|${normId}|${bumpId}|${roughId}|${alphaId}|${emMapId}|${stdLike.color.getHexString()}|${
          stdLike.vertexColors ? 1 : 0
        }|${rQ}|${mQ}|${stdLike.emissive.getHexString()}|${eQ}|${stdLike.side}|${stdLike.transparent ? 1 : 0}|${opQ}|${
          stdLike.depthWrite ? 1 : 0
        }|${glowTag}`;
      }
      return `ref|${getMatId(m)}`;
    };

    this.entries.forEach((entry) => {
      if (this.isEntryEditableOrSettling(entry)) {
        entry.mesh.visible = true;
        return;
      }

      const def = COTTAGE_PIECE_BY_ID[entry.piece.pieceId];
      const isGroundFloorSlab = Boolean(def?.isFloor && def?.snapKind === 'foundation');
      const isStructuralEntry = Boolean(
        def?.isPerimeter ||
          def?.isRoof ||
          def?.category === 'structure' ||
          def?.category === 'roofs' ||
          def?.category === 'elements'
      );
      const cellX = Math.floor(entry.piece.worldPos[0] / 32);
      const cellZ = Math.floor(entry.piece.worldPos[2] / 32);

      const protectedRoots = this.collectProtectedAnimatedRoots(entry);
      const batchWholeEntry = protectedRoots.size === 0;
      const isInsideProtected = (obj: THREE.Object3D): boolean => {
        let cur: THREE.Object3D | null = obj;
        while (cur && cur !== entry.mesh) {
          if (protectedRoots.has(cur)) return true;
          cur = cur.parent;
        }
        return false;
      };

      entry.mesh.visible = true;
      entry.mesh.updateMatrixWorld(true);
      if (batchWholeEntry) {
        entry.mesh.visible = false;
      }

      entry.mesh.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (
          !mesh.isMesh ||
          (mesh as THREE.InstancedMesh).isInstancedMesh ||
          Array.isArray(mesh.material) ||
          !mesh.material ||
          !mesh.geometry
        ) {
          return;
        }
        if (!batchWholeEntry && isInsideProtected(mesh)) return;
        const posAttr = mesh.geometry.getAttribute('position');
        if (!posAttr || posAttr.count === 0) return;

        if (!batchWholeEntry) {
          mesh.visible = false;
          this.hiddenBatchedMeshes.push(mesh);
        }

        const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
        relMatrix.multiplyMatrices(invBatch, mesh.matrixWorld);
        g.applyMatrix4(relMatrix);

        // Flip winding if matrix has negative determinant so normals stay outward
        if (relMatrix.determinant() < 0) {
          const p = g.getAttribute('position');
          for (let i = 0; i + 2 < p.count; i += 3) {
            const x1 = p.getX(i + 1), y1 = p.getY(i + 1), z1 = p.getZ(i + 1);
            p.setXYZ(i + 1, p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2));
            p.setXYZ(i + 2, x1, y1, z1);
          }
          p.needsUpdate = true;
          g.deleteAttribute('normal');
        }

        // Filter out redundant micro-detail sub-meshes (shingles, cobble stones, window muntins,
        // flower petals) and ground-flush floor slabs from shadow-map casting while keeping
        // receiveShadow = true and preserving full silhouette shadow casters (walls, roof decks,
        // gables, timber beams, chimneys, fences, pillars, trees).
        let effectiveCastShadow = mesh.castShadow && !isGroundFloorSlab;
        if (effectiveCastShadow) {
          g.computeBoundingBox();
          const bb = g.boundingBox;
          if (bb) {
            const maxExtent = Math.max(
              bb.max.x - bb.min.x,
              bb.max.y - bb.min.y,
              bb.max.z - bb.min.z
            );
            const minShadowExtent = isStructuralEntry ? 0.72 : 0.42;
            if (maxExtent < minShadowExtent) {
              effectiveCastShadow = false;
            }
          }
        }

        const srcMat = mesh.material;
        const stdLikeSrc = srcMat as THREE.MeshStandardMaterial & {
          isMeshStandardNodeMaterial?: boolean;
          colorNode?: unknown;
          positionNode?: unknown;
          normalNode?: unknown;
          roughnessNode?: unknown;
          metalnessNode?: unknown;
          opacityNode?: unknown;
        };
        const isPlainStdNode =
          Boolean(stdLikeSrc.isMeshStandardNodeMaterial) &&
          !stdLikeSrc.colorNode &&
          !stdLikeSrc.positionNode &&
          !stdLikeSrc.normalNode &&
          !stdLikeSrc.roughnessNode &&
          !stdLikeSrc.metalnessNode &&
          !stdLikeSrc.opacityNode;
        const stdSrc =
          srcMat.constructor === THREE.MeshStandardMaterial || isPlainStdNode
            ? (srcMat as THREE.MeshStandardMaterial)
            : null;
        const canBakeStandardPbr =
          stdSrc !== null &&
          Boolean(stdSrc.color) &&
          Boolean(stdSrc.emissive) &&
          !stdSrc.userData?.isPooledNightGlow &&
          !stdSrc.transparent &&
          !stdSrc.alphaMap &&
          !stdSrc.emissiveMap;

        let targetMat: THREE.Material = srcMat;
        const vCount = g.getAttribute('position').count;
        if (canBakeStandardPbr && stdSrc) {
          targetMat = getSharedTexturedVertexColorMaterialFor(stdSrc);
          const existingColor = g.getAttribute('color') as THREE.BufferAttribute | undefined;
          const colors = new Float32Array(vCount * 3);
          const cr = stdSrc.color.r;
          const cg = stdSrc.color.g;
          const cb = stdSrc.color.b;
          if (existingColor && stdSrc.vertexColors) {
            for (let vi = 0; vi < vCount; vi++) {
              colors[vi * 3] = existingColor.getX(vi) * cr;
              colors[vi * 3 + 1] = existingColor.getY(vi) * cg;
              colors[vi * 3 + 2] = existingColor.getZ(vi) * cb;
            }
          } else {
            for (let vi = 0; vi < vCount; vi++) {
              colors[vi * 3] = cr;
              colors[vi * 3 + 1] = cg;
              colors[vi * 3 + 2] = cb;
            }
          }
          g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        }

        const hasColor = Boolean(g.getAttribute('color'));
        for (const attrName of Object.keys(g.attributes)) {
          if (
            attrName !== 'position' &&
            attrName !== 'normal' &&
            attrName !== 'uv' &&
            !(hasColor && attrName === 'color')
          ) {
            g.deleteAttribute(attrName);
          }
        }
        if (!g.getAttribute('normal')) g.computeVertexNormals();
        if (!g.getAttribute('uv')) {
          g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(vCount * 2), 2));
        }

        const spatialCellKey = effectiveCastShadow ? `${cellX},${cellZ}` : 'all';
        const bKey = `${getVisualMatSignature(targetMat)}|${effectiveCastShadow ? 1 : 0}|${
          mesh.receiveShadow ? 1 : 0
        }|${mesh.renderOrder || 0}|${hasColor ? 1 : 0}|${spatialCellKey}`;
        let bucket = buckets.get(bKey);
        if (!bucket) {
          bucket = {
            mat: targetMat,
            castShadow: effectiveCastShadow,
            receiveShadow: mesh.receiveShadow,
            renderOrder: mesh.renderOrder || 0,
            geos: [],
          };
          buckets.set(bKey, bucket);
        }
        bucket.geos.push(g);
      });
    });

    buckets.forEach((bucket) => {
      if (bucket.geos.length === 0) return;
      const merged = bucket.geos.length === 1 ? bucket.geos[0] : mergeGeometries(bucket.geos, false);
      if (bucket.geos.length > 1) {
        for (let i = 0; i < bucket.geos.length; i++) bucket.geos[i].dispose();
      }
      if (!merged) return;
      merged.computeBoundingSphere();
      merged.computeBoundingBox();
      const batchMesh = new THREE.Mesh(merged, bucket.mat);
      batchMesh.castShadow = bucket.castShadow;
      batchMesh.receiveShadow = bucket.receiveShadow;
      batchMesh.renderOrder = bucket.renderOrder;
      batchMesh.matrixAutoUpdate = false;
      batchMesh.updateMatrix();
      if (bucket.castShadow && merged.boundingSphere) {
        this.staticShadowBatches.push({
          mesh: batchMesh,
          cx: merged.boundingSphere.center.x,
          cz: merged.boundingSphere.center.z,
          r: merged.boundingSphere.radius,
        });
      }
      if (bucket.mat.transparent) {
        this.staticBatchGroup.add(batchMesh);
      } else {
        this.staticOpaqueBundle.add(batchMesh);
      }
    });

    applyBotwStyleToObject(this.staticOpaqueBundle, 'softFantasy', {
      rimStrengthScale: 0.72,
      shadowLiftScale: 0.85,
    });
    this.entries.forEach((entry) => {
      if (entry.mesh.visible) {
        applyBotwStyleToObject(entry.mesh, 'softFantasy', {
          rimStrengthScale: 0.72,
          shadowLiftScale: 0.85,
        });
      }
    });
  }

  /**
   * Builds the initial village static batch upfront before WebGPU shader precompilation
   * so Frame 1 incurs zero pipeline-compile or geometry-merge hitches.
   */
  public ensureStaticBatchReady(): void {
    if (this.staticBatchDirty) {
      this.rebuildStaticBatch();
    }
  }

  /**
   * Samples walkable floor & porch step height across nearby player-built pieces via 2D spatial hash.
   */
  public sampleSurfaceY(actorX: number, actorZ: number, actorY: number): number | null {
    if (this.indexCachesDirty) this.rebuildIndexCaches();
    if (this.walkablePiecesCache.length === 0) return null;
    const cx = Math.floor(actorX / this.spatialCellSize);
    const cz = Math.floor(actorZ / this.spatialCellSize);
    const key = (cx + 16384) * 32768 + (cz + 16384);
    const bucket = this.walkableSpatialGrid.get(key);
    if (!bucket || bucket.length === 0) return null;
    let bestY: number | null = null;
    for (let i = 0; i < bucket.length; i++) {
      const sy = samplePlayerPieceSurfaceY(bucket[i], actorX, actorZ, actorY);
      if (sy !== null && (bestY === null || sy > bestY)) {
        bestY = sy;
      }
    }
    return bestY;
  }

  /**
   * Resolves horizontal player collision against nearby player-built walls, turrets,
   * picket fences, and closed doors/gates via 2D spatial hash.
   */
  public resolveCollision(x: number, z: number, y: number, radius: number): [number, number] {
    if (this.indexCachesDirty) this.rebuildIndexCaches();
    if (this.solidPiecesCache.length === 0) return [x, z];
    const cx = Math.floor(x / this.spatialCellSize);
    const cz = Math.floor(z / this.spatialCellSize);
    const key = (cx + 16384) * 32768 + (cz + 16384);
    const primary = this.solidSpatialGrid.get(key);
    if (!primary || primary.length === 0) return [x, z];
    // Fast path: center cell already includes all pieces whose padded reach overlaps this cell
    return resolvePlayerPiecesCollision(primary, x, z, y, radius, this.openedDoors);
  }

  /**
   * Finds nearest interactive player-built door, gate, bench, tea table, hearth, bed,
   * or any piece with a user-assigned Use action.
   */
  public findNearestInteractivePiece(
    heroX: number,
    heroY: number,
    heroZ: number
  ): InteractivePieceTarget | null {
    if (this.indexCachesDirty) this.rebuildIndexCaches();
    let bestScore = Infinity;
    let found: InteractivePieceTarget | null = null;

    const interactives = this.interactiveEntriesCache;
    for (let i = 0; i < interactives.length; i++) {
      const e = interactives[i];
      const def = COTTAGE_PIECE_BY_ID[e.piece.pieceId];
      if (!def) continue;
      const action = this.getEffectiveInteractAction(e.piece);
      if (action === 'none') continue;

      const [wx, wy, wz] = e.piece.worldPos;
      const s = Math.max(0.4, e.piece.scale || 1);
      if (Math.abs(heroY - wy) > Math.max(2.35, 1.55 * s)) continue;

      const baseRange =
        action === 'sleep' ? 2.55 : action === 'warmHearth' ? 2.5 : action === 'sit' ? 2.45 : 2.4;
      const maxRange =
        action === 'toggleDoor' || action === 'toggleShutter'
          ? Math.max(baseRange, 1.7 * s)
          : baseRange * Math.min(1.4, Math.max(1.0, s * 0.85));
      const dx = heroX - wx;
      const dz = heroZ - wz;
      const d = Math.hypot(dx, dz);
      if (d > maxRange) continue;

      const yaw = (e.piece.rotationDeg * Math.PI) / 180;
      const cos = Math.cos(yaw);
      const sin = Math.sin(yaw);
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;

      let tlx = 0;
      let tly = 0;
      let tlz = 0;
      let facingYaw = yaw;
      let promptText = `Use ${def.shortLabel}`;
      let isOpen: boolean | undefined;

      if (action === 'toggleDoor' || action === 'toggleShutter') {
        isOpen = this.openedDoors.has(e.piece.id);
        promptText = `${isOpen ? 'Close' : 'Open'} ${def.shortLabel}`;
      } else if (action === 'sit') {
        if (e.piece.pieceId === 'cottageTable') {
          const benchSign = lz >= 0 ? 1 : -1;
          tlx = THREE.MathUtils.clamp(lx, -0.46 * s, 0.46 * s) / s;
          tly = 0.42;
          tlz = benchSign * 0.62;
          facingYaw = benchSign > 0 ? yaw + Math.PI : yaw;
          promptText = `Sit at ${def.shortLabel}`;
        } else if (e.piece.pieceId === 'gardenBench') {
          tlx = THREE.MathUtils.clamp(lx, -0.48 * s, 0.48 * s) / s;
          tly = 0.44;
          tlz = 0.06;
          facingYaw = yaw;
          promptText = `Sit on ${def.shortLabel}`;
        } else {
          tlx = 0;
          tly = 0.44;
          tlz = 0;
          facingYaw = yaw;
          promptText = `Sit on ${def.shortLabel}`;
        }
      } else if (action === 'warmHearth') {
        tlx = 0;
        tly = 0;
        tlz = 1.02;
        facingYaw = yaw + Math.PI;
        promptText = `Warm hands at ${def.shortLabel}`;
      } else if (action === 'sleep') {
        tlx = 0;
        tly = e.piece.pieceId === 'quiltBed' ? 0.46 : 0.44;
        tlz = 0.08;
        facingYaw = yaw;
        promptText = `Get into ${def.shortLabel}`;
      }

      // Slight priority bonus to doors, shutters & gates directly in threshold
      const score = action === 'toggleDoor' || action === 'toggleShutter' ? d * 0.85 : d;
      if (score < bestScore) {
        bestScore = score;
        const targetX = wx + (tlx * cos + tlz * sin) * s;
        const targetY = wy + tly * s;
        const targetZ = wz + (-tlx * sin + tlz * cos) * s;
        found = {
          id: e.piece.id,
          pieceId: e.piece.pieceId,
          label: def.shortLabel,
          action,
          promptText,
          isOpen,
          targetX,
          targetY,
          targetZ,
          facingYaw,
        };
      }
    }

    return found;
  }

  /**
   * Finds nearest interactive player-built door, Hobbit door, or picket garden gate.
   */
  public findNearestDoor(heroX: number, heroZ: number): { id: string; label: string; isOpen: boolean } | null {
    if (this.indexCachesDirty) this.rebuildIndexCaches();
    let bestDist = 2.45;
    let found: { id: string; label: string; isOpen: boolean } | null = null;
    const doors = this.doorEntriesCache;
    for (let i = 0; i < doors.length; i++) {
      const e = doors[i];
      const def = COTTAGE_PIECE_BY_ID[e.piece.pieceId];
      if (!def || !def.isDoor) continue;
      const d = Math.hypot(heroX - e.piece.worldPos[0], heroZ - e.piece.worldPos[2]);
      if (d < bestDist) {
        bestDist = d;
        const isOpen = this.openedDoors.has(e.piece.id);
        found = {
          id: e.piece.id,
          label: `${isOpen ? 'Close' : 'Open'} ${def.shortLabel}`,
          isOpen,
        };
      }
    }
    return found;
  }

  public toggleDoor(pieceId: string): boolean {
    const entry = this.entries.get(pieceId);
    if (!entry) return false;
    if (this.openedDoors.has(pieceId)) {
      this.openedDoors.delete(pieceId);
    } else {
      this.openedDoors.add(pieceId);
    }
    AudioEngine.playSound('creak');
    return this.openedDoors.has(pieceId);
  }

  /**
   * Finds nearest friendly Woodland Villager who moved into a completed cottage.
   */
  public findNearestVillager(heroX: number, heroZ: number): { id: string; name: string; role: string } | null {
    let bestDist = 2.85;
    let found: { id: string; name: string; role: string } | null = null;
    this.residents.forEach((res) => {
      const d = Math.hypot(heroX - res.x, heroZ - res.z);
      if (d < bestDist) {
        bestDist = d;
        found = { id: res.clusterId, name: res.name, role: res.role };
      }
    });
    return found;
  }

  public greetVillager(clusterId: string): { name: string; role: string; text: string } | null {
    const res = this.residents.get(clusterId);
    if (!res) return null;
    const text = res.greetings[res.greetingIndex % res.greetings.length];
    res.greetingIndex++;
    res.pauseTimer = 3.2;
    AudioEngine.playSound('sparkle');
    return { name: res.name, role: res.role, text };
  }

  /**
   * Returns active roofed cottage interior bounds & ceiling height when hero is inside, or null.
   */
  public getInsideBuildingInfo(): {
    id: string;
    name: string;
    floorY: number;
    ceilingY: number;
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  } | null {
    if (!this.insideClusterId) return null;
    const c = this.clusters.find((cl) => cl.id === this.insideClusterId);
    if (!c) return null;
    return {
      id: c.id,
      name: c.name,
      floorY: c.floorY,
      ceilingY: c.ceilingY ?? c.floorY + 2.15,
      minX: c.minX,
      maxX: c.maxX,
      minZ: c.minZ,
      maxZ: c.maxZ,
    };
  }

  /**
   * Per-frame living village update: spring settle, intact roofs + interior tracking,
   * sunset/night automatic lantern lighting, fall/winter fireplace fire + chimney smoke,
   * breeze-swaying flora, hinged door swing, and strolling villagers.
   */
  public update(
    dt: number,
    elapsed: number,
    heroX: number,
    heroY: number,
    heroZ: number,
    liveHour: number,
    windStrength = 0.35,
    activeSeason: SeasonId = 'winter'
  ): void {
    const safeDt = Math.min(dt, 0.05);

    // 0. Keep cached index arrays & static world batch synchronized
    if (this.indexCachesDirty) {
      this.rebuildIndexCaches();
    }
    const editKey = `${this.selectedMoveId ?? ''}|${this.selectedRoofId ?? ''}`;
    if (editKey !== this.lastBatchedEditKey) {
      this.staticBatchDirty = true;
    }
    if (this.staticBatchDirty) {
      this.rebuildStaticBatch();
    }

    // Distance-gate spatial shadow batches around the hero so distant village clusters
    // outside the directional shadow frustum do not submit redundant shadow triangles.
    for (let i = 0; i < this.staticShadowBatches.length; i++) {
      const sb = this.staticShadowBatches[i];
      const dx = heroX - sb.cx;
      const dz = heroZ - sb.cz;
      const reach = 56 + sb.r;
      sb.mesh.castShadow = dx * dx + dz * dz <= reach * reach;
    }

    // Pulse paint selection outline gently
    if (this.paintOutline.visible) {
      (this.paintOutline.material as THREE.LineBasicMaterial).opacity = 0.75 + Math.sin(elapsed * 4.5) * 0.2;
    }

    // 1. Detect if hero is inside a roofed cottage (with exit hysteresis & vertical containment)
    let nextInsideCluster: PlayerCottageCluster | null = null;
    for (let ci = 0; ci < this.clusters.length; ci++) {
      const c = this.clusters[ci];
      if (c.roofPieceIds.length === 0) continue;
      const pad = this.insideClusterId === c.id ? 0.18 : -0.22;
      const ceilY = c.ceilingY ?? c.floorY + 2.2;
      if (
        heroX >= c.minX - pad &&
        heroX <= c.maxX + pad &&
        heroZ >= c.minZ - pad &&
        heroZ <= c.maxZ + pad &&
        heroY >= c.floorY - 1.1 &&
        heroY <= ceilY + 0.35
      ) {
        nextInsideCluster = c;
        break;
      }
    }
    const nextInsideId = nextInsideCluster ? nextInsideCluster.id : null;
    const nextInsideName = nextInsideCluster ? nextInsideCluster.name : null;
    if (nextInsideId !== this.insideClusterId) {
      this.insideClusterId = nextInsideId;
      this.insideCottageName = nextInsideName;
      this.emitHud();
    }

    // Automatic Dusk/Night Lamp curve: OFF (0) during daytime (07:00..17:15), smooth ON during sunset (17:15..18:45) and Night, smooth OFF in morning (05:30..07:00)
    const hr = ((liveHour % 24) + 24) % 24;
    let nightLampFactor = 0;
    if (hr >= 18.75 || hr <= 5.4) {
      nightLampFactor = 1;
    } else if (hr >= 17.2) {
      nightLampFactor = THREE.MathUtils.smoothstep(hr, 17.2, 18.75);
    } else if (hr > 5.4 && hr <= 7.0) {
      nightLampFactor = 1 - THREE.MathUtils.smoothstep(hr, 5.4, 7.0);
    }

    // Update all shared pooled lantern & transparent window materials once in O(1)
    updatePooledCottageGlowMaterials(elapsed, nightLampFactor);

    // Constant fire in fireplaces during Fall & Winter; unlit during Spring & Summer
    const isHearthLitSeason = activeSeason === 'fall' || activeSeason === 'winter';

    // Throttle village-wide nearest lantern & hearth spatial selection (~7Hz or on 0.75m hero move)
    this._lightScanAccum += safeDt;
    const heroLightDx = heroX - this._lightScanHeroX;
    const heroLightDz = heroZ - this._lightScanHeroZ;
    const shouldRescanLights =
      this._lightScanAccum >= 0.14 ||
      Number.isNaN(this._lightScanHeroX) ||
      heroLightDx * heroLightDx + heroLightDz * heroLightDz > 0.56;
    if (shouldRescanLights) {
      this._lightScanAccum = 0;
      this._lightScanHeroX = heroX;
      this._lightScanHeroZ = heroZ;
      for (let li = 0; li < this._lampCandidates.length; li++) {
        this._lampCandidates[li].distSq = Infinity;
      }
      for (let hi = 0; hi < this._hearthCandidates.length; hi++) {
        this._hearthCandidates[hi].distSq = Infinity;
      }
    }

    // 2a. Elastic placement settle (only newly placed pieces)
    let finishedAnySettle = false;
    for (let i = 0; i < this.settlingEntriesCache.length; i++) {
      const entry = this.settlingEntriesCache[i];
      if (entry.settleT < 1) {
        entry.settleT = Math.min(1, entry.settleT + safeDt * 4.6);
        const s = 1 - Math.pow(1 - entry.settleT, 3);
        const overshoot = Math.sin(entry.settleT * Math.PI) * 0.055;
        entry.mesh.scale.setScalar((0.86 + 0.14 * s + overshoot) * (entry.piece.scale || 1));
        if (entry.settleT >= 1) {
          entry.mesh.scale.setScalar(entry.piece.scale || 1);
          finishedAnySettle = true;
        }
      }
    }
    if (finishedAnySettle) {
      this.indexCachesDirty = true;
      this.staticBatchDirty = true;
    }

    // 2b. Interactive hinged doors, picket/rustic gates, & opening window shutters
    for (let i = 0; i < this.doorEntriesCache.length; i++) {
      const entry = this.doorEntriesCache[i];
      applyDoorOpenAnimation(entry.mesh, this.openedDoors.has(entry.piece.id), safeDt);
    }

    // 2c. Custom non-pooled emissive glow meshes (hearth embers, forge coals, apothecary flasks, bakery oven)
    for (let i = 0; i < this.customGlowEntriesCache.length; i++) {
      const entry = this.customGlowEntriesCache[i];
      const flicker = 0.94 + Math.sin(elapsed * 4.2 + entry.piece.worldPos[0]) * 0.06;
      for (let g = 0; g < entry.glowMeshes.length; g++) {
        const gm = entry.glowMeshes[g];
        const std = gm.material as THREE.MeshStandardMaterial;
        if (std.userData?.isPooledNightGlow) continue;
        const baseGlow = (gm.userData.baseGlowIntensity as number | undefined) ?? 0.85;
        if (gm.userData.isHearthGlow) {
          std.emissiveIntensity = isHearthLitSeason
            ? baseGlow * (0.9 + Math.sin(elapsed * 11 + entry.piece.worldPos[2]) * 0.14)
            : 0;
        } else {
          std.emissiveIntensity = baseGlow * nightLampFactor * 1.45 * flicker;
        }
      }
    }

    // 2d. Seasonal fireplace flames & closest hearth PointLights
    for (let i = 0; i < this.hearthEntriesCache.length; i++) {
      const entry = this.hearthEntriesCache[i];
      const fireGrp = entry.hearthFireGroup;
      if (!fireGrp) continue;
      fireGrp.visible = isHearthLitSeason;
      if (isHearthLitSeason) {
        const [hx, hy, hz] = entry.piece.worldPos;
        const dxH = hx - heroX;
        const dzH = hz - heroZ;
        const dHearthSq = dxH * dxH + dzH * dzH;
        if (dHearthSq < 2500 && !fireGrp.userData?.gpuAnimatedFire) {
          const tongues = fireGrp.children;
          for (let ti = 0; ti < tongues.length; ti++) {
            const tMesh = tongues[ti];
            const phase = (tMesh.userData.flamePhase as number | undefined) ?? ti * 1.3;
            const baseY = (tMesh.userData.flameBaseY as number | undefined) ?? 0.16;
            const flickA = Math.sin(elapsed * 11.5 + phase);
            const flickB = Math.cos(elapsed * 17.3 + phase * 1.7);
            tMesh.scale.set(
              1 + flickA * 0.16,
              1 + flickB * 0.28 + 0.08,
              1 + flickA * 0.14
            );
            tMesh.position.y = baseY + flickB * 0.025;
            tMesh.rotation.z = flickA * 0.09;
          }
        }
        if (shouldRescanLights && dHearthSq < 2500) {
          const hYaw = (entry.piece.rotationDeg * Math.PI) / 180;
          const hs = Math.max(0.4, entry.piece.scale || 1);
          const lx = hx + 0.56 * Math.sin(hYaw) * hs;
          const ly = hy + 0.48 * hs;
          const lz = hz + 0.56 * Math.cos(hYaw) * hs;
          const dSq = (lx - heroX) * (lx - heroX) + (lz - heroZ) * (lz - heroZ);
          let worstIdx = -1;
          let worstDist = dSq;
          for (let ci = 0; ci < this._hearthCandidates.length; ci++) {
            if (this._hearthCandidates[ci].distSq > worstDist) {
              worstDist = this._hearthCandidates[ci].distSq;
              worstIdx = ci;
            }
          }
          if (worstIdx >= 0) {
            this._hearthCandidates[worstIdx].x = lx;
            this._hearthCandidates[worstIdx].y = ly;
            this._hearthCandidates[worstIdx].z = lz;
            this._hearthCandidates[worstIdx].distSq = dSq;
          }
        }
      }
    }

    // 2e. Living town mechanical animations: overshot watermill wheel, blacksmith bellows, town fountain stream
    for (let i = 0; i < this.mechanicalEntriesCache.length; i++) {
      const entry = this.mechanicalEntriesCache[i];
      if (entry.spinningWaterwheel) {
        entry.spinningWaterwheel.rotation.x += safeDt * 1.15;
      }
      if (entry.bellowsPivot) {
        entry.bellowsPivot.rotation.x = Math.sin(elapsed * 2.6 + entry.piece.worldPos[0]) * 0.14;
      }
      if (entry.fountainStream && !entry.fountainStream.userData?.gpuAnimatedFountain) {
        const pulse = 0.94 + Math.sin(elapsed * 6.4) * 0.08;
        entry.fountainStream.scale.set(pulse, 0.92 + Math.cos(elapsed * 7.8) * 0.1, pulse);
        entry.fountainStream.rotation.y += safeDt * 0.45;
      }
    }

    // 2f. Track closest active dusk/night lanterns for pooled PointLights (throttled spatial rescan)
    if (shouldRescanLights && nightLampFactor > 0.02) {
      for (let i = 0; i < this.lanternEntriesCache.length; i++) {
        const entry = this.lanternEntriesCache[i];
        const [px, py, pz] = entry.piece.worldPos;
        const dCenterSq = (px - heroX) * (px - heroX) + (pz - heroZ) * (pz - heroZ);
        if (dCenterSq > 2025) continue;
        const pYaw = (entry.piece.rotationDeg * Math.PI) / 180;
        const cos = Math.cos(pYaw);
        const sin = Math.sin(pYaw);
        const ps = Math.max(0.4, entry.piece.scale || 1);
        for (let oi = 0; oi < entry.lanternLocalOffsets.length; oi++) {
          const off = entry.lanternLocalOffsets[oi];
          const wx = px + (off.x * cos + off.z * sin) * ps;
          const wy = py + off.y * ps;
          const wz = pz + (-off.x * sin + off.z * cos) * ps;
          const dSq = (wx - heroX) * (wx - heroX) + (wz - heroZ) * (wz - heroZ);
          if (dSq > 1600) continue;
          let worstIdx = -1;
          let worstDist = dSq;
          for (let ci = 0; ci < this._lampCandidates.length; ci++) {
            if (this._lampCandidates[ci].distSq > worstDist) {
              worstDist = this._lampCandidates[ci].distSq;
              worstIdx = ci;
            }
          }
          if (worstIdx >= 0) {
            this._lampCandidates[worstIdx].x = wx;
            this._lampCandidates[worstIdx].y = wy;
            this._lampCandidates[worstIdx].z = wz;
            this._lampCandidates[worstIdx].distSq = dSq;
          }
        }
      }
    }

    // 2g. Gentle breeze sway on wildflowers, window boxes & climbing ivy (only within 48m of hero)
    const swayAmp = 0.03 + windStrength * 0.045;
    for (let i = 0; i < this.swayEntriesCache.length; i++) {
      const entry = this.swayEntriesCache[i];
      const [sx, , sz] = entry.piece.worldPos;
      const dx = sx - heroX;
      const dz = sz - heroZ;
      if (dx * dx + dz * dz > 2304) continue;
      for (let s = 0; s < entry.swayNodes.length; s++) {
        const node = entry.swayNodes[s];
        const phase = (node.userData.swayPhase as number | undefined) ?? 0;
        if (node.userData.isHangingSign) {
          // Intermittent breeze gusts every 6-10 seconds
          const gustCycle = (elapsed * 0.45 + phase) % (Math.PI * 2);
          const gustEnv = Math.pow(Math.max(0, Math.sin(gustCycle)), 3.5);
          const swayAng = Math.sin(elapsed * 2.35 + phase) * (0.012 + gustEnv * 0.082);
          if (node.userData.swayAxis === 'x') {
            node.rotation.x = swayAng;
          } else {
            node.rotation.z = swayAng;
          }
        } else {
          node.rotation.z = Math.sin(elapsed * 1.9 + phase) * swayAmp;
          node.rotation.x = Math.cos(elapsed * 1.4 + phase * 0.7) * swayAmp * 0.6;
        }
      }
    }

    // Apply pooled PointLights cleanly
    for (let li = 0; li < this.lampLightPool.length; li++) {
      const pl = this.lampLightPool[li];
      const cand = this._lampCandidates[li];
      if (nightLampFactor > 0.02 && Number.isFinite(cand.distSq)) {
        pl.position.set(cand.x, cand.y, cand.z);
        const gentle = 0.94 + Math.sin(elapsed * 3.8 + li * 1.9) * 0.06;
        pl.intensity = nightLampFactor * 4.4 * gentle;
      } else {
        pl.intensity = 0;
      }
    }
    for (let hi = 0; hi < this.hearthLightPool.length; hi++) {
      const hl = this.hearthLightPool[hi];
      const cand = this._hearthCandidates[hi];
      if (isHearthLitSeason && Number.isFinite(cand.distSq)) {
        hl.position.set(cand.x, cand.y, cand.z);
        hl.intensity = 4.2 + Math.sin(elapsed * 10.2 + hi * 2.1) * 0.6 + Math.cos(elapsed * 16.4 + hi) * 0.3;
      } else {
        hl.intensity = 0;
      }
    }

    // 3. Emit & animate chimney smoke plumes (only when fireplaces are lit in Fall/Winter)
    this.smokeEmitAccum += safeDt;
    if (this.smokeEmitAccum >= 0.42) {
      this.smokeEmitAccum = 0;
      if (isHearthLitSeason) {
        for (let i = 0; i < this.chimneyEntriesCache.length; i++) {
          const cPos = this.chimneyEntriesCache[i].chimneyWorldPos;
          if (!cPos) continue;
          const dx = cPos.x - heroX;
          const dz = cPos.z - heroZ;
          if (dx * dx + dz * dz > 3600) continue;
          this.emitSmokePuff(cPos.x, cPos.y, cPos.z, windStrength);
        }
      }
    }

    for (let i = 0; i < this.smokePool.length; i++) {
      const p = this.smokePool[i];
      if (!p.active) continue;
      p.age += safeDt;
      if (p.age >= p.maxAge) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      const t = p.age / p.maxAge;
      p.mesh.position.x += (p.vx + Math.sin(elapsed * 1.3 + i) * 0.14) * safeDt;
      p.mesh.position.y += p.vy * safeDt;
      p.mesh.position.z += p.vz * safeDt;
      const sc = p.startScale + t * 1.65;
      p.mesh.scale.setScalar(sc);
      (p.mesh.material as THREE.MeshStandardMaterial).opacity = (1 - t) * 0.42;
    }

    // 4. Animate placement/removal dust puffs
    for (let i = 0; i < this.dustPool.length; i++) {
      const d = this.dustPool[i];
      if (!d.active) continue;
      d.age += safeDt;
      if (d.age >= d.maxAge) {
        d.active = false;
        d.mesh.visible = false;
        continue;
      }
      const t = d.age / d.maxAge;
      d.mesh.position.x += d.vx * safeDt;
      d.mesh.position.y += d.vy * safeDt;
      d.mesh.position.z += d.vz * safeDt;
      d.vy -= 1.4 * safeDt;
      d.mesh.scale.setScalar(0.75 + t * 0.9);
      (d.mesh.material as THREE.MeshStandardMaterial).opacity = (1 - t) * 0.65;
    }

    // 5. Animate friendly Woodland Villagers strolling their yards & waving at hero
    this.residents.forEach((res) => {
      const dxHero = heroX - res.x;
      const dzHero = heroZ - res.z;
      const distHeroSq = dxHero * dxHero + dzHero * dzHero;

      // Distance-gate resident shadow casting (~38m near / ~42m hysteresis) to slash CSM rig draw calls
      const prevShadowState = res.root.userData._shadowsEnabled as boolean | undefined;
      const wantShadow = prevShadowState === false ? distHeroSq < 1444 : distHeroSq <= 1764;
      if (prevShadowState !== wantShadow) {
        res.root.userData._shadowsEnabled = wantShadow;
        res.root.traverse((ch) => {
          const m = ch as THREE.Mesh;
          if (!m.isMesh) return;
          if (wantShadow) {
            if (m.userData._origCastShadow === undefined) {
              m.userData._origCastShadow = m.castShadow;
            }
            m.castShadow = Boolean(m.userData._origCastShadow);
          } else {
            if (m.userData._origCastShadow === undefined) {
              m.userData._origCastShadow = m.castShadow;
            }
            m.castShadow = false;
          }
        });
      }

      let movedResident = false;
      if (distHeroSq < 11.56) {
        // Turn gently toward hero and wave warmly
        const targetYaw = Math.atan2(dxHero, dzHero);
        res.yaw = this.dampAngle(res.yaw, targetYaw, 6, safeDt);
        res.waveFactor = THREE.MathUtils.damp(res.waveFactor, 1, 8, safeDt);
      } else {
        res.waveFactor = THREE.MathUtils.damp(res.waveFactor, 0, 7, safeDt);
        if (res.pauseTimer > 0) {
          res.pauseTimer -= safeDt;
        } else {
          const [tx, tz] = res.waypoints[res.waypointIdx];
          const dx = tx - res.x;
          const dz = tz - res.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 0.35) {
            res.waypointIdx = (res.waypointIdx + 1) % res.waypoints.length;
            res.pauseTimer = 2.0 + ((res.waypointIdx * 0.7) % 2.2);
          } else {
            const step = Math.min(dist, 0.95 * safeDt);
            const nx = res.x + (dx / dist) * step;
            const nz = res.z + (dz / dist) * step;
            // Always resolve building wall collision at all distances (<=6 residents total) so villagers never walk through walls!
            const [rx, rz] = this.resolveCollision(nx, nz, res.y, 0.46);
            const movedDist = Math.hypot(rx - res.x, rz - res.z);
            const gyCandidate = this.cb.sampleGroundY(rx, rz);
            if (gyCandidate < -1.35 || (step > 0.01 && movedDist < step * 0.28)) {
              // Blocked by a building wall or water's edge — turn cleanly to next waypoint instead of pushing into wall
              res.waypointIdx = (res.waypointIdx + 1) % res.waypoints.length;
              res.pauseTimer = 0.85;
            } else {
              res.x = rx;
              res.z = rz;
              movedResident = true;
              const targetYaw = Math.atan2(rx - (nx - (dx / dist) * step), rz - (nz - (dz / dist) * step));
              res.yaw = this.dampAngle(res.yaw, Number.isFinite(targetYaw) ? targetYaw : Math.atan2(dx, dz), 5.5, safeDt);
              res.walkPhase += safeDt * 5.2;
            }
          }
        }
      }

      // Always keep residents firmly grounded on terrain or building floor (never standing on air!)
      if (movedResident || !Number.isFinite(res.y)) {
        const gy = this.cb.sampleGroundY(res.x, res.z);
        const sy = this.sampleSurfaceY(res.x, res.z, gy + 0.85);
        res.y = sy !== null ? Math.max(gy, sy) : gy;
      }
      res.root.position.set(res.x, res.y, res.z);
      res.root.rotation.y = res.yaw;

      // Skip detailed limb/face rig updates beyond ~78m
      if (distHeroSq > 6084) return;

      // Subtle living idle / stroll / wave animation
      const walking = res.pauseTimer <= 0 && res.waveFactor < 0.25;
      if (res.customInst) {
        res.customInst.setWaveOverlay(res.waveFactor > 0.2);
        res.customInst.setHeadLookTarget(
          Math.sin(elapsed * 1.1 + res.homeX) * 0.14 * (1 - res.waveFactor),
          0,
          0.65
        );
        res.customInst.setAction(walking ? 'walk' : 'idle', 0.14);
        res.customInst.update(safeDt, walking ? 0.9 : 1);
      } else {
        const swing = walking ? Math.sin(res.walkPhase) * 0.34 : 0;
        res.armL.rotation.x = swing;
        if (res.waveFactor > 0.05) {
          res.armR.rotation.x = THREE.MathUtils.lerp(-swing, -2.55, res.waveFactor);
          res.armR.rotation.z = Math.sin(elapsed * 8.5) * 0.28 * res.waveFactor;
        } else {
          res.armR.rotation.x = -swing;
          res.armR.rotation.z = 0;
        }
        res.torso.position.y = 0.72 + (walking ? Math.abs(Math.sin(res.walkPhase)) * 0.035 : Math.sin(elapsed * 2.2) * 0.01);
        res.head.rotation.y = Math.sin(elapsed * 1.1 + res.homeX) * 0.12 * (1 - res.waveFactor);
      }
    });
  }

  private dampAngle(current: number, target: number, lambda: number, dt: number): number {
    let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return current + diff * (1 - Math.exp(-lambda * dt));
  }

  private emitSmokePuff(x: number, y: number, z: number, windStrength: number): void {
    const p = this.smokePool.find((s) => !s.active);
    if (!p) return;
    p.active = true;
    p.age = 0;
    p.maxAge = 3.1 + Math.random() * 1.1;
    p.startScale = 0.52 + Math.random() * 0.22;
    p.vx = 0.32 + windStrength * 0.65 + (Math.random() - 0.5) * 0.14;
    p.vy = 0.78 + Math.random() * 0.25;
    p.vz = 0.18 + windStrength * 0.35 + (Math.random() - 0.5) * 0.14;
    p.mesh.position.set(x, y, z);
    p.mesh.scale.setScalar(p.startScale);
    p.mesh.visible = true;
  }

  private spawnDustBurst(x: number, y: number, z: number, count: number): void {
    let spawned = 0;
    for (let i = 0; i < this.dustPool.length && spawned < count; i++) {
      const d = this.dustPool[i];
      if (d.active) continue;
      const ang = (spawned / count) * Math.PI * 2 + Math.random() * 0.5;
      const spd = 0.8 + Math.random() * 0.9;
      d.active = true;
      d.age = 0;
      d.maxAge = 0.42 + Math.random() * 0.22;
      d.vx = Math.cos(ang) * spd;
      d.vy = 0.75 + Math.random() * 0.65;
      d.vz = Math.sin(ang) * spd;
      d.mesh.position.set(x, y, z);
      d.mesh.scale.setScalar(0.7);
      d.mesh.visible = true;
      spawned++;
    }
  }

  private saveAll(): void {
    const data: PlayerVillageSaveData = {
      version: 1,
      projectId: this.projectId,
      levelId: this.levelId,
      updatedAt: new Date().toISOString(),
      pieces: this.getPieces(),
      cottageNames: this.cottageNames,
    };
    persistSavedVillage(this.storageSubKey, data);
  }

  public getHudSnapshot(): BuilderHudSnapshot {
    const hoveredEntry = this.hoveredRemoveId
      ? this.entries.get(this.hoveredRemoveId)
      : this.hoveredCopyId
      ? this.entries.get(this.hoveredCopyId)
      : undefined;
    const hoveredLabel = hoveredEntry
      ? COTTAGE_PIECE_BY_ID[hoveredEntry.piece.pieceId]?.label ?? 'Piece'
      : null;

    const selRoofEntry = this.selectedRoofId ? this.entries.get(this.selectedRoofId) : undefined;
    const selRoofLabel = selRoofEntry
      ? COTTAGE_PIECE_BY_ID[selRoofEntry.piece.pieceId]?.label ?? 'Roof'
      : null;
    const selRoofDims = selRoofEntry ? this.getRoofDims(selRoofEntry.piece) : null;

    const selMoveEntry =
      this.selectedMoveId && this.entries.has(this.selectedMoveId)
        ? this.entries.get(this.selectedMoveId)!
        : null;
    const selMoveLabel = selMoveEntry
      ? COTTAGE_PIECE_BY_ID[selMoveEntry.piece.pieceId]?.shortLabel ?? selMoveEntry.piece.pieceId
      : null;

    const selPaintEntry = this.selectedPaintId ? this.entries.get(this.selectedPaintId) : undefined;
    const selExtTarget = this.selectedExternalId ? this.externalTargets.get(this.selectedExternalId) : undefined;
    const selPaintLabel = selExtTarget
      ? selExtTarget.partLabel
      : selPaintEntry
      ? COTTAGE_PIECE_BY_ID[selPaintEntry.piece.pieceId]?.label ?? 'Piece'
      : null;
    const selPieceMaterial = selExtTarget
      ? selExtTarget.material
      : selPaintEntry
      ? selPaintEntry.piece.material
      : null;

    let selClusterId: string | null = null;
    let selClusterName: string | null = null;
    let selClusterPieceCount = 0;
    if (selExtTarget) {
      const rec = this.externalBuildings.get(selExtTarget.buildingId);
      selClusterId = selExtTarget.buildingId;
      selClusterName = rec?.name ?? selExtTarget.buildingName;
      selClusterPieceCount = rec?.partIds.length ?? 1;
    } else if (this.selectedClusterId && this.externalBuildings.has(this.selectedClusterId)) {
      const rec = this.externalBuildings.get(this.selectedClusterId)!;
      selClusterId = rec.id;
      selClusterName = rec.name;
      selClusterPieceCount = rec.partIds.length;
    } else {
      let selCluster: PlayerCottageCluster | null = null;
      if (this.selectedClusterId) {
        selCluster = this.clusters.find((c) => c.id === this.selectedClusterId) ?? null;
      }
      if (!selCluster && this.selectedPaintId) {
        selCluster = this.clusters.find((c) => c.pieceIds.includes(this.selectedPaintId!)) ?? null;
      }
      if (selCluster) {
        selClusterId = selCluster.id;
        selClusterName = selCluster.name;
        selClusterPieceCount = selCluster.pieceIds.length;
      }
    }

    const availableClusters = [
      ...Array.from(this.externalBuildings.values()).map((rec) => ({
        id: rec.id,
        name: rec.name,
        pieceCount: rec.partIds.length,
        isComplete: true,
      })),
      ...this.clusters.map((c) => ({
        id: c.id,
        name: c.name,
        pieceCount: c.pieceIds.length,
        isComplete: c.isComplete,
      })),
    ];

    const selPieceScale = selMoveEntry
      ? selMoveEntry.piece.scale || 1
      : selRoofEntry
      ? selRoofEntry.piece.scale || 1
      : selPaintEntry
      ? selPaintEntry.piece.scale || 1
      : 1;

    const selActionEntry = selMoveEntry ?? selRoofEntry ?? null;
    const selActionLabel = selActionEntry
      ? COTTAGE_PIECE_BY_ID[selActionEntry.piece.pieceId]?.shortLabel ?? selActionEntry.piece.pieceId
      : null;

    const selElemEntry = this.getActiveElementEntry();
    const selElemDims = selElemEntry ? this.getRoofDims(selElemEntry.piece) : null;
    const selElemLabel = selElemEntry
      ? COTTAGE_PIECE_BY_ID[selElemEntry.piece.pieceId]?.label ?? selElemEntry.piece.pieceId
      : null;

    return {
      active: this.active,
      birdEye: this.birdEye,
      detachedCam: this.detachedCam,
      navigateMode: this.navigateMode,
      removeMode: this.removeMode,
      copyMode: this.copyMode,
      paintMode: this.paintMode,
      selectedPaintId: this.selectedPaintId ?? this.selectedExternalId,
      selectedPaintLabel: selPaintLabel,
      selectedPieceMaterial: selPieceMaterial,
      selectedClusterId: selClusterId,
      selectedClusterName: selClusterName,
      selectedClusterPieceCount: selClusterPieceCount,
      availableClusters,
      activeSurfaceTreatment: this.activeSurfaceTreatment,
      selectedPieceScale: selPieceScale,
      clipboardLabel: this.clipboard ? this.clipboard.label : null,
      resizeMode: this.resizeMode,
      moveMode: this.moveMode,
      selectedMoveId: selMoveEntry ? selMoveEntry.piece.id : null,
      selectedMoveLabel: selMoveLabel,
      selectedMovePos: selMoveEntry ? [...selMoveEntry.piece.worldPos] : null,
      selectedMoveRotDeg: selMoveEntry ? Math.round(selMoveEntry.piece.rotationDeg) : null,
      selectedMoveScale: selMoveEntry ? Number((selMoveEntry.piece.scale || 1).toFixed(2)) : null,
      selectedActionTargetId: selActionEntry ? selActionEntry.piece.id : null,
      selectedActionTargetLabel: selActionLabel,
      selectedPieceAction: selActionEntry ? this.getEffectiveInteractAction(selActionEntry.piece) : null,
      freePlace: this.freePlace,
      selectedCategory: this.selectedCategory,
      selectedPieceId: this.selectedPieceId,
      selectedMaterial: this.selectedMaterial,
      stylePackId: this.stylePackId,
      rotationDeg: this.rotationDeg,
      elevationStep: this.elevationStep,
      stackLevelLabel: this.getStackLevelLabel(),
      variantSeed: this.variantSeed,
      canUndo: this.undoStack.length > 0,
      pieceCount: this.entries.size,
      cottageCount: this.clusters.filter((c) => c.isComplete).length,
      villagerCount: this.residents.size,
      hoveredRemoveLabel: hoveredLabel,
      selectedRoofId: selRoofEntry ? selRoofEntry.piece.id : null,
      selectedRoofPieceId: selRoofEntry ? selRoofEntry.piece.pieceId : null,
      selectedRoofLabel: selRoofLabel,
      selectedRoofDims: selRoofDims,
      selectedRoofRotDeg: selRoofEntry ? Math.round(selRoofEntry.piece.rotationDeg) : null,
      placementStatus: this.ghostTransform.status,
      placementReason: this.ghostTransform.reason,
      economyMode: this.config.economyMode,
      insideCottageName: this.insideCottageName,
      activeSurfaceBrush: this.activeSurfaceBrush,
      surfaceBrushSize: this.surfaceBrushSize,
      surfaceBrushDensity: this.surfaceBrushDensity,
      surfaceBrushCreviceLock: this.surfaceBrushCreviceLock,
      surfaceDetailCount: this.surfaceStrokes.reduce((acc, s) => acc + s.points.length, 0),
      selectedElementId: selElemEntry ? selElemEntry.piece.id : null,
      selectedElementLabel: selElemLabel,
      selectedElementParams:
        selElemEntry && selElemDims
          ? {
              width: selElemDims.width,
              height: selElemDims.height,
              length: selElemDims.length,
              depthOffset: selElemEntry.piece.depthOffset ?? 0,
              flipElement: Boolean(selElemEntry.piece.flipElement),
              beamThickness: selElemEntry.piece.beamThickness ?? 0.16,
            }
          : null,
      previewElementParams: {
        flipElement: this.previewFlipElement,
        depthOffset: this.previewDepthOffset,
        beamThickness: this.previewBeamThickness,
      },
    };
  }

  private emitHud(): void {
    this.cb.onHudChange(this.getHudSnapshot(), this.clusters);
  }

  public formatMissingResources(missing: { itemId: string; needed: number }[]): string {
    return (
      'Need ' +
      missing
        .map((m) => `${m.needed} ${RESOURCE_DISPLAY_NAMES[m.itemId] ?? m.itemId}`)
        .join(', ')
    );
  }

  public dispose(): void {
    this.clearStaticBatch();
    this.entries.forEach((entry) => {
      disposeObject3D(entry.mesh);
      entry.proxy.geometry.dispose();
    });
    this.entries.clear();
    this.proxyMeshes.length = 0;

    this.strokeMeshes.forEach((grp) => {
      this.surfaceDetailsGroup.remove(grp);
      disposeObject3D(grp);
    });
    this.strokeMeshes.clear();
    this.surfaceStrokes = [];
    this.brushHoverRing.geometry.dispose();
    (this.brushHoverRing.material as THREE.Material).dispose();

    this.externalTargets.forEach((target) => {
      target.meshes.forEach((m) => {
        if (m.userData.ownsPaintMaterial && m.material && !Array.isArray(m.material)) {
          m.material.dispose();
        }
      });
    });
    this.externalTargets.clear();
    this.externalBuildings.clear();
    this.externalPickMeshes.length = 0;

    if (this.ghostGroup) {
      disposeObject3D(this.ghostGroup);
      this.ghostGroup = null;
    }

    this.clearResidents();

    this.ghostMatValid.dispose();
    this.ghostMatInvalid.dispose();
    this.handleMatDefault.dispose();
    this.handleMatHover.dispose();
    this.handleMatActive.dispose();
    disposeObject3D(this.resizeHandlesGroup);
    this.moveAxisMatDefault.forEach((m) => m.dispose());
    this.moveAxisMatHover.forEach((m) => m.dispose());
    disposeObject3D(this.moveGizmoGroup);
    this.alignRing.geometry.dispose();
    (this.alignRing.material as THREE.Material).dispose();
    this.removeOutline.geometry.dispose();
    (this.removeOutline.material as THREE.Material).dispose();
    this.copyOutline.geometry.dispose();
    (this.copyOutline.material as THREE.Material).dispose();
    this.paintOutline.geometry.dispose();
    (this.paintOutline.material as THREE.Material).dispose();
    this.sharedProxyMat.dispose();
    this.sharedDustGeo.dispose();
    this.sharedSmokeGeo.dispose();

    this.dustPool.forEach((d) => (d.mesh.material as THREE.Material).dispose());
    this.smokePool.forEach((s) => (s.mesh.material as THREE.Material).dispose());

    this.scene.remove(this.rootGroup);
  }
}

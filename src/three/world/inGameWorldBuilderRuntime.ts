import * as THREE from 'three';
import type {
  CaveGrotto,
  CaveSurfacePresetId,
  CustomAssetMeta,
  FxEmitterConfig,
  GameLevel,
  GrassFieldConfig,
  LevelEntity,
  RockScatterStyleConfig,
  RockSizeClass,
  ScatterItem,
  StylizedCanopyConfig,
  TerrainBrush,
  TerrainBrushFalloff,
  TerrainData,
  TreeMossConfig,
  WaterBodyConfig,
  WaterBodyKind,
} from '../../types/maker';
import {
  IslandTerrain,
  carveWaterBodyIntoTerrain,
  createDefaultWaterBodies,
  ensureUpgradedTerrain,
  getTerrainRadius,
  sampleLevelHeight,
  sampleTerrainHeight,
  uid,
} from '../../utils/terrain';
import {
  applySlopeAutoWeathering,
  applyTerrainBrush,
  commitCaveSplineStroke,
} from '../../utils/terrain/brushes';
import { type CaveStrokePoint, resampleCaveStrokePath } from './caveSplineBuilder';
import { BUILTIN_FX_EFFECT_LIBRARY, type FxLibraryTemplate } from '../../data/fxEffectLibrary';
import { createDefaultFxEmitterConfig } from '../../data/fxEmitterPresets';
import { createEntity } from '../../data/registries/catalogs';
import {
  IN_GAME_FLORA_CATALOG,
  WATER_ARCHETYPE_PRESETS,
  type FloraEraseScope,
  type FloraSubTab,
  type TerrainSubTab,
  type WorldBuilderCameraMode,
  type WorldBuilderCategory,
  type WorldBuilderDragPayload,
  type WorldBuilderHistoryState,
  type WorldBuilderSessionSnapshot,
  type WorldInteractionMode,
  applyCavePresetToGrotto,
  applyTreeMossToForestScatter,
  applyWaterArchetypeToBody,
  buildStampScatterItems,
  clearTreeMossInRadius,
  cloneFxEntitiesForUndo,
  cloneTerrainForUndo,
  computePlacementElevation,
  createAndCarveWaterBodyAt,
  createBuilderHistory,
  createDefaultInGameRockStyle,
  createDefaultInGameTreeMossConfig,
  eraseCaveDetailsInRadius,
  eraseClosestScatterAt,
  eraseScatterInRadius,
  matchesFloraEraseScope,
  paintTreeMossInRadius,
  patchGrassFieldConfig,
  popBuilderRedo,
  popBuilderUndo,
  pushBuilderHistory,
} from '../../utils/world/inGameWorldBuilder';
import { FxEmitterRuntime } from '../rendering/fxEmitterRuntime';
import type { IslandSceneHandles } from '../island/types';

export interface InGameWorldBuilderHudState {
  activeCategory: Exclude<WorldBuilderCategory, 'buildings'> | null;
  terrainSubTab: TerrainSubTab;
  floraSubTab: FloraSubTab;
  floraEraseScope: FloraEraseScope;
  interactionMode: WorldInteractionMode;
  cameraMode: WorldBuilderCameraMode;
  walkMode: boolean;
  activeTerrainBrush: TerrainBrush;
  activeWaterBrush: 'paintWaterLake' | 'carveRiver';
  activeGeoElementId: string;
  activeFloraItemId: string;
  activeWaterArchetypeId: string;
  activeFxTemplateId: string;
  selectedWaterBodyId: string | null;
  selectedCaveId: string | null;
  selectedFxEntityId: string | null;
  brushRadius: number;
  brushStrength: number;
  brushFalloff: TerrainBrushFalloff;
  stampScale: number;
  stampRotationDeg: number;
  naturalBaseDressing: boolean;
  caveXRay: boolean;
  clayView: boolean;
  rockStyle: RockScatterStyleConfig;
  treeMossConfig: Required<TreeMossConfig>;
  canUndo: boolean;
  canRedo: boolean;
  dirtyEditCount: number;
  waterBodies: WaterBodyConfig[];
  caves: CaveGrotto[];
  fxEntities: LevelEntity[];
  grassConfig: GrassFieldConfig;
  hoverWorldPos: [number, number, number] | null;
  isCarvingCave: boolean;
}

export interface InGameWorldBuilderRuntimeOptions {
  scene: THREE.Scene;
  activeLevel: GameLevel;
  customAssets: CustomAssetMeta[];
  islandHandles: IslandSceneHandles;
  activeFxRuntimes: FxEmitterRuntime[];
  onStateChange: (state: InGameWorldBuilderHudState) => void;
  onHeroLift: () => void;
  onToast: (msg: string) => void;
  onSyncWorldLevel: (nextTerrain: TerrainData, nextFxEntities: LevelEntity[]) => void;
}

const RING_SEGMENTS = 64;
const INNER_RING_SEGMENTS = 36;
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _hitPoint = new THREE.Vector3();
const _waterPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -IslandTerrain.waterLevel);
const _camForward = new THREE.Vector3();
const _camRight = new THREE.Vector3();

function createConformedRingLine(segments: number, colorHex: number, opacity: number): THREE.LineLoop {
  const positions = new Float32Array(segments * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.LineBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity,
    depthTest: true,
    depthWrite: false,
  });
  const line = new THREE.LineLoop(geo, mat);
  line.frustumCulled = false;
  line.renderOrder = 18;
  return line;
}

/**
 * Generates a soft 1D radial warm-orange glow strip texture (u = 0 inner edge -> 0.5 peak radius -> 1 outer edge).
 * Works cleanly on bright sunlit grass/snow (normal blend) and dusk/forest shadows (additive bloom).
 */
function createSoftOrangeGlowTexture(isCoreBloom: boolean): THREE.CanvasTexture {
  const w = 128;
  const h = 4;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    if (isCoreBloom) {
      // Luminous warm amber-orange core peak right at the brush radius outline (u = 0.5)
      grad.addColorStop(0.0, 'rgba(255, 118, 20, 0.0)');
      grad.addColorStop(0.24, 'rgba(255, 128, 28, 0.14)');
      grad.addColorStop(0.42, 'rgba(255, 158, 52, 0.72)');
      grad.addColorStop(0.5, 'rgba(255, 202, 118, 0.98)');
      grad.addColorStop(0.58, 'rgba(255, 158, 52, 0.72)');
      grad.addColorStop(0.76, 'rgba(255, 122, 24, 0.16)');
      grad.addColorStop(1.0, 'rgba(255, 96, 12, 0.0)');
    } else {
      // Wide, velvety warm orange outer halo (readable even over bright snow/sand)
      grad.addColorStop(0.0, 'rgba(255, 112, 22, 0.0)');
      grad.addColorStop(0.18, 'rgba(255, 124, 28, 0.18)');
      grad.addColorStop(0.38, 'rgba(255, 138, 36, 0.52)');
      grad.addColorStop(0.5, 'rgba(255, 154, 48, 0.72)');
      grad.addColorStop(0.62, 'rgba(255, 132, 30, 0.48)');
      grad.addColorStop(0.84, 'rgba(255, 104, 18, 0.12)');
      grad.addColorStop(1.0, 'rgba(255, 92, 12, 0.0)');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createConformedGlowRibbonMesh(
  segments: number,
  texture: THREE.CanvasTexture,
  options: { colorHex: number; opacity: number; additive: boolean; renderOrder: number }
): THREE.Mesh {
  const ringVerts = segments + 1;
  const positions = new Float32Array(ringVerts * 2 * 3);
  const uvs = new Float32Array(ringVerts * 2 * 2);
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const vCoord = i / segments;
    const base = i * 2;
    // Inner edge vertex (u = 0)
    uvs[base * 2] = 0;
    uvs[base * 2 + 1] = vCoord;
    // Outer edge vertex (u = 1)
    uvs[(base + 1) * 2] = 1;
    uvs[(base + 1) * 2 + 1] = vCoord;

    if (i < segments) {
      const a = base;
      const b = base + 1;
      const c = base + 2;
      const d = base + 3;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);

  const mat = new THREE.MeshBasicMaterial({
    map: texture,
    color: options.colorHex,
    transparent: true,
    opacity: options.opacity,
    blending: options.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    depthTest: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = options.renderOrder;
  mesh.name = options.additive ? 'InGameWorldBuilderGlowCore' : 'InGameWorldBuilderGlowHalo';
  return mesh;
}

function buildCompositeStampGhost(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'InGameWorldBuilderGhost';

  const makeMat = (color: number, opacity = 0.45) =>
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      wireframe: false,
    });

  // Base grounding ring
  const baseRing = new THREE.Mesh(
    new THREE.RingGeometry(0.65, 0.85, 32),
    new THREE.MeshBasicMaterial({
      color: 0xf6c166,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  baseRing.rotation.x = -Math.PI / 2;
  baseRing.position.y = 0.08;
  baseRing.name = 'ghostBaseRing';
  root.add(baseRing);

  // Tree silhouette
  const treeGhost = new THREE.Group();
  treeGhost.name = 'ghostTree';
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.34, 2.2, 8), makeMat(0x8d5b34, 0.52));
  trunk.position.y = 1.1;
  const crownA = new THREE.Mesh(new THREE.DodecahedronGeometry(1.35, 1), makeMat(0x22c55e, 0.42));
  crownA.position.y = 2.9;
  const crownB = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 1), makeMat(0x4ade80, 0.36));
  crownB.position.set(0.55, 3.6, 0.3);
  treeGhost.add(trunk, crownA, crownB);
  root.add(treeGhost);

  // Rock / Boulder silhouette
  const rockGhost = new THREE.Group();
  rockGhost.name = 'ghostRock';
  const rockCore = new THREE.Mesh(new THREE.DodecahedronGeometry(0.85, 0), makeMat(0x94a3b8, 0.5));
  rockCore.scale.set(1.25, 0.78, 1.05);
  rockCore.position.y = 0.45;
  rockGhost.add(rockCore);
  root.add(rockGhost);

  // Stalagmite / Crystal spire silhouette
  const spireGhost = new THREE.Group();
  spireGhost.name = 'ghostSpire';
  const spireMain = new THREE.Mesh(new THREE.ConeGeometry(0.42, 2.1, 6), makeMat(0x67e8f9, 0.56));
  spireMain.position.y = 1.05;
  const spireSide = new THREE.Mesh(new THREE.ConeGeometry(0.26, 1.35, 5), makeMat(0x38bdf8, 0.46));
  spireSide.position.set(0.36, 0.65, 0.18);
  spireSide.rotation.z = -0.25;
  spireGhost.add(spireMain, spireSide);
  root.add(spireGhost);

  // Ground plant / flower cluster silhouette
  const plantGhost = new THREE.Group();
  plantGhost.name = 'ghostPlant';
  const bush = new THREE.Mesh(new THREE.SphereGeometry(0.65, 10, 8), makeMat(0x4ade80, 0.48));
  bush.scale.set(1.15, 0.75, 1.15);
  bush.position.y = 0.4;
  plantGhost.add(bush);
  root.add(plantGhost);

  // Water plant silhouette (lilypad / reeds)
  const waterPlantGhost = new THREE.Group();
  waterPlantGhost.name = 'ghostWaterPlant';
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.06, 14), makeMat(0x34d399, 0.58));
  pad.position.y = 0.05;
  const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 1.4, 6), makeMat(0x6ee7b7, 0.52));
  stalk.position.set(0.25, 0.7, 0.1);
  waterPlantGhost.add(pad, stalk);
  root.add(waterPlantGhost);

  // Water basin silhouette
  const waterBasinGhost = new THREE.Group();
  waterBasinGhost.name = 'ghostWaterBasin';
  const poolDisc = new THREE.Mesh(
    new THREE.CircleGeometry(1, 32),
    new THREE.MeshBasicMaterial({
      color: 0x0ea5e9,
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  poolDisc.rotation.x = -Math.PI / 2;
  poolDisc.position.y = 0.14;
  waterBasinGhost.add(poolDisc);
  root.add(waterBasinGhost);

  // FX emitter silhouette
  const fxGhost = new THREE.Group();
  fxGhost.name = 'ghostFx';
  const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 1), makeMat(0xf59e0b, 0.62));
  orb.position.y = 0.9;
  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(0.85, 0.045, 8, 24),
    makeMat(0xfde68a, 0.65)
  );
  halo.rotation.x = Math.PI / 2;
  halo.position.y = 0.9;
  fxGhost.add(orb, halo);
  root.add(fxGhost);

  // Erase stamp crosshair target silhouette
  const eraseGhost = new THREE.Group();
  eraseGhost.name = 'ghostErase';
  const eraseMat = new THREE.MeshBasicMaterial({
    color: 0xf43f5e,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  const barA = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.08, 0.14), eraseMat);
  barA.rotation.y = Math.PI / 4;
  barA.position.y = 0.22;
  const barB = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.08, 0.14), eraseMat);
  barB.rotation.y = -Math.PI / 4;
  barB.position.y = 0.22;
  const eraseRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.75, 0.045, 8, 28),
    new THREE.MeshBasicMaterial({
      color: 0xfda4af,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    })
  );
  eraseRing.rotation.x = Math.PI / 2;
  eraseRing.position.y = 0.22;
  eraseGhost.add(barA, barB, eraseRing);
  root.add(eraseGhost);

  root.visible = false;
  return root;
}

export class InGameWorldBuilderRuntime {
  private readonly scene: THREE.Scene;
  private readonly activeLevel: GameLevel;
  private readonly customAssets: CustomAssetMeta[];
  private readonly islandHandles: IslandSceneHandles;
  private readonly activeFxRuntimes: FxEmitterRuntime[];
  private readonly onStateChange: (state: InGameWorldBuilderHudState) => void;
  private readonly onHeroLift: () => void;
  private readonly onToast: (msg: string) => void;
  private readonly onSyncWorldLevel: (nextTerrain: TerrainData, nextFxEntities: LevelEntity[]) => void;

  private readonly overlayGroup: THREE.Group;
  private readonly outerRing: THREE.LineLoop;
  private readonly innerRing: THREE.LineLoop;
  private readonly outerGlowRibbon: THREE.Mesh;
  private readonly outerHaloRibbon: THREE.Mesh;
  private readonly glowCoreTexture: THREE.CanvasTexture;
  private readonly glowHaloTexture: THREE.CanvasTexture;
  private readonly stampGhost: THREE.Group;
  private readonly cavePreviewGroup: THREE.Group;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2(0, 0);
  private glowPulseTime = 0;

  private activeCategory: Exclude<WorldBuilderCategory, 'buildings'> | null = null;
  private terrainSubTab: TerrainSubTab = 'sculpt';
  private floraSubTab: FloraSubTab = 'trees';
  private floraEraseScope: FloraEraseScope = 'tab';
  private interactionMode: WorldInteractionMode = 'paint';
  private cameraMode: WorldBuilderCameraMode = 'hero';
  private walkMode = false;

  private activeTerrainBrush: TerrainBrush = 'raiseGround';
  private activeWaterBrush: 'paintWaterLake' | 'carveRiver' = 'paintWaterLake';
  private activeGeoElementId = 'largeBoulder';
  private activeFloraItemId = 'tree_oak';
  private activeWaterArchetypeId = WATER_ARCHETYPE_PRESETS[0].id;
  private activeFxTemplateId = BUILTIN_FX_EFFECT_LIBRARY[0]?.id ?? 'tpl-campfire-embers';

  private selectedWaterBodyId: string | null = null;
  private selectedCaveId: string | null = null;
  private selectedFxEntityId: string | null = null;

  private brushRadius = 6.5;
  private brushStrength = 0.72;
  private brushFalloff: TerrainBrushFalloff = 'smooth';
  private stampScale = 1.2;
  private stampRotationDeg = 0;
  private naturalBaseDressing = true;
  private caveXRay = false;
  private clayView = false;
  private rockStyle: RockScatterStyleConfig = createDefaultInGameRockStyle();
  private treeMossConfig: Required<TreeMossConfig> = createDefaultInGameTreeMossConfig();

  private workingTerrain: TerrainData;
  private workingGrassConfig: GrassFieldConfig;
  private workingCanopyEngine: StylizedCanopyConfig | undefined;
  private workingFxEntities: LevelEntity[];
  private fxRuntimeMap = new Map<string, FxEmitterRuntime>();
  private history: WorldBuilderHistoryState = createBuilderHistory(30);
  private dirtyEditCount = 0;

  // Live stroke / drag state
  private isPainting = false;
  private holdPaintTimer = 0;
  private strokeChangedTerrain = false;
  private strokeChangedScatter = false;
  private strokeChangedCaves = false;
  private strokeChangedWater = false;
  private lastStrokeX = Number.NaN;
  private lastStrokeZ = Number.NaN;
  private flattenRefHeight: number | null = null;
  private caveDragPoints: CaveStrokePoint[] = [];
  private caveDragFloorY = 2.0;
  private activeDragPayload: WorldBuilderDragPayload | null = null;
  private hoverWorldPos: [number, number, number] | null = null;

  // Detached camera rig (Bird's-Eye & Free-Cam)
  private camPivot = new THREE.Vector3(0, 4, 0);
  private camYaw = 0;
  private camPitch = 0.62;
  private camDistance = 24;

  // Reseat scatter abort controller
  private scatterReseatAbort: AbortController | null = null;

  // Subtle procedural brush feedback audio
  private audioCtx: AudioContext | null = null;
  private lastSoundMs = 0;
  private lastEraseReseatMs = 0;

  constructor(opts: InGameWorldBuilderRuntimeOptions) {
    this.scene = opts.scene;
    this.activeLevel = opts.activeLevel;
    this.customAssets = opts.customAssets;
    this.islandHandles = opts.islandHandles;
    this.activeFxRuntimes = opts.activeFxRuntimes;
    this.onStateChange = opts.onStateChange;
    this.onHeroLift = opts.onHeroLift;
    this.onToast = opts.onToast;
    this.onSyncWorldLevel = opts.onSyncWorldLevel;

    this.workingTerrain = ensureUpgradedTerrain(
      cloneTerrainForUndo(opts.activeLevel.terrain ?? ({} as TerrainData))
    );
    this.workingGrassConfig = patchGrassFieldConfig(opts.activeLevel.grass, {});
    this.workingCanopyEngine = opts.activeLevel.canopyEngine
      ? (JSON.parse(JSON.stringify(opts.activeLevel.canopyEngine)) as StylizedCanopyConfig)
      : undefined;
    if (this.workingCanopyEngine) {
      this.treeMossConfig = {
        ...this.treeMossConfig,
        placement: this.workingCanopyEngine.mossPlacement ?? this.treeMossConfig.placement,
        thickness: this.workingCanopyEngine.mossThickness ?? this.treeMossConfig.thickness,
        density: this.workingCanopyEngine.mossDensity ?? this.treeMossConfig.density,
        heightReach: this.workingCanopyEngine.mossHeightReach ?? this.treeMossConfig.heightReach,
        color: this.workingCanopyEngine.mossColor ?? this.treeMossConfig.color,
        sideAngleDeg: this.workingCanopyEngine.mossSideAngleDeg ?? this.treeMossConfig.sideAngleDeg,
        treeChance:
          typeof this.workingCanopyEngine.mossTreeChance === 'number' &&
          this.workingCanopyEngine.mossTreeChance > 0
            ? this.workingCanopyEngine.mossTreeChance
            : this.treeMossConfig.treeChance,
      };
    }
    if (!this.workingTerrain.waterBodies || this.workingTerrain.waterBodies.length === 0) {
      this.workingTerrain.waterBodies = createDefaultWaterBodies();
    }
    this.selectedWaterBodyId = this.workingTerrain.waterBodies[0]?.id ?? null;
    this.selectedCaveId = this.workingTerrain.caves?.[0]?.id ?? null;

    this.workingFxEntities = cloneFxEntitiesForUndo(
      opts.activeLevel.entities.filter((e) => e.kind === 'fxEmitter')
    );
    this.selectedFxEntityId = this.workingFxEntities[0]?.id ?? null;

    // Index already-spawned FX runtimes by entity id
    for (const rt of this.activeFxRuntimes) {
      const id = (rt as unknown as { entityId?: string }).entityId ?? rt.group.name;
      if (id) {
        this.fxRuntimeMap.set(id, rt);
      }
    }
    for (const ent of this.workingFxEntities) {
      const match = this.activeFxRuntimes.find((r) => r.group.userData?.entityId === ent.id);
      if (match) {
        this.fxRuntimeMap.set(ent.id, match);
      }
    }

    this.overlayGroup = new THREE.Group();
    this.overlayGroup.name = 'InGameWorldBuilderOverlays';
    this.glowCoreTexture = createSoftOrangeGlowTexture(true);
    this.glowHaloTexture = createSoftOrangeGlowTexture(false);
    this.outerHaloRibbon = createConformedGlowRibbonMesh(RING_SEGMENTS, this.glowHaloTexture, {
      colorHex: 0xff8524,
      opacity: 0.62,
      additive: false,
      renderOrder: 15,
    });
    this.outerGlowRibbon = createConformedGlowRibbonMesh(RING_SEGMENTS, this.glowCoreTexture, {
      colorHex: 0xffa63b,
      opacity: 0.9,
      additive: true,
      renderOrder: 16,
    });
    this.outerRing = createConformedRingLine(RING_SEGMENTS, 0xffd08a, 0.58);
    this.innerRing = createConformedRingLine(INNER_RING_SEGMENTS, 0xffb357, 0.36);
    this.outerHaloRibbon.visible = false;
    this.outerGlowRibbon.visible = false;
    this.outerRing.visible = false;
    this.innerRing.visible = false;
    this.stampGhost = buildCompositeStampGhost();
    this.cavePreviewGroup = new THREE.Group();
    this.cavePreviewGroup.name = 'InGameCavePreview';
    this.overlayGroup.add(
      this.outerHaloRibbon,
      this.outerGlowRibbon,
      this.outerRing,
      this.innerRing,
      this.stampGhost,
      this.cavePreviewGroup
    );
    this.scene.add(this.overlayGroup);
  }

  public isActive(): boolean {
    return this.activeCategory !== null;
  }

  public getActiveCategory(): Exclude<WorldBuilderCategory, 'buildings'> | null {
    return this.activeCategory;
  }

  public isWalkMode(): boolean {
    return this.walkMode;
  }

  public isCameraDetached(): boolean {
    return this.activeCategory !== null && this.cameraMode !== 'hero';
  }

  public isBirdEye(): boolean {
    return this.activeCategory !== null && this.cameraMode === 'birdEye';
  }

  public getCameraMode(): WorldBuilderCameraMode {
    return this.cameraMode;
  }

  public getDirtyEditCount(): number {
    return this.dirtyEditCount;
  }

  public getWorkingSnapshot(): WorldBuilderSessionSnapshot {
    return {
      terrain: cloneTerrainForUndo(this.workingTerrain),
      fxEntities: cloneFxEntitiesForUndo(this.workingFxEntities),
      grassConfig: { ...this.workingGrassConfig },
      canopyEngine: this.workingCanopyEngine
        ? (JSON.parse(JSON.stringify(this.workingCanopyEngine)) as StylizedCanopyConfig)
        : undefined,
    };
  }

  public markSaved(): void {
    this.dirtyEditCount = 0;
    this.emitState();
  }

  public setCategory(
    category: Exclude<WorldBuilderCategory, 'buildings'> | null,
    heroX: number,
    heroY: number,
    heroZ: number,
    camYaw: number
  ): void {
    const wasActive = this.activeCategory !== null;
    this.activeCategory = category;
    this.cancelActiveStroke();

    if (category === null) {
      this.outerHaloRibbon.visible = false;
      this.outerGlowRibbon.visible = false;
      this.outerRing.visible = false;
      this.innerRing.visible = false;
      this.stampGhost.visible = false;
      this.clearCavePreview();
      if (this.clayView) {
        this.clayView = false;
        this.islandHandles.setSceneryVisible?.(true);
      }
      if (this.caveXRay) {
        this.caveXRay = false;
        this.islandHandles.setCaveXRayMode?.(false);
      }
      this.cameraMode = 'hero';
      this.emitState();
      return;
    }

    if (!wasActive) {
      this.camPivot.set(heroX, heroY + 1.4, heroZ);
      this.camYaw = camYaw;
      this.cameraMode = 'hero';
    }

    // Choose smart default interaction mode per category
    if (category === 'fx') {
      this.interactionMode = 'stamp';
    } else if (category === 'water') {
      this.interactionMode = 'paint';
    } else if (category === 'terrain') {
      this.interactionMode = this.terrainSubTab === 'elements' ? 'stamp' : 'paint';
    } else if (category === 'flora') {
      this.interactionMode =
        this.floraSubTab === 'grass' ||
        this.activeFloraItemId.startsWith('tree_moss_') ||
        this.activeFloraItemId.endsWith('_erase')
          ? this.interactionMode === 'eraseStamp'
            ? 'eraseStamp'
            : this.activeFloraItemId.endsWith('_erase')
            ? 'eraseBrush'
            : 'paint'
          : 'stamp';
    }

    this.updateOverlayColors();
    this.emitState();
  }

  public setCameraMode(
    mode: WorldBuilderCameraMode,
    heroX: number,
    heroY: number,
    heroZ: number,
    heroCamYaw: number
  ): void {
    this.cameraMode = mode;
    if (mode === 'birdEye') {
      this.camPivot.set(heroX, heroY + 1.0, heroZ);
      this.camYaw = heroCamYaw;
      this.camPitch = 1.18;
      this.camDistance = 42;
    } else if (mode === 'freeCam') {
      this.camPivot.set(heroX, heroY + 2.2, heroZ);
      this.camYaw = heroCamYaw;
      this.camPitch = 0.48;
      this.camDistance = 20;
    }
    this.emitState();
  }

  public setWalkMode(walk: boolean): void {
    this.walkMode = walk;
    this.emitState();
  }

  public orbitCamera(deltaYaw: number, deltaPitch: number): void {
    if (!this.isCameraDetached()) return;
    this.camYaw -= deltaYaw;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + deltaPitch, 0.16, 1.42);
  }

  public panCamera(dxPx: number, dyPx: number): void {
    if (!this.isCameraDetached()) return;
    const speed = Math.max(0.035, this.camDistance * 0.0022);
    const sinY = Math.sin(this.camYaw);
    const cosY = Math.cos(this.camYaw);
    this.camPivot.x += (-cosY * dxPx - sinY * dyPx) * speed;
    this.camPivot.z += (sinY * dxPx - cosY * dyPx) * speed;
    const r = getTerrainRadius(this.workingTerrain) * 1.15;
    this.camPivot.x = THREE.MathUtils.clamp(this.camPivot.x, -r, r);
    this.camPivot.z = THREE.MathUtils.clamp(this.camPivot.z, -r, r);
    const gnd = sampleTerrainHeight(this.workingTerrain, this.camPivot.x, this.camPivot.z);
    this.camPivot.y = Math.max(gnd + 0.8, this.camPivot.y);
  }

  public flyPan(fwd: number, right: number, up: number, dt: number): void {
    if (!this.isCameraDetached()) return;
    const speed = Math.max(14, this.camDistance * 0.85) * dt;
    _camForward.set(-Math.sin(this.camYaw), 0, -Math.cos(this.camYaw)).normalize();
    _camRight.set(Math.cos(this.camYaw), 0, -Math.sin(this.camYaw)).normalize();
    this.camPivot.addScaledVector(_camForward, fwd * speed);
    this.camPivot.addScaledVector(_camRight, right * speed);
    this.camPivot.y = THREE.MathUtils.clamp(this.camPivot.y + up * speed * 0.7, -8, 400);
    const r = getTerrainRadius(this.workingTerrain) * 1.15;
    this.camPivot.x = THREE.MathUtils.clamp(this.camPivot.x, -r, r);
    this.camPivot.z = THREE.MathUtils.clamp(this.camPivot.z, -r, r);
  }

  public zoomCamera(delta: number): void {
    if (!this.isCameraDetached()) return;
    this.camDistance = THREE.MathUtils.clamp(this.camDistance + delta, 6, 115);
  }

  public focusPoint(x: number, y: number, z: number, distance = 26): void {
    if (this.cameraMode === 'hero') {
      this.cameraMode = 'freeCam';
    }
    this.camPivot.set(x, y + 1.2, z);
    this.camDistance = THREE.MathUtils.clamp(distance, 8, 90);
    this.emitState();
  }

  public getCameraPose(outPos: THREE.Vector3, outLook: THREE.Vector3): void {
    const horiz = Math.cos(this.camPitch) * this.camDistance;
    const vert = Math.sin(this.camPitch) * this.camDistance;
    outPos.set(
      this.camPivot.x + Math.sin(this.camYaw) * horiz,
      this.camPivot.y + vert,
      this.camPivot.z + Math.cos(this.camYaw) * horiz
    );
    outLook.copy(this.camPivot);
  }

  // --- UI Setters ---
  public setTerrainSubTab(tab: TerrainSubTab): void {
    this.terrainSubTab = tab;
    const isErasing = this.interactionMode === 'eraseBrush' || this.interactionMode === 'eraseStamp';
    if (tab === 'sculpt') {
      this.activeTerrainBrush = 'raiseGround';
      this.interactionMode = 'paint';
    } else if (tab === 'surface') {
      this.activeTerrainBrush = isErasing ? 'paintGrass' : 'paintRoad';
      if (!isErasing) this.interactionMode = 'paint';
    } else if (tab === 'caves') {
      this.activeTerrainBrush = 'carveCave';
      if (!isErasing) this.interactionMode = 'paint';
    } else if (tab === 'elements') {
      if (isErasing) {
        this.activeGeoElementId = 'geo_erase';
      } else {
        if (this.activeGeoElementId === 'geo_erase') this.activeGeoElementId = 'boulder';
        this.interactionMode = 'stamp';
      }
    }
    this.updateOverlayColors();
    this.emitState();
  }

  public setFloraSubTab(tab: FloraSubTab): void {
    this.floraSubTab = tab;
    const isErasing = this.interactionMode === 'eraseBrush' || this.interactionMode === 'eraseStamp';
    if (tab === 'grass') {
      if (isErasing) {
        this.activeFloraItemId = 'grass_erase';
      } else {
        this.interactionMode = 'paint';
        this.activeFloraItemId = 'grass_paint';
      }
    } else if (tab === 'trees') {
      this.activeFloraItemId = isErasing ? 'tree_erase' : 'tree_oak';
    } else if (tab === 'groundPlants') {
      this.activeFloraItemId = isErasing ? 'plant_erase' : 'bush_oak';
    } else if (tab === 'waterPlants') {
      this.activeFloraItemId = isErasing ? 'water_erase' : 'water_lilypad';
    }
    this.updateOverlayColors();
    this.emitState();
  }

  public setFloraEraseScope(scope: FloraEraseScope): void {
    this.floraEraseScope = scope;
    this.emitState();
  }

  public setInteractionMode(mode: WorldInteractionMode): void {
    this.interactionMode = mode;
    if (mode === 'eraseBrush' || mode === 'eraseStamp') {
      if (this.activeCategory === 'terrain' && this.terrainSubTab === 'elements') {
        this.activeGeoElementId = 'geo_erase';
      } else if (this.activeCategory === 'terrain' && this.terrainSubTab === 'surface') {
        this.activeTerrainBrush = 'paintGrass';
      } else if (this.activeCategory === 'flora') {
        if (this.floraSubTab === 'trees' && this.activeFloraItemId !== 'tree_moss_clear') {
          this.activeFloraItemId = 'tree_erase';
        } else if (this.floraSubTab === 'groundPlants') {
          this.activeFloraItemId = 'plant_erase';
        } else if (this.floraSubTab === 'waterPlants') {
          this.activeFloraItemId = 'water_erase';
        } else if (this.floraSubTab === 'grass') {
          this.activeFloraItemId = 'grass_erase';
        }
      }
    } else {
      if (this.activeCategory === 'terrain' && this.terrainSubTab === 'elements' && this.activeGeoElementId === 'geo_erase') {
        this.activeGeoElementId = 'boulder';
      } else if (this.activeCategory === 'flora') {
        if (this.activeFloraItemId === 'tree_erase' || this.activeFloraItemId === 'tree_moss_clear') {
          this.activeFloraItemId = 'tree_oak';
        } else if (this.activeFloraItemId === 'plant_erase') {
          this.activeFloraItemId = 'bush_oak';
        } else if (this.activeFloraItemId === 'water_erase') {
          this.activeFloraItemId = 'water_lilypad';
        } else if (this.activeFloraItemId === 'grass_erase') {
          this.activeFloraItemId = 'grass_paint';
        }
      }
    }
    this.updateOverlayColors();
    if (this.hoverWorldPos) {
      this.update3DCursor(this.hoverWorldPos[0], this.hoverWorldPos[1], this.hoverWorldPos[2]);
    }
    this.emitState();
  }

  public setActiveTerrainBrush(brush: TerrainBrush): void {
    this.activeTerrainBrush = brush;
    if (brush !== 'paintGrass' && (this.interactionMode === 'eraseBrush' || this.interactionMode === 'eraseStamp')) {
      this.interactionMode = 'paint';
    }
    this.updateOverlayColors();
    this.emitState();
  }

  public setActiveWaterBrush(brush: 'paintWaterLake' | 'carveRiver'): void {
    this.activeWaterBrush = brush;
    this.interactionMode = 'paint';
    this.updateOverlayColors();
    this.emitState();
  }

  public setActiveGeoElement(elementId: string): void {
    this.activeGeoElementId = elementId;
    if (elementId === 'geo_erase') {
      if (this.interactionMode !== 'eraseStamp') {
        this.interactionMode = 'eraseBrush';
      }
    } else if (this.interactionMode === 'eraseBrush') {
      this.interactionMode = 'paint';
    } else if (this.interactionMode === 'eraseStamp') {
      this.interactionMode = 'stamp';
    }
    this.updateOverlayColors();
    this.emitState();
  }

  public setActiveFloraItem(itemId: string): void {
    this.activeFloraItemId = itemId;
    if (
      itemId === 'tree_erase' ||
      itemId === 'plant_erase' ||
      itemId === 'water_erase' ||
      itemId === 'grass_erase'
    ) {
      if (this.interactionMode !== 'eraseStamp') {
        this.interactionMode = 'eraseBrush';
      }
    } else if (itemId.startsWith('grass_') || itemId.startsWith('tree_moss_')) {
      this.interactionMode = 'paint';
    } else if (this.interactionMode === 'eraseBrush') {
      this.interactionMode = 'paint';
    } else if (this.interactionMode === 'eraseStamp') {
      this.interactionMode = 'stamp';
    }
    this.updateOverlayColors();
    this.emitState();
  }

  public setTreeMossConfig(patch: Partial<TreeMossConfig>): void {
    this.treeMossConfig = {
      ...this.treeMossConfig,
      ...patch,
    };
    this.emitState();
  }

  public applyTreeMossToForest(): void {
    this.pushUndoSnapshot();
    const res = applyTreeMossToForestScatter(this.workingTerrain.scatter, this.treeMossConfig);
    this.workingTerrain = {
      ...this.workingTerrain,
      scatter: res.scatter,
      revision: this.workingTerrain.revision + 1,
    };
    if (this.workingCanopyEngine) {
      const chance = Math.max(0, Math.min(1, this.treeMossConfig.treeChance));
      const mode = chance <= 0.001 ? 'none' : chance >= 0.98 ? 'all' : chance >= 0.58 ? 'lots' : 'some';
      this.workingCanopyEngine = {
        ...this.workingCanopyEngine,
        mossMode: mode,
        mossTreeChance: chance,
        mossPlacement: this.treeMossConfig.placement,
        mossThickness: this.treeMossConfig.thickness,
        mossDensity: this.treeMossConfig.density,
        mossHeightReach: this.treeMossConfig.heightReach,
        mossColor: this.treeMossConfig.color,
        mossSideAngleDeg: this.treeMossConfig.sideAngleDeg,
      };
    }
    this.dirtyEditCount++;
    this.syncTerrainToActiveLevel();
    this.triggerScatterReseat();
    this.playSubtleCue('flora');
    const pct = Math.round(this.treeMossConfig.treeChance * 100);
    this.onToast(
      pct <= 0
        ? 'Cleared moss from forest trees'
        : `Applied velvety tree moss to ${res.mossyTreeCount} of ${res.totalTrees} forest trees (${pct}%)`
    );
    this.emitState();
  }

  public setActiveWaterArchetype(archetypeId: string, applyToSelected = true): void {
    this.activeWaterArchetypeId = archetypeId;
    if (applyToSelected && this.selectedWaterBodyId) {
      const archetype = WATER_ARCHETYPE_PRESETS.find((p) => p.id === archetypeId);
      if (archetype) {
        this.pushUndoSnapshot();
        const bodies = [...(this.workingTerrain.waterBodies ?? createDefaultWaterBodies())];
        const idx = bodies.findIndex((b) => b.id === this.selectedWaterBodyId);
        if (idx >= 0) {
          bodies[idx] = applyWaterArchetypeToBody(bodies[idx], archetype);
          this.workingTerrain = {
            ...this.workingTerrain,
            waterBodies: bodies,
            revision: this.workingTerrain.revision + 1,
          };
          this.syncTerrainToActiveLevel();
          this.islandHandles.updateWaterBodiesUniforms?.(bodies, this.selectedWaterBodyId);
          this.dirtyEditCount++;
          this.playSubtleCue('water');
          this.onToast(`Applied ${archetype.label} style to ${bodies[idx].name}`);
        }
      }
    }
    this.emitState();
  }

  public setActiveFxTemplate(templateId: string): void {
    this.activeFxTemplateId = templateId;
    this.interactionMode = 'stamp';
    this.updateOverlayColors();
    this.emitState();
  }

  public setBrushSettings(patch: Partial<{
    radius: number;
    strength: number;
    falloff: TerrainBrushFalloff;
    stampScale: number;
    stampRotationDeg: number;
    naturalBaseDressing: boolean;
  }>): void {
    if (patch.radius !== undefined) this.brushRadius = THREE.MathUtils.clamp(patch.radius, 1.5, 28);
    if (patch.strength !== undefined) this.brushStrength = THREE.MathUtils.clamp(patch.strength, 0.15, 1.4);
    if (patch.falloff !== undefined) this.brushFalloff = patch.falloff;
    if (patch.stampScale !== undefined) this.stampScale = THREE.MathUtils.clamp(patch.stampScale, 0.35, 4.2);
    if (patch.stampRotationDeg !== undefined) {
      this.stampRotationDeg = ((patch.stampRotationDeg % 360) + 360) % 360;
    }
    if (patch.naturalBaseDressing !== undefined) {
      this.naturalBaseDressing = patch.naturalBaseDressing;
    }
    if (this.hoverWorldPos) {
      this.update3DCursor(this.hoverWorldPos[0], this.hoverWorldPos[1], this.hoverWorldPos[2]);
    }
    this.emitState();
  }

  public rotateStamp(deltaDeg: number): void {
    this.stampRotationDeg = (((this.stampRotationDeg + deltaDeg) % 360) + 360) % 360;
    this.emitState();
  }

  public scaleStamp(delta: number): void {
    this.stampScale = THREE.MathUtils.clamp(Number((this.stampScale + delta).toFixed(2)), 0.35, 4.2);
    this.emitState();
  }

  public setRockStyle(patch: Partial<RockScatterStyleConfig>): void {
    this.rockStyle = { ...this.rockStyle, ...patch };
    this.emitState();
  }

  public setCaveXRay(enabled: boolean): void {
    this.caveXRay = enabled;
    this.islandHandles.setCaveXRayMode?.(enabled);
    this.emitState();
  }

  public setClayView(enabled: boolean): void {
    this.clayView = enabled;
    this.islandHandles.setSceneryVisible?.(!enabled);
    this.emitState();
  }

  public setActiveDragPayload(payload: WorldBuilderDragPayload | null): void {
    this.activeDragPayload = payload;
  }

  // --- Water Body Operations ---
  public selectWaterBody(id: string | null, focus = false): void {
    this.selectedWaterBodyId = id;
    const bodies = this.workingTerrain.waterBodies ?? [];
    this.islandHandles.updateWaterBodiesUniforms?.(bodies, id);
    if (focus && id) {
      const wb = bodies.find((b) => b.id === id);
      if (wb) {
        this.focusPoint(wb.center[0], IslandTerrain.waterLevel, wb.center[1], 32);
      }
    }
    this.emitState();
  }

  public addWaterBodyNear(kind: WaterBodyKind, x: number, z: number): void {
    this.pushUndoSnapshot();
    const { terrain, waterBody } = createAndCarveWaterBodyAt(
      this.workingTerrain,
      x,
      z,
      kind,
      this.activeWaterArchetypeId,
      Math.max(8, this.brushRadius * 1.35)
    );
    this.workingTerrain = terrain;
    this.selectedWaterBodyId = waterBody.id;
    this.dirtyEditCount++;
    this.commitFullTerrainAndWaterRefresh({
      x: waterBody.center[0],
      z: waterBody.center[1],
      radius: Math.max(waterBody.radiusX, waterBody.radiusZ) + 12,
      rebuildWater: true,
    });
    this.playSubtleCue('water');
    this.onToast(`Created ${waterBody.name}`);
    this.emitState();
  }

  public patchSelectedWaterBody(patch: Partial<WaterBodyConfig>, recarve = false): void {
    if (!this.selectedWaterBodyId) return;
    const bodies = [...(this.workingTerrain.waterBodies ?? createDefaultWaterBodies())];
    const idx = bodies.findIndex((b) => b.id === this.selectedWaterBodyId);
    if (idx < 0) return;

    if (recarve) {
      this.pushUndoSnapshot();
    }
    bodies[idx] = { ...bodies[idx], ...patch };
    let nextTerrain: TerrainData = {
      ...this.workingTerrain,
      waterBodies: bodies,
      revision: this.workingTerrain.revision + 1,
    };
    if (recarve) {
      nextTerrain = carveWaterBodyIntoTerrain(nextTerrain, bodies[idx]);
      nextTerrain.waterBodies = bodies;
    }
    this.workingTerrain = nextTerrain;
    this.dirtyEditCount++;
    this.syncTerrainToActiveLevel();
    if (recarve || patch.radiusX !== undefined || patch.radiusZ !== undefined || patch.width !== undefined) {
      this.commitFullTerrainAndWaterRefresh({
        x: bodies[idx].center[0],
        z: bodies[idx].center[1],
        radius: Math.max(bodies[idx].radiusX, bodies[idx].radiusZ) + 14,
        rebuildWater: true,
      });
    } else {
      this.islandHandles.updateWaterBodiesUniforms?.(bodies, this.selectedWaterBodyId);
    }
    this.emitState();
  }

  public deleteSelectedWaterBody(): void {
    if (!this.selectedWaterBodyId) return;
    const bodies = (this.workingTerrain.waterBodies ?? []).filter((b) => b.id !== this.selectedWaterBodyId);
    this.pushUndoSnapshot();
    this.workingTerrain = {
      ...this.workingTerrain,
      waterBodies: bodies,
      revision: this.workingTerrain.revision + 1,
    };
    this.selectedWaterBodyId = bodies[0]?.id ?? null;
    this.dirtyEditCount++;
    this.syncTerrainToActiveLevel();
    this.islandHandles.rebuildWaterBodiesInPlace?.(bodies, this.selectedWaterBodyId);
    this.onToast('Removed water body');
    this.emitState();
  }

  // --- Cave Operations ---
  public selectCave(id: string | null, focus = false): void {
    this.selectedCaveId = id;
    if (focus && id) {
      const cave = (this.workingTerrain.caves ?? []).find((c) => c.id === id);
      if (cave) {
        this.focusPoint(cave.x, cave.floorElevation ?? 2.0, cave.z, 26);
      }
    }
    this.emitState();
  }

  public applyCavePreset(preset: CaveSurfacePresetId): void {
    if (!this.selectedCaveId) return;
    const caves = [...(this.workingTerrain.caves ?? [])];
    const idx = caves.findIndex((c) => c.id === this.selectedCaveId);
    if (idx < 0) return;
    this.pushUndoSnapshot();
    caves[idx] = applyCavePresetToGrotto(caves[idx], preset);
    this.workingTerrain = {
      ...this.workingTerrain,
      caves,
      revision: this.workingTerrain.revision + 1,
    };
    this.dirtyEditCount++;
    this.syncTerrainToActiveLevel();
    this.islandHandles.updateCavesInPlace?.(this.activeLevel);
    this.playSubtleCue('crystal');
    this.emitState();
  }

  public patchSelectedCave(patch: Partial<CaveGrotto>): void {
    if (!this.selectedCaveId) return;
    const caves = [...(this.workingTerrain.caves ?? [])];
    const idx = caves.findIndex((c) => c.id === this.selectedCaveId);
    if (idx < 0) return;
    this.pushUndoSnapshot();
    caves[idx] = { ...caves[idx], ...patch };
    this.workingTerrain = {
      ...this.workingTerrain,
      caves,
      revision: this.workingTerrain.revision + 1,
    };
    this.dirtyEditCount++;
    this.syncTerrainToActiveLevel();
    this.islandHandles.updateCavesInPlace?.(this.activeLevel);
    this.emitState();
  }

  public deleteSelectedCave(): void {
    if (!this.selectedCaveId) return;
    const caves = (this.workingTerrain.caves ?? []).filter((c) => c.id !== this.selectedCaveId);
    this.pushUndoSnapshot();
    this.workingTerrain = {
      ...this.workingTerrain,
      caves,
      revision: this.workingTerrain.revision + 1,
    };
    this.selectedCaveId = caves[0]?.id ?? null;
    this.dirtyEditCount++;
    this.syncTerrainToActiveLevel();
    this.islandHandles.updateCavesInPlace?.(this.activeLevel);
    this.onToast('Removed cave grotto');
    this.emitState();
  }

  public runAutoSlopeWeathering(): void {
    this.pushUndoSnapshot();
    this.workingTerrain = applySlopeAutoWeathering(this.workingTerrain, 0.72);
    this.dirtyEditCount++;
    this.syncTerrainToActiveLevel();
    this.islandHandles.chunkedTerrain?.updateFromTerrain(this.workingTerrain);
    this.playSubtleCue('earth');
    this.onToast('Applied natural slope weathering to cliffs & banks');
    this.emitState();
  }

  // --- Grass Live Controls ---
  public patchGrassConfig(patch: Partial<GrassFieldConfig>): void {
    this.workingGrassConfig = patchGrassFieldConfig(this.workingGrassConfig, patch);
    this.dirtyEditCount++;
    this.syncTerrainToActiveLevel();
    if (patch.secondaryColor) {
      this.islandHandles.updateTallGrassColor?.(patch.secondaryColor);
    }
    this.islandHandles.grassSystem?.applyConfigUniforms(this.workingGrassConfig);
    this.emitState();
  }

  // --- FX Emitter Operations ---
  public selectFxEntity(id: string | null, focus = false): void {
    this.selectedFxEntityId = id;
    if (focus && id) {
      const ent = this.workingFxEntities.find((e) => e.id === id);
      if (ent) {
        const [wx, wz] = IslandTerrain.boardToWorld(ent.position);
        const gy = sampleTerrainHeight(this.workingTerrain, wx, wz);
        this.focusPoint(wx, gy + 1.5, wz, 18);
      }
    }
    this.emitState();
  }

  public spawnFxTemplateAtWorld(template: FxLibraryTemplate, x: number, z: number): void {
    this.pushUndoSnapshot();
    const baseBoard = IslandTerrain.worldToBoard(x, z);
    const layers = template.layers && template.layers.length > 0 ? template.layers : [];
    const createdEntities: LevelEntity[] = [];

    if (layers.length > 0) {
      for (let i = 0; i < layers.length; i++) {
        const layer = layers[i];
        const off = layer.offset ?? [0, 0];
        const ent = createEntity(
          'fxEmitter',
          layers.length > 1 ? `${template.name} · ${layer.nameSuffix}` : template.name,
          Number((baseBoard.x + off[0]).toFixed(4)),
          Number((baseBoard.y + off[1]).toFixed(4)),
          {
            id: `fx-ingame-${uid()}`,
            rotation: this.stampRotationDeg,
            scale: Number(((layer.scale ?? 1) * this.stampScale).toFixed(2)),
            fxEmitter: {
              ...layer.config,
              enabled: true,
              targetOffset: [...layer.config.targetOffset] as [number, number, number],
            },
          }
        );
        createdEntities.push(ent);
      }
    } else {
      createdEntities.push(
        createEntity(
          'fxEmitter',
          template.name,
          Number(baseBoard.x.toFixed(4)),
          Number(baseBoard.y.toFixed(4)),
          {
            id: `fx-ingame-${uid()}`,
            rotation: this.stampRotationDeg,
            scale: Number(this.stampScale.toFixed(2)),
            fxEmitter: createDefaultFxEmitterConfig('fire'),
          }
        )
      );
    }

    this.workingFxEntities = [...this.workingFxEntities, ...createdEntities];
    this.selectedFxEntityId = createdEntities[0].id;
    for (const ent of createdEntities) {
      this.mountFxRuntime(ent);
    }
    this.dirtyEditCount++;
    this.syncTerrainToActiveLevel();
    this.playSubtleCue('crystal');
    this.onToast(`Placed ${template.name} FX`);
    this.emitState();
  }

  public updateSelectedFxEntity(
    patch: Partial<FxEmitterConfig>,
    entityPatch?: Partial<Pick<LevelEntity, 'scale' | 'name'>>
  ): void {
    if (!this.selectedFxEntityId) return;
    const idx = this.workingFxEntities.findIndex((e) => e.id === this.selectedFxEntityId);
    if (idx < 0) return;

    const prev = this.workingFxEntities[idx];
    const nextCfg: FxEmitterConfig = {
      ...(prev.fxEmitter ?? createDefaultFxEmitterConfig('fire')),
      ...patch,
    };
    const nextEnt: LevelEntity = {
      ...prev,
      ...entityPatch,
      fxEmitter: nextCfg,
    };
    const nextList = [...this.workingFxEntities];
    nextList[idx] = nextEnt;
    this.workingFxEntities = nextList;

    const rt = this.fxRuntimeMap.get(nextEnt.id);
    if (rt) {
      rt.updateConfig(nextCfg);
      rt.group.scale.setScalar(nextEnt.scale);
    }
    this.dirtyEditCount++;
    this.syncTerrainToActiveLevel();
    this.emitState();
  }

  public deleteSelectedFxEntity(): void {
    if (!this.selectedFxEntityId) return;
    this.pushUndoSnapshot();
    const id = this.selectedFxEntityId;
    this.unmountFxRuntime(id);
    this.workingFxEntities = this.workingFxEntities.filter((e) => e.id !== id);
    this.selectedFxEntityId = this.workingFxEntities[0]?.id ?? null;
    this.dirtyEditCount++;
    this.syncTerrainToActiveLevel();
    this.onToast('Removed FX emitter');
    this.emitState();
  }

  // --- Undo / Redo ---
  public undo(): void {
    const res = popBuilderUndo(this.history, {
      terrain: this.workingTerrain,
      fxEntities: this.workingFxEntities,
    });
    if (!res.restored) return;
    this.history = res.history;
    this.applyRestoredSnapshot(res.restored);
    this.onToast('Undid last world edit');
  }

  public redo(): void {
    const res = popBuilderRedo(this.history, {
      terrain: this.workingTerrain,
      fxEntities: this.workingFxEntities,
    });
    if (!res.restored) return;
    this.history = res.history;
    this.applyRestoredSnapshot(res.restored);
    this.onToast('Redid world edit');
  }

  // --- Pointer Raycasting, Painting, Stamping & Drag-and-Drop ---
  public updatePointerNdc(ndcX: number, ndcY: number, camera: THREE.Camera): void {
    this.pointerNdc.set(ndcX, ndcY);
    if (!this.activeCategory) return;

    const hit = this.raycastWorld(camera, this.isWaterSurfaceTarget());
    if (!hit) {
      this.outerHaloRibbon.visible = false;
      this.outerGlowRibbon.visible = false;
      this.outerRing.visible = false;
      this.innerRing.visible = false;
      this.stampGhost.visible = false;
      this.hoverWorldPos = null;
      return;
    }

    this.hoverWorldPos = [hit.x, hit.y, hit.z];
    this.update3DCursor(hit.x, hit.y, hit.z);

    if (this.isPainting) {
      this.continueBrushStroke(hit.x, hit.z);
    }
  }

  public beginPrimaryPointerAction(ndcX: number, ndcY: number, camera: THREE.Camera): boolean {
    if (!this.activeCategory || this.walkMode) return false;
    this.pointerNdc.set(ndcX, ndcY);
    const hit = this.raycastWorld(camera, this.isWaterSurfaceTarget());
    if (!hit) return false;

    this.hoverWorldPos = [hit.x, hit.y, hit.z];

    // FX category -> stamp active template or erase FX
    if (this.activeCategory === 'fx') {
      if (this.interactionMode === 'eraseStamp') {
        this.eraseFxAt(hit.x, hit.z, Math.max(4.5, this.brushRadius * 0.75), true, false);
        return true;
      }
      if (this.interactionMode === 'eraseBrush') {
        this.pushUndoSnapshot();
        this.isPainting = true;
        this.holdPaintTimer = 0;
        this.strokeChangedTerrain = false;
        this.strokeChangedScatter = false;
        this.strokeChangedCaves = false;
        this.strokeChangedWater = false;
        this.lastStrokeX = Number.NaN;
        this.lastStrokeZ = Number.NaN;
        this.applyEraseBrushStep(hit.x, hit.z);
        this.update3DCursor(hit.x, sampleTerrainHeight(this.workingTerrain, hit.x, hit.z), hit.z);
        return true;
      }
      const tpl =
        BUILTIN_FX_EFFECT_LIBRARY.find((t) => t.id === this.activeFxTemplateId) ??
        BUILTIN_FX_EFFECT_LIBRARY[0];
      if (tpl) {
        this.spawnFxTemplateAtWorld(tpl, hit.x, hit.z);
      }
      return true;
    }

    // Single-click Erase Stamp mode
    if (this.interactionMode === 'eraseStamp') {
      this.eraseStampAt(hit.x, hit.z);
      return true;
    }

    // Stamp mode for Terrain Elements, Water Archetypes, or Flora
    if (this.interactionMode === 'stamp') {
      this.stampActiveAssetAt(hit.x, hit.z);
      return true;
    }

    // Continuous Erase Brush mode
    if (this.interactionMode === 'eraseBrush') {
      this.pushUndoSnapshot();
      this.isPainting = true;
      this.holdPaintTimer = 0;
      this.strokeChangedTerrain = false;
      this.strokeChangedScatter = false;
      this.strokeChangedCaves = false;
      this.strokeChangedWater = false;
      this.lastStrokeX = Number.NaN;
      this.lastStrokeZ = Number.NaN;
      this.flattenRefHeight = sampleTerrainHeight(this.workingTerrain, hit.x, hit.z);
      this.applyEraseBrushStep(hit.x, hit.z);
      this.update3DCursor(hit.x, sampleTerrainHeight(this.workingTerrain, hit.x, hit.z), hit.z);
      return true;
    }

    // Cave Spline Dragging (carveCave)
    if (this.activeCategory === 'terrain' && this.terrainSubTab === 'caves' && this.activeTerrainBrush === 'carveCave') {
      this.isPainting = true;
      this.caveDragPoints = [];
      const selected = (this.workingTerrain.caves ?? []).find((c) => c.id === this.selectedCaveId);
      const nearSelected =
        selected && Math.hypot(hit.x - selected.x, hit.z - selected.z) < 16;
      if (nearSelected) {
        this.caveDragFloorY = selected.floorElevation ?? 1.55;
      } else {
        let minNearbyY = hit.y;
        for (const dProbe of [4.5, 8.5]) {
          for (let a = 0; a < 8; a++) {
            const ang = (a / 8) * Math.PI * 2;
            const py = sampleTerrainHeight(
              this.workingTerrain,
              hit.x + Math.cos(ang) * dProbe,
              hit.z + Math.sin(ang) * dProbe
            );
            if (py > IslandTerrain.waterLevel + 0.4 && py < minNearbyY) {
              minNearbyY = py;
            }
          }
        }
        if (hit.y <= 4.4 && hit.y - minNearbyY <= 2.4) {
          this.caveDragFloorY = Math.max(IslandTerrain.waterLevel + 0.55, minNearbyY);
        } else if (hit.y <= 3.8) {
          this.caveDragFloorY = Math.max(IslandTerrain.waterLevel + 0.55, hit.y - 0.08);
        } else {
          this.caveDragFloorY = Math.max(
            IslandTerrain.waterLevel + 0.65,
            Math.min(hit.y - 2.6, 4.5)
          );
        }
      }
      this.appendCaveDragPoint(hit.x, hit.z);
      this.emitState();
      return true;
    }

    // Continuous Brush Painting (Terrain sculpt/surface/cave-paint/elements, Water carve, Flora paint/grass)
    this.pushUndoSnapshot();
    this.isPainting = true;
    this.holdPaintTimer = 0;
    this.strokeChangedTerrain = false;
    this.strokeChangedScatter = false;
    this.strokeChangedCaves = false;
    this.strokeChangedWater = false;
    this.lastStrokeX = Number.NaN;
    this.lastStrokeZ = Number.NaN;
    this.flattenRefHeight = sampleTerrainHeight(this.workingTerrain, hit.x, hit.z);

    this.applyLiveBrushStep(hit.x, hit.z);
    this.update3DCursor(hit.x, sampleTerrainHeight(this.workingTerrain, hit.x, hit.z), hit.z);
    return true;
  }

  public tickContinuousPaint(dt: number, camera: THREE.Camera): void {
    if (!this.activeCategory) return;

    // Gentle living breathing glow on the 3D brush radius outline
    if (this.outerGlowRibbon.visible) {
      this.glowPulseTime += dt;
      const pulse = 0.5 + 0.5 * Math.sin(this.glowPulseTime * 3.2);
      const coreMat = this.outerGlowRibbon.material as THREE.MeshBasicMaterial;
      const haloMat = this.outerHaloRibbon.material as THREE.MeshBasicMaterial;
      if (this.isPainting) {
        coreMat.opacity = 0.95 + pulse * 0.05;
        haloMat.opacity = 0.72 + pulse * 0.1;
      } else {
        coreMat.opacity = 0.78 + pulse * 0.16;
        haloMat.opacity = 0.52 + pulse * 0.14;
      }
    }

    if (!this.isPainting || this.walkMode) return;
    if (this.caveDragPoints.length > 0) return;

    if (this.interactionMode === 'eraseBrush') {
      const canHoldErase =
        (this.activeCategory === 'terrain' && (this.terrainSubTab === 'surface' || this.terrainSubTab === 'sculpt')) ||
        (this.activeCategory === 'flora' && this.floraSubTab === 'grass');
      if (!canHoldErase) return;

      this.holdPaintTimer += dt;
      if (this.holdPaintTimer < 0.065) return;
      this.holdPaintTimer = 0;

      const hit = this.raycastWorld(camera, this.isWaterSurfaceTarget());
      if (!hit) return;
      this.hoverWorldPos = [hit.x, hit.y, hit.z];
      this.applyEraseBrushStep(hit.x, hit.z);
      this.update3DCursor(hit.x, sampleTerrainHeight(this.workingTerrain, hit.x, hit.z), hit.z);
      return;
    }

    const brush = this.resolveCurrentPaintBrush();
    if (!brush) return;
    const isContinuousSculpt =
      brush === 'raiseGround' ||
      brush === 'lowerGround' ||
      brush === 'smoothGround' ||
      brush === 'flattenGround' ||
      brush === 'plateauCliff' ||
      brush === 'weatherErode' ||
      brush === 'paintWaterLake' ||
      brush === 'carveRiver' ||
      brush === 'paintRoad' ||
      brush.startsWith('paint') ||
      brush.startsWith('weather');
    if (!isContinuousSculpt) return;

    this.holdPaintTimer += dt;
    if (this.holdPaintTimer < 0.065) return;
    this.holdPaintTimer = 0;

    const hit = this.raycastWorld(camera, this.isWaterSurfaceTarget());
    if (!hit) return;
    this.hoverWorldPos = [hit.x, hit.y, hit.z];
    this.applyLiveBrushStep(hit.x, hit.z);
    this.update3DCursor(hit.x, sampleTerrainHeight(this.workingTerrain, hit.x, hit.z), hit.z);
  }

  public endPrimaryPointerAction(): void {
    if (!this.isPainting) return;
    this.isPainting = false;

    // Commit dragged cave tunnel spline
    if (this.caveDragPoints.length > 0) {
      const smoothedPts = resampleCaveStrokePath(this.caveDragPoints, 48);
      const res = commitCaveSplineStroke(this.workingTerrain, {
        points: smoothedPts,
        floorY: this.caveDragFloorY,
        strength: this.brushStrength,
      });
      if (res.caveId) {
        this.pushUndoSnapshot();
        this.workingTerrain = res.terrain;
        this.selectedCaveId = res.caveId || this.selectedCaveId;
        this.dirtyEditCount++;
        const firstPt = this.caveDragPoints[0];
        this.clearCavePreview();
        this.caveDragPoints = [];
        this.syncTerrainToActiveLevel();
        this.islandHandles.chunkedTerrain?.updateFromTerrain(this.workingTerrain, {
          x: firstPt.x,
          z: firstPt.z,
          radius: 35,
        });
        this.islandHandles.updateCavesInPlace?.(this.activeLevel);
        this.refreshGrassSystemInPlace();
        this.playSubtleCue('earth');
        this.onToast('Carved walkable cavern into mountain');
        this.emitState();
        return;
      } else {
        this.clearCavePreview();
        this.caveDragPoints = [];
        this.onToast('Drag across a mountain or hillside to carve a cave');
        this.emitState();
        return;
      }
    }

    // Commit deferred heavy updates once on mouse release (keeps drag at 45-60 FPS!)
    if (this.strokeChangedTerrain || this.strokeChangedWater) {
      this.islandHandles.refreshWaterDepthInPlace?.(this.workingTerrain);
      this.refreshGrassSystemInPlace();
    }
    if (this.strokeChangedWater) {
      this.islandHandles.rebuildWaterBodiesInPlace?.(
        this.workingTerrain.waterBodies,
        this.selectedWaterBodyId
      );
    }
    if (this.strokeChangedCaves) {
      this.islandHandles.updateCavesInPlace?.(this.activeLevel);
    }
    if (this.strokeChangedScatter) {
      this.triggerScatterReseat();
    }
    this.emitState();
  }

  public handleDropAtNdc(
    payload: WorldBuilderDragPayload,
    ndcX: number,
    ndcY: number,
    camera: THREE.Camera
  ): boolean {
    this.pointerNdc.set(ndcX, ndcY);
    const isWaterTarget =
      payload.kind === 'waterArchetype' ||
      payload.scatterKind === 'lilypad' ||
      payload.scatterKind === 'reed' ||
      payload.scatterKind === 'cattail';
    const hit = this.raycastWorld(camera, isWaterTarget);
    if (!hit) return false;

    this.activeDragPayload = null;
    const x = hit.x;
    const z = hit.z;

    if (payload.kind === 'fxTemplate' && payload.fxTemplateId) {
      const tpl =
        BUILTIN_FX_EFFECT_LIBRARY.find((t) => t.id === payload.fxTemplateId) ??
        BUILTIN_FX_EFFECT_LIBRARY[0];
      if (tpl) {
        this.spawnFxTemplateAtWorld(tpl, x, z);
        return true;
      }
      return false;
    }

    if (payload.kind === 'waterArchetype' && payload.waterArchetypeId) {
      this.activeWaterArchetypeId = payload.waterArchetypeId;
      this.addWaterBodyNear(payload.waterKind ?? 'lake', x, z);
      return true;
    }

    if (payload.kind === 'element' && payload.elementSpecial) {
      this.stampSpecialGeoElement(payload.elementSpecial, x, z);
      return true;
    }

    if (payload.scatterKind) {
      this.pushUndoSnapshot();
      const items = buildStampScatterItems({
        kind: payload.scatterKind,
        x,
        z,
        scale: payload.scale ?? this.stampScale,
        rotationRad: (this.stampRotationDeg * Math.PI) / 180,
        botanicalPresetId: payload.botanicalPresetId,
        customAssetId: payload.customAssetId,
        rockClass: payload.rockClass,
        rockStyle: this.rockStyle,
        naturalBaseDressing: this.naturalBaseDressing,
      });
      this.workingTerrain = {
        ...this.workingTerrain,
        scatter: [...this.workingTerrain.scatter, ...items],
        revision: this.workingTerrain.revision + 1,
      };
      this.dirtyEditCount++;
      this.syncTerrainToActiveLevel();
      this.triggerScatterReseat();
      this.playSubtleCue(payload.scatterKind === 'rock' ? 'earth' : 'flora');
      this.onToast(`Placed ${payload.label}`);
      this.emitState();
      return true;
    }

    return false;
  }

  public dispose(): void {
    this.scatterReseatAbort?.abort();
    this.clearCavePreview();
    if (this.overlayGroup.parent) {
      this.overlayGroup.parent.remove(this.overlayGroup);
    }
    this.overlayGroup.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = mesh.material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) mat.dispose();
    });
    this.glowCoreTexture.dispose();
    this.glowHaloTexture.dispose();
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
  }

  // --- Internal Helpers ---

  private isWaterSurfaceTarget(): boolean {
    if (this.activeDragPayload) {
      return (
        this.activeDragPayload.kind === 'waterArchetype' ||
        this.activeDragPayload.scatterKind === 'lilypad' ||
        this.activeDragPayload.scatterKind === 'reed' ||
        this.activeDragPayload.scatterKind === 'cattail'
      );
    }
    if (this.activeCategory === 'water') return true;
    if (this.activeCategory === 'flora' && this.floraSubTab === 'waterPlants') return true;
    return false;
  }

  private raycastWorld(camera: THREE.Camera, allowWaterPlane: boolean): THREE.Vector3 | null {
    this.raycaster.setFromCamera(this.pointerNdc, camera);
    const terrainTarget = this.islandHandles.terrainMesh ?? this.islandHandles.group;
    const hits = this.raycaster.intersectObject(terrainTarget, true);
    let terrainHit: THREE.Vector3 | null = null;
    for (let i = 0; i < hits.length; i++) {
      const obj = hits[i].object;
      if (obj.name.startsWith('InGameWorldBuilder') || obj.name.startsWith('InGameCave')) {
        continue;
      }
      terrainHit = hits[i].point;
      break;
    }

    if (allowWaterPlane) {
      const waterHit = this.raycaster.ray.intersectPlane(_waterPlane, _hitPoint);
      if (waterHit) {
        const wr = getTerrainRadius(this.workingTerrain);
        if (Math.hypot(waterHit.x, waterHit.z) <= wr * 1.05) {
          if (!terrainHit || terrainHit.y < IslandTerrain.waterLevel + 0.15) {
            return waterHit.clone();
          }
        }
      }
    }

    if (terrainHit) return terrainHit;

    // Fallback plane intersection at ground height if cursor points near island shore
    _rayOrigin.copy(this.raycaster.ray.origin);
    _rayDir.copy(this.raycaster.ray.direction);
    if (Math.abs(_rayDir.y) > 0.001) {
      const t = (IslandTerrain.baseTop - _rayOrigin.y) / _rayDir.y;
      if (t > 0 && t < 400) {
        const px = _rayOrigin.x + _rayDir.x * t;
        const pz = _rayOrigin.z + _rayDir.z * t;
        const wr = getTerrainRadius(this.workingTerrain);
        if (Math.hypot(px, pz) <= wr * 1.02) {
          const py = sampleTerrainHeight(this.workingTerrain, px, pz);
          return new THREE.Vector3(px, py, pz);
        }
      }
    }
    return null;
  }

  private update3DCursor(wx: number, wy: number, wz: number): void {
    const showStampGhost =
      this.activeDragPayload !== null ||
      (this.activeCategory === 'fx' && this.interactionMode !== 'eraseBrush') ||
      this.interactionMode === 'stamp' ||
      this.interactionMode === 'eraseStamp';

    if (showStampGhost) {
      this.outerHaloRibbon.visible = false;
      this.outerGlowRibbon.visible = false;
      this.outerRing.visible = false;
      this.innerRing.visible = false;
      this.stampGhost.visible = true;
      const isWaterPlant =
        this.activeDragPayload?.scatterKind === 'lilypad' ||
        this.activeDragPayload?.scatterKind === 'reed' ||
        this.activeDragPayload?.scatterKind === 'cattail' ||
        (this.activeCategory === 'flora' && this.floraSubTab === 'waterPlants');
      const placeY = computePlacementElevation(this.workingTerrain, wx, wz, { isWaterPlant });
      this.stampGhost.position.set(wx, placeY, wz);
      this.stampGhost.rotation.y = (this.stampRotationDeg * Math.PI) / 180;
      const isEraseStamp = !this.activeDragPayload && this.interactionMode === 'eraseStamp';
      const sc = isEraseStamp
        ? Math.max(0.95, Math.min(2.2, this.stampScale * 0.95))
        : (this.activeDragPayload?.scale ?? this.stampScale);
      this.stampGhost.scale.setScalar(
        !isEraseStamp && (this.activeDragPayload?.kind === 'waterArchetype' || this.activeCategory === 'water')
          ? Math.max(4, this.brushRadius)
          : sc
      );
      this.selectStampGhostMesh();
      return;
    }

    this.stampGhost.visible = false;
    this.outerHaloRibbon.visible = true;
    this.outerGlowRibbon.visible = true;
    this.outerRing.visible = true;
    this.innerRing.visible = true;
    const r = this.brushRadius;
    const coreHalfWidth = Math.max(0.45, Math.min(2.1, r * 0.2));
    const haloHalfWidth = Math.max(0.95, Math.min(3.8, r * 0.36));
    this.conformGlowRibbonVertices(
      this.outerHaloRibbon,
      RING_SEGMENTS,
      wx,
      wz,
      Math.max(0.12, r - haloHalfWidth),
      r + haloHalfWidth,
      wy,
      0.16
    );
    this.conformGlowRibbonVertices(
      this.outerGlowRibbon,
      RING_SEGMENTS,
      wx,
      wz,
      Math.max(0.15, r - coreHalfWidth),
      r + coreHalfWidth,
      wy,
      0.21
    );
    this.conformRingVertices(this.outerRing, RING_SEGMENTS, wx, wz, r, wy);
    this.conformRingVertices(this.innerRing, INNER_RING_SEGMENTS, wx, wz, r * 0.32, wy);
  }

  private selectStampGhostMesh(): void {
    let activeName = 'ghostRock';
    if (this.activeDragPayload) {
      if (this.activeDragPayload.kind === 'fxTemplate') activeName = 'ghostFx';
      else if (this.activeDragPayload.kind === 'waterArchetype') activeName = 'ghostWaterBasin';
      else if (this.activeDragPayload.elementSpecial) activeName = 'ghostSpire';
      else if (
        this.activeDragPayload.scatterKind === 'oak' ||
        this.activeDragPayload.scatterKind === 'pine' ||
        this.activeDragPayload.scatterKind === 'birch' ||
        this.activeDragPayload.scatterKind === 'deadTree'
      ) {
        activeName = 'ghostTree';
      } else if (
        this.activeDragPayload.scatterKind === 'lilypad' ||
        this.activeDragPayload.scatterKind === 'reed' ||
        this.activeDragPayload.scatterKind === 'cattail'
      ) {
        activeName = 'ghostWaterPlant';
      } else if (this.activeDragPayload.scatterKind === 'rock') {
        activeName = 'ghostRock';
      } else {
        activeName = 'ghostPlant';
      }
    } else if (this.interactionMode === 'eraseStamp') {
      activeName = 'ghostErase';
    } else if (this.activeCategory === 'fx') {
      activeName = 'ghostFx';
    } else if (this.activeCategory === 'water') {
      activeName = 'ghostWaterBasin';
    } else if (this.activeCategory === 'terrain') {
      activeName =
        this.activeGeoElementId === 'stalagmite' || this.activeGeoElementId === 'crystal'
          ? 'ghostSpire'
          : 'ghostRock';
    } else if (this.activeCategory === 'flora') {
      if (this.floraSubTab === 'trees') activeName = 'ghostTree';
      else if (this.floraSubTab === 'waterPlants') activeName = 'ghostWaterPlant';
      else activeName = 'ghostPlant';
    }

    for (const ch of this.stampGhost.children) {
      if (ch.name === 'ghostBaseRing') {
        ch.visible = activeName !== 'ghostWaterBasin';
        const mat = (ch as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined;
        if (mat) {
          mat.color.setHex(activeName === 'ghostErase' ? 0xf43f5e : 0xf6c166);
        }
      } else {
        ch.visible = ch.name === activeName;
      }
    }
  }

  private conformRingVertices(
    line: THREE.LineLoop,
    segments: number,
    cx: number,
    cz: number,
    radius: number,
    fallbackY: number
  ): void {
    const posAttr = line.geometry.getAttribute('position') as THREE.BufferAttribute;
    const isWater = this.activeCategory === 'water';
    for (let i = 0; i < segments; i++) {
      const ang = (i / segments) * Math.PI * 2;
      const vx = cx + Math.cos(ang) * radius;
      const vz = cz + Math.sin(ang) * radius;
      const gnd = sampleTerrainHeight(this.workingTerrain, vx, vz);
      const y = isWater
        ? Math.max(gnd, IslandTerrain.waterLevel) + 0.18
        : Number.isFinite(gnd)
        ? gnd + 0.16
        : fallbackY + 0.16;
      posAttr.setXYZ(i, vx, y, vz);
    }
    posAttr.needsUpdate = true;
  }

  private conformGlowRibbonVertices(
    ribbon: THREE.Mesh,
    segments: number,
    cx: number,
    cz: number,
    innerRadius: number,
    outerRadius: number,
    fallbackY: number,
    yOffset: number
  ): void {
    const posAttr = ribbon.geometry.getAttribute('position') as THREE.BufferAttribute;
    const isWater = this.activeCategory === 'water';
    for (let i = 0; i <= segments; i++) {
      const ang = (i / segments) * Math.PI * 2;
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);

      const ix = cx + cosA * innerRadius;
      const iz = cz + sinA * innerRadius;
      const ignd = sampleTerrainHeight(this.workingTerrain, ix, iz);
      const iy = isWater
        ? Math.max(ignd, IslandTerrain.waterLevel) + yOffset
        : Number.isFinite(ignd)
        ? ignd + yOffset
        : fallbackY + yOffset;

      const ox = cx + cosA * outerRadius;
      const oz = cz + sinA * outerRadius;
      const ognd = sampleTerrainHeight(this.workingTerrain, ox, oz);
      const oy = isWater
        ? Math.max(ognd, IslandTerrain.waterLevel) + yOffset
        : Number.isFinite(ognd)
        ? ognd + yOffset
        : fallbackY + yOffset;

      const base = i * 2;
      posAttr.setXYZ(base, ix, iy, iz);
      posAttr.setXYZ(base + 1, ox, oy, oz);
    }
    posAttr.needsUpdate = true;
  }

  private updateOverlayColors(): void {
    // Crimson/rose glow while erasing; signature soft warm orange glow while painting/sculpting
    let haloHex = 0xff7b1c;
    let coreHex = 0xffa63b;
    let lineHex = 0xffd08a;
    if (this.interactionMode === 'eraseBrush' || this.interactionMode === 'eraseStamp') {
      haloHex = 0xe11d48;
      coreHex = 0xf43f5e;
      lineHex = 0xfda4af;
    } else if (this.activeCategory === 'terrain' && this.terrainSubTab === 'caves') {
      haloHex = 0xff8c2b;
      coreHex = 0xffb85c;
      lineHex = 0xffe0a8;
    } else if (this.activeCategory === 'water') {
      haloHex = 0xff8826;
      coreHex = 0xffb24c;
      lineHex = 0xffd99e;
    } else if (this.activeCategory === 'flora') {
      haloHex = 0xff9224;
      coreHex = 0xffb84d;
      lineHex = 0xffdfa3;
    }
    (this.outerHaloRibbon.material as THREE.MeshBasicMaterial).color.setHex(haloHex);
    (this.outerGlowRibbon.material as THREE.MeshBasicMaterial).color.setHex(coreHex);
    (this.outerRing.material as THREE.LineBasicMaterial).color.setHex(lineHex);
  }

  private continueBrushStroke(x: number, z: number): void {
    if (
      this.activeCategory === 'terrain' &&
      this.terrainSubTab === 'caves' &&
      this.activeTerrainBrush === 'carveCave' &&
      this.interactionMode !== 'eraseBrush'
    ) {
      const last = this.caveDragPoints[this.caveDragPoints.length - 1];
      if (!last) {
        this.appendCaveDragPoint(x, z);
        return;
      }
      const dist = Math.hypot(x - last.x, z - last.z);
      if (dist >= 2.2) {
        const clampedX = dist > 7.5 ? last.x + ((x - last.x) * 7.5) / dist : x;
        const clampedZ = dist > 7.5 ? last.z + ((z - last.z) * 7.5) / dist : z;
        this.appendCaveDragPoint(clampedX, clampedZ);
      }
      return;
    }

    const minSpacing = Math.max(0.35, this.brushRadius * 0.12);
    if (!Number.isNaN(this.lastStrokeX) && Math.hypot(x - this.lastStrokeX, z - this.lastStrokeZ) < minSpacing) {
      return;
    }
    this.holdPaintTimer = 0;
    if (this.interactionMode === 'eraseBrush') {
      this.applyEraseBrushStep(x, z);
    } else {
      this.applyLiveBrushStep(x, z);
    }
    this.update3DCursor(x, sampleTerrainHeight(this.workingTerrain, x, z), z);
  }

  private appendCaveDragPoint(x: number, z: number): void {
    const r = Math.max(2.6, Math.min(9.5, this.brushRadius * 0.72));
    const h = Math.max(3.6, Math.min(7.0, 3.8 + this.brushRadius * 0.22));
    this.caveDragPoints.push({ x, z, radius: r, height: h, floorY: this.caveDragFloorY });

    const surfY = sampleTerrainHeight(this.workingTerrain, x, z);
    const overburden = surfY - (this.caveDragFloorY + h * 0.65);
    const colorHex = overburden > 2.2 ? 0x38bdf8 : overburden > 0.35 ? 0xf59e0b : 0x22c55e;
    const bead = new THREE.Mesh(
      new THREE.SphereGeometry(r * 0.42, 12, 10),
      new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.65,
        depthTest: false,
      })
    );
    bead.position.set(x, Math.max(this.caveDragFloorY + 1.2, surfY + 0.5), z);
    bead.renderOrder = 22;
    this.cavePreviewGroup.add(bead);
  }

  private clearCavePreview(): void {
    while (this.cavePreviewGroup.children.length > 0) {
      const ch = this.cavePreviewGroup.children[0] as THREE.Mesh;
      this.cavePreviewGroup.remove(ch);
      ch.geometry?.dispose();
      const mat = ch.material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) mat.dispose();
    }
  }

  private applyLiveBrushStep(x: number, z: number): void {
    this.lastStrokeX = x;
    this.lastStrokeZ = z;

    const brush = this.resolveCurrentPaintBrush();
    if (!brush) return;

    // For Flora paint mode on specific tree/plant/water-plant species or Tree Moss Painter
    if (this.activeCategory === 'flora' && this.floraSubTab !== 'grass') {
      if (
        this.activeFloraItemId === 'tree_moss_paint' ||
        this.activeFloraItemId === 'tree_moss_clear'
      ) {
        const isClear = this.activeFloraItemId === 'tree_moss_clear';
        const res = isClear
          ? clearTreeMossInRadius(this.workingTerrain.scatter, x, z, this.brushRadius)
          : paintTreeMossInRadius(
              this.workingTerrain.scatter,
              x,
              z,
              this.brushRadius,
              this.treeMossConfig
            );
        if (res.modifiedCount > 0) {
          this.workingTerrain = {
            ...this.workingTerrain,
            scatter: res.scatter,
            revision: this.workingTerrain.revision + 1,
          };
          this.strokeChangedScatter = true;
          this.dirtyEditCount++;
          this.syncTerrainToActiveLevel();
          this.playSubtleCue('flora');
        }
        return;
      }

      const floraMeta = this.getSelectedFloraMeta();
      if (floraMeta && floraMeta.scatterKind) {
        const count = Math.max(1, Math.min(4, Math.round(this.brushStrength * 2.5)));
        const minSpacing =
          floraMeta.tab === 'trees'
            ? 1.4
            : floraMeta.scatterKind === 'bush' || floraMeta.scatterKind === 'berryBush'
            ? 0.72
            : floraMeta.scatterKind === 'flower'
            ? 0.45
            : 0.6;
        const added: ReturnType<typeof buildStampScatterItems> = [];
        for (let i = 0; i < count; i++) {
          const ang = Math.random() * Math.PI * 2;
          const dist = Math.sqrt(Math.random()) * this.brushRadius * 0.85;
          const sx = x + Math.cos(ang) * dist;
          const sz = z + Math.sin(ang) * dist;
          const tooCloseExisting = this.workingTerrain.scatter.some(
            (item) => Math.hypot(item.x - sx, item.z - sz) < minSpacing
          );
          const tooCloseAdded = added.some(
            (item) => Math.hypot(item.x - sx, item.z - sz) < minSpacing
          );
          if (tooCloseExisting || tooCloseAdded) continue;
          const jitterScale = this.stampScale * (0.82 + Math.random() * 0.36);
          added.push(
            ...buildStampScatterItems({
              kind: floraMeta.scatterKind,
              x: sx,
              z: sz,
              scale: jitterScale,
              rotationRad: Math.random() * Math.PI * 2,
              botanicalPresetId: floraMeta.botanicalPresetId,
              customAssetId: floraMeta.customAssetId,
              naturalBaseDressing: this.naturalBaseDressing && i === 0,
            })
          );
        }
        if (added.length > 0) {
          this.workingTerrain = {
            ...this.workingTerrain,
            scatter: [...this.workingTerrain.scatter, ...added],
            revision: this.workingTerrain.revision + 1,
          };
          this.strokeChangedScatter = true;
          this.dirtyEditCount++;
          this.syncTerrainToActiveLevel();
          this.playSubtleCue('flora');
        }
        return;
      }
    }

    // Standard engine brush path (sculpt, surface paint, road, water carve, cave paint, grass paint, rock scatter)
    const nextTerrain = applyTerrainBrush(
      this.workingTerrain,
      brush,
      x,
      z,
      this.brushRadius,
      undefined,
      {
        strength: this.brushStrength,
        falloff: this.brushFalloff,
        flattenHeight: this.flattenRefHeight,
        rockConfig: this.rockStyle,
        grassPresetId: this.workingGrassConfig.presetId,
        grassZoneCode: this.workingGrassConfig.activeZoneCode,
        grassUnderlayerCoverage: this.workingGrassConfig.underlayerCoverage,
      }
    );

    if (nextTerrain === this.workingTerrain) return;
    this.workingTerrain = nextTerrain;
    this.dirtyEditCount++;
    this.syncTerrainToActiveLevel();

    const isCaveBrush = brush.startsWith('cave');
    const isWaterCarve = brush === 'paintWaterLake' || brush === 'carveRiver';
    const isScatterBrush =
      brush === 'scatterRock' ||
      brush === 'scatterTree' ||
      brush === 'scatterFlower' ||
      brush === 'scatterPlant' ||
      brush === 'paintGrassErase';

    if (isCaveBrush) {
      this.strokeChangedCaves = true;
      this.playSubtleCue('crystal');
    } else if (isScatterBrush) {
      this.strokeChangedScatter = true;
      this.playSubtleCue(brush === 'scatterRock' ? 'earth' : 'flora');
    }

    if (!isCaveBrush) {
      this.strokeChangedTerrain = true;
      this.islandHandles.chunkedTerrain?.updateFromTerrain(this.workingTerrain, {
        x,
        z,
        radius: this.brushRadius,
      });
      // Immediately update localized stylized grass blades so raised hills & painted dirt/roads show live while brushing
      this.refreshGrassSystemInPlace({ x, z, radius: this.brushRadius + 2.5 });
      // Keep hero grounded ONLY if terrain rose directly underneath the hero's own feet
      this.onHeroLift();
      this.playSubtleCue(isWaterCarve ? 'water' : 'earth');
    }

    if (isWaterCarve) {
      this.strokeChangedWater = true;
      // Auto-register a new water body when carving a fresh basin far from existing water bodies
      const bodies = this.workingTerrain.waterBodies ?? [];
      const nearest = bodies.find(
        (b) => Math.hypot(b.center[0] - x, b.center[1] - z) < Math.max(b.radiusX, b.radiusZ) + 12
      );
      if (!nearest) {
        const archetype =
          WATER_ARCHETYPE_PRESETS.find((p) => p.id === this.activeWaterArchetypeId) ??
          WATER_ARCHETYPE_PRESETS[0];
        const kind: WaterBodyKind = brush === 'carveRiver' ? 'river' : 'lake';
        const created: WaterBodyConfig = {
          id: `wb-carved-${uid()}`,
          name: `${archetype.label} ${kind === 'river' ? 'River' : 'Lake'}`,
          kind,
          center: [Number(x.toFixed(1)), Number(z.toFixed(1))],
          points:
            kind === 'river'
              ? [
                  [Number((x - 8).toFixed(1)), Number(z.toFixed(1))],
                  [Number(x.toFixed(1)), Number(z.toFixed(1))],
                  [Number((x + 8).toFixed(1)), Number(z.toFixed(1))],
                ]
              : undefined,
          radiusX: Number(Math.max(7, this.brushRadius * 1.2).toFixed(1)),
          radiusZ: Number(Math.max(6, this.brushRadius * 1.05).toFixed(1)),
          width: Number(Math.max(4.5, this.brushRadius * 0.7).toFixed(1)),
          waterLevelOffset: archetype.waterLevelOffset,
          waterColor: archetype.waterColor,
          deepMurkColor: archetype.deepMurkColor,
          opacity: archetype.opacity,
          clarity: archetype.clarity,
          murkiness: archetype.murkiness,
          depth: archetype.depth,
          foamAmount: archetype.foamAmount,
          waveSpeed: archetype.waveSpeed,
          windRipple: archetype.windRipple,
          flowSpeed: archetype.flowSpeed,
          flowAngleDeg: 25,
          bankSlope: 0.45,
          bankSmoothness: 0.72,
          shoreNoise: 0.36,
        };
        this.workingTerrain = {
          ...this.workingTerrain,
          waterBodies: [...bodies, created],
          revision: this.workingTerrain.revision + 1,
        };
        this.selectedWaterBodyId = created.id;
        this.syncTerrainToActiveLevel();
      }
    }
  }

  private stampActiveAssetAt(x: number, z: number): void {
    if (this.activeCategory === 'water') {
      const archetype =
        WATER_ARCHETYPE_PRESETS.find((p) => p.id === this.activeWaterArchetypeId) ??
        WATER_ARCHETYPE_PRESETS[0];
      this.addWaterBodyNear(archetype.defaultKind, x, z);
      return;
    }

    if (this.activeCategory === 'terrain') {
      if (this.terrainSubTab === 'elements') {
        if (this.activeGeoElementId === 'stalagmite' || this.activeGeoElementId === 'crystal') {
          this.stampSpecialGeoElement(this.activeGeoElementId, x, z);
          return;
        }
        const rockClass = (this.activeGeoElementId as RockSizeClass) || 'boulder';
        this.pushUndoSnapshot();
        const items = buildStampScatterItems({
          kind: 'rock',
          x,
          z,
          scale: this.stampScale,
          rotationRad: (this.stampRotationDeg * Math.PI) / 180,
          rockClass,
          rockStyle: this.rockStyle,
        });
        this.workingTerrain = {
          ...this.workingTerrain,
          scatter: [...this.workingTerrain.scatter, ...items],
          revision: this.workingTerrain.revision + 1,
        };
        this.dirtyEditCount++;
        this.syncTerrainToActiveLevel();
        this.triggerScatterReseat();
        this.playSubtleCue('earth');
        this.onToast('Stamped geological boulder');
        this.emitState();
        return;
      }

      // Single-click stamp for terrain sculpt brushes (e.g. Alpine Ridge, Mesa, Crag)
      this.pushUndoSnapshot();
      this.workingTerrain = applyTerrainBrush(
        this.workingTerrain,
        this.activeTerrainBrush,
        x,
        z,
        this.brushRadius,
        undefined,
        { strength: this.brushStrength, falloff: this.brushFalloff }
      );
      this.dirtyEditCount++;
      this.commitFullTerrainAndWaterRefresh({ x, z, radius: this.brushRadius + 4 });
      this.playSubtleCue('earth');
      this.emitState();
      return;
    }

    if (this.activeCategory === 'flora') {
      if (
        this.activeFloraItemId === 'tree_moss_paint' ||
        this.activeFloraItemId === 'tree_moss_clear'
      ) {
        this.pushUndoSnapshot();
        const isClear = this.activeFloraItemId === 'tree_moss_clear';
        const res = isClear
          ? clearTreeMossInRadius(this.workingTerrain.scatter, x, z, this.brushRadius)
          : paintTreeMossInRadius(
              this.workingTerrain.scatter,
              x,
              z,
              this.brushRadius,
              this.treeMossConfig
            );
        if (res.modifiedCount > 0) {
          this.workingTerrain = {
            ...this.workingTerrain,
            scatter: res.scatter,
            revision: this.workingTerrain.revision + 1,
          };
          this.dirtyEditCount++;
          this.syncTerrainToActiveLevel();
          this.triggerScatterReseat();
          this.playSubtleCue('flora');
          this.onToast(
            isClear
              ? `Cleared moss from ${res.modifiedCount} tree${res.modifiedCount === 1 ? '' : 's'}`
              : `Painted 3D moss onto ${res.modifiedCount} tree${res.modifiedCount === 1 ? '' : 's'}`
          );
          this.emitState();
        }
        return;
      }
      const meta = this.getSelectedFloraMeta();
      if (!meta || !meta.scatterKind) return;
      this.pushUndoSnapshot();
      const items = buildStampScatterItems({
        kind: meta.scatterKind,
        x,
        z,
        scale: this.stampScale,
        rotationRad: (this.stampRotationDeg * Math.PI) / 180,
        botanicalPresetId: meta.botanicalPresetId,
        customAssetId: meta.customAssetId,
        naturalBaseDressing: this.naturalBaseDressing,
      });
      this.workingTerrain = {
        ...this.workingTerrain,
        scatter: [...this.workingTerrain.scatter, ...items],
        revision: this.workingTerrain.revision + 1,
      };
      this.dirtyEditCount++;
      this.syncTerrainToActiveLevel();
      this.triggerScatterReseat();
      this.playSubtleCue(meta.isWaterPlant ? 'water' : 'flora');
      this.onToast(
        this.naturalBaseDressing && (meta.tab === 'trees')
          ? `Planted ${meta.label} with natural base dressing`
          : `Planted ${meta.label}`
      );
      this.emitState();
    }
  }

  private stampSpecialGeoElement(kind: 'stalagmite' | 'crystal', x: number, z: number): void {
    this.pushUndoSnapshot();
    const brush: TerrainBrush = kind === 'crystal' ? 'cavePaintCrystals' : 'cavePaintStalactites';
    // Try painting into nearby cave first; if outdoors, also place a styled rock/crag landmark
    const afterCave = applyTerrainBrush(this.workingTerrain, brush, x, z, Math.max(4, this.brushRadius * 0.75), undefined, {
      strength: 1.0,
    });
    if (afterCave !== this.workingTerrain) {
      this.workingTerrain = afterCave;
      this.dirtyEditCount++;
      this.syncTerrainToActiveLevel();
      this.islandHandles.updateCavesInPlace?.(this.activeLevel);
      this.playSubtleCue('crystal');
      this.onToast(`Added ${kind === 'crystal' ? 'glowing crystal vein' : 'limestone stalagmites'} inside cavern`);
      this.emitState();
      return;
    }

    // Outdoors: place a sharp sculpted crag rock spire / luminous mineral outcrop
    const items = buildStampScatterItems({
      kind: 'rock',
      x,
      z,
      scale: this.stampScale * 1.15,
      rotationRad: (this.stampRotationDeg * Math.PI) / 180,
      rockClass: 'boulder',
      rockStyle: {
        ...this.rockStyle,
        shape: 'crag',
        primaryColor: kind === 'crystal' ? '#67E8F9' : '#8A94A0',
        secondaryColor: kind === 'crystal' ? '#0E7490' : '#475569',
        pattern: kind === 'crystal' ? 'marbled' : 'stratified',
      },
    });
    this.workingTerrain = {
      ...this.workingTerrain,
      scatter: [...this.workingTerrain.scatter, ...items],
      revision: this.workingTerrain.revision + 1,
    };
    this.dirtyEditCount++;
    this.syncTerrainToActiveLevel();
    this.triggerScatterReseat();
    this.playSubtleCue('crystal');
    this.onToast(`Placed ${kind === 'crystal' ? 'luminous crystal outcrop' : 'limestone spire'}`);
    this.emitState();
  }

  private throttledLiveScatterReseat(): void {
    const now = performance.now();
    if (now - this.lastEraseReseatMs >= 240) {
      this.lastEraseReseatMs = now;
      this.triggerScatterReseat();
    }
  }

  private applyEraseBrushStep(x: number, z: number): void {
    this.lastStrokeX = x;
    this.lastStrokeZ = z;

    if (this.activeCategory === 'fx') {
      this.eraseFxAt(x, z, this.brushRadius, false, true);
      return;
    }

    if (this.activeCategory === 'water') {
      this.deleteWaterBodiesAt(x, z, this.brushRadius, false, true);
      return;
    }

    if (this.activeCategory === 'flora') {
      if (this.floraSubTab === 'grass' || this.activeFloraItemId === 'grass_erase') {
        const nextTerrain = applyTerrainBrush(
          this.workingTerrain,
          'paintGrassErase',
          x,
          z,
          this.brushRadius,
          undefined,
          { strength: this.brushStrength, falloff: this.brushFalloff }
        );
        const tallRes = eraseScatterInRadius(
          nextTerrain.scatter,
          x,
          z,
          this.brushRadius,
          (item) => item.kind === 'tallGrass'
        );
        if (nextTerrain !== this.workingTerrain || tallRes.removedCount > 0) {
          this.workingTerrain = {
            ...nextTerrain,
            scatter: tallRes.scatter,
            revision: nextTerrain.revision + (tallRes.removedCount > 0 ? 1 : 0),
          };
          this.strokeChangedTerrain = true;
          if (tallRes.removedCount > 0) {
            this.strokeChangedScatter = true;
            this.throttledLiveScatterReseat();
          }
          this.dirtyEditCount++;
          this.syncTerrainToActiveLevel();
          this.islandHandles.chunkedTerrain?.updateFromTerrain(this.workingTerrain, {
            x,
            z,
            radius: this.brushRadius,
          });
          this.refreshGrassSystemInPlace({ x, z, radius: this.brushRadius + 2.5 });
          this.playSubtleCue('flora');
        }
        return;
      }

      if (this.activeFloraItemId === 'tree_moss_clear') {
        const res = clearTreeMossInRadius(this.workingTerrain.scatter, x, z, this.brushRadius);
        if (res.modifiedCount > 0) {
          this.workingTerrain = {
            ...this.workingTerrain,
            scatter: res.scatter,
            revision: this.workingTerrain.revision + 1,
          };
          this.strokeChangedScatter = true;
          this.dirtyEditCount++;
          this.syncTerrainToActiveLevel();
          this.throttledLiveScatterReseat();
          this.playSubtleCue('flora');
        }
        return;
      }

      const res = eraseScatterInRadius(
        this.workingTerrain.scatter,
        x,
        z,
        this.brushRadius,
        (item) => matchesFloraEraseScope(item, this.floraSubTab, this.floraEraseScope)
      );
      if (res.removedCount > 0) {
        this.workingTerrain = {
          ...this.workingTerrain,
          scatter: res.scatter,
          revision: this.workingTerrain.revision + 1,
        };
        this.strokeChangedScatter = true;
        this.dirtyEditCount++;
        this.syncTerrainToActiveLevel();
        this.throttledLiveScatterReseat();
        this.playSubtleCue('flora');
      }
      return;
    }

    if (this.activeCategory === 'terrain') {
      if (this.terrainSubTab === 'elements') {
        const res = eraseScatterInRadius(
          this.workingTerrain.scatter,
          x,
          z,
          this.brushRadius,
          (item) => item.kind === 'rock'
        );
        if (res.removedCount > 0) {
          this.workingTerrain = {
            ...this.workingTerrain,
            scatter: res.scatter,
            revision: this.workingTerrain.revision + 1,
          };
          this.strokeChangedScatter = true;
          this.dirtyEditCount++;
          this.syncTerrainToActiveLevel();
          this.throttledLiveScatterReseat();
          this.playSubtleCue('earth');
        }
        return;
      }

      if (this.terrainSubTab === 'caves') {
        const caveRes = eraseCaveDetailsInRadius(this.workingTerrain, x, z, this.brushRadius);
        if (caveRes.modifiedCount > 0) {
          this.workingTerrain = caveRes.terrain;
          this.strokeChangedCaves = true;
          this.dirtyEditCount++;
          this.syncTerrainToActiveLevel();
          this.islandHandles.updateCavesInPlace?.(this.activeLevel);
          this.playSubtleCue('earth');
        }
        return;
      }

      // Surface (or Sculpt): restore meadow turf on surface or soften terrain on sculpt
      const restoreBrush: TerrainBrush =
        this.terrainSubTab === 'surface' ? 'paintGrass' : 'smoothGround';
      const nextTerrain = applyTerrainBrush(
        this.workingTerrain,
        restoreBrush,
        x,
        z,
        this.brushRadius,
        undefined,
        { strength: this.brushStrength, falloff: this.brushFalloff }
      );
      if (nextTerrain !== this.workingTerrain) {
        this.workingTerrain = nextTerrain;
        this.strokeChangedTerrain = true;
        this.dirtyEditCount++;
        this.syncTerrainToActiveLevel();
        this.islandHandles.chunkedTerrain?.updateFromTerrain(this.workingTerrain, {
          x,
          z,
          radius: this.brushRadius,
        });
        this.refreshGrassSystemInPlace({ x, z, radius: this.brushRadius + 2.5 });
        this.onHeroLift();
        this.playSubtleCue('earth');
      }
    }
  }

  private eraseStampAt(x: number, z: number): void {
    const stampPickRadius = Math.max(2.6, Math.min(8, this.brushRadius * 0.45));

    if (this.activeCategory === 'water') {
      this.deleteWaterBodiesAt(x, z, Math.max(4.5, this.brushRadius * 0.8), true, false);
      return;
    }

    if (this.activeCategory === 'flora') {
      if (this.floraSubTab === 'grass' || this.activeFloraItemId === 'grass_erase') {
        this.pushUndoSnapshot();
        const nextTerrain = applyTerrainBrush(
          this.workingTerrain,
          'paintGrassErase',
          x,
          z,
          Math.max(2.5, this.brushRadius * 0.55),
          undefined,
          { strength: Math.max(0.85, this.brushStrength), falloff: this.brushFalloff }
        );
        const tallRes = eraseScatterInRadius(
          nextTerrain.scatter,
          x,
          z,
          Math.max(2.5, this.brushRadius * 0.55),
          (item) => item.kind === 'tallGrass'
        );
        this.workingTerrain = {
          ...nextTerrain,
          scatter: tallRes.scatter,
          revision: nextTerrain.revision + 1,
        };
        this.dirtyEditCount++;
        this.commitFullTerrainAndWaterRefresh({ x, z, radius: Math.max(3, this.brushRadius * 0.65) });
        if (tallRes.removedCount > 0) this.triggerScatterReseat();
        this.playSubtleCue('flora');
        this.onToast('Cleared grass patch');
        this.emitState();
        return;
      }

      if (this.activeFloraItemId === 'tree_moss_clear') {
        this.pushUndoSnapshot();
        const res = clearTreeMossInRadius(this.workingTerrain.scatter, x, z, stampPickRadius);
        if (res.modifiedCount > 0) {
          this.workingTerrain = {
            ...this.workingTerrain,
            scatter: res.scatter,
            revision: this.workingTerrain.revision + 1,
          };
          this.dirtyEditCount++;
          this.syncTerrainToActiveLevel();
          this.triggerScatterReseat();
          this.playSubtleCue('flora');
          this.onToast(`Cleared moss from ${res.modifiedCount} tree${res.modifiedCount === 1 ? '' : 's'}`);
          this.emitState();
        }
        return;
      }

      const res = eraseClosestScatterAt(
        this.workingTerrain.scatter,
        x,
        z,
        stampPickRadius,
        (item) => matchesFloraEraseScope(item, this.floraSubTab, this.floraEraseScope)
      );
      if (!res.removedItem) {
        this.onToast('No matching flora under stamp cursor');
        return;
      }
      this.pushUndoSnapshot();
      this.workingTerrain = {
        ...this.workingTerrain,
        scatter: res.scatter,
        revision: this.workingTerrain.revision + 1,
      };
      this.dirtyEditCount++;
      this.syncTerrainToActiveLevel();
      this.triggerScatterReseat();
      this.playSubtleCue('flora');
      this.onToast(`Erased ${res.removedItem.kind}`);
      this.emitState();
      return;
    }

    if (this.activeCategory === 'terrain') {
      if (this.terrainSubTab === 'elements') {
        const res = eraseClosestScatterAt(
          this.workingTerrain.scatter,
          x,
          z,
          stampPickRadius,
          (item) => item.kind === 'rock'
        );
        if (!res.removedItem) {
          this.onToast('No rock or boulder under stamp cursor');
          return;
        }
        this.pushUndoSnapshot();
        this.workingTerrain = {
          ...this.workingTerrain,
          scatter: res.scatter,
          revision: this.workingTerrain.revision + 1,
        };
        this.dirtyEditCount++;
        this.syncTerrainToActiveLevel();
        this.triggerScatterReseat();
        this.playSubtleCue('earth');
        this.onToast('Erased rock element');
        this.emitState();
        return;
      }

      if (this.terrainSubTab === 'caves') {
        const caveRes = eraseCaveDetailsInRadius(
          this.workingTerrain,
          x,
          z,
          Math.max(3.5, this.brushRadius * 0.6)
        );
        if (caveRes.modifiedCount === 0) {
          this.onToast('No cave details under cursor');
          return;
        }
        this.pushUndoSnapshot();
        this.workingTerrain = caveRes.terrain;
        this.dirtyEditCount++;
        this.syncTerrainToActiveLevel();
        this.islandHandles.updateCavesInPlace?.(this.activeLevel);
        this.playSubtleCue('earth');
        this.onToast('Erased painted cave details');
        this.emitState();
        return;
      }

      this.pushUndoSnapshot();
      const restoreBrush: TerrainBrush =
        this.terrainSubTab === 'surface' ? 'paintGrass' : 'smoothGround';
      const stampR = Math.max(2.6, this.brushRadius * 0.6);
      this.workingTerrain = applyTerrainBrush(
        this.workingTerrain,
        restoreBrush,
        x,
        z,
        stampR,
        undefined,
        { strength: Math.max(0.85, this.brushStrength), falloff: this.brushFalloff }
      );
      this.dirtyEditCount++;
      this.commitFullTerrainAndWaterRefresh({ x, z, radius: stampR + 2 });
      this.playSubtleCue('earth');
      this.onToast(this.terrainSubTab === 'surface' ? 'Restored meadow surface' : 'Smoothed terrain spot');
      this.emitState();
    }
  }

  private eraseFxAt(
    x: number,
    z: number,
    radius: number,
    singleClosestOnly: boolean,
    skipUndoSnapshot = false
  ): void {
    if (this.workingFxEntities.length === 0) {
      if (singleClosestOnly) this.onToast('No FX emitters placed');
      return;
    }

    const r = Math.max(2.5, radius);
    const matches: { id: string; name: string; dist: number }[] = [];
    for (const ent of this.workingFxEntities) {
      const [ex, ez] = IslandTerrain.boardToWorld(ent.position);
      const hitDist = singleClosestOnly ? Math.max(r, ent.scale * 2.2) : r;
      const d = Math.hypot(ex - x, ez - z);
      if (d <= hitDist) {
        matches.push({ id: ent.id, name: ent.name, dist: d });
      }
    }

    if (matches.length === 0) {
      if (singleClosestOnly) this.onToast('No FX emitter under cursor');
      return;
    }

    if (!skipUndoSnapshot) {
      this.pushUndoSnapshot();
    }

    const toRemoveIds = new Set<string>(
      singleClosestOnly
        ? [matches.sort((a, b) => a.dist - b.dist)[0].id]
        : matches.map((m) => m.id)
    );

    for (const id of toRemoveIds) {
      this.unmountFxRuntime(id);
    }
    this.workingFxEntities = this.workingFxEntities.filter((e) => !toRemoveIds.has(e.id));
    if (this.selectedFxEntityId && toRemoveIds.has(this.selectedFxEntityId)) {
      this.selectedFxEntityId = this.workingFxEntities[0]?.id ?? null;
    }
    this.dirtyEditCount++;
    this.syncTerrainToActiveLevel();
    this.playSubtleCue('crystal');
    if (singleClosestOnly) {
      this.onToast(`Erased ${matches[0].name} FX`);
    }
    this.emitState();
  }

  private deleteWaterBodiesAt(
    x: number,
    z: number,
    radius: number,
    singleClosestOnly: boolean,
    skipUndoSnapshot = false
  ): void {
    const bodies = this.workingTerrain.waterBodies ?? [];
    if (bodies.length === 0) {
      if (singleClosestOnly) this.onToast('No water bodies to erase');
      return;
    }

    const matches: { id: string; name: string; dist: number }[] = [];
    for (const wb of bodies) {
      const distCenter = Math.hypot(wb.center[0] - x, wb.center[1] - z);
      let minDist = distCenter;
      if (wb.points && wb.points.length > 0) {
        for (const [px, pz] of wb.points) {
          minDist = Math.min(minDist, Math.hypot(px - x, pz - z));
        }
      }
      const hitReach = Math.max(wb.radiusX, wb.radiusZ, wb.width ?? 6) * 0.9 + radius;
      if (minDist <= hitReach) {
        matches.push({ id: wb.id, name: wb.name, dist: minDist });
      }
    }

    if (matches.length === 0) {
      if (singleClosestOnly) this.onToast('No water body under cursor');
      return;
    }

    if (!skipUndoSnapshot) {
      this.pushUndoSnapshot();
    }

    const removeIds = new Set<string>(
      singleClosestOnly
        ? [matches.sort((a, b) => a.dist - b.dist)[0].id]
        : matches.map((m) => m.id)
    );
    const nextBodies = bodies.filter((b) => !removeIds.has(b.id));
    this.workingTerrain = {
      ...this.workingTerrain,
      waterBodies: nextBodies,
      revision: this.workingTerrain.revision + 1,
    };
    if (this.selectedWaterBodyId && removeIds.has(this.selectedWaterBodyId)) {
      this.selectedWaterBodyId = nextBodies[0]?.id ?? null;
    }
    this.dirtyEditCount++;
    this.syncTerrainToActiveLevel();
    this.islandHandles.rebuildWaterBodiesInPlace?.(nextBodies, this.selectedWaterBodyId);
    this.playSubtleCue('water');
    if (singleClosestOnly) {
      this.onToast(`Removed ${matches[0].name}`);
    }
    this.emitState();
  }

  private resolveCurrentPaintBrush(): TerrainBrush | null {
    if (this.activeCategory === 'terrain') {
      if (this.terrainSubTab === 'elements') {
        if (this.activeGeoElementId === 'stalagmite') return 'cavePaintStalactites';
        if (this.activeGeoElementId === 'crystal') return 'cavePaintCrystals';
        return 'scatterRock';
      }
      return this.activeTerrainBrush;
    }
    if (this.activeCategory === 'water') {
      return this.activeWaterBrush;
    }
    if (this.activeCategory === 'flora') {
      if (this.floraSubTab === 'grass') {
        if (this.activeFloraItemId === 'grass_tall') return 'paintTallGrass';
        if (this.activeFloraItemId === 'grass_erase') return 'paintGrassErase';
        return 'paintGrass';
      }
      return 'scatterPlant';
    }
    return null;
  }

  private getSelectedFloraMeta(): {
    label: string;
    tab: FloraSubTab;
    scatterKind?: ScatterItem['kind'];
    botanicalPresetId?: string;
    customAssetId?: string;
    isWaterPlant?: boolean;
  } | null {
    const id = this.activeFloraItemId;
    if (id.startsWith('custom:')) {
      const assetId = id.slice('custom:'.length);
      const asset = this.customAssets.find((a) => a.id === assetId);
      if (!asset) return null;
      const scatterKind: ScatterItem['kind'] =
        asset.plantSubKind === 'flower'
          ? 'flower'
          : asset.plantSubKind === 'bush' || asset.bushRecipe
          ? 'bush'
          : 'plant';
      return {
        label: asset.name,
        tab: 'groundPlants',
        scatterKind,
        customAssetId: asset.id,
        isWaterPlant: false,
      };
    }

    const catalogMatch = IN_GAME_FLORA_CATALOG.find((item) => item.id === id);
    if (!catalogMatch || !catalogMatch.scatterKind) return null;
    return {
      label: catalogMatch.label,
      tab: catalogMatch.tab,
      scatterKind: catalogMatch.scatterKind,
      botanicalPresetId: catalogMatch.botanicalPresetId,
      isWaterPlant: catalogMatch.isWaterPlant,
    };
  }

  private pushUndoSnapshot(): void {
    this.history = pushBuilderHistory(this.history, {
      terrain: this.workingTerrain,
      fxEntities: this.workingFxEntities,
      grassConfig: this.workingGrassConfig,
      canopyEngine: this.workingCanopyEngine,
    });
  }

  private applyRestoredSnapshot(snap: WorldBuilderSessionSnapshot): void {
    this.workingTerrain = ensureUpgradedTerrain(cloneTerrainForUndo(snap.terrain));
    if (snap.grassConfig) {
      this.workingGrassConfig = { ...snap.grassConfig };
    }
    if (snap.canopyEngine) {
      this.workingCanopyEngine = JSON.parse(JSON.stringify(snap.canopyEngine)) as StylizedCanopyConfig;
    }
    // Reconcile FX runtimes
    const nextIds = new Set(snap.fxEntities.map((e) => e.id));
    for (const [id] of Array.from(this.fxRuntimeMap.entries())) {
      if (!nextIds.has(id)) {
        this.unmountFxRuntime(id);
      }
    }
    this.workingFxEntities = cloneFxEntitiesForUndo(snap.fxEntities);
    for (const ent of this.workingFxEntities) {
      if (!this.fxRuntimeMap.has(ent.id)) {
        this.mountFxRuntime(ent);
      } else if (ent.fxEmitter) {
        const rt = this.fxRuntimeMap.get(ent.id)!;
        rt.updateConfig(ent.fxEmitter);
        rt.group.scale.setScalar(ent.scale);
      }
    }
    this.syncTerrainToActiveLevel();
    this.islandHandles.chunkedTerrain?.updateFromTerrain(this.workingTerrain);
    this.islandHandles.refreshWaterDepthInPlace?.(this.workingTerrain);
    this.islandHandles.rebuildWaterBodiesInPlace?.(
      this.workingTerrain.waterBodies,
      this.selectedWaterBodyId
    );
    this.islandHandles.updateCavesInPlace?.(this.activeLevel);
    this.islandHandles.grassSystem?.applyConfigUniforms(this.workingGrassConfig);
    this.refreshGrassSystemInPlace();
    this.triggerScatterReseat();
    this.emitState();
  }

  private commitFullTerrainAndWaterRefresh(opts: {
    x: number;
    z: number;
    radius: number;
    rebuildWater?: boolean;
  }): void {
    this.syncTerrainToActiveLevel();
    this.islandHandles.chunkedTerrain?.updateFromTerrain(this.workingTerrain, {
      x: opts.x,
      z: opts.z,
      radius: opts.radius,
    });
    this.islandHandles.refreshWaterDepthInPlace?.(this.workingTerrain);
    if (opts.rebuildWater) {
      this.islandHandles.rebuildWaterBodiesInPlace?.(
        this.workingTerrain.waterBodies,
        this.selectedWaterBodyId
      );
    }
    this.refreshGrassSystemInPlace({ x: opts.x, z: opts.z, radius: opts.radius });
    this.onHeroLift();
  }

  private syncTerrainToActiveLevel(): void {
    this.activeLevel.terrain = this.workingTerrain;
    this.activeLevel.grass = { ...this.workingGrassConfig };
    if (this.workingCanopyEngine) {
      this.activeLevel.canopyEngine = JSON.parse(
        JSON.stringify(this.workingCanopyEngine)
      ) as StylizedCanopyConfig;
    }
    const nonFx = this.activeLevel.entities.filter((e) => e.kind !== 'fxEmitter');
    this.activeLevel.entities = [...nonFx, ...this.workingFxEntities];
    this.onSyncWorldLevel(this.workingTerrain, this.workingFxEntities);
  }

  private refreshGrassSystemInPlace(brushArea?: { x: number; z: number; radius: number }): void {
    const gs = this.islandHandles.grassSystem;
    if (!gs) return;
    gs.updateTerrainData(this.workingTerrain, brushArea);
  }

  private triggerScatterReseat(): void {
    this.scatterReseatAbort?.abort();
    const ctrl = new AbortController();
    this.scatterReseatAbort = ctrl;
    this.islandHandles.reseatScatterInPlace?.(this.activeLevel, this.customAssets, ctrl.signal).catch(() => {});
  }

  private mountFxRuntime(ent: LevelEntity): void {
    const rt = new FxEmitterRuntime(
      ent.fxEmitter ?? createDefaultFxEmitterConfig('fire'),
      ent.id,
      false
    );
    const [wx, wz] = IslandTerrain.boardToWorld(ent.position);
    const gy = sampleTerrainHeight(this.workingTerrain, wx, wz);
    rt.group.position.set(wx, gy + (ent.fxEmitter?.elevationY ?? 0), wz);
    rt.group.scale.setScalar(ent.scale);
    rt.group.rotation.y = (ent.rotation * Math.PI) / 180;
    rt.group.userData.entityId = ent.id;
    this.scene.add(rt.group);
    this.activeFxRuntimes.push(rt);
    this.fxRuntimeMap.set(ent.id, rt);
  }

  private unmountFxRuntime(id: string): void {
    const rt = this.fxRuntimeMap.get(id);
    if (!rt) return;
    if (rt.group.parent) {
      rt.group.parent.remove(rt.group);
    }
    rt.dispose();
    const idx = this.activeFxRuntimes.indexOf(rt);
    if (idx >= 0) {
      this.activeFxRuntimes.splice(idx, 1);
    }
    this.fxRuntimeMap.delete(id);
  }

  private cancelActiveStroke(): void {
    this.isPainting = false;
    this.caveDragPoints = [];
    this.clearCavePreview();
  }

  private playSubtleCue(kind: 'earth' | 'water' | 'flora' | 'crystal'): void {
    const now = performance.now();
    if (now - this.lastSoundMs < 130) return;
    this.lastSoundMs = now;
    try {
      const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;
      if (!this.audioCtx) {
        this.audioCtx = new AudioCtor();
      }
      if (this.audioCtx.state === 'suspended') return;
      const t0 = this.audioCtx.currentTime;
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();
      if (kind === 'earth') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(110 + Math.random() * 25, t0);
        osc.frequency.exponentialRampToValueAtTime(62, t0 + 0.085);
        gain.gain.setValueAtTime(0.04, t0);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.09);
      } else if (kind === 'water') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(340 + Math.random() * 90, t0);
        osc.frequency.exponentialRampToValueAtTime(520, t0 + 0.095);
        gain.gain.setValueAtTime(0.032, t0);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.1);
      } else if (kind === 'flora') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(260 + Math.random() * 60, t0);
        osc.frequency.exponentialRampToValueAtTime(420, t0 + 0.07);
        gain.gain.setValueAtTime(0.03, t0);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.075);
      } else {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(640 + Math.random() * 140, t0);
        osc.frequency.exponentialRampToValueAtTime(920, t0 + 0.14);
        gain.gain.setValueAtTime(0.028, t0);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.15);
      }
      osc.connect(gain);
      gain.connect(this.audioCtx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.16);
    } catch {
      // Ignore audio errors on headless/restricted environments
    }
  }

  public emitState(): void {
    const defaultGrass: GrassFieldConfig = {
      ...this.workingGrassConfig,
    };

    this.onStateChange({
      activeCategory: this.activeCategory,
      terrainSubTab: this.terrainSubTab,
      floraSubTab: this.floraSubTab,
      floraEraseScope: this.floraEraseScope,
      interactionMode: this.interactionMode,
      cameraMode: this.cameraMode,
      walkMode: this.walkMode,
      activeTerrainBrush: this.activeTerrainBrush,
      activeWaterBrush: this.activeWaterBrush,
      activeGeoElementId: this.activeGeoElementId,
      activeFloraItemId: this.activeFloraItemId,
      activeWaterArchetypeId: this.activeWaterArchetypeId,
      activeFxTemplateId: this.activeFxTemplateId,
      selectedWaterBodyId: this.selectedWaterBodyId,
      selectedCaveId: this.selectedCaveId,
      selectedFxEntityId: this.selectedFxEntityId,
      brushRadius: this.brushRadius,
      brushStrength: this.brushStrength,
      brushFalloff: this.brushFalloff,
      stampScale: this.stampScale,
      stampRotationDeg: this.stampRotationDeg,
      naturalBaseDressing: this.naturalBaseDressing,
      caveXRay: this.caveXRay,
      clayView: this.clayView,
      rockStyle: this.rockStyle,
      treeMossConfig: { ...this.treeMossConfig },
      canUndo: this.history.undoStack.length > 0,
      canRedo: this.history.redoStack.length > 0,
      dirtyEditCount: this.dirtyEditCount,
      waterBodies: [...(this.workingTerrain.waterBodies ?? [])],
      caves: [...(this.workingTerrain.caves ?? [])],
      fxEntities: [...this.workingFxEntities],
      grassConfig: defaultGrass,
      hoverWorldPos: this.hoverWorldPos,
      isCarvingCave: this.caveDragPoints.length > 0,
    });
  }
}

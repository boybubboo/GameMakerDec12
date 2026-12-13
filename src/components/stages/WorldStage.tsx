import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Box,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CloudFog,
  CloudSun,
  Compass,
  Crosshair,
  Eraser,
  Eye,
  Film,
  Flashlight,
  Gamepad2,
  Globe,
  Hammer,
  Layers,
  Lock,
  Map as MapIcon,
  MapPin,
  Mountain,
  MousePointer2,
  Move,
  Music,
  Palette,
  Plus,
  RotateCcw,
  RotateCw,
  Route,
  Scaling,
  Search,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Spline,
  Sprout,
  Sun,
  Trash2,
  Trees,
  Unlock,
  User,
  Users,
  Waves,
  Wind,
  X,
} from 'lucide-react';
import {
  BUILTIN_FX_EFFECT_LIBRARY,
  createCustomFxTemplate,
  FX_LIBRARY_UPDATED_EVENT,
  loadCustomFxTemplates,
  saveCustomFxTemplates,
  type FxLibraryTemplate,
} from '../../data/fxEffectLibrary';
import { createDefaultFxEmitterConfig } from '../../data/fxEmitterPresets';
import {
  CameraModes,
  CompleteConditions,
  EntityKindMeta,
  EnvironmentTypes,
  MusicMoodOptions,
  StorybookThemeCatalog,
  VistaPropKinds,
  createEntity,
  defaultStorybookConfig,
} from '../../data/registries';
import { BUILDING_STYLE_PACKS } from '../../data/cottageBuildingCatalog';
import { defaultPlayerBuildingConfig, type BuildingStylePackId, type PlayerBuildingEconomyMode } from '../../types/maker';
import { DEFAULT_ROGUELIKE_CONFIG } from '../../data/roguelikeEngine';
import {
  DUNGEON_FLOOR_STYLE_META,
  DUNGEON_PROP_STYLE_META,
  DUNGEON_THEME_PRESETS,
  DUNGEON_TRAP_STYLE_META,
  DUNGEON_WALL_STYLE_META,
  DungeonGenerator,
  applyDungeonStyleToLevel,
  resolveDungeonStyle,
} from '../../services/DungeonGenerator';
import type { MakerStore } from '../../store/useMakerStore';
import {
  setContextualAiPanelOpen,
  useContextualAiPanelState,
} from '../../ai/studioBridge';
import { ContextualAiPanel } from '../ai/ContextualAiModal';
import type {
  BuildingBlockConfig,
  BuildingMaterialId,
  BuildingShapeId,
  CameraMode,
  CarPresetId,
  CurveGuideConfig,
  CurveGuidePresetId,
  DoorConfig,
  DriverTypeId,
  DrivingCameraView,
  DrivingPhysicsId,
  DungeonFloorStyle,
  DungeonPropStyle,
  DungeonTrapStyle,
  DungeonWallStyle,
  EntityKind,
  EnvironmentType,
  GameplayMode,
  LevelEntity,
  PlatformerModuleId,
  PropPresetId,
  RpgLootMode,
  RpgPathStyle,
  RpgScenarioId,
  SideScrollerLayoutStyle,
  SideScrollerThemeId,
  StorybookThemeId,
  TerrainBrush,
  TerrainTextureSlotId,
  VehicleCustomSpec,
  VehicleRoofStyle,
  VehicleWheelStyle,
  VehicleWingStyle,
  ViewportTool,
  VistaPropItem,
  VistaPropKind,
  WorldDomainId,
} from '../../types/maker';
import { HERO_START_ENTITY_ID } from '../../types/maker';
import {
  CAR_PRESETS,
  DRIVING_CAMERA_VIEWS,
  DRIVING_PHYSICS_PRESETS,
  DRIVER_TYPES,
} from '../../three/gameplay/vehicleModels';
import {
  BUILDING_MATERIALS,
  BUILDING_SHAPES,
  DEFAULT_DOOR_CONFIG,
  getBuildingShapeBaseSize,
} from '../../three/architecture/buildingBlocks';
import {
  getActiveFlowerVariantKeys,
  getActivePlantVariantKeys,
  resolveFloraScatterSettings,
} from '../../three/world/rockBuilder';
import {
  computeCurveLength,
  createCurvePresetPoints,
  createDefaultCurveGuide,
  sampleCurveTransforms,
} from '../../three/rendering/curveGuide';
import {
  createDefaultWaterBodies,
  createInitialTerrain,
  createSideScrollerPresetConfig,
  getEnvironmentType,
  getSideScrollerConfig,
  getSideScrollerThemeLayers,
  levelBoardToWorld,
  levelWorldToBoard,
  resolveTexturePaletteSettings,
  sampleTerrainHeight,
  uid,
} from '../../utils/terrain';
import { WORLD_TERRAIN_YELLOW } from '../../utils/world/worldMap';
import {
  type AtmosphereSectionId,
  publishGuidanceHint,
} from '../../utils/storage/editorPrefs';
import { AssetThumbnail } from '../ui/AssetThumbnail';
import { ChatBubbleStudioModal } from '../character/ChatBubbleStudioModal';
import { DialogueVoiceEditor } from '../character/DialogueVoiceEditor';
import { FieldLabel } from '../ui/MakerUI';
import { FxLibraryPanel } from '../world/FxLibraryPanel';
import { LevelMapModal } from '../world/LevelMapModal';
import { Overview2DPainter, type Painter2DTool } from '../world/Overview2DPainter';
import { PlatformerKitPanel } from '../world/PlatformerKitPanel';
import { PLATFORMER_MODULE_MAP, createPlatformerModuleEntity } from '../../data/platformerCatalog';
import {
  type ActiveBlockToolAdjustments,
  WorldDomainInspector,
} from '../world/WorldDomainInspector';
import { BuildingStylePickerDrawer } from '../play/BuildingStylePickerDrawer';
import { setBuildingStyleLock, useBuildingStyleLock } from '../../ai/buildingStyleLock';
import type { BridgePieceKind } from '../../utils/terrain/roadBridges';
import { LeftAssetsPanel, MAKER_ASSET_DRAG_MIME } from '../world/LeftAssetsPanel';
import { AtmospherePreviewViewport } from '../world/AtmospherePreviewViewport';
import {
  BuildingHouseIcon,
  CharacterShapeIcon,
  MAKER_HERO_DRAG_MIME,
  PropChairIcon,
  getEntityMarkerKey,
  isBuildingEntity,
  isCharacterEntityKind,
} from '../world/castSymbolUtils';
import {
  DrawnAddIslandIcon,
  DrawnBrushModeIcon,
  DrawnClearTintIcon,
  DrawnCube3DIcon,
  DrawnFlagLandIcon,
  DrawnMap2DIcon,
  DrawnOceanEraseIcon,
  DrawnPaintLandIcon,
  DrawnPanModeIcon,
  DrawnPickHandIcon,
  DrawnRocketPlayIcon,
  DrawnRotateModeIcon,
  DrawnWorldIcon,
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../world/DrawnWorldIcons';
import {
  FriendlyPointHand,
  PaintLandsRightPanel,
  PaintWorldRightPanel,
  SKEUO_CHROME_BAR,
  SKEUO_LIGHT_PANEL,
  SKEUO_YELLOW_SPOTLIGHT,
  SkeuoHoverTip,
  SkeuoToolButton,
  WorldGuideCard,
  type WorldBuildStep,
  type WorldGuideBounds,
  type WorldGuideCopy,
} from '../world/WorldBuilderGuide';
import { CharacterOrCreaturePortalModal } from '../character/CharacterOrCreaturePortalModal';
import { WorldViewport3D } from '../world/WorldViewport3D';

const DropKinds: EntityKind[] = [
  'pickup',
  'baddie',
  'npc',
  'treasure',
  'key',
  'door',
  'trap',
  'puzzle',
  'platform',
  'prop',
  'scenery',
  'light',
  'fxEmitter',
  'checkpoint',
];

const SLOT_TO_TERRAIN_BRUSH: Record<TerrainTextureSlotId, TerrainBrush> = {
  grass: 'paintGrass',
  dirt: 'paintDirt',
  soil: 'paintClumpyDirt',
  sand: 'paintSand',
  rocks: 'paintRock',
  snow: 'paintSnow',
  cracks: 'weatherCracks',
  pebbles: 'paintCobble',
  moss: 'paintMoss',
  leaves: 'paintLeaves',
};

export const WorldStage: React.FC<{ store: MakerStore }> = ({ store }) => {
  const { currentProject, currentLevel, currentEntity } = store;
  const [bridgePickActive, setBridgePickActive] = useState(false);
  const [bridgePickKind, setBridgePickKind] = useState<BridgePieceKind>('ropeSlatBridge');
  const [bridgeAnchorStart, setBridgeAnchorStart] = useState<[number, number, number] | null>(null);
  const [worldStyleDrawerOpen, setWorldStyleDrawerOpen] = useState(false);
  const worldStyleLock = useBuildingStyleLock();
  const tool = store.worldTool;
  const setTool = store.setWorldTool;
  const brush = store.terrainBrush;
  const setBrush = store.setTerrainBrush;
  const lastPaintBrushRef = useRef<TerrainBrush>('paintGrass');
  useEffect(() => {
    if (brush !== 'eraseTexture') {
      lastPaintBrushRef.current = brush;
    }
  }, [brush]);
  const isWorldMapDockActive =
    (currentLevel ? getEnvironmentType(currentLevel) : 'openWorld') === 'openWorld' &&
    store.worldEditorScope === 'worldMap';
  const brushRadius = isWorldMapDockActive
    ? store.worldMapBrushRadius
    : store.terrainBrushRadius;
  const setBrushRadius = isWorldMapDockActive
    ? store.setWorldMapBrushRadius
    : store.setTerrainBrushRadius;
  const scatterAssetId = store.terrainScatterAssetId;
  const setScatterAssetId = store.setTerrainScatterAssetId;

  const [dropKind, setDropKind] = useState<EntityKind>('treasure');
  const [dropCustomAssetId, setDropCustomAssetId] = useState<string>('');
  const [addPaletteMode, setAddPaletteMode] = useState<'blocks' | 'entities'>('blocks');
  const [activeBuildShape, setActiveBuildShape] = useState<BuildingShapeId | 'door' | 'rusticDoor'>(
    'wallCube'
  );
  const [activeBuildMaterial, setActiveBuildMaterial] = useState<BuildingMaterialId>('hewnStone');
  const [keepToolAdjustments, setKeepToolAdjustments] = useState(false);
  const [activeBlockAdjustments, setActiveBlockAdjustments] = useState<ActiveBlockToolAdjustments>({
    rotation: 0,
    scale: 1,
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
    edgeWear: 0,
  });

  const [showingMap, setShowingMap] = useState(false);
  const [landMenuOpen, setLandMenuOpen] = useState(false);
  const [scratchMenuOpen, setScratchMenuOpen] = useState(false);
  const [quickLandName, setQuickLandName] = useState('');
  const [newObjective, setNewObjective] = useState('');
  const [contentsSearch, setContentsSearch] = useState('');
  const [showLevelSettings, setShowLevelSettings] = useState(false);
  const [fxBurstSignal, setFxBurstSignal] = useState<{ entityId: string; nonce: number } | null>(
    null
  );
  const [cameraPresetRequest, setCameraPresetRequest] = useState<{
    preset: 'iso' | 'top' | 'north' | 'east';
    nonce: number;
  } | null>(null);

  const [worldMapSelectMode, setWorldMapSelectMode] = useState(false);
  const [cameraNavMode, setCameraNavMode] = useState<'brush' | 'pan' | 'rotate'>('brush');
  const [immerseActive, setImmerseActive] = useState(false);
  const [immerseViewMode, setImmerseViewMode] = useState<'pov' | 'follow'>('pov');
  const [immerseTorchOn, setImmerseTorchOn] = useState(false);
  const [rightSheetOpen, setRightSheetOpen] = useState(true);
  const [railPanelMode, setRailPanelMode] = useState<'inspector' | 'assets' | 'scene'>('inspector');
  const [lastTerrainDomain, setLastTerrainDomain] = useState<WorldDomainId>('mountains');
  const [atmosphereSection, setAtmosphereSection] = useState<AtmosphereSectionId>('skyTime');
  const [land2DToolOverride, setLand2DToolOverride] = useState<Painter2DTool | null>(null);
  const [land2DBrushRadius, setLand2DBrushRadius] = useState<number>(11);
  const [worldBuildStep, setWorldBuildStep] = useState<WorldBuildStep>(() =>
    store.worldEditorScope === 'worldMap' ? 'paintWorld' : 'shapeLand'
  );
  const [guideCollapsed, setGuideCollapsed] = useState(false);
  const [guideBounds, setGuideBounds] = useState<WorldGuideBounds>({
    left: 12,
    top: 12,
    right: 310,
    bottom: 380,
    containerWidth: 1280,
    containerHeight: 800,
  });
  const [hasPaintedInStep1, setHasPaintedInStep1] = useState(false);
  const [hasUsedOceanInStep1, setHasUsedOceanInStep1] = useState(false);
  const [hasCustomizedLandInStep2, setHasCustomizedLandInStep2] = useState(false);
  const [hasShapedLandInStep3, setHasShapedLandInStep3] = useState(false);
  const [hasPaintedMountainsInStep3, setHasPaintedMountainsInStep3] = useState(false);
  const [hasPaintedWaterInStep3, setHasPaintedWaterInStep3] = useState(false);
  const [rightControlsCalloutDismissed, setRightControlsCalloutDismissed] = useState(false);
  const aiPanelState = useContextualAiPanelState();
  const [tutorialEnabled, setTutorialEnabled] = useState(true);
  const [characterPortalOpen, setCharacterPortalOpen] = useState(false);
  const isRightSheetVisible = aiPanelState.isOpen || rightSheetOpen;

  const syncedLandTool: Painter2DTool = useMemo(() => {
    if (store.activeWorldDomain === 'mountains') {
      return brush === 'scatterRock' ||
        brush === 'paintRock' ||
        brush === 'weatherCracks' ||
        brush === 'weatherErode'
        ? 'rocks'
        : 'hills';
    }
    if (store.activeWorldDomain === 'water') {
      return brush === 'carveRiver' ? 'rivers' : 'lakes';
    }
    if (store.activeWorldDomain === 'caves') return 'caves';
    if (store.activeWorldDomain === 'grass') return 'terrain';
    if (store.activeWorldDomain === 'dirtRoads') return 'roads';
    if (store.activeWorldDomain === 'flora') {
      if (brush === 'scatterFlower') return 'wildflowers';
      if (brush === 'scatterPlant') return 'plants';
      return 'deciduousWoods';
    }
    if (store.activeWorldDomain === 'select') return 'inspect';
    return 'terrain';
  }, [store.activeWorldDomain, brush]);

  const [activePlacementAssetId, setActivePlacementAssetId] = useState<string | null>(null);
  const [dropPreset, setDropPreset] = useState<'savePlinth' | 'heroStart' | null>(null);
  const [curveGuideEnabled, setCurveGuideEnabled] = useState(false);
  const [curveSpan, setCurveSpan] = useState(10);
  const [curveBend, setCurveBend] = useState(3.2);
  const [curveBlockCount, setCurveBlockCount] = useState(7);
  const [curvePickMode, setCurvePickMode] = useState(false);
  const [buildingCurve, setBuildingCurve] = useState<CurveGuideConfig>(() => ({
    ...createDefaultCurveGuide('arc'),
    points: createCurvePresetPoints('arc', { span: 10, bend: 3.2, baseY: 0.2 }),
  }));
  const [chatBubbleTargetId, setChatBubbleTargetId] = useState<string | null>(null);
  const [customFxTemplates, setCustomFxTemplates] = useState<FxLibraryTemplate[]>(
    loadCustomFxTemplates
  );
  useEffect(() => {
    const syncCustomFx = () => setCustomFxTemplates(loadCustomFxTemplates());
    window.addEventListener(FX_LIBRARY_UPDATED_EVENT, syncCustomFx);
    return () => window.removeEventListener(FX_LIBRARY_UPDATED_EVENT, syncCustomFx);
  }, []);
  const [draggingFxTemplate, setDraggingFxTemplate] = useState<FxLibraryTemplate | null>(null);
  const [placeFxTemplateId, setPlaceFxTemplateId] = useState<string | null>(null);
  const [placePlatformerModuleId, setPlacePlatformerModuleId] = useState<PlatformerModuleId | null>(null);

  // Auto-return to brush mode whenever the user picks a new tool, brush, domain, or step
  useEffect(() => {
    setCameraNavMode((cur) => (cur !== 'brush' ? 'brush' : cur));
  }, [
    brush,
    tool,
    store.worldMapBrushMode,
    store.activeWorldDomain,
    worldBuildStep,
    worldMapSelectMode,
  ]);

  const allFxTemplates = useMemo(
    () => [...BUILTIN_FX_EFFECT_LIBRARY, ...customFxTemplates],
    [customFxTemplates]
  );

  const activePlaceFxTemplate = useMemo(
    () => allFxTemplates.find((t) => t.id === placeFxTemplateId) ?? null,
    [allFxTemplates, placeFxTemplateId]
  );

  const activeScatterAssetId = useMemo(
    () => scatterAssetId || store.customAssets[0]?.id || '',
    [scatterAssetId, store.customAssets]
  );

  // Hotkey 'L' toggles camera angle lock (ignored when typing in inputs/textareas/selects)
  const storeRef = useRef(store);
  storeRef.current = store;
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'l' || e.key === 'L') {
        storeRef.current.setCameraAngleLocked(!storeRef.current.cameraAngleLocked);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const prevSelectedEntityIdRef = useRef<string | null>(store.selectedEntityID);
  useEffect(() => {
    if (store.selectedEntityID === prevSelectedEntityIdRef.current) return;
    prevSelectedEntityIdRef.current = store.selectedEntityID;
    if (!keepToolAdjustments || !currentEntity) return;
    if (currentEntity.buildingBlock || currentEntity.kind === 'door') {
      captureEntityIntoActiveTool(currentEntity);
    }
  }, [store.selectedEntityID, keepToolAdjustments, currentEntity]);

  useEffect(() => {
    publishGuidanceHint(null);
  }, [currentLevel?.id, store.worldEditorScope]);

  const placementGhostSize: [number, number, number] = useMemo(() => {
    if (tool === 'add' && addPaletteMode === 'entities' && dropPreset === 'heroStart') {
      return [0.9, 1.8, 0.9];
    }
    const base: [number, number, number] =
      activeBuildShape === 'door' || activeBuildShape === 'rusticDoor'
        ? [2.0, 2.4, 0.7]
        : getBuildingShapeBaseSize(activeBuildShape);
    if (!keepToolAdjustments) return base;
    const sc = activeBlockAdjustments.scale || 1;
    return [
      base[0] * sc * (activeBlockAdjustments.scaleX || 1),
      base[1] * sc * (activeBlockAdjustments.scaleY || 1),
      base[2] * sc * (activeBlockAdjustments.scaleZ || 1),
    ];
  }, [tool, addPaletteMode, dropPreset, activeBuildShape, keepToolAdjustments, activeBlockAdjustments]);

  const placementGhostRotation = keepToolAdjustments ? activeBlockAdjustments.rotation : 0;

  const fallbackTerrain = useMemo(() => createInitialTerrain(), []);
  const defaultWaterBodies = useMemo(() => createDefaultWaterBodies(), []);
  const terrain = currentLevel?.terrain ?? fallbackTerrain;
  const searchQ = contentsSearch.trim().toLowerCase();

  const heroCustomAsset = useMemo(
    () =>
      currentProject?.heroCustomAssetId
        ? store.customAssets.find((a) => a.id === currentProject.heroCustomAssetId) ?? null
        : null,
    [currentProject?.heroCustomAssetId, store.customAssets]
  );

  const actorsInLevel = useMemo(
    () =>
      (currentLevel?.entities ?? []).filter(
        (e) =>
          isCharacterEntityKind(e.kind) &&
          (!searchQ || e.name.toLowerCase().includes(searchQ))
      ),
    [currentLevel?.entities, searchQ]
  );

  const orderedCharacterIds = useMemo(() => {
    const ids: string[] = [];
    const seen = new Set<string>();
    for (const a of store.customAssets) {
      if (a.category === 'character' && !seen.has(a.id)) {
        seen.add(a.id);
        ids.push(a.id);
      }
    }
    for (const ent of currentLevel?.entities ?? []) {
      if (isCharacterEntityKind(ent.kind)) {
        const key = getEntityMarkerKey(ent);
        if (!seen.has(key)) {
          seen.add(key);
          ids.push(key);
        }
      }
    }
    return ids;
  }, [store.customAssets, currentLevel?.entities]);

  const placedCharacterAssetIds = useMemo(() => {
    const set = new Set<string>();
    for (const ent of currentLevel?.entities ?? []) {
      if (ent.customAssetId) set.add(ent.customAssetId);
    }
    return set;
  }, [currentLevel?.entities]);

  const unplacedCharacterAssets = useMemo(
    () =>
      store.customAssets.filter(
        (a) =>
          a.category === 'character' &&
          !placedCharacterAssetIds.has(a.id) &&
          (!searchQ || a.name.toLowerCase().includes(searchQ))
      ),
    [store.customAssets, placedCharacterAssetIds, searchQ]
  );

  const objectsInLevel = useMemo(
    () =>
      (currentLevel?.entities ?? []).filter(
        (e) =>
          !isCharacterEntityKind(e.kind) &&
          (!searchQ || e.name.toLowerCase().includes(searchQ))
      ),
    [currentLevel?.entities, searchQ]
  );

  const { propsInLevel, buildingsInLevel } = useMemo(() => {
    const propsList: LevelEntity[] = [];
    const buildingsList: LevelEntity[] = [];
    for (const ent of objectsInLevel) {
      const custom = ent.customAssetId
        ? store.customAssets.find((a) => a.id === ent.customAssetId) ?? undefined
        : undefined;
      if (isBuildingEntity(ent, custom)) {
        buildingsList.push(ent);
      } else {
        propsList.push(ent);
      }
    }
    return { propsInLevel: propsList, buildingsInLevel: buildingsList };
  }, [objectsInLevel, store.customAssets]);

  const waterBodiesInLevel = useMemo(
    () =>
      (terrain.waterBodies ?? defaultWaterBodies).filter(
        (wb) => !searchQ || wb.name.toLowerCase().includes(searchQ)
      ),
    [terrain.waterBodies, defaultWaterBodies, searchQ]
  );

  const cavesInLevel = useMemo(
    () =>
      (terrain.caves ?? []).filter(
        (c, idx) => !searchQ || (c.name || `Cave ${idx + 1}`).toLowerCase().includes(searchQ)
      ),
    [terrain.caves, searchQ]
  );

  const roadsInLevel = useMemo(
    () =>
      (terrain.roads ?? []).filter(
        (r) => !searchQ || r.name.toLowerCase().includes(searchQ)
      ),
    [terrain.roads, searchQ]
  );

  const extraNonRegionLevels = useMemo(() => {
    const regions = store.resolvedWorldMap?.regions ?? [];
    return (currentProject?.levels ?? []).filter((lvl) => {
      if (regions.some((r) => r.levelId === lvl.id)) return false;
      const lvlEnv = getEnvironmentType(lvl);
      // Keep custom non-openWorld levels visible, and hide empty scratch placeholder until named
      if (
        regions.length === 0 &&
        lvlEnv === 'openWorld' &&
        lvl.entities.length === 0 &&
        (lvl.terrain?.scatter.length ?? 0) === 0
      ) {
        return false;
      }
      return true;
    });
  }, [currentProject?.levels, store.resolvedWorldMap?.regions]);

  if (!currentProject || !currentLevel) return null;

  const envType = getEnvironmentType(currentLevel);
  const isOrganicSideScroller = envType === 'sideScroller' && currentLevel?.sideScrollerConfig?.platformerStyle === 'organic';
  const cameraMode: CameraMode =
    currentLevel.cameraMode ?? (envType === 'sideScroller' ? 'sideScroll' : 'front');
  const activeTool: ViewportTool = envType !== 'openWorld' && !isOrganicSideScroller && tool === 'terrain' ? 'move' : tool;

  const triggerFxBurst = (entityId: string) =>
    setFxBurstSignal((prev) => ({ entityId, nonce: (prev?.nonce ?? 0) + 1 }));

  const handleDropFxTemplate = (templateId: string, pos: { x: number; y: number }, elev?: number) => {
    const tpl = allFxTemplates.find((t) => t.id === templateId);
    setDraggingFxTemplate(null);
    if (!tpl) return;
    store.addFxTemplateAtPoint(tpl, pos, elev);
    setPlaceFxTemplateId(null);
    setTool('move');
  };

  const handleSaveEntityToFxLibrary = (ent: LevelEntity) => {
    if (ent.kind !== 'fxEmitter') return;
    const cfg = ent.fxEmitter ?? createDefaultFxEmitterConfig('fire');
    const customTpl = createCustomFxTemplate(ent.name, cfg, ent.scale);
    setCustomFxTemplates((prev) => {
      const next = [customTpl, ...prev];
      saveCustomFxTemplates(next);
      return next;
    });
    store.setShowingFxLibrary(true);
  };

  const handleDeleteCustomFxTemplate = (templateId: string) => {
    setCustomFxTemplates((prev) => {
      const next = prev.filter((t) => t.id !== templateId);
      saveCustomFxTemplates(next);
      return next;
    });
    if (placeFxTemplateId === templateId) {
      setPlaceFxTemplateId(null);
    }
  };

  const handleAddObjective = () => {
    const clean = newObjective.trim();
    if (!clean) return;
    store.updateLevel('add goal', (lvl) => ({
      ...lvl,
      objectives: [...lvl.objectives, { id: uid(), text: clean, isOptional: false }],
    }));
    setNewObjective('');
  };

  const resetActiveAdjustments = () => {
    setActiveBlockAdjustments({
      rotation: 0,
      scale: 1,
      scaleX: 1,
      scaleY: 1,
      scaleZ: 1,
      edgeWear: activeBuildMaterial === 'sandstone' ? 0.35 : 0,
    });
  };

  function captureEntityIntoActiveTool(ent: LevelEntity) {
    if (ent.buildingBlock) {
      const bb = ent.buildingBlock;
      setActiveBuildShape(bb.shape);
      setActiveBuildMaterial(bb.material);
      setActiveBlockAdjustments({
        rotation: ent.rotation ?? 0,
        scale: ent.scale ?? 1,
        scaleX: bb.scaleX ?? 1,
        scaleY: bb.scaleY ?? 1,
        scaleZ: bb.scaleZ ?? 1,
        edgeWear: bb.edgeWear ?? (bb.material === 'sandstone' ? 0.35 : 0),
        archStyle: bb.archStyle,
        windowStyle: bb.windowStyle,
        roofStyle: bb.roofStyle,
        roofMedievalTruss: bb.roofMedievalTruss,
        beamOrientation: bb.beamOrientation,
        fenceStyle: bb.fenceStyle,
        materialVariant: ent.materialVariant ? { ...ent.materialVariant } : undefined,
      });
    } else if (ent.kind === 'door') {
      const dc: DoorConfig = { ...DEFAULT_DOOR_CONFIG, ...(ent.doorConfig ?? {}) };
      setActiveBuildShape(dc.leafStyle === 'rusticWood' ? 'rusticDoor' : 'door');
      if (dc.frameMaterial) setActiveBuildMaterial(dc.frameMaterial);
      setActiveBlockAdjustments({
        rotation: ent.rotation ?? 0,
        scale: ent.scale ?? 1,
        scaleX: 1,
        scaleY: 1,
        scaleZ: 1,
        edgeWear: 0,
        doorConfig: dc,
        materialVariant: ent.materialVariant ? { ...ent.materialVariant } : undefined,
      });
    }
  }

  const toggleKeepToolAdjustments = (forced?: boolean) => {
    const next = forced !== undefined ? forced : !keepToolAdjustments;
    setKeepToolAdjustments(next);
    if (next) {
      if (currentEntity && (currentEntity.buildingBlock || currentEntity.kind === 'door')) {
        captureEntityIntoActiveTool(currentEntity);
      }
    } else {
      resetActiveAdjustments();
    }
  };

  const placeCustomAssetAtPoint = (
    assetId: string,
    pos: { x: number; y: number },
    elevationY?: number
  ) => {
    const asset = store.customAssets.find((a) => a.id === assetId);
    if (!asset) return;
    const baseKind: EntityKind =
      asset.category === 'character'
        ? 'npc'
        : asset.category === 'scenery' || asset.category === 'plant' || asset.category === 'tree'
        ? 'scenery'
        : 'prop';
    const created = store.addEntity(baseKind, asset.name, pos, asset.id);
    store.updateEntity(
      created.id,
      `configure ${asset.name}`,
      (ent) => ({
        ...ent,
        ...(elevationY !== undefined ? { elevationY } : {}),
        ...(asset.treeRecipe ? { canopyTree: JSON.parse(JSON.stringify(asset.treeRecipe)) } : {}),
        ...(asset.buildingBlock
          ? { buildingBlock: JSON.parse(JSON.stringify(asset.buildingBlock)) }
          : {}),
        ...(asset.vertexPaintStrokes?.length
          ? { vertexPaintStrokes: JSON.parse(JSON.stringify(asset.vertexPaintStrokes)) }
          : {}),
        ...(asset.mechanisms?.length
          ? {
              mechanisms: asset.mechanisms.map((m) => ({
                ...m,
                pivot: [...m.pivot] as [number, number, number],
              })),
            }
          : {}),
      }),
      false
    );
    setActivePlacementAssetId(null);
    setPlacePlatformerModuleId(null);
    setTool('move');
    store.setActiveWorldDomain('select');
  };

  const placePlatformerModuleAtPoint = (
    moduleId: PlatformerModuleId,
    pos: { x: number; y: number },
    elevationY?: number
  ) => {
    const spec = PLATFORMER_MODULE_MAP[moduleId];
    if (!spec) return;
    const ent = createPlatformerModuleEntity(moduleId, pos, { elevationY });
    store.updateLevel(`add ${spec.label}`, (lvl) => ({
      ...lvl,
      entities: [...lvl.entities, ent],
    }));
    store.setSelectedEntityID(ent.id);
    setPlacePlatformerModuleId(null);
    setTool('move');
    store.setActiveWorldDomain('select');
  };

  const applyBuildingCurvePreset = (
    preset: CurveGuidePresetId,
    nextSpan = curveSpan,
    nextBend = curveBend
  ) => {
    setCurvePickMode(preset === 'free');
    setBuildingCurve((prev) => ({
      ...prev,
      preset,
      closed: preset === 'circle',
      points: createCurvePresetPoints(preset, {
        span: nextSpan,
        bend: nextBend,
        baseY: 0.2,
      }),
    }));
  };

  const handlePickBuildingCurvePoint = ([wx, wz]: [number, number]) => {
    setBuildingCurve((prev) => ({
      ...prev,
      preset: 'free',
      closed: false,
      points: [...prev.points, [Number(wx.toFixed(2)), 0.2, Number(wz.toFixed(2))]],
    }));
  };

  const handleStampBuildingCurveBlocks = () => {
    if (buildingCurve.points.length < 2) return;
    const samples = sampleCurveTransforms(buildingCurve, Math.max(2, curveBlockCount), true);
    const isDoor = activeBuildShape === 'door' || activeBuildShape === 'rusticDoor';
    const resolvedShape: BuildingShapeId =
      activeBuildMaterial === 'sandstone'
        ? activeBuildShape === 'wallCubeHalf'
          ? 'wallCubeHalf'
          : 'wallCube'
        : isDoor
        ? 'wallCube'
        : (activeBuildShape as BuildingShapeId);
    const shapeMeta =
      BUILDING_SHAPES.find((s) => s.id === resolvedShape) ?? BUILDING_SHAPES[0];
    const rotOffset = keepToolAdjustments ? activeBlockAdjustments.rotation : 0;
    const created: LevelEntity[] = samples.map((s) => {
      const bp = levelWorldToBoard(currentLevel, s.position.x, s.position.z);
      const rot = (Math.round(s.yawDeg + rotOffset) + 360) % 360;
      if (isDoor) {
        const isRustic = activeBuildShape === 'rusticDoor';
        const doorCfg: DoorConfig = {
          ...DEFAULT_DOOR_CONFIG,
          ...(isRustic
            ? {
                frameShape: 'rectangular',
                leafStyle: 'rusticWood',
                openMode: 'hingedSide',
                frameMaterial:
                  activeBuildMaterial === 'timberPlank' ||
                  activeBuildMaterial === 'roundLogs' ||
                  activeBuildMaterial === 'weatheredSlats'
                    ? activeBuildMaterial
                    : 'timberPlank',
              }
            : { frameMaterial: activeBuildMaterial }),
          ...(keepToolAdjustments && activeBlockAdjustments.doorConfig
            ? activeBlockAdjustments.doorConfig
            : {}),
        };
        return {
          ...store.addBuildingBlockEntity(activeBuildShape, activeBuildMaterial, bp, {
            rotation: rot,
            scale: keepToolAdjustments ? activeBlockAdjustments.scale : 1,
            doorConfig: doorCfg,
          }),
        };
      }
      const isRoof = resolvedShape === 'roofAFrame' || resolvedShape === 'roofSlope';
      const isBeam =
        resolvedShape === 'beamLarge' ||
        resolvedShape === 'beamSmall' ||
        resolvedShape === 'plankTrim';
      const bbPatch: Partial<BuildingBlockConfig> = keepToolAdjustments
        ? {
            ...(activeBlockAdjustments.scaleX !== 1 ? { scaleX: activeBlockAdjustments.scaleX } : {}),
            ...(activeBlockAdjustments.scaleY !== 1 ? { scaleY: activeBlockAdjustments.scaleY } : {}),
            ...(activeBlockAdjustments.scaleZ !== 1 ? { scaleZ: activeBlockAdjustments.scaleZ } : {}),
            ...(activeBlockAdjustments.edgeWear > 0 || activeBuildMaterial === 'sandstone'
              ? { edgeWear: activeBlockAdjustments.edgeWear }
              : {}),
            ...(resolvedShape === 'archway' && activeBlockAdjustments.archStyle
              ? { archStyle: activeBlockAdjustments.archStyle }
              : {}),
            ...(resolvedShape === 'windowWall' && activeBlockAdjustments.windowStyle
              ? { windowStyle: activeBlockAdjustments.windowStyle }
              : {}),
            ...(isRoof
              ? {
                  ...(activeBlockAdjustments.roofStyle ? { roofStyle: activeBlockAdjustments.roofStyle } : {}),
                  ...(activeBlockAdjustments.roofMedievalTruss !== undefined
                    ? { roofMedievalTruss: activeBlockAdjustments.roofMedievalTruss }
                    : {}),
                }
              : {}),
            ...(resolvedShape === 'roofGable' && activeBlockAdjustments.roofMedievalTruss !== undefined
              ? { roofMedievalTruss: activeBlockAdjustments.roofMedievalTruss }
              : {}),
            ...(resolvedShape === 'fence' && activeBlockAdjustments.fenceStyle
              ? { fenceStyle: activeBlockAdjustments.fenceStyle }
              : {}),
            ...(isBeam && activeBlockAdjustments.beamOrientation
              ? { beamOrientation: activeBlockAdjustments.beamOrientation }
              : {}),
          }
        : {};
      return store.addBuildingBlockEntity(resolvedShape, activeBuildMaterial, bp, {
        rotation: rot,
        scale: keepToolAdjustments ? activeBlockAdjustments.scale : 1,
        buildingBlockPatch: bbPatch,
      });
    });
    if (created.length > 0) {
      store.setSelectedEntityID(created[0].id);
    }
    void shapeMeta;
  };

  const handleAddVistaItem = (kind: VistaPropKind, customAssetId?: string, label?: string) => {
    const defaultName =
      label ??
      (customAssetId
        ? store.customAssets.find((a) => a.id === customAssetId)?.name ?? 'Custom Landmark'
        : VistaPropKinds.find((k) => k.id === kind)?.title ?? 'Landmark');
    store.updateLevel('add vista landmark', (lvl) => {
      const existing = lvl.vistaItems ?? [];
      const nextItem: VistaPropItem = {
        id: uid(),
        kind,
        name: defaultName,
        angle: (existing.length * 53 + 28) % 360,
        distance: envType === 'castle' ? 148 : 238,
        scale: customAssetId ? 1.4 : kind === 'mountain' ? 1.15 : 1.35,
        ...(customAssetId ? { customAssetId } : {}),
      };
      return {
        ...lvl,
        vistaItems: [...existing, nextItem],
      };
    });
  };

  const selectWorldDomain = (domainId: WorldDomainId) => {
    store.setActiveWorldDomain(domainId);
    setLand2DToolOverride(null);
    if (
      domainId === 'mountains' ||
      domainId === 'water' ||
      domainId === 'caves' ||
      domainId === 'grass' ||
      domainId === 'dirtRoads'
    ) {
      setLastTerrainDomain(domainId);
    }
    if (domainId === 'atmosphere') {
      setPlaceFxTemplateId(null);
      setPlacePlatformerModuleId(null);
      store.setSelectedEntityID(null);
      if (tool === 'terrain' || tool === 'add') setTool('move');
      setRailPanelMode('inspector');
      setRightSheetOpen(true);
      return;
    }
    publishGuidanceHint(null);
    if (domainId === 'select') {
      if (tool === 'terrain') setTool('move');
      setPlaceFxTemplateId(null);
      setPlacePlatformerModuleId(null);
      return;
    }
    if (domainId === 'buildings') {
      setPlaceFxTemplateId(null);
      setActivePlacementAssetId(null);
      setPlacePlatformerModuleId(null);
      setAddPaletteMode('blocks');
      setTool('add');
      store.setSelectedEntityID(null);
      return;
    }
    if (domainId === 'platformerKit') {
      setPlaceFxTemplateId(null);
      setActivePlacementAssetId(null);
      setDropPreset(null);
      setAddPaletteMode('entities');
      setTool('add');
      store.setSelectedEntityID(null);
      setPlacePlatformerModuleId((prev) => prev ?? 'shuttlePlatform');
      return;
    }
    if (domainId === 'particleFx') {
      setActivePlacementAssetId(null);
      setDropPreset(null);
      setPlacePlatformerModuleId(null);
      store.setSelectedEntityID(null);
      setTool(placeFxTemplateId ? 'add' : 'move');
      return;
    }
    setPlacePlatformerModuleId(null);
    if (envType !== 'openWorld' && !isOrganicSideScroller) {
      setTool('move');
      return;
    }
    setTool('terrain');
    if (domainId === 'mountains') {
      const mountainSet = new Set<TerrainBrush>([
        'raiseGround',
        'lowerGround',
        'smoothGround',
        'flattenGround',
        'plateauCliff',
        'proceduralCrag',
        'sculptCracks',
        'hydraulicErosion',
        'weatherCracks',
        'weatherErode',
        'paintRock',
        'paintSnow',
        'paintGrass',
        'paintDirt',
        'paintClumpyDirt',
        'paintSand',
        'paintCobble',
        'paintMoss',
        'paintLeaves',
        'paintTallGrass',
        'selectTexture',
        'eraseTexture',
        'scatterRock',
      ]);
      if (!mountainSet.has(brush)) setBrush('raiseGround');
    } else if (domainId === 'water') {
      if (
        brush !== 'paintWaterLake' &&
        brush !== 'carveRiver' &&
        brush !== 'eraseWater' &&
        brush !== 'selectWater'
      ) {
        setBrush('paintWaterLake');
      }
    } else if (domainId === 'caves') {
      setBrush('carveCave');
    } else if (domainId === 'grass') {
      if (
        brush !== 'paintGrass' &&
        brush !== 'paintGrassErase' &&
        brush !== 'paintTallGrass' &&
        brush !== 'selectGrass'
      ) {
        setBrush('paintGrass');
      }
    } else if (domainId === 'dirtRoads') {
      if (
        brush !== 'paintRoad' &&
        brush !== 'eraseRoad' &&
        brush !== 'paintDirt' &&
        brush !== 'paintClumpyDirt' &&
        brush !== 'paintLeaves' &&
        brush !== 'paintCobble'
      ) {
        setBrush('paintRoad');
      }
    } else if (domainId === 'flora') {
      const floraSet = new Set<TerrainBrush>([
        'scatterTree',
        'scatterFlower',
        'scatterPlant',
        'scatterCustom',
        'paintVines',
        'paintRoots',
        'eraseVines',
      ]);
      if (!floraSet.has(brush)) setBrush('scatterTree');
    }
  };

  const focusEntity = (ent: LevelEntity) => {
    if (envType === 'openWorld' && store.worldEditorScope === 'worldMap') {
      store.enterWorldEditorScope(currentLevel.id);
    }
    store.setSelectedEntityID(ent.id);
    store.setActiveWorldDomain('select');
    if (tool === 'terrain' || tool === 'add') setTool('move');
    const [wx, wz] = levelBoardToWorld(currentLevel, ent.position);
    const wy = sampleTerrainHeight(terrain, wx, wz) + (ent.elevationY ?? 0);
    store.focusCameraOnWorldPoint({
      id: ent.id,
      x: wx,
      y: wy + 1.1,
      z: wz,
      distance: isCharacterEntityKind(ent.kind) ? 10 : 15,
    });
  };

  const focusHeroStart = (activatePlaceMode = false) => {
    if (envType === 'openWorld' && store.worldEditorScope === 'worldMap') {
      store.enterWorldEditorScope(currentLevel.id);
    }
    store.setSelectedEntityID(HERO_START_ENTITY_ID);
    store.setActiveWorldDomain('select');
    if (activatePlaceMode) {
      setPlaceFxTemplateId(null);
      setActivePlacementAssetId(null);
      setAddPaletteMode('entities');
      setDropCustomAssetId('');
      setDropPreset('heroStart');
      setTool('add');
      return;
    }
    setDropPreset(null);
    if (tool === 'terrain' || tool === 'add') setTool('move');
    const heroBp =
      store.playFromPoint ??
      currentLevel.startPoint ??
      (envType === 'sideScroller' ? { x: 0.1, y: 0.5 } : { x: 0.14, y: 0.8 });
    const [wx, wz] = levelBoardToWorld(currentLevel, heroBp);
    const wy = sampleTerrainHeight(terrain, wx, wz);
    store.focusCameraOnWorldPoint({
      id: HERO_START_ENTITY_ID,
      x: wx,
      y: wy + 1.1,
      z: wz,
      distance: 10,
    });
  };

  const showHeroInContents =
    !searchQ ||
    currentProject.heroName.toLowerCase().includes(searchQ) ||
    'hero'.includes(searchQ) ||
    'player'.includes(searchQ) ||
    'start'.includes(searchQ);

  const isWorldMapScope = envType === 'openWorld' && store.worldEditorScope === 'worldMap';
  const wm = store.resolvedWorldMap;
  const wmRegions = wm?.regions ?? [];
  const activeRegion = wmRegions.find((r) => r.levelId === currentLevel.id) ?? null;

  const isTerrainDomain =
    store.activeWorldDomain === 'mountains' ||
    store.activeWorldDomain === 'water' ||
    store.activeWorldDomain === 'caves' ||
    store.activeWorldDomain === 'grass' ||
    store.activeWorldDomain === 'dirtRoads';

  const activeRailId: 'select' | 'land' | 'nature' | 'build' | 'castFx' | 'atmosphere' | 'scene' =
    railPanelMode === 'scene'
      ? 'scene'
      : railPanelMode === 'assets' || store.activeWorldDomain === 'particleFx'
      ? 'castFx'
      : store.activeWorldDomain === 'atmosphere'
      ? 'atmosphere'
      : isTerrainDomain
      ? 'land'
      : store.activeWorldDomain === 'flora'
      ? 'nature'
      : store.activeWorldDomain === 'buildings' || store.activeWorldDomain === 'platformerKit'
      ? 'build'
      : 'select';

  const effectiveLand2DTool: Painter2DTool = land2DToolOverride ?? syncedLandTool;

  const renderSceneContentsPanel = () => (
    <>
                {/* Search Contents */}
                <div className="relative">
                  <Search
                    size={13}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#3C5C47] dark:text-[#9CB0A3] pointer-events-none"
                  />
            <input
              type="text"
              value={contentsSearch}
              onChange={(e) => setContentsSearch(e.target.value)}
              placeholder="Search characters, objects, buildings…"
              className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] text-xs font-medium text-[#17281E] dark:text-[#EFE9DB] placeholder:text-[#557761] dark:placeholder:text-[#789681] border-2 border-[#365B43] focus:outline-none focus:border-[#F3C454]"
            />
          </div>

          {/* Grouped Scene Contents */}
          <div className="space-y-3">
            {(showHeroInContents || actorsInLevel.length > 0 || unplacedCharacterAssets.length > 0) && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB0A3] px-1">
                  <span>Cast &amp; NPCs</span>
                  <span className="tabular-nums">
                    {(currentLevel.hasStart && showHeroInContents ? 1 : 0) + actorsInLevel.length} placed
                  </span>
                </div>
                <div className="space-y-1">
                  {showHeroInContents && (() => {
                    const heroSelected = store.selectedEntityID === HERO_START_ENTITY_ID;
                    const placingHeroNow = activeTool === 'add' && dropPreset === 'heroStart';
                    const heroPlaced = currentLevel.hasStart;
                    return (
                      <div
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData(MAKER_HERO_DRAG_MIME, HERO_START_ENTITY_ID);
                          e.dataTransfer.setData('text/plain', currentProject.heroName);
                          e.dataTransfer.effectAllowed = 'copy';
                        }}
                        className={`w-full flex items-center gap-1.5 px-2 py-1.5 rounded-xl text-xs font-semibold border-2 transition-colors cursor-grab active:cursor-grabbing ${
                          heroSelected || placingHeroNow
                            ? 'bg-[#F3C454]/20 border-[#F3C454] text-[#8B5E00] dark:text-[#F3C454]'
                            : heroPlaced
                            ? 'bg-[#2BB673]/12 border-[#2BB673]/40 text-[#17281E] dark:text-[#EFE9DB] hover:bg-[#2BB673]/20'
                            : 'bg-[#D1E2CE] dark:bg-[#1B2F23] border-[#365B43] text-[#3C5C47] dark:text-[#A4BFA9] hover:border-[#F3C454]/60'
                        }`}
                        title={
                          heroPlaced
                            ? `Click to magnify map to ${currentProject.heroName}, or drag to reposition`
                            : `Drag ${currentProject.heroName} onto the map to place`
                        }
                      >
                        <button
                          type="button"
                          onClick={() => focusHeroStart(!heroPlaced)}
                          className="flex items-center gap-2 flex-1 min-w-0 text-left"
                        >
                          <CharacterShapeIcon isHero size={22} />
                          <span className="truncate flex-1">{currentProject.heroName}</span>
                          <span
                            className={`text-[10px] font-bold shrink-0 ${
                              heroPlaced ? 'text-[#2BB673] dark:text-[#6EE7B7]' : 'text-[#557761] dark:text-[#789681]'
                            }`}
                          >
                            {heroPlaced ? 'On map' : 'Unplaced'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => focusHeroStart(!placingHeroNow)}
                          title="Click on the 3D/2D map to place Hero"
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-extrabold transition-colors shrink-0 border ${
                            placingHeroNow
                              ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                              : 'bg-[#F3C454]/20 border-[#F3C454]/50 text-[#8B5E00] dark:text-[#F3C454] hover:bg-[#F3C454] hover:text-[#171C18]'
                          }`}
                        >
                          <MapPin size={10} />
                          <span>{placingHeroNow ? 'Placing…' : 'Place'}</span>
                        </button>
                      </div>
                    );
                  })()}
                  {actorsInLevel.map((ent) => {
                    const active = ent.id === store.selectedEntityID;
                    const markerKey = getEntityMarkerKey(ent);
                    return (
                      <button
                        key={ent.id}
                        type="button"
                        draggable={Boolean(ent.customAssetId)}
                        onDragStart={(e) => {
                          if (!ent.customAssetId) return;
                          e.dataTransfer.setData(MAKER_ASSET_DRAG_MIME, ent.customAssetId);
                          e.dataTransfer.setData('text/plain', ent.name);
                          e.dataTransfer.effectAllowed = 'copy';
                        }}
                        onClick={() => focusEntity(ent)}
                        title={`Click to magnify map to ${ent.name}`}
                        className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-xl text-left text-xs font-semibold border-2 transition-colors ${
                          active
                            ? 'bg-[#F3C454]/20 border-[#F3C454] text-[#8B5E00] dark:text-[#F3C454]'
                            : 'bg-[#2BB673]/12 border-[#2BB673]/40 text-[#17281E] dark:text-[#EFE9DB] hover:bg-[#2BB673]/20'
                        }`}
                      >
                        <CharacterShapeIcon
                          seedId={markerKey}
                          orderedIds={orderedCharacterIds}
                          size={22}
                        />
                        <span className="truncate flex-1">{ent.name}</span>
                        <span className="text-[10px] text-[#15803D] dark:text-[#6EE7B7] font-bold shrink-0">
                          {ent.isBuddy ? 'Buddy · On map' : `${EntityKindMeta[ent.kind].title} · On map`}
                        </span>
                      </button>
                    );
                  })}
                  {unplacedCharacterAssets.map((asset) => {
                    const armed = activePlacementAssetId === asset.id;
                    return (
                      <button
                        key={asset.id}
                        type="button"
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData(MAKER_ASSET_DRAG_MIME, asset.id);
                          e.dataTransfer.setData('text/plain', asset.name);
                          e.dataTransfer.effectAllowed = 'copy';
                        }}
                        onClick={() => {
                          if (isWorldMapScope) {
                            const targetRegion = wmRegions[0] ?? store.addWorldLandRegion('Land 1');
                            if (targetRegion) {
                              store.enterWorldEditorScope(targetRegion.levelId);
                            }
                          }
                          setActivePlacementAssetId(asset.id);
                          setPlaceFxTemplateId(null);
                          setPlacePlatformerModuleId(null);
                          setAddPaletteMode('entities');
                          setDropCustomAssetId(asset.id);
                          setTool('add');
                          store.setActiveWorldDomain('select');
                        }}
                        title={`Drag ${asset.name} onto the map, or click to arm placement`}
                        className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-xl text-left text-xs font-semibold border-2 transition-colors cursor-grab active:cursor-grabbing ${
                          armed
                            ? 'bg-[#2BB673]/20 border-[#2BB673] text-[#17281E] dark:text-[#EFE9DB]'
                            : 'bg-[#D1E2CE] dark:bg-[#1B2F23] border-[#365B43] text-[#3C5C47] dark:text-[#A4BFA9] hover:border-[#F3C454]/60'
                        }`}
                      >
                        <CharacterShapeIcon
                          seedId={asset.id}
                          orderedIds={orderedCharacterIds}
                          size={22}
                        />
                        <span className="truncate flex-1">{asset.name}</span>
                        <span className="text-[10px] text-[#557761] dark:text-[#789681] shrink-0">
                          {armed ? 'Click map' : 'Unplaced'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {propsInLevel.length > 0 && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB0A3] px-1">
                  <span>Objects &amp; Props</span>
                  <span className="tabular-nums">{propsInLevel.length}</span>
                </div>
                <div className="space-y-1 max-h-44 overflow-y-auto maker-scroll">
                  {propsInLevel.map((ent) => {
                    const active = ent.id === store.selectedEntityID;
                    return (
                      <button
                        key={ent.id}
                        type="button"
                        onClick={() => focusEntity(ent)}
                        className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-xl text-left text-xs font-semibold border-2 transition-colors ${
                          active
                            ? 'bg-[#F3C454]/20 border-[#F3C454] text-[#8B5E00] dark:text-[#F3C454]'
                            : 'bg-[#F3C454]/10 border-[#365B43] text-[#17281E] dark:text-[#EFE9DB] hover:bg-[#F3C454]/18'
                        }`}
                      >
                        <PropChairIcon size={22} />
                        <span className="truncate flex-1">{ent.name}</span>
                        <span className="text-[10px] text-[#8B5E00] dark:text-[#F3C454] font-bold shrink-0">
                          On map
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {buildingsInLevel.length > 0 && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB0A3] px-1">
                  <span>Buildings</span>
                  <span className="tabular-nums">{buildingsInLevel.length}</span>
                </div>
                <div className="space-y-1 max-h-44 overflow-y-auto maker-scroll">
                  {buildingsInLevel.map((ent) => {
                    const active = ent.id === store.selectedEntityID;
                    return (
                      <button
                        key={ent.id}
                        type="button"
                        onClick={() => focusEntity(ent)}
                        className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-xl text-left text-xs font-semibold border-2 transition-colors ${
                          active
                            ? 'bg-[#F3C454]/20 border-[#F3C454] text-[#8B5E00] dark:text-[#F3C454]'
                            : 'bg-[#D1E2CE] dark:bg-[#1B2F23] border-[#365B43] text-[#17281E] dark:text-[#EFE9DB] hover:bg-[#E4EFE2] dark:hover:bg-[#243C2E]'
                        }`}
                      >
                        <BuildingHouseIcon size={22} />
                        <span className="truncate flex-1">{ent.name}</span>
                        <span className="text-[10px] text-[#3C5C47] dark:text-[#A4BFA9] font-bold shrink-0">
                          On map
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Collapsible Level Essentials & Rules */}
          <div className="rounded-2xl border-2 border-[#365B43] bg-[#D1E2CE] dark:bg-[#0F1C14] overflow-hidden">
            <button
              type="button"
              onClick={() => setShowLevelSettings((v) => !v)}
              className="w-full px-3 py-2.5 flex items-center justify-between text-xs font-extrabold text-[#17281E] dark:text-[#EFE9DB] hover:bg-[#E4EFE2] dark:hover:bg-[#1B2F23]"
            >
              <span className="flex items-center gap-1.5">
                <SlidersHorizontal size={13} className="text-[#D97706] dark:text-[#F3C454]" />
                <span>Level Settings &amp; Rules</span>
              </span>
              {showLevelSettings ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>

            {showLevelSettings && (
              <div className="p-3 pt-1.5 space-y-3.5 border-t border-[#365B43]/60">
                {/* Level name */}
                <div className="space-y-1">
                  <FieldLabel text="Level name" />
                  <input
                    type="text"
                    value={currentLevel.name}
                    onChange={(e) =>
                      store.updateLevel(
                        'rename level',
                        (lvl) => ({ ...lvl, name: e.target.value }),
                        false
                      )
                    }
                    className="w-full px-2.5 py-1.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] text-[#17281E] dark:text-[#EFE9DB] text-xs font-semibold focus:outline-none focus:border-[#F3C454]"
                  />
                </div>

                {/* Scene Environment */}
                <div className="space-y-1">
                  <FieldLabel text="Scene environment" />
                  <div className="grid grid-cols-2 gap-1">
                    {EnvironmentTypes.map((et) => {
                      const active = envType === et.id;
                      return (
                        <button
                          key={et.id}
                          type="button"
                          title={et.blurb}
                          onClick={() => {
                            const nextEnv = et.id as EnvironmentType;
                            if (nextEnv !== 'openWorld' && tool === 'terrain') {
                              setTool('move');
                              store.setActiveWorldDomain('select');
                            }
                            store.updateLevel('change scene environment', (lvl) => {
                              const nextCam: CameraMode =
                                nextEnv === 'sideScroller'
                                  ? 'sideScroll'
                                  : lvl.cameraMode === 'sideScroll' || !lvl.cameraMode
                                  ? 'front'
                                  : lvl.cameraMode;
                              const nextSky =
                                nextEnv === 'dungeon'
                                  ? 'cave'
                                  : nextEnv === 'scifi'
                                  ? 'night'
                                  : lvl.sky === 'cave'
                                  ? 'sunny'
                                  : lvl.sky;
                              return {
                                ...lvl,
                                environmentType: nextEnv,
                                cameraMode: nextCam,
                                sky: nextSky,
                                sideScrollerConfig:
                                  nextEnv === 'sideScroller' && !lvl.sideScrollerConfig
                                    ? createSideScrollerPresetConfig('flat2D', 'sunnyCliffs')
                                    : lvl.sideScrollerConfig,
                              };
                            });
                          }}
                          className={`px-2 py-1.5 rounded-xl text-[10px] font-bold border-2 text-left transition-colors ${
                            active
                              ? 'border-[#2F503B] bg-[#F3C454] text-[#171C18]'
                              : 'border-[#365B43] bg-[#E6F0E4] dark:bg-[#1B2F23] text-[#3C5C47] dark:text-[#A4BFA9]'
                          }`}
                        >
                          {et.title}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Water Behavior */}
                {envType === 'openWorld' && (
                  <div className="space-y-1">
                    <FieldLabel text="Water behavior" />
                    <div className="grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          store.updateLevel('enable auto swim', (lvl) => ({ ...lvl, canSwim: true }))
                        }
                        className={`px-2 py-1.5 rounded-xl text-[10px] font-bold border-2 ${
                          currentLevel.canSwim !== false
                            ? 'border-[#38BDF8] bg-[#38BDF8]/15 text-[#0284C7] dark:text-[#38BDF8]'
                            : 'border-[#365B43] bg-[#E6F0E4] dark:bg-[#1B2F23] text-[#3C5C47] dark:text-[#A4BFA9]'
                        }`}
                      >
                        Auto-swim
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          store.updateLevel('disable auto swim', (lvl) => ({ ...lvl, canSwim: false }))
                        }
                        className={`px-2 py-1.5 rounded-xl text-[10px] font-bold border-2 ${
                          currentLevel.canSwim === false
                            ? 'border-[#F3C454] bg-[#F3C454]/20 text-[#8B5E00] dark:text-[#F3C454]'
                            : 'border-[#365B43] bg-[#E6F0E4] dark:bg-[#1B2F23] text-[#3C5C47] dark:text-[#A4BFA9]'
                        }`}
                      >
                        Splash respawn
                      </button>
                    </div>
                  </div>
                )}

                {/* Platformer Style & Multi-Layer Controls */}
                {envType === 'sideScroller' && (() => {
                  const sCfg = getSideScrollerConfig(currentLevel);
                  const updateSideCfg = (
                    label: string,
                    updater: (prevCfg: typeof sCfg) => typeof sCfg
                  ) => {
                    store.updateLevel(label, (lvl) => ({
                      ...lvl,
                      sideScrollerConfig: updater(getSideScrollerConfig(lvl)),
                    }));
                  };
                  return (
                    <div className="p-2.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] space-y-2.5 border-2 border-[#2BB673]/50">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-extrabold text-[#15803D] dark:text-[#6EE7B7]">
                          Platformer Layers &amp; Style
                        </span>
                        <span className="text-[10px] font-bold text-[#3C5C47] dark:text-[#A4BFA9]">
                          {sCfg.segments.length} plats · {sCfg.vines.length} climbs · {sCfg.secretRooms.length} rooms
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5">
                        <div className="space-y-0.5">
                          <FieldLabel text="Layout Style" />
                          <select
                            value={sCfg.layoutStyle}
                            onChange={(e) => {
                              const nextLayout = e.target.value as SideScrollerLayoutStyle;
                              const nextPreset = createSideScrollerPresetConfig(nextLayout, sCfg.theme);
                              updateSideCfg('apply platformer layout', () => nextPreset);
                            }}
                            className="w-full px-2 py-1 rounded-lg bg-[#D1E2CE] dark:bg-[#0F1C14] border border-[#365B43] text-[#17281E] dark:text-[#EFE9DB] text-[10px] font-bold"
                          >
                            <option value="flat2D" className="bg-white dark:bg-[#15251B]">Flat 2D Run</option>
                            <option value="verticalClimber" className="bg-white dark:bg-[#15251B]">Vertical Tower (DK)</option>
                            <option value="layeredJungle" className="bg-white dark:bg-[#15251B]">Layered Jungle (DKC)</option>
                            <option value="underwater" className="bg-white dark:bg-[#15251B]">Underwater Coral</option>
                            <option value="skyTemple" className="bg-white dark:bg-[#15251B]">Sky Temple</option>
                            <option value="cavern" className="bg-white dark:bg-[#15251B]">Crystal Cavern</option>
                          </select>
                        </div>
                        <div className="space-y-0.5">
                          <FieldLabel text="World Theme" />
                          <select
                            value={sCfg.theme}
                            onChange={(e) => {
                              const nextTheme = e.target.value as SideScrollerThemeId;
                              const nextLayers = getSideScrollerThemeLayers(nextTheme);
                              updateSideCfg('change platformer theme', (prevCfg) => ({
                                ...prevCfg,
                                theme: nextTheme,
                                swimPhysics: nextTheme === 'underwaterCoral' || prevCfg.layoutStyle === 'underwater',
                                gravityScale: nextTheme === 'underwaterCoral' ? 0.48 : prevCfg.gravityScale ?? 1,
                                layers: nextLayers,
                              }));
                            }}
                            className="w-full px-2 py-1 rounded-lg bg-[#D1E2CE] dark:bg-[#0F1C14] border border-[#365B43] text-[#17281E] dark:text-[#EFE9DB] text-[10px] font-bold"
                          >
                            <option value="sunnyCliffs" className="bg-white dark:bg-[#15251B]">Sunny Cliffs</option>
                            <option value="jungleCanopy" className="bg-white dark:bg-[#15251B]">Jungle Canopy</option>
                            <option value="underwaterCoral" className="bg-white dark:bg-[#15251B]">Coral Reef</option>
                            <option value="volcanicForge" className="bg-white dark:bg-[#15251B]">Volcanic Forge</option>
                            <option value="crystalCavern" className="bg-white dark:bg-[#15251B]">Crystal Cavern</option>
                            <option value="skyTemple" className="bg-white dark:bg-[#15251B]">Sky Temple</option>
                          </select>
                        </div>
                      </div>

                      {/* Layer Colors */}
                      <div className="space-y-1">
                        <FieldLabel text="Parallax &amp; Lane Colors" />
                        <div className="grid grid-cols-5 gap-1">
                          {(
                            [
                              ['Hero', 'heroLaneColor'],
                              ['Trim', 'heroTrimColor'],
                              ['Front', 'foregroundColor'],
                              ['Mid', 'midgroundColor'],
                              ['Far', 'farColor'],
                            ] as const
                          ).map(([label, key]) => (
                            <label
                              key={key}
                              className="flex flex-col items-center gap-0.5 text-[9px] font-bold text-[#3C5C47] dark:text-[#A4BFA9]"
                            >
                              <span>{label}</span>
                              <input
                                type="color"
                                value={sCfg.layers[key]}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  updateSideCfg(`tint ${label} layer`, (prevCfg) => ({
                                    ...prevCfg,
                                    layers: { ...prevCfg.layers, [key]: val },
                                  }));
                                }}
                                className="w-full h-5 rounded cursor-pointer border-0 bg-transparent p-0"
                              />
                            </label>
                          ))}
                        </div>
                      </div>

                      {/* Liquid & Physics */}
                      <div className="grid grid-cols-3 gap-1.5 items-end">
                        <div className="space-y-0.5">
                          <FieldLabel text="Hazard Liquid" />
                          <select
                            value={sCfg.layers.liquidType}
                            onChange={(e) => {
                              const nextLiq = e.target.value as 'water' | 'lava' | 'mist' | 'none';
                              updateSideCfg('change liquid layer', (prevCfg) => ({
                                ...prevCfg,
                                layers: {
                                  ...prevCfg.layers,
                                  liquidType: nextLiq,
                                  liquidColor:
                                    nextLiq === 'lava'
                                      ? '#EF4444'
                                      : nextLiq === 'water'
                                      ? '#0EA5E9'
                                      : prevCfg.layers.liquidColor,
                                },
                              }));
                            }}
                            className="w-full px-1.5 py-1 rounded-lg bg-[#D1E2CE] dark:bg-[#0F1C14] border border-[#365B43] text-[#17281E] dark:text-[#EFE9DB] text-[10px] font-bold"
                          >
                            <option value="water" className="bg-white dark:bg-[#15251B]">Water</option>
                            <option value="lava" className="bg-white dark:bg-[#15251B]">Lava</option>
                            <option value="mist" className="bg-white dark:bg-[#15251B]">Mist</option>
                            <option value="none" className="bg-white dark:bg-[#15251B]">None</option>
                          </select>
                        </div>
                        <label className="flex flex-col gap-0.5 text-[10px] font-bold text-[#3C5C47] dark:text-[#A4BFA9]">
                          <span>Liquid Tint</span>
                          <input
                            type="color"
                            value={sCfg.layers.liquidColor}
                            onChange={(e) => {
                              const val = e.target.value;
                              updateSideCfg('tint liquid', (prevCfg) => ({
                                ...prevCfg,
                                layers: { ...prevCfg.layers, liquidColor: val },
                              }));
                            }}
                            className="w-full h-6 rounded cursor-pointer border-0 bg-transparent p-0"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            updateSideCfg('toggle swim physics', (prevCfg) => ({
                              ...prevCfg,
                              swimPhysics: !prevCfg.swimPhysics,
                              gravityScale: !prevCfg.swimPhysics ? 0.48 : 1.0,
                            }))
                          }
                          className={`px-2 py-1 rounded-lg text-[10px] font-extrabold border-2 ${
                            sCfg.swimPhysics
                              ? 'border-[#38BDF8] bg-[#38BDF8]/15 text-[#0284C7] dark:text-[#38BDF8]'
                              : 'border-[#365B43] bg-[#D1E2CE] dark:bg-[#0F1C14] text-[#3C5C47] dark:text-[#A4BFA9]'
                          }`}
                        >
                          {sCfg.swimPhysics ? 'Swim ON' : 'Land Grav'}
                        </button>
                      </div>

                      {/* Quick Layer Builders */}
                      <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                        <button
                          type="button"
                          onClick={() =>
                            updateSideCfg('add climbable vine or ladder', (prevCfg) => ({
                              ...prevCfg,
                              vines: [
                                ...prevCfg.vines,
                                {
                                  id: uid(),
                                  kind:
                                    prevCfg.layoutStyle === 'verticalClimber'
                                      ? 'ladder'
                                      : prevCfg.swimPhysics
                                      ? 'bubbleStream'
                                      : 'vine',
                                  x: Math.round((prevCfg.vines.length * 9 - 14) * 10) / 10,
                                  bottomY: 0,
                                  topY: 7,
                                },
                              ],
                            }))
                          }
                          className="px-2 py-1 rounded-lg bg-[#2BB673]/20 hover:bg-[#2BB673]/30 border border-[#2BB673]/40 text-[#15803D] dark:text-[#6EE7B7] text-[10px] font-extrabold inline-flex items-center justify-center gap-1"
                        >
                          <Plus size={11} />
                          <span>Add Vine / Ladder</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateSideCfg('add secret bonus room', (prevCfg) => ({
                              ...prevCfg,
                              secretRooms: [
                                ...prevCfg.secretRooms,
                                {
                                  id: uid(),
                                  name: `Bonus Vault ${prevCfg.secretRooms.length + 1}`,
                                  entranceX: 12 + prevCfg.secretRooms.length * 8,
                                  entranceY: 0,
                                  roomCenterX: -12 + prevCfg.secretRooms.length * 16,
                                  roomCenterY: -16,
                                  width: 14,
                                  height: 6.5,
                                  floorColor: prevCfg.layers.heroLaneColor,
                                  wallColor: prevCfg.layers.midgroundColor,
                                  accentColor: prevCfg.layers.heroTrimColor,
                                },
                              ],
                            }))
                          }
                          className="px-2 py-1 rounded-lg bg-[#F3C454]/20 hover:bg-[#F3C454]/30 border border-[#F3C454]/50 text-[#8B5E00] dark:text-[#F3C454] text-[10px] font-extrabold inline-flex items-center justify-center gap-1"
                        >
                          <Plus size={11} />
                          <span>Add Secret Room</span>
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => selectWorldDomain('platformerKit')}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#20B46A] hover:bg-[#199958] text-white text-[10px] font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <Gamepad2 size={12} />
                        <span>Open Modular Platformer Kit &amp; Movement Tuning</span>
                      </button>
                    </div>
                  );
                })()}

                {/* Camera & Music */}
                <div className="grid grid-cols-2 gap-1.5">
                  <div className="space-y-1">
                    <FieldLabel text="Camera feel" />
                    <select
                      value={cameraMode}
                      onChange={(e) =>
                        store.updateLevel('change camera mode', (lvl) => ({
                          ...lvl,
                          cameraMode: e.target.value as CameraMode,
                        }))
                      }
                      className="w-full px-2 py-1.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] text-[#17281E] dark:text-[#EFE9DB] text-[11px] font-semibold"
                    >
                      {CameraModes.map((cm) => (
                        <option key={cm.id} value={cm.id} className="bg-white dark:bg-[#15251B]">
                          {cm.title}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <FieldLabel text="Music & Audio" />
                      <button
                        type="button"
                        onClick={() => store.setSelectedTab('audio')}
                        className="inline-flex items-center gap-1 text-[10px] font-extrabold text-[#D97706] dark:text-[#F3C454] hover:underline whitespace-nowrap"
                      >
                        <Music size={10} />
                        <span>Studio</span>
                      </button>
                    </div>
                    <select
                      value={currentLevel.audio.mood}
                      onChange={(e) =>
                        store.updateLevel('change music', (lvl) => ({
                          ...lvl,
                          audio: { ...lvl.audio, mood: e.target.value as typeof lvl.audio.mood },
                        }))
                      }
                      className="w-full px-2 py-1.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] text-[#17281E] dark:text-[#EFE9DB] text-[11px] font-semibold"
                    >
                      {MusicMoodOptions.map((m) => (
                        <option key={m.id} value={m.id} className="bg-white dark:bg-[#15251B]">
                          {currentLevel.audio.musicTrackId ? `Fallback: ${m.title}` : m.title}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Win Condition */}
                <div className="space-y-1">
                  <FieldLabel text="How to beat this level" />
                  <select
                    value={currentLevel.completeCondition}
                    onChange={(e) =>
                      store.updateLevel('change win condition', (lvl) => ({
                        ...lvl,
                        completeCondition: e.target.value as typeof lvl.completeCondition,
                      }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] text-[#17281E] dark:text-[#EFE9DB] text-[11px] font-semibold"
                  >
                    {CompleteConditions.map((c) => (
                      <option key={c.id} value={c.id} className="bg-white dark:bg-[#15251B]">
                        {c.title}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Gameplay Mode + Driving + Roguelike + Dungeon + Duckling + Storybook */}
                <div className="p-2.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <FieldLabel text="Gameplay Mode" />
                    <select
                      value={currentLevel.gameplayMode ?? 'adventure'}
                      onChange={(e) => {
                        const mode = e.target.value as GameplayMode;
                        store.updateLevel('change gameplay mode', (lvl) => ({
                          ...lvl,
                          gameplayMode: mode,
                          drivingConfig:
                            mode === 'driving'
                              ? lvl.drivingConfig ?? {
                                  carId: 'trailBuggy',
                                  physicsId: 'arcadeDrift',
                                  driverId: 'stunt',
                                  cameraView: 'closeChase',
                                }
                              : lvl.drivingConfig,
                          roguelikeConfig:
                            mode === 'roguelike'
                              ? lvl.roguelikeConfig ?? { ...DEFAULT_ROGUELIKE_CONFIG }
                              : lvl.roguelikeConfig,
                          rpgConfig:
                            mode === 'rpg'
                              ? lvl.rpgConfig ?? {
                                  scenario: 'medievalVillage',
                                  lootMode: 'both',
                                  pathStyle: 'weatheredStone',
                                  isInterior: false,
                                  volumetricLanterns: true,
                                  cameraZoom: 25,
                                }
                              : lvl.rpgConfig,
                          cameraMode:
                            mode === 'roguelike' || mode === 'rpg'
                              ? 'isometric'
                              : lvl.cameraMode,
                        }));
                      }}
                      className="px-2 py-1 rounded-lg bg-[#D1E2CE] dark:bg-[#0F1C14] border border-[#365B43] text-[#17281E] dark:text-[#EFE9DB] text-[11px] font-bold"
                    >
                      <option value="adventure" className="bg-white dark:bg-[#15251B]">Adventure</option>
                      <option value="rpg" className="bg-white dark:bg-[#15251B]">Isometric RPG</option>
                      <option value="buddies" className="bg-white dark:bg-[#15251B]">Buddies Quest</option>
                      <option value="driving" className="bg-white dark:bg-[#15251B]">Forest Driving</option>
                      <option value="roguelike" className="bg-white dark:bg-[#15251B]">Roguelike Run</option>
                    </select>
                  </div>

                  {currentLevel.gameplayMode === 'rpg' && (
                    <div className="space-y-2 pt-2 border-t border-[#365B43]/50">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-extrabold text-[#D97706] dark:text-[#F3C454]">
                          Isometric RPG Diorama & Loot
                        </span>
                        <span className="text-[10px] font-bold text-[#3C5C47] dark:text-[#A4BFA9]">
                          Sword · Bow · Magic
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <select
                          value={currentLevel.rpgConfig?.scenario ?? 'medievalVillage'}
                          onChange={(e) => {
                            const scenario = e.target.value as RpgScenarioId;
                            const isInterior = scenario.startsWith('interior');
                            store.updateLevel('change RPG scenario', (lvl) => ({
                              ...lvl,
                              cameraMode: 'isometric',
                              biome:
                                scenario === 'jungleRuins'
                                  ? 'swamp'
                                  : scenario === 'stoneTemple' || scenario === 'interiorCave'
                                    ? 'cave'
                                    : scenario === 'coastalVillage'
                                      ? 'island'
                                      : 'forest',
                              rpgConfig: {
                                scenario,
                                lootMode: lvl.rpgConfig?.lootMode ?? 'both',
                                pathStyle: lvl.rpgConfig?.pathStyle ?? 'weatheredStone',
                                isInterior,
                                volumetricLanterns: true,
                                cameraZoom: isInterior ? 20 : 25,
                              },
                            }));
                          }}
                          className="px-2 py-1 rounded-lg bg-[#D1E2CE] dark:bg-[#0F1C14] border border-[#365B43] text-[#17281E] dark:text-[#EFE9DB] text-[10px] font-bold"
                        >
                          <option value="medievalVillage" className="bg-white dark:bg-[#15251B]">Medieval Village</option>
                          <option value="jungleRuins" className="bg-white dark:bg-[#15251B]">Lush Jungle Ruins</option>
                          <option value="deepWoodedForest" className="bg-white dark:bg-[#15251B]">Deep Wooded Forest</option>
                          <option value="stoneTemple" className="bg-white dark:bg-[#15251B]">Stone Temple Sanctuary</option>
                          <option value="coastalVillage" className="bg-white dark:bg-[#15251B]">Coastal Harbor Village</option>
                          <option value="interiorCottage" className="bg-white dark:bg-[#15251B]">Interior: Forest Cottage</option>
                          <option value="interiorTavern" className="bg-white dark:bg-[#15251B]">Interior: Timber Tavern</option>
                          <option value="interiorCave" className="bg-white dark:bg-[#15251B]">Interior: Volumetric Cave</option>
                        </select>

                        <select
                          value={currentLevel.rpgConfig?.lootMode ?? 'both'}
                          onChange={(e) => {
                            const lootMode = e.target.value as RpgLootMode;
                            store.updateLevel('change RPG loot mode', (lvl) => ({
                              ...lvl,
                              rpgConfig: {
                                scenario: lvl.rpgConfig?.scenario ?? 'medievalVillage',
                                lootMode,
                                pathStyle: lvl.rpgConfig?.pathStyle ?? 'weatheredStone',
                                isInterior: lvl.rpgConfig?.isInterior ?? false,
                                volumetricLanterns: lvl.rpgConfig?.volumetricLanterns ?? true,
                                cameraZoom: lvl.rpgConfig?.cameraZoom ?? 25,
                              },
                            }));
                          }}
                          className="px-2 py-1 rounded-lg bg-[#D1E2CE] dark:bg-[#0F1C14] border border-[#365B43] text-[#17281E] dark:text-[#EFE9DB] text-[10px] font-bold"
                        >
                          <option value="both" className="bg-white dark:bg-[#15251B]">Chests + Fanned Cards</option>
                          <option value="fannedCards" className="bg-white dark:bg-[#15251B]">Fanned Reward Cards</option>
                          <option value="traditional" className="bg-white dark:bg-[#15251B]">Traditional Chests</option>
                        </select>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold text-[#3C5C47] dark:text-[#A4BFA9]">Path & Bridge Style</span>
                        <select
                          value={currentLevel.rpgConfig?.pathStyle ?? 'weatheredStone'}
                          onChange={(e) => {
                            const pathStyle = e.target.value as RpgPathStyle;
                            store.updateLevel('change RPG path style', (lvl) => ({
                              ...lvl,
                              rpgConfig: {
                                scenario: lvl.rpgConfig?.scenario ?? 'medievalVillage',
                                lootMode: lvl.rpgConfig?.lootMode ?? 'both',
                                pathStyle,
                                isInterior: lvl.rpgConfig?.isInterior ?? false,
                                volumetricLanterns: lvl.rpgConfig?.volumetricLanterns ?? true,
                                cameraZoom: lvl.rpgConfig?.cameraZoom ?? 25,
                              },
                            }));
                          }}
                          className="px-2 py-1 rounded-lg bg-[#D1E2CE] dark:bg-[#0F1C14] border border-[#365B43] text-[#17281E] dark:text-[#EFE9DB] text-[10px] font-bold"
                        >
                          <option value="weatheredStone" className="bg-white dark:bg-[#15251B]">Weathered Broken Stone</option>
                          <option value="ropeBridgeSlats" className="bg-white dark:bg-[#15251B]">Rope Bridge (Broken Slat)</option>
                          <option value="mossyCobble" className="bg-white dark:bg-[#15251B]">Mossy Cobblestone</option>
                          <option value="woodPlankWalkway" className="bg-white dark:bg-[#15251B]">Distressed Wood Slats</option>
                        </select>
                      </div>
                    </div>
                  )}

                  {currentLevel.gameplayMode === 'roguelike' && (
                    <div className="space-y-2 pt-2 border-t border-[#365B43]/50">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-extrabold text-[#F2545B]">
                          Roguelike Rules
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const nextSeed = Math.floor(10000 + Math.random() * 899999);
                            store.updateLevel('roll procedural dungeon floor', (lvl) =>
                              DungeonGenerator.generateFloor(lvl, nextSeed, 1, {
                                ...(lvl.roguelikeConfig ?? DEFAULT_ROGUELIKE_CONFIG),
                                fixedSeed: nextSeed,
                                dungeonStyle: resolveDungeonStyle(
                                  lvl.dungeonStyle ?? lvl.roguelikeConfig?.dungeonStyle
                                ),
                              })
                            );
                          }}
                          className="px-2 py-0.5 rounded-lg bg-[#F2545B]/15 border border-[#F2545B]/40 text-[#F2545B] text-[10px] font-extrabold"
                        >
                          Roll Floor
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <select
                          value={currentLevel.roguelikeConfig?.bossInterval ?? 3}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            store.updateLevel('change boss interval', (lvl) => ({
                              ...lvl,
                              roguelikeConfig: {
                                ...DEFAULT_ROGUELIKE_CONFIG,
                                ...(lvl.roguelikeConfig ?? {}),
                                bossInterval: val,
                              },
                            }));
                          }}
                          className="px-2 py-1 rounded-lg bg-[#D1E2CE] dark:bg-[#0F1C14] border border-[#365B43] text-[#17281E] dark:text-[#EFE9DB] text-[10px] font-semibold"
                        >
                          {[2, 3, 4, 5].map((n) => (
                            <option key={n} value={n} className="bg-white dark:bg-[#15251B]">
                              Boss / {n}f
                            </option>
                          ))}
                        </select>
                        <select
                          value={currentLevel.roguelikeConfig?.startingMaxHealth ?? 6}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            store.updateLevel('change starting HP', (lvl) => ({
                              ...lvl,
                              roguelikeConfig: {
                                ...DEFAULT_ROGUELIKE_CONFIG,
                                ...(lvl.roguelikeConfig ?? {}),
                                startingMaxHealth: val,
                              },
                            }));
                          }}
                          className="px-2 py-1 rounded-lg bg-[#D1E2CE] dark:bg-[#0F1C14] border border-[#365B43] text-[#17281E] dark:text-[#EFE9DB] text-[10px] font-semibold"
                        >
                          {[4, 6, 8, 10].map((hp) => (
                            <option key={hp} value={hp} className="bg-white dark:bg-[#15251B]">
                              Start {hp} HP
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}

                  {(currentLevel.gameplayMode === 'roguelike' || envType === 'dungeon') &&
                    (() => {
                      const activeStyle = resolveDungeonStyle(
                        currentLevel.dungeonStyle ?? currentLevel.roguelikeConfig?.dungeonStyle
                      );
                      const updateDungeonStyle = (
                        label: string,
                        patch: Partial<typeof activeStyle>
                      ) => {
                        const merged = resolveDungeonStyle({ ...activeStyle, ...patch });
                        store.updateLevel(label, (lvl) => applyDungeonStyleToLevel(lvl, merged));
                      };
                      return (
                        <div className="space-y-2 pt-2 border-t border-[#365B43]/50">
                          <span className="text-[11px] font-extrabold text-[#D97706] dark:text-[#F3C454] block">
                            Dungeon Theme
                          </span>
                          <div className="grid grid-cols-2 gap-1">
                            {DUNGEON_THEME_PRESETS.map((preset) => (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() =>
                                  store.updateLevel(`apply ${preset.name} theme`, (lvl) =>
                                    applyDungeonStyleToLevel(lvl, preset.style)
                                  )
                                }
                                className="px-2 py-1 rounded-lg bg-[#D1E2CE] dark:bg-[#0F1C14] border border-[#365B43] text-[#17281E] dark:text-[#EFE9DB] text-[10px] font-bold truncate text-left"
                              >
                                {preset.name}
                              </button>
                            ))}
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <select
                              value={activeStyle.wallStyle}
                              onChange={(e) =>
                                updateDungeonStyle('change wall style', {
                                  wallStyle: e.target.value as DungeonWallStyle,
                                })
                              }
                              className="px-2 py-1 rounded-lg bg-[#D1E2CE] dark:bg-[#0F1C14] border border-[#365B43] text-[#17281E] dark:text-[#EFE9DB] text-[10px] font-semibold"
                            >
                              {(Object.keys(DUNGEON_WALL_STYLE_META) as DungeonWallStyle[]).map((k) => (
                                <option key={k} value={k} className="bg-white dark:bg-[#15251B]">
                                  {DUNGEON_WALL_STYLE_META[k].label}
                                </option>
                              ))}
                            </select>
                            <select
                              value={activeStyle.floorStyle}
                              onChange={(e) =>
                                updateDungeonStyle('change floor style', {
                                  floorStyle: e.target.value as DungeonFloorStyle,
                                })
                              }
                              className="px-2 py-1 rounded-lg bg-[#D1E2CE] dark:bg-[#0F1C14] border border-[#365B43] text-[#17281E] dark:text-[#EFE9DB] text-[10px] font-semibold"
                            >
                              {(Object.keys(DUNGEON_FLOOR_STYLE_META) as DungeonFloorStyle[]).map(
                                (k) => (
                                  <option key={k} value={k} className="bg-white dark:bg-[#15251B]">
                                    {DUNGEON_FLOOR_STYLE_META[k].label}
                                  </option>
                                )
                              )}
                            </select>
                            <select
                              value={activeStyle.propStyle}
                              onChange={(e) =>
                                updateDungeonStyle('change prop style', {
                                  propStyle: e.target.value as DungeonPropStyle,
                                })
                              }
                              className="px-2 py-1 rounded-lg bg-[#D1E2CE] dark:bg-[#0F1C14] border border-[#365B43] text-[#17281E] dark:text-[#EFE9DB] text-[10px] font-semibold"
                            >
                              {(Object.keys(DUNGEON_PROP_STYLE_META) as DungeonPropStyle[]).map((k) => (
                                <option key={k} value={k} className="bg-white dark:bg-[#15251B]">
                                  {DUNGEON_PROP_STYLE_META[k].label}
                                </option>
                              ))}
                            </select>
                            <select
                              value={activeStyle.trapStyle}
                              onChange={(e) =>
                                updateDungeonStyle('change trap style', {
                                  trapStyle: e.target.value as DungeonTrapStyle,
                                })
                              }
                              className="px-2 py-1 rounded-lg bg-[#D1E2CE] dark:bg-[#0F1C14] border border-[#365B43] text-[#17281E] dark:text-[#EFE9DB] text-[10px] font-semibold"
                            >
                              {(Object.keys(DUNGEON_TRAP_STYLE_META) as DungeonTrapStyle[]).map((k) => (
                                <option key={k} value={k} className="bg-white dark:bg-[#15251B]">
                                  {DUNGEON_TRAP_STYLE_META[k].label}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="space-y-1 pt-1.5 border-t border-[#365B43]/40">
                            <div className="flex items-center justify-between">
                              <span className="text-[10px] font-bold text-[#3C5C47] dark:text-[#A4BFA9]">
                                Place Scenario Trap Hazard
                              </span>
                            </div>
                            <div className="grid grid-cols-2 gap-1">
                              {(
                                [
                                  'laserTripwires',
                                  'poisonDartPillars',
                                  'fireGeysers',
                                  'frostSpikes',
                                  'acidPuddles',
                                  'whirlpoolVortex',
                                ] as DungeonTrapStyle[]
                              ).map((tStyle) => {
                                const meta = DUNGEON_TRAP_STYLE_META[tStyle];
                                return (
                                  <button
                                    key={tStyle}
                                    type="button"
                                    onClick={() => {
                                      const sp = currentLevel.startPoint ?? { x: 0.5, y: 0.5 };
                                      const jitter = (Math.random() - 0.5) * 0.16;
                                      const bx = Math.min(0.9, Math.max(0.1, sp.x + jitter));
                                      const by = Math.min(0.9, Math.max(0.1, sp.y + 0.1 + jitter));
                                      const newTrap = createEntity('trap', meta.label, bx, by, {
                                        trapStyle: tStyle,
                                        styleTint: meta.emissiveHex ?? meta.hazardHex,
                                      });
                                      store.updateLevel(`add ${meta.label}`, (lvl) => ({
                                        ...lvl,
                                        entities: [...lvl.entities, newTrap],
                                      }));
                                    }}
                                    className="px-2 py-1 rounded-lg bg-[#D1E2CE] dark:bg-[#0F1C14] border border-[#365B43] hover:bg-[#E4EFE2] dark:hover:bg-[#243C2E] text-[#17281E] dark:text-[#EFE9DB] text-[10px] font-semibold flex items-center justify-between text-left truncate transition-colors"
                                  >
                                    <span className="truncate">{meta.label}</span>
                                    <span
                                      className="w-2 h-2 rounded-full shrink-0 ml-1"
                                      style={{ backgroundColor: meta.hazardHex }}
                                    />
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                  {currentLevel.gameplayMode === 'driving' && (() => {
                    const drivingCfg = currentLevel.drivingConfig ?? {
                      carId: 'trailBuggy' as CarPresetId,
                      physicsId: 'arcadeDrift' as DrivingPhysicsId,
                      driverId: 'stunt' as DriverTypeId,
                      cameraView: 'closeChase' as DrivingCameraView,
                    };
                    const custom = drivingCfg.customVehicle ?? {};

                    const updateCustomVehicle = (patch: Partial<VehicleCustomSpec>) => {
                      store.updateLevel('customize vehicle', (lvl) => ({
                        ...lvl,
                        drivingConfig: {
                          carId: lvl.drivingConfig?.carId ?? 'trailBuggy',
                          physicsId: lvl.drivingConfig?.physicsId ?? 'arcadeDrift',
                          driverId: lvl.drivingConfig?.driverId ?? 'stunt',
                          cameraView: lvl.drivingConfig?.cameraView ?? 'closeChase',
                          ...lvl.drivingConfig,
                          customVehicle: {
                            ...(lvl.drivingConfig?.customVehicle ?? {}),
                            ...patch,
                          },
                        },
                      }));
                    };

                    const spawnDriveProp = (preset: PropPresetId, name: string) => {
                      const spawn = currentLevel.startPoint ?? { x: 8, y: 8 };
                      const count = currentLevel.entities.filter((e) => e.propPreset === preset).length;
                      const offset = (count + 1) * 2;
                      const pos = {
                        x: spawn.x + (count % 2 === 0 ? offset : -offset),
                        y: spawn.y + offset,
                      };
                      const created = store.addEntity('prop', name, pos);
                      if (created) {
                        store.updateEntity(created.id, `spawn ${name}`, (ent) => ({
                          ...ent,
                          propPreset: preset,
                        }));
                      }
                    };

                    return (
                      <div className="space-y-2.5 pt-2 border-t border-[#365B43]/50">
                        {/* Creature Racing PoC Hub Card */}
                        <div className="p-2.5 rounded-xl bg-gradient-to-br from-amber-500/20 via-emerald-500/15 to-cyan-500/20 border-2 border-amber-400/70 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-black text-amber-700 dark:text-amber-300">
                              🐾 Creature Racing
                            </span>
                            <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-amber-400 text-slate-950">
                              NEW PoC
                            </span>
                          </div>
                          <p className="text-[10px] leading-snug text-[#274031] dark:text-[#CBE0D1]">
                            Pick a starter creature card (camel, 8-leg spider, hover dragon, stag, bear) or your own Creature Maker ride and race an AI rival!
                          </p>
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() => store.setIsPlaying(true)}
                              className="px-2 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] font-black shadow"
                            >
                              🏁 Choose &amp; Race!
                            </button>
                            <button
                              type="button"
                              onClick={() => store.setSelectedTab('cast')}
                              className="px-2 py-1.5 rounded-lg bg-fuchsia-600 hover:bg-fuchsia-500 text-white text-[11px] font-extrabold shadow"
                            >
                              🎨 Design Ride
                            </button>
                          </div>
                        </div>

                        <div className="text-[11px] font-extrabold text-sky-600 dark:text-sky-400 flex items-center justify-between">
                          <span>Car Mode Setup (Optional)</span>
                          <span className="text-[9px] font-normal text-[#557761] dark:text-[#789681]">Phase 2 Engine</span>
                        </div>

                        {/* Car Chassis Preset */}
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-[#3C5C47] dark:text-[#A4BFA9]">Chassis Archetype</label>
                          <select
                            value={drivingCfg.carId}
                            onChange={(e) =>
                              store.updateLevel('change car preset', (lvl) => ({
                                ...lvl,
                                drivingConfig: {
                                  carId: e.target.value as CarPresetId,
                                  physicsId: lvl.drivingConfig?.physicsId ?? 'arcadeDrift',
                                  driverId: lvl.drivingConfig?.driverId ?? 'stunt',
                                  cameraView: lvl.drivingConfig?.cameraView ?? 'closeChase',
                                  customVehicle: lvl.drivingConfig?.customVehicle,
                                },
                              }))
                            }
                            className="w-full px-2 py-1 rounded-lg bg-[#D1E2CE] dark:bg-[#0F1C14] border border-[#365B43] text-[#17281E] dark:text-[#EFE9DB] text-[11px] font-semibold"
                          >
                            {CAR_PRESETS.map((car) => (
                              <option key={car.id} value={car.id} className="bg-white dark:bg-[#15251B]">
                                {car.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        {/* Physics & Driver */}
                        <div className="grid grid-cols-2 gap-1.5">
                          <div className="space-y-1">
                            <label className="text-[10px] font-bold text-[#3C5C47] dark:text-[#A4BFA9]">Physics</label>
                            <select
                              value={drivingCfg.physicsId}
                              onChange={(e) =>
                                store.updateLevel('change driving physics', (lvl) => ({
                                  ...lvl,
                                  drivingConfig: {
                                    carId: lvl.drivingConfig?.carId ?? 'trailBuggy',
                                    physicsId: e.target.value as DrivingPhysicsId,
                                    driverId: lvl.drivingConfig?.driverId ?? 'stunt',
                                    cameraView: lvl.drivingConfig?.cameraView ?? 'closeChase',
                                    customVehicle: lvl.drivingConfig?.customVehicle,
                                  },
                                }))
                              }
                              className="w-full px-2 py-1 rounded-lg bg-[#D1E2CE] dark:bg-[#0F1C14] border border-[#365B43] text-[#17281E] dark:text-[#EFE9DB] text-[10px] font-semibold"
                            >
                              {DRIVING_PHYSICS_PRESETS.map((p) => (
                                <option key={p.id} value={p.id} className="bg-white dark:bg-[#15251B]">
                                  {p.name}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="space-y-1">
                            <label className="text-[10px] font-bold text-[#3C5C47] dark:text-[#A4BFA9]">Pilot</label>
                            <select
                              value={drivingCfg.driverId}
                              onChange={(e) =>
                                store.updateLevel('change driver type', (lvl) => ({
                                  ...lvl,
                                  drivingConfig: {
                                    carId: lvl.drivingConfig?.carId ?? 'trailBuggy',
                                    physicsId: lvl.drivingConfig?.physicsId ?? 'arcadeDrift',
                                    driverId: e.target.value as DriverTypeId,
                                    cameraView: lvl.drivingConfig?.cameraView ?? 'closeChase',
                                    customVehicle: lvl.drivingConfig?.customVehicle,
                                  },
                                }))
                              }
                              className="w-full px-2 py-1 rounded-lg bg-[#D1E2CE] dark:bg-[#0F1C14] border border-[#365B43] text-[#17281E] dark:text-[#EFE9DB] text-[10px] font-semibold"
                            >
                              {DRIVER_TYPES.map((d) => (
                                <option key={d.id} value={d.id} className="bg-white dark:bg-[#15251B]">
                                  {d.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        {/* Camera View */}
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-[#3C5C47] dark:text-[#A4BFA9]">Camera View</label>
                          <select
                            value={drivingCfg.cameraView ?? 'closeChase'}
                            onChange={(e) =>
                              store.updateLevel('change driving cam', (lvl) => ({
                                ...lvl,
                                drivingConfig: {
                                  carId: lvl.drivingConfig?.carId ?? 'trailBuggy',
                                  physicsId: lvl.drivingConfig?.physicsId ?? 'arcadeDrift',
                                  driverId: lvl.drivingConfig?.driverId ?? 'stunt',
                                  cameraView: e.target.value as DrivingCameraView,
                                  customVehicle: lvl.drivingConfig?.customVehicle,
                                },
                              }))
                            }
                            className="w-full px-2 py-1 rounded-lg bg-[#D1E2CE] dark:bg-[#0F1C14] border border-[#365B43] text-[#17281E] dark:text-[#EFE9DB] text-[10px] font-semibold"
                          >
                            {DRIVING_CAMERA_VIEWS.map((cam) => (
                              <option key={cam.id} value={cam.id} className="bg-white dark:bg-[#15251B]">
                                {cam.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        {/* Vehicle Customizer (Wheels, Roof, Wings, Colors) */}
                        <div className="p-2 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border border-[#365B43] space-y-2">
                          <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#3C5C47] dark:text-sky-300">
                            Custom Modifications
                          </div>

                          <div className="grid grid-cols-2 gap-1.5">
                            {/* Wheel Style */}
                            <div className="space-y-0.5">
                              <label className="text-[9px] font-bold text-[#3C5C47] dark:text-[#A4BFA9]">Wheels</label>
                              <select
                                value={custom.wheelStyle ?? 'standard'}
                                onChange={(e) => updateCustomVehicle({ wheelStyle: e.target.value as VehicleWheelStyle })}
                                className="w-full px-1.5 py-1 rounded bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-[#17281E] dark:text-[#EFE9DB] text-[10px] font-semibold"
                              >
                                <option value="standard" className="bg-white dark:bg-[#15251B]">Stock</option>
                                <option value="thickMag" className="bg-white dark:bg-[#15251B]">Thick Mag Wheels</option>
                                <option value="offroadKnobby" className="bg-white dark:bg-[#15251B]">Off-Road Knobby</option>
                                <option value="stoneRoller" className="bg-white dark:bg-[#15251B]">Stone Rollers</option>
                                <option value="slick" className="bg-white dark:bg-[#15251B]">F1 Slicks</option>
                              </select>
                            </div>

                            {/* Roof Style */}
                            <div className="space-y-0.5">
                              <label className="text-[9px] font-bold text-[#3C5C47] dark:text-[#A4BFA9]">Roof / Canopy</label>
                              <select
                                value={custom.roofStyle ?? 'standard'}
                                onChange={(e) => updateCustomVehicle({ roofStyle: e.target.value as VehicleRoofStyle })}
                                className="w-full px-1.5 py-1 rounded bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-[#17281E] dark:text-[#EFE9DB] text-[10px] font-semibold"
                              >
                                <option value="standard" className="bg-white dark:bg-[#15251B]">Standard</option>
                                <option value="sunroof" className="bg-white dark:bg-[#15251B]">Tinted Sunroof</option>
                                <option value="openTop" className="bg-white dark:bg-[#15251B]">Open Roadster</option>
                                <option value="rollCage" className="bg-white dark:bg-[#15251B]">Roll Cage</option>
                              </select>
                            </div>
                          </div>

                          {/* Wings for Chasm Flight */}
                          <div className="space-y-0.5">
                            <label className="text-[9px] font-bold text-[#3C5C47] dark:text-[#A4BFA9]">Aerodynamic Wings (Chasm Leaps)</label>
                            <select
                              value={custom.wingStyle ?? 'none'}
                              onChange={(e) => updateCustomVehicle({ wingStyle: e.target.value as VehicleWingStyle })}
                              className="w-full px-1.5 py-1 rounded bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-[#17281E] dark:text-[#EFE9DB] text-[10px] font-semibold"
                            >
                              <option value="none" className="bg-white dark:bg-[#15251B]">No Permanent Wings</option>
                              <option value="gliderWings" className="bg-white dark:bg-[#15251B]">🪽 Chasm Glider Wings (Hold Space)</option>
                              <option value="aeroFins" className="bg-white dark:bg-[#15251B]">📐 Downforce Aero Fins</option>
                              <option value="jetWing" className="bg-white dark:bg-[#15251B]">🚀 Turbo Jet Wings</option>
                            </select>
                          </div>

                          {/* Accessories Toggles */}
                          <div className="flex flex-wrap items-center gap-2 pt-1 text-[10px] font-semibold text-[#17281E] dark:text-[#DCE8DC]">
                            <label className="flex items-center gap-1 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(custom.hasSpoiler)}
                                onChange={(e) => updateCustomVehicle({ hasSpoiler: e.target.checked })}
                                className="accent-[#F3C454]"
                              />
                              <span>Spoiler</span>
                            </label>
                            <label className="flex items-center gap-1 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(custom.hasBullbar)}
                                onChange={(e) => updateCustomVehicle({ hasBullbar: e.target.checked })}
                                className="accent-[#F3C454]"
                              />
                              <span>Bullbar</span>
                            </label>
                            <label className="flex items-center gap-1 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(custom.hasTwinExhaust)}
                                onChange={(e) => updateCustomVehicle({ hasTwinExhaust: e.target.checked })}
                                className="accent-[#F3C454]"
                              />
                              <span>Twin Exhaust</span>
                            </label>
                          </div>

                          {/* Color Palette */}
                          <div className="grid grid-cols-3 gap-1 pt-1">
                            <label className="flex flex-col gap-0.5 text-[9px] font-bold text-[#3C5C47] dark:text-[#A4BFA9]">
                              <span>Body Color</span>
                              <input
                                type="color"
                                value={custom.bodyColor ?? '#D946EF'}
                                onChange={(e) => updateCustomVehicle({ bodyColor: e.target.value })}
                                className="w-full h-6 rounded cursor-pointer border border-[#365B43] bg-transparent"
                              />
                            </label>
                            <label className="flex flex-col gap-0.5 text-[9px] font-bold text-[#3C5C47] dark:text-[#A4BFA9]">
                              <span>Accent Color</span>
                              <input
                                type="color"
                                value={custom.accentColor ?? '#38BDF8'}
                                onChange={(e) => updateCustomVehicle({ accentColor: e.target.value })}
                                className="w-full h-6 rounded cursor-pointer border border-[#365B43] bg-transparent"
                              />
                            </label>
                            <label className="flex flex-col gap-0.5 text-[9px] font-bold text-[#3C5C47] dark:text-[#A4BFA9]">
                              <span>Rim Color</span>
                              <input
                                type="color"
                                value={custom.rimColor ?? '#F8FAFC'}
                                onChange={(e) => updateCustomVehicle({ rimColor: e.target.value })}
                                className="w-full h-6 rounded cursor-pointer border border-[#365B43] bg-transparent"
                              />
                            </label>
                          </div>
                        </div>

                        {/* Quick Driving Props Placement */}
                        <div className="space-y-1 pt-1">
                          <label className="text-[10px] font-bold text-[#3C5C47] dark:text-[#A4BFA9]">Quick Add Driving Props</label>
                          <div className="grid grid-cols-2 gap-1 text-[10px] font-semibold">
                            <button
                              type="button"
                              onClick={() => spawnDriveProp('flightCube', 'Flight Bonus Cube')}
                              className="px-2 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-sky-600 dark:text-sky-300 transition-colors text-left"
                            >
                              + 🪽 Flight Cube
                            </button>
                            <button
                              type="button"
                              onClick={() => spawnDriveProp('boostPad', 'Turbo Boost Pad')}
                              className="px-2 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-600 dark:text-cyan-300 transition-colors text-left"
                            >
                              + ⚡ Boost Pad
                            </button>
                            <button
                              type="button"
                              onClick={() => spawnDriveProp('ramp', 'Timber Stunt Ramp')}
                              className="px-2 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-700 dark:text-amber-300 transition-colors text-left"
                            >
                              + 📐 Stunt Ramp
                            </button>
                            <button
                              type="button"
                              onClick={() => spawnDriveProp('roadBarrier', 'Hazard Barrier')}
                              className="px-2 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-600 dark:text-rose-300 transition-colors text-left"
                            >
                              + 🚧 Barrier
                            </button>
                            <button
                              type="button"
                              onClick={() => spawnDriveProp('checkpointArch', 'Rally Arch')}
                              className="col-span-2 px-2 py-1 rounded-lg bg-[#2BB673]/20 hover:bg-[#2BB673]/30 border border-[#2BB673]/40 text-[#15803D] dark:text-[#6EE7B7] transition-colors text-center"
                            >
                              + 🏁 Rally Checkpoint Arch
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {currentLevel.gameplayMode !== 'driving' && (
                    <div className="space-y-2 pt-2 border-t border-[#365B43]/50">
                      <label className="flex items-center justify-between text-[11px] font-bold cursor-pointer text-[#17281E] dark:text-[#EFE9DB]">
                        <span>Escort Baby Duckling</span>
                        <input
                          type="checkbox"
                          checked={Boolean(currentLevel.startWithDuckling)}
                          onChange={(e) =>
                            store.updateLevel('toggle baby duckling companion', (lvl) => ({
                              ...lvl,
                              startWithDuckling: e.target.checked,
                            }))
                          }
                          className="accent-[#F3C454] w-4 h-4"
                        />
                      </label>
                      <textarea
                        rows={2}
                        value={currentLevel.heroIntroSpeech ?? ''}
                        onChange={(e) =>
                          store.updateLevel(
                            'edit hero intro speech',
                            (lvl) => ({ ...lvl, heroIntroSpeech: e.target.value || undefined }),
                            false
                          )
                        }
                        placeholder="Opening hero dialogue…"
                        className="w-full px-2 py-1 rounded-lg bg-[#D1E2CE] dark:bg-[#0F1C14] border border-[#365B43] text-[#17281E] dark:text-[#EFE9DB] text-[11px] resize-none"
                      />
                      <DialogueVoiceEditor
                        dialogueText={currentLevel.heroIntroSpeech ?? ''}
                        voiceConfig={currentLevel.heroIntroVoice}
                        projectChatSettings={currentProject.chatSettings}
                        singleLineOnly
                        compact
                        labelPrefix="Intro"
                        onChange={(nextVoice) =>
                          store.updateLevel(
                            'update hero intro voice-over',
                            (lvl) => ({ ...lvl, heroIntroVoice: nextVoice }),
                            true
                          )
                        }
                      />
                    </div>
                  )}

                  {/* Storybook Framing */}
                  <div className="space-y-2 pt-2 border-t border-[#365B43]/50">
                    <label className="flex items-center justify-between text-[11px] font-bold cursor-pointer text-[#17281E] dark:text-[#EFE9DB]">
                      <span>Storybook Framing</span>
                      <input
                        type="checkbox"
                        checked={Boolean(currentProject.storybook?.enabled)}
                        onChange={(e) => {
                          const nextEnabled = e.target.checked;
                          store.updateProject('toggle storybook framing', (proj) => ({
                            ...proj,
                            storybook: {
                              ...(proj.storybook ?? defaultStorybookConfig()),
                              enabled: nextEnabled,
                            },
                          }));
                        }}
                        className="accent-[#F3C454] w-4 h-4"
                      />
                    </label>
                    {currentProject.storybook?.enabled && (() => {
                      const sb = currentProject.storybook ?? defaultStorybookConfig();
                      return (
                        <div className="space-y-1.5">
                          <select
                            value={sb.theme}
                            onChange={(e) =>
                              store.updateProject('change storybook theme', (proj) => ({
                                ...proj,
                                storybook: {
                                  ...(proj.storybook ?? defaultStorybookConfig()),
                                  theme: e.target.value as StorybookThemeId,
                                },
                              }))
                            }
                            className="w-full px-2 py-1 rounded-lg bg-[#D1E2CE] dark:bg-[#0F1C14] border border-[#365B43] text-[#17281E] dark:text-[#EFE9DB] text-[11px] font-semibold"
                          >
                            {StorybookThemeCatalog.map((t) => (
                              <option key={t.id} value={t.id} className="bg-white dark:bg-[#15251B]">
                                {t.title}
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={currentLevel.chapterTitle ?? ''}
                            onChange={(e) =>
                              store.updateLevel(
                                'edit chapter title',
                                (lvl) => ({ ...lvl, chapterTitle: e.target.value }),
                                false
                              )
                            }
                            placeholder="Chapter Title…"
                            className="w-full px-2 py-1 rounded-lg bg-[#D1E2CE] dark:bg-[#0F1C14] border border-[#365B43] text-[#17281E] dark:text-[#EFE9DB] text-[11px]"
                          />
                          <textarea
                            rows={2}
                            value={sb.prologueText ?? ''}
                            onChange={(e) =>
                              store.updateProject(
                                'edit prologue',
                                (proj) => ({
                                  ...proj,
                                  storybook: {
                                    ...(proj.storybook ?? defaultStorybookConfig()),
                                    prologueText: e.target.value,
                                  },
                                }),
                                false
                              )
                            }
                            placeholder="Prologue narration…"
                            className="w-full px-2 py-1 rounded-lg bg-[#D1E2CE] dark:bg-[#0F1C14] border border-[#365B43] text-[#17281E] dark:text-[#EFE9DB] text-[11px] resize-none"
                          />
                        </div>
                      );
                    })()}
                  </div>

                  {/* In-Game Cottage & Village Builder */}
                  {currentLevel.gameplayMode !== 'driving' && currentLevel.environmentType !== 'sideScroller' && (() => {
                    const pb = currentLevel.playerBuilding ?? defaultPlayerBuildingConfig();
                    const promotedCount = currentLevel.promotedVillagePieces?.length ?? 0;
                    const patchPb = (label: string, patch: Partial<typeof pb>) =>
                      store.updateLevel(label, (lvl) => ({
                        ...lvl,
                        playerBuilding: {
                          ...(lvl.playerBuilding ?? defaultPlayerBuildingConfig()),
                          ...patch,
                        },
                      }));
                    return (
                      <div className="space-y-2 pt-2 border-t border-[#365B43]/50">
                        <label className="flex items-center justify-between text-[11px] font-bold cursor-pointer text-[#17281E] dark:text-[#EFE9DB]">
                          <span>In-Game Cottage Builder</span>
                          <input
                            type="checkbox"
                            checked={pb.enabled}
                            onChange={(e) => patchPb('toggle player building', { enabled: e.target.checked })}
                            className="accent-[#F3C454] w-4 h-4"
                          />
                        </label>
                        {pb.enabled && (
                          <div className="space-y-2">
                            <div className="grid grid-cols-2 gap-1">
                              {(
                                [
                                  { id: 'freeBuild', label: 'Cozy Free-Build' },
                                  { id: 'gatherResources', label: 'Gather Resources' },
                                ] as { id: PlayerBuildingEconomyMode; label: string }[]
                              ).map((opt) => (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => patchPb('change building economy mode', { economyMode: opt.id })}
                                  className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors ${
                                    pb.economyMode === opt.id
                                      ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                                      : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43] text-[#3C5C47] dark:text-[#A4BFA9]'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>

                            <select
                              value={pb.defaultStylePack}
                              onChange={(e) =>
                                patchPb('change default cottage style pack', {
                                  defaultStylePack: e.target.value as BuildingStylePackId,
                                })
                              }
                              className="w-full px-2 py-1 rounded-lg bg-[#D1E2CE] dark:bg-[#0F1C14] border border-[#365B43] text-[#17281E] dark:text-[#EFE9DB] text-[11px] font-semibold"
                            >
                              {BUILDING_STYLE_PACKS.map((pack) => (
                                <option key={pack.id} value={pack.id} className="bg-white dark:bg-[#15251B]">
                                  Style: {pack.name}
                                </option>
                              ))}
                            </select>

                            {pb.economyMode === 'gatherResources' && (
                              <label className="flex items-center justify-between text-[11px] cursor-pointer text-[#3C5C47] dark:text-[#A4BFA9]">
                                <span>Starter Builder Pouch</span>
                                <input
                                  type="checkbox"
                                  checked={pb.starterPouch}
                                  onChange={(e) =>
                                    patchPb('toggle starter builder pouch', { starterPouch: e.target.checked })
                                  }
                                  className="accent-[#F3C454] w-3.5 h-3.5"
                                />
                              </label>
                            )}

                            <label className="flex items-center justify-between text-[11px] cursor-pointer text-[#3C5C47] dark:text-[#A4BFA9]">
                              <span>Living Villagers Move In</span>
                              <input
                                type="checkbox"
                                checked={pb.livingVillagers}
                                onChange={(e) =>
                                  patchPb('toggle living villagers', { livingVillagers: e.target.checked })
                                }
                                className="accent-[#F3C454] w-3.5 h-3.5"
                              />
                            </label>

                            {promotedCount > 0 && (
                              <div className="flex items-center justify-between text-[10px] text-[#3C5C47] dark:text-[#A4BFA9] pt-1 border-t border-[#365B43]/40">
                                <span>Saved village: {promotedCount} pieces</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    store.updateLevel('clear saved village pieces', (lvl) => ({
                                      ...lvl,
                                      promotedVillagePieces: undefined,
                                    }))
                                  }
                                  className="text-rose-500 hover:underline font-semibold"
                                >
                                  Clear
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>

                {/* Objectives */}
                <div className="space-y-1.5">
                  <FieldLabel text="Goals shown to player" />
                  {currentLevel.objectives.map((obj) => (
                    <div
                      key={obj.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-[#17281E] dark:text-[#EFE9DB] text-[11px]"
                    >
                      <span className="truncate">{obj.text}</span>
                      <button
                        type="button"
                        onClick={() =>
                          store.updateLevel('remove goal', (lvl) => ({
                            ...lvl,
                            objectives: lvl.objectives.filter((o) => o.id !== obj.id),
                          }))
                        }
                        className="text-[#557761] dark:text-[#9CB0A3] hover:text-[#F2545B]"
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  ))}
                  <div className="flex gap-1">
                    <input
                      type="text"
                      value={newObjective}
                      onChange={(e) => setNewObjective(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleAddObjective();
                      }}
                      placeholder="Add a goal…"
                      className="flex-1 px-2.5 py-1 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] text-[#17281E] dark:text-[#EFE9DB] text-xs focus:outline-none focus:border-[#F3C454]"
                    />
                    <button
                      type="button"
                      onClick={handleAddObjective}
                      className="px-2.5 py-1 rounded-xl bg-[#F3C454] border-2 border-[#2F503B] text-[#171C18] text-[11px] font-black"
                    >
                      Add
                    </button>
                  </div>
                </div>

                {/* Start / Portal / Reset */}
                <div className="space-y-1.5 pt-1 border-t border-[#365B43]/50">
                  <label className="flex items-center justify-between text-xs font-semibold cursor-pointer text-[#17281E] dark:text-[#EFE9DB]">
                    <span>Hero start spot</span>
                    <input
                      type="checkbox"
                      checked={currentLevel.hasStart}
                      onChange={(e) =>
                        store.updateLevel('toggle start', (lvl) => ({
                          ...lvl,
                          hasStart: e.target.checked,
                        }))
                      }
                      className="accent-[#F3C454] w-4 h-4"
                    />
                  </label>
                  <label className="flex items-center justify-between text-xs font-semibold cursor-pointer text-[#17281E] dark:text-[#EFE9DB]">
                    <span>Exit portal</span>
                    <input
                      type="checkbox"
                      checked={currentLevel.hasPortal}
                      onChange={(e) =>
                        store.updateLevel('toggle portal', (lvl) => ({
                          ...lvl,
                          hasPortal: e.target.checked,
                        }))
                      }
                      className="accent-[#F3C454] w-4 h-4"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-2 text-xs font-semibold cursor-pointer text-[#17281E] dark:text-[#EFE9DB]">
                    <span>Fog of War (hide untravelled map)</span>
                    <input
                      type="checkbox"
                      checked={Boolean(currentProject.worldMapFogOfWar)}
                      onChange={(e) =>
                        store.updateProject('toggle map fog of war', (proj) => ({
                          ...proj,
                          worldMapFogOfWar: e.target.checked,
                        }))
                      }
                      className="accent-[#2BB673] w-4 h-4 shrink-0"
                    />
                  </label>
                  {envType === 'openWorld' && (
                    <button
                      type="button"
                      onClick={() => store.resetTerrain()}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] text-xs font-semibold text-[#3C5C47] dark:text-[#A4BFA9] hover:text-[#F2545B]"
                    >
                      <RotateCcw size={12} />
                      <span>Reset world ground</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
    </>
  );

  // Effective step respects non-openWorld modes cleanly (e.g. dungeon/driving/storybook jump straight to populate)
  const effectiveBuildStep: WorldBuildStep =
    envType !== 'openWorld'
      ? isOrganicSideScroller && worldBuildStep === 'shapeLand'
        ? 'shapeLand'
        : 'populateLand'
      : isWorldMapScope
      ? worldBuildStep === 'paintLands'
        ? 'paintLands'
        : 'paintWorld'
      : worldBuildStep === 'populateLand'
      ? 'populateLand'
      : 'shapeLand';

  // Live landmass & painted-region stats from WorldMap so the tutorial reacts dynamically
  const { landCellCount, paintedRegionCount } = useMemo(() => {
    if (!wm) return { landCellCount: 0, paintedRegionCount: 0 };
    let landCells = 0;
    const paintedCodes = new Set<number>();
    const mask = wm.landMask;
    const grid = wm.regionGrid;
    for (let i = 0; i < mask.length; i++) {
      if (mask[i] === 1) {
        landCells++;
        const code = grid[i];
        if (code > 0) paintedCodes.add(code);
      }
    }
    return { landCellCount: landCells, paintedRegionCount: paintedCodes.size };
  }, [wm]);

  const prevWmRevRef = useRef<number>(wm?.revision ?? 0);
  useEffect(() => {
    const rev = wm?.revision ?? 0;
    if (rev === prevWmRevRef.current) return;
    prevWmRevRef.current = rev;
    if (effectiveBuildStep === 'paintWorld') {
      if (store.worldMapBrushMode === 'terrain') setHasPaintedInStep1(true);
      if (store.worldMapBrushMode === 'eraseTerrain') setHasUsedOceanInStep1(true);
    }
  }, [wm?.revision, effectiveBuildStep, store.worldMapBrushMode]);

  const prevTerrainRevRef = useRef<number>(currentLevel.terrain?.revision ?? 0);
  useEffect(() => {
    const rev = currentLevel.terrain?.revision ?? 0;
    if (rev === prevTerrainRevRef.current) return;
    prevTerrainRevRef.current = rev;
    if (effectiveBuildStep === 'shapeLand') {
      setHasShapedLandInStep3(true);
      if (store.activeWorldDomain === 'mountains') {
        setHasPaintedMountainsInStep3(true);
      } else if (store.activeWorldDomain === 'water') {
        setHasPaintedWaterInStep3(true);
        setRightControlsCalloutDismissed(true);
      }
    }
  }, [currentLevel.terrain?.revision, effectiveBuildStep, store.activeWorldDomain]);

  // Keep worldBuildStep in sync when user enters a Land (e.g. double-clicking in 2D Atlas)
  const prevScopeRef = useRef(store.worldEditorScope);
  const skipNextScopeResetRef = useRef(false);
  useEffect(() => {
    const prev = prevScopeRef.current;
    prevScopeRef.current = store.worldEditorScope;
    if (envType !== 'openWorld') return;
    if (prev === 'worldMap' && store.worldEditorScope !== 'worldMap') {
      if (skipNextScopeResetRef.current) {
        skipNextScopeResetRef.current = false;
        return;
      }
      if (
        store.showingFxLibrary ||
        store.activeWorldDomain === 'buildings' ||
        store.activeWorldDomain === 'particleFx'
      ) {
        setWorldBuildStep('populateLand');
        store.setWorldViewMode('3d');
        setRailPanelMode('inspector');
        setRightSheetOpen(true);
        return;
      }
      setWorldBuildStep('shapeLand');
      store.setWorldViewMode('3d');
      selectWorldDomain('mountains');
      setRailPanelMode('inspector');
      setRightSheetOpen(true);
    } else if (prev !== 'worldMap' && store.worldEditorScope === 'worldMap') {
      setWorldBuildStep((cur) => (cur === 'paintLands' ? 'paintLands' : 'paintWorld'));
      store.setWorldViewMode('2d');
      setRightSheetOpen(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.worldEditorScope, envType]);

  // Auto-advance to 3D level populateLand whenever an entity/building/FX domain or FX library dock is opened
  useEffect(() => {
    if (store.showingFxLibrary) {
      if (envType === 'openWorld' && store.worldEditorScope === 'worldMap') {
        store.enterWorldEditorScope(currentLevel.id);
      }
      if (store.worldViewMode !== '3d') store.setWorldViewMode('3d');
      setWorldBuildStep('populateLand');
      setRailPanelMode('inspector');
      setRightSheetOpen(true);
    }
  }, [store.showingFxLibrary, store.worldEditorScope, store.worldViewMode, envType, currentLevel.id, store]);

  useEffect(() => {
    if (store.activeWorldDomain === 'buildings' || store.activeWorldDomain === 'particleFx') {
      if (envType === 'openWorld' && store.worldEditorScope === 'worldMap') {
        store.enterWorldEditorScope(currentLevel.id);
      }
      if (store.worldViewMode !== '3d') store.setWorldViewMode('3d');
      setWorldBuildStep('populateLand');
      setRailPanelMode('inspector');
      setRightSheetOpen(true);
      if (store.activeWorldDomain === 'particleFx' && !store.showingFxLibrary) {
        store.setShowingFxLibrary(true);
      }
    }
  }, [store.activeWorldDomain, store.worldEditorScope, store.worldViewMode, envType, currentLevel.id, store]);

  // Arm Paint Land brush automatically on initial entry into Step 1
  const didInitStep1BrushRef = useRef(false);
  useEffect(() => {
    if (didInitStep1BrushRef.current) return;
    if (envType === 'openWorld' && isWorldMapScope && effectiveBuildStep === 'paintWorld') {
      didInitStep1BrushRef.current = true;
      setWorldMapSelectMode(false);
      store.setWorldMapBrushMode('terrain');
      setTool('terrain');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [envType, isWorldMapScope, effectiveBuildStep]);

  const selectedColorRegion =
    wmRegions.find((r) => r.code === store.selectedWorldLandCode) ?? wmRegions[0] ?? null;
  const is2DView = store.worldViewMode === '2d' && envType === 'openWorld';

  useEffect(() => {
    if (is2DView || isWorldMapScope || store.isPlaying) {
      setImmerseActive(false);
    }
  }, [is2DView, isWorldMapScope, store.isPlaying]);
  const isWmTerrainActive =
    !worldMapSelectMode && (is2DView || activeTool === 'terrain') && store.worldMapBrushMode === 'terrain';
  const isWmOceanActive =
    !worldMapSelectMode && (is2DView || activeTool === 'terrain') && store.worldMapBrushMode === 'eraseTerrain';
  const isWmColorLandActive =
    !worldMapSelectMode && (is2DView || activeTool === 'terrain') && store.worldMapBrushMode === 'paintLand';
  const isWmPickActive = worldMapSelectMode || (!is2DView && activeTool !== 'terrain');
  const isWmClearActive =
    !worldMapSelectMode && (is2DView || activeTool === 'terrain') && store.worldMapBrushMode === 'clearLand';

  const activateWorldMapBrush = (mode: 'terrain' | 'eraseTerrain' | 'paintLand' | 'clearLand') => {
    setWorldMapSelectMode(false);
    store.setWorldMapBrushMode(mode);
    setTool('terrain');
  };

  // --- 4-STEP WORKFLOW TRANSITION HANDLERS ---
  const enterPaintWorldStep = () => {
    if (envType === 'openWorld' && store.worldEditorScope !== 'worldMap') {
      store.enterWorldEditorScope('worldMap');
    }
    store.setWorldViewMode('2d');
    setWorldBuildStep('paintWorld');
    activateWorldMapBrush('terrain');
    setRightSheetOpen(true);
  };

  const enterPaintLandsStep = () => {
    if (envType === 'openWorld' && store.worldEditorScope !== 'worldMap') {
      store.enterWorldEditorScope('worldMap');
    }
    store.setWorldViewMode('2d');
    setWorldBuildStep('paintLands');
    const target = selectedColorRegion ?? wmRegions[0] ?? store.addWorldLandRegion('Land 1');
    if (target) {
      store.setSelectedWorldLandCode(target.code);
    }
    activateWorldMapBrush('paintLand');
    setRightSheetOpen(true);
  };

  const enterShapeLandStep = (explicitLevelId?: string) => {
    if (envType === 'openWorld') {
      const chosenRegion =
        (explicitLevelId ? wmRegions.find((r) => r.levelId === explicitLevelId) : null) ??
        selectedColorRegion ??
        wmRegions[0] ??
        store.addWorldLandRegion('Land 1');
      const targetLevelId = explicitLevelId ?? chosenRegion?.levelId ?? currentLevel.id;
      if (store.worldEditorScope !== targetLevelId) {
        store.enterWorldEditorScope(targetLevelId);
      }
      store.setWorldViewMode('3d');
    }
    setWorldBuildStep('shapeLand');
    setRailPanelMode('inspector');
    selectWorldDomain('mountains');
    setRightSheetOpen(true);
  };

  const enterPopulateLandStep = () => {
    setWorldBuildStep('populateLand');
    setRailPanelMode('assets');
    if (store.activeWorldDomain === 'atmosphere' || isTerrainDomain || store.activeWorldDomain === 'flora') {
      selectWorldDomain('select');
    }
    setRightSheetOpen(true);
  };

  const handleStartEmptyOcean = () => {
    store.startWorldFromScratch('world');
    store.setWorldViewMode('2d');
    setWorldBuildStep('paintWorld');
    setHasPaintedInStep1(false);
    setHasUsedOceanInStep1(false);
    setHasCustomizedLandInStep2(false);
    setGuideCollapsed(false);
    activateWorldMapBrush('terrain');
    setRightSheetOpen(true);
  };

  const handleLoadDemoWorld = () => {
    skipNextScopeResetRef.current = true;
    store.loadDemoFloatingIslandWorld();
    store.setWorldViewMode('3d');
    setWorldBuildStep('populateLand');
    setHasPaintedInStep1(true);
    setHasUsedOceanInStep1(false);
    setHasCustomizedLandInStep2(true);
    setHasShapedLandInStep3(true);
    setRailPanelMode('inspector');
    setRightSheetOpen(true);
  };

  const ATMOSPHERE_TABS: {
    id: AtmosphereSectionId;
    label: string;
    Icon: React.FC<{ size?: number; className?: string }>;
  }[] = [
    { id: 'skyTime', label: 'Sky', Icon: CloudSun },
    { id: 'fogMist', label: 'Fog', Icon: CloudFog },
    { id: 'weatherWind', label: 'Weather', Icon: Wind },
    { id: 'sunRays', label: 'Rays', Icon: Sun },
    { id: 'styleBiome', label: 'Style', Icon: Palette },
    { id: 'postFx', label: 'Post', Icon: Film },
    { id: 'horizonVista', label: 'Vista', Icon: Mountain },
  ];

  const sheetTitle =
    effectiveBuildStep === 'paintWorld'
      ? 'World Brush'
      : effectiveBuildStep === 'paintLands'
      ? selectedColorRegion?.name ?? 'Paint Your Lands'
      : railPanelMode === 'scene'
      ? 'Scene List'
      : railPanelMode === 'assets'
      ? 'Cast & Props'
      : store.activeWorldDomain === 'atmosphere'
      ? 'Sky & Mood'
      : store.activeWorldDomain === 'mountains'
      ? 'Terrain'
      : store.activeWorldDomain === 'water'
      ? 'Lakes & Rivers'
      : store.activeWorldDomain === 'caves'
      ? 'Secret Caves'
      : store.activeWorldDomain === 'grass'
      ? 'Grass & Meadows'
      : store.activeWorldDomain === 'dirtRoads'
      ? 'Paths & Trails'
      : store.activeWorldDomain === 'flora'
      ? 'Trees & Plants'
      : store.activeWorldDomain === 'buildings'
      ? 'Buildings'
      : store.activeWorldDomain === 'platformerKit'
      ? 'Platformer Kit'
      : store.activeWorldDomain === 'particleFx'
      ? 'Magic & FX'
      : store.selectedEntityID === HERO_START_ENTITY_ID
      ? currentProject.heroName
      : currentEntity
      ? currentEntity.name
      : 'Selected Item';

  // --- CONTEXTUAL KID-FRIENDLY TUTORIAL GUIDE COPY & SPOTLIGHT ---
  const activeGuide: WorldGuideCopy = useMemo(() => {
    if (effectiveBuildStep === 'paintWorld') {
      const hasPainted = landCellCount > 0 && (hasPaintedInStep1 || hasUsedOceanInStep1);
      if (!hasPainted) {
        return {
          stepIndex: 1,
          stepName: 'Paint Your World',
          headline: 'PAINT YOUR WORLD',
          body: '',
          spotlight: 'paintWorldLand',
        };
      }
      return {
        stepIndex: 1,
        stepName: 'Paint Your World',
        headline: 'NICE! NOW CLICK NEXT',
        body: 'When your entire world is painted, click **Next** to give it individual Lands.',
        spotlight: 'nextToPaintLands',
      };
    }

    if (effectiveBuildStep === 'paintLands') {
      if (paintedRegionCount === 0) {
        return {
          stepIndex: 2,
          stepName: 'Paint Your Lands',
          headline: 'PAINT YOUR FIRST LAND',
          body: '',
          spotlight: 'paintRegionBrush',
        };
      }
      if (paintedRegionCount === 1) {
        return {
          stepIndex: 2,
          stepName: 'Paint Your Lands',
          headline: 'ADD ANOTHER LAND',
          body: 'Tap **New Land** to paint another, or click **Next** to shape your lands!',
          spotlight: 'addNeighborLand',
        };
      }
      return {
        stepIndex: 2,
        stepName: 'Paint Your Lands',
        headline: 'SHAPE YOUR LANDS!',
        body: 'When you have all your lands, press **Next: Shape Your Lands**!',
        spotlight: 'nextToShapeLand',
      };
    }

    if (effectiveBuildStep === 'shapeLand') {
      // Stage 3A: Before mountains have been painted -> point friendly hand to Mountains
      if (!hasPaintedMountainsInStep3) {
        return {
          stepIndex: 3,
          stepName: 'Shape Your Lands',
          headline: 'TRY PAINTING SOME MOUNTAINS!',
          body:
            store.activeWorldDomain === 'mountains'
              ? 'Drag on the ground to raise peaks! Use the controls on the right.'
              : 'Tap **Mountains** on the left, then drag on the ground to raise peaks!',
          spotlight: store.activeWorldDomain === 'mountains' ? null : 'shapeMountains',
        };
      }
      // Stage 3B: Mountains painted, water not yet painted -> point friendly hand to Water
      if (!hasPaintedWaterInStep3) {
        return {
          stepIndex: 3,
          stepName: 'Shape Your Lands',
          headline: 'NOW ADD SOME WATER!',
          body:
            store.activeWorldDomain === 'water'
              ? 'Drag on the ground to paint lakes & rivers!'
              : 'Nice peaks! Tap **Water** on the left and drag on the ground.',
          spotlight: store.activeWorldDomain === 'water' ? null : 'shapeWater',
        };
      }
      // Stage 3C: Both mountains & water tried -> kid gets the picture! No more left-tool hands.
      return {
        stepIndex: 3,
        stepName: 'Shape Your Lands',
        headline: 'NEXT ADD A CAVE, GRASS, ROADS, OR TREES!',
        body: 'Explore any tool on the left — when your land looks awesome, press **Next: Make Characters**!',
        spotlight: null,
      };
    }

    // Step 4: Populate Your Lands
    const landName = currentLevel.name;
    if (railPanelMode === 'assets') {
      return {
        stepIndex: 4,
        stepName: 'Populate Your Lands',
        headline: `FILL ${landName.toUpperCase()} WITH LIFE!`,
        body: 'Drag or click characters, props, and your **Hero** from **Cast & Props** on the right to drop them right onto your Land!',
        hint: 'Try **BUILDINGS** on the left to construct cottages, castles, and bridges.',
        spotlight: 'nextToPlay',
      };
    }
    if (store.activeWorldDomain === 'buildings' || store.activeWorldDomain === 'platformerKit') {
      return {
        stepIndex: 4,
        stepName: 'Populate Your Lands',
        headline: 'BUILD HOUSES & STRUCTURES!',
        body: 'Pick a **Wall**, **Roof**, **Door**, or **Bridge** block from the tray below, then click anywhere on the ground to snap it into place.',
        spotlight: 'nextToPlay',
      };
    }
    if (store.activeWorldDomain === 'particleFx') {
      return {
        stepIndex: 4,
        stepName: 'Populate Your Lands',
        headline: 'ADD MAGICAL EFFECTS!',
        body: 'Place **Campfires**, **Fireflies**, **Waterfalls**, or glowing magic sparkles to bring extra wonder to your scene.',
        spotlight: 'nextToPlay',
      };
    }
    if (store.activeWorldDomain === 'atmosphere') {
      return {
        stepIndex: 4,
        stepName: 'Populate Your Lands',
        headline: 'SET THE SKY & MOOD!',
        body: 'Pick **Sunny Mornings**, **Golden Sunsets**, **Starry Nights**, gentle **Rain**, or **Snow** to match your adventure’s vibe.',
        spotlight: 'nextToPlay',
      };
    }
    return {
      stepIndex: 4,
      stepName: 'Populate Your Lands',
      headline: `POPULATE ${landName.toUpperCase()}!`,
      body: 'Click any item with **Select** to **Move**, **Turn**, or **Resize** it — or open **CAST & PROPS** on the left to add friends and treasures!',
      hint: 'Ready to explore? Hit **PLAY YOUR WORLD** in the bottom right!',
      spotlight: 'populateCast',
    };
  }, [
    effectiveBuildStep,
    landCellCount,
    hasPaintedInStep1,
    hasUsedOceanInStep1,
    paintedRegionCount,
    hasCustomizedLandInStep2,
    hasShapedLandInStep3,
    currentLevel.name,
    store.activeWorldDomain,
    railPanelMode,
  ]);

  const leftToolCount =
    effectiveBuildStep === 'paintWorld'
      ? 2
      : effectiveBuildStep === 'paintLands'
      ? 4
      : 6;

  // Spatial awareness: position and flow left-rail tools strictly clear of the tutorial card at any viewport size
  const leftToolLayout = useMemo(() => {
    const containerH = Math.max(360, guideBounds.containerHeight || 800);
    const bottomReserve = isWorldMapScope ? 92 : 16;
    const topMargin = 14;
    const gapFromGuide = 14;
    const singleColRight = 108;
    const normalRowH = 92;
    const compactRowH = 74;

    const overlapsHorizontally = guideBounds.left < singleColRight + 12;

    if (!overlapsHorizontally) {
      // Tutorial box is to the right of the rail or dragged away -> tools sit cleanly on far left rail!
      const availH = Math.max(80, containerH - bottomReserve - topMargin);
      const isCompact = leftToolCount * normalRowH > availH;
      return {
        top: topMargin,
        left: 12,
        columns: 1 as const,
        compact: isCompact,
      };
    }

    // Tutorial box overlaps horizontally with left rail:
    const belowTop = Math.max(topMargin, guideBounds.bottom + gapFromGuide);
    const belowAvail = Math.max(0, containerH - bottomReserve - belowTop);

    // 1. Try 1 column below the tutorial card
    if (leftToolCount * normalRowH <= belowAvail) {
      const extra = belowAvail - leftToolCount * normalRowH;
      return {
        top: belowTop + Math.min(20, Math.floor(extra * 0.2)),
        left: 12,
        columns: 1 as const,
        compact: false,
      };
    }

    if (leftToolCount * compactRowH <= belowAvail) {
      const extra = belowAvail - leftToolCount * compactRowH;
      return {
        top: belowTop + Math.min(14, Math.floor(extra * 0.15)),
        left: 12,
        columns: 1 as const,
        compact: true,
      };
    }

    // 2. Try 2 columns below the tutorial card
    const rows = Math.ceil(leftToolCount / 2);
    if (rows * normalRowH <= belowAvail) {
      const extra = belowAvail - rows * normalRowH;
      return {
        top: belowTop + Math.min(14, Math.floor(extra * 0.15)),
        left: 12,
        columns: 2 as const,
        compact: false,
      };
    }

    if (rows * compactRowH <= belowAvail) {
      return {
        top: belowTop,
        left: 12,
        columns: 2 as const,
        compact: true,
      };
    }

    // 3. Screen height is too short to fit tools below the tutorial card!
    // Spatially flow tools to the RIGHT of the tutorial box so they NEVER go under or off-screen!
    const sideLeft = Math.max(12, guideBounds.right + gapFromGuide);
    return {
      top: topMargin,
      left: sideLeft,
      columns: 1 as const,
      compact: false,
    };
  }, [guideBounds, isWorldMapScope, leftToolCount]);

  const worldViewportInsets = useMemo(
    () => ({
      left: leftToolLayout.left > 100 ? leftToolLayout.left + 96 : leftToolLayout.columns === 2 ? 204 : 112,
      right: isRightSheetVisible ? 388 : 16,
      top: 74,
      bottom: 72,
    }),
    [isRightSheetVisible, leftToolLayout]
  );

  const handleSelectShapeDomain = (
    domainId: 'mountains' | 'water' | 'caves' | 'grass' | 'dirtRoads' | 'flora'
  ) => {
    if (aiPanelState.isOpen) setContextualAiPanelOpen(false);
    setRailPanelMode('inspector');
    selectWorldDomain(domainId);
    setRightSheetOpen(true);
  };

  const handleSelectPopulateTool = (
    id: 'select' | 'castProps' | 'build' | 'fx' | 'sky' | 'scene'
  ) => {
    if (aiPanelState.isOpen) setContextualAiPanelOpen(false);
    setRightSheetOpen(true);
    if (id === 'scene') {
      setRailPanelMode('scene');
      return;
    }
    if (id === 'castProps') {
      setRailPanelMode('assets');
      if (store.activeWorldDomain !== 'select') selectWorldDomain('select');
      return;
    }
    setRailPanelMode('inspector');
    if (id === 'select') {
      selectWorldDomain('select');
    } else if (id === 'build') {
      selectWorldDomain(envType === 'sideScroller' ? 'platformerKit' : 'buildings');
    } else if (id === 'fx') {
      selectWorldDomain('particleFx');
    } else if (id === 'sky') {
      selectWorldDomain('atmosphere');
    }
  };

  const showSpotlight = !guideCollapsed && tutorialEnabled;
  const hideRightPanelForCleanOcean = effectiveBuildStep === 'paintWorld' && !aiPanelState.isOpen;

  return (
    <div className="relative w-full h-full min-h-0 overflow-hidden select-none bg-[#081B2C]">
      {/* FULL-BLEED EDGE-TO-EDGE 3D WORLD / 2D CARTOGRAPHER ATLAS CANVAS */}
      <div className="absolute inset-0">
        {!store.isPlaying &&
          (is2DView ? (
            <Overview2DPainter
              store={store}
              minimalChrome
              viewportInsets={worldViewportInsets}
              cameraNavMode={cameraNavMode}
              activePlacementAssetId={activePlacementAssetId}
              isPlacingHero={activeTool === 'add' && dropPreset === 'heroStart'}
              syncedLandTool={effectiveLand2DTool}
              syncedBrushRadius={land2DBrushRadius}
              onBrushRadiusChange={setLand2DBrushRadius}
              onLandToolChange={(nextTool) => {
                setLand2DToolOverride(nextTool);
                if (nextTool === 'plants') {
                  store.setActiveWorldDomain('flora');
                  setTool('terrain');
                  setBrush('scatterPlant');
                } else if (nextTool === 'wildflowers') {
                  store.setActiveWorldDomain('flora');
                  setTool('terrain');
                  setBrush('scatterFlower');
                } else if (nextTool === 'rocks') {
                  store.setActiveWorldDomain('mountains');
                  setTool('terrain');
                  setBrush('scatterRock');
                } else if (
                  nextTool === 'coniferWoods' ||
                  nextTool === 'deciduousWoods' ||
                  nextTool === 'bushes'
                ) {
                  store.setActiveWorldDomain('flora');
                  setTool('terrain');
                  setBrush('scatterTree');
                }
              }}
              syncedWorldMapSelectMode={worldMapSelectMode}
              onWorldMapSelectModeChange={setWorldMapSelectMode}
              hideWorldMapToolbar
              onPlacedHeroFrom2D={() => {
                setDropPreset(null);
                setTool('move');
              }}
              onPlaceCustomAssetAtWorldPoint={(assetId, wx, wz) => {
                const bp = store.placeWorldPointBoardHelper(wx, wz);
                placeCustomAssetAtPoint(assetId, bp);
              }}
              onSelectEntityFrom2D={(id) => {
                store.setSelectedEntityID(id);
                store.setActiveWorldDomain('select');
                setRailPanelMode('inspector');
                setRightSheetOpen(true);
              }}
            />
          ) : !store.isPlaying ? (
            <WorldViewport3D
              project={currentProject}
              level={currentLevel}
              viewportInsets={worldViewportInsets}
              hidePerfHud
              cameraNavMode={cameraNavMode}
              immerseActive={!is2DView && !isWorldMapScope && immerseActive}
              immerseViewMode={immerseViewMode}
              immerseTorchOn={immerseTorchOn}
              onExitImmerse={() => setImmerseActive(false)}
              customAssets={store.customAssets}
              selectedEntityID={store.selectedEntityID}
              playerPin={store.playFromPoint}
              tool={activeTool}
              brush={brush}
              brushRadius={brushRadius}
              brushFalloff={store.terrainBrushFalloff}
              gridSnap={store.worldGridSnap}
              isPlacingBuildingBlock={
                activeTool === 'add' && addPaletteMode === 'blocks' && !activePlaceFxTemplate
              }
              placementGhostSize={placementGhostSize}
              placementGhostRotation={placementGhostRotation}
              resolutionScale={store.viewportResolutionScale}
              shadowQuality={store.viewportShadowQuality}
              terrainQuality={store.terrainQuality}
              cameraAngleLocked={store.cameraAngleLocked}
              cameraFocusRequest={store.cameraFocusRequest}
              cameraPresetRequest={cameraPresetRequest}
              activeWorldDomain={store.activeWorldDomain}
              selectedWaterBodyId={store.selectedWaterBodyId}
              selectedCaveId={store.selectedCaveId}
              worldMap={wm}
              worldEditorScope={isWorldMapScope ? 'worldMap' : currentLevel.id}
              activeWorldRegionCode={store.activeWorldRegionCode}
              worldMapBrushMode={store.worldMapBrushMode}
              selectedWorldLandCode={store.selectedWorldLandCode}
              renderPaused={
                store.isPlaying ||
                store.treeMakerOpen ||
                store.showingTextureStudio ||
                store.objectMakerOpen ||
                store.plantMakerOpen ||
                store.characterMakerOpen ||
                store.monsterMakerOpen ||
                store.vertexPaintTarget !== null ||
                store.attributeModifierTarget !== null ||
                showingMap ||
                store.showingSkybox ||
                store.showingPostFx
              }
              buildingCurveGuide={
                activeTool === 'add' && addPaletteMode === 'blocks' && curveGuideEnabled
                  ? {
                      enabled: true,
                      curve: buildingCurve,
                      blockCount: curveBlockCount,
                      blockSize: placementGhostSize,
                      elevationY: 0,
                      pickMode: curvePickMode,
                    }
                  : null
              }
              onPickBuildingCurvePoint={handlePickBuildingCurvePoint}
              onDropCustomAsset={placeCustomAssetAtPoint}
              onDropHero={(pos) => {
                store.updateLevel('place hero start', (lvl) => ({
                  ...lvl,
                  hasStart: true,
                  startPoint: pos,
                }));
                store.moveEntity(HERO_START_ENTITY_ID, pos, true);
                store.setSelectedEntityID(HERO_START_ENTITY_ID);
                setDropPreset(null);
                setTool('move');
                store.setActiveWorldDomain('select');
                setRailPanelMode('inspector');
                setRightSheetOpen(true);
              }}
              onSelectEntity={(id) => {
                store.setSelectedEntityID(id);
                if (id) {
                  store.setActiveWorldDomain('select');
                  setRailPanelMode('inspector');
                  setRightSheetOpen(true);
                }
              }}
              onSelectWaterBody={(id) => {
                store.setSelectedWaterBodyId(id);
                if (id) {
                  store.setSelectedEntityID(null);
                  store.setActiveWorldDomain('water');
                  setRailPanelMode('inspector');
                  setRightSheetOpen(true);
                }
              }}
              onSelectCave={(id) => {
                store.setSelectedCaveId(id);
                if (id) {
                  store.setSelectedEntityID(null);
                  store.setActiveWorldDomain('caves');
                  setRailPanelMode('inspector');
                  setRightSheetOpen(true);
                }
              }}
              onSelectWorldLandFrom3D={(code) => {
                store.setSelectedWorldLandCode(code);
                if (code) setRightSheetOpen(true);
              }}
              onMoveEntity={(id, pos, elev) => store.moveEntity(id, pos, false, elev)}
              onRotateEntity={(id, deg) => {
                const rounded = Math.round(deg);
                if (id === HERO_START_ENTITY_ID) {
                  store.rotateHeroStart(rounded, false);
                  return;
                }
                store.updateEntity(
                  id,
                  'rotate item',
                  (e) => ({ ...e, rotation: rounded }),
                  false
                );
                if (keepToolAdjustments && id === store.selectedEntityID) {
                  const ent = currentLevel.entities.find((item) => item.id === id);
                  if (ent && (ent.buildingBlock || ent.kind === 'door')) {
                    setActiveBlockAdjustments((prev) => ({ ...prev, rotation: rounded }));
                  }
                }
              }}
              onRotateActiveTool={(deltaDeg) => {
                if (!keepToolAdjustments) setKeepToolAdjustments(true);
                setActiveBlockAdjustments((prev) => ({
                  ...prev,
                  rotation: (Math.round((prev.rotation + deltaDeg) / 45) * 45 + 360) % 360,
                }));
              }}
              onScaleEntity={(id, sc) => {
                store.updateEntity(id, 'resize item', (e) => ({ ...e, scale: sc }), false);
                if (keepToolAdjustments && id === store.selectedEntityID) {
                  const ent = currentLevel.entities.find((item) => item.id === id);
                  if (ent && (ent.buildingBlock || ent.kind === 'door')) {
                    setActiveBlockAdjustments((prev) => ({ ...prev, scale: sc }));
                  }
                }
              }}
              onWorldMapBrushStroke={(x, z, meta) =>
                store.applyWorldMapBrushStroke(
                  store.worldMapBrushMode,
                  x,
                  z,
                  brushRadius,
                  meta?.isStart ?? false,
                  meta?.isStart ?? false
                )
              }
              brushStrength={store.terrainBrushStrength}
              onBrushStroke={(x, z, meta) => {
                const floraCfg = resolveFloraScatterSettings(
                  currentLevel.terrain?.floraScatterSettings
                );
                const activeFlowerKeys = getActiveFlowerVariantKeys(floraCfg);
                const activePlantKeys = getActivePlantVariantKeys(floraCfg);
                store.applyBrush(
                  brush,
                  x,
                  z,
                  brushRadius,
                  meta?.isStart ?? false,
                  brush === 'scatterCustom' ? activeScatterAssetId : undefined,
                  {
                    strength: store.terrainBrushStrength,
                    falloff: store.terrainBrushFalloff,
                    flattenHeight:
                      store.terrainFlattenHeight !== null
                        ? store.terrainFlattenHeight
                        : meta?.sampledHeight,
                    ...(meta?.strokeDirX !== undefined ? { strokeDirX: meta.strokeDirX } : {}),
                    ...(meta?.strokeDirZ !== undefined ? { strokeDirZ: meta.strokeDirZ } : {}),
                    ...(meta?.roadBaselineHeights ? { roadBaselineHeights: meta.roadBaselineHeights } : {}),
                    ...(meta?.roadStrokeId ? { roadStrokeId: meta.roadStrokeId } : {}),
                    ...(meta?.waterStrokeId ? { waterStrokeId: meta.waterStrokeId } : {}),
                    ...(brush === 'scatterRock' ? { rockConfig: floraCfg.rocks } : {}),
                    ...(brush === 'scatterTree' ? { treeConfig: floraCfg.trees } : {}),
                    ...(brush === 'scatterFlower'
                      ? {
                          botanicalVariantKey: activeFlowerKeys[0],
                          botanicalVariantKeys: activeFlowerKeys,
                        }
                      : {}),
                    ...(brush === 'scatterPlant'
                      ? {
                          botanicalVariantKey: activePlantKeys[0],
                          botanicalVariantKeys: activePlantKeys,
                        }
                      : {}),
                  }
                );
              }}
              onCommitCaveStroke={(stroke) => store.commitCaveStroke(stroke)}
              onCommitRoadStroke={(roadStrokeId) => store.detectAndCreateRoadBridges(roadStrokeId)}
              bridgePickActive={bridgePickActive}
              bridgeAnchorStart={bridgeAnchorStart}
              onPickBridgePoint={(pt) => {
                if (!bridgeAnchorStart) {
                  setBridgeAnchorStart(pt);
                } else {
                  store.addBridgeBetweenPoints(bridgeAnchorStart, pt, bridgePickKind);
                  setBridgeAnchorStart(null);
                }
              }}
              onCommitSurfaceVineStroke={(stroke) => store.addSurfaceVineStroke(stroke)}
              onEraseSurfaceVinesAt={(pt, rad, rec) => store.eraseSurfaceVinesAt(pt, rad, rec)}
              fxBurstSignal={fxBurstSignal}
              fxPaused={store.isPlaying}
              draggingFxTemplate={
                draggingFxTemplate
                  ? {
                      id: draggingFxTemplate.id,
                      name: draggingFxTemplate.name,
                      accentHex: draggingFxTemplate.accentHex,
                    }
                  : null
              }
              onDropFxTemplate={handleDropFxTemplate}
              onDropPlatformerModule={placePlatformerModuleAtPoint}
              onAddAtPoint={(pos, elev) => {
                if (activePlaceFxTemplate) {
                  store.addFxTemplateAtPoint(activePlaceFxTemplate, pos, elev);
                  setPlaceFxTemplateId(null);
                  setTool('move');
                } else if (placePlatformerModuleId) {
                  placePlatformerModuleAtPoint(placePlatformerModuleId, pos, elev);
                } else if (activePlacementAssetId) {
                  placeCustomAssetAtPoint(activePlacementAssetId, pos, elev);
                } else if (addPaletteMode === 'blocks') {
                  if (keepToolAdjustments) {
                    const isDoor =
                      activeBuildShape === 'door' || activeBuildShape === 'rusticDoor';
                    const bbPatch: Partial<BuildingBlockConfig> = !isDoor
                      ? {
                          ...(activeBlockAdjustments.scaleX !== 1
                            ? { scaleX: activeBlockAdjustments.scaleX }
                            : {}),
                          ...(activeBlockAdjustments.scaleY !== 1
                            ? { scaleY: activeBlockAdjustments.scaleY }
                            : {}),
                          ...(activeBlockAdjustments.scaleZ !== 1
                            ? { scaleZ: activeBlockAdjustments.scaleZ }
                            : {}),
                          ...(activeBlockAdjustments.edgeWear > 0 ||
                          activeBuildMaterial === 'sandstone'
                            ? { edgeWear: activeBlockAdjustments.edgeWear }
                            : {}),
                          ...(activeBuildShape === 'archway' && activeBlockAdjustments.archStyle
                            ? { archStyle: activeBlockAdjustments.archStyle }
                            : {}),
                          ...(activeBuildShape === 'windowWall' &&
                          activeBlockAdjustments.windowStyle
                            ? { windowStyle: activeBlockAdjustments.windowStyle }
                            : {}),
                          ...(activeBuildShape === 'roofAFrame' ||
                          activeBuildShape === 'roofSlope'
                            ? {
                                ...(activeBlockAdjustments.roofStyle
                                  ? { roofStyle: activeBlockAdjustments.roofStyle }
                                  : {}),
                                ...(activeBlockAdjustments.roofMedievalTruss !== undefined
                                  ? {
                                      roofMedievalTruss: activeBlockAdjustments.roofMedievalTruss,
                                    }
                                  : {}),
                              }
                            : {}),
                          ...(activeBuildShape === 'roofGable' &&
                          activeBlockAdjustments.roofMedievalTruss !== undefined
                            ? { roofMedievalTruss: activeBlockAdjustments.roofMedievalTruss }
                            : {}),
                          ...(activeBuildShape === 'fence' && activeBlockAdjustments.fenceStyle
                            ? { fenceStyle: activeBlockAdjustments.fenceStyle }
                            : {}),
                          ...((activeBuildShape === 'beamLarge' ||
                            activeBuildShape === 'beamSmall' ||
                            activeBuildShape === 'plankTrim') &&
                          activeBlockAdjustments.beamOrientation
                            ? { beamOrientation: activeBlockAdjustments.beamOrientation }
                            : {}),
                        }
                      : {};
                    store.addBuildingBlockEntity(activeBuildShape, activeBuildMaterial, pos, {
                      elevationY: elev,
                      rotation: activeBlockAdjustments.rotation,
                      scale: activeBlockAdjustments.scale,
                      ...(isDoor && activeBlockAdjustments.doorConfig
                        ? {
                            doorConfig: {
                              ...activeBlockAdjustments.doorConfig,
                              frameMaterial: activeBuildMaterial,
                            },
                          }
                        : { buildingBlockPatch: bbPatch }),
                      ...(activeBlockAdjustments.materialVariant
                        ? { materialVariant: { ...activeBlockAdjustments.materialVariant } }
                        : {}),
                    });
                  } else {
                    store.addBuildingBlockEntity(activeBuildShape, activeBuildMaterial, pos, {
                      elevationY: elev,
                    });
                  }
                } else if (dropCustomAssetId) {
                  placeCustomAssetAtPoint(dropCustomAssetId, pos, elev);
                } else if (dropPreset === 'heroStart') {
                  store.moveEntity(HERO_START_ENTITY_ID, pos, true);
                  store.setSelectedEntityID(HERO_START_ENTITY_ID);
                  store.setActiveWorldDomain('select');
                  setDropPreset(null);
                  setTool('move');
                } else if (dropPreset === 'savePlinth') {
                  const created = store.addEntity(
                    'checkpoint',
                    'Save Plinth',
                    pos,
                    currentProject.savePlinthAssetId
                  );
                  if (created) {
                    store.updateEntity(
                      created.id,
                      'configure save plinth',
                      (ent) => ({
                        ...ent,
                        propPreset: 'savePlinth',
                        ...(elev !== undefined ? { elevationY: elev } : {}),
                      }),
                      false
                    );
                  }
                  setDropPreset(null);
                  setTool('move');
                } else {
                  const meta = EntityKindMeta[dropKind];
                  const created = store.addEntity(dropKind, meta.defaultName, pos);
                  if (created && elev !== undefined) {
                    store.updateEntity(
                      created.id,
                      'set cave floor elevation',
                      (ent) => ({ ...ent, elevationY: elev }),
                      false
                    );
                  }
                  setTool('move');
                }
              }}
            />
          ) : null)}
      </div>

      {/* HEFTY CENTERED TOP MAP BAR (HIDDEN ON STEP 1 OCEAN FOR A CLEAN, UNCLUTTERED CANVAS!) */}
      {effectiveBuildStep !== 'paintWorld' && (
      <div
        className="pointer-events-none absolute top-3 z-30 flex justify-center px-2"
        style={{ left: worldViewportInsets.left, right: worldViewportInsets.right }}
      >
        <div
          className={`pointer-events-auto inline-flex items-center gap-2 px-3 py-2 rounded-2xl max-w-full overflow-x-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden ${SKEUO_CHROME_BAR}`}
        >
          {/* STEP 2: PAINT YOUR LANDS */}
          {effectiveBuildStep === 'paintLands' && (
            <>
              <SkeuoHoverTip
                title="Back to World Shape"
                description="Return to Step 1 to grow your continents bigger or carve more ocean around your islands."
                placement="bottom"
              >
                <button
                  type="button"
                  onClick={enterPaintWorldStep}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                >
                  <ArrowLeft size={14} />
                  <span>World Shape</span>
                </button>
              </SkeuoHoverTip>

              <div className="w-[2px] h-7 bg-[#3F6E51]/60 shrink-0" />

              <div className="inline-flex items-center gap-2 px-1">
                <DrawnFlagLandIcon
                  size={22}
                  accent={selectedColorRegion?.colorHex ?? WORLD_TERRAIN_YELLOW}
                />
                <div className="leading-tight">
                  <div className="text-[10px] font-black uppercase tracking-wider text-[#F3C454]">
                    Step 2 of 4
                  </div>
                  <div className="text-sm font-display font-black text-white whitespace-nowrap">
                    Paint Your Lands
                  </div>
                </div>
              </div>
            </>
          )}

          {/* STEP 3 & STEP 4: SHAPE YOUR LANDS / POPULATE YOUR LANDS */}
          {(effectiveBuildStep === 'shapeLand' || effectiveBuildStep === 'populateLand') && (
            <>
              {/* Edit World Back Button (Open World only) */}
              {envType === 'openWorld' && (
                <SkeuoHoverTip
                  title="Edit World & Lands"
                  description="Jump back to your **WORLD ATLAS** to grow continents with **PAINT LAND** or repaint **LAND** boundaries anytime."
                  placement="bottom"
                >
                  <button
                    type="button"
                    data-testid="edit-world-btn"
                    onClick={enterPaintLandsStep}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                  >
                    <DrawnWorldIcon size={15} className="text-[#F3C454]" />
                    <span>Edit World</span>
                  </button>
                </SkeuoHoverTip>
              )}

              {/* Back to Shape Land button when in Step 4 */}
              {effectiveBuildStep === 'populateLand' &&
                (envType === 'openWorld' || isOrganicSideScroller) && (
                  <SkeuoHoverTip
                    title="Back to Shape Land"
                    description="Go back to **STEP 3: SHAPE YOUR LANDS** to sculpt more **MOUNTAINS**, **WATER**, **CAVES**, or **TREES**."
                    placement="bottom"
                  >
                    <button
                      type="button"
                      onClick={() => enterShapeLandStep(currentLevel.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                    >
                      <ArrowLeft size={14} />
                      <span>Shape Land</span>
                    </button>
                  </SkeuoHoverTip>
                )}

              <div className="w-[2px] h-7 bg-[#3F6E51]/60 shrink-0" />

              {/* Land / Level Switcher Dropdown */}
              <div className="relative">
                <SkeuoHoverTip
                  title="Switch Active Land"
                  description="Pick which **LAND** you want to work on right now, or jump back to **EDIT WORLD & LANDS**."
                  placement="bottom"
                >
                  <button
                    type="button"
                    onClick={() => setLandMenuOpen((v) => !v)}
                    data-testid="world-scope-dropdown"
                    className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
                  >
                    {activeRegion ? (
                      <span
                        className="w-3.5 h-3.5 rounded-full border-2 border-[#1B3324] shrink-0"
                        style={{ backgroundColor: activeRegion.colorHex }}
                      />
                    ) : (
                      <MapIcon size={14} className="shrink-0" />
                    )}
                    <span className="max-w-[140px] truncate">{currentLevel.name}</span>
                    <ChevronDown size={14} className="shrink-0" />
                  </button>
                </SkeuoHoverTip>

                {landMenuOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-20"
                      onClick={() => setLandMenuOpen(false)}
                    />
                    <div className="absolute left-0 mt-2.5 w-64 rounded-2xl p-2 space-y-1.5 z-30 bg-[#E6F0E4] dark:bg-[#13261B] border-[3px] border-[#365B43] dark:border-[#3F6E51] text-[#17281E] dark:text-[#F7F3E9] shadow-[0_14px_32px_rgba(0,0,0,0.5)]">
                      {envType === 'openWorld' ? (
                        <>
                          <div className="px-2 pt-0.5 text-[10px] font-black uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB0A3]">
                            Your Lands
                          </div>
                          {wmRegions.map((reg) => {
                            const active = currentLevel.id === reg.levelId;
                            return (
                              <button
                                key={reg.id}
                                type="button"
                                onClick={() => {
                                  store.enterWorldEditorScope(reg.levelId);
                                  setLandMenuOpen(false);
                                }}
                                className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-left text-xs font-black transition-colors ${
                                  active
                                    ? 'bg-[#F3C454] text-[#171C18]'
                                    : 'hover:bg-[#D5E4D2] dark:hover:bg-white/10'
                                }`}
                              >
                                <span
                                  className="w-3.5 h-3.5 rounded-full border-2 border-black/30 shrink-0"
                                  style={{ backgroundColor: reg.colorHex }}
                                />
                                <span className="truncate flex-1">{reg.name}</span>
                                {active && <Check size={13} />}
                              </button>
                            );
                          })}
                          {extraNonRegionLevels.map((lvl) => {
                            const active = currentLevel.id === lvl.id;
                            return (
                              <button
                                key={lvl.id}
                                type="button"
                                onClick={() => {
                                  store.enterWorldEditorScope(lvl.id);
                                  setLandMenuOpen(false);
                                }}
                                className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-left text-xs font-black transition-colors ${
                                  active
                                    ? 'bg-[#F3C454] text-[#171C18]'
                                    : 'hover:bg-[#D5E4D2] dark:hover:bg-white/10'
                                }`}
                              >
                                <MapIcon size={13} className="shrink-0" />
                                <span className="truncate flex-1">{lvl.name}</span>
                                {active && <Check size={13} />}
                              </button>
                            );
                          })}
                          <div className="border-t-2 border-[#365B43]/25 dark:border-white/10 pt-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setLandMenuOpen(false);
                                enterPaintLandsStep();
                              }}
                              className={`w-full flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-xs ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
                            >
                              <DrawnWorldIcon size={14} />
                              <span>Edit World &amp; Lands</span>
                            </button>
                          </div>
                        </>
                      ) : (
                        <>
                          {currentProject.levels.map((lvl, idx) => (
                            <button
                              key={lvl.id}
                              type="button"
                              onClick={() => {
                                store.enterWorldEditorScope(lvl.id);
                                setLandMenuOpen(false);
                              }}
                              className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left text-xs font-black transition-colors ${
                                lvl.id === currentLevel.id
                                  ? 'bg-[#F3C454] text-[#171C18]'
                                  : 'hover:bg-[#D5E4D2] dark:hover:bg-white/10'
                              }`}
                            >
                              <span className="truncate">
                                {idx + 1}. {lvl.name}
                              </span>
                              {lvl.id === currentLevel.id && <Check size={13} />}
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => {
                              store.addLevel();
                              setLandMenuOpen(false);
                            }}
                            className={`w-full flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-xs ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
                          >
                            <Plus size={14} />
                            <span>Add Level</span>
                          </button>
                        </>
                      )}
                    </div>
                  </>
                )}
              </div>

              {/* 3D / 2D View Switch (Open World only) */}
              {envType === 'openWorld' && (
                <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#0D1E14] border-2 border-[#2F533C]">
                  <button
                    type="button"
                    data-testid="world-view-3d"
                    onClick={() => store.setWorldViewMode('3d')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-black transition-colors ${
                      store.worldViewMode === '3d'
                        ? 'bg-[#F3C454] text-[#171C18] shadow-[inset_0_1px_0_rgba(255,255,255,0.75)]'
                        : 'text-[#C8D6CD] hover:text-white'
                    }`}
                  >
                    <DrawnCube3DIcon size={14} />
                    <span>3D</span>
                  </button>
                  <button
                    type="button"
                    data-testid="world-view-2d"
                    onClick={() => {
                      store.setWorldViewMode('2d');
                      if (store.activeWorldDomain === 'buildings') {
                        store.setActiveWorldDomain('select');
                      }
                      if (tool === 'add' && addPaletteMode === 'blocks') {
                        setTool('move');
                      }
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-black transition-colors ${
                      store.worldViewMode === '2d'
                        ? 'bg-[#F3C454] text-[#171C18] shadow-[inset_0_1px_0_rgba(255,255,255,0.75)]'
                        : 'text-[#C8D6CD] hover:text-white'
                    }`}
                  >
                    <DrawnMap2DIcon size={14} />
                    <span>2D</span>
                  </button>
                </div>
              )}

              {/* Lock Camera Angle Toggle in 3D */}
              {!is2DView && (
                <SkeuoHoverTip
                  title={store.cameraAngleLocked ? 'Unlock Camera' : 'Lock Camera While Painting'}
                  description={
                    store.cameraAngleLocked
                      ? '**CAMERA LOCKED** so dragging only paints. Click to spin around freely again.'
                      : 'Stops the **CAMERA** from spinning while you drag your sculpting brush.'
                  }
                  placement="bottom"
                >
                  <button
                    type="button"
                    onClick={() => store.setCameraAngleLocked(!store.cameraAngleLocked)}
                    aria-label={store.cameraAngleLocked ? 'Unlock camera angle' : 'Lock camera angle'}
                    className={`p-2 rounded-xl ${EMBOSSED_TAB_BASE} ${
                      store.cameraAngleLocked ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                    }`}
                  >
                    {store.cameraAngleLocked ? <Lock size={15} /> : <Unlock size={15} />}
                  </button>
                </SkeuoHoverTip>
              )}
            </>
          )}
        </div>
      </div>
      )}

      {/* UPPER-LEFT COLLAPSIBLE & MOVEABLE CONTEXTUAL TUTORIAL CARD */}
      <WorldGuideCard
        guide={activeGuide}
        collapsed={guideCollapsed}
        onToggleCollapsed={() => setGuideCollapsed((v) => !v)}
        tutorialEnabled={tutorialEnabled}
        onToggleTutorial={() => setTutorialEnabled((v) => !v)}
        onBoundsChange={setGuideBounds}
        extraAction={
          effectiveBuildStep === 'paintWorld'
            ? {
                label: 'Load Demo World',
                hoverTitle: 'Load Autumn Medieval Demo Village',
                hoverDescription:
                  'Loads **Maplebrook Hollow** — a peaceful autumn medieval village with two-story walk-in shops, blacksmith forge, tavern, bakery, apothecary, animals, crossroads signposts, and forest glade.',
                icon: <DrawnWorldIcon size={13} className="opacity-75" />,
                variant: 'subtle',
                onClick: handleLoadDemoWorld,
              }
            : null
        }
      />

      {/* BIG EMBOSSED SKEUOMORPHIC LEFT TOOL RAIL (SPATIALLY AWARE OF TUTORIAL BOX) */}
      <div
        style={{ top: leftToolLayout.top, left: leftToolLayout.left }}
        className={`pointer-events-none absolute z-25 overflow-visible transition-[top,left] duration-150 ease-out ${
          leftToolLayout.columns === 2 ? 'grid grid-cols-2 gap-2' : 'flex flex-col gap-2'
        }`}
      >
        {/* STEP 1 TOOLS: ONLY PAINT YOUR WORLD */}
        {effectiveBuildStep === 'paintWorld' && (
          <>
            <SkeuoToolButton
              label="Paint Land"
              icon={<DrawnPaintLandIcon size={leftToolLayout.compact ? 22 : 26} />}
              active={isWmTerrainActive}
              compact={leftToolLayout.compact}
              highlighted={showSpotlight && activeGuide.spotlight === 'paintWorldLand'}
              hoverTitle="Paint Land"
              hoverDescription="Click and drag on the blue ocean with **Paint Land** to draw big continents, islands, and coastlines!"
              hoverTip="**TIP:** Adjust **Brush Size** on the right or bottom bar to paint faster."
              onClick={() => activateWorldMapBrush('terrain')}
              testId="tool-paint-world-land"
            />
            <SkeuoToolButton
              label="Paint Ocean"
              icon={<DrawnOceanEraseIcon size={leftToolLayout.compact ? 22 : 26} />}
              active={isWmOceanActive}
              compact={leftToolLayout.compact}
              highlighted={showSpotlight && activeGuide.spotlight === 'paintWorldOcean'}
              hoverTitle="Paint Ocean (Eraser)"
              hoverDescription="Use **Paint Ocean** to erase land back into water and divide your world into smaller islands or coves!"
              hoverTip="Great for carving hidden bays, rivers, and island chains."
              onClick={() => activateWorldMapBrush('eraseTerrain')}
              testId="tool-paint-world-ocean"
            />
          </>
        )}

        {/* STEP 2 TOOLS: ONLY PAINT YOUR LANDS */}
        {effectiveBuildStep === 'paintLands' && (
          <>
            <SkeuoToolButton
              label="Paint Land"
              icon={
                <DrawnFlagLandIcon
                  size={leftToolLayout.compact ? 22 : 26}
                  accent={selectedColorRegion?.colorHex ?? WORLD_TERRAIN_YELLOW}
                />
              }
              active={isWmColorLandActive}
              compact={leftToolLayout.compact}
              highlighted={showSpotlight && activeGuide.spotlight === 'paintRegionBrush'}
              hoverTitle={`Paint ${selectedColorRegion?.name ?? 'Your Land'}`}
              hoverDescription="Drag **PAINT LAND** over your golden ground to paint where this Land belongs on your world map!"
              hoverTip="**TIP:** Give each Land its own **NAME** and **COLOR** in the panel on the right."
              onClick={() => {
                if (!selectedColorRegion) {
                  const created = store.addWorldLandRegion('Land 1');
                  if (created) store.setSelectedWorldLandCode(created.code);
                }
                activateWorldMapBrush('paintLand');
              }}
              testId="tool-paint-land-region"
            />
            <SkeuoToolButton
              label="New Land"
              icon={<DrawnAddIslandIcon size={leftToolLayout.compact ? 22 : 26} />}
              variant="green"
              compact={leftToolLayout.compact}
              highlighted={showSpotlight && activeGuide.spotlight === 'addNeighborLand'}
              hoverTitle="Add a New Land"
              hoverDescription="Click **NEW LAND** to create a brand-new Land with a fresh color so you can paint a neighbor kingdom right next door!"
              onClick={() => {
                const created = store.addWorldLandRegion();
                if (created) {
                  store.setSelectedWorldLandCode(created.code);
                  activateWorldMapBrush('paintLand');
                  setRightSheetOpen(true);
                }
              }}
              testId="tool-add-new-land"
            />
            <SkeuoToolButton
              label="Erase Color"
              icon={<DrawnClearTintIcon size={leftToolLayout.compact ? 22 : 26} />}
              active={isWmClearActive}
              compact={leftToolLayout.compact}
              hoverTitle="Erase Land Color"
              hoverDescription="Use **ERASE COLOR** to wipe off a Land’s color back to plain golden ground without erasing your island."
              onClick={() => activateWorldMapBrush('clearLand')}
              testId="tool-erase-land-color"
            />
            <SkeuoToolButton
              label="Pick Land"
              icon={<DrawnPickHandIcon size={leftToolLayout.compact ? 22 : 26} />}
              active={isWmPickActive}
              compact={leftToolLayout.compact}
              hoverTitle="Pick & Inspect Land"
              hoverDescription="Use **PICK LAND** to click any colored Land to edit its **NAME** and **COLOR** — or **DOUBLE-CLICK** it to jump inside!"
              onClick={() => {
                setWorldMapSelectMode(true);
                setTool('move');
              }}
              testId="tool-pick-land"
            />
          </>
        )}

        {/* STEP 3 TOOLS: ONLY LAND SHAPING (NO WEATHER, NO CAST/FX CLUTTER) */}
        {effectiveBuildStep === 'shapeLand' && (
          <>
            <SkeuoToolButton
              label="Terrain"
              icon={<Mountain size={leftToolLayout.compact ? 21 : 25} strokeWidth={2.4} />}
              active={store.activeWorldDomain === 'mountains'}
              compact={leftToolLayout.compact}
              highlighted={showSpotlight && activeGuide.spotlight === 'shapeMountains'}
              hoverTitle="Terrain Sculpt & Paint"
              hoverDescription="Use **TERRAIN** to sculpt hills, valleys, and cliffs with **SCULPT LAND**, or paint **GRASS**, **DIRT**, **SOIL**, **SAND**, **ROCKS**, and **SNOW** with **PAINT TEXTURE**!"
              hoverTip="**TIP:** Pick **RAISE**, **LOWER**, **SMOOTH**, **FLATTEN**, **BUMPY**, or **ERODE** on the right."
              onClick={() => handleSelectShapeDomain('mountains')}
              testId="tool-shape-mountains"
            />
            <SkeuoToolButton
              label="Water"
              icon={<Waves size={leftToolLayout.compact ? 21 : 25} strokeWidth={2.4} />}
              active={store.activeWorldDomain === 'water'}
              compact={leftToolLayout.compact}
              highlighted={showSpotlight && activeGuide.spotlight === 'shapeWater'}
              hoverTitle="Lakes & Rivers"
              hoverDescription="Use **WATER** to paint sparkling blue lakes, winding rivers, and cozy ponds right into your hills."
              onClick={() => handleSelectShapeDomain('water')}
              testId="tool-shape-water"
            />
            <SkeuoToolButton
              label="Caves"
              icon={<Compass size={leftToolLayout.compact ? 21 : 25} strokeWidth={2.4} />}
              active={store.activeWorldDomain === 'caves'}
              compact={leftToolLayout.compact}
              hoverTitle="Secret Caves"
              hoverDescription="Use **CAVES** to tunnel underground caverns right into hillsides and mountains for players to explore!"
              onClick={() => handleSelectShapeDomain('caves')}
              testId="tool-shape-caves"
            />
            <SkeuoToolButton
              label="Grass"
              icon={<Sprout size={leftToolLayout.compact ? 21 : 25} strokeWidth={2.4} />}
              active={store.activeWorldDomain === 'grass'}
              compact={leftToolLayout.compact}
              hoverTitle="Grass & Meadows"
              hoverDescription="Use **GRASS** to brush lush green fields, golden meadows, and swaying grass over your terrain."
              onClick={() => handleSelectShapeDomain('grass')}
              testId="tool-shape-grass"
            />
            <SkeuoToolButton
              label="Trails"
              icon={<Route size={leftToolLayout.compact ? 21 : 25} strokeWidth={2.4} />}
              active={store.activeWorldDomain === 'dirtRoads'}
              compact={leftToolLayout.compact}
              hoverTitle="Paths & Trails"
              hoverDescription="Use **TRAILS** to draw winding dirt roads and stone paths to guide explorers around your Land."
              onClick={() => handleSelectShapeDomain('dirtRoads')}
              testId="tool-shape-trails"
            />
            <SkeuoToolButton
              label="Flora"
              icon={<Trees size={leftToolLayout.compact ? 21 : 25} strokeWidth={2.4} />}
              active={store.activeWorldDomain === 'flora'}
              compact={leftToolLayout.compact}
              highlighted={showSpotlight && activeGuide.spotlight === 'shapeTrees'}
              hoverTitle="Flora & Forests"
              hoverDescription="Use **FLORA** to grow shady trees, wildflowers, plants, and lush groves with a quick brush stroke!"
              onClick={() => handleSelectShapeDomain('flora')}
              testId="tool-shape-trees"
            />
          </>
        )}

        {/* STEP 4 TOOLS: POPULATE YOUR LANDS (PEOPLE, OBJECTS, BUILDINGS, FX, SKY) */}
        {effectiveBuildStep === 'populateLand' && (
          <>
            <SkeuoToolButton
              label="Select"
              icon={<MousePointer2 size={leftToolLayout.compact ? 20 : 24} strokeWidth={2.4} />}
              active={railPanelMode === 'inspector' && store.activeWorldDomain === 'select'}
              compact={leftToolLayout.compact}
              hoverTitle="Select & Move Items"
              hoverDescription="Use **SELECT** to click any character, building, or prop in your Land to **MOVE**, **TURN**, or **RESIZE** it."
              onClick={() => handleSelectPopulateTool('select')}
              testId="tool-populate-select"
            />
            <SkeuoToolButton
              label="Cast & Props"
              icon={<Users size={leftToolLayout.compact ? 20 : 24} strokeWidth={2.4} />}
              active={railPanelMode === 'assets'}
              compact={leftToolLayout.compact}
              highlighted={showSpotlight && activeGuide.spotlight === 'populateCast'}
              hoverTitle="Cast & Props"
              hoverDescription="Open **CAST & PROPS** to add your **HERO**, friendly villagers, creatures, treasures, and custom creations!"
              onClick={() => handleSelectPopulateTool('castProps')}
              testId="tool-populate-cast"
            />
            <SkeuoToolButton
              label="Buildings"
              icon={<Hammer size={leftToolLayout.compact ? 20 : 24} strokeWidth={2.4} />}
              active={
                railPanelMode === 'inspector' &&
                (store.activeWorldDomain === 'buildings' ||
                  store.activeWorldDomain === 'platformerKit')
              }
              compact={leftToolLayout.compact}
              hoverTitle="Buildings & Structures"
              hoverDescription="Use **BUILDINGS** to snap together cozy cottages, castle walls, doors, towers, bridges, and fun obstacles!"
              onClick={() => handleSelectPopulateTool('build')}
              testId="tool-populate-buildings"
            />
            <SkeuoToolButton
              label="Effects"
              icon={<Sparkles size={leftToolLayout.compact ? 20 : 24} strokeWidth={2.4} />}
              active={railPanelMode === 'inspector' && store.activeWorldDomain === 'particleFx'}
              compact={leftToolLayout.compact}
              hoverTitle="Magic & Special Effects"
              hoverDescription="Use **EFFECTS** to drop campfires, floating fireflies, waterfalls, and glowing sparkles into your scene!"
              onClick={() => handleSelectPopulateTool('fx')}
              testId="tool-populate-fx"
            />
            <SkeuoToolButton
              label="Sky & Mood"
              icon={<CloudSun size={leftToolLayout.compact ? 20 : 24} strokeWidth={2.4} />}
              active={railPanelMode === 'inspector' && store.activeWorldDomain === 'atmosphere'}
              compact={leftToolLayout.compact}
              hoverTitle="Sky, Sun & Weather"
              hoverDescription="Open **SKY & MOOD** to set sunny skies, golden sunsets, starry nights, gentle rain, or snow."
              onClick={() => handleSelectPopulateTool('sky')}
              testId="tool-populate-sky"
            />
            <SkeuoToolButton
              label="Scene List"
              icon={<Settings2 size={leftToolLayout.compact ? 20 : 24} strokeWidth={2.4} />}
              active={railPanelMode === 'scene'}
              compact={leftToolLayout.compact}
              hoverTitle="Scene List & Settings"
              hoverDescription="Open **SCENE LIST** to see everything placed in this Land, jump to any item, and tweak game rules or music."
              onClick={() => handleSelectPopulateTool('scene')}
              testId="tool-populate-scene"
            />
          </>
        )}
      </div>

      {/* EXPAND ARROW TAB WHEN RIGHT CONTEXTUAL PANEL IS COLLAPSED */}
      {!isRightSheetVisible && !hideRightPanelForCleanOcean && (
        <div className="pointer-events-auto absolute right-3 top-3 z-25">
          <SkeuoHoverTip
            title={`Show ${sheetTitle}`}
            description="Expands the right **SETTINGS PANEL** so you can adjust **BRUSH SIZE** and options for your active tool."
            placement="left"
          >
            <button
              type="button"
              onClick={() => setRightSheetOpen(true)}
              aria-label={`Show ${sheetTitle} panel`}
              className={`inline-flex items-center gap-1.5 pl-2.5 pr-3.5 py-2.5 rounded-2xl text-xs ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
            >
              <ChevronLeft size={17} strokeWidth={3} />
              <span>{sheetTitle}</span>
            </button>
          </SkeuoHoverTip>
        </div>
      )}

      {/* FRIENDLY POP-UP CALLOUT JUST TO THE LEFT OF THE RIGHT PANEL WHEN STARTING STEP 3 */}
      {showSpotlight &&
        effectiveBuildStep === 'shapeLand' &&
        isRightSheetVisible &&
        !rightControlsCalloutDismissed &&
        !hasPaintedWaterInStep3 && (
          <div className="pointer-events-auto absolute right-[388px] top-16 z-30 w-64 rounded-2xl bg-gradient-to-b from-[#FDE047] to-[#F59E0B] border-[3px] border-[#1B3324] text-[#171C18] px-3.5 py-2.5 shadow-[0_10px_28px_rgba(0,0,0,0.55)]">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <span className="text-xl leading-none shrink-0 animate-bounce">👉</span>
                <p className="text-xs font-black uppercase leading-snug tracking-tight">
                  Over here are your controls for whichever thing you&apos;re painting!
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRightControlsCalloutDismissed(true)}
                className="px-1.5 py-0.5 rounded-md bg-black/15 hover:bg-black/25 text-[10px] font-black shrink-0"
              >
                OK
              </button>
            </div>
          </div>
        )}

      {/* SINGLE COLLAPSIBLE SKEUOMORPHIC RIGHT CONTEXTUAL PANEL (HIDDEN ON CLEAN STEP 1 OCEAN) */}
      {isRightSheetVisible && !hideRightPanelForCleanOcean && (
        <aside
          className={`pointer-events-auto absolute right-3 top-3 bottom-[76px] w-[336px] sm:w-[364px] max-w-[calc(100vw-124px)] z-20 rounded-3xl overflow-hidden flex flex-col ${SKEUO_LIGHT_PANEL}`}
        >
          {aiPanelState.isOpen ? (
            <ContextualAiPanel
              store={store}
              initialContext={aiPanelState.preferredContext}
              embedded
              onClose={() => setContextualAiPanelOpen(false)}
            />
          ) : (
            <>
              {/* Chunky Skeuomorphic Header */}
              <div className="shrink-0 px-4 py-3 bg-[#162D1F] border-b-[3px] border-[#3F6E51] text-white flex items-center justify-between gap-2 shadow-[inset_0_2px_0_rgba(255,255,255,0.18)]">
                <div className="flex items-center gap-2.5 min-w-0">
                  {effectiveBuildStep === 'paintWorld' ? (
                    <DrawnPaintLandIcon size={20} className="shrink-0" />
                  ) : effectiveBuildStep === 'paintLands' ? (
                    <DrawnFlagLandIcon
                      size={20}
                      accent={selectedColorRegion?.colorHex ?? WORLD_TERRAIN_YELLOW}
                      className="shrink-0"
                    />
                  ) : store.activeWorldDomain === 'mountains' ? (
                    <Mountain size={18} className="text-[#F3C454] shrink-0" />
                  ) : store.activeWorldDomain === 'water' ? (
                    <Waves size={18} className="text-[#5CD2FF] shrink-0" />
                  ) : store.activeWorldDomain === 'caves' ? (
                    <Compass size={18} className="text-[#F3C454] shrink-0" />
                  ) : store.activeWorldDomain === 'grass' ? (
                    <Sprout size={18} className="text-[#4ADE80] shrink-0" />
                  ) : store.activeWorldDomain === 'dirtRoads' ? (
                    <Route size={18} className="text-[#F3C454] shrink-0" />
                  ) : store.activeWorldDomain === 'flora' ? (
                    <Trees size={18} className="text-[#4ADE80] shrink-0" />
                  ) : railPanelMode === 'assets' ? (
                    <Users size={18} className="text-[#F3C454] shrink-0" />
                  ) : railPanelMode === 'scene' ? (
                    <Settings2 size={18} className="text-[#4ADE80] shrink-0" />
                  ) : store.activeWorldDomain === 'buildings' ||
                    store.activeWorldDomain === 'platformerKit' ? (
                    <Hammer size={18} className="text-[#F3C454] shrink-0" />
                  ) : store.activeWorldDomain === 'particleFx' ? (
                    <Sparkles size={18} className="text-[#C084FC] shrink-0" />
                  ) : store.activeWorldDomain === 'atmosphere' ? (
                    <CloudSun size={18} className="text-[#5CD2FF] shrink-0" />
                  ) : (
                    <MousePointer2 size={18} className="text-[#F3C454] shrink-0" />
                  )}
                  <h2 className="text-sm font-display font-black truncate tracking-tight">
                    {sheetTitle}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setRightSheetOpen(false)}
                  title="Collapse panel to see more of your world"
                  aria-label="Collapse panel"
                  className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-white/10 hover:bg-[#F3C454] hover:text-[#171C18] border-2 border-[#3F6E51] text-[#DCE8DF] transition-colors shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]"
                >
                  <ChevronRight size={18} strokeWidth={3} />
                </button>
              </div>

              {/* Contextual Sub-Tabs for Step 4 Buildings & Atmosphere */}
              {effectiveBuildStep === 'populateLand' &&
                railPanelMode === 'inspector' &&
                (store.activeWorldDomain === 'buildings' ||
                  store.activeWorldDomain === 'platformerKit') &&
                envType !== 'sideScroller' && (
                  <div className="shrink-0 px-3 py-2 border-b-2 border-[#365B43]/30 dark:border-white/10 grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => selectWorldDomain('buildings')}
                      className={`py-2 px-2.5 rounded-xl text-xs ${EMBOSSED_TAB_BASE} ${
                        store.activeWorldDomain === 'buildings'
                          ? EMBOSSED_TAB_YELLOW
                          : EMBOSSED_TAB_DARK
                      }`}
                    >
                      Building Blocks
                    </button>
                    <button
                      type="button"
                      onClick={() => selectWorldDomain('platformerKit')}
                      className={`py-2 px-2.5 rounded-xl text-xs ${EMBOSSED_TAB_BASE} ${
                        store.activeWorldDomain === 'platformerKit'
                          ? EMBOSSED_TAB_YELLOW
                          : EMBOSSED_TAB_DARK
                      }`}
                    >
                      Platformer Kit
                    </button>
                  </div>
                )}

              {effectiveBuildStep === 'populateLand' &&
                railPanelMode === 'inspector' &&
                store.activeWorldDomain === 'atmosphere' && (
                  <div className="shrink-0 px-3 pt-2.5 pb-2 border-b-2 border-[#365B43]/30 dark:border-white/10 space-y-2">
                    <div className="rounded-2xl overflow-hidden border-2 border-[#365B43]">
                      <AtmospherePreviewViewport level={currentLevel} />
                    </div>
                    <div className="flex items-center gap-1 overflow-x-auto maker-scroll pb-0.5">
                      {ATMOSPHERE_TABS.map((tab) => {
                        const Icon = tab.Icon;
                        const active = atmosphereSection === tab.id;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setAtmosphereSection(tab.id)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-black transition-colors whitespace-nowrap shrink-0 ${
                              active
                                ? 'bg-[#F3C454] text-[#171C18]'
                                : 'bg-black/8 dark:bg-white/10 text-[#2E4F3A] dark:text-[#C8D6CD] hover:bg-black/14 dark:hover:bg-white/16'
                            }`}
                          >
                            <Icon size={12} />
                            <span>{tab.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

              {/* STEP-SPECIFIC PANEL BODY */}
              {effectiveBuildStep === 'paintWorld' ? (
                <PaintWorldRightPanel
                  brushRadius={brushRadius}
                  setBrushRadius={setBrushRadius}
                  hasPaintedLand={landCellCount > 0}
                  isErasingOcean={isWmOceanActive}
                  onStartEmptyOcean={handleStartEmptyOcean}
                />
              ) : effectiveBuildStep === 'paintLands' ? (
                <PaintLandsRightPanel
                  regions={wmRegions}
                  selectedRegion={selectedColorRegion}
                  brushRadius={brushRadius}
                  setBrushRadius={setBrushRadius}
                  spotlight={showSpotlight ? activeGuide.spotlight : null}
                  onSelectRegion={(code) => {
                    store.setSelectedWorldLandCode(code);
                    activateWorldMapBrush('paintLand');
                  }}
                  onAddRegion={() => {
                    const created = store.addWorldLandRegion();
                    if (created) {
                      store.setSelectedWorldLandCode(created.code);
                      activateWorldMapBrush('paintLand');
                    }
                  }}
                  onRenameRegion={(id, name) => {
                    store.updateWorldLandRegion(id, { name });
                    setHasCustomizedLandInStep2(true);
                  }}
                  onChangeRegionColor={(id, colorHex) => {
                    store.updateWorldLandRegion(id, { colorHex });
                    setHasCustomizedLandInStep2(true);
                  }}
                  onDeleteRegion={(id) => store.deleteWorldLandRegion(id)}
                  onEnterLand={(levelId) => enterShapeLandStep(levelId)}
                />
              ) : effectiveBuildStep === 'populateLand' && railPanelMode === 'scene' ? (
                <div className="flex-1 min-h-0 overflow-y-auto maker-scroll p-3.5 space-y-3">
                  {renderSceneContentsPanel()}
                </div>
              ) : effectiveBuildStep === 'populateLand' && railPanelMode === 'assets' ? (
                <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                  <LeftAssetsPanel
                    store={store}
                    embedded
                    activePlacementAssetId={activePlacementAssetId}
                    onFocusPlacedEntity={focusEntity}
                    onSelectPlacementAsset={(asset) => {
                      setActivePlacementAssetId(asset.id);
                      setPlaceFxTemplateId(null);
                      setPlacePlatformerModuleId(null);
                      setAddPaletteMode('entities');
                      setDropCustomAssetId(asset.id);
                      setTool('add');
                      store.setActiveWorldDomain('select');
                    }}
                    onEditAssetInObjectMaker={(assetId) => store.openObjectMaker(assetId)}
                    onEditAssetInPlantMaker={(assetId) => store.openPlantMaker(assetId)}
                    onEditAssetInCharacterMaker={(assetId) => store.openCharacterMaker(assetId)}
                    onEditAssetInTreeMaker={(assetId) => store.openTreeMaker(assetId)}
                    onCreateNewObject={() => store.openObjectMaker()}
                    onCreateNewPlant={() => store.openPlantMaker()}
                    onCreateNewCharacter={() => store.openCharacterMaker()}
                    onCreateNewTree={() => store.openTreeMaker()}
                    onCreateNewBuilding={() => {
                      setRailPanelMode('inspector');
                      selectWorldDomain('buildings');
                    }}
                    onSwitchToLevelPanel={() => setRailPanelMode('scene')}
                    onCollapseLeftPanel={() => setRightSheetOpen(false)}
                  />
                </div>
              ) : (
                <WorldDomainInspector
                  store={store}
                  embedded
                  activeTool={activeTool}
                  setTool={setTool}
                  brush={brush}
                  setBrush={setBrush}
                  bridgePickActive={bridgePickActive}
                  setBridgePickActive={setBridgePickActive}
                  bridgePickKind={bridgePickKind}
                  setBridgePickKind={setBridgePickKind}
                  bridgeAnchorStart={bridgeAnchorStart}
                  setBridgeAnchorStart={setBridgeAnchorStart}
                  brushRadius={brushRadius}
                  setBrushRadius={setBrushRadius}
                  activeScatterAssetId={activeScatterAssetId}
                  setScatterAssetId={setScatterAssetId}
                  addPaletteMode={addPaletteMode}
                  activeBuildShape={activeBuildShape}
                  setActiveBuildShape={setActiveBuildShape}
                  activeBuildMaterial={activeBuildMaterial}
                  setActiveBuildMaterial={setActiveBuildMaterial}
                  keepToolAdjustments={keepToolAdjustments}
                  toggleKeepToolAdjustments={toggleKeepToolAdjustments}
                  activeBlockAdjustments={activeBlockAdjustments}
                  setActiveBlockAdjustments={setActiveBlockAdjustments}
                  captureEntityIntoActiveTool={captureEntityIntoActiveTool}
                  curveGuideEnabled={curveGuideEnabled}
                  setCurveGuideEnabled={setCurveGuideEnabled}
                  buildingCurve={buildingCurve}
                  setBuildingCurve={setBuildingCurve}
                  curveSpan={curveSpan}
                  setCurveSpan={setCurveSpan}
                  curveBend={curveBend}
                  setCurveBend={setCurveBend}
                  curvePickMode={curvePickMode}
                  setCurvePickMode={setCurvePickMode}
                  curveBlockCount={curveBlockCount}
                  setCurveBlockCount={setCurveBlockCount}
                  applyBuildingCurvePreset={applyBuildingCurvePreset}
                  handleStampBuildingCurveBlocks={handleStampBuildingCurveBlocks}
                  placementGhostSize={placementGhostSize}
                  onOpenChatBubbleForEntity={(entityId) => setChatBubbleTargetId(entityId)}
                  onTriggerFxBurst={triggerFxBurst}
                  onSaveEntityToFxLibrary={handleSaveEntityToFxLibrary}
                  onAddVistaItem={handleAddVistaItem}
                  atmosphereSection={atmosphereSection}
                  allFxTemplates={allFxTemplates}
                  placeFxTemplateId={placeFxTemplateId}
                  onSelectPlaceFxTemplate={(tpl) => {
                    if (tpl) {
                      setPlaceFxTemplateId(tpl.id);
                      setTool('add');
                    } else {
                      setPlaceFxTemplateId(null);
                      setTool('move');
                    }
                  }}
                  onQuickPlaceFxCenter={(tpl) => {
                    store.addFxTemplateAtPoint(tpl, {
                      x: 0.44 + Math.random() * 0.12,
                      y: 0.44 + Math.random() * 0.12,
                    });
                    setPlaceFxTemplateId(null);
                    setTool('move');
                  }}
                  onDragStartFxTemplate={(tpl) => setDraggingFxTemplate(tpl)}
                  onDragEndFxTemplate={() => setDraggingFxTemplate(null)}
                  isPlacingHero={activeTool === 'add' && dropPreset === 'heroStart'}
                  onStartPlaceHero={() => focusHeroStart(true)}
                />
              )}
            </>
          )}
        </aside>
      )}

      {/* BIG EMBOSSED YELLOW BOTTOM-RIGHT NEXT STEP CTA */}
      <div className="pointer-events-auto absolute bottom-3 right-3 w-[336px] sm:w-[364px] max-w-[calc(100vw-124px)] z-30">
        {effectiveBuildStep === 'paintWorld' && (
          <div className="relative">
            {showSpotlight && activeGuide.spotlight === 'nextToPaintLands' && (
              <FriendlyPointHand
                direction="down"
                label="Click Next!"
                className="absolute -top-12 left-1/2 -translate-x-1/2"
              />
            )}
            <SkeuoHoverTip
              title="Next: Paint Your Lands"
              description={
                landCellCount === 0
                  ? 'Paint some golden land with **PAINT LAND** first, then click **NEXT: PAINT YOUR LANDS** to divide it into colorful Lands!'
                  : 'Splits your world landmass into named, colorful **LANDS** like kingdoms, forests, or islands.'
              }
              placement="top"
            >
              <button
                type="button"
                data-testid="next-paint-lands-btn"
                disabled={landCellCount === 0}
                onClick={enterPaintLandsStep}
                className={`w-full py-3.5 px-5 rounded-2xl border-[3px] flex items-center justify-center gap-2.5 text-sm font-display font-black uppercase tracking-wide transition-transform active:translate-y-[3px] disabled:opacity-45 disabled:cursor-not-allowed ${
                  EMBOSSED_TAB_YELLOW
                } ${
                  showSpotlight && activeGuide.spotlight === 'nextToPaintLands'
                    ? SKEUO_YELLOW_SPOTLIGHT
                    : ''
                }`}
              >
                <span>Next: Paint Your Lands</span>
                <ArrowRight size={19} strokeWidth={3} />
              </button>
            </SkeuoHoverTip>
          </div>
        )}

        {effectiveBuildStep === 'paintLands' && (
          <div className="relative">
            {showSpotlight && activeGuide.spotlight === 'nextToShapeLand' && (
              <FriendlyPointHand
                direction="down"
                label="Click Next!"
                className="absolute -top-12 left-1/2 -translate-x-1/2"
              />
            )}
            <SkeuoHoverTip
              title="Next: Shape Your Lands"
              description="Opens your selected Land in **3D** so you can sculpt **MOUNTAINS**, **WATER**, **CAVES**, and **TREES**!"
              placement="top"
            >
              <button
                type="button"
                data-testid="next-shape-lands-btn"
                onClick={() => enterShapeLandStep(selectedColorRegion?.levelId)}
                className={`w-full py-3.5 px-5 rounded-2xl border-[3px] flex items-center justify-center gap-2.5 text-sm font-display font-black uppercase tracking-wide transition-transform active:translate-y-[3px] ${
                  EMBOSSED_TAB_YELLOW
                } ${
                  showSpotlight && activeGuide.spotlight === 'nextToShapeLand'
                    ? SKEUO_YELLOW_SPOTLIGHT
                    : ''
                }`}
              >
                <span>Next: Shape Your Lands</span>
                <ArrowRight size={19} strokeWidth={3} />
              </button>
            </SkeuoHoverTip>
          </div>
        )}

        {effectiveBuildStep === 'shapeLand' && (
          <div className="relative">
            {showSpotlight && activeGuide.spotlight === 'nextToPopulate' && (
              <FriendlyPointHand
                direction="down"
                label="Make Characters!"
                className="absolute -top-12 left-1/2 -translate-x-1/2"
              />
            )}
            <SkeuoHoverTip
              title="Next: Make Characters & Creatures"
              description="Create your **HERO**, **CHARACTERS**, or **CREATURES** first — or jump straight into populating your land!"
              placement="top"
            >
              <button
                type="button"
                data-testid="next-populate-lands-btn"
                onClick={() => setCharacterPortalOpen(true)}
                className={`w-full py-3.5 px-5 rounded-2xl border-[3px] flex items-center justify-center gap-2.5 text-sm font-display font-black uppercase tracking-wide transition-transform active:translate-y-[3px] ${
                  EMBOSSED_TAB_YELLOW
                } ${
                  showSpotlight && activeGuide.spotlight === 'nextToPopulate'
                    ? SKEUO_YELLOW_SPOTLIGHT
                    : ''
                }`}
              >
                <span>Next: Make Characters</span>
                <ArrowRight size={19} strokeWidth={3} />
              </button>
            </SkeuoHoverTip>
          </div>
        )}

        <CharacterOrCreaturePortalModal
          open={characterPortalOpen}
          onClose={() => setCharacterPortalOpen(false)}
          onChooseCharacter={() => {
            setCharacterPortalOpen(false);
            store.openCharacterMaker();
          }}
          onChooseCreature={() => {
            setCharacterPortalOpen(false);
            store.openMonsterMaker();
          }}
          onSkipToPopulate={() => {
            setCharacterPortalOpen(false);
            enterPopulateLandStep();
          }}
        />

        {effectiveBuildStep === 'populateLand' && (
          <SkeuoHoverTip
            title="Play Your World!"
            description="Jump right inside your game as your **HERO** and explore everything you built!"
            placement="top"
          >
            <button
              type="button"
              data-testid="play-your-world-btn"
              onClick={() => store.setIsPlaying(true)}
              className={`w-full py-3.5 px-5 rounded-2xl border-[3px] flex items-center justify-center gap-2.5 text-sm font-display font-black uppercase tracking-wide transition-transform active:translate-y-[3px] ${
                EMBOSSED_TAB_GREEN
              } ${
                showSpotlight && activeGuide.spotlight === 'nextToPlay'
                  ? SKEUO_YELLOW_SPOTLIGHT
                  : ''
              }`}
            >
              <DrawnRocketPlayIcon size={20} />
              <span>Play Your World</span>
              <ArrowRight size={19} strokeWidth={3} />
            </button>
          </SkeuoHoverTip>
        )}
      </div>

      {/* HEFTY CENTERED BOTTOM MAP PANEL (ALIGNED BETWEEN LEFT RAIL & RIGHT CONTEXTUAL PANEL) */}
      <div
        className="pointer-events-none absolute bottom-3 z-20 flex flex-col items-center gap-2 px-2"
        style={{ left: worldViewportInsets.left, right: worldViewportInsets.right }}
      >
        {/* STEP 4 CONTEXTUAL TRAYS (BUILDING KIT, QUICK-DROP, PLATFORMER KIT, FX LIBRARY) */}
        {effectiveBuildStep === 'populateLand' &&
          store.worldViewMode === '3d' &&
          (store.activeWorldDomain === 'buildings' ||
            (activeTool === 'add' && addPaletteMode === 'blocks' && !activePlaceFxTemplate)) && (
            <div
              className={`pointer-events-auto w-full max-w-[780px] rounded-2xl px-2.5 py-1.5 space-y-1.5 ${SKEUO_CHROME_BAR}`}
            >
              {/* Thin Top Action & Material Bar (Replaces fat 7-row tray!) */}
              <div className="flex items-center justify-between gap-1.5 flex-wrap">
                <div className="flex items-center gap-1.5 overflow-x-auto maker-scroll">
                  <button
                    type="button"
                    onClick={() => setWorldStyleDrawerOpen((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-black border-2 shrink-0 transition ${
                      worldStyleDrawerOpen || worldStyleLock
                        ? 'border-[#254230] bg-[#F3C454] text-[#171C18]'
                        : 'border-[#F3C454]/70 bg-[#F3C454]/15 text-[#FDE68A] hover:bg-[#F3C454]/25'
                    }`}
                    title="Open visual Material & Style Picker with tick boxes and Send to AI"
                  >
                    <span
                      className="w-3 h-3 rounded-xs border border-black/40 shrink-0"
                      style={{
                        backgroundColor:
                          BUILDING_MATERIALS.find((m) => m.id === activeBuildMaterial)?.swatch ?? '#8A8F99',
                      }}
                    />
                    <span>
                      {worldStyleLock
                        ? `🎨 Materials Locked (${BUILDING_MATERIALS.find((m) => m.id === worldStyleLock.wallMaterial)?.label ?? worldStyleLock.wallMaterial})`
                        : `🎨 Pick Materials → AI (${BUILDING_MATERIALS.find((m) => m.id === activeBuildMaterial)?.label ?? activeBuildMaterial})`}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setContextualAiPanelOpen(true, 'building')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-black border-2 border-amber-400/70 bg-amber-500/20 hover:bg-amber-500/35 text-amber-200 shrink-0"
                  >
                    <span>✨ Building AI</span>
                  </button>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => toggleKeepToolAdjustments()}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black border ${
                      keepToolAdjustments
                        ? 'bg-[#F3C454] border-[#254230] text-[#171C18]'
                        : 'bg-white/8 border-[#3F6E51]/60 text-[#C8D6CD]'
                    }`}
                  >
                    <SlidersHorizontal size={11} />
                    <span>Keep: {keepToolAdjustments ? 'ON' : 'OFF'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCurveGuideEnabled((v) => !v)}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black border ${
                      curveGuideEnabled
                        ? 'bg-[#2BB673] border-[#1F402C] text-white'
                        : 'bg-white/8 border-[#3F6E51]/60 text-[#C8D6CD]'
                    }`}
                  >
                    <Spline size={11} />
                    <span>Curve ({Math.round(computeCurveLength(buildingCurve))}m)</span>
                  </button>
                </div>
              </div>

              <div className="flex gap-1.5 overflow-x-auto pb-0.5 maker-scroll">
                {BUILDING_SHAPES.map((shape) => (
                  <button
                    key={shape.id}
                    type="button"
                    onClick={() => {
                      setActiveBuildShape(shape.id);
                      setAddPaletteMode('blocks');
                      setTool('add');
                    }}
                    className={`shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-black border-2 ${
                      activeBuildShape === shape.id
                        ? 'bg-[#F3C454] text-[#171C18] border-[#254230]'
                        : 'bg-white/8 border-[#3F6E51]/60 text-[#E2EFE6] hover:bg-white/15'
                    }`}
                  >
                    <Box size={12} />
                    <span>{shape.label}</span>
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setActiveBuildShape('rusticDoor');
                    setAddPaletteMode('blocks');
                    setTool('add');
                  }}
                  className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-black border-2 ${
                    activeBuildShape === 'rusticDoor'
                      ? 'bg-[#F3C454] text-[#171C18] border-[#254230]'
                      : 'bg-white/8 border-[#3F6E51]/60 text-[#E2EFE6] hover:bg-white/15'
                  }`}
                >
                  Rustic Door
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveBuildShape('door');
                    setAddPaletteMode('blocks');
                    setTool('add');
                  }}
                  className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-black border-2 ${
                    activeBuildShape === 'door'
                      ? 'bg-[#2BB673] text-white border-[#1F402C]'
                      : 'bg-white/8 border-[#3F6E51]/60 text-[#E2EFE6] hover:bg-white/15'
                  }`}
                >
                  Modular Door
                </button>
              </div>
            </div>
          )}

        {effectiveBuildStep === 'populateLand' &&
          activeTool === 'add' &&
          addPaletteMode === 'entities' &&
          !placePlatformerModuleId &&
          !activePlaceFxTemplate &&
          store.activeWorldDomain !== 'buildings' && (
            <div
              className={`pointer-events-auto max-w-[660px] rounded-2xl p-2 flex gap-1.5 overflow-x-auto maker-scroll ${SKEUO_CHROME_BAR}`}
            >
              <button
                type="button"
                onClick={() => {
                  setDropCustomAssetId('');
                  setActivePlacementAssetId(null);
                  setDropPreset('heroStart');
                }}
                className={`shrink-0 inline-flex items-center gap-1.5 pl-1.5 pr-3 py-1 rounded-xl text-xs font-black border-2 ${
                  dropPreset === 'heroStart'
                    ? 'bg-[#F3C454] text-[#171C18] border-[#254230]'
                    : 'bg-[#F3C454]/15 text-[#F3C454] border-[#F3C454]/45'
                }`}
              >
                <AssetThumbnail
                  customAsset={heroCustomAsset}
                  hero={{
                    body: currentProject.heroBody,
                    colors: currentProject.heroColors,
                  }}
                  size={22}
                  rounded="rounded-lg"
                />
                <span>Hero ({currentProject.heroName})</span>
              </button>
              {DropKinds.map((k) => {
                const meta = EntityKindMeta[k];
                const active = !dropCustomAssetId && !dropPreset && dropKind === k;
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      setDropCustomAssetId('');
                      setDropPreset(null);
                      setActivePlacementAssetId(null);
                      setDropKind(k);
                    }}
                    className={`shrink-0 inline-flex items-center gap-1.5 pl-1.5 pr-3 py-1 rounded-xl text-xs font-black border-2 ${
                      active
                        ? 'bg-[#F3C454] text-[#171C18] border-[#254230]'
                        : 'bg-white/8 border-[#3F6E51]/60 text-[#E2EFE6] hover:bg-white/15'
                    }`}
                  >
                    <AssetThumbnail kind={k} size={22} rounded="rounded-lg" />
                    <span>{meta.defaultName}</span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  setDropCustomAssetId('');
                  setActivePlacementAssetId(null);
                  setDropKind('checkpoint');
                  setDropPreset('savePlinth');
                }}
                className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-black border-2 ${
                  dropPreset === 'savePlinth'
                    ? 'bg-[#2BB673] text-white border-[#1F402C]'
                    : 'bg-[#2BB673]/20 text-[#86EFAC] border-[#2BB673]/50'
                }`}
              >
                <Compass size={14} />
                <span>Save Plinth</span>
              </button>
            </div>
          )}

        {effectiveBuildStep === 'populateLand' &&
          envType !== 'sideScroller' &&
          store.worldViewMode === '3d' &&
          (store.activeWorldDomain === 'platformerKit' ||
            (activeTool === 'add' && Boolean(placePlatformerModuleId))) && (
            <div className="pointer-events-auto w-full max-w-[660px]">
              <PlatformerKitPanel
                activeModuleId={placePlatformerModuleId}
                onSelectPlaceModule={(spec) => {
                  if (spec) {
                    setPlaceFxTemplateId(null);
                    setActivePlacementAssetId(null);
                    setDropPreset(null);
                    setAddPaletteMode('entities');
                    setPlacePlatformerModuleId(spec.id);
                    setTool('add');
                  } else {
                    setPlacePlatformerModuleId(null);
                    setTool('move');
                  }
                }}
                onQuickPlaceCenter={(spec) => {
                  const bx = 0.44 + Math.random() * 0.12;
                  const bz = 0.44 + Math.random() * 0.12;
                  placePlatformerModuleAtPoint(spec.id, { x: bx, y: bz });
                }}
                onClose={() => {
                  setPlacePlatformerModuleId(null);
                  store.setActiveWorldDomain('select');
                  setTool('move');
                }}
              />
            </div>
          )}

        {store.showingFxLibrary && (
          <div className="pointer-events-auto w-full max-w-[680px]">
            <FxLibraryPanel
              templates={allFxTemplates}
              activePlaceTemplateId={placeFxTemplateId}
              wideMode
              onSelectPlaceTemplate={(tpl) => {
                if (tpl) {
                  setPlaceFxTemplateId(tpl.id);
                  setTool('add');
                } else {
                  setPlaceFxTemplateId(null);
                  setTool('move');
                }
              }}
              onQuickPlaceCenter={(tpl) => {
                store.addFxTemplateAtPoint(tpl, {
                  x: 0.44 + Math.random() * 0.12,
                  y: 0.44 + Math.random() * 0.12,
                });
                setPlaceFxTemplateId(null);
                setTool('move');
              }}
              onDragStartTemplate={(tpl) => setDraggingFxTemplate(tpl)}
              onDragEndTemplate={() => setDraggingFxTemplate(null)}
              onDeleteCustomTemplate={handleDeleteCustomFxTemplate}
              onClose={() => store.setShowingFxLibrary(false)}
            />
          </div>
        )}

        {/* PRIMARY HEFTY SKEUOMORPHIC BOTTOM BAR */}
        {effectiveBuildStep === 'paintWorld' || effectiveBuildStep === 'paintLands' ? (
          <div
            className={`pointer-events-auto inline-flex items-center gap-2.5 px-3.5 py-2 rounded-2xl max-w-full ${SKEUO_CHROME_BAR}`}
          >
            {!isWmPickActive ? (
              <>
                <SkeuoHoverTip
                  title="Paint Brush Mode"
                  description="Click **BRUSH** to paint on your map, and drag the slider next to it to make your brush bigger or smaller."
                  placement="top"
                >
                  <button
                    type="button"
                    data-testid="bottom-mode-brush"
                    onClick={() => setCameraNavMode('brush')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black border-2 transition-colors ${
                      cameraNavMode === 'brush'
                        ? 'bg-[#F3C454] text-[#171C18] border-[#254230] shadow-[inset_0_1px_0_rgba(255,255,255,0.7)]'
                        : 'bg-[#0D1E14] text-[#DCE8DF] border-[#2F533C] hover:text-white'
                    }`}
                  >
                    <DrawnBrushModeIcon size={17} />
                    <span>Brush</span>
                  </button>
                </SkeuoHoverTip>

                <input
                  type="range"
                  min={10}
                  max={120}
                  step={2}
                  value={brushRadius}
                  onChange={(e) => {
                    setCameraNavMode('brush');
                    setBrushRadius(Number(e.target.value));
                  }}
                  aria-label="Brush size"
                  className="w-24 sm:w-32 h-3 accent-[#F3C454] cursor-pointer"
                />
                <span className="text-sm font-black tabular-nums text-[#F3C454] w-11 text-right">
                  {brushRadius}m
                </span>

                <div className="w-[2px] h-6 bg-[#3F6E51]/60 shrink-0" />

                <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#0D1E14] border-2 border-[#2F533C]">
                  <SkeuoHoverTip
                    title="Pan Map View"
                    description="Turn on **PAN** to click and drag across your map without painting."
                    placement="top"
                  >
                    <button
                      type="button"
                      data-testid="bottom-mode-pan"
                      onClick={() =>
                        setCameraNavMode((prev) => (prev === 'pan' ? 'brush' : 'pan'))
                      }
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-black transition-colors ${
                        cameraNavMode === 'pan'
                          ? 'bg-[#F3C454] text-[#171C18]'
                          : 'text-[#C8D6CD] hover:text-white'
                      }`}
                    >
                      <DrawnPanModeIcon size={15} />
                      <span>Pan</span>
                    </button>
                  </SkeuoHoverTip>
                  {!is2DView && (
                    <SkeuoHoverTip
                      title="Rotate 3D View"
                      description="Turn on **ROTATE** to spin and tilt the camera around your world with left-click."
                      placement="top"
                    >
                      <button
                        type="button"
                        data-testid="bottom-mode-rotate"
                        onClick={() =>
                          setCameraNavMode((prev) => (prev === 'rotate' ? 'brush' : 'rotate'))
                        }
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-black transition-colors ${
                          cameraNavMode === 'rotate'
                            ? 'bg-[#F3C454] text-[#171C18]'
                            : 'text-[#C8D6CD] hover:text-white'
                        }`}
                      >
                        <DrawnRotateModeIcon size={15} />
                        <span>Rotate</span>
                      </button>
                    </SkeuoHoverTip>
                  )}
                </div>
              </>
            ) : (
              <span className="text-xs font-black text-[#F3C454] whitespace-nowrap px-1">
                Click any Land to select it — or double-click to jump inside!
              </span>
            )}
          </div>
        ) : effectiveBuildStep === 'shapeLand' ? (
          is2DView ? (
            <div
              className={`pointer-events-auto inline-flex items-center gap-2.5 px-3.5 py-2 rounded-2xl max-w-full overflow-x-auto maker-scroll ${SKEUO_CHROME_BAR}`}
            >
              <div className="inline-flex items-center gap-1 shrink-0">
                {(
                  [
                    { id: 'hills', label: 'Hills' },
                    { id: 'deciduousWoods', label: 'Trees' },
                    { id: 'lakes', label: 'Lake' },
                    { id: 'roads', label: 'Trail' },
                    { id: 'caves', label: 'Cave' },
                    { id: 'erase', label: 'Erase' },
                  ] as { id: Painter2DTool; label: string }[]
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setCameraNavMode('brush');
                      setLand2DToolOverride(item.id);
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition-colors whitespace-nowrap ${
                      effectiveLand2DTool === item.id && cameraNavMode === 'brush'
                        ? 'bg-[#F3C454] text-[#171C18]'
                        : 'text-[#DCE8DF] hover:text-white hover:bg-white/10'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <div className="w-[2px] h-6 bg-[#3F6E51]/60 shrink-0" />
              <div className="inline-flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setCameraNavMode('brush')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-black border-2 transition-colors ${
                    cameraNavMode === 'brush'
                      ? 'bg-[#F3C454] text-[#171C18] border-[#254230]'
                      : 'bg-[#0D1E14] text-[#DCE8DF] border-[#2F533C]'
                  }`}
                >
                  <DrawnBrushModeIcon size={15} />
                  <span>Brush</span>
                </button>
                <input
                  type="range"
                  min={3}
                  max={28}
                  step={1}
                  value={land2DBrushRadius}
                  onChange={(e) => {
                    setCameraNavMode('brush');
                    setLand2DBrushRadius(Number(e.target.value));
                  }}
                  aria-label="2D shape brush size"
                  className="w-24 h-3 accent-[#F3C454] cursor-pointer"
                />
                <span className="text-sm font-black tabular-nums text-[#F3C454] w-9 text-right">
                  {land2DBrushRadius}m
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setCameraNavMode((prev) => (prev === 'pan' ? 'brush' : 'pan'))
                  }
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-black border-2 transition-colors ${
                    cameraNavMode === 'pan'
                      ? 'bg-[#F3C454] text-[#171C18] border-[#254230]'
                      : 'bg-[#0D1E14] text-[#DCE8DF] border-[#2F533C]'
                  }`}
                >
                  <DrawnPanModeIcon size={15} />
                  <span>Pan</span>
                </button>
              </div>
            </div>
          ) : (
            <div
              className={`pointer-events-auto inline-flex items-center gap-2.5 px-3.5 py-2 rounded-2xl max-w-full ${SKEUO_CHROME_BAR}`}
            >
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#0D1E14] border-2 border-[#2F533C]">
                <SkeuoHoverTip
                  title="Sculpt & Paint Brush"
                  description="Click **BRUSH** to sculpt hills or paint ground textures on your 3D Land, and drag the slider to change your brush size."
                  placement="top"
                >
                  <button
                    type="button"
                    data-testid="bottom-mode-brush"
                    onClick={() => {
                      setCameraNavMode('brush');
                      setTool('terrain');
                      if (brush === 'eraseTexture') {
                        const ticked = resolveTexturePaletteSettings(
                          currentLevel?.terrain?.texturePaletteSettings
                        ).tickedTextures;
                        const tickedSlot = (
                          Object.keys(ticked) as TerrainTextureSlotId[]
                        ).find((slot) => Boolean(ticked[slot]));
                        setBrush(
                          tickedSlot
                            ? SLOT_TO_TERRAIN_BRUSH[tickedSlot]
                            : lastPaintBrushRef.current || 'paintGrass'
                        );
                      }
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-black transition-colors ${
                      cameraNavMode === 'brush' && brush !== 'eraseTexture'
                        ? 'bg-[#F3C454] text-[#171C18] shadow-[inset_0_1px_0_rgba(255,255,255,0.7)]'
                        : 'text-[#DCE8DF] hover:text-white'
                    }`}
                  >
                    <DrawnBrushModeIcon size={16} />
                    <span>Brush</span>
                  </button>
                </SkeuoHoverTip>

                <SkeuoHoverTip
                  title="Erase Painted Texture"
                  description="Click **ERASE** to remove painted textures like snow or rock from the terrain so you can repaint cleanly."
                  placement="top"
                >
                  <button
                    type="button"
                    data-testid="bottom-mode-erase"
                    onClick={() => {
                      if (brush !== 'eraseTexture') {
                        lastPaintBrushRef.current = brush;
                      }
                      setCameraNavMode('brush');
                      setTool('terrain');
                      setBrush('eraseTexture');
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-black transition-colors ${
                      cameraNavMode === 'brush' && brush === 'eraseTexture'
                        ? 'bg-[#F2545B] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.45)]'
                        : 'text-[#DCE8DF] hover:text-white'
                    }`}
                  >
                    <Eraser size={15} />
                    <span>Erase</span>
                  </button>
                </SkeuoHoverTip>
              </div>

              <input
                type="range"
                min={4}
                max={48}
                step={2}
                value={brushRadius}
                onChange={(e) => {
                  setCameraNavMode('brush');
                  setBrushRadius(Number(e.target.value));
                }}
                aria-label="Sculpt brush size"
                className="w-24 sm:w-32 h-3 accent-[#F3C454] cursor-pointer"
              />
              <span className="text-sm font-black tabular-nums text-[#F3C454] w-10 text-right">
                {brushRadius}m
              </span>

              <div className="w-[2px] h-6 bg-[#3F6E51]/60 shrink-0" />

              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#0D1E14] border-2 border-[#2F533C]">
                <SkeuoHoverTip
                  title="Pan Camera"
                  description="Click **PAN** to slide the camera sideways across your Land with left-click drag (or hold **SHIFT + DRAG** anytime)."
                  placement="top"
                >
                  <button
                    type="button"
                    data-testid="bottom-mode-pan"
                    onClick={() =>
                      setCameraNavMode((prev) => (prev === 'pan' ? 'brush' : 'pan'))
                    }
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-black transition-colors ${
                      cameraNavMode === 'pan'
                        ? 'bg-[#F3C454] text-[#171C18]'
                        : 'text-[#C8D6CD] hover:text-white'
                    }`}
                  >
                    <DrawnPanModeIcon size={15} />
                    <span>Pan</span>
                  </button>
                </SkeuoHoverTip>

                <SkeuoHoverTip
                  title="Rotate 3D Camera"
                  description="Click **ROTATE** to orbit and spin around your 3D Land with left-click drag (or use **RIGHT-CLICK + DRAG** anytime)."
                  placement="top"
                >
                  <button
                    type="button"
                    data-testid="bottom-mode-rotate"
                    onClick={() =>
                      setCameraNavMode((prev) => (prev === 'rotate' ? 'brush' : 'rotate'))
                    }
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-black transition-colors ${
                      cameraNavMode === 'rotate'
                        ? 'bg-[#F3C454] text-[#171C18]'
                        : 'text-[#C8D6CD] hover:text-white'
                    }`}
                  >
                    <DrawnRotateModeIcon size={15} />
                    <span>Rotate</span>
                  </button>
                </SkeuoHoverTip>
              </div>

              {!isWorldMapScope && !is2DView && (
                <>
                  <div className="w-[2px] h-6 bg-[#3F6E51]/60 shrink-0" />
                  {!immerseActive ? (
                    <SkeuoHoverTip
                      title="Immerse Player View"
                      description="Drop down to your player's eye level (**POV** or **Follow**) to walk through caves, lakesides, and terrain while keeping every brush and placement tool active."
                      placement="top"
                    >
                      <button
                        type="button"
                        data-testid="bottom-mode-immerse"
                        onClick={() => {
                          setCameraNavMode('brush');
                          setImmerseActive(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black bg-[#1D5A3D] hover:bg-[#236B48] text-[#F3C454] border-2 border-[#3F6E51] transition-colors whitespace-nowrap shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]"
                      >
                        <Eye size={15} />
                        <span>Immerse</span>
                      </button>
                    </SkeuoHoverTip>
                  ) : (
                    <div className="inline-flex items-center gap-1.5 shrink-0">
                      <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#0D1E14] border-2 border-[#2F533C]">
                        <button
                          type="button"
                          data-testid="immerse-view-pov"
                          onClick={() => setImmerseViewMode('pov')}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-black transition-colors ${
                            immerseViewMode === 'pov'
                              ? 'bg-[#F3C454] text-[#171C18]'
                              : 'text-[#C8D6CD] hover:text-white'
                          }`}
                        >
                          <Eye size={13} />
                          <span>POV</span>
                        </button>
                        <button
                          type="button"
                          data-testid="immerse-view-follow"
                          onClick={() => setImmerseViewMode('follow')}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-black transition-colors ${
                            immerseViewMode === 'follow'
                              ? 'bg-[#F3C454] text-[#171C18]'
                              : 'text-[#C8D6CD] hover:text-white'
                          }`}
                        >
                          <User size={13} />
                          <span>Follow</span>
                        </button>
                      </div>

                      <SkeuoHoverTip
                        title="Cave Headlamp"
                        description="Toggle a warm headlamp light from your view when painting or inspecting deep inside caves."
                        placement="top"
                      >
                        <button
                          type="button"
                          data-testid="immerse-torch-toggle"
                          onClick={() => setImmerseTorchOn((prev) => !prev)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-black border-2 transition-colors ${
                            immerseTorchOn
                              ? 'bg-[#F3C454] text-[#171C18] border-[#254230]'
                              : 'bg-[#0D1E14] text-[#C8D6CD] border-[#2F533C] hover:text-white'
                          }`}
                        >
                          <Flashlight size={14} />
                          <span>Light</span>
                        </button>
                      </SkeuoHoverTip>

                      <span className="hidden xl:inline text-[11px] font-bold text-[#A4C7B0] px-1 whitespace-nowrap">
                        WASD · Right-Drag Look
                      </span>

                      <button
                        type="button"
                        data-testid="immerse-exit-map"
                        onClick={() => setImmerseActive(false)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black bg-[#F3C454] hover:bg-[#F7D06E] text-[#171C18] border-2 border-[#254230] transition-colors whitespace-nowrap shadow-[inset_0_1px_0_rgba(255,255,255,0.75)]"
                      >
                        <MapIcon size={14} />
                        <span>Back to Map</span>
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          )
        ) : (
          /* STEP 4: POPULATE YOUR LANDS BOTTOM TRANSFORM & SNAP BAR */
          <div
            className={`pointer-events-auto inline-flex items-center gap-3 px-3.5 py-2.5 rounded-2xl max-w-full ${SKEUO_CHROME_BAR}`}
          >
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#0D1E14] border-2 border-[#2F533C]">
              {(
                [
                  { id: 'move', label: 'Move', Icon: Move },
                  { id: 'rotate', label: 'Turn', Icon: RotateCw },
                  { id: 'scale', label: 'Resize', Icon: Scaling },
                  { id: 'add', label: 'Drop', Icon: Plus },
                ] as const
              ).map((t) => {
                const Icon = t.Icon;
                const active = activeTool === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setTool(t.id);
                      if (t.id !== 'add') {
                        setPlaceFxTemplateId(null);
                        setActivePlacementAssetId(null);
                        setDropPreset(null);
                        setPlacePlatformerModuleId(null);
                        if (
                          store.activeWorldDomain !== 'buildings' &&
                          store.activeWorldDomain !== 'platformerKit'
                        ) {
                          store.setActiveWorldDomain('select');
                        }
                      } else {
                        setAddPaletteMode('entities');
                      }
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#F3C454] text-[#171C18]'
                        : 'text-[#DCE8DF] hover:text-white hover:bg-white/10'
                    }`}
                  >
                    <Icon size={14} />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="hidden sm:block w-[2px] h-6 bg-[#3F6E51]/60 shrink-0" />

            <div className="hidden sm:inline-flex items-center gap-1">
              <span className="px-1 text-xs font-black uppercase text-[#A4C7B0]">Snap</span>
              {([0, 0.5, 1, 2] as const).map((snapVal) => (
                <button
                  key={snapVal}
                  type="button"
                  onClick={() => store.setWorldGridSnap(snapVal)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-black transition-colors ${
                    store.worldGridSnap === snapVal
                      ? 'bg-[#F3C454] text-[#171C18]'
                      : 'text-[#DCE8DF] hover:text-white hover:bg-white/10'
                  }`}
                >
                  {snapVal === 0 ? 'Off' : `${snapVal}m`}
                </button>
              ))}
            </div>

            {!isWorldMapScope && !is2DView && (
              <>
                <div className="w-[2px] h-6 bg-[#3F6E51]/60 shrink-0" />
                {!immerseActive ? (
                  <SkeuoHoverTip
                    title="Immerse Player View"
                    description="Drop down to your player's eye level (**POV** or **Follow**) to walk through caves, lakesides, and terrain while placing and adjusting items."
                    placement="top"
                  >
                    <button
                      type="button"
                      data-testid="bottom-mode-immerse"
                      onClick={() => {
                        setCameraNavMode('brush');
                        setImmerseActive(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black bg-[#1D5A3D] hover:bg-[#236B48] text-[#F3C454] border-2 border-[#3F6E51] transition-colors whitespace-nowrap shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]"
                    >
                      <Eye size={15} />
                      <span>Immerse</span>
                    </button>
                  </SkeuoHoverTip>
                ) : (
                  <div className="inline-flex items-center gap-1.5 shrink-0">
                    <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#0D1E14] border-2 border-[#2F533C]">
                      <button
                        type="button"
                        data-testid="immerse-view-pov"
                        onClick={() => setImmerseViewMode('pov')}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-black transition-colors ${
                          immerseViewMode === 'pov'
                            ? 'bg-[#F3C454] text-[#171C18]'
                            : 'text-[#C8D6CD] hover:text-white'
                        }`}
                      >
                        <Eye size={13} />
                        <span>POV</span>
                      </button>
                      <button
                        type="button"
                        data-testid="immerse-view-follow"
                        onClick={() => setImmerseViewMode('follow')}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-black transition-colors ${
                          immerseViewMode === 'follow'
                            ? 'bg-[#F3C454] text-[#171C18]'
                            : 'text-[#C8D6CD] hover:text-white'
                        }`}
                      >
                        <User size={13} />
                        <span>Follow</span>
                      </button>
                    </div>

                    <SkeuoHoverTip
                      title="Cave Headlamp"
                      description="Toggle a warm headlamp light from your view when placing or inspecting items deep inside caves."
                      placement="top"
                    >
                      <button
                        type="button"
                        data-testid="immerse-torch-toggle"
                        onClick={() => setImmerseTorchOn((prev) => !prev)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-black border-2 transition-colors ${
                          immerseTorchOn
                            ? 'bg-[#F3C454] text-[#171C18] border-[#254230]'
                            : 'bg-[#0D1E14] text-[#C8D6CD] border-[#2F533C] hover:text-white'
                        }`}
                      >
                        <Flashlight size={14} />
                        <span>Light</span>
                      </button>
                    </SkeuoHoverTip>

                    <span className="hidden xl:inline text-[11px] font-bold text-[#A4C7B0] px-1 whitespace-nowrap">
                      WASD · Right-Drag Look
                    </span>

                    <button
                      type="button"
                      data-testid="immerse-exit-map"
                      onClick={() => setImmerseActive(false)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black bg-[#F3C454] hover:bg-[#F7D06E] text-[#171C18] border-2 border-[#254230] transition-colors whitespace-nowrap shadow-[inset_0_1px_0_rgba(255,255,255,0.75)]"
                    >
                      <MapIcon size={14} />
                      <span>Back to Map</span>
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {showingMap && (
        <LevelMapModal
          level={currentLevel}
          selectedEntityID={store.selectedEntityID}
          onSelectEntity={(id) => {
            store.setSelectedEntityID(id);
            setRailPanelMode('inspector');
            setRightSheetOpen(true);
          }}
          onMoveEntity={(id, pos) => store.moveEntity(id, pos, true)}
          onClose={() => setShowingMap(false)}
        />
      )}

      {chatBubbleTargetId !== null && (
        <ChatBubbleStudioModal
          store={store}
          initialTarget={chatBubbleTargetId}
          onClose={() => setChatBubbleTargetId(null)}
        />
      )}

      <BuildingStylePickerDrawer
        open={worldStyleDrawerOpen}
        initialLock={worldStyleLock}
        onClose={() => setWorldStyleDrawerOpen(false)}
        onLockAndSendToAi={(lock) => {
          setBuildingStyleLock(lock);
          setActiveBuildMaterial(lock.wallMaterial);
          setWorldStyleDrawerOpen(false);
          setContextualAiPanelOpen(true, 'building');
        }}
      />
    </div>
  );
};

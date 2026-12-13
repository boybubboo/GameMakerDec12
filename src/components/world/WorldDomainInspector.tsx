import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Box,
  Crosshair,
  Eraser,
  Flower2,
  Globe,
  Lock,
  MapPin,
  MessageCircle,
  Mountain,
  Paintbrush,
  Pencil,
  Plus,
  Power,
  RotateCcw,
  Route,
  Save,
  Shapes,
  Shield,
  Skull,
  SlidersHorizontal,
  Sparkles,
  Sprout,
  Trash2,
  Trees,
  Unlock,
  User,
  Users,
  UserX,
  Waves,
} from 'lucide-react';
import { RoadCrossSectionPreview } from './RoadCrossSectionPreview';
import { SurfaceTextureControls } from './SurfaceTextureControls';
import { WaterCrossSectionPreview } from './WaterCrossSectionPreview';
import { EntityKindMeta, ruleSentence } from '../../data/registries';
import type { MakerStore } from '../../store/useMakerStore';
import { BUSH_STARTER_RECIPES } from '../../three/foliage/bushMakerBuilder';
import { resolveSurfaceVineBrushConfig } from '../../three/foliage/surfaceVinesBuilder';
import { HERO_START_ENTITY_ID } from '../../types/maker';
import {
  BuildingHouseIcon,
  CharacterShapeIcon,
  PropChairIcon,
  getEntityMarkerKey,
  isBuildingEntity,
  isCharacterEntityKind,
} from './castSymbolUtils';
import type {
  BeamOrientation,
  BuildingBlockConfig,
  BuildingMaterialId,
  BuildingShapeId,
  CaveGrotto,
  CaveSurfacePresetId,
  CurveGuideConfig,
  CurveGuidePresetId,
  DirtAndRoadConfig,
  DirtNoiseKind,
  DoorConfig,
  DoorFrameShape,
  DoorLeafStyle,
  DoorOpenMode,
  DoorSlotStyle,
  EntityMaterialVariant,
  FenceStyleId,
  FloraScatterSettings,
  GrassExtraPropKind,
  GrassExtraPropSlot,
  GrassFieldConfig,
  GrassPresetId,
  GrassQuality,
  GrassVarietyKind,
  GrassVarietySlot,
  LevelEntity,
  MountainNoiseType,
  MountainProfileConfig,
  ProceduralTerrainConfig,
  PropPresetId,
  RoadBorderScatterKind,
  RoadObjectPlacement,
  RoadSpline,
  RoadSurfaceTextureStyle,
  RoadsideSceneryKind,
  RoadsideScenerySlot,
  RockPatternKind,
  RockShapeKind,
  RoofStyleId,
  TerrainBrush,
  TerrainBrushEdgeStyle,
  TerrainBrushFalloff,
  TerrainData,
  TerrainTexturePaletteSettings,
  TerrainTextureSlotId,
  TreeScatterSpecies,
  ViewportTool,
  VistaPropKind,
  WaterBodyConfig,
  WaterEcosystemPropKind,
  WaterMakerConfig,
  WaterSoilType,
} from '../../types/maker';
import {
  BUILDING_MATERIALS,
  BUILDING_SHAPES,
  DEFAULT_DOOR_CONFIG,
  buildBuildingBlockMesh,
  getBuildingShapeBaseSize,
  inferRoofStyleFromMaterial,
  roofStyleToMaterial,
} from '../../three/architecture/buildingBlocks';
import { computeCurveLength } from '../../three/rendering/curveGuide';
import { renderObject3DThumbnail } from '../../three/rendering/gltfAssetManager';
import { disposeObject3D } from '../../three/islandScene';
import { WEATHERING_PRESETS } from '../../three/rendering/nodeMaterialUtils';
import {
  buildAndExportObjectDocToGlb,
  createSavePlinthObjectDoc,
  exportObjectGroupToGlbBuffer,
} from '../../three/rendering/objectMakerBuilder';
import { resolveGrassConfig } from '../../three/world/stylizedGrassSystem';
import { applyVertexPaintStrokesToObject } from '../../three/rendering/vertexPainter';
import {
  GRASS_EXTRA_PROP_CATALOG,
  GRASS_PRESETS,
  GRASS_VARIETY_CATALOG,
  IslandTerrain,
  SCRATCH_WATER_CONFIG,
  WATER_ECOSYSTEM_PRESETS,
  WATER_ECOSYSTEM_PROP_CATALOG,
  WATER_SOIL_OPTIONS,
  WATER_SURFACE_STYLE_META,
  applyCaveSurfacePresetValues,
  applyRoadSplineToTerrain,
  applySelectedTextureElevation,
  applySlopeAutoWeathering,
  carveWaterBodyIntoTerrain,
  clearAllPaintedRoads,
  clearAllPaintedWater,
  clearSelectedGrassMask,
  clearSelectedTextureMask,
  clearSelectedWaterMask,
  createDefaultDirtAndRoadConfig,
  createDefaultMountainConfig,
  createDefaultWaterBodies,
  createDefaultWaterMakerConfig,
  createInitialTerrain,
  getEnvironmentType,
  levelBoardToWorld,
  rebuildPaintedRoadsOnTerrain,
  rebuildPaintedWaterOnTerrain,
  resolveEffectiveGrassPresetConfig,
  resolveGrassExtraProps,
  resolveGrassVarieties,
  resolveGrassZoneConfig,
  resolveRoadsideScenery,
  resolveStrokeWaterConfig,
  resolveTexturePaletteSettings,
  resolveWaterEcosystemProps,
  sampleTerrainHeight,
  selectAllGrassCells,
  selectAllTickedTextureCells,
  selectAllWaterCells,
  snapshotGrassZoneStyle,
  waterSoilTypeToLayerIndex,
} from '../../utils/terrain';
import {
  PROCEDURAL_TERRAIN_PRESETS,
  createDefaultProceduralConfig,
  generateProceduralTerrainFromConfig,
  normalizeProceduralConfig,
} from '../../utils/world/proceduralTerrain';
import {
  PlatformerModuleInspector,
  PlatformerMovementInspector,
  SideScrollerStyleInspector,
} from './PlatformerInspectorSection';
import {
  LAND_REGION_PALETTE,
  WORLD_BORDER_GRAY,
  WORLD_TERRAIN_YELLOW,
  type WorldMapBrushMode,
} from '../../utils/world/worldMap';
import { isSavePlinthEntity } from '../../utils/world/worldMapFog';
import {
  clearDefaultTreeStyle,
  getTreeStyleChoiceCatalog,
  saveDefaultTreeStyle,
  setAutoApplyDefaultTreeStyles,
  useDefaultTreeStyles,
  type SpawnTreeCategory,
} from '../../utils/vaults/defaultTreeStyles';
import { AssetThumbnail } from '../ui/AssetThumbnail';
import { CanopyTreeInspector } from './CanopyTreeInspector';
import { FxEmitterInspector } from './FxEmitterInspector';
import { FieldLabel, MakerCard } from '../ui/MakerUI';
import {
  type AtmosphereSectionId,
  publishGuidanceFromControlEvent,
} from '../../utils/storage/editorPrefs';
import {
  ROCK_CLASS_META,
  ROCK_PATTERN_OPTIONS,
  ROCK_SHAPE_OPTIONS,
  TREE_SCATTER_SPECIES_META,
  createDefaultTreeScatterConfig,
  resolveFloraScatterSettings,
} from '../../three/world/rockBuilder';
import {
  FLOWER_STARTER_RECIPES,
  PLANT_STARTER_PRESETS,
} from '../../three/foliage/plantMakerBuilder';
import {
  FX_LIBRARY_CATEGORY_LABELS,
  type FxLibraryCategory,
  type FxLibraryTemplate,
} from '../../data/fxEffectLibrary';
import { FX_DRAG_MIME } from './FxLibraryPanel';
import { AtmosphereInspectorPanel } from './AtmosphereInspectorPanel';
import {
  DrawnBrushTipShapeIcon,
  DrawnFlagLandIcon,
  DrawnFogCloudIcon,
  DrawnSavePlinthIcon,
  DrawnSculptBrushIcon,
  DrawnTextureBrushIcon,
  DrawnWaterBrushIcon,
  EMBOSSED_PANEL_CLASS,
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from './DrawnWorldIcons';
import { SkeuoHoverTip } from './WorldBuilderGuide';

export interface ActiveBlockToolAdjustments {
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  edgeWear: number;
  rotation: number;
  scale: number;
  archStyle?: 'arched' | 'rectangular';
  windowStyle?: 'open' | 'barred' | 'shuttered' | 'paned';
  roofStyle?: RoofStyleId;
  roofMedievalTruss?: boolean;
  beamOrientation?: BeamOrientation;
  fenceStyle?: FenceStyleId;
  doorConfig?: DoorConfig;
  materialVariant?: EntityMaterialVariant;
}

import type { BridgePieceKind } from '../../utils/terrain/roadBridges';
export interface WorldDomainInspectorProps {
  store: MakerStore;
  activeTool: ViewportTool;
  setTool: (t: ViewportTool) => void;
  brush: TerrainBrush;
  setBrush: (b: TerrainBrush) => void;
  bridgePickActive?: boolean;
  setBridgePickActive?: (v: boolean) => void;
  bridgePickKind?: BridgePieceKind;
  setBridgePickKind?: (k: BridgePieceKind) => void;
  bridgeAnchorStart?: [number, number, number] | null;
  setBridgeAnchorStart?: (pt: [number, number, number] | null) => void;
  brushRadius: number;
  setBrushRadius: (r: number) => void;
  activeScatterAssetId: string;
  setScatterAssetId: (id: string) => void;
  addPaletteMode: 'blocks' | 'entities';
  activeBuildShape: BuildingShapeId | 'door' | 'rusticDoor';
  setActiveBuildShape: (s: BuildingShapeId | 'door' | 'rusticDoor') => void;
  activeBuildMaterial: BuildingMaterialId;
  setActiveBuildMaterial: (m: BuildingMaterialId) => void;
  keepToolAdjustments: boolean;
  toggleKeepToolAdjustments: () => void;
  activeBlockAdjustments: ActiveBlockToolAdjustments;
  setActiveBlockAdjustments: React.Dispatch<React.SetStateAction<ActiveBlockToolAdjustments>>;
  captureEntityIntoActiveTool: (ent: LevelEntity) => void;
  curveGuideEnabled: boolean;
  setCurveGuideEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  buildingCurve: CurveGuideConfig;
  setBuildingCurve: React.Dispatch<React.SetStateAction<CurveGuideConfig>>;
  curveSpan: number;
  setCurveSpan: (v: number) => void;
  curveBend: number;
  setCurveBend: (v: number) => void;
  curvePickMode: boolean;
  setCurvePickMode: React.Dispatch<React.SetStateAction<boolean>>;
  curveBlockCount: number;
  setCurveBlockCount: (v: number) => void;
  applyBuildingCurvePreset: (preset: CurveGuidePresetId, span?: number, bend?: number) => void;
  handleStampBuildingCurveBlocks: () => void;
  placementGhostSize: [number, number, number];
  onOpenChatBubbleForEntity: (entityId: string) => void;
  onTriggerFxBurst: (entityId: string) => void;
  onSaveEntityToFxLibrary: (entity: LevelEntity) => void;
  onAddVistaItem: (kind: VistaPropKind, customAssetId?: string, customLabel?: string) => void;
  atmosphereSection?: AtmosphereSectionId;
  allFxTemplates?: FxLibraryTemplate[];
  placeFxTemplateId?: string | null;
  onSelectPlaceFxTemplate?: (template: FxLibraryTemplate | null) => void;
  onQuickPlaceFxCenter?: (template: FxLibraryTemplate) => void;
  onDragStartFxTemplate?: (template: FxLibraryTemplate) => void;
  onDragEndFxTemplate?: () => void;
  isPlacingHero?: boolean;
  onStartPlaceHero?: () => void;
  embedded?: boolean;
}

export const WorldDomainInspector: React.FC<WorldDomainInspectorProps> = ({
  store,
  activeTool,
  setTool,
  brush,
  setBrush,
  bridgePickActive = false,
  setBridgePickActive,
  bridgePickKind = 'ropeSlatBridge',
  setBridgePickKind,
  bridgeAnchorStart = null,
  setBridgeAnchorStart,
  brushRadius,
  setBrushRadius,
  activeScatterAssetId,
  setScatterAssetId,
  addPaletteMode,
  activeBuildShape,
  setActiveBuildShape,
  activeBuildMaterial,
  setActiveBuildMaterial,
  keepToolAdjustments,
  toggleKeepToolAdjustments,
  activeBlockAdjustments,
  setActiveBlockAdjustments,
  captureEntityIntoActiveTool,
  curveGuideEnabled,
  setCurveGuideEnabled,
  buildingCurve,
  setBuildingCurve,
  curveSpan,
  setCurveSpan,
  curveBend,
  setCurveBend,
  curvePickMode,
  setCurvePickMode,
  curveBlockCount,
  setCurveBlockCount,
  applyBuildingCurvePreset,
  handleStampBuildingCurveBlocks,
  placementGhostSize,
  onOpenChatBubbleForEntity,
  onTriggerFxBurst,
  onSaveEntityToFxLibrary,
  onAddVistaItem,
  atmosphereSection = 'skyTime',
  allFxTemplates = [],
  placeFxTemplateId = null,
  onSelectPlaceFxTemplate,
  onQuickPlaceFxCenter,
  onDragStartFxTemplate,
  onDragEndFxTemplate,
  isPlacingHero,
  onStartPlaceHero,
  embedded = false,
}) => {
  const { currentLevel, currentEntity, currentProject } = store;
  const [savingBuildingAsset, setSavingBuildingAsset] = useState(false);
  const [savedBuildingAssetNote, setSavedBuildingAssetNote] = useState<string | null>(null);
  const [newLandName, setNewLandName] = useState('');
  const [appliedTreeDefaultsNote, setAppliedTreeDefaultsNote] = useState<'current' | 'all' | null>(null);
  const [fxCategoryFilter, setFxCategoryFilter] = useState<FxLibraryCategory>('all');
  const [newDialogueLine, setNewDialogueLine] = useState('');
  const [terrainModeTab, setTerrainModeTab] = useState<'sculpt' | 'texture' | 'rocks'>('sculpt');
  const [, setCavePreselectTick] = useState(0);
  const defaultTreePrefs = useDefaultTreeStyles();

  const domain = store.activeWorldDomain;
  const controlHintBadge = domain === 'atmosphere' ? 'Atmosphere Control' : 'Control Tip';

  useEffect(() => {
    if (domain === 'mountains' && brush === 'scatterRock') {
      setTerrainModeTab('rocks');
    }
  }, [domain, brush]);

  const terrain = useMemo(
    () => currentLevel?.terrain ?? createInitialTerrain(),
    [currentLevel?.terrain]
  );

  const floraCfg = useMemo(
    () => resolveFloraScatterSettings(terrain.floraScatterSettings),
    [terrain.floraScatterSettings]
  );
  const patchFloraSettings = (
    updater: (cur: FloraScatterSettings) => FloraScatterSettings
  ) => {
    store.updateLevel(
      'update flora scatter settings',
      (lvl) => {
        const curTerrain = lvl.terrain ?? createInitialTerrain();
        const curResolved = resolveFloraScatterSettings(curTerrain.floraScatterSettings);
        return {
          ...lvl,
          terrain: {
            ...curTerrain,
            floraScatterSettings: updater(curResolved),
          },
        };
      },
      false
    );
  };

  const elevationLimit = useMemo(() => {
    let minH = Infinity;
    let maxH = -Infinity;
    for (let i = 0; i < terrain.heights.length; i++) {
      const h = terrain.heights[i] ?? 1.15;
      if (h < minH) minH = h;
      if (h > maxH) maxH = h;
    }
    const span = Number.isFinite(minH) && Number.isFinite(maxH) ? maxH - minH : 24;
    return Math.max(30, Math.ceil(span + 6));
  }, [terrain.heights]);

  const highlightedCellCount = useMemo(() => {
    const mask = terrain.selectedTextureBaselineMask ?? terrain.selectedTextureMask;
    if (!mask) return 0;
    let count = 0;
    for (let i = 0; i < mask.length; i++) {
      if ((mask[i] ?? 0) > 0.05) count++;
    }
    return count;
  }, [terrain.selectedTextureBaselineMask, terrain.selectedTextureMask]);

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

  if (!currentLevel || !currentProject) return null;

  const asideScrollClass = embedded
    ? 'w-full flex-1 min-h-0 overflow-y-auto maker-scroll p-4 space-y-4'
    : 'w-full lg:w-76 shrink-0 lg:h-full lg:min-h-0 bg-[#D3E3D0] dark:bg-[#111F16] border-t-[3px] lg:border-t-0 lg:border-l-[3px] border-[#365B43] lg:overflow-y-auto maker-scroll p-4 space-y-4';
  const asideAtmosphereClass = embedded
    ? 'w-full flex-1 min-h-0 overflow-y-auto maker-scroll p-4 space-y-4'
    : `w-full lg:w-76 shrink-0 lg:my-3 lg:mr-3 lg:h-[calc(100%-1.5rem)] lg:min-h-0 rounded-none lg:rounded-2xl lg:overflow-y-auto maker-scroll p-4 space-y-4 ${EMBOSSED_PANEL_CLASS}`;
  const asideWorldMapClass = embedded
    ? 'w-full flex-1 min-h-0 flex flex-col overflow-hidden'
    : `w-full lg:w-[236px] xl:w-[248px] shrink-0 lg:my-3 lg:mr-3 lg:h-[calc(100%-1.5rem)] lg:min-h-0 rounded-none lg:rounded-2xl flex flex-col min-h-0 overflow-hidden ${EMBOSSED_PANEL_CLASS}`;

  if (domain === 'atmosphere') {
    return (
      <aside
        onPointerDownCapture={(e) =>
          publishGuidanceFromControlEvent(e, controlHintBadge)
        }
        onFocusCapture={(e) =>
          publishGuidanceFromControlEvent(e, controlHintBadge)
        }
        className={asideAtmosphereClass}
      >
        <AtmosphereInspectorPanel
          store={store}
          section={atmosphereSection}
          onAddVistaItem={onAddVistaItem}
        />
      </aside>
    );
  }

  const envType = getEnvironmentType(currentLevel);

  // --- WORLD MAP OVERVIEW INSPECTOR ---
  if (envType === 'openWorld' && store.worldEditorScope === 'worldMap') {
    const wm = store.resolvedWorldMap;
    const regions = wm?.regions ?? [];
    const selectedRegion =
      regions.find((r) => r.code === store.selectedWorldLandCode) ?? regions[0] ?? null;

    const handleCreateLand = () => {
      const created = store.addWorldLandRegion(newLandName.trim() || undefined);
      setNewLandName('');
      if (created) {
        setTool('terrain');
      }
    };

    const handleCustomizePlinthInEditor = async (targetEntity?: LevelEntity) => {
      const existingId = targetEntity?.customAssetId ?? currentProject.savePlinthAssetId;
      const existingMeta = existingId
        ? store.customAssets.find((a) => a.id === existingId && Boolean(a.objectRecipe))
        : undefined;
      if (existingMeta) {
        store.openObjectMaker(existingMeta.id);
        return;
      }
      const doc = createSavePlinthObjectDoc();
      const { buffer, root } = await buildAndExportObjectDocToGlb(doc);
      disposeObject3D(root);
      const saved = await store.saveGeneratedAsset({
        name: 'Save / Spawn Plinth',
        category: 'prop',
        buffer,
        objectRecipe: doc,
        keepMetricScale: true,
      });
      store.updateProject(
        'link custom save plinth asset',
        (proj) => ({ ...proj, savePlinthAssetId: saved.id }),
        false
      );
      if (targetEntity) {
        store.updateEntity(
          targetEntity.id,
          'assign custom save plinth',
          (ent) => ({ ...ent, propPreset: 'savePlinth', customAssetId: saved.id }),
          false
        );
      }
      store.openObjectMaker(saved.id);
    };

    return (
      <aside
        onPointerDownCapture={(e) =>
          publishGuidanceFromControlEvent(e, controlHintBadge)
        }
        onFocusCapture={(e) =>
          publishGuidanceFromControlEvent(e, controlHintBadge)
        }
        className={asideWorldMapClass}
      >
        {/* Panel Header */}
        {!embedded && (
        <div className="shrink-0 px-3.5 py-3 border-b-2 border-[#365B43] flex items-center justify-between gap-2 bg-[#D3E3D0] dark:bg-[#111F16]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#E6F0E4] dark:bg-[#0F1C14] border-2 border-[#365B43] flex items-center justify-center shrink-0">
              <DrawnFlagLandIcon
                size={22}
                accent={selectedRegion?.colorHex ?? WORLD_TERRAIN_YELLOW}
              />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-display font-extrabold text-slate-900 dark:text-[#F7F3E9] truncate">
                Land Inspector
              </h2>
              <div className="text-[11px] font-semibold text-slate-600 dark:text-[#9CB0A3] truncate">
                {regions.length} {regions.length === 1 ? 'Land' : 'Lands'} in world
              </div>
            </div>
          </div>
        </div>
        )}

        <div className="flex-1 min-h-0 overflow-y-auto maker-scroll p-2.5 space-y-3">
          {/* Selected Land Editor Card */}
          {selectedRegion ? (
            <div className="p-2.5 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
              <div className="flex items-center gap-1.5">
                <span
                  className="w-6 h-6 rounded-lg border-2 border-black/25 shrink-0"
                  style={{ backgroundColor: selectedRegion.colorHex }}
                />
                <input
                  type="text"
                  value={selectedRegion.name}
                  onChange={(e) =>
                    store.updateWorldLandRegion(selectedRegion.id, { name: e.target.value })
                  }
                  onFocus={() => store.setSelectedWorldLandCode(selectedRegion.code)}
                  aria-label="Land name"
                  className="flex-1 min-w-0 px-2 py-1.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] text-xs font-extrabold text-slate-900 dark:text-[#F7F3E9] outline-none focus:border-[#467355]"
                />
                <button
                  type="button"
                  onClick={() => store.deleteWorldLandRegion(selectedRegion.id)}
                  title="Remove Land"
                  aria-label="Remove Land"
                  className={`p-1.5 rounded-xl shrink-0 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK} hover:text-rose-500`}
                >
                  <Trash2 size={13} />
                </button>
              </div>

              {/* Pick Land Color */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-extrabold text-slate-700 dark:text-[#CBE0D2]">
                  Land Color
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {LAND_REGION_PALETTE.map((hex) => {
                    const chosen =
                      selectedRegion.colorHex.toUpperCase() === hex.toUpperCase();
                    return (
                      <button
                        key={hex}
                        type="button"
                        onClick={() =>
                          store.updateWorldLandRegion(selectedRegion.id, { colorHex: hex })
                        }
                        className={`w-6 h-6 rounded-lg border-2 transition-transform ${
                          chosen
                            ? 'border-slate-950 dark:border-white scale-110 shadow-xs'
                            : 'border-black/25 opacity-85 hover:opacity-100'
                        }`}
                        style={{ backgroundColor: hex }}
                        title={`Color ${hex}`}
                      />
                    );
                  })}
                </div>
              </div>

              {/* Land Size Scope */}
              <div className="flex items-center justify-between gap-2 pt-2 border-t-2 border-[#2E4D39]">
                <span className="text-[11px] font-bold text-slate-700 dark:text-[#CBE0D2]">
                  Land Size
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const nextR = selectedRegion.worldRadius === 640 ? undefined : 640;
                    store.updateWorldLandRegion(selectedRegion.id, { worldRadius: nextR });
                  }}
                  className={`px-2 py-1 rounded-xl text-[11px] ${EMBOSSED_TAB_BASE} ${
                    selectedRegion.worldRadius === 640 ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                  }`}
                  title="Switch between normal Land size or the whole world map"
                >
                  {selectedRegion.worldRadius === 640 ? 'Whole World' : 'Standard'}
                </button>
              </div>

              {/* Primary Land Actions */}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    store.setSelectedWorldLandCode(selectedRegion.code);
                    store.setWorldMapBrushMode('paintLand');
                    setTool('terrain');
                  }}
                  className={`px-2 py-2 rounded-xl text-[11px] inline-flex items-center justify-center gap-1 whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
                >
                  <Paintbrush size={12} />
                  <span>Paint</span>
                </button>
                <button
                  type="button"
                  onClick={() => store.enterWorldEditorScope(selectedRegion.levelId)}
                  className={`px-2 py-2 rounded-xl text-[11px] inline-flex items-center justify-center gap-1 whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
                >
                  <span>Build Inside</span>
                  <ArrowRight size={12} />
                </button>
              </div>
            </div>
          ) : (
            <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-dashed border-[#365B43] space-y-2 text-center">
              <div className="w-10 h-10 mx-auto rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] flex items-center justify-center">
                <DrawnFlagLandIcon size={24} accent="#2BB673" />
              </div>
              <div className="text-xs font-extrabold text-slate-900 dark:text-[#F7F3E9]">
                No Lands Yet
              </div>
              <p className="text-[11px] font-medium text-slate-600 dark:text-[#CBE0D2] leading-snug">
                Paint golden terrain on the ocean, then create your first Land!
              </p>
              <div className="flex gap-1.5 pt-1">
                <input
                  type="text"
                  value={newLandName}
                  onChange={(e) => setNewLandName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleCreateLand();
                  }}
                  placeholder="Land 1…"
                  className="flex-1 min-w-0 px-2 py-1.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] text-xs font-bold outline-none focus:border-[#467355]"
                />
                <button
                  type="button"
                  onClick={handleCreateLand}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs shrink-0 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
                >
                  <Plus size={12} />
                  <span>Add</span>
                </button>
              </div>
            </div>
          )}

          {/* Switch Between Lands Quick Chips (when multiple exist) */}
          {regions.length > 1 && (
            <div className="p-2.5 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
              <div className="text-[11px] font-extrabold text-slate-700 dark:text-[#CBE0D2]">
                Switch Land
              </div>
              <div className="flex flex-wrap gap-1.5">
                {regions.map((reg) => {
                  const active = selectedRegion?.id === reg.id;
                  return (
                    <button
                      key={reg.id}
                      type="button"
                      onClick={() => store.setSelectedWorldLandCode(reg.code)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] ${EMBOSSED_TAB_BASE} ${
                        active ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-full border border-black/25 shrink-0"
                        style={{ backgroundColor: reg.colorHex }}
                      />
                      <span className="max-w-[90px] truncate">{reg.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Map Fog & Save Stone */}
          <div className="p-2.5 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
            <div className="text-[11px] font-extrabold text-slate-700 dark:text-[#CBE0D2]">
              Adventure Map Rules
            </div>

            <label className="flex items-center justify-between gap-2 p-2 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] cursor-pointer">
              <span className="flex items-center gap-2 min-w-0">
                <span className="w-7 h-7 rounded-lg bg-[#38BDF8]/18 text-[#0284C7] dark:text-[#38BDF8] flex items-center justify-center shrink-0">
                  <DrawnFogCloudIcon size={16} />
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-extrabold text-slate-900 dark:text-[#F7F3E9]">
                    Fog of War
                  </span>
                  <span className="block text-[10px] font-medium text-slate-500 dark:text-[#9CB0A3] truncate">
                    Hide unseen areas
                  </span>
                </span>
              </span>
              <input
                type="checkbox"
                checked={Boolean(currentProject.worldMapFogOfWar)}
                onChange={(e) =>
                  store.updateProject('toggle map fog of war', (proj) => ({
                    ...proj,
                    worldMapFogOfWar: e.target.checked,
                  }))
                }
                className="accent-[#38BDF8] w-4 h-4 shrink-0"
              />
            </label>

            <button
              type="button"
              onClick={() => void handleCustomizePlinthInEditor()}
              className="w-full flex items-center gap-2 p-2 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] hover:border-[#467355] text-left transition-colors"
            >
              <span className="w-7 h-7 rounded-lg bg-[#F3C454]/20 text-amber-700 dark:text-[#F3C454] flex items-center justify-center shrink-0">
                <DrawnSavePlinthIcon size={16} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-extrabold text-slate-900 dark:text-[#F7F3E9]">
                  Save Stone
                </span>
                <span className="block text-[10px] font-medium text-slate-500 dark:text-[#9CB0A3] truncate">
                  Edit stone look
                </span>
              </span>
              <ArrowRight size={13} className="text-slate-400 shrink-0" />
            </button>
          </div>
        </div>
      </aside>
    );
  }

  const selectedEntityCustom = currentEntity?.customAssetId
    ? store.customAssets.find((a) => a.id === currentEntity.customAssetId) ?? null
    : null;

  const focusEntityCamera = (ent: LevelEntity) => {
    const [wx, wz] = levelBoardToWorld(currentLevel, ent.position);
    const wy = sampleTerrainHeight(terrain, wx, wz) + (ent.elevationY ?? 0);
    store.focusCameraOnWorldPoint({
      id: ent.id,
      x: wx,
      y: wy + 1.2,
      z: wz,
      distance: isCharacterEntityKind(ent.kind) ? 10 : 15,
    });
  };

  // --- DOMAIN: TERRAIN (SCULPT LAND & PAINT TEXTURE) ---
  if (domain === 'mountains') {
    const grassCfg = resolveGrassConfig(currentLevel.grass);
    const patchGrassEdge = (patch: Partial<GrassFieldConfig>, recordUndo = false) => {
      store.updateLevel(
        'adjust grass-to-dirt edge',
        (lvl) => ({
          ...lvl,
          grass: {
            ...resolveGrassConfig(lvl.grass),
            ...patch,
          },
        }),
        recordUndo
      );
    };

    const pal = resolveTexturePaletteSettings(terrain.texturePaletteSettings);
    const patchTexturePalette = (
      label: string,
      updater: (cur: TerrainTexturePaletteSettings) => TerrainTexturePaletteSettings,
      recordUndo = false
    ) => {
      store.updateLevel(
        label,
        (lvl) => {
          const base = lvl.terrain ?? createInitialTerrain();
          const currentPal = resolveTexturePaletteSettings(base.texturePaletteSettings);
          const nextPal = updater(currentPal);
          return {
            ...lvl,
            terrain: {
              ...base,
              texturePaletteSettings: nextPal,
            },
          };
        },
        recordUndo
      );
    };

    const handleElevationSliderChange = (
      patch: Partial<
        Pick<
          TerrainTexturePaletteSettings,
          | 'selectedElevationOffset'
          | 'selectedTopElevationOffset'
          | 'selectedBottomElevationOffset'
          | 'selectedEdgeBlend'
          | 'selectedEnvironmentGuard'
        >
      >,
      recordUndo = false
    ) => {
      store.updateLevel(
        'adjust highlighted texture altitude & blend',
        (lvl) => {
          const base = lvl.terrain ?? createInitialTerrain();
          const curPal = resolveTexturePaletteSettings(base.texturePaletteSettings);
          const nextPal: TerrainTexturePaletteSettings = {
            ...curPal,
            ...patch,
          };
          const elevated = applySelectedTextureElevation(
            { ...base, texturePaletteSettings: nextPal },
            patch
          );
          return {
            ...lvl,
            terrain: {
              ...elevated,
              texturePaletteSettings: nextPal,
            },
          };
        },
        recordUndo
      );
    };

    const handleSelectAllTickedOnLand = () => {
      store.updateLevel(
        'highlight all ticked textures on land',
        (lvl) => {
          const base = lvl.terrain ?? createInitialTerrain();
          return {
            ...lvl,
            terrain: selectAllTickedTextureCells(base),
          };
        },
        true
      );
    };

    const handleClearOrangeHighlight = () => {
      store.updateLevel(
        'clear highlighted texture selection',
        (lvl) => {
          const base = lvl.terrain ?? createInitialTerrain();
          return {
            ...lvl,
            terrain: clearSelectedTextureMask(base),
          };
        },
        true
      );
    };

    const slotToTextureBrush: Record<TerrainTextureSlotId, TerrainBrush> = {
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

    const selectSingleTickedTexture = (slotId: TerrainTextureSlotId, keepTickedOnly = false) => {
      patchTexturePalette(
        `select ${slotId} texture`,
        (cur) => {
          const exists = Boolean(cur.tickedTextures[slotId]);
          const nextTicked: Partial<Record<TerrainTextureSlotId, boolean>> =
            keepTickedOnly || !exists ? { [slotId]: true } : {};
          return {
            ...cur,
            tickedTextures: nextTicked,
          };
        },
        true
      );
      if (brush !== 'selectTexture') {
        const currentlyTicked = Boolean(pal.tickedTextures[slotId]);
        if (keepTickedOnly || !currentlyTicked) {
          setTool('terrain');
          setBrush(slotToTextureBrush[slotId]);
        }
      }
    };

    const sculptBrushes: {
      id: TerrainBrush;
      label: string;
      subtitle: string;
      iconKind: 'raise' | 'lower' | 'smooth' | 'flatten' | 'bumpy' | 'sculptCracks' | 'erode';
      tipTitle: string;
      tipDesc: string;
    }[] = [
      {
        id: 'raiseGround',
        label: 'RAISE',
        subtitle: 'Lift Hills & Peaks',
        iconKind: 'raise',
        tipTitle: 'Raise Land',
        tipDesc: 'Click and drag to push the ground up into **HILLS**, **RIDGES**, and tall **MOUNTAIN PEAKS**! Pure sculpting — never changes your painted textures.',
      },
      {
        id: 'lowerGround',
        label: 'LOWER',
        subtitle: 'Dig Valleys & Basins',
        iconKind: 'lower',
        tipTitle: 'Lower Land',
        tipDesc: 'Click and drag to dig down into **VALLEYS**, **CANYONS**, trenches, and deep hollows without changing textures.',
      },
      {
        id: 'smoothGround',
        label: 'SMOOTH',
        subtitle: 'Soften Bumps',
        iconKind: 'smooth',
        tipTitle: 'Smooth Slopes',
        tipDesc: 'Gently rounds off sharp or jagged edges into soft, rolling **HILLS** and smooth slopes.',
      },
      {
        id: 'flattenGround',
        label: 'FLATTEN',
        subtitle: 'Level Flat Ground',
        iconKind: 'flatten',
        tipTitle: 'Flatten Ground',
        tipDesc: 'Levels the ground to a flat height where you first click — awesome for **VILLAGES**, **CASTLE TOPS**, and **PATHS**!',
      },
      {
        id: 'proceduralCrag',
        label: 'BUMPY',
        subtitle: 'Sculpt Bumps & Crags',
        iconKind: 'bumpy',
        tipTitle: 'Sculpt Bumps & Crags (Geometry Only)',
        tipDesc: 'Sculpts real 3D **BUMPS** and **CRAGGY LUMPS** on flat ground OR steep mountain walls without painting any texture!',
      },
      {
        id: 'sculptCracks',
        label: 'CRACKS',
        subtitle: 'Carve 3D Crevices',
        iconKind: 'sculptCracks',
        tipTitle: 'Sculpt 3D Cracks (Geometry Only)',
        tipDesc: 'Carves real physical **FINE CRACKS** and **FRACTURE CREVICES** directly into the ground or mountain surface without changing your painted texture!',
      },
      {
        id: 'hydraulicErosion',
        label: 'ERODE',
        subtitle: 'Carve Rain Gullies',
        iconKind: 'erode',
        tipTitle: 'Erode Gullies (Geometry Only)',
        tipDesc: 'Carves natural **RAINWATER GULLIES** and weathered channels down your mountain slopes without altering painted textures.',
      },
    ];

    const tipShapes: {
      id: TerrainBrushFalloff;
      label: string;
      caption: string;
      tipTitle: string;
      tipDesc: string;
    }[] = [
      {
        id: 'smooth',
        label: 'Smooth',
        caption: 'Gentle Slope',
        tipTitle: 'Smooth Brush Tip',
        tipDesc: 'Makes a soft **S-CURVE SLOPE** — great for natural rolling hills and valleys.',
      },
      {
        id: 'dome',
        label: 'Dome',
        caption: 'Round Hill',
        tipTitle: 'Dome Brush Tip',
        tipDesc: 'Makes a chubby **ROUNDED MOUND** — great for puffing up round hills and boulders.',
      },
      {
        id: 'peak',
        label: 'Peak',
        caption: 'Pointy Spire',
        tipTitle: 'Peak Brush Tip',
        tipDesc: 'Makes a sharp **POINTED CONE** — great for tall mountain summits and volcano peaks!',
      },
      {
        id: 'plateau',
        label: 'Plateau',
        caption: 'Flat Mesa',
        tipTitle: 'Plateau Brush Tip',
        tipDesc: 'Makes a **FLAT TOP** with steep sides — use with **RAISE** to build flat-topped mesas and stepped ledges!',
      },
    ];

    const textureBrushes: {
      id: TerrainBrush;
      slotId: TerrainTextureSlotId;
      label: string;
      subtitle: string;
      texKind:
        | 'grass'
        | 'dirt'
        | 'soil'
        | 'sand'
        | 'rocks'
        | 'snow'
        | 'cracks'
        | 'moss'
        | 'pebbles'
        | 'leaves';
      tipTitle: string;
      tipDesc: string;
    }[] = [
      {
        id: 'paintGrass',
        slotId: 'grass',
        label: 'GRASS',
        subtitle: 'Lush Green Turf',
        texKind: 'grass',
        tipTitle: 'Paint Grass',
        tipDesc: 'Paints rich green **GRASS** with crisp up-close blade grain and overhanging sod edges. Tick the top-right box to target **GRASS** with **SELECT TEXTURE**!',
      },
      {
        id: 'paintDirt',
        slotId: 'dirt',
        label: 'DIRT',
        subtitle: 'Natural Brown Earth',
        texKind: 'dirt',
        tipTitle: 'Paint Dirt',
        tipDesc: 'Paints warm natural brown **DIRT** for clearings, trails, and riverbanks. Tick the top-right box to target **DIRT** with **SELECT TEXTURE**!',
      },
      {
        id: 'paintClumpyDirt',
        slotId: 'soil',
        label: 'SOIL',
        subtitle: 'Dark Rich Farm Loam',
        texKind: 'soil',
        tipTitle: 'Paint Rich Soil',
        tipDesc: 'Paints darker, rough **SOIL** for growing fields, gardens, and damp forest earth. Tick the top-right box to target **SOIL** with **SELECT TEXTURE**!',
      },
      {
        id: 'paintSand',
        slotId: 'sand',
        label: 'SAND',
        subtitle: 'Golden Beach Sand',
        texKind: 'sand',
        tipTitle: 'Paint Sand',
        tipDesc: 'Paints warm golden **SAND** for beaches, desert dunes, and sandy coves. Tick the top-right box to target **SAND** with **SELECT TEXTURE**!',
      },
      {
        id: 'paintRock',
        slotId: 'rocks',
        label: 'ROCKS',
        subtitle: 'Grey Mountain Stone',
        texKind: 'rocks',
        tipTitle: 'Paint Rocks',
        tipDesc: 'Paints craggy grey **ROCKS** on cliffs, boulders, and mountain ridges. Tick the top-right box to target **ROCKS** with **SELECT TEXTURE**!',
      },
      {
        id: 'paintSnow',
        slotId: 'snow',
        label: 'SNOW',
        subtitle: 'Bright Alpine Snow',
        texKind: 'snow',
        tipTitle: 'Paint Snow',
        tipDesc: 'Paints sparkling white **SNOW** on high mountain peaks and winter slopes. Tick the top-right box to target **SNOW** with **SELECT TEXTURE**!',
      },
      {
        id: 'weatherCracks',
        slotId: 'cracks',
        label: 'CRACKS',
        subtitle: 'Surface Fracture Texture',
        texKind: 'cracks',
        tipTitle: 'Paint Cracks (Surface Texture)',
        tipDesc: 'Paints dark **CRACK TEXTURES** and chipped fracture patterns onto any surface. Tick the top-right box to target **CRACKS** with **SELECT TEXTURE**!',
      },
      {
        id: 'paintCobble',
        slotId: 'pebbles',
        label: 'PEBBLES',
        subtitle: 'Stony Cobble & Bed',
        texKind: 'pebbles',
        tipTitle: 'Paint Pebbles & Cobble',
        tipDesc: 'Paints rounded **PEBBLES** and stony cobble — awesome for shallow riverbeds and stone paths! Tick the top-right box to target **PEBBLES** with **SELECT TEXTURE**!',
      },
      {
        id: 'paintMoss',
        slotId: 'moss',
        label: 'MOSS',
        subtitle: 'Velvet Forest Moss',
        texKind: 'moss',
        tipTitle: 'Paint Moss',
        tipDesc: 'Paints soft green **MOSS** clumps or thin stained lichen over rocks, walls, and banks. Tick the top-right box to target **MOSS** with **SELECT TEXTURE**!',
      },
      {
        id: 'paintLeaves',
        slotId: 'leaves',
        label: 'LEAVES',
        subtitle: 'Autumn Forest Floor',
        texKind: 'leaves',
        tipTitle: 'Paint Fallen Leaves',
        tipDesc: 'Paints crunchy orange and gold **FALLEN LEAVES** under forest trees. Tick the top-right box to target **LEAVES** with **SELECT TEXTURE**!',
      },
    ];

    const brushEdgeOptions: {
      id: TerrainBrushEdgeStyle;
      label: string;
      tip: string;
    }[] = [
      { id: 'auto', label: 'AUTO', tip: 'Automatically matches the edge texture to the material you are painting (bladed for **GRASS**, craggy for **ROCKS**, clumpy for **MOSS** & **SOIL**).' },
      { id: 'bladed', label: 'BLADED', tip: 'Creates a tufted, grassy **BLADED EDGE** around your brush stroke.' },
      { id: 'craggy', label: 'CRAGGY', tip: 'Creates a jagged, chiseled **CRAGGY STONE EDGE** around your brush stroke.' },
      { id: 'clumpy', label: 'CLUMPY', tip: 'Creates organic **CLUMPY PATCHES** along the outer edge of your brush stroke.' },
      { id: 'feathered', label: 'SOFT', tip: 'Smoothly **FEATHERS** and fades the outer edge of your brush stroke.' },
      { id: 'sharp', label: 'CRISP', tip: 'Paints a clean, high-contrast **CRISP EDGE** with minimal feathering.' },
    ];

    // Determine which texture's contextual material sliders to show at the bottom of PAINT TEXTURE
    const activeTextureEntry =
      textureBrushes.find((t) => t.id === brush) ??
      textureBrushes.find((t) => Boolean(pal.tickedTextures[t.slotId])) ??
      textureBrushes[0];
    const activeSlot: TerrainTextureSlotId = activeTextureEntry.slotId;

    return (
      <aside
        onPointerDownCapture={(e) =>
          publishGuidanceFromControlEvent(e, controlHintBadge)
        }
        onFocusCapture={(e) =>
          publishGuidanceFromControlEvent(e, controlHintBadge)
        }
        className={asideScrollClass}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Mountain size={16} className="text-[#D99B26] dark:text-[#F3C454]" />
            <h2 className="text-sm font-black text-slate-900 dark:text-[#F7F3E9]">Terrain</h2>
          </div>
          <button
            type="button"
            onClick={() => store.setShowingTerrainEditor(true)}
            className="text-[11px] font-black text-[#26734D] dark:text-[#F3C454] hover:underline"
          >
            Heightmap Studio
          </button>
        </div>

        {/* THREE EMBOSSED TABS: SCULPT | PAINT | ROCKS */}
        <div className="grid grid-cols-3 gap-1.5 p-1.5 rounded-2xl bg-[#13261B] border-[3px] border-[#365B43]">
          <button
            type="button"
            data-testid="terrain-tab-sculpt"
            onClick={() => {
              setTerrainModeTab('sculpt');
              setTool('terrain');
              if (!sculptBrushes.some((b) => b.id === brush)) {
                setBrush('raiseGround');
              }
            }}
            className={`py-2 px-1.5 rounded-xl text-[11px] font-display font-black uppercase tracking-wide transition-all whitespace-nowrap ${
              terrainModeTab === 'sculpt'
                ? EMBOSSED_TAB_YELLOW
                : 'bg-[#1D3526] text-[#DCE8DF] hover:text-white border-2 border-[#365B43]'
            }`}
          >
            Sculpt
          </button>
          <button
            type="button"
            data-testid="terrain-tab-texture"
            onClick={() => {
              setTerrainModeTab('texture');
              setTool('terrain');
              const tickedSlot = (
                Object.keys(pal.tickedTextures) as TerrainTextureSlotId[]
              ).find((k) => Boolean(pal.tickedTextures[k]));
              if (tickedSlot && brush !== 'selectTexture') {
                setBrush(slotToTextureBrush[tickedSlot]);
              } else if (
                !textureBrushes.some((b) => b.id === brush) &&
                brush !== 'selectTexture' &&
                brush !== 'eraseTexture'
              ) {
                setBrush('paintGrass');
                selectSingleTickedTexture('grass', true);
              }
            }}
            className={`py-2 px-1.5 rounded-xl text-[11px] font-display font-black uppercase tracking-wide transition-all whitespace-nowrap ${
              terrainModeTab === 'texture'
                ? EMBOSSED_TAB_YELLOW
                : 'bg-[#1D3526] text-[#DCE8DF] hover:text-white border-2 border-[#365B43]'
            }`}
          >
            Paint
          </button>
          <button
            type="button"
            data-testid="terrain-tab-rocks"
            onClick={() => {
              setTerrainModeTab('rocks');
              setTool('terrain');
              setBrush('scatterRock');
            }}
            className={`py-2 px-1.5 rounded-xl text-[11px] font-display font-black uppercase tracking-wide transition-all whitespace-nowrap ${
              terrainModeTab === 'rocks'
                ? EMBOSSED_TAB_YELLOW
                : 'bg-[#1D3526] text-[#DCE8DF] hover:text-white border-2 border-[#365B43]'
            }`}
          >
            Rocks
          </button>
        </div>

        {/* TAB 1: SCULPT LAND (PURE GEOMETRY SCULPTING — ZERO TEXTURE CHANGES) */}
        {terrainModeTab === 'sculpt' ? (
          <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-3">
            <div className="flex items-center justify-between">
              <FieldLabel text="7 Pure Sculpt Brushes" />
              <span className="text-[10px] font-black uppercase text-[#26734D] dark:text-[#86EFAC]">
                Shapes Geometry Only
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {sculptBrushes.map((b) => {
                const active = activeTool === 'terrain' && brush === b.id;
                return (
                  <SkeuoHoverTip
                    key={b.id}
                    title={b.tipTitle}
                    description={b.tipDesc}
                    placement="left"
                  >
                    <button
                      type="button"
                      data-testid={`sculpt-brush-${b.id}`}
                      onClick={() => {
                        setTool('terrain');
                        setBrush(b.id);
                      }}
                      className={`w-full p-2.5 rounded-2xl border-[3px] flex items-center gap-2.5 text-left transition-all active:translate-y-[1px] ${
                        active
                          ? 'bg-[#F3C454] border-[#254230] text-[#171C18] shadow-[inset_0_2px_0_rgba(255,255,255,0.75),0_4px_0_rgba(10,20,14,0.45)]'
                          : 'bg-[#E6F0E4] dark:bg-[#182C20] border-[#365B43] text-slate-900 dark:text-[#F7F3E9] hover:border-[#F3C454] shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_3px_0_rgba(10,20,14,0.35)]'
                      }`}
                    >
                      <DrawnSculptBrushIcon kind={b.iconKind} size={42} className="shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-display font-black uppercase tracking-wide leading-tight">
                          {b.label}
                        </div>
                        <div
                          className={`text-[10px] font-extrabold leading-tight mt-0.5 ${
                            active ? 'text-[#254230]' : 'text-[#3C5C47] dark:text-[#9CB0A3]'
                          }`}
                        >
                          {b.subtitle}
                        </div>
                      </div>
                    </button>
                  </SkeuoHoverTip>
                );
              })}
            </div>

            {/* BRUSH TIP SHAPE (SMOOTH, DOME, PEAK, PLATEAU) */}
            <div className="pt-2 border-t-2 border-[#365B43]/50 space-y-2">
              <div className="flex items-center justify-between">
                <FieldLabel text="Brush Tip Shape" />
                <span className="text-[10px] font-bold text-[#3C5C47] dark:text-[#9CB0A3]">
                  Changes hill profile
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {tipShapes.map((f) => {
                  const active = store.terrainBrushFalloff === f.id;
                  return (
                    <SkeuoHoverTip
                      key={f.id}
                      title={f.tipTitle}
                      description={f.tipDesc}
                      placement="left"
                    >
                      <button
                        type="button"
                        onClick={() => store.setTerrainBrushFalloff(f.id)}
                        className={`w-full py-2 px-1 rounded-2xl border-[2.5px] flex flex-col items-center justify-center gap-1 transition-all ${
                          active
                            ? 'bg-[#F3C454] border-[#254230] text-[#171C18] shadow-[inset_0_1px_0_rgba(255,255,255,0.7)]'
                            : 'bg-[#E6F0E4] dark:bg-[#182C20] border-[#365B43] text-slate-800 dark:text-[#DCE8DF] hover:border-[#F3C454]'
                        }`}
                      >
                        <DrawnBrushTipShapeIcon shape={f.id} size={28} />
                        <span className="text-[11px] font-black leading-none">{f.label}</span>
                        <span
                          className={`text-[9px] font-bold leading-none ${
                            active ? 'text-[#254230]' : 'text-[#3C5C47] dark:text-[#9CB0A3]'
                          }`}
                        >
                          {f.caption}
                        </span>
                      </button>
                    </SkeuoHoverTip>
                  );
                })}
              </div>
            </div>

            {/* BRUSH SIZE & STRENGTH */}
            <div className="pt-2 border-t-2 border-[#365B43]/50 space-y-2">
              <label className="block space-y-0.5">
                <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                  <span>Brush Size</span>
                  <span className="tabular-nums text-[#3C5C47] dark:text-[#F3C454]">
                    {brushRadius.toFixed(0)}m
                  </span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={36}
                  step={0.5}
                  value={brushRadius}
                  onChange={(e) => setBrushRadius(Number(e.target.value))}
                  className="w-full accent-[#F3C454]"
                />
              </label>
              <label className="block space-y-0.5">
                <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                  <span>Sculpt Strength</span>
                  <span className="tabular-nums text-[#3C5C47] dark:text-[#F3C454]">
                    {Math.round(store.terrainBrushStrength * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.15}
                  max={1.5}
                  step={0.05}
                  value={store.terrainBrushStrength}
                  onChange={(e) => store.setTerrainBrushStrength(Number(e.target.value))}
                  className="w-full accent-[#F3C454]"
                />
              </label>
            </div>

            {/* KID-FRIENDLY WEATHER ALL MOUNTAINS (RAIN & ROCKFALL) BUTTON */}
            <div className="pt-2 border-t-2 border-[#365B43]/50">
              <SkeuoHoverTip
                title="Weather All Mountains (Pure Sculpt)"
                description="Simulates thousands of years of **RAIN** and **ROCKFALL** across every mountain at once — carving natural stream gullies down cliffs and piling talus slopes without altering your painted textures!"
                placement="left"
              >
                <button
                  type="button"
                  onClick={() => store.erodeAllMountains(0.95)}
                  className={`w-full p-2.5 rounded-2xl flex items-center gap-2.5 text-left ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
                >
                  <DrawnSculptBrushIcon kind="weatherAll" size={38} className="shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-display font-black uppercase tracking-wide leading-tight">
                      Weather All Mountains
                    </div>
                    <div className="text-[10px] font-bold text-emerald-100 leading-snug mt-0.5">
                      Carves natural rain gullies &amp; slopes on all peaks (pure geometry)!
                    </div>
                  </div>
                </button>
              </SkeuoHoverTip>
            </div>
          </div>
        ) : terrainModeTab === 'texture' ? (
          /* TAB 2: PAINT TEXTURE (MAGIC SELECT TEXTURE + 10 TEXTURE SWATCHES WITH TICK BOXES + BRUSH EDGE STYLE + ALTITUDE & TACTILE MATERIAL SLIDERS) */
          <div className="space-y-3">
            <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-3">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <FieldLabel text="10 Paint Textures" />
                  <span className="text-[10px] font-black uppercase text-[#D97706] dark:text-[#FFB366]">
                    Tick [✓] 1 Texture
                  </span>
                </div>
                <p className="text-[11px] font-bold text-[#3C5C47] dark:text-[#C8DCD0] leading-snug">
                  Select <strong className="text-[#EA580C] dark:text-[#FF8C24]">HIGHLIGHT TEXTURE</strong> in the altitude panel below to adjust.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {textureBrushes.map((t) => {
                  const active = activeTool === 'terrain' && brush === t.id;
                  const isTicked = Boolean(pal.tickedTextures[t.slotId]);
                  return (
                    <SkeuoHoverTip
                      key={t.id}
                      title={t.tipTitle}
                      description={t.tipDesc}
                      placement="left"
                    >
                      <div className="relative">
                        <button
                          type="button"
                          data-testid={`texture-brush-${t.id}`}
                          onClick={() => {
                            setTool('terrain');
                            setBrush(t.id);
                            selectSingleTickedTexture(t.slotId, true);
                          }}
                          className={`w-full p-2.5 pr-7 rounded-2xl border-[3px] flex items-center gap-2 text-left transition-all active:translate-y-[1px] ${
                            active
                              ? 'bg-[#F3C454] border-[#254230] text-[#171C18] shadow-[inset_0_2px_0_rgba(255,255,255,0.75),0_4px_0_rgba(10,20,14,0.45)]'
                              : isTicked
                              ? 'bg-[#E6F0E4] dark:bg-[#1E2E22] border-[#FF8C24] text-slate-900 dark:text-[#F7F3E9] shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_3px_0_rgba(10,20,14,0.35)]'
                              : 'bg-[#E6F0E4] dark:bg-[#182C20] border-[#365B43] text-slate-900 dark:text-[#F7F3E9] hover:border-[#F3C454] shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_3px_0_rgba(10,20,14,0.35)]'
                          }`}
                        >
                          <DrawnTextureBrushIcon texture={t.texKind} size={40} className="shrink-0" />
                          <div className="min-w-0">
                            <div className="text-xs font-display font-black uppercase tracking-wide leading-tight">
                              {t.label}
                            </div>
                            <div
                              className={`text-[10px] font-extrabold leading-tight mt-0.5 ${
                                active ? 'text-[#254230]' : 'text-[#3C5C47] dark:text-[#9CB0A3]'
                              }`}
                            >
                              {t.subtitle}
                            </div>
                          </div>
                        </button>

                        {/* Upper-Right Single-Select Tick Box */}
                        <button
                          type="button"
                          data-testid={`texture-tick-${t.slotId}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            selectSingleTickedTexture(t.slotId);
                          }}
                          title={`Tick ${t.label} (only 1 texture can be ticked at a time; paints without overwriting other textures)`}
                          aria-label={`Tick ${t.label}`}
                          className={`absolute top-1.5 right-1.5 w-5 h-5 rounded-md border-2 flex items-center justify-center text-[11px] font-black transition-all ${
                            isTicked
                              ? 'bg-[#FF8C24] border-[#2A1402] text-[#17110B] shadow-xs scale-105'
                              : 'bg-[#122117]/80 border-[#4A6B57] text-transparent hover:border-[#FF8C24]'
                          }`}
                        >
                          ✓
                        </button>
                      </div>
                    </SkeuoHoverTip>
                  );
                })}
              </div>

              {/* TEXTURE BRUSH SIZE, OPACITY & ORGANIC BRUSH EDGE STYLE (BEFORE ALTITUDE / DEPTH) */}
              <div className="pt-2 border-t-2 border-[#365B43]/50 space-y-2.5">
                <label className="block space-y-0.5">
                  <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                    <span>Paint Brush Size</span>
                    <span className="tabular-nums text-[#3C5C47] dark:text-[#F3C454]">
                      {brushRadius.toFixed(0)}m
                    </span>
                  </div>
                  <input
                    type="range"
                    min={2}
                    max={36}
                    step={0.5}
                    value={brushRadius}
                    onChange={(e) => setBrushRadius(Number(e.target.value))}
                    className="w-full accent-[#F3C454]"
                  />
                </label>
                <label className="block space-y-0.5">
                  <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                    <span>Paint Opacity / Strength</span>
                    <span className="tabular-nums text-[#3C5C47] dark:text-[#F3C454]">
                      {Math.round(store.terrainBrushStrength * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.15}
                    max={1.5}
                    step={0.05}
                    value={store.terrainBrushStrength}
                    onChange={(e) => store.setTerrainBrushStrength(Number(e.target.value))}
                    className="w-full accent-[#F3C454]"
                  />
                </label>

                {/* BRUSH EDGE TEXTURE & SHAPE (Right under Brush Size/Opacity, before Altitude/Depth) */}
                <div className="pt-2 border-t border-[#365B43]/40 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-black uppercase tracking-wide text-slate-800 dark:text-[#EFE9DB]">
                      Brush Outer Edge Texture
                    </span>
                    <span className="text-[10px] font-bold text-[#26734D] dark:text-[#86EFAC]">
                      Shapes stroke border
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {brushEdgeOptions.map((opt) => {
                      const activeEdge = pal.brushEdgeStyle === opt.id;
                      return (
                        <SkeuoHoverTip
                          key={opt.id}
                          title={`${opt.label} Brush Edge`}
                          description={opt.tip}
                          placement="left"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              patchTexturePalette(
                                `set brush edge style ${opt.id}`,
                                (cur) => ({ ...cur, brushEdgeStyle: opt.id }),
                                true
                              )
                            }
                            className={`w-full py-1.5 px-1.5 rounded-xl border-2 text-[10px] font-black uppercase tracking-wide transition-all ${
                              activeEdge
                                ? 'bg-[#F3C454] border-[#254230] text-[#171C18]'
                                : 'bg-[#E6F0E4] dark:bg-[#182C20] border-[#365B43] text-slate-800 dark:text-[#DCE8DF] hover:border-[#F3C454]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        </SkeuoHoverTip>
                      );
                    })}
                  </div>

                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                      <span>Edge Texture Noise (Smooth ↔ Tufted/Craggy)</span>
                      <span className="tabular-nums text-[#3C5C47] dark:text-[#F3C454]">
                        {Math.round(pal.brushEdgeNoise * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={pal.brushEdgeNoise}
                      onChange={(e) =>
                        patchTexturePalette('adjust brush edge noise', (cur) => ({
                          ...cur,
                          brushEdgeNoise: Number(e.target.value),
                        }))
                      }
                      className="w-full accent-[#2BB673]"
                    />
                  </label>

                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                      <span>Edge Feather / Spread</span>
                      <span className="tabular-nums text-[#3C5C47] dark:text-[#F3C454]">
                        {Math.round(pal.brushEdgeSpread * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={pal.brushEdgeSpread}
                      onChange={(e) =>
                        patchTexturePalette('adjust brush edge spread', (cur) => ({
                          ...cur,
                          brushEdgeSpread: Number(e.target.value),
                        }))
                      }
                      className="w-full accent-[#2BB673]"
                    />
                  </label>
                </div>
              </div>
            </div>

            {/* HIGHLIGHTED TEXTURE ALTITUDE & BLEND (ALL HIGHLIGHT CONTROLS + ALTITUDE/SMOOTHING SLIDERS) */}
            <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#FF8C24] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <FieldLabel text="Highlighted Texture Altitude & Blend" />
                <span className="px-2 py-0.5 rounded-lg bg-[#FF8C24]/20 border border-[#FF8C24]/60 text-[10px] font-black uppercase text-[#D97706] dark:text-[#FFB366] shrink-0">
                  {highlightedCellCount > 0 ? `${highlightedCellCount} Highlighted` : 'No Highlight'}
                </span>
              </div>

              <div className="space-y-2">
                <SkeuoHoverTip
                  title="Highlight Texture Brush"
                  description="1. Tick the **CHECKBOX** in the top-right corner of any texture above (like **SNOW**, **ROCKS**, or **GRASS**). 2. Pick **HIGHLIGHT TEXTURE** and brush over that area to highlight it in **SHADED ORANGE**. 3. Use the altitude and smoothing sliders below to adjust ONLY that highlighted area."
                  placement="left"
                >
                  <button
                    type="button"
                    data-testid="texture-brush-selectTexture"
                    onClick={() => {
                      setTool('terrain');
                      setBrush('selectTexture');
                    }}
                    className={`w-full p-2.5 rounded-2xl border-[3px] flex items-center gap-2.5 text-left transition-all active:translate-y-[1px] ${
                      activeTool === 'terrain' && brush === 'selectTexture'
                        ? 'bg-[#FF8C24] border-[#3B1D06] text-[#17110B] shadow-[inset_0_2px_0_rgba(255,255,255,0.75),0_4px_0_rgba(10,20,14,0.45)]'
                        : 'bg-[#2A1C11] border-[#FF8C24] text-[#FFF4E6] hover:bg-[#382516] shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_3px_0_rgba(10,20,14,0.4)]'
                    }`}
                  >
                    <DrawnTextureBrushIcon texture="selectTexture" size={40} className="shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-display font-black uppercase tracking-wide leading-tight">
                          HIGHLIGHT TEXTURE
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded-md text-[9px] font-black uppercase ${
                            activeTool === 'terrain' && brush === 'selectTexture'
                              ? 'bg-[#3B1D06] text-[#FFD099]'
                              : 'bg-[#FF8C24]/25 text-[#FFB366]'
                          }`}
                        >
                          Shaded Orange
                        </span>
                      </div>
                      <div
                        className={`text-[10px] font-extrabold leading-tight mt-0.5 ${
                          activeTool === 'terrain' && brush === 'selectTexture'
                            ? 'text-[#3B1D06]'
                            : 'text-[#F5CBA7]'
                        }`}
                      >
                        Brush over ticked texture ({Object.entries(pal.tickedTextures).filter(([, v]) => Boolean(v)).map(([k]) => k.toUpperCase()).join(', ') || activeSlot.toUpperCase()}) to highlight &amp; adjust
                      </div>
                    </div>
                  </button>
                </SkeuoHoverTip>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={handleSelectAllTickedOnLand}
                    className="py-1.5 px-2 rounded-xl border-2 border-[#FF8C24]/70 bg-[#2A1C11] hover:bg-[#3A2617] text-[#FFD099] text-[10px] font-black uppercase tracking-wide transition-colors"
                    title="Highlight every painted cell matching your ticked texture in shaded orange"
                  >
                    Highlight All Ticked
                  </button>
                  <button
                    type="button"
                    onClick={handleClearOrangeHighlight}
                    disabled={highlightedCellCount === 0}
                    className={`py-1.5 px-2 rounded-xl border-2 text-[10px] font-black uppercase tracking-wide transition-colors ${
                      highlightedCellCount > 0
                        ? 'border-[#FF8C24] bg-[#FF8C24] hover:bg-[#F97316] text-[#17110B]'
                        : 'border-[#365B43]/40 bg-[#E6F0E4]/40 dark:bg-[#182C20]/40 text-slate-400 dark:text-[#667A6E] cursor-not-allowed'
                    }`}
                    title="Clear the orange highlight overlay from the terrain"
                  >
                    Clear Orange{highlightedCellCount > 0 ? ` (${highlightedCellCount})` : ''}
                  </button>
                </div>
              </div>

              <p className="text-[11px] font-bold text-[#3C5C47] dark:text-[#E5C8A8] leading-snug">
                Raises, lowers, or smooths <strong className="text-slate-900 dark:text-white">ONLY</strong> the area highlighted in{' '}
                <strong className="text-[#EA580C] dark:text-[#FF8C24]">ORANGE</strong> and blends its edges into neighboring textures.
              </p>

              <label className="block space-y-0.5">
                <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                  <span>Highlighted Texture Altitude</span>
                  <span className="tabular-nums text-[#D97706] dark:text-[#FFB366]">
                    {pal.selectedElevationOffset > 0 ? '+' : ''}
                    {pal.selectedElevationOffset.toFixed(2)}m
                  </span>
                </div>
                <input
                  type="range"
                  min={-elevationLimit}
                  max={elevationLimit}
                  step={0.1}
                  value={Math.max(-elevationLimit, Math.min(elevationLimit, pal.selectedElevationOffset))}
                  onChange={(e) =>
                    handleElevationSliderChange({
                      selectedElevationOffset: Number(e.target.value),
                    })
                  }
                  onPointerUp={() =>
                    handleElevationSliderChange(
                      { selectedElevationOffset: pal.selectedElevationOffset },
                      true
                    )
                  }
                  className="w-full accent-[#FF8C24]"
                />
              </label>

              <label className="block space-y-0.5">
                <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                  <span>Texture Top Elevation</span>
                  <span className="tabular-nums text-[#D97706] dark:text-[#FFB366]">
                    {pal.selectedTopElevationOffset > 0 ? '+' : ''}
                    {pal.selectedTopElevationOffset.toFixed(2)}m
                  </span>
                </div>
                <input
                  type="range"
                  data-testid="texture-top-elevation-slider"
                  min={-elevationLimit}
                  max={elevationLimit}
                  step={0.1}
                  value={Math.max(-elevationLimit, Math.min(elevationLimit, pal.selectedTopElevationOffset))}
                  onChange={(e) =>
                    handleElevationSliderChange({
                      selectedTopElevationOffset: Number(e.target.value),
                    })
                  }
                  onPointerUp={() =>
                    handleElevationSliderChange(
                      { selectedTopElevationOffset: pal.selectedTopElevationOffset },
                      true
                    )
                  }
                  className="w-full accent-[#FF8C24]"
                />
              </label>

              <label className="block space-y-0.5">
                <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                  <span>Texture Bottom Elevation</span>
                  <span className="tabular-nums text-[#D97706] dark:text-[#FFB366]">
                    {pal.selectedBottomElevationOffset > 0 ? '+' : ''}
                    {pal.selectedBottomElevationOffset.toFixed(2)}m
                  </span>
                </div>
                <input
                  type="range"
                  data-testid="texture-bottom-elevation-slider"
                  min={-elevationLimit}
                  max={elevationLimit}
                  step={0.1}
                  value={Math.max(-elevationLimit, Math.min(elevationLimit, pal.selectedBottomElevationOffset))}
                  onChange={(e) =>
                    handleElevationSliderChange({
                      selectedBottomElevationOffset: Number(e.target.value),
                    })
                  }
                  onPointerUp={() =>
                    handleElevationSliderChange(
                      { selectedBottomElevationOffset: pal.selectedBottomElevationOffset },
                      true
                    )
                  }
                  className="w-full accent-[#FF8C24]"
                />
              </label>

              <label className="block space-y-0.5">
                <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                  <span>Shape Smoothing &amp; Edge Blend</span>
                  <span className="tabular-nums text-[#3C5C47] dark:text-[#F3C454]">
                    {pal.selectedEdgeBlend <= 0.04
                      ? 'Original Shape'
                      : pal.selectedEdgeBlend >= 0.76
                      ? 'Smooth Curves'
                      : `${Math.round(pal.selectedEdgeBlend * 100)}%`}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.04}
                  value={pal.selectedEdgeBlend}
                  onChange={(e) =>
                    handleElevationSliderChange({
                      selectedEdgeBlend: Number(e.target.value),
                    })
                  }
                  onPointerUp={() =>
                    handleElevationSliderChange(
                      { selectedEdgeBlend: pal.selectedEdgeBlend },
                      true
                    )
                  }
                  className="w-full accent-[#FF8C24]"
                />
                <span className="block text-[10px] font-semibold text-[#3C5C47] dark:text-[#9CB0A3]">
                  Rounds blocky edges into smooth organic curves and softly blends the border.
                </span>
              </label>

              <label className="block space-y-0.5">
                <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                  <span>Neighbor &amp; Environment Guard</span>
                  <span className="tabular-nums text-[#3C5C47] dark:text-[#86EFAC]">
                    {Math.round(pal.selectedEnvironmentGuard * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={pal.selectedEnvironmentGuard}
                  onChange={(e) =>
                    handleElevationSliderChange({
                      selectedEnvironmentGuard: Number(e.target.value),
                    })
                  }
                  onPointerUp={() =>
                    handleElevationSliderChange(
                      { selectedEnvironmentGuard: pal.selectedEnvironmentGuard },
                      true
                    )
                  }
                  className="w-full accent-[#2BB673]"
                />
                <span className="block text-[10px] font-semibold text-[#3C5C47] dark:text-[#9CB0A3]">
                  Protects competing neighbor textures, steep cliffs &amp; water edges from distortion.
                </span>
              </label>
            </div>

            {/* CONTEXTUAL UP-CLOSE TEXTURE STYLE & TACTILE FEEL SLIDERS */}
            <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <FieldLabel text={`${activeTextureEntry.label} Up-Close Style & Feel`} />
                <span className="text-[10px] font-black uppercase text-[#26734D] dark:text-[#F3C454]">
                  In-Game Detail
                </span>
              </div>

              {activeSlot === 'snow' && (
                <>
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                      <span>Snow Look (Flat Powder ↔ Melted Slush ↔ Icy)</span>
                      <span className="tabular-nums text-[#38BDF8]">
                        {pal.snow.finish < 0.33
                          ? 'Soft Powder'
                          : pal.snow.finish < 0.68
                          ? 'Melted Specular'
                          : 'Icy Glaze'}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.04}
                      value={pal.snow.finish}
                      onChange={(e) =>
                        patchTexturePalette('adjust snow finish', (cur) => ({
                          ...cur,
                          snow: { ...cur.snow, finish: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#38BDF8]"
                    />
                  </label>
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                      <span>Sun Sparkle &amp; Specular Glint</span>
                      <span className="tabular-nums text-[#38BDF8]">
                        {Math.round(pal.snow.sparkle * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.04}
                      value={pal.snow.sparkle}
                      onChange={(e) =>
                        patchTexturePalette('adjust snow sparkle', (cur) => ({
                          ...cur,
                          snow: { ...cur.snow, sparkle: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#38BDF8]"
                    />
                  </label>
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                      <span>Wind Drift Relief &amp; Bumps</span>
                      <span className="tabular-nums text-[#38BDF8]">
                        {Math.round(pal.snow.relief * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.04}
                      value={pal.snow.relief}
                      onChange={(e) =>
                        patchTexturePalette('adjust snow drift relief', (cur) => ({
                          ...cur,
                          snow: { ...cur.snow, relief: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#38BDF8]"
                    />
                  </label>
                </>
              )}

              {activeSlot === 'moss' && (
                <>
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                      <span>Moss Type (Smooth Clumps ↔ Stained Lichen ↔ Fuzzy)</span>
                      <span className="tabular-nums text-[#2BB673]">
                        {pal.moss.style < 0.34
                          ? 'Smooth Clumps'
                          : pal.moss.style < 0.68
                          ? 'Stained Lichen'
                          : 'Fuzzy Carpet'}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.04}
                      value={pal.moss.style}
                      onChange={(e) =>
                        patchTexturePalette('adjust moss style', (cur) => ({
                          ...cur,
                          moss: { ...cur.moss, style: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#2BB673]"
                    />
                  </label>
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                      <span>Clump Hue Range (Deep Emerald ↔ Golden Lichen)</span>
                      <span className="tabular-nums text-[#2BB673]">
                        {Math.round(pal.moss.hueShift * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.04}
                      value={pal.moss.hueShift}
                      onChange={(e) =>
                        patchTexturePalette('adjust moss hue shift', (cur) => ({
                          ...cur,
                          moss: { ...cur.moss, hueShift: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#2BB673]"
                    />
                  </label>
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                      <span>Clump Cushion Size &amp; Spread</span>
                      <span className="tabular-nums text-[#2BB673]">
                        {Math.round(pal.moss.clumpSpread * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.04}
                      value={pal.moss.clumpSpread}
                      onChange={(e) =>
                        patchTexturePalette('adjust moss clump spread', (cur) => ({
                          ...cur,
                          moss: { ...cur.moss, clumpSpread: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#2BB673]"
                    />
                  </label>
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                      <span>Fuzzy Micro-Bump</span>
                      <span className="tabular-nums text-[#2BB673]">
                        {Math.round(pal.moss.fuzziness * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.04}
                      value={pal.moss.fuzziness}
                      onChange={(e) =>
                        patchTexturePalette('adjust moss fuzziness', (cur) => ({
                          ...cur,
                          moss: { ...cur.moss, fuzziness: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#2BB673]"
                    />
                  </label>
                </>
              )}

              {activeSlot === 'rocks' && (
                <>
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                      <span>Rock Pattern (Craggy ↔ Smooth ↔ Stratified ↔ Cartoon)</span>
                      <span className="tabular-nums text-[#F3C454]">
                        {pal.rocks.style < 0.24
                          ? 'Craggy Alpine'
                          : pal.rocks.style < 0.52
                          ? 'Smooth Stone'
                          : pal.rocks.style < 0.78
                          ? 'Stratified Layers'
                          : 'Cartoon Pattern'}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.04}
                      value={pal.rocks.style}
                      onChange={(e) =>
                        patchTexturePalette('adjust rock style', (cur) => ({
                          ...cur,
                          rocks: { ...cur.rocks, style: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#F3C454]"
                    />
                  </label>
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                      <span>Surface Sheen (Matte Stone ↔ Reflective Wet)</span>
                      <span className="tabular-nums text-[#F3C454]">
                        {Math.round(pal.rocks.reflectivity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.04}
                      value={pal.rocks.reflectivity}
                      onChange={(e) =>
                        patchTexturePalette('adjust rock reflectivity', (cur) => ({
                          ...cur,
                          rocks: { ...cur.rocks, reflectivity: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#F3C454]"
                    />
                  </label>
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                      <span>3D Crag &amp; Crevice Relief</span>
                      <span className="tabular-nums text-[#F3C454]">
                        {Math.round(pal.rocks.relief * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.04}
                      value={pal.rocks.relief}
                      onChange={(e) =>
                        patchTexturePalette('adjust rock relief', (cur) => ({
                          ...cur,
                          rocks: { ...cur.rocks, relief: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#F3C454]"
                    />
                  </label>
                </>
              )}

              {activeSlot === 'cracks' && (
                <>
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                      <span>Crack Pattern (Hairline ↔ Deep Chipped ↔ Spreading)</span>
                      <span className="tabular-nums text-[#F3C454]">
                        {pal.cracks.pattern < 0.34
                          ? 'Hairline Fine'
                          : pal.cracks.pattern < 0.68
                          ? 'Deep Chipped'
                          : 'Wide Spreading'}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.04}
                      value={pal.cracks.pattern}
                      onChange={(e) =>
                        patchTexturePalette('adjust crack pattern', (cur) => ({
                          ...cur,
                          cracks: { ...cur.cracks, pattern: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#F3C454]"
                    />
                  </label>
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                      <span>Crevice Darkness &amp; Depth</span>
                      <span className="tabular-nums text-[#F3C454]">
                        {Math.round(pal.cracks.depthDarkness * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.04}
                      value={pal.cracks.depthDarkness}
                      onChange={(e) =>
                        patchTexturePalette('adjust crack darkness', (cur) => ({
                          ...cur,
                          cracks: { ...cur.cracks, depthDarkness: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#F3C454]"
                    />
                  </label>
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                      <span>Chipped Edge Width</span>
                      <span className="tabular-nums text-[#F3C454]">
                        {Math.round(pal.cracks.chipWidth * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.04}
                      value={pal.cracks.chipWidth}
                      onChange={(e) =>
                        patchTexturePalette('adjust crack chip width', (cur) => ({
                          ...cur,
                          cracks: { ...cur.cracks, chipWidth: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#F3C454]"
                    />
                  </label>
                </>
              )}

              {activeSlot === 'pebbles' && (
                <>
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                      <span>Pebble Shape (Crushed Gravel ↔ Smooth River Stones)</span>
                      <span className="tabular-nums text-[#F3C454]">
                        {pal.pebbles.smoothness < 0.4 ? 'Rough Gravel' : 'Smooth Stones'}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.04}
                      value={pal.pebbles.smoothness}
                      onChange={(e) =>
                        patchTexturePalette('adjust pebble smoothness', (cur) => ({
                          ...cur,
                          pebbles: { ...cur.pebbles, smoothness: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#F3C454]"
                    />
                  </label>
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                      <span>Size Mix (Random Mixed Sizes ↔ Uniform Size)</span>
                      <span className="tabular-nums text-[#F3C454]">
                        {pal.pebbles.sizeUniformity < 0.5 ? 'Mixed Sizes' : 'Uniform Size'}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.04}
                      value={pal.pebbles.sizeUniformity}
                      onChange={(e) =>
                        patchTexturePalette('adjust pebble size uniformity', (cur) => ({
                          ...cur,
                          pebbles: { ...cur.pebbles, sizeUniformity: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#F3C454]"
                    />
                  </label>
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                      <span>Stone Packing Density</span>
                      <span className="tabular-nums text-[#F3C454]">
                        {Math.round(pal.pebbles.density * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.04}
                      value={pal.pebbles.density}
                      onChange={(e) =>
                        patchTexturePalette('adjust pebble density', (cur) => ({
                          ...cur,
                          pebbles: { ...cur.pebbles, density: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#F3C454]"
                    />
                  </label>
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                      <span>Up-Close 3D Pebble Bump</span>
                      <span className="tabular-nums text-[#F3C454]">
                        {Math.round(pal.pebbles.bump * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.04}
                      value={pal.pebbles.bump}
                      onChange={(e) =>
                        patchTexturePalette('adjust pebble 3D bump', (cur) => ({
                          ...cur,
                          pebbles: { ...cur.pebbles, bump: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#F3C454]"
                    />
                  </label>
                </>
              )}

              {activeSlot === 'sand' && (
                <>
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                      <span>Sand Tone (Shell White ↔ Golden Beach ↔ Desert Ochre)</span>
                      <span className="tabular-nums text-[#F3C454]">
                        {pal.sand.warmthHue < 0.33
                          ? 'Shell White'
                          : pal.sand.warmthHue < 0.68
                          ? 'Golden Beach'
                          : 'Desert Ochre'}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.04}
                      value={pal.sand.warmthHue}
                      onChange={(e) =>
                        patchTexturePalette('adjust sand tone', (cur) => ({
                          ...cur,
                          sand: { ...cur.sand, warmthHue: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#F3C454]"
                    />
                  </label>
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                      <span>Wind Ripples &amp; Grain Relief</span>
                      <span className="tabular-nums text-[#F3C454]">
                        {Math.round(pal.sand.grainRipple * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.04}
                      value={pal.sand.grainRipple}
                      onChange={(e) =>
                        patchTexturePalette('adjust sand ripple', (cur) => ({
                          ...cur,
                          sand: { ...cur.sand, grainRipple: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#F3C454]"
                    />
                  </label>
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                      <span>Sparkle &amp; Wet Sheen</span>
                      <span className="tabular-nums text-[#F3C454]">
                        {Math.round(pal.sand.wetSheen * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.04}
                      value={pal.sand.wetSheen}
                      onChange={(e) =>
                        patchTexturePalette('adjust sand sheen', (cur) => ({
                          ...cur,
                          sand: { ...cur.sand, wetSheen: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#F3C454]"
                    />
                  </label>
                </>
              )}

              {activeSlot === 'soil' && (
                <>
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                      <span>Soil Tone (Dark Garden Loam ↔ Rich Peat ↔ Red Clay)</span>
                      <span className="tabular-nums text-[#F3C454]">
                        {pal.soil.earthTone < 0.34
                          ? 'Dark Farm Loam'
                          : pal.soil.earthTone < 0.68
                          ? 'Rich Peat'
                          : 'Red Clay Loam'}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.04}
                      value={pal.soil.earthTone}
                      onChange={(e) =>
                        patchTexturePalette('adjust soil tone', (cur) => ({
                          ...cur,
                          soil: { ...cur.soil, earthTone: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#F3C454]"
                    />
                  </label>
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                      <span>Tilled Field Clumps &amp; Furrows</span>
                      <span className="tabular-nums text-[#F3C454]">
                        {Math.round(pal.soil.clumpFurrow * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.04}
                      value={pal.soil.clumpFurrow}
                      onChange={(e) =>
                        patchTexturePalette('adjust soil clump furrow', (cur) => ({
                          ...cur,
                          soil: { ...cur.soil, clumpFurrow: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#F3C454]"
                    />
                  </label>
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                      <span>Up-Close Tactile Grit Bump</span>
                      <span className="tabular-nums text-[#F3C454]">
                        {Math.round(pal.soil.gritRelief * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.04}
                      value={pal.soil.gritRelief}
                      onChange={(e) =>
                        patchTexturePalette('adjust soil grit relief', (cur) => ({
                          ...cur,
                          soil: { ...cur.soil, gritRelief: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#F3C454]"
                    />
                  </label>
                </>
              )}

              {activeSlot === 'dirt' && (
                <>
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                      <span>Dirt Warmth (Golden Trail ↔ Rich Sienna ↔ Umber)</span>
                      <span className="tabular-nums text-[#F3C454]">
                        {pal.dirt.warmthTone < 0.34
                          ? 'Golden Trail'
                          : pal.dirt.warmthTone < 0.68
                          ? 'Rich Sienna'
                          : 'Deep Umber'}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.04}
                      value={pal.dirt.warmthTone}
                      onChange={(e) =>
                        patchTexturePalette('adjust dirt warmth tone', (cur) => ({
                          ...cur,
                          dirt: { ...cur.dirt, warmthTone: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#F3C454]"
                    />
                  </label>
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                      <span>Embedded Trail Grit &amp; Small Stones</span>
                      <span className="tabular-nums text-[#F3C454]">
                        {Math.round(pal.dirt.trailGrit * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.04}
                      value={pal.dirt.trailGrit}
                      onChange={(e) =>
                        patchTexturePalette('adjust dirt trail grit', (cur) => ({
                          ...cur,
                          dirt: { ...cur.dirt, trailGrit: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#F3C454]"
                    />
                  </label>
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                      <span>Up-Close Tactile Bump</span>
                      <span className="tabular-nums text-[#F3C454]">
                        {Math.round(pal.dirt.bumpRelief * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.04}
                      value={pal.dirt.bumpRelief}
                      onChange={(e) =>
                        patchTexturePalette('adjust dirt bump relief', (cur) => ({
                          ...cur,
                          dirt: { ...cur.dirt, bumpRelief: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#F3C454]"
                    />
                  </label>
                </>
              )}

              {activeSlot === 'grass' && (
                <>
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                      <span>Grass Hue (Lush Emerald ↔ Sunlit Meadow Gold)</span>
                      <span className="tabular-nums text-[#2BB673]">
                        {Math.round(pal.grass.hueVariation * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.04}
                      value={pal.grass.hueVariation}
                      onChange={(e) =>
                        patchTexturePalette('adjust grass hue variation', (cur) => ({
                          ...cur,
                          grass: { ...cur.grass, hueVariation: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#2BB673]"
                    />
                  </label>
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                      <span>Up-Close Blade &amp; Tuft Grain (Anti-Tile Detail)</span>
                      <span className="tabular-nums text-[#2BB673]">
                        {Math.round(pal.grass.bladeDetail * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.04}
                      value={pal.grass.bladeDetail}
                      onChange={(e) =>
                        patchTexturePalette('adjust grass blade detail', (cur) => ({
                          ...cur,
                          grass: { ...cur.grass, bladeDetail: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#2BB673]"
                    />
                  </label>
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                      <span>Sunlit Meadow Patch Dapple</span>
                      <span className="tabular-nums text-[#2BB673]">
                        {Math.round(pal.grass.patchDapple * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.04}
                      value={pal.grass.patchDapple}
                      onChange={(e) =>
                        patchTexturePalette('adjust grass patch dapple', (cur) => ({
                          ...cur,
                          grass: { ...cur.grass, patchDapple: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#2BB673]"
                    />
                  </label>
                  <div className="pt-1.5 border-t border-[#365B43]/40 space-y-1.5">
                    <label className="flex items-center justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB] cursor-pointer">
                      <span>3D Grass Overhang Lip on Dirt &amp; Banks</span>
                      <input
                        type="checkbox"
                        checked={grassCfg.underlayerOverhang !== false}
                        onChange={(e) => patchGrassEdge({ underlayerOverhang: e.target.checked }, true)}
                        className="accent-[#2BB673] w-4 h-4"
                      />
                    </label>
                    <label className="block space-y-0.5">
                      <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                        <span>Grass-to-Dirt Edge Lip Contrast</span>
                        <span className="tabular-nums text-[#2BB673]">
                          {Math.round((grassCfg.underlayerContrast ?? 0.92) * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.15}
                        max={1.5}
                        step={0.05}
                        value={grassCfg.underlayerContrast ?? 0.92}
                        onChange={(e) => patchGrassEdge({ underlayerContrast: Number(e.target.value) })}
                        className="w-full accent-[#2BB673]"
                      />
                    </label>
                  </div>
                </>
              )}

              {activeSlot === 'leaves' && (
                <>
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                      <span>Autumn Hue Mix (Golden Birch ↔ Amber Oak ↔ Russet)</span>
                      <span className="tabular-nums text-[#F3C454]">
                        {pal.leaves.autumnHueMix < 0.34
                          ? 'Golden Birch'
                          : pal.leaves.autumnHueMix < 0.68
                          ? 'Amber Oak'
                          : 'Crisp Russet'}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.04}
                      value={pal.leaves.autumnHueMix}
                      onChange={(e) =>
                        patchTexturePalette('adjust leaves autumn hue', (cur) => ({
                          ...cur,
                          leaves: { ...cur.leaves, autumnHueMix: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#F3C454]"
                    />
                  </label>
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                      <span>Leaf Scatter &amp; Crunch Relief</span>
                      <span className="tabular-nums text-[#F3C454]">
                        {Math.round(pal.leaves.crunchRelief * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.04}
                      value={pal.leaves.crunchRelief}
                      onChange={(e) =>
                        patchTexturePalette('adjust leaves crunch relief', (cur) => ({
                          ...cur,
                          leaves: { ...cur.leaves, crunchRelief: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#F3C454]"
                    />
                  </label>
                </>
              )}
            </div>
          </div>
        ) : (() => {
          const rockCfg = floraCfg.rocks;
          const rockBrushActive = activeTool === 'terrain' && brush === 'scatterRock';
          return (
            /* TAB 3: 3D ROCKS & BOULDERS SCATTER */
            <div className="space-y-3">
              <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <FieldLabel text="3D Rock Brush" />
                  <span className="text-[10px] font-black uppercase text-[#D99B26] dark:text-[#F3C454]">
                    Terrain Objects
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setTool('terrain');
                    setBrush('scatterRock');
                  }}
                  className={`w-full py-2.5 px-3 rounded-xl text-xs font-display font-black uppercase tracking-wide border-2 transition-all ${
                    rockBrushActive
                      ? EMBOSSED_TAB_YELLOW
                      : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-900 dark:text-[#EFE9DB] hover:border-[#F3C454]'
                  }`}
                >
                  {rockBrushActive ? 'Painting 3D Rocks (Active)' : 'Activate 3D Rock Brush'}
                </button>
                <label className="block space-y-0.5 pt-1">
                  <div className="flex justify-between text-[11px] font-semibold">
                    <span>Scatter Radius</span>
                    <span className="tabular-nums">{brushRadius.toFixed(0)}m</span>
                  </div>
                  <input
                    type="range"
                    min={2}
                    max={24}
                    step={0.5}
                    value={brushRadius}
                    onChange={(e) => setBrushRadius(Number(e.target.value))}
                    className="w-full accent-[#2BB673]"
                  />
                </label>
              </div>

              <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <FieldLabel text="Rock Tiers to Paint" />
                  <span className="text-[10px] font-bold text-[#3C5C47] dark:text-[#9CB0A3]">
                    Tick any mix
                  </span>
                </div>

                <div className="space-y-1.5">
                  {ROCK_CLASS_META.map((tier) => {
                    const enabled = rockCfg.enabledTiers[tier.id];
                    return (
                      <label
                        key={tier.id}
                        className={`flex items-start gap-2 p-2 rounded-xl border-2 cursor-pointer transition-colors ${
                          enabled
                            ? 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#2BB673]'
                            : 'bg-[#E6F0E4]/50 dark:bg-[#1B2F23]/40 border-[#365B43]/60 opacity-70'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={enabled}
                          onChange={(e) =>
                            patchFloraSettings((cur) => ({
                              ...cur,
                              rocks: {
                                ...cur.rocks,
                                enabledTiers: {
                                  ...cur.rocks.enabledTiers,
                                  [tier.id]: e.target.checked,
                                },
                              },
                            }))
                          }
                          className="mt-0.5 w-3.5 h-3.5 accent-[#2BB673] shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-extrabold leading-tight">{tier.label}</span>
                            <span className="text-[10px] font-bold text-[#1D8A52] dark:text-[#6EE7B7] shrink-0">
                              {tier.interactionLabel}
                            </span>
                          </div>
                          <p className="text-[10px] text-[#3C5C47] dark:text-[#9CB0A3] leading-snug mt-0.5">
                            {tier.description}
                          </p>
                        </div>
                      </label>
                    );
                  })}
                </div>

                {ROCK_CLASS_META.some((t) => rockCfg.enabledTiers[t.id]) && (
                  <div className="space-y-2 pt-2 border-t border-[#365B43]/60">
                    <FieldLabel text="Size Range (Selected Tiers)" />
                    {ROCK_CLASS_META.filter((t) => rockCfg.enabledTiers[t.id]).map((tier) => {
                      const range = rockCfg.tierScales[tier.id];
                      return (
                        <div
                          key={tier.id}
                          className="p-2 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] space-y-1.5"
                        >
                          <div className="flex items-center justify-between text-[11px] font-bold">
                            <span>{tier.label}</span>
                            <span className="tabular-nums text-[#1D8A52] dark:text-[#F3C454]">
                              {range.minSize.toFixed(2)} – {range.maxSize.toFixed(2)}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <label className="block text-[10px] font-semibold text-[#3C5C47] dark:text-[#9CB0A3]">
                              <span>Min</span>
                              <input
                                type="range"
                                min={tier.sliderMin}
                                max={tier.sliderMax}
                                step={tier.sliderStep}
                                value={range.minSize}
                                onChange={(e) => {
                                  const nextMin = Number(e.target.value);
                                  patchFloraSettings((cur) => ({
                                    ...cur,
                                    rocks: {
                                      ...cur.rocks,
                                      tierScales: {
                                        ...cur.rocks.tierScales,
                                        [tier.id]: {
                                          minSize: nextMin,
                                          maxSize: Math.max(nextMin, cur.rocks.tierScales[tier.id].maxSize),
                                        },
                                      },
                                    },
                                  }));
                                }}
                                className="w-full accent-[#2BB673]"
                              />
                            </label>
                            <label className="block text-[10px] font-semibold text-[#3C5C47] dark:text-[#9CB0A3]">
                              <span>Max</span>
                              <input
                                type="range"
                                min={tier.sliderMin}
                                max={tier.sliderMax}
                                step={tier.sliderStep}
                                value={range.maxSize}
                                onChange={(e) => {
                                  const nextMax = Number(e.target.value);
                                  patchFloraSettings((cur) => ({
                                    ...cur,
                                    rocks: {
                                      ...cur.rocks,
                                      tierScales: {
                                        ...cur.rocks.tierScales,
                                        [tier.id]: {
                                          minSize: Math.min(cur.rocks.tierScales[tier.id].minSize, nextMax),
                                          maxSize: nextMax,
                                        },
                                      },
                                    },
                                  }));
                                }}
                                className="w-full accent-[#2BB673]"
                              />
                            </label>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="space-y-2.5 pt-2 border-t border-[#365B43]/60">
                  <FieldLabel text="Color, Pattern & Shape" />
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { id: 'single', label: 'Single Color' },
                        { id: 'gradient', label: '2-Color Gradient' },
                      ] as const
                    ).map((mode) => (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() =>
                          patchFloraSettings((cur) => ({
                            ...cur,
                            rocks: { ...cur.rocks, colorMode: mode.id },
                          }))
                        }
                        className={`py-1.5 px-2 rounded-xl text-[11px] font-bold border whitespace-nowrap ${
                          rockCfg.colorMode === mode.id
                            ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                            : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-900 dark:text-[#EFE9DB]'
                        }`}
                      >
                        {mode.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-2">
                    <label className="flex-1 flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-[11px] font-bold">
                      <span>Color A</span>
                      <input
                        type="color"
                        value={rockCfg.primaryColor}
                        onChange={(e) =>
                          patchFloraSettings((cur) => ({
                            ...cur,
                            rocks: { ...cur.rocks, primaryColor: e.target.value },
                          }))
                        }
                        className="w-6 h-5 rounded border-0 bg-transparent cursor-pointer"
                      />
                    </label>
                    {rockCfg.colorMode === 'gradient' && (
                      <label className="flex-1 flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-[11px] font-bold">
                        <span>Color B</span>
                        <input
                          type="color"
                          value={rockCfg.secondaryColor}
                          onChange={(e) =>
                            patchFloraSettings((cur) => ({
                              ...cur,
                              rocks: { ...cur.rocks, secondaryColor: e.target.value },
                            }))
                          }
                          className="w-6 h-5 rounded border-0 bg-transparent cursor-pointer"
                        />
                      </label>
                    )}
                  </div>

                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-semibold">
                      <span>Color Variation</span>
                      <span className="tabular-nums">{Math.round(rockCfg.colorVariation * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={rockCfg.colorVariation}
                      onChange={(e) =>
                        patchFloraSettings((cur) => ({
                          ...cur,
                          rocks: { ...cur.rocks, colorVariation: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#2BB673]"
                    />
                  </label>

                  <div className="space-y-1">
                    <span className="text-[11px] font-semibold">Rock Pattern</span>
                    <select
                      value={rockCfg.pattern}
                      onChange={(e) =>
                        patchFloraSettings((cur) => ({
                          ...cur,
                          rocks: { ...cur.rocks, pattern: e.target.value as RockPatternKind },
                        }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] text-slate-900 dark:text-[#EFE9DB] text-xs font-bold focus:outline-none focus:border-[#F3C454]"
                    >
                      {ROCK_PATTERN_OPTIONS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-semibold">
                      <span>Pattern Noise</span>
                      <span className="tabular-nums">{Math.round(rockCfg.patternNoise * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={rockCfg.patternNoise}
                      onChange={(e) =>
                        patchFloraSettings((cur) => ({
                          ...cur,
                          rocks: { ...cur.rocks, patternNoise: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#2BB673]"
                    />
                  </label>

                  <div className="space-y-1">
                    <span className="text-[11px] font-semibold">Shape Style</span>
                    <select
                      value={rockCfg.shape}
                      onChange={(e) =>
                        patchFloraSettings((cur) => ({
                          ...cur,
                          rocks: { ...cur.rocks, shape: e.target.value as RockShapeKind },
                        }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] text-slate-900 dark:text-[#EFE9DB] text-xs font-bold focus:outline-none focus:border-[#F3C454]"
                    >
                      {ROCK_SHAPE_OPTIONS.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-semibold">
                      <span>Shape Irregularity</span>
                      <span className="tabular-nums">{Math.round(rockCfg.shapeVariation * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={rockCfg.shapeVariation}
                      onChange={(e) =>
                        patchFloraSettings((cur) => ({
                          ...cur,
                          rocks: { ...cur.rocks, shapeVariation: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#20B46A]"
                    />
                  </label>
                </div>
              </div>
            </div>
          );
        })()}
      </aside>
    );
  }

  // --- DOMAIN: WATER & ECOSYSTEM MAKER (SWAMPS, CREEKS, STREAMS, RIVERS, PONDS, LAKES & OCEAN REEFS) ---
  if (domain === 'water') {
    const waterBodies = terrain.waterBodies ?? createDefaultWaterBodies();
    const selectedWb =
      waterBodies.find((wb) => wb.id === store.selectedWaterBodyId) ?? waterBodies[0] ?? null;
    const paintedStrokes = terrain.paintedWaterStrokes ?? [];
    const highlightedStrokeCount = paintedStrokes.filter((s) => s.highlighted).length;
    const highlightedBodyCount = waterBodies.filter((wb) => wb.highlighted).length;
    const highlightedWaterCellCount = (terrain.selectedWaterMask ?? []).reduce(
      (acc, v) => (v > 0.1 ? acc + 1 : acc),
      0
    );
    const hasWaterHighlight =
      highlightedStrokeCount > 0 || highlightedBodyCount > 0 || highlightedWaterCellCount > 0;
    const firstHighlightedStroke = paintedStrokes.find((s) => s.highlighted);
    const baseWmc: WaterMakerConfig = {
      ...createDefaultWaterMakerConfig(),
      ...(terrain.waterMakerConfig ?? {}),
    };
    const wmc: WaterMakerConfig = firstHighlightedStroke
      ? resolveStrokeWaterConfig(firstHighlightedStroke, baseWmc)
      : baseWmc;
    const ecoProps = resolveWaterEcosystemProps(wmc);
    const paintedWaterCount = paintedStrokes.length;

    const WATER_REBUILD_KEYS: Array<keyof WaterMakerConfig> = [
      'presetId',
      'defaultWidth',
      'depth',
      'lockDepth',
      'waterLevelOffset',
      'bankSlope',
      'bankBench',
      'bedRoughness',
      'edgeRoughness',
      'topRimSoil',
      'bankSoil',
      'bedSoil',
      'topRimAltitude',
      'bankTransitionAltitude',
      'layerContrast',
      'grassOverhangEnabled',
      'surfaceStyle',
      'swampMist',
    ];

    const patchWaterMaker = (
      label: string,
      patch: Partial<WaterMakerConfig>,
      recordUndo = false
    ) => {
      store.updateLevel(
        label,
        (lvl) => {
          const base = lvl.terrain ?? createInitialTerrain();
          const curCfg: WaterMakerConfig = {
            ...createDefaultWaterMakerConfig(),
            ...(base.waterMakerConfig ?? {}),
          };
          const nextCfg: WaterMakerConfig = { ...curCfg, ...patch };
          const curStrokes = base.paintedWaterStrokes ?? [];
          const curBodies = base.waterBodies ?? [];
          const hasHighlightedStrokes = curStrokes.some((s) => s.highlighted);
          const hasHighlightedBodies = curBodies.some((wb) => wb.highlighted);
          const hasHighlightedMask = (base.selectedWaterMask ?? []).some((v) => v > 0.1);
          const isScopedToHighlight =
            hasHighlightedStrokes || hasHighlightedBodies || hasHighlightedMask;

          const hasLiveVisualPatch =
            'waterColor' in patch ||
            'deepColor' in patch ||
            'clarity' in patch ||
            'murkiness' in patch ||
            'opacity' in patch ||
            'foamAmount' in patch ||
            'waveSpeed' in patch ||
            'windRipple' in patch ||
            'flowSpeed' in patch ||
            'swampMist' in patch ||
            'waterLevelOffset' in patch ||
            'depth' in patch ||
            'bankSlope' in patch ||
            'ecosystemProps' in patch;

          // Ensure every painted water stroke has its own independent config snapshot locked in.
          // When an orange highlight is active, apply `patch` ONLY to highlighted strokes!
          const nextStrokes = curStrokes.map((st) => {
            const lockedCfg = resolveStrokeWaterConfig(st, curCfg);
            if (isScopedToHighlight && st.highlighted) {
              return {
                ...st,
                config: {
                  ...lockedCfg,
                  ...patch,
                },
              };
            }
            return st.config ? st : { ...st, config: lockedCfg };
          });

          const shouldRebuildPainted =
            isScopedToHighlight &&
            hasHighlightedStrokes &&
            (WATER_REBUILD_KEYS.some((k) => k in patch) || 'ecosystemProps' in patch);

          // When highlighted in orange, update ONLY highlighted water bodies; when unhighlighted,
          // keep already-placed water bodies untouched and configure the brush for the next stroke.
          const nextBodies =
            isScopedToHighlight && hasLiveVisualPatch && curBodies.length > 0
              ? curBodies.map((wb) => {
                  if (!wb.highlighted) return wb;
                  const targetCfg: WaterMakerConfig = {
                    ...curCfg,
                    ...patch,
                  };
                  return {
                    ...wb,
                    ...('waterColor' in patch ? { waterColor: targetCfg.waterColor } : {}),
                    ...('deepColor' in patch ? { deepMurkColor: targetCfg.deepColor } : {}),
                    ...('clarity' in patch ? { clarity: targetCfg.clarity } : {}),
                    ...('murkiness' in patch ? { murkiness: targetCfg.murkiness } : {}),
                    ...('opacity' in patch ? { opacity: targetCfg.opacity } : {}),
                    ...('foamAmount' in patch ? { foamAmount: targetCfg.foamAmount } : {}),
                    ...('waveSpeed' in patch ? { waveSpeed: targetCfg.waveSpeed } : {}),
                    ...('windRipple' in patch ? { windRipple: targetCfg.windRipple } : {}),
                    ...('flowSpeed' in patch ? { flowSpeed: targetCfg.flowSpeed } : {}),
                    ...('swampMist' in patch ? { swampMist: targetCfg.swampMist } : {}),
                    ...('waterLevelOffset' in patch
                      ? { waterLevelOffset: targetCfg.waterLevelOffset }
                      : {}),
                    ...('depth' in patch ? { depth: targetCfg.depth } : {}),
                    ...('bankSlope' in patch ? { bankSlope: targetCfg.bankSlope } : {}),
                    ...('ecosystemProps' in patch
                      ? { ecosystemProps: resolveWaterEcosystemProps(targetCfg).map((p) => ({ ...p })) }
                      : {}),
                  };
                })
              : curBodies;

          const curDirt = base.dirtAndRoadConfig ?? createDefaultDirtAndRoadConfig();
          const nextDirt =
            'bankTintColor' in patch || 'bedTintColor' in patch
              ? {
                  ...curDirt,
                  ...(patch.bankTintColor ? { shoreEarthColor: patch.bankTintColor } : {}),
                  ...(patch.bedTintColor ? { pebbleColor: patch.bedTintColor } : {}),
                }
              : curDirt;

          const curGrass = resolveGrassConfig(lvl.grass);
          const nextGrass =
            'grassOverhangEnabled' in patch || 'layerContrast' in patch
              ? {
                  ...curGrass,
                  ...('grassOverhangEnabled' in patch
                    ? { underlayerOverhang: Boolean(nextCfg.grassOverhangEnabled) }
                    : {}),
                  ...('layerContrast' in patch
                    ? { underlayerContrast: nextCfg.layerContrast }
                    : {}),
                }
              : lvl.grass;

          let nextTerrain: TerrainData = {
            ...base,
            // When no highlight is active, update waterMakerConfig for the next brush stroke;
            // when a highlight is active, also keep waterMakerConfig synced with the active adjustment.
            waterMakerConfig: nextCfg,
            paintedWaterStrokes: nextStrokes,
            waterBodies: nextBodies,
            dirtAndRoadConfig: nextDirt,
          };

          if (shouldRebuildPainted) {
            nextTerrain = rebuildPaintedWaterOnTerrain(nextTerrain);
          } else {
            nextTerrain = {
              ...nextTerrain,
              revision: (base.revision ?? 0) + 1,
            };
          }

          return {
            ...lvl,
            ...(nextGrass ? { grass: nextGrass } : {}),
            terrain: nextTerrain,
          };
        },
        recordUndo
      );
    };

    const handleSelectAllWater = () => {
      store.updateLevel(
        'highlight all water in orange',
        (lvl) => ({
          ...lvl,
          terrain: selectAllWaterCells(lvl.terrain ?? createInitialTerrain()),
        }),
        true
      );
    };

    const handleClearWaterHighlight = () => {
      store.updateLevel(
        'clear orange water highlight',
        (lvl) => ({
          ...lvl,
          terrain: clearSelectedWaterMask(lvl.terrain ?? createInitialTerrain()),
        }),
        true
      );
    };

    const updateEcoProp = (
      kind: WaterEcosystemPropKind,
      propPatch: { enabled?: boolean; density?: number },
      recordUndo = false
    ) => {
      const nextProps = ecoProps.map((slot) =>
        slot.kind === kind ? { ...slot, ...propPatch } : slot
      );
      patchWaterMaker(`update ${kind}`, { ecosystemProps: nextProps }, recordUndo);
    };

    const handleClearAllWater = () => {
      store.updateLevel(
        'clear painted water',
        (lvl) => {
          const base = lvl.terrain ?? createInitialTerrain();
          return {
            ...lvl,
            terrain: clearAllPaintedWater(base),
          };
        },
        true
      );
    };

    const addNewWater = (kind: 'lake' | 'river') => {
      const cx = Math.round((Math.random() - 0.5) * 55);
      const cz = Math.round((Math.random() - 0.5) * 55);
      store.addWaterBody(kind, [cx, cz]);
    };

    const handleAutoLayerBanksAndBed = () => {
      store.updateLevel(
        'auto-layer water banks and bed',
        (lvl) => {
          const base = lvl.terrain ?? createInitialTerrain();
          const size = base.size;
          const width = size + 1;
          const heights = base.heights;
          const nextLayers = [...base.layers];
          const wLevel = IslandTerrain.waterLevel + Math.max(0, wmc.waterLevelOffset ?? 0.04);
          const rimLayer = waterSoilTypeToLayerIndex(wmc.topRimSoil);
          const bankLayer = waterSoilTypeToLayerIndex(wmc.bankSoil);
          const bedLayer = waterSoilTypeToLayerIndex(wmc.bedSoil);

          const isRiverOrBank = new Uint8Array(width * width);
          for (let r = 0; r < width; r++) {
            for (let c = 0; c < width; c++) {
              const idx = r * width + c;
              const rel = heights[idx] - wLevel;
              if (rel <= wmc.bankTransitionAltitude) {
                nextLayers[idx] = bedLayer;
                isRiverOrBank[idx] = 2;
              } else if (rel < wmc.topRimAltitude) {
                let nearSubmerged = false;
                for (let dr = -2; dr <= 2 && !nearSubmerged; dr++) {
                  for (let dcOff = -2; dcOff <= 2; dcOff++) {
                    const nr = r + dr;
                    const nc = c + dcOff;
                    if (nr >= 0 && nr < width && nc >= 0 && nc < width) {
                      if (heights[nr * width + nc] <= wLevel - 0.12) {
                        nearSubmerged = true;
                        break;
                      }
                    }
                  }
                }
                if (nearSubmerged) {
                  nextLayers[idx] = bankLayer;
                  isRiverOrBank[idx] = 1;
                }
              }
            }
          }

          for (let r = 1; r < width - 1; r++) {
            for (let c = 1; c < width - 1; c++) {
              const idx = r * width + c;
              if (isRiverOrBank[idx] !== 0 || heights[idx] < wLevel + 0.05) continue;
              let touchesBank = false;
              for (let dr = -1; dr <= 1 && !touchesBank; dr++) {
                for (let dcOff = -1; dcOff <= 1; dcOff++) {
                  if (isRiverOrBank[(r + dr) * width + (c + dcOff)] === 1) {
                    touchesBank = true;
                    break;
                  }
                }
              }
              if (touchesBank) {
                nextLayers[idx] = rimLayer;
              }
            }
          }

          const curGrass = resolveGrassConfig(lvl.grass);
          return {
            ...lvl,
            grass: {
              ...curGrass,
              enabled: true,
              quality: curGrass.quality === 'off' ? 'lush' : curGrass.quality,
              underlayerOverhang: wmc.grassOverhangEnabled,
              underlayerContrast: wmc.layerContrast,
            },
            terrain: {
              ...base,
              layers: nextLayers,
              revision: (base.revision ?? 0) + 1,
            },
          };
        },
        true
      );
    };

    const propGroups: Array<{
      id: 'surfaceAir' | 'bankShallow' | 'bedWater' | 'oceanCoastal';
      title: string;
      accent: string;
    }> = [
      { id: 'surfaceAir', title: 'Surface & Air', accent: 'text-sky-500 dark:text-sky-300' },
      { id: 'bankShallow', title: 'Banks & Shallows', accent: 'text-emerald-600 dark:text-emerald-300' },
      { id: 'bedWater', title: 'Submerged Bed & Fish', accent: 'text-cyan-600 dark:text-cyan-300' },
      { id: 'oceanCoastal', title: 'Ocean & Coastal Reef Life', accent: 'text-teal-600 dark:text-teal-300' },
    ];

    const liveWidth = wmc.defaultWidth ?? 5.5;
    const lockDepthOn = wmc.lockDepth !== false;

    return (
      <aside
        onPointerDownCapture={(e) => publishGuidanceFromControlEvent(e, controlHintBadge)}
        onFocusCapture={(e) => publishGuidanceFromControlEvent(e, controlHintBadge)}
        className={asideScrollClass}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Waves size={16} className="text-[#38BDF8] shrink-0" />
            <h2 className="text-sm font-extrabold truncate">Water &amp; Ecosystem Maker</h2>
          </div>
          {paintedWaterCount > 0 && (
            <button
              type="button"
              onClick={handleClearAllWater}
              className="flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-600 dark:text-rose-400 text-[10px] font-bold transition shrink-0"
              title="Erase all painted water and restore underlying ground"
            >
              <Trash2 size={11} /> Clear Water
            </button>
          )}
        </div>

        {/* Paint & Erase Water Action Bar */}
        <div className="space-y-1.5">
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => {
                setTool('terrain');
                setBrush('carveRiver');
              }}
              className={`py-2 px-1.5 rounded-xl text-[10px] font-extrabold border flex items-center justify-center gap-1 transition ${
                activeTool === 'terrain' && brush === 'carveRiver'
                  ? 'bg-[#0EA5E9] border-[#0EA5E9] text-white shadow-sm'
                  : 'bg-slate-100 dark:bg-[#1F2430] border-transparent hover:border-[#0EA5E9]/50'
              }`}
            >
              <Paintbrush size={12} /> River
            </button>
            <button
              type="button"
              onClick={() => {
                setTool('terrain');
                setBrush('paintWaterLake');
              }}
              className={`py-2 px-1.5 rounded-xl text-[10px] font-extrabold border flex items-center justify-center gap-1 transition ${
                activeTool === 'terrain' && brush === 'paintWaterLake'
                  ? 'bg-[#0284C7] border-[#0284C7] text-white shadow-sm'
                  : 'bg-slate-100 dark:bg-[#1F2430] border-transparent hover:border-[#0284C7]/50'
              }`}
            >
              <Waves size={12} /> Lake / Pond
            </button>
            <button
              type="button"
              onClick={() => {
                setTool('terrain');
                setBrush('eraseWater');
              }}
              className={`py-2 px-1.5 rounded-xl text-[10px] font-extrabold border flex items-center justify-center gap-1 transition ${
                activeTool === 'terrain' && brush === 'eraseWater'
                  ? 'bg-rose-600 border-rose-600 text-white shadow-sm'
                  : 'bg-slate-100 dark:bg-[#1F2430] border-transparent hover:border-rose-500/50'
              }`}
            >
              <Eraser size={12} /> Erase
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1">
            <button
              type="button"
              onClick={() => addNewWater('river')}
              className="py-1 rounded-lg text-[10px] font-bold bg-slate-100 dark:bg-[#1F2430] text-slate-600 dark:text-slate-300 hover:text-sky-400 transition"
            >
              + Quick River
            </button>
            <button
              type="button"
              onClick={() => addNewWater('lake')}
              className="py-1 rounded-lg text-[10px] font-bold bg-slate-100 dark:bg-[#1F2430] text-slate-600 dark:text-slate-300 hover:text-sky-400 transition"
            >
              + Quick Lake
            </button>
            <button
              type="button"
              data-testid="auto-layer-river-btn"
              onClick={handleAutoLayerBanksAndBed}
              className="py-1 rounded-lg text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25 transition"
              title="Apply current Rim, Bank, and Bed soil tiers to all carved shorelines"
            >
              Auto-Layer
            </button>
          </div>
        </div>

        {/* ORANGE HIGHLIGHT SELECTION FOR WATER AREAS */}
        <div className="p-2.5 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#FF8C24] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <FieldLabel text="Highlight Water to Edit" />
            <span className="px-2 py-0.5 rounded-lg bg-[#FF8C24]/20 border border-[#FF8C24]/60 text-[10px] font-black uppercase text-[#D97706] dark:text-[#FFB366] shrink-0">
              {hasWaterHighlight
                ? `${Math.max(highlightedStrokeCount + highlightedBodyCount, 1)} Highlighted`
                : 'Next Stroke Mode'}
            </span>
          </div>

          <button
            type="button"
            data-testid="water-brush-selectWater"
            onClick={() => {
              setTool('terrain');
              setBrush('selectWater');
            }}
            className={`w-full p-2 rounded-2xl border-[3px] flex items-center gap-2.5 text-left transition-all active:translate-y-[1px] ${
              activeTool === 'terrain' && brush === 'selectWater'
                ? 'bg-[#FF8C24] border-[#3B1D06] text-[#17110B] shadow-[inset_0_2px_0_rgba(255,255,255,0.75),0_4px_0_rgba(10,20,14,0.45)]'
                : 'bg-[#2A1C11] border-[#FF8C24] text-[#FFF4E6] hover:bg-[#382516] shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_3px_0_rgba(10,20,14,0.4)]'
            }`}
          >
            <DrawnTextureBrushIcon texture="selectTexture" size={36} className="shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-display font-black uppercase tracking-wide leading-tight">
                  HIGHLIGHT WATER
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[9px] font-black uppercase ${
                    activeTool === 'terrain' && brush === 'selectWater'
                      ? 'bg-[#3B1D06] text-[#FFD099]'
                      : 'bg-[#FF8C24]/25 text-[#FFB366]'
                  }`}
                >
                  Shaded Orange
                </span>
              </div>
              <div
                className={`text-[10px] font-extrabold leading-tight mt-0.5 ${
                  activeTool === 'terrain' && brush === 'selectWater'
                    ? 'text-[#3B1D06]'
                    : 'text-[#F5CBA7]'
                }`}
              >
                Brush over any creek, river, pond, or swamp to highlight in orange &amp; tweak ONLY that area
              </div>
            </div>
          </button>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={handleSelectAllWater}
              className="py-1.5 px-2 rounded-xl border-2 border-[#FF8C24]/70 bg-[#2A1C11] hover:bg-[#3A2617] text-[#FFD099] text-[10px] font-black uppercase tracking-wide transition-colors"
              title="Highlight all painted water bodies in shaded orange"
            >
              Highlight All Water
            </button>
            <button
              type="button"
              onClick={handleClearWaterHighlight}
              disabled={!hasWaterHighlight}
              className={`py-1.5 px-2 rounded-xl border-2 text-[10px] font-black uppercase tracking-wide transition-colors ${
                hasWaterHighlight
                  ? 'border-[#FF8C24] bg-[#FF8C24] hover:bg-[#F97316] text-[#17110B]'
                  : 'border-[#365B43]/40 bg-[#E6F0E4]/40 dark:bg-[#182C20]/40 text-slate-400 dark:text-[#667A6E] cursor-not-allowed'
              }`}
              title="Clear the orange water highlight so sliders only configure your next water stroke"
            >
              Clear Orange
            </button>
          </div>

          <p className="text-[10px] font-bold text-[#3C5C47] dark:text-[#E5C8A8] leading-snug">
            {hasWaterHighlight ? (
              <>
                Tweaking sliders or presets below updates <strong className="text-slate-900 dark:text-white">ONLY</strong> the water highlighted in{' '}
                <strong className="text-[#EA580C] dark:text-[#FF8C24]">ORANGE</strong>.
              </>
            ) : (
              <>
                No water highlighted — changing presets or sliders configures your <strong className="text-slate-900 dark:text-white">NEXT</strong> painted water without changing existing water.
              </>
            )}
          </p>
        </div>

        {/* 1. START ECOSYSTEM (PRESETS OR SCRATCH) */}
        <div className="p-3 rounded-2xl bg-slate-100 dark:bg-[#1F2430] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <FieldLabel text="1. Ecosystem (Presets or Scratch)" />
            <button
              type="button"
              onClick={() => {
                patchWaterMaker('start water from scratch', SCRATCH_WATER_CONFIG, true);
                if (!hasWaterHighlight) {
                  setTool('terrain');
                  setBrush('paintWaterLake');
                }
              }}
              className={`flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-extrabold transition shrink-0 ${
                wmc.presetId === 'scratch'
                  ? 'bg-sky-500/20 border-sky-400 text-sky-600 dark:text-sky-300'
                  : 'bg-white dark:bg-[#171A23] border-slate-300/70 dark:border-white/15 hover:border-sky-400'
              }`}
              title="Clear props to a clean neutral water body so you can build your own ecosystem from scratch"
            >
              <RotateCcw size={10} /> Start from Scratch
            </button>
          </div>
          <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
            {hasWaterHighlight
              ? 'Presets and controls below update ONLY your orange-highlighted water area live.'
              : 'Pick an ecosystem or Start from Scratch for your next water stroke — existing unhighlighted water stays untouched.'}
          </p>
          <div className="grid grid-cols-2 gap-1.5">
            {WATER_ECOSYSTEM_PRESETS.map((preset) => {
              const isSelected = wmc.presetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    patchWaterMaker(`apply ${preset.label} ecosystem`, preset.config, true);
                    setTool('terrain');
                    setBrush(preset.recommendedBrush);
                    setBrushRadius(Math.max(2, Math.min(20, Math.round(preset.config.defaultWidth * 2) / 2)));
                  }}
                  className={`px-2 py-1.5 rounded-xl text-left border transition ${
                    isSelected
                      ? 'bg-sky-500/15 dark:bg-sky-500/20 border-sky-400 shadow-sm'
                      : 'bg-white dark:bg-[#171A23] border-transparent hover:border-sky-400/60'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/25"
                      style={{ backgroundColor: preset.swatch }}
                    />
                    <span className="text-[10px] font-extrabold leading-tight truncate">
                      {preset.label}
                    </span>
                  </div>
                  <div className="text-[9px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5 line-clamp-2">
                    {preset.subtitle}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. WATER PROFILE & CROSS-SECTION (LIVE) */}
        <div className="p-3 rounded-2xl bg-slate-100 dark:bg-[#1F2430] space-y-2.5">
          <FieldLabel text="2. Water Profile &amp; Shape (Live)" />
          <WaterCrossSectionPreview
            config={wmc}
            onChange={(patch, recordUndo) =>
              patchWaterMaker('adjust water cross-section', patch, recordUndo)
            }
          />

          <label className="block space-y-0.5">
            <div className="flex justify-between text-[11px] font-semibold">
              <span>Channel / Basin Width</span>
              <span className="tabular-nums text-slate-500">{(liveWidth * 2).toFixed(1)}m</span>
            </div>
            <input
              type="range"
              min={1.8}
              max={16.0}
              step={0.2}
              value={liveWidth}
              onChange={(e) => {
                const nextW = Number(e.target.value);
                patchWaterMaker('adjust water width', { defaultWidth: nextW });
                setBrushRadius(Math.max(2, Math.min(24, Math.round(nextW * 2) / 2)));
              }}
              className="w-full accent-[#0EA5E9]"
            />
            <div className="flex justify-between text-[9px] text-slate-400">
              <span>Narrow Creek</span>
              <span>Broad Lake / River</span>
            </div>
          </label>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] font-semibold">
              <span>Water Depth (Shallow ↔ Deep)</span>
              <div className="flex items-center gap-1.5">
                <span className="tabular-nums text-slate-500">{wmc.depth.toFixed(2)}m</span>
                <button
                  type="button"
                  onClick={() =>
                    patchWaterMaker('toggle lock water depth', { lockDepth: !lockDepthOn }, true)
                  }
                  className={`flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[9px] font-extrabold border transition ${
                    lockDepthOn
                      ? 'bg-sky-500/20 border-sky-400 text-sky-600 dark:text-sky-300'
                      : 'bg-white dark:bg-[#171A23] border-slate-300/60 dark:border-white/15 text-slate-500'
                  }`}
                  title="Lock uniform bed depth as you paint"
                >
                  {lockDepthOn ? <Lock size={9} /> : <Unlock size={9} />}
                  {lockDepthOn ? 'Locked' : 'Free'}
                </button>
              </div>
            </div>
            <input
              type="range"
              min={0.4}
              max={4.5}
              step={0.05}
              value={wmc.depth}
              onChange={(e) => patchWaterMaker('adjust water depth', { depth: Number(e.target.value) })}
              className="w-full accent-[#0EA5E9]"
            />
          </div>

          <label className="block space-y-0.5">
            <div className="flex justify-between text-[11px] font-semibold">
              <span>Water Surface Altitude</span>
              <span className="tabular-nums text-slate-500">
                +{(wmc.waterLevelOffset ?? 0.04).toFixed(2)}m
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={0.4}
              step={0.01}
              value={wmc.waterLevelOffset ?? 0.04}
              onChange={(e) =>
                patchWaterMaker('adjust water surface altitude', {
                  waterLevelOffset: Number(e.target.value),
                })
              }
              className="w-full accent-[#0EA5E9]"
            />
          </label>

          <label className="block space-y-0.5">
            <div className="flex justify-between text-[11px] font-semibold">
              <span>Bank Slope (Steep Drop ↔ Gentle Beach)</span>
              <span className="tabular-nums text-slate-500">
                {Math.round(wmc.bankSlope * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.1}
              max={1.0}
              step={0.05}
              value={wmc.bankSlope}
              onChange={(e) =>
                patchWaterMaker('adjust bank slope', { bankSlope: Number(e.target.value) })
              }
              className="w-full accent-[#F59E0B]"
            />
          </label>

          <label className="block space-y-0.5">
            <div className="flex justify-between text-[11px] font-semibold">
              <span>Shallow Wading Shelf</span>
              <span className="tabular-nums text-slate-500">
                {Math.round((wmc.bankBench ?? 0.34) * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1.0}
              step={0.05}
              value={wmc.bankBench ?? 0.34}
              onChange={(e) =>
                patchWaterMaker('adjust shallow wading shelf', { bankBench: Number(e.target.value) })
              }
              className="w-full accent-[#10B981]"
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-0.5">
              <div className="flex justify-between text-[10px] font-semibold">
                <span>Shore Roughness</span>
                <span className="tabular-nums text-slate-500">
                  {Math.round((wmc.edgeRoughness ?? 0.48) * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={wmc.edgeRoughness ?? 0.48}
                onChange={(e) =>
                  patchWaterMaker('adjust shore edge roughness', {
                    edgeRoughness: Number(e.target.value),
                  })
                }
                className="w-full accent-[#0EA5E9]"
              />
            </label>
            <label className="block space-y-0.5">
              <div className="flex justify-between text-[10px] font-semibold">
                <span>Bed Unevenness</span>
                <span className="tabular-nums text-slate-500">
                  {Math.round((wmc.bedRoughness ?? 0.35) * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={wmc.bedRoughness ?? 0.35}
                onChange={(e) =>
                  patchWaterMaker('adjust bed roughness', { bedRoughness: Number(e.target.value) })
                }
                className="w-full accent-[#0EA5E9]"
              />
            </label>
          </div>
        </div>

        {/* 3. BANK & BED SOIL LAYERING (ALTITUDE & CONTRAST) */}
        <div className="p-3 rounded-2xl bg-slate-100 dark:bg-[#1F2430] space-y-2.5">
          <FieldLabel text="3. Bank &amp; Bed Soil Layering (Live)" />

          {/* Tier 1: Top Rim Soil */}
          <div className="p-2 rounded-xl bg-white dark:bg-[#171A23] space-y-1.5 border border-slate-200/70 dark:border-white/5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-extrabold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">
                1. Top Rim Soil
              </span>
              <select
                value={wmc.topRimSoil}
                onChange={(e) =>
                  patchWaterMaker(
                    'change top rim soil',
                    { topRimSoil: e.target.value as WaterSoilType },
                    true
                  )
                }
                className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-[#1F2430] text-[10px] font-bold border border-slate-300/60 dark:border-white/10"
              >
                {WATER_SOIL_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <label className="block space-y-0.5">
              <div className="flex justify-between text-[10px] font-semibold">
                <span>Rim Layer Altitude (above waterline)</span>
                <span className="tabular-nums text-slate-500">
                  +{wmc.topRimAltitude.toFixed(2)}m
                </span>
              </div>
              <input
                type="range"
                min={0.05}
                max={1.2}
                step={0.05}
                value={wmc.topRimAltitude}
                onChange={(e) =>
                  patchWaterMaker('adjust top rim altitude', {
                    topRimAltitude: Number(e.target.value),
                  })
                }
                className="w-full accent-[#22C55E]"
              />
            </label>
          </div>

          {/* Tier 2: Bank Slope Soil */}
          <div className="p-2 rounded-xl bg-white dark:bg-[#171A23] space-y-1.5 border border-slate-200/70 dark:border-white/5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-extrabold uppercase tracking-wide text-amber-600 dark:text-amber-400">
                2. Bank Wall Soil
              </span>
              <select
                value={wmc.bankSoil}
                onChange={(e) =>
                  patchWaterMaker(
                    'change bank soil',
                    { bankSoil: e.target.value as WaterSoilType },
                    true
                  )
                }
                className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-[#1F2430] text-[10px] font-bold border border-slate-300/60 dark:border-white/10"
              >
                {WATER_SOIL_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <label className="block space-y-0.5">
              <div className="flex justify-between text-[10px] font-semibold">
                <span>Bank → Bed Transition Altitude</span>
                <span className="tabular-nums text-slate-500">
                  {wmc.bankTransitionAltitude >= 0 ? '+' : ''}
                  {wmc.bankTransitionAltitude.toFixed(2)}m
                </span>
              </div>
              <input
                type="range"
                min={-1.4}
                max={0.2}
                step={0.05}
                value={wmc.bankTransitionAltitude}
                onChange={(e) =>
                  patchWaterMaker('adjust bank transition altitude', {
                    bankTransitionAltitude: Number(e.target.value),
                  })
                }
                className="w-full accent-[#F59E0B]"
              />
            </label>
            <div className="flex items-center justify-between text-[10px] font-semibold">
              <span>Bank Soil Tint</span>
              <input
                type="color"
                value={wmc.bankTintColor}
                onChange={(e) =>
                  patchWaterMaker('tint bank soil', { bankTintColor: e.target.value })
                }
                className="w-7 h-4 rounded border-0 bg-transparent cursor-pointer"
              />
            </div>
          </div>

          {/* Tier 3: Water Bed Soil */}
          <div className="p-2 rounded-xl bg-white dark:bg-[#171A23] space-y-1.5 border border-slate-200/70 dark:border-white/5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-extrabold uppercase tracking-wide text-sky-600 dark:text-sky-400">
                3. Water Bed Soil
              </span>
              <select
                value={wmc.bedSoil}
                onChange={(e) =>
                  patchWaterMaker(
                    'change bed soil',
                    { bedSoil: e.target.value as WaterSoilType },
                    true
                  )
                }
                className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-[#1F2430] text-[10px] font-bold border border-slate-300/60 dark:border-white/10"
              >
                {WATER_SOIL_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center justify-between text-[10px] font-semibold">
              <span>Bed &amp; Pebble Tint</span>
              <input
                type="color"
                value={wmc.bedTintColor}
                onChange={(e) =>
                  patchWaterMaker('tint water bed', { bedTintColor: e.target.value })
                }
                className="w-7 h-4 rounded border-0 bg-transparent cursor-pointer"
              />
            </div>
          </div>

          {/* Layering Contrast & Overhang */}
          <label className="block space-y-0.5">
            <div className="flex justify-between text-[11px] font-semibold">
              <span>Layering Contrast (Soft Blend ↔ Crisp)</span>
              <span className="tabular-nums text-slate-500">
                {Math.round(wmc.layerContrast * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.2}
              max={1.5}
              step={0.05}
              value={wmc.layerContrast}
              onChange={(e) =>
                patchWaterMaker('adjust soil layer contrast', {
                  layerContrast: Number(e.target.value),
                })
              }
              className="w-full accent-[#22C55E]"
            />
          </label>
          <label className="flex items-center justify-between text-[11px] font-semibold cursor-pointer">
            <span>3D Overhanging Grass Bank Lip</span>
            <input
              type="checkbox"
              checked={wmc.grassOverhangEnabled}
              onChange={(e) =>
                patchWaterMaker(
                  'toggle grass bank overhang',
                  { grassOverhangEnabled: e.target.checked },
                  true
                )
              }
              className="accent-[#22C55E] w-4 h-4"
            />
          </label>
        </div>

        {/* 4. WATER TYPE, SURFACE & COLOR (LIVE) */}
        <div className="p-3 rounded-2xl bg-slate-100 dark:bg-[#1F2430] space-y-2.5">
          <FieldLabel text="4. Water Type, Surface &amp; Color (Live)" />

          <div className="grid grid-cols-3 gap-1">
            {WATER_SURFACE_STYLE_META.map((st) => {
              const active = wmc.surfaceStyle === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => patchWaterMaker(`set ${st.label} water`, st.patch, true)}
                  className={`py-1.5 px-1 rounded-lg text-[10px] font-extrabold border transition ${
                    active
                      ? 'bg-[#0EA5E9] border-[#0EA5E9] text-white'
                      : 'bg-white dark:bg-[#171A23] border-transparent hover:border-sky-400/60'
                  }`}
                >
                  {st.label}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#171A23] text-[11px] font-semibold">
              <span>Shallow</span>
              <input
                type="color"
                value={wmc.waterColor}
                onChange={(e) =>
                  patchWaterMaker('change shallow water color', { waterColor: e.target.value })
                }
                className="w-6 h-5 rounded border-0 bg-transparent cursor-pointer"
              />
            </label>
            <label className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#171A23] text-[11px] font-semibold">
              <span>Deep</span>
              <input
                type="color"
                value={wmc.deepColor}
                onChange={(e) =>
                  patchWaterMaker('change deep water color', { deepColor: e.target.value })
                }
                className="w-6 h-5 rounded border-0 bg-transparent cursor-pointer"
              />
            </label>
          </div>

          {(
            [
              {
                key: 'clarity',
                label: 'See-Through Clarity',
                min: 0,
                max: 1,
                step: 0.02,
                fmt: (v: number) => `${Math.round(v * 100)}%`,
              },
              {
                key: 'murkiness',
                label: 'Murkiness & Silt',
                min: 0,
                max: 1,
                step: 0.02,
                fmt: (v: number) => `${Math.round(v * 100)}%`,
              },
              {
                key: 'opacity',
                label: 'Surface Opacity & Reflection',
                min: 0.25,
                max: 1,
                step: 0.02,
                fmt: (v: number) => `${Math.round(v * 100)}%`,
              },
              {
                key: 'foamAmount',
                label: 'Shoreline Foam & Whitewater',
                min: 0,
                max: 1.5,
                step: 0.05,
                fmt: (v: number) => `${Math.round(v * 100)}%`,
              },
              {
                key: 'waveSpeed',
                label: 'Wave Speed',
                min: 0.05,
                max: 2.2,
                step: 0.05,
                fmt: (v: number) => `${v.toFixed(2)}×`,
              },
              {
                key: 'windRipple',
                label: 'Wind Ripples',
                min: 0.05,
                max: 1.6,
                step: 0.05,
                fmt: (v: number) => `${Math.round(v * 100)}%`,
              },
              {
                key: 'flowSpeed',
                label: 'Current Flow Speed',
                min: 0,
                max: 3.0,
                step: 0.05,
                fmt: (v: number) => `${v.toFixed(1)}×`,
              },
            ] as const
          ).map((s) => {
            const val = wmc[s.key];
            return (
              <label key={s.key} className="block space-y-0.5">
                <div className="flex justify-between text-[11px] font-semibold">
                  <span>{s.label}</span>
                  <span className="tabular-nums text-slate-500">{s.fmt(val)}</span>
                </div>
                <input
                  type="range"
                  min={s.min}
                  max={s.max}
                  step={s.step}
                  value={val}
                  onChange={(e) =>
                    patchWaterMaker(`adjust ${s.label}`, { [s.key]: Number(e.target.value) })
                  }
                  className="w-full accent-[#0EA5E9]"
                />
              </label>
            );
          })}

          <label className="flex items-center justify-between text-[11px] font-semibold cursor-pointer pt-0.5">
            <span>Low Swamp Mist &amp; Surface Haze</span>
            <input
              type="checkbox"
              checked={Boolean(wmc.swampMist)}
              onChange={(e) =>
                patchWaterMaker('toggle swamp mist', { swampMist: e.target.checked }, true)
              }
              className="accent-[#10B981] w-4 h-4"
            />
          </label>
        </div>

        {/* 5. ECOSYSTEM PROPS & WILDLIFE (HABITAT-ACCURATE TICK BOXES + DENSITY SLIDERS) */}
        <div className="p-3 rounded-2xl bg-slate-100 dark:bg-[#1F2430] space-y-3">
          <FieldLabel text="5. Ecosystem Props &amp; Wildlife (Live)" />
          <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
            Tick what lives in your water and tune each prop&apos;s density—placed automatically on
            the surface, banks, or submerged bed.
          </p>

          {propGroups.map((group) => {
            const items = WATER_ECOSYSTEM_PROP_CATALOG.filter((c) => c.zone === group.id);
            return (
              <div
                key={group.id}
                className="p-2 rounded-xl bg-white dark:bg-[#171A23] border border-slate-200/70 dark:border-white/5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-[10px] font-extrabold uppercase tracking-wide ${group.accent}`}>
                    {group.title}
                  </span>
                  {group.id === 'oceanCoastal' && (
                    <label className="flex items-center gap-1 text-[9px] font-bold text-slate-500 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(wmc.includeOceanLife)}
                        onChange={(e) =>
                          patchWaterMaker(
                            'toggle ocean shore ecosystem',
                            { includeOceanLife: e.target.checked },
                            true
                          )
                        }
                        className="accent-[#14B8A6] w-3.5 h-3.5"
                      />
                      Ocean Shores
                    </label>
                  )}
                </div>

                <div className="space-y-1.5">
                  {items.map((item) => {
                    const slot = ecoProps.find((p) => p.kind === item.kind) ?? {
                      id: `wprop-${item.kind}`,
                      kind: item.kind,
                      enabled: false,
                      density: 0.55,
                    };
                    return (
                      <div key={item.kind} className="space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <label className="flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer min-w-0">
                            <input
                              type="checkbox"
                              checked={slot.enabled}
                              onChange={(e) =>
                                updateEcoProp(item.kind, { enabled: e.target.checked }, true)
                              }
                              className="accent-[#0EA5E9] w-3.5 h-3.5 shrink-0"
                            />
                            <span className="truncate" title={item.hint}>
                              {item.label}
                            </span>
                          </label>
                          <span className="tabular-nums text-[10px] text-slate-500 shrink-0">
                            {slot.enabled ? `${Math.round(slot.density * 100)}%` : 'Off'}
                          </span>
                        </div>
                        {slot.enabled && (
                          <div className="flex items-center gap-2 pl-5">
                            <span className="text-[9px] text-slate-400">Sparse</span>
                            <input
                              type="range"
                              min={0.1}
                              max={1.4}
                              step={0.05}
                              value={slot.density}
                              onChange={(e) =>
                                updateEcoProp(item.kind, { density: Number(e.target.value) })
                              }
                              className="flex-1 accent-[#0EA5E9]"
                            />
                            <span className="text-[9px] text-slate-400">Dense</span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* 6. WATER BODIES IN WORLD */}
        {waterBodies.length > 0 && (
          <div className="p-3 rounded-2xl bg-slate-100 dark:bg-[#1F2430] space-y-2">
            <FieldLabel text={`Water Bodies (${waterBodies.length})`} />
            <div className="space-y-1 max-h-32 overflow-y-auto maker-scroll">
              {waterBodies.map((wb) => {
                const active = selectedWb?.id === wb.id;
                return (
                  <div
                    key={wb.id}
                    className={`flex items-center gap-1.5 px-2 py-1.5 rounded-xl border transition ${
                      active
                        ? 'bg-sky-500/15 border-sky-400'
                        : 'bg-white dark:bg-[#171A23] border-transparent'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        store.setSelectedWaterBodyId(wb.id);
                        store.focusCameraOnWorldPoint({
                          id: wb.id,
                          x: wb.center[0],
                          y: IslandTerrain.waterLevel,
                          z: wb.center[1],
                          distance: 32,
                        });
                      }}
                      className="flex items-center gap-2 flex-1 min-w-0 text-left text-[11px] font-bold"
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/25"
                        style={{ backgroundColor: wb.waterColor }}
                      />
                      <span className="truncate flex-1">{wb.name}</span>
                      <span className="text-[9px] uppercase text-slate-400">{wb.kind}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => store.deleteWaterBody(wb.id)}
                      className="p-1 rounded-md text-slate-400 hover:text-rose-500 transition"
                      title="Remove water body"
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </aside>
    );
  }

  // --- DOMAIN: CAVES & GROTTOS ---
  if (domain === 'caves') {
    const caves = terrain.caves ?? [];
    const selectedCave = caves.find((c) => c.id === store.selectedCaveId) ?? caves[0] ?? null;

    const getCavePaintCfg = (): Record<string, unknown> => {
      if (typeof window === 'undefined') return {};
      return (
        (window as unknown as { __makerCavePaintConfig?: Record<string, unknown> })
          .__makerCavePaintConfig ?? {}
      );
    };

    const getCaveProp = <T,>(key: keyof CaveGrotto, fallback: T): T => {
      if (selectedCave && selectedCave[key] !== undefined) {
        return selectedCave[key] as T;
      }
      const cfg = getCavePaintCfg();
      if (cfg[key as string] !== undefined) {
        return cfg[key as string] as T;
      }
      return fallback;
    };

    const patchCave = (_label: string, patch: Partial<CaveGrotto>, recordUndo = false) => {
      if (typeof window !== 'undefined') {
        const win = window as unknown as { __makerCavePaintConfig?: Record<string, unknown> };
        win.__makerCavePaintConfig = {
          ...(win.__makerCavePaintConfig ?? {}),
          ...patch,
        };
      }
      setCavePreselectTick((n) => n + 1);
      if (selectedCave) {
        store.updateCaveGrotto(selectedCave.id, patch, recordUndo);
      }
    };

    const winFlags = window as unknown as {
      __makerDisableCaveXRay?: boolean;
      __makerForceScareCaveId?: string | null;
    };
    const isXRayOn = winFlags.__makerDisableCaveXRay !== true;

    const caveBrushes: Array<{ id: TerrainBrush; label: string; color: string }> = [
      { id: 'carveCave', label: 'Carve Tunnel', color: '#38BDF8' },
      { id: 'cavePaintMoss', label: 'Paint Moss', color: '#4D8B4C' },
      { id: 'cavePaintPuddles', label: 'Paint Puddles', color: '#0EA5E9' },
      { id: 'cavePaintGrass', label: 'Paint Grass', color: '#22C55E' },
      { id: 'cavePaintStalactites', label: 'Stalactites', color: '#94A3B8' },
      { id: 'cavePaintCrystals', label: 'Crystals', color: '#67E8F9' },
      { id: 'cavePlaceDrips', label: 'Add Drips', color: '#38BDF8' },
      { id: 'cavePlaceBats', label: 'Add Bats', color: '#A855F7' },
      { id: 'cavePlaceTorch', label: 'Add Torch', color: '#F97316' },
      { id: 'paintVines', label: 'Paint Vines', color: '#22C55E' },
      { id: 'paintRoots', label: 'Paint Roots', color: '#92623A' },
      { id: 'eraseVines', label: 'Erase Vines', color: '#EF4444' },
    ];

    const surfacePresets: Array<{ id: CaveSurfacePresetId; label: string }> = [
      { id: 'mossyDrip', label: 'Mossy Drip Cavern' },
      { id: 'crystalSanctum', label: 'Crystal Sanctum' },
      { id: 'floodedPuddle', label: 'Flooded Puddle Grotto' },
      { id: 'stalactiteVault', label: 'Stalactite Vault' },
      { id: 'lushGrotto', label: 'Lush Overgrown Grotto' },
    ];

    return (
      <aside
      onPointerDownCapture={(e) =>
        publishGuidanceFromControlEvent(e, controlHintBadge)
      }
      onFocusCapture={(e) =>
        publishGuidanceFromControlEvent(e, controlHintBadge)
      }
      className={asideScrollClass}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Mountain size={16} className="text-[#D99B26] dark:text-[#F3C454]" />
            <h2 className="text-sm font-black text-slate-900 dark:text-[#F7F3E9]">Caves &amp; Grottos</h2>
          </div>
          <button
            type="button"
            onClick={() => {
              setTool('terrain');
              setBrush('carveCave');
            }}
            className={`px-2.5 py-1 rounded-xl text-[11px] font-black border-2 transition-colors ${
              activeTool === 'terrain' && brush === 'carveCave'
                ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-[#26734D] dark:text-[#F3C454]'
            }`}
          >
            Carve Tunnel
          </button>
        </div>

        {/* Live X-Ray Mountain Cave Carver & Fast Sculpt Performance */}
        <div className="p-2.5 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black text-[#0284C7] dark:text-[#38BDF8]">
              X-Ray Mountain Carver View
            </span>
            <button
              type="button"
              onClick={() => {
                winFlags.__makerDisableCaveXRay = isXRayOn;
                store.updateLevel('toggle cave x-ray view', (l) => ({ ...l }), false);
              }}
              className={`px-2.5 py-0.5 rounded-lg text-[10px] font-black border-2 transition-colors ${
                isXRayOn
                  ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                  : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-700 dark:text-[#CBE0D2]'
              }`}
            >
              {isXRayOn ? 'X-Ray ON' : 'X-Ray OFF'}
            </button>
          </div>
          <p className="text-[10px] text-[#3C5C47] dark:text-[#9CB0A3] leading-snug">
            Click a mountain and drag smoothly to sketch a live 3D tunnel curve (<span className="text-cyan-600 dark:text-cyan-400 font-bold">cyan</span> = deep inside, <span className="text-amber-600 dark:text-[#F3C454] font-bold">amber</span> = thin wall, <span className="text-emerald-600 dark:text-[#2BB673] font-bold">green</span> = open exit). Release to build the full cavern; press <span className="font-bold">Esc</span> to cancel mid-drag.
          </p>
          <div className="pt-1.5 border-t-2 border-[#365B43]/60 space-y-1">
            <label className="flex items-center justify-between text-[11px] font-bold text-slate-800 dark:text-[#EFE9DB] cursor-pointer">
              <span>Auto-hide scenery while sculpting</span>
              <input
                type="checkbox"
                checked={(window as unknown as { __makerHideSceneryOnSculpt?: boolean }).__makerHideSceneryOnSculpt === true}
                onChange={(e) => {
                  (window as unknown as { __makerHideSceneryOnSculpt?: boolean }).__makerHideSceneryOnSculpt =
                    e.target.checked;
                  store.updateLevel('toggle auto-hide scenery on sculpt', (l) => ({ ...l }), false);
                }}
                className="accent-[#F3C454] w-3.5 h-3.5"
              />
            </label>
            <label className="flex items-center justify-between text-[11px] font-bold text-slate-800 dark:text-[#EFE9DB] cursor-pointer">
              <span>Hide all scenery now (Clay View)</span>
              <input
                type="checkbox"
                checked={Boolean((window as unknown as { __makerMinimalSculptAlways?: boolean }).__makerMinimalSculptAlways)}
                onChange={(e) => {
                  (window as unknown as { __makerMinimalSculptAlways?: boolean }).__makerMinimalSculptAlways =
                    e.target.checked;
                  store.updateLevel('toggle minimal sculpt clay view', (l) => ({ ...l }), false);
                }}
                className="accent-[#F3C454] w-3.5 h-3.5"
              />
            </label>
          </div>
        </div>

        {/* Cave Carver & Multi-Surface Hand-Paint Brush Palette + Brush Size Settings */}
        <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
          <FieldLabel text="Cave Carving & Hand-Paint Brushes" />
          <div className="grid grid-cols-3 gap-1.5">
            {caveBrushes.map((b) => {
              const active = activeTool === 'terrain' && brush === b.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    setTool('terrain');
                    setBrush(b.id);
                  }}
                  className={`px-2 py-1.5 rounded-xl text-[10px] font-extrabold border-2 transition ${
                    active
                      ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                      : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-800 dark:text-[#CBE0D2] hover:border-[#F3C454]/70'
                  }`}
                >
                  {b.label}
                </button>
              );
            })}
          </div>

          {(brush === 'paintVines' || brush === 'paintRoots' || brush === 'eraseVines') && (() => {
            const vineCfg = resolveSurfaceVineBrushConfig(floraCfg.surfaceVineBrush);
            const vineCount = terrain.surfaceVines?.length ?? 0;
            return (
              <div className="pt-2 border-t-2 border-[#365B43]/60 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <FieldLabel
                    text={
                      brush === 'paintRoots'
                        ? 'Surface Root Painter'
                        : brush === 'eraseVines'
                          ? 'Erase Painted Vines & Roots'
                          : 'Surface Vine Painter'
                    }
                  />
                  <span className="text-[10px] font-bold text-[#3C5C47] dark:text-[#9CB0A3] tabular-nums">
                    {vineCount} {vineCount === 1 ? 'strand' : 'strands'}
                  </span>
                </div>
                <p className="text-[10px] text-[#3C5C47] dark:text-[#9CB0A3] leading-snug">
                  {brush === 'eraseVines'
                    ? 'Drag over any painted vines or roots on cave rocks, cliffs, or walls to erase them.'
                    : 'Drag directly across cave arches, rock ledges, walls, ceilings, or buildings to grow organic 3D vines & roots.'}
                </p>
                {brush === 'paintVines' && (
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { id: 'hangingIvy', label: 'Hanging Ivy' },
                        { id: 'leafyVine', label: 'Creeping Vine' },
                      ] as const
                    ).map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() =>
                          patchFloraSettings((cur) => ({
                            ...cur,
                            surfaceVineBrush: {
                              ...resolveSurfaceVineBrushConfig(cur.surfaceVineBrush),
                              vineStyle: st.id,
                            },
                          }))
                        }
                        className={`py-1.5 px-2 rounded-lg text-[10.5px] font-extrabold border-2 ${
                          vineCfg.vineStyle === st.id
                            ? 'bg-[#2BB673] border-[#2F503B] text-[#0D1A12]'
                            : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-800 dark:text-[#CBE0D2]'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                )}
                {brush === 'paintRoots' && (
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { id: 'gnarledRoot', label: 'Gnarled Wood' },
                        { id: 'mossyRoot', label: 'Mossy Roots' },
                      ] as const
                    ).map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() =>
                          patchFloraSettings((cur) => ({
                            ...cur,
                            surfaceVineBrush: {
                              ...resolveSurfaceVineBrushConfig(cur.surfaceVineBrush),
                              rootStyle: st.id,
                            },
                          }))
                        }
                        className={`py-1.5 px-2 rounded-lg text-[10.5px] font-extrabold border-2 ${
                          vineCfg.rootStyle === st.id
                            ? 'bg-[#D99B26] border-[#2F503B] text-[#171C18]'
                            : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-800 dark:text-[#CBE0D2]'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                )}
                {brush !== 'eraseVines' && (
                  <div className="space-y-1.5">
                    <label className="block space-y-0.5">
                      <div className="flex justify-between text-[10.5px] font-semibold">
                        <span>Thickness</span>
                        <span className="tabular-nums">{Math.round(vineCfg.thickness * 100)} cm</span>
                      </div>
                      <input
                        type="range"
                        min={0.04}
                        max={0.28}
                        step={0.01}
                        value={vineCfg.thickness}
                        onChange={(e) =>
                          patchFloraSettings((cur) => ({
                            ...cur,
                            surfaceVineBrush: {
                              ...resolveSurfaceVineBrushConfig(cur.surfaceVineBrush),
                              thickness: Number(e.target.value),
                            },
                          }))
                        }
                        className="w-full accent-[#2BB673]"
                      />
                    </label>
                    {brush === 'paintVines' && (
                      <>
                        <label className="block space-y-0.5">
                          <div className="flex justify-between text-[10.5px] font-semibold">
                            <span>Leafiness</span>
                            <span className="tabular-nums">{Math.round(vineCfg.leafDensity * 100)}%</span>
                          </div>
                          <input
                            type="range"
                            min={0.3}
                            max={1.5}
                            step={0.05}
                            value={vineCfg.leafDensity}
                            onChange={(e) =>
                              patchFloraSettings((cur) => ({
                                ...cur,
                                surfaceVineBrush: {
                                  ...resolveSurfaceVineBrushConfig(cur.surfaceVineBrush),
                                  leafDensity: Number(e.target.value),
                                },
                              }))
                            }
                            className="w-full accent-[#2BB673]"
                          />
                        </label>
                        <label className="block space-y-0.5">
                          <div className="flex justify-between text-[10.5px] font-semibold">
                            <span>Hanging Drape</span>
                            <span className="tabular-nums">{vineCfg.hangLength.toFixed(1)}m</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={3.2}
                            step={0.1}
                            value={vineCfg.hangLength}
                            onChange={(e) =>
                              patchFloraSettings((cur) => ({
                                ...cur,
                                surfaceVineBrush: {
                                  ...resolveSurfaceVineBrushConfig(cur.surfaceVineBrush),
                                  hangLength: Number(e.target.value),
                                },
                              }))
                            }
                            className="w-full accent-[#2BB673]"
                          />
                        </label>
                      </>
                    )}
                  </div>
                )}
                {vineCount > 0 && (
                  <div className="grid grid-cols-2 gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => store.undoLastSurfaceVineStroke()}
                      className="py-1.5 px-2 rounded-lg text-[10.5px] font-extrabold bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-slate-800 dark:text-[#EFE9DB] hover:border-[#F3C454]"
                    >
                      Undo Last
                    </button>
                    <button
                      type="button"
                      onClick={() => store.clearSurfaceVines()}
                      className="py-1.5 px-2 rounded-lg text-[10.5px] font-extrabold bg-rose-500/15 border border-rose-500/40 text-rose-700 dark:text-rose-300 hover:bg-rose-500/25"
                    >
                      Clear All
                    </button>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Direct Brush Size, Quick Tunnel Presets, Falloff & Strength inside Caves Panel */}
          <div className="pt-2 border-t-2 border-[#365B43]/60 space-y-2">
            <FieldLabel text="Cave Brush Size & Tunnel Width" />
            <div className="grid grid-cols-4 gap-1">
              {[
                { r: 3.5, label: '3.5m Narrow' },
                { r: 5.0, label: '5m Tunnel' },
                { r: 8.0, label: '8m Cavern' },
                { r: 12.0, label: '12m Hall' },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setTool('terrain');
                    setBrushRadius(preset.r);
                  }}
                  className={`py-1 rounded-lg text-[10px] font-extrabold border-2 transition-colors ${
                    Math.abs(brushRadius - preset.r) < 0.4
                      ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                      : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-700 dark:text-[#9CB0A3]'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <label className="block space-y-0.5">
              <div className="flex justify-between text-[11px] font-bold text-slate-800 dark:text-[#EFE9DB]">
                <span>Brush Radius (Tunnel Size)</span>
                <span className="tabular-nums text-[#3C5C47] dark:text-[#F3C454] font-bold">{brushRadius.toFixed(1)}m</span>
              </div>
              <input
                type="range"
                min={2.5}
                max={16}
                step={0.5}
                value={brushRadius}
                onChange={(e) => setBrushRadius(Number(e.target.value))}
                className="w-full accent-[#F3C454]"
              />
            </label>

            <label className="block space-y-0.5">
              <div className="flex justify-between text-[11px] font-bold text-slate-800 dark:text-[#EFE9DB]">
                <span>Brush Strength</span>
                <span className="tabular-nums text-[#3C5C47] dark:text-[#9CB0A3]">
                  {Math.round(store.terrainBrushStrength * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.2}
                max={1.5}
                step={0.05}
                value={store.terrainBrushStrength}
                onChange={(e) => store.setTerrainBrushStrength(Number(e.target.value))}
                className="w-full accent-[#2BB673]"
              />
            </label>

            <div className="grid grid-cols-4 gap-1">
              {(['smooth', 'dome', 'peak', 'plateau'] as TerrainBrushFalloff[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => store.setTerrainBrushFalloff(f)}
                  className={`py-1 rounded-lg text-[10px] font-extrabold capitalize border-2 transition-colors ${
                    store.terrainBrushFalloff === f
                      ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                      : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-700 dark:text-[#9CB0A3]'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Always-Visible Cave Interior Objects Preselector & Editor */}
        <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <FieldLabel text="Cave Objects &amp; Interior Paint" />
            <span className="text-[9px] font-bold text-amber-700 dark:text-amber-400 text-right">
              {selectedCave
                ? 'Updates active cave & next carve'
                : 'Preselect before carving tunnel'}
            </span>
          </div>

          {/* 1. Stalactites (Ceiling Travertine) */}
          {(() => {
            const density = getCaveProp<number>('stalactiteDensity', 0.65);
            const isTicked = density > 0.02;
            return (
              <div className="p-2 rounded-xl bg-[#E6F0E4]/70 dark:bg-[#1B2F23]/60 border border-[#365B43] space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-[#EFE9DB] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isTicked}
                      onChange={(e) =>
                        patchCave('toggle stalactites', {
                          stalactiteDensity: e.target.checked ? (density > 0.05 ? density : 0.65) : 0,
                        })
                      }
                      className="accent-[#F59E0B] w-4 h-4 rounded cursor-pointer"
                    />
                    <span>Stalactites (Ceiling)</span>
                  </label>
                  <span className="text-[10px] text-[#3C5C47] dark:text-[#9CB0A3] font-mono">
                    {isTicked ? `${Math.round(density * 100)}%` : 'Off'}
                  </span>
                </div>
                <p className="text-[10px] text-slate-500 dark:text-[#9CB0A3] pl-6">
                  Anchored flush into the upper rock ceiling vault, pointing straight down.
                </p>
                {isTicked && (
                  <div className="pl-6 pt-0.5 space-y-0.5">
                    <div className="flex justify-between text-[10px] font-semibold text-slate-600 dark:text-[#CBE0D2]">
                      <span>Sparse</span>
                      <span className="text-amber-700 dark:text-amber-400 font-bold">{Math.round(density * 100)}%</span>
                      <span>Dense</span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={1.5}
                      step={0.05}
                      value={density}
                      onChange={(e) => patchCave('stalactites density', { stalactiteDensity: Number(e.target.value) })}
                      className="w-full accent-[#F59E0B]"
                    />
                  </div>
                )}
              </div>
            );
          })()}

          {/* 2. Stalagmites (Floor Travertine) */}
          {(() => {
            const density = getCaveProp<number>('stalagmiteDensity', 0.5);
            const isTicked = density > 0.02;
            return (
              <div className="p-2 rounded-xl bg-[#E6F0E4]/70 dark:bg-[#1B2F23]/60 border border-[#365B43] space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-[#EFE9DB] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isTicked}
                      onChange={(e) =>
                        patchCave('toggle stalagmites', {
                          stalagmiteDensity: e.target.checked ? (density > 0.05 ? density : 0.5) : 0,
                        })
                      }
                      className="accent-[#F59E0B] w-4 h-4 rounded cursor-pointer"
                    />
                    <span>Stalagmites (Floor)</span>
                  </label>
                  <span className="text-[10px] text-[#3C5C47] dark:text-[#9CB0A3] font-mono">
                    {isTicked ? `${Math.round(density * 100)}%` : 'Off'}
                  </span>
                </div>
                <p className="text-[10px] text-slate-500 dark:text-[#9CB0A3] pl-6">
                  Seated flush into left/right rocky floor shoulders; central path stays clear.
                </p>
                {isTicked && (
                  <div className="pl-6 pt-0.5 space-y-0.5">
                    <div className="flex justify-between text-[10px] font-semibold text-slate-600 dark:text-[#CBE0D2]">
                      <span>Sparse</span>
                      <span className="text-amber-700 dark:text-amber-400 font-bold">{Math.round(density * 100)}%</span>
                      <span>Dense</span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={1.5}
                      step={0.05}
                      value={density}
                      onChange={(e) => patchCave('stalagmites density', { stalagmiteDensity: Number(e.target.value) })}
                      className="w-full accent-[#F59E0B]"
                    />
                  </div>
                )}
              </div>
            );
          })()}

          {/* 3. Glowing Hexagonal Crystals */}
          {(() => {
            const density = getCaveProp<number>('crystalDensity', 0.45);
            const crystalColor = getCaveProp<string>('crystalColor', '#67E8F9');
            const isTicked = density > 0.02;
            return (
              <div className="p-2 rounded-xl bg-[#E6F0E4]/70 dark:bg-[#1B2F23]/60 border border-[#365B43] space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-[#EFE9DB] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isTicked}
                      onChange={(e) =>
                        patchCave('toggle crystals', {
                          crystalDensity: e.target.checked ? (density > 0.05 ? density : 0.45) : 0,
                        })
                      }
                      className="accent-[#67E8F9] w-4 h-4 rounded cursor-pointer"
                    />
                    <span>Glowing Crystals</span>
                  </label>
                  <div className="flex items-center gap-1.5">
                    {isTicked && (
                      <input
                        type="color"
                        value={crystalColor}
                        onChange={(e) => patchCave('crystal color', { crystalColor: e.target.value })}
                        className="w-5 h-5 rounded border-0 bg-transparent cursor-pointer"
                        title="Crystal Glow Color"
                      />
                    )}
                    <span className="text-[10px] text-[#3C5C47] dark:text-[#9CB0A3] font-mono">
                      {isTicked ? `${Math.round(density * 100)}%` : 'Off'}
                    </span>
                  </div>
                </div>
                <p className="text-[10px] text-slate-500 dark:text-[#9CB0A3] pl-6">
                  Rooted cleanly along rocky side ledges with inward tilt and mineral glow.
                </p>
                {isTicked && (
                  <div className="pl-6 pt-0.5 space-y-0.5">
                    <div className="flex justify-between text-[10px] font-semibold text-slate-600 dark:text-[#CBE0D2]">
                      <span>Sparse</span>
                      <span className="text-[#0EA5E9] font-bold">{Math.round(density * 100)}%</span>
                      <span>Dense</span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={1.5}
                      step={0.05}
                      value={density}
                      onChange={(e) => patchCave('crystal density', { crystalDensity: Number(e.target.value) })}
                      className="w-full accent-[#67E8F9]"
                    />
                  </div>
                )}
              </div>
            );
          })()}

          {/* 4. Wall Torches & Lanterns */}
          {(() => {
            const count = getCaveProp<number>('torchCount', 3);
            const isTicked = count > 0;
            return (
              <div className="p-2 rounded-xl bg-[#E6F0E4]/70 dark:bg-[#1B2F23]/60 border border-[#365B43] space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-[#EFE9DB] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isTicked}
                      onChange={(e) =>
                        patchCave('toggle torches', {
                          torchCount: e.target.checked ? (count > 0 ? count : 3) : 0,
                        })
                      }
                      className="accent-[#F97316] w-4 h-4 rounded cursor-pointer"
                    />
                    <span>Wall Torches &amp; Lanterns</span>
                  </label>
                  <span className="text-[10px] text-[#3C5C47] dark:text-[#9CB0A3] font-mono">
                    {isTicked ? `${count} Torches` : 'Off'}
                  </span>
                </div>
                <p className="text-[10px] text-slate-500 dark:text-[#9CB0A3] pl-6">
                  Mounted flush onto the sculpted left/right rock walls, never floating in mid-air.
                </p>
                {isTicked && (
                  <div className="pl-6 pt-0.5 space-y-0.5">
                    <div className="flex justify-between text-[10px] font-semibold text-slate-600 dark:text-[#CBE0D2]">
                      <span>Sparse (1)</span>
                      <span className="text-orange-600 dark:text-orange-400 font-bold">{count} torches</span>
                      <span>Dense (8)</span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={8}
                      step={1}
                      value={count}
                      onChange={(e) => patchCave('torch count', { torchCount: Number(e.target.value) })}
                      className="w-full accent-[#F97316]"
                    />
                  </div>
                )}
              </div>
            );
          })()}

          {/* 5. Reflective Floor Puddles */}
          {(() => {
            const density = getCaveProp<number>('puddleDensity', 0.45);
            const isTicked = density > 0.02;
            return (
              <div className="p-2 rounded-xl bg-[#E6F0E4]/70 dark:bg-[#1B2F23]/60 border border-[#365B43] space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-[#EFE9DB] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isTicked}
                      onChange={(e) =>
                        patchCave('toggle puddles', {
                          puddleDensity: e.target.checked ? (density > 0.05 ? density : 0.45) : 0,
                        })
                      }
                      className="accent-[#38BDF8] w-4 h-4 rounded cursor-pointer"
                    />
                    <span>Reflective Water Puddles</span>
                  </label>
                  <span className="text-[10px] text-[#3C5C47] dark:text-[#9CB0A3] font-mono">
                    {isTicked ? `${Math.round(density * 100)}%` : 'Off'}
                  </span>
                </div>
                <p className="text-[10px] text-slate-500 dark:text-[#9CB0A3] pl-6">
                  Organic shallow reflective pools seated directly on the rocky floor bed.
                </p>
                {isTicked && (
                  <div className="pl-6 pt-0.5 space-y-0.5">
                    <div className="flex justify-between text-[10px] font-semibold text-slate-600 dark:text-[#CBE0D2]">
                      <span>Sparse</span>
                      <span className="text-[#0284C7] dark:text-[#38BDF8] font-bold">{Math.round(density * 100)}%</span>
                      <span>Dense</span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={1.5}
                      step={0.05}
                      value={density}
                      onChange={(e) => patchCave('puddle density', { puddleDensity: Number(e.target.value) })}
                      className="w-full accent-[#38BDF8]"
                    />
                  </div>
                )}
              </div>
            );
          })()}

          {/* 6. Ceiling Water Drips */}
          {(() => {
            const isTicked = getCaveProp<boolean>('hasCeilingDrips', true) !== false;
            const dripRate = getCaveProp<number>('dripRate', 0.6);
            return (
              <div className="p-2 rounded-xl bg-[#E6F0E4]/70 dark:bg-[#1B2F23]/60 border border-[#365B43] space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-[#EFE9DB] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isTicked}
                      onChange={(e) =>
                        patchCave('toggle ceiling drips', { hasCeilingDrips: e.target.checked }, true)
                      }
                      className="accent-[#38BDF8] w-4 h-4 rounded cursor-pointer"
                    />
                    <span>Ceiling Water Drips</span>
                  </label>
                  <span className="text-[10px] text-[#3C5C47] dark:text-[#9CB0A3] font-mono">
                    {isTicked ? `${Math.round(dripRate * 100)}%` : 'Off'}
                  </span>
                </div>
                <p className="text-[10px] text-slate-500 dark:text-[#9CB0A3] pl-6">
                  Drops fall from stalactite tips to the floor below, spawning water ripples.
                </p>
                {isTicked && (
                  <div className="pl-6 pt-0.5 space-y-0.5">
                    <div className="flex justify-between text-[10px] font-semibold text-slate-600 dark:text-[#CBE0D2]">
                      <span>Sparse (Slow)</span>
                      <span className="text-[#0284C7] dark:text-[#38BDF8] font-bold">{Math.round(dripRate * 100)}%</span>
                      <span>Dense (Rapid)</span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={1.5}
                      step={0.05}
                      value={dripRate}
                      onChange={(e) => patchCave('drip rate', { dripRate: Number(e.target.value) })}
                      className="w-full accent-[#38BDF8]"
                    />
                  </div>
                )}
              </div>
            );
          })()}

          {/* 7. Upside-Down Hanging Bats */}
          {(() => {
            const isTicked = getCaveProp<boolean>('hasHangingBats', true) !== false;
            const batCount = getCaveProp<number>('batCount', 6);
            const scareRadius = getCaveProp<number>('batScareRadius', 6.5);
            return (
              <div className="p-2 rounded-xl bg-[#E6F0E4]/70 dark:bg-[#1B2F23]/60 border border-[#365B43] space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-[#EFE9DB] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isTicked}
                      onChange={(e) =>
                        patchCave('toggle hanging bats', { hasHangingBats: e.target.checked }, true)
                      }
                      className="accent-[#A855F7] w-4 h-4 rounded cursor-pointer"
                    />
                    <span>Upside-Down Hanging Bats</span>
                  </label>
                  <div className="flex items-center gap-1.5">
                    {isTicked && selectedCave && (
                      <button
                        type="button"
                        onClick={() => {
                          winFlags.__makerForceScareCaveId = selectedCave.id;
                          window.setTimeout(() => {
                            if (winFlags.__makerForceScareCaveId === selectedCave.id) {
                              winFlags.__makerForceScareCaveId = null;
                            }
                          }, 4600);
                        }}
                        className="px-2 py-0.5 rounded-lg text-[9px] font-black bg-[#A855F7]/20 border border-[#A855F7]/40 text-purple-800 dark:text-purple-300 hover:bg-[#A855F7]/30"
                      >
                        Scare Bats!
                      </button>
                    )}
                    <span className="text-[10px] text-[#3C5C47] dark:text-[#9CB0A3] font-mono">
                      {isTicked ? `${batCount} Bats` : 'Off'}
                    </span>
                  </div>
                </div>
                <p className="text-[10px] text-slate-500 dark:text-[#9CB0A3] pl-6">
                  Roost upside-down on the sculpted ceiling crown and scatter when approached.
                </p>
                {isTicked && (
                  <div className="pl-6 pt-0.5 space-y-1.5">
                    <div className="space-y-0.5">
                      <div className="flex justify-between text-[10px] font-semibold text-slate-600 dark:text-[#CBE0D2]">
                        <span>Sparse (1)</span>
                        <span className="text-purple-700 dark:text-purple-300 font-bold">{batCount} roosting</span>
                        <span>Dense (16)</span>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={16}
                        step={1}
                        value={batCount}
                        onChange={(e) => patchCave('bat count', { batCount: Number(e.target.value) })}
                        className="w-full accent-[#A855F7]"
                      />
                    </div>
                    <div className="space-y-0.5">
                      <div className="flex justify-between text-[10px] font-semibold text-slate-600 dark:text-[#CBE0D2]">
                        <span>Scare Distance</span>
                        <span className="text-purple-700 dark:text-purple-300 font-bold">{scareRadius.toFixed(1)}m</span>
                      </div>
                      <input
                        type="range"
                        min={2.5}
                        max={16}
                        step={0.5}
                        value={scareRadius}
                        onChange={(e) => patchCave('bat scare radius', { batScareRadius: Number(e.target.value) })}
                        className="w-full accent-[#A855F7]"
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* 8. Cave Moss & Lichen */}
          {(() => {
            const density = getCaveProp<number>('mossDensity', 0.65);
            const isTicked = density > 0.02;
            return (
              <div className="p-2 rounded-xl bg-[#E6F0E4]/70 dark:bg-[#1B2F23]/60 border border-[#365B43] space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-[#EFE9DB] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isTicked}
                      onChange={(e) =>
                        patchCave('toggle moss', {
                          mossDensity: e.target.checked ? (density > 0.05 ? density : 0.65) : 0,
                        })
                      }
                      className="accent-[#2BB673] w-4 h-4 rounded cursor-pointer"
                    />
                    <span>Cave Moss &amp; Lichen</span>
                  </label>
                  <span className="text-[10px] text-[#3C5C47] dark:text-[#9CB0A3] font-mono">
                    {isTicked ? `${Math.round(density * 100)}%` : 'Off'}
                  </span>
                </div>
                <p className="text-[10px] text-slate-500 dark:text-[#9CB0A3] pl-6">
                  Damp moss clinging along perimeter base and lower rock wall footing.
                </p>
                {isTicked && (
                  <div className="pl-6 pt-0.5 space-y-0.5">
                    <div className="flex justify-between text-[10px] font-semibold text-slate-600 dark:text-[#CBE0D2]">
                      <span>Sparse</span>
                      <span className="text-emerald-700 dark:text-emerald-400 font-bold">{Math.round(density * 100)}%</span>
                      <span>Dense</span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={1.5}
                      step={0.05}
                      value={density}
                      onChange={(e) => patchCave('moss density', { mossDensity: Number(e.target.value) })}
                      className="w-full accent-[#2BB673]"
                    />
                  </div>
                )}
              </div>
            );
          })()}

          {/* 9. Cave Grass Tufts */}
          {(() => {
            const density = getCaveProp<number>('grassDensity', 0.25);
            const isTicked = density > 0.02;
            return (
              <div className="p-2 rounded-xl bg-[#E6F0E4]/70 dark:bg-[#1B2F23]/60 border border-[#365B43] space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-[#EFE9DB] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isTicked}
                      onChange={(e) =>
                        patchCave('toggle grass tufts', {
                          grassDensity: e.target.checked ? (density > 0.05 ? density : 0.25) : 0,
                        })
                      }
                      className="accent-[#22C55E] w-4 h-4 rounded cursor-pointer"
                    />
                    <span>Cave Grass Tufts</span>
                  </label>
                  <span className="text-[10px] text-[#3C5C47] dark:text-[#9CB0A3] font-mono">
                    {isTicked ? `${Math.round(density * 100)}%` : 'Off'}
                  </span>
                </div>
                {isTicked && (
                  <div className="pl-6 pt-0.5 space-y-0.5">
                    <div className="flex justify-between text-[10px] font-semibold text-slate-600 dark:text-[#CBE0D2]">
                      <span>Sparse</span>
                      <span className="text-green-700 dark:text-green-400 font-bold">{Math.round(density * 100)}%</span>
                      <span>Dense</span>
                    </div>
                    <input
                      type="range"
                      min={0.05}
                      max={1.5}
                      step={0.05}
                      value={density}
                      onChange={(e) => patchCave('grass density', { grassDensity: Number(e.target.value) })}
                      className="w-full accent-[#22C55E]"
                    />
                  </div>
                )}
              </div>
            );
          })()}
        </div>

        <div className="space-y-1 max-h-36 overflow-y-auto maker-scroll">
          {caves.length === 0 ? (
            <div className="text-xs text-[#3C5C47] dark:text-[#9CB0A3] p-3 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43]">
              No caves yet — select <strong>Carve Tunnel</strong> and drag inside any mountain or hillside.
            </div>
          ) : (
            caves.map((c, idx) => {
              const active = selectedCave?.id === c.id;
              const nodeCount = c.tunnelNodes?.length ?? 0;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    store.setSelectedCaveId(c.id);
                    store.focusCameraOnWorldPoint({
                      id: c.id,
                      x: c.x,
                      y: (c.floorElevation ?? sampleTerrainHeight(terrain, c.x, c.z)) + 1.5,
                      z: c.z,
                      distance: 22,
                    });
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-left text-xs font-extrabold border-2 transition-all shadow-sm ${
                    active
                      ? 'bg-[#F59E0B] border-[#B45309] text-slate-950 ring-2 ring-[#F59E0B]/50'
                      : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43] text-slate-800 dark:text-[#CBE0D2] hover:border-[#F59E0B]/70'
                  }`}
                >
                  <span className="truncate flex items-center gap-1.5">
                    {active && (
                      <span className="w-2 h-2 rounded-full bg-amber-950 ring-2 ring-white/70 animate-pulse shrink-0" />
                    )}
                    {c.name || `Cave Grotto ${idx + 1}`}
                  </span>
                  <span className={`text-[10px] tabular-nums ${active ? 'text-amber-950 font-bold' : 'opacity-75'}`}>
                    {nodeCount > 0 ? `${nodeCount} segs · ` : ''}
                    {Math.round(c.x)}, {Math.round(c.z)}
                  </span>
                </button>
              );
            })
          )}
        </div>

        {selectedCave && (
          <div className="p-3.5 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#F59E0B] ring-2 ring-[#F59E0B]/30 space-y-3.5 shadow-md">
            <div className="flex items-center justify-between gap-1.5 pb-1 border-b border-[#365B43]/50">
              <span className="px-2 py-0.5 rounded-md bg-[#F59E0B] text-slate-950 text-[10px] font-black uppercase tracking-wider shadow-sm">
                Active Selected Cave
              </span>
              <span className="text-[10px] font-bold text-amber-700 dark:text-amber-400">
                {selectedCave.tunnelNodes?.length ?? 0} Carved Segments
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={selectedCave.name ?? 'Cave Grotto'}
                onChange={(e) => patchCave('rename cave', { name: e.target.value })}
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] text-xs font-extrabold text-slate-900 dark:text-[#F7F3E9]"
              />
              {(selectedCave.tunnelNodes?.length ?? 0) > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    const trimmed = (selectedCave.tunnelNodes ?? []).slice(0, -1);
                    patchCave('undo last cave segment', { tunnelNodes: trimmed }, true);
                  }}
                  className="px-2 py-1.5 rounded-xl bg-[#F3C454]/20 border-2 border-[#365B43] text-amber-800 dark:text-[#F3C454] text-[10px] font-black hover:bg-[#F3C454]/30 shrink-0"
                  title="Remove last carved tunnel segment"
                >
                  Undo Seg
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  store.updateLevel(
                    'delete cave grotto',
                    (lvl) => ({
                      ...lvl,
                      terrain: {
                        ...(lvl.terrain ?? createInitialTerrain()),
                        caves: (lvl.terrain?.caves ?? []).filter((c) => c.id !== selectedCave.id),
                      },
                    }),
                    true
                  );
                }}
                className="p-1.5 rounded-xl bg-[#F2545B]/15 border-2 border-[#365B43] text-[#F2545B] hover:bg-[#F2545B]/25 shrink-0"
                title="Delete cave"
              >
                <Trash2 size={13} />
              </button>
            </div>

            {/* Cave Elevation & Position Relative to Mountain */}
            <div className="p-2.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] space-y-2 border-2 border-[#365B43]">
              <FieldLabel text="Cave Elevation & Mountain Position" />
              {(() => {
                const curFloorY =
                  selectedCave.floorElevation ??
                  selectedCave.tunnelNodes?.[0]?.floorY ??
                  Math.max(
                    IslandTerrain.waterLevel + 0.55,
                    Math.min(sampleTerrainHeight(terrain, selectedCave.x, selectedCave.z), 2.5)
                  );
                const mountainPeakH = sampleTerrainHeight(terrain, selectedCave.x, selectedCave.z);
                const applyCaveElevation = (nextY: number, recordUndo = false) => {
                  const clampedY = Number(nextY.toFixed(2));
                  const nextNodes = (selectedCave.tunnelNodes ?? []).map((n) => ({
                    ...n,
                    floorY: clampedY,
                  }));
                  patchCave(
                    'adjust cave floor elevation',
                    {
                      floorElevation: clampedY,
                      tunnelNodes: nextNodes.length > 0 ? nextNodes : selectedCave.tunnelNodes,
                    },
                    recordUndo
                  );
                };
                const shiftCavePosition = (dx: number, dz: number, recordUndo = false) => {
                  const nx = Number((selectedCave.x + dx).toFixed(2));
                  const nz = Number((selectedCave.z + dz).toFixed(2));
                  const nextNodes = (selectedCave.tunnelNodes ?? []).map((n) => ({
                    ...n,
                    x: Number((n.x + dx).toFixed(2)),
                    z: Number((n.z + dz).toFixed(2)),
                  }));
                  patchCave(
                    'shift cave position relative to mountain',
                    {
                      x: nx,
                      z: nz,
                      tunnelNodes: nextNodes.length > 0 ? nextNodes : selectedCave.tunnelNodes,
                    },
                    recordUndo
                  );
                };
                return (
                  <div className="space-y-2">
                    <label className="block space-y-0.5">
                      <div className="flex justify-between text-[11px] font-bold text-slate-800 dark:text-[#EFE9DB]">
                        <span>Floor Elevation (Y)</span>
                        <span className="tabular-nums text-[#0284C7] dark:text-[#38BDF8] font-bold">
                          {curFloorY.toFixed(1)}m{' '}
                          <span className="text-[10px] text-[#3C5C47] dark:text-[#9CB0A3] font-normal">
                            ({curFloorY < 0 ? 'Underground · ' : ''}Roof {mountainPeakH.toFixed(1)}m)
                          </span>
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-18.0}
                        max={16.0}
                        step={0.1}
                        value={curFloorY}
                        onChange={(e) => applyCaveElevation(Number(e.target.value), false)}
                        className="w-full accent-[#38BDF8]"
                      />
                    </label>

                    <div className="grid grid-cols-2 gap-2">
                      <label className="block space-y-0.5">
                        <div className="flex justify-between text-[10px] font-bold text-slate-800 dark:text-[#EFE9DB]">
                          <span>West / East (X)</span>
                          <span className="tabular-nums text-[#3C5C47] dark:text-[#9CB0A3]">{selectedCave.x.toFixed(1)}m</span>
                        </div>
                        <input
                          type="range"
                          min={-85}
                          max={85}
                          step={0.5}
                          value={selectedCave.x}
                          onChange={(e) => shiftCavePosition(Number(e.target.value) - selectedCave.x, 0, false)}
                          className="w-full accent-[#2BB673]"
                        />
                      </label>
                      <label className="block space-y-0.5">
                        <div className="flex justify-between text-[10px] font-bold text-slate-800 dark:text-[#EFE9DB]">
                          <span>North / South (Z)</span>
                          <span className="tabular-nums text-[#3C5C47] dark:text-[#9CB0A3]">{selectedCave.z.toFixed(1)}m</span>
                        </div>
                        <input
                          type="range"
                          min={-85}
                          max={85}
                          step={0.5}
                          value={selectedCave.z}
                          onChange={(e) => shiftCavePosition(0, Number(e.target.value) - selectedCave.z, false)}
                          className="w-full accent-[#2BB673]"
                        />
                      </label>
                    </div>

                    <div className="grid grid-cols-5 gap-1">
                      <button
                        type="button"
                        onClick={() => shiftCavePosition(-1.5, 0, true)}
                        className="py-1 rounded-lg bg-[#D1E2CE] dark:bg-[#0F1C14] border border-[#365B43] text-[10px] font-bold text-slate-800 dark:text-[#CBE0D2] hover:border-[#F3C454]"
                      >
                        ← West
                      </button>
                      <button
                        type="button"
                        onClick={() => shiftCavePosition(1.5, 0, true)}
                        className="py-1 rounded-lg bg-[#D1E2CE] dark:bg-[#0F1C14] border border-[#365B43] text-[10px] font-bold text-slate-800 dark:text-[#CBE0D2] hover:border-[#F3C454]"
                      >
                        East →
                      </button>
                      <button
                        type="button"
                        onClick={() => shiftCavePosition(0, -1.5, true)}
                        className="py-1 rounded-lg bg-[#D1E2CE] dark:bg-[#0F1C14] border border-[#365B43] text-[10px] font-bold text-slate-800 dark:text-[#CBE0D2] hover:border-[#F3C454]"
                      >
                        ↑ North
                      </button>
                      <button
                        type="button"
                        onClick={() => shiftCavePosition(0, 1.5, true)}
                        className="py-1 rounded-lg bg-[#D1E2CE] dark:bg-[#0F1C14] border border-[#365B43] text-[10px] font-bold text-slate-800 dark:text-[#CBE0D2] hover:border-[#F3C454]"
                      >
                        South ↓
                      </button>
                      <button
                        type="button"
                        onClick={() => applyCaveElevation(1.55, true)}
                        className="py-1 rounded-lg bg-[#F3C454]/20 border border-[#2F503B] text-amber-800 dark:text-[#F3C454] text-[10px] font-black hover:bg-[#F3C454]/30"
                        title="Reset floor elevation to mountain base (1.55m)"
                      >
                        Base Y
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Multi-Surface Cave Presets */}
            <div className="space-y-1.5">
              <FieldLabel text="Multi-Surface Cave Presets" />
              <div className="grid grid-cols-2 gap-1.5">
                {surfacePresets.map((p) => {
                  const isActive = selectedCave.surfacePreset === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() =>
                        patchCave(
                          `apply ${p.label} cave preset`,
                          applyCaveSurfacePresetValues(p.id),
                          true
                        )
                      }
                      className={`px-2 py-1.5 rounded-xl text-[10px] font-extrabold text-left border-2 transition-colors ${
                        isActive
                          ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                          : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-800 dark:text-[#CBE0D2]'
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Chamber Dimensions & Interior Spring */}
            <div className="space-y-1.5 pt-2 border-t-2 border-[#365B43]/60">
              <FieldLabel text="Chamber Dimensions &amp; Springs" />
              {[
                { key: 'entranceWidth', label: 'Entrance Width', min: 0.6, max: 2.2, step: 0.05 },
                { key: 'entranceHeight', label: 'Entrance Height', min: 0.6, max: 2.2, step: 0.05 },
                { key: 'archSharpness', label: 'Arch Sharpness', min: 0.1, max: 1.0, step: 0.05 },
                { key: 'cavityDepth', label: 'Chamber Depth', min: 0.6, max: 2.2, step: 0.05 },
                { key: 'cavityWidth', label: 'Chamber Width', min: 0.6, max: 2.2, step: 0.05 },
              ].map((s) => {
                const val = Number((selectedCave as unknown as Record<string, number>)[s.key] ?? 1);
                return (
                  <label key={s.key} className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-bold text-slate-800 dark:text-[#EFE9DB]">
                      <span>{s.label}</span>
                      <span className="tabular-nums text-[#3C5C47] dark:text-[#9CB0A3]">{Math.round(val * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={s.min}
                      max={s.max}
                      step={s.step}
                      value={val}
                      onChange={(e) =>
                        patchCave(`adjust ${s.label}`, { [s.key]: Number(e.target.value) })
                      }
                      className="w-full accent-[#2BB673]"
                    />
                  </label>
                );
              })}

              <label className="flex items-center justify-between text-xs font-bold text-slate-800 dark:text-[#EFE9DB] cursor-pointer pt-1 border-t border-[#365B43]/60">
                <span>Interior Spring Pool</span>
                <input
                  type="checkbox"
                  checked={Boolean(selectedCave.hasSpring)}
                  onChange={(e) => patchCave('toggle interior spring', { hasSpring: e.target.checked }, true)}
                  className="accent-[#38BDF8] w-4 h-4 rounded"
                />
              </label>
            </div>
          </div>
        )}
      </aside>
    );
  }

  // --- DOMAIN: STYLIZED GRASS FIELD, PRESETS, VARIETIES & EXTRA FLORA ---
  if (domain === 'grass') {
    const baseGrassCfg = resolveGrassConfig(currentLevel.grass);
    const selectedGrassMask = terrain.selectedGrassMask ?? [];
    let highlightedGrassCellCount = 0;
    let firstHighlightedCellIdx = -1;
    let dominantHighlightedCode = 0;
    const codeCounts = new Map<number, number>();
    for (let i = 0; i < selectedGrassMask.length; i++) {
      if ((selectedGrassMask[i] ?? 0) > 0.1) {
        highlightedGrassCellCount++;
        if (firstHighlightedCellIdx < 0) firstHighlightedCellIdx = i;
        const c = terrain.grassPresetGrid?.[i] ?? 0;
        if (c > 0) {
          const nextCnt = (codeCounts.get(c) ?? 0) + 1;
          codeCounts.set(c, nextCnt);
          if (
            dominantHighlightedCode === 0 ||
            nextCnt > (codeCounts.get(dominantHighlightedCode) ?? 0)
          ) {
            dominantHighlightedCode = c;
          }
        }
      }
    }
    const hasGrassHighlight = highlightedGrassCellCount > 0;
    const grassCfg: GrassFieldConfig = (() => {
      if (!hasGrassHighlight) return baseGrassCfg;
      const zoneResolved =
        dominantHighlightedCode > 0
          ? resolveGrassZoneConfig(dominantHighlightedCode, baseGrassCfg)
          : baseGrassCfg;
      const cellUnderlayerCov =
        firstHighlightedCellIdx >= 0 &&
        typeof terrain.grassUnderlayerGrid?.[firstHighlightedCellIdx] === 'number'
          ? terrain.grassUnderlayerGrid[firstHighlightedCellIdx]
          : zoneResolved.underlayerCoverage ?? baseGrassCfg.underlayerCoverage ?? 1.0;
      return {
        ...zoneResolved,
        underlayerCoverage: cellUnderlayerCov,
      };
    })();
    const grassVarieties = resolveGrassVarieties(grassCfg);
    const grassExtras = resolveGrassExtraProps(grassCfg);
    const activePresetId: GrassPresetId = grassCfg.presetId ?? 'lawn';

    // Helper: pick an unused custom zone code in 8..63
    const allocateCustomZoneCode = (
      grid: number[],
      existingZones: Record<number, Partial<GrassFieldConfig>>,
      preferredStart = 8
    ): number => {
      const usedInGrid = new Set<number>();
      for (let i = 0; i < grid.length; i++) {
        const c = grid[i] ?? 0;
        if (c >= 8 && c <= 63) usedInGrid.add(c);
      }
      for (let offset = 0; offset < 56; offset++) {
        const candidate = 8 + (((preferredStart - 8 + offset) % 56 + 56) % 56);
        if (!usedInGrid.has(candidate) && !existingZones[candidate]) {
          return candidate;
        }
      }
      for (let offset = 0; offset < 56; offset++) {
        const candidate = 8 + (((preferredStart - 8 + offset) % 56 + 56) % 56);
        if (!usedInGrid.has(candidate)) {
          return candidate;
        }
      }
      return 8 + ((preferredStart - 7) % 56);
    };

    const patchGrass = (patch: Partial<GrassFieldConfig>, recordUndo = false) => {
      store.updateLevel(
        'adjust stylized grass',
        (lvl) => {
          const prev = resolveGrassConfig(lvl.grass);
          const baseT = lvl.terrain ?? createInitialTerrain();
          const totalCells = (baseT.size + 1) * (baseT.size + 1);
          const selMask = baseT.selectedGrassMask ?? [];
          const hasSelection = selMask.some((v) => (v ?? 0) > 0.1);

          // Always ensure grassUnderlayerGrid is initialized so previously painted grass
          // keeps its existing undertexture coverage independent of future brush changes.
          const prevDefaultCov = Math.max(0, Math.min(1, prev.underlayerCoverage ?? 1.0));
          const nextUnderlayerGrid =
            baseT.grassUnderlayerGrid && baseT.grassUnderlayerGrid.length === totalCells
              ? [...baseT.grassUnderlayerGrid]
              : new Array<number>(totalCells).fill(prevDefaultCov);
          const nextPresetGrid =
            baseT.grassPresetGrid && baseT.grassPresetGrid.length === totalCells
              ? [...baseT.grassPresetGrid]
              : new Array<number>(totalCells).fill(0);
          const nextCustomZones: Record<number, Partial<GrassFieldConfig>> = {
            ...(prev.customStyleZones ?? {}),
          };

          const {
            enabled: _en,
            quality: _q,
            viewDistance: _vd,
            presetOverrides: _po,
            customStyleZones: _csz,
            activeZoneCode: _azc,
            underlayerOverhang: _uo,
            underlayerThickness: _ut,
            underlayerContrast: _uc,
            underlayerCoverage: _ucov,
            ...styleFields
          } = patch;
          const hasStyleFields = Object.keys(styleFields).length > 0;
          const hasUnderlayerCov = typeof patch.underlayerCoverage === 'number';

          if (hasSelection) {
            // SCOPED EDIT: Update ONLY the orange-highlighted grass area!
            if (hasUnderlayerCov) {
              const targetCov = Math.max(0, Math.min(1, Number(patch.underlayerCoverage)));
              for (let i = 0; i < totalCells; i++) {
                if ((selMask[i] ?? 0) > 0.1) {
                  nextUnderlayerGrid[i] = targetCov;
                }
              }
            }

            if (hasStyleFields) {
              // Find dominant code inside the highlighted area so we build on its current style
              let domCode = 0;
              const counts = new Map<number, number>();
              let sharedExclusiveCustomCode = 0;
              for (let i = 0; i < totalCells; i++) {
                const c = nextPresetGrid[i] ?? 0;
                if ((selMask[i] ?? 0) > 0.1 && c > 0) {
                  const cnt = (counts.get(c) ?? 0) + 1;
                  counts.set(c, cnt);
                  if (domCode === 0 || cnt > (counts.get(domCode) ?? 0)) {
                    domCode = c;
                  }
                }
              }
              if (domCode >= 8 && counts.size === 1) {
                let usedOutside = false;
                for (let i = 0; i < totalCells; i++) {
                  if ((selMask[i] ?? 0) <= 0.1 && nextPresetGrid[i] === domCode) {
                    usedOutside = true;
                    break;
                  }
                }
                if (!usedOutside) {
                  sharedExclusiveCustomCode = domCode;
                }
              }

              const baseZoneCfg =
                domCode > 0 ? resolveGrassZoneConfig(domCode, prev) : prev;
              const mergedZoneCfg: GrassFieldConfig = {
                ...baseZoneCfg,
                ...styleFields,
                presetId: styleFields.presetId ?? baseZoneCfg.presetId ?? prev.presetId ?? 'lawn',
              };
              const targetCode =
                sharedExclusiveCustomCode >= 8
                  ? sharedExclusiveCustomCode
                  : allocateCustomZoneCode(
                      nextPresetGrid,
                      nextCustomZones,
                      (prev.activeZoneCode ?? 8) + 1
                    );
              nextCustomZones[targetCode] = snapshotGrassZoneStyle(mergedZoneCfg);

              for (let i = 0; i < totalCells; i++) {
                if ((selMask[i] ?? 0) > 0.1) {
                  const hasGrassCell =
                    ((baseT.layers[i] ?? 0) === 0 || (baseT.layers[i] ?? 0) === 4 || (baseT.layers[i] ?? 0) === 9) ||
                    (nextPresetGrid[i] ?? 0) > 0;
                  if (hasGrassCell) {
                    nextPresetGrid[i] = targetCode;
                  }
                }
              }
            }

            return {
              ...lvl,
              grass: {
                ...prev,
                ...(typeof patch.enabled === 'boolean' ? { enabled: patch.enabled } : {}),
                ...(patch.quality ? { quality: patch.quality } : {}),
                ...(typeof patch.viewDistance === 'number'
                  ? { viewDistance: patch.viewDistance }
                  : {}),
                ...(typeof patch.underlayerOverhang === 'boolean'
                  ? { underlayerOverhang: patch.underlayerOverhang }
                  : {}),
                ...(typeof patch.underlayerThickness === 'number'
                  ? { underlayerThickness: patch.underlayerThickness }
                  : {}),
                ...(typeof patch.underlayerContrast === 'number'
                  ? { underlayerContrast: patch.underlayerContrast }
                  : {}),
                customStyleZones: nextCustomZones,
              },
              terrain: {
                ...baseT,
                grassUnderlayerGrid: nextUnderlayerGrid,
                grassPresetGrid: nextPresetGrid,
                revision: (baseT.revision ?? 0) + 1,
              },
            };
          }

          // NO HIGHLIGHT ACTIVE: Live update active grass preset and all painted cells sharing this style
          const pid: GrassPresetId = patch.presetId ?? prev.presetId ?? 'lawn';
          const nextPresetOverrides = {
            ...(prev.presetOverrides ?? {}),
            [pid]: {
              ...(prev.presetOverrides?.[pid] ?? {}),
              ...patch,
            },
          };

          const activeCode = prev.activeZoneCode;
          if (activeCode && nextCustomZones[activeCode]) {
            nextCustomZones[activeCode] = {
              ...nextCustomZones[activeCode],
              ...patch,
            };
          }
          for (const [codeStr, zoneCfg] of Object.entries(nextCustomZones)) {
            if (zoneCfg && (zoneCfg.presetId === pid || !zoneCfg.presetId)) {
              nextCustomZones[Number(codeStr)] = {
                ...zoneCfg,
                ...patch,
              };
            }
          }

          const nextBrushGrass: GrassFieldConfig = {
            ...prev,
            ...patch,
            presetId: pid,
            presetOverrides: nextPresetOverrides,
            customStyleZones: nextCustomZones,
          };

          return {
            ...lvl,
            grass: nextBrushGrass,
            terrain: {
              ...baseT,
              grassUnderlayerGrid: nextUnderlayerGrid,
              grassPresetGrid: nextPresetGrid,
              revision: (baseT.revision ?? 0) + 1,
            },
          };
        },
        recordUndo
      );
    };

    const selectGrassPreset = (presetId: GrassPresetId) => {
      store.updateLevel(
        `select grass preset ${presetId}`,
        (lvl) => {
          const prev = resolveGrassConfig(lvl.grass);
          const effective = resolveEffectiveGrassPresetConfig(presetId, prev);
          const keepQuality: GrassQuality =
            prev.enabled && prev.quality !== 'off' ? prev.quality : 'ultra';
          const baseT = lvl.terrain ?? createInitialTerrain();
          const totalCells = (baseT.size + 1) * (baseT.size + 1);
          const selMask = baseT.selectedGrassMask ?? [];
          const hasSelection = selMask.some((v) => (v ?? 0) > 0.1);
          const prevDefaultCov = Math.max(0, Math.min(1, prev.underlayerCoverage ?? 1.0));
          const nextUnderlayerGrid =
            baseT.grassUnderlayerGrid && baseT.grassUnderlayerGrid.length === totalCells
              ? [...baseT.grassUnderlayerGrid]
              : new Array<number>(totalCells).fill(prevDefaultCov);
          const nextPresetGrid =
            baseT.grassPresetGrid && baseT.grassPresetGrid.length === totalCells
              ? [...baseT.grassPresetGrid]
              : new Array<number>(totalCells).fill(0);
          const nextCustomZones: Record<number, Partial<GrassFieldConfig>> = {
            ...(prev.customStyleZones ?? {}),
          };

          if (hasSelection) {
            // Apply preset ONLY to orange-highlighted grass cells!
            const targetCode = allocateCustomZoneCode(
              nextPresetGrid,
              nextCustomZones,
              (prev.activeZoneCode ?? 8) + 1
            );
            const zoneCfg: GrassFieldConfig = {
              ...prev,
              ...effective,
              presetId,
            };
            nextCustomZones[targetCode] = snapshotGrassZoneStyle(zoneCfg);
            for (let i = 0; i < totalCells; i++) {
              if ((selMask[i] ?? 0) > 0.1) {
                const hasGrassCell =
                  ((baseT.layers[i] ?? 0) === 0 || (baseT.layers[i] ?? 0) === 4 || (baseT.layers[i] ?? 0) === 9) ||
                  (nextPresetGrid[i] ?? 0) > 0;
                if (hasGrassCell) {
                  nextPresetGrid[i] = targetCode;
                }
              }
            }
            return {
              ...lvl,
              grass: {
                ...prev,
                enabled: true,
                quality: keepQuality,
                customStyleZones: nextCustomZones,
              },
              terrain: {
                ...baseT,
                grassUnderlayerGrid: nextUnderlayerGrid,
                grassPresetGrid: nextPresetGrid,
                revision: (baseT.revision ?? 0) + 1,
              },
            };
          }

          // No highlight active: lock existing painted cells and configure the brush for the next stroke
          const migratedCodes = new Map<number, number>();
          for (let i = 0; i < totalCells; i++) {
            const hasGrassCell =
              ((baseT.layers[i] ?? 0) === 0 || (baseT.layers[i] ?? 0) === 4 || (baseT.layers[i] ?? 0) === 9) ||
              (nextPresetGrid[i] ?? 0) > 0;
            const c = nextPresetGrid[i] ?? 0;
            if (!hasGrassCell && c === 0) continue;
            if (c >= 1 && (c <= 7 || c === prev.activeZoneCode)) {
              let lockedCode = migratedCodes.get(c);
              if (!lockedCode) {
                lockedCode = allocateCustomZoneCode(nextPresetGrid, nextCustomZones, 8);
                nextCustomZones[lockedCode] = snapshotGrassZoneStyle(
                  resolveGrassZoneConfig(c, prev)
                );
                migratedCodes.set(c, lockedCode);
              }
              nextPresetGrid[i] = lockedCode;
            }
          }

          const nextBrushGrass: GrassFieldConfig = {
            ...prev,
            ...effective,
            enabled: true,
            quality: keepQuality,
            presetId,
            presetOverrides: prev.presetOverrides,
          };
          const nextActiveCode = allocateCustomZoneCode(
            nextPresetGrid,
            nextCustomZones,
            (prev.activeZoneCode ?? 8) + 1
          );
          nextCustomZones[nextActiveCode] = snapshotGrassZoneStyle(nextBrushGrass);

          return {
            ...lvl,
            grass: {
              ...nextBrushGrass,
              activeZoneCode: nextActiveCode,
              customStyleZones: nextCustomZones,
            },
            terrain: {
              ...baseT,
              grassUnderlayerGrid: nextUnderlayerGrid,
              grassPresetGrid: nextPresetGrid,
              revision: (baseT.revision ?? 0) + 1,
            },
          };
        },
        true
      );
      if (!hasGrassHighlight) {
        setTool('terrain');
        setBrush('paintGrass');
      }
    };

    const handleSelectAllGrass = () => {
      store.updateLevel(
        'highlight all painted grass in orange',
        (lvl) => ({
          ...lvl,
          terrain: selectAllGrassCells(lvl.terrain ?? createInitialTerrain()),
        }),
        true
      );
    };

    const handleClearGrassHighlight = () => {
      store.updateLevel(
        'clear orange grass highlight',
        (lvl) => ({
          ...lvl,
          terrain: clearSelectedGrassMask(lvl.terrain ?? createInitialTerrain()),
        }),
        true
      );
    };

    const updateVariety = (
      kind: GrassVarietyKind,
      updates: Partial<GrassVarietySlot>,
      recordUndo = false
    ) => {
      const next = grassVarieties.map((slot) =>
        slot.kind === kind ? { ...slot, ...updates } : slot
      );
      patchGrass({ grassVarieties: next }, recordUndo);
    };

    const updateExtraProp = (
      id: string,
      updates: Partial<GrassExtraPropSlot>,
      recordUndo = false
    ) => {
      const next = grassExtras.map((slot) =>
        slot.id === id ? { ...slot, ...updates } : slot
      );
      patchGrass({ extraProps: next }, recordUndo);
    };

    const addExtraProp = () => {
      const usedKinds = new Set(grassExtras.map((s) => s.kind));
      const nextKind: GrassExtraPropKind =
        GRASS_EXTRA_PROP_CATALOG.find((item) => !usedKinds.has(item.kind))?.kind ?? 'wildflowers';
      const newSlot: GrassExtraPropSlot = {
        id: `gx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kind: nextKind,
        enabled: true,
        density: 0.7,
      };
      patchGrass({ extraProps: [...grassExtras, newSlot] }, true);
    };

    const removeExtraProp = (id: string) => {
      patchGrass(
        { extraProps: grassExtras.filter((slot) => slot.id !== id) },
        true
      );
    };

    const activeQuality: GrassQuality = grassCfg.enabled ? grassCfg.quality : 'off';
    const qualities: { id: GrassQuality; label: string; caption: string }[] = [
      { id: 'off', label: 'Off', caption: '3D grass is turned off' },
      { id: 'light', label: 'Light', caption: 'Airy scattered blades — super light on performance' },
      { id: 'lush', label: 'Lush', caption: 'Balanced green meadow with visible earth peeks' },
      { id: 'dense', label: 'Dense', caption: 'Thick rich field with multi-blade clusters' },
      { id: 'ultra', label: 'Ultra', caption: 'Plush velvet carpet — completely covers the ground!' },
    ];
    const activeQualityMeta = qualities.find((q) => q.id === activeQuality) ?? qualities[4];

    const mainPresets = GRASS_PRESETS.filter((p) => p.id !== 'scratch');
    const scratchPreset = GRASS_PRESETS.find((p) => p.id === 'scratch');

    return (
      <aside
        onPointerDownCapture={(e) =>
          publishGuidanceFromControlEvent(e, controlHintBadge)
        }
        onFocusCapture={(e) =>
          publishGuidanceFromControlEvent(e, controlHintBadge)
        }
        className={asideScrollClass}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sprout size={16} className="text-[#2BB673]" />
            <h2 className="text-sm font-black text-slate-900 dark:text-[#F7F3E9]">
              Grass &amp; Meadows
            </h2>
          </div>
          <span className="text-[11px] font-black tabular-nums text-[#2BB673]">
            {activeQuality === 'off' ? 'Off' : `${activeQualityMeta.label} · ${Math.round(grassCfg.viewDistance)}m`}
          </span>
        </div>

        {/* PAINT & CLEAR GRASS BRUSHES */}
        <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
          <FieldLabel text="Paint 3D Grass" />
          <div className="grid grid-cols-2 gap-2">
            <SkeuoHoverTip
              title="Paint 3D Grass"
              description="Brush lush green **3D GRASS** and your chosen meadow plants over hills and valleys."
              placement="left"
            >
              <button
                type="button"
                onClick={() => {
                  setTool('terrain');
                  setBrush('paintGrass');
                }}
                className={`w-full p-2.5 rounded-2xl border-[3px] flex items-center gap-2.5 text-left transition-all ${
                  activeTool === 'terrain' && brush === 'paintGrass'
                    ? 'bg-[#F3C454] border-[#254230] text-[#171C18] shadow-[inset_0_2px_0_rgba(255,255,255,0.75)]'
                    : 'bg-[#E6F0E4] dark:bg-[#182C20] border-[#365B43] text-slate-900 dark:text-[#F7F3E9] hover:border-[#F3C454]'
                }`}
              >
                <DrawnTextureBrushIcon texture="grass" size={38} className="shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-display font-black uppercase leading-tight">
                    Paint Grass
                  </div>
                  <div className="text-[10px] font-bold opacity-80 leading-tight mt-0.5">
                    3D Meadow Brush
                  </div>
                </div>
              </button>
            </SkeuoHoverTip>

            <SkeuoHoverTip
              title="Clear Grass to Dirt"
              description="Wipes away **3D GRASS** and plants to reveal the natural brown **DIRT** underneath."
              placement="left"
            >
              <button
                type="button"
                onClick={() => {
                  setTool('terrain');
                  setBrush('paintGrassErase');
                }}
                className={`w-full p-2.5 rounded-2xl border-[3px] flex items-center gap-2.5 text-left transition-all ${
                  activeTool === 'terrain' && brush === 'paintGrassErase'
                    ? 'bg-[#F3C454] border-[#254230] text-[#171C18] shadow-[inset_0_2px_0_rgba(255,255,255,0.75)]'
                    : 'bg-[#E6F0E4] dark:bg-[#182C20] border-[#365B43] text-slate-900 dark:text-[#F7F3E9] hover:border-[#F3C454]'
                }`}
              >
                <DrawnTextureBrushIcon texture="dirt" size={38} className="shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-display font-black uppercase leading-tight">
                    Clear Grass
                  </div>
                  <div className="text-[10px] font-bold opacity-80 leading-tight mt-0.5">
                    Back to Dirt
                  </div>
                </div>
              </button>
            </SkeuoHoverTip>
          </div>

          <label className="block space-y-0.5 pt-0.5">
            <div className="flex justify-between text-[11px] font-bold text-slate-800 dark:text-[#EFE9DB]">
              <span>Brush Size</span>
              <span className="tabular-nums text-[#3C5C47] dark:text-[#9CB0A3]">{brushRadius.toFixed(0)}m</span>
            </div>
            <input
              type="range"
              min={2}
              max={24}
              step={1}
              value={brushRadius}
              onChange={(e) => setBrushRadius(Number(e.target.value))}
              className="w-full accent-[#2BB673]"
            />
          </label>
        </div>

        {/* ORANGE HIGHLIGHT SELECTION FOR GRASS AREAS */}
        <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#FF8C24] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <FieldLabel text="Highlight Grass Area to Edit" />
            <span className="px-2 py-0.5 rounded-lg bg-[#FF8C24]/20 border border-[#FF8C24]/60 text-[10px] font-black uppercase text-[#D97706] dark:text-[#FFB366] shrink-0">
              {hasGrassHighlight ? `${highlightedGrassCellCount} Highlighted` : 'Next Stroke Mode'}
            </span>
          </div>

          <SkeuoHoverTip
            title="Highlight Grass Brush"
            description="1. Pick **HIGHLIGHT GRASS** and brush over any painted grass strip or patch to highlight it in **SHADED ORANGE**. 2. Tweak any preset, blade height, flora, or underlayment slider below to update **ONLY** that highlighted area!"
            placement="left"
          >
            <button
              type="button"
              data-testid="grass-brush-selectGrass"
              onClick={() => {
                setTool('terrain');
                setBrush('selectGrass');
              }}
              className={`w-full p-2.5 rounded-2xl border-[3px] flex items-center gap-2.5 text-left transition-all active:translate-y-[1px] ${
                activeTool === 'terrain' && brush === 'selectGrass'
                  ? 'bg-[#FF8C24] border-[#3B1D06] text-[#17110B] shadow-[inset_0_2px_0_rgba(255,255,255,0.75),0_4px_0_rgba(10,20,14,0.45)]'
                  : 'bg-[#2A1C11] border-[#FF8C24] text-[#FFF4E6] hover:bg-[#382516] shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_3px_0_rgba(10,20,14,0.4)]'
              }`}
            >
              <DrawnTextureBrushIcon texture="selectTexture" size={38} className="shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-display font-black uppercase tracking-wide leading-tight">
                    HIGHLIGHT GRASS
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[9px] font-black uppercase ${
                      activeTool === 'terrain' && brush === 'selectGrass'
                        ? 'bg-[#3B1D06] text-[#FFD099]'
                        : 'bg-[#FF8C24]/25 text-[#FFB366]'
                    }`}
                  >
                    Shaded Orange
                  </span>
                </div>
                <div
                  className={`text-[10px] font-extrabold leading-tight mt-0.5 ${
                    activeTool === 'terrain' && brush === 'selectGrass'
                      ? 'text-[#3B1D06]'
                      : 'text-[#F5CBA7]'
                  }`}
                >
                  Brush over painted grass to highlight in orange &amp; adjust ONLY that patch
                </div>
              </div>
            </button>
          </SkeuoHoverTip>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={handleSelectAllGrass}
              className="py-1.5 px-2 rounded-xl border-2 border-[#FF8C24]/70 bg-[#2A1C11] hover:bg-[#3A2617] text-[#FFD099] text-[10px] font-black uppercase tracking-wide transition-colors"
              title="Highlight every painted grass cell in shaded orange"
            >
              Highlight All Grass
            </button>
            <button
              type="button"
              onClick={handleClearGrassHighlight}
              disabled={!hasGrassHighlight}
              className={`py-1.5 px-2 rounded-xl border-2 text-[10px] font-black uppercase tracking-wide transition-colors ${
                hasGrassHighlight
                  ? 'border-[#FF8C24] bg-[#FF8C24] hover:bg-[#F97316] text-[#17110B]'
                  : 'border-[#365B43]/40 bg-[#E6F0E4]/40 dark:bg-[#182C20]/40 text-slate-400 dark:text-[#667A6E] cursor-not-allowed'
              }`}
              title="Clear the orange grass highlight so sliders only configure your next grass stroke"
            >
              Clear Orange{hasGrassHighlight ? ` (${highlightedGrassCellCount})` : ''}
            </button>
          </div>

          <p className="text-[10.5px] font-bold text-[#3C5C47] dark:text-[#E5C8A8] leading-snug">
            {hasGrassHighlight ? (
              <>
                Presets, blade sliders &amp; underlayment below update <strong className="text-slate-900 dark:text-white">ONLY</strong> the grass highlighted in{' '}
                <strong className="text-[#EA580C] dark:text-[#FF8C24]">ORANGE</strong>.
              </>
            ) : (
              <>
                No grass highlighted — changing presets, sliders or underlayment configures your <strong className="text-slate-900 dark:text-white">NEXT</strong> painted grass without changing previously painted grass.
              </>
            )}
          </p>
        </div>

        {/* 1. GRASS PRESETS (ENDING WITH START FROM SCRATCH) */}
        <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
          <div className="flex items-center justify-between">
            <FieldLabel text="1. Grass Presets" />
            <span className="text-[10px] font-bold text-[#3C5C47] dark:text-[#9CB0A3]">
              {hasGrassHighlight ? 'Updates orange area!' : 'Pick & paint strips!'}
            </span>
          </div>
          <p className="text-[10px] font-bold text-[#3C5C47] dark:text-[#A4C7B0] leading-snug -mt-1">
            Each painted patch keeps its own height, colors, grass mix, clover, moss, flowers &amp; underlayment!
          </p>

          <div className="grid grid-cols-2 gap-1.5">
            {mainPresets.map((preset) => {
              const selected = activePresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => selectGrassPreset(preset.id)}
                  className={`p-2 rounded-xl border-2 text-left transition-all ${
                    selected
                      ? 'bg-[#F3C454] border-[#254230] text-[#171C18] shadow-[inset_0_2px_0_rgba(255,255,255,0.65)]'
                      : 'bg-[#E6F0E4] dark:bg-[#182C20] border-[#365B43] text-slate-900 dark:text-[#F7F3E9] hover:border-[#F3C454]'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-black/25 shrink-0"
                      style={{
                        background: `linear-gradient(135deg, ${preset.swatch} 50%, ${preset.accentSwatch} 50%)`,
                      }}
                    />
                    <span className="text-[11px] font-black leading-tight truncate">
                      {preset.label}
                    </span>
                  </div>
                  <p className="text-[9.5px] font-bold opacity-80 leading-snug mt-1 line-clamp-2">
                    {preset.subtitle}
                  </p>
                </button>
              );
            })}
          </div>

          {scratchPreset && (
            <button
              type="button"
              onClick={() => selectGrassPreset(scratchPreset.id)}
              className={`w-full p-2 rounded-xl border-2 text-left transition-all flex items-center gap-2.5 ${
                activePresetId === 'scratch'
                  ? 'bg-[#F3C454] border-[#254230] text-[#171C18] shadow-[inset_0_2px_0_rgba(255,255,255,0.65)]'
                  : 'bg-[#E6F0E4] dark:bg-[#182C20] border-dashed border-[#365B43] text-slate-900 dark:text-[#F7F3E9] hover:border-[#F3C454]'
              }`}
            >
              <Sparkles size={15} className="shrink-0 opacity-85" />
              <div className="min-w-0">
                <div className="text-[11px] font-black leading-tight">{scratchPreset.label}</div>
                <div className="text-[9.5px] font-bold opacity-80 leading-snug">
                  {scratchPreset.subtitle}
                </div>
              </div>
            </button>
          )}
        </div>

        {/* 2. GRASS LUSHNESS & BLADE LOOK */}
        <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
          <FieldLabel text="2. Grass Lushness &amp; Blade Style" />
          <div className="grid grid-cols-5 gap-1">
            {qualities.map((q) => (
              <button
                key={q.id}
                type="button"
                onClick={() =>
                  patchGrass(
                    q.id === 'off' ? { enabled: false, quality: 'off' } : { enabled: true, quality: q.id },
                    true
                  )
                }
                className={`py-1.5 rounded-xl text-[10px] font-black border-2 transition-colors ${
                  activeQuality === q.id
                    ? 'border-[#254230] bg-[#F3C454] text-[#171C18]'
                    : 'border-[#365B43] bg-[#E6F0E4] dark:bg-[#182C20] text-slate-700 dark:text-[#CBE0D2]'
                }`}
              >
                {q.label}
              </button>
            ))}
          </div>
          <p className="text-[10px] font-bold text-[#3C5C47] dark:text-[#A4C7B0] leading-snug">
            {activeQualityMeta.caption}
          </p>

          {activeQuality !== 'off' && (
            <div className="space-y-2 pt-1">
              <div className="grid grid-cols-2 gap-2">
                <label className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-[#E6F0E4] dark:bg-[#182C20] border-2 border-[#365B43] text-[11px] font-bold text-slate-800 dark:text-[#EFE9DB]">
                  <span>Base Green</span>
                  <input
                    type="color"
                    value={grassCfg.primaryColor ?? '#54B049'}
                    onChange={(e) => patchGrass({ primaryColor: e.target.value })}
                    className="w-6 h-5 rounded border-0 bg-transparent cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-[#E6F0E4] dark:bg-[#182C20] border-2 border-[#365B43] text-[11px] font-bold text-slate-800 dark:text-[#EFE9DB]">
                  <span>Sunlit Tips</span>
                  <input
                    type="color"
                    value={grassCfg.secondaryColor ?? '#98D954'}
                    onChange={(e) => patchGrass({ secondaryColor: e.target.value })}
                    className="w-6 h-5 rounded border-0 bg-transparent cursor-pointer"
                  />
                </label>
              </div>

              {[
                { key: 'grassCoverage', label: 'Grass Thickness / Cover', min: 0.25, max: 2.5, step: 0.05, defaultVal: 1.9, fmt: (v: number) => `${Math.round(v * 100)}%` },
                { key: 'bladeHeight', label: 'Grass Height (Short Lawn ↔ Tall)', min: 0.12, max: 1.85, step: 0.02, defaultVal: 0.38, fmt: (v: number) => `${v.toFixed(2)}m` },
                { key: 'bladeWidth', label: 'Blade Thickness', min: 0.001, max: 0.14, step: 0.001, defaultVal: 0.028, fmt: (v: number) => `${(v * 100).toFixed(1)}cm` },
                { key: 'tuftClumpiness', label: 'Clumpiness', min: 0, max: 1, step: 0.05, defaultVal: 0.22, fmt: (v: number) => `${Math.round(v * 100)}%` },
                { key: 'carexMix', label: 'Arching Tuft Mix', min: 0, max: 1, step: 0.05, defaultVal: 0.24, fmt: (v: number) => `${Math.round(v * 100)}%` },
                { key: 'windWaveStrength', label: 'Wind Breeze Sway', min: 0.2, max: 2.0, step: 0.1, defaultVal: 1.0, fmt: (v: number) => `${Math.round(v * 100)}%` },
              ].map((s) => {
                const val = Number((grassCfg as unknown as Record<string, number>)[s.key] ?? s.defaultVal);
                return (
                  <label key={s.key} className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-bold text-slate-800 dark:text-[#EFE9DB]">
                      <span>{s.label}</span>
                      <span className="tabular-nums text-[#3C5C47] dark:text-[#9CB0A3]">{s.fmt(val)}</span>
                    </div>
                    <input
                      type="range"
                      min={s.min}
                      max={s.max}
                      step={s.step}
                      value={val}
                      onChange={(e) => patchGrass({ [s.key]: Number(e.target.value) })}
                      className="w-full accent-[#2BB673]"
                    />
                  </label>
                );
              })}
            </div>
          )}
        </div>

        {/* 3. TICKABLE GRASS TYPES MIX */}
        {activeQuality !== 'off' && (
          <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
            <div className="flex items-center justify-between">
              <FieldLabel text="3. Grass Types Mix" />
              <span className="text-[10px] font-bold text-[#3C5C47] dark:text-[#9CB0A3]">
                {grassVarieties.filter((v) => v.enabled).length} ticked
              </span>
            </div>
            <p className="text-[10.5px] font-bold text-[#3C5C47] dark:text-[#A4C7B0] leading-snug">
              Tick any grass types to blend together — slide each from Sparse to Dense!
            </p>

            <div className="space-y-1.5">
              {GRASS_VARIETY_CATALOG.map((meta) => {
                const slot = grassVarieties.find((v) => v.kind === meta.kind) ?? {
                  kind: meta.kind,
                  enabled: meta.kind === 'normal',
                  density: 0.7,
                };
                return (
                  <div
                    key={meta.kind}
                    className={`p-2 rounded-xl border-2 transition-colors ${
                      slot.enabled
                        ? 'bg-[#E6F0E4] dark:bg-[#182C20] border-[#2BB673]'
                        : 'bg-[#DCE9D9]/70 dark:bg-[#122018] border-[#365B43]/60 opacity-80'
                    }`}
                  >
                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <div className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={slot.enabled}
                          onChange={(e) => updateVariety(meta.kind, { enabled: e.target.checked }, true)}
                          className="accent-[#2BB673] w-4 h-4 shrink-0"
                        />
                        <span
                          className="w-3 h-3 rounded-full border border-black/25 shrink-0"
                          style={{ backgroundColor: meta.swatch }}
                        />
                        <div className="min-w-0">
                          <div className="text-[11px] font-black text-slate-900 dark:text-[#F7F3E9] leading-tight truncate">
                            {meta.label}
                          </div>
                          <div className="text-[9.5px] font-bold text-[#3C5C47] dark:text-[#9CB0A3] leading-tight truncate">
                            {meta.hint}
                          </div>
                        </div>
                      </div>
                      {slot.enabled && (
                        <span className="text-[10px] font-black tabular-nums text-[#2BB673] shrink-0">
                          {Math.round(slot.density * 100)}%
                        </span>
                      )}
                    </label>

                    {slot.enabled && (
                      <div className="mt-1.5 flex items-center gap-2 pl-6">
                        <span className="text-[9.5px] font-bold text-[#3C5C47] dark:text-[#9CB0A3]">Sparse</span>
                        <input
                          type="range"
                          min={0.15}
                          max={1.45}
                          step={0.05}
                          value={slot.density}
                          onChange={(e) => updateVariety(meta.kind, { density: Number(e.target.value) })}
                          className="flex-1 accent-[#2BB673]"
                        />
                        <span className="text-[9.5px] font-bold text-[#3C5C47] dark:text-[#9CB0A3]">Dense</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 4. CUSTOM DROPDOWN EXTRA PLANTS & PROPS */}
        {activeQuality !== 'off' && (
          <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
            <div className="flex items-center justify-between">
              <FieldLabel text="4. Extra Plants &amp; Props" />
              <span className="text-[10px] font-bold text-[#3C5C47] dark:text-[#9CB0A3]">
                {grassExtras.filter((x) => x.enabled).length} active
              </span>
            </div>
            <p className="text-[10.5px] font-bold text-[#3C5C47] dark:text-[#A4C7B0] leading-snug">
              Build your own custom list of ferns, mushrooms, flowers, reeds, cattails &amp; pebbles.
            </p>

            {grassExtras.length === 0 ? (
              <div className="p-2.5 rounded-xl border-2 border-dashed border-[#365B43]/60 bg-[#E6F0E4]/60 dark:bg-[#14231A] text-center text-[10.5px] font-bold text-[#3C5C47] dark:text-[#9CB0A3]">
                No extras added yet — tap the button below to sprinkle flowers, ferns or mushrooms!
              </div>
            ) : (
              <div className="space-y-1.5">
                {grassExtras.map((slot) => (
                  <div
                    key={slot.id}
                    className={`p-2 rounded-xl border-2 space-y-1.5 transition-colors ${
                      slot.enabled
                        ? 'bg-[#E6F0E4] dark:bg-[#182C20] border-[#2BB673]'
                        : 'bg-[#DCE9D9]/70 dark:bg-[#122018] border-[#365B43]/60 opacity-75'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={slot.enabled}
                        onChange={(e) => updateExtraProp(slot.id, { enabled: e.target.checked }, true)}
                        className="accent-[#2BB673] w-4 h-4 shrink-0 cursor-pointer"
                      />
                      <select
                        value={slot.kind}
                        onChange={(e) =>
                          updateExtraProp(slot.id, { kind: e.target.value as GrassExtraPropKind }, true)
                        }
                        className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-white/90 dark:bg-[#0F1C14] border border-[#365B43] text-[11px] font-bold text-slate-900 dark:text-[#F7F3E9]"
                      >
                        {GRASS_EXTRA_PROP_CATALOG.map((opt) => (
                          <option key={opt.kind} value={opt.kind}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => removeExtraProp(slot.id)}
                        title="Remove extra"
                        className="p-1 rounded-lg text-slate-500 hover:text-rose-600 dark:text-[#9CB0A3] dark:hover:text-rose-400 transition-colors"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>

                    {slot.enabled && (
                      <div className="flex items-center gap-2 pl-6">
                        <span className="text-[9.5px] font-bold text-[#3C5C47] dark:text-[#9CB0A3]">Sparse</span>
                        <input
                          type="range"
                          min={0.15}
                          max={1.45}
                          step={0.05}
                          value={slot.density}
                          onChange={(e) => updateExtraProp(slot.id, { density: Number(e.target.value) })}
                          className="flex-1 accent-[#2BB673]"
                        />
                        <span className="text-[10px] font-black tabular-nums text-[#2BB673] w-8 text-right">
                          {Math.round(slot.density * 100)}%
                        </span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={addExtraProp}
              className="w-full py-2 px-3 rounded-xl border-2 border-[#254230] bg-[#E6F0E4] dark:bg-[#182C20] hover:bg-[#F3C454] hover:text-[#171C18] text-slate-900 dark:text-[#F7F3E9] text-[11px] font-black flex items-center justify-center gap-1.5 transition-colors"
            >
              <Plus size={14} />
              Add Extra Plant or Prop
            </button>
          </div>
        )}

        {/* 5. GRASS UNDERLAYMENT TEXTURE, PATCHY COVERAGE & EDGE LIP */}
        <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-3">
          <FieldLabel text="5. Grass Underlayment &amp; Edge" />
          <p className="text-[10.5px] font-bold text-[#3C5C47] dark:text-[#A4C7B0] leading-snug">
            Controls <strong className="text-slate-900 dark:text-white">ONLY</strong> the ground undertexture beneath the 3D grass (3D grass blades stay 100% lush &amp; dense) — make the ground undercoat patchy &amp; sparse or full cover.
          </p>

          {/* Undertexture Sparse / Patchy <-> Dense / Full Cover */}
          <div className="p-2.5 rounded-xl bg-[#E6F0E4] dark:bg-[#16271C] border-2 border-[#365B43]/70 space-y-2">
            <label className="block space-y-1">
              <div className="flex justify-between items-center text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB]">
                <span>Undertexture Cover (Sparse ↔ Dense)</span>
                <span className="tabular-nums text-[#2BB673]">
                  {(() => {
                    const cov = grassCfg.underlayerCoverage ?? 1.0;
                    const pct = Math.round(cov * 100);
                    if (cov <= 0.02) return '0% · Bare';
                    if (cov < 0.35) return `${pct}% · Sparse`;
                    if (cov < 0.72) return `${pct}% · Patchy`;
                    if (cov < 0.96) return `${pct}% · Lush`;
                    return '100% · Full';
                  })()}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[9.5px] font-bold text-[#3C5C47] dark:text-[#9CB0A3] shrink-0">
                  Sparse / Patchy
                </span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={grassCfg.underlayerCoverage ?? 1.0}
                  onChange={(e) => patchGrass({ underlayerCoverage: Number(e.target.value) })}
                  className="flex-1 accent-[#2BB673]"
                />
                <span className="text-[9.5px] font-bold text-[#3C5C47] dark:text-[#9CB0A3] shrink-0">
                  Dense / Full
                </span>
              </div>
            </label>
            <div className="grid grid-cols-5 gap-1">
              {[
                { label: 'Bare', val: 0 },
                { label: 'Sparse', val: 0.25 },
                { label: 'Patchy', val: 0.52 },
                { label: 'Lush', val: 0.78 },
                { label: 'Full', val: 1.0 },
              ].map((opt) => {
                const active = Math.abs((grassCfg.underlayerCoverage ?? 1.0) - opt.val) < 0.06;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => patchGrass({ underlayerCoverage: opt.val }, true)}
                    className={`py-1 rounded-lg text-[10px] font-black border transition-colors ${
                      active
                        ? 'bg-[#F3C454] border-[#254230] text-[#171C18]'
                        : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43]/70 text-slate-700 dark:text-[#CBE0D2] hover:border-[#F3C454]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Add / Manage Custom Underlayment Texture right in place */}
          <div className="p-2.5 rounded-xl bg-[#E6F0E4] dark:bg-[#16271C] border-2 border-[#365B43]/70">
            <SurfaceTextureControls
              store={store}
              slot="grass"
              title="Underlayment Texture"
              value={currentLevel.sceneryTextures?.grass}
              onChange={(next, recordUndo) =>
                store.updateLevelSceneryTexture('grass', next, recordUndo)
              }
              accent="#2BB673"
            />
          </div>

          {/* 3D Overhanging Grass-to-Dirt Edge Lip */}
          <div className="space-y-2 pt-1 border-t border-[#365B43]/35">
            <label className="flex items-center justify-between text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB] cursor-pointer">
              <span>3D Overhanging Grass Lip</span>
              <input
                type="checkbox"
                checked={grassCfg.underlayerOverhang !== false}
                onChange={(e) => patchGrass({ underlayerOverhang: e.target.checked }, true)}
                className="accent-[#2BB673] w-4 h-4"
              />
            </label>
            <label className="block space-y-0.5">
              <div className="flex justify-between text-[11px] font-bold text-slate-800 dark:text-[#EFE9DB]">
                <span>Overhang Lip Thickness</span>
                <span className="tabular-nums text-[#2BB673]">
                  {Math.round((grassCfg.underlayerThickness ?? 0.88) * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.25}
                max={1.5}
                step={0.05}
                value={grassCfg.underlayerThickness ?? 0.88}
                onChange={(e) => patchGrass({ underlayerThickness: Number(e.target.value) })}
                className="w-full accent-[#2BB673]"
              />
            </label>
            <label className="block space-y-0.5">
              <div className="flex justify-between text-[11px] font-bold text-slate-800 dark:text-[#EFE9DB]">
                <span>Grass-to-Dirt Edge (Smooth Fade ↔ Sharp Lip)</span>
                <span className="tabular-nums text-[#2BB673]">
                  {Math.round((grassCfg.underlayerContrast ?? 0.92) * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.15}
                max={1.5}
                step={0.05}
                value={grassCfg.underlayerContrast ?? 0.92}
                onChange={(e) => patchGrass({ underlayerContrast: Number(e.target.value) })}
                className="w-full accent-[#2BB673]"
              />
            </label>
          </div>
        </div>
      </aside>
    );
  }

  // --- DOMAIN: DIRT, PEBBLES & ROADS ---
  if (domain === 'dirtRoads') {
    const dc: DirtAndRoadConfig = terrain.dirtAndRoadConfig ?? createDefaultDirtAndRoadConfig();
    const roads = terrain.roads ?? [];
    const selectedRoad = roads.find((r) => r.id === store.selectedRoadId) ?? roads[0] ?? null;
    const paintedStrokeCount = terrain.paintedRoadStrokes?.length ?? 0;

    const ROAD_REBUILD_KEYS: ReadonlyArray<keyof DirtAndRoadConfig> = [
      'defaultRoadWidth',
      'defaultRoadRecess',
      'defaultRoadBankAngle',
      'roadRutDepth',
      'roadCenterCrown',
      'edgeRoughness',
      'lockRoadDepth',
      'roadsideScenery',
    ];

    const patchDirt = (label: string, patch: Partial<DirtAndRoadConfig>, recordUndo = false) => {
      const needsRoadRebuild = ROAD_REBUILD_KEYS.some((k) => k in patch);
      store.updateLevel(
        label,
        (lvl) => {
          const base = lvl.terrain ?? createInitialTerrain();
          const nextTerrain = {
            ...base,
            dirtAndRoadConfig: {
              ...(base.dirtAndRoadConfig ?? createDefaultDirtAndRoadConfig()),
              ...patch,
            },
          };
          return {
            ...lvl,
            terrain:
              needsRoadRebuild && (nextTerrain.paintedRoadStrokes?.length ?? 0) > 0
                ? rebuildPaintedRoadsOnTerrain(nextTerrain)
                : nextTerrain,
          };
        },
        recordUndo
      );
    };

    const handleClearAllRoads = () => {
      store.updateLevel(
        'clear painted roads',
        (lvl) => ({
          ...lvl,
          terrain: clearAllPaintedRoads(lvl.terrain ?? createInitialTerrain()),
        }),
        true
      );
    };

    const patchRoad = (_label: string, patch: Partial<RoadSpline>, recordUndo = false, reapply = false) => {
      if (!selectedRoad) return;
      store.updateRoadSpline(selectedRoad.id, patch, reapply, recordUndo);
    };

    const roadsideSlots = resolveRoadsideScenery(dc);
    const updateRoadsideSlot = (
      slotId: string,
      patch: Partial<RoadsideScenerySlot>,
      recordUndo = false
    ) => {
      const next = roadsideSlots.map((slot) =>
        slot.id === slotId ? { ...slot, ...patch } : slot
      );
      patchDirt('update roadside scenery', { roadsideScenery: next }, recordUndo);
    };
    const addRoadsideSlot = () => {
      const next: RoadsideScenerySlot[] = [
        ...roadsideSlots,
        {
          id: `rs-${Date.now().toString(36)}`,
          enabled: true,
          kind: 'ferns',
          density: 0.5,
        },
      ];
      patchDirt('add roadside scenery row', { roadsideScenery: next }, true);
    };
    const removeRoadsideSlot = (slotId: string) => {
      if (roadsideSlots.length <= 1) return;
      patchDirt(
        'remove roadside scenery row',
        { roadsideScenery: roadsideSlots.filter((s) => s.id !== slotId) },
        true
      );
    };

    const scratchRoadPatch: Partial<DirtAndRoadConfig> = {
      lockRoadDepth: true,
      defaultRoadWidth: 3.0,
      defaultRoadRecess: 0.24,
      defaultRoadBankAngle: 0.45,
      roadRutDepth: 0,
      roadCenterCrown: 0,
      heroColor: '#78553C',
      secondaryColor: '#563B28',
      shoreEarthColor: '#5E422E',
      heroAltitudeMix: 0.55,
      secondaryAltitudeMix: 0.45,
      shoreAltitudeMix: 0.35,
      edgeRoughness: 0.55,
      surfaceTextureStyle: 'smooth',
      noiseKind: 'fineLoam',
      noiseContrast: 0.5,
      bumpStrength: 0.55,
      degradeAmount: 0.2,
      roadPuddleObjectsEnabled: false,
      puddleDensity: 0,
      puddleScale: 0.9,
      roadPebblesEnabled: false,
      pebblePlacement: 'random',
      pebbleDensity: 0.45,
      pebbleSpread: 0.6,
      pebbleShapeRandomness: 0.6,
      pebbleColor: '#8B877E',
      pebbleHueVariance: 0.3,
      roadGrassClumpsEnabled: false,
      roadGrassPlacement: 'middle',
      roadGrassDensity: 0.45,
      roadGrassSpread: 0.5,
      roadGrassShapeRandomness: 0.6,
      roadGrassColor: '#5E8B3D',
      roadGrassHueVariance: 0.3,
      roadsideScenery: [
        { id: 'rs-weeds', enabled: false, kind: 'weeds', density: 0.55 },
        { id: 'rs-grass', enabled: false, kind: 'grass', density: 0.65 },
        { id: 'rs-flowers', enabled: false, kind: 'flowers', density: 0.45 },
        { id: 'rs-rocks', enabled: false, kind: 'rocks', density: 0.35 },
      ],
    };

    const roadPresets: { label: string; subtitle: string; patch: Partial<DirtAndRoadConfig> }[] = [
      {
        label: 'Forest Footpath',
        subtitle: 'Middle grass tufts, flowers & rocks',
        patch: {
          lockRoadDepth: true,
          defaultRoadWidth: 2.6,
          defaultRoadRecess: 0.24,
          defaultRoadBankAngle: 0.28,
          roadRutDepth: 0.22,
          roadCenterCrown: 0.42,
          heroColor: '#6D4B33',
          secondaryColor: '#4A3120',
          shoreEarthColor: '#563926',
          heroAltitudeMix: 0.52,
          secondaryAltitudeMix: 0.55,
          shoreAltitudeMix: 0.4,
          edgeRoughness: 0.82,
          surfaceTextureStyle: 'bumpy',
          noiseKind: 'fineLoam',
          noiseContrast: 0.64,
          bumpStrength: 0.64,
          degradeAmount: 0.4,
          roadPuddleObjectsEnabled: false,
          puddleDensity: 0.06,
          puddleScale: 0.85,
          roadPebblesEnabled: true,
          pebblePlacement: 'random',
          pebbleDensity: 0.52,
          pebbleSpread: 0.72,
          pebbleShapeRandomness: 0.7,
          pebbleColor: '#7C7369',
          pebbleHueVariance: 0.35,
          roadGrassClumpsEnabled: true,
          roadGrassPlacement: 'middle',
          roadGrassDensity: 0.62,
          roadGrassSpread: 0.54,
          roadGrassShapeRandomness: 0.72,
          roadGrassColor: '#4E7C36',
          roadGrassHueVariance: 0.36,
          roadsideScenery: [
            { id: 'rs-weeds', enabled: true, kind: 'ferns', density: 0.74 },
            { id: 'rs-grass', enabled: true, kind: 'grass', density: 0.76 },
            { id: 'rs-flowers', enabled: true, kind: 'flowers', density: 0.62 },
            { id: 'rs-rocks', enabled: true, kind: 'rocks', density: 0.38 },
          ],
        },
      },
      {
        label: 'Country Wagon Track',
        subtitle: 'Twin ruts, grassy crown, wild verges',
        patch: {
          lockRoadDepth: true,
          defaultRoadWidth: 3.6,
          defaultRoadRecess: 0.42,
          defaultRoadBankAngle: 0.54,
          roadRutDepth: 0.72,
          roadCenterCrown: 0.68,
          heroColor: '#7A563C',
          secondaryColor: '#543925',
          shoreEarthColor: '#5C3F2C',
          heroAltitudeMix: 0.58,
          secondaryAltitudeMix: 0.48,
          shoreAltitudeMix: 0.32,
          edgeRoughness: 0.72,
          surfaceTextureStyle: 'grooved',
          noiseKind: 'fineLoam',
          noiseContrast: 0.64,
          bumpStrength: 0.68,
          degradeAmount: 0.36,
          roadPuddleObjectsEnabled: true,
          puddleDensity: 0.16,
          puddleScale: 0.9,
          roadPebblesEnabled: true,
          pebblePlacement: 'random',
          pebbleDensity: 0.55,
          pebbleSpread: 0.64,
          pebbleShapeRandomness: 0.65,
          pebbleColor: '#847B71',
          pebbleHueVariance: 0.32,
          roadGrassClumpsEnabled: true,
          roadGrassPlacement: 'middle',
          roadGrassDensity: 0.82,
          roadGrassSpread: 0.48,
          roadGrassShapeRandomness: 0.65,
          roadGrassColor: '#5F8F3D',
          roadGrassHueVariance: 0.34,
          roadsideScenery: [
            { id: 'rs-weeds', enabled: true, kind: 'weeds', density: 0.78 },
            { id: 'rs-grass', enabled: true, kind: 'grass', density: 0.82 },
            { id: 'rs-flowers', enabled: true, kind: 'flowers', density: 0.42 },
            { id: 'rs-rocks', enabled: true, kind: 'rocks', density: 0.28 },
          ],
        },
      },
      {
        label: 'Muddy Rutted Trail',
        subtitle: 'Deep ruts, wet pools, dark mud',
        patch: {
          lockRoadDepth: true,
          defaultRoadWidth: 3.4,
          defaultRoadRecess: 0.56,
          defaultRoadBankAngle: 0.74,
          roadRutDepth: 0.9,
          roadCenterCrown: 0.58,
          heroColor: '#5B3D27',
          secondaryColor: '#3B2516',
          shoreEarthColor: '#462E1D',
          heroAltitudeMix: 0.4,
          secondaryAltitudeMix: 0.68,
          shoreAltitudeMix: 0.62,
          edgeRoughness: 0.76,
          surfaceTextureStyle: 'puddles',
          noiseKind: 'patchy',
          noiseContrast: 0.74,
          bumpStrength: 0.72,
          degradeAmount: 0.56,
          roadPuddleObjectsEnabled: true,
          puddleDensity: 0.92,
          puddleScale: 1.15,
          roadPebblesEnabled: true,
          pebblePlacement: 'random',
          pebbleDensity: 0.48,
          pebbleSpread: 0.65,
          pebbleShapeRandomness: 0.64,
          pebbleColor: '#665E56',
          pebbleHueVariance: 0.28,
          roadGrassClumpsEnabled: true,
          roadGrassPlacement: 'middle',
          roadGrassDensity: 0.58,
          roadGrassSpread: 0.45,
          roadGrassShapeRandomness: 0.7,
          roadGrassColor: '#4D7531',
          roadGrassHueVariance: 0.3,
          roadsideScenery: [
            { id: 'rs-weeds', enabled: true, kind: 'weeds', density: 0.88 },
            { id: 'rs-grass', enabled: true, kind: 'reeds', density: 0.62 },
            { id: 'rs-flowers', enabled: false, kind: 'flowers', density: 0.25 },
            { id: 'rs-rocks', enabled: true, kind: 'rocks', density: 0.38 },
          ],
        },
      },
      {
        label: 'Gravel Village Lane',
        subtitle: 'Crisp bank, packed fine pebbles',
        patch: {
          lockRoadDepth: true,
          defaultRoadWidth: 4.0,
          defaultRoadRecess: 0.28,
          defaultRoadBankAngle: 0.82,
          roadRutDepth: 0.16,
          roadCenterCrown: 0.24,
          heroColor: '#8A735A',
          secondaryColor: '#67533F',
          shoreEarthColor: '#6E5A45',
          heroAltitudeMix: 0.64,
          secondaryAltitudeMix: 0.42,
          shoreAltitudeMix: 0.26,
          edgeRoughness: 0.34,
          surfaceTextureStyle: 'rocky',
          noiseKind: 'rockyGritty',
          noiseContrast: 0.7,
          bumpStrength: 0.82,
          degradeAmount: 0.24,
          roadPuddleObjectsEnabled: false,
          puddleDensity: 0.05,
          puddleScale: 0.8,
          roadPebblesEnabled: true,
          pebblePlacement: 'random',
          pebbleDensity: 1.25,
          pebbleSpread: 0.78,
          pebbleShapeRandomness: 0.68,
          pebbleColor: '#958E85',
          pebbleHueVariance: 0.38,
          roadGrassClumpsEnabled: false,
          roadGrassPlacement: 'middle',
          roadGrassDensity: 0.15,
          roadGrassSpread: 0.4,
          roadGrassShapeRandomness: 0.5,
          roadGrassColor: '#669442',
          roadGrassHueVariance: 0.24,
          roadsideScenery: [
            { id: 'rs-weeds', enabled: false, kind: 'weeds', density: 0.3 },
            { id: 'rs-grass', enabled: true, kind: 'grass', density: 0.55 },
            { id: 'rs-flowers', enabled: true, kind: 'flowers', density: 0.68 },
            { id: 'rs-rocks', enabled: true, kind: 'rocks', density: 0.38 },
          ],
        },
      },
      {
        label: 'Dry Canyon Track',
        subtitle: 'Sharp cut, dusty ochre, rock verges',
        patch: {
          lockRoadDepth: true,
          defaultRoadWidth: 3.4,
          defaultRoadRecess: 0.48,
          defaultRoadBankAngle: 0.88,
          roadRutDepth: 0.52,
          roadCenterCrown: 0.36,
          heroColor: '#9C6C49',
          secondaryColor: '#734C30',
          shoreEarthColor: '#7A5337',
          heroAltitudeMix: 0.72,
          secondaryAltitudeMix: 0.44,
          shoreAltitudeMix: 0.22,
          edgeRoughness: 0.88,
          surfaceTextureStyle: 'rocky',
          noiseKind: 'crackedEarth',
          noiseContrast: 0.82,
          bumpStrength: 0.8,
          degradeAmount: 0.45,
          roadPuddleObjectsEnabled: false,
          puddleDensity: 0,
          puddleScale: 0.8,
          roadPebblesEnabled: true,
          pebblePlacement: 'middle',
          pebbleDensity: 0.92,
          pebbleSpread: 0.62,
          pebbleShapeRandomness: 0.76,
          pebbleColor: '#9B8773',
          pebbleHueVariance: 0.34,
          roadGrassClumpsEnabled: false,
          roadGrassPlacement: 'middle',
          roadGrassDensity: 0.18,
          roadGrassSpread: 0.45,
          roadGrassShapeRandomness: 0.6,
          roadGrassColor: '#858B43',
          roadGrassHueVariance: 0.35,
          roadsideScenery: [
            { id: 'rs-weeds', enabled: true, kind: 'weeds', density: 0.35 },
            { id: 'rs-grass', enabled: false, kind: 'grass', density: 0.25 },
            { id: 'rs-flowers', enabled: false, kind: 'flowers', density: 0.15 },
            { id: 'rs-rocks', enabled: true, kind: 'rocks', density: 0.78 },
          ],
        },
      },
      {
        label: 'Overgrown Woodland',
        subtitle: 'Lush middle turf & dense wildflowers',
        patch: {
          lockRoadDepth: true,
          defaultRoadWidth: 2.8,
          defaultRoadRecess: 0.26,
          defaultRoadBankAngle: 0.3,
          roadRutDepth: 0.46,
          roadCenterCrown: 0.76,
          heroColor: '#704E35',
          secondaryColor: '#4E3422',
          shoreEarthColor: '#573B27',
          heroAltitudeMix: 0.5,
          secondaryAltitudeMix: 0.52,
          shoreAltitudeMix: 0.38,
          edgeRoughness: 0.9,
          surfaceTextureStyle: 'grooved',
          noiseKind: 'patchy',
          noiseContrast: 0.66,
          bumpStrength: 0.64,
          degradeAmount: 0.44,
          roadPuddleObjectsEnabled: true,
          puddleDensity: 0.18,
          puddleScale: 0.85,
          roadPebblesEnabled: true,
          pebblePlacement: 'middle',
          pebbleDensity: 0.42,
          pebbleSpread: 0.52,
          pebbleShapeRandomness: 0.68,
          pebbleColor: '#7D766D',
          pebbleHueVariance: 0.32,
          roadGrassClumpsEnabled: true,
          roadGrassPlacement: 'middle',
          roadGrassDensity: 1.15,
          roadGrassSpread: 0.54,
          roadGrassShapeRandomness: 0.76,
          roadGrassColor: '#589038',
          roadGrassHueVariance: 0.4,
          roadsideScenery: [
            { id: 'rs-weeds', enabled: true, kind: 'weeds', density: 0.95 },
            { id: 'rs-grass', enabled: true, kind: 'grass', density: 0.92 },
            { id: 'rs-flowers', enabled: true, kind: 'flowers', density: 0.85 },
            { id: 'rs-rocks', enabled: true, kind: 'mushrooms', density: 0.45 },
          ],
        },
      },
    ];

    const surfaceStyles: { id: RoadSurfaceTextureStyle; label: string }[] = [
      { id: 'smooth', label: 'Smooth' },
      { id: 'grooved', label: 'Grooved' },
      { id: 'bumpy', label: 'Bumpy' },
      { id: 'puddles', label: 'Puddles' },
      { id: 'rocky', label: 'Rocky' },
    ];

    const roadsideKindOptions: { value: RoadsideSceneryKind; label: string }[] = [
      { value: 'weeds', label: 'Weeds' },
      { value: 'grass', label: 'Long Grass' },
      { value: 'flowers', label: 'Flowers' },
      { value: 'rocks', label: 'Large Rocks' },
      { value: 'ferns', label: 'Ferns' },
      { value: 'bushes', label: 'Bushes' },
      { value: 'berryBush', label: 'Berry Bushes' },
      { value: 'reeds', label: 'Reeds' },
      { value: 'mushrooms', label: 'Mushrooms' },
      { value: 'broadleaf', label: 'Broadleaf' },
      ...(store.customAssets.length > 0 ? [{ value: 'custom' as RoadsideSceneryKind, label: 'Custom Asset' }] : []),
    ];

    const lockDepthOn = dc.lockRoadDepth !== false;
    const activeSurfaceStyle: RoadSurfaceTextureStyle = dc.surfaceTextureStyle ?? 'grooved';
    const roadPuddlesOn = dc.roadPuddleObjectsEnabled !== false;
    const roadPebblesOn = dc.roadPebblesEnabled !== false;
    const roadGrassOn = dc.roadGrassClumpsEnabled !== false;
    const pebblePlacement: RoadObjectPlacement = dc.pebblePlacement ?? 'random';
    const grassPlacement: RoadObjectPlacement = dc.roadGrassPlacement ?? 'middle';
    const liveRoadWidth = dc.defaultRoadWidth ?? 3.0;

    return (
      <aside
        onPointerDownCapture={(e) => publishGuidanceFromControlEvent(e, controlHintBadge)}
        onFocusCapture={(e) => publishGuidanceFromControlEvent(e, controlHintBadge)}
        className={asideScrollClass}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Route size={16} className="text-[#C2854E]" />
            <h2 className="text-sm font-extrabold">Road &amp; Trail Maker</h2>
          </div>
          {paintedStrokeCount > 0 && (
            <button
              type="button"
              onClick={handleClearAllRoads}
              className="flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-600 dark:text-rose-400 text-[10px] font-bold transition"
              title="Erase all painted roads and restore underlying ground"
            >
              <Trash2 size={11} /> Clear Roads
            </button>
          )}
        </div>

        {/* Paint & Erase Road Action Bar */}
        <div className="space-y-1.5">
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => {
                setTool('terrain');
                setBrush('paintRoad');
              }}
              className={`py-2 px-2.5 rounded-xl text-[11px] font-extrabold border flex items-center justify-center gap-1.5 transition ${
                activeTool === 'terrain' && brush === 'paintRoad'
                  ? 'bg-[#C2854E] border-[#C2854E] text-white shadow-sm'
                  : 'bg-slate-100 dark:bg-[#1F2430] border-transparent hover:border-[#C2854E]/50'
              }`}
            >
              <Paintbrush size={13} /> Paint Road
            </button>
            <button
              type="button"
              onClick={() => {
                setTool('terrain');
                setBrush('eraseRoad');
              }}
              className={`py-2 px-2.5 rounded-xl text-[11px] font-extrabold border flex items-center justify-center gap-1.5 transition ${
                activeTool === 'terrain' && brush === 'eraseRoad'
                  ? 'bg-rose-600 border-rose-600 text-white shadow-sm'
                  : 'bg-slate-100 dark:bg-[#1F2430] border-transparent hover:border-rose-500/50'
              }`}
            >
              <Eraser size={13} /> Erase Road
            </button>
          </div>
          {setBridgePickActive && (
            <div className="p-2 rounded-xl border border-amber-500/30 bg-amber-50/70 dark:bg-amber-950/20 space-y-1.5">
              <div className="flex items-center justify-between gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const next = !bridgePickActive;
                    setBridgePickActive(next);
                    setBridgeAnchorStart?.(null);
                    if (next) setTool('move');
                  }}
                  className={`flex-1 py-1.5 px-2.5 rounded-lg text-[11px] font-extrabold border transition ${
                    bridgePickActive
                      ? 'bg-amber-600 border-amber-600 text-white shadow-sm'
                      : 'bg-white/90 dark:bg-[#1F2430] border-amber-500/40 text-amber-900 dark:text-amber-200 hover:border-amber-500'
                  }`}
                >
                  {bridgePickActive ? 'Cancel Tap-to-Bridge' : 'Tap 2 Peaks → Bridge'}
                </button>
              </div>
              <div className="grid grid-cols-5 gap-1">
                {(
                  [
                    ['ropeSlatBridge', 'Rope'],
                    ['timberFootbridge', 'Timber'],
                    ['stoneArchBridge', 'Stone'],
                    ['coveredWoodBridge', 'Covered'],
                    ['logCrossingBridge', 'Log'],
                  ] as const
                ).map(([id, lbl]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setBridgePickKind?.(id)}
                    className={`py-1 rounded-md text-[10px] font-bold border transition ${
                      bridgePickKind === id
                        ? 'bg-amber-600 border-amber-600 text-white'
                        : 'bg-white/80 dark:bg-[#1F2430] border-transparent text-slate-700 dark:text-slate-300 hover:border-amber-500/40'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              {bridgePickActive && (
                <div className="text-[10px] font-semibold text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2">
                  <span>
                    {bridgeAnchorStart
                      ? 'Peak 1 anchored — tap Peak 2 to span bridge!'
                      : 'Tap Peak / Bank 1 in the 3D world...'}
                  </span>
                  {bridgeAnchorStart && (
                    <button
                      type="button"
                      onClick={() => setBridgeAnchorStart?.(null)}
                      className="underline font-bold"
                    >
                      Reset
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
          <div className="grid grid-cols-2 gap-1">
            {(
              [
                ['paintDirt', 'Paint Loose Dirt'],
                ['paintCobble', 'Paint Cobble'],
              ] as const
            ).map(([id, lbl]) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setTool('terrain');
                  setBrush(id);
                }}
                className={`py-1 rounded-lg text-[10px] font-bold border ${
                  activeTool === 'terrain' && brush === id
                    ? 'bg-slate-700 border-slate-700 text-white'
                    : 'bg-slate-100 dark:bg-[#1F2430] border-transparent text-slate-600 dark:text-slate-300'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        {/* STEP 1: START FROM SCRATCH OR PICK A PRESET */}
        <div className="p-3 rounded-2xl bg-slate-100 dark:bg-[#1F2430] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <FieldLabel text="1. Start Style (Presets or Scratch)" />
            <button
              type="button"
              onClick={() => {
                patchDirt('start road from scratch', scratchRoadPatch, true);
                setTool('terrain');
                setBrush('paintRoad');
              }}
              className="flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-[#171A23] border border-slate-300/70 dark:border-white/15 hover:border-[#C2854E] text-[10px] font-extrabold transition shrink-0"
              title="Clear selections to a bare road so you can tick and build every detail from scratch"
            >
              <RotateCcw size={10} /> Start from Scratch
            </button>
          </div>
          <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
            {paintedStrokeCount > 0
              ? 'Presets & every control below update your painted road live—or paint more roads with these settings.'
              : 'Pick a preset or Start from Scratch, tick your options below, then paint your finished road in one go.'}
          </p>
          <div className="grid grid-cols-2 gap-1.5">
            {roadPresets.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  patchDirt(`apply ${p.label}`, p.patch, true);
                  setTool('terrain');
                  setBrush('paintRoad');
                }}
                className="px-2 py-1.5 rounded-xl bg-white dark:bg-[#171A23] text-left hover:border-[#C2854E] border border-transparent transition"
              >
                <div className="text-[10px] font-extrabold leading-tight">{p.label}</div>
                <div className="text-[9px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
                  {p.subtitle}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* STEP 2: ROAD SHAPE & CROSS-SECTION (LIVE WIDTH, DEPTH, EDGE ANGLE, RUTS & CROWN) */}
        <div className="p-3 rounded-2xl bg-slate-100 dark:bg-[#1F2430] space-y-2.5">
          <FieldLabel text="2. Road Shape &amp; Size (Live)" />
          <RoadCrossSectionPreview
            config={dc}
            onChange={(patch, recordUndo) => patchDirt('adjust road cross-section', patch, recordUndo)}
          />

          <label className="block space-y-0.5">
            <div className="flex justify-between text-[11px] font-semibold">
              <span>Road Width (Thin ↔ Wide)</span>
              <span className="tabular-nums text-slate-500">
                {(liveRoadWidth * 2).toFixed(1)}m
              </span>
            </div>
            <input
              type="range"
              min={1.4}
              max={8.0}
              step={0.1}
              value={liveRoadWidth}
              onChange={(e) => {
                const nextW = Number(e.target.value);
                patchDirt('adjust road width', { defaultRoadWidth: nextW });
                setBrushRadius(Math.max(2, Math.round(nextW * 2) / 2));
              }}
              className="w-full accent-[#C2854E]"
            />
            <div className="flex justify-between text-[9px] text-slate-400">
              <span>Narrow Trail</span>
              <span>Wide Road</span>
            </div>
          </label>

          <label className="block space-y-0.5">
            <div className="flex justify-between text-[11px] font-semibold">
              <span>Road Depth (Shallow ↔ Deep)</span>
              <span className="tabular-nums text-slate-500">
                {(dc.defaultRoadRecess ?? 0.34).toFixed(2)}m
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1.1}
              step={0.02}
              value={dc.defaultRoadRecess ?? 0.34}
              onChange={(e) => patchDirt('adjust road depth', { defaultRoadRecess: Number(e.target.value) })}
              className="w-full accent-[#C2854E]"
            />
          </label>

          <button
            type="button"
            onClick={() =>
              patchDirt('toggle lock road depth', { lockRoadDepth: !lockDepthOn }, true)
            }
            className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition ${
              lockDepthOn
                ? 'bg-amber-500/15 border-amber-500/60 text-amber-800 dark:text-amber-300'
                : 'bg-white dark:bg-[#171A23] border-slate-300/60 dark:border-white/10 text-slate-600 dark:text-slate-300'
            }`}
          >
            <span className="flex items-center gap-1.5">
              {lockDepthOn ? <Lock size={13} /> : <Unlock size={13} />}
              <span>{lockDepthOn ? 'Depth Locked (Uniform Road)' : 'Depth Unlocked'}</span>
            </span>
            <span className="text-[10px] uppercase tracking-wider font-extrabold">
              {lockDepthOn ? 'ON' : 'OFF'}
            </span>
          </button>

          <label className="block space-y-0.5">
            <div className="flex justify-between text-[11px] font-semibold">
              <span>Edge Shape</span>
              <span className="tabular-nums text-slate-500">
                {(dc.defaultRoadBankAngle ?? 0.48) < 0.33
                  ? 'Subtle Taper'
                  : (dc.defaultRoadBankAngle ?? 0.48) > 0.68
                  ? 'Sharp Drop'
                  : 'Medium Bank'}{' '}
                ({Math.round((dc.defaultRoadBankAngle ?? 0.48) * 100)}%)
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={dc.defaultRoadBankAngle ?? 0.48}
              onChange={(e) => patchDirt('adjust road edge shape', { defaultRoadBankAngle: Number(e.target.value) })}
              className="w-full accent-[#F59E0B]"
            />
            <div className="flex justify-between text-[9px] text-slate-400">
              <span>Subtle Taper</span>
              <span>Sharp Drop</span>
            </div>
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-0.5">
              <div className="flex justify-between text-[10px] font-semibold">
                <span>Wheel Ruts</span>
                <span className="tabular-nums text-slate-500">
                  {Math.round((dc.roadRutDepth ?? 0.42) * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={dc.roadRutDepth ?? 0.42}
                onChange={(e) => patchDirt('adjust wheel ruts', { roadRutDepth: Number(e.target.value) })}
                className="w-full accent-[#EA580C]"
              />
            </label>
            <label className="block space-y-0.5">
              <div className="flex justify-between text-[10px] font-semibold">
                <span>Center Crown</span>
                <span className="tabular-nums text-slate-500">
                  {Math.round((dc.roadCenterCrown ?? 0.45) * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={dc.roadCenterCrown ?? 0.45}
                onChange={(e) => patchDirt('adjust center crown', { roadCenterCrown: Number(e.target.value) })}
                className="w-full accent-[#10B981]"
              />
            </label>
          </div>
        </div>

        {/* STEP 3: DIRT TYPE (Color & Texture) */}
        <div className="p-3 rounded-2xl bg-slate-100 dark:bg-[#1F2430] space-y-2.5">
          <FieldLabel text="3. Road Color &amp; Texture" />

          {/* Hero / Deep / Shore Colors */}
          <div className="grid grid-cols-3 gap-1.5">
            <label className="flex items-center justify-between px-2 py-1.5 rounded-xl bg-white dark:bg-[#171A23] text-[10px] font-semibold">
              <span>Hero</span>
              <input
                type="color"
                value={dc.heroColor}
                onChange={(e) => patchDirt('dirt hero color', { heroColor: e.target.value })}
                className="w-5 h-5 rounded border-0 bg-transparent cursor-pointer"
              />
            </label>
            <label className="flex items-center justify-between px-2 py-1.5 rounded-xl bg-white dark:bg-[#171A23] text-[10px] font-semibold">
              <span>Deep</span>
              <input
                type="color"
                value={dc.secondaryColor}
                onChange={(e) => patchDirt('dirt deep color', { secondaryColor: e.target.value })}
                className="w-5 h-5 rounded border-0 bg-transparent cursor-pointer"
              />
            </label>
            <label className="flex items-center justify-between px-2 py-1.5 rounded-xl bg-white dark:bg-[#171A23] text-[10px] font-semibold">
              <span>Shore</span>
              <input
                type="color"
                value={dc.shoreEarthColor ?? '#5C3E2B'}
                onChange={(e) => patchDirt('dirt shore color', { shoreEarthColor: e.target.value })}
                className="w-5 h-5 rounded border-0 bg-transparent cursor-pointer"
              />
            </label>
          </div>

          {/* Altitude Color Mix Sliders */}
          <div className="p-2 rounded-xl bg-white/70 dark:bg-[#171A23]/80 space-y-1.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Color Altitude Mix
            </div>
            {(
              [
                { key: 'heroAltitudeMix', label: 'Hero Altitude', fallback: 0.55 },
                { key: 'secondaryAltitudeMix', label: 'Deep Altitude', fallback: 0.45 },
                { key: 'shoreAltitudeMix', label: 'Shore Altitude', fallback: 0.35 },
              ] as const
            ).map((s) => {
              const val = typeof dc[s.key] === 'number' ? (dc[s.key] as number) : s.fallback;
              return (
                <label key={s.key} className="block space-y-0.5">
                  <div className="flex justify-between text-[10px] font-semibold">
                    <span>{s.label}</span>
                    <span className="tabular-nums text-slate-500">{Math.round(val * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={val}
                    onChange={(e) => patchDirt(`adjust ${s.label}`, { [s.key]: Number(e.target.value) })}
                    className="w-full accent-[#C2854E]"
                  />
                </label>
              );
            })}
          </div>

          {/* Fine Detailed Edge Roughness */}
          <label className="block space-y-0.5">
            <div className="flex justify-between text-[11px] font-semibold">
              <span>Color Edge Line</span>
              <span className="tabular-nums text-slate-500">
                {(dc.edgeRoughness ?? 0.62) < 0.25
                  ? 'Smooth'
                  : (dc.edgeRoughness ?? 0.62) > 0.72
                  ? 'Fine Debris'
                  : 'Natural'}{' '}
                ({Math.round((dc.edgeRoughness ?? 0.62) * 100)}%)
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={dc.edgeRoughness ?? 0.62}
              onChange={(e) => patchDirt('adjust edge roughness', { edgeRoughness: Number(e.target.value) })}
              className="w-full accent-[#C2854E]"
            />
            <div className="flex justify-between text-[9px] text-slate-400">
              <span>Smooth</span>
              <span>Fine Rough Debris</span>
            </div>
          </label>

          {/* Road Surface Texture Style Buttons */}
          <div className="space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Texture Style (Surface Only)
            </div>
            <div className="grid grid-cols-5 gap-1">
              {surfaceStyles.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => patchDirt(`road texture ${st.label}`, { surfaceTextureStyle: st.id }, true)}
                  className={`py-1.5 rounded-lg text-[9.5px] font-bold border transition ${
                    activeSurfaceStyle === st.id
                      ? 'bg-[#C2854E] border-[#C2854E] text-white'
                      : 'bg-white dark:bg-[#171A23] border-transparent text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>

          <select
            value={dc.noiseKind}
            onChange={(e) => patchDirt('dirt noise kind', { noiseKind: e.target.value as DirtNoiseKind }, true)}
            className="w-full px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#171A23] text-xs font-semibold"
          >
            <option value="fineLoam">Grain: Fine Loam Soil</option>
            <option value="crackedEarth">Grain: Cracked Dry Earth</option>
            <option value="rockyGritty">Grain: Rocky Gritty Grit</option>
            <option value="patchy">Grain: Patchy Wild Trail</option>
          </select>

          {[
            { key: 'noiseContrast', label: 'Color Mix Contrast', min: 0, max: 1, fallback: 0.56 },
            { key: 'bumpStrength', label: 'Soil & Pebble Relief', min: 0, max: 1, fallback: 0.65 },
            { key: 'degradeAmount', label: 'Ground Weathering', min: 0, max: 1, fallback: 0.34 },
          ].map((s) => {
            const raw = (dc as unknown as Record<string, number | undefined>)[s.key];
            const val = typeof raw === 'number' ? raw : s.fallback;
            return (
              <label key={s.key} className="block space-y-0.5">
                <div className="flex justify-between text-[11px] font-semibold">
                  <span>{s.label}</span>
                  <span className="tabular-nums text-slate-500">{Math.round(val * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={s.min}
                  max={s.max}
                  step={0.05}
                  value={val}
                  onChange={(e) => patchDirt(`adjust ${s.label}`, { [s.key]: Number(e.target.value) })}
                  className="w-full accent-[#C2854E]"
                />
              </label>
            );
          })}
        </div>

        {/* STEP 4: ROADSIDE SCENERY */}
        <div className="p-3 rounded-2xl bg-slate-100 dark:bg-[#1F2430] space-y-2">
          <div className="flex items-center justify-between">
            <FieldLabel text="4. Roadside Scenery (Live)" />
            <button
              type="button"
              onClick={addRoadsideSlot}
              className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white dark:bg-[#171A23] text-[10px] font-bold hover:text-[#C2854E]"
            >
              <Plus size={11} /> Add
            </button>
          </div>
          <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
            Tick before painting—or toggle &amp; slide after painting to hide, reveal, or thicken roadside objects live.
          </p>

          <div className="space-y-1.5">
            {roadsideSlots.map((slot) => (
              <div
                key={slot.id}
                className={`p-2 rounded-xl bg-white dark:bg-[#171A23] space-y-1.5 border ${
                  slot.enabled ? 'border-[#C2854E]/40' : 'border-transparent opacity-65'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={slot.enabled}
                    onChange={(e) => updateRoadsideSlot(slot.id, { enabled: e.target.checked }, true)}
                    className="w-3.5 h-3.5 accent-[#C2854E] rounded cursor-pointer shrink-0"
                  />
                  <select
                    value={slot.kind}
                    onChange={(e) =>
                      updateRoadsideSlot(
                        slot.id,
                        { kind: e.target.value as RoadsideSceneryKind },
                        true
                      )
                    }
                    className="w-[96px] px-1.5 py-1 rounded-lg bg-slate-100 dark:bg-[#1F2430] text-[10px] font-bold shrink-0"
                  >
                    {roadsideKindOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <div className="flex-1 flex flex-col min-w-0">
                    <div className="flex justify-between text-[9px] text-slate-400 font-semibold">
                      <span>Sparse</span>
                      <span className="tabular-nums text-slate-500 dark:text-slate-300">
                        {Math.round(slot.density * 100)}%
                      </span>
                      <span>Dense</span>
                    </div>
                    <input
                      type="range"
                      min={0.05}
                      max={1.5}
                      step={0.05}
                      disabled={!slot.enabled}
                      value={slot.density}
                      onChange={(e) =>
                        updateRoadsideSlot(slot.id, { density: Number(e.target.value) })
                      }
                      className="w-full accent-[#10B981] disabled:opacity-40"
                    />
                  </div>
                  {roadsideSlots.length > 4 && (
                    <button
                      type="button"
                      onClick={() => removeRoadsideSlot(slot.id)}
                      className="p-1 text-slate-400 hover:text-rose-500 shrink-0"
                      title="Remove row"
                    >
                      <Trash2 size={11} />
                    </button>
                  )}
                </div>
                {slot.kind === 'custom' && store.customAssets.length > 0 && (
                  <select
                    value={slot.customAssetId ?? ''}
                    onChange={(e) =>
                      updateRoadsideSlot(
                        slot.id,
                        { customAssetId: e.target.value || undefined },
                        true
                      )
                    }
                    className="w-full px-2 py-1 rounded-lg bg-slate-100 dark:bg-[#1F2430] text-[10px] font-semibold"
                  >
                    <option value="">Select custom asset…</option>
                    {store.customAssets.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({a.category})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* STEP 5: ON-ROAD SURFACE 3D OBJECTS */}
        <div className="p-3 rounded-2xl bg-slate-100 dark:bg-[#1F2430] space-y-2.5">
          <FieldLabel text="5. On-Road Surface Objects (Live)" />

          {/* 3A. Actual Water Puddles */}
          <div className="p-2.5 rounded-xl bg-white dark:bg-[#171A23] space-y-2">
            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-[11px] font-extrabold">Water Puddles</span>
              <input
                type="checkbox"
                checked={roadPuddlesOn}
                onChange={(e) =>
                  patchDirt('toggle road puddles', { roadPuddleObjectsEnabled: e.target.checked }, true)
                }
                className="w-3.5 h-3.5 accent-[#3B82F6] cursor-pointer"
              />
            </label>
            {roadPuddlesOn && (
              <>
                <label className="block space-y-0.5">
                  <div className="flex justify-between text-[10px] font-semibold">
                    <span>Puddle Density</span>
                    <span className="tabular-nums text-slate-500">
                      {Math.round((dc.puddleDensity ?? 0) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1.2}
                    step={0.05}
                    value={dc.puddleDensity ?? 0}
                    onChange={(e) =>
                      patchDirt('adjust puddle density', { puddleDensity: Number(e.target.value) })
                    }
                    className="w-full accent-[#3B82F6]"
                  />
                </label>
                <label className="block space-y-0.5">
                  <div className="flex justify-between text-[10px] font-semibold">
                    <span>Puddle Size Scale</span>
                    <span className="tabular-nums text-slate-500">
                      {Math.round((dc.puddleScale ?? 1.0) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.4}
                    max={1.8}
                    step={0.05}
                    value={dc.puddleScale ?? 1.0}
                    onChange={(e) =>
                      patchDirt('adjust puddle scale', { puddleScale: Number(e.target.value) })
                    }
                    className="w-full accent-[#3B82F6]"
                  />
                </label>
              </>
            )}
          </div>

          {/* 3B. Actual Small Pebbles & Stones (never large boulders!) */}
          <div className="p-2.5 rounded-xl bg-white dark:bg-[#171A23] space-y-2">
            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-[11px] font-extrabold">Small Pebbles &amp; Grit</span>
              <input
                type="checkbox"
                checked={roadPebblesOn}
                onChange={(e) =>
                  patchDirt('toggle road pebbles', { roadPebblesEnabled: e.target.checked }, true)
                }
                className="w-3.5 h-3.5 accent-[#64748B] cursor-pointer"
              />
            </label>
            {roadPebblesOn && (
              <>
                <div className="grid grid-cols-2 gap-1">
                  {(
                    [
                      ['random', 'Random Across Trail'],
                      ['middle', 'Middle Strip Only'],
                    ] as const
                  ).map(([mode, lbl]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => patchDirt('pebble placement', { pebblePlacement: mode }, true)}
                      className={`py-1 rounded-lg text-[9.5px] font-bold border ${
                        pebblePlacement === mode
                          ? 'bg-slate-700 border-slate-700 text-white'
                          : 'bg-slate-100 dark:bg-[#1F2430] border-transparent text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                <div className="flex items-center justify-between px-2 py-1 rounded-lg bg-slate-100 dark:bg-[#1F2430] text-[10px] font-semibold">
                  <span>Pebble Tint</span>
                  <input
                    type="color"
                    value={dc.pebbleColor}
                    onChange={(e) => patchDirt('pebble tint', { pebbleColor: e.target.value })}
                    className="w-5 h-4 rounded border-0 bg-transparent cursor-pointer"
                  />
                </div>
                {[
                  { key: 'pebbleDensity', label: 'Pebble Density', max: 1.5 },
                  { key: 'pebbleSpread', label: 'Cluster Spread', max: 1 },
                  { key: 'pebbleShapeRandomness', label: 'Shape Variety', max: 1 },
                  { key: 'pebbleHueVariance', label: 'Color Variance', max: 1 },
                ].map((s) => (
                  <label key={s.key} className="block space-y-0.5">
                    <div className="flex justify-between text-[10px] font-semibold">
                      <span>{s.label}</span>
                      <span className="tabular-nums text-slate-500">
                        {Math.round(Number((dc as unknown as Record<string, number>)[s.key]) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={s.max}
                      step={0.05}
                      value={Number((dc as unknown as Record<string, number>)[s.key])}
                      onChange={(e) => patchDirt(`adjust ${s.label}`, { [s.key]: Number(e.target.value) })}
                      className="w-full accent-[#64748B]"
                    />
                  </label>
                ))}
              </>
            )}
          </div>

          {/* 3C. Actual Clumps of Grass on Road */}
          <div className="p-2.5 rounded-xl bg-white dark:bg-[#171A23] space-y-2">
            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-[11px] font-extrabold">Clumps of Grass</span>
              <input
                type="checkbox"
                checked={roadGrassOn}
                onChange={(e) =>
                  patchDirt('toggle road grass clumps', { roadGrassClumpsEnabled: e.target.checked }, true)
                }
                className="w-3.5 h-3.5 accent-[#10B981] cursor-pointer"
              />
            </label>
            {roadGrassOn && (
              <>
                <div className="grid grid-cols-2 gap-1">
                  {(
                    [
                      ['middle', 'Middle Crown Only'],
                      ['random', 'Random Across Trail'],
                    ] as const
                  ).map(([mode, lbl]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => patchDirt('road grass placement', { roadGrassPlacement: mode }, true)}
                      className={`py-1 rounded-lg text-[9.5px] font-bold border ${
                        grassPlacement === mode
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'bg-slate-100 dark:bg-[#1F2430] border-transparent text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                <div className="flex items-center justify-between px-2 py-1 rounded-lg bg-slate-100 dark:bg-[#1F2430] text-[10px] font-semibold">
                  <span>Grass Clump Tint</span>
                  <input
                    type="color"
                    value={dc.roadGrassColor ?? '#5E8B3D'}
                    onChange={(e) => patchDirt('road grass tint', { roadGrassColor: e.target.value })}
                    className="w-5 h-4 rounded border-0 bg-transparent cursor-pointer"
                  />
                </div>
                {[
                  { key: 'roadGrassDensity', label: 'Clump Density', max: 1.5, fallback: 0.52 },
                  { key: 'roadGrassSpread', label: 'Cluster Spread', max: 1, fallback: 0.55 },
                  { key: 'roadGrassShapeRandomness', label: 'Shape Variety', max: 1, fallback: 0.62 },
                  { key: 'roadGrassHueVariance', label: 'Color Variance', max: 1, fallback: 0.32 },
                ].map((s) => {
                  const raw = (dc as unknown as Record<string, number | undefined>)[s.key];
                  const val = typeof raw === 'number' ? raw : s.fallback;
                  return (
                    <label key={s.key} className="block space-y-0.5">
                      <div className="flex justify-between text-[10px] font-semibold">
                        <span>{s.label}</span>
                        <span className="tabular-nums text-slate-500">{Math.round(val * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={s.max}
                        step={0.05}
                        value={val}
                        onChange={(e) => patchDirt(`adjust ${s.label}`, { [s.key]: Number(e.target.value) })}
                        className="w-full accent-[#10B981]"
                      />
                    </label>
                  );
                })}
              </>
            )}
          </div>
        </div>

        {/* Selected Road / Trail Spline */}
        {selectedRoad && (
          <div className="p-3 rounded-2xl bg-slate-100 dark:bg-[#1F2430] space-y-2">
            <div className="flex items-center justify-between">
              <FieldLabel text={`Road Spline: ${selectedRoad.name}`} />
            </div>
            {[
              { key: 'width', label: 'Road Width', min: 1.4, max: 6.5, step: 0.2, fmt: (v: number) => `${v.toFixed(1)}m` },
              { key: 'recessDepth', label: 'Bed Recess', min: 0, max: 1.0, step: 0.05, fmt: (v: number) => `${v.toFixed(2)}m` },
              { key: 'bankSlopeAngle', label: 'Edge Shape', min: 0.1, max: 1.0, step: 0.05, fmt: (v: number) => `${Math.round(v * 100)}%` },
              { key: 'edgeTransition', label: 'Edge Blend', min: 0.1, max: 1.0, step: 0.05, fmt: (v: number) => `${Math.round(v * 100)}%` },
              { key: 'borderDensity', label: 'Border Flora Density', min: 0, max: 1.5, step: 0.05, fmt: (v: number) => `${Math.round(v * 100)}%` },
              { key: 'borderRandomness', label: 'Border Randomness', min: 0, max: 1.0, step: 0.05, fmt: (v: number) => `${Math.round(v * 100)}%` },
            ].map((s) => {
              const val = Number((selectedRoad as unknown as Record<string, number>)[s.key] ?? 0.5);
              return (
                <label key={s.key} className="block space-y-0.5">
                  <div className="flex justify-between text-[10px] font-semibold">
                    <span>{s.label}</span>
                    <span className="tabular-nums text-slate-500">{s.fmt(val)}</span>
                  </div>
                  <input
                    type="range"
                    min={s.min}
                    max={s.max}
                    step={s.step}
                    value={val}
                    onChange={(e) => patchRoad(`adjust road ${s.label}`, { [s.key]: Number(e.target.value) })}
                    className="w-full accent-[#C2854E]"
                  />
                </label>
              );
            })}
            <select
              value={selectedRoad.borderScatter}
              onChange={(e) =>
                patchRoad(
                  'change border scatter',
                  {
                    borderScatter: e.target.value as RoadBorderScatterKind,
                  },
                  true
                )
              }
              className="w-full px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#171A23] text-xs font-semibold"
            >
              <option value="none">No Road Border</option>
              <option value="wildflowers">Border: Wildflowers</option>
              <option value="grass">Border: Tall Grass</option>
              <option value="boulders">Border: Stones &amp; Rocks</option>
              <option value="mixed">Border: Mixed Foliage</option>
              <option value="custom">Border: Custom Plant/Prop</option>
            </select>
            {selectedRoad.borderScatter === 'custom' && store.customAssets.length > 0 && (
              <select
                value={selectedRoad.borderCustomAssetId ?? ''}
                onChange={(e) =>
                  patchRoad('set road border asset', { borderCustomAssetId: e.target.value || undefined }, true)
                }
                className="w-full px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#171A23] text-xs font-semibold"
              >
                <option value="">Choose custom asset…</option>
                {store.customAssets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.category})
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() =>
                store.updateLevel(`rebuild road ${selectedRoad.name}`, (lvl) => ({
                  ...lvl,
                  terrain: applyRoadSplineToTerrain(
                    lvl.terrain ?? createInitialTerrain(),
                    selectedRoad,
                    true
                  ),
                }))
              }
              className="w-full py-1.5 rounded-xl bg-[#C2854E] text-white text-[11px] font-extrabold"
            >
              Rebuild Road &amp; Border
            </button>
          </div>
        )}
      </aside>
    );
  }

  // --- DOMAIN: FLORA ---
  if (domain === 'flora') {
    const floraBrushes: { id: TerrainBrush; label: string }[] = [
      { id: 'scatterTree', label: 'Trees' },
      { id: 'scatterFlower', label: 'Flowers' },
      { id: 'scatterPlant', label: 'Plants' },
      { id: 'scatterCustom', label: 'Custom GLB' },
      { id: 'paintVines', label: 'Paint Vines' },
      { id: 'paintRoots', label: 'Paint Roots' },
      { id: 'eraseVines', label: 'Erase Vines' },
    ];
    const savedFlowers = store.customAssets.filter(
      (a) => a.category === 'plant' && a.plantSubKind === 'flower'
    );
    const savedPlants = store.customAssets.filter(
      (a) => a.category === 'plant' && a.plantSubKind !== 'flower'
    );
    const treeCfg = floraCfg.trees ?? createDefaultTreeScatterConfig();
    const enabledTreeCount = (['pine', 'oak', 'birch'] as TreeScatterSpecies[]).filter((s) =>
      Boolean(treeCfg.enabledSpecies[s])
    ).length;

    return (
      <aside
      onPointerDownCapture={(e) =>
        publishGuidanceFromControlEvent(e, controlHintBadge)
      }
      onFocusCapture={(e) =>
        publishGuidanceFromControlEvent(e, controlHintBadge)
      }
      className={asideScrollClass}>
        <div className="flex items-center gap-2">
          <Trees size={16} className="text-[#20B46A]" />
          <h2 className="text-sm font-extrabold">Flora</h2>
        </div>

        <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
          <FieldLabel text="3D Flora Brush" />
          <div className="grid grid-cols-2 gap-1.5">
            {floraBrushes.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => {
                  if (b.id === 'scatterCustom' && store.customAssets.length === 0) {
                    store.setShowingAssetVault(true);
                    return;
                  }
                  setTool('terrain');
                  setBrush(b.id);
                }}
                className={`py-2 px-2 rounded-xl text-xs font-extrabold border-2 whitespace-nowrap truncate ${
                  activeTool === 'terrain' && brush === b.id
                    ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                    : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-900 dark:text-[#EFE9DB] hover:border-[#F3C454]'
                }`}
              >
                {b.label}
              </button>
            ))}
          </div>

          {brush === 'scatterCustom' && store.customAssets.length > 0 && (
            <select
              value={activeScatterAssetId}
              onChange={(e) => setScatterAssetId(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] text-slate-900 dark:text-[#EFE9DB] text-xs font-bold focus:outline-none focus:border-[#F3C454]"
            >
              {store.customAssets.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.category})
                </option>
              ))}
            </select>
          )}

          <label className="block space-y-0.5">
            <div className="flex justify-between text-[11px] font-semibold">
              <span>{brush === 'eraseVines' ? 'Erase Radius' : 'Scatter Radius'}</span>
              <span className="tabular-nums">{brushRadius.toFixed(0)}m</span>
            </div>
            <input
              type="range"
              min={2}
              max={24}
              step={0.5}
              value={brushRadius}
              onChange={(e) => setBrushRadius(Number(e.target.value))}
              className="w-full accent-[#2BB673]"
            />
          </label>
        </div>

        {(brush === 'paintVines' || brush === 'paintRoots' || brush === 'eraseVines') && (() => {
          const vineCfg = resolveSurfaceVineBrushConfig(floraCfg.surfaceVineBrush);
          const vineCount = terrain.surfaceVines?.length ?? 0;
          return (
            <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <FieldLabel
                  text={
                    brush === 'paintRoots'
                      ? 'Surface Root Painter'
                      : brush === 'eraseVines'
                        ? 'Erase Painted Vines & Roots'
                        : 'Surface Vine Painter'
                  }
                />
                <span className="text-[10.5px] font-bold text-[#3C5C47] dark:text-[#9CB0A3] tabular-nums">
                  {vineCount} {vineCount === 1 ? 'strand' : 'strands'}
                </span>
              </div>
              <p className="text-[10.5px] text-[#3C5C47] dark:text-[#9CB0A3] leading-snug">
                {brush === 'eraseVines'
                  ? 'Drag across painted vines or roots on any rock, cliff, cave, or building to erase them.'
                  : 'Drag directly onto any 3D surface — cave arches, cliffs, boulders, buildings, or ground — to grow clinging vines & roots.'}
              </p>

              {brush === 'paintVines' && (
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'hangingIvy', label: 'Hanging Ivy' },
                      { id: 'leafyVine', label: 'Creeping Vine' },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() =>
                        patchFloraSettings((cur) => ({
                          ...cur,
                          surfaceVineBrush: {
                            ...resolveSurfaceVineBrushConfig(cur.surfaceVineBrush),
                            vineStyle: st.id,
                          },
                        }))
                      }
                      className={`py-1.5 px-2 rounded-xl text-[11px] font-extrabold border-2 ${
                        vineCfg.vineStyle === st.id
                          ? 'bg-[#2BB673] border-[#2F503B] text-[#0D1A12]'
                          : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-800 dark:text-[#CBE0D2]'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              )}

              {brush === 'paintRoots' && (
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'gnarledRoot', label: 'Gnarled Wood' },
                      { id: 'mossyRoot', label: 'Mossy Roots' },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() =>
                        patchFloraSettings((cur) => ({
                          ...cur,
                          surfaceVineBrush: {
                            ...resolveSurfaceVineBrushConfig(cur.surfaceVineBrush),
                            rootStyle: st.id,
                          },
                        }))
                      }
                      className={`py-1.5 px-2 rounded-xl text-[11px] font-extrabold border-2 ${
                        vineCfg.rootStyle === st.id
                          ? 'bg-[#D99B26] border-[#2F503B] text-[#171C18]'
                          : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-800 dark:text-[#CBE0D2]'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              )}

              {brush !== 'eraseVines' && (
                <div className="space-y-2">
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-semibold">
                      <span>Thickness</span>
                      <span className="tabular-nums">{Math.round(vineCfg.thickness * 100)} cm</span>
                    </div>
                    <input
                      type="range"
                      min={0.04}
                      max={0.28}
                      step={0.01}
                      value={vineCfg.thickness}
                      onChange={(e) =>
                        patchFloraSettings((cur) => ({
                          ...cur,
                          surfaceVineBrush: {
                            ...resolveSurfaceVineBrushConfig(cur.surfaceVineBrush),
                            thickness: Number(e.target.value),
                          },
                        }))
                      }
                      className="w-full accent-[#2BB673]"
                    />
                  </label>
                  {brush === 'paintVines' && (
                    <>
                      <label className="block space-y-0.5">
                        <div className="flex justify-between text-[11px] font-semibold">
                          <span>Leafiness</span>
                          <span className="tabular-nums">{Math.round(vineCfg.leafDensity * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={0.3}
                          max={1.5}
                          step={0.05}
                          value={vineCfg.leafDensity}
                          onChange={(e) =>
                            patchFloraSettings((cur) => ({
                              ...cur,
                              surfaceVineBrush: {
                                ...resolveSurfaceVineBrushConfig(cur.surfaceVineBrush),
                                leafDensity: Number(e.target.value),
                              },
                            }))
                          }
                          className="w-full accent-[#2BB673]"
                        />
                      </label>
                      <label className="block space-y-0.5">
                        <div className="flex justify-between text-[11px] font-semibold">
                          <span>Hanging Drape</span>
                          <span className="tabular-nums">{vineCfg.hangLength.toFixed(1)}m</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={3.2}
                          step={0.1}
                          value={vineCfg.hangLength}
                          onChange={(e) =>
                            patchFloraSettings((cur) => ({
                              ...cur,
                              surfaceVineBrush: {
                                ...resolveSurfaceVineBrushConfig(cur.surfaceVineBrush),
                                hangLength: Number(e.target.value),
                              },
                            }))
                          }
                          className="w-full accent-[#2BB673]"
                        />
                      </label>
                    </>
                  )}
                </div>
              )}

              {vineCount > 0 && (
                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => store.undoLastSurfaceVineStroke()}
                    className="py-1.5 px-2 rounded-xl text-[11px] font-extrabold bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-slate-800 dark:text-[#EFE9DB] hover:border-[#F3C454]"
                  >
                    Undo Last
                  </button>
                  <button
                    type="button"
                    onClick={() => store.clearSurfaceVines()}
                    className="py-1.5 px-2 rounded-xl text-[11px] font-extrabold bg-rose-500/15 border border-rose-500/40 text-rose-700 dark:text-rose-300 hover:bg-rose-500/25"
                  >
                    Clear All
                  </button>
                </div>
              )}
            </div>
          );
        })()}

        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => store.openTreeMaker()}
            className="py-2 px-1.5 rounded-xl bg-[#20B46A]/15 hover:bg-[#20B46A]/25 border border-[#20B46A]/35 text-[#1D8A52] dark:text-[#6EE7B7] text-[10.5px] font-extrabold inline-flex flex-col items-center justify-center gap-0.5 leading-tight text-center"
          >
            <Trees size={13} />
            <span>Tree Maker</span>
          </button>
          <button
            type="button"
            onClick={() => store.openPlantMaker(undefined, 'flower')}
            className="py-2 px-1.5 rounded-xl bg-[#EC4899]/15 hover:bg-[#EC4899]/25 border border-[#EC4899]/35 text-[#DB2777] dark:text-[#F472B6] text-[10.5px] font-extrabold inline-flex flex-col items-center justify-center gap-0.5 leading-tight text-center"
          >
            <Flower2 size={13} />
            <span>Flower Maker</span>
          </button>
          <button
            type="button"
            onClick={() => store.openPlantMaker(undefined, 'plant')}
            className="py-2 px-1.5 rounded-xl bg-[#16A34A]/15 hover:bg-[#16A34A]/25 border border-[#16A34A]/35 text-[#15803D] dark:text-[#4ADE80] text-[10.5px] font-extrabold inline-flex flex-col items-center justify-center gap-0.5 leading-tight text-center"
          >
            <Sprout size={13} />
            <span>Plant Maker</span>
          </button>
        </div>

        {/* TREES SUB-CONTROLS: Individual Species Tick Boxes + Brush Density / Variety / Gnarl */}
        {brush === 'scatterTree' && (
          <>
            <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <FieldLabel text="Trees to Paint" />
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setTool('terrain');
                      setBrush('scatterTree');
                      patchFloraSettings((cur) => {
                        const curTrees = cur.trees ?? createDefaultTreeScatterConfig();
                        return {
                          ...cur,
                          trees: {
                            density: curTrees.density,
                            randomness: curTrees.randomness,
                            gnarl: curTrees.gnarl,
                            enabledSpecies: { pine: true, oak: true, birch: true },
                          },
                        };
                      });
                    }}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold whitespace-nowrap border ${
                      enabledTreeCount === 3
                        ? 'bg-[#2BB673] border-[#2F503B] text-[#0D1A12]'
                        : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-[#3C5C47] dark:text-[#9CB0A3]'
                    }`}
                  >
                    All 3
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTool('terrain');
                      setBrush('scatterTree');
                      const firstOn =
                        (['pine', 'oak', 'birch'] as TreeScatterSpecies[]).find(
                          (s) => treeCfg.enabledSpecies[s]
                        ) ?? 'pine';
                      patchFloraSettings((cur) => {
                        const curTrees = cur.trees ?? createDefaultTreeScatterConfig();
                        return {
                          ...cur,
                          trees: {
                            density: curTrees.density,
                            randomness: curTrees.randomness,
                            gnarl: curTrees.gnarl,
                            enabledSpecies: {
                              pine: firstOn === 'pine',
                              oak: firstOn === 'oak',
                              birch: firstOn === 'birch',
                            },
                          },
                        };
                      });
                    }}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold whitespace-nowrap border ${
                      enabledTreeCount === 1
                        ? 'bg-[#2BB673] border-[#2F503B] text-[#0D1A12]'
                        : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-[#3C5C47] dark:text-[#9CB0A3]'
                    }`}
                  >
                    Single
                  </button>
                </div>
              </div>
              <p className="text-[10.5px] text-[#3C5C47] dark:text-[#9CB0A3] leading-snug">
                Tick which trees to brush onto your land (or click a name to solo it).
              </p>

              <div className="space-y-1.5">
                {TREE_SCATTER_SPECIES_META.map((sp) => {
                  const isChecked = Boolean(treeCfg.enabledSpecies[sp.id]);
                  return (
                    <div
                      key={sp.id}
                      className={`flex items-center gap-2 p-2 rounded-xl border-2 transition-colors ${
                        isChecked
                          ? 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#2BB673]'
                          : 'bg-[#E6F0E4]/50 dark:bg-[#1B2F23]/40 border-[#365B43]/60 opacity-70'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        aria-label={`Include ${sp.label} in tree brush`}
                        onChange={(e) => {
                          const nextChecked = e.target.checked;
                          setTool('terrain');
                          setBrush('scatterTree');
                          patchFloraSettings((cur) => {
                            const curTrees = cur.trees ?? createDefaultTreeScatterConfig();
                            const nextMap = {
                              ...curTrees.enabledSpecies,
                              [sp.id]: nextChecked,
                            };
                            if (!nextMap.pine && !nextMap.oak && !nextMap.birch) {
                              nextMap[sp.id] = true;
                            }
                            return {
                              ...cur,
                              trees: {
                                ...curTrees,
                                enabledSpecies: nextMap,
                              },
                            };
                          });
                        }}
                        className="w-3.5 h-3.5 accent-[#2BB673] shrink-0 cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setTool('terrain');
                          setBrush('scatterTree');
                          patchFloraSettings((cur) => {
                            const curTrees = cur.trees ?? createDefaultTreeScatterConfig();
                            return {
                              ...cur,
                              trees: {
                                ...curTrees,
                                enabledSpecies: {
                                  pine: sp.id === 'pine',
                                  oak: sp.id === 'oak',
                                  birch: sp.id === 'birch',
                                },
                              },
                            };
                          });
                        }}
                        title={`Paint only ${sp.label}`}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex items-center gap-1.5">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/20"
                            style={{ backgroundColor: sp.accentHex }}
                          />
                          <span className="text-xs font-extrabold leading-tight truncate">
                            {sp.label}
                          </span>
                        </div>
                        <p className="text-[10px] text-[#3C5C47] dark:text-[#9CB0A3] leading-snug mt-0.5 truncate">
                          {sp.description}
                        </p>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-3">
              <FieldLabel text="Tree Brush Controls" />

              <label className="block space-y-1">
                <div className="flex justify-between text-[11px] font-bold">
                  <span>Tree Spacing</span>
                  <span className="tabular-nums text-[#1D8A52] dark:text-[#F3C454]">
                    {treeCfg.density <= 0.25
                      ? 'Sparse'
                      : treeCfg.density >= 0.75
                      ? 'Dense'
                      : 'Medium'}{' '}
                    ({Math.round(treeCfg.density * 100)}%)
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={treeCfg.density}
                  onChange={(e) =>
                    patchFloraSettings((cur) => {
                      const curTrees = cur.trees ?? createDefaultTreeScatterConfig();
                      return {
                        ...cur,
                        trees: { ...curTrees, density: Number(e.target.value) },
                      };
                    })
                  }
                  className="w-full accent-[#2BB673]"
                />
                <div className="flex justify-between text-[10px] font-semibold text-[#3C5C47] dark:text-[#9CB0A3]">
                  <span>Sparse</span>
                  <span>Dense</span>
                </div>
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-[11px] font-bold">
                  <span>Tree Variety</span>
                  <span className="tabular-nums text-[#1D8A52] dark:text-[#F3C454]">
                    {treeCfg.randomness <= 0.25
                      ? 'Similar'
                      : treeCfg.randomness >= 0.75
                      ? 'Random'
                      : 'Natural'}{' '}
                    ({Math.round(treeCfg.randomness * 100)}%)
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={treeCfg.randomness}
                  onChange={(e) =>
                    patchFloraSettings((cur) => {
                      const curTrees = cur.trees ?? createDefaultTreeScatterConfig();
                      return {
                        ...cur,
                        trees: { ...curTrees, randomness: Number(e.target.value) },
                      };
                    })
                  }
                  className="w-full accent-[#2BB673]"
                />
                <div className="flex justify-between text-[10px] font-semibold text-[#3C5C47] dark:text-[#9CB0A3]">
                  <span>Similar</span>
                  <span>Random</span>
                </div>
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-[11px] font-bold">
                  <span>Trunk Gnarl</span>
                  <span className="tabular-nums text-[#1D8A52] dark:text-[#F3C454]">
                    {treeCfg.gnarl <= 0.1
                      ? 'Straight'
                      : treeCfg.gnarl >= 0.65
                      ? 'Gnarled'
                      : 'Curved'}{' '}
                    ({Math.round(treeCfg.gnarl * 100)}%)
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={treeCfg.gnarl}
                  onChange={(e) =>
                    patchFloraSettings((cur) => {
                      const curTrees = cur.trees ?? createDefaultTreeScatterConfig();
                      return {
                        ...cur,
                        trees: { ...curTrees, gnarl: Number(e.target.value) },
                      };
                    })
                  }
                  className="w-full accent-[#2BB673]"
                />
                <div className="flex justify-between text-[10px] font-semibold text-[#3C5C47] dark:text-[#9CB0A3]">
                  <span>Straight</span>
                  <span>Gnarled</span>
                </div>
                <p className="text-[10px] text-[#3C5C47] dark:text-[#9CB0A3] leading-snug pt-0.5">
                  Organically twists trunks, sweeps simple curves, or bends into S-curves that straighten back upright.
                </p>
              </label>
            </div>
          </>
        )}

        {/* FLOWERS SUB-CONTROLS: 4 Flower Dropdown Slots + Single / Group / All 4 Selection */}
        {brush === 'scatterFlower' && (() => {
          const enabledFlowers = floraCfg.flowerEnabledSlots ?? [true, true, true, true];
          const enabledCount = enabledFlowers.filter(Boolean).length;
          return (
            <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <FieldLabel text="Flower Brush Slots" />
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setTool('terrain');
                      setBrush('scatterFlower');
                      patchFloraSettings((cur) => ({
                        ...cur,
                        flowerPaintAll: true,
                        flowerEnabledSlots: [true, true, true, true],
                      }));
                    }}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold whitespace-nowrap border ${
                      enabledCount === 4
                        ? 'bg-[#EC4899] border-[#2F503B] text-white'
                        : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-[#3C5C47] dark:text-[#9CB0A3]'
                    }`}
                  >
                    All 4
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTool('terrain');
                      setBrush('scatterFlower');
                      patchFloraSettings((cur) => {
                        const soloIdx = Math.max(0, Math.min(3, cur.activeFlowerSlot));
                        return {
                          ...cur,
                          flowerPaintAll: false,
                          flowerEnabledSlots: [
                            soloIdx === 0,
                            soloIdx === 1,
                            soloIdx === 2,
                            soloIdx === 3,
                          ],
                        };
                      });
                    }}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold whitespace-nowrap border ${
                      enabledCount === 1
                        ? 'bg-[#EC4899] border-[#2F503B] text-white'
                        : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-[#3C5C47] dark:text-[#9CB0A3]'
                    }`}
                  >
                    Single
                  </button>
                </div>
              </div>
              <p className="text-[10.5px] text-[#3C5C47] dark:text-[#9CB0A3] leading-snug">
                Tick one flower or any group below, then paint directly on the land map.
              </p>

              <div className="space-y-1.5">
                {floraCfg.flowerSlots.map((slotKey, idx) => {
                  const isChecked = enabledFlowers[idx];
                  return (
                    <div
                      key={idx}
                      className={`flex items-center gap-1.5 p-1.5 rounded-xl border transition-colors ${
                        isChecked
                          ? 'bg-[#EC4899]/10 border-[#EC4899]/60'
                          : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43]/60 opacity-70'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        aria-label={`Include Flower ${idx + 1} in brush`}
                        onChange={(e) => {
                          const nextChecked = e.target.checked;
                          setTool('terrain');
                          setBrush('scatterFlower');
                          patchFloraSettings((cur) => {
                            const base = [...(cur.flowerEnabledSlots ?? [true, true, true, true])] as [
                              boolean,
                              boolean,
                              boolean,
                              boolean,
                            ];
                            base[idx] = nextChecked;
                            if (!base.some(Boolean)) {
                              base[idx] = true;
                            }
                            const firstOn = base.findIndex(Boolean);
                            return {
                              ...cur,
                              flowerEnabledSlots: base,
                              flowerPaintAll: base.every(Boolean),
                              activeFlowerSlot: nextChecked ? idx : firstOn >= 0 ? firstOn : 0,
                            };
                          });
                        }}
                        className="accent-[#EC4899] w-3.5 h-3.5 shrink-0 cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setTool('terrain');
                          setBrush('scatterFlower');
                          patchFloraSettings((cur) => ({
                            ...cur,
                            flowerPaintAll: false,
                            activeFlowerSlot: idx,
                            flowerEnabledSlots: [idx === 0, idx === 1, idx === 2, idx === 3],
                          }));
                        }}
                        title={`Paint only Flower ${idx + 1}`}
                        className={`w-5 h-5 rounded-md text-[10px] font-extrabold shrink-0 ${
                          isChecked
                            ? 'bg-[#EC4899] text-white'
                            : 'bg-[#D1E2CE] dark:bg-[#0F1C14] text-[#3C5C47] dark:text-[#9CB0A3]'
                        }`}
                      >
                        {idx + 1}
                      </button>
                      <select
                        value={slotKey}
                        onChange={(e) => {
                          const val = e.target.value;
                          setTool('terrain');
                          setBrush('scatterFlower');
                          patchFloraSettings((cur) => {
                            const nextSlots = [...cur.flowerSlots] as [string, string, string, string];
                            nextSlots[idx] = val;
                            return { ...cur, flowerSlots: nextSlots };
                          });
                        }}
                        className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-slate-900 dark:text-[#EFE9DB] text-xs font-semibold truncate"
                      >
                        <optgroup label="Premade Flowers">
                          {FLOWER_STARTER_RECIPES.map((f) => (
                            <option key={`flower:${f.id}`} value={`flower:${f.id}`}>
                              {f.name}
                            </option>
                          ))}
                        </optgroup>
                        {savedFlowers.length > 0 && (
                          <optgroup label="Your Flower Maker Creations">
                            {savedFlowers.map((a) => (
                              <option key={`asset:${a.id}`} value={`asset:${a.id}`}>
                                {a.name}
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </select>
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => store.openPlantMaker(undefined, 'flower')}
                className="w-full py-2 px-3 rounded-xl bg-[#EC4899] hover:bg-[#DB2777] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
              >
                <Flower2 size={13} />
                <span>Create Custom Flower</span>
              </button>
            </div>
          );
        })()}

        {/* PLANTS SUB-CONTROLS: 4 Plant Dropdown Slots + Single / Group / All 4 Selection */}
        {brush === 'scatterPlant' && (() => {
          const enabledPlants = floraCfg.plantEnabledSlots ?? [true, true, true, true];
          const enabledCount = enabledPlants.filter(Boolean).length;
          return (
            <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <FieldLabel text="Plant Brush Slots" />
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setTool('terrain');
                      setBrush('scatterPlant');
                      patchFloraSettings((cur) => ({
                        ...cur,
                        plantPaintAll: true,
                        plantEnabledSlots: [true, true, true, true],
                      }));
                    }}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold whitespace-nowrap border ${
                      enabledCount === 4
                        ? 'bg-[#2BB673] border-[#2F503B] text-[#0D1A12]'
                        : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-[#3C5C47] dark:text-[#9CB0A3]'
                    }`}
                  >
                    All 4
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTool('terrain');
                      setBrush('scatterPlant');
                      patchFloraSettings((cur) => {
                        const soloIdx = Math.max(0, Math.min(3, cur.activePlantSlot));
                        return {
                          ...cur,
                          plantPaintAll: false,
                          plantEnabledSlots: [
                            soloIdx === 0,
                            soloIdx === 1,
                            soloIdx === 2,
                            soloIdx === 3,
                          ],
                        };
                      });
                    }}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold whitespace-nowrap border ${
                      enabledCount === 1
                        ? 'bg-[#2BB673] border-[#2F503B] text-[#0D1A12]'
                        : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-[#3C5C47] dark:text-[#9CB0A3]'
                    }`}
                  >
                    Single
                  </button>
                </div>
              </div>
              <p className="text-[10.5px] text-[#3C5C47] dark:text-[#9CB0A3] leading-snug">
                Tick one plant or any group below (or click a number to solo it), then paint on the land map.
              </p>

              <div className="space-y-1.5">
                {floraCfg.plantSlots.map((slotKey, idx) => {
                  const isChecked = enabledPlants[idx];
                  return (
                    <div
                      key={idx}
                      className={`flex items-center gap-1.5 p-1.5 rounded-xl border transition-colors ${
                        isChecked
                          ? 'bg-[#2BB673]/12 border-[#2BB673]/60'
                          : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43]/60 opacity-70'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        aria-label={`Include Plant ${idx + 1} in brush`}
                        onChange={(e) => {
                          const nextChecked = e.target.checked;
                          setTool('terrain');
                          setBrush('scatterPlant');
                          patchFloraSettings((cur) => {
                            const base = [...(cur.plantEnabledSlots ?? [true, true, true, true])] as [
                              boolean,
                              boolean,
                              boolean,
                              boolean,
                            ];
                            base[idx] = nextChecked;
                            if (!base.some(Boolean)) {
                              base[idx] = true;
                            }
                            const firstOn = base.findIndex(Boolean);
                            return {
                              ...cur,
                              plantEnabledSlots: base,
                              plantPaintAll: base.every(Boolean),
                              activePlantSlot: nextChecked ? idx : firstOn >= 0 ? firstOn : 0,
                            };
                          });
                        }}
                        className="accent-[#16A34A] w-3.5 h-3.5 shrink-0 cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setTool('terrain');
                          setBrush('scatterPlant');
                          patchFloraSettings((cur) => ({
                            ...cur,
                            plantPaintAll: false,
                            activePlantSlot: idx,
                            plantEnabledSlots: [idx === 0, idx === 1, idx === 2, idx === 3],
                          }));
                        }}
                        title={`Paint only Plant ${idx + 1}`}
                        className={`w-5 h-5 rounded-md text-[10px] font-extrabold shrink-0 ${
                          isChecked
                            ? 'bg-[#2BB673] text-[#0D1A12]'
                            : 'bg-[#D1E2CE] dark:bg-[#0F1C14] text-[#3C5C47] dark:text-[#9CB0A3]'
                        }`}
                      >
                        {idx + 1}
                      </button>
                      <select
                        value={slotKey}
                        onChange={(e) => {
                          const val = e.target.value;
                          setTool('terrain');
                          setBrush('scatterPlant');
                          patchFloraSettings((cur) => {
                            const nextSlots = [...cur.plantSlots] as [string, string, string, string];
                            nextSlots[idx] = val;
                            return { ...cur, plantSlots: nextSlots };
                          });
                        }}
                        className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-slate-900 dark:text-[#EFE9DB] text-xs font-semibold truncate"
                      >
                        <optgroup label="Premade Plants">
                          {PLANT_STARTER_PRESETS.map((p) => (
                            <option key={`plant:${p.id}`} value={`plant:${p.id}`}>
                              {p.name}
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label="Oak-Style Bushes">
                          {BUSH_STARTER_RECIPES.map((b) => (
                            <option key={`bush:${b.id}`} value={`bush:${b.id}`}>
                              {b.name}
                            </option>
                          ))}
                        </optgroup>
                        {savedPlants.length > 0 && (
                          <optgroup label="Your Plant &amp; Bush Creations">
                            {savedPlants.map((a) => (
                              <option key={`asset:${a.id}`} value={`asset:${a.id}`}>
                                {a.name}
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </select>
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => store.openPlantMaker(undefined, 'plant')}
                  className="py-2 px-2 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-[11px] font-extrabold inline-flex items-center justify-center gap-1"
                >
                  <Sprout size={13} />
                  <span>Create Plant</span>
                </button>
                <button
                  type="button"
                  onClick={() => store.openPlantMaker(undefined, 'bush')}
                  className="py-2 px-2 rounded-xl bg-[#20B46A] hover:bg-[#179456] text-white text-[11px] font-extrabold inline-flex items-center justify-center gap-1"
                >
                  <Trees size={13} />
                  <span>Create Bush</span>
                </button>
              </div>
            </div>
          );
        })()}

        {/* Persistent Default Spawn Tree Styles (shown only on Trees brush) */}
        {brush === 'scatterTree' && (
        <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <FieldLabel text="Default Spawn Trees" />
            <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#3C5C47] dark:text-[#CBE0D2] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={defaultTreePrefs.autoApplyOnNewMaps}
                onChange={(e) => setAutoApplyDefaultTreeStyles(e.target.checked)}
                className="accent-[#2BB673]"
              />
              <span>Auto on new maps</span>
            </label>
          </div>
          <p className="text-[11px] text-[#3C5C47] dark:text-[#9CB0A3] leading-snug">
            Pick your default styles so newly spawned trees &amp; lands always use them.
          </p>

          {(
            [
              { slot: 'conifer', title: 'Conifers' },
              { slot: 'oak', title: 'Oaks' },
              { slot: 'birch', title: 'Birches' },
            ] as { slot: SpawnTreeCategory; title: string }[]
          ).map(({ slot, title }) => {
            const savedEntry = defaultTreePrefs.species[slot];
            const catalog = getTreeStyleChoiceCatalog(slot, store.customAssets);
            const stylizedItems = catalog.filter((c) => c.group === 'stylized');
            const ezItems = catalog.filter((c) => c.group === 'ezTree');
            const assetItems = catalog.filter((c) => c.group === 'customAsset');
            const currentSelectValue = savedEntry
              ? savedEntry.presetId && catalog.some((c) => c.id === savedEntry.presetId)
                ? savedEntry.presetId
                : '__custom__'
              : '';

            return (
              <div key={slot} className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-[#EFE9DB]">
                    {title}
                  </span>
                  <button
                    type="button"
                    onClick={() => store.openTreeMaker(undefined, slot)}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1D8A52] dark:text-[#F3C454] hover:underline"
                    title={`Customize ${title} in Tree Maker`}
                  >
                    <Pencil size={10} />
                    <span>Edit in Studio</span>
                  </button>
                </div>
                <select
                  value={currentSelectValue}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (!val) {
                      clearDefaultTreeStyle(slot);
                      return;
                    }
                    if (val === '__custom__') return;
                    const picked = catalog.find((c) => c.id === val);
                    if (!picked) return;
                    saveDefaultTreeStyle(slot, picked.buildConfig(), picked.label, picked.id);
                    store.applyDefaultTreeStylesToLevels('current');
                  }}
                  className="w-full px-2.5 py-1.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] text-slate-900 dark:text-[#EFE9DB] text-xs font-semibold focus:outline-none focus:border-[#F3C454]"
                >
                  <option value="">Built-in Default</option>
                  {savedEntry && currentSelectValue === '__custom__' && (
                    <option value="__custom__">Custom · {savedEntry.label}</option>
                  )}
                  {stylizedItems.length > 0 && (
                    <optgroup label="Stylized Canopy Styles">
                      {stylizedItems.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {ezItems.length > 0 && (
                    <optgroup label="EZ-Tree Branching Styles">
                      {ezItems.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {assetItems.length > 0 && (
                    <optgroup label="Your Saved Tree Assets">
                      {assetItems.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>
            );
          })}

          {Object.keys(defaultTreePrefs.species).length > 0 && (
            <div className="grid grid-cols-2 gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  store.applyDefaultTreeStylesToLevels('current');
                  setAppliedTreeDefaultsNote('current');
                  window.setTimeout(() => setAppliedTreeDefaultsNote(null), 2000);
                }}
                className="py-1.5 px-2 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] hover:border-[#F3C454] border-2 border-[#365B43] text-slate-900 dark:text-[#EFE9DB] text-[11px] font-bold transition-colors"
              >
                {appliedTreeDefaultsNote === 'current' ? 'Applied Here' : 'Apply to Land'}
              </button>
              <button
                type="button"
                onClick={() => {
                  store.applyDefaultTreeStylesToLevels('all');
                  setAppliedTreeDefaultsNote('all');
                  window.setTimeout(() => setAppliedTreeDefaultsNote(null), 2000);
                }}
                className="py-1.5 px-2 rounded-xl bg-[#2BB673] hover:bg-[#32C880] border-2 border-[#2F503B] text-[#0D1A12] text-[11px] font-extrabold transition-colors"
              >
                {appliedTreeDefaultsNote === 'all' ? 'Applied to All' : 'Apply to All Lands'}
              </button>
            </div>
          )}
        </div>
        )}
      </aside>
    );
  }

  // --- DOMAIN: SELECT / ENTITY OR BUILDINGS ---
  const isHeroSelected = store.selectedEntityID === HERO_START_ENTITY_ID;
  const heroCustomAsset = currentProject.heroCustomAssetId
    ? store.customAssets.find((a) => a.id === currentProject.heroCustomAssetId) ?? null
    : null;
  const heroBp =
    store.playFromPoint ??
    currentLevel.startPoint ??
    (envType === 'sideScroller' ? { x: 0.1, y: 0.5 } : { x: 0.14, y: 0.8 });
  const [heroWorldX, heroWorldZ] = levelBoardToWorld(currentLevel, heroBp);
  const heroRotationDeg =
    currentLevel.startRotation ?? (envType === 'sideScroller' ? 90 : 135);

  const showBuildingPlacementInspector =
    !isHeroSelected &&
    !currentEntity &&
    store.worldViewMode === '3d' &&
    (domain === 'buildings' || (activeTool === 'add' && addPaletteMode === 'blocks'));

  return (
    <aside
      onPointerDownCapture={(e) =>
        publishGuidanceFromControlEvent(e, controlHintBadge)
      }
      onFocusCapture={(e) =>
        publishGuidanceFromControlEvent(e, controlHintBadge)
      }
      className={asideScrollClass}>
      {isHeroSelected ? (
        <>
          <div className="flex items-center gap-3">
            <AssetThumbnail
              customAsset={heroCustomAsset}
              hero={{
                body: currentProject.heroBody,
                colors: currentProject.heroColors,
              }}
              size={46}
              rounded="rounded-xl"
              alt={currentProject.heroName}
            />
            <div className="min-w-0 flex-1">
              <input
                type="text"
                value={currentProject.heroName}
                onChange={(e) =>
                  store.updateProject('rename hero', (p) => ({ ...p, heroName: e.target.value }), false)
                }
                className="w-full text-sm font-extrabold bg-transparent focus:outline-none border-b border-transparent focus:border-[#F3C454]"
              />
              <div className="text-[11px] text-[#1D8A52] dark:text-[#F3C454] font-bold truncate">
                Playable Hero · World Start
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                const wy = sampleTerrainHeight(terrain, heroWorldX, heroWorldZ);
                store.focusCameraOnWorldPoint({
                  id: HERO_START_ENTITY_ID,
                  x: heroWorldX,
                  y: wy + 1.1,
                  z: heroWorldZ,
                  distance: 10,
                });
              }}
              title="Focus camera on Hero"
              className="p-2 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] hover:border-[#F3C454] text-[#1D8A52] dark:text-[#F3C454] shrink-0"
            >
              <Crosshair size={14} />
            </button>
          </div>

          <button
            type="button"
            onClick={() => onStartPlaceHero?.()}
            className={`w-full py-2.5 px-3 rounded-xl text-xs font-extrabold border-2 border-[#2F503B] inline-flex items-center justify-center gap-1.5 shadow-xs transition-colors ${
              isPlacingHero
                ? 'bg-[#2BB673] text-[#0D1A12]'
                : 'bg-[#F3C454] hover:bg-[#F7D174] text-[#171C18]'
            }`}
          >
            <MapPin size={13} />
            <span>{isPlacingHero ? 'Click Anywhere on Map to Place…' : 'Place Hero on Map'}</span>
          </button>

          <p className="text-[11px] text-[#3C5C47] dark:text-[#9CB0A3] leading-relaxed">
            Drag your Hero directly in the 3D viewport (Move tool) or click <strong className="text-slate-900 dark:text-[#EFE9DB]">Place Hero on Map</strong> to drop them anywhere on the terrain.
          </p>

          <div className="space-y-3 pt-2 border-t border-[#365B43]/60">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span>Facing / Turn</span>
                <div className="flex items-center gap-1">
                  {[-90, -45, 45, 90].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() =>
                        store.rotateHeroStart((Math.round((heroRotationDeg + d) / 45) * 45 + 360) % 360, true)
                      }
                      className="px-1.5 py-0.5 rounded bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] hover:border-[#F3C454] text-[10px] font-bold"
                    >
                      {d > 0 ? `+${d}°` : `${d}°`}
                    </button>
                  ))}
                  <span className="tabular-nums text-[#3C5C47] dark:text-[#9CB0A3] ml-1">
                    {Math.round(heroRotationDeg)}°
                  </span>
                </div>
              </div>
              <input
                type="range"
                min={0}
                max={360}
                value={((heroRotationDeg % 360) + 360) % 360}
                onChange={(e) => store.rotateHeroStart(Number(e.target.value), false)}
                className="w-full accent-[#F3C454]"
              />
            </div>

            <div className="p-2.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] flex items-center justify-between text-[11px] font-semibold">
              <span className="text-[#3C5C47] dark:text-[#9CB0A3]">Position</span>
              <span className="tabular-nums">
                X {heroWorldX.toFixed(1)}m · Z {heroWorldZ.toFixed(1)}m
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => store.moveEntity(HERO_START_ENTITY_ID, { x: 0.5, y: 0.5 }, true)}
                className="py-2 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] hover:border-[#F3C454] text-[11px] font-bold"
              >
                Center on Land
              </button>
              <button
                type="button"
                onClick={() => {
                  store.setSelectedEntityID(null);
                  store.setSelectedSection('cast');
                  store.setSelectedTab('cast');
                }}
                className="py-2 rounded-xl bg-[#F3C454] hover:bg-[#F7D174] border-2 border-[#2F503B] text-[#171C18] text-[11px] font-extrabold inline-flex items-center justify-center gap-1"
              >
                <User size={12} />
                <span>Edit in Cast</span>
              </button>
            </div>

            <label className="flex items-center justify-between gap-2 pt-1 text-xs font-semibold cursor-pointer">
              <span>Hero spawns in this land</span>
              <input
                type="checkbox"
                checked={currentLevel.hasStart}
                onChange={(e) =>
                  store.updateLevel('toggle hero spawn', (lvl) => ({
                    ...lvl,
                    hasStart: e.target.checked,
                  }))
                }
                className="w-4 h-4 accent-[#2BB673]"
              />
            </label>
          </div>
        </>
      ) : currentEntity ? (() => {
        const isChar = isCharacterEntityKind(currentEntity.kind);
        const isBuilding = isBuildingEntity(currentEntity, selectedEntityCustom ?? undefined);
        const dialogueLines: string[] = currentEntity.dialogue.trim()
          ? currentEntity.dialogue.split(/\r?\n/)
          : currentEntity.conversation?.length
          ? currentEntity.conversation.map((c) => c.words).filter(Boolean)
          : [];
        const commitDialogueLines = (nextLines: string[], label: string) => {
          store.updateEntity(currentEntity.id, label, (ent) => ({
            ...ent,
            dialogue: nextLines.join('\n'),
          }));
        };
        const activeRole: 'buddy' | 'enemy' | 'neutralSpeaker' | 'neutralSilent' =
          currentEntity.kind === 'baddie'
            ? 'enemy'
            : currentEntity.isBuddy
            ? 'buddy'
            : currentEntity.dialogue.trim()
            ? 'neutralSpeaker'
            : 'neutralSilent';
        const applyCharacterRole = (
          role: 'buddy' | 'enemy' | 'neutralSpeaker' | 'neutralSilent'
        ) => {
          store.updateEntity(currentEntity.id, `set role to ${role}`, (ent) => {
            if (role === 'enemy') {
              return {
                ...ent,
                kind: 'baddie',
                isBuddy: false,
                critterAttitude: undefined,
                brain: ent.brain || 'Patrol',
                health: Math.max(1, ent.health || 3),
                speed: Math.max(1, ent.speed || 3),
              };
            }
            if (role === 'buddy') {
              return {
                ...ent,
                kind: 'npc',
                isBuddy: true,
                isBoss: false,
                critterAttitude: 'none',
                dialogue:
                  ent.dialogue || "Count me in! Let's stick together on this trail.",
              };
            }
            if (role === 'neutralSpeaker') {
              return {
                ...ent,
                kind: 'npc',
                isBuddy: false,
                isBoss: false,
                dialogue: ent.dialogue || 'Hello, traveler! Enjoy exploring the land.',
              };
            }
            return {
              ...ent,
              kind: 'npc',
              isBuddy: false,
              isBoss: false,
              dialogue: '',
            };
          });
        };

        return (
        <>
          <div className="flex items-center gap-3">
            {isChar ? (
              <div className="w-[46px] h-[46px] rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] flex items-center justify-center shrink-0">
                <CharacterShapeIcon
                  seedId={getEntityMarkerKey(currentEntity)}
                  orderedIds={orderedCharacterIds}
                  size={34}
                />
              </div>
            ) : isBuilding ? (
              <div className="w-[46px] h-[46px] rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] flex items-center justify-center shrink-0">
                <BuildingHouseIcon size={34} />
              </div>
            ) : currentEntity.kind !== 'fxEmitter' &&
              currentEntity.kind !== 'light' &&
              !currentEntity.canopyTree ? (
              <div className="w-[46px] h-[46px] rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] flex items-center justify-center shrink-0">
                <PropChairIcon size={34} />
              </div>
            ) : (
              <AssetThumbnail
                entity={currentEntity}
                customAsset={selectedEntityCustom}
                size={46}
                rounded="rounded-xl"
              />
            )}
            <div className="min-w-0 flex-1">
              <input
                type="text"
                value={currentEntity.name}
                onChange={(e) =>
                  store.updateEntity(currentEntity.id, 'rename', (ent) => ({
                    ...ent,
                    name: e.target.value,
                  }))
                }
                className="w-full text-sm font-extrabold bg-transparent focus:outline-none border-b border-transparent focus:border-[#F3C454]"
              />
              <div className="text-[11px] text-[#3C5C47] dark:text-[#9CB0A3] truncate">
                {EntityKindMeta[currentEntity.kind].title}
                {selectedEntityCustom ? ` · ${selectedEntityCustom.name}` : ''}
              </div>
            </div>
            <button
              type="button"
              onClick={() => focusEntityCamera(currentEntity)}
              title="Magnify map onto selected item"
              className="p-2 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] hover:border-[#F3C454] text-[#1D8A52] dark:text-[#F3C454] shrink-0"
            >
              <Crosshair size={14} />
            </button>
          </div>

          {/* Primary Attribute Modifier Trigger */}
          <button
            type="button"
            onClick={() =>
              store.setAttributeModifierTarget({
                kind: 'entity',
                entityId: currentEntity.id,
              })
            }
            className="w-full py-2.5 px-3 rounded-xl bg-[#F3C454] hover:bg-[#F7D174] border-2 border-[#2F503B] text-[#171C18] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-xs"
          >
            <SlidersHorizontal size={13} />
            <span>Edit Attributes, Role &amp; Dialogue</span>
          </button>

          {/* Character Dialogue List OR Prop/Building Spatial Sliders */}
          {isChar ? (
            <div className="p-2.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] space-y-2 border-2 border-[#365B43]">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB0A3]">
                  Dialogue Lines
                </span>
                <span className="text-[10px] font-semibold text-[#3C5C47] dark:text-[#9CB0A3] tabular-nums">
                  {dialogueLines.length} {dialogueLines.length === 1 ? 'line' : 'lines'}
                </span>
              </div>

              {dialogueLines.length === 0 ? (
                <div className="px-2.5 py-2 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-[11px] text-[#3C5C47] dark:text-[#9CB0A3]">
                  No dialogue lines yet. Add a line below for this character to say.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-40 overflow-y-auto maker-scroll pr-0.5">
                  {dialogueLines.map((line, idx) => (
                    <div key={idx} className="flex items-center gap-1.5">
                      <span className="text-[10px] font-bold text-[#3C5C47] dark:text-[#9CB0A3] w-4 text-right tabular-nums shrink-0">
                        {idx + 1}.
                      </span>
                      <input
                        type="text"
                        value={line}
                        onChange={(e) => {
                          const next = [...dialogueLines];
                          next[idx] = e.target.value;
                          store.updateEntity(
                            currentEntity.id,
                            'edit dialogue line',
                            (ent) => ({ ...ent, dialogue: next.join('\n') }),
                            false
                          );
                        }}
                        placeholder="Say something…"
                        className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-slate-900 dark:text-[#EFE9DB] text-[11px] font-medium focus:outline-none focus:border-[#F3C454]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const next = dialogueLines.filter((_, i) => i !== idx);
                          commitDialogueLines(next, 'remove dialogue line');
                        }}
                        title="Remove dialogue line"
                        className="p-1 rounded-lg text-[#3C5C47] dark:text-[#9CB0A3] hover:text-[#F2545B] hover:bg-[#F2545B]/10 shrink-0"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-center gap-1.5 pt-1">
                <input
                  type="text"
                  value={newDialogueLine}
                  onChange={(e) => setNewDialogueLine(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      const trimmed = newDialogueLine.trim();
                      if (!trimmed) return;
                      commitDialogueLines([...dialogueLines, trimmed], 'add dialogue line');
                      setNewDialogueLine('');
                    }
                  }}
                  placeholder="Add dialogue line…"
                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-slate-900 dark:text-[#EFE9DB] text-[11px] font-medium focus:outline-none focus:border-[#F3C454]"
                />
                <button
                  type="button"
                  onClick={() => {
                    const trimmed = newDialogueLine.trim();
                    if (!trimmed) return;
                    commitDialogueLines([...dialogueLines, trimmed], 'add dialogue line');
                    setNewDialogueLine('');
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-[#F3C454] hover:bg-[#F7D174] border border-[#2F503B] text-[#171C18] text-[11px] font-extrabold inline-flex items-center gap-1 shrink-0"
                >
                  <Plus size={12} />
                  <span>Add</span>
                </button>
              </div>
            </div>
          ) : (
            /* Spatial Turn / Elevation / Scale (kept for props & buildings) */
            <div className="space-y-3 pt-2 border-t border-[#365B43]/60">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span>Turn</span>
                  <div className="flex items-center gap-1">
                    {[-90, -45, 45, 90].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => {
                          const nextRot = (Math.round((currentEntity.rotation + d) / 45) * 45 + 360) % 360;
                          store.updateEntity(currentEntity.id, `rotate ${d}°`, (ent) => ({
                            ...ent,
                            rotation: nextRot,
                          }));
                          if (keepToolAdjustments && (currentEntity.buildingBlock || currentEntity.kind === 'door')) {
                            setActiveBlockAdjustments((prev) => ({ ...prev, rotation: nextRot }));
                          }
                        }}
                        className="px-1.5 py-0.5 rounded bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] hover:border-[#F3C454] text-[10px] font-bold"
                      >
                        {d > 0 ? `+${d}°` : `${d}°`}
                      </button>
                    ))}
                    <span className="tabular-nums text-[#3C5C47] dark:text-[#9CB0A3] ml-1">
                      {Math.round(currentEntity.rotation)}°
                    </span>
                  </div>
                </div>
                <input
                  type="range"
                  min={0}
                  max={360}
                  value={currentEntity.rotation}
                  onChange={(e) => {
                    const nextRot = Number(e.target.value);
                    store.updateEntity(currentEntity.id, 'rotate', (ent) => ({ ...ent, rotation: nextRot }), false);
                    if (keepToolAdjustments && (currentEntity.buildingBlock || currentEntity.kind === 'door')) {
                      setActiveBlockAdjustments((prev) => ({ ...prev, rotation: nextRot }));
                    }
                  }}
                  className="w-full accent-[#F3C454]"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span>Elevation (Stack Y)</span>
                  <span className="tabular-nums text-[#3C5C47] dark:text-[#9CB0A3]">
                    {(currentEntity.elevationY ?? 0).toFixed(2)}m
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {[
                    { label: '-2m', delta: -2 },
                    { label: '-0.5m', delta: -0.5 },
                    { label: '0m', delta: null },
                    { label: '+0.5m', delta: 0.5 },
                    { label: '+2m', delta: 2 },
                  ].map((btn) => (
                    <button
                      key={btn.label}
                      type="button"
                      onClick={() =>
                        store.updateEntity(currentEntity.id, 'change elevation', (ent) => ({
                          ...ent,
                          elevationY:
                            btn.delta === null
                              ? 0
                              : Number(Math.max(-4, (ent.elevationY ?? 0) + btn.delta).toFixed(2)),
                        }))
                      }
                      className="py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] hover:border-[#F3C454] text-[10px] font-bold"
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>
                <input
                  type="range"
                  min={-2}
                  max={8}
                  step={0.05}
                  value={currentEntity.elevationY ?? 0}
                  onChange={(e) =>
                    store.updateEntity(
                      currentEntity.id,
                      'fine elevation',
                      (ent) => ({ ...ent, elevationY: Number(e.target.value) }),
                      false
                    )
                  }
                  className="w-full accent-[#F3C454]"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs font-semibold">
                  <span>Size</span>
                  <span className="tabular-nums text-[#3C5C47] dark:text-[#9CB0A3]">{currentEntity.scale.toFixed(1)}×</span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={2.4}
                  step={0.1}
                  value={currentEntity.scale}
                  onChange={(e) => {
                    const nextScale = Number(e.target.value);
                    store.updateEntity(currentEntity.id, 'resize', (ent) => ({ ...ent, scale: nextScale }), false);
                    if (keepToolAdjustments && (currentEntity.buildingBlock || currentEntity.kind === 'door')) {
                      setActiveBlockAdjustments((prev) => ({ ...prev, scale: nextScale }));
                    }
                  }}
                  className="w-full accent-[#2BB673]"
                />
              </div>
            </div>
          )}

          {/* Building Block Inspector */}
          {currentEntity.buildingBlock && (() => {
            const bb = currentEntity.buildingBlock!;
            const [baseW, baseH, baseD] = getBuildingShapeBaseSize(bb.shape);
            const curW = Number((baseW * (bb.scaleX ?? 1)).toFixed(2));
            const curH = Number((baseH * (bb.scaleY ?? 1)).toFixed(2));
            const curD = Number((baseD * (bb.scaleZ ?? 1)).toFixed(2));
            const patchBb = (label: string, patch: Partial<typeof bb>, recordUndo = true) => {
              store.updateEntity(
                currentEntity.id,
                label,
                (ent) => ({
                  ...ent,
                  buildingBlock: { ...(ent.buildingBlock ?? bb), ...patch },
                }),
                recordUndo
              );
              if (keepToolAdjustments) {
                if (patch.shape) setActiveBuildShape(patch.shape);
                if (patch.material) setActiveBuildMaterial(patch.material);
                setActiveBlockAdjustments((prev) => ({
                  ...prev,
                  ...(patch.scaleX !== undefined ? { scaleX: patch.scaleX } : {}),
                  ...(patch.scaleY !== undefined ? { scaleY: patch.scaleY } : {}),
                  ...(patch.scaleZ !== undefined ? { scaleZ: patch.scaleZ } : {}),
                  ...(patch.edgeWear !== undefined ? { edgeWear: patch.edgeWear } : {}),
                  ...(patch.archStyle !== undefined ? { archStyle: patch.archStyle } : {}),
                  ...(patch.windowStyle !== undefined ? { windowStyle: patch.windowStyle } : {}),
                  ...(patch.roofStyle !== undefined ? { roofStyle: patch.roofStyle } : {}),
                  ...(patch.roofMedievalTruss !== undefined ? { roofMedievalTruss: patch.roofMedievalTruss } : {}),
                  ...(patch.beamOrientation !== undefined ? { beamOrientation: patch.beamOrientation } : {}),
                  ...(patch.fenceStyle !== undefined ? { fenceStyle: patch.fenceStyle } : {}),
                }));
              }
            };
            const isWallLike =
              bb.shape === 'wallCube' || bb.shape === 'wallCubeHalf' || bb.shape === 'halfWall';
            return (
              <div className="p-2.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB0A3]">
                    Building Block
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        if (!keepToolAdjustments) toggleKeepToolAdjustments();
                        captureEntityIntoActiveTool(currentEntity);
                      }}
                      className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-[#F3C454]/20 border border-[#F3C454]/60 text-[#8A5B00] dark:text-[#F3C454]"
                    >
                      Use on Tool
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleKeepToolAdjustments()}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold border ${
                        keepToolAdjustments
                          ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                          : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-[#3C5C47] dark:text-[#9CB0A3]'
                      }`}
                    >
                      Keep: {keepToolAdjustments ? 'ON' : 'OFF'}
                    </button>
                  </div>
                </div>

                <select
                  value={bb.shape}
                  onChange={(e) => {
                    const nextShape = e.target.value as BuildingShapeId;
                    patchBb('change block shape', { shape: nextShape });
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] text-slate-900 dark:text-[#EFE9DB] text-xs font-semibold"
                >
                  {BUILDING_SHAPES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label} — {s.blurb}
                    </option>
                  ))}
                </select>

                <div className="p-2 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] space-y-1.5">
                  <div className="flex items-center justify-between text-[10px] font-bold">
                    <span>Dimensions</span>
                    <span className="tabular-nums text-[#8A5B00] dark:text-[#F3C454]">
                      {curW.toFixed(2)}×{curH.toFixed(2)}×{curD.toFixed(2)}m
                    </span>
                  </div>
                  {[
                    { label: 'Width (X)', val: curW, base: baseW, key: 'scaleX' },
                    { label: 'Height (Y)', val: curH, base: baseH, key: 'scaleY' },
                    { label: 'Length (Z)', val: curD, base: baseD, key: 'scaleZ' },
                  ].map((d) => (
                    <input
                      key={d.key}
                      type="range"
                      min={0.2}
                      max={6.0}
                      step={0.05}
                      value={d.val}
                      title={d.label}
                      onChange={(e) =>
                        patchBb(`resize ${d.label}`, { [d.key]: Number((Number(e.target.value) / d.base).toFixed(3)) }, false)
                      }
                      className="w-full accent-[#F3C454]"
                    />
                  ))}
                </div>

                <div className="grid grid-cols-3 gap-1">
                  {BUILDING_MATERIALS.map((mat) => (
                    <button
                      key={mat.id}
                      type="button"
                      onClick={() => patchBb('change block material', { material: mat.id })}
                      className={`flex items-center gap-1 px-1.5 py-1 rounded-lg text-[10px] font-bold border ${
                        bb.material === mat.id
                          ? 'border-[#2F503B] bg-[#F3C454] text-[#171C18]'
                          : 'border-[#365B43] bg-[#E6F0E4] dark:bg-[#1B2F23] text-slate-900 dark:text-[#EFE9DB]'
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-sm border border-black/25 shrink-0"
                        style={{ backgroundColor: mat.swatch }}
                      />
                      <span className="truncate">{mat.label.split(' ')[0]}</span>
                    </button>
                  ))}
                </div>

                {(isWallLike || bb.material === 'sandstone') && (
                  <label className="block space-y-1">
                    <div className="flex justify-between text-[10px] font-bold">
                      <span>Bevel &amp; Edge Erosion</span>
                      <span className="tabular-nums">
                        {Math.round((bb.edgeWear ?? 0) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={bb.edgeWear ?? (bb.material === 'sandstone' ? 0.35 : 0)}
                      onChange={(e) => patchBb('edge wear', { edgeWear: Number(e.target.value) }, false)}
                      className="w-full accent-[#F3C454]"
                    />
                  </label>
                )}

                {bb.shape === 'archway' && (
                  <div className="grid grid-cols-2 gap-1">
                    {(['arched', 'rectangular'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => patchBb('archway style', { archStyle: st })}
                        className={`py-1 rounded-lg text-[10px] font-bold capitalize border ${
                          (bb.archStyle ?? 'arched') === st
                            ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                            : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-900 dark:text-[#EFE9DB]'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                )}

                {bb.shape === 'windowWall' && (
                  <div className="grid grid-cols-2 gap-1">
                    {(['open', 'barred', 'shuttered', 'paned'] as const).map((wId) => (
                      <button
                        key={wId}
                        type="button"
                        onClick={() => patchBb('window style', { windowStyle: wId })}
                        className={`py-1 rounded-lg text-[10px] font-bold capitalize border ${
                          (bb.windowStyle ?? 'barred') === wId
                            ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                            : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-900 dark:text-[#EFE9DB]'
                        }`}
                      >
                        {wId}
                      </button>
                    ))}
                  </div>
                )}

                {(bb.shape === 'roofAFrame' || bb.shape === 'roofSlope') && (
                  <div className="space-y-1.5">
                    <div className="grid grid-cols-2 gap-1">
                      {(
                        [
                          { id: 'thatched', label: 'Thatched' },
                          { id: 'tiled', label: 'Tiled' },
                          { id: 'shingled', label: 'Shingled' },
                          { id: 'woodSlats', label: 'Wood Slats' },
                        ] as { id: RoofStyleId; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            patchBb('roof style', {
                              roofStyle: opt.id,
                              material: roofStyleToMaterial(opt.id),
                            })
                          }
                          className={`py-1 rounded-lg text-[10px] font-bold border ${
                            (bb.roofStyle ?? inferRoofStyleFromMaterial(bb.material)) === opt.id
                              ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                              : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-900 dark:text-[#EFE9DB]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    <label className="flex items-center justify-between text-[11px] font-semibold cursor-pointer">
                      <span>Medieval Timber Truss</span>
                      <input
                        type="checkbox"
                        checked={bb.roofMedievalTruss !== false}
                        onChange={(e) => patchBb('roof truss', { roofMedievalTruss: e.target.checked })}
                        className="accent-[#2BB673]"
                      />
                    </label>
                  </div>
                )}

                {bb.shape === 'fence' && (
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: 'rail', label: 'Split Rail' },
                        { id: 'picket', label: 'Picket' },
                        { id: 'medieval', label: 'X-Brace' },
                      ] as { id: FenceStyleId; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => patchBb('fence style', { fenceStyle: opt.id })}
                        className={`py-1 rounded-lg text-[10px] font-bold border ${
                          (bb.fenceStyle ?? 'rail') === opt.id
                            ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                            : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-900 dark:text-[#EFE9DB]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}

                {(bb.shape === 'beamLarge' || bb.shape === 'beamSmall' || bb.shape === 'plankTrim') && (
                  <div className="grid grid-cols-2 gap-1">
                    {(
                      [
                        { id: 'horizontal', label: 'Flat (0°)' },
                        { id: 'vertical', label: 'Upright (90°)' },
                        { id: 'diag45', label: 'Brace (+45°)' },
                        { id: 'diagNeg45', label: 'Brace (-45°)' },
                      ] as { id: BeamOrientation; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => patchBb('beam pose', { beamOrientation: opt.id })}
                        className={`py-1 rounded-lg text-[10px] font-bold border ${
                          (bb.beamOrientation ?? 'horizontal') === opt.id
                            ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                            : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-900 dark:text-[#EFE9DB]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Door Customizer */}
          {currentEntity.kind === 'door' && (() => {
            const dc = currentEntity.doorConfig;
            const patchDoor = (label: string, patch: Partial<DoorConfig>) => {
              store.updateEntity(currentEntity.id, label, (ent) => ({
                ...ent,
                doorConfig: { ...(ent.doorConfig ?? DEFAULT_DOOR_CONFIG), ...patch },
              }));
            };
            return (
              <div className="p-2.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB0A3]">
                    Door Customizer
                  </span>
                  {!dc && (
                    <button
                      type="button"
                      onClick={() => patchDoor('enable modular door', {})}
                      className="px-2 py-0.5 rounded-lg bg-[#F3C454] border border-[#2F503B] text-[#171C18] text-[10px] font-extrabold"
                    >
                      Customize
                    </button>
                  )}
                </div>
                {dc && (
                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      value={dc.frameShape}
                      onChange={(e) => patchDoor('door frame', { frameShape: e.target.value as DoorFrameShape })}
                      className="px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-slate-900 dark:text-[#EFE9DB] text-[11px] font-semibold"
                    >
                      <option value="arched">Arched Frame</option>
                      <option value="rectangular">Rect Frame</option>
                    </select>
                    <select
                      value={dc.openMode}
                      onChange={(e) => patchDoor('door mode', { openMode: e.target.value as DoorOpenMode })}
                      className="px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-slate-900 dark:text-[#EFE9DB] text-[11px] font-semibold"
                    >
                      <option value="hingedSide">Side Swing</option>
                      <option value="doubleSplit">Middle Split</option>
                      <option value="sliding">Sliding Up</option>
                    </select>
                    <select
                      value={dc.leafStyle}
                      onChange={(e) => patchDoor('door leaf', { leafStyle: e.target.value as DoorLeafStyle })}
                      className="px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-slate-900 dark:text-[#EFE9DB] text-[11px] font-semibold"
                    >
                      <option value="rusticWood">Rustic Wood</option>
                      <option value="woodPlank">Wooden Plank</option>
                      <option value="solidMetal">Solid Iron</option>
                      <option value="ironBars">Metal Bars</option>
                      <option value="jailCage">Jail Cage</option>
                    </select>
                    <select
                      value={dc.slotStyle}
                      onChange={(e) => patchDoor('door slot', { slotStyle: e.target.value as DoorSlotStyle })}
                      className="px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-slate-900 dark:text-[#EFE9DB] text-[11px] font-semibold"
                    >
                      <option value="none">Solid Leaf</option>
                      <option value="peepSlot">Peep Slot</option>
                      <option value="barredWindow">Barred Window</option>
                    </select>
                  </div>
                )}
              </div>
            );
          })()}

          {(currentEntity.kind === 'prop' || currentEntity.kind === 'checkpoint') && (
            <div className="p-2.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
              <select
                value={currentEntity.propPreset ?? ''}
                onChange={(e) =>
                  store.updateEntity(currentEntity.id, 'change prop structure', (ent) => ({
                    ...ent,
                    propPreset: (e.target.value || undefined) as PropPresetId | undefined,
                  }))
                }
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] text-slate-900 dark:text-[#EFE9DB] text-xs font-semibold"
              >
                <option value="">Standard Prop</option>
                <option value="savePlinth">Save / Spawn Plinth (Blue Glow)</option>
                <option value="tavern">Woodland Tavern</option>
                <option value="cottage">Burrow Cottage</option>
                <option value="dock">Lakeside Dock</option>
                <option value="campfire">Campfire Ring</option>
                <option value="craftingBench">Crafting Bench</option>
                <option value="signpost">Trail Signpost</option>
                <option value="choppingLog">Chopping Log (Axe Splits)</option>
                <option value="pullLever">Pull Lever (Switch)</option>
                <option value="pullRope">Pull Rope (Bell / Gate)</option>
                <option value="bed">Cozy Bed (Sleep &amp; Heal)</option>
                <option value="earthMound">Earth Mound (Shovel Dig)</option>
                <option value="gardenPatch">Garden Patch (Water / Hoe / Rake)</option>
                <option value="leafPile">Autumn Leaf Pile (Sweep / Rake)</option>
                <option value="ramp">Timber Stunt Ramp</option>
                <option value="flightCube">Flight Bonus Cube</option>
                <option value="boostPad">Turbo Boost Pad</option>
                <option value="roadBarrier">Road Hazard Barrier</option>
                <option value="checkpointArch">Rally Checkpoint Arch</option>
              </select>

              {isSavePlinthEntity(currentEntity) && (
                <div className="p-2.5 rounded-xl bg-[#0EA5E9]/10 border border-[#38BDF8]/30 space-y-2">
                  <div className="text-[11px] font-extrabold text-[#0284C7] dark:text-[#38BDF8]">
                    Save / Spawn Plinth
                  </div>
                  <p className="text-[10px] text-slate-600 dark:text-[#949BB0] leading-snug">
                    Touching this plinth in Play mode saves progress and opens the World Map to fast-travel to any discovered plinth.
                  </p>
                  <button
                    type="button"
                    onClick={async () => {
                      const existingId =
                        currentEntity.customAssetId ?? store.currentProject?.savePlinthAssetId;
                      const existingMeta = existingId
                        ? store.customAssets.find(
                            (a) => a.id === existingId && Boolean(a.objectRecipe)
                          )
                        : undefined;
                      if (existingMeta) {
                        if (!currentEntity.customAssetId) {
                          store.updateEntity(
                            currentEntity.id,
                            'link custom save plinth',
                            (ent) => ({
                              ...ent,
                              propPreset: 'savePlinth',
                              customAssetId: existingMeta.id,
                            }),
                            false
                          );
                        }
                        store.openObjectMaker(existingMeta.id);
                        return;
                      }
                      const doc = createSavePlinthObjectDoc();
                      const { buffer, root } = await buildAndExportObjectDocToGlb(doc);
                      disposeObject3D(root);
                      const saved = await store.saveGeneratedAsset({
                        name: 'Save / Spawn Plinth',
                        category: 'prop',
                        buffer,
                        objectRecipe: doc,
                        keepMetricScale: true,
                      });
                      store.updateProject(
                        'link project save plinth asset',
                        (proj) => ({ ...proj, savePlinthAssetId: saved.id }),
                        false
                      );
                      store.updateEntity(
                        currentEntity.id,
                        'link entity save plinth asset',
                        (ent) => ({
                          ...ent,
                          propPreset: 'savePlinth',
                          customAssetId: saved.id,
                        }),
                        false
                      );
                      store.openObjectMaker(saved.id);
                    }}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg bg-[#0EA5E9] hover:bg-[#0284C7] text-white text-[11px] font-extrabold transition-colors"
                  >
                    <Shapes size={13} />
                    <span>Modify Plinth in Object Editor</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {currentEntity.kind === 'fxEmitter' && (
            <FxEmitterInspector
              entity={currentEntity}
              store={store}
              onTriggerBurst={onTriggerFxBurst}
              onSaveToLibrary={onSaveEntityToFxLibrary}
            />
          )}

          {currentEntity.canopyTree && (
            <CanopyTreeInspector
              entity={currentEntity}
              store={store}
              onOpenStudio={() => store.openTreeMaker()}
              onOpenVertexPainter={() => store.setVertexPaintTarget(currentEntity.id)}
            />
          )}

          {currentEntity.platformerAddon && (
            <PlatformerModuleInspector store={store} entity={currentEntity} />
          )}

          {/* Roles & Logic (for characters) OR Material & Weathering (for props & buildings) */}
          {isChar ? (
            <div className="p-2.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] space-y-2.5 border-2 border-[#365B43]">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB0A3]">
                  Roles &amp; Logic
                </span>
                <span className="text-[10px] font-semibold text-[#3C5C47] dark:text-[#9CB0A3] tabular-nums">
                  {currentEntity.cards.length} {currentEntity.cards.length === 1 ? 'rule' : 'rules'}
                </span>
              </div>

              {/* Quick Character Role */}
              <div className="grid grid-cols-2 gap-1">
                {(
                  [
                    { id: 'buddy', label: 'Buddy', accent: '#2BB673', Icon: Shield },
                    { id: 'enemy', label: 'Enemy', accent: '#F2545B', Icon: Skull },
                    { id: 'neutralSpeaker', label: 'Speaker', accent: '#F3C454', Icon: Users, darkText: true },
                    { id: 'neutralSilent', label: 'Silent', accent: '#64748B', Icon: UserX },
                  ] as const
                ).map((role) => {
                  const active = activeRole === role.id;
                  const RIcon = role.Icon;
                  const darkText = 'darkText' in role && role.darkText;
                  return (
                    <button
                      key={role.id}
                      type="button"
                      onClick={() => applyCharacterRole(role.id)}
                      className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-[11px] font-bold border transition-colors ${
                        active
                          ? `${darkText ? 'text-[#171C18]' : 'text-white'} border-[#2F503B]`
                          : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-900 dark:text-[#EFE9DB] hover:border-[#F3C454]'
                      }`}
                      style={active ? { backgroundColor: role.accent } : undefined}
                    >
                      <RIcon size={12} />
                      <span>{role.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Active Logic Rules List */}
              {currentEntity.cards.length === 0 ? (
                <div className="px-2.5 py-2 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-[11px] text-[#3C5C47] dark:text-[#9CB0A3]">
                  No logic rules yet. Add a rule or open Logic Studio to customize behavior.
                </div>
              ) : (
                <div className="space-y-1 max-h-40 overflow-y-auto maker-scroll pr-0.5">
                  {currentEntity.cards.map((card, idx) => {
                    const enabled = card.isEnabled !== false;
                    return (
                      <div
                        key={card.id}
                        className={`flex items-start gap-1.5 px-2 py-1.5 rounded-lg border text-[11px] ${
                          enabled
                            ? 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-900 dark:text-[#EFE9DB]'
                            : 'bg-[#E6F0E4]/40 dark:bg-[#1B2F23]/40 border-[#365B43]/40 text-[#3C5C47] dark:text-[#9CB0A3] line-through opacity-70'
                        }`}
                      >
                        <span className="text-[10px] font-bold text-[#1D8A52] dark:text-[#F3C454] tabular-nums mt-0.5 shrink-0">
                          {idx + 1}.
                        </span>
                        <span className="flex-1 min-w-0 leading-snug break-words">
                          {ruleSentence(card)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            store.updateEntity(currentEntity.id, 'toggle rule', (ent) => ({
                              ...ent,
                              cards: ent.cards.map((c) =>
                                c.id === card.id ? { ...c, isEnabled: !enabled } : c
                              ),
                            }))
                          }
                          title={enabled ? 'Pause rule' : 'Enable rule'}
                          className={`p-1 rounded shrink-0 ${
                            enabled
                              ? 'text-[#2BB673] hover:bg-[#2BB673]/15'
                              : 'text-[#3C5C47] dark:text-[#9CB0A3] hover:bg-black/10'
                          }`}
                        >
                          <Power size={11} />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            store.updateEntity(currentEntity.id, 'delete rule', (ent) => ({
                              ...ent,
                              cards: ent.cards.filter((c) => c.id !== card.id),
                            }))
                          }
                          title="Delete rule"
                          className="p-1 rounded text-[#3C5C47] dark:text-[#9CB0A3] hover:text-[#F2545B] hover:bg-[#F2545B]/10 shrink-0"
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => store.addEmptyCard(currentEntity.id)}
                  className="py-1.5 px-2 rounded-lg bg-[#2BB673]/20 hover:bg-[#2BB673]/30 border border-[#2BB673]/60 text-[#146C43] dark:text-[#6EE7B7] text-[11px] font-bold inline-flex items-center justify-center gap-1"
                >
                  <Plus size={12} />
                  <span>Add Rule</span>
                </button>
                <button
                  type="button"
                  onClick={() => store.setSelectedTab('logic')}
                  className="py-1.5 px-2 rounded-lg bg-[#F3C454] hover:bg-[#F7D174] border border-[#2F503B] text-[#171C18] text-[11px] font-extrabold inline-flex items-center justify-center gap-1"
                >
                  <SlidersHorizontal size={11} />
                  <span>Logic Studio</span>
                </button>
              </div>
            </div>
          ) : (
            currentEntity.kind !== 'fxEmitter' && currentEntity.kind !== 'light' && (
              <div className="p-2.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB0A3]">
                    Material &amp; Weathering
                  </span>
                  {currentEntity.materialVariant && (
                    <button
                      type="button"
                      onClick={() =>
                        store.updateEntity(currentEntity.id, 'reset material', (ent) => ({
                          ...ent,
                          materialVariant: undefined,
                        }))
                      }
                      className="text-[10px] font-bold text-[#1D8A52] dark:text-[#F3C454] hover:underline"
                    >
                      Reset
                    </button>
                  )}
                </div>
                <div className="flex items-center justify-between text-[11px] font-semibold">
                  <span>Tint Color</span>
                  <input
                    type="color"
                    value={currentEntity.materialVariant?.colorHex ?? '#ffffff'}
                    onChange={(e) =>
                      store.updateEntity(
                        currentEntity.id,
                        'tint material',
                        (ent) => ({
                          ...ent,
                          materialVariant: { ...ent.materialVariant, colorHex: e.target.value },
                        }),
                        false
                      )
                    }
                    className="w-7 h-6 rounded border border-[#365B43] bg-transparent cursor-pointer"
                  />
                </div>
                <label className="block space-y-0.5">
                  <div className="flex justify-between text-[10px] font-semibold">
                    <span>Wear Intensity</span>
                    <span className="tabular-nums">
                      {Math.round((currentEntity.materialVariant?.wearFactor ?? 0) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={currentEntity.materialVariant?.wearFactor ?? 0}
                    onChange={(e) =>
                      store.updateEntity(
                        currentEntity.id,
                        'adjust wear factor',
                        (ent) => ({
                          ...ent,
                          materialVariant: { ...ent.materialVariant, wearFactor: Number(e.target.value) },
                        }),
                        false
                      )
                    }
                    className="w-full accent-[#F3C454]"
                  />
                </label>
                <div className="grid grid-cols-5 gap-1">
                  {WEATHERING_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        store.updateEntity(currentEntity.id, 'weathering preset', (ent) => ({
                          ...ent,
                          materialVariant: {
                            ...ent.materialVariant,
                            weathering: preset.id,
                            weatheringIntensity: ent.materialVariant?.weatheringIntensity ?? 0.65,
                          },
                        }))
                      }
                      className={`py-1 px-1 rounded-lg text-[9px] font-bold truncate border ${
                        (currentEntity.materialVariant?.weathering ?? 'none') === preset.id
                          ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                          : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-[#3C5C47] dark:text-[#9CB0A3]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            )
          )}

          {/* Contextual Actions */}
          <div className="pt-2 border-t border-[#365B43]/60 space-y-1.5">
            {(currentEntity.kind === 'npc' || currentEntity.kind === 'baddie' || currentEntity.kind === 'sign') && (
              <button
                type="button"
                onClick={() => onOpenChatBubbleForEntity(currentEntity.id)}
                className="w-full py-2 rounded-xl bg-[#38BDF8]/15 border border-[#38BDF8]/40 text-xs font-bold text-[#0EA5E9] dark:text-[#38BDF8] hover:bg-[#38BDF8]/25 inline-flex items-center justify-center gap-1.5"
              >
                <MessageCircle size={13} />
                <span>Customize Chat Bubble</span>
              </button>
            )}

            {currentEntity.kind !== 'fxEmitter' && (
              <button
                type="button"
                onClick={() => store.setVertexPaintTarget(currentEntity.id)}
                className="w-full py-2 rounded-xl bg-[#EC4899]/15 border border-[#EC4899]/40 text-xs font-bold text-[#EC4899] hover:bg-[#EC4899]/25 inline-flex items-center justify-center gap-1.5"
              >
                <Paintbrush size={13} />
                <span>Vertex Paint &amp; Degrade</span>
              </button>
            )}

            {currentEntity.buildingBlock && (
              <button
                type="button"
                disabled={savingBuildingAsset}
                onClick={async () => {
                  if (savingBuildingAsset || !currentEntity.buildingBlock) return;
                  setSavingBuildingAsset(true);
                  let rawGrp: ReturnType<typeof buildBuildingBlockMesh> | null = null;
                  let thumbGrp: ReturnType<typeof buildBuildingBlockMesh> | null = null;
                  try {
                    rawGrp = buildBuildingBlockMesh(currentEntity.buildingBlock, 1, 0);
                    const buffer = await exportObjectGroupToGlbBuffer(rawGrp);
                    thumbGrp = buildBuildingBlockMesh(currentEntity.buildingBlock, 1, 0);
                    if (currentEntity.vertexPaintStrokes?.length) {
                      applyVertexPaintStrokesToObject(thumbGrp, currentEntity.vertexPaintStrokes);
                    }
                    const thumbnailOverride = await renderObject3DThumbnail(thumbGrp);
                    await store.saveGeneratedAsset({
                      name: currentEntity.name,
                      category: 'building',
                      buffer,
                      buildingBlock: JSON.parse(JSON.stringify(currentEntity.buildingBlock)),
                      vertexPaintStrokes: currentEntity.vertexPaintStrokes,
                      thumbnailOverride,
                      keepMetricScale: true,
                    });
                    setSavedBuildingAssetNote(`Saved "${currentEntity.name}"`);
                    window.setTimeout(() => setSavedBuildingAssetNote(null), 2400);
                  } finally {
                    if (rawGrp) disposeObject3D(rawGrp);
                    if (thumbGrp) disposeObject3D(thumbGrp);
                    setSavingBuildingAsset(false);
                  }
                }}
                className="w-full py-2 rounded-xl bg-[#F3C454]/20 border border-[#F3C454]/60 text-xs font-extrabold text-[#8A5B00] dark:text-[#F3C454] hover:bg-[#F3C454]/30 inline-flex items-center justify-center gap-1.5"
              >
                <Save size={13} />
                <span>
                  {savingBuildingAsset ? 'Saving Block…' : savedBuildingAssetNote ?? 'Save Block to Buildings'}
                </span>
              </button>
            )}

            {selectedEntityCustom && (
              <button
                type="button"
                onClick={() => {
                  if (selectedEntityCustom.category === 'plant') store.openPlantMaker(selectedEntityCustom.id);
                  else if (selectedEntityCustom.category === 'character') store.openCharacterMaker(selectedEntityCustom.id);
                  else if (selectedEntityCustom.category === 'tree') store.openTreeMaker(selectedEntityCustom.id);
                  else store.openObjectMaker(selectedEntityCustom.id);
                }}
                className="w-full py-2 rounded-xl bg-[#F3C454] hover:bg-[#F7D174] border-2 border-[#2F503B] text-[#171C18] text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
              >
                {selectedEntityCustom.category === 'character' ? <User size={13} /> : <Shapes size={13} />}
                <span>Edit Source in Maker</span>
              </button>
            )}

            {(currentEntity.monsterConfig ||
              (!selectedEntityCustom && (currentEntity.kind === 'baddie' || currentEntity.kind === 'npc'))) && (
              <button
                type="button"
                onClick={() =>
                  store.openMonsterMaker({
                    entityId: currentEntity.id,
                    blueprint: currentEntity.monsterConfig ?? undefined,
                  })
                }
                className="w-full py-2 rounded-xl bg-[#EC4899]/15 border border-[#EC4899]/40 text-[#EC4899] hover:bg-[#EC4899]/25 text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
              >
                <Sparkles size={13} />
                <span>
                  {currentEntity.monsterConfig
                    ? 'Edit in Creature Maker'
                    : 'Make Creature (4/6/8 Legs)'}
                </span>
              </button>
            )}

            {currentEntity.kind !== 'fxEmitter' && (envType === 'openWorld' || envType === 'castle') && (
              <button
                type="button"
                onClick={() => {
                  if (currentEntity.customAssetId) {
                    onAddVistaItem('custom', currentEntity.customAssetId, currentEntity.name);
                    return;
                  }
                  const lower = currentEntity.name.toLowerCase();
                  const mappedKind: VistaPropKind = lower.includes('pine')
                    ? 'pineCluster'
                    : lower.includes('birch')
                    ? 'birchCluster'
                    : lower.includes('tree') || lower.includes('oak')
                    ? 'oakCluster'
                    : lower.includes('tower') || lower.includes('castle') || lower.includes('ruin')
                    ? 'castleRuins'
                    : lower.includes('mountain') || lower.includes('peak')
                    ? 'mountain'
                    : 'boulderRidge';
                  onAddVistaItem(mappedKind, undefined, currentEntity.name);
                }}
                className="w-full py-2 rounded-xl bg-[#2BB673]/20 border border-[#2BB673]/50 text-xs font-bold text-[#146C43] dark:text-[#6EE7B7] hover:bg-[#2BB673]/30 inline-flex items-center justify-center gap-1.5"
              >
                <Mountain size={13} />
                <span>Place Copy on Distant Horizon</span>
              </button>
            )}

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => store.setSelectedTab('logic')}
                className="py-2 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] hover:border-[#F3C454] text-[11px] font-bold text-slate-900 dark:text-[#EFE9DB]"
              >
                Rules ({currentEntity.cards.length})
              </button>
              <button
                type="button"
                onClick={() => store.deleteEntity(currentEntity.id)}
                className="py-2 rounded-xl bg-[#F2545B]/15 border border-[#F2545B]/40 text-[11px] font-bold text-[#F2545B] hover:bg-[#F2545B]/25 inline-flex items-center justify-center gap-1"
              >
                <Trash2 size={12} />
                <span>Delete</span>
              </button>
            </div>
          </div>
        </>
        );
      })() : showBuildingPlacementInspector ? (
        (() => {
          const isDoorTool = activeBuildShape === 'door' || activeBuildShape === 'rusticDoor';
          const [baseW, baseH, baseD] = isDoorTool
            ? [2.0, 2.4, 0.7]
            : getBuildingShapeBaseSize(activeBuildShape);
          const curW = Number((baseW * activeBlockAdjustments.scaleX).toFixed(2));
          const curH = Number((baseH * activeBlockAdjustments.scaleY).toFixed(2));
          const curD = Number((baseD * activeBlockAdjustments.scaleZ).toFixed(2));
          return (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Box size={15} className="text-[#F3C454]" />
                  <h2 className="text-sm font-extrabold">Building Placement</h2>
                </div>
                <button
                  type="button"
                  onClick={() => toggleKeepToolAdjustments()}
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold border ${
                    keepToolAdjustments
                      ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                      : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-[#3C5C47] dark:text-[#9CB0A3]'
                  }`}
                >
                  Keep: {keepToolAdjustments ? 'ON' : 'OFF'}
                </button>
              </div>
              <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
                <div className="text-[11px] font-bold text-[#8A5B00] dark:text-[#F3C454] tabular-nums">
                  Preview: {curW.toFixed(2)}×{curH.toFixed(2)}×{curD.toFixed(2)}m @{' '}
                  {Math.round(activeBlockAdjustments.rotation)}°
                </div>
                {[
                  { label: 'Width (X)', val: curW, base: baseW, key: 'scaleX' },
                  { label: 'Height (Y)', val: curH, base: baseH, key: 'scaleY' },
                  { label: 'Length (Z)', val: curD, base: baseD, key: 'scaleZ' },
                ].map((d) => (
                  <label key={d.key} className="block space-y-0.5">
                    <div className="flex justify-between text-[10px] font-semibold">
                      <span>{d.label}</span>
                      <span className="tabular-nums">{d.val.toFixed(2)}m</span>
                    </div>
                    <input
                      type="range"
                      min={0.2}
                      max={6.0}
                      step={0.05}
                      value={d.val}
                      onChange={(e) => {
                        if (!keepToolAdjustments) toggleKeepToolAdjustments();
                        setActiveBlockAdjustments((prev) => ({
                          ...prev,
                          [d.key]: Number((Number(e.target.value) / d.base).toFixed(3)),
                        }));
                      }}
                      className="w-full accent-[#F3C454]"
                    />
                  </label>
                ))}
                <div className="grid grid-cols-4 gap-1 pt-1">
                  {[-90, -45, 45, 90].map((delta) => (
                    <button
                      key={delta}
                      type="button"
                      onClick={() => {
                        if (!keepToolAdjustments) toggleKeepToolAdjustments();
                        setActiveBlockAdjustments((prev) => ({
                          ...prev,
                          rotation: (Math.round((prev.rotation + delta) / 45) * 45 + 360) % 360,
                        }));
                      }}
                      className="py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] hover:border-[#F3C454] text-[10px] font-bold"
                    >
                      {delta > 0 ? `+${delta}°` : `${delta}°`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
                <div className="flex items-center justify-between">
                  <FieldLabel text="Curve Placement" />
                  <button
                    type="button"
                    onClick={() => setCurveGuideEnabled((v) => !v)}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold border ${
                      curveGuideEnabled
                        ? 'bg-[#2BB673] border-[#2F503B] text-[#0D1A12]'
                        : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-900 dark:text-[#EFE9DB]'
                    }`}
                  >
                    {curveGuideEnabled ? 'Active' : 'Enable'}
                  </button>
                </div>
                {curveGuideEnabled && (
                  <div className="space-y-2">
                    <div className="grid grid-cols-3 gap-1">
                      {(['arc', 'sCurve', 'semiCircle', 'circle', 'free'] as CurveGuidePresetId[]).map(
                        (p) => (
                          <button
                            key={p}
                            type="button"
                            onClick={() => applyBuildingCurvePreset(p)}
                            className={`py-1 rounded-lg text-[10px] font-bold border ${
                              buildingCurve.preset === p
                                ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                                : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-900 dark:text-[#EFE9DB]'
                            }`}
                          >
                            {p}
                          </button>
                        )
                      )}
                    </div>
                    {buildingCurve.preset !== 'free' ? (
                      <>
                        <label className="block space-y-0.5 text-[10px] font-semibold">
                          <span>Span ({curveSpan}m)</span>
                          <input
                            type="range"
                            min={4}
                            max={28}
                            value={curveSpan}
                            onChange={(e) => {
                              const v = Number(e.target.value);
                              setCurveSpan(v);
                              applyBuildingCurvePreset(buildingCurve.preset, v, curveBend);
                            }}
                            className="w-full accent-[#2BB673]"
                          />
                        </label>
                        <label className="block space-y-0.5 text-[10px] font-semibold">
                          <span>Bend ({curveBend.toFixed(1)}m)</span>
                          <input
                            type="range"
                            min={-10}
                            max={10}
                            step={0.5}
                            value={curveBend}
                            onChange={(e) => {
                              const v = Number(e.target.value);
                              setCurveBend(v);
                              applyBuildingCurvePreset(buildingCurve.preset, curveSpan, v);
                            }}
                            className="w-full accent-[#2BB673]"
                          />
                        </label>
                      </>
                    ) : (
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => setCurvePickMode((v) => !v)}
                          className={`flex-1 py-1 rounded-lg text-[10px] font-extrabold border ${
                            curvePickMode
                              ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                              : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-900 dark:text-[#EFE9DB]'
                          }`}
                        >
                          {curvePickMode ? 'Clicking Terrain…' : 'Pick Points'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setBuildingCurve((p) => ({ ...p, points: [] }))}
                          className="px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-[10px] font-bold"
                        >
                          Clear
                        </button>
                      </div>
                    )}
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={2}
                        max={36}
                        value={curveBlockCount}
                        onChange={(e) =>
                          setCurveBlockCount(Math.max(2, Math.min(36, Number(e.target.value) || 2)))
                        }
                        className="w-14 px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-xs font-bold tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (buildingCurve.points.length < 2) return;
                          const len = computeCurveLength(buildingCurve);
                          setCurveBlockCount(
                            Math.max(2, Math.min(36, Math.round(len / Math.max(0.4, placementGhostSize[0]))))
                          );
                        }}
                        className="px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-[10px] font-bold"
                      >
                        Auto-Fit
                      </button>
                      <button
                        type="button"
                        disabled={buildingCurve.points.length < 2}
                        onClick={handleStampBuildingCurveBlocks}
                        className="flex-1 py-1 rounded-lg bg-[#2BB673] border border-[#2F503B] disabled:opacity-40 text-[#0D1A12] text-[10px] font-extrabold"
                      >
                        Stamp {curveBlockCount}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })()
      ) : domain === 'platformerKit' ? (
        <div className="space-y-3">
          <SideScrollerStyleInspector store={store} level={currentLevel} />
          <PlatformerMovementInspector store={store} level={currentLevel} />
        </div>
      ) : domain === 'particleFx' ? (
        (() => {
          const customCount = allFxTemplates.filter((t) => t.isCustom).length;
          const catTabs: FxLibraryCategory[] = [
            'all',
            'fireHeat',
            'weather',
            'magic',
            'nature',
            'critters',
            ...(customCount > 0 ? (['custom'] as FxLibraryCategory[]) : []),
          ];
          const filteredFx = allFxTemplates.filter(
            (t) => fxCategoryFilter === 'all' || t.category === fxCategoryFilter
          );
          return (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles size={16} className="text-[#F3C454]" />
                  <h2 className="text-sm font-extrabold">Particle FX</h2>
                </div>
                <button
                  type="button"
                  onClick={() => store.setShowingFxLibrary(!store.showingFxLibrary)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-extrabold border ${
                    store.showingFxLibrary
                      ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                      : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-900 dark:text-[#EFE9DB]'
                  }`}
                >
                  {store.showingFxLibrary ? 'Hide Bottom Dock' : 'Open Dock'}
                </button>
              </div>

              <div className="flex flex-wrap gap-1">
                {catTabs.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setFxCategoryFilter(cat)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors ${
                      fxCategoryFilter === cat
                        ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                        : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-[#3C5C47] dark:text-[#9CB0A3]'
                    }`}
                  >
                    {FX_LIBRARY_CATEGORY_LABELS[cat]}
                  </button>
                ))}
              </div>

              <div className="space-y-1.5">
                {filteredFx.map((tpl) => {
                  const armed = placeFxTemplateId === tpl.id;
                  return (
                    <div
                      key={tpl.id}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData(FX_DRAG_MIME, tpl.id);
                        e.dataTransfer.setData('text/plain', tpl.id);
                        e.dataTransfer.effectAllowed = 'copy';
                        onDragStartFxTemplate?.(tpl);
                      }}
                      onDragEnd={() => onDragEndFxTemplate?.()}
                      className={`p-2 rounded-xl border-2 transition-all cursor-grab active:cursor-grabbing ${
                        armed
                          ? 'bg-[#F3C454]/15 border-[#F3C454]'
                          : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43] hover:border-[#F3C454]/70'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectPlaceFxTemplate?.(armed ? null : tpl)}
                          className="flex-1 min-w-0 flex items-center gap-2 text-left"
                        >
                          <span
                            className="w-6 h-6 rounded-lg shrink-0 flex items-center justify-center text-white"
                            style={{
                              background: `linear-gradient(135deg, ${tpl.accentHex}, ${tpl.secondaryHex})`,
                            }}
                          >
                            <Sparkles size={12} />
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-extrabold truncate">{tpl.name}</div>
                            <div className="text-[10px] text-[#3C5C47] dark:text-[#9CB0A3] truncate">
                              {armed ? 'Click ground in 3D to drop' : tpl.summary}
                            </div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => onQuickPlaceFxCenter?.(tpl)}
                          title={`Drop ${tpl.name} into center of scene`}
                          className="px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] hover:bg-[#F3C454] hover:border-[#2F503B] hover:text-[#171C18] text-[10px] font-extrabold shrink-0"
                        >
                          + Add
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()
      ) : (
        <MakerCard padding="p-4" className="!bg-[#D1E2CE] dark:!bg-[#0F1C14] !border-2 !border-[#365B43] space-y-2.5">
          <div className="flex items-center gap-2">
            <Sparkles size={15} className="text-[#F3C454]" />
            <h3 className="text-sm font-extrabold">World Job Inspector</h3>
          </div>
          <p className="text-xs text-[#3C5C47] dark:text-[#9CB0A3] leading-relaxed">
            Click any character, chest, door, lake, cave, or trail in the scene (or pick a job from the left panel) to inspect its contextual tools here.
          </p>
          <div className="text-[11px] font-semibold text-[#3C5C47] dark:text-[#9CB0A3] pt-1 tabular-nums">
            <span className="text-[#1D8A52] dark:text-[#F3C454]">{currentLevel.entities.length} objects</span>
            <span> · </span>
            <span className="text-[#2BB673]">{(terrain.waterBodies ?? []).length} water</span>
            <span> · </span>
            <span className="text-[#F3C454]">{(terrain.caves ?? []).length} caves</span>
          </div>
        </MakerCard>
      )}
    </aside>
  );
};

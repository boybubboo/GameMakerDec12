import React, { useMemo, useState } from 'react';
import {
  Brush,
  Camera,
  ChevronLeft,
  ChevronRight,
  Compass,
  Droplets,
  Eraser,
  Eye,
  Footprints,
  GripVertical,
  Grid2x2,
  Layers,
  Mountain,
  Orbit,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Save,
  Search,
  Sparkles,
  Stamp,
  Trash2,
  Trees,
  Undo2,
  Waves,
  X,
} from 'lucide-react';
import type {
  CaveGrotto,
  CaveSurfacePresetId,
  CustomAssetMeta,
  FxEmitterConfig,
  GrassFieldConfig,
  LevelEntity,
  RockPatternKind,
  RockScatterStyleConfig,
  RockShapeKind,
  TerrainBrush,
  TerrainBrushFalloff,
  TreeMossConfig,
  WaterBodyConfig,
  WaterBodyKind,
} from '../../types/maker';
import {
  TREE_MOSS_COLOR_SWATCHES,
  TREE_MOSS_PLACEMENT_OPTIONS,
} from '../../data/canopyEnginePresets';
import {
  BUILTIN_FX_EFFECT_LIBRARY,
  FX_LIBRARY_CATEGORY_LABELS,
  type FxLibraryCategory,
  type FxLibraryTemplate,
} from '../../data/fxEffectLibrary';
import {
  CAVE_SURFACE_PRESET_CARDS,
  IN_GAME_FLORA_CATALOG,
  IN_GAME_GEO_ELEMENTS,
  IN_GAME_TERRAIN_BRUSHES,
  WATER_ARCHETYPE_PRESETS,
  WORLD_BUILDER_CATEGORIES,
  WORLD_BUILDER_DRAG_MIME,
  type FloraEraseScope,
  type FloraSubTab,
  type TerrainSubTab,
  type WorldBuilderCameraMode,
  type WorldBuilderDragPayload,
  type WorldInteractionMode,
} from '../../utils/world/inGameWorldBuilder';
import type { InGameWorldBuilderHudState } from '../../three/world/inGameWorldBuilderRuntime';
import {
  WorldBuilderHoverTooltip,
  WorldBuilderToolArtwork,
  getWorldBuilderTooltipCopy,
  type WorldBuilderTooltipState,
} from './WorldBuilderToolArtwork';

interface InGameWorldBuilderStudioProps {
  state: InGameWorldBuilderHudState;
  customAssets?: CustomAssetMeta[];
  onOpenLauncher: () => void;
  onClose: () => void;
  onSaveToLevel: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onSetCameraMode: (mode: WorldBuilderCameraMode) => void;
  onToggleWalkMode: () => void;
  onSetTerrainSubTab: (tab: TerrainSubTab) => void;
  onSetFloraSubTab: (tab: FloraSubTab) => void;
  onSetFloraEraseScope: (scope: FloraEraseScope) => void;
  onSetInteractionMode: (mode: WorldInteractionMode) => void;
  onSetTerrainBrush: (brush: TerrainBrush) => void;
  onSetWaterBrush: (brush: 'paintWaterLake' | 'carveRiver') => void;
  onSetGeoElement: (elementId: string) => void;
  onSetFloraItem: (itemId: string) => void;
  onSetWaterArchetype: (archetypeId: string, applyToSelected?: boolean) => void;
  onSetFxTemplate: (templateId: string) => void;
  onSetBrushSettings: (patch: Partial<{
    radius: number;
    strength: number;
    falloff: TerrainBrushFalloff;
    stampScale: number;
    stampRotationDeg: number;
    naturalBaseDressing: boolean;
  }>) => void;
  onRotateStamp: (deltaDeg: number) => void;
  onSetRockStyle: (patch: Partial<RockScatterStyleConfig>) => void;
  onToggleCaveXRay: () => void;
  onToggleClayView: () => void;
  onSelectWaterBody: (id: string, focus?: boolean) => void;
  onAddWaterBody: (kind: WaterBodyKind) => void;
  onPatchWaterBody: (patch: Partial<WaterBodyConfig>, recarve?: boolean) => void;
  onDeleteWaterBody: () => void;
  onSelectCave: (id: string, focus?: boolean) => void;
  onApplyCavePreset: (preset: CaveSurfacePresetId) => void;
  onPatchCave: (patch: Partial<CaveGrotto>) => void;
  onDeleteCave: () => void;
  onRunAutoSlopeWeathering: () => void;
  onPatchGrassConfig: (patch: Partial<GrassFieldConfig>) => void;
  onSetTreeMossConfig: (patch: Partial<TreeMossConfig>) => void;
  onApplyTreeMossToForest: () => void;
  onSelectFxEntity: (id: string, focus?: boolean) => void;
  onQuickSpawnFx: (tpl: FxLibraryTemplate) => void;
  onUpdateSelectedFx: (
    patch: Partial<FxEmitterConfig>,
    entityPatch?: Partial<Pick<LevelEntity, 'scale' | 'name'>>
  ) => void;
  onDeleteSelectedFx: () => void;
  onStartDragPayload: (payload: WorldBuilderDragPayload) => void;
  onEndDragPayload: () => void;
}

const FX_TABS: FxLibraryCategory[] = ['all', 'fireHeat', 'weather', 'magic', 'nature', 'critters'];

const PANEL_STYLE: React.CSSProperties = {
  background:
    'radial-gradient(ellipse at top left, rgba(78, 48, 26, 0.42), transparent 70%), linear-gradient(180deg, rgba(38, 22, 12, 0.98) 0%, rgba(22, 12, 6, 0.98) 100%)',
  color: '#F4EDE0',
};

const HEADER_STYLE: React.CSSProperties = {
  background: 'linear-gradient(90deg, #442614 0%, #5d341b 50%, #442614 100%)',
};

export const InGameWorldBuilderStudio: React.FC<InGameWorldBuilderStudioProps> = ({
  state,
  customAssets = [],
  onOpenLauncher,
  onClose,
  onSaveToLevel,
  onUndo,
  onRedo,
  onSetCameraMode,
  onToggleWalkMode,
  onSetTerrainSubTab,
  onSetFloraSubTab,
  onSetFloraEraseScope,
  onSetInteractionMode,
  onSetTerrainBrush,
  onSetWaterBrush,
  onSetGeoElement,
  onSetFloraItem,
  onSetWaterArchetype,
  onSetFxTemplate,
  onSetBrushSettings,
  onRotateStamp,
  onSetRockStyle,
  onToggleCaveXRay,
  onToggleClayView,
  onSelectWaterBody,
  onAddWaterBody,
  onPatchWaterBody,
  onDeleteWaterBody,
  onSelectCave,
  onApplyCavePreset,
  onPatchCave,
  onDeleteCave,
  onRunAutoSlopeWeathering,
  onPatchGrassConfig,
  onSetTreeMossConfig,
  onApplyTreeMossToForest,
  onSelectFxEntity,
  onQuickSpawnFx,
  onUpdateSelectedFx,
  onDeleteSelectedFx,
  onStartDragPayload,
  onEndDragPayload,
}) => {
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [fxCategory, setFxCategory] = useState<FxLibraryCategory>('all');
  const [fxQuery, setFxQuery] = useState('');
  const [hoveredTooltip, setHoveredTooltip] = useState<WorldBuilderTooltipState | null>(null);

  const cat = state.activeCategory;

  const showTooltip = (
    el: HTMLElement,
    info: {
      title: string;
      description: string;
      tip?: string;
      accentHex?: string;
      secondaryHex?: string;
      artId?: string;
      fxTemplate?: FxLibraryTemplate;
      placement: 'right' | 'left' | 'bottom';
    }
  ) => {
    const rect = el.getBoundingClientRect();
    // Anchor cleanly to the outer panel edge for left/right panels so the tooltip never overlaps sibling cards
    const panel = el.closest('aside');
    const panelRect = panel ? panel.getBoundingClientRect() : rect;
    setHoveredTooltip({
      ...info,
      anchorRect: {
        left: info.placement === 'left' ? panelRect.left : rect.left,
        right: info.placement === 'right' ? panelRect.right : rect.right,
        top: rect.top,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
      },
    });
  };

  const clearTooltip = () => setHoveredTooltip(null);

  const activeCategoryMeta = useMemo(
    () => WORLD_BUILDER_CATEGORIES.find((c) => c.id === cat) ?? WORLD_BUILDER_CATEGORIES[1],
    [cat]
  );

  const filteredFxTemplates = useMemo(() => {
    const q = fxQuery.trim().toLowerCase();
    return BUILTIN_FX_EFFECT_LIBRARY.filter((tpl) => {
      if (fxCategory !== 'all' && tpl.category !== fxCategory) return false;
      if (!q) return true;
      return (
        tpl.name.toLowerCase().includes(q) ||
        tpl.summary.toLowerCase().includes(q) ||
        tpl.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [fxCategory, fxQuery]);

  const customFloraAssets = useMemo(
    () => customAssets.filter((a) => a.category === 'plant'),
    [customAssets]
  );

  if (!cat) return null;

  const selectedWaterBody =
    state.waterBodies.find((b) => b.id === state.selectedWaterBodyId) ?? state.waterBodies[0] ?? null;
  const selectedCave =
    state.caves.find((c) => c.id === state.selectedCaveId) ?? state.caves[0] ?? null;
  const selectedFxEntity =
    state.fxEntities.find((e) => e.id === state.selectedFxEntityId) ?? state.fxEntities[0] ?? null;

  const beginDrag = (e: React.DragEvent, payload: WorldBuilderDragPayload) => {
    e.dataTransfer.setData(WORLD_BUILDER_DRAG_MIME, JSON.stringify(payload));
    e.dataTransfer.effectAllowed = 'copy';
    onStartDragPayload(payload);
  };

  const renderCategoryIcon = () => {
    if (cat === 'terrain') return <Mountain className="w-3.5 h-3.5 text-[#D97706]" />;
    if (cat === 'water') return <Waves className="w-3.5 h-3.5 text-[#0EA5E9]" />;
    if (cat === 'flora') return <Trees className="w-3.5 h-3.5 text-[#22C55E]" />;
    return <Sparkles className="w-3.5 h-3.5 text-[#F59E0B]" />;
  };

  const leftTitle =
    cat === 'terrain'
      ? 'Terrain & Geology'
      : cat === 'water'
      ? 'Water Library'
      : cat === 'flora'
      ? 'Flora & Grass'
      : 'Particle FX Library';

  const leftSubMeta =
    cat === 'terrain'
      ? `${state.caves.length} caves · Sculpt, caves & elements`
      : cat === 'water'
      ? `${state.waterBodies.length} water bodies · ${WATER_ARCHETYPE_PRESETS.length} water types`
      : cat === 'flora'
      ? 'Drag onto world, stamp or brush paint'
      : `${filteredFxTemplates.length} effects · Drag or click to place`;

  const rightTitle =
    cat === 'terrain'
      ? state.terrainSubTab === 'caves'
        ? 'Cave Carving & Interior'
        : state.terrainSubTab === 'elements'
        ? 'Geology & Element Tools'
        : 'Terrain Brush Controls'
      : cat === 'water'
      ? 'Water Shaping & Properties'
      : cat === 'flora'
      ? state.floraSubTab === 'grass'
        ? 'Stylized Grass Controls'
        : 'Planting & Brush Tools'
      : 'FX Emitter Inspector';

  return (
    <div
      className="fixed inset-0 z-40 pointer-events-none select-none overflow-hidden"
      data-testid={`world-builder-studio-${cat}`}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      {/* =================================================================== */}
      {/* TOP FLOATING STUDIO CONTROL STRIP                                   */}
      {/* =================================================================== */}
      <div
        className="fixed top-[60px] left-1/2 -translate-x-1/2 z-[45] pointer-events-auto flex flex-nowrap items-center justify-center gap-1.5 px-3 py-1.5 rounded-full border border-[#f6c166]/70 shadow-[0_6px_24px_rgba(0,0,0,0.72)] max-w-[96vw] whitespace-nowrap"
        style={{ backgroundColor: 'rgba(30, 16, 7, 0.96)' }}
      >
        <button
          type="button"
          onClick={onOpenLauncher}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#3a2010] border border-[#a26835] text-[11px] font-bold text-[#faedd4] hover:bg-[#533017] hover:border-[#f6c166] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          title="Switch world builder category (B)"
        >
          <Grid2x2 className="w-3.5 h-3.5 text-[#f6c166]" />
          <span>{activeCategoryMeta.label}</span>
        </button>

        <span className="text-[#82542a] text-xs" aria-hidden="true">|</span>

        {/* Camera Mode Segmented Controls */}
        <div className="flex items-center gap-0.5 p-0.5 rounded-full bg-[#140a04] border border-[#5d341b]">
          {(
            [
              { id: 'hero', label: 'Hero', tipId: 'cam_hero', Icon: Camera },
              { id: 'birdEye', label: "Bird's-Eye", tipId: 'cam_birdEye', Icon: Compass },
              { id: 'freeCam', label: 'Free-Cam', tipId: 'cam_freeCam', Icon: Orbit },
            ] as const
          ).map(({ id, label, tipId, Icon }) => {
            const active = state.cameraMode === id;
            const copy = getWorldBuilderTooltipCopy(tipId, label);
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSetCameraMode(id)}
                onMouseEnter={(e) =>
                  showTooltip(e.currentTarget, {
                    title: `${label} Camera`,
                    description: copy.description,
                    tip: copy.tip,
                    accentHex: '#FF9F38',
                    placement: 'bottom',
                  })
                }
                onMouseLeave={clearTooltip}
                className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#e09f3e] text-[#1a0f07]'
                    : 'text-[#cfb692] hover:text-[#faedd4]'
                }`}
              >
                <Icon className="w-3 h-3" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {/* Walk / Edit Toggle */}
        <button
          type="button"
          onClick={onToggleWalkMode}
          onMouseEnter={(e) => {
            const copy = getWorldBuilderTooltipCopy('cam_walk', 'Walk Hero');
            showTooltip(e.currentTarget, {
              title: state.walkMode ? 'Return to Sculpting' : 'Walk & Explore',
              description: copy.description,
              tip: copy.tip,
              accentHex: '#22C55E',
              placement: 'bottom',
            });
          }}
          onMouseLeave={clearTooltip}
          className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            state.walkMode
              ? 'bg-[#22C55E] text-[#07200e] border-[#86efac]'
              : 'bg-[#2a170c] text-[#faedd4] border-[#7d4e25] hover:bg-[#3d2212]'
          }`}
        >
          <Footprints className="w-3 h-3" />
          <span>{state.walkMode ? 'Walking' : 'Walk Hero'}</span>
        </button>

        {/* Undo / Redo */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={!state.canUndo}
            onClick={onUndo}
            className="p-1.5 rounded-full bg-[#2a170c] border border-[#683f1d] text-[#faedd4] hover:border-[#f6c166] disabled:opacity-40 transition-colors cursor-pointer"
            title="Undo last edit (Ctrl+Z)"
            aria-label="Undo"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={!state.canRedo}
            onClick={onRedo}
            className="p-1.5 rounded-full bg-[#2a170c] border border-[#683f1d] text-[#faedd4] hover:border-[#f6c166] disabled:opacity-40 transition-colors cursor-pointer"
            title="Redo edit (Ctrl+Y)"
            aria-label="Redo"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Save to Level */}
        <button
          type="button"
          onClick={onSaveToLevel}
          className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            state.dirtyEditCount > 0
              ? 'bg-[#e09f3e] text-[#1a0f07] hover:bg-[#f6c166]'
              : 'bg-[#2a170c] text-[#cfb692] border border-[#683f1d] hover:text-[#faedd4]'
          }`}
          title="Save all in-game terrain, cave, water, flora, FX and building edits permanently to this level"
        >
          <Save className="w-3.5 h-3.5" />
          <span className="tabular-nums">
            {state.dirtyEditCount > 0 ? `Save to Level (${state.dirtyEditCount})` : 'Save to Level'}
          </span>
        </button>

        {/* Close */}
        <button
          type="button"
          onClick={onClose}
          className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#3d1712] border border-[#8f3829] text-[10px] font-bold text-[#ffd6cf] hover:bg-[#5c2018] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          title="Exit World Builder (Esc)"
          aria-label="Exit World Builder"
        >
          <X className="w-3.5 h-3.5" />
          <span>Done</span>
        </button>
      </div>

      {/* =================================================================== */}
      {/* LEFT PANEL: Assets, Brushes, Presets & Draggable Libraries          */}
      {/* =================================================================== */}
      <aside
        className={`fixed top-[108px] bottom-12 left-3 w-80 sm:w-96 max-w-[calc(50vw-16px)] pointer-events-auto transition-transform duration-200 ease-out z-40 flex flex-col rounded-2xl border-2 border-[#82542a] shadow-[0_16px_50px_rgba(0,0,0,0.85)] overflow-hidden ${
          leftCollapsed ? '-translate-x-[calc(100%+16px)]' : 'translate-x-0'
        }`}
        style={PANEL_STYLE}
        aria-label={leftTitle}
      >
        <div
          className="px-3.5 py-2.5 flex items-center justify-between border-b border-[#82542a]/80 shrink-0"
          style={HEADER_STYLE}
        >
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-6 h-6 rounded-md bg-[#2b160b] border border-[#a26835]/60 flex items-center justify-center shrink-0">
              {renderCategoryIcon()}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold tracking-wide text-[#faedd4] truncate">{leftTitle}</div>
              <div className="text-[10px] text-[#cfb692] truncate">{leftSubMeta}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              clearTooltip();
              setLeftCollapsed(true);
            }}
            className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[#2b160b] border border-[#82542a] text-[10px] font-bold text-[#f6c166] hover:bg-[#432614] transition-colors shrink-0 cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Hide</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-2.5 space-y-3" onScroll={clearTooltip}>
          {/* ---------------- TERRAIN LEFT CONTENT ---------------- */}
          {cat === 'terrain' && (
            <>
              <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#1a0e06] border border-[#5d341b]">
                {(
                  [
                    { id: 'sculpt', label: 'Sculpt' },
                    { id: 'surface', label: 'Surface' },
                    { id: 'caves', label: 'Caves' },
                    { id: 'elements', label: 'Elements' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      clearTooltip();
                      onSetTerrainSubTab(t.id);
                    }}
                    className={`py-1.5 rounded-lg text-[10px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
                      state.terrainSubTab === t.id
                        ? 'bg-[#e09f3e] text-[#1a0f07]'
                        : 'text-[#cfb692] hover:text-[#faedd4]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {state.terrainSubTab !== 'elements' ? (
                <div className="grid grid-cols-2 gap-2.5">
                  {IN_GAME_TERRAIN_BRUSHES.filter((b) => b.group === state.terrainSubTab).map((b) => {
                    const active = state.activeTerrainBrush === b.id;
                    const copy = getWorldBuilderTooltipCopy(b.id, b.label, b.blurb);
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => onSetTerrainBrush(b.id)}
                        onMouseEnter={(e) =>
                          showTooltip(e.currentTarget, {
                            title: b.label,
                            description: copy.description,
                            tip: copy.tip,
                            accentHex: '#FF9F38',
                            artId: b.id,
                            placement: 'right',
                          })
                        }
                        onFocus={(e) =>
                          showTooltip(e.currentTarget, {
                            title: b.label,
                            description: copy.description,
                            tip: copy.tip,
                            accentHex: '#FF9F38',
                            artId: b.id,
                            placement: 'right',
                          })
                        }
                        onMouseLeave={clearTooltip}
                        onBlur={clearTooltip}
                        className={`group rounded-2xl border-2 overflow-hidden text-left transition-all duration-150 hover:-translate-y-0.5 cursor-pointer flex flex-col ${
                          active
                            ? 'border-[#ff9f38] bg-[#4c2b14] text-[#fff6e0] shadow-[0_0_20px_rgba(255,159,56,0.28)]'
                            : 'border-[#6b3d1e]/80 bg-[#251309] text-[#e6d2b5] hover:border-[#f6c166]/80 hover:bg-[#311b0d]'
                        }`}
                      >
                        <div className="relative w-full h-[74px] overflow-hidden border-b border-[#6b3d1e]/60 shrink-0">
                          <WorldBuilderToolArtwork
                            id={b.id}
                            swatch={b.swatch}
                            className="w-full h-full transition-transform duration-200 group-hover:scale-105"
                          />
                          {active && (
                            <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-[#ff9f38] shadow-[0_0_10px_#ff9f38]" />
                          )}
                        </div>
                        <div className="px-2.5 py-2 flex-1 flex flex-col justify-center">
                          <div className="text-[12px] font-extrabold leading-tight tracking-wide truncate">
                            {b.label}
                          </div>
                          <div className="text-[10px] text-[#cbb08c] leading-snug line-clamp-2 mt-1">
                            {b.blurb}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="text-[10.5px] text-[#cfb692]">
                    Drag any rock, stalagmite, or crystal onto the world — or click to stamp/paint.
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    {IN_GAME_GEO_ELEMENTS.map((el) => {
                      const active = state.activeGeoElementId === el.id;
                      const canDrag = !el.isEraseTool;
                      const copy = getWorldBuilderTooltipCopy(el.id, el.label, el.blurb);
                      const payload: WorldBuilderDragPayload | null = canDrag
                        ? {
                            category: 'terrain',
                            kind: el.elementSpecial ? 'element' : 'scatter',
                            label: el.label,
                            scatterKind: el.rockClass ? 'rock' : undefined,
                            rockClass: el.rockClass,
                            elementSpecial: el.elementSpecial,
                            scale: el.defaultScale,
                          }
                        : null;
                      return (
                        <button
                          key={el.id}
                          type="button"
                          draggable={canDrag}
                          onDragStart={(e) => {
                            clearTooltip();
                            if (payload) beginDrag(e, payload);
                          }}
                          onDragEnd={onEndDragPayload}
                          onClick={() => onSetGeoElement(el.id)}
                          onMouseEnter={(e) =>
                            showTooltip(e.currentTarget, {
                              title: el.label,
                              description: copy.description,
                              tip: copy.tip,
                              accentHex: el.swatch,
                              artId: el.id,
                              placement: 'right',
                            })
                          }
                          onFocus={(e) =>
                            showTooltip(e.currentTarget, {
                              title: el.label,
                              description: copy.description,
                              tip: copy.tip,
                              accentHex: el.swatch,
                              artId: el.id,
                              placement: 'right',
                            })
                          }
                          onMouseLeave={clearTooltip}
                          onBlur={clearTooltip}
                          className={`group rounded-2xl border-2 overflow-hidden text-left transition-all duration-150 hover:-translate-y-0.5 flex flex-col ${
                            canDrag ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
                          } ${
                            active
                              ? el.isEraseTool
                                ? 'border-[#f43f5e] bg-[#45151a] text-[#ffe4e6] shadow-[0_0_20px_rgba(244,63,94,0.28)]'
                                : 'border-[#ff9f38] bg-[#4c2b14] text-[#fff6e0] shadow-[0_0_20px_rgba(255,159,56,0.28)]'
                              : el.isEraseTool
                              ? 'border-[#7f2933]/80 bg-[#271113] text-[#f3d1d5] hover:border-[#f43f5e]/80 hover:bg-[#381418]'
                              : 'border-[#6b3d1e]/80 bg-[#251309] text-[#e6d2b5] hover:border-[#f6c166]/80 hover:bg-[#311b0d]'
                          }`}
                        >
                          <div className="relative w-full h-[74px] overflow-hidden border-b border-[#6b3d1e]/60 shrink-0">
                            <WorldBuilderToolArtwork
                              id={el.id}
                              swatch={el.swatch}
                              className="w-full h-full transition-transform duration-200 group-hover:scale-105"
                            />
                            {canDrag && (
                              <span className="absolute top-1.5 right-1.5 p-0.5 rounded bg-[#140a04]/75 text-[#f6c166]">
                                <GripVertical className="w-3 h-3" />
                              </span>
                            )}
                          </div>
                          <div className="px-2.5 py-2 flex-1 flex flex-col justify-center">
                            <div className="text-[12px] font-extrabold leading-tight truncate">
                              {el.label}
                            </div>
                            <div className="text-[10px] text-[#cbb08c] leading-snug line-clamp-2 mt-1">
                              {el.blurb}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Existing Caves List when on Caves sub-tab */}
              {state.terrainSubTab === 'caves' && (
                <div className="pt-2 border-t border-[#683f1d]/60 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-bold text-[#faedd4]">
                    <span>Carved Caverns</span>
                    <span className="text-[10px] font-mono tabular-nums text-[#38BDF8]">
                      {state.caves.length} total
                    </span>
                  </div>
                  {state.caves.length === 0 ? (
                    <div className="p-2.5 rounded-xl bg-[#1a0e06] border border-[#5d341b]/60 text-[10.5px] text-[#cfb692]">
                      Select Carve Tunnel and drag into any mountain slope to carve a walkable cavern.
                    </div>
                  ) : (
                    <div className="space-y-1 max-h-40 overflow-y-auto pr-0.5">
                      {state.caves.map((c, idx) => {
                        const sel = selectedCave?.id === c.id;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => onSelectCave(c.id, true)}
                            className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-[11px] font-semibold border transition-colors cursor-pointer ${
                              sel
                                ? 'bg-[#173647] border-[#38BDF8] text-[#e0f2fe]'
                                : 'bg-[#24130a] border-[#5d341b]/60 text-[#d8c3a5] hover:border-[#a26835]'
                            }`}
                          >
                            <span className="truncate">{c.name || `Cavern ${idx + 1}`}</span>
                            <span className="text-[10px] font-mono tabular-nums opacity-75">
                              {c.tunnelNodes?.length ?? 1} seg
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {/* ---------------- WATER LEFT CONTENT ---------------- */}
          {cat === 'water' && (
            <>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-[#faedd4]">Water Types</span>
                  <span className="text-[10px] text-[#cfb692]">Drag to create · Click to style</span>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {WATER_ARCHETYPE_PRESETS.map((arch) => {
                    const active = state.activeWaterArchetypeId === arch.id;
                    const copy = getWorldBuilderTooltipCopy(arch.id, arch.label, arch.blurb);
                    const payload: WorldBuilderDragPayload = {
                      category: 'water',
                      kind: 'waterArchetype',
                      label: arch.label,
                      waterArchetypeId: arch.id,
                      waterKind: arch.defaultKind,
                    };
                    return (
                      <button
                        key={arch.id}
                        type="button"
                        draggable
                        onDragStart={(e) => {
                          clearTooltip();
                          beginDrag(e, payload);
                        }}
                        onDragEnd={onEndDragPayload}
                        onClick={() => onSetWaterArchetype(arch.id, true)}
                        onMouseEnter={(e) =>
                          showTooltip(e.currentTarget, {
                            title: arch.label,
                            description: copy.description,
                            tip: copy.tip,
                            accentHex: arch.waterColor,
                            secondaryHex: arch.deepMurkColor,
                            artId: arch.id,
                            placement: 'right',
                          })
                        }
                        onFocus={(e) =>
                          showTooltip(e.currentTarget, {
                            title: arch.label,
                            description: copy.description,
                            tip: copy.tip,
                            accentHex: arch.waterColor,
                            secondaryHex: arch.deepMurkColor,
                            artId: arch.id,
                            placement: 'right',
                          })
                        }
                        onMouseLeave={clearTooltip}
                        onBlur={clearTooltip}
                        className={`group rounded-2xl border-2 overflow-hidden text-left transition-all duration-150 hover:-translate-y-0.5 cursor-grab active:cursor-grabbing flex flex-col ${
                          active
                            ? 'border-[#38BDF8] bg-[#143042] text-[#f0f9ff] shadow-[0_0_20px_rgba(56,189,248,0.28)]'
                            : 'border-[#5d341b]/80 bg-[#251309] text-[#e6d2b5] hover:border-[#38BDF8]/80 hover:bg-[#1a2936]'
                        }`}
                      >
                        <div className="relative w-full h-[68px] overflow-hidden border-b border-[#0EA5E9]/35 shrink-0">
                          <WorldBuilderToolArtwork
                            id={arch.id}
                            swatch={arch.waterColor}
                            secondarySwatch={arch.deepMurkColor}
                            className="w-full h-full transition-transform duration-200 group-hover:scale-105"
                          />
                          <span className="absolute top-1.5 right-1.5 p-0.5 rounded bg-[#071822]/70 text-[#bae6fd]">
                            <GripVertical className="w-3 h-3" />
                          </span>
                        </div>
                        <div className="px-2.5 py-2 flex-1 flex flex-col justify-center">
                          <div className="text-[12px] font-extrabold leading-tight truncate">
                            {arch.label}
                          </div>
                          <div className="text-[10px] text-[#cbb08c] leading-snug line-clamp-2 mt-1">
                            {arch.blurb}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Quick Create Water Bodies Near Hero / Aim */}
              <div className="pt-2 border-t border-[#683f1d]/60 space-y-1.5">
                <div className="text-[11px] font-bold text-[#faedd4]">Create Terraformed Water</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['lake', 'river', 'pond'] as WaterBodyKind[]).map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => onAddWaterBody(kind)}
                      className="flex items-center justify-center gap-1 py-1.5 rounded-lg bg-[#123346] border border-[#0EA5E9]/60 text-[11px] font-bold text-[#bae6fd] hover:bg-[#0EA5E9] hover:text-[#041824] transition-colors capitalize cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>{kind}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Selectable Water Bodies List */}
              <div className="pt-2 border-t border-[#683f1d]/60 space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-bold text-[#faedd4]">
                  <span>World Water Bodies</span>
                  <span className="text-[10px] font-mono tabular-nums text-[#38BDF8]">
                    {state.waterBodies.length}
                  </span>
                </div>
                <div className="space-y-1 max-h-52 overflow-y-auto pr-0.5">
                  {state.waterBodies.map((wb) => {
                    const sel = selectedWaterBody?.id === wb.id;
                    return (
                      <button
                        key={wb.id}
                        type="button"
                        onClick={() => onSelectWaterBody(wb.id, true)}
                        className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-[11px] font-semibold border transition-colors cursor-pointer ${
                          sel
                            ? 'bg-[#143042] border-[#38BDF8] text-[#e0f2fe]'
                            : 'bg-[#24130a] border-[#5d341b]/60 text-[#d8c3a5] hover:border-[#0EA5E9]'
                        }`}
                      >
                        <span
                          className="w-3 h-3 rounded-full shrink-0 border border-white/30"
                          style={{ backgroundColor: wb.waterColor }}
                        />
                        <span className="truncate flex-1">{wb.name}</span>
                        <span className="text-[10px] text-[#94a3b8] capitalize">{wb.kind}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {/* ---------------- FLORA LEFT CONTENT ---------------- */}
          {cat === 'flora' && (
            <>
              <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#1a0e06] border border-[#5d341b]">
                {(
                  [
                    { id: 'trees', label: 'Trees' },
                    { id: 'groundPlants', label: 'Ground' },
                    { id: 'waterPlants', label: 'Water' },
                    { id: 'grass', label: 'Grass' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      clearTooltip();
                      onSetFloraSubTab(t.id);
                    }}
                    className={`py-1.5 rounded-lg text-[10px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
                      state.floraSubTab === t.id
                        ? 'bg-[#22C55E] text-[#05210f]'
                        : 'text-[#cfb692] hover:text-[#faedd4]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {state.floraSubTab === 'waterPlants' && (
                <div className="px-2.5 py-1.5 rounded-lg bg-[#102b24] border border-[#22C55E]/40 text-[10px] text-[#bbf7d0]">
                  Water plants automatically snap to the water surface and shoreline banks.
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                {IN_GAME_FLORA_CATALOG.filter((item) => item.tab === state.floraSubTab).map((item) => {
                  const active = state.activeFloraItemId === item.id;
                  const canDrag = Boolean(item.scatterKind);
                  const copy = getWorldBuilderTooltipCopy(item.id, item.label, item.blurb);
                  const payload: WorldBuilderDragPayload | null = item.scatterKind
                    ? {
                        category: 'flora',
                        kind: 'scatter',
                        label: item.label,
                        scatterKind: item.scatterKind,
                        botanicalPresetId: item.botanicalPresetId,
                        scale: item.defaultScale,
                      }
                    : null;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      draggable={canDrag}
                      onDragStart={(e) => {
                        clearTooltip();
                        if (payload) beginDrag(e, payload);
                      }}
                      onDragEnd={onEndDragPayload}
                      onClick={() => onSetFloraItem(item.id)}
                      onMouseEnter={(e) =>
                        showTooltip(e.currentTarget, {
                          title: item.label,
                          description: copy.description,
                          tip: copy.tip,
                          accentHex: item.swatch,
                          artId: item.id,
                          placement: 'right',
                        })
                      }
                      onFocus={(e) =>
                        showTooltip(e.currentTarget, {
                          title: item.label,
                          description: copy.description,
                          tip: copy.tip,
                          accentHex: item.swatch,
                          artId: item.id,
                          placement: 'right',
                        })
                      }
                      onMouseLeave={clearTooltip}
                      onBlur={clearTooltip}
                      className={`group rounded-2xl border-2 overflow-hidden text-left transition-all duration-150 hover:-translate-y-0.5 flex flex-col ${
                        canDrag ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
                      } ${
                        active
                          ? item.isEraseTool
                            ? 'border-[#f43f5e] bg-[#45151a] text-[#ffe4e6] shadow-[0_0_20px_rgba(244,63,94,0.28)]'
                            : 'border-[#4ade80] bg-[#19381d] text-[#f0fdf4] shadow-[0_0_20px_rgba(74,222,128,0.26)]'
                          : item.isEraseTool
                          ? 'border-[#7f2933]/80 bg-[#271113] text-[#f3d1d5] hover:border-[#f43f5e]/80 hover:bg-[#381418]'
                          : 'border-[#5d341b]/80 bg-[#251309] text-[#e6d2b5] hover:border-[#4ade80]/80 hover:bg-[#222f18]'
                      }`}
                    >
                      <div className="relative w-full h-[74px] overflow-hidden border-b border-[#3a5a2c]/60 shrink-0">
                        <WorldBuilderToolArtwork
                          id={item.id}
                          swatch={item.swatch}
                          className="w-full h-full transition-transform duration-200 group-hover:scale-105"
                        />
                        {canDrag && (
                          <span className="absolute top-1.5 right-1.5 p-0.5 rounded bg-[#0c1d10]/75 text-[#86efac]">
                            <GripVertical className="w-3 h-3" />
                          </span>
                        )}
                      </div>
                      <div className="px-2.5 py-2 flex-1 flex flex-col justify-center">
                        <div className="text-[12px] font-extrabold leading-tight truncate">
                          {item.label}
                        </div>
                        <div className="text-[10px] text-[#cbb08c] leading-snug line-clamp-2 mt-1">
                          {item.blurb}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {state.floraSubTab === 'groundPlants' && (
                <div className="pt-2.5 border-t border-[#683f1d]/60 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-[#faedd4]">
                      Your Custom Plants &amp; Bushes
                    </span>
                    <span className="text-[10px] font-mono tabular-nums text-[#4ade80]">
                      {customFloraAssets.length}
                    </span>
                  </div>

                  {customFloraAssets.length === 0 ? (
                    <div className="p-2.5 rounded-xl bg-[#1a0e06] border border-[#5d341b]/60 text-[10.5px] text-[#cfb692] leading-snug">
                      Custom bushes, flowers, and plants created in Plant Maker appear here for painting, stamping, and dropping.
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2.5">
                      {customFloraAssets.map((asset) => {
                        const itemId = `custom:${asset.id}`;
                        const active = state.activeFloraItemId === itemId;
                        const kindLabel =
                          asset.plantSubKind === 'bush' || asset.bushRecipe
                            ? 'Bush'
                            : asset.plantSubKind === 'flower'
                            ? 'Flower'
                            : 'Plant';
                        const scatterKind: WorldBuilderDragPayload['scatterKind'] =
                          asset.plantSubKind === 'flower'
                            ? 'flower'
                            : asset.plantSubKind === 'bush' || asset.bushRecipe
                            ? 'bush'
                            : 'plant';
                        const payload: WorldBuilderDragPayload = {
                          category: 'flora',
                          kind: 'scatter',
                          label: asset.name,
                          scatterKind,
                          customAssetId: asset.id,
                          scale: 1.0,
                        };
                        return (
                          <button
                            key={asset.id}
                            type="button"
                            draggable
                            onDragStart={(e) => {
                              clearTooltip();
                              beginDrag(e, payload);
                            }}
                            onDragEnd={onEndDragPayload}
                            onClick={() => onSetFloraItem(itemId)}
                            onMouseEnter={(e) =>
                              showTooltip(e.currentTarget, {
                                title: asset.name,
                                description: `Custom ${kindLabel.toLowerCase()} from Plant Maker. Paint wide swaths with Brush Paint, place individually with Single Stamp, or drag directly onto terrain.`,
                                tip: 'Switch between Brush Paint and Single Stamp on the right panel.',
                                accentHex: '#4ade80',
                                placement: 'right',
                              })
                            }
                            onFocus={(e) =>
                              showTooltip(e.currentTarget, {
                                title: asset.name,
                                description: `Custom ${kindLabel.toLowerCase()} from Plant Maker.`,
                                tip: 'Brush Paint, Single Stamp, or drag onto terrain.',
                                accentHex: '#4ade80',
                                placement: 'right',
                              })
                            }
                            onMouseLeave={clearTooltip}
                            onBlur={clearTooltip}
                            className={`group rounded-2xl border-2 overflow-hidden text-left transition-all duration-150 hover:-translate-y-0.5 cursor-grab active:cursor-grabbing flex flex-col ${
                              active
                                ? 'border-[#4ade80] bg-[#19381d] text-[#f0fdf4] shadow-[0_0_20px_rgba(74,222,128,0.26)]'
                                : 'border-[#5d341b]/80 bg-[#251309] text-[#e6d2b5] hover:border-[#4ade80]/80 hover:bg-[#222f18]'
                            }`}
                          >
                            <div className="relative w-full h-[74px] overflow-hidden border-b border-[#3a5a2c]/60 shrink-0 bg-[#142213] flex items-center justify-center">
                              {asset.thumbnailDataUrl ? (
                                <img
                                  src={asset.thumbnailDataUrl}
                                  alt={asset.name}
                                  className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105 pointer-events-none"
                                />
                              ) : (
                                <Trees className="w-6 h-6 text-[#4ade80]/70" />
                              )}
                              <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-[#0c1d10]/85 text-[9px] font-bold text-[#86efac]">
                                {kindLabel}
                              </span>
                              <span className="absolute top-1.5 right-1.5 p-0.5 rounded bg-[#0c1d10]/75 text-[#86efac]">
                                <GripVertical className="w-3 h-3" />
                              </span>
                            </div>
                            <div className="px-2.5 py-2 flex-1 flex flex-col justify-center">
                              <div className="text-[12px] font-extrabold leading-tight truncate">
                                {asset.name}
                              </div>
                              <div className="text-[10px] text-[#cbb08c] leading-snug mt-0.5 truncate">
                                Custom {kindLabel} · Paint or Stamp
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {/* ---------------- FX LEFT CONTENT ---------------- */}
          {cat === 'fx' && (
            <>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#bca280] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={fxQuery}
                  onChange={(e) => setFxQuery(e.target.value)}
                  placeholder="Search fireflies, fire, mist, magic..."
                  className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-[#1d1007] border border-[#683f1d] text-xs text-[#faedd4] placeholder-[#8b6e51] focus:outline-none focus:border-[#f6c166]"
                />
              </div>

              <div className="flex items-center gap-1 overflow-x-auto pb-1">
                {FX_TABS.map((tab) => {
                  const active = fxCategory === tab;
                  return (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setFxCategory(tab)}
                      className={`px-2 py-1 rounded-lg text-[10px] font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-[#F59E0B] text-[#1a0f07]'
                          : 'bg-[#24130a] text-[#cfb692] border border-[#5d341b]/60 hover:text-[#faedd4]'
                      }`}
                    >
                      {FX_LIBRARY_CATEGORY_LABELS[tab]}
                    </button>
                  );
                })}
              </div>

              <div className="space-y-2">
                {filteredFxTemplates.map((tpl) => {
                  const active = state.activeFxTemplateId === tpl.id;
                  const payload: WorldBuilderDragPayload = {
                    category: 'fx',
                    kind: 'fxTemplate',
                    label: tpl.name,
                    fxTemplateId: tpl.id,
                  };
                  return (
                    <div
                      key={tpl.id}
                      draggable
                      onDragStart={(e) => {
                        clearTooltip();
                        beginDrag(e, payload);
                      }}
                      onDragEnd={onEndDragPayload}
                      onMouseEnter={(e) =>
                        showTooltip(e.currentTarget, {
                          title: tpl.name,
                          description: tpl.summary,
                          tip: 'Drag onto the world, click anywhere to place, or tap Drop to spawn in front of your hero!',
                          accentHex: tpl.accentHex,
                          fxTemplate: tpl,
                          placement: 'right',
                        })
                      }
                      onMouseLeave={clearTooltip}
                      className={`group rounded-2xl border-2 overflow-hidden transition-all duration-150 hover:-translate-y-0.5 flex items-center gap-2.5 pr-2.5 cursor-grab active:cursor-grabbing ${
                        active
                          ? 'border-[#ff9f38] bg-[#4a2b13] shadow-[0_0_18px_rgba(255,159,56,0.26)]'
                          : 'border-[#5d341b]/80 bg-[#251309] hover:border-[#F59E0B]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSetFxTemplate(tpl.id)}
                        className="flex-1 min-w-0 text-left flex items-center gap-2.5 cursor-pointer"
                      >
                        <div className="w-20 h-14 shrink-0 overflow-hidden border-r border-[#6b3d1e]/60">
                          <WorldBuilderToolArtwork
                            id={tpl.id}
                            fxTemplate={tpl}
                            className="w-full h-full transition-transform duration-200 group-hover:scale-105"
                          />
                        </div>
                        <div className="min-w-0 py-1.5">
                          <div className="text-[12px] font-extrabold text-[#fff4dc] truncate">
                            {tpl.name}
                          </div>
                          <div className="text-[10px] text-[#cbb08c] line-clamp-2 leading-snug mt-0.5">
                            {tpl.summary}
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => onQuickSpawnFx(tpl)}
                        className="px-2.5 py-1.5 rounded-xl bg-[#3a2010] border border-[#a26835] text-[10.5px] font-bold text-[#f6c166] hover:bg-[#e09f3e] hover:text-[#1a0f07] transition-colors shrink-0 cursor-pointer"
                      >
                        Drop
                      </button>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </aside>

      {/* Left Show Tab when collapsed */}
      {leftCollapsed && (
        <button
          type="button"
          onClick={() => setLeftCollapsed(false)}
          className="fixed top-1/2 -translate-y-1/2 left-0 z-50 pointer-events-auto px-3 py-2.5 rounded-r-xl bg-[#2e1a0e] border-y-2 border-r-2 border-[#f6c166]/80 text-[#faedd4] shadow-2xl flex items-center gap-1.5 hover:bg-[#432614] transition-colors cursor-pointer"
        >
          <Layers className="w-4 h-4 text-[#f6c166]" />
          <span className="text-xs font-bold">Library</span>
          <ChevronRight className="w-3.5 h-3.5 text-[#f6c166]" />
        </button>
      )}

      {/* =================================================================== */}
      {/* RIGHT PANEL: Active Tools, Brush Controls & Live Inspectors         */}
      {/* =================================================================== */}
      <aside
        className={`fixed top-[108px] bottom-12 right-3 w-80 sm:w-96 max-w-[calc(50vw-16px)] pointer-events-auto transition-transform duration-200 ease-out z-40 flex flex-col rounded-2xl border-2 border-[#82542a] shadow-[0_16px_50px_rgba(0,0,0,0.85)] overflow-hidden ${
          rightCollapsed ? 'translate-x-[calc(100%+16px)]' : 'translate-x-0'
        }`}
        style={PANEL_STYLE}
        aria-label={rightTitle}
      >
        <div
          className="px-3.5 py-2.5 flex items-center justify-between border-b border-[#82542a]/80 shrink-0"
          style={HEADER_STYLE}
        >
          <div className="min-w-0">
            <div className="text-xs font-bold tracking-wide text-[#faedd4] truncate">{rightTitle}</div>
            <div className="text-[10px] text-[#cfb692] truncate">
              {state.interactionMode === 'eraseBrush'
                ? 'Erase Brush · Sweep over painted objects to remove'
                : state.interactionMode === 'eraseStamp'
                ? 'Erase Stamp · Click an object to delete it'
                : cat === 'fx'
                ? 'Click world to stamp or drag from left'
                : state.interactionMode === 'stamp'
                ? 'Stamp mode · Click world to place · Q/E rotate'
                : 'Paint mode · Drag on terrain to sculpt or scatter'}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              clearTooltip();
              setRightCollapsed(true);
            }}
            className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[#2b160b] border border-[#82542a] text-[10px] font-bold text-[#f6c166] hover:bg-[#432614] transition-colors shrink-0 cursor-pointer"
          >
            <span>Hide</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-2.5 space-y-3" onScroll={clearTooltip}>
          {/* Shared Paint / Stamp / Erase Brush / Erase Stamp Switcher */}
          {cat !== 'fx' ? (
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#1a0e06] border border-[#5d341b]">
              <button
                type="button"
                onClick={() => onSetInteractionMode('paint')}
                onMouseEnter={(e) => {
                  const copy = getWorldBuilderTooltipCopy('mode_paint', 'Brush Paint');
                  showTooltip(e.currentTarget, {
                    title: 'Brush Paint Mode',
                    description: copy.description,
                    tip: copy.tip,
                    accentHex: '#FF9F38',
                    placement: 'left',
                  });
                }}
                onMouseLeave={clearTooltip}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-[11.5px] font-bold transition-colors cursor-pointer ${
                  state.interactionMode === 'paint'
                    ? 'bg-[#e09f3e] text-[#1a0f07]'
                    : 'text-[#cfb692] hover:text-[#faedd4]'
                }`}
              >
                <Brush className="w-3.5 h-3.5" />
                <span>Brush Paint</span>
              </button>
              <button
                type="button"
                onClick={() => onSetInteractionMode('stamp')}
                onMouseEnter={(e) => {
                  const copy = getWorldBuilderTooltipCopy('mode_stamp', 'Single Stamp');
                  showTooltip(e.currentTarget, {
                    title: 'Single Stamp Mode',
                    description: copy.description,
                    tip: copy.tip,
                    accentHex: '#FF9F38',
                    placement: 'left',
                  });
                }}
                onMouseLeave={clearTooltip}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-[11.5px] font-bold transition-colors cursor-pointer ${
                  state.interactionMode === 'stamp'
                    ? 'bg-[#e09f3e] text-[#1a0f07]'
                    : 'text-[#cfb692] hover:text-[#faedd4]'
                }`}
              >
                <Stamp className="w-3.5 h-3.5" />
                <span>Single Stamp</span>
              </button>
              <button
                type="button"
                onClick={() => onSetInteractionMode('eraseBrush')}
                onMouseEnter={(e) => {
                  const copy = getWorldBuilderTooltipCopy('mode_eraseBrush', 'Erase Brush');
                  showTooltip(e.currentTarget, {
                    title: 'Erase Brush Mode',
                    description: copy.description,
                    tip: copy.tip,
                    accentHex: '#F43F5E',
                    placement: 'left',
                  });
                }}
                onMouseLeave={clearTooltip}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-[11.5px] font-bold transition-colors cursor-pointer ${
                  state.interactionMode === 'eraseBrush'
                    ? 'bg-[#f43f5e] text-white shadow-[0_0_14px_rgba(244,63,94,0.35)]'
                    : 'text-[#e5b8be] hover:text-white hover:bg-[#3a161b]/70'
                }`}
              >
                <Eraser className="w-3.5 h-3.5" />
                <span>Erase Brush</span>
              </button>
              <button
                type="button"
                onClick={() => onSetInteractionMode('eraseStamp')}
                onMouseEnter={(e) => {
                  const copy = getWorldBuilderTooltipCopy('mode_eraseStamp', 'Erase Stamp');
                  showTooltip(e.currentTarget, {
                    title: 'Erase Stamp Mode',
                    description: copy.description,
                    tip: copy.tip,
                    accentHex: '#F43F5E',
                    placement: 'left',
                  });
                }}
                onMouseLeave={clearTooltip}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-[11.5px] font-bold transition-colors cursor-pointer ${
                  state.interactionMode === 'eraseStamp'
                    ? 'bg-[#f43f5e] text-white shadow-[0_0_14px_rgba(244,63,94,0.35)]'
                    : 'text-[#e5b8be] hover:text-white hover:bg-[#3a161b]/70'
                }`}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Erase Stamp</span>
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#1a0e06] border border-[#5d341b]">
                <button
                  type="button"
                  onClick={() => onSetInteractionMode('stamp')}
                  className={`flex items-center justify-center gap-1 py-1.5 rounded-lg text-[10.5px] font-bold transition-colors cursor-pointer ${
                    state.interactionMode === 'stamp' || state.interactionMode === 'paint'
                      ? 'bg-[#F59E0B] text-[#1a0f07]'
                      : 'text-[#cfb692] hover:text-[#faedd4]'
                  }`}
                >
                  <Stamp className="w-3 h-3" />
                  <span>Stamp FX</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSetInteractionMode('eraseBrush')}
                  onMouseEnter={(e) => {
                    const copy = getWorldBuilderTooltipCopy('mode_eraseBrush', 'Erase Brush');
                    showTooltip(e.currentTarget, {
                      title: 'FX Erase Brush',
                      description: 'Sweep across the world to delete all FX emitters inside the crimson brush circle.',
                      tip: copy.tip,
                      accentHex: '#F43F5E',
                      placement: 'left',
                    });
                  }}
                  onMouseLeave={clearTooltip}
                  className={`flex items-center justify-center gap-1 py-1.5 rounded-lg text-[10.5px] font-bold transition-colors cursor-pointer ${
                    state.interactionMode === 'eraseBrush'
                      ? 'bg-[#f43f5e] text-white'
                      : 'text-[#e5b8be] hover:text-white hover:bg-[#3a161b]/70'
                  }`}
                >
                  <Eraser className="w-3 h-3" />
                  <span>Erase Brush</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSetInteractionMode('eraseStamp')}
                  onMouseEnter={(e) => {
                    const copy = getWorldBuilderTooltipCopy('mode_eraseStamp', 'Erase Stamp');
                    showTooltip(e.currentTarget, {
                      title: 'FX Erase Stamp',
                      description: 'Click near any single FX emitter in the 3D scene to remove just that emitter.',
                      tip: copy.tip,
                      accentHex: '#F43F5E',
                      placement: 'left',
                    });
                  }}
                  onMouseLeave={clearTooltip}
                  className={`flex items-center justify-center gap-1 py-1.5 rounded-lg text-[10.5px] font-bold transition-colors cursor-pointer ${
                    state.interactionMode === 'eraseStamp'
                      ? 'bg-[#f43f5e] text-white'
                      : 'text-[#e5b8be] hover:text-white hover:bg-[#3a161b]/70'
                  }`}
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Erase Stamp</span>
                </button>
              </div>
              {state.interactionMode === 'eraseBrush' && (
                <label className="block space-y-1 p-2.5 rounded-xl bg-[#271113] border border-[#f43f5e]/45">
                  <div className="flex justify-between text-[11px] text-[#fecdd3]">
                    <span>FX Erase Radius</span>
                    <span className="font-mono tabular-nums text-[#fda4af]">
                      {state.brushRadius.toFixed(1)}m
                    </span>
                  </div>
                  <input
                    type="range"
                    min={2.0}
                    max={26}
                    step={0.5}
                    value={state.brushRadius}
                    onChange={(e) => onSetBrushSettings({ radius: Number(e.target.value) })}
                    className="w-full accent-[#f43f5e] h-1.5 cursor-pointer"
                  />
                </label>
              )}
            </div>
          )}

          {/* ---------------- TERRAIN RIGHT CONTROLS ---------------- */}
          {cat === 'terrain' && (
            <>
              {/* Brush Radius & Strength */}
              <div className="space-y-2.5 p-2.5 rounded-xl bg-[#1e1007] border border-[#5d341b]/70">
                <label className="block space-y-1">
                  <div className="flex justify-between text-[11px] text-[#e8cfa0]">
                    <span>Brush Radius</span>
                    <span className="font-mono tabular-nums text-[#f6c166]">
                      {state.brushRadius.toFixed(1)}m
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1.5}
                    max={26}
                    step={0.5}
                    value={state.brushRadius}
                    onChange={(e) => onSetBrushSettings({ radius: Number(e.target.value) })}
                    className="w-full accent-[#e09f3e] h-1.5 cursor-pointer"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex justify-between text-[11px] text-[#e8cfa0]">
                    <span>Brush Strength</span>
                    <span className="font-mono tabular-nums text-[#f6c166]">
                      {Math.round(state.brushStrength * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.15}
                    max={1.4}
                    step={0.05}
                    value={state.brushStrength}
                    onChange={(e) => onSetBrushSettings({ strength: Number(e.target.value) })}
                    className="w-full accent-[#e09f3e] h-1.5 cursor-pointer"
                  />
                </label>

                <div className="space-y-1">
                  <div className="text-[10px] font-semibold text-[#bca280]">Falloff Profile</div>
                  <div className="grid grid-cols-4 gap-1">
                    {(['smooth', 'dome', 'peak', 'plateau'] as TerrainBrushFalloff[]).map((f) => {
                      const copy = getWorldBuilderTooltipCopy(`falloff_${f}`, f);
                      return (
                        <button
                          key={f}
                          type="button"
                          onClick={() => onSetBrushSettings({ falloff: f })}
                          onMouseEnter={(e) =>
                            showTooltip(e.currentTarget, {
                              title: `${f.charAt(0).toUpperCase() + f.slice(1)} Falloff`,
                              description: copy.description,
                              tip: copy.tip,
                              accentHex: '#FF9F38',
                              placement: 'left',
                            })
                          }
                          onMouseLeave={clearTooltip}
                          className={`py-1.5 rounded-lg text-[10px] font-bold capitalize cursor-pointer ${
                            state.brushFalloff === f
                              ? 'bg-[#e09f3e] text-[#1a0f07]'
                              : 'bg-[#2b170c] text-[#cfb692] border border-[#5d341b]/60 hover:border-[#f6c166]/60'
                          }`}
                        >
                          {f}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Cave-Specific Controls */}
              {state.terrainSubTab === 'caves' && (
                <div className="space-y-2.5 p-2.5 rounded-xl bg-[#13222b] border border-[#38BDF8]/40">
                  <div className="text-[10.5px] leading-relaxed text-[#bae6fd]">
                    Drag into any hillside with <strong className="text-white">Carve Tunnel</strong>:
                    cyan = deep rock · amber = thin wall · green = open entrance.
                  </div>

                  <button
                    type="button"
                    onClick={onToggleCaveXRay}
                    onMouseEnter={(e) => {
                      const copy = getWorldBuilderTooltipCopy('util_xray', 'Cave X-Ray');
                      showTooltip(e.currentTarget, {
                        title: 'Cave X-Ray View',
                        description: copy.description,
                        tip: copy.tip,
                        accentHex: '#38BDF8',
                        placement: 'left',
                      });
                    }}
                    onMouseLeave={clearTooltip}
                    className={`w-full flex items-center justify-center gap-1.5 py-2 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                      state.caveXRay
                        ? 'bg-[#38BDF8] text-[#08202c] border-[#bae6fd]'
                        : 'bg-[#1a3342] text-[#e0f2fe] border-[#38BDF8]/50 hover:bg-[#234559]'
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>{state.caveXRay ? 'Cave X-Ray Active' : 'Toggle Cave X-Ray View'}</span>
                  </button>

                  {selectedCave && (
                    <div className="space-y-2 pt-1 border-t border-[#38BDF8]/25">
                      <div className="flex items-center justify-between text-[11px] font-bold text-[#e0f2fe]">
                        <span className="truncate">{selectedCave.name || 'Selected Cavern'}</span>
                        <button
                          type="button"
                          onClick={onDeleteCave}
                          className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#4a1818] text-[#fecaca] text-[10px] hover:bg-[#7f1d1d] cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Delete</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5">
                        {CAVE_SURFACE_PRESET_CARDS.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => onApplyCavePreset(p.id)}
                            className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-[#1c2e38] border border-[#38BDF8]/30 text-[10px] font-semibold text-[#e0f2fe] hover:border-[#38BDF8] cursor-pointer"
                          >
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: p.swatch }}
                            />
                            <span className="truncate">{p.label}</span>
                          </button>
                        ))}
                      </div>

                      <label className="block space-y-1">
                        <div className="flex justify-between text-[10.5px] text-[#bae6fd]">
                          <span>Cave Floor Elevation</span>
                          <span className="font-mono tabular-nums">
                            {(selectedCave.floorElevation ?? 2.0).toFixed(1)}m
                          </span>
                        </div>
                        <input
                          type="range"
                          min={-8}
                          max={12}
                          step={0.5}
                          value={selectedCave.floorElevation ?? 2.0}
                          onChange={(e) => onPatchCave({ floorElevation: Number(e.target.value) })}
                          className="w-full accent-[#38BDF8] h-1.5 cursor-pointer"
                        />
                      </label>
                    </div>
                  )}
                </div>
              )}

              {/* Elements-Specific Controls */}
              {state.terrainSubTab === 'elements' && (
                <div className="space-y-2.5 p-2.5 rounded-xl bg-[#1e1007] border border-[#5d341b]/70">
                  <label className="block space-y-1">
                    <div className="flex justify-between text-[11px] text-[#e8cfa0]">
                      <span>Element Scale</span>
                      <span className="font-mono tabular-nums text-[#f6c166]">
                        {state.stampScale.toFixed(2)}×
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.4}
                      max={4.0}
                      step={0.1}
                      value={state.stampScale}
                      onChange={(e) => onSetBrushSettings({ stampScale: Number(e.target.value) })}
                      className="w-full accent-[#e09f3e] h-1.5 cursor-pointer"
                    />
                  </label>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-[#e8cfa0]">Rotation</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onRotateStamp(-30)}
                        className="p-1 rounded bg-[#2b170c] border border-[#683f1d] text-[#faedd4] hover:border-[#f6c166] cursor-pointer"
                        aria-label="Rotate left"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                      <span className="text-[11px] font-mono tabular-nums w-10 text-center text-[#f6c166]">
                        {Math.round(state.stampRotationDeg)}°
                      </span>
                      <button
                        type="button"
                        onClick={() => onRotateStamp(30)}
                        className="p-1 rounded bg-[#2b170c] border border-[#683f1d] text-[#faedd4] hover:border-[#f6c166] cursor-pointer"
                        aria-label="Rotate right"
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="text-[10px] text-[#bca280] font-semibold">Rock Silhouette</div>
                    <div className="grid grid-cols-5 gap-1">
                      {(['mixed', 'crag', 'cobble', 'slab', 'blocky'] as RockShapeKind[]).map((sh) => (
                        <button
                          key={sh}
                          type="button"
                          onClick={() => onSetRockStyle({ shape: sh })}
                          className={`py-1 rounded text-[9.5px] font-bold capitalize cursor-pointer ${
                            state.rockStyle.shape === sh
                              ? 'bg-[#e09f3e] text-[#1a0f07]'
                              : 'bg-[#2b170c] text-[#cfb692]'
                          }`}
                        >
                          {sh}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="text-[10px] text-[#bca280] font-semibold">Mineral Pattern</div>
                    <div className="grid grid-cols-3 gap-1">
                      {(['stratified', 'mossyCracks', 'speckled', 'marbled', 'solid'] as RockPatternKind[]).map(
                        (pat) => (
                          <button
                            key={pat}
                            type="button"
                            onClick={() => onSetRockStyle({ pattern: pat })}
                            className={`py-1 rounded text-[9.5px] font-bold truncate px-1 cursor-pointer ${
                              state.rockStyle.pattern === pat
                                ? 'bg-[#e09f3e] text-[#1a0f07]'
                                : 'bg-[#2b170c] text-[#cfb692]'
                            }`}
                          >
                            {pat === 'mossyCracks' ? 'Moss Cracks' : pat}
                          </button>
                        )
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <label className="flex items-center justify-between px-2 py-1 rounded-lg bg-[#2b170c] text-[10.5px]">
                      <span>Primary</span>
                      <input
                        type="color"
                        value={state.rockStyle.primaryColor}
                        onChange={(e) => onSetRockStyle({ primaryColor: e.target.value })}
                        className="w-6 h-5 rounded border-0 bg-transparent cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between px-2 py-1 rounded-lg bg-[#2b170c] text-[10.5px]">
                      <span>Accent</span>
                      <input
                        type="color"
                        value={state.rockStyle.secondaryColor}
                        onChange={(e) => onSetRockStyle({ secondaryColor: e.target.value })}
                        className="w-6 h-5 rounded border-0 bg-transparent cursor-pointer"
                      />
                    </label>
                  </div>
                </div>
              )}

              {/* Utilities */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={onRunAutoSlopeWeathering}
                  onMouseEnter={(e) => {
                    const copy = getWorldBuilderTooltipCopy('util_weather', 'Auto-Weather Cliffs');
                    showTooltip(e.currentTarget, {
                      title: 'Auto-Weather Cliffs',
                      description: copy.description,
                      tip: copy.tip,
                      accentHex: '#FF9F38',
                      placement: 'left',
                    });
                  }}
                  onMouseLeave={clearTooltip}
                  className="py-2 px-2 rounded-lg bg-[#382010] border border-[#82542a] text-[10.5px] font-bold text-[#faedd4] hover:border-[#f6c166] cursor-pointer"
                >
                  Auto-Weather Cliffs
                </button>
                <button
                  type="button"
                  onClick={onToggleClayView}
                  onMouseEnter={(e) => {
                    const copy = getWorldBuilderTooltipCopy('util_clay', 'Clay View');
                    showTooltip(e.currentTarget, {
                      title: 'Clay View',
                      description: copy.description,
                      tip: copy.tip,
                      accentHex: '#FF9F38',
                      placement: 'left',
                    });
                  }}
                  onMouseLeave={clearTooltip}
                  className={`py-2 px-2 rounded-lg border text-[10.5px] font-bold cursor-pointer ${
                    state.clayView
                      ? 'bg-[#e09f3e] text-[#1a0f07] border-[#f6c166]'
                      : 'bg-[#28150a] text-[#cfb692] border-[#5d341b] hover:text-[#faedd4]'
                  }`}
                >
                  {state.clayView ? 'Show Scenery' : 'Clay View'}
                </button>
              </div>
            </>
          )}

          {/* ---------------- WATER RIGHT CONTROLS ---------------- */}
          {cat === 'water' && (
            <>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onSetWaterBrush('paintWaterLake')}
                  onMouseEnter={(e) => {
                    const copy = getWorldBuilderTooltipCopy('water_carveLake', 'Carve Lake Basin');
                    showTooltip(e.currentTarget, {
                      title: 'Carve Lake Basin',
                      description: copy.description,
                      tip: copy.tip,
                      accentHex: '#38BDF8',
                      placement: 'left',
                    });
                  }}
                  onMouseLeave={clearTooltip}
                  className={`py-2 rounded-lg text-[11px] font-bold border cursor-pointer ${
                    state.activeWaterBrush === 'paintWaterLake' && state.interactionMode === 'paint'
                      ? 'bg-[#0EA5E9] border-[#7dd3fc] text-[#041824]'
                      : 'bg-[#28150a] border-[#5d341b] text-[#d8c3a5] hover:border-[#38BDF8]'
                  }`}
                >
                  Carve Lake Basin
                </button>
                <button
                  type="button"
                  onClick={() => onSetWaterBrush('carveRiver')}
                  onMouseEnter={(e) => {
                    const copy = getWorldBuilderTooltipCopy('water_carveRiver', 'Carve River Bed');
                    showTooltip(e.currentTarget, {
                      title: 'Carve River Bed',
                      description: copy.description,
                      tip: copy.tip,
                      accentHex: '#38BDF8',
                      placement: 'left',
                    });
                  }}
                  onMouseLeave={clearTooltip}
                  className={`py-2 rounded-lg text-[11px] font-bold border cursor-pointer ${
                    state.activeWaterBrush === 'carveRiver' && state.interactionMode === 'paint'
                      ? 'bg-[#0EA5E9] border-[#7dd3fc] text-[#041824]'
                      : 'bg-[#28150a] border-[#5d341b] text-[#d8c3a5] hover:border-[#38BDF8]'
                  }`}
                >
                  Carve River Bed
                </button>
              </div>

              <div className="p-2.5 rounded-xl bg-[#1e1007] border border-[#5d341b]/70 space-y-2">
                <label className="block space-y-1">
                  <div className="flex justify-between text-[11px] text-[#e8cfa0]">
                    <span>Carve Brush Radius</span>
                    <span className="font-mono tabular-nums text-[#38BDF8]">
                      {state.brushRadius.toFixed(1)}m
                    </span>
                  </div>
                  <input
                    type="range"
                    min={2.5}
                    max={24}
                    step={0.5}
                    value={state.brushRadius}
                    onChange={(e) => onSetBrushSettings({ radius: Number(e.target.value) })}
                    className="w-full accent-[#0EA5E9] h-1.5 cursor-pointer"
                  />
                </label>
              </div>

              {selectedWaterBody && (
                <div className="p-2.5 rounded-xl bg-[#11232e] border border-[#0EA5E9]/45 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Droplets className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                      <span className="text-xs font-bold text-[#e0f2fe] truncate">
                        {selectedWaterBody.name}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={onDeleteWaterBody}
                      className="p-1 rounded bg-[#4a1818] text-[#fecaca] hover:bg-[#7f1d1d] cursor-pointer"
                      aria-label="Delete selected water body"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex items-center justify-between px-2 py-1 rounded-lg bg-[#0b1922] text-[10.5px] text-[#bae6fd]">
                      <span>Surface</span>
                      <input
                        type="color"
                        value={selectedWaterBody.waterColor}
                        onChange={(e) => onPatchWaterBody({ waterColor: e.target.value })}
                        className="w-6 h-5 rounded border-0 bg-transparent cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between px-2 py-1 rounded-lg bg-[#0b1922] text-[10.5px] text-[#bae6fd]">
                      <span>Deep Murk</span>
                      <input
                        type="color"
                        value={selectedWaterBody.deepMurkColor}
                        onChange={(e) => onPatchWaterBody({ deepMurkColor: e.target.value })}
                        className="w-6 h-5 rounded border-0 bg-transparent cursor-pointer"
                      />
                    </label>
                  </div>

                  {[
                    { key: 'clarity', label: 'Optical Clarity', min: 0, max: 1, step: 0.02, val: selectedWaterBody.clarity ?? 0.72 },
                    { key: 'murkiness', label: 'Swamp Murkiness', min: 0, max: 1, step: 0.02, val: selectedWaterBody.murkiness ?? 0.25 },
                    { key: 'depth', label: 'Basin Depth (m)', min: 0.4, max: 5, step: 0.1, val: selectedWaterBody.depth },
                    { key: 'windRipple', label: 'Wind Ripple', min: 0, max: 2.0, step: 0.05, val: selectedWaterBody.windRipple ?? 0.6 },
                    { key: 'waveSpeed', label: 'Wave Speed', min: 0, max: 2.5, step: 0.05, val: selectedWaterBody.waveSpeed ?? 0.9 },
                    { key: 'flowSpeed', label: 'Current Flow', min: 0, max: 2.5, step: 0.05, val: selectedWaterBody.flowSpeed ?? 0.4 },
                    { key: 'foamAmount', label: 'Shore Foam', min: 0, max: 1.5, step: 0.05, val: selectedWaterBody.foamAmount ?? 0.5 },
                  ].map((sl) => (
                    <label key={sl.key} className="block space-y-0.5">
                      <div className="flex justify-between text-[10.5px] text-[#bae6fd]">
                        <span>{sl.label}</span>
                        <span className="font-mono tabular-nums">{sl.val.toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min={sl.min}
                        max={sl.max}
                        step={sl.step}
                        value={sl.val}
                        onChange={(e) =>
                          onPatchWaterBody({ [sl.key]: Number(e.target.value) } as Partial<WaterBodyConfig>)
                        }
                        className="w-full accent-[#38BDF8] h-1.5 cursor-pointer"
                      />
                    </label>
                  ))}

                  <button
                    type="button"
                    onClick={() => onPatchWaterBody({}, true)}
                    className="w-full py-1.5 rounded-lg bg-[#0EA5E9] text-[#041824] text-[11px] font-bold hover:bg-[#38BDF8] transition-colors cursor-pointer"
                  >
                    Re-Carve Banks to Depth
                  </button>
                </div>
              )}
            </>
          )}

          {/* ---------------- FLORA RIGHT CONTROLS ---------------- */}
          {cat === 'flora' && (
            <>
              {(state.interactionMode === 'eraseBrush' || state.interactionMode === 'eraseStamp') && (
                <div className="p-2.5 rounded-xl bg-[#291215] border border-[#f43f5e]/55 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-[#ffe4e6]">
                      Flora Erase Scope
                    </span>
                    <span className="text-[9.5px] font-semibold px-1.5 py-0.5 rounded bg-[#f43f5e]/20 text-[#fda4af]">
                      {state.interactionMode === 'eraseBrush' ? 'Area Sweep' : 'Single Pick'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => onSetFloraEraseScope('tab')}
                      className={`py-1.5 px-2 rounded-lg text-[10.5px] font-bold border transition-colors cursor-pointer ${
                        state.floraEraseScope === 'tab'
                          ? 'bg-[#f43f5e] text-white border-[#fda4af]'
                          : 'bg-[#1a0c0e] text-[#fecdd3] border-[#7f2933] hover:border-[#f43f5e]'
                      }`}
                    >
                      This Tab Only
                    </button>
                    <button
                      type="button"
                      onClick={() => onSetFloraEraseScope('all')}
                      className={`py-1.5 px-2 rounded-lg text-[10.5px] font-bold border transition-colors cursor-pointer ${
                        state.floraEraseScope === 'all'
                          ? 'bg-[#f43f5e] text-white border-[#fda4af]'
                          : 'bg-[#1a0c0e] text-[#fecdd3] border-[#7f2933] hover:border-[#f43f5e]'
                      }`}
                    >
                      All Flora
                    </button>
                  </div>
                  <div className="text-[9.5px] text-[#f3c6cc] leading-tight">
                    {state.floraEraseScope === 'tab'
                      ? `Erases only items matching the active ${
                          state.floraSubTab === 'trees'
                            ? 'Trees'
                            : state.floraSubTab === 'waterPlants'
                            ? 'Water Plants'
                            : state.floraSubTab === 'grass'
                            ? 'Grass'
                            : 'Ground Plants & Bushes'
                        } tab.`
                      : 'Erases trees, bushes, flowers, ferns, and water plants together.'}
                  </div>
                </div>
              )}

              <div className="space-y-2.5 p-2.5 rounded-xl bg-[#1e1007] border border-[#5d341b]/70">
                <label className="block space-y-1">
                  <div className="flex justify-between text-[11px] text-[#e8cfa0]">
                    <span>
                      {state.interactionMode === 'stamp'
                        ? 'Specimen Scale'
                        : state.interactionMode === 'eraseStamp'
                        ? 'Pick Precision'
                        : state.interactionMode === 'eraseBrush'
                        ? 'Erase Brush Radius'
                        : 'Brush Radius'}
                    </span>
                    <span
                      className={`font-mono tabular-nums ${
                        state.interactionMode === 'eraseBrush' || state.interactionMode === 'eraseStamp'
                          ? 'text-[#fda4af]'
                          : 'text-[#4ade80]'
                      }`}
                    >
                      {state.interactionMode === 'stamp'
                        ? `${state.stampScale.toFixed(2)}×`
                        : `${state.brushRadius.toFixed(1)}m`}
                    </span>
                  </div>
                  {state.interactionMode === 'stamp' ? (
                    <input
                      type="range"
                      min={0.45}
                      max={3.4}
                      step={0.05}
                      value={state.stampScale}
                      onChange={(e) => onSetBrushSettings({ stampScale: Number(e.target.value) })}
                      className="w-full accent-[#22C55E] h-1.5 cursor-pointer"
                    />
                  ) : (
                    <input
                      type="range"
                      min={2.0}
                      max={24}
                      step={0.5}
                      value={state.brushRadius}
                      onChange={(e) => onSetBrushSettings({ radius: Number(e.target.value) })}
                      className={`w-full h-1.5 cursor-pointer ${
                        state.interactionMode === 'eraseBrush' || state.interactionMode === 'eraseStamp'
                          ? 'accent-[#f43f5e]'
                          : 'accent-[#22C55E]'
                      }`}
                    />
                  )}
                </label>

                <label className="block space-y-1">
                  <div className="flex justify-between text-[11px] text-[#e8cfa0]">
                    <span>Scatter Density</span>
                    <span className="font-mono tabular-nums text-[#4ade80]">
                      {Math.round(state.brushStrength * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.2}
                    max={1.4}
                    step={0.05}
                    value={state.brushStrength}
                    onChange={(e) => onSetBrushSettings({ strength: Number(e.target.value) })}
                    className="w-full accent-[#22C55E] h-1.5 cursor-pointer"
                  />
                </label>

                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-[#e8cfa0]">Rotation</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onRotateStamp(-30)}
                      className="p-1 rounded bg-[#2b170c] border border-[#683f1d] text-[#faedd4] cursor-pointer"
                      aria-label="Rotate left"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                    <span className="text-[11px] font-mono tabular-nums w-10 text-center text-[#4ade80]">
                      {Math.round(state.stampRotationDeg)}°
                    </span>
                    <button
                      type="button"
                      onClick={() => onRotateStamp(30)}
                      className="p-1 rounded bg-[#2b170c] border border-[#683f1d] text-[#faedd4] cursor-pointer"
                      aria-label="Rotate right"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Natural Base Dressing toggle */}
                <label
                  className="flex items-start gap-2 pt-1.5 border-t border-[#5d341b]/60 cursor-pointer"
                  onMouseEnter={(e) => {
                    const copy = getWorldBuilderTooltipCopy('util_baseDressing', 'Natural Base Dressing');
                    showTooltip(e.currentTarget, {
                      title: 'Natural Base Dressing',
                      description: copy.description,
                      tip: copy.tip,
                      accentHex: '#4ade80',
                      placement: 'left',
                    });
                  }}
                  onMouseLeave={clearTooltip}
                >
                  <input
                    type="checkbox"
                    checked={state.naturalBaseDressing}
                    onChange={(e) =>
                      onSetBrushSettings({ naturalBaseDressing: e.target.checked })
                    }
                    className="mt-0.5 accent-[#22C55E] w-3.5 h-3.5"
                  />
                  <div>
                    <div className="text-[11px] font-bold text-[#faedd4]">
                      Natural Base Dressing
                    </div>
                    <div className="text-[9.5px] text-[#bca280] leading-tight">
                      Cluster subtle rocks, ferns, grass &amp; wildflowers around planted trees
                    </div>
                  </div>
                </label>
              </div>

              {/* Stylized Grass Field Live Controls */}
              <div className="p-2.5 rounded-xl bg-[#132616] border border-[#22C55E]/40 space-y-2">
                <div className="text-[11px] font-bold text-[#dcfce7]">Live Grass Field</div>

                <label className="block space-y-0.5">
                  <div className="flex justify-between text-[10.5px] text-[#bbf7d0]">
                    <span>Grass Coverage</span>
                    <span className="font-mono tabular-nums">
                      {Math.round((state.grassConfig.grassCoverage ?? 1) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.3}
                    max={2.0}
                    step={0.05}
                    value={state.grassConfig.grassCoverage ?? 1}
                    onChange={(e) => onPatchGrassConfig({ grassCoverage: Number(e.target.value) })}
                    className="w-full accent-[#22C55E] h-1.5 cursor-pointer"
                  />
                </label>

                <label className="block space-y-0.5">
                  <div className="flex justify-between text-[10.5px] text-[#bbf7d0]">
                    <span>Blade Height</span>
                    <span className="font-mono tabular-nums">
                      {(state.grassConfig.bladeHeight ?? 0.85).toFixed(2)}m
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.3}
                    max={1.85}
                    step={0.05}
                    value={state.grassConfig.bladeHeight ?? 0.85}
                    onChange={(e) => onPatchGrassConfig({ bladeHeight: Number(e.target.value) })}
                    className="w-full accent-[#22C55E] h-1.5 cursor-pointer"
                  />
                </label>

                <label className="block space-y-0.5">
                  <div className="flex justify-between text-[10.5px] text-[#bbf7d0]">
                    <span>Blade Thickness</span>
                    <span className="font-mono tabular-nums">
                      {((state.grassConfig.bladeWidth ?? 0.028) * 100).toFixed(1)}cm
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.001}
                    max={0.14}
                    step={0.001}
                    value={state.grassConfig.bladeWidth ?? 0.028}
                    onChange={(e) => onPatchGrassConfig({ bladeWidth: Number(e.target.value) })}
                    className="w-full accent-[#22C55E] h-1.5 cursor-pointer"
                  />
                </label>

                <div className="grid grid-cols-2 gap-2 pt-0.5">
                  <label className="flex items-center justify-between px-2 py-1 rounded-lg bg-[#0d1c10] text-[10px] text-[#bbf7d0]">
                    <span>Primary</span>
                    <input
                      type="color"
                      value={state.grassConfig.primaryColor ?? '#5B9A3A'}
                      onChange={(e) => onPatchGrassConfig({ primaryColor: e.target.value })}
                      className="w-5 h-5 border-0 bg-transparent cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between px-2 py-1 rounded-lg bg-[#0d1c10] text-[10px] text-[#bbf7d0]">
                    <span>Tip</span>
                    <input
                      type="color"
                      value={state.grassConfig.secondaryColor ?? '#86BE47'}
                      onChange={(e) => onPatchGrassConfig({ secondaryColor: e.target.value })}
                      className="w-5 h-5 border-0 bg-transparent cursor-pointer"
                    />
                  </label>
                </div>
              </div>

              {/* Tree Moss Painter Live Controls */}
              {state.floraSubTab === 'trees' && (
                <div className="p-2.5 rounded-xl bg-[#132616] border border-[#22C55E]/40 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="text-[11px] font-bold text-[#dcfce7]">
                      Tree Moss Painter
                    </div>
                    <span className="text-[9.5px] font-semibold px-1.5 py-0.5 rounded bg-[#22C55E]/20 text-[#86efac]">
                      {state.activeFloraItemId === 'tree_moss_paint'
                        ? 'Brush Active'
                        : state.activeFloraItemId === 'tree_moss_clear'
                          ? 'Eraser Active'
                          : 'Forest & Brush'}
                    </span>
                  </div>

                  {/* Quick tool selector inside the card */}
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onSetFloraItem('tree_moss_paint');
                        onSetInteractionMode('paint');
                      }}
                      className={`px-2 py-1.5 rounded-lg text-[10px] font-bold border transition cursor-pointer ${
                        state.activeFloraItemId === 'tree_moss_paint'
                          ? 'bg-[#22C55E] text-[#08170b] border-[#86efac] shadow-sm'
                          : 'bg-[#0d1c10] text-[#bbf7d0] border-[#22C55E]/30 hover:border-[#22C55E]/60'
                      }`}
                    >
                      Paint Tree Moss
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onSetFloraItem('tree_moss_clear');
                        onSetInteractionMode('paint');
                      }}
                      className={`px-2 py-1.5 rounded-lg text-[10px] font-bold border transition cursor-pointer ${
                        state.activeFloraItemId === 'tree_moss_clear'
                          ? 'bg-[#f97316] text-[#1c0c04] border-[#fdba74] shadow-sm'
                          : 'bg-[#0d1c10] text-[#bbf7d0] border-[#22C55E]/30 hover:border-[#22C55E]/60'
                      }`}
                    >
                      Clear Tree Moss
                    </button>
                  </div>

                  {/* Placement selector */}
                  <div className="space-y-1">
                    <div className="text-[10px] font-semibold text-[#bbf7d0]">
                      Moss Placement on Trunk &amp; Boughs
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {TREE_MOSS_PLACEMENT_OPTIONS.map((opt) => {
                        const active = state.treeMossConfig.placement === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => onSetTreeMossConfig({ placement: opt.id })}
                            title={opt.blurb}
                            className={`px-1.5 py-1 rounded-md text-left text-[9.5px] font-semibold border transition cursor-pointer ${
                              active
                                ? 'bg-[#166534] text-white border-[#4ade80]'
                                : 'bg-[#0d1c10] text-[#bbf7d0]/90 border-[#22C55E]/20 hover:border-[#22C55E]/50'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Amount of Trees (%) */}
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[10.5px] text-[#bbf7d0]">
                      <span>Amount of Trees</span>
                      <span className="font-mono tabular-nums">
                        {Math.round((state.treeMossConfig.treeChance ?? 0.55) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={state.treeMossConfig.treeChance ?? 0.55}
                      onChange={(e) =>
                        onSetTreeMossConfig({
                          enabled: Number(e.target.value) > 0,
                          treeChance: Number(e.target.value),
                        })
                      }
                      className="w-full accent-[#22C55E] h-1.5 cursor-pointer"
                    />
                  </label>

                  {/* Moss Thickness */}
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[10.5px] text-[#bbf7d0]">
                      <span>Moss Thickness</span>
                      <span className="font-mono tabular-nums">
                        {(state.treeMossConfig.thickness ?? 0.85).toFixed(2)}×
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.2}
                      max={2.0}
                      step={0.05}
                      value={state.treeMossConfig.thickness ?? 0.85}
                      onChange={(e) =>
                        onSetTreeMossConfig({ thickness: Number(e.target.value) })
                      }
                      className="w-full accent-[#22C55E] h-1.5 cursor-pointer"
                    />
                  </label>

                  {/* Coverage Density */}
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[10.5px] text-[#bbf7d0]">
                      <span>Patch Coverage</span>
                      <span className="font-mono tabular-nums">
                        {Math.round((state.treeMossConfig.density ?? 0.78) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.2}
                      max={1.0}
                      step={0.05}
                      value={state.treeMossConfig.density ?? 0.78}
                      onChange={(e) =>
                        onSetTreeMossConfig({ density: Number(e.target.value) })
                      }
                      className="w-full accent-[#22C55E] h-1.5 cursor-pointer"
                    />
                  </label>

                  {/* Height Reach */}
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[10.5px] text-[#bbf7d0]">
                      <span>Height Reach</span>
                      <span className="font-mono tabular-nums">
                        {Math.round((state.treeMossConfig.heightReach ?? 0.65) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.18}
                      max={1.0}
                      step={0.04}
                      value={state.treeMossConfig.heightReach ?? 0.65}
                      onChange={(e) =>
                        onSetTreeMossConfig({ heightReach: Number(e.target.value) })
                      }
                      className="w-full accent-[#22C55E] h-1.5 cursor-pointer"
                    />
                  </label>

                  {/* Velvet Moss Color swatches */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px] text-[#bbf7d0]">
                      <span>Velvet Moss Color</span>
                      <input
                        type="color"
                        value={state.treeMossConfig.color ?? '#4D7C32'}
                        onChange={(e) => onSetTreeMossConfig({ color: e.target.value })}
                        className="w-5 h-5 border-0 bg-transparent cursor-pointer"
                      />
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {TREE_MOSS_COLOR_SWATCHES.map((sw) => {
                        const active =
                          (state.treeMossConfig.color ?? '#4D7C32').toLowerCase() ===
                          sw.hex.toLowerCase();
                        return (
                          <button
                            key={sw.id}
                            type="button"
                            onClick={() => onSetTreeMossConfig({ color: sw.hex })}
                            title={sw.label}
                            className={`px-1 py-1 rounded text-[8.5px] font-bold border transition cursor-pointer flex items-center gap-1 ${
                              active
                                ? 'border-white bg-[#166534] text-white'
                                : 'border-[#22C55E]/25 bg-[#0d1c10] text-[#bbf7d0]'
                            }`}
                          >
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/40"
                              style={{ backgroundColor: sw.hex }}
                            />
                            <span className="truncate">{sw.label.split(' ')[0]}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 1-click Apply to Forest Trees */}
                  <button
                    type="button"
                    onClick={onApplyTreeMossToForest}
                    className="w-full py-1.5 px-2.5 rounded-lg bg-gradient-to-r from-[#166534] to-[#15803d] hover:from-[#15803d] hover:to-[#16a34a] text-white text-[10.5px] font-bold border border-[#4ade80]/50 shadow-sm transition cursor-pointer"
                  >
                    Apply Moss to Forest Trees ({Math.round((state.treeMossConfig.treeChance ?? 0.55) * 100)}%)
                  </button>
                </div>
              )}
            </>
          )}

          {/* ---------------- FX RIGHT CONTROLS ---------------- */}
          {cat === 'fx' && (
            <>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-bold text-[#faedd4]">
                  <span>Placed FX Emitters</span>
                  <span className="text-[10px] font-mono tabular-nums text-[#F59E0B]">
                    {state.fxEntities.length}
                  </span>
                </div>

                {state.fxEntities.length === 0 ? (
                  <div className="p-2.5 rounded-xl bg-[#1a0e06] border border-[#5d341b]/60 text-[10.5px] text-[#cfb692]">
                    Drag any effect from the left onto the world or click the ground to place one.
                  </div>
                ) : (
                  <div className="space-y-1 max-h-36 overflow-y-auto pr-0.5">
                    {state.fxEntities.map((ent) => {
                      const sel = selectedFxEntity?.id === ent.id;
                      return (
                        <button
                          key={ent.id}
                          type="button"
                          onClick={() => onSelectFxEntity(ent.id, true)}
                          className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-[11px] font-semibold border cursor-pointer ${
                            sel
                              ? 'bg-[#472b10] border-[#F59E0B] text-[#fef3c7]'
                              : 'bg-[#24130a] border-[#5d341b]/60 text-[#d8c3a5] hover:border-[#F59E0B]'
                          }`}
                        >
                          <span className="truncate">{ent.name}</span>
                          <span className="text-[10px] font-mono tabular-nums opacity-75">
                            {ent.scale.toFixed(1)}×
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {selectedFxEntity && selectedFxEntity.fxEmitter && (
                <div className="p-2.5 rounded-xl bg-[#1e1007] border border-[#F59E0B]/45 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#fef3c7] truncate">
                      {selectedFxEntity.name}
                    </span>
                    <button
                      type="button"
                      onClick={onDeleteSelectedFx}
                      className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#4a1818] text-[#fecaca] text-[10px] hover:bg-[#7f1d1d] cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Delete</span>
                    </button>
                  </div>

                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[10.5px] text-[#fde68a]">
                      <span>Overall Scale</span>
                      <span className="font-mono tabular-nums">{selectedFxEntity.scale.toFixed(2)}×</span>
                    </div>
                    <input
                      type="range"
                      min={0.25}
                      max={3.5}
                      step={0.05}
                      value={selectedFxEntity.scale}
                      onChange={(e) => onUpdateSelectedFx({}, { scale: Number(e.target.value) })}
                      className="w-full accent-[#F59E0B] h-1.5 cursor-pointer"
                    />
                  </label>

                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[10.5px] text-[#fde68a]">
                      <span>Emission Intensity</span>
                      <span className="font-mono tabular-nums">
                        {Math.round(selectedFxEntity.fxEmitter.spawnRate)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={180}
                      step={2}
                      value={selectedFxEntity.fxEmitter.spawnRate}
                      onChange={(e) => onUpdateSelectedFx({ spawnRate: Number(e.target.value) })}
                      className="w-full accent-[#F59E0B] h-1.5 cursor-pointer"
                    />
                  </label>

                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[10.5px] text-[#fde68a]">
                      <span>Spread Radius</span>
                      <span className="font-mono tabular-nums">
                        {selectedFxEntity.fxEmitter.areaRadius.toFixed(1)}m
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.2}
                      max={28}
                      step={0.2}
                      value={selectedFxEntity.fxEmitter.areaRadius}
                      onChange={(e) => onUpdateSelectedFx({ areaRadius: Number(e.target.value) })}
                      className="w-full accent-[#F59E0B] h-1.5 cursor-pointer"
                    />
                  </label>

                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[10.5px] text-[#fde68a]">
                      <span>Elevation Offset</span>
                      <span className="font-mono tabular-nums">
                        {(selectedFxEntity.fxEmitter.elevationY ?? 0).toFixed(1)}m
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-1}
                      max={16}
                      step={0.2}
                      value={selectedFxEntity.fxEmitter.elevationY ?? 0}
                      onChange={(e) => onUpdateSelectedFx({ elevationY: Number(e.target.value) })}
                      className="w-full accent-[#F59E0B] h-1.5 cursor-pointer"
                    />
                  </label>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex items-center justify-between px-2 py-1 rounded-lg bg-[#2b170c] text-[10px] text-[#fde68a]">
                      <span>Start</span>
                      <input
                        type="color"
                        value={selectedFxEntity.fxEmitter.startColor}
                        onChange={(e) => onUpdateSelectedFx({ startColor: e.target.value })}
                        className="w-5 h-5 border-0 bg-transparent cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between px-2 py-1 rounded-lg bg-[#2b170c] text-[10px] text-[#fde68a]">
                      <span>End</span>
                      <input
                        type="color"
                        value={selectedFxEntity.fxEmitter.endColor}
                        onChange={(e) => onUpdateSelectedFx({ endColor: e.target.value })}
                        className="w-5 h-5 border-0 bg-transparent cursor-pointer"
                      />
                    </label>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </aside>

      {/* Right Show Tab when collapsed */}
      {rightCollapsed && (
        <button
          type="button"
          onClick={() => setRightCollapsed(false)}
          className="fixed top-1/2 -translate-y-1/2 right-0 z-50 pointer-events-auto px-3 py-2.5 rounded-l-xl bg-[#2e1a0e] border-y-2 border-l-2 border-[#f6c166]/80 text-[#faedd4] shadow-2xl flex items-center gap-1.5 hover:bg-[#432614] transition-colors cursor-pointer"
        >
          <ChevronLeft className="w-3.5 h-3.5 text-[#f6c166]" />
          <span className="text-xs font-bold">Tools</span>
        </button>
      )}

      {/* Quiet Bottom Hint Strip */}
      <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-30 pointer-events-none">
        <div
          className="px-3.5 py-1.5 rounded-full border border-[#82542a]/80 text-[11px] text-[#e8cfa0] whitespace-nowrap"
          style={{ backgroundColor: 'rgba(26, 14, 7, 0.92)' }}
        >
          Left-Drag / Click to{' '}
          {state.interactionMode === 'eraseBrush'
            ? 'erase area'
            : state.interactionMode === 'eraseStamp'
            ? 'erase single item'
            : state.interactionMode === 'stamp'
            ? 'stamp'
            : 'paint'}{' '}
          · Right-Drag to orbit · B switch category · Esc exit
        </div>
      </div>

      {/* Floating Non-Clipping Hover Tooltip */}
      <WorldBuilderHoverTooltip tooltip={hoveredTooltip} />
    </div>
  );
};

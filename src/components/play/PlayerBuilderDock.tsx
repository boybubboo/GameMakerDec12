import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  Copy,
  Eraser,
  Eye,
  FlipHorizontal2,
  Footprints,
  Grid2x2,
  Hammer,
  Home,
  Layers,
  Magnet,
  Maximize2,
  Minus,
  Move,
  Navigation,
  Orbit,
  Paintbrush,
  Plus,
  RotateCcw,
  RotateCw,
  Save,
  Shuffle,
  Sparkles,
  Sprout,
  Trash2,
  Undo2,
  Wand2,
  X,
} from 'lucide-react';
import type {
  BuildingMaterialId,
  BuildingStylePackId,
  BuilderHudSnapshot,
  CottageInteractAction,
  CottagePieceCategory,
  CottagePieceDef,
  CottagePieceId,
  InventoryStack,
  PieceSurfaceTreatment,
  PlayerCottageCluster,
  SurfaceBrushKind,
  SurfaceGrungeType,
  SurfaceNoiseType,
} from '../../types/maker';
import {
  BUILDING_STYLE_PACKS,
  COTTAGE_CATEGORIES,
  COTTAGE_MATERIAL_FAMILIES,
  COTTAGE_MATERIAL_SWATCHES,
  COTTAGE_PIECES,
  COTTAGE_PIECE_BY_ID,
  RESOURCE_DISPLAY_NAMES,
  SURFACE_DETAIL_BRUSHES,
  SURFACE_GRUNGE_OPTIONS,
  SURFACE_NOISE_OPTIONS,
  type CottageMaterialFamily,
} from '../../data/cottageBuildingCatalog';
import { PieceGlyph } from './PieceGlyph';
import { BuildingStylePickerDrawer } from './BuildingStylePickerDrawer';
import {
  setBuildingStyleLock,
  useBuildingStyleLock,
} from '../../ai/buildingStyleLock';
import { setContextualAiPanelOpen } from '../../ai/studioBridge';

interface PlayerBuilderDockProps {
  snapshot: BuilderHudSnapshot;
  clusters: PlayerCottageCluster[];
  inventoryStacks: InventoryStack[];
  onSelectCategory: (cat: CottagePieceCategory) => void;
  onSelectPiece: (id: CottagePieceId) => void;
  onBuildFromAiPrompt?: (prompt: string) => { summary: string; pieceCount: number } | null;
  onSelectMaterial: (mat: BuildingMaterialId) => void;
  onSelectStylePack: (packId: BuildingStylePackId) => void;
  onToggleBirdEye: () => void;
  onToggleDetachedCam: () => void;
  onFocusStructure: () => void;
  onToggleNavigate: () => void;
  onToggleFreePlace: () => void;
  onRotate: (dir?: 1 | -1) => void;
  onCycleVariant: () => void;
  onStepElevation: (delta: 1 | -1) => void;
  onToggleResizeMode: () => void;
  onToggleMoveMode: () => void;
  onNudgeMovePos: (patch: Partial<{ x: number; y: number; z: number }>) => void;
  onRotateSelectedMove?: (deltaDeg: number) => void;
  onScaleSelectedMove?: (nextScale: number) => void;
  onSnapSelectedDown?: () => void;
  onDoneMove: () => void;
  onSetPieceAction: (pieceId: string, action: CottageInteractAction) => void;
  onAutoFitRoof: () => void;
  onResizeRoofDims: (patch: Partial<{ width: number; length: number; height: number }>) => void;
  onDoneResizeRoof: () => void;
  onCopy: () => void;
  onPaste: () => void;
  onToggleRemove: () => void;
  onUndo: () => void;
  onCloseBuildMode: () => void;
  onPromoteToLevel: () => void;
  onResetVillage: () => void;
  onTogglePaintMode?: () => void;
  onUpdateSurfaceTreatment?: (patch: Partial<PieceSurfaceTreatment>) => void;
  onApplySurfaceToCluster?: () => void;
  onResetSurfaceTreatment?: () => void;
  onScalePiece?: (delta: number) => void;
  onSelectCluster?: (clusterId: string) => void;
  onCyclePieceInCluster?: (dir: 1 | -1) => void;
  onPaintSelectedPiece?: () => void;
  onSetSurfaceBrush?: (kind: SurfaceBrushKind | null) => void;
  onSetSurfaceBrushSettings?: (patch: Partial<{ size: number; density: number; creviceLock: boolean }>) => void;
  onClearSurfaceDetails?: () => void;
  onUpdateElementParams?: (
    patch: Partial<{
      width: number;
      height: number;
      length: number;
      depthOffset: number;
      flipElement: boolean;
      beamThickness: number;
    }>
  ) => void;
  onFlipElement?: () => void;
  onAutoFitElement?: () => void;
  onOpenCategoryLauncher?: () => void;
}

export const PlayerBuilderDock: React.FC<PlayerBuilderDockProps> = ({
  snapshot,
  clusters,
  inventoryStacks,
  onSelectCategory,
  onSelectPiece,
  onBuildFromAiPrompt,
  onSelectMaterial,
  onSelectStylePack,
  onToggleBirdEye,
  onToggleDetachedCam,
  onFocusStructure,
  onToggleNavigate,
  onToggleFreePlace,
  onRotate,
  onCycleVariant,
  onStepElevation,
  onToggleResizeMode,
  onToggleMoveMode,
  onNudgeMovePos,
  onRotateSelectedMove,
  onScaleSelectedMove,
  onSnapSelectedDown,
  onDoneMove,
  onSetPieceAction,
  onAutoFitRoof,
  onResizeRoofDims,
  onDoneResizeRoof,
  onCopy,
  onPaste,
  onToggleRemove,
  onUndo,
  onCloseBuildMode,
  onPromoteToLevel,
  onResetVillage,
  onTogglePaintMode,
  onUpdateSurfaceTreatment,
  onApplySurfaceToCluster,
  onResetSurfaceTreatment,
  onScalePiece,
  onSelectCluster,
  onCyclePieceInCluster,
  onPaintSelectedPiece,
  onSetSurfaceBrush,
  onSetSurfaceBrushSettings,
  onClearSurfaceDetails,
  onUpdateElementParams,
  onFlipElement,
  onAutoFitElement,
  onOpenCategoryLauncher,
}) => {
  const [leftCollapsed, setLeftCollapsed] = useState(true);
  const [rightCollapsed, setRightCollapsed] = useState(true);
  const [styleDrawerOpen, setStyleDrawerOpen] = useState(false);
  const activeStyleLock = useBuildingStyleLock();
  const [showVillagePanel, setShowVillagePanel] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [selectedMaterialFamily, setSelectedMaterialFamily] = useState<CottageMaterialFamily | 'all'>('all');
  const [pieceFilter, setPieceFilter] = useState('');
  const [aiBuildPrompt, setAiBuildPrompt] = useState('');
  const [aiBuildStatus, setAiBuildStatus] = useState<string | null>(null);
  const [moveSnapStep, setMoveSnapStep] = useState<number>(0.5);

  const qtyByItem = useMemo(() => {
    const map: Record<string, number> = {};
    for (const s of inventoryStacks) {
      map[s.itemId] = (map[s.itemId] ?? 0) + s.qty;
    }
    return map;
  }, [inventoryStacks]);

  const categoryPieces = useMemo(() => {
    let list = COTTAGE_PIECES.filter((p) => p.category === snapshot.selectedCategory);
    if (pieceFilter.trim()) {
      const q = pieceFilter.toLowerCase();
      list = list.filter((p) => p.label.toLowerCase().includes(q) || p.shortLabel.toLowerCase().includes(q));
    }
    return list;
  }, [snapshot.selectedCategory, pieceFilter]);

  const selectedDef: CottagePieceDef | undefined = COTTAGE_PIECE_BY_ID[snapshot.selectedPieceId];

  const filteredSwatches = useMemo(() => {
    if (selectedMaterialFamily === 'all') return COTTAGE_MATERIAL_SWATCHES;
    return COTTAGE_MATERIAL_SWATCHES.filter((s) => s.family === selectedMaterialFamily);
  }, [selectedMaterialFamily]);

  const canAffordPiece = (piece: CottagePieceDef): boolean => {
    if (snapshot.economyMode !== 'gatherResources') return true;
    return piece.costs.every((c) => (qtyByItem[c.itemId] ?? 0) >= c.qty);
  };

  const activeRotDeg =
    snapshot.moveMode && snapshot.selectedMoveRotDeg !== null
      ? snapshot.selectedMoveRotDeg
      : snapshot.selectedRoofId && snapshot.selectedRoofRotDeg !== null
      ? snapshot.selectedRoofRotDeg
      : snapshot.rotationDeg;

  const st: PieceSurfaceTreatment = snapshot.activeSurfaceTreatment ?? {
    noiseType: 'fineStucco',
    noiseAmount: 0.35,
    bumpDepth: 1.0,
    creviceEmboss: 0.5,
    degradation: 0.2,
    mossAmount: 0.15,
    grungeType: 'none',
    grungeAmount: 0.4,
    grungeOffsetX: 0,
    grungeOffsetY: 0,
    grungeScale: 1.0,
  };

  const activeMaterialSwatch = COTTAGE_MATERIAL_SWATCHES.find((s) => s.id === snapshot.selectedMaterial);

  return (
    <div
      className="fixed inset-0 z-40 pointer-events-none select-none overflow-hidden"
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <BuildingStylePickerDrawer
        open={styleDrawerOpen}
        initialLock={activeStyleLock}
        onClose={() => setStyleDrawerOpen(false)}
        onLockAndSendToAi={(lock) => {
          setBuildingStyleLock(lock);
          onSelectMaterial(lock.wallMaterial);
          onSelectStylePack(lock.stylePack);
          setStyleDrawerOpen(false);
          setContextualAiPanelOpen(true, 'building');
        }}
      />

      {/* ========================================================================= */}
      {/* SLIM HORIZONTAL SCROLLABLE BOTTOM ASSET BAR (Keeps 3D Viewport Open!)     */}
      {/* ========================================================================= */}
      <div className="fixed inset-x-3 bottom-2 z-50 mx-auto max-w-5xl pointer-events-auto flex flex-col">
        {/* Thin Category Tabs + Quick Studio Pills along top edge */}
        <div className="flex items-center justify-between gap-1 px-1.5">
          <div className="flex items-center gap-0.5 overflow-x-auto no-scrollbar">
            {COTTAGE_CATEGORIES.map((cat) => {
              const active = snapshot.selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => onSelectCategory(cat.id)}
                  className={`px-2.5 py-0.5 rounded-t-lg text-[10px] font-extrabold whitespace-nowrap border-t border-x transition ${
                    active
                      ? 'bg-[#2a170c] text-[#fde047] border-[#a26835]'
                      : 'bg-[#160b05]/90 text-[#c9b293] border-[#5d341b]/50 hover:text-[#faedd4]'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-1 shrink-0 pb-0.5">
            <button
              type="button"
              onClick={onToggleMoveMode}
              className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold border transition ${
                snapshot.moveMode || snapshot.selectedMoveId
                  ? 'bg-[#facc15] text-[#1f1605] border-[#fef08a]'
                  : 'bg-[#1e1007]/95 text-[#faedd4] border-[#683f1d] hover:border-[#facc15]'
              }`}
              title="Tap any placed piece to highlight yellow, then snap-move, rotate, or scale (G)"
            >
              Select [G]
            </button>
            <button
              type="button"
              onClick={() => setStyleDrawerOpen((v) => !v)}
              className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold border transition ${
                styleDrawerOpen || activeStyleLock
                  ? 'bg-[#e09f3e] text-[#1a0d06] border-[#fde047]'
                  : 'bg-[#1e1007]/95 text-[#f6c166] border-[#7d4e25] hover:border-[#f6c166]'
              }`}
              title="Open visual Material & Style Picker with tick boxes for AI"
            >
              {activeStyleLock ? '🎨 Materials ✓' : '🎨 Materials → AI'}
            </button>
            <button
              type="button"
              onClick={() => setContextualAiPanelOpen(true, 'building')}
              className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-[#d97706] hover:bg-[#f59e0b] text-white border border-[#fbbf24]/60 transition"
              title="Open Building Maker AI"
            >
              ✨ AI
            </button>
            <button
              type="button"
              onClick={() => {
                const next = !(leftCollapsed && rightCollapsed);
                setLeftCollapsed(next);
                setRightCollapsed(next);
              }}
              className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#160b05]/95 text-[#c9b293] border border-[#5d341b]/60 hover:text-white"
              title="Toggle classic side inspector panels"
            >
              {leftCollapsed && rightCollapsed ? 'Panels ↗' : 'Hide Panels'}
            </button>
          </div>
        </div>

        {/* Wide Horizontal Scrollable Asset Strip */}
        <div
          className="px-2 py-1.5 rounded-xl border border-[#82542a] shadow-[0_8px_28px_rgba(0,0,0,0.75)] backdrop-blur-md flex items-center gap-1.5 overflow-x-auto"
          style={{
            background: 'linear-gradient(180deg, rgba(42, 23, 12, 0.96) 0%, rgba(22, 12, 6, 0.97) 100%)',
          }}
        >
          {categoryPieces.map((piece) => {
            const isSel = snapshot.selectedPieceId === piece.id && !snapshot.moveMode && !snapshot.removeMode;
            return (
              <button
                key={piece.id}
                type="button"
                onClick={() => onSelectPiece(piece.id)}
                className={`shrink-0 px-2 py-1 rounded-lg border flex items-center gap-1.5 transition ${
                  isSel
                    ? 'bg-[#5c341b] border-[#f6c166] text-[#faedd4] ring-1 ring-[#f6c166]/60'
                    : 'bg-[#26140a]/90 border-[#5d341b]/60 text-[#d8c3a5] hover:border-[#a26835] hover:text-white'
                }`}
                title={piece.blurb}
              >
                <div className="w-6 h-6 rounded bg-[#180c05] border border-[#683f1d]/50 flex items-center justify-center shrink-0">
                  <PieceGlyph pieceId={piece.id} />
                </div>
                <span className="text-[10px] font-bold whitespace-nowrap">{piece.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* LEFT PANEL: Asset Library & Material Palette (Sliding Wood-Textured Panel) */}
      {/* ========================================================================= */}
      <div
        className={`fixed top-[108px] bottom-12 left-3 w-80 sm:w-96 max-w-[calc(50vw-16px)] pointer-events-auto transition-transform duration-300 ease-out z-40 flex flex-col rounded-2xl border-2 border-[#82542a] shadow-[0_16px_50px_rgba(0,0,0,0.85)] ring-1 ring-[#c28448]/40 backdrop-blur-md overflow-hidden ${
          leftCollapsed ? '-translate-x-[calc(100%+16px)]' : 'translate-x-0'
        }`}
        style={{
          background: 'radial-gradient(ellipse at top left, rgba(78, 48, 26, 0.45), transparent 70%), linear-gradient(180deg, rgba(38, 22, 12, 0.98) 0%, rgba(22, 12, 6, 0.98) 100%)',
          color: '#F4EDE0',
        }}
      >
        {/* Left Wood Header */}
        <div
          className="px-3.5 py-2.5 flex items-center justify-between border-b border-[#82542a]/80"
          style={{ background: 'linear-gradient(90deg, #442614 0%, #5d341b 50%, #442614 100%)' }}
        >
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-md bg-[#2b160b] border border-[#a26835]/60 flex items-center justify-center text-[#e8cfa0]">
              <Layers className="w-3.5 h-3.5 text-[#e09f3e]" />
            </div>
            <div>
              <div className="text-xs font-bold tracking-wider text-[#faedd4] uppercase">Craft Library</div>
              <div className="text-[10px] text-[#cfb692] flex items-center gap-1.5">
                <span>{categoryPieces.length} pieces</span>
                <span>•</span>
                <span className="text-[#9ec478]">{snapshot.pieceCount} placed</span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setLeftCollapsed(true)}
            className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[#2b160b] border border-[#82542a] text-[10px] font-bold text-[#f6c166] hover:bg-[#432614] hover:border-[#f6c166] transition-colors shrink-0"
            title="Retract Library panel for a larger view"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Hide</span>
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-3 py-2.5 space-y-3.5 scrollbar-thin scrollbar-thumb-[#82542a]/50">
          {/* Category Dropdown & Tabs */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-semibold text-[#f0dfc8]">
              <span className="uppercase tracking-wider text-[10px] text-[#bca280]">Piece Subject</span>
              <span className="text-[10px] text-[#e09f3e] capitalize">{snapshot.selectedCategory}</span>
            </div>
            <select
              value={snapshot.selectedCategory}
              onChange={(e) => onSelectCategory(e.target.value as CottagePieceCategory)}
              className="w-full px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[#2a170c] border border-[#7d4e25] text-[#faedd4] focus:outline-none focus:ring-1 focus:ring-[#e09f3e] cursor-pointer shadow-inner"
            >
              {COTTAGE_CATEGORIES.map((cat) => (
                <option key={cat.id} value={cat.id} className="bg-[#24130a] text-[#faedd4]">
                  {cat.label}
                </option>
              ))}
            </select>

            {/* Horizontal Category Pill Tabs */}
            <div className="grid grid-cols-3 gap-1 pt-1">
              {COTTAGE_CATEGORIES.map((cat) => {
                const isSel = snapshot.selectedCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => onSelectCategory(cat.id)}
                    className={`px-1.5 py-1 rounded text-[10px] font-medium truncate text-center transition-all ${
                      isSel
                        ? 'bg-[#e09f3e] text-[#1a0f07] font-bold shadow-sm'
                        : 'bg-[#2b170c]/80 text-[#cfb692] hover:bg-[#3d2212] hover:text-[#faedd4] border border-[#5d341b]/50'
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Dedicated Building Maker AI Architect */}
          {onBuildFromAiPrompt && (
            <div className="p-2 rounded-xl border border-[#e3a857]/45 bg-gradient-to-b from-[#3d2210]/90 to-[#24130a]/95 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#f6c166]">
                  ✨ Building Maker AI Architect
                </span>
                <span className="text-[9px] text-[#c7a982]">Piece-by-Piece • Weathered</span>
              </div>
              <div className="flex gap-1">
                <input
                  type="text"
                  value={aiBuildPrompt}
                  onChange={(e) => setAiBuildPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && aiBuildPrompt.trim()) {
                      const res = onBuildFromAiPrompt(aiBuildPrompt.trim());
                      if (res) setAiBuildStatus(res.summary);
                    }
                  }}
                  placeholder="e.g. Weathered stone castle keep with iron-hinged oak doors..."
                  className="flex-1 px-2 py-1 rounded-lg text-[11px] bg-[#1a0d06] border border-[#7d4e25]/80 text-[#faedd4] placeholder-[#8c7052] focus:outline-none focus:border-[#f6c166]"
                />
                <button
                  type="button"
                  onClick={() => {
                    const res = onBuildFromAiPrompt(
                      aiBuildPrompt.trim() || 'Cozy weathered woodland cottage with stone hearth'
                    );
                    if (res) setAiBuildStatus(res.summary);
                  }}
                  className="px-2.5 py-1 rounded-lg text-[10px] font-extrabold bg-[#c87d2e] hover:bg-[#dc903c] text-[#1a0d06] shrink-0 transition"
                >
                  Build
                </button>
              </div>
              <div className="flex flex-wrap gap-1">
                {[
                  'Weathered Stone Castle Keep',
                  'Timber Woodland Tavern',
                  'Mossy Hobbit Cottage',
                  'Stone Blacksmith Forge',
                ].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setAiBuildPrompt(preset);
                      const res = onBuildFromAiPrompt(preset);
                      if (res) setAiBuildStatus(res.summary);
                    }}
                    className="px-1.5 py-0.5 rounded bg-[#2d180b] hover:bg-[#442512] border border-[#7d4e25]/50 text-[9px] text-[#e6cfa8] transition"
                  >
                    {preset}
                  </button>
                ))}
              </div>
              {aiBuildStatus && (
                <div className="text-[10px] text-[#f6d99a] leading-snug pt-0.5">
                  {aiBuildStatus}
                </div>
              )}
            </div>
          )}

          {/* Material Library & Swatches */}
          <div className="space-y-1.5 pt-1 border-t border-[#683f1d]/50">
            <div className="flex items-center justify-between text-[11px] font-semibold text-[#f0dfc8]">
              <span className="uppercase tracking-wider text-[10px] text-[#bca280]">Material Palette</span>
              <div className="flex items-center gap-1">
                <span
                  className="w-2.5 h-2.5 rounded-sm border border-white/30"
                  style={{ backgroundColor: activeMaterialSwatch?.swatch ?? '#8B5A34' }}
                />
                <span className="text-[10px] text-[#faedd4] font-medium">{activeMaterialSwatch?.label}</span>
              </div>
            </div>

            {/* Material Family Dropdown & Filter */}
            <div className="flex items-center gap-1.5">
              <select
                value={selectedMaterialFamily}
                onChange={(e) => setSelectedMaterialFamily(e.target.value as CottageMaterialFamily | 'all')}
                className="flex-1 px-2 py-1 rounded text-[11px] font-medium bg-[#2a170c] border border-[#7d4e25] text-[#faedd4] focus:outline-none cursor-pointer"
              >
                <option value="all">All Families (27 Materials)</option>
                {COTTAGE_MATERIAL_FAMILIES.map((fam) => (
                  <option key={fam.id} value={fam.id} className="bg-[#24130a]">
                    {fam.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Swatches Grid */}
            <div className="grid grid-cols-4 gap-1.5 max-h-36 overflow-y-auto pr-1 py-1 scrollbar-thin scrollbar-thumb-[#82542a]/40">
              {filteredSwatches.map((mat) => {
                const isSel = snapshot.selectedMaterial === mat.id;
                return (
                  <button
                    key={mat.id}
                    type="button"
                    onClick={() => onSelectMaterial(mat.id)}
                    title={`${mat.label} (${mat.family}): ${mat.blurb}`}
                    className={`group relative p-1 rounded-lg border text-left transition-all ${
                      isSel
                        ? 'border-[#f6c166] bg-[#533017] shadow-md ring-1 ring-[#f6c166]/50'
                        : 'border-[#5d341b]/60 bg-[#28150a]/90 hover:border-[#965c2b] hover:bg-[#381e0f]'
                    }`}
                  >
                    <div
                      className="w-full h-5 rounded border border-black/40 shadow-inner mb-1 flex items-center justify-center"
                      style={{ backgroundColor: mat.swatch }}
                    >
                      {isSel && <Sparkles className="w-2.5 h-2.5 text-white drop-shadow" />}
                    </div>
                    <div className="text-[9px] font-semibold text-[#f4ede0] truncate leading-tight group-hover:text-white">
                      {mat.label}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Piece Catalog Grid (2 columns) */}
          <div className="space-y-1.5 pt-1 border-t border-[#683f1d]/50">
            <div className="flex items-center justify-between text-[11px] font-semibold text-[#f0dfc8]">
              <span className="uppercase tracking-wider text-[10px] text-[#bca280]">Select Piece</span>
              <input
                type="text"
                placeholder="Search..."
                value={pieceFilter}
                onChange={(e) => setPieceFilter(e.target.value)}
                className="w-24 px-1.5 py-0.5 rounded text-[10px] bg-[#2a170c] border border-[#683f1d] text-[#faedd4] focus:outline-none placeholder-[#8b6e51]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 max-h-72 overflow-y-auto pr-1 scrollbar-thin scrollbar-thumb-[#82542a]/50">
              {categoryPieces.map((piece) => {
                const isSel = snapshot.selectedPieceId === piece.id;
                const affordable = canAffordPiece(piece);
                return (
                  <button
                    key={piece.id}
                    type="button"
                    disabled={!affordable}
                    onClick={() => onSelectPiece(piece.id)}
                    className={`p-2 rounded-xl border text-left flex flex-col justify-between transition-all ${
                      isSel
                        ? 'border-[#f6c166] bg-gradient-to-b from-[#5c341b] to-[#3f210e] text-[#faedd4] shadow-md ring-1 ring-[#f6c166]/60'
                        : affordable
                        ? 'border-[#683f1d]/70 bg-[#2b170c]/90 text-[#d8c3a5] hover:border-[#a26835] hover:bg-[#381e0f]'
                        : 'border-[#422513]/40 bg-[#1e1007]/60 text-[#7d654c] opacity-60 cursor-not-allowed'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-1 mb-1.5">
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center border shadow-inner ${
                          isSel
                            ? 'bg-[#3b2010] border-[#f6c166]/80 text-[#f6c166]'
                            : 'bg-[#1f1007] border-[#552f16] text-[#c9b99f]'
                        }`}
                      >
                        <PieceGlyph pieceId={piece.id} />
                      </div>
                      <span className="text-[9px] font-mono px-1 py-0.5 rounded bg-black/30 text-[#e09f3e] border border-[#5d341b]/40">
                        {piece.footprint[0].toFixed(1)}×{piece.footprint[2].toFixed(1)}m
                      </span>
                    </div>

                    <div>
                      <div className="text-[11px] font-bold leading-tight truncate text-[#faedd4]">
                        {piece.label}
                      </div>
                      <div className="text-[9px] text-[#bca280] line-clamp-1 mt-0.5">
                        {piece.blurb}
                      </div>
                    </div>

                    {snapshot.economyMode === 'gatherResources' && piece.costs.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1.5 pt-1 border-t border-black/20">
                        {piece.costs.map((c) => {
                          const hasEnough = (qtyByItem[c.itemId] ?? 0) >= c.qty;
                          return (
                            <span
                              key={c.itemId}
                              className={`text-[8.5px] px-1 py-0.2 rounded font-medium ${
                                hasEnough
                                  ? 'bg-[#2b3a1a] text-[#b8df90]'
                                  : 'bg-[#3a1a1a] text-[#f28b82]'
                              }`}
                            >
                              {c.qty} {RESOURCE_DISPLAY_NAMES[c.itemId] ?? c.itemId}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Architectural Element Sizing, Depth & ±45° Flip Controls */}
          {(snapshot.selectedCategory === 'elements' || snapshot.selectedElementId !== null) && (
            <div className="space-y-2 pt-2 border-t border-[#683f1d]/60">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] uppercase font-bold tracking-wider text-[#f6c166]">
                  {snapshot.selectedElementId
                    ? `Fit Selected: ${snapshot.selectedElementLabel}`
                    : `Element Fit: ${selectedDef?.shortLabel ?? 'Beam'}`}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={onFlipElement}
                    className={`flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold border whitespace-nowrap transition-colors ${
                      (snapshot.selectedElementParams?.flipElement ?? snapshot.previewElementParams.flipElement)
                        ? 'bg-[#e09f3e] text-[#1a0f07] border-[#f6c166]'
                        : 'bg-[#2a170c] text-[#faedd4] border-[#7d4e25] hover:bg-[#3d2212]'
                    }`}
                    title="Flip diagonal ±45° or mirror element orientation"
                  >
                    <FlipHorizontal2 className="w-3 h-3" />
                    <span>Flip ±45°</span>
                  </button>
                  {snapshot.selectedElementId && (
                    <button
                      type="button"
                      onClick={onAutoFitElement}
                      className="flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-[#9ec478] text-[#12200a] hover:bg-[#b4dc8e] whitespace-nowrap transition-colors"
                      title="Automatically stretch & snap element flush to the wall bay behind it"
                    >
                      <Wand2 className="w-3 h-3" />
                      <span>Auto-Fit</span>
                    </button>
                  )}
                </div>
              </div>

              {(() => {
                const ep = snapshot.selectedElementParams;
                const defW = selectedDef?.footprint[0] ?? 2.0;
                const defH = selectedDef?.footprint[1] ?? 1.8;
                const wVal = ep?.width ?? defW;
                const hVal = ep?.height ?? defH;
                const thickVal = ep?.beamThickness ?? snapshot.previewElementParams.beamThickness;
                const depthVal = ep?.depthOffset ?? snapshot.previewElementParams.depthOffset;
                return (
                  <div className="space-y-1.5 rounded-xl bg-[#1e1007]/90 border border-[#5d341b]/70 p-2">
                    <div>
                      <div className="flex justify-between text-[10px] text-[#e8cfa0]">
                        <span>Width / Length</span>
                        <span className="font-mono tabular-nums text-[#f6c166]">{wVal.toFixed(2)}m</span>
                      </div>
                      <input
                        type="range"
                        min={0.3}
                        max={5.5}
                        step={0.05}
                        value={wVal}
                        onChange={(e) => onUpdateElementParams?.({ width: Number(e.target.value) })}
                        className="w-full accent-[#e09f3e] h-1.5 cursor-pointer"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] text-[#e8cfa0]">
                        <span>Height</span>
                        <span className="font-mono tabular-nums text-[#f6c166]">{hVal.toFixed(2)}m</span>
                      </div>
                      <input
                        type="range"
                        min={0.12}
                        max={4.2}
                        step={0.05}
                        value={hVal}
                        onChange={(e) => onUpdateElementParams?.({ height: Number(e.target.value) })}
                        className="w-full accent-[#e09f3e] h-1.5 cursor-pointer"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <div className="flex justify-between text-[9.5px] text-[#cfb692]">
                          <span>Beam Size</span>
                          <span className="font-mono tabular-nums text-[#faedd4]">{thickVal.toFixed(2)}m</span>
                        </div>
                        <input
                          type="range"
                          min={0.08}
                          max={0.36}
                          step={0.01}
                          value={thickVal}
                          onChange={(e) => onUpdateElementParams?.({ beamThickness: Number(e.target.value) })}
                          className="w-full accent-[#e09f3e] h-1.5 cursor-pointer"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-[9.5px] text-[#cfb692]">
                          <span>Wall Depth</span>
                          <span className="font-mono tabular-nums text-[#faedd4]">
                            {depthVal >= 0 ? `+${depthVal.toFixed(2)}` : depthVal.toFixed(2)}m
                          </span>
                        </div>
                        <input
                          type="range"
                          min={-0.18}
                          max={0.24}
                          step={0.01}
                          value={depthVal}
                          onChange={(e) => onUpdateElementParams?.({ depthOffset: Number(e.target.value) })}
                          className="w-full accent-[#e09f3e] h-1.5 cursor-pointer"
                        />
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {/* Freestyle 3D Wall & Surface Brushes (Moss, Ivy, Weeds, Cracks, Chipped Wall, Chipped Paint) */}
          <div className="space-y-2.5 pt-2 border-t border-[#683f1d]/60">
            <div className="flex items-center justify-between gap-1">
              <div className="flex items-center gap-1.5">
                <Sprout className="w-3.5 h-3.5 text-[#9ec478]" />
                <span className="text-[10px] uppercase font-bold tracking-wider text-[#f0dfc8]">
                  3D Surface Brushes
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={onUndo}
                  disabled={!snapshot.canUndo}
                  className={`inline-flex items-center gap-1 text-[9.5px] px-1.5 py-0.5 rounded border whitespace-nowrap transition-colors ${
                    snapshot.canUndo
                      ? 'bg-[#2b170c] hover:bg-[#432614] text-[#faedd4] border-[#82542a]'
                      : 'bg-[#1e1007]/60 text-[#7d6952] border-[#3d2212] cursor-not-allowed'
                  }`}
                  title="Undo last paint, brush, or build action (Ctrl+Z)"
                >
                  <Undo2 className="w-2.5 h-2.5" />
                  <span>Undo</span>
                </button>
                {snapshot.surfaceDetailCount > 0 && (
                  <button
                    type="button"
                    onClick={onClearSurfaceDetails}
                    className="text-[9.5px] px-1.5 py-0.5 rounded bg-[#2b170c] hover:bg-rose-900/60 text-[#cfb692] hover:text-rose-200 border border-[#5d341b] whitespace-nowrap transition-colors"
                    title="Remove all painted wall & path 3D details"
                  >
                    Clear ({snapshot.surfaceDetailCount})
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {SURFACE_DETAIL_BRUSHES.filter((b) => b.group === 'wall').map((brush) => {
                const isOn = snapshot.activeSurfaceBrush === brush.id;
                return (
                  <button
                    key={brush.id}
                    type="button"
                    onClick={() => onSetSurfaceBrush?.(isOn ? null : brush.id)}
                    title={brush.blurb}
                    className={`px-1.5 py-1.5 rounded-lg border text-center flex flex-col items-center justify-center gap-1 transition-all ${
                      isOn
                        ? 'border-[#9ec478] bg-[#2a3b18] text-[#faedd4] shadow-sm ring-1 ring-[#9ec478]/60'
                        : 'border-[#5d341b]/70 bg-[#261409]/90 text-[#d8c3a5] hover:border-[#82542a] hover:bg-[#361c0d]'
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-white/30"
                      style={{
                        backgroundColor: brush.accent,
                        boxShadow:
                          brush.id === 'paintChip' ? 'inset 0 0 0 1.5px #8e908d' : undefined,
                      }}
                    />
                    <span className="text-[9.5px] font-bold leading-tight whitespace-nowrap">
                      {brush.label}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Dedicated Path & Ground Elements Section (Grass Clumps, Pebbles, Cobblestone, Puddle) */}
            <div className="space-y-1.5 pt-2 border-t border-[#683f1d]/45">
              <div className="flex items-center justify-between gap-1">
                <div className="flex items-center gap-1.5">
                  <Footprints className="w-3.5 h-3.5 text-[#e09f3e]" />
                  <span className="text-[10px] uppercase font-bold tracking-wider text-[#f0dfc8]">
                    Path
                  </span>
                </div>
                <span className="text-[9px] text-[#bca280]">Ground & Road Brushes</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {SURFACE_DETAIL_BRUSHES.filter((b) => b.group === 'path').map((brush) => {
                  const isOn = snapshot.activeSurfaceBrush === brush.id;
                  return (
                    <button
                      key={brush.id}
                      type="button"
                      onClick={() => onSetSurfaceBrush?.(isOn ? null : brush.id)}
                      title={brush.blurb}
                      className={`px-2 py-1.5 rounded-lg border text-left flex items-center gap-2 transition-all ${
                        isOn
                          ? 'border-[#e09f3e] bg-[#3b2912] text-[#faedd4] shadow-sm ring-1 ring-[#f6c166]/60'
                          : 'border-[#5d341b]/70 bg-[#261409]/90 text-[#d8c3a5] hover:border-[#82542a] hover:bg-[#361c0d]'
                      }`}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-white/30 shrink-0"
                        style={{ backgroundColor: brush.accent }}
                      />
                      <span className="text-[10px] font-bold leading-tight truncate">
                        {brush.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Detail Eraser (erases both Wall & Path painted 3D strokes) */}
            {SURFACE_DETAIL_BRUSHES.filter((b) => b.group === 'utility').map((brush) => {
              const isOn = snapshot.activeSurfaceBrush === brush.id;
              return (
                <button
                  key={brush.id}
                  type="button"
                  onClick={() => onSetSurfaceBrush?.(isOn ? null : brush.id)}
                  title={brush.blurb}
                  className={`w-full px-2.5 py-1.5 rounded-lg border flex items-center justify-center gap-1.5 text-[10px] font-bold transition-all ${
                    isOn
                      ? 'border-rose-400 bg-rose-950/75 text-rose-100 shadow-sm ring-1 ring-rose-400/50'
                      : 'border-[#5d341b]/70 bg-[#261409]/90 text-[#d8c3a5] hover:border-rose-400/60 hover:bg-[#381a14]'
                  }`}
                >
                  <Eraser className="w-3 h-3 text-[#E06B58]" />
                  <span>{brush.label} (Wall &amp; Path)</span>
                </button>
              );
            })}

            {snapshot.activeSurfaceBrush && (
              <div className="rounded-xl bg-[#1a2211]/85 border border-[#61823b]/70 p-2 space-y-1.5">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <div className="flex justify-between text-[9.5px] text-[#d5e5be]">
                      <span>Brush Size</span>
                      <span className="font-mono tabular-nums">{snapshot.surfaceBrushSize.toFixed(2)}m</span>
                    </div>
                    <input
                      type="range"
                      min={0.18}
                      max={1.6}
                      step={0.04}
                      value={snapshot.surfaceBrushSize}
                      onChange={(e) => onSetSurfaceBrushSettings?.({ size: Number(e.target.value) })}
                      className="w-full accent-[#9ec478] h-1.5 cursor-pointer"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[9.5px] text-[#d5e5be]">
                      <span>Density</span>
                      <span className="font-mono tabular-nums">{Math.round(snapshot.surfaceBrushDensity * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.25}
                      max={1.5}
                      step={0.05}
                      value={snapshot.surfaceBrushDensity}
                      onChange={(e) => onSetSurfaceBrushSettings?.({ density: Number(e.target.value) })}
                      className="w-full accent-[#9ec478] h-1.5 cursor-pointer"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-1.5 pt-0.5">
                  {snapshot.activeSurfaceBrush === 'weeds' ? (
                    <button
                      type="button"
                      onClick={() =>
                        onSetSurfaceBrushSettings?.({ creviceLock: !snapshot.surfaceBrushCreviceLock })
                      }
                      className={`flex-1 px-2 py-1 rounded text-[10px] font-bold border whitespace-nowrap transition-colors ${
                        snapshot.surfaceBrushCreviceLock
                          ? 'bg-[#364d1d] border-[#9ec478] text-[#e5f5d0]'
                          : 'bg-[#1e1007] border-[#5d341b] text-[#cfb692]'
                      }`}
                      title="Restrict ground & stone weeds to actual cobblestone cracks and mortar joints"
                    >
                      Crevice-Lock: {snapshot.surfaceBrushCreviceLock ? 'ON' : 'OFF'}
                    </button>
                  ) : (
                    <span className="text-[10px] text-[#b4dc8e] truncate">
                      {snapshot.activeSurfaceBrush === 'puddle'
                        ? 'Click ground to stamp a fresh random puddle'
                        : snapshot.activeSurfaceBrush === 'cobblestone'
                        ? 'Drag ground — complete non-overlapping stones'
                        : 'Drag surface to paint · Drag sky to orbit'}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => onSetSurfaceBrush?.(null)}
                    className="px-2.5 py-1 rounded text-[10px] font-bold bg-[#9ec478] text-[#12200a] hover:bg-[#b4dc8e] whitespace-nowrap shrink-0"
                  >
                    Done
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Style Pack Selector Strip */}
          <div className="pt-2 border-t border-[#683f1d]/50">
            <div className="text-[10px] uppercase font-bold text-[#bca280] mb-1 tracking-wider">
              Woodland Style Theme
            </div>
            <div className="grid grid-cols-3 gap-1">
              {BUILDING_STYLE_PACKS.map((pack) => {
                const isSel = snapshot.stylePackId === pack.id;
                return (
                  <button
                    key={pack.id}
                    type="button"
                    onClick={() => onSelectStylePack(pack.id)}
                    title={pack.blurb}
                    className={`px-1.5 py-1 rounded-md text-[10px] font-semibold flex items-center justify-center gap-1 border truncate transition-all ${
                      isSel
                        ? 'bg-[#5c341b] border-[#f6c166] text-[#faedd4] shadow-sm'
                        : 'bg-[#2b170c] border-[#552f16] text-[#bca280] hover:text-[#faedd4]'
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: pack.accentSwatch }}
                    />
                    <span className="truncate">{pack.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Left Collapsed Re-open Tab */}
      {leftCollapsed && (
        <button
          type="button"
          onClick={() => setLeftCollapsed(false)}
          className="fixed top-1/2 -translate-y-1/2 left-0 z-50 pointer-events-auto px-3 py-2.5 rounded-r-xl bg-[#2e1a0e]/95 border-y-2 border-r-2 border-[#f6c166]/80 text-[#faedd4] shadow-2xl flex items-center gap-1.5 hover:bg-[#432614] hover:border-[#f6c166] transition-all backdrop-blur-md"
          title="Bring back Craft Library panel"
        >
          <Layers className="w-4 h-4 text-[#e09f3e]" />
          <span className="text-xs font-bold uppercase tracking-wider">Library</span>
          <ChevronRight className="w-3.5 h-3.5 text-[#f6c166]" />
        </button>
      )}

      {/* Top-Center Interactive Selection, Paint & Full-View Strip */}
      <div className="fixed top-[60px] left-1/2 -translate-x-1/2 z-[45] pointer-events-auto flex flex-nowrap items-center justify-center gap-1.5 px-3 py-1.5 rounded-full bg-[#1e1007]/95 border border-[#f6c166]/70 shadow-[0_6px_24px_rgba(0,0,0,0.65)] max-w-[94vw] whitespace-nowrap">
        {onOpenCategoryLauncher && (
          <button
            type="button"
            onClick={onOpenCategoryLauncher}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#3a2010] border border-[#a26835] text-[11px] font-bold text-[#faedd4] hover:bg-[#533017] hover:border-[#f6c166] transition-colors shrink-0 cursor-pointer"
            title="Switch world builder category (B)"
          >
            <Grid2x2 className="w-3.5 h-3.5 text-[#f6c166]" />
            <span>Buildings</span>
          </button>
        )}
        <span className="flex items-center gap-1.5 text-xs font-bold text-[#faedd4] pl-1 min-w-0">
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{
              backgroundColor: snapshot.activeSurfaceBrush
                ? '#9ec478'
                : snapshot.paintMode
                ? '#e09f3e'
                : snapshot.selectedPaintId
                ? '#f6c166'
                : snapshot.navigateMode
                ? '#9ec478'
                : '#cfb692',
            }}
          />
          <span className="truncate max-w-[36vw] sm:max-w-[260px]">
            {snapshot.activeSurfaceBrush
              ? `${SURFACE_DETAIL_BRUSHES.find((b) => b.id === snapshot.activeSurfaceBrush)?.label ?? 'Detail'} Brush Active`
              : snapshot.selectedPaintId && snapshot.selectedPaintLabel
              ? `${snapshot.selectedClusterName ? `${snapshot.selectedClusterName} · ` : ''}${snapshot.selectedPaintLabel} selected`
              : snapshot.selectedClusterName
              ? `${snapshot.selectedClusterName} selected`
              : 'No target selected'}
          </span>
        </span>
        <button
          type="button"
          onClick={onToggleNavigate}
          className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all shrink-0 ${
            snapshot.navigateMode && !snapshot.paintMode
              ? 'bg-[#9ec478] text-[#12200a] border-[#b4dc8e] shadow-sm'
              : 'bg-[#2b170c] text-[#faedd4] border-[#7d4e25] hover:bg-[#3d2212]'
          }`}
          title="Select Mode [N]: Click any visible exterior wall, roof, or object"
        >
          Select [N]
        </button>
        <button
          type="button"
          onClick={onTogglePaintMode}
          className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all shrink-0 ${
            snapshot.paintMode
              ? 'bg-[#e09f3e] text-[#190f07] border-[#f6c166] shadow-[0_0_12px_rgba(224,159,62,0.55)]'
              : 'bg-[#2b170c] text-[#faedd4] border-[#7d4e25] hover:bg-[#3d2212]'
          }`}
          title="Paint Mode [P]: Fluidly paint clicked pieces (click again when finished to deselect)"
        >
          <Paintbrush className="w-3 h-3" />
          <span>{snapshot.paintMode ? 'Paint ON (Done)' : 'Paint [P]'}</span>
        </button>
        <button
          type="button"
          onClick={onUndo}
          disabled={!snapshot.canUndo}
          className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all shrink-0 ${
            snapshot.canUndo
              ? 'bg-[#2b170c] text-[#faedd4] border-[#c28448] hover:bg-[#432614] hover:border-[#f6c166]'
              : 'bg-[#1a0e06] text-[#7c6852] border-[#422512] cursor-not-allowed'
          }`}
          title="Undo last build, paint, or ivy/moss brush stroke (Ctrl+Z)"
        >
          <Undo2 className="w-3 h-3" />
          <span>Undo</span>
        </button>
        <button
          type="button"
          onClick={() => {
            const collapseAll = !(leftCollapsed && rightCollapsed);
            setLeftCollapsed(collapseAll);
            setRightCollapsed(collapseAll);
          }}
          className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#2b170c] hover:bg-[#3d2212] text-[#f6c166] border border-[#7d4e25] transition-colors shrink-0"
          title="Retract or restore side panels for a larger workspace"
        >
          {leftCollapsed && rightCollapsed ? 'Show Panels' : 'Full Screen'}
        </button>
      </div>

      {/* ========================================================================= */}
      {/* RIGHT PANEL: Surface Painting (Top) + Build Tools (Bottom)               */}
      {/* ========================================================================= */}
      <div
        className={`fixed top-[108px] bottom-12 right-3 w-80 sm:w-96 max-w-[calc(50vw-16px)] pointer-events-auto transition-transform duration-300 ease-out z-40 flex flex-col rounded-2xl border-2 border-[#82542a] shadow-[0_16px_50px_rgba(0,0,0,0.85)] ring-1 ring-[#c28448]/40 backdrop-blur-md overflow-hidden ${
          rightCollapsed ? 'translate-x-[calc(100%+16px)]' : 'translate-x-0'
        }`}
        style={{
          background: 'radial-gradient(ellipse at top right, rgba(78, 48, 26, 0.45), transparent 70%), linear-gradient(180deg, rgba(38, 22, 12, 0.98) 0%, rgba(22, 12, 6, 0.98) 100%)',
          color: '#F4EDE0',
        }}
      >
        {/* Right Wood Header */}
        <div
          className="px-3.5 py-2.5 flex items-center justify-between border-b border-[#82542a]/80"
          style={{ background: 'linear-gradient(90deg, #442614 0%, #5d341b 50%, #442614 100%)' }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-6 h-6 rounded-md bg-[#2b160b] border border-[#a26835]/60 flex items-center justify-center text-[#e8cfa0] shrink-0">
              <Paintbrush className="w-3.5 h-3.5 text-[#e09f3e]" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold tracking-wider text-[#faedd4] uppercase truncate">Craft & Build Studio</div>
              <div className="text-[10px] text-[#cfb692] truncate">Surface painting, relief & transforms</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setRightCollapsed(true)}
            className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[#2b160b] border border-[#82542a] text-[10px] font-bold text-[#f6c166] hover:bg-[#432614] hover:border-[#f6c166] transition-colors shrink-0"
            title="Retract Craft Studio panel for a larger view"
          >
            <span>Retract</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Scrollable Content (Divided into Top Half: Surface & Weathering, Bottom Half: Build Tools) */}
        <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-4 scrollbar-thin scrollbar-thumb-[#82542a]/50">
          {/* ========================================================================= */}
          {/* TOP HALF: SURFACE FINISH, NOISE OVERLAYS, EMBOSS & MOVEABLE GRUNGE        */}
          {/* ========================================================================= */}
          <div className="rounded-xl border border-[#7d4e25] bg-[#27150a]/90 p-3 space-y-3 shadow-inner">
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <Paintbrush className="w-4 h-4 text-[#e09f3e] shrink-0" />
                <span className="text-xs font-bold uppercase tracking-wider text-[#faedd4] truncate">
                  Surface Finish & Distress
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={onToggleNavigate}
                  className={`px-2 py-1 rounded-lg text-[10px] font-bold transition-all border ${
                    snapshot.navigateMode
                      ? 'bg-[#9ec478] text-[#12200a] border-[#b4dc8e] shadow-sm'
                      : 'bg-[#3b2010] text-[#cfb692] border-[#7d4e25] hover:bg-[#522d17] hover:text-[#faedd4]'
                  }`}
                  title="Select any visible building wall or roof by clicking or tapping [N]"
                >
                  Select [N]
                </button>
                <button
                  type="button"
                  onClick={onTogglePaintMode}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-all border whitespace-nowrap ${
                    snapshot.paintMode
                      ? 'bg-[#e09f3e] text-[#190f07] border-[#f6c166] shadow-[0_0_12px_rgba(224,159,62,0.6)]'
                      : 'bg-[#3b2010] text-[#f4ede0] border-[#7d4e25] hover:bg-[#522d17]'
                  }`}
                  title="Paint Mode [P] — click any piece to paint fluidly; click again when done to deselect"
                >
                  <span>Paint [P]</span>
                  <span className="text-[10px] uppercase">{snapshot.paintMode ? 'ON' : 'OFF'}</span>
                </button>
              </div>
            </div>

            {/* Active Building & Piece Inspector Card */}
            <div className="rounded-xl bg-[#1c0e06] border border-[#7d4e25] p-2.5 space-y-2.5 shadow-inner">
              {/* Building Header & Switcher */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-bold text-[#f6c166]">
                  <div className="flex items-center gap-1.5 truncate">
                    <Home className="w-3.5 h-3.5 text-[#e09f3e] shrink-0" />
                    <span className="truncate">{snapshot.selectedClusterName ?? 'No target selected'}</span>
                  </div>
                  {snapshot.selectedClusterPieceCount > 0 && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#3b2010] text-[#faedd4] border border-[#5d341b] shrink-0 font-mono">
                      {snapshot.selectedClusterPieceCount} parts
                    </span>
                  )}
                </div>

                {/* Building Switcher dropdown */}
                <div className="flex items-center gap-1.5">
                  <select
                    value={snapshot.selectedClusterId ?? ''}
                    onChange={(e) => onSelectCluster?.(e.target.value)}
                    className="flex-1 px-2 py-1.5 rounded-lg text-xs font-semibold bg-[#27150a] border border-[#683f1d] text-[#faedd4] focus:outline-none cursor-pointer truncate"
                  >
                    <option value="" disabled>Switch Building...</option>
                    {(snapshot.availableClusters?.length ? snapshot.availableClusters : clusters).map((cl) => {
                      const count = 'pieceCount' in cl ? cl.pieceCount : cl.pieceIds.length;
                      return (
                        <option key={cl.id} value={cl.id} className="bg-[#1f1007]">
                          {cl.name} ({count} parts)
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>

              {/* Selected Piece Info & Piece Navigation */}
              <div className="pt-1.5 border-t border-[#5d341b]/50 space-y-1.5">
                <div className="flex items-center justify-between text-[10px] font-semibold text-[#cfb692]">
                  <span>Targeted Piece:</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onCyclePieceInCluster?.(-1)}
                      className="px-2 py-0.5 rounded bg-[#27150a] hover:bg-[#3d1f0d] border border-[#5d341b] text-[#faedd4] text-[9px] font-bold transition-colors"
                      title="Select previous piece in this building"
                    >
                      ◀ Prev
                    </button>
                    <button
                      type="button"
                      onClick={() => onCyclePieceInCluster?.(1)}
                      className="px-2 py-0.5 rounded bg-[#27150a] hover:bg-[#3d1f0d] border border-[#5d341b] text-[#faedd4] text-[9px] font-bold transition-colors"
                      title="Select next piece in this building"
                    >
                      Next ▶
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[#241208] border border-[#5d341b]">
                  <span className="text-xs font-bold text-[#faedd4] truncate">
                    {snapshot.selectedPaintLabel ?? 'None selected'}
                  </span>
                  {snapshot.selectedPieceMaterial && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#150a04] border border-[#482811] text-[#e09f3e] font-mono shrink-0 ml-1">
                      {snapshot.selectedPieceMaterial}
                    </span>
                  )}
                </div>
              </div>

              {/* Active Brush Material & Action Buttons */}
              <div className="flex items-center justify-between px-2.5 py-1 rounded-lg bg-[#241208]/80 border border-[#5d341b]/60 text-[10px]">
                <span className="text-[#cfb692] font-semibold">Brush Material:</span>
                <div className="flex items-center gap-1.5">
                  <span
                    className="w-3 h-3 rounded-sm border border-white/40 shrink-0"
                    style={{ backgroundColor: activeMaterialSwatch?.swatch ?? '#8B5A34' }}
                  />
                  <span className="font-bold text-[#faedd4]">
                    {activeMaterialSwatch?.label ?? snapshot.selectedMaterial}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={onPaintSelectedPiece}
                  className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-bold bg-[#e09f3e] hover:bg-[#f6c166] text-[#190f07] transition-all border border-[#f6c166] shadow-[0_0_12px_rgba(224,159,62,0.4)]"
                  title={`Paint selected piece with ${activeMaterialSwatch?.label ?? snapshot.selectedMaterial}`}
                >
                  <Paintbrush className="w-3.5 h-3.5" />
                  <span>Paint Selected</span>
                </button>
                <button
                  type="button"
                  onClick={onApplySurfaceToCluster}
                  className="flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl text-xs font-bold bg-[#82542a] hover:bg-[#9a6433] text-[#faedd4] transition-colors border border-[#a46d37] shadow-sm"
                  title="Apply current material and surface finish to all walls & roofs of this building"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#f6c166]" />
                  <span>Entire Building</span>
                </button>
              </div>
            </div>

            {/* 1. Procedural Noise Overlay */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#faedd4]">
                <span>Noise Texture Overlay</span>
                <span className="text-[10px] text-[#e09f3e]">
                  {Math.round((st.noiseAmount ?? 0.35) * 100)}%
                </span>
              </div>
              <select
                value={st.noiseType ?? 'fineStucco'}
                onChange={(e) =>
                  onUpdateSurfaceTreatment?.({
                    noiseType: e.target.value as SurfaceNoiseType,
                  })
                }
                className="w-full px-2 py-1 rounded text-xs font-semibold bg-[#1e1007] border border-[#683f1d] text-[#faedd4] focus:outline-none cursor-pointer"
              >
                {SURFACE_NOISE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id} className="bg-[#1f1007]">
                    {opt.label} — {opt.blurb}
                  </option>
                ))}
              </select>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={st.noiseAmount ?? 0.35}
                onChange={(e) =>
                  onUpdateSurfaceTreatment?.({
                    noiseAmount: Number(e.target.value),
                  })
                }
                className="w-full accent-[#e09f3e]"
              />
            </div>

            {/* 2. Relief: Bump & Normal Depth + Crevice Emboss */}
            <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[#5d341b]/50">
              <div className="space-y-1">
                <div className="flex justify-between text-[10px] font-semibold text-[#faedd4]">
                  <span>Bump / Normal</span>
                  <span className="text-[#e09f3e]">{(st.bumpDepth ?? 1.0).toFixed(1)}x</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={2.5}
                  step={0.1}
                  value={st.bumpDepth ?? 1.0}
                  onChange={(e) =>
                    onUpdateSurfaceTreatment?.({
                      bumpDepth: Number(e.target.value),
                    })
                  }
                  className="w-full accent-[#e09f3e]"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[10px] font-semibold text-[#faedd4]">
                  <span>Crevice Emboss</span>
                  <span className="text-[#e09f3e]">{Math.round((st.creviceEmboss ?? 0.5) * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={st.creviceEmboss ?? 0.5}
                  onChange={(e) =>
                    onUpdateSurfaceTreatment?.({
                      creviceEmboss: Number(e.target.value),
                    })
                  }
                  className="w-full accent-[#e09f3e]"
                />
              </div>
            </div>

            {/* 3. Aging & Weathering: Degradation & Moss */}
            <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[#5d341b]/50">
              <div className="space-y-1">
                <div className="flex justify-between text-[10px] font-semibold text-[#faedd4]">
                  <span>Degradation</span>
                  <span className="text-[#e09f3e]">{Math.round((st.degradation ?? 0.2) * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={st.degradation ?? 0.2}
                  onChange={(e) =>
                    onUpdateSurfaceTreatment?.({
                      degradation: Number(e.target.value),
                    })
                  }
                  className="w-full accent-[#e09f3e]"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[10px] font-semibold text-[#faedd4]">
                  <span>Moss & Lichen</span>
                  <span className="text-[#9ec478]">{Math.round((st.mossAmount ?? 0.15) * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={st.mossAmount ?? 0.15}
                  onChange={(e) =>
                    onUpdateSurfaceTreatment?.({
                      mossAmount: Number(e.target.value),
                    })
                  }
                  className="w-full accent-[#9ec478]"
                />
              </div>
            </div>

            {/* 4. Moveable Non-Repeating Grunge & Distress */}
            <div className="space-y-1.5 pt-1 border-t border-[#5d341b]/50">
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#faedd4]">
                <span>Macro Grunge Distress</span>
                <span className="text-[10px] text-[#e09f3e]">
                  {Math.round((st.grungeAmount ?? 0.4) * 100)}%
                </span>
              </div>
              <select
                value={st.grungeType ?? 'none'}
                onChange={(e) =>
                  onUpdateSurfaceTreatment?.({
                    grungeType: e.target.value as SurfaceGrungeType,
                  })
                }
                className="w-full px-2 py-1 rounded text-xs font-semibold bg-[#1e1007] border border-[#683f1d] text-[#faedd4] focus:outline-none cursor-pointer"
              >
                {SURFACE_GRUNGE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id} className="bg-[#1f1007]">
                    {opt.label} — {opt.blurb}
                  </option>
                ))}
              </select>

              {st.grungeType !== 'none' && (
                <div className="space-y-2 pt-1 px-2 py-1.5 rounded-lg bg-[#1a0e06] border border-[#5d341b]/40">
                  <div className="space-y-1">
                    <div className="flex justify-between text-[9px] font-semibold text-[#cfb692]">
                      <span>Distress Amount</span>
                      <span className="text-[#e09f3e]">{Math.round((st.grungeAmount ?? 0.4) * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={st.grungeAmount ?? 0.4}
                      onChange={(e) =>
                        onUpdateSurfaceTreatment?.({
                          grungeAmount: Number(e.target.value),
                        })
                      }
                      className="w-full accent-[#e09f3e]"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <div className="flex justify-between text-[9px] font-semibold text-[#cfb692]">
                        <span>Position X</span>
                        <span className="text-[#e09f3e]">{(st.grungeOffsetX ?? 0).toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min={-1}
                        max={1}
                        step={0.05}
                        value={st.grungeOffsetX ?? 0}
                        onChange={(e) =>
                          onUpdateSurfaceTreatment?.({
                            grungeOffsetX: Number(e.target.value),
                          })
                        }
                        className="w-full accent-[#e09f3e]"
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[9px] font-semibold text-[#cfb692]">
                        <span>Position Y</span>
                        <span className="text-[#e09f3e]">{(st.grungeOffsetY ?? 0).toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min={-1}
                        max={1}
                        step={0.05}
                        value={st.grungeOffsetY ?? 0}
                        onChange={(e) =>
                          onUpdateSurfaceTreatment?.({
                            grungeOffsetY: Number(e.target.value),
                          })
                        }
                        className="w-full accent-[#e09f3e]"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-[9px] font-semibold text-[#cfb692]">
                      <span>Distress Scale</span>
                      <span className="text-[#e09f3e]">{(st.grungeScale ?? 1.0).toFixed(1)}x</span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={2.5}
                      step={0.1}
                      value={st.grungeScale ?? 1.0}
                      onChange={(e) =>
                        onUpdateSurfaceTreatment?.({
                          grungeScale: Number(e.target.value),
                        })
                      }
                      className="w-full accent-[#e09f3e]"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Quick Finish Actions */}
            <div className="flex items-center gap-1.5 pt-1">
              <button
                type="button"
                onClick={onResetSurfaceTreatment}
                className="w-full py-1.5 rounded-lg text-xs font-semibold bg-[#1e1007] hover:bg-[#341b0b] text-[#bca280] border border-[#5d341b]/50 transition-colors"
                title="Restore default clean finish"
              >
                Reset Finish to Clean Defaults
              </button>
            </div>
          </div>

          {/* ========================================================================= */}
          {/* BOTTOM HALF: BUILD & TRANSFORM TOOLS (Move, Resize, Scale, Rotate, etc.) */}
          {/* ========================================================================= */}
          <div className="rounded-xl border border-[#7d4e25] bg-[#27150a]/90 p-3 space-y-3 shadow-inner">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Hammer className="w-4 h-4 text-[#e09f3e]" />
                <span className="text-xs font-bold uppercase tracking-wider text-[#faedd4]">
                  Build & Transform Tools
                </span>
              </div>
              <button
                type="button"
                onClick={onUndo}
                disabled={!snapshot.canUndo}
                className="flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-[#1e1007] border border-[#683f1d] text-[#faedd4] hover:bg-[#351b0c] disabled:opacity-30 transition-colors"
                title="Undo last placement or edit (Ctrl+Z)"
              >
                <Undo2 className="w-3 h-3" />
                <span>Undo</span>
              </button>
            </div>

            {/* Primary Transform Tools Grid */}
            <div className="grid grid-cols-2 gap-2">
              {/* Move Gizmo Toggle */}
              <button
                type="button"
                onClick={onToggleMoveMode}
                className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-bold border transition-all ${
                  snapshot.moveMode || snapshot.selectedMoveId
                    ? 'bg-[#facc15] text-[#1f1605] border-[#fef08a] shadow-[0_0_14px_rgba(250,204,21,0.55)]'
                    : 'bg-[#1e1007] text-[#faedd4] border-[#683f1d] hover:bg-[#381e0f]'
                }`}
                title="Tap any placed piece to highlight yellow, then snap-move, rotate, or scale (G)"
              >
                <Move className="w-4 h-4" />
                <span>Select &amp; Move [G]</span>
              </button>

              {/* Resize / Auto-fit Roof Toggle */}
              <button
                type="button"
                onClick={onToggleResizeMode}
                className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-bold border transition-all ${
                  snapshot.resizeMode || snapshot.selectedRoofId
                    ? 'bg-[#e09f3e] text-[#190f07] border-[#f6c166] shadow-[0_0_12px_rgba(224,159,62,0.5)]'
                    : 'bg-[#1e1007] text-[#faedd4] border-[#683f1d] hover:bg-[#381e0f]'
                }`}
                title="Resize roofs, eaves, overhangs & dormers (T)"
              >
                <Maximize2 className="w-4 h-4" />
                <span>Resize [T]</span>
              </button>
            </div>

            {/* Steppers: Scale, Rotate, Story Elevation, Variant */}
            <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[#5d341b]/50">
              {/* Scale Stepper */}
              <div className="space-y-1">
                <div className="text-[10px] font-semibold text-[#bca280] flex justify-between">
                  <span>Uniform Scale</span>
                  <span className="text-[#faedd4] font-mono tabular-nums">
                    {(snapshot.selectedPieceScale ?? 1.0).toFixed(1)}x
                  </span>
                </div>
                <div className="flex items-center rounded-lg bg-[#1e1007] border border-[#683f1d] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => onScalePiece?.(-0.1)}
                    className="flex-1 py-1 text-center font-bold text-stone-300 hover:bg-white/10 hover:text-white"
                    title="Scale down by 0.1"
                  >
                    <Minus className="w-3 h-3 mx-auto" />
                  </button>
                  <span className="px-2 text-[10px] font-bold text-[#e09f3e] tabular-nums">
                    {(snapshot.selectedPieceScale ?? 1.0).toFixed(1)}x
                  </span>
                  <button
                    type="button"
                    onClick={() => onScalePiece?.(0.1)}
                    className="flex-1 py-1 text-center font-bold text-stone-300 hover:bg-white/10 hover:text-white"
                    title="Scale up by 0.1"
                  >
                    <Plus className="w-3 h-3 mx-auto" />
                  </button>
                </div>
              </div>

              {/* Rotation Stepper */}
              <div className="space-y-1">
                <div className="text-[10px] font-semibold text-[#bca280] flex justify-between">
                  <span>Rotation</span>
                  <span className="text-[#faedd4] font-mono tabular-nums">{activeRotDeg}°</span>
                </div>
                <div className="flex items-center rounded-lg bg-[#1e1007] border border-[#683f1d] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => onRotate(-1)}
                    className="flex-1 py-1 text-center font-bold text-stone-300 hover:bg-white/10 hover:text-white"
                    title="Rotate left 45° (Shift+R)"
                  >
                    <RotateCcw className="w-3 h-3 mx-auto" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRotate(1)}
                    className="flex-1 py-1 text-center font-bold text-[#e09f3e] hover:bg-white/10 hover:text-white"
                    title="Rotate right 45° (R)"
                  >
                    <RotateCw className="w-3 h-3 mx-auto" />
                  </button>
                </div>
              </div>
            </div>

            {/* Story Level & Organic Irregularity Steppers */}
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <div className="text-[10px] font-semibold text-[#bca280] flex justify-between">
                  <span>Elevation Level</span>
                  <span className="text-[#faedd4]">{snapshot.stackLevelLabel}</span>
                </div>
                <div className="flex items-center rounded-lg bg-[#1e1007] border border-[#683f1d] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => onStepElevation(-1)}
                    disabled={snapshot.elevationStep <= 0}
                    className="flex-1 py-1 text-center font-bold text-stone-300 hover:bg-white/10 hover:text-white disabled:opacity-30"
                    title="Lower level ([)"
                  >
                    <Minus className="w-3 h-3 mx-auto" />
                  </button>
                  <span className="px-1.5 text-[10px] font-bold text-[#e09f3e] truncate">
                    {snapshot.stackLevelLabel}
                  </span>
                  <button
                    type="button"
                    onClick={() => onStepElevation(1)}
                    disabled={snapshot.elevationStep >= 4}
                    className="flex-1 py-1 text-center font-bold text-stone-300 hover:bg-white/10 hover:text-white disabled:opacity-30"
                    title="Raise level (])"
                  >
                    <Plus className="w-3 h-3 mx-auto" />
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <div className="text-[10px] font-semibold text-[#bca280] flex justify-between">
                  <span>Placement Grid</span>
                  <span className="text-[#faedd4]">{snapshot.freePlace ? 'Free' : 'Magnetic'}</span>
                </div>
                <button
                  type="button"
                  onClick={onToggleFreePlace}
                  className={`w-full py-1 rounded-lg text-[10px] font-bold border transition-colors flex items-center justify-center gap-1.5 ${
                    snapshot.freePlace
                      ? 'bg-[#3b2010] text-[#f4ede0] border-[#7d4e25]'
                      : 'bg-[#2b170c] text-[#e09f3e] border-[#82542a]'
                  }`}
                  title="Toggle Snap vs Free placement (Shift)"
                >
                  {snapshot.freePlace ? <Grid2x2 className="w-3 h-3" /> : <Magnet className="w-3 h-3" />}
                  <span>{snapshot.freePlace ? 'Free Place' : 'Snap Grid'}</span>
                </button>
              </div>
            </div>

            {/* Quick Action Buttons: Copy, Paste, Remove, Vary */}
            <div className="grid grid-cols-4 gap-1.5 pt-1 border-t border-[#5d341b]/50">
              <button
                type="button"
                onClick={onCopy}
                className={`py-1.5 rounded-lg text-[10px] font-semibold border flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  snapshot.copyMode
                    ? 'bg-[#4fd1c5] text-[#0f2b28] border-[#8ff2e8]'
                    : 'bg-[#1e1007] text-[#cfb692] border-[#5d341b] hover:bg-[#341b0b]'
                }`}
                title="Copy placed piece (Ctrl+C)"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy</span>
              </button>

              <button
                type="button"
                onClick={onPaste}
                disabled={!snapshot.clipboardLabel}
                className="py-1.5 rounded-lg text-[10px] font-semibold border bg-[#1e1007] text-[#cfb692] border-[#5d341b] hover:bg-[#341b0b] disabled:opacity-30 flex flex-col items-center justify-center gap-0.5 transition-colors"
                title={snapshot.clipboardLabel ? `Paste ${snapshot.clipboardLabel} (Ctrl+V)` : 'Copy a piece first'}
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                <span>Paste</span>
              </button>

              <button
                type="button"
                onClick={onCycleVariant}
                className="py-1.5 rounded-lg text-[10px] font-semibold border bg-[#1e1007] text-[#cfb692] border-[#5d341b] hover:bg-[#341b0b] flex flex-col items-center justify-center gap-0.5 transition-colors"
                title="Vary grain & irregular wood boards (Q)"
              >
                <Shuffle className="w-3.5 h-3.5" />
                <span>Vary [Q]</span>
              </button>

              <button
                type="button"
                onClick={onToggleRemove}
                className={`py-1.5 rounded-lg text-[10px] font-semibold border flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  snapshot.removeMode
                    ? 'bg-rose-600 text-white border-rose-400 shadow-md animate-pulse'
                    : 'bg-[#1e1007] text-rose-300 border-[#5d341b] hover:bg-[#341b0b]'
                }`}
                title="Dismantle placed piece (X)"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
            </div>

            {/* Camera View Modes Strip */}
            <div className="grid grid-cols-4 gap-1.5 pt-1 border-t border-[#5d341b]/50">
              <button
                type="button"
                onClick={onToggleNavigate}
                className={`py-1 rounded text-[10px] font-semibold border transition-colors ${
                  snapshot.navigateMode
                    ? 'bg-[#9ec478] text-[#12200a] border-[#b4dc8e]'
                    : 'bg-[#1e1007] text-[#cfb692] border-[#5d341b] hover:bg-[#341b0b]'
                }`}
                title="Navigate view freely (N)"
              >
                Nav [N]
              </button>

              <button
                type="button"
                onClick={onToggleDetachedCam}
                className={`py-1 rounded text-[10px] font-semibold border transition-colors ${
                  snapshot.detachedCam
                    ? 'bg-[#e09f3e] text-[#190f07] border-[#f6c166]'
                    : 'bg-[#1e1007] text-[#cfb692] border-[#5d341b] hover:bg-[#341b0b]'
                }`}
                title="Toggle Free Detached Orbit Camera"
              >
                Free Cam
              </button>

              <button
                type="button"
                onClick={onToggleBirdEye}
                className={`py-1 rounded text-[10px] font-semibold border transition-colors ${
                  snapshot.birdEye
                    ? 'bg-[#e09f3e] text-[#190f07] border-[#f6c166]'
                    : 'bg-[#1e1007] text-[#cfb692] border-[#5d341b] hover:bg-[#341b0b]'
                }`}
                title="Toggle Overhead Bird's-Eye View (V)"
              >
                Bird&apos;s-Eye
              </button>

              <button
                type="button"
                onClick={onFocusStructure}
                className="py-1 rounded text-[10px] font-semibold border bg-[#1e1007] text-[#cfb692] border-[#5d341b] hover:bg-[#341b0b] transition-colors"
                title="Focus camera on cottage (F)"
              >
                Focus [F]
              </button>
            </div>

            {/* Roof Auto-Fit button if resizable roof selected */}
            {(snapshot.resizeMode || snapshot.selectedRoofId) && (
              <div className="pt-1 border-t border-[#5d341b]/50 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onAutoFitRoof}
                  className="flex-1 py-1.5 rounded-lg text-xs font-bold bg-[#e09f3e] hover:bg-[#ebb054] text-[#1a0f07] shadow-sm transition-colors flex items-center justify-center gap-1.5"
                  title="Automatically snap roof pitch & overhangs to fit walls"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  <span>Auto-Fit Roof to Walls</span>
                </button>
                <button
                  type="button"
                  onClick={onDoneResizeRoof}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[#1e1007] hover:bg-[#341b0b] text-[#cfb692] border border-[#5d341b]"
                >
                  Done
                </button>
              </div>
            )}

            {/* Select & Transform Inspector (Yellow Highlight + Fixed Snap Increments + Rotate + Scale) */}
            {(snapshot.moveMode || snapshot.selectedMoveId) && (
              <div className="p-2 rounded-xl border border-[#facc15]/60 bg-[#2b1f08]/95 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#fde047]">
                    {snapshot.selectedMoveLabel ? `Selected: ${snapshot.selectedMoveLabel}` : 'Tap any object to select'}
                  </span>
                  <button
                    type="button"
                    onClick={onDoneMove}
                    className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-[#facc15] text-[#1f1605] hover:bg-[#fde047]"
                  >
                    Done
                  </button>
                </div>

                {/* Fixed Snap Increment Picker */}
                <div className="flex items-center justify-between gap-1 text-[10px]">
                  <span className="text-[#e7d49a] font-semibold">Snap Step:</span>
                  <div className="flex gap-1">
                    {[0.1, 0.25, 0.5, 1.0].map((step) => (
                      <button
                        key={step}
                        type="button"
                        onClick={() => setMoveSnapStep(step)}
                        className={`px-1.5 py-0.5 rounded font-bold border transition ${
                          moveSnapStep === step
                            ? 'bg-[#facc15] text-[#1f1605] border-[#fef08a]'
                            : 'bg-[#1c1305] text-[#e7d49a] border-[#785a1c]/60 hover:border-[#facc15]'
                        }`}
                      >
                        {step}m
                      </button>
                    ))}
                  </div>
                </div>

                {snapshot.selectedMovePos && (
                  <>
                    {/* Snap Move Controls */}
                    <div className="grid grid-cols-3 gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          onNudgeMovePos({
                            y: Number((snapshot.selectedMovePos![1] + moveSnapStep).toFixed(3)),
                          })
                        }
                        className="py-1 rounded-md text-[10px] font-bold bg-[#3c2b0a] hover:bg-[#523b0e] text-[#fef08a] border border-[#facc15]/40"
                      >
                        ▲ Up +{moveSnapStep}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onNudgeMovePos({
                            y: Number((snapshot.selectedMovePos![1] - moveSnapStep).toFixed(3)),
                          })
                        }
                        className="py-1 rounded-md text-[10px] font-bold bg-[#3c2b0a] hover:bg-[#523b0e] text-[#fef08a] border border-[#facc15]/40"
                      >
                        ▼ Down -{moveSnapStep}
                      </button>
                      {onSnapSelectedDown && (
                        <button
                          type="button"
                          onClick={onSnapSelectedDown}
                          className="py-1 rounded-md text-[10px] font-extrabold bg-[#eab308] hover:bg-[#facc15] text-[#1f1605]"
                          title="Drop selected roof/piece directly onto supporting wall below"
                        >
                          ⬇ Snap Seat
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          onNudgeMovePos({
                            x: Number((snapshot.selectedMovePos![0] - moveSnapStep).toFixed(3)),
                          })
                        }
                        className="py-1 rounded-md text-[10px] font-bold bg-[#241a07] hover:bg-[#3c2b0a] text-[#f5e7b8] border border-[#785a1c]/50"
                      >
                        ◀ -X
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onNudgeMovePos({
                            x: Number((snapshot.selectedMovePos![0] + moveSnapStep).toFixed(3)),
                          })
                        }
                        className="py-1 rounded-md text-[10px] font-bold bg-[#241a07] hover:bg-[#3c2b0a] text-[#f5e7b8] border border-[#785a1c]/50"
                      >
                        +X ▶
                      </button>
                      <div className="grid grid-cols-2 gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            onNudgeMovePos({
                              z: Number((snapshot.selectedMovePos![2] - moveSnapStep).toFixed(3)),
                            })
                          }
                          className="py-1 rounded-md text-[10px] font-bold bg-[#241a07] hover:bg-[#3c2b0a] text-[#f5e7b8] border border-[#785a1c]/50"
                        >
                          -Z
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onNudgeMovePos({
                              z: Number((snapshot.selectedMovePos![2] + moveSnapStep).toFixed(3)),
                            })
                          }
                          className="py-1 rounded-md text-[10px] font-bold bg-[#241a07] hover:bg-[#3c2b0a] text-[#f5e7b8] border border-[#785a1c]/50"
                        >
                          +Z
                        </button>
                      </div>
                    </div>

                    {/* Rotate & Scale Controls */}
                    <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-[#785a1c]/40">
                      <div className="space-y-1">
                        <div className="text-[9px] font-bold text-[#e7d49a] uppercase">
                          Rotate ({snapshot.selectedMoveRotDeg ?? 0}°)
                        </div>
                        <div className="grid grid-cols-3 gap-1">
                          {([-15, 15, 90] as const).map((deg) => (
                            <button
                              key={deg}
                              type="button"
                              onClick={() => onRotateSelectedMove?.(deg)}
                              className="py-1 rounded text-[10px] font-bold bg-[#241a07] hover:bg-[#3c2b0a] text-[#fef08a] border border-[#785a1c]/50"
                            >
                              {deg > 0 ? `+${deg}°` : `${deg}°`}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="space-y-1">
                        <div className="text-[9px] font-bold text-[#e7d49a] uppercase">
                          Scale ({(snapshot.selectedMoveScale ?? 1).toFixed(2)}×)
                        </div>
                        <div className="grid grid-cols-3 gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              onScaleSelectedMove?.((snapshot.selectedMoveScale ?? 1) - 0.1)
                            }
                            className="py-1 rounded text-[10px] font-bold bg-[#241a07] hover:bg-[#3c2b0a] text-[#fef08a] border border-[#785a1c]/50"
                          >
                            -0.1
                          </button>
                          <button
                            type="button"
                            onClick={() => onScaleSelectedMove?.(1.0)}
                            className="py-1 rounded text-[10px] font-bold bg-[#241a07] hover:bg-[#3c2b0a] text-[#e7d49a] border border-[#785a1c]/50"
                          >
                            1×
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onScaleSelectedMove?.((snapshot.selectedMoveScale ?? 1) + 0.1)
                            }
                            className="py-1 rounded text-[10px] font-bold bg-[#241a07] hover:bg-[#3c2b0a] text-[#fef08a] border border-[#785a1c]/50"
                          >
                            +0.1
                          </button>
                        </div>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Village Overview & Finish Actions */}
            <div className="pt-2 border-t border-[#683f1d]/50 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowVillagePanel(true)}
                className="flex-1 py-1.5 rounded-lg text-xs font-bold bg-[#82542a] hover:bg-[#9a6433] text-[#faedd4] flex items-center justify-center gap-1.5 shadow-sm transition-colors"
              >
                <Home className="w-3.5 h-3.5 text-[#e09f3e]" />
                <span>Village Info</span>
              </button>

              <button
                type="button"
                onClick={onCloseBuildMode}
                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-[#1e1007] hover:bg-[#341b0b] text-[#cfb692] border border-[#5d341b] transition-colors"
                title="Exit Builder Mode (Esc)"
              >
                Exit [Esc]
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Right Collapsed Re-open Tab */}
      {rightCollapsed && (
        <button
          type="button"
          onClick={() => setRightCollapsed(false)}
          className="fixed top-1/2 -translate-y-1/2 right-0 z-50 pointer-events-auto px-3 py-2.5 rounded-l-xl bg-[#2e1a0e]/95 border-y-2 border-l-2 border-[#f6c166]/80 text-[#faedd4] shadow-2xl flex items-center gap-1.5 hover:bg-[#432614] hover:border-[#f6c166] transition-all backdrop-blur-md"
          title="Bring back Craft & Build Studio panel"
        >
          <ChevronLeft className="w-3.5 h-3.5 text-[#f6c166]" />
          <Paintbrush className="w-4 h-4 text-[#e09f3e]" />
          <span className="text-xs font-bold uppercase tracking-wider">Craft Studio</span>
        </button>
      )}

      {/* ========================================================================= */}
      {/* FLOATING STATUS PILL AT BOTTOM CENTER                                     */}
      {/* ========================================================================= */}
      <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-30 pointer-events-none">
        <div className="px-4 py-1.5 rounded-full bg-[#1b1008]/92 border border-[#82542a]/70 text-xs text-[#faedd4] backdrop-blur-md shadow-2xl flex items-center gap-3">
          <span
            className="font-bold flex items-center gap-1.5"
            style={{
              color: snapshot.activeSurfaceBrush
                ? '#9ec478'
                : snapshot.paintMode
                ? '#e09f3e'
                : snapshot.moveMode
                ? '#8ff2e8'
                : snapshot.resizeMode
                ? '#f6c166'
                : snapshot.removeMode
                ? '#f28b82'
                : snapshot.navigateMode
                ? '#9ec478'
                : '#faedd4',
            }}
          >
            {snapshot.activeSurfaceBrush ? (
              <>
                {snapshot.activeSurfaceBrush === 'erase' ? (
                  <Eraser className="w-3.5 h-3.5" />
                ) : (
                  <Sprout className="w-3.5 h-3.5" />
                )}
                <span>
                  {snapshot.activeSurfaceBrush === 'erase'
                    ? 'Detail Eraser: Drag over moss, ivy, weeds, cracks or chips to remove'
                    : `${SURFACE_DETAIL_BRUSHES.find((b) => b.id === snapshot.activeSurfaceBrush)?.label ?? 'Detail'} Brush: Drag surfaces to sculpt 3D detail · Drag sky to orbit`}
                </span>
              </>
            ) : snapshot.paintMode ? (
              <>
                <Paintbrush className="w-3.5 h-3.5" />
                <span>Paint Mode: Click any piece to paint · Drag to orbit · Click Paint [P] to deselect</span>
              </>
            ) : snapshot.moveMode ? (
              <>
                <Move className="w-3.5 h-3.5" />
                <span>Move Tool: Drag arrows or use R to rotate</span>
              </>
            ) : snapshot.resizeMode ? (
              <>
                <Maximize2 className="w-3.5 h-3.5" />
                <span>Resize Tool: Drag golden handles or Auto-Fit</span>
              </>
            ) : snapshot.removeMode ? (
              <>
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Mode: Click placed piece to dismantle</span>
              </>
            ) : snapshot.navigateMode ? (
              <>
                <Navigation className="w-3.5 h-3.5" />
                <span>Select Mode: Click any wall or roof to select · Drag anywhere to orbit</span>
              </>
            ) : (
              <>
                <Hammer className="w-3.5 h-3.5 text-[#e09f3e]" />
                <span>Place Mode: Click/Space place · R rotate · P paint</span>
              </>
            )}
          </span>
          <span className="text-[10px] text-[#bca280] hidden md:inline border-l border-[#5d341b] pl-2.5">
            Shift Free/Snap · Ctrl+Z Undo · Esc Exit
          </span>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* VILLAGE OVERVIEW MODAL                                                    */}
      {/* ========================================================================= */}
      {showVillagePanel && (
        <div
          className="fixed inset-0 z-50 pointer-events-auto flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
          onClick={() => {
            setShowVillagePanel(false);
            setConfirmReset(false);
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl border-2 border-[#82542a] p-4 shadow-2xl"
            style={{
              background: 'radial-gradient(ellipse at top, rgba(78, 48, 26, 0.45), transparent 70%), linear-gradient(180deg, rgba(38, 22, 12, 0.98) 0%, rgba(22, 12, 6, 0.98) 100%)',
              color: '#F4EDE0',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 mb-3 border-b border-[#82542a]/80">
              <div className="flex items-center gap-2">
                <Home className="w-5 h-5 text-[#e09f3e]" />
                <span className="text-sm font-bold uppercase tracking-wide text-[#faedd4]">
                  Your Woodland Village
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowVillagePanel(false);
                  setConfirmReset(false);
                }}
                className="text-[#cfb692] hover:text-white p-1 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center mb-3 py-2 rounded-xl bg-black/30 border border-[#5d341b]/40">
              <div>
                <div className="text-base font-bold tabular-nums text-[#faedd4]">{snapshot.pieceCount}</div>
                <div className="text-[10px] text-[#bca280]">Pieces Placed</div>
              </div>
              <div>
                <div className="text-base font-bold tabular-nums text-[#e09f3e]">{snapshot.cottageCount}</div>
                <div className="text-[10px] text-[#bca280]">Complete Cottages</div>
              </div>
              <div>
                <div className="text-base font-bold tabular-nums text-[#9ec478]">{snapshot.villagerCount}</div>
                <div className="text-[10px] text-[#bca280]">Villagers</div>
              </div>
            </div>

            {clusters.length === 0 ? (
              <p className="text-xs text-[#cfb692] leading-relaxed mb-4">
                Place foundations, walls, an arched door, and a roof to awaken your first woodland cottage.
              </p>
            ) : (
              <div className="max-h-48 overflow-y-auto space-y-1.5 mb-4 pr-1 scrollbar-thin scrollbar-thumb-[#82542a]/50">
                {clusters.map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between text-xs px-3 py-2 rounded-lg bg-black/25 border border-[#5d341b]/40"
                  >
                    <div>
                      <div className="font-bold text-[#faedd4]">{c.name}</div>
                      <div className="text-[10px] text-[#bca280]">
                        {c.isComplete
                          ? c.residentName
                            ? `Home of ${c.residentName} (${c.residentRole})`
                            : 'Completed cottage'
                          : 'In progress (needs door, walls & roof)'}
                      </div>
                    </div>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                        c.isComplete ? 'bg-[#2b3a1a] text-[#9ec478]' : 'bg-[#3b2a1a] text-[#e09f3e]'
                      }`}
                    >
                      {c.isComplete ? 'Lived-In' : 'Building'}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center gap-2 pt-2 border-t border-[#82542a]/60">
              <button
                type="button"
                disabled={snapshot.pieceCount === 0}
                onClick={() => {
                  onPromoteToLevel();
                  setShowVillagePanel(false);
                }}
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-[#e09f3e] text-[#190f07] hover:bg-[#ebb054] disabled:opacity-40 transition-colors shadow-md"
              >
                <Save className="w-4 h-4" />
                <span>Save Permanently to Level</span>
              </button>

              {!confirmReset ? (
                <button
                  type="button"
                  disabled={snapshot.pieceCount === 0}
                  onClick={() => setConfirmReset(true)}
                  className="px-3 py-2 rounded-xl text-xs font-medium text-stone-300 hover:text-rose-300 bg-black/30 hover:bg-black/50 border border-[#5d341b] disabled:opacity-40 transition-colors"
                >
                  Clear Village
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onResetVillage();
                    setConfirmReset(false);
                    setShowVillagePanel(false);
                  }}
                  className="px-3 py-2 rounded-xl text-xs font-bold bg-rose-600 text-white hover:bg-rose-500 transition-colors shadow-md"
                >
                  Confirm Clear
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

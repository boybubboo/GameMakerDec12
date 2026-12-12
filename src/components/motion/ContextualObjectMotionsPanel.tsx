import React, { useMemo, useState, useRef, useEffect } from 'react';
import {
  Boxes,
  Check,
  ChevronRight,
  Film,
  FolderOpen,
  Info,
  Layers,
  Play,
  Pause,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Swords,
  Wrench,
  Trash2,
  SlidersHorizontal,
} from 'lucide-react';
import type { MakerStore } from '../../store/useMakerStore';
import type {
  ContextualMotionTrigger,
  ContextualObjectMotionBinding,
  CustomClipSlot,
  CustomMotionPreset,
  MotionActorTarget,
  CustomRigSettings,
  BonePoseAngles,
} from '../../types/maker';
import {
  getAllContextualObjects,
  CONTEXT_TRIGGER_METAS,
  DEFAULT_CONTEXTUAL_BINDINGS,
  normalizeObjectKey,
  type ContextualObjectCatalogItem,
} from '../../data/contextualObjectMotions';
import {
  MOTION_SLOT_META_BY_SLOT,
  STANDARD_MOTION_SLOTS,
} from '../../data/motionLibrary';
import { RigPreviewStage, type StageCameraPreset } from './RigPreviewStage';
import type { StudioContextPropsState } from '../../three/animation/universalMotionAdapter';
import { getRecommendedPropsForSlot } from '../../three/animation/motionStudioProps';
import { uid } from '../../utils/terrain';

interface ContextualObjectMotionsPanelProps {
  store: MakerStore;
  actorTarget?: MotionActorTarget | null;
  rigSettings: CustomRigSettings;
  boneNames: string[];
  onOpenKeyframeEditor: (slot: CustomClipSlot, presetId?: string) => void;
  onOpenMixamoImport: (slot: CustomClipSlot) => void;
  onOpenAssignModal: (slot: CustomClipSlot) => void;
}

export const ContextualObjectMotionsPanel: React.FC<ContextualObjectMotionsPanelProps> = ({
  store,
  actorTarget,
  rigSettings,
  boneNames,
  onOpenKeyframeEditor,
  onOpenMixamoImport,
  onOpenAssignModal,
}) => {
  const { currentProject } = store;
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedObjectKey, setSelectedObjectKey] = useState<string>('fishingPole');
  const [activePreviewContext, setActivePreviewContext] = useState<ContextualMotionTrigger | null>(null);
  const [cameraPreset, setCameraPreset] = useState<StageCameraPreset>('threeQuarter');
  const [cameraNonce, setCameraNonce] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [cycleIndex, setCycleIndex] = useState(0);
  const [isCyclingAll, setIsCyclingAll] = useState(false);
  const [addContextModalOpen, setAddContextModalOpen] = useState(false);

  const captureLivePoseRef = useRef<(() => null) | null>(null);

  // Discover all tools/objects in project
  const allObjects = useMemo(() => getAllContextualObjects(currentProject), [currentProject]);

  const filteredObjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return allObjects;
    return allObjects.filter(
      (o) =>
        o.name.toLowerCase().includes(q) ||
        o.key.toLowerCase().includes(q) ||
        o.description.toLowerCase().includes(q)
    );
  }, [allObjects, searchQuery]);

  const activeObject = useMemo(() => {
    return allObjects.find((o) => o.key === selectedObjectKey) ?? allObjects[0];
  }, [allObjects, selectedObjectKey]);

  // Context bindings saved in project
  const projectBindings = useMemo(() => {
    return currentProject?.contextualObjectMotions ?? [];
  }, [currentProject?.contextualObjectMotions]);

  // Custom motion library presets lookup
  const libraryPresets = useMemo(() => {
    return currentProject?.customMotionLibrary ?? [];
  }, [currentProject?.customMotionLibrary]);

  // Active contexts for selected object (merge built-in defaults + any user custom contexts)
  const activeContextRules = useMemo(() => {
    const normKey = normalizeObjectKey(activeObject?.key);
    const defaults = DEFAULT_CONTEXTUAL_BINDINGS[normKey] ?? {};
    const defaultCtxKeys = Object.keys(defaults) as ContextualMotionTrigger[];

    // User overrides for this object
    const userForThis = projectBindings.filter((b) => b.objectKey === normKey);
    const userByCtx = new Map<ContextualMotionTrigger, ContextualObjectMotionBinding>(
      userForThis.map((b) => [b.context, b])
    );

    // Union of all contexts
    const allCtxSet = new Set<ContextualMotionTrigger>([
      ...defaultCtxKeys,
      ...userForThis.map((b) => b.context),
    ]);

    return Array.from(allCtxSet).map((ctx) => {
      const userBinding = userByCtx.get(ctx);
      const defaultSlot = defaults[ctx] ?? CONTEXT_TRIGGER_METAS[ctx]?.defaultSlot ?? 'swing';
      const slot = userBinding ? userBinding.slot : defaultSlot;
      const presetId = userBinding?.presetId;
      const preset = presetId ? libraryPresets.find((p) => p.id === presetId) : undefined;
      const meta = CONTEXT_TRIGGER_METAS[ctx];
      return {
        id: userBinding?.id ?? `default_${normKey}_${ctx}`,
        isCustomBinding: Boolean(userBinding),
        context: ctx,
        meta,
        slot,
        presetId,
        preset,
        defaultSlot,
      };
    });
  }, [activeObject, projectBindings, libraryPresets]);

  // Resolve current preview slot and context
  const currentActiveRule = useMemo(() => {
    if (activePreviewContext) {
      const match = activeContextRules.find((r) => r.context === activePreviewContext);
      if (match) return match;
    }
    return activeContextRules[0];
  }, [activeContextRules, activePreviewContext]);

  // Preview slot to feed into 3D stage
  const previewSlot: CustomClipSlot = currentActiveRule ? currentActiveRule.slot : 'fishing';

  // Held props for 3D stage based on selected object
  const contextProps = useMemo<StudioContextPropsState>(() => {
    const rec = getRecommendedPropsForSlot(previewSlot);
    let heldObjectId = rec.heldObjectId;
    let weapon: StudioContextPropsState['weapon'] = 'none';

    if (activeObject?.key === 'fishingPole' || activeObject?.toolKind === 'fishingPole') {
      heldObjectId = 'fishingPole';
      weapon = 'fishingPole';
    } else if (activeObject?.key === 'axe' || activeObject?.toolKind === 'axe') {
      heldObjectId = 'axe';
      weapon = 'axe';
    } else if (activeObject?.key === 'sword' || activeObject?.toolKind === 'sword') {
      heldObjectId = 'sword';
      weapon = 'sword';
    }

    return {
      weapon,
      shield: false,
      showTelegraph: false,
      heldObjectId,
      interactedObjectId: rec.interactedObjectId,
    };
  }, [previewSlot, activeObject]);

  // Auto-cycle through all fishing/axe phases when cycling is active
  useEffect(() => {
    if (!isCyclingAll || activeContextRules.length <= 1) return;
    const durMs = activeObject.key === 'fishingPole' ? 2200 : 1600;
    const timer = setInterval(() => {
      setCycleIndex((prev) => {
        const next = (prev + 1) % activeContextRules.length;
        setActivePreviewContext(activeContextRules[next].context);
        return next;
      });
    }, durMs);
    return () => clearInterval(timer);
  }, [isCyclingAll, activeContextRules, activeObject]);

  const handleSelectRuleForPreview = (ctx: ContextualMotionTrigger) => {
    setIsCyclingAll(false);
    setActivePreviewContext(ctx);
  };

  const handleUpdateRuleSlotOrPreset = (
    ctx: ContextualMotionTrigger,
    slot: CustomClipSlot,
    presetId?: string
  ) => {
    store.upsertContextualObjectMotion({
      id: `ctx_${activeObject.key}_${ctx}`,
      objectKey: activeObject.key,
      objectLabel: activeObject.name,
      context: ctx,
      slot,
      presetId,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleResetRule = (ruleId: string, isCustom: boolean) => {
    if (isCustom) {
      store.removeContextualObjectMotion(ruleId);
    }
  };

  const handleResetAllForObject = () => {
    store.resetContextualObjectMotionsForObject(activeObject.key);
    setActivePreviewContext(null);
  };

  const unusedContextTriggers = useMemo(() => {
    const used = new Set(activeContextRules.map((r) => r.context));
    return (Object.keys(CONTEXT_TRIGGER_METAS) as ContextualMotionTrigger[]).filter(
      (c) => !used.has(c)
    );
  }, [activeContextRules]);

  return (
    <div className="flex-1 min-h-0 flex flex-col lg:flex-row bg-[#F4F5F8] dark:bg-[#0F1117] overflow-hidden">
      {/* COLUMN 1: OBJECT PICKER & PRESETS */}
      <aside className="w-full lg:w-72 xl:w-80 shrink-0 lg:h-full lg:min-h-0 bg-white dark:bg-[#171A23] border-b lg:border-b-0 lg:border-r border-slate-200/80 dark:border-white/[0.08] flex flex-col overflow-hidden">
        <div className="p-3 border-b border-slate-200/80 dark:border-white/[0.08] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Boxes size={15} className="text-[#06B6D4] shrink-0" />
              <span className="text-xs font-black tracking-tight uppercase truncate">
                Interactive Objects
              </span>
            </div>
            <span className="px-1.5 py-0.5 rounded-full text-[9px] font-black bg-cyan-100 text-cyan-800 dark:bg-cyan-900/40 dark:text-cyan-300">
              {allObjects.length}
            </span>
          </div>

          <div className="relative">
            <Search
              size={12}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter pole, axe, sword, shovel…"
              className="w-full pl-7 pr-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#12151E] border border-slate-200/70 dark:border-white/[0.08] text-xs font-medium text-slate-800 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-cyan-500"
            />
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto maker-scroll p-2 space-y-1.5">
          {filteredObjects.map((obj) => {
            const isSelected = obj.key === selectedObjectKey;
            const normKey = normalizeObjectKey(obj.key);
            const customCount = projectBindings.filter((b) => b.objectKey === normKey).length;
            const hasOverrides = customCount > 0;

            return (
              <button
                key={obj.key}
                type="button"
                onClick={() => {
                  setSelectedObjectKey(obj.key);
                  setActivePreviewContext(null);
                  setIsCyclingAll(false);
                }}
                className={`w-full p-2.5 rounded-xl text-left transition-all flex items-center justify-between gap-2 border ${
                  isSelected
                    ? 'bg-cyan-50 dark:bg-cyan-950/30 border-cyan-500/50 shadow-sm'
                    : 'bg-white dark:bg-[#151923] border-slate-200/70 dark:border-white/[0.06] hover:border-slate-300 dark:hover:border-white/[0.12]'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                      {obj.name}
                    </span>
                    {hasOverrides && (
                      <span className="px-1.5 py-0.2 rounded-full text-[9px] font-black bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                        {customCount} custom
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] text-slate-500 dark:text-[#8E96AB] line-clamp-1 mt-0.5">
                    {obj.description}
                  </p>
                </div>
                <ChevronRight
                  size={14}
                  className={`shrink-0 transition-transform ${
                    isSelected ? 'text-cyan-500 translate-x-0.5' : 'text-slate-400 opacity-50'
                  }`}
                />
              </button>
            );
          })}
        </div>

        <div className="p-3 border-t border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#12151E]/60 text-[11px] text-slate-500 dark:text-[#949BB0] space-y-1">
          <div className="flex items-center gap-1.5 font-bold text-slate-700 dark:text-slate-300">
            <Info size={12} className="text-cyan-500 shrink-0" />
            <span>How Contextual Motions Work</span>
          </div>
          <p className="leading-relaxed text-[10px]">
            When the player holds an object and presses <strong>Use (E)</strong> or attacks, the game
            automatically chooses the motion based on the situation (e.g. facing a stump vs tree vs open air).
          </p>
        </div>
      </aside>

      {/* COLUMN 2: CENTER 3D VIEWPORT PREVIEW */}
      <main className="flex-1 min-h-[360px] lg:min-h-0 flex flex-col relative overflow-hidden bg-slate-950">
        {/* Top Viewport Overlay Controls */}
        <div className="absolute top-3 left-3 right-3 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
          <div className="flex items-center gap-2 pointer-events-auto">
            <span className="px-2.5 py-1 rounded-xl bg-slate-900/85 backdrop-blur-md border border-white/10 text-xs font-black text-white flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
              <span>{activeObject.name}</span>
              <span className="text-slate-400">·</span>
              <span className="text-cyan-300 font-bold">{currentActiveRule.meta?.label ?? previewSlot}</span>
            </span>

            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              className="p-1.5 rounded-xl bg-slate-900/85 backdrop-blur-md border border-white/10 text-white hover:bg-slate-800 transition-colors"
              title={isPlaying ? 'Pause animation' : 'Play animation'}
            >
              {isPlaying ? <Pause size={13} /> : <Play size={13} />}
            </button>

            {activeObject.key === 'fishingPole' && (
              <button
                type="button"
                onClick={() => setIsCyclingAll((c) => !c)}
                className={`px-2.5 py-1 rounded-xl text-xs font-bold border transition-colors flex items-center gap-1.5 backdrop-blur-md ${
                  isCyclingAll
                    ? 'bg-cyan-500 text-slate-950 border-cyan-400 font-black shadow-lg shadow-cyan-500/20'
                    : 'bg-slate-900/85 text-slate-200 border-white/10 hover:text-white'
                }`}
                title="Play full fishing sequence: Cast line -> Hold wait -> Fish bite tug -> Reel catch in"
              >
                <RefreshCw size={11} className={isCyclingAll ? 'animate-spin' : ''} />
                <span>{isCyclingAll ? 'Playing Fishing Cycle' : 'Play Full Fishing Cycle'}</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 pointer-events-auto">
            {(['front', 'side', 'threeQuarter'] as StageCameraPreset[]).map((cam) => (
              <button
                key={cam}
                type="button"
                onClick={() => {
                  setCameraPreset(cam);
                  setCameraNonce((n) => n + 1);
                }}
                className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold uppercase transition-colors backdrop-blur-md ${
                  cameraPreset === cam
                    ? 'bg-cyan-500 text-slate-950 font-black'
                    : 'bg-slate-900/85 text-slate-300 hover:text-white border border-white/10'
                }`}
              >
                {cam === 'threeQuarter' ? '3/4' : cam}
              </button>
            ))}
          </div>
        </div>

        {/* 3D Rig Preview Canvas */}
        <div className="flex-1 min-h-0 relative">
          <RigPreviewStage
            actorTarget={actorTarget}
            project={currentProject}
            currentLevel={store.currentLevel}
            customAssets={store.customAssets}
            contextProps={contextProps}
            rigSettings={rigSettings}
            boneNames={boneNames}
            previewSlot={previewSlot}
            paused={!isPlaying}
            showSkeleton={false}
            cameraPreset={cameraPreset}
            cameraResetNonce={cameraNonce}
            testOverride={null}
            highlightBoneName={null}
            poseMode={false}
            motionPlaying={isPlaying}
            workingBones={{}}
            ghostStartPose={null}
            captureLivePoseRef={captureLivePoseRef as any}
            onSelectPoseBone={() => {}}
            onGizmoRotateBone={() => {}}
            onPlayheadTick={() => {}}
            containerClassName="w-full h-full"
          />
        </div>

        {/* Bottom Context Quick Switcher Strip */}
        <div className="shrink-0 p-2.5 bg-slate-900/90 border-t border-white/10 flex items-center justify-between gap-2 overflow-x-auto maker-scroll">
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 pl-1 mr-1">
              Context Situations:
            </span>
            {activeContextRules.map((rule) => {
              const isActive = currentActiveRule.context === rule.context;
              return (
                <button
                  key={rule.context}
                  type="button"
                  onClick={() => handleSelectRuleForPreview(rule.context)}
                  className={`px-2.5 py-1 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap ${
                    isActive
                      ? 'bg-cyan-500 text-slate-950 font-black shadow-md shadow-cyan-500/20'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white'
                  }`}
                >
                  <span>{rule.meta?.badge ?? rule.context}</span>
                  {rule.presetId && <span className="text-[10px]">★</span>}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => onOpenKeyframeEditor(currentActiveRule.slot, currentActiveRule.presetId)}
            className="px-2.5 py-1 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 hover:text-cyan-200 border border-cyan-500/30 text-xs font-bold flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
            title="Open this context motion in the Keyframe Motion editor timeline"
          >
            <SlidersHorizontal size={11} />
            <span>Edit in Keyframes</span>
          </button>
        </div>
      </main>

      {/* COLUMN 3: CONTEXTUAL SITUATIONS & MOTION ASSIGNMENTS */}
      <aside className="w-full lg:w-96 xl:w-[440px] shrink-0 lg:h-full lg:min-h-0 bg-white dark:bg-[#171A23] border-t lg:border-t-0 lg:border-l border-slate-200/80 dark:border-white/[0.08] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="p-3.5 border-b border-slate-200/80 dark:border-white/[0.08] flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-black tracking-tight text-slate-900 dark:text-white flex items-center gap-1.5">
              <span>Contextual Rules</span>
              <span className="text-slate-400">·</span>
              <span className="text-cyan-600 dark:text-cyan-400">{activeObject.name}</span>
            </div>
            <p className="text-[10px] text-slate-500 dark:text-[#8E96AB]">
              Assign built-in, Mixamo, or custom keyframe clips per situation
            </p>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setAddContextModalOpen(true)}
              className="px-2 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-[10px] font-black inline-flex items-center gap-1 transition-colors"
              title="Add a custom situation trigger rule for this object"
            >
              <Plus size={11} />
              <span>Add Context</span>
            </button>

            <button
              type="button"
              onClick={handleResetAllForObject}
              className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              title="Reset all contextual motions for this object back to standard built-in defaults"
            >
              <RotateCcw size={13} />
            </button>
          </div>
        </div>

        {/* Rules List */}
        <div className="flex-1 min-h-0 overflow-y-auto maker-scroll p-3 space-y-3">
          {activeContextRules.map((rule) => {
            const isSelectedForPreview = currentActiveRule.context === rule.context;
            const slotMeta = MOTION_SLOT_META_BY_SLOT[rule.slot];

            return (
              <div
                key={rule.context}
                className={`p-3 rounded-2xl border transition-all ${
                  isSelectedForPreview
                    ? 'border-cyan-500/60 bg-cyan-50/50 dark:bg-cyan-950/20 shadow-sm ring-1 ring-cyan-500/30'
                    : 'border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#131620]'
                }`}
              >
                {/* Trigger Heading */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-black text-slate-900 dark:text-white">
                        {rule.meta?.label ?? rule.context}
                      </span>
                      <span className="px-1.5 py-0.2 rounded-md text-[9px] font-black uppercase tracking-wider bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                        {rule.meta?.badge ?? rule.context}
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-500 dark:text-[#949BB0] mt-0.5">
                      {rule.meta?.description}
                    </p>
                  </div>

                  {rule.isCustomBinding && (
                    <button
                      type="button"
                      onClick={() => handleResetRule(rule.id, rule.isCustomBinding)}
                      className="p-1 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors shrink-0"
                      title="Reset rule to standard default"
                    >
                      <RotateCcw size={12} />
                    </button>
                  )}
                </div>

                {/* Motion Slot & Assigned Motion Info */}
                <div className="mt-2.5 p-2 rounded-xl bg-white dark:bg-[#1B1F2C] border border-slate-200/80 dark:border-white/[0.08] space-y-1.5">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="font-bold text-slate-500 dark:text-[#8E96AB]">
                      Assigned Animation:
                    </span>
                    <button
                      type="button"
                      onClick={() => handleSelectRuleForPreview(rule.context)}
                      className="text-cyan-600 dark:text-cyan-400 font-extrabold hover:underline"
                    >
                      {isSelectedForPreview ? 'Currently Previewing' : 'Preview Live'}
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      {rule.preset ? (
                        <div className="text-xs font-extrabold text-amber-600 dark:text-amber-400 truncate flex items-center gap-1">
                          <Sparkles size={11} className="shrink-0" />
                          <span>{rule.preset.name}</span>
                          <span className="text-[10px] text-slate-400 font-normal">
                            ({rule.preset.sourceType === 'mixamo' ? 'Mixamo' : 'Custom'})
                          </span>
                        </div>
                      ) : (
                        <div className="text-xs font-extrabold text-slate-800 dark:text-slate-200 truncate">
                          {slotMeta?.label ?? rule.slot}
                          <span className="text-[10px] text-slate-400 font-normal ml-1">
                            (Built-in Template)
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Actions for this rule */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100 dark:border-white/[0.05]">
                    {/* Pick from library */}
                    <button
                      type="button"
                      onClick={() => onOpenAssignModal(rule.slot)}
                      className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-[#252B3C] hover:bg-slate-200 dark:hover:bg-[#2F364B] text-slate-700 dark:text-slate-200 text-[10px] font-bold flex items-center gap-1 transition-colors"
                      title="Pick a Mixamo or saved motion from your library"
                    >
                      <FolderOpen size={10} />
                      <span>{rule.preset ? 'Change Motion' : 'Assign Motion'}</span>
                    </button>

                    {/* Import Mixamo */}
                    <button
                      type="button"
                      onClick={() => onOpenMixamoImport(rule.slot)}
                      className="px-2 py-1 rounded-lg bg-purple-50 dark:bg-purple-950/30 hover:bg-purple-100 dark:hover:bg-purple-900/40 text-purple-700 dark:text-purple-300 text-[10px] font-bold flex items-center gap-1 transition-colors"
                      title="Drop a Mixamo .fbx or .glb animation directly into this contextual slot"
                    >
                      <Film size={10} />
                      <span>Import Mixamo</span>
                    </button>

                    {/* Edit Keyframes */}
                    <button
                      type="button"
                      onClick={() => onOpenKeyframeEditor(rule.slot, rule.presetId)}
                      className="px-2 py-1 rounded-lg bg-cyan-50 dark:bg-cyan-950/30 hover:bg-cyan-100 dark:hover:bg-cyan-900/40 text-cyan-700 dark:text-cyan-300 text-[10px] font-bold flex items-center gap-1 transition-colors"
                      title="Fine-tune bone rotations, keyframe timings, and grip in Keyframe Motion"
                    >
                      <Wrench size={10} />
                      <span>Edit Keyframes</span>
                    </button>

                    {/* Reset to standard template if customized */}
                    {rule.presetId && (
                      <button
                        type="button"
                        onClick={() => handleUpdateRuleSlotOrPreset(rule.context, rule.defaultSlot, undefined)}
                        className="p-1 rounded-lg text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30 transition-colors ml-auto"
                        title="Restore built-in default animation for this context"
                      >
                        <RotateCcw size={11} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </aside>

      {/* MODAL: ADD CONTEXT RULE */}
      {addContextModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#171A23] border border-slate-200 dark:border-white/[0.1] shadow-2xl p-4 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black text-slate-900 dark:text-white">
                  Add Context Situation Rule
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-[#8E96AB]">
                  Choose when this object should trigger a specific action motion
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddContextModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-white"
              >
                ✕
              </button>
            </div>

            <div className="space-y-1.5 max-h-72 overflow-y-auto maker-scroll">
              {unusedContextTriggers.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-4">
                  All standard context situations are already configured for this object!
                </p>
              ) : (
                unusedContextTriggers.map((ctx) => {
                  const meta = CONTEXT_TRIGGER_METAS[ctx];
                  return (
                    <button
                      key={ctx}
                      type="button"
                      onClick={() => {
                        handleUpdateRuleSlotOrPreset(ctx, meta.defaultSlot);
                        setAddContextModalOpen(false);
                        setActivePreviewContext(ctx);
                      }}
                      className="w-full p-2.5 rounded-xl border border-slate-200/80 dark:border-white/[0.08] hover:border-cyan-500 hover:bg-cyan-50/50 dark:hover:bg-cyan-950/20 text-left transition-all flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                            {meta.label}
                          </span>
                          <span className="px-1.5 py-0.2 rounded-md text-[9px] font-black uppercase bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            {meta.badge}
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-500 dark:text-[#8E96AB] mt-0.5">
                          {meta.description}
                        </p>
                      </div>
                      <Plus size={14} className="text-cyan-600 dark:text-cyan-400 shrink-0" />
                    </button>
                  );
                })
              )}
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setAddContextModalOpen(false)}
                className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

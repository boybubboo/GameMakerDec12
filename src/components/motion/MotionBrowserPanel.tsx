import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckSquare,
  Download,
  Film,
  FolderUp,
  Link2,
  Play,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Square,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  MOTION_LIBRARY_CATEGORIES,
  type CustomClipSlot,
  type CustomMotionPreset,
  type LogicChainStep,
  type MotionLibraryCategory,
  type MotionSequencePreset,
} from '../../types/maker';
import {
  buildStandardMotionPresetTemplate,
  MOTION_SLOT_METADATA,
} from '../../data/motionLibrary';
import {
  getNeutralSlotForCategory,
  guessMotionCategory,
  isMixamoPreset,
  parseMotionPackJson,
  serializeMotionPack,
} from '../../three/animation/mixamoMotionImporter';
import {
  getCachedMotionThumbnailSprite,
  requestMotionThumbnailSprite,
  THUMB_FRAME_COUNT,
  type MotionSpriteThumb,
} from '../../three/animation/motionThumbnailBaker';

export interface BuiltInChainDescriptor {
  id: string;
  name: string;
  description: string;
  steps: LogicChainStep[];
}

interface MotionBrowserPanelProps {
  projectName: string;
  customLibrary: CustomMotionPreset[];
  savedSequences: MotionSequencePreset[];
  builtInChains: BuiltInChainDescriptor[];
  activePresetId: string | null;
  activeSlot: CustomClipSlot;
  onPreviewPreset: (preset: CustomMotionPreset) => void;
  onAssignPreset: (preset: CustomMotionPreset) => void;
  onAddPresetToChain: (preset: CustomMotionPreset) => void;
  onDeletePreset: (presetId: string) => void;
  onUpdatePresetMeta: (
    presetId: string,
    patch: { category?: MotionLibraryCategory; slot?: CustomClipSlot }
  ) => void;
  onDecategorizeAllMixamo?: () => void;
  onLoadSequence: (seq: { id: string; name: string; description?: string; steps: LogicChainStep[] }) => void;
  onDeleteSequence: (seqId: string) => void;
  onOpenBulkImport: () => void;
  onImportMotionPack: (
    presets: CustomMotionPreset[],
    sequences: MotionSequencePreset[],
    summary: string
  ) => void;
  onClose: () => void;
}

type BrowserTab = 'all' | MotionLibraryCategory | 'chains';

const CATEGORY_COLOR_MAP: Record<MotionLibraryCategory, string> = {
  travel: '#3B82F6',
  combat: '#F2545B',
  working: '#F59E0B',
  pleasure: '#20B46A',
  social: '#A855F7',
  custom: '#06B6D4',
};

const CATEGORY_LABEL_MAP: Record<MotionLibraryCategory, string> = {
  travel: 'Travel',
  combat: 'Combat',
  working: 'Working',
  pleasure: 'Pleasure',
  social: 'Social',
  custom: 'Uncategorized',
};

/**
 * Animated curved-corner thumbnail card powered by a single shared offscreen WebGL sprite baker.
 * Loops smoothly while visible on screen or hovered, with zero per-card WebGL contexts.
 */
const AnimatedMotionThumbCard: React.FC<{
  preset: CustomMotionPreset;
  isBuiltIn: boolean;
  isActive: boolean;
  category: MotionLibraryCategory;
  selectMode?: boolean;
  isSelected?: boolean;
  onToggleSelect?: () => void;
  onPreview: () => void;
  onAssign: () => void;
  onAddToChain: () => void;
  onDelete?: () => void;
  onChangeMeta?: (patch: { category?: MotionLibraryCategory; slot?: CustomClipSlot }) => void;
}> = React.memo(
  ({
    preset,
    isBuiltIn,
    isActive,
    category,
    selectMode = false,
    isSelected = false,
    onToggleSelect,
    onPreview,
    onAssign,
    onAddToChain,
    onDelete,
    onChangeMeta,
  }) => {
    const cardRef = useRef<HTMLDivElement | null>(null);
    const [visible, setVisible] = useState<boolean>(false);
    const [hovered, setHovered] = useState<boolean>(false);
    const [sprite, setSprite] = useState<MotionSpriteThumb | null>(() =>
      getCachedMotionThumbnailSprite(preset)
    );
    const [frameIdx, setFrameIdx] = useState<number>(0);

    // Lazy visibility observer so offscreen cards do zero rendering work
    useEffect(() => {
      const el = cardRef.current;
      if (!el || typeof IntersectionObserver === 'undefined') {
        setVisible(true);
        return;
      }
      const obs = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          setVisible(Boolean(entry?.isIntersecting));
        },
        { rootMargin: '120px' }
      );
      obs.observe(el);
      return () => obs.disconnect();
    }, []);

    // Request baked sprite once card approaches viewport
    useEffect(() => {
      if (!visible) return;
      const cached = getCachedMotionThumbnailSprite(preset);
      if (cached) {
        setSprite(cached);
        return;
      }
      let alive = true;
      void requestMotionThumbnailSprite(preset).then((res) => {
        if (alive && res) setSprite(res);
      });
      return () => {
        alive = false;
      };
    }, [visible, preset]);

    // Step frames smoothly while visible (faster on hover; static if reduced motion preferred)
    useEffect(() => {
      if (!visible || !sprite) return;
      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (prefersReduced && !hovered) return;

      const totalFrames = sprite.frameCount || THUMB_FRAME_COUNT;
      const durationMs = Math.max(550, Math.min(3400, (preset.duration || 1.2) * 1000));
      const intervalMs = Math.max(
        55,
        Math.round((durationMs / totalFrames) * (hovered ? 0.85 : 1.15))
      );

      const timer = window.setInterval(() => {
        setFrameIdx((prev) => (prev + 1) % totalFrames);
      }, intervalMs);

      return () => window.clearInterval(timer);
    }, [visible, hovered, sprite, preset.duration]);

    const accent = CATEGORY_COLOR_MAP[category];
    const totalFrames = sprite?.frameCount || THUMB_FRAME_COUNT;
    const pctStep = totalFrames > 1 ? (frameIdx / (totalFrames - 1)) * 100 : 0;

    return (
      <div
        ref={cardRef}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        className={`group flex flex-col rounded-2xl border overflow-hidden transition-all ${
          isSelected
            ? 'border-[#06B6D4] ring-2 ring-[#06B6D4]/40 bg-white dark:bg-[#1B2230]'
            : isActive
            ? 'border-[#7C5CFF] ring-2 ring-[#7C5CFF]/30 bg-white dark:bg-[#1B1F2B]'
            : 'border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#171A23] hover:border-slate-300 dark:hover:border-white/20'
        }`}
      >
        {/* Curved-corner animated sprite preview stage */}
        <button
          type="button"
          onClick={selectMode && !isBuiltIn && onToggleSelect ? onToggleSelect : onPreview}
          title={
            selectMode && !isBuiltIn
              ? `Select "${preset.name}" for batch categorization`
              : `Preview "${preset.name}" on current character`
          }
          className="relative aspect-square w-full overflow-hidden rounded-t-2xl bg-gradient-to-b from-[#1E2436] via-[#171C2A] to-[#111520] flex items-center justify-center focus:outline-none"
        >
          {sprite ? (
            <div
              className="w-full h-full bg-no-repeat"
              style={{
                backgroundImage: `url(${sprite.dataUrl})`,
                backgroundSize: `${totalFrames * 100}% 100%`,
                backgroundPosition: `${pctStep}% 0%`,
              }}
            />
          ) : (
            <div className="flex flex-col items-center justify-center gap-1.5 text-slate-400">
              <Film size={20} className="opacity-50" />
              <span className="text-[10px] font-semibold opacity-65">Rendering…</span>
            </div>
          )}

          {/* Subtle bottom gradient for hover play cue */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/55 to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end justify-between px-2.5 pb-2">
            <span className="text-[10px] font-bold text-white inline-flex items-center gap-1">
              <Play size={10} className="fill-current" />
              <span>Preview on Rig</span>
            </span>
          </div>

          {/* Crisp category top-left color dot or batch selection box */}
          {selectMode && !isBuiltIn ? (
            <span
              className={`pointer-events-none absolute top-2 left-2 w-5 h-5 rounded-md flex items-center justify-center border ${
                isSelected
                  ? 'bg-[#06B6D4] border-[#06B6D4] text-slate-950'
                  : 'bg-black/60 border-white/40 text-white/80'
              }`}
            >
              {isSelected ? <CheckSquare size={12} /> : <Square size={12} />}
            </span>
          ) : (
            <span
              className="pointer-events-none absolute top-2.5 left-2.5 w-2 h-2 rounded-full"
              style={{ backgroundColor: accent }}
            />
          )}

          {onDelete && !isBuiltIn && (
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                onDelete();
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  e.stopPropagation();
                  onDelete();
                }
              }}
              title="Delete motion from library"
              className="absolute top-2 right-2 p-1 rounded-lg bg-black/55 text-white/75 hover:text-[#F2545B] hover:bg-black/80 opacity-0 group-hover:opacity-100 transition-opacity"
            >
              <Trash2 size={11} />
            </span>
          )}
        </button>

        {/* Clean unboxed card info + interactive actions */}
        <div className="p-2.5 flex flex-col gap-2">
          <div className="min-w-0 space-y-0.5">
            <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
              {preset.name}
            </div>
            <div className="text-[10px] text-slate-500 dark:text-[#949BB0] truncate tabular-nums">
              {preset.duration.toFixed(1)}s · {preset.loop ? 'Loop' : 'One-shot'} ·{' '}
              {preset.sourceType === 'mixamo'
                ? 'Mixamo'
                : isBuiltIn
                ? 'Built-in'
                : 'Custom'}
              {onChangeMeta && !isBuiltIn ? '' : ` · ${CATEGORY_LABEL_MAP[category]}`}
            </div>
          </div>

          {onChangeMeta && !isBuiltIn && (
            <div className="grid grid-cols-2 gap-1">
              <select
                value={category}
                onChange={(e) => {
                  const nextCat = e.target.value as MotionLibraryCategory;
                  const nextSlot =
                    category !== nextCat && (preset.slot === 'attack' || preset.slot === 'bowPull')
                      ? getNeutralSlotForCategory(nextCat, preset.slot)
                      : undefined;
                  onChangeMeta(
                    nextSlot ? { category: nextCat, slot: nextSlot } : { category: nextCat }
                  );
                }}
                aria-label={`Category for ${preset.name}`}
                className="w-full px-1.5 py-1 rounded-lg bg-slate-100 dark:bg-[#12151E] border border-slate-200/70 dark:border-white/[0.08] text-[10px] font-bold text-slate-700 dark:text-[#C8D0E4]"
              >
                {MOTION_LIBRARY_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
              <select
                value={preset.slot}
                onChange={(e) => {
                  const nextSlot = e.target.value as CustomClipSlot;
                  onChangeMeta({ slot: nextSlot });
                }}
                aria-label={`Action slot for ${preset.name}`}
                title="Behavior / prop slot when previewed or assigned"
                className="w-full px-1.5 py-1 rounded-lg bg-slate-100 dark:bg-[#12151E] border border-slate-200/70 dark:border-white/[0.08] text-[10px] font-semibold text-slate-700 dark:text-[#C8D0E4]"
              >
                {MOTION_SLOT_METADATA.map((m) => (
                  <option key={m.slot} value={m.slot}>
                    {m.label.replace(/\s*\([^)]*\)\s*/g, '').trim() || m.slot}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex items-center gap-1 pt-0.5">
            <button
              type="button"
              onClick={onAssign}
              className="flex-1 px-2 py-1.5 rounded-xl bg-[#20B46A]/12 hover:bg-[#20B46A] text-[#15803D] dark:text-[#4ADE80] hover:text-white text-[10px] font-extrabold inline-flex items-center justify-center gap-1 transition-colors"
            >
              <Star size={10} />
              <span>Assign</span>
            </button>
            <button
              type="button"
              onClick={onAddToChain}
              title="Append this motion to the active Logic Chain sequence"
              className="flex-1 px-2 py-1.5 rounded-xl bg-[#06B6D4]/12 hover:bg-[#06B6D4] text-[#0891B2] dark:text-[#22D3EE] hover:text-slate-950 text-[10px] font-extrabold inline-flex items-center justify-center gap-1 transition-colors"
            >
              <Plus size={10} />
              <span>Chain</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
);

AnimatedMotionThumbCard.displayName = 'AnimatedMotionThumbCard';

export const MotionBrowserPanel: React.FC<MotionBrowserPanelProps> = ({
  projectName,
  customLibrary,
  savedSequences,
  builtInChains,
  activePresetId,
  activeSlot,
  onPreviewPreset,
  onAssignPreset,
  onAddPresetToChain,
  onDeletePreset,
  onUpdatePresetMeta,
  onDecategorizeAllMixamo,
  onLoadSequence,
  onDeleteSequence,
  onOpenBulkImport,
  onImportMotionPack,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<BrowserTab>('all');
  const [search, setSearch] = useState<string>('');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'imported' | 'builtin'>('all');
  const [selectMode, setSelectMode] = useState<boolean>(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [batchCategory, setBatchCategory] = useState<MotionLibraryCategory>('working');
  const [batchSlot, setBatchSlot] = useState<CustomClipSlot | 'keep'>('keep');
  const [packError, setPackError] = useState<string | null>(null);
  const packInputRef = useRef<HTMLInputElement | null>(null);

  const mixamoCount = useMemo(
    () => customLibrary.filter((p) => isMixamoPreset(p)).length,
    [customLibrary]
  );

  // Build stable built-in catalog presets (cached once across mounts)
  const builtInPresets = useMemo<CustomMotionPreset[]>(() => {
    const dragonOnlySlots = new Set<string>([
      'fly',
      'wingFlap',
      'tailWhip',
      'bite',
      'fireBreath',
      'roar',
      'groundPound',
      'chargeGore',
      'clawSlash',
      'wingGust',
      'windup_roar',
      'windup_wingFlare',
      'windup_crouch',
      'windup_rear',
      'windup_tailCoil',
      'windup_inhale',
    ]);
    const humanoidSlots = MOTION_SLOT_METADATA.filter(
      (m) => !dragonOnlySlots.has(m.slot)
    );
    return humanoidSlots.map((meta) => {
      const tpl = buildStandardMotionPresetTemplate(meta.slot, {}, {
        rigArchetype: 'humanoid',
        actorCategory: 'hero',
      });
      return {
        ...tpl,
        id: `builtin_browser_${meta.slot}`,
        name: meta.label.replace(/\s*\([^)]*\)\s*/g, '').trim() || meta.label,
        category: guessMotionCategory(meta.label, meta.slot),
        sourceType: 'builtin',
        updatedAt: 'builtin-v1',
      };
    });
  }, []);

  // Merge user/Mixamo library first, then built-in catalog
  const allEntries = useMemo(() => {
    const customItems = customLibrary.map((preset) => ({
      preset,
      isBuiltIn: false,
      category: preset.category ?? guessMotionCategory(preset.name, preset.slot),
    }));
    const builtInItems = builtInPresets.map((preset) => ({
      preset,
      isBuiltIn: true,
      category: preset.category ?? guessMotionCategory(preset.name, preset.slot),
    }));
    return [...customItems, ...builtInItems];
  }, [customLibrary, builtInPresets]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: allEntries.length, chains: savedSequences.length + builtInChains.length };
    for (const c of MOTION_LIBRARY_CATEGORIES) counts[c.id] = 0;
    for (const item of allEntries) {
      counts[item.category] = (counts[item.category] ?? 0) + 1;
    }
    return counts;
  }, [allEntries, savedSequences.length, builtInChains.length]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allEntries.filter((entry) => {
      if (activeTab !== 'all' && activeTab !== 'chains' && entry.category !== activeTab) {
        return false;
      }
      if (sourceFilter === 'imported' && entry.isBuiltIn) return false;
      if (sourceFilter === 'builtin' && !entry.isBuiltIn) return false;
      if (q) {
        const hay = `${entry.preset.name} ${entry.preset.slot} ${entry.category} ${(entry.preset.tags ?? []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allEntries, activeTab, sourceFilter, search]);

  const handleExportPack = () => {
    setPackError(null);
    const json = serializeMotionPack(
      `${projectName || 'World'} Motion Pack`,
      customLibrary,
      savedSequences
    );
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(projectName || 'motion-library').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-pack.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportPackFile = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setPackError(null);
    try {
      const text = await files[0].text();
      const pack = parseMotionPackJson(text);
      onImportMotionPack(
        pack.presets,
        pack.sequences,
        `Imported "${pack.packName}" (${pack.presets.length} motions${
          pack.sequences.length > 0 ? `, ${pack.sequences.length} chains` : ''
        })`
      );
    } catch (err) {
      setPackError(err instanceof Error ? err.message : 'Failed to load Motion Pack JSON.');
    }
  };

  const filteredSavedSequences = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return savedSequences;
    return savedSequences.filter((s) =>
      `${s.name} ${s.description} ${s.steps.map((st) => st.label).join(' ')}`
        .toLowerCase()
        .includes(q)
    );
  }, [savedSequences, search]);

  const filteredBuiltInChains = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return builtInChains;
    return builtInChains.filter((s) =>
      `${s.name} ${s.description} ${s.steps.map((st) => st.label).join(' ')}`
        .toLowerCase()
        .includes(q)
    );
  }, [builtInChains, search]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-2.5 sm:p-5">
      <div className="w-full max-w-6xl h-[90vh] flex flex-col rounded-2xl bg-[#F4F5F8] dark:bg-[#12151E] border border-slate-200 dark:border-white/[0.1] shadow-2xl overflow-hidden text-slate-900 dark:text-white">
        {/* Header */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 bg-white dark:bg-[#171A23] border-b border-slate-200/80 dark:border-white/[0.08]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#7C5CFF]/15 text-[#7C5CFF] flex items-center justify-center shrink-0">
              <Sparkles size={18} />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-black tracking-tight truncate">
                Visual Motion Library Browser
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-[#949BB0] truncate">
                {customLibrary.length} imported &amp; custom · {builtInPresets.length} built-in ·{' '}
                {savedSequences.length + builtInChains.length} chained sequences
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={packInputRef}
              type="file"
              accept=".json"
              className="hidden"
              onChange={(e) => {
                void handleImportPackFile(e.target.files);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={onOpenBulkImport}
              className="px-3 py-1.5 rounded-xl bg-[#7C5CFF] hover:bg-[#6A48F5] text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm"
            >
              <FolderUp size={13} />
              <span>Bulk Import Mixamo</span>
            </button>
            {customLibrary.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSelectMode((v) => !v);
                  setSelectedIds(new Set());
                }}
                title="Select multiple motions to categorize them in batch"
                className={`px-2.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                  selectMode
                    ? 'bg-[#06B6D4] text-slate-950'
                    : 'bg-slate-100 dark:bg-[#1F2430] hover:bg-slate-200 dark:hover:bg-[#2A3142]'
                }`}
              >
                <CheckSquare size={12} />
                <span>{selectMode ? 'Done Categorizing' : 'Batch Categorize'}</span>
              </button>
            )}
            {onDecategorizeAllMixamo && mixamoCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  onDecategorizeAllMixamo();
                  setActiveTab('custom');
                }}
                title="Move all imported Mixamo motions to Uncategorized and strip mistaken sword/combat slots"
                className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#1F2430] hover:bg-[#F59E0B]/20 hover:text-[#D97706] dark:hover:text-[#FBBF24] text-xs font-bold inline-flex items-center gap-1.5"
              >
                <RotateCcw size={12} />
                <span>Decategorize Mixamo ({mixamoCount})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => packInputRef.current?.click()}
              title="Import a saved Motion Pack (.json)"
              className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#1F2430] hover:bg-slate-200 dark:hover:bg-[#2A3142] text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Upload size={12} className="text-[#06B6D4]" />
              <span>Import Pack</span>
            </button>
            <button
              type="button"
              disabled={customLibrary.length === 0 && savedSequences.length === 0}
              onClick={handleExportPack}
              title="Export your imported Mixamo motions and saved chains as a reusable .json pack"
              className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#1F2430] hover:bg-slate-200 dark:hover:bg-[#2A3142] disabled:opacity-40 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Download size={12} className="text-[#20B46A]" />
              <span>Export Pack</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Motion Browser"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1F2430]"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Category Tabs + Search Filter Row */}
        <div className="shrink-0 px-5 py-3 bg-white/80 dark:bg-[#171A23]/80 border-b border-slate-200/70 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('all')}
              className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition-colors ${
                activeTab === 'all'
                  ? 'bg-[#7C5CFF] text-white'
                  : 'text-slate-600 dark:text-[#A5AEC4] hover:bg-slate-100 dark:hover:bg-[#1F2430]'
              }`}
            >
              All ({categoryCounts.all})
            </button>
            {MOTION_LIBRARY_CATEGORIES.map((cat) => {
              const active = activeTab === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveTab(cat.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors ${
                    active
                      ? 'text-white shadow-sm'
                      : 'text-slate-600 dark:text-[#A5AEC4] hover:bg-slate-100 dark:hover:bg-[#1F2430]'
                  }`}
                  style={active ? { backgroundColor: cat.accent } : undefined}
                >
                  {!active && (
                    <span
                      className="w-1.5 h-1.5 rounded-full"
                      style={{ backgroundColor: cat.accent }}
                    />
                  )}
                  <span>
                    {cat.label} ({categoryCounts[cat.id] ?? 0})
                  </span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setActiveTab('chains')}
              className={`px-3 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors ${
                activeTab === 'chains'
                  ? 'bg-[#06B6D4] text-slate-950'
                  : 'text-slate-600 dark:text-[#A5AEC4] hover:bg-slate-100 dark:hover:bg-[#1F2430]'
              }`}
            >
              <Link2 size={12} />
              <span>Chains ({categoryCounts.chains})</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {activeTab !== 'chains' && (
              <select
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value as 'all' | 'imported' | 'builtin')}
                aria-label="Filter motion source"
                className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#1F2430] border border-slate-200/80 dark:border-white/[0.08] text-xs font-bold"
              >
                <option value="all">All Sources</option>
                <option value="imported">Imported / Custom ({customLibrary.length})</option>
                <option value="builtin">Built-In ({builtInPresets.length})</option>
              </select>
            )}
            <div className="relative">
              <Search
                size={13}
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search motions…"
                className="w-44 sm:w-56 pl-8 pr-3 py-1.5 rounded-xl bg-slate-100 dark:bg-[#1F2430] border border-slate-200/80 dark:border-white/[0.08] text-xs font-semibold focus:outline-none focus:border-[#7C5CFF]"
              />
            </div>
          </div>
        </div>

        {packError && (
          <div className="shrink-0 mx-5 mt-3 rounded-xl border border-[#F2545B]/40 bg-[#F2545B]/10 px-3.5 py-2 text-xs font-semibold text-[#DC2626] dark:text-[#FCA5A5]">
            {packError}
          </div>
        )}

        {selectMode && activeTab !== 'chains' && (
          <div className="shrink-0 px-5 py-2.5 bg-[#06B6D4]/10 border-b border-[#06B6D4]/25 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-extrabold text-[#0E7490] dark:text-[#22D3EE]">
                {selectedIds.size} selected
              </span>
              <button
                type="button"
                onClick={() => {
                  const visibleCustomIds = filteredEntries
                    .filter((e) => !e.isBuiltIn)
                    .map((e) => e.preset.id);
                  setSelectedIds(new Set(visibleCustomIds));
                }}
                className="px-2 py-1 rounded-lg bg-white/80 dark:bg-[#1F2430] font-bold hover:bg-white dark:hover:bg-[#2A3142]"
              >
                Select All Shown
              </button>
              {selectedIds.size > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="px-2 py-1 rounded-lg bg-white/80 dark:bg-[#1F2430] font-bold text-slate-500 hover:text-slate-900 dark:hover:text-white"
                >
                  Clear
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={batchCategory}
                onChange={(e) => setBatchCategory(e.target.value as MotionLibraryCategory)}
                aria-label="Batch target category"
                className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#1F2430] border border-slate-200 dark:border-white/[0.1] text-xs font-bold"
              >
                {MOTION_LIBRARY_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    Category: {c.label}
                  </option>
                ))}
              </select>
              <select
                value={batchSlot}
                onChange={(e) => setBatchSlot(e.target.value as CustomClipSlot | 'keep')}
                aria-label="Batch target slot"
                className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#1F2430] border border-slate-200 dark:border-white/[0.1] text-xs font-semibold"
              >
                <option value="keep">Keep / Clean Slot</option>
                {MOTION_SLOT_METADATA.map((m) => (
                  <option key={m.slot} value={m.slot}>
                    Slot: {m.label.replace(/\s*\([^)]*\)\s*/g, '').trim()}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={selectedIds.size === 0}
                onClick={() => {
                  const byId = new Map(customLibrary.map((p) => [p.id, p]));
                  selectedIds.forEach((id) => {
                    const p = byId.get(id);
                    if (!p) return;
                    const resolvedSlot =
                      batchSlot !== 'keep'
                        ? batchSlot
                        : p.slot === 'attack' || p.slot === 'bowPull'
                        ? getNeutralSlotForCategory(batchCategory, p.slot)
                        : undefined;
                    onUpdatePresetMeta(
                      id,
                      resolvedSlot
                        ? { category: batchCategory, slot: resolvedSlot }
                        : { category: batchCategory }
                    );
                  });
                  setSelectedIds(new Set());
                }}
                className="px-3 py-1 rounded-lg bg-[#06B6D4] hover:bg-[#0891B2] disabled:opacity-40 text-slate-950 font-extrabold"
              >
                Apply to {selectedIds.size}
              </button>
            </div>
          </div>
        )}

        {/* Main Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5">
          {activeTab === 'chains' ? (
            <div className="space-y-6">
              {/* Saved Custom Motion Sequences */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-[#949BB0]">
                    Your Saved Sequences ({filteredSavedSequences.length})
                  </h3>
                  <span className="text-[11px] text-slate-500 dark:text-[#949BB0]">
                    Use any sequence name inside Character Logic &rarr; play an action
                  </span>
                </div>

                {filteredSavedSequences.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/[0.12] bg-white/60 dark:bg-[#171A23]/60 p-6 text-center space-y-1.5">
                    <div className="text-xs font-bold">No saved motion sequences yet</div>
                    <p className="text-[11px] text-slate-500 dark:text-[#949BB0] max-w-md mx-auto">
                      Click &ldquo;+ Chain&rdquo; on any motion card or open the Logic Chains tab to assemble motions, smooth transitions, and click Save Sequence.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {filteredSavedSequences.map((seq) => {
                      const totalSec = seq.steps.reduce((acc, s) => acc + s.durationSec, 0);
                      return (
                        <div
                          key={seq.id}
                          className="rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#171A23] p-4 flex flex-col justify-between gap-3"
                        >
                          <div className="space-y-1.5">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-sm font-extrabold truncate">{seq.name}</div>
                                <div className="text-[10px] text-slate-500 dark:text-[#949BB0] tabular-nums">
                                  {seq.steps.length} steps · {totalSec.toFixed(1)}s ·{' '}
                                  {CATEGORY_LABEL_MAP[seq.category]}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => onDeleteSequence(seq.id)}
                                title="Delete saved sequence"
                                className="p-1.5 rounded-lg text-slate-400 hover:text-[#F2545B] hover:bg-slate-100 dark:hover:bg-[#1F2430]"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                            {seq.description && (
                              <p className="text-[11px] text-slate-500 dark:text-[#949BB0] line-clamp-2">
                                {seq.description}
                              </p>
                            )}
                            <div className="text-[11px] font-semibold text-slate-700 dark:text-[#C8D0E4] pt-1 leading-relaxed">
                              {seq.steps.map((st) => st.label).join(' → ')}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              onLoadSequence(seq);
                              onClose();
                            }}
                            className="w-full py-2 rounded-xl bg-[#06B6D4] hover:bg-[#0891B2] text-slate-950 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <Play size={12} className="fill-current" />
                            <span>Load in Chain Studio</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Built-In Chained Logic Presets */}
              <div className="space-y-3">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-[#949BB0]">
                  Built-In Seamless Chains ({filteredBuiltInChains.length})
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {filteredBuiltInChains.map((chain) => {
                    const totalSec = chain.steps.reduce((acc, s) => acc + s.durationSec, 0);
                    return (
                      <div
                        key={chain.id}
                        className="rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#171A23] p-4 flex flex-col justify-between gap-3"
                      >
                        <div className="space-y-1.5">
                          <div className="text-sm font-extrabold truncate">{chain.name}</div>
                          <div className="text-[10px] text-slate-500 dark:text-[#949BB0] tabular-nums">
                            {chain.steps.length} steps · {totalSec.toFixed(1)}s · Built-in Template
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-[#949BB0] line-clamp-2">
                            {chain.description}
                          </p>
                          <div className="text-[11px] font-semibold text-slate-700 dark:text-[#C8D0E4] pt-1 leading-relaxed">
                            {chain.steps.map((st) => st.label).join(' → ')}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onLoadSequence(chain);
                            onClose();
                          }}
                          className="w-full py-2 rounded-xl bg-slate-100 dark:bg-[#1F2430] hover:bg-[#06B6D4] hover:text-slate-950 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <Play size={12} className="fill-current" />
                          <span>Open &amp; Customize Chain</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : filteredEntries.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-slate-200/70 dark:bg-[#1F2430] text-slate-400 flex items-center justify-center">
                <Film size={22} />
              </div>
              <div className="space-y-1">
                <div className="text-sm font-extrabold">No motions match this filter</div>
                <p className="text-xs text-slate-500 dark:text-[#949BB0] max-w-sm">
                  Try another category or drag-and-drop Mixamo .FBX / .GLB files via Bulk Import Mixamo.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenBulkImport}
                className="px-4 py-2 rounded-xl bg-[#7C5CFF] hover:bg-[#6A48F5] text-white text-xs font-extrabold inline-flex items-center gap-1.5"
              >
                <FolderUp size={13} />
                <span>Bulk Import Mixamo</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3.5">
              {filteredEntries.map((entry) => {
                const isActive =
                  activePresetId === entry.preset.id ||
                  (entry.isBuiltIn && !activePresetId && entry.preset.slot === activeSlot);
                return (
                  <AnimatedMotionThumbCard
                    key={entry.preset.id}
                    preset={entry.preset}
                    isBuiltIn={entry.isBuiltIn}
                    isActive={isActive}
                    category={entry.category}
                    selectMode={selectMode}
                    isSelected={selectedIds.has(entry.preset.id)}
                    onToggleSelect={() => {
                      setSelectedIds((prev) => {
                        const next = new Set(prev);
                        if (next.has(entry.preset.id)) next.delete(entry.preset.id);
                        else next.add(entry.preset.id);
                        return next;
                      });
                    }}
                    onPreview={() => {
                      onPreviewPreset(entry.preset);
                      onClose();
                    }}
                    onAssign={() => {
                      onAssignPreset(entry.preset);
                      onClose();
                    }}
                    onAddToChain={() => onAddPresetToChain(entry.preset)}
                    onDelete={
                      entry.isBuiltIn ? undefined : () => onDeletePreset(entry.preset.id)
                    }
                    onChangeMeta={
                      entry.isBuiltIn
                        ? undefined
                        : (patch) => onUpdatePresetMeta(entry.preset.id, patch)
                    }
                  />
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

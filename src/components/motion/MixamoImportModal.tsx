import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileJson,
  Film,
  FolderUp,
  Layers,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  MOTION_LIBRARY_CATEGORIES,
  type CustomAssetMeta,
  type CustomClipSlot,
  type CustomMotionPreset,
  type CustomRigSettings,
  type MotionActorCategory,
  type MotionAssignmentScope,
  type MotionLibraryCategory,
  type MotionRigArchetype,
  type MotionSequencePreset,
} from '../../types/maker';
import type { CachedGLTF } from '../../three/rendering/gltfAssetManager';
import {
  convertClipToMotionPreset,
  guessMotionCategory,
  isOneShotMotion,
  isUpperBodyFriendlyMotion,
  parseAndInspectBulkMotionFiles,
  parseMotionAssetFile,
  parseMotionFromCachedGLTF,
  parseMotionPackJson,
  suggestSlotForMotionClip,
  type BulkMixamoReviewItem,
  type ParsedMotionSource,
} from '../../three/animation/mixamoMotionImporter';
import { getSlotsForActorCategory, STANDARD_MOTION_SLOTS } from '../../data/motionLibrary';

interface MixamoImportModalProps {
  actorLabel: string;
  targetCategory: MotionActorCategory;
  targetArchetype: MotionRigArchetype;
  targetRig: CustomRigSettings | null;
  targetBoneNames: string[];
  targetHipsHeightRef: number;
  selectedAsset: CustomAssetMeta | null;
  cachedInfo: CachedGLTF | null;
  initialMode?: 'single' | 'bulk';
  initialSlot?: CustomClipSlot | null;
  onImportPreset: (preset: CustomMotionPreset, summary: string) => void;
  onImportAndAssignPreset?: (preset: CustomMotionPreset, summary: string) => void;
  onImportBulkLibrary?: (
    presets: CustomMotionPreset[],
    sequences?: MotionSequencePreset[],
    summary?: string,
    assignScope?: MotionAssignmentScope | 'none'
  ) => void;
  onClose: () => void;
}

const KEYFRAME_DENSITIES: { count: number; label: string; hint: string }[] = [
  { count: 10, label: 'Compact (10)', hint: 'Easy hand-editing' },
  { count: 16, label: 'Balanced (16)', hint: 'Recommended' },
  { count: 24, label: 'Detailed (24)', hint: 'High fidelity' },
];

export const MixamoImportModal: React.FC<MixamoImportModalProps> = ({
  actorLabel,
  targetCategory,
  targetArchetype,
  targetRig,
  targetBoneNames,
  targetHipsHeightRef,
  selectedAsset,
  cachedInfo,
  initialMode = 'single',
  initialSlot = null,
  onImportPreset,
  onImportAndAssignPreset,
  onImportBulkLibrary,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bulkInputRef = useRef<HTMLInputElement | null>(null);
  const packInputRef = useRef<HTMLInputElement | null>(null);

  const [mode, setMode] = useState<'single' | 'bulk'>(
    onImportBulkLibrary ? initialMode : 'single'
  );

  // Single-clip state
  const [source, setSource] = useState<ParsedMotionSource | null>(null);
  const [selectedClipIdx, setSelectedClipIdx] = useState<number>(0);
  const [moveName, setMoveName] = useState<string>('');
  const [slot, setSlot] = useState<CustomClipSlot>(initialSlot ?? 'idle');
  const [category, setCategory] = useState<MotionLibraryCategory>('custom');
  const [autoCategorize, setAutoCategorize] = useState<boolean>(false);
  const [targetKeyframes, setTargetKeyframes] = useState<number>(16);
  const [loop, setLoop] = useState<boolean>(true);
  const [upperBodyFriendly, setUpperBodyFriendly] = useState<boolean>(false);
  const [universalLibrary, setUniversalLibrary] = useState<boolean>(true);
  const [lockForwardFacing, setLockForwardFacing] = useState<boolean>(false);
  const [fitArmRestPose, setFitArmRestPose] = useState<boolean>(true);
  const [armSpreadAdjustDeg, setArmSpreadAdjustDeg] = useState<number>(0);

  // Bulk-import state
  const [bulkItems, setBulkItems] = useState<BulkMixamoReviewItem[]>([]);
  const [bulkProgress, setBulkProgress] = useState<{
    done: number;
    total: number;
    file: string;
  } | null>(null);
  const [bulkKeyframes, setBulkKeyframes] = useState<number>(16);
  const [bulkLockFacing, setBulkLockFacing] = useState<boolean>(false);
  const [bulkSpreadDeg, setBulkSpreadDeg] = useState<number>(0);
  const [bulkConverting, setBulkConverting] = useState<boolean>(false);
  const [bulkAssignScope, setBulkAssignScope] = useState<MotionAssignmentScope | 'none'>('none');

  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState<boolean>(false);

  const slotOptions = useMemo(() => {
    const primary = getSlotsForActorCategory(targetCategory, targetArchetype);
    const seen = new Set(primary.map((s) => s.slot));
    const secondary = STANDARD_MOTION_SLOTS.filter((s) => !seen.has(s.slot));
    return [...primary, ...secondary];
  }, [targetCategory, targetArchetype]);

  const applyClipSelection = (src: ParsedMotionSource, idx: number, useAutoGuess = autoCategorize) => {
    const diag = src.diagnostics[idx];
    const clipTitle = diag?.name || src.clips[idx]?.name || 'Mixamo Motion';
    const baseFileTitle = src.fileName.replace(/\.(fbx|glb|gltf)$/i, '').replace(/[_-]+/g, ' ').trim();
    const cleanTitle = /^mixamo\.com$/i.test(clipTitle.trim())
      ? baseFileTitle || 'Mixamo Motion'
      : clipTitle;
    // Always detect the matching action slot (walk, run, idle, jump, etc.) unless caller explicitly targeted a slot
    const guessedSlot: CustomClipSlot =
      initialSlot ?? suggestSlotForMotionClip(`${src.fileName} ${cleanTitle}`);
    const guessedCat: MotionLibraryCategory = useAutoGuess
      ? guessMotionCategory(`${src.fileName} ${cleanTitle}`, guessedSlot)
      : 'custom';
    setSelectedClipIdx(idx);
    setMoveName(cleanTitle);
    setSlot(guessedSlot);
    setCategory(guessedCat);
    setLoop(!isOneShotMotion(cleanTitle, guessedSlot));
    setUpperBodyFriendly(isUpperBodyFriendlyMotion(cleanTitle, guessedSlot));
  };

  useEffect(() => {
    if (
      mode === 'single' &&
      !source &&
      cachedInfo &&
      cachedInfo.animations.length > 0 &&
      selectedAsset
    ) {
      const embedded = parseMotionFromCachedGLTF(cachedInfo, selectedAsset.name);
      setSource(embedded);
      applyClipSelection(embedded, 0);
    }
  }, [mode, cachedInfo, selectedAsset, source]);

  const handleIncomingFiles = async (fileList: FileList | File[] | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    setError(null);

    // Check if user dropped a .json Motion Pack
    const jsonFile = files.find((f) => /\.json$/i.test(f.name));
    if (jsonFile && onImportBulkLibrary) {
      setLoading(true);
      try {
        const text = await jsonFile.text();
        const pack = parseMotionPackJson(text);
        onImportBulkLibrary(
          pack.presets,
          pack.sequences,
          `Imported pack "${pack.packName}" (${pack.presets.length} motions${
            pack.sequences.length > 0 ? `, ${pack.sequences.length} chains` : ''
          })`
        );
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to read Motion Pack JSON.');
      } finally {
        setLoading(false);
      }
      return;
    }

    const animFiles = files.filter((f) => /\.(fbx|glb|gltf)$/i.test(f.name));
    if (animFiles.length === 0) {
      setError('Please select Mixamo .fbx, .glb, .gltf, or Motion Pack .json files.');
      return;
    }

    // Auto-switch to Bulk Mode if user selected or dropped multiple files
    if ((animFiles.length > 1 || mode === 'bulk') && onImportBulkLibrary) {
      setMode('bulk');
      setLoading(true);
      setBulkProgress({ done: 0, total: animFiles.length, file: animFiles[0].name });
      try {
        const parsedBatch = await parseAndInspectBulkMotionFiles(
          animFiles,
          (done, total, file) => setBulkProgress({ done, total, file }),
          { autoCategorize }
        );
        setBulkItems((prev) => [...prev, ...parsedBatch]);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Bulk parse encountered an error.');
      } finally {
        setLoading(false);
        setBulkProgress(null);
      }
      return;
    }

    // Single file mode
    setLoading(true);
    try {
      const parsed = await parseMotionAssetFile(animFiles[0]);
      setSource(parsed);
      applyClipSelection(parsed, 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse animation file.');
    } finally {
      setLoading(false);
    }
  };

  const buildSinglePresetResult = () => {
    if (!source) return null;
    const result = convertClipToMotionPreset({
      source,
      clipIndex: selectedClipIdx,
      name: moveName,
      slot,
      category,
      targetKeyframes,
      loop,
      upperBodyFriendly,
      universalLibrary,
      lockForwardFacing,
      fitArmRestPose,
      armSpreadAdjustDeg,
      targetRig,
      targetCached: cachedInfo,
      targetBoneNames,
      targetHipsHeightRef,
      targetArchetype,
      targetCategory,
    });
    const note = result.warning
      ? `Imported "${result.preset.name}" (${result.matchedRoles} bones)`
      : `Loaded Mixamo "${result.preset.name}" (${result.preset.keyframes.length} keys)`;
    return { preset: result.preset, note };
  };

  const handleConfirmSingle = (assignAfter = false) => {
    if (!source) return;
    setError(null);
    try {
      const built = buildSinglePresetResult();
      if (!built) return;
      if (assignAfter && onImportAndAssignPreset) {
        onImportAndAssignPreset(built.preset, built.note);
      } else {
        onImportPreset(built.preset, built.note);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not convert animation clip.');
    }
  };

  const handleConfirmBulk = async () => {
    if (!onImportBulkLibrary) return;
    const chosen = bulkItems.filter((item) => item.selected && item.source && !item.error);
    if (chosen.length === 0) {
      setError('Select at least one valid animation to import.');
      return;
    }
    setError(null);
    setBulkConverting(true);
    try {
      const converted: CustomMotionPreset[] = [];
      for (let i = 0; i < chosen.length; i++) {
        const item = chosen[i];
        if (!item.source) continue;
        setBulkProgress({ done: i, total: chosen.length, file: item.name });
        await new Promise((r) => window.setTimeout(r, 0));
        const res = convertClipToMotionPreset({
          source: item.source,
          clipIndex: item.clipIndex,
          name: item.name,
          slot: item.slot,
          category: item.category,
          targetKeyframes: bulkKeyframes,
          loop: item.loop,
          upperBodyFriendly: item.upperBodyFriendly,
          universalLibrary: true,
          lockForwardFacing: bulkLockFacing,
          clampComfortBounds: true,
          fitArmRestPose: true,
          armSpreadAdjustDeg: bulkSpreadDeg,
          targetHipsHeightRef: 0.82,
          targetArchetype: 'humanoid',
          targetCategory: 'hero',
        });
        converted.push(res.preset);
      }
      onImportBulkLibrary(
        converted,
        undefined,
        `Imported ${converted.length} universal Mixamo motion${converted.length === 1 ? '' : 's'} into library`,
        bulkAssignScope
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk conversion failed.');
    } finally {
      setBulkConverting(false);
      setBulkProgress(null);
    }
  };

  const updateBulkItem = (id: string, patch: Partial<BulkMixamoReviewItem>) => {
    setBulkItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  };

  const selectedBulkCount = useMemo(
    () => bulkItems.filter((it) => it.selected && !it.error && it.source).length,
    [bulkItems]
  );

  const activeDiag = source?.diagnostics[selectedClipIdx];
  const mappedRoleCount = source ? Object.keys(source.skeletonInfo.autoBoneMap).length : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-6">
      <div
        className={`w-full ${
          mode === 'bulk' ? 'max-w-4xl' : 'max-w-2xl'
        } max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-[#171A23] border border-slate-200 dark:border-white/[0.1] shadow-2xl overflow-hidden text-slate-900 dark:text-white`}
      >
        {/* Header */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200/80 dark:border-white/[0.08]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[#7C5CFF]/15 text-[#7C5CFF] flex items-center justify-center shrink-0">
              {mode === 'bulk' ? <Layers size={16} /> : <Film size={16} />}
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold truncate">
                {mode === 'bulk'
                  ? 'Bulk Mixamo Library Importer'
                  : `Import Mixamo Motion · ${actorLabel}`}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-[#949BB0] truncate">
                {mode === 'bulk'
                  ? 'Drop a folder of Mixamo .fbx / .glb files — auto-retargeted for all SDF & GLB characters'
                  : 'Convert Mixamo .fbx or .glb animations into universal editable keyframes'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onImportBulkLibrary && (
              <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-[#12151E] border border-slate-200/80 dark:border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setMode('single')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                    mode === 'single'
                      ? 'bg-[#7C5CFF] text-white'
                      : 'text-slate-600 dark:text-[#949BB0] hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Single Clip
                </button>
                <button
                  type="button"
                  onClick={() => setMode('bulk')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                    mode === 'bulk'
                      ? 'bg-[#7C5CFF] text-white'
                      : 'text-slate-600 dark:text-[#949BB0] hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Bulk Library ({bulkItems.length})
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Mixamo importer"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1F2430]"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Hidden file inputs */}
          <input
            ref={fileInputRef}
            type="file"
            accept=".fbx,.glb,.gltf"
            multiple={Boolean(onImportBulkLibrary)}
            className="hidden"
            onChange={(e) => {
              void handleIncomingFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <input
            ref={bulkInputRef}
            type="file"
            accept=".fbx,.glb,.gltf"
            multiple
            className="hidden"
            onChange={(e) => {
              void handleIncomingFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <input
            ref={packInputRef}
            type="file"
            accept=".json"
            className="hidden"
            onChange={(e) => {
              void handleIncomingFiles(e.target.files);
              e.target.value = '';
            }}
          />

          {/* Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              void handleIncomingFiles(e.dataTransfer.files);
            }}
            className={`rounded-2xl border-2 border-dashed p-4 flex flex-col sm:flex-row items-center justify-between gap-3 transition-colors ${
              dragActive
                ? 'border-[#7C5CFF] bg-[#7C5CFF]/10'
                : 'border-slate-300 dark:border-white/[0.14] bg-slate-50 dark:bg-[#12151E]'
            }`}
          >
            <div className="space-y-0.5 text-center sm:text-left">
              <div className="text-xs font-bold">
                {mode === 'bulk'
                  ? 'Drop Multiple Mixamo .FBX / .GLB Files Here'
                  : source && source.format !== 'embedded'
                  ? `Loaded: ${source.fileName}`
                  : 'Drop Mixamo .FBX / .GLB Files (1 or Many)'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-[#949BB0]">
                Works with Mixamo &ldquo;Without Skin&rdquo; FBXs, full character FBXs, animated GLBs, or exported .JSON Motion Packs.
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 shrink-0">
              {onImportBulkLibrary && (
                <button
                  type="button"
                  disabled={loading || bulkConverting}
                  onClick={() => packInputRef.current?.click()}
                  className="px-3 py-2 rounded-xl bg-slate-200/80 dark:bg-[#1F2430] hover:bg-slate-300 dark:hover:bg-[#2A3142] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <FileJson size={13} className="text-[#06B6D4]" />
                  <span>Load Pack</span>
                </button>
              )}
              {mode === 'single' &&
                cachedInfo &&
                cachedInfo.animations.length > 0 &&
                selectedAsset &&
                source?.format !== 'embedded' && (
                  <button
                    type="button"
                    onClick={() => {
                      const emb = parseMotionFromCachedGLTF(cachedInfo, selectedAsset.name);
                      setSource(emb);
                      applyClipSelection(emb, 0);
                    }}
                    className="px-3 py-2 rounded-xl bg-slate-200/80 dark:bg-[#1F2430] hover:bg-slate-300 dark:hover:bg-[#2A3142] text-xs font-bold whitespace-nowrap"
                  >
                    Use GLB Clip
                  </button>
                )}
              <button
                type="button"
                disabled={loading || bulkConverting}
                onClick={() =>
                  mode === 'bulk'
                    ? bulkInputRef.current?.click()
                    : fileInputRef.current?.click()
                }
                className="px-3.5 py-2 rounded-xl bg-[#7C5CFF] hover:bg-[#6A48F5] text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                {mode === 'bulk' ? <FolderUp size={13} /> : <Upload size={13} />}
                <span>
                  {loading
                    ? 'Reading…'
                    : mode === 'bulk'
                    ? 'Select Files (.FBX / .GLB)'
                    : 'Choose .FBX / .GLB'}
                </span>
              </button>
            </div>
          </div>

          {bulkProgress && (
            <div className="rounded-xl border border-[#7C5CFF]/30 bg-[#7C5CFF]/8 px-3.5 py-2.5 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="truncate">
                  {bulkConverting ? 'Retargeting' : 'Scanning'}: {bulkProgress.file || 'Finishing…'}
                </span>
                <span className="font-mono tabular-nums shrink-0">
                  {bulkProgress.done} / {bulkProgress.total}
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-[#7C5CFF] transition-all duration-150"
                  style={{
                    width: `${Math.round(
                      (bulkProgress.done / Math.max(1, bulkProgress.total)) * 100
                    )}%`,
                  }}
                />
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-[#F2545B]/40 bg-[#F2545B]/10 px-3.5 py-2.5 text-xs text-[#DC2626] dark:text-[#FCA5A5] flex items-start gap-2">
              <AlertTriangle size={14} className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* BULK REVIEW TABLE */}
          {mode === 'bulk' && bulkItems.length > 0 && (
            <div className="space-y-3">
              {/* Batch controls bar */}
              <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50 dark:bg-[#12151E] p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      const allOn = selectedBulkCount === bulkItems.filter((i) => !i.error).length;
                      setBulkItems((prev) =>
                        prev.map((it) => (it.error ? it : { ...it, selected: !allOn }))
                      );
                    }}
                    className="font-bold text-[#7C5CFF] hover:underline"
                  >
                    {selectedBulkCount === bulkItems.filter((i) => !i.error).length
                      ? 'Unselect All'
                      : 'Select All Valid'}
                  </button>
                  <span className="text-slate-400">·</span>
                  <label className="inline-flex items-center gap-1.5 font-semibold">
                    <span className="text-slate-500 dark:text-[#949BB0]">Density</span>
                    <select
                      value={bulkKeyframes}
                      onChange={(e) => setBulkKeyframes(Number(e.target.value))}
                      className="px-2 py-1 rounded-lg bg-white dark:bg-[#1F2430] border border-slate-200/80 dark:border-white/[0.08] text-xs font-bold"
                    >
                      {KEYFRAME_DENSITIES.map((d) => (
                        <option key={d.count} value={d.count}>
                          {d.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                    <input
                      type="checkbox"
                      checked={bulkLockFacing}
                      onChange={(e) => setBulkLockFacing(e.target.checked)}
                      className="accent-[#7C5CFF]"
                    />
                    <span>Lock Forward Facing</span>
                  </label>
                  <label
                    className="inline-flex items-center gap-1.5 cursor-pointer font-semibold"
                    title="When off, imported Mixamo clips start in Uncategorized with no auto-assigned weapon/prop"
                  >
                    <input
                      type="checkbox"
                      checked={autoCategorize}
                      onChange={(e) => setAutoCategorize(e.target.checked)}
                      className="accent-[#7C5CFF]"
                    />
                    <span>Auto-Guess Category</span>
                  </label>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-slate-500 dark:text-[#949BB0]">
                    Arm Trim {bulkSpreadDeg > 0 ? '+' : ''}
                    {bulkSpreadDeg}°
                  </span>
                  <input
                    type="range"
                    min={-15}
                    max={25}
                    step={1}
                    value={bulkSpreadDeg}
                    onChange={(e) => setBulkSpreadDeg(Number(e.target.value))}
                    className="w-24 accent-[#7C5CFF]"
                  />
                  <label className="inline-flex items-center gap-1.5 font-semibold">
                    <span className="text-slate-500 dark:text-[#949BB0]">Assign Slots To</span>
                    <select
                      value={bulkAssignScope}
                      onChange={(e) =>
                        setBulkAssignScope(e.target.value as MotionAssignmentScope | 'none')
                      }
                      className="px-2 py-1 rounded-lg bg-white dark:bg-[#1F2430] border border-slate-200/80 dark:border-white/[0.08] text-xs font-bold"
                    >
                      <option value="none">Library Only (assign later)</option>
                      <option value="heroDefault">Replace Hero Defaults</option>
                      {selectedAsset && (
                        <option value="customAsset">
                          Replace {selectedAsset.name} Defaults
                        </option>
                      )}
                      <option value="allCharacters">Replace Everyone (Hero &amp; Cast)</option>
                    </select>
                  </label>
                  <button
                    type="button"
                    onClick={() => setBulkItems([])}
                    className="text-[11px] font-bold text-slate-400 hover:text-[#F2545B] ml-1"
                  >
                    Clear
                  </button>
                </div>
              </div>

              {/* Per-clip editable table */}
              <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.08] overflow-hidden">
                <div className="max-h-[42vh] overflow-y-auto divide-y divide-slate-200/70 dark:divide-white/[0.06]">
                  {bulkItems.map((item) => (
                    <div
                      key={item.id}
                      className={`p-2.5 flex flex-col sm:flex-row sm:items-center gap-2 text-xs ${
                        item.error
                          ? 'bg-[#F2545B]/5 opacity-75'
                          : item.selected
                          ? 'bg-white dark:bg-[#171A23]'
                          : 'bg-slate-50/70 dark:bg-[#12151E]/60 opacity-65'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <input
                          type="checkbox"
                          disabled={Boolean(item.error)}
                          checked={item.selected}
                          onChange={(e) => updateBulkItem(item.id, { selected: e.target.checked })}
                          className="accent-[#7C5CFF] w-4 h-4 shrink-0"
                        />
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <input
                            type="text"
                            disabled={Boolean(item.error)}
                            value={item.name}
                            onChange={(e) => updateBulkItem(item.id, { name: e.target.value })}
                            className="w-full px-2 py-1 rounded-lg bg-slate-100 dark:bg-[#1F2430] border border-transparent focus:border-[#7C5CFF] text-xs font-bold"
                          />
                          <div className="text-[10px] text-slate-500 dark:text-[#949BB0] truncate pl-0.5">
                            {item.error ? (
                              <span className="text-[#F2545B] font-semibold">{item.error}</span>
                            ) : (
                              <>
                                {item.duration}s · {item.matchedRoles} bones · arms {item.sourceArmAngleDeg}°
                                {item.warning ? ` · ${item.warning}` : ''}
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      {!item.error && (
                        <div className="flex flex-wrap items-center gap-1.5 pl-6 sm:pl-0 shrink-0">
                          <select
                            value={item.category}
                            onChange={(e) =>
                              updateBulkItem(item.id, {
                                category: e.target.value as MotionLibraryCategory,
                              })
                            }
                            aria-label="Category"
                            className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-[#1F2430] border border-slate-200/70 dark:border-white/[0.08] text-[11px] font-bold"
                          >
                            {MOTION_LIBRARY_CATEGORIES.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.label}
                              </option>
                            ))}
                          </select>

                          <select
                            value={item.slot}
                            onChange={(e) =>
                              updateBulkItem(item.id, {
                                slot: e.target.value as CustomClipSlot,
                              })
                            }
                            aria-label="Slot"
                            className="w-32 px-2 py-1 rounded-lg bg-slate-100 dark:bg-[#1F2430] border border-slate-200/70 dark:border-white/[0.08] text-[11px] font-semibold"
                          >
                            {slotOptions.map((opt) => (
                              <option key={opt.slot} value={opt.slot}>
                                {opt.label}
                              </option>
                            ))}
                          </select>

                          <button
                            type="button"
                            onClick={() => updateBulkItem(item.id, { loop: !item.loop })}
                            className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors ${
                              item.loop
                                ? 'border-[#20B46A]/40 bg-[#20B46A]/12 text-[#16A34A] dark:text-[#4ADE80]'
                                : 'border-slate-200 dark:border-white/10 text-slate-500 dark:text-[#949BB0]'
                            }`}
                          >
                            {item.loop ? 'Loop' : 'One-shot'}
                          </button>

                          <button
                            type="button"
                            title="Allow layering over walking/running legs"
                            onClick={() =>
                              updateBulkItem(item.id, {
                                upperBodyFriendly: !item.upperBodyFriendly,
                              })
                            }
                            className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors ${
                              item.upperBodyFriendly
                                ? 'border-[#06B6D4]/40 bg-[#06B6D4]/12 text-[#0891B2] dark:text-[#22D3EE]'
                                : 'border-slate-200 dark:border-white/10 text-slate-500 dark:text-[#949BB0]'
                            }`}
                          >
                            Upper
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* SINGLE CLIP FORM */}
          {mode === 'single' && source && (
            <>
              <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50 dark:bg-[#12151E] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <CheckCircle2 size={14} className="text-[#20B46A] shrink-0" />
                  <span className="font-semibold">
                    {source.format === 'embedded'
                      ? 'Embedded GLB Clip Source'
                      : `${source.format.toUpperCase()} Armature`}
                  </span>
                  <span className="text-slate-500 dark:text-[#949BB0]">
                    · {mappedRoleCount} humanoid roles mapped · Source arms{' '}
                    {Math.round(source.sourceArmAngleFromDownDeg)}°
                  </span>
                </div>
                {activeDiag && (
                  <span className="font-mono text-[11px] text-slate-600 dark:text-[#A5AEC4]">
                    {activeDiag.duration}s · {activeDiag.trackCount} tracks
                  </span>
                )}
              </div>

              {source.clips.length > 1 && (
                <div className="space-y-1">
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-[#A5AEC4]">
                    Animation Clip
                  </label>
                  <select
                    value={selectedClipIdx}
                    onChange={(e) => applyClipSelection(source, Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg bg-slate-100 dark:bg-[#1F2430] border border-slate-200/80 dark:border-white/[0.08] text-xs font-semibold"
                  >
                    {source.diagnostics.map((d, i) => (
                      <option key={`${d.name}_${i}`} value={i}>
                        {d.name} ({d.duration}s{d.hasMotion ? '' : ' · static'})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-[#A5AEC4]">
                    Move Name
                  </label>
                  <input
                    type="text"
                    value={moveName}
                    onChange={(e) => setMoveName(e.target.value)}
                    placeholder="e.g. Swagger Walk"
                    className="w-full px-3 py-2 rounded-lg bg-slate-100 dark:bg-[#1F2430] border border-slate-200/80 dark:border-white/[0.08] text-xs font-bold"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-[#A5AEC4]">
                    Library Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as MotionLibraryCategory)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-100 dark:bg-[#1F2430] border border-slate-200/80 dark:border-white/[0.08] text-xs font-semibold"
                  >
                    {MOTION_LIBRARY_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-[#A5AEC4]">
                    Action Slot
                  </label>
                  <select
                    value={slot}
                    onChange={(e) => setSlot(e.target.value as CustomClipSlot)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-100 dark:bg-[#1F2430] border border-slate-200/80 dark:border-white/[0.08] text-xs font-semibold"
                  >
                    {slotOptions.map((opt) => (
                      <option key={opt.slot} value={opt.slot}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-bold text-slate-600 dark:text-[#A5AEC4]">
                  <span>Timeline Keyframe Density</span>
                  <span>Preserves peaks &amp; contact poses</span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {KEYFRAME_DENSITIES.map((opt) => {
                    const active = targetKeyframes === opt.count;
                    return (
                      <button
                        key={opt.count}
                        type="button"
                        onClick={() => setTargetKeyframes(opt.count)}
                        className={`p-2 rounded-xl border text-left transition-colors ${
                          active
                            ? 'border-[#7C5CFF] bg-[#7C5CFF]/12 text-slate-900 dark:text-white'
                            : 'border-slate-200/80 dark:border-white/[0.08] bg-slate-50 dark:bg-[#12151E] text-slate-600 dark:text-[#949BB0]'
                        }`}
                      >
                        <div className="text-xs font-bold">{opt.label}</div>
                        <div className="text-[10px] opacity-80">{opt.hint}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50 dark:bg-[#12151E] p-3.5 space-y-3">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-semibold">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={universalLibrary}
                      onChange={(e) => setUniversalLibrary(e.target.checked)}
                      className="accent-[#7C5CFF] w-4 h-4"
                    />
                    <span>Universal Rig Fit (SDF + all GLBs)</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={loop}
                      onChange={(e) => setLoop(e.target.checked)}
                      className="accent-[#7C5CFF] w-4 h-4"
                    />
                    <span>Seamless Loop</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={fitArmRestPose}
                      onChange={(e) => setFitArmRestPose(e.target.checked)}
                      className="accent-[#7C5CFF] w-4 h-4"
                    />
                    <span>Auto-Fit T-Pose ↔ A-Pose Arms</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={upperBodyFriendly}
                      onChange={(e) => setUpperBodyFriendly(e.target.checked)}
                      className="accent-[#7C5CFF] w-4 h-4"
                    />
                    <span>Upper-Body Walk Blend</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={lockForwardFacing}
                      onChange={(e) => setLockForwardFacing(e.target.checked)}
                      className="accent-[#7C5CFF] w-4 h-4"
                    />
                    <span>Lock Forward Facing</span>
                  </label>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-semibold">
                    <span className="text-slate-600 dark:text-[#A5AEC4]">
                      Shoulder Width Trim (prevent hip clipping on stylized characters)
                    </span>
                    <span className="font-mono tabular-nums">
                      {armSpreadAdjustDeg > 0 ? '+' : ''}
                      {armSpreadAdjustDeg}°
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-25}
                    max={35}
                    step={1}
                    value={armSpreadAdjustDeg}
                    onChange={(e) => setArmSpreadAdjustDeg(Number(e.target.value))}
                    className="w-full accent-[#7C5CFF]"
                  />
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 flex items-center justify-between gap-2 px-5 py-3.5 border-t border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#12151E]">
          <span className="text-[11px] text-slate-500 dark:text-[#949BB0]">
            {mode === 'bulk'
              ? `${selectedBulkCount} motion${selectedBulkCount === 1 ? '' : 's'} ready · normalized for SDF & GLB rigs`
              : 'Universal normalization keeps arms clean across every character'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-[#A5AEC4] hover:bg-slate-200/70 dark:hover:bg-[#1F2430]"
            >
              Cancel
            </button>
            {mode === 'bulk' ? (
              <button
                type="button"
                disabled={selectedBulkCount === 0 || bulkConverting || loading}
                onClick={() => void handleConfirmBulk()}
                className="px-4 py-2 rounded-xl bg-[#7C5CFF] hover:bg-[#6A48F5] disabled:opacity-40 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
              >
                <Sparkles size={13} />
                <span>
                  {bulkConverting
                    ? 'Converting…'
                    : `Import ${selectedBulkCount} to Library`}
                </span>
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!source || loading}
                  onClick={() => handleConfirmSingle(false)}
                  className="px-3.5 py-2 rounded-xl bg-slate-200/90 dark:bg-[#1F2430] hover:bg-slate-300 dark:hover:bg-[#2A3142] disabled:opacity-40 text-slate-800 dark:text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Sparkles size={13} />
                  <span>Load onto Timeline</span>
                </button>
                {onImportAndAssignPreset && (
                  <button
                    type="button"
                    disabled={!source || loading}
                    onClick={() => handleConfirmSingle(true)}
                    className="px-4 py-2 rounded-xl bg-[#20B46A] hover:bg-[#1A9E5C] disabled:opacity-40 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
                  >
                    <CheckCircle2 size={13} />
                    <span>Load &amp; Assign…</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

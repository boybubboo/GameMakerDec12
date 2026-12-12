import React, { useMemo, useRef, useState } from 'react';
import {
  Archive,
  Box,
  CheckCircle2,
  ChevronRight,
  Copy,
  Download,
  FolderOpen,
  HardDrive,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { TemplateLibrary } from '../../data/registries';
import type { MakerStore } from '../../store/useMakerStore';
import type { GameProject, TemplateCategory } from '../../types/maker';
import { formatBytes } from '../../utils/vaults/assetVault';
import { projectToMakerFilename, type CompressedMakerResult } from '../../utils/storage/makerArchive';
import { AssetVaultModal } from './AssetVaultModal';
import {
  DrawnStudioBadgeIcon,
  EMBOSSED_PANEL_CLASS,
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_DARKER,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../world/DrawnWorldIcons';
import { formatRelativeTime, IconBadge, ThemeToggle } from '../ui/MakerUI';
import { SavePresetsModal } from './SavePresetsModal';
import { TemplateScenePreview } from '../world/TemplateScenePreview';

export const ProjectBrowser: React.FC<{ store: MakerStore }> = ({ store }) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [openModalVisible, setOpenModalVisible] = useState(false);
  const [exportModalProjectId, setExportModalProjectId] = useState<string | null>(null);
  const [exportIncludeAssets, setExportIncludeAssets] = useState(true);
  const [exportAuthor, setExportAuthor] = useState('');
  const [exporting, setExporting] = useState(false);
  const [lastExportResult, setLastExportResult] = useState<CompressedMakerResult | null>(null);
  const [templateFilter, setTemplateFilter] = useState<TemplateCategory>('all');

  const filteredTemplates = useMemo(() => {
    if (templateFilter === 'all') return TemplateLibrary;
    return TemplateLibrary.filter((tpl) => tpl.category === templateFilter);
  }, [templateFilter]);

  const exportTargetProject: GameProject | null = useMemo(() => {
    if (!exportModalProjectId) return null;
    return (
      store.projects.find((p) => p.id === exportModalProjectId) ?? store.projects[0] ?? null
    );
  }, [exportModalProjectId, store.projects]);

  const openExportModal = (projectId: string) => {
    setExportModalProjectId(projectId);
    setLastExportResult(null);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const res = await store.importProjectFile(file);
    if (!res.ok) {
      setImportError(res.error ?? 'Could not open that file.');
    } else {
      setImportError(null);
      setOpenModalVisible(false);
    }
  };

  const handleRunCompressedExport = async () => {
    if (!exportTargetProject) return;
    setExporting(true);
    try {
      const result = await store.exportCompressedMakerFile(exportTargetProject, {
        includeAssets: exportIncludeAssets,
        sharedBy: exportAuthor.trim() || undefined,
      });
      setLastExportResult(result);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="h-dvh w-full overflow-y-auto md:overflow-hidden flex flex-col bg-[#B7D0B2] dark:bg-[#0A160E] text-slate-900 dark:text-[#F4EFE4] transition-colors">
      <div className="w-full max-w-[1920px] mx-auto flex-1 md:min-h-0 flex flex-col px-3 sm:px-7 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.875rem,env(safe-area-inset-bottom))] gap-3 sm:gap-3.5">
        {/* Top Bar */}
        <header className={`shrink-0 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 px-3 sm:px-4 py-2 sm:py-2.5 rounded-2xl ${EMBOSSED_PANEL_CLASS}`}>
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#F3C454] border-[3px] border-[#2F503B] text-[#171C18] flex items-center justify-center shadow-[inset_0_2px_0_rgba(255,255,255,0.7),0_3px_0_rgba(10,20,14,0.45)] shrink-0">
              <DrawnStudioBadgeIcon size={22} />
            </div>
            <h1 className="text-lg sm:text-2xl font-black tracking-tight whitespace-nowrap shrink-0">
              Maker
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
            <ThemeToggle theme={store.theme} onChange={store.setTheme} />

            <button
              type="button"
              onClick={() => store.setShowingPresets(true)}
              className={`inline-flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-2 rounded-xl text-xs whitespace-nowrap shrink-0 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
            >
              <Save size={14} className="text-[#2BB673]" />
              <span>Presets ({store.savedPresets.length})</span>
            </button>

            <button
              type="button"
              onClick={() => store.setShowingAssetVault(true)}
              className={`inline-flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-2 rounded-xl text-xs whitespace-nowrap shrink-0 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
            >
              <Box size={14} className="text-[#F3C454]" />
              <span>3D Assets ({store.customAssets.length})</span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".maker,.zip,.json,.txt"
              className="hidden"
              onChange={(e) => void handleFileChange(e)}
            />
            <button
              type="button"
              onClick={() => setOpenModalVisible(true)}
              title="Open a saved world or load a .maker / .zip / .json file"
              className={`inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-xl text-xs whitespace-nowrap shrink-0 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
            >
              <FolderOpen size={15} strokeWidth={2.5} />
              <span>
                Open{store.projects.length > 0 ? ` (${store.projects.length})` : ''}
              </span>
            </button>
          </div>
        </header>

        {importError && (
          <div className="shrink-0 p-3 rounded-2xl bg-[#F2545B]/12 border border-[#F2545B]/30 text-xs font-semibold text-[#F2545B] flex items-center justify-between">
            <span>{importError}</span>
            <button
              type="button"
              onClick={() => setImportError(null)}
              className="underline font-bold"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Visual-First World & Game Launcher (1-col scroll on iPhone, 2x2 grid on tablet/desktop) */}
        <section className="flex-1 md:min-h-0 flex flex-col gap-3">
          <div className="shrink-0 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
            <h2 className="text-base sm:text-xl font-black tracking-tight text-balance">
              Pick a world to play &amp; build
            </h2>

            <div className="inline-flex items-center gap-1 p-1 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] overflow-x-auto max-w-full">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'worlds', label: 'Worlds' },
                  { id: 'stories', label: 'Stories' },
                  { id: 'vehicles', label: 'Vehicles' },
                ] as const
              ).map((tab) => {
                const active = templateFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setTemplateFilter(tab.id)}
                    className={`px-2.5 sm:px-3 py-1.5 rounded-xl text-xs whitespace-nowrap shrink-0 ${EMBOSSED_TAB_BASE} ${
                      active ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex-1 md:min-h-0 grid grid-cols-1 md:grid-cols-2 md:grid-rows-2 gap-3 sm:gap-4">
            {filteredTemplates.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => store.createProject(tpl.name, tpl)}
                aria-label={`${tpl.name}: ${tpl.blurb}`}
                className="group relative w-full min-h-[136px] md:min-h-0 md:h-full rounded-2xl overflow-hidden flex flex-row items-stretch text-left border-[3px] border-[#386047] bg-[#0D1810] shadow-[inset_0_2px_0_rgba(255,255,255,0.14),0_5px_0_rgba(8,17,11,0.58)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#F3C454] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#F3C454]/70"
              >
                {/* Full-height Square Framed Artwork */}
                <div className="relative w-[38%] sm:w-auto sm:h-full sm:aspect-square max-w-[54%] shrink-0 overflow-hidden bg-[#0D1810]">
                  <TemplateScenePreview template={tpl} />
                </div>

                {/* Title & Description Panel */}
                <div className="flex-1 min-w-0 px-3.5 sm:px-5 lg:px-7 py-3 sm:py-4 lg:py-6 flex flex-col justify-between bg-[#14251B] border-l-[3px] border-[#2E523B]">
                  <div className="min-h-0 overflow-hidden">
                    <h3 className="text-lg sm:text-2xl lg:text-3xl font-black tracking-tight text-[#FBE69A] group-hover:text-[#FFF5C8] transition-colors leading-tight">
                      {tpl.name}
                    </h3>
                    <p className="mt-1.5 sm:mt-2 text-xs sm:text-sm lg:text-[15px] leading-relaxed font-medium text-[#C8DCD0] line-clamp-3 sm:line-clamp-4">
                      {tpl.blurb}
                    </p>
                  </div>

                  <div className="pt-2 flex items-center justify-between gap-2 text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[#F3C454] group-hover:text-[#FFF1AC] transition-colors">
                    <span>Play &amp; Build</span>
                    <ChevronRight
                      size={20}
                      strokeWidth={2.8}
                      className="shrink-0 group-hover:translate-x-1 transition-transform duration-200"
                    />
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* Quiet Footer */}
        <footer className="shrink-0 flex items-center gap-2 text-xs text-slate-600 dark:text-[#7E9486]">
          <HardDrive size={13} className="shrink-0" />
          <span className="truncate">
            Worlds save automatically in your browser. Click Open at the top anytime to load saved worlds or import a file.
          </span>
        </footer>
      </div>

      {/* Open Saved Worlds & File Loader Modal */}
      {openModalVisible && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setOpenModalVisible(false)}
        >
          <div
            className={`w-full max-w-2xl rounded-3xl shadow-2xl overflow-hidden ${EMBOSSED_PANEL_CLASS}`}
            onClick={(e) => e.stopPropagation()}
          >
            <header className="px-5 py-4 bg-[#D3E3D0] dark:bg-[#111F16] border-b-2 border-[#365B43] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#F3C454] border-2 border-[#2F503B] text-[#171C18] flex items-center justify-center shrink-0">
                  <FolderOpen size={17} />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-extrabold truncate">Open Saved World</h2>
                  <p className="text-[11px] text-slate-600 dark:text-[#9CB0A3] truncate tabular-nums">
                    {store.projects.length} saved in this browser
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs whitespace-nowrap shrink-0 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
                >
                  <Upload size={14} />
                  <span>Load File</span>
                </button>
                <button
                  type="button"
                  onClick={() => setOpenModalVisible(false)}
                  aria-label="Close saved worlds"
                  className={`p-2 rounded-xl ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARKER}`}
                >
                  <X size={16} />
                </button>
              </div>
            </header>

            <div className="p-5 max-h-[68vh] overflow-y-auto maker-scroll">
              {store.projects.length === 0 ? (
                <div className="py-10 px-4 text-center space-y-2">
                  <p className="text-sm font-extrabold">No saved worlds yet</p>
                  <p className="text-xs text-slate-600 dark:text-[#9CB0A3]">
                    Click any world picture on the front screen to start building, or load a .maker / .zip / .json file above.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {store.projects.map((project) => {
                    const firstBiome = project.levels[0]?.biome ?? 'meadow';
                    return (
                      <div
                        key={project.id}
                        onClick={() => {
                          setOpenModalVisible(false);
                          store.openProject(project.id);
                        }}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            setOpenModalVisible(false);
                            store.openProject(project.id);
                          }
                        }}
                        className="group rounded-2xl p-4 flex flex-col justify-between gap-3 text-left bg-[#D9E7D6] dark:bg-[#101D15] border-2 border-[#365B43] hover:border-[#F3C454] transition-colors cursor-pointer"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <IconBadge symbol={project.symbol} tint={project.colorHex} size={42} />
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              title="Export compressed .maker backup"
                              onClick={(e) => {
                                e.stopPropagation();
                                setOpenModalVisible(false);
                                openExportModal(project.id);
                              }}
                              className="p-1.5 rounded-lg text-slate-500 dark:text-[#8FA597] hover:text-[#1D7F4F] dark:hover:text-[#F3C454] hover:bg-black/5 dark:hover:bg-white/5"
                            >
                              <Archive size={14} />
                            </button>
                            <button
                              type="button"
                              title="Make a copy"
                              onClick={(e) => {
                                e.stopPropagation();
                                store.duplicateProject(project.id);
                              }}
                              className="p-1.5 rounded-lg text-slate-500 dark:text-[#8FA597] hover:text-slate-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/5"
                            >
                              <Copy size={14} />
                            </button>
                            <button
                              type="button"
                              title="Delete world"
                              onClick={(e) => {
                                e.stopPropagation();
                                store.deleteProject(project.id);
                              }}
                              className="p-1.5 rounded-lg text-slate-500 dark:text-[#8FA597] hover:text-[#F2545B] hover:bg-[#F2545B]/10"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>

                        <div className="space-y-1">
                          <h3 className="text-base font-extrabold line-clamp-1 group-hover:text-[#1D7F4F] dark:group-hover:text-[#F3C454] transition-colors">
                            {project.name}
                          </h3>
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-[#9CB0A3] capitalize tabular-nums">
                            <span>
                              {project.levels.length} level{project.levels.length === 1 ? '' : 's'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{firstBiome}</span>
                            <span aria-hidden="true">·</span>
                            <span className="normal-case">
                              {project.sharedBy
                                ? `From ${project.sharedBy}`
                                : formatRelativeTime(project.updatedAt)}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Compressed .maker Export Modal */}
      {exportTargetProject && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className={`w-full max-w-md rounded-2xl shadow-2xl overflow-hidden ${EMBOSSED_PANEL_CLASS}`}>
            <header className="px-5 py-4 bg-[#D3E3D0] dark:bg-[#111F16] border-b-2 border-[#365B43] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#F3C454] border-2 border-[#2F503B] text-[#171C18] flex items-center justify-center shrink-0">
                  <Archive size={17} />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-extrabold truncate">Export Compressed .maker</h2>
                  <p className="text-[11px] text-slate-600 dark:text-[#9CB0A3] truncate">
                    Compact gzip archive for sharing or local backup
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setExportModalProjectId(null)}
                aria-label="Close export modal"
                className={`p-2 rounded-xl ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARKER}`}
              >
                <X size={16} />
              </button>
            </header>

            <div className="p-5 space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 dark:text-[#CBE0D2]">
                  Project to export
                </label>
                <select
                  value={exportTargetProject.id}
                  onChange={(e) => {
                    setExportModalProjectId(e.target.value);
                    setLastExportResult(null);
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-bold focus:outline-none focus:border-[#F3C454]"
                >
                  {store.projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.levels.length} level{p.levels.length === 1 ? '' : 's'})
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-[#949BB0] tabular-nums pt-0.5">
                  <span>
                    {exportTargetProject.levels.length} level
                    {exportTargetProject.levels.length === 1 ? '' : 's'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {exportTargetProject.levels.reduce((s, l) => s + l.entities.length, 0)} entities
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono truncate">
                    {projectToMakerFilename(exportTargetProject.name)}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 dark:text-[#CBE0D2]">
                  Creator or backup label (optional)
                </label>
                <input
                  type="text"
                  value={exportAuthor}
                  onChange={(e) => setExportAuthor(e.target.value)}
                  placeholder="e.g. Matt · v1 backup"
                  className="w-full px-3 py-2 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-semibold focus:outline-none focus:border-[#F3C454]"
                />
              </div>

              <label className="flex items-center justify-between gap-3 py-2.5 px-3 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-semibold cursor-pointer">
                <span>Include custom 3D `.glb` models &amp; textures</span>
                <input
                  type="checkbox"
                  checked={exportIncludeAssets}
                  onChange={(e) => setExportIncludeAssets(e.target.checked)}
                  className="accent-[#2BB673] w-4 h-4 shrink-0"
                />
              </label>

              {lastExportResult && (
                <div className="p-3 rounded-xl bg-[#20B46A]/12 border-2 border-[#264733] text-xs space-y-1">
                  <div className="flex items-center gap-1.5 font-extrabold text-[#20B46A]">
                    <CheckCircle2 size={14} />
                    <span>Exported {lastExportResult.filename}</span>
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-[#A3ACBF] font-mono tabular-nums">
                    {formatBytes(lastExportResult.rawBytes)} →{' '}
                    {formatBytes(lastExportResult.compressedBytes)}
                    {lastExportResult.compressed && lastExportResult.rawBytes > 0
                      ? ` (${Math.max(
                          0,
                          Math.round(
                            (1 - lastExportResult.compressedBytes / lastExportResult.rawBytes) * 100
                          )
                        )}% smaller)`
                      : ''}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setExportModalProjectId(null)}
                  className={`px-4 py-2 rounded-xl text-xs ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARKER}`}
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={exporting}
                  onClick={() => void handleRunCompressedExport()}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs disabled:opacity-50 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
                >
                  <Download size={14} />
                  <span>{exporting ? 'Compressing…' : 'Download .maker'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {store.showingAssetVault && (
        <AssetVaultModal
          store={store}
          onClose={() => store.setShowingAssetVault(false)}
        />
      )}

      {store.showingPresets && (
        <SavePresetsModal
          store={store}
          onClose={() => store.setShowingPresets(false)}
        />
      )}
    </div>
  );
};

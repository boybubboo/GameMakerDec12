import React, { Profiler, useEffect, useRef, useState } from 'react';
import {
  Box,
  ChevronDown,
  ChevronLeft,
  Clapperboard,
  CloudSun,
  FileArchive,
  Film,
  Layers,
  Lightbulb,
  Mountain,
  Paintbrush,
  Redo2,
  Save,
  Settings,
  Shapes,
  Sparkles,
  Sprout,
  Sun,
  Trees,
  Undo2,
  User,
  Wand2,
} from 'lucide-react';
import type { MakerStore } from '../../store/useMakerStore';
import type { StageTab } from '../../types/maker';
import { PlayModeView } from '../play/PlayModeView';
import { AudioStage } from '../stages/AudioStage';
import { CastStage } from '../stages/CastStage';
import { InterfaceStage } from '../stages/InterfaceStage';
import { LogicStage } from '../stages/LogicStage';
import { MotionStage } from '../stages/MotionStage';
import { ParticleStudioStage } from '../stages/ParticleStudioStage';
import { PublishModal } from '../stages/PublishStage';
import { WorldStage } from '../stages/WorldStage';
import { AtmosphereDrawer } from '../world/AtmosphereDrawer';
import { CanopyEngineModal } from '../world/CanopyEngineModal';
import { CharacterMakerModal } from '../world/CharacterMakerModal';
import { ObjectMakerModal } from '../world/ObjectMakerModal';
import { PlantMakerModal } from '../world/PlantMakerModal';
import { TextureStudioModal } from '../world/TextureStudioModal';
import { VertexPaintModal } from '../world/VertexPaintModal';
import { AssetVaultModal } from './AssetVaultModal';
import { EntityAttributeModal } from '../logic/EntityAttributeModal';
import { ExportProjectZipModal } from './ExportProjectZipModal';
import { MakerIcon } from '../ui/IconMap';
import { IdeasModal } from './IdeasModal';
import { MakerBrandLogo } from '../ui/MakerBrandLogo';
import { ThemeToggle } from '../ui/MakerUI';
import { MonsterBuilderModal } from '../character/MonsterBuilderModal';
import { PersistentMinimapHUD } from '../interface/PersistentMinimapHUD';
import { PostProcessingMenuModal } from '../world/PostProcessingMenuModal';
import { SavePresetsModal } from './SavePresetsModal';
import {
  detectTimeOfDayPreset,
  SkyboxLightingEditorModal,
  TimeOfDayIcon,
} from '../world/SkyboxLightingEditorModal';
import { StoryDirectorModal } from '../logic/StoryDirectorModal';
import { TerrainEditorModal } from '../world/TerrainEditorModal';
import { ContextualAiModal } from '../ai/ContextualAiModal';
import {
  setContextualAiPanelOpen,
  toggleContextualAiPanel,
  useContextualAiPanelState,
} from '../../ai/studioBridge';
import { useHintsEnabled } from '../../utils/storage/editorPrefs';
import {
  onEditorProfilerRender,
  useEditorResourceMonitor,
} from '../../utils/runtime/resourceMonitor';

import {
  DrawnAudioIcon,
  DrawnCastIcon,
  DrawnInterfaceIcon,
  DrawnLogicIcon,
  DrawnMotionIcon,
  DrawnRocketPlayIcon,
  DrawnWorldIcon,
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
  type DrawnIconProps,
} from '../world/DrawnWorldIcons';

const PRIMARY_STAGE_TABS: {
  id: StageTab;
  step: number;
  title: string;
  subtitle: string;
  symbol: string;
  accent: string;
  DrawnIcon: React.FC<DrawnIconProps>;
}[] = [
  { id: 'world', step: 1, title: 'World', subtitle: 'Paint the land', symbol: 'map.fill', accent: '#F3C454', DrawnIcon: DrawnWorldIcon },
  { id: 'cast', step: 2, title: 'Cast', subtitle: 'Meet your cast', symbol: 'person.2.fill', accent: '#F3C454', DrawnIcon: DrawnCastIcon },
  { id: 'motion', step: 3, title: 'Motion', subtitle: 'Move & dance', symbol: 'motion.studio', accent: '#F3C454', DrawnIcon: DrawnMotionIcon },
  { id: 'logic', step: 4, title: 'Rules', subtitle: 'Game rules', symbol: 'arrow.triangle.branch', accent: '#F3C454', DrawnIcon: DrawnLogicIcon },
];

const POLISH_STAGE_TABS: {
  id: StageTab;
  title: string;
  subtitle: string;
  accent: string;
  Icon: React.FC<{ size?: number; className?: string }>;
}[] = [
  { id: 'audio', title: 'Sound', subtitle: 'SFX & music', accent: '#F3C454', Icon: DrawnAudioIcon },
  { id: 'interface', title: 'Screen', subtitle: 'Hearts & HUD', accent: '#F3C454', Icon: DrawnInterfaceIcon },
  { id: 'vfx', title: 'Magic', subtitle: 'VFX & particles', accent: '#38BDF8', Icon: Sparkles },
];

const AUTO_SAVE_META_DEBOUNCE_MS = 2500;
const EDITOR_AUTOSAVE_META_KEY = 'maker.autosave.meta.v1';

export const EditorShell: React.FC<{ store: MakerStore }> = ({ store }) => {
  const { currentProject, currentLevel } = store;
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [settingsMenuOpen, setSettingsMenuOpen] = useState(false);
  const [createMenuPos, setCreateMenuPos] = useState<{ top: number; right: number }>({
    top: 96,
    right: 16,
  });
  const [settingsMenuPos, setSettingsMenuPos] = useState<{ top: number; right: number }>({
    top: 96,
    right: 16,
  });
  const createButtonRef = useRef<HTMLButtonElement | null>(null);
  const settingsButtonRef = useRef<HTMLButtonElement | null>(null);
  const [showingExportZip, setShowingExportZip] = useState(false);
  const [hintsEnabled, setHintsEnabled] = useHintsEnabled();
  const aiPanelState = useContextualAiPanelState();

  const computeMenuPos = (btn: HTMLButtonElement | null, menuWidth: number) => {
    if (!btn || typeof window === 'undefined') {
      return { top: 96, right: 16 };
    }
    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const rawRight = Math.max(8, vw - rect.right);
    const clampedRight = Math.min(rawRight, Math.max(8, vw - menuWidth - 8));
    return {
      top: Math.round(rect.bottom + 8),
      right: Math.round(clampedRight),
    };
  };

  useEffect(() => {
    if (!createMenuOpen && !settingsMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCreateMenuOpen(false);
        setSettingsMenuOpen(false);
      }
    };
    const onResize = () => {
      if (createMenuOpen) setCreateMenuPos(computeMenuPos(createButtonRef.current, 272));
      if (settingsMenuOpen) setSettingsMenuPos(computeMenuPos(settingsButtonRef.current, 288));
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
    };
  }, [createMenuOpen, settingsMenuOpen]);

  const lastMetaSigRef = useRef<string>('');
  const autoSaveTimerRef = useRef<number | null>(null);

  useEditorResourceMonitor({
    stage: store.selectedTab,
    projectId: currentProject?.id ?? null,
  });

  // Lightweight debounced session metadata marker (full project persistence runs asynchronously in useMakerStore)
  useEffect(() => {
    if (!currentProject) {
      lastMetaSigRef.current = '';
      return;
    }

    const levelId = currentLevel?.id ?? null;
    const tab = store.selectedTab;
    const projectId = currentProject.id;
    const sig = `${projectId}:${levelId ?? ''}:${tab}`;
    if (lastMetaSigRef.current === sig) return;
    lastMetaSigRef.current = sig;

    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
    }

    autoSaveTimerRef.current = window.setTimeout(() => {
      autoSaveTimerRef.current = null;
      try {
        localStorage.setItem(
          EDITOR_AUTOSAVE_META_KEY,
          JSON.stringify({
            projectId,
            levelId,
            tab,
            savedAt: new Date().toISOString(),
          })
        );
      } catch {
        // ignore localStorage quota errors
      }
    }, AUTO_SAVE_META_DEBOUNCE_MS);

    return () => {
      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
    };
  }, [currentProject?.id, currentLevel?.id, store.selectedTab]);

  if (!currentProject) return null;

  const activeTimePreset = currentLevel ? detectTimeOfDayPreset(currentLevel) : 'noon';
  const hasBlockingPublishIssue = store.issues.some((i) => i.isBlocking);
  const isMinimalDemoHud = Boolean(
    currentLevel?.minimalPlayControlsOnly && currentLevel?.name !== 'Maplebrook Hollow'
  );

  return (
    <div className="h-dvh min-h-0 flex flex-col bg-[#B7D0B2] dark:bg-[#0A160E] text-slate-900 dark:text-[#F4EFE4] overflow-hidden transition-colors">
      {/* Studio Header: Brand + Bold-Bordered Stage Tabs + Actions */}
      <Profiler id="EditorShell.Header" onRender={onEditorProfilerRender}>
        <header className="shrink-0 bg-[#AFC9AA] dark:bg-[#0A160E] border-b-[3px] border-[#365B43] pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] sm:px-4 pt-[max(0.45rem,env(safe-area-inset-top))] pb-2 sm:py-3.5 flex items-center justify-between gap-2 sm:gap-3 z-30 overflow-hidden">
          {/* Left: Maker Brand Crest + Always-Accessible Back + Project Title */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0 min-w-0">
            <button
              type="button"
              onClick={() => store.closeProject()}
              title="Maker — Back to all games"
              aria-label="Maker — Back to all games"
              className="group shrink-0 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F3C454] transition-transform duration-150 hover:-translate-y-0.5 active:translate-y-0"
            >
              <MakerBrandLogo
                size="editor"
                className="group-hover:border-[#F3C454] transition-colors"
              />
            </button>

            <button
              type="button"
              onClick={() => store.closeProject()}
              title="Back to all games"
              aria-label="Back to all games"
              className={`h-10 sm:h-11 px-2.5 sm:px-3 rounded-2xl inline-flex items-center gap-1.5 text-xs shrink-0 whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
            >
              <ChevronLeft size={16} strokeWidth={2.6} />
              <span className="hidden 2xl:inline">Games</span>
            </button>

            <div className="hidden xl:flex flex-col min-w-0">
              <div className="text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454] leading-none">
                Your Studio
              </div>
              <h1 className="text-sm sm:text-base font-display font-extrabold tracking-tight text-slate-900 dark:text-[#F7F3E9] truncate max-w-[140px] leading-tight mt-0.5">
                {currentProject.name}
              </h1>
            </div>
          </div>

          {/* Center Scrollable Strip: Stage Tabs + Create + Utility Buttons (All Reachable on iPhone) */}
          <div className="flex-1 min-w-0 flex items-center lg:justify-between gap-2 overflow-x-auto overflow-y-hidden py-0.5 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
            <nav
              aria-label="Editor Stages"
              className="flex items-center justify-start lg:justify-center lg:mx-auto gap-2 sm:gap-3 shrink-0"
            >
              {/* Primary 1-2-3-4 Story Build Steps */}
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                {PRIMARY_STAGE_TABS.map((tab) => {
                  const active = store.selectedTab === tab.id;
                  const DrawnIcon = tab.DrawnIcon;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => store.setSelectedTab(tab.id)}
                      title={`${tab.step}. ${tab.title} — ${tab.subtitle}`}
                      className={`relative h-[52px] sm:h-[68px] lg:h-[74px] min-w-[62px] sm:min-w-[78px] lg:min-w-[92px] px-2.5 sm:px-3.5 lg:px-4 rounded-2xl flex flex-col items-center justify-center gap-0.5 sm:gap-1 text-center shrink-0 whitespace-nowrap ${EMBOSSED_TAB_BASE} ${
                        active ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                      }`}
                    >
                      <span
                        className={`hidden sm:inline-flex absolute top-1.5 left-1.5 w-4 h-4 rounded-md text-[9px] font-black items-center justify-center leading-none ${
                          active
                            ? 'bg-[#171C18] text-[#F3C454]'
                            : 'bg-[#0B1710]/60 text-[#F3C454]/90 border border-[#365B43]'
                        }`}
                      >
                        {tab.step}
                      </span>
                      <DrawnIcon
                        size={22}
                        className={active ? 'text-[#171C18] shrink-0' : 'text-[#D99B26] dark:text-[#F3C454] shrink-0'}
                      />
                      <span
                        className={`text-[11px] sm:text-xs lg:text-[13px] leading-none uppercase tracking-wider ${
                          active ? 'font-black' : 'font-extrabold'
                        }`}
                      >
                        {tab.title}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Recessed Hardware "Studio FX Bay": Sound, Screen & Magic */}
              <div
                aria-label="Polish Studios"
                className="flex items-center gap-1 sm:gap-1.5 p-1 sm:p-1.5 rounded-2xl bg-[#9AB695] dark:bg-[#060E09] border-2 border-[#365B43] shadow-[inset_0_2px_4px_rgba(0,0,0,0.28)] shrink-0"
              >
                {POLISH_STAGE_TABS.map((tab) => {
                  const active = store.selectedTab === tab.id;
                  const TabIcon = tab.Icon;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => store.setSelectedTab(tab.id)}
                      title={`${tab.title} — ${tab.subtitle}`}
                      className={`h-[44px] sm:h-[56px] lg:h-[60px] min-w-[54px] sm:min-w-[66px] lg:min-w-[74px] px-2 sm:px-3 rounded-xl flex flex-col items-center justify-center gap-0.5 text-center shrink-0 whitespace-nowrap ${EMBOSSED_TAB_BASE} ${
                        active ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                      }`}
                    >
                      <TabIcon
                        size={18}
                        className={active ? 'text-[#171C18] shrink-0' : 'text-[#D99B26] dark:text-[#F3C454] shrink-0'}
                      />
                      <span
                        className={`text-[10px] sm:text-[11px] leading-none uppercase tracking-wide ${
                          active ? 'font-black' : 'font-extrabold'
                        }`}
                      >
                        {tab.title}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Create Workshop Dropdown (Makers & Tools) */}
              <div className="relative shrink-0">
                <button
                  ref={createButtonRef}
                  type="button"
                  aria-expanded={createMenuOpen}
                  aria-haspopup="menu"
                  onClick={() => {
                    const next = !createMenuOpen;
                    if (next) {
                      setCreateMenuPos(computeMenuPos(createButtonRef.current, 272));
                    }
                    setCreateMenuOpen(next);
                    setSettingsMenuOpen(false);
                  }}
                  title="Open Maker Studios (Buildings, Characters, Creatures, Trees, Objects)"
                  className={`h-[52px] sm:h-[68px] lg:h-[74px] min-w-[64px] sm:min-w-[76px] lg:min-w-[88px] px-2.5 sm:px-3.5 lg:px-4 rounded-2xl flex flex-col items-center justify-center gap-0.5 sm:gap-1 text-center whitespace-nowrap ${EMBOSSED_TAB_BASE} ${
                    createMenuOpen ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_GREEN
                  }`}
                >
                  <Wand2 size={21} className={createMenuOpen ? 'text-[#171C18]' : 'text-white'} />
                  <span className="inline-flex items-center gap-0.5 sm:gap-1 text-[11px] sm:text-xs lg:text-[13px] font-black uppercase tracking-wider leading-none">
                    <span>Makers</span>
                    <ChevronDown size={11} />
                  </span>
                </button>
              </div>
            </nav>

            {/* Studio Utility Tools (Scrollable with tabs on iPhone so none are lost, right-aligned on desktop) */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 pr-0.5">
              {/* AI Helper */}
              <button
                type="button"
                onClick={() => toggleContextualAiPanel()}
                title="AI Helper"
                aria-label="Toggle AI Helper"
                aria-pressed={aiPanelState.isOpen}
                className={`h-10 inline-flex items-center gap-1.5 px-2.5 sm:px-3 rounded-2xl text-xs whitespace-nowrap shrink-0 ${EMBOSSED_TAB_BASE} ${
                  aiPanelState.isOpen ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                }`}
              >
                <Sparkles size={15} className={aiPanelState.isOpen ? 'text-[#171C18]' : 'text-[#D99B26] dark:text-[#F3C454]'} />
                <span className="hidden xl:inline">AI</span>
              </button>

              {/* Undo / Redo Group */}
              <div className={`inline-flex items-center h-10 rounded-2xl p-0.5 shrink-0 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}>
                <button
                  type="button"
                  disabled={!store.canUndo}
                  onClick={() => store.undo()}
                  title={store.canUndo ? `Undo ${store.undoLabel}` : 'Undo'}
                  aria-label="Undo"
                  className="w-8 h-full rounded-xl flex items-center justify-center disabled:opacity-35 text-slate-700 dark:text-[#E5E0D3] hover:bg-white dark:hover:bg-[#23352B] transition-colors"
                >
                  <Undo2 size={15} />
                </button>
                <button
                  type="button"
                  disabled={!store.canRedo}
                  onClick={() => store.redo()}
                  title="Redo"
                  aria-label="Redo"
                  className="w-8 h-full rounded-xl flex items-center justify-center disabled:opacity-35 text-slate-700 dark:text-[#E5E0D3] hover:bg-white dark:hover:bg-[#23352B] transition-colors"
                >
                  <Redo2 size={15} />
                </button>
              </div>

              {/* Settings & Project Menu */}
              <div className="relative">
                <button
                  ref={settingsButtonRef}
                  type="button"
                  onClick={() => {
                    const next = !settingsMenuOpen;
                    if (next) {
                      setSettingsMenuPos(computeMenuPos(settingsButtonRef.current, 288));
                    }
                    setSettingsMenuOpen(next);
                    setCreateMenuOpen(false);
                  }}
                  aria-expanded={settingsMenuOpen}
                  aria-haspopup="menu"
                  title="Studio Settings, Theme, Hints & Project Tools"
                  className={`h-10 inline-flex items-center gap-1.5 px-2.5 sm:px-3 rounded-2xl text-xs whitespace-nowrap shrink-0 ${EMBOSSED_TAB_BASE} ${
                    settingsMenuOpen ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                  }`}
                >
                  <Settings size={15} />
                  <span className="hidden 2xl:inline">Settings</span>
                </button>
              </div>

              {/* Publish */}
              <button
                type="button"
                onClick={() => store.setShowingPublish(true)}
                title="Publish & Share Game"
                className={`relative h-10 inline-flex items-center gap-1.5 px-2.5 sm:px-3 rounded-2xl text-xs whitespace-nowrap shrink-0 ${EMBOSSED_TAB_BASE} ${
                  store.showingPublish ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                }`}
              >
                <MakerIcon
                  symbol="paperplane.fill"
                  size={14}
                  color={store.showingPublish ? '#FFFFFF' : '#2BB673'}
                />
                <span className="hidden xl:inline">Share</span>
                {hasBlockingPublishIssue && !store.showingPublish && (
                  <span
                    aria-hidden="true"
                    className="w-2 h-2 rounded-full bg-[#F3C454]"
                  />
                )}
              </button>
            </div>
          </div>

          {/* Right Pinned Play CTA: ALWAYS visible & tappable on iPhone Portrait, Landscape, Tablet & Desktop */}
          <button
            type="button"
            onClick={() => {
              store.setPlayFromPoint(null);
              store.setIsPlaying(true);
            }}
            className={`h-[52px] sm:h-[68px] lg:h-[76px] inline-flex flex-col items-center justify-center gap-0.5 sm:gap-1 px-3.5 sm:px-5 rounded-2xl text-xs sm:text-sm shrink-0 whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
          >
            <DrawnRocketPlayIcon size={22} />
            <span className="leading-none">Play!</span>
          </button>
        </header>
      </Profiler>

      {/* Fixed Header Dropdown Menus (rendered outside overflow-x-auto header so they never clip) */}
      {createMenuOpen && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setCreateMenuOpen(false)}
          />
          <div
            role="menu"
            aria-label="Create Maker Studios"
            style={{ top: createMenuPos.top, right: createMenuPos.right }}
            className="fixed z-50 w-72 max-h-[calc(100dvh-100px)] overflow-y-auto maker-scroll rounded-2xl bg-[#FAF7EF] dark:bg-[#15251B] shadow-[0_8px_0_rgba(10,20,14,0.45)] border-[3px] border-[#365B43] py-2"
          >
            <div className="px-3.5 py-1 text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
              Maker Studios
            </div>
            {[
              {
                label: 'Object Maker',
                desc: 'Sculpt props & mechanisms',
                Icon: Shapes,
                color: '#F3C454',
                action: () => store.openObjectMaker(),
              },
              {
                label: 'Plant Maker',
                desc: 'Leaves, fans & flowers',
                Icon: Sprout,
                color: '#2BB673',
                action: () => store.openPlantMaker(),
              },
              {
                label: 'Character Maker',
                desc: 'Clay rig, morphs & voices',
                Icon: User,
                color: '#F3C454',
                action: () => store.openCharacterMaker(),
              },
              {
                label: 'Creature Maker',
                desc: 'Animals, beasts & abilities',
                Icon: Sparkles,
                color: '#F59E0B',
                action: () => store.openMonsterMaker(),
              },
              {
                label: 'Tree Maker',
                desc: 'Canopy trunks & branches',
                Icon: Trees,
                color: '#2BB673',
                action: () => store.openTreeMaker(),
              },
              {
                label: 'VFX & Particle Studio',
                desc: 'Magic, bursts, fireflies & emitters',
                Icon: Sparkles,
                color: '#38BDF8',
                action: () => store.setSelectedTab('vfx'),
              },
              {
                label: 'Building Maker Kit',
                desc: 'Modular walls, roofs & doors',
                Icon: Box,
                color: '#F59E0B',
                action: () => {
                  const targetLvlId = currentLevel?.id ?? store.selectedLevelID ?? 'level';
                  store.setSelectedTab('world');
                  if (store.worldEditorScope === 'worldMap') {
                    store.enterWorldEditorScope(targetLvlId);
                  }
                  store.setWorldViewMode('3d');
                  store.setActiveWorldDomain('buildings');
                  store.setWorldTool('add');
                },
              },
            ].map((item) => {
              const Icon = item.Icon;
              return (
                <button
                  key={item.label}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setCreateMenuOpen(false);
                    store.setShowingFxLibrary(false);
                    store.setShowingAtmosphereDrawer(false);
                    store.setShowingPostFx(false);
                    store.setShowingSkybox(false);
                    store.setShowingTextureStudio(false);
                    store.setShowingTerrainEditor(false);
                    store.setVertexPaintTarget(null);
                    store.setShowingIdeas(false);
                    store.setShowingAssetVault(false);
                    store.setShowingPresets(false);
                    store.setShowingPublish(false);
                    store.setShowingDirector(false);
                    store.setAttributeModifierTarget(null);
                    store.setTreeMakerOpen(false);
                    store.setObjectMakerOpen(false);
                    store.setPlantMakerOpen(false);
                    store.setCharacterMakerOpen(false);
                    store.setMonsterMakerOpen(false);
                    item.action();
                  }}
                  className="w-full px-3.5 py-2 flex items-center gap-2.5 text-left hover:bg-[#E4EFE2] dark:hover:bg-[#243C2E] transition-colors"
                >
                  <span
                    className="w-8 h-8 rounded-xl border-2 border-[#365B43] bg-[#D1E2CE] dark:bg-[#0F1C14] flex items-center justify-center shrink-0"
                    style={{ color: item.color }}
                  >
                    <Icon size={14} />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold leading-tight">{item.label}</div>
                    <div className="text-[11px] text-slate-600 dark:text-[#AFC3B4]">
                      {item.desc}
                    </div>
                  </div>
                </button>
              );
            })}

            <div className="my-1.5 border-t-2 border-[#365B43]" />
            <div className="px-3.5 py-1 text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
              Sky, Surfaces &amp; Effects
            </div>
            {[
              {
                label: 'FX Library (Bottom Dock)',
                desc: 'Campfires, waterfalls & magic emitters',
                Icon: Sparkles,
                color: '#F59E0B',
                action: () => {
                  const targetLvlId = currentLevel?.id ?? store.selectedLevelID ?? 'level';
                  store.setSelectedTab('world');
                  if (store.worldEditorScope === 'worldMap') {
                    store.enterWorldEditorScope(targetLvlId);
                  }
                  store.setWorldViewMode('3d');
                  store.setActiveWorldDomain('particleFx');
                  store.setShowingFxLibrary(true);
                },
              },
              {
                label: 'Post FX & Lighting',
                desc: 'Bloom glow, vignette & tone mapping',
                Icon: Film,
                color: '#EC4899',
                action: () => store.setShowingPostFx(true),
              },
              {
                label: 'Atmosphere & Sky',
                desc: 'Sun, moon, fog, clouds & storm',
                Icon: CloudSun,
                color: '#38BDF8',
                action: () => {
                  store.setSelectedTab('world');
                  store.setShowingAtmosphereDrawer(true);
                },
              },
              {
                label: 'Skybox & Lighting',
                desc: 'Sky dome panorama & environment',
                Icon: Sun,
                color: '#0EA5E9',
                action: () => store.setShowingSkybox(true),
              },
              {
                label: 'Texture Maker',
                desc: 'Procedural noise & tileable surfaces',
                Icon: Layers,
                color: '#F3C454',
                action: () => store.setShowingTextureStudio(true),
              },
              {
                label: 'Vertex Paint',
                desc: 'Hand-paint moss & foliage tint',
                Icon: Paintbrush,
                color: '#F3C454',
                action: () =>
                  store.setVertexPaintTarget(store.selectedEntityID ?? 'forestTree'),
              },
              {
                label: 'Terrain Heightmap',
                desc: 'Sculpt elevation, peaks & grottos',
                Icon: Mountain,
                color: '#2BB673',
                action: () => store.setShowingTerrainEditor(true),
              },
            ].map((item) => {
              const Icon = item.Icon;
              return (
                <button
                  key={item.label}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setCreateMenuOpen(false);
                    store.setShowingFxLibrary(false);
                    store.setShowingAtmosphereDrawer(false);
                    store.setShowingPostFx(false);
                    store.setShowingSkybox(false);
                    store.setShowingTextureStudio(false);
                    store.setShowingTerrainEditor(false);
                    store.setVertexPaintTarget(null);
                    store.setShowingIdeas(false);
                    store.setShowingAssetVault(false);
                    store.setShowingPresets(false);
                    store.setShowingPublish(false);
                    store.setShowingDirector(false);
                    store.setAttributeModifierTarget(null);
                    store.setTreeMakerOpen(false);
                    store.setObjectMakerOpen(false);
                    store.setPlantMakerOpen(false);
                    store.setCharacterMakerOpen(false);
                    store.setMonsterMakerOpen(false);
                    item.action();
                  }}
                  className="w-full px-3.5 py-1.5 flex items-center gap-2.5 text-left text-xs font-bold hover:bg-[#E4EFE2] dark:hover:bg-[#243C2E] transition-colors"
                >
                  <Icon size={14} style={{ color: item.color }} className="shrink-0" />
                  <div className="min-w-0">
                    <div className="leading-tight">{item.label}</div>
                    <div className="text-[10px] text-slate-500 dark:text-[#9CB0A3] font-medium leading-none">
                      {item.desc}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </>
      )}

      {settingsMenuOpen && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setSettingsMenuOpen(false)}
          />
          <div
            role="menu"
            aria-label="Studio Settings"
            style={{ top: settingsMenuPos.top, right: settingsMenuPos.right }}
            className="fixed z-50 w-72 max-h-[calc(100dvh-100px)] overflow-y-auto maker-scroll rounded-2xl bg-[#E6F0E4] dark:bg-[#15251B] shadow-[0_8px_0_rgba(10,20,14,0.45)] border-[3px] border-[#365B43] p-2.5 space-y-2"
          >
            <div className="px-1.5 py-0.5 text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
              Preferences
            </div>

            <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43]">
              <span className="text-xs font-bold">Appearance</span>
              <ThemeToggle theme={store.theme} onChange={store.setTheme} compact />
            </div>

            <label className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] cursor-pointer">
              <span className="text-xs font-bold">Guided Workflow Hints</span>
              <input
                type="checkbox"
                checked={hintsEnabled}
                onChange={(e) => setHintsEnabled(e.target.checked)}
                className="accent-[#F3C454] w-4 h-4"
              />
            </label>

            <div className="border-t-2 border-[#365B43] pt-1.5">
              <div className="px-1.5 pb-1 text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
                World &amp; Project Tools
              </div>
              <div className="space-y-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setSettingsMenuOpen(false);
                    store.setShowingAtmosphereDrawer(!store.showingAtmosphereDrawer);
                  }}
                  className="w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 text-left text-xs font-bold hover:bg-[#D1E2CE] dark:hover:bg-[#243C2E]"
                >
                  <span className="flex items-center gap-2.5">
                    <TimeOfDayIcon
                      preset={activeTimePreset}
                      size={14}
                      className="text-[#38BDF8]"
                    />
                    <span>Atmosphere &amp; Sky</span>
                  </span>
                  <CloudSun size={13} className="text-slate-500 dark:text-[#AFC3B4]" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSettingsMenuOpen(false);
                    store.setShowingAssetVault(true);
                  }}
                  className="w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 text-left text-xs font-bold hover:bg-[#D1E2CE] dark:hover:bg-[#243C2E]"
                >
                  <span className="flex items-center gap-2.5">
                    <Box size={14} className="text-[#F3C454]" />
                    <span>3D Asset Vault</span>
                  </span>
                  <span className="text-[11px] font-bold tabular-nums text-slate-500 dark:text-[#AFC3B4]">
                    {store.customAssets.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSettingsMenuOpen(false);
                    store.setShowingPresets(true);
                  }}
                  className="w-full px-2.5 py-2 rounded-xl flex items-center gap-2.5 text-left text-xs font-bold hover:bg-[#D1E2CE] dark:hover:bg-[#243C2E]"
                >
                  <Save size={14} className="text-[#2BB673]" />
                  <span>Save &amp; Load Presets</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSettingsMenuOpen(false);
                    store.setShowingDirector(true);
                  }}
                  className="w-full px-2.5 py-2 rounded-xl flex items-center gap-2.5 text-left text-xs font-bold hover:bg-[#D1E2CE] dark:hover:bg-[#243C2E]"
                >
                  <Clapperboard size={14} className="text-[#F59E0B]" />
                  <span>Story Director</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSettingsMenuOpen(false);
                    store.setShowingIdeas(true);
                  }}
                  className="w-full px-2.5 py-2 rounded-xl flex items-center gap-2.5 text-left text-xs font-bold hover:bg-[#D1E2CE] dark:hover:bg-[#243C2E]"
                >
                  <Lightbulb size={14} className="text-[#F59E0B]" />
                  <span>Ideas Coach</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSettingsMenuOpen(false);
                    setShowingExportZip(true);
                  }}
                  className="w-full px-2.5 py-2 rounded-xl flex items-center gap-2.5 text-left text-xs font-bold hover:bg-[#D1E2CE] dark:hover:bg-[#243C2E]"
                >
                  <FileArchive size={14} className="text-[#F3C454]" />
                  <span>Export Adventure ZIP</span>
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Floating Mobile Play Button hidden because Play! is permanently pinned in header on all viewports */}

      {/* Main Stage */}
      <Profiler id={`EditorShell.Stage.${store.selectedTab}`} onRender={onEditorProfilerRender}>
        <div className="flex-1 min-h-0 overflow-hidden">
          {!store.isPlaying && store.selectedTab === 'world' && <WorldStage store={store} />}
          {!store.isPlaying && store.selectedTab === 'cast' && <CastStage store={store} />}
          {!store.isPlaying && store.selectedTab === 'motion' && <MotionStage store={store} />}
          {!store.isPlaying && store.selectedTab === 'logic' && <LogicStage store={store} />}
          {!store.isPlaying && store.selectedTab === 'audio' && <AudioStage store={store} />}
          {!store.isPlaying && store.selectedTab === 'interface' && <InterfaceStage store={store} />}
          {!store.isPlaying && store.selectedTab === 'vfx' && <ParticleStudioStage store={store} />}
        </div>
      </Profiler>

      {/* Global Overlays, Drawers & Maker Studios */}
      <Profiler id="EditorShell.Overlays" onRender={onEditorProfilerRender}>
        {store.showingAtmosphereDrawer && <AtmosphereDrawer store={store} />}
        {store.attributeModifierTarget !== null && <EntityAttributeModal store={store} />}

        {store.showingIdeas && (
          <IdeasModal store={store} onClose={() => store.setShowingIdeas(false)} />
        )}

        {store.showingAssetVault && (
          <AssetVaultModal store={store} onClose={() => store.setShowingAssetVault(false)} />
        )}

        {store.showingPresets && (
          <SavePresetsModal store={store} onClose={() => store.setShowingPresets(false)} />
        )}

        {store.showingPublish && (
          <PublishModal store={store} onClose={() => store.setShowingPublish(false)} />
        )}

        {store.showingDirector && (
          <StoryDirectorModal store={store} onClose={() => store.setShowingDirector(false)} />
        )}

        {store.showingSkybox && (
          <SkyboxLightingEditorModal
            store={store}
            onClose={() => store.setShowingSkybox(false)}
          />
        )}

        {store.showingTerrainEditor && (
          <TerrainEditorModal
            store={store}
            onClose={() => store.setShowingTerrainEditor(false)}
          />
        )}

        {store.showingPostFx && (
          <PostProcessingMenuModal
            store={store}
            onClose={() => store.setShowingPostFx(false)}
          />
        )}

        {store.showingTextureStudio && (
          <TextureStudioModal
            store={store}
            onClose={() => store.setShowingTextureStudio(false)}
          />
        )}

        {store.vertexPaintTarget !== null && (
          <VertexPaintModal
            store={store}
            initialEntityId={
              store.vertexPaintTarget === 'forestTree' ? null : store.vertexPaintTarget
            }
            onClose={() => store.setVertexPaintTarget(null)}
          />
        )}

        {store.treeMakerOpen && (
          <CanopyEngineModal
            store={store}
            initialAssetId={store.treeMakerTargetAssetId}
            initialSpecies={store.treeMakerInitialSpecies}
            onClose={() => {
              store.setTreeMakerInitialSpecies(null);
              store.setTreeMakerOpen(false);
            }}
            onOpenVertexPainter={() => {
              store.setTreeMakerOpen(false);
              store.setVertexPaintTarget('forestTree');
            }}
          />
        )}

        {store.objectMakerOpen && (
          <ObjectMakerModal
            store={store}
            initialAssetId={store.objectMakerTargetAssetId}
            initialInventoryItemId={store.objectMakerInventoryItemId}
            onClose={() => store.setObjectMakerOpen(false)}
          />
        )}

        {store.plantMakerOpen && (
          <PlantMakerModal
            store={store}
            initialAssetId={store.plantMakerTargetAssetId}
            initialSection={store.plantMakerInitialSection}
            onClose={() => store.setPlantMakerOpen(false)}
          />
        )}

        {store.characterMakerOpen && (
          <CharacterMakerModal
            store={store}
            initialAssetId={store.characterMakerTargetAssetId}
            onClose={() => store.setCharacterMakerOpen(false)}
          />
        )}

        {store.monsterMakerOpen && (
          <MonsterBuilderModal
            store={store}
            initialBlueprint={store.monsterMakerInitialBlueprint}
            editingEntityId={store.monsterMakerTargetEntityId}
            onClose={() => store.setMonsterMakerOpen(false)}
          />
        )}

        {showingExportZip && (
          <ExportProjectZipModal store={store} onClose={() => setShowingExportZip(false)} />
        )}

        {aiPanelState.isOpen &&
          (store.treeMakerOpen ||
            store.objectMakerOpen ||
            store.plantMakerOpen ||
            store.characterMakerOpen ||
            store.monsterMakerOpen ||
            store.showingTextureStudio ||
            store.vertexPaintTarget !== null) && (
            <ContextualAiModal
              store={store}
              initialContext={aiPanelState.preferredContext}
              onClose={() => setContextualAiPanelOpen(false)}
            />
          )}

        {store.isPlaying && !isMinimalDemoHud && <PersistentMinimapHUD store={store} />}
      </Profiler>

      {store.isPlaying && (
        <Profiler id="EditorShell.PlayMode" onRender={onEditorProfilerRender}>
          <PlayModeView store={store} />
        </Profiler>
      )}
    </div>
  );
};

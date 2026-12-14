import React, { useEffect, useRef, useState } from 'react';
import {
  Backpack,
  ChevronDown,
  Clapperboard,
  Heart,
  Pencil,
  Play,
  Plus,
  Sparkles,
  User,
  Wand2,
  Workflow,
} from 'lucide-react';
import {
  buildRehearsalCuesForCard,
  DEFAULT_GRIP_TRANSFORM,
  isCharacterEntityKind,
  resolveProjectStartingEquipment,
} from '../../data/castHelpers';
import { EntityKindMeta } from '../../data/registries';
import {
  requestOpenContextualAiModal,
  setContextualAiPanelOpen,
  useContextualAiPanelState,
} from '../../ai/studioBridge';
import type { MakerStore } from '../../store/useMakerStore';
import type {
  BehaviorCard,
  CustomClipSlot,
  LevelEntity,
  PropGripTransform,
} from '../../types/maker';
import { ContextualAiPanel } from '../ai/ContextualAiModal';
import { CharacterOrCreaturePortalModal } from '../character/CharacterOrCreaturePortalModal';
import { ChatBubbleStudioModal, type ChatStudioTarget } from '../character/ChatBubbleStudioModal';
import { AssetThumbnail } from '../ui/AssetThumbnail';
import { AddEntityModal } from '../world/AddEntityModal';
import {
  DrawnCastIcon,
  EMBOSSED_PANEL_CLASS,
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_DARKER,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../world/DrawnWorldIcons';
import { VertexPaintModal } from '../world/VertexPaintModal';
import { CastReadyViewport3D } from './CastReadyViewport3D';
import { CastBehaviorPanel } from './cast/CastBehaviorPanel';
import { CastIdentityPanel } from './cast/CastIdentityPanel';
import { CastInventoryPanel } from './cast/CastInventoryPanel';
import { CastMotionsPanel } from './cast/CastMotionsPanel';
import { CastSkillsPanel } from './cast/CastSkillsPanel';
import { CastStatsPanel } from './cast/CastStatsPanel';

type CastCardTabId = 'look' | 'gear' | 'behavior';
type CastShelfFilterId = 'all' | 'friends' | 'foes' | 'props';

const QUICK_AUDITION_MOVES: Array<{
  slot: CustomClipSlot;
  label: string;
  emoji: string;
}> = [
  { slot: 'idle', label: 'Stand', emoji: '🧍' },
  { slot: 'wave', label: 'Wave', emoji: '👋' },
  { slot: 'walk', label: 'Walk', emoji: '🚶' },
  { slot: 'attack', label: 'Attack', emoji: '⚔️' },
  { slot: 'celebrate', label: 'Cheer', emoji: '🎉' },
];

export const CastStage: React.FC<{ store: MakerStore }> = ({ store }) => {
  const { currentProject, currentLevel, currentEntity, setSelectedSection } = store;
  const aiPanelState = useContextualAiPanelState();

  const [focusedTarget, setFocusedTarget] = useState<'hero' | 'entity'>('hero');
  const [shelfFilter, setShelfFilter] = useState<CastShelfFilterId>('all');
  const [cardTab, setCardTab] = useState<CastCardTabId>('look');
  const [showTreeCompare, setShowTreeCompare] = useState(false);

  // Progressive-disclosure drawers inside the Right Character Card
  const [showGearDrawer, setShowGearDrawer] = useState(true);
  const [showMotionsDrawer, setShowMotionsDrawer] = useState(false);
  const [showSkillsDrawer, setShowSkillsDrawer] = useState(false);

  // Modals
  const [showingAdd, setShowingAdd] = useState(false);
  const [showingMakerPortal, setShowingMakerPortal] = useState(false);
  const [vertexPaintEntityId, setVertexPaintEntityId] = useState<string | null>(null);
  const [chatStudioState, setChatStudioState] = useState<{
    target: ChatStudioTarget;
    tab?: 'bubble' | 'panel';
  } | null>(null);

  // Live 3D audition & rehearsal cues
  const [auditionSlot, setAuditionSlot] = useState<CustomClipSlot>('idle');
  const [auditionPresetId, setAuditionPresetId] = useState<string | undefined>(undefined);
  const [auditionLoop, setAuditionLoop] = useState(true);
  const [motionPlayNonce, setMotionPlayNonce] = useState(0);
  const [auditionPropItemId, setAuditionPropItemId] = useState<string | null>(null);
  const [auditionPropGrip, setAuditionPropGrip] = useState<PropGripTransform>({
    ...DEFAULT_GRIP_TRANSFORM,
  });

  const [rehearsalSpeech, setRehearsalSpeech] = useState<string | null>(null);
  const [rehearsalSpeechNonce, setRehearsalSpeechNonce] = useState(0);
  const [rehearsalFxName, setRehearsalFxName] = useState<string | null>(null);
  const [rehearsalFxNonce, setRehearsalFxNonce] = useState(0);

  const cueTimersRef = useRef<number[]>([]);

  const clearCueTimers = () => {
    for (const id of cueTimersRef.current) {
      window.clearTimeout(id);
    }
    cueTimersRef.current = [];
  };

  useEffect(() => {
    return () => {
      clearCueTimers();
    };
  }, []);

  const effectiveTarget: 'hero' | 'entity' =
    focusedTarget === 'entity' && currentEntity ? 'entity' : 'hero';

  useEffect(() => {
    clearCueTimers();
    setAuditionSlot('idle');
    setAuditionPresetId(undefined);
    setAuditionLoop(true);
    setAuditionPropItemId(null);
    setAuditionPropGrip({ ...DEFAULT_GRIP_TRANSFORM });
    setRehearsalSpeech(null);
  }, [effectiveTarget, currentEntity?.id]);

  if (!currentProject || !currentLevel) return null;

  const isCharacterActor =
    effectiveTarget === 'hero' ||
    !currentEntity ||
    isCharacterEntityKind(currentEntity.kind) ||
    Boolean(currentEntity.creatureType) ||
    Boolean(currentEntity.monsterConfig) ||
    Boolean(currentEntity.isBuddy);

  const hasSkillsSupport = isCharacterActor || currentEntity?.kind === 'puzzle';

  const heroCustomAsset = currentProject.heroCustomAssetId
    ? store.customAssets.find((a) => a.id === currentProject.heroCustomAssetId) ?? null
    : null;

  const isFoeEntity = (e: LevelEntity) =>
    e.kind === 'baddie' || Boolean(e.isBoss) || (Boolean(e.monsterConfig) && !e.isBuddy && e.kind !== 'npc');

  const isFriendOrCritter = (e: LevelEntity) =>
    !isFoeEntity(e) &&
    (isCharacterEntityKind(e.kind) || Boolean(e.creatureType) || Boolean(e.monsterConfig) || Boolean(e.isBuddy));

  const isPropEntity = (e: LevelEntity) => !isFoeEntity(e) && !isFriendOrCritter(e);

  const filteredEntities = currentLevel.entities.filter((e) => {
    if (shelfFilter === 'friends') return isFriendOrCritter(e);
    if (shelfFilter === 'foes') return isFoeEntity(e);
    if (shelfFilter === 'props') return isPropEntity(e);
    return true;
  });

  const showHeroCard = shelfFilter === 'all' || shelfFilter === 'friends';

  const activeActorName =
    effectiveTarget === 'hero'
      ? currentProject.heroName || 'Hero'
      : currentEntity?.name || 'Cast Member';

  const triggerFx = (fxName: string) => {
    setRehearsalFxName(fxName);
    setRehearsalFxNonce((n) => n + 1);
  };

  const triggerSpeech = (line: string) => {
    setRehearsalSpeech(line);
    setRehearsalSpeechNonce((n) => n + 1);
  };

  const triggerRehearsalCard = (card: BehaviorCard) => {
    clearCueTimers();
    const cues = buildRehearsalCuesForCard(card, activeActorName);
    cues.forEach((cue, idx) => {
      const delayMs = idx * 1750;
      const timer = window.setTimeout(() => {
        if (cue.slot) {
          setAuditionSlot(cue.slot);
          setAuditionPresetId(undefined);
          setAuditionLoop(false);
          setMotionPlayNonce((n) => n + 1);
        }
        if (cue.speech) triggerSpeech(cue.speech);
        if (cue.fxName) triggerFx(cue.fxName);
        if (idx === cues.length - 1) {
          const endTimer = window.setTimeout(() => {
            setAuditionSlot('idle');
            setAuditionLoop(true);
          }, 2100);
          cueTimersRef.current.push(endTimer);
        }
      }, delayMs);
      cueTimersRef.current.push(timer);
    });
  };

  const handleSelectHero = () => {
    store.setSelectedEntityID(null);
    setFocusedTarget('hero');
  };

  const handleSelectEntity = (id: string) => {
    store.setSelectedEntityID(id);
    setFocusedTarget('entity');
  };

  const handleEditInMaker = () => {
    if (effectiveTarget === 'hero') {
      store.openCharacterMaker();
      return;
    }
    if (!currentEntity) return;
    if (currentEntity.monsterConfig) {
      store.openMonsterMaker({
        entityId: currentEntity.id,
        blueprint: currentEntity.monsterConfig,
      });
    } else if (isCharacterActor) {
      store.openCharacterMaker(currentEntity.customAssetId ?? undefined);
    } else {
      store.openObjectMaker(currentEntity.customAssetId ?? undefined);
    }
  };

  const startingEquipment = resolveProjectStartingEquipment(currentProject);

  return (
    <div className="h-full w-full flex flex-col overflow-hidden">
      {/* TOP CAST STUDIO HEADER BAR */}
      <div
        className={`shrink-0 mx-2.5 mt-2.5 sm:mx-3 flex flex-wrap items-center justify-between gap-2.5 px-4 py-2 rounded-2xl ${EMBOSSED_PANEL_CLASS}`}
      >
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-2 pr-2.5 border-r-2 border-[#365B43]/60">
            <DrawnCastIcon size={19} className="shrink-0 text-[#D99B26] dark:text-[#F3C454]" />
            <span className="text-sm font-black uppercase tracking-wider whitespace-nowrap text-slate-900 dark:text-white">
              Cast Studio
            </span>
          </div>

          <span className="px-2.5 py-1 rounded-xl bg-[#F3C454]/20 border border-[#F3C454]/60 text-xs font-black text-slate-900 dark:text-[#F3C454] truncate max-w-[200px]">
            {effectiveTarget === 'hero' ? `★ ${activeActorName}` : activeActorName}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => requestOpenContextualAiModal('character')}
            className={`px-3 py-1.5 rounded-xl text-xs font-black uppercase tracking-wide inline-flex items-center gap-1.5 whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
          >
            <Wand2 size={13} className="text-[#F3C454]" />
            <span>AI Cast</span>
          </button>

          <button
            type="button"
            onClick={() => setShowingMakerPortal(true)}
            className={`px-3 py-1.5 rounded-xl text-xs font-black uppercase tracking-wide inline-flex items-center gap-1.5 whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
          >
            <Sparkles size={13} />
            <span>Make Character / Creature</span>
          </button>

          <button
            type="button"
            onClick={() => setShowingAdd(true)}
            className={`px-3 py-1.5 rounded-xl text-xs font-black uppercase tracking-wide inline-flex items-center gap-1.5 whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
          >
            <Plus size={13} strokeWidth={3} />
            <span>Add to World</span>
          </button>
        </div>
      </div>

      {/* MAIN 3-COLUMN TACTILE WORKSPACE */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden maker-scroll">
        {/* LEFT SIDEBAR: YOUR CAST SHELF */}
        {aiPanelState.isOpen ? (
          <aside
            className={`w-full lg:w-72 xl:w-80 shrink-0 lg:my-3 lg:ml-3 lg:h-[calc(100%-1.5rem)] rounded-2xl overflow-hidden flex flex-col ${EMBOSSED_PANEL_CLASS}`}
          >
            <ContextualAiPanel
              store={store}
              initialContext={aiPanelState.preferredContext}
              embedded
              onClose={() => setContextualAiPanelOpen(false)}
            />
          </aside>
        ) : (
          <aside
            className={`w-full lg:w-72 xl:w-80 shrink-0 lg:my-3 lg:ml-3 lg:h-[calc(100%-1.5rem)] lg:overflow-y-auto maker-scroll rounded-2xl p-3 space-y-3 ${EMBOSSED_PANEL_CLASS}`}
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="inline-block px-3 py-1 rounded-t-xl bg-[#F3C454] text-[#171C18] text-xs font-black uppercase tracking-wider border-2 border-b-0 border-[#2F503B]">
                  YOUR CAST
                </span>
                <span className="text-[10px] font-black uppercase tracking-wider text-[#41644D] dark:text-[#9CB8A5] pr-1">
                  {currentLevel.entities.length + 1} total
                </span>
              </div>

              <div className="p-2.5 rounded-b-2xl rounded-tr-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
                {/* Shelf Category Filter */}
                <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43]">
                  {(
                    [
                      ['all', 'All'],
                      ['friends', 'Friends'],
                      ['foes', 'Foes'],
                      ['props', 'Props'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setShelfFilter(id)}
                      className={`py-1 px-1.5 rounded-lg text-[10px] font-black uppercase tracking-wide text-center transition-colors ${
                        shelfFilter === id
                          ? 'bg-[#F3C454] text-[#171C18] border border-[#2F503B]'
                          : 'text-[#41644D] dark:text-[#9CB8A5] hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {/* Collectible Portrait Cards */}
                <div className="space-y-1.5">
                  {showHeroCard && (
                    <button
                      type="button"
                      onClick={handleSelectHero}
                      className={`w-full p-2 rounded-xl border-2 text-left flex items-center gap-2.5 transition-all ${
                        effectiveTarget === 'hero'
                          ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18] shadow-[0_3px_0_rgba(10,20,14,0.4)]'
                          : 'bg-[#E6F0E4] dark:bg-[#15251B] border-[#365B43] text-slate-900 dark:text-white hover:border-[#F3C454]/70'
                      }`}
                    >
                      <AssetThumbnail
                        customAsset={heroCustomAsset}
                        hero={{
                          body: currentProject.heroBody,
                          colors: currentProject.heroColors,
                        }}
                        size={38}
                        rounded="rounded-xl"
                        alt={currentProject.heroName || 'Hero'}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-black truncate">
                            ★ {currentProject.heroName || 'Hero'}
                          </span>
                          <span
                            className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded ${
                              effectiveTarget === 'hero'
                                ? 'bg-[#171C18] text-[#F3C454]'
                                : 'bg-[#2BB673]/25 text-emerald-800 dark:text-[#6EE7B7]'
                            }`}
                          >
                            Player
                          </span>
                        </div>
                        <div className="text-[10px] font-bold opacity-75 truncate">
                          Main playable adventurer
                        </div>
                      </div>
                    </button>
                  )}

                  {filteredEntities.map((ent) => {
                    const selected =
                      effectiveTarget === 'entity' && currentEntity?.id === ent.id;
                    const customAsset = ent.customAssetId
                      ? store.customAssets.find((a) => a.id === ent.customAssetId) ?? null
                      : null;
                    const kindTitle = ent.isBoss
                      ? 'Boss'
                      : ent.isBuddy
                      ? 'Companion'
                      : ent.monsterConfig
                      ? 'Creature'
                      : EntityKindMeta[ent.kind]?.title ?? 'Object';
                    return (
                      <button
                        key={ent.id}
                        type="button"
                        onClick={() => handleSelectEntity(ent.id)}
                        className={`w-full p-2 rounded-xl border-2 text-left flex items-center gap-2.5 transition-all ${
                          selected
                            ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18] shadow-[0_3px_0_rgba(10,20,14,0.4)]'
                            : 'bg-[#E6F0E4] dark:bg-[#15251B] border-[#365B43] text-slate-900 dark:text-white hover:border-[#F3C454]/70'
                        }`}
                      >
                        <AssetThumbnail
                          entity={ent}
                          customAsset={customAsset}
                          size={38}
                          rounded="rounded-xl"
                          alt={ent.name}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-black truncate">{ent.name}</span>
                            <span
                              className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded shrink-0 ${
                                selected
                                  ? 'bg-[#171C18] text-[#F3C454]'
                                  : isFoeEntity(ent)
                                  ? 'bg-rose-500/20 text-rose-800 dark:text-rose-300'
                                  : 'bg-[#365B43]/35 text-slate-700 dark:text-[#AFC3B4]'
                              }`}
                            >
                              {kindTitle}
                            </span>
                          </div>
                          <div className="text-[10px] font-bold opacity-75 truncate">
                            {(ent.cards?.length ?? 0) > 0
                              ? `${ent.cards?.length} rule${ent.cards?.length === 1 ? '' : 's'}`
                              : 'Tap to customize'}
                          </div>
                        </div>
                      </button>
                    );
                  })}

                  {!showHeroCard && filteredEntities.length === 0 && (
                    <div className="p-4 rounded-xl border-2 border-dashed border-[#365B43] text-center text-xs font-bold text-[#41644D] dark:text-[#9CB8A5]">
                      None in this category yet. Click <strong>+ Add to World</strong> above!
                    </div>
                  )}
                </div>
              </div>
            </div>
          </aside>
        )}

        {/* CENTER 3D SPOTLIGHT TURNTABLE STAGE */}
        <main className="flex-1 min-w-0 h-[380px] sm:h-[440px] lg:h-auto lg:min-h-0 lg:my-3 lg:mx-3 rounded-2xl overflow-hidden border-[3px] border-[#E0A82C] dark:border-[#F3C454] shadow-[0_5px_0_rgba(10,20,14,0.45)] relative bg-[#183823] select-none">
          {!store.isPlaying && (
            <div className="absolute inset-0">
              <CastReadyViewport3D
                project={currentProject}
                level={currentLevel}
                customAssets={store.customAssets}
                focusedTarget={effectiveTarget}
                selectedEntity={currentEntity}
                activeMotionSlot={auditionSlot}
                activePresetId={auditionPresetId}
                auditionLoop={auditionLoop}
                motionPlayNonce={motionPlayNonce}
                auditionPropItemId={auditionPropItemId}
                auditionPropGrip={auditionPropGrip}
                equipmentOverride={startingEquipment}
                rehearsalSpeech={rehearsalSpeech}
                rehearsalSpeechNonce={rehearsalSpeechNonce}
                rehearsalFxName={rehearsalFxName}
                rehearsalFxNonce={rehearsalFxNonce}
                showTreeCompare={showTreeCompare}
                onToggleTreeCompare={() => setShowTreeCompare((v) => !v)}
                onMotionPlaybackEnded={() => {
                  if (!auditionLoop) {
                    setAuditionSlot('idle');
                    setAuditionLoop(true);
                  }
                }}
              />
            </div>
          )}

          {/* Top-Left Contextual "Edit 3D Model in Maker" Pill */}
          <div className="absolute top-3 left-3 z-20 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleEditInMaker}
              className={`px-3 py-1.5 rounded-xl text-xs font-black uppercase tracking-wide inline-flex items-center gap-1.5 shadow-lg ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
            >
              <Pencil size={12} />
              <span>
                {currentEntity?.monsterConfig && effectiveTarget === 'entity'
                  ? 'Sculpt in Creature Maker'
                  : isCharacterActor
                  ? 'Sculpt in Character Maker'
                  : 'Sculpt in Object Maker'}
              </span>
            </button>
          </div>

          {/* Bottom-Center Tactile Audition Strip + Test in Game */}
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-2xl bg-[#15251B]/95 border-2 border-[#365B43] shadow-xl max-w-[95%]">
            {isCharacterActor &&
              QUICK_AUDITION_MOVES.map((mv) => {
                const active = auditionSlot === mv.slot;
                return (
                  <button
                    key={mv.slot}
                    type="button"
                    onClick={() => {
                      clearCueTimers();
                      setAuditionSlot(mv.slot);
                      setAuditionPresetId(undefined);
                      setAuditionLoop(true);
                      setMotionPlayNonce((n) => n + 1);
                    }}
                    className={`px-2.5 py-1 rounded-xl text-xs font-extrabold inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-[#F3C454] text-[#171C18]'
                        : 'bg-[#0F1C14] text-[#DCE8DC] hover:bg-[#243C2E] border border-[#365B43]'
                    }`}
                  >
                    <span>{mv.emoji}</span>
                    <span>{mv.label}</span>
                  </button>
                );
              })}

            <button
              type="button"
              onClick={() => store.setIsPlaying(true)}
              className={`px-3 py-1 rounded-xl text-xs font-black uppercase inline-flex items-center gap-1.5 whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
            >
              <Play size={12} fill="currentColor" />
              <span>Test in World</span>
            </button>
          </div>
        </main>

        {/* RIGHT INSPECTOR: 3-TAB CHARACTER / OBJECT CARD */}
        <aside
          className={`w-full lg:w-80 xl:w-[368px] shrink-0 lg:my-3 lg:mr-3 lg:h-[calc(100%-1.5rem)] lg:overflow-y-auto maker-scroll rounded-2xl p-3 space-y-3 ${EMBOSSED_PANEL_CLASS}`}
        >
          <div>
            <div className="flex items-center justify-between">
              <span className="inline-block px-3 py-1 rounded-t-xl bg-[#F3C454] text-[#171C18] text-xs font-black uppercase tracking-wider border-2 border-b-0 border-[#2F503B]">
                {isCharacterActor ? 'CHARACTER CARD' : 'OBJECT CARD'}
              </span>
            </div>

            <div className="p-2.5 rounded-b-2xl rounded-tr-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-3">
              {/* 3 Bold Yellow-Active Sub-Tabs (Replaces 6 Floating Medallions!) */}
              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#E6F0E4] dark:bg-[#15251B] border-2 border-[#365B43]">
                <button
                  type="button"
                  onClick={() => setCardTab('look')}
                  className={`py-2 px-1.5 rounded-lg text-[11px] font-black uppercase tracking-wide inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${
                    cardTab === 'look' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
                  }`}
                >
                  <User size={12} />
                  <span>{isCharacterActor ? 'Look' : 'Object'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCardTab('gear')}
                  className={`py-2 px-1.5 rounded-lg text-[11px] font-black uppercase tracking-wide inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${
                    cardTab === 'gear' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
                  }`}
                >
                  <Heart size={12} />
                  <span>{isCharacterActor ? 'Stats & Gear' : 'Tuning'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCardTab('behavior')}
                  className={`py-2 px-1.5 rounded-lg text-[11px] font-black uppercase tracking-wide inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${
                    cardTab === 'behavior' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
                  }`}
                >
                  <Workflow size={12} />
                  <span>Behavior</span>
                </button>
              </div>

              {/* TAB 1: LOOK, NAME & VOICE */}
              {cardTab === 'look' && (
                <CastIdentityPanel
                  store={store}
                  focusedTarget={effectiveTarget}
                  selectedEntity={currentEntity}
                  onOpenChatStudio={(target, tab = 'bubble') =>
                    setChatStudioState({ target, tab })
                  }
                  onOpenVertexPainter={(entityId) => setVertexPaintEntityId(entityId)}
                  onRehearseLine={(line) => {
                    setAuditionSlot('talk');
                    setAuditionLoop(false);
                    setMotionPlayNonce((n) => n + 1);
                    triggerSpeech(line);
                  }}
                />
              )}

              {/* TAB 2: STATS, BAG/GEAR & CUSTOM MOTION AUDITION */}
              {cardTab === 'gear' && (
                <div className="space-y-3">
                  <CastStatsPanel
                    store={store}
                    focusedTarget={effectiveTarget}
                    selectedEntity={currentEntity}
                    onTriggerFx={(fxName) => {
                      setAuditionSlot('celebrate');
                      setAuditionLoop(false);
                      setMotionPlayNonce((n) => n + 1);
                      triggerFx(fxName);
                    }}
                  />

                  {/* Collapsible Gear & Bag Drawer */}
                  <div className="rounded-2xl bg-[#E6F0E4] dark:bg-[#15251B] border-2 border-[#365B43] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setShowGearDrawer((v) => !v)}
                      className="w-full px-3 py-2 flex items-center justify-between text-xs font-black uppercase tracking-wider text-slate-900 dark:text-[#F3C454]"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Backpack size={13} />
                        <span>{isCharacterActor ? 'Held Gear & Bag' : 'Rewards & Drops'}</span>
                      </span>
                      <ChevronDown
                        size={14}
                        className={`transition-transform ${showGearDrawer ? 'rotate-180' : ''}`}
                      />
                    </button>
                    {showGearDrawer && (
                      <div className="p-2.5 pt-1 border-t border-[#365B43]/50">
                        <CastInventoryPanel
                          store={store}
                          focusedTarget={effectiveTarget}
                          selectedEntity={currentEntity}
                        />
                      </div>
                    )}
                  </div>

                  {/* Collapsible Full Motion Audition Drawer */}
                  <div className="rounded-2xl bg-[#E6F0E4] dark:bg-[#15251B] border-2 border-[#365B43] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setShowMotionsDrawer((v) => !v)}
                      className="w-full px-3 py-2 flex items-center justify-between text-xs font-black uppercase tracking-wider text-slate-900 dark:text-[#F3C454]"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Clapperboard size={13} />
                        <span>{isCharacterActor ? 'All Motions & Props' : 'Object States'}</span>
                      </span>
                      <ChevronDown
                        size={14}
                        className={`transition-transform ${showMotionsDrawer ? 'rotate-180' : ''}`}
                      />
                    </button>
                    {showMotionsDrawer && (
                      <div className="p-2.5 pt-1 border-t border-[#365B43]/50">
                        <CastMotionsPanel
                          store={store}
                          focusedTarget={effectiveTarget}
                          selectedEntity={currentEntity}
                          auditionSlot={auditionSlot}
                          auditionPresetId={auditionPresetId}
                          auditionPropItemId={auditionPropItemId}
                          auditionPropGrip={auditionPropGrip}
                          isAuditionPlaying={auditionSlot !== 'idle'}
                          onSelectMotionToAudition={(slot, presetId, propId, grip) => {
                            clearCueTimers();
                            setAuditionSlot(slot);
                            setAuditionPresetId(presetId);
                            setAuditionLoop(true);
                            setMotionPlayNonce((n) => n + 1);
                            setAuditionPropItemId(propId);
                            setAuditionPropGrip(grip);
                          }}
                          onStopAudition={() => {
                            clearCueTimers();
                            setAuditionSlot('idle');
                            setAuditionPresetId(undefined);
                            setAuditionPropItemId(null);
                            setAuditionLoop(true);
                          }}
                          onChangeAuditionProp={(itemId) => setAuditionPropItemId(itemId)}
                          onChangeAuditionGrip={(grip) => setAuditionPropGrip(grip)}
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 3: BEHAVIOR & SKILLS */}
              {cardTab === 'behavior' && (
                <div className="space-y-3">
                  <CastBehaviorPanel
                    store={store}
                    focusedTarget={effectiveTarget}
                    selectedEntity={currentEntity}
                    onRehearseCard={triggerRehearsalCard}
                  />

                  {hasSkillsSupport && (
                    <div className="rounded-2xl bg-[#E6F0E4] dark:bg-[#15251B] border-2 border-[#365B43] overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setShowSkillsDrawer((v) => !v)}
                        className="w-full px-3 py-2 flex items-center justify-between text-xs font-black uppercase tracking-wider text-slate-900 dark:text-[#F3C454]"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <Sparkles size={13} />
                          <span>Special Skills &amp; Abilities</span>
                        </span>
                        <ChevronDown
                          size={14}
                          className={`transition-transform ${showSkillsDrawer ? 'rotate-180' : ''}`}
                        />
                      </button>
                      {showSkillsDrawer && (
                        <div className="p-2.5 pt-1 border-t border-[#365B43]/50">
                          <CastSkillsPanel
                            store={store}
                            focusedTarget={effectiveTarget}
                            selectedEntity={currentEntity}
                            onCelebrateSkill={(slot, fxName) => {
                              setAuditionSlot(slot);
                              setAuditionLoop(false);
                              setMotionPlayNonce((n) => n + 1);
                              triggerFx(fxName);
                            }}
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* Dual Split-Screen Maker Portal (Character vs Creature) */}
      <CharacterOrCreaturePortalModal
        open={showingMakerPortal}
        onClose={() => setShowingMakerPortal(false)}
        onChooseCharacter={() => {
          setShowingMakerPortal(false);
          store.openCharacterMaker();
        }}
        onChooseCreature={() => {
          setShowingMakerPortal(false);
          store.openMonsterMaker();
        }}
        onSkipToPopulate={() => {
          setShowingMakerPortal(false);
          setShowingAdd(true);
        }}
      />

      {/* Add Preset Character / Creature / Object Modal */}
      {showingAdd && (
        <AddEntityModal
          savedMonsters={currentProject.customMonsters}
          onOpenMonsterStudio={() => {
            setShowingAdd(false);
            store.openMonsterMaker();
          }}
          onSpawnMonster={(mon) => {
            store.spawnMonsterEntity(mon);
            setSelectedSection('cast');
            setFocusedTarget('entity');
          }}
          onClose={() => setShowingAdd(false)}
          onAdd={(kind, name) => {
            const added = store.addEntity(kind, name);
            setSelectedSection(EntityKindMeta[added.kind].section);
            setFocusedTarget('entity');
          }}
        />
      )}

      {vertexPaintEntityId !== null && (
        <VertexPaintModal
          store={store}
          initialEntityId={vertexPaintEntityId}
          onClose={() => setVertexPaintEntityId(null)}
        />
      )}

      {chatStudioState !== null && (
        <ChatBubbleStudioModal
          store={store}
          initialTarget={chatStudioState.target}
          initialTab={chatStudioState.tab}
          onClose={() => setChatStudioState(null)}
        />
      )}
    </div>
  );
};

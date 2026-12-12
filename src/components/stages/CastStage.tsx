import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Backpack,
  Box,
  Clapperboard,
  Heart,
  Play,
  Plus,
  Sparkles,
  User,
  Workflow,
  X,
} from 'lucide-react';
import {
  buildRehearsalCuesForCard,
  DEFAULT_GRIP_TRANSFORM,
  isCharacterEntityKind,
  resolveProjectStartingEquipment,
  type CastSectionId,
} from '../../data/castHelpers';
import { EntityKindMeta } from '../../data/registries';
import {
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
import { ChatBubbleStudioModal, type ChatStudioTarget } from '../character/ChatBubbleStudioModal';
import { AssetThumbnail } from '../ui/AssetThumbnail';
import { AddEntityModal } from '../world/AddEntityModal';
import { VertexPaintModal } from '../world/VertexPaintModal';
import { CastReadyViewport3D } from './CastReadyViewport3D';
import { CastBehaviorPanel } from './cast/CastBehaviorPanel';
import { CastIdentityPanel } from './cast/CastIdentityPanel';
import { CastInventoryPanel } from './cast/CastInventoryPanel';
import { CastMotionsPanel } from './cast/CastMotionsPanel';
import { CastSkillsPanel } from './cast/CastSkillsPanel';
import { CastStatsPanel } from './cast/CastStatsPanel';

interface RailSectionDef {
  id: CastSectionId;
  label: string;
  objectLabel?: string;
  icon: React.ComponentType<{ size?: number; strokeWidth?: number }>;
  accent: string;
}

const RAIL_SECTIONS: RailSectionDef[] = [
  { id: 'identity', label: 'Look', objectLabel: 'Object', icon: User, accent: '#34D399' },
  { id: 'motions', label: 'Motions', objectLabel: 'States', icon: Clapperboard, accent: '#F3C454' },
  { id: 'stats', label: 'Stats', objectLabel: 'Tuning', icon: Heart, accent: '#FB7185' },
  { id: 'skills', label: 'Skills', icon: Sparkles, accent: '#38BDF8' },
  { id: 'inventory', label: 'Gear & Bag', objectLabel: 'Rewards', icon: Backpack, accent: '#FBBF24' },
  { id: 'behavior', label: 'Behavior', icon: Workflow, accent: '#A78BFA' },
];

export const CastStage: React.FC<{ store: MakerStore }> = ({ store }) => {
  const { currentProject, currentLevel, currentEntity, setSelectedSection } = store;
  const aiPanelState = useContextualAiPanelState();

  const [focusedTarget, setFocusedTarget] = useState<'hero' | 'entity'>('hero');
  const [activeSection, setActiveSection] = useState<CastSectionId>('motions');
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [showTreeCompare, setShowTreeCompare] = useState(false);

  // Modal states preserved from existing Cast workflows
  const [showingAdd, setShowingAdd] = useState(false);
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

  // Keep audition synced cleanly when switching target hero/entity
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

  // Ensure Skills tab stays valid when switching to plain props/doors
  const isCharacterActor =
    effectiveTarget === 'hero' ||
    !currentEntity ||
    isCharacterEntityKind(currentEntity.kind) ||
    Boolean(currentEntity.creatureType) ||
    Boolean(currentEntity.monsterConfig) ||
    Boolean(currentEntity.isBuddy);

  const visibleRailSections = useMemo(
    () =>
      RAIL_SECTIONS.filter((sec) => {
        if (sec.id === 'skills') {
          return isCharacterActor || currentEntity?.kind === 'puzzle';
        }
        return true;
      }),
    [isCharacterActor, currentEntity?.kind]
  );

  useEffect(() => {
    if (!visibleRailSections.some((s) => s.id === activeSection)) {
      setActiveSection('identity');
    }
  }, [visibleRailSections, activeSection]);

  if (!currentProject || !currentLevel) return null;

  const heroCustomAsset = currentProject.heroCustomAssetId
    ? store.customAssets.find((a) => a.id === currentProject.heroCustomAssetId) ?? null
    : null;

  const currentEntityCustomAsset = currentEntity?.customAssetId
    ? store.customAssets.find((a) => a.id === currentEntity.customAssetId) ?? null
    : null;

  const castCharacters = currentLevel.entities.filter(
    (e) => isCharacterEntityKind(e.kind) || e.creatureType || e.monsterConfig || e.isBuddy
  );
  const worldObjects = currentLevel.entities.filter(
    (e) => !(isCharacterEntityKind(e.kind) || e.creatureType || e.monsterConfig || e.isBuddy)
  );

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

  const handleSelectActor = (value: string) => {
    if (value === '__hero__') {
      store.setSelectedEntityID(null);
      setFocusedTarget('hero');
    } else {
      store.setSelectedEntityID(value);
      setFocusedTarget('entity');
    }
  };

  const startingEquipment = resolveProjectStartingEquipment(currentProject);
  const activeSectionMeta =
    visibleRailSections.find((s) => s.id === activeSection) ?? visibleRailSections[0];
  const sectionHeading =
    !isCharacterActor && activeSectionMeta?.objectLabel
      ? activeSectionMeta.objectLabel
      : activeSectionMeta?.label ?? 'Inspect';

  return (
    <div className="relative w-full h-full min-h-0 overflow-hidden bg-[#183823] select-none">
      {/* 1. Full-Bleed Open Green Stage Viewport */}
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

      {/* 2. Top-Center Spotlight Actor Switcher */}
      <div className="pointer-events-none absolute top-3 left-3 right-3 z-20 flex justify-center">
        <div className="pointer-events-auto flex items-center gap-1.5 px-2 py-1.5 rounded-2xl bg-[#0D2115]/90 border border-white/15 shadow-xl max-w-full">
          <AssetThumbnail
            entity={effectiveTarget === 'entity' ? currentEntity ?? undefined : undefined}
            customAsset={effectiveTarget === 'hero' ? heroCustomAsset : currentEntityCustomAsset}
            hero={
              effectiveTarget === 'hero'
                ? { body: currentProject.heroBody, colors: currentProject.heroColors }
                : undefined
            }
            size={30}
            rounded="rounded-xl"
            alt={activeActorName}
          />

          <select
            value={effectiveTarget === 'hero' || !currentEntity ? '__hero__' : currentEntity.id}
            onChange={(e) => handleSelectActor(e.target.value)}
            aria-label="Spotlight character or object"
            className="max-w-[175px] sm:max-w-[230px] bg-transparent text-xs sm:text-sm font-black text-white pr-2 py-1 focus:outline-none cursor-pointer truncate"
          >
            <option value="__hero__" className="bg-[#102418] text-white">
              ★ {currentProject.heroName || 'Hero'} (Hero)
            </option>
            {castCharacters.length > 0 && (
              <optgroup label="Cast & Creatures" className="bg-[#102418] text-emerald-200">
                {castCharacters.map((ent) => (
                  <option key={ent.id} value={ent.id} className="bg-[#102418] text-white">
                    {ent.name} ({EntityKindMeta[ent.kind].title})
                  </option>
                ))}
              </optgroup>
            )}
            {worldObjects.length > 0 && (
              <optgroup label="Props & Objects" className="bg-[#102418] text-amber-200">
                {worldObjects.map((ent) => (
                  <option key={ent.id} value={ent.id} className="bg-[#102418] text-white">
                    {ent.name} ({EntityKindMeta[ent.kind].title})
                  </option>
                ))}
              </optgroup>
            )}
          </select>

          <button
            type="button"
            onClick={() => setShowingAdd(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#0B1D12] text-[11px] font-black transition-colors shrink-0"
            title="Add character, creature, or object"
          >
            <Plus size={13} strokeWidth={3} />
            <span className="hidden sm:inline">Add</span>
          </button>

          <button
            type="button"
            onClick={() => store.openMonsterMaker()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/18 text-[#F3C454] text-[11px] font-extrabold transition-colors shrink-0"
            title="Open 4-Legged Creature & Monster Maker"
          >
            <Sparkles size={13} />
            <span className="hidden md:inline">Creature</span>
          </button>
        </div>
      </div>

      {/* 3. Chunky Floating Left Icon Medallion Rail */}
      <nav
        aria-label="Cast preparation sections"
        className="pointer-events-none absolute left-3 sm:left-5 top-16 sm:top-1/2 sm:-translate-y-1/2 z-20 flex sm:flex-col gap-1.5 sm:gap-2.5 max-w-[calc(100%-24px)] overflow-x-auto sm:overflow-visible pb-1 sm:pb-0"
      >
        {visibleRailSections.map((sec) => {
          const Icon =
            sec.id === 'identity' && !isCharacterActor ? Box : sec.icon;
          const active = drawerOpen && activeSection === sec.id && !aiPanelState.isOpen;
          const displayLabel =
            !isCharacterActor && sec.objectLabel ? sec.objectLabel : sec.label;

          return (
            <button
              key={sec.id}
              type="button"
              onClick={() => {
                if (aiPanelState.isOpen) {
                  setContextualAiPanelOpen(false);
                }
                if (activeSection === sec.id && drawerOpen) {
                  setDrawerOpen(false);
                } else {
                  setActiveSection(sec.id);
                  setDrawerOpen(true);
                }
              }}
              className={`pointer-events-auto group flex items-center gap-2.5 px-2.5 py-2 sm:px-3 sm:py-2.5 rounded-2xl transition-all shrink-0 border ${
                active
                  ? 'bg-[#0C2014]/95 border-[#F3C454]/80 text-white shadow-xl sm:translate-x-1'
                  : 'bg-[#0F2418]/80 border-white/12 text-emerald-100/85 hover:bg-[#143020]/95 hover:text-white shadow-md'
              }`}
              title={displayLabel}
            >
              <span
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center shrink-0 transition-transform group-hover:scale-105"
                style={{
                  backgroundColor: active ? sec.accent : 'rgba(255,255,255,0.09)',
                  color: active ? '#0B1D12' : sec.accent,
                }}
              >
                <Icon size={17} strokeWidth={2.3} />
              </span>
              <span className="text-xs font-extrabold tracking-tight pr-1 whitespace-nowrap">
                {displayLabel}
              </span>
            </button>
          );
        })}
      </nav>

      {/* 4. Single Minimalist Right Contextual Sheet (No backdrop-blur over 3D canvas) */}
      {(drawerOpen || aiPanelState.isOpen) && (
        <aside
          className="absolute z-20 right-2 sm:right-4 left-2 sm:left-auto bottom-16 sm:bottom-4 sm:top-16 sm:w-[370px] max-h-[54vh] sm:max-h-none rounded-3xl bg-[#0D2115]/92 border border-white/14 shadow-2xl flex flex-col overflow-hidden"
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
              {/* Clean Translucent Header */}
              <div className="shrink-0 px-5 pt-4 pb-3 border-b border-white/10 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-200/65 truncate">
                    {activeActorName}
                  </div>
                  <h2 className="text-base font-black text-white tracking-tight truncate">
                    {sectionHeading}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="w-8 h-8 rounded-full bg-white/8 hover:bg-white/15 flex items-center justify-center text-emerald-100/80 hover:text-white transition-colors"
                  title="Collapse panel"
                >
                  <X size={15} />
                </button>
              </div>

              {/* Scrollable Sheet Content */}
              <div className="flex-1 min-h-0 overflow-y-auto maker-scroll px-5 py-4">
                {activeSection === 'identity' && (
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

                {activeSection === 'motions' && (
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
                )}

                {activeSection === 'stats' && (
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
                )}

                {activeSection === 'skills' && (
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
                )}

                {activeSection === 'inventory' && (
                  <CastInventoryPanel
                    store={store}
                    focusedTarget={effectiveTarget}
                    selectedEntity={currentEntity}
                  />
                )}

                {activeSection === 'behavior' && (
                  <CastBehaviorPanel
                    store={store}
                    focusedTarget={effectiveTarget}
                    selectedEntity={currentEntity}
                    onRehearseCard={triggerRehearsalCard}
                  />
                )}
              </div>
            </>
          )}
        </aside>
      )}

      {/* 5. Bottom-Center Test in Game Primary CTA */}
      <div className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 z-20 hidden sm:flex items-center">
        <button
          type="button"
          onClick={() => store.setIsPlaying(true)}
          className="pointer-events-auto inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#F3C454] hover:bg-[#FDE047] text-[#171C18] text-xs font-black shadow-xl transition-transform hover:scale-[1.03] active:scale-[0.98]"
        >
          <Play size={14} fill="currentColor" />
          <span>Test in Game</span>
        </button>
      </div>

      {/* Modals */}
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

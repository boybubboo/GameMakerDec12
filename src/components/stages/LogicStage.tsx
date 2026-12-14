import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Clapperboard,
  ListChecks,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Workflow,
  Wand2,
  X,
} from 'lucide-react';
import {
  requestOpenContextualAiModal,
  setContextualAiPanelOpen,
  useContextualAiPanelState,
} from '../../ai/studioBridge';
import { resolveDualInteractionMeta } from '../../data/dualInteractions';
import {
  BehaviorVocabulary,
  EntityKindMeta,
} from '../../data/registries';
import type { MakerStore } from '../../store/useMakerStore';
import type { BehaviorCard, CardClause, CustomClipSlot, LevelEntity } from '../../types/maker';
import { resolveLogicPlayAnimationTarget } from '../../three/animation/universalMotionAdapter';
import { uid } from '../../utils/terrain';
import { ClauseDetailControl } from '../logic/ClauseDetailControl';
import { ContextualAiPanel } from '../ai/ContextualAiModal';
import { LogicFlowWorkspace } from '../logic/LogicFlowModal';
import { AssetThumbnail } from '../ui/AssetThumbnail';
import { EmptyHint, MakerCard } from '../ui/MakerUI';
import {
  DrawnLogicIcon,
  EMBOSSED_PANEL_CLASS,
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_DARKER,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../world/DrawnWorldIcons';
import { LogicCharacterViewport3D } from './LogicCharacterViewport3D';

class LogicPanelErrorBoundary extends React.Component<
  { fallbackTitle: string; children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { fallbackTitle: string; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(err: unknown) {
    return {
      hasError: true,
      message: err instanceof Error ? err.message : 'Unexpected error',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex-1 h-full min-h-[200px] flex flex-col items-center justify-center p-6 text-center bg-[#142219] text-[#E5E0D3] gap-2">
          <div className="text-sm font-extrabold">{this.props.fallbackTitle}</div>
          <p className="text-xs text-[#AFC3B4] max-w-md">{this.state.message}</p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, message: '' })}
            className="mt-1 px-3 py-1.5 rounded-xl bg-[#F3C454] text-[#171C18] text-xs font-black"
          >
            Retry
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const isCharacterOrCreature = (e: LevelEntity): boolean => {
  if (e.mechTemplate || e.buildingBlock || e.platformerAddon) return false;
  if (e.kind === 'hero' || e.kind === 'npc' || e.kind === 'baddie') return true;
  if (e.creatureType || e.monsterConfig || e.isBuddy) return true;
  return false;
};

const getEntityBadgeInfo = (e: LevelEntity) => {
  if (e.kind === 'hero') return { label: 'Hero', color: 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-300' };
  if (e.kind === 'baddie' || e.monsterConfig) {
    return {
      label: e.isBoss ? 'Boss' : 'Baddie',
      color: 'bg-rose-500/20 text-rose-800 dark:text-rose-300',
    };
  }
  if (e.creatureType || e.isBuddy) {
    return {
      label: e.isBuddy ? 'Buddy' : (e.creatureType || 'Critter'),
      color: 'bg-amber-500/20 text-amber-800 dark:text-amber-300',
    };
  }
  if (e.kind === 'npc') return { label: 'NPC', color: 'bg-sky-500/20 text-sky-800 dark:text-sky-300' };
  if (e.kind === 'treasure') return { label: 'Chest', color: 'bg-amber-500/20 text-amber-800 dark:text-amber-300' };
  if (e.kind === 'door') return { label: 'Door', color: 'bg-amber-700/20 text-amber-900 dark:text-amber-200' };
  if (e.kind === 'trap') return { label: 'Trap', color: 'bg-rose-500/20 text-rose-800 dark:text-rose-300' };
  if (e.kind === 'platform') return { label: 'Platform', color: 'bg-teal-500/20 text-teal-800 dark:text-teal-300' };
  if (e.kind === 'key') return { label: 'Key', color: 'bg-yellow-500/20 text-yellow-800 dark:text-yellow-300' };
  if (e.kind === 'sign') return { label: 'Sign', color: 'bg-amber-600/20 text-amber-900 dark:text-amber-200' };
  if (e.mechTemplate) return { label: 'Mechanism', color: 'bg-purple-500/20 text-purple-800 dark:text-purple-300' };
  return { label: 'Prop', color: 'bg-emerald-600/20 text-emerald-800 dark:text-emerald-300' };
};

export const LogicStage: React.FC<{ store: MakerStore }> = ({ store }) => {
  const { currentLevel, currentEntity, currentProject } = store;
  const aiPanelState = useContextualAiPanelState();
  const [activeAction, setActiveAction] = useState<
    'idle' | 'wave' | 'chat' | 'sweep' | 'die' | 'knockdown' | 'hurt' | 'attack' | 'flee' | 'patrol' | 'dual'
  >('idle');
  const [activeSlot, setActiveSlot] = useState<CustomClipSlot | undefined>(undefined);
  const [activePartnerSlot, setActivePartnerSlot] = useState<CustomClipSlot | undefined>(undefined);
  const [speechText, setSpeechText] = useState<string>('Hello neighbor! Welcome to our village.');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'characters' | 'objects'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const actionTimersRef = useRef<number[]>([]);

  const clearActionTimers = () => {
    for (const id of actionTimersRef.current) {
      window.clearTimeout(id);
    }
    actionTimersRef.current = [];
  };

  useEffect(() => {
    return () => {
      clearActionTimers();
    };
  }, []);

  // Ensure an entity is selected so the 3D viewport is never blank on mount
  useEffect(() => {
    if (currentLevel && currentLevel.entities.length > 0) {
      if (!store.selectedEntityID || !currentLevel.entities.some((e) => e.id === store.selectedEntityID)) {
        store.setSelectedEntityID(currentLevel.entities[0].id);
      }
    }
  }, [currentLevel, store.selectedEntityID, store]);

  if (!currentLevel || !currentProject) return null;

  const logicMode = store.logicMode;
  const allEntities = currentLevel.entities;
  const castEntities = allEntities.filter(isCharacterOrCreature);
  const objectEntities = allEntities.filter((e) => !isCharacterOrCreature(e));

  const filteredEntities = allEntities.filter((e) => {
    if (categoryFilter === 'characters' && !isCharacterOrCreature(e)) return false;
    if (categoryFilter === 'objects' && isCharacterOrCreature(e)) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const nameMatch = e.name.toLowerCase().includes(q);
      const kindMatch = e.kind.toLowerCase().includes(q);
      const metaTitle = (EntityKindMeta[e.kind]?.title ?? '').toLowerCase().includes(q);
      return nameMatch || kindMatch || metaTitle;
    }
    return true;
  });

  const totalRules = allEntities.reduce(
    (sum, ent) => sum + (ent.cards?.length ?? 0),
    0
  );

  const handleTestRuleMotion = (card?: BehaviorCard) => {
    const actions = card?.actions ?? [];
    const actorName = currentEntity?.name || 'Character';

    clearActionTimers();

    if (actions.length === 0) {
      setActiveSlot('wave');
      setActivePartnerSlot(undefined);
      setActiveAction('wave');
      setSpeechText(`${actorName} waves hello!`);
      actionTimersRef.current.push(
        window.setTimeout(() => {
          setActiveSlot(undefined);
          setActivePartnerSlot(undefined);
          setActiveAction('idle');
          actionTimersRef.current = [];
        }, 3000)
      );
      return;
    }

    // Sequence multiple actions over time (e.g., say something then run away or fall down dead)
    actions.forEach((act, idx) => {
      const delayMs = idx * 2200;
      const timer = window.setTimeout(() => {
        const k = act.key.toLowerCase();
        const detail = (act.detail || '').toLowerCase();

        let nextAction:
          | 'idle'
          | 'wave'
          | 'chat'
          | 'sweep'
          | 'die'
          | 'knockdown'
          | 'hurt'
          | 'attack'
          | 'flee'
          | 'patrol'
          | 'dual' = 'wave';
        let nextSlot: CustomClipSlot | undefined = undefined;
        let nextPartnerSlot: CustomClipSlot | undefined = undefined;
        let text = act.detail || `${actorName} acts`;

        const resolveSlotForQuery = (query: string): CustomClipSlot | undefined => {
          const trimmed = query.trim();
          if (!trimmed) return undefined;
          const cat =
            currentEntity?.kind === 'baddie'
              ? 'enemy'
              : currentEntity?.kind === 'hero'
              ? 'hero'
              : 'npc';
          return resolveLogicPlayAnimationTarget({
            detail: trimmed,
            actorCategory: cat,
            project: currentProject,
            entity: currentEntity,
          }).slot;
        };

        if (k === 'dualinteract') {
          const meta = resolveDualInteractionMeta(act.detail);
          nextAction = 'dual';
          nextSlot = meta.npcActiveSlot;
          nextPartnerSlot = meta.heroActiveSlot;
          text = `${actorName}: "${meta.npcInviteLine}" (${meta.label})`;
        } else if (k.includes('chat') || k.includes('say') || k === 'showmessage') {
          nextAction = 'chat';
          nextSlot = k === 'chatwithneighbor' && act.detail ? resolveSlotForQuery(act.detail) ?? 'talk' : 'talk';
          text = act.detail || 'Hello neighbor!';
        } else if (
          k === 'flee' ||
          detail.includes('flee') ||
          detail.includes('run away') ||
          detail.includes('runaway')
        ) {
          nextAction = 'flee';
          nextSlot = 'run';
          text = act.detail || `${actorName} runs away!`;
        } else if (k === 'patrol') {
          nextAction = 'patrol';
          nextSlot = 'walk';
          text = act.detail || `${actorName} walks patrol path`;
        } else if (
          k === 'die' ||
          k === 'destroyself' ||
          detail === 'die' ||
          detail.includes('dead') ||
          detail.includes('fall') ||
          detail.includes('collapse') ||
          detail.includes('defeat')
        ) {
          nextAction = 'die';
          nextSlot = 'die';
          text = act.detail || `${actorName} falls down dead!`;
        } else if (
          k === 'knockdown' ||
          k === 'hurt' ||
          k === 'takedamage' ||
          detail === 'hurt' ||
          detail === 'knockdown'
        ) {
          nextAction = 'knockdown';
          nextSlot = detail === 'hurt' || k === 'hurt' || k === 'takedamage' ? 'hurt' : 'knockdown';
          text = act.detail || `${actorName} takes damage!`;
        } else if (
          k === 'attack' ||
          k === 'landandattack' ||
          k === 'randomattack' ||
          k === 'chase' ||
          k === 'enrage'
        ) {
          nextAction = 'attack';
          nextSlot = act.detail ? resolveSlotForQuery(act.detail) ?? 'attack' : 'attack';
          text =
            act.detail ||
            (k === 'chase' ? `${actorName} chases the player!` : `${actorName} attacks!`);
        } else if (k === 'doseasonalactivity') {
          nextAction = 'sweep';
          const seasonalDefault: CustomClipSlot =
            currentLevel.weather === 'snow' || currentLevel.season === 'winter'
              ? 'throwSnowball'
              : currentLevel.season === 'fall'
              ? 'chopWood'
              : currentLevel.season === 'spring'
              ? 'pickFruit'
              : 'swim';
          nextSlot = act.detail ? resolveSlotForQuery(act.detail) ?? seasonalDefault : seasonalDefault;
          text = act.detail || `${actorName} does ${nextSlot}!`;
        } else if (k === 'doyardchore') {
          nextAction = 'sweep';
          nextSlot = act.detail ? resolveSlotForQuery(act.detail) ?? 'sweep' : 'sweep';
          text = act.detail || `${actorName} does ${nextSlot}!`;
        } else if (k === 'eatordrink') {
          nextAction = 'sweep';
          nextSlot = act.detail ? resolveSlotForQuery(act.detail) ?? 'eat' : 'eat';
          text = act.detail || `${actorName} enjoys a ${nextSlot}!`;
        } else if (k === 'restathome') {
          nextAction = 'sweep';
          nextSlot = act.detail ? resolveSlotForQuery(act.detail) ?? 'sitObserve' : 'sitObserve';
          text = act.detail || `${actorName} rests (${nextSlot})`;
        } else if (k === 'playanimation' || k === 'playheromotion') {
          nextAction = 'sweep';
          nextSlot = act.detail ? resolveSlotForQuery(act.detail) ?? 'wave' : 'wave';
          text = act.detail || `${actorName} plays ${nextSlot}!`;
        } else if (
          k.includes('sweep') ||
          k.includes('chore') ||
          detail.includes('sweep') ||
          detail.includes('rake')
        ) {
          nextAction = 'sweep';
          nextSlot = detail.includes('rake') ? 'rake' : 'sweep';
          text = act.detail || `${actorName} sweeps up!`;
        } else if (k.includes('wave')) {
          nextAction = 'wave';
          nextSlot = 'wave';
          text = act.detail || `${actorName} waves!`;
        } else if (
          k.includes('open') ||
          detail.includes('open') ||
          k.includes('unlock')
        ) {
          nextAction = 'wave';
          text = act.detail || `${actorName} opens!`;
        } else if (
          k.includes('damage') ||
          k.includes('trap') ||
          k.includes('hazard') ||
          detail.includes('damage')
        ) {
          nextAction = 'attack';
          text = act.detail || `${actorName} triggers hazard!`;
        } else if (
          k.includes('reward') ||
          k.includes('give') ||
          k.includes('grant') ||
          detail.includes('item')
        ) {
          nextAction = 'wave';
          text = act.detail || `${actorName} grants reward!`;
        } else if (
          k.includes('sound') ||
          k.includes('chime') ||
          k.includes('playmusic')
        ) {
          nextAction = 'sweep';
          text = act.detail || `${actorName} plays chime!`;
        } else if (act.detail) {
          nextAction = 'sweep';
          nextSlot = resolveSlotForQuery(act.detail);
          text = act.detail;
        }

        setActiveSlot(nextSlot);
        setActivePartnerSlot(nextPartnerSlot);
        setActiveAction(nextAction);
        setSpeechText(text);

        if (idx === actions.length - 1) {
          const idleTimer = window.setTimeout(() => {
            setActiveSlot(undefined);
            setActivePartnerSlot(undefined);
            setActiveAction('idle');
            actionTimersRef.current = [];
          }, 3200);
          actionTimersRef.current.push(idleTimer);
        }
      }, delayMs);

      actionTimersRef.current.push(timer);
    });
  };

  const addQuickRecipeCard = (recipe: 'greet' | 'patrol' | 'chase' | 'treasure' | 'keyDoor') => {
    if (!currentEntity) return;
    let newCard: BehaviorCard;
    if (recipe === 'greet') {
      newCard = {
        id: uid(),
        when: { id: uid(), key: 'playerNear', detail: '12m' },
        conditions: [],
        actions: [
          { id: uid(), key: 'playAnimation', detail: 'wave' },
          { id: uid(), key: 'say', detail: 'Hello traveller! Welcome!' },
        ],
        isOnce: false,
        isEnabled: true,
      };
    } else if (recipe === 'patrol') {
      newCard = {
        id: uid(),
        when: { id: uid(), key: 'levelStarts', detail: '' },
        conditions: [],
        actions: [{ id: uid(), key: 'patrol', detail: '' }],
        isOnce: false,
        isEnabled: true,
      };
    } else if (recipe === 'chase') {
      newCard = {
        id: uid(),
        when: { id: uid(), key: 'seesPlayer', detail: '22m' },
        conditions: [],
        actions: [
          { id: uid(), key: 'chase', detail: '' },
          { id: uid(), key: 'attack', detail: '' },
        ],
        isOnce: false,
        isEnabled: true,
      };
    } else if (recipe === 'treasure') {
      newCard = {
        id: uid(),
        when: { id: uid(), key: 'playerTouches', detail: '' },
        conditions: [],
        actions: [
          { id: uid(), key: 'giveTreasure', detail: '3 coins' },
          { id: uid(), key: 'playSound', detail: 'coin chime' },
        ],
        isOnce: true,
        isEnabled: true,
      };
    } else {
      newCard = {
        id: uid(),
        when: { id: uid(), key: 'playerTouches', detail: '' },
        conditions: [{ id: uid(), key: 'hasKey', detail: '' }],
        actions: [{ id: uid(), key: 'openDoor', detail: '' }],
        isOnce: true,
        isEnabled: true,
      };
    }

    store.updateEntity(currentEntity.id, 'add starter rule', (ent) => ({
      ...ent,
      cards: [...(ent.cards ?? []), newCard],
    }));
    handleTestRuleMotion(newCard);
  };

  return (
    <div className="h-full min-h-0 flex flex-col overflow-hidden">
      {/* TOP RULES STUDIO HEADER BAR */}
      <div
        className={`shrink-0 mx-2.5 mt-2.5 sm:mx-3 rounded-2xl ${EMBOSSED_PANEL_CLASS} flex flex-wrap items-center justify-between gap-2.5 px-4 py-2`}
      >
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-2 pr-2.5 border-r-2 border-[#365B43]/60">
            <DrawnLogicIcon size={19} className="text-[#D99B26] dark:text-[#F3C454] shrink-0" />
            <span className="text-sm font-black uppercase tracking-wider whitespace-nowrap text-slate-900 dark:text-white">
              Rules Studio
            </span>
          </div>

          <div
            role="tablist"
            aria-label="Rules workspace mode"
            className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={logicMode === 'rules'}
              onClick={() => store.setLogicMode('rules')}
              className={`px-3 py-1.5 rounded-lg text-xs font-black uppercase tracking-wide inline-flex items-center gap-1.5 whitespace-nowrap ${EMBOSSED_TAB_BASE} ${
                logicMode === 'rules' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
              }`}
            >
              <ListChecks size={13} />
              <span>Sentence Blocks</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={logicMode === 'flow'}
              onClick={() => store.setLogicMode('flow')}
              className={`px-3 py-1.5 rounded-lg text-xs font-black uppercase tracking-wide inline-flex items-center gap-1.5 whitespace-nowrap ${EMBOSSED_TAB_BASE} ${
                logicMode === 'flow' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
              }`}
            >
              <Workflow size={13} />
              <span>Node Graph (Pro)</span>
            </button>
          </div>

          <span className="hidden md:inline text-xs font-extrabold text-[#41644D] dark:text-[#9CB8A5] tabular-nums">
            {totalRules} active rule{totalRules === 1 ? '' : 's'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => requestOpenContextualAiModal('logic')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black uppercase tracking-wide whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
          >
            <Wand2 size={13} />
            <span>AI Make Rules</span>
          </button>

          <button
            type="button"
            onClick={() => store.setShowingDirector(true)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black uppercase tracking-wide whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
          >
            <Clapperboard size={13} className="text-[#F3C454]" />
            <span>Story Director</span>
          </button>

          {currentEntity && (
            <button
              type="button"
              onClick={() => {
                store.addEmptyCard(currentEntity.id);
                if (logicMode !== 'rules') store.setLogicMode('rules');
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-black uppercase tracking-wide whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
            >
              <Plus size={13} strokeWidth={3} />
              <span>Add Rule</span>
            </button>
          )}
        </div>
      </div>

      {logicMode === 'flow' ? (
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {aiPanelState.isOpen && (
            <aside
              className={`w-full lg:w-80 shrink-0 lg:my-3 lg:ml-3 lg:h-[calc(100%-1.5rem)] lg:min-h-0 rounded-2xl ${EMBOSSED_PANEL_CLASS} overflow-hidden flex flex-col`}
            >
              <ContextualAiPanel
                store={store}
                initialContext={aiPanelState.preferredContext ?? 'logic'}
                embedded
                onClose={() => setContextualAiPanelOpen(false)}
              />
            </aside>
          )}
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden p-2.5 sm:p-3">
            <div className="flex-1 min-h-0 rounded-2xl overflow-hidden border-[3px] border-[#E0A82C] dark:border-[#F3C454] shadow-[0_5px_0_rgba(10,20,14,0.45)] flex flex-col">
              <LogicPanelErrorBoundary fallbackTitle="Flow Graph encountered an issue">
                <LogicFlowWorkspace
                  store={store}
                  embedded
                  onSwitchToRules={() => store.setLogicMode('rules')}
                />
              </LogicPanelErrorBoundary>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden maker-scroll">
          {/* LEFT SIDEBAR: WHO FOLLOWS RULES */}
          {aiPanelState.isOpen ? (
            <aside
              className={`w-full lg:w-80 shrink-0 lg:my-3 lg:ml-3 lg:h-[calc(100%-1.5rem)] lg:min-h-0 rounded-2xl ${EMBOSSED_PANEL_CLASS} overflow-hidden flex flex-col`}
            >
              <ContextualAiPanel
                store={store}
                initialContext={aiPanelState.preferredContext ?? 'logic'}
                embedded
                onClose={() => setContextualAiPanelOpen(false)}
              />
            </aside>
          ) : (
            <aside
              className={`w-full lg:w-80 shrink-0 lg:my-3 lg:ml-3 lg:h-[calc(100%-1.5rem)] lg:min-h-0 rounded-2xl ${EMBOSSED_PANEL_CLASS} lg:overflow-y-auto maker-scroll p-3 space-y-3`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="inline-block px-3 py-1 rounded-t-xl bg-[#F3C454] text-[#171C18] text-xs font-black uppercase tracking-wider border-2 border-b-0 border-[#2F503B]">
                    WHO FOLLOWS RULES
                  </span>
                  <span className="text-[10px] font-black uppercase tracking-wider text-[#41644D] dark:text-[#9CB8A5] pr-1">
                    {allEntities.length} in world
                  </span>
                </div>

                <div className="p-2.5 rounded-b-2xl rounded-tr-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
                  <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43]">
                    {(
                      [
                        ['all', `All (${allEntities.length})`],
                        ['characters', `Cast (${castEntities.length})`],
                        ['objects', `Props (${objectEntities.length})`],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setCategoryFilter(id)}
                        className={`py-1 px-1.5 rounded-lg text-[10px] font-black uppercase tracking-wide text-center transition-colors ${
                          categoryFilter === id
                            ? 'bg-[#F3C454] text-[#171C18] border border-[#2F503B]'
                            : 'text-[#41644D] dark:text-[#9CB8A5] hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {allEntities.length > 4 && (
                    <div className="relative">
                      <Search
                        size={13}
                        className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#41644D] dark:text-[#9CB8A5]"
                      />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Find character or prop…"
                        className="w-full pl-8 pr-7 py-1.5 rounded-xl text-xs font-bold bg-[#E6F0E4] dark:bg-[#15251B] border-2 border-[#365B43] text-slate-900 dark:text-white focus:outline-none focus:border-[#F3C454]"
                      />
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => setSearchQuery('')}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                        >
                          <X size={12} />
                        </button>
                      )}
                    </div>
                  )}

                  {filteredEntities.length === 0 ? (
                    <div className="p-4 rounded-xl border-2 border-dashed border-[#365B43] text-center text-xs font-bold text-[#41644D] dark:text-[#9CB8A5]">
                      {allEntities.length === 0
                        ? 'Place characters, creatures, or props in World or Cast first to give them rules!'
                        : 'No matching characters or props.'}
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {filteredEntities.map((ent) => {
                        const cardCount = ent.cards?.length ?? 0;
                        const selected = ent.id === store.selectedEntityID;
                        const badge = getEntityBadgeInfo(ent);
                        const customAsset = ent.customAssetId
                          ? store.customAssets.find((a) => a.id === ent.customAssetId) ?? null
                          : null;
                        return (
                          <button
                            key={ent.id}
                            type="button"
                            onClick={() => {
                              store.setSelectedEntityID(ent.id);
                              setActiveAction('idle');
                            }}
                            className={`w-full flex items-center gap-2.5 p-2 rounded-xl border-2 text-left transition-all ${
                              selected
                                ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18] shadow-[0_3px_0_rgba(10,20,14,0.4)]'
                                : 'bg-[#E6F0E4] dark:bg-[#15251B] border-[#365B43] text-slate-900 dark:text-white hover:border-[#F3C454]/70'
                            }`}
                          >
                            <AssetThumbnail
                              entity={ent}
                              customAsset={customAsset}
                              size={36}
                              rounded="rounded-xl"
                              alt={ent.name}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-1">
                                <div className="text-xs font-black truncate">{ent.name}</div>
                                <span
                                  className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded shrink-0 ${
                                    selected ? 'bg-[#171C18] text-[#F3C454]' : badge.color
                                  }`}
                                >
                                  {badge.label}
                                </span>
                              </div>
                              <div className="text-[10px] font-bold opacity-75">
                                {cardCount > 0
                                  ? `${cardCount} rule${cardCount === 1 ? '' : 's'}`
                                  : 'No rules yet'}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </aside>
          )}

          {/* MAIN WORKSPACE: LIVE 3D REHEARSAL STAGE + SNAP-TOGETHER WHEN -> DO BLOCKS */}
          <main className="shrink-0 lg:shrink lg:flex-1 lg:h-full lg:min-h-0 lg:min-w-0 lg:overflow-y-auto maker-scroll p-3 sm:p-4 space-y-4">
            {currentEntity ? (
              <>
                {/* BOX 1: LIVE 3D REHEARSAL STAGE */}
                <div>
                  <div className="flex items-center justify-between">
                    <span className="inline-block px-3 py-1 rounded-t-xl bg-[#F3C454] text-[#171C18] text-xs font-black uppercase tracking-wider border-2 border-b-0 border-[#2F503B]">
                      3D REHEARSAL STAGE · {currentEntity.name}
                    </span>
                    <span className="hidden sm:inline text-[11px] font-extrabold text-[#41644D] dark:text-[#9CB8A5] pr-1">
                      Tap ▶ Test on any rule to watch it act out!
                    </span>
                  </div>

                  <div className="relative rounded-b-2xl rounded-tr-2xl overflow-hidden border-[3px] border-[#E0A82C] dark:border-[#F3C454] shadow-[0_5px_0_rgba(10,20,14,0.45)] h-[245px] bg-[#0B1710]">
                    <LogicPanelErrorBoundary fallbackTitle="3D Viewport failed to load">
                      <LogicCharacterViewport3D
                        project={currentProject}
                        level={currentLevel}
                        customAssets={store.customAssets}
                        selectedEntity={currentEntity}
                        activeAction={activeAction}
                        activeSlot={activeSlot}
                        activePartnerSlot={activePartnerSlot}
                        speechText={speechText}
                      />
                    </LogicPanelErrorBoundary>
                  </div>
                </div>

                {/* BOX 2: SNAP-TOGETHER GAME RULES */}
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-block px-3 py-1 rounded-t-xl bg-[#F3C454] text-[#171C18] text-xs font-black uppercase tracking-wider border-2 border-b-0 border-[#2F503B]">
                      GAME RULES ({currentEntity.cards?.length ?? 0})
                    </span>

                    {/* 1-Tap Kid-Friendly Starter Rule Stamps */}
                    <div className="flex flex-wrap items-center gap-1.5 pb-1">
                      <span className="text-[10px] font-black uppercase tracking-wider text-[#41644D] dark:text-[#9CB8A5] hidden xl:inline">
                        Quick Stamp:
                      </span>
                      {isCharacterOrCreature(currentEntity) ? (
                        <>
                          <button
                            type="button"
                            onClick={() => addQuickRecipeCard('greet')}
                            className={`px-2.5 py-1 rounded-xl text-[11px] font-extrabold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                          >
                            👋 Wave &amp; Say Hi
                          </button>
                          <button
                            type="button"
                            onClick={() => addQuickRecipeCard('patrol')}
                            className={`px-2.5 py-1 rounded-xl text-[11px] font-extrabold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                          >
                            🚶 Patrol
                          </button>
                          <button
                            type="button"
                            onClick={() => addQuickRecipeCard('chase')}
                            className={`px-2.5 py-1 rounded-xl text-[11px] font-extrabold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                          >
                            ⚔️ Chase &amp; Attack
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => addQuickRecipeCard('treasure')}
                            className={`px-2.5 py-1 rounded-xl text-[11px] font-extrabold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                          >
                            🎁 Give Coins
                          </button>
                          <button
                            type="button"
                            onClick={() => addQuickRecipeCard('keyDoor')}
                            className={`px-2.5 py-1 rounded-xl text-[11px] font-extrabold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                          >
                            🔑 Open w/ Key
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => store.addEmptyCard(currentEntity.id)}
                        className={`inline-flex items-center gap-1 px-3 py-1 rounded-xl text-[11px] font-black uppercase ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
                      >
                        <Plus size={12} strokeWidth={3} />
                        <span>Blank Rule</span>
                      </button>
                    </div>
                  </div>

                  <div className="p-3 rounded-b-2xl rounded-tr-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-3">
                    {(currentEntity.cards?.length ?? 0) === 0 ? (
                      <div className="p-6 rounded-2xl bg-[#E6F0E4] dark:bg-[#15251B] border-2 border-dashed border-[#365B43] text-center space-y-3">
                        <div className="text-sm font-black text-slate-900 dark:text-white">
                          {currentEntity.name} doesn&apos;t have any rules yet!
                        </div>
                        <p className="text-xs font-bold text-[#41644D] dark:text-[#9CB8A5] max-w-md mx-auto">
                          Tap one of the quick stamps above (like <strong>👋 Wave &amp; Say Hi</strong>) or start a blank <strong>WHEN ➔ DO</strong> rule block below.
                        </p>
                        <button
                          type="button"
                          onClick={() => store.addEmptyCard(currentEntity.id)}
                          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black uppercase ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
                        >
                          <Plus size={14} strokeWidth={3} />
                          <span>Create First Rule</span>
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {(currentEntity.cards ?? []).map((card, idx) => (
                          <RuleCardRow
                            key={card.id}
                            entity={currentEntity}
                            card={card}
                            number={idx + 1}
                            store={store}
                            onTriggerMotion={() => handleTestRuleMotion(card)}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </>
            ) : (
              <MakerCard>
                <EmptyHint
                  symbol="arrow.triangle.branch"
                  title="Pick someone on the left"
                  message="Choose any character, creature, or prop from WHO FOLLOWS RULES to build their game rules."
                />
              </MakerCard>
            )}
          </main>
        </div>
      )}
    </div>
  );
};

const RuleCardRow: React.FC<{
  entity: LevelEntity;
  card: BehaviorCard;
  number: number;
  store: MakerStore;
  onTriggerMotion: () => void;
}> = ({ entity, card, number, store, onTriggerMotion }) => {
  const updateCard = (updater: (c: BehaviorCard) => BehaviorCard, recordUndo = true) => {
    store.updateEntity(
      entity.id,
      'edit rule',
      (ent) => ({
        ...ent,
        cards: (ent.cards ?? []).map((c) => (c.id === card.id ? updater(c) : c)),
      }),
      recordUndo
    );
  };

  const deleteCard = () => {
    store.updateEntity(entity.id, 'delete rule', (ent) => ({
      ...ent,
      cards: (ent.cards ?? []).filter((c) => c.id !== card.id),
    }));
  };

  const whenClause = card.when ?? { id: 'when', key: 'levelStarts', detail: '' };
  const whenDef = BehaviorVocabulary.events.find((e) => e.key === whenClause.key);
  const conditions: CardClause[] = card.conditions ?? [];
  const actions: CardClause[] = card.actions ?? [];

  const addCondition = () => {
    updateCard((c) => ({
      ...c,
      conditions: [...(c.conditions ?? []), { id: uid(), key: 'hasKey', detail: '' }],
    }));
  };

  const updateConditionKey = (condId: string, nextKey: string) => {
    updateCard((c) => ({
      ...c,
      conditions: (c.conditions ?? []).map((x) =>
        x.id === condId
          ? { ...x, key: nextKey, detail: nextKey === x.key ? x.detail : '' }
          : x
      ),
    }));
  };

  const updateConditionDetail = (
    condId: string,
    detail: string,
    recordUndo = false
  ) => {
    updateCard(
      (c) => ({
        ...c,
        conditions: (c.conditions ?? []).map((x) =>
          x.id === condId ? { ...x, detail } : x
        ),
      }),
      recordUndo
    );
  };

  const removeCondition = (condId: string) => {
    updateCard((c) => ({
      ...c,
      conditions: (c.conditions ?? []).filter((x) => x.id !== condId),
    }));
  };

  const addAction = () => {
    updateCard((c) => ({
      ...c,
      actions: [
        ...(c.actions ?? []),
        { id: uid(), key: 'say', detail: 'Hello neighbor!' },
      ],
    }));
  };

  const updateActionKey = (actId: string, nextKey: string) => {
    updateCard((c) => ({
      ...c,
      actions: (c.actions ?? []).map((x) =>
        x.id === actId
          ? {
              ...x,
              key: nextKey,
              detail:
                nextKey === x.key
                  ? x.detail
                  : nextKey === 'say'
                  ? 'Hello neighbor!'
                  : '',
            }
          : x
      ),
    }));
  };

  const updateActionDetail = (
    actId: string,
    detail: string,
    recordUndo = false
  ) => {
    updateCard(
      (c) => ({
        ...c,
        actions: (c.actions ?? []).map((x) =>
          x.id === actId ? { ...x, detail } : x
        ),
      }),
      recordUndo
    );
  };

  const removeAction = (actId: string) => {
    updateCard((c) => ({
      ...c,
      actions: (c.actions ?? []).filter((x) => x.id !== actId),
    }));
  };

  return (
    <div
      onClick={onTriggerMotion}
      className="rounded-2xl p-3 bg-[#E6F0E4] dark:bg-[#15251B] border-[3px] border-[#365B43] hover:border-[#F3C454] shadow-[0_4px_0_rgba(10,20,14,0.35)] flex flex-col xl:flex-row xl:items-start gap-2.5 cursor-pointer transition-all"
      title="Tap to test this rule in the 3D Rehearsal Stage"
    >
      {/* Rule Number Badge */}
      <div className="flex items-center justify-between xl:justify-start gap-2 shrink-0 xl:pt-1">
        <span className="w-7 h-7 rounded-xl bg-[#171C18] border-2 border-[#F3C454] text-[#F3C454] text-xs font-black flex items-center justify-center shadow">
          {number}
        </span>

        {/* Mobile Test & Delete Buttons */}
        <div className="flex xl:hidden items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={onTriggerMotion}
            className={`px-3 py-1 rounded-xl text-xs font-black uppercase inline-flex items-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
          >
            <Play size={11} fill="currentColor" />
            <span>Test</span>
          </button>
          <button
            type="button"
            onClick={deleteCard}
            className="p-1.5 rounded-xl text-slate-500 hover:text-[#F2545B]"
            title="Delete rule"
          >
            <Trash2 size={15} />
          </button>
        </div>
      </div>

      {/* BLOCK 1: GOLD "WHEN" TRIGGER BLOCK */}
      <div
        className="flex-1 min-w-[200px] p-2.5 rounded-xl bg-[#F3C454]/18 border-2 border-[#E0A82C]/70 space-y-1.5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-1.5">
          <span className="inline-block px-2 py-0.5 rounded-md bg-[#F3C454] text-[#171C18] text-[10px] font-black uppercase tracking-wider border border-[#2F503B]">
            WHEN
          </span>
          {conditions.length === 0 && (
            <button
              type="button"
              onClick={addCondition}
              className="px-2 py-0.5 rounded-md bg-black/10 dark:bg-white/10 hover:bg-[#F3C454]/30 text-[10px] font-black uppercase tracking-wide text-slate-700 dark:text-[#F3C454]"
              title="Add an optional condition (e.g. Only if player has a key)"
            >
              + Only If…
            </button>
          )}
        </div>

        <select
          value={whenClause.key}
          onChange={(e) =>
            updateCard((c) => ({
              ...c,
              when: { ...(c.when ?? whenClause), key: e.target.value },
            }))
          }
          className="w-full px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-extrabold text-slate-900 dark:text-white focus:outline-none"
        >
          {BehaviorVocabulary.events.map((ev) => (
            <option key={ev.key} value={ev.key}>
              {ev.label}
            </option>
          ))}
        </select>

        {whenDef?.needsDetail && (
          <ClauseDetailControl
            clauseKey={whenClause.key}
            value={whenClause.detail ?? ''}
            placeholder={whenDef.detailHint}
            motionPresets={store.currentProject?.customMotionLibrary}
            onChange={(nextDetail, isDiscrete) =>
              updateCard(
                (c) => ({
                  ...c,
                  when: { ...(c.when ?? whenClause), detail: nextDetail },
                }),
                isDiscrete
              )
            }
          />
        )}

        {/* CONTEXTUAL "ONLY IF" BLOCK (HIDDEN UNLESS CONDITIONS ARE ADDED!) */}
        {conditions.length > 0 && (
          <div className="pt-2 mt-1.5 border-t border-[#E0A82C]/50 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="inline-block px-2 py-0.5 rounded-md bg-amber-500 text-[#171C18] text-[10px] font-black uppercase tracking-wider">
                ONLY IF
              </span>
              <button
                type="button"
                onClick={addCondition}
                className="text-[10px] font-black uppercase text-amber-800 dark:text-[#F3C454] hover:underline inline-flex items-center gap-0.5"
              >
                <Plus size={10} />
                <span>And If</span>
              </button>
            </div>

            {conditions.map((cond, condIdx) => {
              const condDef = BehaviorVocabulary.conditions.find((cd) => cd.key === cond.key);
              return (
                <div key={cond.id} className="space-y-1">
                  <div className="flex items-center gap-1">
                    {condIdx > 0 && (
                      <span className="text-[9px] font-black uppercase text-amber-800 dark:text-[#F3C454] px-1">
                        AND
                      </span>
                    )}
                    <select
                      value={cond.key}
                      onChange={(e) => updateConditionKey(cond.id, e.target.value)}
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-extrabold text-slate-900 dark:text-white focus:outline-none"
                    >
                      {BehaviorVocabulary.conditions.map((cd) => (
                        <option key={cd.key} value={cd.key}>
                          {cd.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => removeCondition(cond.id)}
                      className="p-1 rounded-lg text-slate-500 hover:text-[#F2545B]"
                      title="Remove condition"
                    >
                      <X size={13} />
                    </button>
                  </div>
                  {condDef?.needsDetail && (
                    <ClauseDetailControl
                      clauseKey={cond.key}
                      value={cond.detail ?? ''}
                      placeholder={condDef.detailHint}
                      motionPresets={store.currentProject?.customMotionLibrary}
                      onChange={(nextDetail, isDiscrete) =>
                        updateConditionDetail(cond.id, nextDetail, isDiscrete)
                      }
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Visual Connector Arrow */}
      <div className="hidden xl:flex items-center justify-center pt-5 text-[#D99B26] dark:text-[#F3C454] shrink-0">
        <ArrowRight size={18} strokeWidth={3} />
      </div>

      {/* BLOCK 2: EMERALD "DO" ACTION BLOCK */}
      <div
        className="flex-[1.25] min-w-[220px] p-2.5 rounded-xl bg-[#2BB673]/14 border-2 border-[#2BB673]/65 space-y-1.5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-block px-2 py-0.5 rounded-md bg-[#2BB673] text-white text-[10px] font-black uppercase tracking-wider border border-[#1E4D33]">
            DO {actions.length > 1 ? `(${actions.length} STEPS)` : ''}
          </span>
          <button
            type="button"
            onClick={addAction}
            className="px-2 py-0.5 rounded-md bg-[#2BB673]/20 hover:bg-[#2BB673]/30 text-[10px] font-black uppercase tracking-wide text-emerald-900 dark:text-[#6EE7B7] inline-flex items-center gap-0.5"
          >
            <Plus size={10} />
            <span>Also Do</span>
          </button>
        </div>

        {actions.length === 0 ? (
          <button
            type="button"
            onClick={addAction}
            className="w-full px-2.5 py-2 rounded-xl bg-white/80 dark:bg-[#0F1C14] border-2 border-dashed border-[#2BB673] text-xs font-extrabold text-emerald-800 dark:text-[#6EE7B7] text-left"
          >
            + Choose what happens…
          </button>
        ) : (
          <div className="space-y-2">
            {actions.map((act, actIdx) => {
              const actDef = BehaviorVocabulary.actions.find((ad) => ad.key === act.key);
              return (
                <div key={act.id} className="space-y-1">
                  <div className="flex items-center gap-1">
                    {actions.length > 1 && (
                      <span className="w-5 h-5 rounded-md bg-[#2BB673]/25 text-emerald-900 dark:text-[#6EE7B7] text-[10px] font-black inline-flex items-center justify-center shrink-0">
                        {actIdx + 1}
                      </span>
                    )}
                    <select
                      value={act.key}
                      onChange={(e) => updateActionKey(act.id, e.target.value)}
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-extrabold text-slate-900 dark:text-white focus:outline-none"
                    >
                      {BehaviorVocabulary.actions.map((ad) => (
                        <option key={ad.key} value={ad.key}>
                          {ad.label}
                        </option>
                      ))}
                    </select>
                    {actions.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeAction(act.id)}
                        className="p-1 rounded-lg text-slate-500 hover:text-[#F2545B] shrink-0"
                        title="Remove step"
                      >
                        <X size={13} />
                      </button>
                    )}
                  </div>
                  {actDef?.needsDetail && (
                    <ClauseDetailControl
                      clauseKey={act.key}
                      value={act.detail ?? ''}
                      placeholder={actDef.detailHint}
                      motionPresets={store.currentProject?.customMotionLibrary}
                      onChange={(nextDetail, isDiscrete) =>
                        updateActionDetail(act.id, nextDetail, isDiscrete)
                      }
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Desktop Tactile Test & Delete Controls */}
      <div
        className="hidden xl:flex flex-col items-end justify-between gap-2 shrink-0 pt-1"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onTriggerMotion}
          className={`px-3.5 py-2 rounded-xl text-xs font-black uppercase inline-flex items-center gap-1.5 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
          title="Watch this rule in the 3D Rehearsal Stage"
        >
          <Play size={12} fill="currentColor" />
          <span>Test</span>
        </button>
        <button
          type="button"
          onClick={deleteCard}
          className="p-1.5 rounded-xl text-slate-500 hover:text-[#F2545B]"
          title="Delete rule"
        >
          <Trash2 size={15} />
        </button>
      </div>
    </div>
  );
};

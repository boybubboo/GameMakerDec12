import React, { useEffect, useRef, useState } from 'react';
import {
  Clapperboard,
  Lightbulb,
  ListChecks,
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
import { EmptyHint, IconBadge, MakerCard } from '../ui/MakerUI';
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

  return (
    <div className="h-full min-h-0 flex flex-col overflow-hidden">
      {/* Unified Logic Stage Header */}
      <div
        className={`shrink-0 mx-2.5 mt-2.5 sm:mx-3 sm:mt-3 rounded-2xl ${EMBOSSED_PANEL_CLASS} flex flex-wrap items-center justify-between gap-2.5 px-4 py-2.5`}
      >
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-2 pr-3 border-r-2 border-[#365B43]">
            <DrawnLogicIcon size={18} className="text-[#D99B26] dark:text-[#F3C454] shrink-0" />
            <span className="text-sm font-black tracking-tight whitespace-nowrap">
              Logic Studio &amp; 3D Viewport
            </span>
          </div>

          <div
            role="tablist"
            aria-label="Logic workspace mode"
            className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={logicMode === 'rules'}
              onClick={() => store.setLogicMode('rules')}
              className={`px-3 py-1 rounded-lg text-xs inline-flex items-center gap-1.5 whitespace-nowrap ${EMBOSSED_TAB_BASE} ${
                logicMode === 'rules' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
              }`}
            >
              <ListChecks size={13} />
              <span>Logic Flow Rows</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={logicMode === 'flow'}
              onClick={() => store.setLogicMode('flow')}
              className={`px-3 py-1 rounded-lg text-xs inline-flex items-center gap-1.5 whitespace-nowrap ${EMBOSSED_TAB_BASE} ${
                logicMode === 'flow' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
              }`}
            >
              <Workflow size={13} />
              <span>Flow Graph</span>
            </button>
          </div>

          <span className="hidden sm:inline text-xs font-bold text-slate-600 dark:text-[#AFC3B4] tabular-nums">
            {currentLevel.name} · {totalRules} rule{totalRules === 1 ? '' : 's'}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => requestOpenContextualAiModal('logic')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
          >
            <Wand2 size={13} className="text-[#D99B26] dark:text-[#F3C454]" />
            <Sparkles size={11} className="text-[#F59E0B]" />
            <span>AI Game Planner</span>
          </button>
          <button
            type="button"
            onClick={() => store.setShowingDirector(true)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
          >
            <Clapperboard size={13} className="text-[#F59E0B]" />
            <span>Story Director</span>
          </button>
          {currentEntity && (
            <button
              type="button"
              onClick={() => {
                store.addEmptyCard(currentEntity.id);
                if (logicMode !== 'rules') store.setLogicMode('rules');
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
            >
              <Plus size={13} />
              <span>+ Add new rule row</span>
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
          {/* Left Sidebar: Rule Followers List */}
          <aside
            className={`w-full lg:w-80 shrink-0 lg:my-3 lg:ml-3 lg:h-[calc(100%-1.5rem)] lg:min-h-0 rounded-2xl ${EMBOSSED_PANEL_CLASS} lg:overflow-y-auto maker-scroll p-3.5 space-y-3`}
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-black tracking-tight">Rule Followers</h2>
                <p className="text-[11px] text-slate-500 dark:text-[#AFC3B4]">
                  Characters, creatures &amp; objects
                </p>
              </div>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-[#F3C454]/20 text-amber-800 dark:text-[#F3C454] shrink-0">
                {allEntities.length} total
              </span>
            </div>

            {/* Quick Category Filter Tabs */}
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setCategoryFilter('all')}
                className={`py-1 rounded-lg text-center transition-all ${
                  categoryFilter === 'all'
                    ? 'bg-[#F3C454] text-[#171C18] font-black shadow-sm'
                    : 'text-slate-600 dark:text-[#AFC3B4] hover:text-[#E5E0D3]'
                }`}
              >
                All ({allEntities.length})
              </button>
              <button
                type="button"
                onClick={() => setCategoryFilter('characters')}
                className={`py-1 rounded-lg text-center transition-all ${
                  categoryFilter === 'characters'
                    ? 'bg-[#F3C454] text-[#171C18] font-black shadow-sm'
                    : 'text-slate-600 dark:text-[#AFC3B4] hover:text-[#E5E0D3]'
                }`}
              >
                Cast ({castEntities.length})
              </button>
              <button
                type="button"
                onClick={() => setCategoryFilter('objects')}
                className={`py-1 rounded-lg text-center transition-all ${
                  categoryFilter === 'objects'
                    ? 'bg-[#F3C454] text-[#171C18] font-black shadow-sm'
                    : 'text-slate-600 dark:text-[#AFC3B4] hover:text-[#E5E0D3]'
                }`}
              >
                Objects ({objectEntities.length})
              </button>
            </div>

            {/* Search Input for fast finding */}
            {allEntities.length > 4 && (
              <div className="relative">
                <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-[#AFC3B4]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Find creature or object..."
                  className="w-full pl-8 pr-7 py-1.5 rounded-xl text-xs bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-[#AFC3B4]/60 focus:outline-none focus:border-[#F3C454]"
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
              <p className="text-xs text-slate-600 dark:text-[#AFC3B4] py-3 text-center">
                {allEntities.length === 0
                  ? 'No entities on this level. Place characters, creatures, or objects in the World tab to give them logic!'
                  : 'No matching creatures or objects found.'}
              </p>
            ) : (
              <div className="space-y-1.5">
                {filteredEntities.map((ent) => {
                  const meta = EntityKindMeta[ent.kind] ?? EntityKindMeta.prop;
                  const cardCount = ent.cards?.length ?? 0;
                  const selected = ent.id === store.selectedEntityID;
                  const badge = getEntityBadgeInfo(ent);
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
                          ? 'bg-[#F3C454]/20 border-[#F3C454] shadow-[0_2px_0_rgba(240,196,84,0.4)]'
                          : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43] hover:border-[#F3C454]/60'
                      }`}
                    >
                      <IconBadge symbol={meta.symbol} tint={meta.tint} size={30} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <div className="text-xs font-bold truncate">{ent.name}</div>
                          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${badge.color} shrink-0`}>
                            {badge.label}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-[#AFC3B4]">
                          {cardCount} rule row{cardCount === 1 ? '' : 's'}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="pt-3 border-t-2 border-[#365B43] space-y-2">
              <div className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-[#AFC3B4]">
                <Lightbulb size={14} className="text-[#F3C454] shrink-0" />
                <span>Select any creature or object to inspect and test rules in 3D.</span>
              </div>
            </div>
          </aside>

          {/* Main Content: Flat-Ground 3D Character/Creature/Object Viewport + Compact Rule Flow Rows */}
          <main className="shrink-0 lg:shrink lg:flex-1 lg:h-full lg:min-h-0 lg:min-w-0 lg:overflow-y-auto maker-scroll p-4 sm:p-6 space-y-5">
            {currentEntity ? (
              <>
                {/* 3D Viewport for Characters, Creatures, and Objects */}
                <MakerCard className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-sm font-extrabold flex items-center gap-2">
                        <span>
                          {isCharacterOrCreature(currentEntity)
                            ? (currentEntity.kind === 'baddie' || currentEntity.monsterConfig || currentEntity.creatureType
                              ? '3D Creature Viewport'
                              : '3D Character Viewport')
                            : '3D Object & Prop Viewport'
                          } — {currentEntity.name}
                        </span>
                      </h2>
                      <p className="text-[11px] text-slate-500 dark:text-[#AFC3B4]">
                        {isCharacterOrCreature(currentEntity)
                          ? 'Touch any rule row below to play its logic flow in 3D with the mannequin partner.'
                          : 'Touch any rule row below to test this object’s reactions, triggers, and hero interactions in 3D.'
                        }
                      </p>
                    </div>
                  </div>

                  <div className="rounded-2xl overflow-hidden border-[3px] border-[#E0A82C] dark:border-[#F3C454] shadow-[0_5px_0_rgba(10,20,14,0.45)] h-[280px]">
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
                </MakerCard>

                {/* Compact Active Rule Rows */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-black tracking-tight">
                      Logic Flow Rows ({currentEntity.cards?.length ?? 0})
                    </h3>
                    <button
                      type="button"
                      onClick={() => store.addEmptyCard(currentEntity.id)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
                    >
                      <Plus size={13} />
                      <span>+ Add new rule row</span>
                    </button>
                  </div>

                  {(currentEntity.cards?.length ?? 0) === 0 ? (
                    <MakerCard>
                      <EmptyHint
                        symbol="arrow.triangle.branch"
                        title={`${currentEntity.name} has no rule rows yet`}
                        message="Click '+ Add new rule row' above to start creating compact dropdown logic flows."
                        actionTitle="Add first rule row"
                        onAction={() => store.addEmptyCard(currentEntity.id)}
                      />
                    </MakerCard>
                  ) : (
                    <div className="space-y-2.5">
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
              </>
            ) : (
              <MakerCard>
                <EmptyHint
                  symbol="arrow.triangle.branch"
                  title="Pick a rule follower"
                  message="Choose any character, creature, or object from the left sidebar to inspect and build their logic flows."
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

  const rowThemes = [
    'bg-[#EFE7D2] dark:bg-[#1E3023] border-[#C8B185]',
    'bg-[#E2EBE5] dark:bg-[#192E22] border-[#365B43]',
    'bg-[#F4E6D8] dark:bg-[#33231A] border-[#C28552]',
    'bg-[#E4E4F4] dark:bg-[#202033] border-[#5252C2]',
  ];
  const theme = rowThemes[(number - 1) % rowThemes.length];

  return (
    <div
      onClick={onTriggerMotion}
      className={`rounded-2xl p-3 sm:px-4 sm:py-3 ${theme} border-[3px] shadow-[0_3px_0_rgba(10,20,14,0.3)] flex flex-wrap items-start gap-3 cursor-pointer hover:border-[#F3C454] transition-all`}
      title="Touch to play this logic flow in the 3D viewport"
    >
      <div className="flex items-center gap-2 shrink-0 pt-4">
        <span className="w-6 h-6 rounded-full bg-[#F3C454] text-[#171C18] text-xs font-black flex items-center justify-center shadow">
          {number}
        </span>
      </div>

      {/* When Dropdown */}
      <div className="flex-1 min-w-[165px] space-y-1" onClick={(e) => e.stopPropagation()}>
        <div className="text-[10px] font-black uppercase tracking-wider text-amber-800 dark:text-[#F3C454]">
          When
        </div>
        <select
          value={whenClause.key}
          onChange={(e) =>
            updateCard((c) => ({
              ...c,
              when: { ...(c.when ?? whenClause), key: e.target.value },
            }))
          }
          className="w-full px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#15251B] border-2 border-[#365B43] text-xs font-bold focus:outline-none"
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
      </div>

      {/* If Condition Dropdowns (supports multiple AND clauses) */}
      <div className="flex-[1.15] min-w-[200px] space-y-1" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-black uppercase tracking-wider text-amber-700 dark:text-[#F59E0B]">
            If {conditions.length > 1 ? `(${conditions.length})` : ''}
          </span>
          <button
            type="button"
            onClick={addCondition}
            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-amber-500/15 hover:bg-amber-500/25 border border-amber-600/35 text-[10px] font-black text-amber-800 dark:text-[#F59E0B] transition-colors"
            title="Add another If condition to this When row"
          >
            <Plus size={10} />
            <span>Add If</span>
          </button>
        </div>

        {conditions.length === 0 ? (
          <select
            value=""
            onChange={(e) => {
              const val = e.target.value;
              if (!val) return;
              updateCard((c) => ({
                ...c,
                conditions: [{ id: uid(), key: val, detail: '' }],
              }));
            }}
            className="w-full px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#15251B] border-2 border-[#365B43] text-xs font-bold focus:outline-none"
          >
            <option value="">(No condition)</option>
            {BehaviorVocabulary.conditions.map((cd) => (
              <option key={cd.key} value={cd.key}>
                {cd.label}
              </option>
            ))}
          </select>
        ) : (
          <div className="space-y-1.5">
            {conditions.map((cond, condIdx) => {
              const condDef = BehaviorVocabulary.conditions.find(
                (cd) => cd.key === cond.key
              );
              return (
                <div key={cond.id} className="space-y-1">
                  <div className="flex items-center gap-1">
                    {conditions.length > 1 && (
                      <span className="text-[9px] font-black uppercase tracking-wider text-amber-700 dark:text-[#F59E0B] w-6 shrink-0">
                        {condIdx === 0 ? 'If' : 'And'}
                      </span>
                    )}
                    <select
                      value={cond.key}
                      onChange={(e) => updateConditionKey(cond.id, e.target.value)}
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#15251B] border-2 border-[#365B43] text-xs font-bold focus:outline-none"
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
                      className="p-1.5 rounded-lg text-slate-500 hover:text-[#F2545B] hover:bg-black/5 dark:hover:bg-white/5 shrink-0"
                      title="Remove this If condition"
                      aria-label="Remove condition"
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

      {/* Then Action Dropdowns (supports multiple sequential Then clauses) */}
      <div className="flex-[1.2] min-w-[210px] space-y-1" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-black uppercase tracking-wider text-emerald-800 dark:text-[#2BB673]">
            Then {actions.length > 1 ? `(${actions.length})` : ''}
          </span>
          <button
            type="button"
            onClick={addAction}
            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-600/35 text-[10px] font-black text-emerald-800 dark:text-[#2BB673] transition-colors"
            title="Add another Then action to this When row"
          >
            <Plus size={10} />
            <span>Add Then</span>
          </button>
        </div>

        {actions.length === 0 ? (
          <button
            type="button"
            onClick={addAction}
            className="w-full px-2.5 py-1.5 rounded-xl bg-white/70 dark:bg-[#15251B] border-2 border-dashed border-[#365B43] text-xs font-bold text-slate-600 dark:text-[#AFC3B4] hover:border-[#2BB673] text-left"
          >
            + Choose a Then action…
          </button>
        ) : (
          <div className="space-y-1.5">
            {actions.map((act, actIdx) => {
              const actDef = BehaviorVocabulary.actions.find(
                (ad) => ad.key === act.key
              );
              return (
                <div key={act.id} className="space-y-1">
                  <div className="flex items-center gap-1">
                    {actions.length > 1 && (
                      <span className="text-[9px] font-black uppercase tracking-wider text-emerald-800 dark:text-[#2BB673] w-7 shrink-0">
                        {actIdx === 0 ? 'Then' : 'And'}
                      </span>
                    )}
                    <select
                      value={act.key}
                      onChange={(e) => updateActionKey(act.id, e.target.value)}
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#15251B] border-2 border-[#365B43] text-xs font-bold focus:outline-none"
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
                        className="p-1.5 rounded-lg text-slate-500 hover:text-[#F2545B] hover:bg-black/5 dark:hover:bg-white/5 shrink-0"
                        title="Remove this Then action"
                        aria-label="Remove action"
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

      <div className="flex items-center gap-1.5 shrink-0 pt-3.5" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          onClick={onTriggerMotion}
          className="px-3 py-1.5 rounded-xl bg-[#F3C454] text-[#171C18] text-xs font-black shadow hover:bg-[#e0b045]"
          title="Play in 3D viewport"
        >
          ▶ Play
        </button>
        <button
          type="button"
          onClick={deleteCard}
          className="p-1.5 rounded-xl text-slate-500 hover:text-[#F2545B]"
          title="Delete row"
        >
          <Trash2 size={15} />
        </button>
      </div>
    </div>
  );
};

import React from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Workflow,
  X,
} from 'lucide-react';
import {
  ACTION_BINDING_OPTIONS,
  CAST_BEHAVIOR_RECIPES,
} from '../../../data/castHelpers';
import { BUILTIN_FX_EFFECT_LIBRARY } from '../../../data/fxEffectLibrary';
import { MOTION_SLOT_METADATA } from '../../../data/motionLibrary';
import { BehaviorVocabulary } from '../../../data/registries';
import { uid } from '../../../utils/terrain';
import type { MakerStore } from '../../../store/useMakerStore';
import type { BehaviorCard, CardClause, LevelEntity } from '../../../types/maker';

export interface CastBehaviorPanelProps {
  store: MakerStore;
  focusedTarget: 'hero' | 'entity';
  selectedEntity: LevelEntity | null;
  onRehearseCard: (card: BehaviorCard) => void;
}

export const CastBehaviorPanel: React.FC<CastBehaviorPanelProps> = ({
  store,
  focusedTarget,
  selectedEntity,
  onRehearseCard,
}) => {
  const { currentProject } = store;
  if (!currentProject) return null;

  const isHero = focusedTarget === 'hero' || !selectedEntity;
  const actorRole: 'hero' | 'npc' | 'baddie' | 'object' = isHero
    ? 'hero'
    : selectedEntity.kind === 'baddie' || selectedEntity.monsterConfig
    ? 'baddie'
    : selectedEntity.kind === 'npc' || selectedEntity.creatureType || selectedEntity.isBuddy
    ? 'npc'
    : 'object';

  const actorName = isHero ? currentProject.heroName || 'Hero' : selectedEntity.name;
  const cards: BehaviorCard[] = isHero
    ? currentProject.heroCards ?? []
    : selectedEntity.cards ?? [];

  const updateCards = (label: string, updater: (prev: BehaviorCard[]) => BehaviorCard[]) => {
    if (isHero) {
      store.updateProject(label, (p) => ({
        ...p,
        heroCards: updater(p.heroCards ?? []),
      }));
    } else if (selectedEntity) {
      store.updateEntity(selectedEntity.id, label, (ent) => ({
        ...ent,
        cards: updater(ent.cards ?? []),
      }));
    }
  };

  const recipes = CAST_BEHAVIOR_RECIPES.filter((r) => r.targets.includes(actorRole));

  const addBlankStory = () => {
    const newCard: BehaviorCard = {
      id: uid(),
      when: {
        id: uid(),
        key:
          actorRole === 'hero'
            ? 'heroKeyPress'
            : actorRole === 'npc'
            ? 'playerNear'
            : actorRole === 'baddie'
            ? 'seesPlayer'
            : 'playerUses',
        detail:
          actorRole === 'hero'
            ? 'Digit1'
            : actorRole === 'npc'
            ? '5'
            : actorRole === 'baddie'
            ? '14'
            : '',
      },
      conditions: [],
      actions: [
        {
          id: uid(),
          key: actorRole === 'hero' ? 'playHeroMotion' : actorRole === 'object' ? 'spawnFx' : 'playAnimation',
          detail: actorRole === 'object' ? 'Magic Sparkles' : 'wave',
        },
        {
          id: uid(),
          key: 'say',
          detail: actorRole === 'baddie' ? 'Watch out!' : 'Here goes!',
        },
      ],
      isOnce: false,
      isEnabled: true,
    };
    updateCards('add story rule', (prev) => [...prev, newCard]);
    onRehearseCard(newCard);
  };

  const renderDetailEditor = (
    clause: CardClause,
    onChangeDetail: (next: string) => void
  ) => {
    const k = clause.key;
    if (k === 'heroKeyPress') {
      return (
        <select
          value={clause.detail || 'Digit1'}
          onChange={(e) => onChangeDetail(e.target.value)}
          className="px-2 py-1 rounded-lg bg-black/30 text-[11px] font-extrabold text-amber-200 focus:outline-none"
        >
          {ACTION_BINDING_OPTIONS.filter((o) => o.code.startsWith('Key') || o.code.startsWith('Digit') || o.code === 'Space').map((opt) => (
            <option key={opt.code} value={opt.code} className="bg-[#112419] text-white">
              {opt.label}
            </option>
          ))}
        </select>
      );
    }

    if (k === 'spawnFx') {
      return (
        <select
          value={clause.detail || 'Magic Sparkles'}
          onChange={(e) => onChangeDetail(e.target.value)}
          className="flex-1 min-w-[120px] px-2 py-1 rounded-lg bg-black/30 text-[11px] font-bold text-emerald-100 focus:outline-none"
        >
          {BUILTIN_FX_EFFECT_LIBRARY.map((fx) => (
            <option key={fx.id} value={fx.name} className="bg-[#112419] text-white">
              {fx.name}
            </option>
          ))}
        </select>
      );
    }

    if (k === 'playAnimation' || k === 'playHeroMotion') {
      return (
        <select
          value={clause.detail || 'wave'}
          onChange={(e) => onChangeDetail(e.target.value)}
          className="flex-1 min-w-[120px] px-2 py-1 rounded-lg bg-black/30 text-[11px] font-bold text-emerald-100 focus:outline-none"
        >
          {MOTION_SLOT_METADATA.slice(0, 36).map((m) => (
            <option key={m.slot} value={m.slot} className="bg-[#112419] text-white">
              {m.label}
            </option>
          ))}
        </select>
      );
    }

    const vocab =
      BehaviorVocabulary.events.find((e) => e.key === k) ??
      BehaviorVocabulary.conditions.find((c) => c.key === k) ??
      BehaviorVocabulary.actions.find((a) => a.key === k);

    if (!vocab?.needsDetail) return null;

    return (
      <input
        type="text"
        value={clause.detail}
        onChange={(e) => onChangeDetail(e.target.value)}
        placeholder={vocab.detailHint || 'Value...'}
        className="flex-1 min-w-[90px] px-2 py-1 rounded-lg bg-black/30 text-[11px] font-semibold text-white placeholder:text-white/40 focus:outline-none"
      />
    );
  };

  return (
    <div className="space-y-6">
      {/* 1. One-Tap Story Recipes */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-200/70">
            Quick Behavior Recipes
          </span>
          <button
            type="button"
            onClick={addBlankStory}
            className="text-[11px] font-extrabold text-[#F3C454] hover:underline inline-flex items-center gap-1"
          >
            <Plus size={12} />
            <span>Custom Block</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-1.5">
          {recipes.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => {
                const card = r.buildCard();
                updateCards(`add recipe ${r.title}`, (prev) => [...prev, card]);
                onRehearseCard(card);
              }}
              className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/7 hover:bg-white/13 text-left transition-colors group"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: r.accent }}
                />
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-white truncate">{r.title}</div>
                  <div className="text-[10px] text-emerald-100/70 truncate">{r.subtitle}</div>
                </div>
              </div>
              <span className="text-[10px] font-black text-[#F3C454] opacity-85 group-hover:opacity-100 shrink-0 inline-flex items-center gap-0.5">
                <Plus size={11} />
                <span>Snap</span>
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* 2. Snap Story Chains */}
      <div className="space-y-3 pt-3 border-t border-white/10">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-200/70">
            {actorName}&apos;s Story Blocks ({cards.length})
          </span>
        </div>

        {cards.length === 0 ? (
          <div className="py-5 px-3 rounded-xl bg-white/5 text-center space-y-2">
            <Sparkles size={18} className="mx-auto text-[#F3C454]" />
            <p className="text-xs text-emerald-100/80">
              Tap any quick recipe above or click <strong className="text-white">+ Custom Block</strong> to bring {actorName} to life!
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {cards.map((card, cardIdx) => (
              <div
                key={card.id}
                className={`p-3 rounded-2xl bg-black/22 space-y-2 transition-opacity ${
                  card.isEnabled ? 'opacity-100' : 'opacity-55'
                }`}
              >
                {/* Header Controls */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-emerald-200/70">
                      Rule {cardIdx + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateCards('toggle once', (prev) =>
                          prev.map((c) => (c.id === card.id ? { ...c, isOnce: !c.isOnce } : c))
                        )
                      }
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-md transition-colors ${
                        card.isOnce
                          ? 'bg-amber-400/20 text-amber-200'
                          : 'bg-white/8 text-emerald-100/70'
                      }`}
                    >
                      {card.isOnce ? 'Once' : 'Repeat'}
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onRehearseCard(card)}
                      className="px-2.5 py-1 rounded-lg bg-[#F3C454] hover:bg-[#FDE047] text-[#171C18] text-[10px] font-black inline-flex items-center gap-1 transition-colors"
                      title="Watch character perform this rule on stage"
                    >
                      <Play size={10} fill="currentColor" />
                      <span>Test Live</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateCards('delete story rule', (prev) =>
                          prev.filter((c) => c.id !== card.id)
                        )
                      }
                      className="p-1 rounded-lg text-rose-300/70 hover:text-rose-200 hover:bg-rose-500/20"
                      title="Delete rule"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>

                {/* AMBER WHEN BLOCK */}
                <div className="p-2.5 rounded-xl bg-amber-500/18 space-y-1.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-1.5 py-0.5 rounded bg-amber-400 text-[#171C18] text-[10px] font-black uppercase tracking-wider shrink-0">
                      WHEN
                    </span>
                    <select
                      value={card.when.key}
                      onChange={(e) => {
                        const nextKey = e.target.value;
                        updateCards('change trigger', (prev) =>
                          prev.map((c) =>
                            c.id === card.id
                              ? { ...c, when: { ...c.when, key: nextKey, detail: '' } }
                              : c
                          )
                        );
                      }}
                      className="flex-1 min-w-[130px] px-2 py-1 rounded-lg bg-black/25 text-xs font-bold text-white focus:outline-none"
                    >
                      {BehaviorVocabulary.events.map((ev) => (
                        <option key={ev.key} value={ev.key} className="bg-[#112419] text-white">
                          {ev.label}
                        </option>
                      ))}
                    </select>
                    {renderDetailEditor(card.when, (nextDetail) =>
                      updateCards('edit trigger detail', (prev) =>
                        prev.map((c) =>
                          c.id === card.id
                            ? { ...c, when: { ...c.when, detail: nextDetail } }
                            : c
                        )
                      )
                    )}
                  </div>
                </div>

                {/* OPTIONAL SKY-BLUE ONLY IF BLOCKS */}
                {card.conditions.map((cond) => (
                  <div
                    key={cond.id}
                    className="p-2 rounded-xl bg-sky-500/18 flex items-center gap-1.5 flex-wrap"
                  >
                    <span className="px-1.5 py-0.5 rounded bg-sky-300 text-[#0B1D2C] text-[10px] font-black uppercase tracking-wider shrink-0">
                      IF
                    </span>
                    <select
                      value={cond.key}
                      onChange={(e) => {
                        const nextKey = e.target.value;
                        updateCards('change condition', (prev) =>
                          prev.map((c) =>
                            c.id === card.id
                              ? {
                                  ...c,
                                  conditions: c.conditions.map((x) =>
                                    x.id === cond.id ? { ...x, key: nextKey, detail: '' } : x
                                  ),
                                }
                              : c
                          )
                        );
                      }}
                      className="flex-1 min-w-[120px] px-2 py-1 rounded-lg bg-black/25 text-xs font-bold text-white focus:outline-none"
                    >
                      {BehaviorVocabulary.conditions.map((co) => (
                        <option key={co.key} value={co.key} className="bg-[#112419] text-white">
                          {co.label}
                        </option>
                      ))}
                    </select>
                    {renderDetailEditor(cond, (nextDetail) =>
                      updateCards('edit condition detail', (prev) =>
                        prev.map((c) =>
                          c.id === card.id
                            ? {
                                ...c,
                                conditions: c.conditions.map((x) =>
                                  x.id === cond.id ? { ...x, detail: nextDetail } : x
                                ),
                              }
                            : c
                        )
                      )
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        updateCards('remove condition', (prev) =>
                          prev.map((c) =>
                            c.id === card.id
                              ? {
                                  ...c,
                                  conditions: c.conditions.filter((x) => x.id !== cond.id),
                                }
                              : c
                          )
                        )
                      }
                      className="p-1 rounded text-sky-200/75 hover:text-white"
                    >
                      <X size={11} />
                    </button>
                  </div>
                ))}

                {/* EMERALD DO SEQUENCE BLOCKS */}
                <div className="space-y-1.5">
                  {card.actions.map((act, actIdx) => (
                    <div
                      key={act.id}
                      className="p-2 rounded-xl bg-emerald-500/18 flex items-center gap-1.5 flex-wrap"
                    >
                      <span className="px-1.5 py-0.5 rounded bg-emerald-400 text-[#0B1D12] text-[10px] font-black uppercase tracking-wider shrink-0 inline-flex items-center gap-0.5">
                        {actIdx === 0 ? 'DO' : (
                          <>
                            <ChevronRight size={9} />
                            <span>THEN</span>
                          </>
                        )}
                      </span>
                      <select
                        value={act.key}
                        onChange={(e) => {
                          const nextKey = e.target.value;
                          updateCards('change action', (prev) =>
                            prev.map((c) =>
                              c.id === card.id
                                ? {
                                    ...c,
                                    actions: c.actions.map((x) =>
                                      x.id === act.id
                                        ? {
                                            ...x,
                                            key: nextKey,
                                            detail:
                                              nextKey === 'spawnFx'
                                                ? 'Magic Sparkles'
                                                : nextKey === 'playAnimation' || nextKey === 'playHeroMotion'
                                                ? 'wave'
                                                : '',
                                          }
                                        : x
                                    ),
                                  }
                                : c
                            )
                          );
                        }}
                        className="flex-1 min-w-[125px] px-2 py-1 rounded-lg bg-black/25 text-xs font-bold text-white focus:outline-none"
                      >
                        {BehaviorVocabulary.actions.map((ac) => (
                          <option key={ac.key} value={ac.key} className="bg-[#112419] text-white">
                            {ac.label}
                          </option>
                        ))}
                      </select>
                      {renderDetailEditor(act, (nextDetail) =>
                        updateCards('edit action detail', (prev) =>
                          prev.map((c) =>
                            c.id === card.id
                              ? {
                                  ...c,
                                  actions: c.actions.map((x) =>
                                    x.id === act.id ? { ...x, detail: nextDetail } : x
                                  ),
                                }
                              : c
                          )
                        )
                      )}

                      <div className="flex items-center gap-0.5 ml-auto">
                        {actIdx > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              updateCards('move step up', (prev) =>
                                prev.map((c) => {
                                  if (c.id !== card.id) return c;
                                  const next = [...c.actions];
                                  [next[actIdx - 1], next[actIdx]] = [next[actIdx], next[actIdx - 1]];
                                  return { ...c, actions: next };
                                })
                              )
                            }
                            className="p-1 rounded text-emerald-100/70 hover:text-white"
                            title="Move earlier"
                          >
                            <ArrowUp size={10} />
                          </button>
                        )}
                        {actIdx < card.actions.length - 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              updateCards('move step down', (prev) =>
                                prev.map((c) => {
                                  if (c.id !== card.id) return c;
                                  const next = [...c.actions];
                                  [next[actIdx + 1], next[actIdx]] = [next[actIdx], next[actIdx + 1]];
                                  return { ...c, actions: next };
                                })
                              )
                            }
                            className="p-1 rounded text-emerald-100/70 hover:text-white"
                            title="Move later"
                          >
                            <ArrowDown size={10} />
                          </button>
                        )}
                        {card.actions.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              updateCards('remove step', (prev) =>
                                prev.map((c) =>
                                  c.id === card.id
                                    ? {
                                        ...c,
                                        actions: c.actions.filter((x) => x.id !== act.id),
                                      }
                                    : c
                                )
                              )
                            }
                            className="p-1 rounded text-rose-300/75 hover:text-rose-200"
                            title="Remove step"
                          >
                            <X size={10} />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Add Step / Only If Footer */}
                <div className="flex items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() =>
                      updateCards('add action step', (prev) =>
                        prev.map((c) =>
                          c.id === card.id
                            ? {
                                ...c,
                                actions: [
                                  ...c.actions,
                                  { id: uid(), key: 'spawnFx', detail: 'Magic Sparkles' },
                                ],
                              }
                            : c
                        )
                      )
                    }
                    className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-[10px] font-extrabold text-emerald-200 inline-flex items-center gap-1"
                  >
                    <Plus size={10} />
                    <span>Next Step</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      updateCards('add condition', (prev) =>
                        prev.map((c) =>
                          c.id === card.id
                            ? {
                                ...c,
                                conditions: [
                                  ...c.conditions,
                                  { id: uid(), key: 'playerClose', detail: '' },
                                ],
                              }
                            : c
                        )
                      )
                    }
                    className="px-2.5 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-[10px] font-extrabold text-sky-200 inline-flex items-center gap-1"
                  >
                    <Plus size={10} />
                    <span>Only If…</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={() => store.setSelectedTab('logic')}
          className="w-full pt-1 text-center text-[11px] font-bold text-emerald-200/75 hover:text-[#F3C454] inline-flex items-center justify-center gap-1.5 transition-colors"
        >
          <Workflow size={12} />
          <span>Open Full Logic Studio →</span>
        </button>
      </div>
    </div>
  );
};

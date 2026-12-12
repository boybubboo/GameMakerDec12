import React, { useState } from 'react';
import { ArrowDownCircle, CheckCircle, RotateCcw } from 'lucide-react';
import { ActionGroups, ActionPresets, ActionRegistry } from '../../data/registries';
import type { MakerStore } from '../../store/useMakerStore';
import type { ActionGroup } from '../../types/maker';
import { MakerIcon } from '../ui/IconMap';
import { IconBadge, MakerCard, Pill } from '../ui/MakerUI';
import {
  EMBOSSED_PANEL_CLASS,
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_DARKER,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../world/DrawnWorldIcons';

export const ActionsStage: React.FC<{ store: MakerStore }> = ({ store }) => {
  const { currentProject } = store;
  const [filter, setFilter] = useState<ActionGroup | null>(null);

  if (!currentProject) return null;

  const enabled = new Set(currentProject.enabledActions);
  const groups = filter ? ActionGroups.filter((g) => g.id === filter) : ActionGroups;

  return (
    <div className="h-full min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden maker-scroll">
      {/* Left Sidebar */}
      <aside
        className={`w-full lg:w-68 shrink-0 lg:my-3 lg:ml-3 lg:h-[calc(100%-1.5rem)] lg:min-h-0 rounded-2xl ${EMBOSSED_PANEL_CLASS} lg:overflow-y-auto maker-scroll p-4 space-y-4`}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-black tracking-tight">Move groups</h2>
          <span className="text-xs font-extrabold text-emerald-900 dark:text-[#F3C454] tabular-nums">
            {enabled.size} on
          </span>
        </div>

        <div className="space-y-1.5">
          <button
            type="button"
            onClick={() => setFilter(null)}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs ${EMBOSSED_TAB_BASE} ${
              filter === null ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
            }`}
          >
            <span>All moves</span>
            <span>{ActionRegistry.length}</span>
          </button>

          {ActionGroups.map((g) => {
            const count = ActionRegistry.filter((a) => a.group === g.id && enabled.has(a.id)).length;
            const total = ActionRegistry.filter((a) => a.group === g.id).length;
            const active = filter === g.id;
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => setFilter(g.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs ${EMBOSSED_TAB_BASE} ${
                  active ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
                }`}
              >
                <MakerIcon symbol={g.symbol} size={14} color={active ? '#171C18' : g.tint} />
                <span className="flex-1 text-left">{g.title}</span>
                <span
                  className={`tabular-nums text-[11px] ${
                    active ? 'text-[#171C18]/80' : 'text-slate-500 dark:text-[#AFC3B4]'
                  }`}
                >
                  {count}/{total}
                </span>
              </button>
            );
          })}
        </div>

        <div className="pt-3 border-t-2 border-[#365B43] space-y-2">
          <button
            type="button"
            onClick={() => store.enableAllActions()}
            className={`w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
          >
            <CheckCircle size={14} />
            <span>Turn everything on</span>
          </button>
          <button
            type="button"
            onClick={() => store.resetActions()}
            className={`w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
          >
            <RotateCcw size={14} />
            <span>Back to starter set</span>
          </button>
        </div>
      </aside>

      {/* Center Content */}
      <main className="shrink-0 lg:shrink lg:flex-1 lg:h-full lg:min-h-0 lg:min-w-0 lg:overflow-y-auto maker-scroll p-4 sm:p-6 space-y-6">
        <MakerCard className="flex flex-wrap items-center gap-4">
          <IconBadge symbol="figure.run" tint="#F3C454" size={50} />
          <div className="flex-1 min-w-[200px]">
            <h2 className="text-lg font-extrabold">What can the hero do?</h2>
            <p className="text-xs text-slate-600 dark:text-[#AFC3B4]">
              Turn a move on and it gets an on-screen button, animation and sound in Play.
            </p>
          </div>
          <Pill text={currentProject.heroBody} symbol="person.fill" tint="#F3C454" />
        </MakerCard>

        {groups.map((group) => {
          const actions = ActionRegistry.filter((a) => a.group === group.id);
          const onCount = actions.filter((a) => enabled.has(a.id)).length;
          return (
            <section key={group.id} className="space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <MakerIcon symbol={group.symbol} size={15} color={group.tint} />
                  <h3 className="text-base font-extrabold">{group.title}</h3>
                </div>
                <span className="text-xs font-bold text-slate-600 dark:text-[#AFC3B4] tabular-nums">
                  {onCount}/{actions.length}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-[#AFC3B4]">{group.blurb}</p>

              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
                {actions.map((action) => {
                  const isOn = enabled.has(action.id);
                  return (
                    <button
                      key={action.id}
                      type="button"
                      onClick={() => store.toggleAction(action.id)}
                      className={`flex items-center gap-3 p-3 rounded-2xl bg-[#E6F0E4] dark:bg-[#15251B] border-[3px] text-left transition-all shadow-[0_4px_0_rgba(10,20,14,0.35)] ${
                        isOn
                          ? 'border-[#E0A82C] dark:border-[#F3C454]'
                          : 'border-[#365B43] opacity-80 hover:opacity-100'
                      }`}
                    >
                      <IconBadge symbol={action.symbol} tint={group.tint} size={38} />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-bold">{action.title}</div>
                        <div className="text-[11px] text-slate-600 dark:text-[#AFC3B4] line-clamp-1">
                          {action.blurb}
                        </div>
                        <div className="text-[10px] font-bold text-slate-500 dark:text-[#90A996] mt-0.5">
                          Control: {action.button}
                        </div>
                      </div>
                      <div
                        className={`w-10 h-6 rounded-full p-0.5 transition-colors shrink-0 border border-[#2F503B] ${
                          isOn ? '' : 'bg-[#D1E2CE] dark:bg-[#0F1C14]'
                        }`}
                        style={{ backgroundColor: isOn ? group.tint : undefined }}
                      >
                        <div
                          className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
                            isOn ? 'translate-x-4' : 'translate-x-0'
                          }`}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </main>

      {/* Right Inspector: Quick Sets */}
      <aside
        className={`w-full lg:w-72 shrink-0 lg:my-3 lg:mr-3 lg:h-[calc(100%-1.5rem)] lg:min-h-0 rounded-2xl ${EMBOSSED_PANEL_CLASS} lg:overflow-y-auto maker-scroll p-4 space-y-4`}
      >
        <div>
          <h3 className="text-base font-black tracking-tight">Quick sets</h3>
          <p className="text-xs text-slate-600 dark:text-[#AFC3B4] mt-0.5">
            Start from a hero that already feels right, then change what you like.
          </p>
        </div>

        <div className="space-y-2">
          {ActionPresets.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() =>
                store.updateProject(`use ${preset.name} set`, (p) => ({
                  ...p,
                  enabledActions: [...preset.ids],
                }))
              }
              className="w-full flex items-center gap-3 p-2.5 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] hover:border-[#F3C454] text-left transition-colors"
            >
              <IconBadge symbol={preset.symbol} tint="#F3C454" size={34} />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-bold">{preset.name}</div>
                <div className="text-[11px] text-slate-600 dark:text-[#AFC3B4]">
                  {preset.ids.length} moves
                </div>
              </div>
              <ArrowDownCircle size={16} className="text-[#F3C454]" />
            </button>
          ))}
        </div>

        <div className="pt-3 border-t-2 border-[#365B43] space-y-1">
          <div className="text-xs font-extrabold">Good to know</div>
          <p className="text-[11px] text-slate-600 dark:text-[#AFC3B4] leading-relaxed">
            Walk and Jump are the two moves a game really needs. Without them a player cannot get anywhere.
          </p>
        </div>
      </aside>
    </div>
  );
};

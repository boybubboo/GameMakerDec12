import React, { useMemo, useState } from 'react';
import {
  Check,
  Clapperboard,
  Hand,
  KeyRound,
  Play,
  RotateCcw,
  Sparkles,
  Square,
} from 'lucide-react';
import {
  ACTION_BINDING_OPTIONS,
  CAST_MOTION_CATEGORIES,
  DEFAULT_GRIP_TRANSFORM,
  DEFAULT_HERO_MOTION_BINDINGS,
  getDefaultPropItemIdForSlot,
  getEntityCommittedSlots,
  getHeroCommittedSlots,
  mapSlotToCastCategory,
  type CastMotionCategoryId,
} from '../../../data/castHelpers';
import { MOTION_SLOT_METADATA, MOTION_SLOT_META_BY_SLOT } from '../../../data/motionLibrary';
import { getProjectInventoryItems } from '../../../data/registries';
import { OBJECT_BODY_PART_OPTIONS } from '../../../three/characters/heroEquipmentAttachments';
import type { MakerStore } from '../../../store/useMakerStore';
import type {
  CustomClipSlot,
  CustomMotionPreset,
  LevelEntity,
  ObjectAttachBodyPart,
  PropGripTransform,
} from '../../../types/maker';

export interface CastMotionsPanelProps {
  store: MakerStore;
  focusedTarget: 'hero' | 'entity';
  selectedEntity: LevelEntity | null;
  auditionSlot: CustomClipSlot;
  auditionPresetId?: string;
  auditionPropItemId: string | null;
  auditionPropGrip: PropGripTransform;
  isAuditionPlaying: boolean;
  onSelectMotionToAudition: (
    slot: CustomClipSlot,
    presetId: string | undefined,
    suggestedPropId: string | null,
    suggestedGrip: PropGripTransform
  ) => void;
  onStopAudition: () => void;
  onChangeAuditionProp: (itemId: string | null) => void;
  onChangeAuditionGrip: (grip: PropGripTransform) => void;
}

export const CastMotionsPanel: React.FC<CastMotionsPanelProps> = ({
  store,
  focusedTarget,
  selectedEntity,
  auditionSlot,
  auditionPresetId,
  auditionPropItemId,
  auditionPropGrip,
  isAuditionPlaying,
  onSelectMotionToAudition,
  onStopAudition,
  onChangeAuditionProp,
  onChangeAuditionGrip,
}) => {
  const { currentProject } = store;
  const [activeCategory, setActiveCategory] = useState<CastMotionCategoryId>('combat');
  const [commitFeedback, setCommitFeedback] = useState<string | null>(null);

  const isHero = focusedTarget === 'hero' || !selectedEntity;
  const actorCategory: 'hero' | 'npc' | 'buddy' | 'enemy' = isHero
    ? 'hero'
    : selectedEntity?.kind === 'baddie' || selectedEntity?.monsterConfig
    ? 'enemy'
    : selectedEntity?.isBuddy
    ? 'buddy'
    : 'npc';

  const items = useMemo(() => getProjectInventoryItems(currentProject), [currentProject]);

  const committedMoves = useMemo(() => {
    if (!currentProject) return [];
    if (isHero) return getHeroCommittedSlots(currentProject, items);
    if (selectedEntity) return getEntityCommittedSlots(selectedEntity, items);
    return [];
  }, [currentProject, isHero, selectedEntity, items]);

  const categorySlots = useMemo(() => {
    if (activeCategory === 'custom') return [];
    return MOTION_SLOT_METADATA.filter(
      (m) => m.categories.includes(actorCategory) && mapSlotToCastCategory(m.slot) === activeCategory
    );
  }, [activeCategory, actorCategory]);

  const customStudioPresets = useMemo<CustomMotionPreset[]>(() => {
    const projectLib = currentProject?.customMotionLibrary ?? [];
    const entityLib = !isHero && selectedEntity?.motionCustomAnimations ? selectedEntity.motionCustomAnimations : [];
    const map = new Map<string, CustomMotionPreset>();
    for (const p of projectLib) map.set(p.id, p);
    for (const p of entityLib) map.set(p.id, p);
    return Array.from(map.values());
  }, [currentProject?.customMotionLibrary, isHero, selectedEntity?.motionCustomAnimations]);

  if (!currentProject) return null;

  const isObjectEntity =
    !isHero &&
    selectedEntity &&
    selectedEntity.kind !== 'npc' &&
    selectedEntity.kind !== 'baddie' &&
    !selectedEntity.creatureType &&
    !selectedEntity.monsterConfig;

  const resolveSavedGripForSlot = (slot: CustomClipSlot): { itemId: string | null; grip: PropGripTransform } => {
    const saved = isHero
      ? currentProject.heroPropGrips?.[slot]
      : selectedEntity?.propGrips?.[slot];
    const itemId = saved?.itemId ?? getDefaultPropItemIdForSlot(slot);
    return {
      itemId,
      grip: saved
        ? {
            attachBodyPart: saved.attachBodyPart ?? 'rightHand',
            position: [...saved.position] as [number, number, number],
            rotationDeg: [...saved.rotationDeg] as [number, number, number],
            scale: saved.scale ?? 1,
          }
        : { ...DEFAULT_GRIP_TRANSFORM, position: [0, 0, 0], rotationDeg: [0, 0, 0] },
    };
  };

  const handlePickSlot = (slot: CustomClipSlot, presetId?: string) => {
    const { itemId, grip } = resolveSavedGripForSlot(slot);
    onSelectMotionToAudition(slot, presetId, itemId, grip);
  };

  const handleUpdateBinding = (slot: CustomClipSlot, bindingCode: string) => {
    if (isHero) {
      store.updateProject('bind hero motion key', (p) => ({
        ...p,
        heroMotionBindings: {
          ...(p.heroMotionBindings ?? {}),
          [slot]: bindingCode,
        },
      }));
    } else if (selectedEntity) {
      store.updateEntity(selectedEntity.id, 'bind entity motion key', (ent) => ({
        ...ent,
        motionBindings: {
          ...(ent.motionBindings ?? {}),
          [slot]: bindingCode,
        },
      }));
    }
  };

  const handleCommitAudition = () => {
    const slotMeta = MOTION_SLOT_META_BY_SLOT[auditionSlot];
    const propData = auditionPropItemId
      ? {
          ...auditionPropGrip,
          itemId: auditionPropItemId,
        }
      : undefined;

    if (isHero) {
      store.updateProject('commit move and prop', (p) => {
        const nextSlots = { ...(p.heroMotionSlots ?? {}) };
        if (auditionPresetId) {
          nextSlots[auditionSlot] = auditionPresetId;
        }
        const nextGrips = { ...(p.heroPropGrips ?? {}) };
        if (propData) {
          nextGrips[auditionSlot] = propData;
        } else {
          delete nextGrips[auditionSlot];
        }
        const nextBindings = { ...(p.heroMotionBindings ?? {}) };
        if (!nextBindings[auditionSlot]) {
          nextBindings[auditionSlot] = DEFAULT_HERO_MOTION_BINDINGS[auditionSlot] ?? 'KeyE';
        }
        return {
          ...p,
          heroMotionSlots: nextSlots,
          heroPropGrips: nextGrips,
          heroMotionBindings: nextBindings,
        };
      });
    } else if (selectedEntity) {
      store.updateEntity(selectedEntity.id, 'commit entity move and prop', (ent) => {
        const nextSlots = { ...(ent.motionSlotOverrides ?? {}) };
        if (auditionPresetId) {
          nextSlots[auditionSlot] = auditionPresetId;
        }
        const nextGrips = { ...(ent.propGrips ?? {}) };
        if (propData) {
          nextGrips[auditionSlot] = propData;
        } else {
          delete nextGrips[auditionSlot];
        }
        return {
          ...ent,
          motionSlotOverrides: nextSlots,
          propGrips: nextGrips,
        };
      });
    }

    setCommitFeedback(`Saved ${slotMeta?.label ?? auditionSlot}!`);
    window.setTimeout(() => setCommitFeedback(null), 2200);
  };

  if (isObjectEntity && selectedEntity) {
    return (
      <div className="space-y-5">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-200/70">
            Object Actions &amp; States
          </div>
          <p className="text-xs text-emerald-100/80 mt-1">
            Preview how {selectedEntity.name} reacts when the hero opens, steps on, or activates it.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() =>
              handlePickSlot('interact')
            }
            className={`px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors ${
              auditionSlot !== 'idle' && isAuditionPlaying
                ? 'bg-[#F3C454] text-[#171C18]'
                : 'bg-white/10 text-white hover:bg-white/15'
            }`}
          >
            <Play size={13} />
            <span>Test Open / Activate</span>
          </button>

          <button
            type="button"
            onClick={onStopAudition}
            className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white inline-flex items-center gap-1.5"
          >
            <Square size={12} />
            <span>Reset State</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => store.setSelectedTab('motion')}
          className="text-xs font-bold text-emerald-200/80 hover:text-[#F3C454] inline-flex items-center gap-1.5 transition-colors"
        >
          <Clapperboard size={13} />
          <span>Fine-tune custom keyframe motion →</span>
        </button>
      </div>
    );
  }

  const auditionSlotMeta = MOTION_SLOT_META_BY_SLOT[auditionSlot];

  return (
    <div className="space-y-6">
      {/* 1. Browse & Audition Category Picker */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-200/70">
            Try a Motion on Stage
          </span>
          {isAuditionPlaying && auditionSlot !== 'idle' && (
            <button
              type="button"
              onClick={onStopAudition}
              className="text-[11px] font-bold text-emerald-200 hover:text-white inline-flex items-center gap-1"
            >
              <Square size={10} />
              <span>Idle</span>
            </button>
          )}
        </div>

        {/* Clean Category Tabs */}
        <div className="flex flex-wrap gap-1.5">
          {CAST_MOTION_CATEGORIES.map((cat) => {
            const active = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                  active
                    ? 'bg-[#F3C454] text-[#171C18]'
                    : 'bg-white/8 text-emerald-100/80 hover:bg-white/15'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        {/* Motion Selector inside Category */}
        {activeCategory === 'custom' ? (
          customStudioPresets.length === 0 ? (
            <div className="py-3 px-3 rounded-xl bg-white/5 text-xs text-emerald-100/70">
              No custom Motion Studio presets yet. Create one in Motion Studio and it will appear here.
            </div>
          ) : (
            <select
              value={auditionPresetId ?? ''}
              onChange={(e) => {
                const chosen = customStudioPresets.find((p) => p.id === e.target.value);
                if (chosen) handlePickSlot(chosen.slot, chosen.id);
              }}
              className="w-full px-3 py-2.5 rounded-xl bg-white/10 border border-white/15 text-xs font-bold text-white focus:outline-none focus:border-[#F3C454]"
            >
              <option value="" className="bg-[#112419] text-white">
                Choose a saved studio motion…
              </option>
              {customStudioPresets.map((preset) => (
                <option key={preset.id} value={preset.id} className="bg-[#112419] text-white">
                  {preset.name} ({MOTION_SLOT_META_BY_SLOT[preset.slot]?.label ?? preset.slot})
                </option>
              ))}
            </select>
          )
        ) : (
          <select
            value={
              categorySlots.some((m) => m.slot === auditionSlot) ? auditionSlot : ''
            }
            onChange={(e) => {
              const slot = e.target.value as CustomClipSlot;
              if (slot) handlePickSlot(slot);
            }}
            className="w-full px-3 py-2.5 rounded-xl bg-white/10 border border-white/15 text-xs font-bold text-white focus:outline-none focus:border-[#F3C454]"
          >
            <option value="" className="bg-[#112419] text-white">
              Pick a motion in {CAST_MOTION_CATEGORIES.find((c) => c.id === activeCategory)?.label}…
            </option>
            {categorySlots.map((m) => (
              <option key={m.slot} value={m.slot} className="bg-[#112419] text-white">
                {m.label} — {m.description}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* 2. Live Auditioning & Prop Grip Fit */}
      <div className="space-y-3 pt-3 border-t border-white/10">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#F3C454]">
              Now Rehearsing
            </div>
            <div className="text-sm font-black text-white">
              {auditionSlotMeta?.label ?? auditionSlot}
            </div>
          </div>
          <button
            type="button"
            onClick={() => handlePickSlot(auditionSlot, auditionPresetId)}
            className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-bold text-white inline-flex items-center gap-1"
          >
            <Play size={11} />
            <span>Replay</span>
          </button>
        </div>

        {/* Paired Prop Selector */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-emerald-100/80">
            <span className="inline-flex items-center gap-1">
              <Hand size={12} className="text-emerald-300" />
              <span>Prop Held for This Move</span>
            </span>
          </div>
          <select
            value={auditionPropItemId ?? ''}
            onChange={(e) => onChangeAuditionProp(e.target.value || null)}
            className="w-full px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-xs font-bold text-white focus:outline-none focus:border-[#F3C454]"
          >
            <option value="" className="bg-[#112419] text-white">
              Empty Hands (No Prop)
            </option>
            {items.map((it) => (
              <option key={it.id} value={it.id} className="bg-[#112419] text-white">
                {it.name} ({it.category})
              </option>
            ))}
          </select>
        </div>

        {/* Fine-Tune Hand Grip when a prop is equipped */}
        {auditionPropItemId && (
          <div className="space-y-2.5 p-3 rounded-xl bg-black/20">
            <div className="flex items-center justify-between gap-2">
              <select
                value={auditionPropGrip.attachBodyPart ?? 'rightHand'}
                onChange={(e) =>
                  onChangeAuditionGrip({
                    ...auditionPropGrip,
                    attachBodyPart: e.target.value as ObjectAttachBodyPart,
                  })
                }
                aria-label="Prop Attachment Socket"
                className="flex-1 px-2.5 py-1.5 rounded-lg bg-white/10 text-[11px] font-bold text-white focus:outline-none"
              >
                {OBJECT_BODY_PART_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id} className="bg-[#112419] text-white">
                    Socket: {opt.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() =>
                  onChangeAuditionGrip({
                    ...DEFAULT_GRIP_TRANSFORM,
                    position: [0, 0, 0],
                    rotationDeg: [0, 0, 0],
                  })
                }
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-emerald-100"
                title="Reset grip transform"
              >
                <RotateCcw size={12} />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-[10px] font-bold text-emerald-100/80">
              {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                <label key={`pos_${axis}`} className="space-y-0.5">
                  <div className="flex justify-between">
                    <span>Pos {axis}</span>
                    <span className="tabular-nums text-white">
                      {auditionPropGrip.position[idx].toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-0.35}
                    max={0.35}
                    step={0.01}
                    value={auditionPropGrip.position[idx]}
                    onChange={(e) => {
                      const next = [...auditionPropGrip.position] as [number, number, number];
                      next[idx] = Number(e.target.value);
                      onChangeAuditionGrip({ ...auditionPropGrip, position: next });
                    }}
                    className="w-full accent-[#F3C454]"
                  />
                </label>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2 text-[10px] font-bold text-emerald-100/80">
              {(['Rot X', 'Rot Y', 'Rot Z'] as const).map((label, idx) => (
                <label key={label} className="space-y-0.5">
                  <div className="flex justify-between">
                    <span>{label}</span>
                    <span className="tabular-nums text-white">
                      {Math.round(auditionPropGrip.rotationDeg[idx])}°
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    step={5}
                    value={auditionPropGrip.rotationDeg[idx]}
                    onChange={(e) => {
                      const next = [...auditionPropGrip.rotationDeg] as [number, number, number];
                      next[idx] = Number(e.target.value);
                      onChangeAuditionGrip({ ...auditionPropGrip, rotationDeg: next });
                    }}
                    className="w-full accent-emerald-400"
                  />
                </label>
              ))}
            </div>

            <label className="block space-y-0.5 text-[10px] font-bold text-emerald-100/80">
              <div className="flex justify-between">
                <span>Prop Scale</span>
                <span className="tabular-nums text-white">
                  {(auditionPropGrip.scale ?? 1).toFixed(2)}×
                </span>
              </div>
              <input
                type="range"
                min={0.4}
                max={2.2}
                step={0.05}
                value={auditionPropGrip.scale ?? 1}
                onChange={(e) =>
                  onChangeAuditionGrip({
                    ...auditionPropGrip,
                    scale: Number(e.target.value),
                  })
                }
                className="w-full accent-[#F3C454]"
              />
            </label>
          </div>
        )}

        {/* Commit Button */}
        <button
          type="button"
          onClick={handleCommitAudition}
          className="w-full py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#0B1D12] text-xs font-black inline-flex items-center justify-center gap-1.5 transition-colors shadow-sm"
        >
          {commitFeedback ? (
            <>
              <Check size={14} strokeWidth={3} />
              <span>{commitFeedback}</span>
            </>
          ) : (
            <>
              <Sparkles size={14} />
              <span>
                Commit Move{auditionPropItemId ? ' & Prop Grip' : ''} to{' '}
                {isHero ? currentProject.heroName || 'Hero' : selectedEntity?.name}
              </span>
            </>
          )}
        </button>
      </div>

      {/* 3. Committed Moves + Button Mapping */}
      <div className="space-y-2.5 pt-3 border-t border-white/10">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-200/70">
            Committed Moves ({committedMoves.length})
          </span>
          <span className="text-[10px] text-emerald-200/60 inline-flex items-center gap-1">
            <KeyRound size={10} />
            <span>{isHero ? 'Player Control' : 'Role Trigger'}</span>
          </span>
        </div>

        <div className="space-y-1.5">
          {committedMoves.map((mv) => {
            const isActive = auditionSlot === mv.slot;
            return (
              <div
                key={mv.slot}
                className={`flex items-center gap-2 px-2.5 py-2 rounded-xl transition-colors ${
                  isActive ? 'bg-[#F3C454]/18 ring-1 ring-[#F3C454]/60' : 'bg-white/6 hover:bg-white/10'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handlePickSlot(mv.slot)}
                  className="flex-1 min-w-0 text-left flex items-center gap-2"
                >
                  <Play
                    size={11}
                    className={isActive ? 'text-[#F3C454]' : 'text-emerald-300/80 shrink-0'}
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">{mv.label}</div>
                    {mv.hasProp && mv.propItemId && (
                      <div className="text-[10px] text-emerald-200/70 truncate">
                        Prop: {items.find((i) => i.id === mv.propItemId)?.name ?? mv.propItemId}
                      </div>
                    )}
                  </div>
                </button>

                {isHero && (
                  <select
                    value={mv.bindingCode}
                    onChange={(e) => handleUpdateBinding(mv.slot, e.target.value)}
                    aria-label={`Control binding for ${mv.label}`}
                    className="px-2 py-1 rounded-lg bg-black/30 border border-white/15 text-[10px] font-extrabold text-[#F3C454] focus:outline-none cursor-pointer"
                  >
                    {ACTION_BINDING_OPTIONS.map((opt) => (
                      <option key={opt.code} value={opt.code} className="bg-[#112419] text-white">
                        {opt.label}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => store.setSelectedTab('motion')}
          className="w-full pt-1 text-center text-[11px] font-bold text-emerald-200/75 hover:text-[#F3C454] inline-flex items-center justify-center gap-1.5 transition-colors"
        >
          <Clapperboard size={12} />
          <span>Edit poses &amp; keyframes in Motion Studio →</span>
        </button>
      </div>
    </div>
  );
};

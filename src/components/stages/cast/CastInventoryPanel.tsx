import React, { useMemo, useState } from 'react';
import {
  Backpack,
  Crown,
  Minus,
  Plus,
  RotateCcw,
  Shield,
  Sparkles,
  Sword,
  Trash2,
} from 'lucide-react';
import {
  DEFAULT_STARTER_INVENTORY,
  EMPTY_HERO_EQUIPMENT,
  resolveProjectStartingEquipment,
  resolveProjectStartingInventory,
} from '../../../data/castHelpers';
import { getProjectInventoryItems } from '../../../data/registries';
import type { MakerStore } from '../../../store/useMakerStore';
import type { HeroEquipment, InventoryItemDef, InventoryStack, LevelEntity } from '../../../types/maker';
import { EntityItemAssignPanel } from '../../logic/EntityItemAssignPanel';

export interface CastInventoryPanelProps {
  store: MakerStore;
  focusedTarget: 'hero' | 'entity';
  selectedEntity: LevelEntity | null;
}

const EQUIPMENT_SLOTS: {
  key: keyof HeroEquipment;
  label: string;
  filter: (item: InventoryItemDef) => boolean;
}[] = [
  {
    key: 'heldItemId',
    label: 'Right Hand',
    filter: (i) =>
      Boolean(i.toolKind) ||
      i.category === 'weapon' ||
      i.category === 'tool',
  },
  {
    key: 'offhandItemId',
    label: 'Offhand Shield',
    filter: (i) => i.wearSlot === 'offhand',
  },
  {
    key: 'headItemId',
    label: 'Headwear',
    filter: (i) => i.wearSlot === 'head',
  },
  {
    key: 'bodyItemId',
    label: 'Cloak / Armor',
    filter: (i) => i.wearSlot === 'body',
  },
  {
    key: 'accessoryItemId',
    label: 'Accessory',
    filter: (i) => i.wearSlot === 'accessory',
  },
];

export const CastInventoryPanel: React.FC<CastInventoryPanelProps> = ({
  store,
  focusedTarget,
  selectedEntity,
}) => {
  const { currentProject } = store;
  const items = useMemo(() => getProjectInventoryItems(currentProject), [currentProject]);
  const [addItemId, setAddItemId] = useState<string>(() => items[0]?.id ?? 'healing_tonic');

  if (!currentProject) return null;
  const isHero = focusedTarget === 'hero' || !selectedEntity;

  if (!isHero && selectedEntity) {
    return (
      <div className="space-y-4">
        <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-200/70">
          {selectedEntity.name} Rewards &amp; Loot
        </div>
        <EntityItemAssignPanel entity={selectedEntity} store={store} />
      </div>
    );
  }

  const equipment = resolveProjectStartingEquipment(currentProject);
  const pack = resolveProjectStartingInventory(currentProject);
  const itemById = new Map(items.map((i) => [i.id, i]));

  const updateEquipmentSlot = (slotKey: keyof HeroEquipment, itemId: string | null) => {
    store.updateProject(`equip starting ${slotKey}`, (p) => {
      const nextEq = {
        ...resolveProjectStartingEquipment(p),
        [slotKey]: itemId,
      };
      // Ensure equipped item is also present in starting pack if not already owned
      let nextPack = resolveProjectStartingInventory(p);
      if (itemId && !nextPack.some((st) => st.itemId === itemId)) {
        nextPack = [
          ...nextPack,
          {
            itemId,
            qty: 1,
          },
        ];
      }
      return {
        ...p,
        startingEquipment: nextEq,
        startingItems: nextPack,
      };
    });
  };

  const setStackQty = (itemId: string, delta: number) => {
    store.updateProject('update starting pack', (p) => {
      const current = resolveProjectStartingInventory(p);
      const idx = current.findIndex((s) => s.itemId === itemId);
      const maxStack = 99;
      let next: InventoryStack[];
      if (idx >= 0) {
        const nextQty = current[idx].qty + delta;
        if (nextQty <= 0) {
          next = current.filter((s) => s.itemId !== itemId);
        } else {
          next = current.map((s, i) =>
            i === idx ? { ...s, qty: Math.min(maxStack, nextQty) } : s
          );
        }
      } else if (delta > 0) {
        next = [
          ...current,
          {
            itemId,
            qty: Math.min(maxStack, delta),
          },
        ];
      } else {
        next = current;
      }
      return { ...p, startingItems: next };
    });
  };

  return (
    <div className="space-y-6">
      {/* 1. Paper Doll Worn & Held Equipment */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#F3C454]">
            <Crown size={12} />
            <span>Equipped on Hero (Live 3D)</span>
          </span>
          {Object.values(equipment).some(Boolean) && (
            <button
              type="button"
              onClick={() =>
                store.updateProject('clear starting gear', (p) => ({
                  ...p,
                  startingEquipment: { ...EMPTY_HERO_EQUIPMENT },
                }))
              }
              className="text-[10px] font-bold text-emerald-200/70 hover:text-white"
            >
              Clear Gear
            </button>
          )}
        </div>

        <div className="space-y-2">
          {EQUIPMENT_SLOTS.map(({ key, label, filter }) => {
            const options = items.filter(filter);
            const currentVal = equipment[key] ?? '';
            return (
              <div
                key={key}
                className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/7"
              >
                <span className="w-24 shrink-0 text-[11px] font-bold text-emerald-100/85">
                  {key === 'heldItemId' && <Sword size={11} className="inline mr-1 text-[#F3C454]" />}
                  {key === 'offhandItemId' && <Shield size={11} className="inline mr-1 text-sky-300" />}
                  {key !== 'heldItemId' && key !== 'offhandItemId' && (
                    <Sparkles size={11} className="inline mr-1 text-emerald-300" />
                  )}
                  {label}
                </span>
                <select
                  value={currentVal}
                  onChange={(e) => updateEquipmentSlot(key, e.target.value || null)}
                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-black/25 border border-white/10 text-xs font-bold text-white focus:outline-none focus:border-[#F3C454]"
                >
                  <option value="" className="bg-[#112419] text-white">
                    None
                  </option>
                  {options.map((it) => (
                    <option key={it.id} value={it.id} className="bg-[#112419] text-white">
                      {it.name}
                    </option>
                  ))}
                </select>
              </div>
            );
          })}
        </div>
      </div>

      {/* 2. Starting Pack Shelf */}
      <div className="space-y-3 pt-3 border-t border-white/10">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-200/75">
            <Backpack size={12} />
            <span>Starting Backpack ({pack.length})</span>
          </span>
          <button
            type="button"
            onClick={() =>
              store.updateProject('reset default pack', (p) => ({
                ...p,
                startingItems: DEFAULT_STARTER_INVENTORY.map((s) => ({ ...s })),
              }))
            }
            className="text-[10px] font-bold text-emerald-200/70 hover:text-white inline-flex items-center gap-1"
          >
            <RotateCcw size={10} />
            <span>Starter Pack</span>
          </button>
        </div>

        {/* Add item row */}
        <div className="flex items-center gap-1.5">
          <select
            value={addItemId}
            onChange={(e) => setAddItemId(e.target.value)}
            className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-xs font-bold text-white focus:outline-none"
          >
            {items.map((it) => (
              <option key={it.id} value={it.id} className="bg-[#112419] text-white">
                {it.name} ({it.category})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setStackQty(addItemId, 1)}
            className="px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#0B1D12] text-xs font-black inline-flex items-center gap-1 shrink-0"
          >
            <Plus size={13} strokeWidth={3} />
            <span>Add</span>
          </button>
        </div>

        {/* Pack items list */}
        <div className="space-y-1.5">
          {pack.length === 0 ? (
            <div className="py-4 text-center text-xs text-emerald-100/60">
              Backpack starts empty. Add any weapons, potions, or tools above.
            </div>
          ) : (
            pack.map((st) => {
              const def = itemById.get(st.itemId);
              return (
                <div
                  key={st.itemId}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/6"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: def?.colorHex ?? '#F3C454' }}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">
                        {def?.name ?? st.itemId}
                      </div>
                      <div className="text-[10px] text-emerald-100/65 capitalize">
                        {def?.category ?? 'item'}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setStackQty(st.itemId, -1)}
                      className="w-6 h-6 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-white"
                      aria-label={`Remove 1 ${def?.name ?? st.itemId}`}
                    >
                      <Minus size={11} />
                    </button>
                    <span className="w-7 text-center text-xs font-black tabular-nums text-[#F3C454]">
                      ×{st.qty}
                    </span>
                    <button
                      type="button"
                      onClick={() => setStackQty(st.itemId, 1)}
                      className="w-6 h-6 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-white"
                      aria-label={`Add 1 ${def?.name ?? st.itemId}`}
                    >
                      <Plus size={11} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setStackQty(st.itemId, -st.qty)}
                      className="w-6 h-6 rounded-lg text-rose-300/75 hover:text-rose-200 hover:bg-rose-500/20 flex items-center justify-center ml-0.5"
                      title="Remove item from pack"
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

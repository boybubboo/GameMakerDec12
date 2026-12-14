import React, { useEffect, useState } from 'react';
import { Check, RefreshCw, Shirt, Sparkles, X } from 'lucide-react';
import type { CharacterMakerDoc } from '../../../types/maker';
import type {
  CharacterWardrobe,
  GarmentKind,
  GarmentMaterialKind,
  GarmentSlot,
  GarmentTailoringSpec,
  WardrobeSlotEntry,
} from '../../../types/clothing';
import {
  CHARACTER_MAKER_DRESS_CATEGORIES,
  CLOTHING_LIBRARY_CATALOG,
  GARMENT_MATERIAL_FINISHES,
  resolveTailoringSpec,
  type DressCategoryId,
} from '../../../three/clothing/clothingCatalog';
import type { ColorRowRenderer, DocUpdater, SliderRowRenderer } from './uiControls';

export interface DressPanelProps {
  doc: CharacterMakerDoc;
  updateDoc: DocUpdater;
  onReconform: () => void;
  renderSliderRow: SliderRowRenderer;
  renderColorRow: ColorRowRenderer;
}

const FABRIC_CHOICES: GarmentMaterialKind[] = ['cotton', 'wool', 'leather', 'velvet'];

const FRIENDLY_ITEM_NAMES: Partial<Record<GarmentKind, string>> = {
  tshirt: 'Shirt',
  pants: 'Pants',
  leatherGloves: 'Gloves',
  socks: 'Socks',
  shoes: 'Shoes',
  baseballCap: 'Baseball Cap',
  wideBrimHat: 'Wide Hat',
  scarf: 'Scarf',
  belt: 'Belt',
};

function getWornEntry(
  wardrobe: CharacterWardrobe | undefined,
  slot: GarmentSlot
): WardrobeSlotEntry | undefined {
  return wardrobe?.[slot] ?? undefined;
}

function getResolvedEntrySpec(entry: WardrobeSlotEntry | null | undefined): GarmentTailoringSpec | null {
  if (!entry) return null;
  const kind = entry.tailoring?.kind ?? entry.garmentKind;
  if (!kind) return null;
  return resolveTailoringSpec(kind, entry.tailoring);
}

export const DressPanel: React.FC<DressPanelProps> = ({
  doc,
  updateDoc,
  onReconform,
  renderSliderRow,
  renderColorRow,
}) => {
  const [activeCategory, setActiveCategory] = useState<DressCategoryId>('tops');
  const [justConformed, setJustConformed] = useState(false);

  useEffect(() => {
    if (!justConformed) return;
    const t = window.setTimeout(() => setJustConformed(false), 1200);
    return () => window.clearTimeout(t);
  }, [justConformed]);

  const wardrobe = doc.wardrobe ?? {};
  const wornSlotCount = Object.values(wardrobe).filter(Boolean).length;
  const activeCatDef =
    CHARACTER_MAKER_DRESS_CATEGORIES.find((c) => c.id === activeCategory) ??
    CHARACTER_MAKER_DRESS_CATEGORIES[0];

  const toggleWearKind = (kind: GarmentKind) => {
    const preset = CLOTHING_LIBRARY_CATALOG.find((p) => p.kind === kind);
    if (!preset) return;
    const slot = preset.slot;
    const current = wardrobe[slot];
    const isWearingSame =
      current && (current.garmentKind === kind || current.tailoring?.kind === kind);

    updateDoc((d) => {
      const nextWardrobe: CharacterWardrobe = { ...(d.wardrobe ?? {}) };
      if (isWearingSame) {
        delete nextWardrobe[slot];
      } else {
        const defaults = resolveTailoringSpec(kind);
        nextWardrobe[slot] = {
          source: 'library',
          garmentKind: kind,
          tailoring: defaults,
        };
      }
      return { ...d, wardrobe: nextWardrobe };
    }, true);
  };

  const updateSlotTailoring = (
    slot: GarmentSlot,
    patch: Partial<GarmentTailoringSpec>,
    recordHistory = false
  ) => {
    updateDoc((d) => {
      const existing = d.wardrobe?.[slot];
      const baseSpec = getResolvedEntrySpec(existing);
      if (!existing || !baseSpec) return d;
      const nextTailoring = resolveTailoringSpec(baseSpec.kind, { ...baseSpec, ...patch });
      return {
        ...d,
        wardrobe: {
          ...(d.wardrobe ?? {}),
          [slot]: {
            ...existing,
            tailoring: nextTailoring,
          },
        },
      };
    }, recordHistory);
  };

  const handleUndressAll = () => {
    if (wornSlotCount === 0) return;
    updateDoc((d) => ({ ...d, wardrobe: {} }), true);
  };

  const handleReconformClick = () => {
    onReconform();
    setJustConformed(true);
  };

  const activeWornSlots = activeCatDef.slots
    .map((slot) => ({
      slot,
      entry: getWornEntry(wardrobe, slot),
      spec: getResolvedEntrySpec(getWornEntry(wardrobe, slot)),
    }))
    .filter((item): item is { slot: GarmentSlot; entry: WardrobeSlotEntry; spec: GarmentTailoringSpec } =>
      Boolean(item.entry && item.spec)
    );

  return (
    <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-3">
      {/* Header Row: DRESS + Reconform + Undress */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Shirt className="w-4 h-4 text-[#2F503B] dark:text-[#F3C454] shrink-0" />
          <span className="text-xs font-extrabold tracking-wide uppercase text-[#171C18] dark:text-[#EFE9DB]">
            Dress
          </span>
          <span className="text-[10px] font-bold text-slate-600 dark:text-[#96B8A3] truncate">
            {wornSlotCount > 0 ? `${wornSlotCount} worn` : 'Doll nude'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleReconformClick}
            disabled={wornSlotCount === 0}
            title="Re-sample the current body shape and refit all worn clothing to prevent mesh breakage"
            className={`px-2 py-1 rounded-lg border text-[10px] font-extrabold flex items-center gap-1 transition-colors ${
              wornSlotCount === 0
                ? 'opacity-45 cursor-not-allowed bg-[#E6F0E4] dark:bg-[#17291E] border-[#365B43] text-slate-500 dark:text-[#7E9E8A]'
                : justConformed
                  ? 'bg-[#2E6B47] border-[#4CA871] text-white'
                  : 'bg-[#F3C454] border-[#2F503B] text-[#171C18] hover:bg-[#F7D174]'
            }`}
          >
            {justConformed ? (
              <Check className="w-3 h-3" />
            ) : (
              <RefreshCw className="w-3 h-3" />
            )}
            {justConformed ? 'Conformed' : 'Reconform'}
          </button>

          {wornSlotCount > 0 && (
            <button
              type="button"
              onClick={handleUndressAll}
              title="Remove all clothing"
              className="p-1 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-slate-700 dark:text-[#CBE0D2] hover:bg-rose-500/20 hover:border-rose-400/70 hover:text-rose-200 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* 7-Category Selector: Tops, Bottoms, Hands, Feet, Head, Neck, Waist */}
      <div className="grid grid-cols-4 gap-1">
        {CHARACTER_MAKER_DRESS_CATEGORIES.map((cat) => {
          const isActive = cat.id === activeCategory;
          const hasWornInCat = cat.slots.some((s) => Boolean(wardrobe[s]));
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveCategory(cat.id)}
              className={`relative py-1.5 px-1.5 rounded-xl text-[10px] font-extrabold border transition-colors flex items-center justify-center gap-1 ${
                isActive
                  ? 'bg-[#F3C454] text-[#171C18] border-[#2F503B]'
                  : 'bg-[#E6F0E4] dark:bg-[#17291E] border-[#365B43] text-slate-800 dark:text-[#CBE0D2] hover:border-[#F3C454]/60'
              }`}
            >
              <span className="truncate">{cat.label}</span>
              {hasWornInCat && (
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    isActive ? 'bg-[#171C18]' : 'bg-[#F3C454]'
                  }`}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Garment Selector Buttons for Active Category */}
      <div className="grid grid-cols-2 gap-1.5">
        {activeCatDef.featuredKinds.map((kind) => {
          const preset = CLOTHING_LIBRARY_CATALOG.find((p) => p.kind === kind);
          if (!preset) return null;
          const entry = wardrobe[preset.slot];
          const isWorn = Boolean(
            entry && (entry.garmentKind === kind || entry.tailoring?.kind === kind)
          );
          const displayName = FRIENDLY_ITEM_NAMES[kind] ?? preset.label;
          const swatchColor =
            (isWorn ? entry?.tailoring?.primaryColor : undefined) ?? preset.defaults.primaryColor;

          return (
            <button
              key={kind}
              type="button"
              onClick={() => toggleWearKind(kind)}
              className={`p-2 rounded-xl border-2 text-left transition-colors flex items-center justify-between gap-2 ${
                isWorn
                  ? 'bg-[#1D3829] border-[#F3C454] text-[#EFE9DB]'
                  : 'bg-[#E6F0E4] dark:bg-[#17291E] border-[#365B43] text-slate-800 dark:text-[#CBE0D2] hover:border-[#F3C454]/60'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-3.5 h-3.5 rounded-md border border-black/30 shrink-0"
                  style={{ backgroundColor: swatchColor }}
                />
                <span className="text-[11px] font-extrabold truncate">{displayName}</span>
              </div>
              <span
                className={`text-[9px] font-extrabold uppercase shrink-0 ${
                  isWorn ? 'text-[#F3C454]' : 'text-slate-500 dark:text-[#84A690]'
                }`}
              >
                {isWorn ? 'On' : 'Add'}
              </span>
            </button>
          );
        })}
      </div>

      {/* Active Worn Item Fit & Segment Controls */}
      {activeWornSlots.length === 0 ? (
        <div className="py-2 px-2.5 rounded-xl bg-[#E6F0E4]/60 dark:bg-[#17291E]/60 border border-[#365B43]/60 text-[10px] text-slate-600 dark:text-[#96B8A3]">
          Select an item above to dress the {activeCatDef.label.toLowerCase()} area, then adjust fit or click Reconform after resizing body segments.
        </div>
      ) : (
        <div className="space-y-2.5">
          {activeWornSlots.map(({ slot, spec }) => {
            const itemTitle = FRIENDLY_ITEM_NAMES[spec.kind] ?? spec.kind;
            const usesLegFit = slot === 'bottom' || slot === 'socks';
            const fitValue = usesLegFit ? spec.legFit : spec.bodyFit;

            return (
              <div
                key={slot}
                className="p-2.5 rounded-xl bg-[#E6F0E4] dark:bg-[#16271D] border border-[#365B43] space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-extrabold text-[#171C18] dark:text-[#F3C454]">
                    {itemTitle} Fit &amp; Style
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleWearKind(spec.kind)}
                    className="text-[10px] font-bold text-slate-600 dark:text-[#96B8A3] hover:text-rose-300 transition-colors"
                  >
                    Remove
                  </button>
                </div>

                {/* Primary Fit Slider (Tight ↔ Loose) */}
                {renderSliderRow(
                  'Fit (Tight ↔ Loose)',
                  fitValue,
                  -0.25,
                  1.0,
                  0.05,
                  (val) =>
                    updateSlotTailoring(
                      slot,
                      usesLegFit ? { legFit: val, bodyFit: val } : { bodyFit: val }
                    )
                )}

                {/* Garment-Specific Segment Sliders */}
                {slot === 'top' && (
                  <>
                    {renderSliderRow(
                      'Neck Hole (Small ↔ Large)',
                      spec.neckOpening,
                      0.0,
                      1.0,
                      0.04,
                      (val) => updateSlotTailoring(slot, { neckOpening: val })
                    )}
                    {renderSliderRow(
                      'Sleeve Length',
                      spec.sleeveLength,
                      0,
                      0.96,
                      0.04,
                      (val) => updateSlotTailoring(slot, { sleeveLength: val })
                    )}
                    {spec.sleeveLength >= 0.04 && (
                      <>
                        {renderSliderRow(
                          'Sleeve Hole (Small ↔ Large)',
                          spec.sleeveOpening ?? 0.22,
                          0.0,
                          1.0,
                          0.04,
                          (val) => updateSlotTailoring(slot, { sleeveOpening: val })
                        )}
                        {renderSliderRow(
                          'Sleeve Fit (Tight ↔ Loose)',
                          spec.sleeveFit,
                          -0.25,
                          1.0,
                          0.05,
                          (val) => updateSlotTailoring(slot, { sleeveFit: val })
                        )}
                      </>
                    )}
                    {renderSliderRow(
                      'Shirt Length',
                      spec.hemLength,
                      0.15,
                      1.0,
                      0.05,
                      (val) => updateSlotTailoring(slot, { hemLength: val })
                    )}
                    {renderSliderRow(
                      'Bottom Hole (Small ↔ Large)',
                      spec.hemFlare,
                      -0.25,
                      1.0,
                      0.05,
                      (val) => updateSlotTailoring(slot, { hemFlare: val })
                    )}
                    <label className="flex items-center justify-between text-[11px] font-bold pt-0.5 cursor-pointer">
                      <span>Chest Pocket</span>
                      <input
                        type="checkbox"
                        checked={spec.hasPockets}
                        onChange={(e) =>
                          updateSlotTailoring(slot, { hasPockets: e.target.checked }, true)
                        }
                        className="accent-[#F3C454] w-3.5 h-3.5"
                      />
                    </label>
                  </>
                )}

                {slot === 'bottom' && (
                  <>
                    {renderSliderRow(
                      'Pant Length (Shorts ↔ Full)',
                      spec.hemLength,
                      0.15,
                      1.0,
                      0.05,
                      (val) => updateSlotTailoring(slot, { hemLength: val })
                    )}
                    {renderSliderRow(
                      'Ankle Taper',
                      spec.legTaper,
                      0,
                      1.0,
                      0.05,
                      (val) => updateSlotTailoring(slot, { legTaper: val })
                    )}
                  </>
                )}

                {slot === 'socks' &&
                  renderSliderRow(
                    'Sock Height (Ankle ↔ Crew)',
                    spec.hemLength,
                    0.1,
                    1.0,
                    0.05,
                    (val) => updateSlotTailoring(slot, { hemLength: val })
                  )}

                {slot === 'gloves' && (
                  <>
                    {renderSliderRow(
                      'Cartoon Puffiness (Fitted ↔ Puffy)',
                      spec.glovePuffiness ?? 0,
                      0,
                      1.0,
                      0.02,
                      (val) => updateSlotTailoring(slot, { glovePuffiness: val })
                    )}
                    {renderSliderRow(
                      'Wrist Cuff Length',
                      spec.hemLength,
                      0.1,
                      1.0,
                      0.05,
                      (val) => updateSlotTailoring(slot, { hemLength: val })
                    )}
                  </>
                )}

                {slot === 'head' && (
                  <>
                    {renderSliderRow(
                      'Hat Hole Size (Smaller ↔ Larger)',
                      spec.hatOpeningScale ?? 1.0,
                      0.55,
                      1.35,
                      0.02,
                      (val) => updateSlotTailoring(slot, { hatOpeningScale: val })
                    )}
                    {renderSliderRow(
                      'Crown Width (Smaller ↔ Wider)',
                      spec.hatCrownWidth ?? 1.0,
                      0.55,
                      1.55,
                      0.02,
                      (val) => updateSlotTailoring(slot, { hatCrownWidth: val })
                    )}
                    {renderSliderRow(
                      'Crown Height (Shorter ↔ Taller)',
                      spec.hatCrownHeight ?? 1.0,
                      0.45,
                      1.85,
                      0.02,
                      (val) => updateSlotTailoring(slot, { hatCrownHeight: val })
                    )}
                    {renderSliderRow(
                      'Sit Height (Lower ↔ Higher)',
                      spec.hatSitHeight ?? 0,
                      -0.07,
                      0.09,
                      0.003,
                      (val) => updateSlotTailoring(slot, { hatSitHeight: val }),
                      'm'
                    )}
                    <div className="space-y-1 pt-0.5">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-black uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB8A5]">
                          Hat Direction
                        </span>
                        <div className="flex items-center gap-1">
                          {(
                            [
                              { label: 'Front', deg: 0 },
                              { label: 'Side', deg: 90 },
                              { label: 'Back', deg: 180 },
                            ] as const
                          ).map((dir) => (
                            <button
                              key={dir.label}
                              type="button"
                              onClick={() => updateSlotTailoring(slot, { hatYawDeg: dir.deg }, true)}
                              className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold border transition-colors ${
                                Math.abs((spec.hatYawDeg ?? 0) - dir.deg) < 8
                                  ? 'bg-[#F3C454] text-[#171C18] border-[#2F503B]'
                                  : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-700 dark:text-[#CBE0D2] hover:border-[#F3C454]'
                              }`}
                            >
                              {dir.label}
                            </button>
                          ))}
                        </div>
                      </div>
                      {renderSliderRow(
                        'Spin Around Head',
                        spec.hatYawDeg ?? 0,
                        -180,
                        180,
                        3,
                        (val) => updateSlotTailoring(slot, { hatYawDeg: val }),
                        '°'
                      )}
                      {renderSliderRow(
                        'Tilt Forward / Back',
                        spec.hatPitchDeg ?? 0,
                        -45,
                        45,
                        1,
                        (val) => updateSlotTailoring(slot, { hatPitchDeg: val }),
                        '°'
                      )}
                      {renderSliderRow(
                        'Tilt Sideways',
                        spec.hatRollDeg ?? 0,
                        -45,
                        45,
                        1,
                        (val) => updateSlotTailoring(slot, { hatRollDeg: val }),
                        '°'
                      )}
                    </div>
                    {renderSliderRow(
                      spec.kind === 'baseballCap' ? 'Bill Length' : 'Brim Width',
                      spec.hatBrimWidth,
                      0.15,
                      1.15,
                      0.05,
                      (val) => updateSlotTailoring(slot, { hatBrimWidth: val })
                    )}
                    {spec.kind !== 'baseballCap' && (
                      <label className="flex items-center justify-between text-[11px] font-bold pt-0.5 cursor-pointer">
                        <span>Side Feather</span>
                        <input
                          type="checkbox"
                          checked={spec.hasFeather}
                          onChange={(e) =>
                            updateSlotTailoring(slot, { hasFeather: e.target.checked }, true)
                          }
                          className="accent-[#F3C454] w-3.5 h-3.5"
                        />
                      </label>
                    )}
                  </>
                )}

                {slot === 'neck' && (
                  <>
                    {renderSliderRow(
                      'Scarf Length',
                      spec.hemLength,
                      0.15,
                      1.0,
                      0.05,
                      (val) => updateSlotTailoring(slot, { hemLength: val })
                    )}
                    {renderSliderRow(
                      'Knit Drape Wave',
                      spec.drapeWave,
                      0,
                      1.0,
                      0.05,
                      (val) => updateSlotTailoring(slot, { drapeWave: val })
                    )}
                  </>
                )}

                {slot === 'belt' &&
                  renderSliderRow(
                    'Belt Width',
                    spec.beltThickness,
                    0.1,
                    1.0,
                    0.05,
                    (val) => updateSlotTailoring(slot, { beltThickness: val })
                  )}

                {/* Colors */}
                <div className="pt-1 border-t border-[#365B43]/50 space-y-1.5">
                  {renderColorRow('Main Color', spec.primaryColor, (hex) =>
                    updateSlotTailoring(slot, { primaryColor: hex }, true)
                  )}
                  {renderColorRow(
                    slot === 'footwear'
                      ? 'Sole Color'
                      : slot === 'belt'
                        ? 'Buckle Color'
                        : slot === 'head'
                          ? 'Band Color'
                          : 'Trim Color',
                    spec.secondaryColor,
                    (hex) => updateSlotTailoring(slot, { secondaryColor: hex }, true)
                  )}
                </div>

                {/* Fabric Finish */}
                <div className="grid grid-cols-4 gap-1 pt-0.5">
                  {FABRIC_CHOICES.map((mat) => (
                    <button
                      key={mat}
                      type="button"
                      onClick={() => updateSlotTailoring(slot, { materialKind: mat }, true)}
                      className={`py-1 px-1 rounded-lg text-[9px] font-extrabold border capitalize transition-colors ${
                        spec.materialKind === mat
                          ? 'bg-[#F3C454] text-[#171C18] border-[#2F503B]'
                          : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43] text-slate-700 dark:text-[#CBE0D2]'
                      }`}
                      title={GARMENT_MATERIAL_FINISHES[mat].label}
                    >
                      {mat}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Subtle Reconform Hint */}
      {wornSlotCount > 0 && (
        <div className="flex items-center gap-1.5 text-[10px] text-slate-600 dark:text-[#8FB09C]">
          <Sparkles className="w-3 h-3 shrink-0 text-[#F3C454]" />
          <span>Resized a body part? Click Reconform to refit contact cleanly.</span>
        </div>
      )}
    </div>
  );
};

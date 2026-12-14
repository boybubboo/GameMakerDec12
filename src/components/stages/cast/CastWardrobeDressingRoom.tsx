import React, { useMemo, useState } from 'react';
import {
  Check,
  Eraser,
  Scissors,
  Shirt,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import type { MakerStore } from '../../../store/useMakerStore';
import type {
  CharacterWardrobe,
  CustomAssetMeta,
  GarmentKind,
  GarmentSlot,
  ObjectMakerDoc,
  WardrobeSlotEntry,
} from '../../../types/maker';
import {
  CLOTHING_BROWSE_CATEGORIES,
  CLOTHING_LIBRARY_CATALOG,
  CLOTHING_PRESET_BY_KIND,
  CURATED_OUTFIT_BUNDLES,
  GARMENT_SLOT_LABELS,
  resolveTailoringSpec,
  type ClothingBrowseCategory,
  type ClothingPresetMeta,
} from '../../../three/clothing/clothingCatalog';
import { WARDROBE_SLOT_ORDER } from '../../../three/clothing/garmentAutoFit';
import { buildAndExportObjectDocToGlb } from '../../../three/rendering/objectMakerBuilder';
import { AssetThumbnail } from '../../ui/AssetThumbnail';

export interface CastWardrobeDressingRoomProps {
  store: MakerStore;
  wardrobe: CharacterWardrobe | undefined;
  onChangeWardrobe: (next: CharacterWardrobe | undefined, label: string, record?: boolean) => void;
}

type ShelfTabId = 'all' | ClothingBrowseCategory | 'custom';

function slotShortLabel(slot: GarmentSlot): string {
  switch (slot) {
    case 'head':
      return 'Hat';
    case 'neck':
      return 'Scarf';
    case 'mask':
      return 'Mask';
    case 'top':
      return 'Top';
    case 'bottom':
      return 'Legs';
    case 'socks':
      return 'Socks';
    case 'footwear':
      return 'Shoes';
    case 'gloves':
      return 'Gloves';
    case 'belt':
      return 'Belt';
    case 'back':
      return 'Cape';
  }
}

function inferSlotFromCustomAsset(asset: CustomAssetMeta): GarmentSlot {
  const cfg = asset.objectRecipe?.garmentConfig ?? asset.garmentConfig;
  if (cfg) return cfg.slot;
  switch (asset.attachBodyPart) {
    case 'head':
      return 'head';
    case 'hips':
      return 'belt';
    case 'leftHand':
    case 'rightHand':
      return 'gloves';
    case 'leftFoot':
    case 'rightFoot':
      return 'footwear';
    default:
      return 'back';
  }
}

export const CastWardrobeDressingRoom: React.FC<CastWardrobeDressingRoomProps> = ({
  store,
  wardrobe,
  onChangeWardrobe,
}) => {
  const [shelfTab, setShelfTab] = useState<ShelfTabId>('all');
  const [editingSlot, setEditingSlot] = useState<GarmentSlot | null>(null);
  const [openingTailor, setOpeningTailor] = useState(false);

  const currentWardrobe: CharacterWardrobe = wardrobe ?? {};
  const equippedSlots = WARDROBE_SLOT_ORDER.filter((s) => Boolean(currentWardrobe[s]));

  const customGarmentAssets = useMemo(
    () =>
      store.customAssets.filter(
        (a) =>
          Boolean(a.garmentConfig || a.objectRecipe?.garmentConfig) ||
          (a.category === 'prop' && Boolean(a.attachBodyPart))
      ),
    [store.customAssets]
  );

  const filteredPresets = useMemo(() => {
    if (shelfTab === 'custom') return [];
    if (shelfTab === 'all') return CLOTHING_LIBRARY_CATALOG;
    return CLOTHING_LIBRARY_CATALOG.filter((p) => p.browseCategory === shelfTab);
  }, [shelfTab]);

  const setSlotEntry = (slot: GarmentSlot, entry: WardrobeSlotEntry | undefined, label: string, record = true) => {
    const next: CharacterWardrobe = { ...currentWardrobe };
    if (entry) {
      next[slot] = entry;
    } else {
      delete next[slot];
    }
    const hasAny = Object.keys(next).length > 0;
    onChangeWardrobe(hasAny ? next : undefined, label, record);
  };

  const handleEquipLibrary = (preset: ClothingPresetMeta) => {
    const existing = currentWardrobe[preset.slot];
    const isSame = existing?.source === 'library' && existing.garmentKind === preset.kind;
    if (isSame) {
      setSlotEntry(preset.slot, undefined, `take off ${preset.label}`);
      if (editingSlot === preset.slot) setEditingSlot(null);
      return;
    }
    setSlotEntry(
      preset.slot,
      {
        source: 'library',
        garmentKind: preset.kind,
        tailoring: {
          primaryColor: preset.defaults.primaryColor,
          secondaryColor: preset.defaults.secondaryColor,
          trimColor: preset.defaults.trimColor,
        },
        fitScale: 1,
        fitSnugness: 0,
      },
      `equip ${preset.label}`
    );
    setEditingSlot(preset.slot);
  };

  const handleEquipCustomAsset = (asset: CustomAssetMeta) => {
    const slot = inferSlotFromCustomAsset(asset);
    const existing = currentWardrobe[slot];
    if (existing?.source === 'customAsset' && existing.customAssetId === asset.id) {
      setSlotEntry(slot, undefined, `remove ${asset.name}`);
      if (editingSlot === slot) setEditingSlot(null);
      return;
    }
    setSlotEntry(
      slot,
      {
        source: 'customAsset',
        customAssetId: asset.id,
        fitScale: 1,
        fitSnugness: 0,
      },
      `wear ${asset.name}`
    );
    setEditingSlot(slot);
  };

  const handleApplyOutfitBundle = (bundleId: string) => {
    const bundle = CURATED_OUTFIT_BUNDLES.find((b) => b.id === bundleId);
    if (!bundle) return;
    const next: CharacterWardrobe = {};
    for (const [slotKey, bundleEntry] of Object.entries(bundle.wardrobe) as [
      GarmentSlot,
      WardrobeSlotEntry | null | undefined,
    ][]) {
      if (!bundleEntry) continue;
      const preset = bundleEntry.garmentKind
        ? CLOTHING_PRESET_BY_KIND[bundleEntry.garmentKind]
        : undefined;
      next[slotKey] = {
        ...bundleEntry,
        source: bundleEntry.customAssetId ? 'customAsset' : 'library',
        tailoring: {
          ...(preset
            ? {
                primaryColor: preset.defaults.primaryColor,
                secondaryColor: preset.defaults.secondaryColor,
                trimColor: preset.defaults.trimColor,
              }
            : {}),
          ...(bundleEntry.primaryColor ? { primaryColor: bundleEntry.primaryColor } : {}),
          ...(bundleEntry.secondaryColor ? { secondaryColor: bundleEntry.secondaryColor } : {}),
          ...(bundleEntry.trimColor ? { trimColor: bundleEntry.trimColor } : {}),
          ...(bundleEntry.tailoring ?? {}),
        },
        fitScale: bundleEntry.fitScale ?? 1,
        fitSnugness: bundleEntry.fitSnugness ?? 0,
      };
    }
    onChangeWardrobe(next, `dress ${bundle.label} outfit`, true);
    const firstSlot = Object.keys(next)[0] as GarmentSlot | undefined;
    if (firstSlot) setEditingSlot(firstSlot);
  };

  const activeSlot = editingSlot && currentWardrobe[editingSlot] ? editingSlot : equippedSlots[0] ?? null;
  const activeEntry = activeSlot ? currentWardrobe[activeSlot] : undefined;

  const activePresetMeta =
    activeEntry?.source === 'library' && activeEntry.garmentKind
      ? CLOTHING_PRESET_BY_KIND[activeEntry.garmentKind]
      : undefined;
  const activeCustomAsset =
    activeEntry?.source === 'customAsset' && activeEntry.customAssetId
      ? store.customAssets.find((a) => a.id === activeEntry.customAssetId)
      : undefined;

  const activeSpec = activePresetMeta
    ? resolveTailoringSpec(activePresetMeta.kind, activeEntry?.tailoring)
    : activeCustomAsset?.objectRecipe?.garmentConfig ?? activeCustomAsset?.garmentConfig
    ? resolveTailoringSpec(
        (activeCustomAsset.objectRecipe?.garmentConfig ?? activeCustomAsset.garmentConfig)!.kind,
        {
          ...(activeCustomAsset.objectRecipe?.garmentConfig ?? activeCustomAsset.garmentConfig)!,
          ...(activeEntry?.tailoring ?? {}),
        }
      )
    : null;

  const handleOpenSelectedInObjectMaker = async () => {
    if (!activeSlot || !activeEntry) return;
    if (activeEntry.source === 'customAsset' && activeEntry.customAssetId) {
      store.openObjectMaker(activeEntry.customAssetId);
      return;
    }
    if (!activePresetMeta || !activeSpec) {
      store.openObjectMaker();
      return;
    }
    setOpeningTailor(true);
    try {
      const doc: ObjectMakerDoc = {
        version: 1,
        parts: [],
        groups: [],
        garmentConfig: activeSpec,
        attachBodyPart: activePresetMeta.attachBodyPart,
      };
      const { buffer } = await buildAndExportObjectDocToGlb(doc);
      const saved = await store.saveGeneratedAsset({
        name: `Tailored ${activePresetMeta.label}`,
        category: 'prop',
        buffer,
        objectRecipe: doc,
        garmentConfig: activeSpec,
        keepMetricScale: true,
        attachBodyPart: activePresetMeta.attachBodyPart,
      });
      setSlotEntry(
        activeSlot,
        {
          source: 'customAsset',
          customAssetId: saved.id,
          fitScale: activeEntry.fitScale,
          fitSnugness: activeEntry.fitSnugness,
          offsetY: activeEntry.offsetY,
          offsetZ: activeEntry.offsetZ,
        },
        `customize ${activePresetMeta.label} in Object Maker`
      );
      store.openObjectMaker(saved.id);
    } finally {
      setOpeningTailor(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* 1. One-Click Outfit Looks */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-200/70">
            Quick Full Outfits
          </span>
          {equippedSlots.length > 0 && (
            <button
              type="button"
              onClick={() => {
                onChangeWardrobe(undefined, 'clear outfit', true);
                setEditingSlot(null);
              }}
              className="text-[11px] font-bold text-rose-300/85 hover:text-rose-200 inline-flex items-center gap-1"
            >
              <Eraser size={11} />
              <span>Clear All</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {CURATED_OUTFIT_BUNDLES.map((bundle) => (
            <button
              key={bundle.id}
              type="button"
              onClick={() => handleApplyOutfitBundle(bundle.id)}
              className="px-2.5 py-1.5 rounded-xl bg-white/8 hover:bg-white/15 border border-white/10 text-left transition-colors"
            >
              <div className="text-[11px] font-extrabold text-white leading-tight">
                {bundle.label}
              </div>
              <div className="text-[9px] text-emerald-100/60 leading-tight truncate max-w-[175px]">
                {bundle.subtitle}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* 2. Worn Slots Strip + Live Fit / Color Fine-Tuning */}
      {equippedSlots.length > 0 && (
        <div className="space-y-3 pt-2 border-t border-white/10">
          <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-200/70">
            Wearing Now ({equippedSlots.length})
          </div>

          <div className="flex flex-wrap gap-1.5">
            {equippedSlots.map((slot) => {
              const entry = currentWardrobe[slot]!;
              const isSelected = activeSlot === slot;
              const pMeta =
                entry.source === 'library' && entry.garmentKind
                  ? CLOTHING_PRESET_BY_KIND[entry.garmentKind]
                  : undefined;
              const cMeta =
                entry.source === 'customAsset' && entry.customAssetId
                  ? store.customAssets.find((a) => a.id === entry.customAssetId)
                  : undefined;
              const itemName = cMeta?.name ?? pMeta?.label ?? slotShortLabel(slot);
              const swatch =
                entry.tailoring?.primaryColor ??
                cMeta?.garmentConfig?.primaryColor ??
                cMeta?.objectRecipe?.garmentConfig?.primaryColor ??
                pMeta?.defaults.primaryColor ??
                '#94A3B8';

              return (
                <div
                  key={slot}
                  className={`inline-flex items-center gap-1.5 pl-2 pr-1 py-1 rounded-xl border text-[11px] font-bold transition-colors ${
                    isSelected
                      ? 'bg-[#F3C454]/20 border-[#F3C454] text-white'
                      : 'bg-white/8 border-white/12 text-emerald-100/90 hover:bg-white/14'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setEditingSlot(slot)}
                    className="inline-flex items-center gap-1.5 text-left"
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0 border border-white/25"
                      style={{ backgroundColor: swatch }}
                    />
                    <span className="truncate max-w-[98px]">{itemName}</span>
                  </button>
                  <button
                    type="button"
                    title={`Take off ${itemName}`}
                    onClick={() => setSlotEntry(slot, undefined, `take off ${itemName}`)}
                    className="p-0.5 rounded-md hover:bg-white/15 text-white/60 hover:text-white"
                  >
                    <X size={11} />
                  </button>
                </div>
              );
            })}
          </div>

          {activeSlot && activeEntry && (
            <div className="pt-2 space-y-3 border-t border-white/8">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-white min-w-0">
                  <SlidersHorizontal size={12} className="text-[#F3C454] shrink-0" />
                  <span className="truncate">
                    Fit &amp; Color · {GARMENT_SLOT_LABELS[activeSlot]}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={openingTailor}
                  onClick={() => void handleOpenSelectedInObjectMaker()}
                  className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/30 text-[10px] font-extrabold text-emerald-100 inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-50 transition-colors"
                >
                  <Scissors size={11} />
                  <span>{openingTailor ? 'Opening…' : 'Tailor in Object Maker'}</span>
                </button>
              </div>

              {activeSpec && (
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ['Main Color', 'primaryColor'],
                      ['Accent', 'secondaryColor'],
                      ['Trim', 'trimColor'],
                    ] as const
                  ).map(([lbl, key]) => (
                    <label key={key} className="flex flex-col gap-1 text-[10px] font-bold text-emerald-100/80">
                      <span>{lbl}</span>
                      <input
                        type="color"
                        value={activeSpec[key]}
                        onChange={(e) =>
                          setSlotEntry(
                            activeSlot,
                            {
                              ...activeEntry,
                              tailoring: {
                                ...(activeEntry.tailoring ?? {}),
                                [key]: e.target.value,
                              },
                            },
                            `recolor ${lbl.toLowerCase()}`,
                            false
                          )
                        }
                        className="w-full h-7 rounded-lg border border-white/15 bg-black/20 cursor-pointer p-0.5"
                      />
                    </label>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                <label className="space-y-0.5 text-[10px] font-bold text-emerald-100/80">
                  <div className="flex justify-between">
                    <span>Auto-Fit Size</span>
                    <span className="text-[#F3C454]">{(activeEntry.fitScale ?? 1).toFixed(2)}×</span>
                  </div>
                  <input
                    type="range"
                    min={0.75}
                    max={1.35}
                    step={0.02}
                    value={activeEntry.fitScale ?? 1}
                    onChange={(e) =>
                      setSlotEntry(
                        activeSlot,
                        { ...activeEntry, fitScale: Number(e.target.value) },
                        'adjust garment scale',
                        false
                      )
                    }
                    className="w-full accent-[#F3C454]"
                  />
                </label>

                <label className="space-y-0.5 text-[10px] font-bold text-emerald-100/80">
                  <div className="flex justify-between">
                    <span>Snugness</span>
                    <span className="text-emerald-200">
                      {(activeEntry.fitSnugness ?? 0) > 0.05
                        ? 'Tighter'
                        : (activeEntry.fitSnugness ?? 0) < -0.05
                        ? 'Looser'
                        : 'Matched'}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-0.4}
                    max={0.4}
                    step={0.02}
                    value={activeEntry.fitSnugness ?? 0}
                    onChange={(e) =>
                      setSlotEntry(
                        activeSlot,
                        { ...activeEntry, fitSnugness: Number(e.target.value) },
                        'adjust garment snugness',
                        false
                      )
                    }
                    className="w-full accent-[#34D399]"
                  />
                </label>

                <label className="space-y-0.5 text-[10px] font-bold text-emerald-100/80">
                  <div className="flex justify-between">
                    <span>Height Offset</span>
                    <span>{(activeEntry.offsetY ?? 0).toFixed(2)}m</span>
                  </div>
                  <input
                    type="range"
                    min={-0.18}
                    max={0.18}
                    step={0.01}
                    value={activeEntry.offsetY ?? 0}
                    onChange={(e) =>
                      setSlotEntry(
                        activeSlot,
                        { ...activeEntry, offsetY: Number(e.target.value) },
                        'adjust garment height',
                        false
                      )
                    }
                    className="w-full accent-[#F3C454]"
                  />
                </label>

                <label className="space-y-0.5 text-[10px] font-bold text-emerald-100/80">
                  <div className="flex justify-between">
                    <span>Front / Back</span>
                    <span>{(activeEntry.offsetZ ?? 0).toFixed(2)}m</span>
                  </div>
                  <input
                    type="range"
                    min={-0.12}
                    max={0.12}
                    step={0.01}
                    value={activeEntry.offsetZ ?? 0}
                    onChange={(e) =>
                      setSlotEntry(
                        activeSlot,
                        { ...activeEntry, offsetZ: Number(e.target.value) },
                        'adjust garment depth',
                        false
                      )
                    }
                    className="w-full accent-[#F3C454]"
                  />
                </label>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3. Browse Full Clothing Library + Saved Object Maker Garments */}
      <div className="space-y-2.5 pt-2 border-t border-white/10">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-200/70">
            Wardrobe Shelf
          </span>
          <button
            type="button"
            onClick={() => store.openObjectMaker()}
            className="text-[11px] font-bold text-[#F3C454] hover:underline inline-flex items-center gap-1"
          >
            <Sparkles size={11} />
            <span>Open Object Maker</span>
          </button>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            onClick={() => setShelfTab('all')}
            className={`px-2 py-1 rounded-lg text-[10px] font-extrabold transition-colors ${
              shelfTab === 'all'
                ? 'bg-[#F3C454] text-[#0E2417]'
                : 'bg-white/8 text-emerald-100/80 hover:bg-white/14'
            }`}
          >
            All ({CLOTHING_LIBRARY_CATALOG.length})
          </button>
          {CLOTHING_BROWSE_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setShelfTab(cat.id)}
              className={`px-2 py-1 rounded-lg text-[10px] font-extrabold transition-colors ${
                shelfTab === cat.id
                  ? 'bg-[#F3C454] text-[#0E2417]'
                  : 'bg-white/8 text-emerald-100/80 hover:bg-white/14'
              }`}
            >
              {cat.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setShelfTab('custom')}
            className={`px-2 py-1 rounded-lg text-[10px] font-extrabold transition-colors ${
              shelfTab === 'custom'
                ? 'bg-[#34D399] text-[#0E2417]'
                : 'bg-white/8 text-emerald-100/80 hover:bg-white/14'
            }`}
          >
            Object Maker ({customGarmentAssets.length})
          </button>
        </div>

        {/* Custom Saved Object Maker Outfits */}
        {(shelfTab === 'custom' || (shelfTab === 'all' && customGarmentAssets.length > 0)) && (
          <div className="space-y-1.5">
            {customGarmentAssets.length === 0 ? (
              <div className="py-3 text-center text-[11px] text-emerald-100/65">
                Custom outfits saved in Object Maker appear here ready to auto-fit any character.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-1.5">
                {customGarmentAssets.map((asset) => {
                  const slot = inferSlotFromCustomAsset(asset);
                  const worn =
                    currentWardrobe[slot]?.source === 'customAsset' &&
                    currentWardrobe[slot]?.customAssetId === asset.id;
                  return (
                    <button
                      key={asset.id}
                      type="button"
                      onClick={() => handleEquipCustomAsset(asset)}
                      className={`w-full flex items-center gap-2.5 p-2 rounded-xl border text-left transition-colors ${
                        worn
                          ? 'bg-emerald-500/20 border-emerald-400/60 text-white'
                          : 'bg-white/6 hover:bg-white/12 border-white/10 text-emerald-50'
                      }`}
                    >
                      <AssetThumbnail customAsset={asset} size={34} rounded="rounded-lg" />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-extrabold truncate">{asset.name}</div>
                        <div className="text-[10px] text-emerald-100/65">
                          Custom · {GARMENT_SLOT_LABELS[slot]}
                        </div>
                      </div>
                      {worn && <Check size={14} className="text-emerald-300 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Built-in Organic Garments Grid */}
        {filteredPresets.length > 0 && (
          <div className="grid grid-cols-2 gap-1.5">
            {filteredPresets.map((preset) => {
              const worn =
                currentWardrobe[preset.slot]?.source === 'library' &&
                currentWardrobe[preset.slot]?.garmentKind === preset.kind;
              return (
                <button
                  key={preset.kind}
                  type="button"
                  onClick={() => handleEquipLibrary(preset)}
                  className={`flex items-center gap-2 p-2 rounded-xl border text-left transition-colors ${
                    worn
                      ? 'bg-[#F3C454]/18 border-[#F3C454] text-white'
                      : 'bg-white/6 hover:bg-white/12 border-white/10 text-emerald-50'
                  }`}
                >
                  <div
                    className="w-6 h-6 rounded-lg shrink-0 flex items-center justify-center border border-white/20"
                    style={{ backgroundColor: preset.defaults.primaryColor }}
                  >
                    {worn ? (
                      <Check size={12} className="text-white drop-shadow" />
                    ) : (
                      <Shirt size={12} className="text-white/90 drop-shadow" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-extrabold truncate leading-tight">
                      {preset.label}
                    </div>
                    <div className="text-[9px] text-emerald-100/60 truncate">
                      {slotShortLabel(preset.slot)}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import { RotateCcw, Shirt, Sparkles } from 'lucide-react';
import type {
  GarmentKind,
  GarmentMaterialKind,
  GarmentTailoringSpec,
} from '../../types/clothing';
import {
  CLOTHING_BROWSE_CATEGORIES,
  CLOTHING_LIBRARY_CATALOG,
  CLOTHING_PRESET_BY_KIND,
  GARMENT_MATERIAL_FINISHES,
  GARMENT_SLOT_LABELS,
  type ClothingBrowseCategory,
  type ClothingPresetMeta,
} from '../../three/clothing/clothingCatalog';

interface SliderControlRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  leftHint?: string;
  rightHint?: string;
  onChange: (next: number) => void;
}

const SliderControlRow: React.FC<SliderControlRowProps> = ({
  label,
  value,
  min,
  max,
  step = 0.02,
  leftHint,
  rightHint,
  onChange,
}) => (
  <label className="block space-y-1">
    <div className="flex items-center justify-between text-[11px]">
      <span className="font-bold text-slate-800 dark:text-[#E2EAE4]">{label}</span>
      <span className="font-mono text-[10px] text-slate-500 dark:text-[#9CB0A3]">
        {Math.round(((value - min) / Math.max(0.001, max - min)) * 100)}%
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full accent-[#20B46A] cursor-pointer"
    />
    {(leftHint || rightHint) && (
      <div className="flex items-center justify-between text-[9px] font-semibold text-slate-500 dark:text-[#84998B]">
        <span>{leftHint ?? ''}</span>
        <span>{rightHint ?? ''}</span>
      </div>
    )}
  </label>
);

export interface ObjectMakerClothingLibraryPickerProps {
  activeKind?: GarmentKind | null;
  onSelectPreset: (preset: ClothingPresetMeta) => void;
}

export const ObjectMakerClothingLibraryPicker: React.FC<ObjectMakerClothingLibraryPickerProps> = ({
  activeKind,
  onSelectPreset,
}) => {
  const [cat, setCat] = useState<ClothingBrowseCategory>('headwear');
  const filtered = CLOTHING_LIBRARY_CATALOG.filter((item) => item.browseCategory === cat);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1">
        {CLOTHING_BROWSE_CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setCat(c.id)}
            className={`px-2 py-1 rounded-lg text-[10px] font-extrabold transition-colors whitespace-nowrap ${
              cat === c.id
                ? 'bg-[#20B46A] text-white'
                : 'bg-white/80 dark:bg-[#1B202C] text-slate-700 dark:text-[#C8D4CC] hover:bg-white dark:hover:bg-[#232B3A]'
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-1 max-h-56 overflow-y-auto pr-0.5 maker-scroll">
        {filtered.map((preset) => {
          const isActive = activeKind === preset.kind;
          return (
            <button
              key={preset.kind}
              type="button"
              onClick={() => onSelectPreset(preset)}
              className={`flex items-center gap-2 px-2 py-1.5 rounded-xl text-left border transition-colors ${
                isActive
                  ? 'bg-[#20B46A]/20 border-[#20B46A] text-slate-950 dark:text-white'
                  : 'bg-white/85 dark:bg-[#1B202C] border-slate-200/70 dark:border-white/[0.08] hover:border-[#20B46A]/60 text-slate-800 dark:text-[#E2EAE4]'
              }`}
            >
              <span
                className="w-4 h-4 rounded-md shrink-0 border border-black/15"
                style={{ backgroundColor: preset.defaults.primaryColor }}
              />
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-extrabold truncate">{preset.label}</div>
                <div className="text-[9px] text-slate-500 dark:text-[#8E9B92] truncate">
                  {preset.subtitle}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export interface ObjectMakerClothingTailorInspectorProps {
  spec: GarmentTailoringSpec;
  onChangeSpec: (updater: (prev: GarmentTailoringSpec) => GarmentTailoringSpec, recordHistory?: boolean) => void;
  onSelectNewGarment: (preset: ClothingPresetMeta) => void;
}

export const ObjectMakerClothingTailorInspector: React.FC<ObjectMakerClothingTailorInspectorProps> = ({
  spec,
  onChangeSpec,
  onSelectNewGarment,
}) => {
  const [showPicker, setShowPicker] = useState(false);
  const presetMeta = CLOTHING_PRESET_BY_KIND[spec.kind];
  const caps = presetMeta?.controls ?? {};

  const patch = (partial: Partial<GarmentTailoringSpec>, record = false) => {
    onChangeSpec((prev) => ({ ...prev, ...partial }), record);
  };

  return (
    <div className="space-y-3.5">
      {/* Header Summary + Swap Garment */}
      <div className="rounded-xl bg-white/80 dark:bg-[#101C14] border border-[#365B43]/30 dark:border-white/[0.1] p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-[#20B46A]/15 text-[#20B46A] flex items-center justify-center shrink-0">
              <Shirt size={14} />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-extrabold truncate text-slate-900 dark:text-[#EFE9DB]">
                {presetMeta?.label ?? spec.kind}
              </div>
              <div className="text-[10px] font-semibold text-slate-500 dark:text-[#9CB0A3]">
                {GARMENT_SLOT_LABELS[spec.slot]} · Tailored Organic 3D
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setShowPicker((v) => !v)}
              className="px-2 py-1 rounded-lg bg-[#20B46A]/15 hover:bg-[#20B46A] text-[#17874E] dark:text-[#6EE7B7] hover:text-white text-[10px] font-extrabold transition-colors"
            >
              {showPicker ? 'Hide List' : 'Swap Item'}
            </button>
            {presetMeta && (
              <button
                type="button"
                title="Reset tailoring sliders to preset defaults"
                onClick={() => onChangeSpec(() => ({ ...presetMeta.defaults }), true)}
                className="p-1.5 rounded-lg bg-slate-100 dark:bg-[#1B2A20] hover:bg-amber-500 hover:text-white text-slate-600 dark:text-[#9CB0A3] transition-colors"
              >
                <RotateCcw size={11} />
              </button>
            )}
          </div>
        </div>

        {showPicker && (
          <div className="pt-2 border-t border-slate-200/70 dark:border-white/[0.08]">
            <ObjectMakerClothingLibraryPicker
              activeKind={spec.kind}
              onSelectPreset={(preset) => {
                onSelectNewGarment(preset);
                setShowPicker(false);
              }}
            />
          </div>
        )}
      </div>

      {/* Fabric Finish & Colors */}
      <div className="space-y-2 rounded-xl bg-white/70 dark:bg-[#101C14]/70 border border-slate-200/70 dark:border-white/[0.08] p-2.5">
        <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-[#9CB0A3] flex items-center gap-1">
          <Sparkles size={11} className="text-[#D99B26]" />
          <span>Fabric &amp; Colors</span>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {(
            [
              ['Primary', 'primaryColor'],
              ['Secondary', 'secondaryColor'],
              ['Trim', 'trimColor'],
            ] as const
          ).map(([lbl, key]) => (
            <label key={key} className="flex flex-col gap-1 text-[10px] font-bold text-slate-600 dark:text-[#B5C6BA]">
              <span>{lbl}</span>
              <input
                type="color"
                value={spec[key]}
                onChange={(e) => patch({ [key]: e.target.value }, true)}
                className="w-full h-7 rounded-lg border border-black/15 cursor-pointer bg-transparent p-0.5"
              />
            </label>
          ))}
        </div>

        <label className="block space-y-1">
          <span className="text-[10px] font-bold text-slate-600 dark:text-[#B5C6BA]">Material Finish</span>
          <select
            value={spec.materialKind}
            onChange={(e) => patch({ materialKind: e.target.value as GarmentMaterialKind }, true)}
            className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#18271D] border border-slate-200 dark:border-white/[0.1] text-xs font-bold text-slate-900 dark:text-[#EFE9DB]"
          >
            {(Object.keys(GARMENT_MATERIAL_FINISHES) as GarmentMaterialKind[]).map((mk) => (
              <option key={mk} value={mk}>
                {GARMENT_MATERIAL_FINISHES[mk].label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Tailoring Fit, Sleeves, Hem, Neckline & Details */}
      <div className="space-y-3 rounded-xl bg-white/70 dark:bg-[#101C14]/70 border border-slate-200/70 dark:border-white/[0.08] p-2.5">
        <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-[#9CB0A3]">
          Pattern &amp; Cut Tailoring
        </div>

        {caps.sleeves && (
          <div className="space-y-2.5">
            <SliderControlRow
              label="Sleeve Length"
              value={spec.sleeveLength}
              min={0}
              max={1}
              leftHint="Sleeveless"
              rightHint="Full Long"
              onChange={(sleeveLength) => patch({ sleeveLength })}
            />
            {spec.sleeveLength > 0.04 && (
              <SliderControlRow
                label="Sleeve Fit"
                value={spec.sleeveFit}
                min={-0.2}
                max={1}
                leftHint="Snug"
                rightHint="Billowy"
                onChange={(sleeveFit) => patch({ sleeveFit })}
              />
            )}
          </div>
        )}

        {caps.bodyFit && (
          <SliderControlRow
            label="Chest & Waist Fit"
            value={spec.bodyFit}
            min={-0.25}
            max={1}
            leftHint="Fitted / Tight"
            rightHint="Loose / Relaxed"
            onChange={(bodyFit) => patch({ bodyFit })}
          />
        )}

        {caps.hem && (
          <div className="space-y-2.5">
            <SliderControlRow
              label={spec.slot === 'footwear' || spec.slot === 'socks' ? 'Boot / Sock Height' : 'Length / Hem Drop'}
              value={spec.hemLength}
              min={0.25}
              max={1.4}
              leftHint="Short / Cropped"
              rightHint="Long"
              onChange={(hemLength) => patch({ hemLength })}
            />
            {spec.slot !== 'footwear' && spec.slot !== 'socks' && spec.slot !== 'gloves' && (
              <SliderControlRow
                label="Bottom Hem Flare"
                value={spec.hemFlare}
                min={-0.15}
                max={1}
                leftHint="Tapered / Tight"
                rightHint="Wide / Flared"
                onChange={(hemFlare) => patch({ hemFlare })}
              />
            )}
          </div>
        )}

        {caps.neckline && (
          <SliderControlRow
            label="Neck Hole Opening"
            value={spec.neckOpening}
            min={0.05}
            max={1}
            leftHint="Tight Crew"
            rightHint="Wide Scoop"
            onChange={(neckOpening) => patch({ neckOpening })}
          />
        )}

        {caps.collar && (
          <div className="space-y-2">
            <label className="flex items-center justify-between text-xs font-bold text-slate-800 dark:text-[#E2EAE4] cursor-pointer">
              <span>{spec.kind === 'drapedCape' ? 'Shoulder Mantle Collar' : 'Collar'}</span>
              <input
                type="checkbox"
                checked={spec.hasCollar}
                onChange={(e) => patch({ hasCollar: e.target.checked }, true)}
                className="w-4 h-4 accent-[#20B46A] rounded"
              />
            </label>
            {spec.hasCollar && spec.kind !== 'drapedCape' && (
              <SliderControlRow
                label="Collar Height"
                value={spec.collarHeight}
                min={0.15}
                max={1}
                leftHint="Low"
                rightHint="High Stand"
                onChange={(collarHeight) => patch({ collarHeight })}
              />
            )}
          </div>
        )}

        {caps.legs && (
          <div className="space-y-2.5">
            <SliderControlRow
              label="Leg Fit / Baggy"
              value={spec.legFit}
              min={-0.25}
              max={1}
              leftHint="Skinny / Snug"
              rightHint="Baggy / Loose"
              onChange={(legFit) => patch({ legFit })}
            />
            <SliderControlRow
              label="Ankle / Leg Taper"
              value={spec.legTaper}
              min={-0.3}
              max={1}
              leftHint="Wide Cuff"
              rightHint="Tapered Cuff"
              onChange={(legTaper) => patch({ legTaper })}
            />
          </div>
        )}

        {caps.belt && (
          <SliderControlRow
            label="Belt Thickness"
            value={spec.beltThickness}
            min={0.1}
            max={1}
            leftHint="Thin Strap"
            rightHint="Heavy Utility"
            onChange={(beltThickness) => patch({ beltThickness })}
          />
        )}

        {caps.brim && (
          <SliderControlRow
            label="Brim Width"
            value={spec.hatBrimWidth}
            min={0.4}
            max={1.45}
            leftHint="Narrow"
            rightHint="Extra Wide"
            onChange={(hatBrimWidth) => patch({ hatBrimWidth })}
          />
        )}

        {caps.visor && (
          <SliderControlRow
            label={spec.kind === 'knightHelmet' ? 'Visor Lift' : 'Visor Tint'}
            value={spec.visorOpen}
            min={0}
            max={1}
            leftHint={spec.kind === 'knightHelmet' ? 'Closed' : 'Dark Shield'}
            rightHint={spec.kind === 'knightHelmet' ? 'Open' : 'Clear Glass'}
            onChange={(visorOpen) => patch({ visorOpen })}
          />
        )}

        {caps.drapeWave && (
          <SliderControlRow
            label="Organic Cloth Folds"
            value={spec.drapeWave}
            min={0}
            max={1}
            leftHint="Smooth"
            rightHint="Deep Ripples"
            onChange={(drapeWave) => patch({ drapeWave })}
          />
        )}

        {caps.strapWidth && (
          <SliderControlRow
            label="Strap Width"
            value={spec.strapWidth}
            min={0.15}
            max={1}
            leftHint="Delicate"
            rightHint="Thick Strap"
            onChange={(strapWidth) => patch({ strapWidth })}
          />
        )}

        {(caps.buttons || caps.pockets || caps.feather) && (
          <div className="pt-1.5 border-t border-slate-200/70 dark:border-white/[0.08] space-y-2">
            {caps.buttons && (
              <label className="flex items-center justify-between text-xs font-bold text-slate-800 dark:text-[#E2EAE4] cursor-pointer">
                <span>Front Buttons</span>
                <input
                  type="checkbox"
                  checked={spec.hasButtons}
                  onChange={(e) => patch({ hasButtons: e.target.checked }, true)}
                  className="w-4 h-4 accent-[#20B46A] rounded"
                />
              </label>
            )}
            {caps.pockets && (
              <label className="flex items-center justify-between text-xs font-bold text-slate-800 dark:text-[#E2EAE4] cursor-pointer">
                <span>{spec.kind === 'belt' ? 'Belt Pouches' : 'Pockets'}</span>
                <input
                  type="checkbox"
                  checked={spec.hasPockets}
                  onChange={(e) => patch({ hasPockets: e.target.checked }, true)}
                  className="w-4 h-4 accent-[#20B46A] rounded"
                />
              </label>
            )}
            {caps.feather && (
              <label className="flex items-center justify-between text-xs font-bold text-slate-800 dark:text-[#E2EAE4] cursor-pointer">
                <span>Feather Plume</span>
                <input
                  type="checkbox"
                  checked={spec.hasFeather}
                  onChange={(e) => patch({ hasFeather: e.target.checked }, true)}
                  className="w-4 h-4 accent-[#20B46A] rounded"
                />
              </label>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

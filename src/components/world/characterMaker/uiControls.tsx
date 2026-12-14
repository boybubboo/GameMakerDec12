import React from 'react';
import type {
  CharacterBrowRidgeSculptConfig,
  CharacterBrowRidgeSideConfig,
  CharacterDetailMaterialSpec,
  CharacterDetailMaterialsConfig,
  CharacterMakerDoc,
} from '../../../types/maker';
import { resolveCharacterExtras, type ResolvedCharacterExtras } from '../../../three/characterMakerBuilder';
import { DETAIL_FINISH_PRESETS } from '../../../three/characterMaker/materials';
import { COLOR_SWATCHES } from './constants';

export type SliderRowRenderer = (
  label: string,
  value: number,
  min: number,
  max: number,
  step: number,
  onChange: (val: number) => void,
  unit?: string
) => React.ReactNode;

export type ColorRowRenderer = (
  label: string,
  value: string,
  onChange: (hex: string) => void
) => React.ReactNode;

export type DocUpdater = (
  mutator: (prev: CharacterMakerDoc) => CharacterMakerDoc,
  recordHistory?: boolean
) => void;

export interface SideSelectorOptions {
  title: string;
  mirrorSides: boolean;
  onToggleMirror: (checked: boolean) => void;
  editSide: 'both' | 'left' | 'right';
  onChangeSide: (side: 'both' | 'left' | 'right') => void;
  sideEnabled: boolean;
  onToggleEnabled: (enabled: boolean) => void;
}

export function renderSideSelector(opts: SideSelectorOptions) {
  return (
    <div className="space-y-2 pt-2 border-t border-[#365B43]/60">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB0A3]">
          {opts.title}
        </span>
        <label className="flex items-center gap-1.5 text-[10px] font-bold cursor-pointer select-none">
          <input
            type="checkbox"
            checked={opts.mirrorSides}
            onChange={(e) => opts.onToggleMirror(e.target.checked)}
            className="accent-[#2BB673] rounded"
          />
          <span>Mirror Sides</span>
        </label>
      </div>

      <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43]">
        {(
          [
            { id: 'both', label: 'Both Sides' },
            { id: 'left', label: 'Left Side' },
            { id: 'right', label: 'Right Side' },
          ] as const
        ).map((sideOpt) => (
          <button
            key={sideOpt.id}
            type="button"
            onClick={() => opts.onChangeSide(sideOpt.id)}
            className={`py-1 rounded-lg text-[10px] font-black transition-colors ${
              opts.editSide === sideOpt.id
                ? 'bg-[#F3C454] text-[#171C18]'
                : 'text-[#3C5C47] dark:text-[#9CB0A3] hover:text-slate-900 dark:hover:text-[#F7F3E9]'
            }`}
          >
            {sideOpt.label}
          </button>
        ))}
      </div>

      <div className="flex items-center justify-between">
        <span className="text-[10px] font-bold text-[#3C5C47] dark:text-[#CBE0D2]">
          {opts.editSide === 'both'
            ? 'Both Sides Active'
            : opts.editSide === 'left'
              ? 'Left Side Active'
              : 'Right Side Active'}
        </span>
        <label className="flex items-center gap-1.5 text-[10px] font-bold cursor-pointer select-none">
          <input
            type="checkbox"
            checked={opts.sideEnabled}
            onChange={(e) => opts.onToggleEnabled(e.target.checked)}
            className="accent-[#2BB673] rounded"
          />
          <span>Visible</span>
        </label>
      </div>
    </div>
  );
}

export function createSliderRowRenderer(
  startSliderDrag: () => void,
  endSliderDrag: () => void
): SliderRowRenderer {
  return (label, value, min, max, step, onChange, unit = '') => (
    <label className="block space-y-1">
      <div className="flex items-center justify-between text-[11px] font-bold">
        <span className="text-[#3C5C47] dark:text-[#CBE0D2]">{label}</span>
        <span className="tabular-nums text-slate-900 dark:text-[#F7F3E9]">
          {step < 0.01 ? value.toFixed(3) : step < 1 ? value.toFixed(2) : Math.round(value)}
          {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onPointerDown={startSliderDrag}
        onPointerUp={endSliderDrag}
        onPointerCancel={endSliderDrag}
        onBlur={endSliderDrag}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-[#F3C454] cursor-pointer"
      />
    </label>
  );
}

export const renderColorRowControl: ColorRowRenderer = (label, value, onChange) => (
  <div className="space-y-1.5">
    <div className="flex items-center justify-between">
      <span className="text-[11px] font-bold text-[#3C5C47] dark:text-[#CBE0D2]">{label}</span>
      <label className="inline-flex items-center gap-1.5 cursor-pointer">
        <span className="text-[10px] font-mono text-[#3C5C47] dark:text-[#9CB0A3]">{value.toUpperCase()}</span>
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-6 h-6 rounded-lg border-0 bg-transparent cursor-pointer"
        />
      </label>
    </div>
    <div className="flex flex-wrap gap-1">
      {COLOR_SWATCHES.map((hex) => (
        <button
          key={hex}
          type="button"
          onClick={() => onChange(hex)}
          className={`w-4 h-4 rounded-full border transition-transform ${
            value.toLowerCase() === hex.toLowerCase()
              ? 'border-white scale-115 ring-2 ring-[#F3C454]'
              : 'border-black/25 hover:scale-110'
          }`}
          style={{ backgroundColor: hex }}
          title={hex}
        />
      ))}
    </div>
  </div>
);

export type DetailMaterialKey = keyof CharacterDetailMaterialsConfig;

export interface DetailTextureControlsProps {
  doc: CharacterMakerDoc;
  ext: ResolvedCharacterExtras;
  detailKey: DetailMaterialKey;
  title?: string;
  grainLabel?: string;
  updateDoc: DocUpdater;
  renderSliderRow: SliderRowRenderer;
}

export const DetailTextureControls: React.FC<DetailTextureControlsProps> = ({
  doc,
  ext,
  detailKey,
  title = 'Texture & Finish',
  grainLabel = 'Surface Grain',
  updateDoc,
  renderSliderRow,
}) => {
  const current: CharacterDetailMaterialSpec = ext.detailMaterials[detailKey];
  const isCustom = Boolean(doc.detailMaterials?.[detailKey]);
  // Invert roughness so left (0%) = Matte, right (100%) = Mirror Shiny
  const shininessPct = Math.round(((0.98 - current.roughness) / (0.98 - 0.05)) * 100);
  const finishTag =
    current.metalness >= 0.55
      ? 'Metallic'
      : current.roughness >= 0.78
        ? 'Matte'
        : current.roughness >= 0.55
          ? 'Clay'
          : current.roughness >= 0.34
            ? 'Satin'
            : current.roughness >= 0.18
              ? 'Silk'
              : 'Glossy';

  const patchSpec = (patch: Partial<CharacterDetailMaterialSpec>, record = false) =>
    updateDoc((d) => {
      const resolved = resolveCharacterExtras(d).detailMaterials[detailKey];
      return {
        ...d,
        detailMaterials: {
          ...(d.detailMaterials ?? {}),
          [detailKey]: {
            ...resolved,
            ...patch,
          },
        },
      };
    }, record);

  const resetSpec = () =>
    updateDoc((d) => {
      const nextDm = { ...(d.detailMaterials ?? {}) };
      delete nextDm[detailKey];
      return {
        ...d,
        detailMaterials: Object.keys(nextDm).length > 0 ? nextDm : undefined,
      };
    }, true);

  return (
    <div className="space-y-2 pt-2 border-t border-[#365B43]/60">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB0A3]">
          {title} · <span className="text-[#1D8A52] dark:text-[#F3C454]">{finishTag}</span>
        </span>
        {isCustom && (
          <button
            type="button"
            onClick={resetSpec}
            className="px-2 py-0.5 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-[10px] font-bold hover:border-[#F3C454]"
          >
            Reset
          </button>
        )}
      </div>
      <div className="grid grid-cols-3 gap-1">
        {DETAIL_FINISH_PRESETS.map((preset) => {
          const active =
            current.preset === preset.id &&
            Math.abs(current.roughness - preset.roughness) < 0.08 &&
            Math.abs(current.metalness - preset.metalness) < 0.15;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() =>
                patchSpec(
                  {
                    preset: preset.id,
                    roughness: preset.roughness,
                    metalness: preset.metalness,
                    textureGrain: preset.textureGrain,
                  },
                  true
                )
              }
              className={`py-1 px-1.5 rounded-lg text-[10px] font-extrabold border truncate transition-colors ${
                active
                  ? 'bg-[#F3C454] text-[#171C18] border-[#2F503B]'
                  : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-900 dark:text-[#EFE9DB] hover:border-[#F3C454]'
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>
      {renderSliderRow(
        `Matte ↔ Shiny (${shininessPct}%)`,
        Number((1.03 - current.roughness).toFixed(2)),
        0.05,
        0.98,
        0.02,
        (val) =>
          patchSpec({
            preset: undefined,
            roughness: Number(Math.max(0.05, Math.min(0.98, 1.03 - val)).toFixed(2)),
          })
      )}
      {renderSliderRow(
        'Metallic Sheen',
        current.metalness,
        0,
        1.0,
        0.05,
        (val) => patchSpec({ preset: undefined, metalness: val })
      )}
      {renderSliderRow(
        grainLabel,
        current.textureGrain,
        0,
        1.0,
        0.04,
        (val) => patchSpec({ textureGrain: val })
      )}
    </div>
  );
};

export interface BrowRidgeToolSectionProps {
  doc: CharacterMakerDoc;
  ext: ResolvedCharacterExtras;
  browRidgeEditSide: 'both' | 'left' | 'right';
  setBrowRidgeEditSide: React.Dispatch<React.SetStateAction<'both' | 'left' | 'right'>>;
  updateDoc: DocUpdater;
  renderSliderRow: SliderRowRenderer;
  renderColorRow: ColorRowRenderer;
}

export const BrowRidgeToolSection: React.FC<BrowRidgeToolSectionProps> = ({
  doc,
  ext,
  browRidgeEditSide,
  setBrowRidgeEditSide,
  updateDoc,
  renderSliderRow,
  renderColorRow,
}) => {
    const browRidgeCfg = ext.browRidgeSideConfig;
    const activeRidgeSide =
      browRidgeEditSide === 'right' ? browRidgeCfg.right : browRidgeCfg.left;

    const syncBrowRidgeFlatFields = (s: CharacterBrowRidgeSideConfig) => ({
      browRidgeSize: s.size,
      browRidgeDepth: s.depth,
      browRidgePosY: s.posY,
      browRidgeThickness: s.thickness,
      browRidgeEdgeThickness: s.edgeThickness,
      browRidgeWidth: s.width,
      browRidgeSpan: s.span,
      browRidgeBackTaper: s.backTaper,
      browRidgeTipTaper: s.tipTaper,
      browRidgeSharpness: s.sharpness,
      browRidgeTiltDeg: s.tiltDeg,
      browRidgeColor: s.color,
    });

    const patchBrowRidgeConfig = (
      patch: Partial<CharacterBrowRidgeSculptConfig>,
      record = false
    ) =>
      updateDoc(
        (d) => {
          const prev = resolveCharacterExtras(d).browRidgeSideConfig;
          const next: CharacterBrowRidgeSculptConfig = { ...prev, ...patch };
          if (patch.mirrorSides === true) {
            const source = browRidgeEditSide === 'right' ? prev.right : prev.left;
            next.left = { ...source };
            next.right = { ...source };
            return { ...d, ...syncBrowRidgeFlatFields(source), browRidgeSideConfig: next };
          }
          return { ...d, browRidgeSideConfig: next };
        },
        record
      );

    const patchBrowRidgeSide = (
      patch: Partial<CharacterBrowRidgeSideConfig>,
      record = false
    ) =>
      updateDoc(
        (d) => {
          const prev = resolveCharacterExtras(d).browRidgeSideConfig;
          if (browRidgeEditSide === 'both' || d.eyeCount === 1) {
            const nextSide = { ...prev.left, ...patch };
            return {
              ...d,
              ...syncBrowRidgeFlatFields(nextSide),
              browRidgeSideConfig: {
                mirrorSides: true,
                left: nextSide,
                right: { ...nextSide },
              },
            };
          }
          if (browRidgeEditSide === 'left') {
            return {
              ...d,
              browRidgeSideConfig: {
                ...prev,
                mirrorSides: false,
                left: { ...prev.left, ...patch },
              },
            };
          }
          return {
            ...d,
            browRidgeSideConfig: {
              ...prev,
              mirrorSides: false,
              right: { ...prev.right, ...patch },
            },
          };
        },
        record
      );

    const BROW_RIDGE_PRESETS: {
      id: string;
      label: string;
      values: Partial<CharacterBrowRidgeSideConfig>;
    }[] = [
      {
        id: 'geckoHood',
        label: 'Gecko Hood',
        values: {
          size: 1.02,
          depth: 1.25,
          posY: 0.002,
          thickness: 0.95,
          edgeThickness: 1.38,
          width: 1.12,
          span: 1.08,
          backTaper: 1.25,
          tipTaper: 0.85,
          sharpness: 0.52,
          tiltDeg: 2,
        },
      },
      {
        id: 'sleekThin',
        label: 'Sleek Thin',
        values: {
          size: 1.0,
          depth: 1.05,
          posY: 0.0,
          thickness: 0.65,
          edgeThickness: 0.42,
          width: 1.0,
          span: 1.0,
          backTaper: 1.35,
          tipTaper: 1.2,
          sharpness: 0.82,
          tiltDeg: 0,
        },
      },
      {
        id: 'fierceRidge',
        label: 'Fierce Hood',
        values: {
          size: 0.96,
          depth: 1.42,
          posY: -0.003,
          thickness: 1.05,
          edgeThickness: 1.5,
          width: 1.18,
          span: 1.04,
          backTaper: 1.18,
          tipTaper: 0.9,
          sharpness: 0.65,
          tiltDeg: -16,
        },
      },
      {
        id: 'softArch',
        label: 'Soft Arch',
        values: {
          size: 1.1,
          depth: 0.85,
          posY: 0.004,
          thickness: 1.1,
          edgeThickness: 1.15,
          width: 1.04,
          span: 0.94,
          backTaper: 1.45,
          tipTaper: 0.9,
          sharpness: 0.22,
          tiltDeg: 6,
        },
      },
    ];

    return (
      <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs font-extrabold">Sculpted Brow Ridges</div>
            <div className="text-[10px] text-[#3C5C47] dark:text-[#9CB0A3]">
              Contour-hugging overhanging ridge tapering smoothly back into the head
            </div>
          </div>
          <input
            type="checkbox"
            checked={doc.browRidgeEnabled ?? false}
            onChange={(e) =>
              updateDoc((d) => ({ ...d, browRidgeEnabled: e.target.checked }), true)
            }
            className="accent-[#2BB673]"
          />
        </div>
        {doc.browRidgeEnabled && (
          <>
            {doc.eyeCount > 1 &&
              renderSideSelector({
                title: 'Brow Ridge Side Controls',
                mirrorSides: browRidgeCfg.mirrorSides,
                onToggleMirror: (checked) => {
                  if (checked) setBrowRidgeEditSide('both');
                  else if (browRidgeEditSide === 'both') setBrowRidgeEditSide('left');
                  patchBrowRidgeConfig({ mirrorSides: checked }, true);
                },
                editSide: browRidgeEditSide,
                onChangeSide: (side) => {
                  setBrowRidgeEditSide(side);
                  if (side === 'both' && !browRidgeCfg.mirrorSides) {
                    patchBrowRidgeConfig({ mirrorSides: true }, true);
                  }
                },
                sideEnabled: activeRidgeSide.enabled,
                onToggleEnabled: (enabled) => patchBrowRidgeSide({ enabled }, true),
              })}

            {doc.eyeCount > 2 && (
              <label className="flex items-center justify-between text-[11px] font-bold px-2 py-1.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] cursor-pointer select-none">
                <span>Apply to All {doc.eyeCount} Eyes</span>
                <input
                  type="checkbox"
                  checked={doc.browRidgeApplyAllEyes ?? true}
                  onChange={(e) =>
                    updateDoc((d) => ({ ...d, browRidgeApplyAllEyes: e.target.checked }), true)
                  }
                  className="accent-[#2BB673]"
                />
              </label>
            )}

            <div className="grid grid-cols-2 gap-1">
              {BROW_RIDGE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => patchBrowRidgeSide(preset.values, true)}
                  className="py-1 px-2 rounded-xl text-[10px] font-bold bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-slate-900 dark:text-[#EFE9DB] hover:border-[#F3C454] transition-colors"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {renderSliderRow(
              'Brow Ridge Width (Narrow ↔ Wide Past Eye)',
              activeRidgeSide.width,
              0.6,
              1.85,
              0.02,
              (val) => patchBrowRidgeSide({ width: val }),
              '×'
            )}
            {renderSliderRow(
              'Hood End Thickness (Thin Lip ↔ Thick Rounded)',
              activeRidgeSide.edgeThickness,
              0.15,
              2.4,
              0.05,
              (val) => patchBrowRidgeSide({ edgeThickness: val }),
              '×'
            )}
            {renderSliderRow(
              'Eye Contour Hug (Tight ↔ High Arch)',
              activeRidgeSide.size,
              0.65,
              1.65,
              0.02,
              (val) => patchBrowRidgeSide({ size: val }),
              '×'
            )}
            {renderSliderRow(
              'Outward Overhang (Flush ↔ Hooded)',
              activeRidgeSide.depth,
              0.1,
              2.4,
              0.05,
              (val) => patchBrowRidgeSide({ depth: val }),
              '×'
            )}
            {renderSliderRow(
              'Ridge Arch Bulk (Flat ↔ Full)',
              activeRidgeSide.thickness,
              0.25,
              2.2,
              0.05,
              (val) => patchBrowRidgeSide({ thickness: val }),
              '×'
            )}
            {renderSliderRow(
              'Crest Curve (Rounded ↔ Crisp)',
              activeRidgeSide.sharpness,
              0.0,
              1.0,
              0.05,
              (val) => patchBrowRidgeSide({ sharpness: val }),
              '×'
            )}
            {renderSliderRow(
              'Back-to-Head Taper (Short ↔ Smooth)',
              activeRidgeSide.backTaper,
              0.3,
              2.2,
              0.05,
              (val) => patchBrowRidgeSide({ backTaper: val }),
              '×'
            )}
            {renderSliderRow(
              'Arc Wrap Span (Top Cap ↔ Full Orbit)',
              activeRidgeSide.span,
              0.4,
              1.65,
              0.05,
              (val) => patchBrowRidgeSide({ span: val }),
              '×'
            )}
            {renderSliderRow(
              'Corner End Taper (Blunt ↔ Fine Point)',
              activeRidgeSide.tipTaper,
              0.2,
              1.8,
              0.05,
              (val) => patchBrowRidgeSide({ tipTaper: val }),
              '×'
            )}
            {renderSliderRow(
              'Brow Tilt (Fierce ↔ Gentle)',
              activeRidgeSide.tiltDeg,
              -35,
              35,
              1,
              (val) => patchBrowRidgeSide({ tiltDeg: val }),
              '°'
            )}
            {renderSliderRow(
              'Vertical Position (Down ↔ Up)',
              activeRidgeSide.posY,
              -0.04,
              0.05,
              0.002,
              (val) => patchBrowRidgeSide({ posY: val }),
              'm'
            )}
            <div className="space-y-1">
              <div className="flex items-center justify-end">
                {activeRidgeSide.color.toLowerCase() !== doc.head.color.toLowerCase() && (
                  <button
                    type="button"
                    onClick={() => patchBrowRidgeSide({ color: doc.head.color }, true)}
                    className="px-2 py-0.5 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-[10px] font-bold text-[#1D8A52] dark:text-[#F3C454] hover:border-[#F3C454]"
                  >
                    Match Head Color
                  </button>
                )}
              </div>
              {renderColorRow('Ridge Color', activeRidgeSide.color, (hex) =>
                patchBrowRidgeSide({ color: hex })
              )}
            </div>
          </>
        )}
      </div>
    );
};

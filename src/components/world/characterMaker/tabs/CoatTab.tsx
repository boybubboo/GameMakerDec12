import type { CharacterFurDensityStamp, CharacterMuzzleConfig } from '../../../../types/maker';
import type { FurDensityBrushSettings } from '../../../../three/rendering/furDensityPainter';
import React from 'react';
import {
  Layers,
  Paintbrush,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  createDefaultAddonConfig,
  createDefaultSpikesConfig,
  createDefaultSurfaceCoat,
  createFurArchetypePreset,
  createHairPresetConfig,
  resolveCharacterExtras,
} from '../../../../three/characterMakerBuilder';
import {
  BEARD_STYLE_OPTIONS,
  createBeardPresetConfig,
  createDefaultFacialHairConfig,
  createMustachePresetConfig,
  createSideburnsPresetConfig,
  FACIAL_HAIR_COMBO_PRESETS,
  MUSTACHE_STYLE_OPTIONS,
  SIDEBURNS_STYLE_OPTIONS,
  STUBBLE_STYLE_OPTIONS,
} from '../../../../three/characters/facialHairBuilder';
import {
  deleteCustomHairPreset,
  saveCustomHairPreset,
} from '../../../../utils/vaults/customHairPresets';
import type {
  CharacterAddonConfig,
  CharacterBeardConfig,
  CharacterBeardStyle,
  CharacterFacialHairConfig,
  CharacterHairDetailStyle,
  CharacterHairLayoutMode,
  CharacterHairSculptConfig,
  CharacterHairSideConfig,
  CharacterHairStyle,
  CharacterMakerDoc,
  CharacterMustacheConfig,
  CharacterMustacheSideConfig,
  CharacterMustacheStyle,
  CharacterSideburnsConfig,
  CharacterSideburnsStyle,
  CharacterSpikesConfig,
  CharacterStubbleConfig,
  CharacterSurfaceCoatConfig,
} from '../../../../types/maker';
import type { ResolvedCharacterExtras } from '../../../../three/characterMakerBuilder';
import type { CustomHairPresetEntry } from '../../../../utils/vaults/customHairPresets';
import { HAIR_OPTIONS, SURFACE_COAT_OPTIONS, FUR_ARCHETYPE_OPTIONS, SPIKES_STYLE_OPTIONS, SPIKES_ZONE_OPTIONS, EYEWEAR_OPTIONS, HEADGEAR_OPTIONS, BODYGEAR_OPTIONS } from '../constants';
import {
  DetailTextureControls,
  type ColorRowRenderer,
  type DocUpdater,
  type SliderRowRenderer,
} from '../uiControls';

export interface CoatTabProps {
  doc: CharacterMakerDoc;
  ext: ResolvedCharacterExtras;
  updateDoc: DocUpdater;
  applyMuzzleUpdate: (
    updater: (prev: CharacterMuzzleConfig) => CharacterMuzzleConfig,
    recordHistory?: boolean
  ) => void;
  renderSliderRow: SliderRowRenderer;
  renderColorRow: ColorRowRenderer;
  flashToast: (msg: string) => void;
  customHairPresets: CustomHairPresetEntry[];
  customHairName: string;
  setCustomHairName: React.Dispatch<React.SetStateAction<string>>;
  saveHairOpen: boolean;
  setSaveHairOpen: React.Dispatch<React.SetStateAction<boolean>>;
  hairEditSide: 'both' | 'left' | 'right';
  setHairEditSide: React.Dispatch<React.SetStateAction<'both' | 'left' | 'right'>>;
  facialHairSubTab: 'mustache' | 'beard' | 'sideburns' | 'stubble';
  setFacialHairSubTab: React.Dispatch<React.SetStateAction<'mustache' | 'beard' | 'sideburns' | 'stubble'>>;
  mustacheEditSide: 'both' | 'left' | 'right';
  setMustacheEditSide: React.Dispatch<React.SetStateAction<'both' | 'left' | 'right'>>;
  densityPaintActive: boolean;
  setDensityPaintActive: React.Dispatch<React.SetStateAction<boolean>>;
  densityPaintTool: 'paint' | 'orbit';
  setDensityPaintTool: React.Dispatch<React.SetStateAction<'paint' | 'orbit'>>;
  densityHeatmapVisible: boolean;
  setDensityHeatmapVisible: React.Dispatch<React.SetStateAction<boolean>>;
  densityBrush: FurDensityBrushSettings;
  setDensityBrush: React.Dispatch<React.SetStateAction<FurDensityBrushSettings>>;
  densityRedoStack: CharacterFurDensityStamp[];
  setDensityRedoStack: React.Dispatch<React.SetStateAction<CharacterFurDensityStamp[]>>;
}

export const CoatTab: React.FC<CoatTabProps> = ({
  doc,
  ext,
  updateDoc,
  applyMuzzleUpdate,
  renderSliderRow,
  renderColorRow,
  flashToast,
  customHairPresets,
  customHairName,
  setCustomHairName,
  saveHairOpen,
  setSaveHairOpen,
  hairEditSide,
  setHairEditSide,
  facialHairSubTab,
  setFacialHairSubTab,
  mustacheEditSide,
  setMustacheEditSide,
  densityPaintActive,
  setDensityPaintActive,
  densityPaintTool,
  setDensityPaintTool,
  densityHeatmapVisible,
  setDensityHeatmapVisible,
  densityBrush,
  setDensityBrush,
  densityRedoStack,
  setDensityRedoStack,
}) => {
                const sc: CharacterSurfaceCoatConfig = ext.surfaceCoat ?? createDefaultSurfaceCoat();
                const sp: CharacterSpikesConfig = ext.spikes ?? createDefaultSpikesConfig();
                const ad: CharacterAddonConfig = ext.addons ?? createDefaultAddonConfig();
                const patchCoat = (patch: Partial<CharacterSurfaceCoatConfig>, record = false) =>
                  updateDoc(
                    (d) => ({
                      ...d,
                      surfaceCoat: { ...(d.surfaceCoat ?? createDefaultSurfaceCoat()), ...patch },
                    }),
                    record
                  );
                const patchSpikes = (patch: Partial<CharacterSpikesConfig>, record = false) =>
                  updateDoc(
                    (d) => ({
                      ...d,
                      spikes: { ...(d.spikes ?? createDefaultSpikesConfig()), ...patch },
                    }),
                    record
                  );
                const patchAddons = (patch: Partial<CharacterAddonConfig>, record = false) =>
                  updateDoc(
                    (d) => ({
                      ...d,
                      addons: { ...(d.addons ?? createDefaultAddonConfig()), ...patch },
                    }),
                    record
                  );
                const hairCfg: CharacterHairSculptConfig = ext.hairConfig;
                const matchedCustomHair = doc.customHairPresetId
                  ? customHairPresets.find((p) => p.id === doc.customHairPresetId)
                  : undefined;
                const hairSelectValue =
                  doc.hairStyle === 'none'
                    ? 'none'
                    : matchedCustomHair
                      ? `custom:${matchedCustomHair.id}`
                      : doc.hairStyle;

                const patchHairConfig = (patch: Partial<CharacterHairSculptConfig>, record = false) =>
                  updateDoc(
                    (d) => {
                      const prev = resolveCharacterExtras(d).hairConfig;
                      const next: CharacterHairSculptConfig = { ...prev, ...patch };
                      if (patch.mirrorSides === true) {
                        const source = hairEditSide === 'right' ? prev.right : prev.left;
                        next.left = { ...source };
                        next.right = { ...source };
                      }
                      return { ...d, hairConfig: next };
                    },
                    record
                  );

                const patchHairSide = (patch: Partial<CharacterHairSideConfig>, record = false) =>
                  updateDoc(
                    (d) => {
                      const prev = resolveCharacterExtras(d).hairConfig;
                      if (hairEditSide === 'both') {
                        return {
                          ...d,
                          hairConfig: {
                            ...prev,
                            mirrorSides: true,
                            left: { ...prev.left, ...patch },
                            right: { ...prev.right, ...patch },
                          },
                        };
                      }
                      if (hairEditSide === 'left') {
                        return {
                          ...d,
                          hairConfig: {
                            ...prev,
                            mirrorSides: false,
                            left: { ...prev.left, ...patch },
                          },
                        };
                      }
                      return {
                        ...d,
                        hairConfig: {
                          ...prev,
                          mirrorSides: false,
                          right: { ...prev.right, ...patch },
                        },
                      };
                    },
                    record
                  );

                const activeSideCfg = hairEditSide === 'right' ? hairCfg.right : hairCfg.left;
                const fh: CharacterFacialHairConfig = ext.facialHair;
                const patchFacialHair = (
                  updater: (prev: CharacterFacialHairConfig, d: CharacterMakerDoc) => CharacterFacialHairConfig,
                  record = false
                ) =>
                  updateDoc((d) => {
                    const prev = resolveCharacterExtras(d).facialHair;
                    return { ...d, facialHair: updater(prev, d) };
                  }, record);
                const patchMustache = (
                  patch: Partial<CharacterMustacheConfig>,
                  record = false
                ) =>
                  patchFacialHair((prev) => {
                    const next: CharacterMustacheConfig = { ...prev.mustache, ...patch };
                    if (patch.mirrorSides === true) {
                      const src = mustacheEditSide === 'right' ? prev.mustache.right : prev.mustache.left;
                      next.left = { ...src };
                      next.right = { ...src };
                    }
                    return { ...prev, mustache: next };
                  }, record);
                const patchMustacheSide = (
                  patch: Partial<CharacterMustacheSideConfig>,
                  record = false
                ) =>
                  patchFacialHair((prev) => {
                    if (mustacheEditSide === 'both') {
                      return {
                        ...prev,
                        mustache: {
                          ...prev.mustache,
                          mirrorSides: true,
                          left: { ...prev.mustache.left, ...patch },
                          right: { ...prev.mustache.right, ...patch },
                        },
                      };
                    }
                    if (mustacheEditSide === 'left') {
                      return {
                        ...prev,
                        mustache: {
                          ...prev.mustache,
                          mirrorSides: false,
                          left: { ...prev.mustache.left, ...patch },
                        },
                      };
                    }
                    return {
                      ...prev,
                      mustache: {
                        ...prev.mustache,
                        mirrorSides: false,
                        right: { ...prev.mustache.right, ...patch },
                      },
                    };
                  }, record);
                const patchBeard = (patch: Partial<CharacterBeardConfig>, record = false) =>
                  patchFacialHair((prev) => ({ ...prev, beard: { ...prev.beard, ...patch } }), record);
                const patchSideburns = (
                  patch: Partial<CharacterSideburnsConfig>,
                  record = false
                ) =>
                  patchFacialHair(
                    (prev) => ({ ...prev, sideburns: { ...prev.sideburns, ...patch } }),
                    record
                  );
                const patchStubble = (patch: Partial<CharacterStubbleConfig>, record = false) =>
                  patchFacialHair(
                    (prev) => ({ ...prev, stubble: { ...prev.stubble, ...patch } }),
                    record
                  );
                const activeMustacheSide =
                  mustacheEditSide === 'right' ? fh.mustache.right : fh.mustache.left;
                const maleHair = HAIR_OPTIONS.filter((h) => h.group === 'male');
                const femaleHair = HAIR_OPTIONS.filter((h) => h.group === 'female');
                const creatureHair = HAIR_OPTIONS.filter((h) => h.group === 'creature');
                const isSideBasedLayout =
                  hairCfg.layout === 'partedSides' ||
                  hairCfg.layout === 'afroSides' ||
                  hairCfg.layout === 'spikySides';

                return (
                  <>
                    {/* 1. Sculpted Dual-Side Hair Studio */}
                    <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-extrabold">Hair Studio (Dual-Side Sculpt)</div>
                          <div className="text-[10px] text-[#3C5C47] dark:text-[#9CB0A3]">
                            Left &amp; right parted locks/puffs — zero bowl cap
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const suggested =
                              matchedCustomHair?.name ||
                              HAIR_OPTIONS.find((h) => h.id === doc.hairStyle)?.label ||
                              'My Hair';
                            setCustomHairName(suggested);
                            setSaveHairOpen((v) => !v);
                          }}
                          disabled={doc.hairStyle === 'none'}
                          className="px-2 py-1 rounded-lg text-[10px] font-extrabold bg-[#F3C454] hover:bg-[#F7D174] border border-[#2F503B] text-[#171C18] disabled:opacity-40 flex items-center gap-1"
                        >
                          <Plus size={11} />
                          <span>Save Preset</span>
                        </button>
                      </div>

                      {/* Hair Preset Dropdown + Custom Update/Delete */}
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-1.5">
                          <select
                            aria-label="Hair preset"
                            value={hairSelectValue}
                            onChange={(e) => {
                              const val = e.target.value;
                              if (val === 'none') {
                                updateDoc(
                                  (d) => ({ ...d, hairStyle: 'none', customHairPresetId: undefined }),
                                  true
                                );
                                return;
                              }
                              if (val.startsWith('custom:')) {
                                const id = val.slice('custom:'.length);
                                const found = customHairPresets.find((p) => p.id === id);
                                if (found) {
                                  const clonedCfg = JSON.parse(
                                    JSON.stringify(found.hairConfig)
                                  ) as CharacterHairSculptConfig;
                                  setHairEditSide(clonedCfg.mirrorSides ? 'both' : 'left');
                                  updateDoc(
                                    (d) => ({
                                      ...d,
                                      hairStyle: found.baseStyle,
                                      customHairPresetId: found.id,
                                      hairColor: found.hairColor,
                                      hairAccentColor: found.hairAccentColor,
                                      hairScale: found.hairScale,
                                      hairOffsetX: found.hairOffsetX,
                                      hairOffsetY: found.hairOffsetY,
                                      hairOffsetZ: found.hairOffsetZ,
                                      hairRotX: found.hairRotX,
                                      hairRotY: found.hairRotY,
                                      hairRotZ: found.hairRotZ,
                                      hairConfig: clonedCfg,
                                    }),
                                    true
                                  );
                                }
                                return;
                              }
                              const styleId = val as CharacterHairStyle;
                              const nextCfg = createHairPresetConfig(styleId);
                              setHairEditSide(nextCfg.mirrorSides ? 'both' : 'left');
                              updateDoc(
                                (d) => ({
                                  ...d,
                                  hairStyle: styleId,
                                  customHairPresetId: undefined,
                                  hairConfig: nextCfg,
                                }),
                                true
                              );
                            }}
                            className="flex-1 min-w-0 px-2.5 py-2 rounded-xl text-xs font-bold bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] text-slate-900 dark:text-[#EFE9DB] focus:outline-none focus:border-[#F3C454]"
                          >
                            <option value="none">None (No Hair)</option>
                            {customHairPresets.length > 0 && (
                              <optgroup label="Custom Saved Presets">
                                {customHairPresets.map((cp) => (
                                  <option key={cp.id} value={`custom:${cp.id}`}>
                                    ★ {cp.name}
                                  </option>
                                ))}
                              </optgroup>
                            )}
                            <optgroup label="Male / Short &amp; Layered">
                              {maleHair.map((opt) => (
                                <option key={opt.id} value={opt.id}>
                                  {opt.label}
                                </option>
                              ))}
                            </optgroup>
                            <optgroup label="Female / Long &amp; Curls">
                              {femaleHair.map((opt) => (
                                <option key={opt.id} value={opt.id}>
                                  {opt.label}
                                </option>
                              ))}
                            </optgroup>
                            <optgroup label="Creature &amp; Stylized">
                              {creatureHair.map((opt) => (
                                <option key={opt.id} value={opt.id}>
                                  {opt.label}
                                </option>
                              ))}
                            </optgroup>
                          </select>

                          {matchedCustomHair && (
                            <>
                              <button
                                type="button"
                                title="Update saved custom preset"
                                onClick={() => {
                                  saveCustomHairPreset({
                                    id: matchedCustomHair.id,
                                    name: matchedCustomHair.name,
                                    baseStyle:
                                      doc.hairStyle === 'none' ? 'shortCrop' : doc.hairStyle,
                                    hairColor: doc.hairColor,
                                    hairAccentColor: ext.hairAccentColor,
                                    hairScale: ext.hairScale,
                                    hairOffsetX: ext.hairOffsetX,
                                    hairOffsetY: ext.hairOffsetY,
                                    hairOffsetZ: ext.hairOffsetZ,
                                    hairRotX: ext.hairRotX,
                                    hairRotY: ext.hairRotY,
                                    hairRotZ: ext.hairRotZ,
                                    hairConfig: hairCfg,
                                  });
                                }}
                                className="px-2 py-2 rounded-xl text-[10px] font-extrabold bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30"
                              >
                                <Save size={12} />
                              </button>
                              <button
                                type="button"
                                title="Delete custom preset"
                                onClick={() => {
                                  deleteCustomHairPreset(matchedCustomHair.id);
                                  updateDoc(
                                    (d) => ({ ...d, customHairPresetId: undefined }),
                                    true
                                  );
                                }}
                                className="px-2 py-2 rounded-xl text-[10px] font-extrabold bg-rose-500/15 hover:bg-rose-500/25 text-rose-600 dark:text-rose-300 border border-rose-500/30"
                              >
                                <Trash2 size={12} />
                              </button>
                            </>
                          )}
                        </div>

                        {saveHairOpen && doc.hairStyle !== 'none' && (
                          <div className="flex items-center gap-1.5 p-2 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#F3C454]/70">
                            <input
                              type="text"
                              value={customHairName}
                              onChange={(e) => setCustomHairName(e.target.value)}
                              placeholder="Custom hair preset name..."
                              className="flex-1 min-w-0 px-2 py-1 rounded-lg text-xs font-semibold bg-[#D1E2CE] dark:bg-[#0F1C14] border border-[#365B43] text-slate-900 dark:text-[#EFE9DB] focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const saved = saveCustomHairPreset({
                                  name: customHairName.trim() || 'Custom Hair',
                                  baseStyle: doc.hairStyle === 'none' ? 'shortCrop' : doc.hairStyle,
                                  hairColor: doc.hairColor,
                                  hairAccentColor: ext.hairAccentColor,
                                  hairScale: ext.hairScale,
                                  hairOffsetX: ext.hairOffsetX,
                                  hairOffsetY: ext.hairOffsetY,
                                  hairOffsetZ: ext.hairOffsetZ,
                                  hairRotX: ext.hairRotX,
                                  hairRotY: ext.hairRotY,
                                  hairRotZ: ext.hairRotZ,
                                  hairConfig: hairCfg,
                                });
                                updateDoc((d) => ({ ...d, customHairPresetId: saved.id }), true);
                                setSaveHairOpen(false);
                              }}
                              className="px-2.5 py-1 rounded-lg text-[10px] font-extrabold bg-[#F3C454] border border-[#2F503B] text-[#171C18]"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setSaveHairOpen(false)}
                              className="p-1 rounded-lg text-[#3C5C47] dark:text-[#9CB0A3] hover:text-slate-900 dark:hover:text-white"
                            >
                              <X size={12} />
                            </button>
                          </div>
                        )}
                      </div>

                      {doc.hairStyle !== 'none' && (
                        <>
                          {/* Base Layout & Parting */}
                          <div className="space-y-2 pt-2 border-t border-[#365B43]/60">
                            <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB0A3]">
                              Base Structure &amp; Part Line
                            </div>
                            <div className="grid grid-cols-3 gap-1">
                              {(
                                [
                                  { id: 'partedSides', label: 'Parted Locks' },
                                  { id: 'afroSides', label: 'Dual Afro' },
                                  { id: 'spikySides', label: 'Spiky Sides' },
                                  { id: 'crest', label: 'Center Crest' },
                                  { id: 'mane', label: 'Full Mane' },
                                ] as { id: CharacterHairLayoutMode; label: string }[]
                              ).map((modeOpt) => (
                                <button
                                  key={modeOpt.id}
                                  type="button"
                                  onClick={() => patchHairConfig({ layout: modeOpt.id }, true)}
                                  className={`py-1 px-1.5 rounded-lg text-[10px] font-bold border truncate ${
                                    hairCfg.layout === modeOpt.id
                                      ? 'bg-[#F3C454] text-[#171C18] border-[#2F503B]'
                                      : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-900 dark:text-[#EFE9DB]'
                                  }`}
                                >
                                  {modeOpt.label}
                                </button>
                              ))}
                            </div>

                            {isSideBasedLayout && (
                              <>
                                {renderSliderRow(
                                  'Center Part Gap',
                                  hairCfg.partGap,
                                  -0.015,
                                  0.055,
                                  0.002,
                                  (val) => patchHairConfig({ partGap: val }),
                                  'm'
                                )}
                                {renderSliderRow(
                                  'Part Position (L ↔ R)',
                                  hairCfg.partShift,
                                  -0.075,
                                  0.075,
                                  0.003,
                                  (val) => patchHairConfig({ partShift: val }),
                                  'm'
                                )}
                              </>
                            )}
                          </div>

                          {/* Left / Right Side Sculpt Controls */}
                          {isSideBasedLayout && (
                            <div className="space-y-2 pt-2 border-t border-[#365B43]/60">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB0A3]">
                                  Side Sculpting
                                </span>
                                <label className="flex items-center gap-1.5 text-[10px] font-bold cursor-pointer select-none">
                                  <input
                                    type="checkbox"
                                    checked={hairCfg.mirrorSides}
                                    onChange={(e) => {
                                      const checked = e.target.checked;
                                      if (checked) setHairEditSide('both');
                                      else if (hairEditSide === 'both') setHairEditSide('left');
                                      patchHairConfig({ mirrorSides: checked }, true);
                                    }}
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
                                    onClick={() => {
                                      setHairEditSide(sideOpt.id);
                                      if (sideOpt.id === 'both' && !hairCfg.mirrorSides) {
                                        patchHairConfig({ mirrorSides: true }, true);
                                      }
                                    }}
                                    className={`py-1 rounded-lg text-[10px] font-extrabold transition-colors ${
                                      hairEditSide === sideOpt.id
                                        ? 'bg-[#F3C454] text-[#171C18]'
                                        : 'text-[#3C5C47] dark:text-[#9CB0A3] hover:text-slate-900 dark:hover:text-white'
                                    }`}
                                  >
                                    {sideOpt.label}
                                  </button>
                                ))}
                              </div>

                              <div className="flex items-center justify-between">
                                <span className="text-[10px] font-bold text-[#3C5C47] dark:text-[#CBE0D2]">
                                  {hairEditSide === 'both'
                                    ? 'Both Sides Active'
                                    : hairEditSide === 'left'
                                      ? 'Left Side Active'
                                      : 'Right Side Active'}
                                </span>
                                <label className="flex items-center gap-1.5 text-[10px] font-bold cursor-pointer select-none">
                                  <input
                                    type="checkbox"
                                    checked={activeSideCfg.enabled}
                                    onChange={(e) =>
                                      patchHairSide({ enabled: e.target.checked }, true)
                                    }
                                    className="accent-[#2BB673] rounded"
                                  />
                                  <span>Visible</span>
                                </label>
                              </div>

                              {activeSideCfg.enabled && (
                                <div className="space-y-2">
                                  {renderSliderRow(
                                    'Length (Short ↔ Long)',
                                    activeSideCfg.length,
                                    0.2,
                                    2.2,
                                    0.04,
                                    (val) => patchHairSide({ length: val }),
                                    '×'
                                  )}
                                  {renderSliderRow(
                                    'Fullness (Thin ↔ Thick)',
                                    activeSideCfg.fullness,
                                    0.4,
                                    1.9,
                                    0.04,
                                    (val) => patchHairSide({ fullness: val }),
                                    '×'
                                  )}
                                  {renderSliderRow(
                                    'Flatness ↔ Crown Lift',
                                    activeSideCfg.flatness,
                                    0.35,
                                    1.8,
                                    0.04,
                                    (val) => patchHairSide({ flatness: val }),
                                    '×'
                                  )}
                                  {renderSliderRow(
                                    'Distance from Skin',
                                    activeSideCfg.skinHug,
                                    -0.025,
                                    0.07,
                                    0.003,
                                    (val) => patchHairSide({ skinHug: val }),
                                    'm'
                                  )}
                                  {renderSliderRow(
                                    'Puffiness (Individual Puffs)',
                                    activeSideCfg.puffiness,
                                    0,
                                    1,
                                    0.04,
                                    (val) => patchHairSide({ puffiness: val })
                                  )}
                                  {activeSideCfg.puffiness > 0.05 &&
                                    renderSliderRow(
                                      'Individual Puff Size',
                                      activeSideCfg.puffScale,
                                      0.4,
                                      1.8,
                                      0.04,
                                      (val) => patchHairSide({ puffScale: val }),
                                      '×'
                                    )}
                                  {renderSliderRow(
                                    'Spikiness',
                                    activeSideCfg.spikiness,
                                    0,
                                    1,
                                    0.04,
                                    (val) => patchHairSide({ spikiness: val })
                                  )}
                                  {renderSliderRow(
                                    'Front Bangs Drop',
                                    activeSideCfg.bangsDrop,
                                    0,
                                    1,
                                    0.04,
                                    (val) => patchHairSide({ bangsDrop: val })
                                  )}
                                  {renderSliderRow(
                                    'Tip Flare (In ↔ Out)',
                                    activeSideCfg.flare,
                                    -1,
                                    1,
                                    0.05,
                                    (val) => patchHairSide({ flare: val })
                                  )}
                                  {renderSliderRow(
                                    'Side Scale',
                                    activeSideCfg.scale,
                                    0.5,
                                    1.8,
                                    0.03,
                                    (val) => patchHairSide({ scale: val }),
                                    '×'
                                  )}
                                  {renderSliderRow(
                                    'Side Offset X',
                                    activeSideCfg.offsetX,
                                    -0.1,
                                    0.1,
                                    0.004,
                                    (val) => patchHairSide({ offsetX: val }),
                                    'm'
                                  )}
                                  {renderSliderRow(
                                    'Side Offset Y',
                                    activeSideCfg.offsetY,
                                    -0.1,
                                    0.1,
                                    0.004,
                                    (val) => patchHairSide({ offsetY: val }),
                                    'm'
                                  )}
                                  {renderSliderRow(
                                    'Side Offset Z',
                                    activeSideCfg.offsetZ,
                                    -0.1,
                                    0.1,
                                    0.004,
                                    (val) => patchHairSide({ offsetZ: val }),
                                    'm'
                                  )}
                                </div>
                              )}
                            </div>
                          )}

                          {/* Back Hair Length & Placement */}
                          {hairCfg.layout !== 'mane' && (
                            <div className="space-y-2 pt-2 border-t border-[#365B43]/60">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                                  Back Hair (Length &amp; Placement)
                                </span>
                                {(hairCfg.backLength !== undefined ||
                                  Math.abs(hairCfg.backOffsetY ?? 0) > 0.001 ||
                                  Math.abs(hairCfg.backOffsetZ ?? 0) > 0.001 ||
                                  Math.abs((hairCfg.backWidth ?? 1) - 1) > 0.01) && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      patchHairConfig(
                                        {
                                          backLength: undefined,
                                          backOffsetY: 0,
                                          backOffsetZ: 0,
                                          backWidth: 1.0,
                                        },
                                        true
                                      )
                                    }
                                    className="text-[10px] font-extrabold text-[#1D8A52] dark:text-[#F3C454] hover:underline"
                                  >
                                    Reset Back
                                  </button>
                                )}
                              </div>
                              {renderSliderRow(
                                'Back Hair Length (Short ↔ Long)',
                                hairCfg.backLength ?? activeSideCfg.length,
                                0.18,
                                2.4,
                                0.04,
                                (val) => patchHairConfig({ backLength: val }),
                                '×'
                              )}
                              {renderSliderRow(
                                'Back Placement Vertical (Down ↔ Up)',
                                hairCfg.backOffsetY ?? 0,
                                -0.14,
                                0.14,
                                0.004,
                                (val) => patchHairConfig({ backOffsetY: val }),
                                'm'
                              )}
                              {renderSliderRow(
                                'Back Placement Depth (Back ↔ Front)',
                                hairCfg.backOffsetZ ?? 0,
                                -0.14,
                                0.14,
                                0.004,
                                (val) => patchHairConfig({ backOffsetZ: val }),
                                'm'
                              )}
                              {isSideBasedLayout &&
                                renderSliderRow(
                                  'Back Coverage Width (Narrow ↔ Wide)',
                                  hairCfg.backWidth ?? 1.0,
                                  0.45,
                                  1.65,
                                  0.04,
                                  (val) => patchHairConfig({ backWidth: val }),
                                  '×'
                                )}
                            </div>
                          )}

                          {/* Hair Details & Attachments */}
                          <div className="space-y-2 pt-2 border-t border-[#365B43]/60">
                            <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                              Curls &amp; Detail Attachments
                            </div>
                            <select
                              aria-label="Hair detail attachment"
                              value={hairCfg.detailStyle}
                              onChange={(e) =>
                                patchHairConfig(
                                  { detailStyle: e.target.value as CharacterHairDetailStyle },
                                  true
                                )
                              }
                              className="w-full px-2.5 py-1.5 rounded-xl text-xs font-bold bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] text-slate-900 dark:text-[#EFE9DB] focus:outline-none focus:border-[#F3C454]"
                            >
                              <option value="none">None (Clean Ends)</option>
                              <option value="endCurls">Long End Curls (Ringlets)</option>
                              <option value="bobFlip">Flipped Up Bob Curls</option>
                              <option value="pigtails">Twin Pigtails</option>
                              <option value="twinBuns">Twin Space Buns</option>
                              <option value="ponytail">Back Ponytail</option>
                              <option value="highBun">Top High Bun</option>
                              <option value="braidPlait">Braided Crown Plait</option>
                              <option value="pompCrest">Front Pompadour Sweep</option>
                            </select>

                            {hairCfg.detailStyle !== 'none' && (
                              <div className="space-y-2">
                                {renderSliderRow(
                                  'Detail Scale',
                                  hairCfg.detailScale,
                                  0.4,
                                  1.8,
                                  0.04,
                                  (val) => patchHairConfig({ detailScale: val }),
                                  '×'
                                )}
                                {renderSliderRow(
                                  'Curl Bounce / Twist',
                                  hairCfg.detailCurl,
                                  0,
                                  1.5,
                                  0.05,
                                  (val) => patchHairConfig({ detailCurl: val })
                                )}
                                {renderSliderRow(
                                  'Detail Height Offset (Y)',
                                  hairCfg.detailOffsetY,
                                  -0.08,
                                  0.08,
                                  0.004,
                                  (val) => patchHairConfig({ detailOffsetY: val }),
                                  'm'
                                )}
                              </div>
                            )}
                          </div>

                          {/* Global Placement, Rotation & Colors */}
                          <div className="space-y-2.5 pt-2 border-t border-[#365B43]/60">
                            <div className="flex items-center justify-between">
                              <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                                Whole Hair Placement &amp; Colors
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  updateDoc(
                                    (d) => ({
                                      ...d,
                                      hairOffsetX: 0,
                                      hairOffsetY: 0,
                                      hairOffsetZ: 0,
                                      hairRotX: 0,
                                      hairRotY: 0,
                                      hairRotZ: 0,
                                      hairScale: 1,
                                    }),
                                    true
                                  )
                                }
                                className="text-[10px] font-extrabold text-[#1D8A52] dark:text-[#F3C454] hover:underline"
                              >
                                Reset Pose
                              </button>
                            </div>
                            {renderSliderRow(
                              'Hair Scale',
                              ext.hairScale,
                              0.55,
                              1.75,
                              0.02,
                              (val) => updateDoc((d) => ({ ...d, hairScale: val })),
                              '×'
                            )}
                            {renderSliderRow(
                              'Offset Left / Right (X)',
                              ext.hairOffsetX,
                              -0.16,
                              0.16,
                              0.004,
                              (val) => updateDoc((d) => ({ ...d, hairOffsetX: val })),
                              'm'
                            )}
                            {renderSliderRow(
                              'Offset Up / Down (Y)',
                              ext.hairOffsetY,
                              -0.16,
                              0.16,
                              0.004,
                              (val) => updateDoc((d) => ({ ...d, hairOffsetY: val })),
                              'm'
                            )}
                            {renderSliderRow(
                              'Offset Front / Back (Z)',
                              ext.hairOffsetZ,
                              -0.16,
                              0.16,
                              0.004,
                              (val) => updateDoc((d) => ({ ...d, hairOffsetZ: val })),
                              'm'
                            )}
                            {renderSliderRow(
                              'Tilt Forward / Back (Pitch)',
                              ext.hairRotX,
                              -45,
                              45,
                              1,
                              (val) => updateDoc((d) => ({ ...d, hairRotX: val })),
                              '°'
                            )}
                            {renderSliderRow(
                              'Turn Left / Right (Yaw)',
                              ext.hairRotY,
                              -45,
                              45,
                              1,
                              (val) => updateDoc((d) => ({ ...d, hairRotY: val })),
                              '°'
                            )}
                            {renderSliderRow(
                              'Roll Sideways',
                              ext.hairRotZ,
                              -45,
                              45,
                              1,
                              (val) => updateDoc((d) => ({ ...d, hairRotZ: val })),
                              '°'
                            )}
                            {renderColorRow('Hair Color', doc.hairColor, (hex) =>
                              updateDoc((d) => ({ ...d, hairColor: hex }))
                            )}
                            {renderColorRow('Hair Band / Accent', ext.hairAccentColor, (hex) =>
                              updateDoc((d) => ({ ...d, hairAccentColor: hex }))
                            )}
                            <DetailTextureControls
                              doc={doc}
                              ext={ext}
                              detailKey="hair"
                              title="Hair Texture & Finish"
                              grainLabel="Hair Strand Texture"
                              updateDoc={updateDoc}
                              renderSliderRow={renderSliderRow}
                            />
                          </div>
                        </>
                      )}
                    </div>

                    {/* 1b. Beard, Mustache, Sideburns & Stubble Studio */}
                    <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-extrabold">Beard, Mustache &amp; Stubble</div>
                          <div className="text-[10px] text-slate-500 dark:text-[#8D95AA]">
                            Soft layered strands, independent mustache sides &amp; conformal painted stubble
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setMustacheEditSide('both');
                            updateDoc(
                              (d) => ({
                                ...d,
                                facialHair: createDefaultFacialHairConfig(d.hairColor || '#5C3A21'),
                              }),
                              true
                            );
                          }}
                          className="px-2 py-1 rounded-lg text-[10px] font-bold bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-slate-900 dark:text-[#EFE9DB] hover:border-[#F3C454]"
                        >
                          Clear All
                        </button>
                      </div>

                      {/* Quick Combo Presets */}
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB0A3] mb-1">
                          Quick Styles
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {FACIAL_HAIR_COMBO_PRESETS.map((cp) => (
                            <button
                              key={cp.id}
                              type="button"
                              onClick={() => {
                                setMustacheEditSide('both');
                                patchFacialHair((prev, d) => {
                                  const applied = cp.apply(prev.color || d.hairColor || '#5C3A21');
                                  return {
                                    ...prev,
                                    ...applied,
                                  };
                                }, true);
                              }}
                              className="px-2 py-1 rounded-lg text-[10px] font-bold bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-slate-900 dark:text-[#EFE9DB] hover:border-[#F3C454]"
                            >
                              {cp.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Shared Color & Global Face Depth Offset */}
                      <div className="space-y-2 pt-2 border-t border-[#365B43]/60">
                        <label className="flex items-center gap-2 text-[11px] font-bold text-slate-900 dark:text-[#EFE9DB] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={fh.matchHairColor}
                            onChange={(e) =>
                              patchFacialHair(
                                (prev, d) => ({
                                  ...prev,
                                  matchHairColor: e.target.checked,
                                  color: e.target.checked ? d.hairColor || prev.color : prev.color,
                                }),
                                true
                              )
                            }
                            className="accent-[#2BB673]"
                          />
                          <span>Match Head Hair Color</span>
                        </label>
                        {!fh.matchHairColor &&
                          renderColorRow('Facial Hair Color', fh.color, (hex) =>
                            patchFacialHair((prev) => ({ ...prev, color: hex }))
                          )}
                        {renderColorRow('Accent / Tip Highlight', fh.accentColor, (hex) =>
                          patchFacialHair((prev) => ({ ...prev, accentColor: hex }))
                        )}
                        {renderSliderRow(
                          'Face Depth (Embed ↔ Offset)',
                          fh.depthOffset,
                          -0.035,
                          0.045,
                          0.002,
                          (val) => patchFacialHair((prev) => ({ ...prev, depthOffset: val })),
                          'm'
                        )}
                        <DetailTextureControls
                          doc={doc}
                          ext={ext}
                          detailKey="facialHair"
                          title="Facial Hair Finish"
                          grainLabel="Strand Texture"
                          updateDoc={updateDoc}
                          renderSliderRow={renderSliderRow}
                        />
                      </div>

                      {/* 4 Sub-tabs: Mustache / Beard / Sideburns / Stubble */}
                      <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43]">
                        {(
                          [
                            { id: 'mustache', label: 'Mustache' },
                            { id: 'beard', label: 'Beard' },
                            { id: 'sideburns', label: 'Sideburns' },
                            { id: 'stubble', label: 'Stubble' },
                          ] as const
                        ).map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => setFacialHairSubTab(t.id)}
                            className={`py-1.5 px-1 rounded-lg text-[10px] font-extrabold transition ${
                              facialHairSubTab === t.id
                                ? 'bg-[#F3C454] text-[#171C18]'
                                : 'text-[#3C5C47] dark:text-[#9CB0A3] hover:text-slate-900 dark:hover:text-white'
                            }`}
                          >
                            {t.label}
                          </button>
                        ))}
                      </div>

                      {/* Sub-tab 1: Mustache */}
                      {facialHairSubTab === 'mustache' && (
                        <div className="space-y-2.5">
                          <div>
                            <div className="text-[10px] font-bold text-[#3C5C47] dark:text-[#CBE0D2] mb-1">
                              Mustache Style (Thin → Handlebar → Bushy)
                            </div>
                            <select
                              aria-label="Mustache style"
                              value={fh.mustache.style}
                              onChange={(e) => {
                                const style = e.target.value as CharacterMustacheStyle;
                                const nextM = createMustachePresetConfig(style);
                                setMustacheEditSide(nextM.mirrorSides ? 'both' : 'left');
                                patchFacialHair((prev) => ({ ...prev, mustache: nextM }), true);
                              }}
                              className="w-full px-2.5 py-2 rounded-xl text-xs font-bold bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] text-slate-900 dark:text-[#EFE9DB] focus:outline-none focus:border-[#F3C454]"
                            >
                              {MUSTACHE_STYLE_OPTIONS.map((opt) => (
                                <option key={opt.id} value={opt.id}>
                                  {opt.label} — {opt.desc}
                                </option>
                              ))}
                            </select>
                          </div>

                          {fh.mustache.style !== 'none' && (
                            <>
                              <div className="p-2 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-[#8D95AA]">
                                    Mustache Side Control
                                  </span>
                                  <label className="flex items-center gap-1.5 text-[10px] font-bold cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={fh.mustache.mirrorSides}
                                      onChange={(e) => {
                                        const checked = e.target.checked;
                                        patchMustache({ mirrorSides: checked }, true);
                                        if (checked) setMustacheEditSide('both');
                                        else if (mustacheEditSide === 'both') setMustacheEditSide('left');
                                      }}
                                      className="accent-[#2BB673]"
                                    />
                                    <span>Mirror Sides</span>
                                  </label>
                                </div>
                                <div className="grid grid-cols-3 gap-1">
                                  {(['both', 'left', 'right'] as const).map((side) => (
                                    <button
                                      key={side}
                                      type="button"
                                      onClick={() => {
                                        setMustacheEditSide(side);
                                        if (side === 'both') patchMustache({ mirrorSides: true }, true);
                                        else patchMustache({ mirrorSides: false }, true);
                                      }}
                                      className={`py-1 px-2 rounded-lg text-[10px] font-extrabold border ${
                                        mustacheEditSide === side
                                          ? 'bg-[#F3C454] text-[#171C18] border-[#2F503B]'
                                          : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43] text-slate-900 dark:text-[#EFE9DB]'
                                      }`}
                                    >
                                      {side === 'both'
                                        ? 'Both Sides'
                                        : side === 'left'
                                          ? 'Left Side'
                                          : 'Right Side'}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              <label className="flex items-center gap-2 text-[11px] font-bold cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={activeMustacheSide.enabled}
                                  onChange={(e) =>
                                    patchMustacheSide({ enabled: e.target.checked }, true)
                                  }
                                  className="accent-[#2BB673]"
                                />
                                <span>
                                  Show{' '}
                                  {mustacheEditSide === 'both'
                                    ? 'Mustache'
                                    : mustacheEditSide === 'left'
                                      ? 'Left Side'
                                      : 'Right Side'}
                                </span>
                              </label>

                              {activeMustacheSide.enabled && (
                                <div className="space-y-2 pt-1">
                                  {renderSliderRow(
                                    'Thickness (Thin ↔ Thick)',
                                    activeMustacheSide.thickness,
                                    0.25,
                                    2.2,
                                    0.04,
                                    (val) => patchMustacheSide({ thickness: val })
                                  )}
                                  {renderSliderRow(
                                    'Length / Span',
                                    activeMustacheSide.length,
                                    0.3,
                                    2.2,
                                    0.04,
                                    (val) => patchMustacheSide({ length: val })
                                  )}
                                  {renderSliderRow(
                                    'Tip Curve (Droop ↔ Handlebar)',
                                    activeMustacheSide.curl,
                                    -1.2,
                                    1.8,
                                    0.05,
                                    (val) => patchMustacheSide({ curl: val })
                                  )}
                                  {renderSliderRow(
                                    'Bushiness (Soft Strands)',
                                    activeMustacheSide.bushiness,
                                    0,
                                    1,
                                    0.04,
                                    (val) => patchMustacheSide({ bushiness: val })
                                  )}
                                  {renderSliderRow(
                                    'Angle / Sweep',
                                    activeMustacheSide.angleDeg,
                                    -45,
                                    45,
                                    1,
                                    (val) => patchMustacheSide({ angleDeg: val }),
                                    '°'
                                  )}
                                  {renderSliderRow(
                                    'Scale',
                                    activeMustacheSide.scale,
                                    0.4,
                                    1.8,
                                    0.04,
                                    (val) => patchMustacheSide({ scale: val }),
                                    '×'
                                  )}
                                  {renderSliderRow(
                                    'Center Gap / X Offset',
                                    activeMustacheSide.offsetX,
                                    -0.03,
                                    0.06,
                                    0.002,
                                    (val) => patchMustacheSide({ offsetX: val }),
                                    'm'
                                  )}
                                  {renderSliderRow(
                                    'Height Y Offset',
                                    activeMustacheSide.offsetY,
                                    -0.05,
                                    0.05,
                                    0.002,
                                    (val) => patchMustacheSide({ offsetY: val }),
                                    'm'
                                  )}
                                  {renderSliderRow(
                                    'Side Depth Z (In ↔ Out)',
                                    activeMustacheSide.offsetZ,
                                    -0.035,
                                    0.045,
                                    0.002,
                                    (val) => patchMustacheSide({ offsetZ: val }),
                                    'm'
                                  )}
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      )}

                      {/* Sub-tab 2: Beard */}
                      {facialHairSubTab === 'beard' && (
                        <div className="space-y-2.5">
                          <div>
                            <div className="text-[10px] font-bold text-slate-600 dark:text-[#A8B0C4] mb-1">
                              Beard Style (Layered Soft Strands)
                            </div>
                            <select
                              aria-label="Beard style"
                              value={fh.beard.style}
                              onChange={(e) => {
                                const style = e.target.value as CharacterBeardStyle;
                                patchFacialHair(
                                  (prev) => ({ ...prev, beard: createBeardPresetConfig(style) }),
                                  true
                                );
                              }}
                              className="w-full px-2.5 py-2 rounded-xl text-xs font-bold bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] text-slate-900 dark:text-[#EFE9DB] focus:outline-none focus:border-[#F3C454]"
                            >
                              {BEARD_STYLE_OPTIONS.map((opt) => (
                                <option key={opt.id} value={opt.id}>
                                  {opt.label} — {opt.desc}
                                </option>
                              ))}
                            </select>
                          </div>

                          {fh.beard.style !== 'none' && (
                            <div className="space-y-2 pt-1">
                              {renderSliderRow(
                                'Beard Length',
                                fh.beard.length,
                                0.25,
                                2.2,
                                0.04,
                                (val) => patchBeard({ length: val })
                              )}
                              {renderSliderRow(
                                'Strand Thickness',
                                fh.beard.thickness,
                                0.35,
                                2.0,
                                0.04,
                                (val) => patchBeard({ thickness: val })
                              )}
                              {renderSliderRow(
                                'Bushiness (Strand Layers)',
                                fh.beard.bushiness,
                                0,
                                1,
                                0.04,
                                (val) => patchBeard({ bushiness: val })
                              )}
                              {renderSliderRow(
                                'Jaw / Cheek Width',
                                fh.beard.width,
                                0.4,
                                1.8,
                                0.04,
                                (val) => patchBeard({ width: val })
                              )}
                              {renderSliderRow(
                                'Curl / Wave',
                                fh.beard.curl,
                                0,
                                1.1,
                                0.04,
                                (val) => patchBeard({ curl: val })
                              )}
                              {renderSliderRow(
                                'Taper (Broad ↔ Pointed)',
                                fh.beard.taper,
                                -1,
                                1,
                                0.05,
                                (val) => patchBeard({ taper: val })
                              )}
                              {renderSliderRow(
                                'Cheek Line Height',
                                fh.beard.cheekHeight,
                                0,
                                1,
                                0.04,
                                (val) => patchBeard({ cheekHeight: val })
                              )}
                              {renderSliderRow(
                                'Beard Depth (In ↔ Out)',
                                fh.beard.depthOffset,
                                -0.035,
                                0.045,
                                0.002,
                                (val) => patchBeard({ depthOffset: val }),
                                'm'
                              )}
                              {renderSliderRow(
                                'Offset Up / Down (Y)',
                                fh.beard.offsetY,
                                -0.05,
                                0.05,
                                0.002,
                                (val) => patchBeard({ offsetY: val }),
                                'm'
                              )}
                              {renderSliderRow(
                                'Offset Front / Back (Z)',
                                fh.beard.offsetZ,
                                -0.04,
                                0.04,
                                0.002,
                                (val) => patchBeard({ offsetZ: val }),
                                'm'
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Sub-tab 3: Sideburns */}
                      {facialHairSubTab === 'sideburns' && (
                        <div className="space-y-2.5">
                          <div>
                            <div className="text-[10px] font-bold text-slate-600 dark:text-[#A8B0C4] mb-1">
                              Sideburns Style
                            </div>
                            <select
                              aria-label="Sideburns style"
                              value={fh.sideburns.style}
                              onChange={(e) => {
                                const style = e.target.value as CharacterSideburnsStyle;
                                patchFacialHair(
                                  (prev) => ({
                                    ...prev,
                                    sideburns: createSideburnsPresetConfig(style),
                                  }),
                                  true
                                );
                              }}
                              className="w-full px-2.5 py-2 rounded-xl text-xs font-bold bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] text-slate-900 dark:text-[#EFE9DB] focus:outline-none focus:border-[#F3C454]"
                            >
                              {SIDEBURNS_STYLE_OPTIONS.map((opt) => (
                                <option key={opt.id} value={opt.id}>
                                  {opt.label} — {opt.desc}
                                </option>
                              ))}
                            </select>
                          </div>

                          {fh.sideburns.style !== 'none' && (
                            <div className="space-y-2 pt-1">
                              <div className="grid grid-cols-1 gap-1.5 p-2 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43]">
                                <label className="flex items-center gap-2 text-[11px] font-bold cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={fh.sideburns.connectToHair}
                                    onChange={(e) =>
                                      patchSideburns({ connectToHair: e.target.checked }, true)
                                    }
                                    className="accent-[#2BB673]"
                                  />
                                  <span>Connect Up to Head Hair</span>
                                </label>
                                <label className="flex items-center gap-2 text-[11px] font-bold cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={fh.sideburns.connectToBeard}
                                    onChange={(e) =>
                                      patchSideburns({ connectToBeard: e.target.checked }, true)
                                    }
                                    className="accent-[#2BB673]"
                                  />
                                  <span>Connect Down into Beard</span>
                                </label>
                              </div>
                              {renderSliderRow(
                                'Length',
                                fh.sideburns.length,
                                0.25,
                                1.7,
                                0.04,
                                (val) => patchSideburns({ length: val })
                              )}
                              {renderSliderRow(
                                'Width',
                                fh.sideburns.width,
                                0.3,
                                2.0,
                                0.04,
                                (val) => patchSideburns({ width: val })
                              )}
                              {renderSliderRow(
                                'Thickness',
                                fh.sideburns.thickness,
                                0.35,
                                2.0,
                                0.04,
                                (val) => patchSideburns({ thickness: val })
                              )}
                              {renderSliderRow(
                                'Flare (Tapered ↔ Mutton Chops)',
                                fh.sideburns.flare,
                                -0.4,
                                1.0,
                                0.04,
                                (val) => patchSideburns({ flare: val })
                              )}
                              {renderSliderRow(
                                'Sideburns Depth (In ↔ Out)',
                                fh.sideburns.depthOffset,
                                -0.035,
                                0.045,
                                0.002,
                                (val) => patchSideburns({ depthOffset: val }),
                                'm'
                              )}
                              {renderSliderRow(
                                'Offset Up / Down (Y)',
                                fh.sideburns.offsetY,
                                -0.04,
                                0.04,
                                0.002,
                                (val) => patchSideburns({ offsetY: val }),
                                'm'
                              )}
                              {renderSliderRow(
                                'Offset Front / Back (Z)',
                                fh.sideburns.offsetZ,
                                -0.04,
                                0.04,
                                0.002,
                                (val) => patchSideburns({ offsetZ: val }),
                                'm'
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Sub-tab 4: Painted / Sticker Stubble */}
                      {facialHairSubTab === 'stubble' && (
                        <div className="space-y-2.5">
                          <div className="text-[10px] text-slate-500 dark:text-[#8D95AA]">
                            Zero-mesh-depth skin shading that conforms to head size, nose &amp; mouth placement.
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            {STUBBLE_STYLE_OPTIONS.map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => patchStubble({ style: opt.id }, true)}
                                title={opt.desc}
                                className={`py-1.5 px-2 rounded-xl text-[10px] font-bold border text-left truncate ${
                                  fh.stubble.style === opt.id
                                    ? 'bg-[#F3C454] text-[#171C18] border-[#2F503B]'
                                    : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-800 dark:text-[#CBE0D2]'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>

                          {fh.stubble.style !== 'none' && (
                            <div className="space-y-2 pt-1">
                              {renderSliderRow(
                                'Stubble Opacity',
                                fh.stubble.opacity,
                                0,
                                1,
                                0.02,
                                (val) => patchStubble({ opacity: val })
                              )}
                              {renderSliderRow(
                                'Follicle Density',
                                fh.stubble.density,
                                0.15,
                                1,
                                0.03,
                                (val) => patchStubble({ density: val })
                              )}
                              {renderSliderRow(
                                'Edge Softness',
                                fh.stubble.softness,
                                0.1,
                                1,
                                0.03,
                                (val) => patchStubble({ softness: val })
                              )}
                              {renderSliderRow(
                                'Cheek Height',
                                fh.stubble.cheekHeight,
                                0,
                                1,
                                0.03,
                                (val) => patchStubble({ cheekHeight: val })
                              )}
                              {renderColorRow('Stubble Tint', fh.stubble.color, (hex) =>
                                patchStubble({ color: hex })
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* 2. Grass-Style Contour-Flowing 3D Fur & Scales Coat */}
                    <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-extrabold">
                            3D Contour-Flowing Fur &amp; Scales
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-[#8D95AA]">
                            Downward anatomical grass-blade fur tufts with body-part &amp; muzzle controls
                          </div>
                        </div>
                        {sc.mode !== 'none' && (
                          <button
                            type="button"
                            onClick={() => patchCoat({ mode: 'none' }, true)}
                            className="px-2 py-1 rounded-lg text-[10px] font-bold bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-slate-900 dark:text-[#EFE9DB] hover:border-[#F3C454]"
                          >
                            Clear
                          </button>
                        )}
                      </div>

                      {/* Quick Animal Fur Archetypes */}
                      <div>
                        <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB0A3] mb-1.5">
                          Animal Fur Archetypes (One-Click Presets)
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          {FUR_ARCHETYPE_OPTIONS.map((arch) => (
                            <button
                              key={arch.id}
                              type="button"
                              title={arch.hint}
                              onClick={() =>
                                patchCoat(createFurArchetypePreset(arch.id, sc.tipColor), true)
                              }
                              className="py-1.5 px-2 rounded-xl text-[10px] font-extrabold bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-slate-900 dark:text-[#EFE9DB] hover:border-[#F3C454] truncate"
                            >
                              {arch.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Coat Mode Grid */}
                      <div>
                        <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-[#8D95AA] mb-1.5">
                          Coat Type
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {SURFACE_COAT_OPTIONS.map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => patchCoat({ mode: opt.id }, true)}
                              title={opt.desc}
                              className={`py-1.5 px-2 rounded-xl text-[11px] font-bold border text-left truncate ${
                                sc.mode === opt.id
                                  ? 'bg-[#F3C454] text-[#171C18] border-[#2F503B]'
                                  : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-800 dark:text-[#CBE0D2]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {sc.mode !== 'none' && (
                        <div className="space-y-3 pt-2 border-t border-[#365B43]/60">
                          {/* Master Strand Geometry & Flow */}
                          <div className="space-y-2">
                            <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                              {sc.mode.startsWith('fur')
                                ? 'Strand Geometry & Contour Flow'
                                : 'Scale Geometry & Relief'}
                            </div>
                            {renderSliderRow(
                              'Coverage Density (Full Body)',
                              sc.density,
                              0.35,
                              3.0,
                              0.05,
                              (val) => patchCoat({ density: val }),
                              '×'
                            )}
                            {(sc.mode.startsWith('fur') || sc.mode.startsWith('feathers')) && (() => {
                              const densityStrokes = sc.furDensityStrokes ?? [];
                              return (
                                <div className="p-2.5 rounded-xl border border-emerald-500/35 bg-emerald-500/8 space-y-2">
                                  <div className="flex items-center justify-between gap-2">
                                    <div>
                                      <div className="text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                                        <Paintbrush size={12} />
                                        <span>Fur Density Map Brush</span>
                                        {densityStrokes.length > 0 && (
                                          <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/20 text-[9.5px]">
                                            {densityStrokes.length}
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-[10px] text-slate-500 dark:text-[#94A0B8]">
                                        Brush over skin to fill bald spots or thin dense areas
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setDensityPaintTool('paint');
                                        setDensityPaintActive((v) => !v);
                                      }}
                                      className={`px-2.5 py-1 rounded-lg text-[10.5px] font-extrabold transition-colors shrink-0 ${
                                        densityPaintActive
                                          ? 'bg-emerald-500 text-white shadow-xs'
                                          : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-slate-900 dark:text-[#EFE9DB] hover:border-[#F3C454]'
                                      }`}
                                    >
                                      {densityPaintActive ? 'Brushing Active' : 'Paint Map'}
                                    </button>
                                  </div>

                                  {densityPaintActive && (
                                    <div className="space-y-2 pt-1.5 border-t border-emerald-500/20">
                                      <div className="grid grid-cols-2 gap-1">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setDensityPaintTool('paint');
                                            setDensityBrush((b) => ({ ...b, mode: 'add' }));
                                          }}
                                          className={`py-1 px-2 rounded-lg text-[10.5px] font-extrabold border ${
                                            densityPaintTool === 'paint' && densityBrush.mode === 'add'
                                              ? 'bg-emerald-500 text-white border-emerald-500'
                                              : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-900 dark:text-[#EFE9DB]'
                                          }`}
                                        >
                                          + Add Fur (Fill Gaps)
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setDensityPaintTool('paint');
                                            setDensityBrush((b) => ({ ...b, mode: 'remove' }));
                                          }}
                                          className={`py-1 px-2 rounded-lg text-[10.5px] font-extrabold border ${
                                            densityPaintTool === 'paint' && densityBrush.mode === 'remove'
                                              ? 'bg-amber-500 text-white border-amber-500'
                                              : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-900 dark:text-[#EFE9DB]'
                                          }`}
                                        >
                                          - Thin / Bare Skin
                                        </button>
                                      </div>

                                      <div className="grid grid-cols-2 gap-1">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setDensityPaintTool((t) => (t === 'paint' ? 'orbit' : 'paint'))
                                          }
                                          className={`py-1 px-2 rounded-lg text-[10px] font-bold border ${
                                            densityPaintTool === 'orbit'
                                              ? 'bg-[#F3C454] text-[#171C18] border-[#2F503B]'
                                              : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-900 dark:text-[#EFE9DB]'
                                          }`}
                                        >
                                          {densityPaintTool === 'orbit' ? 'Orbiting (Click to Brush)' : 'Rotate View / Orbit'}
                                        </button>
                                        <label className="flex items-center justify-center gap-1.5 py-1 px-2 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-slate-900 dark:text-[#EFE9DB] text-[10px] font-bold cursor-pointer">
                                          <input
                                            type="checkbox"
                                            checked={densityHeatmapVisible}
                                            onChange={(e) => setDensityHeatmapVisible(e.target.checked)}
                                            className="accent-emerald-500"
                                          />
                                          <span>Density Heatmap</span>
                                        </label>
                                      </div>

                                      {renderSliderRow(
                                        'Brush Size',
                                        densityBrush.radius,
                                        0.04,
                                        0.38,
                                        0.01,
                                        (val) => setDensityBrush((b) => ({ ...b, radius: val })),
                                        'm'
                                      )}
                                      {renderSliderRow(
                                        'Brush Strength',
                                        densityBrush.strength,
                                        0.15,
                                        1.0,
                                        0.05,
                                        (val) => setDensityBrush((b) => ({ ...b, strength: val }))
                                      )}

                                      <div className="flex items-center justify-between gap-1.5 pt-0.5">
                                        <label className="flex items-center gap-1.5 text-[10.5px] font-bold cursor-pointer">
                                          <input
                                            type="checkbox"
                                            checked={densityBrush.mirrorX}
                                            onChange={(e) =>
                                              setDensityBrush((b) => ({ ...b, mirrorX: e.target.checked }))
                                            }
                                            className="accent-emerald-500"
                                          />
                                          <span>Mirror Left ↔ Right</span>
                                        </label>
                                        <div className="flex items-center gap-1">
                                          <button
                                            type="button"
                                            disabled={densityStrokes.length === 0}
                                            onClick={() => {
                                              if (densityStrokes.length === 0) return;
                                              const popped = densityStrokes[densityStrokes.length - 1];
                                              setDensityRedoStack((r) => [...r, popped]);
                                              patchCoat(
                                                { furDensityStrokes: densityStrokes.slice(0, -1) },
                                                true
                                              );
                                            }}
                                            className="px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-slate-900 dark:text-[#EFE9DB] text-[10px] font-bold disabled:opacity-40"
                                            title="Undo last fur density stroke"
                                          >
                                            Undo
                                          </button>
                                          <button
                                            type="button"
                                            disabled={densityRedoStack.length === 0}
                                            onClick={() => {
                                              if (densityRedoStack.length === 0) return;
                                              const restored = densityRedoStack[densityRedoStack.length - 1];
                                              setDensityRedoStack((r) => r.slice(0, -1));
                                              patchCoat(
                                                { furDensityStrokes: [...densityStrokes, restored] },
                                                true
                                              );
                                            }}
                                            className="px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-slate-900 dark:text-[#EFE9DB] text-[10px] font-bold disabled:opacity-40"
                                            title="Redo fur density stroke"
                                          >
                                            Redo
                                          </button>
                                          <button
                                            type="button"
                                            disabled={densityStrokes.length === 0}
                                            onClick={() => {
                                              setDensityRedoStack([]);
                                              patchCoat({ furDensityStrokes: [] }, true);
                                              flashToast('Cleared Fur Density Map');
                                            }}
                                            className="px-2 py-1 rounded-lg bg-rose-500/15 text-rose-500 text-[10px] font-bold disabled:opacity-40"
                                            title="Reset Fur Density Map"
                                          >
                                            Clear
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              );
                            })()}
                            {sc.mode.startsWith('fur') || sc.mode.startsWith('feathers') ? (
                              <>
                                {renderSliderRow(
                                  sc.mode.startsWith('feathers') ? 'Feather Length' : 'Fur Length (Short ↔ Shaggy)',
                                  sc.furLength ?? 1.0,
                                  0.15,
                                  2.4,
                                  0.04,
                                  (val) => patchCoat({ furLength: val }),
                                  '×'
                                )}
                                {renderSliderRow(
                                  sc.mode.startsWith('feathers') ? 'Vane Width & Quill Thickness' : 'Strand Thickness (Fine ↔ Thick Bear)',
                                  sc.furThickness ?? 1.0,
                                  0.15,
                                  2.4,
                                  0.04,
                                  (val) => patchCoat({ furThickness: val }),
                                  '×'
                                )}
                                {!sc.mode.startsWith('feathers') && (
                                  <>
                                    {renderSliderRow(
                                      'Base Width (Thin Hair ↔ Wide Tuft)',
                                      sc.furBaseWidth ?? 0.52,
                                      0.1,
                                      1.5,
                                      0.04,
                                      (val) => patchCoat({ furBaseWidth: val }),
                                      '×'
                                    )}
                                    {renderSliderRow(
                                      'Strand Spread (Clustered ↔ Full Cover)',
                                      sc.furSpread ?? 0.88,
                                      0.0,
                                      1.5,
                                      0.05,
                                      (val) => patchCoat({ furSpread: val }),
                                      '×'
                                    )}
                                  </>
                                )}
                                {renderSliderRow(
                                  'Overall Tuft Scale',
                                  sc.scaleSize,
                                  0.45,
                                  2.0,
                                  0.05,
                                  (val) => patchCoat({ scaleSize: val }),
                                  '×'
                                )}
                                {renderSliderRow(
                                  sc.mode.startsWith('feathers') ? 'Sleek Contour Hug ↔ Downy Fluff' : 'Flow: Soft Contour Hug ↔ Firm Fluffy',
                                  sc.furSoftness ?? 0.36,
                                  0,
                                  1.0,
                                  0.03,
                                  (val) => patchCoat({ furSoftness: val })
                                )}
                                {renderSliderRow(
                                  'Lock Clumpiness (Even ↔ Clumped)',
                                  sc.clumpiness,
                                  0,
                                  1.0,
                                  0.04,
                                  (val) => patchCoat({ clumpiness: val })
                                )}
                                {renderSliderRow(
                                  '3D Relief & Undercoat Texture',
                                  sc.intensity,
                                  0.1,
                                  1.0,
                                  0.04,
                                  (val) => patchCoat({ intensity: val })
                                )}
                                {renderSliderRow(
                                  'Micro-Strand Texture Contrast',
                                  sc.textureContrast ?? 1.0,
                                  0.25,
                                  1.5,
                                  0.05,
                                  (val) => patchCoat({ textureContrast: val }),
                                  '×'
                                )}
                              </>
                            ) : (
                              <>
                                {renderSliderRow(
                                  'Relief Intensity',
                                  sc.intensity,
                                  0.1,
                                  1.0,
                                  0.04,
                                  (val) => patchCoat({ intensity: val })
                                )}
                                {renderSliderRow(
                                  'Scale Size',
                                  sc.scaleSize,
                                  0.5,
                                  2.0,
                                  0.05,
                                  (val) => patchCoat({ scaleSize: val }),
                                  '×'
                                )}
                              </>
                            )}
                          </div>

                          {/* Body-Part Regional Fur / Feather Scaling */}
                          {(sc.mode.startsWith('fur') || sc.mode.startsWith('feathers')) && (
                            <div className="space-y-2 pt-2 border-t border-[#365B43]/60">
                              <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                                {sc.mode.startsWith('feathers') ? 'Avian Plumage Proportions' : 'Body-Part Contour Proportions'}
                              </div>
                              <div className="text-[10px] text-slate-500 dark:text-[#8D95AA]">
                                {sc.mode.startsWith('feathers')
                                  ? 'Feathers conform to the wings, throat, chest, belly & crown contours.'
                                  : 'Fur flows downward along neck, torso, arms/hands & legs, and stays shorter/finer on the face.'}
                              </div>
                              {renderSliderRow(
                                sc.mode.startsWith('feathers') ? 'Head & Crown Feathers' : 'Head & Face Fur Length',
                                sc.faceLengthScale ?? 0.46,
                                0.0,
                                1.4,
                                0.02,
                                (val) => patchCoat({ faceLengthScale: val }),
                                '×'
                              )}
                              {renderSliderRow(
                                sc.mode.startsWith('feathers') ? 'Head Feather Thickness' : 'Head & Face Strand Thickness',
                                sc.faceThicknessScale ?? 0.62,
                                0.1,
                                1.4,
                                0.04,
                                (val) => patchCoat({ faceThicknessScale: val }),
                                '×'
                              )}
                              {renderSliderRow(
                                sc.mode.startsWith('feathers') ? 'Head Feather Density' : 'Head & Face Coverage Density',
                                sc.faceDensityScale ?? 1.45,
                                0.25,
                                3.0,
                                0.05,
                                (val) => patchCoat({ faceDensityScale: val }),
                                '×'
                              )}
                              {renderSliderRow(
                                'Ear Fur Length',
                                sc.earFurLengthScale ?? 0.26,
                                0.0,
                                1.5,
                                0.02,
                                (val) => patchCoat({ earFurLengthScale: val }),
                                '×'
                              )}
                              {renderSliderRow(
                                'Ear Strand Thickness',
                                sc.earFurThicknessScale ?? 0.46,
                                0.1,
                                1.5,
                                0.04,
                                (val) => patchCoat({ earFurThicknessScale: val }),
                                '×'
                              )}
                              {renderSliderRow(
                                'Ear Coverage Density',
                                sc.earFurDensityScale ?? 1.15,
                                0.2,
                                3.0,
                                0.05,
                                (val) => patchCoat({ earFurDensityScale: val }),
                                '×'
                              )}
                              <label className="flex items-center justify-between text-[11px] font-bold cursor-pointer pt-0.5">
                                <span className="text-[#3C5C47] dark:text-[#CBE0D2]">Inner Ear Fur</span>
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(sc.innerEarFurEnabled)}
                                    onChange={(e) =>
                                      patchCoat({ innerEarFurEnabled: e.target.checked }, true)
                                    }
                                    className="accent-[#2BB673]"
                                  />
                                  <span className="text-[10px] text-[#3C5C47] dark:text-[#9CB0A3]">
                                    {sc.innerEarFurEnabled ? 'Covered' : 'Bare / Clean'}
                                  </span>
                                </div>
                              </label>
                              {renderSliderRow(
                                sc.mode.startsWith('feathers') ? 'Throat, Body & Belly Plumage' : 'Neck, Torso & Belly Fur Length',
                                sc.torsoLengthScale ?? 1.05,
                                0.3,
                                1.9,
                                0.05,
                                (val) => patchCoat({ torsoLengthScale: val }),
                                '×'
                              )}
                              {renderSliderRow(
                                sc.mode.startsWith('feathers') ? 'Body Plumage Coverage' : 'Neck & Torso Coverage Density',
                                sc.torsoDensityScale ?? 1.25,
                                0.2,
                                3.0,
                                0.05,
                                (val) => patchCoat({ torsoDensityScale: val }),
                                '×'
                              )}
                              {renderSliderRow(
                                sc.mode.startsWith('feathers') ? 'Wing & Arm Feathers' : 'Arms, Hands & Legs Fur Length',
                                sc.limbLengthScale ?? 0.92,
                                0.25,
                                1.8,
                                0.05,
                                (val) => patchCoat({ limbLengthScale: val }),
                                '×'
                              )}
                              {renderSliderRow(
                                sc.mode.startsWith('feathers') ? 'Wing & Arm Coverage' : 'Arms, Hands & Legs Coverage',
                                sc.limbDensityScale ?? 1.2,
                                0.2,
                                3.0,
                                0.05,
                                (val) => patchCoat({ limbDensityScale: val }),
                                '×'
                              )}
                              {renderSliderRow(
                                sc.mode.startsWith('feathers') ? 'Tail Feathers' : 'Tail Fur Length',
                                sc.tailLengthScale ?? 1.25,
                                0.3,
                                2.2,
                                0.05,
                                (val) => patchCoat({ tailLengthScale: val }),
                                '×'
                              )}
                              {renderSliderRow(
                                sc.mode.startsWith('feathers') ? 'Tail Feather Coverage' : 'Tail Coverage Density',
                                sc.tailDensityScale ?? 1.25,
                                0.2,
                                3.0,
                                0.05,
                                (val) => patchCoat({ tailDensityScale: val }),
                                '×'
                              )}
                            </div>
                          )}

                          {/* Belly Pad Fur / Feather Controls */}
                          {(sc.mode.startsWith('fur') || sc.mode.startsWith('feathers')) && (
                            <div className="space-y-2 pt-2 border-t border-[#365B43]/60">
                              <div className="flex items-center justify-between">
                                <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                                  {sc.mode.startsWith('feathers')
                                    ? 'Belly Patch Feather Controls'
                                    : 'Belly Pad Fur Controls'}
                                </span>
                                <label className="flex items-center gap-1.5 text-[10px] font-bold cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={sc.bellyFurEnabled !== false}
                                    onChange={(e) =>
                                      patchCoat({ bellyFurEnabled: e.target.checked }, true)
                                    }
                                    className="accent-[#2BB673]"
                                  />
                                  <span>
                                    {sc.mode.startsWith('feathers')
                                      ? 'Feathered Belly Patch'
                                      : 'Furry Belly Pad'}
                                  </span>
                                </label>
                              </div>
                              {sc.bellyFurEnabled !== false ? (
                                <div className="space-y-2 pl-2 border-l-2 border-[#365B43]">
                                  {renderSliderRow(
                                    sc.mode.startsWith('feathers')
                                      ? 'Belly Feather Length'
                                      : 'Belly Fur Length',
                                    sc.bellyFurLength ?? 1.0,
                                    0.0,
                                    1.8,
                                    0.05,
                                    (val) => patchCoat({ bellyFurLength: val }),
                                    '×'
                                  )}
                                  {renderSliderRow(
                                    'Belly Coverage Density',
                                    sc.bellyFurDensity ?? 1.25,
                                    0.2,
                                    3.0,
                                    0.05,
                                    (val) => patchCoat({ bellyFurDensity: val }),
                                    '×'
                                  )}
                                  {renderSliderRow(
                                    'Belly Coat Offset (Flush ↔ Proud)',
                                    sc.bellyFurOffset ?? 0.0065,
                                    -0.006,
                                    0.032,
                                    0.001,
                                    (val) => patchCoat({ bellyFurOffset: val }),
                                    'm'
                                  )}
                                  <label className="flex items-center gap-2 text-[11px] font-bold cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={sc.bellyFurTrimOverlap !== false}
                                      onChange={(e) =>
                                        patchCoat({ bellyFurTrimOverlap: e.target.checked }, true)
                                      }
                                      className="accent-[#2BB673]"
                                    />
                                    <span>Trim Body Fur Overlapping Belly</span>
                                  </label>
                                  <label className="flex items-center gap-2 text-[11px] font-bold cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={Boolean(sc.useBellyFurColor)}
                                      onChange={(e) =>
                                        patchCoat({ useBellyFurColor: e.target.checked }, true)
                                      }
                                      className="accent-[#2BB673]"
                                    />
                                    <span>
                                      Separate Belly{' '}
                                      {sc.mode.startsWith('feathers') ? 'Feather' : 'Fur'} Color
                                    </span>
                                  </label>
                                  {sc.useBellyFurColor && (
                                    <>
                                      {renderColorRow(
                                        sc.mode.startsWith('feathers')
                                          ? 'Belly Feather Base Color'
                                          : 'Belly Fur Base Color',
                                        sc.bellyFurColor ?? doc.bellyColor,
                                        (hex) => patchCoat({ bellyFurColor: hex })
                                      )}
                                      {renderColorRow(
                                        sc.mode.startsWith('feathers')
                                          ? 'Belly Feather Tip Color'
                                          : 'Belly Fur Tip Color',
                                        sc.bellyFurTipColor ?? sc.bellyFurColor ?? doc.bellyColor,
                                        (hex) => patchCoat({ bellyFurTipColor: hex })
                                      )}
                                    </>
                                  )}
                                </div>
                              ) : (
                                <div className="text-[10px] text-[#3C5C47] dark:text-[#9CB0A3] italic pl-2">
                                  Belly patch{' '}
                                  {sc.mode.startsWith('feathers') ? 'feathers' : 'fur'} disabled —
                                  bare, clean belly skin shown.
                                </div>
                              )}
                            </div>
                          )}

                          {/* Dedicated Muzzle / Snout Fur Controls */}
                          {sc.mode.startsWith('fur') && (
                            <div className="space-y-2 pt-2 border-t border-[#365B43]/60">
                              <div className="flex items-center justify-between">
                                <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                                  Muzzle &amp; Snout Fur Controls
                                </span>
                                <label className="flex items-center gap-1.5 text-[10px] font-bold cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={sc.muzzleFurEnabled !== false}
                                    onChange={(e) =>
                                      patchCoat({ muzzleFurEnabled: e.target.checked }, true)
                                    }
                                    className="accent-[#2BB673]"
                                  />
                                  <span>Furry Muzzle</span>
                                </label>
                              </div>
                              {renderColorRow(
                                'Muzzle Skin Color',
                                ext.muzzle.color || doc.snoutColor,
                                (hex) => applyMuzzleUpdate((prev) => ({ ...prev, color: hex }))
                              )}
                              {sc.muzzleFurEnabled !== false ? (
                                <div className="space-y-2 pl-2 border-l-2 border-[#365B43]">
                                  {renderSliderRow(
                                    'Muzzle Fur Length',
                                    sc.muzzleFurLength ?? 0.34,
                                    0.1,
                                    1.4,
                                    0.03,
                                    (val) => patchCoat({ muzzleFurLength: val }),
                                    '×'
                                  )}
                                  {renderSliderRow(
                                    'Muzzle Strand Thickness',
                                    sc.muzzleFurThickness ?? 0.56,
                                    0.2,
                                    1.5,
                                    0.04,
                                    (val) => patchCoat({ muzzleFurThickness: val }),
                                    '×'
                                  )}
                                  {renderSliderRow(
                                    'Muzzle Coverage Density',
                                    sc.muzzleFurDensity ?? 1.4,
                                    0.1,
                                    3.0,
                                    0.05,
                                    (val) => patchCoat({ muzzleFurDensity: val }),
                                    '×'
                                  )}
                                  <label className="flex items-center gap-2 text-[11px] font-bold cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={Boolean(sc.useMuzzleFurColor)}
                                      onChange={(e) =>
                                        patchCoat({ useMuzzleFurColor: e.target.checked }, true)
                                      }
                                      className="accent-[#2BB673]"
                                    />
                                    <span>Custom Muzzle Tip Color</span>
                                  </label>
                                  {sc.useMuzzleFurColor &&
                                    renderColorRow(
                                      'Muzzle Fur Highlight',
                                      sc.muzzleFurColor ?? '#FFF7ED',
                                      (hex) => patchCoat({ muzzleFurColor: hex })
                                    )}
                                </div>
                              ) : (
                                <div className="text-[10px] text-[#3C5C47] dark:text-[#9CB0A3] italic pl-2">
                                  Muzzle fur disabled — bare, clean muzzle skin shown.
                                </div>
                              )}
                            </div>
                          )}

                          {/* Coat Colors & Root-to-Tip Shading */}
                          <div className="space-y-2 pt-2 border-t border-[#365B43]/60">
                            <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                              {sc.mode.startsWith('feathers') ? 'Plumage Coloring & Sheen' : 'Coat Coloring & Sheen'}
                            </div>
                            {(sc.mode.startsWith('fur') || sc.mode.startsWith('feathers')) && (
                              <>
                                <label className="flex items-center gap-2 text-[11px] font-bold cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(sc.useCustomBaseColor)}
                                    onChange={(e) =>
                                      patchCoat({ useCustomBaseColor: e.target.checked }, true)
                                    }
                                    className="accent-[#2BB673]"
                                  />
                                  <span>Override Body Color at Fur Root</span>
                                </label>
                                {sc.useCustomBaseColor &&
                                  renderColorRow(
                                    'Custom Root / Undercoat',
                                    sc.baseColor ?? doc.torso.color,
                                    (hex) => patchCoat({ baseColor: hex })
                                  )}
                                {renderSliderRow(
                                  'Tip Highlight Blend',
                                  sc.tipBlend ?? 0.62,
                                  0,
                                  1.0,
                                  0.04,
                                  (val) => patchCoat({ tipBlend: val })
                                )}
                              </>
                            )}
                            {renderColorRow('Tip / Edge Highlight', sc.tipColor, (hex) =>
                              patchCoat({ tipColor: hex })
                            )}
                            <DetailTextureControls
                              doc={doc}
                              ext={ext}
                              detailKey="coat"
                              title="Coat Texture & Finish"
                              grainLabel="Coat Micro-Grain"
                              updateDoc={updateDoc}
                              renderSliderRow={renderSliderRow}
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* 3. Spikes, Quills & Dorsal Fins */}
                    <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-3">
                      <label className="flex items-center justify-between text-xs font-extrabold cursor-pointer">
                        <span>Spikes, Quills &amp; Fins</span>
                        <input
                          type="checkbox"
                          checked={sp.enabled}
                          onChange={(e) => patchSpikes({ enabled: e.target.checked }, true)}
                          className="accent-[#2BB673] w-4 h-4"
                        />
                      </label>

                      {sp.enabled && (
                        <div className="space-y-2.5">
                          <div className="grid grid-cols-2 gap-1.5">
                            {SPIKES_STYLE_OPTIONS.map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => patchSpikes({ style: opt.id }, true)}
                                className={`py-1.5 px-2 rounded-xl text-[11px] font-bold border text-left truncate ${
                                  sp.style === opt.id
                                    ? 'bg-[#F3C454] text-[#171C18] border-[#2F503B]'
                                    : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-800 dark:text-[#CBE0D2]'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>

                          <div className="space-y-1">
                            <span className="text-[10px] font-bold text-[#3C5C47] dark:text-[#9CB0A3]">Placement Zone</span>
                            <div className="grid grid-cols-2 gap-1.5">
                              {SPIKES_ZONE_OPTIONS.map((z) => (
                                <button
                                  key={z.id}
                                  type="button"
                                  onClick={() => patchSpikes({ zone: z.id }, true)}
                                  className={`py-1 px-2 rounded-xl text-[10px] font-bold border truncate ${
                                    sp.zone === z.id
                                      ? 'bg-[#F3C454] text-[#171C18] border-[#2F503B]'
                                      : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-800 dark:text-[#CBE0D2]'
                                  }`}
                                >
                                  {z.label}
                                </button>
                              ))}
                            </div>
                          </div>

                          {renderSliderRow(
                            'Spike Count / Density',
                            sp.density,
                            0.25,
                            1.6,
                            0.05,
                            (val) => patchSpikes({ density: val }),
                            '×'
                          )}
                          {renderSliderRow(
                            'Spike Length',
                            sp.length,
                            0.05,
                            0.38,
                            0.01,
                            (val) => patchSpikes({ length: val }),
                            'm'
                          )}
                          {renderSliderRow(
                            'Thickness',
                            sp.thickness,
                            0.5,
                            2.0,
                            0.05,
                            (val) => patchSpikes({ thickness: val }),
                            '×'
                          )}
                          {renderSliderRow(
                            'Backward Sweep',
                            sp.sweepDeg,
                            -15,
                            75,
                            2,
                            (val) => patchSpikes({ sweepDeg: val }),
                            '°'
                          )}
                          {renderColorRow('Base Color', sp.color, (hex) => patchSpikes({ color: hex }))}
                          {renderColorRow('Tip Color', sp.tipColor, (hex) => patchSpikes({ tipColor: hex }))}
                          <DetailTextureControls
                            doc={doc}
                            ext={ext}
                            detailKey="spikes"
                            title="Spikes Texture & Finish"
                            grainLabel="Horn / Spike Grain"
                            updateDoc={updateDoc}
                            renderSliderRow={renderSliderRow}
                          />
                        </div>
                      )}
                    </div>

                    {/* 4. Fun Character Addons (Eyewear, Headwear, Back & Shoulder Gear) */}
                    <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-3">
                      <div className="text-xs font-extrabold">Character Addons</div>

                      {/* Eyewear */}
                      <div className="space-y-2">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                          Eyewear &amp; Visors
                        </span>
                        <div className="grid grid-cols-2 gap-1.5">
                          {EYEWEAR_OPTIONS.map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => patchAddons({ eyewear: opt.id }, true)}
                              className={`py-1.5 px-2 rounded-xl text-[11px] font-bold border text-left truncate ${
                                ad.eyewear === opt.id
                                  ? 'bg-[#F3C454] text-[#171C18] border-[#2F503B]'
                                  : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-800 dark:text-[#CBE0D2]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                        {ad.eyewear !== 'none' && (
                          <div className="space-y-2 pl-2 border-l-2 border-[#365B43]">
                            {renderSliderRow(
                              'Eyewear Scale',
                              ad.eyewearScale,
                              0.6,
                              1.6,
                              0.04,
                              (val) => patchAddons({ eyewearScale: val }),
                              '×'
                            )}
                            {renderSliderRow(
                              'Height Offset (Y)',
                              ad.eyewearOffsetY,
                              -0.08,
                              0.08,
                              0.004,
                              (val) => patchAddons({ eyewearOffsetY: val }),
                              'm'
                            )}
                            {renderSliderRow(
                              'Forward Offset (Z)',
                              ad.eyewearOffsetZ,
                              -0.06,
                              0.08,
                              0.004,
                              (val) => patchAddons({ eyewearOffsetZ: val }),
                              'm'
                            )}
                            {renderColorRow('Frame Color', ad.eyewearColor, (hex) =>
                              patchAddons({ eyewearColor: hex })
                            )}
                            {renderColorRow('Lens / Glow Color', ad.eyewearLensColor, (hex) =>
                              patchAddons({ eyewearLensColor: hex })
                            )}
                          </div>
                        )}
                      </div>

                      {/* Headwear */}
                      <div className="space-y-2 pt-2 border-t border-[#365B43]/60">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                          Hats, Crowns &amp; Halos
                        </span>
                        <div className="grid grid-cols-2 gap-1.5">
                          {HEADGEAR_OPTIONS.map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => patchAddons({ headGear: opt.id }, true)}
                              className={`py-1.5 px-2 rounded-xl text-[11px] font-bold border text-left truncate ${
                                ad.headGear === opt.id
                                  ? 'bg-[#F3C454] text-[#171C18] border-[#2F503B]'
                                  : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-800 dark:text-[#CBE0D2]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                        {ad.headGear !== 'none' && (
                          <div className="space-y-2 pl-2 border-l-2 border-[#365B43]">
                            {renderSliderRow(
                              'Hat Scale',
                              ad.headGearScale,
                              0.6,
                              1.65,
                              0.04,
                              (val) => patchAddons({ headGearScale: val }),
                              '×'
                            )}
                            {renderSliderRow(
                              'Height Offset (Y)',
                              ad.headGearOffsetY,
                              -0.08,
                              0.14,
                              0.004,
                              (val) => patchAddons({ headGearOffsetY: val }),
                              'm'
                            )}
                            {renderSliderRow(
                              'Tilt Back / Forward',
                              ad.headGearRotX,
                              -35,
                              35,
                              1,
                              (val) => patchAddons({ headGearRotX: val }),
                              '°'
                            )}
                            {renderColorRow('Main Color', ad.headGearColor, (hex) =>
                              patchAddons({ headGearColor: hex })
                            )}
                            {renderColorRow('Trim / Jewel Color', ad.headGearAccentColor, (hex) =>
                              patchAddons({ headGearAccentColor: hex })
                            )}
                          </div>
                        )}
                      </div>

                      {/* Body Gear */}
                      <div className="space-y-2 pt-2 border-t border-[#365B43]/60">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                          Back, Neck &amp; Shoulder Gear
                        </span>
                        <div className="grid grid-cols-2 gap-1.5">
                          {BODYGEAR_OPTIONS.map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => patchAddons({ bodyGear: opt.id }, true)}
                              className={`py-1.5 px-2 rounded-xl text-[11px] font-bold border text-left truncate ${
                                ad.bodyGear === opt.id
                                  ? 'bg-[#F3C454] text-[#171C18] border-[#2F503B]'
                                  : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-800 dark:text-[#CBE0D2]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                        {ad.bodyGear !== 'none' && (
                          <div className="space-y-2 pl-2 border-l-2 border-[#365B43]">
                            {renderSliderRow(
                              'Gear Scale',
                              ad.bodyGearScale,
                              0.6,
                              1.65,
                              0.04,
                              (val) => patchAddons({ bodyGearScale: val }),
                              '×'
                            )}
                            {renderColorRow('Gear Color', ad.bodyGearColor, (hex) =>
                              patchAddons({ bodyGearColor: hex })
                            )}
                            {renderColorRow('Accent / Strap Color', ad.bodyGearAccentColor, (hex) =>
                              patchAddons({ bodyGearAccentColor: hex })
                            )}
                          </div>
                        )}
                      </div>

                      {(ad.eyewear !== 'none' || ad.headGear !== 'none' || ad.bodyGear !== 'none') && (
                        <DetailTextureControls
                          doc={doc}
                          ext={ext}
                          detailKey="addons"
                          title="Addons Texture & Finish"
                          grainLabel="Accessory Grain"
                          updateDoc={updateDoc}
                          renderSliderRow={renderSliderRow}
                        />
                      )}
                    </div>
                  </>
                );
};

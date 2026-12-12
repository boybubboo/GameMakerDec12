import React from 'react';
import {
  Copy,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import { CHAT_FONT_OPTIONS } from '../../data/chatBubblePresets';
import type {
  ChatFontId,
  HudChromeConfig,
  HudChromeElementStyle,
  HudWidgetShape,
} from '../../types/maker';
import type { CustomFontMeta } from '../../utils/vaults/customFontVault';
import type { ResolvedHudChrome, ResolvedHudChromeElement } from '../../utils/hud/hudChromeStyle';
import {
  HUD_BORDER_STYLES,
  HUD_SURFACE_TEXTURES,
  HUD_WIDGET_SHAPES,
} from '../../utils/hud/hudMaterials';
import { FieldLabel } from '../ui/MakerUI';

export type ChromeSectionId = 'topBar' | 'prompts';

const CHROME_SHAPES: HudWidgetShape[] = [
  'rounded',
  'circle',
  'sharp',
  'chamfer',
  'scroll',
  'arch',
  'slant',
  'tornOrganic',
];

interface HudChromeInspectorProps {
  section: ChromeSectionId;
  resolvedChrome: ResolvedHudChrome;
  chromeConfig: HudChromeConfig | undefined;
  customFonts: CustomFontMeta[];
  loadingCustomFont: boolean;
  onUpdateElement: (
    label: string,
    updater: (prev: HudChromeElementStyle) => HudChromeElementStyle,
    recordUndo?: boolean
  ) => void;
  onUpdateChromeFlags: (
    label: string,
    updater: (prev: HudChromeConfig) => HudChromeConfig
  ) => void;
  onResetToTheme: () => void;
  onCopyToOtherSection: () => void;
  onTriggerLoadFont: () => void;
  onRemoveCustomFont: (fontId: string, label: string) => void;
  onBackToGlobal: () => void;
}

export const HudChromeInspector: React.FC<HudChromeInspectorProps> = ({
  section,
  resolvedChrome,
  chromeConfig,
  customFonts,
  loadingCustomFont,
  onUpdateElement,
  onUpdateChromeFlags,
  onResetToTheme,
  onCopyToOtherSection,
  onTriggerLoadFont,
  onRemoveCustomFont,
  onBackToGlobal,
}) => {
  const el: ResolvedHudChromeElement =
    section === 'topBar' ? resolvedChrome.topBar : resolvedChrome.prompts;
  const rawOverride = section === 'topBar' ? chromeConfig?.topBar : chromeConfig?.prompts;
  const hasOverrides = Boolean(rawOverride && Object.keys(rawOverride).length > 0);
  const title = section === 'topBar' ? 'Top Action Bar' : 'Prompts, Hints & Toasts';
  const subtitle =
    section === 'topBar'
      ? 'Level title, Map, Bag, Camera View, Pause, Sound, Restart & Bubbles buttons.'
      : 'Action prompts ("Press E to use Crafting Bench"), bottom control hints & toasts.';

  const shapeOptions = HUD_WIDGET_SHAPES.filter((s) => CHROME_SHAPES.includes(s.id));

  return (
    <>
      <div className="p-4 pb-3 border-b-2 border-[#365B43] space-y-2 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-black truncate">{title}</h3>
          <button
            type="button"
            onClick={onBackToGlobal}
            className="text-[10.5px] font-bold text-[#D99B26] dark:text-[#F3C454] hover:underline whitespace-nowrap"
          >
            Done
          </button>
        </div>
        <p className="text-[11px] text-slate-600 dark:text-[#AFC3B4] leading-snug">{subtitle}</p>
        <div className="flex items-center gap-1.5 pt-0.5">
          <button
            type="button"
            onClick={onCopyToOtherSection}
            className="flex-1 py-1.5 px-2 rounded-lg bg-[#F3C454] hover:bg-[#F7CF6A] border-2 border-[#2F503B] text-[#171C18] text-[10.5px] font-black inline-flex items-center justify-center gap-1 whitespace-nowrap"
          >
            <Copy size={10} />
            <span>{section === 'topBar' ? 'Copy to Prompts' : 'Copy to Top Bar'}</span>
          </button>
          <button
            type="button"
            disabled={!hasOverrides}
            onClick={onResetToTheme}
            title="Clear custom overrides so this section inherits the active HUD theme"
            className="py-1.5 px-2.5 rounded-lg bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] hover:border-[#F3C454] text-[10.5px] font-bold text-slate-700 dark:text-[#E5E0D3] inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-40"
          >
            <RotateCcw size={10} />
            <span>Sync Theme</span>
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto maker-scroll p-4 space-y-4">
        {/* Visibility Toggles */}
        <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
          <FieldLabel text="Visibility & Badges" />
          {section === 'topBar' ? (
            <label className="flex items-center justify-between gap-2 text-xs font-semibold cursor-pointer">
              <span>Show Top Action Bar</span>
              <input
                type="checkbox"
                checked={resolvedChrome.showTopBar}
                onChange={(e) =>
                  onUpdateChromeFlags('toggle top action bar', (prev) => ({
                    ...prev,
                    showTopBar: e.target.checked,
                  }))
                }
                className="accent-[#F3C454] w-4 h-4"
              />
            </label>
          ) : (
            <label className="flex items-center justify-between gap-2 text-xs font-semibold cursor-pointer">
              <span>Show Bottom Control Hint Strip</span>
              <input
                type="checkbox"
                checked={resolvedChrome.showControlHints}
                onChange={(e) =>
                  onUpdateChromeFlags('toggle control hint strip', (prev) => ({
                    ...prev,
                    showControlHints: e.target.checked,
                  }))
                }
                className="accent-[#F3C454] w-4 h-4"
              />
            </label>
          )}
          <label className="flex items-center justify-between gap-2 text-xs font-semibold cursor-pointer">
            <span>Show Keycap Badges (E, M, I, V)</span>
            <input
              type="checkbox"
              checked={resolvedChrome.showKeycapBadges}
              onChange={(e) =>
                onUpdateChromeFlags('toggle keycap badges', (prev) => ({
                  ...prev,
                  showKeycapBadges: e.target.checked,
                }))
              }
              className="accent-[#F3C454] w-4 h-4"
            />
          </label>
        </div>

        {/* Surface Material / Texture */}
        <div className="space-y-1.5">
          <FieldLabel text="Surface Material & Texture" />
          <div className="grid grid-cols-3 gap-1.5">
            {HUD_SURFACE_TEXTURES.map((tex) => {
              const active = el.surfaceTexture === tex.id;
              return (
                <button
                  key={tex.id}
                  type="button"
                  onClick={() =>
                    onUpdateElement(`chrome texture ${tex.label}`, (prev) => ({
                      ...prev,
                      surfaceTexture: tex.id,
                      bgHex: tex.defaultBgHex,
                      borderHex: tex.defaultBorderHex,
                      textHex: tex.defaultTextHex,
                    }))
                  }
                  className={`p-1.5 rounded-xl border-2 text-left transition-colors ${
                    active
                      ? 'border-[#F3C454] bg-[#F3C454]/20'
                      : 'border-[#365B43] bg-[#D1E2CE] dark:bg-[#0F1C14] hover:border-[#F3C454]/60'
                  }`}
                >
                  <div
                    className="w-full h-3.5 rounded-md mb-1 border border-black/25"
                    style={{ background: tex.previewBg }}
                  />
                  <div className="text-[10px] font-bold truncate">{tex.label}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Colors */}
        <div className="space-y-2 pt-3 border-t-2 border-[#365B43]">
          <FieldLabel text="Colors & Accents" />
          <div className="grid grid-cols-4 gap-1.5">
            {(
              [
                { key: 'bgHex', label: 'Fill', val: el.bgHex },
                { key: 'borderHex', label: 'Border', val: el.borderHex },
                { key: 'textHex', label: 'Text', val: el.textHex },
                { key: 'accentHex', label: 'Accent', val: el.accentHex },
              ] as const
            ).map(({ key, label, val }) => {
              const pickerHex = val.startsWith('#') && val.length >= 4 ? val.slice(0, 7) : '#1E293B';
              return (
                <label
                  key={key}
                  className="flex flex-col items-center gap-1 p-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] cursor-pointer"
                >
                  <input
                    type="color"
                    value={pickerHex}
                    onChange={(e) =>
                      onUpdateElement(
                        `chrome ${label.toLowerCase()} color`,
                        (prev) => ({ ...prev, [key]: e.target.value }),
                        false
                      )
                    }
                    className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent"
                  />
                  <span className="text-[9.5px] font-bold text-slate-600 dark:text-[#AFC3B4]">
                    {label}
                  </span>
                </label>
              );
            })}
          </div>
        </div>

        {/* Shape & Frame */}
        <div className="space-y-2.5 pt-3 border-t-2 border-[#365B43]">
          <FieldLabel text="Shape & Borders" />
          <div className="grid grid-cols-4 gap-1">
            {shapeOptions.map((sh) => {
              const active = el.shape === sh.id;
              return (
                <button
                  key={sh.id}
                  type="button"
                  onClick={() =>
                    onUpdateElement(`chrome shape ${sh.label}`, (prev) => ({
                      ...prev,
                      shape: sh.id,
                    }))
                  }
                  className={`py-1.5 px-1 rounded-lg text-[10px] font-extrabold border-2 truncate transition-colors ${
                    active
                      ? 'border-[#2F503B] bg-[#F3C454] text-[#171C18]'
                      : 'border-[#365B43] bg-[#D1E2CE] dark:bg-[#0F1C14] text-slate-700 dark:text-[#AFC3B4]'
                  }`}
                >
                  {sh.label}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-3 gap-1">
            {HUD_BORDER_STYLES.map((bs) => {
              const active = el.borderStyle === bs.id;
              return (
                <button
                  key={bs.id}
                  type="button"
                  onClick={() =>
                    onUpdateElement(`chrome border ${bs.label}`, (prev) => ({
                      ...prev,
                      borderStyle: bs.id,
                    }))
                  }
                  className={`py-1 px-1.5 rounded-lg text-[10px] font-extrabold border-2 truncate ${
                    active
                      ? 'border-[#2F503B] bg-[#F3C454] text-[#171C18]'
                      : 'border-[#365B43] bg-[#D1E2CE] dark:bg-[#0F1C14] text-slate-700 dark:text-[#AFC3B4]'
                  }`}
                >
                  {bs.label}
                </button>
              );
            })}
          </div>

          <label className="block space-y-1">
            <div className="flex justify-between text-[11px] font-semibold">
              <span>Opacity</span>
              <span className="tabular-nums text-slate-500">{Math.round(el.opacity * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.18}
              max={1}
              step={0.02}
              value={el.opacity}
              onChange={(e) =>
                onUpdateElement(
                  'chrome opacity',
                  (prev) => ({ ...prev, opacity: Number(e.target.value) }),
                  false
                )
              }
              className="w-full accent-[#F3C454]"
            />
          </label>

          <label className="block space-y-1">
            <div className="flex justify-between text-[11px] font-semibold">
              <span>Corner Radius</span>
              <span className="tabular-nums text-slate-500">{Math.round(el.cornerRadius)}px</span>
            </div>
            <input
              type="range"
              min={0}
              max={28}
              step={1}
              value={el.cornerRadius}
              onChange={(e) =>
                onUpdateElement(
                  'chrome corner radius',
                  (prev) => ({ ...prev, cornerRadius: Number(e.target.value) }),
                  false
                )
              }
              className="w-full accent-[#7C5CFF]"
            />
          </label>

          <label className="block space-y-1">
            <div className="flex justify-between text-[11px] font-semibold">
              <span>Border Thickness</span>
              <span className="tabular-nums text-slate-500">{el.borderWidth.toFixed(1)}px</span>
            </div>
            <input
              type="range"
              min={0}
              max={5}
              step={0.5}
              value={el.borderWidth}
              onChange={(e) =>
                onUpdateElement(
                  'chrome border width',
                  (prev) => ({ ...prev, borderWidth: Number(e.target.value) }),
                  false
                )
              }
              className="w-full accent-[#7C5CFF]"
            />
          </label>

          <label className="block space-y-1">
            <div className="flex justify-between text-[11px] font-semibold">
              <span>Outer Glow</span>
              <span className="tabular-nums text-slate-500">
                {Math.round(el.glowIntensity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={el.glowIntensity}
              onChange={(e) =>
                onUpdateElement(
                  'chrome glow',
                  (prev) => ({ ...prev, glowIntensity: Number(e.target.value) }),
                  false
                )
              }
              className="w-full accent-[#7C5CFF]"
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1">
              <div className="flex justify-between text-[10.5px] font-semibold">
                <span>Burned Edges</span>
                <span className="tabular-nums text-slate-500">
                  {Math.round(el.burnedEdges * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={el.burnedEdges}
                onChange={(e) =>
                  onUpdateElement(
                    'chrome burned edges',
                    (prev) => ({ ...prev, burnedEdges: Number(e.target.value) }),
                    false
                  )
                }
                className="w-full accent-[#7C5CFF]"
              />
            </label>
            <label className="block space-y-1">
              <div className="flex justify-between text-[10.5px] font-semibold">
                <span>Shadow Depth</span>
                <span className="tabular-nums text-slate-500">
                  {Math.round(el.shadowDepth * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={el.shadowDepth}
                onChange={(e) =>
                  onUpdateElement(
                    'chrome shadow depth',
                    (prev) => ({ ...prev, shadowDepth: Number(e.target.value) }),
                    false
                  )
                }
                className="w-full accent-[#7C5CFF]"
              />
            </label>
          </div>
        </div>

        {/* Typography */}
        <div className="space-y-2.5 pt-3 border-t-2 border-[#365B43]">
          <div className="flex items-center justify-between gap-2">
            <FieldLabel text="Typeface & Lettering" />
            <button
              type="button"
              disabled={loadingCustomFont}
              onClick={onTriggerLoadFont}
              title="Load a .ttf, .otf, .woff, or .woff2 typeface into the list"
              className="px-2 py-1 rounded-lg bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] hover:border-[#F3C454] text-[#D99B26] dark:text-[#F3C454] text-[10.5px] font-bold inline-flex items-center gap-1 transition-colors disabled:opacity-50"
            >
              <Upload size={11} />
              <span>{loadingCustomFont ? 'Loading...' : 'Load Font'}</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <select
              value={el.fontFamily}
              onChange={(e) =>
                onUpdateElement('chrome typeface', (prev) => ({
                  ...prev,
                  fontFamily: e.target.value as ChatFontId,
                }))
              }
              className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-semibold"
            >
              {customFonts.length > 0 && (
                <optgroup label="Loaded Custom Typefaces">
                  {customFonts.map((f) => (
                    <option key={f.id} value={f.id} className="bg-white dark:bg-[#15251B]">
                      {f.label} (Custom)
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="Built-in Typefaces">
                {CHAT_FONT_OPTIONS.map((f) => (
                  <option key={f.id} value={f.id} className="bg-white dark:bg-[#15251B]">
                    {f.label} — {f.sample}
                  </option>
                ))}
              </optgroup>
            </select>
            {customFonts.some((f) => f.id === el.fontFamily) && (
              <button
                type="button"
                onClick={() => {
                  const cf = customFonts.find((f) => f.id === el.fontFamily);
                  if (cf) onRemoveCustomFont(cf.id, cf.label);
                }}
                title="Remove selected custom typeface"
                className="p-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 transition-colors shrink-0"
              >
                <Trash2 size={13} />
              </button>
            )}
          </div>

          <label className="block space-y-1">
            <div className="flex items-center justify-between text-[11px] font-semibold">
              <span>Typeface Size</span>
              <div className="flex items-center gap-1.5">
                <span className="tabular-nums text-slate-600 dark:text-[#AFC3B4]">
                  {el.fontSize ? `${el.fontSize}px` : 'Auto'}
                </span>
                {rawOverride?.fontSize !== undefined && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      onUpdateElement('reset chrome font size', (prev) => ({
                        ...prev,
                        fontSize: undefined,
                      }));
                    }}
                    className="text-[10px] font-bold text-[#D99B26] dark:text-[#F3C454] hover:underline"
                  >
                    Auto
                  </button>
                )}
              </div>
            </div>
            <input
              type="range"
              min={8}
              max={24}
              step={1}
              value={el.fontSize ?? 12}
              onChange={(e) =>
                onUpdateElement(
                  'chrome font size',
                  (prev) => ({ ...prev, fontSize: Number(e.target.value) }),
                  false
                )
              }
              className="w-full accent-[#F3C454]"
            />
          </label>

          <label className="block space-y-1">
            <div className="flex items-center justify-between text-[11px] font-semibold">
              <span>Kerning</span>
              <div className="flex items-center gap-1.5">
                <span className="tabular-nums text-slate-600 dark:text-[#AFC3B4]">
                  {(el.letterSpacing ?? 0) > 0
                    ? `+${(el.letterSpacing ?? 0).toFixed(2).replace(/\.00$/, '')}px`
                    : `${(el.letterSpacing ?? 0).toFixed(2).replace(/\.00$/, '')}px`}
                </span>
                {el.letterSpacing !== undefined && el.letterSpacing !== 0 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      onUpdateElement('reset chrome kerning', (prev) => ({
                        ...prev,
                        letterSpacing: 0,
                      }));
                    }}
                    className="text-[10px] font-bold text-[#D99B26] dark:text-[#F3C454] hover:underline"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>
            <input
              type="range"
              min={-2}
              max={6}
              step={0.25}
              value={el.letterSpacing ?? 0}
              onChange={(e) =>
                onUpdateElement(
                  'chrome kerning',
                  (prev) => ({ ...prev, letterSpacing: Number(e.target.value) }),
                  false
                )
              }
              className="w-full accent-[#F3C454]"
            />
          </label>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() =>
                onUpdateElement('toggle chrome uppercase', (prev) => ({
                  ...prev,
                  uppercase: !el.uppercase,
                }))
              }
              className={`py-1.5 px-2 rounded-xl text-[11px] font-extrabold border-2 transition-colors whitespace-nowrap ${
                el.uppercase
                  ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                  : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43] text-slate-700 dark:text-[#AFC3B4]'
              }`}
            >
              ALL CAPS
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateElement('toggle chrome text glow', (prev) => ({
                  ...prev,
                  textGlow: !el.textGlow,
                }))
              }
              className={`py-1.5 px-2 rounded-xl text-[11px] font-extrabold border-2 transition-colors whitespace-nowrap ${
                el.textGlow
                  ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                  : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43] text-slate-700 dark:text-[#AFC3B4]'
              }`}
            >
              Text Glow
            </button>
          </div>
        </div>
      </div>
    </>
  );
};

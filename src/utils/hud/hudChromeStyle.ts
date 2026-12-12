import type React from 'react';
import { getHudThemePreset } from '../../data/hudStylePresets';
import type {
  ChatFontId,
  HudBorderStyle,
  HudChromeElementStyle,
  HUDProfile,
  HudSurfaceTexture,
  HudWidgetShape,
} from '../../types/maker';
import {
  buildSurfaceVisualStyles,
  getHudFontStack,
  hexToRgba,
} from './hudMaterials';

export interface ResolvedHudChromeElement {
  surfaceTexture: HudSurfaceTexture;
  shape: HudWidgetShape;
  bgHex: string;
  borderHex: string;
  textHex: string;
  accentHex: string;
  glowHex: string;
  borderStyle: HudBorderStyle;
  borderWidth: number;
  cornerRadius: number;
  opacity: number;
  edgeWear: number;
  burnedEdges: number;
  paperTears: number;
  glowIntensity: number;
  shadowDepth: number;
  fontFamily: ChatFontId;
  fontSize?: number;
  letterSpacing?: number;
  uppercase: boolean;
  textGlow: boolean;
}

export interface ResolvedHudChrome {
  matchHudTheme: boolean;
  showTopBar: boolean;
  showControlHints: boolean;
  showKeycapBadges: boolean;
  topBar: ResolvedHudChromeElement;
  prompts: ResolvedHudChromeElement;
}

const FALLBACK_CHROME_BASE: ResolvedHudChromeElement = {
  surfaceTexture: 'smooth',
  shape: 'rounded',
  bgHex: '#0F1521',
  borderHex: 'rgba(255,255,255,0.18)',
  textHex: '#FFFFFF',
  accentHex: '#F59E0B',
  glowHex: '#7C5CFF',
  borderStyle: 'solid',
  borderWidth: 1.5,
  cornerRadius: 12,
  opacity: 0.88,
  edgeWear: 0,
  burnedEdges: 0,
  paperTears: 0,
  glowIntensity: 0,
  shadowDepth: 0.35,
  fontFamily: 'sans',
  fontSize: undefined,
  letterSpacing: undefined,
  uppercase: false,
  textGlow: false,
};

function deriveThemeBaseFromHud(hud: HUDProfile): ResolvedHudChromeElement {
  const preset = hud.presetId ? getHudThemePreset(hud.presetId) : undefined;
  const samplePanel =
    hud.widgets.find(
      (w) =>
        w.kind !== 'joystick' &&
        w.kind !== 'actionButton' &&
        w.kind !== 'pauseButton' &&
        w.kind !== 'minimap'
    ) ?? hud.widgets[0];

  // Clamp shapes that distort wide horizontal bars/prompts poorly to rounded
  const rawShape = samplePanel?.shape ?? preset?.panelShape ?? 'rounded';
  const safeShape: HudWidgetShape =
    rawShape === 'hex' || rawShape === 'diamond' || rawShape === 'shield' || rawShape === 'cloud'
      ? 'rounded'
      : rawShape;

  const accentHex =
    samplePanel?.accentHex ??
    samplePanel?.fillHex ??
    preset?.glowHex ??
    FALLBACK_CHROME_BASE.accentHex;

  return {
    surfaceTexture:
      hud.defaultTexture ?? samplePanel?.surfaceTexture ?? preset?.surfaceTexture ?? 'smooth',
    shape: safeShape,
    bgHex: samplePanel?.bgHex ?? preset?.bgHex ?? FALLBACK_CHROME_BASE.bgHex,
    borderHex: samplePanel?.borderHex ?? preset?.borderHex ?? FALLBACK_CHROME_BASE.borderHex,
    textHex: samplePanel?.textHex ?? preset?.textHex ?? FALLBACK_CHROME_BASE.textHex,
    accentHex,
    glowHex: samplePanel?.glowHex ?? preset?.glowHex ?? accentHex,
    borderStyle: samplePanel?.borderStyle ?? preset?.borderStyle ?? 'solid',
    borderWidth: samplePanel?.borderWidth ?? preset?.borderWidth ?? 1.5,
    cornerRadius: Math.min(28, samplePanel?.cornerRadius ?? preset?.cornerRadius ?? 12),
    opacity: Math.max(
      0.22,
      Math.min(1, hud.defaultOpacity ?? samplePanel?.opacity ?? preset?.opacity ?? 0.88)
    ),
    edgeWear: samplePanel?.edgeWear ?? preset?.edgeWear ?? 0,
    burnedEdges: samplePanel?.burnedEdges ?? preset?.burnedEdges ?? 0,
    paperTears: samplePanel?.paperTears ?? preset?.paperTears ?? 0,
    glowIntensity: samplePanel?.glowIntensity ?? preset?.glowIntensity ?? 0,
    shadowDepth: samplePanel?.shadowDepth ?? preset?.shadowDepth ?? 0.35,
    fontFamily: hud.defaultFontFamily ?? samplePanel?.fontFamily ?? preset?.fontFamily ?? 'sans',
    fontSize: hud.defaultFontSize ?? samplePanel?.fontSize,
    letterSpacing: hud.defaultLetterSpacing ?? samplePanel?.letterSpacing,
    uppercase: Boolean(samplePanel?.uppercase ?? preset?.uppercase ?? false),
    textGlow: Boolean(samplePanel?.textGlow ?? preset?.textGlow ?? false),
  };
}

function mergeChromeElement(
  base: ResolvedHudChromeElement,
  override?: HudChromeElementStyle
): ResolvedHudChromeElement {
  if (!override) return base;
  return {
    surfaceTexture: override.surfaceTexture ?? base.surfaceTexture,
    shape: override.shape ?? base.shape,
    bgHex: override.bgHex ?? base.bgHex,
    borderHex: override.borderHex ?? base.borderHex,
    textHex: override.textHex ?? base.textHex,
    accentHex: override.accentHex ?? base.accentHex,
    glowHex: override.glowHex ?? override.accentHex ?? base.glowHex,
    borderStyle: override.borderStyle ?? base.borderStyle,
    borderWidth: override.borderWidth ?? base.borderWidth,
    cornerRadius: override.cornerRadius ?? base.cornerRadius,
    opacity: override.opacity ?? base.opacity,
    edgeWear: override.edgeWear ?? base.edgeWear,
    burnedEdges: override.burnedEdges ?? base.burnedEdges,
    paperTears: override.paperTears ?? base.paperTears,
    glowIntensity: override.glowIntensity ?? base.glowIntensity,
    shadowDepth: override.shadowDepth ?? base.shadowDepth,
    fontFamily: override.fontFamily ?? base.fontFamily,
    fontSize: override.fontSize !== undefined ? override.fontSize : base.fontSize,
    letterSpacing:
      override.letterSpacing !== undefined ? override.letterSpacing : base.letterSpacing,
    uppercase: override.uppercase !== undefined ? override.uppercase : base.uppercase,
    textGlow: override.textGlow !== undefined ? override.textGlow : base.textGlow,
  };
}

export function resolveHudChrome(hud: HUDProfile): ResolvedHudChrome {
  const cfg = hud.chrome;
  const matchHudTheme = cfg?.matchHudTheme !== false;
  const base = matchHudTheme ? deriveThemeBaseFromHud(hud) : FALLBACK_CHROME_BASE;

  return {
    matchHudTheme,
    showTopBar: cfg?.showTopBar !== false,
    showControlHints: cfg?.showControlHints !== false,
    showKeycapBadges: cfg?.showKeycapBadges !== false,
    topBar: mergeChromeElement(base, cfg?.topBar),
    prompts: mergeChromeElement(
      {
        ...base,
        opacity: Math.max(0.45, Math.min(1, base.opacity + 0.04)),
      },
      cfg?.prompts
    ),
  };
}

export interface BuiltChromeInlineStyles {
  style: React.CSSProperties;
  burnOverlayStyle?: React.CSSProperties;
  keycapStyle: React.CSSProperties;
  accentHex: string;
  textHex: string;
}

export function buildChromeElementStyles(
  el: ResolvedHudChromeElement,
  opts?: {
    seed?: number;
    active?: boolean;
    activeBgHex?: string;
    activeTextHex?: string;
    borderOverrideHex?: string;
    defaultFontSizePx?: number;
    fontSizeOffset?: number;
  }
): BuiltChromeInlineStyles {
  const seed = opts?.seed ?? 7;
  const effectiveBg = opts?.active ? opts.activeBgHex ?? el.accentHex : el.bgHex;
  const effectiveBorder = opts?.active
    ? opts.activeBgHex ?? el.accentHex
    : opts?.borderOverrideHex ?? el.borderHex;
  const effectiveText = opts?.active ? opts.activeTextHex ?? '#FFFFFF' : el.textHex;

  const surface = buildSurfaceVisualStyles({
    surfaceTexture: opts?.active ? 'smooth' : el.surfaceTexture,
    shape: el.shape,
    bgHex: effectiveBg,
    borderHex: effectiveBorder,
    borderStyle: el.borderStyle,
    borderWidth: el.borderWidth,
    cornerRadius: el.cornerRadius,
    edgeWear: 0, // Keep chrome crisp without heavy SVG displacement clipping small badges
    burnedEdges: opts?.active ? 0 : el.burnedEdges,
    paperTears: opts?.active ? 0 : el.paperTears * 0.65,
    glowIntensity: opts?.active ? Math.max(0.35, el.glowIntensity) : el.glowIntensity,
    glowHex: opts?.active ? effectiveBg : el.glowHex,
    shadowDepth: el.shadowDepth,
    opacity: opts?.active ? 0.96 : el.opacity,
    seed,
  });

  const fontStack = getHudFontStack(el.fontFamily);
  const resolvedSize =
    el.fontSize !== undefined
      ? Math.max(8, el.fontSize + (opts?.fontSizeOffset ?? 0))
      : opts?.defaultFontSizePx;

  const style: React.CSSProperties = {
    ...surface.surfaceStyle,
    color: effectiveText,
    fontFamily: fontStack,
    fontSize: resolvedSize !== undefined ? `${resolvedSize}px` : undefined,
    letterSpacing: el.letterSpacing !== undefined ? `${el.letterSpacing}px` : undefined,
    textTransform: el.uppercase ? 'uppercase' : undefined,
    textShadow: el.textGlow ? `0 0 8px ${el.glowHex}` : undefined,
  };

  const keycapBg = el.bgHex.startsWith('#')
    ? hexToRgba(el.accentHex, 0.22)
    : 'rgba(255,255,255,0.16)';

  const keycapStyle: React.CSSProperties = {
    backgroundColor: keycapBg,
    border: `1px solid ${hexToRgba(el.accentHex, 0.45)}`,
    color: el.textHex,
    fontFamily: fontStack,
    letterSpacing: el.letterSpacing !== undefined ? `${el.letterSpacing}px` : undefined,
  };

  return {
    style,
    burnOverlayStyle: surface.burnOverlayStyle,
    keycapStyle,
    accentHex: el.accentHex,
    textHex: effectiveText,
  };
}

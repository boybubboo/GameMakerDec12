import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Compass,
  GripHorizontal,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type { WorldLandRegion } from '../../types/maker';
import { LAND_REGION_PALETTE, WORLD_TERRAIN_YELLOW } from '../../utils/world/worldMap';
import {
  DrawnFlagLandIcon,
  DrawnLightbulbIcon,
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from './DrawnWorldIcons';

export type WorldBuildStep = 'paintWorld' | 'paintLands' | 'shapeLand' | 'populateLand';

export type TutorialSpotlightId =
  | 'paintWorldLand'
  | 'paintWorldOcean'
  | 'nextToPaintLands'
  | 'paintRegionBrush'
  | 'landNameColorCard'
  | 'addNeighborLand'
  | 'nextToShapeLand'
  | 'shapeMountains'
  | 'shapeWater'
  | 'shapeTrees'
  | 'nextToPopulate'
  | 'populateCast'
  | 'nextToPlay'
  | null;

export interface WorldGuideCopy {
  stepIndex: 1 | 2 | 3 | 4;
  stepName: string;
  headline: string;
  body: string;
  hint?: string;
  spotlight: TutorialSpotlightId;
}

export const SKEUO_CHROME_BAR =
  'bg-[#162D1F] border-[3px] border-[#3F6E51] text-[#F7F3E9] shadow-[inset_0_2px_0_rgba(255,255,255,0.22),inset_0_-3px_0_rgba(0,0,0,0.45),0_6px_0_rgba(7,16,11,0.62),0_14px_28px_rgba(0,0,0,0.42)]';

export const SKEUO_LIGHT_PANEL =
  'bg-[#E6F0E4] dark:bg-[#13261B] border-[3px] border-[#365B43] dark:border-[#3F6E51] text-[#17281E] dark:text-[#F7F3E9] shadow-[inset_0_2px_0_rgba(255,255,255,0.45),dark:inset_0_2px_0_rgba(255,255,255,0.14),0_7px_0_rgba(10,20,14,0.52),0_18px_36px_rgba(0,0,0,0.42)]';

export const SKEUO_YELLOW_SPOTLIGHT =
  'ring-[4px] ring-[#F3C454] ring-offset-[3px] ring-offset-[#0B1C12] shadow-[0_0_28px_rgba(243,196,84,0.72)]';

/**
 * Renders inline **emphasized** button names and key terms in high-contrast bold
 * while keeping surrounding helper text lighter so actions pop at a glance.
 */
export function renderEmphasisText(
  text: string,
  tone: 'dark' | 'darkHint' | 'panel' = 'dark'
): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  const strongClass =
    tone === 'panel'
      ? 'font-black text-[#0F2618] dark:text-[#FBE08B]'
      : tone === 'darkHint'
      ? 'font-black text-[#FFF1B8]'
      : 'font-black text-[#FBE08B]';

  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={i} className={strongClass}>
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

export interface SkeuoHoverTipProps {
  title: string;
  description: string;
  tip?: string;
  placement?: 'right' | 'left' | 'top' | 'bottom';
  className?: string;
  children: React.ReactNode;
}

/**
 * Friendly, bold, decent-sized hover card explaining any tool or button in plain kid-friendly language.
 */
export const SkeuoHoverTip: React.FC<SkeuoHoverTipProps> = ({
  title,
  description,
  tip,
  placement = 'right',
  className = '',
  children,
}) => {
  const [open, setOpen] = useState(false);

  const posClass =
    placement === 'right'
      ? 'left-full top-1/2 -translate-y-1/2 ml-3.5'
      : placement === 'left'
      ? 'right-full top-1/2 -translate-y-1/2 mr-3.5'
      : placement === 'top'
      ? 'bottom-full left-1/2 -translate-x-1/2 mb-3'
      : 'top-full left-1/2 -translate-x-1/2 mt-3';

  return (
    <div
      className={`relative ${className}`}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      {children}
      {open && (
        <div
          role="tooltip"
          className={`pointer-events-none absolute ${posClass} z-50 w-64 rounded-2xl bg-[#13291C] border-[3px] border-[#F3C454] px-3.5 py-3 text-left shadow-[inset_0_2px_0_rgba(255,255,255,0.18),0_10px_28px_rgba(0,0,0,0.65)]`}
        >
          <div className="text-[13px] font-display font-black uppercase tracking-wide text-[#F3C454] leading-snug">
            {title}
          </div>
          <p className="mt-1 text-xs font-medium text-[#E4ECE6] leading-relaxed">
            {renderEmphasisText(description, 'dark')}
          </p>
          {tip && (
            <p className="mt-1.5 pt-1.5 border-t border-white/15 text-[11px] font-semibold text-[#8CE6B8] leading-snug">
              {renderEmphasisText(tip, 'darkHint')}
            </p>
          )}
        </div>
      )}
    </div>
  );
};

export interface SkeuoToolButtonProps {
  label: string;
  icon: React.ReactNode;
  active?: boolean;
  highlighted?: boolean;
  variant?: 'default' | 'green';
  compact?: boolean;
  hoverTitle: string;
  hoverDescription: string;
  hoverTip?: string;
  onClick: () => void;
  testId?: string;
}

/**
 * Large, fun, tactile skeuomorphic embossed left-rail tool button with recessed icon well,
 * optional yellow tutorial spotlight frame, and friendly hover tooltip card.
 */
export const SkeuoToolButton: React.FC<SkeuoToolButtonProps> = ({
  label,
  icon,
  active = false,
  highlighted = false,
  variant = 'default',
  compact = false,
  hoverTitle,
  hoverDescription,
  hoverTip,
  onClick,
  testId,
}) => {
  const surfaceClass = active
    ? 'bg-gradient-to-b from-[#FBE08B] via-[#F3C454] to-[#E2AD34] border-[#294734] text-[#171C18] shadow-[inset_0_2px_0_rgba(255,255,255,0.85),inset_0_-4px_0_rgba(155,100,10,0.48),0_6px_0_rgba(8,18,12,0.68),0_12px_20px_rgba(0,0,0,0.38)]'
    : variant === 'green'
    ? 'bg-gradient-to-b from-[#34CF85] via-[#2BB673] to-[#21965D] border-[#1F402C] text-white shadow-[inset_0_2px_0_rgba(255,255,255,0.45),inset_0_-4px_0_rgba(12,68,39,0.55),0_6px_0_rgba(8,18,12,0.68),0_12px_20px_rgba(0,0,0,0.38)]'
    : 'bg-gradient-to-b from-[#254733] via-[#1C3827] to-[#142A1D] hover:from-[#2C543D] hover:via-[#224430] hover:to-[#193323] border-[#3F6E51] text-[#F5F1E6] shadow-[inset_0_2px_0_rgba(255,255,255,0.24),inset_0_-4px_0_rgba(0,0,0,0.48),0_6px_0_rgba(8,18,12,0.68),0_12px_20px_rgba(0,0,0,0.38)]';

  const wellClass = active
    ? 'bg-[#D9A32A]/45 border-[#9E6E0C]/45 shadow-[inset_0_2px_4px_rgba(92,58,0,0.32),0_1px_0_rgba(255,255,255,0.65)]'
    : variant === 'green'
    ? 'bg-[#176E43]/45 border-white/20 shadow-[inset_0_2px_4px_rgba(0,0,0,0.35),0_1px_0_rgba(255,255,255,0.28)]'
    : 'bg-[#0E1E15]/65 border-[#497B5C]/45 shadow-[inset_0_3px_5px_rgba(0,0,0,0.55),0_1px_0_rgba(255,255,255,0.16)]';

  return (
    <SkeuoHoverTip
      title={hoverTitle}
      description={hoverDescription}
      tip={hoverTip}
      placement="right"
      className="pointer-events-auto"
    >
      <div className="relative">
        {highlighted && (
          <div className="pointer-events-none absolute -top-3 left-1/2 -translate-x-1/2 z-20 px-2 py-0.5 rounded-md bg-[#F3C454] border-2 border-[#1B3324] text-[9px] font-black uppercase tracking-wider text-[#171C18] whitespace-nowrap shadow-md">
            Try This
          </div>
        )}
        <button
          type="button"
          data-testid={testId}
          onClick={onClick}
          className={`${
            compact
              ? 'w-[80px] sm:w-[84px] py-1.5 px-1 gap-1'
              : 'w-[86px] sm:w-[92px] py-2.5 px-1.5 gap-1.5'
          } rounded-2xl border-[3px] flex flex-col items-center justify-center transition-transform duration-150 active:translate-y-[3px] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#F3C454] ${surfaceClass} ${
            highlighted ? SKEUO_YELLOW_SPOTLIGHT : ''
          }`}
        >
          <span
            className={`${
              compact ? 'w-9 h-9' : 'w-11 h-11'
            } rounded-xl border-2 flex items-center justify-center shrink-0 ${wellClass}`}
          >
            {icon}
          </span>
          <span
            className={`${
              compact ? 'text-[10px]' : 'text-[11px]'
            } font-black leading-tight text-center tracking-tight whitespace-nowrap`}
          >
            {label}
          </span>
        </button>
      </div>
    </SkeuoHoverTip>
  );
};

export interface WorldGuideBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
  containerWidth: number;
  containerHeight: number;
}

export interface WorldGuideCardProps {
  guide: WorldGuideCopy;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onBoundsChange?: (bounds: WorldGuideBounds) => void;
  extraAction?: {
    label: string;
    hoverTitle: string;
    hoverDescription: string;
    icon?: React.ReactNode;
    variant?: 'dark' | 'green' | 'subtle';
    onClick: () => void;
  } | null;
}

const STEP_LABELS = ['World', 'Lands', 'Shape', 'Populate'] as const;

/**
 * Upper-left collapsible, draggable contextual tutorial & inspiration card.
 * Tucked cleanly into the top-left corner above the tool rail by default, and freely moveable anywhere on the map.
 */
export const WorldGuideCard: React.FC<WorldGuideCardProps> = ({
  guide,
  collapsed,
  onToggleCollapsed,
  onBoundsChange,
  extraAction,
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const lastBoundsRef = useRef<WorldGuideBounds | null>(null);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStateRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startOffsetX: number;
    startOffsetY: number;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
  } | null>(null);

  // Keep dragged card safely inside its container if the window resizes & report live bounds to left tool rail
  useLayoutEffect(() => {
    const reportBounds = () => {
      const el = cardRef.current;
      const parent = el?.offsetParent as HTMLElement | null;
      if (!el || !parent || !onBoundsChange) return;
      const left = 12 + offset.x;
      const top = 12 + offset.y;
      const next: WorldGuideBounds = {
        left,
        top,
        right: left + el.offsetWidth,
        bottom: top + el.offsetHeight,
        containerWidth: parent.clientWidth,
        containerHeight: parent.clientHeight,
      };
      const prev = lastBoundsRef.current;
      if (
        prev &&
        prev.left === next.left &&
        prev.top === next.top &&
        prev.right === next.right &&
        prev.bottom === next.bottom &&
        prev.containerWidth === next.containerWidth &&
        prev.containerHeight === next.containerHeight
      ) {
        return;
      }
      lastBoundsRef.current = next;
      onBoundsChange(next);
    };

    const handleResize = () => {
      const el = cardRef.current;
      const parent = el?.offsetParent as HTMLElement | null;
      if (!el || !parent) return;
      const maxX = Math.max(0, parent.clientWidth - el.offsetWidth - 24);
      const maxY = Math.max(0, parent.clientHeight - el.offsetHeight - 24);
      setOffset((prev) => ({
        x: Math.max(0, Math.min(maxX, prev.x)),
        y: Math.max(0, Math.min(maxY, prev.y)),
      }));
      reportBounds();
    };

    reportBounds();
    const ro =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => reportBounds()) : null;
    const el = cardRef.current;
    const parent = el?.offsetParent as HTMLElement | null;
    if (ro && el) ro.observe(el);
    if (ro && parent) ro.observe(parent);
    window.addEventListener('resize', handleResize);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', handleResize);
    };
  }, [offset.x, offset.y, collapsed, guide.headline, guide.body, guide.hint, extraAction, onBoundsChange]);

  const handleDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    // Don't start dragging when clicking interactive buttons inside the header
    if ((e.target as HTMLElement).closest('button')) return;
    const el = cardRef.current;
    const parent = el?.offsetParent as HTMLElement | null;
    const maxX = el && parent ? Math.max(0, parent.clientWidth - el.offsetWidth - 24) : 1200;
    const maxY = el && parent ? Math.max(0, parent.clientHeight - el.offsetHeight - 24) : 800;

    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startOffsetX: offset.x,
      startOffsetY: offset.y,
      minX: 0,
      maxX,
      minY: 0,
      maxY,
    };
    setIsDragging(true);
  };

  const handleDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragStateRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    const dx = e.clientX - st.startClientX;
    const dy = e.clientY - st.startClientY;
    setOffset({
      x: Math.max(st.minX, Math.min(st.maxX, st.startOffsetX + dx)),
      y: Math.max(st.minY, Math.min(st.maxY, st.startOffsetY + dy)),
    });
  };

  const handleDragEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragStateRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragStateRef.current = null;
    setIsDragging(false);
  };

  if (collapsed) {
    return (
      <div
        ref={cardRef}
        className="pointer-events-auto absolute top-3 left-3 z-30"
        style={{ transform: `translate3d(${offset.x}px, ${offset.y}px, 0)` }}
      >
        <div
          onPointerDown={handleDragStart}
          onPointerMove={handleDragMove}
          onPointerUp={handleDragEnd}
          onPointerCancel={handleDragEnd}
          className={`inline-flex items-center gap-1.5 pl-2 pr-1.5 py-1.5 rounded-2xl border-[3px] border-[#264231] bg-gradient-to-b from-[#FBE08B] via-[#F3C454] to-[#E2AD34] text-[#171C18] shadow-[inset_0_2px_0_rgba(255,255,255,0.8),inset_0_-3px_0_rgba(155,100,10,0.45),0_5px_0_rgba(8,18,12,0.62)] select-none ${
            isDragging ? 'cursor-grabbing' : 'cursor-grab'
          }`}
        >
          <span
            title="Drag to move guide"
            className="p-1 text-[#4A3204]/70 hover:text-[#171C18] shrink-0"
          >
            <GripHorizontal size={15} />
          </span>
          <SkeuoHoverTip
            title="Show Step-by-Step Guide"
            description="Open helpful tips and creative ideas for what to build next."
            placement="bottom"
          >
            <button
              type="button"
              onClick={onToggleCollapsed}
              className="inline-flex items-center gap-1.5 px-2 py-1 rounded-xl hover:bg-black/10 text-xs font-black transition-colors"
            >
              <DrawnLightbulbIcon size={17} />
              <span>Guide · Step {guide.stepIndex}/4</span>
              <ChevronDown size={15} />
            </button>
          </SkeuoHoverTip>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={cardRef}
      data-testid="world-guide-card"
      style={{ transform: `translate3d(${offset.x}px, ${offset.y}px, 0)` }}
      className="pointer-events-auto absolute top-3 left-3 z-30 w-[340px] sm:w-[370px] max-w-[calc(100vw-24px)] rounded-3xl bg-gradient-to-b from-[#1B3827] to-[#112419] border-[3px] border-[#F3C454] text-[#F7F3E9] shadow-[inset_0_2px_0_rgba(255,255,255,0.22),0_8px_0_rgba(8,18,12,0.65),0_18px_36px_rgba(0,0,0,0.48)]"
    >
      {/* Draggable Header Strip */}
      <div
        onPointerDown={handleDragStart}
        onPointerMove={handleDragMove}
        onPointerUp={handleDragEnd}
        onPointerCancel={handleDragEnd}
        title="Drag to move guide anywhere on the map"
        className={`rounded-t-[21px] px-3.5 py-2 bg-[#0F2116]/80 border-b-2 border-[#355D44] flex items-center justify-between gap-1.5 select-none touch-none ${
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-hidden">
          <GripHorizontal size={15} className="text-[#8FB09C] shrink-0" />
          <span className="w-6 h-6 rounded-lg bg-[#F3C454] border-2 border-[#274432] text-[#171C18] flex items-center justify-center shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.7)]">
            <DrawnLightbulbIcon size={14} />
          </span>
          <span className="text-[10.5px] font-black uppercase tracking-wider text-[#F3C454] min-w-0 flex-1 leading-tight">
            Step {guide.stepIndex} of 4 · {guide.stepName}
          </span>
        </div>
        <button
          type="button"
          onClick={onToggleCollapsed}
          title="Collapse guide"
          aria-label="Collapse guide"
          className="px-2 py-1 rounded-xl bg-white/10 hover:bg-white/18 text-[11px] font-extrabold text-[#DCE8DF] inline-flex items-center gap-1 transition-colors shrink-0"
        >
          <span>Hide</span>
          <ChevronUp size={13} />
        </button>
      </div>

      {/* Main Bold Friendly Guidance */}
      <div className="px-4 py-3.5 space-y-2.5">
        <h2 className="text-[17px] sm:text-[18px] font-display font-black uppercase tracking-tight text-white w-full leading-tight">
          {guide.headline}
        </h2>
        <p className="text-[12.5px] font-medium text-[#DCE8DF] leading-relaxed">
          {renderEmphasisText(guide.body, 'dark')}
        </p>
        {guide.hint && (
          <div className="pt-1.5 border-t border-white/12 text-[11.5px] font-semibold text-[#93EBBF] leading-snug">
            {renderEmphasisText(guide.hint, 'darkHint')}
          </div>
        )}
        {extraAction && (
          <div className="pt-0.5">
            <SkeuoHoverTip
              title={extraAction.hoverTitle}
              description={extraAction.hoverDescription}
              placement="right"
            >
              <button
                type="button"
                onClick={extraAction.onClick}
                className={`w-full min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-xl text-xs transition-colors ${
                  extraAction.variant === 'subtle'
                    ? 'bg-transparent hover:bg-white/5 text-[#DCE8DF] border border-white/20 dark:border-white/15 font-semibold'
                    : `${EMBOSSED_TAB_BASE} ${
                        extraAction.variant === 'green' ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                      }`
                }`}
              >
                {extraAction.icon ?? <RotateCcw size={13} />}
                <span>
                  {extraAction.label}
                  {extraAction.variant === 'subtle' && (
                    <span className="opacity-60 text-[11px] font-normal ml-1.5">(optional)</span>
                  )}
                </span>
              </button>
            </SkeuoHoverTip>
          </div>
        )}
      </div>

      {/* Simple 4-Step Progress Track */}
      <div className="rounded-b-[21px] px-4 py-1.5 bg-[#0D1E14]/80 border-t-2 border-[#2B4E38] grid grid-cols-4 gap-1.5">
        {STEP_LABELS.map((stepLabel, idx) => {
          const stepNum = idx + 1;
          const isCurrent = stepNum === guide.stepIndex;
          const isDone = stepNum < guide.stepIndex;
          return (
            <div key={stepLabel} className="space-y-1">
              <div
                className={`h-1.5 rounded-full transition-colors ${
                  isCurrent
                    ? 'bg-[#F3C454]'
                    : isDone
                    ? 'bg-[#2BB673]'
                    : 'bg-white/15'
                }`}
              />
              <div
                className={`text-[10px] font-black text-center truncate ${
                  isCurrent
                    ? 'text-[#F3C454]'
                    : isDone
                    ? 'text-[#7BE4AE]'
                    : 'text-[#89A393]'
                }`}
              >
                {stepLabel}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export interface PaintWorldRightPanelProps {
  brushRadius: number;
  setBrushRadius: (r: number) => void;
  hasPaintedLand: boolean;
  isErasingOcean: boolean;
  onStartEmptyOcean: () => void;
}

/**
 * Step 1 Right Contextual Panel: strictly Paint Your World brush size & start-fresh control.
 */
export const PaintWorldRightPanel: React.FC<PaintWorldRightPanelProps> = ({
  brushRadius,
  setBrushRadius,
  hasPaintedLand,
  isErasingOcean,
  onStartEmptyOcean,
}) => {
  const presets = [
    { label: 'Small', value: 22, desc: 'Tiny islands & bays' },
    { label: 'Medium', value: 52, desc: 'Shores & peninsulas' },
    { label: 'Big', value: 92, desc: 'Whole continents' },
  ] as const;

  return (
    <div className="flex-1 min-h-0 overflow-y-auto maker-scroll p-4 space-y-4">
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-black uppercase tracking-wider text-[#2E523B] dark:text-[#A4C7B0]">
            {isErasingOcean ? 'Ocean Eraser Size' : 'Land Brush Size'}
          </span>
          <span className="text-sm font-black tabular-nums text-[#B47706] dark:text-[#F3C454]">
            {brushRadius}m
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {presets.map((p) => {
            const active = Math.abs(brushRadius - p.value) <= 12;
            return (
              <button
                key={p.label}
                type="button"
                onClick={() => setBrushRadius(p.value)}
                className={`py-2.5 px-2 rounded-2xl text-xs ${EMBOSSED_TAB_BASE} ${
                  active ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>

        <input
          type="range"
          min={10}
          max={120}
          step={2}
          value={brushRadius}
          onChange={(e) => setBrushRadius(Number(e.target.value))}
          aria-label="Brush size"
          className="w-full h-3 accent-[#F3C454] cursor-pointer"
        />
      </div>

      <div className="border-t-2 border-[#365B43]/30 dark:border-white/12 pt-4 space-y-2.5">
        <div className="text-xs font-black uppercase tracking-wider text-[#2E523B] dark:text-[#A4C7B0]">
          Your World Canvas
        </div>
        <p className="text-xs font-medium text-[#274231] dark:text-[#D5E3D9] leading-relaxed">
          {renderEmphasisText(
            hasPaintedLand
              ? 'Your golden land is ready! Keep drawing new islands with **PAINT LAND**, carve coastlines with **PAINT OCEAN**, or click **NEXT: PAINT YOUR LANDS**.'
              : 'Your ocean is wide open! Drag anywhere on the blue water with **PAINT LAND** to draw your very first island.',
            'panel'
          )}
        </p>

        {hasPaintedLand && (
          <SkeuoHoverTip
            title="Start with an Empty Ocean"
            description="Clears all land back to **EMPTY OCEAN** so you can draw a brand-new world from scratch."
            placement="left"
          >
            <button
              type="button"
              onClick={onStartEmptyOcean}
              className={`w-full inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-2xl text-xs ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
            >
              <RotateCcw size={14} className="text-[#E04F5F]" />
              <span>Clear to Empty Ocean</span>
            </button>
          </SkeuoHoverTip>
        )}
      </div>
    </div>
  );
};

export interface PaintLandsRightPanelProps {
  regions: WorldLandRegion[];
  selectedRegion: WorldLandRegion | null;
  brushRadius: number;
  setBrushRadius: (r: number) => void;
  spotlight: TutorialSpotlightId;
  onSelectRegion: (code: number) => void;
  onAddRegion: () => void;
  onRenameRegion: (id: string, name: string) => void;
  onChangeRegionColor: (id: string, colorHex: string) => void;
  onDeleteRegion: (id: string) => void;
  onEnterLand: (levelId: string) => void;
}

/**
 * Step 2 Right Contextual Panel: Focused on JUST the selected Land — name it, pick its color,
 * add a neighbor Land, or jump inside to build!
 */
export const PaintLandsRightPanel: React.FC<PaintLandsRightPanelProps> = ({
  regions,
  selectedRegion,
  brushRadius,
  setBrushRadius,
  spotlight,
  onSelectRegion,
  onAddRegion,
  onRenameRegion,
  onChangeRegionColor,
  onDeleteRegion,
  onEnterLand,
}) => {
  return (
    <div className="flex-1 min-h-0 overflow-y-auto maker-scroll p-4 space-y-4">
      {/* Compact switcher if multiple lands exist + Add Neighbor Land */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-black uppercase tracking-wider text-[#2E523B] dark:text-[#A4C7B0]">
            Your Lands ({regions.length})
          </span>
        </div>

        {regions.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {regions.map((reg) => {
              const active = selectedRegion?.id === reg.id;
              return (
                <button
                  key={reg.id}
                  type="button"
                  onClick={() => onSelectRegion(reg.code)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs border-[2.5px] font-black transition-all ${
                    active
                      ? 'bg-[#F3C454] border-[#264231] text-[#171C18] shadow-[inset_0_1px_0_rgba(255,255,255,0.7),0_3px_0_rgba(10,20,14,0.4)]'
                      : 'bg-[#D5E4D2] dark:bg-[#1C3526] border-[#365B43] text-[#17281E] dark:text-[#EFE9DB] hover:border-[#F3C454]'
                  }`}
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full border-2 border-black/30 shrink-0"
                    style={{ backgroundColor: reg.colorHex }}
                  />
                  <span className="max-w-[110px] truncate">{reg.name}</span>
                </button>
              );
            })}
          </div>
        )}

        <SkeuoHoverTip
          title="Add a Neighbor Land"
          description="Creates a brand-new **LAND** with its own bright color so you can paint a new kingdom, forest, or island right next door."
          placement="left"
        >
          <div className="relative">
            {spotlight === 'addNeighborLand' && (
              <div className="pointer-events-none absolute -top-3 right-3 z-20 px-2 py-0.5 rounded-md bg-[#F3C454] border-2 border-[#1B3324] text-[9px] font-black uppercase tracking-wider text-[#171C18] shadow-md">
                Try This
              </div>
            )}
            <button
              type="button"
              onClick={onAddRegion}
              className={`w-full inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-2xl text-xs ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN} ${
                spotlight === 'addNeighborLand' ? SKEUO_YELLOW_SPOTLIGHT : ''
              }`}
            >
              <Plus size={16} />
              <span>{regions.length === 0 ? 'Create First Land' : 'Add Neighbor Land'}</span>
            </button>
          </div>
        </SkeuoHoverTip>
      </div>

      {/* Focused Single-Land Editor */}
      {selectedRegion ? (
        <div
          className={`rounded-2xl p-3.5 bg-[#D4E4D1] dark:bg-[#0F2116] border-[3px] border-[#365B43] space-y-3.5 ${
            spotlight === 'landNameColorCard' ? SKEUO_YELLOW_SPOTLIGHT : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <DrawnFlagLandIcon size={22} accent={selectedRegion.colorHex} />
              <span className="text-xs font-black uppercase tracking-wider text-[#264632] dark:text-[#A4C7B0] truncate">
                Selected Land
              </span>
            </div>
            {regions.length > 1 && (
              <SkeuoHoverTip
                title="Remove This Land"
                description="Deletes this **LAND** and clears its painted color back to plain golden ground."
                placement="left"
              >
                <button
                  type="button"
                  onClick={() => onDeleteRegion(selectedRegion.id)}
                  aria-label={`Remove ${selectedRegion.name}`}
                  className={`p-1.5 rounded-xl ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK} hover:text-rose-500`}
                >
                  <Trash2 size={14} />
                </button>
              </SkeuoHoverTip>
            )}
          </div>

          {/* Bold Land Name Input */}
          <label className="block space-y-1.5">
            <span className="text-xs font-black text-[#1E3B29] dark:text-[#DCE8DF]">
              Name Your Land
            </span>
            <input
              type="text"
              value={selectedRegion.name}
              onChange={(e) => onRenameRegion(selectedRegion.id, e.target.value)}
              placeholder="e.g. Emerald Woods, Coral Bay…"
              className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-[#1A3324] border-[3px] border-[#365B43] focus:border-[#F3C454] text-sm font-black text-[#17281E] dark:text-[#F7F3E9] outline-none shadow-[inset_0_2px_4px_rgba(0,0,0,0.12)]"
            />
          </label>

          {/* Tactile Land Color Swatches */}
          <div className="space-y-1.5">
            <span className="text-xs font-black text-[#1E3B29] dark:text-[#DCE8DF]">
              Pick Its Map Color
            </span>
            <div className="grid grid-cols-5 gap-2">
              {LAND_REGION_PALETTE.map((hex) => {
                const picked = selectedRegion.colorHex.toLowerCase() === hex.toLowerCase();
                return (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => onChangeRegionColor(selectedRegion.id, hex)}
                    aria-label={`Pick color ${hex}`}
                    className={`h-9 rounded-xl border-[3px] flex items-center justify-center transition-transform active:scale-95 ${
                      picked
                        ? 'border-white ring-[3px] ring-[#F3C454] scale-105 shadow-md'
                        : 'border-black/35 hover:scale-105 shadow-[inset_0_2px_0_rgba(255,255,255,0.35),0_3px_0_rgba(0,0,0,0.35)]'
                    }`}
                    style={{ backgroundColor: hex }}
                  >
                    {picked && <Check size={16} className="text-white drop-shadow" strokeWidth={3} />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Paint Brush Size for Land Boundaries */}
          <div className="pt-1 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-black">
              <span className="text-[#1E3B29] dark:text-[#DCE8DF]">Paint Brush Size</span>
              <span className="tabular-nums text-[#B47706] dark:text-[#F3C454]">{brushRadius}m</span>
            </div>
            <input
              type="range"
              min={10}
              max={110}
              step={2}
              value={brushRadius}
              onChange={(e) => setBrushRadius(Number(e.target.value))}
              aria-label="Land brush size"
              className="w-full h-3 accent-[#F3C454] cursor-pointer"
            />
          </div>

          {/* Build Inside Button with Friendly Hover Explanation */}
          <SkeuoHoverTip
            title={`Build Inside ${selectedRegion.name}`}
            description="Jumps straight into **3D** inside this Land so you can sculpt **MOUNTAINS**, **WATER**, **CAVES**, and **TREES**!"
            tip="**TIP:** You can return to the **WORLD MAP** anytime with **EDIT WORLD**."
            placement="left"
          >
            <button
              type="button"
              onClick={() => onEnterLand(selectedRegion.levelId)}
              className={`w-full inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-2xl text-xs ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
            >
              <Compass size={15} />
              <span className="truncate">Build Inside {selectedRegion.name}</span>
              <ArrowRight size={14} className="shrink-0" />
            </button>
          </SkeuoHoverTip>
        </div>
      ) : (
        <div className="rounded-2xl p-4 bg-[#D4E4D1] dark:bg-[#0F2116] border-[3px] border-[#365B43] text-center space-y-2">
          <DrawnFlagLandIcon size={30} accent={WORLD_TERRAIN_YELLOW} className="mx-auto" />
          <p className="text-xs font-medium text-[#274231] dark:text-[#D5E3D9] leading-relaxed">
            {renderEmphasisText(
              'Tap **CREATE FIRST LAND** above, then brush its color onto your golden world!',
              'panel'
            )}
          </p>
        </div>
      )}
    </div>
  );
};

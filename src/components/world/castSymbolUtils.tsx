import React from 'react';
import type { CustomAssetMeta, LevelEntity } from '../../types/maker';

export const MAKER_HERO_DRAG_MIME = 'application/x-maker-hero-start';

export type CastMarkerShape =
  | 'circle'
  | 'diamond'
  | 'triangle'
  | 'square'
  | 'star'
  | 'hexagon'
  | 'pentagon'
  | 'shield'
  | 'cross'
  | 'octagon';

export interface CharacterSymbolSpec {
  shape: CastMarkerShape;
  color: string;
  stroke: string;
}

const CHARACTER_SHAPES: CastMarkerShape[] = [
  'circle',
  'diamond',
  'triangle',
  'square',
  'hexagon',
  'pentagon',
  'shield',
  'cross',
  'octagon',
  'star',
];

// High-contrast, distinct palette avoiding prop brown (#8B5A2B) and building gray (#64748B)
const CHARACTER_COLORS: string[] = [
  '#7C5CFF', // royal violet
  '#EC4899', // magenta pink
  '#10B981', // emerald
  '#06B6D4', // cyan
  '#F43F5E', // rose red
  '#F59E0B', // bright amber
  '#3B82F6', // cobalt blue
  '#84CC16', // lime green
  '#D946EF', // orchid purple
  '#14B8A6', // teal
  '#EF4444', // crimson
  '#6366F1', // indigo
];

export const HERO_SYMBOL_SPEC: CharacterSymbolSpec = {
  shape: 'star',
  color: '#7C5CFF',
  stroke: '#FBBF24',
};

export const PROP_BROWN = '#8B5A2B';
export const BUILDING_GRAY = '#64748B';

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Returns a deterministic unique shape & color for a character ID.
 * When `orderedIds` is provided (e.g. all character assets & actor IDs in the project),
 * assigns non-colliding (shape, color) pairs sequentially so every character is distinct.
 */
export function getCharacterSymbol(
  seedId: string,
  orderedIds?: string[]
): CharacterSymbolSpec {
  if (orderedIds && orderedIds.length > 0) {
    const idx = orderedIds.indexOf(seedId);
    if (idx >= 0) {
      const shape = CHARACTER_SHAPES[idx % CHARACTER_SHAPES.length];
      const color =
        CHARACTER_COLORS[(idx + Math.floor(idx / CHARACTER_SHAPES.length) * 3) % CHARACTER_COLORS.length];
      return { shape, color, stroke: '#FFFFFF' };
    }
  }
  const h = hashString(seedId);
  const shape = CHARACTER_SHAPES[h % CHARACTER_SHAPES.length];
  const color = CHARACTER_COLORS[(h >>> 4) % CHARACTER_COLORS.length];
  return { shape, color, stroke: '#FFFFFF' };
}

export function getEntityMarkerKey(ent: Pick<LevelEntity, 'id' | 'customAssetId'>): string {
  return ent.customAssetId || ent.id;
}

export function isBuildingEntity(
  ent: Pick<LevelEntity, 'kind' | 'buildingBlock'>,
  asset?: CustomAssetMeta | null
): boolean {
  return Boolean(ent.buildingBlock || ent.kind === 'door' || asset?.category === 'building');
}

export function isCharacterEntityKind(kind: LevelEntity['kind']): boolean {
  return kind === 'npc' || kind === 'baddie';
}

function regularPolygonPoints(
  sides: number,
  cx: number,
  cy: number,
  r: number,
  rotationOffset = -Math.PI / 2
): string {
  const pts: string[] = [];
  for (let i = 0; i < sides; i++) {
    const a = rotationOffset + (i * Math.PI * 2) / sides;
    pts.push(`${(cx + Math.cos(a) * r).toFixed(2)},${(cy + Math.sin(a) * r).toFixed(2)}`);
  }
  return pts.join(' ');
}

function starPoints(cx: number, cy: number, outerR: number, innerR: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push(`${(cx + Math.cos(a) * r).toFixed(2)},${(cy + Math.sin(a) * r).toFixed(2)}`);
  }
  return pts.join(' ');
}

export const CharacterShapeIcon: React.FC<{
  seedId?: string;
  orderedIds?: string[];
  isHero?: boolean;
  size?: number;
  className?: string;
}> = ({ seedId = 'npc', orderedIds, isHero = false, size = 24, className = '' }) => {
  const spec = isHero ? HERO_SYMBOL_SPEC : getCharacterSymbol(seedId, orderedIds);
  const strokeColor = spec.stroke;
  const sw = 1.9;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      {spec.shape === 'circle' && (
        <circle cx="12" cy="12" r="8.5" fill={spec.color} stroke={strokeColor} strokeWidth={sw} />
      )}
      {spec.shape === 'diamond' && (
        <polygon
          points="12,2.5 21.5,12 12,21.5 2.5,12"
          fill={spec.color}
          stroke={strokeColor}
          strokeWidth={sw}
          strokeLinejoin="round"
        />
      )}
      {spec.shape === 'triangle' && (
        <polygon
          points="12,3 21.2,19.5 2.8,19.5"
          fill={spec.color}
          stroke={strokeColor}
          strokeWidth={sw}
          strokeLinejoin="round"
        />
      )}
      {spec.shape === 'square' && (
        <rect
          x="4"
          y="4"
          width="16"
          height="16"
          rx="2.5"
          fill={spec.color}
          stroke={strokeColor}
          strokeWidth={sw}
        />
      )}
      {spec.shape === 'star' && (
        <polygon
          points={starPoints(12, 12.2, 9.6, 4.4)}
          fill={spec.color}
          stroke={strokeColor}
          strokeWidth={sw}
          strokeLinejoin="round"
        />
      )}
      {spec.shape === 'hexagon' && (
        <polygon
          points={regularPolygonPoints(6, 12, 12, 9.2)}
          fill={spec.color}
          stroke={strokeColor}
          strokeWidth={sw}
          strokeLinejoin="round"
        />
      )}
      {spec.shape === 'pentagon' && (
        <polygon
          points={regularPolygonPoints(5, 12, 12.6, 9.2)}
          fill={spec.color}
          stroke={strokeColor}
          strokeWidth={sw}
          strokeLinejoin="round"
        />
      )}
      {spec.shape === 'octagon' && (
        <polygon
          points={regularPolygonPoints(8, 12, 12, 9.2, Math.PI / 8)}
          fill={spec.color}
          stroke={strokeColor}
          strokeWidth={sw}
          strokeLinejoin="round"
        />
      )}
      {spec.shape === 'shield' && (
        <path
          d="M12 2.8L20 5.8V11.8C20 16.5 16.5 19.9 12 21.4C7.5 19.9 4 16.5 4 11.8V5.8L12 2.8Z"
          fill={spec.color}
          stroke={strokeColor}
          strokeWidth={sw}
          strokeLinejoin="round"
        />
      )}
      {spec.shape === 'cross' && (
        <path
          d="M9 3.5H15V9H20.5V15H15V20.5H9V15H3.5V9H9V3.5Z"
          fill={spec.color}
          stroke={strokeColor}
          strokeWidth={sw}
          strokeLinejoin="round"
        />
      )}
      {isHero && (
        <text
          x="12"
          y="13.4"
          textAnchor="middle"
          dominantBaseline="middle"
          fill="#FFFFFF"
          fontSize="7.5"
          fontWeight="900"
          fontFamily="sans-serif"
        >
          H
        </text>
      )}
    </svg>
  );
};

/**
 * Uniform brown 3/4 view wooden chair symbol for Props / Objects.
 */
export const PropChairIcon: React.FC<{ size?: number; className?: string }> = ({
  size = 24,
  className = '',
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
    className={`shrink-0 ${className}`}
  >
    {/* Backrest frame (3/4 perspective) */}
    <path
      d="M7.5 3.5L15.5 2.4V11.2L7.5 12.6V3.5Z"
      fill="#A46B39"
      stroke="#5C3618"
      strokeWidth="1.2"
      strokeLinejoin="round"
    />
    {/* Backrest wood slats */}
    <path d="M10 3.3V12M13 2.8V11.6" stroke="#5C3618" strokeWidth="1.2" strokeLinecap="round" />
    {/* Seat (3/4 isometric plane) */}
    <polygon
      points="7.5,12.6 15.5,11.2 20,14 11.8,15.8"
      fill="#B87A44"
      stroke="#5C3618"
      strokeWidth="1.2"
      strokeLinejoin="round"
    />
    {/* Seat front/side thickness */}
    <polygon
      points="7.5,12.6 11.8,15.8 11.8,17.2 7.5,14"
      fill="#7C4A21"
      stroke="#5C3618"
      strokeWidth="1.1"
      strokeLinejoin="round"
    />
    <polygon
      points="11.8,15.8 20,14 20,15.3 11.8,17.2"
      fill="#8B5A2B"
      stroke="#5C3618"
      strokeWidth="1.1"
      strokeLinejoin="round"
    />
    {/* Four wooden legs in 3/4 view */}
    <path
      d="M8.2 14.3V20.5M11.8 17.1V22M19.1 15.3V20.3M15.6 13.8V18.2"
      stroke="#5C3618"
      strokeWidth="1.7"
      strokeLinecap="round"
    />
    <path
      d="M8.2 14.3V20.5M11.8 17.1V22M19.1 15.3V20.3"
      stroke="#8B5A2B"
      strokeWidth="0.9"
      strokeLinecap="round"
    />
  </svg>
);

/**
 * Uniform gray house shape symbol for Buildings.
 */
export const BuildingHouseIcon: React.FC<{ size?: number; className?: string }> = ({
  size = 24,
  className = '',
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
    className={`shrink-0 ${className}`}
  >
    {/* Chimney */}
    <rect x="15.5" y="4" width="2.8" height="4.5" rx="0.5" fill="#64748B" stroke="#334155" strokeWidth="1.1" />
    {/* Pitched roof */}
    <polygon
      points="12,3 21.5,11 2.5,11"
      fill="#94A3B8"
      stroke="#334155"
      strokeWidth="1.3"
      strokeLinejoin="round"
    />
    {/* Main gray house body */}
    <rect
      x="4.5"
      y="11"
      width="15"
      height="10"
      rx="1"
      fill="#64748B"
      stroke="#334155"
      strokeWidth="1.3"
    />
    {/* Door */}
    <rect x="10.2" y="14.5" width="3.6" height="6.5" rx="0.6" fill="#334155" />
    {/* Windows */}
    <rect x="6.2" y="13.2" width="2.4" height="2.4" rx="0.4" fill="#CBD5E1" />
    <rect x="15.4" y="13.2" width="2.4" height="2.4" rx="0.4" fill="#CBD5E1" />
  </svg>
);

/**
 * Custom graphic of sun, clouds, and rain for the prominent top-right Atmosphere button.
 */
export const AtmosphereButtonGraphic: React.FC<{ size?: number; className?: string }> = ({
  size = 34,
  className = '',
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 40 34"
    fill="none"
    aria-hidden="true"
    className={`shrink-0 ${className}`}
  >
    {/* Sun rays */}
    <g stroke="#FBBF24" strokeWidth="1.9" strokeLinecap="round">
      <line x1="27" y1="2.2" x2="27" y2="4.4" />
      <line x1="34.8" y1="5.4" x2="33.2" y2="7" />
      <line x1="37.6" y1="12.6" x2="35.4" y2="12.6" />
      <line x1="19.8" y1="5.2" x2="21.2" y2="6.8" />
    </g>
    {/* Warm sun */}
    <circle cx="27" cy="12" r="5.6" fill="#FBBF24" stroke="#F59E0B" strokeWidth="1.2" />
    {/* Background cloud */}
    <path
      d="M20.5 14.5C20.5 11.7 22.8 9.5 25.6 9.5C27.9 9.5 29.8 11 30.5 13.1C32.4 13.4 33.8 15 33.8 16.9C33.8 19.1 32 20.8 29.8 20.8H20.8C18.8 20.8 17.2 19.2 17.2 17.3C17.2 15.6 18.6 14.3 20.5 14.5Z"
      fill="#CBD5E1"
      stroke="#64748B"
      strokeWidth="1"
    />
    {/* Foreground fluffy cloud */}
    <path
      d="M8.8 15.2C9.4 12.1 12.1 9.8 15.4 9.8C18.5 9.8 21.1 11.9 21.9 14.8C24.2 15 26 16.9 26 19.3C26 21.8 24 23.8 21.5 23.8H9.2C6.6 23.8 4.5 21.7 4.5 19.1C4.5 16.9 6.4 15.2 8.8 15.2Z"
      fill="#F8FAFC"
      stroke="#94A3B8"
      strokeWidth="1.2"
      strokeLinejoin="round"
    />
    {/* Crisp rain streaks */}
    <g stroke="#38BDF8" strokeWidth="2" strokeLinecap="round">
      <line x1="10" y1="26.5" x2="8.4" y2="31.2" />
      <line x1="16" y1="26.5" x2="14.4" y2="31.2" />
      <line x1="22" y1="26.5" x2="20.4" y2="31.2" />
      <line x1="28" y1="24.2" x2="26.6" y2="28.6" />
    </g>
  </svg>
);

/**
 * Draws an entity or hero marker directly onto the 2D Overview canvas using the exact same
 * shapes and colors as the left Props & Cast panel.
 */
export function drawCanvasEntityMarker(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  opts: {
    category: 'hero' | 'character' | 'prop' | 'building';
    seedId: string;
    orderedCharacterIds?: string[];
    isSelected: boolean;
  }
): void {
  const { category, seedId, orderedCharacterIds, isSelected } = opts;
  ctx.save();

  if (category === 'prop') {
    // Brown 3/4 wooden chair silhouette on 2D map
    const s = isSelected ? 1.35 : 1.0;
    ctx.translate(px, py);
    ctx.scale(s, s);
    if (isSelected) {
      ctx.beginPath();
      ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.fillStyle = '#A46B39';
    ctx.strokeStyle = '#3E220C';
    ctx.lineWidth = 1.2;
    // Backrest
    ctx.fillRect(-3.8, -6.2, 6, 4.4);
    ctx.strokeRect(-3.8, -6.2, 6, 4.4);
    // Seat
    ctx.fillStyle = '#B87A44';
    ctx.beginPath();
    ctx.moveTo(-4, -1.8);
    ctx.lineTo(2.4, -2.6);
    ctx.lineTo(5.6, -0.4);
    ctx.lineTo(-0.8, 0.8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Legs
    ctx.strokeStyle = '#5C3618';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-3.4, -1);
    ctx.lineTo(-3.4, 4.8);
    ctx.moveTo(-0.8, 0.8);
    ctx.lineTo(-0.8, 5.8);
    ctx.moveTo(5, -0.2);
    ctx.lineTo(5, 4.6);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (category === 'building') {
    // Gray house shape on 2D map
    const s = isSelected ? 1.35 : 1.0;
    ctx.translate(px, py);
    ctx.scale(s, s);
    if (isSelected) {
      ctx.beginPath();
      ctx.arc(0, 0, 9.5, 0, Math.PI * 2);
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    // Roof
    ctx.fillStyle = '#94A3B8';
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, -6.5);
    ctx.lineTo(6.6, -0.8);
    ctx.lineTo(-6.6, -0.8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // House body
    ctx.fillStyle = '#64748B';
    ctx.fillRect(-5, -0.8, 10, 6.6);
    ctx.strokeRect(-5, -0.8, 10, 6.6);
    // Door
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(-1.4, 1.8, 2.8, 4);
    ctx.restore();
    return;
  }

  // Hero or Character: exact shape & color
  const spec =
    category === 'hero'
      ? HERO_SYMBOL_SPEC
      : getCharacterSymbol(seedId, orderedCharacterIds);
  const r = category === 'hero' ? (isSelected ? 9.5 : 8) : isSelected ? 9 : 7;

  ctx.fillStyle = spec.color;
  ctx.strokeStyle = isSelected ? '#FBBF24' : '#FFFFFF';
  ctx.lineWidth = isSelected ? 2.6 : 1.8;

  ctx.beginPath();
  if (spec.shape === 'circle') {
    ctx.arc(px, py, r, 0, Math.PI * 2);
  } else if (spec.shape === 'diamond') {
    ctx.moveTo(px, py - r * 1.15);
    ctx.lineTo(px + r * 1.15, py);
    ctx.lineTo(px, py + r * 1.15);
    ctx.lineTo(px - r * 1.15, py);
    ctx.closePath();
  } else if (spec.shape === 'triangle') {
    ctx.moveTo(px, py - r * 1.15);
    ctx.lineTo(px + r * 1.05, py + r * 0.9);
    ctx.lineTo(px - r * 1.05, py + r * 0.9);
    ctx.closePath();
  } else if (spec.shape === 'square') {
    ctx.rect(px - r * 0.88, py - r * 0.88, r * 1.76, r * 1.76);
  } else if (spec.shape === 'star') {
    for (let i = 0; i < 10; i++) {
      const sr = i % 2 === 0 ? r * 1.18 : r * 0.54;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const vx = px + Math.cos(a) * sr;
      const vy = py + Math.sin(a) * sr;
      if (i === 0) ctx.moveTo(vx, vy);
      else ctx.lineTo(vx, vy);
    }
    ctx.closePath();
  } else if (spec.shape === 'hexagon' || spec.shape === 'pentagon' || spec.shape === 'octagon') {
    const sides = spec.shape === 'hexagon' ? 6 : spec.shape === 'pentagon' ? 5 : 8;
    const rot = spec.shape === 'octagon' ? Math.PI / 8 : -Math.PI / 2;
    for (let i = 0; i < sides; i++) {
      const a = rot + (i * Math.PI * 2) / sides;
      const vx = px + Math.cos(a) * r * 1.05;
      const vy = py + Math.sin(a) * r * 1.05;
      if (i === 0) ctx.moveTo(vx, vy);
      else ctx.lineTo(vx, vy);
    }
    ctx.closePath();
  } else if (spec.shape === 'shield') {
    ctx.moveTo(px, py - r * 1.1);
    ctx.lineTo(px + r * 0.95, py - r * 0.65);
    ctx.lineTo(px + r * 0.9, py + r * 0.15);
    ctx.quadraticCurveTo(px, py + r * 1.15, px, py + r * 1.15);
    ctx.quadraticCurveTo(px - r * 0.9, py + r * 0.6, px - r * 0.9, py + r * 0.15);
    ctx.lineTo(px - r * 0.95, py - r * 0.65);
    ctx.closePath();
  } else {
    // cross
    const arm = r * 0.38;
    const ext = r * 1.02;
    ctx.moveTo(px - arm, py - ext);
    ctx.lineTo(px + arm, py - ext);
    ctx.lineTo(px + arm, py - arm);
    ctx.lineTo(px + ext, py - arm);
    ctx.lineTo(px + ext, py + arm);
    ctx.lineTo(px + arm, py + arm);
    ctx.lineTo(px + arm, py + ext);
    ctx.lineTo(px - arm, py + ext);
    ctx.lineTo(px - arm, py + arm);
    ctx.lineTo(px - ext, py + arm);
    ctx.lineTo(px - ext, py - arm);
    ctx.lineTo(px - arm, py - arm);
    ctx.closePath();
  }

  ctx.fill();
  ctx.stroke();

  if (category === 'hero') {
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 8px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('H', px, py + 0.5);
  }

  ctx.restore();
}

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Eraser,
  Flower2,
  Globe,
  Hand,
  MousePointer2,
  Mountain,
  Plus,
  RotateCcw,
  Route,
  Shrub,
  Sprout,
  Trees,
  Umbrella,
  Waves,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { MakerStore } from '../../store/useMakerStore';
import { HERO_START_ENTITY_ID } from '../../types/maker';
import {
  IslandTerrain,
  type Overview2DBrushId,
  createDefaultWaterBodies,
  createInitialTerrain,
  getEnvironmentType,
  getTerrainRadius,
  getTerrainShoreRadius,
  levelBoardToWorld,
  sampleTerrainHeight,
} from '../../utils/terrain';
import {
  WORLD_BORDER_GRAY,
  WORLD_TERRAIN_YELLOW,
  type WorldMapSample,
  computeRegionBounds,
  computeRegionCentroids,
  getWorldMapRadius,
  sampleWorldMapAtWorld,
  sampleWorldMapInto,
} from '../../utils/world/worldMap';
import { MAKER_ASSET_DRAG_MIME } from './LeftAssetsPanel';
import { DrawnLocalViewIcon, EMBOSSED_TAB_BASE, EMBOSSED_TAB_DARKER } from './DrawnWorldIcons';
import {
  MAKER_HERO_DRAG_MIME,
  drawCanvasEntityMarker,
  getEntityMarkerKey,
  isBuildingEntity,
  isCharacterEntityKind,
} from './castSymbolUtils';

export type Painter2DTool = Overview2DBrushId | 'inspect';

interface BrushMeta {
  id: Painter2DTool;
  label: string;
  accent: string;
  Icon: React.FC<{ size?: number; className?: string }>;
}

const PAINTER_2D_TOOLS: BrushMeta[] = [
  { id: 'inspect', label: 'Select', accent: '#7C5CFF', Icon: MousePointer2 },
  { id: 'terrain', label: 'Terrain', accent: WORLD_TERRAIN_YELLOW, Icon: Globe },
  { id: 'coniferWoods', label: 'Conifers', accent: '#1F5C36', Icon: Trees },
  { id: 'deciduousWoods', label: 'Deciduous', accent: '#4EA343', Icon: Trees },
  { id: 'bushes', label: 'Bushes', accent: '#20B46A', Icon: Shrub },
  { id: 'wildflowers', label: 'Flowers', accent: '#EC4899', Icon: Flower2 },
  { id: 'plants', label: 'Plants', accent: '#16A34A', Icon: Sprout },
  { id: 'rocks', label: 'Rocks', accent: '#64748B', Icon: Mountain },
  { id: 'hills', label: 'Hills', accent: '#F59E0B', Icon: Mountain },
  { id: 'beaches', label: 'Beach', accent: '#D6B66A', Icon: Umbrella },
  { id: 'lakes', label: 'Lake', accent: '#0EA5E9', Icon: Waves },
  { id: 'rivers', label: 'Creek', accent: '#2A9D8F', Icon: Waves },
  { id: 'caves', label: 'Cave', accent: '#A855F7', Icon: Mountain },
  { id: 'roads', label: 'Trail', accent: '#C2854E', Icon: Route },
  { id: 'erase', label: 'Erase', accent: '#F2545B', Icon: Eraser },
];

const LAYER_COLORS = [
  '#4EA343', // 0 grass
  '#E5C67E', // 1 sand
  '#7D828F', // 2 rock
  '#E2E8F0', // 3 snow
  '#5D7B3B', // 4 moss
  '#8C939E', // 5 cobble
  '#5A3C26', // 6 bare soil / dirt
  '#B86B2B', // 7 leaves
  '#472E1B', // 8 clumpy soil
  '#6BB846', // 9 tall grass patch
];

function hexToRgbBytes(hex: string, fallback: [number, number, number] = [229, 198, 126]): [number, number, number] {
  const clean = hex.replace('#', '');
  const norm =
    clean.length === 3
      ? clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2]
      : clean;
  const num = parseInt(norm, 16);
  if (Number.isNaN(num)) return fallback;
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

const LAYER_RGB: [number, number, number][] = LAYER_COLORS.map((c) => hexToRgbBytes(c, [78, 163, 67]));
const GRAY_NEIGHBOR_RGB = hexToRgbBytes(WORLD_BORDER_GRAY, [110, 117, 130]);
const OCEAN_TILE_RGB: [number, number, number] = [27, 107, 147];
const SNOW_TILE_RGB: [number, number, number] = [226, 232, 240];
const ROCK_TILE_RGB: [number, number, number] = [118, 125, 137];
const WORLD_YELLOW_RGB = hexToRgbBytes(WORLD_TERRAIN_YELLOW, [229, 198, 126]);

interface OffscreenRasterCache {
  key: string;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
  img: ImageData | null;
}

export interface Overview2DPainterProps {
  store: MakerStore;
  activePlacementAssetId: string | null;
  isPlacingHero?: boolean;
  onPlacedHeroFrom2D?: () => void;
  onPlaceCustomAssetAtWorldPoint: (assetId: string, worldX: number, worldZ: number) => void;
  onSelectEntityFrom2D: (entityId: string) => void;
  syncedLandTool?: Painter2DTool;
  onLandToolChange?: (tool: Painter2DTool) => void;
  syncedWorldMapSelectMode?: boolean;
  onWorldMapSelectModeChange?: (selectMode: boolean) => void;
  hideWorldMapToolbar?: boolean;
  minimalChrome?: boolean;
  syncedBrushRadius?: number;
  onBrushRadiusChange?: (radius: number) => void;
  syncedDensity?: number;
  onDensityChange?: (density: number) => void;
  /** Safe pixel insets occupied by floating chrome so landmasses center cleanly in the unobstructed area. */
  viewportInsets?: { left: number; right: number; top: number; bottom: number };
  /** Bottom bar camera navigation mode so left-click can directly pan the 2D map. */
  cameraNavMode?: 'brush' | 'pan' | 'rotate';
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-6, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function blurScalarGrid(src: Float32Array, side: number, radius: number): Float32Array {
  const tmp = new Float32Array(side * side);
  const dst = new Float32Array(side * side);
  const invSpan = 1 / (radius * 2 + 1);
  // Horizontal pass
  for (let r = 0; r < side; r++) {
    const rowOff = r * side;
    let sum = 0;
    for (let k = -radius; k <= radius; k++) {
      const c = Math.max(0, Math.min(side - 1, k));
      sum += src[rowOff + c];
    }
    for (let c = 0; c < side; c++) {
      tmp[rowOff + c] = sum * invSpan;
      const outC = Math.max(0, c - radius);
      const inC = Math.min(side - 1, c + radius + 1);
      sum += src[rowOff + inC] - src[rowOff + outC];
    }
  }
  // Vertical pass
  for (let c = 0; c < side; c++) {
    let sum = 0;
    for (let k = -radius; k <= radius; k++) {
      const r = Math.max(0, Math.min(side - 1, k));
      sum += tmp[r * side + c];
    }
    for (let r = 0; r < side; r++) {
      dst[r * side + c] = sum * invSpan;
      const outR = Math.max(0, r - radius);
      const inR = Math.min(side - 1, r + radius + 1);
      sum += tmp[inR * side + c] - tmp[outR * side + c];
    }
  }
  return dst;
}

function sampleBilinearGrid(grid: ArrayLike<number>, stride: number, maxIdx: number, fx: number, fz: number): number {
  const cx = Math.max(0, Math.min(maxIdx, fx));
  const cz = Math.max(0, Math.min(maxIdx, fz));
  const x0 = Math.floor(cx);
  const z0 = Math.floor(cz);
  const x1 = Math.min(maxIdx, x0 + 1);
  const z1 = Math.min(maxIdx, z0 + 1);
  const tx = cx - x0;
  const tz = cz - z0;
  const v00 = grid[z0 * stride + x0];
  const v10 = grid[z0 * stride + x1];
  const v01 = grid[z1 * stride + x0];
  const v11 = grid[z1 * stride + x1];
  const top = v00 + (v10 - v00) * tx;
  const bot = v01 + (v11 - v01) * tx;
  return top + (bot - top) * tz;
}

export const Overview2DPainter: React.FC<Overview2DPainterProps> = ({
  store,
  activePlacementAssetId,
  isPlacingHero = false,
  onPlacedHeroFrom2D,
  onPlaceCustomAssetAtWorldPoint,
  onSelectEntityFrom2D,
  syncedLandTool,
  onLandToolChange,
  syncedWorldMapSelectMode,
  onWorldMapSelectModeChange,
  hideWorldMapToolbar = false,
  minimalChrome = false,
  syncedBrushRadius,
  onBrushRadiusChange,
  syncedDensity,
  onDensityChange,
  viewportInsets,
  cameraNavMode = 'brush',
}) => {
  const { currentLevel } = store;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [tool, setTool] = useState<Painter2DTool>(syncedLandTool ?? 'terrain');
  const [internalWorldMapSelectMode, setInternalWorldMapSelectMode] = useState(false);
  const worldMapSelectMode =
    syncedWorldMapSelectMode !== undefined ? syncedWorldMapSelectMode : internalWorldMapSelectMode;
  const setWorldMapSelectMode = useCallback(
    (next: boolean) => {
      setInternalWorldMapSelectMode(next);
      onWorldMapSelectModeChange?.(next);
    },
    [onWorldMapSelectModeChange]
  );

  useEffect(() => {
    if (syncedLandTool) {
      setTool((cur) => (cur !== syncedLandTool ? syncedLandTool : cur));
    }
  }, [syncedLandTool]);

  const [internalBrushRadius, setInternalBrushRadius] = useState<number>(11);
  const [internalDensity, setInternalDensity] = useState<number>(0.65);
  const brushRadius = syncedBrushRadius ?? internalBrushRadius;
  const setBrushRadius = useCallback(
    (next: number) => {
      setInternalBrushRadius(next);
      onBrushRadiusChange?.(next);
    },
    [onBrushRadiusChange]
  );
  const density = syncedDensity ?? internalDensity;
  const setDensity = useCallback(
    (next: number) => {
      setInternalDensity(next);
      onDensityChange?.(next);
    },
    [onDensityChange]
  );

  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<[number, number]>([0, 0]);
  const [hoverWorld, setHoverWorld] = useState<[number, number] | null>(null);
  const [shiftHeld, setShiftHeld] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [isLocalView, setIsLocalView] = useState(false);
  const isLocalViewRef = useRef(false);
  isLocalViewRef.current = isLocalView;
  const lastWorked2DPointRef = useRef<[number, number] | null>(null);
  const [viewportSize, setViewportSize] = useState<[number, number]>([640, 420]);

  const paintingRef = useRef(false);
  const draggingInspectIdRef = useRef<string | null>(null);
  const panningRef = useRef<{ startX: number; startY: number; origPan: [number, number] } | null>(
    null
  );
  const lastStrokeMsRef = useRef(0);
  const lastLandClickRef = useRef<{ code: number; time: number } | null>(null);
  const userAdjustedViewRef = useRef(false);

  const isWorldMapMode = store.worldEditorScope === 'worldMap';
  const worldMap = store.resolvedWorldMap;
  const activeRegionCode = store.activeWorldRegionCode;
  const activeRegionOrigin = store.activeWorldRegionOrigin;
  const worldMapRadius = getWorldMapRadius(worldMap);
  const terrain = useMemo(
    () => currentLevel?.terrain ?? createInitialTerrain(),
    [currentLevel?.terrain]
  );
  const landTerrainRadius = getTerrainRadius(terrain);
  const landShoreRadius = getTerrainShoreRadius(terrain);
  const viewShoreRadius = isWorldMapMode ? worldMapRadius * 1.04 : landShoreRadius;
  const activeBrushRadius = isWorldMapMode ? store.worldMapBrushRadius : brushRadius;
  const setActiveBrushRadius = isWorldMapMode ? store.setWorldMapBrushRadius : setBrushRadius;
  const worldMapCacheRef = useRef<OffscreenRasterCache | null>(null);
  const landTerrainCacheRef = useRef<OffscreenRasterCache | null>(null);
  const regionCentroids = useMemo(
    () => (worldMap ? computeRegionCentroids(worldMap) : null),
    [worldMap]
  );
  const isFreeform = Boolean(terrain.freeformWorld || worldMap || isWorldMapMode);

  const insetLeft = viewportInsets?.left ?? 0;
  const insetRight = viewportInsets?.right ?? 0;
  const insetTop = viewportInsets?.top ?? 0;
  const insetBottom = viewportInsets?.bottom ?? 0;

  const computeLandFit = useCallback((): { zoom: number; pan: [number, number] } => {
    const container = containerRef.current;
    const w = Math.max(240, container?.clientWidth || viewportSize[0]);
    const h = Math.max(200, container?.clientHeight || viewportSize[1]);
    const safeW = Math.max(160, w - insetLeft - insetRight);
    const safeH = Math.max(160, h - insetTop - insetBottom);
    const safeCenterX = insetLeft + safeW * 0.5;
    const safeCenterY = insetTop + safeH * 0.5;
    const offsetX = safeCenterX - w * 0.5;
    const offsetY = safeCenterY - h * 0.5;

    if (isWorldMapMode) {
      if (!worldMap) return { zoom: 1, pan: [offsetX, offsetY] };
      const size = worldMap.gridSize;
      const width = size + 1;
      const step = (2 * worldMapRadius) / size;
      const landMask = worldMap.landMask;
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (let row = 0; row <= size; row++) {
        const vz = -worldMapRadius + row * step;
        const rowOff = row * width;
        for (let col = 0; col <= size; col++) {
          if (landMask[rowOff + col] !== 1) continue;
          const vx = -worldMapRadius + col * step;
          if (vx < minX) minX = vx;
          if (vx > maxX) maxX = vx;
          if (vz < minZ) minZ = vz;
          if (vz > maxZ) maxZ = vz;
        }
      }
      if (!Number.isFinite(minX) || maxX <= minX || maxZ <= minZ) {
        return { zoom: 1, pan: [offsetX, offsetY] };
      }
      const cxWorld = (minX + maxX) * 0.5;
      const czWorld = (minZ + maxZ) * 0.5;
      const spanX = Math.max(200, (maxX - minX) * 1.22);
      const spanZ = Math.max(200, (maxZ - minZ) * 1.22);
      const baseScale = (Math.min(w, h) * 0.45) / viewShoreRadius;
      const targetScale = Math.min((safeW * 0.84) / spanX, (safeH * 0.82) / spanZ);
      const fitZoom = Math.max(0.75, Math.min(4.2, targetScale / Math.max(0.0001, baseScale)));
      const halfSpanFit = Math.min(w, h) * 0.45 * fitZoom;
      const panX = offsetX - (cxWorld / viewShoreRadius) * halfSpanFit;
      const panY = offsetY - (czWorld / viewShoreRadius) * halfSpanFit;
      return { zoom: fitZoom, pan: [panX, panY] };
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;

    if (worldMap && activeRegionCode && activeRegionCode > 0) {
      const bounds = computeRegionBounds(worldMap, activeRegionCode);
      if (bounds && bounds.cellCount > 0) {
        const ox = activeRegionOrigin?.[0] ?? 0;
        const oz = activeRegionOrigin?.[1] ?? 0;
        minX = Math.max(-landTerrainRadius, bounds.minX - ox);
        maxX = Math.min(landTerrainRadius, bounds.maxX - ox);
        minZ = Math.max(-landTerrainRadius, bounds.minZ - oz);
        maxZ = Math.min(landTerrainRadius, bounds.maxZ - oz);
      }
    }

    if (!Number.isFinite(minX) || maxX <= minX || maxZ <= minZ) {
      const size = terrain.size;
      const width = size + 1;
      const step = (2 * landTerrainRadius) / size;
      const seaCutoff = IslandTerrain.waterLevel - 0.15;
      for (let row = 0; row <= size; row++) {
        const vz = -landTerrainRadius + row * step;
        const rowOff = row * width;
        for (let col = 0; col <= size; col++) {
          if (terrain.heights[rowOff + col] <= seaCutoff) continue;
          const vx = -landTerrainRadius + col * step;
          if (vx < minX) minX = vx;
          if (vx > maxX) maxX = vx;
          if (vz < minZ) minZ = vz;
          if (vz > maxZ) maxZ = vz;
        }
      }
    }

    if (!Number.isFinite(minX) || maxX <= minX || maxZ <= minZ) {
      return { zoom: 1, pan: [offsetX, offsetY] };
    }

    const localCx = (minX + maxX) * 0.5;
    const localCz = (minZ + maxZ) * 0.5;
    const spanX = Math.max(24, maxX - minX);
    const spanZ = Math.max(24, maxZ - minZ);
    const baseScale = (Math.min(w, h) * 0.45) / viewShoreRadius;
    const targetScale = Math.min((safeW * 0.84) / spanX, (safeH * 0.82) / spanZ);
    const fitZoom = Math.max(0.75, Math.min(6, targetScale / Math.max(0.001, baseScale)));
    const halfSpanFit = Math.min(w, h) * 0.45 * fitZoom;
    const panX = offsetX - (localCx / viewShoreRadius) * halfSpanFit;
    const panY = offsetY - (localCz / viewShoreRadius) * halfSpanFit;
    return { zoom: fitZoom, pan: [panX, panY] };
  }, [
    activeRegionCode,
    activeRegionOrigin,
    insetBottom,
    insetLeft,
    insetRight,
    insetTop,
    isWorldMapMode,
    landTerrainRadius,
    terrain.heights,
    terrain.size,
    viewShoreRadius,
    viewportSize,
    worldMap,
    worldMapRadius,
  ]);

  const activeOriginX = activeRegionOrigin?.[0] ?? 0;
  const activeOriginZ = activeRegionOrigin?.[1] ?? 0;
  useEffect(() => {
    userAdjustedViewRef.current = false;
    const fitted = computeLandFit();
    setZoom(fitted.zoom);
    setPan(fitted.pan);
    // Re-fit when switching between World Map and Lands or changing active Land / origin
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isWorldMapMode, currentLevel?.id, activeRegionCode, activeOriginX, activeOriginZ]);

  // Re-center smoothly on container resize or when the floating right sheet opens/closes
  const prevInsetsRef = useRef({ left: insetLeft, right: insetRight, top: insetTop, bottom: insetBottom });
  useEffect(() => {
    const prev = prevInsetsRef.current;
    const prevOffsetX = (prev.left - prev.right) * 0.5;
    const prevOffsetY = (prev.top - prev.bottom) * 0.5;
    const nextOffsetX = (insetLeft - insetRight) * 0.5;
    const nextOffsetY = (insetTop - insetBottom) * 0.5;
    prevInsetsRef.current = { left: insetLeft, right: insetRight, top: insetTop, bottom: insetBottom };

    if (!userAdjustedViewRef.current) {
      const fitted = computeLandFit();
      setZoom((cur) => (Math.abs(cur - fitted.zoom) > 0.001 ? fitted.zoom : cur));
      setPan((cur) =>
        Math.abs(cur[0] - fitted.pan[0]) > 0.5 || Math.abs(cur[1] - fitted.pan[1]) > 0.5
          ? fitted.pan
          : cur
      );
    } else if (Math.abs(nextOffsetX - prevOffsetX) > 0.5 || Math.abs(nextOffsetY - prevOffsetY) > 0.5) {
      setPan((cur) => [cur[0] + (nextOffsetX - prevOffsetX), cur[1] + (nextOffsetY - prevOffsetY)]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewportSize[0], viewportSize[1], insetLeft, insetRight, insetTop, insetBottom]);

  const orderedCharacterIds = useMemo(() => {
    const ids: string[] = [];
    const seen = new Set<string>();
    for (const a of store.customAssets) {
      if (a.category === 'character' && !seen.has(a.id)) {
        seen.add(a.id);
        ids.push(a.id);
      }
    }
    for (const ent of currentLevel?.entities ?? []) {
      if (isCharacterEntityKind(ent.kind)) {
        const key = getEntityMarkerKey(ent);
        if (!seen.has(key)) {
          seen.add(key);
          ids.push(key);
        }
      }
    }
    return ids;
  }, [store.customAssets, currentLevel?.entities]);

  const customAssetMap = useMemo(() => {
    const map = new Map<string, (typeof store.customAssets)[number]>();
    for (const a of store.customAssets) {
      map.set(a.id, a);
    }
    return map;
  }, [store.customAssets]);

  // Magnify 2D overview onto character or entity when cameraFocusRequest fires
  useEffect(() => {
    const req = store.cameraFocusRequest;
    if (!req || isWorldMapMode) return;
    userAdjustedViewRef.current = true;
    const [w, h] = viewportSize;
    const targetZoom = Math.min(6, Math.max(zoom, (req.distance ?? 24) <= 12 ? 4.2 : 2.6));
    const halfSpanTarget = Math.min(w, h) * 0.45 * targetZoom;
    const offsetX = (insetLeft - insetRight) * 0.5;
    const offsetY = (insetTop - insetBottom) * 0.5;
    setZoom(targetZoom);
    setPan([
      offsetX - (req.x / Math.max(1, viewShoreRadius)) * halfSpanTarget,
      offsetY - (req.z / Math.max(1, viewShoreRadius)) * halfSpanTarget,
    ]);
    // Only trigger when a new focus request nonce arrives
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.cameraFocusRequest?.nonce]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const syncSize = () => {
      const nextW = Math.max(240, el.clientWidth);
      const nextH = Math.max(200, el.clientHeight);
      setViewportSize((prev) => (prev[0] === nextW && prev[1] === nextH ? prev : [nextW, nextH]));
    };
    syncSize();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', syncSize);
      return () => window.removeEventListener('resize', syncSize);
    }
    const ro = new ResizeObserver(syncSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const syncShift = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        e.type === 'keydown' &&
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }
      if (e.key === 'Shift' || e.shiftKey) {
        setShiftHeld(e.shiftKey);
      } else {
        setShiftHeld(false);
      }
    };
    const onBlur = () => {
      setShiftHeld(false);
      setIsPanning(false);
      panningRef.current = null;
      paintingRef.current = false;
    };
    window.addEventListener('keydown', syncShift);
    window.addEventListener('keyup', syncShift);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', syncShift);
      window.removeEventListener('keyup', syncShift);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const screenToWorld = useCallback(
    (clientX: number, clientY: number): [number, number] => {
      const canvas = canvasRef.current;
      if (!canvas) return [0, 0];
      const rect = canvas.getBoundingClientRect();
      const cx = rect.width * 0.5 + pan[0];
      const cy = rect.height * 0.5 + pan[1];
      const halfSpan = (Math.min(rect.width, rect.height) * 0.45) * zoom;
      const wx = ((clientX - rect.left - cx) / Math.max(1, halfSpan)) * viewShoreRadius;
      const wz = ((clientY - rect.top - cy) / Math.max(1, halfSpan)) * viewShoreRadius;
      return [wx, wz];
    },
    [pan, viewShoreRadius, zoom]
  );

  // Render interactive Cartographer's 2D Atlas canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container || !currentLevel) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(240, container.clientWidth || viewportSize[0]);
    const h = Math.max(200, container.clientHeight || viewportSize[1]);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    // Rich nautical ocean gradient backdrop centered in the open workspace between toolbars
    const safeCenterX = insetLeft + Math.max(160, w - insetLeft - insetRight) * 0.5;
    const safeCenterY = insetTop + Math.max(160, h - insetTop - insetBottom) * 0.5;
    const oceanGrad = ctx.createRadialGradient(
      safeCenterX,
      safeCenterY * 0.96,
      Math.min(w, h) * 0.08,
      safeCenterX,
      safeCenterY,
      Math.hypot(w, h) * 0.65
    );
    oceanGrad.addColorStop(0, '#123A56');
    oceanGrad.addColorStop(0.55, '#0D2940');
    oceanGrad.addColorStop(1, '#081B2C');
    ctx.fillStyle = oceanGrad;
    ctx.fillRect(0, 0, w, h);

    const cx = w * 0.5 + pan[0];
    const cy = h * 0.5 + pan[1];
    const halfSpan = Math.min(w, h) * 0.45 * zoom;
    const toPx = (wx: number, wz: number): [number, number] => [
      cx + (wx / viewShoreRadius) * halfSpan,
      cy + (wz / viewShoreRadius) * halfSpan,
    ];
    const scaleM = halfSpan / viewShoreRadius;

    if (!isFreeform) {
      // Classic circular ocean bathymetry rings & island base shadow
      ctx.strokeStyle = 'rgba(72, 202, 228, 0.16)';
      ctx.lineWidth = 1.4;
      for (const rMul of [1.03, 1.12, 1.24]) {
        ctx.beginPath();
        ctx.arc(cx, cy, landShoreRadius * scaleM * rMul, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = '#15425C';
      ctx.beginPath();
      ctx.arc(cx, cy, landShoreRadius * scaleM, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Subtle cartographic latitude/longitude graticule
      const gridExtent = isWorldMapMode ? worldMapRadius : landTerrainRadius;
      const gridStep = isWorldMapMode
        ? 80
        : landTerrainRadius > 320
        ? 60
        : landTerrainRadius > 200
        ? 40
        : 20;
      const worldHalfPx = gridExtent * scaleM;
      ctx.save();
      ctx.strokeStyle = 'rgba(148, 224, 245, 0.065)';
      ctx.lineWidth = 1;
      for (let g = -gridExtent; g <= gridExtent; g += gridStep) {
        const [gx] = toPx(g, 0);
        const [, gy] = toPx(0, g);
        ctx.beginPath();
        ctx.moveTo(gx, cy - worldHalfPx);
        ctx.lineTo(gx, cy + worldHalfPx);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(cx - worldHalfPx, gy);
        ctx.lineTo(cx + worldHalfPx, gy);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(243, 196, 84, 0.22)';
      ctx.setLineDash([6, 8]);
      ctx.strokeRect(cx - worldHalfPx, cy - worldHalfPx, worldHalfPx * 2, worldHalfPx * 2);
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Helper to draw subtle nautical compass rose in the lower-left corner (keeping upper-left clear for the guide card)
    const drawCartographicCompass = () => {
      const compX = minimalChrome ? Math.max(insetLeft + 26, 128) : w - 42;
      const compY = minimalChrome ? Math.max(120, h - 84) : 42;
      const r = minimalChrome ? 21 : 18;
      ctx.save();
      ctx.translate(compX, compY);
      ctx.fillStyle = 'rgba(13, 33, 21, 0.82)';
      ctx.strokeStyle = 'rgba(243, 196, 84, 0.65)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // North needle
      ctx.fillStyle = '#F3C454';
      ctx.beginPath();
      ctx.moveTo(0, -r + 3);
      ctx.lineTo(4, 0);
      ctx.lineTo(-4, 0);
      ctx.closePath();
      ctx.fill();
      // South needle
      ctx.fillStyle = 'rgba(203, 213, 225, 0.5)';
      ctx.beginPath();
      ctx.moveTo(0, r - 3);
      ctx.lineTo(3.5, 0);
      ctx.lineTo(-3.5, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(243, 196, 84, 0.92)';
      ctx.font = '800 8px ui-sans-serif, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('N', 0, -r - 7);
      ctx.restore();
    };

    if (isWorldMapMode && worldMap) {
      const size = worldMap.gridSize;
      const width = size + 1;
      const rasterSize = Math.min(640, Math.max(400, size * 2));
      const paletteSig = worldMap.regions.map((r) => `${r.code}:${r.colorHex}`).join('|');
      const cacheKey = `atlas:${worldMap.revision}:${size}:${rasterSize}:${paletteSig}`;
      let cacheEntry = worldMapCacheRef.current;

      if (!cacheEntry || cacheEntry.key !== cacheKey || cacheEntry.canvas.width !== rasterSize) {
        const offCanvas =
          cacheEntry && cacheEntry.canvas.width === rasterSize
            ? cacheEntry.canvas
            : document.createElement('canvas');
        if (offCanvas.width !== rasterSize) offCanvas.width = rasterSize;
        if (offCanvas.height !== rasterSize) offCanvas.height = rasterSize;
        const offCtx =
          cacheEntry && cacheEntry.canvas === offCanvas
            ? cacheEntry.ctx
            : offCanvas.getContext('2d');
        if (offCtx) {
          const regionRgbMap = new Map<number, [number, number, number]>();
          for (const r of worldMap.regions) {
            regionRgbMap.set(r.code, hexToRgbBytes(r.colorHex, WORLD_YELLOW_RGB));
          }

          // Build normalized float land mask + multi-scale bathymetry / relief fields
          const landFloat = new Float32Array(size * size);
          const landMask = worldMap.landMask;
          const regionGrid = worldMap.regionGrid;
          for (let r = 0; r < size; r++) {
            const srcRow = r * width;
            const dstRow = r * size;
            for (let c = 0; c < size; c++) {
              landFloat[dstRow + c] = landMask[srcRow + c] === 1 ? 1 : 0;
            }
          }
          const nearShelf = blurScalarGrid(landFloat, size, 2);
          const outerShelf = blurScalarGrid(landFloat, size, 6);
          const reliefField = blurScalarGrid(nearShelf, size, 5);

          const img =
            cacheEntry?.img &&
            cacheEntry.img.width === rasterSize &&
            cacheEntry.img.height === rasterSize
              ? cacheEntry.img
              : offCtx.createImageData(rasterSize, rasterSize);
          const data = img.data;
          data.fill(0);

          const scaleToGrid = (size - 1) / Math.max(1, rasterSize - 1);
          const maxGridIdx = size - 1;

          for (let py = 0; py < rasterSize; py++) {
            const gz = py * scaleToGrid;
            const rz = Math.min(maxGridIdx, Math.round(gz));
            const rzRow = rz * width;
            const pRowOff = py * rasterSize;
            for (let px = 0; px < rasterSize; px++) {
              const gx = px * scaleToGrid;
              const pOff = (pRowOff + px) * 4;

              const m = sampleBilinearGrid(landFloat, size, maxGridIdx, gx, gz);
              const near = sampleBilinearGrid(nearShelf, size, maxGridIdx, gx, gz);
              const outer = sampleBilinearGrid(outerShelf, size, maxGridIdx, gx, gz);

              if (m < 0.48) {
                // Smooth layered turquoise coastal shallows & reef bathymetry
                const shallow = smoothstep(0.03, 0.56, near);
                const deepShelf = smoothstep(0.02, 0.65, outer);
                const alpha = Math.max(shallow * 0.92, deepShelf * 0.55);
                if (alpha > 0.015) {
                  // Foam / turquoise highlight right at the shoreline edge
                  const foam = smoothstep(0.32, 0.48, m);
                  const rCol = 18 + deepShelf * 14 + shallow * 30 + foam * 95;
                  const gCol = 78 + deepShelf * 32 + shallow * 72 + foam * 85;
                  const bCol = 112 + deepShelf * 32 + shallow * 58 + foam * 55;
                  data[pOff] = clampByte(rCol);
                  data[pOff + 1] = clampByte(gCol);
                  data[pOff + 2] = clampByte(bCol);
                  data[pOff + 3] = clampByte(Math.min(1, alpha + foam * 0.45) * 255);
                }
                continue;
              }

              // Resolve land region code (prefer nearest land cell)
              const rx = Math.min(maxGridIdx, Math.round(gx));
              let code = regionGrid[rzRow + rx] ?? 0;
              if (landMask[rzRow + rx] !== 1) {
                const c0 = Math.floor(gx);
                const r0 = Math.floor(gz);
                const c1 = Math.min(maxGridIdx, c0 + 1);
                const r1 = Math.min(maxGridIdx, r0 + 1);
                if (landMask[r0 * width + c0] === 1) code = regionGrid[r0 * width + c0];
                else if (landMask[r0 * width + c1] === 1) code = regionGrid[r0 * width + c1];
                else if (landMask[r1 * width + c0] === 1) code = regionGrid[r1 * width + c0];
                else if (landMask[r1 * width + c1] === 1) code = regionGrid[r1 * width + c1];
              }

              const rgb = (code > 0 ? regionRgbMap.get(code) : undefined) ?? WORLD_YELLOW_RGB;

              // Subtle inland relief & topographic contour bands based on coastal distance
              const relief = sampleBilinearGrid(reliefField, size, maxGridIdx, gx, gz);
              const reliefDx =
                sampleBilinearGrid(reliefField, size, maxGridIdx, Math.min(maxGridIdx, gx + 1), gz) -
                sampleBilinearGrid(reliefField, size, maxGridIdx, Math.max(0, gx - 1), gz);
              const reliefDz =
                sampleBilinearGrid(reliefField, size, maxGridIdx, gx, Math.min(maxGridIdx, gz + 1)) -
                sampleBilinearGrid(reliefField, size, maxGridIdx, gx, Math.max(0, gz - 1));
              const hillShade = 0.94 + Math.max(-0.14, Math.min(0.16, (-reliefDx - reliefDz) * 0.72));

              // Warm sandy shoreline rim + crisp cartographic coast ink
              const coastEdge = 1 - smoothstep(0.48, 0.62, m);
              const innerBeach = (1 - smoothstep(0.54, 0.92, near)) * (1 - coastEdge);

              // Subtle interior contour ring
              const contourPhase = relief * 5.0;
              const contourDist = Math.abs(contourPhase - Math.round(contourPhase));
              const contourLine = relief > 0.35 && contourDist < 0.055 ? 0.91 : 1.0;

              // Check territory border against adjacent region codes
              const leftCode = rx > 0 ? regionGrid[rzRow + rx - 1] : code;
              const rightCode = rx < maxGridIdx ? regionGrid[rzRow + rx + 1] : code;
              const upCode = rz > 0 ? regionGrid[(rz - 1) * width + rx] : code;
              const downCode = rz < maxGridIdx ? regionGrid[(rz + 1) * width + rx] : code;
              const isRegionBorder =
                (leftCode !== code && rx > 0 && landMask[rzRow + rx - 1] === 1) ||
                (rightCode !== code && rx < maxGridIdx && landMask[rzRow + rx + 1] === 1) ||
                (upCode !== code && rz > 0 && landMask[(rz - 1) * width + rx] === 1) ||
                (downCode !== code && rz < maxGridIdx && landMask[(rz + 1) * width + rx] === 1);

              let rCol = rgb[0] * hillShade * contourLine;
              let gCol = rgb[1] * hillShade * contourLine;
              let bCol = rgb[2] * hillShade * contourLine;

              // Blend gentle warm sand glow near beaches
              if (innerBeach > 0.02) {
                const sb = innerBeach * 0.24;
                rCol = rCol * (1 - sb) + 236 * sb;
                gCol = gCol * (1 - sb) + 214 * sb;
                bCol = bCol * (1 - sb) + 158 * sb;
              }

              // Crisp dark cartographic coast & territory border ink
              if (coastEdge > 0.02) {
                const ink = coastEdge * 0.45;
                rCol = rCol * (1 - ink) + 22 * ink;
                gCol = gCol * (1 - ink) + 46 * ink;
                bCol = bCol * (1 - ink) + 56 * ink;
              } else if (isRegionBorder) {
                rCol *= 0.72;
                gCol *= 0.72;
                bCol *= 0.72;
              }

              // Soft anti-aliased alpha along the coastline edge
              const landAlpha = smoothstep(0.47, 0.53, m);
              data[pOff] = clampByte(rCol);
              data[pOff + 1] = clampByte(gCol);
              data[pOff + 2] = clampByte(bCol);
              data[pOff + 3] = clampByte(Math.max(0.85, landAlpha) * 255);
            }
          }
          offCtx.putImageData(img, 0, 0);
          cacheEntry = { key: cacheKey, canvas: offCanvas, ctx: offCtx, img };
        } else {
          cacheEntry = { key: cacheKey, canvas: offCanvas, ctx: null, img: null };
        }
        worldMapCacheRef.current = cacheEntry;
      }

      const [leftPx, topPx] = toPx(-worldMapRadius, -worldMapRadius);
      const [rightPx, bottomPx] = toPx(worldMapRadius, worldMapRadius);
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(cacheEntry.canvas, leftPx, topPx, rightPx - leftPx, bottomPx - topPx);
      ctx.restore();

      // Detect hovered Land for warm interactive callout
      let hoveredRegionCode: number | null = null;
      if (hoverWorld) {
        const hoverSample = sampleWorldMapAtWorld(worldMap, hoverWorld[0], hoverWorld[1]);
        if (hoverSample.land === 1 && hoverSample.regionCode > 0) {
          hoveredRegionCode = hoverSample.regionCode;
        }
      }

      // Region labels (crisp atlas name plates with hover affordance)
      const centroids = regionCentroids;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const region of worldMap.regions) {
        const c = centroids?.get(region.code);
        if (!c || c.cellCount === 0) continue;
        const [lx, ly] = toPx(c.x, c.z);
        const text = region.name || `Land ${region.code}`;
        ctx.font = '800 12px "Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif';
        const metrics = ctx.measureText(text);
        const pillW = Math.max(58, metrics.width + 24);
        const pillH = 26;
        const selected = store.selectedWorldLandCode === region.code;
        const hovered = hoveredRegionCode === region.code;

        ctx.save();
        ctx.shadowColor = 'rgba(3, 12, 22, 0.55)';
        ctx.shadowBlur = 10;
        ctx.shadowOffsetY = 3;
        ctx.fillStyle = selected || hovered ? 'rgba(12, 32, 20, 0.94)' : 'rgba(13, 30, 42, 0.84)';
        ctx.beginPath();
        ctx.roundRect(lx - pillW * 0.5, ly - pillH * 0.5, pillW, pillH, 13);
        ctx.fill();
        ctx.restore();

        ctx.strokeStyle = selected ? '#F3C454' : hovered ? '#FFFFFF' : region.colorHex;
        ctx.lineWidth = selected ? 2.2 : hovered ? 1.8 : 1.4;
        ctx.beginPath();
        ctx.roundRect(lx - pillW * 0.5, ly - pillH * 0.5, pillW, pillH, 13);
        ctx.stroke();

        // Small color swatch dot
        ctx.fillStyle = region.colorHex;
        ctx.beginPath();
        ctx.arc(lx - pillW * 0.5 + 11, ly, 3.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#F8FAFC';
        ctx.fillText(text, lx + 4, ly + 0.5);

        if (hovered && worldMapSelectMode) {
          ctx.font = '700 10px "Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif';
          ctx.fillStyle = 'rgba(243, 196, 84, 0.95)';
          ctx.fillText('Double-click to explore in 3D', lx, ly + pillH * 0.5 + 12);
        }
      }
      ctx.restore();

      drawCartographicCompass();

      // Hover brush ring in World Map mode
      if (hoverWorld && !worldMapSelectMode && !shiftHeld && !isPanning) {
        const [px, py] = toPx(hoverWorld[0], hoverWorld[1]);
        const activeRegion = worldMap.regions.find((r) => r.code === store.selectedWorldLandCode);
        const ringColor =
          store.worldMapBrushMode === 'terrain'
            ? WORLD_TERRAIN_YELLOW
            : store.worldMapBrushMode === 'eraseTerrain'
            ? '#F2545B'
            : store.worldMapBrushMode === 'clearLand'
            ? '#94A3B8'
            : activeRegion?.colorHex ?? '#20B46A';
        ctx.strokeStyle = ringColor;
        ctx.lineWidth = 2.2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.arc(px, py, Math.max(6, activeBrushRadius * scaleM), 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      ctx.restore();
      return;
    }

    // LAND EDIT MODE: High-res bilinear offscreen topographic atlas raster
    const size = terrain.size;
    const width = size + 1;
    const rasterSize = Math.min(512, Math.max(320, size * 2));
    const originX = activeRegionOrigin?.[0] ?? 0;
    const originZ = activeRegionOrigin?.[1] ?? 0;
    const checkNeighborLands = Boolean(worldMap && activeRegionCode && activeRegionCode > 0);
    const snowStartHeight = terrain.mountainConfig?.snowStartHeight ?? 10.5;
    const rockStartHeight = terrain.mountainConfig?.rockStartHeight ?? 5.5;
    const landCacheKey = `landAtlas:${currentLevel.id}:${terrain.revision}:${worldMap?.revision ?? 0}:${activeRegionCode ?? 0}:${originX}:${originZ}:${landTerrainRadius}:${isFreeform ? 1 : 0}:${snowStartHeight}:${rockStartHeight}:${size}:${rasterSize}`;

    let landCache = landTerrainCacheRef.current;
    if (!landCache || landCache.key !== landCacheKey || landCache.canvas.width !== rasterSize) {
      const offCanvas =
        landCache && landCache.canvas.width === rasterSize
          ? landCache.canvas
          : document.createElement('canvas');
      if (offCanvas.width !== rasterSize) offCanvas.width = rasterSize;
      if (offCanvas.height !== rasterSize) offCanvas.height = rasterSize;
      const offCtx =
        landCache && landCache.canvas === offCanvas
          ? landCache.ctx
          : offCanvas.getContext('2d');
      if (offCtx) {
        const img =
          landCache?.img &&
          landCache.img.width === rasterSize &&
          landCache.img.height === rasterSize
            ? landCache.img
            : offCtx.createImageData(rasterSize, rasterSize);
        const data = img.data;
        data.fill(0);
        const wmSample: WorldMapSample = { land: 0, regionCode: 0, isBorder: false };
        const shoreMax = landShoreRadius * 0.99;
        const shoreMaxSq = shoreMax * shoreMax;
        const heights = terrain.heights;
        const layers = terrain.layers;
        const waterLevel = IslandTerrain.waterLevel;
        const scaleToGrid = size / Math.max(1, rasterSize - 1);
        const worldStep = (2 * landTerrainRadius) / Math.max(1, rasterSize - 1);

        for (let py = 0; py < rasterSize; py++) {
          const vz = -landTerrainRadius + py * worldStep;
          const gz = py * scaleToGrid;
          const rNear = Math.min(size - 1, Math.max(0, Math.round(gz)));
          const rNearOff = rNear * width;
          const pRowOff = py * rasterSize;
          const vzSq = vz * vz;

          for (let px = 0; px < rasterSize; px++) {
            const vx = -landTerrainRadius + px * worldStep;
            if (!isFreeform && vx * vx + vzSq > shoreMaxSq) continue;
            const gx = px * scaleToGrid;
            const pOff = (pRowOff + px) * 4;

            if (checkNeighborLands && worldMap) {
              sampleWorldMapInto(worldMap, originX + vx, originZ + vz, wmSample);
            }
            const isGrayNeighbor =
              checkNeighborLands && wmSample.land === 1 && wmSample.regionCode !== activeRegionCode;

            const height = sampleBilinearGrid(heights, width, size, gx, gz);

            if (isGrayNeighbor) {
              let rByte = GRAY_NEIGHBOR_RGB[0];
              let gByte = GRAY_NEIGHBOR_RGB[1];
              let bByte = GRAY_NEIGHBOR_RGB[2];
              if (wmSample.isBorder) {
                rByte = Math.round(rByte * 0.72 + 15 * 0.28);
                gByte = Math.round(gByte * 0.72 + 23 * 0.28);
                bByte = Math.round(bByte * 0.72 + 42 * 0.28);
              }
              data[pOff] = rByte;
              data[pOff + 1] = gByte;
              data[pOff + 2] = bByte;
              data[pOff + 3] = 255;
              continue;
            }

            if (height <= waterLevel - 0.14) {
              // Smooth turquoise shallow coastal shelf around submerged shorelines
              const shelf = smoothstep(waterLevel - 2.4, waterLevel - 0.14, height);
              if (isFreeform) {
                if (shelf > 0.04) {
                  data[pOff] = clampByte(20 + shelf * 46);
                  data[pOff + 1] = clampByte(96 + shelf * 88);
                  data[pOff + 2] = clampByte(132 + shelf * 64);
                  data[pOff + 3] = clampByte(shelf * 215);
                }
                continue;
              }
              data[pOff] = clampByte(OCEAN_TILE_RGB[0] + shelf * 36);
              data[pOff + 1] = clampByte(OCEAN_TILE_RGB[1] + shelf * 64);
              data[pOff + 2] = clampByte(OCEAN_TILE_RGB[2] + shelf * 42);
              data[pOff + 3] = 255;
              continue;
            }

            const cNear = Math.min(size - 1, Math.max(0, Math.round(gx)));
            const layer = layers[rNearOff + cNear] ?? 0;

            let rgb: [number, number, number];
            if (height > snowStartHeight) {
              rgb = SNOW_TILE_RGB;
            } else if (height > rockStartHeight && layer === 0) {
              rgb = ROCK_TILE_RGB;
            } else {
              rgb = LAYER_RGB[layer] ?? LAYER_RGB[0];
            }

            // NW directional sun hillshading from bilinear height gradient
            const hL = sampleBilinearGrid(heights, width, size, Math.max(0, gx - 0.75), gz);
            const hR = sampleBilinearGrid(heights, width, size, Math.min(size, gx + 0.75), gz);
            const hU = sampleBilinearGrid(heights, width, size, gx, Math.max(0, gz - 0.75));
            const hD = sampleBilinearGrid(heights, width, size, gx, Math.min(size, gz + 0.75));
            const slopeShade = Math.max(
              0.74,
              Math.min(1.18, 0.96 + (-(hR - hL) * 0.55 - (hD - hU) * 0.55) * 0.22)
            );

            // Delicate topographic elevation contours every 2.5m
            const contourPos = (height - waterLevel) / 2.5;
            const contourDist = Math.abs(contourPos - Math.round(contourPos));
            const contourMul = height > waterLevel + 1.0 && contourDist < 0.048 ? 0.87 : 1.0;

            // Gentle shoreline foam/ink definition right at water edge
            const shoreRim = 1 - smoothstep(waterLevel - 0.14, waterLevel + 0.22, height);

            let rByte = rgb[0] * slopeShade * contourMul;
            let gByte = rgb[1] * slopeShade * contourMul;
            let bByte = rgb[2] * slopeShade * contourMul;

            if (height > 2.2) {
              const elevLift = Math.min(0.24, (height - 2.2) * 0.02);
              rByte = rByte * (1 - elevLift) + 255 * elevLift;
              gByte = gByte * (1 - elevLift) + 255 * elevLift;
              bByte = bByte * (1 - elevLift) + 255 * elevLift;
            }

            if (shoreRim > 0.02) {
              const rim = shoreRim * 0.32;
              rByte = rByte * (1 - rim) + 236 * rim;
              gByte = gByte * (1 - rim) + 220 * rim;
              bByte = bByte * (1 - rim) + 178 * rim;
            }

            const selMask = terrain.selectedTextureMask?.[rNearOff + cNear] ?? 0;
            if (selMask > 0.02) {
              const selT = Math.max(0, Math.min(1, (selMask - 0.18) / 0.5));
              const smoothSel = selT * selT * (3 - 2 * selT);
              const orangeShade = Math.max(0.62, Math.min(1.12, slopeShade * contourMul));
              rByte = rByte * (1 - smoothSel) + 252 * orangeShade * smoothSel;
              gByte = gByte * (1 - smoothSel) + 122 * orangeShade * smoothSel;
              bByte = bByte * (1 - smoothSel) + 18 * orangeShade * smoothSel;
            }

            data[pOff] = clampByte(rByte);
            data[pOff + 1] = clampByte(gByte);
            data[pOff + 2] = clampByte(bByte);
            data[pOff + 3] = 255;
          }
        }
        offCtx.putImageData(img, 0, 0);
        landCache = { key: landCacheKey, canvas: offCanvas, ctx: offCtx, img };
      } else {
        landCache = { key: landCacheKey, canvas: offCanvas, ctx: null, img: null };
      }
      landTerrainCacheRef.current = landCache;
    }

    const [landLeftPx, landTopPx] = toPx(-landTerrainRadius, -landTerrainRadius);
    const [landRightPx, landBottomPx] = toPx(landTerrainRadius, landTerrainRadius);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      landCache.canvas,
      landLeftPx,
      landTopPx,
      landRightPx - landLeftPx,
      landBottomPx - landTopPx
    );
    ctx.restore();

    drawCartographicCompass();

    // Dimmed labels on neighboring gray lands visible inside this Land's window
    if (worldMap && activeRegionCode && regionCentroids) {
      ctx.save();
      ctx.font = '700 11px ui-sans-serif, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const region of worldMap.regions) {
        if (region.code === activeRegionCode) continue;
        const c = regionCentroids.get(region.code);
        if (!c || c.cellCount === 0) continue;
        const localX = c.x - originX;
        const localZ = c.z - originZ;
        if (
          Math.abs(localX) > landShoreRadius * 1.15 ||
          Math.abs(localZ) > landShoreRadius * 1.15
        ) {
          continue;
        }
        const [lx, ly] = toPx(localX, localZ);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
        ctx.fillText(region.name, lx + 1, ly + 1);
        ctx.fillStyle = 'rgba(226, 232, 240, 0.65)';
        ctx.fillText(region.name, lx, ly);
      }
      ctx.restore();
    }

    // Water bodies overlay
    const waterBodies = terrain.waterBodies ?? createDefaultWaterBodies();
    for (const wb of waterBodies) {
      const selected = store.selectedWaterBodyId === wb.id;
      ctx.save();
      ctx.fillStyle = wb.waterColor || '#2E86AB';
      ctx.globalAlpha = 0.72;
      ctx.strokeStyle = selected ? '#FFFFFF' : 'rgba(186,230,253,0.75)';
      ctx.lineWidth = selected ? 2.5 : 1.2;

      if (wb.points && wb.points.length >= 2) {
        ctx.beginPath();
        wb.points.forEach((pt, idx) => {
          const [px, py] = toPx(pt[0], pt[1]);
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = wb.waterColor || '#2E86AB';
        ctx.lineWidth = Math.max(3, wb.width * scaleM);
        ctx.stroke();
      } else {
        const [px, py] = toPx(wb.center[0], wb.center[1]);
        ctx.beginPath();
        ctx.ellipse(
          px,
          py,
          Math.max(4, wb.radiusX * scaleM),
          Math.max(4, wb.radiusZ * scaleM),
          0,
          0,
          Math.PI * 2
        );
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // Roads / Trails overlay
    for (const road of terrain.roads ?? []) {
      if (road.points.length < 2) continue;
      const selected = store.selectedRoadId === road.id;
      ctx.save();
      ctx.beginPath();
      road.points.forEach((pt, idx) => {
        const [px, py] = toPx(pt[0], pt[1]);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.strokeStyle = selected ? '#FBBF24' : '#B87C4C';
      ctx.lineWidth = Math.max(2.5, road.width * scaleM);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
    }

    // Scatter foliage/rock dots
    for (const item of terrain.scatter) {
      if (worldMap && activeRegionCode) {
        const wmS = sampleWorldMapAtWorld(worldMap, originX + item.x, originZ + item.z);
        if (wmS.land === 1 && wmS.regionCode !== activeRegionCode) continue;
      }
      const [px, py] = toPx(item.x, item.z);
      if (item.kind === 'pine') {
        ctx.fillStyle = '#154D2B';
        ctx.beginPath();
        ctx.arc(px, py, Math.max(1.8, 1.5 * scaleM), 0, Math.PI * 2);
        ctx.fill();
      } else if (item.kind === 'oak' || item.kind === 'birch' || item.kind === 'tree') {
        ctx.fillStyle = item.kind === 'birch' ? '#85CC4E' : '#2D7A36';
        ctx.beginPath();
        ctx.arc(px, py, Math.max(2.0, 1.7 * scaleM), 0, Math.PI * 2);
        ctx.fill();
      } else if (item.kind === 'deadTree') {
        ctx.fillStyle = '#4B5563';
        ctx.beginPath();
        ctx.arc(px, py, Math.max(2.0, 1.6 * scaleM), 0, Math.PI * 2);
        ctx.fill();
      } else if (item.kind === 'lilypad') {
        ctx.fillStyle = '#10B981';
        ctx.beginPath();
        ctx.arc(px, py, Math.max(1.5, 1.1 * scaleM), 0, Math.PI * 2);
        ctx.fill();
      } else if (item.kind === 'bush' || item.kind === 'berryBush') {
        ctx.fillStyle = '#38A169';
        ctx.fillRect(px - 1.5, py - 1.5, 3, 3);
      } else if (item.kind === 'flower') {
        ctx.fillStyle = '#F472B6';
        ctx.fillRect(px - 1.2, py - 1.2, 2.4, 2.4);
      } else if (item.kind === 'plant') {
        ctx.fillStyle = '#22C55E';
        ctx.strokeStyle = '#14532D';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.arc(px, py, Math.max(2.1, 1.35 * scaleM), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (item.kind === 'rock') {
        ctx.fillStyle = '#94A3B8';
        ctx.fillRect(px - 1.8, py - 1.8, 3.6, 3.6);
      } else if (item.kind === 'custom') {
        ctx.fillStyle = '#A855F7';
        ctx.beginPath();
        ctx.arc(px, py, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Caves
    for (const cave of terrain.caves ?? []) {
      const [px, py] = toPx(cave.x, cave.z);
      const selected = store.selectedCaveId === cave.id;
      ctx.fillStyle = '#1F1B2E';
      ctx.strokeStyle = selected ? '#FFFFFF' : '#A855F7';
      ctx.lineWidth = selected ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.arc(px, py, Math.max(5, 4.2 * (cave.scale ?? 1) * scaleM), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Placed Entities (unique character shapes/colors, brown 3/4 chair for props, gray house for buildings)
    for (const ent of currentLevel.entities) {
      const [wx, wz] = levelBoardToWorld(currentLevel, ent.position);
      const [px, py] = toPx(wx, wz);
      const isSelected = store.selectedEntityID === ent.id;
      const customAsset = ent.customAssetId ? customAssetMap.get(ent.customAssetId) : undefined;
      const category = isCharacterEntityKind(ent.kind)
        ? 'character'
        : isBuildingEntity(ent, customAsset)
        ? 'building'
        : 'prop';
      drawCanvasEntityMarker(ctx, px, py, {
        category,
        seedId: getEntityMarkerKey(ent),
        orderedCharacterIds,
        isSelected,
      });
    }

    // Hero Start marker
    if (currentLevel.hasStart) {
      const env = getEnvironmentType(currentLevel);
      const startBp =
        store.playFromPoint ??
        currentLevel.startPoint ??
        (env === 'sideScroller' ? { x: 0.1, y: 0.5 } : { x: 0.14, y: 0.8 });
      const [hx, hz] = levelBoardToWorld(currentLevel, startBp);
      const [px, py] = toPx(hx, hz);
      const isHeroSelected = store.selectedEntityID === HERO_START_ENTITY_ID;
      drawCanvasEntityMarker(ctx, px, py, {
        category: 'hero',
        seedId: HERO_START_ENTITY_ID,
        isSelected: isHeroSelected,
      });
    }

    // Hover brush ring
    if (
      hoverWorld &&
      cameraNavMode === 'brush' &&
      (tool !== 'inspect' || isPlacingHero) &&
      !shiftHeld &&
      !isPanning
    ) {
      const [px, py] = toPx(hoverWorld[0], hoverWorld[1]);
      const activeMeta = PAINTER_2D_TOOLS.find((t) => t.id === tool);
      ctx.strokeStyle = isPlacingHero
        ? '#7C5CFF'
        : activePlacementAssetId
        ? '#20B46A'
        : activeMeta?.accent ?? '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(
        px,
        py,
        isPlacingHero || activePlacementAssetId ? 10 : Math.max(6, brushRadius * scaleM),
        0,
        Math.PI * 2
      );
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.restore();
  }, [
    currentLevel,
    terrain,
    worldMap,
    regionCentroids,
    isWorldMapMode,
    isFreeform,
    activeRegionCode,
    activeRegionOrigin,
    worldMapRadius,
    viewShoreRadius,
    worldMapSelectMode,
    zoom,
    pan,
    hoverWorld,
    tool,
    brushRadius,
    activeBrushRadius,
    activePlacementAssetId,
    isPlacingHero,
    shiftHeld,
    isPanning,
    cameraNavMode,
    store.playFromPoint,
    store.selectedEntityID,
    store.selectedWaterBodyId,
    store.selectedCaveId,
    store.selectedRoadId,
    store.selectedWorldLandCode,
    store.worldMapBrushMode,
    viewportSize,
    orderedCharacterIds,
    customAssetMap,
    minimalChrome,
    insetLeft,
    insetRight,
    insetTop,
    insetBottom,
  ]);

  const applyStrokeAtPoint = useCallback(
    (wx: number, wz: number, isStart: boolean) => {
      lastWorked2DPointRef.current = [wx, wz];
      if (isLocalViewRef.current) {
        const container = containerRef.current;
        const w = Math.max(240, container?.clientWidth || viewportSize[0]);
        const h = Math.max(200, container?.clientHeight || viewportSize[1]);
        const safeW = Math.max(160, w - insetLeft - insetRight);
        const safeH = Math.max(160, h - insetTop - insetBottom);
        const offsetX = insetLeft + safeW * 0.5 - w * 0.5;
        const offsetY = insetTop + safeH * 0.5 - h * 0.5;
        const halfSpanNow = Math.min(w, h) * 0.45 * zoom;
        const targetPanX = offsetX - (wx / viewShoreRadius) * halfSpanNow;
        const targetPanY = offsetY - (wz / viewShoreRadius) * halfSpanNow;
        setPan((prev) => [
          prev[0] + (targetPanX - prev[0]) * 0.22,
          prev[1] + (targetPanY - prev[1]) * 0.22,
        ]);
      }
      if (isWorldMapMode) {
        if (worldMapSelectMode) {
          if (!isStart || !worldMap) return;
          const res = sampleWorldMapAtWorld(worldMap, wx, wz);
          if (res.land === 1 && res.regionCode > 0) {
            const now = performance.now();
            const prev = lastLandClickRef.current;
            store.setSelectedWorldLandCode(res.regionCode);
            if (prev && prev.code === res.regionCode && now - prev.time < 360) {
              const targetRegion = worldMap.regions.find((r) => r.code === res.regionCode);
              if (targetRegion) {
                store.enterWorldEditorScope(targetRegion.levelId);
              }
              lastLandClickRef.current = null;
            } else {
              lastLandClickRef.current = { code: res.regionCode, time: now };
            }
          } else {
            store.setSelectedWorldLandCode(null);
            lastLandClickRef.current = null;
          }
          return;
        }
        const now = performance.now();
        if (!isStart && now - lastStrokeMsRef.current < 45) return;
        lastStrokeMsRef.current = now;
        store.applyWorldMapBrushStroke(
          store.worldMapBrushMode,
          wx,
          wz,
          activeBrushRadius,
          isStart,
          isStart
        );
        return;
      }

      if (isPlacingHero && currentLevel) {
        if (isStart) {
          const bp = store.placeWorldPointBoardHelper(wx, wz);
          store.moveEntity(HERO_START_ENTITY_ID, bp, true);
          store.setSelectedEntityID(HERO_START_ENTITY_ID);
          onPlacedHeroFrom2D?.();
        }
        return;
      }

      if (activePlacementAssetId) {
        if (isStart) {
          onPlaceCustomAssetAtWorldPoint(activePlacementAssetId, wx, wz);
        }
        return;
      }

      if (tool === 'inspect' && currentLevel) {
        if (!isStart) {
          if (draggingInspectIdRef.current) {
            const bp = store.placeWorldPointBoardHelper(wx, wz);
            store.moveEntity(draggingInspectIdRef.current, bp, false);
          }
          return;
        }
        // Pick closest Hero, entity, cave, or water body near click
        let bestDist = 10;
        let hitEntityId: string | null = null;
        if (currentLevel.hasStart) {
          const env = getEnvironmentType(currentLevel);
          const heroBp =
            store.playFromPoint ??
            currentLevel.startPoint ??
            (env === 'sideScroller' ? { x: 0.1, y: 0.5 } : { x: 0.14, y: 0.8 });
          const [hx, hz] = levelBoardToWorld(currentLevel, heroBp);
          const hd = Math.hypot(hx - wx, hz - wz);
          if (hd < bestDist) {
            bestDist = hd;
            hitEntityId = HERO_START_ENTITY_ID;
          }
        }
        for (const ent of currentLevel.entities) {
          const [ex, ez] = levelBoardToWorld(currentLevel, ent.position);
          const d = Math.hypot(ex - wx, ez - wz);
          if (d < bestDist) {
            bestDist = d;
            hitEntityId = ent.id;
          }
        }
        if (hitEntityId) {
          draggingInspectIdRef.current = hitEntityId;
          onSelectEntityFrom2D(hitEntityId);
          return;
        }
        for (const cave of terrain.caves ?? []) {
          if (Math.hypot(cave.x - wx, cave.z - wz) < 12) {
            store.setSelectedCaveId(cave.id);
            store.setActiveWorldDomain('caves');
            return;
          }
        }
        for (const wb of terrain.waterBodies ?? []) {
          if (Math.hypot(wb.center[0] - wx, wb.center[1] - wz) < Math.max(wb.radiusX, 12)) {
            store.setSelectedWaterBodyId(wb.id);
            store.setActiveWorldDomain('water');
            return;
          }
        }
        return;
      }

      if (tool === 'inspect') return;
      const now = performance.now();
      if (!isStart && now - lastStrokeMsRef.current < 65) return;
      lastStrokeMsRef.current = now;
      store.apply2DOverviewStroke(tool, wx, wz, activeBrushRadius, density, isStart, isStart);
    },
    [
      activeBrushRadius,
      activePlacementAssetId,
      currentLevel,
      density,
      isPlacingHero,
      isWorldMapMode,
      onPlaceCustomAssetAtWorldPoint,
      onPlacedHeroFrom2D,
      onSelectEntityFrom2D,
      store,
      terrain.caves,
      terrain.waterBodies,
      tool,
      worldMap,
      worldMapSelectMode,
    ]
  );

  if (!currentLevel) return null;

  const zoomPercent = Math.round(zoom * 100);
  const maxZoom = 6;

  return (
    <div className="w-full h-full flex flex-col bg-[#081B2C] select-none overflow-hidden">
      {/* Upper Workspace: Unobstructed Map Canvas + Optional Outside Side Rail */}
      <div className="flex-1 min-h-0 flex">
        {/* Map Canvas Area */}
        <div
          ref={containerRef}
          className="flex-1 min-w-0 min-h-0 relative bg-[#081B2C] overflow-hidden"
          onDragOver={(e) => {
            if (isWorldMapMode) return;
            const hasAsset = e.dataTransfer.types.includes(MAKER_ASSET_DRAG_MIME);
            const hasHero = e.dataTransfer.types.includes(MAKER_HERO_DRAG_MIME);
            if (!hasAsset && !hasHero) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
            setHoverWorld(screenToWorld(e.clientX, e.clientY));
          }}
          onDragLeave={() => {
            setHoverWorld(null);
          }}
          onDrop={(e) => {
            if (isWorldMapMode) return;
            setHoverWorld(null);
            if (e.dataTransfer.types.includes(MAKER_HERO_DRAG_MIME)) {
              e.preventDefault();
              const [wx, wz] = screenToWorld(e.clientX, e.clientY);
              const bp = store.placeWorldPointBoardHelper(wx, wz);
              store.updateLevel('enable and place hero', (lvl) => ({
                ...lvl,
                hasStart: true,
                startPoint: bp,
              }));
              store.moveEntity(HERO_START_ENTITY_ID, bp, true);
              store.setSelectedEntityID(HERO_START_ENTITY_ID);
              onPlacedHeroFrom2D?.();
              return;
            }
            const assetId = e.dataTransfer.getData(MAKER_ASSET_DRAG_MIME);
            if (!assetId) return;
            e.preventDefault();
            const [wx, wz] = screenToWorld(e.clientX, e.clientY);
            onPlaceCustomAssetAtWorldPoint(assetId, wx, wz);
          }}
        >
          <canvas
            ref={canvasRef}
            className="w-full h-full block touch-none"
            style={{
              cursor: isPanning
                ? 'grabbing'
                : shiftHeld || cameraNavMode === 'pan' || cameraNavMode === 'rotate'
                ? 'grab'
                : (isWorldMapMode ? worldMapSelectMode : tool === 'inspect')
                ? 'default'
                : 'crosshair',
            }}
            onPointerDown={(e) => {
              setShiftHeld(e.shiftKey);
              if (
                e.button === 1 ||
                e.button === 2 ||
                e.shiftKey ||
                cameraNavMode === 'pan' ||
                cameraNavMode === 'rotate'
              ) {
                userAdjustedViewRef.current = true;
                panningRef.current = {
                  startX: e.clientX,
                  startY: e.clientY,
                  origPan: [...pan] as [number, number],
                };
                setIsPanning(true);
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // ignore pointer capture fallback
                }
                return;
              }
              paintingRef.current = true;
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // ignore pointer capture fallback
              }
              const [wx, wz] = screenToWorld(e.clientX, e.clientY);
              setHoverWorld([wx, wz]);
              applyStrokeAtPoint(wx, wz, true);
            }}
            onPointerMove={(e) => {
              if (e.shiftKey !== shiftHeld) {
                setShiftHeld(e.shiftKey);
              }
              if (panningRef.current) {
                const dx = e.clientX - panningRef.current.startX;
                const dy = e.clientY - panningRef.current.startY;
                setPan([panningRef.current.origPan[0] + dx, panningRef.current.origPan[1] + dy]);
                return;
              }
              const [wx, wz] = screenToWorld(e.clientX, e.clientY);
              setHoverWorld([wx, wz]);
              if (paintingRef.current) {
                applyStrokeAtPoint(wx, wz, false);
              }
            }}
            onPointerUp={(e) => {
              paintingRef.current = false;
              draggingInspectIdRef.current = null;
              panningRef.current = null;
              setIsPanning(false);
              setShiftHeld(e.shiftKey);
              try {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
              } catch {
                // ignore release fallback
              }
            }}
            onPointerCancel={() => {
              paintingRef.current = false;
              draggingInspectIdRef.current = null;
              panningRef.current = null;
              setIsPanning(false);
            }}
            onPointerLeave={() => {
              if (!panningRef.current && !paintingRef.current) {
                draggingInspectIdRef.current = null;
                setHoverWorld(null);
              }
            }}
            onContextMenu={(e) => e.preventDefault()}
            onWheel={(e) => {
              e.preventDefault();
              userAdjustedViewRef.current = true;
              const factor = e.deltaY < 0 ? 1.12 : 0.89;
              setZoom((z) => Math.max(0.65, Math.min(maxZoom, z * factor)));
            }}
          />

          {/* Tactile skeuomorphic Zoom, Fit & Coords control in minimalChrome mode */}
          {minimalChrome && (
            <div className="pointer-events-none absolute left-4 bottom-3 z-10 flex flex-col items-start gap-2">
              {(isPanning || shiftHeld) && (
                <div
                  className="pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#162C1E] border-[3px] border-[#F3C454] text-xs font-extrabold text-white shadow-[0_4px_0_rgba(10,20,14,0.5)]"
                  data-testid="pan-hand-indicator"
                >
                  <Hand
                    size={13}
                    className={isPanning ? 'text-[#2BB673] shrink-0' : 'text-[#F3C454] shrink-0'}
                  />
                  <span>{isPanning ? 'Panning' : 'Shift · Pan'}</span>
                </div>
              )}
              <div className="pointer-events-auto inline-flex items-center gap-1 px-2 py-1.5 rounded-2xl bg-[#162C1E] border-[3px] border-[#365B43] shadow-[inset_0_2px_0_rgba(255,255,255,0.18),inset_0_-3px_0_rgba(0,0,0,0.4),0_5px_0_rgba(10,20,14,0.55)] text-white">
                <button
                  type="button"
                  onClick={() => {
                    userAdjustedViewRef.current = true;
                    setZoom((z) => Math.max(0.65, z * 0.85));
                  }}
                  className="w-7 h-7 rounded-xl inline-flex items-center justify-center text-[#C8D6CD] hover:text-white hover:bg-white/10 transition-colors"
                  title="Zoom Out"
                  aria-label="Zoom Out"
                >
                  <ZoomOut size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    userAdjustedViewRef.current = false;
                    const fitted = computeLandFit();
                    setZoom(fitted.zoom);
                    setPan(fitted.pan);
                  }}
                  className="px-2 h-7 rounded-xl inline-flex items-center gap-1 text-[11px] font-bold tabular-nums text-[#F3C454] hover:bg-white/10 transition-colors whitespace-nowrap"
                  title="Fit & Center Atlas"
                  aria-label="Reset Pan & Zoom"
                >
                  <RotateCcw size={12} />
                  <span>{zoomPercent}%</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    userAdjustedViewRef.current = true;
                    setZoom((z) => Math.min(maxZoom, z * 1.15));
                  }}
                  className="w-7 h-7 rounded-xl inline-flex items-center justify-center text-[#C8D6CD] hover:text-white hover:bg-white/10 transition-colors"
                  title="Zoom In"
                  aria-label="Zoom In"
                >
                  <ZoomIn size={14} />
                </button>
                <div className="w-px h-4 bg-white/15 mx-0.5" />
                <button
                  type="button"
                  onClick={() => {
                    const next = !isLocalView;
                    setIsLocalView(next);
                    isLocalViewRef.current = next;
                    if (next) {
                      userAdjustedViewRef.current = true;
                      const fitted = computeLandFit();
                      const closeZoom = Math.min(maxZoom, Math.max(2.35, fitted.zoom * 2.15));
                      const pt = lastWorked2DPointRef.current ?? hoverWorld ?? [0, 0];
                      const container = containerRef.current;
                      const w = Math.max(240, container?.clientWidth || viewportSize[0]);
                      const h = Math.max(200, container?.clientHeight || viewportSize[1]);
                      const safeW = Math.max(160, w - insetLeft - insetRight);
                      const safeH = Math.max(160, h - insetTop - insetBottom);
                      const offsetX = insetLeft + safeW * 0.5 - w * 0.5;
                      const offsetY = insetTop + safeH * 0.5 - h * 0.5;
                      const halfSpanClose = Math.min(w, h) * 0.45 * closeZoom;
                      setZoom(closeZoom);
                      setPan([
                        offsetX - (pt[0] / viewShoreRadius) * halfSpanClose,
                        offsetY - (pt[1] / viewShoreRadius) * halfSpanClose,
                      ]);
                    } else {
                      userAdjustedViewRef.current = false;
                      const fitted = computeLandFit();
                      setZoom(fitted.zoom);
                      setPan(fitted.pan);
                    }
                  }}
                  className={`h-7 px-2.5 rounded-xl inline-flex items-center gap-1.5 text-[11px] font-extrabold transition-all ${
                    isLocalView
                      ? 'bg-[#EFD170] text-[#17281E] border border-[#17281E] shadow-[0_2px_0_rgba(0,0,0,0.45)]'
                      : 'text-[#C8D6CD] hover:text-white hover:bg-white/10'
                  }`}
                  title="LOCAL VIEW: Zoom in close to your active painting area and smoothly follow your brush!"
                >
                  <DrawnLocalViewIcon size={15} active={isLocalView} />
                  <span>LOCAL VIEW</span>
                </button>
                {hoverWorld && (
                  <>
                    <div className="w-px h-4 bg-white/15 mx-0.5" />
                    <span className="px-2 text-[10px] font-mono tabular-nums text-[#C8D6CD] whitespace-nowrap">
                      {hoverWorld[0].toFixed(0)}, {hoverWorld[1].toFixed(0)}m
                      {!isWorldMapMode &&
                        ` · Y ${sampleTerrainHeight(terrain, hoverWorld[0], hoverWorld[1]).toFixed(1)}m`}
                    </span>
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Outside Right Rail (only in legacy non-minimal mode) */}
        {!minimalChrome && (
        <aside
          className={`w-[126px] shrink-0 flex flex-col justify-between p-2.5 gap-3 overflow-y-auto maker-scroll text-white ${
            isWorldMapMode
              ? 'bg-[#15251B] border-l-[3px] border-[#365B43]'
              : 'bg-[#101522] border-l border-white/[0.1]'
          }`}
        >
          <div className="space-y-3">
            {/* Zoom Controls */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-extrabold">
                <span className="text-[#9CB0A3]">Zoom</span>
                <span className="tabular-nums text-[#F3C454]">{zoomPercent}%</span>
              </div>
              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    userAdjustedViewRef.current = true;
                    setZoom((z) => Math.min(maxZoom, z * 1.15));
                  }}
                  className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl text-[11px] ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARKER}`}
                  title="Zoom In"
                  aria-label="Zoom In"
                >
                  <ZoomIn size={14} className="text-[#F3C454]" />
                  <span>Closer</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    userAdjustedViewRef.current = true;
                    setZoom((z) => Math.max(0.65, z * 0.85));
                  }}
                  className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl text-[11px] ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARKER}`}
                  title="Zoom Out"
                  aria-label="Zoom Out"
                >
                  <ZoomOut size={14} className="text-[#9CB0A3]" />
                  <span>Farther</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    userAdjustedViewRef.current = false;
                    const fitted = computeLandFit();
                    setZoom(fitted.zoom);
                    setPan(fitted.pan);
                  }}
                  className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl text-[11px] ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARKER}`}
                  title="Fit & Center View"
                  aria-label="Reset Pan & Zoom"
                >
                  <RotateCcw size={13} className="text-[#2BB673]" />
                  <span>Center</span>
                </button>
              </div>
            </div>

            <div className="border-t-2 border-[#293B30]" />

            {/* Brush Size */}
            <label className="block space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-extrabold">
                <span className="text-[#9CB0A3]">Brush</span>
                <span className="tabular-nums text-[#F3C454]">{activeBrushRadius}m</span>
              </div>
              <input
                type="range"
                min={isWorldMapMode ? 6 : 3}
                max={isWorldMapMode ? 120 : 28}
                step={isWorldMapMode ? 2 : 1}
                value={activeBrushRadius}
                onChange={(e) => setActiveBrushRadius(Number(e.target.value))}
                className="w-full accent-[#F3C454]"
              />
            </label>

            {/* Density (Land Edit mode) */}
            {!isWorldMapMode && (
              <label className="block space-y-1">
                <div className="flex items-center justify-between text-[11px] font-bold">
                  <span className="text-slate-400">Density</span>
                  <span className="tabular-nums text-[#20B46A]">
                    {Math.round(density * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={1}
                  step={0.05}
                  value={density}
                  onChange={(e) => setDensity(Number(e.target.value))}
                  className="w-full accent-[#20B46A]"
                />
              </label>
            )}

            {(isPanning || shiftHeld) && (
              <div
                className="flex items-center gap-1.5 px-2 py-1.5 rounded-xl bg-[#18261E] border-2 border-[#F3C454]/60 text-[10px] font-extrabold"
                data-testid="pan-hand-indicator"
              >
                <Hand
                  size={12}
                  className={isPanning ? 'text-[#2BB673] shrink-0' : 'text-[#F3C454] shrink-0'}
                />
                <span className="truncate">{isPanning ? 'Panning' : 'Shift · Pan'}</span>
              </div>
            )}
          </div>

          {/* Live Coordinates / World Extent */}
          <div className="pt-2 border-t-2 border-[#2E4D39] text-[10px] font-mono tabular-nums text-[#C8D6CD] space-y-0.5">
            {hoverWorld ? (
              <>
                <div className="flex justify-between">
                  <span className="text-[#7D9486]">X</span>
                  <span>{hoverWorld[0].toFixed(0)}m</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#7D9486]">Z</span>
                  <span>{hoverWorld[1].toFixed(0)}m</span>
                </div>
                <div className="flex justify-between text-[#9CB0A3] pt-0.5">
                  <span>{isWorldMapMode ? 'Map' : 'Y'}</span>
                  <span>
                    {isWorldMapMode
                      ? `${worldMapRadius * 2}m`
                      : `${sampleTerrainHeight(terrain, hoverWorld[0], hoverWorld[1]).toFixed(1)}m`}
                  </span>
                </div>
              </>
            ) : (
              <div className="text-[#7D9486] leading-snug font-sans font-semibold">
                {isWorldMapMode
                  ? `Map ${worldMapRadius * 2}×${worldMapRadius * 2}m`
                  : 'Hover map for coords'}
              </div>
            )}
          </div>
        </aside>
        )}
      </div>

      {/* Flush Bottom Toolbar Under the Map Border (Hidden in minimalChrome or when Left Panel handles brushes) */}
      {!minimalChrome && !(isWorldMapMode && hideWorldMapToolbar) && (
      <div className="shrink-0 bg-[#121725] border-t border-white/[0.1] px-2.5 py-2">
        {isWorldMapMode && worldMap ? (
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => setWorldMapSelectMode(true)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap ${
                  worldMapSelectMode
                    ? 'bg-[#7C5CFF] text-white'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <MousePointer2 size={12} />
                <span>Select</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setWorldMapSelectMode(false);
                  store.setWorldMapBrushMode('terrain');
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition-colors whitespace-nowrap ${
                  !worldMapSelectMode && store.worldMapBrushMode === 'terrain'
                    ? 'bg-[#E5C67E] text-slate-900 shadow-xs'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full border border-black/25 shrink-0"
                  style={{ backgroundColor: WORLD_TERRAIN_YELLOW }}
                />
                <span>Terrain</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setWorldMapSelectMode(false);
                  store.setWorldMapBrushMode('eraseTerrain');
                }}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap ${
                  !worldMapSelectMode && store.worldMapBrushMode === 'eraseTerrain'
                    ? 'bg-[#F2545B] text-white'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Eraser size={12} />
                <span>Erase Land</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setWorldMapSelectMode(false);
                  store.setWorldMapBrushMode('clearLand');
                }}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap ${
                  !worldMapSelectMode && store.worldMapBrushMode === 'clearLand'
                    ? 'bg-slate-500 text-white'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span>Unassign</span>
              </button>

              <div className="h-4 w-px bg-white/15 mx-0.5" />

              {worldMap.regions.map((region) => {
                const paintingThisLand =
                  !worldMapSelectMode &&
                  store.worldMapBrushMode === 'paintLand' &&
                  store.selectedWorldLandCode === region.code;
                return (
                  <button
                    key={region.id}
                    type="button"
                    onClick={() => {
                      setWorldMapSelectMode(false);
                      store.setSelectedWorldLandCode(region.code);
                      store.setWorldMapBrushMode('paintLand');
                    }}
                    onDoubleClick={() => store.enterWorldEditorScope(region.levelId)}
                    title="Paint this Land color on terrain (Double-click to edit Land)"
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition-colors whitespace-nowrap ${
                      paintingThisLand
                        ? 'text-white shadow-xs ring-2 ring-white/70'
                        : 'bg-white/10 text-slate-200 hover:bg-white/20'
                    }`}
                    style={paintingThisLand ? { backgroundColor: region.colorHex } : undefined}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full border border-white/50 shrink-0"
                      style={{ backgroundColor: region.colorHex }}
                    />
                    <span className="max-w-[96px] truncate">{region.name}</span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => {
                  setWorldMapSelectMode(false);
                  store.addWorldLandRegion();
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#7C5CFF] hover:bg-[#6A48F5] text-white text-[11px] font-extrabold whitespace-nowrap"
              >
                <Plus size={12} />
                <span>New Land</span>
              </button>
            </div>

            <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.06] text-slate-300 text-[11px] font-bold cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={store.worldMapAutoLand}
                onChange={(e) => store.setWorldMapAutoLand(e.target.checked)}
                className="accent-[#20B46A]"
              />
              <span>Auto-Land</span>
            </label>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-1">
            {PAINTER_2D_TOOLS.map((item) => {
              const Icon = item.Icon;
              const active = !activePlacementAssetId && tool === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTool(item.id);
                    onLandToolChange?.(item.id);
                  }}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap ${
                    active
                      ? item.id === 'terrain'
                        ? 'text-slate-900 shadow-xs'
                        : 'text-white shadow-xs'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                  style={active ? { backgroundColor: item.accent } : undefined}
                >
                  <Icon size={12} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
      )}
    </div>
  );
};

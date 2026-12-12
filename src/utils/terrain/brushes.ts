import { evaluateBrushFalloff, organicMossPatch, quinticSmooth } from './core';
import type {
  CaveGrotto,
  CaveTunnelNode,
  PaintedRoadStroke,
  PaintedWaterStroke,
  RockScatterStyleConfig,
  RockShapeKind,
  RockSizeClass,
  RoadsideSceneryKind,
  ScatterItem,
  TerrainBrush,
  TerrainBrushEdgeStyle,
  TerrainBrushFalloff,
  TerrainBrushOptions,
  TerrainData,
  TerrainTexturePaletteSettings,
  TerrainTextureSlotId,
  TreeScatterBrushConfig,
  TreeScatterSpecies,
} from '../../types/maker';
import {
  createDefaultWaterMakerConfig,
  rebuildPaintedWaterOnTerrain,
  resolveWaterEcosystemProps,
  syncWaterBaselineAfterNonWaterEdit,
} from './waterEcosystem';
import { grassPresetIdToCode } from './grassEcosystem';
import {
  applyProceduralTerrainStamp,
} from '../world/proceduralTerrain';
import {
  createDefaultDirtAndRoadConfig,
  createDefaultWaterBodies,
  evaluateRoadCrossSectionOffset,
  normalizeCaveGrotto,
  IslandTerrain,
  IslandRiver,
  getTerrainRadius,
  uid,
  ensureUpgradedTerrain,
  sampleTerrainHeight,
  packTerrainWeathering,
  unpackTerrainWeathering,
  resolveRoadEdgeBounds,
  resolveRoadsideScenery,
  resolveTexturePaletteSettings,
} from './core';

function evaluateBrushEdgeOrganicNoise(
  vx: number,
  vz: number,
  x: number,
  z: number,
  normDist: number,
  brush: TerrainBrush,
  styleSetting: TerrainBrushEdgeStyle,
  edgeNoise: number,
  edgeSpread: number
): boolean {
  if (normDist > 1.0) return false;
  const resolvedStyle: Exclude<TerrainBrushEdgeStyle, 'auto'> =
    styleSetting !== 'auto'
      ? styleSetting
      : brush === 'paintGrass' || brush === 'paintTallGrass'
      ? 'bladed'
      : brush === 'paintRock' || brush === 'weatherCracks'
      ? 'craggy'
      : brush === 'paintMoss' ||
        brush === 'weatherMoss' ||
        brush === 'paintClumpyDirt' ||
        brush === 'paintCobble' ||
        brush === 'paintLeaves'
      ? 'clumpy'
      : 'feathered';

  if (resolvedStyle === 'sharp' || edgeNoise <= 0.02) {
    return normDist <= 1.0 - edgeSpread * 0.08;
  }

  const innerCore = Math.max(0.18, 0.78 - edgeSpread * 0.48);
  if (normDist <= innerCore) return true;

  const edgeU = (normDist - innerCore) / Math.max(0.05, 1.0 - innerCore);
  const angle = Math.atan2(vz - z, vx - x);
  let pattern = 0.5;

  if (resolvedStyle === 'bladed') {
    // Radiating grass-tuft blade fringes along the outer perimeter
    const blade1 = Math.sin(angle * 19 + vx * 0.65 - vz * 0.55);
    const blade2 = Math.cos(angle * 31 - vx * 1.15 + vz * 0.95);
    const tuft = (organicMossPatch(vx * 0.42, vz * 0.42) + 1) * 0.5;
    pattern = Math.max(0, Math.min(1, 0.52 + blade1 * 0.28 + blade2 * 0.18 + (tuft - 0.5) * 0.25));
  } else if (resolvedStyle === 'craggy') {
    // Angular stepped rock-facet edges
    const facet1 = Math.abs(Math.sin(vx * 0.52 + vz * 0.38) - Math.cos(vx * 0.35 - vz * 0.61));
    const facet2 = Math.sign(Math.sin(angle * 7 + vx * 0.25)) * 0.22;
    pattern = Math.max(0, Math.min(1, 0.35 + facet1 * 0.45 + facet2));
  } else if (resolvedStyle === 'clumpy') {
    // Rounded organic moss, soil, and pebble cluster lobes
    const lobe1 = (organicMossPatch(vx * 0.36, vz * 0.36) + 1) * 0.5;
    const lobe2 = (Math.sin(vx * 0.75) * Math.cos(vz * 0.75) + 1) * 0.5;
    pattern = lobe1 * 0.68 + lobe2 * 0.32;
  } else {
    // Soft feathered dithered edge
    const softNoise = (organicMossPatch(vx * 0.55, vz * 0.55) + 1) * 0.5;
    const fine = (Math.sin(vx * 1.9 + vz * 1.7) * 0.5 + 0.5);
    pattern = softNoise * 0.65 + fine * 0.35;
  }

  const threshold = (1.0 - edgeU) + (pattern - 0.5) * edgeNoise * 0.95;
  return threshold >= 0.42;
}

export function doesCellMatchTextureSlot(
  layerVal: number,
  packedWeather: number,
  slot: TerrainTextureSlotId
): boolean {
  switch (slot) {
    case 'grass':
      return layerVal === 0 || layerVal === 9;
    case 'sand':
      return layerVal === 1;
    case 'rocks':
      return layerVal === 2;
    case 'snow':
      return layerVal === 3;
    case 'moss': {
      if (layerVal === 4) return true;
      const w = unpackTerrainWeathering(packedWeather);
      return w.moss >= 0.15;
    }
    case 'pebbles':
      return layerVal === 5;
    case 'dirt':
      return layerVal === 6;
    case 'leaves':
      return layerVal === 7;
    case 'soil':
      return layerVal === 8;
    case 'cracks': {
      const w = unpackTerrainWeathering(packedWeather);
      return w.cracks >= 0.14;
    }
    default:
      return false;
  }
}

export function doesCellMatchTickedTextures(
  terrain: TerrainData,
  idx: number,
  tickedTextures: Partial<Record<TerrainTextureSlotId, boolean>>,
  fallbackSlot?: TerrainTextureSlotId | null
): boolean {
  const layerVal = terrain.layers[idx] ?? 6;
  const packedWeather = terrain.weathering?.[idx] ?? 0;
  const slots = Object.keys(tickedTextures) as TerrainTextureSlotId[];
  const activeSlots = slots.filter((k) => Boolean(tickedTextures[k]));
  if (activeSlots.length > 0) {
    for (let i = 0; i < activeSlots.length; i++) {
      if (doesCellMatchTextureSlot(layerVal, packedWeather, activeSlots[i])) {
        return true;
      }
    }
    return false;
  }
  if (fallbackSlot) {
    return doesCellMatchTextureSlot(layerVal, packedWeather, fallbackSlot);
  }
  return false;
}

function ensurePaintedTextureMask(terrain: TerrainData): number[] {
  const width = terrain.size + 1;
  const cellCount = width * width;
  if (terrain.paintedTextureMask && terrain.paintedTextureMask.length === cellCount) {
    return [...terrain.paintedTextureMask];
  }
  const isFreeform = Boolean(terrain.freeformWorld);
  const mask = new Array<number>(cellCount).fill(0);
  for (let i = 0; i < cellCount; i++) {
    const l = terrain.layers[i] ?? 6;
    if (isFreeform) {
      if (l !== 6 && l !== 1) mask[i] = 1;
    } else {
      if (l === 3 || l === 4 || l === 5 || l === 7 || l === 8) mask[i] = 1;
    }
  }
  return mask;
}

function getUnpaintedBaseLayer(terrain: TerrainData, idx: number): number {
  const h = terrain.heights[idx] ?? 1.15;
  if (h <= IslandTerrain.waterLevel + 0.45) return 1;
  return terrain.freeformWorld ? 6 : 0;
}

function deterministicRoadHash(a: number, b: number, c: number, d: number): number {
  const s = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719 + d * 19.137) * 43758.5453123;
  return s - Math.floor(s);
}

function hashStringSimple(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 10000;
}

function mapRoadsideKindToSpec(
  rKind: RoadsideSceneryKind,
  hPick: number,
  customId?: string
): {
  kind: ScatterItem['kind'];
  sizeMin: number;
  sizeMax: number;
  rockClass?: RockSizeClass;
  customAssetId?: string;
} | null {
  switch (rKind) {
    case 'weeds':
      return {
        kind: hPick < 0.52 ? 'fern' : 'tallGrass',
        sizeMin: 0.55,
        sizeMax: 1.05,
      };
    case 'grass':
      return { kind: 'tallGrass', sizeMin: 0.85, sizeMax: 1.48 };
    case 'flowers':
      return { kind: 'flower', sizeMin: 0.68, sizeMax: 1.18 };
    case 'rocks':
      return {
        kind: 'rock',
        sizeMin: 0.48,
        sizeMax: 1.18,
        rockClass: hPick > 0.7 ? 'boulder' : 'rock',
      };
    case 'ferns':
      return { kind: 'fern', sizeMin: 0.72, sizeMax: 1.25 };
    case 'bushes':
      return { kind: 'bush', sizeMin: 0.68, sizeMax: 1.18 };
    case 'berryBush':
      return { kind: 'berryBush', sizeMin: 0.68, sizeMax: 1.15 };
    case 'reeds':
      return { kind: 'reed', sizeMin: 0.78, sizeMax: 1.28 };
    case 'mushrooms':
      return { kind: 'mushroom', sizeMin: 0.55, sizeMax: 0.98 };
    case 'broadleaf':
      return { kind: 'broadleaf', sizeMin: 0.68, sizeMax: 1.16 };
    case 'custom':
      return customId
        ? { kind: 'custom', sizeMin: 0.7, sizeMax: 1.2, customAssetId: customId }
        : null;
  }
}

/**
 * Non-destructively rebuilds all hand-painted roads (heights, layers, cross-section shape,
 * width, depth, edge angle, ruts, center crown, and deterministic roadside scenery) from
 * `terrain.paintedRoadStrokes` and the current `terrain.dirtAndRoadConfig`.
 */
export function rebuildPaintedRoadsOnTerrain(rawTerrain: TerrainData): TerrainData {
  const terrain = ensureUpgradedTerrain(rawTerrain);
  const size = terrain.size;
  const width = size + 1;
  const cellCount = width * width;
  const worldRadius = getTerrainRadius(terrain);
  const step = (2 * worldRadius) / size;
  const roadCfg = terrain.dirtAndRoadConfig ?? createDefaultDirtAndRoadConfig();
  const strokes = (terrain.paintedRoadStrokes ?? []).filter((s) => s.points.length > 0);

  const hasValidBaseline =
    terrain.roadPreSculptHeights &&
    terrain.roadPreSculptHeights.length === cellCount &&
    terrain.roadPreSculptLayers &&
    terrain.roadPreSculptLayers.length === cellCount;

  const baseHeights = hasValidBaseline ? terrain.roadPreSculptHeights! : terrain.heights;
  const baseLayers = hasValidBaseline ? terrain.roadPreSculptLayers! : terrain.layers;

  const nextHeights = [...baseHeights];
  const nextLayers = [...baseLayers];
  const nonRoadScatter = terrain.scatter.filter((item) => !item.roadGenerated);

  if (strokes.length === 0) {
    return {
      ...terrain,
      heights: nextHeights,
      layers: nextLayers,
      scatter: nonRoadScatter,
      paintedRoadStrokes: [],
      roadPreSculptHeights: undefined,
      roadPreSculptLayers: undefined,
      revision: terrain.revision + 1,
    };
  }

  const liveHalfW = Math.max(1.2, Math.min(12.0, roadCfg.defaultRoadWidth ?? 3.0));
  const roadEdgeBounds = resolveRoadEdgeBounds(roadCfg);
  const edgeRough = Math.max(0, Math.min(1, roadCfg.edgeRoughness ?? 0.62));
  const minSafe = IslandTerrain.waterLevel + 0.45;

  // Precompute stroke bounding boxes & global AABB for O(road-area) fast rebuild
  interface StrokeEval {
    stroke: PaintedRoadStroke;
    halfW: number;
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  }
  const strokeEvals: StrokeEval[] = [];
  let globalMinX = Infinity;
  let globalMaxX = -Infinity;
  let globalMinZ = Infinity;
  let globalMaxZ = -Infinity;

  for (const st of strokes) {
    const hw = Math.max(1.0, liveHalfW * (st.widthScale ?? 1.0));
    const pad = hw * 1.18 + step * 2;
    let sMinX = Infinity;
    let sMaxX = -Infinity;
    let sMinZ = Infinity;
    let sMaxZ = -Infinity;
    for (const [px, pz] of st.points) {
      if (px - pad < sMinX) sMinX = px - pad;
      if (px + pad > sMaxX) sMaxX = px + pad;
      if (pz - pad < sMinZ) sMinZ = pz - pad;
      if (pz + pad > sMaxZ) sMaxZ = pz + pad;
    }
    strokeEvals.push({ stroke: st, halfW: hw, minX: sMinX, maxX: sMaxX, minZ: sMinZ, maxZ: sMaxZ });
    if (sMinX < globalMinX) globalMinX = sMinX;
    if (sMaxX > globalMaxX) globalMaxX = sMaxX;
    if (sMinZ < globalMinZ) globalMinZ = sMinZ;
    if (sMaxZ > globalMaxZ) globalMaxZ = sMaxZ;
  }

  const sampleMinNormDist = (wx: number, wz: number): number => {
    let bestU = Infinity;
    for (let si = 0; si < strokeEvals.length; si++) {
      const ev = strokeEvals[si];
      if (wx < ev.minX || wx > ev.maxX || wz < ev.minZ || wz > ev.maxZ) continue;
      const pts = ev.stroke.points;
      const invHw = 1 / ev.halfW;
      if (pts.length === 1) {
        const u = Math.hypot(wx - pts[0][0], wz - pts[0][1]) * invHw;
        if (u < bestU) bestU = u;
        continue;
      }
      for (let pi = 0; pi < pts.length - 1; pi++) {
        const ax = pts[pi][0];
        const az = pts[pi][1];
        const bx = pts[pi + 1][0];
        const bz = pts[pi + 1][1];
        const abx = bx - ax;
        const abz = bz - az;
        const lenSq = abx * abx + abz * abz;
        let t = 0;
        if (lenSq > 0.0001) {
          t = Math.max(0, Math.min(1, ((wx - ax) * abx + (wz - az) * abz) / lenSq));
        }
        const px = ax + abx * t;
        const pz = az + abz * t;
        const u = Math.hypot(wx - px, wz - pz) * invHw;
        if (u < bestU) bestU = u;
      }
    }
    return bestU;
  };

  const minCol = Math.max(0, Math.floor(((globalMinX + worldRadius) / (2 * worldRadius)) * size) - 1);
  const maxCol = Math.min(size, Math.ceil(((globalMaxX + worldRadius) / (2 * worldRadius)) * size) + 1);
  const minRow = Math.max(0, Math.floor(((globalMinZ + worldRadius) / (2 * worldRadius)) * size) - 1);
  const maxRow = Math.min(size, Math.ceil(((globalMaxZ + worldRadius) / (2 * worldRadius)) * size) + 1);

  const isFreeform = Boolean(terrain.freeformWorld);

  for (let row = minRow; row <= maxRow; row++) {
    const vz = -worldRadius + row * step;
    for (let col = minCol; col <= maxCol; col++) {
      const vx = -worldRadius + col * step;
      const minU = sampleMinNormDist(vx, vz);
      if (minU > 1.05) continue;

      const idx = row * width + col;
      const baseH = baseHeights[idx];
      // Don't carve roads underneath deep ocean floor
      if (baseH <= IslandTerrain.waterLevel - 0.15) continue;

      const offsetY = evaluateRoadCrossSectionOffset(Math.min(1, minU), roadCfg);
      nextHeights[idx] = Math.max(minSafe, baseH + offsetY);

      const fineNoise =
        Math.sin(vx * 3.7 + vz * 2.9) * 0.45 +
        Math.cos(vx * 7.3 - vz * 6.1) * 0.35 +
        Math.sin(vx * 13.1 + vz * 11.7) * 0.2;
      const jitteredU = minU + fineNoise * 0.08 * edgeRough;

      if (isFreeform) {
        // On freeform worlds, unpainted ground is layer 6; painting layer 8 across the full road track makes roads vividly textured & colored
        if (jitteredU <= roadEdgeBounds.trackEdge * 1.04) {
          nextLayers[idx] = 8;
        }
      } else {
        if (minU <= roadEdgeBounds.trackEdge * 0.72) {
          nextLayers[idx] = 8;
        } else if (jitteredU <= roadEdgeBounds.trackEdge * 1.04) {
          nextLayers[idx] = 6;
        }
      }
    }
  }

  // Keep the carved road track clear of non-road small ground clutter
  const clearableKinds = new Set<ScatterItem['kind']>([
    'rock',
    'flower',
    'tallGrass',
    'fern',
    'bush',
    'berryBush',
    'broadleaf',
    'mushroom',
  ]);
  const keptNonRoadScatter = nonRoadScatter.filter((item) => {
    if (!clearableKinds.has(item.kind)) return true;
    return sampleMinNormDist(item.x, item.z) > roadEdgeBounds.trackEdge * 0.86;
  });

  // Deterministic live roadside scenery generation along every stroke's left & right verges
  const activeRoadside = resolveRoadsideScenery(roadCfg).filter(
    (slot) => slot.enabled && slot.density > 0.02
  );
  const generatedRoadside: ScatterItem[] = [];
  if (activeRoadside.length > 0 && keptNonRoadScatter.length < 4100) {
    const tempTerrainForSample: TerrainData = {
      ...terrain,
      heights: nextHeights,
      layers: nextLayers,
    };
    const walkStep = 1.35;

    for (let si = 0; si < strokeEvals.length; si++) {
      const ev = strokeEvals[si];
      const pts = ev.stroke.points;
      const hw = ev.halfW;
      const strokeHash = hashStringSimple(ev.stroke.id) + si * 31;
      const minBand = hw * Math.max(0.84, roadEdgeBounds.outerEdge + 0.04);
      const maxBand = hw * (roadEdgeBounds.outerEdge + 0.62) + 1.25;

      // Build uniform arc-length stations along the stroke polyline
      const stations: Array<{ x: number; z: number; tx: number; tz: number }> = [];
      if (pts.length === 1) {
        for (let k = 0; k < 6; k++) {
          const ang = (k / 6) * Math.PI * 2;
          stations.push({ x: pts[0][0], z: pts[0][1], tx: Math.cos(ang), tz: Math.sin(ang) });
        }
      } else {
        let carry = 0;
        for (let pi = 0; pi < pts.length - 1; pi++) {
          const ax = pts[pi][0];
          const az = pts[pi][1];
          const bx = pts[pi + 1][0];
          const bz = pts[pi + 1][1];
          const segDx = bx - ax;
          const segDz = bz - az;
          const segLen = Math.hypot(segDx, segDz);
          if (segLen < 0.05) continue;
          const tx = segDx / segLen;
          const tz = segDz / segLen;
          let d = carry;
          while (d <= segLen) {
            stations.push({
              x: ax + tx * d,
              z: az + tz * d,
              tx,
              tz,
            });
            d += walkStep;
          }
          carry = d - segLen;
        }
      }

      for (let stIdx = 0; stIdx < stations.length; stIdx++) {
        const stPt = stations[stIdx];
        const nx = -stPt.tz;
        const nz = stPt.tx;

        for (let slotIdx = 0; slotIdx < activeRoadside.length; slotIdx++) {
          const slot = activeRoadside[slotIdx];
          const slotHash = hashStringSimple(slot.id) + slotIdx * 97;
          const attemptsPerSide = Math.max(1, Math.min(3, Math.ceil(slot.density * 1.45)));
          const minSep = Math.max(0.55, 2.2 - Math.min(1.55, slot.density * 1.05));

          for (const side of [-1, 1]) {
            for (let att = 0; att < attemptsPerSide; att++) {
              if (keptNonRoadScatter.length + generatedRoadside.length >= 4200) break;
              const hChance = deterministicRoadHash(strokeHash, stIdx, slotHash, side * 13 + att * 7 + 1);
              const spawnProb = Math.min(0.94, (slot.density / attemptsPerSide) * 0.86);
              if (hChance > spawnProb) continue;

              const hPick = deterministicRoadHash(strokeHash, stIdx, slotHash, side * 13 + att * 7 + 2);
              const spec = mapRoadsideKindToSpec(slot.kind, hPick, slot.customAssetId);
              if (!spec) continue;

              const hBand = deterministicRoadHash(strokeHash, stIdx, slotHash, side * 13 + att * 7 + 3);
              const hAlong = deterministicRoadHash(strokeHash, stIdx, slotHash, side * 13 + att * 7 + 4);
              const hSize = deterministicRoadHash(strokeHash, stIdx, slotHash, side * 13 + att * 7 + 5);
              const hRot = deterministicRoadHash(strokeHash, stIdx, slotHash, side * 13 + att * 7 + 6);

              const bandDist = minBand + hBand * Math.max(0.45, maxBand - minBand);
              const alongJitter = (hAlong - 0.5) * walkStep * 0.9;
              const sx = stPt.x + nx * side * bandDist + stPt.tx * alongJitter;
              const sz = stPt.z + nz * side * bandDist + stPt.tz * alongJitter;

              if (
                isFreeform
                  ? Math.abs(sx) > worldRadius * 0.96 || Math.abs(sz) > worldRadius * 0.96
                  : Math.hypot(sx, sz) > worldRadius * 0.94
              ) {
                continue;
              }

              // Never spawn roadside objects inside ANY painted road bed
              if (sampleMinNormDist(sx, sz) <= Math.max(0.8, roadEdgeBounds.trackEdge * 1.06)) {
                continue;
              }

              const sh = sampleTerrainHeight(tempTerrainForSample, sx, sz);
              if (sh <= IslandTerrain.waterLevel + 0.25) continue;

              let tooClose = false;
              for (let k = generatedRoadside.length - 1; k >= 0; k--) {
                const ex = generatedRoadside[k];
                if (ex.kind !== spec.kind) continue;
                if (Math.hypot(ex.x - sx, ex.z - sz) < minSep) {
                  tooClose = true;
                  break;
                }
              }
              if (tooClose) continue;

              generatedRoadside.push({
                id: `road-${ev.stroke.id}-${slot.id}-${stIdx}-${side > 0 ? 'r' : 'l'}-${att}`,
                kind: spec.kind,
                customAssetId: spec.customAssetId,
                rockClass: spec.rockClass,
                roadGenerated: true,
                roadSlotId: slot.id,
                x: sx,
                z: sz,
                size: spec.sizeMin + hSize * (spec.sizeMax - spec.sizeMin),
                rotation: hRot * Math.PI * 2,
              });
            }
          }
        }
      }
    }
  }

  return {
    ...terrain,
    heights: nextHeights,
    layers: nextLayers,
    scatter: [...keptNonRoadScatter, ...generatedRoadside],
    paintedRoadStrokes: strokes,
    roadPreSculptHeights: hasValidBaseline ? terrain.roadPreSculptHeights : [...baseHeights],
    roadPreSculptLayers: hasValidBaseline ? terrain.roadPreSculptLayers : [...baseLayers],
    revision: terrain.revision + 1,
  };
}

/**
 * Erases all hand-painted roads and cleanly restores the underlying ground heights, layers, and non-road scatter.
 */
export function clearAllPaintedRoads(rawTerrain: TerrainData): TerrainData {
  const terrain = ensureUpgradedTerrain(rawTerrain);
  if (!terrain.paintedRoadStrokes?.length && !terrain.roadPreSculptHeights) {
    return terrain;
  }
  return rebuildPaintedRoadsOnTerrain({
    ...terrain,
    paintedRoadStrokes: [],
  });
}

function syncRoadBaselineAfterNonRoadEdit(
  prevTerrain: TerrainData,
  nextTerrain: TerrainData
): TerrainData {
  const preH = prevTerrain.roadPreSculptHeights;
  const preL = prevTerrain.roadPreSculptLayers;
  if (
    !preH ||
    !preL ||
    preH.length !== nextTerrain.heights.length ||
    preL.length !== nextTerrain.layers.length
  ) {
    return nextTerrain;
  }
  let changed = false;
  const nextPreH = [...preH];
  const nextPreL = [...preL];
  for (let i = 0; i < nextPreH.length; i++) {
    const dh = nextTerrain.heights[i] - prevTerrain.heights[i];
    if (Math.abs(dh) > 0.00001) {
      nextPreH[i] += dh;
      changed = true;
    }
    if (nextTerrain.layers[i] !== prevTerrain.layers[i]) {
      nextPreL[i] = nextTerrain.layers[i];
      changed = true;
    }
  }
  if (!changed) return nextTerrain;
  return {
    ...nextTerrain,
    roadPreSculptHeights: nextPreH,
    roadPreSculptLayers: nextPreL,
  };
}

export function applyTerrainBrush(
  rawTerrain: TerrainData,
  brush: TerrainBrush,
  x: number,
  z: number,
  radius: number,
  customAssetId?: string,
  options?: TerrainBrushOptions
): TerrainData {
  const terrain = ensureUpgradedTerrain(rawTerrain);
  if (
    brush === 'proceduralRidge' ||
    brush === 'proceduralMesa' ||
    brush === 'proceduralCrag' ||
    brush === 'sculptCracks' ||
    brush === 'hydraulicErosion'
  ) {
    return applyProceduralTerrainStamp(terrain, brush, x, z, radius, options);
  }
  const size = terrain.size;
  const width = size + 1;
  const worldRadius =
    options?.worldRadius && options.worldRadius > 0
      ? options.worldRadius
      : getTerrainRadius(terrain);
  const step = (2 * worldRadius) / size;
  const strength = Math.max(0.1, Math.min(1.5, options?.strength ?? 0.65));
  const falloffMode: TerrainBrushFalloff = options?.falloff ?? 'smooth';

  const isShape =
    brush === 'raiseGround' ||
    brush === 'lowerGround' ||
    brush === 'smoothGround' ||
    brush === 'flattenGround' ||
    brush === 'plateauCliff';

  // Live non-destructive Paint Road brush: records smooth continuous polylines & rebuilds live
  if (brush === 'paintRoad') {
    const cellCount = width * width;
    const roadCfg = terrain.dirtAndRoadConfig ?? createDefaultDirtAndRoadConfig();
    const liveHalfW = Math.max(1.2, Math.min(12.0, roadCfg.defaultRoadWidth ?? 3.0));
    const existingStrokes = (terrain.paintedRoadStrokes ?? []).map((st) => ({
      ...st,
      points: st.points.map((p) => [p[0], p[1]] as [number, number]),
    }));

    const preH =
      terrain.roadPreSculptHeights && terrain.roadPreSculptHeights.length === cellCount
        ? terrain.roadPreSculptHeights
        : [...terrain.heights];
    const preL =
      terrain.roadPreSculptLayers && terrain.roadPreSculptLayers.length === cellCount
        ? terrain.roadPreSculptLayers
        : [...terrain.layers];

    const strokeId = options?.roadStrokeId;
    const widthScale = strokeId ? 1.0 : Math.max(0.45, radius / liveHalfW);
    const existingIdx = strokeId ? existingStrokes.findIndex((s) => s.id === strokeId) : -1;

    if (existingIdx >= 0) {
      const target = existingStrokes[existingIdx];
      const lastPt = target.points[target.points.length - 1];
      if (!lastPt || Math.hypot(x - lastPt[0], z - lastPt[1]) >= 0.72) {
        target.points.push([x, z]);
      }
    } else {
      existingStrokes.push({
        id: strokeId ?? uid(),
        points: [[x, z]],
        widthScale,
      });
    }

    return rebuildPaintedRoadsOnTerrain({
      ...terrain,
      paintedRoadStrokes: existingStrokes,
      roadPreSculptHeights: preH,
      roadPreSculptLayers: preL,
    });
  }

  // Non-destructive Erase Road brush: clips painted road strokes in brush radius & restores underlying terrain
  if (brush === 'eraseRoad') {
    const strokes = terrain.paintedRoadStrokes ?? [];
    if (strokes.length === 0) return terrain;
    const eraseR = Math.max(1.5, radius);
    const nextStrokes: PaintedRoadStroke[] = [];
    let erasedAny = false;

    for (const st of strokes) {
      let currentRun: [number, number][] = [];
      for (let i = 0; i < st.points.length; i++) {
        const pt = st.points[i];
        const hitPt = Math.hypot(pt[0] - x, pt[1] - z) <= eraseR;
        if (hitPt) {
          erasedAny = true;
          if (currentRun.length > 0) {
            nextStrokes.push({
              id: `${st.id}-${nextStrokes.length}`,
              points: currentRun,
              widthScale: st.widthScale,
            });
            currentRun = [];
          }
        } else {
          // Also check if segment from previous kept point crosses eraser circle
          if (currentRun.length > 0) {
            const prev = currentRun[currentRun.length - 1];
            const mx = (prev[0] + pt[0]) * 0.5;
            const mz = (prev[1] + pt[1]) * 0.5;
            if (Math.hypot(mx - x, mz - z) <= eraseR) {
              erasedAny = true;
              nextStrokes.push({
                id: `${st.id}-${nextStrokes.length}`,
                points: currentRun,
                widthScale: st.widthScale,
              });
              currentRun = [pt];
              continue;
            }
          }
          currentRun.push(pt);
        }
      }
      if (currentRun.length > 0) {
        nextStrokes.push({
          id: currentRun.length === st.points.length ? st.id : `${st.id}-${nextStrokes.length}`,
          points: currentRun,
          widthScale: st.widthScale,
        });
      }
    }

    if (!erasedAny) return terrain;
    return rebuildPaintedRoadsOnTerrain({
      ...terrain,
      paintedRoadStrokes: nextStrokes,
    });
  }

  // Live non-destructive Paint River / Stream / Lake / Pond / Swamp brushes
  if (brush === 'carveRiver' || brush === 'paintWaterLake') {
    const cellCount = width * width;
    const waterCfg = terrain.waterMakerConfig ?? createDefaultWaterMakerConfig();
    const liveHalfW = Math.max(1.4, Math.min(18.0, waterCfg.defaultWidth ?? 5.5));
    const mode: 'channel' | 'basin' = brush === 'paintWaterLake' ? 'basin' : 'channel';
    const existingStrokes: PaintedWaterStroke[] = (terrain.paintedWaterStrokes ?? []).map((st) => ({
      ...st,
      points: st.points.map((p) => [p[0], p[1]] as [number, number]),
    }));

    const preH =
      terrain.waterPreSculptHeights && terrain.waterPreSculptHeights.length === cellCount
        ? terrain.waterPreSculptHeights
        : [...terrain.heights];
    const preL =
      terrain.waterPreSculptLayers && terrain.waterPreSculptLayers.length === cellCount
        ? terrain.waterPreSculptLayers
        : [...terrain.layers];

    const strokeId = options?.waterStrokeId;
    const widthScale = strokeId ? 1.0 : Math.max(0.5, Math.min(2.2, radius / liveHalfW));
    const existingIdx = strokeId ? existingStrokes.findIndex((s) => s.id === strokeId) : -1;

    if (existingIdx >= 0) {
      const target = existingStrokes[existingIdx];
      const lastPt = target.points[target.points.length - 1];
      if (!lastPt || Math.hypot(x - lastPt[0], z - lastPt[1]) >= 0.85) {
        target.points.push([x, z]);
      }
      if (!target.config) {
        target.config = {
          ...waterCfg,
          ecosystemProps: resolveWaterEcosystemProps(waterCfg).map((p) => ({ ...p })),
        };
      }
    } else {
      existingStrokes.push({
        id: strokeId ?? uid(),
        mode,
        points: [[x, z]],
        widthScale,
        config: {
          ...waterCfg,
          ecosystemProps: resolveWaterEcosystemProps(waterCfg).map((p) => ({ ...p })),
        },
      });
    }

    return rebuildPaintedWaterOnTerrain({
      ...terrain,
      waterMakerConfig: waterCfg,
      paintedWaterStrokes: existingStrokes,
      waterPreSculptHeights: preH,
      waterPreSculptLayers: preL,
    });
  }

  // Non-destructive Erase Water brush: clips painted water strokes & restores underlying ground
  if (brush === 'eraseWater') {
    const strokes = terrain.paintedWaterStrokes ?? [];
    if (strokes.length === 0) return terrain;
    const eraseR = Math.max(2.0, radius);
    const nextStrokes: PaintedWaterStroke[] = [];
    let erasedAny = false;

    for (const st of strokes) {
      let currentRun: [number, number][] = [];
      for (let i = 0; i < st.points.length; i++) {
        const pt = st.points[i];
        const hitPt = Math.hypot(pt[0] - x, pt[1] - z) <= eraseR;
        if (hitPt) {
          erasedAny = true;
          if (currentRun.length > 0) {
            nextStrokes.push({
              id: `${st.id}-${nextStrokes.length}`,
              mode: st.mode,
              points: currentRun,
              widthScale: st.widthScale,
              highlighted: st.highlighted,
              config: st.config,
            });
            currentRun = [];
          }
        } else {
          if (currentRun.length > 0) {
            const prev = currentRun[currentRun.length - 1];
            const mx = (prev[0] + pt[0]) * 0.5;
            const mz = (prev[1] + pt[1]) * 0.5;
            if (Math.hypot(mx - x, mz - z) <= eraseR) {
              erasedAny = true;
              nextStrokes.push({
                id: `${st.id}-${nextStrokes.length}`,
                mode: st.mode,
                points: currentRun,
                widthScale: st.widthScale,
                highlighted: st.highlighted,
                config: st.config,
              });
              currentRun = [pt];
              continue;
            }
          }
          currentRun.push(pt);
        }
      }
      if (currentRun.length > 0) {
        nextStrokes.push({
          id: currentRun.length === st.points.length ? st.id : `${st.id}-${nextStrokes.length}`,
          mode: st.mode,
          points: currentRun,
          widthScale: st.widthScale,
          highlighted: st.highlighted,
          config: st.config,
        });
      }
    }

    if (!erasedAny) return terrain;
    return rebuildPaintedWaterOnTerrain({
      ...terrain,
      paintedWaterStrokes: nextStrokes,
    });
  }

  const paintLayerMap: Partial<Record<TerrainBrush, number>> = {
    paintGrass: 0,
    paintSand: 1,
    paintRock: 2,
    paintSnow: 3,
    paintMoss: 4,
    paintCobble: 5,
    paintDirt: 6,
    paintLeaves: 7,
    paintClumpyDirt: 8,
    paintTallGrass: 9,
  };

  // Restrict grid iteration strictly to the brush bounding box for instant O(r^2) sculpting
  const minCol = Math.max(0, Math.floor(((x - radius + worldRadius) / (2 * worldRadius)) * size) - 1);
  const maxCol = Math.min(size, Math.ceil(((x + radius + worldRadius) / (2 * worldRadius)) * size) + 1);
  const minRow = Math.max(0, Math.floor(((z - radius + worldRadius) / (2 * worldRadius)) * size) - 1);
  const maxRow = Math.min(size, Math.ceil(((z + radius + worldRadius) / (2 * worldRadius)) * size) + 1);

  if (brush === 'terrain') {
    const updatedHeights = [...terrain.heights];
    const updatedLayers = [...terrain.layers];
    for (let row = minRow; row <= maxRow; row++) {
      for (let col = minCol; col <= maxCol; col++) {
        const vx = -worldRadius + col * step;
        const vz = -worldRadius + row * step;
        const d = Math.hypot(vx - x, vz - z);
        if (d > radius) continue;
        const idx = row * width + col;
        const targetY = IslandTerrain.baseTop;
        if (updatedHeights[idx] < targetY) {
          const edgeT = Math.max(0, Math.min(1, 1 - d / Math.max(0.001, radius)));
          updatedHeights[idx] =
            edgeT > 0.38 ? targetY : Math.max(updatedHeights[idx], 0.35 + edgeT * 0.9);
        }
        if (updatedHeights[idx] < 0.7 && d > radius * 0.72) {
          updatedLayers[idx] = 1;
        } else if (updatedLayers[idx] === 1 && updatedHeights[idx] >= 0.65) {
          updatedLayers[idx] = 6;
        }
      }
    }
    return {
      ...terrain,
      freeformWorld: true,
      heights: updatedHeights,
      layers: updatedLayers,
      revision: terrain.revision + 1,
    };
  }

  if (brush === 'paintGrassErase') {
    const cellCount = width * width;
    const updatedLayers = [...terrain.layers];
    const updatedPaintedMask =
      terrain.paintedTextureMask && terrain.paintedTextureMask.length === cellCount
        ? [...terrain.paintedTextureMask]
        : null;
    const updatedGrassPreset =
      terrain.grassPresetGrid && terrain.grassPresetGrid.length === cellCount
        ? [...terrain.grassPresetGrid]
        : null;
    const updatedGrassUnderlayer =
      terrain.grassUnderlayerGrid && terrain.grassUnderlayerGrid.length === cellCount
        ? [...terrain.grassUnderlayerGrid]
        : null;
    const updatedSelectedGrass =
      terrain.selectedGrassMask && terrain.selectedGrassMask.length === cellCount
        ? [...terrain.selectedGrassMask]
        : null;
    for (let row = minRow; row <= maxRow; row++) {
      for (let col = minCol; col <= maxCol; col++) {
        const vx = -worldRadius + col * step;
        const vz = -worldRadius + row * step;
        const d = Math.hypot(vx - x, vz - z);
        if (d > radius) continue;
        const idx = row * width + col;
        if (updatedLayers[idx] === 0 || updatedLayers[idx] === 4 || updatedLayers[idx] === 9) {
          updatedLayers[idx] = 6; // bare earth under cleared grass
          if (updatedPaintedMask) updatedPaintedMask[idx] = 0;
          if (updatedGrassPreset) updatedGrassPreset[idx] = 0;
          if (updatedGrassUnderlayer) updatedGrassUnderlayer[idx] = 1.0;
          if (updatedSelectedGrass) updatedSelectedGrass[idx] = 0;
        }
      }
    }
    const nextScatter = terrain.scatter.filter(
      (s) => s.kind !== 'tallGrass' || Math.hypot(s.x - x, s.z - z) > radius
    );
    return {
      ...terrain,
      layers: updatedLayers,
      ...(updatedPaintedMask ? { paintedTextureMask: updatedPaintedMask } : {}),
      ...(updatedGrassPreset ? { grassPresetGrid: updatedGrassPreset } : {}),
      ...(updatedGrassUnderlayer ? { grassUnderlayerGrid: updatedGrassUnderlayer } : {}),
      ...(updatedSelectedGrass ? { selectedGrassMask: updatedSelectedGrass } : {}),
      scatter: nextScatter,
      revision: terrain.revision + 1,
    };
  }

  if (brush === 'eraseTexture') {
    const cellCount = width * width;
    const updatedLayers = [...terrain.layers];
    const updatedPaintedMask = ensurePaintedTextureMask(terrain);
    const updatedWeather =
      terrain.weathering && terrain.weathering.length === cellCount
        ? [...terrain.weathering]
        : null;
    const updatedSelectMask =
      terrain.selectedTextureMask && terrain.selectedTextureMask.length === cellCount
        ? [...terrain.selectedTextureMask]
        : null;
    const updatedBaselineLayers =
      terrain.selectedTextureBaselineLayers &&
      terrain.selectedTextureBaselineLayers.length === cellCount
        ? [...terrain.selectedTextureBaselineLayers]
        : null;
    const updatedBaselineWeather =
      terrain.selectedTextureBaselineWeathering &&
      terrain.selectedTextureBaselineWeathering.length === cellCount
        ? [...terrain.selectedTextureBaselineWeathering]
        : null;
    const updatedBaselineMask =
      terrain.selectedTextureBaselineMask &&
      terrain.selectedTextureBaselineMask.length === cellCount
        ? [...terrain.selectedTextureBaselineMask]
        : null;
    const updatedBaselinePainted =
      terrain.selectedTextureBaselinePaintedMask &&
      terrain.selectedTextureBaselinePaintedMask.length === cellCount
        ? [...terrain.selectedTextureBaselinePaintedMask]
        : null;

    for (let row = minRow; row <= maxRow; row++) {
      for (let col = minCol; col <= maxCol; col++) {
        const vx = -worldRadius + col * step;
        const vz = -worldRadius + row * step;
        const distance = Math.hypot(vx - x, vz - z);
        if (distance > radius) continue;
        const idx = row * width + col;
        const baseLayer = getUnpaintedBaseLayer(terrain, idx);
        updatedLayers[idx] = baseLayer;
        updatedPaintedMask[idx] = 0;
        if (updatedWeather) updatedWeather[idx] = 0;
        if (updatedSelectMask) updatedSelectMask[idx] = 0;
        if (updatedBaselineLayers) updatedBaselineLayers[idx] = baseLayer;
        if (updatedBaselineWeather) updatedBaselineWeather[idx] = 0;
        if (updatedBaselineMask) updatedBaselineMask[idx] = 0;
        if (updatedBaselinePainted) updatedBaselinePainted[idx] = 0;
      }
    }

    return {
      ...terrain,
      layers: updatedLayers,
      paintedTextureMask: updatedPaintedMask,
      ...(updatedWeather ? { weathering: updatedWeather } : {}),
      ...(updatedSelectMask ? { selectedTextureMask: updatedSelectMask } : {}),
      ...(updatedBaselineLayers ? { selectedTextureBaselineLayers: updatedBaselineLayers } : {}),
      ...(updatedBaselineWeather
        ? { selectedTextureBaselineWeathering: updatedBaselineWeather }
        : {}),
      ...(updatedBaselineMask ? { selectedTextureBaselineMask: updatedBaselineMask } : {}),
      ...(updatedBaselinePainted
        ? { selectedTextureBaselinePaintedMask: updatedBaselinePainted }
        : {}),
      revision: terrain.revision + 1,
    };
  }

  const isCavePaintBrush =
    brush === 'cavePaintMoss' ||
    brush === 'cavePaintPuddles' ||
    brush === 'cavePaintGrass' ||
    brush === 'cavePaintStalactites' ||
    brush === 'cavePaintCrystals' ||
    brush === 'cavePlaceDrips' ||
    brush === 'cavePlaceBats' ||
    brush === 'cavePlaceTorch';

  if (brush === 'carveCave' || isCavePaintBrush) {
    const caves: CaveGrotto[] = [...(terrain.caves ?? [])].map((c, idx) =>
      normalizeCaveGrotto(c, idx)
    );
    const updatedHeights = [...terrain.heights];
    const updatedLayers = [...terrain.layers];
    const nodeRadius = Math.max(2.6, Math.min(11.0, radius * 0.82));
    const nodeHeight = Math.max(3.4, Math.min(7.2, 3.8 + radius * 0.25));

    // Find closest existing cave (either by center or by any existing tunnelNode)
    let targetCaveIdx = -1;
    let minCaveDist = Infinity;
    for (let ci = 0; ci < caves.length; ci++) {
      const c = caves[ci];
      let d = Math.hypot(c.x - x, c.z - z);
      for (const nd of c.tunnelNodes ?? []) {
        const ndDist = Math.hypot(nd.x - x, nd.z - z);
        if (ndDist < d) d = ndDist;
      }
      if (d < minCaveDist) {
        minCaveDist = d;
        targetCaveIdx = ci;
      }
    }

    if (isCavePaintBrush) {
      if (targetCaveIdx < 0 || minCaveDist > Math.max(18, radius * 2.5)) {
        return terrain;
      }
      const targetCave = { ...caves[targetCaveIdx] };
      const existingNodes: CaveTunnelNode[] =
        targetCave.tunnelNodes && targetCave.tunnelNodes.length > 0
          ? targetCave.tunnelNodes.map((n) => ({ ...n }))
          : [
              {
                id: uid(),
                x: targetCave.x,
                z: targetCave.z,
                radius: 4.5 * (targetCave.scale || 1),
                height: 4.4,
                moss: targetCave.mossDensity ?? 0.7,
                puddle: targetCave.puddleDensity ?? 0.6,
                grass: targetCave.grassDensity ?? 0.3,
                stalactites: targetCave.stalactiteDensity ?? 0.65,
                stalagmites: targetCave.stalagmiteDensity ?? 0.55,
                crystals: targetCave.crystalDensity ?? 0.35,
                hasDrips: Boolean(targetCave.hasCeilingDrips),
                hasBats: Boolean(targetCave.hasHangingBats),
                hasTorch: true,
              },
            ];

      let closestNodeIdx = 0;
      let closestNodeDist = Infinity;
      for (let ni = 0; ni < existingNodes.length; ni++) {
        const nd = existingNodes[ni];
        const d = Math.hypot(nd.x - x, nd.z - z);
        if (d < closestNodeDist) {
          closestNodeDist = d;
          closestNodeIdx = ni;
        }
      }

      // If painting slightly away from existing node centers inside the cave, create a sub-node or update nearby nodes
      for (let ni = 0; ni < existingNodes.length; ni++) {
        const nd = existingNodes[ni];
        const d = Math.hypot(nd.x - x, nd.z - z);
        if (d <= Math.max(radius * 1.35, nd.radius * 1.15) || ni === closestNodeIdx) {
          const boost = 0.25 * strength;
          if (brush === 'cavePaintMoss') {
            nd.moss = Math.min(1.5, (nd.moss ?? 0.4) + boost);
            targetCave.mossDensity = Math.min(1.5, (targetCave.mossDensity ?? 0.5) + boost * 0.4);
          } else if (brush === 'cavePaintPuddles') {
            nd.puddle = Math.min(1.5, (nd.puddle ?? 0.4) + boost);
            targetCave.puddleDensity = Math.min(1.5, (targetCave.puddleDensity ?? 0.5) + boost * 0.4);
            targetCave.hasSpring = true;
          } else if (brush === 'cavePaintGrass') {
            nd.grass = Math.min(1.5, (nd.grass ?? 0.25) + boost);
            targetCave.grassDensity = Math.min(1.5, (targetCave.grassDensity ?? 0.3) + boost * 0.4);
          } else if (brush === 'cavePaintStalactites') {
            nd.stalactites = Math.min(1.5, (nd.stalactites ?? 0.5) + boost);
            nd.stalagmites = Math.min(1.5, (nd.stalagmites ?? 0.45) + boost);
            targetCave.stalactiteDensity = Math.min(1.5, (targetCave.stalactiteDensity ?? 0.65) + boost * 0.35);
            targetCave.stalagmiteDensity = Math.min(1.5, (targetCave.stalagmiteDensity ?? 0.55) + boost * 0.35);
          } else if (brush === 'cavePaintCrystals') {
            nd.crystals = Math.min(1.5, (nd.crystals ?? 0.35) + boost);
            targetCave.crystalDensity = Math.min(1.5, (targetCave.crystalDensity ?? 0.35) + boost * 0.4);
          } else if (brush === 'cavePlaceDrips') {
            nd.hasDrips = true;
            nd.puddle = Math.max(0.75, nd.puddle ?? 0.6);
            targetCave.hasCeilingDrips = true;
            targetCave.dripRate = Math.min(2.0, (targetCave.dripRate ?? 1.0) + 0.15);
          } else if (brush === 'cavePlaceBats') {
            nd.hasBats = true;
            targetCave.hasHangingBats = true;
            targetCave.batCount = Math.min(24, (targetCave.batCount ?? 6) + 2);
          } else if (brush === 'cavePlaceTorch') {
            nd.hasTorch = true;
            targetCave.torchCount = Math.min(16, (targetCave.torchCount ?? 4) + 1);
          }
        }
      }

      targetCave.surfacePreset = 'custom';
      targetCave.tunnelNodes = existingNodes;
      caves[targetCaveIdx] = targetCave;
      return {
        ...terrain,
        caves,
        revision: terrain.revision + 1,
      };
    }

    // brush === 'carveCave': Carve tunnel/chamber inside mountain without flattening exterior mountain roof!
    for (let row = minRow; row <= maxRow; row++) {
      for (let col = minCol; col <= maxCol; col++) {
        const vx = -worldRadius + col * step;
        const vz = -worldRadius + row * step;
        const d = Math.hypot(vx - x, vz - z);
        if (d > radius) continue;
        const idx = row * width + col;
        // Keep high mountain roof intact above carved chambers; only grade low foothills near portal mouth
        if (terrain.heights[idx] < 3.4) {
          const soft = quinticSmooth(1 - d / radius);
          if (d < radius * 0.58) {
            updatedHeights[idx] = Math.max(
              IslandTerrain.waterLevel + 0.45,
              terrain.heights[idx] - soft * 0.35 * strength
            );
            updatedLayers[idx] = 2; // rock floor
          } else {
            updatedLayers[idx] = 4; // mossy cave entrance
          }
        }
      }
    }

    // Connect to existing cave if within 26m of any node, otherwise start a new CaveGrotto
    if (targetCaveIdx >= 0 && minCaveDist <= Math.max(26.0, nodeRadius * 3.8)) {
      const targetCave = { ...caves[targetCaveIdx] };
      const baseFloorY =
        targetCave.floorElevation ??
        targetCave.tunnelNodes?.[0]?.floorY ??
        Math.max(
          IslandTerrain.waterLevel + 0.55,
          Math.min(sampleTerrainHeight(terrain, targetCave.x, targetCave.z), 2.5)
        );
      targetCave.floorElevation = baseFloorY;

      const nodes: CaveTunnelNode[] =
        targetCave.tunnelNodes && targetCave.tunnelNodes.length > 0
          ? targetCave.tunnelNodes.map((n) => ({ ...n, floorY: n.floorY ?? baseFloorY }))
          : [
              {
                id: uid(),
                x: targetCave.x,
                z: targetCave.z,
                floorY: baseFloorY,
                radius: Math.max(3.6, 4.2 * (targetCave.scale || 1)),
                height: 4.5,
                moss: targetCave.mossDensity ?? 0.72,
                puddle: targetCave.puddleDensity ?? 0.6,
                grass: targetCave.grassDensity ?? 0.3,
                stalactites: targetCave.stalactiteDensity ?? 0.65,
                stalagmites: targetCave.stalagmiteDensity ?? 0.55,
                crystals: targetCave.crystalDensity ?? 0.35,
                hasDrips: Boolean(targetCave.hasCeilingDrips),
                hasBats: Boolean(targetCave.hasHangingBats),
                hasTorch: true,
              },
            ];

      // Find nearest existing node to interpolate a smooth continuous tunnel toward (x, z)
      let nearestIdx = nodes.length - 1;
      let nearestDist = Infinity;
      for (let ni = 0; ni < nodes.length; ni++) {
        const nd = nodes[ni];
        const d = Math.hypot(nd.x - x, nd.z - z);
        if (d < nearestDist) {
          nearestDist = d;
          nearestIdx = ni;
        }
      }

      const mergeThreshold = Math.max(1.35, nodeRadius * 0.36);
      if (nearestDist < mergeThreshold) {
        const nd = nodes[nearestIdx];
        nd.radius = Math.min(13.5, Math.max(nd.radius, nodeRadius) + 0.14 * strength);
        nd.height = Math.min(8.5, Math.max(nd.height, nodeHeight));
      } else if (nodes.length < 160) {
        // Interpolate along the stroke from the anchor node (preferring the last carved node if reasonably close so tunnels chain in stroke order)
        const lastNode = nodes[nodes.length - 1];
        const distFromLast = Math.hypot(lastNode.x - x, lastNode.z - z);
        const anchorNode = distFromLast <= Math.max(22, nodeRadius * 3.5) ? lastNode : nodes[nearestIdx];
        const segDist = Math.hypot(x - anchorNode.x, z - anchorNode.z);
        const stepLen = Math.max(1.6, nodeRadius * 0.52);
        const steps = Math.min(8, Math.max(1, Math.ceil(segDist / stepLen)));

        for (let s = 1; s <= steps; s++) {
          if (nodes.length >= 160) break;
          const t = s / steps;
          const nx = anchorNode.x + (x - anchorNode.x) * t;
          const nz = anchorNode.z + (z - anchorNode.z) * t;
          nodes.push({
            id: uid(),
            x: nx,
            z: nz,
            floorY: baseFloorY,
            radius: nodeRadius,
            height: nodeHeight,
            moss: targetCave.mossDensity ?? 0.72,
            puddle: targetCave.puddleDensity ?? 0.6,
            grass: targetCave.grassDensity ?? 0.3,
            stalactites: targetCave.stalactiteDensity ?? 0.65,
            stalagmites: targetCave.stalagmiteDensity ?? 0.55,
            crystals: targetCave.crystalDensity ?? 0.35,
            hasDrips: Boolean(targetCave.hasCeilingDrips),
            hasBats: nodes.length % 2 === 0 && Boolean(targetCave.hasHangingBats),
            hasTorch: nodes.length % 2 === 1,
          });
        }
      }
      targetCave.tunnelNodes = nodes;
      caves[targetCaveIdx] = targetCave;
    } else if (caves.length < 24) {
      const initialFloorY =
        options?.flattenHeight !== undefined && options?.flattenHeight !== null
          ? Math.max(IslandTerrain.waterLevel + 0.55, Math.min(options.flattenHeight, 12.0))
          : Math.max(
              IslandTerrain.waterLevel + 0.55,
              Math.min(sampleTerrainHeight(terrain, x, z), 2.4)
            );
      const firstNode: CaveTunnelNode = {
        id: uid(),
        x,
        z,
        floorY: initialFloorY,
        radius: nodeRadius,
        height: nodeHeight,
        moss: 0.75,
        puddle: 0.6,
        grass: 0.3,
        stalactites: 0.7,
        stalagmites: 0.55,
        crystals: 0.4,
        hasDrips: true,
        hasBats: true,
        hasTorch: true,
      };
      caves.push(
        normalizeCaveGrotto(
          {
            id: uid(),
            x,
            z,
            floorElevation: initialFloorY,
            rotation: Math.atan2(-x, -z),
            scale: Math.max(0.95, Math.min(1.8, radius / 4)),
            tunnelNodes: [firstNode],
          },
          caves.length
        )
      );
    }

    return {
      ...terrain,
      heights: updatedHeights,
      layers: updatedLayers,
      caves,
      revision: terrain.revision + 1,
    };
  }

  if (isShape) {
    const original = terrain.heights;
    const updated = [...original];
    const updatedLayers = [...terrain.layers];
    const centerH =
      options?.flattenHeight !== undefined && options.flattenHeight !== null
        ? options.flattenHeight
        : sampleTerrainHeight(terrain, x, z);
    const cliffTarget = Math.ceil((centerH + 0.5) / 2.4) * 2.4;

    for (let row = minRow; row <= maxRow; row++) {
      for (let col = minCol; col <= maxCol; col++) {
        const vx = -worldRadius + col * step;
        const vz = -worldRadius + row * step;
        const distance = Math.hypot(vx - x, vz - z);
        if (distance > radius) continue;
        const soft = evaluateBrushFalloff(distance / radius, falloffMode);
        const idx = row * width + col;

        if (brush === 'raiseGround') {
          updated[idx] = original[idx] + soft * 0.92 * strength;
        } else if (brush === 'lowerGround') {
          updated[idx] = Math.max(-4.2, original[idx] - soft * 0.92 * strength);
        } else if (brush === 'smoothGround') {
          const rUp = Math.max(0, row - 1);
          const rDn = Math.min(size, row + 1);
          const cLt = Math.max(0, col - 1);
          const cRt = Math.min(size, col + 1);
          const avg =
            (original[row * width + col] * 4 +
              (original[row * width + cLt] +
                original[row * width + cRt] +
                original[rUp * width + col] +
                original[rDn * width + col]) *
                2 +
              (original[rUp * width + cLt] +
                original[rUp * width + cRt] +
                original[rDn * width + cLt] +
                original[rDn * width + cRt])) /
            16;
          updated[idx] = original[idx] + (avg - original[idx]) * Math.min(1, soft * 0.85 * strength);
        } else if (brush === 'flattenGround') {
          const blend = Math.min(1, soft * 0.68 * strength);
          updated[idx] = original[idx] + (centerH - original[idx]) * blend;
        } else if (brush === 'plateauCliff') {
          const terrace =
            distance < radius * 0.56
              ? cliffTarget
              : original[idx] + (cliffTarget - original[idx]) * soft * 0.78;
          updated[idx] = original[idx] + (terrace - original[idx]) * Math.min(1, 0.52 * strength);
        }
      }
    }

    return syncWaterBaselineAfterNonWaterEdit(
      terrain,
      syncRoadBaselineAfterNonRoadEdit(terrain, {
        ...terrain,
        heights: updated,
        layers: updatedLayers,
        revision: terrain.revision + 1,
      })
    );
  }

  const isWeatherBrush =
    brush === 'weatherMoss' ||
    brush === 'weatherCracks' ||
    brush === 'weatherErode' ||
    brush === 'weatherScorch' ||
    brush === 'weatherMud' ||
    brush === 'weatherFrost' ||
    brush === 'weatherClear';

  if (isWeatherBrush) {
    const cellCount = width * width;
    const updatedWeather =
      terrain.weathering && terrain.weathering.length === cellCount
        ? [...terrain.weathering]
        : new Array<number>(cellCount).fill(0);
    const updatedBaselineWeather =
      terrain.selectedTextureBaselineWeathering &&
      terrain.selectedTextureBaselineWeathering.length === cellCount
        ? [...terrain.selectedTextureBaselineWeathering]
        : null;
    const updatedHeights = brush === 'weatherErode' ? [...terrain.heights] : null;
    const baseHeights = terrain.heights;
    const crackPaintedMask =
      brush === 'weatherCracks' ? ensurePaintedTextureMask(terrain) : null;

    for (let row = minRow; row <= maxRow; row++) {
      for (let col = minCol; col <= maxCol; col++) {
        const vx = -worldRadius + col * step;
        const vz = -worldRadius + row * step;
        const distance = Math.hypot(vx - x, vz - z);
        if (distance > radius) continue;
        const soft = evaluateBrushFalloff(distance / radius, falloffMode);
        const idx = row * width + col;
        if (
          crackPaintedMask &&
          (crackPaintedMask[idx] ?? 0) > 0.5 &&
          terrain.layers[idx] !== 2 &&
          terrain.layers[idx] !== 6
        ) {
          continue;
        }

        // Estimate local cliff slope for realistic rock/cave weathering
        const cLt = Math.max(0, col - 1);
        const cRt = Math.min(size, col + 1);
        const rUp = Math.max(0, row - 1);
        const rDn = Math.min(size, row + 1);
        const gx = (baseHeights[row * width + cRt] - baseHeights[row * width + cLt]) / (2 * step);
        const gz = (baseHeights[rDn * width + col] - baseHeights[rUp * width + col]) / (2 * step);
        const slope = Math.min(1, Math.hypot(gx, gz) * 0.9);

        const cur = unpackTerrainWeathering(updatedWeather[idx]);
        let { moss, cracks, scorch, mud, frost } = cur;
        const rate = Math.min(0.92, soft * strength * 0.48);

        if (brush === 'weatherMoss') {
          const slopeBias = 0.72 + (1 - slope) * 0.28;
          moss = Math.min(1, moss + (1 - moss) * rate * slopeBias);
          frost = Math.max(0, frost * (1 - rate * 0.5));
          scorch = Math.max(0, scorch * (1 - rate * 0.35));
        } else if (brush === 'weatherCracks') {
          const slopeBoost = 0.8 + slope * 0.55;
          cracks = Math.min(1, cracks + (1 - cracks) * rate * slopeBoost);
        } else if (brush === 'weatherErode') {
          const slopeBoost = 0.85 + slope * 0.65;
          cracks = Math.min(1, cracks + (1 - cracks) * rate * slopeBoost);
          if (slope < 0.38 && baseHeights[idx] < IslandTerrain.waterLevel + 2.2) {
            mud = Math.min(1, mud + (1 - mud) * rate * 0.28);
          }
          if (updatedHeights) {
            // Chisel layered strata grooves & chipped rock notches onto cliff/cave/hill slopes
            const cragNoise =
              Math.sin(vx * 0.95 + Math.cos(vz * 0.75) * 1.4) * Math.cos(vz * 1.05 - vx * 0.45) +
              Math.sin(vx * 2.1 - vz * 1.9 + baseHeights[idx] * 0.8) * 0.45;
            const sculptScale = soft * strength * (0.09 + slope * 0.24);
            const etched = baseHeights[idx] + (cragNoise * 0.55 - 0.22) * sculptScale;
            updatedHeights[idx] = Math.max(-4.2, etched);
          }
        } else if (brush === 'weatherScorch') {
          scorch = Math.min(1, scorch + (1 - scorch) * rate * 1.05);
          moss = Math.max(0, moss * (1 - rate * 0.65));
          frost = Math.max(0, frost * (1 - rate * 0.75));
        } else if (brush === 'weatherMud') {
          mud = Math.min(1, mud + (1 - mud) * rate);
          frost = Math.max(0, frost * (1 - rate * 0.55));
        } else if (brush === 'weatherFrost') {
          frost = Math.min(1, frost + (1 - frost) * rate);
          scorch = Math.max(0, scorch * (1 - rate * 0.55));
        } else if (brush === 'weatherClear') {
          const clearMul = Math.max(0, 1 - rate * 1.35);
          moss *= clearMul;
          cracks *= clearMul;
          scorch *= clearMul;
          mud *= clearMul;
          frost *= clearMul;
        }

        const packed = packTerrainWeathering(moss, cracks, scorch, mud, frost);
        updatedWeather[idx] = packed;
        if (updatedBaselineWeather) {
          updatedBaselineWeather[idx] = packed;
        }
      }
    }

    return {
      ...terrain,
      heights: updatedHeights ?? terrain.heights,
      weathering: updatedWeather,
      ...(updatedBaselineWeather
        ? { selectedTextureBaselineWeathering: updatedBaselineWeather }
        : {}),
      revision: terrain.revision + 1,
    };
  }

  if (brush === 'selectTexture') {
    const cellCount = width * width;
    const paletteCfg = resolveTexturePaletteSettings(terrain.texturePaletteSettings);
    const hadShiftedOffset =
      Math.abs(paletteCfg.selectedElevationOffset) > 0.005 ||
      Math.abs(paletteCfg.selectedTopElevationOffset) > 0.005 ||
      Math.abs(paletteCfg.selectedBottomElevationOffset) > 0.005;

    const nextMask =
      terrain.selectedTextureMask && terrain.selectedTextureMask.length === cellCount
        ? [...terrain.selectedTextureMask]
        : new Array<number>(cellCount).fill(0);

    // If the user already shifted textures and now paints more highlight with the brush,
    // bake the currently visible terrain state as the new baseline and reset offset to 0
    // so previously moved textures stay put and newly highlighted cells do not jump mid-stroke.
    const nextBaselineLayers =
      !hadShiftedOffset &&
      terrain.selectedTextureBaselineLayers &&
      terrain.selectedTextureBaselineLayers.length === cellCount
        ? [...terrain.selectedTextureBaselineLayers]
        : [...terrain.layers];
    const nextBaselineWeathering =
      !hadShiftedOffset &&
      terrain.selectedTextureBaselineWeathering &&
      terrain.selectedTextureBaselineWeathering.length === cellCount
        ? [...terrain.selectedTextureBaselineWeathering]
        : terrain.weathering && terrain.weathering.length === cellCount
        ? [...terrain.weathering]
        : new Array<number>(cellCount).fill(0);
    const nextBaselineMask =
      !hadShiftedOffset &&
      terrain.selectedTextureBaselineMask &&
      terrain.selectedTextureBaselineMask.length === cellCount
        ? [...terrain.selectedTextureBaselineMask]
        : [...nextMask];
    const nextBaselinePaintedMask =
      !hadShiftedOffset &&
      terrain.selectedTextureBaselinePaintedMask &&
      terrain.selectedTextureBaselinePaintedMask.length === cellCount
        ? [...terrain.selectedTextureBaselinePaintedMask]
        : ensurePaintedTextureMask(terrain);

    // If no tick box is checked yet, auto-detect the texture at the brush center and tick it!
    const centerCol = Math.max(0, Math.min(size, Math.round(((x + worldRadius) / (2 * worldRadius)) * size)));
    const centerRow = Math.max(0, Math.min(size, Math.round(((z + worldRadius) / (2 * worldRadius)) * size)));
    const centerIdx = centerRow * width + centerCol;
    const centerLayer = terrain.layers[centerIdx] ?? 6;
    const centerWeather = unpackTerrainWeathering(terrain.weathering?.[centerIdx] ?? 0);
    const layerToSlot: Record<number, TerrainTextureSlotId> = {
      0: 'grass',
      1: 'sand',
      2: 'rocks',
      3: 'snow',
      4: 'moss',
      5: 'pebbles',
      6: 'dirt',
      7: 'leaves',
      8: 'soil',
      9: 'grass',
    };
    const fallbackSlot: TerrainTextureSlotId =
      centerWeather.cracks >= 0.2 ? 'cracks' : layerToSlot[centerLayer] ?? 'dirt';
    const hasAnyTicked = Object.values(paletteCfg.tickedTextures).some(Boolean);
    const effectiveTicked = hasAnyTicked
      ? paletteCfg.tickedTextures
      : { [fallbackSlot]: true };

    for (let row = minRow; row <= maxRow; row++) {
      for (let col = minCol; col <= maxCol; col++) {
        const vx = -worldRadius + col * step;
        const vz = -worldRadius + row * step;
        const distance = Math.hypot(vx - x, vz - z);
        if (distance > radius) continue;
        const idx = row * width + col;
        if (!doesCellMatchTickedTextures(terrain, idx, effectiveTicked, fallbackSlot)) {
          continue;
        }
        const soft = evaluateBrushFalloff(distance / Math.max(0.01, radius), falloffMode);
        const prevMask = nextMask[idx] ?? 0;
        const val = Math.min(1, Math.max(prevMask, Math.min(1, soft * 1.45 * strength)));
        nextMask[idx] = val;
        nextBaselineMask[idx] = val;
      }
    }

    return {
      ...terrain,
      selectedTextureMask: nextMask,
      selectedTextureBaselineHeights: undefined,
      selectedTextureBaselineLayers: nextBaselineLayers,
      selectedTextureBaselineWeathering: nextBaselineWeathering,
      selectedTextureBaselineMask: nextBaselineMask,
      selectedTextureBaselinePaintedMask: nextBaselinePaintedMask,
      texturePaletteSettings: {
        ...paletteCfg,
        tickedTextures: effectiveTicked,
        ...(hadShiftedOffset
          ? {
              selectedElevationOffset: 0,
              selectedTopElevationOffset: 0,
              selectedBottomElevationOffset: 0,
            }
          : {}),
      },
      revision: terrain.revision + 1,
    };
  }

  if (brush === 'selectGrass') {
    const cellCount = width * width;
    const nextMask =
      terrain.selectedGrassMask && terrain.selectedGrassMask.length === cellCount
        ? [...terrain.selectedGrassMask]
        : new Array<number>(cellCount).fill(0);

    for (let row = minRow; row <= maxRow; row++) {
      for (let col = minCol; col <= maxCol; col++) {
        const vx = -worldRadius + col * step;
        const vz = -worldRadius + row * step;
        const distance = Math.hypot(vx - x, vz - z);
        if (distance > radius) continue;
        const idx = row * width + col;
        const layer = terrain.layers[idx] ?? 0;
        if (layer !== 0 && layer !== 4 && layer !== 9) continue;
        const soft = evaluateBrushFalloff(distance / Math.max(0.01, radius), falloffMode);
        const prevMask = nextMask[idx] ?? 0;
        const val = Math.min(1, Math.max(prevMask, Math.min(1, soft * 1.45 * strength)));
        nextMask[idx] = val;
      }
    }

    return {
      ...terrain,
      selectedGrassMask: nextMask,
      selectedTextureMask: undefined,
      selectedWaterMask: undefined,
      revision: terrain.revision + 1,
    };
  }

  if (brush === 'selectWater') {
    const cellCount = width * width;
    const nextMask =
      terrain.selectedWaterMask && terrain.selectedWaterMask.length === cellCount
        ? [...terrain.selectedWaterMask]
        : new Array<number>(cellCount).fill(0);

    for (let row = minRow; row <= maxRow; row++) {
      for (let col = minCol; col <= maxCol; col++) {
        const vx = -worldRadius + col * step;
        const vz = -worldRadius + row * step;
        const distance = Math.hypot(vx - x, vz - z);
        if (distance > radius) continue;
        const idx = row * width + col;
        const h = terrain.heights[idx];
        // Highlight carved water beds and bank slopes around water bodies
        if (h > IslandTerrain.waterLevel + 1.8) continue;
        const soft = evaluateBrushFalloff(distance / Math.max(0.01, radius), falloffMode);
        const prevMask = nextMask[idx] ?? 0;
        const val = Math.min(1, Math.max(prevMask, Math.min(1, soft * 1.45 * strength)));
        nextMask[idx] = val;
      }
    }

    const strokes = (terrain.paintedWaterStrokes ?? []).map((st) => {
      if (st.highlighted) return st;
      const baseW = Math.max(1.5, (st.config?.defaultWidth ?? terrain.waterMakerConfig?.defaultWidth ?? 5.0) * (st.widthScale ?? 1));
      const hitDist = radius + baseW * 1.35;
      let hit = false;
      if (st.points.length === 1) {
        hit = Math.hypot(st.points[0][0] - x, st.points[0][1] - z) <= hitDist;
      } else {
        for (let pi = 0; pi < st.points.length - 1; pi++) {
          const ax = st.points[pi][0];
          const az = st.points[pi][1];
          const bx = st.points[pi + 1][0];
          const bz = st.points[pi + 1][1];
          const abx = bx - ax;
          const abz = bz - az;
          const lenSq = abx * abx + abz * abz;
          const t = lenSq > 0.0001 ? Math.max(0, Math.min(1, ((x - ax) * abx + (z - az) * abz) / lenSq)) : 0;
          const dx = x - (ax + abx * t);
          const dz = z - (az + abz * t);
          if (Math.hypot(dx, dz) <= hitDist) {
            hit = true;
            break;
          }
        }
      }
      return hit ? { ...st, highlighted: true } : st;
    });

    const updatedWaterBodies = (terrain.waterBodies ?? []).map((wb) => {
      if (wb.id.startsWith('water-stroke-')) {
        const strokeId = wb.id.slice('water-stroke-'.length);
        const st = strokes.find((s) => s.id === strokeId);
        return st ? { ...wb, highlighted: Boolean(st.highlighted) } : wb;
      }
      if (wb.highlighted) return wb;
      const hitDist = radius + Math.max(wb.width * 0.6, wb.radiusX, wb.radiusZ, 3.0);
      let hit = Math.hypot(wb.center[0] - x, wb.center[1] - z) <= hitDist;
      if (!hit && wb.points && wb.points.length >= 2) {
        for (const [px, pz] of wb.points) {
          if (Math.hypot(px - x, pz - z) <= radius + (wb.width || 4.0) * 0.8) {
            hit = true;
            break;
          }
        }
      }
      return hit ? { ...wb, highlighted: true } : wb;
    });

    return {
      ...terrain,
      selectedWaterMask: nextMask,
      selectedTextureMask: undefined,
      selectedGrassMask: undefined,
      paintedWaterStrokes: strokes,
      waterBodies: updatedWaterBodies,
      revision: terrain.revision + 1,
    };
  }

  const paintIdx = paintLayerMap[brush];
  if (paintIdx !== undefined) {
    const updated = [...terrain.layers];
    const paletteCfg = resolveTexturePaletteSettings(terrain.texturePaletteSettings);
    const cellCount = width * width;
    const updatedPaintedMask = ensurePaintedTextureMask(terrain);
    const isGrassPresetPaint = brush === 'paintGrass';
    const grassPresetCode = isGrassPresetPaint
      ? options?.grassZoneCode ?? grassPresetIdToCode(options?.grassPresetId)
      : 0;
    const grassUnderlayerCov = isGrassPresetPaint
      ? Math.max(0, Math.min(1, options?.grassUnderlayerCoverage ?? 1.0))
      : 1.0;
    const updatedGrassPresetGrid = isGrassPresetPaint
      ? terrain.grassPresetGrid && terrain.grassPresetGrid.length === cellCount
        ? [...terrain.grassPresetGrid]
        : new Array<number>(cellCount).fill(0)
      : terrain.grassPresetGrid && terrain.grassPresetGrid.length === cellCount
      ? [...terrain.grassPresetGrid]
      : null;
    const updatedGrassUnderlayerGrid = isGrassPresetPaint
      ? terrain.grassUnderlayerGrid && terrain.grassUnderlayerGrid.length === cellCount
        ? [...terrain.grassUnderlayerGrid]
        : new Array<number>(cellCount).fill(1.0)
      : terrain.grassUnderlayerGrid && terrain.grassUnderlayerGrid.length === cellCount
      ? [...terrain.grassUnderlayerGrid]
      : null;
    const updatedBaselineLayers =
      terrain.selectedTextureBaselineLayers &&
      terrain.selectedTextureBaselineLayers.length === cellCount
        ? [...terrain.selectedTextureBaselineLayers]
        : null;
    const updatedBaselinePaintedMask =
      terrain.selectedTextureBaselinePaintedMask &&
      terrain.selectedTextureBaselinePaintedMask.length === cellCount
        ? [...terrain.selectedTextureBaselinePaintedMask]
        : null;
    // If painting a clean non-cracked surface texture, optionally clear cracks when strength is high
    const updatedWeather =
      terrain.weathering && terrain.weathering.length === cellCount
        ? [...terrain.weathering]
        : null;
    const updatedBaselineWeather =
      terrain.selectedTextureBaselineWeathering &&
      terrain.selectedTextureBaselineWeathering.length === cellCount
        ? [...terrain.selectedTextureBaselineWeathering]
        : null;
    for (let row = minRow; row <= maxRow; row++) {
      for (let col = minCol; col <= maxCol; col++) {
        const vx = -worldRadius + col * step;
        const vz = -worldRadius + row * step;
        const distance = Math.hypot(vx - x, vz - z);
        if (distance > radius) continue;
        const normDist = distance / Math.max(0.01, radius);
        if (
          evaluateBrushEdgeOrganicNoise(
            vx,
            vz,
            x,
            z,
            normDist,
            brush,
            paletteCfg.brushEdgeStyle,
            paletteCfg.brushEdgeNoise,
            paletteCfg.brushEdgeSpread
          )
        ) {
          const idx = row * width + col;
          const isGrassBrush = brush === 'paintGrass' || brush === 'paintTallGrass';
          const existingLayer = updated[idx] ?? 6;
          const isSameTexture =
            existingLayer === paintIdx ||
            ((existingLayer === 0 || existingLayer === 9) && (paintIdx === 0 || paintIdx === 9));
          // Never overwrite another already-painted texture (e.g. Snow) with non-grass brushes — user uses Erase brush to clear it first.
          if (!isGrassBrush && (updatedPaintedMask[idx] ?? 0) > 0.5 && !isSameTexture) {
            continue;
          }
          updated[idx] = paintIdx;
          updatedPaintedMask[idx] = isGrassBrush ? 0 : 1;
          if (updatedGrassPresetGrid) {
            updatedGrassPresetGrid[idx] = isGrassPresetPaint ? grassPresetCode : 0;
          }
          if (updatedGrassUnderlayerGrid) {
            updatedGrassUnderlayerGrid[idx] = isGrassPresetPaint ? grassUnderlayerCov : 1.0;
          }
          if (updatedBaselineLayers) {
            updatedBaselineLayers[idx] = paintIdx;
          }
          if (updatedBaselinePaintedMask) {
            updatedBaselinePaintedMask[idx] = 1;
          }
          if (updatedWeather && paintIdx !== 2) {
            const cw = unpackTerrainWeathering(updatedWeather[idx]);
            if (cw.cracks > 0) {
              const nextPacked = packTerrainWeathering(
                paintIdx === 4 ? cw.moss : cw.moss * 0.5,
                cw.cracks * 0.35,
                cw.scorch,
                cw.mud,
                cw.frost
              );
              updatedWeather[idx] = nextPacked;
              if (updatedBaselineWeather) {
                updatedBaselineWeather[idx] = nextPacked;
              }
            }
          }
        }
      }
    }
    return {
      ...terrain,
      layers: updated,
      paintedTextureMask: updatedPaintedMask,
      ...(updatedGrassPresetGrid ? { grassPresetGrid: updatedGrassPresetGrid } : {}),
      ...(updatedGrassUnderlayerGrid ? { grassUnderlayerGrid: updatedGrassUnderlayerGrid } : {}),
      ...(updatedWeather ? { weathering: updatedWeather } : {}),
      ...(updatedBaselineLayers
        ? { selectedTextureBaselineLayers: updatedBaselineLayers }
        : {}),
      ...(updatedBaselinePaintedMask
        ? { selectedTextureBaselinePaintedMask: updatedBaselinePaintedMask }
        : {}),
      ...(updatedBaselineWeather
        ? { selectedTextureBaselineWeathering: updatedBaselineWeather }
        : {}),
      revision: terrain.revision + 1,
    };
  }

  // Scatter brushes
  const treeKinds: ('pine' | 'oak' | 'birch')[] = ['pine', 'oak', 'birch'];
  const jitterHex = (hex: string, variance: number): string => {
    const clean = /^#?[0-9a-fA-F]{6}$/.test(hex) ? (hex.startsWith('#') ? hex.slice(1) : hex) : '7A828C';
    const num = parseInt(clean, 16);
    const delta = variance > 0 ? Math.round((Math.random() - 0.5) * 2 * variance * 42) : 0;
    const clamp8 = (n: number) => Math.max(0, Math.min(255, n));
    const r = clamp8(((num >> 16) & 255) + delta);
    const g = clamp8(((num >> 8) & 255) + delta);
    const b = clamp8((num & 255) + delta);
    return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
  };

  if (brush === 'scatterRock') {
    const fallbackRockCfg: RockScatterStyleConfig = {
      enabledTiers: { largeBoulder: false, boulder: true, rock: true, pebble: true },
      tierScales: {
        largeBoulder: { minSize: 1.35, maxSize: 2.15 },
        boulder: { minSize: 0.54, maxSize: 0.84 },
        rock: { minSize: 0.24, maxSize: 0.38 },
        pebble: { minSize: 0.08, maxSize: 0.17 },
      },
      colorMode: 'gradient',
      primaryColor: '#7A828C',
      secondaryColor: '#9D9384',
      colorVariation: 0.35,
      pattern: 'speckled',
      patternNoise: 0.55,
      shape: 'mixed',
      shapeVariation: 0.5,
    };
    const rockCfg = options?.rockConfig ?? fallbackRockCfg;
    const activeTiers = (['largeBoulder', 'boulder', 'rock', 'pebble'] as RockSizeClass[]).filter(
      (t) => rockCfg.enabledTiers[t]
    );
    if (activeTiers.length === 0) {
      return terrain;
    }

    const nextScatter = [...terrain.scatter];
    const hasPebblesOnly = activeTiers.length === 1 && activeTiers[0] === 'pebble';
    const hasLargeOnly = activeTiers.length === 1 && activeTiers[0] === 'largeBoulder';
    const maxPerStroke = hasPebblesOnly ? 8 : hasLargeOnly ? 2 : 5;
    const fixedShapes: Exclude<RockShapeKind, 'mixed'>[] = ['crag', 'cobble', 'slab', 'blocky'];

    for (let i = 0; i < maxPerStroke; i++) {
      if (nextScatter.length >= 3600) break;
      const tier = activeTiers[Math.floor(Math.random() * activeTiers.length)];
      const angle = Math.random() * Math.PI * 2;
      const dist = Math.random() * radius;
      const sx = x + Math.cos(angle) * dist;
      const sz = z + Math.sin(angle) * dist;
      if (
        terrain.freeformWorld
          ? Math.abs(sx) >= worldRadius * 0.96 || Math.abs(sz) >= worldRadius * 0.96
          : Math.hypot(sx, sz) >= worldRadius * 0.94
      ) {
        continue;
      }
      const spacing =
        tier === 'pebble' ? 0.35 : tier === 'rock' ? 0.72 : tier === 'boulder' ? 1.25 : 2.15;
      const tooClose = nextScatter.some(
        (item) => Math.hypot(item.x - sx, item.z - sz) < spacing
      );
      if (tooClose) continue;
      const range = rockCfg.tierScales[tier];
      const minS = Math.min(range.minSize, range.maxSize);
      const maxS = Math.max(range.minSize, range.maxSize);
      const itemSize = Number((minS + Math.random() * Math.max(0.01, maxS - minS)).toFixed(3));
      const pColor = jitterHex(rockCfg.primaryColor, rockCfg.colorVariation);
      const sColor =
        rockCfg.colorMode === 'gradient'
          ? jitterHex(rockCfg.secondaryColor, rockCfg.colorVariation)
          : pColor;
      const chosenShape: Exclude<RockShapeKind, 'mixed'> =
        rockCfg.shape === 'mixed'
          ? fixedShapes[Math.floor(Math.random() * fixedShapes.length)]
          : rockCfg.shape;

      nextScatter.push({
        id: uid(),
        kind: 'rock',
        rockClass: tier,
        rockPrimaryColor: pColor,
        rockSecondaryColor: sColor,
        rockColorHex: pColor,
        rockPattern: rockCfg.pattern,
        rockPatternNoise: rockCfg.patternNoise,
        rockShape: chosenShape,
        rockShapeVariation: rockCfg.shapeVariation,
        x: sx,
        z: sz,
        size: itemSize,
        rotation: Math.random() * Math.PI * 2,
      });
    }
    return { ...terrain, scatter: nextScatter, revision: terrain.revision + 1 };
  }

  const isTreeBrush = brush === 'scatterTree';
  const fallbackTreeCfg: TreeScatterBrushConfig = {
    enabledSpecies: { pine: true, oak: true, birch: true },
    density: 0.5,
    randomness: 0.65,
    gnarl: 0.25,
  };
  const treeCfg = options?.treeConfig ?? terrain.floraScatterSettings?.trees ?? fallbackTreeCfg;
  const activeTreeSpecies: ('pine' | 'oak' | 'birch')[] = isTreeBrush
    ? (['pine', 'oak', 'birch'] as TreeScatterSpecies[]).filter((s) =>
        Boolean(treeCfg.enabledSpecies?.[s])
      )
    : treeKinds;
  if (isTreeBrush && activeTreeSpecies.length === 0) {
    return terrain;
  }

  const fixedKind: ScatterItem['kind'] =
    isTreeBrush
      ? activeTreeSpecies[0]
      : brush === 'scatterFlower'
      ? 'flower'
      : brush === 'scatterPlant'
      ? 'plant'
      : customAssetId
      ? 'custom'
      : 'bush';

  const variantPool =
    options?.botanicalVariantKeys && options.botanicalVariantKeys.length > 0
      ? options.botanicalVariantKeys
      : options?.botanicalVariantKey
      ? [options.botanicalVariantKey]
      : null;

  const tDensity = Math.max(0, Math.min(1, treeCfg.density ?? 0.5));
  const tRand = Math.max(0, Math.min(1, treeCfg.randomness ?? 0.65));
  const tGnarl = Math.max(0, Math.min(1, treeCfg.gnarl ?? 0.25));

  const nextScatter = [...terrain.scatter];
  const areaFactor = Math.max(0.65, Math.min(2.2, radius / 6.0));
  const maxPerStroke = isTreeBrush
    ? Math.max(1, Math.min(12, Math.round((1 + tDensity * 8.5) * areaFactor)))
    : fixedKind === 'custom'
    ? 1
    : 4;
  const treeSpacing =
    tDensity < 0.5
      ? 5.2 - (tDensity / 0.5) * 3.0
      : 2.2 - ((tDensity - 0.5) / 0.5) * 1.25;

  for (let i = 0; i < maxPerStroke; i++) {
    if (nextScatter.length >= 3600) break;
    const itemKind: ScatterItem['kind'] = isTreeBrush
      ? activeTreeSpecies[Math.floor(Math.random() * activeTreeSpecies.length)]
      : fixedKind;
    const angle = Math.random() * Math.PI * 2;
    const dist =
      itemKind === 'custom' ? Math.random() * Math.min(1.5, radius * 0.35) : Math.random() * radius;
    const sx = x + Math.cos(angle) * dist;
    const sz = z + Math.sin(angle) * dist;
    if (
      terrain.freeformWorld
        ? Math.abs(sx) >= worldRadius * 0.96 || Math.abs(sz) >= worldRadius * 0.96
        : Math.hypot(sx, sz) >= worldRadius * 0.94
    ) {
      continue;
    }
    const spacing = isTreeBrush
      ? treeSpacing
      : itemKind === 'flower'
      ? 0.85
      : itemKind === 'plant'
      ? 1.15
      : itemKind === 'custom'
      ? 2.0
      : 1.7;
    const tooClose = nextScatter.some((item) => Math.hypot(item.x - sx, item.z - sz) < spacing);
    if (tooClose) continue;
    const sizeSpread = 0.04 + tRand * 1.04;
    const itemSize =
      itemKind === 'pine' || itemKind === 'oak' || itemKind === 'birch'
        ? Number((1.12 + (Math.random() - 0.5) * sizeSpread).toFixed(3))
        : itemKind === 'plant'
        ? 0.42 + Math.random() * 0.22
        : itemKind === 'flower'
        ? 0.38 + Math.random() * 0.2
        : itemKind === 'custom'
        ? 0.9 + Math.random() * 0.35
        : 0.75 + Math.random() * 0.45;

    let itemCustomAssetId = itemKind === 'custom' ? customAssetId : undefined;
    let botanicalPresetId: string | undefined;
    if ((itemKind === 'flower' || itemKind === 'plant') && variantPool && variantPool.length > 0) {
      const picked = variantPool[Math.floor(Math.random() * variantPool.length)];
      if (picked.startsWith('asset:')) {
        itemCustomAssetId = picked.slice('asset:'.length);
      } else {
        botanicalPresetId = picked;
      }
    }

    const itemTreeGnarl = isTreeBrush
      ? tGnarl <= 0.05
        ? 0
        : Number(
            Math.max(0.08, Math.min(1, tGnarl + (Math.random() - 0.5) * 0.45 * tRand)).toFixed(2)
          )
      : undefined;

    nextScatter.push({
      id: uid(),
      kind: itemKind,
      customAssetId: itemCustomAssetId,
      botanicalPresetId,
      ...(isTreeBrush
        ? {
            treeGnarl: itemTreeGnarl,
            treeRandomness: Number(tRand.toFixed(2)),
          }
        : {}),
      x: sx,
      z: sz,
      size: itemSize,
      rotation: Math.random() * Math.PI * 2,
    });
  }
  return { ...terrain, scatter: nextScatter, revision: terrain.revision + 1 };
}

export interface CaveSplineStrokeInput {
  points: Array<{ x: number; z: number; radius: number; height: number }>;
  floorY: number;
  strength?: number;
  targetCaveId?: string | null;
}

/**
 * Atomically commits a smooth drawn 3D cave tunnel spline into TerrainData in a single update:
 * - Grades only open entrance/exit portal mouths near the mountain surface (keeping mountain peaks intact)
 * - Creates a new CaveGrotto oriented outward from the tunnel direction, or cleanly extends an existing cave
 */
export function commitCaveSplineStroke(
  rawTerrain: TerrainData,
  stroke: CaveSplineStrokeInput
): { terrain: TerrainData; caveId: string } {
  const terrain = ensureUpgradedTerrain(rawTerrain);
  const pts = stroke.points;
  if (!pts || pts.length === 0) {
    return { terrain, caveId: stroke.targetCaveId ?? '' };
  }

  const caves: CaveGrotto[] = [...(terrain.caves ?? [])].map((c, idx) =>
    normalizeCaveGrotto(c, idx)
  );
  const updatedHeights = [...terrain.heights];
  const updatedLayers = [...terrain.layers];
  const size = terrain.size;
  const width = size + 1;
  const worldRadius = getTerrainRadius(terrain);
  const step = (2 * worldRadius) / size;
  const strength = Math.max(0.2, Math.min(1.5, stroke.strength ?? 1.0));
  const baseFloorY = Number(
    Math.max(-18.0, Math.min(14.0, stroke.floorY)).toFixed(2)
  );

  // 1. Verify stroke reaches an actual mountain or hillside:
  let maxTerrainH = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const th = sampleTerrainHeight(terrain, pts[i].x, pts[i].z);
    if (th > maxTerrainH) maxTerrainH = th;
  }
  const typicalH = pts[0]?.height || 4.2;
  const minMountainFaceH = baseFloorY + Math.max(2.6, typicalH * 0.68);
  const isExtendingExisting = Boolean(stroke.targetCaveId && caves.some((c) => c.id === stroke.targetCaveId));
  if (!isExtendingExisting && maxTerrainH < minMountainFaceH) {
    // The stroke was drawn entirely on flat plains without entering any mountain.
    // Do not dig a sinkhole in the flat ground!
    return { terrain, caveId: stroke.targetCaveId ?? '' };
  }

  // 2. Mountain Slope Trimming:
  // Caves must start AT the mountain face, never in an underground sinkhole out in the flat meadow/desert.
  // We locate where the stroke enters the mountain slope (threshold >= minMountainFaceH)
  // and discard any leading points dragged across the flat plains.
  const mountainThreshold = minMountainFaceH;
  let activePts = pts;
  let firstIn = -1;
  let lastIn = -1;
  for (let i = 0; i < pts.length; i++) {
    const th = sampleTerrainHeight(terrain, pts[i].x, pts[i].z);
    if (th >= mountainThreshold) {
      if (firstIn === -1) firstIn = i;
      lastIn = i;
    }
  }

  if (firstIn !== -1 && lastIn !== -1) {
    const trimmed: typeof pts = [];
    const pushDedup = (p: (typeof pts)[number], minSpacing = 0.35) => {
      const prev = trimmed[trimmed.length - 1];
      if (prev && Math.hypot(p.x - prev.x, p.z - prev.z) < minSpacing) {
        return;
      }
      trimmed.push(p);
    };
    // If stroke started in flat plains before the mountain, interpolate the portal mouth
    // right on the mountain face threshold
    if (firstIn > 0) {
      const pPrev = pts[firstIn - 1];
      const pIn = pts[firstIn];
      const hPrev = sampleTerrainHeight(terrain, pPrev.x, pPrev.z);
      const hIn = sampleTerrainHeight(terrain, pIn.x, pIn.z);
      const t = Math.max(0, Math.min(1, (mountainThreshold - hPrev) / Math.max(0.1, hIn - hPrev)));
      pushDedup({
        x: Number((pPrev.x + (pIn.x - pPrev.x) * t).toFixed(2)),
        z: Number((pPrev.z + (pIn.z - pPrev.z) * t).toFixed(2)),
        radius: pIn.radius,
        height: pIn.height,
      });
    }
    for (let i = firstIn; i <= lastIn; i++) {
      pushDedup(pts[i], 0.25);
    }
    // If stroke exited the mountain into flat plains on the far side, interpolate the exit portal
    if (lastIn < pts.length - 1) {
      const pIn = pts[lastIn];
      const pNext = pts[lastIn + 1];
      const hIn = sampleTerrainHeight(terrain, pIn.x, pIn.z);
      const hNext = sampleTerrainHeight(terrain, pNext.x, pNext.z);
      const t = Math.max(0, Math.min(1, (hIn - mountainThreshold) / Math.max(0.1, hIn - hNext)));
      const exitPt = {
        x: Number((pIn.x + (pNext.x - pIn.x) * t).toFixed(2)),
        z: Number((pIn.z + (pNext.z - pIn.z) * t).toFixed(2)),
        radius: pIn.radius,
        height: pIn.height,
      };
      const prev = trimmed[trimmed.length - 1];
      if (prev && Math.hypot(exitPt.x - prev.x, exitPt.z - prev.z) < 0.35 && trimmed.length > 1) {
        trimmed[trimmed.length - 1] = exitPt;
      } else {
        pushDedup(exitPt, 0.25);
      }
    }
    if (trimmed.length >= 1) {
      activePts = trimmed;
    }
  }

  // If the user started deep/high on a mountain peak and dragged outward into open lower terrain,
  // flip point order for a new cave so nodes[0] is the walkable outside mouth and nodes[last] is inside the mountain.
  if (!stroke.targetCaveId && activePts.length > 1) {
    const startH = sampleTerrainHeight(terrain, activePts[0].x, activePts[0].z);
    const endH = sampleTerrainHeight(
      terrain,
      activePts[activePts.length - 1].x,
      activePts[activePts.length - 1].z
    );
    const startBuried = startH > baseFloorY + activePts[0].height * 1.25;
    const endOpenGround = endH <= baseFloorY + activePts[activePts.length - 1].height * 1.15;
    if (startBuried && endOpenGround) {
      activePts = [...activePts].reverse();
    }
  }

  const mouthPt = activePts[0];
  const terminusPt = activePts[activePts.length - 1];

  // Compute outward portal frames for entrance and (if broken through) exit
  let inOutX = 0;
  let inOutZ = 1;
  if (activePts.length > 1) {
    const pNext = activePts[1];
    const dx = pNext.x - mouthPt.x;
    const dz = pNext.z - mouthPt.z;
    const len = Math.hypot(dx, dz) || 1;
    inOutX = -dx / len;
    inOutZ = -dz / len;
  } else if (pts.length > 1 && Math.hypot(pts[pts.length - 1].x - pts[0].x, pts[pts.length - 1].z - pts[0].z) > 0.25) {
    const dx = pts[pts.length - 1].x - pts[0].x;
    const dz = pts[pts.length - 1].z - pts[0].z;
    const len = Math.hypot(dx, dz) || 1;
    inOutX = -dx / len;
    inOutZ = -dz / len;
  } else {
    // Orient single-click cave outward toward lowest nearby terrain slope
    let bestH = Infinity;
    let bestX = -mouthPt.x;
    let bestZ = -mouthPt.z;
    for (let ai = 0; ai < 12; ai++) {
      const ang = (ai / 12) * Math.PI * 2;
      const dx = Math.cos(ang);
      const dz = Math.sin(ang);
      const hProbe =
        sampleTerrainHeight(terrain, mouthPt.x + dx * 4.0, mouthPt.z + dz * 4.0) * 0.6 +
        sampleTerrainHeight(terrain, mouthPt.x + dx * 8.0, mouthPt.z + dz * 8.0) * 0.4;
      if (hProbe < bestH) {
        bestH = hProbe;
        bestX = dx;
        bestZ = dz;
      }
    }
    const len = Math.hypot(bestX, bestZ) || 1;
    inOutX = bestX / len;
    inOutZ = bestZ / len;
  }
  const inRx = -inOutZ;
  const inRz = inOutX;

  let exitOutX = -inOutX;
  let exitOutZ = -inOutZ;
  if (activePts.length > 1) {
    const pPrev = activePts[activePts.length - 2];
    const dx = terminusPt.x - pPrev.x;
    const dz = terminusPt.z - pPrev.z;
    const len = Math.hypot(dx, dz) || 1;
    exitOutX = dx / len;
    exitOutZ = dz / len;
  }
  const exitRx = -exitOutZ;
  const exitRz = exitOutX;

  // Snap cave floor flush with outside flat approach ground so the floor never hovers above outside ground!
  let clampedFloorY = baseFloorY;
  if (!stroke.targetCaveId) {
    const samplePortalApproach = (pt: (typeof activePts)[number], outX: number, outZ: number): number => {
      const mouthR = Math.max(2.6, pt.radius);
      const outNear = sampleTerrainHeight(
        terrain,
        pt.x + outX * (mouthR * 1.15),
        pt.z + outZ * (mouthR * 1.15)
      );
      const outMid = sampleTerrainHeight(
        terrain,
        pt.x + outX * (mouthR * 1.85),
        pt.z + outZ * (mouthR * 1.85)
      );
      const outFar = sampleTerrainHeight(
        terrain,
        pt.x + outX * (mouthR * 2.6),
        pt.z + outZ * (mouthR * 2.6)
      );
      return Math.min(outNear, outMid, outFar);
    };
    const candidates = [samplePortalApproach(mouthPt, inOutX, inOutZ)];
    if (activePts.length > 1) {
      const endGround = sampleTerrainHeight(terrain, terminusPt.x, terminusPt.z);
      if (endGround <= clampedFloorY + terminusPt.height * 1.2) {
        candidates.push(samplePortalApproach(terminusPt, exitOutX, exitOutZ));
      }
    }
    const approachGroundY = Math.min(...candidates);
    const neededRoofH = approachGroundY + Math.max(2.6, typicalH * 0.68);
    if (
      approachGroundY < clampedFloorY &&
      clampedFloorY - approachGroundY <= 3.8 &&
      maxTerrainH >= neededRoofH
    ) {
      clampedFloorY = Number(
        Math.max(IslandTerrain.waterLevel + 0.55, approachGroundY).toFixed(2)
      );
    }
  }

  const endRoofAtNode = sampleTerrainHeight(terrain, terminusPt.x, terminusPt.z);
  const endRoofJustOut = sampleTerrainHeight(
    terrain,
    terminusPt.x + exitOutX * 1.4,
    terminusPt.z + exitOutZ * 1.4
  );
  const hasOpenExit =
    activePts.length > 1 &&
    Math.min(endRoofAtNode, endRoofJustOut) <= clampedFloorY + terminusPt.height * 1.2;

  // 3. Prevent Mountain Mesh Tears Inside the Cave (Smooth Corridor Cover):
  // Ensure mountain rock directly over the interior tunnel is at least floor + height + 0.9m thick
  // with a gentle lateral falloff and a smooth inward fade behind open portals so the mouth brow never steps.
  if (activePts.length > 1) {
    for (let i = 0; i < activePts.length - 1; i++) {
      const a = activePts[i];
      const b = activePts[i + 1];
      const segDx = b.x - a.x;
      const segDz = b.z - a.z;
      const segLenSq = segDx * segDx + segDz * segDz;
      const maxR = Math.max(a.radius, b.radius);
      const outerR = maxR * 1.75;
      const minX = Math.min(a.x, b.x) - outerR;
      const maxX = Math.max(a.x, b.x) + outerR;
      const minZ = Math.min(a.z, b.z) - outerR;
      const maxZ = Math.max(a.z, b.z) + outerR;

      const minCol = Math.max(0, Math.floor(((minX + worldRadius) / (2 * worldRadius)) * size));
      const maxCol = Math.min(size, Math.ceil(((maxX + worldRadius) / (2 * worldRadius)) * size));
      const minRow = Math.max(0, Math.floor(((minZ + worldRadius) / (2 * worldRadius)) * size));
      const maxRow = Math.min(size, Math.ceil(((maxZ + worldRadius) / (2 * worldRadius)) * size));

      for (let row = minRow; row <= maxRow; row++) {
        for (let col = minCol; col <= maxCol; col++) {
          const vx = -worldRadius + col * step;
          const vz = -worldRadius + row * step;
          const t =
            segLenSq > 0.0004
              ? Math.max(0, Math.min(1, ((vx - a.x) * segDx + (vz - a.z) * segDz) / segLenSq))
              : 0;
          const px = a.x + segDx * t;
          const pz = a.z + segDz * t;
          const localR = a.radius + (b.radius - a.radius) * t;
          const localH = a.height + (b.height - a.height) * t;
          const d = Math.hypot(vx - px, vz - pz);
          const corridorInner = localR * 1.05;
          const corridorOuter = localR * 1.72;
          if (d > corridorOuter) continue;

          // Strictly fade cover lift to 0 outside & at the open portal rim so the mouth brow stays natural
          const inward0 = -((vx - mouthPt.x) * inOutX + (vz - mouthPt.z) * inOutZ);
          if (inward0 <= 0.35) continue;
          const fade0 = quinticSmooth(Math.min(1, (inward0 - 0.35) / 2.2));
          let fadeLast = 1;
          if (hasOpenExit) {
            const inwardLast = -((vx - terminusPt.x) * exitOutX + (vz - terminusPt.z) * exitOutZ);
            if (inwardLast <= 0.35) continue;
            fadeLast = quinticSmooth(Math.min(1, (inwardLast - 0.35) / 2.2));
          }
          const portalMask = Math.min(fade0, fadeLast);
          const latWeight =
            d <= corridorInner
              ? 1
              : quinticSmooth(1 - (d - corridorInner) / Math.max(0.1, corridorOuter - corridorInner));

          const reqRoof = clampedFloorY + localH + 0.9;
          const idx = row * width + col;
          if (updatedHeights[idx] < reqRoof) {
            const nextH = updatedHeights[idx] + (reqRoof - updatedHeights[idx]) * latWeight * portalMask;
            if (nextH > updatedHeights[idx]) {
              updatedHeights[idx] = nextH;
              if (latWeight * portalMask > 0.45) {
                updatedLayers[idx] = 2; // solid mountain rock
              }
            }
          }
        }
      }
    }
  }

  let targetIdx = stroke.targetCaveId
    ? caves.findIndex((c) => c.id === stroke.targetCaveId)
    : -1;

  const existingTarget = targetIdx >= 0 ? caves[targetIdx] : null;
  const effectiveFloorY = existingTarget?.floorElevation ?? clampedFloorY;

  // 4. Directional Doorway Approach Sill (Leaves Mountain Flanks & Overhead Brow 100% Intact!):
  // Levels the walkable doorway sill flush with effectiveFloorY and blends smoothly into surrounding ground.
  const openPortals: Array<{
    pt: (typeof activePts)[number];
    outX: number;
    outZ: number;
    rx: number;
    rz: number;
  }> = [];
  if (existingTarget && existingTarget.tunnelNodes && existingTarget.tunnelNodes.length > 0) {
    const firstExisting = existingTarget.tunnelNodes[0];
    const lastExisting = existingTarget.tunnelNodes[existingTarget.tunnelNodes.length - 1];
    const dToFirst = Math.hypot(mouthPt.x - firstExisting.x, mouthPt.z - firstExisting.z);
    const dToLast = Math.hypot(mouthPt.x - lastExisting.x, mouthPt.z - lastExisting.z);
    if (dToFirst <= dToLast) {
      openPortals.push({ pt: mouthPt, outX: inOutX, outZ: inOutZ, rx: inRx, rz: inRz });
    }
    if (hasOpenExit) {
      openPortals.push({ pt: terminusPt, outX: exitOutX, outZ: exitOutZ, rx: exitRx, rz: exitRz });
    }
  } else {
    openPortals.push({ pt: mouthPt, outX: inOutX, outZ: inOutZ, rx: inRx, rz: inRz });
    if (hasOpenExit) {
      openPortals.push({ pt: terminusPt, outX: exitOutX, outZ: exitOutZ, rx: exitRx, rz: exitRz });
    }
  }

  for (const portal of openPortals) {
    const { pt, outX, outZ, rx, rz } = portal;
    const portalR = Math.max(2.6, pt.radius);
    const probeH1 = sampleTerrainHeight(terrain, pt.x + outX * (portalR * 1.4), pt.z + outZ * (portalR * 1.4));
    const probeH2 = sampleTerrainHeight(terrain, pt.x + outX * (portalR * 2.4), pt.z + outZ * (portalR * 2.4));
    const maxDeltaH = Math.max(Math.abs(effectiveFloorY - probeH1), Math.abs(effectiveFloorY - probeH2));
    const maxFwd = Math.max(portalR * 2.5 + 2.4, maxDeltaH * 2.4 + 3.2);
    const reach = maxFwd + 1.8;
    const minCol = Math.max(0, Math.floor(((pt.x - reach + worldRadius) / (2 * worldRadius)) * size));
    const maxCol = Math.min(size, Math.ceil(((pt.x + reach + worldRadius) / (2 * worldRadius)) * size));
    const minRow = Math.max(0, Math.floor(((pt.z - reach + worldRadius) / (2 * worldRadius)) * size));
    const maxRow = Math.min(size, Math.ceil(((pt.z + reach + worldRadius) / (2 * worldRadius)) * size));

    for (let row = minRow; row <= maxRow; row++) {
      for (let col = minCol; col <= maxCol; col++) {
        const vx = -worldRadius + col * step;
        const vz = -worldRadius + row * step;
        const dx = vx - pt.x;
        const dz = vz - pt.z;
        const fwd = dx * outX + dz * outZ;
        const absLat = Math.abs(dx * rx + dz * rz);

        // Grade a smooth U-shaped doorway bay & flared flanks so diagonal cliff slopes never form jagged steps
        if (fwd < -0.95 || fwd > maxFwd) continue;
        if (absLat > portalR * 1.55) continue;

        const idx = row * width + col;
        const curH = updatedHeights[idx];
        // Protect overhead mountain brow vertices behind the portal collar strictly above the tunnel arch
        const tLat = Math.min(0.99, absLat / Math.max(0.5, portalR));
        const archAtLat =
          effectiveFloorY + Math.pow(Math.sqrt(Math.max(0, 1 - tLat * tLat)), 0.82) * pt.height;
        if (absLat < portalR * 0.9 && fwd < -0.35 && curH >= archAtLat + 0.25) {
          continue;
        }

        const latBlend =
          absLat <= portalR * 0.9
            ? 1
            : quinticSmooth(1 - (absLat - portalR * 0.9) / Math.max(0.15, portalR * 0.65));
        // On outer shoulders (beyond 0.88 * portalR), ramp fwdBlend smoothly so diagonal cliff slopes never form jagged steps
        const flankFrac = Math.max(0, Math.min(1, (absLat - portalR * 0.88) / Math.max(0.2, portalR * 0.45)));
        const startFwdFull = -0.35 + flankFrac * 1.15;
        const startFwdFade = -0.95 + flankFrac * 0.65;
        const fwdInBlend =
          fwd >= startFwdFull
            ? 1
            : fwd <= startFwdFade
            ? 0
            : quinticSmooth((fwd - startFwdFade) / Math.max(0.15, startFwdFull - startFwdFade));
        const fwdOutBlend =
          fwd <= 1.35
            ? 1
            : quinticSmooth(1 - (fwd - 1.35) / Math.max(0.2, maxFwd - 1.35));

        const blend = latBlend * fwdInBlend * fwdOutBlend;
        if (blend > 0.01) {
          updatedHeights[idx] = curH + (effectiveFloorY - curH) * blend;
          if (blend > 0.42 && (updatedLayers[idx] === 6 || updatedLayers[idx] === 1 || updatedLayers[idx] === 0)) {
            updatedLayers[idx] = 2; // walkable rock approach sill
          }
        }
      }
    }
  }

  // Prune trees/rocks/custom scatter overlapping the carved doorway approach or low tunnel interior
  const prunedScatter =
    terrain.scatter && terrain.scatter.length > 0
      ? terrain.scatter.filter((item) => {
          const itemH = sampleTerrainHeight(terrain, item.x, item.z);
          for (const portal of openPortals) {
            const { pt, outX, outZ, rx, rz } = portal;
            const portalR = Math.max(2.6, pt.radius);
            const dx = item.x - pt.x;
            const dz = item.z - pt.z;
            const fwd = dx * outX + dz * outZ;
            const absLat = Math.abs(dx * rx + dz * rz);
            if (
              fwd >= -1.2 &&
              fwd <= portalR * 2.1 + 1.8 &&
              absLat <= portalR + 1.5 &&
              itemH <= effectiveFloorY + pt.height + 0.85
            ) {
              return false;
            }
          }
          for (let i = 0; i < activePts.length; i++) {
            const a = activePts[i];
            const b = activePts[Math.min(activePts.length - 1, i + 1)];
            const segDx = b.x - a.x;
            const segDz = b.z - a.z;
            const segLenSq = segDx * segDx + segDz * segDz;
            const t =
              segLenSq > 0.0004
                ? Math.max(0, Math.min(1, ((item.x - a.x) * segDx + (item.z - a.z) * segDz) / segLenSq))
                : 0;
            const px = a.x + segDx * t;
            const pz = a.z + segDz * t;
            const localR = a.radius + (b.radius - a.radius) * t;
            const localH = a.height + (b.height - a.height) * t;
            if (Math.hypot(item.x - px, item.z - pz) <= localR + 1.05 && itemH <= effectiveFloorY + localH + 0.85) {
              return false;
            }
          }
          return true;
        })
      : terrain.scatter;

  if (targetIdx >= 0) {
    const targetCave = { ...caves[targetIdx] };
    const extFloorY = targetCave.floorElevation ?? clampedFloorY;
    const makeNode = (pt: (typeof activePts)[number], idxSeed: number): CaveTunnelNode => ({
      id: uid(),
      x: pt.x,
      z: pt.z,
      floorY: extFloorY,
      radius: pt.radius,
      height: pt.height,
      moss: targetCave.mossDensity ?? 0.65,
      puddle: targetCave.puddleDensity ?? 0.45,
      grass: targetCave.grassDensity ?? 0.25,
      stalactites: targetCave.stalactiteDensity ?? 0.65,
      stalagmites: targetCave.stalagmiteDensity ?? 0.5,
      crystals: targetCave.crystalDensity ?? 0.45,
      hasDrips: targetCave.hasCeilingDrips !== false,
      hasBats: idxSeed % 3 === 0 && targetCave.hasHangingBats !== false,
      hasTorch: idxSeed % 3 === 1,
    });

    let existingNodes: CaveTunnelNode[];
    if (targetCave.tunnelNodes && targetCave.tunnelNodes.length > 0) {
      existingNodes = targetCave.tunnelNodes.map((n) => ({ ...n, floorY: n.floorY ?? extFloorY }));
      const firstNode = existingNodes[0];
      const lastNode = existingNodes[existingNodes.length - 1];
      const distStart = Math.hypot(mouthPt.x - firstNode.x, mouthPt.z - firstNode.z);
      const distEnd = Math.hypot(mouthPt.x - lastNode.x, mouthPt.z - lastNode.z);
      if (existingNodes.length >= 2 && distStart < distEnd) {
        // User started near the cave mouth: if dragging outward beyond mouth, prepend reversed points to extend mouth
        const secondNode = existingNodes[1];
        const inDx = secondNode.x - firstNode.x;
        const inDz = secondNode.z - firstNode.z;
        const strokeDx = terminusPt.x - mouthPt.x;
        const strokeDz = terminusPt.z - mouthPt.z;
        const outwardExtend = strokeDx * inDx + strokeDz * inDz < 0;
        if (outwardExtend) {
          const toPrepend: CaveTunnelNode[] = [];
          for (let i = activePts.length - 1; i >= 0; i--) {
            if (existingNodes.length + toPrepend.length >= 160) break;
            const pt = activePts[i];
            const nextAnchor = toPrepend.length > 0 ? toPrepend[toPrepend.length - 1] : firstNode;
            if (Math.hypot(pt.x - nextAnchor.x, pt.z - nextAnchor.z) < 0.45) continue;
            toPrepend.push(makeNode(pt, toPrepend.length));
          }
          existingNodes = [...toPrepend.reverse(), ...existingNodes];
          targetCave.x = existingNodes[0].x;
          targetCave.z = existingNodes[0].z;
          if (existingNodes.length > 1) {
            targetCave.rotation = Number(
              Math.atan2(
                existingNodes[0].x - existingNodes[1].x,
                existingNodes[0].z - existingNodes[1].z
              ).toFixed(3)
            );
          }
        } else {
          // Dragged inward along existing mouth -> append from last node only if termini actually reach deeper
          const lastDist = Math.hypot(terminusPt.x - lastNode.x, terminusPt.z - lastNode.z);
          if (lastDist > 0.75) {
            for (let i = 0; i < activePts.length; i++) {
              if (existingNodes.length >= 160) break;
              const pt = activePts[i];
              const tail = existingNodes[existingNodes.length - 1];
              if (Math.hypot(pt.x - tail.x, pt.z - tail.z) < 0.45) continue;
              // Skip leading points that overlap already-carved entrance region
              if (
                existingNodes.some((en) => Math.hypot(pt.x - en.x, pt.z - en.z) < Math.max(1.0, pt.radius * 0.4))
              ) {
                continue;
              }
              existingNodes.push(makeNode(pt, existingNodes.length));
            }
          }
        }
      } else {
        for (let i = 0; i < activePts.length; i++) {
          if (existingNodes.length >= 160) break;
          const pt = activePts[i];
          const last = existingNodes[existingNodes.length - 1];
          if (last && Math.hypot(pt.x - last.x, pt.z - last.z) < (i === 0 ? Math.max(1.2, pt.radius * 0.35) : 0.45)) {
            continue;
          }
          existingNodes.push(makeNode(pt, existingNodes.length));
        }
      }
    } else {
      // Upgrading a non-tunnel starter grotto into a tunnel: avoid prepending anchor ahead of mouthPt (which causes a hairpin fold)
      const gOutX = Math.sin(targetCave.rotation || 0);
      const gOutZ = Math.cos(targetCave.rotation || 0);
      const mouthAheadOfAnchor = (mouthPt.x - targetCave.x) * gOutX + (mouthPt.z - targetCave.z) * gOutZ > 0.6;
      if (activePts.length >= 2 && mouthAheadOfAnchor) {
        existingNodes = activePts.map((pt, idx) => makeNode(pt, idx));
        targetCave.x = existingNodes[0].x;
        targetCave.z = existingNodes[0].z;
        targetCave.rotation = Number(
          Math.atan2(
            existingNodes[0].x - existingNodes[1].x,
            existingNodes[0].z - existingNodes[1].z
          ).toFixed(3)
        );
      } else {
        existingNodes = [
          {
            id: uid(),
            x: targetCave.x,
            z: targetCave.z,
            floorY: extFloorY,
            radius: Math.max(3.2, 4.0 * (targetCave.scale || 1)),
            height: 4.4,
            moss: targetCave.mossDensity ?? 0.65,
            puddle: targetCave.puddleDensity ?? 0.45,
            grass: targetCave.grassDensity ?? 0.25,
            stalactites: targetCave.stalactiteDensity ?? 0.65,
            stalagmites: targetCave.stalagmiteDensity ?? 0.5,
            crystals: targetCave.crystalDensity ?? 0.45,
            hasDrips: targetCave.hasCeilingDrips !== false,
            hasBats: targetCave.hasHangingBats !== false,
            hasTorch: true,
          },
        ];
        for (let i = 0; i < activePts.length; i++) {
          if (existingNodes.length >= 160) break;
          const pt = activePts[i];
          const last = existingNodes[existingNodes.length - 1];
          if (last && Math.hypot(pt.x - last.x, pt.z - last.z) < (i === 0 ? Math.max(1.2, pt.radius * 0.35) : 0.45)) {
            continue;
          }
          existingNodes.push(makeNode(pt, existingNodes.length));
        }
      }
    }

    targetCave.floorElevation = extFloorY;
    targetCave.tunnelNodes = existingNodes;
    caves[targetIdx] = targetCave;
    return {
      terrain: {
        ...terrain,
        heights: updatedHeights,
        layers: updatedLayers,
        scatter: prunedScatter,
        caves,
        revision: terrain.revision + 1,
      },
      caveId: targetCave.id,
    };
  }

  // Create a brand new CaveGrotto oriented outward from the initial tunnel direction
  const p0 = activePts[0];
  const entranceRot = Math.atan2(inOutX, inOutZ);

  // Connect new cave tunnels directly to the active cave paint config & ecosystem defaults
  const winCfg =
    typeof window !== 'undefined'
      ? (window as unknown as { __makerCavePaintConfig?: Record<string, unknown> }).__makerCavePaintConfig
      : undefined;

  const prevCave = caves[caves.length - 1];
  const defaultMoss =
    typeof winCfg?.mossDensity === 'number'
      ? winCfg.mossDensity
      : (prevCave?.mossDensity ?? 0.65);
  const defaultPuddle =
    typeof winCfg?.puddleDensity === 'number'
      ? winCfg.puddleDensity
      : (prevCave?.puddleDensity ?? 0.45);
  const defaultGrass =
    typeof winCfg?.grassDensity === 'number'
      ? winCfg.grassDensity
      : (prevCave?.grassDensity ?? 0.25);
  const defaultStal =
    typeof winCfg?.stalactiteDensity === 'number'
      ? winCfg.stalactiteDensity
      : (prevCave?.stalactiteDensity ?? 0.65);
  const defaultStag =
    typeof winCfg?.stalagmiteDensity === 'number'
      ? winCfg.stalagmiteDensity
      : (prevCave?.stalagmiteDensity ?? 0.5);
  const defaultCrys =
    typeof winCfg?.crystalDensity === 'number'
      ? winCfg.crystalDensity
      : (prevCave?.crystalDensity ?? 0.45);
  const defaultCrystalColor =
    typeof winCfg?.crystalColor === 'string'
      ? winCfg.crystalColor
      : (prevCave?.crystalColor ?? '#67E8F9');
  const defaultDrips =
    typeof winCfg?.hasCeilingDrips === 'boolean'
      ? winCfg.hasCeilingDrips
      : (prevCave?.hasCeilingDrips !== false);
  const defaultDripRate =
    typeof winCfg?.dripRate === 'number'
      ? winCfg.dripRate
      : (prevCave?.dripRate ?? 0.6);
  const defaultBats =
    typeof winCfg?.hasHangingBats === 'boolean'
      ? winCfg.hasHangingBats
      : (prevCave?.hasHangingBats !== false);
  const defaultBatCount =
    typeof winCfg?.batCount === 'number'
      ? winCfg.batCount
      : (prevCave?.batCount ?? 6);
  const defaultBatRadius =
    typeof winCfg?.batScareRadius === 'number'
      ? winCfg.batScareRadius
      : (prevCave?.batScareRadius ?? 6.5);
  const defaultTorches =
    typeof winCfg?.torchCount === 'number'
      ? winCfg.torchCount
      : (prevCave?.torchCount ?? 3);

  const newNodes: CaveTunnelNode[] = activePts.map((pt, idx) => ({
    id: uid(),
    x: pt.x,
    z: pt.z,
    floorY: clampedFloorY,
    radius: pt.radius,
    height: pt.height,
    moss: defaultMoss,
    puddle: defaultPuddle,
    grass: defaultGrass,
    stalactites: defaultStal,
    stalagmites: defaultStag,
    crystals: defaultCrys,
    hasDrips: defaultDrips && idx % 2 === 0,
    hasBats: defaultBats && idx > 0 && idx % 3 === 0,
    hasTorch: defaultTorches > 0 && idx % Math.max(2, Math.floor(6 / Math.max(1, defaultTorches))) === 1,
  }));

  const newCave = normalizeCaveGrotto(
    {
      id: uid(),
      x: p0.x,
      z: p0.z,
      floorElevation: clampedFloorY,
      rotation: Number(entranceRot.toFixed(3)),
      scale: Number(Math.max(0.95, Math.min(2.0, p0.radius / 3.6)).toFixed(2)),
      mossDensity: defaultMoss,
      puddleDensity: defaultPuddle,
      grassDensity: defaultGrass,
      stalactiteDensity: defaultStal,
      stalagmiteDensity: defaultStag,
      crystalDensity: defaultCrys,
      crystalColor: defaultCrystalColor,
      hasCeilingDrips: defaultDrips,
      dripRate: defaultDripRate,
      hasHangingBats: defaultBats,
      batCount: defaultBatCount,
      batScareRadius: defaultBatRadius,
      torchCount: defaultTorches,
      tunnelNodes: newNodes,
    },
    caves.length
  );

  if (caves.length < 32) {
    caves.push(newCave);
  } else {
    caves[caves.length - 1] = newCave;
  }

  return {
    terrain: {
      ...terrain,
      heights: updatedHeights,
      layers: updatedLayers,
      scatter: prunedScatter,
      caves,
      revision: terrain.revision + 1,
    },
    caveId: newCave.id,
  };
}

/**
 * Automatically applies organic multi-form weathering across hills, mountain cliffs, riverbanks,
 * and cave sides based on local slope, elevation, and distance to water or caves.
 */
export function applySlopeAutoWeathering(
  rawTerrain: TerrainData,
  degree = 0.72
): TerrainData {
  const terrain = ensureUpgradedTerrain(rawTerrain);
  const size = terrain.size;
  const width = size + 1;
  const worldRadius = getTerrainRadius(terrain);
  const step = (2 * worldRadius) / size;
  const cellCount = width * width;
  const existing =
    terrain.weathering && terrain.weathering.length === cellCount
      ? terrain.weathering
      : null;
  const nextWeather = new Array<number>(cellCount);
  const caves = terrain.caves ?? [];
  const scale = Math.max(0.15, Math.min(1.25, degree));

  for (let row = 0; row < width; row++) {
    const rUp = Math.max(0, row - 1);
    const rDn = Math.min(size, row + 1);
    const vz = -worldRadius + row * step;
    for (let col = 0; col < width; col++) {
      const cLt = Math.max(0, col - 1);
      const cRt = Math.min(size, col + 1);
      const vx = -worldRadius + col * step;
      const idx = row * width + col;
      const h = terrain.heights[idx];

      const gx = (terrain.heights[row * width + cRt] - terrain.heights[row * width + cLt]) / (2 * step);
      const gz = (terrain.heights[rDn * width + col] - terrain.heights[rUp * width + col]) / (2 * step);
      const slope = Math.min(1, Math.hypot(gx, gz) * 0.85);
      const patch = (organicMossPatch(vx * 1.4, vz * 1.4) + 1) * 0.5;
      const rDist = IslandRiver.distanceTo(vx, vz);

      let nearCave = 0;
      for (let ci = 0; ci < caves.length; ci++) {
        const cd = Math.hypot(vx - caves[ci].x, vz - caves[ci].z);
        if (cd < 16) {
          nearCave = Math.max(nearCave, 1 - cd / 16);
        }
      }

      const prev = existing ? unpackTerrainWeathering(existing[idx]) : { moss: 0, cracks: 0, scorch: 0, mud: 0, frost: 0 };

      // Steep cliff faces, ridges & cave surrounds get fractured stone cracks
      const cliffCracks =
        slope > 0.28 || nearCave > 0.15 || h > 6.5
          ? Math.min(0.9, ((slope - 0.2) * 0.85 + nearCave * 0.55 + Math.max(0, h - 6.5) * 0.04) * (0.55 + patch * 0.55) * scale)
          : 0;

      // Damp riverbanks, cave approaches & shaded lower slopes gather moss
      const bankMoss =
        h > IslandTerrain.waterLevel + 0.1 && (rDist < 9.5 || nearCave > 0.2 || (slope > 0.18 && slope < 0.58 && patch > 0.45))
          ? Math.min(0.85, (Math.max(0, 1 - rDist / 10) * 0.55 + nearCave * 0.45 + patch * 0.35) * scale)
          : 0;

      // Wet mud along low shorelines and river edges
      const shoreMud =
        h >= IslandTerrain.waterLevel - 0.35 && h <= IslandTerrain.waterLevel + 1.15 && (rDist < 7.5 || patch > 0.42)
          ? Math.min(0.75, (0.45 + patch * 0.4) * scale)
          : 0;

      // High-altitude frost on tall mountain summits
      const peakFrost = h > 10.5 ? Math.min(0.85, ((h - 10.5) / 6.5) * (0.65 + patch * 0.35) * scale) : 0;

      nextWeather[idx] = packTerrainWeathering(
        Math.max(prev.moss, bankMoss),
        Math.max(prev.cracks, cliffCracks),
        prev.scorch,
        Math.max(prev.mud, shoreMud),
        Math.max(prev.frost, peakFrost)
      );
    }
  }

  return {
    ...terrain,
    weathering: nextWeather,
    revision: terrain.revision + 1,
  };
}

export function clearTerrainWeathering(rawTerrain: TerrainData): TerrainData {
  const terrain = ensureUpgradedTerrain(rawTerrain);
  if (!terrain.weathering) return terrain;
  return {
    ...terrain,
    weathering: undefined,
    revision: terrain.revision + 1,
  };
}

export function clearSelectedTextureMask(rawTerrain: TerrainData): TerrainData {
  const terrain = ensureUpgradedTerrain(rawTerrain);
  const paletteCfg = resolveTexturePaletteSettings(terrain.texturePaletteSettings);
  return {
    ...terrain,
    selectedTextureMask: undefined,
    selectedTextureBaselineHeights: undefined,
    selectedTextureBaselineLayers: undefined,
    selectedTextureBaselineWeathering: undefined,
    selectedTextureBaselineMask: undefined,
    selectedTextureBaselinePaintedMask: undefined,
    texturePaletteSettings: {
      ...paletteCfg,
      selectedElevationOffset: 0,
      selectedTopElevationOffset: 0,
      selectedBottomElevationOffset: 0,
      selectedEdgeBlend: 0,
    },
    revision: terrain.revision + 1,
  };
}

export function selectAllTickedTextureCells(
  rawTerrain: TerrainData,
  overrideTicked?: Partial<Record<TerrainTextureSlotId, boolean>>
): TerrainData {
  const terrain = ensureUpgradedTerrain(rawTerrain);
  const size = terrain.size;
  const width = size + 1;
  const cellCount = width * width;
  const paletteCfg = resolveTexturePaletteSettings(terrain.texturePaletteSettings);
  const ticked = overrideTicked ?? paletteCfg.tickedTextures;
  const nextMask = new Array<number>(cellCount).fill(0);

  for (let idx = 0; idx < cellCount; idx++) {
    if (doesCellMatchTickedTextures(terrain, idx, ticked, null)) {
      nextMask[idx] = 1.0;
    }
  }

  return {
    ...terrain,
    selectedTextureMask: nextMask,
    selectedTextureBaselineHeights: undefined,
    selectedTextureBaselineLayers: [...terrain.layers],
    selectedTextureBaselineWeathering:
      terrain.weathering && terrain.weathering.length === cellCount
        ? [...terrain.weathering]
        : new Array<number>(cellCount).fill(0),
    selectedTextureBaselineMask: [...nextMask],
    selectedTextureBaselinePaintedMask: ensurePaintedTextureMask(terrain),
    texturePaletteSettings: {
      ...paletteCfg,
      tickedTextures: ticked,
      selectedElevationOffset: 0,
      selectedTopElevationOffset: 0,
      selectedBottomElevationOffset: 0,
      selectedEdgeBlend: 0,
    },
    revision: terrain.revision + 1,
  };
}

const SLOT_TO_LAYER_IDS: Record<TerrainTextureSlotId, number[]> = {
  grass: [0, 9],
  sand: [1],
  rocks: [2],
  snow: [3],
  moss: [4],
  pebbles: [5],
  dirt: [6],
  leaves: [7],
  soil: [8],
  cracks: [],
};

const LAYER_TO_PRIMARY_SLOT: Record<number, TerrainTextureSlotId> = {
  0: 'grass',
  1: 'sand',
  2: 'rocks',
  3: 'snow',
  4: 'moss',
  5: 'pebbles',
  6: 'dirt',
  7: 'leaves',
  8: 'soil',
  9: 'grass',
};

const SOFT_FLOOR_SLOTS = new Set<TerrainTextureSlotId>([
  'grass',
  'leaves',
  'soil',
  'sand',
  'dirt',
]);

const DELIBERATE_FEATURE_LAYERS = new Set<number>([1, 3, 5, 7, 8]);

/**
 * Non-destructively adjusts the altitude of all orange-highlighted painted textures (`selectedTextureMask`)
 * along the terrain/mountain slopes without modifying `terrain.heights` or `terrain.mountainConfig`:
 * - `selectedElevationOffset` (-4.0m .. +4.0m): moves ONLY the highlighted texture(s) up or down the slope
 * - `selectedEdgeBlend` (0 = crisp lip .. 1 = wide blurred feather into surrounding terrain)
 * - `selectedEnvironmentGuard` (0..1 protects competing neighbor textures, steep cliffs, and water edges)
 */
export function applySelectedTextureElevation(
  rawTerrain: TerrainData,
  patch: Partial<
    Pick<
      TerrainTexturePaletteSettings,
      | 'selectedElevationOffset'
      | 'selectedTopElevationOffset'
      | 'selectedBottomElevationOffset'
      | 'selectedEdgeBlend'
      | 'selectedEnvironmentGuard'
    >
  >
): TerrainData {
  const terrain = ensureUpgradedTerrain(rawTerrain);
  const size = terrain.size;
  const width = size + 1;
  const cellCount = width * width;
  const worldRadius = getTerrainRadius(terrain);
  const step = (2 * worldRadius) / size;

  const prevCfg = resolveTexturePaletteSettings(terrain.texturePaletteSettings);
  const nextCfg: TerrainTexturePaletteSettings = {
    ...prevCfg,
    ...patch,
  };

  const baseMask =
    terrain.selectedTextureBaselineMask &&
    terrain.selectedTextureBaselineMask.length === cellCount
      ? terrain.selectedTextureBaselineMask
      : terrain.selectedTextureMask;

  if (!baseMask || baseMask.length !== cellCount || !baseMask.some((v) => v > 0.001)) {
    return {
      ...terrain,
      texturePaletteSettings: nextCfg,
      revision: terrain.revision + 1,
    };
  }

  const baseLayers =
    terrain.selectedTextureBaselineLayers &&
    terrain.selectedTextureBaselineLayers.length === cellCount
      ? terrain.selectedTextureBaselineLayers
      : terrain.layers;

  const hasBaseWeather =
    Boolean(
      terrain.selectedTextureBaselineWeathering &&
        terrain.selectedTextureBaselineWeathering.length === cellCount
    ) || Boolean(terrain.weathering && terrain.weathering.length === cellCount);

  const baseWeather =
    terrain.selectedTextureBaselineWeathering &&
    terrain.selectedTextureBaselineWeathering.length === cellCount
      ? terrain.selectedTextureBaselineWeathering
      : terrain.weathering && terrain.weathering.length === cellCount
      ? terrain.weathering
      : new Array<number>(cellCount).fill(0);

  const basePaintedMask =
    terrain.selectedTextureBaselinePaintedMask &&
    terrain.selectedTextureBaselinePaintedMask.length === cellCount
      ? terrain.selectedTextureBaselinePaintedMask
      : ensurePaintedTextureMask(terrain);

  const baseOffset = Math.max(-120, Math.min(120, nextCfg.selectedElevationOffset));
  const topOffset = Math.max(-120, Math.min(120, nextCfg.selectedTopElevationOffset));
  const bottomOffset = Math.max(-120, Math.min(120, nextCfg.selectedBottomElevationOffset));
  const edgeBlend = Math.max(0, Math.min(1, nextCfg.selectedEdgeBlend));
  const hasAltitudeShift =
    Math.abs(baseOffset) >= 0.01 ||
    Math.abs(topOffset) >= 0.01 ||
    Math.abs(bottomOffset) >= 0.01;

  // At zero offset across all elevation sliders AND zero shape smoothing, restore exact baseline cleanly.
  if (!hasAltitudeShift && edgeBlend <= 0.01) {
    return {
      ...terrain,
      layers: [...baseLayers],
      paintedTextureMask: [...basePaintedMask],
      ...(hasBaseWeather ? { weathering: [...baseWeather] } : {}),
      selectedTextureMask: [...baseMask],
      selectedTextureBaselineLayers: [...baseLayers],
      selectedTextureBaselineWeathering: [...baseWeather],
      selectedTextureBaselineMask: [...baseMask],
      selectedTextureBaselinePaintedMask: [...basePaintedMask],
      texturePaletteSettings: nextCfg,
      revision: terrain.revision + 1,
    };
  }

  // Determine which texture slots are participating in this highlight
  let activeSlots = (Object.keys(nextCfg.tickedTextures) as TerrainTextureSlotId[]).filter((k) =>
    Boolean(nextCfg.tickedTextures[k])
  );
  if (activeSlots.length === 0) {
    const slotCounts: Partial<Record<TerrainTextureSlotId, number>> = {};
    for (let i = 0; i < cellCount; i++) {
      if ((baseMask[i] ?? 0) <= 0.02) continue;
      const bw = unpackTerrainWeathering(baseWeather[i] ?? 0);
      if (bw.cracks >= 0.14) slotCounts.cracks = (slotCounts.cracks ?? 0) + 1;
      if (bw.moss >= 0.15) slotCounts.moss = (slotCounts.moss ?? 0) + 1;
      const slot = LAYER_TO_PRIMARY_SLOT[baseLayers[i] ?? 6];
      if (slot) slotCounts[slot] = (slotCounts[slot] ?? 0) + 1;
    }
    let bestSlot: TerrainTextureSlotId = 'snow';
    let bestCount = -1;
    for (const [k, v] of Object.entries(slotCounts) as [TerrainTextureSlotId, number][]) {
      if (v > bestCount) {
        bestCount = v;
        bestSlot = k;
      }
    }
    activeSlots = [bestSlot];
  }

  const activeLayerIds = new Set<number>();
  let tracksCracks = false;
  let tracksWeatherMoss = false;
  for (const s of activeSlots) {
    for (const lid of SLOT_TO_LAYER_IDS[s]) {
      activeLayerIds.add(lid);
    }
    if (s === 'cracks') tracksCracks = true;
    if (s === 'moss') tracksWeatherMoss = true;
  }

  const cellMatchesActive = (idx: number): boolean => {
    const lv = baseLayers[idx] ?? 6;
    if (activeLayerIds.has(lv)) return true;
    if (tracksCracks || tracksWeatherMoss) {
      const bw = unpackTerrainWeathering(baseWeather[idx] ?? 0);
      if (tracksCracks && bw.cracks >= 0.14) return true;
      if (tracksWeatherMoss && bw.moss >= 0.15) return true;
    }
    return false;
  };

  // Bounding box & elevation band around highlighted cells + generous padding for slope projection
  const heights = terrain.heights; // STRICTLY READ-ONLY
  let minRow = size;
  let maxRow = 0;
  let minCol = size;
  let maxCol = 0;
  let baseMinH = Infinity;
  let baseMaxH = -Infinity;
  for (let r = 0; r <= size; r++) {
    const rowOff = r * width;
    for (let c = 0; c <= size; c++) {
      const idx = rowOff + c;
      if ((baseMask[idx] ?? 0) > 0.02) {
        if (r < minRow) minRow = r;
        if (r > maxRow) maxRow = r;
        if (c < minCol) minCol = c;
        if (c > maxCol) maxCol = c;
        const ch = heights[idx] ?? 1.15;
        if (ch < baseMinH) baseMinH = ch;
        if (ch > baseMaxH) baseMaxH = ch;
      }
    }
  }

  const maxAbsOffset = Math.max(
    Math.abs(baseOffset),
    Math.abs(baseOffset + topOffset),
    Math.abs(baseOffset + bottomOffset)
  );
  const smoothPadCells = Math.ceil(edgeBlend * 14 + 6);
  const padCells = Math.min(
    size,
    Math.max(14, smoothPadCells, Math.ceil((maxAbsOffset * 10 + 10) / Math.max(0.25, step)))
  );
  const bMinR = Math.max(0, minRow - padCells);
  const bMaxR = Math.min(size, maxRow + padCells);
  const bMinC = Math.max(0, minCol - padCells);
  const bMaxC = Math.min(size, maxCol + padCells);

  let localMinH = Infinity;
  let localMaxH = -Infinity;
  for (let r = bMinR; r <= bMaxR; r++) {
    const rowOff = r * width;
    for (let c = bMinC; c <= bMaxC; c++) {
      const h = heights[rowOff + c] ?? 1.15;
      if (h < localMinH) localMinH = h;
      if (h > localMaxH) localMaxH = h;
    }
  }

  const canWalkSlope = hasAltitudeShift && localMaxH - localMinH >= 0.12;

  // Completely flat terrain with no shape smoothing has nothing to change; restore baseline cleanly.
  if (!canWalkSlope && edgeBlend <= 0.01) {
    return {
      ...terrain,
      layers: [...baseLayers],
      paintedTextureMask: [...basePaintedMask],
      ...(hasBaseWeather ? { weathering: [...baseWeather] } : {}),
      selectedTextureMask: [...baseMask],
      selectedTextureBaselineLayers: [...baseLayers],
      selectedTextureBaselineWeathering: [...baseWeather],
      selectedTextureBaselineMask: [...baseMask],
      selectedTextureBaselinePaintedMask: [...basePaintedMask],
      texturePaletteSettings: nextCfg,
      revision: terrain.revision + 1,
    };
  }

  // Two-pass 3x3 smoothed heightfield for macro gradient direction so walks never snag in 1-cell noise
  const bboxW = bMaxC - bMinC + 1;
  const bboxH = bMaxR - bMinR + 1;
  const smoothA = new Float32Array(bboxW * bboxH);
  const smoothB = new Float32Array(bboxW * bboxH);
  for (let r = bMinR; r <= bMaxR; r++) {
    const br = r - bMinR;
    for (let c = bMinC; c <= bMaxC; c++) {
      smoothA[br * bboxW + (c - bMinC)] = heights[r * width + c] ?? 1.15;
    }
  }
  const blurPass = (src: Float32Array, dst: Float32Array) => {
    for (let br = 0; br < bboxH; br++) {
      const rUp = Math.max(0, br - 1);
      const rDn = Math.min(bboxH - 1, br + 1);
      for (let bc = 0; bc < bboxW; bc++) {
        const cLt = Math.max(0, bc - 1);
        const cRt = Math.min(bboxW - 1, bc + 1);
        dst[br * bboxW + bc] =
          (src[br * bboxW + bc] * 4 +
            (src[br * bboxW + cLt] +
              src[br * bboxW + cRt] +
              src[rUp * bboxW + bc] +
              src[rDn * bboxW + bc]) *
              2 +
            src[rUp * bboxW + cLt] +
            src[rUp * bboxW + cRt] +
            src[rDn * bboxW + cLt] +
            src[rDn * bboxW + cRt]) /
          16;
      }
    }
  };
  blurPass(smoothA, smoothB);
  blurPass(smoothB, smoothA);

  const sampleBilinearGrid = (arr: ArrayLike<number>, gc: number, gr: number): number => {
    const cg = Math.max(0, Math.min(size, gc));
    const rg = Math.max(0, Math.min(size, gr));
    const c0 = Math.floor(cg);
    const r0 = Math.floor(rg);
    const c1 = Math.min(size, c0 + 1);
    const r1 = Math.min(size, r0 + 1);
    const tx = cg - c0;
    const tz = rg - r0;
    const v00 = arr[r0 * width + c0] ?? 0;
    const v10 = arr[r0 * width + c1] ?? 0;
    const v01 = arr[r1 * width + c0] ?? 0;
    const v11 = arr[r1 * width + c1] ?? 0;
    return (v00 + (v10 - v00) * tx) * (1 - tz) + (v01 + (v11 - v01) * tx) * tz;
  };

  const sampleSmooth = (gc: number, gr: number): number => {
    const cg = Math.max(0, Math.min(bboxW - 1, gc - bMinC));
    const rg = Math.max(0, Math.min(bboxH - 1, gr - bMinR));
    const c0 = Math.floor(cg);
    const r0 = Math.floor(rg);
    const c1 = Math.min(bboxW - 1, c0 + 1);
    const r1 = Math.min(bboxH - 1, r0 + 1);
    const tx = cg - c0;
    const tz = rg - r0;
    const v00 = smoothA[r0 * bboxW + c0];
    const v10 = smoothA[r0 * bboxW + c1];
    const v01 = smoothA[r1 * bboxW + c0];
    const v11 = smoothA[r1 * bboxW + c1];
    return (v00 + (v10 - v00) * tx) * (1 - tz) + (v01 + (v11 - v01) * tx) * tz;
  };

  // Compute underlay layers for highlighted cells that get uncovered when shifted away.
  // Multi-source BFS inward from surrounding non-selected cells restores the natural terrain underneath (e.g. Rock/Grass under Snow).
  const underlay = new Int16Array(cellCount).fill(-1);
  const bfsQueue = new Int32Array(bboxW * bboxH);
  let qHead = 0;
  let qTail = 0;

  for (let r = bMinR; r <= bMaxR; r++) {
    const rowOff = r * width;
    for (let c = bMinC; c <= bMaxC; c++) {
      const idx = rowOff + c;
      if ((baseMask[idx] ?? 0) <= 0.02 && !activeLayerIds.has(baseLayers[idx] ?? 6)) {
        underlay[idx] = baseLayers[idx] ?? 6;
        bfsQueue[qTail++] = idx;
      }
    }
  }

  while (qHead < qTail) {
    const cur = bfsQueue[qHead++];
    const cr = Math.floor(cur / width);
    const cc = cur - cr * width;
    const ul = underlay[cur];
    const neighbors = [
      cr > bMinR ? cur - width : -1,
      cr < bMaxR ? cur + width : -1,
      cc > bMinC ? cur - 1 : -1,
      cc < bMaxC ? cur + 1 : -1,
    ];
    for (let k = 0; k < 4; k++) {
      const nb = neighbors[k];
      if (nb >= 0 && underlay[nb] === -1) {
        underlay[nb] = ul;
        bfsQueue[qTail++] = nb;
      }
    }
  }

  // Fallback underlay if the entire bbox belonged to the selected texture
  for (let r = bMinR; r <= bMaxR; r++) {
    const rowOff = r * width;
    for (let c = bMinC; c <= bMaxC; c++) {
      const idx = rowOff + c;
      if (underlay[idx] !== -1) continue;
      const h = heights[idx] ?? 1.15;
      if (h <= IslandTerrain.waterLevel + 0.55 && !activeLayerIds.has(1)) {
        underlay[idx] = 1;
      } else if (h >= 5.5 && !activeLayerIds.has(2)) {
        underlay[idx] = 2;
      } else if (!activeLayerIds.has(0)) {
        underlay[idx] = 0;
      } else if (!activeLayerIds.has(6)) {
        underlay[idx] = 6;
      } else {
        underlay[idx] = 2;
      }
    }
  }

  const pickNearestMatchedSource = (sx: number, sz: number): number => {
    const c0 = Math.max(0, Math.min(size, Math.floor(sx)));
    const r0 = Math.max(0, Math.min(size, Math.floor(sz)));
    const c1 = Math.min(size, c0 + 1);
    const r1 = Math.min(size, r0 + 1);
    const candidates = [
      r0 * width + c0,
      r0 * width + c1,
      r1 * width + c0,
      r1 * width + c1,
    ];
    let bestIdx = -1;
    let bestScore = -Infinity;
    for (let k = 0; k < candidates.length; k++) {
      const ci = candidates[k];
      const cm = baseMask[ci] ?? 0;
      if (cm <= 0.02 || !cellMatchesActive(ci)) continue;
      const cr = Math.floor(ci / width);
      const cc = ci - cr * width;
      const dist = Math.hypot(cc - sx, cr - sz);
      const score = cm * 2.0 - dist;
      if (score > bestScore) {
        bestScore = score;
        bestIdx = ci;
      }
    }
    if (bestIdx >= 0) return bestIdx;
    // Slight 1-cell fallback radius for soft mask fringes
    const rc = Math.round(sz);
    const cc = Math.round(sx);
    for (let dr = -1; dr <= 1; dr++) {
      const nr = Math.max(0, Math.min(size, rc + dr));
      for (let dc = -1; dc <= 1; dc++) {
        const nc = Math.max(0, Math.min(size, cc + dc));
        const ni = nr * width + nc;
        if ((baseMask[ni] ?? 0) > 0.02 && cellMatchesActive(ni)) {
          return ni;
        }
      }
    }
    return -1;
  };

  const nextLayers = [...baseLayers];
  const nextWeather = [...baseWeather];
  const nextMask = new Array<number>(cellCount).fill(0);
  const nextPaintedMask = [...basePaintedMask];

  // First, clear shifted texture presence at originally selected cells; cells that remain
  // covered at the new offset will be re-populated below.
  for (let r = bMinR; r <= bMaxR; r++) {
    const rowOff = r * width;
    for (let c = bMinC; c <= bMaxC; c++) {
      const idx = rowOff + c;
      if ((baseMask[idx] ?? 0) <= 0.02) continue;
      if (activeLayerIds.has(baseLayers[idx] ?? 6)) {
        nextLayers[idx] = underlay[idx];
        const ul = underlay[idx];
        nextPaintedMask[idx] =
          ul === (terrain.freeformWorld ? 6 : 0) || ul === 1 ? 0 : nextPaintedMask[idx];
      }
      if (tracksCracks || (tracksWeatherMoss && baseLayers[idx] !== 4)) {
        const curW = unpackTerrainWeathering(nextWeather[idx] ?? 0);
        nextWeather[idx] = packTerrainWeathering(
          tracksWeatherMoss && baseLayers[idx] !== 4 ? 0 : curW.moss,
          tracksCracks ? 0 : curW.cracks,
          curW.scorch,
          curW.mud,
          curW.frost
        );
      }
    }
  }

  const guard = Math.max(0, Math.min(1, nextCfg.selectedEnvironmentGuard));
  const hasIndependentEdgeOffsets =
    Math.abs(topOffset) >= 0.01 || Math.abs(bottomOffset) >= 0.01;
  const newMinH = baseMinH + baseOffset + bottomOffset;
  const newMaxH = baseMaxH + baseOffset + topOffset;
  const newSpan = newMaxH - newMinH;
  const walkStepCells = 0.45;
  const maxWalkSteps = Math.min(300, Math.max(48, padCells * 2));

  // Step 1: Build the projected (altitude-shifted or baseline) shape mask and source-cell map over the bbox
  const projectedMask = new Float32Array(bboxW * bboxH);
  const projectedSrcIdx = new Int32Array(bboxW * bboxH).fill(-1);

  if (canWalkSlope && newSpan > 0.02) {
    for (let row = bMinR; row <= bMaxR; row++) {
      const rowOff = row * width;
      const brOff = (row - bMinR) * bboxW;
      for (let col = bMinC; col <= bMaxC; col++) {
        const idx = rowOff + col;
        const h0 = heights[idx] ?? 1.15;

        if (hasIndependentEdgeOffsets && (h0 < newMinH - 0.04 || h0 > newMaxH + 0.04)) {
          continue;
        }

        let hTarget: number;
        if (hasIndependentEdgeOffsets) {
          const u = Math.max(0, Math.min(1, (h0 - newMinH) / newSpan));
          hTarget = baseMinH + u * (baseMaxH - baseMinH);
        } else {
          hTarget = h0 - baseOffset;
        }

        const cellWalkDir = hTarget < h0 ? -1 : 1;
        if (cellWalkDir < 0 && hTarget < localMinH - 0.01) continue;

        let gc = col;
        let gr = row;
        let prevGc = gc;
        let prevGr = gr;
        let hc = h0;
        let prevH = h0;
        let foundCrossing = false;
        let srcX = gc;
        let srcZ = gr;

        for (let s = 0; s <= maxWalkSteps; s++) {
          hc = sampleBilinearGrid(heights, gc, gr);
          if (
            (s === 0 && Math.abs(hc - hTarget) <= 1e-4) ||
            (cellWalkDir < 0 ? hc <= hTarget : hc >= hTarget)
          ) {
            if (s === 0) {
              srcX = gc;
              srcZ = gr;
            } else {
              const denom = cellWalkDir < 0 ? prevH - hc : hc - prevH;
              const numer = cellWalkDir < 0 ? prevH - hTarget : hTarget - prevH;
              const t = denom > 1e-5 ? Math.max(0, Math.min(1, numer / denom)) : 1;
              srcX = prevGc + (gc - prevGc) * t;
              srcZ = prevGr + (gr - prevGr) * t;
            }
            foundCrossing = true;
            break;
          }

          let gx = (sampleSmooth(gc + 0.75, gr) - sampleSmooth(gc - 0.75, gr)) / 1.5;
          let gz = (sampleSmooth(gc, gr + 0.75) - sampleSmooth(gc, gr - 0.75)) / 1.5;
          let gLen = Math.hypot(gx, gz);
          if (gLen < 0.015) {
            gx = (sampleSmooth(gc + 2.0, gr) - sampleSmooth(gc - 2.0, gr)) / 4.0;
            gz = (sampleSmooth(gc, gr + 2.0) - sampleSmooth(gc, gr - 2.0)) / 4.0;
            gLen = Math.hypot(gx, gz);
          }
          if (gLen < 0.012) {
            break;
          }

          prevGc = gc;
          prevGr = gr;
          prevH = hc;
          gc = Math.max(bMinC, Math.min(bMaxC, gc + (cellWalkDir * gx * walkStepCells) / gLen));
          gr = Math.max(bMinR, Math.min(bMaxR, gr + (cellWalkDir * gz * walkStepCells) / gLen));
        }

        let rawM = 0;
        let sourceIdx = -1;
        if (foundCrossing) {
          rawM = sampleBilinearGrid(baseMask, srcX, srcZ);
          if (rawM > 0.02) {
            sourceIdx = pickNearestMatchedSource(srcX, srcZ);
          }
        } else if (cellWalkDir > 0 && h0 <= newMaxH + 0.04) {
          // Walking uphill reached a mountain summit peak before hitting hTarget:
          // keep the peak cap covered if the summit itself was highlighted and remains below newMaxH.
          const mEnd = sampleBilinearGrid(baseMask, gc, gr);
          if (mEnd > 0.2 && hc >= h0 - 0.05) {
            rawM = mEnd;
            sourceIdx = pickNearestMatchedSource(gc, gr);
          }
        }

        if (rawM > 0.02 && sourceIdx >= 0) {
          const bi = brOff + (col - bMinC);
          projectedMask[bi] = rawM;
          projectedSrcIdx[bi] = sourceIdx;
        }
      }
    }
  } else if (!hasAltitudeShift) {
    // Zero altitude offset: start from the baseline highlighted shape directly so shape smoothing works everywhere
    for (let row = bMinR; row <= bMaxR; row++) {
      const rowOff = row * width;
      const brOff = (row - bMinR) * bboxW;
      for (let col = bMinC; col <= bMaxC; col++) {
        const idx = rowOff + col;
        const bm = baseMask[idx] ?? 0;
        if (bm > 0.02 && cellMatchesActive(idx)) {
          const bi = brOff + (col - bMinC);
          projectedMask[bi] = bm;
          projectedSrcIdx[bi] = idx;
        }
      }
    }
  }

  // Step 2: Iterative separable Gaussian silhouette smoothing (rounds blocky corners & staircases into smooth curves)
  let smoothedMask: Float32Array = projectedMask;
  let isoThresh = 0.42;

  if (edgeBlend > 0.01) {
    // Propagate nearest matched source cell outward across bbox via BFS so newly smoothed curved corners inherit the right texture
    let sqHead = 0;
    let sqTail = 0;
    for (let bi = 0; bi < bboxW * bboxH; bi++) {
      if (projectedSrcIdx[bi] >= 0) {
        bfsQueue[sqTail++] = bi;
      }
    }
    while (sqHead < sqTail) {
      const curBi = bfsQueue[sqHead++];
      const curSrc = projectedSrcIdx[curBi];
      const br = Math.floor(curBi / bboxW);
      const bc = curBi - br * bboxW;
      if (br > 0 && projectedSrcIdx[curBi - bboxW] === -1) {
        projectedSrcIdx[curBi - bboxW] = curSrc;
        bfsQueue[sqTail++] = curBi - bboxW;
      }
      if (br + 1 < bboxH && projectedSrcIdx[curBi + bboxW] === -1) {
        projectedSrcIdx[curBi + bboxW] = curSrc;
        bfsQueue[sqTail++] = curBi + bboxW;
      }
      if (bc > 0 && projectedSrcIdx[curBi - 1] === -1) {
        projectedSrcIdx[curBi - 1] = curSrc;
        bfsQueue[sqTail++] = curBi - 1;
      }
      if (bc + 1 < bboxW && projectedSrcIdx[curBi + 1] === -1) {
        projectedSrcIdx[curBi + 1] = curSrc;
        bfsQueue[sqTail++] = curBi + 1;
      }
    }

    // Measure original area so level-set contour smoothing preserves thin strokes without shrinking them away
    let origArea = 0;
    for (let bi = 0; bi < bboxW * bboxH; bi++) {
      origArea += projectedMask[bi];
    }

    // Separable 1D [1, 2, 1]/4 Gaussian blur passes (1..22 passes -> sigma up to ~3.3 cells)
    const maskA = new Float32Array(projectedMask);
    const maskB = new Float32Array(bboxW * bboxH);
    const blurPasses = Math.max(1, Math.round(edgeBlend * edgeBlend * 18 + edgeBlend * 4));
    for (let pass = 0; pass < blurPasses; pass++) {
      // Horizontal pass: maskA -> maskB
      for (let br = 0; br < bboxH; br++) {
        const off = br * bboxW;
        for (let bc = 0; bc < bboxW; bc++) {
          const l = bc > 0 ? maskA[off + bc - 1] : 0;
          const m = maskA[off + bc];
          const r = bc + 1 < bboxW ? maskA[off + bc + 1] : 0;
          maskB[off + bc] = (l + m * 2 + r) * 0.25;
        }
      }
      // Vertical pass: maskB -> maskA
      for (let br = 0; br < bboxH; br++) {
        const off = br * bboxW;
        const upOff = br > 0 ? off - bboxW : -1;
        const dnOff = br + 1 < bboxH ? off + bboxW : -1;
        for (let bc = 0; bc < bboxW; bc++) {
          const u = upOff >= 0 ? maskB[upOff + bc] : 0;
          const m = maskB[off + bc];
          const d = dnOff >= 0 ? maskB[dnOff + bc] : 0;
          maskA[off + bc] = (u + m * 2 + d) * 0.25;
        }
      }
    }
    smoothedMask = maskA;

    // Area-preserving iso-contour threshold via binary search (rounds blocky corners symmetrically)
    if (origArea > 0.5) {
      let lo = 0.14;
      let hi = 0.62;
      for (let iter = 0; iter < 10; iter++) {
        const mid = (lo + hi) * 0.5;
        let cnt = 0;
        for (let bi = 0; bi < bboxW * bboxH; bi++) {
          if (smoothedMask[bi] >= mid) cnt++;
        }
        if (cnt > origArea) {
          lo = mid;
        } else {
          hi = mid;
        }
      }
      isoThresh = (lo + hi) * 0.5;
    }
  }

  // Step 3: Write smoothed curved texture layers, weathering, and soft contoured orange highlight mask
  const halfBand = edgeBlend <= 0.01 ? 0.02 : 0.06 + edgeBlend * 0.22;

  for (let row = bMinR; row <= bMaxR; row++) {
    const rowOff = row * width;
    const brOff = (row - bMinR) * bboxW;
    for (let col = bMinC; col <= bMaxC; col++) {
      const idx = rowOff + col;
      const bi = brOff + (col - bMinC);
      const sv = smoothedMask[bi];
      const sourceIdx = projectedSrcIdx[bi];
      if (sourceIdx < 0 || sv <= 0.005) continue;

      let highlightM: number;
      if (edgeBlend <= 0.01) {
        highlightM = sv >= 0.42 ? 1.0 : 0.0;
      } else {
        const u = (sv - (isoThresh - halfBand)) / (2 * halfBand);
        highlightM = u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u);
      }
      const insideLayer = edgeBlend <= 0.01 ? sv >= 0.42 : sv >= isoThresh;
      if (highlightM <= 0.02 && !insideLayer) continue;

      const h0 = heights[idx] ?? 1.15;
      const srcLayer = baseLayers[sourceIdx] ?? 6;
      const srcPrimarySlot =
        tracksCracks && unpackTerrainWeathering(baseWeather[sourceIdx] ?? 0).cracks >= 0.14
          ? 'cracks'
          : LAYER_TO_PRIMARY_SLOT[srcLayer] ?? activeSlots[0];

      // Apply Neighbor & Environment Guard on newly reached destination cells
      let guardMul = 1.0;
      const wasOriginallySelected = (baseMask[idx] ?? 0) > 0.05;
      if (guard > 0.02 && !wasOriginallySelected) {
        // 1. Water edge guard (protect shorelines for non-sand/pebble textures)
        if (
          srcPrimarySlot !== 'sand' &&
          srcPrimarySlot !== 'pebbles' &&
          h0 <= IslandTerrain.waterLevel + 0.12 + guard * 0.35
        ) {
          guardMul *= Math.max(0, 1 - guard * 1.2);
        }
        // 2. Steep cliff guard for soft floor textures
        if (SOFT_FLOOR_SLOTS.has(srcPrimarySlot)) {
          const cLt = Math.max(0, col - 1);
          const cRt = Math.min(size, col + 1);
          const rUp = Math.max(0, row - 1);
          const rDn = Math.min(size, row + 1);
          const sgx =
            ((heights[row * width + cRt] ?? h0) - (heights[row * width + cLt] ?? h0)) /
            (2 * step);
          const sgz =
            ((heights[rDn * width + col] ?? h0) - (heights[rUp * width + col] ?? h0)) /
            (2 * step);
          const slope = Math.hypot(sgx, sgz);
          if (slope > 0.92 - guard * 0.32) {
            guardMul *= Math.max(0, 1 - guard * 1.2);
          }
        }
        // 3. Competing deliberate painted neighbor guard
        const destLayer = baseLayers[idx] ?? 6;
        if (
          guard >= 0.3 &&
          !activeLayerIds.has(destLayer) &&
          DELIBERATE_FEATURE_LAYERS.has(destLayer) &&
          sv < 0.35 + guard * 0.45
        ) {
          guardMul = 0;
        }
      }

      if (guardMul <= 0.05) continue;

      const finalHighlightM = highlightM * guardMul;
      if (finalHighlightM > 0.02) {
        nextMask[idx] = Math.min(1, Math.max(nextMask[idx], finalHighlightM));
      }

      if (insideLayer && guardMul >= 0.45) {
        if (activeLayerIds.has(srcLayer)) {
          nextLayers[idx] = srcLayer;
          nextPaintedMask[idx] = 1;
        }

        if (tracksCracks || tracksWeatherMoss) {
          const srcW = unpackTerrainWeathering(baseWeather[sourceIdx] ?? 0);
          const dstW = unpackTerrainWeathering(nextWeather[idx] ?? 0);
          const weatherStrength = Math.max(0.5, finalHighlightM);
          const nextCracks =
            tracksCracks && srcW.cracks >= 0.14
              ? Math.max(dstW.cracks, Math.min(1, srcW.cracks * weatherStrength))
              : dstW.cracks;
          const nextMoss =
            tracksWeatherMoss && srcLayer !== 4 && srcW.moss >= 0.15
              ? Math.max(dstW.moss, Math.min(1, srcW.moss * weatherStrength))
              : dstW.moss;
          if (nextCracks !== dstW.cracks || nextMoss !== dstW.moss) {
            nextWeather[idx] = packTerrainWeathering(
              nextMoss,
              nextCracks,
              dstW.scorch,
              dstW.mud,
              dstW.frost
            );
          }
        }
      }
    }
  }

  return {
    ...terrain,
    layers: nextLayers,
    paintedTextureMask: nextPaintedMask,
    ...(hasBaseWeather || tracksCracks || tracksWeatherMoss
      ? { weathering: nextWeather }
      : {}),
    selectedTextureMask: nextMask,
    selectedTextureBaselineLayers: [...baseLayers],
    selectedTextureBaselineWeathering: [...baseWeather],
    selectedTextureBaselineMask: [...baseMask],
    selectedTextureBaselinePaintedMask: [...basePaintedMask],
    texturePaletteSettings: nextCfg,
    revision: terrain.revision + 1,
  };
}


export type Overview2DBrushId =
  | 'terrain'
  | 'coniferWoods'
  | 'deciduousWoods'
  | 'bushes'
  | 'wildflowers'
  | 'plants'
  | 'rocks'
  | 'hills'
  | 'beaches'
  | 'lakes'
  | 'rivers'
  | 'caves'
  | 'roads'
  | 'erase';

export function apply2DOverviewBrushStroke(
  rawTerrain: TerrainData,
  brushId: Overview2DBrushId,
  x: number,
  z: number,
  radius: number,
  density = 0.65,
  isStrokeStart = false
): TerrainData {
  const terrain = ensureUpgradedTerrain(rawTerrain);
  const size = terrain.size;
  const width = size + 1;
  const worldRadius = getTerrainRadius(terrain);
  const step = (2 * worldRadius) / size;
  const r = Math.max(2, radius);
  const minCol = Math.max(1, Math.floor(((x - r + worldRadius) / (2 * worldRadius)) * size) - 1);
  const maxCol = Math.min(size - 1, Math.ceil(((x + r + worldRadius) / (2 * worldRadius)) * size) + 1);
  const minRow = Math.max(1, Math.floor(((z - r + worldRadius) / (2 * worldRadius)) * size) - 1);
  const maxRow = Math.min(size - 1, Math.ceil(((z + r + worldRadius) / (2 * worldRadius)) * size) + 1);

  if (brushId === 'terrain') {
    const nextHeights = [...terrain.heights];
    const nextLayers = [...terrain.layers];
    for (let row = minRow; row <= maxRow; row++) {
      for (let col = minCol; col <= maxCol; col++) {
        const vx = -worldRadius + col * step;
        const vz = -worldRadius + row * step;
        const d = Math.hypot(vx - x, vz - z);
        if (d > r) continue;
        const idx = row * width + col;
        const soft = quinticSmooth(1 - d / r);
        const targetH = IslandTerrain.baseTop;
        if (nextHeights[idx] < targetH) {
          nextHeights[idx] = nextHeights[idx] + (targetH - nextHeights[idx]) * Math.min(1, soft * 0.92 + 0.12);
        }
        if (soft > 0.2 && nextHeights[idx] <= IslandTerrain.baseTop + 0.6) {
          nextLayers[idx] = nextHeights[idx] <= IslandTerrain.waterLevel + 0.45 ? 1 : 6;
        }
      }
    }
    return {
      ...terrain,
      heights: nextHeights,
      layers: nextLayers,
      freeformWorld: true,
      revision: terrain.revision + 1,
    };
  }

  if (brushId === 'hills') {
    return applyTerrainBrush(terrain, 'raiseGround', x, z, r, undefined, {
      strength: 0.45 + density * 0.85,
      falloff: 'smooth',
    });
  }
  if (brushId === 'beaches') {
    return applyTerrainBrush(terrain, 'paintSand', x, z, r);
  }
  if (brushId === 'caves') {
    if (!isStrokeStart) return terrain;
    return applyTerrainBrush(terrain, 'carveCave', x, z, Math.max(4.5, Math.min(10, r)));
  }

  if (brushId === 'lakes' || brushId === 'rivers') {
    const nextHeights = [...terrain.heights];
    const nextLayers = [...terrain.layers];
    const bedY = IslandTerrain.waterLevel - (brushId === 'lakes' ? 1.5 : 1.2);
    for (let row = minRow; row <= maxRow; row++) {
      for (let col = minCol; col <= maxCol; col++) {
        const vx = -worldRadius + col * step;
        const vz = -worldRadius + row * step;
        const d = Math.hypot(vx - x, vz - z);
        if (d > r) continue;
        const soft = quinticSmooth(1 - d / r);
        const idx = row * width + col;
        nextHeights[idx] = nextHeights[idx] * (1 - soft * 0.72) + bedY * (soft * 0.72);
        if (soft > 0.25) nextLayers[idx] = 1;
      }
    }
    const waterBodies = [...(terrain.waterBodies ?? createDefaultWaterBodies())];
    if (isStrokeStart && brushId === 'lakes') {
      const nearby = waterBodies.some(
        (wb) => wb.kind === 'lake' && Math.hypot(wb.center[0] - x, wb.center[1] - z) < r * 1.15
      );
      if (!nearby) {
        waterBodies.push({
          id: uid(),
          name: `Painted Lake ${waterBodies.length + 1}`,
          kind: 'lake',
          center: [x, z],
          radiusX: Math.max(6, r * 0.9),
          radiusZ: Math.max(6, r * 0.85),
          width: r * 1.2,
          waterLevelOffset: 0,
          waterColor: '#2E86AB',
          deepMurkColor: '#0C2D48',
          opacity: 0.86,
          depth: 2.3,
          foamAmount: 0.55,
          waveSpeed: 0.75,
          windRipple: 0.5,
          flowSpeed: 0.2,
          flowAngleDeg: 0,
          bankSlope: 0.6,
          bankSmoothness: 0.75,
          shoreNoise: 0.35,
        });
      }
    } else if (brushId === 'rivers') {
      let activeRiver = waterBodies.find((wb) => wb.id.startsWith('water-2d-river-'));
      if (isStrokeStart || !activeRiver) {
        activeRiver = {
          id: `water-2d-river-${uid()}`,
          name: `Painted Creek ${waterBodies.filter((w) => w.kind === 'river' || w.kind === 'stream').length + 1}`,
          kind: 'stream',
          center: [x, z],
          points: [[x, z]],
          radiusX: r,
          radiusZ: r,
          width: Math.max(3.2, r * 0.95),
          waterLevelOffset: 0,
          waterColor: '#2A9D8F',
          deepMurkColor: '#0E3E44',
          opacity: 0.84,
          depth: 1.5,
          foamAmount: 0.65,
          waveSpeed: 0.9,
          windRipple: 0.55,
          flowSpeed: 1.2,
          flowAngleDeg: 0,
          bankSlope: 0.5,
          bankSmoothness: 0.7,
          shoreNoise: 0.35,
        };
        waterBodies.push(activeRiver);
      } else {
        const pts = activeRiver.points ?? [activeRiver.center];
        const last = pts[pts.length - 1];
        if (!last || Math.hypot(last[0] - x, last[1] - z) >= 3.2) {
          const updatedPts: [number, number][] = [...pts, [x, z]];
          const idx = waterBodies.findIndex((w) => w.id === activeRiver!.id);
          if (idx >= 0) waterBodies[idx] = { ...activeRiver, points: updatedPts };
        }
      }
    }
    return {
      ...terrain,
      heights: nextHeights,
      layers: nextLayers,
      waterBodies,
      revision: terrain.revision + 1,
    };
  }

  if (brushId === 'roads') {
    const roadCfg = terrain.dirtAndRoadConfig ?? createDefaultDirtAndRoadConfig();
    const roads = [...(terrain.roads ?? [])];
    if (isStrokeStart || roads.length === 0) {
      roads.push({
        id: uid(),
        name: `Trail ${roads.length + 1}`,
        points: [[x, z]],
        width: Math.max(1.6, Math.min(6.0, r * 0.48)),
        recessDepth: roadCfg.defaultRoadRecess,
        bankSlopeAngle: roadCfg.defaultRoadBankAngle,
        edgeTransition: roadCfg.defaultRoadEdgeTransition,
        borderScatter: roadCfg.defaultBorderKind,
        borderDensity: roadCfg.defaultBorderDensity,
        borderRandomness: roadCfg.defaultBorderRandomness,
        borderCustomAssetId: roadCfg.defaultBorderAssetId,
      });
    } else {
      const lastRoad = roads[roads.length - 1];
      const prevPt = lastRoad.points[lastRoad.points.length - 1];
      if (!prevPt || Math.hypot(prevPt[0] - x, prevPt[1] - z) >= 2.5) {
        roads[roads.length - 1] = {
          ...lastRoad,
          points: [...lastRoad.points, [x, z]],
        };
      }
    }
    const painted = applyTerrainBrush(terrain, 'paintRoad', x, z, Math.max(2.2, r * 0.45), undefined, {
      strength: 0.9,
    });
    return { ...painted, roads };
  }

  if (brushId === 'erase') {
    const nextHeights = [...terrain.heights];
    const nextLayers = [...terrain.layers];
    for (let row = minRow; row <= maxRow; row++) {
      for (let col = minCol; col <= maxCol; col++) {
        const vx = -worldRadius + col * step;
        const vz = -worldRadius + row * step;
        const d = Math.hypot(vx - x, vz - z);
        if (d > r) continue;
        const soft = quinticSmooth(1 - d / r);
        const idx = row * width + col;
        nextHeights[idx] = nextHeights[idx] * (1 - soft * 0.55) + IslandTerrain.baseTop * (soft * 0.55);
        if (soft > 0.35) nextLayers[idx] = 0;
      }
    }
    const filteredScatter = terrain.scatter.filter((s) => Math.hypot(s.x - x, s.z - z) > r);
    const filteredCaves = (terrain.caves ?? []).filter((c) => Math.hypot(c.x - x, c.z - z) > r);
    return {
      ...terrain,
      heights: nextHeights,
      layers: nextLayers,
      scatter: filteredScatter,
      caves: filteredCaves,
      revision: terrain.revision + 1,
    };
  }

  if (brushId === 'rocks') {
    const rockCfg = terrain.floraScatterSettings?.rocks;
    const passes = Math.max(1, Math.round(density * 2));
    let cur = terrain;
    for (let p = 0; p < passes; p++) {
      cur = applyTerrainBrush(cur, 'scatterRock', x, z, r, undefined, {
        rockConfig: rockCfg,
      });
    }
    return cur;
  }

  // Resolve selected botanical variants from the Flora inspector for 2D Plants & Flowers brushes
  const defaultPlantSlots: [string, string, string, string] = [
    'plant:bananaClump',
    'plant:elephantEar',
    'plant:swordAgave',
    'plant:fairyLantern',
  ];
  const defaultFlowerSlots: [string, string, string, string] = [
    'flower:meadowBlossom',
    'flower:sunlitDaisy',
    'flower:violetOrchid',
    'flower:crimsonTulip',
  ];
  const resolveBotanicalPool = (mode: 'plants' | 'wildflowers'): string[] => {
    const fs = terrain.floraScatterSettings;
    if (mode === 'plants') {
      const slots = fs?.plantSlots ?? defaultPlantSlots;
      if (fs?.plantEnabledSlots) {
        const picked = slots.filter((_, idx) => fs.plantEnabledSlots?.[idx]);
        if (picked.length > 0) return picked;
      }
      if (fs && fs.plantPaintAll === false) {
        return [slots[Math.max(0, Math.min(3, fs.activePlantSlot ?? 0))] ?? slots[0]];
      }
      return [...slots];
    }
    const slots = fs?.flowerSlots ?? defaultFlowerSlots;
    if (fs?.flowerEnabledSlots) {
      const picked = slots.filter((_, idx) => fs.flowerEnabledSlots?.[idx]);
      if (picked.length > 0) return picked;
    }
    if (fs && fs.flowerPaintAll === false) {
      return [slots[Math.max(0, Math.min(3, fs.activeFlowerSlot ?? 0))] ?? slots[0]];
    }
    return [...slots];
  };

  const botanicalPool =
    brushId === 'plants' || brushId === 'wildflowers' ? resolveBotanicalPool(brushId) : null;

  // Generic botanical blocking brushes
  const fsTrees = terrain.floraScatterSettings?.trees;
  const isWoodBrush = brushId === 'coniferWoods' || brushId === 'deciduousWoods';
  const woodDensity = fsTrees?.density ?? 0.5;
  const woodRand = fsTrees?.randomness ?? 0.65;
  const woodGnarl = fsTrees?.gnarl ?? 0.25;
  const targetCount = Math.max(
    1,
    Math.round(
      density *
        (brushId === 'wildflowers'
          ? 7
          : brushId === 'plants'
          ? 5
          : isWoodBrush
          ? 1.5 + woodDensity * 6
          : 4)
    )
  );
  const minSpacing =
    brushId === 'wildflowers'
      ? 1.05
      : brushId === 'plants'
      ? 1.3
      : brushId === 'bushes'
      ? 1.8
      : isWoodBrush
      ? woodDensity < 0.5
        ? 4.8 - (woodDensity / 0.5) * 2.4
        : 2.4 - ((woodDensity - 0.5) / 0.5) * 1.35
      : 2.6;
  const nextScatter = [...terrain.scatter];
  for (let i = 0; i < targetCount; i++) {
    if (nextScatter.length >= 3600) break;
    const ang = Math.random() * Math.PI * 2;
    const dist = Math.sqrt(Math.random()) * r;
    const sx = x + Math.cos(ang) * dist;
    const sz = z + Math.sin(ang) * dist;
    if (
      terrain.freeformWorld
        ? Math.abs(sx) >= worldRadius * 0.96 || Math.abs(sz) >= worldRadius * 0.96
        : Math.hypot(sx, sz) >= worldRadius * 0.94
    ) {
      continue;
    }
    if (nextScatter.some((item) => Math.hypot(item.x - sx, item.z - sz) < minSpacing)) continue;
    let kind: ScatterItem['kind'] = 'oak';
    if (brushId === 'coniferWoods') kind = 'pine';
    else if (brushId === 'deciduousWoods') kind = Math.random() < 0.32 ? 'birch' : 'oak';
    else if (brushId === 'bushes') kind = Math.random() < 0.3 ? 'berryBush' : 'bush';
    else if (brushId === 'wildflowers') kind = 'flower';
    else if (brushId === 'plants') kind = 'plant';

    let customAssetId: string | undefined;
    let botanicalPresetId: string | undefined;
    if (botanicalPool && botanicalPool.length > 0) {
      const picked = botanicalPool[Math.floor(Math.random() * botanicalPool.length)];
      if (picked.startsWith('asset:')) {
        customAssetId = picked.slice('asset:'.length);
      } else {
        botanicalPresetId = picked;
      }
    }

    const isTreeKind = kind === 'pine' || kind === 'oak' || kind === 'birch';
    const treeSpread = 0.04 + woodRand * 0.98;
    const itemTreeGnarl = isTreeKind
      ? woodGnarl <= 0.05
        ? 0
        : Number(
            Math.max(0.08, Math.min(1, woodGnarl + (Math.random() - 0.5) * 0.42 * woodRand)).toFixed(
              2
            )
          )
      : undefined;

    nextScatter.push({
      id: uid(),
      kind,
      customAssetId,
      botanicalPresetId,
      ...(isTreeKind && fsTrees
        ? {
            treeGnarl: itemTreeGnarl,
            treeRandomness: Number(woodRand.toFixed(2)),
          }
        : {}),
      x: sx,
      z: sz,
      size:
        isTreeKind
          ? Number((1.12 + (Math.random() - 0.5) * treeSpread).toFixed(3))
          : kind === 'plant'
          ? 0.85 + Math.random() * 0.45
          : 0.78 + Math.random() * 0.48,
      rotation: Math.random() * Math.PI * 2,
    });
  }
  return { ...terrain, scatter: nextScatter, revision: terrain.revision + 1 };
}

export function selectAllGrassCells(rawTerrain: TerrainData): TerrainData {
  const terrain = ensureUpgradedTerrain(rawTerrain);
  const cellCount = (terrain.size + 1) * (terrain.size + 1);
  const nextMask = new Array<number>(cellCount).fill(0);
  for (let i = 0; i < cellCount; i++) {
    const l = terrain.layers[i] ?? 0;
    if (l === 0 || l === 4 || l === 9) {
      nextMask[i] = 1.0;
    }
  }
  return {
    ...terrain,
    selectedGrassMask: nextMask,
    selectedTextureMask: undefined,
    selectedWaterMask: undefined,
    revision: terrain.revision + 1,
  };
}

export function clearSelectedGrassMask(rawTerrain: TerrainData): TerrainData {
  const terrain = ensureUpgradedTerrain(rawTerrain);
  return {
    ...terrain,
    selectedGrassMask: undefined,
    revision: terrain.revision + 1,
  };
}

export function selectAllWaterCells(rawTerrain: TerrainData): TerrainData {
  const terrain = ensureUpgradedTerrain(rawTerrain);
  const cellCount = (terrain.size + 1) * (terrain.size + 1);
  const nextMask = new Array<number>(cellCount).fill(0);
  for (let i = 0; i < cellCount; i++) {
    const h = terrain.heights[i];
    if (h <= IslandTerrain.waterLevel + 0.85) {
      nextMask[i] = 1.0;
    }
  }
  const strokes = (terrain.paintedWaterStrokes ?? []).map((st) => ({
    ...st,
    highlighted: true,
  }));
  const waterBodies = (terrain.waterBodies ?? []).map((wb) => ({
    ...wb,
    highlighted: true,
  }));
  return {
    ...terrain,
    selectedWaterMask: nextMask,
    selectedTextureMask: undefined,
    selectedGrassMask: undefined,
    paintedWaterStrokes: strokes,
    waterBodies,
    revision: terrain.revision + 1,
  };
}

export function clearSelectedWaterMask(rawTerrain: TerrainData): TerrainData {
  const terrain = ensureUpgradedTerrain(rawTerrain);
  const strokes = (terrain.paintedWaterStrokes ?? []).map((st) => ({
    ...st,
    highlighted: false,
  }));
  const waterBodies = (terrain.waterBodies ?? []).map((wb) => ({
    ...wb,
    highlighted: false,
  }));
  return {
    ...terrain,
    selectedWaterMask: undefined,
    paintedWaterStrokes: strokes,
    waterBodies,
    revision: terrain.revision + 1,
  };
}




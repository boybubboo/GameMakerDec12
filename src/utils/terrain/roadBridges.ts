import type { CottagePieceId, PaintedRoadStroke, PlayerBuiltPiece, TerrainData } from '../../types/maker';
import { IslandTerrain, sampleTerrainHeight, uid } from './core';

export type BridgePieceKind =
  | 'ropeSlatBridge'
  | 'timberFootbridge'
  | 'stoneArchBridge'
  | 'coveredWoodBridge'
  | 'logCrossingBridge';

const BRIDGE_PIECE_IDS = new Set<string>([
  'coveredWoodBridge',
  'ropeSlatBridge',
  'stoneArchBridge',
  'timberFootbridge',
  'logCrossingBridge',
]);

/**
 * Creates a bridge PlayerBuiltPiece spanning directly between two tapped 3D world points (e.g., two elevated peaks or riverbanks).
 */
export function createBridgeBetweenPoints(
  p1: [number, number, number],
  p2: [number, number, number],
  pieceId: BridgePieceKind = 'ropeSlatBridge',
  customWidth?: number
): PlayerBuiltPiece | null {
  const dx = p2[0] - p1[0];
  const dz = p2[2] - p1[2];
  const spanDist = Math.hypot(dx, dz);
  if (spanDist < 1.5) return null;

  const midX = (p1[0] + p2[0]) * 0.5;
  const midY = (p1[1] + p2[1]) * 0.5;
  const midZ = (p1[2] + p2[2]) * 0.5;
  const rotDeg = (Math.atan2(dx, dz) * 180) / Math.PI;

  const maxLen = pieceId === 'ropeSlatBridge' ? 40.0 : pieceId === 'stoneArchBridge' ? 28.0 : 26.0;
  const minLen = 4.5;
  const bridgeLen = Math.max(minLen, Math.min(maxLen, spanDist + 1.2));

  const defaultW =
    pieceId === 'ropeSlatBridge'
      ? 2.6
      : pieceId === 'logCrossingBridge'
        ? 2.4
        : pieceId === 'timberFootbridge'
          ? 3.4
          : pieceId === 'stoneArchBridge'
            ? 4.0
            : 4.2;
  const bridgeW = customWidth ?? defaultW;

  const defaultH =
    pieceId === 'coveredWoodBridge'
      ? 4.1
      : pieceId === 'stoneArchBridge'
        ? 2.4
        : pieceId === 'ropeSlatBridge'
          ? 2.2
          : pieceId === 'timberFootbridge'
            ? 1.8
            : 1.35;

  const material: PlayerBuiltPiece['material'] =
    pieceId === 'ropeSlatBridge'
      ? 'weatheredSlats'
      : pieceId === 'stoneArchBridge'
        ? 'mossyFieldstone'
        : pieceId === 'coveredWoodBridge'
          ? 'cedarShingle'
          : pieceId === 'logCrossingBridge'
            ? 'roundLogs'
            : 'timberPlank';

  const stylePackId: PlayerBuiltPiece['stylePackId'] =
    pieceId === 'stoneArchBridge'
      ? 'storybookStone'
      : pieceId === 'ropeSlatBridge' || pieceId === 'logCrossingBridge'
        ? 'timberLodge'
        : 'woodlandCottage';

  return {
    id: `bridge_tap_${uid()}`,
    pieceId: pieceId as CottagePieceId,
    worldPos: [midX, midY, midZ],
    rotationDeg: rotDeg,
    scale: 1,
    material,
    stylePackId,
    variantSeed: (Math.floor(Math.abs(midX * 43 + midZ * 89)) % 997) + 1,
    placedAt: Date.now(),
    customDimensions: {
      width: Number(bridgeW.toFixed(2)),
      height: defaultH,
      length: Number(bridgeLen.toFixed(2)),
    },
  };
}

interface SampledRoadPoint {
  x: number;
  z: number;
  y: number;
  inWater: boolean;
  waterSurfaceY: number;
}

function resamplePolyline(points: [number, number][], step = 1.0): [number, number][] {
  if (points.length < 2) return points;
  const out: [number, number][] = [points[0]];
  let carry = 0;
  for (let i = 1; i < points.length; i++) {
    const [x0, z0] = points[i - 1];
    const [x1, z1] = points[i];
    const segLen = Math.hypot(x1 - x0, z1 - z0);
    if (segLen < 1e-4) continue;
    let d = step - carry;
    while (d <= segLen) {
      const t = d / segLen;
      out.push([x0 + (x1 - x0) * t, z0 + (z1 - z0) * t]);
      d += step;
    }
    carry = segLen - (d - step);
  }
  const last = points[points.length - 1];
  const tail = out[out.length - 1];
  if (Math.hypot(last[0] - tail[0], last[1] - tail[1]) > 0.25) {
    out.push(last);
  }
  return out;
}

function distToSegmentSq(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) return (px - ax) * (px - ax) + (pz - az) * (pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
  const cx = ax + dx * t;
  const cz = az + dz * t;
  return (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
}

function isPointInPaintedWater(
  terrain: TerrainData,
  x: number,
  z: number
): { hit: boolean; surfaceY: number } {
  const strokes = terrain.paintedWaterStrokes;
  if (!strokes || strokes.length === 0) {
    return { hit: false, surfaceY: IslandTerrain.waterLevel };
  }
  const defaultW = terrain.waterMakerConfig?.defaultWidth ?? 3.6;
  for (let s = 0; s < strokes.length; s++) {
    const st = strokes[s];
    const halfW = Math.max(1.2, defaultW * (st.widthScale ?? 1) * 0.55);
    const halfWSq = halfW * halfW;
    const pts = st.points;
    for (let i = 0; i < pts.length; i++) {
      if (i === 0) {
        const dx = x - pts[0][0];
        const dz = z - pts[0][1];
        if (dx * dx + dz * dz <= halfWSq) {
          return { hit: true, surfaceY: IslandTerrain.waterLevel };
        }
      } else {
        const dSq = distToSegmentSq(x, z, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
        if (dSq <= halfWSq) {
          return { hit: true, surfaceY: IslandTerrain.waterLevel };
        }
      }
    }
  }
  return { hit: false, surfaceY: IslandTerrain.waterLevel };
}

function hasNearbyBridge(
  existing: PlayerBuiltPiece[],
  x: number,
  z: number,
  minDist = 4.2
): boolean {
  const minDistSq = minDist * minDist;
  for (let i = 0; i < existing.length; i++) {
    const p = existing[i];
    if (!BRIDGE_PIECE_IDS.has(p.pieceId)) continue;
    const dx = p.worldPos[0] - x;
    const dz = p.worldPos[2] - z;
    if (dx * dx + dz * dz < minDistSq) return true;
  }
  return false;
}

/**
 * Inspects a drawn road/path stroke against terrain elevation and rivers/water channels.
 * - Crossing a river/water channel automatically creates a river bridge (timberFootbridge or stoneArchBridge).
 * - Crossing a valley/chasm between two elevated peaks automatically creates a rope-and-slat suspension bridge (ropeSlatBridge).
 * Returned pieces are standard PlayerBuiltPiece objects so they render in World Builder & Play Mode and can be edited in Building Maker.
 */
export function detectBridgesForRoadStroke(
  terrain: TerrainData,
  stroke: PaintedRoadStroke,
  existingPieces: PlayerBuiltPiece[]
): PlayerBuiltPiece[] {
  if (!stroke.points || stroke.points.length < 2) return [];

  const resampled = resamplePolyline(stroke.points, 1.0);
  if (resampled.length < 4) return [];

  const baseWaterY = IslandTerrain.waterLevel;
  const roadWidth = Math.max(
    2.2,
    (terrain.dirtAndRoadConfig?.defaultRoadWidth ?? 3.0) * (stroke.widthScale ?? 1.0)
  );

  const samples: SampledRoadPoint[] = resampled.map(([x, z]) => {
    const y = sampleTerrainHeight(terrain, x, z);
    const paintedWater = isPointInPaintedWater(terrain, x, z);
    const waterSurfaceY = paintedWater.hit ? paintedWater.surfaceY : baseWaterY;
    const inWater = paintedWater.hit || y <= baseWaterY + 0.08;
    return { x, z, y, inWater, waterSurfaceY };
  });

  const created: PlayerBuiltPiece[] = [];
  const allBridges: PlayerBuiltPiece[] = [...existingPieces];

  // 1) Detect river / water crossings (dry -> water -> dry)
  let i = 0;
  while (i < samples.length) {
    if (!samples[i].inWater) {
      i++;
      continue;
    }
    const enterIdx = i;
    let maxWaterY = samples[i].waterSurfaceY;
    while (i < samples.length && samples[i].inWater) {
      if (samples[i].waterSurfaceY > maxWaterY) maxWaterY = samples[i].waterSurfaceY;
      i++;
    }
    const exitIdx = i - 1;
    // Must have dry land on both sides of the river crossing
    if (enterIdx === 0 || exitIdx >= samples.length - 1) continue;

    const bankA = samples[Math.max(0, enterIdx - 1)];
    const bankB = samples[Math.min(samples.length - 1, exitIdx + 1)];
    const dx = bankB.x - bankA.x;
    const dz = bankB.z - bankA.z;
    const spanDist = Math.hypot(dx, dz);
    if (spanDist < 2.2) continue;

    const midX = (bankA.x + bankB.x) * 0.5;
    const midZ = (bankA.z + bankB.z) * 0.5;
    if (hasNearbyBridge(allBridges, midX, midZ, 4.2)) continue;

    const deckY = Math.max(maxWaterY + 0.35, Math.min(bankA.y, bankB.y) - 0.08);
    const rotDeg = (Math.atan2(dx, dz) * 180) / Math.PI;
    const bridgeLen = Math.max(5.5, Math.min(26.0, spanDist + 2.4));
    const bridgeW = Math.max(2.6, Math.min(5.2, roadWidth));
    const pieceId = roadWidth >= 4.2 ? 'stoneArchBridge' : 'timberFootbridge';

    const bridgePiece: PlayerBuiltPiece = {
      id: `bridge_river_${uid()}`,
      pieceId,
      worldPos: [midX, deckY, midZ],
      rotationDeg: rotDeg,
      scale: 1,
      material: pieceId === 'stoneArchBridge' ? 'mossyFieldstone' : 'timberPlank',
      stylePackId: pieceId === 'stoneArchBridge' ? 'storybookStone' : 'woodlandCottage',
      variantSeed: Math.floor(Math.abs(midX * 37 + midZ * 71)) % 997 + 1,
      placedAt: Date.now(),
      customDimensions: {
        width: Number(bridgeW.toFixed(2)),
        height: pieceId === 'stoneArchBridge' ? 2.4 : 1.8,
        length: Number(bridgeLen.toFixed(2)),
      },
    };
    created.push(bridgePiece);
    allBridges.push(bridgePiece);
  }

  // 2) Detect elevated peak-to-peak crossings -> Rope & Slat Suspension Bridge
  const minPeakHeight = baseWaterY + 2.0;
  const peakIndices: number[] = [];
  for (let idx = 0; idx < samples.length; idx++) {
    if (samples[idx].inWater) continue;
    const y = samples[idx].y;
    if (y < minPeakHeight) continue;
    const prevY = idx > 0 ? samples[idx - 1].y : y - 0.01;
    const nextY = idx < samples.length - 1 ? samples[idx + 1].y : y - 0.01;
    if (y >= prevY && y >= nextY) {
      // Avoid clustering adjacent peak indices within 3 samples
      if (peakIndices.length === 0 || idx - peakIndices[peakIndices.length - 1] >= 3) {
        peakIndices.push(idx);
      } else if (y > samples[peakIndices[peakIndices.length - 1]].y) {
        peakIndices[peakIndices.length - 1] = idx;
      }
    }
  }
  // Also consider stroke endpoints if they sit on elevated peaks
  if (
    !samples[0].inWater &&
    samples[0].y >= minPeakHeight &&
    (peakIndices.length === 0 || peakIndices[0] > 2)
  ) {
    peakIndices.unshift(0);
  }
  const lastIdx = samples.length - 1;
  if (
    !samples[lastIdx].inWater &&
    samples[lastIdx].y >= minPeakHeight &&
    (peakIndices.length === 0 || lastIdx - peakIndices[peakIndices.length - 1] > 2)
  ) {
    peakIndices.push(lastIdx);
  }

  for (let p = 0; p < peakIndices.length - 1; p++) {
    const idxA = peakIndices[p];
    const idxB = peakIndices[p + 1];
    if (idxB - idxA < 4) continue;

    const ptA = samples[idxA];
    const ptB = samples[idxB];
    const dx = ptB.x - ptA.x;
    const dz = ptB.z - ptA.z;
    const spanDist = Math.hypot(dx, dz);
    if (spanDist < 4.5 || spanDist > 38.0) continue;

    // Peaks should be reasonably comparable in elevation for a walkable suspension bridge
    if (Math.abs(ptA.y - ptB.y) > Math.max(3.6, spanDist * 0.34)) continue;

    // Measure maximum chasm/valley drop below the chord connecting peak A and peak B
    let maxDrop = 0;
    for (let k = idxA + 1; k < idxB; k++) {
      const t = (k - idxA) / (idxB - idxA);
      const chordY = ptA.y + (ptB.y - ptA.y) * t;
      const drop = chordY - samples[k].y;
      if (drop > maxDrop) maxDrop = drop;
    }
    if (maxDrop < 1.65) continue;

    const midX = (ptA.x + ptB.x) * 0.5;
    const midZ = (ptA.z + ptB.z) * 0.5;
    if (hasNearbyBridge(allBridges, midX, midZ, 4.5)) continue;

    const midY = (ptA.y + ptB.y) * 0.5;
    const rotDeg = (Math.atan2(dx, dz) * 180) / Math.PI;
    const bridgeLen = Math.max(5.5, Math.min(40.0, spanDist + 1.2));
    const bridgeW = Math.max(2.2, Math.min(3.8, roadWidth * 0.85));

    const ropeBridge: PlayerBuiltPiece = {
      id: `bridge_rope_${uid()}`,
      pieceId: 'ropeSlatBridge',
      worldPos: [midX, midY, midZ],
      rotationDeg: rotDeg,
      scale: 1,
      material: 'weatheredSlats',
      stylePackId: 'timberLodge',
      variantSeed: Math.floor(Math.abs(midX * 41 + midZ * 83)) % 997 + 1,
      placedAt: Date.now(),
      customDimensions: {
        width: Number(bridgeW.toFixed(2)),
        height: 2.2,
        length: Number(bridgeLen.toFixed(2)),
      },
    };
    created.push(ropeBridge);
    allBridges.push(ropeBridge);
  }

  return created;
}

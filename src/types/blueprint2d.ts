import type { AiBuildingBlueprint, AiBuildingWingSpec } from '../ai/buildingMakerAi';

export type BlueprintFloorId = 'basement' | 'floor1' | 'floor2' | 'floor3';

export type BlueprintToolId =
  | 'room'
  | 'wall'
  | 'tower'
  | 'door'
  | 'window'
  | 'stairsSpiral'
  | 'stairsStraight'
  | 'water'
  | 'bridge'
  | 'freestyle'
  | 'label'
  | 'erase';

export interface BlueprintRoomRect {
  id: string;
  floor: BlueprintFloorId;
  /** Grid coordinates (1 grid cell = 2.0 meters!) */
  gx: number;
  gz: number;
  gw: number;
  gd: number;
  label?: string;
}

export interface BlueprintWallLine {
  id: string;
  floor: BlueprintFloorId;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
}

export interface BlueprintTowerCircle {
  id: string;
  floor: BlueprintFloorId;
  gx: number;
  gz: number;
  /** Radius in grid cells (0.6..2.5 -> 1.2m..5m) */
  radiusCells: number;
  label?: string;
}

export interface BlueprintOpeningMarker {
  id: string;
  floor: BlueprintFloorId;
  kind: 'door' | 'window';
  gx: number;
  gz: number;
  orientation: 'horizontal' | 'vertical';
}

export interface BlueprintStairMarker {
  id: string;
  floor: BlueprintFloorId;
  style: 'spiral' | 'straight';
  gx: number;
  gz: number;
}

export interface BlueprintWaterZone {
  id: string;
  gx: number;
  gz: number;
  gw: number;
  gd: number;
}

export interface BlueprintBridgeSpan {
  id: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
}

export interface BlueprintFreestylePath {
  id: string;
  floor: BlueprintFloorId;
  points: [number, number][];
}

export interface BlueprintLabelTag {
  id: string;
  floor: BlueprintFloorId;
  gx: number;
  gz: number;
  text: string;
}

export interface Blueprint2DDocument {
  title: string;
  /** World meters per grid cell (2.0m = exact Building Maker wall module!) */
  cellMeters: number;
  rooms: BlueprintRoomRect[];
  walls: BlueprintWallLine[];
  towers: BlueprintTowerCircle[];
  openings: BlueprintOpeningMarker[];
  stairs: BlueprintStairMarker[];
  waterZones: BlueprintWaterZone[];
  bridges: BlueprintBridgeSpan[];
  freestylePaths: BlueprintFreestylePath[];
  labels: BlueprintLabelTag[];
}

export interface Blueprint2DStats {
  totalSqM: number;
  totalSqFt: number;
  roomCount: number;
  towerCount: number;
  doorCount: number;
  windowCount: number;
  stairCount: number;
  hasMoatOrWater: boolean;
  hasBridge: boolean;
  hasDungeon: boolean;
  floorsUsed: BlueprintFloorId[];
  roomLabels: string[];
  summaryText: string;
}

export function createEmptyBlueprint2D(title = 'My Blueprint'): Blueprint2DDocument {
  return {
    title,
    cellMeters: 2.0,
    rooms: [],
    walls: [],
    towers: [],
    openings: [],
    stairs: [],
    waterZones: [],
    bridges: [],
    freestylePaths: [],
    labels: [],
  };
}

export function computeBlueprint2DStats(doc: Blueprint2DDocument): Blueprint2DStats {
  const cellAreaM2 = doc.cellMeters * doc.cellMeters;
  let totalSqM = 0;
  const floorSet = new Set<BlueprintFloorId>();
  const labelList: string[] = [];

  for (const r of doc.rooms) {
    totalSqM += Math.abs(r.gw * r.gd) * cellAreaM2;
    floorSet.add(r.floor);
    if (r.label) labelList.push(r.label);
  }
  for (const t of doc.towers) {
    totalSqM += Math.PI * (t.radiusCells * doc.cellMeters) ** 2;
    floorSet.add(t.floor);
    if (t.label) labelList.push(t.label);
  }
  for (const l of doc.labels) {
    floorSet.add(l.floor);
    if (l.text) labelList.push(l.text);
  }
  for (const s of doc.stairs) floorSet.add(s.floor);

  const totalSqFt = Math.round(totalSqM * 10.7639);
  const doorCount = doc.openings.filter((o) => o.kind === 'door').length;
  const windowCount = doc.openings.filter((o) => o.kind === 'window').length;
  const hasMoatOrWater = doc.waterZones.length > 0;
  const hasBridge = doc.bridges.length > 0;
  const hasDungeon = floorSet.has('basement');

  const parts = [
    `${totalSqFt.toLocaleString()} sq ft (${Math.round(totalSqM)} m²)`,
    `${doc.rooms.length} room${doc.rooms.length === 1 ? '' : 's'}`,
    doc.towers.length > 0 ? `${doc.towers.length} tower${doc.towers.length === 1 ? '' : 's'}` : null,
    `${doorCount} door${doorCount === 1 ? '' : 's'}`,
    `${windowCount} window${windowCount === 1 ? '' : 's'}`,
    doc.stairs.length > 0 ? `${doc.stairs.length} staircase${doc.stairs.length === 1 ? '' : 's'}` : null,
    hasDungeon ? 'underground dungeon' : null,
    hasMoatOrWater ? 'water/moat' : null,
    hasBridge ? 'bridge' : null,
  ].filter(Boolean);

  return {
    totalSqM: Math.round(totalSqM),
    totalSqFt,
    roomCount: doc.rooms.length,
    towerCount: doc.towers.length,
    doorCount,
    windowCount,
    stairCount: doc.stairs.length,
    hasMoatOrWater,
    hasBridge,
    hasDungeon,
    floorsUsed: Array.from(floorSet),
    roomLabels: Array.from(new Set(labelList)),
    summaryText: parts.join(' • '),
  };
}

/**
 * Converts a drawn 2D Blueprint document into exact structural coordinates for our 3D compiler,
 * preserving the user's drawn rooms, sizes, towers, stairs, dungeon, moat, and bridges!
 */
export function blueprint2DToStructuralOverlay(
  doc: Blueprint2DDocument
): Partial<AiBuildingBlueprint> {
  const m = doc.cellMeters;
  // Center the blueprint around its bounding box center so it spawns right in front of the player
  const xs: number[] = [];
  const zs: number[] = [];
  for (const r of doc.rooms) {
    xs.push(r.gx, r.gx + r.gw);
    zs.push(r.gz, r.gz + r.gd);
  }
  for (const t of doc.towers) {
    xs.push(t.gx - t.radiusCells, t.gx + t.radiusCells);
    zs.push(t.gz - t.radiusCells, t.gz + t.radiusCells);
  }
  const cx = xs.length > 0 ? (Math.min(...xs) + Math.max(...xs)) * 0.5 : 0;
  const cz = zs.length > 0 ? (Math.min(...zs) + Math.max(...zs)) * 0.5 : 0;

  // Group above-ground rooms into wings (counting how many upper floors overlap each floor1 room)
  const floor1Rooms = doc.rooms.filter((r) => r.floor === 'floor1');
  const upperRooms = doc.rooms.filter((r) => r.floor === 'floor2' || r.floor === 'floor3');
  const dungeonRooms = doc.rooms.filter((r) => r.floor === 'basement');

  const wings: AiBuildingWingSpec[] = floor1Rooms.map((r, idx) => {
    const rcx = r.gx + r.gw * 0.5;
    const rcz = r.gz + r.gd * 0.5;
    let stories = 1;
    if (
      upperRooms.some(
        (u) =>
          u.floor === 'floor2' &&
          u.gx < r.gx + r.gw &&
          u.gx + u.gw > r.gx &&
          u.gz < r.gz + r.gd &&
          u.gz + u.gd > r.gz
      )
    ) {
      stories = 2;
    }
    if (
      upperRooms.some(
        (u) =>
          u.floor === 'floor3' &&
          u.gx < r.gx + r.gw &&
          u.gx + u.gw > r.gx &&
          u.gz < r.gz + r.gd &&
          u.gz + u.gd > r.gz
      )
    ) {
      stories = 3;
    }
    const lbl = (r.label ?? '').toLowerCase();
    const interiorRoom: AiBuildingWingSpec['interiorRoom'] = /throne|king|royal/.test(lbl)
      ? 'throneHall'
      : /tavern|bar|pub/.test(lbl)
        ? 'tavern'
        : /bakery|kitchen/.test(lbl)
          ? 'bakery'
          : /forge|blacksmith|armory|hangar/.test(lbl)
            ? 'armory'
            : /library|command|bridge|lab/.test(lbl)
              ? 'library'
              : /bed|quarters/.test(lbl)
                ? 'bedroom'
                : 'hearthRoom';

    return {
      id: r.id || `bp_wing_${idx}`,
      role: idx === 0 ? 'mainKeep' : 'sideWing',
      offsetX: Number(((rcx - cx) * m).toFixed(2)),
      offsetZ: Number(((rcz - cz) * m).toFixed(2)),
      widthTiles: Math.max(2, Math.min(8, Math.round(Math.abs(r.gw)))),
      depthTiles: Math.max(2, Math.min(7, Math.round(Math.abs(r.gd)))),
      stories,
      doorSide: 'front',
      doorStyle: 'arched',
      hasChimney: true,
      interiorRoom,
    };
  });

  const towers = doc.towers.map((t, idx) => ({
    id: t.id || `bp_tower_${idx}`,
    offsetX: Number(((t.gx - cx) * m).toFixed(2)),
    offsetZ: Number(((t.gz - cz) * m).toFixed(2)),
    radiusScale: Number(Math.max(1.0, Math.min(1.85, t.radiusCells * 1.15)).toFixed(2)),
    stories: t.floor === 'floor3' ? 4 : t.floor === 'floor2' ? 3 : 3,
    roofStyle: 'conicalSlate' as const,
  }));

  const stairs = doc.stairs.map((s, idx) => ({
    id: s.id || `bp_stair_${idx}`,
    style: s.style,
    offsetX: Number(((s.gx - cx) * m).toFixed(2)),
    offsetZ: Number(((s.gz - cz) * m).toFixed(2)),
    baseYOffset: s.floor === 'basement' ? -3.4 : 0,
    rise: s.style === 'spiral' ? 6.4 : 3.4,
    radius: 1.2,
  }));

  const undergroundChambers = dungeonRooms.map((d, idx) => ({
    id: d.id || `bp_dungeon_${idx}`,
    label: d.label || 'Underground Dungeon',
    offsetX: Number(((d.gx + d.gw * 0.5 - cx) * m).toFixed(2)),
    offsetZ: Number(((d.gz + d.gd * 0.5 - cz) * m).toFixed(2)),
    widthTiles: Math.max(2, Math.min(6, Math.round(Math.abs(d.gw)))),
    depthTiles: Math.max(2, Math.min(6, Math.round(Math.abs(d.gd)))),
    depthBelowFloor: 3.4,
    includeStairs: true,
  }));

  return {
    name: doc.title,
    ...(wings.length > 0 ? { wings } : {}),
    ...(towers.length > 0 ? { towers } : {}),
    ...(stairs.length > 0 ? { stairs } : {}),
    ...(undergroundChambers.length > 0 ? { undergroundChambers } : {}),
    site: {
      ...(doc.waterZones.length > 0 ? { moat: { enabled: true, width: 3.5, depth: 2.2, margin: 4.5 } } : {}),
      ...(doc.bridges.length > 0 ? { bridge: { enabled: true, style: 'drawbridge', width: 3.8 } } : {}),
    },
  };
}

/**
 * Fun, kid-friendly 1-click starter blueprints (Castle, Dungeon, Sci-Fi Spaceport, Cozy Cottage)
 * that can be freely modified on the 2D Blueprint Canvas.
 */
export const STARTER_BLUEPRINTS_2D: Record<
  'castle' | 'dungeon' | 'spaceport' | 'cottage',
  Blueprint2DDocument
> = {
  castle: {
    title: 'Grand Castle & Moat',
    cellMeters: 2.0,
    rooms: [
      { id: 'r1', floor: 'floor1', gx: -3, gz: -4, gw: 6, gd: 4, label: 'Throne Hall' },
      { id: 'r2', floor: 'floor2', gx: -3, gz: -4, gw: 6, gd: 4, label: 'Royal Chambers' },
      { id: 'r3', floor: 'basement', gx: -2, gz: -3, gw: 4, gd: 3, label: 'Dungeon' },
    ],
    walls: [],
    towers: [
      { id: 't1', floor: 'floor1', gx: -3.5, gz: -4, radiusCells: 1.2, label: 'NW Turret' },
      { id: 't2', floor: 'floor1', gx: 3.5, gz: -4, radiusCells: 1.2, label: 'NE Turret' },
      { id: 't3', floor: 'floor1', gx: -3.5, gz: 0, radiusCells: 1.1, label: 'SW Gate Tower' },
      { id: 't4', floor: 'floor1', gx: 3.5, gz: 0, radiusCells: 1.1, label: 'SE Gate Tower' },
    ],
    openings: [
      { id: 'o1', floor: 'floor1', kind: 'door', gx: 0, gz: 0, orientation: 'horizontal' },
      { id: 'o2', floor: 'floor1', kind: 'window', gx: -2, gz: 0, orientation: 'horizontal' },
      { id: 'o3', floor: 'floor1', kind: 'window', gx: 2, gz: 0, orientation: 'horizontal' },
    ],
    stairs: [
      { id: 's1', floor: 'floor1', style: 'spiral', gx: -3.5, gz: -4 },
      { id: 's2', floor: 'basement', style: 'straight', gx: 0, gz: -1 },
    ],
    waterZones: [{ id: 'w1', gx: -6, gz: 2, gw: 12, gd: 2 }],
    bridges: [{ id: 'b1', x1: 0, z1: 0, x2: 0, z2: 4.5 }],
    freestylePaths: [],
    labels: [
      { id: 'l1', floor: 'floor1', gx: 0, gz: -2, text: 'Throne & Red Carpet' },
    ],
  },
  dungeon: {
    title: 'Boss Trap Dungeon',
    cellMeters: 2.0,
    rooms: [
      { id: 'd1', floor: 'floor1', gx: -2, gz: 0, gw: 4, gd: 3, label: 'Guard Entry' },
      { id: 'd2', floor: 'basement', gx: -3, gz: -4, gw: 6, gd: 4, label: 'Boss Arena' },
      { id: 'd3', floor: 'basement', gx: 3, gz: -3, gw: 3, gd: 3, label: 'Treasure Vault' },
    ],
    walls: [],
    towers: [{ id: 'dt1', floor: 'floor1', gx: -2.5, gz: 0, radiusCells: 1.1, label: 'Watchtower' }],
    openings: [{ id: 'do1', floor: 'floor1', kind: 'door', gx: 0, gz: 3, orientation: 'horizontal' }],
    stairs: [{ id: 'ds1', floor: 'basement', style: 'spiral', gx: 0, gz: 0 }],
    waterZones: [],
    bridges: [],
    freestylePaths: [],
    labels: [{ id: 'dl1', floor: 'basement', gx: 0, gz: -2, text: 'Iron Cages & Torches' }],
  },
  spaceport: {
    title: 'Starforge Sci-Fi Spaceport',
    cellMeters: 2.0,
    rooms: [
      { id: 'sp1', floor: 'floor1', gx: -4, gz: -3, gw: 6, gd: 4, label: 'Starship Hangar' },
      { id: 'sp2', floor: 'floor2', gx: -4, gz: -3, gw: 4, gd: 3, label: 'Command Deck' },
      { id: 'sp3', floor: 'floor1', gx: 2, gz: -2, gw: 3, gd: 3, label: 'Airlock & Cargo' },
    ],
    walls: [],
    towers: [
      { id: 'spt1', floor: 'floor1', gx: -4.5, gz: -3, radiusCells: 1.3, label: 'Control Tower' },
      { id: 'spt2', floor: 'floor1', gx: 6.5, gz: 0, radiusCells: 1.8, label: 'Landing Pad' },
    ],
    openings: [
      { id: 'spo1', floor: 'floor1', kind: 'door', gx: -1, gz: 1, orientation: 'horizontal' },
      { id: 'spo2', floor: 'floor1', kind: 'window', gx: 3.5, gz: 1, orientation: 'horizontal' },
    ],
    stairs: [{ id: 'sps1', floor: 'floor1', style: 'spiral', gx: -4.5, gz: -3 }],
    waterZones: [],
    bridges: [{ id: 'spb1', x1: 5, z1: 0, x2: 6.5, z2: 0 }],
    freestylePaths: [],
    labels: [{ id: 'spl1', floor: 'floor1', gx: -1, gz: -1, text: 'Glowing Energy Core' }],
  },
  cottage: {
    title: 'Cozy Woodland Cottage',
    cellMeters: 2.0,
    rooms: [
      { id: 'c1', floor: 'floor1', gx: -2, gz: -2, gw: 4, gd: 3, label: 'Hearth Room' },
      { id: 'c2', floor: 'floor2', gx: -2, gz: -2, gw: 4, gd: 3, label: 'Cozy Loft' },
    ],
    walls: [],
    towers: [],
    openings: [
      { id: 'co1', floor: 'floor1', kind: 'door', gx: 0, gz: 1, orientation: 'horizontal' },
      { id: 'co2', floor: 'floor1', kind: 'window', gx: -1.5, gz: 1, orientation: 'horizontal' },
      { id: 'co3', floor: 'floor1', kind: 'window', gx: 1.5, gz: 1, orientation: 'horizontal' },
    ],
    stairs: [{ id: 'cs1', floor: 'floor1', style: 'straight', gx: 1.5, gz: -1 }],
    waterZones: [],
    bridges: [],
    freestylePaths: [],
    labels: [{ id: 'cl1', floor: 'floor1', gx: -1, gz: -1, text: 'Warm Fireplace' }],
  },
};

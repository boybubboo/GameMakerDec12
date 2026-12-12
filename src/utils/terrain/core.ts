import type {
  BoardPoint,
  CaveGrotto,
  CaveSurfacePresetId,
  DirtAndRoadConfig,
  EnvironmentType,
  GameLevel,
  MountainProfileConfig,
  PropPresetId,
  ScatterItem,
  SidePlatformSegment,
  SideScrollerConfig,
  SideScrollerLayersConfig,
  SideScrollerLayoutStyle,
  SideScrollerThemeId,
  TerrainBrushFalloff,
  TerrainData,
  TerrainTexturePaletteSettings,
  VistaPresetId,
  WaterBodyConfig,
} from '../../types/maker';
import {
  createDefaultProceduralConfig,
  normalizeProceduralConfig,
} from '../world/proceduralTerrain';

export function createDefaultTexturePaletteSettings(): TerrainTexturePaletteSettings {
  return {
    tickedTextures: {},
    brushEdgeStyle: 'auto',
    brushEdgeNoise: 0.65,
    brushEdgeSpread: 0.52,
    selectedElevationOffset: 0,
    selectedTopElevationOffset: 0,
    selectedBottomElevationOffset: 0,
    selectedEdgeBlend: 0,
    selectedEnvironmentGuard: 0.65,
    snow: {
      finish: 0.35,
      sparkle: 0.65,
      relief: 0.55,
    },
    moss: {
      style: 0.25,
      hueShift: 0,
      clumpSpread: 0.62,
      fuzziness: 0.68,
    },
    rocks: {
      style: 0.25,
      reflectivity: 0.25,
      relief: 0.72,
    },
    cracks: {
      pattern: 0.5,
      depthDarkness: 0.78,
      chipWidth: 0.56,
    },
    pebbles: {
      smoothness: 0.72,
      sizeUniformity: 0.42,
      density: 0.75,
      bump: 0.7,
    },
    sand: {
      warmthHue: 0.52,
      grainRipple: 0.6,
      wetSheen: 0.28,
    },
    soil: {
      earthTone: 0.32,
      clumpFurrow: 0.68,
      gritRelief: 0.74,
    },
    dirt: {
      warmthTone: 0.48,
      trailGrit: 0.62,
      bumpRelief: 0.65,
    },
    grass: {
      hueVariation: 0.58,
      bladeDetail: 0.75,
      patchDapple: 0.55,
    },
    leaves: {
      autumnHueMix: 0.52,
      crunchRelief: 0.68,
    },
  };
}

export function resolveTexturePaletteSettings(
  raw?: Partial<TerrainTexturePaletteSettings> | null
): TerrainTexturePaletteSettings {
  const def = createDefaultTexturePaletteSettings();
  if (!raw) return def;
  const rawTicked = { ...def.tickedTextures, ...(raw.tickedTextures ?? {}) };
  const firstTickedSlot = (
    Object.keys(rawTicked) as (keyof TerrainTexturePaletteSettings['tickedTextures'])[]
  ).find((k) => Boolean(rawTicked[k]));
  const normalizedTicked: TerrainTexturePaletteSettings['tickedTextures'] = firstTickedSlot
    ? { [firstTickedSlot]: true }
    : {};
  return {
    ...def,
    ...raw,
    tickedTextures: normalizedTicked,
    snow: { ...def.snow, ...(raw.snow ?? {}) },
    moss: { ...def.moss, ...(raw.moss ?? {}) },
    rocks: { ...def.rocks, ...(raw.rocks ?? {}) },
    cracks: { ...def.cracks, ...(raw.cracks ?? {}) },
    pebbles: { ...def.pebbles, ...(raw.pebbles ?? {}) },
    sand: { ...def.sand, ...(raw.sand ?? {}) },
    soil: { ...def.soil, ...(raw.soil ?? {}) },
    dirt: { ...def.dirt, ...(raw.dirt ?? {}) },
    grass: { ...def.grass, ...(raw.grass ?? {}) },
    leaves: { ...def.leaves, ...(raw.leaves ?? {}) },
  };
}

export function createDefaultMountainConfig(): MountainProfileConfig {
  return {
    rockStartHeight: 5.5,
    snowStartHeight: 10.6,
    bandTransition: 0.45,
    roughness: 0.72,
    noiseType: 'fbm',
    noiseScale: 1.0,
    randomness: 0.35,
    autoSlopeWeathering: 0.68,
  };
}

export function createDefaultRoadsideScenery(): import('../../types/maker').RoadsideScenerySlot[] {
  return [
    { id: 'rs-weeds', enabled: true, kind: 'weeds', density: 0.65 },
    { id: 'rs-grass', enabled: true, kind: 'grass', density: 0.72 },
    { id: 'rs-flowers', enabled: false, kind: 'flowers', density: 0.45 },
    { id: 'rs-rocks', enabled: true, kind: 'rocks', density: 0.28 },
  ];
}

export function resolveRoadsideScenery(
  cfg?: DirtAndRoadConfig
): import('../../types/maker').RoadsideScenerySlot[] {
  if (cfg?.roadsideScenery && cfg.roadsideScenery.length > 0) {
    return cfg.roadsideScenery;
  }
  return createDefaultRoadsideScenery();
}

export function resolveRoadEdgeBounds(cfg?: Pick<DirtAndRoadConfig, 'defaultRoadBankAngle'>): {
  trackEdge: number;
  outerEdge: number;
} {
  const bankAngle = Math.max(0, Math.min(1, cfg?.defaultRoadBankAngle ?? 0.48));
  // Subtle taper (0): wide gradual slope from 0.44 to 0.98. Sharp drop (1): crisp bank from 0.72 to 0.81.
  const trackEdge = 0.44 + bankAngle * 0.28;
  const outerEdge = 0.98 - bankAngle * 0.17;
  return { trackEdge, outerEdge };
}

/**
 * Evaluates the vertical terrain height offset (in meters, negative = recessed)
 * for a normalized lateral distance u in [-1, 1] across a road/trail cross-section.
 * Shared between the live Cross-Section UI preview, paintRoad brush, and spline roads.
 */
export function evaluateRoadCrossSectionOffset(
  uSigned: number,
  cfg?: Pick<
    DirtAndRoadConfig,
    'defaultRoadRecess' | 'defaultRoadBankAngle' | 'roadRutDepth' | 'roadCenterCrown'
  >
): number {
  const a = Math.min(1, Math.abs(uSigned));
  const recess = Math.max(0, Math.min(1.2, cfg?.defaultRoadRecess ?? 0.34));
  const bankAngle = Math.max(0, Math.min(1, cfg?.defaultRoadBankAngle ?? 0.48));
  const rutDepth = Math.max(0, Math.min(1, cfg?.roadRutDepth ?? 0.42));
  const centerCrown = Math.max(0, Math.min(1, cfg?.roadCenterCrown ?? 0.45));

  const { trackEdge, outerEdge } = resolveRoadEdgeBounds({ defaultRoadBankAngle: bankAngle });

  // Bank drop mask: 1 inside flat road bed, smoothstepped down to 0 across [trackEdge..outerEdge]
  let bankMask = 1;
  let edgeT = 0;
  if (a > trackEdge) {
    edgeT = Math.min(1, (a - trackEdge) / Math.max(0.025, outerEdge - trackEdge));
    const smooth = edgeT * edgeT * (3 - 2 * edgeT);
    // Sharper edge angle steepens the drop curve
    const shaped = bankAngle > 0.5 ? Math.pow(smooth, 1 + (bankAngle - 0.5) * 0.7) : smooth;
    bankMask = 1 - shaped;
  }
  if (a >= outerEdge) {
    bankMask = 0;
    edgeT = 1;
  }

  // Twin wheel ruts on left & right of centerline + raised middle crown ridge
  const rutCenter = trackEdge * 0.56;
  const rutWidth = Math.max(0.1, trackEdge * 0.23);
  const rutGaussian = Math.exp(-Math.pow((a - rutCenter) / rutWidth, 2));

  const crownWidth = Math.max(0.13, trackEdge * 0.32);
  const crownGaussian = Math.exp(-Math.pow(a / crownWidth, 2));

  // Ensure ruts & crown still carve subtle detail even when base recess is shallow
  const effectiveRutCut = (recess * 0.44 + 0.08) * rutDepth * rutGaussian;
  const maxCrownLift = recess > 0.03 ? Math.min(recess * 0.62, recess * 0.56 * centerCrown) : 0.06 * centerCrown;
  const crownLift = maxCrownLift * crownGaussian;

  const bedOffset = (-recess - effectiveRutCut + crownLift) * bankMask;

  // Subtle displaced earth shoulder berm along the rim
  let shoulderBerm = 0;
  if (a > trackEdge && a < 1.0) {
    const s = (a - trackEdge) / Math.max(0.05, 1.0 - trackEdge);
    const bermProfile = Math.sin(s * Math.PI) * (1 - s * 0.35);
    shoulderBerm = recess * (0.1 + bankAngle * 0.14) * bermProfile;
  }

  return bedOffset + shoulderBerm;
}

export function createDefaultDirtAndRoadConfig(): DirtAndRoadConfig {
  return {
    heroColor: '#6B4A33',
    secondaryColor: '#4A3120',
    shoreEarthColor: '#523725',
    heroAltitudeMix: 0.55,
    secondaryAltitudeMix: 0.45,
    shoreAltitudeMix: 0.35,
    edgeRoughness: 0.62,
    surfaceTextureStyle: 'grooved',
    noiseKind: 'fineLoam',
    noiseContrast: 0.56,
    bumpStrength: 0.65,
    degradeAmount: 0.34,
    puddleDensity: 0,
    puddleScale: 1.0,
    roadPuddleObjectsEnabled: true,
    roadPebblesEnabled: true,
    pebblePlacement: 'random',
    pebbleDensity: 0.68,
    pebbleSpread: 0.68,
    pebbleShapeRandomness: 0.66,
    pebbleColor: '#8B877E',
    pebbleHueVariance: 0.3,
    roadGrassClumpsEnabled: true,
    roadGrassPlacement: 'middle',
    roadGrassDensity: 0.52,
    roadGrassSpread: 0.55,
    roadGrassShapeRandomness: 0.62,
    roadGrassColor: '#5E8B3D',
    roadGrassHueVariance: 0.32,
    lockRoadDepth: true,
    roadRutDepth: 0.42,
    roadCenterCrown: 0.45,
    roadsideScenery: createDefaultRoadsideScenery(),
    defaultRoadWidth: 3.0,
    defaultRoadRecess: 0.34,
    defaultRoadBankAngle: 0.48,
    defaultRoadEdgeTransition: 0.45,
    defaultBorderKind: 'wildflowers',
    defaultBorderDensity: 0.65,
    defaultBorderRandomness: 0.55,
  };
}

export function createDefaultWaterBodies(): WaterBodyConfig[] {
  return [
    {
      id: 'water-whispering-river',
      name: 'Whispering River',
      kind: 'river',
      center: [0, 6],
      points: [
        [-140, 22],
        [-70, -14],
        [0, 12],
        [70, -18],
        [140, 14],
      ],
      radiusX: 140,
      radiusZ: 12,
      width: 9.2,
      waterLevelOffset: 0,
      waterColor: '#2A9D8F',
      deepMurkColor: '#0E3E44',
      opacity: 0.84,
      depth: 2.1,
      foamAmount: 0.72,
      waveSpeed: 0.95,
      windRipple: 0.65,
      flowSpeed: 1.15,
      flowAngleDeg: 18,
      bankSlope: 0.52,
      bankSmoothness: 0.72,
      shoreNoise: 0.35,
    },
    {
      id: 'water-whispering-lake',
      name: 'Crystal Forest Lake',
      kind: 'lake',
      center: [-48, -62],
      radiusX: 21,
      radiusZ: 15.5,
      width: 18,
      waterLevelOffset: 0,
      waterColor: '#2E86AB',
      deepMurkColor: '#0C2D48',
      opacity: 0.86,
      depth: 2.6,
      foamAmount: 0.55,
      waveSpeed: 0.65,
      windRipple: 0.48,
      flowSpeed: 0.25,
      flowAngleDeg: 0,
      bankSlope: 0.64,
      bankSmoothness: 0.78,
      shoreNoise: 0.4,
    },
  ];
}

export function applyCaveSurfacePresetValues(
  preset: CaveSurfacePresetId
): Partial<CaveGrotto> {
  switch (preset) {
    case 'crystalSanctum':
      return {
        surfacePreset: 'crystalSanctum',
        mossDensity: 0.25,
        puddleDensity: 0.35,
        grassDensity: 0.08,
        stalactiteDensity: 0.85,
        stalagmiteDensity: 0.75,
        crystalDensity: 1.35,
        crystalColor: '#38BDF8',
        hasCeilingDrips: true,
        dripRate: 0.75,
        hasHangingBats: true,
      };
    case 'floodedPuddle':
      return {
        surfacePreset: 'floodedPuddle',
        mossDensity: 0.72,
        puddleDensity: 1.35,
        grassDensity: 0.22,
        stalactiteDensity: 0.9,
        stalagmiteDensity: 0.6,
        crystalDensity: 0.4,
        hasSpring: true,
        springFlow: 1.1,
        hasCeilingDrips: true,
        dripRate: 1.65,
      };
    case 'stalactiteVault':
      return {
        surfacePreset: 'stalactiteVault',
        mossDensity: 0.2,
        puddleDensity: 0.3,
        grassDensity: 0.0,
        stalactiteDensity: 1.45,
        stalagmiteDensity: 1.35,
        crystalDensity: 0.25,
        hasCeilingDrips: true,
        dripRate: 0.95,
        hasHangingBats: true,
        batCount: 10,
      };
    case 'lushGrotto':
      return {
        surfacePreset: 'lushGrotto',
        mossDensity: 1.35,
        puddleDensity: 0.75,
        grassDensity: 1.2,
        stalactiteDensity: 0.55,
        stalagmiteDensity: 0.45,
        crystalDensity: 0.5,
        crystalColor: '#4ADE80',
        hasCeilingDrips: true,
        dripRate: 1.15,
      };
    case 'mossyDrip':
    default:
      return {
        surfacePreset: 'mossyDrip',
        mossDensity: 0.78,
        puddleDensity: 0.65,
        grassDensity: 0.35,
        stalactiteDensity: 0.75,
        stalagmiteDensity: 0.65,
        crystalDensity: 0.45,
        crystalColor: '#5EEAD4',
        hasCeilingDrips: true,
        dripRate: 1.1,
        hasHangingBats: true,
        batCount: 6,
      };
  }
}

export function normalizeCaveGrotto(cave: CaveGrotto, index = 0): CaveGrotto {
  return {
    ...cave,
    name: cave.name?.trim() || (index === 0 ? 'Shadowrock Cavern' : `Cave Grotto ${index + 1}`),
    entranceWidth: cave.entranceWidth ?? 1.0,
    entranceHeight: cave.entranceHeight ?? 1.0,
    archSharpness: cave.archSharpness ?? 0.5,
    cavityDepth: cave.cavityDepth ?? 1.0,
    cavityWidth: cave.cavityWidth ?? 1.0,
    surfacePreset: cave.surfacePreset ?? 'mossyDrip',
    mossDensity: cave.mossDensity ?? 0.72,
    puddleDensity: cave.puddleDensity ?? 0.6,
    grassDensity: cave.grassDensity ?? 0.3,
    stalactiteDensity: cave.stalactiteDensity ?? 0.65,
    stalagmiteDensity: cave.stalagmiteDensity ?? 0.55,
    crystalDensity: cave.crystalDensity ?? 0.35,
    crystalColor: cave.crystalColor ?? '#5EEAD4',
    hasSpring: cave.hasSpring ?? false,
    springFlow: cave.springFlow ?? 0.65,
    hasCeilingDrips: cave.hasCeilingDrips ?? true,
    dripRate: cave.dripRate ?? 1.0,
    hasHangingBats: cave.hasHangingBats ?? true,
    batCount: cave.batCount ?? 6,
    batScareRadius: cave.batScareRadius ?? 6.5,
    torchCount: cave.torchCount ?? 4,
    floorElevation: cave.floorElevation,
    tunnelNodes: cave.tunnelNodes,
  };
}

export function quinticSmooth(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * c * (c * (c * 6 - 15) + 10);
}

export function catmullRom1D(p0: number, p1: number, p2: number, p3: number, t: number): number {
  // Mild tension (0.45) produces silky C1 curves on riverbanks/hills without ringing overshoot on cliffs
  const t2 = t * t;
  const t3 = t2 * t;
  const m1 = 0.45 * (p2 - p0);
  const m2 = 0.45 * (p3 - p1);
  return (
    (2 * t3 - 3 * t2 + 1) * p1 +
    (t3 - 2 * t2 + t) * m1 +
    (-2 * t3 + 3 * t2) * p2 +
    (t3 - t2) * m2
  );
}

export function evaluateBrushFalloff(normDist: number, falloff: TerrainBrushFalloff): number {
  const d = Math.max(0, Math.min(1, normDist));
  const inv = 1 - d;
  if (falloff === 'dome') {
    return Math.sqrt(Math.max(0, 1 - d * d));
  }
  if (falloff === 'peak') {
    return inv * inv;
  }
  if (falloff === 'plateau') {
    if (d <= 0.48) return 1;
    return quinticSmooth(1 - (d - 0.48) / 0.52);
  }
  // 'smooth' (C2 quintic bell curve for natural rounded transitions)
  return quinticSmooth(inv);
}

export interface IslandHill {
  center: [number, number];
  radii: [number, number];
  height: number;
}

// Expansive multi-branching subterranean cavern ("Shadowrock Cavern") descending deep beneath surface terrain
export const MountainCave = {
  x: -80,
  z: 67,
  yaw: -0.34, // entrance faces south-southwest directly toward hero's forest trail
  floorY: 1.55,
  subFloorY: -17.5, // deep subterranean Abyssal Vault beneath surface valleys & hills
  mouthHalfWidth: 3.15,
  chamberHalfWidth: 34.5,
  depth: 91.0, // spans long torchlit entry, 3-way Echo Crossroads, side grottos, grand stairwell, 13m cathedral & deep crypt/lake
  ceilingHeight: 6.2,
};

export function toMountainCaveLocal(x: number, z: number): { lx: number; lz: number } {
  const dx = x - MountainCave.x;
  const dz = z - MountainCave.z;
  const c = Math.cos(MountainCave.yaw);
  const s = Math.sin(MountainCave.yaw);
  // Local +Z points OUT of the cave mouth along (sin(yaw), cos(yaw)); local -Z goes INTO the cave
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  return { lx, lz };
}

export function fromMountainCaveLocal(lx: number, lz: number): [number, number] {
  const c = Math.cos(MountainCave.yaw);
  const s = Math.sin(MountainCave.yaw);
  return [
    MountainCave.x + lx * c + lz * s,
    MountainCave.z - lx * s + lz * c,
  ];
}

export interface MountainCaveRoomSpec {
  id: string;
  name: string;
  xMin: number;
  xMax: number;
  zMin: number;
  zMax: number;
  floorY: number;
  ceilingY: number;
  ceilingStartY?: number;
  rampAxis?: 'x' | 'z';
  rampFrom?: number;
  rampTo?: number;
  rampStartY?: number;
}

// Connected walkable zones defining the vast subterranean labyrinth in cave-local (lx, lz).
// Adjacent chambers overlap by >= 3.0m so navigation never hits narrow doorway dead-zones.
export const MOUNTAIN_CAVE_ROOMS: ReadonlyArray<MountainCaveRoomSpec> = [
  // 0a. Torchlit Entry Mouth (narrows at the mountain gate before opening into the cozy Bear Den)
  {
    id: 'entryMouth',
    name: 'Torchlit Entry Passage',
    xMin: -3.2,
    xMax: 3.2,
    zMin: -8.0,
    zMax: 2.2,
    floorY: -3.45,
    ceilingY: 5.6,
    ceilingStartY: 6.4,
    rampAxis: 'z',
    rampFrom: -2.0,
    rampTo: -23.0,
    rampStartY: 1.55,
  },
  // 0b. Bear Den Chamber (widens into a fatter cozy cavern housing the snoring friendly bear)
  {
    id: 'bearDen',
    name: 'Cozy Bear Den',
    xMin: -6.8,
    xMax: 6.8,
    zMin: -19.2,
    zMax: -4.5,
    floorY: -3.45,
    ceilingY: 5.6,
    ceilingStartY: 6.4,
    rampAxis: 'z',
    rampFrom: -2.0,
    rampTo: -23.0,
    rampStartY: 1.55,
  },
  // 0c. Entry Tail (tapers smoothly back into Echo Crossroads)
  {
    id: 'entryTail',
    name: 'Lower Entry Tunnel',
    xMin: -3.3,
    xMax: 3.3,
    zMin: -25.0,
    zMax: -15.5,
    floorY: -3.45,
    ceilingY: 5.6,
    ceilingStartY: 6.4,
    rampAxis: 'z',
    rampFrom: -2.0,
    rampTo: -23.0,
    rampStartY: 1.55,
  },
  // 1. Echo Crossroads (Grand 3-way subterranean junction under mountain peak)
  {
    id: 'echoCrossroads',
    name: 'Echo Crossroads',
    xMin: -10.5,
    xMax: 10.5,
    zMin: -40.5,
    zMax: -22.0,
    floorY: -6.45,
    ceilingY: 3.2,
    ceilingStartY: 4.8,
    rampAxis: 'z',
    rampFrom: -23.0,
    rampTo: -30.5,
    rampStartY: -3.45,
  },
  // 2. West Branch -> Root-Bound Mossy Waterfall Grotto
  {
    id: 'westRootGrotto',
    name: 'Root-Bound Waterfall Grotto',
    xMin: -28.0,
    xMax: -7.5,
    zMin: -38.5,
    zMax: -23.5,
    floorY: -7.85,
    ceilingY: 0.4,
    rampAxis: 'x',
    rampFrom: -10.5,
    rampTo: -16.0,
    rampStartY: -6.45,
  },
  // 3. East Branch -> Whispering Crystal Chasm (buried completely beneath meadow surface)
  {
    id: 'eastCrystalChasm',
    name: 'Whispering Crystal Chasm',
    xMin: 7.5,
    xMax: 28.0,
    zMin: -38.5,
    zMax: -23.5,
    floorY: -9.85,
    ceilingY: -1.4,
    rampAxis: 'x',
    rampFrom: 10.5,
    rampTo: 16.5,
    rampStartY: -6.45,
  },
  // 4. Grand Subterranean Descent Stairwell (24-step torch-lined monument plunging to -17.5m)
  {
    id: 'grandStairwell',
    name: 'Grand Subterranean Descent',
    xMin: -4.4,
    xMax: 4.4,
    zMin: -60.5,
    zMax: -37.5,
    floorY: -17.5,
    ceilingY: -4.2,
    ceilingStartY: 2.2,
    rampAxis: 'z',
    rampFrom: -40.5,
    rampTo: -57.5,
    rampStartY: -6.45,
  },
  // 5. The Abyssal Vault (Soaring 13.3m-tall subterranean cathedral cavern)
  {
    id: 'abyssalCathedral',
    name: 'The Abyssal Vault',
    xMin: -17.0,
    xMax: 17.0,
    zMin: -89.0,
    zMax: -57.0,
    floorY: -17.5,
    ceilingY: -4.2,
  },
  // 6. Deep West -> Forgotten Beast Tomb & King's Crypt
  {
    id: 'westBeastTomb',
    name: 'Forgotten Beast Tomb',
    xMin: -34.0,
    xMax: -13.5,
    zMin: -84.0,
    zMax: -61.0,
    floorY: -17.5,
    ceilingY: -4.8,
  },
  // 7. Deep East -> Sunken Shrine & Mirror Lake
  {
    id: 'eastMirrorLake',
    name: 'Sunken Mirror Lake',
    xMin: 13.5,
    xMax: 34.0,
    zMin: -84.0,
    zMax: -61.0,
    floorY: -18.2,
    ceilingY: -4.8,
    rampAxis: 'x',
    rampFrom: 17.0,
    rampTo: 21.0,
    rampStartY: -17.5,
  },
];

function evaluateMountainCaveRoomFloor(r: MountainCaveRoomSpec, lx: number, lz: number): { floorY: number; ceilingY: number } {
  if (!r.rampAxis || r.rampFrom === undefined || r.rampTo === undefined || r.rampStartY === undefined) {
    return { floorY: r.floorY, ceilingY: r.ceilingY };
  }
  const coord = r.rampAxis === 'x' ? lx : lz;
  const span = r.rampTo - r.rampFrom;
  if (Math.abs(span) < 0.001) return { floorY: r.floorY, ceilingY: r.ceilingY };
  const t = Math.max(0, Math.min(1, (coord - r.rampFrom) / span));
  const floorY = r.rampStartY + (r.floorY - r.rampStartY) * t;
  const ceilingY =
    r.ceilingStartY !== undefined
      ? r.ceilingStartY + (r.ceilingY - r.ceilingStartY) * t
      : r.ceilingY;
  return { floorY, ceilingY };
}

export function sampleMountainCaveLocalSurface(
  lx: number,
  lz: number,
  pad = 0.25
): { inside: boolean; floorY: number; ceilingY: number } {
  let bestDist = Infinity;
  let bestFloorY = MountainCave.floorY;
  let bestCeilY = MountainCave.floorY + MountainCave.ceilingHeight;
  let anyInside = false;

  for (let i = 0; i < MOUNTAIN_CAVE_ROOMS.length; i++) {
    const r = MOUNTAIN_CAVE_ROOMS[i];
    const inRect =
      lx >= r.xMin - pad &&
      lx <= r.xMax + pad &&
      lz >= r.zMin - pad &&
      lz <= r.zMax + pad;
    if (inRect) {
      const evalRoom = evaluateMountainCaveRoomFloor(r, lx, lz);
      if (!anyInside || r.rampAxis) {
        bestFloorY = evalRoom.floorY;
        bestCeilY = evalRoom.ceilingY;
      }
      anyInside = true;
      // Stepped/ramp rooms own their exact sloped transitions cleanly
      if (r.rampAxis) {
        const coord = r.rampAxis === 'x' ? lx : lz;
        const pastStart =
          r.rampTo! < r.rampFrom! ? coord <= r.rampFrom! : coord >= r.rampFrom!;
        if (pastStart) {
          return { inside: true, floorY: evalRoom.floorY, ceilingY: evalRoom.ceilingY };
        }
      }
    } else if (!anyInside) {
      const dx = Math.max(0, r.xMin - lx, lx - r.xMax);
      const dz = Math.max(0, r.zMin - lz, lz - r.zMax);
      const d2 = dx * dx + dz * dz;
      if (d2 < bestDist) {
        bestDist = d2;
        const evalRoom = evaluateMountainCaveRoomFloor(r, lx, lz);
        bestFloorY = evalRoom.floorY;
        bestCeilY = evalRoom.ceilingY;
      }
    }
  }

  return { inside: anyInside, floorY: bestFloorY, ceilingY: bestCeilY };
}

export function isLocalInsideMountainCave(lx: number, lz: number, pad = 0): boolean {
  for (let i = 0; i < MOUNTAIN_CAVE_ROOMS.length; i++) {
    const r = MOUNTAIN_CAVE_ROOMS[i];
    if (
      lx >= r.xMin - pad &&
      lx <= r.xMax + pad &&
      lz >= r.zMin - pad &&
      lz <= r.zMax + pad
    ) {
      return true;
    }
  }
  return false;
}

export function isInsideMountainCave(x: number, z: number): boolean {
  const { lx, lz } = toMountainCaveLocal(x, z);
  return isLocalInsideMountainCave(lx, lz, 0.25);
}

/**
 * Deterministic natural rocky cave floor relief shared between the cave mesh builder,
 * terrain physics height sampling, and interior prop seating.
 */
export function sampleCaveRockFloorOffset(wx: number, wz: number, latNorm: number): number {
  const absLat = Math.max(0, Math.min(1.05, Math.abs(latNorm)));
  const walkWave =
    Math.sin(wx * 0.68 + wz * 0.52) * 0.032 +
    Math.cos(wx * 1.35 - wz * 1.15) * 0.022 +
    Math.sin((wx + wz) * 2.4) * 0.012;
  const shoulderMask = Math.max(0, (absLat - 0.42) / 0.58);
  const shoulderBoost = shoulderMask * shoulderMask * 0.22;
  const edgeCrag =
    shoulderMask *
    (Math.sin(wx * 1.7 - wz * 1.9) * 0.055 + Math.cos(wx * 2.8 + wz * 2.2) * 0.035);
  return walkWave * (0.75 + shoulderMask * 0.6) + shoulderBoost + edgeCrag;
}

export function isInsideCarvedCave(
  terrain: TerrainData | undefined | null,
  x: number,
  z: number,
  pad = 0
): { inside: boolean; floorY: number; ceilingY: number; caveId?: string; latNorm?: number } {
  if (!terrain?.caves || terrain.caves.length === 0) {
    return { inside: false, floorY: 0, ceilingY: 0 };
  }
  let bestHit: {
    normDist: number;
    floorY: number;
    ceilingY: number;
    caveId: string;
    latNorm: number;
  } | null = null;

  for (let ci = 0; ci < terrain.caves.length; ci++) {
    const c = terrain.caves[ci];
    const nodes = c.tunnelNodes;
    if (!nodes || nodes.length === 0) continue;

    if (nodes.length === 1) {
      const nd = nodes[0];
      const d = Math.hypot(x - nd.x, z - nd.z);
      if (d <= nd.radius + pad) {
        const baseF =
          c.floorElevation ?? nd.floorY ?? Math.max(IslandTerrain.waterLevel + 0.45, MountainCave.floorY);
        const latNorm = Math.min(1, d / Math.max(0.5, nd.radius));
        const rot = c.rotation || 0;
        const outX = Math.sin(rot);
        const outZ = Math.cos(rot);
        const portalFade = Math.max(0, Math.min(1, 1 - Math.max(0, (x - nd.x) * outX + (z - nd.z) * outZ + 1.2) / 2.6));
        const floorBump = sampleCaveRockFloorOffset(x, z, latNorm) * portalFade;
        const normDist = d / Math.max(0.5, nd.radius + pad);
        if (!bestHit || normDist < bestHit.normDist) {
          bestHit = {
            normDist,
            floorY: baseF + floorBump,
            ceilingY: baseF + (nd.height || 4.4),
            caveId: c.id,
            latNorm,
          };
        }
      }
      continue;
    }

    let minSegD = Infinity;
    let bestPx = nodes[0].x;
    let bestPz = nodes[0].z;
    let bestR = nodes[0].radius || 3.4;
    let bestBaseF =
      c.floorElevation ?? nodes[0].floorY ?? Math.max(IslandTerrain.waterLevel + 0.45, MountainCave.floorY);
    let bestH = nodes[0].height || 4.4;
    let bestSegIdx = 0;
    let bestT = 0;

    for (let ni = 1; ni < nodes.length; ni++) {
      const prev = nodes[ni - 1];
      const nd = nodes[ni];
      const segDx = nd.x - prev.x;
      const segDz = nd.z - prev.z;
      const segLenSq = segDx * segDx + segDz * segDz;
      const t =
        segLenSq > 0.0004
          ? Math.max(0, Math.min(1, ((x - prev.x) * segDx + (z - prev.z) * segDz) / segLenSq))
          : 0;
      const px = prev.x + segDx * t;
      const pz = prev.z + segDz * t;
      const d = Math.hypot(x - px, z - pz);
      if (d < minSegD) {
        minSegD = d;
        bestPx = px;
        bestPz = pz;
        bestR = (prev.radius || 3.4) + ((nd.radius || 3.4) - (prev.radius || 3.4)) * t;
        bestBaseF =
          c.floorElevation ??
          (prev.floorY !== undefined && nd.floorY !== undefined
            ? prev.floorY + (nd.floorY - prev.floorY) * t
            : nd.floorY ?? Math.max(IslandTerrain.waterLevel + 0.45, MountainCave.floorY));
        bestH = (prev.height || 4.4) + ((nd.height || 4.4) - (prev.height || 4.4)) * t;
        bestSegIdx = ni - 1;
        bestT = t;
      }
    }

    if (minSegD <= bestR + pad) {
      const latNorm = Math.min(1, minSegD / Math.max(0.5, bestR));
      const dStart = Math.hypot(x - nodes[0].x, z - nodes[0].z);
      const lastNd = nodes[nodes.length - 1];
      const dEnd = Math.hypot(x - lastNd.x, z - lastNd.z);
      const endRoof = sampleTerrainHeight(terrain, lastNd.x, lastNd.z);
      const endIsOpen = endRoof <= bestBaseF + (lastNd.height || 4.4) * 1.2;
      const startFade = bestSegIdx === 0 && bestT < 0.75 ? Math.max(0, Math.min(1, dStart / 2.2)) : Math.max(0, Math.min(1, dStart / 2.2));
      const endFade = endIsOpen ? Math.max(0, Math.min(1, dEnd / 2.2)) : 1;
      const portalFade = Math.min(startFade, endFade);
      const floorBump = sampleCaveRockFloorOffset(bestPx + (x - bestPx), bestPz + (z - bestPz), latNorm) * portalFade;
      const normDist = minSegD / Math.max(0.5, bestR + pad);
      if (!bestHit || normDist < bestHit.normDist) {
        bestHit = {
          normDist,
          floorY: bestBaseF + floorBump,
          ceilingY: bestBaseF + bestH,
          caveId: c.id,
          latNorm,
        };
      }
    }
  }

  if (bestHit) {
    return {
      inside: true,
      floorY: bestHit.floorY,
      ceilingY: bestHit.ceilingY,
      caveId: bestHit.caveId,
      latNorm: bestHit.latNorm,
    };
  }
  return { inside: false, floorY: 0, ceilingY: 0 };
}

export function sampleCaveBoundsAt(
  terrain: TerrainData | undefined | null,
  x: number,
  z: number,
  actorY?: number
): { inside: boolean; floorY: number; ceilingY: number; isMainMountainCave: boolean; caveId?: string } {
  const carved = isInsideCarvedCave(terrain, x, z, 0.2);
  let carvedResult: { inside: boolean; floorY: number; ceilingY: number; isMainMountainCave: boolean; caveId?: string } | null = null;
  if (carved.inside) {
    if (actorY !== undefined) {
      if (actorY <= carved.ceilingY + 0.35 && actorY >= carved.floorY - 0.95) {
        carvedResult = {
          inside: true,
          floorY: carved.floorY,
          ceilingY: carved.ceilingY,
          isMainMountainCave: false,
          caveId: carved.caveId,
        };
      }
    } else {
      const surfH = sampleTerrainHeight(terrain ?? undefined, x, z);
      if (carved.ceilingY >= surfH - 0.35) {
        carvedResult = {
          inside: true,
          floorY: carved.floorY,
          ceilingY: carved.ceilingY,
          isMainMountainCave: false,
          caveId: carved.caveId,
        };
      }
    }
  }

  if (terrainHasMainMountainCave(terrain)) {
    const { lx, lz } = toMountainCaveLocal(x, z);
    const surf = sampleMountainCaveLocalSurface(lx, lz, 0.25);
    if (surf.inside) {
      // When actorY is unknown (surface scatter/foliage), only claim open mouth portal area (lz >= -3.8),
      // never snapping hillside trees/grass/NPCs overhead down into deep underground caverns!
      const inOpenMouthPortal = lz >= -3.8 && Math.abs(lx) <= 3.6;
      const actorUndergroundOrInCave =
        actorY !== undefined ? actorY <= surf.ceilingY + 0.35 : inOpenMouthPortal;
      if (actorUndergroundOrInCave) {
        const mainCloserVertically =
          !carvedResult ||
          (actorY !== undefined &&
            Math.abs(actorY - surf.floorY) + 0.25 < Math.abs(actorY - carvedResult.floorY));
        if (mainCloserVertically) {
          return {
            inside: true,
            floorY: surf.floorY,
            ceilingY: surf.ceilingY,
            isMainMountainCave: true,
            caveId: 'mainMountainCave',
          };
        }
      }
    }
  }
  if (carvedResult) {
    return carvedResult;
  }
  if (carved.inside && actorY !== undefined && actorY <= carved.ceilingY + 0.35) {
    return {
      inside: true,
      floorY: carved.floorY,
      ceilingY: carved.ceilingY,
      isMainMountainCave: false,
      caveId: carved.caveId,
    };
  }
  if (terrain?.caves && terrain.caves.length > 0) {
    for (let ci = 0; ci < terrain.caves.length; ci++) {
      const c = terrain.caves[ci];
      if (c.tunnelNodes && c.tunnelNodes.length > 0) continue;
      if (Math.hypot(c.x - MountainCave.x, c.z - MountainCave.z) < 6) continue;
      const s = Math.max(0.35, c.scale || 1);
      const cw = c.cavityWidth ?? 1;
      const cd = c.cavityDepth ?? 1;
      const eh = c.entranceHeight ?? 1;
      const dx = x - c.x;
      const dz = z - c.z;
      const maxReach = Math.max(3.5, 2.5 * Math.max(cw, cd) * s);
      if (Math.abs(dx) > maxReach || Math.abs(dz) > maxReach) continue;
      const cos = Math.cos(c.rotation || 0);
      const sin = Math.sin(c.rotation || 0);
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;
      if (Math.abs(lx) <= 1.45 * cw * s && lz <= 0.25 * s && lz >= -1.75 * cd * s) {
        const grottoFloorY = c.floorElevation ?? sampleTerrainHeight(terrain, c.x, c.z);
        const grottoCeilY = grottoFloorY + 2.8 * eh * s;
        if (actorY === undefined || actorY <= grottoCeilY + 0.35) {
          return {
            inside: true,
            floorY: grottoFloorY,
            ceilingY: grottoCeilY,
            isMainMountainCave: false,
            caveId: c.id,
          };
        }
      }
    }
  }
  return {
    inside: false,
    floorY: 0,
    ceilingY: 0,
    isMainMountainCave: false,
  };
}

export function isInsideAnyCave(
  terrain: TerrainData | undefined | null,
  x: number,
  z: number,
  actorY?: number
): boolean {
  return sampleCaveBoundsAt(terrain, x, z, actorY).inside;
}

export function isNearOpenCavePortal(
  terrain: TerrainData | undefined | null,
  x: number,
  z: number,
  actorY?: number
): boolean {
  if (!terrain) return false;
  const cutouts = getCavePortalCutouts(terrain);
  for (let i = 0; i < cutouts.length; i++) {
    const c = cutouts[i];
    if (c.kind === 'archPortal') {
      const outX = c.outX ?? 0;
      const outZ = c.outZ ?? 1;
      const rx = c.rx ?? -outZ;
      const rz = c.rz ?? outX;
      const dx = x - c.cx;
      const dz = z - c.cz;
      const fwd = dx * outX + dz * outZ;
      const absLat = Math.abs(dx * rx + dz * rz);
      if (fwd >= -1.2 && fwd <= c.halfW * 2.2 + 2.2 && absLat <= c.halfW * 0.96) {
        if (actorY === undefined || actorY <= (c.floorY ?? 0) + (c.height ?? 4.4) + 0.5) {
          return true;
        }
      }
    } else if (c.kind === 'rect') {
      const dx = x - c.cx;
      const dz = z - c.cz;
      const lx = dx * c.cos - dz * c.sin;
      const lz = dx * c.sin + dz * c.cos;
      if (Math.abs(lx) <= c.halfW && Math.abs(lz) <= c.halfD + 2.4) {
        if (actorY === undefined || actorY <= 5.0) return true;
      }
    }
  }
  return false;
}

export interface CavePortalCutout {
  kind: 'rect' | 'circle' | 'archPortal';
  cx: number;
  cz: number;
  halfW: number;
  halfD: number;
  cos: number;
  sin: number;
  radius: number;
  outX?: number;
  outZ?: number;
  rx?: number;
  rz?: number;
  floorY?: number;
  height?: number;
}

/**
 * Returns 3D surface mesh cutouts for cave mouths so tunnels pierce cleanly through hillsides
 * matching their tubular arch profile without creating sawtooth gaps overhead.
 */
export function getCavePortalCutouts(terrain?: TerrainData | null): CavePortalCutout[] {
  const cutouts: CavePortalCutout[] = [];
  if (!terrain) return cutouts;

  if (terrainHasMainMountainCave(terrain)) {
    const [cx, cz] = fromMountainCaveLocal(0, -2.45);
    cutouts.push({
      kind: 'rect',
      cx,
      cz,
      halfW: 3.55,
      halfD: 3.1,
      cos: Math.cos(MountainCave.yaw),
      sin: Math.sin(MountainCave.yaw),
      radius: 4.85,
    });
  }

  const caves = terrain.caves ?? [];
  for (let i = 0; i < caves.length; i++) {
    const c = caves[i];
    if (!c.tunnelNodes || c.tunnelNodes.length === 0) continue;
    if (Math.hypot(c.x - MountainCave.x, c.z - MountainCave.z) < 6) continue;
    const nodes = c.tunnelNodes;

    // Match buildCarvedCaveTunnelGeometry dedupe + 2-pass curvature relaxation so endpoint tangents align identically
    const deduped: Array<{ x: number; z: number }> = [];
    for (let ni = 0; ni < nodes.length; ni++) {
      const n = nodes[ni];
      const prev = deduped[deduped.length - 1];
      if (prev && Math.hypot(n.x - prev.x, n.z - prev.z) < 0.25) {
        if (ni === nodes.length - 1 && deduped.length > 1) {
          deduped[deduped.length - 1] = { x: n.x, z: n.z };
        }
        continue;
      }
      deduped.push({ x: n.x, z: n.z });
    }
    let relaxed = deduped.length >= 2 ? deduped : nodes.map((n) => ({ x: n.x, z: n.z }));
    if (relaxed.length > 2) {
      for (let pass = 0; pass < 2; pass++) {
        const next = relaxed.map((p) => ({ ...p }));
        for (let ri = 1; ri < relaxed.length - 1; ri++) {
          const a = relaxed[ri - 1];
          const b = relaxed[ri];
          const d = relaxed[ri + 1];
          const v1x = b.x - a.x;
          const v1z = b.z - a.z;
          const v2x = d.x - b.x;
          const v2z = d.z - b.z;
          const l1 = Math.hypot(v1x, v1z) || 1;
          const l2 = Math.hypot(v2x, v2z) || 1;
          const dot = (v1x * v2x + v1z * v2z) / (l1 * l2);
          const weight = dot < 0.5 ? 0.45 : dot < 0.85 ? 0.28 : 0.14;
          next[ri].x = b.x + ((a.x + d.x) * 0.5 - b.x) * weight;
          next[ri].z = b.z + ((a.z + d.z) * 0.5 - b.z) * weight;
        }
        relaxed = next;
      }
    }

    let totalDist = 0;
    for (let ni = 1; ni < nodes.length; ni++) {
      totalDist += Math.hypot(nodes[ni].x - nodes[ni - 1].x, nodes[ni].z - nodes[ni - 1].z);
    }
    const endIndices = nodes.length > 1 && totalDist >= 0.75 ? [0, nodes.length - 1] : [0];
    for (const ni of endIndices) {
      const nd = nodes[ni];
      const floorY =
        c.floorElevation ?? nd.floorY ?? nodes[0]?.floorY ?? sampleTerrainHeight(terrain, c.x, c.z);
      const h = Math.max(2.8, nd.height || 4.4);
      const r = Math.max(2.0, nd.radius || 3.4);

      let outX = Math.sin(c.rotation || 0);
      let outZ = Math.cos(c.rotation || 0);
      if (nodes.length > 1 && totalDist >= 0.75 && relaxed.length >= 2) {
        if (ni === 0) {
          const p0 = relaxed[0];
          const p1 = relaxed[1];
          const dx = p1.x - p0.x;
          const dz = p1.z - p0.z;
          const len = Math.hypot(dx, dz) || 1;
          outX = -dx / len;
          outZ = -dz / len;
        } else {
          const pPrev = relaxed[relaxed.length - 2];
          const pLast = relaxed[relaxed.length - 1];
          const dx = pLast.x - pPrev.x;
          const dz = pLast.z - pPrev.z;
          const len = Math.hypot(dx, dz) || 1;
          outX = dx / len;
          outZ = dz / len;
        }
      }

      const roofAtNode = sampleTerrainHeight(terrain, nd.x, nd.z);
      const roofJustOutside = sampleTerrainHeight(terrain, nd.x + outX * 1.4, nd.z + outZ * 1.4);
      const isOpenPortal = ni === 0 || Math.min(roofAtNode, roofJustOutside) <= floorY + h * 1.25;

      if (isOpenPortal) {
        const rx = -outZ;
        const rz = outX;
        const boundRad = Math.max(3.6, r * 1.55 + 2.0);
        cutouts.push({
          kind: 'archPortal',
          cx: nd.x,
          cz: nd.z,
          halfW: r,
          halfD: r,
          cos: 1,
          sin: 0,
          radius: boundRad,
          outX,
          outZ,
          rx,
          rz,
          floorY,
          height: h,
        });
      }
    }
  }
  return cutouts;
}

export function isNearMountainCaveEntrance(x: number, z: number): boolean {
  const { lx, lz } = toMountainCaveLocal(x, z);
  // Clear wild scatter only at the cave entrance clearing & stepping-stone trail so forest trees stay intact over deep caverns!
  if (lz >= -4.8 && lz <= 8.8 && Math.abs(lx) <= 8.4) return true;
  return false;
}

const _mainCaveCache = new WeakMap<TerrainData, { cavesRef: unknown; len: number; result: boolean }>();

export function terrainHasMainMountainCave(terrain?: TerrainData | null): boolean {
  if (!terrain) return false;
  const caves = terrain.caves;
  if (!caves || caves.length === 0) return false;
  const cached = _mainCaveCache.get(terrain);
  if (cached && cached.cavesRef === caves && cached.len === caves.length) {
    return cached.result;
  }
  let result = false;
  for (let i = 0; i < caves.length; i++) {
    const c = caves[i];
    if (c.id === 'cave-mountain-main') {
      result = true;
      break;
    }
    const dx = c.x - MountainCave.x;
    const dz = c.z - MountainCave.z;
    if (dx * dx + dz * dz < 36) {
      result = true;
      break;
    }
  }
  _mainCaveCache.set(terrain, { cavesRef: caves, len: caves.length, result });
  return result;
}

export const IslandTerrain = {
  radius: 156,
  baseTop: 1.15,
  shoreRadius: 164,
  waterLevel: -1.65,
  seaFloor: -4.8,
  gridSize: 156,
  hills: [
    { center: [-52, -38], radii: [46, 38], height: 9.2 },
    { center: [58, -52], radii: [42, 36], height: 11.4 },
    { center: [14, 58], radii: [44, 34], height: 6.4 },
    { center: [-74, 49], radii: [34, 30], height: 12.4 },
    { center: [88, 36], radii: [36, 32], height: 8.8 },
    { center: [-12, -88], radii: [40, 30], height: 10.2 },
    { center: [-96, -16], radii: [32, 34], height: 7.4 },
    { center: [74, -12], radii: [30, 28], height: 6.0 },
  ] as IslandHill[],

  heightAt(x: number, z: number): number {
    const distance = Math.hypot(x, z);
    if (distance >= this.shoreRadius) return this.seaFloor;

    let hillSum = 0;
    for (const hill of this.hills) {
      const dx = (x - hill.center[0]) / hill.radii[0];
      const dz = (z - hill.center[1]) / hill.radii[1];
      const r2 = dx * dx + dz * dz;
      if (r2 < 1) {
        // C2-smooth quintic foothill curve transitioning seamlessly from flat meadow into sculpted peaks
        const bell = quinticSmooth(1 - Math.sqrt(r2));
        const ridgeWave = 1 - Math.abs(Math.sin(x * 0.11 + z * 0.09) * Math.cos(z * 0.08 - x * 0.06));
        const ridgeDetail = 0.92 + 0.16 * ridgeWave * (1 - r2);
        let hPeak = hill.height * Math.pow(bell, 0.84) * ridgeDetail;
        // Terraced, ridged shelves on mid-to-upper hill/mountain flanks
        if (hPeak > 2.6) {
          const stepH = 2.35;
          const phase = (hPeak - 2.6) / stepH;
          const fl = Math.floor(phase);
          const fr = phase - fl;
          // Flat terrace shelf top + crisp riser lip
          const shelfFrac = fr - Math.sin(fr * Math.PI * 2) * 0.24;
          const terracedH = 2.6 + (fl + shelfFrac) * stepH;
          const terraceBlend = Math.min(0.68, (hPeak - 2.6) / 7.5);
          hPeak = hPeak * (1 - terraceBlend) + terracedH * terraceBlend;
        }
        hillSum = Math.max(hillSum, hPeak);
      }
    }

    const rInfo = IslandRiver.closest(x, z);
    const tDist = TerrainPaths.distanceTo(x, z);

    // Gently lower hills approaching river & dirt trail with C2 curve so banks never pinch sharply
    const riverHillMask = quinticSmooth((rInfo.dist - 8.2) / 15.5);
    const trailHillMask = 0.28 + 0.72 * quinticSmooth((tDist - 3.2) / 10.5);
    let result = this.baseTop + hillSum * riverHillMask * trailHillMask;

    // Slight undulating forest floor variation
    result += Math.sin(x * 0.09) * Math.cos(z * 0.09) * 0.22;

    // Carved Dirt Forest Road: sunken centre (-0.46m trough) + raised shoulders (+0.16m flanking berm)
    if (tDist < 4.8 && rInfo.dist > 6.0) {
      const inner = 1.75;
      const shoulderPeak = 2.65;
      const outer = 4.8;
      if (tDist <= inner) {
        const u = tDist / inner;
        // Sunken centre deepest along the center rut, rising slightly toward the inner curb
        result -= 0.46 - 0.11 * (u * u);
      } else if (tDist <= shoulderPeak) {
        const s = quinticSmooth((tDist - inner) / (shoulderPeak - inner));
        // Transition from sunken track edge (-0.35m) up onto the raised shoulder berm (+0.16m)
        result += -0.35 * (1 - s) + 0.16 * s;
      } else {
        const s = quinticSmooth((tDist - shoulderPeak) / (outer - shoulderPeak));
        result += 0.16 * (1 - s);
      }
    }

    // Recessed Meandering Riverbed & Gracefully Curved Banks (vertical-to-horizontal S-curve)
    const riverInner = 4.4;
    const riverBank = 10.6;
    if (distance < this.shoreRadius - 2.0 && rInfo.dist < riverBank) {
      const bedDepth = this.waterLevel - 1.38;
      if (rInfo.dist <= riverInner) {
        result = bedDepth;
      } else {
        const s = (rInfo.dist - riverInner) / (riverBank - riverInner);
        const smooth = quinticSmooth(s);
        result = bedDepth * (1 - smooth) + result * smooth;
      }
    }

    // Carve ONLY the level walkable approach apron & outer mouth threshold (lz in [-1.0..+8.0])
    // so the hillside rises cleanly above the cave roof before the portal cutout ends!
    const { lx, lz } = toMountainCaveLocal(x, z);
    if (lz >= -6.5 && lz <= 10.5 && Math.abs(lx) <= 8.5) {
      const mouthDx = Math.max(0, Math.abs(lx) - 3.0);
      const mouthDz = Math.max(0, -1.0 - lz, lz - 3.6);
      const mouthDist = Math.hypot(mouthDx, mouthDz);
      const blendSpan = lz > 1.8 && Math.abs(lx) < 5.5 ? 6.6 : lz <= -1.0 ? 2.4 : 3.2;
      if (mouthDist < blendSpan) {
        const targetCaveGround = MountainCave.floorY - 0.14;
        const smooth = quinticSmooth(mouthDist / blendSpan);
        result = targetCaveGround * (1 - smooth) + result * smooth;
      }
    }

    // Taper smoothly at the island coastal shore edge with a quintic beach curve
    if (distance > this.radius - 6.5) {
      const t = quinticSmooth(
        (distance - (this.radius - 6.5)) / (this.shoreRadius - (this.radius - 6.5))
      );
      result = result * (1 - t) + (this.waterLevel - 0.72) * t;
    }

    return result;
  },

  boardToWorld(point: BoardPoint): [number, number] {
    return [
      (point.x - 0.5) * 2 * this.radius,
      (point.y - 0.5) * 2 * this.radius,
    ];
  },

  worldToBoard(x: number, z: number): BoardPoint {
    const bx = Math.min(0.95, Math.max(0.05, x / (2 * this.radius) + 0.5));
    const by = Math.min(0.95, Math.max(0.05, z / (2 * this.radius) + 0.5));
    return { x: bx, y: by };
  },
};

export const IslandRiver = (() => {
  const samples: { x: number; z: number; tx: number; tz: number }[] = [];
  const count = 200;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const x = -164 + t * 328;
    const z = Math.sin(x * 0.036) * 32 + Math.cos(x * 0.017) * 16 + 6;
    samples.push({ x, z, tx: 1, tz: 0 });
  }
  for (let i = 0; i < count; i++) {
    const prev = samples[Math.max(0, i - 1)];
    const next = samples[Math.min(count - 1, i + 1)];
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.max(0.001, Math.hypot(dx, dz));
    samples[i].tx = dx / len;
    samples[i].tz = dz / len;
  }

  const xs = new Float64Array(count);
  const zs = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    xs[i] = samples[i].x;
    zs[i] = samples[i].z;
  }
  const invSpanX = (count - 1) / 328;

  const findBestIndex = (x: number, z: number): { idx: number; distSq: number } => {
    const i0 = Math.max(0, Math.min(count - 1, Math.round((x + 164) * invSpanX)));
    let bestIdx = i0;
    const dx0 = xs[i0] - x;
    const dz0 = zs[i0] - z;
    let bestDistSq = dx0 * dx0 + dz0 * dz0;
    for (let i = i0 + 1; i < count; i++) {
      const dx = xs[i] - x;
      const dxSq = dx * dx;
      if (dxSq >= bestDistSq) break;
      const dz = zs[i] - z;
      const dSq = dxSq + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
    for (let i = i0 - 1; i >= 0; i--) {
      const dx = xs[i] - x;
      const dxSq = dx * dx;
      if (dxSq >= bestDistSq) break;
      const dz = zs[i] - z;
      const dSq = dxSq + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
    return { idx: bestIdx, distSq: bestDistSq };
  };

  return {
    samples,
    closest(x: number, z: number): { dist: number; tx: number; tz: number; cx: number; cz: number } {
      const { idx, distSq } = findBestIndex(x, z);
      const best = samples[idx];
      return { dist: Math.sqrt(distSq), tx: best.tx, tz: best.tz, cx: best.x, cz: best.z };
    },
    distanceTo(x: number, z: number): number {
      const i0 = Math.max(0, Math.min(count - 1, Math.round((x + 164) * invSpanX)));
      const dx0 = xs[i0] - x;
      const dz0 = zs[i0] - z;
      let bestDistSq = dx0 * dx0 + dz0 * dz0;
      for (let i = i0 + 1; i < count; i++) {
        const dx = xs[i] - x;
        const dxSq = dx * dx;
        if (dxSq >= bestDistSq) break;
        const dz = zs[i] - z;
        const dSq = dxSq + dz * dz;
        if (dSq < bestDistSq) bestDistSq = dSq;
      }
      for (let i = i0 - 1; i >= 0; i--) {
        const dx = xs[i] - x;
        const dxSq = dx * dx;
        if (dxSq >= bestDistSq) break;
        const dz = zs[i] - z;
        const dSq = dxSq + dz * dz;
        if (dSq < bestDistSq) bestDistSq = dSq;
      }
      return Math.sqrt(bestDistSq);
    },
  };
})();

export const TerrainPaths = (() => {
  const start: [number, number] = [
    (0.14 - 0.5) * 2 * IslandTerrain.radius,
    (0.8 - 0.5) * 2 * IslandTerrain.radius,
  ];
  const end: [number, number] = [
    (0.88 - 0.5) * 2 * IslandTerrain.radius,
    (0.24 - 0.5) * 2 * IslandTerrain.radius,
  ];
  const control: [number, number] = [
    (start[0] + end[0]) * 0.5 + 32.0,
    (start[1] + end[1]) * 0.5 + 24.0,
  ];
  const samples: { x: number; z: number; tx: number; tz: number }[] = [];
  const count = 220;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const om = 1 - t;
    const wobble = Math.sin(t * Math.PI * 5) * 9.5;
    const x = om * om * start[0] + 2 * om * t * control[0] + t * t * end[0] + wobble * 0.45;
    const z = om * om * start[1] + 2 * om * t * control[1] + t * t * end[1] - wobble * 0.85;
    samples.push({ x, z, tx: 1, tz: 0 });
  }
  for (let i = 0; i < count; i++) {
    const prev = samples[Math.max(0, i - 1)];
    const next = samples[Math.min(count - 1, i + 1)];
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.max(0.001, Math.hypot(dx, dz));
    samples[i].tx = dx / len;
    samples[i].tz = dz / len;
  }
  return {
    start,
    end,
    samples,
    closest(x: number, z: number): { dist: number; tx: number; tz: number } {
      let bestDistSq = Number.POSITIVE_INFINITY;
      let best = samples[0];
      for (let i = 0; i < count; i++) {
        const s = samples[i];
        const dx = s.x - x;
        const dz = s.z - z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          best = s;
        }
      }
      return { dist: Math.sqrt(bestDistSq), tx: best.tx, tz: best.tz };
    },
    distanceTo(x: number, z: number): number {
      return this.closest(x, z).dist;
    },
  };
})();

export const RiverCrossing = (() => {
  // Locate where TerrainPaths crosses IslandRiver so a sturdy wooden bridge spans it
  let bestDist = Number.POSITIVE_INFINITY;
  let crossSample = TerrainPaths.samples[Math.floor(TerrainPaths.samples.length / 2)];
  for (const s of TerrainPaths.samples) {
    const d = IslandRiver.distanceTo(s.x, s.z);
    if (d < bestDist) {
      bestDist = d;
      crossSample = s;
    }
  }
  const yaw = Math.atan2(crossSample.tx, crossSample.tz);
  return {
    x: crossSample.x,
    z: crossSample.z,
    tx: crossSample.tx,
    tz: crossSample.tz,
    yaw,
    halfLength: 9.2,
    halfWidth: 2.35,
    deckY: 0.42,
  };
})();

export function getEnvironmentType(level?: Partial<GameLevel> | null): EnvironmentType {
  if (!level) return 'openWorld';
  if (level.environmentType) return level.environmentType;

  const n = (level.name ?? '').toLowerCase();
  if (n.includes('dungeon') || n.includes('vault') || n.includes('outer gate') || n.includes('crypt')) {
    return 'dungeon';
  }
  if (n.includes('throne') || n.includes('castle') || (n.includes('courtyard') && level.biome === 'meadow')) {
    return 'castle';
  }
  if (n.includes('cliff') || n.includes('bridge') || n.includes('platform')) {
    return 'sideScroller';
  }
  if (n.includes('crater') || n.includes('orbital') || n.includes('base')) {
    return 'scifi';
  }
  if (level.cameraMode === 'sideScroll') return 'sideScroller';
  if (level.biome === 'cave' || level.sky === 'cave') return 'dungeon';
  return 'openWorld';
}

export function getTerrainRadius(terrain?: Pick<TerrainData, 'worldRadius'> | null): number {
  return terrain?.worldRadius && terrain.worldRadius > 0
    ? terrain.worldRadius
    : IslandTerrain.radius;
}

export function getTerrainShoreRadius(terrain?: Pick<TerrainData, 'worldRadius'> | null): number {
  const r = getTerrainRadius(terrain);
  return r === IslandTerrain.radius ? IslandTerrain.shoreRadius : r * 1.05;
}

export function getLevelWorldRadius(level?: Partial<GameLevel> | null): number {
  const env = getEnvironmentType(level);
  if (env === 'dungeon') return 42;
  if (env === 'castle') return 46;
  if (env === 'sideScroller') return 56;
  if (level?.worldRadius && level.worldRadius > 0) return level.worldRadius;
  return getTerrainRadius(level?.terrain);
}

export function levelBoardToWorld(level: Partial<GameLevel> | null | undefined, point: BoardPoint): [number, number] {
  const env = getEnvironmentType(level);
  if (env === 'sideScroller') {
    return [
      (point.x - 0.5) * 108,
      (point.y - 0.5) * 3.8,
    ];
  }
  if (env === 'dungeon') {
    return [
      (point.x - 0.5) * 76,
      (point.y - 0.5) * 76,
    ];
  }
  if (env === 'castle') {
    return [
      (point.x - 0.5) * 84,
      (point.y - 0.5) * 84,
    ];
  }
  const r = getLevelWorldRadius(level);
  return [(point.x - 0.5) * 2 * r, (point.y - 0.5) * 2 * r];
}

export function levelWorldToBoard(level: Partial<GameLevel> | null | undefined, x: number, z: number): BoardPoint {
  const env = getEnvironmentType(level);
  if (env === 'sideScroller') {
    return {
      x: Math.min(0.95, Math.max(0.05, x / 108 + 0.5)),
      y: Math.min(0.95, Math.max(0.05, z / 3.8 + 0.5)),
    };
  }
  if (env === 'dungeon') {
    return {
      x: Math.min(0.95, Math.max(0.05, x / 76 + 0.5)),
      y: Math.min(0.95, Math.max(0.05, z / 76 + 0.5)),
    };
  }
  if (env === 'castle') {
    return {
      x: Math.min(0.95, Math.max(0.05, x / 84 + 0.5)),
      y: Math.min(0.95, Math.max(0.05, z / 84 + 0.5)),
    };
  }
  const r = getLevelWorldRadius(level);
  return {
    x: Math.min(0.95, Math.max(0.05, x / (2 * r) + 0.5)),
    y: Math.min(0.95, Math.max(0.05, z / (2 * r) + 0.5)),
  };
}

export const SIDE_SCROLLER_SEGMENTS: SidePlatformSegment[] = [
  { minX: -56, maxX: -28, y: 0.2, thickness: 4.5, style: 'cliff' },
  { minX: -25, maxX: -14, y: 1.7, thickness: 1.2, style: 'bridge' },
  { minX: -11, maxX: 6, y: 0.8, thickness: 4.5, style: 'cliff' },
  { minX: 9, maxX: 20, y: 2.5, thickness: 1.2, style: 'stone' },
  { minX: 23, maxX: 37, y: 1.4, thickness: 4.5, style: 'cliff' },
  { minX: 39.5, maxX: 56, y: 2.6, thickness: 4.5, style: 'cliff' },
];

export function getSideScrollerThemeLayers(theme: SideScrollerThemeId): SideScrollerLayersConfig {
  switch (theme) {
    case 'jungleCanopy':
      return {
        foregroundStyle: 'jungleFraming',
        foregroundColor: '#1F4D2A',
        heroLaneColor: '#4F772D',
        heroTrimColor: '#8C5E34',
        midgroundStyle: 'jungleTreesAndVines',
        midgroundColor: '#2D6A4F',
        farStyle: 'jungleMistCanopy',
        farColor: '#74C69D',
        liquidType: 'water',
        liquidLevelY: -5.8,
        liquidColor: '#2A9D8F',
      };
    case 'underwaterCoral':
      return {
        foregroundStyle: 'coralSilhouette',
        foregroundColor: '#114B5F',
        heroLaneColor: '#E9C46A',
        heroTrimColor: '#F4A261',
        midgroundStyle: 'coralReefAndKelp',
        midgroundColor: '#1B7F79',
        farStyle: 'deepOceanRays',
        farColor: '#0B3954',
        liquidType: 'water',
        liquidLevelY: 22.0,
        liquidColor: '#1CA3EC',
      };
    case 'volcanicForge':
      return {
        foregroundStyle: 'cavernStalactites',
        foregroundColor: '#2B1B17',
        heroLaneColor: '#4A3B39',
        heroTrimColor: '#EA580C',
        midgroundStyle: 'volcanicSpires',
        midgroundColor: '#3F2724',
        farStyle: 'volcanoPeaks',
        farColor: '#7C2D12',
        liquidType: 'lava',
        liquidLevelY: -4.8,
        liquidColor: '#F97316',
      };
    case 'crystalCavern':
      return {
        foregroundStyle: 'cavernStalactites',
        foregroundColor: '#1E1B4B',
        heroLaneColor: '#4338CA',
        heroTrimColor: '#38BDF8',
        midgroundStyle: 'crystalCaverns',
        midgroundColor: '#312E81',
        farStyle: 'cavernVault',
        farColor: '#1E1B4B',
        liquidType: 'water',
        liquidLevelY: -6.0,
        liquidColor: '#22D3EE',
      };
    case 'skyTemple':
      return {
        foregroundStyle: 'none',
        foregroundColor: '#64748B',
        heroLaneColor: '#E2E8F0',
        heroTrimColor: '#F59E0B',
        midgroundStyle: 'floatingTemples',
        midgroundColor: '#94A3B8',
        farStyle: 'cloudPillars',
        farColor: '#DBEAFE',
        liquidType: 'mist',
        liquidLevelY: -6.5,
        liquidColor: '#E0F2FE',
      };
    case 'sunnyCliffs':
    default:
      return {
        foregroundStyle: 'shrubsAndRocks',
        foregroundColor: '#39414E',
        heroLaneColor: '#6E9F4E',
        heroTrimColor: '#9C6638',
        midgroundStyle: 'cliffsAndPines',
        midgroundColor: '#616E7D',
        farStyle: 'alpineMountains',
        farColor: '#9EB3C8',
        liquidType: 'water',
        liquidLevelY: -6.2,
        liquidColor: '#38BDF8',
      };
  }
}

export function createSideScrollerPresetConfig(
  layoutStyle: SideScrollerLayoutStyle,
  themeOverride?: SideScrollerThemeId
): SideScrollerConfig {
  const defaultTheme: SideScrollerThemeId =
    themeOverride ??
    (layoutStyle === 'layeredJungle'
      ? 'jungleCanopy'
      : layoutStyle === 'underwater'
      ? 'underwaterCoral'
      : layoutStyle === 'verticalClimber'
      ? 'volcanicForge'
      : layoutStyle === 'skyTemple'
      ? 'skyTemple'
      : layoutStyle === 'cavern'
      ? 'crystalCavern'
      : 'sunnyCliffs');
  const layers = getSideScrollerThemeLayers(defaultTheme);

  if (layoutStyle === 'verticalClimber') {
    return {
      layoutStyle: 'verticalClimber',
      theme: defaultTheme,
      layers,
      gravityScale: 1.0,
      swimPhysics: false,
      segments: [
        { id: 'v_base', minX: -36, maxX: 36, y: 0.2, thickness: 4.5, style: 'girder', oneWay: false },
        { id: 'v_tier1_l', minX: -32, maxX: -2, y: 4.2, thickness: 0.9, style: 'girder', oneWay: true },
        { id: 'v_tier1_r', minX: 4, maxX: 32, y: 4.8, thickness: 0.9, style: 'girder', oneWay: true },
        { id: 'v_tier2_l', minX: -28, maxX: 8, y: 8.8, thickness: 0.9, style: 'girder', oneWay: true },
        { id: 'v_tier2_r', minX: 12, maxX: 32, y: 9.4, thickness: 0.9, style: 'girder', oneWay: true },
        { id: 'v_tier3_c', minX: -24, maxX: 26, y: 13.4, thickness: 0.9, style: 'girder', oneWay: true },
        { id: 'v_summit', minX: -16, maxX: 18, y: 17.6, thickness: 1.1, style: 'stone', oneWay: true },
      ],
      vines: [
        { id: 'lad_1', kind: 'ladder', x: 14, bottomY: 0.2, topY: 4.9 },
        { id: 'lad_2', kind: 'ladder', x: -16, bottomY: 4.2, topY: 8.9 },
        { id: 'lad_3', kind: 'ladder', x: 4, bottomY: 8.8, topY: 13.5 },
        { id: 'lad_4', kind: 'ladder', x: -8, bottomY: 13.4, topY: 17.7 },
      ],
      secretRooms: [
        {
          id: 'sec_climber_vault',
          name: 'Hidden Boiler Loft',
          entranceX: -29,
          entranceY: 4.2,
          roomCenterX: 46,
          roomCenterY: 6.0,
          width: 12,
          height: 6,
          floorColor: '#3B2820',
          wallColor: '#1E1514',
          accentColor: '#F59E0B',
          exitX: 41,
          exitY: 6.0,
        },
      ],
    };
  }

  if (layoutStyle === 'layeredJungle') {
    return {
      layoutStyle: 'layeredJungle',
      theme: defaultTheme,
      layers,
      gravityScale: 1.0,
      swimPhysics: false,
      segments: [
        { id: 'j_floor_1', minX: -54, maxX: -18, y: 0.2, thickness: 4.5, style: 'jungleFloor', oneWay: false },
        { id: 'j_branch_1', minX: -32, maxX: -14, y: 4.0, thickness: 0.85, style: 'branch', oneWay: true },
        { id: 'j_floor_2', minX: -13, maxX: 18, y: 0.4, thickness: 4.5, style: 'jungleFloor', oneWay: false },
        { id: 'j_branch_2', minX: -6, maxX: 14, y: 4.6, thickness: 0.85, style: 'branch', oneWay: true },
        { id: 'j_canopy_top', minX: 4, maxX: 24, y: 8.4, thickness: 0.85, style: 'branch', oneWay: true },
        { id: 'j_floor_3', minX: 23, maxX: 54, y: 1.1, thickness: 4.5, style: 'jungleFloor', oneWay: false },
        { id: 'j_branch_3', minX: 28, maxX: 46, y: 5.1, thickness: 0.85, style: 'branch', oneWay: true },
      ],
      vines: [
        { id: 'vine_1', kind: 'vine', x: -15.5, bottomY: 1.2, topY: 7.4 },
        { id: 'vine_2', kind: 'vine', x: 3.0, bottomY: 0.5, topY: 8.8 },
        { id: 'vine_3', kind: 'vine', x: 20.5, bottomY: 1.5, topY: 7.6 },
      ],
      secretRooms: [
        {
          id: 'sec_jungle_hollow',
          name: 'Secret Banana Hollow',
          entranceX: -2,
          entranceY: 0.4,
          roomCenterX: 0,
          roomCenterY: -13.0,
          width: 16,
          height: 6.5,
          floorColor: '#3B5E2B',
          wallColor: '#1E3119',
          accentColor: '#FACC15',
          exitX: -6,
          exitY: -13.0,
        },
      ],
    };
  }

  if (layoutStyle === 'underwater') {
    return {
      layoutStyle: 'underwater',
      theme: defaultTheme,
      layers,
      gravityScale: 0.38,
      swimPhysics: true,
      segments: [
        { id: 'u_reef_1', minX: -54, maxX: -20, y: 0.2, thickness: 4.5, style: 'coral', oneWay: false },
        { id: 'u_shelf_1', minX: -28, maxX: -12, y: 4.4, thickness: 0.9, style: 'coral', oneWay: true },
        { id: 'u_reef_2', minX: -14, maxX: 16, y: -0.6, thickness: 4.5, style: 'coral', oneWay: false },
        { id: 'u_shelf_2', minX: -4, maxX: 14, y: 5.2, thickness: 0.9, style: 'coral', oneWay: true },
        { id: 'u_reef_3', minX: 22, maxX: 54, y: 0.8, thickness: 4.5, style: 'coral', oneWay: false },
      ],
      vines: [
        { id: 'bub_1', kind: 'bubbleStream', x: -17, bottomY: -1.0, topY: 8.5 },
        { id: 'bub_2', kind: 'bubbleStream', x: 19, bottomY: -0.5, topY: 9.2 },
      ],
      secretRooms: [
        {
          id: 'sec_sunken_grotto',
          name: 'Sunken Pearl Grotto',
          entranceX: 6,
          entranceY: -0.6,
          roomCenterX: 0,
          roomCenterY: -13.5,
          width: 16,
          height: 7,
          floorColor: '#0E7490',
          wallColor: '#083344',
          accentColor: '#38BDF8',
          exitX: -6,
          exitY: -13.5,
        },
      ],
    };
  }

  // flat2D / skyTemple / cavern default layout
  const defaultStyle =
    layoutStyle === 'skyTemple' ? 'cloud' : layoutStyle === 'cavern' ? 'crystal' : 'cliff';
  return {
    layoutStyle,
    theme: defaultTheme,
    layers,
    gravityScale: 1.0,
    swimPhysics: false,
    segments: SIDE_SCROLLER_SEGMENTS.map((seg, i) => ({
      ...seg,
      id: `flat_${i}`,
      style: i === 1 ? 'bridge' : i === 3 ? 'stone' : defaultStyle,
      oneWay: i === 1 || i === 3,
    })),
    vines:
      layoutStyle === 'cavern'
        ? [{ id: 'lad_cav_1', kind: 'ladder', x: 9.5, bottomY: 0.8, topY: 2.6 }]
        : [],
    secretRooms: [],
  };
}

export function getSideScrollerConfig(level?: Partial<GameLevel> | null): SideScrollerConfig {
  if (level?.sideScrollerConfig && Array.isArray(level.sideScrollerConfig.segments)) {
    return level.sideScrollerConfig;
  }
  const layers = getSideScrollerThemeLayers('sunnyCliffs');
  return {
    layoutStyle: 'flat2D',
    theme: 'sunnyCliffs',
    segments: SIDE_SCROLLER_SEGMENTS.map((s, idx) => ({ ...s, id: `seg_${idx}` })),
    vines: [],
    secretRooms: [],
    layers,
    gravityScale: 1.0,
    swimPhysics: false,
  };
}

export function getSideScrollerSegments(level?: Partial<GameLevel> | null): SidePlatformSegment[] {
  const cfg = level?.sideScrollerConfig;
  const baseSegs =
    cfg && Array.isArray(cfg.segments) && cfg.segments.length > 0
      ? cfg.segments
      : SIDE_SCROLLER_SEGMENTS;
  if (!cfg?.secretRooms?.length) return baseSegs;
  const roomFloors: SidePlatformSegment[] = cfg.secretRooms.map((r) => ({
    id: `secfloor_${r.id}`,
    minX: r.roomCenterX - r.width * 0.5,
    maxX: r.roomCenterX + r.width * 0.5,
    y: r.roomCenterY,
    thickness: 1.4,
    style: 'stone',
    color: r.floorColor,
    oneWay: false,
    isSecretFloor: true,
  }));
  return [...baseSegs, ...roomFloors];
}

export function sampleSideScrollerSurfaceAtY(
  level: GameLevel,
  x: number,
  z: number,
  actorY: number,
  allowDropThrough = false
): number {
  const cfg = level?.sideScrollerConfig;
  const halfWidth = (cfg?.heroLaneWidth ?? 3.6) * 0.5;
  if (Math.abs(z) > halfWidth) return -28;
  if (cfg?.platformerStyle === 'organic' && level.terrain) {
    const terrainH = sampleTerrainHeight(level.terrain, x, z);
    const segs = getSideScrollerSegments(level);
    let bestY = terrainH;
    for (const seg of segs) {
      if (x >= seg.minX && x <= seg.maxX) {
        if (allowDropThrough && seg.oneWay) continue;
        if (seg.y <= actorY + 0.65 && seg.y > bestY) {
          bestY = seg.y;
        }
      }
    }
    return bestY;
  }
  const segs = getSideScrollerSegments(level);
  let bestY = -28;
  for (const seg of segs) {
    if (x >= seg.minX && x <= seg.maxX) {
      if (allowDropThrough && seg.oneWay) continue;
      if (seg.y <= actorY + 0.65 && seg.y > bestY) {
        bestY = seg.y;
      }
    }
  }
  return bestY;
}


export function inferPropPresetForCollision(name?: string, explicit?: PropPresetId): PropPresetId | undefined {
  if (explicit) return explicit;
  const lower = (name ?? '').toLowerCase();
  if (lower.includes('crafting') || lower.includes('workbench') || lower.includes('anvil') || lower.includes('bench')) {
    return 'craftingBench';
  }
  if (lower.includes('tavern') || lower.includes('inn')) return 'tavern';
  if (lower.includes('cottage') || lower.includes('burrow') || lower.includes('home')) return 'cottage';
  if (lower.includes('dock') || lower.includes('pier') || lower.includes('jetty')) return 'dock';
  if (lower.includes('campfire') || lower.includes('bonfire')) return 'campfire';
  if (lower.includes('plinth') || lower.includes('waystone') || lower.includes('save point')) {
    return 'savePlinth';
  }
  if (lower.includes('ramp') || lower.includes('jump')) return 'ramp';
  if (lower.includes('flight') || lower.includes('fly cube') || lower.includes('wing cube')) {
    return 'flightCube';
  }
  if (lower.includes('boost') || lower.includes('turbo pad')) return 'boostPad';
  if (lower.includes('barrier') || lower.includes('barricade')) return 'roadBarrier';
  if (lower.includes('arch') || lower.includes('gate')) return 'checkpointArch';
  if (lower.includes('signpost')) return 'signpost';
  return undefined;
}

export interface WalkInBuildingSpec {
  buildingType:
    | 'tavern'
    | 'blacksmith'
    | 'apothecary'
    | 'bakery'
    | 'butcher'
    | 'greengrocer'
    | 'cottage'
    | 'stoneShrine'
    | 'scifiBuilding'
    | 'modernBuilding'
    | 'castle';
  halfW: number;
  halfD: number;
  doorHalfW: number;
  floorOffset: number;
  wallHeight: number;
  wallThick: number;
  hasSecondStory?: boolean;
  secondStoryFloorOffset?: number;
  secondStoryDeck?: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  };
  staircase?: {
    minX: number;
    maxX: number;
    bottomZ: number;
    topZ: number;
    bottomY: number;
    topY: number;
  };
  hasDungeon?: boolean;
  dungeonFloorOffset?: number;
  dungeonDeck?: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  };
  dungeonStaircase?: {
    minX: number;
    maxX: number;
    topZ: number;
    bottomZ: number;
    topY: number;
    bottomY: number;
  };
}

export function getWalkInBuildingSpec(ent: {
  kind?: string;
  name?: string;
  notes?: string;
  propPreset?: PropPresetId;
  scale?: number;
}): WalkInBuildingSpec | null {
  if (ent.kind && ent.kind !== 'prop') return null;
  const lowerName = (ent.name ?? '').toLowerCase();
  const lowerNotes = (ent.notes ?? '').toLowerCase();
  const s = Math.max(0.65, ent.scale ?? 1);

  // Never misclassify explicit non-building RPG props (villagers, dogs, horses, splashers,
  // watchtowers, watermills, bridges, signposts, stalls, fences, wells, flora) as walk-in buildings!
  const isExplicitBuildingNote =
    lowerNotes.includes('rpg walk-in building') || lowerNotes.includes('rpg building:');
  if (!isExplicitBuildingNote) {
    if (
      /rpg prop:\s*(rakingvillager|butcherdog|splashingchild|tetheredhorses|freepasturehorse|villagedog|chicken|pasturecow|pasturepig|crossroadssignpost|marketstall|hanginglamppost|fence|well|watermill|windmill|watchtower|stonearchbridge|ropebridge|rugbeating|woodchopper|gossip|chasekids|animalmeeting|sleepingbear|beehive|roadrider|lantern|runepuzzle|stonepillar|weatheredstonepath|tropicaltree|exoticplant|fern|hollowmagictree)\b/i.test(
        lowerNotes
      ) ||
      /\b(dog|terrier|collie|horse|horses|steed|mare|sweeper|splasher|signpost|lamp post|lantern|fence|chicken|hen|rooster|cow|pig|beehive|rider|kids|neighbors|gossip|beater|chopper|bear|bridge|watchtower|watermill|windmill|well|stall|cart|bench|fountain|oak)\b/.test(
        lowerName
      )
    ) {
      return null;
    }
  }

  if (
    lowerName.includes('tavern') ||
    /\binn\b/.test(lowerName) ||
    lowerNotes.includes('tavern') ||
    ent.propPreset === 'tavern'
  ) {
    return {
      buildingType: 'tavern',
      halfW: 7.2 * s,
      halfD: 5.8 * s,
      doorHalfW: 1.35 * s,
      floorOffset: 0.16,
      wallHeight: 6.4 * s,
      wallThick: 0.36 * s,
      hasSecondStory: true,
      secondStoryFloorOffset: 2.85 * s,
      secondStoryDeck: {
        minX: -6.85 * s,
        maxX: 6.85 * s,
        minZ: -5.45 * s,
        maxZ: 0.45 * s,
      },
      staircase: {
        minX: -6.85 * s,
        maxX: -5.15 * s,
        bottomZ: 3.55 * s,
        topZ: 0.45 * s,
        bottomY: 0.16 * s,
        topY: 2.85 * s,
      },
    };
  }
  if (
    lowerName.includes('blacksmith') ||
    lowerName.includes('smithy') ||
    /\bforge\b/.test(lowerName) ||
    lowerNotes.includes('blacksmith')
  ) {
    return {
      buildingType: 'blacksmith',
      halfW: 6.0 * s,
      halfD: 4.8 * s,
      doorHalfW: 1.35 * s,
      floorOffset: 0.16,
      wallHeight: 5.4 * s,
      wallThick: 0.34 * s,
    };
  }
  if (
    lowerName.includes('apothecary') ||
    lowerName.includes('alchemist') ||
    lowerName.includes('potion shop') ||
    lowerNotes.includes('apothecary')
  ) {
    return {
      buildingType: 'apothecary',
      halfW: 5.8 * s,
      halfD: 4.8 * s,
      doorHalfW: 1.28 * s,
      floorOffset: 0.16,
      wallHeight: 6.0 * s,
      wallThick: 0.34 * s,
      hasSecondStory: true,
      secondStoryFloorOffset: 2.75 * s,
      secondStoryDeck: {
        minX: -5.45 * s,
        maxX: 5.45 * s,
        minZ: -4.45 * s,
        maxZ: 0.35 * s,
      },
      staircase: {
        minX: 3.75 * s,
        maxX: 5.35 * s,
        bottomZ: 3.35 * s,
        topZ: 0.35 * s,
        bottomY: 0.16 * s,
        topY: 2.75 * s,
      },
    };
  }
  if (
    lowerName.includes('bakery') ||
    lowerName.includes('bakehouse') ||
    lowerNotes.includes('bakery')
  ) {
    return {
      buildingType: 'bakery',
      halfW: 5.8 * s,
      halfD: 4.8 * s,
      doorHalfW: 1.32 * s,
      floorOffset: 0.16,
      wallHeight: 6.0 * s,
      wallThick: 0.34 * s,
      hasSecondStory: true,
      secondStoryFloorOffset: 2.75 * s,
      secondStoryDeck: {
        minX: -5.45 * s,
        maxX: 5.45 * s,
        minZ: -4.45 * s,
        maxZ: 0.35 * s,
      },
      staircase: {
        minX: -5.35 * s,
        maxX: -3.75 * s,
        bottomZ: 3.35 * s,
        topZ: 0.35 * s,
        bottomY: 0.16 * s,
        topY: 2.75 * s,
      },
    };
  }
  if (
    lowerName.includes('butcher') ||
    /\bmeats\b/.test(lowerName) ||
    lowerNotes.includes('butcher')
  ) {
    return {
      buildingType: 'butcher',
      halfW: 5.6 * s,
      halfD: 4.6 * s,
      doorHalfW: 1.28 * s,
      floorOffset: 0.16,
      wallHeight: 5.9 * s,
      wallThick: 0.32 * s,
      hasSecondStory: true,
      secondStoryFloorOffset: 2.72 * s,
      secondStoryDeck: {
        minX: -5.25 * s,
        maxX: 5.25 * s,
        minZ: -4.25 * s,
        maxZ: 0.35 * s,
      },
      staircase: {
        minX: 3.55 * s,
        maxX: 5.15 * s,
        bottomZ: 3.25 * s,
        topZ: 0.35 * s,
        bottomY: 0.16 * s,
        topY: 2.72 * s,
      },
    };
  }
  if (
    lowerName.includes('greengrocer') ||
    lowerName.includes('grocer') ||
    lowerName.includes('produce shop') ||
    lowerNotes.includes('greengrocer')
  ) {
    return {
      buildingType: 'greengrocer',
      halfW: 5.8 * s,
      halfD: 4.8 * s,
      doorHalfW: 1.35 * s,
      floorOffset: 0.16,
      wallHeight: 6.0 * s,
      wallThick: 0.34 * s,
      hasSecondStory: true,
      secondStoryFloorOffset: 2.75 * s,
      secondStoryDeck: {
        minX: -5.45 * s,
        maxX: 5.45 * s,
        minZ: -4.45 * s,
        maxZ: 0.35 * s,
      },
      staircase: {
        minX: -5.35 * s,
        maxX: -3.75 * s,
        bottomZ: 3.35 * s,
        topZ: 0.35 * s,
        bottomY: 0.16 * s,
        topY: 2.75 * s,
      },
    };
  }
  if (
    lowerName.includes('scifi') ||
    lowerName.includes('sci-fi') ||
    lowerName.includes('cyber') ||
    lowerName.includes('outpost') ||
    lowerName.includes('command center') ||
    lowerNotes.includes('scifibuilding')
  ) {
    return {
      buildingType: 'scifiBuilding',
      halfW: 6.4 * s,
      halfD: 5.2 * s,
      doorHalfW: 1.4 * s,
      floorOffset: 0.18,
      wallHeight: 5.8 * s,
      wallThick: 0.34 * s,
      hasSecondStory: true,
      secondStoryFloorOffset: 2.75 * s,
      secondStoryDeck: {
        minX: -6.05 * s,
        maxX: 6.05 * s,
        minZ: -4.85 * s,
        maxZ: 0.45 * s,
      },
      staircase: {
        minX: -6.05 * s,
        maxX: -4.45 * s,
        bottomZ: 3.45 * s,
        topZ: 0.45 * s,
        bottomY: 0.18 * s,
        topY: 2.75 * s,
      },
    };
  }
  if (
    lowerName.includes('modern') ||
    lowerName.includes('gallery') ||
    lowerName.includes('penthouse') ||
    /\blodge\b/.test(lowerName) ||
    lowerNotes.includes('modernbuilding')
  ) {
    return {
      buildingType: 'modernBuilding',
      halfW: 6.4 * s,
      halfD: 5.2 * s,
      doorHalfW: 1.4 * s,
      floorOffset: 0.16,
      wallHeight: 5.8 * s,
      wallThick: 0.34 * s,
      hasSecondStory: true,
      secondStoryFloorOffset: 2.75 * s,
      secondStoryDeck: {
        minX: -6.05 * s,
        maxX: 6.05 * s,
        minZ: -4.85 * s,
        maxZ: 0.45 * s,
      },
      staircase: {
        minX: -6.05 * s,
        maxX: -4.45 * s,
        bottomZ: 3.45 * s,
        topZ: 0.45 * s,
        bottomY: 0.16 * s,
        topY: 2.75 * s,
      },
    };
  }
  if (
    /\b(temple|shrine|sanctum)\b/.test(lowerName) ||
    lowerNotes.includes('stoneshrine') ||
    lowerNotes.includes('temple')
  ) {
    return {
      buildingType: 'stoneShrine',
      halfW: 5.6 * s,
      halfD: 5.2 * s,
      doorHalfW: 1.5 * s,
      floorOffset: 0.24,
      wallHeight: 5.6 * s,
      wallThick: 0.38 * s,
    };
  }
  if (
    /\b(cottage|cabin|house|manor|hall|homestead|farmhouse|shop)\b/.test(lowerName) ||
    lowerNotes.includes('cottage') ||
    ent.propPreset === 'cottage'
  ) {
    return {
      buildingType: 'cottage',
      halfW: 5.4 * s,
      halfD: 4.6 * s,
      doorHalfW: 1.25 * s,
      floorOffset: 0.16,
      wallHeight: 5.8 * s,
      wallThick: 0.32 * s,
      hasSecondStory: true,
      secondStoryFloorOffset: 2.70 * s,
      secondStoryDeck: {
        minX: -5.05 * s,
        maxX: 5.05 * s,
        minZ: -4.25 * s,
        maxZ: 0.35 * s,
      },
      staircase: {
        minX: 3.45 * s,
        maxX: 5.05 * s,
        bottomZ: 3.35 * s,
        topZ: 0.35 * s,
        bottomY: 0.16 * s,
        topY: 2.70 * s,
      },
    };
  }

  if (
    lowerName.includes('castle') ||
    lowerName.includes('keep') ||
    lowerName.includes('fortress') ||
    lowerNotes.includes('castle')
  ) {
    return {
      buildingType: 'castle',
      halfW: 9.2 * s,
      halfD: 11.2 * s,
      doorHalfW: 2.4 * s,
      floorOffset: 0.16,
      wallHeight: 7.6 * s,
      wallThick: 0.52 * s,
      hasSecondStory: true,
      secondStoryFloorOffset: 3.8 * s,
      secondStoryDeck: {
        minX: 3.4 * s,
        maxX: 8.2 * s,
        minZ: -9.8 * s,
        maxZ: -3.4 * s,
      },
      staircase: {
        minX: 6.0 * s,
        maxX: 7.8 * s,
        bottomZ: 1.5 * s,
        topZ: -3.4 * s,
        bottomY: 0.16,
        topY: 3.8 * s,
      },
      hasDungeon: true,
      dungeonFloorOffset: -5.8 * s,
      dungeonDeck: {
        minX: -8.2 * s,
        maxX: 8.2 * s,
        minZ: -10.2 * s,
        maxZ: 1.2 * s,
      },
      dungeonStaircase: {
        minX: -7.8 * s,
        maxX: -5.8 * s,
        topZ: 1.6 * s,
        bottomZ: -4.6 * s,
        topY: 0.16,
        bottomY: -5.8 * s,
      },
    };
  }
  return null;
}

export function isRopeBridgeEntity(ent: { kind?: string; name?: string; notes?: string }): boolean {
  if (ent.kind && ent.kind !== 'prop') return false;
  const lowerName = (ent.name ?? '').toLowerCase();
  const lowerNotes = (ent.notes ?? '').toLowerCase();
  return (
    lowerName.includes('rope bridge') ||
    lowerName.includes('slat bridge') ||
    lowerName.includes('broken slat') ||
    lowerNotes.includes('ropebridge')
  );
}

export function isStoneArchBridgeEntity(ent: { kind?: string; name?: string; notes?: string }): boolean {
  if (ent.kind && ent.kind !== 'prop') return false;
  const lowerName = (ent.name ?? '').toLowerCase();
  const lowerNotes = (ent.notes ?? '').toLowerCase();
  return (
    lowerNotes.includes('stonearchbridge') ||
    lowerName.includes('stone arch bridge') ||
    lowerName.includes('arched stone bridge')
  );
}


export function uid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

function terrainSlopeAt(x: number, z: number, r = 0.75): number {
  const h0 = IslandTerrain.heightAt(x, z);
  const h1 = IslandTerrain.heightAt(x + r, z);
  const h2 = IslandTerrain.heightAt(x - r, z);
  const h3 = IslandTerrain.heightAt(x, z + r);
  const h4 = IslandTerrain.heightAt(x, z - r);
  return Math.max(h0, h1, h2, h3, h4) - Math.min(h0, h1, h2, h3, h4);
}

export function evaluateVistaHeight(
  x: number,
  z: number,
  innerRadius: number,
  preset: VistaPresetId,
  mountainScale = 1
): number {
  if (preset === 'none') return IslandTerrain.waterLevel - 4.0;
  const dist = Math.hypot(x, z);
  if (dist <= innerRadius) return IslandTerrain.waterLevel - 3.2;

  const mtnScale = Math.max(0, Math.min(2.2, mountainScale));
  const hillScale = 0.28 + 0.72 * Math.min(1.4, mtnScale);

  const angle = Math.atan2(z, x);
  const span = Math.max(1, dist - innerRadius);
  const shoreRamp = Math.min(1, span / 26);
  const shoreSmooth = shoreRamp * shoreRamp * (3 - 2 * shoreRamp);

  // Rolling forested foothills in near ring (innerR..innerR+120), rising into multi-plane craggy peaks beyond
  const foothillWaves =
    Math.sin(angle * 5 + 0.6) * 2.8 +
    Math.cos(angle * 9 - 1.1) * 2.1 +
    Math.sin(x * 0.022) * Math.cos(z * 0.022) * 3.8 +
    Math.cos(angle * 15 + span * 0.032) * 1.4;

  // Mid-range rocky spur ridge between foreground foothills and far alpine wall
  const midSpurMask = Math.max(0, Math.min(1, (span - 18) / 85)) * Math.max(0, 1 - Math.max(0, (span - 125) / 90));
  const midSpur =
    (Math.abs(Math.sin(angle * 6.5 - 0.7)) * 12.5 +
      Math.abs(Math.cos(angle * 11.5 + 0.9)) * 7.5) *
    midSpurMask *
    hillScale;

  const ridgeMask = Math.max(0, Math.min(1, (span - 40) / 140));
  const rawMtnWaves =
    (Math.abs(Math.sin(angle * 3.5 + 0.4)) * 31 +
      Math.abs(Math.cos(angle * 7.0 - 0.8)) * 20 +
      Math.abs(Math.sin(angle * 13.0 + dist * 0.014)) * 12.5 +
      Math.abs(Math.cos(angle * 21.0 - dist * 0.019)) * 6.5) *
    mtnScale;

  // Smooth horizontal strata ledges / rock shelves carved into mid & upper mountain slopes
  const applyRockLedges = (elev: number): number => {
    if (elev < 6.5) return elev;
    const stepH = 7.4;
    const phase = (elev - 6.5) / stepH;
    const whole = Math.floor(phase);
    const frac = phase - whole;
    // Gently flatten shelf tops (0.58..0.92) while keeping steep cliff risers between shelves
    const terracedFrac = frac + Math.sin(frac * Math.PI * 2) * 0.14;
    const terraced = 6.5 + (whole + terracedFrac) * stepH;
    const blend = Math.min(0.72, (elev - 6.5) / 26);
    return elev * (1 - blend) + terraced * blend;
  };

  if (preset === 'coastalArchipelago') {
    const islandLobes = Math.sin(angle * 6 + 0.3) * Math.cos(dist * 0.022) + 0.18;
    if (islandLobes < 0) {
      return IslandTerrain.waterLevel - 2.4 + islandLobes * 2.0;
    }
    const rawHeight =
      1.4 +
      islandLobes * (5.2 + 11.5 * Math.min(1.5, mtnScale)) +
      midSpur * 0.55 +
      rawMtnWaves * ridgeMask * 0.68;
    const base = IslandTerrain.waterLevel + applyRockLedges(rawHeight);
    return (IslandTerrain.waterLevel - 2.8) * (1 - shoreSmooth) + base * shoreSmooth;
  }

  if (preset === 'mistyHills') {
    const rawHeight =
      2.0 +
      Math.max(0, foothillWaves + 3.2) * 1.35 * hillScale +
      midSpur * 0.6 +
      rawMtnWaves * ridgeMask * 0.56;
    const hillBase = IslandTerrain.waterLevel + applyRockLedges(rawHeight);
    return (IslandTerrain.waterLevel - 2.8) * (1 - shoreSmooth) + hillBase * shoreSmooth;
  }

  if (preset === 'volcanicPeaks') {
    const rawHeight =
      1.8 +
      Math.max(0, foothillWaves + 2.5) * hillScale +
      midSpur * 0.72 +
      Math.pow(ridgeMask, 0.86) *
        (rawMtnWaves * 1.42 + Math.abs(Math.sin(angle * 11)) * 15 * mtnScale);
    const crags = IslandTerrain.waterLevel + applyRockLedges(rawHeight);
    return (IslandTerrain.waterLevel - 2.8) * (1 - shoreSmooth) + crags * shoreSmooth;
  }

  // Default: alpineValley — lush forested valley foothills + stepped ledges + towering distant alpine range
  const rawHeight =
    2.2 +
    Math.max(0, foothillWaves + 3.0) * 1.2 * hillScale +
    midSpur * 0.75 +
    ridgeMask * ridgeMask * (rawMtnWaves * 1.32 + 9 * mtnScale);
  const valleyBase = IslandTerrain.waterLevel + applyRockLedges(rawHeight);
  return (IslandTerrain.waterLevel - 2.8) * (1 - shoreSmooth) + valleyBase * shoreSmooth;
}

export function defaultScatter(): ScatterItem[] {
  const items: ScatterItem[] = [];
  const treeKinds: ('pine' | 'oak' | 'birch')[] = ['pine', 'oak', 'birch'];

  // 1. Dense multi-species forest trees across the 312m forest island (Pine, Oak, Birch)
  for (let index = 0; index < 520; index++) {
    const angle = index * 2.39996; // Golden angle spiral for uniform organic forest spread
    const distance = 9 + Math.sqrt((index + 1) / 520) * (IslandTerrain.radius - 16);
    if (distance >= IslandTerrain.radius * 0.93) continue;
    const x = Math.cos(angle) * distance;
    const z = Math.sin(angle) * distance;
    if (TerrainPaths.distanceTo(x, z) <= 4.3) continue;
    if (IslandRiver.distanceTo(x, z) <= 8.2) continue;
    if (isNearMountainCaveEntrance(x, z)) continue;
    if (Math.hypot(x - TerrainPaths.start[0], z - TerrainPaths.start[1]) < 8.5) continue;
    if (Math.hypot(x - TerrainPaths.end[0], z - TerrainPaths.end[1]) < 8.5) continue;
    const h = IslandTerrain.heightAt(x, z);
    if (h < IslandTerrain.waterLevel + 0.5) continue;

    // Grove clustering via spatial trig so pine, oak, and birch feel natural
    const groveNoise = Math.sin(x * 0.032) + Math.cos(z * 0.032);
    const kind: 'pine' | 'oak' | 'birch' =
      groveNoise > 0.45
        ? index % 4 === 0
          ? 'birch'
          : 'pine'
        : groveNoise < -0.45
        ? index % 4 === 0
          ? 'birch'
          : 'oak'
        : treeKinds[index % 3];

    items.push({
      id: uid(),
      kind,
      x,
      z,
      size: 0.95 + (index % 5) * 0.16,
      rotation: (index * 1.37) % (Math.PI * 2),
    });
  }

  // 2. Trailside grass drifts, flanking rocks & wildflowers (natural irregular spacing along trail edges)
  const scatterRand = (n: number): number => {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
    return s - Math.floor(s);
  };
  for (let i = 4; i < TerrainPaths.samples.length - 4; i += 2) {
    const s = TerrainPaths.samples[i];
    if (IslandRiver.distanceTo(s.x, s.z) < 8.5) continue;
    if (isNearMountainCaveEntrance(s.x, s.z)) continue;
    const nx = -s.tz;
    const nz = s.tx;
    for (const side of [-1, 1]) {
      const gate = scatterRand(i * 13.7 + side * 41.3);
      if (gate > 0.34) {
        const tuftCount = gate > 0.82 ? 2 : 1;
        for (let t = 0; t < tuftCount; t++) {
          const r1 = scatterRand(i * 19.3 + side * 7.1 + t * 53.9);
          const r2 = scatterRand(i * 31.1 + side * 11.7 + t * 29.3);
          const grassOffset = 2.05 + r1 * 1.95;
          const alongShift = (r2 - 0.5) * 1.8;
          const gx = s.x + nx * side * grassOffset + s.tx * alongShift;
          const gz = s.z + nz * side * grassOffset + s.tz * alongShift;
          if (Math.hypot(gx, gz) < IslandTerrain.radius * 0.94) {
            items.push({
              id: uid(),
              kind: i % 8 === 0 && t === 0 ? 'bush' : 'tallGrass',
              x: gx,
              z: gz,
              size: 0.72 + r2 * 0.62,
              rotation: r1 * Math.PI * 2,
            });
          }
        }
      }

      if (i % 5 === 0) {
        const rockOffset = 2.65 + (i % 3) * 0.38;
        const rx = s.x + nx * side * rockOffset;
        const rz = s.z + nz * side * rockOffset;
        if (Math.hypot(rx, rz) < IslandTerrain.radius * 0.94) {
          items.push({
            id: uid(),
            kind: 'rock',
            x: rx,
            z: rz,
            size: 0.72 + ((i * 3 + side) % 4) * 0.18,
            rotation: i * 1.1,
          });
        }
      }

      if (i % 6 === 2) {
        const fx = s.x + nx * side * 3.1;
        const fz = s.z + nz * side * 3.1;
        if (Math.hypot(fx, fz) < IslandTerrain.radius * 0.94 && terrainSlopeAt(fx, fz, 0.65) < 0.36) {
          items.push({
            id: uid(),
            kind: 'flower',
            x: fx,
            z: fz,
            size: 0.9 + (i % 3) * 0.2,
            rotation: i * 0.6,
          });
        }
      }
    }
  }

  // 3. Riverbank reeds, cattails & mossy river rocks along both banks of the recessed river
  for (let i = 6; i < IslandRiver.samples.length - 6; i += 2) {
    const r = IslandRiver.samples[i];
    if (Math.hypot(r.x, r.z) > IslandTerrain.radius * 0.92) continue;
    if (Math.hypot(r.x - RiverCrossing.x, r.z - RiverCrossing.z) < 5.5) continue;
    const nx = -r.tz;
    const nz = r.tx;

    for (const side of [-1, 1]) {
      const edgeDist = 4.2 + ((i + (side > 0 ? 2 : 0)) % 4) * 0.42;
      const px = r.x + nx * side * edgeDist;
      const pz = r.z + nz * side * edgeDist;

      // Cattails & Reeds hugging shallow water's edge
      items.push({
        id: uid(),
        kind: (i + (side > 0 ? 1 : 0)) % 3 === 0 ? 'cattail' : 'reed',
        x: px,
        z: pz,
        size: 0.92 + (i % 4) * 0.16,
        rotation: (i * 1.7 + side) % (Math.PI * 2),
      });

      // Secondary cluster slightly up the bank
      if (i % 4 === 0) {
        items.push({
          id: uid(),
          kind: i % 8 === 0 ? 'cattail' : 'reed',
          x: r.x + nx * side * (edgeDist + 1.1),
          z: r.z + nz * side * (edgeDist + 1.1),
          size: 0.88 + (i % 3) * 0.14,
          rotation: (i * 0.5) % (Math.PI * 2),
        });
      }

      // Riverbank boulders & stones
      if (i % 6 === 0) {
        items.push({
          id: uid(),
          kind: 'rock',
          x: r.x + nx * side * (5.2 + (i % 3) * 0.5),
          z: r.z + nz * side * (5.2 + (i % 3) * 0.5),
          size: 0.85 + (i % 4) * 0.25,
          rotation: (i * 2.1) % (Math.PI * 2),
        });
      }
    }
  }

  // 4. Deep-woods rocks & wildflower glades (ensure wildflowers only sprout on flat clearings)
  for (let i = 0; i < 80; i++) {
    const angle = i * 1.618 * Math.PI * 2;
    const dist = 18 + ((i * 29) % (IslandTerrain.radius - 26));
    const x = Math.cos(angle) * dist;
    const z = Math.sin(angle) * dist;
    if (IslandRiver.distanceTo(x, z) < 9 || TerrainPaths.distanceTo(x, z) < 4) continue;
    if (isNearMountainCaveEntrance(x, z)) continue;
    const isFlower = i % 2 !== 0;
    if (isFlower && terrainSlopeAt(x, z, 0.8) > 0.34) continue;
    items.push({
      id: uid(),
      kind: isFlower ? 'flower' : 'rock',
      x,
      z,
      size: 0.9 + (i % 3) * 0.2,
      rotation: i * 0.7,
    });
  }

  // 5. Lush ground cover across meadows, forest floor, trail margins & mossy hollows
  items.push(...generateLushGroundFlora());

  return items;
}

/**
 * Generates varied, naturally clustered ground vegetation (meadow grass drifts, leafy bushes,
 * berry/flowering shrubs, woodland ferns, broadleaf plants, forest mushrooms, and wildflower clusters).
 */
export function generateLushGroundFlora(): ScatterItem[] {
  const items: ScatterItem[] = [];

  const floraRand = (seed: number): number => {
    const s = Math.sin(seed * 91.3458 + 47.231) * 47453.5453;
    return s - Math.floor(s);
  };

  const isValidGround = (x: number, z: number, minTrailDist: number, minRiverDist = 6.6): boolean => {
    const d = Math.hypot(x, z);
    if (d >= IslandTerrain.radius * 0.92) return false;
    if (TerrainPaths.distanceTo(x, z) < minTrailDist) return false;
    if (IslandRiver.distanceTo(x, z) < minRiverDist) return false;
    if (isNearMountainCaveEntrance(x, z)) return false;
    if (Math.hypot(x - TerrainPaths.start[0], z - TerrainPaths.start[1]) < 4.2) return false;
    if (Math.hypot(x - TerrainPaths.end[0], z - TerrainPaths.end[1]) < 5.5) return false;
    const h = IslandTerrain.heightAt(x, z);
    if (h < IslandTerrain.waterLevel + 0.38 || h > 10.6) return false;
    return true;
  };

  // A. Organic meadow & forest grass drifts (irregular multi-tuft clusters + open glades)
  for (let i = 0; i < 110; i++) {
    const rAng = floraRand(i * 1.37 + 11.2);
    const rDist = floraRand(i * 2.71 + 23.4);
    const angle = rAng * Math.PI * 2;
    const dist = 6 + Math.sqrt(0.06 + rDist * 0.94) * (IslandTerrain.radius - 14);
    const cx = Math.cos(angle) * dist;
    const cz = Math.sin(angle) * dist;
    if (!isValidGround(cx, cz, 2.55, 6.2)) continue;

    // Gate drifts by organic meadow patch field so thickets & clearings alternate naturally
    const gladeField = (organicMossPatch(cx * 1.15, cz * 1.15) + 1) * 0.5;
    if (gladeField + floraRand(i * 3.19) * 0.35 < 0.42) continue;

    const clusterSize = 1 + Math.floor(floraRand(i * 5.43 + 7.1) * 5); // 1..5 irregular tufts
    for (let k = 0; k < clusterSize; k++) {
      const subAng = floraRand(i * 17.1 + k * 41.3) * Math.PI * 2;
      const subR = k === 0 ? floraRand(i * 7.7) * 0.45 : 0.45 + floraRand(i * 29.3 + k * 13.7) * 2.65;
      const gx = cx + Math.cos(subAng) * subR;
      const gz = cz + Math.sin(subAng) * subR;
      if (!isValidGround(gx, gz, 2.35, 6.0)) continue;
      items.push({
        id: uid(),
        kind: 'tallGrass',
        x: gx,
        z: gz,
        size: 0.68 + floraRand(i * 11.9 + k * 19.7) * 0.72,
        rotation: floraRand(i * 23.1 + k * 37.9) * Math.PI * 2,
      });
    }
  }

  // B. Leafy woodland bushes & berry/flowering shrubs scattered in irregular glade pockets
  for (let i = 0; i < 290; i++) {
    const rA = floraRand(i * 3.13 + 101.5);
    const rD = floraRand(i * 4.79 + 202.3);
    const angle = rA * Math.PI * 2;
    const dist = 8 + Math.sqrt(rD) * (IslandTerrain.radius - 16);
    const bx = Math.cos(angle) * dist;
    const bz = Math.sin(angle) * dist;
    if (!isValidGround(bx, bz, 3.45, 7.2)) continue;
    if (terrainSlopeAt(bx, bz, 0.85) > 0.55) continue;

    const isBerry = floraRand(i * 7.3 + 5.1) < 0.32;
    items.push({
      id: uid(),
      kind: isBerry ? 'berryBush' : 'bush',
      x: bx,
      z: bz,
      size: 0.76 + floraRand(i * 9.7 + 3.3) * 0.66,
      rotation: floraRand(i * 13.1) * Math.PI * 2,
    });
  }

  // C. Woodland ferns clustered in damp hollows & shaded groves
  for (let i = 0; i < 240; i++) {
    const angle = floraRand(i * 5.21 + 303.1) * Math.PI * 2;
    const dist = 7 + Math.sqrt(floraRand(i * 6.43 + 404.7)) * (IslandTerrain.radius - 15);
    const fx = Math.cos(angle) * dist;
    const fz = Math.sin(angle) * dist;
    if (!isValidGround(fx, fz, 2.7, 5.8)) continue;
    if (terrainSlopeAt(fx, fz, 0.75) > 0.52) continue;

    const clumpN = floraRand(i * 8.11) > 0.68 ? 2 : 1;
    for (let k = 0; k < clumpN; k++) {
      const ox = k === 0 ? 0 : (floraRand(i * 15.7 + k) - 0.5) * 2.1;
      const oz = k === 0 ? 0 : (floraRand(i * 21.3 + k) - 0.5) * 2.1;
      if (!isValidGround(fx + ox, fz + oz, 2.6, 5.7)) continue;
      items.push({
        id: uid(),
        kind: 'fern',
        x: fx + ox,
        z: fz + oz,
        size: 0.76 + floraRand(i * 11.3 + k * 4.9) * 0.62,
        rotation: floraRand(i * 19.9 + k * 7.3) * Math.PI * 2,
      });
    }
  }

  // D. Broadleaf woodland plants along forest floor & shaded banks
  for (let i = 0; i < 200; i++) {
    const angle = floraRand(i * 7.37 + 505.9) * Math.PI * 2;
    const dist = 6 + Math.sqrt(floraRand(i * 8.53 + 606.2)) * (IslandTerrain.radius - 15);
    const px = Math.cos(angle) * dist;
    const pz = Math.sin(angle) * dist;
    if (!isValidGround(px, pz, 2.55, 6.2)) continue;
    if (terrainSlopeAt(px, pz, 0.75) > 0.45) continue;

    items.push({
      id: uid(),
      kind: 'broadleaf',
      x: px,
      z: pz,
      size: 0.76 + floraRand(i * 14.3) * 0.64,
      rotation: floraRand(i * 16.9) * Math.PI * 2,
    });
  }

  // E. Forest floor mushroom clusters in shady mossy hollows
  for (let i = 0; i < 120; i++) {
    const angle = floraRand(i * 9.17 + 707.4) * Math.PI * 2;
    const dist = 9 + Math.sqrt(floraRand(i * 10.31 + 808.6)) * (IslandTerrain.radius - 18);
    const mx = Math.cos(angle) * dist;
    const mz = Math.sin(angle) * dist;
    if (!isValidGround(mx, mz, 2.9, 6.4)) continue;
    if (terrainSlopeAt(mx, mz, 0.7) > 0.36) continue;

    items.push({
      id: uid(),
      kind: 'mushroom',
      x: mx,
      z: mz,
      size: 0.78 + floraRand(i * 18.1) * 0.56,
      rotation: floraRand(i * 22.7) * Math.PI * 2,
    });
  }

  // F. Sunlit wildflower meadow drifts (irregular 1–4 bloom clusters on gentle clearings)
  for (let i = 0; i < 64; i++) {
    const angle = floraRand(i * 11.41 + 909.8) * Math.PI * 2;
    const dist = 10 + Math.sqrt(floraRand(i * 12.67 + 1010.3)) * (IslandTerrain.radius - 18);
    const wx = Math.cos(angle) * dist;
    const wz = Math.sin(angle) * dist;
    if (!isValidGround(wx, wz, 2.7, 7.0)) continue;
    if (terrainSlopeAt(wx, wz, 0.75) > 0.32) continue;

    const bloomCount = 1 + Math.floor(floraRand(i * 19.1) * 3);
    for (let k = 0; k < bloomCount; k++) {
      const ang = floraRand(i * 27.3 + k * 14.9) * Math.PI * 2;
      const rad = k === 0 ? 0 : 0.45 + floraRand(i * 31.7 + k * 9.1) * 1.45;
      const fx = wx + Math.cos(ang) * rad;
      const fz = wz + Math.sin(ang) * rad;
      if (!isValidGround(fx, fz, 2.6, 6.8)) continue;
      items.push({
        id: uid(),
        kind: 'flower',
        x: fx,
        z: fz,
        size: 0.78 + floraRand(i * 35.1 + k * 5.7) * 0.52,
        rotation: floraRand(i * 41.3 + k * 8.3) * Math.PI * 2,
      });
    }
  }

  // G. Irregular trail-margin flora pockets (skipped randomly so edges breathe naturally)
  for (let i = 6; i < TerrainPaths.samples.length - 6; i += 3) {
    if (floraRand(i * 21.7 + 5.5) < 0.45) continue;
    const s = TerrainPaths.samples[i];
    if (IslandRiver.distanceTo(s.x, s.z) < 8.5) continue;
    if (isNearMountainCaveEntrance(s.x, s.z)) continue;
    const nx = -s.tz;
    const nz = s.tx;
    const side = floraRand(i * 13.9) > 0.5 ? 1 : -1;
    const offset = 2.9 + floraRand(i * 17.3) * 1.85;
    const along = (floraRand(i * 23.9) - 0.5) * 2.2;
    const tx = s.x + nx * side * offset + s.tx * along;
    const tz = s.z + nz * side * offset + s.tz * along;
    if (!isValidGround(tx, tz, 2.5, 6.8)) continue;
    if (terrainSlopeAt(tx, tz, 0.75) > 0.48) continue;

    const rKind = floraRand(i * 29.1);
    const kind: ScatterItem['kind'] =
      rKind < 0.16
        ? 'berryBush'
        : rKind < 0.34
        ? 'fern'
        : rKind < 0.5
        ? 'broadleaf'
        : rKind < 0.64
        ? 'bush'
        : 'tallGrass';
    items.push({
      id: uid(),
      kind,
      x: tx,
      z: tz,
      size: 0.76 + floraRand(i * 33.7) * 0.58,
      rotation: floraRand(i * 39.3) * Math.PI * 2,
    });
  }

  return items;
}

export function applyLushGroundFloraToTerrain(terrain: TerrainData): TerrainData {
  const alreadyHasFlora = terrain.scatter.some(
    (s) => s.kind === 'fern' || s.kind === 'berryBush' || s.kind === 'broadleaf' || s.kind === 'mushroom'
  );
  if (alreadyHasFlora) return terrain;
  return {
    ...terrain,
    scatter: [...terrain.scatter, ...generateLushGroundFlora()],
    revision: (terrain.revision ?? 1) + 1,
  };
}

export function organicMossPatch(vx: number, vz: number): number {
  // Domain-warped multi-octave trigonometric field: completely irregular, organic woodland glades
  const wx = vx + Math.sin(vz * 0.043 + 1.2) * 14.5 + Math.cos(vx * 0.029 - 0.8) * 9.5;
  const wz = vz + Math.cos(vx * 0.039 + 2.1) * 14.5 + Math.sin(vz * 0.031 + 0.6) * 9.5;
  const n1 = Math.sin(wx * 0.052 + 0.4) * Math.cos(wz * 0.048 - 0.9);
  const n2 = Math.sin(wx * 0.097 - wz * 0.078 + 1.7) * 0.48;
  const n3 = Math.cos(wx * 0.068 + wz * 0.118 - 1.2) * 0.34;
  return (n1 + n2 + n3) / 1.82; // roughly [-1, 1]
}

export function isOrganicMossPoint(vx: number, vz: number, rDist: number, dist: number, worldRadius: number): boolean {
  if (dist >= worldRadius * 0.86) return false;
  const patch = organicMossPatch(vx, vz);
  const riverBand = 9.2 + patch * 3.6;
  return rDist < riverBand || patch > 0.34;
}

export function smoothOrganicMossLayers(terrain: TerrainData): TerrainData {
  const size = terrain.size;
  const width = size + 1;
  if (terrain.layers.length !== width * width) return terrain;
  const worldRadius = getTerrainRadius(terrain);
  const step = (2 * worldRadius) / size;
  const nextLayers = terrain.layers.slice();
  let changed = false;

  for (let row = 0; row < width; row++) {
    for (let col = 0; col < width; col++) {
      const idx = row * width + col;
      const cur = nextLayers[idx];
      // Preserve custom dirt, sand, rock, snow, cobble — only replace old striped grass/moss
      if (cur !== 0 && cur !== 4) continue;
      const vx = -worldRadius + col * step;
      const vz = -worldRadius + row * step;
      const dist = Math.hypot(vx, vz);
      const rDist = IslandRiver.distanceTo(vx, vz);
      const desired = isOrganicMossPoint(vx, vz, rDist, dist, worldRadius) ? 4 : 0;
      if (desired !== cur) {
        nextLayers[idx] = desired;
        changed = true;
      }
    }
  }

  if (!changed) return terrain;
  return {
    ...terrain,
    layers: nextLayers,
    revision: (terrain.revision ?? 1) + 1,
  };
}

export function applyMountainCaveToTerrain(terrain: TerrainData): TerrainData {
  const size = terrain.size;
  const width = size + 1;
  if (terrain.heights.length !== width * width || terrain.layers.length !== width * width) {
    return terrain;
  }
  const worldRadius = getTerrainRadius(terrain);
  const step = (2 * worldRadius) / size;
  const nextHeights = terrain.heights.slice();
  const nextLayers = terrain.layers.slice();

  // Re-evaluate heights ONLY around the mountain & mouth entrance apron (leaving deep underground ceiling terrain untouched!)
  for (let row = 0; row < width; row++) {
    for (let col = 0; col < width; col++) {
      const vx = -worldRadius + col * step;
      const vz = -worldRadius + row * step;
      const idx = row * width + col;
      const { lx, lz } = toMountainCaveLocal(vx, vz);

      const mtnDist = Math.hypot((vx + 74) / 36, (vz - 49) / 32);
      const inMouthZone = lz >= -6.5 && lz <= 10.5 && Math.abs(lx) <= 8.5;

      if (mtnDist < 1.05 || inMouthZone) {
        nextHeights[idx] = Math.round(IslandTerrain.heightAt(vx, vz) * 1000) / 1000;
      }

      if (lz >= -3.8 && lz <= 6.2 && Math.abs(lx) <= 3.6) {
        nextLayers[idx] = lz < 0.8 ? 2 : 8; // dark rock threshold inside mouth, dark clumpy forest earth trail outside
      }
    }
  }

  // Clear scatter trees/rocks from blocking the cave mouth apron
  const nextScatter = terrain.scatter.filter((s) => !isNearMountainCaveEntrance(s.x, s.z));

  const existingCaves = terrain.caves ?? [];
  const hasMountainCave = existingCaves.some(
    (c) => Math.hypot(c.x - MountainCave.x, c.z - MountainCave.z) < 6
  );
  const nextCaves = hasMountainCave
    ? existingCaves.map((c) =>
        Math.hypot(c.x - MountainCave.x, c.z - MountainCave.z) < 6
          ? { ...c, hasSpring: true }
          : c
      )
    : [
        {
          id: uid(),
          x: MountainCave.x,
          z: MountainCave.z,
          rotation: MountainCave.yaw,
          scale: 1.0,
          hasSpring: true,
        },
        ...existingCaves.filter((c) => Math.hypot(c.x + 74, c.z - 48) > 12),
      ];

  return {
    ...terrain,
    heights: nextHeights,
    layers: nextLayers,
    weathering:
      terrain.weathering && terrain.weathering.length === width * width
        ? terrain.weathering
        : undefined,
    scatter: nextScatter,
    caves: nextCaves,
    revision: (terrain.revision ?? 1) + 1,
  };
}

export function createInitialTerrain(): TerrainData {
  const size = IslandTerrain.gridSize;
  const width = size + 1;
  const worldRadius = IslandTerrain.radius;
  const step = (2 * worldRadius) / size;
  const heights: number[] = new Array(width * width);
  const layers: number[] = new Array(width * width);

  for (let row = 0; row < width; row++) {
    for (let col = 0; col < width; col++) {
      const vx = -worldRadius + col * step;
      const vz = -worldRadius + row * step;
      const idx = row * width + col;
      const h = Math.round(IslandTerrain.heightAt(vx, vz) * 1000) / 1000;
      heights[idx] = h;
      const dist = Math.hypot(vx, vz);
      const rDist = IslandRiver.distanceTo(vx, vz);
      const tDist = TerrainPaths.distanceTo(vx, vz);
      const { lx, lz } = toMountainCaveLocal(vx, vz);

      if (lz >= -3.8 && lz <= 0.8 && Math.abs(lx) <= 3.6) {
        layers[idx] = 2; // damp rocky cave threshold
      } else if (lz > 0.8 && lz <= 7.5 && Math.abs(lx) <= 3.8) {
        layers[idx] = 8; // dark earthy mossy forest trail leading into cave mouth
      } else if (tDist < 2.25 && rDist > 5.8) {
        // Worn, darker dirt layer (8) in the sunken road centre, regular road dirt (6) on outer track
        layers[idx] = tDist < 1.15 ? 8 : 6;
      } else if (h < IslandTerrain.waterLevel + 0.35 || dist > worldRadius * 0.91 || rDist < 6.8) {
        layers[idx] = 1; // riverbanks, riverbed & coastal sand
      } else if (h > 8.2) {
        layers[idx] = 2; // rocky mountain ridges
      } else if (isOrganicMossPoint(vx, vz, rDist, dist, worldRadius)) {
        layers[idx] = 4; // organic shaded forest moss pockets & riverbank dampness
      } else {
        layers[idx] = 0; // lush forest grass floor
      }
    }
  }

  return {
    size,
    heights,
    layers,
    scatter: defaultScatter(),
    caves: [
      normalizeCaveGrotto(
        {
          id: uid(),
          name: 'Shadowrock Cavern',
          x: MountainCave.x,
          z: MountainCave.z,
          rotation: MountainCave.yaw,
          scale: 1.0,
          crystalDensity: 0.45,
          crystalColor: '#38BDF8',
          hasSpring: true,
        },
        0
      ),
      normalizeCaveGrotto(
        {
          id: uid(),
          name: 'Eastern Ridge Cave',
          x: 54,
          z: -48,
          rotation: 0.65,
          scale: 1.55,
          crystalDensity: 0.5,
          crystalColor: '#A78BFA',
        },
        1
      ),
      normalizeCaveGrotto(
        {
          id: uid(),
          name: 'North Hollow Grotto',
          x: -14,
          z: -84,
          rotation: 0.2,
          scale: 1.45,
          crystalDensity: 0.35,
          crystalColor: '#5EEAD4',
        },
        2
      ),
    ],
    mountainConfig: createDefaultMountainConfig(),
    proceduralConfig: createDefaultProceduralConfig(),
    waterBodies: createDefaultWaterBodies(),
    dirtAndRoadConfig: createDefaultDirtAndRoadConfig(),
    roads: [],
    revision: 1,
  };
}

export function ensureUpgradedTerrain(terrain: TerrainData | undefined): TerrainData {
  if (!terrain) return createInitialTerrain();
  const hasForestEcosystem = terrain.scatter.some(
    (s) => s.kind === 'pine' || s.kind === 'cattail' || s.kind === 'birch' || s.kind === 'deadTree'
  );
  const isCustomLargeWorld = (terrain.worldRadius ?? 0) > IslandTerrain.radius;
  if (
    terrain.size >= IslandTerrain.gridSize &&
    terrain.size <= 1024 &&
    terrain.heights.length === (terrain.size + 1) * (terrain.size + 1) &&
    (terrain.freeformWorld || hasForestEcosystem || isCustomLargeWorld)
  ) {
    let upgraded = terrain;
    if (
      !terrain.mountainConfig ||
      !terrain.proceduralConfig ||
      !terrain.waterBodies ||
      !terrain.dirtAndRoadConfig ||
      !terrain.roads ||
      !terrain.caves?.every((c) => Boolean(c.name))
    ) {
      upgraded = {
        ...terrain,
        mountainConfig: terrain.mountainConfig ?? createDefaultMountainConfig(),
        proceduralConfig: normalizeProceduralConfig(terrain.proceduralConfig),
        waterBodies: terrain.waterBodies ?? createDefaultWaterBodies(),
        dirtAndRoadConfig: terrain.dirtAndRoadConfig ?? createDefaultDirtAndRoadConfig(),
        roads: terrain.roads ?? [],
        caves: (terrain.caves ?? []).map((c, idx) => normalizeCaveGrotto(c, idx)),
      };
    }
    // Upgrade legacy open-pit MountainCave heights back to contoured hillside & portal mouth once
    if (!upgraded.freeformWorld && !isCustomLargeWorld && terrainHasMainMountainCave(upgraded)) {
      const [subX, subZ] = fromMountainCaveLocal(0, -30);
      if (sampleTerrainHeight(upgraded, subX, subZ) < 1.0) {
        upgraded = applyMountainCaveToTerrain(upgraded);
      }
    }
    return upgraded;
  }
  // Automatically upgrade legacy or older-grid islands to the 5x forest/river/trail island
  const prevScale = terrain.size < 96 ? 64 : IslandTerrain.radius;
  const customOnly = terrain.scatter
    .filter((s) => s.kind === 'custom')
    .map((s) => ({
      ...s,
      x: (s.x / prevScale) * IslandTerrain.radius,
      z: (s.z / prevScale) * IslandTerrain.radius,
    }));
  const fresh = createInitialTerrain();
  return {
    ...fresh,
    scatter: [...fresh.scatter, ...customOnly],
    revision: (terrain.revision ?? 1) + 1,
  };
}

export function sampleTerrainHeight(terrain: TerrainData | undefined, x: number, z: number): number {
  const dist = Math.hypot(x, z);
  const r = getTerrainRadius(terrain);
  const sr = getTerrainShoreRadius(terrain);
  if (!terrain?.freeformWorld && dist > sr) return IslandTerrain.seaFloor;
  if (terrain?.freeformWorld && (Math.abs(x) > sr || Math.abs(z) > sr)) {
    return IslandTerrain.seaFloor;
  }
  if (
    !terrain ||
    !terrain.size ||
    terrain.heights.length !== (terrain.size + 1) * (terrain.size + 1)
  ) {
    return IslandTerrain.heightAt(x, z);
  }
  const size = terrain.size;
  const width = size + 1;
  const fx = Math.max(0, Math.min(size - 0.0001, ((x + r) / (2 * r)) * size));
  const fz = Math.max(0, Math.min(size - 0.0001, ((z + r) / (2 * r)) * size));
  const c1 = Math.floor(fx);
  const r1 = Math.floor(fz);
  const tx = fx - c1;
  const tz = fz - r1;

  const c0 = Math.max(0, c1 - 1);
  const c2 = Math.min(size, c1 + 1);
  const c3 = Math.min(size, c1 + 2);
  const r0 = Math.max(0, r1 - 1);
  const r2 = Math.min(size, r1 + 1);
  const r3 = Math.min(size, r1 + 2);

  const heights = terrain.heights;
  const o0 = r0 * width;
  const o1 = r1 * width;
  const o2 = r2 * width;
  const o3 = r3 * width;

  return catmullRom1D(
    catmullRom1D(heights[o0 + c0], heights[o0 + c1], heights[o0 + c2], heights[o0 + c3], tx),
    catmullRom1D(heights[o1 + c0], heights[o1 + c1], heights[o1 + c2], heights[o1 + c3], tx),
    catmullRom1D(heights[o2 + c0], heights[o2 + c1], heights[o2 + c2], heights[o2 + c3], tx),
    catmullRom1D(heights[o3 + c0], heights[o3 + c1], heights[o3 + c2], heights[o3 + c3], tx),
    tz
  );
}

export function sampleTerrainLayer(terrain: TerrainData | undefined, x: number, z: number): number {
  if (!terrain?.layers || terrain.layers.length !== (terrain.size + 1) * (terrain.size + 1)) {
    return 0;
  }
  const size = terrain.size;
  const width = size + 1;
  const r = getTerrainRadius(terrain);
  const fx = Math.max(0, Math.min(size, Math.round(((x + r) / (2 * r)) * size)));
  const fz = Math.max(0, Math.min(size, Math.round(((z + r) / (2 * r)) * size)));
  return terrain.layers[fz * width + fx] ?? 0;
}

interface CachedHeightSurface {
  kind: 'ropeBridge' | 'stoneArchBridge' | 'walkInBuilding';
  wx: number;
  wz: number;
  cos: number;
  sin: number;
  s: number;
  halfW: number;
  halfL: number;
  elevationY: number;
  floorOffset: number;
  southEndX: number;
  southEndZ: number;
  northEndX: number;
  northEndZ: number;
  hasSecondStory?: boolean;
  secondStoryFloorOffset?: number;
  secondStoryDeck?: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  };
  staircase?: {
    minX: number;
    maxX: number;
    bottomZ: number;
    topZ: number;
    bottomY: number;
    topY: number;
  };
  hasDungeon?: boolean;
  dungeonFloorOffset?: number;
  dungeonDeck?: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  };
  dungeonStaircase?: {
    minX: number;
    maxX: number;
    topZ: number;
    bottomZ: number;
    topY: number;
    bottomY: number;
  };
}

interface CachedLevelSurfacesEntry {
  entitiesRef: GameLevel['entities'];
  entitiesLen: number;
  terrainRef: GameLevel['terrain'];
  surfaces: CachedHeightSurface[];
}

const _levelHeightSurfacesCache = new WeakMap<GameLevel, CachedLevelSurfacesEntry>();

function getCachedLevelHeightSurfaces(level: GameLevel): CachedHeightSurface[] {
  const entities = level.entities;
  if (!entities || entities.length === 0) return [];
  const cached = _levelHeightSurfacesCache.get(level);
  if (
    cached &&
    cached.entitiesRef === entities &&
    cached.entitiesLen === entities.length &&
    cached.terrainRef === level.terrain
  ) {
    return cached.surfaces;
  }

  const surfaces: CachedHeightSurface[] = [];
  for (let i = 0; i < entities.length; i++) {
    const ent = entities[i];
    if (
      ent.kind === 'scenery' &&
      ent.canopyTree?.hollowEnterable &&
      ent.canopyTree.hollowMode &&
      ent.canopyTree.hollowMode !== 'none'
    ) {
      const cfg = ent.canopyTree;
      const [wx, wz] = levelBoardToWorld(level, ent.position);
      const s = Math.max(0.5, ent.scale ?? 1);
      const treeScale = Math.max(0.4, Math.min(6.0, cfg.treeScale ?? 1));
      const totalScale = s * treeScale;
      const yaw = ((ent.rotation ?? 0) * Math.PI) / 180;
      const trunkMult = Math.max(0.35, cfg.trunkThickness ?? 1);
      const trunkH = Math.max(4.8, cfg.trunkHeight ?? 5.6) * totalScale;
      const hFrac = Math.max(0.16, Math.min(0.78, cfg.hollowHeight ?? 0.42));
      const hSize = Math.max(0.4, Math.min(2.8, cfg.hollowSize ?? 1.45));
      const trunkR = 0.34 * trunkMult * totalScale;
      const cavityW = Math.min(trunkR * 0.82, Math.max(0.28, 0.22 * hSize * Math.max(0.85, trunkMult)) * totalScale);
      const cavityH = cavityW * 1.42;
      const chamberR = Math.max(trunkR * 0.84, cavityW * 1.24);
      const floorOffset = Math.max(0.12, trunkH * hFrac - cavityH * 0.76);
      surfaces.push({
        kind: 'walkInBuilding',
        wx,
        wz,
        cos: Math.cos(yaw),
        sin: Math.sin(yaw),
        s: 1,
        halfW: chamberR * 0.92,
        halfL: chamberR * 1.08,
        elevationY: ent.elevationY ?? 0,
        floorOffset,
        southEndX: 0,
        southEndZ: 0,
        northEndX: 0,
        northEndZ: 0,
      });
      continue;
    }
    if (ent.kind !== 'prop') continue;
    const isRope = isRopeBridgeEntity(ent);
    const isStone = !isRope && isStoneArchBridgeEntity(ent);
    const walkInSpec = !isRope && !isStone ? getWalkInBuildingSpec(ent) : null;
    if (!isRope && !isStone && !walkInSpec) continue;

    const [wx, wz] = levelBoardToWorld(level, ent.position);
    const s = Math.max(0.5, ent.scale ?? 1);
    const yaw = ((ent.rotation ?? 0) * Math.PI) / 180;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const elevationY = ent.elevationY ?? 0;

    if (isRope) {
      const halfL = 6.8 * s;
      surfaces.push({
        kind: 'ropeBridge',
        wx,
        wz,
        cos,
        sin,
        s,
        halfW: 1.82 * s,
        halfL,
        elevationY,
        floorOffset: 0,
        southEndX: wx + halfL * sin,
        southEndZ: wz + halfL * cos,
        northEndX: wx - halfL * sin,
        northEndZ: wz - halfL * cos,
      });
    } else if (isStone) {
      const halfL = 7.5 * s;
      surfaces.push({
        kind: 'stoneArchBridge',
        wx,
        wz,
        cos,
        sin,
        s,
        halfW: 2.02 * s,
        halfL,
        elevationY,
        floorOffset: 0,
        southEndX: wx + halfL * sin,
        southEndZ: wz + halfL * cos,
        northEndX: wx - halfL * sin,
        northEndZ: wz - halfL * cos,
      });
    } else if (walkInSpec) {
      surfaces.push({
        kind: 'walkInBuilding',
        wx,
        wz,
        cos,
        sin,
        s,
        halfW: walkInSpec.halfW + 0.25,
        halfL: walkInSpec.halfD + 0.45,
        elevationY,
        floorOffset: (walkInSpec.floorOffset + 0.06) * s,
        southEndX: 0,
        southEndZ: 0,
        northEndX: 0,
        northEndZ: 0,
        hasSecondStory: walkInSpec.hasSecondStory,
        secondStoryFloorOffset: walkInSpec.secondStoryFloorOffset,
        secondStoryDeck: walkInSpec.secondStoryDeck,
        staircase: walkInSpec.staircase,
        hasDungeon: walkInSpec.hasDungeon,
        dungeonFloorOffset: walkInSpec.dungeonFloorOffset,
        dungeonDeck: walkInSpec.dungeonDeck,
        dungeonStaircase: walkInSpec.dungeonStaircase,
      });
    }
  }

  _levelHeightSurfacesCache.set(level, {
    entitiesRef: entities,
    entitiesLen: entities.length,
    terrainRef: level.terrain,
    surfaces,
  });
  return surfaces;
}

export function sampleLevelHeight(level: GameLevel, x: number, z: number, actorY?: number): number {
  const env = getEnvironmentType(level);
  if (env === 'dungeon') {
    const poolDist = Math.hypot(x - 4, z - 4);
    if (poolDist < 4.5) return -0.14 * (1 - poolDist / 4.5);
    return 0;
  }
  if (env === 'castle') {
    if (z < -24 && Math.abs(x) < 16) {
      const rampT = Math.min(1, (-24 - z) / 2.2);
      return 0.72 * rampT;
    }
    return 0;
  }
  if (env === 'scifi') {
    const d = Math.hypot(x, z);
    if (d <= 28) return 0;
    const rim = Math.min(1, (d - 28) / 22);
    return rim * rim * 2.4;
  }
  if (env === 'sideScroller') {
    const cfg = level.sideScrollerConfig;
    const halfWidth = (cfg?.heroLaneWidth ?? 3.6) * 0.5;
    if (Math.abs(z) > halfWidth) return -28;
    if (cfg?.platformerStyle === 'organic' && level.terrain) {
      const terrainH = sampleTerrainHeight(level.terrain, x, z);
      const segs = getSideScrollerSegments(level);
      let bestY = terrainH;
      for (const seg of segs) {
        if (seg.isSecretFloor) continue;
        if (x >= seg.minX && x <= seg.maxX) {
          if (seg.y > bestY) bestY = seg.y;
        }
      }
      return bestY;
    }
    const segs = getSideScrollerSegments(level);
    let lowestBaseY: number | null = null;
    for (const seg of segs) {
      if (seg.isSecretFloor) continue;
      if (x >= seg.minX && x <= seg.maxX) {
        if (lowestBaseY === null || seg.y < lowestBaseY) {
          lowestBaseY = seg.y;
        }
      }
    }
    return lowestBaseY ?? -28;
  }

  let h = sampleTerrainHeight(level.terrain, x, z);

  // Lock smooth walkable floor & steps inside MountainCave AND user-carved tunnel caves
  const caveBounds = sampleCaveBoundsAt(level.terrain, x, z, actorY);
  if (caveBounds.inside) {
    h = caveBounds.floorY;
  } else if (level.terrain?.caves && level.terrain.caves.length > 0) {
    // Also level floor inside non-tunnel standard grottos so hillside slopes don't poke through
    for (let ci = 0; ci < level.terrain.caves.length; ci++) {
      const c = level.terrain.caves[ci];
      if (c.tunnelNodes && c.tunnelNodes.length > 0) continue;
      if (Math.hypot(c.x - MountainCave.x, c.z - MountainCave.z) < 6) continue;
      const s = Math.max(0.35, c.scale || 1);
      const cw = c.cavityWidth ?? 1;
      const cd = c.cavityDepth ?? 1;
      const eh = c.entranceHeight ?? 1;
      const dx = x - c.x;
      const dz = z - c.z;
      const maxReach = Math.max(3.5, 2.5 * Math.max(cw, cd) * s);
      if (Math.abs(dx) > maxReach || Math.abs(dz) > maxReach) continue;
      const cos = Math.cos(c.rotation || 0);
      const sin = Math.sin(c.rotation || 0);
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;
      if (Math.abs(lx) <= 1.45 * cw * s && lz <= 0.25 * s && lz >= -1.75 * cd * s) {
        const grottoY = c.floorElevation ?? sampleTerrainHeight(level.terrain, c.x, c.z);
        if (actorY === undefined || actorY <= grottoY + 2.6 * eh * s) {
          h = grottoY;
          break;
        }
      }
    }
  }

  // Check if standing on the wooden river crossing bridge (only present on non-freeform template islands)
  if (!level.terrain?.freeformWorld) {
    const dx = x - RiverCrossing.x;
    const dz = z - RiverCrossing.z;
    const along = dx * RiverCrossing.tx + dz * RiverCrossing.tz;
    const perp = -dx * RiverCrossing.tz + dz * RiverCrossing.tx;
    if (Math.abs(along) <= RiverCrossing.halfLength && Math.abs(perp) <= RiverCrossing.halfWidth) {
      if (actorY === undefined || actorY >= RiverCrossing.deckY - 1.15) {
        h = Math.max(h, RiverCrossing.deckY);
      }
    }
  }

  // Check if standing on any placed Rope & Slat Bridge or inside a Walk-In Building
  const heightSurfaces = getCachedLevelHeightSurfaces(level);
  for (let i = 0; i < heightSurfaces.length; i++) {
    const surf = heightSurfaces[i];
    const dx = x - surf.wx;
    const dz = z - surf.wz;
    const maxReach = surf.halfL + surf.halfW;
    if (Math.abs(dx) > maxReach || Math.abs(dz) > maxReach) continue;

    const lx = dx * surf.cos - dz * surf.sin;
    const lz = dx * surf.sin + dz * surf.cos;
    if (Math.abs(lx) > surf.halfW || Math.abs(lz) > surf.halfL) continue;

    if (surf.kind === 'ropeBridge') {
      const southBankY = sampleTerrainHeight(level.terrain, surf.southEndX, surf.southEndZ);
      const northBankY = sampleTerrainHeight(level.terrain, surf.northEndX, surf.northEndZ);
      const bankAnchorY = Math.max(southBankY, northBankY, IslandTerrain.waterLevel + 1.15) + surf.elevationY;
      const u = Math.min(1, Math.abs(lz) / Math.max(0.01, surf.halfL));
      const archCamber = (1 - u * u) * 0.28 * surf.s;
      const deckY = bankAnchorY + 0.14 * surf.s + archCamber;
      if (actorY === undefined || actorY >= deckY - 1.15) {
        h = Math.max(h, deckY);
      }
    } else if (surf.kind === 'stoneArchBridge') {
      const southBankY = sampleTerrainHeight(level.terrain, surf.southEndX, surf.southEndZ);
      const northBankY = sampleTerrainHeight(level.terrain, surf.northEndX, surf.northEndZ);
      const bankAnchorY = Math.max(southBankY, northBankY, IslandTerrain.waterLevel + 1.15) + surf.elevationY;
      const u = Math.min(1, Math.abs(lz) / Math.max(0.01, surf.halfL));
      const archCamber = (1 - u * u) * 0.96 * surf.s;
      const deckY = bankAnchorY + 0.02 * surf.s + archCamber;
      if (actorY === undefined || actorY >= deckY - 1.15) {
        h = Math.max(h, deckY);
      }
    } else {
      const buildingGroundY = sampleTerrainHeight(level.terrain, surf.wx, surf.wz) + surf.elevationY;
      const groundFloorY = buildingGroundY + surf.floorOffset;

      if (surf.hasSecondStory && surf.staircase && surf.secondStoryDeck) {
        const st = surf.staircase;
        const deck = surf.secondStoryDeck;
        const secondFloorY = buildingGroundY + (surf.secondStoryFloorOffset ?? 2.8 * surf.s);

        // 1. Solid Walkable Staircase ramp check
        if (
          lx >= Math.min(st.minX, st.maxX) - 0.15 &&
          lx <= Math.max(st.minX, st.maxX) + 0.15 &&
          lz >= Math.min(st.topZ, st.bottomZ) - 0.25 &&
          lz <= Math.max(st.topZ, st.bottomZ) + 0.25
        ) {
          const run = st.bottomZ - st.topZ;
          const t = Math.max(0, Math.min(1, (st.bottomZ - lz) / (Math.abs(run) > 0.001 ? run : 1)));
          const stairY = buildingGroundY + (st.bottomY + (st.topY - st.bottomY) * t);
          if (actorY === undefined || (actorY >= stairY - 1.25 && actorY <= stairY + 2.5)) {
            h = Math.max(h, stairY);
            continue;
          }
        }

        // 2. Solid Second-Story Floor Deck check
        if (
          lx >= deck.minX - 0.15 &&
          lx <= deck.maxX + 0.15 &&
          lz >= deck.minZ - 0.15 &&
          lz <= deck.maxZ + 0.15
        ) {
          if (actorY !== undefined && actorY >= secondFloorY - 1.25) {
            h = Math.max(h, secondFloorY);
            continue;
          }
        }
      }

      // 3. Subterranean Dungeon Staircase & Dungeon Floor Deck check
      if (surf.hasDungeon && surf.dungeonStaircase && surf.dungeonDeck) {
        const dst = surf.dungeonStaircase;
        const ddeck = surf.dungeonDeck;
        const dungeonFloorY = buildingGroundY + (surf.dungeonFloorOffset ?? -5.8 * surf.s);

        // Dungeon stairs: topZ is at courtyard/hall ground level (topY), bottomZ is at dungeon floor (bottomY)
        if (
          lx >= Math.min(dst.minX, dst.maxX) - 0.25 &&
          lx <= Math.max(dst.minX, dst.maxX) + 0.25 &&
          lz >= Math.min(dst.topZ, dst.bottomZ) - 0.25 &&
          lz <= Math.max(dst.topZ, dst.bottomZ) + 0.25
        ) {
          const run = dst.bottomZ - dst.topZ;
          const t = Math.max(0, Math.min(1, (lz - dst.topZ) / (Math.abs(run) > 0.001 ? run : 1)));
          const stairY = buildingGroundY + (dst.topY + (dst.bottomY - dst.topY) * t);
          if (actorY !== undefined && actorY <= groundFloorY + 0.25) {
            return stairY;
          }
          if (actorY === undefined) {
            h = Math.max(h, stairY);
            continue;
          }
        }

        // Dungeon Floor Deck
        if (
          lx >= ddeck.minX - 0.15 &&
          lx <= ddeck.maxX + 0.15 &&
          lz >= ddeck.minZ - 0.15 &&
          lz <= ddeck.maxZ + 0.15
        ) {
          if (actorY !== undefined && actorY <= groundFloorY - 0.6) {
            return dungeonFloorY;
          }
        }
      }

      h = Math.max(h, groundFloorY);
    }
  }

  return h;
}

/**
 * Returns the root placement Y for an entity mesh / collider base so bridge meshes
 * anchor flush to their bank ground elevation rather than double-lifting by deck camber.
 */
export function getEntitySpawnGroundY(
  level: GameLevel,
  ent: { kind?: string; name?: string; notes?: string; scale?: number; rotation?: number; elevationY?: number; spawnInCave?: boolean },
  wx: number,
  wz: number
): number {
  if (ent.spawnInCave && level.terrain?.caves?.length) {
    const caveCheck = sampleCaveBoundsAt(level.terrain, wx, wz, -24.0);
    if (caveCheck.inside) return caveCheck.floorY;
  }
  if (ent.kind === 'prop') {
    const isRope = isRopeBridgeEntity(ent);
    const isStone = !isRope && isStoneArchBridgeEntity(ent);
    if (isRope || isStone) {
      const s = Math.max(0.5, ent.scale ?? 1);
      const yaw = ((ent.rotation ?? 0) * Math.PI) / 180;
      const cos = Math.cos(yaw);
      const sin = Math.sin(yaw);
      const halfL = (isStone ? 7.5 : 6.8) * s;
      const southBankY = sampleTerrainHeight(level.terrain, wx + halfL * sin, wz + halfL * cos);
      const northBankY = sampleTerrainHeight(level.terrain, wx - halfL * sin, wz - halfL * cos);
      return Math.max(southBankY, northBankY, IslandTerrain.waterLevel + 1.15);
    }
  }
  return sampleLevelHeight(level, wx, wz);
}

/**
 * Returns the walkable frozen ice sheet surface Y at (x, z) when the level weather is 'snow'
 * and the point lies over a frozen river, stream, pond, or water channel; returns null on dry land.
 */
export function sampleFrozenWaterIceSurfaceY(
  level: GameLevel,
  x: number,
  z: number,
  snowCoverage = 1,
  isWinterActive = false
): number | null {
  if ((level.weather !== 'snow' && !isWinterActive) || snowCoverage < 0.06) return null;
  if (getEnvironmentType(level) !== 'openWorld') return null;
  if (terrainHasMainMountainCave(level.terrain) && isInsideMountainCave(x, z)) return null;

  let bestIceY = -9999;

  // 1. Custom sculpted/placed water bodies (rivers, streams, ponds, lakes)
  const bodies = level.terrain?.waterBodies;
  if (bodies && bodies.length > 0) {
    for (let b = 0; b < bodies.length; b++) {
      const wb = bodies[b];
      const wbIceY = IslandTerrain.waterLevel + (wb.waterLevelOffset ?? 0) + 0.05;
      if ((wb.kind === 'river' || wb.kind === 'stream') && wb.points && wb.points.length >= 2) {
        const halfW = Math.max(0.85, (wb.width ?? 4) * 0.54);
        const halfWSq = halfW * halfW;
        for (let i = 0; i < wb.points.length - 1; i++) {
          const [ax, az] = wb.points[i];
          const [bx, bz] = wb.points[i + 1];
          const vx = bx - ax;
          const vz = bz - az;
          const lenSq = vx * vx + vz * vz;
          const t =
            lenSq > 0.0001
              ? Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / lenSq))
              : 0;
          const px = ax + vx * t;
          const pz = az + vz * t;
          const dSq = (x - px) * (x - px) + (z - pz) * (z - pz);
          if (dSq <= halfWSq) {
            if (wbIceY > bestIceY) bestIceY = wbIceY;
            break;
          }
        }
      } else {
        const rx = Math.max(0.5, wb.radiusX ?? 6);
        const rz = Math.max(0.5, wb.radiusZ ?? 6);
        const dx = (x - wb.center[0]) / rx;
        const dz = (z - wb.center[1]) / rz;
        if (dx * dx + dz * dz <= 1.04) {
          if (wbIceY > bestIceY) bestIceY = wbIceY;
        }
      }
    }
  }

  // 2. Main island river & any water channel below IslandTerrain.waterLevel
  const bedY = sampleTerrainHeight(level.terrain, x, z);
  if (bedY < IslandTerrain.waterLevel - 0.015) {
    const mainIceY = IslandTerrain.waterLevel + 0.035;
    if (mainIceY > bestIceY) bestIceY = mainIceY;
  }

  return bestIceY > -9000 ? bestIceY : null;
}

export interface TerrainWeatherSample {
  moss: number;
  cracks: number;
  scorch: number;
  mud: number;
  frost: number;
}

export function packTerrainWeathering(
  moss: number,
  cracks: number,
  scorch: number,
  mud: number,
  frost: number
): number {
  const m = Math.max(0, Math.min(63, Math.round(moss * 63)));
  const c = Math.max(0, Math.min(63, Math.round(cracks * 63)));
  const s = Math.max(0, Math.min(63, Math.round(scorch * 63)));
  const d = Math.max(0, Math.min(63, Math.round(mud * 63)));
  const f = Math.max(0, Math.min(63, Math.round(frost * 63)));
  return m | (c << 6) | (s << 12) | (d << 18) | (f << 24);
}

export function unpackTerrainWeathering(packed: number | undefined): TerrainWeatherSample {
  if (!packed) return { moss: 0, cracks: 0, scorch: 0, mud: 0, frost: 0 };
  return {
    moss: (packed & 63) / 63,
    cracks: ((packed >>> 6) & 63) / 63,
    scorch: ((packed >>> 12) & 63) / 63,
    mud: ((packed >>> 18) & 63) / 63,
    frost: ((packed >>> 24) & 63) / 63,
  };
}

export function sampleTerrainWeathering(
  terrain: TerrainData | undefined,
  x: number,
  z: number
): TerrainWeatherSample {
  if (
    !terrain?.weathering ||
    terrain.weathering.length !== (terrain.size + 1) * (terrain.size + 1)
  ) {
    return { moss: 0, cracks: 0, scorch: 0, mud: 0, frost: 0 };
  }
  const size = terrain.size;
  const width = size + 1;
  const r = getTerrainRadius(terrain);
  const fx = Math.max(0, Math.min(size - 0.0001, ((x + r) / (2 * r)) * size));
  const fz = Math.max(0, Math.min(size - 0.0001, ((z + r) / (2 * r)) * size));
  const c0 = Math.floor(fx);
  const r0 = Math.floor(fz);
  const c1 = Math.min(size, c0 + 1);
  const r1 = Math.min(size, r0 + 1);
  const tx = fx - c0;
  const tz = fz - r0;

  const wArr = terrain.weathering;
  const s00 = unpackTerrainWeathering(wArr[r0 * width + c0]);
  const s10 = unpackTerrainWeathering(wArr[r0 * width + c1]);
  const s01 = unpackTerrainWeathering(wArr[r1 * width + c0]);
  const s11 = unpackTerrainWeathering(wArr[r1 * width + c1]);

  const bilerp = (a: number, b: number, c: number, d: number) =>
    (a + (b - a) * tx) * (1 - tz) + (c + (d - c) * tx) * tz;

  return {
    moss: bilerp(s00.moss, s10.moss, s01.moss, s11.moss),
    cracks: bilerp(s00.cracks, s10.cracks, s01.cracks, s11.cracks),
    scorch: bilerp(s00.scorch, s10.scorch, s01.scorch, s11.scorch),
    mud: bilerp(s00.mud, s10.mud, s01.mud, s11.mud),
    frost: bilerp(s00.frost, s10.frost, s01.frost, s11.frost),
  };
}

export function createOrganicPlatformerTerrain(): TerrainData {
  const size = 64;
  const radius = 48;
  const heights = new Float32Array((size + 1) * (size + 1));
  const width = size + 1;
  for (let r = 0; r <= size; r++) {
    for (let c = 0; c <= size; c++) {
      const x = -radius + (c / size) * (2 * radius);
      const h = Math.sin(x * 0.12) * 1.8 + Math.cos(x * 0.05) * 2.2 + (x > 15 ? 3.2 : 0);
      heights[r * width + c] = Math.max(-4, Math.min(12, h));
    }
  }
  return {
    size,
    heights: Array.from(heights),
    layers: new Array((size + 1) * (size + 1)).fill(0),
    scatter: [],
    caves: [],
    worldRadius: radius,
    revision: 1,
  };
}



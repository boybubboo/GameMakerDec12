/**
 * Two-stage procedural architecture — Stage 1: Deterministic, JSON-serializable BuildingPlan
 * with terrain-grounded foundation skirts, cantilevered stories, bay intervals, named attachment
 * sockets, and pre-compile structural validation aligned to character SDF clearances.
 */

export const ARCHITECTURAL_SCALE = {
  heroHeight: 1.85,
  heroRadius: 0.42,
  minDoorWidth: 1.35,
  minDoorHeight: 2.35,
  minStreetClearance: 2.4,
  cornerClearance: 0.48,
  bayGapMin: 0.32,
  doorPropClearance: 1.15,
} as const;

export type BuildingArchetypeId = 'timberCottage' | 'cantileverTavern' | 'stoneWatchtower';
export type BuildingFootprintShape = 'rect' | 'L' | 'T';
export type BuildingMaterialSlot = 'stonePlinth' | 'agedPlaster' | 'warmTimber' | 'roofShingle' | 'accentMetal';
export type BuildingSocketKind = 'wallBracket' | 'eaveHang' | 'porchDeck' | 'groundProp' | 'vineAnchor';
export type BuildingPropKind =
  | 'barrel'
  | 'appleCrate'
  | 'hangingSign'
  | 'lantern'
  | 'laundryLine'
  | 'pennant'
  | 'flowerBox'
  | 'ivyVine';

export type WallSide = 'front' | 'back' | 'left' | 'right';

export interface BuildingBayPlan {
  id: string;
  side: WallSide;
  kind: 'door' | 'window' | 'shutteredWindow' | 'arrowSlit';
  /** Offset along the wall from wall center (-halfSpan..+halfSpan) */
  alongOffset: number;
  /** Bottom elevation relative to story floor */
  sillY: number;
  width: number;
  height: number;
  recessDepth: number;
  hasShutters: boolean;
  hasFlowerBox: boolean;
}

export interface BuildingStoryPlan {
  level: number;
  /** Center offset in local building XZ */
  offsetX: number;
  offsetZ: number;
  width: number;
  depth: number;
  /** Base Y relative to building origin (0 = terrainBaseY) */
  baseY: number;
  height: number;
  /** Cantilever overhang relative to story below */
  cantileverX: number;
  cantileverZ: number;
  materialSlot: BuildingMaterialSlot;
  hasTimberFraming: boolean;
  hasCorbels: boolean;
  bays: BuildingBayPlan[];
}

export interface BuildingRoofPlan {
  id: string;
  style: 'gable' | 'hip' | 'pyramidal';
  offsetX: number;
  offsetZ: number;
  baseY: number;
  width: number;
  depth: number;
  ridgeHeight: number;
  /** Asymmetry ratio for ridge shift (-0.18..+0.18) */
  ridgeShift: number;
  eaveOverhang: number;
  steppedRidge: boolean;
  rotate90?: boolean;
}

export interface BuildingChimneyPlan {
  x: number;
  z: number;
  baseY: number;
  topY: number;
  width: number;
  depth: number;
}

export interface BuildingAttachmentSocket {
  id: string;
  kind: BuildingSocketKind;
  propKind: BuildingPropKind;
  position: [number, number, number];
  normal: [number, number, number];
  yaw: number;
  scale: number;
}

export interface BuildingStylePalette {
  stoneHex: string;
  plasterHex: string;
  timberHex: string;
  roofHex: string;
  trimHex: string;
  weatheringIntensity: number; // 0..1
}

export interface BuildingPlan {
  version: 1;
  seed: number;
  archetype: BuildingArchetypeId;
  footprintShape: BuildingFootprintShape;
  worldX: number;
  worldZ: number;
  terrainBaseY: number;
  minCornerTerrainY: number;
  /** Depth extending downward from terrainBaseY so sloped terrain never exposes gaps */
  foundationSkirtDepth: number;
  plinthHeight: number;
  palette: BuildingStylePalette;
  stories: BuildingStoryPlan[];
  roofs: BuildingRoofPlan[];
  chimneys: BuildingChimneyPlan[];
  sockets: BuildingAttachmentSocket[];
}

export interface BuildingGenerationSpec {
  seed: number;
  archetype: BuildingArchetypeId;
  footprintShape?: BuildingFootprintShape;
  worldX?: number;
  worldZ?: number;
  scale?: number;
  propDensity?: number; // 0..1
  palette?: Partial<BuildingStylePalette>;
}

export interface BuildingPlanValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DEFAULT_PALETTES: Record<BuildingArchetypeId, BuildingStylePalette> = {
  timberCottage: {
    stoneHex: '#6F756C',
    plasterHex: '#E5D8BE',
    timberHex: '#5C3C24',
    roofHex: '#8E4B35',
    trimHex: '#472E1B',
    weatheringIntensity: 0.62,
  },
  cantileverTavern: {
    stoneHex: '#676C73',
    plasterHex: '#DFCEAF',
    timberHex: '#4F321E',
    roofHex: '#4E6278',
    trimHex: '#3A2416',
    weatheringIntensity: 0.7,
  },
  stoneWatchtower: {
    stoneHex: '#737982',
    plasterHex: '#CFC4B0',
    timberHex: '#563922',
    roofHex: '#485A6E',
    trimHex: '#3D2818',
    weatheringIntensity: 0.78,
  },
};

function wallSpanFor(story: { width: number; depth: number }, side: WallSide): number {
  return side === 'front' || side === 'back' ? story.width : story.depth;
}

function computeWallPoint(
  story: BuildingStoryPlan,
  side: WallSide,
  alongOffset: number,
  y: number,
  outwardOffset = 0
): { pos: [number, number, number]; normal: [number, number, number]; yaw: number } {
  const hw = story.width * 0.5;
  const hd = story.depth * 0.5;
  switch (side) {
    case 'front':
      return {
        pos: [story.offsetX + alongOffset, y, story.offsetZ + hd + outwardOffset],
        normal: [0, 0, 1],
        yaw: 0,
      };
    case 'back':
      return {
        pos: [story.offsetX - alongOffset, y, story.offsetZ - hd - outwardOffset],
        normal: [0, 0, -1],
        yaw: Math.PI,
      };
    case 'right':
      return {
        pos: [story.offsetX + hw + outwardOffset, y, story.offsetZ - alongOffset],
        normal: [1, 0, 0],
        yaw: Math.PI * 0.5,
      };
    case 'left':
      return {
        pos: [story.offsetX - hw - outwardOffset, y, story.offsetZ + alongOffset],
        normal: [-1, 0, 0],
        yaw: -Math.PI * 0.5,
      };
  }
}

function canPlaceBay(existing: BuildingBayPlan[], wallSpan: number, candidate: BuildingBayPlan): boolean {
  const halfWall = wallSpan * 0.5;
  const cLeft = candidate.alongOffset - candidate.width * 0.5;
  const cRight = candidate.alongOffset + candidate.width * 0.5;
  if (cLeft < -halfWall + ARCHITECTURAL_SCALE.cornerClearance) return false;
  if (cRight > halfWall - ARCHITECTURAL_SCALE.cornerClearance) return false;
  for (const b of existing) {
    if (b.side !== candidate.side) continue;
    const bLeft = b.alongOffset - b.width * 0.5 - ARCHITECTURAL_SCALE.bayGapMin;
    const bRight = b.alongOffset + b.width * 0.5 + ARCHITECTURAL_SCALE.bayGapMin;
    if (cRight > bLeft && cLeft < bRight) return false;
  }
  return true;
}

/**
 * Deterministically generates a validated, JSON-serializable BuildingPlan for one of our
 * handcrafted architectural archetypes, grounded to the local terrain slope.
 */
export function generateBuildingPlan(
  spec: BuildingGenerationSpec,
  sampleTerrainY?: (x: number, z: number) => number
): BuildingPlan {
  const rand = mulberry32(spec.seed || 1337);
  const scale = Math.max(0.75, Math.min(1.6, spec.scale ?? 1.0));
  const propDensity = Math.max(0, Math.min(1, spec.propDensity ?? 0.8));
  const worldX = spec.worldX ?? 0;
  const worldZ = spec.worldZ ?? 0;
  const archetype = spec.archetype;

  const footprintShape: BuildingFootprintShape =
    spec.footprintShape ??
    (archetype === 'stoneWatchtower'
      ? 'rect'
      : rand() < 0.45
        ? 'L'
        : rand() < 0.65
          ? 'T'
          : 'rect');

  const baseW =
    (archetype === 'stoneWatchtower'
      ? 4.6 + rand() * 0.7
      : archetype === 'cantileverTavern'
        ? 7.2 + rand() * 1.4
        : 6.0 + rand() * 1.3) * scale;
  const baseD =
    (archetype === 'stoneWatchtower'
      ? 4.6 + rand() * 0.7
      : archetype === 'cantileverTavern'
        ? 5.8 + rand() * 1.1
        : 5.0 + rand() * 1.0) * scale;

  // Sample terrain across footprint corners to compute terrain-grounded foundation skirt
  const centerY = sampleTerrainY ? sampleTerrainY(worldX, worldZ) : 0;
  let minCornerY = centerY;
  if (sampleTerrainY) {
    const hw = baseW * 0.55;
    const hd = baseD * 0.55;
    const corners: [number, number][] = [
      [worldX - hw, worldZ - hd],
      [worldX + hw, worldZ - hd],
      [worldX - hw, worldZ + hd],
      [worldX + hw, worldZ + hd],
    ];
    for (const [cx, cz] of corners) {
      const cy = sampleTerrainY(cx, cz);
      if (cy < minCornerY) minCornerY = cy;
    }
  }
  const slopeDrop = Math.max(0, centerY - minCornerY);
  const foundationSkirtDepth = Number((slopeDrop + 0.85).toFixed(3));
  const plinthHeight = Number(((archetype === 'stoneWatchtower' ? 1.15 : 0.65) * scale).toFixed(3));

  const palette: BuildingStylePalette = {
    ...DEFAULT_PALETTES[archetype],
    ...(spec.palette ?? {}),
  };

  const stories: BuildingStoryPlan[] = [];
  const roofs: BuildingRoofPlan[] = [];
  const chimneys: BuildingChimneyPlan[] = [];
  const sockets: BuildingAttachmentSocket[] = [];

  const groundH = (archetype === 'stoneWatchtower' ? 3.8 : 3.1) * scale;
  const groundStory: BuildingStoryPlan = {
    level: 0,
    offsetX: 0,
    offsetZ: 0,
    width: Number(baseW.toFixed(3)),
    depth: Number(baseD.toFixed(3)),
    baseY: plinthHeight,
    height: Number(groundH.toFixed(3)),
    cantileverX: 0,
    cantileverZ: 0,
    materialSlot: archetype === 'stoneWatchtower' ? 'stonePlinth' : 'agedPlaster',
    hasTimberFraming: archetype !== 'stoneWatchtower',
    hasCorbels: false,
    bays: [],
  };

  // Primary doorway on front wall (strictly respecting character SDF scale)
  const doorW = Math.max(ARCHITECTURAL_SCALE.minDoorWidth, 1.48 * scale);
  const doorH = Math.max(ARCHITECTURAL_SCALE.minDoorHeight, 2.45 * scale);
  const doorOffset =
    archetype === 'stoneWatchtower'
      ? 0
      : Number((((rand() - 0.5) * Math.max(0, baseW - doorW - 2.2)) * 0.55).toFixed(3));
  const frontDoor: BuildingBayPlan = {
    id: 'door_front_main',
    side: 'front',
    kind: 'door',
    alongOffset: doorOffset,
    sillY: 0,
    width: Number(doorW.toFixed(3)),
    height: Number(doorH.toFixed(3)),
    recessDepth: 0.24,
    hasShutters: false,
    hasFlowerBox: false,
  };
  if (canPlaceBay(groundStory.bays, wallSpanFor(groundStory, 'front'), frontDoor)) {
    groundStory.bays.push(frontDoor);
  }

  // Ground-floor windows with asymmetric rhythm
  const sides: WallSide[] = ['front', 'left', 'right', 'back'];
  for (const side of sides) {
    const span = wallSpanFor(groundStory, side);
    const winW = (archetype === 'stoneWatchtower' ? 0.58 : 1.05) * scale;
    const winH = (archetype === 'stoneWatchtower' ? 1.35 : 1.25) * scale;
    const slots = span > 5.4 ? [-span * 0.27, 0, span * 0.27] : [-span * 0.22, span * 0.22];
    slots.forEach((slotOff, idx) => {
      if (side === 'back' && rand() < 0.35) return;
      const cand: BuildingBayPlan = {
        id: `win_0_${side}_${idx}`,
        side,
        kind: archetype === 'stoneWatchtower' ? 'arrowSlit' : 'shutteredWindow',
        alongOffset: Number(slotOff.toFixed(3)),
        sillY: Number((1.05 * scale).toFixed(3)),
        width: Number(winW.toFixed(3)),
        height: Number(winH.toFixed(3)),
        recessDepth: 0.2,
        hasShutters: archetype !== 'stoneWatchtower',
        hasFlowerBox: archetype === 'timberCottage' && side === 'front',
      };
      if (canPlaceBay(groundStory.bays, span, cand)) {
        groundStory.bays.push(cand);
      }
    });
  }
  stories.push(groundStory);

  // Upper cantilevered story for Tavern & Watchtower (and optionally L-wing for Cottage)
  let topStory = groundStory;
  if (archetype === 'cantileverTavern') {
    const cant = 0.42 * scale;
    const upperH = 2.85 * scale;
    const upperStory: BuildingStoryPlan = {
      level: 1,
      offsetX: 0,
      offsetZ: 0,
      width: Number((baseW + cant * 2).toFixed(3)),
      depth: Number((baseD + cant * 2).toFixed(3)),
      baseY: Number((plinthHeight + groundH).toFixed(3)),
      height: Number(upperH.toFixed(3)),
      cantileverX: Number(cant.toFixed(3)),
      cantileverZ: Number(cant.toFixed(3)),
      materialSlot: 'agedPlaster',
      hasTimberFraming: true,
      hasCorbels: true,
      bays: [],
    };
    for (const side of ['front', 'left', 'right'] as WallSide[]) {
      const span = wallSpanFor(upperStory, side);
      const count = span > 6.5 ? 3 : 2;
      for (let i = 0; i < count; i++) {
        const u = -0.3 + (0.6 * i) / (count - 1);
        const cand: BuildingBayPlan = {
          id: `win_1_${side}_${i}`,
          side,
          kind: 'shutteredWindow',
          alongOffset: Number((u * span).toFixed(3)),
          sillY: Number((0.92 * scale).toFixed(3)),
          width: Number((1.1 * scale).toFixed(3)),
          height: Number((1.28 * scale).toFixed(3)),
          recessDepth: 0.2,
          hasShutters: true,
          hasFlowerBox: side === 'front',
        };
        if (canPlaceBay(upperStory.bays, span, cand)) {
          upperStory.bays.push(cand);
        }
      }
    }
    stories.push(upperStory);
    topStory = upperStory;
  } else if (archetype === 'stoneWatchtower') {
    const midH = 3.2 * scale;
    const midStory: BuildingStoryPlan = {
      level: 1,
      offsetX: 0,
      offsetZ: 0,
      width: Number((baseW * 0.92).toFixed(3)),
      depth: Number((baseD * 0.92).toFixed(3)),
      baseY: Number((plinthHeight + groundH).toFixed(3)),
      height: Number(midH.toFixed(3)),
      cantileverX: 0,
      cantileverZ: 0,
      materialSlot: 'stonePlinth',
      hasTimberFraming: false,
      hasCorbels: false,
      bays: [
        {
          id: 'slit_1_front',
          side: 'front',
          kind: 'arrowSlit',
          alongOffset: 0,
          sillY: Number((1.0 * scale).toFixed(3)),
          width: Number((0.52 * scale).toFixed(3)),
          height: Number((1.4 * scale).toFixed(3)),
          recessDepth: 0.24,
          hasShutters: false,
          hasFlowerBox: false,
        },
      ],
    };
    const belfryCant = 0.48 * scale;
    const belfryStory: BuildingStoryPlan = {
      level: 2,
      offsetX: 0,
      offsetZ: 0,
      width: Number((midStory.width + belfryCant * 2).toFixed(3)),
      depth: Number((midStory.depth + belfryCant * 2).toFixed(3)),
      baseY: Number((midStory.baseY + midH).toFixed(3)),
      height: Number((2.45 * scale).toFixed(3)),
      cantileverX: Number(belfryCant.toFixed(3)),
      cantileverZ: Number(belfryCant.toFixed(3)),
      materialSlot: 'agedPlaster',
      hasTimberFraming: true,
      hasCorbels: true,
      bays: [],
    };
    for (const side of sides) {
      belfryStory.bays.push({
        id: `lookout_2_${side}`,
        side,
        kind: 'window',
        alongOffset: 0,
        sillY: Number((0.72 * scale).toFixed(3)),
        width: Number((1.2 * scale).toFixed(3)),
        height: Number((1.15 * scale).toFixed(3)),
        recessDepth: 0.22,
        hasShutters: false,
        hasFlowerBox: false,
      });
    }
    stories.push(midStory, belfryStory);
    topStory = belfryStory;
  }

  // Asymmetric L-wing or T-wing addition for non-tower footprints
  if (footprintShape !== 'rect' && archetype !== 'stoneWatchtower') {
    const wingW = Number((baseW * 0.56).toFixed(3));
    const wingD = Number((baseD * 0.62).toFixed(3));
    const wingH = Number((groundH * 0.92).toFixed(3));
    const wingSide = footprintShape === 'L' ? 1 : rand() < 0.5 ? 1 : -1;
    const wingX = Number((wingSide * (baseW * 0.5 + wingW * 0.36)).toFixed(3));
    const wingZ = Number(((footprintShape === 'T' ? 0 : -baseD * 0.16)).toFixed(3));
    const wingStory: BuildingStoryPlan = {
      level: 0,
      offsetX: wingX,
      offsetZ: wingZ,
      width: wingW,
      depth: wingD,
      baseY: plinthHeight,
      height: wingH,
      cantileverX: 0,
      cantileverZ: 0,
      materialSlot: 'agedPlaster',
      hasTimberFraming: true,
      hasCorbels: false,
      bays: [],
    };
    const wingWin: BuildingBayPlan = {
      id: 'win_wing_front',
      side: 'front',
      kind: 'shutteredWindow',
      alongOffset: 0,
      sillY: Number((1.0 * scale).toFixed(3)),
      width: Number((0.95 * scale).toFixed(3)),
      height: Number((1.15 * scale).toFixed(3)),
      recessDepth: 0.18,
      hasShutters: true,
      hasFlowerBox: true,
    };
    if (canPlaceBay(wingStory.bays, wingW, wingWin)) {
      wingStory.bays.push(wingWin);
    }
    stories.push(wingStory);
    roofs.push({
      id: 'roof_wing',
      style: 'gable',
      offsetX: wingX,
      offsetZ: wingZ,
      baseY: Number((plinthHeight + wingH).toFixed(3)),
      width: wingW,
      depth: wingD,
      ridgeHeight: Number((1.95 * scale).toFixed(3)),
      ridgeShift: Number(((rand() - 0.5) * 0.12).toFixed(3)),
      eaveOverhang: Number((0.46 * scale).toFixed(3)),
      steppedRidge: false,
      rotate90: true,
    });
  }

  // Primary roof with asymmetric ridge shift and generous overhanging eaves
  const roofBaseY = Number((topStory.baseY + topStory.height).toFixed(3));
  roofs.unshift({
    id: 'roof_main',
    style: archetype === 'stoneWatchtower' ? 'pyramidal' : 'gable',
    offsetX: topStory.offsetX,
    offsetZ: topStory.offsetZ,
    baseY: roofBaseY,
    width: topStory.width,
    depth: topStory.depth,
    ridgeHeight: Number(
      ((archetype === 'stoneWatchtower' ? 3.2 : archetype === 'cantileverTavern' ? 2.85 : 2.55) * scale).toFixed(3)
    ),
    ridgeShift: archetype === 'stoneWatchtower' ? 0 : Number((((rand() - 0.5) * 0.18)).toFixed(3)),
    eaveOverhang: Number((0.55 * scale).toFixed(3)),
    steppedRidge: archetype === 'cantileverTavern',
  });

  // Stone chimney stack
  if (archetype !== 'stoneWatchtower') {
    const chX = Number(((rand() < 0.5 ? -1 : 1) * topStory.width * 0.34).toFixed(3));
    const chZ = Number((-topStory.depth * 0.24).toFixed(3));
    chimneys.push({
      x: chX,
      z: chZ,
      baseY: plinthHeight,
      topY: Number((roofBaseY + roofs[0].ridgeHeight + 1.05 * scale).toFixed(3)),
      width: Number((0.88 * scale).toFixed(3)),
      depth: Number((0.88 * scale).toFixed(3)),
    });
  }

  // Named attachment sockets (validated against doorway clearance so props never block entry!)
  const doorWorldX = groundStory.offsetX + frontDoor.alongOffset;
  const doorWorldZ = groundStory.offsetZ + groundStory.depth * 0.5;

  // 1) Wall bracket (hanging tavern sign or lantern beside doorway)
  const bracketOffset =
    frontDoor.alongOffset >= 0
      ? frontDoor.alongOffset - frontDoor.width * 0.5 - 0.55 * scale
      : frontDoor.alongOffset + frontDoor.width * 0.5 + 0.55 * scale;
  const clampedBracket = Math.max(
    -groundStory.width * 0.5 + 0.55,
    Math.min(groundStory.width * 0.5 - 0.55, bracketOffset)
  );
  const wallBracketPt = computeWallPoint(
    groundStory,
    'front',
    clampedBracket,
    plinthHeight + Math.min(groundStory.height - 0.55, doorH + 0.18),
    0.08
  );
  sockets.push({
    id: 'socket_wall_bracket_main',
    kind: 'wallBracket',
    propKind: archetype === 'cantileverTavern' ? 'hangingSign' : 'lantern',
    position: wallBracketPt.pos,
    normal: wallBracketPt.normal,
    yaw: wallBracketPt.yaw,
    scale,
  });

  // 2) Eave hanging lantern / pennant
  const eavePt = computeWallPoint(topStory, 'front', topStory.width * 0.34, roofBaseY - 0.12, 0.32);
  sockets.push({
    id: 'socket_eave_hang_front',
    kind: 'eaveHang',
    propKind: archetype === 'stoneWatchtower' ? 'pennant' : 'lantern',
    position: eavePt.pos,
    normal: eavePt.normal,
    yaw: eavePt.yaw,
    scale,
  });

  // 3) Ground storytelling props (barrels, apple crates) strictly clear of doorway!
  const candidateProps: { x: number; z: number; propKind: BuildingPropKind; yaw: number }[] = [
    {
      x: groundStory.offsetX - groundStory.width * 0.38,
      z: groundStory.offsetZ + groundStory.depth * 0.5 + 0.52 * scale,
      propKind: 'barrel',
      yaw: 0.3,
    },
    {
      x: groundStory.offsetX + groundStory.width * 0.38,
      z: groundStory.offsetZ + groundStory.depth * 0.5 + 0.54 * scale,
      propKind: 'appleCrate',
      yaw: -0.25,
    },
    {
      x: groundStory.offsetX - groundStory.width * 0.5 - 0.52 * scale,
      z: groundStory.offsetZ + groundStory.depth * 0.2,
      propKind: 'barrel',
      yaw: 1.1,
    },
  ];
  candidateProps.forEach((cp, idx) => {
    if (rand() > propDensity + 0.15) return;
    const distToDoor = Math.hypot(cp.x - doorWorldX, cp.z - doorWorldZ);
    if (distToDoor < ARCHITECTURAL_SCALE.doorPropClearance + frontDoor.width * 0.5) return;
    const groundY = sampleTerrainY ? sampleTerrainY(worldX + cp.x, worldZ + cp.z) - centerY : 0;
    sockets.push({
      id: `socket_ground_prop_${idx}`,
      kind: 'groundProp',
      propKind: cp.propKind,
      position: [Number(cp.x.toFixed(3)), Number(groundY.toFixed(3)), Number(cp.z.toFixed(3))],
      normal: [0, 1, 0],
      yaw: cp.yaw,
      scale,
    });
  });

  // 4) Vine anchor on side wall
  const vinePt = computeWallPoint(groundStory, 'left', 0, plinthHeight + groundStory.height * 0.65, 0.04);
  sockets.push({
    id: 'socket_vine_anchor_left',
    kind: 'vineAnchor',
    propKind: 'ivyVine',
    position: vinePt.pos,
    normal: vinePt.normal,
    yaw: vinePt.yaw,
    scale,
  });

  return {
    version: 1,
    seed: spec.seed,
    archetype,
    footprintShape,
    worldX,
    worldZ,
    terrainBaseY: Number(centerY.toFixed(3)),
    minCornerTerrainY: Number(minCornerY.toFixed(3)),
    foundationSkirtDepth,
    plinthHeight,
    palette,
    stories,
    roofs,
    chimneys,
    sockets,
  };
}

/**
 * Deterministic pre-compile validator ensuring:
 * (a) foundation skirts ground below sloped terrain,
 * (b) doors meet character SDF clearance,
 * (c) bays never overlap corners or each other,
 * (d) no ground/porch props overlap doorways or float.
 */
export function validateBuildingPlan(plan: BuildingPlan): BuildingPlanValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (plan.stories.length === 0) {
    errors.push('BuildingPlan must contain at least one story.');
  }

  // (a) Foundation skirt check
  const skirtBottomY = plan.terrainBaseY - plan.foundationSkirtDepth;
  if (skirtBottomY > plan.minCornerTerrainY - 0.3) {
    errors.push(
      `Foundation skirt bottom (${skirtBottomY.toFixed(2)}) does not extend >=0.3m below lowest terrain corner (${plan.minCornerTerrainY.toFixed(2)}).`
    );
  }

  // (b) & (c) Bay clearance & corner overlap checks
  const doorPositions: { x: number; z: number; halfW: number }[] = [];
  for (const story of plan.stories) {
    for (let i = 0; i < story.bays.length; i++) {
      const bay = story.bays[i];
      const wallSpan = wallSpanFor(story, bay.side);
      const halfSpan = wallSpan * 0.5;
      const bLeft = bay.alongOffset - bay.width * 0.5;
      const bRight = bay.alongOffset + bay.width * 0.5;
      if (bLeft < -halfSpan + ARCHITECTURAL_SCALE.cornerClearance - 0.01) {
        errors.push(`Bay ${bay.id} overlaps left corner on ${bay.side} wall.`);
      }
      if (bRight > halfSpan - ARCHITECTURAL_SCALE.cornerClearance + 0.01) {
        errors.push(`Bay ${bay.id} overlaps right corner on ${bay.side} wall.`);
      }
      if (bay.kind === 'door') {
        if (bay.width < ARCHITECTURAL_SCALE.minDoorWidth - 0.01) {
          errors.push(`Door ${bay.id} width (${bay.width}) is below character SDF clearance (${ARCHITECTURAL_SCALE.minDoorWidth}).`);
        }
        if (bay.height < ARCHITECTURAL_SCALE.minDoorHeight - 0.01) {
          errors.push(`Door ${bay.id} height (${bay.height}) is below character SDF clearance (${ARCHITECTURAL_SCALE.minDoorHeight}).`);
        }
        const pt = computeWallPoint(story, bay.side, bay.alongOffset, story.baseY);
        doorPositions.push({ x: pt.pos[0], z: pt.pos[2], halfW: bay.width * 0.5 });
      }
      for (let j = i + 1; j < story.bays.length; j++) {
        const other = story.bays[j];
        if (other.side !== bay.side) continue;
        const oLeft = other.alongOffset - other.width * 0.5;
        const oRight = other.alongOffset + other.width * 0.5;
        if (bRight > oLeft - 0.01 && bLeft < oRight + 0.01) {
          errors.push(`Bays ${bay.id} and ${other.id} overlap on ${bay.side} wall.`);
        }
      }
    }
  }

  // (d) Socket doorway clearance & floating prop check
  for (const sock of plan.sockets) {
    if (sock.kind === 'groundProp' || sock.kind === 'porchDeck') {
      for (const door of doorPositions) {
        const dist = Math.hypot(sock.position[0] - door.x, sock.position[2] - door.z);
        if (dist < door.halfW + 0.65) {
          errors.push(`Socket ${sock.id} (${sock.propKind}) overlaps doorway clearance (dist=${dist.toFixed(2)}m).`);
        }
      }
      if (sock.position[1] > plan.plinthHeight + 0.5) {
        errors.push(`Ground prop socket ${sock.id} floats above terrain/plinth (y=${sock.position[1]}).`);
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

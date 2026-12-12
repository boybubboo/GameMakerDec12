import type {
  BehaviorCard,
  BuildingMaterialId,
  CottagePieceId,
  EntityKind,
  LevelEntity,
  PlayerBuiltPiece,
  TerrainData,
} from '../types/maker';
import { IslandTerrain, sampleTerrainHeight, uid } from '../utils/terrain';
import { createEntity } from './registries/catalogs';

/**
 * Bumped whenever Hanklin Village layout, building scales, or riverfront positions change
 * so pre-existing localStorage village saves automatically refresh `rhv_*` template pieces
 * while keeping any player-built custom pieces intact.
 */
export const HANKLIN_VILLAGE_LAYOUT_VERSION = 3;

function makeCard(whenKey: string, actionKeys: string[], detail = ''): BehaviorCard {
  return {
    id: uid(),
    when: { id: uid(), key: whenKey, detail: '' },
    conditions: [],
    actions: actionKeys.map((k) => ({
      id: uid(),
      key: k,
      detail: k === 'say' || k === 'playAnimation' ? detail : '',
    })),
    isOnce: false,
    isEnabled: true,
  };
}

interface PiecePlacementOptions {
  isUpperStory?: boolean;
  scale?: number;
  customDimensions?: { width: number; length: number; height: number };
  variantSeed?: number;
}

interface ComposerOptions {
  yShift?: number;
  /** Uniform architectural scale applied to building shells (2.0 = spacious 2× interiors). */
  scale?: number;
  /** Half-width (meters, already in world meters) sampled across the footprint to prevent ground clipping. */
  footHalfW?: number;
  /** Half-depth (meters, already in world meters) sampled across the footprint to prevent ground clipping. */
  footHalfD?: number;
}

/**
 * Generates the complete, handcrafted storybook medieval village of Hanklin Village
 * across the central riverside meadows of Floating Island Sanctuary.
 * All walk-in buildings use spacious 2× architectural shells with human-proportioned interiors
 * and footprint-max-Y grounding so terrain never tears through floors.
 */
export function buildFloatingIslandVillagePieces(terrain: TerrainData): PlayerBuiltPiece[] {
  const pieces: PlayerBuiltPiece[] = [];
  let seq = 1;

  const ground = (x: number, z: number): number => sampleTerrainHeight(terrain, x, z);
  const normDeg = (deg: number): number => ((Math.round(deg) % 360) + 360) % 360;

  const addWorld = (
    pieceId: CottagePieceId,
    material: BuildingMaterialId,
    x: number,
    y: number,
    z: number,
    rotationDeg = 0,
    opts?: PiecePlacementOptions
  ) => {
    const idx = seq++;
    pieces.push({
      id: `rhv_${idx}_${pieceId}`,
      pieceId,
      material,
      stylePackId: 'woodlandCottage',
      worldPos: [
        Math.round(x * 1000) / 1000,
        Math.round(y * 1000) / 1000,
        Math.round(z * 1000) / 1000,
      ],
      rotationDeg: normDeg(rotationDeg),
      scale: opts?.scale ?? 1,
      variantSeed: opts?.variantSeed ?? idx * 17 + 7,
      placedAt: idx,
      ...(opts?.isUpperStory ? { isUpperStory: true } : {}),
      ...(opts?.customDimensions ? { customDimensions: opts.customDimensions } : {}),
    });
  };

  const addGrounded = (
    pieceId: CottagePieceId,
    material: BuildingMaterialId,
    x: number,
    z: number,
    rotationDeg = 0,
    yOffset = 0,
    opts?: PiecePlacementOptions
  ) => {
    addWorld(pieceId, material, x, ground(x, z) + yOffset, z, rotationDeg, opts);
  };

  /**
   * Local-space composer for a multi-piece building anchored at (cx, cz) facing `facingDeg`
   * (where local +Z faces the street / Town Square).
   * - `put(...)` places structural shell pieces scaled by `shellScale` (`S`), scaling `(lx, ly, lz)` by `S`.
   * - `putInterior(...)` places interior furniture at `(lx * S, ly * S, lz * S)` with human-proportioned scale.
   * - `putGrounded(...)` places outdoor props at `(lx * S, ground, lz * S)` with natural outdoor scale.
   * - `toWorld(wxLocal, wzLocal)` maps unscaled world-meter offsets directly to world (x, z).
   */
  const makeComposer = (cx: number, cz: number, facingDeg: number, cfg: ComposerOptions = {}) => {
    const S = cfg.scale ?? 1;
    const yShift = cfg.yShift ?? 0;
    const rad = (facingDeg * Math.PI) / 180;
    const cosR = Math.cos(rad);
    const sinR = Math.sin(rad);

    const toWorld = (lxMeters: number, lzMeters: number): [number, number] => [
      cx + lxMeters * cosR + lzMeters * sinR,
      cz - lxMeters * sinR + lzMeters * cosR,
    ];

    let maxFootY = ground(cx, cz);
    if (cfg.footHalfW && cfg.footHalfD) {
      for (let ix = -2; ix <= 2; ix++) {
        for (let iz = -2; iz <= 2; iz++) {
          const [sx, sz] = toWorld((ix / 2) * cfg.footHalfW, (iz / 2) * cfg.footHalfD);
          const gy = ground(sx, sz);
          if (gy > maxFootY) maxFootY = gy;
        }
      }
    }
    // Elevate plinth slightly above highest footprint ground vertex so terrain can never tear through floors
    const baseY = (cfg.footHalfW && cfg.footHalfD ? Math.max(ground(cx, cz), maxFootY + 0.04) : ground(cx, cz)) + yShift;

    const put = (
      lx: number,
      ly: number,
      lz: number,
      localRotDeg: number,
      pieceId: CottagePieceId,
      material: BuildingMaterialId,
      opts?: PiecePlacementOptions
    ) => {
      const [wx, wz] = toWorld(lx * S, lz * S);
      addWorld(pieceId, material, wx, baseY + ly * S, wz, facingDeg + localRotDeg, {
        ...opts,
        scale: opts?.scale ?? S,
      });
    };

    const putInterior = (
      lx: number,
      ly: number,
      lz: number,
      localRotDeg: number,
      pieceId: CottagePieceId,
      material: BuildingMaterialId,
      interiorScale = 1.25,
      opts?: PiecePlacementOptions
    ) => {
      const [wx, wz] = toWorld(lx * S, lz * S);
      addWorld(pieceId, material, wx, baseY + ly * S, wz, facingDeg + localRotDeg, {
        ...opts,
        scale: opts?.scale ?? interiorScale,
      });
    };

    const putGrounded = (
      lx: number,
      lz: number,
      localRotDeg: number,
      pieceId: CottagePieceId,
      material: BuildingMaterialId,
      yOffset = 0,
      opts?: PiecePlacementOptions
    ) => {
      const [wx, wz] = toWorld(lx * S, lz * S);
      addGrounded(pieceId, material, wx, wz, facingDeg + localRotDeg, yOffset, opts);
    };

    return { baseY, scale: S, toWorld, put, putInterior, putGrounded };
  };

  /**
   * Builds a modular fenced back storage lot behind any 2× shop using rustic split-rail fences.
   */
  const addBuildingBackYardFence = (
    c: ReturnType<typeof makeComposer>,
    halfW: number,
    backWallZ: number,
    yardDepth: number
  ) => {
    const fenceScale = c.scale > 1.4 ? 1.35 : 1.0;
    const backZ = backWallZ - yardDepth;
    if (c.scale > 1.4) {
      c.putGrounded(-halfW, backWallZ - yardDepth * 0.28, 90, 'rusticTimberFence', 'timberPlank', 0, { scale: fenceScale });
      c.putGrounded(-halfW, backWallZ - yardDepth * 0.74, 90, 'rusticTimberFence', 'timberPlank', 0, { scale: fenceScale });
      c.putGrounded(halfW, backWallZ - yardDepth * 0.28, 90, 'rusticTimberFence', 'timberPlank', 0, { scale: fenceScale });
      c.putGrounded(halfW, backWallZ - yardDepth * 0.74, 90, 'rusticTimberFence', 'timberPlank', 0, { scale: fenceScale });
      if (halfW >= 2.6) {
        c.putGrounded(-2.0, backZ, 0, 'rusticTimberFence', 'timberPlank', 0, { scale: fenceScale });
        c.putGrounded(0.0, backZ, 0, 'rusticTimberFence', 'timberPlank', 0, { scale: fenceScale });
        c.putGrounded(2.0, backZ, 0, 'rusticTimberFence', 'timberPlank', 0, { scale: fenceScale });
      } else {
        c.putGrounded(-1.15, backZ, 0, 'rusticTimberFence', 'timberPlank', 0, { scale: fenceScale });
        c.putGrounded(1.15, backZ, 0, 'rusticTimberFence', 'timberPlank', 0, { scale: fenceScale });
      }
    } else {
      c.putGrounded(-halfW, backWallZ - yardDepth * 0.5, 90, 'rusticTimberFence', 'timberPlank');
      c.putGrounded(halfW, backWallZ - yardDepth * 0.5, 90, 'rusticTimberFence', 'timberPlank');
      if (halfW >= 2.6) {
        c.putGrounded(-1.6, backZ, 0, 'rusticTimberFence', 'timberPlank');
        c.putGrounded(1.6, backZ, 0, 'rusticTimberFence', 'timberPlank');
      } else {
        c.putGrounded(-0.85, backZ, 0, 'rusticTimberFence', 'timberPlank');
        c.putGrounded(1.15, backZ, 0, 'rusticTimberFence', 'timberPlank');
      }
    }
  };

  // =========================================================================
  // 1. GRAND VILLAGE ENTRANCE ARCH (-58, 61), ROADWAY LANTERNS & NOTICE BOARD
  //    (Set well west of the Tavern and village shops for a grand open arrival!)
  // =========================================================================
  addGrounded('villageEntranceArch', 'timberPlank', -58.0, 61.0, 88, 0, { scale: 1.25 });
  addGrounded('streetLampPost', 'rustedIron', -60.5, 57.4, 88);
  addGrounded('streetLampPost', 'rustedIron', -60.5, 64.6, 268);
  // Rustic split-rail fencing welcoming visitors along the entry lane
  addGrounded('rusticTimberFence', 'timberPlank', -63.4, 57.6, 2);
  addGrounded('rusticTimberFence', 'timberPlank', -66.0, 58.2, 10);
  addGrounded('rusticTimberFence', 'timberPlank', -63.4, 64.4, 2);
  addGrounded('rusticTimberFence', 'timberPlank', -66.0, 65.0, 10);
  addGrounded('wildflowerBed', 'mossyThatch', -56.4, 57.0, 2);
  addGrounded('wildflowerBed', 'mossyThatch', -56.4, 65.0, 182);

  // Roofed Town Notice Board on the north roadside verge just inside the Entrance Arch
  addGrounded('roofedNoticeBoard', 'cedarShingle', -53.5, 56.8, -22);

  // =========================================================================
  // 2. MARKET PLAZA (-7.5, 74.0) — STONE FOUNTAIN, GREAT OAK, BENCHES & 4 CARTS
  // =========================================================================
  {
    const mp = makeComposer(-7.5, 74.0, 175);
    mp.putGrounded(0, 0, 0, 'townSquareFountain', 'hewnStone');
    mp.putGrounded(0, 4.2, 180, 'gardenBench', 'timberPlank');
    mp.putGrounded(0, -4.2, 0, 'gardenBench', 'timberPlank');
    mp.putGrounded(-4.2, 0, 90, 'gardenBench', 'timberPlank');
    mp.putGrounded(4.2, 0, -90, 'gardenBench', 'timberPlank');

    // 4 Distinct Covered Market Carts (Fruit, Vegetables, Fish, Meat) framing the Market Plaza
    mp.putGrounded(-4.6, 4.8, 145, 'coveredMarketCart', 'clayTile', 0, { variantSeed: 0 });
    mp.putGrounded(4.6, 4.8, -145, 'coveredMarketCart', 'mossyThatch', 0, { variantSeed: 1 });
    mp.putGrounded(-4.8, -3.4, 40, 'coveredMarketCart', 'blueScallopSlate', 0, { variantSeed: 2 });
    mp.putGrounded(4.8, -3.4, -40, 'coveredMarketCart', 'thatchedStraw', 0, { variantSeed: 3 });

    // Great Oak Tree shading the south back of the Market Plaza
    mp.putGrounded(0, -7.8, 18, 'greatVillageOak', 'roundLogs');
    mp.putGrounded(-3.0, -6.6, -55, 'gardenBench', 'timberPlank');
    mp.putGrounded(3.0, -6.6, 55, 'gardenBench', 'timberPlank');
  }

  // Cobblestone Footpaths stepping cleanly along the swinging boulevard from Arch (-58, 61) to Bridge (10.8, 44.7)
  const cobbleTiles: [number, number, number][] = [
    [-55.0, 60.9, 88],
    [-50.5, 60.8, 89],
    [-46.0, 60.8, 90],
    [-41.5, 60.8, 90],
    [-37.0, 60.8, 90],
    [-32.5, 60.7, 91],
    [-28.0, 60.5, 93],
    [-23.5, 60.1, 96],
    [-19.0, 59.4, 100],
    [-14.5, 58.4, 104],
    [-10.0, 57.2, 108],
    [-5.5, 55.6, 113],
    [-1.2, 53.7, 118],
    [3.0, 51.4, 124],
    [6.8, 48.5, 130],
    [-9.0, 61.8, 6],
    [-8.3, 66.2, 6],
    [23.4, 29.8, -40],
    [25.6, 26.8, -32],
  ];
  for (const [cx, cz, rot] of cobbleTiles) {
    addGrounded('cobbleRoadPatch', 'randomCobble', cx, cz, rot);
  }

  // Street Lanterns paired symmetrically along both sides of the swinging village boulevard
  const squareLanterns: [number, number, number][] = [
    [-50.5, 56.6, 0],
    [-50.5, 65.0, 180],
    [-36.5, 56.6, 0],
    [-36.5, 65.0, 180],
    [-22.5, 55.8, 7],
    [-22.0, 64.2, -173],
    [-11.5, 53.4, 14],
    [-10.2, 61.8, -166],
    [-2.5, 49.6, 24],
    [0.4, 57.6, -156],
    [4.4, 45.6, 36],
    [8.2, 52.8, -144],
    [22.4, 34.4, 138],
    [23.2, 27.6, 45],
    [-19.2, 24.4, 150],
  ];
  for (const [lx, lz, rot] of squareLanterns) {
    addGrounded('streetLampPost', 'rustedIron', lx, lz, rot);
  }

  // =========================================================================
  // 3. THE GOLDEN TANKARD TAVERN (-35.0, 78.0) — SOUTH ROW LOT 1 (2× SCALE: 12m × 8m)
  //    Spacious meadow lot clear of western hill, with dedicated cobblestone entry lane and courtyard!
  // =========================================================================
  {
    const t = makeComposer(-35.0, 78.0, 178, { scale: 2.0, footHalfW: 6.2, footHalfD: 4.2 });
    // 12m × 8m Fieldstone plinth floor
    for (const fx of [-2, 0, 2]) {
      for (const fz of [-1, 1]) {
        t.put(fx, 0, fz, 0, 'cottageFoundation', 'mossyFieldstone');
      }
    }
    const wallY = 0.36;
    // Ground-story walls: mossy stone lower corners & warm plaster crossbeams
    t.put(-2, wallY, 2, 0, 'pictureBayWindowWall', 'wattlePlaster');
    t.put(0, wallY, 2, 0, 'archedDoorway', 'mossyFieldstone');
    t.put(2, wallY, 2, 0, 'shutteredWindowWall', 'wattlePlaster');
    t.put(-2, wallY, -2, 180, 'crossbeamTimberWall', 'mossyFieldstone');
    t.put(0, wallY, -2, 180, 'crossbeamTimberWall', 'wattlePlaster');
    t.put(2, wallY, -2, 180, 'archedWindowWall', 'wattlePlaster');
    t.put(-3, wallY, -1, 270, 'crossbeamTimberWall', 'mossyFieldstone');
    t.put(-3, wallY, 1, 270, 'shutteredWindowWall', 'wattlePlaster');
    t.put(3, wallY, -1, 90, 'crossbeamTimberWall', 'mossyFieldstone');
    t.put(3, wallY, 1, 90, 'roundWindowWall', 'wattlePlaster');

    // Signature overhanging jetted medieval second story on carved corbels!
    const upperY = wallY + 2.18;
    t.put(-2, upperY, 2, 0, 'jettedUpperWall', 'wattlePlaster', { isUpperStory: true });
    t.put(0, upperY, 2, 0, 'cottageLoftWindow', 'wattlePlaster', { isUpperStory: true });
    t.put(0, upperY + 1.1, 2, 0, 'cottageHalfWall', 'wattlePlaster', { isUpperStory: true });
    t.put(2, upperY, 2, 0, 'jettedUpperWall', 'wattlePlaster', { isUpperStory: true });
    t.put(-2, upperY, -2, 180, 'crossbeamTimberWall', 'wattlePlaster', { isUpperStory: true });
    t.put(0, upperY, -2, 180, 'archedWindowWall', 'wattlePlaster', { isUpperStory: true });
    t.put(2, upperY, -2, 180, 'crossbeamTimberWall', 'wattlePlaster', { isUpperStory: true });
    t.put(-3, upperY, -1, 270, 'crossbeamTimberWall', 'wattlePlaster', { isUpperStory: true });
    t.put(-3, upperY, 1, 270, 'archedWindowWall', 'wattlePlaster', { isUpperStory: true });
    t.put(3, upperY, -1, 90, 'crossbeamTimberWall', 'wattlePlaster', { isUpperStory: true });
    t.put(3, upperY, 1, 90, 'archedWindowWall', 'wattlePlaster', { isUpperStory: true });

    // Steep blue-slate roof with twin eyebrow dormers, central front gable & smoking chimney
    const roofY = upperY + 2.15;
    t.put(0, roofY, 0, 90, 'scallopedSlateRoof', 'blueScallopSlate', {
      customDimensions: { width: 5.2, length: 6.9, height: 2.1 },
    });
    t.put(0, roofY + 0.08, 2.12, 0, 'cottageGable', 'wattlePlaster', {
      customDimensions: { width: 2.35, length: 2.6, height: 1.75 },
    });
    t.put(-2.0, roofY + 0.45, 1.55, 0, 'eyebrowDormer', 'blueScallopSlate');
    t.put(2.0, roofY + 0.45, 1.55, 0, 'eyebrowDormer', 'blueScallopSlate');
    t.put(-2.2, roofY + 0.35, -1.25, 0, 'stoneChimney', 'mossyFieldstone');

    // Wide Tavern Front Veranda Porch, Lanterns, Flowers & Embossed Ale Tankard Sign
    // Porch steps meet doorway threshold seamlessly at lz = 2.55 (no dead gap)
    t.put(0, 0, 2.85, 0, 'timberPorchShelter', 'blueScallopSlate');
    t.put(0, 0, 2.55, 0, 'stonePorchSteps', 'mossyFieldstone');
    t.put(-2.6, 0, 2.85, 0, 'timberBeamPost', 'timberPlank');
    t.put(2.6, 0, 2.85, 0, 'timberBeamPost', 'timberPlank');
    t.put(-1.12, wallY + 1.85, 2.32, 0, 'cottageLantern', 'rustedIron', { scale: 1.45 });
    t.put(1.12, wallY + 1.85, 2.32, 0, 'cottageLantern', 'rustedIron', { scale: 1.45 });
    t.put(2.92, wallY + 1.92, 2.52, 0, 'signTavern', 'timberPlank', { scale: 1.45 });
    t.put(-2.0, wallY + 0.72, 2.48, 0, 'windowFlowerBox', 'timberPlank', { scale: 1.65 });
    t.put(2.0, wallY + 0.72, 2.42, 0, 'windowFlowerBox', 'timberPlank', { scale: 1.65 });
    t.put(-3.24, wallY + 0.25, 0.0, 270, 'climbingIvyDrape', 'mossyThatch', { scale: 1.85 });
    t.putGrounded(-2.1, 3.25, 0, 'gardenBench', 'timberPlank', 0, { scale: 1.15 });
    t.putGrounded(2.1, 3.25, 0, 'gardenBench', 'timberPlank', 0, { scale: 1.15 });

    // Spacious Stocked Tavern Hall Interior (human-proportioned furniture with wide aisles!)
    t.putInterior(1.75, wallY, -1.25, 0, 'tavernBarCounter', 'timberPlank', 1.45);
    t.putInterior(-2.25, wallY, -1.35, 0, 'stoneHearth', 'mossyFieldstone', 1.65);
    t.putInterior(-1.65, wallY, 0.55, 0, 'cottageTable', 'timberPlank', 1.25);
    t.putInterior(1.45, wallY, 0.65, 90, 'cottageTable', 'timberPlank', 1.25);
    t.putInterior(0.0, wallY, 0.15, 0, 'wovenRug', 'clayTile', 1.75);

    // Back Yard Storage Lot
    addBuildingBackYardFence(t, 2.8, -2.2, 2.4);
    t.putGrounded(-1.5, -3.2, 15, 'bookshelf', 'timberPlank', 0, { scale: 1.15 });
    t.putGrounded(1.2, -3.4, 0, 'gardenBench', 'timberPlank', 0, { scale: 1.15 });
  }

  // Wooden Hitching Area with water trough & hay beside the Tavern entrance (horses spawn alongside!)
  addGrounded('horseHitchingArea', 'timberPlank', -42.5, 75.0, 178, 0, { scale: 1.15 });

  // =========================================================================
  // 4. IRONHEARTH BLACKSMITH (-12.5, 44.0) — NORTH ROW LOT 3 (1.75× OPEN FORGE DECK)
  // =========================================================================
  {
    const b = makeComposer(-12.5, 44.0, 18, { scale: 1.75, footHalfW: 5.0, footHalfD: 4.5 });
    // Wide walkable raised wooden platform with front 3-step stairs, heavy corner posts & shingle shelter roof
    b.put(0, 0, 0, 0, 'blacksmithPlatform', 'cedarShingle');
    const deckY = 0.54;
    // Brick smelter, glowing coal forge, animated bellows, iron anvil & oversized hammer
    b.putInterior(-0.95, deckY, -1.0, 18, 'blacksmithForge', 'masonryBrick', 1.45);
    // Weapon & tool racks flanking the spacious forge deck
    b.putInterior(1.8, deckY, -0.9, -32, 'weaponToolRack', 'timberPlank', 1.3);
    b.putInterior(-1.95, deckY, 0.85, 82, 'weaponToolRack', 'timberPlank', 1.3);
    // Embossed Blacksmith Guild Sign mounted on a stout front oak post
    b.putGrounded(2.65, 2.55, 0, 'timberBeamPost', 'timberPlank', 0, { scale: 1.4 });
    b.put(2.65, 1.82, 2.95, 0, 'signBlacksmith', 'timberPlank', { scale: 1.4 });
    // Quench well & firewood/ore back yard behind the forge
    b.putGrounded(-3.1, 1.8, 25, 'stoneWell', 'mossyFieldstone', 0, { scale: 1.15 });
    b.putGrounded(3.2, 1.1, -20, 'cottageTable', 'timberPlank', 0, { scale: 1.15 });
    addBuildingBackYardFence(b, 2.6, -2.5, 2.2);
  }

  // =========================================================================
  // 5. HONEYCRUST BAKERY (-24.5, 76.5) — SOUTH ROW LOT 2 (2× SCALE: 12m × 8m)
  // =========================================================================
  {
    const bk = makeComposer(-23.5, 77.5, -174, { scale: 2.0, footHalfW: 6.2, footHalfD: 4.2 });
    for (const fx of [-2, 0, 2]) {
      for (const fz of [-1, 1]) {
        bk.put(fx, 0, fz, 0, 'cottageFoundation', 'mossyFieldstone');
      }
    }
    const wallY = 0.36;
    bk.put(-2, wallY, 2, 0, 'pictureBayWindowWall', 'wattlePlaster');
    bk.put(0, wallY, 2, 0, 'hobbitDoor', 'mossyFieldstone');
    bk.put(2, wallY, 2, 0, 'shutteredWindowWall', 'wattlePlaster');
    bk.put(-2, wallY, -2, 180, 'crossbeamTimberWall', 'masonryBrick');
    bk.put(0, wallY, -2, 180, 'crossbeamTimberWall', 'wattlePlaster');
    bk.put(2, wallY, -2, 180, 'archedWindowWall', 'wattlePlaster');
    bk.put(-3, wallY, -1, 270, 'crossbeamTimberWall', 'wattlePlaster');
    bk.put(-3, wallY, 1, 270, 'roundWindowWall', 'wattlePlaster');
    bk.put(3, wallY, -1, 90, 'crossbeamTimberWall', 'wattlePlaster');
    bk.put(3, wallY, 1, 90, 'shutteredWindowWall', 'wattlePlaster');

    // Warm golden-straw thatch roof with street-facing gable, pitched dormer & smoking oven chimney
    const roofY = wallY + 2.15;
    bk.put(0, roofY, 0, 0, 'mossyThatchRoof', 'thatchedStraw', {
      customDimensions: { width: 6.8, length: 4.9, height: 2.05 },
    });
    bk.put(-1.75, roofY + 0.42, 0.25, 270, 'roofGableWindow', 'thatchedStraw');
    bk.put(1.85, roofY + 0.25, -1.1, 0, 'stoneChimney', 'masonryBrick');

    // Front Porch, Outdoor Bread & Pastry Display, Lanterns & Embossed Bread Sign
    bk.put(0, 0, 3.0, 0, 'timberPorchShelter', 'thatchedStraw');
    bk.put(0, 0, 2.7, 0, 'stonePorchSteps', 'mossyFieldstone');
    bk.putGrounded(-2.0, 3.05, 8, 'bakeryDisplayRack', 'timberPlank', 0, { scale: 1.25 });
    bk.put(2.85, wallY + 1.78, 2.48, 0, 'signBakery', 'timberPlank', { scale: 1.45 });
    bk.put(-1.12, wallY + 1.82, 2.32, 0, 'cottageLantern', 'rustedIron', { scale: 1.45 });
    bk.put(1.12, wallY + 1.82, 2.32, 0, 'cottageLantern', 'rustedIron', { scale: 1.45 });
    bk.put(2.0, wallY + 0.72, 2.42, 0, 'windowFlowerBox', 'timberPlank', { scale: 1.65 });
    bk.putGrounded(2.0, 3.25, 0, 'wildflowerBed', 'mossyThatch', 0, { scale: 1.25 });

    // Spacious Stocked Bakery Interior
    bk.putInterior(1.85, wallY, -1.2, -18, 'bakeryBrickOven', 'masonryBrick', 1.45);
    bk.putInterior(-1.85, wallY, -1.15, 14, 'bakeryDisplayRack', 'timberPlank', 1.3);
    bk.putInterior(-1.4, wallY, 0.65, 0, 'cottageTable', 'timberPlank', 1.25);
    bk.putInterior(0, wallY, 0.25, 0, 'wovenRug', 'thatchedStraw', 1.75);
    addBuildingBackYardFence(bk, 2.8, -2.2, 2.2);
  }

  // =========================================================================
  // 6. HANKLIN TOWN BANK (24.5, 66.0) — SOUTH ROW LOT 5 (2× SCALE: 12m × 8m)
  // =========================================================================
  {
    const bn = makeComposer(24.5, 66.0, -160, { scale: 2.0, footHalfW: 6.2, footHalfD: 4.2 });
    for (const fx of [-2, 0, 2]) {
      for (const fz of [-1, 1]) {
        bn.put(fx, 0, fz, 0, 'cottageFoundation', 'squareFlagstone');
      }
    }
    const wallY = 0.36;
    bn.put(-2, wallY, 2, 0, 'ashlarBankWall', 'hewnStone');
    bn.put(0, wallY, 2, 0, 'archedDoorway', 'hewnStone');
    bn.put(2, wallY, 2, 0, 'ashlarBankWall', 'hewnStone');
    bn.put(-2, wallY, -2, 180, 'ashlarBankWall', 'hewnStone');
    bn.put(0, wallY, -2, 180, 'ashlarBankWall', 'sandstone');
    bn.put(2, wallY, -2, 180, 'ashlarBankWall', 'hewnStone');
    bn.put(-3, wallY, -1, 270, 'ashlarBankWall', 'hewnStone');
    bn.put(-3, wallY, 1, 270, 'roundWindowWall', 'sandstone');
    bn.put(3, wallY, -1, 90, 'ashlarBankWall', 'hewnStone');
    bn.put(3, wallY, 1, 90, 'shutteredWindowWall', 'sandstone');

    // Upper stately clerestory knee-wall for grand bank height
    const kneeY = wallY + 2.22;
    bn.put(-2, kneeY, 2, 0, 'cottageLoftWindow', 'sandstone', { isUpperStory: true });
    bn.put(0, kneeY, 2, 0, 'cottageHalfWall', 'hewnStone', { isUpperStory: true });
    bn.put(2, kneeY, 2, 0, 'cottageLoftWindow', 'sandstone', { isUpperStory: true });
    bn.put(-2, kneeY, -2, 180, 'cottageHalfWall', 'hewnStone', { isUpperStory: true });
    bn.put(0, kneeY, -2, 180, 'cottageHalfWall', 'hewnStone', { isUpperStory: true });
    bn.put(2, kneeY, -2, 180, 'cottageHalfWall', 'hewnStone', { isUpperStory: true });
    bn.put(-3, kneeY, -1, 270, 'cottageHalfWall', 'hewnStone', { isUpperStory: true });
    bn.put(-3, kneeY, 1, 270, 'cottageHalfWall', 'hewnStone', { isUpperStory: true });
    bn.put(3, kneeY, -1, 90, 'cottageHalfWall', 'hewnStone', { isUpperStory: true });
    bn.put(3, kneeY, 1, 90, 'cottageHalfWall', 'hewnStone', { isUpperStory: true });

    const roofY = kneeY + 1.08;
    bn.put(0, roofY, 0, 90, 'scallopedSlateRoof', 'crackedSlate', {
      customDimensions: { width: 5.0, length: 6.8, height: 1.9 },
    });
    bn.put(0, roofY + 0.45, 1.48, 0, 'eyebrowDormer', 'crackedSlate');
    bn.put(2.0, roofY + 0.25, -1.0, 0, 'stoneChimney', 'hewnStone');

    // Bank Front Steps, Flanking Street Lamps & Embossed Gold Key Sign
    bn.put(0, 0, 2.72, 0, 'stonePorchSteps', 'squareFlagstone');
    bn.put(-1.2, wallY + 1.95, 2.34, 0, 'cottageLantern', 'rustedIron', { scale: 1.45 });
    bn.put(1.2, wallY + 1.95, 2.34, 0, 'cottageLantern', 'rustedIron', { scale: 1.45 });
    bn.put(-2.85, wallY + 1.92, 2.48, 0, 'signBank', 'timberPlank', { scale: 1.45 });
    bn.putGrounded(-2.15, 3.05, 0, 'streetLampPost', 'rustedIron', 0, { scale: 1.15 });
    bn.putGrounded(2.15, 3.05, 0, 'streetLampPost', 'rustedIron', 0, { scale: 1.15 });

    // Grand Bank Interior: Barred Teller Counter, Vault Strongboxes & Ledger Bookshelves
    bn.putInterior(0, wallY, -1.2, 0, 'bankTellerCounter', 'hewnStone', 1.45);
    bn.putInterior(-2.25, wallY, -1.1, 45, 'bookshelf', 'timberPlank', 1.3);
    bn.putInterior(2.25, wallY, -1.1, -45, 'bookshelf', 'timberPlank', 1.3);
    bn.putInterior(0, wallY, 0.5, 0, 'wovenRug', 'blueScallopSlate', 1.75);
    addBuildingBackYardFence(bn, 2.8, -2.2, 2.2);
  }

  // =========================================================================
  // 7. CROSSROADS MERCANTILE STORE (6.5, 70.5) — SOUTH ROW LOT 4 (2× SCALE: 12m × 8m)
  // =========================================================================
  {
    const m = makeComposer(6.5, 70.5, -150, { scale: 2.0, footHalfW: 6.2, footHalfD: 4.2 });
    for (const fx of [-2, 0, 2]) {
      for (const fz of [-1, 1]) {
        m.put(fx, 0, fz, 0, 'cottageFoundation', 'randomCobble');
      }
    }
    const wallY = 0.36;
    m.put(-2, wallY, 2, 0, 'pictureBayWindowWall', 'wattlePlaster');
    m.put(0, wallY, 2, 0, 'archedDoorway', 'timberPlank');
    m.put(2, wallY, 2, 0, 'shutteredWindowWall', 'wattlePlaster');
    m.put(-2, wallY, -2, 180, 'crossbeamTimberWall', 'wattlePlaster');
    m.put(0, wallY, -2, 180, 'crossbeamTimberWall', 'wattlePlaster');
    m.put(2, wallY, -2, 180, 'archedWindowWall', 'wattlePlaster');
    m.put(-3, wallY, -1, 270, 'crossbeamTimberWall', 'wattlePlaster');
    m.put(-3, wallY, 1, 270, 'shutteredWindowWall', 'wattlePlaster');
    m.put(3, wallY, -1, 90, 'crossbeamTimberWall', 'wattlePlaster');
    m.put(3, wallY, 1, 90, 'crossbeamTimberWall', 'wattlePlaster');

    // Warm terracotta clay-tile roof with gable end & attic dormer
    const roofY = wallY + 2.15;
    m.put(0, roofY, 0, 0, 'scallopedSlateRoof', 'clayTile', {
      customDimensions: { width: 6.7, length: 4.8, height: 1.85 },
    });
    m.put(1.75, roofY + 0.42, 0.2, 90, 'roofGableWindow', 'clayTile');
    m.put(-1.9, roofY + 0.2, -1.1, 0, 'stoneChimney', 'mossyFieldstone');

    // Front Porch, Outdoor Trade Goods Display & Embossed Merchant Scales Sign
    m.put(0, 0, 3.0, 0, 'timberPorchShelter', 'clayTile');
    m.put(0, 0, 2.7, 0, 'stonePorchSteps', 'randomCobble');
    m.putGrounded(2.05, 3.0, -10, 'mercantileCounter', 'timberPlank', 0, { scale: 1.25 });
    m.putGrounded(-2.05, 3.0, 12, 'greengrocerProduceStall', 'timberPlank', 0, { scale: 1.25 });
    m.put(-2.85, wallY + 1.78, 2.48, 0, 'signMercantile', 'timberPlank', { scale: 1.45 });
    m.put(-1.12, wallY + 1.82, 2.32, 0, 'cottageLantern', 'rustedIron', { scale: 1.45 });
    m.put(1.12, wallY + 1.82, 2.32, 0, 'cottageLantern', 'rustedIron', { scale: 1.45 });
    m.put(2.0, wallY + 0.72, 2.42, 0, 'windowFlowerBox', 'timberPlank', { scale: 1.65 });

    // Stocked General Store Interior
    m.putInterior(0.1, wallY, -1.2, 0, 'mercantileCounter', 'timberPlank', 1.4);
    m.putInterior(-2.2, wallY, -1.15, 20, 'bookshelf', 'timberPlank', 1.3);
    m.putInterior(2.2, wallY, -0.85, -90, 'bookshelf', 'timberPlank', 1.3);
    m.putInterior(0, wallY, 0.45, 0, 'wovenRug', 'thatchedStraw', 1.75);
    addBuildingBackYardFence(m, 2.8, -2.2, 2.2);
  }

  // =========================================================================
  // 8. ELDERBERRY APOTHECARY & HERBALIST (2.5, 40.5) — NORTH ROW LOT 4 (2× SCALE: 8m × 8m)
  // =========================================================================
  {
    const ap = makeComposer(2.5, 40.5, 32, { scale: 2.0, footHalfW: 4.2, footHalfD: 4.2 });
    for (const fx of [-1, 1]) {
      for (const fz of [-1, 1]) {
        ap.put(fx, 0, fz, 0, 'cottageFoundation', 'mossyFieldstone');
      }
    }
    const wallY = 0.36;
    ap.put(-1, wallY, 2, 0, 'hobbitDoor', 'mossyFieldstone');
    ap.put(1, wallY, 2, 0, 'pictureBayWindowWall', 'wattlePlaster');
    ap.put(-1, wallY, -2, 180, 'crossbeamTimberWall', 'wattlePlaster');
    ap.put(1, wallY, -2, 180, 'roundWindowWall', 'wattlePlaster');
    ap.put(-2, wallY, -1, 270, 'crossbeamTimberWall', 'wattlePlaster');
    ap.put(-2, wallY, 1, 270, 'shutteredWindowWall', 'wattlePlaster');
    ap.put(2, wallY, -1, 90, 'crossbeamTimberWall', 'wattlePlaster');
    ap.put(2, wallY, 1, 90, 'roundWindowWall', 'wattlePlaster');

    // Storybook Mossy Thatch Roof + Attached Round Herb Turret Tower with Pointed Spire!
    const roofY = wallY + 2.15;
    ap.put(0, roofY, 0, 90, 'mossyThatchRoof', 'mossyThatch', {
      customDimensions: { width: 4.8, length: 4.8, height: 1.82 },
    });
    ap.put(2.25, 0, 1.55, 25, 'cottageTurret', 'wattlePlaster');
    ap.put(2.25, 3.05, 1.55, 25, 'conicalTurretRoof', 'mossyThatch');
    ap.put(-1.2, roofY + 0.22, -1.0, 0, 'stoneChimney', 'mossyFieldstone');

    // Hanging Dried Herb Bundles out front & eaves + Herb Planters + Embossed Potion Sign
    ap.put(-1.0, 0, 2.7, 0, 'stonePorchSteps', 'mossyFieldstone');
    ap.put(-1.0, 0, 3.0, 0, 'timberPorchShelter', 'mossyThatch');
    ap.put(1.0, wallY + 1.88, 2.52, 0, 'hangingHerbBundles', 'timberPlank', { scale: 1.5 });
    ap.put(-1.0, wallY + 2.02, 3.35, 0, 'hangingHerbBundles', 'timberPlank', { scale: 1.5 });
    ap.put(-2.02, wallY + 1.78, 2.48, 0, 'signApothecary', 'timberPlank', { scale: 1.45 });
    ap.put(-1.95, wallY + 1.78, 2.28, 0, 'cottageLantern', 'rustedIron', { scale: 1.45 });
    ap.put(-2.22, wallY + 0.25, -0.4, 270, 'climbingIvyDrape', 'mossyThatch', { scale: 1.85 });
    ap.putGrounded(1.05, 3.05, 0, 'wildflowerBed', 'mossyThatch', 0, { scale: 1.2 });
    ap.putGrounded(-2.25, 2.7, 15, 'wildflowerBed', 'mossyThatch', 0, { scale: 1.2 });

    // Glowing Apothecary Interior: Potion Racks, Overhead Herb Drying Beam & Work Table
    ap.putInterior(-1.15, wallY, -1.25, 0, 'apothecaryPotionShelf', 'timberPlank', 1.35);
    ap.putInterior(1.15, wallY, -1.15, -24, 'apothecaryPotionShelf', 'timberPlank', 1.35);
    ap.putInterior(0, wallY + 1.55, 0.2, 0, 'hangingHerbBundles', 'timberPlank', 1.45);
    ap.putInterior(0.85, wallY, 0.65, 90, 'cottageTable', 'timberPlank', 1.25);
    ap.putInterior(0, wallY, 0.2, 0, 'wovenRug', 'mossyThatch', 1.65);
    addBuildingBackYardFence(ap, 2.2, -2.2, 1.9);
  }

  // =========================================================================
  // 9. MEADOWSWEET GREENGROCER (-28.0, 46.5) — NORTH ROW LOT 2 (2× SCALE: 12m × 8m)
  // =========================================================================
  {
    const gg = makeComposer(-28.0, 46.5, 6, { scale: 2.0, footHalfW: 6.2, footHalfD: 4.2 });
    for (const fx of [-2, 0, 2]) {
      for (const fz of [-1, 1]) {
        gg.put(fx, 0, fz, 0, 'cottageFoundation', 'mossyFieldstone');
      }
    }
    const wallY = 0.36;
    gg.put(-2, wallY, 2, 0, 'pictureBayWindowWall', 'agedWhitewash');
    gg.put(0, wallY, 2, 0, 'archedDoorway', 'mossyFieldstone');
    gg.put(2, wallY, 2, 0, 'shutteredWindowWall', 'agedWhitewash');
    gg.put(-2, wallY, -2, 180, 'crossbeamTimberWall', 'agedWhitewash');
    gg.put(0, wallY, -2, 180, 'crossbeamTimberWall', 'agedWhitewash');
    gg.put(2, wallY, -2, 180, 'archedWindowWall', 'agedWhitewash');
    gg.put(-3, wallY, -1, 270, 'crossbeamTimberWall', 'agedWhitewash');
    gg.put(-3, wallY, 1, 270, 'shutteredWindowWall', 'agedWhitewash');
    gg.put(3, wallY, -1, 90, 'crossbeamTimberWall', 'agedWhitewash');
    gg.put(3, wallY, 1, 90, 'roundWindowWall', 'agedWhitewash');

    // Weathered Cedar-Shingle Roof with Eyebrow Dormer & Chimney
    const roofY = wallY + 2.15;
    gg.put(0, roofY, 0, 90, 'scallopedSlateRoof', 'cedarShingle', {
      customDimensions: { width: 4.9, length: 6.7, height: 1.78 },
    });
    gg.put(-1.8, roofY + 0.42, 1.38, 0, 'eyebrowDormer', 'cedarShingle');
    gg.put(1.9, roofY + 0.25, -1.0, 0, 'stoneChimney', 'mossyFieldstone');

    // Abundant Outdoor Fruit & Vegetable Displays right out front!
    gg.put(0, 0, 3.0, 0, 'timberPorchShelter', 'cedarShingle');
    gg.put(0, 0, 2.7, 0, 'stonePorchSteps', 'mossyFieldstone');
    gg.putGrounded(-2.0, 3.05, 10, 'greengrocerProduceStall', 'timberPlank', 0, { scale: 1.25 });
    gg.putGrounded(2.0, 3.05, -10, 'greengrocerProduceStall', 'timberPlank', 0, { scale: 1.25 });
    gg.put(2.85, wallY + 1.78, 2.48, 0, 'signGreengrocer', 'timberPlank', { scale: 1.45 });
    gg.put(-1.12, wallY + 1.82, 2.32, 0, 'cottageLantern', 'rustedIron', { scale: 1.45 });
    gg.put(1.12, wallY + 1.82, 2.32, 0, 'cottageLantern', 'rustedIron', { scale: 1.45 });
    gg.put(-2.0, wallY + 0.72, 2.48, 0, 'windowFlowerBox', 'timberPlank', { scale: 1.65 });
    gg.put(2.0, wallY + 0.72, 2.42, 0, 'windowFlowerBox', 'timberPlank', { scale: 1.65 });

    // Stocked Indoor Produce Shop
    gg.putInterior(-1.9, wallY, -1.1, 0, 'greengrocerProduceStall', 'timberPlank', 1.3);
    gg.putInterior(1.9, wallY, -1.1, 0, 'greengrocerProduceStall', 'timberPlank', 1.3);
    gg.putInterior(0, wallY, -1.2, 0, 'mercantileCounter', 'timberPlank', 1.35);
    gg.putInterior(0, wallY, 0.5, 0, 'wovenRug', 'thatchedStraw', 1.75);
    addBuildingBackYardFence(gg, 2.8, -2.2, 2.2);
    gg.putGrounded(0, -3.2, 0, 'wildflowerBed', 'mossyThatch', 0, { scale: 1.25 });
  }

  // =========================================================================
  // 10. CLEAVER & HEARTH BUTCHER (40.5, 70.5) — SOUTH ROW LOT 6 (2× SCALE: 8m × 8m)
  // =========================================================================
  {
    const bu = makeComposer(40.5, 70.5, -168, { scale: 2.0, footHalfW: 4.2, footHalfD: 4.2 });
    for (const fx of [-1, 1]) {
      for (const fz of [-1, 1]) {
        bu.put(fx, 0, fz, 0, 'cottageFoundation', 'randomCobble');
      }
    }
    const wallY = 0.36;
    bu.put(-1, wallY, 2, 0, 'archedDoorway', 'masonryBrick');
    bu.put(1, wallY, 2, 0, 'shutteredWindowWall', 'wattlePlaster');
    bu.put(-1, wallY, -2, 180, 'crossbeamTimberWall', 'masonryBrick');
    bu.put(1, wallY, -2, 180, 'crossbeamTimberWall', 'wattlePlaster');
    bu.put(-2, wallY, -1, 270, 'crossbeamTimberWall', 'masonryBrick');
    bu.put(-2, wallY, 1, 270, 'archedWindowWall', 'wattlePlaster');
    bu.put(2, wallY, -1, 90, 'crossbeamTimberWall', 'wattlePlaster');
    bu.put(2, wallY, 1, 90, 'shutteredWindowWall', 'wattlePlaster');

    const roofY = wallY + 2.15;
    bu.put(0, roofY, 0, 0, 'scallopedSlateRoof', 'woodShingle', {
      customDimensions: { width: 4.8, length: 4.8, height: 1.88 },
    });
    bu.put(-1.1, roofY + 0.25, -1.0, 0, 'stoneChimney', 'masonryBrick');

    // Front Porch, Outdoor Cured Meats Block, Lantern & Embossed Cleaver Sign
    bu.put(-1.0, 0, 2.95, 0, 'timberPorchShelter', 'woodShingle');
    bu.put(-1.0, 0, 2.7, 0, 'stonePorchSteps', 'randomCobble');
    bu.putGrounded(1.25, 2.95, -8, 'butcherCounterBlock', 'timberPlank', 0, { scale: 1.25 });
    bu.put(2.02, wallY + 1.78, 2.48, 0, 'signButcher', 'timberPlank', { scale: 1.45 });
    bu.put(0.15, wallY + 1.82, 2.32, 0, 'cottageLantern', 'rustedIron', { scale: 1.45 });
    bu.put(1.0, wallY + 0.72, 2.42, 0, 'windowFlowerBox', 'timberPlank', { scale: 1.65 });

    // Stocked Butcher Interior
    bu.putInterior(0.95, wallY, -1.1, -15, 'butcherCounterBlock', 'timberPlank', 1.35);
    bu.putInterior(-1.15, wallY, -1.2, 0, 'stoneHearth', 'masonryBrick', 1.55);
    bu.putInterior(0.85, wallY, 0.55, 90, 'cottageTable', 'timberPlank', 1.25);
    addBuildingBackYardFence(bu, 2.2, -2.2, 2.2);
  }

  // =========================================================================
  // 11. RIVERSIDE WATERMILL (-7.5, 28.5, rot -49°) & TALL GRAIN SILO (-14.2, 24.5)
  //     Mill house stands 100% dry on sculpted riverbank pad (+0.15m = +1.80m above water),
  //     while its turning waterwheel dips directly into the flowing IslandRiver channel!
  // =========================================================================
  {
    const wm = makeComposer(-7.5, 28.5, -49, { scale: 2.0, footHalfW: 4.3, footHalfD: 4.3 });
    for (const fx of [-1, 1]) {
      for (const fz of [-1, 1]) {
        wm.put(fx, 0, fz, 0, 'cottageFoundation', 'mossyFieldstone');
      }
    }
    const wallY = 0.36;
    wm.put(-1, wallY, 2, 0, 'archedDoorway', 'mossyFieldstone');
    wm.put(1, wallY, 2, 0, 'roundWindowWall', 'wattlePlaster');
    wm.put(-1, wallY, -2, 180, 'crossbeamTimberWall', 'mossyFieldstone');
    wm.put(1, wallY, -2, 180, 'crossbeamTimberWall', 'mossyFieldstone');
    wm.put(-2, wallY, -1, 270, 'crossbeamTimberWall', 'wattlePlaster');
    wm.put(-2, wallY, 1, 270, 'shutteredWindowWall', 'wattlePlaster');
    wm.put(2, wallY, -1, 90, 'crossbeamTimberWall', 'mossyFieldstone');
    wm.put(2, wallY, 1, 90, 'archedWindowWall', 'wattlePlaster');

    const roofY = wallY + 2.15;
    wm.put(0, roofY, 0, 0, 'scallopedSlateRoof', 'cedarShingle', {
      customDimensions: { width: 4.85, length: 4.8, height: 1.9 },
    });
    wm.put(-1.1, roofY + 0.25, 0.6, 0, 'stoneChimney', 'mossyFieldstone');
    wm.put(-1.0, 0, 2.7, 0, 'stonePorchSteps', 'mossyFieldstone');
    wm.put(-1.85, wallY + 1.82, 2.32, 0, 'cottageLantern', 'rustedIron', { scale: 1.45 });
    wm.putInterior(0.55, wallY, -0.95, 0, 'mercantileCounter', 'timberPlank', 1.35);
    wm.putInterior(-0.95, wallY, 0.45, 0, 'cottageTable', 'timberPlank', 1.25);

    // Turning Waterwheel mounted on the river-facing back wall (local -Z points NE directly into IslandRiver!):
    // Axle enters the stone wall; bottom paddles dip cleanly below waterLevel (-1.65m) and well above the riverbed!
    const [wheelX, wheelZ] = wm.toWorld(0.0, -5.85);
    addWorld(
      'watermillWheel',
      'timberPlank',
      wheelX,
      IslandTerrain.waterLevel - 0.55,
      wheelZ,
      -49 + 90,
      { scale: 1.65 }
    );
  }
  // Tall Cylindrical Stone & Plaster Grain Silo beside the Watermill on dry ground
  addGrounded('grainSilo', 'wattlePlaster', -14.2, 24.5, 162, 0, { scale: 1.35 });

  // =========================================================================
  // 12. LUMBER MILL & CHOPPING YARD (-44.0, 46.5) — NORTH ROW LOT 1 (2× OPEN SAWMILL SHED)
  // =========================================================================
  {
    const lm = makeComposer(-44.0, 46.5, 2, { scale: 2.0, footHalfW: 4.6, footHalfD: 3.6 });
    // Open Timber Sawmill Shed (4 heavy posts + wide pitched cedar shingle roof)
    lm.put(-2.0, 0, -1.6, 0, 'timberBeamPost', 'roundLogs');
    lm.put(2.0, 0, -1.6, 0, 'timberBeamPost', 'roundLogs');
    lm.put(-2.0, 0, 1.6, 0, 'timberBeamPost', 'roundLogs');
    lm.put(2.0, 0, 1.6, 0, 'timberBeamPost', 'roundLogs');
    lm.put(0, 2.2, 0, 90, 'scallopedSlateRoof', 'cedarShingle', {
      customDimensions: { width: 4.2, length: 5.0, height: 1.45 },
    });
    // Stacked Sawn Planks, Timber Sawhorses & Felled Log Piles
    lm.putGrounded(0, 0.0, 0, 'lumberSawmillYard', 'roundLogs', 0, { scale: 1.45 });
    lm.putGrounded(-1.6, -2.6, 18, 'lumberSawmillYard', 'timberPlank', 0, { scale: 1.25 });
    lm.putGrounded(2.5, 1.8, -18, 'streetLampPost', 'rustedIron', 0, { scale: 1.15 });
    // Rustic Split-Rail Timber Yard Border
    lm.putGrounded(-2.4, -3.8, 0, 'rusticTimberFence', 'roundLogs', 0, { scale: 1.35 });
    lm.putGrounded(0.0, -3.8, 0, 'rusticTimberFence', 'roundLogs', 0, { scale: 1.35 });
    lm.putGrounded(2.4, -3.8, 0, 'rusticTimberFence', 'roundLogs', 0, { scale: 1.35 });
    lm.putGrounded(-3.0, -2.0, 90, 'rusticTimberFence', 'roundLogs', 0, { scale: 1.35 });
  }

  // =========================================================================
  // 13. RIVERSIDE BOATHOUSE (-20.5, 16.5) & WEATHERED RIVER DOCK (-14.2, 10.4)
  // =========================================================================
  {
    const bh = makeComposer(-20.5, 16.5, 148, { scale: 2.0, footHalfW: 4.2, footHalfD: 4.2 });
    for (const fx of [-1, 1]) {
      for (const fz of [-1, 1]) {
        bh.put(fx, 0, fz, 0, 'cottageFoundation', 'weatheredSlats');
      }
    }
    const wallY = 0.36;
    // Open river-facing slip (+Z points toward IslandRiver!) with side walls & solid back wall
    bh.put(-2, wallY, -1, 270, 'crossbeamTimberWall', 'weatheredSlats');
    bh.put(-2, wallY, 1, 270, 'archedWindowWall', 'weatheredSlats');
    bh.put(2, wallY, -1, 90, 'crossbeamTimberWall', 'weatheredSlats');
    bh.put(2, wallY, 1, 90, 'shutteredWindowWall', 'weatheredSlats');
    bh.put(-1, wallY, -2, 180, 'crossbeamTimberWall', 'weatheredSlats');
    bh.put(1, wallY, -2, 180, 'archedDoorway', 'weatheredSlats');
    bh.put(-1.95, wallY, 1.95, 0, 'timberBeamPost', 'timberPlank');
    bh.put(1.95, wallY, 1.95, 0, 'timberBeamPost', 'timberPlank');

    const roofY = wallY + 2.15;
    bh.put(0, roofY, 0, 0, 'scallopedSlateRoof', 'woodShingle', {
      customDimensions: { width: 4.9, length: 5.1, height: 1.72 },
    });
    bh.put(-1.85, wallY + 1.85, 2.08, 0, 'cottageLantern', 'rustedIron', { scale: 1.45 });
    bh.put(1.85, wallY + 1.85, 2.08, 0, 'cottageLantern', 'rustedIron', { scale: 1.45 });
    // Stored wooden rowboat sheltered inside the spacious Boathouse!
    bh.putInterior(0, wallY + 0.04, 0.25, 0, 'woodenRowboat', 'timberPlank', 1.2);
  }

  // Weathered River Dock jutting into IslandRiver with 2 moored rowboats
  const dockY = IslandTerrain.waterLevel + 0.85;
  addWorld('riverDock', 'weatheredSlats', -14.2, dockY, 10.4, 148);
  addWorld('woodenRowboat', 'timberPlank', -11.6, IslandTerrain.waterLevel - 0.04, 9.2, 58);
  addWorld('woodenRowboat', 'weatheredSlats', -16.4, IslandTerrain.waterLevel - 0.04, 7.8, 134);

  // =========================================================================
  // 14. COVERED WOODEN BRIDGE SPANNING ISLAND RIVER (16, 39)
  // =========================================================================
  const bridgeDeckBaseY = Math.max(
    ground(10.8, 44.6),
    ground(21.2, 33.0),
    IslandTerrain.waterLevel + 2.25
  );
  addWorld('coveredWoodBridge', 'cedarShingle', 16.0, bridgeDeckBaseY - 0.26, 38.85, -42);

  // =========================================================================
  // 15. NORTH BANK ORCHARD & PICK-YOUR-OWN GARDENS (30, 22)
  // =========================================================================
  {
    const oc = makeComposer(30.0, 22.0, -40);
    const rx = 7.2;
    const rz = 6.2;
    oc.putGrounded(-5.6, rz, 0, 'rusticTimberFence', 'timberPlank');
    oc.putGrounded(-3.2, rz, 0, 'rusticTimberFence', 'timberPlank');
    oc.putGrounded(-0.6, rz, 0, 'rusticTimberGate', 'timberPlank');
    oc.putGrounded(2.2, rz, 0, 'rusticTimberFence', 'timberPlank');
    oc.putGrounded(4.8, rz, 0, 'rusticTimberFence', 'timberPlank');
    for (const fx of [-5.4, -2.8, -0.2, 2.4, 5.0]) {
      oc.putGrounded(fx, -rz, 0, 'rusticTimberFence', 'timberPlank');
    }
    for (const fz of [-4.4, -1.8, 0.8, 3.6]) {
      oc.putGrounded(-rx, fz, 90, 'rusticTimberFence', 'timberPlank');
      oc.putGrounded(rx, fz, 90, 'rusticTimberFence', 'timberPlank');
    }
    oc.putGrounded(-2.8, rz - 1.5, 18, 'greengrocerProduceStall', 'timberPlank');
    oc.putGrounded(2.4, rz - 1.5, -18, 'gardenBench', 'timberPlank');
    oc.putGrounded(-2.2, rz + 1.0, 0, 'streetLampPost', 'rustedIron');
    oc.putGrounded(1.2, rz + 1.0, 0, 'streetLampPost', 'rustedIron');
    oc.putGrounded(-4.2, 0.4, 12, 'wildflowerBed', 'mossyThatch');
    oc.putGrounded(4.2, -0.5, -16, 'wildflowerBed', 'mossyThatch');
  }

  // =========================================================================
  // 16. NORTH BANK LIVESTOCK PASTURE YARDS (34, -2) — CHICKENS, PIGS & COWS
  // =========================================================================
  {
    const py = makeComposer(34.0, -2.0, 0);
    const px = 8.4;
    const pz = 7.2;
    py.putGrounded(-6.8, pz, 0, 'rusticTimberFence', 'timberPlank');
    py.putGrounded(-4.4, pz, 0, 'rusticTimberFence', 'timberPlank');
    py.putGrounded(-1.6, pz, 0, 'rusticTimberGate', 'timberPlank');
    py.putGrounded(1.2, pz, 0, 'rusticTimberFence', 'timberPlank');
    py.putGrounded(3.8, pz, 0, 'rusticTimberFence', 'timberPlank');
    py.putGrounded(6.4, pz, 0, 'rusticTimberFence', 'timberPlank');
    for (const fx of [-6.8, -4.2, -1.6, 1.0, 3.6, 6.2]) {
      py.putGrounded(fx, -pz, 0, 'rusticTimberFence', 'timberPlank');
    }
    py.putGrounded(-px, -5.2, 90, 'rusticTimberFence', 'timberPlank');
    py.putGrounded(-px, -2.6, 90, 'rusticTimberFence', 'timberPlank');
    py.putGrounded(-px, 0.2, 90, 'rusticTimberGate', 'timberPlank');
    py.putGrounded(-px, 3.0, 90, 'rusticTimberFence', 'timberPlank');
    py.putGrounded(-px, 5.4, 90, 'rusticTimberFence', 'timberPlank');
    for (const fz of [-5.2, -2.6, 0.0, 2.6, 5.2]) {
      py.putGrounded(px, fz, 90, 'rusticTimberFence', 'timberPlank');
    }
    py.putGrounded(0.6, -4.6, 90, 'rusticTimberFence', 'weatheredSlats');
    py.putGrounded(0.6, -2.0, 90, 'rusticTimberFence', 'weatheredSlats');
    py.putGrounded(-4.2, -4.2, 24, 'horseHitchingArea', 'timberPlank');
    py.putGrounded(5.2, 4.2, -145, 'stoneWell', 'mossyFieldstone');
    py.putGrounded(-3.4, pz + 1.0, 0, 'streetLampPost', 'rustedIron');
    py.putGrounded(0.4, pz + 1.0, 0, 'streetLampPost', 'rustedIron');
  }

  // =========================================================================
  // 17. SPOOKY WITCH'S HOLLOW COTTAGE (-378, 232) IN MIREHOLLOW SWAMP (2× SCALE)
  // =========================================================================
  {
    const wc = makeComposer(-378.0, 232.0, 42, { scale: 2.0, footHalfW: 6.2, footHalfD: 4.2 });
    for (const fx of [-2, 0, 2]) {
      for (const fz of [-1, 1]) {
        wc.put(fx, 0, fz, 0, 'cottageFoundation', 'crackedSlate');
      }
    }
    const wallY = 0.36;
    wc.put(-2, wallY, 2, 0, 'shutteredWindowWall', 'weatheredSlats');
    wc.put(0, wallY, 2, 0, 'hobbitDoor', 'crackedSlate');
    wc.put(2, wallY, 2, 0, 'roundWindowWall', 'weatheredSlats');
    wc.put(-2, wallY, -2, 180, 'crossbeamTimberWall', 'crackedSlate');
    wc.put(0, wallY, -2, 180, 'crossbeamTimberWall', 'weatheredSlats');
    wc.put(2, wallY, -2, 180, 'archedWindowWall', 'weatheredSlats');
    wc.put(-3, wallY, -1, 270, 'crossbeamTimberWall', 'crackedSlate');
    wc.put(-3, wallY, 1, 270, 'roundWindowWall', 'weatheredSlats');
    wc.put(3, wallY, -1, 90, 'crossbeamTimberWall', 'crackedSlate');
    wc.put(3, wallY, 1, 90, 'shutteredWindowWall', 'weatheredSlats');

    const roofY = wallY + 2.15;
    wc.put(0, roofY, 0, 0, 'scallopedSlateRoof', 'crackedSlate', {
      customDimensions: { width: 6.9, length: 4.9, height: 2.35 },
    });
    wc.put(2.65, 0, 1.5, 22, 'cottageTurret', 'weatheredSlats');
    wc.put(2.65, 3.05, 1.5, 22, 'conicalTurretRoof', 'crackedSlate');
    wc.put(-2.0, roofY + 0.35, -1.0, 0, 'stoneChimney', 'crackedSlate');

    wc.put(0, 0, 2.75, 0, 'stonePorchSteps', 'crackedSlate');
    wc.put(0, 0, 3.05, 0, 'timberPorchShelter', 'crackedSlate');
    wc.put(-1.15, wallY + 1.82, 2.32, 0, 'cottageLantern', 'rustedIron', { scale: 1.45 });
    wc.put(1.15, wallY + 1.82, 2.32, 0, 'cottageLantern', 'rustedIron', { scale: 1.45 });
    wc.put(1.85, wallY + 1.9, 2.52, 0, 'hangingHerbBundles', 'weatheredSlats', { scale: 1.5 });
    wc.put(-1.85, wallY + 1.9, 2.52, 0, 'hangingHerbBundles', 'weatheredSlats', { scale: 1.5 });
    wc.put(-3.22, wallY + 0.25, 0, 270, 'climbingIvyDrape', 'mossyThatch', { scale: 1.85 });
    wc.putGrounded(-2.5, 3.4, 18, 'streetLampPost', 'rustedIron', 0, { scale: 1.15 });
    wc.putGrounded(2.6, 3.5, -25, 'streetLampPost', 'rustedIron', 0, { scale: 1.15 });

    wc.putInterior(-2.0, wallY, -1.2, 0, 'stoneHearth', 'crackedSlate', 1.6);
    wc.putInterior(1.75, wallY, -1.15, -18, 'apothecaryPotionShelf', 'weatheredSlats', 1.35);
    wc.putInterior(0.15, wallY, -1.2, 0, 'apothecaryPotionShelf', 'weatheredSlats', 1.35);
    wc.putInterior(0, wallY + 1.55, 0.2, 0, 'hangingHerbBundles', 'weatheredSlats', 1.45);
    wc.putInterior(-0.95, wallY, 0.55, 25, 'cottageTable', 'weatheredSlats', 1.25);
    wc.putInterior(0, wallY, 0.2, 0, 'wovenRug', 'mossyThatch', 1.75);
    addBuildingBackYardFence(wc, 2.8, -2.2, 2.2);
  }

  // =========================================================================
  // 18. WILDFLOWER DOWNS — MEADOWBROOK THATCH COTTAGE (-72, 265) (2× SCALE)
  // =========================================================================
  {
    const mc = makeComposer(-72.0, 265.0, -18, { scale: 2.0, footHalfW: 6.2, footHalfD: 4.2 });
    for (const fx of [-2, 0, 2]) {
      for (const fz of [-1, 1]) {
        mc.put(fx, 0, fz, 0, 'cottageFoundation', 'mossyFieldstone');
      }
    }
    const wallY = 0.36;
    mc.put(-2, wallY, 2, 0, 'pictureBayWindowWall', 'agedWhitewash');
    mc.put(0, wallY, 2, 0, 'hobbitDoor', 'mossyFieldstone');
    mc.put(2, wallY, 2, 0, 'shutteredWindowWall', 'agedWhitewash');
    mc.put(-2, wallY, -2, 180, 'crossbeamTimberWall', 'agedWhitewash');
    mc.put(0, wallY, -2, 180, 'archedWindowWall', 'agedWhitewash');
    mc.put(2, wallY, -2, 180, 'crossbeamTimberWall', 'agedWhitewash');
    mc.put(-3, wallY, -1, 270, 'crossbeamTimberWall', 'agedWhitewash');
    mc.put(-3, wallY, 1, 270, 'roundWindowWall', 'agedWhitewash');
    mc.put(3, wallY, -1, 90, 'crossbeamTimberWall', 'agedWhitewash');
    mc.put(3, wallY, 1, 90, 'shutteredWindowWall', 'agedWhitewash');

    const roofY = wallY + 2.15;
    mc.put(0, roofY, 0, 0, 'mossyThatchRoof', 'mossyThatch', {
      customDimensions: { width: 6.8, length: 4.9, height: 2.0 },
    });
    mc.put(-1.7, roofY + 0.42, 0.2, 270, 'roofGableWindow', 'mossyThatch');
    mc.put(1.85, roofY + 0.25, -1.0, 0, 'stoneChimney', 'mossyFieldstone');

    mc.put(0, 0, 2.7, 0, 'stonePorchSteps', 'mossyFieldstone');
    mc.put(0, 0, 3.0, 0, 'timberPorchShelter', 'mossyThatch');
    mc.put(-1.12, wallY + 1.82, 2.32, 0, 'cottageLantern', 'rustedIron', { scale: 1.45 });
    mc.put(1.12, wallY + 1.82, 2.32, 0, 'cottageLantern', 'rustedIron', { scale: 1.45 });
    mc.put(-2.0, wallY + 0.72, 2.48, 0, 'windowFlowerBox', 'timberPlank', { scale: 1.65 });
    mc.put(2.0, wallY + 0.72, 2.42, 0, 'windowFlowerBox', 'timberPlank', { scale: 1.65 });
    mc.putGrounded(-2.0, 3.25, 0, 'wildflowerBed', 'mossyThatch', 0, { scale: 1.25 });
    mc.putGrounded(2.0, 3.25, 0, 'wildflowerBed', 'mossyThatch', 0, { scale: 1.25 });
    mc.putGrounded(2.4, 3.65, -15, 'gardenBench', 'timberPlank', 0, { scale: 1.15 });
    mc.putInterior(-1.9, wallY, -1.2, 0, 'stoneHearth', 'mossyFieldstone', 1.6);
    mc.putInterior(1.7, wallY, -1.15, -15, 'bookshelf', 'timberPlank', 1.3);
    mc.putInterior(0, wallY, 0.4, 0, 'wovenRug', 'thatchedStraw', 1.75);
    addBuildingBackYardFence(mc, 2.8, -2.2, 2.2);
  }

  // =========================================================================
  // 19. SOUTHERN SEA-BLUFF COTTAGE (74, 345) (2× SCALE)
  // =========================================================================
  {
    const bc = makeComposer(74.0, 345.0, -158, { scale: 2.0, footHalfW: 4.2, footHalfD: 4.2 });
    for (const fx of [-1, 1]) {
      for (const fz of [-1, 1]) {
        bc.put(fx, 0, fz, 0, 'cottageFoundation', 'mossyFieldstone');
      }
    }
    const wallY = 0.36;
    bc.put(-1, wallY, 2, 0, 'archedDoorway', 'mossyFieldstone');
    bc.put(1, wallY, 2, 0, 'pictureBayWindowWall', 'wattlePlaster');
    bc.put(-1, wallY, -2, 180, 'crossbeamTimberWall', 'wattlePlaster');
    bc.put(1, wallY, -2, 180, 'archedWindowWall', 'wattlePlaster');
    bc.put(-2, wallY, -1, 270, 'crossbeamTimberWall', 'wattlePlaster');
    bc.put(-2, wallY, 1, 270, 'roundWindowWall', 'wattlePlaster');
    bc.put(2, wallY, -1, 90, 'crossbeamTimberWall', 'wattlePlaster');
    bc.put(2, wallY, 1, 90, 'shutteredWindowWall', 'wattlePlaster');

    const roofY = wallY + 2.15;
    bc.put(0, roofY, 0, 90, 'scallopedSlateRoof', 'blueScallopSlate', {
      customDimensions: { width: 4.85, length: 4.85, height: 1.85 },
    });
    bc.put(-1.1, roofY + 0.25, -1.0, 0, 'stoneChimney', 'mossyFieldstone');
    bc.put(-1.0, 0, 2.7, 0, 'stonePorchSteps', 'mossyFieldstone');
    bc.put(-1.0, 0, 3.0, 0, 'timberPorchShelter', 'blueScallopSlate');
    bc.put(-1.9, wallY + 1.82, 2.3, 0, 'cottageLantern', 'rustedIron', { scale: 1.45 });
    bc.put(1.0, wallY + 0.72, 2.46, 0, 'windowFlowerBox', 'timberPlank', { scale: 1.65 });
    bc.putGrounded(1.7, 3.2, -10, 'gardenBench', 'timberPlank', 0, { scale: 1.15 });
    bc.putInterior(0.85, wallY, -1.15, 0, 'stoneHearth', 'mossyFieldstone', 1.55);
    bc.putInterior(-0.9, wallY, -0.95, 12, 'bookshelf', 'timberPlank', 1.3);
    bc.putInterior(0, wallY, 0.35, 0, 'wovenRug', 'blueScallopSlate', 1.65);
    addBuildingBackYardFence(bc, 2.2, -2.2, 2.0);
  }

  // =========================================================================
  // 20. AZURE PINE LAKESIDE CABIN COTTAGE (146, -152) + SHORE ROWBOAT (2× SCALE)
  // =========================================================================
  {
    const lc = makeComposer(146.0, -152.0, 122, { scale: 2.0, footHalfW: 6.2, footHalfD: 4.2 });
    for (const fx of [-2, 0, 2]) {
      for (const fz of [-1, 1]) {
        lc.put(fx, 0, fz, 0, 'cottageFoundation', 'roundLogs');
      }
    }
    const wallY = 0.36;
    lc.put(-2, wallY, 2, 0, 'shutteredWindowWall', 'roundLogs');
    lc.put(0, wallY, 2, 0, 'archedDoorway', 'roundLogs');
    lc.put(2, wallY, 2, 0, 'pictureBayWindowWall', 'roundLogs');
    lc.put(-2, wallY, -2, 180, 'crossbeamTimberWall', 'roundLogs');
    lc.put(0, wallY, -2, 180, 'archedWindowWall', 'roundLogs');
    lc.put(2, wallY, -2, 180, 'crossbeamTimberWall', 'roundLogs');
    lc.put(-3, wallY, -1, 270, 'crossbeamTimberWall', 'roundLogs');
    lc.put(-3, wallY, 1, 270, 'roundWindowWall', 'roundLogs');
    lc.put(3, wallY, -1, 90, 'crossbeamTimberWall', 'roundLogs');
    lc.put(3, wallY, 1, 90, 'shutteredWindowWall', 'roundLogs');

    const roofY = wallY + 2.15;
    lc.put(0, roofY, 0, 0, 'scallopedSlateRoof', 'cedarShingle', {
      customDimensions: { width: 6.8, length: 4.9, height: 1.92 },
    });
    lc.put(1.85, roofY + 0.42, 0.2, 90, 'roofGableWindow', 'cedarShingle');
    lc.put(-1.9, roofY + 0.25, -1.0, 0, 'stoneChimney', 'mossyFieldstone');
    lc.put(0, 0, 2.7, 0, 'stonePorchSteps', 'mossyFieldstone');
    lc.put(0, 0, 3.0, 0, 'timberPorchShelter', 'cedarShingle');
    lc.put(-1.12, wallY + 1.82, 2.32, 0, 'cottageLantern', 'rustedIron', { scale: 1.45 });
    lc.put(1.12, wallY + 1.82, 2.32, 0, 'cottageLantern', 'rustedIron', { scale: 1.45 });
    lc.putGrounded(2.4, 3.4, 0, 'gardenBench', 'roundLogs', 0, { scale: 1.15 });
    lc.putGrounded(-2.5, 3.5, 15, 'streetLampPost', 'rustedIron', 0, { scale: 1.15 });
    lc.putInterior(-1.9, wallY, -1.2, 0, 'stoneHearth', 'mossyFieldstone', 1.6);
    lc.putInterior(1.3, wallY, 0.45, 0, 'cottageTable', 'timberPlank', 1.25);
    addBuildingBackYardFence(lc, 2.8, -2.2, 2.2);
  }
  addWorld('woodenRowboat', 'cedarShingle', 166.0, IslandTerrain.waterLevel + 0.2, -162.0, 48);

  // =========================================================================
  // 21. WHISPERING LILYPOND GLADE COTTAGE (192, 198) (2× SCALE)
  // =========================================================================
  {
    const pc = makeComposer(192.0, 198.0, 68, { scale: 2.0, footHalfW: 4.2, footHalfD: 4.2 });
    for (const fx of [-1, 1]) {
      for (const fz of [-1, 1]) {
        pc.put(fx, 0, fz, 0, 'cottageFoundation', 'mossyFieldstone');
      }
    }
    const wallY = 0.36;
    pc.put(-1, wallY, 2, 0, 'hobbitDoor', 'mossyFieldstone');
    pc.put(1, wallY, 2, 0, 'pictureBayWindowWall', 'wattlePlaster');
    pc.put(-1, wallY, -2, 180, 'crossbeamTimberWall', 'wattlePlaster');
    pc.put(1, wallY, -2, 180, 'roundWindowWall', 'wattlePlaster');
    pc.put(-2, wallY, -1, 270, 'crossbeamTimberWall', 'wattlePlaster');
    pc.put(-2, wallY, 1, 270, 'shutteredWindowWall', 'wattlePlaster');
    pc.put(2, wallY, -1, 90, 'crossbeamTimberWall', 'wattlePlaster');
    pc.put(2, wallY, 1, 90, 'archedWindowWall', 'wattlePlaster');

    const roofY = wallY + 2.15;
    pc.put(0, roofY, 0, 90, 'mossyThatchRoof', 'thatchedStraw', {
      customDimensions: { width: 4.85, length: 4.85, height: 1.86 },
    });
    pc.put(1.1, roofY + 0.25, -1.0, 0, 'stoneChimney', 'mossyFieldstone');
    pc.put(-1.0, 0, 2.7, 0, 'stonePorchSteps', 'mossyFieldstone');
    pc.put(-1.0, 0, 3.0, 0, 'timberPorchShelter', 'thatchedStraw');
    pc.put(-1.9, wallY + 1.82, 2.3, 0, 'cottageLantern', 'rustedIron', { scale: 1.45 });
    pc.put(1.0, wallY + 0.72, 2.46, 0, 'windowFlowerBox', 'timberPlank', { scale: 1.65 });
    pc.putGrounded(1.7, 3.25, -12, 'gardenBench', 'timberPlank', 0, { scale: 1.15 });
    pc.putGrounded(-2.0, 3.25, 8, 'wildflowerBed', 'mossyThatch', 0, { scale: 1.2 });
    pc.putInterior(0.85, wallY, -1.15, 0, 'stoneHearth', 'mossyFieldstone', 1.55);
    pc.putInterior(0, wallY, 0.3, 0, 'wovenRug', 'thatchedStraw', 1.65);
    addBuildingBackYardFence(pc, 2.2, -2.2, 2.0);
  }

  // =========================================================================
  // 22. REGIONAL LANDMARK DETAILS — BAYOU LANDING, SUMMIT OVERLOOK & LILYPOND DOCK
  // =========================================================================
  const swampWaterY = IslandTerrain.waterLevel + 0.14;
  addWorld('riverDock', 'weatheredSlats', -386.0, swampWaterY + 0.76, 258.2, 192);
  addWorld('woodenRowboat', 'weatheredSlats', -382.2, swampWaterY - 0.04, 261.8, 128);
  addGrounded('streetLampPost', 'rustedIron', -386.6, 254.0, 12);
  addGrounded('gardenBench', 'weatheredSlats', -382.2, 236.4, 28);

  addGrounded('stoneWell', 'hewnStone', -45.5, -346.8, 0);
  addGrounded('gardenBench', 'timberPlank', -48.6, -341.8, 28);
  addGrounded('gardenBench', 'timberPlank', -41.6, -342.4, -26);
  addGrounded('streetLampPost', 'rustedIron', -49.2, -344.2, 24);
  addGrounded('streetLampPost', 'rustedIron', -40.8, -344.2, -24);

  const lilypondWaterY = IslandTerrain.waterLevel + 2.35;
  addWorld('riverDock', 'weatheredSlats', 208.5, lilypondWaterY + 0.72, 204.5, 112);
  addWorld('woodenRowboat', 'cedarShingle', 212.5, lilypondWaterY - 0.04, 206.2, 42);
  addGrounded('streetLampPost', 'rustedIron', 206.0, 203.2, 112);

  // Hanklin Town Lane Wildflower Planters framing corners cleanly off main footpaths
  addGrounded('wildflowerBed', 'mossyThatch', -35.8, 55.8, 6);
  addGrounded('wildflowerBed', 'mossyThatch', 12.6, 56.2, -32);

  return pieces;
}

/**
 * Generates living village NPCs, tethered tavern horses, lumberjack & chopping stumps,
 * orchard merchant & interactive garden beds, and pasture livestock (chickens, pigs, cows).
 */
export function createFloatingIslandVillageEntities(worldRadius = IslandTerrain.radius): LevelEntity[] {
  const place = (
    kind: EntityKind,
    label: string,
    wx: number,
    wz: number,
    extra?: Partial<LevelEntity>
  ): LevelEntity => {
    const r = Math.max(24, worldRadius);
    return createEntity(kind, label, 0.5 + (wx / r) * 0.5, 0.5 + (wz / r) * 0.5, extra);
  };

  return [
    // Tethered Saddle Horses right at the Tavern Wooden Hitching Area (-42.5, 75.0)
    place('prop', 'Tavern Hitching Horses', -42.5, 75.0, {
      notes: 'RPG Prop: tetheredHorses',
      scale: 1.0,
      rotation: 178,
    }),

    // Lumberjack with Axe + 3 interactive Chopping Stumps in front of the 2× Lumber Mill (-44.0, 46.5)
    place('npc', 'Garrick the Lumberjack', -40.2, 54.4, {
      dialogue:
        'Fresh oak timber cut daily! Grab your Wood Axe and test your swing on my chopping stumps over here—plenty of logs to split!',
      styleTint: '#9A3412',
      pickupable: true,
      pickupItemId: 'wood_axe',
      pickupQty: 1,
      strollSkillEnabled: false,
      autoHeadFocus: true,
      notes: 'Riverhaven Lumberjack NPC',
      cards: [
        makeCard(
          'playerTalks',
          ['say', 'playAnimation'],
          'Take a swing at the chopping stumps with a Wood Axe whenever you need firewood!'
        ),
      ],
    }),
    place('prop', 'Sawmill Chopping Stump', -42.6, 55.0, {
      propPreset: 'choppingLog',
      scale: 1.05,
      rotation: 18,
      notes: 'Riverhaven Chopping Log',
    }),
    place('prop', 'Split-Oak Chopping Stump', -45.2, 55.2, {
      propPreset: 'choppingLog',
      scale: 1.0,
      rotation: -42,
      notes: 'Riverhaven Chopping Log',
    }),
    place('prop', 'Timber Yard Chopping Stump', -47.4, 53.8, {
      propPreset: 'choppingLog',
      scale: 0.96,
      rotation: 74,
      notes: 'Riverhaven Chopping Log',
    }),

    // Orchard & Gardens Merchant NPC (pay 2 Coins to pick orchard fruit!) + Interactive Garden Beds
    place('npc', 'Bran the Orchard Keeper', 25.2, 26.8, {
      dialogue:
        'Welcome to Hanklin Village Orchard & Gardens! Pay 2 Coins for a harvest pass and pick all the crisp apples and garden greens you can carry!',
      styleTint: '#15803D',
      strollSkillEnabled: false,
      autoHeadFocus: true,
      notes: 'orchardMerchant',
      cards: [
        makeCard(
          'playerTalks',
          ['say', 'playAnimation'],
          '2 Coins buys you full run of the orchard—climb and shake the apple trees or tend the garden patches!'
        ),
      ],
    }),
    place('prop', 'Orchard Herb & Berry Garden Bed', 28.4, 21.6, {
      propPreset: 'gardenPatch',
      scale: 1.15,
      rotation: 14,
      notes: 'Hanklin Orchard Garden',
    }),
    place('prop', 'Sunlit Vegetable Garden Bed', 32.0, 22.8, {
      propPreset: 'gardenPatch',
      scale: 1.15,
      rotation: -12,
      notes: 'Hanklin Orchard Garden',
    }),
    place('prop', 'Heirloom Flower & Melon Patch', 30.2, 19.6, {
      propPreset: 'gardenPatch',
      scale: 1.1,
      rotation: 4,
      notes: 'Hanklin Orchard Garden',
    }),
    // Pickable Orchard Apples resting in harvest baskets near the orchard trees
    place('treasure', 'Orchard Apple Basket', 26.8, 24.4, {
      pickupable: true,
      pickupItemId: 'orchard_apple',
      pickupQty: 3,
      notes: 'Hanklin Orchard Basket',
    }),
    place('treasure', 'Sweet Cider Apples', 33.8, 20.6, {
      pickupable: true,
      pickupItemId: 'orchard_apple',
      pickupQty: 3,
      notes: 'Hanklin Orchard Basket',
    }),

    // Blacksmith tending his glowing red-hot horseshoe directly in Ironhearth Forge's coals (-14.27, 44.02)
    place('npc', 'Master Brom (Ironhearth Smith)', -14.27, 44.02, {
      rotation: -144,
      dialogue:
        'Steady heat in the coals! Keep your distance from the embers—this horseshoe needs just a minute more in the fire before the anvil.',
      styleTint: '#44403C',
      strollSkillEnabled: false,
      autoHeadFocus: false,
      notes: 'Hanklin Blacksmith Forge Smith: tongsHorseshoe',
      cards: [
        makeCard(
          'playerTalks',
          ['say', 'playAnimation'],
          'Best tempered iron in Hanklin Valley! Grab a pair of tongs if you ever want to learn the trade.'
        ),
      ],
    }),

    // Strolling Village Townsfolk & Square Greeters (placed cleanly on open boulevard/plaza)
    place('npc', 'Alder the Town Crier', -18.0, 60.4, {
      brain: 'wander',
      speed: 1.15,
      dialogue:
        'Hear ye! Hanklin Village Market is open—fresh loaves at the Bakery, glowing elixirs at the Apothecary, and horses hitched outside the Golden Tankard Tavern!',
      styleTint: '#B45309',
      strollSkillEnabled: true,
      autoHeadFocus: true,
      notes: 'RPG Villager: roadWalker',
    }),
    place('npc', 'Bessie the Honeycrust Baker', -20.2, 68.5, {
      brain: 'wander',
      speed: 1.05,
      dialogue:
        'Warm sourdough and sweet brioche straight from the brick oven! Get a fresh loaf from my basket while they’re still steaming!',
      styleTint: '#B45309',
      strollSkillEnabled: true,
      autoHeadFocus: true,
      notes: 'RPG Villager: breadBasket',
      cards: [
        makeCard(
          'playerTalks',
          ['say', 'playAnimation'],
          'Fresh honey loaves, crisp crust! Two copper coins apiece—or help yourself to a taste on the breeze!'
        ),
      ],
    }),
    place('npc', 'Tamsin the Lane Sweeper', -13.2, 57.6, {
      brain: 'wander',
      speed: 1.1,
      dialogue:
        'Sweep, sweep, sweep! Somebody has to keep the cobbles tidy after market carts roll through all morning.',
      styleTint: '#4D7C0F',
      strollSkillEnabled: true,
      autoHeadFocus: true,
      notes: 'RPG Villager: broomSweeper',
    }),
    place('npc', 'Pipkin the Young Messenger', -4.2, 62.5, {
      brain: 'wander',
      speed: 1.38,
      dialogue:
        'Just ran three dispatches across the East Stone Arch Bridge! Don’t wander into Shadowrock Cavern without a torch!',
      styleTint: '#2563EB',
      strollSkillEnabled: true,
      autoHeadFocus: true,
      notes: 'RPG Villager: roadWalker',
    }),
    place('npc', 'Grandma Maeve', -25.5, 56.8, {
      brain: 'wander',
      speed: 0.92,
      dialogue:
        'Oh, what a lovely breeze off the river! If you head past Azure Pine Lake or down to Whispering Lilypond, say hello to those peculiar cottage folk for me.',
      styleTint: '#9D174D',
      strollSkillEnabled: true,
      autoHeadFocus: true,
      notes: 'RPG Villager: elderVillager',
    }),
    place('npc', 'Maren the Ferrywoman', -16.5, 22.2, {
      dialogue:
        'Our clinker rowboats rest snug in the Boathouse and moored along the dock. Follow the covered bridge east to reach the Orchard and Livestock Pastures!',
      styleTint: '#0369A1',
      strollSkillEnabled: false,
      autoHeadFocus: true,
      notes: 'Hanklin Boathouse NPC',
    }),
    place('npc', 'Rowan the Shepherd', 29.2, 4.2, {
      dialogue:
        'Mind the rustic pasture gates! Our dairy cows, spotted pigs, and hens love the sunlit clover—and our chestnut mare roams free right outside the fence!',
      styleTint: '#4D7C0F',
      strollSkillEnabled: true,
      autoHeadFocus: true,
      notes: 'Hanklin Pasture NPC',
    }),

    // Friendly Roaming Village Dogs trotting through Hanklin lanes, wagging tails & greeting folks
    place('prop', 'Barnaby the Golden Village Dog', -15.5, 62.8, {
      notes: 'RPG Prop: villageDog',
      scale: 1.0,
      styleTint: '#D99B4E',
    }),
    place('prop', 'Pip the Border Collie Dog', -24.0, 62.0, {
      notes: 'RPG Prop: villageDog',
      scale: 0.96,
      styleTint: '#1F2937',
    }),
    place('prop', 'Scruffy the Terrier Dog', -3.0, 56.4, {
      notes: 'RPG Prop: villageDog',
      scale: 0.92,
      styleTint: '#9A6338',
    }),

    // Free-Roaming River-Pasture Horse (across the covered bridge near the livestock, strictly outside the fenced pen!)
    place('prop', 'Clover the Free Pasture Horse', 22.6, 4.8, {
      notes: 'RPG Prop: freePastureHorse',
      scale: 1.04,
      rotation: 65,
      styleTint: '#7A3E1D',
    }),

    // Livestock Pasture Yards (34, -2): Dairy Cows, Farm Pigs & Wandering Chickens
    place('prop', 'Hanklin Dairy Cow', 29.2, -1.6, {
      notes: 'RPG Prop: pastureCow',
      scale: 1.02,
      rotation: 42,
    }),
    place('prop', 'Clover Spotted Cow', 31.6, -5.2, {
      notes: 'RPG Prop: pastureCow',
      scale: 0.96,
      rotation: -115,
    }),
    place('prop', 'Meadow Brown Cow', 28.4, 2.2, {
      notes: 'RPG Prop: pastureCow',
      scale: 1.0,
      rotation: 128,
    }),
    place('prop', 'Pasture Farm Pig', 33.4, 1.4, {
      notes: 'RPG Prop: pasturePig',
      scale: 0.98,
      rotation: 55,
    }),
    place('prop', 'Trough Spotted Pig', 31.4, 3.2, {
      notes: 'RPG Prop: pasturePig',
      scale: 0.92,
      rotation: -40,
    }),
    place('prop', 'Meadow Piglet', 34.0, -1.2, {
      notes: 'RPG Prop: pasturePig',
      scale: 0.82,
      rotation: 162,
    }),
    place('prop', 'White Pasture Hen', 37.6, -4.6, {
      notes: 'RPG Prop: chicken',
      scale: 0.92,
      styleTint: '#FFFBEB',
    }),
    place('prop', 'Speckled Farm Hen', 39.2, -3.2, {
      notes: 'RPG Prop: chicken',
      scale: 0.88,
      styleTint: '#FDE68A',
    }),
    place('prop', 'Russet Clucking Hen', 36.8, -1.8, {
      notes: 'RPG Prop: chicken',
      scale: 0.9,
      styleTint: '#D97706',
    }),
    place('prop', 'Copper Barnyard Rooster', 39.4, -5.6, {
      notes: 'RPG Prop: chicken',
      scale: 0.96,
      styleTint: '#B45309',
    }),
    place('prop', 'Golden Meadow Chick', 38.2, -0.4, {
      notes: 'RPG Prop: chicken',
      scale: 0.84,
      styleTint: '#FACC15',
    }),
  ];
}

export const RIVERHAVEN_ENTITY_MARKER = 'Tavern Hitching Horses';

export function buildRiverhavenStarterObjective(): { id: string; text: string; isOptional: boolean } {
  return {
    id: uid(),
    text: 'Explore Hanklin Village, cross the Covered Bridge & visit the Orchard & Pastures',
    isOptional: false,
  };
}

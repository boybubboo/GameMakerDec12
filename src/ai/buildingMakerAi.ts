import * as THREE from 'three';
import type {
  BuildingMaterialId,
  BuildingStylePackId,
  CottagePieceId,
  PaintedWaterStroke,
  PieceSurfaceTreatment,
  PlayerBuiltPiece,
  TerrainData,
} from '../types/maker';
import { DEFAULT_SURFACE_TREATMENT } from '../types/maker';
import { COTTAGE_PIECE_BY_ID } from '../data/cottageBuildingCatalog';
import { IslandTerrain, sampleTerrainHeight } from '../utils/terrain/core';
import { clearAllPaintedWater, rebuildPaintedWaterOnTerrain } from '../utils/terrain/waterEcosystem';

/**
 * Composable Architectural Blueprint JSON Schema produced by the LLM for the Building Maker AI.
 * The LLM acts as the creative architect (scale, wings, towers, courtyard, moat, drawbridge,
 * rooms, materials, weathering) while our deterministic compiler guarantees flush geometry,
 * Box3 support stacking, OpeningClearanceVolumes, and hero-scale proportions.
 */
export interface AiBuildingWingSpec {
  id?: string;
  role?: 'mainKeep' | 'gatehouse' | 'sideWing' | 'hall' | 'stable' | 'workshop' | 'cottage';
  /** Center offset in meters relative to building origin (0,0) */
  offsetX?: number;
  offsetZ?: number;
  /** Width in 2.0m wall tiles (2..8 -> 4m..16m) */
  widthTiles: number;
  /** Depth in 2.0m wall tiles (2..7 -> 4m..14m) */
  depthTiles: number;
  /** Number of enclosed stories (1..4; each story ~2.2m tall) */
  stories: number;
  wallStyle?: 'stone' | 'timberPlaster' | 'brick' | 'logs';
  roofStyle?: 'gableSlate' | 'gableThatch' | 'gableClay' | 'gableShingle' | 'none';
  doorSide?: 'front' | 'back' | 'left' | 'right' | 'none';
  doorStyle?: 'arched' | 'hobbit';
  hasPorch?: boolean;
  hasChimney?: boolean;
  /** Optional interior dividing walls separating rooms inside this wing */
  interiorPartitions?: { axis: 'x' | 'z'; offset: number; hasDoorway?: boolean }[];
  interiorRoom?:
    | 'throneHall'
    | 'tavern'
    | 'bakery'
    | 'blacksmith'
    | 'apothecary'
    | 'bedroom'
    | 'library'
    | 'armory'
    | 'hearthRoom'
    | 'none';
}

export interface AiBuildingTowerSpec {
  id?: string;
  /** Center offset in meters relative to building origin */
  offsetX: number;
  offsetZ: number;
  /** Radius/footprint scale (1.0..1.9) */
  radiusScale?: number;
  /** Number of stacked 3.1m stone turret tiers (1..4 -> 3m..14m tall) */
  stories: number;
  roofStyle?: 'conicalSlate' | 'conicalThatch' | 'none';
  material?: BuildingMaterialId;
}

export interface AiBuildingSiteSpec {
  courtyard?: {
    enabled: boolean;
    /** Total outer courtyard width in 2.0m tiles (7..14 -> 14m..28m) */
    widthTiles?: number;
    /** Total outer courtyard depth in 2.0m tiles (7..14 -> 14m..28m) */
    depthTiles?: number;
    perimeterWalls?: boolean;
    wallStories?: number;
    gatehouse?: boolean;
    cornerTowers?: boolean;
    towerStories?: number;
    paving?: boolean;
    fountain?: boolean;
    well?: boolean;
    marketCart?: boolean;
    greatOak?: boolean;
  };
  moat?: {
    enabled: boolean;
    /** Water channel half-width in meters (2.2..5.5) */
    width?: number;
    /** Water depth in meters (1.4..3.5) */
    depth?: number;
    /** Clear bank margin outside outer walls before moat starts (3.0..7.0m) */
    margin?: number;
  };
  bridge?: {
    enabled: boolean;
    style?:
      | 'drawbridge'
      | 'stoneArchBridge'
      | 'timberFootbridge'
      | 'coveredWoodBridge'
      | 'ropeSlatBridge'
      | 'logCrossingBridge';
    width?: number;
    length?: number;
  };
  exteriorProps?: (
    | 'lanterns'
    | 'ivy'
    | 'flowerBoxes'
    | 'fountain'
    | 'well'
    | 'marketCart'
    | 'hitchingPost'
    | 'noticeBoard'
    | 'greatOak'
  )[];
}

export interface AiBuildingCraftsmanshipSpec {
  stylePack?: BuildingStylePackId;
  wallMaterial?: BuildingMaterialId;
  roofMaterial?: BuildingMaterialId;
  foundationMaterial?: BuildingMaterialId;
  /** 0..1 overall age/weathering (rain streaks, plaster peel, crevice depth) */
  weathering?: number;
  /** 0..1 moss & lichen coverage */
  mossiness?: number;
  guildSign?:
    | 'none'
    | 'tavern'
    | 'blacksmith'
    | 'bakery'
    | 'apothecary'
    | 'mercantile'
    | 'bank'
    | 'butcher'
    | 'greengrocer';
}

export interface AiBuildingStairSpec {
  id?: string;
  style: 'spiral' | 'straight';
  offsetX: number;
  offsetZ: number;
  /** Vertical offset relative to ground floor (negative for descending dungeon stairs!) */
  baseYOffset?: number;
  /** Total rise in meters (1.5..12.0) */
  rise: number;
  radius?: number;
  width?: number;
  length?: number;
  rotationDeg?: number;
  material?: BuildingMaterialId;
}

export interface AiBuildingRunnerSpec {
  id?: string;
  offsetX: number;
  offsetZ: number;
  yOffset?: number;
  width: number;
  length: number;
  colorHex?: string;
  trimHex?: string;
  rotationDeg?: number;
}

export interface AiBuildingUndergroundSpec {
  id?: string;
  label?: string;
  offsetX: number;
  offsetZ: number;
  widthTiles: number;
  depthTiles: number;
  depthBelowFloor?: number;
  wallMaterial?: BuildingMaterialId;
  includeStairs?: boolean;
}

export interface AiCustomCraftedPropSpec {
  id?: string;
  name: string;
  offsetX: number;
  offsetZ: number;
  yOffset?: number;
  rotationDeg?: number;
  parts: {
    shape: 'box' | 'cylinder' | 'sphere' | 'cone' | 'torus';
    pos: [number, number, number];
    size: [number, number, number];
    rot?: [number, number, number];
    color: string;
    emissive?: string;
    metalness?: number;
    roughness?: number;
  }[];
}

export interface BuildingPrecheckItem {
  id: string;
  category: 'structure' | 'stairsAndUnderground' | 'siteAndWater' | 'customProps';
  label: string;
  detail: string;
  included: boolean;
}

export interface BuildingPrecheckManifest {
  title: string;
  visualNotes: string;
  checklist: BuildingPrecheckItem[];
  followUpQuestion: string;
}

export const BUILDING_PRECHECK_SYSTEM_PROMPT = `
You are the Master Architect AI conducting a PRE-CHECK SPEC REVIEW before building in 3D.
STRICT FIDELITY RULE: Only plan what the user actually asked for (and what is visibly drawn in any attached 2D blueprint or reference image)! NEVER invent towers, stairs, moats, drawbridges, dungeons, or royal thrones unless the user explicitly requested them or drew them.
Break what the user asked for into a clear, concise checklist grouped into 4 categories:
- "structure": rooms, walls, roof, doors, windows, porch, chimney (plus towers/courtyard ONLY if requested)
- "stairsAndUnderground": stairs or basement/dungeon (ONLY if requested or multi-story)
- "siteAndWater": yard, garden, or water/bridge (ONLY if requested)
- "customProps": interior furnishings & custom 3D props matching the user's building type

RETURN ONLY VALID JSON (no markdown fences):
{
  "title": "Cozy Two-Room Woodland Cottage",
  "visualNotes": "Brief note of what you saw in the attached blueprint or reference image (or 'No image attached — designing from text prompt.')",
  "checklist": [
    {
      "id": "item_1",
      "category": "structure" | "stairsAndUnderground" | "siteAndWater" | "customProps",
      "label": "Short 3-6 word title",
      "detail": "1-sentence description of size, placement, and materials",
      "included": true
    }
  ],
  "followUpQuestion": "Does this build list cover everything you want, or would you like to add or adjust anything before I build?"
}
`.trim();

export function normalizeBuildingPrecheckManifest(
  raw: Record<string, unknown>,
  fallbackPrompt: string
): BuildingPrecheckManifest {
  const rawList = Array.isArray(raw.checklist) ? raw.checklist : [];
  const checklist: BuildingPrecheckItem[] = rawList
    .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
    .slice(0, 20)
    .map((x, idx) => ({
      id: typeof x.id === 'string' && x.id ? x.id : `chk_${idx + 1}`,
      category: (
        ['structure', 'stairsAndUnderground', 'siteAndWater', 'customProps'].includes(String(x.category))
          ? x.category
          : 'structure'
      ) as BuildingPrecheckItem['category'],
      label: typeof x.label === 'string' && x.label.trim() ? x.label.trim() : `Feature ${idx + 1}`,
      detail: typeof x.detail === 'string' ? x.detail.trim() : '',
      included: x.included !== false,
    }));

  if (checklist.length === 0) {
    checklist.push({
      id: 'chk_1',
      category: 'structure',
      label: 'Custom Handcrafted Structure',
      detail: `Built piece-by-piece from: ${fallbackPrompt}`,
      included: true,
    });
  }

  return {
    title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : 'Architectural Build Plan',
    visualNotes:
      typeof raw.visualNotes === 'string' && raw.visualNotes.trim()
        ? raw.visualNotes.trim()
        : 'Designing from your prompt.',
    checklist,
    followUpQuestion:
      typeof raw.followUpQuestion === 'string' && raw.followUpQuestion.trim()
        ? raw.followUpQuestion.trim()
        : 'Does this cover everything, or would you like to add/adjust anything before I build?',
  };
}

export interface AiBuildingBlueprint {
  name: string;
  summary: string;
  archetype?: string;
  wings: AiBuildingWingSpec[];
  towers?: AiBuildingTowerSpec[];
  stairs?: AiBuildingStairSpec[];
  runners?: AiBuildingRunnerSpec[];
  undergroundChambers?: AiBuildingUndergroundSpec[];
  customProps?: AiCustomCraftedPropSpec[];
  site?: AiBuildingSiteSpec;
  craftsmanship?: AiBuildingCraftsmanshipSpec;
}

/**
 * Dedicated LLM System Prompt for the Building Maker AI Architect.
 * Instructs the real LLM to design rich, hero-scale, prompt-faithful AiBuildingBlueprint JSON
 * that our deterministic compiler builds piece-by-piece with Box3 stacking and OpeningClearanceVolumes.
 */
export const BUILDING_MAKER_AI_SYSTEM_PROMPT = `
You are the Master Architect AI for the Building Maker.
Your job is to design a rich, custom, prompt-faithful architectural structure as a JSON "AiBuildingBlueprint".
Our deterministic structural compiler will translate your blueprint into flush, handcrafted individual 3D pieces (never a sloppy single mesh), carve any requested moat into the terrain, span any requested drawbridge/bridge across it, snap every story/roof/turret via exact Box3 bounds, enforce doorway/window clearances, and apply deep wood grain, organic stone bevels, and living weathering.

CRITICAL SCALE RULES (Hero character is 1.85m tall; 1 tile = 2.0m wide, 1 wall story = 2.2m tall, 1 turret tier = 3.1m tall):
- NEVER make a castle, fortress, manor, or grand hall tiny or shed-sized!
- Cozy cottage / hobbit home: 1 wing (widthTiles: 3..4, depthTiles: 2..3, stories: 1..2), optional sideWing.
- Village tavern / inn / manor / guildhall: main wing (widthTiles: 5..6, depthTiles: 3..4, stories: 2) + optional sideWing (widthTiles: 3, depthTiles: 3, stories: 1..2).
- Castle / fortress / keep / citadel:
  * Main Keep wing: widthTiles: 5..7 (10m..14m), depthTiles: 4..5 (8m..10m), stories: 2..3, offsetZ: -3..-4 (set back inside courtyard!).
  * Courtyard: enabled: true, widthTiles: 10..12 (20m..24m), depthTiles: 10..12 (20m..24m), perimeterWalls: true, wallStories: 1..2, gatehouse: true, cornerTowers: true, towerStories: 2..3, paving: true.
  * Flanking keep towers: 2..4 towers with stories: 3..4 (10m..14m tall!) and radiusScale: 1.25..1.55.
  * If user asks for a moat, set site.moat: { enabled: true, width: 3.4, depth: 2.2, margin: 4.5 }.
  * If user asks for a drawbridge or bridge, set site.bridge: { enabled: true, style: "drawbridge" | "stoneArchBridge" | "timberFootbridge" | "coveredWoodBridge" | "ropeSlatBridge" }.
- Wizard tower / observatory / lighthouse: tall central tower (stories: 4, radiusScale: 1.5) + attached library wing (widthTiles: 3, depthTiles: 3, stories: 2).
- STRICT ANTI-CASTLE-BIAS RULE: NEVER include towers, turrets, moats, drawbridges, courtyards, dungeons, or royal thrones unless the user EXPLICITLY asks for them! For a residential home (e.g., "four bedroom home", "family house", "cabin", "cottage"), set "towers": [], "site.courtyard.enabled": false, "site.moat.enabled": false, "site.bridge.enabled": false, and design cozy residential wings (living/hearth room, bedrooms, kitchen/dining, porch, yard).
- Honor EVERY specific detail the user asks for (and NOTHING they didn't ask for!).
- UNIVERSAL SPATIAL PRIMITIVES & CUSTOM 3D PROPS (use whenever the user asks for stairs, lookouts, dungeons, carpets, thrones, statues, cages, chandeliers, or anything beyond basic cottage furniture!):
  * "stairs": array of { style: "spiral" | "straight", offsetX, offsetZ, baseYOffset, rise, radius, width, length, rotationDeg } — e.g. place spiral stairs inside turrets rising 6..10m to lookouts, or straight stairs with baseYOffset: -3.2 descending into a dungeon!
  * "runners": array of { offsetX, offsetZ, yOffset, width, length, colorHex, trimHex, rotationDeg } — e.g. royal crimson red carpet ("#9B1B2B", trim "#D9A441") leading down the throne hall!
  * "undergroundChambers": array of { label, offsetX, offsetZ, widthTiles, depthTiles, depthBelowFloor, includeStairs } — builds a subterranean stone dungeon/cellar beneath the keep with descending stone stairs!
  * "customProps": array of { name, offsetX, offsetZ, yOffset, rotationDeg, parts: [{ shape: "box"|"cylinder"|"sphere"|"cone"|"torus", pos: [x,y,z], size: [sx,sy,sz], rot?: [rx,ry,rz], color: "#hex", emissive?: "#hex", metalness?: 0..1, roughness?: 0..1 }] } — synthesize ANY bespoke 3D object (carved golden throne with red velvet cushion, hanging chandelier with glowing candles, iron prison cage, stone altar, heraldic banners, etc.) using 4..14 clean multi-part primitives!

RETURN ONLY VALID JSON MATCHING THIS EXACT SCHEMA (no markdown fences, no commentary; leave optional arrays [] and site flags false unless requested!):
{
  "name": "Warm Four-Bedroom Family Home",
  "summary": "2-sentence description matching the user's exact prompt",
  "archetype": "home" | "cottage" | "manor" | "castle" | "tavern" | "wizardTower" | "spaceport" | "blacksmith" | "bakery" | "custom",
  "wings": [
    {
      "id": "main_house",
      "role": "cottage" | "mainKeep" | "sideWing" | "hall" | "stable" | "workshop",
      "offsetX": 0,
      "offsetZ": 0,
      "widthTiles": 5,
      "depthTiles": 4,
      "stories": 2,
      "wallStyle": "timberPlaster" | "stone" | "brick" | "logs",
      "roofStyle": "gableShingle" | "gableSlate" | "gableThatch" | "gableClay" | "none",
      "doorSide": "front" | "back" | "left" | "right" | "none",
      "doorStyle": "arched" | "hobbit",
      "hasPorch": true,
      "hasChimney": true,
      "interiorRoom": "bedroom" | "hearthRoom" | "throneHall" | "tavern" | "bakery" | "blacksmith" | "apothecary" | "library" | "armory" | "none"
    }
  ],
  "towers": [],
  "stairs": [],
  "runners": [],
  "undergroundChambers": [],
  "customProps": [],
  "site": {
    "courtyard": { "enabled": false },
    "moat": { "enabled": false },
    "bridge": { "enabled": false },
    "exteriorProps": ["lanterns", "flowerBoxes"]
  },
  "craftsmanship": {
    "stylePack": "woodlandCottage" | "storybookStone" | "timberLodge",
    "wallMaterial": "wattlePlaster" | "masonryBrick" | "mossyFieldstone" | "hewnStone" | "roundLogs",
    "roofMaterial": "cedarShingle" | "mossyThatch" | "blueScallopSlate" | "clayTile",
    "foundationMaterial": "mossyFieldstone" | "hewnStone" | "randomCobble",
    "weathering": 0.45,
    "mossiness": 0.25,
    "guildSign": "none"
  }
}
`.trim();

export interface OpeningClearanceVolume {
  pieceId: CottagePieceId;
  sourceId: string;
  kind: 'door' | 'window';
  box: THREE.Box3;
}

export interface BuildingValidationReport {
  pieces: PlayerBuiltPiece[];
  removedForClearance: string[];
  snappedSupports: number;
  openingVolumes: OpeningClearanceVolume[];
  valid: boolean;
  errors: string[];
}

export interface BuildingMakerAiBuildResult {
  pieces: PlayerBuiltPiece[];
  nextTerrain?: TerrainData;
  moatCarved: boolean;
  bridgePlaced: boolean;
  blueprint: AiBuildingBlueprint;
  stages: string[];
  summary: string;
  archetypeLabel: string;
  validation: BuildingValidationReport;
}

const ELEVATED_STACK_PIECES = new Set<CottagePieceId>([
  'mossyThatchRoof',
  'scallopedSlateRoof',
  'cottageGable',
  'conicalTurretRoof',
  'stoneChimney',
]);

const DOOR_PIECES = new Set<CottagePieceId>(['archedDoorway', 'hobbitDoor']);
const WINDOW_PIECES = new Set<CottagePieceId>([
  'archedWindowWall',
  'shutteredWindowWall',
  'pictureBayWindowWall',
  'roundWindowWall',
]);
const TRIM_OR_PROP_PIECES = new Set<CottagePieceId>([
  'wallBeamHorizontal',
  'wallBeamVertical',
  'wallBeamDiagonal',
  'wallBeamXBrace',
  'curvedKneeBrace',
  'ironWallStrap',
  'windowFlowerBox',
  'cottageLantern',
  'cottageTable',
  'quiltBed',
  'bookshelf',
  'tavernBarCounter',
  'blacksmithForge',
  'weaponToolRack',
  'bakeryBrickOven',
  'bakeryDisplayRack',
  'apothecaryPotionShelf',
]);

export function computePieceWorldBox3(piece: PlayerBuiltPiece): THREE.Box3 {
  const def = COTTAGE_PIECE_BY_ID[piece.pieceId];
  const s = Math.max(0.25, piece.scale || 1);
  const w = (piece.customDimensions?.width ?? def?.footprint[0] ?? 2.0) * s;
  const h = (piece.customDimensions?.height ?? def?.footprint[1] ?? 2.0) * s;
  const d = (piece.customDimensions?.length ?? def?.footprint[2] ?? 0.5) * s;

  const rad = ((piece.rotationDeg || 0) * Math.PI) / 180;
  const c = Math.abs(Math.cos(rad));
  const sn = Math.abs(Math.sin(rad));
  const rx = (w * c + d * sn) * 0.5;
  const rz = (w * sn + d * c) * 0.5;

  const [x, y, z] = piece.worldPos;
  return new THREE.Box3(
    new THREE.Vector3(x - rx, y, z - rz),
    new THREE.Vector3(x + rx, y + h, z + rz)
  );
}

/**
 * Deterministic post-generation validator and structural repair pass:
 * 1) Snaps every elevated roof, turret cone, and chimney directly onto the exact Box3 max.y
 *    of its supporting piece below (0.03m intentional overlap so zero air gaps occur).
 * 2) Builds explicit 3D OpeningClearanceVolumes for every doorway (+1.25m walk-through & swing)
 *    and window opening, and suppresses any beams/trim/props intersecting them.
 * 3) Verifies foundation grounding on sloped terrain.
 */
export function validateAndRepairBuilding(
  rawPieces: PlayerBuiltPiece[],
  sampleTerrainY?: (x: number, z: number) => number
): BuildingValidationReport {
  const pieces = rawPieces.map((p) => ({
    ...p,
    worldPos: [...p.worldPos] as [number, number, number],
  }));

  let snappedSupports = 0;
  const removedForClearance: string[] = [];
  const errors: string[] = [];

  const supportBoxes = pieces
    .filter((p) => !ELEVATED_STACK_PIECES.has(p.pieceId))
    .map((p) => ({ piece: p, box: computePieceWorldBox3(p) }));

  for (const p of pieces) {
    if (!ELEVATED_STACK_PIECES.has(p.pieceId)) continue;
    const pBox = computePieceWorldBox3(p);
    let bestSupportTopY: number | null = null;

    for (const sup of supportBoxes) {
      if (sup.piece.id === p.id) continue;
      if (p.pieceId === 'conicalTurretRoof' && sup.piece.pieceId !== 'cottageTurret') continue;
      const overlapX = pBox.max.x > sup.box.min.x - 0.15 && pBox.min.x < sup.box.max.x + 0.15;
      const overlapZ = pBox.max.z > sup.box.min.z - 0.15 && pBox.min.z < sup.box.max.z + 0.15;
      if (!overlapX || !overlapZ) continue;
      if (bestSupportTopY === null || sup.box.max.y > bestSupportTopY) {
        bestSupportTopY = sup.box.max.y;
      }
    }

    if (bestSupportTopY !== null) {
      const targetY = Number((bestSupportTopY - 0.03).toFixed(3));
      if (Math.abs(p.worldPos[1] - targetY) > 0.01) {
        p.worldPos[1] = targetY;
        snappedSupports++;
      }
    }
  }

  const openingVolumes: OpeningClearanceVolume[] = [];
  for (const p of pieces) {
    const isDoor = DOOR_PIECES.has(p.pieceId);
    const isWin = WINDOW_PIECES.has(p.pieceId);
    if (!isDoor && !isWin) continue;

    const [x, y, z] = p.worldPos;
    const s = Math.max(0.5, p.scale || 1);
    const rad = ((p.rotationDeg || 0) * Math.PI) / 180;
    const nx = Math.sin(rad);
    const nz = Math.cos(rad);
    const tx = Math.cos(rad);
    const tz = -Math.sin(rad);

    const halfOpenW = (isDoor ? 0.72 : 0.56) * s;
    const minY = y + (isDoor ? 0.02 : 0.78 * s);
    const maxY = y + (isDoor ? 2.75 : 1.88) * s;
    const depthHalf = isDoor ? Math.max(1.35, 1.15 * s) : 0.42;

    const corners = [
      new THREE.Vector3(x - tx * halfOpenW - nx * depthHalf, minY, z - tz * halfOpenW - nz * depthHalf),
      new THREE.Vector3(x + tx * halfOpenW + nx * depthHalf, maxY, z + tz * halfOpenW + nz * depthHalf),
      new THREE.Vector3(x - tx * halfOpenW + nx * depthHalf, minY, z - tz * halfOpenW + nz * depthHalf),
      new THREE.Vector3(x + tx * halfOpenW - nx * depthHalf, maxY, z + tz * halfOpenW - nz * depthHalf),
    ];
    const box = new THREE.Box3().setFromPoints(corners);
    openingVolumes.push({
      pieceId: p.pieceId,
      sourceId: p.id,
      kind: isDoor ? 'door' : 'window',
      box,
    });
  }

  const keptPieces: PlayerBuiltPiece[] = [];
  for (const p of pieces) {
    // Auto-flag any upper-story wall or stacked turret tier as isUpperStory so it NEVER hangs a
    // 0.85m-1.15m terrain foundation skirt down into the doorway arch or lower floor below it!
    if (
      (p.pieceId.includes('Wall') || p.pieceId === 'cottageWall' || p.pieceId === 'cottageTurret') &&
      sampleTerrainY
    ) {
      const groundY = sampleTerrainY(p.worldPos[0], p.worldPos[2]);
      if (p.worldPos[1] > groundY + 1.5) {
        p.isUpperStory = true;
      }
    }

    // Prevent ANY wall piece from sitting inside or slicing across a doorway OpeningClearanceVolume!
    if (
      !DOOR_PIECES.has(p.pieceId) &&
      !TRIM_OR_PROP_PIECES.has(p.pieceId) &&
      (p.pieceId.includes('Wall') || p.pieceId === 'cottageWall')
    ) {
      const pBox = computePieceWorldBox3(p);
      let blockedByWall = false;
      for (const ov of openingVolumes) {
        if (ov.kind !== 'door') continue;
        // Check if this wall's center is within the doorway's horizontal clear span
        const cx = (pBox.min.x + pBox.max.x) * 0.5;
        const cz = (pBox.min.z + pBox.max.z) * 0.5;
        const inDoorSpanX = cx > ov.box.min.x - 0.35 && cx < ov.box.max.x + 0.35;
        const inDoorSpanZ = cz > ov.box.min.z - 0.35 && cz < ov.box.max.z + 0.35;
        if (inDoorSpanX && inDoorSpanZ && pBox.intersectsBox(ov.box)) {
          if (p.worldPos[1] > ov.box.min.y + 1.2) {
            p.worldPos[1] = Number((ov.box.max.y - 0.02).toFixed(3));
            snappedSupports++;
          } else {
            blockedByWall = true;
          }
        }
      }
      if (blockedByWall) {
        removedForClearance.push(`${p.pieceId}:${p.id}`);
        continue;
      }
    }

    if (TRIM_OR_PROP_PIECES.has(p.pieceId) || p.pieceId === 'timberBeamPost') {
      const pBox = computePieceWorldBox3(p);
      const blocked = openingVolumes.some((ov) => {
        if (p.pieceId === 'windowFlowerBox' && ov.kind === 'window' && pBox.max.y <= ov.box.min.y + 0.12) {
          return false;
        }
        return pBox.intersectsBox(ov.box);
      });
      if (blocked) {
        removedForClearance.push(`${p.pieceId}:${p.id}`);
        continue;
      }
    }
    keptPieces.push(p);
  }

  if (sampleTerrainY) {
    for (const p of keptPieces) {
      if (p.pieceId === 'cottageFoundation') {
        const ty = sampleTerrainY(p.worldPos[0], p.worldPos[2]);
        if (p.worldPos[1] > ty + 0.08) {
          errors.push(`Foundation ${p.id} floats above terrain (${p.worldPos[1]} > ${ty}).`);
        }
      }
    }
  }

  return {
    pieces: keptPieces,
    removedForClearance,
    snappedSupports,
    openingVolumes,
    valid: errors.length === 0,
    errors,
  };
}

function hashPrompt(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 100000;
}

function makeTreatment(
  role: 'foundation' | 'stoneWall' | 'plasterWall' | 'timber' | 'door' | 'roof' | 'interior',
  weathering: number,
  mossiness: number,
  seed: number
): PieceSurfaceTreatment {
  const ox = (((seed * 17) % 200) / 100 - 1) * 0.65;
  const oy = (((seed * 31) % 200) / 100 - 1) * 0.65;
  const scale = 0.9 + ((seed * 13) % 80) / 100;
  const w = Math.max(0.15, Math.min(1, weathering));
  const m = Math.max(0, Math.min(1, mossiness));

  switch (role) {
    case 'foundation':
      return {
        ...DEFAULT_SURFACE_TREATMENT,
        noiseType: 'pittedStone',
        noiseAmount: 0.55,
        bumpDepth: 1.85,
        creviceEmboss: 0.88,
        degradation: Math.min(1, 0.3 + w * 0.55),
        mossAmount: Math.min(1, 0.35 + m * 0.6),
        grungeType: 'risingDamp',
        grungeAmount: Math.min(1, 0.45 + w * 0.4),
        grungeOffsetX: ox,
        grungeOffsetY: oy,
        grungeScale: scale,
      };
    case 'stoneWall':
      return {
        ...DEFAULT_SURFACE_TREATMENT,
        noiseType: 'pittedStone',
        noiseAmount: 0.54,
        bumpDepth: 1.9,
        creviceEmboss: 0.9,
        degradation: Math.min(1, 0.32 + w * 0.52),
        mossAmount: Math.min(1, 0.22 + m * 0.6),
        grungeType: 'rainStreaks',
        grungeAmount: Math.min(1, 0.35 + w * 0.45),
        grungeOffsetX: ox,
        grungeOffsetY: oy,
        grungeScale: scale,
      };
    case 'plasterWall':
      return {
        ...DEFAULT_SURFACE_TREATMENT,
        noiseType: 'coarseDaub',
        noiseAmount: 0.48,
        bumpDepth: 1.45,
        creviceEmboss: 0.55,
        degradation: Math.min(1, 0.25 + w * 0.5),
        mossAmount: Math.min(1, 0.12 + m * 0.42),
        grungeType: 'plasterPeel',
        grungeAmount: Math.min(1, 0.3 + w * 0.48),
        grungeOffsetX: ox,
        grungeOffsetY: oy,
        grungeScale: scale,
      };
    case 'timber':
    case 'door':
      return {
        ...DEFAULT_SURFACE_TREATMENT,
        noiseType: 'weatheredGrain',
        noiseAmount: 0.62,
        bumpDepth: role === 'door' ? 1.85 : 1.7,
        creviceEmboss: 0.76,
        degradation: Math.min(1, 0.28 + w * 0.48),
        mossAmount: Math.min(1, 0.08 + m * 0.3),
        grungeType: 'rainStreaks',
        grungeAmount: Math.min(1, 0.25 + w * 0.4),
        grungeOffsetX: ox,
        grungeOffsetY: oy,
        grungeScale: scale,
      };
    case 'roof':
      return {
        ...DEFAULT_SURFACE_TREATMENT,
        noiseType: 'weatheredGrain',
        noiseAmount: 0.46,
        bumpDepth: 1.65,
        creviceEmboss: 0.72,
        degradation: Math.min(1, 0.28 + w * 0.46),
        mossAmount: Math.min(1, 0.28 + m * 0.62),
        grungeType: 'lichenBlotch',
        grungeAmount: Math.min(1, 0.32 + w * 0.45),
        grungeOffsetX: ox,
        grungeOffsetY: oy,
        grungeScale: scale,
      };
    case 'interior':
      return {
        ...DEFAULT_SURFACE_TREATMENT,
        noiseType: 'weatheredGrain',
        noiseAmount: 0.38,
        bumpDepth: 1.3,
        creviceEmboss: 0.52,
        degradation: 0.22,
        mossAmount: 0.04,
        grungeType: 'sootScorch',
        grungeAmount: 0.22,
        grungeOffsetX: ox,
        grungeOffsetY: oy,
        grungeScale: scale,
      };
  }
}

function clampInt(n: unknown, min: number, max: number, fallback: number): number {
  const v = typeof n === 'number' && Number.isFinite(n) ? Math.round(n) : fallback;
  return Math.max(min, Math.min(max, v));
}

function clampNum(n: unknown, min: number, max: number, fallback: number): number {
  const v = typeof n === 'number' && Number.isFinite(n) ? n : fallback;
  return Math.max(min, Math.min(max, v));
}

/**
 * Normalizes raw LLM JSON into a safe, well-typed AiBuildingBlueprint.
 */
export function normalizeAiBuildingBlueprint(
  raw: Record<string, unknown>,
  fallbackName = 'Custom Handcrafted Structure'
): AiBuildingBlueprint {
  const rawWings = Array.isArray(raw.wings) ? raw.wings : [];
  const wings: AiBuildingWingSpec[] = rawWings
    .filter((w): w is Record<string, unknown> => Boolean(w && typeof w === 'object'))
    .slice(0, 6)
    .map((w, idx) => ({
      id: typeof w.id === 'string' ? w.id : `wing_${idx}`,
      role: (typeof w.role === 'string' ? w.role : 'mainKeep') as AiBuildingWingSpec['role'],
      offsetX: clampNum(w.offsetX, -24, 24, 0),
      offsetZ: clampNum(w.offsetZ, -24, 24, 0),
      widthTiles: clampInt(w.widthTiles, 2, 8, 4),
      depthTiles: clampInt(w.depthTiles, 2, 7, 3),
      stories: clampInt(w.stories, 1, 4, 2),
      wallStyle: (typeof w.wallStyle === 'string' ? w.wallStyle : 'timberPlaster') as AiBuildingWingSpec['wallStyle'],
      roofStyle: (typeof w.roofStyle === 'string' ? w.roofStyle : 'gableSlate') as AiBuildingWingSpec['roofStyle'],
      doorSide: (typeof w.doorSide === 'string' ? w.doorSide : idx === 0 ? 'front' : 'none') as AiBuildingWingSpec['doorSide'],
      doorStyle: w.doorStyle === 'hobbit' ? 'hobbit' : 'arched',
      hasPorch: Boolean(w.hasPorch),
      hasChimney: w.hasChimney !== false,
      interiorRoom: (typeof w.interiorRoom === 'string' ? w.interiorRoom : 'hearthRoom') as AiBuildingWingSpec['interiorRoom'],
    }));

  if (wings.length === 0) {
    wings.push({
      id: 'main_wing',
      role: 'cottage',
      offsetX: 0,
      offsetZ: 0,
      widthTiles: 4,
      depthTiles: 3,
      stories: 2,
      wallStyle: 'timberPlaster',
      roofStyle: 'gableThatch',
      doorSide: 'front',
      doorStyle: 'arched',
      hasPorch: true,
      hasChimney: true,
      interiorRoom: 'hearthRoom',
    });
  }

  const rawTowers = Array.isArray(raw.towers) ? raw.towers : [];
  const towers: AiBuildingTowerSpec[] = rawTowers
    .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
    .slice(0, 8)
    .map((t, idx) => ({
      id: typeof t.id === 'string' ? t.id : `tower_${idx}`,
      offsetX: clampNum(t.offsetX, -26, 26, 0),
      offsetZ: clampNum(t.offsetZ, -26, 26, 0),
      radiusScale: clampNum(t.radiusScale, 0.9, 1.9, 1.3),
      stories: clampInt(t.stories, 1, 4, 3),
      roofStyle: (typeof t.roofStyle === 'string' ? t.roofStyle : 'conicalSlate') as AiBuildingTowerSpec['roofStyle'],
    }));

  const stairs: AiBuildingStairSpec[] = (Array.isArray(raw.stairs) ? raw.stairs : [])
    .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
    .slice(0, 10)
    .map((s, idx) => ({
      id: typeof s.id === 'string' ? s.id : `stair_${idx}`,
      style: s.style === 'straight' ? 'straight' : 'spiral',
      offsetX: clampNum(s.offsetX, -24, 24, 0),
      offsetZ: clampNum(s.offsetZ, -24, 24, 0),
      baseYOffset: clampNum(s.baseYOffset, -8, 12, 0),
      rise: clampNum(s.rise, 1.4, 12, 3.2),
      radius: clampNum(s.radius, 0.7, 2.5, 1.15),
      width: clampNum(s.width, 0.9, 3.4, 1.45),
      length: clampNum(s.length, 1.8, 9.0, 3.8),
      rotationDeg: clampNum(s.rotationDeg, -360, 360, 0),
      material: typeof s.material === 'string' ? (s.material as BuildingMaterialId) : 'hewnStone',
    }));

  const runners: AiBuildingRunnerSpec[] = (Array.isArray(raw.runners) ? raw.runners : [])
    .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
    .slice(0, 10)
    .map((r, idx) => ({
      id: typeof r.id === 'string' ? r.id : `runner_${idx}`,
      offsetX: clampNum(r.offsetX, -24, 24, 0),
      offsetZ: clampNum(r.offsetZ, -24, 24, 0),
      yOffset: clampNum(r.yOffset, -8, 12, 0.02),
      width: clampNum(r.width, 0.6, 5.0, 1.6),
      length: clampNum(r.length, 1.2, 16.0, 5.0),
      colorHex: typeof r.colorHex === 'string' ? r.colorHex : '#9B1B2B',
      trimHex: typeof r.trimHex === 'string' ? r.trimHex : '#D9A441',
      rotationDeg: clampNum(r.rotationDeg, -360, 360, 0),
    }));

  const undergroundChambers: AiBuildingUndergroundSpec[] = (
    Array.isArray(raw.undergroundChambers) ? raw.undergroundChambers : []
  )
    .filter((u): u is Record<string, unknown> => Boolean(u && typeof u === 'object'))
    .slice(0, 4)
    .map((u, idx) => ({
      id: typeof u.id === 'string' ? u.id : `dungeon_${idx}`,
      label: typeof u.label === 'string' ? u.label : 'Underground Chamber',
      offsetX: clampNum(u.offsetX, -20, 20, 0),
      offsetZ: clampNum(u.offsetZ, -20, 20, -2),
      widthTiles: clampInt(u.widthTiles, 2, 6, 4),
      depthTiles: clampInt(u.depthTiles, 2, 6, 3),
      depthBelowFloor: clampNum(u.depthBelowFloor, 2.4, 5.0, 3.2),
      wallMaterial: typeof u.wallMaterial === 'string' ? (u.wallMaterial as BuildingMaterialId) : 'dryStackStone',
      includeStairs: u.includeStairs !== false,
    }));

  const customProps: AiCustomCraftedPropSpec[] = (Array.isArray(raw.customProps) ? raw.customProps : [])
    .filter((cp): cp is Record<string, unknown> => Boolean(cp && typeof cp === 'object' && Array.isArray(cp.parts)))
    .slice(0, 18)
    .map((cp, idx) => ({
      id: typeof cp.id === 'string' ? cp.id : `cprop_${idx}`,
      name: typeof cp.name === 'string' ? cp.name : `Custom Prop ${idx + 1}`,
      offsetX: clampNum(cp.offsetX, -24, 24, 0),
      offsetZ: clampNum(cp.offsetZ, -24, 24, 0),
      yOffset: clampNum(cp.yOffset, -8, 14, 0),
      rotationDeg: clampNum(cp.rotationDeg, -360, 360, 0),
      parts: (cp.parts as Record<string, unknown>[])
        .filter((pt) => Boolean(pt && typeof pt === 'object'))
        .slice(0, 18)
        .map((pt) => ({
          shape: (['box', 'cylinder', 'sphere', 'cone', 'torus'].includes(String(pt.shape))
            ? pt.shape
            : 'box') as AiCustomCraftedPropSpec['parts'][number]['shape'],
          pos: Array.isArray(pt.pos)
            ? [clampNum(pt.pos[0], -6, 6, 0), clampNum(pt.pos[1], -4, 8, 0.5), clampNum(pt.pos[2], -6, 6, 0)]
            : [0, 0.5, 0],
          size: Array.isArray(pt.size)
            ? [clampNum(pt.size[0], 0.03, 6, 0.5), clampNum(pt.size[1], 0.03, 6, 0.5), clampNum(pt.size[2], 0.03, 6, 0.5)]
            : [0.5, 0.5, 0.5],
          rot: Array.isArray(pt.rot)
            ? [clampNum(pt.rot[0], -6.3, 6.3, 0), clampNum(pt.rot[1], -6.3, 6.3, 0), clampNum(pt.rot[2], -6.3, 6.3, 0)]
            : undefined,
          color: typeof pt.color === 'string' ? pt.color : '#C89B54',
          emissive: typeof pt.emissive === 'string' ? pt.emissive : undefined,
          metalness: typeof pt.metalness === 'number' ? clampNum(pt.metalness, 0, 1, 0.15) : undefined,
          roughness: typeof pt.roughness === 'number' ? clampNum(pt.roughness, 0.05, 1, 0.65) : undefined,
        })),
    }));

  const rawSite = raw.site && typeof raw.site === 'object' ? (raw.site as Record<string, unknown>) : {};
  const rawCourtyard =
    rawSite.courtyard && typeof rawSite.courtyard === 'object'
      ? (rawSite.courtyard as Record<string, unknown>)
      : null;
  const rawMoat =
    rawSite.moat && typeof rawSite.moat === 'object'
      ? (rawSite.moat as Record<string, unknown>)
      : null;
  const rawBridge =
    rawSite.bridge && typeof rawSite.bridge === 'object'
      ? (rawSite.bridge as Record<string, unknown>)
      : null;
  const rawCraft =
    raw.craftsmanship && typeof raw.craftsmanship === 'object'
      ? (raw.craftsmanship as Record<string, unknown>)
      : {};

  return {
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : fallbackName,
    summary: typeof raw.summary === 'string' ? raw.summary.trim() : `Built ${fallbackName}.`,
    archetype: typeof raw.archetype === 'string' ? raw.archetype : 'custom',
    wings,
    towers,
    stairs,
    runners,
    undergroundChambers,
    customProps,
    site: {
      courtyard: rawCourtyard
        ? {
            enabled: Boolean(rawCourtyard.enabled),
            widthTiles: clampInt(rawCourtyard.widthTiles, 7, 14, 11),
            depthTiles: clampInt(rawCourtyard.depthTiles, 7, 14, 11),
            perimeterWalls: rawCourtyard.perimeterWalls !== false,
            wallStories: clampInt(rawCourtyard.wallStories, 1, 2, 2),
            gatehouse: rawCourtyard.gatehouse !== false,
            cornerTowers: rawCourtyard.cornerTowers !== false,
            towerStories: clampInt(rawCourtyard.towerStories, 2, 4, 3),
            paving: rawCourtyard.paving !== false,
            fountain: Boolean(rawCourtyard.fountain),
            well: Boolean(rawCourtyard.well),
            marketCart: Boolean(rawCourtyard.marketCart),
            greatOak: Boolean(rawCourtyard.greatOak),
          }
        : undefined,
      moat: rawMoat
        ? {
            enabled: Boolean(rawMoat.enabled),
            width: clampNum(rawMoat.width, 2.2, 5.5, 3.4),
            depth: clampNum(rawMoat.depth, 1.4, 3.5, 2.2),
            margin: clampNum(rawMoat.margin, 3.2, 7.5, 4.6),
          }
        : undefined,
      bridge: rawBridge
        ? {
            enabled: Boolean(rawBridge.enabled),
            style: (typeof rawBridge.style === 'string' ? rawBridge.style : 'drawbridge') as NonNullable<
              AiBuildingSiteSpec['bridge']
            >['style'],
            width: clampNum(rawBridge.width, 2.4, 5.2, 3.8),
            length: typeof rawBridge.length === 'number' ? clampNum(rawBridge.length, 6, 24, 11) : undefined,
          }
        : undefined,
      exteriorProps: Array.isArray(rawSite.exteriorProps)
        ? (rawSite.exteriorProps.filter((x) => typeof x === 'string') as AiBuildingSiteSpec['exteriorProps'])
        : [],
    },
    craftsmanship: {
      stylePack: (typeof rawCraft.stylePack === 'string' ? rawCraft.stylePack : 'woodlandCottage') as BuildingStylePackId,
      wallMaterial: typeof rawCraft.wallMaterial === 'string' ? (rawCraft.wallMaterial as BuildingMaterialId) : undefined,
      roofMaterial: typeof rawCraft.roofMaterial === 'string' ? (rawCraft.roofMaterial as BuildingMaterialId) : undefined,
      foundationMaterial:
        typeof rawCraft.foundationMaterial === 'string' ? (rawCraft.foundationMaterial as BuildingMaterialId) : undefined,
      weathering: clampNum(rawCraft.weathering, 0.1, 1.0, 0.58),
      mossiness: clampNum(rawCraft.mossiness, 0, 1.0, 0.45),
      guildSign: (typeof rawCraft.guildSign === 'string' ? rawCraft.guildSign : 'none') as NonNullable<
        AiBuildingCraftsmanshipSpec['guildSign']
      >,
    },
  };
}

function carveMoatAroundFootprint(
  terrain: TerrainData,
  centerX: number,
  centerZ: number,
  halfSpanX: number,
  halfSpanZ: number,
  moatWidth: number,
  moatDepth: number,
  seed: number
): TerrainData {
  // Build a closed ring of waypoints around the castle/courtyard perimeter
  const pts: [number, number][] = [];
  const segsPerSide = 8;
  // Front (+Z), Right (+X), Back (-Z), Left (-X)
  for (let i = 0; i <= segsPerSide; i++) {
    const t = -1 + (2 * i) / segsPerSide;
    pts.push([centerX + t * halfSpanX, centerZ + halfSpanZ]);
  }
  for (let i = 1; i <= segsPerSide; i++) {
    const t = 1 - (2 * i) / segsPerSide;
    pts.push([centerX + halfSpanX, centerZ + t * halfSpanZ]);
  }
  for (let i = 1; i <= segsPerSide; i++) {
    const t = 1 - (2 * i) / segsPerSide;
    pts.push([centerX + t * halfSpanX, centerZ - halfSpanZ]);
  }
  for (let i = 1; i <= segsPerSide; i++) {
    const t = -1 + (2 * i) / segsPerSide;
    pts.push([centerX - halfSpanX, centerZ + t * halfSpanZ]);
  }

  const moatStroke: PaintedWaterStroke = {
    id: `ai_moat_${seed}`,
    mode: 'channel',
    points: pts,
    widthScale: Math.max(0.7, moatWidth / 3.4),
    config: {
      defaultWidth: moatWidth,
      depth: moatDepth,
      lockDepth: true,
    },
  };

  const existingStrokes = (terrain.paintedWaterStrokes ?? []).filter((s) => !s.id.startsWith('ai_moat_'));
  return rebuildPaintedWaterOnTerrain({
    ...terrain,
    paintedWaterStrokes: [...existingStrokes, moatStroke],
  });
}

/**
 * Returns true only if `term` appears in `text` WITHOUT a nearby negation
 * ("no", "not", "without", "never", "zero", "don't", "dont", "remove", "minus").
 */
function isPositivelyRequested(text: string, termRegex: RegExp): boolean {
  const globalRe = new RegExp(termRegex.source, 'gi');
  let match: RegExpExecArray | null;
  while ((match = globalRe.exec(text)) !== null) {
    const start = Math.max(0, match.index - 28);
    const prefix = text.slice(start, match.index);
    if (!/\b(no|not|without|never|zero|don't|dont|remove|minus)\b[^.,;:\n]*$/i.test(prefix)) {
      return true;
    }
  }
  return false;
}

/**
 * Ironclad contract enforcement: inspects the user's approved Pre-Check checklist text
 * and guarantees that any approved item the LLM omitted from its JSON (spiral stairs,
 * turret door, royal throne, red carpet runner, fireplace/hearth, dungeon, chandelier,
 * moat, drawbridge) is automatically synthesized into the blueprint before compilation!
 */
export function ensureApprovedChecklistFulfilled(
  blueprint: AiBuildingBlueprint,
  approvedChecklistText?: string
): AiBuildingBlueprint {
  if (!approvedChecklistText || !approvedChecklistText.trim()) return blueprint;
  const text = approvedChecklistText.toLowerCase();
  const mainWing = blueprint.wings[0];
  const wx = mainWing?.offsetX ?? 0;
  const wz = mainWing?.offsetZ ?? 0;
  const wDepth = (mainWing?.depthTiles ?? 4) * 2.0;

  const stairs = [...(blueprint.stairs ?? [])];
  const runners = [...(blueprint.runners ?? [])];
  const undergroundChambers = [...(blueprint.undergroundChambers ?? [])];
  const customProps = [...(blueprint.customProps ?? [])];
  const site: AiBuildingSiteSpec = { ...(blueprint.site ?? {}) };

  // 1) Spiral staircase (e.g. inside turret up to lookout)
  if (/\b(spiral|turret stair|staircase|stairs up|lookout)\b/.test(text) && !stairs.some((s) => s.style === 'spiral')) {
    const firstTower = blueprint.towers?.[0];
    stairs.push({
      id: 'approved_spiral_stairs',
      style: 'spiral',
      offsetX: firstTower ? firstTower.offsetX : wx - 3.2,
      offsetZ: firstTower ? firstTower.offsetZ : wz - 2.0,
      baseYOffset: 0,
      rise: firstTower ? Math.min(10.5, firstTower.stories * 3.0) : 6.2,
      radius: firstTower ? Math.min(1.55, (firstTower.radiusScale ?? 1.3) * 0.92) : 1.15,
      material: 'hewnStone',
    });
  }

  // 2) Royal red carpet / runner
  if (/\b(red carpet|carpet|runner|rug)\b/.test(text) && runners.length === 0) {
    runners.push({
      id: 'approved_red_carpet',
      offsetX: wx,
      offsetZ: wz + 0.2,
      yOffset: 0.03,
      width: 1.85,
      length: Math.max(4.5, wDepth - 1.4),
      colorHex: '#9B1B2B',
      trimHex: '#D9A441',
      rotationDeg: 0,
    });
  }

  // 3) Carved Golden Throne
  if (/\b(throne|royal chair|king.?s chair)\b/.test(text) && !customProps.some((p) => /throne/i.test(p.name))) {
    customProps.push({
      id: 'approved_royal_throne',
      name: 'Carved Golden Throne',
      offsetX: wx,
      offsetZ: wz - wDepth * 0.5 + 1.35,
      yOffset: 0,
      rotationDeg: 0,
      parts: [
        // Stepped stone dais
        { shape: 'box', pos: [0, 0.14, 0.15], size: [2.4, 0.28, 1.9], color: '#6E6A63', roughness: 0.9 },
        { shape: 'box', pos: [0, 0.34, 0.0], size: [1.85, 0.16, 1.45], color: '#7D7870', roughness: 0.88 },
        // Crimson dais carpet
        { shape: 'box', pos: [0, 0.43, 0.05], size: [1.55, 0.04, 1.3], color: '#9B1B2B', roughness: 0.92 },
        // Ornate gilded seat & backrest
        { shape: 'box', pos: [0, 0.72, -0.05], size: [1.15, 0.52, 0.88], color: '#C89B3C', metalness: 0.65, roughness: 0.35 },
        { shape: 'box', pos: [0, 1.02, -0.02], size: [0.96, 0.16, 0.76], color: '#A31621', roughness: 0.9 },
        { shape: 'box', pos: [0, 1.78, -0.42], size: [1.15, 1.65, 0.18], color: '#C89B3C', metalness: 0.68, roughness: 0.32 },
        { shape: 'box', pos: [0, 1.72, -0.31], size: [0.84, 1.25, 0.08], color: '#9B1B2B', roughness: 0.9 },
        // Armrests & crown finial
        { shape: 'box', pos: [-0.56, 1.15, 0.0], size: [0.16, 0.24, 0.88], color: '#D4AF37', metalness: 0.7, roughness: 0.3 },
        { shape: 'box', pos: [0.56, 1.15, 0.0], size: [0.16, 0.24, 0.88], color: '#D4AF37', metalness: 0.7, roughness: 0.3 },
        { shape: 'cone', pos: [0, 2.75, -0.42], size: [0.46, 0.42, 0.46], color: '#F0C75E', emissive: '#9C6F16', metalness: 0.75, roughness: 0.25 },
      ],
    });
  }

  // 4) Hanging Chandelier
  if (/\b(chandelier)\b/.test(text) && !customProps.some((p) => /chandelier/i.test(p.name))) {
    customProps.push({
      id: 'approved_chandelier',
      name: 'Wrought-Iron Candle Chandelier',
      offsetX: wx,
      offsetZ: wz,
      yOffset: 2.35,
      rotationDeg: 0,
      parts: [
        { shape: 'cylinder', pos: [0, 0.45, 0], size: [0.06, 0.9, 0.06], color: '#2B2F36', metalness: 0.8 },
        { shape: 'torus', pos: [0, 0, 0], size: [1.5, 0.22, 1.5], rot: [Math.PI / 2, 0, 0], color: '#353A42', metalness: 0.78 },
        { shape: 'cylinder', pos: [0.7, 0.14, 0], size: [0.09, 0.22, 0.09], color: '#FFF4C8', emissive: '#FFB347' },
        { shape: 'cylinder', pos: [-0.7, 0.14, 0], size: [0.09, 0.22, 0.09], color: '#FFF4C8', emissive: '#FFB347' },
        { shape: 'cylinder', pos: [0, 0.14, 0.7], size: [0.09, 0.22, 0.09], color: '#FFF4C8', emissive: '#FFB347' },
        { shape: 'cylinder', pos: [0, 0.14, -0.7], size: [0.09, 0.22, 0.09], color: '#FFF4C8', emissive: '#FFB347' },
      ],
    });
  }

  // 5) Underground Dungeon / Cellar
  if (/\b(dungeon|cellar|basement|crypt|underground)\b/.test(text) && undergroundChambers.length === 0) {
    undergroundChambers.push({
      id: 'approved_dungeon',
      label: 'Underground Dungeon',
      offsetX: wx,
      offsetZ: wz,
      widthTiles: 4,
      depthTiles: 3,
      depthBelowFloor: 3.4,
      wallMaterial: 'dryStackStone',
      includeStairs: true,
    });
  }

  // 6) Fireplace / Hearth guarantee on main wing
  if (/\b(fireplace|hearth|chimney)\b/.test(text) && mainWing) {
    mainWing.hasChimney = true;
    if (!mainWing.interiorRoom || mainWing.interiorRoom === 'none') {
      mainWing.interiorRoom = 'throneHall';
    }
  }

  // 6B) Interior partition wall guarantee when user asks for 2+ rooms / bedrooms / dividing wall
  if (
    /\b(two[- ]?bedroom|2[- ]?bedroom|two rooms|2 rooms|dividing wall|separating|partition|wall between)\b/.test(
      text
    ) &&
    mainWing &&
    blueprint.wings.length === 1 &&
    mainWing.widthTiles >= 4 &&
    !(mainWing.interiorPartitions && mainWing.interiorPartitions.length > 0)
  ) {
    mainWing.interiorPartitions = [{ axis: 'z', offset: 0, hasDoorway: true }];
  }

  // 7) Moat, Bridge & Tower strict user-intent gate (properly respects "without a moat", "without a drawbridge", "no turrets", etc.):
  const askedForMoat = isPositivelyRequested(text, /\bmoat\b/);
  const askedForBridge = isPositivelyRequested(text, /\b(drawbridge|bridge)\b/) || askedForMoat;
  const askedForTowers = isPositivelyRequested(
    text,
    /\b(tower|turret|castle|keep|fortress|citadel|watchtower|spire|lighthouse|spaceport|landing pad)\b/
  );

  if (askedForMoat) {
    site.moat = { enabled: true, width: 3.5, depth: 2.2, margin: 4.8, ...(site.moat ?? {}) };
  } else {
    site.moat = { enabled: false };
  }
  if (askedForBridge) {
    site.bridge = { enabled: true, style: askedForMoat ? 'drawbridge' : 'timberFootbridge', width: 3.8, ...(site.bridge ?? {}) };
  } else {
    site.bridge = { enabled: false };
  }
  const gatedTowers = askedForTowers ? (blueprint.towers ?? []) : [];
  if (!askedForTowers && site.courtyard) {
    site.courtyard = { ...site.courtyard, cornerTowers: false };
  }

  return {
    ...blueprint,
    towers: gatedTowers,
    stairs,
    runners,
    undergroundChambers,
    customProps,
    site,
  };
}

/**
 * Deterministic Architectural Compiler: turns an LLM-generated AiBuildingBlueprint JSON
 * into flush, hero-scaled PlayerBuiltPiece[] + optional carved terrain moat & drawbridge,
 * then runs validateAndRepairBuilding() so zero roofs float and zero openings are blocked.
 */
export function compileAiBuildingBlueprint(
  rawOrBlueprint: AiBuildingBlueprint | Record<string, unknown>,
  origin: [number, number, number],
  terrain?: TerrainData | null,
  sampleTerrainYOverride?: (x: number, z: number) => number,
  approvedChecklistText?: string
): BuildingMakerAiBuildResult {
  const blueprint = ensureApprovedChecklistFulfilled(
    normalizeAiBuildingBlueprint(rawOrBlueprint as Record<string, unknown>),
    approvedChecklistText
  );
  const seed = hashPrompt(blueprint.name + JSON.stringify(blueprint.wings.length));
  const [ox, oy, oz] = origin;

  const sampleY =
    sampleTerrainYOverride ??
    ((x: number, z: number) => (terrain ? sampleTerrainHeight(terrain, x, z) : oy));

  const tile = COTTAGE_PIECE_BY_ID.cottageFoundation.footprint[0]; // 2.0m flush module
  const foundationH = COTTAGE_PIECE_BY_ID.cottageFoundation.footprint[1]; // 0.36m
  const turretH = COTTAGE_PIECE_BY_ID.cottageTurret.footprint[1]; // 3.1m

  const craft = blueprint.craftsmanship ?? {};
  const stylePackId: BuildingStylePackId = craft.stylePack ?? 'woodlandCottage';
  const weathering = craft.weathering ?? 0.58;
  const mossiness = craft.mossiness ?? 0.45;
  const foundationMat: BuildingMaterialId = craft.foundationMaterial ?? 'mossyFieldstone';

  // Compute outer footprint bounds of all wings + courtyard so moat & bridge align cleanly!
  let minX = ox - 4;
  let maxX = ox + 4;
  let minZ = oz - 4;
  let maxZ = oz + 4;
  for (const w of blueprint.wings) {
    const cx = ox + (w.offsetX ?? 0);
    const cz = oz + (w.offsetZ ?? 0);
    const hw = (w.widthTiles * tile) * 0.5;
    const hd = (w.depthTiles * tile) * 0.5;
    minX = Math.min(minX, cx - hw);
    maxX = Math.max(maxX, cx + hw);
    minZ = Math.min(minZ, cz - hd);
    maxZ = Math.max(maxZ, cz + hd);
  }
  const cy = blueprint.site?.courtyard;
  if (cy?.enabled) {
    const cyHW = ((cy.widthTiles ?? 11) * tile) * 0.5;
    const cyHD = ((cy.depthTiles ?? 11) * tile) * 0.5;
    minX = Math.min(minX, ox - cyHW);
    maxX = Math.max(maxX, ox + cyHW);
    minZ = Math.min(minZ, oz - cyHD);
    maxZ = Math.max(maxZ, oz + cyHD);
  }

  // Sample terrain across build footprint for stable foundation grounding
  let minGroundY = sampleY(ox, oz);
  for (const [sx, sz] of [
    [minX, minZ],
    [maxX, minZ],
    [minX, maxZ],
    [maxX, maxZ],
    [ox, oz],
  ]) {
    const gy = sampleY(sx, sz);
    if (gy < minGroundY) minGroundY = gy;
  }
  const baseY = Number((minGroundY - 0.08).toFixed(3));
  const floorTopY = Number((baseY + foundationH - 0.03).toFixed(3));

  const rawPieces: PlayerBuiltPiece[] = [];
  let seq = 0;
  const addPiece = (
    pieceId: CottagePieceId,
    x: number,
    y: number,
    z: number,
    rotationDeg: number,
    material: BuildingMaterialId,
    role: 'foundation' | 'stoneWall' | 'plasterWall' | 'timber' | 'door' | 'roof' | 'interior',
    scale = 1,
    customDimensions?: { width: number; height: number; length: number },
    isUpperStory = false
  ) => {
    seq++;
    rawPieces.push({
      id: `ai_bldg_${seed}_${seq}`,
      pieceId,
      worldPos: [Number(x.toFixed(3)), Number(y.toFixed(3)), Number(z.toFixed(3))],
      rotationDeg,
      scale,
      material,
      stylePackId,
      variantSeed: ((seed + seq * 37) % 997) + 1,
      placedAt: Date.now(),
      ...(customDimensions ? { customDimensions } : {}),
      ...(isUpperStory ? { isUpperStory: true } : {}),
      surfaceTreatment: makeTreatment(role, weathering, mossiness, seed + seq * 19),
    });
  };

  // Helper to stack a multi-tier round turret cleanly (each tier 3.1m * radiusScale!)
  const buildTower = (
    tx: number,
    tz: number,
    radiusScale: number,
    stories: number,
    roofStyle: AiBuildingTowerSpec['roofStyle'],
    mat: BuildingMaterialId
  ) => {
    const tierH = turretH * radiusScale;
    let topY = baseY;
    for (let s = 0; s < stories; s++) {
      const ty = Number((baseY + s * (tierH - 0.08)).toFixed(3));
      addPiece('cottageTurret', tx, ty, tz, s * 45, mat, 'stoneWall', radiusScale, undefined, s > 0);
      topY = ty + tierH - 0.05;
    }
    if (roofStyle !== 'none') {
      const rMat: BuildingMaterialId = roofStyle === 'conicalThatch' ? 'mossyThatch' : 'blueScallopSlate';
      addPiece('conicalTurretRoof', tx, topY, tz, 0, rMat, 'roof', radiusScale);
    }
  };

  // --- 1) BUILD ALL COMPOSABLE WINGS ---
  for (const wing of blueprint.wings) {
    const wx0 = ox + (wing.offsetX ?? 0);
    const wz0 = oz + (wing.offsetZ ?? 0);
    const cols = wing.widthTiles;
    const rows = wing.depthTiles;
    const halfW = (cols * tile) * 0.5;
    const halfD = (rows * tile) * 0.5;

    const isStone = wing.wallStyle === 'stone' || wing.wallStyle === 'brick';
    const wMat: BuildingMaterialId =
      craft.wallMaterial ??
      (wing.wallStyle === 'stone'
        ? 'mossyFieldstone'
        : wing.wallStyle === 'brick'
          ? 'masonryBrick'
          : wing.wallStyle === 'logs'
            ? 'roundLogs'
            : 'wattlePlaster');
    const wallPiece: CottagePieceId =
      wing.wallStyle === 'stone'
        ? 'ashlarBankWall'
        : wing.wallStyle === 'logs'
          ? 'cottageWall'
          : 'crossbeamTimberWall';
    const wallH = COTTAGE_PIECE_BY_ID[wallPiece].footprint[1];
    const wallRole = isStone ? 'stoneWall' : 'plasterWall';

    // Foundation tiles for this wing
    for (let cx = 0; cx < cols; cx++) {
      for (let cz = 0; cz < rows; cz++) {
        addPiece(
          'cottageFoundation',
          wx0 + (cx - (cols - 1) * 0.5) * tile,
          baseY,
          wz0 + (cz - (rows - 1) * 0.5) * tile,
          0,
          foundationMat,
          'foundation'
        );
      }
    }

    // Multi-story enclosed perimeter walls!
    // Ground floor uses full 2.82m clearance when a doorway is present so 2nd-story walls NEVER slice the door arch!
    const doorClearH = wing.doorSide !== 'none' ? COTTAGE_PIECE_BY_ID.archedDoorway.footprint[1] : wallH;
    let currentStoryY = floorTopY;
    let topWallY = floorTopY;
    for (let st = 0; st < wing.stories; st++) {
      const sy = Number(currentStoryY.toFixed(3));
      const isGround = st === 0;
      const storyH = isGround ? Math.max(wallH, doorClearH) : wallH;
      const wallDims =
        storyH > wallH + 0.05
          ? { width: tile, height: storyH, length: 0.46 }
          : undefined;

      // Front (+Z) & Back (-Z) walls
      for (let cx = 0; cx < cols; cx++) {
        const px = wx0 + (cx - (cols - 1) * 0.5) * tile;
        const isCenter = cx === Math.floor(cols / 2);

        // Front wall
        if (isGround && wing.doorSide === 'front' && isCenter) {
          addPiece(
            wing.doorStyle === 'hobbit' ? 'hobbitDoor' : 'archedDoorway',
            px,
            sy,
            wz0 + halfD,
            0,
            wMat,
            'door'
          );
          addPiece('stonePorchSteps', px, baseY, wz0 + halfD + 0.92, 0, 'hewnStone', 'foundation');
          if (wing.hasPorch && !isStone) {
            addPiece('timberPorchShelter', px, sy, wz0 + halfD + 0.95, 0, 'timberPlank', 'timber');
          }
          addPiece('cottageLantern', px + 0.88, sy + 1.85, wz0 + halfD + 0.24, 0, 'rustedIron', 'timber');
        } else {
          const useWindow = isCenter || cx % 2 === 0;
          addPiece(
            useWindow ? (isStone ? 'archedWindowWall' : 'shutteredWindowWall') : wallPiece,
            px,
            sy,
            wz0 + halfD,
            0,
            wMat,
            wallRole,
            1,
            wallDims,
            !isGround
          );
          if (useWindow && !isStone && isGround) {
            addPiece('windowFlowerBox', px, sy + 0.62, wz0 + halfD + 0.24, 0, 'timberPlank', 'timber');
          }
        }

        // Back wall
        addPiece(
          !isGround && isCenter ? 'archedWindowWall' : wallPiece,
          px,
          sy,
          wz0 - halfD,
          180,
          wMat,
          wallRole,
          1,
          wallDims,
          !isGround
        );
      }

      // Left (-X) & Right (+X) walls
      for (let cz = 0; cz < rows; cz++) {
        const pz = wz0 + (cz - (rows - 1) * 0.5) * tile;
        const useWin = cz === Math.floor(rows / 2);
        addPiece(
          useWin ? 'archedWindowWall' : wallPiece,
          wx0 - halfW,
          sy,
          pz,
          -90,
          wMat,
          wallRole,
          1,
          wallDims,
          !isGround
        );
        addPiece(
          useWin ? (isStone ? 'archedWindowWall' : 'pictureBayWindowWall') : wallPiece,
          wx0 + halfW,
          sy,
          pz,
          90,
          wMat,
          wallRole,
          1,
          wallDims,
          !isGround
        );
      }

      // Corner quoins or timber posts per story
      for (const [cx, cz, rot] of [
        [wx0 - halfW, wz0 + halfD, 0],
        [wx0 + halfW, wz0 + halfD, 90],
        [wx0 + halfW, wz0 - halfD, 180],
        [wx0 - halfW, wz0 - halfD, -90],
      ] as [number, number, number][]) {
        addPiece(
          isStone ? 'stoneCornerQuoin' : 'timberBeamPost',
          cx,
          sy,
          cz,
          rot,
          isStone ? 'hewnStone' : 'timberPlank',
          isStone ? 'stoneWall' : 'timber'
        );
      }

      topWallY = Number((sy + storyH - 0.04).toFixed(3));
      currentStoryY = topWallY;
    }

    // Single unified non-overlapping roof with solid gable-end infill!
    if (wing.roofStyle !== 'none') {
      const roofPiece: CottagePieceId =
        wing.roofStyle === 'gableThatch' ? 'mossyThatchRoof' : 'scallopedSlateRoof';
      const rMat: BuildingMaterialId =
        craft.roofMaterial ??
        (wing.roofStyle === 'gableThatch'
          ? 'mossyThatch'
          : wing.roofStyle === 'gableClay'
            ? 'clayTile'
            : wing.roofStyle === 'gableShingle'
              ? 'cedarShingle'
              : 'blueScallopSlate');
      const roofW = Number((rows * tile + 0.78).toFixed(2));
      const roofL = Number((cols * tile + 0.78).toFixed(2));
      const roofH = Number(Math.min(4.2, Math.max(1.75, rows * 0.52 + 0.65)).toFixed(2));
      addPiece(roofPiece, wx0, topWallY, wz0, 90, rMat, 'roof', 1.0, {
        width: roofW,
        height: roofH,
        length: roofL,
      });
    }

    if (wing.hasChimney) {
      addPiece('stoneChimney', wx0 - halfW + 0.85, topWallY + 0.05, wz0 - halfD + 0.65, 0, 'mossyFieldstone', 'stoneWall');
    }

    // Interior partition walls (dividing a multi-room wing into distinct rooms with an interior doorway!)
    for (const part of wing.interiorPartitions ?? []) {
      if (part.axis === 'z') {
        const divX = wx0 + part.offset;
        const midRow = Math.floor(rows / 2);
        for (let cz = 0; cz < rows; cz++) {
          const pz = wz0 + (cz - (rows - 1) * 0.5) * tile;
          const isDoorSlot = part.hasDoorway !== false && cz === midRow;
          addPiece(
            isDoorSlot ? 'archedDoorway' : 'cottageWall',
            divX,
            floorTopY,
            pz,
            90,
            wMat,
            isDoorSlot ? 'door' : wallRole,
            1,
            isDoorSlot ? undefined : { width: tile, height: Math.max(wallH, doorClearH), length: 0.42 },
            true
          );
        }
        // Furnish both separated rooms cleanly (left bedroom & right bedroom)
        if (wing.widthTiles >= 4) {
          addPiece('quiltBed', wx0 - halfW + 1.05, floorTopY, wz0 - halfD + 1.05, 90, 'timberPlank', 'interior');
          addPiece('quiltBed', wx0 + halfW - 1.05, floorTopY, wz0 - halfD + 1.05, -90, 'timberPlank', 'interior');
        }
      }
    }

    // Spatially aware interior furnishing clear of front doorway!
    if (wing.interiorRoom && wing.interiorRoom !== 'none') {
      addPiece('wovenRug', wx0, floorTopY + 0.02, wz0 - 0.25, 0, 'timberPlank', 'interior');
      addPiece('stoneHearth', wx0 - halfW + 0.95, floorTopY, wz0 - halfD + 0.65, 0, 'mossyFieldstone', 'interior');
      if (wing.interiorRoom === 'tavern') {
        addPiece('tavernBarCounter', wx0 + halfW - 1.15, floorTopY, wz0 - halfD + 0.95, 0, 'timberPlank', 'interior');
        addPiece('cottageTable', wx0 - 0.7, floorTopY, wz0 - 0.1, 12, 'timberPlank', 'interior');
      } else if (wing.interiorRoom === 'bakery') {
        addPiece('bakeryBrickOven', wx0 + halfW - 1.0, floorTopY, wz0 - halfD + 0.8, 0, 'masonryBrick', 'interior');
        addPiece('bakeryDisplayRack', wx0 - 0.8, floorTopY, wz0 - 0.2, 0, 'timberPlank', 'interior');
      } else if (wing.interiorRoom === 'blacksmith' || wing.interiorRoom === 'armory') {
        addPiece('blacksmithForge', wx0 + halfW - 1.05, floorTopY, wz0 - halfD + 0.85, 0, 'dryStackStone', 'interior');
        addPiece('weaponToolRack', wx0 - halfW + 0.65, floorTopY, wz0 - 0.2, 90, 'timberPlank', 'interior');
      } else if (wing.interiorRoom === 'apothecary') {
        addPiece('apothecaryPotionShelf', wx0 + halfW - 0.9, floorTopY, wz0 - halfD + 0.55, 0, 'timberPlank', 'interior');
        addPiece('hangingHerbBundles', wx0, floorTopY + 1.95, wz0 - 0.4, 0, 'weatheredSlats', 'interior');
      } else if (wing.interiorRoom === 'library') {
        addPiece('bookshelf', wx0, floorTopY, wz0 - halfD + 0.48, 0, 'timberPlank', 'interior');
        addPiece('bookshelf', wx0 + halfW - 0.5, floorTopY, wz0 - 0.2, -90, 'timberPlank', 'interior');
        addPiece('cottageTable', wx0, floorTopY, wz0 - 0.35, 0, 'timberPlank', 'interior');
      } else if (wing.interiorRoom === 'throneHall') {
        addPiece('cottageTable', wx0, floorTopY, wz0 - halfD + 1.4, 0, 'timberPlank', 'interior', 1.25);
        addPiece('weaponToolRack', wx0 + halfW - 0.55, floorTopY, wz0 - 0.2, -90, 'timberPlank', 'interior');
        addPiece('bookshelf', wx0 - halfW + 0.55, floorTopY, wz0 - 0.2, 90, 'timberPlank', 'interior');
      } else {
        addPiece('quiltBed', wx0 + halfW - 1.05, floorTopY, wz0 - halfD + 0.95, -90, 'timberPlank', 'interior');
        addPiece('bookshelf', wx0, floorTopY, wz0 - halfD + 0.48, 0, 'timberPlank', 'interior');
      }
    }
  }

  // --- 2) BUILD STANDALONE / FLANKING TOWERS ---
  const wantTurretDoor = Boolean(
    approvedChecklistText && /\b(door into turret|turret door|tower door|turret entrance)\b/i.test(approvedChecklistText)
  );
  (blueprint.towers ?? []).forEach((tw, twIdx) => {
    const tx = ox + tw.offsetX;
    const tz = oz + tw.offsetZ;
    const rScale = tw.radiusScale ?? 1.3;
    buildTower(
      tx,
      tz,
      rScale,
      tw.stories,
      tw.roofStyle ?? 'conicalSlate',
      tw.material ?? craft.wallMaterial ?? 'mossyFieldstone'
    );
    // If the approved checklist requested a door into the turret, place an arched wooden doorway on its front face!
    if (wantTurretDoor && twIdx === 0) {
      addPiece(
        'archedDoorway',
        tx,
        floorTopY,
        tz + rScale * 1.12,
        0,
        tw.material ?? craft.wallMaterial ?? 'mossyFieldstone',
        'door',
        0.92
      );
    }
  });

  // --- 2B) UNIVERSAL SPATIAL PRIMITIVES: SPIRAL/STRAIGHT STAIRS, RUNNERS, UNDERGROUND CHAMBERS & CUSTOM 3D PROPS ---
  const maxWingStories = blueprint.wings.reduce((m, w) => Math.max(m, w.stories), 1);
  const hasTowers = (blueprint.towers?.length ?? 0) > 0;
  const hasUnderground = (blueprint.undergroundChambers?.length ?? 0) > 0;
  for (const st of blueprint.stairs ?? []) {
    // Never spawn stray stairs/handrails in a 1-story building with no towers or underground rooms!
    if (maxWingStories < 2 && !hasTowers && !hasUnderground) continue;
    seq++;
    rawPieces.push({
      id: `ai_bldg_${seed}_stair_${seq}`,
      pieceId: 'parametricStairs',
      worldPos: [
        Number((ox + st.offsetX).toFixed(3)),
        Number((floorTopY + (st.baseYOffset ?? 0)).toFixed(3)),
        Number((oz + st.offsetZ).toFixed(3)),
      ],
      rotationDeg: st.rotationDeg ?? 0,
      scale: 1,
      material: st.material ?? 'hewnStone',
      stylePackId,
      variantSeed: ((seed + seq * 29) % 997) + 1,
      placedAt: Date.now(),
      customDimensions: {
        width: st.width ?? 1.45,
        height: st.rise,
        length: st.length ?? 3.8,
      },
      stairConfig: {
        style: st.style,
        rise: st.rise,
        radius: st.radius ?? 1.15,
        width: st.width ?? 1.45,
      },
      surfaceTreatment: makeTreatment('stoneWall', weathering, mossiness, seed + seq * 13),
    });
  }

  for (const rn of blueprint.runners ?? []) {
    seq++;
    rawPieces.push({
      id: `ai_bldg_${seed}_runner_${seq}`,
      pieceId: 'carpetRunner',
      worldPos: [
        Number((ox + rn.offsetX).toFixed(3)),
        Number((floorTopY + (rn.yOffset ?? 0.02)).toFixed(3)),
        Number((oz + rn.offsetZ).toFixed(3)),
      ],
      rotationDeg: rn.rotationDeg ?? 0,
      scale: 1,
      material: 'timberPlank',
      stylePackId,
      variantSeed: ((seed + seq * 23) % 997) + 1,
      placedAt: Date.now(),
      customColorHex: rn.colorHex ?? '#9B1B2B',
      customAccentHex: rn.trimHex ?? '#D9A441',
      customDimensions: {
        width: rn.width,
        height: 0.05,
        length: rn.length,
      },
    });
  }

  for (const ug of blueprint.undergroundChambers ?? []) {
    const ux0 = ox + ug.offsetX;
    const uz0 = oz + ug.offsetZ;
    const ugFloorY = Number((floorTopY - (ug.depthBelowFloor ?? 3.2)).toFixed(3));
    const uHW = (ug.widthTiles * tile) * 0.5;
    const uHD = (ug.depthTiles * tile) * 0.5;
    const uMat = ug.wallMaterial ?? 'dryStackStone';
    for (let cx = 0; cx < ug.widthTiles; cx++) {
      for (let cz = 0; cz < ug.depthTiles; cz++) {
        addPiece(
          'cottageFoundation',
          ux0 + (cx - (ug.widthTiles - 1) * 0.5) * tile,
          ugFloorY - 0.32,
          uz0 + (cz - (ug.depthTiles - 1) * 0.5) * tile,
          0,
          uMat,
          'foundation'
        );
      }
      const px = ux0 + (cx - (ug.widthTiles - 1) * 0.5) * tile;
      addPiece('ashlarBankWall', px, ugFloorY, uz0 - uHD, 180, uMat, 'stoneWall', 1, undefined, true);
      addPiece('ashlarBankWall', px, ugFloorY, uz0 + uHD, 0, uMat, 'stoneWall', 1, undefined, true);
    }
    for (let cz = 0; cz < ug.depthTiles; cz++) {
      const pz = uz0 + (cz - (ug.depthTiles - 1) * 0.5) * tile;
      addPiece('ashlarBankWall', ux0 - uHW, ugFloorY, pz, -90, uMat, 'stoneWall', 1, undefined, true);
      addPiece('ashlarBankWall', ux0 + uHW, ugFloorY, pz, 90, uMat, 'stoneWall', 1, undefined, true);
    }
    // Warm dungeon wall lanterns
    addPiece('cottageLantern', ux0 - uHW + 0.35, ugFloorY + 1.8, uz0, 90, 'rustedIron', 'timber');
    addPiece('cottageLantern', ux0 + uHW - 0.35, ugFloorY + 1.8, uz0, -90, 'rustedIron', 'timber');
    if (ug.includeStairs !== false) {
      seq++;
      rawPieces.push({
        id: `ai_bldg_${seed}_ugstair_${seq}`,
        pieceId: 'parametricStairs',
        worldPos: [Number(ux0.toFixed(3)), ugFloorY, Number((uz0 + uHD - 1.5).toFixed(3))],
        rotationDeg: 0,
        scale: 1,
        material: 'hewnStone',
        stylePackId,
        variantSeed: ((seed + seq * 31) % 997) + 1,
        placedAt: Date.now(),
        customDimensions: { width: 1.5, height: ug.depthBelowFloor ?? 3.2, length: 3.6 },
        stairConfig: { style: 'straight', rise: ug.depthBelowFloor ?? 3.2, width: 1.5 },
      });
    }
  }

  for (const cp of blueprint.customProps ?? []) {
    if (!cp.parts || cp.parts.length === 0) continue;
    seq++;
    rawPieces.push({
      id: `ai_bldg_${seed}_prop_${seq}`,
      pieceId: 'customCraftedProp',
      worldPos: [
        Number((ox + cp.offsetX).toFixed(3)),
        Number((floorTopY + (cp.yOffset ?? 0)).toFixed(3)),
        Number((oz + cp.offsetZ).toFixed(3)),
      ],
      rotationDeg: cp.rotationDeg ?? 0,
      scale: 1,
      material: 'timberPlank',
      stylePackId,
      variantSeed: ((seed + seq * 41) % 997) + 1,
      placedAt: Date.now(),
      customPropParts: cp.parts,
    });
  }

  // --- 3) BUILD ENCLOSED COURTYARD, CURTAIN WALLS, GATEHOUSE & CORNER TOWERS ---
  let frontGateZ = maxZ;
  if (cy?.enabled) {
    const cyCols = cy.widthTiles ?? 11;
    const cyRows = cy.depthTiles ?? 11;
    const cyHW = (cyCols * tile) * 0.5;
    const cyHD = (cyRows * tile) * 0.5;
    frontGateZ = oz + cyHD;
    const curtainMat: BuildingMaterialId = craft.wallMaterial ?? 'mossyFieldstone';
    const curtainH = COTTAGE_PIECE_BY_ID.ashlarBankWall.footprint[1];
    const wallStories = cy.wallStories ?? 2;

    if (cy.paving) {
      // Cobblestone courtyard paving leading from gatehouse to main keep
      for (let gz = -cyHD + 2.0; gz <= cyHD - 1.5; gz += 3.6) {
        addPiece('cobbleRoadPatch', ox, baseY + 0.04, oz + gz, 0, 'randomCobble', 'foundation', 1.1);
      }
    }

    if (cy.perimeterWalls) {
      for (let st = 0; st < wallStories; st++) {
        const wy = Number((baseY + st * (curtainH - 0.04)).toFixed(3));
        // Front curtain wall (+Z): leave full-height clear opening for the grand arched wooden gatehouse door!
        for (let cx = 0; cx < cyCols; cx++) {
          const px = ox + (cx - (cyCols - 1) * 0.5) * tile;
          const isGateOpening = Math.abs(px - ox) < 2.2;
          if (isGateOpening) continue;
          addPiece('ashlarBankWall', px, wy, oz + cyHD, 0, curtainMat, 'stoneWall', 1, undefined, st > 0);
        }
        // Back curtain wall (-Z)
        for (let cx = 0; cx < cyCols; cx++) {
          const px = ox + (cx - (cyCols - 1) * 0.5) * tile;
          addPiece('ashlarBankWall', px, wy, oz - cyHD, 180, curtainMat, 'stoneWall', 1, undefined, st > 0);
        }
        // Left & Right curtain walls
        for (let cz = 0; cz < cyRows; cz++) {
          const pz = oz + (cz - (cyRows - 1) * 0.5) * tile;
          addPiece('ashlarBankWall', ox - cyHW, wy, pz, -90, curtainMat, 'stoneWall', 1, undefined, st > 0);
          addPiece('ashlarBankWall', ox + cyHW, wy, pz, 90, curtainMat, 'stoneWall', 1, undefined, st > 0);
        }
      }
    }

    if (cy.gatehouse) {
      // Grand, tall all-wood arched castle gatehouse door (scale 1.45 -> ~2.9m wide x ~4.1m tall!)
      // Replaces villageEntranceArch so there is NEVER a "Hanklin Village" sign or stone barrier!
      addPiece('archedDoorway', ox, baseY + 0.04, oz + cyHD, 0, curtainMat, 'door', 1.45);
      // Flanking gatehouse turrets spaced cleanly outside the grand arched wooden gate
      for (const sideX of [-1, 1]) {
        buildTower(
          ox + sideX * 3.15,
          oz + cyHD + 0.1,
          1.22,
          Math.max(2, (cy.towerStories ?? 3) - 1),
          'conicalSlate',
          curtainMat
        );
      }
    }

    if (cy.cornerTowers) {
      const tStories = cy.towerStories ?? 3;
      for (const [sx, sz] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ]) {
        buildTower(ox + sx * cyHW, oz + sz * cyHD, 1.38, tStories, 'conicalSlate', curtainMat);
      }
    }

    if (cy.fountain) {
      addPiece('townSquareFountain', ox, baseY + 0.05, oz + cyHD * 0.36, 0, 'hewnStone', 'foundation');
    }
    if (cy.well) {
      addPiece('stoneWell', ox - cyHW * 0.45, baseY + 0.05, oz + cyHD * 0.35, 0, 'mossyFieldstone', 'foundation');
    }
    if (cy.marketCart) {
      addPiece('coveredMarketCart', ox + cyHW * 0.45, baseY + 0.05, oz + cyHD * 0.38, -25, 'timberPlank', 'timber');
    }
    if (cy.greatOak) {
      addPiece('greatVillageOak', ox + cyHW * 0.55, baseY, oz - cyHD * 0.35, 0, 'timberPlank', 'timber');
    }
  }

  // --- 4) EXTERIOR STORYTELLING PROPS ---
  const extProps = new Set(blueprint.site?.exteriorProps ?? []);
  if (extProps.has('ivy')) {
    addPiece('climbingIvyDrape', maxX + 0.14, floorTopY + 1.0, oz - 1.2, 90, 'mossyThatch', 'roof');
  }
  if (extProps.has('well') && !cy?.well) {
    addPiece('stoneWell', maxX + 2.8, baseY, oz + 1.2, 0, 'mossyFieldstone', 'foundation');
  }
  if (extProps.has('marketCart') && !cy?.marketCart) {
    addPiece('coveredMarketCart', minX - 2.8, baseY, oz + 2.0, 20, 'timberPlank', 'timber');
  }
  if (extProps.has('hitchingPost')) {
    addPiece('horseHitchingArea', maxX + 2.6, baseY, oz + 3.2, 0, 'timberPlank', 'timber');
  }
  if (extProps.has('noticeBoard')) {
    addPiece('roofedNoticeBoard', minX - 2.4, baseY, frontGateZ + 1.4, 15, 'timberPlank', 'timber');
  }
  if (craft.guildSign && craft.guildSign !== 'none') {
    const signId = `sign${craft.guildSign.charAt(0).toUpperCase()}${craft.guildSign.slice(1)}` as CottagePieceId;
    if (COTTAGE_PIECE_BY_ID[signId]) {
      addPiece(signId, maxX + 0.25, floorTopY + 1.9, oz + 1.0, 90, 'timberPlank', 'timber');
    }
  }

  // --- 5) REAL TERRAIN MOAT CARVING & DRAWBRIDGE / BRIDGE SPANNING THE MOAT ---
  let nextTerrain: TerrainData | undefined = undefined;
  let moatCarved = false;
  let bridgePlaced = false;

  const moatSpec = blueprint.site?.moat;
  const moatMargin = moatSpec?.margin ?? 4.6;
  const moatWidth = moatSpec?.width ?? 3.4;
  const moatDepth = moatSpec?.depth ?? 2.2;

  if (moatSpec?.enabled && terrain) {
    const halfSpanX = Math.max(ox - minX, maxX - ox) + moatMargin;
    const halfSpanZ = Math.max(oz - minZ, maxZ - oz) + moatMargin;
    nextTerrain = carveMoatAroundFootprint(
      terrain,
      ox,
      oz,
      halfSpanX,
      halfSpanZ,
      moatWidth,
      moatDepth,
      seed
    );
    moatCarved = true;
  } else if (
    !moatSpec?.enabled &&
    terrain &&
    (terrain.paintedWaterStrokes ?? []).some((s) => s.id.startsWith('ai_moat_'))
  ) {
    // Clean up any leftover AI moat from a previous castle build (restoring terrain heights cleanly!)
    const remaining = (terrain.paintedWaterStrokes ?? []).filter((s) => !s.id.startsWith('ai_moat_'));
    nextTerrain =
      remaining.length === 0
        ? clearAllPaintedWater(terrain)
        : rebuildPaintedWaterOnTerrain({
            ...terrain,
            paintedWaterStrokes: remaining,
          });
  }

  const bridgeSpec = blueprint.site?.bridge;
  if (bridgeSpec?.enabled || moatSpec?.enabled) {
    const style = bridgeSpec?.style ?? 'drawbridge';
    const bridgePieceId: CottagePieceId =
      style === 'drawbridge'
        ? 'timberFootbridge'
        : (style as CottagePieceId);
    const bridgeLen = bridgeSpec?.length ?? Number((moatWidth * 2.2 + 3.6).toFixed(2));
    const bridgeW = bridgeSpec?.width ?? 3.8;
    const bridgeCenterZ = frontGateZ + (moatSpec?.enabled ? moatMargin : bridgeLen * 0.5 + 0.6);
    const bridgeY = Math.max(IslandTerrain.waterLevel + 0.35, baseY + 0.05);
    const bridgeMat: BuildingMaterialId =
      bridgePieceId === 'stoneArchBridge'
        ? 'mossyFieldstone'
        : bridgePieceId === 'coveredWoodBridge'
          ? 'cedarShingle'
          : bridgePieceId === 'ropeSlatBridge'
            ? 'weatheredSlats'
            : 'timberPlank';

    addPiece(bridgePieceId, ox, bridgeY, bridgeCenterZ, 0, bridgeMat, 'timber', 1.0, {
      width: bridgeW,
      height: bridgePieceId === 'stoneArchBridge' ? 2.4 : 1.8,
      length: bridgeLen,
    });
    bridgePlaced = true;
  }

  // --- 6) MANDATORY STRUCTURAL VALIDATION & REPAIR PASS ---
  const postSampleY = nextTerrain
    ? (x: number, z: number) => sampleTerrainHeight(nextTerrain!, x, z)
    : sampleY;
  const validation = validateAndRepairBuilding(rawPieces, postSampleY);

  const summaryParts = [
    `${blueprint.name} (${validation.pieces.length} pieces)`,
    moatCarved ? 'water moat carved' : null,
    bridgePlaced ? `${bridgeSpec?.style ?? 'drawbridge'} spanned` : null,
    cy?.enabled ? 'enclosed courtyard & towers' : null,
  ].filter(Boolean);

  return {
    pieces: validation.pieces,
    nextTerrain,
    moatCarved,
    bridgePlaced,
    blueprint,
    stages: [
      '1. Compiled LLM Architectural Blueprint at true hero scale',
      '2. Grounded 2.0m foundations & multi-story enclosed walls',
      '3. Box3-snapped unified roofs, gable infill & multi-tier towers',
      moatCarved ? '4. Carved terrain water moat & spanned drawbridge/bridge' : '4. Sanitized OpeningClearanceVolumes',
      '5. Furnished interior rooms & exterior props clear of doorways',
      '6. Applied organic wood grain, stone bevels & living weathering',
    ],
    summary: summaryParts.join(' • '),
    archetypeLabel: blueprint.name,
    validation,
  };
}

/**
 * Offline / Fallback blueprint generator (ONLY used when no LLM API is configured or in unit tests).
 * Generates a full-scale AiBuildingBlueprint from a prompt and runs compileAiBuildingBlueprint().
 */
export function buildHandcraftedStructureFromPrompt(
  prompt: string,
  origin: [number, number, number],
  sampleTerrainY?: (x: number, z: number) => number,
  terrain?: TerrainData | null
): BuildingMakerAiBuildResult {
  const lower = (prompt || 'Cozy weathered woodland cottage').toLowerCase();
  const isCastle = /\b(castle|keep|fortress|citadel)\b/.test(lower);
  const isTavern = /\b(tavern|inn|pub|alehouse)\b/.test(lower);
  const isBakery = /\b(bakery|baker|bread)\b/.test(lower);
  const isBlacksmith = /\b(blacksmith|forge|smithy)\b/.test(lower);
  const isApothecary = /\b(apothecary|alchemist|potion|wizard)\b/.test(lower);
  const wantMoat = /\b(moat|water ring|trench)\b/.test(lower);
  const wantDrawbridge = /\b(drawbridge|bridge)\b/.test(lower) || wantMoat;
  const wantCourtyard = /\b(courtyard|walls|fortress|castle|keep|gatehouse)\b/.test(lower);
  const wantHobbit = /\b(hobbit|round door)\b/.test(lower);

  const blueprint: AiBuildingBlueprint = isCastle
    ? {
        name: 'Grand Stone Castle & Keep',
        summary: 'Hero-scale 3-story stone keep with enclosed courtyard, gatehouse, towering corner turrets, and optional moat & drawbridge.',
        archetype: 'castle',
        wings: [
          {
            id: 'main_keep',
            role: 'mainKeep',
            offsetX: 0,
            offsetZ: -3,
            widthTiles: 6,
            depthTiles: 4,
            stories: 3,
            wallStyle: 'stone',
            roofStyle: 'gableSlate',
            doorSide: 'front',
            doorStyle: 'arched',
            hasPorch: false,
            hasChimney: true,
            interiorRoom: 'throneHall',
          },
        ],
        towers: [
          { id: 'keep_nw', offsetX: -6.2, offsetZ: -7.0, radiusScale: 1.35, stories: 3, roofStyle: 'conicalSlate' },
          { id: 'keep_ne', offsetX: 6.2, offsetZ: -7.0, radiusScale: 1.35, stories: 3, roofStyle: 'conicalSlate' },
        ],
        site: {
          courtyard: {
            enabled: wantCourtyard,
            widthTiles: 11,
            depthTiles: 11,
            perimeterWalls: true,
            wallStories: 2,
            gatehouse: true,
            cornerTowers: true,
            towerStories: 3,
            paving: true,
            fountain: true,
          },
          moat: { enabled: wantMoat, width: 3.5, depth: 2.2, margin: 4.8 },
          bridge: { enabled: wantDrawbridge, style: 'drawbridge', width: 3.8 },
          exteriorProps: ['lanterns', 'ivy'],
        },
        craftsmanship: {
          stylePack: 'storybookStone',
          wallMaterial: 'mossyFieldstone',
          roofMaterial: 'blueScallopSlate',
          foundationMaterial: 'hewnStone',
          weathering: 0.72,
          mossiness: 0.58,
        },
      }
    : {
        name: isTavern
          ? 'Timber-Framed Woodland Tavern'
          : isBakery
            ? 'Artisan Hearth Bakery'
            : isBlacksmith
              ? 'Stone & Iron Blacksmith Forge'
              : isApothecary
                ? 'Herb & Potion Apothecary'
                : 'Handcrafted Woodland Cottage',
        summary: `Handcrafted structure built from "${prompt}".`,
        archetype: isTavern ? 'tavern' : isBakery ? 'bakery' : isBlacksmith ? 'blacksmith' : isApothecary ? 'apothecary' : 'cottage',
        wings: [
          {
            id: 'main_hall',
            role: isTavern ? 'hall' : 'cottage',
            offsetX: 0,
            offsetZ: 0,
            widthTiles: isTavern ? 5 : 4,
            depthTiles: isTavern ? 4 : 3,
            stories: isTavern ? 2 : 1,
            wallStyle: isBlacksmith ? 'stone' : 'timberPlaster',
            roofStyle: isTavern ? 'gableShingle' : isBakery ? 'gableClay' : 'gableThatch',
            doorSide: 'front',
            doorStyle: wantHobbit ? 'hobbit' : 'arched',
            hasPorch: !isBlacksmith,
            hasChimney: true,
            interiorRoom: isTavern
              ? 'tavern'
              : isBakery
                ? 'bakery'
                : isBlacksmith
                  ? 'blacksmith'
                  : isApothecary
                    ? 'apothecary'
                    : 'hearthRoom',
          },
        ],
        site: {
          moat: { enabled: wantMoat, width: 3.0, depth: 1.8, margin: 4.0 },
          bridge: { enabled: wantDrawbridge, style: 'timberFootbridge', width: 3.2 },
          exteriorProps: ['lanterns', 'ivy', 'flowerBoxes'],
        },
        craftsmanship: {
          stylePack: isTavern || isBlacksmith ? 'timberLodge' : 'woodlandCottage',
          weathering: 0.58,
          mossiness: 0.45,
          guildSign: isTavern
            ? 'tavern'
            : isBakery
              ? 'bakery'
              : isBlacksmith
                ? 'blacksmith'
                : isApothecary
                  ? 'apothecary'
                  : 'none',
        },
      };

  return compileAiBuildingBlueprint(blueprint, origin, terrain ?? null, sampleTerrainY);
}

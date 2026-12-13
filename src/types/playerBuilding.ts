import type { BuildingMaterialId } from './maker/assets';

export type PlayerBuildingEconomyMode = 'freeBuild' | 'gatherResources';

export type BuildingStylePackId = 'woodlandCottage' | 'storybookStone' | 'timberLodge';

export interface PlayerBuildingConfig {
  enabled: boolean;
  economyMode: PlayerBuildingEconomyMode;
  starterPouch: boolean;
  livingVillagers: boolean;
  defaultStylePack: BuildingStylePackId;
}

export function defaultPlayerBuildingConfig(): PlayerBuildingConfig {
  return {
    enabled: true,
    economyMode: 'freeBuild',
    starterPouch: true,
    livingVillagers: true,
    defaultStylePack: 'woodlandCottage',
  };
}

export type CottagePieceCategory =
  | 'structure'
  | 'elements'
  | 'roofs'
  | 'porch'
  | 'yard'
  | 'village'
  | 'interior';

export type CottageSnapKind =
  | 'foundation'
  | 'wall'
  | 'wallElement'
  | 'roof'
  | 'turret'
  | 'turretRoof'
  | 'porch'
  | 'wallAccent'
  | 'fence'
  | 'groundDecor'
  | 'interior';

export type CottagePieceId =
  // Structure
  | 'cottageFoundation'
  | 'cottageWall'
  | 'cottageHalfWall'
  | 'cottageLoftWindow'
  | 'crossbeamTimberWall'
  | 'jettedUpperWall'
  | 'ashlarBankWall'
  | 'cottageTurret'
  | 'archedWindowWall'
  | 'pictureBayWindowWall'
  | 'roundWindowWall'
  | 'shutteredWindowWall'
  | 'archedDoorway'
  | 'hobbitDoor'
  | 'timberBeamPost'
  // Roofs
  | 'mossyThatchRoof'
  | 'scallopedSlateRoof'
  | 'cottageGable'
  | 'eyebrowDormer'
  | 'roofGableWindow'
  | 'conicalTurretRoof'
  | 'stoneChimney'
  // Porch & Trim
  | 'timberPorchShelter'
  | 'stonePorchSteps'
  | 'windowFlowerBox'
  | 'climbingIvyDrape'
  | 'cottageLantern'
  | 'streetLampPost'
  // Architectural Elements (all styles)
  | 'wallBeamHorizontal'
  | 'wallBeamVertical'
  | 'wallBeamDiagonal'
  | 'wallBeamXBrace'
  | 'curvedKneeBrace'
  | 'stoneCornerQuoin'
  | 'stoneWindowArch'
  | 'windowLedgeSill'
  | 'shuttersPairElement'
  | 'scallopedEaveTrim'
  | 'ironWallStrap'
  | 'logEndBracket'
  | 'roofRidgeFinial'
  // Yard & Fence
  | 'organicPicketFence'
  | 'picketGardenGate'
  | 'rusticTimberFence'
  | 'rusticTimberGate'
  | 'steppingStonePath'
  | 'cobbleRoadPatch'
  | 'wildflowerBed'
  | 'woodlandHedge'
  | 'gardenBench'
  | 'stoneWell'
  // Village Landmarks, Bridges, Mill, Silo & Guild Signs
  | 'villageEntranceArch'
  | 'roofedNoticeBoard'
  | 'townSquareFountain'
  | 'greatVillageOak'
  | 'coveredWoodBridge'
  | 'ropeSlatBridge'
  | 'stoneArchBridge'
  | 'timberFootbridge'
  | 'logCrossingBridge'
  | 'riverDock'
  | 'woodenRowboat'
  | 'horseHitchingArea'
  | 'watermillWheel'
  | 'grainSilo'
  | 'lumberSawmillYard'
  | 'blacksmithPlatform'
  | 'coveredMarketCart'
  | 'signBlacksmith'
  | 'signBakery'
  | 'signMercantile'
  | 'signBank'
  | 'signButcher'
  | 'signGreengrocer'
  | 'signApothecary'
  | 'signTavern'
  // Shop Interiors, Blacksmith Gear & Crafts
  | 'stoneHearth'
  | 'cottageTable'
  | 'quiltBed'
  | 'bookshelf'
  | 'wovenRug'
  | 'blacksmithForge'
  | 'weaponToolRack'
  | 'bakeryBrickOven'
  | 'bakeryDisplayRack'
  | 'greengrocerProduceStall'
  | 'butcherCounterBlock'
  | 'apothecaryPotionShelf'
  | 'hangingHerbBundles'
  | 'mercantileCounter'
  | 'bankTellerCounter'
  | 'tavernBarCounter'
  // Universal Parametric Spatial Primitives & AI-Synthesized Custom Props
  | 'parametricStairs'
  | 'carpetRunner'
  | 'customCraftedProp';

export interface CottageResourceCost {
  itemId: string;
  qty: number;
}

export type CottageInteractAction =
  | 'none'
  | 'toggleDoor'
  | 'toggleShutter'
  | 'sit'
  | 'warmHearth'
  | 'sleep';

export interface CottagePieceDef {
  id: CottagePieceId;
  label: string;
  shortLabel: string;
  category: CottagePieceCategory;
  blurb: string;
  snapKind: CottageSnapKind;
  defaultMaterial: BuildingMaterialId;
  allowedMaterials: BuildingMaterialId[];
  /** Physical footprint [width, height, depth] in meters */
  footprint: [number, number, number];
  /** Resource cost when economyMode === 'gatherResources' */
  costs: CottageResourceCost[];
  /** Walkable top surface offset above piece base Y, if walkable */
  walkableHeight?: number;
  /** Default Use-key action/motion assigned to this object */
  interactAction?: CottageInteractAction;
  /** True if piece acts as an interactive swinging door or garden gate */
  isDoor?: boolean;
  /** True if piece counts as a roof that fades out when hero enters the cottage */
  isRoof?: boolean;
  /** True if piece counts as enclosing wall/door perimeter for cottage recognition */
  isPerimeter?: boolean;
  /** True if piece counts as floor/foundation for cottage recognition */
  isFloor?: boolean;
  /** True if piece emits chimney smoke when part of a cottage or hearth */
  hasChimneySmoke?: boolean;
  /** True if piece has warm amber windows/lanterns that brighten at dusk */
  hasWarmGlow?: boolean;
  /** True if piece blocks horizontal movement when closed */
  isSolid?: boolean;
  /** True if piece defaults to organic free-placement instead of strict grid */
  preferFreePlace?: boolean;
}

export interface BuildingStylePack {
  id: BuildingStylePackId;
  name: string;
  blurb: string;
  wallPrimary: BuildingMaterialId;
  wallSecondary: BuildingMaterialId;
  roofCover: BuildingMaterialId;
  foundationMaterial: BuildingMaterialId;
  fenceMaterial: BuildingMaterialId;
  trimTint: string;
  accentSwatch: string;
}

export type SurfaceNoiseType =
  | 'none'
  | 'fineStucco'
  | 'coarseDaub'
  | 'pittedStone'
  | 'weatheredGrain'
  | 'crackleCrazing'
  | 'pebbleAggregate';

export type SurfaceGrungeType =
  | 'none'
  | 'rainStreaks'
  | 'risingDamp'
  | 'sootScorch'
  | 'plasterPeel'
  | 'lichenBlotch';

export interface PieceSurfaceTreatment {
  /** Procedural noise texture blended into diffuse & normal/bump relief */
  noiseType: SurfaceNoiseType;
  /** Strength of procedural noise texture (0..1) */
  noiseAmount: number;
  /** Normal & bump relief depth multiplier (0 = smooth, 1 = natural, 2.5 = deep carved relief) */
  bumpDepth: number;
  /** Deep mortar/joint crevice embossing & stone/brick bevel relief (0..1) */
  creviceEmboss: number;
  /** Material degradation, edge chipping, sun-bleach & surface erosion (0..1) */
  degradation: number;
  /** Creeping woodland moss inside mortar crevices & lower stone/shingle edges (0..1) */
  mossAmount: number;
  /** Non-repeating large-scale surface grunge/grime distress overlay */
  grungeType: SurfaceGrungeType;
  /** Intensity of large-scale grunge/grime distress (0..1) */
  grungeAmount: number;
  /** Horizontal offset of grunge patch along surface (-1..1) */
  grungeOffsetX: number;
  /** Vertical offset of grunge patch along surface (-1..1) */
  grungeOffsetY: number;
  /** Size/spread of non-repeating grunge patch across surface (0.5..2.5) */
  grungeScale: number;
}

export const DEFAULT_SURFACE_TREATMENT: PieceSurfaceTreatment = {
  noiseType: 'none',
  noiseAmount: 0.35,
  bumpDepth: 1.15,
  creviceEmboss: 0.35,
  degradation: 0.2,
  mossAmount: 0.0,
  grungeType: 'none',
  grungeAmount: 0.45,
  grungeOffsetX: 0.0,
  grungeOffsetY: 0.0,
  grungeScale: 1.2,
};

export interface PlayerBuiltPiece {
  id: string;
  pieceId: CottagePieceId;
  material: BuildingMaterialId;
  stylePackId: BuildingStylePackId;
  worldPos: [number, number, number];
  rotationDeg: number;
  scale: number;
  variantSeed: number;
  /** Optional terrain slope angle in radians for hillside fences & steps */
  slopeRad?: number;
  /** Whether an optional accent (like window flower box) is toggled on */
  hasFlowerBox?: boolean;
  /** Custom resized dimensions (meters) for roofs, cross-gables, turrets, and architectural elements */
  customDimensions?: {
    width: number;
    length: number;
    height: number;
  };
  /** Push beam/element deeper into wall (< 0) or proud out of wall (> 0) in meters */
  depthOffset?: number;
  /** Flip ±45° diagonal beam or left/right bracket mirror orientation */
  flipElement?: boolean;
  /** Beam profile cross-section thickness in meters */
  beamThickness?: number;
  /** Optional roof material ID for cross-gable roof wings connecting to a main roof */
  roofWingMaterial?: BuildingMaterialId;
  /** Optional downward skirt/cylinder extension (meters) so roof-mounted turrets & ornaments meet sloped roofs cleanly */
  roofDropDepth?: number;
  /** True when a wall/half-wall is stacked above ground level (omits stone ground skirt) */
  isUpperStory?: boolean;
  /** Optional host roof piece ID when a dormer, turret, cupola, roof window, or chimney is mounted onto a roof */
  attachedToRoofId?: string;
  /** Optional host turret piece ID when a conical cap crowns a resizable round turret */
  attachedToTurretId?: string;
  /** Normalized anchor coordinates on host roof so attached pieces stay seated during roof resize */
  roofAttachAnchor?: {
    side: 1 | -1;
    /** -0.5..0.5 along roof length (or radians for conical roofs) */
    uLength: number;
    /** 0.1..0.9 up slope from eave (0) to ridge (1) */
    vSlope: number;
  };
  /** Optional user-assigned interaction action/motion override for this placed object */
  interactAction?: CottageInteractAction;
  /** Optional per-piece color/trim overrides for runners, carpets, or banners */
  customColorHex?: string;
  customAccentHex?: string;
  /** Parametric stair configuration when pieceId === 'parametricStairs' */
  stairConfig?: {
    style: 'spiral' | 'straight';
    steps?: number;
    radius?: number;
    rise?: number;
    width?: number;
    turns?: number;
  };
  /** Open-ended multi-part 3D prop primitives synthesized by the AI when pieceId === 'customCraftedProp' */
  customPropParts?: {
    shape: 'box' | 'cylinder' | 'sphere' | 'cone' | 'torus';
    pos: [number, number, number];
    size: [number, number, number];
    rot?: [number, number, number];
    color: string;
    emissive?: string;
    metalness?: number;
    roughness?: number;
  }[];
  /** Optional micro-controlled surface texture degradation, noise, bump depth, moss & moveable grunge */
  surfaceTreatment?: PieceSurfaceTreatment;
  placedAt: number;
}

export type SurfaceBrushKind =
  | 'moss'
  | 'ivy'
  | 'weeds'
  | 'crack'
  | 'chip'
  | 'paintChip'
  | 'grassPatch'
  | 'pebbles'
  | 'cobblestone'
  | 'puddle'
  | 'erase';

export interface SurfaceDetailPoint {
  pos: [number, number, number];
  normal: [number, number, number];
  seed: number;
  size: number;
}

export interface SurfaceDetailStroke {
  id: string;
  kind: Exclude<SurfaceBrushKind, 'erase'>;
  points: SurfaceDetailPoint[];
  brushRadius: number;
  density: number;
  creviceLock: boolean;
  createdAt: number;
}

export interface PlayerCottageCluster {
  id: string;
  name: string;
  centerX: number;
  centerZ: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  floorY: number;
  ceilingY?: number;
  pieceIds: string[];
  roofPieceIds: string[];
  doorPos?: [number, number, number];
  chimneyAnchors: [number, number, number][];
  hasYard: boolean;
  isComplete: boolean;
  residentName?: string;
  residentRole?: string;
}

export interface PlayerVillageSaveData {
  version: 1;
  projectId: string;
  levelId: string;
  updatedAt: string;
  pieces: PlayerBuiltPiece[];
  cottageNames: Record<string, string>;
}

export interface BuilderHudClusterSummary {
  id: string;
  name: string;
  pieceCount: number;
  isComplete: boolean;
}

export interface BuilderHudSnapshot {
  active: boolean;
  birdEye: boolean;
  /** True when build camera is detached from the hero to freely orbit, pan & zoom around structures */
  detachedCam: boolean;
  /** True when player deselected piece/tool brushes to freely navigate around the structure */
  navigateMode: boolean;
  removeMode: boolean;
  /** True when Copy-Pick eyedropper mode is active */
  copyMode: boolean;
  /** True when Surface Paint & Distress Brush mode is active */
  paintMode: boolean;
  /** Currently selected/painted piece ID in Paint Mode */
  selectedPaintId: string | null;
  selectedPaintLabel: string | null;
  /** Material of currently selected/painted piece */
  selectedPieceMaterial: BuildingMaterialId | null;
  /** Currently targeted / selected building cluster ID */
  selectedClusterId: string | null;
  /** Name of currently targeted building cluster (e.g. Riverhaven Lantern Tavern) */
  selectedClusterName: string | null;
  /** Total piece count in the targeted building cluster */
  selectedClusterPieceCount: number;
  /** Available building clusters in the village for quick switching */
  availableClusters: BuilderHudClusterSummary[];
  /** Current active surface treatment (from selected piece or brush) */
  activeSurfaceTreatment: PieceSurfaceTreatment;
  /** Uniform scale of currently selected piece (Move, Resize, or Paint) */
  selectedPieceScale: number;
  /** Label of piece currently held in copy/paste clipboard */
  clipboardLabel: string | null;
  freePlace: boolean;
  selectedCategory: CottagePieceCategory;
  selectedPieceId: CottagePieceId;
  selectedMaterial: BuildingMaterialId;
  stylePackId: BuildingStylePackId;
  rotationDeg: number;
  elevationStep: number;
  variantSeed: number;
  canUndo: boolean;
  pieceCount: number;
  cottageCount: number;
  villagerCount: number;
  hoveredRemoveLabel: string | null;
  placementStatus: 'valid' | 'blocked' | 'insufficient';
  placementReason: string | null;
  economyMode: PlayerBuildingEconomyMode;
  insideCottageName: string | null;
  /** True when roof/turret selection & 3D resize handle tool is active */
  resizeMode: boolean;
  /** True when 3D Move Gizmo tool is active for repositioning any placed piece */
  moveMode: boolean;
  /** Currently selected placed piece ID in Move Mode */
  selectedMoveId: string | null;
  selectedMoveLabel: string | null;
  selectedMovePos: [number, number, number] | null;
  selectedMoveRotDeg: number | null;
  selectedMoveScale?: number | null;
  /** Effective assigned Use-action for the currently selected piece (Move or Resize) */
  selectedActionTargetId: string | null;
  selectedActionTargetLabel: string | null;
  selectedPieceAction: CottageInteractAction | null;
  /** Currently selected placed roof, gable, or turret ID (for live 3D drag-resizing & Auto-Fit) */
  selectedRoofId: string | null;
  selectedRoofPieceId: CottagePieceId | null;
  selectedRoofLabel: string | null;
  selectedRoofDims: { width: number; length: number; height: number } | null;
  selectedRoofRotDeg: number | null;
  /** Human-readable story/level stacking offset label */
  stackLevelLabel: string;
  /** Active freestyle 3D surface detail brush (moss, ivy, crevice weeds, cracks, chips, eraser) */
  activeSurfaceBrush: SurfaceBrushKind | null;
  surfaceBrushSize: number;
  surfaceBrushDensity: number;
  surfaceBrushCreviceLock: boolean;
  surfaceDetailCount: number;
  /** Selected/active architectural element details & live wall-fit parameters */
  selectedElementId: string | null;
  selectedElementLabel: string | null;
  selectedElementParams: {
    width: number;
    height: number;
    length: number;
    depthOffset: number;
    flipElement: boolean;
    beamThickness: number;
  } | null;
  previewElementParams: {
    flipElement: boolean;
    depthOffset: number;
    beamThickness: number;
  };
}

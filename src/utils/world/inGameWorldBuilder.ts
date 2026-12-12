import type {
  CaveGrotto,
  CaveSurfacePresetId,
  GrassFieldConfig,
  LevelEntity,
  RockPatternKind,
  RockScatterStyleConfig,
  RockShapeKind,
  RockSizeClass,
  ScatterItem,
  StylizedCanopyConfig,
  TerrainBrush,
  TerrainBrushFalloff,
  TerrainData,
  TreeMossConfig,
  TreeMossPlacement,
  WaterBodyConfig,
  WaterBodyKind,
} from '../../types/maker';
import {
  IslandTerrain,
  carveWaterBodyIntoTerrain,
  createDefaultWaterBodies,
  ensureUpgradedTerrain,
  getTerrainRadius,
  sampleTerrainHeight,
  uid,
} from '../terrain';

export type WorldBuilderCategory = 'buildings' | 'terrain' | 'water' | 'flora' | 'fx';
export type WorldBuilderPhase = 'closed' | 'launcher' | 'active';
export type WorldInteractionMode = 'paint' | 'stamp' | 'eraseBrush' | 'eraseStamp';
export type WorldBuilderCameraMode = 'hero' | 'birdEye' | 'freeCam';
export type TerrainSubTab = 'sculpt' | 'surface' | 'caves' | 'elements';
export type FloraSubTab = 'trees' | 'groundPlants' | 'waterPlants' | 'grass';
export type FloraEraseScope = 'tab' | 'all';

export const WORLD_BUILDER_DRAG_MIME = 'application/x-maker-ingame-world-item';

export interface WorldBuilderDragPayload {
  category: Exclude<WorldBuilderCategory, 'buildings'>;
  kind:
    | 'scatter'
    | 'element'
    | 'waterArchetype'
    | 'fxTemplate'
    | 'caveGrotto';
  label: string;
  scatterKind?: ScatterItem['kind'];
  botanicalPresetId?: string;
  customAssetId?: string;
  rockClass?: RockSizeClass;
  elementSpecial?: 'stalagmite' | 'crystal';
  waterArchetypeId?: string;
  waterKind?: WaterBodyKind;
  fxTemplateId?: string;
  scale?: number;
}

export interface WorldBuilderCategoryMeta {
  id: WorldBuilderCategory;
  keyHint: string;
  label: string;
  subtitle: string;
  accentHex: string;
}

export const WORLD_BUILDER_CATEGORIES: WorldBuilderCategoryMeta[] = [
  {
    id: 'buildings',
    keyHint: '1',
    label: 'Buildings',
    subtitle: 'Cottages, roofs, textures & ivy',
    accentHex: '#E09F3E',
  },
  {
    id: 'terrain',
    keyHint: '2',
    label: 'Terrain',
    subtitle: 'Mountains, roads, caves & rocks',
    accentHex: '#D97706',
  },
  {
    id: 'water',
    keyHint: '3',
    label: 'Water',
    subtitle: 'Lakes, rivers & water types',
    accentHex: '#0EA5E9',
  },
  {
    id: 'flora',
    keyHint: '4',
    label: 'Flora',
    subtitle: 'Trees, ground & water plants, grass',
    accentHex: '#22C55E',
  },
  {
    id: 'fx',
    keyHint: '5',
    label: 'FX',
    subtitle: 'Fireflies, mist, fire & magic',
    accentHex: '#F59E0B',
  },
];

export interface WaterArchetypePreset {
  id: string;
  label: string;
  blurb: string;
  defaultKind: WaterBodyKind;
  waterColor: string;
  deepMurkColor: string;
  clarity: number;
  murkiness: number;
  opacity: number;
  depth: number;
  windRipple: number;
  waveSpeed: number;
  flowSpeed: number;
  foamAmount: number;
  waterLevelOffset: number;
}

export const WATER_ARCHETYPE_PRESETS: WaterArchetypePreset[] = [
  {
    id: 'alpineCrystal',
    label: 'Alpine Crystal',
    blurb: 'Clear mountain lake showing riverbed stones',
    defaultKind: 'lake',
    waterColor: '#2EA8C8',
    deepMurkColor: '#0E4863',
    clarity: 0.88,
    murkiness: 0.14,
    opacity: 0.86,
    depth: 2.6,
    windRipple: 0.55,
    waveSpeed: 0.9,
    flowSpeed: 0.25,
    foamAmount: 0.58,
    waterLevelOffset: 0,
  },
  {
    id: 'woodlandRiver',
    label: 'Woodland River',
    blurb: 'Lively teal current with frothy ripples',
    defaultKind: 'river',
    waterColor: '#2B9396',
    deepMurkColor: '#124148',
    clarity: 0.72,
    murkiness: 0.28,
    opacity: 0.9,
    depth: 1.9,
    windRipple: 0.85,
    waveSpeed: 1.35,
    flowSpeed: 1.45,
    foamAmount: 0.72,
    waterLevelOffset: 0,
  },
  {
    id: 'swampMire',
    label: 'Murky Swamp Mire',
    blurb: 'Knee-deep mossy mire with dark peat sheen',
    defaultKind: 'pond',
    waterColor: '#4A5F3D',
    deepMurkColor: '#1E2918',
    clarity: 0.18,
    murkiness: 0.88,
    opacity: 0.96,
    depth: 1.15,
    windRipple: 0.22,
    waveSpeed: 0.35,
    flowSpeed: 0.08,
    foamAmount: 0.18,
    waterLevelOffset: -0.05,
  },
  {
    id: 'glacialLagoon',
    label: 'Glacial Lagoon',
    blurb: 'Luminous turquoise glacial meltwater',
    defaultKind: 'lake',
    waterColor: '#48D1CC',
    deepMurkColor: '#135E70',
    clarity: 0.82,
    murkiness: 0.22,
    opacity: 0.88,
    depth: 3.1,
    windRipple: 0.48,
    waveSpeed: 0.75,
    flowSpeed: 0.18,
    foamAmount: 0.65,
    waterLevelOffset: 0,
  },
  {
    id: 'emeraldSpring',
    label: 'Emerald Spring',
    blurb: 'Shaded forest pool glowing mossy jade',
    defaultKind: 'pond',
    waterColor: '#2D9E73',
    deepMurkColor: '#0D3B2C',
    clarity: 0.78,
    murkiness: 0.25,
    opacity: 0.88,
    depth: 2.0,
    windRipple: 0.38,
    waveSpeed: 0.65,
    flowSpeed: 0.22,
    foamAmount: 0.42,
    waterLevelOffset: 0.06,
  },
  {
    id: 'tidalCove',
    label: 'Deep Tidal Cove',
    blurb: 'Rich indigo coastal water with brisk swell',
    defaultKind: 'lake',
    waterColor: '#1E6F9F',
    deepMurkColor: '#0A2540',
    clarity: 0.56,
    murkiness: 0.42,
    opacity: 0.94,
    depth: 3.8,
    windRipple: 1.25,
    waveSpeed: 1.4,
    flowSpeed: 0.75,
    foamAmount: 0.85,
    waterLevelOffset: 0,
  },
];

export interface TerrainBrushCardMeta {
  id: TerrainBrush;
  label: string;
  blurb: string;
  group: TerrainSubTab;
  swatch: string;
}

export const IN_GAME_TERRAIN_BRUSHES: TerrainBrushCardMeta[] = [
  // Sculpt
  { id: 'raiseGround', label: 'Raise Peak', blurb: 'Lift organic hills & ridges', group: 'sculpt', swatch: '#D97706' },
  { id: 'lowerGround', label: 'Lower Valley', blurb: 'Carve hollows & basins', group: 'sculpt', swatch: '#92400E' },
  { id: 'smoothGround', label: 'Smooth Slope', blurb: 'Soften jagged cliffs', group: 'sculpt', swatch: '#B45309' },
  { id: 'flattenGround', label: 'Flatten Terrace', blurb: 'Level ground for cottages', group: 'sculpt', swatch: '#A16207' },
  { id: 'plateauCliff', label: 'Plateau Cliff', blurb: 'Raise steep flat-top mesas', group: 'sculpt', swatch: '#78716C' },
  { id: 'proceduralRidge', label: 'Alpine Ridge', blurb: 'Stamp serrated mountain crest', group: 'sculpt', swatch: '#64748B' },
  { id: 'proceduralMesa', label: 'Stratified Mesa', blurb: 'Stamp layered rock plateau', group: 'sculpt', swatch: '#9A6F4D' },
  { id: 'proceduralCrag', label: 'Crag Outcrop', blurb: 'Stamp rugged cliff spur', group: 'sculpt', swatch: '#57534E' },
  { id: 'hydraulicErosion', label: 'Erode Gullies', blurb: 'Carve realistic rain channels', group: 'sculpt', swatch: '#0284C7' },
  // Surface & Roads
  { id: 'paintGrass', label: 'Restore Meadow', blurb: 'Erase painted dirt/stone back to grass', group: 'surface', swatch: '#5B9A3A' },
  { id: 'paintRoad', label: 'Winding Road', blurb: 'Graded trail & dirt path', group: 'surface', swatch: '#B08968' },
  { id: 'paintDirt', label: 'Forest Dirt', blurb: 'Warm packed earth soil', group: 'surface', swatch: '#8D5B34' },
  { id: 'paintClumpyDirt', label: 'Rich Loam', blurb: 'Dark clumpy forest soil', group: 'surface', swatch: '#5C3A21' },
  { id: 'paintCobble', label: 'Cobblestone', blurb: 'Worn village stonework', group: 'surface', swatch: '#8B8E94' },
  { id: 'paintSand', label: 'Shore Sand', blurb: 'Soft sandy beach & banks', group: 'surface', swatch: '#E2C792' },
  { id: 'paintRock', label: 'Granite Rock', blurb: 'Exposed mountain stone', group: 'surface', swatch: '#6E747B' },
  { id: 'paintSnow', label: 'Alpine Snow', blurb: 'High-altitude powder', group: 'surface', swatch: '#E5EEF5' },
  { id: 'paintMoss', label: 'Velvet Moss', blurb: 'Damp mossy groundcover', group: 'surface', swatch: '#4F772D' },
  { id: 'paintLeaves', label: 'Fallen Leaves', blurb: 'Autumn leaf litter', group: 'surface', swatch: '#C46D2E' },
  { id: 'weatherMud', label: 'Wet Mud', blurb: 'Slick bank mud glaze', group: 'surface', swatch: '#5A4634' },
  { id: 'weatherCracks', label: 'Cliff Cracks', blurb: 'Weathered strata fractures', group: 'surface', swatch: '#4B5563' },
  // Caves
  { id: 'carveCave', label: 'Carve Tunnel', blurb: 'Drag into mountain to bore cavern', group: 'caves', swatch: '#38BDF8' },
  { id: 'cavePaintMoss', label: 'Cave Moss', blurb: 'Paint damp cavern moss', group: 'caves', swatch: '#4D8B4C' },
  { id: 'cavePaintPuddles', label: 'Spring Puddles', blurb: 'Paint reflective cave pools', group: 'caves', swatch: '#0EA5E9' },
  { id: 'cavePaintGrass', label: 'Cave Ferns', blurb: 'Paint lush grotto greenery', group: 'caves', swatch: '#22C55E' },
  { id: 'cavePaintStalactites', label: 'Stalactites', blurb: 'Grow limestone spires', group: 'caves', swatch: '#94A3B8' },
  { id: 'cavePaintCrystals', label: 'Cave Crystals', blurb: 'Grow glowing crystal veins', group: 'caves', swatch: '#67E8F9' },
  { id: 'cavePlaceDrips', label: 'Ceiling Drips', blurb: 'Add animated water drops', group: 'caves', swatch: '#38BDF8' },
  { id: 'cavePlaceBats', label: 'Hanging Bats', blurb: 'Add roosting cavern bats', group: 'caves', swatch: '#A855F7' },
  { id: 'cavePlaceTorch', label: 'Wall Torch', blurb: 'Place flickering cave torch', group: 'caves', swatch: '#F97316' },
];

export interface GeoElementItemMeta {
  id: string;
  label: string;
  blurb: string;
  swatch: string;
  rockClass?: RockSizeClass;
  elementSpecial?: 'stalagmite' | 'crystal';
  isEraseTool?: boolean;
  defaultScale: number;
  paintBrush: TerrainBrush;
}

export const IN_GAME_GEO_ELEMENTS: GeoElementItemMeta[] = [
  {
    id: 'largeBoulder',
    label: 'Colossal Boulder',
    blurb: 'Truck-sized granite landmark rock',
    swatch: '#78716C',
    rockClass: 'largeBoulder',
    defaultScale: 2.8,
    paintBrush: 'scatterRock',
  },
  {
    id: 'boulder',
    label: 'Mossy Boulder',
    blurb: 'Weathered hillside outcrop',
    swatch: '#6B7280',
    rockClass: 'boulder',
    defaultScale: 1.65,
    paintBrush: 'scatterRock',
  },
  {
    id: 'rock',
    label: 'Field Stone',
    blurb: 'Trailside clustered rocks',
    swatch: '#9CA3AF',
    rockClass: 'rock',
    defaultScale: 0.95,
    paintBrush: 'scatterRock',
  },
  {
    id: 'pebble',
    label: 'Shore Pebbles',
    blurb: 'Fine riverbed & bank cobbles',
    swatch: '#CBD5E1',
    rockClass: 'pebble',
    defaultScale: 0.45,
    paintBrush: 'scatterRock',
  },
  {
    id: 'stalagmite',
    label: 'Stalagmite Spire',
    blurb: 'Limestone cave & crag pillar',
    swatch: '#94A3B8',
    elementSpecial: 'stalagmite',
    defaultScale: 1.3,
    paintBrush: 'cavePaintStalactites',
  },
  {
    id: 'crystal',
    label: 'Luminous Crystal',
    blurb: 'Glowing mineral crystal cluster',
    swatch: '#67E8F9',
    elementSpecial: 'crystal',
    defaultScale: 1.2,
    paintBrush: 'cavePaintCrystals',
  },
  {
    id: 'geo_erase',
    label: 'Erase Rocks & Stones',
    blurb: 'Remove scattered boulders, stones & pebbles',
    swatch: '#EF4444',
    isEraseTool: true,
    defaultScale: 1.4,
    paintBrush: 'scatterRock',
  },
];

export interface FloraAssetItemMeta {
  id: string;
  tab: FloraSubTab;
  label: string;
  blurb: string;
  swatch: string;
  scatterKind?: ScatterItem['kind'];
  botanicalPresetId?: string;
  defaultScale: number;
  isWaterPlant?: boolean;
  isEraseTool?: boolean;
  grassBrush?: TerrainBrush;
}

export const IN_GAME_FLORA_CATALOG: FloraAssetItemMeta[] = [
  // Trees & Tree Moss Painter
  { id: 'tree_oak', tab: 'trees', label: 'Meadow Oak', blurb: 'Lush BotW-style birch-leaf oak', swatch: '#4D9048', scatterKind: 'oak', defaultScale: 1.25 },
  { id: 'tree_pine', tab: 'trees', label: 'Alpine Conifer', blurb: 'Tall pine & low-sweeping spruce', swatch: '#2D6A4F', scatterKind: 'pine', defaultScale: 1.3 },
  { id: 'tree_birch', tab: 'trees', label: 'Silver Birch', blurb: 'Airy white-barked woodland birch', swatch: '#7CB342', scatterKind: 'birch', defaultScale: 1.15 },
  { id: 'tree_dead', tab: 'trees', label: 'Weathered Snag', blurb: 'Gnarled swamp & crag deadwood', swatch: '#7C624C', scatterKind: 'deadTree', defaultScale: 1.1 },
  { id: 'tree_moss_paint', tab: 'trees', label: 'Paint Tree Moss', blurb: 'Brush 3D velvety moss onto trees', swatch: '#5D8E34', defaultScale: 1.0 },
  { id: 'tree_moss_clear', tab: 'trees', label: 'Clear Tree Moss', blurb: 'Brush moss away from tree trunks', swatch: '#8D5B34', defaultScale: 1.0, isEraseTool: true },
  { id: 'tree_erase', tab: 'trees', label: 'Erase Trees', blurb: 'Brush or stamp to remove placed trees', swatch: '#EF4444', defaultScale: 1.2, isEraseTool: true },
  // Ground Plants, Bushes & Flowers
  { id: 'bush_oak', tab: 'groundPlants', label: 'Oak Leaf Bush', blurb: 'Oak-canopy style ground shrub with lush leaves', swatch: '#3B8E4A', scatterKind: 'bush', botanicalPresetId: 'bush:oakWoodland', defaultScale: 1.05 },
  { id: 'bush_berry_oak', tab: 'groundPlants', label: 'Wild Berry Thicket', blurb: 'Multi-clump leafy bush dotted with berries', swatch: '#2D6B41', scatterKind: 'bush', botanicalPresetId: 'bush:wildBerry', defaultScale: 1.05 },
  { id: 'bush_blossom', tab: 'groundPlants', label: 'Blossom Hedgerow', blurb: 'Flowering leafy shrub with tiny meadow blooms', swatch: '#4F9A58', scatterKind: 'bush', botanicalPresetId: 'bush:blossomHedge', defaultScale: 1.0 },
  { id: 'plant_fern', tab: 'groundPlants', label: 'Woodland Fern', blurb: 'Soft forest floor frond clump', swatch: '#3B7A3B', scatterKind: 'fern', defaultScale: 1.0 },
  { id: 'plant_stemmed_fern', tab: 'groundPlants', label: 'Stemmed Fern', blurb: 'Upright arched stems with crisp opposite leaflets', swatch: '#2E8B42', scatterKind: 'fern', botanicalPresetId: 'fern:stemmed', defaultScale: 1.08 },
  { id: 'plant_bush', tab: 'groundPlants', label: 'Meadow Shrub', blurb: 'Rounded leafy hedgerow bush', swatch: '#4B8B3B', scatterKind: 'bush', defaultScale: 1.05 },
  { id: 'plant_berry', tab: 'groundPlants', label: 'Berry Bush', blurb: 'Harvestable wild berry thicket', swatch: '#B91C1C', scatterKind: 'berryBush', defaultScale: 1.0 },
  { id: 'plant_broadleaf', tab: 'groundPlants', label: 'Broadleaf Clump', blurb: 'Lush wide-leaf understory', swatch: '#2F855A', scatterKind: 'broadleaf', defaultScale: 1.05 },
  { id: 'plant_mushroom', tab: 'groundPlants', label: 'Forest Mushrooms', blurb: 'Shaded tree-base toadstools', swatch: '#D97706', scatterKind: 'mushroom', defaultScale: 0.9 },
  { id: 'flower_meadow', tab: 'groundPlants', label: 'Meadow Blossoms', blurb: 'Sunlit wildflower cluster', swatch: '#F59E0B', scatterKind: 'flower', botanicalPresetId: 'flower:meadowBlossom', defaultScale: 1.0 },
  { id: 'flower_lavender', tab: 'groundPlants', label: 'Lavender Spires', blurb: 'Fragrant violet highland blooms', swatch: '#8B5CF6', scatterKind: 'flower', botanicalPresetId: 'flower:lavenderSpire', defaultScale: 1.0 },
  { id: 'flower_poppy', tab: 'groundPlants', label: 'Scarlet Poppies', blurb: 'Vibrant sunlit field poppies', swatch: '#EF4444', scatterKind: 'flower', botanicalPresetId: 'flower:crimsonPoppy', defaultScale: 1.0 },
  { id: 'plant_erase', tab: 'groundPlants', label: 'Erase Plants & Bushes', blurb: 'Brush or stamp to remove bushes & flowers', swatch: '#EF4444', defaultScale: 1.0, isEraseTool: true },
  // Water Plants (snap to water surface / shoreline banks)
  { id: 'water_reed', tab: 'waterPlants', label: 'Shoreline Reeds', blurb: 'Swaying lakeside reed clusters', swatch: '#5F8D4E', scatterKind: 'reed', defaultScale: 1.1, isWaterPlant: true },
  { id: 'water_cattail', tab: 'waterPlants', label: 'Marsh Cattails', blurb: 'Bog & riverbank cattail stalks', swatch: '#7C5A3A', scatterKind: 'cattail', defaultScale: 1.15, isWaterPlant: true },
  { id: 'water_lilypad', tab: 'waterPlants', label: 'Floating Lilypads', blurb: 'Water-surface pads & lotus blooms', swatch: '#34A853', scatterKind: 'lilypad', defaultScale: 1.05, isWaterPlant: true },
  { id: 'water_erase', tab: 'waterPlants', label: 'Erase Water Plants', blurb: 'Brush or stamp to remove reeds & lilypads', swatch: '#EF4444', defaultScale: 1.1, isWaterPlant: true, isEraseTool: true },
  // Grass Brushes
  { id: 'grass_paint', tab: 'grass', label: 'Paint Meadow Grass', blurb: 'Lush green turf & swaying blades', swatch: '#4CAF50', grassBrush: 'paintGrass', defaultScale: 1.0 },
  { id: 'grass_tall', tab: 'grass', label: 'Tall Wild Grass', blurb: 'Deep wind-swept prairie plumes', swatch: '#65A30D', grassBrush: 'paintTallGrass', defaultScale: 1.0 },
  { id: 'grass_erase', tab: 'grass', label: 'Clear Grass', blurb: 'Reveal bare earth beneath grass', swatch: '#8D5B34', grassBrush: 'paintGrassErase', defaultScale: 1.0, isEraseTool: true },
];

export const CAVE_SURFACE_PRESET_CARDS: { id: CaveSurfacePresetId; label: string; swatch: string }[] = [
  { id: 'lushGrotto', label: 'Lush Grotto', swatch: '#4D8B4C' },
  { id: 'crystalSanctum', label: 'Crystal Sanctum', swatch: '#67E8F9' },
  { id: 'floodedPuddle', label: 'Flooded Spring', swatch: '#0EA5E9' },
  { id: 'stalactiteVault', label: 'Stalactite Vault', swatch: '#94A3B8' },
];

export function createDefaultInGameRockStyle(): RockScatterStyleConfig {
  return {
    enabledTiers: {
      largeBoulder: true,
      boulder: true,
      rock: true,
      pebble: true,
    },
    tierScales: {
      largeBoulder: { minSize: 2.2, maxSize: 4.1 },
      boulder: { minSize: 1.25, maxSize: 2.3 },
      rock: { minSize: 0.65, maxSize: 1.25 },
      pebble: { minSize: 0.28, maxSize: 0.62 },
    },
    colorMode: 'gradient',
    primaryColor: '#7D848B',
    secondaryColor: '#565D64',
    colorVariation: 0.35,
    pattern: 'stratified',
    patternNoise: 0.48,
    shape: 'crag',
    shapeVariation: 0.45,
  };
}

export interface WorldBuilderSessionSnapshot {
  terrain: TerrainData;
  fxEntities: LevelEntity[];
  grassConfig?: GrassFieldConfig;
  canopyEngine?: StylizedCanopyConfig;
}

export interface WorldBuilderHistoryState {
  undoStack: WorldBuilderSessionSnapshot[];
  redoStack: WorldBuilderSessionSnapshot[];
  maxEntries: number;
}

export function createBuilderHistory(maxEntries = 30): WorldBuilderHistoryState {
  return {
    undoStack: [],
    redoStack: [],
    maxEntries: Math.max(5, maxEntries),
  };
}

export function cloneTerrainForUndo(terrain: TerrainData): TerrainData {
  return {
    ...terrain,
    heights: [...terrain.heights],
    layers: [...terrain.layers],
    weathering: terrain.weathering ? [...terrain.weathering] : undefined,
    scatter: terrain.scatter.map((s) => ({
      ...s,
      mossOverride: s.mossOverride ? { ...s.mossOverride } : undefined,
    })),
    caves: (terrain.caves ?? []).map((c) => ({
      ...c,
      tunnelNodes: c.tunnelNodes ? c.tunnelNodes.map((n) => ({ ...n })) : undefined,
    })),
    waterBodies: (terrain.waterBodies ?? []).map((wb) => ({
      ...wb,
      center: [wb.center[0], wb.center[1]],
      points: wb.points ? wb.points.map(([px, pz]) => [px, pz]) : undefined,
    })),
  };
}

export function cloneFxEntitiesForUndo(entities: LevelEntity[]): LevelEntity[] {
  return entities.map((e) => ({
    ...e,
    position: { x: e.position.x, y: e.position.y },
    fxEmitter: e.fxEmitter ? { ...e.fxEmitter, targetOffset: [...e.fxEmitter.targetOffset] as [number, number, number] } : undefined,
  }));
}

export function pushBuilderHistory(
  history: WorldBuilderHistoryState,
  snapshot: WorldBuilderSessionSnapshot
): WorldBuilderHistoryState {
  const cloned: WorldBuilderSessionSnapshot = {
    terrain: cloneTerrainForUndo(snapshot.terrain),
    fxEntities: cloneFxEntitiesForUndo(snapshot.fxEntities),
    grassConfig: snapshot.grassConfig ? { ...snapshot.grassConfig } : undefined,
    canopyEngine: snapshot.canopyEngine
      ? (JSON.parse(JSON.stringify(snapshot.canopyEngine)) as StylizedCanopyConfig)
      : undefined,
  };
  const nextUndo = [...history.undoStack, cloned];
  if (nextUndo.length > history.maxEntries) {
    nextUndo.splice(0, nextUndo.length - history.maxEntries);
  }
  return {
    ...history,
    undoStack: nextUndo,
    redoStack: [],
  };
}

export function popBuilderUndo(
  history: WorldBuilderHistoryState,
  current: WorldBuilderSessionSnapshot
): { history: WorldBuilderHistoryState; restored: WorldBuilderSessionSnapshot | null } {
  if (history.undoStack.length === 0) {
    return { history, restored: null };
  }
  const restored = history.undoStack[history.undoStack.length - 1];
  const nextUndo = history.undoStack.slice(0, -1);
  const currentCloned: WorldBuilderSessionSnapshot = {
    terrain: cloneTerrainForUndo(current.terrain),
    fxEntities: cloneFxEntitiesForUndo(current.fxEntities),
    grassConfig: current.grassConfig ? { ...current.grassConfig } : undefined,
    canopyEngine: current.canopyEngine
      ? (JSON.parse(JSON.stringify(current.canopyEngine)) as StylizedCanopyConfig)
      : undefined,
  };
  const nextRedo = [...history.redoStack, currentCloned].slice(-history.maxEntries);
  return {
    history: {
      ...history,
      undoStack: nextUndo,
      redoStack: nextRedo,
    },
    restored,
  };
}

export function popBuilderRedo(
  history: WorldBuilderHistoryState,
  current: WorldBuilderSessionSnapshot
): { history: WorldBuilderHistoryState; restored: WorldBuilderSessionSnapshot | null } {
  if (history.redoStack.length === 0) {
    return { history, restored: null };
  }
  const restored = history.redoStack[history.redoStack.length - 1];
  const nextRedo = history.redoStack.slice(0, -1);
  const currentCloned: WorldBuilderSessionSnapshot = {
    terrain: cloneTerrainForUndo(current.terrain),
    fxEntities: cloneFxEntitiesForUndo(current.fxEntities),
    grassConfig: current.grassConfig ? { ...current.grassConfig } : undefined,
    canopyEngine: current.canopyEngine
      ? (JSON.parse(JSON.stringify(current.canopyEngine)) as StylizedCanopyConfig)
      : undefined,
  };
  const nextUndo = [...history.undoStack, currentCloned].slice(-history.maxEntries);
  return {
    history: {
      ...history,
      undoStack: nextUndo,
      redoStack: nextRedo,
    },
    restored,
  };
}

/**
 * Computes grounded placement elevation for stamped/dropped assets:
 * - Water plants (reeds, cattails, lilypads) snap directly onto water level when placed over water or shallow banks.
 * - Land trees, rocks, and flowers sit flush on the terrain elevation.
 */
export function computePlacementElevation(
  terrain: TerrainData,
  x: number,
  z: number,
  options: { isWaterPlant?: boolean; waterOffsetY?: number } = {}
): number {
  const groundY = sampleTerrainHeight(terrain, x, z);
  const waterSurfaceY = IslandTerrain.waterLevel + (options.waterOffsetY ?? 0);
  if (options.isWaterPlant) {
    if (groundY <= waterSurfaceY + 0.55) {
      return waterSurfaceY;
    }
  }
  return groundY;
}

/**
 * Generates one primary stamped scatter item plus optional "Natural Base Dressing"
 * (subtle clustered grass tufts, small stones, bushes/flowers around tree trunks)
 * so stamped trees immediately feel organically lived-in.
 */
export function buildStampScatterItems(params: {
  kind: ScatterItem['kind'];
  x: number;
  z: number;
  scale: number;
  rotationRad: number;
  botanicalPresetId?: string;
  customAssetId?: string;
  rockClass?: RockSizeClass;
  rockStyle?: RockScatterStyleConfig;
  naturalBaseDressing?: boolean;
  seed?: number;
}): ScatterItem[] {
  const baseScale = Math.max(0.25, Math.min(4.8, params.scale));
  const primary: ScatterItem = {
    id: uid(),
    kind: params.kind,
    x: Number(params.x.toFixed(2)),
    z: Number(params.z.toFixed(2)),
    size: Number(baseScale.toFixed(2)),
    rotation: Number(params.rotationRad.toFixed(3)),
    botanicalPresetId: params.botanicalPresetId,
    customAssetId: params.customAssetId,
  };

  if (params.kind === 'rock') {
    const style = params.rockStyle ?? createDefaultInGameRockStyle();
    primary.rockClass = params.rockClass ?? 'boulder';
    primary.rockPrimaryColor = style.primaryColor;
    primary.rockSecondaryColor = style.secondaryColor;
    primary.rockColorHex = style.primaryColor;
    primary.rockPattern = style.pattern;
    primary.rockPatternNoise = style.patternNoise;
    primary.rockShape = style.shape === 'mixed' ? 'crag' : style.shape;
    primary.rockShapeVariation = style.shapeVariation;
  }

  const out: ScatterItem[] = [primary];

  const isTree =
    params.kind === 'oak' ||
    params.kind === 'pine' ||
    params.kind === 'birch' ||
    params.kind === 'tree' ||
    params.kind === 'deadTree';

  if (params.naturalBaseDressing && isTree) {
    let s = Math.floor(((params.seed ?? Math.abs(params.x * 73.1 + params.z * 131.7)) % 99991) + 17);
    const nextRand = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };

    const ringBase = Math.max(0.95, baseScale * 1.15);
    // 2 small tucked base rocks
    for (let i = 0; i < 2; i++) {
      const ang = nextRand() * Math.PI * 2;
      const dist = ringBase * (0.55 + nextRand() * 0.55);
      out.push({
        id: uid(),
        kind: 'rock',
        rockClass: i === 0 ? 'rock' : 'pebble',
        rockPrimaryColor: '#767E84',
        rockSecondaryColor: '#4F565C',
        rockPattern: 'mossyCracks',
        rockShape: 'cobble',
        x: Number((params.x + Math.cos(ang) * dist).toFixed(2)),
        z: Number((params.z + Math.sin(ang) * dist).toFixed(2)),
        size: Number((0.42 + nextRand() * 0.45).toFixed(2)),
        rotation: Number((nextRand() * Math.PI * 2).toFixed(3)),
      });
    }
    // 2 lush fern/bush accents
    for (let i = 0; i < 2; i++) {
      const ang = nextRand() * Math.PI * 2;
      const dist = ringBase * (0.7 + nextRand() * 0.8);
      out.push({
        id: uid(),
        kind: i === 0 ? 'fern' : 'bush',
        x: Number((params.x + Math.cos(ang) * dist).toFixed(2)),
        z: Number((params.z + Math.sin(ang) * dist).toFixed(2)),
        size: Number((0.68 + nextRand() * 0.42).toFixed(2)),
        rotation: Number((nextRand() * Math.PI * 2).toFixed(3)),
      });
    }
    // 2 tall grass clumps + 1 wildflower sprig
    for (let i = 0; i < 2; i++) {
      const ang = nextRand() * Math.PI * 2;
      const dist = ringBase * (0.6 + nextRand() * 0.95);
      out.push({
        id: uid(),
        kind: 'tallGrass',
        x: Number((params.x + Math.cos(ang) * dist).toFixed(2)),
        z: Number((params.z + Math.sin(ang) * dist).toFixed(2)),
        size: Number((0.8 + nextRand() * 0.45).toFixed(2)),
        rotation: Number((nextRand() * Math.PI * 2).toFixed(3)),
      });
    }
    const fAng = nextRand() * Math.PI * 2;
    const fDist = ringBase * (0.85 + nextRand() * 0.85);
    out.push({
      id: uid(),
      kind: 'flower',
      botanicalPresetId: 'flower:meadowBlossom',
      x: Number((params.x + Math.cos(fAng) * fDist).toFixed(2)),
      z: Number((params.z + Math.sin(fAng) * fDist).toFixed(2)),
      size: Number((0.75 + nextRand() * 0.35).toFixed(2)),
      rotation: Number((nextRand() * Math.PI * 2).toFixed(3)),
    });
  }

  return out;
}

/**
 * Applies a WaterArchetypePreset onto an existing WaterBodyConfig while preserving its identity & geometry.
 */
export function applyWaterArchetypeToBody(
  body: WaterBodyConfig,
  archetype: WaterArchetypePreset
): WaterBodyConfig {
  return {
    ...body,
    waterColor: archetype.waterColor,
    deepMurkColor: archetype.deepMurkColor,
    clarity: archetype.clarity,
    murkiness: archetype.murkiness,
    opacity: archetype.opacity,
    depth: archetype.depth,
    windRipple: archetype.windRipple,
    waveSpeed: archetype.waveSpeed,
    flowSpeed: archetype.flowSpeed,
    foamAmount: archetype.foamAmount,
    waterLevelOffset: archetype.waterLevelOffset,
  };
}

/**
 * Creates a brand new carved water body at (x, z) styled with the chosen WaterArchetypePreset,
 * and carves its basin/channel into the working terrain heightmap.
 */
export function createAndCarveWaterBodyAt(
  rawTerrain: TerrainData,
  x: number,
  z: number,
  kind: WaterBodyKind,
  archetypeId: string,
  radius = 12
): { terrain: TerrainData; waterBody: WaterBodyConfig } {
  const terrain = ensureUpgradedTerrain(rawTerrain);
  const archetype =
    WATER_ARCHETYPE_PRESETS.find((p) => p.id === archetypeId) ?? WATER_ARCHETYPE_PRESETS[0];
  const existing = [...(terrain.waterBodies ?? createDefaultWaterBodies())];
  const worldRadius = getTerrainRadius(terrain);
  const cx = Math.max(-worldRadius * 0.82, Math.min(worldRadius * 0.82, x));
  const cz = Math.max(-worldRadius * 0.82, Math.min(worldRadius * 0.82, z));

  const clampedR = Math.max(4.5, Math.min(34, radius));
  const isLinear = kind === 'river' || kind === 'stream';
  const kindLabel =
    kind === 'lake'
      ? 'Lake'
      : kind === 'pond'
      ? 'Pond'
      : kind === 'stream'
      ? 'Stream'
      : 'River';

  const newBody: WaterBodyConfig = {
    id: `wb-ingame-${uid()}`,
    name: `${archetype.label} ${kindLabel}`,
    kind,
    center: [Number(cx.toFixed(1)), Number(cz.toFixed(1))],
    points: isLinear
      ? [
          [Number((cx - clampedR * 1.4).toFixed(1)), Number((cz - clampedR * 0.35).toFixed(1))],
          [Number(cx.toFixed(1)), Number(cz.toFixed(1))],
          [Number((cx + clampedR * 1.4).toFixed(1)), Number((cz + clampedR * 0.35).toFixed(1))],
        ]
      : undefined,
    radiusX: Number((kind === 'pond' ? clampedR * 0.72 : clampedR).toFixed(1)),
    radiusZ: Number((kind === 'pond' ? clampedR * 0.65 : clampedR * 0.82).toFixed(1)),
    width: Number((kind === 'stream' ? Math.max(3.2, clampedR * 0.38) : Math.max(4.8, clampedR * 0.55)).toFixed(1)),
    waterLevelOffset: archetype.waterLevelOffset,
    waterColor: archetype.waterColor,
    deepMurkColor: archetype.deepMurkColor,
    opacity: archetype.opacity,
    clarity: archetype.clarity,
    murkiness: archetype.murkiness,
    depth: archetype.depth,
    foamAmount: archetype.foamAmount,
    waveSpeed: archetype.waveSpeed,
    windRipple: archetype.windRipple,
    flowSpeed: archetype.flowSpeed,
    flowAngleDeg: 25,
    bankSlope: 0.45,
    bankSmoothness: 0.72,
    shoreNoise: 0.36,
  };

  const withBody: TerrainData = {
    ...terrain,
    waterBodies: [...existing, newBody],
  };
  const carved = carveWaterBodyIntoTerrain(withBody, newBody);
  return {
    terrain: {
      ...carved,
      waterBodies: [...existing, newBody],
      revision: carved.revision + 1,
    },
    waterBody: newBody,
  };
}

/**
 * Pure transition helper for pressing B / 1-5 / Esc in Play Mode's World Builder Studio.
 */
export function resolveBuilderKeyTransition(
  currentPhase: WorldBuilderPhase,
  activeCategory: WorldBuilderCategory | null,
  keyCode: string
): { phase: WorldBuilderPhase; category: WorldBuilderCategory | null; handled: boolean } {
  if (keyCode === 'KeyB') {
    if (currentPhase === 'closed') {
      return { phase: 'launcher', category: null, handled: true };
    }
    if (currentPhase === 'launcher') {
      return { phase: 'closed', category: null, handled: true };
    }
    // From active category, pressing B returns to the floating 5-icon bar so user can switch cleanly
    return { phase: 'launcher', category: activeCategory, handled: true };
  }

  if (keyCode === 'Escape') {
    if (currentPhase !== 'closed') {
      return { phase: 'closed', category: null, handled: true };
    }
    return { phase: currentPhase, category: activeCategory, handled: false };
  }

  if (currentPhase === 'launcher') {
    const digitMap: Record<string, WorldBuilderCategory> = {
      Digit1: 'buildings',
      Digit2: 'terrain',
      Digit3: 'water',
      Digit4: 'flora',
      Digit5: 'fx',
    };
    const chosen = digitMap[keyCode];
    if (chosen) {
      return { phase: 'active', category: chosen, handled: true };
    }
  }

  return { phase: currentPhase, category: activeCategory, handled: false };
}

export function patchGrassFieldConfig(
  current: GrassFieldConfig | undefined,
  patch: Partial<GrassFieldConfig>
): GrassFieldConfig {
  return {
    enabled: true,
    quality: 'lush',
    grassCoverage: 1.0,
    viewDistance: 62,
    bladeHeight: 0.85,
    bladeWidth: 0.028,
    windWaveStrength: 0.85,
    tipGlow: 0.45,
    interactiveParting: true,
    primaryColor: '#5B9A3A',
    secondaryColor: '#86BE47',
    ...(current ?? {}),
    ...patch,
  };
}

export function applyCavePresetToGrotto(
  cave: CaveGrotto,
  preset: CaveSurfacePresetId
): CaveGrotto {
  const presets: Record<CaveSurfacePresetId, Partial<CaveGrotto>> = {
    lushGrotto: {
      mossDensity: 1.05,
      grassDensity: 0.72,
      puddleDensity: 0.65,
      stalactiteDensity: 0.65,
      stalagmiteDensity: 0.55,
      crystalDensity: 0.35,
      hasCeilingDrips: true,
      hasSpring: true,
      hasHangingBats: true,
    },
    crystalSanctum: {
      mossDensity: 0.3,
      grassDensity: 0.15,
      puddleDensity: 0.75,
      stalactiteDensity: 0.85,
      stalagmiteDensity: 0.78,
      crystalDensity: 1.25,
      hasCeilingDrips: true,
      hasSpring: true,
      hasHangingBats: false,
    },
    floodedPuddle: {
      mossDensity: 0.9,
      grassDensity: 0.45,
      puddleDensity: 1.35,
      stalactiteDensity: 0.75,
      stalagmiteDensity: 0.45,
      crystalDensity: 0.45,
      hasCeilingDrips: true,
      hasSpring: true,
      hasHangingBats: true,
    },
    stalactiteVault: {
      mossDensity: 0.45,
      grassDensity: 0.12,
      puddleDensity: 0.35,
      stalactiteDensity: 1.25,
      stalagmiteDensity: 1.05,
      crystalDensity: 0.25,
      hasCeilingDrips: true,
      hasSpring: false,
      hasHangingBats: true,
    },
    mossyDrip: {
      mossDensity: 1.15,
      grassDensity: 0.55,
      puddleDensity: 0.85,
      stalactiteDensity: 0.7,
      stalagmiteDensity: 0.6,
      crystalDensity: 0.2,
      hasCeilingDrips: true,
      hasSpring: true,
      hasHangingBats: true,
    },
    custom: {},
  };
  return {
    ...cave,
    surfacePreset: preset,
    ...presets[preset],
  };
}

export function isTreeScatterKind(kind: ScatterItem['kind']): boolean {
  return (
    kind === 'tree' ||
    kind === 'pine' ||
    kind === 'oak' ||
    kind === 'birch' ||
    kind === 'deadTree'
  );
}

export function createDefaultInGameTreeMossConfig(): Required<TreeMossConfig> {
  return {
    enabled: true,
    mode: 'lots',
    treeChance: 0.65,
    placement: 'lowerTrunk',
    thickness: 1.0,
    density: 0.72,
    heightReach: 0.65,
    color: '#5D8E34',
    sideAngleDeg: 35,
  };
}

/**
 * Applies 3D velvety moss to all tree scatter items inside the brush radius.
 * Respects `treeChance` (0..1) deterministically per tree so painting with e.g. 60% Amount of Trees
 * coats 60% of trees inside the stroke (or 100% when treeChance === 1 or only 1 tree is under the brush).
 */
export function paintTreeMossInRadius(
  scatter: ScatterItem[],
  x: number,
  z: number,
  radius: number,
  mossConfig: TreeMossConfig
): { scatter: ScatterItem[]; modifiedCount: number } {
  const r = Math.max(0.5, radius);
  const chance = Math.max(0.05, Math.min(1, mossConfig.treeChance ?? 1));
  const candidateIndices: number[] = [];
  for (let i = 0; i < scatter.length; i++) {
    const item = scatter[i];
    if (!isTreeScatterKind(item.kind)) continue;
    if (Math.hypot(item.x - x, item.z - z) <= r) {
      candidateIndices.push(i);
    }
  }
  if (candidateIndices.length === 0) {
    return { scatter, modifiedCount: 0 };
  }

  const next = [...scatter];
  let modifiedCount = 0;
  for (let k = 0; k < candidateIndices.length; k++) {
    const idx = candidateIndices[k];
    const item = scatter[idx];
    // If only 1 tree is directly under the brush, always paint it; otherwise respect Amount of Trees %
    let shouldApply = true;
    if (candidateIndices.length > 1 && chance < 0.999) {
      let h = 2166136261;
      for (let c = 0; c < item.id.length; c++) {
        h ^= item.id.charCodeAt(c);
        h = Math.imul(h, 16777619);
      }
      const u = ((h >>> 0) % 10000) / 10000;
      shouldApply = u < chance;
    }
    if (!shouldApply) continue;

    const nextOverride: TreeMossConfig = {
      enabled: true,
      mode: 'all',
      treeChance: 1,
      placement: (mossConfig.placement ?? 'lowerTrunk') as TreeMossPlacement,
      thickness: Math.max(0.15, Math.min(2.0, mossConfig.thickness ?? 1.0)),
      density: Math.max(0.15, Math.min(1.0, mossConfig.density ?? 0.72)),
      heightReach: Math.max(0.15, Math.min(1.0, mossConfig.heightReach ?? 0.65)),
      color: mossConfig.color ?? '#5D8E34',
      sideAngleDeg: mossConfig.sideAngleDeg ?? 35,
    };

    const prev = item.mossOverride;
    const unchanged =
      prev &&
      prev.enabled === true &&
      prev.placement === nextOverride.placement &&
      Math.abs((prev.thickness ?? 1) - (nextOverride.thickness ?? 1)) < 0.01 &&
      Math.abs((prev.density ?? 0.7) - (nextOverride.density ?? 0.7)) < 0.01 &&
      Math.abs((prev.heightReach ?? 0.6) - (nextOverride.heightReach ?? 0.6)) < 0.01 &&
      (prev.color ?? '').toLowerCase() === (nextOverride.color ?? '').toLowerCase() &&
      Math.abs((prev.sideAngleDeg ?? 35) - (nextOverride.sideAngleDeg ?? 35)) < 1;

    if (!unchanged) {
      next[idx] = {
        ...item,
        mossOverride: nextOverride,
      };
      modifiedCount++;
    }
  }

  return {
    scatter: modifiedCount > 0 ? next : scatter,
    modifiedCount,
  };
}

/**
 * Clears tree moss from all tree scatter items inside the brush radius.
 */
export function clearTreeMossInRadius(
  scatter: ScatterItem[],
  x: number,
  z: number,
  radius: number
): { scatter: ScatterItem[]; modifiedCount: number } {
  const r = Math.max(0.5, radius);
  let modifiedCount = 0;
  const next = scatter.map((item) => {
    if (!isTreeScatterKind(item.kind)) return item;
    if (Math.hypot(item.x - x, item.z - z) > r) return item;
    if (item.mossOverride && item.mossOverride.enabled === false) return item;
    modifiedCount++;
    return {
      ...item,
      mossOverride: {
        enabled: false,
        mode: 'none' as const,
        treeChance: 0,
      },
    };
  });
  return {
    scatter: modifiedCount > 0 ? next : scatter,
    modifiedCount,
  };
}

/**
 * Applies or clears 3D tree moss across all trees in the forest scatter list according to `treeChance` (0..1).
 */
export function applyTreeMossToForestScatter(
  scatter: ScatterItem[],
  mossConfig: TreeMossConfig
): { scatter: ScatterItem[]; mossyTreeCount: number; totalTrees: number } {
  const chance =
    mossConfig.enabled === false || mossConfig.mode === 'none'
      ? 0
      : Math.max(0, Math.min(1, mossConfig.treeChance ?? 0.65));
  let mossyTreeCount = 0;
  let totalTrees = 0;

  const next = scatter.map((item, idx) => {
    if (!isTreeScatterKind(item.kind)) return item;
    totalTrees++;
    let h = 2166136261 ^ (idx * 16777619);
    for (let c = 0; c < item.id.length; c++) {
      h ^= item.id.charCodeAt(c);
      h = Math.imul(h, 16777619);
    }
    const unit = ((h >>> 0) % 10000) / 10000;
    const getsMoss = chance > 0.001 && (chance >= 0.999 || unit < chance);
    if (getsMoss) {
      mossyTreeCount++;
      return {
        ...item,
        mossOverride: {
          enabled: true,
          mode: 'all' as const,
          treeChance: 1,
          placement: (mossConfig.placement ?? 'lowerTrunk') as TreeMossPlacement,
          thickness: Math.max(0.15, Math.min(2.0, mossConfig.thickness ?? 1.0)),
          density: Math.max(0.15, Math.min(1.0, mossConfig.density ?? 0.72)),
          heightReach: Math.max(0.15, Math.min(1.0, mossConfig.heightReach ?? 0.65)),
          color: mossConfig.color ?? '#5D8E34',
          sideAngleDeg: mossConfig.sideAngleDeg ?? 35,
        },
      };
    }
    return {
      ...item,
      mossOverride: {
        enabled: false,
        mode: 'none' as const,
        treeChance: 0,
      },
    };
  });

  return { scatter: next, mossyTreeCount, totalTrees };
}

export function isGroundFloraScatterKind(kind: ScatterItem['kind']): boolean {
  return (
    kind === 'bush' ||
    kind === 'berryBush' ||
    kind === 'fern' ||
    kind === 'broadleaf' ||
    kind === 'mushroom' ||
    kind === 'flower' ||
    kind === 'plant' ||
    kind === 'tallGrass' ||
    kind === 'custom'
  );
}

export function isWaterFloraScatterKind(kind: ScatterItem['kind']): boolean {
  return kind === 'reed' || kind === 'cattail' || kind === 'lilypad';
}

export function matchesFloraEraseScope(
  item: ScatterItem,
  tab: FloraSubTab,
  scope: FloraEraseScope
): boolean {
  if (item.kind === 'rock') return false;
  if (scope === 'all') {
    return (
      isTreeScatterKind(item.kind) ||
      isGroundFloraScatterKind(item.kind) ||
      isWaterFloraScatterKind(item.kind)
    );
  }
  if (tab === 'trees') return isTreeScatterKind(item.kind);
  if (tab === 'waterPlants') return isWaterFloraScatterKind(item.kind);
  if (tab === 'grass') return item.kind === 'tallGrass';
  return isGroundFloraScatterKind(item.kind);
}

export function eraseScatterInRadius(
  scatter: ScatterItem[],
  x: number,
  z: number,
  radius: number,
  predicate: (item: ScatterItem) => boolean
): { scatter: ScatterItem[]; removedCount: number } {
  const r = Math.max(0.25, radius);
  let removedCount = 0;
  const next = scatter.filter((item) => {
    if (!predicate(item)) return true;
    const d = Math.hypot(item.x - x, item.z - z);
    if (d <= r) {
      removedCount++;
      return false;
    }
    return true;
  });
  return {
    scatter: removedCount > 0 ? next : scatter,
    removedCount,
  };
}

export function eraseClosestScatterAt(
  scatter: ScatterItem[],
  x: number,
  z: number,
  maxRadius: number,
  predicate: (item: ScatterItem) => boolean
): { scatter: ScatterItem[]; removedItem: ScatterItem | null } {
  const maxR = Math.max(0.5, maxRadius);
  let bestIdx = -1;
  let bestDist = Infinity;
  for (let i = 0; i < scatter.length; i++) {
    const item = scatter[i];
    if (!predicate(item)) continue;
    const hitGrace = Math.max(maxR, (item.size ?? 1) * (isTreeScatterKind(item.kind) ? 1.55 : 0.95));
    const d = Math.hypot(item.x - x, item.z - z);
    if (d <= hitGrace && d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  if (bestIdx < 0) {
    return { scatter, removedItem: null };
  }
  const removedItem = scatter[bestIdx];
  const next = [...scatter.slice(0, bestIdx), ...scatter.slice(bestIdx + 1)];
  return { scatter: next, removedItem };
}

export function eraseCaveDetailsInRadius(
  rawTerrain: TerrainData,
  x: number,
  z: number,
  radius: number
): { terrain: TerrainData; modifiedCount: number } {
  const caves = [...(rawTerrain.caves ?? [])];
  if (caves.length === 0) return { terrain: rawTerrain, modifiedCount: 0 };
  const r = Math.max(1.5, radius);
  let modifiedCount = 0;

  for (let ci = 0; ci < caves.length; ci++) {
    const cave = caves[ci];
    const nodes = cave.tunnelNodes ? cave.tunnelNodes.map((n) => ({ ...n })) : [];
    let caveTouched = false;
    for (let ni = 0; ni < nodes.length; ni++) {
      const nd = nodes[ni];
      const d = Math.hypot(nd.x - x, nd.z - z);
      if (d <= Math.max(r * 1.25, nd.radius * 1.1)) {
        const hadDetail =
          (nd.moss ?? 0) > 0.01 ||
          (nd.puddle ?? 0) > 0.01 ||
          (nd.grass ?? 0) > 0.01 ||
          (nd.stalactites ?? 0) > 0.01 ||
          (nd.stalagmites ?? 0) > 0.01 ||
          (nd.crystals ?? 0) > 0.01 ||
          Boolean(nd.hasDrips) ||
          Boolean(nd.hasBats) ||
          Boolean(nd.hasTorch);
        if (hadDetail) {
          nd.moss = 0;
          nd.puddle = 0;
          nd.grass = 0;
          nd.stalactites = 0;
          nd.stalagmites = 0;
          nd.crystals = 0;
          nd.hasDrips = false;
          nd.hasBats = false;
          nd.hasTorch = false;
          caveTouched = true;
          modifiedCount++;
        }
      }
    }
    if (caveTouched) {
      caves[ci] = {
        ...cave,
        surfacePreset: 'custom',
        tunnelNodes: nodes,
        hasCeilingDrips: nodes.some((n) => Boolean(n.hasDrips)),
        hasHangingBats: nodes.some((n) => Boolean(n.hasBats)),
        hasSpring: nodes.some((n) => (n.puddle ?? 0) > 0.05),
      };
    }
  }

  if (modifiedCount === 0) {
    return { terrain: rawTerrain, modifiedCount: 0 };
  }
  return {
    terrain: {
      ...rawTerrain,
      caves,
      revision: rawTerrain.revision + 1,
    },
    modifiedCount,
  };
}



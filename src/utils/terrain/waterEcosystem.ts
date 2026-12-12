import type {
  PaintedWaterStroke,
  TerrainData,
  WaterBodyConfig,
  WaterBodyKind,
  WaterEcosystemPresetId,
  WaterEcosystemPropKind,
  WaterEcosystemPropSlot,
  WaterMakerConfig,
  WaterSoilType,
  WaterSurfaceStyle,
} from '../../types/maker';
import {
  IslandTerrain,
  ensureUpgradedTerrain,
  getTerrainRadius,
  quinticSmooth,
} from './core';

export const WATER_SOIL_OPTIONS: Array<{
  value: WaterSoilType;
  label: string;
  swatch: string;
}> = [
  { value: 'grass', label: 'Lush Grass', swatch: '#4EA847' },
  { value: 'moss', label: 'Damp Moss', swatch: '#3E7A45' },
  { value: 'dirt', label: 'Riverbank Dirt', swatch: '#7B5438' },
  { value: 'mud', label: 'Dark Mud / Silt', swatch: '#4B3626' },
  { value: 'sand', label: 'Golden Sand', swatch: '#D6BE8A' },
  { value: 'pebbles', label: 'River Pebbles', swatch: '#8D897E' },
  { value: 'rock', label: 'Bedrock / Stone', swatch: '#6B7280' },
];

export function waterSoilTypeToLayerIndex(soil: WaterSoilType): number {
  switch (soil) {
    case 'grass':
      return 0;
    case 'sand':
      return 1;
    case 'rock':
      return 2;
    case 'moss':
      return 4;
    case 'pebbles':
      return 5;
    case 'dirt':
      return 6;
    case 'mud':
      return 8;
  }
}

export function waterSoilTypeToColor(soil: WaterSoilType): string {
  return WATER_SOIL_OPTIONS.find((o) => o.value === soil)?.swatch ?? '#7B5438';
}

export const WATER_SURFACE_STYLE_META: Array<{
  id: WaterSurfaceStyle;
  label: string;
  patch: Partial<WaterMakerConfig>;
}> = [
  {
    id: 'glassy',
    label: 'Glassy Calm',
    patch: {
      surfaceStyle: 'glassy',
      waveSpeed: 0.25,
      windRipple: 0.16,
      flowSpeed: 0.08,
      foamAmount: 0.22,
      opacity: 0.78,
    },
  },
  {
    id: 'rippling',
    label: 'Gentle Ripples',
    patch: {
      surfaceStyle: 'rippling',
      waveSpeed: 0.68,
      windRipple: 0.56,
      flowSpeed: 0.3,
      foamAmount: 0.52,
      opacity: 0.82,
    },
  },
  {
    id: 'flowing',
    label: 'Flowing Current',
    patch: {
      surfaceStyle: 'flowing',
      waveSpeed: 1.05,
      windRipple: 0.72,
      flowSpeed: 1.35,
      foamAmount: 0.78,
      opacity: 0.84,
    },
  },
  {
    id: 'rapids',
    label: 'Brisk Rapids',
    patch: {
      surfaceStyle: 'rapids',
      waveSpeed: 1.75,
      windRipple: 1.35,
      flowSpeed: 2.35,
      foamAmount: 1.32,
      opacity: 0.86,
    },
  },
  {
    id: 'murkySwamp',
    label: 'Still Murk',
    patch: {
      surfaceStyle: 'murkySwamp',
      waveSpeed: 0.18,
      windRipple: 0.14,
      flowSpeed: 0.05,
      foamAmount: 0.18,
      clarity: 0.18,
      murkiness: 0.88,
      opacity: 0.94,
      swampMist: true,
    },
  },
  {
    id: 'oceanSwell',
    label: 'Ocean Swell',
    patch: {
      surfaceStyle: 'oceanSwell',
      waveSpeed: 1.28,
      windRipple: 1.05,
      flowSpeed: 0.65,
      foamAmount: 1.15,
      opacity: 0.88,
    },
  },
];

export const WATER_ECOSYSTEM_PROP_CATALOG: Array<{
  kind: WaterEcosystemPropKind;
  label: string;
  zone: 'surfaceAir' | 'bankShallow' | 'bedWater' | 'oceanCoastal';
  hint: string;
}> = [
  // Surface & Air
  { kind: 'lilypads', label: 'Lilypads & Blooms', zone: 'surfaceAir', hint: 'Floating pads with blossoms' },
  { kind: 'duckweed', label: 'Duckweed Mats', zone: 'surfaceAir', hint: 'Floating surface algae patches' },
  { kind: 'dragonflies', label: 'Dragonflies', zone: 'surfaceAir', hint: 'Darting iridescent flyers' },
  // Banks & Shallows
  { kind: 'reeds', label: 'Shore Reeds', zone: 'bankShallow', hint: 'Tall swaying shoreline reeds' },
  { kind: 'cattails', label: 'Cattails', zone: 'bankShallow', hint: 'Bulrush stalks & velvet heads' },
  { kind: 'largeRocks', label: 'Large Rocks', zone: 'bankShallow', hint: 'Mossy bank & rapid boulders' },
  { kind: 'bankWeeds', label: 'Bank Weeds', zone: 'bankShallow', hint: 'Wild wet-edge tufts & sedge' },
  { kind: 'wildflowers', label: 'Shore Wildflowers', zone: 'bankShallow', hint: 'Colorful waterside blossoms' },
  { kind: 'ferns', label: 'Damp Ferns', zone: 'bankShallow', hint: 'Lush shaded bank fronds' },
  { kind: 'mossyLogs', label: 'Mossy Logs', zone: 'bankShallow', hint: 'Half-submerged fallen timber' },
  // Submerged Bed & Water Column
  { kind: 'pebbles', label: 'Riverbed Pebbles', zone: 'bedWater', hint: 'Smooth multi-toned floor stones' },
  { kind: 'underwaterWeeds', label: 'Underwater Weeds', zone: 'bedWater', hint: 'Swaying aquatic ribbon grass' },
  { kind: 'fish', label: 'Swimming Fish', zone: 'bedWater', hint: 'Schooling trout, koi & reef fish' },
  // Ocean & Coastal Reef Life
  { kind: 'coral', label: 'Coral Reefs', zone: 'oceanCoastal', hint: 'Colorful branching & fan coral' },
  { kind: 'seaweed', label: 'Ocean Seaweed', zone: 'oceanCoastal', hint: 'Tall swaying kelp fronds' },
  { kind: 'shells', label: 'Seashells', zone: 'oceanCoastal', hint: 'Scattered coastal scallop shells' },
];

export function createDefaultWaterEcosystemProps(
  overrides?: Partial<Record<WaterEcosystemPropKind, { enabled: boolean; density: number }>>
): WaterEcosystemPropSlot[] {
  const defaults: Record<WaterEcosystemPropKind, { enabled: boolean; density: number }> = {
    lilypads: { enabled: false, density: 0.65 },
    duckweed: { enabled: false, density: 0.55 },
    dragonflies: { enabled: true, density: 0.6 },
    reeds: { enabled: true, density: 0.78 },
    cattails: { enabled: true, density: 0.55 },
    largeRocks: { enabled: true, density: 0.62 },
    bankWeeds: { enabled: true, density: 0.58 },
    wildflowers: { enabled: false, density: 0.45 },
    ferns: { enabled: false, density: 0.5 },
    mossyLogs: { enabled: false, density: 0.4 },
    pebbles: { enabled: true, density: 0.85 },
    underwaterWeeds: { enabled: true, density: 0.64 },
    fish: { enabled: true, density: 0.72 },
    coral: { enabled: false, density: 0.75 },
    seaweed: { enabled: false, density: 0.72 },
    shells: { enabled: false, density: 0.65 },
  };
  return WATER_ECOSYSTEM_PROP_CATALOG.map((item) => {
    const ov = overrides?.[item.kind];
    const base = defaults[item.kind];
    return {
      id: `wprop-${item.kind}`,
      kind: item.kind,
      enabled: ov ? ov.enabled : base.enabled,
      density: ov ? ov.density : base.density,
    };
  });
}

export function resolveWaterEcosystemProps(
  cfg?: Partial<WaterMakerConfig> | null
): WaterEcosystemPropSlot[] {
  const raw = cfg?.ecosystemProps;
  if (!raw || raw.length === 0) return createDefaultWaterEcosystemProps();
  const byKind = new Map<WaterEcosystemPropKind, WaterEcosystemPropSlot>();
  for (const slot of raw) {
    byKind.set(slot.kind, slot);
  }
  return WATER_ECOSYSTEM_PROP_CATALOG.map((item) => {
    const found = byKind.get(item.kind);
    return (
      found ?? {
        id: `wprop-${item.kind}`,
        kind: item.kind,
        enabled: false,
        density: 0.55,
      }
    );
  });
}

export function createDefaultWaterMakerConfig(): WaterMakerConfig {
  return {
    presetId: 'river',
    defaultWidth: 5.5,
    depth: 2.1,
    lockDepth: true,
    waterLevelOffset: 0.04,
    bankSlope: 0.48,
    bankBench: 0.34,
    bedRoughness: 0.35,
    edgeRoughness: 0.48,
    topRimSoil: 'grass',
    bankSoil: 'dirt',
    bedSoil: 'pebbles',
    topRimAltitude: 0.35,
    bankTransitionAltitude: -0.22,
    layerContrast: 0.95,
    grassOverhangEnabled: true,
    bankTintColor: '#5C3E2B',
    bedTintColor: '#8B877E',
    surfaceStyle: 'flowing',
    waterColor: '#258DA8',
    deepColor: '#0B354D',
    clarity: 0.78,
    murkiness: 0.2,
    opacity: 0.84,
    foamAmount: 0.78,
    waveSpeed: 1.0,
    windRipple: 0.68,
    flowSpeed: 1.28,
    swampMist: false,
    ecosystemProps: createDefaultWaterEcosystemProps(),
    includeOceanLife: false,
  };
}

export interface WaterEcosystemPresetDef {
  id: WaterEcosystemPresetId;
  label: string;
  subtitle: string;
  recommendedBrush: 'carveRiver' | 'paintWaterLake';
  swatch: string;
  config: WaterMakerConfig;
}

const ALL_PROPS_OFF = createDefaultWaterEcosystemProps(
  Object.fromEntries(
    WATER_ECOSYSTEM_PROP_CATALOG.map((c) => [c.kind, { enabled: false, density: 0.55 }])
  ) as Record<WaterEcosystemPropKind, { enabled: boolean; density: number }>
);

export const SCRATCH_WATER_CONFIG: WaterMakerConfig = {
  presetId: 'scratch',
  defaultWidth: 4.5,
  depth: 1.6,
  lockDepth: true,
  waterLevelOffset: 0.04,
  bankSlope: 0.5,
  bankBench: 0.2,
  bedRoughness: 0.15,
  edgeRoughness: 0.25,
  topRimSoil: 'grass',
  bankSoil: 'dirt',
  bedSoil: 'pebbles',
  topRimAltitude: 0.35,
  bankTransitionAltitude: -0.2,
  layerContrast: 0.75,
  grassOverhangEnabled: false,
  bankTintColor: '#6E4E37',
  bedTintColor: '#8B877E',
  surfaceStyle: 'rippling',
  waterColor: '#2C8EB0',
  deepColor: '#0D3652',
  clarity: 0.8,
  murkiness: 0.18,
  opacity: 0.82,
  foamAmount: 0.45,
  waveSpeed: 0.65,
  windRipple: 0.45,
  flowSpeed: 0.4,
  swampMist: false,
  ecosystemProps: ALL_PROPS_OFF,
  includeOceanLife: false,
};

export const WATER_ECOSYSTEM_PRESETS: WaterEcosystemPresetDef[] = [
  {
    id: 'swamp',
    label: 'Swamp Mire',
    subtitle: 'Murky green bog, mist, lilypads & cattails',
    recommendedBrush: 'paintWaterLake',
    swatch: '#426B41',
    config: {
      presetId: 'swamp',
      defaultWidth: 9.5,
      depth: 1.25,
      lockDepth: true,
      waterLevelOffset: 0.04,
      bankSlope: 0.82,
      bankBench: 0.72,
      bedRoughness: 0.45,
      edgeRoughness: 0.82,
      topRimSoil: 'moss',
      bankSoil: 'mud',
      bedSoil: 'mud',
      topRimAltitude: 0.28,
      bankTransitionAltitude: -0.08,
      layerContrast: 0.55,
      grassOverhangEnabled: true,
      bankTintColor: '#3B3224',
      bedTintColor: '#4E4B3A',
      surfaceStyle: 'murkySwamp',
      waterColor: '#3F6B42',
      deepColor: '#162617',
      clarity: 0.16,
      murkiness: 0.9,
      opacity: 0.94,
      foamAmount: 0.16,
      waveSpeed: 0.16,
      windRipple: 0.12,
      flowSpeed: 0.05,
      swampMist: true,
      includeOceanLife: false,
      ecosystemProps: createDefaultWaterEcosystemProps({
        lilypads: { enabled: true, density: 1.15 },
        duckweed: { enabled: true, density: 1.2 },
        dragonflies: { enabled: true, density: 1.05 },
        reeds: { enabled: true, density: 1.15 },
        cattails: { enabled: true, density: 1.2 },
        largeRocks: { enabled: true, density: 0.35 },
        bankWeeds: { enabled: true, density: 1.05 },
        wildflowers: { enabled: false, density: 0.35 },
        ferns: { enabled: true, density: 0.88 },
        mossyLogs: { enabled: true, density: 0.92 },
        pebbles: { enabled: false, density: 0.25 },
        underwaterWeeds: { enabled: true, density: 0.85 },
        fish: { enabled: false, density: 0.3 },
        coral: { enabled: false, density: 0.5 },
        seaweed: { enabled: false, density: 0.5 },
        shells: { enabled: false, density: 0.4 },
      }),
    },
  },
  {
    id: 'creek',
    label: 'Mountain Creek',
    subtitle: 'Narrow crisp rapids, boulders & pebbles',
    recommendedBrush: 'carveRiver',
    swatch: '#34B5A9',
    config: {
      presetId: 'creek',
      defaultWidth: 3.1,
      depth: 1.15,
      lockDepth: true,
      waterLevelOffset: 0.04,
      bankSlope: 0.34,
      bankBench: 0.22,
      bedRoughness: 0.72,
      edgeRoughness: 0.74,
      topRimSoil: 'moss',
      bankSoil: 'rock',
      bedSoil: 'pebbles',
      topRimAltitude: 0.3,
      bankTransitionAltitude: -0.14,
      layerContrast: 1.12,
      grassOverhangEnabled: true,
      bankTintColor: '#5B4C3E',
      bedTintColor: '#8A8C88',
      surfaceStyle: 'rapids',
      waterColor: '#36B8AF',
      deepColor: '#124A56',
      clarity: 0.94,
      murkiness: 0.06,
      opacity: 0.76,
      foamAmount: 1.25,
      waveSpeed: 1.65,
      windRipple: 1.18,
      flowSpeed: 2.2,
      swampMist: false,
      includeOceanLife: false,
      ecosystemProps: createDefaultWaterEcosystemProps({
        lilypads: { enabled: false, density: 0.3 },
        duckweed: { enabled: false, density: 0.2 },
        dragonflies: { enabled: true, density: 0.65 },
        reeds: { enabled: true, density: 0.42 },
        cattails: { enabled: false, density: 0.3 },
        largeRocks: { enabled: true, density: 1.22 },
        bankWeeds: { enabled: true, density: 0.65 },
        wildflowers: { enabled: true, density: 0.45 },
        ferns: { enabled: true, density: 0.95 },
        mossyLogs: { enabled: true, density: 0.5 },
        pebbles: { enabled: true, density: 1.35 },
        underwaterWeeds: { enabled: true, density: 0.55 },
        fish: { enabled: true, density: 0.62 },
        coral: { enabled: false, density: 0.5 },
        seaweed: { enabled: false, density: 0.5 },
        shells: { enabled: false, density: 0.4 },
      }),
    },
  },
  {
    id: 'stream',
    label: 'Woodland Stream',
    subtitle: 'Clear winding brook, wildflowers & ferns',
    recommendedBrush: 'carveRiver',
    swatch: '#2FA69B',
    config: {
      presetId: 'stream',
      defaultWidth: 4.0,
      depth: 1.45,
      lockDepth: true,
      waterLevelOffset: 0.04,
      bankSlope: 0.52,
      bankBench: 0.36,
      bedRoughness: 0.4,
      edgeRoughness: 0.58,
      topRimSoil: 'grass',
      bankSoil: 'dirt',
      bedSoil: 'pebbles',
      topRimAltitude: 0.32,
      bankTransitionAltitude: -0.18,
      layerContrast: 0.95,
      grassOverhangEnabled: true,
      bankTintColor: '#664631',
      bedTintColor: '#988F7D',
      surfaceStyle: 'flowing',
      waterColor: '#2FA99B',
      deepColor: '#0F414B',
      clarity: 0.9,
      murkiness: 0.1,
      opacity: 0.78,
      foamAmount: 0.68,
      waveSpeed: 0.96,
      windRipple: 0.62,
      flowSpeed: 1.35,
      swampMist: false,
      includeOceanLife: false,
      ecosystemProps: createDefaultWaterEcosystemProps({
        lilypads: { enabled: false, density: 0.35 },
        duckweed: { enabled: false, density: 0.25 },
        dragonflies: { enabled: true, density: 0.9 },
        reeds: { enabled: true, density: 0.72 },
        cattails: { enabled: true, density: 0.42 },
        largeRocks: { enabled: true, density: 0.75 },
        bankWeeds: { enabled: true, density: 0.78 },
        wildflowers: { enabled: true, density: 0.85 },
        ferns: { enabled: true, density: 0.85 },
        mossyLogs: { enabled: true, density: 0.48 },
        pebbles: { enabled: true, density: 1.12 },
        underwaterWeeds: { enabled: true, density: 0.85 },
        fish: { enabled: true, density: 0.82 },
        coral: { enabled: false, density: 0.5 },
        seaweed: { enabled: false, density: 0.5 },
        shells: { enabled: false, density: 0.4 },
      }),
    },
  },
  {
    id: 'river',
    label: 'Great River',
    subtitle: 'Wide deep channel, grass overhang & fish',
    recommendedBrush: 'carveRiver',
    swatch: '#2389A8',
    config: {
      presetId: 'river',
      defaultWidth: 6.4,
      depth: 2.35,
      lockDepth: true,
      waterLevelOffset: 0.04,
      bankSlope: 0.42,
      bankBench: 0.28,
      bedRoughness: 0.34,
      edgeRoughness: 0.46,
      topRimSoil: 'grass',
      bankSoil: 'dirt',
      bedSoil: 'pebbles',
      topRimAltitude: 0.38,
      bankTransitionAltitude: -0.25,
      layerContrast: 1.15,
      grassOverhangEnabled: true,
      bankTintColor: '#5C3E2B',
      bedTintColor: '#8B877E',
      surfaceStyle: 'flowing',
      waterColor: '#2389A8',
      deepColor: '#0A2E47',
      clarity: 0.76,
      murkiness: 0.22,
      opacity: 0.84,
      foamAmount: 0.84,
      waveSpeed: 1.05,
      windRipple: 0.72,
      flowSpeed: 1.45,
      swampMist: false,
      includeOceanLife: false,
      ecosystemProps: createDefaultWaterEcosystemProps({
        lilypads: { enabled: false, density: 0.3 },
        duckweed: { enabled: false, density: 0.2 },
        dragonflies: { enabled: true, density: 0.65 },
        reeds: { enabled: true, density: 0.88 },
        cattails: { enabled: true, density: 0.68 },
        largeRocks: { enabled: true, density: 0.82 },
        bankWeeds: { enabled: true, density: 0.62 },
        wildflowers: { enabled: false, density: 0.4 },
        ferns: { enabled: false, density: 0.45 },
        mossyLogs: { enabled: true, density: 0.35 },
        pebbles: { enabled: true, density: 0.98 },
        underwaterWeeds: { enabled: true, density: 0.72 },
        fish: { enabled: true, density: 1.05 },
        coral: { enabled: false, density: 0.5 },
        seaweed: { enabled: false, density: 0.5 },
        shells: { enabled: false, density: 0.4 },
      }),
    },
  },
  {
    id: 'pond',
    label: 'Lily Pond',
    subtitle: 'Glassy serene pool, lily blooms, koi & dragonflies',
    recommendedBrush: 'paintWaterLake',
    swatch: '#309A8D',
    config: {
      presetId: 'pond',
      defaultWidth: 6.2,
      depth: 1.55,
      lockDepth: true,
      waterLevelOffset: 0.04,
      bankSlope: 0.72,
      bankBench: 0.58,
      bedRoughness: 0.25,
      edgeRoughness: 0.5,
      topRimSoil: 'grass',
      bankSoil: 'mud',
      bedSoil: 'pebbles',
      topRimAltitude: 0.26,
      bankTransitionAltitude: -0.18,
      layerContrast: 0.82,
      grassOverhangEnabled: true,
      bankTintColor: '#503C2C',
      bedTintColor: '#7D7A6E',
      surfaceStyle: 'glassy',
      waterColor: '#319A8E',
      deepColor: '#133C42',
      clarity: 0.82,
      murkiness: 0.24,
      opacity: 0.8,
      foamAmount: 0.25,
      waveSpeed: 0.28,
      windRipple: 0.2,
      flowSpeed: 0.08,
      swampMist: false,
      includeOceanLife: false,
      ecosystemProps: createDefaultWaterEcosystemProps({
        lilypads: { enabled: true, density: 1.25 },
        duckweed: { enabled: true, density: 0.45 },
        dragonflies: { enabled: true, density: 1.15 },
        reeds: { enabled: true, density: 0.92 },
        cattails: { enabled: true, density: 0.98 },
        largeRocks: { enabled: true, density: 0.68 },
        bankWeeds: { enabled: true, density: 0.72 },
        wildflowers: { enabled: true, density: 0.88 },
        ferns: { enabled: true, density: 0.55 },
        mossyLogs: { enabled: false, density: 0.35 },
        pebbles: { enabled: true, density: 0.72 },
        underwaterWeeds: { enabled: true, density: 0.75 },
        fish: { enabled: true, density: 1.1 },
        coral: { enabled: false, density: 0.5 },
        seaweed: { enabled: false, density: 0.5 },
        shells: { enabled: false, density: 0.4 },
      }),
    },
  },
  {
    id: 'lake',
    label: 'Alpine Lake',
    subtitle: 'Broad deep sapphire basin, sandy shore & reeds',
    recommendedBrush: 'paintWaterLake',
    swatch: '#2276B8',
    config: {
      presetId: 'lake',
      defaultWidth: 11.5,
      depth: 3.1,
      lockDepth: true,
      waterLevelOffset: 0.04,
      bankSlope: 0.64,
      bankBench: 0.42,
      bedRoughness: 0.3,
      edgeRoughness: 0.44,
      topRimSoil: 'grass',
      bankSoil: 'sand',
      bedSoil: 'pebbles',
      topRimAltitude: 0.42,
      bankTransitionAltitude: -0.35,
      layerContrast: 0.88,
      grassOverhangEnabled: true,
      bankTintColor: '#8B7355',
      bedTintColor: '#8D9294',
      surfaceStyle: 'rippling',
      waterColor: '#2276B8',
      deepColor: '#092347',
      clarity: 0.74,
      murkiness: 0.18,
      opacity: 0.86,
      foamAmount: 0.65,
      waveSpeed: 0.72,
      windRipple: 0.62,
      flowSpeed: 0.25,
      swampMist: false,
      includeOceanLife: false,
      ecosystemProps: createDefaultWaterEcosystemProps({
        lilypads: { enabled: true, density: 0.35 },
        duckweed: { enabled: false, density: 0.2 },
        dragonflies: { enabled: true, density: 0.55 },
        reeds: { enabled: true, density: 0.82 },
        cattails: { enabled: true, density: 0.52 },
        largeRocks: { enabled: true, density: 0.92 },
        bankWeeds: { enabled: true, density: 0.48 },
        wildflowers: { enabled: true, density: 0.42 },
        ferns: { enabled: false, density: 0.4 },
        mossyLogs: { enabled: true, density: 0.38 },
        pebbles: { enabled: true, density: 0.92 },
        underwaterWeeds: { enabled: true, density: 0.78 },
        fish: { enabled: true, density: 1.05 },
        coral: { enabled: false, density: 0.5 },
        seaweed: { enabled: false, density: 0.5 },
        shells: { enabled: false, density: 0.4 },
      }),
    },
  },
  {
    id: 'oceanReef',
    label: 'Ocean & Coral Reef',
    subtitle: 'Turquoise lagoon & coast with coral, kelp & shells',
    recommendedBrush: 'paintWaterLake',
    swatch: '#1AB2C9',
    config: {
      presetId: 'oceanReef',
      defaultWidth: 12.0,
      depth: 3.3,
      lockDepth: true,
      waterLevelOffset: 0.04,
      bankSlope: 0.78,
      bankBench: 0.54,
      bedRoughness: 0.38,
      edgeRoughness: 0.48,
      topRimSoil: 'sand',
      bankSoil: 'sand',
      bedSoil: 'sand',
      topRimAltitude: 0.55,
      bankTransitionAltitude: -0.3,
      layerContrast: 0.65,
      grassOverhangEnabled: false,
      bankTintColor: '#C8B084',
      bedTintColor: '#C2B89F',
      surfaceStyle: 'oceanSwell',
      waterColor: '#1AB2C9',
      deepColor: '#073A5C',
      clarity: 0.92,
      murkiness: 0.08,
      opacity: 0.85,
      foamAmount: 1.18,
      waveSpeed: 1.25,
      windRipple: 1.02,
      flowSpeed: 0.62,
      swampMist: false,
      includeOceanLife: true,
      ecosystemProps: createDefaultWaterEcosystemProps({
        lilypads: { enabled: false, density: 0.3 },
        duckweed: { enabled: false, density: 0.2 },
        dragonflies: { enabled: false, density: 0.3 },
        reeds: { enabled: false, density: 0.3 },
        cattails: { enabled: false, density: 0.2 },
        largeRocks: { enabled: true, density: 0.78 },
        bankWeeds: { enabled: false, density: 0.3 },
        wildflowers: { enabled: false, density: 0.3 },
        ferns: { enabled: false, density: 0.3 },
        mossyLogs: { enabled: false, density: 0.25 },
        pebbles: { enabled: true, density: 0.55 },
        underwaterWeeds: { enabled: false, density: 0.4 },
        fish: { enabled: true, density: 1.15 },
        coral: { enabled: true, density: 1.15 },
        seaweed: { enabled: true, density: 1.08 },
        shells: { enabled: true, density: 1.12 },
      }),
    },
  },
];

/**
 * Shared water cross-section math used by BOTH the live interactive SVG cross-section preview
 * AND the 3D terrain water carver so what you shape in the panel is exactly what carves in 3D!
 *
 * @param uNorm Normalized lateral distance from channel center (0 = center, 1 = outer rim edge)
 * @param cfg WaterMakerConfig
 * @param rimGroundY Undisturbed ground elevation at the outer rim (defaults to +1.05m for preview)
 */
export function evaluateWaterCrossSectionProfile(
  uNorm: number,
  cfg: Partial<WaterMakerConfig>,
  rimGroundY = 1.05
): {
  heightY: number;
  waterY: number;
  zone: 'rim' | 'bank' | 'bed';
  layer: number;
} {
  const u = Math.min(1.15, Math.abs(uNorm));
  const waterY = IslandTerrain.waterLevel + Math.max(0, cfg.waterLevelOffset ?? 0.04);
  const depth = Math.max(0.3, Math.min(4.8, cfg.depth ?? 2.1));
  const bedY = waterY - depth;
  const bankSlope = Math.max(0.1, Math.min(1.0, cfg.bankSlope ?? 0.48));
  const bankBench = Math.max(0, Math.min(1.0, cfg.bankBench ?? 0.34));
  const bedRough = Math.max(0, Math.min(1.0, cfg.bedRoughness ?? 0.35));

  // Inner channel half-span shrinks slightly as bankSlope becomes gentler or bench widens
  const channelCore = Math.max(0.28, 0.68 - bankSlope * 0.22 - bankBench * 0.14);
  const shelfOuter = Math.min(0.86, channelCore + 0.08 + bankBench * 0.22);
  const shelfY = waterY - Math.min(depth * 0.42, 0.22 + (1 - bankBench) * 0.28);

  let heightY = rimGroundY;
  if (u <= channelCore) {
    const tCore = u / Math.max(0.05, channelCore);
    // Gentle bowl curve across bed floor + subtle organic unevenness from bedRoughness
    const bowl = Math.pow(tCore, 2.2) * (depth * 0.18);
    const rippleBed =
      Math.sin(tCore * Math.PI * 3.0) * 0.11 * bedRough * Math.min(1.2, depth * 0.5);
    heightY = bedY + bowl + rippleBed;
  } else if (u <= shelfOuter) {
    // Transition from deep bed up onto the shallow bench/wading shelf
    const tShelf = (u - channelCore) / Math.max(0.04, shelfOuter - channelCore);
    const shaped = quinticSmooth(tShelf);
    const bedEdgeY = bedY + depth * 0.18;
    heightY = bedEdgeY + (shelfY - bedEdgeY) * Math.pow(shaped, 0.72 + (1 - bankBench) * 0.45);
  } else if (u <= 1.0) {
    // Bank slope rising from shallow shelf up to the surrounding ground rim
    const tBank = (u - shelfOuter) / Math.max(0.04, 1.0 - shelfOuter);
    // Low bankSlope => steep drop/cutbank near water; high bankSlope => gentle tapered beach
    const slopeExp = 0.48 + bankSlope * 1.15;
    const shaped = Math.pow(quinticSmooth(tBank), slopeExp);
    heightY = shelfY + (rimGroundY - shelfY) * shaped;
  } else {
    heightY = rimGroundY;
  }

  const topRimAlt = cfg.topRimAltitude ?? 0.35;
  const bankTransAlt = cfg.bankTransitionAltitude ?? -0.22;
  const relH = heightY - waterY;

  let zone: 'rim' | 'bank' | 'bed' = 'rim';
  if (relH <= bankTransAlt) {
    zone = 'bed';
  } else if (relH < topRimAlt) {
    zone = 'bank';
  } else {
    zone = 'rim';
  }

  const soil: WaterSoilType =
    zone === 'bed'
      ? cfg.bedSoil ?? 'pebbles'
      : zone === 'bank'
      ? cfg.bankSoil ?? 'dirt'
      : cfg.topRimSoil ?? 'grass';

  return {
    heightY,
    waterY,
    zone,
    layer: waterSoilTypeToLayerIndex(soil),
  };
}

/**
 * Keeps waterPreSculptHeights/Layers in sync when the user sculpts land with non-water brushes.
 */
export function syncWaterBaselineAfterNonWaterEdit(
  prevTerrain: TerrainData,
  nextTerrain: TerrainData
): TerrainData {
  const strokes = prevTerrain.paintedWaterStrokes;
  if (!strokes || strokes.length === 0) return nextTerrain;
  const cellCount = (nextTerrain.size + 1) * (nextTerrain.size + 1);
  if (
    !prevTerrain.waterPreSculptHeights ||
    prevTerrain.waterPreSculptHeights.length !== cellCount ||
    !prevTerrain.waterPreSculptLayers ||
    prevTerrain.waterPreSculptLayers.length !== cellCount
  ) {
    return nextTerrain;
  }
  const nextPreH = [...prevTerrain.waterPreSculptHeights];
  const nextPreL = [...prevTerrain.waterPreSculptLayers];
  let changed = false;
  for (let i = 0; i < cellCount; i++) {
    const dh = nextTerrain.heights[i] - prevTerrain.heights[i];
    if (Math.abs(dh) > 0.0001) {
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
    waterPreSculptHeights: nextPreH,
    waterPreSculptLayers: nextPreL,
  };
}

export function resolveStrokeWaterConfig(
  stroke: PaintedWaterStroke,
  rootCfg: WaterMakerConfig
): WaterMakerConfig {
  const stOv = stroke.config;
  if (!stOv) return rootCfg;
  return {
    ...rootCfg,
    ...stOv,
    ecosystemProps: resolveWaterEcosystemProps(stOv.ecosystemProps ? stOv : rootCfg),
  };
}

function buildWaterBodyFromStroke(
  stroke: PaintedWaterStroke,
  rootCfg: WaterMakerConfig,
  index: number
): WaterBodyConfig {
  const cfg = resolveStrokeWaterConfig(stroke, rootCfg);
  const pts = stroke.points;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [px, pz] of pts) {
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (pz < minZ) minZ = pz;
    if (pz > maxZ) maxZ = pz;
  }
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const halfW = Math.max(1.5, cfg.defaultWidth * (stroke.widthScale ?? 1));
  const fullW = halfW * 2;

  let kind: WaterBodyKind = 'river';
  if (stroke.mode === 'channel') {
    kind = cfg.presetId === 'creek' || cfg.presetId === 'stream' ? 'stream' : 'river';
  } else {
    kind = cfg.presetId === 'pond' || cfg.presetId === 'swamp' ? 'pond' : 'lake';
  }

  // Ensure valid water geometry even for a single click stamp
  const channelPts: [number, number][] =
    pts.length >= 2
      ? pts
      : [
          [cx - halfW * 0.65, cz],
          [cx + halfW * 0.65, cz],
        ];

  const rx = Math.max(halfW * 1.06, (maxX - minX) * 0.5 + halfW * 0.96);
  const rz = Math.max(halfW * 1.06, (maxZ - minZ) * 0.5 + halfW * 0.96);

  const first = channelPts[0];
  const last = channelPts[channelPts.length - 1];
  const flowAngleDeg =
    pts.length >= 2
      ? ((Math.atan2(last[1] - first[1], last[0] - first[0]) * 180) / Math.PI + 360) % 360
      : 15;

  const presetLabel =
    WATER_ECOSYSTEM_PRESETS.find((p) => p.id === cfg.presetId)?.label ??
    (stroke.mode === 'channel' ? 'River' : 'Lake');

  return {
    id: `water-stroke-${stroke.id}`,
    name: `${presetLabel} ${index + 1}`,
    kind,
    center: [cx, cz],
    points: stroke.mode === 'channel' || pts.length >= 2 ? channelPts : undefined,
    radiusX: rx,
    radiusZ: rz,
    width: fullW * 1.08,
    waterLevelOffset: Math.max(0, cfg.waterLevelOffset ?? 0.04),
    waterColor: cfg.waterColor,
    deepMurkColor: cfg.deepColor,
    opacity: cfg.opacity,
    clarity: cfg.clarity,
    murkiness: cfg.murkiness,
    depth: cfg.depth,
    foamAmount: cfg.foamAmount,
    waveSpeed: cfg.waveSpeed,
    windRipple: cfg.windRipple,
    flowSpeed: cfg.flowSpeed,
    flowAngleDeg,
    bankSlope: cfg.bankSlope,
    bankSmoothness: Math.max(0.15, Math.min(1, 1 - cfg.edgeRoughness * 0.45)),
    shoreNoise: cfg.edgeRoughness,
    swampMist: cfg.swampMist,
    highlighted: Boolean(stroke.highlighted),
    ecosystemProps: cfg.ecosystemProps,
  };
}

/**
 * Rebuilds all hand-painted water strokes non-destructively from pre-sculpt baselines using
 * each stroke's independent WaterMakerConfig snapshot (or fallback root waterMakerConfig).
 * When a water area is highlighted in orange, slider edits update only that stroke's config!
 */
export function rebuildPaintedWaterOnTerrain(rawTerrain: TerrainData): TerrainData {
  const terrain = ensureUpgradedTerrain(rawTerrain);
  const size = terrain.size;
  const width = size + 1;
  const cellCount = width * width;
  const worldRadius = getTerrainRadius(terrain);
  const step = (2 * worldRadius) / size;
  const cfg: WaterMakerConfig = {
    ...createDefaultWaterMakerConfig(),
    ...(terrain.waterMakerConfig ?? {}),
    ecosystemProps: resolveWaterEcosystemProps(terrain.waterMakerConfig),
  };

  const strokes = (terrain.paintedWaterStrokes ?? []).filter((s) => s.points.length > 0);

  const preH =
    terrain.waterPreSculptHeights && terrain.waterPreSculptHeights.length === cellCount
      ? terrain.waterPreSculptHeights
      : terrain.heights;
  const preL =
    terrain.waterPreSculptLayers && terrain.waterPreSculptLayers.length === cellCount
      ? terrain.waterPreSculptLayers
      : terrain.layers;

  const updatedHeights = [...preH];
  const updatedLayers = [...preL];

  // Keep any non-stroke (template/manual) water bodies intact
  const nonStrokeBodies = (terrain.waterBodies ?? []).filter(
    (wb) => !wb.id.startsWith('water-stroke-')
  );

  if (strokes.length === 0) {
    return {
      ...terrain,
      heights: updatedHeights,
      layers: updatedLayers,
      waterBodies: nonStrokeBodies,
      paintedWaterStrokes: [],
      waterPreSculptHeights: undefined,
      waterPreSculptLayers: undefined,
      revision: terrain.revision + 1,
    };
  }

  // Precompute stroke bounding boxes + per-stroke config & outer carve radii for fast O(affected) carving
  const strokeMeta = strokes.map((st) => {
    const stCfg = resolveStrokeWaterConfig(st, cfg);
    const baseHalfW = Math.max(1.4, Math.min(18.0, stCfg.defaultWidth ?? 5.5));
    const bankSpreadMult =
      1.18 + (stCfg.bankSlope ?? 0.48) * 0.58 + (stCfg.bankBench ?? 0.34) * 0.25;
    const hw = baseHalfW * (st.widthScale ?? 1) * (st.mode === 'basin' ? 1.18 : 1.0);
    const outerR = hw * bankSpreadMult;
    const edgeRough = Math.max(0, Math.min(1, stCfg.edgeRoughness ?? 0.48));
    const layerContrast = Math.max(0.15, Math.min(1.5, stCfg.layerContrast ?? 0.95));
    const topRimLayer = waterSoilTypeToLayerIndex(stCfg.topRimSoil);
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const [px, pz] of st.points) {
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (pz < minZ) minZ = pz;
      if (pz > maxZ) maxZ = pz;
    }
    return {
      st,
      stCfg,
      hw,
      outerR,
      edgeRough,
      layerContrast,
      topRimLayer,
      minX: minX - outerR - step * 2,
      maxX: maxX + outerR + step * 2,
      minZ: minZ - outerR - step * 2,
      maxZ: maxZ + outerR + step * 2,
    };
  });

  // Compute global affected grid bounds
  let gMinX = Infinity;
  let gMaxX = -Infinity;
  let gMinZ = Infinity;
  let gMaxZ = -Infinity;
  for (const m of strokeMeta) {
    if (m.minX < gMinX) gMinX = m.minX;
    if (m.maxX > gMaxX) gMaxX = m.maxX;
    if (m.minZ < gMinZ) gMinZ = m.minZ;
    if (m.maxZ > gMaxZ) gMaxZ = m.maxZ;
  }

  const minCol = Math.max(0, Math.floor(((gMinX + worldRadius) / (2 * worldRadius)) * size));
  const maxCol = Math.min(size, Math.ceil(((gMaxX + worldRadius) / (2 * worldRadius)) * size));
  const minRow = Math.max(0, Math.floor(((gMinZ + worldRadius) / (2 * worldRadius)) * size));
  const maxRow = Math.min(size, Math.ceil(((gMaxZ + worldRadius) / (2 * worldRadius)) * size));

  const carvedMask = new Uint8Array(cellCount);
  const carvedTopRimLayer = new Uint8Array(cellCount);

  for (let row = minRow; row <= maxRow; row++) {
    const vz = -worldRadius + row * step;
    for (let col = minCol; col <= maxCol; col++) {
      const vx = -worldRadius + col * step;

      let bestU = Infinity;
      let bestMeta = strokeMeta[0];
      for (let si = 0; si < strokeMeta.length; si++) {
        const m = strokeMeta[si];
        if (vx < m.minX || vx > m.maxX || vz < m.minZ || vz > m.maxZ) continue;
        const pts = m.st.points;
        let minDistSq = Infinity;
        if (pts.length === 1) {
          const dx = vx - pts[0][0];
          const dz = vz - pts[0][1];
          minDistSq = dx * dx + dz * dz;
        } else {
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
              t = Math.max(0, Math.min(1, ((vx - ax) * abx + (vz - az) * abz) / lenSq));
            }
            const dx = vx - (ax + abx * t);
            const dz = vz - (az + abz * t);
            const dSq = dx * dx + dz * dz;
            if (dSq < minDistSq) minDistSq = dSq;
          }
        }
        const dist = Math.sqrt(minDistSq);
        const uRaw = dist / Math.max(0.5, m.outerR);
        if (uRaw < bestU) {
          bestU = uRaw;
          bestMeta = m;
        }
      }

      if (bestU > 1.16) continue;

      const stCfg = bestMeta.stCfg;
      const edgeRough = bestMeta.edgeRough;
      const layerContrast = bestMeta.layerContrast;
      const topRimLayer = bestMeta.topRimLayer;

      // Multi-frequency organic shoreline & bank-edge noise so shorelines curve naturally
      const organicWobble =
        (Math.sin(vx * 0.24 + vz * 0.19) * 0.5 +
          Math.cos(vx * 0.52 - vz * 0.44) * 0.32 +
          Math.sin(vx * 1.15 + vz * 0.98) * 0.18) *
        0.16 *
        edgeRough;

      const u = Math.max(0, bestU + organicWobble);
      if (u > 1.06) continue;

      const idx = row * width + col;
      const baseH = preH[idx];
      const profile = evaluateWaterCrossSectionProfile(Math.min(1.0, u), stCfg, baseH);

      if (u <= 1.0) {
        if (stCfg.lockDepth !== false) {
          updatedHeights[idx] = Math.min(baseH, profile.heightY);
        } else {
          updatedHeights[idx] = Math.min(baseH, baseH * 0.2 + profile.heightY * 0.8);
        }
        carvedMask[idx] = layerContrast >= 0.65 ? 2 : 1;
        carvedTopRimLayer[idx] = topRimLayer;

        // Layering contrast shifts organic noise sharpness across soil tier boundaries
        const tierJitter =
          (Math.sin(vx * 0.88 + vz * 0.72) * 0.6 + Math.cos(vx * 1.7 - vz * 1.45) * 0.4) *
          Math.max(0.02, 0.24 - layerContrast * 0.14);
        const relH = updatedHeights[idx] - profile.waterY + tierJitter;

        if (relH <= stCfg.bankTransitionAltitude) {
          updatedLayers[idx] = waterSoilTypeToLayerIndex(stCfg.bedSoil);
        } else if (relH < stCfg.topRimAltitude) {
          updatedLayers[idx] = waterSoilTypeToLayerIndex(stCfg.bankSoil);
        } else if (u < 0.98) {
          updatedLayers[idx] = topRimLayer;
        }
      } else if (u <= 1.06 && baseH >= profile.waterY + 0.1) {
        // Crisp outer top-rim collar right along the bank lip (e.g. overhanging grass or mossy lip)
        updatedLayers[idx] = topRimLayer;
      }
    }
  }

  // Second micro-pass: ensure a crisp 1-cell top rim lip around carved banks when contrast is high
  for (let row = Math.max(1, minRow); row <= Math.min(size - 1, maxRow); row++) {
    for (let col = Math.max(1, minCol); col <= Math.min(size - 1, maxCol); col++) {
      const idx = row * width + col;
      if (carvedMask[idx] > 0) continue;
      if (updatedHeights[idx] < IslandTerrain.waterLevel + 0.12) continue;
      const nIdx =
        carvedMask[(row - 1) * width + col] === 2
          ? (row - 1) * width + col
          : carvedMask[(row + 1) * width + col] === 2
          ? (row + 1) * width + col
          : carvedMask[row * width + (col - 1)] === 2
          ? row * width + (col - 1)
          : carvedMask[row * width + (col + 1)] === 2
          ? row * width + (col + 1)
          : -1;
      if (nIdx >= 0) {
        updatedLayers[idx] = carvedTopRimLayer[nIdx];
      }
    }
  }

  const strokeWaterBodies = strokes.map((st, idx) => buildWaterBodyFromStroke(st, cfg, idx));

  return {
    ...terrain,
    heights: updatedHeights,
    layers: updatedLayers,
    waterMakerConfig: cfg,
    waterBodies: [...nonStrokeBodies, ...strokeWaterBodies],
    paintedWaterStrokes: strokes,
    waterPreSculptHeights: preH,
    waterPreSculptLayers: preL,
    revision: terrain.revision + 1,
  };
}

export function clearAllPaintedWater(rawTerrain: TerrainData): TerrainData {
  const terrain = ensureUpgradedTerrain(rawTerrain);
  if (!terrain.paintedWaterStrokes || terrain.paintedWaterStrokes.length === 0) {
    return terrain;
  }
  return rebuildPaintedWaterOnTerrain({
    ...terrain,
    paintedWaterStrokes: [],
  });
}

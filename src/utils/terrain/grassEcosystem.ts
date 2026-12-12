import type {
  GrassExtraPropKind,
  GrassExtraPropSlot,
  GrassFieldConfig,
  GrassPresetId,
  GrassVarietyKind,
  GrassVarietySlot,
} from '../../types/maker';

export interface GrassVarietyMeta {
  kind: GrassVarietyKind;
  label: string;
  hint: string;
  swatch: string;
}

export const GRASS_VARIETY_CATALOG: GrassVarietyMeta[] = [
  {
    kind: 'normal',
    label: 'Normal Grass',
    hint: 'Slender sweeping turf blades covering the ground',
    swatch: '#4EB848',
  },
  {
    kind: 'weedy',
    label: 'Weedy Wheat Grass',
    hint: 'Uneven yellow-green clumps — thick, thin, tall & short mixed',
    swatch: '#B4D63B',
  },
  {
    kind: 'indianGrass',
    label: 'Indian Plume Grass',
    hint: 'Graceful tall stalks topped with soft golden-bronze plumes',
    swatch: '#DFB654',
  },
  {
    kind: 'carex',
    label: 'Carex Sedge',
    hint: 'Arching fountain tufts in rich olive-sage green',
    swatch: '#5F9A4E',
  },
  {
    kind: 'clover',
    label: 'Clover Carpet',
    hint: 'Dense round 3-leaf shamrock clusters & tiny white blossoms',
    swatch: '#309440',
  },
  {
    kind: 'moss',
    label: 'Smooth Moss Clumps',
    hint: 'Plush semi-squashed multi-green velvety moss cushions',
    swatch: '#5A9632',
  },
  {
    kind: 'dandelions',
    label: 'Dandelions',
    hint: 'Sunny yellow dandelion blossoms & fluffy white seed puffs',
    swatch: '#FACC15',
  },
];

export interface GrassExtraPropMeta {
  kind: GrassExtraPropKind;
  label: string;
  hint: string;
}

export const GRASS_EXTRA_PROP_CATALOG: GrassExtraPropMeta[] = [
  { kind: 'wildflowers', label: 'Daisies & Wildflowers', hint: 'Bright white daisies, buttercups & meadow blooms' },
  { kind: 'ferns', label: 'Woodland Ferns', hint: 'Arching green leafy fern rosettes' },
  { kind: 'mushrooms', label: 'Mushrooms', hint: 'Spotted red, cream & golden woodland toadstools' },
  { kind: 'reeds', label: 'Tall Reeds', hint: 'Slender swaying marsh stalks' },
  { kind: 'cattails', label: 'Cattails', hint: 'Velvet-headed bulrush stalks' },
  { kind: 'rocks', label: 'Small Rocks & Pebbles', hint: 'Smooth mossy field stones' },
  { kind: 'twigsLeaves', label: 'Fallen Leaves & Twigs', hint: 'Cozy woodland floor scatter' },
  { kind: 'berryTufts', label: 'Berry Tufts', hint: 'Low leafy sprigs dotted with red berries' },
];

export const GRASS_PRESET_CODE_LIST: GrassPresetId[] = [
  'lawn',        // 1
  'meadow',      // 2
  'forest',      // 3
  'prairie',     // 4
  'cloverGlade', // 5
  'wetland',     // 6
  'scratch',     // 7
];

export function grassPresetIdToCode(id?: GrassPresetId | null): number {
  if (!id) return 1;
  const idx = GRASS_PRESET_CODE_LIST.indexOf(id);
  return idx >= 0 ? idx + 1 : 1;
}

export function grassPresetCodeToId(code: number): GrassPresetId | null {
  if (code <= 0 || code > GRASS_PRESET_CODE_LIST.length) return null;
  return GRASS_PRESET_CODE_LIST[code - 1] ?? null;
}

export function createDefaultGrassVarieties(
  overrides?: Partial<Record<GrassVarietyKind, { enabled: boolean; density: number }>>
): GrassVarietySlot[] {
  const base: Record<GrassVarietyKind, { enabled: boolean; density: number }> = {
    normal: { enabled: true, density: 1.0 },
    weedy: { enabled: false, density: 0.75 },
    indianGrass: { enabled: false, density: 0.75 },
    carex: { enabled: false, density: 0.75 },
    clover: { enabled: false, density: 0.85 },
    moss: { enabled: false, density: 0.85 },
    dandelions: { enabled: false, density: 0.8 },
  };
  return GRASS_VARIETY_CATALOG.map((item) => {
    const ov = overrides?.[item.kind];
    const def = base[item.kind];
    return {
      kind: item.kind,
      enabled: ov ? ov.enabled : def.enabled,
      density: ov ? ov.density : def.density,
    };
  });
}

export function resolveGrassVarieties(
  cfg?: Partial<GrassFieldConfig> | null
): GrassVarietySlot[] {
  const raw = cfg?.grassVarieties;
  if (!raw || raw.length === 0) return createDefaultGrassVarieties();
  const byKind = new Map<GrassVarietyKind, GrassVarietySlot>();
  for (const slot of raw) {
    byKind.set(slot.kind, slot);
  }
  return GRASS_VARIETY_CATALOG.map((item) => {
    const found = byKind.get(item.kind);
    return (
      found ?? {
        kind: item.kind,
        enabled: item.kind === 'normal',
        density: item.kind === 'normal' ? 1.0 : 0.7,
      }
    );
  });
}

export function resolveGrassExtraProps(
  cfg?: Partial<GrassFieldConfig> | null
): GrassExtraPropSlot[] {
  return Array.isArray(cfg?.extraProps) ? cfg.extraProps : [];
}

export interface GrassPresetDef {
  id: GrassPresetId;
  label: string;
  subtitle: string;
  swatch: string;
  accentSwatch: string;
  patch: Partial<GrassFieldConfig>;
}

export const GRASS_PRESETS: GrassPresetDef[] = [
  {
    id: 'lawn',
    label: 'Pristine Lawn',
    subtitle: 'Ultra-short, crisp velvety emerald turf — neatly trimmed',
    swatch: '#24A33A',
    accentSwatch: '#6EF256',
    patch: {
      enabled: true,
      presetId: 'lawn',
      quality: 'ultra',
      grassCoverage: 2.45,
      bladeHeight: 0.32,
      bladeWidth: 0.026,
      carexMix: 0.0,
      tuftClumpiness: 0.03,
      windWaveStrength: 0.45,
      primaryColor: '#24A33A',
      secondaryColor: '#6EF256',
      grassVarieties: createDefaultGrassVarieties({
        normal: { enabled: true, density: 1.35 },
      }),
      extraProps: [],
    },
  },
  {
    id: 'meadow',
    label: 'Wildflower Meadow',
    subtitle: 'Sunlit grass, weedy wheat, Indian plumes, Carex, clover, dandelions & daisies',
    swatch: '#5AB034',
    accentSwatch: '#FACC15',
    patch: {
      enabled: true,
      presetId: 'meadow',
      quality: 'ultra',
      grassCoverage: 1.75,
      bladeHeight: 0.48,
      bladeWidth: 0.030,
      carexMix: 0.48,
      tuftClumpiness: 0.34,
      windWaveStrength: 1.05,
      primaryColor: '#56A834',
      secondaryColor: '#D5EC4E',
      grassVarieties: createDefaultGrassVarieties({
        normal: { enabled: true, density: 1.0 },
        weedy: { enabled: true, density: 1.1 },
        indianGrass: { enabled: true, density: 0.95 },
        carex: { enabled: true, density: 0.85 },
        clover: { enabled: true, density: 1.05 },
        dandelions: { enabled: true, density: 1.2 },
      }),
      extraProps: [
        { id: 'gx-meadow-wildflowers', kind: 'wildflowers', enabled: true, density: 1.15 },
      ],
    },
  },
  {
    id: 'forest',
    label: 'Forest Floor',
    subtitle: 'Dark clumped woodland grass, smooth moss cushions, ferns & mushrooms',
    swatch: '#1D5426',
    accentSwatch: '#78B838',
    patch: {
      enabled: true,
      presetId: 'forest',
      quality: 'dense',
      grassCoverage: 0.82,
      bladeHeight: 0.46,
      bladeWidth: 0.034,
      carexMix: 0.38,
      tuftClumpiness: 0.84,
      windWaveStrength: 0.65,
      primaryColor: '#1D5426',
      secondaryColor: '#639A32',
      grassVarieties: createDefaultGrassVarieties({
        normal: { enabled: true, density: 0.62 },
        weedy: { enabled: true, density: 0.72 },
        moss: { enabled: true, density: 1.35 },
      }),
      extraProps: [
        { id: 'gx-forest-ferns', kind: 'ferns', enabled: true, density: 1.15 },
        { id: 'gx-forest-mushrooms', kind: 'mushrooms', enabled: true, density: 0.95 },
        { id: 'gx-forest-twigs', kind: 'twigsLeaves', enabled: true, density: 0.95 },
      ],
    },
  },
  {
    id: 'prairie',
    label: 'Golden Prairie',
    subtitle: 'Tall waving sun-baked wheat gold, Indian plumes & sedge',
    swatch: '#9B9C32',
    accentSwatch: '#F5DC5C',
    patch: {
      enabled: true,
      presetId: 'prairie',
      quality: 'ultra',
      grassCoverage: 1.85,
      bladeHeight: 0.68,
      bladeWidth: 0.032,
      carexMix: 0.68,
      tuftClumpiness: 0.42,
      windWaveStrength: 1.35,
      primaryColor: '#9B9C32',
      secondaryColor: '#F5DC5C',
      grassVarieties: createDefaultGrassVarieties({
        normal: { enabled: true, density: 0.95 },
        weedy: { enabled: true, density: 1.25 },
        indianGrass: { enabled: true, density: 1.35 },
        carex: { enabled: true, density: 0.95 },
        dandelions: { enabled: true, density: 0.45 },
      }),
      extraProps: [
        { id: 'gx-prairie-rocks', kind: 'rocks', enabled: true, density: 0.45 },
      ],
    },
  },
  {
    id: 'cloverGlade',
    label: 'Clover & Daisy Glade',
    subtitle: 'Thick shamrock clover carpet overflowing with daisies & dandelions',
    swatch: '#268F3C',
    accentSwatch: '#FFFFFF',
    patch: {
      enabled: true,
      presetId: 'cloverGlade',
      quality: 'dense',
      grassCoverage: 1.05,
      bladeHeight: 0.34,
      bladeWidth: 0.028,
      carexMix: 0.08,
      tuftClumpiness: 0.16,
      windWaveStrength: 0.7,
      primaryColor: '#268F3C',
      secondaryColor: '#7AE258',
      grassVarieties: createDefaultGrassVarieties({
        normal: { enabled: true, density: 0.68 },
        clover: { enabled: true, density: 1.45 },
        dandelions: { enabled: true, density: 1.2 },
        moss: { enabled: true, density: 0.55 },
      }),
      extraProps: [
        { id: 'gx-glade-flowers', kind: 'wildflowers', enabled: true, density: 1.35 },
        { id: 'gx-glade-rocks', kind: 'rocks', enabled: true, density: 0.42 },
      ],
    },
  },
  {
    id: 'wetland',
    label: 'Marsh & Reeds',
    subtitle: 'Deep olive-marsh sedge, velvety moss cushions, tall reeds & cattails',
    swatch: '#2A613B',
    accentSwatch: '#7D4E2B',
    patch: {
      enabled: true,
      presetId: 'wetland',
      quality: 'dense',
      grassCoverage: 1.35,
      bladeHeight: 0.58,
      bladeWidth: 0.036,
      carexMix: 0.85,
      tuftClumpiness: 0.68,
      windWaveStrength: 0.95,
      primaryColor: '#2A613B',
      secondaryColor: '#7BA348',
      grassVarieties: createDefaultGrassVarieties({
        normal: { enabled: true, density: 0.78 },
        carex: { enabled: true, density: 1.3 },
        moss: { enabled: true, density: 1.1 },
        weedy: { enabled: true, density: 0.65 },
      }),
      extraProps: [
        { id: 'gx-wet-reeds', kind: 'reeds', enabled: true, density: 1.35 },
        { id: 'gx-wet-cattails', kind: 'cattails', enabled: true, density: 1.25 },
        { id: 'gx-wet-ferns', kind: 'ferns', enabled: true, density: 0.85 },
      ],
    },
  },
  {
    id: 'scratch',
    label: 'Start from Scratch',
    subtitle: 'Clean slate — tick & mix your own custom grass types & extras below',
    swatch: '#64748B',
    accentSwatch: '#94A3B8',
    patch: {
      enabled: true,
      presetId: 'scratch',
      quality: 'lush',
      grassCoverage: 1.3,
      bladeHeight: 0.42,
      bladeWidth: 0.028,
      carexMix: 0.12,
      tuftClumpiness: 0.18,
      windWaveStrength: 0.85,
      primaryColor: '#48A042',
      secondaryColor: '#8CD252',
      grassVarieties: createDefaultGrassVarieties({
        normal: { enabled: true, density: 0.95 },
      }),
      extraProps: [],
    },
  },
];

export function getGrassPresetDef(id?: GrassPresetId | null): GrassPresetDef {
  return GRASS_PRESETS.find((p) => p.id === id) ?? GRASS_PRESETS[0];
}

/**
 * Captures an independent style snapshot of the current GrassFieldConfig
 * for storing in customStyleZones[zoneCode] so painted or orange-highlighted
 * grass regions keep their own distinct look & flora mix.
 */
export function snapshotGrassZoneStyle(
  cfg?: Partial<GrassFieldConfig> | null
): Partial<GrassFieldConfig> {
  const presetId: GrassPresetId = cfg?.presetId ?? 'lawn';
  const def = getGrassPresetDef(presetId);
  return {
    presetId,
    quality: cfg?.quality ?? def.patch.quality ?? 'ultra',
    grassCoverage: cfg?.grassCoverage ?? def.patch.grassCoverage ?? 1.8,
    bladeHeight: cfg?.bladeHeight ?? def.patch.bladeHeight ?? 0.38,
    bladeWidth: cfg?.bladeWidth ?? def.patch.bladeWidth ?? 0.028,
    windWaveStrength: cfg?.windWaveStrength ?? def.patch.windWaveStrength ?? 0.9,
    tipGlow: cfg?.tipGlow ?? 0.64,
    primaryColor: cfg?.primaryColor ?? def.patch.primaryColor ?? '#48A042',
    secondaryColor: cfg?.secondaryColor ?? def.patch.secondaryColor ?? '#8CD252',
    mixNoiseScale: cfg?.mixNoiseScale ?? 1.0,
    carexMix: cfg?.carexMix ?? def.patch.carexMix ?? 0.2,
    tuftClumpiness: cfg?.tuftClumpiness ?? def.patch.tuftClumpiness ?? 0.2,
    grassVarieties: resolveGrassVarieties(cfg ?? def.patch).map((v) => ({ ...v })),
    extraProps: resolveGrassExtraProps(cfg ?? def.patch).map((p) => ({ ...p })),
    underlayerCoverage: cfg?.underlayerCoverage ?? 1.0,
  };
}

/**
 * Resolves the effective settings for a specific grass preset (codes 1..7),
 * combining built-in preset defaults with any user overrides saved for that preset.
 */
export function resolveEffectiveGrassPresetConfig(
  presetId: GrassPresetId,
  rootCfg?: Partial<GrassFieldConfig> | null
): GrassFieldConfig {
  const def = getGrassPresetDef(presetId);
  const savedOverride = rootCfg?.presetOverrides?.[presetId];
  const baseQuality = rootCfg?.quality ?? def.patch.quality ?? 'ultra';
  const baseEnabled = rootCfg?.enabled ?? true;
  const isActivePreset = (rootCfg?.presetId ?? 'lawn') === presetId;

  return {
    enabled: baseEnabled,
    quality: baseQuality,
    presetId,
    viewDistance: rootCfg?.viewDistance ?? 116,
    bladeHeight: 0.38,
    bladeWidth: 0.028,
    windWaveStrength: 0.9,
    tipGlow: rootCfg?.tipGlow ?? 0.64,
    interactiveParting: rootCfg?.interactiveParting ?? true,
    primaryColor: '#48A042',
    secondaryColor: '#8CD252',
    mixNoiseScale: rootCfg?.mixNoiseScale ?? 1.0,
    carexMix: 0.2,
    tuftClumpiness: 0.2,
    grassCoverage: 1.8,
    ...def.patch,
    ...(isActivePreset && rootCfg
      ? {
          ...(typeof rootCfg.bladeWidth === 'number' ? { bladeWidth: rootCfg.bladeWidth } : {}),
          ...(typeof rootCfg.bladeHeight === 'number' ? { bladeHeight: rootCfg.bladeHeight } : {}),
          ...(typeof rootCfg.grassCoverage === 'number' ? { grassCoverage: rootCfg.grassCoverage } : {}),
          ...(typeof rootCfg.tuftClumpiness === 'number' ? { tuftClumpiness: rootCfg.tuftClumpiness } : {}),
          ...(typeof rootCfg.carexMix === 'number' ? { carexMix: rootCfg.carexMix } : {}),
          ...(typeof rootCfg.windWaveStrength === 'number' ? { windWaveStrength: rootCfg.windWaveStrength } : {}),
          ...(rootCfg.primaryColor ? { primaryColor: rootCfg.primaryColor } : {}),
          ...(rootCfg.secondaryColor ? { secondaryColor: rootCfg.secondaryColor } : {}),
          ...(rootCfg.grassVarieties ? { grassVarieties: rootCfg.grassVarieties } : {}),
          ...(rootCfg.extraProps ? { extraProps: rootCfg.extraProps } : {}),
        }
      : {}),
    ...(savedOverride ?? {}),
    ...(rootCfg?.enabled === false ? { enabled: false } : {}),
  };
}

/**
 * Resolves the effective GrassFieldConfig for any cell code in terrain.grassPresetGrid:
 * - code 0: active/default preset config
 * - codes 1..7: built-in preset + presetOverrides
 * - codes >= 8: independent per-area style zone stored in rootCfg.customStyleZones[code]
 */
export function resolveGrassZoneConfig(
  code: number,
  rootCfg?: Partial<GrassFieldConfig> | null
): GrassFieldConfig {
  if (code >= 8) {
    const customZone = rootCfg?.customStyleZones?.[code];
    if (customZone) {
      const basePresetId: GrassPresetId = customZone.presetId ?? rootCfg?.presetId ?? 'lawn';
      const base = resolveEffectiveGrassPresetConfig(basePresetId, rootCfg);
      const isZoneActive = rootCfg?.activeZoneCode === code;
      return {
        ...base,
        ...customZone,
        ...(isZoneActive && rootCfg
          ? {
              ...(typeof rootCfg.bladeWidth === 'number' ? { bladeWidth: rootCfg.bladeWidth } : {}),
              ...(typeof rootCfg.bladeHeight === 'number' ? { bladeHeight: rootCfg.bladeHeight } : {}),
              ...(typeof rootCfg.grassCoverage === 'number' ? { grassCoverage: rootCfg.grassCoverage } : {}),
              ...(typeof rootCfg.tuftClumpiness === 'number' ? { tuftClumpiness: rootCfg.tuftClumpiness } : {}),
              ...(typeof rootCfg.carexMix === 'number' ? { carexMix: rootCfg.carexMix } : {}),
              ...(typeof rootCfg.windWaveStrength === 'number' ? { windWaveStrength: rootCfg.windWaveStrength } : {}),
              ...(rootCfg.primaryColor ? { primaryColor: rootCfg.primaryColor } : {}),
              ...(rootCfg.secondaryColor ? { secondaryColor: rootCfg.secondaryColor } : {}),
              ...(rootCfg.grassVarieties ? { grassVarieties: rootCfg.grassVarieties } : {}),
              ...(rootCfg.extraProps ? { extraProps: rootCfg.extraProps } : {}),
            }
          : {}),
        ...(rootCfg?.enabled === false ? { enabled: false } : {}),
      };
    }
  }
  const presetId = grassPresetCodeToId(code) ?? rootCfg?.presetId ?? 'lawn';
  return resolveEffectiveGrassPresetConfig(presetId, rootCfg);
}


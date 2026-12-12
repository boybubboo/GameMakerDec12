import {
  createDefaultCanopyConfig,
  createDefaultSpeciesConfig,
} from '../../data/canopyEnginePresets';
import {
  createEntity,
} from '../../data/registries';
import type {
  MakerStore,
} from '../../store/useMakerStore';
import type {
  BiomeId,
  CaveGrotto,
  BuiltinMechanismTemplate,
  GameLevel,
  LevelEntity,
  PlatformMotionType,
  PlatformPreset,
  ProceduralTerrainConfig,
  ProceduralTerrainPresetId,
  RoadSpline,
  SidePlatformSegment,
  SidePlatformSegmentStyle,
  SideScrollerBackdropStyle,
  SideScrollerConfig,
  SideScrollerLayoutStyle,
  SideScrollerSecretRoom,
  SideScrollerThemeId,
  SideScrollerVineOrLadder,
  SkyPresetId,
  TerrainData,
  VehicleCustomSpec,
  VehicleRoofStyle,
  VehicleWheelStyle,
  VehicleWingStyle,
  CarPresetId,
  DriverTypeId,
  DrivingCameraView,
  DrivingConfig,
  DrivingPhysicsId,
  DungeonFloorStyle,
  DungeonPropStyle,
  DungeonStyleConfig,
  DungeonTrapStyle,
  DungeonWallStyle,
  PropPresetId,
  RoguelikeConfig,
  RoguelikeScenarioKind,
  RpgLootMode,
  RpgPathStyle,
  RpgScenarioId,
  WaterBodyConfig,
  WeatherKind,
} from '../../types/maker';
import {
  BOSS_NAMES,
  DUNGEON_FLOOR_STYLE_META,
  DUNGEON_PROP_STYLE_META,
  DUNGEON_THEME_PRESETS,
  DUNGEON_TRAP_STYLE_META,
  DUNGEON_WALL_STYLE_META,
  DungeonGenerator,
  ENEMY_ARCHETYPES,
  SCENARIO_BOSS_NAMES,
  SCENARIO_ENEMY_ARCHETYPES,
  applyDungeonStyleToLevel,
} from '../../services/DungeonGenerator';
import {
  DEFAULT_ROGUELIKE_CONFIG,
} from '../../data/roguelikeEngine';
import {
  getDefaultMechanismsForTemplate,
} from '../../three/gameplay/mechanismController';
import type {
  AiApplyOptions,
} from '../studioBridge';
import {
  DrivingChasmGap,
  DrivingWaypoints,
  IslandRiver,
  IslandTerrain,
  applyMountainCaveToTerrain,
  applyRoadSplineToTerrain,
  carveRpgRiverGorgeTerrain,
  carveWaterBodyIntoTerrain,
  createCustomDrivingTrackTerrain,
  createDefaultMountainConfig,
  createInitialTerrain,
  createSideScrollerPresetConfig,
  ensureUpgradedTerrain,
  getEnvironmentType,
  getSideScrollerThemeLayers,
  getTerrainRadius,
  levelWorldToBoard,
  normalizeCaveGrotto,
  sampleLevelHeight,
  sampleTerrainHeight,
  uid,
} from '../../utils/terrain';
import {
  LAND_REGION_PALETTE,
  createEmptyWorldMap,
  createScratchOceanTerrain,
  ensureWorldMapForProject,
  getWorldMapRadius,
} from '../../utils/world/worldMap';
import {
  createDefaultProceduralConfig,
  generateProceduralTerrainFromConfig,
  normalizeProceduralConfig,
} from '../../utils/world/proceduralTerrain';
import { num, str, hexColor, oneOf } from './shared';

export function stampMountainPeakOntoTerrain(
  terrain: TerrainData,
  opts: {
    x: number;
    z: number;
    rx: number;
    rz: number;
    height: number;
    falloff: 'smooth' | 'dome' | 'peak' | 'plateau';
    allowSnow?: boolean;
  }
): TerrainData {
  const size = terrain.size;
  const width = size + 1;
  const worldRadius = getTerrainRadius(terrain);
  const step = (2 * worldRadius) / size;
  const heights = [...terrain.heights];
  const layers = [...terrain.layers];

  for (let row = 0; row < width; row++) {
    for (let col = 0; col < width; col++) {
      const vx = -worldRadius + col * step;
      const vz = -worldRadius + row * step;
      const d = Math.hypot((vx - opts.x) / opts.rx, (vz - opts.z) / opts.rz);
      if (d >= 1) continue;
      let w = 0;
      if (opts.falloff === 'dome') {
        w = Math.sqrt(Math.max(0, 1 - d * d));
      } else if (opts.falloff === 'peak') {
        const inv = 1 - d;
        w = inv * inv;
      } else if (opts.falloff === 'plateau') {
        if (d <= 0.45) w = 1;
        else {
          const t = (d - 0.45) / 0.55;
          w = 1 - t * t * (3 - 2 * t);
        }
      } else {
        const inv = 1 - d;
        w = inv * inv * inv * (inv * (inv * 6 - 15) + 10);
      }
      const idx = row * width + col;
      const ridgeNoise =
        1 + 0.08 * Math.sin(vx * 0.14 + vz * 0.11) * Math.cos(vz * 0.17 - vx * 0.09);
      const added = opts.height * w * ridgeNoise;
      heights[idx] = Math.max(heights[idx], 1.2 + added);
      if (opts.allowSnow && heights[idx] > 11.5) layers[idx] = 3;
      else if (heights[idx] > 5.8) layers[idx] = 2;
    }
  }

  return {
    ...terrain,
    heights,
    layers,
    revision: terrain.revision + 1,
  };
}

export function buildSpiralPathPoints(
  cx: number,
  cz: number,
  rx: number,
  rz: number,
  turns: number
): [number, number][] {
  const pts: [number, number][] = [];
  const total = Math.max(18, Math.round(turns * 14));
  for (let i = 0; i <= total; i++) {
    const t = i / total;
    const angle = t * turns * Math.PI * 2;
    const rFrac = 0.88 * (1 - t * 0.85);
    pts.push([
      Number((cx + Math.cos(angle) * rx * rFrac).toFixed(2)),
      Number((cz + Math.sin(angle) * rz * rFrac).toFixed(2)),
    ]);
  }
  return pts;
}

export function syncTerrainOntoProjectWorldMap(
  baseWm: ReturnType<typeof createEmptyWorldMap>,
  levelId: string,
  levelName: string,
  terrain: TerrainData,
  resetAllLand: boolean
) {
  const wm = resetAllLand ? createEmptyWorldMap() : { ...baseWm };
  const size = wm.gridSize;
  const width = size + 1;
  const wmRadius = getWorldMapRadius(wm);
  const step = (2 * wmRadius) / size;

  let region = wm.regions.find((r) => r.levelId === levelId);
  let regions = [...wm.regions];
  if (!region) {
    const usedCodes = new Set(regions.map((r) => r.code));
    let code = 1;
    while (usedCodes.has(code)) code++;
    region = {
      id: `region-${levelId}`,
      code,
      name: levelName || `Land ${code}`,
      colorHex: LAND_REGION_PALETTE[(code - 1) % LAND_REGION_PALETTE.length],
      levelId,
      origin: [0, 0],
    };
    regions = [...regions, region];
  }

  const landMask = resetAllLand ? new Array<number>(width * width).fill(0) : [...wm.landMask];
  const regionGrid = resetAllLand ? new Array<number>(width * width).fill(0) : [...wm.regionGrid];
  const ox = region.origin?.[0] ?? 0;
  const oz = region.origin?.[1] ?? 0;
  const localRadius = getTerrainRadius(terrain);
  const seaCutoff = IslandTerrain.waterLevel - 0.15;

  for (let row = 0; row <= size; row++) {
    const wz = -wmRadius + row * step;
    const lz = wz - oz;
    if (Math.abs(lz) > localRadius + 0.01) continue;
    const rowOff = row * width;
    for (let col = 0; col <= size; col++) {
      const wx = -wmRadius + col * step;
      const lx = wx - ox;
      if (Math.abs(lx) > localRadius + 0.01) continue;
      const idx = rowOff + col;
      const h = sampleTerrainHeight(terrain, lx, lz);
      if (h > seaCutoff) {
        landMask[idx] = 1;
        regionGrid[idx] = region.code;
      } else if (resetAllLand && regionGrid[idx] === region.code) {
        landMask[idx] = 0;
        regionGrid[idx] = 0;
      }
    }
  }

  return {
    ...wm,
    landMask,
    regionGrid,
    regions,
    revision: wm.revision + 1,
  };
}

export function applyPlatformerAiToStore(
  store: MakerStore,
  raw: Record<string, unknown>,
  options?: AiApplyOptions
): string {
  const lvl = store.currentLevel;
  const proj = store.currentProject;
  if (!lvl || !proj) throw new Error('No active platformer level found.');

  const modifyExisting = Boolean(options?.modifyExisting);
  const guide = options?.platformerGuide;

  const layoutHint =
    guide && guide.layoutStyle !== 'auto' ? guide.layoutStyle : raw.layoutStyle;
  const layoutStyle = oneOf<SideScrollerLayoutStyle>(
    layoutHint,
    ['flat2D', 'verticalClimber', 'layeredJungle', 'underwater', 'skyTemple', 'cavern'],
    modifyExisting && lvl.sideScrollerConfig ? lvl.sideScrollerConfig.layoutStyle : 'layeredJungle'
  );

  const inferredThemeDefault: SideScrollerThemeId =
    layoutStyle === 'layeredJungle'
      ? 'jungleCanopy'
      : layoutStyle === 'underwater'
      ? 'underwaterCoral'
      : layoutStyle === 'verticalClimber'
      ? 'volcanicForge'
      : layoutStyle === 'skyTemple'
      ? 'skyTemple'
      : layoutStyle === 'cavern'
      ? 'crystalCavern'
      : 'sunnyCliffs';
  const themeHint = guide && guide.theme !== 'auto' ? guide.theme : raw.theme;
  const theme = oneOf<SideScrollerThemeId>(
    themeHint,
    ['sunnyCliffs', 'jungleCanopy', 'underwaterCoral', 'volcanicForge', 'crystalCavern', 'skyTemple'],
    modifyExisting && lvl.sideScrollerConfig ? lvl.sideScrollerConfig.theme : inferredThemeDefault
  );

  const presetBase = createSideScrollerPresetConfig(layoutStyle, theme);
  const existingSide = modifyExisting ? lvl.sideScrollerConfig : undefined;

  const rawLayers =
    raw.layers && typeof raw.layers === 'object' ? (raw.layers as Record<string, unknown>) : null;
  const themeLayers = getSideScrollerThemeLayers(theme);
  const layers: SideScrollerConfig['layers'] = {
    foregroundStyle: oneOf<SideScrollerConfig['layers']['foregroundStyle']>(
      rawLayers?.foregroundStyle,
      ['shrubsAndRocks', 'jungleFraming', 'coralSilhouette', 'cavernStalactites', 'none'],
      existingSide?.layers.foregroundStyle ?? themeLayers.foregroundStyle
    ),
    foregroundColor: hexColor(
      rawLayers?.foregroundColor,
      existingSide?.layers.foregroundColor ?? themeLayers.foregroundColor
    ),
    heroLaneColor: hexColor(
      rawLayers?.heroLaneColor,
      existingSide?.layers.heroLaneColor ?? themeLayers.heroLaneColor
    ),
    heroTrimColor: hexColor(
      rawLayers?.heroTrimColor,
      existingSide?.layers.heroTrimColor ?? themeLayers.heroTrimColor
    ),
    midgroundStyle: oneOf<SideScrollerBackdropStyle>(
      rawLayers?.midgroundStyle ?? rawLayers?.backdropStyle,
      [
        'cliffsAndPines',
        'jungleTreesAndVines',
        'coralReefAndKelp',
        'volcanicSpires',
        'crystalCaverns',
        'floatingTemples',
      ],
      existingSide?.layers.midgroundStyle ?? themeLayers.midgroundStyle
    ),
    midgroundColor: hexColor(
      rawLayers?.midgroundColor,
      existingSide?.layers.midgroundColor ?? themeLayers.midgroundColor
    ),
    farStyle: oneOf<SideScrollerConfig['layers']['farStyle']>(
      rawLayers?.farStyle,
      [
        'alpineMountains',
        'jungleMistCanopy',
        'deepOceanRays',
        'volcanoPeaks',
        'cavernVault',
        'cloudPillars',
      ],
      existingSide?.layers.farStyle ?? themeLayers.farStyle
    ),
    farColor: hexColor(
      rawLayers?.farColor ?? rawLayers?.farHorizonColor,
      existingSide?.layers.farColor ?? themeLayers.farColor
    ),
    liquidType: oneOf<'water' | 'lava' | 'mist' | 'none'>(
      rawLayers?.liquidType,
      ['water', 'lava', 'mist', 'none'],
      existingSide?.layers.liquidType ?? themeLayers.liquidType
    ),
    liquidColor: hexColor(
      rawLayers?.liquidColor,
      existingSide?.layers.liquidColor ?? themeLayers.liquidColor
    ),
    liquidLevelY: num(
      rawLayers?.liquidLevelY,
      existingSide?.layers.liquidLevelY ?? themeLayers.liquidLevelY,
      -14,
      10
    ),
  };

  const rawSegs = Array.isArray(raw.segments) ? raw.segments : [];
  const parsedSegs: SidePlatformSegment[] = [];
  rawSegs.slice(0, 18).forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object') return;
    const s = entry as Record<string, unknown>;
    const minX = num(s.minX, -20 + idx * 8, -54, 48);
    const maxX = Math.max(minX + 2.5, num(s.maxX, minX + 10, -48, 54));
    const style = oneOf<SidePlatformSegmentStyle>(
      s.style,
      ['cliff', 'bridge', 'stone', 'jungleFloor', 'branch', 'girder', 'coral', 'crystal', 'cloud'],
      layoutStyle === 'layeredJungle' ? 'branch' : layoutStyle === 'verticalClimber' ? 'girder' : 'cliff'
    );
    const oneWay =
      s.oneWay !== undefined
        ? Boolean(s.oneWay)
        : style === 'branch' || style === 'girder' || style === 'cloud';
    parsedSegs.push({
      id: uid(),
      minX,
      maxX,
      y: num(s.y, 0, -6, 28),
      thickness: num(s.thickness, oneWay ? 0.9 : 4.5, 0.3, 8),
      style,
      oneWay,
      color: typeof s.color === 'string' ? hexColor(s.color, layers.heroLaneColor) : undefined,
    });
  });

  const segments =
    parsedSegs.length > 0
      ? parsedSegs
      : modifyExisting && existingSide?.segments.length
      ? existingSide.segments
      : presetBase.segments;

  const rawVines = Array.isArray(raw.vines) ? raw.vines : [];
  const parsedVines: SideScrollerVineOrLadder[] = [];
  rawVines.slice(0, 10).forEach((entry) => {
    if (!entry || typeof entry !== 'object') return;
    const v = entry as Record<string, unknown>;
    const bY = num(v.bottomY, 0, -6, 22);
    const tY = Math.max(bY + 2.5, num(v.topY, bY + 6, -2, 30));
    parsedVines.push({
      id: uid(),
      kind: oneOf(
        v.kind,
        ['vine', 'ladder', 'bubbleStream'] as const,
        layoutStyle === 'verticalClimber'
          ? 'ladder'
          : layoutStyle === 'underwater'
          ? 'bubbleStream'
          : 'vine'
      ),
      x: num(v.x, 0, -46, 46),
      bottomY: bY,
      topY: tY,
    });
  });
  const vines =
    parsedVines.length > 0
      ? modifyExisting && existingSide
        ? [...existingSide.vines, ...parsedVines]
        : parsedVines
      : modifyExisting && existingSide
      ? existingSide.vines
      : presetBase.vines;

  const rawRooms = Array.isArray(raw.secretRooms) ? raw.secretRooms : [];
  const parsedRooms: SideScrollerSecretRoom[] = [];
  rawRooms.slice(0, 3).forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object') return;
    const r = entry as Record<string, unknown>;
    parsedRooms.push({
      id: uid(),
      name: str(r.name, `Secret Chamber ${idx + 1}`),
      entranceX: num(r.entranceX, 14, -44, 44),
      entranceY: num(r.entranceY, 0, -4, 24),
      roomCenterX: num(r.roomCenterX, idx * 18, -36, 36),
      roomCenterY: num(r.roomCenterY, -16, -24, 30),
      width: num(r.width ?? r.roomWidth, 14, 8, 22),
      height: num(r.height, 6.5, 4, 12),
      floorColor: layers.heroLaneColor,
      wallColor: layers.midgroundColor,
      accentColor: layers.heroTrimColor,
    });
  });
  const secretRooms =
    parsedRooms.length > 0
      ? modifyExisting && existingSide
        ? [...existingSide.secretRooms, ...parsedRooms]
        : parsedRooms
      : modifyExisting && existingSide
      ? existingSide.secretRooms
      : presetBase.secretRooms;

  const nextSideConfig: SideScrollerConfig = {
    layoutStyle,
    theme,
    gravityScale: num(
      raw.gravityScale,
      existingSide?.gravityScale ?? presetBase.gravityScale ?? 1,
      0.32,
      1.6
    ),
    swimPhysics:
      raw.swimPhysics !== undefined
        ? Boolean(raw.swimPhysics)
        : existingSide?.swimPhysics ?? presetBase.swimPhysics ?? layoutStyle === 'underwater',
    layers,
    segments,
    vines,
    secretRooms,
  };

  const tempLvl: GameLevel = {
    ...lvl,
    environmentType: 'sideScroller',
    sideScrollerConfig: nextSideConfig,
  };
  const boardPosAt = (wx: number, wz = 0) => levelWorldToBoard(tempLvl, wx, wz);
  const elevAt = (wx: number, wz: number, targetY: number) => {
    const base = sampleLevelHeight(tempLvl, wx, wz);
    return Number((targetY - base).toFixed(2));
  };

  const nextEntities: LevelEntity[] = modifyExisting ? [...lvl.entities] : [];

  // Moving/spinning platforms, bounce pads, saw wheels
  const rawPlats = Array.isArray(raw.platforms) ? raw.platforms : [];
  rawPlats.slice(0, 8).forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object') return;
    const p = entry as Record<string, unknown>;
    const wx = num(p.x, -8 + idx * 6, -46, 46);
    const wy = num(p.y, 2, -6, 26);
    const ex = num(p.endX, wx, -46, 46);
    const ey = num(p.endY, wy, -6, 26);
    const bp = boardPosAt(wx, 0);
    const endBp = boardPosAt(ex, 0);
    const preset = oneOf<PlatformPreset>(
      p.preset,
      ['stoneLift', 'swingingBridge', 'spinningDisc', 'jungleVine', 'bouncePad', 'crumbleStone', 'sawWheel'],
      'stoneLift'
    );
    const motion = oneOf<PlatformMotionType>(
      p.motion,
      ['slide', 'vertical', 'spin', 'pendulum'],
      preset === 'spinningDisc' || preset === 'sawWheel'
        ? 'spin'
        : Math.abs(ey - wy) > 0.6
        ? 'vertical'
        : 'slide'
    );
    nextEntities.push(
      createEntity('platform', str(p.name, `Platform ${idx + 1}`), bp.x, bp.y, {
        platformPreset: preset,
        platformMotion: motion,
        platformEnd: endBp,
        platformSpeed: num(p.speed, 2.6, 0.5, 8),
        platformRunning: true,
        elevationY: elevAt(wx, 0, wy),
      })
    );
  });

  // Mechanical contraptions (giant springs, blade spinners, swinging traps, warp cannons)
  const rawContrap = Array.isArray(raw.contraptions) ? raw.contraptions : [];
  rawContrap.slice(0, 8).forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object') return;
    const c = entry as Record<string, unknown>;
    const template = oneOf<BuiltinMechanismTemplate>(
      c.template,
      ['bounceSpring', 'spinHazard', 'pendulumVine', 'warpCannon'],
      'bounceSpring'
    );
    const wx = num(c.x, 4 + idx * 6, -46, 46);
    const wy = num(c.y, 0, -22, 28);
    const bp = boardPosAt(wx, 0);
    const mechs = getDefaultMechanismsForTemplate(template).map((m) => {
      if (m.kind === 'springBounce' && c.bounceVelocity !== undefined) {
        return { ...m, bounceVelocity: num(c.bounceVelocity, 19, 10, 32) };
      }
      if (m.kind === 'transporter') {
        const tx = num(c.targetX, wx + 12, -46, 46);
        const ty = num(c.targetY, wy + 5, -22, 28);
        return {
          ...m,
          transportTarget: boardPosAt(tx, 0),
          transportTargetY: ty,
          transportLabel: str(c.name, 'Barrel Blast!'),
        };
      }
      return m;
    });
    const kind = template === 'spinHazard' || template === 'pendulumVine' ? 'trap' : 'prop';
    nextEntities.push(
      createEntity(kind, str(c.name, template), bp.x, bp.y, {
        mechTemplate: template,
        mechanisms: mechs,
        scale: num(c.scale, 1.0, 0.65, 2.2),
        elevationY: elevAt(wx, 0, wy),
      })
    );
  });

  // Patrolling baddies placed cleanly on floor OR upper tree branches/girders
  const rawBaddies = Array.isArray(raw.baddies) ? raw.baddies : [];
  rawBaddies.slice(0, 10).forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object') return;
    const b = entry as Record<string, unknown>;
    const wx = num(b.x, -4 + idx * 7, -46, 46);
    const wy = num(b.y, 0, -6, 26);
    const bp = boardPosAt(wx, 0);
    nextEntities.push(
      createEntity('baddie', str(b.name, `Patrol Critter ${idx + 1}`), bp.x, bp.y, {
        brain: 'Patroller',
        isBoss: Boolean(b.isBoss),
        health: Math.round(num(b.health, 3, 1, 16)),
        speed: num(b.speed, 3.0, 1.0, 7.5),
        styleTint: hexColor(b.tint, '#E11D48'),
        elevationY: elevAt(wx, 0, wy),
      })
    );
  });

  // Traps
  const rawTraps = Array.isArray(raw.traps) ? raw.traps : [];
  rawTraps.slice(0, 8).forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object') return;
    const tr = entry as Record<string, unknown>;
    const wx = num(tr.x, idx * 8, -46, 46);
    const wy = num(tr.y, 0, -22, 26);
    const bp = boardPosAt(wx, 0);
    nextEntities.push(
      createEntity('trap', str(tr.name, `Spike Trap ${idx + 1}`), bp.x, bp.y, {
        elevationY: elevAt(wx, 0, wy),
      })
    );
  });

  // Treasures (bonus chests including any placed inside Secret Rooms!)
  const rawTreasures = Array.isArray(raw.treasures) ? raw.treasures : [];
  rawTreasures.slice(0, 6).forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object') return;
    const t = entry as Record<string, unknown>;
    const wx = num(t.x, idx * 10, -46, 46);
    const wy = num(t.y, 0, -24, 30);
    const bp = boardPosAt(wx, 0);
    nextEntities.push(
      createEntity('treasure', str(t.name, `Bonus Chest ${idx + 1}`), bp.x, bp.y, {
        elevationY: elevAt(wx, 0, wy),
      })
    );
  });

  const startObj =
    raw.startPoint && typeof raw.startPoint === 'object'
      ? (raw.startPoint as Record<string, unknown>)
      : null;
  const portalObj =
    raw.portalPoint && typeof raw.portalPoint === 'object'
      ? (raw.portalPoint as Record<string, unknown>)
      : null;

  const nextStart = startObj
    ? boardPosAt(num(startObj.x, -26, -46, 46), 0)
    : modifyExisting
    ? lvl.startPoint
    : boardPosAt(-24, 0);
  const nextPortal = portalObj
    ? boardPosAt(num(portalObj.x, 30, -46, 46), 0)
    : modifyExisting
    ? lvl.portalPoint
    : boardPosAt(28, 0);

  const biome = oneOf<BiomeId>(
    raw.biome,
    ['meadow', 'island', 'forest', 'snow', 'desert', 'cave', 'swamp', 'night'],
    theme === 'jungleCanopy'
      ? 'forest'
      : theme === 'underwaterCoral'
      ? 'island'
      : theme === 'crystalCavern'
      ? 'cave'
      : theme === 'volcanicForge'
      ? 'night'
      : 'meadow'
  );
  const sky = oneOf<SkyPresetId>(
    raw.sky,
    ['sunny', 'golden', 'night', 'mist', 'storm', 'cave'],
    theme === 'crystalCavern'
      ? 'cave'
      : theme === 'volcanicForge'
      ? 'night'
      : theme === 'underwaterCoral'
      ? 'mist'
      : 'sunny'
  );
  const weather = oneOf<WeatherKind>(
    raw.weather,
    ['none', 'fireflies', 'leaves', 'rain', 'snow'],
    theme === 'jungleCanopy' ? 'leaves' : theme === 'crystalCavern' ? 'fireflies' : 'none'
  );

  store.updateLevel(
    modifyExisting ? 'AI modify platformer level' : 'AI direct platformer stage',
    (current) => ({
      ...current,
      environmentType: 'sideScroller',
      cameraMode: 'sideScroll',
      biome,
      sky,
      weather,
      sideScrollerConfig: nextSideConfig,
      startPoint: nextStart,
      portalPoint: nextPortal,
      entities: nextEntities,
    })
  );
  store.setSelectedEntityID(null);
  store.setWorldEditorScope(lvl.id);

  return str(
    raw.summary,
    `${modifyExisting ? 'Updated' : 'Built'} ${layoutStyle} platformer (${theme}) with ${segments.length} platforms, ${vines.length} climbs, and ${secretRooms.length} secret rooms.`
  );
}

export function applyDrivingAiToStore(
  store: MakerStore,
  raw: Record<string, unknown>,
  options?: AiApplyOptions
): string {
  const lvl = store.currentLevel;
  const proj = store.currentProject;
  if (!lvl || !proj) throw new Error('No active driving level found.');

  const modifyExisting = Boolean(options?.modifyExisting);
  const drivingGuide = options?.drivingGuide;

  const biome = oneOf<BiomeId>(
    raw.biome,
    ['meadow', 'island', 'forest', 'snow', 'desert', 'cave', 'swamp', 'night'],
    modifyExisting ? lvl.biome : 'island'
  );
  const sky = oneOf<SkyPresetId>(
    raw.sky,
    ['sunny', 'golden', 'night', 'mist', 'storm', 'cave'],
    modifyExisting ? lvl.sky : 'sunny'
  );
  const weather = oneOf<WeatherKind>(
    raw.weather,
    ['none', 'fireflies', 'leaves', 'rain', 'snow'],
    modifyExisting ? lvl.weather : 'none'
  );

  const rawVeh = (raw.vehicle && typeof raw.vehicle === 'object' ? raw.vehicle : {}) as Record<string, unknown>;
  const rawCustom = (rawVeh.custom && typeof rawVeh.custom === 'object' ? rawVeh.custom : {}) as Record<string, unknown>;

  // Selected vehicle archetype
  const carPresetHint =
    drivingGuide?.vehicleStyle && drivingGuide.vehicleStyle !== 'auto'
      ? drivingGuide.vehicleStyle
      : rawVeh.carId;
  const carId = oneOf<CarPresetId>(
    carPresetHint,
    ['flintstones', 'f1Racer', 'sportCoupe', 'motorbike', 'trailBuggy', 'rallyCoupe', 'forestTruck', 'vintageRoadster'],
    modifyExisting && lvl.drivingConfig?.carId ? lvl.drivingConfig.carId : 'trailBuggy'
  );

  const physicsId = oneOf<DrivingPhysicsId>(
    rawVeh.physicsId,
    ['arcadeDrift', 'grippyRally', 'offroadCrawler'],
    modifyExisting && lvl.drivingConfig?.physicsId ? lvl.drivingConfig.physicsId : 'arcadeDrift'
  );

  const driverId = oneOf<DriverTypeId>(
    rawVeh.driverId,
    ['stunt', 'ranger', 'skunk', 'bot'],
    modifyExisting && lvl.drivingConfig?.driverId ? lvl.drivingConfig.driverId : 'stunt'
  );

  const cameraView = oneOf<DrivingCameraView>(
    rawVeh.cameraView,
    ['closeChase', 'driverPov', 'farChase'],
    modifyExisting && lvl.drivingConfig?.cameraView ? lvl.drivingConfig.cameraView : 'closeChase'
  );

  // Custom Vehicle Specs
  const activeMods = drivingGuide?.mods ?? [];

  // Wheel style
  let wheelStyle = oneOf<VehicleWheelStyle>(
    rawCustom.wheelStyle,
    ['standard', 'thickMag', 'offroadKnobby', 'stoneRoller', 'slick'],
    carId === 'flintstones' ? 'stoneRoller' : carId === 'f1Racer' ? 'slick' : 'standard'
  );
  if (activeMods.includes('thickMagWheels')) wheelStyle = 'thickMag';
  if (activeMods.includes('stoneRollerWheels')) wheelStyle = 'stoneRoller';
  if (activeMods.includes('slickWheels')) wheelStyle = 'slick';

  // Roof style
  let roofStyle = oneOf<VehicleRoofStyle>(
    rawCustom.roofStyle,
    ['standard', 'sunroof', 'openTop', 'rollCage'],
    carId === 'sportCoupe' ? 'sunroof' : carId === 'motorbike' || carId === 'vintageRoadster' ? 'openTop' : 'standard'
  );
  if (activeMods.includes('tintedSunroof')) roofStyle = 'sunroof';
  if (activeMods.includes('openRoadster')) roofStyle = 'openTop';

  // Wing style
  let wingStyle = oneOf<VehicleWingStyle>(
    rawCustom.wingStyle,
    ['none', 'gliderWings', 'aeroFins', 'jetWing'],
    carId === 'f1Racer' ? 'aeroFins' : 'none'
  );
  if (activeMods.includes('chasmGliderWings')) wingStyle = 'gliderWings';
  if (activeMods.includes('turboJetWings')) wingStyle = 'jetWing';

  const defaultBodyColor =
    carId === 'flintstones'
      ? '#8C6747'
      : carId === 'f1Racer'
      ? '#EF4444'
      : carId === 'sportCoupe'
      ? '#D946EF'
      : '#38BDF8';

  const customVehicle: VehicleCustomSpec = {
    bodyColor: hexColor(rawCustom.bodyColor, defaultBodyColor),
    accentColor: hexColor(rawCustom.accentColor, carId === 'flintstones' ? '#E5D5C5' : '#38BDF8'),
    rimColor: hexColor(rawCustom.rimColor, carId === 'flintstones' ? '#9CA3AF' : '#F8FAFC'),
    wheelStyle,
    roofStyle,
    wingStyle,
    hasSpoiler: Boolean(rawCustom.hasSpoiler || carId === 'sportCoupe' || carId === 'f1Racer'),
    hasBullbar: Boolean(rawCustom.hasBullbar || carId === 'forestTruck'),
    hasTwinExhaust: Boolean(rawCustom.hasTwinExhaust || carId === 'sportCoupe' || carId === 'f1Racer'),
  };

  const nextDrivingConfig: DrivingConfig = {
    carId,
    physicsId,
    driverId,
    cameraView,
    customVehicle,
  };

  // Parse Track and Chasms
  const rawTrack = (raw.track && typeof raw.track === 'object' ? raw.track : {}) as Record<string, unknown>;
  let waypoints: [number, number][] = [];
  if (Array.isArray(rawTrack.waypoints) && rawTrack.waypoints.length >= 3) {
    waypoints = rawTrack.waypoints
      .map((p) =>
        Array.isArray(p) && p.length >= 2
          ? ([num(p[0], 0, -120, 120), num(p[1], 0, -120, 120)] as [number, number])
          : null
      )
      .filter((p): p is [number, number] => p !== null);
  }
  if (waypoints.length < 3) {
    waypoints = DrivingWaypoints;
  }

  // Chasm gaps
  const chasmGaps: DrivingChasmGap[] = [];
  if (Array.isArray(rawTrack.chasmGaps)) {
    for (const c of rawTrack.chasmGaps) {
      if (c && typeof c === 'object') {
        const rc = c as Record<string, unknown>;
        const idx = Math.max(
          0,
          Math.min(
            waypoints.length - 1,
            Math.round(num(rc.centerWaypointIndex, 0, 0, waypoints.length - 1))
          )
        );
        const r = num(rc.gapRadius, 18, 10, 32);
        const wp = waypoints[idx];
        const nextWp = waypoints[(idx + 1) % waypoints.length];
        const yawRad = Math.atan2(nextWp[0] - wp[0], nextWp[1] - wp[1]);
        chasmGaps.push({ x: wp[0], z: wp[1], yawRad, width: r * 1.4, length: r });
      }
    }
  }
  if (
    chasmGaps.length === 0 &&
    (activeMods.includes('carvedChasms') || customVehicle.wingStyle !== 'none')
  ) {
    // Carve 1 or 2 thrilling chasm gaps across the track!
    const midIdx1 = Math.floor(waypoints.length * 0.35);
    const wp1 = waypoints[midIdx1];
    const nextWp1 = waypoints[(midIdx1 + 1) % waypoints.length];
    chasmGaps.push({
      x: wp1[0],
      z: wp1[1],
      yawRad: Math.atan2(nextWp1[0] - wp1[0], nextWp1[1] - wp1[1]),
      width: 26,
      length: 18,
    });

    if (waypoints.length >= 7) {
      const midIdx2 = Math.floor(waypoints.length * 0.72);
      const wp2 = waypoints[midIdx2];
      const nextWp2 = waypoints[(midIdx2 + 1) % waypoints.length];
      chasmGaps.push({
        x: wp2[0],
        z: wp2[1],
        yawRad: Math.atan2(nextWp2[0] - wp2[0], nextWp2[1] - wp2[1]),
        width: 28,
        length: 20,
      });
    }
  }

  const trackHalfWidth = num(rawTrack.trackHalfWidth, 5.0, 3.5, 7.5);
  const surfaceLayer = 6; // rock / road

  // Sculpt island terrain with continuous track spline + carved chasm canyons
  const newTerrain = createCustomDrivingTrackTerrain({
    waypoints,
    trackHalfWidth,
    surfaceLayer,
    elevationBoost: 0.65,
    chasmGaps,
    baseTerrain: modifyExisting ? lvl.terrain : undefined,
  });

  // Entities placement:
  // Clean up old auto-driving props if fresh create
  const keepEntities = modifyExisting
    ? lvl.entities.filter(
        (e) =>
          !['flightCube', 'boostPad', 'roadBarrier', 'ramp', 'checkpointArch'].includes(
            e.propPreset ?? ''
          )
      )
    : [];

  const nextEntities: LevelEntity[] = [...keepEntities];

  const spawnPropEntity = (
    preset: PropPresetId,
    name: string,
    x: number,
    z: number,
    yaw: number = 0
  ) => {
    const boardPos = levelWorldToBoard(lvl, x, z);
    const ent = createEntity('prop', name, boardPos.x, boardPos.y, {
      propPreset: preset,
      rotation: (yaw * 180) / Math.PI,
    });
    nextEntities.push(ent);
  };

  // Place stunt ramps
  if (Array.isArray(raw.stuntRamps) && raw.stuntRamps.length > 0) {
    for (const r of raw.stuntRamps) {
      if (r && typeof r === 'object') {
        const rr = r as Record<string, unknown>;
        spawnPropEntity(
          'ramp',
          'Stunt Ramp',
          num(rr.x, 0, -120, 120),
          num(rr.z, 0, -120, 120),
          num(rr.yaw, 0, -Math.PI * 2, Math.PI * 2)
        );
      }
    }
  } else if (chasmGaps.length > 0 || activeMods.includes('stuntRamps')) {
    // Auto-place ramps right before chasm gaps
    for (const gap of chasmGaps) {
      const sy = Math.sin(gap.yawRad);
      const cy = Math.cos(gap.yawRad);
      const rampX = gap.x - sy * (gap.length * 0.95);
      const rampZ = gap.z - cy * (gap.length * 0.95);
      spawnPropEntity('ramp', 'Chasm Launch Ramp', rampX, rampZ, gap.yawRad);
    }
  }

  // Place Flight Cubes
  if (Array.isArray(raw.flightCubes) && raw.flightCubes.length > 0) {
    for (const fc of raw.flightCubes) {
      if (fc && typeof fc === 'object') {
        const rfc = fc as Record<string, unknown>;
        spawnPropEntity(
          'flightCube',
          'Flight Bonus Cube',
          num(rfc.x, 0, -120, 120),
          num(rfc.z, 0, -120, 120)
        );
      }
    }
  } else if (chasmGaps.length > 0 || activeMods.includes('flightBonusCubes')) {
    // Place flight cubes right before/at the edge of chasms
    for (const gap of chasmGaps) {
      const sy = Math.sin(gap.yawRad);
      const cy = Math.cos(gap.yawRad);
      const cubeX = gap.x - sy * (gap.length * 0.45);
      const cubeZ = gap.z - cy * (gap.length * 0.45);
      spawnPropEntity('flightCube', 'Flight Bonus Cube', cubeX, cubeZ);
    }
  }

  // Place Boost Pads
  if (Array.isArray(raw.boostPads) && raw.boostPads.length > 0) {
    for (const bp of raw.boostPads) {
      if (bp && typeof bp === 'object') {
        const rbp = bp as Record<string, unknown>;
        spawnPropEntity(
          'boostPad',
          'Turbo Boost Pad',
          num(rbp.x, 0, -120, 120),
          num(rbp.z, 0, -120, 120),
          num(rbp.yaw, 0, -Math.PI * 2, Math.PI * 2)
        );
      }
    }
  } else {
    // Place boost pads along straights (every 3rd waypoint)
    for (let i = 0; i < waypoints.length; i += 3) {
      const nextI = (i + 1) % waypoints.length;
      const wp = waypoints[i];
      const wpNext = waypoints[nextI];
      const dx = wpNext[0] - wp[0];
      const dz = wpNext[1] - wp[1];
      const yaw = Math.atan2(dx, dz);
      spawnPropEntity('boostPad', 'Turbo Boost Pad', wp[0] + dx * 0.5, wp[1] + dz * 0.5, yaw);
    }
  }

  // Place Road Barriers
  if (Array.isArray(raw.roadBarriers) && raw.roadBarriers.length > 0) {
    for (const rb of raw.roadBarriers) {
      if (rb && typeof rb === 'object') {
        const rrb = rb as Record<string, unknown>;
        spawnPropEntity(
          'roadBarrier',
          'Hazard Barrier',
          num(rrb.x, 0, -120, 120),
          num(rrb.z, 0, -120, 120),
          num(rrb.yaw, 0, -Math.PI * 2, Math.PI * 2)
        );
      }
    }
  }

  // Place Checkpoint Arches
  if (Array.isArray(raw.checkpointArches) && raw.checkpointArches.length > 0) {
    for (const ca of raw.checkpointArches) {
      if (ca && typeof ca === 'object') {
        const rca = ca as Record<string, unknown>;
        spawnPropEntity(
          'checkpointArch',
          'Rally Arch',
          num(rca.x, 0, -120, 120),
          num(rca.z, 0, -120, 120),
          num(rca.yaw, 0, -Math.PI * 2, Math.PI * 2)
        );
      }
    }
  } else {
    // Place 2-4 arches around circuit
    const step = Math.max(2, Math.floor(waypoints.length / 4));
    for (let i = 0; i < waypoints.length; i += step) {
      const nextI = (i + 1) % waypoints.length;
      const wp = waypoints[i];
      const wpNext = waypoints[nextI];
      const yaw = Math.atan2(wpNext[0] - wp[0], wpNext[1] - wp[1]);
      spawnPropEntity('checkpointArch', 'Rally Arch', wp[0], wp[1], yaw);
    }
  }

  // Player Spawn Point: place at start waypoint
  const firstWp = waypoints[0] ?? [0, 0];
  const spawnWorldX = Array.isArray(raw.playerSpawn)
    ? num(raw.playerSpawn[0], firstWp[0], -120, 120)
    : firstWp[0];
  const spawnWorldZ = Array.isArray(raw.playerSpawn)
    ? num(raw.playerSpawn[1], firstWp[1], -120, 120)
    : firstWp[1];
  const nextPlayerSpawn = levelWorldToBoard(lvl, spawnWorldX, spawnWorldZ);

  store.updateLevel('AI sculpt driving course & custom vehicle', (prev) => ({
    ...prev,
    gameplayMode: 'driving',
    biome,
    sky,
    weather,
    drivingConfig: nextDrivingConfig,
    terrain: newTerrain,
    startPoint: nextPlayerSpawn,
    entities: nextEntities,
  }));

  const flightBonusDesc =
    chasmGaps.length > 0
      ? ` with ${chasmGaps.length} deep carved chasm gorges & flight cubes`
      : '';

  return str(
    raw.summary,
    `Built custom ${carId} vehicle (${wheelStyle} wheels, ${roofStyle} roof, ${
      wingStyle !== 'none' ? `${wingStyle} wings` : 'no wings'
    }) on winding ${waypoints.length}-waypoint island track${flightBonusDesc}.`
  );
}

export function applyRoguelikeAiToStore(
  store: MakerStore,
  raw: Record<string, unknown>,
  options?: AiApplyOptions
): string {
  const lvl = store.currentLevel;
  const proj = store.currentProject;
  if (!lvl || !proj) throw new Error('No active roguelike level found.');

  const modifyExisting = Boolean(options?.modifyExisting);
  const guide = options?.roguelikeGuide;

  const SCENARIO_KINDS: readonly RoguelikeScenarioKind[] = [
    'ancientCrypt',
    'cyberpunkLab',
    'overgrownJungle',
    'volcanicAbyss',
    'frostCitadel',
    'sunkenTemple',
    'desertPyramid',
    'astralVoid',
  ];

  const scenarioHint =
    guide && guide.scenario !== 'auto'
      ? guide.scenario
      : typeof raw.scenarioKind === 'string'
      ? raw.scenarioKind
      : undefined;

  const scenarioKind = oneOf<RoguelikeScenarioKind>(
    scenarioHint,
    SCENARIO_KINDS,
    (lvl.dungeonStyle?.scenarioKind ??
      lvl.roguelikeConfig?.scenarioKind ??
      'ancientCrypt') as RoguelikeScenarioKind
  );

  const scenarioPreset =
    DUNGEON_THEME_PRESETS.find((p) => p.style.scenarioKind === scenarioKind) ??
    DUNGEON_THEME_PRESETS[0];

  const rawStyle = (raw.dungeonStyle ?? {}) as Record<string, unknown>;

  const wallStyle = oneOf<DungeonWallStyle>(
    rawStyle.wallStyle,
    Object.keys(DUNGEON_WALL_STYLE_META) as DungeonWallStyle[],
    modifyExisting && lvl.dungeonStyle
      ? lvl.dungeonStyle.wallStyle
      : scenarioPreset.style.wallStyle
  );

  const floorStyle = oneOf<DungeonFloorStyle>(
    rawStyle.floorStyle,
    Object.keys(DUNGEON_FLOOR_STYLE_META) as DungeonFloorStyle[],
    modifyExisting && lvl.dungeonStyle
      ? lvl.dungeonStyle.floorStyle
      : scenarioPreset.style.floorStyle
  );

  const propStyle = oneOf<DungeonPropStyle>(
    rawStyle.propStyle,
    Object.keys(DUNGEON_PROP_STYLE_META) as DungeonPropStyle[],
    modifyExisting && lvl.dungeonStyle
      ? lvl.dungeonStyle.propStyle
      : scenarioPreset.style.propStyle
  );

  const trapHint =
    guide?.traps && guide.traps.length > 0 ? guide.traps[0] : rawStyle.trapStyle;
  const trapStyle = oneOf<DungeonTrapStyle>(
    trapHint,
    Object.keys(DUNGEON_TRAP_STYLE_META) as DungeonTrapStyle[],
    modifyExisting && lvl.dungeonStyle
      ? lvl.dungeonStyle.trapStyle
      : scenarioPreset.style.trapStyle
  );

  const resolvedStyle: DungeonStyleConfig = {
    scenarioKind,
    wallStyle,
    floorStyle,
    propStyle,
    trapStyle,
    ...(rawStyle.wallTint ? { wallTint: hexColor(rawStyle.wallTint, '#CBD5E1') } : {}),
    ...(rawStyle.floorTint ? { floorTint: hexColor(rawStyle.floorTint, '#FFFFFF') } : {}),
    ...(rawStyle.propTint ? { propTint: hexColor(rawStyle.propTint, '#FFFFFF') } : {}),
    ...(rawStyle.trapTint ? { trapTint: hexColor(rawStyle.trapTint, '#FFFFFF') } : {}),
  };

  const rawCfg = (raw.roguelikeConfig ?? {}) as Record<string, unknown>;
  const prevCfg = lvl.roguelikeConfig ?? DEFAULT_ROGUELIKE_CONFIG;

  const densityMult =
    guide?.enemyDensity === 'light'
      ? 0.7
      : guide?.enemyDensity === 'intense'
      ? 1.5
      : guide?.enemyDensity === 'nightmare'
      ? 2.0
      : 1.0;

  const updatedRoguelikeCfg: RoguelikeConfig = {
    ...prevCfg,
    scenarioKind,
    dungeonStyle: resolvedStyle,
    bossInterval: Math.round(num(rawCfg.bossInterval, prevCfg.bossInterval, 1, 10)),
    difficultyScale: num(rawCfg.difficultyScale, prevCfg.difficultyScale * densityMult, 0.1, 1.0),
    trapDensity: num(rawCfg.trapDensity, prevCfg.trapDensity * densityMult, 0.2, 3.0),
    startingMaxHealth: Math.round(num(rawCfg.startingMaxHealth, prevCfg.startingMaxHealth, 2, 20)),
  };

  const rawAtmosphere = (raw.atmosphere ?? {}) as Record<string, unknown>;
  const defaultSkyForScenario: SkyPresetId =
    scenarioKind === 'cyberpunkLab'
      ? 'night'
      : scenarioKind === 'volcanicAbyss'
      ? 'cave'
      : scenarioKind === 'sunkenTemple'
      ? 'mist'
      : scenarioKind === 'frostCitadel'
      ? 'storm'
      : scenarioKind === 'astralVoid'
      ? 'night'
      : 'cave';

  const sky = oneOf<SkyPresetId>(
    rawAtmosphere.sky,
    ['sunny', 'golden', 'night', 'mist', 'storm', 'cave'],
    modifyExisting ? lvl.sky : defaultSkyForScenario
  );

  const weather = oneOf<WeatherKind>(
    rawAtmosphere.weather,
    ['none', 'fireflies', 'leaves', 'rain', 'snow'],
    modifyExisting
      ? lvl.weather
      : scenarioKind === 'frostCitadel'
      ? 'snow'
      : scenarioKind === 'volcanicAbyss' || scenarioKind === 'cyberpunkLab'
      ? 'fireflies'
      : 'none'
  );

  const shouldRegen = Boolean(raw.regenerateRooms) && !modifyExisting;

  if (shouldRegen) {
    const freshLevel = DungeonGenerator.generateFloor(
      lvl,
      Math.floor(Math.random() * 999999),
      1,
      updatedRoguelikeCfg
    );

    store.updateLevel('AI generate roguelike scenario', (l) => ({
      ...freshLevel,
      id: l.id,
      name: l.name,
      sky,
      weather,
    }));

    return str(
      raw.summary,
      `Applied ${scenarioPreset.name} scenario: regenerated floor layout with ${resolvedStyle.wallStyle} walls, ${resolvedStyle.trapStyle} traps, and themed enemy encounters.`
    );
  }

  store.updateLevel('AI apply roguelike scenario', (prev) => {
    let nextLevel = applyDungeonStyleToLevel(prev, resolvedStyle);
    nextLevel = {
      ...nextLevel,
      sky,
      weather,
      roguelikeConfig: updatedRoguelikeCfg,
      dungeonStyle: resolvedStyle,
    };

    if (Array.isArray(raw.traps) && raw.traps.length > 0) {
      const explicitTraps: LevelEntity[] = [];
      raw.traps.slice(0, 10).forEach((tRaw, idx) => {
        if (!tRaw || typeof tRaw !== 'object') return;
        const t = tRaw as Record<string, unknown>;
        const tStyle = oneOf<DungeonTrapStyle>(
          t.trapStyle,
          Object.keys(DUNGEON_TRAP_STYLE_META) as DungeonTrapStyle[],
          resolvedStyle.trapStyle
        );
        const tx = num(t.x, (idx % 3 - 1) * 6, -35, 35);
        const tz = num(t.z, Math.floor(idx / 3) * 6 - 6, -35, 35);
        const tName = typeof t.name === 'string' && t.name.trim() ? t.name.trim() : DUNGEON_TRAP_STYLE_META[tStyle].label;
        const tint = t.tint ? hexColor(t.tint, DUNGEON_TRAP_STYLE_META[tStyle].hazardHex) : undefined;
        const bx = Math.min(0.95, Math.max(0.05, tx / 76 + 0.5));
        const by = Math.min(0.95, Math.max(0.05, tz / 76 + 0.5));
        const trapEnt = createEntity('trap', tName, bx, by, {
          trapStyle: tStyle,
          styleTint: tint,
        });
        explicitTraps.push(trapEnt);
      });

      if (!modifyExisting) {
        nextLevel.entities = [
          ...nextLevel.entities.filter((e) => e.kind !== 'trap'),
          ...explicitTraps,
        ];
      } else {
        nextLevel.entities = [...nextLevel.entities, ...explicitTraps];
      }
    }

    if (Array.isArray(raw.enemies) && raw.enemies.length > 0) {
      const scenarioEnemyPool = SCENARIO_ENEMY_ARCHETYPES[scenarioKind] ?? ENEMY_ARCHETYPES;
      const explicitEnemies: LevelEntity[] = [];
      raw.enemies.slice(0, 12).forEach((eRaw, idx) => {
        if (!eRaw || typeof eRaw !== 'object') return;
        const e = eRaw as Record<string, unknown>;
        const fallbackArch = scenarioEnemyPool[idx % scenarioEnemyPool.length];
        const eName = typeof e.name === 'string' && e.name.trim() ? e.name.trim() : fallbackArch.name;
        const safeFallbackBrain = fallbackArch.brain === 'Flyer' ? 'Chaser' : fallbackArch.brain;
        const brain = oneOf<string>(e.brain, ['Chaser', 'Charger', 'Patroller'], safeFallbackBrain);
        const hp = Math.round(num(e.health, fallbackArch.baseHp, 1, 30));
        const spd = num(e.speed, fallbackArch.baseSpeed, 1.5, 6.0);
        const dmg = Math.round(num(e.damage, fallbackArch.damage, 1, 4));
        const scale = num(e.scale, fallbackArch.scale, 0.7, 2.0);
        const ex = num(e.x, (idx % 4 - 1.5) * 8, -35, 35);
        const ez = num(e.z, Math.floor(idx / 4) * 8 - 8, -35, 35);
        const bx = Math.min(0.95, Math.max(0.05, ex / 76 + 0.5));
        const by = Math.min(0.95, Math.max(0.05, ez / 76 + 0.5));
        const enemyEnt = createEntity('baddie', eName, bx, by, {
          brain,
          health: hp,
          speed: spd,
          damage: dmg,
          scale,
        });
        explicitEnemies.push(enemyEnt);
      });

      if (!modifyExisting) {
        nextLevel.entities = [
          ...nextLevel.entities.filter((e) => e.kind !== 'baddie' || e.isBoss),
          ...explicitEnemies,
        ];
      } else {
        nextLevel.entities = [...nextLevel.entities, ...explicitEnemies];
      }
    }

    if (raw.boss && typeof raw.boss === 'object') {
      const b = raw.boss as Record<string, unknown>;
      const scenarioBossPool = SCENARIO_BOSS_NAMES[scenarioKind] ?? BOSS_NAMES;
      const bossName = typeof b.name === 'string' && b.name.trim() ? b.name.trim() : scenarioBossPool[0];
      const bossHp = Math.round(num(b.health, 18, 8, 80));
      const bossSpd = num(b.speed, 3.2, 2.0, 5.0);
      const bossScale = num(b.scale, 1.6, 1.2, 2.5);
      const bx = num(b.x, 0, -32, 32);
      const bz = num(b.z, 20, -32, 32);
      const dialogue = typeof b.dialogue === 'string' && b.dialogue.trim() ? b.dialogue.trim() : `You dare trespass into the ${scenarioPreset.name}?`;
      const boardX = Math.min(0.95, Math.max(0.05, bx / 76 + 0.5));
      const boardY = Math.min(0.95, Math.max(0.05, bz / 76 + 0.5));

      const existingBoss = nextLevel.entities.find((e) => e.kind === 'baddie' && e.isBoss);
      if (existingBoss) {
        existingBoss.name = bossName;
        existingBoss.health = bossHp;
        existingBoss.speed = bossSpd;
        existingBoss.scale = bossScale;
        existingBoss.dialogue = dialogue;
      } else {
        const bossEnt = createEntity('baddie', bossName, boardX, boardY, {
          isBoss: true,
          brain: 'Boss',
          health: bossHp,
          speed: bossSpd,
          damage: 1,
          scale: bossScale,
          dialogue,
        });
        nextLevel.entities.push(bossEnt);
      }
    }

    return nextLevel;
  });

  return str(
    raw.summary,
    `Applied ${scenarioPreset.name} scenario: wall style ${resolvedStyle.wallStyle}, floor style ${resolvedStyle.floorStyle}, prop style ${resolvedStyle.propStyle}, and trap style ${resolvedStyle.trapStyle}.`
  );
}

export function applyRpgAiToStore(
  store: MakerStore,
  raw: Record<string, unknown>,
  options?: AiApplyOptions
): string {
  const lvl = store.currentLevel;
  const proj = store.currentProject;
  if (!lvl || !proj) throw new Error('No active RPG level found.');

  const modifyExisting = Boolean(options?.modifyExisting);
  const guide = options?.rpgGuide;

  const rawScenario =
    guide && guide.scenario !== 'auto'
      ? guide.scenario
      : typeof raw.scenarioKind === 'string'
      ? raw.scenarioKind
      : lvl.rpgConfig?.scenario ?? 'medievalVillage';

  const scenarioHint = oneOf<RpgScenarioId>(
    rawScenario,
    [
      'medievalVillage',
      'jungleRuins',
      'deepWoodedForest',
      'stoneTemple',
      'coastalVillage',
      'interiorCottage',
      'interiorTavern',
      'interiorCave',
    ],
    'medievalVillage'
  );

  const isInterior =
    Boolean(raw.isInterior) ||
    scenarioHint === 'interiorCottage' ||
    scenarioHint === 'interiorTavern' ||
    scenarioHint === 'interiorCave';

  const pathStyle = oneOf<RpgPathStyle>(
    guide?.pathStyle ?? raw.pathStyle,
    ['weatheredStone', 'ropeBridgeSlats', 'mossyCobble', 'woodPlankWalkway'],
    scenarioHint === 'jungleRuins'
      ? 'ropeBridgeSlats'
      : scenarioHint === 'coastalVillage'
      ? 'woodPlankWalkway'
      : 'weatheredStone'
  );

  const lootMode = oneOf<RpgLootMode>(
    guide?.lootStyle === 'traditionalChests'
      ? 'traditional'
      : guide?.lootStyle === 'cardChoice'
      ? 'fannedCards'
      : guide?.lootStyle === 'mixed'
      ? 'both'
      : raw.lootMode,
    ['both', 'traditional', 'fannedCards'],
    'both'
  );

  const atmo = (raw.atmosphere ?? {}) as Record<string, unknown>;
  const biome = oneOf<BiomeId>(
    atmo.biome,
    ['forest', 'island', 'meadow', 'cave', 'swamp', 'night'],
    scenarioHint === 'jungleRuins'
      ? 'swamp'
      : scenarioHint === 'deepWoodedForest'
      ? 'forest'
      : scenarioHint === 'stoneTemple' || scenarioHint === 'interiorCave'
      ? 'cave'
      : scenarioHint === 'coastalVillage'
      ? 'island'
      : 'forest'
  );
  const sky = oneOf<SkyPresetId>(
    atmo.sky,
    ['golden', 'sunny', 'night', 'mist', 'storm', 'cave'],
    scenarioHint === 'stoneTemple' || scenarioHint === 'interiorCave'
      ? 'cave'
      : scenarioHint === 'jungleRuins' || scenarioHint === 'deepWoodedForest'
      ? 'mist'
      : 'golden'
  );
  const weather = oneOf<WeatherKind>(
    atmo.weather,
    ['none', 'fireflies', 'leaves', 'rain', 'snow'],
    scenarioHint === 'jungleRuins'
      ? 'fireflies'
      : scenarioHint === 'deepWoodedForest'
      ? 'leaves'
      : 'fireflies'
  );
  const fogDensity = num(
    atmo.fogDensity,
    scenarioHint === 'jungleRuins' || scenarioHint === 'deepWoodedForest' ? 0.38 : 0.22,
    0.05,
    0.65
  );
  const volumetricLanterns =
    atmo.volumetricLanterns !== undefined ? Boolean(atmo.volumetricLanterns) : true;

  store.updateLevel('AI build isometric RPG scene', (prev) => {
    // Configure biome-accurate EZ-Tree canopy engine so jungleRuins NEVER gets pine or oak trees!
    const baseCanopy = prev.canopyEngine ?? createDefaultCanopyConfig();
    let nextCanopy = { ...baseCanopy, enabled: true, targetTrees: 'all' as const };
    if (scenarioHint === 'jungleRuins' || biome === 'swamp') {
      nextCanopy = {
        ...nextCanopy,
        treeType: 'fantasy',
        customTypeName: 'Tropical Vine Banyan',
        treeGeneratorMode: 'ezTree',
        barkStyle: 'rough',
        barkColor: '#4E3928',
        trunkHeight: 5.8,
        trunkThickness: 0.95,
        trunkLean: 0.28,
        majorBranchCount: 6,
        majorBranchLength: 2.3,
        majorBranchSpread: 1.25,
        majorBranchDroop: 0.25,
        gnarlAmount: 0.55,
        rootMode: 'all',
        rootCount: 7,
        rootReach: 2.4,
        rootArchHeight: 0.65,
        silhouette: 'umbrella',
        minPuffs: 7,
        maxPuffs: 12,
        canopyHeight: 5.5,
        basePuffSize: 2.6,
        foliageBaseColor: '#1E7A44',
        canopyLeavesEnabled: true,
        canopyLeafSeason: 'summer',
        canopyLeafColor: '#22C55E',
        canopyLeafSize: 0.19,
        fruitEnabled: true,
        fruitCount: 18,
        fruitSize: 0.28,
        fruitColor: '#4ADE80',
        fruitDistribution: 'hanging',
        fruitGlow: 0.35,
      };
    } else if (scenarioHint === 'deepWoodedForest') {
      nextCanopy = {
        ...nextCanopy,
        treeType: 'oak',
        customTypeName: 'Ancient Deepwood Elder',
        treeGeneratorMode: 'ezTree',
        barkStyle: 'knotty',
        barkColor: '#3B2A1E',
        trunkHeight: 6.6,
        trunkThickness: 1.35,
        trunkLean: 0.18,
        majorBranchCount: 6,
        majorBranchLength: 2.4,
        majorBranchSpread: 1.3,
        gnarlAmount: 0.78,
        hollowMode: 'lots',
        rootMode: 'all',
        rootCount: 6,
        rootReach: 2.5,
        silhouette: 'dome',
        minPuffs: 9,
        maxPuffs: 14,
        canopyHeight: 6.4,
        basePuffSize: 3.1,
        foliageBaseColor: '#1B5E37',
        canopyLeavesEnabled: true,
        canopyLeafSeason: 'mystic',
        canopyLeafColor: '#2E7D47',
        canopyLeafSize: 0.19,
      };
    }

    // Filter background scatter so Jungle Ruins has zero pine/birch trees and Interior scenes have clear floorplans
    let updatedTerrain = prev.terrain;
    if (updatedTerrain && !isInterior) {
      // Carve a real water-filled river gorge between two higher pieces of land so the slat rope bridge crosses real water
      updatedTerrain = carveRpgRiverGorgeTerrain(updatedTerrain, 0, -14);
    }
    if (updatedTerrain?.scatter) {
      if (isInterior) {
        updatedTerrain = {
          ...updatedTerrain,
          scatter: updatedTerrain.scatter.filter((s) => Math.hypot(s.x, s.z) > 38),
        };
      } else if (scenarioHint === 'jungleRuins' || biome === 'swamp') {
        updatedTerrain = {
          ...updatedTerrain,
          scatter: updatedTerrain.scatter.map((s, idx) =>
            s.kind === 'pine' || s.kind === 'birch'
              ? { ...s, kind: idx % 2 === 0 ? 'fern' : 'broadleaf', size: Math.max(1.2, s.size * 1.25) }
              : s
          ),
        };
      }
    }

    const nextLevel: GameLevel = {
      ...prev,
      gameplayMode: 'rpg',
      biome,
      sky,
      weather,
      fog: fogDensity,
      cameraMode: 'isometric',
      vistaPreset: isInterior ? 'none' : scenarioHint === 'jungleRuins' ? 'mistyHills' : prev.vistaPreset ?? 'none',
      canopyEngine: nextCanopy,
      terrain: updatedTerrain,
      rpgConfig: {
        scenario: scenarioHint,
        lootMode,
        pathStyle,
        isInterior,
        volumetricLanterns,
        cameraZoom: 25,
      },
    };

    const atWorld = (wx: number, wz: number) => levelWorldToBoard(nextLevel, wx, wz);
    const newEntities: LevelEntity[] = modifyExisting
      ? [...prev.entities.filter((e) => e.kind !== 'checkpoint')]
      : [];

    // If interior mode and no explicit interior building was provided, add the cutaway interior room
    const rawBuildings = Array.isArray(raw.buildings) ? raw.buildings : [];
    const hasInteriorBuilding = rawBuildings.some(
      (b) => b && typeof b === 'object' && String((b as Record<string, unknown>).kind ?? '').startsWith('interior')
    );
    if (isInterior && !hasInteriorBuilding && !modifyExisting) {
      const intKind =
        scenarioHint === 'interiorTavern'
          ? 'interiorTavern'
          : scenarioHint === 'interiorCave'
          ? 'interiorCave'
          : 'interiorCottage';
      const pt = atWorld(0, 0);
      newEntities.push(
        createEntity('prop', `Cutaway ${intKind.replace('interior', '')} Room`, pt.x, pt.y, {
          notes: `RPG Building: ${intKind}`,
          scale: 1.15,
        })
      );
    }

    // 1. Party & Companions
    const party = (raw.party ?? {}) as Record<string, unknown>;
    const companions = Array.isArray(party.companions) ? party.companions : [];
    companions.forEach((cRaw, idx) => {
      if (!cRaw || typeof cRaw !== 'object') return;
      const c = cRaw as Record<string, unknown>;
      const cName = typeof c.name === 'string' && c.name.trim() ? c.name.trim() : `Companion ${idx + 1}`;
      const cClass = typeof c.class === 'string' ? c.class : idx === 0 ? 'warrior' : 'mage';
      const cWeapon = typeof c.weapon === 'string' ? c.weapon : cClass === 'mage' ? 'staff' : cClass === 'ranger' ? 'bow' : 'sword';
      const pt = atWorld((idx - 1) * 2.8, 15.0 - (idx % 2) * 1.6);
      const companionEnt = createEntity('npc', cName, pt.x, pt.y, {
        isBuddy: true,
        dialogue: `Standing by your side with my ${cWeapon}! Walk to any building door and press E to open and explore inside!`,
        health: num(c.health, 32, 16, 65),
        notes: `RPG Companion: ${cClass}:${cWeapon}`,
      });
      newEntities.push(companionEnt);
    });

    // 2. Full-Sized Walk-In Buildings (taverns, blacksmiths, bakeries, butchers, apothecaries, greengrocers, cottages, watchtowers, shrines, temples, sci-fi & modern halls)
    let placedTavernPos: [number, number] | null = null;
    let placedCottagePos: [number, number] | null = null;
    const rpgBuildingCenters: { x: number; z: number }[] = [];
    rawBuildings.slice(0, 10).forEach((bRaw, idx) => {
      if (!bRaw || typeof bRaw !== 'object') return;
      const b = bRaw as Record<string, unknown>;
      const bKind = typeof b.kind === 'string' ? b.kind : 'cottage';
      const isWatchtower = bKind === 'watchtower';
      const defaultPos: [number, number] =
        bKind === 'tavern'
          ? [-14, 12]
          : bKind === 'blacksmith'
          ? [14, 11]
          : bKind === 'bakery'
          ? [-16, 26]
          : bKind === 'butcher'
          ? [16, 25]
          : bKind === 'apothecary'
          ? [-26, 4]
          : bKind === 'greengrocer'
          ? [26, 4]
          : bKind === 'watchtower'
          ? [0, 32]
          : bKind === 'temple' || bKind === 'shrine'
          ? [0, -33]
          : [-16.5, -1.5];
      let bx = num(b.x, defaultPos[0], -45, 45);
      let bz = num(b.z, defaultPos[1], -45, 36);
      // Quality safeguard: keep buildings strictly out of the river gorge channel (z in [-23, -5]) and central bridge road
      if (!isInterior && bz > -23 && bz < -5) {
        bz = bz >= -14 ? 10 : -32;
      }
      if (!isInterior && Math.abs(bx) < 8 && bz > -8 && !isWatchtower) {
        bx = idx % 2 === 0 ? -14 : 14;
      }
      if (!isInterior && updatedTerrain) {
        const footR = isWatchtower ? 4.2 : 7.2;
        const safe = findSafeDryPlacement(
          updatedTerrain,
          bx,
          bz,
          isWatchtower ? 5.5 : 7.5,
          footR,
          rpgBuildingCenters,
          isWatchtower ? 11.5 : 15.5
        );
        if (!safe.foundDry) return;
        bx = safe.x;
        bz = safe.z;
        updatedTerrain = flattenAiBuildingPad(updatedTerrain, bx, bz, isWatchtower ? 3.8 : 6.8);
        nextLevel.terrain = updatedTerrain;
      }
      rpgBuildingCenters.push({ x: bx, z: bz });
      if (bKind === 'tavern' && !placedTavernPos) placedTavernPos = [bx, bz];
      if (bKind === 'cottage' && !placedCottagePos) placedCottagePos = [bx, bz];

      const bName =
        typeof b.name === 'string' && b.name.trim()
          ? b.name.trim()
          : bKind === 'tavern'
          ? 'Golden Acorn Walk-In Tavern'
          : bKind === 'blacksmith'
          ? 'Ironhearth Walk-In Blacksmith Forge'
          : bKind === 'bakery'
          ? 'Honeycrust Storybook Bakery'
          : bKind === 'butcher'
          ? "Old Butcher's Storybook Shop"
          : bKind === 'apothecary'
          ? 'Thornwood Storybook Apothecary'
          : bKind === 'greengrocer'
          ? 'Harvest Storybook Greengrocer'
          : bKind === 'watchtower'
          ? 'Storybook Village Watchtower'
          : bKind === 'scifiBuilding'
          ? 'Walk-In Sci-Fi Command Outpost'
          : bKind === 'modernBuilding'
          ? 'Walk-In Modern Lodge Hall'
          : `Walk-In ${bKind.charAt(0).toUpperCase() + bKind.slice(1)}`;
      const pt = atWorld(bx, bz);
      const bRot = !isInterior && bx < -8 && bz < 6 ? 90 : !isInterior && bx > 8 && bz < 6 ? -90 : 0;
      const propEnt = createEntity('prop', bName, pt.x, pt.y, {
        notes: isWatchtower ? 'RPG Prop: watchtower' : `RPG Building: ${bKind}`,
        rotation: bRot, // Face front door toward the village street instead of adjacent building walls
        scale: isWatchtower ? num(b.scale, 1.0, 0.9, 1.2) : Math.max(1.0, num(b.scale, 1.0, 1.0, 1.28)),
      });
      newEntities.push(propEnt);
    });

    // 3. Props & Flora (stoneArchBridge, peak ropeBridge, watermill, windmill, marketStall, crossroadsSignpost, fences, well, chickens, pasture cows/pigs, tethered horses, hanging lamp posts, yard-raking villager, road villagers, tropical trees, exotic plants, hollow magic trees, weathered stone paths, lanterns, rune puzzles)
    const rawProps = Array.isArray(raw.propsAndFlora) ? raw.propsAndFlora : [];
    let hasRiverBridge = false;
    let hasPeakRopeBridge = false;
    let hasTetheredHorses = false;
    let hasFreePastureHorse = false;
    let hasVillageDog = false;
    let hasRakingVillager = false;
    let hasHangingLamps = false;
    let hasWatermill = false;
    let hasWindmill = false;
    let hasMarketStall = false;
    let hasCrossroadsSignpost = false;
    let fenceCount = 0;

    rawProps.slice(0, 32).forEach((pRaw, idx) => {
      if (!pRaw || typeof pRaw !== 'object') return;
      const p = pRaw as Record<string, unknown>;
      const kind = typeof p.kind === 'string' ? p.kind : 'lantern';
      const defaultPropLabel =
        kind === 'stoneArchBridge'
          ? 'Ancient Stone Arch Bridge'
          : kind === 'ropeBridge'
          ? 'Rope & Wooden Slat Bridge'
          : kind === 'watermill'
          ? 'River Watermill & Timber Sawmill'
          : kind === 'windmill'
          ? 'Hilltop Timber Windmill'
          : kind === 'marketStall'
          ? 'Oakhollow Market Stall'
          : kind === 'crossroadsSignpost'
          ? 'Forest Crossroads Signpost'
          : kind === 'pastureCow'
          ? 'Pasture Dairy Cow'
          : kind === 'pasturePig'
          ? 'Pasture Pig'
          : kind === 'freePastureHorse'
          ? 'Clover the Free Pasture Horse'
          : kind === 'villageDog'
          ? 'Barnaby the Village Dog'
          : `Prop ${idx + 1}`;
      const pName = typeof p.name === 'string' && p.name.trim() ? p.name.trim() : defaultPropLabel;
      let px = num(p.x, (idx % 5 - 2) * 10, -55, 55);
      let pz = num(p.z, Math.floor(idx / 5) * 10 - 20, -55, 55);

      if (kind === 'stoneArchBridge') {
        hasRiverBridge = true;
        px = 0;
        pz = -14;
      } else if (kind === 'ropeBridge') {
        if (Math.hypot(px + 32, pz + 33) < 14) {
          hasPeakRopeBridge = true;
          px = -32;
          pz = -33;
        } else {
          hasRiverBridge = true;
          px = 0;
          pz = -14;
        }
      }
      if (kind === 'watermill') hasWatermill = true;
      if (kind === 'windmill') hasWindmill = true;
      if (kind === 'marketStall') hasMarketStall = true;
      if (kind === 'crossroadsSignpost') hasCrossroadsSignpost = true;
      if (kind === 'tetheredHorses') hasTetheredHorses = true;
      if (kind === 'freePastureHorse') hasFreePastureHorse = true;
      if (kind === 'villageDog') hasVillageDog = true;
      if (kind === 'rakingVillager') hasRakingVillager = true;
      if (kind === 'hangingLampPost') hasHangingLamps = true;
      if (kind === 'fence') fenceCount++;

      // Dry-land placement guard for all non-water RPG props (bridges and riverbank watermills are exempt)
      const isWaterNativeProp =
        kind === 'stoneArchBridge' || kind === 'ropeBridge' || kind === 'watermill';
      if (!isInterior && !isWaterNativeProp && updatedTerrain) {
        const isLargeStructure = kind === 'windmill' || kind === 'watchtower';
        const safe = findSafeDryPlacement(
          updatedTerrain,
          px,
          pz,
          isLargeStructure ? 6.0 : 3.5,
          isLargeStructure ? 4.2 : 1.6,
          isLargeStructure ? rpgBuildingCenters : undefined,
          isLargeStructure ? 12.0 : 0
        );
        if (isLargeStructure && !safe.foundDry) return;
        px = safe.x;
        pz = safe.z;
        if (isLargeStructure) {
          updatedTerrain = flattenAiBuildingPad(updatedTerrain, px, pz, 3.8);
          nextLevel.terrain = updatedTerrain;
          rpgBuildingCenters.push({ x: px, z: pz });
        }
      }

      const pt = atWorld(px, pz);
      if (kind === 'roadVillager') {
        newEntities.push(
          createEntity('npc', pName.includes('Prop') ? `Village Traveler ${idx + 1}` : pName, pt.x, pt.y, {
            brain: 'wander',
            speed: 1.3,
            dialogue: 'Greetings traveler! You can open the Tavern and Blacksmith doors with E and walk inside, or explore the Cursed Caves up the mountain trail.',
            notes: 'RPG Villager: roadWalker',
          })
        );
        return;
      }

      const isBridge = kind === 'ropeBridge' || kind === 'stoneArchBridge';
      const isLight = kind === 'lantern';
      const isPuzzle = kind === 'runePuzzle';
      const ent = createEntity(isLight ? 'light' : isPuzzle ? 'puzzle' : 'prop', pName, pt.x, pt.y, {
        notes: isLight ? 'RPG Lantern: volumetric' : `RPG Prop: ${kind}`,
        rotation: isBridge ? 0 : num(p.rotationDeg, 0, -180, 180),
        scale: isBridge ? 1.0 : num(p.scale, 1.0, 0.85, 1.5),
      });
      newEntities.push(ent);
    });

    // Under-the-hood Quality Control Safeguards:
    // A. Ensure a real walkable bridge crosses the Emerald Gorge River at (0, -14)
    if (!isInterior && !modifyExisting && !hasRiverBridge) {
      const useRopeRiver = scenarioHint === 'jungleRuins' || scenarioHint === 'deepWoodedForest';
      const bridgePt = atWorld(0, -14);
      newEntities.push(
        createEntity(
          'prop',
          useRopeRiver ? 'Rope Bridge with Broken Slat' : 'Ancient Stone Arch Bridge',
          bridgePt.x,
          bridgePt.y,
          {
            notes: useRopeRiver ? 'RPG Prop: ropeBridge' : 'RPG Prop: stoneArchBridge',
            rotation: 0,
            scale: 1.0,
          }
        )
      );
    }
    if (
      !isInterior &&
      !modifyExisting &&
      !hasPeakRopeBridge &&
      scenarioHint === 'medievalVillage'
    ) {
      const peakBridgePt = atWorld(-32, -33);
      newEntities.push(
        createEntity('prop', 'Peak-to-Peak Rope & Slat Bridge', peakBridgePt.x, peakBridgePt.y, {
          notes: 'RPG Prop: ropeBridge',
          rotation: 0,
          scale: 1.0,
        })
      );
    }

    // B. For Medieval/Coastal Villages, automatically ensure realism props (crossroads signpost, market stalls, watermill, windmill, tethered horses, fenced chickens, hanging lamp posts, raking villager & strolling villagers)
    if (
      !isInterior &&
      !modifyExisting &&
      (scenarioHint === 'medievalVillage' || scenarioHint === 'coastalVillage' || placedTavernPos !== null)
    ) {
      if (!hasCrossroadsSignpost) {
        const sPt = atWorld(-3.2, 31);
        newEntities.push(
          createEntity('prop', 'Forest Crossroads Signpost', sPt.x, sPt.y, {
            notes: 'RPG Prop: crossroadsSignpost',
            scale: 1.0,
            rotation: -12,
          })
        );
      }
      if (!hasMarketStall) {
        for (const [mx, mz, mName, mTint, mRot] of [
          [-6.8, 22, 'Red Striped Orchard Market Stall', '#B91C1C', 18],
          [6.8, 22, 'Emerald Herb Market Stall', '#15803D', -18],
        ] as [number, number, string, string, number][]) {
          const mPt = atWorld(mx, mz);
          newEntities.push(
            createEntity('prop', mName, mPt.x, mPt.y, {
              notes: 'RPG Prop: marketStall',
              styleTint: mTint,
              scale: 1.0,
              rotation: mRot,
            })
          );
        }
      }
      if (!hasWatermill && scenarioHint === 'medievalVillage') {
        const wPt = atWorld(23, -5.5);
        newEntities.push(
          createEntity('prop', 'River Watermill & Timber Sawmill', wPt.x, wPt.y, {
            notes: 'RPG Prop: watermill',
            scale: 1.0,
            rotation: 0,
          })
        );
      }
      if (!hasWindmill && scenarioHint === 'medievalVillage') {
        const wmPt = atWorld(28, 28);
        newEntities.push(
          createEntity('prop', 'Hilltop Timber Windmill', wmPt.x, wmPt.y, {
            notes: 'RPG Prop: windmill',
            scale: 1.0,
            rotation: -28,
          })
        );
      }
      if (!hasTetheredHorses) {
        const [tx, tz] = placedTavernPos ?? [-13, 11];
        const hPt = atWorld(tx + 5.8, tz + 6.8);
        newEntities.push(
          createEntity('prop', 'Tethered Tavern Horses & Hitching Post', hPt.x, hPt.y, {
            notes: 'RPG Prop: tetheredHorses',
            scale: 1.0,
            rotation: 0,
          })
        );
      }
      if (!hasRakingVillager) {
        const [cx, cz] = placedCottagePos ?? [-14, -1];
        const rPt = atWorld(cx + 5.8, cz + 5.2);
        newEntities.push(
          createEntity('prop', 'Villager Raking Yard Leaves', rPt.x, rPt.y, {
            notes: 'RPG Prop: rakingVillager',
            scale: 1.0,
            rotation: 24,
          })
        );
      }
      if (!hasHangingLamps) {
        for (const [lx, lz, rot] of [
          [-3.8, 22.0, 0],
          [3.8, 22.0, 180],
          [-3.8, 9.5, 0],
          [3.8, 9.5, 180],
          [-3.8, -5.0, 0],
          [3.8, -5.0, 180],
        ] as [number, number, number][]) {
          const lPt = atWorld(lx, lz);
          newEntities.push(
            createEntity('prop', 'Village Hanging Lamp Post', lPt.x, lPt.y, {
              notes: 'RPG Prop: hangingLampPost',
              scale: 1.0,
              rotation: rot,
            })
          );
        }
      }
      if (fenceCount < 4) {
        for (const [fx, fz, rot] of [
          [10.8, 19.6, 4],
          [13.2, 19.6, -5],
          [10.8, 24.4, -4],
          [13.2, 24.4, 5],
          [9.5, 22.0, 92],
          [14.5, 22.0, 88],
        ] as [number, number, number][]) {
          const fPt = atWorld(fx, fz);
          newEntities.push(
            createEntity('prop', 'Distressed Split-Rail Fence', fPt.x, fPt.y, {
              notes: 'RPG Prop: fence',
              scale: 1.0,
              rotation: rot,
            })
          );
        }
        for (const [ckX, ckZ, tint] of [
          [11.4, 21.5, '#FFFBEB'],
          [12.6, 22.4, '#FDE68A'],
          [11.8, 23.1, '#D97706'],
        ] as [number, number, string][]) {
          const cPt = atWorld(ckX, ckZ);
          newEntities.push(
            createEntity('prop', 'Wandering Village Chicken', cPt.x, cPt.y, {
              notes: 'RPG Prop: chicken',
              scale: 0.9,
              styleTint: tint,
            })
          );
        }
      }
      // Add strolling villagers on the road
      for (const [vx, vz, vName, vLine] of [
        [-1.6, 20.5, 'Miller Gareth (Village Peddler)', 'The tavern fireplace is roaring and horses are hitched out front!'],
        [1.8, 7.0, 'Elspeth (Village Weaver)', 'Hear that hammer ringing? The blacksmith is forging a glowing blade with sparks flying!'],
      ] as [number, number, string, string][]) {
        const vPt = atWorld(vx, vz);
        newEntities.push(
          createEntity('npc', vName, vPt.x, vPt.y, {
            brain: 'wander',
            speed: 1.3,
            dialogue: vLine,
            notes: 'RPG Villager: roadWalker',
          })
        );
      }
      if (!hasVillageDog) {
        const dPt = atWorld(2.2, 16.5);
        newEntities.push(
          createEntity('prop', 'Barnaby the Village Dog', dPt.x, dPt.y, {
            notes: 'RPG Prop: villageDog',
            scale: 1.0,
            rotation: -35,
          })
        );
      }
      if (!hasFreePastureHorse) {
        const fhPt = atWorld(16.2, 2.2);
        newEntities.push(
          createEntity('prop', 'Willow the Free Pasture Horse', fhPt.x, fhPt.y, {
            notes: 'RPG Prop: freePastureHorse',
            scale: 1.0,
            rotation: -40,
          })
        );
      }
    }


    // 4. Enemies & Monsters (including Ogre Brutes with brute-force throw!)
    const rawEnemies = Array.isArray(raw.enemies) ? raw.enemies : [];
    rawEnemies.slice(0, 12).forEach((eRaw, idx) => {
      if (!eRaw || typeof eRaw !== 'object') return;
      const e = eRaw as Record<string, unknown>;
      const archetype = typeof e.archetype === 'string' ? e.archetype : 'bandit';
      const isOgre = archetype === 'ogre' || String(e.name ?? '').toLowerCase().includes('ogre');
      const eName =
        typeof e.name === 'string' && e.name.trim()
          ? e.name.trim()
          : isOgre
          ? 'Ogre Brute'
          : `Bandit Raider ${idx + 1}`;
      const ex = num(e.x, (idx % 4 - 1.5) * 13, -50, 50);
      const ez = num(e.z, Math.floor(idx / 4) * 13 - 18, -50, 50);
      const boardX = Math.min(0.9, Math.max(0.1, ex / 76 + 0.5));
      const boardY = Math.min(0.9, Math.max(0.1, ez / 76 + 0.5));
      const baddieEnt = createEntity('baddie', eName, boardX, boardY, {
        brain: 'Chaser',
        isBoss: isOgre,
        health: num(e.health, isOgre ? 42 : 22, 10, 75),
        speed: isOgre ? 2.25 : 2.85,
        damage: isOgre ? 2 : 1,
        scale: isOgre ? 1.38 : 1.0,
        notes: `RPG Enemy: ${archetype}`,
        pickupable: true,
        pickupItemId: isOgre ? 'iron_sword' : 'health_potion',
        pickupQty: 1,
      });
      newEntities.push(baddieEnt);
    });

    // 5. Loots & Fanned-out Cards
    const rawLoots = Array.isArray(raw.lootsAndCards) ? raw.lootsAndCards : [];
    rawLoots.slice(0, 8).forEach((lRaw, idx) => {
      if (!lRaw || typeof lRaw !== 'object') return;
      const l = lRaw as Record<string, unknown>;
      const isCard = l.kind === 'cardChoice' || lootMode === 'fannedCards';
      const lName =
        typeof l.name === 'string' && l.name.trim()
          ? l.name.trim()
          : isCard
          ? `Fanned Skill & Loot Cards ${idx + 1}`
          : `Adventurer Treasure Chest ${idx + 1}`;
      const lx = num(l.x, (idx % 3 - 1) * 16, -45, 45);
      const lz = num(l.z, Math.floor(idx / 3) * 16 - 22, -45, 45);
      const boardX = Math.min(0.9, Math.max(0.1, lx / 76 + 0.5));
      const boardY = Math.min(0.9, Math.max(0.1, lz / 76 + 0.5));
      const treasureEnt = createEntity('treasure', lName, boardX, boardY, {
        loot: isCard ? 'Coins' : 'Health',
        pickupable: true,
        pickupItemId: typeof l.rewardItem === 'string' ? l.rewardItem : 'health_potion',
        pickupQty: 2,
        notes: isCard ? 'RPG Card Choice' : 'RPG Chest',
      });
      newEntities.push(treasureEnt);
    });

    nextLevel.entities = [...prev.entities.filter((e) => e.kind === 'checkpoint'), ...newEntities];
    return nextLevel;
  });

  return str(
    raw.summary,
    `Built isometric RPG scene (${scenarioHint}): populated refined organic buildings, companion party, biome-accurate flora & paths, volumetric lanterns, enemies with evaporating overhead health points, and ${lootMode === 'fannedCards' ? 'fanned-out reward card choices' : 'treasure chests & fanned reward cards'}.`
  );
}

function isSinglePointWet(
  terrain: TerrainData,
  x: number,
  z: number,
  safetyMargin: number
): boolean {
  const sampledH = sampleTerrainHeight(terrain, x, z);
  if (sampledH <= IslandTerrain.waterLevel + 1.05) {
    return true;
  }

  // On Floating Island / Maplebrook Hollow natural island terrains, also guard against IslandRiver
  if (
    typeof terrain.worldRadius === 'number' &&
    terrain.worldRadius >= 260 &&
    !terrain.proceduralConfig
  ) {
    if (IslandRiver.distanceTo(x, z) < 7.8 + safetyMargin) {
      return true;
    }
  }

  const bodies = terrain.waterBodies ?? [];
  for (const wb of bodies) {
    const wbSurfaceY = IslandTerrain.waterLevel + (wb.waterLevelOffset ?? 0);
    if (wb.kind === 'river' || wb.kind === 'stream') {
      const pts: [number, number][] =
        wb.points && wb.points.length >= 2
          ? wb.points
          : [
              [wb.center[0] - wb.radiusX * 0.5, wb.center[1]] as [number, number],
              [wb.center[0] + wb.radiusX * 0.5, wb.center[1]] as [number, number],
            ];
      const riverHalfWidth = Math.max(2.2, (wb.width ?? 8) * 0.5) + safetyMargin;
      for (let i = 0; i < pts.length - 1; i++) {
        const [x1, z1] = pts[i];
        const [x2, z2] = pts[i + 1];
        const dx = x2 - x1;
        const dz = z2 - z1;
        const lenSq = dx * dx + dz * dz;
        let t = 0;
        if (lenSq > 0.0001) {
          t = Math.max(0, Math.min(1, ((x - x1) * dx + (z - z1) * dz) / lenSq));
        }
        const px = x1 + t * dx;
        const pz = z1 + t * dz;
        const dist = Math.hypot(x - px, z - pz);
        if (dist <= riverHalfWidth) {
          return true;
        }
      }
    } else {
      const rx = Math.max(3, wb.radiusX + safetyMargin);
      const rz = Math.max(3, wb.radiusZ + safetyMargin);
      const normDist = Math.hypot((x - wb.center[0]) / rx, (z - wb.center[1]) / rz);
      if (normDist <= 1.0) {
        return true;
      }
      if (
        sampledH <= wbSurfaceY + 0.9 &&
        Math.hypot((x - wb.center[0]) / (rx + 4), (z - wb.center[1]) / (rz + 4)) <= 1.0
      ) {
        return true;
      }
    }
  }

  return false;
}

function isPointInWaterBody(
  terrain: TerrainData,
  x: number,
  z: number,
  safetyMargin = 4.5,
  footprintRadius = 0
): boolean {
  if (isSinglePointWet(terrain, x, z, safetyMargin)) {
    return true;
  }
  if (footprintRadius > 0.25) {
    const edgeMargin = Math.max(2.4, safetyMargin * 0.55);
    const diag = footprintRadius * 0.78;
    const offsets: [number, number][] = [
      [footprintRadius, 0],
      [-footprintRadius, 0],
      [0, footprintRadius],
      [0, -footprintRadius],
      [diag, diag],
      [-diag, diag],
      [diag, -diag],
      [-diag, -diag],
    ];
    let minH = sampleTerrainHeight(terrain, x, z);
    let maxH = minH;
    for (const [ox, oz] of offsets) {
      const sx = x + ox;
      const sz = z + oz;
      if (isSinglePointWet(terrain, sx, sz, edgeMargin)) {
        return true;
      }
      const sh = sampleTerrainHeight(terrain, sx, sz);
      if (sh < minH) minH = sh;
      if (sh > maxH) maxH = sh;
    }
    // Reject steep water-edge dropoffs where part of a building foundation would hang into a bank
    if (maxH - minH > 4.2 && minH < IslandTerrain.waterLevel + 2.0) {
      return true;
    }
  }
  return false;
}

export function findSafeDryPlacement(
  terrain: TerrainData,
  startX: number,
  startZ: number,
  safetyMargin = 6.0,
  footprintRadius = 0,
  existingCenters?: { x: number; z: number }[],
  minSpacing = 0
): { x: number; z: number; foundDry: boolean } {
  const terrainRadius = getTerrainRadius(terrain);
  const maxBound = Math.max(95, Math.min(terrainRadius - 14, 380));

  const isSpacedOk = (tx: number, tz: number): boolean => {
    if (!existingCenters || minSpacing <= 0) return true;
    for (const c of existingCenters) {
      if (Math.hypot(tx - c.x, tz - c.z) < minSpacing) return false;
    }
    return true;
  };

  if (
    Math.abs(startX) <= maxBound &&
    Math.abs(startZ) <= maxBound &&
    !isPointInWaterBody(terrain, startX, startZ, safetyMargin, footprintRadius) &&
    isSpacedOk(startX, startZ)
  ) {
    return { x: startX, z: startZ, foundDry: true };
  }

  let fallbackDry: { x: number; z: number } | null = null;
  const maxSearchR = Math.min(96, maxBound * 0.85);
  for (let r = 4; r <= maxSearchR; r += 3.0) {
    const angleSteps = Math.max(12, Math.floor(r * 2.2));
    for (let a = 0; a < angleSteps; a++) {
      const theta = (a / angleSteps) * Math.PI * 2;
      const testX = startX + Math.cos(theta) * r;
      const testZ = startZ + Math.sin(theta) * r;
      if (Math.abs(testX) > maxBound || Math.abs(testZ) > maxBound) continue;
      if (!isSpacedOk(testX, testZ)) continue;
      if (!isPointInWaterBody(terrain, testX, testZ, safetyMargin, footprintRadius)) {
        const h = sampleTerrainHeight(terrain, testX, testZ);
        if (h >= IslandTerrain.waterLevel + 1.25) {
          const probeR = Math.max(2.5, footprintRadius * 0.75);
          const slopeSpan =
            Math.max(
              Math.abs(sampleTerrainHeight(terrain, testX + probeR, testZ) - h),
              Math.abs(sampleTerrainHeight(terrain, testX - probeR, testZ) - h),
              Math.abs(sampleTerrainHeight(terrain, testX, testZ + probeR) - h),
              Math.abs(sampleTerrainHeight(terrain, testX, testZ - probeR) - h)
            );
          if (slopeSpan <= 2.4) {
            return { x: testX, z: testZ, foundDry: true };
          }
          if (!fallbackDry) {
            fallbackDry = { x: testX, z: testZ };
          }
        }
      }
    }
  }

  if (fallbackDry) {
    return { x: fallbackDry.x, z: fallbackDry.z, foundDry: true };
  }
  return { x: startX, z: startZ, foundDry: false };
}

function flattenAiBuildingPad(
  terrain: TerrainData,
  wx: number,
  wz: number,
  halfRadius: number
): TerrainData {
  const size = terrain.size;
  const width = size + 1;
  const radius = getTerrainRadius(terrain);
  const step = (2 * radius) / size;
  const invStep = 1 / step;
  const heights = [...terrain.heights];

  const samples: number[] = [];
  for (let ix = -1; ix <= 1; ix++) {
    for (let iz = -1; iz <= 1; iz++) {
      samples.push(sampleTerrainHeight(terrain, wx + ix * halfRadius * 0.7, wz + iz * halfRadius * 0.7));
    }
  }
  samples.sort((a, b) => a - b);
  const medianH = samples[Math.floor(samples.length * 0.5)] ?? IslandTerrain.waterLevel + 1.6;
  const targetH = Math.max(IslandTerrain.waterLevel + 1.35, medianH);

  const flatR = halfRadius + 1.6;
  const blendR = flatR + 6.5;
  const blendSq = blendR * blendR;
  const r0 = Math.max(0, Math.floor((wz - blendR + radius) * invStep));
  const r1 = Math.min(size, Math.ceil((wz + blendR + radius) * invStep));
  const c0 = Math.max(0, Math.floor((wx - blendR + radius) * invStep));
  const c1 = Math.min(size, Math.ceil((wx + blendR + radius) * invStep));
  const quintic = (t: number) => {
    const c = Math.max(0, Math.min(1, t));
    return c * c * c * (c * (c * 6 - 15) + 10);
  };

  for (let row = r0; row <= r1; row++) {
    const vz = -radius + row * step;
    const dz = vz - wz;
    const dzSq = dz * dz;
    const rowOff = row * width;
    for (let col = c0; col <= c1; col++) {
      const vx = -radius + col * step;
      const dx = vx - wx;
      const dSq = dx * dx + dzSq;
      if (dSq > blendSq) continue;
      // Never fill in riverbeds or water bodies when leveling a nearby building pad
      if (isSinglePointWet(terrain, vx, vz, 1.5)) continue;
      const d = Math.sqrt(dSq);
      const idx = rowOff + col;
      if (d <= flatR) {
        heights[idx] = targetH;
      } else {
        const s = quintic((d - flatR) / Math.max(0.01, blendR - flatR));
        heights[idx] = targetH * (1 - s) + heights[idx] * s;
      }
    }
  }

  return {
    ...terrain,
    heights,
    revision: terrain.revision + 1,
  };
}

function getClosestRoadPointAndNormal(
  road: RoadSpline,
  x: number,
  z: number
): {
  pt: [number, number];
  tangent: [number, number];
  normal: [number, number];
  dist: number;
} | null {
  const pts = road.points;
  if (!pts || pts.length < 2) return null;
  let bestDist = Infinity;
  let bestPt: [number, number] = [pts[0][0], pts[0][1]];
  let bestTangent: [number, number] = [1, 0];

  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, z1] = pts[i];
    const [x2, z2] = pts[i + 1];
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.001) continue;
    const t = Math.max(0, Math.min(1, ((x - x1) * dx + (z - z1) * dz) / (len * len)));
    const px = x1 + t * dx;
    const pz = z1 + t * dz;
    const dist = Math.hypot(x - px, z - pz);
    if (dist < bestDist) {
      bestDist = dist;
      bestPt = [px, pz];
      bestTangent = [dx / len, dz / len];
    }
  }

  const normal: [number, number] = [-bestTangent[1], bestTangent[0]];
  return { pt: bestPt, tangent: bestTangent, normal, dist: bestDist };
}

export function applyWorldTerraformToStore(
  store: MakerStore,
  raw: Record<string, unknown>,
  options?: AiApplyOptions
): string {
  const lvl = store.currentLevel;
  const proj = store.currentProject;
  if (!lvl || !proj) throw new Error('No active level found to terraform.');

  if (getEnvironmentType(lvl) === 'sideScroller' || typeof raw.layoutStyle === 'string') {
    return applyPlatformerAiToStore(store, raw, options);
  }

  if (lvl.gameplayMode === 'driving' || raw.track || raw.vehicle) {
    return applyDrivingAiToStore(store, raw, options);
  }

  if (lvl.gameplayMode === 'rpg' || raw.party || raw.buildings || raw.propsAndFlora || raw.lootsAndCards) {
    return applyRpgAiToStore(store, raw, options);
  }

  if (
    lvl.gameplayMode === 'roguelike' ||
    typeof raw.scenarioKind === 'string' ||
    raw.dungeonStyle ||
    raw.roguelikeConfig
  ) {
    return applyRoguelikeAiToStore(store, raw, options);
  }

  const modifyExisting = Boolean(options?.modifyExisting);
  const oceanOnly = !modifyExisting && Boolean(raw.oceanOnly);

  const biome = oneOf<BiomeId>(
    raw.biome,
    ['meadow', 'island', 'forest', 'snow', 'desert', 'cave', 'swamp', 'night'],
    modifyExisting ? lvl.biome : oceanOnly ? 'island' : 'meadow'
  );
  const rawLandmarksPreview = Array.isArray(raw.landmarks) ? raw.landmarks : [];
  const hasStorybookVillageLandmark = rawLandmarksPreview.some((entry) => {
    if (!entry || typeof entry !== 'object') return false;
    const k = String((entry as Record<string, unknown>).kind ?? '');
    return (
      k === 'tavern' ||
      k === 'blacksmith' ||
      k === 'bakery' ||
      k === 'butcher' ||
      k === 'apothecary' ||
      k === 'greengrocer' ||
      k === 'cottage' ||
      k === 'watchtower'
    );
  });
  const sky = oneOf<SkyPresetId>(
    raw.sky,
    ['sunny', 'golden', 'night', 'mist', 'storm', 'cave'],
    modifyExisting ? lvl.sky : hasStorybookVillageLandmark ? 'golden' : 'sunny'
  );
  const weather = oneOf<WeatherKind>(
    raw.weather,
    ['none', 'fireflies', 'leaves', 'rain', 'snow'],
    modifyExisting ? lvl.weather : 'none'
  );

  // Full ocean scratch reset
  if (oceanOnly) {
    const blankWm = createEmptyWorldMap();
    const freshTerrain = createScratchOceanTerrain();
    store.updateProject(
      'AI reset world ocean',
      (prev) => ({
        ...prev,
        worldMap: blankWm,
        levels: prev.levels.map((l) =>
          l.id === lvl.id
            ? {
                ...l,
                biome: 'island',
                sky: 'sunny',
                weather: 'none',
                fog: 0.14,
                vistaPreset: 'none',
                vistaItems: [],
                sceneryTextures: undefined,
                timeOfDay: undefined,
                grass: undefined,
                terrain: freshTerrain,
                entities: [],
              }
            : l
        ),
      }),
      true
    );
    store.setSelectedLevelID(lvl.id);
    store.setSelectedEntityID(null);
    store.setWorldEditorScope('worldMap');
    return str(raw.summary, 'Cleared all land and reset to a blank open ocean world.');
  }

  const rawMtnCfg =
    raw.mountainConfig && typeof raw.mountainConfig === 'object'
      ? (raw.mountainConfig as Record<string, unknown>)
      : null;

  const allowSnow =
    biome === 'snow' ||
    weather === 'snow' ||
    (modifyExisting &&
      (lvl.biome === 'snow' ||
        (lvl.terrain?.mountainConfig?.snowStartHeight ?? 28) <= 18));

  // Fresh builds start from a clean green grassy island — never inherit snow or old terraforming!
  let nextTerrain = modifyExisting
    ? ensureUpgradedTerrain(lvl.terrain ?? createInitialTerrain())
    : ensureUpgradedTerrain(createInitialTerrain());

  if (!modifyExisting && !allowSnow) {
    // Strip any stray snow layer or frost weathering from fresh base terrain
    nextTerrain = {
      ...nextTerrain,
      layers: nextTerrain.layers.map((layerVal) => (layerVal === 3 ? 0 : layerVal)),
      weathering: undefined,
      caves: [],
      roads: [],
      waterBodies: [],
      scatter: [],
      freeformWorld: false,
      revision: nextTerrain.revision + 1,
    };
  }

  const baseMtnCfg = nextTerrain.mountainConfig ?? createDefaultMountainConfig();
  const requestedSnowStart = rawMtnCfg
    ? num(rawMtnCfg.snowStartHeight, allowSnow ? 10.6 : 28, 5, 32)
    : allowSnow
      ? baseMtnCfg.snowStartHeight
      : 28;
  const resolvedSnowStart = allowSnow ? requestedSnowStart : Math.max(28, requestedSnowStart);

  nextTerrain = {
    ...nextTerrain,
    mountainConfig: {
      rockStartHeight: rawMtnCfg
        ? num(rawMtnCfg.rockStartHeight, baseMtnCfg.rockStartHeight, 2, 14)
        : baseMtnCfg.rockStartHeight,
      snowStartHeight: resolvedSnowStart,
      bandTransition: baseMtnCfg.bandTransition,
      roughness: rawMtnCfg
        ? num(rawMtnCfg.roughness, baseMtnCfg.roughness, 0.1, 1)
        : baseMtnCfg.roughness,
      noiseType: rawMtnCfg
        ? oneOf(
            rawMtnCfg.noiseType,
            ['fbm', 'ridged', 'billow', 'terraced'] as const,
            baseMtnCfg.noiseType
          )
        : baseMtnCfg.noiseType,
      noiseScale: baseMtnCfg.noiseScale,
      randomness: baseMtnCfg.randomness,
      autoSlopeWeathering: baseMtnCfg.autoSlopeWeathering,
    },
  };

  // Optional ZyFou procedural landform synthesis & triplanar/erosion configuration
  const validProcPresets = [
    'nottinghamHighlands',
    'alpineCrags',
    'terracedCanyon',
    'riverGorge',
    'volcanicCaldera',
  ] as const;
  const rawProcPreset =
    typeof raw.proceduralPreset === 'string'
      ? oneOf<ProceduralTerrainPresetId>(
          raw.proceduralPreset === 'terracedMesas' ? 'terracedCanyon' : raw.proceduralPreset,
          validProcPresets,
          'nottinghamHighlands'
        )
      : null;
  const rawProcObj =
    raw.proceduralConfig && typeof raw.proceduralConfig === 'object'
      ? (raw.proceduralConfig as Record<string, unknown>)
      : null;

  if (rawProcPreset || rawProcObj) {
    const baseProc: ProceduralTerrainConfig = rawProcPreset
      ? createDefaultProceduralConfig(rawProcPreset)
      : nextTerrain.proceduralConfig
        ? normalizeProceduralConfig(nextTerrain.proceduralConfig)
        : createDefaultProceduralConfig('nottinghamHighlands');

    const mergedProc = normalizeProceduralConfig({
      ...baseProc,
      ...(rawProcObj
        ? {
            seed: num(rawProcObj.seed, baseProc.seed, 1, 999999),
            cliffSlopeThreshold: num(
              rawProcObj.cliffSlopeThreshold,
              baseProc.cliffSlopeThreshold,
              0.2,
              0.85
            ),
            autoSlopeBlend: num(rawProcObj.autoSlopeBlend, baseProc.autoSlopeBlend, 0, 1),
            triplanarStrength: num(rawProcObj.triplanarStrength, baseProc.triplanarStrength, 0, 2),
            microNormalStrength: num(
              rawProcObj.microNormalStrength,
              baseProc.microNormalStrength,
              0,
              1.6
            ),
            curvatureMoss: num(rawProcObj.curvatureMoss, baseProc.curvatureMoss, 0, 1.5),
            erosionStrength: num(rawProcObj.erosionStrength, baseProc.erosionStrength, 0, 1),
            islandFalloff: num(rawProcObj.islandFalloff, baseProc.islandFalloff, 0, 1),
          }
        : {}),
    });

    const shouldGenerateLandform =
      Boolean(rawProcPreset) || Boolean(rawProcObj?.regenerate) || !modifyExisting;
    if (shouldGenerateLandform) {
      nextTerrain = generateProceduralTerrainFromConfig(nextTerrain, mergedProc, lvl);
      if (!allowSnow) {
        nextTerrain = {
          ...nextTerrain,
          layers: nextTerrain.layers.map((layerVal) => (layerVal === 3 ? 2 : layerVal)),
        };
      }
    } else {
      nextTerrain = { ...nextTerrain, proceduralConfig: mergedProc };
    }
  }

  const spiralRoads: RoadSpline[] = [];
  const rawMountains = Array.isArray(raw.mountains) ? raw.mountains : [];
  rawMountains.slice(0, 5).forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object') return;
    const m = entry as Record<string, unknown>;
    const mx = num(m.x, 0, -110, 110);
    const mz = num(m.z, 0, -110, 110);
    const rx = num(m.radiusX, 34, 10, 75);
    const rz = num(m.radiusZ, 34, 10, 75);
    const mh = num(m.height, 12, 3, 24);
    const falloff = oneOf(
      m.falloff,
      ['smooth', 'dome', 'peak', 'plateau'] as const,
      'smooth'
    );
    nextTerrain = stampMountainPeakOntoTerrain(nextTerrain, {
      x: mx,
      z: mz,
      rx,
      rz,
      height: mh,
      falloff,
      allowSnow,
    });

    const sp =
      m.spiralPath && typeof m.spiralPath === 'object'
        ? (m.spiralPath as Record<string, unknown>)
        : null;
    if (sp?.enabled) {
      const turns = num(sp.turns, 1.8, 0.8, 3.2);
      const pts = buildSpiralPathPoints(mx, mz, rx, rz, turns);
      spiralRoads.push({
        id: uid(),
        name: str(sp.name, `Mountain Spiral ${idx + 1}`),
        points: pts,
        width: num(sp.width, 3.0, 1.4, 6.0),
        recessDepth: 0.25,
        bankSlopeAngle: 0.55,
        edgeTransition: 0.5,
        borderScatter: 'wildflowers',
        borderDensity: 0.55,
        borderRandomness: 0.5,
      });
    }
  });

  // Water bodies
  const rawWaters = Array.isArray(raw.waterBodies) ? raw.waterBodies : [];
  const newWaters: WaterBodyConfig[] = modifyExisting ? [...(nextTerrain.waterBodies ?? [])] : [];
  rawWaters.slice(0, 3).forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object') return;
    const w = entry as Record<string, unknown>;
    const centerArr = Array.isArray(w.center) ? w.center : [0, 0];
    const ptsRaw = Array.isArray(w.points) ? w.points : undefined;
    const points: [number, number][] | undefined = ptsRaw
      ? ptsRaw
          .filter((pt) => Array.isArray(pt) && pt.length >= 2)
          .map((pt) => [
            num((pt as unknown[])[0], 0, -125, 125),
            num((pt as unknown[])[1], 0, -125, 125),
          ])
      : undefined;
    const wb: WaterBodyConfig = {
      id: uid(),
      name: str(w.name, `AI Water ${idx + 1}`),
      kind: oneOf(w.kind, ['lake', 'river', 'pond', 'stream'] as const, 'lake'),
      center: [
        num(centerArr[0], -20, -110, 110),
        num(centerArr[1], 20, -110, 110),
      ],
      points: points && points.length >= 2 ? points : undefined,
      radiusX: num(w.radiusX, 16, 5, 45),
      radiusZ: num(w.radiusZ, 14, 5, 45),
      width: num(w.width, 8, 3, 18),
      waterLevelOffset: 0,
      waterColor: hexColor(w.waterColor, '#2E86AB'),
      deepMurkColor: '#0C2D48',
      opacity: 0.85,
      depth: 2.2,
      foamAmount: 0.6,
      waveSpeed: 0.75,
      windRipple: 0.5,
      flowSpeed: 0.5,
      flowAngleDeg: 0,
      bankSlope: 0.6,
      bankSmoothness: 0.75,
      shoreNoise: 0.35,
    };
    newWaters.push(wb);
    nextTerrain = carveWaterBodyIntoTerrain(nextTerrain, wb);
  });
  if (rawWaters.length > 0 || !modifyExisting) {
    nextTerrain = { ...nextTerrain, waterBodies: newWaters };
  }

  // Caves
  const rawCaves = Array.isArray(raw.caves) ? raw.caves : [];
  if (rawCaves.length > 0) {
    const caves: CaveGrotto[] = modifyExisting ? [...(nextTerrain.caves ?? [])] : [];
    rawCaves.slice(0, 3).forEach((entry, idx) => {
      if (!entry || typeof entry !== 'object') return;
      const c = entry as Record<string, unknown>;
      caves.push(
        normalizeCaveGrotto(
          {
            id: uid(),
            name: str(c.name, `Crystal Cavern ${idx + 1}`),
            x: num(c.x, -45, -105, 105),
            z: num(c.z, 45, -105, 105),
            rotation: (num(c.rotationDeg, -20, -180, 180) * Math.PI) / 180,
            scale: num(c.scale, 1.15, 0.75, 1.8),
            crystalDensity: num(c.crystalDensity, 1.1, 0, 1.5),
            crystalColor: hexColor(c.crystalColor, '#38BDF8'),
            hasSpring: Boolean(c.hasSpring),
          },
          caves.length
        )
      );
    });
    nextTerrain = applyMountainCaveToTerrain({ ...nextTerrain, caves });
  } else if (!modifyExisting) {
    nextTerrain = { ...nextTerrain, caves: [] };
  }

  // Custom roads + spiral roads
  const rawRoads = Array.isArray(raw.roads) ? raw.roads : [];
  const allNewRoads: RoadSpline[] = [...spiralRoads];
  rawRoads.slice(0, 4).forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object') return;
    const r = entry as Record<string, unknown>;
    const ptsRaw = Array.isArray(r.points) ? r.points : [];
    const points: [number, number][] = ptsRaw
      .filter((pt) => Array.isArray(pt) && pt.length >= 2)
      .map((pt) => [
        num((pt as unknown[])[0], 0, -125, 125),
        num((pt as unknown[])[1], 0, -125, 125),
      ]);
    if (points.length < 2) return;
    allNewRoads.push({
      id: uid(),
      name: str(r.name, `Trail ${idx + 1}`),
      points,
      width: num(r.width, 2.6, 1.2, 6.5),
      recessDepth: 0.28,
      bankSlopeAngle: 0.5,
      edgeTransition: 0.45,
      borderScatter: oneOf(
        r.borderScatter,
        ['none', 'wildflowers', 'grass', 'boulders', 'mixed'] as const,
        'wildflowers'
      ),
      borderDensity: 0.6,
      borderRandomness: 0.5,
    });
  });

  if (allNewRoads.length > 0) {
    const mergedRoads = modifyExisting
      ? [...(nextTerrain.roads ?? []), ...allNewRoads]
      : allNewRoads;
    for (const road of allNewRoads) {
      nextTerrain = applyRoadSplineToTerrain(nextTerrain, road, true);
    }
    nextTerrain = { ...nextTerrain, roads: mergedRoads };
  } else if (!modifyExisting) {
    nextTerrain = { ...nextTerrain, roads: [] };
  }

  // Optional Hero Spawn & Landmarks
  const heroSpawnArr = Array.isArray(raw.heroSpawn) ? raw.heroSpawn : null;
  let safeHeroX = heroSpawnArr ? num(heroSpawnArr[0], 0, -120, 120) : undefined;
  let safeHeroZ = heroSpawnArr ? num(heroSpawnArr[1], 0, -120, 120) : undefined;
  if (safeHeroX !== undefined && safeHeroZ !== undefined) {
    const dry = findSafeDryPlacement(nextTerrain, safeHeroX, safeHeroZ, 3.5);
    safeHeroX = dry.x;
    safeHeroZ = dry.z;
  }
  const heroBoard =
    safeHeroX !== undefined && safeHeroZ !== undefined
      ? levelWorldToBoard({ ...lvl, terrain: nextTerrain }, safeHeroX, safeHeroZ)
      : undefined;

  const placedBuildingCenters: { x: number; z: number }[] = [];
  const extraEntities: LevelEntity[] = [];
  const rawLandmarks = Array.isArray(raw.landmarks) ? raw.landmarks : [];
  const allActiveRoads = nextTerrain.roads ?? [];
  const allActiveWater = nextTerrain.waterBodies ?? [];

  rawLandmarks.slice(0, 32).forEach((entry) => {
    if (!entry || typeof entry !== 'object') return;
    const l = entry as Record<string, unknown>;
    const lKind = str(l.kind, 'oakTree').trim();
    const rawX = num(l.x, 0, -115, 115);
    const rawZ = num(l.z, 0, -115, 115);
    const lName = str(l.name, lKind);
    let finalScale = num(l.scale, 1.1, 0.5, 3.2);
    const rotDeg = num(l.rotationDeg, 0, -180, 180);
    let finalRotRad = (rotDeg * Math.PI) / 180;
    const notesStr = str(l.dialogueOrNote, '');
    const tintStr = typeof l.tint === 'string' && l.tint ? l.tint : undefined;

    let finalWorldX = rawX;
    let finalWorldZ = rawZ;

    // 1. Bridges (Stone Arch River Bridge & Peak Rope Bridge)
    if (lKind === 'stoneArchBridge' || lKind === 'ropeBridge') {
      const riverWb = allActiveWater.find(
        (w) => w.kind === 'river' || w.kind === 'stream'
      );
      if (riverWb) {
        const pts: [number, number][] =
          riverWb.points && riverWb.points.length >= 2
            ? riverWb.points
            : [
                [riverWb.center[0] - riverWb.radiusX * 0.5, riverWb.center[1]],
                [riverWb.center[0] + riverWb.radiusX * 0.5, riverWb.center[1]],
              ];
        let bestDist = Infinity;
        let bestPt: [number, number] = pts[0];
        let bestTangent: [number, number] = [1, 0];
        for (let i = 0; i < pts.length - 1; i++) {
          const [x1, z1] = pts[i];
          const [x2, z2] = pts[i + 1];
          const dx = x2 - x1;
          const dz = z2 - z1;
          const len = Math.hypot(dx, dz);
          if (len < 0.001) continue;
          const t = Math.max(0, Math.min(1, ((rawX - x1) * dx + (rawZ - z1) * dz) / (len * len)));
          const px = x1 + t * dx;
          const pz = z1 + t * dz;
          const dist = Math.hypot(rawX - px, rawZ - pz);
          if (dist < bestDist) {
            bestDist = dist;
            bestPt = [px, pz];
            bestTangent = [dx / len, dz / len];
          }
        }
        finalWorldX = bestPt[0];
        finalWorldZ = bestPt[1];

        // Check if there is an active road crossing near this river spot
        let nearbyRoadTangent: [number, number] | null = null;
        for (const road of allActiveRoads) {
          const info = getClosestRoadPointAndNormal(road, finalWorldX, finalWorldZ);
          if (info && info.dist <= 16.0) {
            nearbyRoadTangent = info.tangent;
            break;
          }
        }

        if (nearbyRoadTangent) {
          finalRotRad = Math.atan2(nearbyRoadTangent[0], nearbyRoadTangent[1]);
        } else {
          // River normal across the banks: (-bestTangent[1], bestTangent[0])
          const crossX = -bestTangent[1];
          const crossZ = bestTangent[0];
          finalRotRad = Math.atan2(crossX, crossZ);
        }

        const riverWidth = riverWb.width ?? 8;
        const requiredSpan = riverWidth + 5.0;
        const baseSpan = lKind === 'stoneArchBridge' ? 15.0 : 13.6;
        finalScale = Math.max(finalScale, requiredSpan / baseSpan);
      } else {
        // No river: align along nearest road if present
        for (const road of allActiveRoads) {
          const info = getClosestRoadPointAndNormal(road, rawX, rawZ);
          if (info && info.dist <= 12.0) {
            finalWorldX = info.pt[0];
            finalWorldZ = info.pt[1];
            finalRotRad = Math.atan2(info.tangent[0], info.tangent[1]);
            break;
          }
        }
      }

      const pt = levelWorldToBoard(
        { ...lvl, terrain: nextTerrain },
        finalWorldX,
        finalWorldZ
      );
      const ent = createEntity('prop', lName, pt.x, pt.y, {
        notes: `RPG Prop: ${lKind}${notesStr ? ` | ${notesStr}` : ''}`,
        scale: finalScale,
        rotation: finalRotRad,
        styleTint: tintStr,
      });
      extraEntities.push(ent);
      return;
    }

    // 2. Watermill: beside riverbank with wheel in current, mill house on dry ground
    if (lKind === 'watermill') {
      const riverWb = allActiveWater.find(
        (w) => w.kind === 'river' || w.kind === 'stream'
      );
      if (riverWb) {
        const pts: [number, number][] =
          riverWb.points && riverWb.points.length >= 2
            ? riverWb.points
            : [
                [riverWb.center[0] - riverWb.radiusX * 0.5, riverWb.center[1]],
                [riverWb.center[0] + riverWb.radiusX * 0.5, riverWb.center[1]],
              ];
        let bestDist = Infinity;
        let bestPt: [number, number] = pts[0];
        let bestTangent: [number, number] = [1, 0];
        for (let i = 0; i < pts.length - 1; i++) {
          const [x1, z1] = pts[i];
          const [x2, z2] = pts[i + 1];
          const dx = x2 - x1;
          const dz = z2 - z1;
          const len = Math.hypot(dx, dz);
          if (len < 0.001) continue;
          const t = Math.max(0, Math.min(1, ((rawX - x1) * dx + (rawZ - z1) * dz) / (len * len)));
          const px = x1 + t * dx;
          const pz = z1 + t * dz;
          const dist = Math.hypot(rawX - px, rawZ - pz);
          if (dist < bestDist) {
            bestDist = dist;
            bestPt = [px, pz];
            bestTangent = [dx / len, dz / len];
          }
        }
        const rNormal: [number, number] = [-bestTangent[1], bestTangent[0]];
        const side = ((rawX - bestPt[0]) * rNormal[0] + (rawZ - bestPt[1]) * rNormal[1]) >= 0 ? 1 : -1;
        const riverHalfWidth = Math.max(2.0, riverWb.width * 0.5);
        const millDist = riverHalfWidth + 3.2;
        const millX = bestPt[0] + rNormal[0] * (side * millDist);
        const millZ = bestPt[1] + rNormal[1] * (side * millDist);
        const safe = findSafeDryPlacement(nextTerrain, millX, millZ, 2.8);
        finalWorldX = safe.x;
        finalWorldZ = safe.z;
        finalRotRad = Math.atan2(bestTangent[0], bestTangent[1]);
      } else {
        const safe = findSafeDryPlacement(nextTerrain, rawX, rawZ, 4.5);
        finalWorldX = safe.x;
        finalWorldZ = safe.z;
      }
      placedBuildingCenters.push({ x: finalWorldX, z: finalWorldZ });

      const pt = levelWorldToBoard(
        { ...lvl, terrain: nextTerrain },
        finalWorldX,
        finalWorldZ
      );
      const ent = createEntity('prop', lName, pt.x, pt.y, {
        notes: `RPG Prop: ${lKind}${notesStr ? ` | ${notesStr}` : ''}`,
        scale: Math.max(1.0, Math.min(1.3, finalScale)),
        rotation: finalRotRad,
        styleTint: tintStr,
      });
      extraEntities.push(ent);
      return;
    }

    // 3. Full-Sized Walk-In Enterable Storybook Architecture (Tavern, Blacksmith, Bakery, Butcher, Apothecary, Greengrocer, Cottage, Watchtower, Windmill, Shrines)
    if (
      lKind === 'tavern' ||
      lKind === 'blacksmith' ||
      lKind === 'bakery' ||
      lKind === 'butcher' ||
      lKind === 'apothecary' ||
      lKind === 'greengrocer' ||
      lKind === 'cottage' ||
      lKind === 'watchtower' ||
      lKind === 'windmill' ||
      lKind === 'shrine' ||
      lKind === 'temple' ||
      lKind === 'scifiBuilding' ||
      lKind === 'modernBuilding'
    ) {
      const isTowerOrMill = lKind === 'watchtower' || lKind === 'windmill';
      const footRadius = isTowerOrMill ? 4.4 : 7.4;
      const waterMargin = isTowerOrMill ? 6.0 : 7.8;
      const minSpacing = isTowerOrMill ? 12.0 : 15.5;

      let nearestRoadInfo: {
        road: RoadSpline;
        pt: [number, number];
        tangent: [number, number];
        normal: [number, number];
        dist: number;
      } | null = null;

      for (const road of allActiveRoads) {
        const info = getClosestRoadPointAndNormal(road, rawX, rawZ);
        if (info && info.dist <= 32.0) {
          if (!nearestRoadInfo || info.dist < nearestRoadInfo.dist) {
            nearestRoadInfo = { road, ...info };
          }
        }
      }

      if (nearestRoadInfo) {
        // Village settlement context: ensure road uniformity & proper setback on both sides of the street
        const { pt, tangent, normal } = nearestRoadInfo;
        const toRawX = rawX - pt[0];
        const toRawZ = rawZ - pt[1];
        let preferredSide = (toRawX * normal[0] + toRawZ * normal[1]) >= 0 ? 1 : -1;
        const setback = Math.max(9.5, Math.min(13.0, (nearestRoadInfo.road.width ?? 3.0) * 0.5 + 8.8));

        let candX = pt[0] + normal[0] * (preferredSide * setback);
        let candZ = pt[1] + normal[1] * (preferredSide * setback);

        // If preferred side touches water or a steep riverbank, flip to opposite side of the road!
        if (isPointInWaterBody(nextTerrain, candX, candZ, waterMargin, footRadius)) {
          const oppX = pt[0] - normal[0] * (preferredSide * setback);
          const oppZ = pt[1] - normal[1] * (preferredSide * setback);
          if (!isPointInWaterBody(nextTerrain, oppX, oppZ, waterMargin, footRadius)) {
            candX = oppX;
            candZ = oppZ;
            preferredSide = -preferredSide;
          }
        }

        // Ensure uniform spacing along road (at least 15.5m apart from previously placed buildings)
        let attempts = 0;
        while (attempts < 6) {
          const tooClose = placedBuildingCenters.some(
            (b) => Math.hypot(candX - b.x, candZ - b.z) < minSpacing
          );
          if (!tooClose) break;
          const slideOffset = (attempts % 2 === 0 ? 1 : -1) * (16.0 * Math.ceil((attempts + 1) / 2));
          const nextRoadPtX = pt[0] + tangent[0] * slideOffset;
          const nextRoadPtZ = pt[1] + tangent[1] * slideOffset;
          candX = nextRoadPtX + normal[0] * (preferredSide * setback);
          candZ = nextRoadPtZ + normal[1] * (preferredSide * setback);
          attempts++;
        }

        const safe = findSafeDryPlacement(
          nextTerrain,
          candX,
          candZ,
          waterMargin,
          footRadius,
          placedBuildingCenters,
          minSpacing
        );
        if (!safe.foundDry) return;
        finalWorldX = safe.x;
        finalWorldZ = safe.z;

        // Front door faces directly toward the road centerline
        const toRoadX = pt[0] - finalWorldX;
        const toRoadZ = pt[1] - finalWorldZ;
        if (Math.hypot(toRoadX, toRoadZ) > 0.1) {
          finalRotRad = Math.atan2(toRoadX, toRoadZ);
        }
      } else {
        // Rural / Wilderness context: naturally interspersed across clearings, strictly on dry land
        const safe = findSafeDryPlacement(
          nextTerrain,
          rawX,
          rawZ,
          waterMargin,
          footRadius,
          placedBuildingCenters,
          minSpacing
        );
        if (!safe.foundDry) return;
        finalWorldX = safe.x;
        finalWorldZ = safe.z;
      }

      nextTerrain = flattenAiBuildingPad(nextTerrain, finalWorldX, finalWorldZ, isTowerOrMill ? 3.8 : 6.8);
      placedBuildingCenters.push({ x: finalWorldX, z: finalWorldZ });

      const pt = levelWorldToBoard(
        { ...lvl, terrain: nextTerrain },
        finalWorldX,
        finalWorldZ
      );
      const ent = createEntity('prop', lName, pt.x, pt.y, {
        notes: isTowerOrMill
          ? `RPG Prop: ${lKind}${notesStr ? ` | ${notesStr}` : ''}`
          : `RPG Walk-In Building: ${lKind}${notesStr ? ` | ${notesStr}` : ''}`,
        scale: isTowerOrMill
          ? Math.max(0.9, Math.min(1.25, finalScale))
          : Math.max(1.0, Math.min(1.28, finalScale)),
        rotation: finalRotRad,
        styleTint: tintStr,
      });
      extraEntities.push(ent);
      return;
    }

    // 4. Living Village Elements & Props (Market stalls, fences, chickens, villagers, dogs)
    if (
      lKind === 'marketStall' ||
      lKind === 'crossroadsSignpost' ||
      lKind === 'fence' ||
      lKind === 'well' ||
      lKind === 'tetheredHorses' ||
      lKind === 'freePastureHorse' ||
      lKind === 'chicken' ||
      lKind === 'pastureCow' ||
      lKind === 'pasturePig' ||
      lKind === 'villageDog' ||
      lKind === 'hangingLampPost' ||
      lKind === 'rakingVillager' ||
      lKind === 'roadVillager' ||
      lKind === 'weatheredStonePath' ||
      lKind === 'runePuzzle' ||
      lKind === 'stonePillar'
    ) {
      if (
        (lKind === 'marketStall' || lKind === 'hangingLampPost' || lKind === 'crossroadsSignpost') &&
        allActiveRoads.length > 0
      ) {
        for (const road of allActiveRoads) {
          const info = getClosestRoadPointAndNormal(road, rawX, rawZ);
          if (info && info.dist <= 16.0) {
            const side = ((rawX - info.pt[0]) * info.normal[0] + (rawZ - info.pt[1]) * info.normal[1]) >= 0 ? 1 : -1;
            const roadsideDist = (road.width ?? 3.0) * 0.5 + 1.2;
            const vergeX = info.pt[0] + info.normal[0] * (side * roadsideDist);
            const vergeZ = info.pt[1] + info.normal[1] * (side * roadsideDist);
            finalWorldX = vergeX;
            finalWorldZ = vergeZ;
            const toRoadX = info.pt[0] - finalWorldX;
            const toRoadZ = info.pt[1] - finalWorldZ;
            if (Math.hypot(toRoadX, toRoadZ) > 0.1) {
              finalRotRad = Math.atan2(toRoadX, toRoadZ);
            }
            break;
          }
        }
      }

      const safe = findSafeDryPlacement(nextTerrain, finalWorldX, finalWorldZ, 3.5);
      finalWorldX = safe.x;
      finalWorldZ = safe.z;

      const pt = levelWorldToBoard(
        { ...lvl, terrain: nextTerrain },
        finalWorldX,
        finalWorldZ
      );
      const ent = createEntity('prop', lName, pt.x, pt.y, {
        notes: `RPG Prop: ${lKind}${notesStr ? ` | ${notesStr}` : ''}`,
        scale: finalScale,
        rotation: finalRotRad,
        styleTint: tintStr,
      });
      extraEntities.push(ent);
      return;
    }

    // 5. Interactive Gameplay & Jolt Physics Props
    if (lKind === 'savePlinth' || lKind === 'campfire') {
      const safe = findSafeDryPlacement(nextTerrain, rawX, rawZ, 3.5);
      finalWorldX = safe.x;
      finalWorldZ = safe.z;
      const pt = levelWorldToBoard({ ...lvl, terrain: nextTerrain }, finalWorldX, finalWorldZ);
      const ent = createEntity('prop', lName, pt.x, pt.y, {
        propPreset: lKind === 'savePlinth' ? 'savePlinth' : 'campfire',
        scale: finalScale,
        notes: notesStr,
        rotation: finalRotRad,
      });
      extraEntities.push(ent);
      return;
    }

    if (lKind === 'treasure' || lKind === 'portal') {
      const safe = findSafeDryPlacement(nextTerrain, rawX, rawZ, 3.5);
      finalWorldX = safe.x;
      finalWorldZ = safe.z;
      const pt = levelWorldToBoard({ ...lvl, terrain: nextTerrain }, finalWorldX, finalWorldZ);
      const ent = createEntity(
        lKind === 'treasure' ? 'treasure' : 'portal',
        lName,
        pt.x,
        pt.y,
        {
          scale: finalScale,
          notes: notesStr,
          rotation: finalRotRad,
        }
      );
      extraEntities.push(ent);
      return;
    }

    if (lKind === 'physicsBoulder' || lKind === 'boulder') {
      const safe = findSafeDryPlacement(nextTerrain, rawX, rawZ, 3.0);
      finalWorldX = safe.x;
      finalWorldZ = safe.z;
      const pt = levelWorldToBoard({ ...lvl, terrain: nextTerrain }, finalWorldX, finalWorldZ);
      const ent = createEntity('prop', lName, pt.x, pt.y, {
        notes: 'Physics Boulder (Jolt RigidBody)',
        scale: finalScale,
        rotation: finalRotRad,
      });
      extraEntities.push(ent);
      return;
    }

    if (lKind === 'bounceSpring' || lKind === 'launchPad') {
      const safe = findSafeDryPlacement(nextTerrain, rawX, rawZ, 3.0);
      finalWorldX = safe.x;
      finalWorldZ = safe.z;
      const pt = levelWorldToBoard({ ...lvl, terrain: nextTerrain }, finalWorldX, finalWorldZ);
      const ent = createEntity('prop', lName, pt.x, pt.y, {
        propPreset: 'boostPad',
        notes: 'Launch Spring (Jolt Impulse)',
        scale: finalScale,
        rotation: finalRotRad,
      });
      extraEntities.push(ent);
      return;
    }

    // 6. Specialized Botanical / RPG Flora Props
    if (
      lKind === 'hollowMagicTree' ||
      lKind === 'tropicalTree' ||
      lKind === 'exoticPlant' ||
      lKind === 'fern'
    ) {
      const safe = findSafeDryPlacement(nextTerrain, rawX, rawZ, 2.5);
      finalWorldX = safe.x;
      finalWorldZ = safe.z;
      const pt = levelWorldToBoard({ ...lvl, terrain: nextTerrain }, finalWorldX, finalWorldZ);
      const ent = createEntity('prop', lName, pt.x, pt.y, {
        notes: `RPG Prop: ${lKind}${notesStr ? ` | ${notesStr}` : ''}`,
        scale: finalScale,
        rotation: finalRotRad,
      });
      extraEntities.push(ent);
      return;
    }

    // 7. BotW-Style Canopy Tree Species
    if (lKind !== 'willowTree' && lKind !== 'weepingWillow') {
      const safe = findSafeDryPlacement(nextTerrain, rawX, rawZ, 2.5);
      finalWorldX = safe.x;
      finalWorldZ = safe.z;
    }
    const pt = levelWorldToBoard({ ...lvl, terrain: nextTerrain }, finalWorldX, finalWorldZ);

    if (lKind === 'birchTree' || lKind === 'birch') {
      const ent = createEntity('scenery', lName, pt.x, pt.y, {
        scale: finalScale,
        rotation: finalRotRad,
        canopyTree: {
          ...createDefaultSpeciesConfig('birch'),
          enabled: true,
          targetTrees: 'placedOnly',
          barkStyle: 'birch',
          canopyLeafColor: '#7ED321',
        },
      });
      extraEntities.push(ent);
      return;
    }

    if (lKind === 'willowTree' || lKind === 'weepingWillow') {
      const ent = createEntity('scenery', lName, pt.x, pt.y, {
        scale: finalScale,
        rotation: finalRotRad,
        canopyTree: {
          ...createDefaultSpeciesConfig('oak'),
          enabled: true,
          targetTrees: 'placedOnly',
          silhouette: 'umbrella',
          canopyLeafColor: '#85C744',
          trunkLean: 0.35,
        },
      });
      extraEntities.push(ent);
      return;
    }

    if (lKind === 'cherryBlossom' || lKind === 'blossomTree') {
      const ent = createEntity('scenery', lName, pt.x, pt.y, {
        scale: finalScale,
        rotation: finalRotRad,
        canopyTree: {
          ...createDefaultSpeciesConfig('fantasy'),
          enabled: true,
          targetTrees: 'placedOnly',
          canopyLeafSeason: 'blossom',
          canopyLeafColor: '#F472B6',
          foliageBaseColor: '#EC4899',
        },
      });
      extraEntities.push(ent);
      return;
    }

    if (lKind === 'pineTree' || lKind === 'conifer') {
      const ent = createEntity('scenery', lName, pt.x, pt.y, {
        scale: finalScale,
        rotation: finalRotRad,
        canopyTree: {
          ...createDefaultSpeciesConfig('conifer'),
          enabled: true,
          targetTrees: 'placedOnly',
        },
      });
      extraEntities.push(ent);
      return;
    }

    // Default Oak Scenery
    const ent = createEntity('scenery', lName, pt.x, pt.y, {
      scale: finalScale,
      rotation: finalRotRad,
      canopyTree: {
        ...createDefaultSpeciesConfig('oak'),
        enabled: true,
        targetTrees: 'placedOnly',
      },
    });
    extraEntities.push(ent);
  });

  const nextVistaPreset = modifyExisting
    ? lvl.vistaPreset
    : biome === 'snow'
      ? 'alpineValley'
      : biome === 'island'
        ? 'coastalArchipelago'
        : 'mistyHills';

  const rawAtmo =
    raw.atmosphere && typeof raw.atmosphere === 'object'
      ? (raw.atmosphere as Record<string, unknown>)
      : null;
  const requestedFog =
    typeof raw.fogDensity === 'number'
      ? raw.fogDensity
      : typeof rawAtmo?.fogDensity === 'number'
      ? rawAtmo.fogDensity
      : null;
  const rawTimeOfDayVal =
    raw.timeOfDay !== undefined
      ? raw.timeOfDay
      : rawAtmo?.timeOfDay;
  const requestedTimeOfDay: number | undefined = (() => {
    if (typeof rawTimeOfDayVal === 'number' && Number.isFinite(rawTimeOfDayVal)) {
      return Math.max(0, Math.min(24, rawTimeOfDayVal));
    }
    if (typeof rawTimeOfDayVal === 'string') {
      const lower = rawTimeOfDayVal.toLowerCase().trim();
      if (lower.includes('sunrise') || lower.includes('dawn')) return 6.5;
      if (lower.includes('noon') || lower.includes('midday')) return 12.0;
      if (lower.includes('sunset') || lower.includes('golden')) return 18.0;
      if (lower.includes('dusk') || lower.includes('twilight')) return 19.5;
      if (lower.includes('night') || lower.includes('midnight')) return 23.0;
      const parsedNum = parseFloat(lower);
      if (!Number.isNaN(parsedNum)) return Math.max(0, Math.min(24, parsedNum));
    }
    return undefined;
  })();

  store.updateProject(
    modifyExisting ? 'AI modify world terraform' : 'AI world terraform',
    (prev) => {
      const baseWm = prev.worldMap ?? ensureWorldMapForProject(prev);
      const nextWm = syncTerrainOntoProjectWorldMap(
        baseWm,
        lvl.id,
        lvl.name,
        nextTerrain,
        !modifyExisting && prev.levels.length <= 1
      );
      return {
        ...prev,
        worldMap: nextWm,
        levels: prev.levels.map((current) =>
          current.id !== lvl.id
            ? current
            : {
                ...current,
                biome,
                sky,
                weather,
                fog:
                  requestedFog !== null
                    ? num(requestedFog, current.fog ?? 0.16, 0.005, 0.6)
                    : modifyExisting
                    ? current.fog
                    : sky === 'mist'
                      ? 0.42
                      : sky === 'cave' || biome === 'cave'
                        ? 0.3
                        : 0.16,
                vistaPreset: nextVistaPreset,
                vistaItems: modifyExisting ? current.vistaItems : [],
                sceneryTextures: modifyExisting ? current.sceneryTextures : undefined,
                timeOfDay: requestedTimeOfDay !== undefined ? requestedTimeOfDay : (modifyExisting ? current.timeOfDay : undefined),
                terrain: {
                  ...nextTerrain,
                  revision: nextTerrain.revision + 1,
                },
                startPoint: heroBoard ?? current.startPoint,
                entities: modifyExisting
                  ? [...current.entities, ...extraEntities]
                  : extraEntities,
              }
        ),
      };
    },
    true
  );

  // Immediately exit World Map view into the sculpted Land viewport so changes render live without pressing Play
  store.setSelectedLevelID(lvl.id);
  store.setWorldEditorScope(lvl.id);

  return str(
    raw.summary,
    `${modifyExisting ? 'Updated' : 'Terraformed'} ${biome} terrain (${rawMountains.length} peaks, ${allNewRoads.length} paths, ${rawCaves.length} caves).`
  );
}

// ---------------------------------------------------------------------------
// 8. LOGIC MULTI-LEVEL SYSTEM PLANNER
// ---------------------------------------------------------------------------

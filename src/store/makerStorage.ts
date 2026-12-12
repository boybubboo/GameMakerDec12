import {
  createEntity,
  createStarterOpenWorldPickups,
  makeWidget,
  starterProjects,
} from '../data/registries';
import type {
  GameLevel,
  GameProject,
  StudioTheme,
  TerrainQualityTier,
  ViewportResolutionScale,
  ViewportShadowQuality,
  VisualStyleId,
} from '../types/maker';
import {
  WORLD_MAP_GRID_SIZE,
  WORLD_MAP_RADIUS,
  ensureWorldMapForProject,
  hydrateWorldMapFromStorage,
} from '../utils/world/worldMap';
import {
  IslandTerrain,
  applyLushGroundFloraToTerrain,
  applyMountainCaveToTerrain,
  applyRiverhavenVillageToTerrain,
  createFloatingIslandTerrain,
  ensureUpgradedTerrain,
  getEnvironmentType,
  levelWorldToBoard,
  smoothOrganicMossLayers,
} from '../utils/terrain';
import {
  buildFloatingIslandVillagePieces,
  createFloatingIslandVillageEntities,
  RIVERHAVEN_ENTITY_MARKER,
} from '../data/floatingIslandVillageBlueprint';
import { decategorizeMixamoPreset } from '../three/animation/mixamoMotionImporter';
import {
  buildCanopyConfigFromUserDefaults,
  loadDefaultTreeStyles,
} from '../utils/vaults/defaultTreeStyles';
import {
  loadMotionVaultSync,
  mergeMotionVaultIntoProject,
} from '../utils/vaults/motionVault';

export const STORAGE_KEY = 'maker.projects.v1';
export const MAX_UNDO_HISTORY = 12;
export const LOCAL_STORAGE_FALLBACK_MAX_BYTES = 1536 * 1024;
export const THEME_KEY = 'maker.theme.v1';
export const VIEWPORT_QUALITY_KEY = 'maker.viewportQuality.v1';

const WARM_SKY_MIGRATION_KEY = 'maker.warmForestSky.v1';
const ORGANIC_MOSS_MIGRATION_KEY = 'maker.organicMoss.v1';
const MOUNTAIN_CAVE_MIGRATION_KEY = 'maker.mountainCave.v1';
const INVENTORY_STARTER_MIGRATION_KEY = 'maker.inventoryStarter.v1';
const LUSH_FLORA_MIGRATION_KEY = 'maker.lushFlora.v1';
const DUNGEON_BUILDER_FRONT_CAM_MIGRATION_KEY = 'maker.dungeonBuilderFrontCam.v1';
const RIVERHAVEN_VILLAGE_MIGRATION_KEY = 'maker.riverhavenVillage.v1';
const FLOATING_ISLAND_HUMANOID_CAST_MIGRATION_KEY = 'maker.floatingIslandHumanoidCast.v1';
const BLANK_OPEN_WORLD_NO_PORTAL_KEY = 'maker.blankOpenWorldNoPortal.v1';
export const BOTW_DEFAULT_CANOPY_MIGRATION_KEY = 'maker.botwDefaultCanopy.v1';
export const DECATEGORIZE_MIXAMO_MIGRATION_KEY = 'maker.decategorizeMixamo.v1';

function isFloatingIslandLevel(lvl: GameLevel): boolean {
  if (lvl.name.toLowerCase().includes('floating island')) return true;
  if (lvl.promotedVillagePieces?.some((p) => p.id.startsWith('rhv_'))) return true;
  return Boolean(
    lvl.entities?.some(
      (e) =>
        e.name === 'Skipper the Islander' ||
        e.name === 'Tavern Hitching Horses' ||
        e.name === 'Garrick the Lumberjack' ||
        e.name === 'Lantern Signpost' ||
        e.name === 'Corvus the Shrine Raider'
    )
  );
}

export function upgradeBotwDefaultCanopyInProject(proj: GameProject): GameProject {
  const prefs = loadDefaultTreeStyles();
  if (!prefs.autoApplyOnNewMaps && Object.keys(prefs.species).length === 0) {
    return proj;
  }
  let changed = false;
  const nextLevels = (proj.levels ?? []).map((lvl) => {
    const env = getEnvironmentType(lvl);
    const isFloatingIsland = isFloatingIslandLevel(lvl);
    if (env !== 'openWorld' && !isFloatingIsland) return lvl;

    const upgraded = buildCanopyConfigFromUserDefaults(lvl.canopyEngine, {
      forceEnable: true,
    });
    if (!upgraded) return lvl;
    changed = true;
    return {
      ...lvl,
      canopyEngine: upgraded,
    };
  });
  return changed ? { ...proj, levels: nextLevels } : proj;
}

export function decategorizeMixamoInProject(proj: GameProject): GameProject {
  let changed = false;
  const nextLib = (proj.customMotionLibrary ?? []).map((p) => {
    const cleaned = decategorizeMixamoPreset(p);
    if (cleaned !== p) changed = true;
    return cleaned;
  });
  const nextMonsters = (proj.customMonsters ?? []).map((m) => {
    if (!m.customAnimations || m.customAnimations.length === 0) return m;
    let mChanged = false;
    const cleanedAnims = m.customAnimations.map((p) => {
      const c = decategorizeMixamoPreset(p);
      if (c !== p) mChanged = true;
      return c;
    });
    if (!mChanged) return m;
    changed = true;
    return { ...m, customAnimations: cleanedAnims };
  });
  const nextLevels = (proj.levels ?? []).map((lvl) => {
    let lvlChanged = false;
    const nextEntities = lvl.entities.map((ent) => {
      if (!ent.motionCustomAnimations || ent.motionCustomAnimations.length === 0) return ent;
      let eChanged = false;
      const cleanedAnims = ent.motionCustomAnimations.map((p) => {
        const c = decategorizeMixamoPreset(p);
        if (c !== p) eChanged = true;
        return c;
      });
      if (!eChanged) return ent;
      lvlChanged = true;
      return { ...ent, motionCustomAnimations: cleanedAnims };
    });
    if (!lvlChanged) return lvl;
    changed = true;
    return { ...lvl, entities: nextEntities };
  });
  if (!changed) return proj;
  return {
    ...proj,
    customMotionLibrary: nextLib,
    customMonsters: proj.customMonsters ? nextMonsters : proj.customMonsters,
    levels: nextLevels,
  };
}

export function migrateProject(proj: GameProject): GameProject {
  const levels = (proj.levels ?? []).map((lvl) => {
    const env = getEnvironmentType(lvl);
    const rawStyle = lvl.visualStyle as string | undefined;
    const visualStyle: VisualStyleId =
      rawStyle === 'celToon' || rawStyle === 'softFantasy' || rawStyle === 'painterlyPBR'
        ? rawStyle
        : 'painterlyPBR';
    const isFloatingIslandLvl =
      (lvl.worldRadius ?? 0) >= 580 &&
      Boolean(lvl.terrain) &&
      isFloatingIslandLevel(lvl);
    const hasOldHanklinLayout = Boolean(
      lvl.promotedVillagePieces?.some(
        (p) =>
          p.id.startsWith('rhv_') &&
          ((p.pieceId === 'villageEntranceArch' && p.worldPos[0] > -52) ||
            (p.pieceId === 'cottageFoundation' && (p.scale ?? 1) < 1.5))
      )
    );
    const needsFloatingIslandTerrainRepair =
      isFloatingIslandLvl &&
      ((!lvl.terrain!.freeformWorld && lvl.terrain!.size <= IslandTerrain.gridSize) ||
        (lvl.terrain!.revision ?? 0) < 8 ||
        hasOldHanklinLayout);
    const defaultCanopy =
      !lvl.canopyEngine && env === 'openWorld'
        ? buildCanopyConfigFromUserDefaults(undefined)
        : lvl.canopyEngine;
    let migratedTerrain = lvl.terrain;
    if (needsFloatingIslandTerrainRepair) {
      const freshIsland = createFloatingIslandTerrain();
      const customScatter = (lvl.terrain?.scatter ?? []).filter((s) => s.kind === 'custom');
      migratedTerrain =
        customScatter.length > 0
          ? { ...freshIsland, scatter: [...freshIsland.scatter, ...customScatter] }
          : freshIsland;
    } else {
      migratedTerrain = ensureUpgradedTerrain(lvl.terrain);
    }
    const renameTownText = (str?: string): string | undefined => {
      if (!str || !str.includes('Riverhaven')) return str;
      return str
        .replace(/Riverhaven Village/g, 'Hanklin Village')
        .replace(/Riverhaven/g, 'Hanklin Village');
    };
    const migratedObjectives = (lvl.objectives ?? []).map((o) =>
      o.text.includes('Riverhaven') ? { ...o, text: renameTownText(o.text) ?? o.text } : o
    );
    const movedVillageEntitySpots: Record<string, { wx: number; wz: number; rot?: number }> = {
      'Village Gate Signpost': { wx: -60.8, wz: 64.8, rot: 20 },
      'Tavern Hitching Horses': { wx: -42.5, wz: 75.0, rot: 178 },
      'Garrick the Lumberjack': { wx: -40.2, wz: 54.4 },
      'Sawmill Chopping Stump': { wx: -42.6, wz: 55.0 },
      'Split-Oak Chopping Stump': { wx: -45.2, wz: 55.2 },
      'Timber Yard Chopping Stump': { wx: -47.4, wz: 53.8 },
      'Alder the Town Crier': { wx: -18.0, wz: 60.4 },
      'Maren the Ferrywoman': { wx: -16.5, wz: 22.2 },
    };
    const migratedEntities = (lvl.entities ?? [])
      .filter((e) => e.name !== 'Skipper the Islander')
      .map((e) => {
      const nextName = renameTownText(e.name) ?? e.name;
      const nextDialogue = renameTownText(e.dialogue);
      const relocated = needsFloatingIslandTerrainRepair ? movedVillageEntitySpots[nextName] : undefined;
      if (nextName === e.name && nextDialogue === e.dialogue && !relocated) return e;
      return {
        ...e,
        name: nextName,
        ...(nextDialogue !== undefined ? { dialogue: nextDialogue } : {}),
        ...(relocated
          ? {
              position: levelWorldToBoard(lvl, relocated.wx, relocated.wz),
              ...(relocated.rot !== undefined ? { rotation: relocated.rot } : {}),
            }
          : {}),
      };
    });
    if (isFloatingIslandLvl && !migratedEntities.some((e) => e.name === 'Pugglewuggle')) {
      const pugPt = levelWorldToBoard(lvl, -104.2, 85.4);
      migratedEntities.push(
        createEntity('prop', 'Pugglewuggle', pugPt.x, pugPt.y, {
          notes: 'RPG Prop: villageDog pomeranian followHeroToVillage',
          scale: 0.84,
          rotation: 145,
          styleTint: '#DC8B38',
          dialogue: 'Arf! *happy fluffy tail wag*',
        })
      );
    }
    const migratedVillagePieces =
      needsFloatingIslandTerrainRepair && migratedTerrain && lvl.promotedVillagePieces?.some((p) => p.id.startsWith('rhv_'))
        ? [
            ...lvl.promotedVillagePieces.filter((p) => !p.id.startsWith('rhv_')),
            ...buildFloatingIslandVillagePieces(migratedTerrain),
          ]
        : lvl.promotedVillagePieces;
    return {
      ...lvl,
      environmentType: env,
      visualStyle,
      cameraMode: lvl.cameraMode ?? (env === 'sideScroller' ? 'sideScroll' : 'front'),
      ...(defaultCanopy ? { canopyEngine: defaultCanopy } : {}),
      terrain: migratedTerrain,
      ...(migratedVillagePieces !== undefined ? { promotedVillagePieces: migratedVillagePieces } : {}),
      objectives: migratedObjectives,
      entities: migratedEntities,
    };
  });

  const baseWidgets = proj.hud?.widgets ?? [];
  const hasEnergyBar = baseWidgets.some((w) => w.kind === 'bar' && w.binding === 'energy');
  const relocatedWidgets = baseWidgets.map((w) => {
    if (w.kind === 'objectiveList' && w.anchor === 'top' && w.offsetX === 0 && w.offsetY === 0) {
      return {
        ...w,
        anchor: 'topLeading' as const,
        offsetX: 0,
        offsetY: 138,
        width: Math.max(w.width, 236),
        height: Math.max(w.height, 76),
      };
    }
    if (!hasEnergyBar && w.kind === 'objectiveList' && w.anchor === 'topLeading' && w.offsetY <= 112) {
      return { ...w, offsetY: 138 };
    }
    return w;
  });

  if (!hasEnergyBar) {
    relocatedWidgets.push(makeWidget('bar', 'topLeading', 'energy', '#FACC15', 'Energy', 0, 102));
  }

  const hasControls = relocatedWidgets.some((w) => w.kind === 'joystick' || w.kind === 'actionButton');
  const hud = hasControls
    ? { ...proj.hud, widgets: relocatedWidgets }
    : {
        ...proj.hud,
        widgets: [
          ...relocatedWidgets,
          makeWidget('joystick', 'bottomLeading', 'move', '#1E2434', 'Move', 8, -8, {
            width: 112,
            height: 112,
            knobColorHex: '#FFFFFF',
            opacity: 0.85,
          }),
          makeWidget('actionButton', 'bottomTrailing', 'action', '#20B46A', 'Jump', -8, -8, {
            width: 68,
            height: 68,
            actionId: 'jump',
            shape: 'circle',
          }),
          makeWidget('actionButton', 'bottomTrailing', 'action', '#F2545B', 'Hit', -86, -4, {
            width: 56,
            height: 56,
            actionId: 'attack',
            shape: 'circle',
          }),
          makeWidget('actionButton', 'bottomTrailing', 'action', '#F59E0B', 'Use', -18, -84, {
            width: 52,
            height: 52,
            actionId: 'interact',
            shape: 'rounded',
          }),
        ],
      };

  const hydratedWorldMap = hydrateWorldMapFromStorage(proj.worldMap);
  const upgradedWorldMap =
    hydratedWorldMap &&
    (hydratedWorldMap.worldRadius !== WORLD_MAP_RADIUS ||
      hydratedWorldMap.gridSize !== WORLD_MAP_GRID_SIZE)
      ? ensureWorldMapForProject({ ...proj, levels, worldMap: hydratedWorldMap })
      : hydratedWorldMap;

  return {
    ...proj,
    levels,
    hud,
    ...(upgradedWorldMap ? { worldMap: upgradedWorldMap } : {}),
  };
}

export function loadInitialProjects(): GameProject[] {
  const applyVault = (list: GameProject[]) => {
    const vault = loadMotionVaultSync();
    return list.map((p) => mergeMotionVaultIntoProject(p, vault));
  };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return applyVault(starterProjects());
    const parsed = JSON.parse(raw) as GameProject[];
    if (!Array.isArray(parsed) || parsed.length === 0) return applyVault(starterProjects());

    const shouldWarmForest = localStorage.getItem(WARM_SKY_MIGRATION_KEY) !== '1';
    const shouldOrganicMoss = localStorage.getItem(ORGANIC_MOSS_MIGRATION_KEY) !== '1';
    const shouldMountainCave = localStorage.getItem(MOUNTAIN_CAVE_MIGRATION_KEY) !== '1';
    const shouldInventoryStarter = localStorage.getItem(INVENTORY_STARTER_MIGRATION_KEY) !== '1';
    const shouldLushFlora = localStorage.getItem(LUSH_FLORA_MIGRATION_KEY) !== '1';
    const shouldDungeonBuilderFrontCam =
      localStorage.getItem(DUNGEON_BUILDER_FRONT_CAM_MIGRATION_KEY) !== '1';
    const shouldDecategorizeMixamo =
      localStorage.getItem(DECATEGORIZE_MIXAMO_MIGRATION_KEY) !== '1';
    const shouldRiverhavenVillage =
      localStorage.getItem(RIVERHAVEN_VILLAGE_MIGRATION_KEY) !== '1';
    const shouldFloatingIslandHumanoidCast =
      localStorage.getItem(FLOATING_ISLAND_HUMANOID_CAST_MIGRATION_KEY) !== '1';
    const shouldBotwDefaultCanopy =
      localStorage.getItem(BOTW_DEFAULT_CANOPY_MIGRATION_KEY) !== '1';
    const shouldClearBlankOpenWorldPortal =
      localStorage.getItem(BLANK_OPEN_WORLD_NO_PORTAL_KEY) !== '1';

    const needsMigration =
      shouldWarmForest ||
      shouldOrganicMoss ||
      shouldMountainCave ||
      shouldInventoryStarter ||
      shouldLushFlora ||
      shouldDungeonBuilderFrontCam ||
      shouldDecategorizeMixamo ||
      shouldRiverhavenVillage ||
      shouldFloatingIslandHumanoidCast ||
      shouldClearBlankOpenWorldPortal;

    const migrated = parsed.map((p) => {
      let base = migrateProject(p);
      if (shouldDecategorizeMixamo) {
        base = decategorizeMixamoInProject(base);
      }
      if (shouldBotwDefaultCanopy) {
        base = upgradeBotwDefaultCanopyInProject(base);
      }
      if (!needsMigration) return base;
      const isFloatingIslandProject =
        base.name.toLowerCase().includes('floating island') ||
        base.levels.some((lvl) => isFloatingIslandLevel(lvl));
      if (
        shouldFloatingIslandHumanoidCast &&
        isFloatingIslandProject &&
        !base.heroCustomAssetId &&
        base.heroBody === 'Explorer' &&
        base.heroName === 'Pip'
      ) {
        base = { ...base, heroBody: 'StandardHumanoid' };
      }
      return {
        ...base,
        levels: base.levels.map((lvl, lvlIdx) => {
          const env = getEnvironmentType(lvl);
          let nextLvl = lvl;
          if (shouldWarmForest && env === 'openWorld' && nextLvl.sky === 'sunny' && nextLvl.timeOfDay === undefined) {
            nextLvl = {
              ...nextLvl,
              sky: 'golden' as const,
              sunAngle: 32,
              fog: Math.max(nextLvl.fog ?? 0.15, 0.24),
              weather: nextLvl.weather === 'none' ? ('fireflies' as const) : nextLvl.weather,
            };
          }
          if (shouldOrganicMoss && env === 'openWorld' && nextLvl.terrain) {
            nextLvl = { ...nextLvl, terrain: smoothOrganicMossLayers(nextLvl.terrain) };
          }
          if (shouldMountainCave && env === 'openWorld' && nextLvl.terrain && !nextLvl.terrain.freeformWorld) {
            nextLvl = { ...nextLvl, terrain: applyMountainCaveToTerrain(nextLvl.terrain) };
          }
          if (shouldLushFlora && env === 'openWorld' && nextLvl.terrain) {
            nextLvl = { ...nextLvl, terrain: applyLushGroundFloraToTerrain(nextLvl.terrain) };
          }
          const isEmptyBlankOpenWorld =
            env === 'openWorld' &&
            Boolean(nextLvl.terrain?.freeformWorld) &&
            !isFloatingIslandLevel(nextLvl) &&
            nextLvl.entities.length === 0 &&
            (nextLvl.terrain?.scatter.length ?? 0) === 0 &&
            (nextLvl.promotedVillagePieces?.length ?? 0) === 0 &&
            (nextLvl.objectives?.length ?? 0) === 0;
          if (shouldClearBlankOpenWorldPortal && isEmptyBlankOpenWorld && nextLvl.hasPortal && !nextLvl.portalPoint) {
            nextLvl = { ...nextLvl, hasPortal: false };
          }
          if (
            shouldInventoryStarter &&
            env === 'openWorld' &&
            lvlIdx === 0 &&
            !isEmptyBlankOpenWorld &&
            !nextLvl.entities.some((e) => e.pickupItemId === 'wood_axe')
          ) {
            const updatedEntities = nextLvl.entities.map((e) =>
              e.kind === 'treasure' && !e.pickupItemId
                ? { ...e, pickupable: true, pickupItemId: 'leaf_cloak', pickupQty: 1 }
                : e.kind === 'prop' && !e.pickupItemId
                ? { ...e, pickupable: true, pickupItemId: 'river_stone', pickupQty: 2 }
                : e
            );
            nextLvl = { ...nextLvl, entities: [...updatedEntities, ...createStarterOpenWorldPickups()] };
          }
          if (
            shouldDungeonBuilderFrontCam &&
            env === 'dungeon' &&
            nextLvl.gameplayMode !== 'roguelike' &&
            nextLvl.cameraMode === 'chase' &&
            (nextLvl.name.includes('Crypt Keep') || nextLvl.entities.some((e) => Boolean(e.buildingBlock)))
          ) {
            nextLvl = { ...nextLvl, cameraMode: 'front' };
          }
          if (
            shouldRiverhavenVillage &&
            env === 'openWorld' &&
            nextLvl.terrain &&
            !nextLvl.terrain.freeformWorld &&
            isFloatingIslandLevel(nextLvl)
          ) {
            const existingPieces = nextLvl.promotedVillagePieces ?? [];
            const hasRiverhavenPieces = existingPieces.some((p) => p.id.startsWith('rhv_'));
            const shapedTerrain = hasRiverhavenPieces
              ? nextLvl.terrain
              : applyRiverhavenVillageToTerrain(nextLvl.terrain);
            const mergedPieces = hasRiverhavenPieces
              ? existingPieces
              : [
                  ...existingPieces,
                  ...buildFloatingIslandVillagePieces(shapedTerrain).filter(
                    (vp) =>
                      !existingPieces.some(
                        (ep) =>
                          Math.hypot(
                            ep.worldPos[0] - vp.worldPos[0],
                            ep.worldPos[2] - vp.worldPos[2]
                          ) < 2.2
                      )
                  ),
                ];
            const hasVillageEntities = nextLvl.entities.some(
              (e) => e.name === RIVERHAVEN_ENTITY_MARKER
            );
            nextLvl = {
              ...nextLvl,
              terrain: shapedTerrain,
              promotedVillagePieces: mergedPieces,
              entities: hasVillageEntities
                ? nextLvl.entities
                : [...nextLvl.entities, ...createFloatingIslandVillageEntities(nextLvl.worldRadius ?? IslandTerrain.radius)],
            };
          }
          if (
            shouldFloatingIslandHumanoidCast &&
            env === 'openWorld' &&
            isFloatingIslandLevel(nextLvl)
          ) {
            let nextEntities = nextLvl.entities.map((e) =>
              e.kind === 'baddie' && e.name === 'Reef Crab'
                ? { ...e, name: 'Corvus the Shrine Raider', health: Math.max(e.health ?? 3, 4) }
                : e
            );
            const hasByName = (nm: string) =>
              nextEntities.some((e) => e.kind === 'baddie' && e.name === nm);
            const extras: typeof nextEntities = [];
            if (!hasByName('Vesper the Cove Cutthroat')) {
              const coveGuard = IslandTerrain.worldToBoard(38, 42);
              extras.push(
                createEntity('baddie', 'Vesper the Cove Cutthroat', coveGuard.x, coveGuard.y, {
                  health: 3,
                  brain: 'Chaser',
                  speed: 2.8,
                })
              );
            }
            if (!hasByName('Bram the Ruin Marauder')) {
              const ruinGuard = IslandTerrain.worldToBoard(-46, 14);
              extras.push(
                createEntity('baddie', 'Bram the Ruin Marauder', ruinGuard.x, ruinGuard.y, {
                  health: 5,
                  brain: 'Charger',
                })
              );
            }
            if (!hasByName('Gideon the Sky-Corsair')) {
              const cliffGuard = IslandTerrain.worldToBoard(72, -36);
              extras.push(
                createEntity('baddie', 'Gideon the Sky-Corsair', cliffGuard.x, cliffGuard.y, {
                  health: 4,
                  brain: 'Patroller',
                })
              );
            }
            if (extras.length > 0) {
              nextEntities = [...nextEntities, ...extras];
            }
            nextLvl = { ...nextLvl, entities: nextEntities };
          }
          return nextLvl;
        }),
      };
    });

    if (shouldWarmForest) localStorage.setItem(WARM_SKY_MIGRATION_KEY, '1');
    if (shouldOrganicMoss) localStorage.setItem(ORGANIC_MOSS_MIGRATION_KEY, '1');
    if (shouldMountainCave) localStorage.setItem(MOUNTAIN_CAVE_MIGRATION_KEY, '1');
    if (shouldInventoryStarter) localStorage.setItem(INVENTORY_STARTER_MIGRATION_KEY, '1');
    if (shouldLushFlora) localStorage.setItem(LUSH_FLORA_MIGRATION_KEY, '1');
    if (shouldDungeonBuilderFrontCam) localStorage.setItem(DUNGEON_BUILDER_FRONT_CAM_MIGRATION_KEY, '1');
    if (shouldDecategorizeMixamo) localStorage.setItem(DECATEGORIZE_MIXAMO_MIGRATION_KEY, '1');
    if (shouldRiverhavenVillage) localStorage.setItem(RIVERHAVEN_VILLAGE_MIGRATION_KEY, '1');
    if (shouldFloatingIslandHumanoidCast) {
      localStorage.setItem(FLOATING_ISLAND_HUMANOID_CAST_MIGRATION_KEY, '1');
    }
    if (shouldBotwDefaultCanopy) {
      localStorage.setItem(BOTW_DEFAULT_CANOPY_MIGRATION_KEY, '1');
    }
    if (shouldClearBlankOpenWorldPortal) {
      localStorage.setItem(BLANK_OPEN_WORLD_NO_PORTAL_KEY, '1');
    }
    return applyVault(migrated);
  } catch {
    return applyVault(starterProjects());
  }
}

export function loadInitialTheme(): StudioTheme {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === 'light' || stored === 'dark') return stored;
  } catch {
    // ignore
  }
  return 'dark';
}

export function loadInitialViewportQuality(): {
  resolutionScale: ViewportResolutionScale;
  shadowQuality: ViewportShadowQuality;
  terrainQuality: TerrainQualityTier;
} {
  try {
    const raw = localStorage.getItem(VIEWPORT_QUALITY_KEY);
    if (!raw) return { resolutionScale: 1, shadowQuality: 'medium', terrainQuality: 'balanced' };
    const parsed = JSON.parse(raw) as {
      resolutionScale?: number;
      shadowQuality?: string;
      terrainQuality?: string;
    };
    const validScales: ViewportResolutionScale[] = [0.5, 0.75, 1, 1.25, 1.5];
    const validShadows: ViewportShadowQuality[] = ['off', 'low', 'medium', 'high'];
    const validTerrainQualities: TerrainQualityTier[] = ['performance', 'balanced', 'ultra'];
    return {
      resolutionScale: validScales.includes(parsed.resolutionScale as ViewportResolutionScale)
        ? (parsed.resolutionScale as ViewportResolutionScale)
        : 1,
      shadowQuality: validShadows.includes(parsed.shadowQuality as ViewportShadowQuality)
        ? (parsed.shadowQuality as ViewportShadowQuality)
        : 'medium',
      terrainQuality: validTerrainQualities.includes(parsed.terrainQuality as TerrainQualityTier)
        ? (parsed.terrainQuality as TerrainQualityTier)
        : 'balanced',
    };
  } catch {
    return { resolutionScale: 1, shadowQuality: 'medium', terrainQuality: 'balanced' };
  }
}

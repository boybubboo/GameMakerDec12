export * from '../features/world/environment/islandAtmosphere';
import * as THREE from 'three';
import {
  MeshStandardNodeMaterial,
} from 'three/webgpu';
import {
  float,
  length,
  materialColor,
  materialOpacity,
  max,
  step,
  texture,
  uniform,
  vec2,
  vec3,
} from 'three/tsl';
import {
  enableDiffuseRoughnessEon,
} from './rendering/nodeMaterialUtils';
import {
  applyBotwStyleToObject,
  getSharedBotwUniforms,
  syncTerrainAtmosphereQuality,
} from './rendering/botwStyleUtils';
import { isIOSDevice } from './rendering/webglUtils';
import {
  getBiome,
} from '../data/registries';
import type {
  CustomAssetMeta,
  GameLevel,
  TerrainData,
  VistaPresetId,
  VisualStyleId,
} from '../types/maker';
import {
  ChunkedTerrainSystem,
  TERRAIN_RENDER_SIZE,
  type TerrainBrushArea,
} from './world/chunkedTerrainSystem';
import {
  getWorldMapRadius,
} from '../utils/world/worldMap';
import {
  applySurfaceTextureToMaterial,
  applyWorldScaledBoxUVs,
  collectReferencedTextureIds,
  getRawCustomTextureSync,
  loadCustomTextureToCache,
} from './rendering/customTextureManager';
import {
  createInitialTerrain,
  ensureUpgradedTerrain,
  getEnvironmentType,
  getLevelGrassExclusionRects,
  getTerrainRadius,
  getTerrainShoreRadius,
  IslandTerrain,
  RiverCrossing,
  sampleLevelHeight,
} from '../utils/terrain';
import {
  getCachedAssetSync,
  instantiateCustomModel,
  loadCustomAssetToCache,
} from './rendering/gltfAssetManager';
import {
  getTerrainTextureAtlas,
} from './rendering/proceduralTextures';
import {
  resolveGrassConfig,
  StylizedGrassSystem,
} from './world/stylizedGrassSystem';
import {
  buildGrassEcosystemPropsGroup,
} from './world/grassEcosystemProps';
import {
  buildProceduralCanopyForest,
  computeWeatherWindFactor,
  getForestTreeArchetypeKey,
} from './foliage/canopyClusterBuilder';
import {
  buildSurfaceVinesGroup,
} from './foliage/surfaceVinesBuilder';
import {
  resolveEffectiveVistaTreeConfig,
} from '../utils/vaults/defaultTreeStyles';
import {
  nextAnimationFrame,
  runDeferredChunks,
  runDeferredSteps,
} from '../utils/runtime/deferredLoader';
import {
  VolumetricAtmosphereSystem,
} from './world/volumetricAtmosphereSystem';
import type {
  BuildIslandMeshOptions,
  CaveInteractiveHandles,
  ChoppableTreeHandle,
  HarvestableScatterHandle,
  IslandSceneHandles,
  RiverFishHandle,
  TorchLightHandle,
  WorldMapRenderContext,
} from './island/types';
import {
  createTerrainMaterial,
  createWaterSurfaceNodes,
  packFloatRgbaToHalfFloat,
  populateWaterDepthTexture,
} from './island/waterAndMaterials';
import {
  getOrBuildRegionalClimateTexture,
} from './world/regionalClimateMap';
import {
  buildCastleScene,
  buildDungeonScene,
  buildScifiScene,
  buildSideScrollerScene,
  collectCanopyConfigAssetIds,
  hydrateCustomScatterListAsync,
} from './island/indoorScenes';
import {
  buildCavesGroup,
  buildDirtPebblesGroup,
  buildMountainCaveInterior,
  buildRiverbedEcosystemGroup,
  buildRiverFishGroup,
  buildWaterBodiesGroup,
} from './island/cavesAndWaterBodies';
import {
  buildWorldWaterfallsGroup,
} from './island/waterfalls';
import {
  buildDistantVista,
  buildFallGroundLeavesGroup,
  createScatterBuildPlan,
  disposeObject3D,
} from './island/scatterAndVista';

export type {
  BuildIslandMeshOptions,
  CaveBatRuntimeHandle,
  CaveDripRuntimeHandle,
  CaveInteractiveHandles,
  ChoppableTreeHandle,
  ComputedAtmosphere,
  HarvestableScatterHandle,
  IslandSceneHandles,
  RiverFishHandle,
  TorchLightHandle,
  WorldMapRenderContext,
} from './island/types';
export {
  applyAtmosphere,
  applyAtmosphereQualityToScene,
  applyLiveRendererQuality,
  computeAtmosphereState,
  computeEffectivePixelRatio,
  createMakerRenderer,
  detectSoftwareGl,
  disposeOutdoorSceneEnvironment,
  ensureSkyDome,
  initMakerRenderer,
  setupSceneEnvironment,
  syncSkyCelestialPositions,
  syncSkyDomeToCamera,
  updateSkyClouds,
} from './island/rendererAndAtmosphere';
export {
  updateCaveInteractiveAnimations,
  updateRiverFishAnimations,
} from './island/cavesAndWaterBodies';
export {
  buildFallGroundLeavesGroup,
  buildWeatherParticles,
  disposeObject3D,
} from './island/scatterAndVista';

/**
 * Builds a concentric radial ocean plane with dense vertices across the coastal shore/coves
 * (0 .. innerDetailRadius) and exponentially expanding rings out to far horizon.
 */
function createConcentricOceanGeometry(
  innerDetailRadius: number,
  outerRadius: number,
  angularSegs = 72
): THREE.BufferGeometry {
  const innerRings = 44;
  const outerRings = 16;
  const radii: number[] = [0];
  for (let i = 1; i <= innerRings; i++) {
    const t = i / innerRings;
    // Slightly tighter ring spacing near shore coves
    radii.push(innerDetailRadius * Math.pow(t, 1.05));
  }
  const safeOuter = Math.max(innerDetailRadius + 40, outerRadius);
  for (let i = 1; i <= outerRings; i++) {
    const t = i / outerRings;
    radii.push(innerDetailRadius + (safeOuter - innerDetailRadius) * Math.pow(t, 2.2));
  }

  const positions: number[] = [0, 0, 0];
  const normals: number[] = [0, 1, 0];
  const uvs: number[] = [0.5, 0.5];
  const indices: number[] = [];

  for (let r = 1; r < radii.length; r++) {
    const rad = radii[r];
    for (let s = 0; s <= angularSegs; s++) {
      const a = (s / angularSegs) * Math.PI * 2;
      const x = Math.cos(a) * rad;
      const z = Math.sin(a) * rad;
      positions.push(x, 0, z);
      normals.push(0, 1, 0);
      uvs.push(0.5 + (x / (safeOuter * 2)), 0.5 + (z / (safeOuter * 2)));
    }
  }

  // Center fan triangles
  for (let s = 0; s < angularSegs; s++) {
    indices.push(0, 1 + s + 1, 1 + s);
  }
  // Concentric quad rings
  const ringStride = angularSegs + 1;
  for (let r = 1; r < radii.length - 1; r++) {
    const baseA = 1 + (r - 1) * ringStride;
    const baseB = 1 + r * ringStride;
    for (let s = 0; s < angularSegs; s++) {
      const a0 = baseA + s;
      const a1 = baseA + s + 1;
      const b0 = baseB + s;
      const b1 = baseB + s + 1;
      indices.push(a0, a1, b0, a1, b1, b0);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

export function buildIslandMesh(
  level: GameLevel,
  customAssets: CustomAssetMeta[] = [],
  isSoftwareGl = false,
  options?: BuildIslandMeshOptions
): IslandSceneHandles {
  const env = getEnvironmentType(level);
  const style: VisualStyleId = level.visualStyle ?? 'painterlyPBR';
  const deferFoliage = Boolean(options?.deferFoliage);
  const deferSignal = options?.deferFoliageSignal;

  if (env === 'dungeon' || env === 'castle' || env === 'sideScroller' || env === 'scifi') {
    const res =
      env === 'dungeon'
        ? buildDungeonScene(level, customAssets)
        : env === 'castle'
        ? buildCastleScene(level, customAssets)
        : env === 'sideScroller'
        ? buildSideScrollerScene(level, customAssets)
        : buildScifiScene(level, customAssets);
    applyBotwStyleToObject(res.group, style, { rimStrengthScale: 0.78, shadowLiftScale: 0.8 });
    if (deferFoliage) {
      const uncachedCustom = (level.terrain?.scatter ?? []).filter(
        (sc) => sc.kind === 'custom' && sc.customAssetId && !getCachedAssetSync(sc.customAssetId)
      );
      if (uncachedCustom.length > 0) {
        res.pendingFoliagePromise = hydrateCustomScatterListAsync(
          uncachedCustom,
          customAssets,
          res.customScatterGroups,
          style,
          (item) => sampleLevelHeight(level, item.x, item.z),
          deferSignal
        );
      }
    }
    return res;
  }

  const islandGroup = new THREE.Group();
  const terrain = ensureUpgradedTerrain(level.terrain ?? createInitialTerrain());
  const biome = getBiome(level.biome);
  const timeUniform = getSharedBotwUniforms().uTime;
  const windUniform = uniform(computeWeatherWindFactor(level.weather, level.wind));
  const worldMapContext = options?.worldMapContext;
  const isWorldMapMode = worldMapContext?.mode === 'worldMap';
  const isFreeform = Boolean(terrain.freeformWorld || worldMapContext?.worldMap);
  const effectiveLandRadius =
    terrain.worldRadius && terrain.worldRadius > 0
      ? terrain.worldRadius
      : (level.worldRadius && level.worldRadius > 0 ? level.worldRadius : getTerrainRadius(terrain));
  if (!terrain.worldRadius || terrain.worldRadius !== effectiveLandRadius) {
    terrain.worldRadius = effectiveLandRadius;
  }
  level.worldRadius = effectiveLandRadius;

  const worldRadius = isWorldMapMode
    ? getWorldMapRadius(worldMapContext?.worldMap)
    : effectiveLandRadius;

  const isIOS = isIOSDevice();
  const renderSize = TERRAIN_RENDER_SIZE;
  const waterDepthTexSize = isIOS ? 256 : (worldRadius > 300 ? 768 : 384);
  const initialQuality = options?.terrainQuality ?? 'balanced';
  syncTerrainAtmosphereQuality(initialQuality);
  const regionalClimateTex = getOrBuildRegionalClimateTexture(terrain);

  const terrainMatBundle = createTerrainMaterial(
    biome.ground,
    biome.detail,
    style,
    level.sceneryTextures,
    timeUniform,
    windUniform,
    terrain.mountainConfig,
    terrain.dirtAndRoadConfig,
    worldMapContext,
    terrain.tallGrassPatchColor ?? '#76BD44',
    terrain.proceduralConfig,
    initialQuality,
    0.92,
    regionalClimateTex,
    worldRadius,
    terrain.texturePaletteSettings,
    Boolean(terrain.freeformWorld),
    level.grass?.underlayerCoverage ?? 1.0
  );
  terrainMatBundle.updateUnderlayerUniforms(
    level.grass?.underlayerContrast ?? 0.92,
    level.grass?.underlayerCoverage ?? 1.0
  );

  // 8x8 skirted LOD chunk system with frustum culling and dirty-chunk-only brush updates
  const chunkedTerrain = new ChunkedTerrainSystem(
    terrain,
    terrainMatBundle.material,
    isFreeform,
    worldRadius,
    worldMapContext
  );
  const terrainMesh: THREE.Object3D = chunkedTerrain.group;
  islandGroup.add(terrainMesh);

  const waterDepthTexData = new Float32Array(waterDepthTexSize * waterDepthTexSize * 4);
  if (isWorldMapMode) {
    chunkedTerrain.sampleWaterDepthGrid(waterDepthTexData, waterDepthTexSize, worldRadius);
  } else {
    populateWaterDepthTexture(terrain, waterDepthTexData, waterDepthTexSize);
  }

  if (!isFreeform) {
    // Island cliff underbelly for classic circular island levels (open-ended top so deep caverns down to -18m remain unobstructed)
    const shoreRadius = getTerrainShoreRadius(terrain);
    const bellyGeo = new THREE.ConeGeometry(shoreRadius * 0.94, 54, 36, 1, true);
    const bellyMat = enableDiffuseRoughnessEon(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(biome.detail).multiplyScalar(0.52),
        roughness: 0.92,
      }),
      0.92
    );
    const belly = new THREE.Mesh(bellyGeo, bellyMat);
    belly.rotation.x = Math.PI;
    belly.position.y = -28.5;
    islandGroup.add(belly);
  }

  // Animated Water Sea & River Plane with terrain-depth shoreline fade, organic foam & Fresnel sheen
  const atlas = getTerrainTextureAtlas();
  const baseVistaInner = Math.max(198, isWorldMapMode ? worldRadius + 48 : worldRadius + 38);
  const vistaExtRadius = baseVistaInner + Math.max(0, level.vistaDistance ?? 0) * 1.38 + 310;
  const oceanPlaneSize = isWorldMapMode
    ? Math.max(4800, worldRadius * 7.2, vistaExtRadius * 2.3)
    : Math.max(1150, worldRadius * 6.5, vistaExtRadius * 2.4);
  const waterGeo = createConcentricOceanGeometry(
    worldRadius + 80,
    oceanPlaneSize * 0.5,
    isWorldMapMode ? 56 : 72
  );
  const waterNormal = atlas.waterNormal;
  waterNormal.repeat.set(
    isWorldMapMode ? 175 : Math.max(42, Math.round((worldRadius / IslandTerrain.radius) * 42)),
    isWorldMapMode ? 175 : Math.max(42, Math.round((worldRadius / IslandTerrain.radius) * 42))
  );

  // Live terrain elevation DataTexture (HalfFloatType + LinearFilter for 1-tap hardware bilinear lookup)
  const waterDepthTexHalfData = new Uint16Array(waterDepthTexData.length);
  packFloatRgbaToHalfFloat(waterDepthTexData, waterDepthTexHalfData);
  const waterDepthTex = new THREE.DataTexture(
    waterDepthTexHalfData,
    waterDepthTexSize,
    waterDepthTexSize,
    THREE.RGBAFormat,
    THREE.HalfFloatType
  );
  waterDepthTex.minFilter = THREE.LinearFilter;
  waterDepthTex.magFilter = THREE.LinearFilter;
  waterDepthTex.wrapS = THREE.ClampToEdgeWrapping;
  waterDepthTex.wrapT = THREE.ClampToEdgeWrapping;
  waterDepthTex.generateMipmaps = false;
  waterDepthTex.needsUpdate = true;

  // Rich clear blue water material — Beer-Lambert absorption, shallow caustics, Gerstner ripples & planar sky Fresnel
  const pureWaterBlue = new THREE.Color(biome.water).lerp(new THREE.Color('#2078EC'), 0.58);
  const oceanDeepBlue = pureWaterBlue.clone().multiply(new THREE.Color(0.36, 0.54, 0.84));
  const waterMat = new MeshStandardNodeMaterial({
    color: pureWaterBlue,
    emissive: new THREE.Color('#0E3B7D'),
    emissiveIntensity: 0.16,
    roughness: style === 'celToon' ? 0.28 : 0.12,
    metalness: 0.08,
    transparent: true,
    opacity: 0.94,
    alphaTest: 0.01,
    depthWrite: false,
  });
  void waterNormal;

  const oceanNodes = createWaterSurfaceNodes({
    waterDepthTex,
    waterDepthTexSize,
    terrainWorldRadius: worldRadius,
    surfaceYNode: float(IslandTerrain.waterLevel),
    timeNode: timeUniform,
    baseColorNode: materialColor.rgb,
    deepColorNode: vec3(oceanDeepBlue.r, oceanDeepBlue.g, oceanDeepBlue.b),
    maxDepthNode: float(9.5),
    opacityNode: materialOpacity,
    foamAmountNode: float(1.0),
    waveSpeedNode: float(1.0),
    windRippleNode: float(0.65).add(windUniform.mul(0.55)),
    flowVecNode: vec2(0.18, 0.12),
    boundsFade: true,
  });
  waterMat.positionNode = oceanNodes.positionNode;
  waterMat.normalNode = oceanNodes.normalNode;
  waterMat.colorNode = oceanNodes.colorNode;

  const water = new THREE.Mesh(waterGeo, waterMat);
  water.position.y = IslandTerrain.waterLevel;
  water.receiveShadow = true;
  water.userData.skipBotwStyle = true;
  water.userData.disposeExtra = () => {
    waterDepthTex.dispose();
  };
  islandGroup.add(water);

  if (isWorldMapMode) {
    applyBotwStyleToObject(islandGroup, style, { rimStrengthScale: 0.65, shadowLiftScale: 0.85 });
    return {
      group: islandGroup,
      timeUniform,
      windUniform,
      customScatterGroups: new THREE.Group(),
      torchLights: [],
      flameMeshes: [],
      choppableTrees: [],
      harvestableScatter: [],
      terrainMesh,
      chunkedTerrain,
      terrainRenderSize: renderSize,
      terrainWorldRadius: worldRadius,
      waterDepthTex,
      waterDepthTexData,
      waterDepthTexHalfData,
      waterDepthTexSize,
      updateMountainUniforms: (cfg) => terrainMatBundle.updateMountainUniforms(cfg),
      updateProceduralUniforms: (cfg) => terrainMatBundle.updateProceduralUniforms(cfg),
      updateTerrainQualityUniforms: (tier) => {
        terrainMatBundle.updateTerrainQualityUniforms(tier);
        syncTerrainAtmosphereQuality(tier);
      },
      updateDirtUniforms: (cfg) => terrainMatBundle.updateDirtUniforms(cfg),
      updateTexturePaletteUniforms: (cfg) => terrainMatBundle.updateTexturePaletteUniforms(cfg),
      updateUnderlayerUniforms: (contrast, coverage) =>
        terrainMatBundle.updateUnderlayerUniforms(contrast, coverage),
      setCaveXRayMode: (enabled) => terrainMatBundle.setCaveXRayMode(enabled),
      updateWorldMapUniforms: (ctx) => terrainMatBundle.updateWorldMapUniforms(ctx),
    };
  }

  // Wooden Footbridge spanning the recessed river where the forest dirt trail crosses
  const bridgeGroup = new THREE.Group();
  bridgeGroup.position.set(RiverCrossing.x, RiverCrossing.deckY, RiverCrossing.z);
  bridgeGroup.rotation.y = RiverCrossing.yaw;

  const plankMat = enableDiffuseRoughnessEon(
    new THREE.MeshStandardMaterial({ color: '#8A5A36', roughness: 0.85 }),
    0.88
  ) as THREE.MeshStandardMaterial;
  const timberDarkMat = enableDiffuseRoughnessEon(
    new THREE.MeshStandardMaterial({ color: '#5A3A22', roughness: 0.9 }),
    0.9
  ) as THREE.MeshStandardMaterial;
  if (level.sceneryTextures?.woodStructures?.enabled) {
    applySurfaceTextureToMaterial(plankMat, level.sceneryTextures.woodStructures, {
      baseTintHex: '#8A5A36',
    });
    applySurfaceTextureToMaterial(timberDarkMat, level.sceneryTextures.woodStructures, {
      baseTintHex: '#6F4F38',
    });
    // Keep railings slightly richer/darker than deck planks for clear structure contrast
    timberDarkMat.color.multiplyScalar(0.84);
  }
  const deckW = RiverCrossing.halfWidth * 2;
  const deckL = RiverCrossing.halfLength * 2;
  const deck = new THREE.Mesh(
    applyWorldScaledBoxUVs(new THREE.BoxGeometry(deckW, 0.28, deckL), deckW, 0.28, deckL, 0.35),
    plankMat
  );
  deck.position.y = -0.14;
  deck.receiveShadow = true;
  deck.castShadow = true;
  deck.userData.isGround = true;
  deck.userData.bridgeWoodRole = 'plank';
  bridgeGroup.add(deck);

  const railLen = RiverCrossing.halfLength * 1.95;
  const railGeo = applyWorldScaledBoxUVs(
    new THREE.BoxGeometry(0.14, 0.14, railLen),
    0.14,
    0.14,
    railLen,
    0.4
  );
  const postGeo = applyWorldScaledBoxUVs(new THREE.BoxGeometry(0.22, 1.15, 0.22), 0.22, 1.15, 0.22, 0.45);
  for (const sx of [-RiverCrossing.halfWidth + 0.18, RiverCrossing.halfWidth - 0.18]) {
    const rail = new THREE.Mesh(railGeo, timberDarkMat);
    rail.position.set(sx, 0.85, 0);
    rail.castShadow = true;
    rail.userData.bridgeWoodRole = 'timber';
    bridgeGroup.add(rail);
    for (let pz = -RiverCrossing.halfLength + 0.8; pz <= RiverCrossing.halfLength - 0.6; pz += 3.6) {
      const post = new THREE.Mesh(postGeo, timberDarkMat);
      post.position.set(sx, 0.42, pz);
      post.castShadow = true;
      post.userData.bridgeWoodRole = 'timber';
      const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 3.6, 8), timberDarkMat);
      piling.position.set(sx * 0.92, -1.9, pz);
      piling.userData.bridgeWoodRole = 'timber';
      bridgeGroup.add(post, piling);
    }
  }
  if (!isFreeform) {
    islandGroup.add(bridgeGroup);
  }

  // Per-Water-Body Selectable Lakes, Ponds, Rivers & Creeks
  let waterBodyGroupBundle = buildWaterBodiesGroup(
    terrain.waterBodies ?? [],
    waterDepthTex,
    waterDepthTexSize,
    timeUniform,
    style,
    worldRadius
  );
  if (waterBodyGroupBundle.group.children.length > 0) {
    islandGroup.add(waterBodyGroupBundle.group);
  }

  // Animated TSL Waterfalls + Churning Plunge-Pool Foam
  const waterfallsGroup = buildWorldWaterfallsGroup(terrain, timeUniform, style);
  if (waterfallsGroup) {
    islandGroup.add(waterfallsGroup);
  }

  // Procedural Dirt, Shore & Trail Pebble Scatter
  let dirtPebbleMesh = buildDirtPebblesGroup(terrain, terrain.dirtAndRoadConfig);
  if (dirtPebbleMesh) {
    islandGroup.add(dirtPebbleMesh);
  }

  // Cave Grottos (including multi-room hollow mountain cave, carved tunnel chambers, ceiling drips, hanging bats & flickering wall torches)
  const torchLights: TorchLightHandle[] = [];
  const flameMeshes: IslandSceneHandles['flameMeshes'] = [];
  const caveInteractiveHandles: CaveInteractiveHandles = { drips: [], bats: [], xRayOverlays: [] };
  const cavesContainer = new THREE.Group();
  cavesContainer.name = 'CavesContainer';
  islandGroup.add(cavesContainer);
  let activeCaveXRayMode = false;

  if (terrain.caves && terrain.caves.length > 0) {
    const cavesGroup = buildCavesGroup(
      level,
      terrain.caves,
      timeUniform,
      flameMeshes,
      torchLights,
      caveInteractiveHandles
    );
    cavesContainer.add(cavesGroup);
  }

  // Animated swimming river trout/carp along river & lake water bodies
  let riverFish = buildRiverFishGroup(terrain, islandGroup, timeUniform);

  // Tactile underwater riverbed pebbles, smooth river rocks & swaying aquatic greenery (3 GPU-instanced draw calls)
  let riverbedEcosystemGroup: THREE.Group | null = isIOS
    ? null
    : buildRiverbedEcosystemGroup(terrain, timeUniform);
  if (riverbedEcosystemGroup) {
    islandGroup.add(riverbedEcosystemGroup);
  }

  // Scattered autumn ground leaves (single GPU InstancedMesh, shown in Fall season or when weather === 'leaves')
  let fallGroundLeavesMesh: THREE.InstancedMesh | null = isIOS
    ? null
    : buildFallGroundLeavesGroup(terrain);
  if (fallGroundLeavesMesh) {
    fallGroundLeavesMesh.visible = level.weather === 'leaves';
    islandGroup.add(fallGroundLeavesMesh);
  }

  // GPU-instanced specialty grass varieties (Weedy Wheat, Indian Plumes, Carex, Clover, Smooth Moss, Dandelions) & dropdown extras
  let grassEcosystemGroup: THREE.Group | null = isIOS
    ? null
    : buildGrassEcosystemPropsGroup(
        terrain,
        resolveGrassConfig(level.grass),
        timeUniform
      );
  if (grassEcosystemGroup) {
    islandGroup.add(grassEcosystemGroup);
  }

  const grassContainer = new THREE.Group();
  const instancedGroup = new THREE.Group();
  const customScatterGroups = new THREE.Group();
  const surfaceVinesContainer = new THREE.Group();
  surfaceVinesContainer.name = 'SurfaceVinesContainer';
  surfaceVinesContainer.userData.isSurfaceVine = true;
  if (terrain.surfaceVines && terrain.surfaceVines.length > 0) {
    surfaceVinesContainer.add(buildSurfaceVinesGroup(terrain.surfaceVines));
  }
  const vistaContainer = new THREE.Group();
  const volumetricAtmosphere = new VolumetricAtmosphereSystem(level, isSoftwareGl || isIOS);
  islandGroup.add(
    grassContainer,
    instancedGroup,
    customScatterGroups,
    surfaceVinesContainer,
    vistaContainer,
    volumetricAtmosphere.group
  );

  // Keep shadowed cave stone warm mountain-beige (avoid strong blue shadow lift / sky rim on cave interiors & boulders)
  applyBotwStyleToObject(cavesContainer, style, { rimStrengthScale: 0.30, shadowLiftScale: 0.20 });
  // Cohesive BotW soft-painterly rim & cool shadow lift across core island terrain, water, bridges & vista
  applyBotwStyleToObject(islandGroup, style, { rimStrengthScale: 0.82, shadowLiftScale: 0.85 });

  const choppableTrees: ChoppableTreeHandle[] = [];
  const harvestableScatter: HarvestableScatterHandle[] = [];
  const grassExclusionRects = getLevelGrassExclusionRects(level);
  const handles: IslandSceneHandles = {
    group: islandGroup,
    timeUniform,
    windUniform,
    customScatterGroups,
    torchLights,
    flameMeshes,
    riverFish,
    caveInteractiveHandles,
    choppableTrees,
    harvestableScatter,
    terrainMesh,
    chunkedTerrain,
    terrainRenderSize: chunkedTerrain.terrainRenderSize,
    terrainWorldRadius: worldRadius,
    waterDepthTex,
    waterDepthTexData,
    waterDepthTexHalfData,
    waterDepthTexSize,
    updateMountainUniforms: (cfg) => terrainMatBundle.updateMountainUniforms(cfg),
    updateProceduralUniforms: (cfg) => terrainMatBundle.updateProceduralUniforms(cfg),
    updateTerrainQualityUniforms: (tier) => {
      terrainMatBundle.updateTerrainQualityUniforms(tier);
      syncTerrainAtmosphereQuality(tier);
    },
    updateDirtUniforms: (cfg) => terrainMatBundle.updateDirtUniforms(cfg),
    updateTexturePaletteUniforms: (cfg) => terrainMatBundle.updateTexturePaletteUniforms(cfg),
    updateUnderlayerUniforms: (contrast, coverage) =>
      terrainMatBundle.updateUnderlayerUniforms(contrast, coverage),
    setCaveXRayMode: (enabled) => {
      if (enabled === activeCaveXRayMode) return;
      activeCaveXRayMode = enabled;
      terrainMatBundle.setCaveXRayMode(enabled);
      if (caveInteractiveHandles.xRayOverlays) {
        for (const overlay of caveInteractiveHandles.xRayOverlays) {
          overlay.visible = enabled;
        }
      }
    },
    updateCavesInPlace: (nextLevel: GameLevel) => {
      if (cavesContainer.children.length > 0) {
        disposeObject3D(cavesContainer);
        cavesContainer.clear();
      }
      torchLights.length = 0;
      flameMeshes.length = 0;
      caveInteractiveHandles.drips.length = 0;
      caveInteractiveHandles.bats.length = 0;
      if (caveInteractiveHandles.xRayOverlays) {
        caveInteractiveHandles.xRayOverlays.length = 0;
      }
      const nextCaves = nextLevel.terrain?.caves ?? [];
      if (nextCaves.length > 0) {
        const nextCavesGroup = buildCavesGroup(
          nextLevel,
          nextCaves,
          timeUniform,
          flameMeshes,
          torchLights,
          caveInteractiveHandles
        );
        applyBotwStyleToObject(nextCavesGroup, style, { rimStrengthScale: 0.30, shadowLiftScale: 0.20 });
        cavesContainer.add(nextCavesGroup);
      }
      if (caveInteractiveHandles.xRayOverlays) {
        for (const overlay of caveInteractiveHandles.xRayOverlays) {
          overlay.visible = activeCaveXRayMode;
        }
      }
    },
    reseatScatterInPlace: async (
      nextLevel: GameLevel,
      nextCustomAssets: CustomAssetMeta[],
      signal?: AbortSignal
    ) => {
      if (signal?.aborted) return;
      const nextTerrain = ensureUpgradedTerrain(nextLevel.terrain ?? createInitialTerrain());
      const nextStyle: VisualStyleId = nextLevel.visualStyle ?? style;

      // Refresh dirt/shore pebbles cleanly in place
      if (dirtPebbleMesh) {
        islandGroup.remove(dirtPebbleMesh);
        disposeObject3D(dirtPebbleMesh);
        dirtPebbleMesh = null;
      }
      const nextPebbles = buildDirtPebblesGroup(nextTerrain, nextTerrain.dirtAndRoadConfig);
      if (nextPebbles) {
        applyBotwStyleToObject(nextPebbles, nextStyle, { rimStrengthScale: 0.82, shadowLiftScale: 0.85 });
        nextPebbles.visible = instancedGroup.visible;
        dirtPebbleMesh = nextPebbles;
        islandGroup.add(nextPebbles);
      }

      // Refresh underwater riverbed rocks, pebbles & swaying greenery cleanly in place
      if (riverbedEcosystemGroup) {
        islandGroup.remove(riverbedEcosystemGroup);
        disposeObject3D(riverbedEcosystemGroup);
        riverbedEcosystemGroup = null;
      }
      const nextRiverbed = buildRiverbedEcosystemGroup(nextTerrain, timeUniform);
      if (nextRiverbed) {
        applyBotwStyleToObject(nextRiverbed, nextStyle, { rimStrengthScale: 0.82, shadowLiftScale: 0.85 });
        riverbedEcosystemGroup = nextRiverbed;
        islandGroup.add(nextRiverbed);
      }

      // Refresh river/lake/reef fish strictly against the updated terrain heights
      if (riverFish && riverFish.length > 0) {
        for (const rf of riverFish) {
          islandGroup.remove(rf.group);
          disposeObject3D(rf.group);
        }
      }
      riverFish = buildRiverFishGroup(nextTerrain, islandGroup, timeUniform);
      handles.riverFish = riverFish;
      if (riverFish.length > 0) {
        for (const rf of riverFish) {
          applyBotwStyleToObject(rf.group, nextStyle, { rimStrengthScale: 0.82, shadowLiftScale: 0.85 });
          rf.group.visible = instancedGroup.visible;
        }
      }

      // Refresh scattered fall ground leaves cleanly in place
      const prevFallLeavesVisible = fallGroundLeavesMesh
        ? fallGroundLeavesMesh.visible
        : nextLevel.weather === 'leaves';
      if (fallGroundLeavesMesh) {
        islandGroup.remove(fallGroundLeavesMesh);
        disposeObject3D(fallGroundLeavesMesh);
        fallGroundLeavesMesh = null;
      }
      const nextFallLeaves = buildFallGroundLeavesGroup(nextTerrain);
      if (nextFallLeaves) {
        applyBotwStyleToObject(nextFallLeaves, nextStyle, { rimStrengthScale: 0.82, shadowLiftScale: 0.85 });
        nextFallLeaves.visible = prevFallLeavesVisible;
        fallGroundLeavesMesh = nextFallLeaves;
        islandGroup.add(nextFallLeaves);
      }

      // Refresh specialty grass varieties & extra grass flora cleanly in place
      if (grassEcosystemGroup) {
        islandGroup.remove(grassEcosystemGroup);
        disposeObject3D(grassEcosystemGroup);
        grassEcosystemGroup = null;
      }
      const nextGrassEco = buildGrassEcosystemPropsGroup(
        nextTerrain,
        resolveGrassConfig(nextLevel.grass),
        timeUniform
      );
      if (nextGrassEco) {
        applyBotwStyleToObject(nextGrassEco, nextStyle, { rimStrengthScale: 0.82, shadowLiftScale: 0.85 });
        nextGrassEco.visible = grassContainer.visible;
        grassEcosystemGroup = nextGrassEco;
        islandGroup.add(nextGrassEco);
      }

      // Dispose and rebuild only scatter trees/rocks/flora without tearing down terrain, water, grass, or vista
      disposeObject3D(instancedGroup);
      instancedGroup.clear();
      disposeObject3D(customScatterGroups);
      customScatterGroups.clear();
      choppableTrees.length = 0;
      harvestableScatter.length = 0;

      const nextPlan = createScatterBuildPlan(
        nextLevel,
        nextTerrain,
        nextTerrain.scatter,
        nextStyle,
        timeUniform,
        windUniform,
        nextCustomAssets,
        instancedGroup,
        customScatterGroups,
        choppableTrees,
        harvestableScatter,
        worldMapContext
      );

      const convertedCache = new Map<THREE.Material, THREE.Material>();
      if (nextPlan.stylizedCanopyTrees.length > 0) {
        const groupedTrees = new Map<string, typeof nextPlan.stylizedCanopyTrees>();
        for (const entry of nextPlan.stylizedCanopyTrees) {
          const key = getForestTreeArchetypeKey(entry.config);
          let bucket = groupedTrees.get(key);
          if (!bucket) {
            bucket = [];
            groupedTrees.set(key, bucket);
          }
          bucket.push(entry);
        }
        const ok = await runDeferredChunks({
          items: Array.from(groupedTrees.values()),
          chunkSize: 1,
          frameBudgetMs: 4,
          maxItemsPerFrame: 1,
          yieldBeforeFirst: true,
          signal,
          onChunk: ([groupChunk]) => {
            if (signal?.aborted || !groupChunk || groupChunk.length === 0) return;
            const builtForest = buildProceduralCanopyForest(
              groupChunk,
              nextStyle,
              timeUniform,
              nextPlan.fallbackLeafHex,
              nextLevel.sceneryTextures,
              windUniform
            );
            if (signal?.aborted) {
              disposeObject3D(builtForest.group);
              return;
            }
            applyBotwStyleToObject(
              builtForest.group,
              nextStyle,
              { rimStrengthScale: 0.82, shadowLiftScale: 0.85 },
              convertedCache
            );
            instancedGroup.add(builtForest.group);
            nextPlan.pushForestRecords(builtForest.records);
          },
        });
        if (!ok || signal?.aborted) return;
      }

      if (nextPlan.batchSteps.length > 0) {
        const ok = await runDeferredSteps(nextPlan.batchSteps, {
          frameBudgetMs: 4,
          yieldBeforeFirst: true,
          signal,
        });
        if (!ok || signal?.aborted) return;
      }

      if (nextPlan.customItems.length > 0) {
        await hydrateCustomScatterListAsync(
          nextPlan.customItems,
          nextCustomAssets,
          customScatterGroups,
          nextStyle,
          (item) => nextPlan.groundAt(item.x, item.z, 0.3 * item.size).y,
          signal
        );
      }
    },
    setSceneryVisible: (visible: boolean) => {
      grassContainer.visible = visible;
      instancedGroup.visible = visible;
      customScatterGroups.visible = visible;
      surfaceVinesContainer.visible = visible;
      vistaContainer.visible = visible;
      if (dirtPebbleMesh) dirtPebbleMesh.visible = visible;
      if (handles.grassSystem) {
        if (visible) {
          handles.grassSystem.syncVisibility();
        } else {
          handles.grassSystem.group.visible = false;
        }
      }
      if (grassEcosystemGroup) {
        grassEcosystemGroup.visible = visible;
      }
      if (riverFish) {
        for (const rf of riverFish) {
          rf.group.visible = visible;
        }
      }
    },
    updateWaterBodiesUniforms: (bodies, selectedWaterBodyId) =>
      waterBodyGroupBundle.updateUniforms(bodies, selectedWaterBodyId),
    rebuildWaterBodiesInPlace: (bodies, selectedWaterBodyId) => {
      if (waterBodyGroupBundle.group.parent) {
        waterBodyGroupBundle.group.parent.remove(waterBodyGroupBundle.group);
      }
      disposeObject3D(waterBodyGroupBundle.group);
      waterBodyGroupBundle = buildWaterBodiesGroup(
        bodies ?? [],
        waterDepthTex,
        waterDepthTexSize,
        timeUniform,
        style,
        worldRadius
      );
      if (waterBodyGroupBundle.group.children.length > 0) {
        islandGroup.add(waterBodyGroupBundle.group);
      }
      if (selectedWaterBodyId !== undefined) {
        waterBodyGroupBundle.updateUniforms(bodies, selectedWaterBodyId);
      }
    },
    refreshWaterDepthInPlace: (nextTerrain: TerrainData) => {
      if (isWorldMapMode) {
        chunkedTerrain.sampleWaterDepthGrid(waterDepthTexData, waterDepthTexSize, worldRadius);
      } else {
        populateWaterDepthTexture(nextTerrain, waterDepthTexData, waterDepthTexSize);
      }
      packFloatRgbaToHalfFloat(waterDepthTexData, waterDepthTexHalfData);
      waterDepthTex.needsUpdate = true;
    },
    updateWorldMapUniforms: (ctx) => terrainMatBundle.updateWorldMapUniforms(ctx),
    updateTallGrassColor: (hex) => {
      terrainMatBundle.updateTallGrassColor(hex);
    },
    updateGrassEcosystemInPlace: (nextLevel: GameLevel) => {
      const nextTerrain = ensureUpgradedTerrain(nextLevel.terrain ?? createInitialTerrain());
      const nextStyle: VisualStyleId = nextLevel.visualStyle ?? style;
      if (grassEcosystemGroup) {
        islandGroup.remove(grassEcosystemGroup);
        disposeObject3D(grassEcosystemGroup);
        grassEcosystemGroup = null;
      }
      const nextGrassEco = buildGrassEcosystemPropsGroup(
        nextTerrain,
        resolveGrassConfig(nextLevel.grass),
        timeUniform
      );
      if (nextGrassEco) {
        applyBotwStyleToObject(nextGrassEco, nextStyle, { rimStrengthScale: 0.82, shadowLiftScale: 0.85 });
        nextGrassEco.visible = grassContainer.visible;
        grassEcosystemGroup = nextGrassEco;
        islandGroup.add(nextGrassEco);
      }
    },
    updateSurfaceVinesInPlace: (strokes) => {
      if (surfaceVinesContainer.children.length > 0) {
        disposeObject3D(surfaceVinesContainer);
        surfaceVinesContainer.clear();
      }
      if (strokes && strokes.length > 0) {
        const built = buildSurfaceVinesGroup(strokes);
        applyBotwStyleToObject(built, style, { rimStrengthScale: 0.72, shadowLiftScale: 0.65 });
        surfaceVinesContainer.add(built);
      }
    },
    volumetricAtmosphere,
  };

  const scatterPlan = createScatterBuildPlan(
    level,
    terrain,
    terrain.scatter,
    style,
    timeUniform,
    windUniform,
    customAssets,
    instancedGroup,
    customScatterGroups,
    choppableTrees,
    harvestableScatter,
    worldMapContext
  );

  const vistaPreset: VistaPresetId = level.vistaPreset ?? 'alpineValley';
  const hasVista = vistaPreset !== 'none' || (level.vistaItems?.length ?? 0) > 0;
  const grassWorldMapCtx =
    worldMapContext?.worldMap && worldMapContext.activeRegionCode
      ? {
          worldMap: worldMapContext.worldMap,
          activeRegionCode: worldMapContext.activeRegionCode,
          activeRegionOrigin: worldMapContext.activeRegionOrigin,
        }
      : undefined;

  if (!deferFoliage) {
    // Synchronous path (Play Mode, thumbnails, etc.)
    const grassSystem = new StylizedGrassSystem({
      terrain,
      biome: level.biome,
      biomeGroundHex: biome.ground,
      biomeDetailHex: biome.detail,
      visualStyle: style,
      config: level.grass,
      isSoftwareGl,
      worldMapCtx: grassWorldMapCtx,
      excludeRects: grassExclusionRects,
    });
    applyBotwStyleToObject(grassSystem.group, style, { rimStrengthScale: 0.82, shadowLiftScale: 0.85 });
    grassContainer.add(grassSystem.group);
    handles.grassSystem = grassSystem;

    if (scatterPlan.stylizedCanopyTrees.length > 0) {
      const builtForest = buildProceduralCanopyForest(
        scatterPlan.stylizedCanopyTrees,
        style,
        timeUniform,
        scatterPlan.fallbackLeafHex,
        level.sceneryTextures,
        windUniform
      );
      applyBotwStyleToObject(builtForest.group, style, { rimStrengthScale: 0.82, shadowLiftScale: 0.85 });
      instancedGroup.add(builtForest.group);
      scatterPlan.pushForestRecords(builtForest.records);
    }

    for (const step of scatterPlan.batchSteps) {
      void step.run();
    }

    for (const item of scatterPlan.customItems) {
      if (!item.customAssetId) continue;
      const meta = customAssets.find((a) => a.id === item.customAssetId);
      const inst = instantiateCustomModel(item.customAssetId, meta, {
        scaleAdjust: item.size,
        visualStyle: style,
      });
      if (inst) {
        const { y } = scatterPlan.groundAt(item.x, item.z, 0.3 * item.size);
        inst.group.position.set(item.x, y, item.z);
        inst.group.rotation.y = item.rotation;
        applyBotwStyleToObject(inst.group, style, { rimStrengthScale: 0.82, shadowLiftScale: 0.85 });
        customScatterGroups.add(inst.group);
      }
    }

    if (hasVista) {
      const vista = buildDistantVista(level, customAssets, style, baseVistaInner);
      applyBotwStyleToObject(vista, style, { rimStrengthScale: 0.82, shadowLiftScale: 0.85 });
      vistaContainer.add(vista);
    }

    return handles;
  }

  // Deferred asynchronous frame-budgeted loading path (World Builder UI responsiveness)
  handles.pendingFoliagePromise = (async () => {
    if (deferSignal?.aborted) return;

    const vistaTreeCfgs = (['conifer', 'oak', 'birch'] as const)
      .map((sp) => resolveEffectiveVistaTreeConfig(level, sp))
      .filter((c): c is NonNullable<typeof c> => Boolean(c));

    // Kick off all custom GLB & texture preloads asynchronously in parallel
    const texIdSet = new Set(collectReferencedTextureIds(level.sceneryTextures, level.canopyEngine));
    for (const vCfg of vistaTreeCfgs) {
      for (const tid of collectReferencedTextureIds(undefined, vCfg)) {
        texIdSet.add(tid);
      }
    }
    const texIds = Array.from(texIdSet);
    const missingTexIds = texIds.filter((id) => !getRawCustomTextureSync(id));
    const texPreloadPromise =
      missingTexIds.length > 0
        ? Promise.allSettled(missingTexIds.map((id) => loadCustomTextureToCache(id)))
        : Promise.resolve([]);

    const readyCanopyTrees: typeof scatterPlan.stylizedCanopyTrees = [];
    const waitingCanopyTrees: typeof scatterPlan.stylizedCanopyTrees = [];
    const missingCanopyAssets = new Map<string, CustomAssetMeta['category']>();

    for (const entry of scatterPlan.stylizedCanopyTrees) {
      const assetIds = collectCanopyConfigAssetIds(entry.config);
      const uncached = assetIds.filter((id) => !getCachedAssetSync(id));
      if (uncached.length === 0) {
        readyCanopyTrees.push(entry);
      } else {
        waitingCanopyTrees.push(entry);
        for (const id of uncached) {
          if (!missingCanopyAssets.has(id)) {
            const meta = customAssets.find((a) => a.id === id);
            missingCanopyAssets.set(id, meta?.category ?? 'scenery');
          }
        }
      }
    }

    const canopyAssetPreloadPromise =
      missingCanopyAssets.size > 0
        ? Promise.allSettled(
            Array.from(missingCanopyAssets.entries()).map(([id, cat]) =>
              loadCustomAssetToCache(id, cat)
            )
          )
        : Promise.resolve([]);

    const missingVistaAssets = new Map<string, CustomAssetMeta['category']>();
    for (const vCfg of vistaTreeCfgs) {
      for (const id of collectCanopyConfigAssetIds(vCfg)) {
        if (!getCachedAssetSync(id) && !missingVistaAssets.has(id)) {
          const meta = customAssets.find((a) => a.id === id);
          missingVistaAssets.set(id, meta?.category ?? 'scenery');
        }
      }
    }
    for (const vi of level.vistaItems ?? []) {
      if (vi.kind === 'custom' && vi.customAssetId && !getCachedAssetSync(vi.customAssetId)) {
        const meta = customAssets.find((a) => a.id === vi.customAssetId);
        missingVistaAssets.set(vi.customAssetId, meta?.category ?? 'scenery');
      }
    }
    const vistaAssetPreloadPromise =
      missingVistaAssets.size > 0
        ? Promise.allSettled(
            Array.from(missingVistaAssets.entries()).map(([id, cat]) =>
              loadCustomAssetToCache(id, cat)
            )
          )
        : Promise.resolve([]);

    // Wait for any referenced custom textures before constructing grass & foliage materials
    if (missingTexIds.length > 0) {
      await texPreloadPromise;
      if (deferSignal?.aborted) return;

      // Refresh terrain & wood bridge materials in place without rebuilding geometry if textures loaded async
      const prevTerrainMat = terrainMatBundle.material;
      const refreshedBundle = createTerrainMaterial(
        biome.ground,
        biome.detail,
        style,
        level.sceneryTextures,
        timeUniform,
        windUniform,
        terrain.mountainConfig,
        terrain.dirtAndRoadConfig,
        worldMapContext,
        terrain.tallGrassPatchColor ?? '#76BD44',
        terrain.proceduralConfig,
        options?.terrainQuality ?? 'balanced',
        level.grass?.underlayerContrast ?? 0.92,
        regionalClimateTex,
        worldRadius,
        terrain.texturePaletteSettings,
        Boolean(terrain.freeformWorld),
        level.grass?.underlayerCoverage ?? 1.0
      );
      chunkedTerrain.setMaterial(refreshedBundle.material);
      handles.updateMountainUniforms = refreshedBundle.updateMountainUniforms;
      handles.updateProceduralUniforms = refreshedBundle.updateProceduralUniforms;
      handles.updateTerrainQualityUniforms = (tier) => {
        refreshedBundle.updateTerrainQualityUniforms(tier);
        syncTerrainAtmosphereQuality(tier);
      };
      handles.updateDirtUniforms = refreshedBundle.updateDirtUniforms;
      handles.updateTexturePaletteUniforms = refreshedBundle.updateTexturePaletteUniforms;
      handles.updateUnderlayerUniforms = refreshedBundle.updateUnderlayerUniforms;
      handles.updateWorldMapUniforms = refreshedBundle.updateWorldMapUniforms;
      handles.updateTallGrassColor = (hex) => refreshedBundle.updateTallGrassColor(hex);
      prevTerrainMat.dispose();
      applyBotwStyleToObject(terrainMesh, style, { rimStrengthScale: 0.82, shadowLiftScale: 0.85 });

      if (level.sceneryTextures?.woodStructures?.enabled) {
        const refreshedBridgeMats = new Set<THREE.Material>();
        bridgeGroup.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          const role = mesh.userData?.bridgeWoodRole as 'plank' | 'timber' | undefined;
          if (!mesh.isMesh || !role || Array.isArray(mesh.material)) return;
          const mat = mesh.material as THREE.MeshStandardMaterial;
          if (refreshedBridgeMats.has(mat)) return;
          refreshedBridgeMats.add(mat);
          applySurfaceTextureToMaterial(mat, level.sceneryTextures!.woodStructures, {
            baseTintHex: role === 'plank' ? '#8A5A36' : '#6F4F38',
          });
          if (role === 'timber') {
            mat.color.multiplyScalar(0.84);
          }
        });
      }
    }

    // 1. Stylized Grass System (yielded animation frame)
    if (!(await nextAnimationFrame(deferSignal))) return;
    const grassSystem = new StylizedGrassSystem({
      terrain,
      biome: level.biome,
      biomeGroundHex: biome.ground,
      biomeDetailHex: biome.detail,
      visualStyle: style,
      config: level.grass,
      isSoftwareGl,
      worldMapCtx: grassWorldMapCtx,
      excludeRects: grassExclusionRects,
    });
    if (deferSignal?.aborted) {
      grassSystem.dispose();
      return;
    }
    applyBotwStyleToObject(grassSystem.group, style, { rimStrengthScale: 0.82, shadowLiftScale: 0.85 });
    if (options?.onDeferredBatchReady) {
      grassSystem.group.visible = false;
      grassContainer.add(grassSystem.group);
      handles.grassSystem = grassSystem;
      await options.onDeferredBatchReady(grassSystem.group);
      if (!deferSignal?.aborted) {
        grassSystem.syncVisibility();
      }
    } else {
      grassContainer.add(grassSystem.group);
      handles.grassSystem = grassSystem;
    }

    // 2. Chunked Procedural Canopy Trees (ready immediately without uncached GLBs)
    if (options?.onDeferredBatchReady) {
      instancedGroup.visible = false;
    }
    const canopyConvertedCache = new Map<THREE.Material, THREE.Material>();
    const appendCanopyChunk = (chunk: typeof scatterPlan.stylizedCanopyTrees) => {
      if (deferSignal?.aborted || chunk.length === 0) return;
      const builtForest = buildProceduralCanopyForest(
        chunk,
        style,
        timeUniform,
        scatterPlan.fallbackLeafHex,
        level.sceneryTextures,
        windUniform
      );
      if (deferSignal?.aborted) {
        disposeObject3D(builtForest.group);
        return;
      }
      applyBotwStyleToObject(
        builtForest.group,
        style,
        { rimStrengthScale: 0.82, shadowLiftScale: 0.85 },
        canopyConvertedCache
      );
      instancedGroup.add(builtForest.group);
      scatterPlan.pushForestRecords(builtForest.records);
    };

    const groupByArchetype = (entries: typeof scatterPlan.stylizedCanopyTrees) => {
      const buckets = new Map<string, typeof scatterPlan.stylizedCanopyTrees>();
      for (const entry of entries) {
        const key = getForestTreeArchetypeKey(entry.config);
        let bucket = buckets.get(key);
        if (!bucket) {
          bucket = [];
          buckets.set(key, bucket);
        }
        bucket.push(entry);
      }
      return Array.from(buckets.values());
    };

    if (readyCanopyTrees.length > 0) {
      const ok = await runDeferredChunks({
        items: groupByArchetype(readyCanopyTrees),
        chunkSize: 1,
        frameBudgetMs: 4,
        maxItemsPerFrame: 1,
        yieldBeforeFirst: true,
        signal: deferSignal,
        onChunk: ([groupChunk]) => {
          if (groupChunk) appendCanopyChunk(groupChunk);
        },
      });
      if (!ok || deferSignal?.aborted) return;
    }

    // 3. Time-sliced Batched Scatter Categories (pines, oaks, birches, bushes, ferns, flowers, etc.)
    if (scatterPlan.batchSteps.length > 0) {
      const ok = await runDeferredSteps(scatterPlan.batchSteps, {
        frameBudgetMs: 4,
        yieldBeforeFirst: true,
        signal: deferSignal,
      });
      if (!ok || deferSignal?.aborted) return;
    }

    // 4. Hydrate Canopy Trees that waited on async GLB parsing in chunks
    if (waitingCanopyTrees.length > 0) {
      await canopyAssetPreloadPromise;
      if (deferSignal?.aborted) return;
      const ok = await runDeferredChunks({
        items: groupByArchetype(waitingCanopyTrees),
        chunkSize: 1,
        frameBudgetMs: 4,
        maxItemsPerFrame: 1,
        signal: deferSignal,
        onChunk: ([groupChunk]) => {
          if (groupChunk) appendCanopyChunk(groupChunk);
        },
      });
      if (!ok || deferSignal?.aborted) return;
    }

    if (options?.onDeferredBatchReady && instancedGroup.children.length > 0) {
      await options.onDeferredBatchReady(instancedGroup);
      if (deferSignal?.aborted) return;
    }
    instancedGroup.visible = true;

    // 5. Hydrate Custom GLB Scatter Items asynchronously without blocking UI
    if (scatterPlan.customItems.length > 0) {
      if (options?.onDeferredBatchReady) {
        customScatterGroups.visible = false;
      }
      await hydrateCustomScatterListAsync(
        scatterPlan.customItems,
        customAssets,
        customScatterGroups,
        style,
        (item) => scatterPlan.groundAt(item.x, item.z, 0.3 * item.size).y,
        deferSignal
      );
      if (deferSignal?.aborted) return;
      if (options?.onDeferredBatchReady && customScatterGroups.children.length > 0) {
        await options.onDeferredBatchReady(customScatterGroups);
        if (deferSignal?.aborted) return;
      }
      customScatterGroups.visible = true;
    }

    // 6. Distant Mountain & Forest Vista (time-sliced across frames to keep frame time <16ms)
    if (hasVista) {
      if (missingVistaAssets.size > 0) {
        await vistaAssetPreloadPromise;
      }
      if (!(await nextAnimationFrame(deferSignal))) return;
      if (options?.onDeferredBatchReady) {
        vistaContainer.visible = false;
      }
      const vista = buildDistantVista(
        level,
        customAssets,
        style,
        baseVistaInner,
        deferSignal,
        vistaContainer
      );
      if (vista instanceof Promise) {
        const built = await vista;
        if (!built || deferSignal?.aborted) {
          if (built) disposeObject3D(built);
          return;
        }
      }
      if (options?.onDeferredBatchReady) {
        await options.onDeferredBatchReady(vistaContainer);
        if (!deferSignal?.aborted) {
          vistaContainer.visible = true;
        }
      }
    }
  })();

  return handles;
}

export function updateIslandTerrainGeometryInPlace(
  handles: IslandSceneHandles | null | undefined,
  rawTerrain: TerrainData | undefined,
  brushArea?: TerrainBrushArea,
  worldMapContext?: WorldMapRenderContext
): boolean {
  if (!handles?.chunkedTerrain || !rawTerrain) return false;
  const terrain = ensureUpgradedTerrain(rawTerrain);
  const worldRadius =
    handles.terrainWorldRadius ??
    (worldMapContext?.mode === 'worldMap'
      ? getWorldMapRadius(worldMapContext.worldMap)
      : (terrain.worldRadius && terrain.worldRadius > 0 ? terrain.worldRadius : getTerrainRadius(terrain)));

  handles.chunkedTerrain.updateFromTerrain(terrain, brushArea, worldMapContext);
  handles.updateWorldMapUniforms?.(worldMapContext);
  handles.updateProceduralUniforms?.(terrain.proceduralConfig);
  handles.updateTexturePaletteUniforms?.(terrain.texturePaletteSettings);

  if (worldMapContext?.mode === 'worldMap' && worldMapContext.worldMap) {
    if (handles.waterDepthTex && handles.waterDepthTexData && handles.waterDepthTexSize) {
      handles.chunkedTerrain.sampleWaterDepthGrid(
        handles.waterDepthTexData,
        handles.waterDepthTexSize,
        worldRadius
      );
      if (handles.waterDepthTexHalfData) {
        packFloatRgbaToHalfFloat(handles.waterDepthTexData, handles.waterDepthTexHalfData);
      }
      handles.waterDepthTex.needsUpdate = true;
    }
    return true;
  }
  const grassWmCtx =
    worldMapContext?.worldMap && worldMapContext.activeRegionCode
      ? {
          worldMap: worldMapContext.worldMap,
          activeRegionCode: worldMapContext.activeRegionCode,
          activeRegionOrigin: worldMapContext.activeRegionOrigin,
        }
      : undefined;
  handles.grassSystem?.updateTerrainData(terrain, brushArea, grassWmCtx);
  if (handles.waterDepthTex && handles.waterDepthTexData && handles.waterDepthTexSize) {
    populateWaterDepthTexture(
      terrain,
      handles.waterDepthTexData,
      handles.waterDepthTexSize,
      brushArea,
      handles.waterDepthTexHalfData
    );
    handles.waterDepthTex.needsUpdate = true;
  }
  return true;
}

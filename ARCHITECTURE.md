# Maker — Codebase Architecture & Section Map

Use this index to jump straight to the exact domain folder, file, or line range without scanning unrelated files.

---

## 1. Directory Layout (Sorted by Domain)

### App Shell & Store
- `src/App.tsx` — Root entry, font hydration, password gate, switches `ProjectBrowser` vs `EditorShell`.
- `src/store/useMakerStore.ts` — Central editor state & actions (5,186 lines; see Section Anchors below).
- `src/store/makerStorage.ts` — Project persistence, pruning, and schema migrations.
- `src/store/liveTelemetry.ts` — Live play-to-editor telemetry pub/sub.
- `server.ts` — Express + Vite dev/prod server, AI/asset proxy endpoints (`/api/*`).

### Editor Stages (`src/components/stages/`)
- `WorldStage.tsx` — Main world builder workspace (viewport + left assets + domain inspector).
- `CastStage.tsx` + `CastScaleViewport3D.tsx` + `HeroInspector.tsx` — Hero, NPCs, creatures, and scale preview.
- `MotionStage.tsx` — Pose/gait/action keyframe studio (6,771 lines; see Section Anchors below).
- `LogicStage.tsx` + `LogicCharacterViewport3D.tsx` + `ActionsStage.tsx` — When/If/Then behavior cards & hero actions.
- `AudioStage.tsx` — Sound effects, synth patches, and music moods.
- `InterfaceStage.tsx` + `HudChromeInspector.tsx` — HUD widgets, chrome materials, and RPG/HUD styling.
- `PublishStage.tsx` — Publish checklist & share modal.

### UI & Domain Components (`src/components/`)
- `ui/` — Reusable primitives: `MakerUI.tsx`, `IconMap.tsx`, `AssetThumbnail.tsx`, `ItemThumbnailArt.tsx`, `InventoryItemIcon.tsx`.
- `project/` — Shell & project lifecycle: `AppPasswordGate.tsx`, `EditorShell.tsx`, `ProjectBrowser.tsx`, `AssetVaultModal.tsx`, `SavePresetsModal.tsx`, `ExportProjectZipModal.tsx`, `IdeasModal.tsx`.
- `world/` — World editor panels & studios:
  - Viewports & panels: `WorldViewport3D.tsx`, `WorldDomainInspector.tsx`, `WorldLeftCreationPanel.tsx`, `LeftAssetsPanel.tsx`, `WorldGuidanceBanner.tsx`, `Overview2DPainter.tsx`, `LevelMapModal.tsx`.
  - Atmosphere & FX: `AtmosphereDrawer.tsx`, `AtmosphereInspectorPanel.tsx`, `AtmospherePreviewViewport.tsx`, `SkyboxLightingEditorModal.tsx`, `PostProcessingPanel.tsx`, `PostProcessingMenuModal.tsx`, `FxLibraryPanel.tsx`, `FxEmitterInspector.tsx`.
  - Terrain & surfaces: `TerrainEditorModal.tsx`, `SurfaceTextureControls.tsx`, `TextureStudioModal.tsx`, `VertexPaintModal.tsx`, `VertexPaintInspector.tsx`.
  - Makers & kits: `ObjectMakerModal.tsx`, `PlantMakerModal.tsx`, `CanopyEngineModal.tsx`, `CanopyTreeInspector.tsx`, `CharacterMakerModal.tsx` (`characterMaker/{constants,helpers,uiControls}.tsx` + `tabs/{BodyTab,LimbsTab,ExtrasTab,CoatTab,EyesFaceTab}.tsx`), `PlatformerKitPanel.tsx`, `PlatformerInspectorSection.tsx`, `PlatformerModuleAnim.tsx`, `AddEntityModal.tsx`, `TemplateScenePreview.tsx`, `DrawnWorldIcons.tsx`, `castSymbolUtils.tsx`.
- `character/` — Cast & dialogue studios: `CharacterSketchModal.tsx`, `CreatureSketchModal.tsx`, `MonsterBuilderModal.tsx`, `DialogueVoiceEditor.tsx`, `ChatBubbleRenderer.tsx`, `ChatBubbleStudioModal.tsx`.
- `motion/` — Motion & rigging tools: `MotionBrowserPanel.tsx`, `MotionEditorPanel.tsx`, `MotionAssignModal.tsx`, `MixamoImportModal.tsx`, `RigPreviewStage.tsx`, `HandPoseControlsCard.tsx`, `SavedPosesSidebar.tsx`, `ContextualObjectMotionsPanel.tsx`.
- `logic/` — Rules, attributes & story: `LogicFlowModal.tsx`, `ClauseDetailControl.tsx`, `EntityAttributeModal.tsx`, `EntityItemAssignPanel.tsx`, `ObjectInteractionTestModal.tsx`, `StoryDirectorModal.tsx`, `PropPlacementPanel.tsx`.
- `interface/` — HUD & inventory: `HUDWidgetPreview.tsx`, `InventoryStudioModal.tsx`, `PersistentMinimapHUD.tsx`.
- `ai/` — AI Studio modal: `ContextualAiModal.tsx`.

### Play Runtime (`src/components/play/` & `src/features/play/`)
- `src/components/play/PlayModeView.tsx` — Core 3D play runtime loop & state (see Section Anchors below).
- `src/components/play/playRuntimeHelpers.ts` — `RuntimeEntity` types, combat profiles, villager props, `evalSimpleDrinkPose`.
- `src/components/play/InGameWorldBuilderStudio.tsx`, `WorldBuilderLauncherBar.tsx`, `WorldBuilderToolArtwork.tsx`, `PlayerBuilderDock.tsx` — In-game building & world sculpting UI.
- `src/components/play/ChestLootModal.tsx`, `CraftingBenchPanel.tsx`, `InventoryModal.tsx`, `InGameWorldMapModal.tsx`, `ItemTooltip.tsx`, `PieceGlyph.tsx`, `StorybookFrameOverlay.tsx`, `PlayHitchDebugPanel.tsx`.
- `src/features/play/components/` — Extracted Play HUD & modals: `PlayTopBarChrome.tsx`, `PlayClockAndPerfHud.tsx`, `PlayDrivingHudDeck.tsx`, `PlayBottomActionBar.tsx`, `PlayInteractionPrompts.tsx`, `PlayCutawayOverlay.tsx`, `PlayPauseModal.tsx`, `PlayGameOverModal.tsx`, `PlayLevelCompleteModal.tsx`, `GamepadSettingsModal.tsx`, `RoguelikeRelicDraftModal.tsx`, `RpgGameHudOverlay.tsx`, `RpgRewardCardsModal.tsx`.
- `src/features/play/systems/` — `chestLootGenerator.ts`, `enemyHealthBar.ts`.
- `src/features/world/environment/islandAtmosphere.ts` — Island atmosphere preset helpers.

### Three.js Engine (`src/three/`)
- Root barrels + folders:
  - `islandScene.ts` + `island/{types,rendererAndAtmosphere,waterAndMaterials,waterfalls,indoorScenes,cavesAndWaterBodies,botwCaveGeometry,scatterAndVista}.ts`
  - `characterMakerBuilder.ts` + `characterMaker/{types,materials,defaults,presets,faceGeometry,earGeometry,hairAndAddons,addonBuilder,handBuilder,mouthAnimator,mouthInternalsBuilder,mouthRecessGeometry,surfaceCoat,rigSettings}.ts`
  - `quadrupedMonsterBuilder.ts` + `quadruped/{types,presetsAndResolve,surfaceCoat,attachments,animator}.ts`
  - `proceduralModels.ts` + `procedural/{creaturesAndHero,propsAndPickups,rpgBuildings,warmDrinkCup}.ts`
- `world/` — `chunkedTerrainSystem.ts`, `terrainErosion.ts`, `regionalClimateMap.ts`, `caveSplineBuilder.ts`, `sdfMarchingCubes.ts`, `rockBuilder.ts`, `stylizedGrassSystem.ts`, `grassSamplePreview.ts`, `snowWeatherSystem.ts`, `volumetricAtmosphereSystem.ts`, `wildlifeFlockingSystem.ts`, `inGameWorldBuilderRuntime.ts`, `worldInteractivitySystem.ts`.
- `foliage/` — `canopyClusterBuilder.ts`, `ezTreeBuilder.ts`, `treeBaseBuilder.ts`, `treeGeometry.ts`, `treeBarkTextures.ts`, `bushMakerBuilder.ts`, `plantMakerBuilder.ts`, `fallenLogAsset.ts`, `vistaTreeBatcher.ts`, `batchedScatterBuilder.ts`.
- `architecture/` — `architecturalElements.ts`, `buildingBlocks.ts`, `cottageBuilderMeshes.ts`, `villagePieceMeshes.ts`, `playerBuildingRuntime.ts`.
- `characters/` — `floatingIslandHumanoidCast.ts`, `facialHairBuilder.ts`, `heroEquipmentAttachments.ts`, `creatureSculptEngine.ts`, `characterSegmentOverlay.ts`, `monsterSegmentOverlay.ts`.
- `animation/` — `proceduralRigAnimator.ts`, `universalMotionAdapter.ts`, `mixamoMotionImporter.ts`, `motionStudioProps.ts`, `motionThumbnailBaker.ts`, `characterFootIK.ts`, `jointBiomechanics.ts`.
- `gameplay/` — `platformerModels.ts`, `platformerRuntime.ts`, `mechanismController.ts`, `grapplingHookSystem.ts`, `vehicleModels.ts`, `strollSkillEngine.ts`, `rapierPhysicsWorld.ts`, `navMeshEngine.ts`, `bvhAcceleration.ts`.
- `rendering/` — `postProcessingPipeline.ts`, `csmShadowSetup.ts`, `webglUtils.ts`, `webgpuComputeSystems.ts`, `nodeMaterialUtils.ts`, `botwStyleUtils.ts`, `stylizedVfxMaterials.ts`, `arcaneVfxSystem.ts`, `fxEmitterRuntime.ts`, `heroCombatEffects.ts`, `monsterAttackVfx.ts`, `proceduralTextures.ts`, `customTextureManager.ts`, `vertexPainter.ts`, `vertexPaintViewportHelper.ts`, `furDensityPainter.ts`, `meshCsg.ts`, `meshletPipeline.ts`, `gltfAssetManager.ts`, `assetThumbnailer.ts`, `gizmoEnhancer.ts`, `curveGuide.ts`, `objectMakerBuilder.ts`.

### Utilities, Data, Types, AI & Services
- `src/utils/terrain.ts` + `terrain/{core,collision,brushes,presets}.ts` — Height/collision sampling, brushes, generators.
- `src/utils/world/` — `inGameWorldBuilder.ts`, `proceduralTerrain.ts`, `worldMap.ts`, `worldMapFog.ts`.
- `src/utils/audio/` — `audio.ts`, `audioDsp.ts`, `audioSynthPatch.ts`, `audioVault.ts`, `gibberishSpeech.ts`, `useAudioLibrary.ts`, `voiceVault.ts`.
- `src/utils/vaults/` — `assetVault.ts`, `customFontVault.ts`, `motionVault.ts`, `presetVault.ts`, `textureVault.ts`, `customHairPresets.ts`, `defaultCharacterPresets.ts`, `defaultTreeStyles.ts`.
- `src/utils/storage/` — `makerArchive.ts`, `projectStorage.ts`, `editorPrefs.ts`.
- `src/utils/hud/` — `hudChromeStyle.ts`, `hudMaterials.ts`.
- `src/utils/runtime/` — `deferredLoader.ts`, `directorBridge.ts`, `gamepadController.ts`, `playHitchProfiler.ts`, `resourceMonitor.ts`.
- `src/ai/` — `aiAppliers.ts` + `appliers/{shared,objectAndFoliage,characterAndCreature,worldAndGenres,logicAndInterface,audioStudio}.ts`, `aiPreferences.ts`, `audioAi.ts`, `contextPacks.ts`, `studioBridge.ts`.
- `src/data/` — `registries.ts` (`registries/{catalogs,inventoryDefaults,starterProjects}.ts`), `baddieActionLibrary.ts`, `canopyEnginePresets.ts`, `chatBubblePresets.ts`, `contextualObjectMotions.ts`, `cottageBuildingCatalog.ts`, `dualInteractions.ts`, `floatingIslandVillageBlueprint.ts`, `fxEffectLibrary.ts`, `fxEmitterPresets.ts`, `heroTraits.ts`, `hudStylePresets.ts`, `mechanismPresets.ts`, `motionLibrary.ts`, `platformerCatalog.ts`, `postProcessingPresets.ts`, `roguelikeEngine.ts`, `storybookAnimalSkills.ts`.
- `src/types/` — `maker.ts` (`maker/{assets,world,character,creatureAndHero}.ts`), `motion.ts`, `inventory.ts`, `playerBuilding.ts`.
- `src/services/DungeonGenerator.ts` — Procedural dungeon layout builder.

---

## 2. Large-File Section Anchors (Jump Directly by Line Range)

### `src/components/play/PlayModeView.tsx`
- **State, Builder & Roguelike setup**: L580–1330
- **Speech, Dialogue & Inventory actions**: L1331–2250
- **Gamepad, Keyboard & Pointer input**: L2251–3350
- **3D World Init (`useEffect`) — Scene, Weather, Entities, Helpers**: L3350–7510
- **Frame Loop `tick()`**: L7511–24300
  - Time/Clock & Seasons: L7950–8300
  - Vehicle & Hero Movement/Climbing/Swimming/Platforming: L8550–11350
  - Hero Animation, Foot IK, Slash Arc & Grappling Hook: L11200–13250
  - Combat, Fishing, Apples, Misfit Powers, Horse & Villager Doors: L13250–16050
  - Entity AI, Stroll, BehaviorCards, Cutaways & Harvesting: L16050–22250
  - Weather, CSM Shadows, Culling, Sightline Zoom & Camera Rig: L22250–24300
- **JSX Canvas & Overlays**: L24700–25945

### `src/store/useMakerStore.ts`
- **Persistence, Migrations & Custom Assets/Textures**: L420–1040
- **History (`commit`/`undo`/`redo`) & Project CRUD**: L1085–1235
- **Universal Motion Library & Pose Presets**: L1236–2150
- **Level, Terrain Brushes, Water, Caves, Roads & World Map**: L2152–3025
- **Entities, Building Blocks, Canopy Groves & Mechanisms**: L3028–3515
- **Logic Cards, Actions, HUD Widgets & Inventory**: L3516–3865
- **Import/Export & Design Presets**: L3911–4640
- **Publish Issues & Ideas Suggestions**: L4645–4810

### `src/components/world/WorldDomainInspector.tsx`
- **World Map Overview**: L352–671
- **Mountains & Cliffs**: L672–1094
- **Water Bodies**: L1095–1377
- **Caves & Grottos**: L1378–2080
- **Stylized Grass Field**: L2081–2301
- **Dirt, Pebbles & Roads**: L2302–2650
- **Flora & Scatter**: L2651–3584
- **Select / Entity & Buildings**: L3585–5301

### `src/components/stages/MotionStage.tsx`
- **State, 3D Rig Stage & Playback Loop**: L489–2945
- **Top Header Bar**: L2946–3331
- **Left Sidebar (Actors, Moves & Saved Poses)**: L3332–3873
- **Center 3D Viewport & Staging Bar**: L3874–4452
- **Right Inspector (Body Part / Gait / Actions)**: L4453–5805
- **Bottom Keyframe & Logic Chain Timelines**: L5806–6771

### Other Large Studios & Runtimes
- `src/components/world/ObjectMakerModal.tsx` — Template builders L299, 3D controls/gizmo/tick L2290–3630, JSX L3663–6516.
- `src/components/world/PlantMakerModal.tsx` — Cluster & curve tools L590–1215, 3D controls/tick L1356–2415, JSX L2517–6285.
- `src/components/world/CanopyEngineModal.tsx` — Presets & species L504–745, 3D tick/rebuild L748–1190, JSX L1399–5083.
- `src/components/stages/WorldStage.tsx` — World state & placement helpers L214–1010, JSX layout L1011–4254.
- `src/three/architecture/playerBuildingRuntime.ts` — Paint/select L1964–2900, piece/roof/surface brushes L2980–5490, camera & click placement L5492–7410, batching/collision/villagers/HUD L7796–9258.
- `src/three/animation/proceduralRigAnimator.ts` — Sampling & skeleton inspection L47–1484, `ProceduralRigController` L1485–5985.

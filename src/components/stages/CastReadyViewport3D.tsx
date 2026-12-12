import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RotateCcw, Trees } from 'lucide-react';
import { getBiome, getProjectInventoryItems } from '../../data/registries';
import { BUILTIN_FX_EFFECT_LIBRARY } from '../../data/fxEffectLibrary';
import { resolveChatBubbleStyle } from '../../data/chatBubblePresets';
import { useDefaultCharacterPresetsVersion } from '../../utils/vaults/defaultCharacterPresets';
import { resolveEffectiveVistaTreeConfig } from '../../utils/vaults/defaultTreeStyles';
import type {
  CustomAssetMeta,
  CustomClipSlot,
  CustomMotionPreset,
  GameLevel,
  GameProject,
  HeroEquipment,
  InventoryItemDef,
  LevelEntity,
  PropGripTransform,
  VisualStyleId,
} from '../../types/maker';
import {
  attachEquipmentToCustomModel,
  applyStudioInventoryAttachment,
  syncHeroEquipmentVisuals,
  type HeroEquipmentHandles,
} from '../../three/characters/heroEquipmentAttachments';
import {
  instantiateFloatingIslandHumanoidEntity,
  instantiateSavedStandardHumanoidHero,
  shouldUseFloatingIslandHumanoidForEntity,
} from '../../three/characters/floatingIslandHumanoidCast';
import {
  applyVisualStyleToObject,
  getCachedAssetSync,
  instantiateCustomModel,
  loadCustomAssetToCache,
} from '../../three/rendering/gltfAssetManager';
import {
  createMakerRenderer,
  detectSoftwareGl,
  disposeObject3D,
  initMakerRenderer,
  setupSceneEnvironment,
} from '../../three/islandScene';
import {
  buildEntityMesh,
  buildHeroModel,
  type BaddieRig,
  type HeroRig,
} from '../../three/proceduralModels';
import {
  animateQuadrupedMonster,
  type QuadrupedMonsterRig,
} from '../../three/quadrupedMonsterBuilder';
import { buildSingleCanopyTreeGroup } from '../../three/foliage/canopyClusterBuilder';
import {
  createDetailedPineTierGeometry,
  createOrganicTrunkGeometry,
} from '../../three/foliage/treeGeometry';
import { getTerrainTextureAtlas } from '../../three/rendering/proceduralTextures';
import { applyVertexPaintStrokesToObject } from '../../three/rendering/vertexPainter';
import { isWebGPUFallbackAdapter } from '../../three/rendering/webglUtils';
import { FxEmitterRuntime } from '../../three/rendering/fxEmitterRuntime';
import {
  instantiateStudioActor,
  listStudioActors,
  resolveMotionPresetForRuntime,
  resolveStudioCustomAnimationsAndDefaults,
  type StudioActorRuntime,
} from '../../three/animation/universalMotionAdapter';
import {
  mountWardrobeOnTarget,
  type WardrobeAttachmentHandle,
} from '../../three/clothing/garmentAutoFit';
import { ChatBubbleView } from '../character/ChatBubbleRenderer';

export interface CastReadyViewport3DProps {
  project: GameProject;
  level: GameLevel;
  customAssets: CustomAssetMeta[];
  focusedTarget: 'hero' | 'entity';
  selectedEntity: LevelEntity | null;
  activeMotionSlot?: CustomClipSlot;
  activePresetId?: string;
  auditionLoop?: boolean;
  motionPlayNonce?: number;
  auditionPropItemId?: string | null;
  auditionPropGrip?: PropGripTransform | null;
  equipmentOverride?: HeroEquipment | null;
  rehearsalSpeech?: string | null;
  rehearsalSpeechNonce?: number;
  rehearsalFxName?: string | null;
  rehearsalFxNonce?: number;
  showTreeCompare?: boolean;
  onToggleTreeCompare?: () => void;
  onMotionPlaybackEnded?: () => void;
}

function makeHeightTickSprite(label: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 44;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgba(13, 31, 20, 0.85)';
    ctx.beginPath();
    ctx.roundRect(6, 6, 84, 32, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#ECFDF5';
    ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 48, 23);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.46, 0.21, 1);
  return sprite;
}

function buildFallbackConiferTree(level: GameLevel, style: VisualStyleId): THREE.Group {
  const tree = new THREE.Group();
  const biome = getBiome(level.biome);
  const atlas = getTerrainTextureAtlas();

  const trunkGeo = createOrganicTrunkGeometry({
    rTop: 0.11,
    rBottom: 0.34,
    height: 2.9,
    yOffset: -0.35,
    radialSegs: 14,
    heightSegs: 8,
    rootCount: 5,
    rootFlare: 0.36,
    curveX: 0.06,
    curveZ: 0.04,
    barkFlute: 0.05,
    uvScaleU: 2.2,
    uvScaleV: 2.6,
  });
  const barkMat = new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    roughness: 0.9,
    map: atlas.pineBark,
    bumpMap: atlas.pineBarkBump,
    bumpScale: 0.14,
  });
  const trunk = new THREE.Mesh(trunkGeo, barkMat);
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  tree.add(trunk);

  const basePine = new THREE.Color(biome.detail).lerp(new THREE.Color('#4B9E3D'), 0.68);
  const tiers: [number, number, number, number, number, number][] = [
    [1.62, 1.52, 11, 1, 2.15, 0],
    [1.38, 1.42, 11, 2, 2.95, 0.29],
    [1.12, 1.32, 10, 3, 3.7, 0.61],
    [0.84, 1.18, 9, 4, 4.38, 0.95],
    [0.52, 0.98, 7, 5, 4.98, 0.42],
  ];
  tiers.forEach(([r, h, segs, seed, ty, rotY], idx) => {
    const geo = createDetailedPineTierGeometry(r, h, segs, seed);
    const tint = basePine.clone().offsetHSL(idx * 0.004, 0, -0.02 + idx * 0.032);
    const leafMat = new THREE.MeshStandardMaterial({
      color: tint,
      roughness: 0.82,
      map: atlas.pineLeaves,
      bumpMap: atlas.pineLeavesBump,
      bumpScale: 0.12,
      flatShading: style !== 'celToon',
    });
    const mesh = new THREE.Mesh(geo, leafMat);
    mesh.position.y = ty;
    mesh.rotation.y = rotY;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    tree.add(mesh);
  });

  tree.scale.setScalar(1.15);
  return tree;
}

function isObjectEntityKind(ent: LevelEntity): boolean {
  if (ent.mechTemplate || ent.buildingBlock || ent.platformerAddon) return true;
  if (ent.kind === 'hero' || ent.kind === 'npc' || ent.kind === 'baddie') return false;
  if (ent.creatureType || ent.monsterConfig || ent.isBuddy) return false;
  return true;
}

export const CastReadyViewport3D: React.FC<CastReadyViewport3DProps> = ({
  project,
  level,
  customAssets,
  focusedTarget,
  selectedEntity,
  activeMotionSlot = 'idle',
  activePresetId,
  auditionLoop = true,
  motionPlayNonce = 0,
  auditionPropItemId,
  auditionPropGrip,
  equipmentOverride,
  rehearsalSpeech,
  rehearsalSpeechNonce = 0,
  rehearsalFxName,
  rehearsalFxNonce = 0,
  showTreeCompare = false,
  onToggleTreeCompare,
  onMotionPlaybackEnded,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const wardrobeHandleRef = useRef<WardrobeAttachmentHandle | null>(null);
  const [assetLoadTick, setAssetLoadTick] = useState(0);
  const [actorBuildTick, setActorBuildTick] = useState(0);
  const [measuredHeight, setMeasuredHeight] = useState<number>(1.7);
  const [measuredTreeHeight, setMeasuredTreeHeight] = useState<number>(5.8);
  const [camNonce, setCamNonce] = useState(0);
  const [visibleBubbleText, setVisibleBubbleText] = useState<string | null>(null);

  const defaultCharPresetsVersion = useDefaultCharacterPresetsVersion();
  const inventoryItems = useMemo(() => getProjectInventoryItems(project), [project]);
  const itemById = useMemo(
    () => new Map<string, InventoryItemDef>(inventoryItems.map((it) => [it.id, it])),
    [inventoryItems]
  );

  const effectiveTarget: 'hero' | 'entity' =
    focusedTarget === 'entity' && selectedEntity ? 'entity' : 'hero';

  const boundHeroAsset = useMemo(
    () =>
      project.heroCustomAssetId
        ? customAssets.find((a) => a.id === project.heroCustomAssetId) ?? null
        : null,
    [customAssets, project.heroCustomAssetId]
  );

  const boundEntityAsset = useMemo(
    () =>
      selectedEntity?.customAssetId
        ? customAssets.find((a) => a.id === selectedEntity.customAssetId) ?? null
        : null,
    [customAssets, selectedEntity?.customAssetId]
  );

  const stageRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: ReturnType<typeof createMakerRenderer>;
    controls: OrbitControls;
    turfDisc: THREE.Mesh;
    groundShadow: THREE.Mesh;
    treeHolder: THREE.Group;
    rulerGroup: THREE.Group;
    charHolder: THREE.Group;
    fxHolder: THREE.Group;
    timeUniform: { value: number };
    actorRuntime: StudioActorRuntime | null;
    heroHandles: HeroEquipmentHandles | null;
    heroRig: HeroRig | null;
    baddieRig: BaddieRig | null;
    quadrupedRig: QuadrupedMonsterRig | null;
    customUpdater: ((dt: number) => void) | null;
    fxBursts: { runtime: FxEmitterRuntime; remainingSec: number }[];
  } | null>(null);

  // Refs synced inside render loop so camera/playback stay buttery without rebuilding the character
  const activeSlotRef = useRef<CustomClipSlot>(activeMotionSlot);
  activeSlotRef.current = activeMotionSlot;
  const activePresetIdRef = useRef<string | undefined>(activePresetId);
  activePresetIdRef.current = activePresetId;
  const auditionLoopRef = useRef(auditionLoop);
  auditionLoopRef.current = auditionLoop;
  const onEndedRef = useRef(onMotionPlaybackEnded);
  onEndedRef.current = onMotionPlaybackEnded;
  const motionElapsedRef = useRef(0);
  const endedNotifiedRef = useRef(false);

  useEffect(() => {
    motionElapsedRef.current = 0;
    endedNotifiedRef.current = false;
  }, [activeMotionSlot, activePresetId, motionPlayNonce]);

  // Overhead speech bubble display lifecycle
  useEffect(() => {
    if (!rehearsalSpeech) {
      setVisibleBubbleText(null);
      return;
    }
    setVisibleBubbleText(rehearsalSpeech);
    const timer = window.setTimeout(() => {
      setVisibleBubbleText((cur) => (cur === rehearsalSpeech ? null : cur));
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [rehearsalSpeech, rehearsalSpeechNonce]);

  // Spawn real FxEmitterRuntime particle bursts on rehearsal / skill celebration
  useEffect(() => {
    const st = stageRef.current;
    if (!st || !rehearsalFxName || rehearsalFxNonce <= 0) return;
    const query = rehearsalFxName.trim().toLowerCase();
    const template =
      BUILTIN_FX_EFFECT_LIBRARY.find((t) => t.name.toLowerCase() === query) ??
      BUILTIN_FX_EFFECT_LIBRARY.find((t) => t.name.toLowerCase().includes(query)) ??
      BUILTIN_FX_EFFECT_LIBRARY.find((t) => t.name.toLowerCase().includes('sparkle')) ??
      BUILTIN_FX_EFFECT_LIBRARY[0];
    if (!template) return;

    for (let i = 0; i < template.layers.length; i++) {
      const layer = template.layers[i];
      try {
        const runtime = new FxEmitterRuntime(
          {
            ...layer.config,
            emitDuration: 0,
            cyclePause: 0,
            startDelay: 0,
          },
          `cast_rehearsal_${rehearsalFxNonce}_${i}`,
          false
        );
        const off = layer.offset ?? [0, 0];
        runtime.group.position.set(off[0] * 0.4, 0.75 + off[1] * 0.4, 0.15);
        if (layer.scale && layer.scale !== 1) {
          runtime.group.scale.setScalar(layer.scale);
        }
        st.fxHolder.add(runtime.group);
        runtime.triggerBurst();
        st.fxBursts.push({ runtime, remainingSec: 3.4 });
      } catch {
        // Ignore transient GPU/FX initialization error on lightweight software contexts
      }
    }
  }, [rehearsalFxName, rehearsalFxNonce]);

  // Initialize Open Forest Stage
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const width = container.clientWidth || 800;
    const height = container.clientHeight || 560;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#214D31');
    scene.fog = new THREE.Fog('#214D31', 12, 34);

    const camera = new THREE.PerspectiveCamera(36, width / Math.max(1, height), 0.1, 80);
    camera.position.set(0.35, 1.55, 4.35);

    let renderer = createMakerRenderer(isSoftwareGl);
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftwareGl ? 1 : 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    if ('shadowMap' in renderer && renderer.shadowMap) {
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFShadowMap;
    }
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    let envTex: THREE.Texture | null = null;

    // Warm sunlit meadow lighting
    const hemi = new THREE.HemisphereLight('#E7F8EC', '#1D3C27', 1.12);
    scene.add(hemi);

    const key = new THREE.DirectionalLight('#FFF6E3', 1.85);
    key.position.set(4.5, 8.5, 5.5);
    if (!isSoftwareGl) {
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
      key.shadow.camera.near = 1;
      key.shadow.camera.far = 24;
      key.shadow.camera.left = -5;
      key.shadow.camera.right = 5;
      key.shadow.camera.top = 7;
      key.shadow.camera.bottom = -1;
      key.shadow.bias = -0.0005;
    }
    scene.add(key);

    const rim = new THREE.DirectionalLight('#9AD8B4', 0.62);
    rim.position.set(-4.8, 3.8, -5.0);
    scene.add(rim);

    // Subtle open meadow turf mound fading seamlessly into the green backdrop
    const turfMat = new THREE.MeshStandardMaterial({
      color: '#2B613E',
      roughness: 0.94,
      metalness: 0.0,
    });
    const turfDisc = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 8.8, 0.14, 56), turfMat);
    turfDisc.position.y = -0.07;
    turfDisc.receiveShadow = true;
    scene.add(turfDisc);

    // Soft contact halo directly beneath actor
    const groundShadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.95, 32),
      new THREE.MeshBasicMaterial({
        color: '#0D2114',
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
      })
    );
    groundShadow.rotation.x = -Math.PI / 2;
    groundShadow.position.y = 0.006;
    scene.add(groundShadow);

    // Optional Compare-vs-Tree ruler & conifer holder
    const rulerGroup = new THREE.Group();
    rulerGroup.position.set(0.42, 0, -0.35);
    rulerGroup.visible = false;
    const poleMat = new THREE.MeshBasicMaterial({
      color: '#D1FAE5',
      transparent: true,
      opacity: 0.42,
    });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 6.0, 8), poleMat);
    pole.position.y = 3.0;
    rulerGroup.add(pole);
    for (let m = 1; m <= 6; m++) {
      const tick = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.014, 0.014), poleMat);
      tick.position.set(0, m, 0);
      rulerGroup.add(tick);
      const sp = makeHeightTickSprite(`${m}m`);
      sp.position.set(0.34, m, 0);
      rulerGroup.add(sp);
    }
    scene.add(rulerGroup);

    const treeHolder = new THREE.Group();
    treeHolder.position.set(1.75, 0, -0.3);
    treeHolder.visible = false;
    scene.add(treeHolder);

    const charHolder = new THREE.Group();
    charHolder.position.set(0, 0, 0);
    scene.add(charHolder);

    const fxHolder = new THREE.Group();
    scene.add(fxHolder);

    const createControls = (domEl: HTMLElement) => {
      domEl.style.touchAction = 'none';
      const c = new OrbitControls(camera, domEl);
      c.target.set(0.18, 1.0, 0);
      c.enableDamping = !isSoftwareGl;
      c.dampingFactor = 0.08;
      c.minDistance = 1.5;
      c.maxDistance = 16;
      c.maxPolarAngle = Math.PI * 0.51;
      c.update();
      return c;
    };
    let controls = createControls(renderer.domElement);

    const state = {
      scene,
      camera,
      renderer,
      controls,
      turfDisc,
      groundShadow,
      treeHolder,
      rulerGroup,
      charHolder,
      fxHolder,
      timeUniform: { value: 0 },
      actorRuntime: null as StudioActorRuntime | null,
      heroHandles: null as HeroEquipmentHandles | null,
      heroRig: null as HeroRig | null,
      baddieRig: null as BaddieRig | null,
      quadrupedRig: null as QuadrupedMonsterRig | null,
      customUpdater: null as ((dt: number) => void) | null,
      fxBursts: [] as { runtime: FxEmitterRuntime; remainingSec: number }[],
    };
    stageRef.current = state;

    let disposed = false;
    let frameId = 0;
    let lastTs = performance.now();

    const afterDraw = (cb: () => void) => {
      const gl =
        typeof renderer.getContext === 'function'
          ? (renderer.getContext() as Partial<WebGL2RenderingContext> | null)
          : null;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE ?? 0x9117, 0);
        gl.flush?.();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync?.(sync);
            return;
          }
          const st = sync
            ? gl.getSyncParameter?.(sync, gl.SYNC_STATUS ?? 0x9114)
            : (gl.SIGNALED ?? 0x9119);
          if (st === (gl.UNSIGNALED ?? 0x9118)) {
            frameId = window.setTimeout(poll, 6);
          } else {
            if (sync) gl.deleteSync?.(sync);
            frameId = window.setTimeout(cb, 55);
          }
        };
        frameId = window.setTimeout(poll, 6);
      } else {
        frameId = window.setTimeout(cb, 70);
      }
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.06, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      state.timeUniform.value += dt;

      try {
        state.customUpdater?.(dt);
        wardrobeHandleRef.current?.update(dt);

        // Update active rehearsal FX bursts & cull finished emitters
        for (let i = state.fxBursts.length - 1; i >= 0; i--) {
          const b = state.fxBursts[i];
          b.remainingSec -= dt;
          b.runtime.update(dt, state.camera);
          if (b.remainingSec <= 0) {
            state.fxHolder.remove(b.runtime.group);
            b.runtime.dispose();
            state.fxBursts.splice(i, 1);
          }
        }

        state.controls.update();
        state.renderer.render(scene, camera);
      } catch {
        // Ignore transient draw error
      } finally {
        if (!disposed) {
          if (isSoftwareGl) afterDraw(tick);
          else frameId = requestAnimationFrame(tick);
        }
      }
    };

    const switchToWebGLFallback = async (): Promise<boolean> => {
      if (disposed) return false;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      controls.dispose();
      envTex?.dispose();
      envTex = null;
      try {
        renderer.dispose();
      } catch {
        // ignore
      }
      renderer = createMakerRenderer(isSoftwareGl, true);
      renderer.setSize(container.clientWidth || 800, container.clientHeight || 560);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftwareGl ? 1 : 2));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      container.innerHTML = '';
      container.appendChild(renderer.domElement);
      controls = createControls(renderer.domElement);
      state.renderer = renderer;
      state.controls = controls;
      try {
        await initMakerRenderer(renderer);
        if (disposed) return false;
        envTex = setupSceneEnvironment(scene, renderer);
        return true;
      } catch {
        return false;
      }
    };

    void (async () => {
      let ok = false;
      try {
        await initMakerRenderer(renderer);
        if (!isSoftwareGl && isWebGPUFallbackAdapter(renderer)) {
          ok = await switchToWebGLFallback();
        } else {
          ok = true;
        }
      } catch {
        ok = await switchToWebGLFallback();
      }
      if (disposed || !ok) return;
      if (!envTex) {
        try {
          envTex = setupSceneEnvironment(scene, renderer);
        } catch {
          // proceed with direct lights
        }
      }
      tick();
    })();

    const ro = new ResizeObserver(() => {
      if (disposed) return;
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 560;
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      state.controls.dispose();
      for (const b of state.fxBursts) {
        state.fxHolder.remove(b.runtime.group);
        b.runtime.dispose();
      }
      state.fxBursts = [];
      wardrobeHandleRef.current?.dispose();
      wardrobeHandleRef.current = null;
      disposeObject3D(treeHolder);
      disposeObject3D(charHolder);
      disposeObject3D(rulerGroup);
      disposeObject3D(turfDisc);
      disposeObject3D(groundShadow);
      envTex?.dispose();
      try {
        renderer.dispose();
      } catch {
        // ignore
      }
      stageRef.current = null;
    };
  }, []);

  // Build / refresh optional conifer comparison tree
  useEffect(() => {
    const st = stageRef.current;
    if (!st) return;

    const biome = getBiome(level.biome);
    const biomeColor = new THREE.Color(biome.ground || '#3C6E3B');
    const stageBg = biomeColor.clone().multiplyScalar(0.45);
    st.scene.background = stageBg;
    if (st.scene.fog instanceof THREE.Fog) {
      st.scene.fog.color.copy(stageBg);
    }
    if (st.turfDisc.material instanceof THREE.MeshStandardMaterial) {
      st.turfDisc.material.color.copy(biomeColor.clone().multiplyScalar(0.68));
    }

    disposeObject3D(st.treeHolder);
    st.treeHolder.clear();

    const style: VisualStyleId = level.visualStyle ?? 'painterlyPBR';
    const coniferCfg = resolveEffectiveVistaTreeConfig(level, 'conifer');
    const treeGroup = coniferCfg
      ? buildSingleCanopyTreeGroup(
          coniferCfg,
          `cast_ready_conifer_${level.id}`,
          style,
          st.timeUniform,
          '#4D9E3E',
          { sceneryTextures: level.sceneryTextures, detail: 'forest' }
        )
      : buildFallbackConiferTree(level, style);

    treeGroup.traverse((ch) => {
      if ((ch as THREE.Mesh).isMesh) {
        ch.castShadow = true;
        ch.receiveShadow = true;
      }
    });
    st.treeHolder.add(treeGroup);

    treeGroup.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(treeGroup);
    if (!box.isEmpty()) {
      setMeasuredTreeHeight(Number(Math.max(0.5, box.max.y - box.min.y).toFixed(2)));
    }
  }, [level.id, level.biome, level.visualStyle, level.canopyEngine, level.sceneryTextures]);

  // Toggle tree comparison & camera framing cleanly
  useEffect(() => {
    const st = stageRef.current;
    if (!st) return;

    st.treeHolder.visible = showTreeCompare;
    st.rulerGroup.visible = showTreeCompare;

    if (showTreeCompare) {
      st.charHolder.position.x = -0.7;
      st.groundShadow.position.x = -0.7;
      st.camera.position.set(0.45, 2.35, 8.2);
      st.controls.target.set(0.45, 1.55, 0);
    } else {
      st.charHolder.position.x = 0;
      st.groundShadow.position.x = 0;
      const targetH = Math.max(0.9, Math.min(2.6, measuredHeight));
      st.camera.position.set(0.42, targetH * 0.92, Math.max(3.6, targetH * 2.5));
      st.controls.target.set(0.18, targetH * 0.56, 0);
    }
    st.controls.update();
  }, [showTreeCompare, camNonce, measuredHeight]);

  // Build / refresh the spotlight Character, Creature, or Object
  useEffect(() => {
    const st = stageRef.current;
    if (!st) return;
    let cancelled = false;
    const style: VisualStyleId = level.visualStyle ?? 'painterlyPBR';

    wardrobeHandleRef.current?.dispose();
    wardrobeHandleRef.current = null;
    disposeObject3D(st.charHolder);
    st.charHolder.clear();
    st.actorRuntime = null;
    st.heroHandles = null;
    st.heroRig = null;
    st.baddieRig = null;
    st.quadrupedRig = null;
    st.customUpdater = null;

    const actors = listStudioActors(project, level, customAssets);
    let runtime: StudioActorRuntime | null = null;
    let objectPivot: THREE.Group | null = null;
    let chestLidMesh: THREE.Object3D | null = null;
    let doorLeafMesh: THREE.Object3D | null = null;
    const floatSpinMeshes: THREE.Object3D[] = [];
    const sawBladeMeshes: THREE.Object3D[] = [];
    let objectMixer: THREE.AnimationMixer | null = null;

    const finalizeGroup = (group: THREE.Object3D) => {
      group.traverse((ch) => {
        if ((ch as THREE.Mesh).isMesh) {
          ch.castShadow = true;
          ch.receiveShadow = true;
        }
      });
      st.charHolder.add(group);
      st.charHolder.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(st.charHolder);
      if (!box.isEmpty()) {
        setMeasuredHeight(Number(Math.max(0.25, box.max.y - box.min.y).toFixed(2)));
      }
    };

    if (effectiveTarget === 'hero') {
      const heroAssetId = project.heroCustomAssetId;
      if (heroAssetId) {
        const cached = getCachedAssetSync(heroAssetId);
        if (!cached) {
          void loadCustomAssetToCache(heroAssetId, 'character').then((ok) => {
            if (!cancelled && ok) setAssetLoadTick((n) => n + 1);
          });
        } else {
          const desc =
            actors.find(
              (a) => a.target.kind === 'customAsset' && a.target.assetId === heroAssetId
            ) ?? actors[0];
          if (desc) {
            runtime = instantiateStudioActor(desc, project, level, customAssets, {
              weapon: 'none',
              shield: false,
              showTelegraph: false,
            });
          }
        }
      } else if (project.heroBody === 'StandardHumanoid') {
        const inst = instantiateSavedStandardHumanoidHero(customAssets, {
          scaleAdjust: 1,
          offsetY: 0,
          visualStyle: style,
        });
        const resolved = resolveStudioCustomAnimationsAndDefaults(
          { kind: 'standardHumanoid', category: 'hero', label: 'Hero' },
          project,
          level,
          customAssets
        );
        inst.setCustomAnimations(resolved.customAnimations, resolved.defaultSlotPresets);
        inst.group.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(inst.scaledRoot);
        const boundsSize = new THREE.Vector3();
        const boundsCenter = new THREE.Vector3();
        if (!box.isEmpty()) {
          box.getSize(boundsSize);
          box.getCenter(boundsCenter);
        } else {
          boundsSize.set(0.8, 1.75, 0.6);
          boundsCenter.set(0, 0.88, 0);
        }
        runtime = {
          instance: inst,
          descriptor: {
            id: 'standardHumanoid',
            label: project.heroName || 'Hero',
            subtitle: 'Hero',
            category: 'hero',
            archetype: 'humanoid',
            target: { kind: 'standardHumanoid', category: 'hero', label: 'Hero' },
          },
          archetype: 'humanoid',
          category: 'hero',
          hipsHeightRef: inst.proceduralRig?.getHipsHeightRef() ?? Math.max(0.45, boundsSize.y * 0.5),
          boundsCenter,
          boundsSize,
          radius: 0.85,
          customAnimations: resolved.customAnimations,
          defaultSlotPresets: resolved.defaultSlotPresets,
        };
      }

      if (!runtime) {
        const desc = actors.find((a) => a.target.kind === 'builtInHero') ?? actors[0];
        if (desc) {
          runtime = instantiateStudioActor(desc, project, level, customAssets, {
            weapon: 'none',
            shield: false,
            showTelegraph: false,
          });
        }
        if (!runtime) {
          const heroRig = buildHeroModel(project.heroBody, project.heroColors);
          applyVisualStyleToObject(heroRig.group, style);
          st.heroRig = heroRig;
          finalizeGroup(heroRig.group);
        }
      }

      if (runtime) {
        st.actorRuntime = runtime;
        st.heroRig = runtime.heroRig ?? null;
        if (
          runtime.descriptor.target.kind === 'customAsset' ||
          runtime.descriptor.target.kind === 'standardHumanoid'
        ) {
          runtime.customEquipmentHandles = attachEquipmentToCustomModel(runtime.instance, style);
          st.heroHandles = runtime.customEquipmentHandles;
        }
        applyVisualStyleToObject(runtime.instance.group, style);
        finalizeGroup(runtime.instance.group);
      }
    } else if (selectedEntity) {
      if (isObjectEntityKind(selectedEntity)) {
        let objMesh: THREE.Object3D | null = null;
        if (selectedEntity.customAssetId) {
          const cached = getCachedAssetSync(selectedEntity.customAssetId);
          if (!cached) {
            void loadCustomAssetToCache(
              selectedEntity.customAssetId,
              boundEntityAsset?.category ?? 'prop'
            ).then((ok) => {
              if (!cancelled && ok) setAssetLoadTick((n) => n + 1);
            });
          } else {
            const inst = instantiateCustomModel(
              selectedEntity.customAssetId,
              boundEntityAsset ?? undefined,
              { scaleAdjust: 1, offsetY: 0, visualStyle: style }
            );
            if (inst) {
              objMesh = inst.group;
              objectMixer = inst.mixer;
            }
          }
        }
        if (!objMesh) {
          objMesh = buildEntityMesh({ ...selectedEntity, scale: 1, rotation: 0 });
        }
        applyVisualStyleToObject(objMesh, style);
        const strokes =
          selectedEntity.vertexPaintStrokes && selectedEntity.vertexPaintStrokes.length > 0
            ? selectedEntity.vertexPaintStrokes
            : boundEntityAsset?.vertexPaintStrokes;
        if (strokes && strokes.length > 0) {
          applyVertexPaintStrokesToObject(objMesh, strokes);
        }

        objectPivot = new THREE.Group();
        objectMeshDetect(objMesh, (part, kind) => {
          if (kind === 'chestLid') chestLidMesh = part;
          else if (kind === 'doorLeaf') doorLeafMesh = part;
          else if (kind === 'floatSpin') floatSpinMeshes.push(part);
          else if (kind === 'sawBlade') sawBladeMeshes.push(part);
        });

        const bbox = new THREE.Box3().setFromObject(objMesh);
        const center = new THREE.Vector3();
        bbox.getCenter(center);
        objMesh.position.x -= center.x;
        objMesh.position.z -= center.z;
        objMesh.position.y -= bbox.min.y;
        objectPivot.add(objMesh);
        finalizeGroup(objectPivot);
      } else {
        // Entity Character or Creature
        if (selectedEntity.customAssetId && !getCachedAssetSync(selectedEntity.customAssetId)) {
          void loadCustomAssetToCache(selectedEntity.customAssetId, 'character').then((ok) => {
            if (!cancelled && ok) setAssetLoadTick((n) => n + 1);
          });
        }
        const matched = actors.find((a) => a.entityId === selectedEntity.id);
        if (matched) {
          runtime = instantiateStudioActor(matched, project, level, customAssets, {
            weapon: 'none',
            shield: false,
            showTelegraph: false,
          });
        }
        if (!runtime) {
          if (shouldUseFloatingIslandHumanoidForEntity(selectedEntity, level, project)) {
            const inst = instantiateFloatingIslandHumanoidEntity(selectedEntity, customAssets, {
              scaleAdjust: 1,
              offsetY: 0,
              visualStyle: style,
            });
            runtime = {
              instance: inst,
              descriptor: {
                id: selectedEntity.id,
                label: selectedEntity.name,
                subtitle: 'Cast',
                category: selectedEntity.kind === 'baddie' ? 'enemy' : 'npc',
                archetype: 'humanoid',
                target:
                  selectedEntity.kind === 'baddie'
                    ? {
                        kind: 'proceduralBaddie',
                        variant: selectedEntity.isBoss ? 'boss' : 'ground',
                        entityId: selectedEntity.id,
                        category: 'enemy',
                        label: selectedEntity.name,
                      }
                    : {
                        kind: 'proceduralNpc',
                        entityId: selectedEntity.id,
                        category: 'npc',
                        label: selectedEntity.name,
                      },
              },
              archetype: 'humanoid',
              category: selectedEntity.kind === 'baddie' ? 'enemy' : 'npc',
              hipsHeightRef: 0.9,
              boundsCenter: new THREE.Vector3(0, 0.85, 0),
              boundsSize: new THREE.Vector3(0.8, 1.7, 0.6),
              radius: 0.85,
              customAnimations: [],
              defaultSlotPresets: {},
            };
          }
        }
        if (runtime) {
          const strokes =
            selectedEntity.vertexPaintStrokes && selectedEntity.vertexPaintStrokes.length > 0
              ? selectedEntity.vertexPaintStrokes
              : boundEntityAsset?.vertexPaintStrokes;
          if (strokes && strokes.length > 0) {
            applyVertexPaintStrokesToObject(runtime.instance.group, strokes);
          }
          if (
            runtime.descriptor.target.kind === 'customAsset' ||
            runtime.descriptor.target.kind === 'standardHumanoid'
          ) {
            runtime.customEquipmentHandles = attachEquipmentToCustomModel(runtime.instance, style);
            st.heroHandles = runtime.customEquipmentHandles;
          }
          st.actorRuntime = runtime;
          st.heroRig = runtime.heroRig ?? null;
          st.baddieRig = runtime.baddieRig ?? null;
          st.quadrupedRig = runtime.quadrupedRig ?? null;
          applyVisualStyleToObject(runtime.instance.group, style);
          finalizeGroup(runtime.instance.group);
        } else {
          const built = buildEntityMesh({ ...selectedEntity, scale: 1, rotation: 0 });
          applyVisualStyleToObject(built, style);
          const qRig = built.userData.quadrupedRig as QuadrupedMonsterRig | undefined;
          st.quadrupedRig = qRig ?? null;
          finalizeGroup(built);
        }
      }
    }

    let elapsed = 0;
    let quadWalkCycle = 0;

    st.customUpdater = (dt) => {
      elapsed += dt;
      motionElapsedRef.current += dt;
      const slot = activeSlotRef.current || 'idle';
      const presetOverrideId = activePresetIdRef.current;

      if (objectMixer) objectMixer.update(dt);

      // 1. Dynamic Objects (Chests, Doors, Spinning Traps, Crystals)
      if (objectPivot) {
        const isActing = slot !== 'idle';
        for (const sm of floatSpinMeshes) sm.rotation.y += dt * 2.1;
        if (chestLidMesh) {
          chestLidMesh.rotation.x = THREE.MathUtils.damp(
            chestLidMesh.rotation.x,
            isActing ? -Math.PI * 0.45 : 0,
            7,
            dt
          );
        }
        if (doorLeafMesh) {
          doorLeafMesh.rotation.y = THREE.MathUtils.damp(
            doorLeafMesh.rotation.y,
            isActing ? Math.PI * 0.48 : 0,
            6,
            dt
          );
        }
        for (const blade of sawBladeMeshes) {
          blade.rotation.z += (isActing ? 22 : 6) * dt;
        }
        if (isActing) {
          const hop = Math.abs(Math.sin(motionElapsedRef.current * 7)) * 0.08;
          objectPivot.position.y = hop;
          objectPivot.rotation.y = Math.sin(motionElapsedRef.current * 5) * 0.14;
          if (!auditionLoopRef.current && motionElapsedRef.current > 1.8 && !endedNotifiedRef.current) {
            endedNotifiedRef.current = true;
            onEndedRef.current?.();
          }
        } else {
          objectPivot.position.y = THREE.MathUtils.damp(objectPivot.position.y, 0, 8, dt);
          objectPivot.rotation.y = THREE.MathUtils.damp(objectPivot.rotation.y, 0, 8, dt);
        }
        return;
      }

      // 2. Quadruped fallback without proceduralRig wrapper
      if (!st.actorRuntime && st.quadrupedRig) {
        const mode =
          slot === 'fly' || st.quadrupedRig.canFly
            ? 'fly'
            : slot === 'run' || slot === 'attack' || slot === 'fireBreath'
            ? 'run'
            : slot === 'walk'
            ? 'walk'
            : 'idle';
        quadWalkCycle += dt * (mode === 'run' ? 8.5 : mode === 'walk' ? 4.8 : 2.2);
        animateQuadrupedMonster(st.quadrupedRig, dt, elapsed, quadWalkCycle, mode === 'idle' ? 0.12 : 0.65, mode);
        return;
      }

      // 3. Universal Studio Actor Runtime
      const activeRuntime = st.actorRuntime;
      if (activeRuntime) {
        // Explicit custom preset preview if chosen
        let explicitPreset: CustomMotionPreset | null = null;
        if (presetOverrideId) {
          explicitPreset =
            activeRuntime.customAnimations.find((p) => p.id === presetOverrideId) ??
            resolveMotionPresetForRuntime({
              slot,
              customAnimName: presetOverrideId,
              actorCategory: activeRuntime.category,
              project,
              entity: selectedEntity,
              monsterBp: activeRuntime.monsterBlueprint,
            });
        }

        if (explicitPreset && explicitPreset.keyframes.length > 0) {
          const dur = Math.max(0.25, explicitPreset.duration);
          const rawT = motionElapsedRef.current / dur;
          const timeNorm = auditionLoopRef.current ? rawT % 1 : Math.min(1, rawT);
          activeRuntime.instance.setTestOverride({
            kind: 'presetPreview',
            preset: explicitPreset,
            timeNorm,
            playing: true,
          });
          if (!auditionLoopRef.current && rawT >= 1.05 && !endedNotifiedRef.current) {
            endedNotifiedRef.current = true;
            activeRuntime.instance.setTestOverride(null);
            onEndedRef.current?.();
          }
        } else {
          activeRuntime.instance.setTestOverride(null);
          activeRuntime.instance.setAction(slot);
          if (
            !auditionLoopRef.current &&
            slot !== 'idle' &&
            motionElapsedRef.current >= 2.1 &&
            !endedNotifiedRef.current
          ) {
            endedNotifiedRef.current = true;
            onEndedRef.current?.();
          }
        }

        activeRuntime.instance.update(dt, effectiveTarget === 'hero' ? project.heroAnimSpeed ?? 1 : 1);
      }
    };
    setActorBuildTick((n) => n + 1);

    return () => {
      cancelled = true;
    };
  }, [
    effectiveTarget,
    project.heroBody,
    project.heroColors,
    project.heroCustomAssetId,
    project.heroName,
    project.heroMotionSlots,
    project.npcMotionSlots,
    project.buddyMotionSlots,
    project.baddieMotionSlots,
    project.customMotionLibrary,
    level.id,
    level.visualStyle,
    customAssets,
    defaultCharPresetsVersion,
    assetLoadTick,
    boundHeroAsset,
    boundEntityAsset,
    selectedEntity?.id,
    selectedEntity?.name,
    selectedEntity?.kind,
    selectedEntity?.styleTint,
    selectedEntity?.customAssetId,
    selectedEntity?.creatureType,
    selectedEntity?.buildingBlock,
    selectedEntity?.mechTemplate,
    selectedEntity?.canopyTree,
    selectedEntity?.monsterConfig,
    selectedEntity?.vertexPaintStrokes,
    selectedEntity?.motionSlotOverrides,
    selectedEntity?.motionCustomAnimations,
  ]);

  // Fast live World Scale & Ground Height Y sync
  useEffect(() => {
    const st = stageRef.current;
    if (!st) return;

    let appliedScale = 1;
    let appliedY = 0;

    if (effectiveTarget === 'hero') {
      appliedScale = Math.max(0.25, Math.min(3.5, project.heroModelScale ?? 1));
      appliedY = project.heroModelOffsetY ?? 0;
    } else if (selectedEntity) {
      if (selectedEntity.customAssetId) {
        appliedScale = Math.max(
          0.25,
          Math.min(4.0, (selectedEntity.modelScaleAdjust ?? 1) * (selectedEntity.scale ?? 1))
        );
        appliedY = selectedEntity.modelOffsetY ?? 0;
      } else {
        appliedScale = Math.max(0.25, Math.min(3.5, selectedEntity.scale ?? 1));
        appliedY = 0;
      }
    }

    st.charHolder.scale.setScalar(appliedScale);
    st.charHolder.position.y = appliedY;
    st.charHolder.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(st.charHolder);
    if (!box.isEmpty()) {
      setMeasuredHeight(Number(Math.max(0.25, box.max.y - box.min.y).toFixed(2)));
    }
  }, [
    effectiveTarget,
    project.heroModelScale,
    project.heroModelOffsetY,
    selectedEntity?.id,
    selectedEntity?.customAssetId,
    selectedEntity?.scale,
    selectedEntity?.modelScaleAdjust,
    selectedEntity?.modelOffsetY,
  ]);

  // Live auto-fitted Cast Dressing Room Wardrobe sync
  useEffect(() => {
    const st = stageRef.current;
    if (!st) return;

    wardrobeHandleRef.current?.dispose();
    wardrobeHandleRef.current = null;

    if (effectiveTarget === 'entity' && selectedEntity && isObjectEntityKind(selectedEntity)) {
      return;
    }

    const activeWardrobe =
      effectiveTarget === 'hero' ? project.heroWardrobe : selectedEntity?.wardrobe;
    if (!activeWardrobe) return;
    const hasEntries = Object.values(activeWardrobe).some(Boolean);
    if (!hasEntries) return;

    for (const entry of Object.values(activeWardrobe)) {
      if (entry?.customAssetId && entry.source !== 'library') {
        const assetMeta = customAssets.find((a) => a.id === entry.customAssetId);
        const hasProceduralRecipe = Boolean(
          assetMeta?.objectRecipe?.garmentConfig ||
            assetMeta?.garmentConfig ||
            assetMeta?.objectRecipe?.parts?.length
        );
        if (!hasProceduralRecipe && !getCachedAssetSync(entry.customAssetId)) {
          void loadCustomAssetToCache(entry.customAssetId, assetMeta?.category ?? 'prop').then(
            (ok) => {
              if (ok) setAssetLoadTick((n) => n + 1);
            }
          );
        }
      }
    }

    const targetRoot =
      st.actorRuntime?.instance.group ??
      st.heroRig?.group ??
      st.baddieRig?.bodyPivot ??
      st.charHolder.children[0] ??
      null;
    if (!targetRoot) return;

    const style: VisualStyleId = level.visualStyle ?? 'painterlyPBR';
    const handle = mountWardrobeOnTarget({
      targetRoot,
      customInstance: st.actorRuntime?.instance ?? null,
      wardrobe: activeWardrobe,
      customAssets,
    });
    for (const node of handle.mountedNodes) {
      node.traverse((ch) => {
        if ((ch as THREE.Mesh).isMesh) {
          ch.castShadow = true;
          ch.receiveShadow = true;
        }
      });
      applyVisualStyleToObject(node, style);
    }
    wardrobeHandleRef.current = handle;

    st.charHolder.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(st.charHolder);
    if (!box.isEmpty()) {
      setMeasuredHeight(Number(Math.max(0.25, box.max.y - box.min.y).toFixed(2)));
    }
  }, [
    actorBuildTick,
    effectiveTarget,
    project.heroWardrobe,
    project.heroModelScale,
    project.heroModelOffsetY,
    selectedEntity?.id,
    selectedEntity?.wardrobe,
    selectedEntity?.scale,
    selectedEntity?.modelScaleAdjust,
    selectedEntity?.modelOffsetY,
    customAssets,
    level.visualStyle,
    assetLoadTick,
  ]);

  // Live Paper Doll worn gear + Auditioned Motion Prop & Grip Placement sync
  useEffect(() => {
    const st = stageRef.current;
    if (!st) return;

    const eq = equipmentOverride ?? project.startingEquipment;
    const auditionItem = auditionPropItemId ? itemById.get(auditionPropItemId) ?? null : null;
    const heldItem =
      auditionItem ??
      (effectiveTarget === 'hero' && eq?.heldItemId ? itemById.get(eq.heldItemId) ?? null : null);
    const offhandDef =
      effectiveTarget === 'hero' && eq?.offhandItemId ? itemById.get(eq.offhandItemId) ?? null : null;
    const headDef =
      effectiveTarget === 'hero' && eq?.headItemId ? itemById.get(eq.headItemId) ?? null : null;
    const bodyDef =
      effectiveTarget === 'hero' && eq?.bodyItemId ? itemById.get(eq.bodyItemId) ?? null : null;
    const accDef =
      effectiveTarget === 'hero' && eq?.accessoryItemId ? itemById.get(eq.accessoryItemId) ?? null : null;

    const style: VisualStyleId = level.visualStyle ?? 'painterlyPBR';
    const customGlbNeedsAssetLoad =
      heldItem?.customAssetId && !getCachedAssetSync(heldItem.customAssetId);
    if (customGlbNeedsAssetLoad && heldItem?.customAssetId) {
      void loadCustomAssetToCache(heldItem.customAssetId, 'prop').then((ok) => {
        if (ok) setAssetLoadTick((n) => n + 1);
      });
    }

    const activeRuntime = st.actorRuntime;
    const needsEditableGripOverride = Boolean(
      auditionPropItemId &&
        (auditionPropGrip?.attachBodyPart ||
          auditionPropGrip?.position?.some((v) => Math.abs(v) > 0.001) ||
          auditionPropGrip?.rotationDeg?.some((v) => Math.abs(v) > 0.1) ||
          (auditionPropGrip?.scale !== undefined && Math.abs(auditionPropGrip.scale - 1) > 0.01))
    );

    if (activeRuntime && st.heroHandles && !needsEditableGripOverride) {
      if (activeRuntime.studioAttachedGroup) {
        disposeObject3D(activeRuntime.studioAttachedGroup);
        activeRuntime.studioAttachedGroup.removeFromParent();
        activeRuntime.studioAttachedGroup = null;
      }
      syncHeroEquipmentVisuals(st.heroHandles, {
        heldDef: heldItem,
        offhandDef,
        headDef,
        bodyDef,
        accDef,
        isSwimming: activeMotionSlot === 'swim',
        isAttacking: activeMotionSlot === 'attack' || activeMotionSlot === 'stab',
        isFishingActive:
          activeMotionSlot === 'fishing' ||
          activeMotionSlot === 'fishingCast' ||
          activeMotionSlot === 'fishingBite' ||
          activeMotionSlot === 'fishingReel',
        isBlocking: activeMotionSlot === 'block' || activeMotionSlot === 'parry',
        isRiding: activeMotionSlot === 'rideHorse',
        customAssets,
        visualStyle: style,
        motionPropPlacement: auditionPropGrip ?? undefined,
      });
      return;
    }

    if (activeRuntime) {
      // Custom grip placement OR native HeroRig
      applyStudioInventoryAttachment({
        runtime: activeRuntime,
        item: heldItem,
        customAssets,
        visualStyle: style,
        gripOverride: auditionPropGrip ?? undefined,
        forceEditablePivot: Boolean(auditionPropItemId),
      });

      // Also show Paper Doll worn slots on native heroRig if present
      if (effectiveTarget === 'hero' && st.heroRig) {
        if (st.heroRig.wearHeadHat) st.heroRig.wearHeadHat.visible = false;
        if (st.heroRig.wearHeadCrown) st.heroRig.wearHeadCrown.visible = false;
        if (st.heroRig.wearBodyCloak) st.heroRig.wearBodyCloak.visible = false;
        if (st.heroRig.wearAccessoryAmulet) st.heroRig.wearAccessoryAmulet.visible = false;
        if (headDef) {
          const isCrown = headDef.id === 'golden_crown' || /\bcrown\b/i.test(headDef.name);
          if (isCrown && st.heroRig.wearHeadCrown) st.heroRig.wearHeadCrown.visible = true;
          else if (st.heroRig.wearHeadHat) st.heroRig.wearHeadHat.visible = true;
        }
        if (bodyDef && st.heroRig.wearBodyCloak) {
          st.heroRig.wearBodyCloak.visible = true;
        }
        if (accDef && st.heroRig.wearAccessoryAmulet) {
          st.heroRig.wearAccessoryAmulet.visible = true;
        }
        if (offhandDef && st.heroRig.shield && heldItem?.handedness !== 'twoHand') {
          st.heroRig.shield.visible = true;
        }
      }
      return;
    }

    // Fallback when no StudioActorRuntime (pure HeroRig)
    if (st.heroRig) {
      if (st.heroRig.sword) st.heroRig.sword.visible = false;
      if (st.heroRig.axe) st.heroRig.axe.visible = false;
      if (st.heroRig.bow) st.heroRig.bow.visible = false;
      if (st.heroRig.fishingPole) st.heroRig.fishingPole.visible = false;
      if (st.heroRig.shield) st.heroRig.shield.visible = false;
      if (st.heroRig.wearHeadHat) st.heroRig.wearHeadHat.visible = false;
      if (st.heroRig.wearHeadCrown) st.heroRig.wearHeadCrown.visible = false;
      if (st.heroRig.wearBodyCloak) st.heroRig.wearBodyCloak.visible = false;
      if (st.heroRig.wearAccessoryAmulet) st.heroRig.wearAccessoryAmulet.visible = false;

      if (heldItem?.toolKind === 'sword' && st.heroRig.sword) st.heroRig.sword.visible = true;
      if (heldItem?.toolKind === 'axe' && st.heroRig.axe) st.heroRig.axe.visible = true;
      if (heldItem?.toolKind === 'bow' && st.heroRig.bow) st.heroRig.bow.visible = true;
      if (heldItem?.toolKind === 'fishingPole' && st.heroRig.fishingPole) {
        st.heroRig.fishingPole.visible = true;
      }
      if (offhandDef && st.heroRig.shield) st.heroRig.shield.visible = true;
      if (headDef && st.heroRig.wearHeadHat) st.heroRig.wearHeadHat.visible = true;
      if (bodyDef && st.heroRig.wearBodyCloak) st.heroRig.wearBodyCloak.visible = true;
      if (accDef && st.heroRig.wearAccessoryAmulet) st.heroRig.wearAccessoryAmulet.visible = true;
    }
  }, [
    effectiveTarget,
    auditionPropItemId,
    auditionPropGrip,
    equipmentOverride,
    project.startingEquipment,
    activeMotionSlot,
    itemById,
    customAssets,
    level.visualStyle,
    assetLoadTick,
  ]);

  const activeActorName =
    effectiveTarget === 'hero'
      ? project.heroName || 'Hero'
      : selectedEntity?.name || 'Cast Member';
  const bubbleStyle = useMemo(
    () =>
      resolveChatBubbleStyle(
        effectiveTarget === 'hero' ? project.heroChatBubble : selectedEntity?.chatBubble,
        effectiveTarget === 'hero' ? 'hero' : selectedEntity?.kind ?? 'npc'
      ),
    [effectiveTarget, project.heroChatBubble, selectedEntity]
  );

  return (
    <div className="relative w-full h-full overflow-hidden select-none">
      {/* Full-bleed WebGPU/WebGL Stage Canvas */}
      <div
        ref={containerRef}
        className="w-full h-full cursor-grab active:cursor-grabbing"
      />

      {/* Overhead Speech Bubble Rehearsal Cue (Live ChatBubbleView) */}
      {visibleBubbleText && (
        <div className="pointer-events-none absolute top-[18%] left-1/2 -translate-x-1/2 z-10 max-w-[300px] animate-in fade-in zoom-in-95 duration-200">
          <ChatBubbleView
            speaker={activeActorName}
            text={visibleBubbleText}
            style={bubbleStyle}
            kind={effectiveTarget === 'hero' ? 'hero' : selectedEntity?.kind ?? 'npc'}
            compact
          />
        </div>
      )}

      {/* Discrete Bottom-Left Stage Controls (Scale vs Tree toggle, Reset Camera, Height) */}
      <div className="pointer-events-none absolute bottom-4 left-4 flex flex-wrap items-center gap-2 z-10">
        {onToggleTreeCompare && (
          <button
            type="button"
            onClick={onToggleTreeCompare}
            className={`pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold transition-colors border ${
              showTreeCompare
                ? 'bg-[#F3C454] text-[#171C18] border-[#FDE68A]'
                : 'bg-[#0F2418]/85 text-[#D8F3E0] border-white/15 hover:bg-[#163322]'
            }`}
            title="Compare character height next to your world conifer tree"
          >
            <Trees size={13} />
            <span>{showTreeCompare ? `vs Conifer (${measuredTreeHeight.toFixed(1)}m)` : 'Compare Size'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setCamNonce((n) => n + 1)}
          className="pointer-events-auto inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[11px] font-bold bg-[#0F2418]/85 text-[#D8F3E0] border border-white/15 hover:bg-[#163322] transition-colors"
          title="Center camera on cast member"
        >
          <RotateCcw size={12} />
          <span className="tabular-nums">{measuredHeight.toFixed(1)}m</span>
        </button>
      </div>
    </div>
  );
};

function objectMeshDetect(
  obj: THREE.Object3D,
  cb: (part: THREE.Object3D, kind: 'chestLid' | 'doorLeaf' | 'floatSpin' | 'sawBlade') => void
) {
  obj.traverse((child) => {
    if (child.name === 'Chest_Lid' || child.userData.chestLid) cb(child, 'chestLid');
    if (child.userData.doorLeaf || child.name === 'DoorLeaf') cb(child, 'doorLeaf');
    if (child.userData.floatSpin) cb(child, 'floatSpin');
    if (
      child instanceof THREE.Mesh &&
      child.geometry instanceof THREE.CylinderGeometry &&
      child.name.toLowerCase().includes('blade')
    ) {
      cb(child, 'sawBlade');
    }
  });
}

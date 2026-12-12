import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { CustomAssetMeta, CustomClipSlot, GameLevel, GameProject, LevelEntity } from '../../types/maker';
import {
  createMakerRenderer,
  detectSoftwareGl,
  disposeObject3D,
  initMakerRenderer,
  setupSceneEnvironment,
} from '../../three/islandScene';
import {
  instantiateStudioActor,
  listStudioActors,
  type StudioActorRuntime,
} from '../../three/animation/universalMotionAdapter';
import { getCachedAssetSync, instantiateCustomModel, loadCustomAssetToCache } from '../../three/rendering/gltfAssetManager';
import { buildEntityMesh } from '../../three/proceduralModels';
import { forceReleaseRendererContext, isWebGPUFallbackAdapter } from '../../three/rendering/webglUtils';

export interface LogicCharacterViewport3DProps {
  project: GameProject;
  level: GameLevel;
  customAssets: CustomAssetMeta[];
  selectedEntity: LevelEntity | null;
  activeAction: 'idle' | 'wave' | 'chat' | 'sweep' | 'die' | 'knockdown' | 'hurt' | 'attack' | 'flee' | 'patrol' | 'dual';
  activeSlot?: CustomClipSlot;
  activePartnerSlot?: CustomClipSlot;
  speechText?: string;
}

export const LogicCharacterViewport3D: React.FC<LogicCharacterViewport3DProps> = ({
  project,
  level,
  customAssets,
  selectedEntity,
  activeAction,
  activeSlot,
  activePartnerSlot,
  speechText,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const activeActionRef = useRef(activeAction);
  activeActionRef.current = activeAction;
  const actionElapsedRef = useRef(0);

  const [assetLoadTick, setAssetLoadTick] = useState(0);
  const [rendererError, setRendererError] = useState<string | null>(null);

  const stageRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: ReturnType<typeof createMakerRenderer>;
    controls: OrbitControls;
    charGroup: THREE.Group;
    partnerGroup: THREE.Group;
    charRuntime: StudioActorRuntime | null;
    partnerRuntime: StudioActorRuntime | null;
    customUpdater: ((dt: number) => void) | null;
  } | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const width = Math.max(1, container.clientWidth || 640);
    const height = Math.max(1, container.clientHeight || 280);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0D1711');
    scene.fog = new THREE.Fog('#0D1711', 12, 32);

    const camera = new THREE.PerspectiveCamera(40, width / Math.max(1, height), 0.1, 50);
    camera.position.set(0, 1.8, 5.2);

    let renderer = createMakerRenderer(isSoftwareGl);
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftwareGl ? 1 : 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const createControls = (domEl: HTMLElement) => {
      domEl.style.touchAction = 'none';
      const c = new OrbitControls(camera, domEl);
      c.enableDamping = !isSoftwareGl;
      c.dampingFactor = 0.08;
      c.target.set(0, 0.9, 0);
      c.maxPolarAngle = Math.PI / 2 + 0.05;
      c.update();
      return c;
    };

    let controls = createControls(renderer.domElement);
    let envTex: THREE.Texture | null = null;

    // Lights
    const hemi = new THREE.HemisphereLight('#E2F0E5', '#1B2E20', 1.2);
    scene.add(hemi);

    const dir = new THREE.DirectionalLight('#FFF5E2', 1.6);
    dir.position.set(4, 7, 5);
    scene.add(dir);

    // Flat Ground Plane
    const groundGeo = new THREE.CylinderGeometry(4.5, 4.5, 0.2, 48);
    const groundMat = new THREE.MeshStandardMaterial({
      color: '#233827',
      roughness: 0.8,
      metalness: 0.1,
    });
    const groundMesh = new THREE.Mesh(groundGeo, groundMat);
    groundMesh.position.y = -0.1;
    scene.add(groundMesh);

    const gridRing = new THREE.Mesh(
      new THREE.RingGeometry(4.2, 4.3, 48),
      new THREE.MeshBasicMaterial({ color: '#365B43', side: THREE.DoubleSide })
    );
    gridRing.rotation.x = -Math.PI / 2;
    gridRing.position.y = 0.002;
    scene.add(gridRing);

    const charGroup = new THREE.Group();
    charGroup.position.set(-0.6, 0, 0);
    scene.add(charGroup);

    const partnerGroup = new THREE.Group();
    partnerGroup.position.set(0.9, 0, 0);
    scene.add(partnerGroup);

    const state = {
      scene,
      camera,
      renderer,
      controls,
      charGroup,
      partnerGroup,
      charRuntime: null as StudioActorRuntime | null,
      partnerRuntime: null as StudioActorRuntime | null,
      customUpdater: null as ((dt: number) => void) | null,
    };
    stageRef.current = state;

    let disposed = false;
    let animId = 0;
    let timerId = 0;
    let lastTime = performance.now();

    const animate = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      try {
        state.controls.update();
        state.customUpdater?.(dt);
        state.renderer.render(scene, camera);
      } catch {
        // Ignore transient draw error during resize/dispose
      }

      if (!disposed) {
        if (isSoftwareGl) {
          timerId = window.setTimeout(animate, 55);
        } else {
          animId = requestAnimationFrame(animate);
        }
      }
    };

    const switchToWebGLFallback = async (): Promise<boolean> => {
      if (disposed) return false;
      cancelAnimationFrame(animId);
      clearTimeout(timerId);
      controls.dispose();
      envTex?.dispose();
      envTex = null;
      try {
        renderer.dispose();
      } catch {
        // ignore
      }
      renderer = createMakerRenderer(isSoftwareGl, true);
      const w = Math.max(1, container.clientWidth || 640);
      const h = Math.max(1, container.clientHeight || 280);
      renderer.setSize(w, h);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftwareGl ? 1 : 2));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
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
      if (disposed) return;
      if (!ok) {
        setRendererError('3D preview unavailable in this browser context.');
        return;
      }
      setRendererError(null);
      if (!envTex) {
        try {
          envTex = setupSceneEnvironment(scene, renderer);
        } catch {
          // Proceed with direct lights if PMREM setup fails
        }
      }
      animate();
    })();

    const handleResize = () => {
      if (disposed || !container) return;
      const w = Math.max(1, container.clientWidth || 640);
      const h = Math.max(1, container.clientHeight || 280);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      state.renderer.setSize(w, h);
    };

    window.addEventListener('resize', handleResize);
    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleResize) : null;
    resizeObserver?.observe(container);

    return () => {
      disposed = true;
      stageRef.current = null;
      cancelAnimationFrame(animId);
      clearTimeout(timerId);
      resizeObserver?.disconnect();
      window.removeEventListener('resize', handleResize);
      state.controls.dispose();
      envTex?.dispose();
      forceReleaseRendererContext(state.renderer);
      try {
        state.renderer.dispose();
      } catch {
        // ignore
      }
      disposeObject3D(scene);
    };
  }, []);

  // Build / refresh Character, Creature, or Object when selectedEntity or project changes
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    while (stage.charGroup.children.length > 0) {
      const child = stage.charGroup.children[0];
      stage.charGroup.remove(child);
      disposeObject3D(child);
    }
    while (stage.partnerGroup.children.length > 0) {
      const child = stage.partnerGroup.children[0];
      stage.partnerGroup.remove(child);
      disposeObject3D(child);
    }
    stage.charRuntime = null;
    stage.partnerRuntime = null;

    let cancelled = false;

    // Helper: Identify whether selectedEntity should be rendered as an interactive object / prop
    const isObjectEntity = (ent: LevelEntity): boolean => {
      if (ent.mechTemplate || ent.buildingBlock || ent.platformerAddon) return true;
      if (ent.kind === 'hero' || ent.kind === 'npc' || ent.kind === 'baddie') {
        return false;
      }
      if (ent.creatureType || ent.monsterConfig || ent.isBuddy) {
        return false;
      }
      return true;
    };

    const actors = listStudioActors(project, level, customAssets);

    let charRuntime: StudioActorRuntime | null = null;
    let objectPivot: THREE.Group | null = null;
    let chestLidMesh: THREE.Object3D | null = null;
    let doorLeafMesh: THREE.Object3D | null = null;
    const floatSpinMeshes: THREE.Object3D[] = [];
    const sawBladeMeshes: THREE.Object3D[] = [];
    let objectMixer: THREE.AnimationMixer | null = null;

    if (selectedEntity && isObjectEntity(selectedEntity)) {
      // 1. RENDER INTERACTIVE OBJECT / PROP / MECHANISM / CHEST / DOOR
      let objectMesh: THREE.Object3D | null = null;

      if (selectedEntity.customAssetId) {
        const targetAssetId = selectedEntity.customAssetId;
        const meta = customAssets.find((a) => a.id === targetAssetId);
        const cached = getCachedAssetSync(targetAssetId);
        if (!cached) {
          void loadCustomAssetToCache(targetAssetId, meta?.category ?? 'prop').then((res) => {
            if (!cancelled && res) {
              setAssetLoadTick((t) => t + 1);
            }
          });
        } else {
          const inst = instantiateCustomModel(targetAssetId, meta, {
            scaleAdjust: selectedEntity.modelScaleAdjust ?? 1,
            offsetY: selectedEntity.modelOffsetY ?? 0,
          });
          if (inst) {
            objectMesh = inst.group;
            objectMixer = inst.mixer;
          }
        }
      }

      if (!objectMesh) {
        try {
          objectMesh = buildEntityMesh(selectedEntity);
        } catch (err) {
          console.warn('Failed to build entity mesh for logic viewport:', err);
        }
      }

      if (objectMesh) {
        objectPivot = new THREE.Group();
        objectPivot.name = 'LogicObjectPivot';

        // Detect dynamic mechanical parts (lids, doors, rotating saw blades, floating crystals)
        objectMesh.traverse((child) => {
          if (child.name === 'Chest_Lid' || child.userData.chestLid) {
            chestLidMesh = child;
          }
          if (child.userData.doorLeaf || child.name === 'DoorLeaf') {
            doorLeafMesh = child;
          }
          if (child.userData.floatSpin) {
            floatSpinMeshes.push(child);
          }
          if (
            child instanceof THREE.Mesh &&
            child.geometry instanceof THREE.CylinderGeometry &&
            child.name.toLowerCase().includes('blade')
          ) {
            sawBladeMeshes.push(child);
          }
        });

        // Compute object bounds to ground flush at y = 0 and auto-scale for viewable clarity
        const bbox = new THREE.Box3().setFromObject(objectMesh);
        const size = new THREE.Vector3();
        bbox.getSize(size);
        const center = new THREE.Vector3();
        bbox.getCenter(center);

        const maxDim = Math.max(size.x, size.y, size.z);
        let autoScale = 1;
        if (maxDim > 2.8) {
          autoScale = 2.2 / maxDim;
        } else if (maxDim < 0.35 && maxDim > 0.01) {
          autoScale = 0.9 / maxDim;
        }

        // Center horizontally and seat flush at y = 0
        objectMesh.position.x = -center.x;
        objectMesh.position.z = -center.z;
        objectMesh.position.y = -bbox.min.y;

        objectPivot.add(objectMesh);
        objectPivot.scale.setScalar(autoScale);

        stage.charGroup.position.set(-0.6, 0, 0);
        stage.charGroup.add(objectPivot);

        // Adjust partner mannequin distance so it never clips wide objects
        const partnerX = Math.max(0.85, (size.x * autoScale) * 0.5 + 0.65);
        stage.partnerGroup.position.set(partnerX, 0, 0);

        stage.controls.target.set(
          0,
          Math.min(1.2, Math.max(0.45, (size.y * autoScale) * 0.45)),
          0
        );
      }
    } else {
      // 2. RENDER CHARACTER OR CREATURE (HERO, TOWNSPERSON, BADDIE, MONSTER, BUDDY)
      const matchedActor = selectedEntity
        ? actors.find((d) => d.entityId === selectedEntity.id)
        : null;

      const charDescriptor = matchedActor ?? (selectedEntity ? null : actors[0]);

      if (charDescriptor) {
        if (charDescriptor.target.kind === 'customAsset') {
          const targetAssetId = charDescriptor.target.assetId;
          const assetMeta = customAssets.find((a) => a.id === targetAssetId);
          if (assetMeta && !getCachedAssetSync(targetAssetId)) {
            void loadCustomAssetToCache(targetAssetId, assetMeta.category).then((cached) => {
              if (!cancelled && cached) {
                setAssetLoadTick((t) => t + 1);
              }
            });
          }
        }

        try {
          charRuntime = instantiateStudioActor(
            charDescriptor,
            project,
            level,
            customAssets,
            { weapon: 'none', shield: false, showTelegraph: false }
          );
        } catch {
          charRuntime = null;
        }
      }

      // If actor runtime instantiation did not yield an instance, fall back to procedural buildEntityMesh
      if (!charRuntime && selectedEntity) {
        try {
          const fallbackMesh = buildEntityMesh(selectedEntity);
          const bbox = new THREE.Box3().setFromObject(fallbackMesh);
          const center = new THREE.Vector3();
          bbox.getCenter(center);
          fallbackMesh.position.x = -center.x;
          fallbackMesh.position.z = -center.z;
          fallbackMesh.position.y = -bbox.min.y;
          stage.charGroup.position.set(-0.6, 0, 0);
          stage.charGroup.add(fallbackMesh);
        } catch (err) {
          console.warn('Fallback mesh generation error:', err);
        }
      }

      if (charRuntime?.instance) {
        const obj3d =
          charRuntime.instance.group ?? (charRuntime.instance as unknown as THREE.Object3D);
        if (obj3d instanceof THREE.Object3D) {
          stage.charGroup.position.set(-0.6, 0, 0);
          stage.charGroup.add(obj3d);
          stage.charRuntime = charRuntime;
        }
      }
      stage.partnerGroup.position.set(0.85, 0, 0);
      stage.controls.target.set(0, 0.95, 0);
    }

    // 3. INSTANTIATE PARTNER MANNEQUIN
    const partnerDescriptor =
      actors.find((d) => d.target.category === 'hero' && d.id !== selectedEntity?.id) ??
      actors.find((d) => d.target.category === 'hero') ??
      actors[1] ??
      actors[0];

    let partnerRuntime: StudioActorRuntime | null = null;
    if (partnerDescriptor) {
      try {
        partnerRuntime = instantiateStudioActor(
          partnerDescriptor,
          project,
          level,
          customAssets,
          { weapon: 'none', shield: false, showTelegraph: false }
        );
      } catch {
        partnerRuntime = null;
      }
      if (partnerRuntime?.instance) {
        const obj3d =
          partnerRuntime.instance.group ?? (partnerRuntime.instance as unknown as THREE.Object3D);
        if (obj3d instanceof THREE.Object3D) {
          stage.partnerGroup.add(obj3d);
          stage.partnerRuntime = partnerRuntime;
          // Partner faces slightly inward toward the subject
          obj3d.rotation.y = -Math.PI * 0.45;
        }
      }
    }

    let elapsed = 0;
    stage.customUpdater = (dt) => {
      elapsed += dt;
      actionElapsedRef.current += dt;
      const actionElapsed = actionElapsedRef.current;
      const action = activeActionRef.current;
      const activeChar = stage.charRuntime;
      const activePartner = stage.partnerRuntime;

      // Update custom animation mixer if GLB object has clips
      objectMixer?.update(dt);

      // A. Dynamic Interactive Object Animations
      if (objectPivot) {
        for (const sm of floatSpinMeshes) {
          sm.rotation.y += dt * 2.2;
        }

        // Chest lid opening / closing
        if (chestLidMesh) {
          const targetLidRotX = action !== 'idle' ? -Math.PI * 0.45 : 0;
          chestLidMesh.rotation.x = THREE.MathUtils.damp(chestLidMesh.rotation.x, targetLidRotX, 7, dt);
        }

        // Door leaf swinging open / shut
        if (doorLeafMesh) {
          const targetDoorRotY = action !== 'idle' ? Math.PI * 0.48 : 0;
          doorLeafMesh.rotation.y = THREE.MathUtils.damp(doorLeafMesh.rotation.y, targetDoorRotY, 6, dt);
        }

        // Trap saw blades rotating
        for (const blade of sawBladeMeshes) {
          blade.rotation.z += (action !== 'idle' ? 24 : 6) * dt;
        }

        // Tactile hop & wobble reaction when logic flow rule triggers
        if (action !== 'idle') {
          const decay = Math.exp(-Math.min(3, actionElapsed) * 0.65);
          const hop = Math.abs(Math.sin(actionElapsed * 8)) * 0.09 * decay;
          const wobble = Math.sin(actionElapsed * 6) * 0.12 * decay;
          objectPivot.position.y = hop;
          objectPivot.rotation.y = wobble;
        } else {
          objectPivot.position.y = THREE.MathUtils.damp(objectPivot.position.y, 0, 8, dt);
          objectPivot.rotation.y = THREE.MathUtils.damp(objectPivot.rotation.y, 0, 8, dt);
        }
      }

      // B. Character / Creature Kinematics & Actions
      if (activeChar?.instance) {
        try {
          activeChar.instance.update(dt);
        } catch {
          // ignore animation update errors
        }
        const obj3d = activeChar.instance.group;
        if (obj3d instanceof THREE.Object3D) {
          if (action === 'wave') {
            obj3d.position.x = 0;
            obj3d.position.y = Math.sin(elapsed * 8) * 0.05;
            obj3d.rotation.y = 0.2;
            obj3d.position.z = 0;
            obj3d.rotation.x = 0;
            obj3d.rotation.z = 0;
          } else if (action === 'sweep') {
            obj3d.position.x = 0;
            obj3d.rotation.y = Math.sin(elapsed * 5) * 0.25;
            obj3d.position.y = 0;
            obj3d.position.z = 0;
            obj3d.rotation.x = 0;
            obj3d.rotation.z = 0;
          } else if (action === 'chat') {
            obj3d.position.x = 0;
            obj3d.position.z = Math.sin(elapsed * 3) * 0.08;
            obj3d.position.y = 0;
            obj3d.rotation.y = 0.35;
            obj3d.rotation.x = 0;
            obj3d.rotation.z = 0;
          } else if (action === 'flee') {
            obj3d.rotation.y = -Math.PI * 0.55;
            obj3d.position.x = -Math.min(3.4, actionElapsed * 2.4);
            obj3d.position.y = Math.abs(Math.sin(elapsed * 12)) * 0.08;
            obj3d.position.z = 0;
            obj3d.rotation.x = 0.08;
            obj3d.rotation.z = 0;
          } else if (action === 'patrol') {
            obj3d.position.x = Math.sin(elapsed * 1.5) * 0.7;
            obj3d.rotation.y = Math.cos(elapsed * 1.5) >= 0 ? Math.PI / 2 : -Math.PI / 2;
            obj3d.position.y = 0;
            obj3d.position.z = 0;
            obj3d.rotation.x = 0;
            obj3d.rotation.z = 0;
          } else if (action === 'die') {
            const fallT = Math.min(1, actionElapsed / 0.35);
            obj3d.position.x = 0;
            obj3d.position.y = -0.18 * fallT;
            obj3d.position.z = 0;
            obj3d.rotation.x = (Math.PI / 2.2) * fallT;
            obj3d.rotation.z = 0.3 * fallT;
          } else if (action === 'knockdown' || action === 'hurt') {
            obj3d.position.x = 0;
            obj3d.position.y = -0.1;
            obj3d.position.z = 0;
            obj3d.rotation.x = Math.PI / 4;
            obj3d.rotation.z = 0;
          } else if (action === 'dual') {
            const approachT = Math.min(1, actionElapsed / 0.4);
            obj3d.position.x = 0.68 * approachT;
            obj3d.position.y = Math.sin(elapsed * 4) * 0.02;
            obj3d.position.z = 0;
            obj3d.rotation.y = Math.PI * 0.5;
            obj3d.rotation.x = 0;
            obj3d.rotation.z = 0;
            activeChar.instance.setHeadLookTarget?.(0, 0.04, 1);
          } else if (action === 'attack') {
            obj3d.position.x = 0;
            obj3d.position.z = Math.sin(elapsed * 12) * 0.15;
            obj3d.position.y = 0;
            obj3d.rotation.x = 0;
            obj3d.rotation.z = 0;
          } else {
            obj3d.position.x = 0;
            obj3d.position.y = Math.sin(elapsed * 2) * 0.02;
            obj3d.rotation.y = 0.15;
            obj3d.position.z = 0;
            obj3d.rotation.x = 0;
            obj3d.rotation.z = 0;
            activeChar.instance.setHeadLookTarget?.(0, 0, 0);
          }
        }
      }

      // C. Partner Mannequin Actions & Head Tracking
      if (activePartner?.instance) {
        try {
          activePartner.instance.update(dt);
        } catch {
          // ignore
        }
        const partnerObj = activePartner.instance.group;
        if (partnerObj instanceof THREE.Object3D) {
          partnerObj.rotation.y = action === 'dual' ? -Math.PI * 0.5 : -0.38;
          activePartner.instance.setHeadLookTarget?.(-0.6, 0.25, 0);
        }
      }
    };

    return () => {
      cancelled = true;
    };
  }, [selectedEntity, project, level, customAssets, assetLoadTick]);

  // Apply animation slot smoothly when activeAction or activeSlot changes without tearing down 3D meshes
  useEffect(() => {
    actionElapsedRef.current = 0;
    const stage = stageRef.current;
    if (!stage?.charRuntime?.instance) return;
    const defaultSlot: CustomClipSlot =
      activeAction === 'wave'
        ? 'wave'
        : activeAction === 'chat'
        ? 'talk'
        : activeAction === 'sweep'
        ? 'sweep'
        : activeAction === 'flee'
        ? 'run'
        : activeAction === 'patrol'
        ? 'walk'
        : activeAction === 'die'
        ? 'die'
        : activeAction === 'knockdown'
        ? 'knockdown'
        : activeAction === 'hurt'
        ? 'hurt'
        : activeAction === 'attack'
        ? 'attack'
        : activeAction === 'dual'
        ? 'hug'
        : 'idle';
    const slot = activeSlot ?? defaultSlot;
    try {
      stage.charRuntime.instance.setAction(slot, 0.2);
      stage.partnerRuntime?.instance.setAction(
        activeAction === 'dual'
          ? activePartnerSlot ?? slot
          : activeAction === 'chat'
          ? 'listenNod'
          : 'idle',
        0.2
      );
    } catch {
      // ignore missing slot
    }
  }, [activeAction, activeSlot, activePartnerSlot]);

  return (
    <div className="w-full h-full relative overflow-hidden bg-[#0D1711]">
      <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {rendererError && (
        <div className="absolute inset-0 flex items-center justify-center p-4 text-center text-xs font-bold text-[#AFC3B4]">
          {rendererError}
        </div>
      )}

      {speechText && activeAction !== 'idle' && (
        <div className="absolute top-4 left-1/2 transform -translate-x-1/2 z-20 px-4 py-2 rounded-2xl bg-white dark:bg-[#1C2E22] border-2 border-[#365B43] shadow-xl text-xs font-bold text-slate-800 dark:text-white flex items-center gap-2 animate-bounce">
          <span className="text-[#F3C454]">💬</span>
          <span>{speechText}</span>
        </div>
      )}

      <div className="absolute bottom-3 left-3 z-10 px-3 py-1.5 rounded-xl bg-black/75 backdrop-blur-sm border border-[#365B43] text-[11px] font-bold text-[#AFC3B4] flex items-center gap-2 shadow-lg">
        <span className="text-white font-extrabold">{selectedEntity?.name ?? 'Character'}</span>
        <span className="text-[#365B43]">·</span>
        <span className="text-[#AFC3B4]">Action:</span>
        <span className="text-[#F3C454] uppercase tracking-wide">{activeSlot ?? activeAction}</span>
      </div>
    </div>
  );
};


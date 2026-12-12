import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { CustomMotionPreset } from '../../types/maker';
import {
  buildCharacterRigAndMesh,
  computeCharacterMakerRigSettings,
  createCharacterPresetDoc,
} from '../characterMakerBuilder';
import {
  createDefaultRigSettings,
  inspectModelSkeleton,
  ProceduralRigController,
} from './proceduralRigAnimator';
import { buildHeroModel, type HeroRig } from '../procedural/creaturesAndHero';
import { applyMotionPresetToHeroRigRuntime } from './universalMotionAdapter';

export const THUMB_FRAME_COUNT = 12;
export const THUMB_FRAME_SIZE = 120;

export interface MotionSpriteThumb {
  dataUrl: string;
  frameCount: number;
  frameSize: number;
}

const IDB_NAME = 'MakerMotionThumbSpritesV1';
const IDB_STORE = 'sprites';
const SPRITE_VERSION = 'v3';

const memoryCache = new Map<string, MotionSpriteThumb>();
const pendingPromises = new Map<string, Promise<MotionSpriteThumb | null>>();

function buildCacheKey(preset: CustomMotionPreset): string {
  const firstBoneCount = preset.keyframes[0] ? Object.keys(preset.keyframes[0].bones).length : 0;
  return `${SPRITE_VERSION}|${preset.id}|${preset.updatedAt}|${preset.slot}|${preset.keyframes.length}|${firstBoneCount}`;
}

function openThumbDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readIdbSprite(key: string): Promise<MotionSpriteThumb | null> {
  const db = await openThumbDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => {
        const val = req.result as MotionSpriteThumb | undefined;
        resolve(val && typeof val.dataUrl === 'string' ? val : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeIdbSprite(key: string, thumb: MotionSpriteThumb): Promise<void> {
  const db = await openThumbDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(thumb, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

interface SharedBakerRig {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  stageGroup: THREE.Group;
  rigController: ProceduralRigController | null;
  fallbackMannequin: HeroRig | null;
  fallbackBaseBodyY: number;
  stripCanvas: HTMLCanvasElement;
  stripCtx: CanvasRenderingContext2D;
  pmrem: THREE.PMREMGenerator;
  envRT: THREE.WebGLRenderTarget;
  contextLost: boolean;
}

let sharedBaker: SharedBakerRig | null = null;
let bakerFailed = false;

function ensureBaker(): SharedBakerRig | null {
  if (bakerFailed) return null;
  if (sharedBaker && !sharedBaker.contextLost) return sharedBaker;

  try {
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'default',
    });
    const gl = renderer.getContext();
    const rendererInfo = gl ? String(gl.getParameter(gl.RENDERER) ?? '') : '';
    const isSoftwareGl = /SwiftShader|llvmpipe|Software|ANGLE.*SwiftShader/i.test(rendererInfo);

    renderer.setPixelRatio(1);
    renderer.setSize(THUMB_FRAME_SIZE, THUMB_FRAME_SIZE, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setClearColor(0x000000, 0);

    const scene = new THREE.Scene();

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    roomEnv.dispose();

    // Warm three-point studio lighting so the Storybook Bear's brown fur, cream belly & limbs pop
    const hemi = new THREE.HemisphereLight(0xfff4e6, 0x3b4459, 0.95);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff5e4, isSoftwareGl ? 1.55 : 1.85);
    keyLight.position.set(2.4, 3.6, 3.0);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 1.15);
    rimLight.position.set(-2.3, 2.5, -2.5);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0xfde68a, 0.55);
    fillLight.position.set(-1.6, 1.2, 2.2);
    scene.add(fillLight);

    // Subtle studio floor turntable disc
    const floorMat = new THREE.MeshStandardMaterial({
      color: '#252B3B',
      roughness: 0.72,
      metalness: 0.08,
      transparent: true,
      opacity: 0.75,
    });
    const floorDisc = new THREE.Mesh(new THREE.CircleGeometry(0.85, 28), floorMat);
    floorDisc.rotation.x = -Math.PI / 2;
    floorDisc.position.y = 0.005;
    scene.add(floorDisc);

    const stageGroup = new THREE.Group();
    scene.add(stageGroup);

    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 25);
    let rigController: ProceduralRigController | null = null;
    let fallbackMannequin: HeroRig | null = null;
    let fallbackBaseBodyY = 0.85;

    try {
      // Build the articulated Storybook Bear character at crisp thumbnail resolution
      const bearDoc = createCharacterPresetDoc('storyBear');
      const builtBear = buildCharacterRigAndMesh(bearDoc, 30, false);

      // Keep charHolder at identity while ProceduralRigController captures character-space bone frames
      const charHolder = new THREE.Group();
      charHolder.add(builtBear.root);
      stageGroup.add(charHolder);
      stageGroup.updateMatrixWorld(true);

      const skelInfo = inspectModelSkeleton(builtBear.root);
      const baseDefaults = createDefaultRigSettings(skelInfo, false);
      const rigSettings = computeCharacterMakerRigSettings(bearDoc, baseDefaults, undefined, true);
      rigController = new ProceduralRigController(charHolder, builtBear.root, rigSettings);

      // Measure full standing bounds head-to-toe so the bear fills ~80% of the square thumbnail
      const bounds = new THREE.Box3().setFromObject(builtBear.root);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      bounds.getSize(size);
      bounds.getCenter(center);

      const standHeight = Math.max(1.25, size.y || 1.75);
      const standCenterY = Number.isFinite(center.y) ? center.y : standHeight * 0.5;
      const floorY = Number.isFinite(bounds.min.y) ? Math.min(0, bounds.min.y) : 0;
      floorDisc.position.y = floorY + 0.004;
      const discScale = THREE.MathUtils.clamp((size.x || 1.0) * 0.85, 0.75, 1.35);
      floorDisc.scale.set(discScale, discScale, 1);

      const halfFovRad = THREE.MathUtils.degToRad(camera.fov * 0.5);
      const visibleSpanY = standHeight / 0.78;
      const camDist = (visibleSpanY * 0.5) / Math.tan(halfFovRad);

      camera.position.set(standHeight * 0.08, standCenterY + standHeight * 0.07, camDist);
      camera.lookAt(0, standCenterY - standHeight * 0.02, 0);

      // Rotate the outer stageGroup for an expressive 3/4 view without disturbing charHolder's local axes
      stageGroup.rotation.y = 0.44;
      stageGroup.updateMatrixWorld(true);
    } catch {
      // Automatic fallback to procedural Explorer mannequin if Storybook Bear build fails
      stageGroup.clear();
      const mannequin = buildHeroModel('Explorer', {
        tunic: '#7C5CFF',
        cloak: '#4338CA',
        hair: '#1E293B',
        skin: '#E2E8F0',
      });
      if (mannequin.sword) mannequin.sword.visible = false;
      if (mannequin.shield) mannequin.shield.visible = false;
      if (mannequin.axe) mannequin.axe.visible = false;
      if (mannequin.bow) mannequin.bow.visible = false;
      if (mannequin.shovel) mannequin.shovel.visible = false;
      if (mannequin.rake) mannequin.rake.visible = false;
      if (mannequin.hoe) mannequin.hoe.visible = false;
      if (mannequin.broom) mannequin.broom.visible = false;
      if (mannequin.wateringCan) mannequin.wateringCan.visible = false;
      if (mannequin.fishingPole) mannequin.fishingPole.visible = false;
      if (mannequin.torch) mannequin.torch.visible = false;
      if (mannequin.heldGeneric) mannequin.heldGeneric.visible = false;

      fallbackBaseBodyY = mannequin.bodyPivot.position.y || 0.85;
      mannequin.group.rotation.y = 0.42;
      stageGroup.add(mannequin.group);
      fallbackMannequin = mannequin;

      camera.position.set(0.18, 1.02, 3.15);
      camera.lookAt(0, 0.8, 0);
    }

    const stripCanvas = document.createElement('canvas');
    stripCanvas.width = THUMB_FRAME_SIZE * THUMB_FRAME_COUNT;
    stripCanvas.height = THUMB_FRAME_SIZE;
    const stripCtx = stripCanvas.getContext('2d');
    if (!stripCtx) {
      renderer.dispose();
      envRT.dispose();
      pmrem.dispose();
      bakerFailed = true;
      return null;
    }

    const baker: SharedBakerRig = {
      renderer,
      scene,
      camera,
      stageGroup,
      rigController,
      fallbackMannequin,
      fallbackBaseBodyY,
      stripCanvas,
      stripCtx,
      pmrem,
      envRT,
      contextLost: false,
    };

    renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      baker.contextLost = true;
    });
    renderer.domElement.addEventListener('webglcontextrestored', () => {
      baker.contextLost = false;
    });

    sharedBaker = baker;
    return baker;
  } catch {
    bakerFailed = true;
    return null;
  }
}

function resetFallbackMannequinPose(rig: HeroRig, baseBodyY: number) {
  rig.bodyPivot.position.set(0, baseBodyY, 0);
  rig.bodyPivot.rotation.set(0, 0, 0);
  if (rig.spinePivot) rig.spinePivot.rotation.set(0, 0, 0);
  rig.head.rotation.set(0, 0, 0);
  rig.armL.rotation.set(0, 0, 0);
  rig.armR.rotation.set(0, 0, 0);
  if (rig.forearmL) rig.forearmL.rotation.set(0, 0, 0);
  if (rig.forearmR) rig.forearmR.rotation.set(0, 0, 0);
  rig.legL.rotation.set(0, 0, 0);
  rig.legR.rotation.set(0, 0, 0);
}

function bakeSpriteSynchronously(preset: CustomMotionPreset): MotionSpriteThumb | null {
  const baker = ensureBaker();
  if (!baker) return null;

  const {
    renderer,
    scene,
    camera,
    stageGroup,
    rigController,
    fallbackMannequin,
    fallbackBaseBodyY,
    stripCanvas,
    stripCtx,
  } = baker;
  stripCtx.clearRect(0, 0, stripCanvas.width, stripCanvas.height);

  for (let i = 0; i < THUMB_FRAME_COUNT; i++) {
    const tNorm =
      preset.loop
        ? i / THUMB_FRAME_COUNT
        : THUMB_FRAME_COUNT > 1
        ? i / (THUMB_FRAME_COUNT - 1)
        : 0;

    if (rigController) {
      rigController.applyCustomPresetAtTime(preset, tNorm, false);
      stageGroup.updateMatrixWorld(true);
    } else if (fallbackMannequin) {
      resetFallbackMannequinPose(fallbackMannequin, fallbackBaseBodyY);
      applyMotionPresetToHeroRigRuntime(
        fallbackMannequin,
        preset,
        tNorm,
        1,
        false,
        fallbackBaseBodyY
      );
      fallbackMannequin.group.updateMatrixWorld(true);
    }

    renderer.render(scene, camera);
    stripCtx.drawImage(
      renderer.domElement,
      i * THUMB_FRAME_SIZE,
      0,
      THUMB_FRAME_SIZE,
      THUMB_FRAME_SIZE
    );
  }

  let dataUrl = '';
  try {
    dataUrl = stripCanvas.toDataURL('image/webp', 0.82);
    if (!dataUrl.startsWith('data:image/webp')) {
      dataUrl = stripCanvas.toDataURL('image/png');
    }
  } catch {
    dataUrl = stripCanvas.toDataURL('image/png');
  }

  return {
    dataUrl,
    frameCount: THUMB_FRAME_COUNT,
    frameSize: THUMB_FRAME_SIZE,
  };
}

// Serialized async render queue so baking 50+ thumbnails never stalls the 60fps UI
interface BakeQueueJob {
  key: string;
  preset: CustomMotionPreset;
  resolve: (thumb: MotionSpriteThumb | null) => void;
}

const bakeQueue: BakeQueueJob[] = [];
let queueDraining = false;

function drainBakeQueue() {
  if (queueDraining) return;
  queueDraining = true;

  const step = () => {
    const job = bakeQueue.shift();
    if (!job) {
      queueDraining = false;
      return;
    }

    const baked = bakeSpriteSynchronously(job.preset);
    if (baked) {
      memoryCache.set(job.key, baked);
      void writeIdbSprite(job.key, baked);
    }
    job.resolve(baked);

    if (bakeQueue.length > 0) {
      if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(() => window.setTimeout(step, 8));
      } else {
        setTimeout(step, 16);
      }
    } else {
      queueDraining = false;
    }
  };

  if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
    window.requestAnimationFrame(step);
  } else {
    setTimeout(step, 0);
  }
}

export function getCachedMotionThumbnailSprite(
  preset: CustomMotionPreset
): MotionSpriteThumb | null {
  return memoryCache.get(buildCacheKey(preset)) ?? null;
}

/**
 * Returns a 12-frame animated sprite strip for any CustomMotionPreset.
 * Checks memory -> IndexedDB -> offscreen WebGL baker queue (zero GPU context churn).
 */
export function requestMotionThumbnailSprite(
  preset: CustomMotionPreset
): Promise<MotionSpriteThumb | null> {
  const key = buildCacheKey(preset);
  const mem = memoryCache.get(key);
  if (mem) return Promise.resolve(mem);

  const existing = pendingPromises.get(key);
  if (existing) return existing;

  const promise = (async () => {
    try {
      const fromIdb = await readIdbSprite(key);
      if (fromIdb) {
        memoryCache.set(key, fromIdb);
        return fromIdb;
      }
      return await new Promise<MotionSpriteThumb | null>((resolve) => {
        bakeQueue.push({ key, preset, resolve });
        drainBakeQueue();
      });
    } finally {
      pendingPromises.delete(key);
    }
  })();

  pendingPromises.set(key, promise);
  return promise;
}

export function invalidateMotionThumbnailCache(presetId?: string) {
  if (!presetId) {
    memoryCache.clear();
    return;
  }
  for (const k of Array.from(memoryCache.keys())) {
    if (k.includes(`|${presetId}|`)) {
      memoryCache.delete(k);
    }
  }
}

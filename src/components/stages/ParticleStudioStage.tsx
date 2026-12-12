import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  Check,
  Compass,
  Copy,
  Eye,
  EyeOff,
  Flame,
  Layers,
  MapPin,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react';
import type { MakerStore } from '../../store/useMakerStore';
import type {
  FxEmitterConfig,
  FxEmitterPresetId,
  FxEmitterSocket,
} from '../../types/maker';
import {
  BUILTIN_FX_EFFECT_LIBRARY,
  createCustomFxTemplateFromLayers,
  FX_ICON_BY_PRESET,
  FX_LIBRARY_UPDATED_EVENT,
  loadCustomFxTemplates,
  resolveStudioCategory,
  saveCustomFxTemplates,
  VFX_STUDIO_CATEGORY_LABELS,
  type FxLibraryLayer,
  type FxLibraryTemplate,
  type VfxStagePropType,
  type VfxStudioCategory,
} from '../../data/fxEffectLibrary';
import {
  createDefaultFxEmitterConfig,
  FX_EMITTER_PRESETS,
  getFxPresetMeta,
} from '../../data/fxEmitterPresets';
import {
  createMakerRenderer,
  detectSoftwareGl,
  disposeObject3D,
  initMakerRenderer,
} from '../../three/islandScene';
import { forceReleaseRendererContext } from '../../three/rendering/webglUtils';
import { FxEmitterRuntime } from '../../three/rendering/fxEmitterRuntime';
import {
  buildCharacterRigAndMesh,
  createCharacterPresetDoc,
} from '../../three/characterMakerBuilder';
import { buildStudioRidingHorseMesh } from '../../three/procedural/rpgBuildings';
import { WorldBuilderToolArtwork } from '../play/WorldBuilderToolArtwork';

type StageMoodId = 'day' | 'twilight' | 'night' | 'obsidian';

const STAGE_MOODS: Record<
  StageMoodId,
  {
    label: string;
    skyHex: string;
    fogHex: string;
    hemiSky: string;
    hemiGround: string;
    hemiIntensity: number;
    sunColor: string;
    sunIntensity: number;
    plinthColor: string;
    ringColor: string;
  }
> = {
  day: {
    label: 'Day Meadow',
    skyHex: '#88BCE8',
    fogHex: '#A5CBEB',
    hemiSky: '#CFE8FF',
    hemiGround: '#547342',
    hemiIntensity: 0.92,
    sunColor: '#FFF5DD',
    sunIntensity: 1.55,
    plinthColor: '#4B6B3B',
    ringColor: '#6C9456',
  },
  twilight: {
    label: 'Twilight Dusk',
    skyHex: '#1D2542',
    fogHex: '#252E52',
    hemiSky: '#7D92D8',
    hemiGround: '#242B3D',
    hemiIntensity: 0.72,
    sunColor: '#FDBA74',
    sunIntensity: 1.1,
    plinthColor: '#2B3242',
    ringColor: '#485675',
  },
  night: {
    label: 'Night Sky',
    skyHex: '#070B18',
    fogHex: '#0A1024',
    hemiSky: '#435E9E',
    hemiGround: '#111622',
    hemiIntensity: 0.45,
    sunColor: '#93C5FD',
    sunIntensity: 0.78,
    plinthColor: '#192130',
    ringColor: '#31415E',
  },
  obsidian: {
    label: 'Dark Studio',
    skyHex: '#12151C',
    fogHex: '#12151C',
    hemiSky: '#9CA3AF',
    hemiGround: '#1F242D',
    hemiIntensity: 0.65,
    sunColor: '#F8FAFC',
    sunIntensity: 1.15,
    plinthColor: '#1B2029',
    ringColor: '#333C4D',
  },
};

const STAGE_PROP_LABELS: Record<VfxStagePropType, string> = {
  wizardHand: 'Wizard Cast (Right Palm)',
  horseGallop: 'Galloping Horse Hooves',
  coffeeMug: 'Ceramic Coffee Mug',
  beehive: 'Hanging Straw Beehive',
  waterPond: 'Stone Pond & Basin',
  swordClash: 'Crossed Steel Blades',
  openMeadow: 'Open Studio Plinth',
};

const SOCKET_LABELS: Record<FxEmitterSocket, string> = {
  none: 'World Origin',
  rightPalm: 'Right Palm',
  leftPalm: 'Left Palm',
  weaponTip: 'Weapon / Focus Tip',
  head: 'Head / Rim',
  feet: 'Feet / Hooves',
  ground: 'Ground Floor',
};

const CATEGORY_ORDER: VfxStudioCategory[] = [
  'all',
  'elemental',
  'living',
  'flora',
  'magic',
  'sky',
  'combat',
  'saved',
];

function suggestMoodForTemplate(tpl: FxLibraryTemplate): StageMoodId {
  const cat = resolveStudioCategory(tpl);
  const text = `${tpl.id} ${tpl.name} ${tpl.tags.join(' ')}`.toLowerCase();
  if (
    text.includes('star') ||
    text.includes('aurora') ||
    text.includes('meteor') ||
    text.includes('firefly') ||
    text.includes('haunted') ||
    text.includes('void')
  ) {
    return 'night';
  }
  if (cat === 'magic' || cat === 'combat' || text.includes('fire') || text.includes('spark')) {
    return 'twilight';
  }
  return 'day';
}

function suggestPropForTemplate(tpl: FxLibraryTemplate): VfxStagePropType {
  if (tpl.defaultStageProp) return tpl.defaultStageProp;
  const text = `${tpl.id} ${tpl.name} ${tpl.tags.join(' ')}`.toLowerCase();
  if (text.includes('coffee') || text.includes('kettle')) return 'coffeeMug';
  if (text.includes('horse') || text.includes('gallop')) return 'horseGallop';
  if (text.includes('bee') || text.includes('hive')) return 'beehive';
  if (text.includes('dragonfly') || text.includes('whirlpool') || text.includes('splash') || text.includes('waterfall')) {
    return 'waterPond';
  }
  if (text.includes('sword') || text.includes('combat') || text.includes('slash') || text.includes('impact')) {
    return 'swordClash';
  }
  if (resolveStudioCategory(tpl) === 'magic') return 'wizardHand';
  return 'openMeadow';
}

function cloneLayer(layer: FxLibraryLayer): FxLibraryLayer {
  return {
    nameSuffix: layer.nameSuffix,
    offset: layer.offset ? ([...layer.offset] as [number, number]) : undefined,
    scale: layer.scale ?? 1,
    config: {
      ...layer.config,
      targetOffset: [...layer.config.targetOffset] as [number, number, number],
    },
  };
}

function cloneTemplate(tpl: FxLibraryTemplate): FxLibraryTemplate {
  return {
    ...tpl,
    tags: [...tpl.tags],
    layers: tpl.layers.map(cloneLayer),
  };
}

function buildCoffeeMugProp(sockets: Record<FxEmitterSocket, THREE.Object3D>): THREE.Group {
  const grp = new THREE.Group();
  grp.name = 'StudioCoffeeMugProp';

  // Oiled oak coaster
  const coasterMat = new THREE.MeshStandardMaterial({ color: '#6E4728', roughness: 0.72, metalness: 0.05 });
  const coaster = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.04, 28), coasterMat);
  coaster.position.y = 0.02;
  grp.add(coaster);

  // Turned ceramic mug profile (outer & inner cup lip)
  const mugPts = [
    new THREE.Vector2(0.0, 0.04),
    new THREE.Vector2(0.19, 0.04),
    new THREE.Vector2(0.21, 0.08),
    new THREE.Vector2(0.22, 0.38),
    new THREE.Vector2(0.225, 0.42),
    new THREE.Vector2(0.198, 0.42),
    new THREE.Vector2(0.185, 0.10),
    new THREE.Vector2(0.0, 0.10),
  ];
  const mugMat = new THREE.MeshStandardMaterial({ color: '#F1EFEA', roughness: 0.25, metalness: 0.05 });
  const mug = new THREE.Mesh(new THREE.LatheGeometry(mugPts, 32), mugMat);
  grp.add(mug);

  // Warm gold lip band
  const goldMat = new THREE.MeshStandardMaterial({ color: '#D4A145', roughness: 0.28, metalness: 0.65 });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.212, 0.011, 10, 32), goldMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.415;
  grp.add(rim);

  // Curved handle
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.024, 12, 24, Math.PI), mugMat);
  handle.rotation.z = -Math.PI / 2;
  handle.position.set(0.215, 0.24, 0);
  grp.add(handle);

  // Rich espresso surface
  const coffeeMat = new THREE.MeshStandardMaterial({ color: '#382012', roughness: 0.12, metalness: 0.08 });
  const liquid = new THREE.Mesh(new THREE.CircleGeometry(0.192, 28), coffeeMat);
  liquid.rotation.x = -Math.PI / 2;
  liquid.position.y = 0.375;
  grp.add(liquid);

  const rimMarker = new THREE.Object3D();
  rimMarker.position.set(0, 0.4, 0);
  grp.add(rimMarker);
  sockets.rightPalm = rimMarker;
  sockets.weaponTip = rimMarker;
  sockets.head = rimMarker;

  return grp;
}

function buildBeehiveProp(sockets: Record<FxEmitterSocket, THREE.Object3D>): THREE.Group {
  const grp = new THREE.Group();
  grp.name = 'StudioBeehiveProp';

  // Sturdy oak post & hanging branch
  const woodMat = new THREE.MeshStandardMaterial({ color: '#5A3A22', roughness: 0.86, metalness: 0.02 });
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.115, 2.35, 12), woodMat);
  post.position.set(-0.75, 1.17, 0);
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 1.05, 10), woodMat);
  arm.rotation.z = Math.PI / 2;
  arm.position.set(-0.3, 2.15, 0);
  grp.add(post, arm);

  // Twine cord
  const cord = new THREE.Mesh(
    new THREE.CylinderGeometry(0.016, 0.016, 0.34, 8),
    new THREE.MeshStandardMaterial({ color: '#A38252', roughness: 0.9 })
  );
  cord.position.set(0, 1.98, 0);
  grp.add(cord);

  // Woven golden straw skep hive
  const skepPts = [
    new THREE.Vector2(0.0, 1.12),
    new THREE.Vector2(0.28, 1.12),
    new THREE.Vector2(0.36, 1.28),
    new THREE.Vector2(0.37, 1.44),
    new THREE.Vector2(0.32, 1.62),
    new THREE.Vector2(0.21, 1.77),
    new THREE.Vector2(0.09, 1.85),
    new THREE.Vector2(0.0, 1.86),
  ];
  const strawMat = new THREE.MeshStandardMaterial({ color: '#D8A24A', roughness: 0.78, metalness: 0.03 });
  const hive = new THREE.Mesh(new THREE.LatheGeometry(skepPts, 28), strawMat);
  grp.add(hive);

  // Woven horizontal ribs
  const ribMat = new THREE.MeshStandardMaterial({ color: '#B87E28', roughness: 0.8 });
  [1.22, 1.35, 1.48, 1.61, 1.73].forEach((ry, idx) => {
    const r = [0.33, 0.365, 0.355, 0.31, 0.22][idx] ?? 0.3;
    const rib = new THREE.Mesh(new THREE.TorusGeometry(r, 0.018, 8, 28), ribMat);
    rib.rotation.x = Math.PI / 2;
    rib.position.y = ry;
    grp.add(rib);
  });

  // Dark arched entrance
  const hole = new THREE.Mesh(
    new THREE.SphereGeometry(0.085, 12, 10),
    new THREE.MeshStandardMaterial({ color: '#1A1109', roughness: 0.95 })
  );
  hole.scale.set(0.85, 1.15, 0.5);
  hole.position.set(0, 1.28, 0.34);
  grp.add(hole);

  const hiveMarker = new THREE.Object3D();
  hiveMarker.position.set(0, 1.48, 0);
  grp.add(hiveMarker);
  sockets.head = hiveMarker;
  sockets.weaponTip = hiveMarker;

  return grp;
}

function buildWaterPondProp(sockets: Record<FxEmitterSocket, THREE.Object3D>): THREE.Group {
  const grp = new THREE.Group();
  grp.name = 'StudioWaterPondProp';

  const waterMat = new THREE.MeshStandardMaterial({
    color: '#0E7490',
    emissive: '#083344',
    emissiveIntensity: 0.32,
    roughness: 0.12,
    metalness: 0.35,
  });
  const waterDisc = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.75, 0.1, 36), waterMat);
  waterDisc.position.y = 0.06;
  grp.add(waterDisc);

  // Rim river stones
  const stoneMatA = new THREE.MeshStandardMaterial({ color: '#64748B', roughness: 0.85 });
  const stoneMatB = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.88 });
  const rockGeo = new THREE.DodecahedronGeometry(0.28, 1);
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const r = 1.72 + Math.sin(i * 2.1) * 0.1;
    const rock = new THREE.Mesh(rockGeo, i % 2 === 0 ? stoneMatA : stoneMatB);
    rock.position.set(Math.cos(a) * r, 0.12, Math.sin(a) * r);
    rock.scale.set(1.1 + (i % 3) * 0.2, 0.55 + (i % 2) * 0.25, 0.95);
    rock.rotation.y = a + i * 0.7;
    grp.add(rock);
  }

  const surfaceMarker = new THREE.Object3D();
  surfaceMarker.position.set(0, 0.14, 0);
  grp.add(surfaceMarker);
  sockets.ground = surfaceMarker;
  sockets.feet = surfaceMarker;

  return grp;
}

function buildSwordClashProp(sockets: Record<FxEmitterSocket, THREE.Object3D>): {
  group: THREE.Group;
  bladeA: THREE.Group;
  bladeB: THREE.Group;
} {
  const grp = new THREE.Group();
  grp.name = 'StudioSwordClashProp';

  const steelMat = new THREE.MeshStandardMaterial({ color: '#E2E8F0', roughness: 0.22, metalness: 0.88 });
  const guardMat = new THREE.MeshStandardMaterial({ color: '#D4A145', roughness: 0.32, metalness: 0.72 });
  const gripMat = new THREE.MeshStandardMaterial({ color: '#452617', roughness: 0.82 });

  const makeSword = () => {
    const sg = new THREE.Group();
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.3, 10), gripMat);
    grip.position.y = -0.58;
    const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 10), guardMat);
    pommel.position.y = -0.75;
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.036, 0.055), guardMat);
    guard.position.y = -0.43;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.072, 1.05, 0.02), steelMat);
    blade.position.y = 0.1;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.18, 4), steelMat);
    tip.rotation.y = Math.PI / 4;
    tip.position.y = 0.71;
    sg.add(grip, pommel, guard, blade, tip);
    return sg;
  };

  const bladeA = makeSword();
  bladeA.position.set(-0.34, 0.96, 0);
  bladeA.rotation.z = -0.58;

  const bladeB = makeSword();
  bladeB.position.set(0.34, 0.96, 0.02);
  bladeB.rotation.z = 0.58;

  grp.add(bladeA, bladeB);

  const clashMarker = new THREE.Object3D();
  clashMarker.position.set(0, 0.96, 0.01);
  grp.add(clashMarker);
  sockets.weaponTip = clashMarker;
  sockets.rightPalm = clashMarker;

  return { group: grp, bladeA, bladeB };
}

export const ParticleStudioStage: React.FC<{ store: MakerStore }> = ({ store }) => {
  const containerRef = useRef<HTMLDivElement>(null);

  const [customTemplates, setCustomTemplates] = useState<FxLibraryTemplate[]>(loadCustomFxTemplates);
  const [selectedCategory, setSelectedCategory] = useState<VfxStudioCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const allTemplates = useMemo(
    () => [...BUILTIN_FX_EFFECT_LIBRARY, ...customTemplates],
    [customTemplates]
  );

  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('fx_tpl_dragon_fire_breath');
  const [workingTemplate, setWorkingTemplate] = useState<FxLibraryTemplate>(() =>
    cloneTemplate(
      BUILTIN_FX_EFFECT_LIBRARY.find((t) => t.id === 'fx_tpl_dragon_fire_breath') ??
        BUILTIN_FX_EFFECT_LIBRARY[0]
    )
  );
  const [activeLayerIdx, setActiveLayerIdx] = useState<number>(0);
  const [layerVisibility, setLayerVisibility] = useState<boolean[]>([true, true]);

  const [stageMood, setStageMood] = useState<StageMoodId>('twilight');
  const [stageProp, setStageProp] = useState<VfxStagePropType>('wizardHand');
  const [userPinnedMood, setUserPinnedMood] = useState(false);
  const [userPinnedProp, setUserPinnedProp] = useState(false);
  const [showGizmo, setShowGizmo] = useState(true);
  const [paused, setPaused] = useState(false);
  const [customSaveName, setCustomSaveName] = useState('');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = window.setTimeout(() => setToastMsg(null), 2600);
    return () => window.clearTimeout(t);
  }, [toastMsg]);

  // Listen for custom library updates
  useEffect(() => {
    const sync = () => setCustomTemplates(loadCustomFxTemplates());
    window.addEventListener(FX_LIBRARY_UPDATED_EVENT, sync);
    return () => window.removeEventListener(FX_LIBRARY_UPDATED_EVENT, sync);
  }, []);

  // Safe active layer index + config
  const safeLayerIdx = Math.min(activeLayerIdx, Math.max(0, workingTemplate.layers.length - 1));
  const activeLayer: FxLibraryLayer =
    workingTemplate.layers[safeLayerIdx] ??
    workingTemplate.layers[0] ?? {
      nameSuffix: 'Core',
      scale: 1,
      config: createDefaultFxEmitterConfig('fire'),
    };
  const cfg = activeLayer.config;
  const presetMeta = useMemo(() => getFxPresetMeta(cfg.preset), [cfg.preset]);

  // Refs read inside animation / rebuild effects cleanly
  const workingTemplateRef = useRef(workingTemplate);
  workingTemplateRef.current = workingTemplate;
  const layerVisibilityRef = useRef(layerVisibility);
  layerVisibilityRef.current = layerVisibility;
  const stageMoodRef = useRef(stageMood);
  stageMoodRef.current = stageMood;
  const stagePropRef = useRef(stageProp);
  stagePropRef.current = stageProp;
  const showGizmoRef = useRef(showGizmo);
  showGizmoRef.current = showGizmo;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const activeLayerIdxRef = useRef(safeLayerIdx);
  activeLayerIdxRef.current = safeLayerIdx;

  // Imperative 3D hooks for Three scene synchronization
  const sceneHooksRef = useRef<{
    syncMood: (mood: StageMoodId) => void;
    syncProp: (prop: VfxStagePropType) => void;
    syncEmitters: (tpl: FxLibraryTemplate, visibility: boolean[]) => void;
    triggerBurstAll: () => void;
    restartTimelineAll: () => void;
  } | null>(null);

  // Select a template from browser
  const handleSelectTemplate = (tpl: FxLibraryTemplate) => {
    const cloned = cloneTemplate(tpl);
    setSelectedTemplateId(tpl.id);
    setWorkingTemplate(cloned);
    setActiveLayerIdx(0);
    setLayerVisibility(cloned.layers.map(() => true));
    setCustomSaveName(tpl.isCustom ? tpl.name : `${tpl.name} Custom`);
    if (!userPinnedMood) setStageMood(suggestMoodForTemplate(tpl));
    if (!userPinnedProp) setStageProp(suggestPropForTemplate(tpl));
  };

  const handleCreateBlankEffect = () => {
    const blankLayer: FxLibraryLayer = {
      nameSuffix: 'Primary Emitter',
      scale: 1,
      config: createDefaultFxEmitterConfig('magicSparkleDust'),
    };
    const nextTpl = createCustomFxTemplateFromLayers('New Custom Effect', [blankLayer], {
      studioCategory: 'magic',
      defaultStageProp: stageProp,
    });
    setSelectedTemplateId(nextTpl.id);
    setWorkingTemplate(nextTpl);
    setActiveLayerIdx(0);
    setLayerVisibility([true]);
    setCustomSaveName('My Custom Effect');
  };

  // Layer mutation helpers
  const updateActiveConfig = (patch: Partial<FxEmitterConfig>) => {
    setWorkingTemplate((prev) => {
      const nextLayers = prev.layers.map((layer, idx) =>
        idx !== safeLayerIdx
          ? layer
          : {
              ...layer,
              config: {
                ...layer.config,
                ...patch,
                targetOffset: patch.targetOffset
                  ? ([...patch.targetOffset] as [number, number, number])
                  : ([...layer.config.targetOffset] as [number, number, number]),
              },
            }
      );
      return { ...prev, layers: nextLayers };
    });
  };

  const updateActiveLayerMeta = (patch: Partial<Pick<FxLibraryLayer, 'nameSuffix' | 'scale'>>) => {
    setWorkingTemplate((prev) => ({
      ...prev,
      layers: prev.layers.map((l, idx) => (idx === safeLayerIdx ? { ...l, ...patch } : l)),
    }));
  };

  const handleAddLayer = () => {
    setWorkingTemplate((prev) => {
      const nextIdx = prev.layers.length;
      const added: FxLibraryLayer = {
        nameSuffix: `Layer ${nextIdx + 1}`,
        scale: 1,
        config: createDefaultFxEmitterConfig('sparks'),
      };
      setLayerVisibility((vis) => [...vis, true]);
      setActiveLayerIdx(nextIdx);
      return { ...prev, layers: [...prev.layers, added] };
    });
  };

  const handleDuplicateLayer = (idx: number) => {
    setWorkingTemplate((prev) => {
      const src = prev.layers[idx];
      if (!src) return prev;
      const copy = cloneLayer(src);
      copy.nameSuffix = `${src.nameSuffix || 'Layer'} Copy`;
      const nextLayers = [...prev.layers];
      nextLayers.splice(idx + 1, 0, copy);
      setLayerVisibility((vis) => {
        const nextVis = [...vis];
        nextVis.splice(idx + 1, 0, vis[idx] ?? true);
        return nextVis;
      });
      setActiveLayerIdx(idx + 1);
      return { ...prev, layers: nextLayers };
    });
  };

  const handleRemoveLayer = (idx: number) => {
    if (workingTemplate.layers.length <= 1) return;
    setWorkingTemplate((prev) => ({
      ...prev,
      layers: prev.layers.filter((_, i) => i !== idx),
    }));
    setLayerVisibility((vis) => vis.filter((_, i) => i !== idx));
    setActiveLayerIdx((cur) => Math.max(0, Math.min(cur, workingTemplate.layers.length - 2)));
  };

  const handleToggleLayerVisibility = (idx: number) => {
    setLayerVisibility((vis) => vis.map((v, i) => (i === idx ? !v : v)));
  };

  const handleSnapToActivePropSocket = (socket: FxEmitterSocket) => {
    updateActiveConfig({
      attachSocket: socket,
      offsetX: 0,
      elevationY: 0,
      offsetZ: 0,
    });
    showToast(`Snapped layer to ${SOCKET_LABELS[socket]}`);
  };

  const handleSaveToProjectLibrary = () => {
    const saveName = customSaveName.trim() || `${workingTemplate.name} Custom`;
    const isExistingCustom = workingTemplate.id.startsWith('fx_custom_');
    const savedTpl = createCustomFxTemplateFromLayers(saveName, workingTemplate.layers, {
      studioCategory:
        workingTemplate.studioCategory ?? resolveStudioCategory(workingTemplate) === 'saved'
          ? 'magic'
          : (resolveStudioCategory(workingTemplate) as Exclude<VfxStudioCategory, 'all' | 'saved'>),
      defaultStageProp: stageProp,
      existingId: isExistingCustom ? workingTemplate.id : undefined,
    });
    const prevCustom = loadCustomFxTemplates();
    const filtered = prevCustom.filter((t) => t.id !== savedTpl.id);
    const updated = [savedTpl, ...filtered];
    saveCustomFxTemplates(updated);
    setCustomTemplates(updated);
    setWorkingTemplate(cloneTemplate(savedTpl));
    setSelectedTemplateId(savedTpl.id);
    showToast(`Saved "${savedTpl.name}" to World FX Library`);
  };

  const handleDeleteCustomTemplate = (id: string, name: string) => {
    const updated = loadCustomFxTemplates().filter((t) => t.id !== id);
    saveCustomFxTemplates(updated);
    setCustomTemplates(updated);
    if (selectedTemplateId === id) {
      handleSelectTemplate(BUILTIN_FX_EFFECT_LIBRARY[0]);
    }
    showToast(`Removed "${name}" from Saved FX`);
  };

  const handleDropIntoWorld = () => {
    const tplToDrop = cloneTemplate(workingTemplate);
    if (customSaveName.trim()) {
      tplToDrop.name = customSaveName.trim();
    }
    store.addFxTemplateAtPoint(tplToDrop, { x: 0.5, y: 0.5 });
    showToast(
      `Added "${tplToDrop.name}" (${tplToDrop.layers.length} layers) to ${store.currentLevel?.name || 'World'}`
    );
  };

  // Filtered browser list
  const filteredTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allTemplates.filter((tpl) => {
      const cat = resolveStudioCategory(tpl);
      if (selectedCategory !== 'all' && cat !== selectedCategory) return false;
      if (!q) return true;
      return (
        tpl.name.toLowerCase().includes(q) ||
        tpl.summary.toLowerCase().includes(q) ||
        tpl.tags.some((tag) => tag.toLowerCase().includes(q)) ||
        tpl.layers.some((l) => l.config.preset.toLowerCase().includes(q))
      );
    });
  }, [allTemplates, selectedCategory, searchQuery]);

  // WebGPU + TSL FX Viewport Effect
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let disposed = false;
    let frameId = 0;
    const isSoftwareGl = detectSoftwareGl();
    let renderer: WebGPURenderer = createMakerRenderer(isSoftwareGl);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = false;

    const w0 = Math.max(320, container.clientWidth || 720);
    const h0 = Math.max(300, container.clientHeight || 560);
    renderer.setSize(w0, h0, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(STAGE_MOODS[stageMoodRef.current].skyHex);
    scene.fog = new THREE.FogExp2(STAGE_MOODS[stageMoodRef.current].fogHex, 0.018);

    const camera = new THREE.PerspectiveCamera(44, w0 / h0, 0.1, 220);
    camera.position.set(2.8, 2.1, 4.6);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.target.set(0, 1.05, 0);
    controls.minDistance = 1.2;
    controls.maxDistance = 32;

    // Studio Lighting
    const hemi = new THREE.HemisphereLight('#CFE8FF', '#547342', 0.9);
    const sun = new THREE.DirectionalLight('#FFF5DD', 1.5);
    sun.position.set(6, 10, 7);
    const rim = new THREE.DirectionalLight('#93C5FD', 0.45);
    rim.position.set(-7, 4, -6);
    scene.add(hemi, sun, rim);

    // Sculpted Studio Plinth + Subtle Concentric Rings
    const plinthGroup = new THREE.Group();
    const plinthMat = new THREE.MeshStandardMaterial({
      color: STAGE_MOODS[stageMoodRef.current].plinthColor,
      roughness: 0.92,
      metalness: 0.02,
    });
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(5.8, 6.2, 0.16, 48), plinthMat);
    plinth.position.y = -0.08;
    const ringMat = new THREE.MeshBasicMaterial({
      color: STAGE_MOODS[stageMoodRef.current].ringColor,
      transparent: true,
      opacity: 0.42,
    });
    const ringOuter = new THREE.Mesh(new THREE.RingGeometry(2.85, 2.9, 64), ringMat);
    ringOuter.rotation.x = -Math.PI / 2;
    ringOuter.position.y = 0.004;
    const ringInner = new THREE.Mesh(new THREE.RingGeometry(0.95, 0.985, 48), ringMat);
    ringInner.rotation.x = -Math.PI / 2;
    ringInner.position.y = 0.005;
    plinthGroup.add(plinth, ringOuter, ringInner);
    scene.add(plinthGroup);

    // Precision Placement Gizmo (shows active layer emission center & aim axis)
    const gizmoGroup = new THREE.Group();
    const gizmoRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.14, 0.012, 8, 28),
      new THREE.MeshBasicMaterial({ color: '#FACC15', transparent: true, opacity: 0.85 })
    );
    gizmoRing.rotation.x = Math.PI / 2;
    const gizmoArrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(0, 0, 0),
      0.55,
      0xfacc15,
      0.14,
      0.08
    );
    gizmoGroup.add(gizmoRing, gizmoArrow);
    scene.add(gizmoGroup);

    // Mount anchors
    const propHolder = new THREE.Group();
    const fxHolder = new THREE.Group();
    scene.add(propHolder, fxHolder);

    // Live socket registry updated whenever prop switches
    const originObj = new THREE.Object3D();
    scene.add(originObj);
    let propSockets: Record<FxEmitterSocket, THREE.Object3D> = {
      none: originObj,
      rightPalm: originObj,
      leftPalm: originObj,
      weaponTip: originObj,
      head: originObj,
      feet: originObj,
      ground: originObj,
    };

    let activePropType: VfxStagePropType | null = null;
    let wizardAnimState: {
      rUpper?: THREE.Bone;
      rLower?: THREE.Bone;
      rHand?: THREE.Bone;
      chest?: THREE.Bone;
      baseY: number;
    } | null = null;
    let horsePropRoot: THREE.Group | null = null;
    let swordAnimState: { bladeA: THREE.Group; bladeB: THREE.Group } | null = null;

    const buildProp = (propType: VfxStagePropType) => {
      if (activePropType === propType) return;
      activePropType = propType;
      while (propHolder.children.length > 0) {
        const ch = propHolder.children[0];
        propHolder.remove(ch);
        disposeObject3D(ch);
      }
      wizardAnimState = null;
      horsePropRoot = null;
      swordAnimState = null;
      propSockets = {
        none: originObj,
        rightPalm: originObj,
        leftPalm: originObj,
        weaponTip: originObj,
        head: originObj,
        feet: originObj,
        ground: originObj,
      };

      if (propType === 'wizardHand') {
        const charDoc = createCharacterPresetDoc('adventurer');
        const built = buildCharacterRigAndMesh(charDoc, 36);
        built.root.position.set(-0.22, 0, -0.1);
        built.root.rotation.y = 0.25;
        propHolder.add(built.root);

        const rUpper = built.bonesByName['RightUpperArm'];
        const rLower = built.bonesByName['RightLowerArm'];
        const rHand = built.bonesByName['RightHand'];
        const lHand = built.bonesByName['LeftHand'];
        const headB = built.bonesByName['Head'];
        const chest = built.bonesByName['Chest'];

        // Pose mage casting forward with Right Arm raised
        if (rUpper) rUpper.rotation.set(-1.12, 0.14, 0.28);
        if (rLower) rLower.rotation.set(-0.38, 0, 0);
        if (rHand) rHand.rotation.set(-0.18, 0.22, 0);
        wizardAnimState = {
          rUpper,
          rLower,
          rHand,
          chest,
          baseY: built.root.position.y,
        };

        const rPalmSocket = new THREE.Object3D();
        rPalmSocket.position.set(0, -0.06, 0.05);
        if (rHand) {
          rHand.add(rPalmSocket);
        } else {
          rPalmSocket.position.set(0.24, 1.15, 0.45);
          built.root.add(rPalmSocket);
        }

        const tipSocket = new THREE.Object3D();
        tipSocket.position.set(0, -0.08, 0.14);
        if (rHand) {
          rHand.add(tipSocket);
        } else {
          tipSocket.position.set(0.26, 1.18, 0.56);
          built.root.add(tipSocket);
        }

        const lPalmSocket = new THREE.Object3D();
        lPalmSocket.position.set(0, -0.06, 0.04);
        if (lHand) lHand.add(lPalmSocket);
        else built.root.add(lPalmSocket);

        const headSocket = new THREE.Object3D();
        headSocket.position.set(0, 0.18, 0);
        if (headB) headB.add(headSocket);
        else {
          headSocket.position.set(0, 1.55, 0);
          built.root.add(headSocket);
        }

        const feetSocket = new THREE.Object3D();
        feetSocket.position.set(-0.22, 0.03, -0.1);
        propHolder.add(feetSocket);

        propSockets.rightPalm = rPalmSocket;
        propSockets.leftPalm = lPalmSocket;
        propSockets.weaponTip = tipSocket;
        propSockets.head = headSocket;
        propSockets.feet = feetSocket;
      } else if (propType === 'horseGallop') {
        const builtHorse = buildStudioRidingHorseMesh();
        builtHorse.root.rotation.y = Math.PI * 0.28;
        propHolder.add(builtHorse.root);
        horsePropRoot = builtHorse.root;

        const hoofSocket = new THREE.Object3D();
        hoofSocket.position.set(0, 0.04, 0);
        propHolder.add(hoofSocket);
        const headSocket = new THREE.Object3D();
        headSocket.position.set(0, 0, 0.22);
        builtHorse.headPivot.add(headSocket);

        propSockets.feet = hoofSocket;
        propSockets.head = headSocket;
      } else if (propType === 'coffeeMug') {
        propHolder.add(buildCoffeeMugProp(propSockets));
      } else if (propType === 'beehive') {
        propHolder.add(buildBeehiveProp(propSockets));
      } else if (propType === 'waterPond') {
        propHolder.add(buildWaterPondProp(propSockets));
      } else if (propType === 'swordClash') {
        const swords = buildSwordClashProp(propSockets);
        propHolder.add(swords.group);
        swordAnimState = { bladeA: swords.bladeA, bladeB: swords.bladeB };
      }
    };

    const syncMood = (moodId: StageMoodId) => {
      const m = STAGE_MOODS[moodId];
      scene.background = new THREE.Color(m.skyHex);
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.set(m.fogHex);
      }
      hemi.color.set(m.hemiSky);
      hemi.groundColor.set(m.hemiGround);
      hemi.intensity = m.hemiIntensity;
      sun.color.set(m.sunColor);
      sun.intensity = m.sunIntensity;
      plinthMat.color.set(m.plinthColor);
      ringMat.color.set(m.ringColor);
    };

    // Multi-layer emitter pool
    interface StudioRuntimeSlot {
      runtime: FxEmitterRuntime;
      presetId: FxEmitterPresetId;
      config: FxEmitterConfig;
    }
    let runtimeSlots: StudioRuntimeSlot[] = [];

    const syncEmitters = (tpl: FxLibraryTemplate, vis: boolean[]) => {
      const targetLayers = tpl.layers;

      // Shrink extra slots
      while (runtimeSlots.length > targetLayers.length) {
        const popped = runtimeSlots.pop()!;
        fxHolder.remove(popped.runtime.group);
        popped.runtime.dispose();
      }

      // Create or update slots cleanly
      for (let i = 0; i < targetLayers.length; i++) {
        const layer = targetLayers[i];
        const existing = runtimeSlots[i];
        if (!existing) {
          const rt = new FxEmitterRuntime(layer.config, `studio_layer_${i}`, false);
          rt.group.scale.setScalar(layer.scale ?? 1);
          rt.group.visible = vis[i] ?? true;
          fxHolder.add(rt.group);
          runtimeSlots.push({
            runtime: rt,
            presetId: layer.config.preset,
            config: {
              ...layer.config,
              targetOffset: [...layer.config.targetOffset] as [number, number, number],
            },
          });
        } else {
          existing.runtime.updateConfig(layer.config);
          existing.runtime.group.scale.setScalar(layer.scale ?? 1);
          existing.runtime.group.visible = vis[i] ?? true;
          existing.presetId = layer.config.preset;
          existing.config = {
            ...layer.config,
            targetOffset: [...layer.config.targetOffset] as [number, number, number],
          };
        }
      }
    };

    sceneHooksRef.current = {
      syncMood,
      syncProp: buildProp,
      syncEmitters,
      triggerBurstAll: () => {
        for (const slot of runtimeSlots) {
          if (slot.runtime.group.visible) slot.runtime.triggerBurst();
        }
      },
      restartTimelineAll: () => {
        for (const slot of runtimeSlots) {
          slot.runtime.resetTimeline();
        }
      },
    };

    // Initial scene population
    syncMood(stageMoodRef.current);
    buildProp(stagePropRef.current);
    syncEmitters(workingTemplateRef.current, layerVisibilityRef.current);

    // Pre-allocated scratch math objects (zero allocations in rAF loop)
    const _sockWorld = new THREE.Vector3();
    const _aimDir = new THREE.Vector3();
    const _aimEuler = new THREE.Euler(0, 0, 0, 'YXZ');

    let ready = false;
    let lastNow = performance.now();
    let elapsed = 0;
    const minFrameMs = isSoftwareGl ? 75 : 0;

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const rawDt = (now - lastNow) * 0.001;
      lastNow = now;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));

      controls.update();

      // Animate active stage prop subtly
      if (!pausedRef.current) {
        elapsed += dt;
        if (wizardAnimState) {
          if (wizardAnimState.chest) {
            wizardAnimState.chest.rotation.x = Math.sin(elapsed * 2.1) * 0.025;
          }
          if (wizardAnimState.rUpper) {
            wizardAnimState.rUpper.rotation.x = -1.12 + Math.sin(elapsed * 2.6) * 0.04;
          }
          if (wizardAnimState.rHand) {
            wizardAnimState.rHand.rotation.z = Math.sin(elapsed * 3.1) * 0.06;
          }
        }
        if (horsePropRoot) {
          const ud = horsePropRoot.userData.freePastureHorse as
            | {
                bodyGrp: THREE.Object3D;
                neckPivot: THREE.Object3D;
                headPivot: THREE.Object3D;
                tailPivot: THREE.Object3D;
                legFL: THREE.Object3D;
                legFR: THREE.Object3D;
                legBL: THREE.Object3D;
                legBR: THREE.Object3D;
              }
            | undefined;
          if (ud) {
            const gPhase = elapsed * 8.2;
            ud.legFL.rotation.x = Math.sin(gPhase) * 0.58;
            ud.legFR.rotation.x = Math.sin(gPhase + 0.65) * 0.58;
            ud.legBL.rotation.x = -Math.sin(gPhase + 0.35) * 0.62;
            ud.legBR.rotation.x = -Math.sin(gPhase + 1.05) * 0.62;
            ud.bodyGrp.position.y = 0.04 + Math.sin(gPhase * 2) * 0.045;
            ud.bodyGrp.rotation.x = Math.cos(gPhase) * 0.07;
            ud.neckPivot.rotation.x = 0.1 + Math.sin(gPhase + 0.4) * 0.06;
            ud.tailPivot.rotation.x = 0.25 + Math.sin(gPhase * 1.5) * 0.14;
          }
        }
        if (swordAnimState) {
          const vib = Math.sin(elapsed * 42) * 0.008;
          swordAnimState.bladeA.rotation.z = -0.58 + vib;
          swordAnimState.bladeB.rotation.z = 0.58 - vib;
        }
      }

      // Sync socket positions & step each layer's FxEmitterRuntime
      scene.updateMatrixWorld(true);
      for (let i = 0; i < runtimeSlots.length; i++) {
        const slot = runtimeSlots[i];
        const lcfg = slot.config;
        const sock = lcfg.attachSocket ?? 'none';
        if (sock !== 'none' && sock !== 'ground' && propSockets[sock] && stagePropRef.current !== 'openMeadow') {
          propSockets[sock].getWorldPosition(_sockWorld);
          // Place runtime group so socket aligns naturally even if template stores world elevationY fallback
          const autoBaseY =
            sock === 'rightPalm' || sock === 'leftPalm' || sock === 'weaponTip'
              ? lcfg.elevationY > 0.65
                ? lcfg.elevationY
                : 0
              : 0;
          slot.runtime.group.position.set(_sockWorld.x, _sockWorld.y - autoBaseY, _sockWorld.z);
        } else {
          slot.runtime.group.position.set(0, 0, 0);
        }

        slot.runtime.setPaused(pausedRef.current);
        slot.runtime.update(dt, camera);
      }

      // Position precision placement gizmo on the currently selected layer
      const activeSlot = runtimeSlots[activeLayerIdxRef.current];
      gizmoGroup.visible = Boolean(showGizmoRef.current && activeSlot);
      if (activeSlot && gizmoGroup.visible) {
        const acfg = activeSlot.config;
        gizmoGroup.position.set(
          activeSlot.runtime.group.position.x + (acfg.offsetX ?? 0),
          activeSlot.runtime.group.position.y + (acfg.elevationY ?? 0),
          activeSlot.runtime.group.position.z + (acfg.offsetZ ?? 0)
        );
        _aimEuler.set(
          THREE.MathUtils.degToRad(acfg.emitPitch ?? 0),
          THREE.MathUtils.degToRad(acfg.emitYaw ?? 0),
          0,
          'YXZ'
        );
        _aimDir.set(0, 1, 0).applyEuler(_aimEuler).normalize();
        gizmoArrow.setDirection(_aimDir);
      }

      if (ready) {
        try {
          renderer.render(scene, camera);
        } catch {
          // ignore transient resize errors
        }
      }

      if (disposed) return;
      if (minFrameMs > 0) {
        frameId = window.setTimeout(() => {
          if (!disposed) frameId = window.requestAnimationFrame(tick);
        }, minFrameMs);
      } else {
        frameId = window.requestAnimationFrame(tick);
      }
    };

    const startRenderer = async () => {
      try {
        await initMakerRenderer(renderer);
      } catch {
        if (disposed) return;
        forceReleaseRendererContext(renderer);
        renderer = createMakerRenderer(isSoftwareGl, true);
        renderer.setPixelRatio(1);
        renderer.shadowMap.enabled = false;
        const w = Math.max(320, container.clientWidth || 720);
        const h = Math.max(300, container.clientHeight || 560);
        renderer.setSize(w, h, false);
        renderer.domElement.style.width = '100%';
        renderer.domElement.style.height = '100%';
        renderer.domElement.style.display = 'block';
        container.innerHTML = '';
        container.appendChild(renderer.domElement);
        await initMakerRenderer(renderer);
      }
      if (disposed) return;
      ready = true;
      frameId = window.requestAnimationFrame(tick);
    };

    void startRenderer();

    const resizeObserver = new ResizeObserver((entries) => {
      if (disposed || !entries.length) return;
      const { width, height } = entries[0].contentRect;
      if (width < 16 || height < 16) return;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(Math.round(width), Math.round(height), false);
    });
    resizeObserver.observe(container);

    return () => {
      disposed = true;
      window.clearTimeout(frameId);
      window.cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      controls.dispose();
      for (const slot of runtimeSlots) {
        slot.runtime.dispose();
      }
      runtimeSlots = [];
      disposeObject3D(propHolder);
      disposeObject3D(plinthGroup);
      disposeObject3D(gizmoGroup);
      forceReleaseRendererContext(renderer);
      if (renderer.domElement.parentNode) {
        renderer.domElement.parentNode.removeChild(renderer.domElement);
      }
      sceneHooksRef.current = null;
    };
  }, []);

  // Reactive syncs into 3D Viewport
  useEffect(() => {
    sceneHooksRef.current?.syncMood(stageMood);
  }, [stageMood]);

  useEffect(() => {
    sceneHooksRef.current?.syncProp(stageProp);
  }, [stageProp]);

  useEffect(() => {
    sceneHooksRef.current?.syncEmitters(workingTemplate, layerVisibility);
  }, [workingTemplate, layerVisibility]);

  const modeCategory = getFxPresetMeta(cfg.preset).category;
  const isWeatherPreset = modeCategory === 'weather';
  const isCustomMeshPreset = modeCategory === 'customMesh';
  const isCritterPreset = modeCategory === 'critter';
  const isLightningPreset = cfg.preset === 'lightning';
  const isArcanePresetMode = modeCategory === 'arcane';

  return (
    <div className="flex h-full w-full overflow-hidden bg-[#0F131B] text-[#E6EBF3] font-sans select-none">
      {/* LEFT PANEL: VISUAL FX LIBRARY BROWSER */}
      <aside className="w-[330px] shrink-0 border-r border-[#242C3D] bg-[#141924] flex flex-col">
        <div className="px-4 pt-3.5 pb-3 border-b border-[#242C3D]">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-bold tracking-tight text-[#F6E3B4] flex items-center gap-1.5">
                <Sparkles size={15} className="text-[#F59E0B]" />
                <span>VFX Asset Studio</span>
              </h2>
              <p className="text-[11px] text-[#8E9BB0] mt-0.5">
                World-grade procedural sprites, SDF swarms &amp; TSL shaders
              </p>
            </div>
            <button
              type="button"
              onClick={handleCreateBlankEffect}
              title="Build a new multi-layer effect from scratch"
              className="px-2.5 py-1.5 rounded-lg bg-[#F59E0B] hover:bg-[#FBBF24] text-[#11151C] text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
            >
              <Plus size={13} />
              <span>New FX</span>
            </button>
          </div>

          <div className="relative mt-2.5">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#69768E]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search fire, steam, bees, portal, sparks..."
              className="w-full bg-[#0C1018] border border-[#293347] rounded-lg pl-8 pr-3 py-1.5 text-xs text-[#E6EBF3] placeholder:text-[#5B677E] focus:outline-none focus:border-[#F59E0B]"
            />
          </div>

          <div className="flex flex-wrap gap-1 mt-2.5">
            {CATEGORY_ORDER.map((cat) => {
              const active = selectedCategory === cat;
              const isSavedTab = cat === 'saved';
              if (isSavedTab && customTemplates.length === 0 && !active) return null;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-2 py-1 rounded-md text-[10px] font-bold border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#F59E0B] border-[#F59E0B] text-[#11151C]'
                      : 'bg-[#1A2130] border-[#2A3449] text-[#A2B0C6] hover:text-white hover:border-[#3E4C68]'
                  }`}
                >
                  {VFX_STUDIO_CATEGORY_LABELS[cat]}
                  {isSavedTab && customTemplates.length > 0 ? ` (${customTemplates.length})` : ''}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 grid grid-cols-2 gap-2 content-start">
          {filteredTemplates.map((tpl) => {
            const isSelected = tpl.id === selectedTemplateId;
            return (
              <div
                key={tpl.id}
                onClick={() => handleSelectTemplate(tpl)}
                className={`group relative rounded-xl border overflow-hidden cursor-pointer transition-all flex flex-col ${
                  isSelected
                    ? 'bg-[#212736] border-[#F59E0B] shadow-md shadow-[#F59E0B]/10'
                    : 'bg-[#0E131D] border-[#222B3C] hover:border-[#41506E]'
                }`}
              >
                <div className="relative h-[58px] w-full overflow-hidden border-b border-[#1E2535]">
                  <WorldBuilderToolArtwork
                    id={tpl.id}
                    fxTemplate={tpl}
                    className="w-full h-full object-cover"
                  />
                  {tpl.isCustom && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteCustomTemplate(tpl.id, tpl.name);
                      }}
                      title="Delete saved custom FX"
                      className="absolute top-1 right-1 p-1 rounded bg-[#0C1018]/85 text-[#F87171] hover:bg-[#7F1D1D] hover:text-white transition-colors"
                    >
                      <Trash2 size={11} />
                    </button>
                  )}
                </div>

                <div className="p-2 flex-1 flex flex-col justify-between gap-1">
                  <div>
                    <div className="text-[11px] font-bold leading-tight text-[#F1F5F9] line-clamp-1">
                      {tpl.name}
                    </div>
                    <div className="text-[10px] text-[#8391A8] mt-0.5 line-clamp-2 leading-snug">
                      {tpl.summary}
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-1 border-t border-[#1C2331] text-[9px] text-[#7D8AA1] font-semibold">
                    <span>
                      {tpl.layers.length} {tpl.layers.length === 1 ? 'layer' : 'layers'}
                    </span>
                    <span className="flex items-center gap-1">
                      <span
                        className="w-2.5 h-2.5 rounded-sm inline-block border border-white/15"
                        style={{ backgroundColor: tpl.accentHex }}
                      />
                      <span
                        className="w-2.5 h-2.5 rounded-sm inline-block border border-white/15"
                        style={{ backgroundColor: tpl.secondaryHex }}
                      />
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
          {filteredTemplates.length === 0 && (
            <div className="col-span-2 py-10 text-center text-xs text-[#6B7991]">
              No effects matched "{searchQuery}".
            </div>
          )}
        </div>
      </aside>

      {/* CENTER PANEL: LIVE WEBGPU/TSL 3D VIEWPORT + LAYER STACK */}
      <main className="flex-1 flex flex-col min-w-0 bg-[#0B0F17]">
        {/* Top Studio Toolbar (solid opaque chrome bar, zero blur over canvas) */}
        <div className="px-3.5 py-2 border-b border-[#242C3D] bg-[#141924] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <label className="text-[10px] font-bold uppercase tracking-wide text-[#8391A8]">
              Stage Prop
            </label>
            <select
              value={stageProp}
              onChange={(e) => {
                setUserPinnedProp(true);
                setStageProp(e.target.value as VfxStagePropType);
              }}
              className="bg-[#0C1018] border border-[#2B354A] rounded-lg px-2.5 py-1 text-xs font-semibold text-[#F6E3B4] focus:outline-none focus:border-[#F59E0B]"
            >
              {(Object.keys(STAGE_PROP_LABELS) as VfxStagePropType[]).map((key) => (
                <option key={key} value={key}>
                  {STAGE_PROP_LABELS[key]}
                </option>
              ))}
            </select>

            <label className="text-[10px] font-bold uppercase tracking-wide text-[#8391A8] ml-1.5">
              Lighting
            </label>
            <select
              value={stageMood}
              onChange={(e) => {
                setUserPinnedMood(true);
                setStageMood(e.target.value as StageMoodId);
              }}
              className="bg-[#0C1018] border border-[#2B354A] rounded-lg px-2.5 py-1 text-xs font-semibold text-[#CBD5E1] focus:outline-none focus:border-[#F59E0B]"
            >
              {(Object.keys(STAGE_MOODS) as StageMoodId[]).map((m) => (
                <option key={m} value={m}>
                  {STAGE_MOODS[m].label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowGizmo((v) => !v)}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold border flex items-center gap-1 transition-colors cursor-pointer ${
                showGizmo
                  ? 'bg-[#252D3F] border-[#F59E0B]/70 text-[#FDE68A]'
                  : 'bg-[#19202E] border-[#2A3449] text-[#94A3B8]'
              }`}
              title="Toggle emitter aim & position gizmo"
            >
              <Compass size={13} />
              <span>Gizmo</span>
            </button>

            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-[#19202E] border border-[#2A3449] text-[#CBD5E1] hover:border-[#445475] flex items-center gap-1 cursor-pointer"
            >
              {paused ? <Play size={13} /> : <Pause size={13} />}
              <span>{paused ? 'Play' : 'Pause'}</span>
            </button>

            <button
              type="button"
              onClick={() => sceneHooksRef.current?.restartTimelineAll()}
              className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-[#19202E] border border-[#2A3449] text-[#CBD5E1] hover:border-[#445475] flex items-center gap-1 cursor-pointer"
              title="Restart emitter timing cycle from 0.0s"
            >
              <RotateCcw size={13} />
              <span>Restart</span>
            </button>

            <button
              type="button"
              onClick={() => sceneHooksRef.current?.triggerBurstAll()}
              className="px-3 py-1 rounded-lg text-xs font-bold bg-[#F59E0B] hover:bg-[#FBBF24] text-[#11151C] flex items-center gap-1 transition-colors cursor-pointer"
            >
              <Zap size={13} />
              <span>Trigger Burst</span>
            </button>
          </div>
        </div>

        {/* 3D Canvas */}
        <div className="relative flex-1 min-h-0">
          <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
          {toastMsg && (
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 px-3.5 py-1.5 rounded-lg bg-[#182131] border border-[#F59E0B] text-xs font-semibold text-[#FDE68A] shadow-lg flex items-center gap-1.5 pointer-events-none">
              <Check size={14} className="text-[#34D399]" />
              <span>{toastMsg}</span>
            </div>
          )}
        </div>

        {/* Bottom Layer Stack Strip */}
        <div className="px-3.5 py-2 border-t border-[#242C3D] bg-[#141924] flex items-center gap-2 overflow-x-auto">
          <div className="flex items-center gap-1 text-[11px] font-bold text-[#9AA8BF] shrink-0 mr-1">
            <Layers size={13} className="text-[#F59E0B]" />
            <span>Layers</span>
          </div>

          {workingTemplate.layers.map((layer, idx) => {
            const selected = idx === safeLayerIdx;
            const visible = layerVisibility[idx] ?? true;
            const lMeta = getFxPresetMeta(layer.config.preset);
            return (
              <div
                key={`${idx}-${layer.config.preset}`}
                onClick={() => setActiveLayerIdx(idx)}
                className={`shrink-0 px-2.5 py-1 rounded-lg border flex items-center gap-2 cursor-pointer transition-colors ${
                  selected
                    ? 'bg-[#22293A] border-[#F59E0B] text-[#FDE68A]'
                    : 'bg-[#0E131D] border-[#263044] text-[#A4B1C6] hover:border-[#3D4B69]'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-sm shrink-0"
                  style={{ backgroundColor: layer.config.startColor || lMeta.accentHex }}
                />
                <span className="text-xs font-semibold whitespace-nowrap">
                  {layer.nameSuffix || lMeta.name}
                </span>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleToggleLayerVisibility(idx);
                  }}
                  className="text-[#8594AD] hover:text-white"
                  title={visible ? 'Hide layer in preview' : 'Show layer in preview'}
                >
                  {visible ? <Eye size={12} /> : <EyeOff size={12} className="text-[#64748B]" />}
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDuplicateLayer(idx);
                  }}
                  className="text-[#8594AD] hover:text-white"
                  title="Duplicate layer"
                >
                  <Copy size={11} />
                </button>

                {workingTemplate.layers.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRemoveLayer(idx);
                    }}
                    className="text-[#8594AD] hover:text-[#F87171]"
                    title="Delete layer"
                  >
                    <Trash2 size={11} />
                  </button>
                )}
              </div>
            );
          })}

          <button
            type="button"
            onClick={handleAddLayer}
            className="shrink-0 px-2.5 py-1 rounded-lg border border-dashed border-[#384661] hover:border-[#F59E0B] text-[11px] font-semibold text-[#9EB0CA] hover:text-[#FDE68A] flex items-center gap-1 cursor-pointer"
          >
            <Plus size={12} />
            <span>Add Layer</span>
          </button>
        </div>
      </main>

      {/* RIGHT PANEL: LAYER INSPECTOR, PLACEMENT & SAVE/EXPORT */}
      <aside className="w-[348px] shrink-0 border-l border-[#242C3D] bg-[#141924] flex flex-col">
        <div className="px-4 py-3 border-b border-[#242C3D]">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#F6E3B4] truncate">
              {workingTemplate.name}
            </h3>
            <span className="text-[10px] font-semibold text-[#8E9BB0] shrink-0">
              Layer {safeLayerIdx + 1}/{workingTemplate.layers.length}
            </span>
          </div>
          <p className="text-[11px] text-[#8A97AC] mt-0.5 line-clamp-2">
            {presetMeta.summary}
          </p>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
          {/* Layer Name & Engine Preset */}
          <section className="space-y-2.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#95A4BC]">
              Layer Engine
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] text-[#8896AE] block mb-1">Layer Name</label>
                <input
                  type="text"
                  value={activeLayer.nameSuffix}
                  onChange={(e) => updateActiveLayerMeta({ nameSuffix: e.target.value })}
                  className="w-full bg-[#0C1018] border border-[#293347] rounded-lg px-2.5 py-1 text-xs text-white focus:outline-none focus:border-[#F59E0B]"
                />
              </div>
              <div>
                <label className="text-[10px] text-[#8896AE] block mb-1">Preset Type</label>
                <select
                  value={cfg.preset}
                  onChange={(e) => {
                    const nextPreset = e.target.value as FxEmitterPresetId;
                    const defaults = createDefaultFxEmitterConfig(nextPreset);
                    updateActiveConfig({
                      ...defaults,
                      attachSocket: cfg.attachSocket,
                      offsetX: cfg.offsetX,
                      elevationY: cfg.elevationY,
                      offsetZ: cfg.offsetZ,
                    });
                    setWorkingTemplate((prev) => ({
                      ...prev,
                      icon: FX_ICON_BY_PRESET[nextPreset] ?? prev.icon,
                    }));
                  }}
                  className="w-full bg-[#0C1018] border border-[#293347] rounded-lg px-2 py-1 text-xs text-[#F6E3B4] focus:outline-none focus:border-[#F59E0B]"
                >
                  {FX_EMITTER_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <SliderRow
              label="Layer Overall Scale"
              value={activeLayer.scale ?? 1}
              min={0.25}
              max={2.5}
              step={0.05}
              onChange={(v) => updateActiveLayerMeta({ scale: v })}
            />
          </section>

          {/* Colors & Brightness */}
          <section className="space-y-2 pt-3 border-t border-[#222A3B]">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#95A4BC]">
              Appearance &amp; Glow
            </div>
            <div className="grid grid-cols-2 gap-2">
              <ColorField
                label="Start Color"
                value={cfg.startColor}
                onChange={(v) => updateActiveConfig({ startColor: v })}
              />
              <ColorField
                label="End Color"
                value={cfg.endColor}
                onChange={(v) => updateActiveConfig({ endColor: v })}
              />
            </div>
            <SliderRow
              label="Emissive Glow"
              value={cfg.emissiveIntensity}
              min={0}
              max={4}
              step={0.05}
              onChange={(v) => updateActiveConfig({ emissiveIntensity: v })}
            />
            {!isCritterPreset && !isLightningPreset && !isArcanePresetMode && (
              <div className="grid grid-cols-2 gap-2.5">
                <SliderRow
                  label="Start Size"
                  value={cfg.startSize}
                  min={0.04}
                  max={4.5}
                  step={0.02}
                  onChange={(v) => updateActiveConfig({ startSize: v })}
                />
                <SliderRow
                  label="End Size"
                  value={cfg.endSize}
                  min={0.02}
                  max={5.5}
                  step={0.02}
                  onChange={(v) => updateActiveConfig({ endSize: v })}
                />
              </div>
            )}
          </section>

          {/* Emission & Motion Dynamics */}
          {!isLightningPreset && !isCritterPreset && !isArcanePresetMode && (
            <section className="space-y-2 pt-3 border-t border-[#222A3B]">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#95A4BC]">
                Emission &amp; Physics
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <SliderRow
                  label="Max Pool"
                  value={cfg.maxParticles}
                  min={8}
                  max={250}
                  step={2}
                  decimals={0}
                  onChange={(v) => updateActiveConfig({ maxParticles: v })}
                />
                {!isWeatherPreset && (
                  <SliderRow
                    label="Spawn / Sec"
                    value={cfg.spawnRate}
                    min={0}
                    max={90}
                    step={1}
                    decimals={0}
                    onChange={(v) => updateActiveConfig({ spawnRate: v })}
                  />
                )}
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <SliderRow
                  label="Lifetime (s)"
                  value={cfg.lifetime}
                  min={0.15}
                  max={9}
                  step={0.05}
                  onChange={(v) => updateActiveConfig({ lifetime: v })}
                />
                <SliderRow
                  label="Speed"
                  value={isWeatherPreset ? cfg.fallSpeed : cfg.speed}
                  min={0.05}
                  max={24}
                  step={0.1}
                  onChange={(v) =>
                    isWeatherPreset
                      ? updateActiveConfig({ fallSpeed: v })
                      : updateActiveConfig({ speed: v })
                  }
                />
              </div>
              {!isWeatherPreset && !isCustomMeshPreset && (
                <>
                  <div className="grid grid-cols-2 gap-2.5">
                    <SliderRow
                      label="Cone Spread (°)"
                      value={cfg.spreadAngle}
                      min={0}
                      max={180}
                      step={1}
                      decimals={0}
                      onChange={(v) => updateActiveConfig({ spreadAngle: v })}
                    />
                    <SliderRow
                      label="Gravity / Lift"
                      value={cfg.gravity}
                      min={-16}
                      max={8}
                      step={0.2}
                      onChange={(v) => updateActiveConfig({ gravity: v })}
                    />
                  </div>
                  <SliderRow
                    label="Turbulence / Curl"
                    value={cfg.turbulence}
                    min={0}
                    max={3.5}
                    step={0.05}
                    onChange={(v) => updateActiveConfig({ turbulence: v })}
                  />
                </>
              )}
              {isCustomMeshPreset && (
                <div className="grid grid-cols-2 gap-2.5">
                  <SliderRow
                    label="Fall Speed"
                    value={cfg.fallSpeed}
                    min={-1}
                    max={6}
                    step={0.05}
                    onChange={(v) => updateActiveConfig({ fallSpeed: v })}
                  />
                  <SliderRow
                    label="Wind Sway"
                    value={cfg.swayAmplitude}
                    min={0}
                    max={3}
                    step={0.05}
                    onChange={(v) => updateActiveConfig({ swayAmplitude: v })}
                  />
                </div>
              )}
              {isWeatherPreset && (
                <div className="grid grid-cols-2 gap-2.5">
                  <SliderRow
                    label="Area Radius"
                    value={cfg.areaRadius}
                    min={1.5}
                    max={14}
                    step={0.2}
                    onChange={(v) => updateActiveConfig({ areaRadius: v })}
                  />
                  <SliderRow
                    label="Wind Drift"
                    value={cfg.windDrift}
                    min={0}
                    max={6}
                    step={0.1}
                    onChange={(v) => updateActiveConfig({ windDrift: v })}
                  />
                </div>
              )}
            </section>
          )}

          {/* Critter Swarm Controls */}
          {isCritterPreset && (
            <section className="space-y-2 pt-3 border-t border-[#222A3B]">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#95A4BC]">
                Swarm &amp; Wing Behaviour
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <SliderRow
                  label="Critter Count"
                  value={cfg.critterCount}
                  min={1}
                  max={60}
                  step={1}
                  decimals={0}
                  onChange={(v) => updateActiveConfig({ critterCount: v, maxParticles: Math.max(v + 6, cfg.maxParticles) })}
                />
                <SliderRow
                  label="Roam Radius"
                  value={cfg.roamRadius}
                  min={0.8}
                  max={18}
                  step={0.2}
                  onChange={(v) => updateActiveConfig({ roamRadius: v })}
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <SliderRow
                  label="Flight Speed"
                  value={cfg.moveSpeed}
                  min={0.4}
                  max={9}
                  step={0.1}
                  onChange={(v) => updateActiveConfig({ moveSpeed: v })}
                />
                <SliderRow
                  label="Critter Size"
                  value={cfg.critterSize}
                  min={0.08}
                  max={1.4}
                  step={0.02}
                  onChange={(v) => updateActiveConfig({ critterSize: v })}
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <SliderRow
                  label="Wing Speed"
                  value={cfg.flutterSpeed}
                  min={2}
                  max={40}
                  step={1}
                  decimals={0}
                  onChange={(v) => updateActiveConfig({ flutterSpeed: v })}
                />
                <SliderRow
                  label="Erraticness"
                  value={cfg.erraticness}
                  min={0}
                  max={1}
                  step={0.05}
                  onChange={(v) => updateActiveConfig({ erraticness: v })}
                />
              </div>
            </section>
          )}

          {/* Lightning Controls */}
          {isLightningPreset && (
            <section className="space-y-2 pt-3 border-t border-[#222A3B]">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#95A4BC]">
                Lightning Bolt Arc
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <SliderRow
                  label="Bolt Length"
                  value={cfg.boltLength}
                  min={1}
                  max={14}
                  step={0.2}
                  onChange={(v) => updateActiveConfig({ boltLength: v })}
                />
                <SliderRow
                  label="Fork Branches"
                  value={cfg.branchAmount}
                  min={0}
                  max={1}
                  step={0.05}
                  onChange={(v) => updateActiveConfig({ branchAmount: v })}
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <SliderRow
                  label="Jitter Chaos"
                  value={cfg.jitterAmount}
                  min={0.1}
                  max={1.8}
                  step={0.05}
                  onChange={(v) => updateActiveConfig({ jitterAmount: v })}
                />
                <SliderRow
                  label="Flicker Rate"
                  value={cfg.flickerRate}
                  min={0.5}
                  max={16}
                  step={0.5}
                  onChange={(v) => updateActiveConfig({ flickerRate: v })}
                />
              </div>
            </section>
          )}

          {/* Arcane TSL Portal/Spell Controls */}
          {isArcanePresetMode && (
            <section className="space-y-2 pt-3 border-t border-[#222A3B]">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#95A4BC]">
                Arcane Shader Scale
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <SliderRow
                  label="Spell Radius"
                  value={cfg.areaRadius}
                  min={0.8}
                  max={6}
                  step={0.1}
                  onChange={(v) => updateActiveConfig({ areaRadius: v })}
                />
                <SliderRow
                  label="Height / Speed"
                  value={cfg.areaHeight}
                  min={1}
                  max={14}
                  step={0.2}
                  onChange={(v) => updateActiveConfig({ areaHeight: v })}
                />
              </div>
            </section>
          )}

          {/* Precision Placement, Socket & Aim */}
          <section className="space-y-2.5 pt-3 border-t border-[#222A3B]">
            <div className="flex items-center justify-between">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#95A4BC] flex items-center gap-1">
                <MapPin size={12} className="text-[#F59E0B]" />
                <span>Placement, Socket &amp; Aim</span>
              </div>
              <button
                type="button"
                onClick={() => handleSnapToActivePropSocket(cfg.attachSocket ?? 'rightPalm')}
                className="text-[10px] font-bold text-[#F59E0B] hover:text-[#FBBF24] cursor-pointer"
              >
                Zero to Socket
              </button>
            </div>

            <div>
              <label className="text-[10px] text-[#8896AE] block mb-1">Attach Socket</label>
              <select
                value={cfg.attachSocket ?? 'none'}
                onChange={(e) => updateActiveConfig({ attachSocket: e.target.value as FxEmitterSocket })}
                className="w-full bg-[#0C1018] border border-[#293347] rounded-lg px-2.5 py-1 text-xs text-white focus:outline-none focus:border-[#F59E0B]"
              >
                {(Object.keys(SOCKET_LABELS) as FxEmitterSocket[]).map((sk) => (
                  <option key={sk} value={sk}>
                    {SOCKET_LABELS[sk]}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <SliderRow
                label="Offset X"
                value={cfg.offsetX ?? 0}
                min={-2.5}
                max={2.5}
                step={0.02}
                onChange={(v) => updateActiveConfig({ offsetX: v })}
              />
              <SliderRow
                label="Elev Y"
                value={cfg.elevationY}
                min={-1.0}
                max={12}
                step={0.02}
                onChange={(v) => updateActiveConfig({ elevationY: v })}
              />
              <SliderRow
                label="Offset Z"
                value={cfg.offsetZ ?? 0}
                min={-2.5}
                max={2.5}
                step={0.02}
                onChange={(v) => updateActiveConfig({ offsetZ: v })}
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <SliderRow
                label="Aim Yaw (°)"
                value={cfg.emitYaw ?? 0}
                min={-180}
                max={180}
                step={5}
                decimals={0}
                onChange={(v) => updateActiveConfig({ emitYaw: v })}
              />
              <SliderRow
                label="Aim Pitch (°)"
                value={cfg.emitPitch ?? 0}
                min={0}
                max={180}
                step={2}
                decimals={0}
                onChange={(v) => updateActiveConfig({ emitPitch: v })}
              />
            </div>
          </section>

          {/* Timing & Burst Choreography */}
          <section className="space-y-2.5 pt-3 border-t border-[#222A3B]">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#95A4BC]">
              Timing &amp; Burst Rhythm
            </div>
            <div className="grid grid-cols-3 gap-2">
              <SliderRow
                label="Delay (s)"
                value={cfg.startDelay ?? 0}
                min={0}
                max={4}
                step={0.05}
                onChange={(v) => updateActiveConfig({ startDelay: v })}
              />
              <SliderRow
                label="Duration (s)"
                value={cfg.emitDuration ?? 0}
                min={0}
                max={8}
                step={0.1}
                onChange={(v) => updateActiveConfig({ emitDuration: v })}
              />
              <SliderRow
                label="Pause (s)"
                value={cfg.cyclePause ?? 0}
                min={0}
                max={6}
                step={0.1}
                onChange={(v) => updateActiveConfig({ cyclePause: v })}
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <SliderRow
                label="Burst Count"
                value={cfg.burstCount}
                min={0}
                max={80}
                step={2}
                decimals={0}
                onChange={(v) => updateActiveConfig({ burstCount: v })}
              />
              <SliderRow
                label="Burst Every (s)"
                value={cfg.burstInterval}
                min={0}
                max={8}
                step={0.1}
                onChange={(v) => updateActiveConfig({ burstInterval: v })}
              />
            </div>
          </section>
        </div>

        {/* Save & Place Footer */}
        <div className="p-3.5 border-t border-[#242C3D] bg-[#10151F] space-y-2">
          <input
            type="text"
            value={customSaveName}
            onChange={(e) => setCustomSaveName(e.target.value)}
            placeholder="Custom effect name..."
            className="w-full bg-[#0A0D14] border border-[#2B354A] rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#F59E0B]"
          />
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleSaveToProjectLibrary}
              className="py-2 px-3 rounded-lg bg-[#1E293B] hover:bg-[#334155] border border-[#3B4C6B] text-xs font-bold text-[#F8FAFC] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Save size={13} className="text-[#F59E0B]" />
              <span>Save to FX Lib</span>
            </button>
            <button
              type="button"
              onClick={handleDropIntoWorld}
              className="py-2 px-3 rounded-lg bg-[#F59E0B] hover:bg-[#FBBF24] text-[#11151C] text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Flame size={13} />
              <span>Add to World</span>
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
};

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  decimals?: number;
  onChange: (value: number) => void;
}

const SliderRow: React.FC<SliderRowProps> = ({
  label,
  value,
  min,
  max,
  step,
  decimals = 2,
  onChange,
}) => (
  <div>
    <div className="flex items-center justify-between text-[10px] mb-0.5">
      <span className="text-[#94A3B8] font-medium truncate pr-1">{label}</span>
      <span className="font-mono font-semibold text-[#E2E8F0]">
        {Number(value ?? 0).toFixed(decimals)}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="w-full h-1.5 accent-[#F59E0B] cursor-pointer"
    />
  </div>
);

interface ColorFieldProps {
  label: string;
  value: string;
  onChange: (hex: string) => void;
}

const ColorField: React.FC<ColorFieldProps> = ({ label, value, onChange }) => (
  <label className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#0C1018] border border-[#293347] cursor-pointer">
    <span className="text-[10px] text-[#94A3B8] font-medium">{label}</span>
    <span className="flex items-center gap-1.5">
      <span className="font-mono text-[10px] text-[#CBD5E1] uppercase">{value}</span>
      <input
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-5 h-5 rounded border-0 bg-transparent cursor-pointer"
      />
    </span>
  </label>
);

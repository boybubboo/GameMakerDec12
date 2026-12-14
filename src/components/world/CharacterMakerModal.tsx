import { AssetThumbnail } from '../ui/AssetThumbnail';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type {
  WebGPURenderer,
} from 'three/webgpu';
import {
  OrbitControls,
} from 'three/addons/controls/OrbitControls.js';
import {
  Bone,
  Camera,
  Check,
  ChevronDown,
  Dices,
  Download,
  Eye,
  FolderOpen,
  Hand,
  Layers,
  Paintbrush,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Sparkles,
  Undo2,
  Upload,
  User,
  X,
  Pencil,
} from 'lucide-react';
import {
  CharacterSketchModal,
} from '../character/CharacterSketchModal';
import {
  requestOpenContextualAiModal,
  useRegisterStudioAiBridge,
} from '../../ai/studioBridge';
import {
  sanitizeCharacterMakerResult,
} from '../../ai/aiAppliers';
import type {
  MakerStore,
} from '../../store/useMakerStore';
import {
  applyHumanoidStyleToDoc,
  buildAndExportCharacterDocToGlb,
  buildCharacterRigAndMesh,
  CHARACTER_PRESETS,
  createCharacterPresetDoc,
  createDefaultCharacterDoc,
  createDefaultSurfaceCoat,
  computeCharacterMakerRigSettings,
  resolveCharacterExtras,
  type BuiltCharacterAsset,
} from '../../three/characterMakerBuilder';
import {
  createCharacterSegmentOverlay,
  type CharacterSegmentOverlayController,
} from '../../three/characters/characterSegmentOverlay';
import {
  hasSavedCharacterSpeciesDefault,
  hasSavedRealisticHumanoidDefault,
  hasSavedStylizedHumanoidDefault,
  resetCharacterSpeciesDefault,
  resetRealisticHumanoidDefault,
  resetStylizedHumanoidDefault,
  saveCharacterSpeciesDefault,
  saveRealisticHumanoidDefault,
  saveStylizedHumanoidDefault,
  useDefaultCharacterPresetsVersion,
} from '../../utils/vaults/defaultCharacterPresets';
import {
  useCustomHairPresets,
} from '../../utils/vaults/customHairPresets';
import {
  createMakerRenderer,
  detectSoftwareGl,
  disposeObject3D,
  initMakerRenderer,
  setupSceneEnvironment,
} from '../../three/islandScene';
import {
  createDefaultRigSettings,
  inspectModelSkeleton,
  ProceduralRigController,
} from '../../three/animation/proceduralRigAnimator';
import {
  isWebGPUFallbackAdapter,
} from '../../three/rendering/webglUtils';
import {
  applyVertexPaintStrokesToObject,
  generateOrganicDappleStroke,
  prepareObjectForVertexPainting,
  resetObjectVertexPaint,
  type VertexPaintBrushSettings,
} from '../../three/rendering/vertexPainter';
import {
  MakerVertexPaintSession,
} from '../../three/rendering/vertexPaintViewportHelper';
import {
  applyFurDensityHeatmapPreview,
  clearFurDensityHeatmapPreview,
  MakerFurDensityPaintSession,
  type FurDensityBrushSettings,
} from '../../three/rendering/furDensityPainter';
import {
  VertexPaintInspector,
} from './VertexPaintInspector';
import {
  applyPbrTextureToObject3D,
  CreatureTextureModal,
  type CreatureTextureSettings,
} from '../character/CreatureTextureModal';
import { HumanoidSilhouettePicker } from './characterMaker/HumanoidSilhouettePicker';
import {
  mountCharacterMakerWardrobe,
  type CharacterMakerWardrobeHandle,
} from '../../three/clothing/conformingGarmentBuilder';
import type {
  CharacterBodyPartKey,
  CharacterEarStyle,
  CharacterHandStyle,
  CharacterMakerDoc,
  CharacterMuzzleConfig,
  CharacterPresetId,
  CharacterFurDensityStamp,
  CharacterTailStyle,
  CustomAssetMeta,
  VertexPaintStroke,
} from '../../types/maker';
import { InspectorTab, PreviewAnimMode, CameraPreset, BODY_PART_ITEMS, ANIM_OPTIONS } from './characterMaker/constants';
import { applyMainBodyColor, getLimbProfile, setLimbProfile } from './characterMaker/helpers';
import { BrowRidgeToolSection, createSliderRowRenderer, renderColorRowControl } from './characterMaker/uiControls';
import { BodyTab } from './characterMaker/tabs/BodyTab';
import { LimbsTab } from './characterMaker/tabs/LimbsTab';
import { ExtrasTab } from './characterMaker/tabs/ExtrasTab';
import { CoatTab } from './characterMaker/tabs/CoatTab';
import { EyesFaceTab } from './characterMaker/tabs/EyesFaceTab';
import {
  EMBOSSED_PANEL_CLASS,
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARKER,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from './DrawnWorldIcons';

export interface CharacterMakerModalProps {
  store: MakerStore;
  initialAssetId?: string | null;
  onClose: () => void;
}

export const CharacterMakerModal: React.FC<CharacterMakerModalProps> = ({
  store,
  initialAssetId = null,
  onClose,
}) => {
  const [editingAssetId, setEditingAssetId] = useState<string | null>(initialAssetId);
  const [charName, setCharName] = useState<string>('Stylized Humanoid');
  const [doc, setDoc] = useState<CharacterMakerDoc>(() => createCharacterPresetDoc('stylizedHumanoid'));
  const [showingSketchModal, setShowingSketchModal] = useState<boolean>(false);
  const [undoStack, setUndoStack] = useState<CharacterMakerDoc[]>([]);
  const [redoStack, setRedoStack] = useState<CharacterMakerDoc[]>([]);

  const [activePart, setActivePart] = useState<CharacterBodyPartKey>('upperLeg');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('body');
  const customHairPresets = useCustomHairPresets();
  const [hairEditSide, setHairEditSide] = useState<'both' | 'left' | 'right'>('both');
  const [facialHairSubTab, setFacialHairSubTab] = useState<'mustache' | 'beard' | 'sideburns' | 'stubble'>('mustache');
  const [mustacheEditSide, setMustacheEditSide] = useState<'both' | 'left' | 'right'>('both');
  const [eyeEditSide, setEyeEditSide] = useState<'both' | 'left' | 'right'>('both');
  const [browRidgeEditSide, setBrowRidgeEditSide] = useState<'both' | 'left' | 'right'>('both');
  const [eyebrowEditSide, setEyebrowEditSide] = useState<'both' | 'left' | 'right'>('both');
  const [mouthEditSide, setMouthEditSide] = useState<'both' | 'left' | 'right'>('both');
  const [saveHairOpen, setSaveHairOpen] = useState(false);
  const [customHairName, setCustomHairName] = useState('');
  const [animMode, setAnimMode] = useState<PreviewAnimMode>('idle');
  const [paintStrokes, setPaintStrokes] = useState<VertexPaintStroke[]>(
    () => (doc.vertexPaintStrokes ? JSON.parse(JSON.stringify(doc.vertexPaintStrokes)) : [])
  );
  const [paintRedoStack, setPaintRedoStack] = useState<VertexPaintStroke[]>([]);
  const [paintTool, setPaintTool] = useState<'paint' | 'orbit'>('paint');
  const [spaceOrbiting, setSpaceOrbiting] = useState(false);
  const [paintBrush, setPaintBrush] = useState<VertexPaintBrushSettings>({
    mode: 'paint',
    target: 'all',
    radius: 0.22,
    opacity: 0.72,
    softness: 0.45,
    color: '#7C5CFF',
    hueShift: 0,
    saturationShift: 0,
    valueShift: 0,
    hueJitter: 18,
  });
  const paintStrokesRef = useRef<VertexPaintStroke[]>(paintStrokes);
  const [textureModalOpen, setTextureModalOpen] = useState(false);
  const [selectedExtremity, setSelectedExtremity] = useState<'hands' | 'feet' | null>(null);
  const [textureSettings, setTextureSettings] = useState<CreatureTextureSettings>(() => ({
    color: doc.head.color || '#F2C6A0',
    customColorDataUrl: null,
    roughness: 0.64,
    metalness: 0.0,
    emissiveGlow: 0.0,
    bumpPreset: 'smooth',
    bumpDepth: 0.048,
    customBumpDataUrl: null,
  }));
  const textureSettingsRef = useRef(textureSettings);
  textureSettingsRef.current = textureSettings;
  const textureDirtyRef = useRef(false);

  useEffect(() => {
    if (!textureDirtyRef.current) return;
    applyPbrTextureToObject3D(studioRef.current?.charHolder, textureSettings);
  }, [textureSettings]);
  paintStrokesRef.current = paintStrokes;

  const [densityPaintActive, setDensityPaintActive] = useState(false);
  const [densityPaintTool, setDensityPaintTool] = useState<'paint' | 'orbit'>('paint');
  const [densityHeatmapVisible, setDensityHeatmapVisible] = useState(true);
  const [densityRedoStack, setDensityRedoStack] = useState<CharacterFurDensityStamp[]>([]);
  const [densityBrush, setDensityBrush] = useState<FurDensityBrushSettings>({
    mode: 'add',
    radius: 0.13,
    strength: 0.58,
    mirrorX: true,
  });

  const isFurCoatMode = Boolean(
    doc.surfaceCoat?.mode &&
      (doc.surfaceCoat.mode.startsWith('fur') || doc.surfaceCoat.mode.startsWith('feathers'))
  );
  const isDensityBrushActive =
    inspectorTab === 'coat' && isFurCoatMode && densityPaintActive && densityPaintTool === 'paint';

  const [showSkeleton, setShowSkeleton] = useState(false);
  const [showPartHighlights, setShowPartHighlights] = useState(true);
  const [crispResMode, setCrispResMode] = useState(true);
  const [isSliderActive, setIsSliderActive] = useState(false);
  const [previewHeldObject, setPreviewHeldObject] = useState(false);
  const lastBuiltStructureKeyRef = useRef<string | null>(null);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset | null>('fullBody');
  const [cameraNonce, setCameraNonce] = useState(0);
  const initialCamAppliedRef = useRef(false);
  const pendingFocusPartRef = useRef<CharacterBodyPartKey | null>(null);
  const [showLoadMenu, setShowLoadMenu] = useState(false);
  const [showActionsMenu, setShowActionsMenu] = useState(false);
  const [showViewPopover, setShowViewPopover] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [, setMeshStats] = useState<{ verts: number; tris: number; bones: number }>({
    verts: 0,
    tris: 0,
    bones: 0,
  });

  const flashToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);

  const savedCharacters = useMemo(
    () => store.customAssets.filter((a) => a.category === 'character'),
    [store.customAssets]
  );

  const loadExistingCharacter = useCallback(
    (asset: CustomAssetMeta) => {
      setEditingAssetId(asset.id);
      setCharName(asset.name);
      setUndoStack([]);
      setRedoStack([]);
      setShowLoadMenu(false);
      setHairEditSide('both');
      setMustacheEditSide('both');
      setEyeEditSide('both');
      setEyebrowEditSide('both');
      setMouthEditSide('both');
      if (asset.characterRecipe) {
        const cloned = JSON.parse(JSON.stringify(asset.characterRecipe)) as CharacterMakerDoc;
        setDoc(cloned);
        const loadedStrokes = asset.vertexPaintStrokes ?? cloned.vertexPaintStrokes ?? [];
        setPaintStrokes(JSON.parse(JSON.stringify(loadedStrokes)) as VertexPaintStroke[]);
        setPaintRedoStack([]);
        flashToast(`Loaded "${asset.name}" into Character Maker`);
      } else {
        setPaintStrokes(
          asset.vertexPaintStrokes ? (JSON.parse(JSON.stringify(asset.vertexPaintStrokes)) as VertexPaintStroke[]) : []
        );
        setPaintRedoStack([]);
        flashToast(`"${asset.name}" is an imported GLB — save creates a new Character Maker rig`);
      }
    },
    [flashToast]
  );

  useEffect(() => {
    if (!initialAssetId) return;
    const found = store.customAssets.find((a) => a.id === initialAssetId);
    if (found) {
      loadExistingCharacter(found);
    }
  }, [initialAssetId]);

  const updateDoc = useCallback(
    (updater: (prev: CharacterMakerDoc) => CharacterMakerDoc, recordHistory = false) => {
      setDoc((prev) => {
        if (recordHistory) {
          setUndoStack((h) => [...h.slice(-24), JSON.parse(JSON.stringify(prev)) as CharacterMakerDoc]);
          setRedoStack([]);
        }
        return updater(prev);
      });
    },
    []
  );

  const handleUndo = () => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setRedoStack((r) => [JSON.parse(JSON.stringify(doc)) as CharacterMakerDoc, ...r.slice(0, 24)]);
      setDoc(last);
      return prev.slice(0, -1);
    });
  };

  const handleRedo = () => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[0];
      setUndoStack((u) => [...u, JSON.parse(JSON.stringify(doc)) as CharacterMakerDoc]);
      setDoc(next);
      return prev.slice(1);
    });
  };

  const speciesDefaultsVersion = useDefaultCharacterPresetsVersion();
  const activeSpeciesId: CharacterPresetId = doc.presetId ?? 'standardHumanoid';
  const activeSpeciesInfo = CHARACTER_PRESETS.find((p) => p.id === activeSpeciesId) ?? CHARACTER_PRESETS[0];
  const hasCustomSpeciesDefault = hasSavedCharacterSpeciesDefault(activeSpeciesId);
  const hasCustomStylizedDefault = hasSavedStylizedHumanoidDefault();
  const hasCustomRealisticDefault = hasSavedRealisticHumanoidDefault();

  const applyPreset = (presetId: CharacterPresetId) => {
    const info = CHARACTER_PRESETS.find((p) => p.id === presetId);
    const next = createCharacterPresetDoc(presetId);
    const wasCustomized = hasSavedCharacterSpeciesDefault(presetId);
    setHairEditSide('both');
    setMustacheEditSide('both');
    setEyeEditSide('both');
    setEyebrowEditSide('both');
    setMouthEditSide('both');
    updateDoc(() => next, true);
    setPaintStrokes(
      Array.isArray(next.vertexPaintStrokes)
        ? (JSON.parse(JSON.stringify(next.vertexPaintStrokes)) as VertexPaintStroke[])
        : []
    );
    setPaintRedoStack([]);
    if (info) setCharName(info.name);
    flashToast(
      wasCustomized
        ? `Loaded your saved "${info?.name ?? presetId}" species default`
        : `Loaded "${info?.name ?? presetId}" preset`
    );
  };

  const handleSaveAsSpeciesDefault = () => {
    const strokesToSave = paintStrokes.length > 0 ? paintStrokes : undefined;
    const docToSave: CharacterMakerDoc = {
      ...doc,
      presetId: activeSpeciesId,
      vertexPaintStrokes: strokesToSave,
    };
    saveCharacterSpeciesDefault(activeSpeciesId, docToSave, charName);
    flashToast(`Saved as "${activeSpeciesInfo.name}" species default in dropdown!`);
  };

  const handleOverwritePreset = (targetPresetId: CharacterPresetId) => {
    const targetInfo = CHARACTER_PRESETS.find((p) => p.id === targetPresetId);
    const strokesToSave = paintStrokes.length > 0 ? paintStrokes : undefined;
    const docToSave: CharacterMakerDoc = {
      ...doc,
      presetId: targetPresetId,
      vertexPaintStrokes: strokesToSave,
    };
    saveCharacterSpeciesDefault(targetPresetId, docToSave, charName);
    flashToast(`Overwrote "${targetInfo?.name ?? targetPresetId}" preset default in dropdown!`);
  };

  const handleResetSpeciesDefault = () => {
    resetCharacterSpeciesDefault(activeSpeciesId);
    const factory = activeSpeciesInfo.build();
    updateDoc(() => factory, true);
    setPaintStrokes([]);
    setPaintRedoStack([]);
    flashToast(`Reset "${activeSpeciesInfo.name}" back to factory preset`);
  };

  const handleSaveAsHumanoidStyleDefault = (style: 'stylized' | 'realistic') => {
    const targetPresetId: CharacterPresetId =
      style === 'stylized' ? 'stylizedHumanoid' : 'standardHumanoid';
    const strokesToSave = paintStrokes.length > 0 ? paintStrokes : undefined;
    const docToSave: CharacterMakerDoc = {
      ...doc,
      presetId: targetPresetId,
      humanoidStyle: style,
      vertexPaintStrokes: strokesToSave,
    };
    if (style === 'stylized') {
      saveStylizedHumanoidDefault(docToSave, charName);
    } else {
      saveRealisticHumanoidDefault(docToSave, charName);
    }
    updateDoc(
      (prev) => ({
        ...prev,
        presetId: targetPresetId,
        humanoidStyle: style,
      }),
      false
    );
    flashToast(
      style === 'stylized'
        ? 'Saved as Stylized Default! Internal AI will draw on this for Stylized characters.'
        : 'Saved as Realistic Default! Internal AI will draw on this for Realistic characters.'
    );
  };

  const handleResetHumanoidStyleDefault = (style: 'stylized' | 'realistic') => {
    const targetPresetId: CharacterPresetId =
      style === 'stylized' ? 'stylizedHumanoid' : 'standardHumanoid';
    if (style === 'stylized') {
      resetStylizedHumanoidDefault();
    } else {
      resetRealisticHumanoidDefault();
    }
    if (doc.presetId === targetPresetId) {
      const factoryInfo = CHARACTER_PRESETS.find((p) => p.id === targetPresetId);
      if (factoryInfo) {
        updateDoc(() => factoryInfo.build(), true);
        setPaintStrokes([]);
        setPaintRedoStack([]);
      }
    }
    flashToast(
      style === 'stylized'
        ? 'Reset Stylized Default back to factory'
        : 'Reset Realistic Default back to factory'
    );
  };

  const randomizeCharacter = () => {
    const presetPool = CHARACTER_PRESETS;
    const pick = presetPool[Math.floor(Math.random() * presetPool.length)].build();
    const hues = ['#3B82F6', '#10B981', '#F59E0B', '#EC4899', '#7C5CFF', '#EF4444', '#14B8A6', '#D97706', '#C084FC'];
    const cMain = hues[Math.floor(Math.random() * hues.length)];
    const cAcc = hues[Math.floor(Math.random() * hues.length)];
    const earList: CharacterEarStyle[] = [
      'rabbitLong', 'rabbitFloppy', 'squirrelRound', 'catFoxTriangle',
      'dogFloppy', 'horsePerked', 'human', 'elfPointed', 'animalPerk', 'bat', 'antennae',
    ];
    const handList: CharacterHandStyle[] = ['fingers5', 'fingers4', 'fingers3', 'paw', 'claw', 'hoof'];
    const tailList: CharacterTailStyle[] = [
      'none', 'bunnyCotton', 'squirrelPlume', 'horseTail', 'catTail',
      'foxBrush', 'lionTail', 'geckoTail', 'dragonTail', 'birdTail', 'bulbTip', 'fluffy',
    ];
    setPaintStrokes([]);
    setPaintRedoStack([]);
    updateDoc(
      () => ({
        ...pick,
        blendSmoothness: Number((0.052 + Math.random() * 0.048).toFixed(3)),
        torso: { ...pick.torso, color: cMain },
        belly: { ...pick.belly, color: cAcc },
        tailStyle: tailList[Math.floor(Math.random() * tailList.length)],
        earStyle: earList[Math.floor(Math.random() * earList.length)],
        handStyle: handList[Math.floor(Math.random() * handList.length)],
        eyeFlatness: Number((0.28 + Math.random() * 0.72).toFixed(2)),
        hornCount: Math.random() < 0.25 ? 2 : 0,
      }),
      true
    );
  };

  // ---------------------------------------------------------------------------
  // LIVE 3D CHARACTER RIG + SDF VIEWPORT
  // ---------------------------------------------------------------------------
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const studioRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: WebGPURenderer;
    controls: OrbitControls;
    charHolder: THREE.Group;
    built: BuiltCharacterAsset | null;
    wardrobeHandle: CharacterMakerWardrobeHandle | null;
    rigController: ProceduralRigController | null;
    skeletonHelper: THREE.SkeletonHelper | null;
    segmentOverlay: CharacterSegmentOverlayController | null;
    manualBlinkTimer: number;
    blinkLoopTimer: number;
    paintSession: MakerVertexPaintSession;
    furDensitySession: MakerFurDensityPaintSession;
    paintableMeshes: THREE.Mesh[];
    densityPaintMeshes: THREE.Mesh[];
    cameraFocusAnim: { targetPos: THREE.Vector3; targetLook: THREE.Vector3 } | null;
  } | null>(null);

  const latestRef = useRef({
    animMode,
    showSkeleton,
    activePart,
    showPartHighlights,
    autoBlink: doc.autoBlink,
    inspectorTab,
    paintTool,
    spaceOrbiting,
    paintBrush,
    showingSketchModal,
    isDensityBrushActive,
    densityPaintActive,
    densityHeatmapVisible,
    densityBrush,
    furDensityStrokes: doc.surfaceCoat?.furDensityStrokes ?? ([] as CharacterFurDensityStamp[]),
    previewHeldObject,
    handScale: doc.handScale,
    handGrip: doc.handGrip ?? 0.18,
  });
  latestRef.current = {
    animMode,
    showSkeleton,
    activePart,
    showPartHighlights,
    autoBlink: doc.autoBlink,
    inspectorTab,
    paintTool,
    spaceOrbiting,
    paintBrush,
    showingSketchModal,
    isDensityBrushActive,
    densityPaintActive,
    densityHeatmapVisible,
    densityBrush,
    furDensityStrokes: doc.surfaceCoat?.furDensityStrokes ?? [],
    previewHeldObject,
    handScale: doc.handScale,
    handGrip: doc.handGrip ?? 0.18,
  };

  const triggerManualBlink = useCallback(() => {
    const st = studioRef.current;
    if (st) {
      st.manualBlinkTimer = 0.001;
    }
  }, []);

  useEffect(() => {
    const container = viewportRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const width = container.clientWidth || 820;
    const height = container.clientHeight || 600;

    let renderer = createMakerRenderer(isSoftwareGl);
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftwareGl ? 1 : 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.92;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0E1A14');
    let envTex: THREE.Texture | null = null;

    const camera = new THREE.PerspectiveCamera(40, width / Math.max(1, height), 0.05, 120);
    camera.position.set(1.65, 1.35, 2.75);

    const hemi = new THREE.HemisphereLight('#F6FBF4', '#1E3326', 0.58);
    const key = new THREE.DirectionalLight('#FFF7E8', 1.22);
    key.position.set(4.5, 7.5, 5.5);
    key.castShadow = !isSoftwareGl;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 20;
    const rim = new THREE.DirectionalLight('#A7F3D0', 0.44);
    rim.position.set(-4, 3.5, -4);
    scene.add(hemi, key, rim);

    // Sculpting turntable pedestal
    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 1.05, 0.08, 48),
      new THREE.MeshStandardMaterial({ color: '#17291F', roughness: 0.78, metalness: 0.08 })
    );
    plinth.position.y = -0.04;
    plinth.receiveShadow = true;
    scene.add(plinth);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.96, 0.012, 10, 64),
      new THREE.MeshBasicMaterial({ color: '#F3C454', transparent: true, opacity: 0.42 })
    );
    ring.rotation.x = Math.PI * 0.5;
    ring.position.y = 0.002;
    scene.add(ring);

    const grid = new THREE.GridHelper(6, 12, '#2B4B39', '#182C21');
    grid.position.y = -0.002;
    scene.add(grid);

    const charHolder = new THREE.Group();
    scene.add(charHolder);

    const createControls = (domEl: HTMLElement) => {
      domEl.style.touchAction = 'none';
      const c = new OrbitControls(camera, domEl);
      c.target.set(0, 0.78, 0);
      c.enableDamping = !isSoftwareGl;
      c.dampingFactor = 0.08;
      c.minDistance = 0.35;
      c.maxDistance = 12;
      c.maxPolarAngle = Math.PI * 0.54;
      c.update();
      return c;
    };
    let controls = createControls(renderer.domElement);
    const paintSession = new MakerVertexPaintSession(scene);
    const furDensitySession = new MakerFurDensityPaintSession(scene);

    const state = {
      scene,
      camera,
      renderer,
      controls,
      charHolder,
      built: null as BuiltCharacterAsset | null,
      wardrobeHandle: null as CharacterMakerWardrobeHandle | null,
      rigController: null as ProceduralRigController | null,
      skeletonHelper: null as THREE.SkeletonHelper | null,
      segmentOverlay: null as CharacterSegmentOverlayController | null,
      manualBlinkTimer: 0,
      blinkLoopTimer: 2.2,
      paintSession,
      furDensitySession,
      paintableMeshes: [] as THREE.Mesh[],
      densityPaintMeshes: [] as THREE.Mesh[],
      cameraFocusAnim: null as { targetPos: THREE.Vector3; targetLook: THREE.Vector3 } | null,
    };
    controls.addEventListener('start', () => {
      state.cameraFocusAnim = null;
    });
    studioRef.current = state;

    const onPointerDown = (e: PointerEvent) => {
      const cur = latestRef.current;
      if (e.button !== 0 || !state.built?.root || cur.spaceOrbiting) return;

      if (cur.inspectorTab === 'paint' && cur.paintTool === 'paint') {
        const started = state.paintSession.handlePointerDown({
          event: e,
          domEl: state.renderer.domElement,
          camera,
          paintRoot: state.built.root,
          paintableMeshes: state.paintableMeshes,
          brush: cur.paintBrush,
        });
        if (started) e.stopPropagation();
        return;
      }

      if (cur.isDensityBrushActive) {
        const started = state.furDensitySession.handlePointerDown({
          event: e,
          domEl: state.renderer.domElement,
          camera,
          paintRoot: state.built.root,
          targetMeshes: state.densityPaintMeshes,
          existingStrokes: cur.furDensityStrokes,
          brush: cur.densityBrush,
          showPreview: cur.densityHeatmapVisible,
        });
        if (started) e.stopPropagation();
      }
    };

    const onPointerHoverCursor = (e: PointerEvent) => {
      const cur = latestRef.current;
      const isPaintingNow =
        cur.inspectorTab === 'paint' && cur.paintTool === 'paint' && !cur.spaceOrbiting;
      if (isPaintingNow && state.built?.root && !state.paintSession.brushing) {
        state.paintSession.updateHoverCursor({
          event: e,
          domEl: state.renderer.domElement,
          camera,
          paintRoot: state.built.root,
          paintableMeshes: state.paintableMeshes,
          brush: cur.paintBrush,
        });
      } else if (!state.paintSession.brushing) {
        state.paintSession.hideCursor();
      }

      if (
        cur.isDensityBrushActive &&
        !cur.spaceOrbiting &&
        state.built?.root &&
        !state.furDensitySession.brushing
      ) {
        state.furDensitySession.updateHoverCursor({
          event: e,
          domEl: state.renderer.domElement,
          camera,
          paintRoot: state.built.root,
          targetMeshes: state.densityPaintMeshes,
          brush: cur.densityBrush,
        });
      } else if (!state.furDensitySession.brushing) {
        state.furDensitySession.hideCursor();
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const cur = latestRef.current;
      if (
        cur.inspectorTab === 'paint' &&
        cur.paintTool === 'paint' &&
        !cur.spaceOrbiting &&
        state.built?.root
      ) {
        state.paintSession.handlePointerMove({
          event: e,
          domEl: state.renderer.domElement,
          camera,
          paintRoot: state.built.root,
          paintableMeshes: state.paintableMeshes,
          brush: cur.paintBrush,
        });
      } else if (
        cur.isDensityBrushActive &&
        !cur.spaceOrbiting &&
        state.built?.root
      ) {
        state.furDensitySession.handlePointerMove({
          event: e,
          domEl: state.renderer.domElement,
          camera,
          paintRoot: state.built.root,
          targetMeshes: state.densityPaintMeshes,
          existingStrokes: cur.furDensityStrokes,
          brush: cur.densityBrush,
          showPreview: cur.densityHeatmapVisible,
        });
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (state.paintSession.brushing) {
        const completed = state.paintSession.finishStroke(state.renderer.domElement, e.pointerId);
        if (completed) {
          setPaintStrokes((prev) => [...prev, completed]);
          setPaintRedoStack([]);
        }
      }
      if (state.furDensitySession.brushing) {
        const completed = state.furDensitySession.finishStroke(state.renderer.domElement, e.pointerId);
        if (completed) {
          updateDoc((d) => {
            const curCoat = d.surfaceCoat ?? createDefaultSurfaceCoat();
            const prevStrokes = curCoat.furDensityStrokes ?? [];
            return {
              ...d,
              surfaceCoat: {
                ...curCoat,
                furDensityStrokes: [...prevStrokes, completed],
              },
            };
          }, true);
          setDensityRedoStack([]);
        }
      }
    };

    const attachCanvasPointerListeners = (domEl: HTMLElement) => {
      domEl.style.touchAction = 'none';
      domEl.addEventListener('pointerdown', onPointerDown);
      domEl.addEventListener('pointermove', onPointerHoverCursor);
    };
    const detachCanvasPointerListeners = (domEl: HTMLElement) => {
      domEl.removeEventListener('pointerdown', onPointerDown);
      domEl.removeEventListener('pointermove', onPointerHoverCursor);
    };

    attachCanvasPointerListeners(renderer.domElement);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);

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

      try {
        const cur = latestRef.current;
        const pauseAnimForPaint =
          cur.inspectorTab === 'paint' ||
          (cur.inspectorTab === 'coat' && cur.densityPaintActive);
        if (state.rigController) {
          if (cur.animMode === 'rest' || pauseAnimForPaint) {
            state.rigController.resetToRestPose();
            if (!pauseAnimForPaint) {
              state.rigController.updateSpeechAnimation(dt, true);
            }
          } else {
            state.rigController.update(dt, cur.animMode, 1.0);
          }
        }

        // Manual & Bind-Pose Blink override so Blink Test works even in Bind Pose!
        if (state.built && state.built.eyelids.length > 0 && !pauseAnimForPaint) {
          let blinkWeight = -1;
          if (state.manualBlinkTimer > 0) {
            state.manualBlinkTimer += dt;
            const dur = 0.22;
            if (state.manualBlinkTimer >= dur) {
              state.manualBlinkTimer = 0;
            } else {
              const u = state.manualBlinkTimer / dur;
              blinkWeight = u < 0.4 ? (u / 0.4) ** 2 : u < 0.55 ? 1 : 1 - ((u - 0.55) / 0.45) ** 2;
            }
          } else if (cur.animMode === 'rest' && cur.autoBlink) {
            state.blinkLoopTimer -= dt;
            if (state.blinkLoopTimer <= -0.18) {
              state.blinkLoopTimer = 2.6 + Math.random() * 2.5;
            } else if (state.blinkLoopTimer < 0) {
              const u = -state.blinkLoopTimer / 0.18;
              blinkWeight = Math.sin(u * Math.PI);
            } else {
              blinkWeight = 0;
            }
          }

          if (blinkWeight >= 0) {
            for (const lid of state.built.eyelids) {
              const frac = THREE.MathUtils.lerp(lid.restClosedFrac, 1, blinkWeight);
              lid.node.rotation.x = THREE.MathUtils.lerp(lid.minOpenRad, lid.maxCloseRad, frac);
            }
          }
        }

        if (state.skeletonHelper) {
          state.skeletonHelper.visible = cur.showSkeleton;
        }

        if (state.cameraFocusAnim) {
          const alpha = isSoftwareGl ? 1 : 1 - Math.exp(-10 * dt);
          camera.position.lerp(state.cameraFocusAnim.targetPos, alpha);
          state.controls.target.lerp(state.cameraFocusAnim.targetLook, alpha);
          if (
            camera.position.distanceToSquared(state.cameraFocusAnim.targetPos) < 1e-5 &&
            state.controls.target.distanceToSquared(state.cameraFocusAnim.targetLook) < 1e-5
          ) {
            camera.position.copy(state.cameraFocusAnim.targetPos);
            state.controls.target.copy(state.cameraFocusAnim.targetLook);
            state.cameraFocusAnim = null;
          }
        }

        state.controls.update();
        if (!cur.showingSketchModal) {
          renderer.render(scene, camera);
        }
      } catch {
        // ignore transient draw error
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
      detachCanvasPointerListeners(state.renderer.domElement);
      controls.dispose();
      envTex?.dispose();
      envTex = null;
      try {
        renderer.dispose();
      } catch {
        // ignore
      }
      renderer = createMakerRenderer(isSoftwareGl, true);
      renderer.setSize(container.clientWidth || 820, container.clientHeight || 600);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftwareGl ? 1 : 2));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      container.innerHTML = '';
      container.appendChild(renderer.domElement);
      controls = createControls(renderer.domElement);
      controls.addEventListener('start', () => {
        state.cameraFocusAnim = null;
      });
      attachCanvasPointerListeners(renderer.domElement);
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
        envTex = setupSceneEnvironment(scene, renderer);
      }
      tick();
    })();

    const ro = new ResizeObserver(() => {
      if (disposed) return;
      const w = container.clientWidth || 820;
      const h = container.clientHeight || 600;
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
      detachCanvasPointerListeners(state.renderer.domElement);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      state.segmentOverlay?.dispose();
      state.segmentOverlay = null;
      state.wardrobeHandle?.dispose();
      state.wardrobeHandle = null;
      state.paintSession.dispose(scene);
      state.furDensitySession.dispose(scene);
      state.controls.dispose();
      disposeObject3D(charHolder);
      envTex?.dispose();
      try {
        renderer.dispose();
      } catch {
        // ignore
      }
      studioRef.current = null;
    };
  }, []);

  const syncPreviewGripProp = useCallback(
    (
      root: THREE.Object3D | null | undefined,
      visible: boolean,
      handScale: number,
      rigCtrl?: ProceduralRigController | null
    ) => {
      if (!root) return;
      const pocket = root.getObjectByName('RightHandGripPocket');
      if (!pocket) return;
      const existing = pocket.getObjectByName('CharMaker_PreviewGripProp');
      if (existing) {
        existing.removeFromParent();
        disposeObject3D(existing);
      }
      if (!visible) {
        rigCtrl?.setHandObjectRadius('right', 0);
        return;
      }
      const hs = Math.max(0.5, handScale || 1);
      const handleRadius =
        typeof pocket.userData?.handleRadius === 'number' && pocket.userData.handleRadius > 0
          ? pocket.userData.handleRadius
          : 0.022 * hs;
      const prop = new THREE.Group();
      prop.name = 'CharMaker_PreviewGripProp';
      const handleMat = new THREE.MeshStandardMaterial({
        color: '#8B5A2B',
        roughness: 0.62,
        metalness: 0.08,
      });
      const brassMat = new THREE.MeshStandardMaterial({
        color: '#F59E0B',
        roughness: 0.32,
        metalness: 0.72,
      });
      // Cylinder runs along local Y of RightHandGripPocket (the transverse thumb-to-pinky palm axis)
      // Radius matches pocket.userData.handleRadius 1:1 with the non-penetrating grip solver.
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(handleRadius, handleRadius, 0.34 * hs, 18),
        handleMat
      );
      shaft.castShadow = true;
      shaft.receiveShadow = true;
      const guard = new THREE.Mesh(
        new THREE.CylinderGeometry(handleRadius * 1.55, handleRadius * 1.55, 0.024 * hs, 16),
        brassMat
      );
      guard.position.y = 0.095 * hs;
      guard.castShadow = true;
      const pommel = new THREE.Mesh(
        new THREE.SphereGeometry(handleRadius * 1.25, 14, 12),
        brassMat
      );
      pommel.position.y = -0.175 * hs;
      pommel.castShadow = true;
      prop.add(shaft, guard, pommel);
      pocket.add(prop);
      rigCtrl?.setHandObjectRadius('right', handleRadius);
    },
    []
  );

  // Rebuild SDF Marching Cubes + Rig whenever doc or resolution changes
  // Fast-path: changing only doc.handGrip updates the articulated hand rig at 60fps with zero SDF rebuild!
  useEffect(() => {
    const st = studioRef.current;
    if (!st) return;

    const docStructureKey = JSON.stringify({
      ...doc,
      handGrip: undefined,
      voiceProfile: undefined,
      wardrobe: undefined,
      wardrobeConformNonce: undefined,
    });
    if (
      st.built &&
      st.rigController &&
      lastBuiltStructureKeyRef.current === docStructureKey
    ) {
      const g = THREE.MathUtils.clamp(doc.handGrip ?? 0.18, 0, 1);
      st.built.root.userData.defaultHandGrip = g;
      st.rigController.setBaseHandGrip(g);
      return;
    }

    const targetRes = isSliderActive
      ? 36
      : doc.sculptData?.enabled
      ? Math.max(crispResMode ? 64 : 44, Math.min(78, doc.sculptData.resolution))
      : crispResMode
      ? 64
      : 44;
    const delayMs = isSliderActive ? 12 : 45;

    const timer = window.setTimeout(() => {
      lastBuiltStructureKeyRef.current = docStructureKey;
      st.wardrobeHandle?.dispose();
      st.wardrobeHandle = null;
      const built = buildCharacterRigAndMesh(doc, targetRes, true, false);
      st.segmentOverlay?.dispose();
      st.segmentOverlay = null;
      if (st.skeletonHelper) {
        st.scene.remove(st.skeletonHelper);
        st.skeletonHelper.dispose();
        st.skeletonHelper = null;
      }
      disposeObject3D(st.charHolder);
      st.charHolder.clear();
      st.charHolder.add(built.root);

      if (!initialCamAppliedRef.current) {
        initialCamAppliedRef.current = true;
        st.charHolder.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(st.charHolder);
        if (!box.isEmpty()) {
          const center = new THREE.Vector3();
          box.getCenter(center);
          const size = new THREE.Vector3();
          box.getSize(size);
          const maxDim = Math.max(size.x, size.y, size.z);
          const fov = st.camera.fov * (Math.PI / 180);
          let dist = (maxDim * 1.5) / Math.sin(fov / 2);
          dist = Math.max(1.8, Math.min(6.5, dist));
          st.controls.target.copy(center);
          st.camera.position.set(center.x + dist * 0.52, center.y + size.y * 0.15, center.z + dist * 0.82);
          st.controls.update();
        }
      }

      const helper = new THREE.SkeletonHelper(built.root);
      helper.visible = latestRef.current.showSkeleton;
      st.scene.add(helper);

      const info = inspectModelSkeleton(built.root);
      const baseDefaults = createDefaultRigSettings(info, false);
      const savedAsset = editingAssetId
        ? store.customAssets.find((a) => a.id === editingAssetId)
        : undefined;
      const savedRig = savedAsset?.rigSettings;
      const rigSettings = computeCharacterMakerRigSettings(
        doc,
        baseDefaults,
        savedRig,
        true
      );
      const rigCtrl = new ProceduralRigController(
        st.charHolder,
        built.root,
        rigSettings,
        savedAsset?.customAnimations,
        savedAsset?.defaultSlotPresets
      );
      rigCtrl.setBaseHandGrip(doc.handGrip ?? 0.18);
      rigCtrl.setSpeechOwnerKey('characterMaker_preview');

      st.built = built;
      st.skeletonHelper = helper;
      st.rigController = rigCtrl;
      syncPreviewGripProp(
        built.root,
        latestRef.current.previewHeldObject,
        doc.handScale,
        rigCtrl
      );
      st.paintableMeshes = prepareObjectForVertexPainting(built.root);
      const densityTargets: THREE.Mesh[] = [built.skinnedMesh];
      built.root.traverse((obj) => {
        if (
          obj !== built.skinnedMesh &&
          obj instanceof THREE.Mesh &&
          (Boolean(obj.userData?.isSculptedEar) ||
            obj.name === 'SculptedLeftRoundEar' ||
            obj.name === 'SculptedRightRoundEar')
        ) {
          densityTargets.push(obj);
        }
      });
      st.densityPaintMeshes = densityTargets;
      if (paintStrokesRef.current.length > 0) {
        applyVertexPaintStrokesToObject(built.root, paintStrokesRef.current);
      }
      if (textureDirtyRef.current) {
        applyPbrTextureToObject3D(st.charHolder, textureSettingsRef.current);
      }
      const curLatest = latestRef.current;
      if (
        curLatest.inspectorTab === 'coat' &&
        curLatest.densityPaintActive &&
        curLatest.densityHeatmapVisible
      ) {
        applyFurDensityHeatmapPreview(densityTargets, curLatest.furDensityStrokes);
      }
      st.segmentOverlay = createCharacterSegmentOverlay(
        built,
        latestRef.current.activePart,
        latestRef.current.showPartHighlights
      );
      if (doc.wardrobe && Object.values(doc.wardrobe).some(Boolean)) {
        st.wardrobeHandle = mountCharacterMakerWardrobe(built.root, doc.wardrobe);
      }
      setMeshStats({
        verts: built.vertexCount,
        tris: built.triangleCount,
        bones: built.bones.length,
      });
      if (pendingFocusPartRef.current) {
        const pendingPart = pendingFocusPartRef.current;
        pendingFocusPartRef.current = null;
        focusBodyPart(pendingPart);
      }
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [doc, crispResMode, isSliderActive, syncPreviewGripProp]);

  // Fast-path: mount/update conforming wardrobe & Reconform without rebuilding SDF body geometry
  useEffect(() => {
    const st = studioRef.current;
    if (!st?.built?.root) return;
    st.wardrobeHandle?.dispose();
    st.wardrobeHandle = null;
    if (doc.wardrobe && Object.values(doc.wardrobe).some(Boolean)) {
      st.wardrobeHandle = mountCharacterMakerWardrobe(st.built.root, doc.wardrobe);
    }
  }, [doc.wardrobe, doc.wardrobeConformNonce]);

  const handleReconformWardrobe = useCallback(() => {
    if (!doc.wardrobe || !Object.values(doc.wardrobe).some(Boolean)) return;
    updateDoc((d) => ({ ...d, wardrobeConformNonce: (d.wardrobeConformNonce ?? 0) + 1 }), false);
    flashToast('Re-conformed clothing to current body shape');
  }, [doc.wardrobe, flashToast, updateDoc]);

  // Toggle Preview Object in Hand without rebuilding character mesh
  useEffect(() => {
    const builtRoot = studioRef.current?.built?.root;
    if (builtRoot) {
      syncPreviewGripProp(
        builtRoot,
        previewHeldObject,
        doc.handScale,
        studioRef.current?.rigController
      );
    }
  }, [previewHeldObject, doc.handScale, syncPreviewGripProp]);

  // Update active part yellow highlight and segment boundary visibility without rebuilding mesh
  useEffect(() => {
    const ov = studioRef.current?.segmentOverlay;
    if (!ov) return;
    ov.setActivePart(activePart);
    ov.setVisible(showPartHighlights);
  }, [activePart, showPartHighlights]);

  // Replay non-destructive vertex paint strokes without rebuilding Marching Cubes
  useEffect(() => {
    const st = studioRef.current;
    const root = st?.built?.root;
    if (!st || !root || st.paintSession.brushing) return;
    resetObjectVertexPaint(root);
    if (paintStrokes.length > 0) {
      applyVertexPaintStrokesToObject(root, paintStrokes);
    }
  }, [paintStrokes]);

  // Live Fur Density Map heatmap preview toggle
  useEffect(() => {
    const st = studioRef.current;
    const root = st?.built?.root;
    if (!st || !root || st.furDensitySession.brushing) return;
    const showMap =
      inspectorTab === 'coat' &&
      isFurCoatMode &&
      densityPaintActive &&
      densityHeatmapVisible;
    if (showMap) {
      applyFurDensityHeatmapPreview(
        st.densityPaintMeshes,
        doc.surfaceCoat?.furDensityStrokes ?? []
      );
    } else {
      const restored = clearFurDensityHeatmapPreview(st.densityPaintMeshes);
      if (restored && paintStrokesRef.current.length > 0) {
        applyVertexPaintStrokesToObject(root, paintStrokesRef.current);
      }
    }
  }, [
    inspectorTab,
    isFurCoatMode,
    densityPaintActive,
    densityHeatmapVisible,
    doc.surfaceCoat?.furDensityStrokes,
  ]);

  // Turn off Fur Density Paint mode automatically if coat switches away from fur/feathers
  useEffect(() => {
    if (!isFurCoatMode && densityPaintActive) {
      setDensityPaintActive(false);
    }
  }, [isFurCoatMode, densityPaintActive]);

  // Toggle OrbitControls left-button delegation while painting in 3D (Vertex Paint OR Fur Density Map)
  useEffect(() => {
    const st = studioRef.current;
    if (!st) return;
    const paintBrushingActive =
      !spaceOrbiting &&
      ((inspectorTab === 'paint' && paintTool === 'paint') || isDensityBrushActive);
    st.controls.mouseButtons = {
      LEFT: paintBrushingActive ? (null as unknown as THREE.MOUSE) : THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.ROTATE,
    };
    st.controls.touches = {
      ONE: paintBrushingActive ? (null as unknown as THREE.TOUCH) : THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };
    if (!(inspectorTab === 'paint' && paintTool === 'paint' && !spaceOrbiting)) {
      st.paintSession.hideCursor();
    }
    if (!isDensityBrushActive || spaceOrbiting) {
      st.furDensitySession.hideCursor();
    }
  }, [inspectorTab, paintTool, spaceOrbiting, isDensityBrushActive]);

  // Paint & Fur Density keyboard shortcuts: Space to temporarily orbit, [ / ] to resize brush
  useEffect(() => {
    const anyPaintMode =
      inspectorTab === 'paint' || (inspectorTab === 'coat' && densityPaintActive && isFurCoatMode);
    if (!anyPaintMode) {
      setSpaceOrbiting(false);
      return;
    }
    const isTextInput = (el: EventTarget | null) =>
      el instanceof HTMLInputElement ||
      el instanceof HTMLTextAreaElement ||
      el instanceof HTMLSelectElement;
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTextInput(e.target)) return;
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        setSpaceOrbiting(true);
      } else if (e.key === '[') {
        if (inspectorTab === 'coat' && densityPaintActive) {
          setDensityBrush((prev) => ({
            ...prev,
            radius: Math.max(0.04, Number((prev.radius - 0.02).toFixed(2))),
          }));
        } else {
          setPaintBrush((prev) => ({
            ...prev,
            radius: Math.max(0.04, Number((prev.radius - 0.04).toFixed(2))),
          }));
        }
      } else if (e.key === ']') {
        if (inspectorTab === 'coat' && densityPaintActive) {
          setDensityBrush((prev) => ({
            ...prev,
            radius: Math.min(0.45, Number((prev.radius + 0.02).toFixed(2))),
          }));
        } else {
          setPaintBrush((prev) => ({
            ...prev,
            radius: Math.min(1.2, Number((prev.radius + 0.04).toFixed(2))),
          }));
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpaceOrbiting(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [inspectorTab, densityPaintActive, isFurCoatMode]);

  const focusBodyPart = useCallback((partKey: CharacterBodyPartKey) => {
    const st = studioRef.current;
    if (!st) return;
    const built = st.built;
    if (!built) {
      pendingFocusPartRef.current = partKey;
      return;
    }

    const anchor = built.partAnchors.find((a) => a.key === partKey)?.worldPos;
    const guides = built.segmentGuides?.filter((g) => g.partKey === partKey) ?? [];
    const isArmPart = partKey === 'upperArm' || partKey === 'lowerArm' || partKey === 'extraArm';
    const isLegPair = partKey === 'upperLeg' || partKey === 'lowerLeg' || partKey === 'extraLeg';

    const selectedGuides = isArmPart
      ? guides.filter((g) => {
          const avgX =
            g.rings.length > 0
              ? g.rings.reduce((acc, r) => acc + r.center[0], 0) / g.rings.length
              : 0;
          return avgX >= -0.02;
        })
      : guides;

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    const sampleGuides = selectedGuides.length > 0 ? selectedGuides : guides;
    for (const g of sampleGuides) {
      for (const r of g.rings) {
        const rad = Math.max(r.rx, r.rz, 0.04);
        minX = Math.min(minX, r.center[0] - rad);
        maxX = Math.max(maxX, r.center[0] + rad);
        minY = Math.min(minY, r.center[1] - rad);
        maxY = Math.max(maxY, r.center[1] + rad);
        minZ = Math.min(minZ, r.center[2] - rad);
        maxZ = Math.max(maxZ, r.center[2] + rad);
      }
    }

    const hasBounds = Number.isFinite(minX) && Number.isFinite(maxX);
    const center = new THREE.Vector3(
      hasBounds ? (minX + maxX) * 0.5 : anchor?.x ?? 0,
      hasBounds ? (minY + maxY) * 0.5 : anchor?.y ?? 0.9,
      hasBounds ? (minZ + maxZ) * 0.5 : anchor?.z ?? 0
    );
    if (isLegPair) {
      center.x = 0;
    } else if (anchor && !hasBounds) {
      center.copy(anchor);
    } else if (
      anchor &&
      (partKey === 'head' ||
        partKey === 'neck' ||
        partKey === 'belly' ||
        partKey === 'hips' ||
        partKey === 'torso')
    ) {
      center.x = anchor.x;
      center.z = anchor.z;
    }

    const extraPadY = partKey === 'head' ? 0.14 : partKey === 'headCrown' ? 0.1 : 0.06;
    const halfH = hasBounds ? Math.max(0.08, (maxY - minY) * 0.5 + extraPadY) : 0.22;
    const halfW = hasBounds ? Math.max(0.08, (maxX - minX) * 0.5 + 0.07) : 0.22;

    const minDistByPart: Record<CharacterBodyPartKey, number> = {
      head: 1.15,
      headCrown: 0.95,
      headJaw: 0.9,
      muzzle: 0.82,
      neck: 0.92,
      torso: 1.25,
      belly: 1.18,
      hips: 1.15,
      upperArm: 1.0,
      lowerArm: 0.95,
      upperLeg: 1.12,
      lowerLeg: 1.08,
      tail: 1.32,
      extraArm: 1.08,
      extraLeg: 1.22,
    };

    const halfFovRad = THREE.MathUtils.degToRad((st.camera.fov || 40) * 0.5);
    const tanHalfFov = Math.max(0.15, Math.tan(halfFovRad));
    const aspect = Math.max(0.6, st.camera.aspect || 1.3);
    const distV = (halfH * 2.2) / tanHalfFov;
    const distH = (halfW * 2.2) / (tanHalfFov * aspect);
    const minDist = minDistByPart[partKey] ?? 1.05;
    const dist = THREE.MathUtils.clamp(Math.max(distV, distH, minDist), minDist, 3.2);

    const dir = new THREE.Vector3(0.06, 0.06, 0.996);
    if (partKey === 'tail') {
      dir.set(0.62, 0.2, -0.76);
    } else if (partKey === 'extraLeg') {
      dir.set(0.45, 0.12, 0.88);
    } else if (partKey === 'muzzle') {
      dir.set(0.28, 0.05, 0.96);
    } else if (isArmPart) {
      dir.set(0.14, 0.06, 0.99);
    } else if (partKey === 'headJaw' || partKey === 'neck') {
      dir.set(0.08, 0.02, 0.996);
    } else if (partKey === 'headCrown') {
      dir.set(0.06, 0.14, 0.988);
    }
    dir.normalize();

    const targetPos = center.clone().addScaledVector(dir, dist);
    if (targetPos.y < 0.28) targetPos.y = 0.28;

    st.cameraFocusAnim = {
      targetPos,
      targetLook: center,
    };
  }, []);

  const selectBodyPart = useCallback(
    (partKey: CharacterBodyPartKey, openBodyTab = false) => {
      setActivePart(partKey);
      if (openBodyTab) {
        setInspectorTab('body');
      }
      setCameraPreset(null);
      focusBodyPart(partKey);
    },
    [focusBodyPart]
  );

  // Camera framing presets
  useEffect(() => {
    const st = studioRef.current;
    if (!st || !cameraPreset) return;
    const headAnchor = st.built?.partAnchors.find((a) => a.key === 'head')?.worldPos;
    const hy = headAnchor ? headAnchor.y : 1.35;

    const targetPos = new THREE.Vector3();
    const targetLook = new THREE.Vector3();
    if (cameraPreset === 'face') {
      targetPos.set(0.24, hy + 0.03, 1.05);
      targetLook.set(0, hy - 0.01, 0.08);
    } else if (cameraPreset === 'side') {
      targetPos.set(2.85, 1.05, 0.15);
      targetLook.set(0, 0.82, 0);
    } else if (cameraPreset === 'back') {
      targetPos.set(-0.35, 1.25, -2.75);
      targetLook.set(0, 0.82, 0);
    } else {
      targetPos.set(1.55, 1.32, 2.72);
      targetLook.set(0, 0.8, 0);
    }

    if (!initialCamAppliedRef.current) {
      initialCamAppliedRef.current = true;
      st.cameraFocusAnim = null;
      st.camera.position.copy(targetPos);
      st.controls.target.copy(targetLook);
      st.controls.update();
    } else {
      st.cameraFocusAnim = { targetPos, targetLook };
    }
  }, [cameraPreset, cameraNonce]);

  // Save rigged character .glb + characterRecipe to Chars (`category: 'character'`)
  const handleSaveCharacter = async (opts?: { asCopy?: boolean; placeNow?: boolean; setAsHero?: boolean }): Promise<string | null> => {
    const cleanName = charName.trim() || 'Custom Character';
    setSaving(true);
    try {
      const strokesToSave = paintStrokes.length > 0 ? paintStrokes : undefined;
      const docToSave: CharacterMakerDoc = {
        ...doc,
        vertexPaintStrokes: strokesToSave,
      };
      const { buffer, built } = await buildAndExportCharacterDocToGlb(docToSave, 54);
      const targetId = opts?.asCopy ? undefined : editingAssetId ?? undefined;
      const existingAsset = targetId
        ? store.customAssets.find((a) => a.id === targetId)
        : undefined;
      const saveInfo = inspectModelSkeleton(built.root);
      const saveBaseDefaults = createDefaultRigSettings(saveInfo, false);
      const rigSettingsToSave = computeCharacterMakerRigSettings(
        docToSave,
        saveBaseDefaults,
        existingAsset?.rigSettings,
        true
      );
      const meta = await store.saveGeneratedAsset({
        existingAssetId: targetId,
        name: cleanName,
        category: 'character',
        buffer,
        characterRecipe: docToSave,
        vertexPaintStrokes: strokesToSave,
        rigSettings: rigSettingsToSave,
        keepMetricScale: true,
      });
      setEditingAssetId(meta.id);
      flashToast(targetId ? `Updated "${meta.name}"` : `Saved "${meta.name}" to Chars`);

      if (opts?.setAsHero && store.currentProject) {
        store.updateProject('assign custom hero', (p) => ({
          ...p,
          heroCustomAssetId: meta.id,
        }));
        flashToast(`Assigned "${meta.name}" as your playable Hero!`);
      } else if (opts?.placeNow) {
        const hero = store.currentLevel?.entities.find((e) => e.kind === 'hero');
        const bx = hero ? Math.min(0.86, hero.position.x + 0.08) : 0.5;
        const by = hero ? Math.min(0.86, hero.position.y + 0.06) : 0.5;
        store.addEntity('npc', meta.name, { x: bx, y: by }, meta.id);
        flashToast(`Saved & dropped "${meta.name}" into level`);
      }
      return meta.id;
    } catch (err) {
      flashToast(err instanceof Error ? err.message : 'Character export failed');
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleOpenAttributesModal = async () => {
    const id = editingAssetId ?? (await handleSaveCharacter());
    if (id) {
      store.setAttributeModifierTarget({ kind: 'assetMeta', assetId: id });
    }
  };

  useRegisterStudioAiBridge({
    id: 'modal-character',
    context: 'character',
    title: `Character Maker · ${charName}`,
    subtitle: 'AI sculpts clay body proportions, face, coat & extras',
    saveLabel: 'Save to Chars',
    getSnapshot: () => ({
      name: charName,
      presetId: doc.presetId,
      humanoidStyle:
        doc.humanoidStyle ?? (doc.presetId === 'stylizedHumanoid' ? 'stylized' : 'realistic'),
      shoulderWidth: doc.shoulderWidth,
      shoulderDrape: doc.shoulderDrape,
      bellyForwardCurve: doc.bellyForwardCurve,
      hipWidth: doc.hipWidth,
      faceLowerWidth: doc.faceLowerWidth,
      faceLowerSquareness: doc.faceLowerSquareness,
      faceChinFlatten: doc.faceChinFlatten,
      noseOffsetX: doc.noseOffsetX,
      materialFinish: doc.materialFinish,
      detailMaterials: doc.detailMaterials,
      fingerThickness: doc.fingerThickness,
      fingertipPuff: doc.fingertipPuff,
      nostrilsEnabled: doc.nostrilsEnabled,
      nostrilStyle: doc.nostrilStyle,
      nostrilDepth: doc.nostrilDepth,
      nostrilEdgeSoftness: doc.nostrilEdgeSoftness,
      nostrilRimPuff: doc.nostrilRimPuff,
      nostrilRimWidth: doc.nostrilRimWidth,
      nostrilRimThickness: doc.nostrilRimThickness,
      nostrilSurfaceOffset: doc.nostrilSurfaceOffset,
      nostrilScaleX: doc.nostrilScaleX,
      nostrilScaleY: doc.nostrilScaleY,
      hairStyle: doc.hairStyle,
      earStyle: doc.earStyle,
      tailStyle: doc.tailStyle,
    }),
    applyResult: (raw, options) => {
      const res = sanitizeCharacterMakerResult(
        raw,
        options?.modifyExisting ? doc : undefined,
        options?.characterGuide,
        options?.prompt
      );
      setUndoStack((u) => [...u.slice(-24), doc]);
      if (!options?.modifyExisting) {
        setEditingAssetId(null);
      }
      setCharName(
        options?.modifyExisting && typeof raw.name !== 'string' ? charName : res.name
      );
      setDoc(res.doc);
      setPaintStrokes(
        Array.isArray(res.doc.vertexPaintStrokes)
          ? (JSON.parse(JSON.stringify(res.doc.vertexPaintStrokes)) as VertexPaintStroke[])
          : []
      );
      setPaintRedoStack([]);
      flashToast(res.summary);
      return res.summary;
    },
    saveAsset: async (suggestedName) => {
      if (suggestedName) setCharName(suggestedName);
      const id = await handleSaveCharacter();
      return id ? `Saved "${suggestedName || charName}" to Chars` : 'Save failed';
    },
  });

  const triggerDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const safeFileSlug = () =>
    (charName.trim() || 'custom-character')
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'custom-character';

  const handleExportCharacterJson = () => {
    const strokesToSave = paintStrokes.length > 0 ? paintStrokes : undefined;
    const payload = {
      format: 'maker-character-recipe',
      version: 1,
      name: charName.trim() || 'Custom Character',
      doc: { ...doc, vertexPaintStrokes: strokesToSave },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    triggerDownload(blob, `${safeFileSlug()}.makerchar.json`);
    setShowLoadMenu(false);
    flashToast(`Downloaded "${charName.trim() || 'Character'}" recipe (.makerchar.json)`);
  };

  const handleExportCharacterGlb = async () => {
    setSaving(true);
    try {
      const { buffer } = await buildAndExportCharacterDocToGlb(doc, 54);
      const blob = new Blob([buffer], { type: 'model/gltf-binary' });
      triggerDownload(blob, `${safeFileSlug()}.glb`);
      setShowLoadMenu(false);
      flashToast(`Downloaded rigged 3D model (.glb)`);
    } catch (err) {
      flashToast(err instanceof Error ? err.message : 'GLB download failed');
    } finally {
      setSaving(false);
    }
  };

  const handleImportCharacterFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as { name?: string; doc?: CharacterMakerDoc } & Partial<CharacterMakerDoc>;
      const importedDoc =
        parsed && typeof parsed === 'object' && parsed.doc && parsed.doc.head && parsed.doc.torso
          ? parsed.doc
          : parsed && parsed.head && parsed.torso
          ? (parsed as CharacterMakerDoc)
          : null;
      if (!importedDoc) {
        flashToast('Invalid character file — expected a .makerchar.json export');
        return;
      }
      const nextName =
        (typeof parsed.name === 'string' && parsed.name.trim()) ||
        file.name.replace(/\.(makerchar\.)?json$/i, '') ||
        'Imported Character';
      setEditingAssetId(null);
      setCharName(nextName);
      setPaintStrokes(
        Array.isArray(importedDoc.vertexPaintStrokes)
          ? (JSON.parse(JSON.stringify(importedDoc.vertexPaintStrokes)) as VertexPaintStroke[])
          : []
      );
      setPaintRedoStack([]);
      updateDoc(() => importedDoc, true);
      setShowLoadMenu(false);
      flashToast(`Loaded "${nextName}" from file — click Save to Chars to add to library`);
    } catch {
      flashToast('Could not read character JSON file');
    }
  };

  const ext = resolveCharacterExtras(doc);
  const activeProfile = getLimbProfile(doc, activePart);
  const startSliderDrag = () => setIsSliderActive(true);
  const endSliderDrag = () => setIsSliderActive(false);

  const applyMuzzleUpdate = (updater: (prev: CharacterMuzzleConfig) => CharacterMuzzleConfig, recordHistory = false) => {
    updateDoc((d) => {
      const nextMuzzle = updater(resolveCharacterExtras(d).muzzle);
      return {
        ...d,
        muzzle: nextMuzzle,
        snoutLength: nextMuzzle.preset === 'none' ? 0 : nextMuzzle.length,
        snoutWidth: nextMuzzle.segments[2].rx,
        snoutColor: nextMuzzle.color,
      };
    }, recordHistory);
  };

  const renderSliderRow = createSliderRowRenderer(startSliderDrag, endSliderDrag);
  const renderColorRow = renderColorRowControl;
  const renderBrowRidgeToolSection = () => (
    <BrowRidgeToolSection
      doc={doc}
      ext={ext}
      browRidgeEditSide={browRidgeEditSide}
      setBrowRidgeEditSide={setBrowRidgeEditSide}
      updateDoc={updateDoc}
      renderSliderRow={renderSliderRow}
      renderColorRow={renderColorRow}
    />
  );

  const activePartLabel =
    inspectorTab === 'limbs' && selectedExtremity
      ? selectedExtremity === 'hands'
        ? 'Hands & Grip'
        : 'Feet & Paws'
      : BODY_PART_ITEMS.find((b) => b.key === activePart)?.label ?? String(activePart);

  const isSculptMode =
    inspectorTab === 'body' || inspectorTab === 'limbs' || inspectorTab === 'extras';

  const inspectorTabHeading =
    inspectorTab === 'body'
      ? `PART SHAPER · ${activePartLabel.toUpperCase()}`
      : inspectorTab === 'limbs'
        ? 'HANDS, FEET & EXTRA LIMBS'
        : inspectorTab === 'extras'
          ? 'EARS, TAIL, HORNS & WINGS'
          : inspectorTab === 'eyes'
            ? 'FACE, EYES & VOICE'
            : inspectorTab === 'coat'
              ? 'HAIR, FUR & GEAR'
              : '3D SURFACE PAINT';

  const openTextureStudioForActivePart = () => {
    const partCol =
      activePart === 'muzzle'
        ? ext.muzzle.color
        : activePart === 'headCrown' && doc.headCrown
          ? doc.headCrown.color
          : activePart === 'headJaw' && doc.headJaw
            ? doc.headJaw.color
            : getLimbProfile(doc, activePart).color;
    const nextCol = partCol || doc.head.color;
    textureSettingsRef.current = { ...textureSettingsRef.current, color: nextCol };
    setTextureSettings((prev) => ({ ...prev, color: nextCol }));
    setTextureModalOpen(true);
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#C8DAC5] dark:bg-[#0A130D] text-slate-900 dark:text-[#EFE9DB] overflow-hidden">
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,.makerchar.json,application/json"
        onChange={(e) => void handleImportCharacterFile(e)}
        className="hidden"
      />

      {/* CLEAN FLOATING TOP STUDIO BAR (MATCHING MOTION MAKER) */}
      <header
        className={`shrink-0 mx-2.5 mt-2.5 px-3.5 py-2 rounded-2xl ${EMBOSSED_PANEL_CLASS} flex flex-wrap items-center justify-between gap-2 relative z-30`}
      >
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          {/* Studio Brand */}
          <div className="flex items-center gap-2 pr-2.5 border-r-2 border-[#365B43]/60 shrink-0">
            <div className="w-8 h-8 rounded-xl bg-[#F3C454] border-2 border-[#2F503B] text-[#171C18] flex items-center justify-center shadow-xs shrink-0">
              <User size={16} strokeWidth={2.5} />
            </div>
            <div className="leading-tight hidden sm:block">
              <div className="text-sm font-black uppercase tracking-wider text-slate-900 dark:text-[#F7F3E9]">
                Character Maker
              </div>
            </div>
          </div>

          {/* Recessed Hardware Archetype Switch: Two-Footed / Multi-Footed */}
          <div
            role="group"
            aria-label="Studio Archetype"
            className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43]"
          >
            <button
              type="button"
              className="px-2.5 py-1 rounded-lg text-xs font-black bg-[#F3C454] text-[#171C18] border border-[#2F503B] shadow-sm whitespace-nowrap"
            >
              Two-Footed
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                store.openMonsterMaker();
              }}
              className="px-2.5 py-1 rounded-lg text-xs font-extrabold text-slate-800 dark:text-[#DCE8DC] hover:bg-[#C3D8BF] dark:hover:bg-[#1B2F23] transition-colors whitespace-nowrap"
              title="Switch to Creature Maker for multi-footed creatures"
            >
              Multi-Footed
            </button>
          </div>

          {/* Focused Studio Mode Tabs */}
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43]">
            {(
              [
                { id: 'sculpt', label: 'Sculpt', active: isSculptMode, onClick: () => setInspectorTab('body') },
                { id: 'eyes', label: 'Face', active: inspectorTab === 'eyes', onClick: () => setInspectorTab('eyes') },
                { id: 'coat', label: 'Hair & Coat', active: inspectorTab === 'coat', onClick: () => setInspectorTab('coat') },
                {
                  id: 'paint',
                  label: paintStrokes.length > 0 ? `Paint (${paintStrokes.length})` : 'Paint',
                  active: inspectorTab === 'paint',
                  onClick: () => setInspectorTab('paint'),
                },
              ] as const
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={mode.onClick}
                className={`px-2.5 py-1 rounded-lg text-xs font-black transition-colors whitespace-nowrap ${
                  mode.active
                    ? 'bg-[#F3C454] text-[#171C18] border border-[#2F503B] shadow-sm'
                    : 'text-slate-800 dark:text-[#DCE8DC] hover:bg-[#C3D8BF] dark:hover:bg-[#1B2F23]'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>
        </div>

        {/* Right Controls: Undo/Redo, AI, Contextual Actions Popover, Primary Save CTA, Close */}
        <div className="flex items-center gap-1.5 shrink-0">
          {toast && (
            <span className="hidden xl:inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[#2BB673]/20 border border-[#2BB673] text-[#166E43] dark:text-[#4ADE80] text-[11px] font-extrabold max-w-[220px] truncate">
              <Check size={12} className="shrink-0" />
              <span className="truncate">{toast}</span>
            </span>
          )}

          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              onClick={handleUndo}
              disabled={undoStack.length === 0}
              title="Undo"
              className="h-8 w-8 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-slate-900 dark:text-[#EFE9DB] flex items-center justify-center disabled:opacity-35 hover:border-[#F3C454]"
            >
              <Undo2 size={14} />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              title="Redo"
              className="h-8 w-8 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-slate-900 dark:text-[#EFE9DB] flex items-center justify-center disabled:opacity-35 hover:border-[#F3C454]"
            >
              <Redo2 size={14} />
            </button>
          </div>

          <button
            type="button"
            onClick={() => requestOpenContextualAiModal('character')}
            title="AI Character Designer"
            className={`${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW} px-3 py-1.5 text-xs inline-flex items-center gap-1 whitespace-nowrap`}
          >
            <Sparkles size={13} />
            <span>AI</span>
          </button>

          {/* Contextual Actions Popover (keeps header clean & uncluttered) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setShowActionsMenu((v) => !v);
                setShowViewPopover(false);
              }}
              className={`${EMBOSSED_TAB_BASE} ${
                showActionsMenu ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
              } px-3 py-1.5 text-xs inline-flex items-center gap-1 whitespace-nowrap`}
            >
              <span>Actions</span>
              <ChevronDown size={12} />
            </button>
            {showActionsMenu && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setShowActionsMenu(false)} />
                <div
                  className={`absolute right-0 top-10 z-40 w-64 rounded-2xl ${EMBOSSED_PANEL_CLASS} p-2 space-y-1.5`}
                >
                  <div className="text-[10px] font-black uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB8A5] px-2 pt-0.5">
                    Use &amp; Place
                  </div>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      setShowActionsMenu(false);
                      void handleSaveCharacter({ setAsHero: true });
                    }}
                    className="w-full px-2.5 py-2 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] hover:bg-[#F3C454] hover:text-[#171C18] border border-[#365B43] text-xs font-extrabold text-left inline-flex items-center gap-2 transition-colors disabled:opacity-50"
                  >
                    <Check size={13} className="text-[#2BB673]" />
                    <span>Save &amp; Set as Hero</span>
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      setShowActionsMenu(false);
                      void handleSaveCharacter({ placeNow: true });
                    }}
                    className="w-full px-2.5 py-2 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] hover:bg-[#F3C454] hover:text-[#171C18] border border-[#365B43] text-xs font-extrabold text-left inline-flex items-center gap-2 transition-colors disabled:opacity-50"
                  >
                    <Plus size={13} className="text-[#2BB673]" />
                    <span>Save &amp; Drop in Level</span>
                  </button>
                  {editingAssetId && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => {
                        setShowActionsMenu(false);
                        void handleSaveCharacter({ asCopy: true });
                      }}
                      className="w-full px-2.5 py-2 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] hover:bg-[#F3C454] hover:text-[#171C18] border border-[#365B43] text-xs font-extrabold text-left inline-flex items-center gap-2 transition-colors disabled:opacity-50"
                    >
                      <Save size={13} />
                      <span>Save as New Copy</span>
                    </button>
                  )}

                  <div className="pt-1.5 border-t border-[#365B43]/50 text-[10px] font-black uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB8A5] px-2">
                    Studio Tools
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowActionsMenu(false);
                      setShowingSketchModal(true);
                    }}
                    className="w-full px-2.5 py-2 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] hover:bg-[#F3C454] hover:text-[#171C18] border border-[#365B43] text-xs font-extrabold text-left inline-flex items-center gap-2 transition-colors"
                  >
                    <Pencil size={13} />
                    <span>3D Sculpt &amp; Stamp</span>
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      setShowActionsMenu(false);
                      void handleOpenAttributesModal();
                    }}
                    className="w-full px-2.5 py-2 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] hover:bg-[#F3C454] hover:text-[#171C18] border border-[#365B43] text-xs font-extrabold text-left inline-flex items-center gap-2 transition-colors disabled:opacity-50"
                  >
                    <SlidersHorizontal size={13} />
                    <span>Attributes &amp; NPC Role</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowActionsMenu(false);
                      randomizeCharacter();
                    }}
                    className="w-full px-2.5 py-2 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] hover:bg-[#F3C454] hover:text-[#171C18] border border-[#365B43] text-xs font-extrabold text-left inline-flex items-center gap-2 transition-colors"
                  >
                    <Dices size={13} />
                    <span>Mutate / Randomize</span>
                  </button>

                  <div className="pt-1.5 border-t border-[#365B43]/50 space-y-1.5">
                    <div className="text-[10px] font-black uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB8A5] px-2">
                      Backup &amp; Export
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setShowActionsMenu(false);
                          fileInputRef.current?.click();
                        }}
                        className="h-8 px-2 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border border-[#365B43] hover:border-[#F3C454] text-[11px] font-extrabold inline-flex items-center justify-center gap-1"
                        title="Import .makerchar.json"
                      >
                        <Upload size={11} />
                        <span>Import</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowActionsMenu(false);
                          handleExportCharacterJson();
                        }}
                        className="h-8 px-2 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border border-[#365B43] hover:border-[#F3C454] text-[11px] font-extrabold inline-flex items-center justify-center gap-1"
                        title="Download editable .JSON"
                      >
                        <Download size={11} />
                        <span>.JSON</span>
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => {
                          setShowActionsMenu(false);
                          void handleExportCharacterGlb();
                        }}
                        className="h-8 px-2 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border border-[#365B43] hover:border-[#F3C454] text-[11px] font-extrabold inline-flex items-center justify-center gap-1 disabled:opacity-50"
                        title="Export rigged .GLB"
                      >
                        <Download size={11} />
                        <span>.GLB</span>
                      </button>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Primary Save CTA */}
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveCharacter()}
            className={`${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN} px-3.5 py-1.5 text-xs inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50`}
          >
            <Save size={13} />
            <span>{saving ? 'Rigging…' : editingAssetId ? 'Save Rig' : 'Save Character'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Character Maker"
            className="h-8 w-8 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-slate-900 dark:text-[#EFE9DB] flex items-center justify-center hover:bg-rose-500 hover:border-rose-600 hover:text-white transition-colors"
          >
            <X size={15} />
          </button>
        </div>
      </header>

      {/* MAIN 3-COLUMN FLOATING STUDIO BODY */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
        {/* LEFT DOCK: CHARACTER + BODY PARTS (Motion Maker Folder-Tab Style) */}
        <aside
          className={`w-full lg:w-[272px] xl:w-[288px] shrink-0 lg:my-3 lg:ml-3 rounded-2xl ${EMBOSSED_PANEL_CLASS} p-3 lg:overflow-y-auto maker-scroll space-y-3.5`}
        >
          {/* FOLDER TAB 1: CHARACTER */}
          <div>
            <div className="inline-block px-3 py-1 rounded-t-xl bg-[#F3C454] text-[#171C18] text-xs font-black uppercase tracking-wider border-2 border-b-0 border-[#2F503B]">
              Character
            </div>
            <div
              className="rounded-b-2xl rounded-tr-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] p-2.5 space-y-2.5"
              data-species-ver={speciesDefaultsVersion}
            >
              {/* Name + Saved Library Toggle */}
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={charName}
                  onChange={(e) => setCharName(e.target.value)}
                  placeholder="Character name…"
                  aria-label="Character name"
                  className="flex-1 min-w-0 h-8 px-2.5 rounded-xl bg-[#E6F0E4] dark:bg-[#15251B] border-2 border-[#365B43] text-xs font-extrabold text-slate-900 dark:text-[#F7F3E9] focus:outline-none focus:border-[#F3C454]"
                />
                <button
                  type="button"
                  onClick={() => setShowLoadMenu((v) => !v)}
                  className={`h-8 px-2 rounded-xl border-2 text-[11px] font-black inline-flex items-center gap-1 shrink-0 transition-colors ${
                    showLoadMenu
                      ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                      : 'bg-[#E6F0E4] dark:bg-[#15251B] border-[#365B43] text-slate-900 dark:text-[#EFE9DB] hover:border-[#F3C454]'
                  }`}
                  title="Saved characters library"
                >
                  <FolderOpen size={12} />
                  <span>{savedCharacters.length}</span>
                </button>
              </div>

              {/* Inline Contextual Saved Library Accordion (just like Motion Maker's Import / Library) */}
              {showLoadMenu && (
                <div className="p-2 rounded-xl bg-[#E6F0E4] dark:bg-[#15251B] border-2 border-[#F3C454]/70 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-black uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB8A5]">
                      Saved Characters
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingAssetId(null);
                        setCharName('Custom Character');
                        setPaintStrokes([]);
                        setPaintRedoStack([]);
                        updateDoc(() => createDefaultCharacterDoc(), true);
                        setShowLoadMenu(false);
                        flashToast('Started fresh blank character');
                      }}
                      className="text-[10.5px] font-black text-[#1D8A52] dark:text-[#F3C454] hover:underline"
                    >
                      + New Blank
                    </button>
                  </div>
                  <div className="space-y-1 max-h-40 overflow-y-auto maker-scroll pr-0.5">
                    {savedCharacters.length === 0 ? (
                      <div className="text-[11px] text-[#3C5C47] dark:text-[#9CB8A5] py-1">
                        No saved characters yet.
                      </div>
                    ) : (
                      savedCharacters.map((a) => {
                        const isCurrent = editingAssetId === a.id;
                        return (
                          <button
                            key={a.id}
                            type="button"
                            onClick={() => loadExistingCharacter(a)}
                            className={`w-full flex items-center gap-2 p-1.5 rounded-xl text-left border transition-colors ${
                              isCurrent
                                ? 'bg-[#F3C454]/20 border-[#F3C454]'
                                : 'border-transparent hover:bg-[#D1E2CE] dark:hover:bg-[#0F1C14]'
                            }`}
                          >
                            <AssetThumbnail customAsset={a} size={28} rounded="rounded-lg" />
                            <div className="min-w-0 flex-1">
                              <div className="text-[11px] font-extrabold truncate text-slate-900 dark:text-[#F7F3E9]">
                                {a.name}
                              </div>
                            </div>
                            {isCurrent && (
                              <span className="px-1.5 py-0.5 rounded-md bg-[#F3C454] text-[#171C18] text-[9px] font-black shrink-0">
                                Active
                              </span>
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {/* Humanoid Body Style Switcher: Stylized (New Blueprint) vs Realistic (Classic) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between px-0.5">
                  <span className="text-[10px] font-black uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB8A5]">
                    Body Style
                  </span>
                  <span className="text-[9px] font-bold text-[#3C5C47] dark:text-[#8FB29C]">
                    {(doc.humanoidStyle ?? (doc.presetId === 'stylizedHumanoid' ? 'stylized' : 'realistic')) === 'stylized'
                      ? 'Gentle Drape'
                      : 'Classic'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'stylized', label: 'Stylized', isCustom: hasCustomStylizedDefault },
                      { id: 'realistic', label: 'Realistic', isCustom: hasCustomRealisticDefault },
                    ] as const
                  ).map((st) => {
                    const activeStyle =
                      doc.humanoidStyle ??
                      (doc.presetId === 'stylizedHumanoid' ? 'stylized' : 'realistic');
                    const isSelected = activeStyle === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => {
                          updateDoc((d) => applyHumanoidStyleToDoc(d, st.id), true);
                          setToast(
                            st.id === 'stylized'
                              ? st.isCustom
                                ? 'Switched to your saved Stylized Default silhouette'
                                : 'Switched to Stylized silhouette'
                              : st.isCustom
                                ? 'Switched to your saved Realistic Default silhouette'
                                : 'Switched to Realistic silhouette'
                          );
                        }}
                        className={`py-1.5 px-2 rounded-xl text-[11px] font-black border-2 transition-colors inline-flex items-center justify-center gap-1 ${
                          isSelected
                            ? 'bg-[#F3C454] text-[#171C18] border-[#2F503B] shadow-sm'
                            : 'bg-[#E6F0E4] dark:bg-[#15251B] text-slate-800 dark:text-[#CBE0D2] border-[#365B43] hover:border-[#F3C454]'
                        }`}
                      >
                        <span>{st.label}</span>
                        {st.isCustom && (
                          <span
                            title="Custom default saved (AI draws on this)"
                            className="text-[10px] leading-none"
                          >
                            ★
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <div className="flex items-center gap-1 min-w-0">
                    <button
                      type="button"
                      onClick={() => handleSaveAsHumanoidStyleDefault('stylized')}
                      title="Save current character as Stylized Default (used by Stylized presets & internal AI)"
                      className="flex-1 min-w-0 py-1 px-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] hover:border-[#F3C454] text-[10px] font-extrabold text-[#1D8A52] dark:text-[#F3C454] truncate text-center transition-colors"
                    >
                      {hasCustomStylizedDefault ? '★ Update Stylized' : 'Save Stylized Def'}
                    </button>
                    {hasCustomStylizedDefault && (
                      <button
                        type="button"
                        onClick={() => handleResetHumanoidStyleDefault('stylized')}
                        title="Reset Stylized Default back to factory"
                        aria-label="Reset Stylized Default to Factory"
                        className="h-6 w-6 shrink-0 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-[#3C5C47] dark:text-[#9CB8A5] hover:text-rose-500 flex items-center justify-center transition-colors"
                      >
                        <RotateCcw size={10} />
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-1 min-w-0">
                    <button
                      type="button"
                      onClick={() => handleSaveAsHumanoidStyleDefault('realistic')}
                      title="Save current character as Realistic Default (used by Realistic presets & internal AI)"
                      className="flex-1 min-w-0 py-1 px-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] hover:border-[#F3C454] text-[10px] font-extrabold text-[#1D8A52] dark:text-[#F3C454] truncate text-center transition-colors"
                    >
                      {hasCustomRealisticDefault ? '★ Update Realistic' : 'Save Realistic Def'}
                    </button>
                    {hasCustomRealisticDefault && (
                      <button
                        type="button"
                        onClick={() => handleResetHumanoidStyleDefault('realistic')}
                        title="Reset Realistic Default back to factory"
                        aria-label="Reset Realistic Default to Factory"
                        className="h-6 w-6 shrink-0 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-[#3C5C47] dark:text-[#9CB8A5] hover:text-rose-500 flex items-center justify-center transition-colors"
                      >
                        <RotateCcw size={10} />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Unified Species Preset Selector (Humans / Animals / Creatures) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between px-0.5">
                  <span className="text-[10px] font-black uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB8A5]">
                    Species Preset
                  </span>
                  {hasCustomSpeciesDefault && (
                    <span className="text-[10px] font-extrabold text-[#F3C454]">
                      ★ Custom Saved
                    </span>
                  )}
                </div>
                <select
                  aria-label="Species preset"
                  value={doc.presetId}
                  onChange={(e) => {
                    if (e.target.value) {
                      applyPreset(e.target.value as CharacterPresetId);
                    }
                  }}
                  className="w-full h-9 px-2.5 rounded-xl bg-[#E6F0E4] dark:bg-[#15251B] border-2 border-[#365B43] text-xs font-extrabold text-slate-900 dark:text-[#F7F3E9] focus:outline-none focus:border-[#F3C454] dark:[color-scheme:dark]"
                >
                  {(
                    [
                      { category: 'humans', label: 'Humans' },
                      { category: 'animals', label: 'Animals' },
                      { category: 'creatures', label: 'Creatures' },
                    ] as const
                  ).map(({ category, label }) => (
                    <optgroup key={category} label={label}>
                      {CHARACTER_PRESETS.filter((p) => p.category === category).map((p) => (
                        <option key={p.id} value={p.id}>
                          {hasSavedCharacterSpeciesDefault(p.id) ? '★ ' : ''}
                          {p.name} — {p.subtitle}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>

                {/* Overwrite Preset Actions */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleSaveAsSpeciesDefault}
                    title={`Overwrite and save as default for "${activeSpeciesInfo.name}"`}
                    className="flex-1 py-1 px-2 rounded-xl bg-[#F3C454] border border-[#2F503B] text-[#171C18] text-[10px] font-extrabold hover:bg-[#F7D174] transition-colors shadow-sm truncate"
                  >
                    ★ Overwrite &quot;{activeSpeciesInfo.name}&quot;
                  </button>
                  {hasCustomSpeciesDefault && (
                    <button
                      type="button"
                      onClick={handleResetSpeciesDefault}
                      title={`Reset "${activeSpeciesInfo.name}" back to factory preset`}
                      className="py-1 px-2 rounded-xl bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-rose-600 dark:text-rose-400 text-[10px] font-extrabold hover:bg-rose-500/10 transition-colors shrink-0"
                    >
                      Reset
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5 pt-0.5">
                  <span className="text-[10px] font-bold text-[#3C5C47] dark:text-[#9CB8A5] shrink-0">
                    Overwrite any:
                  </span>
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) {
                        handleOverwritePreset(e.target.value as CharacterPresetId);
                        e.target.value = '';
                      }
                    }}
                    className="flex-1 h-6 px-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-[10px] font-bold text-slate-800 dark:text-[#CBE0D2]"
                  >
                    <option value="" disabled>Choose preset to overwrite...</option>
                    {CHARACTER_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          </div>

          {/* FOLDER TAB 2: BODY PARTS */}
          <div>
            <div className="inline-block px-3 py-1 rounded-t-xl bg-[#F3C454] text-[#171C18] text-xs font-black uppercase tracking-wider border-2 border-b-0 border-[#2F503B]">
              Body Parts
            </div>
            <div className="rounded-b-2xl rounded-tr-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] p-2.5">
              <HumanoidSilhouettePicker
                activePart={activePart}
                activeExtremity={inspectorTab === 'limbs' ? selectedExtremity : null}
                onSelectPart={(key) => {
                  setSelectedExtremity(null);
                  selectBodyPart(key, true);
                  setInspectorTab('body');
                }}
                onSelectExtremity={(extKind) => {
                  setSelectedExtremity(extKind);
                  setInspectorTab('limbs');
                }}
              />
            </div>
          </div>
        </aside>

        {/* CENTER FULL-BLEED 3D STAGE (MOTION MAKER FRAMED VIEWPORT & FLOATING PILLS) */}
        <main className="flex-1 min-w-0 h-[360px] sm:h-[440px] lg:h-auto lg:min-h-0 lg:my-3 lg:mx-3 rounded-2xl overflow-hidden border-[3px] border-[#E0A82C] dark:border-[#F3C454] shadow-[0_5px_0_rgba(10,20,14,0.45)] relative flex flex-col bg-[#0E1A14]">
          <div ref={viewportRef} className="w-full h-full flex-1" />

          {/* TOP-LEFT FLOATING PILL: POSE TESTER */}
          <div className="absolute top-3 left-3 z-20 flex flex-wrap items-center gap-1 p-1.5 rounded-2xl bg-[#15251B]/95 border-2 border-[#365B43] shadow-lg max-w-[calc(100%-1.5rem)]">
            <span className="px-2.5 py-1 rounded-xl bg-[#F3C454] text-[#171C18] text-[11px] font-black uppercase tracking-wider">
              Pose
            </span>
            {ANIM_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setAnimMode(opt.id)}
                className={`px-2 py-1 rounded-lg text-[11px] font-extrabold transition-colors whitespace-nowrap ${
                  animMode === opt.id
                    ? 'bg-[#2BB673] text-white'
                    : 'text-[#DCE8DC] hover:text-white hover:bg-[#243C2E]'
                }`}
              >
                {opt.label}
              </button>
            ))}
            <button
              type="button"
              onClick={triggerManualBlink}
              title="Test eyelid blink"
              className="px-2 py-1 rounded-lg text-[11px] font-extrabold text-[#F3C454] hover:bg-[#243C2E] transition-colors inline-flex items-center gap-1 whitespace-nowrap"
            >
              <Eye size={11} />
              <span>Blink</span>
            </button>
          </div>

          {/* TOP-RIGHT FLOATING PILL: CAMERA ANGLES + CONTEXTUAL VIEW POPOVER */}
          <div className="absolute top-3 right-3 z-20 flex flex-col items-end gap-2">
            <div className="flex items-center gap-1 p-1.5 rounded-2xl bg-[#15251B]/95 border-2 border-[#365B43] shadow-lg">
              {(
                [
                  { id: 'fullBody', label: 'Full' },
                  { id: 'face', label: 'Face' },
                  { id: 'side', label: 'Side' },
                  { id: 'back', label: 'Back' },
                ] as const
              ).map((cam) => (
                <button
                  key={cam.id}
                  type="button"
                  onClick={() => {
                    setCameraPreset(cam.id);
                    setCameraNonce((n) => n + 1);
                  }}
                  className={`px-2 py-1 rounded-lg text-[11px] font-extrabold whitespace-nowrap transition-colors ${
                    cameraPreset === cam.id
                      ? 'bg-[#F3C454] text-[#171C18]'
                      : 'text-[#DCE8DC] hover:text-white hover:bg-[#243C2E]'
                  }`}
                >
                  {cam.label}
                </button>
              ))}

              <div className="w-px h-4 bg-[#365B43] mx-0.5" />

              <button
                type="button"
                onClick={() => {
                  setShowViewPopover((v) => !v);
                  setShowActionsMenu(false);
                }}
                className={`px-2.5 py-1 rounded-xl text-[11px] font-extrabold inline-flex items-center gap-1 whitespace-nowrap ${
                  showViewPopover || showSkeleton
                    ? 'bg-[#F3C454] text-[#171C18]'
                    : 'text-[#DCE8DC] hover:text-white hover:bg-[#243C2E]'
                }`}
              >
                <Eye size={12} />
                <span>View</span>
                <ChevronDown size={11} />
              </button>
            </div>

            {showViewPopover && (
              <div className="w-56 p-2.5 rounded-2xl bg-[#15251B]/98 border-2 border-[#F3C454] shadow-2xl space-y-1.5 text-white">
                <div className="text-[10px] font-black uppercase tracking-wider text-[#F3C454] px-1">
                  3D Viewport Helpers
                </div>
                <button
                  type="button"
                  onClick={() => setShowPartHighlights((v) => !v)}
                  className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-extrabold flex items-center justify-between ${
                    showPartHighlights ? 'bg-[#F3C454] text-[#171C18]' : 'bg-[#0F1C14] text-[#DCE8DC]'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Layers size={12} />
                    <span>Segment Guides</span>
                  </span>
                  <span>{showPartHighlights ? 'ON' : 'OFF'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowSkeleton((s) => !s)}
                  className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-extrabold flex items-center justify-between ${
                    showSkeleton ? 'bg-[#2BB673] text-white' : 'bg-[#0F1C14] text-[#DCE8DC]'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Bone size={12} />
                    <span>Rig Bones</span>
                  </span>
                  <span>{showSkeleton ? 'ON' : 'OFF'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCrispResMode((v) => !v)}
                  className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-extrabold flex items-center justify-between ${
                    crispResMode ? 'bg-[#2BB673] text-white' : 'bg-[#0F1C14] text-[#DCE8DC]'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Sparkles size={12} />
                    <span>Hi-Res Clay</span>
                  </span>
                  <span>{crispResMode ? 'ON' : 'DRAFT'}</span>
                </button>
              </div>
            )}
          </div>

          {/* BOTTOM FLOATING CONTEXTUAL PART, HIGHLIGHT TICK & TEXTURE PILL */}
          <div className="absolute bottom-3 left-3 right-3 z-20 pointer-events-none flex items-center justify-between gap-2">
            <div className="pointer-events-auto inline-flex items-center gap-1.5 p-1.5 rounded-2xl bg-[#15251B]/95 border-2 border-[#365B43] shadow-lg">
              <span className="px-2.5 py-1 rounded-xl bg-[#F3C454] text-[#171C18] text-[11px] font-black uppercase tracking-wider">
                {activePartLabel}
              </span>
              <button
                type="button"
                onClick={() => setShowPartHighlights((v) => !v)}
                title="Show or hide yellow body part highlight"
                className={`px-2 py-1 rounded-xl text-[11px] font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors border ${
                  showPartHighlights
                    ? 'bg-[#F3C454]/15 border-[#F3C454]/80 text-[#F3C454]'
                    : 'bg-[#0F1C14]/80 border-[#365B43] text-[#9CB8A5] hover:text-white'
                }`}
              >
                <span
                  className={`w-3.5 h-3.5 rounded flex items-center justify-center border transition-colors ${
                    showPartHighlights
                      ? 'bg-[#F3C454] border-[#F3C454] text-[#171C18]'
                      : 'border-[#568166] bg-transparent'
                  }`}
                >
                  {showPartHighlights && <Check size={10} strokeWidth={3.5} />}
                </span>
                <span>Highlight</span>
              </button>
              <button
                type="button"
                onClick={openTextureStudioForActivePart}
                className="px-2.5 py-1 rounded-xl text-[11px] font-extrabold text-[#DCE8DC] hover:text-white hover:bg-[#243C2E] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <span
                  className="w-3 h-3 rounded-sm border border-white/50 shrink-0"
                  style={{ backgroundColor: textureSettings.color }}
                />
                <span>
                  {textureSettings.customBumpDataUrl
                    ? 'Surface: Custom Bump'
                    : textureSettings.bumpPreset === 'smooth'
                      ? 'Texture & Surface'
                      : `Surface: ${textureSettings.bumpPreset}`}
                </span>
              </button>
            </div>
            <div className="hidden md:block px-2.5 py-1 rounded-xl bg-[#15251B]/85 border border-[#365B43]/70 text-[10.5px] font-bold text-[#9CB8A5]">
              Drag to orbit · Scroll to zoom
            </div>
          </div>

          {inspectorTab === 'coat' && isFurCoatMode && densityPaintActive && (
            <div className="absolute top-16 left-1/2 -translate-x-1/2 z-20 pointer-events-none px-3.5 py-1.5 rounded-xl bg-[#15251B]/95 border-2 border-[#2BB673] text-emerald-100 text-[11px] font-bold shadow-lg flex items-center gap-2 whitespace-nowrap">
              <Paintbrush size={12} className="text-[#2BB673]" />
              <span>
                {spaceOrbiting
                  ? 'Orbiting camera (release Space to brush)'
                  : densityBrush.mode === 'add'
                    ? 'Fur Density Brush (+ Add) · Hold Space to orbit · [ / ] size'
                    : 'Fur Density Brush (- Thin) · Hold Space to orbit · [ / ] size'}
              </span>
            </div>
          )}

          {toast && (
            <div className="xl:hidden absolute top-16 left-1/2 -translate-x-1/2 z-20 px-4 py-1.5 rounded-2xl bg-[#F3C454] border-2 border-[#2F503B] text-[#171C18] text-xs font-black shadow-xl whitespace-nowrap">
              {toast}
            </div>
          )}
        </main>

        {/* RIGHT CONTEXTUAL INSPECTOR (MOTION MAKER FOLDER-TAB STYLE) */}
        <aside
          className={`w-full lg:w-[348px] xl:w-[376px] shrink-0 lg:my-3 lg:mr-3 rounded-2xl ${EMBOSSED_PANEL_CLASS} flex flex-col min-h-0 overflow-hidden`}
        >
          <div className="shrink-0 px-3 pt-3 pb-2 space-y-2 border-b-2 border-[#365B43]/60">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-block px-3 py-1 rounded-xl bg-[#F3C454] text-[#171C18] text-[11px] font-black uppercase tracking-wider border-2 border-[#2F503B] truncate">
                {inspectorTabHeading}
              </span>
            </div>

            {/* Top-Right Inspector Area Tabs (Always accessible: Segments, Hands & Feet, Ears & Tail, Face, Hair & Coat, Paint) */}
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43]">
              {(
                [
                  { id: 'body', label: 'Segments' },
                  { id: 'limbs', label: 'Hands & Feet' },
                  { id: 'extras', label: 'Ears & Tail' },
                  { id: 'eyes', label: 'Face' },
                  { id: 'coat', label: 'Hair & Coat' },
                  { id: 'paint', label: 'Paint' },
                ] as const
              ).map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setInspectorTab(sub.id)}
                  className={`py-1.5 px-2 rounded-lg text-[11px] font-black transition-colors whitespace-nowrap ${
                    inspectorTab === sub.id
                      ? 'bg-[#F3C454] text-[#171C18] border border-[#2F503B] shadow-sm'
                      : 'text-slate-800 dark:text-[#DCE8DC] hover:bg-[#C3D8BF] dark:hover:bg-[#1B2F23]'
                  }`}
                >
                  {sub.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3.5 maker-scroll">
            {inspectorTab === 'body' && (
              <BodyTab
                doc={doc}
                ext={ext}
                activePart={activePart}
                activeProfile={activeProfile}
                selectBodyPart={selectBodyPart}
                updateDoc={updateDoc}
                applyMuzzleUpdate={applyMuzzleUpdate}
                renderSliderRow={renderSliderRow}
                renderColorRow={renderColorRow}
                renderBrowRidgeToolSection={renderBrowRidgeToolSection}
                onReconformWardrobe={handleReconformWardrobe}
              />
            )}
            {inspectorTab === 'limbs' && (
              <LimbsTab
                doc={doc}
                ext={ext}
                updateDoc={updateDoc}
                renderSliderRow={renderSliderRow}
                renderColorRow={renderColorRow}
                previewHeldObject={previewHeldObject}
                onTogglePreviewHeldObject={() => setPreviewHeldObject((v) => !v)}
              />
            )}
            {inspectorTab === 'extras' && (
              <ExtrasTab
                doc={doc}
                ext={ext}
                updateDoc={updateDoc}
                setInspectorTab={setInspectorTab}
                renderSliderRow={renderSliderRow}
                renderColorRow={renderColorRow}
              />
            )}
            {inspectorTab === 'coat' && (
              <CoatTab
                doc={doc}
                ext={ext}
                updateDoc={updateDoc}
                applyMuzzleUpdate={applyMuzzleUpdate}
                renderSliderRow={renderSliderRow}
                renderColorRow={renderColorRow}
                flashToast={flashToast}
                customHairPresets={customHairPresets}
                customHairName={customHairName}
                setCustomHairName={setCustomHairName}
                saveHairOpen={saveHairOpen}
                setSaveHairOpen={setSaveHairOpen}
                hairEditSide={hairEditSide}
                setHairEditSide={setHairEditSide}
                facialHairSubTab={facialHairSubTab}
                setFacialHairSubTab={setFacialHairSubTab}
                mustacheEditSide={mustacheEditSide}
                setMustacheEditSide={setMustacheEditSide}
                densityPaintActive={densityPaintActive}
                setDensityPaintActive={setDensityPaintActive}
                densityPaintTool={densityPaintTool}
                setDensityPaintTool={setDensityPaintTool}
                densityHeatmapVisible={densityHeatmapVisible}
                setDensityHeatmapVisible={setDensityHeatmapVisible}
                densityBrush={densityBrush}
                setDensityBrush={setDensityBrush}
                densityRedoStack={densityRedoStack}
                setDensityRedoStack={setDensityRedoStack}
              />
            )}
            {inspectorTab === 'eyes' && (
              <EyesFaceTab
                doc={doc}
                ext={ext}
                updateDoc={updateDoc}
                renderSliderRow={renderSliderRow}
                renderColorRow={renderColorRow}
                renderBrowRidgeToolSection={renderBrowRidgeToolSection}
                eyeEditSide={eyeEditSide}
                setEyeEditSide={setEyeEditSide}
                eyebrowEditSide={eyebrowEditSide}
                setEyebrowEditSide={setEyebrowEditSide}
                mouthEditSide={mouthEditSide}
                setMouthEditSide={setMouthEditSide}
                triggerManualBlink={triggerManualBlink}
              />
            )}
            {inspectorTab === 'paint' && (
              <VertexPaintInspector
                brush={paintBrush}
                onChangeBrush={setPaintBrush}
                interactionTool={paintTool}
                onChangeInteractionTool={setPaintTool}
                strokeCount={paintStrokes.length}
                canRedo={paintRedoStack.length > 0}
                accentColor="#2BB673"
                onUndoStroke={() => {
                  setPaintStrokes((prev) => {
                    if (prev.length === 0) return prev;
                    const popped = prev[prev.length - 1];
                    setPaintRedoStack((r) => [...r, popped]);
                    return prev.slice(0, -1);
                  });
                }}
                onRedoStroke={() => {
                  setPaintRedoStack((stack) => {
                    if (stack.length === 0) return stack;
                    const restored = stack[stack.length - 1];
                    setPaintStrokes((prev) => [...prev, restored]);
                    return stack.slice(0, -1);
                  });
                }}
                onClearAllPaint={() => {
                  setPaintStrokes([]);
                  setPaintRedoStack([]);
                  flashToast('Cleared vertex paint');
                }}
                onAutoDapple={() => {
                  const root = studioRef.current?.built?.root;
                  if (!root) return;
                  const stroke = generateOrganicDappleStroke(
                    root,
                    paintBrush,
                    Math.floor(Math.random() * 900000) + 100
                  );
                  if (stroke) {
                    setPaintStrokes((prev) => [...prev, stroke]);
                    setPaintRedoStack([]);
                    flashToast('Applied organic paint mottling');
                  }
                }}
              />
            )}
          </div>

          {/* Docked Texture Studio Bar */}
          <div className="shrink-0 p-2.5 border-t-2 border-[#365B43]/60 bg-[#D1E2CE] dark:bg-[#0F1C14]">
            <button
              type="button"
              onClick={openTextureStudioForActivePart}
              className="w-full h-9 px-3 rounded-xl bg-[#E6F0E4] dark:bg-[#15251B] hover:border-[#F3C454] border-2 border-[#365B43] text-xs font-extrabold text-slate-900 dark:text-[#EFE9DB] inline-flex items-center justify-between gap-2 transition-colors"
            >
              <span className="inline-flex items-center gap-2 truncate">
                <span
                  className="w-4 h-4 rounded-md border border-[#365B43] shrink-0"
                  style={{ backgroundColor: textureSettings.color }}
                />
                <span className="truncate">
                  {textureSettings.bumpPreset === 'smooth'
                    ? 'Texture Studio (Color, Gloss, Bump)'
                    : `Surface: ${textureSettings.bumpPreset}`}
                </span>
              </span>
              <span className="px-2 py-0.5 rounded-lg bg-[#F3C454] text-[#171C18] text-[10px] font-black uppercase shrink-0">
                Open
              </span>
            </button>
          </div>
        </aside>
      </div>
      {showingSketchModal && (
        <CharacterSketchModal
          doc={doc}
          charName={charName}
          onSave={(nextDoc) => {
            updateDoc(() => nextDoc, true);
            setShowingSketchModal(false);
          }}
          onClose={() => setShowingSketchModal(false)}
        />
      )}
      <CreatureTextureModal
        open={textureModalOpen}
        partLabel={String(activePart).toUpperCase()}
        settings={textureSettings}
        onChange={(next) => {
          const prevColor = textureSettingsRef.current.color;
          textureDirtyRef.current = true;
          textureSettingsRef.current = next;
          setTextureSettings(next);
          if (next.color !== prevColor && /^#[0-9a-fA-F]{6}$/.test(next.color)) {
            if (activePart === 'muzzle') {
              applyMuzzleUpdate((m) => ({ ...m, color: next.color }));
            } else {
              updateDoc((prev) =>
                setLimbProfile(prev, activePart, (p) => ({ ...p, color: next.color }))
              );
            }
          }
        }}
        onApplyToAllParts={(next) => {
          textureDirtyRef.current = true;
          textureSettingsRef.current = next;
          setTextureSettings(next);
          if (/^#[0-9a-fA-F]{6}$/.test(next.color)) {
            const col = next.color;
            updateDoc((prev) => applyMainBodyColor(prev, col), true);
          }
        }}
        onClose={() => setTextureModalOpen(false)}
      />
    </div>
  );
};


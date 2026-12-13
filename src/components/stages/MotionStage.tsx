import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bone,
  Bookmark,
  Box,
  Boxes,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  Compass,
  Copy,
  Film,
  FlipHorizontal2,
  Ghost,
  GitCompare,
  KeyRound,
  LayoutGrid,
  Layers,
  Link2,
  Lock,
  Mic,
  Minus,
  Pause,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  Save,
  Search,
  SlidersHorizontal,
  Sparkles,
  Star,
  Target,
  Trash2,
  Unlock,
  Upload,
  Wand2,
  Wrench,
  Zap,
} from 'lucide-react';
import { ActionsStage } from './ActionsStage';
import {
  requestOpenContextualAiModal,
  setContextualAiPanelOpen,
  useContextualAiPanelState,
  useRegisterStudioAiBridge,
} from '../../ai/studioBridge';
import { ContextualAiPanel } from '../ai/ContextualAiModal';
import {
  DrawnMotionIcon,
  EMBOSSED_PANEL_CLASS,
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_DARKER,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../world/DrawnWorldIcons';
import { sanitizeMotionResult } from '../../ai/aiAppliers';
import type { MakerStore } from '../../store/useMakerStore';
import {
  getCachedAssetSync,
  loadCustomAssetToCache,
  resolveRigSettings,
  type CachedGLTF,
} from '../../three/rendering/gltfAssetManager';
import {
  DEFAULT_SLOT_MOTION_TUNING,
  isLegacyBuiltinCanonicalPreset,
  resolveSlotMotionTuning,
  sampleMotionPresetToPose,
  type RigTestOverride,
} from '../../three/animation/proceduralRigAnimator';
import {
  autoBlendLoopSeam,
  autoFitPresetTiming,
  clampPresetToNaturalRange,
  describeTargetKey,
  evaluateMotionSafety,
  listStudioActors,
  resolveStudioCustomAnimationsAndDefaults,
  type StudioActorDescriptor,
  type StudioContextPropsState,
} from '../../three/animation/universalMotionAdapter';
import {
  isStorybookAnimalMeta,
  STORYBOOK_ALL_SKILL_SLOTS,
} from '../../data/storybookAnimalSkills';
import { MOTION_SLOT_METADATA } from '../../data/motionLibrary';
import type {
  BonePoseAngles,
  CustomAssetMeta,
  CustomClipSlot,
  CustomMotionPreset,
  CustomPoseKeyframe,
  CustomRigSettings,
  HeldHandKind,
  KeyframeHandPoses,
  LogicChainStep,
  MotionActorCategory,
  MotionEasing,
  MotionLibraryCategory,
  MotionRigArchetype,
  MotionSequencePreset,
  ObjectAttachBodyPart,
  PropGripTransform,
  RigAnimationMode,
  SavedPosePreset,
  SlotMotionTuning,
} from '../../types/maker';
import { MOTION_LIBRARY_CATEGORIES } from '../../types/maker';
import { uid } from '../../utils/terrain';
import {
  analyzeLoopSeam,
  buildQuickJointList,
  EASING_OPTIONS,
  EasingCurveIcon,
  getFriendlyBoneLabel,
  getMirroredBoneCounterpart,
  mirrorPoseBones,
  TIMELINE_SPEED_OPTIONS,
  type MirrorPoseMode,
} from '../motion/MotionEditorPanel';
import { MotionAssignModal } from '../motion/MotionAssignModal';
import { MixamoImportModal } from '../motion/MixamoImportModal';
import { MotionBrowserPanel } from '../motion/MotionBrowserPanel';
import { ContextualObjectMotionsPanel } from '../motion/ContextualObjectMotionsPanel';
import { VoiceLipSyncStage } from '../motion/VoiceLipSyncStage';
import { MultiFootedMotionStudio } from '../motion/MultiFootedMotionStudio';
import { PropPlacementPanel } from '../logic/PropPlacementPanel';
import { HandPoseControlsCard, type HandEditTarget } from '../motion/HandPoseControlsCard';
import {
  HAND_GESTURE_PRESETS,
  getHandGesturePresetPose,
} from '../../three/characterMaker/handBuilder';
import {
  RigPreviewStage,
  type GizmoAxisFilter,
  type OnionSkinConfig,
  type PropGizmoMode,
  type StageCameraPreset,
} from '../motion/RigPreviewStage';
import { SavedPosesSidebar } from '../motion/SavedPosesSidebar';
import {
  buildStandardMotionPresetTemplate,
  getSlotsForActorCategory,
  MOTION_SLOT_META_BY_SLOT,
  STANDARD_MOTION_SLOTS,
} from '../../data/motionLibrary';
import { getProjectInventoryItems } from '../../data/registries';
import {
  DEFAULT_PROP_GRIP_TRANSFORM,
  hasCustomPropGripOffset,
  OBJECT_BODY_PART_LABELS,
  resolveItemAttachBodyPart,
  resolveItemGripTransform,
} from '../../three/characters/heroEquipmentAttachments';
import {
  getRecommendedPropsForSlot,
  STUDIO_HELD_OBJECT_OPTIONS,
  STUDIO_INTERACTED_OBJECT_OPTIONS,
} from '../../three/animation/motionStudioProps';
import {
  clampBoneAnglesToBiomechanics,
  getJointBiomechanicalBounds,
  getJointColorInfo,
} from '../../three/animation/jointBiomechanics';

const GIZMO_SIZE_MAP: Record<'M' | 'L' | 'XL', number> = {
  M: 1.05,
  L: 1.48,
  XL: 1.95,
};

const SLOT_OPTIONS: { slot: CustomClipSlot; label: string; short: string; group: 'core' | 'object' | 'character' | 'combat' }[] =
  STANDARD_MOTION_SLOTS.map((s) => ({
    slot: s.slot,
    label: s.label,
    short:
      s.slot === 'interact'
        ? 'Interact'
        : s.slot === 'climbVertical'
        ? 'Climb V.'
        : s.slot === 'climbStairs'
        ? 'Stairs'
        : s.slot === 'bowPull'
        ? 'Bow'
        : s.label.replace(/ \(.*\)$/, ''),
    group: s.group,
  }));

function getPresetBadgeLabel(preset: CustomMotionPreset): string {
  const catLabel = preset.category
    ? MOTION_LIBRARY_CATEGORIES.find((c) => c.id === preset.category)?.label
    : undefined;
  if (preset.slot === 'interact') {
    return catLabel ?? 'Interact';
  }
  const slotShort =
    SLOT_OPTIONS.find((s) => s.slot === preset.slot)?.short ??
    MOTION_SLOT_META_BY_SLOT[preset.slot]?.label.replace(/\s*\([^)]*\)\s*/g, '').trim() ??
    preset.slot;
  return slotShort;
}

const CATEGORY_TABS: { id: MotionActorCategory | 'all'; label: string }[] = [
  { id: 'all', label: 'All Cast' },
  { id: 'hero', label: 'Hero' },
  { id: 'npc', label: 'NPCs' },
  { id: 'buddy', label: 'Buddies' },
  { id: 'enemy', label: 'Enemies & Bosses' },
];

interface LogicChainPreset {
  id: string;
  name: string;
  description: string;
  steps: LogicChainStep[];
}

const BUILT_IN_LOGIC_CHAINS: LogicChainPreset[] = [
  {
    id: 'chain_drink_greet',
    name: 'Out & About: Warm Drink & Greet',
    description:
      'Relaxed idle -> reach behind back for coffee cup -> hold & sip with free-hand wave -> stow cup -> stroll off.',
    steps: [
      {
        id: 'step_idle_1',
        slot: 'idle',
        label: 'Relaxed Idle',
        durationSec: 1.6,
        transitionBlendSec: 0.42,
        heldHand: 'none',
        waveOverlay: false,
      },
      {
        id: 'step_drink_2',
        slot: 'drink',
        label: 'Warm Drink + Free-Hand Wave',
        durationSec: 12.5,
        transitionBlendSec: 0.48,
        heldHand: 'right',
        waveOverlay: true,
      },
      {
        id: 'step_walk_3',
        slot: 'walk',
        label: 'Continue Strolling',
        durationSec: 2.6,
        transitionBlendSec: 0.42,
        heldHand: 'none',
        waveOverlay: false,
      },
      {
        id: 'step_wave_4',
        slot: 'wave',
        label: 'Friendly Wave',
        durationSec: 1.8,
        transitionBlendSec: 0.45,
        heldHand: 'none',
        waveOverlay: false,
      },
      {
        id: 'step_walk_5',
        slot: 'walk',
        label: 'Walk Back',
        durationSec: 2.2,
        transitionBlendSec: 0.45,
        heldHand: 'none',
        waveOverlay: false,
      },
    ],
  },
  {
    id: 'chain_drink_look',
    name: 'Warm Drink & Look Around',
    description:
      'Casual idle -> backpack cup retrieval -> natural hold, sip & head scan -> smooth stow -> glance around.',
    steps: [
      {
        id: 'step_dl_1',
        slot: 'idle',
        label: 'Arms-Down Idle',
        durationSec: 1.5,
        transitionBlendSec: 0.4,
        heldHand: 'none',
        waveOverlay: false,
      },
      {
        id: 'step_dl_2',
        slot: 'drink',
        label: 'Backpack Warm Drink',
        durationSec: 12.0,
        transitionBlendSec: 0.45,
        heldHand: 'right',
        waveOverlay: false,
      },
      {
        id: 'step_dl_3',
        slot: 'lookAround',
        label: 'Look Around',
        durationSec: 2.4,
        transitionBlendSec: 0.4,
        heldHand: 'none',
        waveOverlay: false,
      },
      {
        id: 'step_dl_4',
        slot: 'idle',
        label: 'Settle to Idle',
        durationSec: 1.5,
        transitionBlendSec: 0.4,
        heldHand: 'none',
        waveOverlay: false,
      },
    ],
  },
  {
    id: 'chain_woodcutter',
    name: 'Woodcutter Chore & Greet',
    description:
      'Stroll to logs -> chop wood -> carry firewood with right hand & wave with free left hand -> stroll away.',
    steps: [
      {
        id: 'step_wc_1',
        slot: 'walk',
        label: 'Approach Logs',
        durationSec: 2.0,
        transitionBlendSec: 0.42,
        heldHand: 'none',
        waveOverlay: false,
      },
      {
        id: 'step_wc_2',
        slot: 'chopWood',
        label: 'Chop Firewood',
        durationSec: 3.4,
        transitionBlendSec: 0.45,
        heldHand: 'right',
        waveOverlay: false,
      },
      {
        id: 'step_wc_3',
        slot: 'gatherWood',
        label: 'Carry Wood + Free Wave',
        durationSec: 2.8,
        transitionBlendSec: 0.45,
        heldHand: 'right',
        waveOverlay: true,
      },
      {
        id: 'step_wc_4',
        slot: 'walk',
        label: 'Return Stroll',
        durationSec: 2.2,
        transitionBlendSec: 0.45,
        heldHand: 'none',
        waveOverlay: false,
      },
    ],
  },
  {
    id: 'chain_social_stroll',
    name: 'Trail Stroll & Social Chat',
    description: 'Walk along trail -> wave -> chat & listen nod -> laugh -> continue strolling.',
    steps: [
      {
        id: 'step_ss_1',
        slot: 'walk',
        label: 'Trail Walk',
        durationSec: 2.2,
        transitionBlendSec: 0.4,
        heldHand: 'none',
        waveOverlay: false,
      },
      {
        id: 'step_ss_2',
        slot: 'wave',
        label: 'Greet Neighbor',
        durationSec: 1.8,
        transitionBlendSec: 0.38,
        heldHand: 'none',
        waveOverlay: false,
      },
      {
        id: 'step_ss_3',
        slot: 'talk',
        label: 'Friendly Chat',
        durationSec: 2.6,
        transitionBlendSec: 0.36,
        heldHand: 'none',
        waveOverlay: false,
      },
      {
        id: 'step_ss_4',
        slot: 'listenNod',
        label: 'Listen & Nod',
        durationSec: 2.0,
        transitionBlendSec: 0.36,
        heldHand: 'none',
        waveOverlay: false,
      },
      {
        id: 'step_ss_5',
        slot: 'laugh',
        label: 'Warm Laugh',
        durationSec: 1.8,
        transitionBlendSec: 0.42,
        heldHand: 'none',
        waveOverlay: false,
      },
    ],
  },
  {
    id: 'chain_forage_snack',
    name: 'Forage & Trail Snack',
    description: 'Stroll -> crouch & forage -> enjoy snack -> return smoothly to relaxed idle.',
    steps: [
      {
        id: 'step_fs_1',
        slot: 'walk',
        label: 'Search Path',
        durationSec: 1.8,
        transitionBlendSec: 0.4,
        heldHand: 'none',
        waveOverlay: false,
      },
      {
        id: 'step_fs_2',
        slot: 'forage',
        label: 'Forage Ground',
        durationSec: 2.6,
        transitionBlendSec: 0.48,
        heldHand: 'none',
        waveOverlay: false,
      },
      {
        id: 'step_fs_3',
        slot: 'eat',
        label: 'Have a Snack',
        durationSec: 3.4,
        transitionBlendSec: 0.45,
        heldHand: 'right',
        waveOverlay: false,
      },
      {
        id: 'step_fs_4',
        slot: 'idle',
        label: 'Rest Arms',
        durationSec: 1.6,
        transitionBlendSec: 0.42,
        heldHand: 'none',
        waveOverlay: false,
      },
    ],
  },
];

function cloneChainSteps(steps: LogicChainStep[]): LogicChainStep[] {
  return steps.map((s) => ({ ...s }));
}

function createBlankMotionDraft(slot: CustomClipSlot): CustomMotionPreset {
  const slotTitle = SLOT_OPTIONS.find((s) => s.slot === slot)?.short ?? 'Move';
  return {
    id: uid(),
    name: `Custom ${slotTitle}`,
    slot,
    duration: slot === 'attack' ? 0.7 : slot === 'idle' ? 2.0 : 1.2,
    loop: slot !== 'attack' && slot !== 'jump',
    autoCloseLoop: true,
    easing: 'smooth',
    canonicalArmRestDeg: 0,
    keyframes: [
      {
        id: uid(),
        time: 0,
        bones: {},
        hipsOffsetY: 0,
      },
    ],
    updatedAt: new Date().toISOString(),
  };
}

export const MotionStage: React.FC<{ store: MakerStore }> = ({ store }) => {
  const aiPanelState = useContextualAiPanelState();
  // Universal Cast & Monster List (Built-in Hero, NPCs, Buddies, Monsters/Dragons, and uploaded GLBs)
  const studioActors = useMemo(
    () => listStudioActors(store.currentProject, store.currentLevel, store.customAssets),
    [store.currentProject, store.currentLevel, store.customAssets]
  );

  const [categoryFilter, setCategoryFilter] = useState<MotionActorCategory | 'all'>('all');
  const [selectedActorId, setSelectedActorId] = useState<string>(() => {
    if (store.motionActorTarget) {
      const k = describeTargetKey(store.motionActorTarget);
      const found = studioActors.find((a) => describeTargetKey(a.target) === k);
      if (found) return found.id;
    }
    if (store.motionAssetId) {
      const found = studioActors.find(
        (a) => a.target.kind === 'customAsset' && a.target.assetId === store.motionAssetId
      );
      if (found) return found.id;
    }
    return studioActors[0]?.id ?? 'standardHumanoid';
  });

  // Sync if user jumped here from Cast / HeroInspector / Monster Maker / Asset Vault
  useEffect(() => {
    if (store.motionActorTarget) {
      const k = describeTargetKey(store.motionActorTarget);
      const match = studioActors.find((a) => describeTargetKey(a.target) === k);
      if (match) {
        setSelectedActorId(match.id);
        setCategoryFilter(match.category);
      } else {
        setSelectedActorId(k);
        setCategoryFilter(store.motionActorTarget.category);
      }
      return;
    }
    if (store.motionAssetId) {
      const match = studioActors.find(
        (a) => a.target.kind === 'customAsset' && a.target.assetId === store.motionAssetId
      );
      if (match) {
        setSelectedActorId(match.id);
      }
    }
  }, [store.motionActorTarget, store.motionAssetId, studioActors]);

  const filteredActors = useMemo(
    () =>
      categoryFilter === 'all'
        ? studioActors
        : studioActors.filter((a) => a.category === categoryFilter),
    [studioActors, categoryFilter]
  );

  const selectedActor: StudioActorDescriptor = useMemo(() => {
    const exact = studioActors.find((a) => a.id === selectedActorId);
    if (exact) return exact;
    if (store.motionActorTarget) {
      return {
        id: describeTargetKey(store.motionActorTarget),
        label: store.motionActorTarget.label,
        subtitle: '',
        category: store.motionActorTarget.category,
        archetype:
          store.motionActorTarget.kind === 'monsterBlueprint'
            ? 'quadruped'
            : store.motionActorTarget.kind === 'buddyCritter'
            ? 'critter'
            : store.motionActorTarget.kind === 'proceduralBaddie'
            ? 'baddie'
            : 'humanoid',
        target: store.motionActorTarget,
        entityId: 'entityId' in store.motionActorTarget ? store.motionActorTarget.entityId : undefined,
      };
    }
    return filteredActors[0] ?? studioActors[0];
  }, [selectedActorId, studioActors, filteredActors, store.motionActorTarget]);

  const selectedAsset: CustomAssetMeta | null = useMemo(() => {
    if (selectedActor?.target.kind === 'customAsset') {
      const targetAssetId = selectedActor.target.assetId;
      return store.customAssets.find((a) => a.id === targetAssetId) ?? null;
    }
    return null;
  }, [selectedActor, store.customAssets]);

  const activeActorKey = selectedActor?.id ?? 'none';
  const [runtimeState, setRuntimeState] = useState<{
    actorId: string;
    boneNames: string[];
    rigSettings: CustomRigSettings;
    archetype: MotionRigArchetype;
    hipsHeightRef: number;
    hasTelegraph: boolean;
    hasHeroProps: boolean;
  } | null>(null);
  const runtimeInfo = runtimeState?.actorId === activeActorKey ? runtimeState : null;

  const [cachedInfo, setCachedInfo] = useState<CachedGLTF | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadErr, setUploadErr] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Context Props & Compare Original (A/B) state (default: empty-handed idle stance)
  const [contextProps, setContextProps] = useState<StudioContextPropsState>(() => ({
    weapon: 'none',
    shield: false,
    showTelegraph: false,
    inventoryItemId: null,
    ...getRecommendedPropsForSlot('idle'),
  }));
  const inventoryItems = useMemo(
    () => getProjectInventoryItems(store.currentProject),
    [store.currentProject]
  );
  const selectedInventoryItem = useMemo(() => {
    const id = contextProps.heldObjectId?.startsWith('inv:')
      ? contextProps.heldObjectId.slice(4)
      : contextProps.inventoryItemId;
    return id ? inventoryItems.find((i) => i.id === id) ?? null : null;
  }, [contextProps.heldObjectId, contextProps.inventoryItemId, inventoryItems]);
  const selectedItemBodyPart = useMemo(
    () => resolveItemAttachBodyPart(selectedInventoryItem, store.customAssets),
    [selectedInventoryItem, store.customAssets]
  );
  const customPropAssets = useMemo(() => {
    const linkedIds = new Set(
      inventoryItems.map((i) => i.customAssetId).filter((v): v is string => Boolean(v))
    );
    return store.customAssets.filter(
      (a) =>
        (a.category === 'prop' || a.category === 'scenery' || Boolean(a.objectRecipe)) &&
        !linkedIds.has(a.id)
    );
  }, [store.customAssets, inventoryItems]);
  const selectedCustomPropAsset = useMemo(() => {
    if (contextProps.heldObjectId?.startsWith('asset:')) {
      const assetId = contextProps.heldObjectId.slice(6);
      return store.customAssets.find((a) => a.id === assetId) ?? null;
    }
    if (selectedInventoryItem?.customAssetId) {
      return store.customAssets.find((a) => a.id === selectedInventoryItem.customAssetId) ?? null;
    }
    return null;
  }, [contextProps.heldObjectId, selectedInventoryItem, store.customAssets]);

  // Interactive Prop Placement Mode state
  const propImportInputRef = useRef<HTMLInputElement | null>(null);
  const [propEditMode, setPropEditMode] = useState(false);
  const [propGizmoMode, setPropGizmoMode] = useState<PropGizmoMode>('translate');
  const [propGripDraft, setPropGripDraft] = useState<PropGripTransform>(() => ({
    ...DEFAULT_PROP_GRIP_TRANSFORM,
    position: [0, 0, 0],
    rotationDeg: [0, 0, 0],
  }));
  const [propGripDirty, setPropGripDirty] = useState(false);
  const [importingProp, setImportingProp] = useState(false);

  const canPlaceActiveProp = Boolean(
    contextProps.heldObjectId &&
      contextProps.heldObjectId !== 'none' &&
      contextProps.heldObjectId !== 'iceSkates'
  );

  // Sync propGripDraft whenever the equipped held object changes
  useEffect(() => {
    const heldId = contextProps.heldObjectId;
    if (!heldId || heldId === 'none' || heldId === 'iceSkates') {
      setPropEditMode(false);
      setPropGripDirty(false);
      setPropGripDraft({
        attachBodyPart: 'rightHand',
        position: [0, 0, 0],
        rotationDeg: [0, 0, 0],
        scale: 1,
      });
      return;
    }
    if (heldId.startsWith('inv:')) {
      const item = inventoryItems.find((i) => i.id === heldId.slice(4)) ?? null;
      const resolved = resolveItemGripTransform(item, store.customAssets);
      setPropGripDraft(resolved);
      setPropGripDirty(false);
      return;
    }
    if (heldId.startsWith('asset:')) {
      const meta = store.customAssets.find((a) => a.id === heldId.slice(6));
      if (meta?.gripTransform) {
        setPropGripDraft({
          attachBodyPart: meta.gripTransform.attachBodyPart ?? meta.attachBodyPart ?? 'rightHand',
          position: [...meta.gripTransform.position],
          rotationDeg: [...meta.gripTransform.rotationDeg],
          scale: meta.gripTransform.scale ?? 1,
        });
      } else {
        setPropGripDraft({
          attachBodyPart: meta?.attachBodyPart ?? 'rightHand',
          position: [0, 0, 0],
          rotationDeg: [0, 0, 0],
          scale: 1,
        });
      }
      setPropGripDirty(false);
      return;
    }
    // Built-in studio prop
    const defaultPart: ObjectAttachBodyPart =
      heldId === 'bowAndArrow' || heldId === 'shield' ? 'leftHand' : 'rightHand';
    setPropGripDraft({
      attachBodyPart: defaultPart,
      position: [0, 0, 0],
      rotationDeg: [0, 0, 0],
      scale: 1,
    });
    setPropGripDirty(false);
  }, [contextProps.heldObjectId, inventoryItems, store.customAssets]);

  // W / E / R shortcuts while Prop Placement Mode is active
  useEffect(() => {
    if (!propEditMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'w') {
        e.preventDefault();
        setPropGizmoMode('translate');
      } else if (k === 'e') {
        e.preventDefault();
        setPropGizmoMode('rotate');
      } else if (k === 'r') {
        e.preventDefault();
        setPropGizmoMode('scale');
      } else if (k === 'escape') {
        setPropEditMode(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [propEditMode]);

  const [compareOriginal, setCompareOriginal] = useState(false);
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [assignModalInitialSlot, setAssignModalInitialSlot] = useState<CustomClipSlot | null>(null);
  const [mixamoModalOpen, setMixamoModalOpen] = useState(false);
  const [mixamoInitialMode, setMixamoInitialMode] = useState<'single' | 'bulk'>('single');
  const [mixamoInitialSlot, setMixamoInitialSlot] = useState<CustomClipSlot | null>(null);
  const [charMotionFilter, setCharMotionFilter] = useState<
    'all' | 'assigned' | 'locomotion' | 'combat' | 'life'
  >('all');
  const [charMotionQuery, setCharMotionQuery] = useState('');
  const [motionBrowserOpen, setMotionBrowserOpen] = useState(false);

  // Viewport display state
  const [cameraPreset, setCameraPreset] = useState<StageCameraPreset>('threeQuarter');
  const [cameraResetNonce, setCameraResetNonce] = useState(0);
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [showGizmo, setShowGizmo] = useState(true);
  const [showJointDots, setShowJointDots] = useState(true);
  const [showLoopGhost, setShowLoopGhost] = useState(false);
  const [onionEnabled, setOnionEnabled] = useState(false);
  const [onionShowPrev, setOnionShowPrev] = useState(true);
  const [onionShowNext, setOnionShowNext] = useState(true);
  const [onionOpacity, setOnionOpacity] = useState(0.34);
  const [liveMirror, setLiveMirror] = useState(false);
  const [gizmoSizePreset, setGizmoSizePreset] = useState<'M' | 'L' | 'XL'>('L');
  const [gizmoAxisFilter, setGizmoAxisFilter] = useState<GizmoAxisFilter>('all');
  const [lockCameraOrbit, setLockCameraOrbit] = useState(false);

  // Motion Editor state
  const studioMode = store.motionSection;
  const setStudioMode = store.setMotionSection;
  const [rigFootedMode, setRigFootedMode] = useState<'twoFooted' | 'multiFooted'>(() =>
    store.currentEntity?.monsterConfig ? 'multiFooted' : 'twoFooted'
  );
  const [gaitPaused, setGaitPaused] = useState<boolean>(false);
  const [gaitRigDraft, setGaitRigDraft] = useState<CustomRigSettings | null>(null);
  const [gaitDirty, setGaitDirty] = useState<boolean>(false);
  const [draft, setDraft] = useState<CustomMotionPreset>(() =>
    buildStandardMotionPresetTemplate('idle', {}, {
      rigArchetype: 'humanoid',
      actorCategory: 'hero',
    })
  );
  const [savedPresetId, setSavedPresetId] = useState<string | null>(null);
  const [playhead, setPlayhead] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [timelineSpeed, setTimelineSpeed] = useState<number>(1);
  const [workingBones, setWorkingBones] = useState<Record<string, BonePoseAngles>>({});
  const [workingHipsY, setWorkingHipsY] = useState<number>(0);
  const [workingHandPoses, setWorkingHandPoses] = useState<KeyframeHandPoses>({});
  const [isDirtyPose, setIsDirtyPose] = useState<boolean>(false);
  const [selectedBone, setSelectedBone] = useState<string | null>(null);
  const [unlockedJoints, setUnlockedJoints] = useState<Record<string, boolean>>({});
  const [clipboardPose, setClipboardPose] = useState<{
    bones: Record<string, BonePoseAngles>;
    hipsY: number;
    handPoses?: KeyframeHandPoses;
  } | null>(null);
  const [leftSidebarTab, setLeftSidebarTab] = useState<'poses' | 'library'>('library');
  const [activeSavedPoseId, setActiveSavedPoseId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [draggingKeyframeId, setDraggingKeyframeId] = useState<string | null>(null);
  const keyframeDragRef = useRef<{ id: string; startX: number; moved: boolean } | null>(null);

  // Chained Logic Motions Inspector state
  const [activeChainPresetId, setActiveChainPresetId] = useState<string>(BUILT_IN_LOGIC_CHAINS[0].id);
  const [chainSteps, setChainSteps] = useState<LogicChainStep[]>(() =>
    cloneChainSteps(BUILT_IN_LOGIC_CHAINS[0].steps)
  );
  const [chainCursor, setChainCursor] = useState<{ activeIndex: number; stepElapsed: number }>({
    activeIndex: 0,
    stepElapsed: 0,
  });
  const [chainPlaying, setChainPlaying] = useState<boolean>(false);
  const [chainSpeed, setChainSpeed] = useState<number>(1);
  const [addChainSlot, setAddChainSlot] = useState<CustomClipSlot>('walk');
  const [addChainPresetId, setAddChainPresetId] = useState<string>('');
  const [chainSequenceName, setChainSequenceName] = useState<string>(BUILT_IN_LOGIC_CHAINS[0].name);
  const [chainSequenceCategory, setChainSequenceCategory] = useState<MotionLibraryCategory>('social');

  const trackRef = useRef<HTMLDivElement | null>(null);
  const chainTrackRef = useRef<HTMLDivElement | null>(null);
  const playStartNormRef = useRef<number>(0);
  const captureLivePoseRef = useRef<
    ((
      slot: CustomClipSlot,
      canonicalArmRestDeg?: number,
      isMixamoSource?: boolean
    ) => { bones: Record<string, BonePoseAngles>; hipsOffsetY: number } | null) | null
  >(null);
  const capturePoseThumbnailRef = useRef<(() => string | null) | null>(null);
  const measureChainSeamRef = useRef<
    ((stepA: LogicChainStep, stepB: LogicChainStep) => number) | null
  >(null);

  const flashToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2200);
  }, []);

  const resolvedActorLibrary = useMemo(
    () =>
      selectedActor
        ? resolveStudioCustomAnimationsAndDefaults(
            selectedActor.target,
            store.currentProject,
            store.currentLevel,
            store.customAssets
          )
        : { customAnimations: [], defaultSlotPresets: {} },
    [selectedActor, store.currentProject, store.currentLevel, store.customAssets]
  );

  // If actor is procedural (not GLB), Base Gait falls back to Keyframe Pose automatically
  useEffect(() => {
    if (!selectedAsset && studioMode === 'gait') {
      setStudioMode('pose');
    }
  }, [selectedAsset, studioMode, setStudioMode]);

  // Load GLB cache when selectedAsset changes
  useEffect(() => {
    if (!selectedAsset) {
      setCachedInfo(null);
      return;
    }
    let cancelled = false;
    const sync = getCachedAssetSync(selectedAsset.id);
    if (sync) {
      setCachedInfo(sync);
    } else {
      setCachedInfo(null);
      void loadCustomAssetToCache(selectedAsset.id, selectedAsset.category).then((loaded) => {
        if (!cancelled) setCachedInfo(loaded);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [selectedAsset?.id, selectedAsset?.category]);

  // Reset editor draft when switching between ANY Studio Actor
  useEffect(() => {
    if (!selectedActor) return;
    setCompareOriginal(false);
    setGaitPaused(false);
    setGaitDirty(false);
    setPlayhead(0);
    setIsDirtyPose(false);
    setActiveSavedPoseId(null);
    setUnlockedJoints({});

    const requestedSlot = store.motionRequestedSlot;
    const savedForActor = resolvedActorLibrary.customAnimations;
    const initialSlot: CustomClipSlot =
      requestedSlot ??
      (selectedActor.category === 'enemy'
        ? selectedActor.archetype === 'quadruped'
          ? 'dying'
          : 'attack'
        : selectedActor.category === 'buddy'
        ? 'cheer'
        : selectedActor.category === 'npc'
        ? 'talk'
        : 'idle');

    const defaultId = resolvedActorLibrary.defaultSlotPresets[initialSlot];
    const matchingSaved = defaultId
      ? savedForActor.find((p) => p.id === defaultId)
      : initialSlot === 'idle'
      ? undefined
      : savedForActor.find((p) => p.slot === initialSlot);

    if (matchingSaved) {
      const cloned: CustomMotionPreset = JSON.parse(JSON.stringify(matchingSaved));
      setDraft(cloned);
      setSavedPresetId(cloned.id);
      const startSample = sampleMotionPresetToPose(cloned, 0);
      setWorkingBones(startSample.bones);
      setWorkingHipsY(startSample.hipsOffsetY);
      setWorkingHandPoses(startSample.handPoses ? { ...startSample.handPoses } : {});
      setIsPlaying(false);
      const rec =
        cloned.propPlacement?.heldObjectId ||
        cloned.category === 'custom' ||
        (cloned.sourceType === 'mixamo' && cloned.slot === 'interact')
          ? cloned.propPlacement?.heldObjectId
            ? getRecommendedPropsForSlot(cloned.slot)
            : { heldObjectId: 'none' as const, interactedObjectId: 'none' as const }
          : getRecommendedPropsForSlot(initialSlot);
      setContextProps((p) => ({
        ...p,
        weapon: 'none',
        shield: false,
        ...rec,
        ...(cloned.propPlacement?.heldObjectId
          ? { heldObjectId: cloned.propPlacement.heldObjectId }
          : {}),
        inventoryItemId: null,
      }));
    } else {
      const template = buildStandardMotionPresetTemplate(initialSlot, {}, {
        rigArchetype: selectedActor.archetype,
        actorCategory: selectedActor.category,
        hipsHeightRef: runtimeInfo?.hipsHeightRef,
      });
      setDraft(template);
      setSavedPresetId(null);
      const startSample = sampleMotionPresetToPose(template, 0);
      setWorkingBones(startSample.bones);
      setWorkingHipsY(startSample.hipsOffsetY);
      setWorkingHandPoses(startSample.handPoses ? { ...startSample.handPoses } : {});
      setIsPlaying(false);
      const rec = getRecommendedPropsForSlot(initialSlot);
      setContextProps((p) => ({
        ...p,
        weapon: 'none',
        shield: false,
        ...rec,
        inventoryItemId: null,
      }));
    }
  }, [activeActorKey]);

  const boneNames = useMemo(() => {
    if (runtimeInfo?.boneNames.length) return runtimeInfo.boneNames;
    if (cachedInfo?.skeletonInfo.boneNames.length) return cachedInfo.skeletonInfo.boneNames;
    return selectedAsset?.boneNames ?? [];
  }, [runtimeInfo, cachedInfo, selectedAsset]);

  const activeArchetype: MotionRigArchetype =
    runtimeInfo?.archetype ?? selectedActor?.archetype ?? 'humanoid';

  const effectiveRig: CustomRigSettings | null = useMemo(() => {
    if (selectedAsset) {
      if (cachedInfo) return resolveRigSettings(cachedInfo, selectedAsset);
      if (selectedAsset.rigSettings) return selectedAsset.rigSettings;
    }
    if (runtimeInfo?.rigSettings) return runtimeInfo.rigSettings;
    return {
      mode: 'procedural',
      boneMap: {},
      limbSwingAxis: 'auto',
      armRelaxAngle: 0,
      armSpreadAngle: 0,
      idleArmSpreadAngle: 0,
      mirrorArmRelax: true,
      mirrorLimbSwing: false,
      motionStrength: 1,
      headMotion: 1,
      facingOffsetDeg: 0,
    };
  }, [selectedAsset, cachedInfo, runtimeInfo]);

  // Once the 3D rig reports its real boneNames/boneMap, remap an unedited initial built-in draft
  // so joint sliders and keyframes align 1:1 with the character's actual bone names.
  useEffect(() => {
    if (
      boneNames.length === 0 ||
      savedPresetId !== null ||
      isDirtyPose ||
      !draft.sourcePresetId?.startsWith('builtin_')
    ) {
      return;
    }
    const mappedValues = Object.values(effectiveRig?.boneMap ?? {}).filter(Boolean) as string[];
    if (mappedValues.length === 0) return;
    const boneSet = new Set(boneNames);
    const hasDirectMatch = draft.keyframes.some((kf) =>
      Object.keys(kf.bones).some((k) => boneSet.has(k))
    );
    if (hasDirectMatch) return;
    const rebuilt = buildStandardMotionPresetTemplate(draft.slot, effectiveRig?.boneMap ?? {}, {
      rigArchetype: activeArchetype,
      actorCategory: selectedActor?.category,
      availableBoneNames: boneNames,
      hipsHeightRef: runtimeInfo?.hipsHeightRef,
    });
    setDraft(rebuilt);
    const sampled = sampleMotionPresetToPose(rebuilt, playhead);
    setWorkingBones(sampled.bones);
    setWorkingHipsY(sampled.hipsOffsetY);
    setWorkingHandPoses(sampled.handPoses ? { ...sampled.handPoses } : {});
  }, [
    boneNames,
    effectiveRig,
    savedPresetId,
    isDirtyPose,
    isPlaying,
    draft.sourcePresetId,
    draft.slot,
    draft.keyframes,
    activeArchetype,
    selectedActor?.category,
    runtimeInfo?.hipsHeightRef,
    playhead,
  ]);

  useEffect(() => {
    if (!effectiveRig) {
      setGaitRigDraft(null);
      return;
    }
    if (!gaitDirty) {
      setGaitRigDraft({
        ...effectiveRig,
        boneMap: { ...effectiveRig.boneMap },
        slotTuning: effectiveRig.slotTuning ? { ...effectiveRig.slotTuning } : undefined,
      });
    }
  }, [effectiveRig, activeActorKey, gaitDirty]);

  const stageRig: CustomRigSettings | null =
    studioMode === 'gait' && gaitRigDraft ? gaitRigDraft : effectiveRig;

  const activeSlotTuning: SlotMotionTuning = useMemo(
    () => resolveSlotMotionTuning(stageRig ?? undefined, draft.slot),
    [stageRig, draft.slot]
  );

  const stageAsset: CustomAssetMeta | null = useMemo(() => {
    if (!selectedAsset) return null;
    if (studioMode !== 'gait') return selectedAsset;
    // In Base Gait mode, preview live procedural motion cleanly even if a keyframe preset overrides the slot
    if (!selectedAsset.defaultSlotPresets?.[draft.slot]) return selectedAsset;
    const nextDefs = { ...(selectedAsset.defaultSlotPresets ?? {}) };
    delete nextDefs[draft.slot];
    return {
      ...selectedAsset,
      defaultSlotPresets: nextDefs,
    };
  }, [selectedAsset, studioMode, draft.slot]);

  // Keep a valid bone selected whenever actor or bone list changes
  useEffect(() => {
    if (boneNames.length > 0 && (!selectedBone || !boneNames.includes(selectedBone))) {
      const preferred =
        boneNames.find((b) => b === 'MonsterHead_0') ??
        effectiveRig?.boneMap.rightUpperArm ??
        effectiveRig?.boneMap.head ??
        boneNames[0];
      setSelectedBone(preferred);
    }
  }, [boneNames, effectiveRig?.boneMap.rightUpperArm, effectiveRig?.boneMap.head, selectedBone]);

  const quickJoints = useMemo(
    () => (effectiveRig ? buildQuickJointList(boneNames, effectiveRig.boneMap) : []),
    [boneNames, effectiveRig]
  );

  // Organize silhouette body-map groups cleanly
  const bodySilhouette = useMemo(() => {
    const core = quickJoints.filter((q) => q.group === 'core');
    const leftArm = quickJoints.filter((q) => q.group === 'arms' && q.label.startsWith('L '));
    const rightArm = quickJoints.filter((q) => q.group === 'arms' && q.label.startsWith('R '));
    const leftLeg = quickJoints.filter((q) => q.group === 'legs' && q.label.startsWith('L '));
    const rightLeg = quickJoints.filter((q) => q.group === 'legs' && q.label.startsWith('R '));
    const leftWing = quickJoints.filter((q) => q.group === 'wings' && q.label.startsWith('L '));
    const rightWing = quickJoints.filter((q) => q.group === 'wings' && q.label.startsWith('R '));
    const tail = quickJoints.filter((q) => q.group === 'tail');
    return { core, leftArm, rightArm, leftLeg, rightLeg, leftWing, rightWing, tail };
  }, [quickJoints]);

  const sortedKeyframes = useMemo(
    () => [...draft.keyframes].sort((a, b) => a.time - b.time),
    [draft.keyframes]
  );

  const activeKeyframe = useMemo(
    () => sortedKeyframes.find((kf) => Math.abs(kf.time - playhead) < 0.018) ?? null,
    [sortedKeyframes, playhead]
  );

  const loopReport = useMemo(
    () => (effectiveRig ? analyzeLoopSeam(draft, effectiveRig.boneMap) : null),
    [draft, effectiveRig]
  );

  const fitReport = useMemo(
    () => evaluateMotionSafety(draft, boneNames, activeArchetype),
    [draft, boneNames, activeArchetype]
  );

  const builtInOriginalPreset = useMemo(() => {
    if (!compareOriginal || !selectedActor) return null;
    const origSlot = (draft.sourcePresetId as CustomClipSlot | undefined) ?? draft.slot;
    return buildStandardMotionPresetTemplate(origSlot, effectiveRig?.boneMap ?? {}, {
      rigArchetype: activeArchetype,
      actorCategory: selectedActor.category,
      availableBoneNames: boneNames,
      hipsHeightRef: runtimeInfo?.hipsHeightRef,
    });
  }, [compareOriginal, selectedActor, draft.sourcePresetId, draft.slot, effectiveRig, activeArchetype, boneNames, runtimeInfo?.hipsHeightRef]);

  const safeChainActiveIndex = Math.min(
    chainCursor.activeIndex,
    Math.max(0, chainSteps.length - 1)
  );
  const activeChainStep = chainSteps[safeChainActiveIndex] ?? null;
  const safeChainStepElapsed = activeChainStep
    ? Math.max(0, Math.min(activeChainStep.durationSec, chainCursor.stepElapsed))
    : 0;

  const chainTotalDuration = useMemo(
    () => Math.max(0.5, chainSteps.reduce((acc, s) => acc + Math.max(0.4, s.durationSec), 0)),
    [chainSteps]
  );

  const chainTotalElapsed = useMemo(() => {
    let sum = 0;
    for (let i = 0; i < safeChainActiveIndex && i < chainSteps.length; i++) {
      sum += chainSteps[i].durationSec;
    }
    return sum + safeChainStepElapsed;
  }, [chainSteps, safeChainActiveIndex, safeChainStepElapsed]);

  // Advance chained logic timeline smoothly when studioMode === 'chain' && chainPlaying
  useEffect(() => {
    if (studioMode !== 'chain' || !chainPlaying || chainSteps.length === 0 || store.isPlaying) {
      return;
    }
    let rafId = 0;
    let lastTs = performance.now();
    const stepTick = (now: number) => {
      const dt = Math.min(0.08, Math.max(0, (now - lastTs) / 1000)) * chainSpeed;
      lastTs = now;
      setChainCursor((prev) => {
        if (chainSteps.length === 0) return prev;
        let idx = Math.min(prev.activeIndex, chainSteps.length - 1);
        let elapsed = prev.stepElapsed + dt;
        let curDur = Math.max(0.4, chainSteps[idx].durationSec);
        while (elapsed >= curDur) {
          elapsed -= curDur;
          idx = (idx + 1) % chainSteps.length;
          curDur = Math.max(0.4, chainSteps[idx].durationSec);
        }
        return { activeIndex: idx, stepElapsed: elapsed };
      });
      rafId = requestAnimationFrame(stepTick);
    };
    rafId = requestAnimationFrame(stepTick);
    return () => cancelAnimationFrame(rafId);
  }, [studioMode, chainPlaying, chainSteps, chainSpeed, store.isPlaying]);

  const chainSeamMetrics = useMemo(() => {
    if (studioMode !== 'chain' || chainSteps.length === 0) return [];
    return chainSteps.map((stepA, idx) => {
      const nextIdx = (idx + 1) % chainSteps.length;
      const stepB = chainSteps[nextIdx];
      const deltaDeg = measureChainSeamRef.current
        ? measureChainSeamRef.current(stepA, stepB)
        : 0;
      const recommendedBlend =
        deltaDeg <= 10
          ? 0.2
          : Number(Math.min(0.95, Math.max(0.28, deltaDeg / 110)).toFixed(2));
      const minComfortBlend = deltaDeg <= 16 ? 0.12 : Math.min(0.42, deltaDeg / 150);
      const isSmooth = deltaDeg <= 14 || stepA.transitionBlendSec >= minComfortBlend;
      return {
        index: idx,
        nextIndex: nextIdx,
        stepA,
        stepB,
        deltaDeg,
        recommendedBlend,
        isSmooth,
      };
    });
  }, [studioMode, chainSteps, activeActorKey, runtimeInfo, effectiveRig]);

  const handleLoadChainPreset = useCallback(
    (preset: { id: string; name: string; description?: string; category?: MotionLibraryCategory; steps: LogicChainStep[] }) => {
      const cloned = cloneChainSteps(preset.steps);
      setActiveChainPresetId(preset.id);
      setChainSequenceName(preset.name);
      if (preset.category) setChainSequenceCategory(preset.category);
      setChainSteps(cloned);
      setChainCursor({ activeIndex: 0, stepElapsed: 0 });
      setChainPlaying(true);
      setStudioMode('chain');
      const chainSlot = cloned[0]?.slot ?? 'walk';
      const rec = getRecommendedPropsForSlot(
        cloned.some((s) => s.slot === 'drink') ? 'drink' : chainSlot
      );
      setContextProps((p) => ({ ...p, ...rec, inventoryItemId: null }));
      flashToast(`Loaded chain "${preset.name}"`);
    },
    [flashToast, setStudioMode]
  );

  const handleSaveCurrentChainSequence = useCallback(() => {
    if (chainSteps.length === 0) return;
    const cleanName = chainSequenceName.trim() || `Motion Sequence ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    const existing = (store.currentProject?.motionSequences ?? []).find(
      (s) => s.id === activeChainPresetId || s.name.toLowerCase() === cleanName.toLowerCase()
    );
    const seq: MotionSequencePreset = {
      id: existing?.id ?? uid(),
      name: cleanName,
      description: chainSteps.map((s) => s.label).join(' → '),
      category: chainSequenceCategory,
      steps: cloneChainSteps(chainSteps),
      loopSequence: false,
      updatedAt: new Date().toISOString(),
    };
    store.saveMotionSequence(seq);
    setActiveChainPresetId(seq.id);
    flashToast(`Saved sequence "${seq.name}" (available in Logic & Library)`);
  }, [
    chainSteps,
    chainSequenceName,
    chainSequenceCategory,
    activeChainPresetId,
    store,
    flashToast,
  ]);

  const handleAddPresetToChain = useCallback(
    (preset: CustomMotionPreset) => {
      const isBuiltInBrowser = preset.id.startsWith('builtin_browser_');
      const newStep: LogicChainStep = {
        id: uid(),
        slot: preset.slot,
        presetId: isBuiltInBrowser ? undefined : preset.id,
        label: preset.name,
        durationSec: Number(Math.max(0.8, Math.min(8.0, preset.duration || 1.6)).toFixed(1)),
        transitionBlendSec: Number((preset.blendOutSec ?? 0.34).toFixed(2)),
        heldHand: preset.slot === 'drink' || preset.slot === 'chopWood' || preset.slot === 'eat' ? 'right' : 'none',
        waveOverlay: false,
        upperBodyOnly: Boolean(preset.upperBodyFriendly && preset.slot === 'wave'),
      };
      setChainSteps((prev) => {
        const next = [...prev, newStep];
        setChainCursor({ activeIndex: next.length - 1, stepElapsed: 0 });
        return next;
      });
      flashToast(`Added "${preset.name}" to Logic Chain`);
    },
    [flashToast]
  );

  const handleUpdateChainStep = useCallback(
    (index: number, patch: Partial<LogicChainStep>) => {
      setChainSteps((prev) =>
        prev.map((s, i) => (i === index ? { ...s, ...patch } : s))
      );
    },
    []
  );

  const handleMoveChainStep = useCallback((index: number, dir: -1 | 1) => {
    setChainSteps((prev) => {
      const target = index + dir;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
    setChainCursor((prev) => ({
      activeIndex: prev.activeIndex === index ? index + dir : prev.activeIndex,
      stepElapsed: 0,
    }));
  }, []);

  const handleDeleteChainStep = useCallback(
    (index: number) => {
      setChainSteps((prev) => {
        if (prev.length <= 1) return prev;
        return prev.filter((_, i) => i !== index);
      });
      setChainCursor((prev) => ({
        activeIndex: Math.max(0, Math.min(prev.activeIndex, chainSteps.length - 2)),
        stepElapsed: 0,
      }));
    },
    [chainSteps.length]
  );

  const handleAddChainStep = useCallback(
    (slot: CustomClipSlot) => {
      const meta = MOTION_SLOT_META_BY_SLOT[slot];
      const defaultDur =
        slot === 'drink' ? 12.0 : Math.max(1.4, Math.min(4.0, meta?.defaultDuration ?? 2.2));
      const newStep: LogicChainStep = {
        id: uid(),
        slot,
        label: meta?.label.replace(/ \(.*\)$/, '') ?? slot,
        durationSec: Number(defaultDur.toFixed(1)),
        transitionBlendSec: 0.42,
        heldHand: slot === 'drink' || slot === 'chopWood' || slot === 'eat' ? 'right' : 'none',
        waveOverlay: false,
      };
      setChainSteps((prev) => {
        const next = [...prev, newStep];
        setChainCursor({ activeIndex: next.length - 1, stepElapsed: 0 });
        return next;
      });
      if (slot === 'drink') {
        setContextProps((p) => ({
          ...p,
          ...getRecommendedPropsForSlot('drink'),
          inventoryItemId: null,
        }));
      }
      flashToast(`Added "${newStep.label}" to chain`);
    },
    [flashToast]
  );

  const handleAutoSmoothAllSeams = useCallback(() => {
    setChainSteps((prev) =>
      prev.map((stepA, idx) => {
        const stepB = prev[(idx + 1) % prev.length];
        const deltaDeg = measureChainSeamRef.current
          ? measureChainSeamRef.current(stepA, stepB)
          : 36;
        const opt =
          deltaDeg <= 10
            ? 0.22
            : Number(Math.min(0.95, Math.max(0.32, deltaDeg / 110)).toFixed(2));
        return { ...stepA, transitionBlendSec: opt };
      })
    );
    flashToast('Auto-smoothed all chain transition seams');
  }, [flashToast]);

  const scrubChainToTotalSec = useCallback(
    (totalSec: number) => {
      if (chainSteps.length === 0) return;
      const clamped = Math.max(0, Math.min(chainTotalDuration - 0.001, totalSec));
      let acc = 0;
      for (let i = 0; i < chainSteps.length; i++) {
        const dur = Math.max(0.4, chainSteps[i].durationSec);
        if (clamped <= acc + dur || i === chainSteps.length - 1) {
          setChainCursor({ activeIndex: i, stepElapsed: Math.max(0, clamped - acc) });
          return;
        }
        acc += dur;
      }
    },
    [chainSteps, chainTotalDuration]
  );

  const effectiveTestOverride: RigTestOverride = useMemo(() => {
    if (boneNames.length === 0) return null;
    if (studioMode === 'gait') return null;
    if (studioMode === 'chain') {
      if (chainSteps.length === 0) return null;
      return {
        kind: 'logicChainPreview',
        steps: chainSteps,
        activeIndex: safeChainActiveIndex,
        stepElapsedSec: safeChainStepElapsed,
        playing: chainPlaying,
        playbackSpeed: chainSpeed,
        drinkEpisodeDuration:
          activeChainStep?.slot === 'drink' ? activeChainStep.durationSec : 12.0,
        libraryPresets: [
          { ...draft, id: '__studio_live_draft__' },
          ...(store.currentProject?.customMotionLibrary ?? []),
        ],
      };
    }
    if (compareOriginal && builtInOriginalPreset) {
      return {
        kind: 'presetPreview',
        preset: builtInOriginalPreset,
        timeNorm: isPlaying ? playStartNormRef.current : playhead,
        playing: isPlaying,
        playbackSpeed: timelineSpeed,
      };
    }
    if (isPlaying && draft.keyframes.length >= 2) {
      return {
        kind: 'presetPreview',
        preset: draft,
        timeNorm: playStartNormRef.current,
        playing: true,
        playbackSpeed: timelineSpeed,
      };
    }
    const effectiveCanonicalArmRestDeg =
      typeof draft.canonicalArmRestDeg === 'number'
        ? draft.canonicalArmRestDeg
        : isLegacyBuiltinCanonicalPreset(draft)
        ? 0
        : undefined;
    const activeHandPoses =
      workingHandPoses.right || workingHandPoses.left ? workingHandPoses : undefined;
    return {
      kind: 'poseSnapshot',
      bones: workingBones,
      hipsOffsetY: workingHipsY,
      hipsHeightRef: draft.hipsHeightRef,
      canonicalArmRestDeg: effectiveCanonicalArmRestDeg,
      isMixamoSource: draft.sourceType === 'mixamo',
      handPoses: activeHandPoses,
    };
  }, [
    boneNames.length,
    studioMode,
    chainSteps,
    safeChainActiveIndex,
    safeChainStepElapsed,
    chainPlaying,
    chainSpeed,
    activeChainStep?.slot,
    activeChainStep?.durationSec,
    store.currentProject?.customMotionLibrary,
    compareOriginal,
    builtInOriginalPreset,
    isPlaying,
    timelineSpeed,
    draft,
    isPlaying ? 0 : playhead,
    workingBones,
    workingHipsY,
    workingHandPoses,
  ]);

  const ghostStartPose = useMemo(() => {
    if (!showLoopGhost || !draft.loop || draft.keyframes.length === 0) return null;
    const sorted = [...draft.keyframes].sort((a, b) => a.time - b.time);
    return {
      bones: sorted[0].bones,
      hipsOffsetY: sorted[0].hipsOffsetY ?? 0,
    };
  }, [showLoopGhost, draft]);

  // Resolve adjacent Previous & Next keyframes around the playhead for Onion Skinning
  const { prevKeyframe, nextKeyframe } = useMemo(() => {
    if (sortedKeyframes.length === 0) {
      return { prevKeyframe: null, nextKeyframe: null };
    }
    let prev: CustomPoseKeyframe | null = null;
    let next: CustomPoseKeyframe | null = null;

    for (const kf of sortedKeyframes) {
      if (kf.time < playhead - 0.018) {
        prev = kf;
      } else if (kf.time > playhead + 0.018 && !next) {
        next = kf;
      }
    }

    // Wrap around seamlessly when looping so 0% sees the last key and final key sees 0% start
    if (draft.loop && sortedKeyframes.length >= 2) {
      if (!prev) {
        const last = sortedKeyframes[sortedKeyframes.length - 1];
        if ((!activeKeyframe || last.id !== activeKeyframe.id) && last.id !== next?.id) {
          prev = last;
        }
      }
      if (!next) {
        const first = sortedKeyframes[0];
        if ((!activeKeyframe || first.id !== activeKeyframe.id) && first.id !== prev?.id) {
          next = first;
        }
      }
    }

    return { prevKeyframe: prev, nextKeyframe: next };
  }, [sortedKeyframes, playhead, draft.loop, activeKeyframe]);

  const onionSkinConfig: OnionSkinConfig = useMemo(
    () => ({
      enabled: onionEnabled && (onionShowPrev || onionShowNext),
      prevPose:
        !isPlaying && onionEnabled && onionShowPrev && prevKeyframe
          ? { bones: prevKeyframe.bones, hipsOffsetY: prevKeyframe.hipsOffsetY ?? 0 }
          : null,
      nextPose:
        !isPlaying && onionEnabled && onionShowNext && nextKeyframe
          ? { bones: nextKeyframe.bones, hipsOffsetY: nextKeyframe.hipsOffsetY ?? 0 }
          : null,
      opacity: onionOpacity,
    }),
    [
      isPlaying,
      onionEnabled,
      onionShowPrev,
      onionShowNext,
      isPlaying ? null : prevKeyframe,
      isPlaying ? null : nextKeyframe,
      onionOpacity,
    ]
  );

  // Pose & Keyframe Handlers
  const handleSelectBone = useCallback((boneName: string) => {
    setIsPlaying(false);
    setSelectedBone(boneName);
  }, []);

  const handleChangeBoneAngles = useCallback(
    (boneName: string, angles: BonePoseAngles) => {
      setIsPlaying(false);
      setIsDirtyPose(true);
      const isLocked = !unlockedJoints[boneName];
      const clamped: BonePoseAngles = isLocked
        ? clampBoneAnglesToBiomechanics(
            boneName,
            angles,
            effectiveRig?.boneMap,
            activeArchetype,
            effectiveRig?.armRelaxAngle ?? 0
          )
        : [
            Math.max(-165, Math.min(165, Math.round(angles[0] * 2) / 2)),
            Math.max(-165, Math.min(165, Math.round(angles[1] * 2) / 2)),
            Math.max(-165, Math.min(165, Math.round(angles[2] * 2) / 2)),
          ];

      setWorkingBones((prev) => {
        const next = { ...prev };
        const isZero =
          Math.abs(clamped[0]) < 0.25 &&
          Math.abs(clamped[1]) < 0.25 &&
          Math.abs(clamped[2]) < 0.25;

        if (isZero) {
          delete next[boneName];
        } else {
          next[boneName] = clamped;
        }

        // Live Mirror Mode: automatically mirror the opposite limb in real time!
        if (liveMirror && effectiveRig) {
          const opp = getMirroredBoneCounterpart(boneName, boneNames, effectiveRig.boneMap);
          if (opp) {
            if (isZero) {
              delete next[opp];
            } else {
              const mirroredRaw: BonePoseAngles = [clamped[0], -clamped[1], -clamped[2]];
              next[opp] = !unlockedJoints[opp]
                ? clampBoneAnglesToBiomechanics(
                    opp,
                    mirroredRaw,
                    effectiveRig.boneMap,
                    activeArchetype,
                    effectiveRig.armRelaxAngle ?? 0
                  )
                : mirroredRaw;
            }
          }
        }
        return next;
      });
    },
    [liveMirror, boneNames, effectiveRig, unlockedJoints, activeArchetype]
  );

  const handleToggleJointLock = useCallback(
    (boneName: string) => {
      const currentlyUnlocked = Boolean(unlockedJoints[boneName]);
      const nextUnlocked = !currentlyUnlocked;
      setUnlockedJoints((prev) => {
        const next = { ...prev };
        if (nextUnlocked) {
          next[boneName] = true;
        } else {
          delete next[boneName];
        }
        return next;
      });

      if (!nextUnlocked) {
        // Re-locking: snap current angles safely inside biomechanical limits
        setWorkingBones((prev) => {
          const cur = prev[boneName];
          if (!cur) return prev;
          const clamped = clampBoneAnglesToBiomechanics(
            boneName,
            cur,
            effectiveRig?.boneMap,
            activeArchetype,
            effectiveRig?.armRelaxAngle ?? 0
          );
          if (
            clamped[0] === cur[0] &&
            clamped[1] === cur[1] &&
            clamped[2] === cur[2]
          ) {
            return prev;
          }
          setIsDirtyPose(true);
          return { ...prev, [boneName]: clamped };
        });
        flashToast('Joint ROM safeguard locked to natural limits');
      } else {
        flashToast('Joint unlocked for free rotation — click lock again to undo');
      }
    },
    [unlockedJoints, effectiveRig, activeArchetype, flashToast]
  );

  const handleNudgeAxis = useCallback(
    (axisIdx: 0 | 1 | 2, delta: number) => {
      if (!selectedBone) return;
      const cur = workingBones[selectedBone] ?? [0, 0, 0];
      const next: BonePoseAngles = [cur[0], cur[1], cur[2]];
      next[axisIdx] = Math.max(-165, Math.min(165, cur[axisIdx] + delta));
      handleChangeBoneAngles(selectedBone, next);
    },
    [selectedBone, workingBones, handleChangeBoneAngles]
  );

  const handleChangeHipsY = useCallback((hipsY: number) => {
    setIsPlaying(false);
    setIsDirtyPose(true);
    setWorkingHipsY(Math.round(hipsY * 100) / 100);
  }, []);

  const handleResetJoint = useCallback(
    (boneName: string) => {
      setIsPlaying(false);
      setIsDirtyPose(true);
      setWorkingBones((prev) => {
        const next = { ...prev };
        let changed = false;
        if (boneName in next) {
          delete next[boneName];
          changed = true;
        }
        if (liveMirror && effectiveRig) {
          const opp = getMirroredBoneCounterpart(boneName, boneNames, effectiveRig.boneMap);
          if (opp && opp in next) {
            delete next[opp];
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    },
    [liveMirror, boneNames, effectiveRig]
  );

  const handleApplyMirrorPose = useCallback(
    (mode: MirrorPoseMode) => {
      if (!effectiveRig) return;
      setIsPlaying(false);
      setWorkingBones((prev) => mirrorPoseBones(prev, boneNames, effectiveRig.boneMap, mode));
      setWorkingHandPoses((prev) => {
        if (!prev.right && !prev.left) return prev;
        if (mode === 'flip') {
          return {
            ...(prev.left ? { right: { ...prev.left } } : {}),
            ...(prev.right ? { left: { ...prev.right } } : {}),
          };
        }
        if (mode === 'leftToRight') {
          return prev.left ? { left: { ...prev.left }, right: { ...prev.left } } : prev;
        }
        return prev.right ? { left: { ...prev.right }, right: { ...prev.right } } : prev;
      });
      setIsDirtyPose(true);
      flashToast(
        mode === 'flip'
          ? 'Flipped Left ↔ Right pose'
          : mode === 'leftToRight'
          ? 'Mirrored Left → Right'
          : 'Mirrored Right → Left'
      );
    },
    [boneNames, effectiveRig, flashToast]
  );

  const handleResetPose = useCallback(() => {
    setIsPlaying(false);
    setIsDirtyPose(true);
    setActiveSavedPoseId(null);
    setWorkingBones({});
    setWorkingHipsY(0);
    setWorkingHandPoses({});
  }, []);

  const cloneHandPosesOpt = useCallback((hp?: KeyframeHandPoses): KeyframeHandPoses | undefined => {
    if (!hp || (!hp.right && !hp.left)) return undefined;
    return {
      ...(hp.right ? { right: { ...hp.right } } : {}),
      ...(hp.left ? { left: { ...hp.left } } : {}),
    };
  }, []);

  const handleChangeWorkingHandPoses = useCallback((next: KeyframeHandPoses) => {
    setIsPlaying(false);
    setActiveSavedPoseId(null);
    setWorkingHandPoses(next);
    setIsDirtyPose(true);
  }, []);

  const handleKeyHandAtPlayhead = useCallback(
    (target: HandEditTarget, overridePoses?: KeyframeHandPoses) => {
      setIsPlaying(false);
      const source = overridePoses ?? workingHandPoses;
      const fallbackPose = canPlaceActiveProp
        ? getHandGesturePresetPose('grip')
        : getHandGesturePresetPose('relaxed');
      const nextWorking: KeyframeHandPoses = { ...source };
      if ((target === 'right' || target === 'both') && !nextWorking.right) {
        nextWorking.right = { ...fallbackPose };
      }
      if ((target === 'left' || target === 'both') && !nextWorking.left) {
        nextWorking.left = { ...fallbackPose };
      }
      setWorkingHandPoses(nextWorking);

      setDraft((prev) => {
        const clonedBones: Record<string, BonePoseAngles> = {};
        for (const [k, v] of Object.entries(workingBones)) {
          clonedBones[k] = [v[0], v[1], v[2]];
        }
        const existingIdx = prev.keyframes.findIndex((kf) => Math.abs(kf.time - playhead) < 0.018);
        let nextKeys: CustomPoseKeyframe[];
        if (existingIdx >= 0) {
          nextKeys = prev.keyframes.map((kf, i) => {
            if (i !== existingIdx) return kf;
            const mergedHands: KeyframeHandPoses = { ...(kf.handPoses ?? {}) };
            if ((target === 'right' || target === 'both') && nextWorking.right) {
              mergedHands.right = { ...nextWorking.right };
            }
            if ((target === 'left' || target === 'both') && nextWorking.left) {
              mergedHands.left = { ...nextWorking.left };
            }
            return {
              ...kf,
              bones: clonedBones,
              hipsOffsetY: workingHipsY,
              handPoses: cloneHandPosesOpt(mergedHands),
            };
          });
        } else {
          const keyedHands: KeyframeHandPoses = {};
          if ((target === 'right' || target === 'both') && nextWorking.right) {
            keyedHands.right = { ...nextWorking.right };
          }
          if ((target === 'left' || target === 'both') && nextWorking.left) {
            keyedHands.left = { ...nextWorking.left };
          }
          nextKeys = [
            ...prev.keyframes,
            {
              id: uid(),
              time: Math.round(playhead * 100) / 100,
              bones: clonedBones,
              hipsOffsetY: workingHipsY,
              handPoses: cloneHandPosesOpt(keyedHands),
            },
          ].sort((a, b) => a.time - b.time);
        }
        return { ...prev, keyframes: nextKeys, updatedAt: new Date().toISOString() };
      });
      setIsDirtyPose(false);
      const sideLabel = target === 'both' ? 'Hands' : target === 'right' ? 'Right hand' : 'Left hand';
      flashToast(`${sideLabel} keyed at ${Math.round(playhead * 100)}%`);
    },
    [workingHandPoses, canPlaceActiveProp, workingBones, workingHipsY, playhead, cloneHandPosesOpt, flashToast]
  );

  const handleApplyHandToWholeMove = useCallback(
    (target: HandEditTarget) => {
      setIsPlaying(false);
      const fallbackPose = canPlaceActiveProp
        ? getHandGesturePresetPose('grip')
        : getHandGesturePresetPose('relaxed');
      const poseR =
        target === 'right' || target === 'both'
          ? { ...(workingHandPoses.right ?? workingHandPoses.left ?? fallbackPose) }
          : undefined;
      const poseL =
        target === 'left' || target === 'both'
          ? { ...(workingHandPoses.left ?? workingHandPoses.right ?? fallbackPose) }
          : undefined;

      setWorkingHandPoses((prev) => ({
        ...prev,
        ...(poseR ? { right: poseR } : {}),
        ...(poseL ? { left: poseL } : {}),
      }));

      setDraft((prev) => {
        const sorted = [...prev.keyframes].sort((a, b) => a.time - b.time);
        if (sorted.length === 0) return prev;
        const firstId = sorted[0].id;
        const nextKeys = sorted.map((kf) => {
          const nextHands: KeyframeHandPoses = { ...(kf.handPoses ?? {}) };
          if (kf.id === firstId) {
            if (poseR) nextHands.right = { ...poseR };
            if (poseL) nextHands.left = { ...poseL };
          } else {
            if (poseR) delete nextHands.right;
            if (poseL) delete nextHands.left;
          }
          const clean = cloneHandPosesOpt(nextHands);
          if (clean) return { ...kf, handPoses: clean };
          const { handPoses: _removed, ...rest } = kf;
          return rest;
        });
        return { ...prev, keyframes: nextKeys, updatedAt: new Date().toISOString() };
      });
      setIsDirtyPose(false);
      const sideLabel = target === 'both' ? 'Both hands' : target === 'right' ? 'Right hand' : 'Left hand';
      flashToast(`${sideLabel} pose held across entire move`);
    },
    [canPlaceActiveProp, workingHandPoses, cloneHandPosesOpt, flashToast]
  );

  const handleClearHandKeysInMove = useCallback(
    (target: HandEditTarget) => {
      setIsPlaying(false);
      setWorkingHandPoses((prev) => {
        const next = { ...prev };
        if (target === 'right' || target === 'both') delete next.right;
        if (target === 'left' || target === 'both') delete next.left;
        return next;
      });
      setDraft((prev) => {
        const nextKeys = prev.keyframes.map((kf) => {
          if (!kf.handPoses) return kf;
          const nextHands: KeyframeHandPoses = { ...kf.handPoses };
          if (target === 'right' || target === 'both') delete nextHands.right;
          if (target === 'left' || target === 'both') delete nextHands.left;
          const clean = cloneHandPosesOpt(nextHands);
          if (clean) return { ...kf, handPoses: clean };
          const { handPoses: _removed, ...rest } = kf;
          return rest;
        });
        return { ...prev, keyframes: nextKeys, updatedAt: new Date().toISOString() };
      });
      const sideLabel = target === 'both' ? 'Both hands' : target === 'right' ? 'Right hand' : 'Left hand';
      flashToast(`${sideLabel} reset to automatic grip`);
    },
    [cloneHandPosesOpt, flashToast]
  );

  const handleScrub = useCallback(
    (timeNorm: number) => {
      setIsPlaying(false);
      setPlayhead(timeNorm);
      setActiveSavedPoseId(null);
      const sampled = sampleMotionPresetToPose(draft, timeNorm);
      setWorkingBones(sampled.bones);
      setWorkingHipsY(sampled.hipsOffsetY);
      setWorkingHandPoses(sampled.handPoses ? { ...sampled.handPoses } : {});
      setIsDirtyPose(false);
    },
    [draft]
  );

  const handleMoveKeyframeTime = useCallback(
    (kfId: string, nextTimeRaw: number) => {
      const clampedTime = Math.max(0, Math.min(1, Math.round(nextTimeRaw * 100) / 100));
      setIsPlaying(false);
      setActiveSavedPoseId(null);
      setDraft((prev) => {
        const nextKeys = prev.keyframes
          .map((kf) => (kf.id === kfId ? { ...kf, time: clampedTime } : kf))
          .sort((a, b) => a.time - b.time);
        const nextDraft = { ...prev, keyframes: nextKeys, updatedAt: new Date().toISOString() };
        const sampled = sampleMotionPresetToPose(nextDraft, clampedTime);
        setWorkingBones(sampled.bones);
        setWorkingHipsY(sampled.hipsOffsetY);
        setWorkingHandPoses(sampled.handPoses ? { ...sampled.handPoses } : {});
        return nextDraft;
      });
      setPlayhead(clampedTime);
      setIsDirtyPose(false);
    },
    []
  );

  const handleTogglePlay = useCallback(() => {
    if (isPlaying) {
      if (!compareOriginal) {
        const sampled = sampleMotionPresetToPose(draft, playhead);
        setWorkingBones(sampled.bones);
        setWorkingHipsY(sampled.hipsOffsetY);
        setWorkingHandPoses(sampled.handPoses ? { ...sampled.handPoses } : {});
        setIsDirtyPose(false);
      }
      setIsPlaying(false);
      return;
    }
    const activePreset =
      compareOriginal && builtInOriginalPreset ? builtInOriginalPreset : draft;
    if (activePreset.keyframes.length < 2) return;
    const startNorm = playhead >= 0.98 ? 0 : playhead;
    playStartNormRef.current = startNorm;
    if (startNorm !== playhead) {
      setPlayhead(0);
    }
    setIsPlaying(true);
  }, [builtInOriginalPreset, compareOriginal, draft, isPlaying, playhead]);

  const handleSaveKeyframe = useCallback(() => {
    setIsPlaying(false);
    setDraft((prev) => {
      const clonedBones: Record<string, BonePoseAngles> = {};
      for (const [k, v] of Object.entries(workingBones)) {
        clonedBones[k] = [v[0], v[1], v[2]];
      }
      const clonedHands = cloneHandPosesOpt(workingHandPoses);
      const existingIdx = prev.keyframes.findIndex(
        (kf) => Math.abs(kf.time - playhead) < 0.018
      );
      let nextKeys: CustomPoseKeyframe[];
      if (existingIdx >= 0) {
        nextKeys = prev.keyframes.map((kf, i) => {
          if (i !== existingIdx) return kf;
          if (clonedHands) {
            return { ...kf, bones: clonedBones, hipsOffsetY: workingHipsY, handPoses: clonedHands };
          }
          const { handPoses: _removed, ...rest } = kf;
          return { ...rest, bones: clonedBones, hipsOffsetY: workingHipsY };
        });
      } else {
        nextKeys = [
          ...prev.keyframes,
          {
            id: uid(),
            time: Math.round(playhead * 100) / 100,
            bones: clonedBones,
            hipsOffsetY: workingHipsY,
            ...(clonedHands ? { handPoses: clonedHands } : {}),
          },
        ].sort((a, b) => a.time - b.time);
      }
      return { ...prev, keyframes: nextKeys, updatedAt: new Date().toISOString() };
    });
    setIsDirtyPose(false);
    flashToast(`Keyframe saved at ${(playhead * draft.duration).toFixed(2)}s`);
  }, [workingBones, workingHipsY, workingHandPoses, cloneHandPosesOpt, playhead, draft.duration, flashToast]);

  const handleDeleteKeyframe = useCallback(
    (kfId: string) => {
      setIsPlaying(false);
      setDraft((prev) => {
        if (prev.keyframes.length <= 1) return prev;
        const nextKeys = prev.keyframes.filter((k) => k.id !== kfId);
        const nextDraft = { ...prev, keyframes: nextKeys, updatedAt: new Date().toISOString() };
        const sampled = sampleMotionPresetToPose(nextDraft, playhead);
        setWorkingBones(sampled.bones);
        setWorkingHipsY(sampled.hipsOffsetY);
        setWorkingHandPoses(sampled.handPoses ? { ...sampled.handPoses } : {});
        setIsDirtyPose(false);
        return nextDraft;
      });
    },
    [playhead]
  );

  const handleMatchEndToStart = useCallback(() => {
    setIsPlaying(false);
    setDraft((prev) => {
      const sorted = [...prev.keyframes].sort((a, b) => a.time - b.time);
      if (sorted.length === 0) return prev;
      const start = sorted[0];
      const startBonesCopy: Record<string, BonePoseAngles> = {};
      for (const [k, v] of Object.entries(start.bones)) {
        startBonesCopy[k] = [v[0], v[1], v[2]];
      }
      const startHips = start.hipsOffsetY ?? 0;
      const startHands = cloneHandPosesOpt(start.handPoses);
      const endIdx = sorted.findIndex((kf) => kf.time >= 0.98);
      let nextKeys: CustomPoseKeyframe[];
      if (endIdx >= 0 && sorted[endIdx].id !== start.id) {
        nextKeys = sorted.map((kf, idx) =>
          idx === endIdx
            ? {
                ...kf,
                time: 1,
                bones: startBonesCopy,
                hipsOffsetY: startHips,
                ...(startHands ? { handPoses: startHands } : {}),
              }
            : kf
        );
      } else {
        nextKeys = [
          ...sorted,
          {
            id: uid(),
            time: 1,
            bones: startBonesCopy,
            hipsOffsetY: startHips,
            ...(startHands ? { handPoses: startHands } : {}),
          },
        ];
      }
      setPlayhead(1);
      setWorkingBones(startBonesCopy);
      setWorkingHipsY(startHips);
      setWorkingHandPoses(startHands ? { ...startHands } : {});
      setIsDirtyPose(false);
      return { ...prev, keyframes: nextKeys, updatedAt: new Date().toISOString() };
    });
    flashToast('End keyframe matched to 0% Start');
  }, [cloneHandPosesOpt, flashToast]);

  const handleGrabLivePose = useCallback(
    (slot: CustomClipSlot) => {
      setIsPlaying(false);
      const effectiveCanonical =
        typeof draft.canonicalArmRestDeg === 'number'
          ? draft.canonicalArmRestDeg
          : isLegacyBuiltinCanonicalPreset(draft)
          ? 0
          : undefined;
      const captured = captureLivePoseRef.current?.(
        slot,
        effectiveCanonical,
        draft.sourceType === 'mixamo'
      );
      if (!captured) return;
      setWorkingBones(captured.bones);
      setWorkingHipsY(captured.hipsOffsetY);
      setIsDirtyPose(true);
      const label = SLOT_OPTIONS.find((s) => s.slot === slot)?.short ?? slot;
      flashToast(`Sampled ${label} pose`);
    },
    [draft, flashToast]
  );

  const handleSnapStartToIdle = useCallback(() => {
    setIsPlaying(false);
    setPropEditMode(false);
    const effectiveCanonical =
      typeof draft.canonicalArmRestDeg === 'number'
        ? draft.canonicalArmRestDeg
        : isLegacyBuiltinCanonicalPreset(draft)
        ? 0
        : undefined;
    const captured = captureLivePoseRef.current?.(
      'idle',
      effectiveCanonical,
      draft.sourceType === 'mixamo'
    );
    let idleBones: Record<string, BonePoseAngles> = {};
    let idleHipsY = 0;
    if (captured) {
      for (const [k, v] of Object.entries(captured.bones)) {
        idleBones[k] = [v[0], v[1], v[2]];
      }
      idleHipsY = captured.hipsOffsetY;
    } else {
      const boneMap = stageRig?.boneMap ?? effectiveRig?.boneMap ?? {};
      const idleTpl = buildStandardMotionPresetTemplate('idle', boneMap, {
        rigArchetype: activeArchetype,
        actorCategory: selectedActor?.category,
        availableBoneNames: boneNames,
        hipsHeightRef: runtimeInfo?.hipsHeightRef,
      });
      const sampled = sampleMotionPresetToPose(idleTpl, 0);
      idleBones = sampled.bones;
      idleHipsY = sampled.hipsOffsetY;
    }

    setDraft((prev) => {
      const sorted = [...prev.keyframes].sort((a, b) => a.time - b.time);
      const zeroIdx = sorted.findIndex((kf) => kf.time <= 0.02);
      const nextKeys: CustomPoseKeyframe[] =
        zeroIdx >= 0
          ? sorted.map((kf, idx) =>
              idx === zeroIdx
                ? { ...kf, time: 0, bones: idleBones, hipsOffsetY: idleHipsY }
                : kf
            )
          : [
              {
                id: uid(),
                time: 0,
                bones: idleBones,
                hipsOffsetY: idleHipsY,
              },
              ...sorted,
            ];
      return { ...prev, keyframes: nextKeys, updatedAt: new Date().toISOString() };
    });
    setPlayhead(0);
    setWorkingBones(idleBones);
    setWorkingHipsY(idleHipsY);
    setIsDirtyPose(false);
    flashToast('Snapped 0% keyframe to standing Idle pose');
  }, [
    activeArchetype,
    boneNames,
    draft,
    effectiveRig?.boneMap,
    flashToast,
    runtimeInfo?.hipsHeightRef,
    selectedActor?.category,
    stageRig?.boneMap,
  ]);

  const handlePreviewWithIdleLeadIn = useCallback(() => {
    setIsPlaying(false);
    setPropEditMode(false);
    // Commit current working edits into the draft before previewing Idle -> Draft -> Idle
    const committed = buildFinalizedDraft(draft.id || uid(), draft.name);
    setDraft(committed);
    setIsDirtyPose(false);

    const clipDur = Number(
      Math.max(1.0, Math.min(8.0, committed.loop ? committed.duration * 2 : committed.duration)).toFixed(1)
    );
    const previewChain: LogicChainStep[] = [
      {
        id: uid(),
        slot: 'idle',
        label: 'Idle (Standing)',
        durationSec: 1.2,
        transitionBlendSec: 0.34,
        heldHand: 'none',
        waveOverlay: false,
      },
      {
        id: uid(),
        slot: committed.slot,
        presetId: '__studio_live_draft__',
        label: committed.name || 'Current Motion',
        durationSec: clipDur,
        transitionBlendSec: 0.36,
        heldHand: 'none',
        waveOverlay: false,
      },
      {
        id: uid(),
        slot: 'idle',
        label: 'Idle (Return)',
        durationSec: 1.4,
        transitionBlendSec: 0.34,
        heldHand: 'none',
        waveOverlay: false,
      },
    ];
    setChainSteps(previewChain);
    setChainCursor({ activeIndex: 0, stepElapsed: 0 });
    setChainPlaying(true);
    setStudioMode('chain');
    flashToast(`Previewing Idle → "${committed.name}" → Idle transition`);
  }, [draft, flashToast, setStudioMode]);

  const buildFinalizedDraft = (presetId: string, name: string): CustomMotionPreset => {
    let keys = draft.keyframes;
    if (isDirtyPose || keys.length === 0) {
      const clonedBones: Record<string, BonePoseAngles> = {};
      for (const [k, v] of Object.entries(workingBones)) {
        clonedBones[k] = [v[0], v[1], v[2]];
      }
      const clonedHands = cloneHandPosesOpt(workingHandPoses);
      const existingIdx = keys.findIndex((kf) => Math.abs(kf.time - playhead) < 0.018);
      if (existingIdx >= 0) {
        keys = keys.map((kf, i) => {
          if (i !== existingIdx) return kf;
          if (clonedHands) {
            return { ...kf, bones: clonedBones, hipsOffsetY: workingHipsY, handPoses: clonedHands };
          }
          const { handPoses: _removed, ...rest } = kf;
          return { ...rest, bones: clonedBones, hipsOffsetY: workingHipsY };
        });
      } else {
        keys = [
          ...keys,
          {
            id: uid(),
            time: Math.round(playhead * 100) / 100,
            bones: clonedBones,
            hipsOffsetY: workingHipsY,
            ...(clonedHands ? { handPoses: clonedHands } : {}),
          },
        ].sort((a, b) => a.time - b.time);
      }
    }
    const includePropPlacement =
      canPlaceActiveProp &&
      (propGripDirty ||
        hasCustomPropGripOffset(propGripDraft) ||
        Boolean(contextProps.heldObjectId?.startsWith('inv:')) ||
        Boolean(contextProps.heldObjectId?.startsWith('asset:')));
    return {
      ...draft,
      id: presetId,
      name: name.trim() || draft.name.trim() || `Custom ${draft.slot}`,
      actorCategory: selectedActor?.category ?? draft.actorCategory,
      rigArchetype: activeArchetype,
      hipsHeightRef: runtimeInfo?.hipsHeightRef ?? draft.hipsHeightRef,
      keyframes: keys,
      propPlacement: includePropPlacement
        ? {
            heldObjectId: contextProps.heldObjectId,
            attachBodyPart: propGripDraft.attachBodyPart,
            position: [...propGripDraft.position],
            rotationDeg: [...propGripDraft.rotationDeg],
            scale: propGripDraft.scale,
          }
        : draft.propPlacement,
      updatedAt: new Date().toISOString(),
    };
  };

  const handleImportPropGlb = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportingProp(true);
    try {
      const meta = await store.uploadCustomGlb(file, 'prop');
      await loadCustomAssetToCache(meta.id, 'prop');
      const itemId = `prop_${uid()}`;
      const newItem = {
        id: itemId,
        name: meta.name,
        category: 'tool' as const,
        colorHex: '#94A3B8',
        icon: 'wrench',
        description: `Imported 3D prop (${meta.fileName})`,
        meshKind: 'sword' as const,
        customAssetId: meta.id,
        attachBodyPart: 'rightHand' as ObjectAttachBodyPart,
        gripTransform: {
          attachBodyPart: 'rightHand' as ObjectAttachBodyPart,
          position: [0, 0, 0] as [number, number, number],
          rotationDeg: [0, 0, 0] as [number, number, number],
          scale: 1,
        },
      };
      store.addInventoryItem(newItem);
      await store.updateCustomAssetMeta({
        ...meta,
        attachBodyPart: 'rightHand',
        linkedInventoryItemId: itemId,
        gripTransform: newItem.gripTransform,
      });
      setIsPlaying(false);
      setStudioMode('pose');
      setContextProps((p) => ({
        ...p,
        heldObjectId: `inv:${itemId}`,
        inventoryItemId: null,
      }));
      setPropGripDraft(newItem.gripTransform);
      setPropGripDirty(false);
      setPropGizmoMode('translate');
      setPropEditMode(true);
      flashToast(`Imported "${meta.name}" — drag the 3D gizmo to place it in hand!`);
    } catch {
      flashToast('Could not import .GLB prop file');
    } finally {
      setImportingProp(false);
    }
  };

  const persistPropGripToItemOrAsset = async (): Promise<boolean> => {
    const savedGrip: PropGripTransform = {
      attachBodyPart: propGripDraft.attachBodyPart ?? 'rightHand',
      position: [...propGripDraft.position],
      rotationDeg: [...propGripDraft.rotationDeg],
      scale: propGripDraft.scale,
    };
    let persisted = false;
    if (selectedInventoryItem) {
      store.updateInventoryItem({
        ...selectedInventoryItem,
        attachBodyPart: savedGrip.attachBodyPart,
        gripTransform: savedGrip,
      });
      persisted = true;
    }
    if (selectedCustomPropAsset) {
      await store.updateCustomAssetMeta({
        ...selectedCustomPropAsset,
        attachBodyPart: savedGrip.attachBodyPart,
        gripTransform: savedGrip,
      });
      persisted = true;
    }
    return persisted;
  };

  const handleSavePropGripOnly = async () => {
    const persisted = await persistPropGripToItemOrAsset();
    setDraft((prev) => ({
      ...prev,
      propPlacement: {
        heldObjectId: contextProps.heldObjectId,
        attachBodyPart: propGripDraft.attachBodyPart,
        position: [...propGripDraft.position],
        rotationDeg: [...propGripDraft.rotationDeg],
        scale: propGripDraft.scale,
      },
    }));
    setPropGripDirty(false);
    if (persisted) {
      flashToast('Saved prop grip to item & Play Mode');
    } else {
      flashToast('Applied prop placement to current motion draft');
    }
  };

  const handleSaveGripAndMotion = async (openAssignAfter = false) => {
    await persistPropGripToItemOrAsset();
    setPropGripDirty(false);
    if (!selectedActor) return;
    const targetId = savedPresetId ?? uid();
    const baseName = draft.name.trim() || `Custom ${draft.slot}`;
    const finalized = buildFinalizedDraft(targetId, baseName);
    setDraft(finalized);
    setSavedPresetId(targetId);
    setIsDirtyPose(false);
    await store.saveUniversalMotionPreset(finalized, selectedActor.target, selectedAsset ?? undefined);
    flashToast(`Saved prop grip & "${finalized.name}"`);
    if (openAssignAfter) {
      setPropEditMode(false);
      setAssignModalOpen(true);
    }
  };

  const handleSaveOverwrite = () => {
    if (!selectedActor || !savedPresetId) return;
    const finalized = buildFinalizedDraft(savedPresetId, draft.name);
    setDraft(finalized);
    setIsDirtyPose(false);
    void store.saveUniversalMotionPreset(finalized, selectedActor.target, selectedAsset ?? undefined);
    flashToast(`Saved "${finalized.name}"`);
  };

  const handleSaveAsNew = () => {
    if (!selectedActor) return;
    const newId = uid();
    const baseName = draft.name.trim() || `Custom ${draft.slot}`;
    const existingNames = new Set(resolvedActorLibrary.customAnimations.map((p) => p.name));
    const uniqueName =
      savedPresetId && existingNames.has(baseName) ? `${baseName} Copy` : baseName;
    const finalized = buildFinalizedDraft(newId, uniqueName);
    setDraft(finalized);
    setSavedPresetId(newId);
    setIsDirtyPose(false);
    void store.saveUniversalMotionPreset(finalized, selectedActor.target, selectedAsset ?? undefined);
    flashToast(`Saved variation "${finalized.name}"`);
  };

  const getInitialPropsForPreset = (preset: CustomMotionPreset) => {
    if (preset.propPlacement?.heldObjectId) {
      return getRecommendedPropsForSlot(preset.slot);
    }
    if (
      preset.category === 'custom' ||
      (preset.sourceType === 'mixamo' && preset.slot === 'interact')
    ) {
      return { heldObjectId: 'none' as const, interactedObjectId: 'none' as const };
    }
    return getRecommendedPropsForSlot(preset.slot);
  };

  const handleLoadPreset = (preset: CustomMotionPreset) => {
    const cloned: CustomMotionPreset = JSON.parse(JSON.stringify(preset));
    playStartNormRef.current = 0;
    setStudioMode('pose');
    setIsPlaying(false);
    setCompareOriginal(false);
    setDraft(cloned);
    setSavedPresetId(cloned.id);
    setPlayhead(0);
    const startSample = sampleMotionPresetToPose(cloned, 0);
    setWorkingBones(startSample.bones);
    setWorkingHipsY(startSample.hipsOffsetY);
    setWorkingHandPoses(startSample.handPoses ? { ...startSample.handPoses } : {});
    setIsDirtyPose(false);
    const rec = getInitialPropsForPreset(cloned);
    if (cloned.propPlacement?.heldObjectId) {
      setContextProps((p) => ({
        ...p,
        ...rec,
        heldObjectId: cloned.propPlacement!.heldObjectId,
        inventoryItemId: null,
      }));
      setPropGripDraft({
        attachBodyPart: cloned.propPlacement.attachBodyPart ?? 'rightHand',
        position: [...cloned.propPlacement.position],
        rotationDeg: [...cloned.propPlacement.rotationDeg],
        scale: cloned.propPlacement.scale ?? 1,
      });
      setPropGripDirty(false);
    } else {
      setContextProps((p) => ({ ...p, ...rec, inventoryItemId: null }));
    }
  };

  const handleLoadMixamoPreset = (preset: CustomMotionPreset, summary: string) => {
    playStartNormRef.current = 0;
    setStudioMode('pose');
    setCompareOriginal(false);
    setDraft(preset);
    setSavedPresetId(null);
    setPlayhead(0);
    const startSample = sampleMotionPresetToPose(preset, 0);
    setWorkingBones(startSample.bones);
    setWorkingHipsY(startSample.hipsOffsetY);
    setWorkingHandPoses(startSample.handPoses ? { ...startSample.handPoses } : {});
    setIsDirtyPose(true);
    setIsPlaying(preset.keyframes.length >= 2);
    const rec = getInitialPropsForPreset(preset);
    setContextProps((p) => ({ ...p, ...rec, inventoryItemId: null }));
    flashToast(summary);
  };

  useRegisterStudioAiBridge({
    id: 'stage-motion',
    context: 'motion',
    title: `Motion Studio · ${selectedActor?.label || 'Hero'}`,
    subtitle: 'AI animation pushed directly onto timeline',
    saveLabel: 'Save to Motion Library',
    getSnapshot: () => ({
      actorLabel: selectedActor?.label ?? 'Hero',
      archetype: selectedActor?.archetype ?? 'humanoid',
      slot: draft.slot,
      name: draft.name,
      duration: draft.duration,
      easing: draft.easing,
      keyframeCount: draft.keyframes.length,
      boneNames: runtimeInfo?.boneNames ?? cachedInfo?.skeletonInfo.boneNames ?? [],
      autoBoneMap: cachedInfo?.skeletonInfo.autoBoneMap ?? {},
    }),
    applyResult: (raw, options) => {
      const bones = runtimeInfo?.boneNames ?? cachedInfo?.skeletonInfo.boneNames ?? [];
      const autoMap = cachedInfo?.skeletonInfo.autoBoneMap ?? {};
      const { preset, summary } = sanitizeMotionResult(
        raw,
        bones,
        autoMap,
        options?.modifyExisting ? draft : undefined
      );
      playStartNormRef.current = 0;
      setStudioMode('pose');
      setCompareOriginal(false);
      setDraft(preset);
      setSavedPresetId(options?.modifyExisting ? savedPresetId : null);
      setPlayhead(0);
      const startSample = sampleMotionPresetToPose(preset, 0);
      setWorkingBones(startSample.bones);
      setWorkingHipsY(startSample.hipsOffsetY);
      setWorkingHandPoses(startSample.handPoses ? { ...startSample.handPoses } : {});
      setIsDirtyPose(true);
      setIsPlaying(true);
      const rec = getRecommendedPropsForSlot(preset.slot);
      setContextProps((p) => ({ ...p, ...rec, inventoryItemId: null }));
      flashToast(summary);
      return `${summary} · playing on timeline`;
    },
    saveAsset: async (suggestedName) => {
      if (!selectedActor) return;
      const finalized = buildFinalizedDraft(
        savedPresetId ?? uid(),
        suggestedName || draft.name
      );
      setDraft(finalized);
      setSavedPresetId(finalized.id);
      setIsDirtyPose(false);
      await store.saveUniversalMotionPreset(
        finalized,
        selectedActor.target,
        selectedAsset ?? undefined
      );
      flashToast(`Saved "${finalized.name}" to Motion Library`);
      return `Saved "${finalized.name}" to Motion Library`;
    },
  });

  const handleRevealPremadeSlot = (slot: CustomClipSlot, autoPlay = false) => {
    const boneMap = stageRig?.boneMap ?? effectiveRig?.boneMap ?? {};
    const template = buildStandardMotionPresetTemplate(slot, boneMap, {
      rigArchetype: activeArchetype,
      actorCategory: selectedActor?.category,
      availableBoneNames: boneNames,
      hipsHeightRef: runtimeInfo?.hipsHeightRef,
    });
    playStartNormRef.current = 0;
    setStudioMode('pose');
    setCompareOriginal(false);
    setDraft(template);
    setSavedPresetId(null);
    setPlayhead(0);
    const startSample = sampleMotionPresetToPose(template, 0);
    setWorkingBones(startSample.bones);
    setWorkingHipsY(startSample.hipsOffsetY);
    setWorkingHandPoses(startSample.handPoses ? { ...startSample.handPoses } : {});
    setIsDirtyPose(false);
    setIsPlaying(autoPlay && template.keyframes.length >= 2);
    const rec = getRecommendedPropsForSlot(slot);
    setContextProps((p) => ({ ...p, ...rec, inventoryItemId: null }));
    const metaLabel = MOTION_SLOT_META_BY_SLOT[slot]?.label ?? slot;
    flashToast(`Loaded built-in "${metaLabel}" (${template.keyframes.length} keys)`);
  };

  const handleCreateNewDraft = (slot: CustomClipSlot) => {
    handleRevealPremadeSlot(slot, false);
  };

  const handleStartNewBlankAnimation = () => {
    const slotToUse = draft.slot;
    const blank: CustomMotionPreset = {
      id: uid(),
      name: 'New Animation',
      slot: slotToUse,
      duration: 3.0,
      loop: true,
      autoCloseLoop: true,
      easing: 'smooth',
      keyframes: [
        {
          id: uid(),
          time: 0,
          bones: {},
          hipsOffsetY: 0,
        },
      ],
      updatedAt: new Date().toISOString(),
    };
    playStartNormRef.current = 0;
    setStudioMode('pose');
    setIsPlaying(false);
    setCompareOriginal(false);
    setSavedPresetId(null);
    setDraft(blank);
    setPlayhead(0);
    setWorkingBones({});
    setWorkingHipsY(0);
    setIsDirtyPose(false);
    setActiveSavedPoseId(null);
    flashToast('Started new clear 3.0s animation');
  };

  const updateSlotTuning = useCallback(
    (patch: Partial<SlotMotionTuning>) => {
      if (!stageRig) return;
      const curSlot = resolveSlotMotionTuning(stageRig, draft.slot);
      const nextSlot: SlotMotionTuning = { ...curSlot, ...patch };
      setGaitRigDraft({
        ...stageRig,
        boneMap: { ...stageRig.boneMap },
        slotTuning: {
          ...(stageRig.slotTuning ?? {}),
          [draft.slot]: nextSlot,
        },
      });
      setGaitDirty(true);
    },
    [stageRig, draft.slot]
  );

  const updateSharedRig = useCallback(
    (patch: Partial<CustomRigSettings>) => {
      if (!stageRig) return;
      setGaitRigDraft({
        ...stageRig,
        ...patch,
        boneMap: { ...stageRig.boneMap },
        invertedRoles: stageRig.invertedRoles ? { ...stageRig.invertedRoles } : undefined,
        slotTuning: stageRig.slotTuning ? { ...stageRig.slotTuning } : undefined,
      });
      setGaitDirty(true);
    },
    [stageRig]
  );

  const handleSaveGaitDefault = useCallback(() => {
    if (!selectedAsset || !stageRig) return;
    const slotLabel = SLOT_OPTIONS.find((s) => s.slot === draft.slot)?.short ?? draft.slot;
    const nextSlotTuning = {
      ...(stageRig.slotTuning ?? {}),
      [draft.slot]: { ...resolveSlotMotionTuning(stageRig, draft.slot) },
    };
    const nextRig: CustomRigSettings = {
      ...stageRig,
      mode: stageRig.mode === 'clips' ? 'procedural' : stageRig.mode,
      armRelaxAutoVersion: 2,
      boneMap: { ...stageRig.boneMap },
      invertedRoles: stageRig.invertedRoles ? { ...stageRig.invertedRoles } : undefined,
      slotTuning: nextSlotTuning,
    };
    const nextDefaults = { ...(selectedAsset.defaultSlotPresets ?? {}) };
    if (nextDefaults[draft.slot]) {
      delete nextDefaults[draft.slot];
    }
    setGaitRigDraft(nextRig);
    setGaitDirty(false);
    void store.updateCustomAssetMeta({
      ...selectedAsset,
      rigSettings: nextRig,
      defaultSlotPresets: nextDefaults,
    });
    flashToast(`Saved ${slotLabel} defaults for ${selectedAsset.name}`);
  }, [selectedAsset, stageRig, draft.slot, store, flashToast]);

  const handleResetSlotGait = useCallback(() => {
    if (!stageRig) return;
    const nextTuning = { ...(stageRig.slotTuning ?? {}) };
    nextTuning[draft.slot] = { ...DEFAULT_SLOT_MOTION_TUNING };
    setGaitRigDraft({
      ...stageRig,
      boneMap: { ...stageRig.boneMap },
      slotTuning: nextTuning,
    });
    setGaitDirty(true);
    const slotLabel = SLOT_OPTIONS.find((s) => s.slot === draft.slot)?.short ?? draft.slot;
    flashToast(`Reset ${slotLabel} gait sliders`);
  }, [stageRig, draft.slot, flashToast]);

  const handleDeletePreset = (presetId: string) => {
    if (!selectedActor) return;
    if (savedPresetId === presetId) {
      setSavedPresetId(null);
    }
    void store.deleteUniversalMotionPreset(presetId, selectedActor.target, selectedAsset ?? undefined);
    flashToast('Deleted saved variation');
  };

  const handleSetDefaultForSlot = (slot: CustomClipSlot, presetId: string | null) => {
    if (!selectedActor) return;
    if (presetId) {
      const targetPreset =
        resolvedActorLibrary.customAnimations.find((p) => p.id === presetId) ??
        buildFinalizedDraft(presetId, draft.name);
      const scope =
        selectedActor.target.kind === 'builtInHero' ||
        selectedActor.target.kind === 'standardHumanoid'
          ? 'heroDefault'
          : selectedActor.target.kind === 'proceduralNpc'
          ? selectedActor.entityId
            ? 'entityOverride'
            : 'npcDefault'
          : selectedActor.target.kind === 'buddyCritter'
          ? selectedActor.entityId
            ? 'entityOverride'
            : 'buddyDefault'
          : selectedActor.target.kind === 'monsterBlueprint'
          ? 'monsterBlueprint'
          : selectedActor.target.kind === 'proceduralBaddie'
          ? selectedActor.entityId
            ? 'entityOverride'
            : 'baddieDefault'
          : 'customAsset';
      void store.assignMotionPresetToScope({
        preset: targetPreset,
        slot,
        scope,
        target: selectedActor.target,
        entityId: selectedActor.entityId,
        blueprint: resolvedActorLibrary.monsterBlueprint,
        customAssetMeta: selectedAsset ?? undefined,
      });
    } else {
      const scope =
        selectedActor.target.kind === 'builtInHero' ||
        selectedActor.target.kind === 'standardHumanoid'
          ? 'heroDefault'
          : selectedActor.target.kind === 'proceduralNpc'
          ? selectedActor.entityId
            ? 'entityOverride'
            : 'npcDefault'
          : selectedActor.target.kind === 'buddyCritter'
          ? selectedActor.entityId
            ? 'entityOverride'
            : 'buddyDefault'
          : selectedActor.target.kind === 'monsterBlueprint'
          ? 'monsterBlueprint'
          : selectedActor.target.kind === 'proceduralBaddie'
          ? selectedActor.entityId
            ? 'entityOverride'
            : 'baddieDefault'
          : 'customAsset';
      void store.restoreDefaultMotionSlot({
        slot,
        scope,
        target: selectedActor.target,
        entityId: selectedActor.entityId,
        customAssetMeta: selectedAsset ?? undefined,
      });
    }
    const slotLabel = SLOT_OPTIONS.find((s) => s.slot === slot)?.short ?? slot;
    flashToast(presetId ? `Assigned default ${slotLabel}` : `Restored built-in ${slotLabel}`);
  };

  const handleUploadGlb = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadErr(null);
    setUploading(true);
    try {
      const file = files[0];
      if (!/\.(glb|gltf)$/i.test(file.name)) {
        throw new Error(`"${file.name}" is not a .glb or .gltf file.`);
      }
      const meta = await store.uploadCustomGlb(file, 'character');
      setSelectedActorId(`customAsset:${meta.id}`);
      store.setMotionAssetId(meta.id);
      flashToast(`Imported "${meta.name}"`);
    } catch (err) {
      setUploadErr(err instanceof Error ? err.message : 'Could not load 3D model.');
    } finally {
      setUploading(false);
    }
  };

  const triggerCamera = (preset: StageCameraPreset) => {
    setCameraPreset(preset);
    setCameraResetNonce((n) => n + 1);
  };

  const scrubFromClientX = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const norm = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    handleScrub(Math.round(norm * 100) / 100);
  };

  const selectedAngles: BonePoseAngles = selectedBone
    ? workingBones[selectedBone] ?? [0, 0, 0]
    : [0, 0, 0];
  const selectedLabel =
    selectedBone && effectiveRig
      ? getFriendlyBoneLabel(selectedBone, effectiveRig.boneMap)
      : 'None';
  const selectedJointColor = useMemo(
    () => (selectedBone ? getJointColorInfo(selectedBone, effectiveRig?.boneMap) : null),
    [selectedBone, effectiveRig?.boneMap]
  );
  const selectedJointBounds = useMemo(
    () =>
      selectedBone
        ? getJointBiomechanicalBounds(
            selectedBone,
            effectiveRig?.boneMap,
            activeArchetype,
            effectiveRig?.armRelaxAngle ?? 0
          )
        : null,
    [selectedBone, effectiveRig?.boneMap, activeArchetype, effectiveRig?.armRelaxAngle]
  );
  const isSelectedJointLocked = Boolean(selectedBone && !unlockedJoints[selectedBone]);

  const savedPresets = resolvedActorLibrary.customAnimations;
  const savedPoses = useMemo(
    () =>
      selectedAsset
        ? selectedAsset.savedPoses ?? []
        : store.currentProject?.customPoseLibrary ?? [],
    [selectedAsset, store.currentProject?.customPoseLibrary]
  );
  const revealedSlots = useMemo(() => {
    const base = getSlotsForActorCategory(selectedActor?.category ?? 'hero', activeArchetype);
    if (!isStorybookAnimalMeta(selectedAsset)) return base;
    const seen = new Set(base.map((s) => s.slot));
    const extra = MOTION_SLOT_METADATA.filter(
      (m) => STORYBOOK_ALL_SKILL_SLOTS.includes(m.slot) && !seen.has(m.slot)
    );
    return [...base, ...extra];
  }, [selectedActor?.category, activeArchetype, selectedAsset]);
  const isCurrentDefault = Boolean(
    savedPresetId && resolvedActorLibrary.defaultSlotPresets?.[draft.slot] === savedPresetId
  );
  const lastKeyTime =
    sortedKeyframes.length > 0 ? sortedKeyframes[sortedKeyframes.length - 1].time : 0;

  const clonePoseBones = useCallback((bones: Record<string, BonePoseAngles>) => {
    const out: Record<string, BonePoseAngles> = {};
    for (const [k, v] of Object.entries(bones)) {
      if (Math.abs(v[0]) > 0.05 || Math.abs(v[1]) > 0.05 || Math.abs(v[2]) > 0.05) {
        out[k] = [v[0], v[1], v[2]];
      }
    }
    return out;
  }, []);

  const handleCaptureSavedPose = useCallback(
    (rawName: string) => {
      if (!selectedActor) return;
      setIsPlaying(false);
      const slotLabel = SLOT_OPTIONS.find((s) => s.slot === draft.slot)?.short ?? 'Pose';
      const poseName = rawName.trim() || `${slotLabel} Pose ${savedPoses.length + 1}`;
      const thumbnailDataUrl = capturePoseThumbnailRef.current?.() ?? undefined;
      const savedHands = cloneHandPosesOpt(workingHandPoses);
      const newPose: SavedPosePreset = {
        id: uid(),
        name: poseName,
        bones: clonePoseBones(workingBones),
        hipsOffsetY: workingHipsY,
        ...(savedHands ? { handPoses: savedHands } : {}),
        thumbnailDataUrl,
        createdAt: new Date().toISOString(),
      };
      setActiveSavedPoseId(newPose.id);
      setLeftSidebarTab('poses');
      void store.saveUniversalPosePreset(newPose, selectedActor.target, selectedAsset ?? undefined);
      flashToast(`Captured pose "${poseName}"`);
    },
    [selectedActor, selectedAsset, draft.slot, savedPoses.length, workingBones, workingHipsY, workingHandPoses, cloneHandPosesOpt, clonePoseBones, store, flashToast]
  );

  const handleApplySavedPose = useCallback(
    (pose: SavedPosePreset, opts?: { mirror?: boolean; saveKeyframe?: boolean }) => {
      setStudioMode('pose');
      setIsPlaying(false);
      let nextBones = clonePoseBones(pose.bones);
      let nextHands = cloneHandPosesOpt(pose.handPoses);
      if (opts?.mirror) {
        nextBones = mirrorPoseBones(nextBones, boneNames, effectiveRig?.boneMap ?? {}, 'flip');
        if (nextHands) {
          nextHands = cloneHandPosesOpt({
            right: nextHands.left,
            left: nextHands.right,
          });
        }
      }
      const nextHipsY = pose.hipsOffsetY ?? 0;
      setWorkingBones(nextBones);
      setWorkingHipsY(nextHipsY);
      setWorkingHandPoses(nextHands ? { ...nextHands } : {});
      setActiveSavedPoseId(pose.id);

      if (opts?.saveKeyframe) {
        setDraft((prev) => {
          const existingIdx = prev.keyframes.findIndex((kf) => Math.abs(kf.time - playhead) < 0.018);
          let nextKeys: CustomPoseKeyframe[];
          if (existingIdx >= 0) {
            nextKeys = prev.keyframes.map((kf, i) =>
              i === existingIdx
                ? {
                    ...kf,
                    bones: nextBones,
                    hipsOffsetY: nextHipsY,
                    ...(nextHands ? { handPoses: nextHands } : {}),
                  }
                : kf
            );
          } else {
            nextKeys = [
              ...prev.keyframes,
              {
                id: uid(),
                time: Math.round(playhead * 100) / 100,
                bones: nextBones,
                hipsOffsetY: nextHipsY,
                ...(nextHands ? { handPoses: nextHands } : {}),
              },
            ].sort((a, b) => a.time - b.time);
          }
          return { ...prev, keyframes: nextKeys, updatedAt: new Date().toISOString() };
        });
        setIsDirtyPose(false);
        flashToast(`Applied & keyed "${pose.name}" at ${Math.round(playhead * 100)}%`);
      } else {
        setIsDirtyPose(true);
        flashToast(
          opts?.mirror
            ? `Applied mirrored "${pose.name}"`
            : `Applied pose "${pose.name}"`
        );
      }
    },
    [boneNames, effectiveRig?.boneMap, playhead, cloneHandPosesOpt, clonePoseBones, flashToast]
  );

  const handleOverwriteSavedPose = useCallback(
    (poseId: string) => {
      if (!selectedActor) return;
      const target = savedPoses.find((p) => p.id === poseId);
      if (!target) return;
      const thumbnailDataUrl = capturePoseThumbnailRef.current?.() ?? target.thumbnailDataUrl;
      const savedHands = cloneHandPosesOpt(workingHandPoses);
      const updated: SavedPosePreset = {
        ...target,
        bones: clonePoseBones(workingBones),
        hipsOffsetY: workingHipsY,
        handPoses: savedHands,
        thumbnailDataUrl,
      };
      setActiveSavedPoseId(poseId);
      void store.saveUniversalPosePreset(updated, selectedActor.target, selectedAsset ?? undefined);
      flashToast(`Updated pose "${target.name}"`);
    },
    [selectedActor, selectedAsset, savedPoses, workingBones, workingHipsY, workingHandPoses, cloneHandPosesOpt, clonePoseBones, store, flashToast]
  );

  const handleRenameSavedPose = useCallback(
    (poseId: string, nextName: string) => {
      if (!selectedActor) return;
      const trimmed = nextName.trim();
      if (!trimmed) return;
      const target = savedPoses.find((p) => p.id === poseId);
      if (!target) return;
      void store.saveUniversalPosePreset(
        { ...target, name: trimmed },
        selectedActor.target,
        selectedAsset ?? undefined
      );
    },
    [selectedActor, selectedAsset, savedPoses, store]
  );

  const handleDeleteSavedPose = useCallback(
    (poseId: string) => {
      if (!selectedActor) return;
      if (activeSavedPoseId === poseId) setActiveSavedPoseId(null);
      void store.deleteUniversalPosePreset(poseId, selectedActor.target, selectedAsset ?? undefined);
      flashToast('Deleted saved pose');
    },
    [selectedActor, selectedAsset, activeSavedPoseId, store, flashToast]
  );

  const hasRig = Boolean(selectedActor && effectiveRig);

  return (
    <div className="h-full w-full flex flex-col overflow-hidden">
      {/* TOP MOTION STUDIO HEADER BAR */}
      <div
        className={`shrink-0 mx-2.5 mt-2.5 sm:mx-3 flex flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 rounded-2xl ${EMBOSSED_PANEL_CLASS}`}
      >
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <div className="flex items-center gap-2 pr-2.5 border-r border-[#365B43]/50">
            <DrawnMotionIcon size={18} className="shrink-0" />
            <span className="text-sm font-black tracking-tight whitespace-nowrap text-slate-900 dark:text-white">
              Motion Maker
            </span>
          </div>

          {/* Contextual Two-Footed vs Multi-Footed Creature Switcher */}
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43]">
            <button
              type="button"
              onClick={() => setRigFootedMode('twoFooted')}
              className={`px-2.5 py-1 rounded-lg text-xs font-extrabold inline-flex items-center gap-1 whitespace-nowrap shrink-0 normal-case ${EMBOSSED_TAB_BASE} ${
                rigFootedMode === 'twoFooted' ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARKER
              }`}
            >
              <span>🧍 Two-Footed</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setRigFootedMode('multiFooted');
              }}
              className={`px-2.5 py-1 rounded-lg text-xs font-extrabold inline-flex items-center gap-1 whitespace-nowrap shrink-0 normal-case ${EMBOSSED_TAB_BASE} ${
                rigFootedMode === 'multiFooted' ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARKER
              }`}
            >
              <span>🐾 Multi-Footed</span>
            </button>
          </div>

          {rigFootedMode === 'twoFooted' && (
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43]">
            {selectedAsset && (
              <button
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  setStudioMode('gait');
                }}
                className={`px-2.5 py-1 rounded-lg text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 normal-case ${EMBOSSED_TAB_BASE} ${
                  studioMode === 'gait' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
                }`}
              >
                <SlidersHorizontal size={12} />
                <span>Base Gait</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setStudioMode('pose')}
              className={`px-2.5 py-1 rounded-lg text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 normal-case ${EMBOSSED_TAB_BASE} ${
                studioMode === 'pose' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
              }`}
            >
              <KeyRound size={12} />
              <span>Keyframe Motion</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setCompareOriginal(false);
                setStudioMode('chain');
                setChainPlaying(false);
                if (chainSteps.some((s) => s.slot === 'drink')) {
                  setContextProps((p) => ({
                    ...p,
                    ...getRecommendedPropsForSlot('drink'),
                    inventoryItemId: null,
                  }));
                }
              }}
              className={`px-2.5 py-1 rounded-lg text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 normal-case ${EMBOSSED_TAB_BASE} ${
                studioMode === 'chain' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
              }`}
            >
              <Link2 size={12} />
              <span>Logic Chains</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setStudioMode('actions');
              }}
              className={`px-2.5 py-1 rounded-lg text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 normal-case ${EMBOSSED_TAB_BASE} ${
                studioMode === 'actions' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
              }`}
            >
              <Zap size={12} />
              <span>Hero Actions</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setStudioMode('contexts');
              }}
              className={`px-2.5 py-1 rounded-lg text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 normal-case ${EMBOSSED_TAB_BASE} ${
                studioMode === 'contexts' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
              }`}
            >
              <Boxes size={12} />
              <span>Object Contexts</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setStudioMode('voice');
              }}
              className={`px-2.5 py-1 rounded-lg text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 normal-case ${EMBOSSED_TAB_BASE} ${
                studioMode === 'voice' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
              }`}
            >
              <Mic size={12} />
              <span>Voice</span>
            </button>
          </div>
          )}

          {rigFootedMode === 'twoFooted' && hasRig && studioMode === 'pose' && (
            <button
              type="button"
              onClick={handleStartNewBlankAnimation}
              title="Start new clear animation (3.0s default, keeps current character)"
              aria-label="Start new clear animation"
              className={`p-1.5 rounded-lg inline-flex items-center justify-center shrink-0 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
            >
              <Plus size={15} />
            </button>
          )}

          {rigFootedMode === 'twoFooted' && hasRig && studioMode === 'pose' && (
            <input
              type="text"
              value={draft.name}
              onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
              aria-label="Custom move name"
              placeholder="Variation name"
              className="w-40 sm:w-48 px-2.5 py-1.5 rounded-lg bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-bold text-slate-900 dark:text-white"
            />
          )}

          {toast && studioMode !== 'actions' && (
            <span className="text-xs font-bold text-[#2BB673] inline-flex items-center gap-1 whitespace-nowrap">
              <Check size={13} />
              <span>{toast}</span>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {rigFootedMode === 'multiFooted' ? (
            <span className="text-xs font-bold text-[#41644D] dark:text-[#9CB8A5]">
              Multi-Footed Creature Motion &amp; Specials Studio
            </span>
          ) : studioMode === 'actions' ? (
            <span className="text-xs font-bold text-[#41644D] dark:text-[#9CB8A5] tabular-nums">
              {store.currentProject?.enabledActions.length ?? 0} hero moves enabled
            </span>
          ) : studioMode === 'voice' ? (
            <span className="text-xs font-bold text-[#41644D] dark:text-[#9CB8A5]">
              Lip-Sync &amp; Facial Voice Studio
            </span>
          ) : hasRig && studioMode === 'chain' ? (
            <>
              <button
                type="button"
                onClick={() => setMotionBrowserOpen(true)}
                className={`px-2.5 py-1.5 rounded-lg text-xs inline-flex items-center gap-1.5 whitespace-nowrap normal-case ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
              >
                <LayoutGrid size={12} />
                <span>Motion Browser</span>
              </button>
              <button
                type="button"
                onClick={handleSaveCurrentChainSequence}
                className={`px-3 py-1.5 rounded-lg text-xs inline-flex items-center gap-1.5 whitespace-nowrap normal-case ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
              >
                <Save size={12} />
                <span>Save Sequence</span>
              </button>
              <button
                type="button"
                onClick={handleAutoSmoothAllSeams}
                className={`px-3 py-1.5 rounded-lg text-xs inline-flex items-center gap-1.5 whitespace-nowrap normal-case ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
              >
                <Wand2 size={12} />
                <span>Auto-Smooth Seams</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const orig =
                    (store.currentProject?.motionSequences ?? []).find(
                      (c) => c.id === activeChainPresetId
                    ) ??
                    BUILT_IN_LOGIC_CHAINS.find((c) => c.id === activeChainPresetId) ??
                    BUILT_IN_LOGIC_CHAINS[0];
                  handleLoadChainPreset(orig);
                }}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARKER}`}
              >
                <RotateCcw size={12} />
                <span>Reset Chain</span>
              </button>
            </>
          ) : hasRig && studioMode === 'gait' ? (
            <>
              <button
                type="button"
                onClick={handleSaveGaitDefault}
                className={`px-3.5 py-1.5 rounded-lg text-xs inline-flex items-center gap-1.5 whitespace-nowrap normal-case ${EMBOSSED_TAB_BASE} ${
                  gaitDirty ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_YELLOW
                }`}
              >
                <Star size={12} className="fill-current" />
                <span>
                  Save Default {SLOT_OPTIONS.find((s) => s.slot === draft.slot)?.short}
                </span>
              </button>
              <button
                type="button"
                onClick={handleResetSlotGait}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARKER}`}
              >
                <RotateCcw size={12} />
                <span>Reset</span>
              </button>
            </>
          ) : hasRig && studioMode === 'pose' ? (
            <>
              <button
                type="button"
                onClick={() => setCompareOriginal((v) => !v)}
                title="Compare built-in original sequence side-by-side in preview against your variation"
                className={`px-2.5 py-1.5 rounded-lg text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 normal-case ${EMBOSSED_TAB_BASE} ${
                  compareOriginal ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                }`}
              >
                <GitCompare size={13} />
                <span>{compareOriginal ? 'Viewing Original' : 'Compare Original'}</span>
              </button>

              {savedPresetId && (
                <button
                  type="button"
                  onClick={handleSaveOverwrite}
                  className={`px-3 py-1.5 rounded-lg text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 normal-case ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
                >
                  <Save size={13} />
                  <span>Save</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleSaveAsNew}
                className={`px-3 py-1.5 rounded-lg text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 normal-case ${EMBOSSED_TAB_BASE} ${
                  savedPresetId ? EMBOSSED_TAB_DARK : EMBOSSED_TAB_YELLOW
                }`}
              >
                <Plus size={13} />
                <span>{savedPresetId ? 'Save Variation' : 'Save Preset'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const assignPreset = buildFinalizedDraft(
                    savedPresetId ?? uid(),
                    draft.name
                  );
                  if (!savedPresetId) {
                    setDraft(assignPreset);
                    setSavedPresetId(assignPreset.id);
                    setIsDirtyPose(false);
                  }
                  setAssignModalInitialSlot(draft.slot);
                  setAssignModalOpen(true);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 normal-case ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
              >
                <Star size={12} className={isCurrentDefault ? 'fill-current' : ''} />
                <span>Assign</span>
              </button>

              <button
                type="button"
                onClick={() => requestOpenContextualAiModal('motion')}
                title="AI Motion Generator"
                className={`px-2.5 py-1.5 rounded-lg text-xs inline-flex items-center gap-1 whitespace-nowrap shrink-0 normal-case ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
              >
                <Wand2 size={12} />
                <Sparkles size={10} />
                <span>AI</span>
              </button>

              <button
                type="button"
                disabled={boneNames.length === 0}
                onClick={() => handleCaptureSavedPose('')}
                title="Capture the current joint positions as a reusable thumbnail in Saved Poses"
                className={`px-2.5 py-1.5 rounded-lg text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-40 normal-case ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
              >
                <Camera size={12} />
                <span>Pose</span>
              </button>
            </>
          ) : null}

          {rigFootedMode === 'twoFooted' && studioMode !== 'actions' && studioMode !== 'chain' && studioMode !== 'voice' && (
            <>
              {hasRig && (
                <>
                  <button
                    type="button"
                    onClick={() => setMotionBrowserOpen(true)}
                    title="Browse categorized motions with animated thumbnails, bulk Mixamo import, and saved sequences"
                    className={`px-2.5 py-1.5 rounded-lg text-xs inline-flex items-center gap-1.5 whitespace-nowrap normal-case ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                  >
                    <LayoutGrid size={12} className="text-[#B87D14] dark:text-[#F3C454]" />
                    <span>Motion Browser</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMixamoInitialSlot(null);
                      setMixamoInitialMode('bulk');
                      setMixamoModalOpen(true);
                    }}
                    title="Import one or many Mixamo .fbx / .glb clips into your universal motion library"
                    className={`px-2.5 py-1.5 rounded-lg text-xs inline-flex items-center gap-1.5 whitespace-nowrap normal-case ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                  >
                    <Film size={12} className="text-[#B87D14] dark:text-[#F3C454]" />
                    <span>Mixamo Import</span>
                  </button>
                </>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept=".glb,.gltf"
                className="hidden"
                onChange={(e) => {
                  void handleUploadGlb(e.target.files);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARKER}`}
              >
                <Upload size={12} className="text-[#B87D14] dark:text-[#F3C454]" />
                <span>{uploading ? 'Loading…' : 'Import GLB'}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {rigFootedMode === 'multiFooted' ? (
        <MultiFootedMotionStudio store={store} />
      ) : studioMode === 'actions' ? (
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {aiPanelState.isOpen && (
            <aside
              className={`w-full lg:w-80 shrink-0 lg:my-3 lg:ml-3 lg:h-[calc(100%-1.5rem)] lg:min-h-0 rounded-2xl overflow-hidden flex flex-col ${EMBOSSED_PANEL_CLASS}`}
            >
              <ContextualAiPanel
                store={store}
                initialContext={aiPanelState.preferredContext}
                embedded
                onClose={() => setContextualAiPanelOpen(false)}
              />
            </aside>
          )}
          <div className="flex-1 min-h-0 overflow-hidden">
            <ActionsStage store={store} />
          </div>
        </div>
      ) : studioMode === 'contexts' ? (
        <ContextualObjectMotionsPanel
          store={store}
          actorTarget={selectedActor?.target}
          rigSettings={stageRig ?? effectiveRig ?? (DEFAULT_SLOT_MOTION_TUNING as any)}
          boneNames={boneNames}
          onOpenKeyframeEditor={(slot, presetId) => {
            if (presetId) {
              const p = (store.currentProject?.customMotionLibrary ?? []).find((x) => x.id === presetId);
              if (p) {
                handleLoadPreset(p);
                return;
              }
            }
            handleRevealPremadeSlot(slot, true);
          }}
          onOpenMixamoImport={(slot) => {
            setMixamoInitialSlot(slot);
            setMixamoInitialMode('single');
            setMixamoModalOpen(true);
          }}
          onOpenAssignModal={(slot) => {
            setAssignModalInitialSlot(slot);
            setAssignModalOpen(true);
          }}
        />
      ) : studioMode === 'voice' ? (
        <VoiceLipSyncStage store={store} initialActorId={selectedActor?.id} />
      ) : !selectedActor || !effectiveRig ? (
        <div className="flex-1 min-h-0 flex flex-col items-center justify-center p-6 text-center">
          <div className={`max-w-md space-y-4 p-6 rounded-2xl ${EMBOSSED_PANEL_CLASS}`}>
            <div className="mx-auto w-14 h-14 rounded-2xl bg-[#F3C454] border-2 border-[#2F503B] text-[#171C18] flex items-center justify-center">
              <DrawnMotionIcon size={26} />
            </div>
            <h2 className="text-xl font-black tracking-tight">Universal Motion Studio</h2>
            <p className="text-sm text-[#41644D] dark:text-[#9CB8A5]">
              Load premade animations for Heroes, NPCs, Buddy Partners, and Dragons/Bosses or import a .glb model.
            </p>
            {uploadErr && (
              <div className="px-3 py-2 rounded-xl bg-[#F2545B]/15 text-[#F2545B] text-xs font-semibold">
                {uploadErr}
              </div>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* MAIN 3-COLUMN WORKSPACE */}
          <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden maker-scroll">
        {/* LEFT SIDEBAR: AI CREATOR OR ACTOR PICKER + REVEALED MOVES + SAVED POSES */}
        {aiPanelState.isOpen ? (
          <aside
            className={`w-full lg:w-72 xl:w-80 shrink-0 lg:my-3 lg:ml-3 lg:h-[calc(100%-1.5rem)] lg:min-h-0 rounded-2xl overflow-hidden flex flex-col ${EMBOSSED_PANEL_CLASS}`}
          >
            <ContextualAiPanel
              store={store}
              initialContext={aiPanelState.preferredContext}
              embedded
              onClose={() => setContextualAiPanelOpen(false)}
            />
          </aside>
        ) : (
        <aside
          className={`w-full lg:w-72 xl:w-80 shrink-0 lg:my-3 lg:ml-3 lg:h-[calc(100%-1.5rem)] lg:overflow-y-auto maker-scroll rounded-2xl p-3.5 space-y-3.5 ${EMBOSSED_PANEL_CLASS}`}
        >
          {/* Category Filter Tabs + Character Picker */}
          <div className="space-y-2">
            <div className="flex flex-wrap gap-1 p-1 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43]">
              {CATEGORY_TABS.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setCategoryFilter(cat.id);
                    if (cat.id !== 'all' && selectedActor.category !== cat.id) {
                      const firstInCat = studioActors.find((a) => a.category === cat.id);
                      if (firstInCat) {
                        setSelectedActorId(firstInCat.id);
                        store.setMotionActorTarget(firstInCat.target);
                      }
                    }
                  }}
                  className={`px-2 py-1 rounded-lg text-[10px] font-extrabold transition-colors whitespace-nowrap shrink-0 ${
                    categoryFilter === cat.id
                      ? 'bg-[#F3C454] text-[#171C18] border border-[#2F503B]'
                      : 'text-[#41644D] dark:text-[#9CB8A5] hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div className="p-2.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-1">
              <select
                value={selectedActor.id}
                onChange={(e) => {
                  const found = studioActors.find((a) => a.id === e.target.value);
                  if (found) {
                    setSelectedActorId(found.id);
                    store.setMotionActorTarget(found.target);
                    if (found.target.kind === 'customAsset') {
                      store.setMotionAssetId(found.target.assetId);
                    }
                  }
                }}
                aria-label="Select character or creature"
                className="w-full bg-transparent text-xs font-extrabold focus:outline-none cursor-pointer text-slate-900 dark:text-white"
              >
                {filteredActors.map((act) => (
                  <option key={act.id} value={act.id} className="bg-white dark:bg-[#15251B]">
                    {act.label}
                  </option>
                ))}
              </select>
              <div className="flex items-center justify-between gap-2 text-[10px] text-[#41644D] dark:text-[#9CB8A5] tabular-nums">
                <span className="truncate">{selectedActor.subtitle || selectedActor.category}</span>
                {selectedAsset && (
                  <button
                    type="button"
                    onClick={() => store.setShowingAssetVault(true)}
                    className="text-[#B87D14] dark:text-[#F3C454] font-bold hover:underline shrink-0"
                  >
                    Rig
                  </button>
                )}
              </div>
            </div>
          </div>

          {studioMode === 'chain' ? (
            <div className="space-y-4">
              {/* Save Sequence Metadata */}
              <div className="p-2.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
                <div className="text-[11px] font-bold text-[#41644D] dark:text-[#9CB8A5]">
                  Sequence Name &amp; Category
                </div>
                <input
                  type="text"
                  value={chainSequenceName}
                  onChange={(e) => setChainSequenceName(e.target.value)}
                  placeholder="e.g. Tavern Drink & Wave"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] text-xs font-bold text-slate-900 dark:text-white"
                />
                <div className="flex items-center gap-1.5">
                  <select
                    value={chainSequenceCategory}
                    onChange={(e) => setChainSequenceCategory(e.target.value as MotionLibraryCategory)}
                    aria-label="Sequence category"
                    className="flex-1 px-2 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] text-xs font-semibold text-slate-900 dark:text-white"
                  >
                    {MOTION_LIBRARY_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id} className="bg-white dark:bg-[#15251B]">
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleSaveCurrentChainSequence}
                    className={`px-2.5 py-1.5 rounded-lg text-xs inline-flex items-center gap-1 shrink-0 normal-case ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
                  >
                    <Save size={11} />
                    <span>Save</span>
                  </button>
                </div>
              </div>

              {/* Saved Custom Motion Sequences */}
              {(store.currentProject?.motionSequences ?? []).length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-bold text-[#41644D] dark:text-[#9CB8A5]">
                    <span>Saved Sequences ({(store.currentProject?.motionSequences ?? []).length})</span>
                    <span className="text-[10px] text-[#2BB673]">Logic Ready</span>
                  </div>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto maker-scroll pr-0.5">
                    {(store.currentProject?.motionSequences ?? []).map((seq) => {
                      const active = activeChainPresetId === seq.id;
                      return (
                        <div
                          key={seq.id}
                          className={`p-2 rounded-xl border-2 transition-colors flex items-start justify-between gap-1.5 ${
                            active
                              ? 'border-[#F3C454] bg-[#F3C454]/15'
                              : 'border-[#365B43] bg-[#D1E2CE] dark:bg-[#0F1C14]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleLoadChainPreset(seq)}
                            className="min-w-0 flex-1 text-left"
                          >
                            <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                              {seq.name}
                            </div>
                            <div className="text-[10px] text-[#41644D] dark:text-[#9CB8A5] truncate">
                              {seq.steps.length} steps · {seq.category}
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              store.deleteMotionSequence(seq.id);
                              flashToast(`Deleted sequence "${seq.name}"`);
                            }}
                            title="Delete saved sequence"
                            className="p-1 rounded text-[#41644D] dark:text-[#9CB8A5] hover:text-[#F2545B]"
                          >
                            <Trash2 size={11} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Built-in Chained Logic Presets */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] font-bold text-[#41644D] dark:text-[#9CB8A5]">
                  <span>Chained Logic Presets ({BUILT_IN_LOGIC_CHAINS.length})</span>
                  <span className="text-[10px] text-[#B87D14] dark:text-[#F3C454]">Load Sequence</span>
                </div>
                <div className="space-y-1.5 max-h-44 overflow-y-auto maker-scroll pr-0.5">
                  {BUILT_IN_LOGIC_CHAINS.map((preset) => {
                    const active = activeChainPresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleLoadChainPreset(preset)}
                        className={`w-full text-left p-2.5 rounded-xl border-2 transition-colors ${
                          active
                            ? 'border-[#F3C454] bg-[#F3C454]/15'
                            : 'border-[#365B43] bg-[#D1E2CE] dark:bg-[#0F1C14] hover:border-[#F3C454]/60'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                            {preset.name}
                          </span>
                          <span className="text-[10px] font-bold text-[#B87D14] dark:text-[#F3C454] shrink-0">
                            {preset.steps.length} steps
                          </span>
                        </div>
                        <p className="mt-1 text-[10px] text-[#41644D] dark:text-[#9CB8A5] leading-snug line-clamp-2">
                          {preset.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Active Chain Step Builder */}
              <div className="space-y-2 pt-3 border-t border-[#365B43]/50">
                <div className="flex items-center justify-between text-[11px] font-bold text-[#41644D] dark:text-[#9CB8A5]">
                  <span>Active Chain Sequence ({chainSteps.length})</span>
                  <span className="text-[10px] tabular-nums">{chainTotalDuration.toFixed(1)}s loop</span>
                </div>
                <div className="space-y-1.5 max-h-64 overflow-y-auto maker-scroll pr-0.5">
                  {chainSteps.map((step, idx) => {
                    const isCur = idx === safeChainActiveIndex;
                    return (
                      <div
                        key={step.id}
                        className={`p-2 rounded-xl border-2 transition-colors ${
                          isCur
                            ? 'border-[#F3C454] bg-[#F3C454]/15'
                            : 'border-[#365B43] bg-[#D1E2CE] dark:bg-[#0F1C14]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <button
                            type="button"
                            onClick={() => setChainCursor({ activeIndex: idx, stepElapsed: 0 })}
                            className="min-w-0 flex-1 text-left"
                          >
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`w-4 h-4 rounded-md text-[10px] font-black inline-flex items-center justify-center shrink-0 ${
                                  isCur
                                    ? 'bg-[#F3C454] text-[#171C18]'
                                    : 'bg-[#E6F0E4] dark:bg-[#1B2F23] text-[#41644D] dark:text-[#9CB8A5]'
                                }`}
                              >
                                {idx + 1}
                              </span>
                              <span className="text-xs font-extrabold truncate text-slate-900 dark:text-white">
                                {step.label}
                              </span>
                            </div>
                            <div className="mt-0.5 pl-5 text-[10px] text-[#41644D] dark:text-[#9CB8A5] tabular-nums truncate">
                              {step.slot} · {step.durationSec.toFixed(1)}s · blend{' '}
                              {step.transitionBlendSec.toFixed(2)}s
                              {step.waveOverlay ? ' · free wave' : ''}
                            </div>
                          </button>
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => handleMoveChainStep(idx, -1)}
                              title="Move step earlier"
                              className="p-1 rounded text-[#41644D] dark:text-[#9CB8A5] hover:text-slate-900 dark:hover:text-white disabled:opacity-30"
                            >
                              <ArrowUp size={11} />
                            </button>
                            <button
                              type="button"
                              disabled={idx === chainSteps.length - 1}
                              onClick={() => handleMoveChainStep(idx, 1)}
                              title="Move step later"
                              className="p-1 rounded text-[#41644D] dark:text-[#9CB8A5] hover:text-slate-900 dark:hover:text-white disabled:opacity-30"
                            >
                              <ArrowDown size={11} />
                            </button>
                            <button
                              type="button"
                              disabled={chainSteps.length <= 1}
                              onClick={() => handleDeleteChainStep(idx)}
                              title="Remove step"
                              className="p-1 rounded text-[#41644D] dark:text-[#9CB8A5] hover:text-[#F2545B] disabled:opacity-30"
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-center gap-1.5 pt-1">
                  <select
                    value={addChainSlot}
                    onChange={(e) => setAddChainSlot(e.target.value as CustomClipSlot)}
                    aria-label="Choose motion slot to append to chain"
                    className="flex-1 min-w-0 px-2 py-1.5 rounded-lg bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-semibold text-slate-900 dark:text-white"
                  >
                    {SLOT_OPTIONS.map((opt) => (
                      <option key={opt.slot} value={opt.slot} className="bg-white dark:bg-[#15251B]">
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => handleAddChainStep(addChainSlot)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs inline-flex items-center gap-1 whitespace-nowrap shrink-0 normal-case ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
                  >
                    <Plus size={12} />
                    <span>Add</span>
                  </button>
                </div>

                {(store.currentProject?.customMotionLibrary ?? []).length > 0 && (
                  <div className="flex items-center gap-1.5 pt-1">
                    <select
                      value={addChainPresetId}
                      onChange={(e) => setAddChainPresetId(e.target.value)}
                      aria-label="Choose Mixamo or custom library motion to append to chain"
                      className="flex-1 min-w-0 px-2 py-1.5 rounded-lg bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-semibold text-slate-900 dark:text-white"
                    >
                      <option value="" className="bg-white dark:bg-[#15251B]">Pick Library / Mixamo motion…</option>
                      {(store.currentProject?.customMotionLibrary ?? []).map((p) => (
                        <option key={p.id} value={p.id} className="bg-white dark:bg-[#15251B]">
                          {p.name} ({p.duration.toFixed(1)}s)
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!addChainPresetId}
                      onClick={() => {
                        const found = (store.currentProject?.customMotionLibrary ?? []).find(
                          (p) => p.id === addChainPresetId
                        );
                        if (found) handleAddPresetToChain(found);
                      }}
                      className={`px-2.5 py-1.5 rounded-lg disabled:opacity-40 text-xs inline-flex items-center gap-1 whitespace-nowrap shrink-0 normal-case ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
                    >
                      <Plus size={12} />
                      <span>Clip</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          ) : (
          <>
          {/* Sidebar Mode Tabs: Moves & Presets | Saved Poses */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43]">
            <button
              type="button"
              onClick={() => setLeftSidebarTab('library')}
              className={`py-1.5 px-2 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                leftSidebarTab === 'library'
                  ? 'bg-[#F3C454] text-[#171C18] border border-[#2F503B] shadow-sm'
                  : 'text-[#41644D] dark:text-[#9CB8A5] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Film size={12} />
              <span>Moves ({revealedSlots.length + savedPresets.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setLeftSidebarTab('poses')}
              className={`py-1.5 px-2 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                leftSidebarTab === 'poses'
                  ? 'bg-[#F3C454] text-[#171C18] border border-[#2F503B] shadow-sm'
                  : 'text-[#41644D] dark:text-[#9CB8A5] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Bookmark size={12} />
              <span>Poses ({savedPoses.length})</span>
            </button>
          </div>

          {leftSidebarTab === 'poses' ? (
            <SavedPosesSidebar
              poses={savedPoses}
              activePoseId={activeSavedPoseId}
              currentPosedJointCount={Object.keys(workingBones).length}
              currentPlayheadPercent={Math.round(playhead * 100)}
              disabled={boneNames.length === 0}
              onCapturePose={handleCaptureSavedPose}
              onApplyPose={handleApplySavedPose}
              onOverwritePose={handleOverwriteSavedPose}
              onRenamePose={handleRenameSavedPose}
              onDeletePose={handleDeleteSavedPose}
            />
          ) : (
            <div className="space-y-4">
              {/* Built-In Procedural Templates */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] font-bold text-[#41644D] dark:text-[#9CB8A5]">
                  <span>Built-In Templates ({revealedSlots.length})</span>
                  <span className="text-[10px]">Base · Reset / Edit</span>
                </div>
                <div className="space-y-1.5 max-h-64 overflow-y-auto maker-scroll pr-0.5">
                  {revealedSlots.map((meta) => {
                    const active = draft.slot === meta.slot;
                    const assignedId = resolvedActorLibrary.defaultSlotPresets?.[meta.slot];
                    const assignedPreset = assignedId
                      ? savedPresets.find((p) => p.id === assignedId)
                      : undefined;
                    return (
                      <div
                        key={meta.slot}
                        className={`p-2 rounded-xl border-2 transition-colors ${
                          active
                            ? 'border-[#F3C454] bg-[#F3C454]/15'
                            : 'border-[#365B43] bg-[#D1E2CE] dark:bg-[#0F1C14]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-extrabold truncate text-slate-900 dark:text-white">
                              {meta.label}
                            </div>
                            <div className="text-[10px] text-[#41644D] dark:text-[#9CB8A5] tabular-nums truncate">
                              {assignedPreset ? `Assigned: ${assignedPreset.name}` : 'Built-in'} ·{' '}
                              {meta.defaultDuration}s · {meta.loop ? 'Loop' : 'Once'}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {assignedPreset && (
                              <button
                                type="button"
                                onClick={() => handleSetDefaultForSlot(meta.slot, null)}
                                title={`Restore built-in default for ${meta.label}`}
                                className="p-1 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] hover:bg-[#F59E0B]/20 text-[#41644D] dark:text-[#9CB8A5] hover:text-[#F59E0B]"
                              >
                                <RotateCcw size={11} />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleRevealPremadeSlot(meta.slot, false)}
                              className={`px-2 py-1 rounded-lg text-[10px] whitespace-nowrap normal-case ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
                            >
                              Load &amp; Edit
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Saved Custom Variations */}
              <div className="space-y-2 pt-3 border-t border-[#365B43]/50">
                <div className="flex items-center justify-between text-[11px] font-bold text-[#41644D] dark:text-[#9CB8A5]">
                  <span>Saved Variations ({savedPresets.length})</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleStartNewBlankAnimation}
                      title="Start new clear 3.0s animation"
                      className="text-[#B87D14] dark:text-[#F3C454] hover:underline inline-flex items-center gap-0.5"
                    >
                      <Plus size={12} />
                      <span>New</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCreateNewDraft(draft.slot)}
                      className="text-[#41644D] dark:text-[#9CB8A5] hover:underline inline-flex items-center gap-0.5"
                    >
                      <RotateCcw size={10} />
                      <span>Reset Slot</span>
                    </button>
                  </div>
                </div>

                {savedPresets.length === 0 ? (
                  <div className="rounded-xl border-2 border-dashed border-[#365B43] p-3 text-[11px] text-[#41644D] dark:text-[#9CB8A5] leading-relaxed">
                    Click <strong className="text-slate-800 dark:text-white">Load &amp; Edit</strong> on any
                    premade move above, tweak keyframes on the timeline, then click{' '}
                    <strong className="text-slate-800 dark:text-white">Save Preset</strong> or{' '}
                    <strong className="text-slate-800 dark:text-white">Assign</strong>.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {savedPresets.map((preset) => {
                      const isEditing = savedPresetId === preset.id;
                      const isDefault = resolvedActorLibrary.defaultSlotPresets?.[preset.slot] === preset.id;
                      const slotShort =
                        SLOT_OPTIONS.find((s) => s.slot === preset.slot)?.short ?? preset.slot;
                      const badgeLabel = getPresetBadgeLabel(preset);
                      return (
                        <div
                          key={preset.id}
                          className={`p-2 rounded-xl border-2 transition-colors ${
                            isEditing
                              ? 'border-[#F3C454] bg-[#F3C454]/15'
                              : 'border-[#365B43] bg-[#D1E2CE] dark:bg-[#0F1C14]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleLoadPreset(preset)}
                              className="min-w-0 flex-1 text-left"
                            >
                              <div className="text-xs font-extrabold truncate">{preset.name}</div>
                              <div className="text-[10px] text-[#41644D] dark:text-[#9CB8A5] tabular-nums">
                                {badgeLabel} · {preset.duration.toFixed(1)}s · {preset.keyframes.length} keys
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleSetDefaultForSlot(preset.slot, isDefault ? null : preset.id)
                              }
                              title={isDefault ? 'Restore built-in default' : `Assign as default ${slotShort}`}
                              className={`px-2 py-1 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 shrink-0 border ${
                                isDefault
                                  ? 'bg-[#2BB673] border-[#264733] text-white'
                                  : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-800 dark:text-[#DCE8DC] hover:bg-[#F3C454] hover:text-[#171C18]'
                              }`}
                            >
                              <Star size={10} className={isDefault ? 'fill-current' : ''} />
                              <span>{isDefault ? 'Assigned' : 'Use'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeletePreset(preset.id)}
                              title="Delete variation"
                              className="p-1 rounded-md text-[#41644D] dark:text-[#9CB8A5] hover:text-[#F2545B] hover:bg-[#F2545B]/10 shrink-0"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
          </>
          )}
        </aside>
        )}

        {/* CENTER HUGE 3D STAGE */}
        <main className="flex-1 min-w-0 h-[400px] sm:h-[460px] lg:h-auto lg:min-h-0 lg:my-3 lg:mx-3 rounded-2xl overflow-hidden border-[3px] border-[#E0A82C] dark:border-[#F3C454] shadow-[0_5px_0_rgba(10,20,14,0.45)] flex flex-col bg-[#0B1710]">
          {/* BOLD SIDE-BY-SIDE STAGING BAR: ANIMATION | HELD OBJECT | INTERACTED OBJECT */}
          <div className="shrink-0 px-3 py-2 bg-[#15251B] border-b-2 border-[#365B43] flex flex-wrap items-end gap-2.5 z-10">
            <label className="flex flex-col gap-0.5 min-w-[175px] flex-1 max-w-[260px]">
              <span className="text-[10px] font-black tracking-[0.12em] uppercase text-[#F3C454]">
                ANIMATION
              </span>
              <select
                value={(() => {
                  if (studioMode === 'chain' && activeChainStep) {
                    if (
                      activeChainStep.presetId &&
                      savedPresets.some((p) => p.id === activeChainStep.presetId)
                    ) {
                      return `preset:${activeChainStep.presetId}`;
                    }
                    return `slot:${activeChainStep.slot}`;
                  }
                  if (savedPresetId && savedPresets.some((p) => p.id === savedPresetId)) {
                    return `preset:${savedPresetId}`;
                  }
                  return `slot:${draft.slot}`;
                })()}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val.startsWith('preset:')) {
                    const targetId = val.slice(7);
                    const found =
                      savedPresets.find((p) => p.id === targetId) ??
                      (store.currentProject?.customMotionLibrary ?? []).find(
                        (p) => p.id === targetId
                      );
                    if (found) {
                      handleLoadPreset(found);
                      setIsPlaying(found.keyframes.length >= 2);
                      flashToast(`Loaded "${found.name}"`);
                    }
                    return;
                  }
                  const nextSlot = (val.startsWith('slot:') ? val.slice(5) : val) as CustomClipSlot;
                  if (studioMode === 'gait') {
                    setDraft((prev) => ({ ...prev, slot: nextSlot }));
                    setContextProps((p) => ({
                      ...p,
                      ...getRecommendedPropsForSlot(nextSlot),
                      inventoryItemId: null,
                    }));
                  } else {
                    handleRevealPremadeSlot(nextSlot, false);
                  }
                }}
                aria-label="Animation"
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#0F1C14] hover:bg-[#1B2F23] text-white text-xs font-extrabold border-2 border-[#365B43] focus:outline-none focus:border-[#F3C454] cursor-pointer"
              >
                {savedPresets.length > 0 && (
                  <optgroup label={`Imported & Saved Motions (${savedPresets.length})`}>
                    {[...savedPresets]
                      .sort((a, b) => {
                        const rank = (p: CustomMotionPreset) =>
                          p.sourceType === 'mixamo' ? 0 : p.sourceType === 'custom' ? 1 : 2;
                        return rank(a) - rank(b);
                      })
                      .map((preset) => {
                        const badgeLabel = getPresetBadgeLabel(preset);
                        const isAssigned =
                          resolvedActorLibrary.defaultSlotPresets?.[preset.slot] === preset.id;
                        return (
                          <option key={preset.id} value={`preset:${preset.id}`} className="bg-white dark:bg-[#15251B]">
                            {isAssigned ? '★ ' : ''}
                            {preset.name} ({badgeLabel})
                          </option>
                        );
                      })}
                  </optgroup>
                )}
                <optgroup label={`${selectedActor?.category?.toUpperCase() ?? 'ACTOR'} Moves`}>
                  {revealedSlots.map((opt) => (
                    <option key={opt.slot} value={`slot:${opt.slot}`} className="bg-white dark:bg-[#15251B]">
                      {opt.label}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="All Motion Slots">
                  {SLOT_OPTIONS.filter((o) => !revealedSlots.some((r) => r.slot === o.slot)).map(
                    (opt) => (
                      <option key={opt.slot} value={`slot:${opt.slot}`} className="bg-white dark:bg-[#15251B]">
                        {opt.label}
                      </option>
                    )
                  )}
                </optgroup>
              </select>
            </label>

            <label className="flex flex-col gap-0.5 min-w-[175px] flex-1 max-w-[260px]">
              <span className="text-[10px] font-black tracking-[0.12em] uppercase text-[#2BB673]">
                HELD OBJECT
              </span>
              <select
                value={contextProps.heldObjectId ?? 'none'}
                onChange={(e) =>
                  setContextProps((p) => ({
                    ...p,
                    heldObjectId: e.target.value,
                    inventoryItemId: null,
                  }))
                }
                aria-label="Held Object"
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#0F1C14] hover:bg-[#1B2F23] text-white text-xs font-extrabold border-2 border-[#365B43] focus:outline-none focus:border-[#2BB673] cursor-pointer"
              >
                <optgroup label="Studio Props & Equipment">
                  {STUDIO_HELD_OBJECT_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id} className="bg-white dark:bg-[#15251B]">
                      {opt.label}
                    </option>
                  ))}
                </optgroup>
                {inventoryItems.length > 0 && (
                  <optgroup label="Project Inventory">
                    {inventoryItems.map((item) => {
                      const part = resolveItemAttachBodyPart(item, store.customAssets);
                      const partLabel = part ? OBJECT_BODY_PART_LABELS[part] : 'Right Hand';
                      return (
                        <option key={item.id} value={`inv:${item.id}`} className="bg-white dark:bg-[#15251B]">
                          {item.gripTransform ? '✓ ' : ''}
                          {item.name} ({partLabel})
                        </option>
                      );
                    })}
                  </optgroup>
                )}
                {customPropAssets.length > 0 && (
                  <optgroup label="Custom 3D Props">
                    {customPropAssets.map((asset) => (
                      <option key={asset.id} value={`asset:${asset.id}`} className="bg-white dark:bg-[#15251B]">
                        {asset.gripTransform ? '✓ ' : ''}
                        {asset.name}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </label>

            <input
              ref={propImportInputRef}
              type="file"
              accept=".glb,.gltf"
              className="hidden"
              onChange={(e) => void handleImportPropGlb(e)}
            />
            <button
              type="button"
              disabled={importingProp}
              onClick={() => propImportInputRef.current?.click()}
              title="Import any .GLB / .GLTF 3D prop directly into the character's hand"
              className="px-2.5 py-1.5 rounded-lg bg-[#0F1C14] hover:bg-[#1B2F23] border-2 border-[#2BB673]/60 text-[#4ADE80] hover:text-white text-[11px] font-extrabold inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-50"
            >
              <Upload size={11} />
              <span>{importingProp ? 'Importing…' : 'Import Prop'}</span>
            </button>

            <button
              type="button"
              disabled={!canPlaceActiveProp}
              onClick={() => {
                if (!canPlaceActiveProp) return;
                setIsPlaying(false);
                setStudioMode('pose');
                setPropEditMode((v) => !v);
              }}
              title={
                canPlaceActiveProp
                  ? 'Move, rotate & scale the held prop directly in the character hand and save its grip'
                  : 'Select or import a held object first to place it'
              }
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold inline-flex items-center gap-1 whitespace-nowrap transition-colors disabled:opacity-40 disabled:cursor-not-allowed border-2 ${
                propEditMode
                  ? 'bg-[#2BB673] border-[#264733] text-white shadow-sm'
                  : 'bg-[#0F1C14] hover:bg-[#1B2F23] text-white border-[#365B43]'
              }`}
            >
              <Box size={11} />
              <span>{propEditMode ? 'Placing Prop' : 'Place Prop'}</span>
            </button>

            <label className="flex flex-col gap-0.5 min-w-[175px] flex-1 max-w-[260px]">
              <span className="text-[10px] font-black tracking-[0.12em] uppercase text-[#F3C454]">
                INTERACTED OBJECT
              </span>
              <select
                value={contextProps.interactedObjectId ?? 'none'}
                onChange={(e) =>
                  setContextProps((p) => ({
                    ...p,
                    interactedObjectId: e.target.value,
                  }))
                }
                aria-label="Interacted Object"
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#0F1C14] hover:bg-[#1B2F23] text-white text-xs font-extrabold border-2 border-[#365B43] focus:outline-none focus:border-[#F3C454] cursor-pointer"
              >
                {STUDIO_INTERACTED_OBJECT_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id} className="bg-white dark:bg-[#15251B]">
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            {selectedInventoryItem && (
              <button
                type="button"
                onClick={() => store.openObjectMakerForInventoryItem(selectedInventoryItem.id)}
                title={
                  selectedItemBodyPart
                    ? `Edit "${selectedInventoryItem.name}" (${OBJECT_BODY_PART_LABELS[selectedItemBodyPart]}) in Object Editor`
                    : 'Assign body part in Object Editor'
                }
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold inline-flex items-center gap-1 whitespace-nowrap border-2 ${
                  selectedItemBodyPart
                    ? 'bg-[#2BB673]/25 border-[#2BB673]/60 text-[#4ADE80] hover:bg-[#2BB673]/35'
                    : 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                }`}
              >
                <Wrench size={11} />
                <span>
                  {selectedItemBodyPart ? OBJECT_BODY_PART_LABELS[selectedItemBodyPart] : 'Assign Part'}
                </span>
              </button>
            )}

            {runtimeInfo?.hasTelegraph && (
              <button
                type="button"
                onClick={() =>
                  setContextProps((p) => ({ ...p, showTelegraph: !p.showTelegraph }))
                }
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold inline-flex items-center gap-1 whitespace-nowrap border-2 ${
                  contextProps.showTelegraph
                    ? 'bg-[#FF5E3A] border-[#991B1B] text-white'
                    : 'bg-[#0F1C14] text-[#D7E6D8] hover:text-white border-[#365B43]'
                }`}
              >
                <Target size={11} />
                <span>Attack Zone</span>
              </button>
            )}
          </div>

          <div className="relative flex-1 min-h-0">
          {!store.isPlaying && (
          <RigPreviewStage
            asset={stageAsset ?? selectedAsset}
            actorTarget={selectedActor.target}
            project={store.currentProject}
            currentLevel={store.currentLevel}
            customAssets={store.customAssets}
            contextProps={contextProps}
            rigSettings={stageRig ?? effectiveRig}
            boneNames={boneNames}
            previewSlot={studioMode === 'chain' && activeChainStep ? activeChainStep.slot : draft.slot}
            paused={
              studioMode === 'gait'
                ? gaitPaused
                : studioMode === 'chain'
                ? !chainPlaying
                : false
            }
            showSkeleton={showSkeleton}
            cameraPreset={cameraPreset}
            cameraResetNonce={cameraResetNonce}
            testOverride={effectiveTestOverride}
            highlightBoneName={studioMode === 'pose' ? selectedBone : null}
            poseMode={studioMode === 'pose' && boneNames.length > 0 && !compareOriginal}
            motionPlaying={studioMode === 'pose' ? isPlaying : false}
            workingBones={workingBones}
            ghostStartPose={studioMode === 'pose' ? ghostStartPose : null}
            onionSkin={studioMode === 'pose' && selectedAsset ? onionSkinConfig : null}
            showGizmo={studioMode === 'pose' && showGizmo && !compareOriginal}
            showJointDots={studioMode === 'pose' && showJointDots && !compareOriginal}
            unlockedJoints={unlockedJoints}
            actorArchetype={activeArchetype}
            gizmoSize={GIZMO_SIZE_MAP[gizmoSizePreset]}
            gizmoAxisFilter={gizmoAxisFilter}
            lockCameraOrbit={lockCameraOrbit}
            propEditMode={propEditMode && canPlaceActiveProp && studioMode === 'pose' && !isPlaying}
            propGizmoMode={propGizmoMode}
            propGripOverride={canPlaceActiveProp ? propGripDraft : null}
            onPropGripChange={(next) => {
              setPropGripDraft(next);
              setPropGripDirty(true);
            }}
            containerClassName="w-full h-full"
            onSelectPoseBone={(bName) => {
              setPropEditMode(false);
              handleSelectBone(bName);
            }}
            onGizmoRotateBone={handleChangeBoneAngles}
            onPlayheadTick={setPlayhead}
            captureLivePoseRef={captureLivePoseRef}
            capturePoseThumbnailRef={capturePoseThumbnailRef}
            measureChainSeamRef={measureChainSeamRef}
            onRuntimeReady={(info) => {
              setRuntimeState({ actorId: activeActorKey, ...info });
            }}
          />
          )}

          {propEditMode && canPlaceActiveProp && studioMode === 'pose' && (
            <PropPlacementPanel
              propName={
                selectedInventoryItem?.name ??
                selectedCustomPropAsset?.name ??
                STUDIO_HELD_OBJECT_OPTIONS.find((o) => o.id === contextProps.heldObjectId)?.label ??
                'Held Prop'
              }
              propSourceLabel={
                selectedInventoryItem
                  ? selectedInventoryItem.customAssetId
                    ? 'Imported 3D Inventory Prop · Saved to Play Mode'
                    : 'Project Inventory Item · Saved to Play Mode'
                  : selectedCustomPropAsset
                  ? 'Custom 3D Asset · Saved to Asset Library'
                  : 'Studio Prop · Saved to Motion Preset'
              }
              canPersistToItemOrAsset={Boolean(selectedInventoryItem || selectedCustomPropAsset)}
              gizmoMode={propGizmoMode}
              grip={propGripDraft}
              dirty={propGripDirty}
              onChangeGizmoMode={setPropGizmoMode}
              onChangeGrip={(next) => {
                setPropGripDraft(next);
                setPropGripDirty(true);
              }}
              onResetGrip={() => {
                setPropGripDraft((prev) => ({
                  ...prev,
                  position: [0, 0, 0],
                  rotationDeg: [0, 0, 0],
                  scale: 1,
                }));
                setPropGripDirty(true);
              }}
              onSavePropGripOnly={() => void handleSavePropGripOnly()}
              onSaveGripAndMotion={() => void handleSaveGripAndMotion(false)}
              onSaveAndAssignMotion={() => void handleSaveGripAndMotion(true)}
              onImportPropClick={() => propImportInputRef.current?.click()}
              onDoneToPoseMode={() => setPropEditMode(false)}
            />
          )}

          {/* Compact Top-Left Camera Controls + Orbit Lock for Touch */}
          <div className="absolute top-3 left-3 flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#15251B]/95 border-2 border-[#365B43] z-10">
            {(
              [
                ['front', 'Front'],
                ['side', 'Side'],
                ['back', 'Back'],
                ['threeQuarter', 'Reset'],
              ] as const
            ).map(([preset, label]) => (
              <button
                key={preset}
                type="button"
                onClick={() => triggerCamera(preset)}
                className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-[#DCE8DC] hover:text-white hover:bg-[#243C2E] whitespace-nowrap"
              >
                {label}
              </button>
            ))}
            <div className="w-px h-4 bg-[#365B43] mx-0.5" />
            <button
              type="button"
              onClick={() => setLockCameraOrbit((v) => !v)}
              title="Lock camera orbit so touch drags only rotate the selected joint"
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap ${
                lockCameraOrbit
                  ? 'bg-[#F3C454] text-[#171C18]'
                  : 'text-[#DCE8DC] hover:text-white hover:bg-[#243C2E]'
              }`}
            >
              {lockCameraOrbit ? <Lock size={12} /> : <Unlock size={12} />}
              <span>{lockCameraOrbit ? 'Cam Locked' : 'Lock Cam'}</span>
            </button>
          </div>

          {/* Vertical Right-Side Viewport Display Toggles */}
          <div className="absolute top-3 right-3 flex flex-col items-stretch gap-1 p-1 rounded-xl bg-[#15251B]/95 border-2 border-[#365B43] z-10">
            {studioMode === 'gait' ? (
              <button
                type="button"
                onClick={() => setGaitPaused((p) => !p)}
                className={`w-full px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap ${
                  gaitPaused ? 'bg-[#F3C454] text-[#171C18]' : 'bg-[#2BB673] text-white'
                }`}
              >
                {gaitPaused ? <Play size={12} /> : <Pause size={12} />}
                <span>{gaitPaused ? 'Paused' : 'Live'}</span>
              </button>
            ) : studioMode === 'chain' ? (
              <button
                type="button"
                onClick={() => setChainPlaying((p) => !p)}
                className={`w-full px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap ${
                  chainPlaying ? 'bg-[#2BB673] text-white' : 'bg-[#F3C454] text-[#171C18]'
                }`}
              >
                {chainPlaying ? <Pause size={12} /> : <Play size={12} />}
                <span>{chainPlaying ? 'Playing Chain' : 'Paused'}</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setOnionEnabled((v) => !v)}
                  title="Toggle ghostly 3D silhouettes of previous (rose) and next (green) keyframes"
                  className={`w-full px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap ${
                    onionEnabled ? 'bg-[#FB7185] text-slate-950' : 'text-[#9CB8A5] hover:text-white hover:bg-[#243C2E]'
                  }`}
                >
                  <Layers size={12} />
                  <span>Onion Skin</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowGizmo((v) => !v)}
                  className={`w-full px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap ${
                    showGizmo ? 'bg-[#F3C454] text-[#171C18]' : 'text-[#9CB8A5] hover:text-white hover:bg-[#243C2E]'
                  }`}
                >
                  <Compass size={12} />
                  <span>3D Rings</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowJointDots((v) => !v)}
                  className={`w-full px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap ${
                    showJointDots ? 'bg-[#2BB673] text-white' : 'text-[#9CB8A5] hover:text-white hover:bg-[#243C2E]'
                  }`}
                >
                  <CircleDot size={12} />
                  <span>Joints</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setShowSkeleton((v) => !v)}
              className={`w-full px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap ${
                showSkeleton ? 'bg-[#38BDF8] text-slate-950' : 'text-[#9CB8A5] hover:text-white hover:bg-[#243C2E]'
              }`}
            >
              <Bone size={12} />
              <span>Bones</span>
            </button>

            {studioMode === 'pose' && draft.loop && (
              <button
                type="button"
                onClick={() => setShowLoopGhost((v) => !v)}
                className={`w-full px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap ${
                  showLoopGhost ? 'bg-[#2BB673] text-white' : 'text-[#9CB8A5] hover:text-white hover:bg-[#243C2E]'
                }`}
              >
                <Ghost size={12} />
                <span>Start Ghost</span>
              </button>
            )}
          </div>

          {/* Selected Part Panel + Biomechanical Lock Toggle + Touch Gizmo Axis/Ring Dock */}
          {studioMode === 'pose' && boneNames.length > 0 && !isPlaying && (
            <div className="absolute bottom-9 left-1/2 -translate-x-1/2 flex flex-wrap items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-2xl bg-[#15251B]/95 border-2 border-[#365B43] shadow-lg z-10 max-w-[95%]">
              <div className="inline-flex items-center gap-1.5 px-1.5">
                {selectedJointColor && (
                  <span
                    style={{ backgroundColor: selectedJointColor.color }}
                    title={`${selectedJointColor.tierLabel}: ${selectedJointColor.shortHint}`}
                    className="w-2.5 h-2.5 rounded-full shrink-0 ring-1 ring-white/50"
                  />
                )}
                <span className="text-[11px] font-extrabold text-white truncate max-w-[130px]">
                  {selectedLabel}
                </span>
                {selectedJointBounds?.shouldAvoidMoving && (
                  <span className="text-[9px] font-extrabold uppercase tracking-wide px-1.5 py-0.5 rounded bg-[#F3C454]/25 text-[#F3C454]">
                    Anchor
                  </span>
                )}
              </div>

              {selectedBone && (
                <button
                  type="button"
                  onClick={() => handleToggleJointLock(selectedBone)}
                  title={
                    isSelectedJointLocked
                      ? `Human ROM Safeguard Locked (${selectedJointBounds?.referenceNote ?? 'natural range'}). Click to unlock free rotation.`
                      : 'Joint ROM Safeguard Unlocked (free rotation). Click to re-enable natural human limits.'
                  }
                  className={`px-2 py-1 rounded-lg text-[11px] font-extrabold inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                    isSelectedJointLocked
                      ? 'bg-[#2BB673]/22 text-[#34D399] border border-[#2BB673]/45 hover:bg-[#2BB673]/35'
                      : 'bg-[#F3C454]/22 text-[#F3C454] border border-[#F3C454]/45 hover:bg-[#F3C454]/35'
                  }`}
                >
                  {isSelectedJointLocked ? <Lock size={11} /> : <Unlock size={11} />}
                  <span>{isSelectedJointLocked ? 'Locked' : 'Unlocked'}</span>
                </button>
              )}

              {showGizmo && (
                <>
                  <div className="w-px h-4 bg-[#365B43]" />

                  {/* Isolate Single Axis for Zero-Miss Touch Dragging */}
                  <div className="flex items-center gap-1">
                    {(
                      [
                        ['all', 'All', 'bg-[#F3C454] text-[#171C18]'],
                        ['X', 'X', 'bg-[#FF4D6D] text-white'],
                        ['Y', 'Y', 'bg-[#22C55E] text-slate-950'],
                        ['Z', 'Z', 'bg-[#38BDF8] text-slate-950'],
                      ] as const
                    ).map(([axis, label, activeCls]) => (
                      <button
                        key={axis}
                        type="button"
                        onClick={() => setGizmoAxisFilter(axis)}
                        title={
                          axis === 'all'
                            ? 'Show all rotation rings'
                            : `Isolate ${axis} rotation ring for touch`
                        }
                        className={`min-w-[30px] px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold transition-colors ${
                          gizmoAxisFilter === axis
                            ? activeCls
                            : 'text-[#DCE8DC] hover:text-white hover:bg-[#243C2E]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div className="w-px h-4 bg-[#365B43]" />

                  {/* Gizmo Ring Size */}
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] font-bold text-[#9CB8A5] px-0.5 hidden sm:inline">
                      Ring
                    </span>
                    {(['M', 'L', 'XL'] as const).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => setGizmoSizePreset(sz)}
                        title={`Set gizmo ring size to ${sz}`}
                        className={`min-w-[28px] px-2 py-1.5 rounded-lg text-[11px] font-extrabold transition-colors ${
                          gizmoSizePreset === sz
                            ? 'bg-[#F3C454] text-[#171C18]'
                            : 'text-[#DCE8DC] hover:text-white hover:bg-[#243C2E]'
                        }`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
          </div>
        </main>

        {/* RIGHT INSPECTOR: TWO-COLUMN (BODY PART | CHARACTER MOTION) IN POSE MODE, OR SINGLE COLUMN IN GAIT/CHAIN */}
        <aside
          className={`w-full shrink-0 rounded-2xl ${EMBOSSED_PANEL_CLASS} lg:my-3 lg:mr-3 ${
            boneNames.length > 0 && studioMode === 'pose'
              ? 'lg:w-[490px] xl:w-[540px] 2xl:w-[580px] lg:h-[calc(100%-1.5rem)] lg:overflow-hidden p-3 flex flex-col'
              : 'lg:w-80 xl:w-[340px] lg:h-[calc(100%-1.5rem)] lg:overflow-y-auto maker-scroll p-4 space-y-4'
          }`}
        >
          {boneNames.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#3C5C47] dark:text-[#A4BFA9]">
              No skeleton bones detected on this model. Import a rigged character to animate joints.
            </div>
          ) : studioMode === 'gait' && stageRig && selectedAsset ? (
            <div className="space-y-4">
              {/* Motion Type Picker */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-[#17281E] dark:text-[#F4F8F4]">
                    Motion Type ({selectedAsset.name})
                  </span>
                  <button
                    type="button"
                    onClick={() => setGaitPaused((p) => !p)}
                    className={`px-2 py-0.5 rounded-md border text-[10px] font-bold inline-flex items-center gap-1 ${
                      gaitPaused
                        ? 'bg-[#F3C454]/20 border-[#E0A82C]/50 text-[#8B5E00] dark:text-[#F3C454]'
                        : 'bg-[#2BB673]/20 border-[#2BB673]/45 text-[#14532D] dark:text-[#4ADE80]'
                    }`}
                  >
                    {gaitPaused ? <Play size={10} /> : <Pause size={10} />}
                    <span>{gaitPaused ? 'Paused' : 'Playing'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-4 gap-1 max-h-48 overflow-y-auto maker-scroll pr-0.5">
                  {SLOT_OPTIONS.map(({ slot, short }) => {
                    const active = draft.slot === slot;
                    const hasSavedGait = Boolean(selectedAsset.rigSettings?.slotTuning?.[slot]);
                    return (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => setDraft((prev) => ({ ...prev, slot }))}
                        className={`relative px-1.5 py-1.5 rounded-lg border-2 text-[10px] font-bold transition-colors truncate ${
                          active
                            ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                            : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43] text-[#2D4B38] dark:text-[#DCE8DC] hover:bg-[#C2D8BE] dark:hover:bg-[#1B2F23]'
                        }`}
                      >
                        {short}
                        {hasSavedGait && (
                          <span
                            className={`absolute top-1 right-1 w-1.5 h-1.5 rounded-full ${
                              active ? 'bg-[#171C18]' : 'bg-[#2BB673]'
                            }`}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>

                {selectedAsset.defaultSlotPresets?.[draft.slot] && (
                  <div className="p-2 rounded-xl bg-[#F3C454]/15 border-2 border-[#E0A82C]/50 text-[11px] text-[#7A5200] dark:text-[#FDE68A]">
                    A custom keyframe move is currently set as default for{' '}
                    <strong>{SLOT_OPTIONS.find((s) => s.slot === draft.slot)?.short}</strong>.
                    Click Save Default below to use this gait instead.
                  </div>
                )}
              </div>

              {/* Per-Motion Speed & Gait Controls */}
              <div className="space-y-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] p-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#2D4B38] dark:text-[#B9D0BD]">
                    {SLOT_OPTIONS.find((s) => s.slot === draft.slot)?.label} Gait & Speed
                  </span>
                  <button
                    type="button"
                    onClick={handleResetSlotGait}
                    className="text-[10px] font-bold text-[#D97706] dark:text-[#F3C454] hover:underline"
                  >
                    Reset {SLOT_OPTIONS.find((s) => s.slot === draft.slot)?.short}
                  </button>
                </div>

                {(
                  [
                    {
                      key: 'speedMultiplier',
                      label: 'Step / Motion Speed',
                      min: 0.3,
                      max: 2.2,
                      step: 0.05,
                      fmt: (v: number) => `${v.toFixed(2)}×`,
                    },
                    {
                      key: 'strideLength',
                      label: draft.slot === 'idle' ? 'Stance Width' : 'Stride / Leg Swing',
                      min: 0.3,
                      max: 1.8,
                      step: 0.05,
                      fmt: (v: number) => `${Math.round(v * 100)}%`,
                    },
                    {
                      key: 'kneeBend',
                      label: 'Knee Bend',
                      min: 0.15,
                      max: 1.8,
                      step: 0.05,
                      fmt: (v: number) => `${Math.round(v * 100)}%`,
                    },
                    {
                      key: 'armSwing',
                      label: draft.slot === 'idle' ? 'Idle Arm Sway' : 'Arm Swing',
                      min: 0,
                      max: 1.8,
                      step: 0.05,
                      fmt: (v: number) => `${Math.round(v * 100)}%`,
                    },
                    {
                      key: 'armSideOffsetDeg',
                      label: 'Arms Out / At Sides',
                      min: -20,
                      max: 45,
                      step: 1,
                      fmt: (v: number) => `${v > 0 ? '+' : ''}${Math.round(v)}°`,
                    },
                    {
                      key: 'bounce',
                      label: 'Hip Bounce (Down / Up)',
                      min: 0,
                      max: 1.8,
                      step: 0.05,
                      fmt: (v: number) => `${Math.round(v * 100)}%`,
                    },
                    {
                      key: 'torsoLean',
                      label: 'Torso Lean / Posture',
                      min: -15,
                      max: 25,
                      step: 1,
                      fmt: (v: number) => `${v > 0 ? '+' : ''}${Math.round(v)}°`,
                    },
                  ] as const
                ).map((cfg) => {
                  const val = activeSlotTuning[cfg.key];
                  return (
                    <div key={cfg.key} className="space-y-1">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span className="text-[#17281E] dark:text-[#E8F1E8]">{cfg.label}</span>
                        <span className="font-mono text-[11px] tabular-nums text-[#3C5C47] dark:text-[#A4BFA9]">
                          {cfg.fmt(val)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={cfg.min}
                        max={cfg.max}
                        step={cfg.step}
                        value={val}
                        onChange={(e) => updateSlotTuning({ [cfg.key]: Number(e.target.value) })}
                        className="w-full accent-[#F3C454]"
                      />
                    </div>
                  );
                })}
              </div>

              {/* Character Base Arm Hang & Rig Strength */}
              <div className="space-y-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] p-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#2D4B38] dark:text-[#B9D0BD]">
                    Character Base Rig
                  </span>
                  {cachedInfo && (
                    <button
                      type="button"
                      onClick={() =>
                        updateSharedRig({
                          armRelaxAngle: cachedInfo.skeletonInfo.suggestedArmRelaxAngle,
                          armRelaxAutoVersion: 2,
                        })
                      }
                      className="text-[10px] font-bold text-[#D97706] dark:text-[#F3C454] hover:underline"
                    >
                      Auto-Relax Arms ({cachedInfo.skeletonInfo.suggestedArmRelaxAngle}°)
                    </button>
                  )}
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="text-[#17281E] dark:text-[#E8F1E8]">Base Arm Hang (From A-Pose)</span>
                    <span className="font-mono text-[11px] tabular-nums text-[#3C5C47] dark:text-[#A4BFA9]">
                      {Math.round(stageRig.armRelaxAngle)}°
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={85}
                    step={1}
                    value={stageRig.armRelaxAngle}
                    onChange={(e) =>
                      updateSharedRig({
                        armRelaxAngle: Number(e.target.value),
                        armRelaxAutoVersion: 2,
                      })
                    }
                    className="w-full accent-[#F3C454]"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="text-[#17281E] dark:text-[#E8F1E8]">Overall Motion Strength</span>
                    <span className="font-mono text-[11px] tabular-nums text-[#3C5C47] dark:text-[#A4BFA9]">
                      {Math.round(stageRig.motionStrength * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.3}
                    max={2.0}
                    step={0.05}
                    value={stageRig.motionStrength}
                    onChange={(e) => updateSharedRig({ motionStrength: Number(e.target.value) })}
                    className="w-full accent-[#F3C454]"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="text-[#17281E] dark:text-[#E8F1E8]">Head Motion</span>
                    <span className="font-mono text-[11px] tabular-nums text-[#3C5C47] dark:text-[#A4BFA9]">
                      {Math.round(stageRig.headMotion * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={2.0}
                    step={0.05}
                    value={stageRig.headMotion}
                    onChange={(e) => updateSharedRig({ headMotion: Number(e.target.value) })}
                    className="w-full accent-[#F3C454]"
                  />
                </div>
              </div>

              {/* Save Default CTA + Sample to Keyframes */}
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={handleSaveGaitDefault}
                  className={`w-full py-2.5 px-3 rounded-xl text-xs inline-flex items-center justify-center gap-1.5 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
                >
                  <Star size={13} className="fill-current" />
                  <span className="truncate">
                    Save Default for {selectedAsset.name} (
                    {SLOT_OPTIONS.find((s) => s.slot === draft.slot)?.short})
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setStudioMode('pose');
                    handleGrabLivePose(draft.slot);
                  }}
                  className={`w-full py-2 px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                >
                  <Sparkles size={13} className="text-[#F3C454]" />
                  <span>Grab Current Pose to Keyframes</span>
                </button>
              </div>
            </div>
          ) : studioMode === 'chain' ? (
            <div className="space-y-4">
              {activeChainStep ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#0891B2] dark:text-[#38BDF8]">
                        Step {safeChainActiveIndex + 1} of {chainSteps.length}
                      </div>
                      <h3 className="text-sm font-black text-[#17281E] dark:text-[#F4F8F4] truncate">
                        {activeChainStep.label}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setChainPlaying(false);
                        const assignedId =
                          resolvedActorLibrary.defaultSlotPresets?.[activeChainStep.slot];
                        const assignedPreset = assignedId
                          ? savedPresets.find((p) => p.id === assignedId)
                          : undefined;
                        if (assignedPreset) {
                          setStudioMode('pose');
                          handleLoadPreset(assignedPreset);
                        } else {
                          handleRevealPremadeSlot(activeChainStep.slot, false);
                        }
                      }}
                      title="Edit this move's keyframes in Keyframe Motion"
                      className={`px-2.5 py-1 rounded-lg text-[11px] inline-flex items-center gap-1 shrink-0 normal-case ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
                    >
                      <KeyRound size={11} />
                      <span>Tweak Move</span>
                    </button>
                  </div>

                  <div className="space-y-2.5 p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43]">
                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold text-[#3C5C47] dark:text-[#A4BFA9]">
                        Motion Slot
                      </label>
                      <select
                        value={activeChainStep.slot}
                        onChange={(e) => {
                          const nextSlot = e.target.value as CustomClipSlot;
                          const nextMeta = MOTION_SLOT_META_BY_SLOT[nextSlot];
                          handleUpdateChainStep(safeChainActiveIndex, {
                            slot: nextSlot,
                            label: nextMeta?.label.replace(/ \(.*\)$/, '') ?? nextSlot,
                            heldHand:
                              nextSlot === 'drink' ||
                              nextSlot === 'chopWood' ||
                              nextSlot === 'eat'
                                ? 'right'
                                : activeChainStep.heldHand ?? 'none',
                          });
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] text-xs font-bold text-[#17281E] dark:text-[#F4F8F4]"
                      >
                        {SLOT_OPTIONS.map((opt) => (
                          <option key={opt.slot} value={opt.slot} className="bg-white dark:bg-[#15251B]">
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold text-[#3C5C47] dark:text-[#A4BFA9]">
                        Step Duration ({activeChainStep.durationSec.toFixed(1)}s)
                      </label>
                      <input
                        type="range"
                        min={activeChainStep.slot === 'drink' ? 6.0 : 1.0}
                        max={16.0}
                        step={0.1}
                        value={activeChainStep.durationSec}
                        onChange={(e) =>
                          handleUpdateChainStep(safeChainActiveIndex, {
                            durationSec: Number(e.target.value),
                          })
                        }
                        className="w-full accent-[#F3C454]"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold text-[#3C5C47] dark:text-[#A4BFA9]">
                        Crossfade Blend Into Next Step (
                        {activeChainStep.transitionBlendSec.toFixed(2)}s)
                      </label>
                      <input
                        type="range"
                        min={0}
                        max={1.4}
                        step={0.05}
                        value={activeChainStep.transitionBlendSec}
                        onChange={(e) =>
                          handleUpdateChainStep(safeChainActiveIndex, {
                            transitionBlendSec: Number(e.target.value),
                          })
                        }
                        className="w-full accent-[#2BB673]"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <div className="space-y-1">
                        <label className="block text-[10px] font-bold text-[#3C5C47] dark:text-[#A4BFA9]">
                          Held Hand
                        </label>
                        <select
                          value={activeChainStep.heldHand ?? 'none'}
                          onChange={(e) =>
                            handleUpdateChainStep(safeChainActiveIndex, {
                              heldHand: e.target.value as HeldHandKind,
                            })
                          }
                          className="w-full px-2 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] text-xs font-bold text-[#17281E] dark:text-[#F4F8F4]"
                        >
                          <option value="none" className="bg-white dark:bg-[#15251B]">Free / None</option>
                          <option value="right" className="bg-white dark:bg-[#15251B]">Right Hand</option>
                          <option value="left" className="bg-white dark:bg-[#15251B]">Left Hand</option>
                          <option value="both" className="bg-white dark:bg-[#15251B]">Both Hands</option>
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label className="block text-[10px] font-bold text-[#3C5C47] dark:text-[#A4BFA9]">
                          Nearby Wave Rule
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateChainStep(safeChainActiveIndex, {
                              waveOverlay: !activeChainStep.waveOverlay,
                            })
                          }
                          className={`w-full px-2 py-1.5 rounded-lg text-xs font-bold border-2 transition-colors ${
                            activeChainStep.waveOverlay
                              ? 'bg-[#2BB673] text-white border-[#264733]'
                              : 'bg-[#E6F0E4] dark:bg-[#1B2F23] text-[#2D4B38] dark:text-[#B9D0BD] border-[#365B43]'
                          }`}
                        >
                          {activeChainStep.waveOverlay
                            ? activeChainStep.heldHand === 'right'
                              ? 'Wave Left Hand'
                              : activeChainStep.heldHand === 'both'
                              ? 'Head Nod'
                              : 'Wave Free Hand'
                            : 'Wave Off'}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}

              {/* Transition Seam Analyzer */}
              <div className="space-y-2 pt-3 border-t-2 border-[#365B43]/70">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-[#17281E] dark:text-[#F4F8F4]">
                    Transition Seam Analyzer
                  </span>
                  <button
                    type="button"
                    onClick={handleAutoSmoothAllSeams}
                    className="px-2 py-0.5 rounded-md bg-[#38BDF8]/20 border border-[#38BDF8]/40 text-[#0284C7] dark:text-[#38BDF8] text-[10px] font-bold hover:bg-[#38BDF8]/30"
                  >
                    Auto-Smooth All
                  </button>
                </div>

                <div className="space-y-1.5">
                  {chainSeamMetrics.map((m) => (
                    <div
                      key={`${m.stepA.id}->${m.stepB.id}`}
                      className={`p-2 rounded-xl border-2 text-[11px] space-y-1.5 ${
                        m.isSmooth
                          ? 'border-[#365B43] bg-[#D1E2CE] dark:bg-[#0F1C14]'
                          : 'border-[#E0A82C] bg-[#F3C454]/15'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setChainCursor({
                              activeIndex: m.index,
                              stepElapsed: Math.max(0, m.stepA.durationSec - 0.35),
                            });
                            setChainPlaying(true);
                          }}
                          className="min-w-0 flex-1 text-left font-bold text-[#17281E] dark:text-[#F4F8F4] truncate hover:text-[#F3C454]"
                          title="Jump to 0.35s before this transition seam"
                        >
                          #{m.index + 1} {m.stepA.slot} → #{m.nextIndex + 1} {m.stepB.slot}
                        </button>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold tabular-nums shrink-0 ${
                            m.isSmooth
                              ? 'bg-[#2BB673]/20 text-[#16A34A] dark:text-[#4ADE80]'
                              : 'bg-[#F3C454]/25 text-[#8B5E00] dark:text-[#F3C454]'
                          }`}
                        >
                          {m.deltaDeg}° · {m.stepA.transitionBlendSec.toFixed(2)}s
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[10px] text-[#3C5C47] dark:text-[#A4BFA9]">
                        <span>
                          {m.isSmooth
                            ? 'Seamless SLERP blend'
                            : `Wide jump — try ≥${m.recommendedBlend.toFixed(2)}s blend`}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setChainCursor({
                                activeIndex: m.index,
                                stepElapsed: Math.max(0, m.stepA.durationSec - 0.35),
                              })
                            }
                            className="px-1.5 py-0.5 rounded bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-[#17281E] dark:text-[#DCE8DC] font-bold"
                          >
                            Preview
                          </button>
                          {!m.isSmooth && (
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateChainStep(m.index, {
                                  transitionBlendSec: m.recommendedBlend,
                                })
                              }
                              className="px-1.5 py-0.5 rounded bg-[#38BDF8] text-[#171C18] font-extrabold"
                            >
                              Smooth ({m.recommendedBlend.toFixed(2)}s)
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.95fr)] gap-3 flex-1 min-h-0">
              {/* COLUMN 1: BODY PART & JOINT CONTROLS */}
              <div className="flex flex-col min-h-0 lg:h-full lg:pr-2 lg:border-r-2 border-[#365B43]/70">
                <div className="shrink-0 pb-2 mb-2.5 border-b-2 border-[#365B43]/70 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-black tracking-[0.12em] uppercase text-[#B45309] dark:text-[#F3C454]">
                    <Bone size={12} />
                    <span>BODY PART</span>
                  </span>
                  <span className="text-[10px] font-bold text-[#3C5C47] dark:text-[#A4BFA9] truncate">
                    {Object.keys(workingBones).length} posed
                  </span>
                </div>
                <div className="flex-1 min-h-0 lg:overflow-y-auto maker-scroll pr-0.5 space-y-4">
              {/* Active Joint Rotation Controller */}
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#3C5C47] dark:text-[#A4BFA9]">
                      <span>Selected Joint</span>
                      {selectedJointColor && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#D1E2CE] dark:bg-[#0F1C14] border border-[#365B43] text-[10px] font-extrabold text-[#17281E] dark:text-[#DCE8DC]">
                          <span
                            style={{ backgroundColor: selectedJointColor.color }}
                            className="w-2 h-2 rounded-full inline-block shrink-0"
                          />
                          {selectedJointColor.tierLabel}
                        </span>
                      )}
                    </div>
                    <div className="text-base font-black truncate text-[#17281E] dark:text-[#F4F8F4]">
                      {selectedLabel}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {selectedBone && (
                      <button
                        type="button"
                        onClick={() => handleResetJoint(selectedBone)}
                        className={`px-2 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARKER}`}
                      >
                        Zero Joint
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleResetPose}
                      title="Reset all joints in this frame to standing rest pose"
                      className={`px-2 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARKER}`}
                    >
                      <RotateCcw size={11} />
                      <span>Reset Pose</span>
                    </button>
                  </div>
                </div>

                {/* X / Y / Z Precision Rotation Sliders with -5° / +5° nudges + Biomechanical ROM Lock */}
                <div className="space-y-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] p-3">
                  {selectedBone && selectedJointBounds && (() => {
                    const b = selectedJointBounds;
                    const outsideRom =
                      selectedAngles[0] < b.x[0] - 0.5 ||
                      selectedAngles[0] > b.x[1] + 0.5 ||
                      selectedAngles[1] < b.y[0] - 0.5 ||
                      selectedAngles[1] > b.y[1] + 0.5 ||
                      selectedAngles[2] < b.z[0] - 0.5 ||
                      selectedAngles[2] > b.z[1] + 0.5;
                    return (
                      <div className="space-y-1.5 pb-2 border-b-2 border-[#365B43]/60">
                        <div className="flex items-center justify-between gap-2 text-[10px] font-bold">
                          <button
                            type="button"
                            onClick={() => handleToggleJointLock(selectedBone)}
                            title={
                              isSelectedJointLocked
                                ? 'Click to unlock free rotation for this joint'
                                : 'Click to re-enable natural human biomechanical ROM limits'
                            }
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-extrabold transition-colors ${
                              isSelectedJointLocked
                                ? 'bg-[#2BB673]/20 border-[#2BB673]/45 text-[#14532D] dark:text-[#4ADE80] hover:bg-[#2BB673]/30'
                                : 'bg-[#F3C454]/20 border-[#E0A82C]/45 text-[#8B5E00] dark:text-[#F3C454] hover:bg-[#F3C454]/30'
                            }`}
                          >
                            {isSelectedJointLocked ? <Lock size={10} /> : <Unlock size={10} />}
                            <span>
                              {isSelectedJointLocked ? 'Human ROM Locked' : 'ROM Unlocked (Free)'}
                            </span>
                          </button>
                          <div className="flex items-center gap-1">
                            {outsideRom && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleChangeBoneAngles(
                                    selectedBone,
                                    clampBoneAnglesToBiomechanics(
                                      selectedBone,
                                      selectedAngles,
                                      effectiveRig?.boneMap,
                                      activeArchetype,
                                      effectiveRig?.armRelaxAngle ?? 0
                                    )
                                  )
                                }
                                className="px-2 py-0.5 rounded bg-[#F3C454]/25 text-[#8B5E00] dark:text-[#F3C454] hover:bg-[#F3C454]/35"
                              >
                                Clamp
                              </button>
                            )}
                            {Object.keys(unlockedJoints).length > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setUnlockedJoints({});
                                  flashToast('Re-locked all joints to natural ROM limits');
                                }}
                                className="px-2 py-0.5 rounded bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-[#17281E] dark:text-[#DCE8DC] hover:bg-[#D1E2CE] dark:hover:bg-[#243C2E]"
                              >
                                Lock All
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="text-[10px] leading-snug text-[#3C5C47] dark:text-[#A4BFA9]">
                          {selectedJointBounds.referenceNote}
                          {selectedJointBounds.shouldAvoidMoving && ' — avoid rotating heavily.'}
                        </div>
                      </div>
                    );
                  })()}
                  {(
                    [
                      [0, 'Forward / Back (X)', '#EF4444', selectedJointBounds?.x ?? [-165, 165]],
                      [1, 'Turn / Twist (Y)', '#22C55E', selectedJointBounds?.y ?? [-165, 165]],
                      [2, 'Side Tilt / Raise (Z)', '#3B82F6', selectedJointBounds?.z ?? [-165, 165]],
                    ] as const
                  ).map(([idx, label, color, romRange]) => {
                    const sliderMin = isSelectedJointLocked ? romRange[0] : -165;
                    const sliderMax = isSelectedJointLocked ? romRange[1] : 165;
                    return (
                    <div key={idx} className="space-y-1">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span className="inline-flex items-center gap-1.5 text-[#17281E] dark:text-[#E8F1E8]">
                          <span
                            style={{ backgroundColor: color }}
                            className="w-2.5 h-2.5 rounded-xs inline-block shrink-0"
                          />
                          <span>{label}</span>
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={!selectedBone}
                            onClick={() => handleNudgeAxis(idx, -5)}
                            aria-label={`Decrease ${label} by 5 degrees`}
                            className="w-5 h-5 rounded bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] hover:bg-[#D1E2CE] dark:hover:bg-[#243C2E] flex items-center justify-center disabled:opacity-40"
                          >
                            <Minus size={10} />
                          </button>
                          <span className="w-12 text-right font-mono text-[11px] tabular-nums text-[#17281E] dark:text-[#E8F1E8]">
                            {selectedAngles[idx] > 0 ? '+' : ''}
                            {selectedAngles[idx]}°
                          </span>
                          <button
                            type="button"
                            disabled={!selectedBone}
                            onClick={() => handleNudgeAxis(idx, 5)}
                            aria-label={`Increase ${label} by 5 degrees`}
                            className="w-5 h-5 rounded bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] hover:bg-[#D1E2CE] dark:hover:bg-[#243C2E] flex items-center justify-center disabled:opacity-40"
                          >
                            <Plus size={10} />
                          </button>
                        </div>
                      </div>
                      <input
                        type="range"
                        min={sliderMin}
                        max={sliderMax}
                        step={0.5}
                        disabled={!selectedBone}
                        value={Math.max(sliderMin, Math.min(sliderMax, selectedAngles[idx]))}
                        onChange={(e) => {
                          if (!selectedBone) return;
                          const next: BonePoseAngles = [...selectedAngles] as BonePoseAngles;
                          next[idx] = Number(e.target.value);
                          handleChangeBoneAngles(selectedBone, next);
                        }}
                        className="w-full accent-[#F3C454] disabled:opacity-40"
                      />
                    </div>
                  );
                  })}

                  {/* Hips Vertical Bounce / Crouch */}
                  <div className="space-y-1 pt-2 border-t-2 border-[#365B43]/60">
                    <div className="flex items-center justify-between text-xs font-semibold text-[#17281E] dark:text-[#E8F1E8]">
                      <span>Body Bounce / Height</span>
                      <span className="font-mono text-[11px] tabular-nums text-[#3C5C47] dark:text-[#A4BFA9]">
                        {workingHipsY > 0 ? '+' : ''}
                        {workingHipsY.toFixed(2)}m
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-0.35}
                      max={0.35}
                      step={0.01}
                      value={workingHipsY}
                      onChange={(e) => handleChangeHipsY(Number(e.target.value))}
                      className="w-full accent-[#2BB673]"
                    />
                  </div>
                </div>
              </div>

              {/* Hand Grip & Gestures (Sculpted Hand Keyframing for Custom & Mixamo Moves) */}
              {activeArchetype !== 'quadruped' && (
                <HandPoseControlsCard
                  handPoses={workingHandPoses}
                  hasHeldProp={Boolean(canPlaceActiveProp)}
                  hasActiveKeyframe={Boolean(activeKeyframe)}
                  playheadPct={Math.round(playhead * 100)}
                  keyedHandCount={
                    draft.keyframes.filter((kf) => Boolean(kf.handPoses?.right || kf.handPoses?.left))
                      .length
                  }
                  onChangeHandPoses={handleChangeWorkingHandPoses}
                  onKeyHandAtPlayhead={handleKeyHandAtPlayhead}
                  onApplyHandToWholeMove={handleApplyHandToWholeMove}
                  onClearHandKeysInMove={handleClearHandKeysInMove}
                />
              )}

              {/* Mirror Pose & Symmetry Tool */}
              <div className="p-2.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#17281E] dark:text-[#F4F8F4]">
                    <FlipHorizontal2 size={13} className="text-[#E0A82C] dark:text-[#F3C454]" />
                    <span>Mirror Pose</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setLiveMirror((v) => !v)}
                    title="When active, rotating any left or right limb automatically mirrors the opposite limb in real time"
                    className={`px-2 py-0.5 rounded-md border text-[10px] font-bold transition-colors ${
                      liveMirror
                        ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                        : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-[#2D4B38] dark:text-[#B9D0BD] hover:bg-[#D1E2CE] dark:hover:bg-[#243C2E]'
                    }`}
                  >
                    {liveMirror ? 'Live Symmetry: On' : 'Live Symmetry'}
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleApplyMirrorPose('flip')}
                    title="Swap Left and Right limb poses across the body (great for alternating walk/run steps)"
                    className={`px-2 py-1.5 rounded-lg text-[11px] font-bold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARKER}`}
                  >
                    Flip L↔R
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyMirrorPose('leftToRight')}
                    title="Copy the Left limbs mirrored onto the Right side and center the spine"
                    className={`px-2 py-1.5 rounded-lg text-[11px] font-bold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARKER}`}
                  >
                    Copy L→R
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyMirrorPose('rightToLeft')}
                    title="Copy the Right limbs mirrored onto the Left side and center the spine"
                    className={`px-2 py-1.5 rounded-lg text-[11px] font-bold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARKER}`}
                  >
                    Copy R→L
                  </button>
                </div>
              </div>

              {/* Symmetrical Visual Body-Part Selector */}
              <div className="space-y-2.5 pt-2 border-t-2 border-[#365B43]/70">
                <div className="flex items-center justify-between text-[11px] font-bold text-[#3C5C47] dark:text-[#A4BFA9]">
                  <span>Body Map</span>
                  <span>{Object.keys(workingBones).length} posed</span>
                </div>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[9px] font-bold text-[#3C5C47] dark:text-[#A4BFA9]">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-[#EF4444]" />
                    Torso Joints
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-[#F97316]" />
                    Chest / Mid
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-[#FACC15]" />
                    Spine / Hands / Feet
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-[#38BDF8]" />
                    Hips Anchor
                  </span>
                </div>

                {/* Upper Body Grid: Left Arm | Core | Right Arm */}
                <div className="grid grid-cols-3 gap-1.5">
                  <div className="space-y-1">
                    <div className="text-[10px] font-bold text-center text-[#3C5C47] dark:text-[#A4BFA9]">
                      Left Arm
                    </div>
                    {bodySilhouette.leftArm.map((item) => {
                      const active = selectedBone === item.boneName;
                      const edited = Boolean(workingBones[item.boneName]);
                      const dot = getJointColorInfo(item.boneName, effectiveRig?.boneMap);
                      return (
                        <button
                          key={item.boneName}
                          type="button"
                          onClick={() => handleSelectBone(item.boneName)}
                          className={`w-full px-1.5 py-1.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 transition-colors ${
                            active
                              ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                              : edited
                              ? 'bg-[#2BB673]/20 text-[#14532D] dark:text-[#86EFAC] border-[#2BB673]/50'
                              : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43] text-[#17281E] dark:text-[#DCE8DC] hover:bg-[#C2D8BE] dark:hover:bg-[#1B2F23]'
                          }`}
                        >
                          <span
                            style={{ backgroundColor: dot.color }}
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                          />
                          <span className="truncate">{item.label.replace(/^L /, '')}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="space-y-1">
                    <div className="text-[10px] font-bold text-center text-[#3C5C47] dark:text-[#A4BFA9]">
                      Core
                    </div>
                    {bodySilhouette.core.map((item) => {
                      const active = selectedBone === item.boneName;
                      const edited = Boolean(workingBones[item.boneName]);
                      const dot = getJointColorInfo(item.boneName, effectiveRig?.boneMap);
                      return (
                        <button
                          key={item.boneName}
                          type="button"
                          onClick={() => handleSelectBone(item.boneName)}
                          className={`w-full px-1.5 py-1.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 transition-colors ${
                            active
                              ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                              : edited
                              ? 'bg-[#2BB673]/20 text-[#14532D] dark:text-[#86EFAC] border-[#2BB673]/50'
                              : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43] text-[#17281E] dark:text-[#DCE8DC] hover:bg-[#C2D8BE] dark:hover:bg-[#1B2F23]'
                          }`}
                        >
                          <span
                            style={{ backgroundColor: dot.color }}
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                          />
                          <span className="truncate">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="space-y-1">
                    <div className="text-[10px] font-bold text-center text-[#3C5C47] dark:text-[#A4BFA9]">
                      Right Arm
                    </div>
                    {bodySilhouette.rightArm.map((item) => {
                      const active = selectedBone === item.boneName;
                      const edited = Boolean(workingBones[item.boneName]);
                      const dot = getJointColorInfo(item.boneName, effectiveRig?.boneMap);
                      return (
                        <button
                          key={item.boneName}
                          type="button"
                          onClick={() => handleSelectBone(item.boneName)}
                          className={`w-full px-1.5 py-1.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 transition-colors ${
                            active
                              ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                              : edited
                              ? 'bg-[#2BB673]/20 text-[#14532D] dark:text-[#86EFAC] border-[#2BB673]/50'
                              : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43] text-[#17281E] dark:text-[#DCE8DC] hover:bg-[#C2D8BE] dark:hover:bg-[#1B2F23]'
                          }`}
                        >
                          <span
                            style={{ backgroundColor: dot.color }}
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                          />
                          <span className="truncate">{item.label.replace(/^R /, '')}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Quadruped Wings & Tail if present */}
                {(bodySilhouette.leftWing.length > 0 ||
                  bodySilhouette.rightWing.length > 0 ||
                  bodySilhouette.tail.length > 0) && (
                  <div className="grid grid-cols-3 gap-1.5 pt-1">
                    <div className="space-y-1">
                      <div className="text-[10px] font-bold text-center text-[#3C5C47] dark:text-[#A4BFA9]">
                        L Wing
                      </div>
                      {bodySilhouette.leftWing.map((item) => {
                        const active = selectedBone === item.boneName;
                        const edited = Boolean(workingBones[item.boneName]);
                        return (
                          <button
                            key={item.boneName}
                            type="button"
                            onClick={() => handleSelectBone(item.boneName)}
                            className={`w-full px-1.5 py-1.5 rounded-lg border text-[11px] font-bold truncate transition-colors ${
                              active
                                ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                                : edited
                                ? 'bg-[#2BB673]/20 text-[#14532D] dark:text-[#86EFAC] border-[#2BB673]/50'
                                : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43] text-[#17281E] dark:text-[#DCE8DC] hover:bg-[#C2D8BE] dark:hover:bg-[#1B2F23]'
                            }`}
                          >
                            {item.label.replace(/^L /, '')}
                          </button>
                        );
                      })}
                    </div>

                    <div className="space-y-1">
                      <div className="text-[10px] font-bold text-center text-[#3C5C47] dark:text-[#A4BFA9]">
                        Tail
                      </div>
                      {bodySilhouette.tail.map((item) => {
                        const active = selectedBone === item.boneName;
                        const edited = Boolean(workingBones[item.boneName]);
                        return (
                          <button
                            key={item.boneName}
                            type="button"
                            onClick={() => handleSelectBone(item.boneName)}
                            className={`w-full px-1.5 py-1.5 rounded-lg border text-[11px] font-bold truncate transition-colors ${
                              active
                                ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                                : edited
                                ? 'bg-[#2BB673]/20 text-[#14532D] dark:text-[#86EFAC] border-[#2BB673]/50'
                                : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43] text-[#17281E] dark:text-[#DCE8DC] hover:bg-[#C2D8BE] dark:hover:bg-[#1B2F23]'
                            }`}
                          >
                            {item.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="space-y-1">
                      <div className="text-[10px] font-bold text-center text-[#3C5C47] dark:text-[#A4BFA9]">
                        R Wing
                      </div>
                      {bodySilhouette.rightWing.map((item) => {
                        const active = selectedBone === item.boneName;
                        const edited = Boolean(workingBones[item.boneName]);
                        return (
                          <button
                            key={item.boneName}
                            type="button"
                            onClick={() => handleSelectBone(item.boneName)}
                            className={`w-full px-1.5 py-1.5 rounded-lg border text-[11px] font-bold truncate transition-colors ${
                              active
                                ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                                : edited
                                ? 'bg-[#2BB673]/20 text-[#14532D] dark:text-[#86EFAC] border-[#2BB673]/50'
                                : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43] text-[#17281E] dark:text-[#DCE8DC] hover:bg-[#C2D8BE] dark:hover:bg-[#1B2F23]'
                            }`}
                          >
                            {item.label.replace(/^R /, '')}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Lower Body Grid: Left Leg | Right Leg */}
                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <div className="space-y-1">
                    <div className="text-[10px] font-bold text-center text-[#3C5C47] dark:text-[#A4BFA9]">
                      Left Leg
                    </div>
                    {bodySilhouette.leftLeg.map((item) => {
                      const active = selectedBone === item.boneName;
                      const edited = Boolean(workingBones[item.boneName]);
                      const dot = getJointColorInfo(item.boneName, effectiveRig?.boneMap);
                      return (
                        <button
                          key={item.boneName}
                          type="button"
                          onClick={() => handleSelectBone(item.boneName)}
                          className={`w-full px-2 py-1.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 transition-colors ${
                            active
                              ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                              : edited
                              ? 'bg-[#2BB673]/20 text-[#14532D] dark:text-[#86EFAC] border-[#2BB673]/50'
                              : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43] text-[#17281E] dark:text-[#DCE8DC] hover:bg-[#C2D8BE] dark:hover:bg-[#1B2F23]'
                          }`}
                        >
                          <span
                            style={{ backgroundColor: dot.color }}
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                          />
                          <span className="truncate">{item.label.replace(/^L /, '')}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="space-y-1">
                    <div className="text-[10px] font-bold text-center text-[#3C5C47] dark:text-[#A4BFA9]">
                      Right Leg
                    </div>
                    {bodySilhouette.rightLeg.map((item) => {
                      const active = selectedBone === item.boneName;
                      const edited = Boolean(workingBones[item.boneName]);
                      const dot = getJointColorInfo(item.boneName, effectiveRig?.boneMap);
                      return (
                        <button
                          key={item.boneName}
                          type="button"
                          onClick={() => handleSelectBone(item.boneName)}
                          className={`w-full px-2 py-1.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 transition-colors ${
                            active
                              ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                              : edited
                              ? 'bg-[#2BB673]/20 text-[#14532D] dark:text-[#86EFAC] border-[#2BB673]/50'
                              : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43] text-[#17281E] dark:text-[#DCE8DC] hover:bg-[#C2D8BE] dark:hover:bg-[#1B2F23]'
                          }`}
                        >
                          <span
                            style={{ backgroundColor: dot.color }}
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                          />
                          <span className="truncate">{item.label.replace(/^R /, '')}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* All Skeleton Bones Dropdown */}
                <div className="pt-1 space-y-1">
                  <label className="block text-[10px] font-bold text-[#3C5C47] dark:text-[#A4BFA9]">
                    All Skeleton Bones ({boneNames.length})
                  </label>
                  <select
                    value={selectedBone ?? ''}
                    onChange={(e) => e.target.value && handleSelectBone(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-semibold text-[#17281E] dark:text-[#F4F8F4]"
                  >
                    {boneNames.map((bn) => (
                      <option key={bn} value={bn} className="bg-white dark:bg-[#15251B]">
                        {getFriendlyBoneLabel(bn, effectiveRig.boneMap)} ({bn})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
                </div>
              </div>

              {/* COLUMN 2: CHARACTER MOTION (ALL BUILT-IN & CUSTOM MOTIONS FOR LOADED CHARACTER) */}
              <div className="flex flex-col min-h-0 lg:h-full">
                {selectedActor && (() => {
                  const defaultMap = resolvedActorLibrary.defaultSlotPresets ?? {};
                  const allLookupPresets: CustomMotionPreset[] = [
                    ...savedPresets,
                    ...(store.currentProject?.customMotionLibrary ?? []),
                  ];
                  const prioritizedSlots = getSlotsForActorCategory(
                    selectedActor.category,
                    activeArchetype
                  ).map((m) => m.slot);
                  const allBuiltInSlots = STANDARD_MOTION_SLOTS.map((s) => s.slot);
                  const extraAssignedSlots = (Object.keys(defaultMap) as CustomClipSlot[]).filter(
                    (slot) => Boolean(defaultMap[slot])
                  );
                  const orderedSlotSet = new Set<CustomClipSlot>([
                    ...prioritizedSlots,
                    ...allBuiltInSlots,
                    ...extraAssignedSlots,
                  ]);
                  const allCharacterSlots = Array.from(orderedSlotSet);
                  const assignedCount = (
                    Object.values(defaultMap) as (string | undefined)[]
                  ).filter(Boolean).length;
                  const normalizedQ = charMotionQuery.trim().toLowerCase();
                  const visibleSlots = allCharacterSlots.filter((slot) => {
                    const meta = MOTION_SLOT_META_BY_SLOT[slot];
                    const hasCustom = Boolean(defaultMap[slot]);
                    if (charMotionFilter === 'assigned' && !hasCustom) return false;
                    if (charMotionFilter === 'locomotion' && meta?.roleCategory !== 'locomotion') {
                      return false;
                    }
                    if (
                      charMotionFilter === 'combat' &&
                      meta?.roleCategory !== 'combat' &&
                      meta?.roleCategory !== 'windup' &&
                      meta?.roleCategory !== 'reaction'
                    ) {
                      return false;
                    }
                    if (
                      charMotionFilter === 'life' &&
                      meta?.roleCategory !== 'social' &&
                      meta?.roleCategory !== 'object'
                    ) {
                      return false;
                    }
                    if (normalizedQ) {
                      const assignedId = defaultMap[slot];
                      const assignedPreset = assignedId
                        ? allLookupPresets.find((p) => p.id === assignedId)
                        : undefined;
                      const haystack = `${slot} ${meta?.label ?? ''} ${assignedPreset?.name ?? ''}`.toLowerCase();
                      if (!haystack.includes(normalizedQ)) return false;
                    }
                    return true;
                  });

                  return (
                    <>
                      <div className="shrink-0 pb-2 mb-2 border-b-2 border-[#365B43]/70 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="inline-flex items-center gap-1.5 text-[11px] font-black tracking-[0.12em] uppercase text-[#14532D] dark:text-[#4ADE80]">
                              <Star size={11} className="fill-current shrink-0" />
                              <span>CHARACTER MOTION</span>
                            </div>
                            <div className="text-[10px] text-[#3C5C47] dark:text-[#A4BFA9] truncate">
                              {selectedActor.label} · {assignedCount}/{allCharacterSlots.length} replaced
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const assignPreset = buildFinalizedDraft(
                                savedPresetId ?? uid(),
                                draft.name
                              );
                              if (!savedPresetId) {
                                setDraft(assignPreset);
                                setSavedPresetId(assignPreset.id);
                                setIsDirtyPose(false);
                              }
                              setAssignModalInitialSlot(draft.slot);
                              setAssignModalOpen(true);
                            }}
                            title="Assign any saved or viewport motion to a slot for this character or Everyone"
                            className={`px-2 py-1 rounded-lg text-[10px] shrink-0 whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
                          >
                            Assign…
                          </button>
                        </div>

                        <div className="relative">
                          <Search
                            size={11}
                            className="absolute left-2 top-1/2 -translate-y-1/2 text-[#4A6B55] dark:text-[#9CB8A5] pointer-events-none"
                          />
                          <input
                            type="text"
                            value={charMotionQuery}
                            onChange={(e) => setCharMotionQuery(e.target.value)}
                            placeholder="Filter walk, run, jump, swim…"
                            className="w-full pl-6 pr-2 py-1 rounded-lg bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-[10px] font-medium text-[#17281E] dark:text-[#F4F8F4] placeholder:text-[#4A6B55] dark:placeholder:text-[#7D9C87]"
                          />
                        </div>

                        <div className="flex flex-wrap gap-1">
                          {(
                            [
                              ['all', `All (${allCharacterSlots.length})`],
                              ['assigned', `Custom (${assignedCount})`],
                              ['locomotion', 'Move'],
                              ['combat', 'Combat'],
                              ['life', 'Life'],
                            ] as const
                          ).map(([key, label]) => (
                            <button
                              key={key}
                              type="button"
                              onClick={() => setCharMotionFilter(key)}
                              className={`px-1.5 py-0.5 rounded-md border text-[9px] font-extrabold transition-colors ${
                                charMotionFilter === key
                                  ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                                  : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43] text-[#2D4B38] dark:text-[#B9D0BD] hover:text-[#17281E] dark:hover:text-white'
                              }`}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex-1 min-h-0 lg:overflow-y-auto maker-scroll pr-0.5 space-y-1.5">
                        {visibleSlots.length === 0 ? (
                          <div className="p-3 rounded-xl border-2 border-dashed border-[#365B43] text-[11px] text-[#3C5C47] dark:text-[#A4BFA9] text-center">
                            No matching motion slots.
                          </div>
                        ) : (
                          visibleSlots.map((slot) => {
                            const assignedId = defaultMap[slot];
                            const assignedPreset = assignedId
                              ? allLookupPresets.find((p) => p.id === assignedId)
                              : undefined;
                            const slotMeta = MOTION_SLOT_META_BY_SLOT[slot];
                            const slotLabel =
                              slotMeta?.label.replace(/ \(.*\)$/, '') ?? slot;
                            const isViewingThis = assignedPreset
                              ? savedPresetId === assignedPreset.id
                              : draft.slot === slot && !savedPresetId;

                            return (
                              <div
                                key={`assigned_${slot}`}
                                className={`p-2 rounded-xl border-2 flex items-center justify-between gap-1.5 transition-colors ${
                                  isViewingThis
                                    ? 'border-[#F3C454] bg-[#F3C454]/15'
                                    : assignedPreset
                                    ? 'border-[#2BB673]/50 bg-[#2BB673]/12'
                                    : 'border-[#365B43] bg-[#D1E2CE] dark:bg-[#0F1C14]'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (assignedPreset) {
                                      handleLoadPreset(assignedPreset);
                                      setIsPlaying(assignedPreset.keyframes.length >= 2);
                                    } else {
                                      handleRevealPremadeSlot(slot, true);
                                    }
                                  }}
                                  title={
                                    assignedPreset
                                      ? `Preview replaced motion "${assignedPreset.name}" (${slotLabel})`
                                      : `Preview built-in ${slotLabel}`
                                  }
                                  className="min-w-0 flex-1 text-left"
                                >
                                  <div className="text-[11px] font-extrabold text-[#17281E] dark:text-[#F4F8F4] truncate">
                                    {slotLabel}
                                  </div>
                                  {assignedPreset ? (
                                    <div className="text-[10px] font-bold text-[#14532D] dark:text-[#4ADE80] truncate">
                                      ★ {assignedPreset.name}
                                    </div>
                                  ) : (
                                    <div className="text-[10px] text-[#3C5C47] dark:text-[#A4BFA9] truncate">
                                      Built-in default
                                    </div>
                                  )}
                                </button>

                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const assignPreset = buildFinalizedDraft(
                                        savedPresetId ?? uid(),
                                        draft.name
                                      );
                                      if (!savedPresetId) {
                                        setDraft(assignPreset);
                                        setSavedPresetId(assignPreset.id);
                                        setIsDirtyPose(false);
                                      }
                                      setAssignModalInitialSlot(slot);
                                      setAssignModalOpen(true);
                                    }}
                                    title={`Pick a Mixamo or saved motion to replace ${slotLabel}`}
                                    className="px-1.5 py-0.5 rounded-md bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] hover:bg-[#F3C454] hover:text-[#171C18] hover:border-[#2F503B] text-[#17281E] dark:text-[#DCE8DC] text-[10px] font-bold transition-colors"
                                  >
                                    {assignedPreset ? 'Swap' : 'Set'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setMixamoInitialSlot(slot);
                                      setMixamoInitialMode('single');
                                      setMixamoModalOpen(true);
                                    }}
                                    title={`Import a Mixamo .fbx / .glb clip specifically for ${slotLabel}`}
                                    className="p-1 rounded-md bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] hover:bg-[#F3C454] hover:text-[#171C18] hover:border-[#2F503B] text-[#D97706] dark:text-[#F3C454] transition-colors"
                                  >
                                    <Film size={10} />
                                  </button>
                                  {assignedId && (
                                    <button
                                      type="button"
                                      onClick={() => handleSetDefaultForSlot(slot, null)}
                                      title={`Restore built-in ${slotLabel} (removes override)`}
                                      className="p-1 rounded-md bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] hover:bg-[#F3C454]/25 text-[#3C5C47] dark:text-[#A4BFA9] hover:text-[#8B5E00] dark:hover:text-[#F3C454] transition-colors"
                                    >
                                      <RotateCcw size={10} />
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </>
                  );
                })()}
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* BOTTOM FULL-WIDTH KEYFRAME TIMELINE DOCK */}
      {studioMode === 'pose' && boneNames.length > 0 && (
        <section className={`shrink-0 mx-2.5 mb-2.5 sm:mx-3 rounded-2xl ${EMBOSSED_PANEL_CLASS} px-4 py-3 space-y-2.5`}>
          {/* Row 1: Transport, Keyframe Actions, Pose Utilities, Timing (single non-wrapping row so timeline height never shifts during playback) */}
          <div className="flex flex-nowrap items-center justify-between gap-2 overflow-x-auto maker-scroll pb-0.5">
            <div className="flex flex-nowrap items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleTogglePlay}
                disabled={sortedKeyframes.length < 2}
                className={`min-w-[108px] px-3 py-1.5 rounded-xl text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-40 ${EMBOSSED_TAB_BASE} ${
                  isPlaying
                    ? `${EMBOSSED_TAB_YELLOW} normal-case`
                    : EMBOSSED_TAB_GREEN
                }`}
              >
                {isPlaying ? <Pause size={13} /> : <Play size={13} />}
                <span>{isPlaying ? 'Pause' : 'Play Move'}</span>
              </button>

              <button
                type="button"
                onClick={handleSaveKeyframe}
                className={`min-w-[136px] px-3 py-1.5 rounded-xl text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 ${EMBOSSED_TAB_BASE} ${
                  isDirtyPose
                    ? `${EMBOSSED_TAB_YELLOW} normal-case`
                    : EMBOSSED_TAB_DARK
                }`}
              >
                <KeyRound size={13} />
                <span>{!isPlaying && activeKeyframe ? 'Update Keyframe' : 'Save Keyframe'}</span>
              </button>

              <button
                type="button"
                disabled={isPlaying || !activeKeyframe || sortedKeyframes.length <= 1}
                onClick={() => activeKeyframe && handleDeleteKeyframe(activeKeyframe.id)}
                title={
                  activeKeyframe && sortedKeyframes.length > 1
                    ? 'Delete keyframe at current playhead'
                    : 'Scrub to a keyframe to delete it'
                }
                className="px-2.5 py-1.5 rounded-xl bg-[#F2545B]/15 border-2 border-[#F2545B]/40 text-[#F2545B] hover:bg-[#F2545B]/25 text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
              >
                <Trash2 size={12} />
                <span>Delete Key</span>
              </button>

              <div className="hidden sm:block h-5 w-px bg-[#365B43]/50 mx-0.5 shrink-0" />

              <button
                type="button"
                onClick={handleSnapStartToIdle}
                title="Set the 0% starting keyframe to the character's natural standing Idle pose"
                className="px-2.5 py-1.5 rounded-xl bg-[#2BB673]/20 border-2 border-[#2BB673]/45 text-[#15803D] dark:text-[#6EE7B7] hover:bg-[#2BB673]/30 text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
              >
                <RotateCcw size={12} />
                <span>Snap 0% to Idle</span>
              </button>

              <button
                type="button"
                onClick={handlePreviewWithIdleLeadIn}
                title="Preview how standing Idle crossfades into your motion and smoothly blends back out"
                className="px-2.5 py-1.5 rounded-xl bg-[#06B6D4]/15 border-2 border-[#06B6D4]/40 text-[#0891B2] dark:text-[#67E8F9] hover:bg-[#06B6D4]/25 text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
              >
                <Play size={11} className="fill-current" />
                <span>Idle Lead-in</span>
              </button>

              <button
                type="button"
                onClick={() => handleGrabLivePose(draft.slot)}
                title="Capture the character's current live animation pose to start customizing"
                className="px-2.5 py-1.5 rounded-xl bg-[#F3C454]/20 border-2 border-[#F3C454]/50 text-[#8B5E00] dark:text-[#F3C454] hover:bg-[#F3C454]/30 text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
              >
                <Sparkles size={12} />
                <span>Grab {SLOT_OPTIONS.find((s) => s.slot === draft.slot)?.short} Pose</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setClipboardPose({
                    bones: JSON.parse(JSON.stringify(workingBones)),
                    hipsY: workingHipsY,
                    handPoses: cloneHandPosesOpt(workingHandPoses),
                  });
                  flashToast('Pose copied');
                }}
                className="px-2.5 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#1B2F23] border-2 border-[#365B43] hover:bg-[#E4EFE2] dark:hover:bg-[#243C2E] text-[#17281E] dark:text-[#DCE8DC] text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
              >
                <Copy size={12} />
                <span>Copy</span>
              </button>

              {clipboardPose && (
                <button
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    setWorkingBones({ ...clipboardPose.bones });
                    setWorkingHipsY(clipboardPose.hipsY);
                    setWorkingHandPoses(clipboardPose.handPoses ? { ...clipboardPose.handPoses } : {});
                    setIsDirtyPose(true);
                  }}
                  className="px-2.5 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#1B2F23] border-2 border-[#365B43] hover:bg-[#E4EFE2] dark:hover:bg-[#243C2E] text-[#17281E] dark:text-[#DCE8DC] text-xs font-bold whitespace-nowrap shrink-0 transition-colors"
                >
                  Paste
                </button>
              )}

              {/* Dedicated Mirror Pose Tool */}
              <div className="inline-flex items-center gap-0.5 p-0.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] shrink-0">
                <button
                  type="button"
                  onClick={() => handleApplyMirrorPose('flip')}
                  title="Swap Left and Right sides across the body (great for walk/run alternate steps)"
                  className="px-2 py-1 rounded-lg text-[11px] font-bold text-[#17281E] dark:text-[#DCE8DC] hover:bg-white/70 dark:hover:bg-[#243C2E] inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <FlipHorizontal2 size={12} className="text-[#D97706] dark:text-[#F3C454]" />
                  <span>Flip L↔R</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyMirrorPose('leftToRight')}
                  title="Copy Left limb pose mirrored onto Right side for symmetry"
                  className="px-1.5 py-1 rounded-lg text-[11px] font-bold text-[#3C5C47] dark:text-[#A4BFA9] hover:bg-white/70 dark:hover:bg-[#243C2E] whitespace-nowrap"
                >
                  L→R
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyMirrorPose('rightToLeft')}
                  title="Copy Right limb pose mirrored onto Left side for symmetry"
                  className="px-1.5 py-1 rounded-lg text-[11px] font-bold text-[#3C5C47] dark:text-[#A4BFA9] hover:bg-white/70 dark:hover:bg-[#243C2E] whitespace-nowrap"
                >
                  R→L
                </button>
                <button
                  type="button"
                  onClick={() => setLiveMirror((v) => !v)}
                  title="Live Symmetry: rotating a left or right limb automatically mirrors the opposite limb in real time"
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition-colors ${
                    liveMirror
                      ? 'bg-[#F3C454] text-[#171C18] border border-[#2F503B]'
                      : 'text-[#3C5C47] dark:text-[#A4BFA9] hover:bg-white/70 dark:hover:bg-[#243C2E]'
                  }`}
                >
                  {liveMirror ? 'Sym On' : 'Sym'}
                </button>
              </div>

              {/* Pose-to-Pose Keyframe Stepper + Onion Skinning Strip */}
              <div className="hidden sm:block h-5 w-px bg-[#365B43]/50 mx-0.5 shrink-0" />

              <div className="inline-flex items-center gap-0.5 p-0.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] shrink-0">
                <button
                  type="button"
                  disabled={!prevKeyframe}
                  onClick={() => prevKeyframe && handleScrub(prevKeyframe.time)}
                  title={
                    prevKeyframe
                      ? `Jump to previous keyframe (${Math.round(prevKeyframe.time * 100)}%)`
                      : 'No previous keyframe'
                  }
                  className="px-1.5 py-1 rounded-lg text-[#17281E] dark:text-[#DCE8DC] hover:bg-white/70 dark:hover:bg-[#243C2E] disabled:opacity-35"
                >
                  <ChevronLeft size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => setOnionEnabled((v) => !v)}
                  title="Show ghostly 3D silhouettes of the previous and next keyframes"
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
                    onionEnabled
                      ? 'bg-[#FB7185] text-slate-950'
                      : 'text-[#17281E] dark:text-[#DCE8DC] hover:bg-white/70 dark:hover:bg-[#243C2E]'
                  }`}
                >
                  <Layers size={12} />
                  <span>Onion</span>
                </button>
                <button
                  type="button"
                  disabled={!nextKeyframe}
                  onClick={() => nextKeyframe && handleScrub(nextKeyframe.time)}
                  title={
                    nextKeyframe
                      ? `Jump to next keyframe (${Math.round(nextKeyframe.time * 100)}%)`
                      : 'No next keyframe'
                  }
                  className="px-1.5 py-1 rounded-lg text-[#17281E] dark:text-[#DCE8DC] hover:bg-white/70 dark:hover:bg-[#243C2E] disabled:opacity-35"
                >
                  <ChevronRight size={13} />
                </button>
              </div>

              {onionEnabled && (
                <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-[11px] shrink-0">
                  <button
                    type="button"
                    onClick={() => setOnionShowPrev((v) => !v)}
                    title="Toggle Previous Keyframe ghost silhouette (Rose)"
                    className={`min-w-[68px] inline-flex items-center justify-center gap-1 px-1.5 py-0.5 rounded font-bold tabular-nums whitespace-nowrap transition-opacity ${
                      onionShowPrev
                        ? 'bg-[#FB7185]/20 text-[#E11D48] dark:text-[#FDA4AF]'
                        : 'text-[#557761] dark:text-[#789681] opacity-60'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-[#FB7185] shrink-0" />
                    <span>
                      Prev{prevKeyframe ? ` ${Math.round(prevKeyframe.time * 100)}%` : ''}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setOnionShowNext((v) => !v)}
                    title="Toggle Next Keyframe ghost silhouette (Green)"
                    className={`min-w-[68px] inline-flex items-center justify-center gap-1 px-1.5 py-0.5 rounded font-bold tabular-nums whitespace-nowrap transition-opacity ${
                      onionShowNext
                        ? 'bg-[#34D399]/20 text-[#059669] dark:text-[#6EE7B7]'
                        : 'text-[#557761] dark:text-[#789681] opacity-60'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-[#34D399] shrink-0" />
                    <span>
                      Next{nextKeyframe ? ` ${Math.round(nextKeyframe.time * 100)}%` : ''}
                    </span>
                  </button>

                  <label className="hidden md:inline-flex items-center gap-1 text-[10px] font-semibold text-[#3C5C47] dark:text-[#A4BFA9] pl-0.5 whitespace-nowrap">
                    <span>Ghost</span>
                    <input
                      type="range"
                      min={0.12}
                      max={0.6}
                      step={0.02}
                      value={onionOpacity}
                      onChange={(e) => setOnionOpacity(Number(e.target.value))}
                      className="w-14 accent-[#FB7185]"
                    />
                  </label>
                </div>
              )}
            </div>

            {/* Right Timing & Easing Curve Controls */}
            <div className="flex flex-nowrap items-center gap-2 text-xs shrink-0">
              <label className="inline-flex items-center gap-1.5 font-bold text-[#3C5C47] dark:text-[#A4BFA9] whitespace-nowrap">
                <span>Length</span>
                <input
                  type="number"
                  min={0.3}
                  max={6}
                  step={0.1}
                  value={draft.duration}
                  onChange={(e) => {
                    const v = Math.max(0.3, Math.min(6, Number(e.target.value) || 1.2));
                    setDraft((prev) => ({ ...prev, duration: Math.round(v * 10) / 10 }));
                  }}
                  className="w-14 px-1.5 py-1 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-[#17281E] dark:text-[#EFE9DB] font-mono text-xs tabular-nums text-center focus:outline-none focus:border-[#F3C454]"
                />
                <span>s</span>
              </label>

              <label className="inline-flex items-center gap-1 font-bold text-[#3C5C47] dark:text-[#A4BFA9] whitespace-nowrap">
                <span>Speed</span>
                <select
                  value={timelineSpeed}
                  onChange={(e) => setTimelineSpeed(Number(e.target.value))}
                  aria-label="Timeline playback speed"
                  className="px-1.5 py-1 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-[#17281E] dark:text-[#EFE9DB] font-mono text-xs font-bold tabular-nums cursor-pointer focus:outline-none"
                >
                  {TIMELINE_SPEED_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value} className="bg-white dark:bg-[#15251B]">
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="button"
                onClick={() => setDraft((prev) => ({ ...prev, loop: !prev.loop }))}
                className={`px-2.5 py-1 rounded-xl text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 border-2 transition-colors ${
                  draft.loop
                    ? 'bg-[#06B6D4]/20 border-[#06B6D4]/50 text-[#0E7490] dark:text-[#67E8F9]'
                    : 'bg-[#D1E2CE] dark:bg-[#1B2F23] border-[#365B43] text-[#3C5C47] dark:text-[#A4BFA9]'
                }`}
              >
                <Repeat size={12} />
                <span>{draft.loop ? 'Loop On' : 'Play Once'}</span>
              </button>

              {/* Keyframe Easing Function Dropdown */}
              <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] shrink-0">
                <EasingCurveIcon easing={draft.easing} />
                <span className="text-[11px] font-bold text-[#3C5C47] dark:text-[#A4BFA9] hidden sm:inline">
                  Easing
                </span>
                <select
                  value={draft.easing}
                  onChange={(e) => {
                    const nextEasing = e.target.value as MotionEasing;
                    setDraft((prev) => ({
                      ...prev,
                      easing: nextEasing,
                      keyframes: prev.keyframes.map((kf) => ({ ...kf, easing: undefined })),
                    }));
                  }}
                  aria-label="Easing function between keyframes"
                  className="bg-transparent text-xs font-bold text-[#17281E] dark:text-[#EFE9DB] focus:outline-none cursor-pointer"
                >
                  {EASING_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value} className="bg-white dark:bg-[#15251B]">
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <span className="min-w-[132px] text-right font-mono text-[11px] tabular-nums text-[#3C5C47] dark:text-[#A4BFA9] pl-1 whitespace-nowrap shrink-0">
                {(playhead * draft.duration).toFixed(2)}s / {draft.duration.toFixed(1)}s ·{' '}
                {Math.round(playhead * 100)}%
              </span>
            </div>
          </div>

          {/* Row 2: Wide Scrubber Track */}
          <div className="space-y-1">
            <div
              ref={trackRef}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                scrubFromClientX(e.clientX);
              }}
              onPointerMove={(e) => {
                if (e.buttons !== 1) return;
                scrubFromClientX(e.clientX);
              }}
              className="relative h-12 rounded-xl bg-[#D1E2CE] dark:bg-[#0B1710] border-2 border-[#365B43] cursor-ew-resize select-none touch-none overflow-hidden"
            >
              {/* 10% subtle grid lines */}
              {[10, 20, 30, 40, 50, 60, 70, 80, 90].map((pct) => (
                <div
                  key={pct}
                  style={{ left: `${pct}%` }}
                  className={`absolute top-0 bottom-0 w-px pointer-events-none ${
                    pct === 50
                      ? 'bg-[#365B43]/60'
                      : 'bg-[#365B43]/25'
                  }`}
                />
              ))}

              {/* Onion Skin Pose-to-Pose Range Highlights on Timeline */}
              {onionEnabled && onionShowPrev && prevKeyframe && prevKeyframe.time < playhead && (
                <div
                  style={{
                    left: `${prevKeyframe.time * 100}%`,
                    width: `${(playhead - prevKeyframe.time) * 100}%`,
                  }}
                  className="absolute top-1 bottom-1 bg-[#FB7185]/16 border-b-2 border-[#FB7185]/70 pointer-events-none"
                />
              )}
              {onionEnabled && onionShowNext && nextKeyframe && nextKeyframe.time > playhead && (
                <div
                  style={{
                    left: `${playhead * 100}%`,
                    width: `${(nextKeyframe.time - playhead) * 100}%`,
                  }}
                  className="absolute top-1 bottom-1 bg-[#34D399]/16 border-b-2 border-[#34D399]/70 pointer-events-none"
                />
              )}

              {/* Auto-Close Loop Return Bridge */}
              {draft.loop &&
                draft.autoCloseLoop !== false &&
                sortedKeyframes.length >= 2 &&
                lastKeyTime < 0.98 && (
                  <div
                    style={{
                      left: `${lastKeyTime * 100}%`,
                      width: `${(1 - lastKeyTime) * 100}%`,
                    }}
                    className="absolute top-2 bottom-2 bg-[#06B6D4]/15 border-y border-dashed border-[#06B6D4]/55 pointer-events-none flex items-center justify-center"
                  >
                    <span className="text-[10px] font-bold text-[#0891B2] dark:text-[#67E8F9] truncate px-2">
                      → Auto-Loop Blend to 0% Start
                    </span>
                  </div>
                )}

              {/* Progress fill */}
              <div
                style={{ width: `${playhead * 100}%` }}
                className="absolute top-0 bottom-0 left-0 bg-[#F3C454]/20 pointer-events-none"
              />

              {/* Keyframe diamonds (drag horizontally to move in time, click to jump playhead) */}
              {sortedKeyframes.map((kf, idx) => {
                const isSelected = activeKeyframe?.id === kf.id;
                const isDragging = draggingKeyframeId === kf.id;
                const isStart = idx === 0;
                const isOnionPrev = onionEnabled && onionShowPrev && prevKeyframe?.id === kf.id;
                const isOnionNext = onionEnabled && onionShowNext && nextKeyframe?.id === kf.id;
                return (
                  <button
                    key={kf.id}
                    type="button"
                    title={`Keyframe ${idx + 1} (${(kf.time * draft.duration).toFixed(2)}s · ${Math.round(kf.time * 100)}%)${
                      kf.handPoses?.right || kf.handPoses?.left
                        ? ` · Hand: ${[
                            kf.handPoses?.right
                              ? `R ${HAND_GESTURE_PRESETS.find((p) => p.id === kf.handPoses?.right?.preset)?.shortLabel ?? `${Math.round(kf.handPoses.right.fingerBend * 100)}%`}`
                              : null,
                            kf.handPoses?.left
                              ? `L ${HAND_GESTURE_PRESETS.find((p) => p.id === kf.handPoses?.left?.preset)?.shortLabel ?? `${Math.round(kf.handPoses.left.fingerBend * 100)}%`}`
                              : null,
                          ]
                            .filter(Boolean)
                            .join(' / ')}`
                        : ''
                    } — Click to scrub or drag horizontally to move${
                      isOnionPrev ? ' · Onion Skin Prev' : isOnionNext ? ' · Onion Skin Next' : ''
                    }`}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.currentTarget.setPointerCapture(e.pointerId);
                      keyframeDragRef.current = { id: kf.id, startX: e.clientX, moved: false };
                      setDraggingKeyframeId(kf.id);
                    }}
                    onPointerMove={(e) => {
                      const st = keyframeDragRef.current;
                      if (!st || st.id !== kf.id || e.buttons !== 1) return;
                      if (!st.moved && Math.abs(e.clientX - st.startX) >= 4) {
                        st.moved = true;
                      }
                      if (st.moved && trackRef.current) {
                        const rect = trackRef.current.getBoundingClientRect();
                        if (rect.width > 0) {
                          const raw = (e.clientX - rect.left) / rect.width;
                          handleMoveKeyframeTime(kf.id, raw);
                        }
                      }
                    }}
                    onPointerUp={(e) => {
                      e.stopPropagation();
                      const st = keyframeDragRef.current;
                      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                        e.currentTarget.releasePointerCapture(e.pointerId);
                      }
                      if (st && st.id === kf.id) {
                        keyframeDragRef.current = null;
                        setDraggingKeyframeId(null);
                        if (!st.moved) {
                          handleScrub(kf.time);
                        } else {
                          flashToast(`Moved Keyframe ${idx + 1} to ${Math.round(kf.time * 100)}%`);
                        }
                      }
                    }}
                    onPointerCancel={() => {
                      keyframeDragRef.current = null;
                      setDraggingKeyframeId(null);
                    }}
                    style={{ left: `${kf.time * 100}%` }}
                    className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-7 h-7 flex items-center justify-center z-10 group ${
                      isDragging ? 'cursor-grabbing z-30' : 'cursor-grab'
                    }`}
                  >
                    {isDragging && (
                      <span className="absolute -top-5 px-1.5 py-0.5 rounded bg-[#F3C454] text-[#171C18] text-[9px] font-black tabular-nums whitespace-nowrap shadow border border-[#2F503B]">
                        {Math.round(kf.time * 100)}%
                      </span>
                    )}
                    <span
                      className={`w-4 h-4 rotate-45 rounded-[2px] border-2 transition-transform ${
                        isDragging
                          ? 'bg-[#F3C454] border-white scale-125 shadow-lg'
                          : isSelected
                          ? 'bg-[#F3C454] border-white scale-110'
                          : isOnionPrev
                          ? 'bg-[#FB7185] border-white ring-2 ring-[#FB7185]/60 group-hover:scale-110'
                          : isOnionNext
                          ? 'bg-[#34D399] border-white ring-2 ring-[#34D399]/60 group-hover:scale-110'
                          : isStart
                          ? 'bg-[#06B6D4] border-white/95 group-hover:scale-110'
                          : 'bg-[#2BB673] border-white/90 group-hover:scale-110'
                      }`}
                    />
                  </button>
                );
              })}

              {/* Gameplay Event Markers (windup lock, impact hit, grounded) */}
              {(draft.events ?? []).map((ev) => (
                <div
                  key={ev.id}
                  style={{ left: `${ev.time * 100}%` }}
                  title={`${ev.label ?? ev.kind} (${Math.round(ev.time * 100)}%)`}
                  className="absolute top-0.5 -translate-x-1/2 pointer-events-none z-10 flex flex-col items-center"
                >
                  <span className="px-1 rounded text-[8px] font-extrabold bg-[#FF5E3A] text-white whitespace-nowrap leading-tight">
                    {ev.label ?? ev.kind}
                  </span>
                </div>
              ))}

              {/* Playhead needle */}
              <div
                style={{ left: `${playhead * 100}%` }}
                className="absolute top-0 bottom-0 w-0.5 bg-[#F3C454] -translate-x-1/2 pointer-events-none z-20"
              >
                <div className="w-3 h-3 rounded-full bg-[#F3C454] border border-[#171C18] -translate-x-[5px] -translate-y-0.5" />
              </div>
            </div>

            {/* Row 3: Fit-Check Guardrail Bar & Seamless Loop Guide */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-0.5">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span
                  className={`inline-flex items-center gap-1 font-bold ${
                    fitReport.status === 'safe'
                      ? 'text-[#16A34A] dark:text-[#6EE7B7]'
                      : 'text-[#D97706] dark:text-[#F3C454]'
                  }`}
                >
                  {fitReport.status === 'safe' ? (
                    <CheckCircle2 size={12} />
                  ) : (
                    <AlertTriangle size={12} />
                  )}
                  <span>
                    {fitReport.status === 'safe'
                      ? `Safe to Assign · ${fitReport.matchedBoneCount}/${fitReport.totalPresetBones || boneNames.length} joints`
                      : fitReport.warnings[0]?.message ?? 'Fit Caution'}
                  </span>
                </span>

                {fitReport.warnings.some((w) => w.code === 'tooLong' || w.code === 'tooShort') && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = autoFitPresetTiming(draft);
                      setDraft(next);
                      flashToast(`Fitted duration to ${next.duration.toFixed(2)}s`);
                    }}
                    className="px-2 py-0.5 rounded-lg bg-[#F3C454]/20 border border-[#F3C454]/50 text-[#8B5E00] dark:text-[#F3C454] font-bold inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <Wand2 size={10} />
                    <span>Auto-Fit Timing</span>
                  </button>
                )}

                {fitReport.warnings.some((w) => w.code === 'extremeAngle' || w.code === 'floorClip') && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = clampPresetToNaturalRange(draft, activeArchetype);
                      setDraft(next);
                      const sampled = sampleMotionPresetToPose(next, playhead);
                      setWorkingBones(sampled.bones);
                      setWorkingHipsY(sampled.hipsOffsetY);
                      setWorkingHandPoses(sampled.handPoses ? { ...sampled.handPoses } : {});
                      flashToast('Clamped angles to natural character range');
                    }}
                    className="px-2 py-0.5 rounded-lg bg-[#F59E0B]/20 border border-[#F59E0B]/50 text-[#D97706] dark:text-[#F3C454] font-bold whitespace-nowrap"
                  >
                    Clamp Safe Range
                  </button>
                )}

                {draft.loop && loopReport && !loopReport.isSeamless && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = autoBlendLoopSeam(draft);
                      setDraft(next);
                      flashToast('Blended loop seam cleanly');
                    }}
                    className="px-2 py-0.5 rounded-lg bg-[#06B6D4]/20 border border-[#06B6D4]/40 text-[#0E7490] dark:text-[#67E8F9] font-bold whitespace-nowrap"
                  >
                    Blend Seam ({loopReport.maxDiffDeg}° off)
                  </button>
                )}
              </div>

              {draft.loop && (
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 font-bold text-[#3C5C47] dark:text-[#A4BFA9] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.autoCloseLoop !== false}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, autoCloseLoop: e.target.checked }))
                      }
                      className="accent-[#2BB673] w-3.5 h-3.5"
                    />
                    <span>Auto-Close Loop</span>
                  </label>

                  <button
                    type="button"
                    onClick={() => setShowLoopGhost((v) => !v)}
                    className={`px-2.5 py-1 rounded-xl font-bold inline-flex items-center gap-1 whitespace-nowrap border-2 transition-colors ${
                      showLoopGhost
                        ? 'bg-[#06B6D4] border-[#0E7490] text-slate-950'
                        : 'bg-[#D1E2CE] dark:bg-[#1B2F23] border-[#365B43] text-[#17281E] dark:text-[#DCE8DC] hover:bg-[#E4EFE2] dark:hover:bg-[#243C2E]'
                    }`}
                  >
                    <Ghost size={12} />
                    <span>{showLoopGhost ? 'Start Ghost On' : 'Start Pose Ghost'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleMatchEndToStart}
                    disabled={sortedKeyframes.length === 0}
                    className="px-2.5 py-1 rounded-xl bg-[#2BB673]/20 border-2 border-[#2BB673]/45 text-[#15803D] dark:text-[#6EE7B7] hover:bg-[#2BB673]/30 font-bold whitespace-nowrap disabled:opacity-40 transition-colors"
                  >
                    Match End to Start
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* BOTTOM CHAINED LOGIC TIMELINE DOCK */}
      {studioMode === 'chain' && boneNames.length > 0 && chainSteps.length > 0 && (
        <section className={`shrink-0 mx-2.5 mb-2.5 sm:mx-3 rounded-2xl ${EMBOSSED_PANEL_CLASS} px-4 py-3 space-y-2.5`}>
          <div className="flex flex-nowrap items-center justify-between gap-2 overflow-x-auto maker-scroll pb-0.5">
            <div className="flex flex-nowrap items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setChainPlaying((p) => !p)}
                className={`min-w-[116px] px-3 py-1.5 rounded-xl text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 ${EMBOSSED_TAB_BASE} ${
                  chainPlaying
                    ? `${EMBOSSED_TAB_YELLOW} normal-case`
                    : EMBOSSED_TAB_GREEN
                }`}
              >
                {chainPlaying ? <Pause size={13} /> : <Play size={13} />}
                <span>{chainPlaying ? 'Pause Chain' : 'Play Chain'}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setChainCursor({
                    activeIndex:
                      (safeChainActiveIndex - 1 + chainSteps.length) % chainSteps.length,
                    stepElapsed: 0,
                  })
                }
                title="Jump to previous move step"
                className="px-2 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#1B2F23] border-2 border-[#365B43] hover:bg-[#E4EFE2] dark:hover:bg-[#243C2E] text-[#17281E] dark:text-[#DCE8DC] text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap transition-colors"
              >
                <ChevronLeft size={13} />
                <span>Prev Step</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setChainCursor({
                    activeIndex: (safeChainActiveIndex + 1) % chainSteps.length,
                    stepElapsed: 0,
                  })
                }
                title="Jump to next move step"
                className="px-2 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#1B2F23] border-2 border-[#365B43] hover:bg-[#E4EFE2] dark:hover:bg-[#243C2E] text-[#17281E] dark:text-[#DCE8DC] text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap transition-colors"
              >
                <span>Next Step</span>
                <ChevronRight size={13} />
              </button>

              {activeChainStep && (
                <button
                  type="button"
                  onClick={() =>
                    setChainCursor({
                      activeIndex: safeChainActiveIndex,
                      stepElapsed: Math.max(0, activeChainStep.durationSec - 0.4),
                    })
                  }
                  title="Jump right before the outgoing transition seam"
                  className="px-2.5 py-1.5 rounded-xl bg-[#06B6D4]/15 border-2 border-[#06B6D4]/40 text-[#0891B2] dark:text-[#67E8F9] hover:bg-[#06B6D4]/25 text-xs font-bold whitespace-nowrap transition-colors"
                >
                  Jump to Seam
                </button>
              )}
            </div>

            <div className="flex flex-nowrap items-center gap-2 text-xs shrink-0">
              <label className="inline-flex items-center gap-1 font-bold text-[#3C5C47] dark:text-[#A4BFA9] whitespace-nowrap">
                <span>Speed</span>
                <select
                  value={chainSpeed}
                  onChange={(e) => setChainSpeed(Number(e.target.value))}
                  aria-label="Logic chain playback speed"
                  className="px-1.5 py-1 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-[#17281E] dark:text-[#EFE9DB] font-mono text-xs font-bold tabular-nums cursor-pointer focus:outline-none"
                >
                  {TIMELINE_SPEED_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value} className="bg-white dark:bg-[#15251B]">
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <span className="min-w-[148px] text-right font-mono text-[11px] tabular-nums text-[#3C5C47] dark:text-[#A4BFA9] whitespace-nowrap shrink-0">
                {chainTotalElapsed.toFixed(2)}s / {chainTotalDuration.toFixed(1)}s · Step{' '}
                {safeChainActiveIndex + 1}/{chainSteps.length}
              </span>
            </div>
          </div>

          {/* Multi-segment Proportional Chain Track with Crossfade Seam Markers */}
          <div
            ref={chainTrackRef}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.max(
                0,
                Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width))
              );
              scrubChainToTotalSec(ratio * chainTotalDuration);
            }}
            onPointerMove={(e) => {
              if (e.buttons !== 1) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.max(
                0,
                Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width))
              );
              scrubChainToTotalSec(ratio * chainTotalDuration);
            }}
            className="relative h-12 rounded-xl bg-[#D1E2CE] dark:bg-[#0B1710] border-2 border-[#365B43] cursor-ew-resize select-none touch-none overflow-hidden flex"
          >
            {chainSteps.map((step, idx) => {
              const widthPct = (Math.max(0.4, step.durationSec) / chainTotalDuration) * 100;
              const isCur = idx === safeChainActiveIndex;
              const prevStep =
                chainSteps.length > 1
                  ? chainSteps[(idx - 1 + chainSteps.length) % chainSteps.length]
                  : null;
              const blendInSec =
                prevStep && prevStep.transitionBlendSec > 0.02
                  ? Math.min(prevStep.transitionBlendSec, step.durationSec * 0.7)
                  : 0;
              const blendInPct =
                blendInSec > 0 ? Math.min(100, (blendInSec / step.durationSec) * 100) : 0;
              return (
                <div
                  key={step.id}
                  style={{ width: `${widthPct}%` }}
                  className={`relative h-full border-r border-[#365B43]/70 flex items-center px-2 overflow-hidden ${
                    isCur
                      ? 'bg-[#F3C454]/25 text-[#17281E] dark:text-[#EFE9DB]'
                      : 'bg-transparent text-[#3C5C47] dark:text-[#A4BFA9]'
                  }`}
                >
                  {blendInPct > 0 && (
                    <div
                      style={{ width: `${blendInPct}%` }}
                      title={`Incoming crossfade blend: ${blendInSec.toFixed(2)}s`}
                      className="absolute left-0 top-0 bottom-0 bg-[#06B6D4]/28 border-r border-dashed border-[#06B6D4]/70 pointer-events-none"
                    />
                  )}
                  <div className="relative z-10 min-w-0 flex items-center gap-1 text-[11px] font-bold truncate pointer-events-none">
                    <span className="px-1 py-0.5 rounded bg-black/15 dark:bg-white/15 text-[9px] font-black shrink-0">
                      {idx + 1}
                    </span>
                    <span className="truncate">{step.label}</span>
                    {step.waveOverlay && (
                      <span className="px-1 py-0.5 rounded bg-[#2BB673]/25 text-[#15803D] dark:text-[#6EE7B7] text-[9px] font-extrabold shrink-0">
                        Wave
                      </span>
                    )}
                  </div>
                </div>
              );
            })}

            {/* Playhead needle */}
            <div
              style={{
                left: `${Math.min(100, (chainTotalElapsed / chainTotalDuration) * 100)}%`,
              }}
              className="absolute top-0 bottom-0 w-0.5 bg-[#F3C454] -translate-x-1/2 pointer-events-none z-20"
            >
              <div className="w-3 h-3 rounded-full bg-[#F3C454] border border-[#171C18] -translate-x-[5px] -translate-y-0.5" />
            </div>
          </div>
        </section>
      )}
        </>
      )}

      {assignModalOpen && selectedActor && (
        <MotionAssignModal
          preset={draft}
          availablePresets={savedPresets}
          initialSlot={assignModalInitialSlot ?? undefined}
          target={selectedActor.target}
          category={selectedActor.category}
          archetype={activeArchetype}
          boneNames={boneNames}
          project={store.currentProject}
          currentLevel={store.currentLevel}
          customAsset={selectedAsset}
          onUpdatePreset={(next) => {
            setDraft(next);
            const sampled = sampleMotionPresetToPose(next, playhead);
            setWorkingBones(sampled.bones);
            setWorkingHipsY(sampled.hipsOffsetY);
            setWorkingHandPoses(sampled.handPoses ? { ...sampled.handPoses } : {});
          }}
          onAssign={async ({ preset, slot, scope, entityId }) => {
            const normalizedPreset = preset.slot === slot ? preset : { ...preset, slot };
            await store.assignMotionPresetToScope({
              preset: normalizedPreset,
              slot,
              scope,
              target: selectedActor.target,
              entityId,
              blueprint: resolvedActorLibrary.monsterBlueprint,
              customAssetMeta: selectedAsset ?? undefined,
            });
            if (normalizedPreset.id !== draft.id) {
              handleLoadPreset(normalizedPreset);
              setIsPlaying(normalizedPreset.keyframes.length >= 2);
            } else {
              setDraft((prev) => (prev.slot === slot ? prev : { ...prev, slot }));
            }
            flashToast(`Assigned "${normalizedPreset.name}" to ${slot}`);
          }}
          onRestoreDefault={async ({ slot, scope, entityId }) => {
            await store.restoreDefaultMotionSlot({
              slot,
              scope,
              target: selectedActor.target,
              entityId,
              customAssetMeta: selectedAsset ?? undefined,
            });
            handleRevealPremadeSlot(slot, false);
            flashToast(`Restored built-in default for ${slot}`);
          }}
          onClose={() => {
            setAssignModalOpen(false);
            setAssignModalInitialSlot(null);
          }}
        />
      )}
      {motionBrowserOpen && selectedActor && (
        <MotionBrowserPanel
          projectName={store.currentProject?.name ?? 'World'}
          customLibrary={store.currentProject?.customMotionLibrary ?? []}
          savedSequences={store.currentProject?.motionSequences ?? []}
          builtInChains={BUILT_IN_LOGIC_CHAINS}
          activePresetId={savedPresetId}
          activeSlot={draft.slot}
          onPreviewPreset={(preset) => {
            if (preset.id.startsWith('builtin_browser_')) {
              handleRevealPremadeSlot(preset.slot, true);
            } else {
              handleLoadPreset(preset);
              setIsPlaying(preset.keyframes.length >= 2);
            }
          }}
          onAssignPreset={(preset) => {
            if (preset.id.startsWith('builtin_browser_')) {
              handleRevealPremadeSlot(preset.slot, false);
            } else {
              handleLoadPreset(preset);
            }
            setAssignModalInitialSlot(preset.slot);
            setAssignModalOpen(true);
          }}
          onAddPresetToChain={handleAddPresetToChain}
          onDeletePreset={(presetId) => {
            void store.deleteUniversalMotionPreset(
              presetId,
              selectedActor.target,
              selectedAsset ?? undefined
            );
            if (savedPresetId === presetId) setSavedPresetId(null);
            flashToast('Deleted motion from library');
          }}
          onUpdatePresetMeta={(presetId, patch) => {
            store.updateMotionPresetMeta(presetId, patch);
            if (savedPresetId === presetId) {
              setDraft((prev) => ({ ...prev, ...patch }));
            }
          }}
          onDecategorizeAllMixamo={() => {
            const count = store.decategorizeAllMixamoMotions();
            flashToast(
              count > 0
                ? `Moved ${count} Mixamo motion${count === 1 ? '' : 's'} to Uncategorized`
                : 'All Mixamo motions are already in Uncategorized'
            );
          }}
          onLoadSequence={handleLoadChainPreset}
          onDeleteSequence={(seqId) => {
            store.deleteMotionSequence(seqId);
            flashToast('Deleted saved sequence');
          }}
          onOpenBulkImport={() => {
            setMotionBrowserOpen(false);
            setMixamoInitialSlot(null);
            setMixamoInitialMode('bulk');
            setMixamoModalOpen(true);
          }}
          onImportMotionPack={(presets, sequences, summary) => {
            store.importMotionPresetsBulk(presets, sequences);
            flashToast(summary);
          }}
          onClose={() => setMotionBrowserOpen(false)}
        />
      )}
      {mixamoModalOpen && selectedActor && (
        <MixamoImportModal
          actorLabel={selectedActor.label}
          targetCategory={selectedActor.category}
          targetArchetype={activeArchetype}
          targetRig={stageRig}
          targetBoneNames={boneNames}
          targetHipsHeightRef={runtimeInfo?.hipsHeightRef ?? 0.82}
          selectedAsset={selectedAsset}
          cachedInfo={cachedInfo}
          initialMode={mixamoInitialMode}
          initialSlot={mixamoInitialSlot}
          onImportPreset={handleLoadMixamoPreset}
          onImportAndAssignPreset={(preset, summary) => {
            handleLoadMixamoPreset(preset, summary);
            setAssignModalInitialSlot(mixamoInitialSlot ?? preset.slot);
            setAssignModalOpen(true);
          }}
          onImportBulkLibrary={(presets, sequences, summary, assignScope) => {
            store.importMotionPresetsBulk(
              presets,
              sequences,
              assignScope && assignScope !== 'none'
                ? { scope: assignScope, customAssetMeta: selectedAsset ?? undefined }
                : undefined
            );
            flashToast(summary ?? `Imported ${presets.length} motions into library`);
            setMotionBrowserOpen(true);
          }}
          onClose={() => {
            setMixamoModalOpen(false);
            setMixamoInitialSlot(null);
          }}
        />
      )}
    </div>
  );
};

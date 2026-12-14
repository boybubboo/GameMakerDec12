import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  Bone,
  Check,
  ChevronDown,
  Dices,
  Eye,
  Layers,
  Paintbrush,
  PawPrint,
  Pencil,
  Play,
  Plus,
  Redo2,
  Save,
  Skull,
  Sparkles,
  Undo2,
  X,
} from 'lucide-react';
import {
  EMBOSSED_PANEL_CLASS,
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARKER,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../world/DrawnWorldIcons';
import { CreatureSketchModal } from './CreatureSketchModal';
import { VertexPaintInspector } from '../world/VertexPaintInspector';
import {
  requestOpenContextualAiModal,
  useRegisterStudioAiBridge,
} from '../../ai/studioBridge';
import { sanitizeMonsterResult } from '../../ai/aiAppliers';
import { CreatureSilhouettePicker } from './CreatureSilhouettePicker';
import {
  applyPbrTextureToObject3D,
  CreatureTextureModal,
  type CreatureTextureSettings,
} from './CreatureTextureModal';
import type { MakerStore } from '../../store/useMakerStore';
import type {
  BaddieWindupClueStyle,
  CharacterBeakStyle,
  CharacterBellyPatchShape,
  CharacterEyePupilStyle,
  CharacterFurDensityStamp,
  CharacterMaterialFinish,
  CharacterSurfaceCoatMode,
  CreatureExpressionMood,
  MonsterAbilityId,
  MonsterAttackType,
  MonsterBlueprint,
  MonsterEarStyle,
  MonsterHeadStyle,
  MonsterHornStyle,
  MonsterLegPairConfig,
  MonsterNoseStyle,
  MonsterPartKey,
  MonsterPawStyle,
  MonsterRole,
  MonsterSegmentProfile,
  MonsterSpikeStyle,
  MonsterTailStyle,
  MonsterTeethStyle,
  MonsterWingStyle,
  VertexPaintStroke,
} from '../../types/maker';
import { WINDUP_CLUE_OPTIONS } from '../../data/baddieActionLibrary';
import {
  createMakerRenderer,
  detectSoftwareGl,
  disposeObject3D,
  initMakerRenderer,
  setupSceneEnvironment,
} from '../../three/islandScene';
import { isWebGPUFallbackAdapter } from '../../three/rendering/webglUtils';
import {
  animateQuadrupedMonster,
  buildQuadrupedMonsterMesh,
  createDefaultMonsterBlueprint,
  createRandomMonsterBlueprint,
  MONSTER_PRESETS,
  resolveMonsterBlueprint,
  type QuadrupedAnimState,
  type QuadrupedMonsterRig,
  type ResolvedMonsterBlueprint,
} from '../../three/quadrupedMonsterBuilder';
import {
  MONSTER_ABILITY_BY_ID,
  MONSTER_ABILITY_CATALOG,
  MONSTER_ATTACK_BY_ID,
  MONSTER_ATTACK_CATALOG,
  MonsterAttackVfxController,
} from '../../three/rendering/monsterAttackVfx';
import {
  createMonsterSegmentOverlay,
  type MonsterSegmentOverlayController,
} from '../../three/characters/monsterSegmentOverlay';
import {
  applyVertexPaintStrokesToObject,
  generateOrganicDappleStroke,
  prepareObjectForVertexPainting,
  resetObjectVertexPaint,
  type VertexPaintBrushSettings,
} from '../../three/rendering/vertexPainter';
import { MakerVertexPaintSession } from '../../three/rendering/vertexPaintViewportHelper';
import {
  applyFurDensityHeatmapPreview,
  clearFurDensityHeatmapPreview,
  MakerFurDensityPaintSession,
  type FurDensityBrushSettings,
} from '../../three/rendering/furDensityPainter';
import { AudioEngine } from '../../utils/audio/audio';

export interface MonsterBuilderModalProps {
  store: MakerStore;
  initialBlueprint?: MonsterBlueprint | null;
  editingEntityId?: string | null;
  onClose: () => void;
}

type PreviewAction = 'idle' | 'walk' | 'run' | 'fly' | 'primaryAttack' | 'secondaryAttack' | 'celebrate';
type CameraPreset = 'fullBody' | 'head' | 'side' | 'back';

const BODY_PART_GROUPS: {
  group: string;
  items: { key: MonsterPartKey; label: string }[];
}[] = [
  {
    group: 'Core Torso',
    items: [
      { key: 'chest', label: 'Chest & Shoulders' },
      { key: 'torso', label: 'Mid Torso & Spine' },
      { key: 'hips', label: 'Hips & Haunches' },
      { key: 'belly', label: 'Belly Underplate' },
    ],
  },
  {
    group: 'Head & Face',
    items: [
      { key: 'neck', label: 'Neck(s) & Spread' },
      { key: 'head', label: 'Head, Cheeks & Tilt' },
      { key: 'headCrown', label: 'Head Crown Dome' },
      { key: 'headJaw', label: 'Lower Jaw Segment' },
      { key: 'muzzle', label: 'Snout & Muzzle' },
      { key: 'beak', label: 'Sculpted Beak' },
      { key: 'nose', label: 'Nose & Nostrils' },
      { key: 'mouth', label: 'Mouth & Expressions' },
      { key: 'teeth', label: 'Teeth & Fangs' },
      { key: 'eyes', label: 'Eyes, Pupils & Eyelids' },
      { key: 'eyebrows', label: 'Eyebrows & Moods' },
      { key: 'browRidge', label: 'Supraorbital Brow Ridge' },
      { key: 'ears', label: 'Ears & Frills' },
      { key: 'horns', label: 'Horns & Crests' },
    ],
  },
  {
    group: 'Limbs & Appendages',
    items: [
      { key: 'frontLegs', label: 'Front Legs & Paws' },
      { key: 'rearLegs', label: 'Rear Legs & Paws' },
      { key: 'midLegs', label: 'Middle / Extra Legs' },
      { key: 'wings', label: 'Wings & Flight' },
      { key: 'tail', label: 'Tail & Tip' },
    ],
  },
  {
    group: 'Surface & Combat',
    items: [
      { key: 'spikes', label: 'Dorsal Spikes & Armor' },
      { key: 'coat', label: 'Skin, Fur, Density & Scales' },
      { key: 'paint', label: '3D Paint & Weathering Brush' },
      { key: 'combat', label: 'Special Attacks & Ability' },
    ],
  },
];

const ALL_PART_KEYS: MonsterPartKey[] = BODY_PART_GROUPS.flatMap((g) => g.items.map((i) => i.key));

const BELLY_PATCH_SHAPES: { id: CharacterBellyPatchShape; label: string }[] = [
  { id: 'oval', label: 'Oval' },
  { id: 'chestBib', label: 'Chest Bib' },
  { id: 'teardrop', label: 'Teardrop' },
  { id: 'shield', label: 'Shield' },
  { id: 'hourglass', label: 'Hourglass' },
];

const BEAK_OPTIONS: { id: CharacterBeakStyle; label: string }[] = [
  { id: 'songbird', label: 'Songbird' },
  { id: 'duck', label: 'Duck / Platypus' },
  { id: 'owl', label: 'Owl Hook' },
  { id: 'eagleHawk', label: 'Eagle / Griffin' },
  { id: 'storkCrane', label: 'Stork / Crane' },
  { id: 'pelican', label: 'Pelican Pouch' },
];

const HEAD_OPTIONS: { id: MonsterHeadStyle; label: string }[] = [
  { id: 'wolf', label: 'Wolf / Fox' },
  { id: 'dragon', label: 'Dragon' },
  { id: 'demon', label: 'Horned Beast' },
  { id: 'dino', label: 'Dino' },
  { id: 'fluffy', label: 'Bear / Fluffy' },
  { id: 'spider', label: 'Spider' },
];

const HORN_OPTIONS: { id: MonsterHornStyle; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'twinHorns', label: 'Twin Horns' },
  { id: 'ramCurl', label: 'Ram Curl' },
  { id: 'stagAntlers', label: 'Stag Antlers' },
  { id: 'crownSpikes', label: 'Crown Spikes' },
  { id: 'rhinoHorn', label: 'Rhino Horn' },
  { id: 'unicorn', label: 'Unicorn Spire' },
  { id: 'devilSweep', label: 'Devil Sweep' },
  { id: 'crystalCrown', label: 'Crystal Crown' },
];

const EAR_OPTIONS: { id: MonsterEarStyle; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'wolfPerk', label: 'Wolf Perk' },
  { id: 'foxTall', label: 'Fox Tall' },
  { id: 'bearRound', label: 'Bear Round' },
  { id: 'floppy', label: 'Floppy Hound' },
  { id: 'batFin', label: 'Bat Fin' },
  { id: 'frill', label: 'Dragon Frill' },
];

const WING_OPTIONS: { id: MonsterWingStyle; label: string }[] = [
  { id: 'none', label: 'No Wings' },
  { id: 'dragonBat', label: 'Dragon / Bat' },
  { id: 'feathered', label: 'Feathered' },
  { id: 'fairyInsect', label: 'Fairy / Insect' },
  { id: 'wyvern', label: 'Wyvern Leather' },
  { id: 'elementalEnergy', label: 'Elemental Energy' },
];

const TAIL_OPTIONS: { id: MonsterTailStyle; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'bushy', label: 'Bushy Plume' },
  { id: 'dragonSpiked', label: 'Dragon Taper' },
  { id: 'club', label: 'Club Mace' },
  { id: 'stinger', label: 'Scorpion Stinger' },
  { id: 'shortStub', label: 'Short Stub' },
  { id: 'whip', label: 'Long Whip' },
  { id: 'bladeFin', label: 'Blade Fin' },
  { id: 'twinFork', label: 'Twin Fork' },
];

const PAW_OPTIONS: { id: MonsterPawStyle; label: string }[] = [
  { id: 'paw', label: 'Rounded Paw' },
  { id: 'claw', label: 'Sharp Claws' },
  { id: 'talon', label: 'Raptor Talons' },
  { id: 'hoof', label: 'Hooves' },
  { id: 'arachnid', label: 'Arachnid Tip' },
  { id: 'stump', label: 'Clay Stump' },
];

const SPIKE_OPTIONS: { id: MonsterSpikeStyle; label: string }[] = [
  { id: 'boneSpikes', label: 'Bone Spikes' },
  { id: 'dorsalFins', label: 'Dorsal Fins' },
  { id: 'crystalSpines', label: 'Crystal Spines' },
  { id: 'armoredPlates', label: 'Armor Plates' },
  { id: 'maneTufts', label: 'Mane Tufts' },
];

const EXPRESSION_MOOD_OPTIONS: { id: CreatureExpressionMood; label: string }[] = [
  { id: 'closed', label: 'Closed' },
  { id: 'open', label: 'Open' },
  { id: 'angry', label: 'Angry' },
  { id: 'happy', label: 'Happy' },
  { id: 'shy', label: 'Shy' },
];

const TEETH_OPTIONS: { id: MonsterTeethStyle; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'strips', label: 'Flat Strips' },
  { id: 'canine', label: 'Fangs' },
  { id: 'stripsAndCanine', label: 'Strips + Fangs' },
  { id: 'buck', label: 'Buck Teeth' },
];

const NOSE_OPTIONS: { id: MonsterNoseStyle; label: string }[] = [
  { id: 'round', label: 'Round Button' },
  { id: 'oval', label: 'Oval Pad' },
  { id: 'triangle', label: 'Soft Triangle' },
  { id: 'snoutPad', label: 'Pig / Snout Pad' },
  { id: 'nostrilsOnly', label: 'Nostrils Only' },
  { id: 'none', label: 'None' },
];

const COAT_OPTIONS: { id: CharacterSurfaceCoatMode; label: string }[] = [
  { id: 'none', label: 'Smooth Clay' },
  { id: 'furFine', label: 'Fine Velvet Fur' },
  { id: 'furShort', label: 'Short Sleek Fur' },
  { id: 'furLong', label: 'Long Shaggy Fur' },
  { id: 'furThickBear', label: 'Plush Bear Fur' },
  { id: 'furClumped', label: 'Clumped Beast Tufts' },
  { id: 'feathersAvian', label: 'Avian Feathers' },
  { id: 'feathersPlush', label: 'Plush Downy Feathers' },
  { id: 'scalesFish', label: 'Fish Scales' },
  { id: 'scalesDragon', label: 'Dragon Scales' },
  { id: 'scalesHex', label: 'Hex Armor' },
];

const PUPIL_OPTIONS: { id: CharacterEyePupilStyle; label: string }[] = [
  { id: 'round', label: 'Round' },
  { id: 'catSlit', label: 'Dragon Slit' },
  { id: 'oval', label: 'Vertical Oval' },
  { id: 'starry', label: 'Starry' },
  { id: 'glow', label: 'Glowing Void' },
];

const FINISH_OPTIONS: { id: CharacterMaterialFinish; label: string }[] = [
  { id: 'clay', label: 'Matte Clay' },
  { id: 'toonSatin', label: 'Toon Satin' },
  { id: 'glossySlime', label: 'Glossy Slime' },
  { id: 'velvetCreature', label: 'Velvet Fur' },
];

const ROLE_OPTIONS: { id: MonsterRole; label: string; desc: string }[] = [
  { id: 'baddie', label: 'Monster Foe', desc: 'Patrols, chases & battles hero' },
  { id: 'npc', label: 'Friendly Critter', desc: 'Wanders peacefully & talks' },
  { id: 'buddy', label: 'Buddy Companion', desc: 'Joins & follows the hero' },
];

const COLOR_SWATCHES = [
  '#B91C1C', '#D95F28', '#F59E0B', '#10B981', '#0F766E',
  '#2563EB', '#7C3AED', '#EC4899', '#6D442B', '#6B7280', '#1F2937', '#F3F4F6',
];

function ProfileCurvePreview({ profile }: { profile: Pick<MonsterSegmentProfile, 'startRadius' | 'midRadius' | 'endRadius' | 'curvature' | 'color'> }) {
  const maxR = Math.max(0.06, profile.startRadius, profile.midRadius, profile.endRadius) * 1.18;
  const toY = (r: number, sign: number) => 24 + sign * THREE.MathUtils.clamp((r / maxR) * 18, 2, 20);
  const bow = profile.curvature * 5;
  const top = `M 14 ${toY(profile.startRadius, -1).toFixed(1)} Q 50 ${(toY(profile.midRadius, -1) - bow).toFixed(1)} 86 ${toY(profile.endRadius, -1).toFixed(1)}`;
  const bot = `L 86 ${toY(profile.endRadius, 1).toFixed(1)} Q 50 ${(toY(profile.midRadius, 1) + bow).toFixed(1)} 14 ${toY(profile.startRadius, 1).toFixed(1)} Z`;

  return (
    <div className="flex items-center gap-3 rounded-xl border-2 border-[#365B43] bg-[#D1E2CE] dark:bg-[#0F1C14] px-2.5 py-1.5">
      <svg viewBox="0 0 100 48" className="h-10 w-24 shrink-0">
        <path d={`${top} ${bot}`} fill={profile.color || '#2BB673'} fillOpacity={0.32} stroke={profile.color || '#F3C454'} strokeWidth={1.6} />
        <line x1={14} y1={24} x2={86} y2={24} stroke="currentColor" strokeOpacity={0.22} strokeDasharray="3 2" />
        <circle cx={14} cy={24} r={2.2} fill="#2BB673" />
        <circle cx={50} cy={24} r={2.2} fill="#F3C454" />
        <circle cx={86} cy={24} r={2.2} fill="#4ADE80" />
      </svg>
      <div className="flex flex-1 flex-col gap-0.5 text-[10px] text-[#3C5C47] dark:text-[#9CB8A5] tabular-nums">
        <div className="flex justify-between">
          <span>Start R</span>
          <span className="font-mono font-bold text-slate-900 dark:text-[#F7F3E9]">{profile.startRadius.toFixed(2)}m</span>
        </div>
        <div className="flex justify-between">
          <span>Mid R</span>
          <span className="font-mono font-bold text-slate-900 dark:text-[#F7F3E9]">{profile.midRadius.toFixed(2)}m</span>
        </div>
        <div className="flex justify-between">
          <span>End R</span>
          <span className="font-mono font-bold text-slate-900 dark:text-[#F7F3E9]">{profile.endRadius.toFixed(2)}m</span>
        </div>
      </div>
    </div>
  );
}

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  decimals?: number;
  onChange: (v: number) => void;
  onDragStart?: () => void;
  onDragEnd?: () => void;
}

const SliderRow: React.FC<SliderRowProps> = ({
  label,
  value,
  min,
  max,
  step,
  unit = '',
  decimals = 2,
  onChange,
  onDragStart,
  onDragEnd,
}) => (
  <label className="block space-y-1">
    <div className="flex items-center justify-between text-[11px] font-bold">
      <span className="text-[#3C5C47] dark:text-[#CBE0D2]">{label}</span>
      <span className="font-mono text-[10.5px] font-bold text-slate-900 dark:text-[#F7F3E9] tabular-nums">
        {value.toFixed(decimals)}
        {unit}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={THREE.MathUtils.clamp(value, min, max)}
      onPointerDown={onDragStart}
      onPointerUp={onDragEnd}
      onPointerCancel={onDragEnd}
      onBlur={onDragEnd}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="w-full h-1.5 accent-[#F3C454] cursor-pointer"
    />
  </label>
);

const ColorField: React.FC<{
  label: string;
  value: string;
  onChange: (hex: string) => void;
}> = ({ label, value, onChange }) => (
  <div className="flex items-center justify-between gap-2 rounded-xl border-2 border-[#365B43] bg-[#D1E2CE] dark:bg-[#0F1C14] px-2.5 py-1.5">
    <span className="text-[11px] font-bold text-[#3C5C47] dark:text-[#CBE0D2]">{label}</span>
    <div className="flex items-center gap-1.5">
      <div className="flex items-center gap-1">
        {COLOR_SWATCHES.slice(0, 6).map((sw) => (
          <button
            key={sw}
            type="button"
            onClick={() => onChange(sw)}
            title={sw}
            className={`w-3.5 h-3.5 rounded-full border transition-transform ${
              value.toLowerCase() === sw.toLowerCase()
                ? 'border-white scale-110 ring-2 ring-[#F3C454]'
                : 'border-black/25 hover:scale-110'
            }`}
            style={{ backgroundColor: sw }}
          />
        ))}
      </div>
      <input
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-6 h-5 rounded border border-[#365B43] bg-transparent cursor-pointer"
      />
    </div>
  </div>
);

export const MonsterBuilderModal: React.FC<MonsterBuilderModalProps> = ({
  store,
  initialBlueprint,
  editingEntityId,
  onClose,
}) => {
  const [bp, setBp] = useState<ResolvedMonsterBlueprint>(() =>
    resolveMonsterBlueprint(
      initialBlueprint ? { ...initialBlueprint } : createDefaultMonsterBlueprint('twin_dragon')
    )
  );
  const [undoStack, setUndoStack] = useState<ResolvedMonsterBlueprint[]>([]);
  const [redoStack, setRedoStack] = useState<ResolvedMonsterBlueprint[]>([]);
  const [activePart, setActivePart] = useState<MonsterPartKey>('chest');
  const [legSubTab, setLegSubTab] = useState<'placement' | 'upper' | 'lower' | 'paws'>('placement');
  const [previewAction, setPreviewAction] = useState<PreviewAction>(() =>
    initialBlueprint?.canFly ? 'fly' : 'idle'
  );
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [showPartHighlights, setShowPartHighlights] = useState(true);
  const [crispResMode, setCrispResMode] = useState(true);
  const [showingSketchModal, setShowingSketchModal] = useState(false);
  const [showActionsMenu, setShowActionsMenu] = useState(false);
  const [showViewPopover, setShowViewPopover] = useState(false);
  const [activeCameraPreset, setActiveCameraPreset] = useState<CameraPreset>('fullBody');
  const [isSliderActive, setIsSliderActive] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [oneShotAttack, setOneShotAttack] = useState<{
    attack: MonsterAttackType;
    startedAt: number;
  } | null>(null);

  const [paintStrokes, setPaintStrokes] = useState<VertexPaintStroke[]>(
    () => initialBlueprint?.vertexPaintStrokes ?? []
  );
  const [paintRedoStack, setPaintRedoStack] = useState<VertexPaintStroke[]>([]);
  const [textureModalOpen, setTextureModalOpen] = useState(false);
  const [wingSubPart, setWingSubPart] = useState<'membrane' | 'bone' | 'tip'>('membrane');
  const [textureSettings, setTextureSettings] = useState<CreatureTextureSettings>(() => ({
    color: bp.bodyColor || '#B57B4C',
    customColorDataUrl: null,
    roughness: 0.88,
    metalness: 0.0,
    emissiveGlow: 0.0,
    bumpPreset: 'smooth',
    bumpDepth: 0.032,
    customBumpDataUrl: null,
  }));
  const textureSettingsRef = useRef(textureSettings);
  textureSettingsRef.current = textureSettings;
  const textureDirtyRef = useRef(false);

  // Apply live PBR texture overrides (Matte-Gloss, Metallic, Glow, Seamless Bump & Color Maps) to the 3D creature mesh
  useEffect(() => {
    if (!textureDirtyRef.current) return;
    applyPbrTextureToObject3D(studioRef.current?.holder, textureSettings);
  }, [textureSettings]);
  const [paintTool, setPaintTool] = useState<'paint' | 'orbit'>('paint');
  const [paintBrush, setPaintBrush] = useState<VertexPaintBrushSettings>({
    radius: 0.24,
    opacity: 0.72,
    softness: 0.7,
    mode: 'paint',
    target: 'all',
    color: '#D95F28',
    hueShift: 0,
    saturationShift: 0,
    valueShift: 0,
    hueJitter: 14,
    degradeForm: 'cracked',
    degradeChipDepth: 0.45,
  });

  const [densityPaintActive, setDensityPaintActive] = useState(false);
  const [densityPaintTool, setDensityPaintTool] = useState<'paint' | 'orbit'>('paint');
  const [densityHeatmapVisible, setDensityHeatmapVisible] = useState(true);
  const [densityBrush, setDensityBrush] = useState<FurDensityBrushSettings>({
    mode: 'add',
    radius: 0.16,
    strength: 0.75,
    mirrorX: true,
  });
  const [densityRedoStack, setDensityRedoStack] = useState<CharacterFurDensityStamp[]>([]);
  const [spaceOrbiting, setSpaceOrbiting] = useState(false);

  const isFurCoatMode =
    bp.surfaceCoat.mode.startsWith('fur') || bp.surfaceCoat.mode.startsWith('feathers');
  const isDensityBrushActive =
    activePart === 'coat' &&
    isFurCoatMode &&
    densityPaintActive &&
    densityPaintTool === 'paint';

  const paintStrokesRef = useRef(paintStrokes);
  paintStrokesRef.current = paintStrokes;

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const studioRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: WebGPURenderer;
    controls: OrbitControls;
    holder: THREE.Group;
    rig: QuadrupedMonsterRig | null;
    skeletonHelper: THREE.SkeletonHelper | null;
    segmentOverlay: MonsterSegmentOverlayController | null;
    vfx: MonsterAttackVfxController;
    paintSession: MakerVertexPaintSession;
    furDensitySession: MakerFurDensityPaintSession;
    paintableMeshes: THREE.Mesh[];
    densityPaintMeshes: THREE.Mesh[];
    cameraFocusAnim: { targetPos: THREE.Vector3; targetLook: THREE.Vector3 } | null;
  } | null>(null);

  const initialCamAppliedRef = useRef(false);

  const latestRef = useRef({
    action: previewAction,
    showSkeleton,
    showPartHighlights,
    activePart,
    oneShotAttack,
    primaryAttack: bp.primaryAttack,
    secondaryAttack: bp.secondaryAttack,
    mouthMood: bp.mouth.mood,
    eyebrowMood: bp.eyebrows.mood,
    windupClueStyle: bp.baddieAI?.windupClueStyle,
    paintTool,
    paintBrush,
    isDensityBrushActive,
    densityPaintActive,
    densityHeatmapVisible,
    densityBrush,
    furDensityStrokes: bp.surfaceCoat.furDensityStrokes ?? [],
    spaceOrbiting,
  });
  latestRef.current = {
    action: previewAction,
    showSkeleton,
    showPartHighlights,
    activePart,
    oneShotAttack,
    primaryAttack: bp.primaryAttack,
    secondaryAttack: bp.secondaryAttack,
    mouthMood: bp.mouth.mood,
    eyebrowMood: bp.eyebrows.mood,
    windupClueStyle: bp.baddieAI?.windupClueStyle,
    paintTool,
    paintBrush,
    isDensityBrushActive,
    densityPaintActive,
    densityHeatmapVisible,
    densityBrush,
    furDensityStrokes: bp.surfaceCoat.furDensityStrokes ?? [],
    spaceOrbiting,
  };

  const pushHistoryUpdate = useCallback(
    (updater: (prev: ResolvedMonsterBlueprint) => MonsterBlueprint, recordUndo = true) => {
      setBp((prev) => {
        const next = resolveMonsterBlueprint(updater(prev));
        if (recordUndo) {
          setUndoStack((u) => [...u.slice(-24), prev]);
          setRedoStack([]);
        }
        return next;
      });
    },
    []
  );

  const patchBp = useCallback(
    (patch: Partial<MonsterBlueprint>, recordUndo = false) => {
      pushHistoryUpdate((prev) => ({ ...prev, ...patch }), recordUndo);
    },
    [pushHistoryUpdate]
  );

  const handleUndo = () => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setRedoStack((r) => [bp, ...r.slice(0, 24)]);
      setBp(last);
      setPaintStrokes(last.vertexPaintStrokes ?? []);
      setPaintRedoStack([]);
      return prev.slice(0, -1);
    });
  };

  const handleRedo = () => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[0];
      setUndoStack((u) => [...u, bp]);
      setBp(next);
      setPaintStrokes(next.vertexPaintStrokes ?? []);
      setPaintRedoStack([]);
      return prev.slice(1);
    });
  };

  const playMoveSound = (attack: MonsterAttackType) => {
    if (attack === 'waterJet') AudioEngine.playSound('splash');
    else if (attack === 'electricShock' || attack === 'solarBeam') AudioEngine.playSound('sparkle');
    else if (attack === 'groundPound' || attack === 'tailSmash') AudioEngine.playSound('hit');
    else AudioEngine.playSound('whoosh');
  };

  const triggerTestAttack = (which: 'primary' | 'secondary') => {
    const attack = which === 'primary' ? bp.primaryAttack : bp.secondaryAttack;
    playMoveSound(attack);
    setOneShotAttack({ attack, startedAt: performance.now() });
    setPreviewAction(which === 'primary' ? 'primaryAttack' : 'secondaryAttack');
  };

  const setCameraView = (preset: CameraPreset) => {
    const st = studioRef.current;
    if (!st) return;
    const h = Math.max(0.9, (st.rig?.topHeight ?? 1.5) * 0.55);
    const sc = bp.scale;
    const camMap: Record<CameraPreset, { pos: [number, number, number]; look: [number, number, number] }> = {
      fullBody: { pos: [2.6 * sc, 1.5 * sc, 2.9 * sc], look: [0, h * 0.72, 0] },
      head: { pos: [0.95 * sc, h * 1.12, 1.65 * sc], look: [0, h * 0.92, 0.35 * sc] },
      side: { pos: [3.2 * sc, 1.15 * sc, 0.15], look: [0, h * 0.72, 0] },
      back: { pos: [-1.4 * sc, 1.45 * sc, -2.8 * sc], look: [0, h * 0.68, -0.15 * sc] },
    };
    const cfg = camMap[preset];
    st.cameraFocusAnim = {
      targetPos: new THREE.Vector3(...cfg.pos),
      targetLook: new THREE.Vector3(...cfg.look),
    };
  };

  // Sync flying preview if user disables wings/flight
  useEffect(() => {
    if (previewAction === 'fly' && (bp.wingStyle === 'none' || !bp.canFly)) {
      setPreviewAction('idle');
    }
  }, [bp.wingStyle, bp.canFly, previewAction]);

  // Setup Three.js WebGPU / WebGL Studio Stage
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    const isSoftwareGl = detectSoftwareGl();
    const width = Math.max(240, host.clientWidth);
    const height = Math.max(240, host.clientHeight);

    let renderer = createMakerRenderer(isSoftwareGl);
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftwareGl ? 1 : 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    host.innerHTML = '';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0E1A14');
    scene.fog = new THREE.FogExp2('#0E1A14', 0.026);
    let envTex: THREE.Texture | null = null;

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.06, 90);
    camera.position.set(2.7, 1.65, 3.1);

    const hemi = new THREE.HemisphereLight('#F4FBF4', '#1E3326', 0.92);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#FFF6E5', 1.85);
    keyLight.position.set(4.5, 6.8, 4.4);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.4;
    keyLight.shadow.camera.far = 24;
    const d = 3.8;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#A7F3D0', 0.72);
    rimLight.position.set(-4.2, 3.2, -4.4);
    scene.add(rimLight);

    const floorMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(2.4, 2.55, 0.1, 48),
      new THREE.MeshStandardMaterial({ color: '#17291F', roughness: 0.78, metalness: 0.1 })
    );
    floorMesh.position.y = -0.05;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.75, 0.016, 10, 64),
      new THREE.MeshBasicMaterial({ color: '#F3C454', transparent: true, opacity: 0.42 })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.004;
    scene.add(ring);

    const grid = new THREE.GridHelper(8, 16, '#2B4B39', '#182C21');
    grid.position.y = -0.002;
    scene.add(grid);

    const holder = new THREE.Group();
    scene.add(holder);
    const vfx = new MonsterAttackVfxController(scene);

    const createControls = (dom: HTMLElement) => {
      dom.style.touchAction = 'none';
      const c = new OrbitControls(camera, dom);
      c.enableDamping = !isSoftwareGl;
      c.dampingFactor = 0.075;
      c.target.set(0, 0.8, 0);
      c.minDistance = 0.9;
      c.maxDistance = 10.5;
      c.maxPolarAngle = Math.PI * 0.52;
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
      holder,
      rig: null as QuadrupedMonsterRig | null,
      skeletonHelper: null as THREE.SkeletonHelper | null,
      segmentOverlay: null as MonsterSegmentOverlayController | null,
      vfx,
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
      const paintRoot = state.rig?.root;
      if (e.button !== 0 || !paintRoot || cur.spaceOrbiting) return;

      if (cur.activePart === 'paint' && cur.paintTool === 'paint') {
        const started = state.paintSession.handlePointerDown({
          event: e,
          domEl: state.renderer.domElement,
          camera,
          paintRoot,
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
          paintRoot,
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
      const paintRoot = state.rig?.root;
      const isPaintingNow = cur.activePart === 'paint' && cur.paintTool === 'paint' && !cur.spaceOrbiting;
      if (isPaintingNow && paintRoot && !state.paintSession.brushing) {
        state.paintSession.updateHoverCursor({
          event: e,
          domEl: state.renderer.domElement,
          camera,
          paintRoot,
          paintableMeshes: state.paintableMeshes,
          brush: cur.paintBrush,
        });
      } else if (!state.paintSession.brushing) {
        state.paintSession.hideCursor();
      }

      if (
        cur.isDensityBrushActive &&
        !cur.spaceOrbiting &&
        paintRoot &&
        !state.furDensitySession.brushing
      ) {
        state.furDensitySession.updateHoverCursor({
          event: e,
          domEl: state.renderer.domElement,
          camera,
          paintRoot,
          targetMeshes: state.densityPaintMeshes,
          brush: cur.densityBrush,
        });
      } else if (!state.furDensitySession.brushing) {
        state.furDensitySession.hideCursor();
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const cur = latestRef.current;
      const paintRoot = state.rig?.root;
      if (!paintRoot || cur.spaceOrbiting) return;

      if (cur.activePart === 'paint' && cur.paintTool === 'paint') {
        state.paintSession.handlePointerMove({
          event: e,
          domEl: state.renderer.domElement,
          camera,
          paintRoot,
          paintableMeshes: state.paintableMeshes,
          brush: cur.paintBrush,
        });
      } else if (cur.isDensityBrushActive) {
        state.furDensitySession.handlePointerMove({
          event: e,
          domEl: state.renderer.domElement,
          camera,
          paintRoot,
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
          pushHistoryUpdate((prev) => {
            const prevStrokes = prev.surfaceCoat.furDensityStrokes ?? [];
            return {
              ...prev,
              surfaceCoat: {
                ...prev.surfaceCoat,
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

    const handleLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const handleRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleRestored);

    let disposed = false;
    let frameId = 0;
    let lastTime = performance.now();
    let elapsed = 0;
    let walkPhase = 0;
    let prevCycleBucket = -1;

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;

      try {
        const cur = latestRef.current;
        const rig = state.rig;
        if (rig) {
          let qState: QuadrupedAnimState = 'idle';
          let speedNorm = 0;
          let prog = 0;
          let attackForFrame: MonsterAttackType | undefined;

          if (cur.action === 'walk') {
            qState = 'walk';
            walkPhase += dt * 5.2;
            speedNorm = 0.55;
          } else if (cur.action === 'run') {
            qState = 'run';
            walkPhase += dt * 9.5;
            speedNorm = 0.94;
          } else if (cur.action === 'fly') {
            qState = 'fly';
            walkPhase += dt * 4.0;
            speedNorm = 0.6;
          } else if (cur.action === 'celebrate') {
            qState = 'celebrate';
          } else if (cur.action === 'primaryAttack' || cur.action === 'secondaryAttack') {
            const activeMove =
              cur.action === 'primaryAttack' ? cur.primaryAttack : cur.secondaryAttack;
            attackForFrame = activeMove;
            const meta = MONSTER_ATTACK_BY_ID[activeMove] ?? MONSTER_ATTACK_BY_ID.clawSlash;
            const totalCycle = meta.windupDuration + meta.strikeDuration + 0.55;
            const cyclePos = cur.oneShotAttack
              ? ((now - cur.oneShotAttack.startedAt) / 1000) % totalCycle
              : elapsed % totalCycle;
            const cycleBucket = Math.floor(
              (cur.oneShotAttack ? (now - cur.oneShotAttack.startedAt) / 1000 : elapsed) / totalCycle
            );
            if (cycleBucket !== prevCycleBucket) {
              prevCycleBucket = cycleBucket;
            }
            if (cyclePos < meta.windupDuration) {
              qState = 'windup';
              prog = cyclePos / meta.windupDuration;
              state.vfx.emitAttackStep(rig, activeMove, 'windup', prog, dt);
            } else if (cyclePos < meta.windupDuration + meta.strikeDuration) {
              qState = 'strike';
              prog = (cyclePos - meta.windupDuration) / meta.strikeDuration;
              state.vfx.emitAttackStep(rig, activeMove, 'strike', prog, dt);
            } else {
              qState = 'idle';
            }
          }

          const holdRestForPaint =
            cur.activePart === 'paint' ||
            (cur.activePart === 'coat' && cur.densityPaintActive);

          animateQuadrupedMonster(
            rig,
            dt,
            holdRestForPaint ? 0 : elapsed,
            holdRestForPaint ? 0 : walkPhase,
            holdRestForPaint ? 0 : speedNorm,
            holdRestForPaint ? 'idle' : qState,
            holdRestForPaint ? 0 : prog,
            0,
            0,
            0,
            holdRestForPaint ? undefined : attackForFrame,
            cur.mouthMood,
            cur.eyebrowMood,
            0,
            cur.windupClueStyle
          );
        }

        state.vfx.update(dt);

        if (state.skeletonHelper) {
          state.skeletonHelper.visible = cur.showSkeleton;
        }

        if (state.cameraFocusAnim) {
          const alpha = isSoftwareGl ? 1 : 1 - Math.exp(-10 * dt);
          camera.position.lerp(state.cameraFocusAnim.targetPos, alpha);
          state.controls.target.lerp(state.cameraFocusAnim.targetLook, alpha);
          if (
            camera.position.distanceToSquared(state.cameraFocusAnim.targetPos) < 1e-4 &&
            state.controls.target.distanceToSquared(state.cameraFocusAnim.targetLook) < 1e-4
          ) {
            camera.position.copy(state.cameraFocusAnim.targetPos);
            state.controls.target.copy(state.cameraFocusAnim.targetLook);
            state.cameraFocusAnim = null;
          }
        }

        state.controls.update();
        renderer.render(scene, camera);
      } catch {
        // transient render error
      } finally {
        if (!disposed) {
          if (isSoftwareGl) frameId = window.setTimeout(tick, 60);
          else frameId = requestAnimationFrame(tick);
        }
      }
    };

    const switchToWebGLFallback = async (): Promise<boolean> => {
      if (disposed) return false;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      detachCanvasPointerListeners(renderer.domElement);
      renderer.domElement.removeEventListener('webglcontextlost', handleLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleRestored);
      controls.dispose();
      envTex?.dispose();
      envTex = null;
      try {
        renderer.dispose();
      } catch {
        // ignore
      }
      renderer = createMakerRenderer(isSoftwareGl, true);
      renderer.setSize(Math.max(240, host.clientWidth), Math.max(240, host.clientHeight));
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftwareGl ? 1 : 2));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.06;
      host.innerHTML = '';
      host.appendChild(renderer.domElement);
      renderer.domElement.addEventListener('webglcontextlost', handleLost);
      renderer.domElement.addEventListener('webglcontextrestored', handleRestored);
      attachCanvasPointerListeners(renderer.domElement);
      controls = createControls(renderer.domElement);
      controls.addEventListener('start', () => {
        state.cameraFocusAnim = null;
      });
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
      const w = Math.max(240, host.clientWidth);
      const h = Math.max(240, host.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(host);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      detachCanvasPointerListeners(renderer.domElement);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      paintSession.dispose(scene);
      furDensitySession.dispose(scene);
      state.segmentOverlay?.dispose();
      state.segmentOverlay = null;
      if (state.skeletonHelper) {
        scene.remove(state.skeletonHelper);
        state.skeletonHelper.dispose();
      }
      vfx.dispose();
      state.controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', handleLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleRestored);
      disposeObject3D(scene);
      envTex?.dispose();
      try {
        renderer.dispose();
      } catch {
        // ignore
      }
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
      studioRef.current = null;
    };
  }, []);

  // Rebuild SDF clay mesh whenever blueprint or resolution mode changes
  useEffect(() => {
    const st = studioRef.current;
    if (!st) return;

    const targetRes = isSliderActive
      ? 32
      : bp.sculptData?.enabled
      ? Math.max(crispResMode ? Math.min(56, bp.sculptData.resolution) : 40, Math.min(72, bp.sculptData.resolution))
      : crispResMode
      ? 56
      : 40;
    const delayMs = isSliderActive ? 14 : 40;

    const timer = window.setTimeout(() => {
      st.segmentOverlay?.dispose();
      st.segmentOverlay = null;
      if (st.skeletonHelper) {
        st.scene.remove(st.skeletonHelper);
        st.skeletonHelper.dispose();
        st.skeletonHelper = null;
      }
      disposeObject3D(st.holder);
      st.holder.clear();

      const built = buildQuadrupedMonsterMesh(
        { ...bp, vertexPaintStrokes: [] },
        {
          resolution: targetRes,
          includeGuides: true,
        }
      );
      st.holder.add(built);

      if (!initialCamAppliedRef.current) {
        initialCamAppliedRef.current = true;
        st.holder.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(st.holder);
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
          st.camera.position.set(center.x + dist * 0.52, center.y + size.y * 0.18, center.z + dist * 0.82);
          st.controls.update();
        }
      }

      const rig = (built.userData.quadrupedRig as QuadrupedMonsterRig) ?? null;
      st.rig = rig;

      st.paintableMeshes = prepareObjectForVertexPainting(built);
      const densityTargets: THREE.Mesh[] = [];
      if (rig?.skinnedMesh) densityTargets.push(rig.skinnedMesh);
      built.traverse((obj) => {
        if (
          obj !== rig?.skinnedMesh &&
          obj instanceof THREE.Mesh &&
          Boolean(obj.userData?.isSculptedEar)
        ) {
          densityTargets.push(obj);
        }
      });
      st.densityPaintMeshes = densityTargets;

      if (paintStrokesRef.current.length > 0) {
        applyVertexPaintStrokesToObject(built, paintStrokesRef.current);
      }
      // Immediately re-apply active Texture Studio PBR settings (Dragon Scales, Bump, Matte-Gloss, etc.)
      if (textureDirtyRef.current) {
        applyPbrTextureToObject3D(st.holder, textureSettingsRef.current);
      }
      const curLatest = latestRef.current;
      if (
        curLatest.activePart === 'coat' &&
        curLatest.densityPaintActive &&
        curLatest.densityHeatmapVisible
      ) {
        applyFurDensityHeatmapPreview(densityTargets, curLatest.furDensityStrokes);
      }

      if (rig) {
        const helper = new THREE.SkeletonHelper(rig.root);
        helper.visible = latestRef.current.showSkeleton;
        st.scene.add(helper);
        st.skeletonHelper = helper;

        st.segmentOverlay = createMonsterSegmentOverlay(
          rig,
          latestRef.current.activePart,
          latestRef.current.showPartHighlights
        );
      }
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [bp, isSliderActive, crispResMode]);

  // Update active highlighted body part immediately when dropdown changes
  useEffect(() => {
    const st = studioRef.current;
    if (!st?.segmentOverlay) return;
    st.segmentOverlay.setActivePart(activePart);
    st.segmentOverlay.setVisible(showPartHighlights);
  }, [activePart, showPartHighlights]);

  // Replay non-destructive vertex paint strokes without rebuilding Marching Cubes
  useEffect(() => {
    const st = studioRef.current;
    const root = st?.rig?.root;
    if (!st || !root || st.paintSession.brushing) return;
    resetObjectVertexPaint(root);
    if (paintStrokes.length > 0) {
      applyVertexPaintStrokesToObject(root, paintStrokes);
    }
  }, [paintStrokes]);

  // Live Fur Density Map heatmap preview toggle
  useEffect(() => {
    const st = studioRef.current;
    const root = st?.rig?.root;
    if (!st || !root || st.furDensitySession.brushing) return;
    const showMap =
      activePart === 'coat' &&
      isFurCoatMode &&
      densityPaintActive &&
      densityHeatmapVisible;
    if (showMap) {
      applyFurDensityHeatmapPreview(
        st.densityPaintMeshes,
        bp.surfaceCoat.furDensityStrokes ?? []
      );
    } else {
      const restored = clearFurDensityHeatmapPreview(st.densityPaintMeshes);
      if (restored && paintStrokesRef.current.length > 0) {
        applyVertexPaintStrokesToObject(root, paintStrokesRef.current);
      }
    }
  }, [
    activePart,
    isFurCoatMode,
    densityPaintActive,
    densityHeatmapVisible,
    bp.surfaceCoat.furDensityStrokes,
  ]);

  useEffect(() => {
    if (!isFurCoatMode && densityPaintActive) {
      setDensityPaintActive(false);
    }
  }, [isFurCoatMode, densityPaintActive]);

  // Toggle OrbitControls left-button delegation while painting in 3D
  useEffect(() => {
    const st = studioRef.current;
    if (!st) return;
    const paintBrushingActive =
      !spaceOrbiting &&
      ((activePart === 'paint' && paintTool === 'paint') || isDensityBrushActive);
    st.controls.mouseButtons = {
      LEFT: paintBrushingActive ? (null as unknown as THREE.MOUSE) : THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.ROTATE,
    };
    st.controls.touches = {
      ONE: paintBrushingActive ? (null as unknown as THREE.TOUCH) : THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };
    if (!(activePart === 'paint' && paintTool === 'paint' && !spaceOrbiting)) {
      st.paintSession.hideCursor();
    }
    if (!isDensityBrushActive || spaceOrbiting) {
      st.furDensitySession.hideCursor();
    }
  }, [activePart, paintTool, spaceOrbiting, isDensityBrushActive]);

  // Paint & Fur Density keyboard shortcuts: Space to temporarily orbit, [ / ] to resize brush
  useEffect(() => {
    const anyPaintMode =
      activePart === 'paint' || (activePart === 'coat' && densityPaintActive && isFurCoatMode);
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
        if (activePart === 'coat' && densityPaintActive) {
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
        if (activePart === 'coat' && densityPaintActive) {
          setDensityBrush((prev) => ({
            ...prev,
            radius: Math.min(0.45, Number((prev.radius + 0.02).toFixed(2))),
          }));
        } else {
          setPaintBrush((prev) => ({
            ...prev,
            radius: Math.min(2.4, Number((prev.radius + 0.04).toFixed(2))),
          }));
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpaceOrbiting(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [activePart, densityPaintActive, isFurCoatMode]);

  const savedMonsters = useMemo(
    () => store.currentProject?.customMonsters ?? [],
    [store.currentProject?.customMonsters]
  );

  const handleSaveAndPlace = (placeInLevel: boolean) => {
    const cleanName = bp.name.trim() || 'Custom Beast';
    const finalBp: MonsterBlueprint = {
      ...bp,
      id: bp.id || `mon_${Date.now().toString(36)}`,
      name: cleanName,
      vertexPaintStrokes: paintStrokes,
    };
    store.saveCustomMonster(finalBp);
    if (editingEntityId) {
      store.updateEntity(editingEntityId, 'update creature', (e) => ({
        ...e,
        name: cleanName,
        kind: finalBp.role === 'baddie' ? 'baddie' : 'npc',
        isBuddy: finalBp.role === 'buddy',
        isBoss: Boolean(finalBp.isBoss),
        brain: finalBp.canFly ? 'Flyer' : finalBp.role === 'baddie' ? 'Chaser' : 'Walker',
        speed: finalBp.speed ?? 4,
        health: finalBp.health ?? (finalBp.role === 'baddie' ? 5 : 4),
        dialogue: finalBp.dialogue ?? '',
        monsterConfig: finalBp,
      }));
    } else if (placeInLevel) {
      store.spawnMonsterEntity(finalBp);
    }
    onClose();
  };

  useRegisterStudioAiBridge({
    id: 'modal-creature',
    context: 'creature',
    title: `Creature Maker · ${bp.name}`,
    subtitle: 'AI sculpts beast proportions, horns, wings, coat & combat abilities',
    saveLabel: 'Save Beast',
    getSnapshot: () => ({
      name: bp.name,
      presetId: bp.presetId,
      role: bp.role,
      legPairs: bp.legPairs,
      headCount: bp.headCount,
      isBoss: Boolean(bp.isBoss),
    }),
    applyResult: (raw, options) => {
      const { blueprint, summary } = sanitizeMonsterResult(
        raw,
        options?.modifyExisting ? bp : undefined,
        options?.prompt
      );
      setUndoStack((u) => [...u.slice(-24), bp]);
      setBp(blueprint);
      setPaintStrokes(blueprint.vertexPaintStrokes ?? []);
      setPaintRedoStack([]);
      setPreviewAction(blueprint.canFly && blueprint.wingStyle !== 'none' ? 'fly' : 'idle');
      setActivePart('torso');
      if (editingEntityId) {
        store.updateEntity(editingEntityId, 'AI apply creature', (e) => ({
          ...e,
          name: blueprint.name,
          kind: blueprint.role === 'baddie' ? 'baddie' : 'npc',
          isBuddy: blueprint.role === 'buddy',
          isBoss: Boolean(blueprint.isBoss),
          brain: blueprint.canFly ? 'Flyer' : blueprint.role === 'baddie' ? 'Chaser' : 'Walker',
          speed: blueprint.speed ?? 4,
          health: blueprint.health ?? (blueprint.role === 'baddie' ? 5 : 4),
          dialogue: blueprint.dialogue ?? e.dialogue,
          monsterConfig: blueprint,
        }));
      }
      return summary;
    },
    saveAsset: async (suggestedName) => {
      const cleanName = (suggestedName || bp.name).trim() || 'Custom Beast';
      const finalBp: MonsterBlueprint = {
        ...bp,
        id: bp.id || `mon_${Date.now().toString(36)}`,
        name: cleanName,
        vertexPaintStrokes: paintStrokes,
      };
      store.saveCustomMonster(finalBp);
      return `Saved beast "${cleanName}"`;
    },
  });

  const stepPartDropdown = (dir: -1 | 1) => {
    const idx = ALL_PART_KEYS.indexOf(activePart);
    const nextIdx = (idx + dir + ALL_PART_KEYS.length) % ALL_PART_KEYS.length;
    setActivePart(ALL_PART_KEYS[nextIdx]);
  };

  const updateSegmentPart = (
    key: 'chest' | 'torso' | 'hips' | 'belly' | 'neck' | 'head' | 'headCrown' | 'headJaw' | 'tail',
    patch: Partial<ResolvedMonsterBlueprint[typeof key]>
  ) => {
    pushHistoryUpdate((prev) => ({
      ...prev,
      [key]: { ...prev[key], ...patch },
    }), false);
  };

  const updateLegPair = (
    pairKey: 'frontLegs' | 'rearLegs' | 'midLegs',
    patch: Partial<MonsterLegPairConfig>
  ) => {
    pushHistoryUpdate((prev) => ({
      ...prev,
      [pairKey]: { ...prev[pairKey], ...patch },
    }), false);
  };

  const renderSegmentSculptControls = (
    key: 'chest' | 'torso' | 'hips' | 'belly' | 'neck' | 'head' | 'headCrown' | 'headJaw' | 'tail',
    prof: MonsterSegmentProfile,
    opts?: { maxLen?: number; maxRad?: number; allowXOffset?: boolean }
  ) => {
    const maxLen = opts?.maxLen ?? 0.9;
    const maxRad = opts?.maxRad ?? 0.45;
    return (
      <div className="space-y-3">
        <ProfileCurvePreview profile={prof} />
        <div className="grid grid-cols-2 gap-x-3 gap-y-2">
          <SliderRow label="Start Radius" value={prof.startRadius} min={0.02} max={maxRad} step={0.005} unit="m" onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateSegmentPart(key, { startRadius: v })} />
          <SliderRow label="Mid Radius" value={prof.midRadius} min={0.02} max={maxRad} step={0.005} unit="m" onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateSegmentPart(key, { midRadius: v })} />
          <SliderRow label="End Radius" value={prof.endRadius} min={0.015} max={maxRad} step={0.005} unit="m" onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateSegmentPart(key, { endRadius: v })} />
          <SliderRow label="Length" value={prof.length} min={0.06} max={maxLen} step={0.01} unit="m" onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateSegmentPart(key, { length: v })} />
          <SliderRow label="Curvature" value={prof.curvature} min={-1} max={1} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateSegmentPart(key, { curvature: v })} />
          <SliderRow label="Blend Smooth" value={prof.blendScale} min={0.2} max={1.6} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateSegmentPart(key, { blendScale: v })} />
          <SliderRow label="Width Squash X" value={prof.squashX} min={0.5} max={1.8} step={0.02} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateSegmentPart(key, { squashX: v })} />
          <SliderRow label="Depth Squash Z" value={prof.squashZ} min={0.5} max={1.8} step={0.02} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateSegmentPart(key, { squashZ: v })} />
        </div>
        <div className="pt-2 border-t-2 border-[#365B43]/50 space-y-2">
          <div className="text-[10px] font-black uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB8A5]">
            3D Placement Offsets
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-2">
            {opts?.allowXOffset !== false && (
              <SliderRow label="Offset X" value={prof.offsetX} min={-0.35} max={0.35} step={0.01} unit="m" onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateSegmentPart(key, { offsetX: v })} />
            )}
            <SliderRow label="Offset Y" value={prof.offsetY} min={-0.45} max={0.45} step={0.01} unit="m" onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateSegmentPart(key, { offsetY: v })} />
            <SliderRow label="Offset Z" value={prof.offsetZ} min={-0.65} max={0.65} step={0.01} unit="m" onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateSegmentPart(key, { offsetZ: v })} />
          </div>
        </div>
        <ColorField label="Clay Color" value={prof.color} onChange={(c) => updateSegmentPart(key, { color: c })} />
      </div>
    );
  };

  const renderLegPairInspector = (pairKey: 'frontLegs' | 'rearLegs' | 'midLegs', title: string) => {
    const legCfg = bp[pairKey];
    if (pairKey === 'midLegs' && bp.legPairs === 2) {
      return (
        <div className="rounded-xl border-2 border-dashed border-[#365B43] bg-[#D1E2CE] dark:bg-[#0F1C14] p-4 text-center space-y-2.5">
          <p className="text-xs text-[#3C5C47] dark:text-[#CBE0D2]">
            This creature currently has <strong>4 legs</strong> (2 pairs). Enable 6 or 8 legs to sculpt middle pairs.
          </p>
          <div className="flex justify-center gap-2">
            <button
              type="button"
              onClick={() => patchBp({ legPairs: 3 }, true)}
              className="px-3 py-1.5 rounded-xl text-xs font-extrabold bg-[#F3C454] border-2 border-[#2F503B] text-[#171C18] whitespace-nowrap"
            >
              Switch to 6 Legs
            </button>
            <button
              type="button"
              onClick={() => patchBp({ legPairs: 4 }, true)}
              className="px-3 py-1.5 rounded-xl text-xs font-extrabold bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] text-[#1E3B2A] dark:text-[#EFE9DB] hover:border-[#F3C454] whitespace-nowrap"
            >
              Switch to 8 Legs
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="space-y-3">
        <div className="grid grid-cols-4 gap-1 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] p-1">
          {(
            [
              { id: 'placement', label: 'Placement' },
              { id: 'upper', label: 'Upper' },
              { id: 'lower', label: 'Lower' },
              { id: 'paws', label: 'Paws' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setLegSubTab(t.id)}
              className={`py-1 rounded-lg text-[11px] font-extrabold transition-colors whitespace-nowrap ${
                legSubTab === t.id
                  ? 'bg-[#F3C454] text-[#171C18] shadow-xs'
                  : 'text-[#3C5C47] dark:text-[#CBE0D2] hover:bg-[#C3D8BF] dark:hover:bg-[#1B2F23]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {legSubTab === 'placement' && (
          <div className="grid grid-cols-2 gap-x-3 gap-y-2">
            <SliderRow label={`${title} Spread X`} value={legCfg.hipSpreadX} min={0.05} max={0.55} step={0.01} unit="m" onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateLegPair(pairKey, { hipSpreadX: v })} />
            <SliderRow label="Hip Height Y" value={legCfg.hipOffsetY} min={-0.35} max={0.25} step={0.01} unit="m" onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateLegPair(pairKey, { hipOffsetY: v })} />
            <SliderRow label="Hip Forward Z" value={legCfg.hipOffsetZ} min={-0.65} max={0.65} step={0.01} unit="m" onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateLegPair(pairKey, { hipOffsetZ: v })} />
            <SliderRow label="Stance Angle" value={legCfg.stanceAngleDeg} min={-55} max={55} step={1} unit="°" decimals={0} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateLegPair(pairKey, { stanceAngleDeg: v })} />
            <SliderRow label="Knee Bend" value={legCfg.kneeBendDeg} min={-65} max={85} step={1} unit="°" decimals={0} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateLegPair(pairKey, { kneeBendDeg: v })} />
            <SliderRow label="Side Splay" value={legCfg.spiderSplay} min={-0.35} max={1.35} step={0.02} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateLegPair(pairKey, { spiderSplay: v })} />
          </div>
        )}

        {legSubTab === 'upper' && (
          <div className="space-y-2.5">
            <ProfileCurvePreview profile={legCfg.upper} />
            <div className="grid grid-cols-2 gap-x-3 gap-y-2">
              <SliderRow label="Hip Radius" value={legCfg.upper.startRadius} min={0.018} max={0.24} step={0.004} unit="m" onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateLegPair(pairKey, { upper: { ...legCfg.upper, startRadius: v } })} />
              <SliderRow label="Thigh Mid R" value={legCfg.upper.midRadius} min={0.018} max={0.22} step={0.004} unit="m" onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateLegPair(pairKey, { upper: { ...legCfg.upper, midRadius: v } })} />
              <SliderRow label="Knee Radius" value={legCfg.upper.endRadius} min={0.015} max={0.18} step={0.004} unit="m" onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateLegPair(pairKey, { upper: { ...legCfg.upper, endRadius: v } })} />
              <SliderRow label="Upper Length" value={legCfg.upper.length} min={0.08} max={0.65} step={0.01} unit="m" onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateLegPair(pairKey, { upper: { ...legCfg.upper, length: v } })} />
              <SliderRow label="Curvature" value={legCfg.upper.curvature} min={-1} max={1} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateLegPair(pairKey, { upper: { ...legCfg.upper, curvature: v } })} />
              <SliderRow label="Joint Blend" value={legCfg.upper.blendScale} min={0.2} max={1.5} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateLegPair(pairKey, { upper: { ...legCfg.upper, blendScale: v } })} />
              <SliderRow label="Width Squash X" value={legCfg.upper.squashX} min={0.5} max={1.8} step={0.02} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateLegPair(pairKey, { upper: { ...legCfg.upper, squashX: v } })} />
              <SliderRow label="Depth Squash Z" value={legCfg.upper.squashZ} min={0.5} max={1.8} step={0.02} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateLegPair(pairKey, { upper: { ...legCfg.upper, squashZ: v } })} />
              <SliderRow label="Hip Offset X" value={legCfg.upper.offsetX} min={-0.18} max={0.18} step={0.005} unit="m" onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateLegPair(pairKey, { upper: { ...legCfg.upper, offsetX: v } })} />
              <SliderRow label="Hip Offset Y" value={legCfg.upper.offsetY} min={-0.18} max={0.18} step={0.005} unit="m" onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateLegPair(pairKey, { upper: { ...legCfg.upper, offsetY: v } })} />
            </div>
            <ColorField label="Upper Limb Color" value={legCfg.upper.color} onChange={(c) => updateLegPair(pairKey, { upper: { ...legCfg.upper, color: c } })} />
          </div>
        )}

        {legSubTab === 'lower' && (
          <div className="space-y-2.5">
            <ProfileCurvePreview profile={legCfg.lower} />
            <div className="grid grid-cols-2 gap-x-3 gap-y-2">
              <SliderRow label="Upper Shin R" value={legCfg.lower.startRadius} min={0.015} max={0.18} step={0.004} unit="m" onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateLegPair(pairKey, { lower: { ...legCfg.lower, startRadius: v } })} />
              <SliderRow label="Shin Mid R" value={legCfg.lower.midRadius} min={0.012} max={0.16} step={0.004} unit="m" onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateLegPair(pairKey, { lower: { ...legCfg.lower, midRadius: v } })} />
              <SliderRow label="Ankle Radius" value={legCfg.lower.endRadius} min={0.012} max={0.16} step={0.004} unit="m" onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateLegPair(pairKey, { lower: { ...legCfg.lower, endRadius: v } })} />
              <SliderRow label="Lower Length" value={legCfg.lower.length} min={0.08} max={0.65} step={0.01} unit="m" onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateLegPair(pairKey, { lower: { ...legCfg.lower, length: v } })} />
              <SliderRow label="Curvature" value={legCfg.lower.curvature} min={-1} max={1} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateLegPair(pairKey, { lower: { ...legCfg.lower, curvature: v } })} />
              <SliderRow label="Joint Blend" value={legCfg.lower.blendScale} min={0.2} max={1.5} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateLegPair(pairKey, { lower: { ...legCfg.lower, blendScale: v } })} />
              <SliderRow label="Width Squash X" value={legCfg.lower.squashX} min={0.5} max={1.8} step={0.02} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateLegPair(pairKey, { lower: { ...legCfg.lower, squashX: v } })} />
              <SliderRow label="Depth Squash Z" value={legCfg.lower.squashZ} min={0.5} max={1.8} step={0.02} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateLegPair(pairKey, { lower: { ...legCfg.lower, squashZ: v } })} />
            </div>
            <ColorField label="Lower Limb Color" value={legCfg.lower.color} onChange={(c) => updateLegPair(pairKey, { lower: { ...legCfg.lower, color: c } })} />
          </div>
        )}

        {legSubTab === 'paws' && (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-1.5">
              {PAW_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateLegPair(pairKey, { pawStyle: opt.id })}
                  className={`px-2 py-1.5 rounded-lg text-[11px] font-medium border transition-colors whitespace-nowrap ${
                    legCfg.pawStyle === opt.id
                      ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                      : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43] text-[#1E3B2A] dark:text-[#DCE8DC] hover:border-[#F3C454]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-2">
              <SliderRow label="Paw / Foot Scale" value={legCfg.pawScale} min={0.5} max={1.85} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateLegPair(pairKey, { pawScale: v })} />
              <SliderRow label="Paw Length" value={legCfg.pawLength ?? 1.0} min={0.45} max={2.0} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateLegPair(pairKey, { pawLength: v })} />
              <SliderRow label="Paw Width" value={legCfg.pawWidth ?? 1.0} min={0.45} max={2.0} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateLegPair(pairKey, { pawWidth: v })} />
              <SliderRow label="Paw Height" value={legCfg.pawHeight ?? 1.0} min={0.45} max={2.0} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateLegPair(pairKey, { pawHeight: v })} />
              {(legCfg.pawStyle === 'claw' || legCfg.pawStyle === 'talon') && (
                <SliderRow label="Toe / Claw Spread" value={legCfg.toeSpread ?? 1.0} min={0.45} max={1.85} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateLegPair(pairKey, { toeSpread: v })} />
              )}
            </div>
            <ColorField label="Claw / Hoof Color" value={legCfg.clawColor} onChange={(c) => updateLegPair(pairKey, { clawColor: c })} />
          </div>
        )}
      </div>
    );
  };

  const renderContextualInspector = () => {
    switch (activePart) {
      case 'chest':
        return renderSegmentSculptControls('chest', bp.chest, { maxLen: 0.65, maxRad: 0.45 });
      case 'torso':
        return (
          <div className="space-y-3">
            <SliderRow
              label="Spine Arch Height"
              value={bp.torso.archY}
              min={-0.15}
              max={0.2}
              step={0.005}
              unit="m"
              onDragStart={() => setIsSliderActive(true)}
              onDragEnd={() => setIsSliderActive(false)}
              onChange={(v) => updateSegmentPart('torso', { archY: v })}
            />
            {renderSegmentSculptControls('torso', bp.torso, { maxLen: 0.95, maxRad: 0.45 })}
          </div>
        );
      case 'hips':
        return renderSegmentSculptControls('hips', bp.hips, { maxLen: 0.85, maxRad: 0.55 });
      case 'belly':
        return (
          <div className="space-y-3">
            <label className="flex items-center justify-between rounded-lg border-2 border-[#365B43] bg-[#D1E2CE] dark:bg-[#0F1C14] px-3 py-2 cursor-pointer">
              <span className="text-xs font-semibold text-[#1E3B2A] dark:text-[#EFE9DB]">
                Enable Belly Underplate
              </span>
              <input
                type="checkbox"
                checked={bp.belly.enabled}
                onChange={(e) => updateSegmentPart('belly', { enabled: e.target.checked })}
                className="w-4 h-4 accent-[#2BB673]"
              />
            </label>
            {bp.belly.enabled && (
              <>
                <div>
                  <div className="text-[11px] font-medium text-[#3C5C47] dark:text-[#CBE0D2] mb-1">
                    Belly Patch Shape
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {BELLY_PATCH_SHAPES.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateSegmentPart('belly', { patchShape: opt.id })}
                        className={`px-2 py-1.5 rounded-lg text-[11px] font-medium border whitespace-nowrap ${
                          bp.belly.patchShape === opt.id
                            ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                            : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43] text-[#1E3B2A] dark:text-[#DCE8DC] hover:border-[#F3C454]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                  <SliderRow label="Front Chest Reach" value={bp.belly.topReach} min={0.5} max={1.65} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateSegmentPart('belly', { topReach: v })} />
                  <SliderRow label="Rear Belly Reach" value={bp.belly.bottomReach} min={0.5} max={1.65} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateSegmentPart('belly', { bottomReach: v })} />
                </div>
                {renderSegmentSculptControls('belly', bp.belly, { maxLen: 0.95, maxRad: 0.42 })}
              </>
            )}
          </div>
        );
      case 'neck':
        return (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-x-3 gap-y-2">
              <SliderRow label="Neck Pitch" value={bp.neck.pitchDeg} min={-20} max={78} step={1} unit="°" decimals={0} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateSegmentPart('neck', { pitchDeg: v })} />
              <SliderRow label="Head Spread Angle" value={bp.neck.spreadDeg} min={0} max={55} step={1} unit="°" decimals={0} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateSegmentPart('neck', { spreadDeg: v })} />
            </div>
            <div>
              <div className="text-[11px] font-medium text-[#3C5C47] dark:text-[#CBE0D2] mb-1">
                Neck Segments
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {[2, 3].map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => updateSegmentPart('neck', { segments: s })}
                    className={`py-1.5 rounded-lg text-xs font-semibold border ${
                      bp.neck.segments === s
                        ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                        : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43] text-[#1E3B2A] dark:text-[#DCE8DC] hover:border-[#F3C454]'
                    }`}
                  >
                    {s} Segments
                  </button>
                ))}
              </div>
            </div>
            {renderSegmentSculptControls('neck', bp.neck, { maxLen: 0.85, maxRad: 0.3 })}
          </div>
        );
      case 'head':
        return (
          <div className="space-y-3">
            <div>
              <div className="text-[11px] font-medium text-[#3C5C47] dark:text-[#CBE0D2] mb-1">
                Skull Silhouette Preset
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {HEAD_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => patchBp({ headStyle: opt.id }, true)}
                    className={`px-2 py-1.5 rounded-lg text-[11px] font-medium border whitespace-nowrap ${
                      bp.headStyle === opt.id
                        ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                        : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43] text-[#1E3B2A] dark:text-[#DCE8DC] hover:border-[#F3C454]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-2">
              <SliderRow label="Crown Lift" value={bp.head.crownHeight} min={0} max={0.14} step={0.004} unit="m" onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateSegmentPart('head', { crownHeight: v })} />
              <SliderRow label="Skull Tilt" value={bp.head.craniumTiltDeg} min={-35} max={35} step={1} unit="°" decimals={0} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateSegmentPart('head', { craniumTiltDeg: v })} />
              <SliderRow label="Jaw Drop" value={bp.head.jawDrop} min={0} max={0.12} step={0.004} unit="m" onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateSegmentPart('head', { jawDrop: v })} />
              <SliderRow label="Cheek Puff" value={bp.head.cheekPuff} min={0} max={1.0} step={0.04} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateSegmentPart('head', { cheekPuff: v })} />
              {bp.head.cheekPuff > 0.02 && (
                <>
                  <SliderRow label="Cheek Spread X" value={bp.head.cheekPosX} min={-0.06} max={0.08} step={0.004} unit="m" decimals={3} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateSegmentPart('head', { cheekPosX: v })} />
                  <SliderRow label="Cheek Height Y" value={bp.head.cheekPosY} min={-0.06} max={0.06} step={0.004} unit="m" decimals={3} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateSegmentPart('head', { cheekPosY: v })} />
                  <SliderRow label="Cheek Forward Z" value={bp.head.cheekPosZ} min={-0.06} max={0.08} step={0.004} unit="m" decimals={3} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateSegmentPart('head', { cheekPosZ: v })} />
                </>
              )}
            </div>
            {renderSegmentSculptControls('head', bp.head, { maxLen: 0.6, maxRad: 0.32 })}
          </div>
        );
      case 'headCrown':
        return (
          <div className="space-y-3">
            <div className="text-[11px] text-[#3C5C47] dark:text-[#9CB8A5]">
              Sculpt upper cranium dome curvature, ridge slope, and blend into the forehead.
            </div>
            {renderSegmentSculptControls('headCrown', bp.headCrown, { maxLen: 0.55, maxRad: 0.32 })}
          </div>
        );
      case 'headJaw':
        return (
          <div className="space-y-3">
            <div className="text-[11px] text-[#3C5C47] dark:text-[#9CB8A5]">
              Sculpt the articulated lower jaw bone length, chin taper, and squash width.
            </div>
            {renderSegmentSculptControls('headJaw', bp.headJaw, { maxLen: 0.65, maxRad: 0.25 })}
          </div>
        );
      case 'muzzle':
        return (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label className="flex flex-1 items-center justify-between rounded-lg border-2 border-[#365B43] bg-[#D1E2CE] dark:bg-[#0F1C14] px-3 py-2 cursor-pointer">
                <span className="text-xs font-semibold text-[#1E3B2A] dark:text-[#EFE9DB]">
                  Enable Snout / Muzzle
                </span>
                <input
                  type="checkbox"
                  checked={bp.muzzle.enabled}
                  onChange={(e) => patchBp({ muzzle: { ...bp.muzzle, enabled: e.target.checked } }, true)}
                  className="w-4 h-4 accent-[#2BB673]"
                />
              </label>
              <button
                type="button"
                onClick={() => setActivePart('nose')}
                className="px-3 py-2 rounded-lg border-2 border-[#365B43] bg-[#D1E2CE] dark:bg-[#0F1C14] hover:border-[#F3C454] text-[11px] font-extrabold text-[#1E5C3B] dark:text-[#F3C454] whitespace-nowrap"
              >
                Edit Nose &rarr;
              </button>
            </div>
            {bp.muzzle.enabled && (
              <>
                <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                  <SliderRow label="Snout Length" value={bp.muzzle.length} min={0.04} max={0.48} step={0.01} unit="m" onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ muzzle: { ...bp.muzzle, length: v } })} />
                  <SliderRow label="Snout Width" value={bp.muzzle.width} min={0.04} max={0.24} step={0.005} unit="m" onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ muzzle: { ...bp.muzzle, width: v } })} />
                  <SliderRow label="Snout Height" value={bp.muzzle.height} min={0.03} max={0.2} step={0.005} unit="m" onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ muzzle: { ...bp.muzzle, height: v } })} />
                  <SliderRow label="Tip Taper" value={bp.muzzle.taper} min={0.25} max={1.1} step={0.02} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ muzzle: { ...bp.muzzle, taper: v } })} />
                  <SliderRow label="Whisker Split" value={bp.muzzle.splitCleft} min={0} max={1} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ muzzle: { ...bp.muzzle, splitCleft: v } })} />
                  <SliderRow label="Tilt Angle" value={bp.muzzle.tiltDeg} min={-25} max={35} step={1} unit="°" decimals={0} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ muzzle: { ...bp.muzzle, tiltDeg: v } })} />
                  <SliderRow label="Blend Smooth" value={bp.muzzle.blendScale} min={0.2} max={1.4} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ muzzle: { ...bp.muzzle, blendScale: v } })} />
                  <SliderRow label="Offset Y" value={bp.muzzle.offsetY} min={-0.15} max={0.15} step={0.005} unit="m" onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ muzzle: { ...bp.muzzle, offsetY: v } })} />
                  <SliderRow label="Offset Z" value={bp.muzzle.offsetZ} min={-0.15} max={0.18} step={0.005} unit="m" onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ muzzle: { ...bp.muzzle, offsetZ: v } })} />
                </div>
                <ColorField label="Muzzle Color" value={bp.muzzle.color} onChange={(c) => patchBp({ muzzle: { ...bp.muzzle, color: c } })} />
                <button
                  type="button"
                  onClick={() => setActivePart('teeth')}
                  className="w-full py-1.5 rounded-lg border-2 border-[#365B43] bg-[#D1E2CE] dark:bg-[#0F1C14] hover:border-[#F3C454] text-[11px] font-extrabold text-[#1E5C3B] dark:text-[#F3C454]"
                >
                  Customize Teeth &amp; Fangs &rarr;
                </button>
              </>
            )}
          </div>
        );
      case 'beak':
        return (
          <div className="space-y-3">
            <label className="flex items-center justify-between rounded-lg border-2 border-[#365B43] bg-[#D1E2CE] dark:bg-[#0F1C14] px-3 py-2 cursor-pointer">
              <span className="text-xs font-semibold text-[#1E3B2A] dark:text-[#EFE9DB]">
                Enable Sculpted Beak
              </span>
              <input
                type="checkbox"
                checked={bp.beak.enabled}
                onChange={(e) => patchBp({ beak: { ...bp.beak, enabled: e.target.checked } }, true)}
                className="w-4 h-4 accent-[#2BB673]"
              />
            </label>
            {bp.beak.enabled && (
              <>
                <div className="grid grid-cols-2 gap-1.5">
                  {BEAK_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => patchBp({ beak: { ...bp.beak, style: opt.id } }, true)}
                      className={`px-2 py-1.5 rounded-lg text-[11px] font-medium border whitespace-nowrap ${
                        bp.beak.style === opt.id
                          ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                          : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43] text-[#1E3B2A] dark:text-[#DCE8DC] hover:border-[#F3C454]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                  <SliderRow label="Beak Length" value={bp.beak.length} min={0.05} max={0.42} step={0.005} unit="m" decimals={3} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ beak: { ...bp.beak, length: v } })} />
                  <SliderRow label="Beak Width" value={bp.beak.width} min={0.03} max={0.22} step={0.005} unit="m" decimals={3} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ beak: { ...bp.beak, width: v } })} />
                  <SliderRow label="Beak Height" value={bp.beak.height} min={0.025} max={0.2} step={0.005} unit="m" decimals={3} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ beak: { ...bp.beak, height: v } })} />
                  <SliderRow label="Vertical Pos Y" value={bp.beak.posY} min={-0.08} max={0.08} step={0.004} unit="m" decimals={3} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ beak: { ...bp.beak, posY: v } })} />
                  <SliderRow label="Beak Pitch" value={bp.beak.pitchDeg} min={-40} max={40} step={1} unit="°" decimals={0} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ beak: { ...bp.beak, pitchDeg: v } })} />
                  <SliderRow label="Tip Hook" value={bp.beak.hook} min={0} max={1.3} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ beak: { ...bp.beak, hook: v } })} />
                  <SliderRow label="Beak Open" value={bp.beak.open} min={0} max={1} step={0.04} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ beak: { ...bp.beak, open: v } })} />
                </div>
                <div className="space-y-1.5">
                  <ColorField label="Upper Mandible Color" value={bp.beak.color} onChange={(c) => patchBp({ beak: { ...bp.beak, color: c } })} />
                  <ColorField label="Lower Mandible Color" value={bp.beak.lowerColor} onChange={(c) => patchBp({ beak: { ...bp.beak, lowerColor: c } })} />
                </div>
              </>
            )}
          </div>
        );
      case 'eyes':
        return (
          <div className="space-y-3">
            <div>
              <div className="text-[11px] font-medium text-[#3C5C47] dark:text-[#CBE0D2] mb-1">
                Eye Count
              </div>
              <div className="grid grid-cols-6 gap-1">
                {([1, 2, 3, 4, 6, 8] as const).map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => patchBp({ eyes: { ...bp.eyes, count: cnt } }, true)}
                    className={`py-1 rounded-lg text-xs font-semibold border ${
                      bp.eyes.count === cnt
                        ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                        : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43] text-[#1E3B2A] dark:text-[#DCE8DC] hover:border-[#F3C454]'
                    }`}
                  >
                    {cnt}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-medium text-[#3C5C47] dark:text-[#CBE0D2] mb-1">
                Pupil Style
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {PUPIL_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => patchBp({ eyes: { ...bp.eyes, pupilStyle: opt.id } }, true)}
                    className={`px-2 py-1.5 rounded-lg text-[11px] font-medium border whitespace-nowrap ${
                      bp.eyes.pupilStyle === opt.id
                        ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                        : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43] text-[#1E3B2A] dark:text-[#DCE8DC] hover:border-[#F3C454]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-2">
              <SliderRow label="Eye Size" value={bp.eyes.size} min={0.018} max={0.09} step={0.002} unit="m" decimals={3} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ eyes: { ...bp.eyes, size: v } })} />
              <SliderRow label="Spacing" value={bp.eyes.spacing} min={0.02} max={0.18} step={0.004} unit="m" decimals={3} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ eyes: { ...bp.eyes, spacing: v } })} />
              <SliderRow label="Height Offset" value={bp.eyes.height} min={-0.06} max={0.14} step={0.004} unit="m" decimals={3} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ eyes: { ...bp.eyes, height: v } })} />
              <SliderRow label="Depth Embed" value={bp.eyes.depthOffset} min={-0.04} max={0.04} step={0.002} unit="m" decimals={3} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ eyes: { ...bp.eyes, depthOffset: v } })} />
              <SliderRow label="Aspect X" value={bp.eyes.aspectX} min={0.6} max={1.5} step={0.02} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ eyes: { ...bp.eyes, aspectX: v } })} />
              <SliderRow label="Aspect Y" value={bp.eyes.aspectY} min={0.6} max={1.5} step={0.02} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ eyes: { ...bp.eyes, aspectY: v } })} />
              <SliderRow label="Eyelid Fierce" value={bp.eyes.eyelidRest} min={0} max={0.75} step={0.02} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ eyes: { ...bp.eyes, eyelidRest: v } })} />
              <SliderRow label="Eyelid Tilt" value={bp.eyes.eyelidTiltDeg ?? 0} min={-35} max={35} step={1} unit="°" decimals={0} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ eyes: { ...bp.eyes, eyelidTiltDeg: v } })} />
              <SliderRow label="Pupil Size" value={bp.eyes.pupilSize ?? 1.0} min={0.4} max={1.7} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ eyes: { ...bp.eyes, pupilSize: v } })} />
              <SliderRow label="Gaze Look X" value={bp.eyes.pupilOffsetX ?? 0} min={-0.25} max={0.25} step={0.02} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ eyes: { ...bp.eyes, pupilOffsetX: v } })} />
              <SliderRow label="Gaze Look Y" value={bp.eyes.pupilOffsetY ?? 0} min={-0.25} max={0.25} step={0.02} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ eyes: { ...bp.eyes, pupilOffsetY: v } })} />
              <SliderRow label="Eye Glow" value={bp.eyes.glowEmissive} min={0} max={1.4} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ eyes: { ...bp.eyes, glowEmissive: v } })} />
            </div>
            <div className="space-y-1.5">
              <ColorField label="Iris Color" value={bp.eyes.irisColor} onChange={(c) => patchBp({ eyes: { ...bp.eyes, irisColor: c }, eyeColor: c })} />
              <ColorField label="Sclera Color" value={bp.eyes.scleraColor} onChange={(c) => patchBp({ eyes: { ...bp.eyes, scleraColor: c } })} />
              <ColorField label="Pupil Color" value={bp.eyes.pupilColor} onChange={(c) => patchBp({ eyes: { ...bp.eyes, pupilColor: c } })} />
            </div>
          </div>
        );
      case 'nose':
        return (
          <div className="space-y-3">
            <label className="flex items-center justify-between rounded-lg border-2 border-[#365B43] bg-[#D1E2CE] dark:bg-[#0F1C14] px-3 py-2 cursor-pointer">
              <span className="text-xs font-semibold text-[#1E3B2A] dark:text-[#EFE9DB]">
                Enable Nose &amp; Nostrils
              </span>
              <input
                type="checkbox"
                checked={bp.nose.enabled}
                onChange={(e) => patchBp({ nose: { ...bp.nose, enabled: e.target.checked } }, true)}
                className="w-4 h-4 accent-[#2BB673]"
              />
            </label>
            {bp.nose.enabled && (
              <>
                <div className="grid grid-cols-3 gap-1.5">
                  {NOSE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => patchBp({ nose: { ...bp.nose, style: opt.id } }, true)}
                      className={`px-2 py-1.5 rounded-lg text-[11px] font-medium border whitespace-nowrap ${
                        bp.nose.style === opt.id
                          ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                          : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43] text-[#1E3B2A] dark:text-[#DCE8DC] hover:border-[#F3C454]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                {bp.nose.style !== 'none' && (
                  <>
                    <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                      <SliderRow label="Width" value={bp.nose.width} min={0.012} max={0.11} step={0.002} unit="m" decimals={3} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ nose: { ...bp.nose, width: v } })} />
                      <SliderRow label="Height" value={bp.nose.height} min={0.01} max={0.09} step={0.002} unit="m" decimals={3} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ nose: { ...bp.nose, height: v } })} />
                      <SliderRow label="Flat to 3D" value={bp.nose.depth3D} min={0.05} max={1.3} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ nose: { ...bp.nose, depth3D: v } })} />
                      <SliderRow label="Nose Shine" value={bp.nose.shine} min={0} max={1} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ nose: { ...bp.nose, shine: v } })} />
                      <SliderRow label="Snout Fwd/Back" value={bp.nose.posZ} min={-0.18} max={0.12} step={0.004} unit="m" decimals={3} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ nose: { ...bp.nose, posZ: v } })} />
                      <SliderRow label="Snout Up/Down" value={bp.nose.posY} min={-0.12} max={0.12} step={0.004} unit="m" decimals={3} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ nose: { ...bp.nose, posY: v } })} />
                      <SliderRow label="Left / Right" value={bp.nose.posX} min={-0.06} max={0.06} step={0.002} unit="m" decimals={3} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ nose: { ...bp.nose, posX: v } })} />
                      <SliderRow label="Surface Push/Sink" value={bp.nose.embed} min={-0.025} max={0.04} step={0.002} unit="m" decimals={3} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ nose: { ...bp.nose, embed: v } })} />
                      <SliderRow label="Tilt Angle" value={bp.nose.tiltDeg} min={-40} max={40} step={1} unit="°" decimals={0} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ nose: { ...bp.nose, tiltDeg: v } })} />
                      {bp.nose.showNostrils && (
                        <SliderRow label="Nostril Size" value={bp.nose.nostrilScale} min={0.4} max={1.6} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ nose: { ...bp.nose, nostrilScale: v } })} />
                      )}
                    </div>
                    {bp.nose.style !== 'nostrilsOnly' && (
                      <label className="flex items-center justify-between rounded-lg border-2 border-[#365B43] bg-[#D1E2CE] dark:bg-[#0F1C14] px-3 py-2 cursor-pointer">
                        <span className="text-xs font-semibold text-[#1E3B2A] dark:text-[#EFE9DB]">Show Nostrils</span>
                        <input
                          type="checkbox"
                          checked={bp.nose.showNostrils}
                          onChange={(e) => patchBp({ nose: { ...bp.nose, showNostrils: e.target.checked } }, true)}
                          className="w-4 h-4 accent-[#2BB673]"
                        />
                      </label>
                    )}
                    <div className="space-y-1.5">
                      {bp.nose.style !== 'nostrilsOnly' && (
                        <ColorField label="Nose Color" value={bp.nose.color} onChange={(c) => patchBp({ nose: { ...bp.nose, color: c } })} />
                      )}
                      {(bp.nose.showNostrils || bp.nose.style === 'nostrilsOnly') && (
                        <ColorField label="Nostril Color" value={bp.nose.nostrilColor} onChange={(c) => patchBp({ nose: { ...bp.nose, nostrilColor: c } })} />
                      )}
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        );
      case 'mouth':
        return (
          <div className="space-y-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-medium text-[#3C5C47] dark:text-[#CBE0D2]">
                  Mouth Expression Mood
                </span>
                <button
                  type="button"
                  onClick={() => patchBp({ eyebrows: { ...bp.eyebrows, mood: bp.mouth.mood } }, true)}
                  className="text-[10.5px] font-extrabold text-[#1E5C3B] dark:text-[#F3C454] hover:underline whitespace-nowrap"
                >
                  Sync to Eyebrows
                </button>
              </div>
              <div className="grid grid-cols-5 gap-1">
                {EXPRESSION_MOOD_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      patchBp(
                        {
                          mouth: { ...bp.mouth, mood: opt.id },
                          eyebrows: { ...bp.eyebrows, mood: opt.id },
                        },
                        true
                      )
                    }
                    className={`px-1.5 py-1.5 rounded-lg text-[11px] font-semibold border whitespace-nowrap ${
                      bp.mouth.mood === opt.id
                        ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                        : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43] text-[#1E3B2A] dark:text-[#DCE8DC] hover:border-[#F3C454]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <label className="flex items-center justify-between rounded-lg border-2 border-[#365B43] bg-[#D1E2CE] dark:bg-[#0F1C14] px-3 py-2 cursor-pointer">
              <span className="text-xs font-semibold text-[#1E3B2A] dark:text-[#EFE9DB]">
                Show Tongue Inside Mouth
              </span>
              <input
                type="checkbox"
                checked={bp.mouth.tongueVisible}
                onChange={(e) => patchBp({ mouth: { ...bp.mouth, tongueVisible: e.target.checked } }, true)}
                className="w-4 h-4 accent-[#2BB673]"
              />
            </label>
            <div className="grid grid-cols-2 gap-x-3 gap-y-2">
              <SliderRow label="Mouth Width" value={bp.mouth.width} min={0.04} max={0.26} step={0.005} unit="m" decimals={3} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ mouth: { ...bp.mouth, width: v } })} />
              <SliderRow label="Mouth Open" value={bp.mouth.mouthOpen} min={0} max={0.7} step={0.02} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ mouth: { ...bp.mouth, mouthOpen: v } })} />
              <SliderRow label="Smile Curve" value={bp.mouth.smileCurve} min={-1} max={1} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ mouth: { ...bp.mouth, smileCurve: v } })} />
              <SliderRow label="Stick Tongue Out" value={bp.mouth.tongueStickOut ?? 0} min={0} max={1} step={0.02} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ mouth: { ...bp.mouth, tongueStickOut: v } })} />
              <SliderRow label="Lip Thickness" value={bp.mouth.lipThickness} min={0.004} max={0.028} step={0.001} unit="m" decimals={3} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ mouth: { ...bp.mouth, lipThickness: v } })} />
              <SliderRow label="Offset Y" value={bp.mouth.offsetY} min={-0.08} max={0.08} step={0.004} unit="m" decimals={3} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ mouth: { ...bp.mouth, offsetY: v } })} />
              <SliderRow label="Offset Z" value={bp.mouth.offsetZ} min={-0.08} max={0.08} step={0.004} unit="m" decimals={3} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ mouth: { ...bp.mouth, offsetZ: v } })} />
            </div>
            <div className="space-y-1.5">
              <ColorField label="Lip Line Color" value={bp.mouth.lipColor} onChange={(c) => patchBp({ mouth: { ...bp.mouth, lipColor: c } })} />
              <ColorField label="Mouth Void" value={bp.mouth.interiorColor} onChange={(c) => patchBp({ mouth: { ...bp.mouth, interiorColor: c } })} />
              <ColorField label="Tongue Color" value={bp.mouth.tongueColor} onChange={(c) => patchBp({ mouth: { ...bp.mouth, tongueColor: c } })} />
              <ColorField label="Shy Cheek Blush" value={bp.mouth.blushColor} onChange={(c) => patchBp({ mouth: { ...bp.mouth, blushColor: c } })} />
            </div>
          </div>
        );
      case 'teeth':
        return (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-1.5">
              {TEETH_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => patchBp({ teeth: { ...bp.teeth, style: opt.id } }, true)}
                  className={`px-2 py-1.5 rounded-lg text-[11px] font-medium border whitespace-nowrap ${
                    bp.teeth.style === opt.id
                      ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                      : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43] text-[#1E3B2A] dark:text-[#DCE8DC] hover:border-[#F3C454]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {bp.teeth.style !== 'none' && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex items-center justify-between rounded-lg border-2 border-[#365B43] bg-[#D1E2CE] dark:bg-[#0F1C14] px-3 py-2 cursor-pointer">
                    <span className="text-xs font-semibold text-[#1E3B2A] dark:text-[#EFE9DB]">Top Teeth</span>
                    <input
                      type="checkbox"
                      checked={bp.teeth.showTop}
                      onChange={(e) => patchBp({ teeth: { ...bp.teeth, showTop: e.target.checked } }, true)}
                      className="w-4 h-4 accent-[#2BB673]"
                    />
                  </label>
                  <label className="flex items-center justify-between rounded-lg border-2 border-[#365B43] bg-[#D1E2CE] dark:bg-[#0F1C14] px-3 py-2 cursor-pointer">
                    <span className="text-xs font-semibold text-[#1E3B2A] dark:text-[#EFE9DB]">Bottom Teeth</span>
                    <input
                      type="checkbox"
                      checked={bp.teeth.showBottom}
                      onChange={(e) => patchBp({ teeth: { ...bp.teeth, showBottom: e.target.checked } }, true)}
                      className="w-4 h-4 accent-[#2BB673]"
                    />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                  <SliderRow label="Tooth Size" value={bp.teeth.size} min={0.4} max={2.0} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ teeth: { ...bp.teeth, size: v } })} />
                  <SliderRow label="Sharp vs Dull" value={bp.teeth.sharpness} min={0} max={1} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ teeth: { ...bp.teeth, sharpness: v } })} />
                  <SliderRow label="Lateral Spread" value={bp.teeth.spreadX} min={0.4} max={1.55} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ teeth: { ...bp.teeth, spreadX: v } })} />
                  <SliderRow label="Left / Right" value={bp.teeth.offsetX} min={-0.06} max={0.06} step={0.002} unit="m" decimals={3} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ teeth: { ...bp.teeth, offsetX: v } })} />
                  <SliderRow label="Up / Down" value={bp.teeth.offsetY} min={-0.06} max={0.06} step={0.002} unit="m" decimals={3} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ teeth: { ...bp.teeth, offsetY: v } })} />
                  <SliderRow label="Fwd / Back" value={bp.teeth.offsetZ} min={-0.03} max={0.06} step={0.002} unit="m" decimals={3} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ teeth: { ...bp.teeth, offsetZ: v } })} />
                  <SliderRow label="Top Teeth Y" value={bp.teeth.topOffsetY} min={-0.04} max={0.04} step={0.002} unit="m" decimals={3} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ teeth: { ...bp.teeth, topOffsetY: v } })} />
                  <SliderRow label="Bottom Teeth Y" value={bp.teeth.bottomOffsetY} min={-0.04} max={0.04} step={0.002} unit="m" decimals={3} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ teeth: { ...bp.teeth, bottomOffsetY: v } })} />
                </div>
                <ColorField label="Tooth Color" value={bp.teeth.color} onChange={(c) => patchBp({ teeth: { ...bp.teeth, color: c } })} />
              </>
            )}
          </div>
        );
      case 'eyebrows':
        return (
          <div className="space-y-3">
            <label className="flex items-center justify-between rounded-lg border-2 border-[#365B43] bg-[#D1E2CE] dark:bg-[#0F1C14] px-3 py-2 cursor-pointer">
              <span className="text-xs font-semibold text-[#1E3B2A] dark:text-[#EFE9DB]">
                Enable Sculpted Eyebrows
              </span>
              <input
                type="checkbox"
                checked={bp.eyebrows.enabled}
                onChange={(e) => patchBp({ eyebrows: { ...bp.eyebrows, enabled: e.target.checked } }, true)}
                className="w-4 h-4 accent-[#2BB673]"
              />
            </label>
            {bp.eyebrows.enabled && (
              <>
                <div>
                  <div className="text-[11px] font-medium text-[#3C5C47] dark:text-[#CBE0D2] mb-1">
                    Eyebrow Mood Expression
                  </div>
                  <div className="grid grid-cols-5 gap-1">
                    {EXPRESSION_MOOD_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => patchBp({ eyebrows: { ...bp.eyebrows, mood: opt.id } }, true)}
                        className={`px-1.5 py-1.5 rounded-lg text-[11px] font-semibold border whitespace-nowrap ${
                          bp.eyebrows.mood === opt.id
                            ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                            : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43] text-[#1E3B2A] dark:text-[#DCE8DC] hover:border-[#F3C454]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                  <SliderRow label="Brow Width" value={bp.eyebrows.width} min={0.03} max={0.18} step={0.004} unit="m" decimals={3} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ eyebrows: { ...bp.eyebrows, width: v } })} />
                  <SliderRow label="Thickness" value={bp.eyebrows.thickness} min={0.006} max={0.036} step={0.002} unit="m" decimals={3} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ eyebrows: { ...bp.eyebrows, thickness: v } })} />
                  <SliderRow label="Arch Curve" value={bp.eyebrows.arch} min={-0.6} max={1.0} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ eyebrows: { ...bp.eyebrows, arch: v } })} />
                  <SliderRow label="Tilt Angle" value={bp.eyebrows.tiltDeg} min={-35} max={45} step={1} unit="°" decimals={0} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ eyebrows: { ...bp.eyebrows, tiltDeg: v } })} />
                  <SliderRow label="Eye Spacing" value={bp.eyebrows.spacing} min={0.02} max={0.18} step={0.004} unit="m" decimals={3} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ eyebrows: { ...bp.eyebrows, spacing: v } })} />
                  <SliderRow label="Height Offset" value={bp.eyebrows.height} min={-0.02} max={0.18} step={0.004} unit="m" decimals={3} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ eyebrows: { ...bp.eyebrows, height: v } })} />
                </div>
                <ColorField label="Eyebrow Color" value={bp.eyebrows.color} onChange={(c) => patchBp({ eyebrows: { ...bp.eyebrows, color: c } })} />
              </>
            )}
          </div>
        );
      case 'browRidge':
        return (
          <div className="space-y-3">
            <label className="flex items-center justify-between rounded-lg border-2 border-[#365B43] bg-[#D1E2CE] dark:bg-[#0F1C14] px-3 py-2 cursor-pointer">
              <span className="text-xs font-semibold text-[#1E3B2A] dark:text-[#EFE9DB]">
                Enable Supraorbital Brow Ridge
              </span>
              <input
                type="checkbox"
                checked={bp.browRidge.enabled}
                onChange={(e) => patchBp({ browRidge: { ...bp.browRidge, enabled: e.target.checked } }, true)}
                className="w-4 h-4 accent-[#2BB673]"
              />
            </label>
            {bp.browRidge.enabled && (
              <>
                <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                  <SliderRow label="Eye Hug Size" value={bp.browRidge.size} min={0.65} max={1.55} step={0.02} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ browRidge: { ...bp.browRidge, size: v } })} />
                  <SliderRow label="Forward Overhang" value={bp.browRidge.depth} min={0.2} max={2.2} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ browRidge: { ...bp.browRidge, depth: v } })} />
                  <SliderRow label="Ridge Height Y" value={bp.browRidge.posY} min={-0.04} max={0.04} step={0.002} unit="m" decimals={3} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ browRidge: { ...bp.browRidge, posY: v } })} />
                  <SliderRow label="Hood Thickness" value={bp.browRidge.thickness} min={0.3} max={2.0} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ browRidge: { ...bp.browRidge, thickness: v } })} />
                  <SliderRow label="Edge Roll" value={bp.browRidge.edgeThickness} min={0.25} max={2.0} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ browRidge: { ...bp.browRidge, edgeThickness: v } })} />
                  <SliderRow label="Horizontal Width" value={bp.browRidge.width} min={0.65} max={1.7} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ browRidge: { ...bp.browRidge, width: v } })} />
                  <SliderRow label="Arc Span" value={bp.browRidge.span} min={0.45} max={1.55} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ browRidge: { ...bp.browRidge, span: v } })} />
                  <SliderRow label="Forehead Blend" value={bp.browRidge.backTaper} min={0.35} max={2.0} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ browRidge: { ...bp.browRidge, backTaper: v } })} />
                  <SliderRow label="Corner Taper" value={bp.browRidge.tipTaper} min={0.25} max={1.65} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ browRidge: { ...bp.browRidge, tipTaper: v } })} />
                  <SliderRow label="Crest Sharpness" value={bp.browRidge.sharpness} min={0} max={1} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ browRidge: { ...bp.browRidge, sharpness: v } })} />
                  <SliderRow label="Fierce Tilt" value={bp.browRidge.tiltDeg} min={-32} max={32} step={1} unit="°" decimals={0} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ browRidge: { ...bp.browRidge, tiltDeg: v } })} />
                </div>
                <ColorField label="Brow Ridge Color" value={bp.browRidge.color} onChange={(c) => patchBp({ browRidge: { ...bp.browRidge, color: c } })} />
              </>
            )}
          </div>
        );
      case 'ears':
        return (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-1.5">
              {EAR_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => patchBp({ ears: { ...bp.ears, style: opt.id } }, true)}
                  className={`px-2 py-1.5 rounded-lg text-[11px] font-medium border whitespace-nowrap ${
                    bp.ears.style === opt.id
                      ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                      : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43] text-[#1E3B2A] dark:text-[#DCE8DC] hover:border-[#F3C454]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {bp.ears.style !== 'none' && (
              <>
                <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                  <SliderRow label="Ear Size" value={bp.ears.size} min={0.4} max={2.0} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ ears: { ...bp.ears, size: v } })} />
                  <SliderRow label="Ear Length" value={bp.ears.lengthScale ?? 1.0} min={0.45} max={2.0} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ ears: { ...bp.ears, lengthScale: v } })} />
                  <SliderRow label="Ear Thickness" value={bp.ears.thickness ?? 1.0} min={0.4} max={2.4} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ ears: { ...bp.ears, thickness: v } })} />
                  <SliderRow label="Base Width" value={bp.ears.baseScale ?? 1.0} min={0.5} max={1.85} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ ears: { ...bp.ears, baseScale: v } })} />
                  <SliderRow label="Tip Width" value={bp.ears.tipScale ?? 1.0} min={0.3} max={1.85} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ ears: { ...bp.ears, tipScale: v } })} />
                  <SliderRow label="Pointiness" value={bp.ears.pointiness ?? 0.5} min={0} max={1} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ ears: { ...bp.ears, pointiness: v } })} />
                  <SliderRow label="Inner Canal Size" value={bp.ears.innerScale ?? 0.65} min={0.25} max={0.95} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ ears: { ...bp.ears, innerScale: v } })} />
                  <SliderRow label="Inner Cup Depth" value={bp.ears.innerDepth ?? 0.28} min={0} max={0.85} step={0.04} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ ears: { ...bp.ears, innerDepth: v } })} />
                  <SliderRow label="Curve Softening" value={bp.ears.softness ?? 0.2} min={0} max={1} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ ears: { ...bp.ears, softness: v } })} />
                  <SliderRow label="Tilt Forward" value={bp.ears.tiltDeg} min={-45} max={45} step={1} unit="°" decimals={0} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ ears: { ...bp.ears, tiltDeg: v } })} />
                  <SliderRow label="Outward Spread" value={bp.ears.spreadDeg} min={0} max={70} step={1} unit="°" decimals={0} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ ears: { ...bp.ears, spreadDeg: v } })} />
                  <SliderRow label="Offset X" value={bp.ears.offsetX ?? 0} min={-0.1} max={0.12} step={0.005} unit="m" onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ ears: { ...bp.ears, offsetX: v } })} />
                  <SliderRow label="Offset Y" value={bp.ears.offsetY} min={-0.12} max={0.14} step={0.005} unit="m" onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ ears: { ...bp.ears, offsetY: v } })} />
                  <SliderRow label="Offset Z" value={bp.ears.offsetZ} min={-0.14} max={0.14} step={0.005} unit="m" onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ ears: { ...bp.ears, offsetZ: v } })} />
                </div>
                <ColorField label="Outer Ear" value={bp.ears.color} onChange={(c) => patchBp({ ears: { ...bp.ears, color: c } })} />
                <ColorField label="Inner Ear" value={bp.ears.innerColor} onChange={(c) => patchBp({ ears: { ...bp.ears, innerColor: c } })} />
              </>
            )}
          </div>
        );
      case 'horns':
        return (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-1.5">
              {HORN_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => patchBp({ hornStyle: opt.id }, true)}
                  className={`px-2 py-1.5 rounded-lg text-[11px] font-medium border whitespace-nowrap ${
                    bp.hornStyle === opt.id
                      ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                      : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43] text-[#1E3B2A] dark:text-[#DCE8DC] hover:border-[#F3C454]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {bp.hornStyle !== 'none' && (
              <>
                <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                  <SliderRow label="Length" value={bp.horns.length} min={0.1} max={0.85} step={0.01} unit="m" onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ horns: { ...bp.horns, length: v } })} />
                  <SliderRow label="Thickness" value={bp.horns.thickness} min={0.45} max={2.0} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ horns: { ...bp.horns, thickness: v } })} />
                  <SliderRow label="Tip Softening" value={bp.horns.softness ?? 0.14} min={0} max={1} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ horns: { ...bp.horns, softness: v } })} />
                  <SliderRow label="Sweep Back" value={bp.horns.sweepDeg} min={-20} max={70} step={1} unit="°" decimals={0} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ horns: { ...bp.horns, sweepDeg: v } })} />
                  <SliderRow label="Spread X" value={bp.horns.spreadX} min={0.02} max={0.22} step={0.005} unit="m" onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ horns: { ...bp.horns, spreadX: v } })} />
                  <SliderRow label="Offset Y" value={bp.horns.offsetY} min={-0.12} max={0.15} step={0.005} unit="m" onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ horns: { ...bp.horns, offsetY: v } })} />
                  <SliderRow label="Offset Z" value={bp.horns.offsetZ} min={-0.18} max={0.18} step={0.005} unit="m" onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ horns: { ...bp.horns, offsetZ: v } })} />
                </div>
                <ColorField label="Horn Color" value={bp.horns.color} onChange={(c) => patchBp({ horns: { ...bp.horns, color: c } })} />
              </>
            )}
          </div>
        );
      case 'frontLegs':
        return renderLegPairInspector('frontLegs', 'Front');
      case 'rearLegs':
        return renderLegPairInspector('rearLegs', 'Rear');
      case 'midLegs':
        return renderLegPairInspector('midLegs', 'Middle');
      case 'wings':
        return (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-1.5">
              {WING_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => patchBp({ wingStyle: opt.id, canFly: opt.id !== 'none' ? bp.canFly : false }, true)}
                  className={`px-2 py-1.5 rounded-lg text-[11px] font-medium border whitespace-nowrap ${
                    bp.wingStyle === opt.id
                      ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                      : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43] text-[#1E3B2A] dark:text-[#DCE8DC] hover:border-[#F3C454]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {bp.wingStyle !== 'none' && (
              <>
                <label className="flex items-center justify-between rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 cursor-pointer">
                  <div>
                    <div className="text-xs font-semibold text-sky-700 dark:text-sky-300">Hover &amp; Fly in Play Mode</div>
                    <div className="text-[10px] text-sky-600/80 dark:text-sky-300/70">Flaps continuously above ground</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={bp.canFly}
                    onChange={(e) => patchBp({ canFly: e.target.checked }, true)}
                    className="w-4 h-4 accent-sky-500"
                  />
                </label>
                <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                  <SliderRow label="Wingspan" value={bp.wings.span} min={0.4} max={2.2} step={0.05} unit="m" onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ wings: { ...bp.wings, span: v } })} />
                  <SliderRow label="Chord Width" value={bp.wings.chordWidth} min={0.25} max={1.0} step={0.02} unit="m" onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ wings: { ...bp.wings, chordWidth: v } })} />
                  <SliderRow label="Sweep Back" value={bp.wings.sweepBackDeg} min={-15} max={60} step={1} unit="°" decimals={0} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ wings: { ...bp.wings, sweepBackDeg: v } })} />
                  <SliderRow label="Lift Angle" value={bp.wings.liftDeg} min={-25} max={55} step={1} unit="°" decimals={0} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ wings: { ...bp.wings, liftDeg: v } })} />
                  <SliderRow label="Outer Fold" value={bp.wings.foldDeg} min={-35} max={45} step={1} unit="°" decimals={0} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ wings: { ...bp.wings, foldDeg: v } })} />
                  <SliderRow label="Ribs / Feathers" value={bp.wings.ribCount} min={3} max={6} step={1} decimals={0} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ wings: { ...bp.wings, ribCount: v } })} />
                  <SliderRow label="Membrane Opacity" value={bp.wings.membraneOpacity ?? 0.76} min={0.2} max={0.98} step={0.02} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ wings: { ...bp.wings, membraneOpacity: v } })} />
                  <SliderRow label="Mount X" value={bp.wings.offsetX} min={0.05} max={0.35} step={0.01} unit="m" onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ wings: { ...bp.wings, offsetX: v } })} />
                  <SliderRow label="Mount Y" value={bp.wings.offsetY} min={-0.08} max={0.28} step={0.01} unit="m" onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ wings: { ...bp.wings, offsetY: v } })} />
                  <SliderRow label="Mount Z" value={bp.wings.offsetZ} min={-0.3} max={0.25} step={0.01} unit="m" onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ wings: { ...bp.wings, offsetZ: v } })} />
                </div>
                <div className="space-y-1.5">
                  <ColorField label="Membrane / Feather" value={bp.wings.wingColor} onChange={(c) => patchBp({ wings: { ...bp.wings, wingColor: c }, wingColor: c })} />
                  <ColorField label="Wing Bone" value={bp.wings.boneColor} onChange={(c) => patchBp({ wings: { ...bp.wings, boneColor: c } })} />
                  <ColorField label="Wing Tip" value={bp.wings.tipColor} onChange={(c) => patchBp({ wings: { ...bp.wings, tipColor: c } })} />
                </div>
              </>
            )}
          </div>
        );
      case 'tail':
        return (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-1.5">
              {TAIL_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => patchBp({ tailStyle: opt.id }, true)}
                  className={`px-2 py-1.5 rounded-lg text-[11px] font-medium border whitespace-nowrap ${
                    bp.tailStyle === opt.id
                      ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                      : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43] text-[#1E3B2A] dark:text-[#DCE8DC] hover:border-[#F3C454]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {bp.tailStyle !== 'none' && (
              <>
                <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                  <SliderRow label="Segments" value={bp.tail.segments} min={2} max={5} step={1} decimals={0} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateSegmentPart('tail', { segments: v })} />
                  <SliderRow label="Tail Pitch" value={bp.tail.pitchDeg ?? 0} min={-55} max={75} step={1} unit="°" decimals={0} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateSegmentPart('tail', { pitchDeg: v })} />
                  <SliderRow label="Curl Up" value={bp.tail.curlUp} min={-0.6} max={1.4} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateSegmentPart('tail', { curlUp: v })} />
                  <SliderRow label="S-Curve Sway" value={bp.tail.sCurve ?? 0} min={-1} max={1} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateSegmentPart('tail', { sCurve: v })} />
                  <SliderRow label="Tip Curl" value={bp.tail.tipCurl ?? 0} min={-1} max={1.2} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateSegmentPart('tail', { tipCurl: v })} />
                  <SliderRow label="Tip Feature Scale" value={bp.tail.tipScale} min={0.5} max={2.0} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => updateSegmentPart('tail', { tipScale: v })} />
                </div>
                <ColorField label="Tail Tip Color" value={bp.tail.tipColor} onChange={(c) => updateSegmentPart('tail', { tipColor: c })} />
                {renderSegmentSculptControls('tail', bp.tail, { maxLen: 1.4, maxRad: 0.35 })}
              </>
            )}
          </div>
        );
      case 'spikes':
        return (
          <div className="space-y-3">
            <label className="flex items-center justify-between rounded-lg border-2 border-[#365B43] bg-[#D1E2CE] dark:bg-[#0F1C14] px-3 py-2 cursor-pointer">
              <span className="text-xs font-semibold text-[#1E3B2A] dark:text-[#EFE9DB]">
                Enable Dorsal Spikes / Armor
              </span>
              <input
                type="checkbox"
                checked={bp.spikes.enabled}
                onChange={(e) => patchBp({ spikes: { ...bp.spikes, enabled: e.target.checked }, spineSpikes: e.target.checked }, true)}
                className="w-4 h-4 accent-[#2BB673]"
              />
            </label>
            {bp.spikes.enabled && (
              <>
                <div className="grid grid-cols-2 gap-1.5">
                  {SPIKE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => patchBp({ spikes: { ...bp.spikes, style: opt.id } }, true)}
                      className={`px-2 py-1.5 rounded-lg text-[11px] font-medium border whitespace-nowrap ${
                        bp.spikes.style === opt.id
                          ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                          : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43] text-[#1E3B2A] dark:text-[#DCE8DC] hover:border-[#F3C454]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                  <SliderRow label="Spike Count" value={bp.spikes.count} min={2} max={14} step={1} decimals={0} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ spikes: { ...bp.spikes, count: v } })} />
                  <SliderRow label="Length" value={bp.spikes.length} min={0.05} max={0.38} step={0.01} unit="m" onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ spikes: { ...bp.spikes, length: v } })} />
                  <SliderRow label="Thickness" value={bp.spikes.thickness} min={0.45} max={2.8} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ spikes: { ...bp.spikes, thickness: v } })} />
                  <SliderRow label="Sink Into Body" value={bp.spikes.sinkDepth ?? 0.016} min={0} max={0.12} step={0.004} unit="m" decimals={3} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ spikes: { ...bp.spikes, sinkDepth: v } })} />
                  <SliderRow label="Curve Softening" value={bp.spikes.softness ?? 0.2} min={0} max={1} step={0.05} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ spikes: { ...bp.spikes, softness: v } })} />
                  <SliderRow label="Sweep Angle" value={bp.spikes.sweepDeg} min={-15} max={70} step={1} unit="°" decimals={0} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ spikes: { ...bp.spikes, sweepDeg: v } })} />
                  <SliderRow label="Spine Start" value={bp.spikes.startFrac} min={0} max={0.6} step={0.02} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ spikes: { ...bp.spikes, startFrac: v } })} />
                  <SliderRow label="Spine End" value={bp.spikes.endFrac} min={0.4} max={1} step={0.02} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ spikes: { ...bp.spikes, endFrac: v } })} />
                </div>
                <ColorField label="Spike Base" value={bp.spikes.color} onChange={(c) => patchBp({ spikes: { ...bp.spikes, color: c } })} />
                <ColorField label="Spike Crest Tip" value={bp.spikes.tipColor} onChange={(c) => patchBp({ spikes: { ...bp.spikes, tipColor: c } })} />
              </>
            )}
          </div>
        );
      case 'coat': {
        const isFeathers = bp.surfaceCoat.mode.startsWith('feathers');
        const isFur = bp.surfaceCoat.mode.startsWith('fur');
        const is3DTufts = isFeathers || isFur;
        return (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-1.5">
              {COAT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => patchBp({ surfaceCoat: { ...bp.surfaceCoat, mode: opt.id } }, true)}
                  className={`px-2 py-1.5 rounded-lg text-[11px] font-medium border whitespace-nowrap transition-colors ${
                    bp.surfaceCoat.mode === opt.id
                      ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18] shadow-sm'
                      : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43] text-[#1E3B2A] dark:text-[#DCE8DC] hover:border-[#F3C454]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {bp.surfaceCoat.mode !== 'none' && (
              <>
                <div className="pt-1 text-[10px] font-semibold uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB8A5]">
                  {isFeathers ? 'Avian Plumage Controls' : isFur ? 'Physical 3D Fur Dynamics' : 'Scale Pattern Controls'}
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                  <SliderRow
                    label={isFeathers ? 'Feather Length' : isFur ? 'Fur Length' : 'Relief Depth'}
                    value={bp.surfaceCoat.furLength ?? 1.0}
                    min={0.35}
                    max={2.4}
                    step={0.05}
                    decimals={2}
                    onDragStart={() => setIsSliderActive(true)}
                    onDragEnd={() => setIsSliderActive(false)}
                    onChange={(v) => patchBp({ surfaceCoat: { ...bp.surfaceCoat, furLength: v } })}
                  />
                  <SliderRow
                    label={isFeathers ? 'Vane & Quill Width' : isFur ? 'Strand Thickness' : 'Scale Thickness'}
                    value={bp.surfaceCoat.furThickness ?? 1.0}
                    min={0.35}
                    max={2.4}
                    step={0.05}
                    decimals={2}
                    onDragStart={() => setIsSliderActive(true)}
                    onDragEnd={() => setIsSliderActive(false)}
                    onChange={(v) => patchBp({ surfaceCoat: { ...bp.surfaceCoat, furThickness: v } })}
                  />
                  <SliderRow
                    label={isFeathers ? 'Contour Hug ↔ Downy' : isFur ? 'Contour Hug ↔ Fluff' : 'Bevel Softness'}
                    value={bp.surfaceCoat.furSoftness ?? 0.36}
                    min={0}
                    max={1.0}
                    step={0.05}
                    decimals={2}
                    onDragStart={() => setIsSliderActive(true)}
                    onDragEnd={() => setIsSliderActive(false)}
                    onChange={(v) => patchBp({ surfaceCoat: { ...bp.surfaceCoat, furSoftness: v } })}
                  />
                  <SliderRow
                    label="Tuft Density"
                    value={bp.surfaceCoat.density ?? 1.0}
                    min={0.25}
                    max={2.0}
                    step={0.05}
                    decimals={2}
                    onDragStart={() => setIsSliderActive(true)}
                    onDragEnd={() => setIsSliderActive(false)}
                    onChange={(v) => patchBp({ surfaceCoat: { ...bp.surfaceCoat, density: v } })}
                  />
                  <SliderRow
                    label={isFeathers ? 'Feather Cluster Scale' : isFur ? 'Tuft Scale' : 'Scale Size'}
                    value={bp.surfaceCoat.scaleSize ?? 1.0}
                    min={0.4}
                    max={2.2}
                    step={0.05}
                    decimals={2}
                    onDragStart={() => setIsSliderActive(true)}
                    onDragEnd={() => setIsSliderActive(false)}
                    onChange={(v) => patchBp({ surfaceCoat: { ...bp.surfaceCoat, scaleSize: v } })}
                  />
                  <SliderRow
                    label={isFeathers ? 'Feather Clustering' : isFur ? 'Fur Clumpiness' : 'Scale Overlap'}
                    value={bp.surfaceCoat.clumpiness ?? 0.45}
                    min={0}
                    max={1.0}
                    step={0.05}
                    decimals={2}
                    onDragStart={() => setIsSliderActive(true)}
                    onDragEnd={() => setIsSliderActive(false)}
                    onChange={(v) => patchBp({ surfaceCoat: { ...bp.surfaceCoat, clumpiness: v } })}
                  />
                  <SliderRow
                    label="Tip Highlight Blend"
                    value={bp.surfaceCoat.tipBlend ?? 0.62}
                    min={0}
                    max={1.0}
                    step={0.05}
                    decimals={2}
                    onDragStart={() => setIsSliderActive(true)}
                    onDragEnd={() => setIsSliderActive(false)}
                    onChange={(v) => patchBp({ surfaceCoat: { ...bp.surfaceCoat, tipBlend: v } })}
                  />
                  <SliderRow
                    label="Relief Intensity"
                    value={bp.surfaceCoat.intensity ?? 1.0}
                    min={0.05}
                    max={1.0}
                    step={0.02}
                    decimals={2}
                    onDragStart={() => setIsSliderActive(true)}
                    onDragEnd={() => setIsSliderActive(false)}
                    onChange={(v) => patchBp({ surfaceCoat: { ...bp.surfaceCoat, intensity: v } })}
                  />
                </div>

                {is3DTufts && (
                  <div className="pt-2 border-t-2 border-[#365B43]/50 space-y-2">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB8A5]">
                      Regional Proportions
                    </div>
                    <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                      <SliderRow
                        label={isFeathers ? 'Head / Crest Feathers' : 'Head & Muzzle Fur'}
                        value={bp.surfaceCoat.faceLengthScale ?? 0.52}
                        min={0.1}
                        max={1.6}
                        step={0.05}
                        decimals={2}
                        onDragStart={() => setIsSliderActive(true)}
                        onDragEnd={() => setIsSliderActive(false)}
                        onChange={(v) => patchBp({ surfaceCoat: { ...bp.surfaceCoat, faceLengthScale: v } })}
                      />
                      <SliderRow
                        label={isFeathers ? 'Breast & Torso Plumage' : 'Chest & Torso Fur'}
                        value={bp.surfaceCoat.torsoLengthScale ?? 1.1}
                        min={0.2}
                        max={2.0}
                        step={0.05}
                        decimals={2}
                        onDragStart={() => setIsSliderActive(true)}
                        onDragEnd={() => setIsSliderActive(false)}
                        onChange={(v) => patchBp({ surfaceCoat: { ...bp.surfaceCoat, torsoLengthScale: v } })}
                      />
                      <SliderRow
                        label={isFeathers ? 'Leg Covert Feathers' : 'Legs & Paws Fur'}
                        value={bp.surfaceCoat.limbLengthScale ?? 0.95}
                        min={0.2}
                        max={2.0}
                        step={0.05}
                        decimals={2}
                        onDragStart={() => setIsSliderActive(true)}
                        onDragEnd={() => setIsSliderActive(false)}
                        onChange={(v) => patchBp({ surfaceCoat: { ...bp.surfaceCoat, limbLengthScale: v } })}
                      />
                      <SliderRow
                        label={isFeathers ? 'Tail Feathers' : 'Tail Fur Length'}
                        value={bp.surfaceCoat.tailLengthScale ?? 1.25}
                        min={0.2}
                        max={2.2}
                        step={0.05}
                        decimals={2}
                        onDragStart={() => setIsSliderActive(true)}
                        onDragEnd={() => setIsSliderActive(false)}
                        onChange={(v) => patchBp({ surfaceCoat: { ...bp.surfaceCoat, tailLengthScale: v } })}
                      />
                      <SliderRow
                        label="Belly Fur Length"
                        value={bp.surfaceCoat.bellyFurLength ?? bp.surfaceCoat.torsoLengthScale ?? 1.0}
                        min={0.1}
                        max={2.2}
                        step={0.05}
                        decimals={2}
                        onDragStart={() => setIsSliderActive(true)}
                        onDragEnd={() => setIsSliderActive(false)}
                        onChange={(v) => patchBp({ surfaceCoat: { ...bp.surfaceCoat, bellyFurLength: v } })}
                      />
                      <SliderRow
                        label="Belly Fur Density"
                        value={bp.surfaceCoat.bellyFurDensity ?? 1.0}
                        min={0.0}
                        max={2.2}
                        step={0.05}
                        decimals={2}
                        onDragStart={() => setIsSliderActive(true)}
                        onDragEnd={() => setIsSliderActive(false)}
                        onChange={(v) => patchBp({ surfaceCoat: { ...bp.surfaceCoat, bellyFurDensity: v } })}
                      />
                    </div>

                    {/* Fur Density Map 3D Brush */}
                    {(() => {
                      const densityStrokes = bp.surfaceCoat.furDensityStrokes ?? [];
                      return (
                        <div className="mt-2 p-2.5 rounded-xl bg-emerald-500/8 border border-emerald-500/30 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <div className="text-[11px] font-bold text-emerald-600 dark:text-emerald-300 flex items-center gap-1.5">
                                <Paintbrush size={12} />
                                <span>Fur Density Map Brush</span>
                                {densityStrokes.length > 0 && (
                                  <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/20 text-[9.5px]">
                                    {densityStrokes.length}
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-[#3C5C47] dark:text-[#9CB8A5]">
                                Paint over body to thicken coat or expose bare skin
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setDensityPaintTool('paint');
                                setDensityPaintActive((v) => !v);
                              }}
                              className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold transition-colors shrink-0 ${
                                densityPaintActive
                                  ? 'bg-emerald-500 text-white shadow-xs'
                                  : 'bg-[#E6F0E4] dark:bg-[#15251B] border-2 border-[#365B43] hover:border-emerald-400 text-[#1E3B2A] dark:text-[#EFE9DB]'
                              }`}
                            >
                              {densityPaintActive ? 'Brushing Active' : 'Paint Map'}
                            </button>
                          </div>

                          {densityPaintActive && (
                            <div className="space-y-2 pt-1.5 border-t border-emerald-500/20">
                              <div className="grid grid-cols-2 gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDensityPaintTool('paint');
                                    setDensityBrush((b) => ({ ...b, mode: 'add' }));
                                  }}
                                  className={`py-1 px-2 rounded-lg text-[10.5px] font-bold border ${
                                    densityPaintTool === 'paint' && densityBrush.mode === 'add'
                                      ? 'bg-emerald-500 text-white border-emerald-500'
                                      : 'bg-[#E6F0E4] dark:bg-[#15251B] border-[#365B43] text-[#1E3B2A] dark:text-[#EFE9DB] hover:border-[#F3C454]'
                                  }`}
                                >
                                  + Add Fur (Fill Gaps)
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDensityPaintTool('paint');
                                    setDensityBrush((b) => ({ ...b, mode: 'remove' }));
                                  }}
                                  className={`py-1 px-2 rounded-lg text-[10.5px] font-bold border ${
                                    densityPaintTool === 'paint' && densityBrush.mode === 'remove'
                                      ? 'bg-amber-500 text-white border-amber-500'
                                      : 'bg-[#E6F0E4] dark:bg-[#15251B] border-[#365B43] text-[#1E3B2A] dark:text-[#EFE9DB] hover:border-[#F3C454]'
                                  }`}
                                >
                                  - Thin / Bare Skin
                                </button>
                              </div>

                              <div className="grid grid-cols-2 gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDensityPaintTool((t) => (t === 'paint' ? 'orbit' : 'paint'))
                                  }
                                  className={`py-1 px-2 rounded-lg text-[10px] font-bold border ${
                                    densityPaintTool === 'orbit'
                                      ? 'bg-[#F3C454] text-[#171C18] border-[#2F503B]'
                                      : 'bg-[#E6F0E4] dark:bg-[#15251B] border-[#365B43] text-[#1E3B2A] dark:text-[#EFE9DB] hover:border-[#F3C454]'
                                  }`}
                                >
                                  {densityPaintTool === 'orbit' ? 'Orbiting (Click to Brush)' : 'Rotate View / Orbit'}
                                </button>
                                <label className="flex items-center justify-center gap-1.5 py-1 px-2 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border-2 border-[#365B43] text-[10px] font-bold cursor-pointer text-[#1E3B2A] dark:text-[#EFE9DB]">
                                  <input
                                    type="checkbox"
                                    checked={densityHeatmapVisible}
                                    onChange={(e) => setDensityHeatmapVisible(e.target.checked)}
                                    className="accent-emerald-500"
                                  />
                                  <span>Density Heatmap</span>
                                </label>
                              </div>

                              <SliderRow
                                label="Brush Size"
                                value={densityBrush.radius}
                                min={0.04}
                                max={0.45}
                                step={0.01}
                                unit="m"
                                onChange={(val) => setDensityBrush((b) => ({ ...b, radius: val }))}
                              />
                              <SliderRow
                                label="Brush Strength"
                                value={densityBrush.strength}
                                min={0.15}
                                max={1.0}
                                step={0.05}
                                onChange={(val) => setDensityBrush((b) => ({ ...b, strength: val }))}
                              />

                              <div className="flex items-center justify-between gap-1.5 pt-0.5">
                                <label className="flex items-center gap-1.5 text-[10.5px] font-bold cursor-pointer text-[#1E3B2A] dark:text-[#EFE9DB]">
                                  <input
                                    type="checkbox"
                                    checked={densityBrush.mirrorX}
                                    onChange={(e) =>
                                      setDensityBrush((b) => ({ ...b, mirrorX: e.target.checked }))
                                    }
                                    className="accent-emerald-500"
                                  />
                                  <span>Mirror Left ↔ Right</span>
                                </label>
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={densityStrokes.length === 0}
                                    onClick={() => {
                                      if (densityStrokes.length === 0) return;
                                      const popped = densityStrokes[densityStrokes.length - 1];
                                      setDensityRedoStack((r) => [...r, popped]);
                                      patchBp(
                                        {
                                          surfaceCoat: {
                                            ...bp.surfaceCoat,
                                            furDensityStrokes: densityStrokes.slice(0, -1),
                                          },
                                        },
                                        true
                                      );
                                    }}
                                    className="px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border-2 border-[#365B43] text-[10px] font-bold disabled:opacity-40"
                                  >
                                    Undo
                                  </button>
                                  <button
                                    type="button"
                                    disabled={densityRedoStack.length === 0}
                                    onClick={() => {
                                      if (densityRedoStack.length === 0) return;
                                      const restored = densityRedoStack[densityRedoStack.length - 1];
                                      setDensityRedoStack((r) => r.slice(0, -1));
                                      patchBp(
                                        {
                                          surfaceCoat: {
                                            ...bp.surfaceCoat,
                                            furDensityStrokes: [...densityStrokes, restored],
                                          },
                                        },
                                        true
                                      );
                                    }}
                                    className="px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border-2 border-[#365B43] text-[10px] font-bold disabled:opacity-40"
                                  >
                                    Redo
                                  </button>
                                  <button
                                    type="button"
                                    disabled={densityStrokes.length === 0}
                                    onClick={() => {
                                      setDensityRedoStack([]);
                                      patchBp(
                                        {
                                          surfaceCoat: {
                                            ...bp.surfaceCoat,
                                            furDensityStrokes: [],
                                          },
                                        },
                                        true
                                      );
                                    }}
                                    className="px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border-2 border-[#365B43] text-[10px] font-bold text-red-500 disabled:opacity-40"
                                  >
                                    Clear
                                  </button>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                )}

                <div className="pt-2 border-t-2 border-[#365B43]/50 space-y-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB8A5]">
                    Coat Coloring
                  </div>
                  <ColorField
                    label={isFeathers ? 'Feather Tip Highlight' : 'Coat Tip Accent'}
                    value={bp.surfaceCoat.tipColor}
                    onChange={(c) => patchBp({ surfaceCoat: { ...bp.surfaceCoat, tipColor: c } })}
                  />
                  <label className="flex items-center justify-between rounded-lg border-2 border-[#365B43] bg-[#D1E2CE] dark:bg-[#0F1C14] px-3 py-2 cursor-pointer">
                    <span className="text-xs font-semibold text-[#1E3B2A] dark:text-[#EFE9DB]">
                      Custom Undercoat Base Color
                    </span>
                    <input
                      type="checkbox"
                      checked={Boolean(bp.surfaceCoat.useCustomBaseColor || bp.surfaceCoat.customBaseColorEnabled)}
                      onChange={(e) =>
                        patchBp(
                          {
                            surfaceCoat: {
                              ...bp.surfaceCoat,
                              useCustomBaseColor: e.target.checked,
                              customBaseColorEnabled: e.target.checked,
                            },
                          },
                          true
                        )
                      }
                      className="w-4 h-4 accent-[#2BB673]"
                    />
                  </label>
                  {(bp.surfaceCoat.useCustomBaseColor || bp.surfaceCoat.customBaseColorEnabled) && (
                    <ColorField
                      label="Undercoat Base Color"
                      value={bp.surfaceCoat.baseColor ?? '#6B5744'}
                      onChange={(c) => patchBp({ surfaceCoat: { ...bp.surfaceCoat, baseColor: c } })}
                    />
                  )}
                </div>
              </>
            )}
            <div className="pt-2 border-t-2 border-[#365B43]/50 space-y-2">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB8A5]">
                Global Body Scale &amp; Proportions
              </div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                <SliderRow label="Overall Scale" value={bp.scale} min={0.6} max={2.2} step={0.05} unit="x" onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ scale: v })} />
                <SliderRow label="Clay Blend K" value={bp.blendSmoothness} min={0.02} max={0.18} step={0.004} unit="m" decimals={3} onDragStart={() => setIsSliderActive(true)} onDragEnd={() => setIsSliderActive(false)} onChange={(v) => patchBp({ blendSmoothness: v })} />
              </div>
            </div>
          </div>
        );
      }
      case 'paint': {
        return (
          <VertexPaintInspector
            brush={paintBrush}
            onChangeBrush={setPaintBrush}
            interactionTool={paintTool}
            onChangeInteractionTool={setPaintTool}
            strokeCount={paintStrokes.length}
            canRedo={paintRedoStack.length > 0}
            onUndoStroke={() => {
              setPaintStrokes((prev) => {
                if (prev.length === 0) return prev;
                const popped = prev[prev.length - 1];
                setPaintRedoStack((r) => [popped, ...r]);
                return prev.slice(0, -1);
              });
            }}
            onRedoStroke={() => {
              setPaintRedoStack((prev) => {
                if (prev.length === 0) return prev;
                const [first, ...rest] = prev;
                setPaintStrokes((s) => [...s, first]);
                return rest;
              });
            }}
            onClearAllPaint={() => {
              setPaintStrokes([]);
              setPaintRedoStack([]);
            }}
            onAutoDapple={() => {
              const root = studioRef.current?.rig?.root;
              if (!root) return;
              const stroke = generateOrganicDappleStroke(
                root,
                paintBrush,
                Math.floor(Math.random() * 999999) + 1
              );
              if (stroke) {
                setPaintStrokes((prev) => [...prev, stroke]);
                setPaintRedoStack([]);
              }
            }}
            accentColor="#2BB673"
          />
        );
      }
      case 'combat': {
        const primMeta = MONSTER_ATTACK_BY_ID[bp.primaryAttack];
        const secMeta = MONSTER_ATTACK_BY_ID[bp.secondaryAttack];
        const abilityMeta = MONSTER_ABILITY_BY_ID[bp.specialAbility];
        return (
          <div className="space-y-3.5">
            {/* Primary Special Move */}
            <div className="rounded-xl border-2 border-[#365B43] bg-[#D1E2CE] dark:bg-[#0F1C14] p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-[#F7F3E9]">Primary Signature Move</div>
                  <div className="text-[10px] text-[#3C5C47] dark:text-[#9CB8A5]">{primMeta.element} &middot; {primMeta.description}</div>
                </div>
                <button
                  type="button"
                  onClick={() => triggerTestAttack('primary')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#2BB673] hover:bg-[#35C982] border-2 border-[#264733] text-white text-[11px] font-extrabold whitespace-nowrap shrink-0"
                >
                  <Play className="w-3 h-3" />
                  Test Move
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {MONSTER_ATTACK_CATALOG.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      patchBp({ primaryAttack: m.id, attackRange: m.defaultRange }, true);
                      playMoveSound(m.id);
                      setOneShotAttack({ attack: m.id, startedAt: performance.now() });
                      setPreviewAction('primaryAttack');
                    }}
                    className={`flex items-center justify-between px-2 py-1.5 rounded-lg text-[11px] font-medium border text-left transition-colors ${
                      bp.primaryAttack === m.id
                        ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18] font-bold'
                        : 'bg-[#E6F0E4] dark:bg-[#15251B] border-[#365B43] text-[#1E3B2A] dark:text-[#DCE8DC] hover:border-[#F3C454]'
                    }`}
                  >
                    <span className="truncate">{m.label}</span>
                    <span
                      className="w-2 h-2 rounded-full shrink-0 ml-1"
                      style={{ backgroundColor: m.color }}
                    />
                  </button>
                ))}
              </div>
            </div>

            {/* Secondary Move */}
            <div className="rounded-xl border-2 border-[#365B43] bg-[#D1E2CE] dark:bg-[#0F1C14] p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-[#F7F3E9]">Secondary Move</div>
                  <div className="text-[10px] text-[#3C5C47] dark:text-[#9CB8A5]">{secMeta.element} &middot; Alternates during battle</div>
                </div>
                <button
                  type="button"
                  onClick={() => triggerTestAttack('secondary')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] hover:border-[#F3C454] border-2 border-[#365B43] text-[#1E3B2A] dark:text-[#EFE9DB] text-[11px] font-extrabold whitespace-nowrap shrink-0"
                >
                  <Play className="w-3 h-3" />
                  Test 2nd
                </button>
              </div>
              <select
                value={bp.secondaryAttack}
                onChange={(e) => patchBp({ secondaryAttack: e.target.value as MonsterAttackType }, true)}
                className="w-full h-8 px-2.5 rounded-lg border-2 border-[#365B43] bg-[#E6F0E4] dark:bg-[#15251B] text-xs font-medium text-slate-900 dark:text-[#F7F3E9]"
              >
                {MONSTER_ATTACK_CATALOG.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label} ({m.element})
                  </option>
                ))}
              </select>
            </div>

            {/* Pokemon-Style Passive Ability */}
            <div className="rounded-xl border-2 border-[#365B43] bg-[#D1E2CE] dark:bg-[#0F1C14] p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900 dark:text-[#F7F3E9]">Special Passive Ability</span>
                <span className="text-[10px] font-black uppercase tracking-wider text-[#1E5C3B] dark:text-[#F3C454]">
                  {abilityMeta.tag}
                </span>
              </div>
              <select
                value={bp.specialAbility}
                onChange={(e) => patchBp({ specialAbility: e.target.value as MonsterAbilityId }, true)}
                className="w-full h-8 px-2.5 rounded-lg border-2 border-[#365B43] bg-[#E6F0E4] dark:bg-[#15251B] text-xs font-semibold text-slate-900 dark:text-[#F7F3E9]"
              >
                {MONSTER_ABILITY_CATALOG.map((ab) => (
                  <option key={ab.id} value={ab.id}>
                    {ab.label} ({ab.tag})
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-[#3C5C47] dark:text-[#9CB8A5] leading-relaxed">
                {abilityMeta.description}
              </p>
            </div>

            {/* Combat Tuning & Dialogue */}
            <div className="grid grid-cols-2 gap-x-3 gap-y-2">
              <SliderRow label="Attack Power" value={bp.attackPower} min={1} max={5} step={1} decimals={0} onChange={(v) => patchBp({ attackPower: v })} />
              <SliderRow label="Attack Range" value={bp.attackRange} min={1.8} max={12.5} step={0.2} unit="m" decimals={1} onChange={(v) => patchBp({ attackRange: v })} />
              <SliderRow label="Move Cooldown" value={bp.attackCooldown} min={0.6} max={3.2} step={0.1} unit="s" decimals={1} onChange={(v) => patchBp({ attackCooldown: v })} />
              <SliderRow label="Health" value={bp.health ?? 5} min={1} max={40} step={1} decimals={0} onChange={(v) => patchBp({ health: v })} />
              <SliderRow label="Speed" value={bp.speed ?? 4} min={1} max={8} step={1} decimals={0} onChange={(v) => patchBp({ speed: v })} />
              <SliderRow
                label="Action Variety"
                value={bp.baddieAI?.varietyFactor ?? 0.65}
                min={0}
                max={1}
                step={0.05}
                decimals={2}
                onChange={(v) =>
                  patchBp({
                    baddieAI: {
                      detectionMode: bp.baddieAI?.detectionMode ?? 'both',
                      aggroRange: bp.baddieAI?.aggroRange ?? 26,
                      sightAngleDeg: bp.baddieAI?.sightAngleDeg ?? 130,
                      territoryRadius: bp.baddieAI?.territoryRadius ?? 22,
                      patrolPattern: bp.baddieAI?.patrolPattern ?? 'orbit',
                      flightPattern: bp.baddieAI?.flightPattern ?? 'figure8',
                      flightAltitude: bp.baddieAI?.flightAltitude ?? (bp.canFly ? 4.0 : 0),
                      hoverAttackHeight: bp.baddieAI?.hoverAttackHeight ?? (bp.canFly ? 2.5 : 0),
                      primaryAction: bp.primaryAttack,
                      secondaryAction: bp.secondaryAttack,
                      ...bp.baddieAI,
                      varietyFactor: v,
                    },
                  })
                }
              />
              {bp.canFly && (
                <SliderRow
                  label="Flight Altitude"
                  value={bp.baddieAI?.flightAltitude ?? 4.0}
                  min={1.2}
                  max={9.0}
                  step={0.2}
                  unit="m"
                  decimals={1}
                  onChange={(v) =>
                    patchBp({
                      baddieAI: {
                        detectionMode: bp.baddieAI?.detectionMode ?? 'both',
                        aggroRange: bp.baddieAI?.aggroRange ?? 26,
                        sightAngleDeg: bp.baddieAI?.sightAngleDeg ?? 130,
                        territoryRadius: bp.baddieAI?.territoryRadius ?? 22,
                        patrolPattern: bp.baddieAI?.patrolPattern ?? 'orbit',
                        flightPattern: bp.baddieAI?.flightPattern ?? 'figure8',
                        hoverAttackHeight: bp.baddieAI?.hoverAttackHeight ?? 2.5,
                        varietyFactor: bp.baddieAI?.varietyFactor ?? 0.65,
                        primaryAction: bp.primaryAttack,
                        secondaryAction: bp.secondaryAttack,
                        ...bp.baddieAI,
                        flightAltitude: v,
                      },
                    })
                  }
                />
              )}
            </div>

            <div className="space-y-2">
              <div>
                <div className="text-[11px] font-medium text-[#3C5C47] dark:text-[#CBE0D2] mb-1">
                  Pre-Attack Windup Clue
                </div>
                <select
                  value={bp.baddieAI?.windupClueStyle ?? 'auto'}
                  onChange={(e) =>
                    patchBp({
                      baddieAI: {
                        detectionMode: bp.baddieAI?.detectionMode ?? 'both',
                        aggroRange: bp.baddieAI?.aggroRange ?? 26,
                        sightAngleDeg: bp.baddieAI?.sightAngleDeg ?? 130,
                        territoryRadius: bp.baddieAI?.territoryRadius ?? 22,
                        patrolPattern: bp.baddieAI?.patrolPattern ?? 'orbit',
                        flightPattern: bp.baddieAI?.flightPattern ?? 'figure8',
                        flightAltitude: bp.baddieAI?.flightAltitude ?? (bp.canFly ? 4.0 : 0),
                        hoverAttackHeight: bp.baddieAI?.hoverAttackHeight ?? (bp.canFly ? 2.5 : 0),
                        varietyFactor: bp.baddieAI?.varietyFactor ?? 0.65,
                        primaryAction: bp.primaryAttack,
                        secondaryAction: bp.secondaryAttack,
                        ...bp.baddieAI,
                        windupClueStyle: e.target.value as BaddieWindupClueStyle,
                      },
                    })
                  }
                  className="w-full h-8 px-2.5 rounded-lg border-2 border-[#365B43] bg-[#E6F0E4] dark:bg-[#15251B] text-xs font-medium text-slate-900 dark:text-[#F7F3E9]"
                >
                  {WINDUP_CLUE_OPTIONS.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
              {bp.canFly && (
                <label className="flex items-center justify-between gap-2 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 cursor-pointer">
                  <div>
                    <div className="text-xs font-semibold text-sky-700 dark:text-sky-300">
                      Land Between Air Attacks
                    </div>
                    <div className="text-[10px] text-sky-600/80 dark:text-sky-300/70">
                      Performs 1 aerial attack, hovers briefly, then lands before attacking again
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={bp.baddieAI?.landAfterAirAttack !== false}
                    onChange={(e) =>
                      patchBp({
                        baddieAI: {
                          detectionMode: bp.baddieAI?.detectionMode ?? 'both',
                          aggroRange: bp.baddieAI?.aggroRange ?? 26,
                          sightAngleDeg: bp.baddieAI?.sightAngleDeg ?? 130,
                          territoryRadius: bp.baddieAI?.territoryRadius ?? 22,
                          patrolPattern: bp.baddieAI?.patrolPattern ?? 'orbit',
                          flightPattern: bp.baddieAI?.flightPattern ?? 'figure8',
                          flightAltitude: bp.baddieAI?.flightAltitude ?? 4.0,
                          hoverAttackHeight: bp.baddieAI?.hoverAttackHeight ?? 2.5,
                          varietyFactor: bp.baddieAI?.varietyFactor ?? 0.65,
                          primaryAction: bp.primaryAttack,
                          secondaryAction: bp.secondaryAttack,
                          ...bp.baddieAI,
                          landAfterAirAttack: e.target.checked,
                        },
                      })
                    }
                    className="w-4 h-4 accent-sky-500 shrink-0"
                  />
                </label>
              )}
            </div>
            <div>
              <div className="text-[11px] font-medium text-[#3C5C47] dark:text-[#CBE0D2] mb-1">
                Battle Cry / Dialogue
              </div>
              <input
                type="text"
                value={bp.dialogue ?? ''}
                onChange={(e) => patchBp({ dialogue: e.target.value })}
                placeholder="Grrrr! Look out!"
                className="w-full h-8 px-2.5 rounded-lg border-2 border-[#365B43] bg-[#E6F0E4] dark:bg-[#15251B] text-xs text-slate-900 dark:text-[#F7F3E9]"
              />
            </div>
          </div>
        );
      }
    }
  };

  const activePartLabel =
    BODY_PART_GROUPS.flatMap((g) => g.items).find((i) => i.key === activePart)?.label ??
    String(activePart);

  const isSculptPart =
    activePart !== 'coat' && activePart !== 'paint' && activePart !== 'combat';

  const openTextureStudioForActivePart = () => {
    const activeColor =
      activePart === 'wings'
        ? wingSubPart === 'bone'
          ? bp.wings.boneColor
          : wingSubPart === 'tip'
            ? bp.wings.tipColor
            : bp.wingColor
        : bp.bodyColor;
    const nextCol = activeColor || bp.bodyColor;
    textureSettingsRef.current = { ...textureSettingsRef.current, color: nextCol };
    setTextureSettings((prev) => ({ ...prev, color: nextCol }));
    setTextureModalOpen(true);
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#C8DAC5] dark:bg-[#0A130D] text-slate-900 dark:text-[#EFE9DB] overflow-hidden">
      {/* CLEAN FLOATING TOP STUDIO BAR (MATCHING MOTION MAKER & CHARACTER MAKER) */}
      <header
        className={`shrink-0 mx-2.5 mt-2.5 px-3.5 py-2 rounded-2xl ${EMBOSSED_PANEL_CLASS} flex flex-wrap items-center justify-between gap-2 relative z-30`}
      >
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          {/* Studio Brand */}
          <div className="flex items-center gap-2 pr-2.5 border-r-2 border-[#365B43]/60 shrink-0">
            <div className="w-8 h-8 rounded-xl bg-[#F3C454] border-2 border-[#2F503B] text-[#171C18] flex items-center justify-center shadow-xs shrink-0">
              <PawPrint size={16} strokeWidth={2.5} />
            </div>
            <div className="leading-tight hidden sm:block">
              <div className="text-sm font-black uppercase tracking-wider text-slate-900 dark:text-[#F7F3E9]">
                Creature Maker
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
              onClick={() => {
                onClose();
                store.openCharacterMaker();
              }}
              className="px-2.5 py-1 rounded-lg text-xs font-extrabold text-slate-800 dark:text-[#DCE8DC] hover:bg-[#C3D8BF] dark:hover:bg-[#1B2F23] transition-colors whitespace-nowrap"
              title="Switch to Character Maker for two-footed characters"
            >
              Two-Footed
            </button>
            <button
              type="button"
              className="px-2.5 py-1 rounded-lg text-xs font-black bg-[#F3C454] text-[#171C18] border border-[#2F503B] shadow-sm whitespace-nowrap"
            >
              Multi-Footed
            </button>
          </div>

          {/* Focused Studio Mode Tabs */}
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43]">
            {(
              [
                { id: 'sculpt', label: 'Sculpt', active: isSculptPart, onClick: () => { if (!isSculptPart) setActivePart('head'); } },
                { id: 'coat', label: 'Coat', active: activePart === 'coat', onClick: () => setActivePart('coat') },
                {
                  id: 'paint',
                  label: paintStrokes.length > 0 ? `Paint (${paintStrokes.length})` : 'Paint',
                  active: activePart === 'paint',
                  onClick: () => setActivePart('paint'),
                },
                { id: 'combat', label: 'Moves & AI', active: activePart === 'combat', onClick: () => setActivePart('combat') },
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
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              disabled={undoStack.length === 0}
              onClick={handleUndo}
              title="Undo"
              className="h-8 w-8 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-slate-900 dark:text-[#EFE9DB] flex items-center justify-center disabled:opacity-35 hover:border-[#F3C454]"
            >
              <Undo2 size={14} />
            </button>
            <button
              type="button"
              disabled={redoStack.length === 0}
              onClick={handleRedo}
              title="Redo"
              className="h-8 w-8 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-slate-900 dark:text-[#EFE9DB] flex items-center justify-center disabled:opacity-35 hover:border-[#F3C454]"
            >
              <Redo2 size={14} />
            </button>
          </div>

          <button
            type="button"
            onClick={() => requestOpenContextualAiModal('creature')}
            title="AI Creature Designer"
            className={`${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW} px-3 py-1.5 text-xs inline-flex items-center gap-1 whitespace-nowrap`}
          >
            <Sparkles size={13} />
            <span>AI</span>
          </button>

          {/* Contextual Actions Popover */}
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
                  className={`absolute right-0 top-10 z-40 w-60 rounded-2xl ${EMBOSSED_PANEL_CLASS} p-2 space-y-1.5`}
                >
                  <div className="text-[10px] font-black uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB8A5] px-2 pt-0.5">
                    Save Options
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowActionsMenu(false);
                      handleSaveAndPlace(false);
                    }}
                    className="w-full px-2.5 py-2 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] hover:bg-[#F3C454] hover:text-[#171C18] border border-[#365B43] text-xs font-extrabold text-left inline-flex items-center gap-2 transition-colors"
                  >
                    <Save size={13} />
                    <span>Save to Library Only</span>
                  </button>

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
                    onClick={() => {
                      setShowActionsMenu(false);
                      setUndoStack((u) => [...u.slice(-24), bp]);
                      const randBp = resolveMonsterBlueprint(createRandomMonsterBlueprint());
                      setBp(randBp);
                      setPaintStrokes(randBp.vertexPaintStrokes ?? []);
                      setPaintRedoStack([]);
                    }}
                    className="w-full px-2.5 py-2 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] hover:bg-[#F3C454] hover:text-[#171C18] border border-[#365B43] text-xs font-extrabold text-left inline-flex items-center gap-2 transition-colors"
                  >
                    <Dices size={13} />
                    <span>Randomize Creature</span>
                  </button>
                </div>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => handleSaveAndPlace(true)}
            className={`${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN} px-3.5 py-1.5 text-xs inline-flex items-center gap-1.5 whitespace-nowrap`}
          >
            <Plus size={13} />
            <span>{editingEntityId ? 'Update in Level' : 'Save & Place'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Creature Maker"
            className="h-8 w-8 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-slate-900 dark:text-[#EFE9DB] flex items-center justify-center hover:bg-rose-500 hover:border-rose-600 hover:text-white transition-colors"
          >
            <X size={15} />
          </button>
        </div>
      </header>

      {/* MAIN 3-COLUMN FLOATING STUDIO BODY */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
        {/* LEFT DOCK: CREATURE + BODY PARTS (Motion Maker Folder-Tab Style) */}
        <aside
          className={`w-full lg:w-[272px] xl:w-[288px] shrink-0 lg:my-3 lg:ml-3 rounded-2xl ${EMBOSSED_PANEL_CLASS} p-3 lg:overflow-y-auto maker-scroll space-y-3.5`}
        >
          {/* FOLDER TAB 1: CREATURE */}
          <div>
            <div className="inline-block px-3 py-1 rounded-t-xl bg-[#F3C454] text-[#171C18] text-xs font-black uppercase tracking-wider border-2 border-b-0 border-[#2F503B]">
              Creature
            </div>
            <div className="rounded-b-2xl rounded-tr-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] p-2.5 space-y-2.5">
              {/* Name */}
              <input
                type="text"
                value={bp.name}
                onChange={(e) => patchBp({ name: e.target.value })}
                placeholder="Creature name…"
                aria-label="Creature name"
                className="w-full h-8 px-2.5 rounded-xl bg-[#E6F0E4] dark:bg-[#15251B] border-2 border-[#365B43] text-xs font-extrabold text-slate-900 dark:text-[#F7F3E9] focus:outline-none focus:border-[#F3C454]"
              />

              {/* Species Preset & Saved Creatures */}
              <div className="space-y-1">
                <div className="text-[10px] font-black uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB8A5] px-0.5">
                  Species &amp; Library
                </div>
                <select
                  aria-label="Creature species preset"
                  value={
                    savedMonsters.some((sm) => sm.id === bp.id)
                      ? `saved:${bp.id}`
                      : `preset:${bp.presetId ?? MONSTER_PRESETS[0].id}`
                  }
                  onChange={(e) => {
                    const val = e.target.value;
                    setUndoStack((u) => [...u.slice(-24), bp]);
                    if (val.startsWith('saved:')) {
                      const id = val.slice(6);
                      const found = savedMonsters.find((m) => m.id === id);
                      if (found) {
                        const nextSaved = resolveMonsterBlueprint({ ...found });
                        setBp(nextSaved);
                        setPaintStrokes(nextSaved.vertexPaintStrokes ?? []);
                        setPaintRedoStack([]);
                      }
                    } else if (val.startsWith('preset:')) {
                      const pid = val.slice(7);
                      const nextPresetBp = resolveMonsterBlueprint(createDefaultMonsterBlueprint(pid));
                      setBp(nextPresetBp);
                      setPaintStrokes(nextPresetBp.vertexPaintStrokes ?? []);
                      setPaintRedoStack([]);
                      setPreviewAction(nextPresetBp.canFly ? 'fly' : 'idle');
                    }
                  }}
                  className="w-full h-9 px-2.5 rounded-xl bg-[#E6F0E4] dark:bg-[#15251B] border-2 border-[#365B43] text-xs font-extrabold text-slate-900 dark:text-[#F7F3E9] focus:outline-none focus:border-[#F3C454] dark:[color-scheme:dark]"
                >
                  <optgroup label="Starter Species">
                    {MONSTER_PRESETS.map((preset) => (
                      <option key={preset.id} value={`preset:${preset.id}`}>
                        {preset.label}
                      </option>
                    ))}
                  </optgroup>
                  {savedMonsters.length > 0 && (
                    <optgroup label="Your Saved Creatures">
                      {savedMonsters.map((sm) => (
                        <option key={sm.id} value={`saved:${sm.id}`}>
                          ★ {sm.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>

              {/* Behavior Role + Boss Toggle */}
              <div className="space-y-1">
                <div className="text-[10px] font-black uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB8A5] px-0.5">
                  Behavior Role
                </div>
                <div className="flex items-center gap-1.5">
                  <select
                    aria-label="Creature behavior role"
                    value={bp.role}
                    onChange={(e) => patchBp({ role: e.target.value as MonsterRole }, true)}
                    className="flex-1 min-w-0 h-8 px-2 rounded-xl bg-[#E6F0E4] dark:bg-[#15251B] border-2 border-[#365B43] text-xs font-extrabold text-slate-900 dark:text-[#F7F3E9] focus:outline-none focus:border-[#F3C454] dark:[color-scheme:dark]"
                  >
                    <option value="baddie">Foe / Baddie</option>
                    <option value="buddy">Companion / Buddy</option>
                    <option value="npc">Friendly NPC</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => patchBp({ isBoss: !bp.isBoss }, true)}
                    className={`inline-flex items-center gap-1 h-8 px-2.5 rounded-xl border-2 text-xs font-black whitespace-nowrap shrink-0 transition-colors ${
                      bp.isBoss
                        ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18] shadow-sm'
                        : 'bg-[#E6F0E4] dark:bg-[#15251B] border-[#365B43] text-slate-800 dark:text-[#CBE0D2] hover:border-[#F3C454]'
                    }`}
                  >
                    <Skull size={13} />
                    <span>Boss</span>
                  </button>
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
              <CreatureSilhouettePicker
                activePart={activePart}
                onSelectPart={(p) => setActivePart(p)}
              />
            </div>
          </div>
        </aside>

        {/* CENTER FULL-BLEED 3D STAGE (MOTION MAKER FRAMED VIEWPORT & FLOATING PILLS) */}
        <main className="flex-1 min-w-0 h-[360px] sm:h-[440px] lg:h-auto lg:min-h-0 lg:my-3 lg:mx-3 rounded-2xl overflow-hidden border-[3px] border-[#E0A82C] dark:border-[#F3C454] shadow-[0_5px_0_rgba(10,20,14,0.45)] relative flex flex-col bg-[#0E1A14]">
          <div ref={canvasHostRef} className="w-full h-full flex-1" />

          {contextLost && (
            <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#0E1A14]/90 text-xs font-bold text-[#DCE8DC]">
              Restoring 3D viewport…
            </div>
          )}

          {/* TOP-LEFT FLOATING PILL: POSE & ATTACK TESTER */}
          <div className="absolute top-3 left-3 z-20 flex flex-wrap items-center gap-1 p-1.5 rounded-2xl bg-[#15251B]/95 border-2 border-[#365B43] shadow-lg max-w-[calc(100%-1.5rem)]">
            <span className="px-2.5 py-1 rounded-xl bg-[#F3C454] text-[#171C18] text-[11px] font-black uppercase tracking-wider shrink-0">
              Pose
            </span>
            {(
              [
                { id: 'idle', label: 'Idle' },
                { id: 'walk', label: 'Walk' },
                { id: 'run', label: 'Run' },
                ...(bp.canFly && bp.wingStyle !== 'none' ? ([{ id: 'fly', label: 'Fly' }] as const) : []),
                { id: 'primaryAttack', label: MONSTER_ATTACK_BY_ID[bp.primaryAttack].label },
                { id: 'secondaryAttack', label: MONSTER_ATTACK_BY_ID[bp.secondaryAttack].label },
                { id: 'celebrate', label: 'Cheer' },
              ] as { id: PreviewAction; label: string }[]
            ).map((act) => (
              <button
                key={act.id}
                type="button"
                onClick={() => {
                  setPreviewAction(act.id);
                  if (act.id === 'primaryAttack' || act.id === 'secondaryAttack') {
                    const mv = act.id === 'primaryAttack' ? bp.primaryAttack : bp.secondaryAttack;
                    playMoveSound(mv);
                    setOneShotAttack({ attack: mv, startedAt: performance.now() });
                  }
                }}
                className={`px-2 py-1 rounded-lg text-[11px] font-extrabold transition-colors whitespace-nowrap shrink-0 ${
                  previewAction === act.id
                    ? 'bg-[#2BB673] text-white'
                    : 'text-[#DCE8DC] hover:text-white hover:bg-[#243C2E]'
                }`}
              >
                {act.label}
              </button>
            ))}
          </div>

          {/* TOP-RIGHT FLOATING PILL: CAMERA ANGLES + CONTEXTUAL VIEW POPOVER */}
          <div className="absolute top-3 right-3 z-20 flex flex-col items-end gap-2">
            <div className="flex items-center gap-1 p-1.5 rounded-2xl bg-[#15251B]/95 border-2 border-[#365B43] shadow-lg">
              {(
                [
                  { id: 'fullBody', label: 'Full' },
                  { id: 'head', label: 'Head' },
                  { id: 'side', label: 'Side' },
                  { id: 'back', label: 'Tail' },
                ] as const
              ).map((cam) => (
                <button
                  key={cam.id}
                  type="button"
                  onClick={() => {
                    setActiveCameraPreset(cam.id);
                    setCameraView(cam.id);
                  }}
                  className={`px-2 py-1 rounded-lg text-[11px] font-extrabold whitespace-nowrap transition-colors ${
                    activeCameraPreset === cam.id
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
                  onClick={() => setShowSkeleton((v) => !v)}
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
        </main>

        {/* RIGHT CONTEXTUAL INSPECTOR (MOTION MAKER FOLDER-TAB STYLE) */}
        <aside
          className={`w-full lg:w-[348px] xl:w-[376px] shrink-0 lg:my-3 lg:mr-3 rounded-2xl ${EMBOSSED_PANEL_CLASS} flex flex-col min-h-0 overflow-hidden`}
        >
          <div className="shrink-0 px-3 pt-3 pb-2 border-b-2 border-[#365B43]/60 flex items-center justify-between gap-2">
            <span className="inline-block px-3 py-1 rounded-xl bg-[#F3C454] text-[#171C18] text-[11px] font-black uppercase tracking-wider border-2 border-[#2F503B] truncate">
              {activePart === 'coat'
                ? 'COAT, FUR & SCALES'
                : activePart === 'paint'
                  ? '3D SURFACE PAINT'
                  : activePart === 'combat'
                    ? 'SPECIAL MOVES & AI'
                    : `PART SHAPER · ${activePartLabel.toUpperCase()}`}
            </span>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3 maker-scroll">
            {/* Contextual Part-Specific Count / Sub-Part Selector */}
            {activePart === 'head' && (
              <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43]">
                <span className="text-[11px] font-extrabold text-slate-900 dark:text-[#EFE9DB]">
                  Number of Heads
                </span>
                <select
                  aria-label="Head count"
                  value={bp.headCount}
                  onChange={(e) => patchBp({ headCount: Number(e.target.value) as 1 | 2 | 3 }, true)}
                  className="h-7 px-2 rounded-lg border-2 border-[#365B43] bg-[#E6F0E4] dark:bg-[#15251B] text-xs font-extrabold text-slate-900 dark:text-[#F7F3E9]"
                >
                  <option value={1}>1 Head</option>
                  <option value={2}>2 Heads</option>
                  <option value={3}>3 Heads</option>
                </select>
              </div>
            )}
            {(activePart === 'frontLegs' || activePart === 'rearLegs' || activePart === 'midLegs') && (
              <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43]">
                <span className="text-[11px] font-extrabold text-slate-900 dark:text-[#EFE9DB]">
                  Number of Legs
                </span>
                <select
                  aria-label="Leg count"
                  value={bp.legPairs}
                  onChange={(e) => patchBp({ legPairs: Number(e.target.value) as 2 | 3 | 4 }, true)}
                  className="h-7 px-2 rounded-lg border-2 border-[#365B43] bg-[#E6F0E4] dark:bg-[#15251B] text-xs font-extrabold text-slate-900 dark:text-[#F7F3E9]"
                >
                  <option value={2}>4 Legs (2 Pairs)</option>
                  <option value={3}>6 Legs (3 Pairs)</option>
                  <option value={4}>8 Legs (4 Pairs)</option>
                </select>
              </div>
            )}
            {activePart === 'wings' && (
              <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43]">
                <span className="text-[11px] font-extrabold text-slate-900 dark:text-[#EFE9DB]">
                  Wing Part
                </span>
                <div className="flex gap-1">
                  {(
                    [
                      ['membrane', 'Membrane'],
                      ['bone', 'Bone'],
                      ['tip', 'Tip'],
                    ] as const
                  ).map(([id, lbl]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setWingSubPart(id)}
                      className={`px-2 py-1 rounded-lg text-[10px] font-black border transition-colors ${
                        wingSubPart === id
                          ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                          : 'bg-[#E6F0E4] dark:bg-[#15251B] border-[#365B43] text-slate-800 dark:text-[#CBE0D2]'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {renderContextualInspector()}
          </div>

          {/* Docked Texture Studio Bar (Identical to Character Maker) */}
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
        <CreatureSketchModal
          blueprint={bp}
          onSave={(updatedBp) => {
            setUndoStack((u) => [...u.slice(-24), bp]);
            const resolved = resolveMonsterBlueprint(updatedBp);
            setBp(resolved);
            setPaintStrokes(resolved.vertexPaintStrokes ?? []);
            setPaintRedoStack([]);
          }}
          onClose={() => setShowingSketchModal(false)}
        />
      )}
      <CreatureTextureModal
        open={textureModalOpen}
        partLabel={
          activePart === 'wings'
            ? `WINGS · ${wingSubPart.toUpperCase()}`
            : String(activePart).toUpperCase()
        }
        settings={textureSettings}
        onChange={(next) => {
          const prevColor = textureSettingsRef.current.color;
          textureDirtyRef.current = true;
          textureSettingsRef.current = next;
          setTextureSettings(next);
          if (next.color !== prevColor && /^#[0-9a-fA-F]{6}$/.test(next.color)) {
            if (activePart === 'wings') {
              if (wingSubPart === 'bone') {
                patchBp({ wings: { ...bp.wings, boneColor: next.color } });
              } else if (wingSubPart === 'tip') {
                patchBp({ wings: { ...bp.wings, tipColor: next.color } });
              } else {
                patchBp({ wingColor: next.color });
              }
            } else if (next.color !== bp.bodyColor) {
              patchBp({ bodyColor: next.color });
            }
          }
        }}
        onApplyToAllParts={(next) => {
          textureDirtyRef.current = true;
          textureSettingsRef.current = next;
          setTextureSettings(next);
          const col = /^#[0-9a-fA-F]{6}$/.test(next.color) ? next.color : bp.bodyColor;
          patchBp(
            {
              bodyColor: col,
              chest: { ...bp.chest, color: col },
              torso: { ...bp.torso, color: col },
              hips: { ...bp.hips, color: col },
              neck: { ...bp.neck, color: col },
              head: { ...bp.head, color: col },
              frontLegs: {
                ...bp.frontLegs,
                upper: { ...bp.frontLegs.upper, color: col },
                lower: { ...bp.frontLegs.lower, color: col },
              },
              rearLegs: {
                ...bp.rearLegs,
                upper: { ...bp.rearLegs.upper, color: col },
                lower: { ...bp.rearLegs.lower, color: col },
              },
              midLegs: {
                ...bp.midLegs,
                upper: { ...bp.midLegs.upper, color: col },
                lower: { ...bp.midLegs.lower, color: col },
              },
              tail: { ...bp.tail, color: col },
            },
            true
          );
        }}
        onClose={() => setTextureModalOpen(false)}
      />
    </div>
  );
};

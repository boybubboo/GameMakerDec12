import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Bone,
  Check,
  Flame,
  KeyRound,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Volume2,
  Wand2,
  Zap,
} from 'lucide-react';
import type { MakerStore } from '../../store/useMakerStore';
import type {
  BonePoseAngles,
  CreatureSpecialAnchor,
  CreatureSpecialDef,
  CreatureSpecialImpact,
  CreatureSpecialSfxId,
  CreatureSpecialTrigger,
  CustomMotionPreset,
  CustomPoseKeyframe,
  MonsterBlueprint,
  MonsterGaitProfile,
} from '../../types/maker';
import {
  animateQuadrupedMonster,
  applyQuadrupedPoseOverlay,
  buildQuadrupedMonsterMesh,
  createDefaultMonsterBlueprint,
  MONSTER_PRESETS,
  resolveMonsterBlueprint,
  type QuadrupedAnimState,
  type QuadrupedMonsterRig,
} from '../../three/quadrupedMonsterBuilder';
import {
  CREATURE_VFX_CATALOG,
  CreatureSpecialVfxInstance,
  createDefaultCreatureSpecial,
  DEFAULT_MONSTER_GAIT_PROFILE,
  GAIT_PATTERN_PRESETS,
  playCreatureSpecialSfx,
  resolveCreatureSpecialAnchorObject,
  type CreatureVfxCategory,
} from '../../three/quadruped/creatureSpecialVfx';
import { sampleMotionPresetToPose } from '../../three/animation/proceduralRigAnimator';
import {
  EMBOSSED_PANEL_CLASS,
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_DARKER,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../world/DrawnWorldIcons';
import { uid } from '../../utils/terrain';

interface MultiFootedMotionStudioProps {
  store: MakerStore;
}

interface BodyPartItem {
  boneName: string;
  label: string;
  group: 'Core' | 'Head & Neck' | 'Legs' | 'Tail & Wings';
}

function buildBodyPartList(bp: MonsterBlueprint): BodyPartItem[] {
  const parts: BodyPartItem[] = [
    { boneName: 'MonsterBodyPivot', label: 'Whole Body Root', group: 'Core' },
    { boneName: 'MonsterChest', label: 'Chest', group: 'Core' },
    { boneName: 'MonsterTorso', label: 'Torso / Back', group: 'Core' },
    { boneName: 'MonsterHips', label: 'Hips / Rear', group: 'Core' },
  ];
  const heads = bp.headCount ?? 1;
  const neckSegs = Math.max(2, Math.min(3, Math.round(bp.neck?.segments ?? 2)));
  for (let h = 0; h < heads; h++) {
    const suffix = heads > 1 ? ` #${h + 1}` : '';
    for (let s = 0; s < neckSegs; s++) {
      parts.push({
        boneName: `MonsterNeck_${h}_${s}`,
        label: `Neck ${s === 0 ? 'Base' : s === neckSegs - 1 ? 'Upper' : 'Mid'}${suffix}`,
        group: 'Head & Neck',
      });
    }
    parts.push({ boneName: `MonsterHead_${h}`, label: `Head${suffix}`, group: 'Head & Neck' });
    parts.push({ boneName: `MonsterJaw_${h}`, label: `Lower Jaw${suffix}`, group: 'Head & Neck' });
  }
  const pairs = bp.legPairs ?? 2;
  for (let p = 0; p < pairs; p++) {
    const pairLabel = p === 0 ? 'Front' : p === pairs - 1 ? 'Rear' : `Mid ${p}`;
    for (const side of ['L', 'R'] as const) {
      const sLabel = side === 'L' ? 'Left' : 'Right';
      parts.push({ boneName: `Leg_${p}_${side}_Hip`, label: `${pairLabel} ${sLabel} Hip`, group: 'Legs' });
      parts.push({ boneName: `Leg_${p}_${side}_Knee`, label: `${pairLabel} ${sLabel} Knee`, group: 'Legs' });
      parts.push({ boneName: `Leg_${p}_${side}_Paw`, label: `${pairLabel} ${sLabel} Paw`, group: 'Legs' });
    }
  }
  if (bp.tailStyle !== 'none') {
    const tSegs = Math.max(2, Math.min(5, Math.round(bp.tail?.segments ?? 3)));
    for (let t = 0; t < tSegs; t++) {
      parts.push({
        boneName: `MonsterTail_${t}`,
        label: `Tail Segment ${t + 1}`,
        group: 'Tail & Wings',
      });
    }
  }
  if (bp.wingStyle !== 'none') {
    parts.push({ boneName: 'Wing_L_Inner', label: 'Left Wing Inner', group: 'Tail & Wings' });
    parts.push({ boneName: 'Wing_L_Outer', label: 'Left Wing Outer', group: 'Tail & Wings' });
    parts.push({ boneName: 'Wing_R_Inner', label: 'Right Wing Inner', group: 'Tail & Wings' });
    parts.push({ boneName: 'Wing_R_Outer', label: 'Right Wing Outer', group: 'Tail & Wings' });
  }
  return parts;
}

function createEmptySpecialClip(name: string): CustomMotionPreset {
  return {
    id: `mclip_${uid()}`,
    name: `${name} Motion`,
    slot: 'attack',
    duration: 1.5,
    loop: false,
    easing: 'smooth',
    updatedAt: new Date().toISOString(),
    keyframes: [
      { id: uid(), time: 0.0, hipsOffsetY: 0, bones: {} },
      { id: uid(), time: 0.45, hipsOffsetY: 0.04, bones: {} },
      { id: uid(), time: 1.0, hipsOffsetY: 0, bones: {} },
    ],
  };
}

/**
 * Smart deterministic AI Motion & Special synthesizer from a natural-language prompt.
 * Configures Gait DNA + tailored Special VFX + Bone Keyframe Animation + Trigger Logic.
 */
function synthesizeAiCreatureMotionAndSpecial(
  promptText: string,
  bp: MonsterBlueprint
): {
  gaitProfile: MonsterGaitProfile;
  special: CreatureSpecialDef;
  summary: string;
} {
  const p = promptText.toLowerCase();
  const baseGait: MonsterGaitProfile = {
    ...DEFAULT_MONSTER_GAIT_PROFILE,
    ...(bp.gaitProfile ?? {}),
  };

  if (/\b(camel|pace|sway|lazy|desert|giraffe)\b/.test(p)) {
    Object.assign(baseGait, { pattern: 'pace', strideLength: 1.15, bodySwayRoll: 1.5, neckBob: 1.4, hipBounce: 0.9 });
  } else if (/\b(lumber|heavy|stomp|bear|mammoth|rhino|fat)\b/.test(p)) {
    Object.assign(baseGait, { pattern: 'lumber', strideLength: 0.92, bodySwayRoll: 1.55, hipBounce: 1.25, speedScale: 0.85 });
  } else if (/\b(bound|gallop|hop|leap|fast|sprint)\b/.test(p)) {
    Object.assign(baseGait, { pattern: 'bound', strideLength: 1.32, hipBounce: 1.45, kneeLift: 1.25, speedScale: 1.2 });
  } else if (bp.legPairs === 4 || /\b(spider|scuttle|crawl|creep)\b/.test(p)) {
    Object.assign(baseGait, { pattern: 'waveRipple', kneeLift: 1.35, speedScale: 1.35 });
  } else if (bp.legPairs === 3 || /\b(bug|insect|tripod)\b/.test(p)) {
    Object.assign(baseGait, { pattern: 'tripodScuttle', kneeLift: 1.25, speedScale: 1.3 });
  }

  let vfxId: CreatureSpecialDef['vfxId'] = 'fireBreath';
  let name = 'Signature Special';
  if (/\b(fart|toot|stink|poop|gas|butt|rear)\b/.test(p)) {
    vfxId = 'stinkFartCloud';
    name = 'Green Toot Cloud';
  } else if (/\b(radioactive|radiate|nuclear|toxic glow|glow green|glowing green)\b/.test(p)) {
    vfxId = 'radioactiveGlow';
    name = 'Radioactive Green Aura';
  } else if (/\b(water|spout|splash|spray|whale|squirt)\b/.test(p)) {
    vfxId = 'waterSpout';
    name = 'Water Spout';
  } else if (/\b(ice|frost|freeze|blizzard|cold)\b/.test(p)) {
    vfxId = 'iceFrost';
    name = 'Frost Breath';
  } else if (/\b(lightning|electric|zap|shock|spark)\b/.test(p)) {
    vfxId = 'lightningArc';
    name = 'Lightning Surge';
  } else if (/\b(poison|acid|slime|venom|drool)\b/.test(p)) {
    vfxId = 'poisonSpray';
    name = 'Toxic Spray';
  } else if (/\b(bubble|bubbles|soap)\b/.test(p)) {
    vfxId = 'bubbleStream';
    name = 'Bubble Stream';
  } else if (/\b(sparkle|happy|heart|magic|heal|rainbow|fairy)\b/.test(p)) {
    vfxId = 'happySparkles';
    name = 'Happy Sparkle Burst';
  } else if (/\b(stomp|shockwave|quake|slam|pound)\b/.test(p)) {
    vfxId = 'shockwaveRing';
    name = 'Seismic Stomp';
  } else if (/\b(roar|sonic|howl|bark|shout)\b/.test(p)) {
    vfxId = 'sonicRings';
    name = 'Sonic Roar';
  } else if (/\b(fire|flame|burn|ember|dragon)\b/.test(p)) {
    vfxId = 'fireBreath';
    name = 'Fire Breath';
  }

  const special = createDefaultCreatureSpecial(vfxId, name);
  if (/\b(approach|near|close|startle|player)\b/.test(p)) {
    special.trigger = 'playerNear';
    special.triggerRadius = 6.0;
  } else if (/\b(attack|fight|angry|enemy|combat)\b/.test(p)) {
    special.trigger = 'onAttack';
  } else if (/\b(always|radiate|aura|glow)\b/.test(p)) {
    special.trigger = 'alwaysOnAura';
  } else if (/\b(happy|greet|pet|feed)\b/.test(p)) {
    special.trigger = 'whenHappy';
  }

  // Pair a lively bone-keyframe motion clip matching the special's anatomy!
  const clip = createEmptySpecialClip(name);
  if (vfxId === 'stinkFartCloud') {
    clip.keyframes = [
      { id: uid(), time: 0.0, hipsOffsetY: 0, bones: {} },
      {
        id: uid(),
        time: 0.3,
        hipsOffsetY: -0.06,
        bones: {
          MonsterHips: [18, 0, 0],
          MonsterTail_0: [-42, 0, 0],
          MonsterHead_0: [-15, 22, 0],
        },
      },
      {
        id: uid(),
        time: 0.65,
        hipsOffsetY: 0.04,
        bones: {
          MonsterHips: [24, 0, 8],
          MonsterTail_0: [-55, 18, 0],
          MonsterHead_0: [-10, -18, 0],
        },
      },
      { id: uid(), time: 1.0, hipsOffsetY: 0, bones: {} },
    ];
  } else if (vfxId === 'shockwaveRing') {
    clip.keyframes = [
      { id: uid(), time: 0.0, hipsOffsetY: 0, bones: {} },
      {
        id: uid(),
        time: 0.38,
        hipsOffsetY: 0.24,
        bones: {
          MonsterBodyPivot: [-26, 0, 0],
          Leg_0_L_Hip: [-48, 0, 0],
          Leg_0_R_Hip: [-48, 0, 0],
          MonsterHead_0: [-22, 0, 0],
        },
      },
      {
        id: uid(),
        time: 0.62,
        hipsOffsetY: -0.1,
        bones: {
          MonsterBodyPivot: [14, 0, 0],
          Leg_0_L_Hip: [22, 0, 0],
          Leg_0_R_Hip: [22, 0, 0],
        },
      },
      { id: uid(), time: 1.0, hipsOffsetY: 0, bones: {} },
    ];
  } else {
    // Breath / Roar / Spout / Sparkle expressive head-throw
    clip.keyframes = [
      { id: uid(), time: 0.0, hipsOffsetY: 0, bones: {} },
      {
        id: uid(),
        time: 0.28,
        hipsOffsetY: 0.04,
        bones: {
          MonsterNeck_0_0: [-18, 0, 0],
          MonsterHead_0: [-22, 0, 0],
          MonsterJaw_0: [12, 0, 0],
        },
      },
      {
        id: uid(),
        time: 0.62,
        hipsOffsetY: -0.02,
        bones: {
          MonsterNeck_0_0: [16, 0, 0],
          MonsterHead_0: [12, 0, 0],
          MonsterJaw_0: [38, 0, 0],
        },
      },
      { id: uid(), time: 1.0, hipsOffsetY: 0, bones: {} },
    ];
  }
  special.motionClip = clip;

  return {
    gaitProfile: baseGait,
    special,
    summary: `Applied "${baseGait.pattern}" gait + "${name}" special (${special.trigger})`,
  };
}

export const MultiFootedMotionStudio: React.FC<MultiFootedMotionStudioProps> = ({ store }) => {
  const projectMonsters = store.currentProject?.customMonsters ?? [];
  const levelMonsterEntities = useMemo(
    () => (store.currentLevel?.entities ?? []).filter((e) => Boolean(e.monsterConfig)),
    [store.currentLevel?.entities]
  );

  // Build unified list of loadable creatures
  const creatureOptions = useMemo(() => {
    const map = new Map<string, { id: string; label: string; blueprint: MonsterBlueprint; source: string }>();
    for (const m of projectMonsters) {
      map.set(m.id, { id: m.id, label: m.name, blueprint: m, source: 'Saved Creature' });
    }
    for (const ent of levelMonsterEntities) {
      if (ent.monsterConfig && !map.has(ent.monsterConfig.id)) {
        map.set(ent.monsterConfig.id, {
          id: ent.monsterConfig.id,
          label: ent.name || ent.monsterConfig.name,
          blueprint: ent.monsterConfig,
          source: 'In World',
        });
      }
    }
    for (const p of MONSTER_PRESETS) {
      const pid = `preset_${p.id}`;
      if (!map.has(pid)) {
        map.set(pid, {
          id: pid,
          label: `${p.label} (Starter)`,
          blueprint: createDefaultMonsterBlueprint(p.id),
          source: 'Starter',
        });
      }
    }
    return Array.from(map.values());
  }, [projectMonsters, levelMonsterEntities]);

  const [selectedCreatureId, setSelectedCreatureId] = useState<string>(
    () => creatureOptions[0]?.id ?? 'preset_forest_stag'
  );
  const [workingBp, setWorkingBp] = useState<MonsterBlueprint>(() =>
    resolveMonsterBlueprint(creatureOptions[0]?.blueprint ?? createDefaultMonsterBlueprint('forest_stag'))
  );

  const handleLoadCreature = useCallback(
    (id: string) => {
      setSelectedCreatureId(id);
      const found = creatureOptions.find((c) => c.id === id);
      if (found) {
        const resolved = resolveMonsterBlueprint(found.blueprint);
        setWorkingBp(resolved);
        setRightMode('bodyPart');
        setSelectedSpecialId(resolved.creatureSpecials?.[0]?.id ?? null);
        setSelectedBoneName('MonsterHead_0');
      }
    },
    [creatureOptions]
  );

  // Selection state: either animating a body part OR editing a special
  const [rightMode, setRightMode] = useState<'bodyPart' | 'special'>('bodyPart');
  const [selectedBoneName, setSelectedBoneName] = useState<string>('MonsterHead_0');
  const [selectedSpecialId, setSelectedSpecialId] = useState<string | null>(
    () => workingBp.creatureSpecials?.[0]?.id ?? null
  );
  const [vfxCategoryFilter, setVfxCategoryFilter] = useState<'all' | CreatureVfxCategory>('all');

  // Preview & timeline state
  const [previewState, setPreviewState] = useState<QuadrupedAnimState>('walk');
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [playhead, setPlayhead] = useState<number>(0);
  const [testSpecialPlaying, setTestSpecialPlaying] = useState<boolean>(false);
  const [aiPrompt, setAiPrompt] = useState<string>('');
  const [toast, setToast] = useState<string | null>(null);

  const flashToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3200);
  }, []);

  const bodyParts = useMemo(() => buildBodyPartList(workingBp), [workingBp]);
  const specials = workingBp.creatureSpecials ?? [];
  const activeSpecial = useMemo(
    () => specials.find((s) => s.id === selectedSpecialId) ?? null,
    [specials, selectedSpecialId]
  );

  const gait: MonsterGaitProfile = useMemo(
    () => ({
      ...DEFAULT_MONSTER_GAIT_PROFILE,
      ...(workingBp.gaitProfile ?? {}),
    }),
    [workingBp.gaitProfile]
  );

  // Active keyframe clip (either the active special's clip or a default scratch clip)
  const activeClip: CustomMotionPreset | null = activeSpecial?.motionClip ?? null;

  const updateActiveSpecial = useCallback(
    (updater: (prev: CreatureSpecialDef) => CreatureSpecialDef) => {
      if (!selectedSpecialId) return;
      setWorkingBp((prev) => ({
        ...prev,
        creatureSpecials: (prev.creatureSpecials ?? []).map((s) =>
          s.id === selectedSpecialId ? updater(s) : s
        ),
      }));
    },
    [selectedSpecialId]
  );

  const updateGait = useCallback((patch: Partial<MonsterGaitProfile>) => {
    setWorkingBp((prev) => ({
      ...prev,
      gaitProfile: {
        ...DEFAULT_MONSTER_GAIT_PROFILE,
        ...(prev.gaitProfile ?? {}),
        ...patch,
      },
    }));
  }, []);

  // Current bone pose angles at playhead (from active special's motionClip or live manual pose)
  const [manualPose, setManualPose] = useState<Record<string, BonePoseAngles>>({});

  const currentBoneAngles: BonePoseAngles = useMemo(() => {
    if (activeClip && activeClip.keyframes.length > 0 && rightMode === 'bodyPart') {
      const sampled = sampleMotionPresetToPose(activeClip, playhead);
      if (sampled.bones[selectedBoneName]) return sampled.bones[selectedBoneName];
    }
    return manualPose[selectedBoneName] ?? [0, 0, 0];
  }, [activeClip, playhead, rightMode, selectedBoneName, manualPose]);

  const setBoneAxis = useCallback(
    (axis: 0 | 1 | 2, deg: number) => {
      const next: BonePoseAngles = [...currentBoneAngles] as BonePoseAngles;
      next[axis] = deg;
      setManualPose((prev) => ({ ...prev, [selectedBoneName]: next }));

      if (activeSpecial) {
        updateActiveSpecial((sp) => {
          const clip = sp.motionClip ? { ...sp.motionClip } : createEmptySpecialClip(sp.name);
          const kfs = [...clip.keyframes];
          // Snap to nearest keyframe within 0.08 or create a new one at playhead
          const nearIdx = kfs.findIndex((k) => Math.abs(k.time - playhead) < 0.08);
          if (nearIdx >= 0) {
            kfs[nearIdx] = {
              ...kfs[nearIdx],
              bones: { ...kfs[nearIdx].bones, [selectedBoneName]: next },
            };
          } else {
            kfs.push({
              id: uid(),
              time: Number(playhead.toFixed(3)),
              hipsOffsetY: 0,
              bones: { [selectedBoneName]: next },
            });
            kfs.sort((a, b) => a.time - b.time);
          }
          return { ...sp, motionClip: { ...clip, keyframes: kfs } };
        });
      }
    },
    [currentBoneAngles, selectedBoneName, activeSpecial, updateActiveSpecial, playhead]
  );

  const handleAddSpecial = useCallback(
    (vfxId: CreatureSpecialDef['vfxId'] = 'fireBreath') => {
      const created = createDefaultCreatureSpecial(vfxId);
      created.motionClip = createEmptySpecialClip(created.name);
      setWorkingBp((prev) => ({
        ...prev,
        creatureSpecials: [...(prev.creatureSpecials ?? []), created],
      }));
      setSelectedSpecialId(created.id);
      setRightMode('special');
      setTestSpecialPlaying(true);
      playCreatureSpecialSfx(created.sfx);
      flashToast(`Added "${created.name}" special — position it & set its trigger!`);
    },
    [flashToast]
  );

  const handleDeleteSpecial = useCallback(
    (id: string) => {
      setWorkingBp((prev) => ({
        ...prev,
        creatureSpecials: (prev.creatureSpecials ?? []).filter((s) => s.id !== id),
      }));
      if (selectedSpecialId === id) {
        setSelectedSpecialId(null);
        setRightMode('bodyPart');
      }
      flashToast('Removed special');
    },
    [selectedSpecialId, flashToast]
  );

  const handleApplyAndSaveToWorld = useCallback(() => {
    const cleanBp: MonsterBlueprint = {
      ...workingBp,
      id: workingBp.id.startsWith('preset_') ? uid() : workingBp.id,
    };
    store.saveCustomMonster(cleanBp);
    // Also update any matching entities already placed in the current world level!
    const levelEnts = store.currentLevel?.entities ?? [];
    let updatedCount = 0;
    for (const ent of levelEnts) {
      if (
        ent.monsterConfig &&
        (ent.monsterConfig.id === workingBp.id ||
          ent.monsterConfig.name.toLowerCase() === workingBp.name.toLowerCase())
      ) {
        store.updateEntity(ent.id, 'Apply creature motions & specials', (prev) => ({
          ...prev,
          monsterConfig: cleanBp,
        }));
        updatedCount++;
      }
    }
    setWorkingBp(cleanBp);
    setSelectedCreatureId(cleanBp.id);
    flashToast(
      updatedCount > 0
        ? `Saved "${cleanBp.name}" motions & specials (live on ${updatedCount} world creature${updatedCount > 1 ? 's' : ''})!`
        : `Saved "${cleanBp.name}" motions & specials to Creature Library!`
    );
  }, [workingBp, store, flashToast]);

  const handleAiGenerate = useCallback(() => {
    const q = aiPrompt.trim() || `${workingBp.name} signature walk and special`;
    const res = synthesizeAiCreatureMotionAndSpecial(q, workingBp);
    setWorkingBp((prev) => ({
      ...prev,
      gaitProfile: res.gaitProfile,
      creatureSpecials: [...(prev.creatureSpecials ?? []), res.special],
    }));
    setSelectedSpecialId(res.special.id);
    setRightMode('special');
    setTestSpecialPlaying(true);
    playCreatureSpecialSfx(res.special.sfx);
    flashToast(res.summary);
  }, [aiPrompt, workingBp, flashToast]);

  // ---------------------------------------------------------------------------
  // 3D Viewport (Three.js live creature + bone-attached Special VFX preview)
  // ---------------------------------------------------------------------------
  const mountRef = useRef<HTMLDivElement | null>(null);
  const rigRef = useRef<QuadrupedMonsterRig | null>(null);
  const vfxInstRef = useRef<CreatureSpecialVfxInstance | null>(null);
  const markerRef = useRef<THREE.Mesh | null>(null);

  // Refs synced to animation loop
  const stateRef = useRef({
    previewState,
    isPlaying,
    playhead,
    testSpecialPlaying,
    activeSpecial,
    manualPose,
    rightMode,
    workingBp,
  });
  stateRef.current = {
    previewState,
    isPlaying,
    playhead,
    testSpecialPlaying,
    activeSpecial,
    manualPose,
    rightMode,
    workingBp,
  };

  // Build / rebuild 3D creature mesh when creature ID changes
  const creatureVisualKey = `${workingBp.id}_${workingBp.presetId ?? ''}_${workingBp.scale}_${workingBp.bodyColor}`;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0B1218');

    const camera = new THREE.PerspectiveCamera(
      40,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.05,
      80
    );
    const orbit = { yaw: 0.65, pitch: 0.22, dist: 3.6, targetY: 0.85 };

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = true;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Studio lighting
    scene.add(new THREE.HemisphereLight('#DCEBFF', '#243028', 1.15));
    const keyLight = new THREE.DirectionalLight('#FFF5E0', 1.65);
    keyLight.position.set(4, 7, 5);
    keyLight.castShadow = true;
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight('#60A5FA', 0.65);
    rimLight.position.set(-4, 3, -4);
    scene.add(rimLight);

    // Turntable floor grid
    const grid = new THREE.GridHelper(8, 16, '#2E4C3B', '#172520');
    scene.add(grid);

    // Build creature mesh & auto-frame camera to its true bounding box (handles tiny foxes to XL camels/dragons!)
    const builtGroup = buildQuadrupedMonsterMesh(stateRef.current.workingBp, { resolution: 26 });
    scene.add(builtGroup);
    builtGroup.updateMatrixWorld(true);
    const bbox = new THREE.Box3().setFromObject(builtGroup);
    if (!bbox.isEmpty()) {
      const bCenter = new THREE.Vector3();
      const bSize = new THREE.Vector3();
      bbox.getCenter(bCenter);
      bbox.getSize(bSize);
      const maxDim = Math.max(bSize.x, bSize.y, bSize.z, 1.2);
      orbit.targetY = Math.max(0.45, bCenter.y);
      orbit.dist = THREE.MathUtils.clamp(maxDim * 2.15, 2.4, 12.0);
    }
    const rig = builtGroup.userData.quadrupedRig as QuadrupedMonsterRig | undefined;
    rigRef.current = rig ?? null;

    // Orbit pointer controls
    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    const onDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      orbit.yaw -= (e.clientX - lastX) * 0.008;
      orbit.pitch = THREE.MathUtils.clamp(orbit.pitch + (e.clientY - lastY) * 0.007, -0.35, 1.15);
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onUp = () => {
      dragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      orbit.dist = THREE.MathUtils.clamp(orbit.dist + e.deltaY * 0.003, 1.4, 9.5);
    };
    renderer.domElement.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: true });

    const ro = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;
    let walkPhase = 0;
    let localPlayhead = 0;

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      elapsed += dt;

      const st = stateRef.current;
      const curRig = rigRef.current;
      if (curRig) {
        // Keep blueprint gaitProfile synced live
        curRig.blueprint.gaitProfile = st.workingBp.gaitProfile;

        const moving = st.previewState === 'walk' || st.previewState === 'run';
        if (st.isPlaying && moving) {
          walkPhase += dt * (st.previewState === 'run' ? 9.5 : 5.6);
        }

        animateQuadrupedMonster(
          curRig,
          dt,
          elapsed,
          walkPhase,
          st.previewState === 'run' ? 1.0 : st.previewState === 'walk' ? 0.68 : 0,
          st.previewState,
          0
        );

        // Advance playhead if playing a special clip
        const sp = st.activeSpecial;
        const clip = sp?.motionClip;
        if (st.isPlaying && (st.testSpecialPlaying || st.rightMode === 'special') && clip) {
          localPlayhead = (localPlayhead + dt / Math.max(0.4, clip.duration)) % 1;
          setPlayhead(localPlayhead);
        } else {
          localPlayhead = st.playhead;
        }

        // Apply bone keyframe overlay
        if (clip && clip.keyframes.length > 0 && (st.testSpecialPlaying || st.rightMode === 'special')) {
          const sampled = sampleMotionPresetToPose(clip, localPlayhead);
          applyQuadrupedPoseOverlay(curRig, sampled.bones, 1.0, sampled.hipsOffsetY);
        } else if (Object.keys(st.manualPose).length > 0) {
          applyQuadrupedPoseOverlay(curRig, st.manualPose, 1.0, 0);
        }

        // Update live Special VFX instance
        if (vfxInstRef.current && sp) {
          const isVfxActive =
            sp.trigger === 'alwaysOnAura' ||
            st.rightMode === 'special' ||
            (st.testSpecialPlaying && localPlayhead >= sp.vfxStartFrac && localPlayhead <= sp.vfxEndFrac);
          vfxInstRef.current.setActive(isVfxActive);
          vfxInstRef.current.update(dt);
        }
        if (markerRef.current) {
          markerRef.current.visible = st.rightMode === 'special';
        }
      }

      camera.position.set(
        Math.sin(orbit.yaw) * Math.cos(orbit.pitch) * orbit.dist,
        orbit.targetY + Math.sin(orbit.pitch) * orbit.dist,
        Math.cos(orbit.yaw) * Math.cos(orbit.pitch) * orbit.dist
      );
      camera.lookAt(0, orbit.targetY, 0);
      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      vfxInstRef.current?.dispose();
      vfxInstRef.current = null;
      markerRef.current = null;
      renderer.dispose();
    };
  }, [creatureVisualKey]);

  // Attach/update Special VFX emitter on the creature's bone whenever activeSpecial changes
  useEffect(() => {
    const curRig = rigRef.current;
    if (vfxInstRef.current) {
      vfxInstRef.current.group.parent?.remove(vfxInstRef.current.group);
      vfxInstRef.current.dispose();
      vfxInstRef.current = null;
    }
    if (markerRef.current) {
      markerRef.current.parent?.remove(markerRef.current);
      markerRef.current.geometry.dispose();
      (markerRef.current.material as THREE.Material).dispose();
      markerRef.current = null;
    }
    if (!curRig || !activeSpecial) return;

    const inst = new CreatureSpecialVfxInstance(activeSpecial);
    const anchorObj = resolveCreatureSpecialAnchorObject(curRig, activeSpecial.anchor);
    anchorObj.add(inst.group);

    // Subtle emitter origin gizmo sphere so user sees exact emitter placement while transforming
    const mGeo = new THREE.SphereGeometry(0.065, 12, 10);
    const mMat = new THREE.MeshBasicMaterial({
      color: '#FACC15',
      wireframe: true,
      transparent: true,
      opacity: 0.85,
    });
    const marker = new THREE.Mesh(mGeo, mMat);
    inst.group.add(marker);

    vfxInstRef.current = inst;
    markerRef.current = marker;
  }, [
    activeSpecial?.id,
    activeSpecial?.vfxId,
    activeSpecial?.anchor,
    creatureVisualKey,
  ]);

  // Fast live transform/color/spread sync without rebuilding particles
  useEffect(() => {
    if (vfxInstRef.current && activeSpecial) {
      vfxInstRef.current.applyDef(activeSpecial);
    }
  }, [activeSpecial]);

  const filteredVfx = useMemo(
    () =>
      vfxCategoryFilter === 'all'
        ? CREATURE_VFX_CATALOG
        : CREATURE_VFX_CATALOG.filter((m) => m.category === vfxCategoryFilter),
    [vfxCategoryFilter]
  );

  return (
    <div className="flex-1 min-h-0 flex gap-2.5 px-2.5 pb-2.5 pt-2 overflow-hidden">
      {/* =====================================================================
          LEFT PANEL: Load Creature + Body Parts List + Bottom Specials Box
         ===================================================================== */}
      <div className={`w-72 shrink-0 flex flex-col rounded-2xl overflow-hidden ${EMBOSSED_PANEL_CLASS}`}>
        {/* TOP: Load Your Creature */}
        <div className="p-3 border-b-2 border-[#365B43] space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="inline-block px-2.5 py-0.5 rounded-lg bg-[#F3C454] text-[#171C18] text-[11px] font-black uppercase tracking-wider border border-[#2F503B]">
              CREATURE
            </span>
            <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-lg bg-[#2BB673]/20 text-emerald-800 dark:text-[#6EE7B7]">
              {(workingBp.legPairs ?? 2) * 2} Legs
            </span>
          </div>
          <select
            value={selectedCreatureId}
            onChange={(e) => handleLoadCreature(e.target.value)}
            className="w-full px-2.5 py-1.5 rounded-xl text-xs font-extrabold bg-white/90 dark:bg-[#0F1C14] text-slate-900 dark:text-white border-2 border-[#365B43] focus:outline-none"
          >
            {creatureOptions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label} · {c.source}
              </option>
            ))}
          </select>
        </div>

        {/* MIDDLE (Scrollable): Creature Body Parts */}
        <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-2">
          <div>
            <span className="inline-block px-2.5 py-0.5 rounded-lg bg-[#F3C454] text-[#171C18] text-[11px] font-black uppercase tracking-wider border border-[#2F503B]">
              BODY PARTS
            </span>
          </div>
          {(['Core', 'Head & Neck', 'Legs', 'Tail & Wings'] as const).map((grp) => {
            const items = bodyParts.filter((b) => b.group === grp);
            if (items.length === 0) return null;
            return (
              <div key={grp} className="space-y-1">
                <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 px-1">
                  {grp}
                </div>
                <div className="grid grid-cols-1 gap-1">
                  {items.map((bpItem) => {
                    const isSel = rightMode === 'bodyPart' && selectedBoneName === bpItem.boneName;
                    return (
                      <button
                        key={bpItem.boneName}
                        type="button"
                        onClick={() => {
                          setSelectedBoneName(bpItem.boneName);
                          setRightMode('bodyPart');
                        }}
                        className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center justify-between transition ${
                          isSel
                            ? 'bg-amber-400 text-slate-950 shadow-sm'
                            : 'bg-black/5 dark:bg-white/5 text-slate-800 dark:text-slate-200 hover:bg-black/10 dark:hover:bg-white/10'
                        }`}
                      >
                        <span className="truncate">{bpItem.label}</span>
                        {manualPose[bpItem.boneName] && (
                          <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* BOTTOM THIRD: Specials Box */}
        <div className="h-[34%] min-h-[175px] border-t-2 border-[#365B43] bg-black/5 dark:bg-[#0B1610]/80 p-2.5 flex flex-col">
          <div className="flex items-center justify-between mb-2">
            <span className="inline-block px-2.5 py-0.5 rounded-lg bg-[#F3C454] text-[#171C18] text-[11px] font-black uppercase tracking-wider border border-[#2F503B]">
              SPECIALS ({specials.length})
            </span>
            <button
              type="button"
              onClick={() => handleAddSpecial('fireBreath')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-black uppercase inline-flex items-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
              title="Add a new creature special effect & animation"
            >
              <Plus size={12} />
              <span>Add</span>
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto space-y-1.5 pr-0.5">
            {specials.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-3 text-[11px] text-slate-500 dark:text-slate-400">
                <Flame size={18} className="mb-1 opacity-60" />
                <span>Click + Add to give {workingBp.name} fire breath, green toot clouds, glowing auras, or water spouts!</span>
              </div>
            ) : (
              specials.map((sp) => {
                const meta = CREATURE_VFX_CATALOG.find((m) => m.id === sp.vfxId);
                const isSel = rightMode === 'special' && selectedSpecialId === sp.id;
                return (
                  <div
                    key={sp.id}
                    onClick={() => {
                      setSelectedSpecialId(sp.id);
                      setRightMode('special');
                      setTestSpecialPlaying(true);
                    }}
                    className={`p-2 rounded-xl border-2 cursor-pointer transition flex items-center justify-between gap-2 ${
                      isSel
                        ? 'border-amber-400 bg-amber-400/20 text-slate-900 dark:text-white'
                        : 'border-[#365B43]/50 bg-white/60 dark:bg-white/5 text-slate-800 dark:text-slate-200 hover:border-emerald-500/60'
                    }`}
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="text-base shrink-0">{meta?.emoji ?? '✨'}</span>
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold truncate">{sp.name}</div>
                        <div className="text-[10px] opacity-75 truncate">
                          {sp.anchor} · {sp.trigger}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteSpecial(sp.id);
                      }}
                      className="p-1 rounded hover:bg-red-500/20 text-red-500 shrink-0"
                      title="Delete special"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* =====================================================================
          CENTER PANEL: 3D Creature Viewport + AI Prompt + Timeline
         ===================================================================== */}
      <div className="flex-1 min-w-0 flex flex-col gap-2.5 overflow-hidden">
        {/* Top Action & AI Bar */}
        <div className={`px-3 py-2 rounded-2xl flex flex-wrap items-center justify-between gap-2 ${EMBOSSED_PANEL_CLASS}`}>
          <div className="flex items-center gap-1">
            {(['idle', 'walk', 'run'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => {
                  setPreviewState(st);
                  setTestSpecialPlaying(false);
                }}
                className={`px-2.5 py-1 rounded-lg text-xs capitalize ${EMBOSSED_TAB_BASE} ${
                  previewState === st && !testSpecialPlaying ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
                }`}
              >
                {st}
              </button>
            ))}
            {activeSpecial && (
              <button
                type="button"
                onClick={() => {
                  setTestSpecialPlaying(true);
                  setIsPlaying(true);
                  playCreatureSpecialSfx(activeSpecial.sfx);
                }}
                className={`px-2.5 py-1 rounded-lg text-xs inline-flex items-center gap-1 ${EMBOSSED_TAB_BASE} ${
                  testSpecialPlaying ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                }`}
              >
                <Zap size={12} />
                <span>Test Special</span>
              </button>
            )}
          </div>

          <div className="flex-1 min-w-[220px] max-w-md flex items-center gap-1.5">
            <input
              type="text"
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleAiGenerate();
              }}
              placeholder="AI Motion: e.g. swaying camel walk + green toot cloud when player is near"
              className="flex-1 px-2.5 py-1.5 rounded-xl text-xs bg-white/90 dark:bg-[#0F1C14] text-slate-900 dark:text-white border-2 border-[#365B43] focus:outline-none"
            />
            <button
              type="button"
              onClick={handleAiGenerate}
              className={`px-2.5 py-1.5 rounded-xl text-xs inline-flex items-center gap-1 whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
            >
              <Wand2 size={12} />
              <span>AI Motion</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleApplyAndSaveToWorld}
            className={`px-3 py-1.5 rounded-xl text-xs inline-flex items-center gap-1.5 whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
          >
            <Save size={13} />
            <span>Apply &amp; Save to World</span>
          </button>
        </div>

        {/* 3D Viewport Canvas */}
        <div className="flex-1 min-h-0 relative rounded-2xl overflow-hidden border-2 border-[#365B43] bg-[#0B1218]">
          <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
          {toast && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold shadow-lg flex items-center gap-1.5">
              <Check size={13} />
              <span>{toast}</span>
            </div>
          )}
          <div className="absolute bottom-2.5 left-3 px-2.5 py-1 rounded-lg bg-black/55 text-[11px] font-bold text-slate-200 pointer-events-none">
            Drag to orbit · Scroll to zoom · {workingBp.name} ({gait.pattern} gait)
          </div>
        </div>

        {/* Bottom Timeline & VFX Cue Strip */}
        <div className={`px-3 py-2.5 rounded-2xl space-y-2 ${EMBOSSED_PANEL_CLASS}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsPlaying((p) => !p)}
                className={`px-2.5 py-1 rounded-lg text-xs inline-flex items-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
              >
                {isPlaying ? <Pause size={12} /> : <Play size={12} />}
                <span>{isPlaying ? 'Pause' : 'Play'}</span>
              </button>
              <span className="text-[11px] font-extrabold text-slate-700 dark:text-slate-200">
                {activeSpecial ? `Special Timeline: ${activeSpecial.name}` : 'Pose Timeline'}
              </span>
            </div>
            <div className="flex items-center gap-2 text-[11px] font-bold text-slate-600 dark:text-slate-300">
              <span>{Math.round(playhead * 100)}%</span>
              {activeSpecial && (
                <button
                  type="button"
                  onClick={() => {
                    updateActiveSpecial((sp) => {
                      const clip = sp.motionClip ?? createEmptySpecialClip(sp.name);
                      const kfs: CustomPoseKeyframe[] = [
                        ...clip.keyframes,
                        {
                          id: uid(),
                          time: Number(playhead.toFixed(3)),
                          hipsOffsetY: 0,
                          bones: { ...manualPose },
                        },
                      ].sort((a, b) => a.time - b.time);
                      return { ...sp, motionClip: { ...clip, keyframes: kfs } };
                    });
                    flashToast(`Captured keyframe at ${Math.round(playhead * 100)}%`);
                  }}
                  className={`px-2 py-0.5 rounded-lg text-[11px] inline-flex items-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                >
                  <KeyRound size={11} />
                  <span>+ Keyframe</span>
                </button>
              )}
            </div>
          </div>

          <div className="relative h-7 rounded-xl bg-black/15 dark:bg-black/40 border border-[#365B43]/60 flex items-center px-2">
            {/* VFX Active Window Highlight */}
            {activeSpecial && (
              <div
                style={{
                  left: `${activeSpecial.vfxStartFrac * 100}%`,
                  width: `${Math.max(4, (activeSpecial.vfxEndFrac - activeSpecial.vfxStartFrac) * 100)}%`,
                }}
                className="absolute top-1 bottom-1 rounded-md bg-amber-400/35 border border-amber-400/80 pointer-events-none"
                title="VFX active window"
              />
            )}
            {/* Keyframe Diamonds */}
            {(activeClip?.keyframes ?? []).map((kf) => (
              <div
                key={kf.id}
                style={{ left: `${kf.time * 100}%` }}
                className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rotate-45 bg-emerald-400 border border-slate-900 pointer-events-none"
              />
            ))}
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={playhead}
              onChange={(e) => {
                setIsPlaying(false);
                setPlayhead(Number(e.target.value));
              }}
              className="relative z-10 w-full accent-amber-400 cursor-pointer"
            />
          </div>
        </div>
      </div>

      {/* =====================================================================
          RIGHT PANEL: Contextual Inspector (Body Part OR Special VFX/Transform/Logic)
         ===================================================================== */}
      <div className={`w-80 shrink-0 rounded-2xl overflow-y-auto p-3 space-y-3.5 ${EMBOSSED_PANEL_CLASS}`}>
        {rightMode === 'bodyPart' ? (
          <>
            {/* Selected Bone Rotation Controls */}
            <div>
              <div className="flex items-center justify-between">
                <span className="inline-block px-3 py-1 rounded-t-xl bg-[#F3C454] text-[#171C18] text-xs font-black uppercase tracking-wider border-2 border-b-0 border-[#2F503B]">
                  PART SHAPER
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setBoneAxis(0, 0);
                    setBoneAxis(1, 0);
                    setBoneAxis(2, 0);
                  }}
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold inline-flex items-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARKER}`}
                >
                  <RotateCcw size={10} />
                  <span>Reset</span>
                </button>
              </div>
              <div className="p-2.5 rounded-b-2xl rounded-tr-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
                <div className="text-xs font-black text-slate-900 dark:text-[#F3C454] truncate pb-1 border-b border-[#365B43]/50">
                  {bodyParts.find((b) => b.boneName === selectedBoneName)?.label ?? selectedBoneName}
                </div>
                {(['Pitch (X)', 'Yaw (Y)', 'Roll (Z)'] as const).map((axisLabel, idx) => (
                  <label key={axisLabel} className="block space-y-1">
                    <div className="flex justify-between text-[11px] font-extrabold text-slate-800 dark:text-slate-200">
                      <span>{axisLabel}</span>
                      <span>{Math.round(currentBoneAngles[idx as 0 | 1 | 2])}°</span>
                    </div>
                    <input
                      type="range"
                      min={-135}
                      max={135}
                      step={1}
                      value={currentBoneAngles[idx as 0 | 1 | 2]}
                      onChange={(e) => setBoneAxis(idx as 0 | 1 | 2, Number(e.target.value))}
                      className="w-full accent-[#F3C454]"
                    />
                  </label>
                ))}
              </div>
            </div>

            {/* Locomotion Gait DNA */}
            <div>
              <span className="inline-block px-3 py-1 rounded-t-xl bg-[#F3C454] text-[#171C18] text-xs font-black uppercase tracking-wider border-2 border-b-0 border-[#2F503B]">
                GAIT DNA
              </span>
              <div className="p-2.5 rounded-b-2xl rounded-tr-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
                <div className="grid grid-cols-2 gap-1.5">
                  {GAIT_PATTERN_PRESETS.map((gp) => (
                    <button
                      key={gp.pattern}
                      type="button"
                      onClick={() => {
                        updateGait({ pattern: gp.pattern, ...gp.defaults });
                        setPreviewState('walk');
                      }}
                      className={`px-2 py-1.5 rounded-lg text-[11px] font-extrabold text-left flex items-center gap-1.5 border-2 transition ${
                        gait.pattern === gp.pattern
                          ? 'bg-[#F3C454] text-[#171C18] border-[#2F503B]'
                          : 'bg-[#E6F0E4] dark:bg-[#15251B] text-slate-800 dark:text-slate-200 border-[#365B43]'
                      }`}
                      title={gp.blurb}
                    >
                      <span>{gp.emoji}</span>
                      <span className="truncate">{gp.label}</span>
                    </button>
                  ))}
                </div>

                {(
                  [
                    ['strideLength', 'Stride Length', 0.5, 1.8],
                    ['bodySwayRoll', 'Body Sway / Roll', 0, 1.9],
                    ['hipBounce', 'Hip Bounce', 0, 1.9],
                    ['kneeLift', 'Knee Lift', 0.5, 1.9],
                    ['speedScale', 'Walk Cadence', 0.5, 1.8],
                  ] as const
                ).map(([key, label, min, max]) => (
                  <label key={key} className="block space-y-0.5">
                    <div className="flex justify-between text-[11px] font-bold text-slate-700 dark:text-slate-300">
                      <span>{label}</span>
                      <span>{gait[key].toFixed(2)}×</span>
                    </div>
                    <input
                      type="range"
                      min={min}
                      max={max}
                      step={0.05}
                      value={gait[key]}
                      onChange={(e) => updateGait({ [key]: Number(e.target.value) })}
                      className="w-full accent-[#2BB673]"
                    />
                  </label>
                ))}
              </div>
            </div>
          </>
        ) : activeSpecial ? (
          <>
            {/* Special Name */}
            <div className="space-y-1">
              <span className="inline-block px-2.5 py-0.5 rounded-lg bg-[#F3C454] text-[#171C18] text-[10px] font-black uppercase tracking-wider border border-[#2F503B]">
                SPECIAL NAME
              </span>
              <input
                type="text"
                value={activeSpecial.name}
                onChange={(e) => updateActiveSpecial((sp) => ({ ...sp, name: e.target.value }))}
                className="w-full px-2.5 py-1.5 rounded-xl text-xs font-extrabold bg-white/90 dark:bg-[#0F1C14] text-slate-900 dark:text-white border-2 border-[#365B43]"
              />
            </div>

            {/* 1. Curated Creature VFX Asset Picker */}
            <div>
              <span className="inline-block px-3 py-1 rounded-t-xl bg-[#F3C454] text-[#171C18] text-xs font-black uppercase tracking-wider border-2 border-b-0 border-[#2F503B]">
                1. SPECIAL FX
              </span>
              <div className="p-2.5 rounded-b-2xl rounded-tr-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
              <div className="flex flex-wrap gap-1">
                {(['all', 'streams', 'clouds', 'auras', 'trails'] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setVfxCategoryFilter(cat)}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase ${
                      vfxCategoryFilter === cat
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-black/10 dark:bg-white/10 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-1 max-h-40 overflow-y-auto pr-0.5">
                {filteredVfx.map((fx) => {
                  const sel = activeSpecial.vfxId === fx.id;
                  return (
                    <button
                      key={fx.id}
                      type="button"
                      onClick={() => {
                        updateActiveSpecial((sp) => ({
                          ...sp,
                          vfxId: fx.id,
                          color: fx.defaultColor,
                          secondaryColor: fx.defaultSecondary,
                          anchor: fx.defaultAnchor,
                          sfx: fx.defaultSfx,
                          trigger: fx.isContinuousAura ? 'alwaysOnAura' : sp.trigger,
                        }));
                        playCreatureSpecialSfx(fx.defaultSfx);
                      }}
                      className={`px-2 py-1.5 rounded-lg text-[11px] font-bold text-left flex items-center gap-1.5 border transition ${
                        sel
                          ? 'bg-amber-400 text-slate-950 border-amber-600'
                          : 'bg-white/70 dark:bg-white/5 text-slate-800 dark:text-slate-200 border-[#365B43]/40'
                      }`}
                      title={fx.description}
                    >
                      <span>{fx.emoji}</span>
                      <span className="truncate">{fx.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <label className="text-[10px] font-bold flex items-center justify-between gap-1 bg-black/5 dark:bg-white/5 px-2 py-1 rounded-lg">
                  <span>Color 1</span>
                  <input
                    type="color"
                    value={activeSpecial.color}
                    onChange={(e) => updateActiveSpecial((sp) => ({ ...sp, color: e.target.value }))}
                    className="w-6 h-5 rounded cursor-pointer"
                  />
                </label>
                <label className="text-[10px] font-bold flex items-center justify-between gap-1 bg-black/5 dark:bg-white/5 px-2 py-1 rounded-lg">
                  <span>Color 2</span>
                  <input
                    type="color"
                    value={activeSpecial.secondaryColor}
                    onChange={(e) => updateActiveSpecial((sp) => ({ ...sp, secondaryColor: e.target.value }))}
                    className="w-6 h-5 rounded cursor-pointer"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="block text-[10px] font-bold">
                  <span>Intensity ({activeSpecial.intensity.toFixed(1)})</span>
                  <input
                    type="range"
                    min={0.3}
                    max={2.0}
                    step={0.1}
                    value={activeSpecial.intensity}
                    onChange={(e) => updateActiveSpecial((sp) => ({ ...sp, intensity: Number(e.target.value) }))}
                    className="w-full accent-amber-400"
                  />
                </label>
                <label className="block text-[10px] font-bold">
                  <span>Spread ({activeSpecial.spread.toFixed(1)})</span>
                  <input
                    type="range"
                    min={0.3}
                    max={2.0}
                    step={0.1}
                    value={activeSpecial.spread}
                    onChange={(e) => updateActiveSpecial((sp) => ({ ...sp, spread: Number(e.target.value) }))}
                    className="w-full accent-amber-400"
                  />
                </label>
              </div>
              </div>
            </div>

            {/* 2. Bone Anchor & Transform (Move / Rotate / Scale) */}
            <div>
              <span className="inline-block px-3 py-1 rounded-t-xl bg-[#F3C454] text-[#171C18] text-xs font-black uppercase tracking-wider border-2 border-b-0 border-[#2F503B]">
                2. ANCHOR &amp; SIZE
              </span>
              <div className="p-2.5 rounded-b-2xl rounded-tr-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
              <select
                value={activeSpecial.anchor}
                onChange={(e) =>
                  updateActiveSpecial((sp) => ({ ...sp, anchor: e.target.value as CreatureSpecialAnchor }))
                }
                className="w-full px-2 py-1 rounded-lg text-xs font-bold bg-white/90 dark:bg-[#0F1C14] text-slate-900 dark:text-white border border-[#365B43]"
              >
                <option value="mouth">Attach: Mouth</option>
                <option value="head">Attach: Head / Eyes</option>
                <option value="chest">Attach: Chest</option>
                <option value="torso">Attach: Torso / Back</option>
                <option value="hips">Attach: Hips</option>
                <option value="rear">Attach: Rear / Butt</option>
                <option value="tailTip">Attach: Tail Tip</option>
                <option value="frontPaws">Attach: Front Paws</option>
                <option value="allPaws">Attach: All Paws</option>
                <option value="wholeBody">Attach: Whole Body Aura</option>
              </select>

              <div className="grid grid-cols-3 gap-1.5">
                {(['Move X', 'Move Y', 'Move Z'] as const).map((lbl, idx) => (
                  <label key={lbl} className="block text-[10px] font-bold">
                    <span>{lbl}: {activeSpecial.offset[idx].toFixed(2)}</span>
                    <input
                      type="range"
                      min={-1.2}
                      max={1.2}
                      step={0.02}
                      value={activeSpecial.offset[idx]}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        updateActiveSpecial((sp) => {
                          const next: [number, number, number] = [...sp.offset];
                          next[idx] = v;
                          return { ...sp, offset: next };
                        });
                      }}
                      className="w-full accent-emerald-500"
                    />
                  </label>
                ))}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(['Rot X', 'Rot Y', 'Rot Z'] as const).map((lbl, idx) => (
                  <label key={lbl} className="block text-[10px] font-bold">
                    <span>{lbl}: {Math.round(activeSpecial.rotationDeg[idx])}°</span>
                    <input
                      type="range"
                      min={-180}
                      max={180}
                      step={5}
                      value={activeSpecial.rotationDeg[idx]}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        updateActiveSpecial((sp) => {
                          const next: [number, number, number] = [...sp.rotationDeg];
                          next[idx] = v;
                          return { ...sp, rotationDeg: next };
                        });
                      }}
                      className="w-full accent-emerald-500"
                    />
                  </label>
                ))}
              </div>
              <label className="block text-[10px] font-bold">
                <span>Scale ({activeSpecial.scale.toFixed(2)}×)</span>
                <input
                  type="range"
                  min={0.3}
                  max={2.6}
                  step={0.05}
                  value={activeSpecial.scale}
                  onChange={(e) => updateActiveSpecial((sp) => ({ ...sp, scale: Number(e.target.value) }))}
                  className="w-full accent-amber-400"
                />
              </label>

              {/* Timeline VFX Start/End + Sound */}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <label className="block text-[10px] font-bold">
                  <span>FX Start ({Math.round(activeSpecial.vfxStartFrac * 100)}%)</span>
                  <input
                    type="range"
                    min={0}
                    max={0.95}
                    step={0.05}
                    value={activeSpecial.vfxStartFrac}
                    onChange={(e) => updateActiveSpecial((sp) => ({ ...sp, vfxStartFrac: Number(e.target.value) }))}
                    className="w-full accent-amber-400"
                  />
                </label>
                <label className="block text-[10px] font-bold">
                  <span>FX End ({Math.round(activeSpecial.vfxEndFrac * 100)}%)</span>
                  <input
                    type="range"
                    min={0.05}
                    max={1}
                    step={0.05}
                    value={activeSpecial.vfxEndFrac}
                    onChange={(e) => updateActiveSpecial((sp) => ({ ...sp, vfxEndFrac: Number(e.target.value) }))}
                    className="w-full accent-amber-400"
                  />
                </label>
              </div>

              <div className="flex items-center gap-1.5">
                <select
                  value={activeSpecial.sfx}
                  onChange={(e) =>
                    updateActiveSpecial((sp) => ({ ...sp, sfx: e.target.value as CreatureSpecialSfxId }))
                  }
                  className="flex-1 px-2 py-1 rounded-lg text-xs font-bold bg-white/90 dark:bg-[#0F1C14] text-slate-900 dark:text-white border border-[#365B43]"
                >
                  <option value="none">SFX: None</option>
                  <option value="fireWhoosh">SFX: Fire / Wind Whoosh</option>
                  <option value="tootPoot">SFX: Toot / Poot</option>
                  <option value="roar">SFX: Beast Roar</option>
                  <option value="waterSplash">SFX: Water Splash</option>
                  <option value="zap">SFX: Electric Zap</option>
                  <option value="chime">SFX: Magic Chime</option>
                  <option value="stompThud">SFX: Heavy Stomp</option>
                  <option value="bubbles">SFX: Bubbling</option>
                </select>
                <button
                  type="button"
                  onClick={() => playCreatureSpecialSfx(activeSpecial.sfx)}
                  className="p-1.5 rounded-lg bg-amber-400 text-slate-950"
                  title="Preview sound"
                >
                  <Volume2 size={13} />
                </button>
              </div>
              </div>
            </div>

            {/* 3. Open-World Trigger Logic */}
            <div>
              <span className="inline-block px-3 py-1 rounded-t-xl bg-[#F3C454] text-[#171C18] text-xs font-black uppercase tracking-wider border-2 border-b-0 border-[#2F503B]">
                3. WORLD TRIGGER
              </span>
              <div className="p-2.5 rounded-b-2xl rounded-tr-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
              <select
                value={activeSpecial.trigger}
                onChange={(e) =>
                  updateActiveSpecial((sp) => ({ ...sp, trigger: e.target.value as CreatureSpecialTrigger }))
                }
                className="w-full px-2 py-1 rounded-lg text-xs font-bold bg-white/90 dark:bg-[#0F1C14] text-slate-900 dark:text-white border border-[#365B43]"
              >
                <option value="ambientIdle">When: Ambient Idle Quirk</option>
                <option value="playerNear">When: Player Approaches</option>
                <option value="onAttack">When: Attacking / Provoked</option>
                <option value="whenHappy">When: Happy / Greeted</option>
                <option value="onJumpStomp">When: Running / Stomping</option>
                <option value="alwaysOnAura">When: Always On (Passive Aura)</option>
                <option value="manualOnly">When: Manual Trigger Only</option>
              </select>

              <div className="grid grid-cols-2 gap-2">
                <label className="block text-[10px] font-bold">
                  <span>Radius ({activeSpecial.triggerRadius}m)</span>
                  <input
                    type="range"
                    min={2}
                    max={18}
                    step={0.5}
                    value={activeSpecial.triggerRadius}
                    onChange={(e) => updateActiveSpecial((sp) => ({ ...sp, triggerRadius: Number(e.target.value) }))}
                    className="w-full accent-emerald-500"
                  />
                </label>
                <label className="block text-[10px] font-bold">
                  <span>Cooldown ({activeSpecial.cooldownSec}s)</span>
                  <input
                    type="range"
                    min={1}
                    max={25}
                    step={1}
                    value={activeSpecial.cooldownSec}
                    onChange={(e) => updateActiveSpecial((sp) => ({ ...sp, cooldownSec: Number(e.target.value) }))}
                    className="w-full accent-emerald-500"
                  />
                </label>
              </div>

              <select
                value={activeSpecial.impact}
                onChange={(e) =>
                  updateActiveSpecial((sp) => ({ ...sp, impact: e.target.value as CreatureSpecialImpact }))
                }
                className="w-full px-2 py-1 rounded-lg text-xs font-bold bg-white/90 dark:bg-[#0F1C14] text-slate-900 dark:text-white border border-[#365B43]"
              >
                <option value="cosmetic">Impact: Visual / Funny Only</option>
                <option value="knockback">Impact: Knockback Push</option>
                <option value="damage">Impact: Damage (Baddie)</option>
                <option value="healBuff">Impact: Heal / Speed Buff (Buddy)</option>
                <option value="stinkSlow">Impact: Stink Cloud Slow</option>
              </select>
              </div>
            </div>

            <button
              type="button"
              onClick={handleApplyAndSaveToWorld}
              className={`w-full py-2 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
            >
              <Check size={14} />
              <span>Apply Special to {workingBp.name}</span>
            </button>
          </>
        ) : (
          <div className="text-xs text-slate-500 p-4 text-center">
            Select a body part or click <strong>+ Add</strong> under Specials to configure an effect.
          </div>
        )}
      </div>
    </div>
  );
};

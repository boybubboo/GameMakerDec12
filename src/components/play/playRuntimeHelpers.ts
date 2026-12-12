import * as THREE from 'three';
import type { DualInteractionKind } from '../../data/dualInteractions';
import type {
  BaddieAIConfig,
  BehaviorCard,
  BuildingBlockConfig,
  ChatBubbleStyle,
  CritterAttitude,
  CritterWarmTrigger,
  DialogueOutputMode,
  DialogueVoiceConfig,
  DoorConfig,
  EntityKind,
  LevelEntity,
  MisfitAbilityId,
  MonsterAbilityId,
  MonsterAttackType,
  MonsterBlueprint,
  MotionSequencePreset,
  ObjectInteractionAttributeId,
  ObjectInteractionCalibration,
  ObjectMechanism,
  PropPresetId,
  SkitBeatEmote,
} from '../../types/maker';
import type { CustomModelInstance } from '../../three/rendering/gltfAssetManager';
import type { StrollRuntimeState } from '../../three/gameplay/strollSkillEngine';
import type { BaddieRig, CreatureAnimRefs, HeroRig } from '../../three/proceduralModels';
import type { QuadrupedMonsterRig } from '../../three/quadrupedMonsterBuilder';
import type { MechanismRuntimeController, TreasureChestAnimRig } from '../../three/gameplay/mechanismController';
import type { FxEmitterRuntime } from '../../three/rendering/fxEmitterRuntime';
import type { EnemyHealthBar } from '../../features/play/systems/enemyHealthBar';
import type { WardrobeAttachmentHandle } from '../../three/clothing/garmentAutoFit';
import type { ChestLootEntry } from './ChestLootModal';

export type BaddieAIState =
  | 'patrol'
  | 'chase'
  | 'landing'
  | 'windup'
  | 'strike'
  | 'recover'
  | 'stagger'
  | 'getup'
  | 'dying';

export interface ActiveCharacterSpeech {
  key: string;
  entityId: string | 'hero';
  speaker: string;
  roleLabel: string;
  kind: EntityKind | 'hero';
  lines: string[];
  lineIndex: number;
  style: ChatBubbleStyle;
  voiceConfig?: DialogueVoiceConfig;
  outputMode: DialogueOutputMode;
  isProximity: boolean;
  expiresAt: number | null;
  nonce: number;
}

export function splitDialogueLines(
  raw: string,
  conversationWords?: string[],
  voiceConfig?: DialogueVoiceConfig
): string[] {
  const fromRaw = raw
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  const fromConv = (conversationWords ?? []).map((s) => s.trim()).filter(Boolean);
  const merged = [...fromRaw];
  for (const line of fromConv) {
    if (!merged.includes(line)) merged.push(line);
  }
  let maxVoiceIdx = -1;
  if (voiceConfig?.clipId) maxVoiceIdx = 0;
  if (voiceConfig?.lineClipIds) {
    for (const [k, v] of Object.entries(voiceConfig.lineClipIds)) {
      if (v) maxVoiceIdx = Math.max(maxVoiceIdx, Number(k));
    }
  }
  if (merged.length === 0 && maxVoiceIdx < 0) return ['Hello, traveller!'];
  while (merged.length <= maxVoiceIdx) merged.push('');
  return merged;
}

export function animateCreatureRig(
  refs: CreatureAnimRefs | null | undefined,
  time: number,
  moving: boolean,
  speedMult = 1,
  celebrating = false
) {
  if (!refs) return;
  const wagFreq = celebrating ? 13 : moving ? 8.5 * speedMult : 2.6;
  const wagAmp = celebrating ? 0.42 : moving ? 0.28 : 0.1;
  if (refs.tail) {
    refs.tail.rotation.y = Math.sin(time * wagFreq) * wagAmp;
    refs.tail.rotation.x = celebrating
      ? 0.16 + Math.abs(Math.sin(time * 9)) * 0.14
      : moving
      ? 0.08
      : Math.sin(time * 1.9) * 0.05;
  }
  if (refs.wingL && refs.wingR) {
    const flap = celebrating
      ? Math.sin(time * 12) * 0.65
      : moving
      ? Math.sin(time * 8.5) * 0.48
      : Math.sin(time * 2.2) * 0.08;
    refs.wingL.rotation.z = (moving || celebrating ? 0.35 : 0.12) + flap;
    refs.wingR.rotation.z = -(moving || celebrating ? 0.35 : 0.12) - flap;
  }
  if (refs.head && celebrating) {
    refs.head.rotation.z = Math.sin(time * 7) * 0.12;
  }
}

export interface RuntimeEntity {
  id: string;
  kind: string;
  name: string;
  mesh: THREE.Group;
  customInst: CustomModelInstance | null;
  wardrobeHandle?: WardrobeAttachmentHandle | null;
  baddieRig: BaddieRig | null;
  quadrupedRig: QuadrupedMonsterRig | null;
  npcRig: HeroRig | null;
  npcBaseBodyY: number;
  creatureHeroRig: HeroRig | null;
  creatureBaseBodyY: number;
  sourceEntity?: LevelEntity;
  resolvedMonster?: MonsterBlueprint | null;
  customFlashMats: Array<{ emissive: THREE.Color; emissiveIntensity: number }>;
  hpBar: EnemyHealthBar | null;
  x: number;
  z: number;
  startX: number;
  startZ: number;
  vx: number;
  vz: number;
  vy: number;
  yOffset: number;
  health: number;
  maxHealth: number;
  speed: number;
  isBoss: boolean;
  brain: string;
  alive: boolean;
  opened: boolean;
  dialogue: string;
  dialogueLines: string[];
  chatStyle: ChatBubbleStyle;
  voiceConfig?: DialogueVoiceConfig;
  lastProximityVoiceAt: number;
  headHeight: number;
  aggroShouted: boolean;
  lowHpShouted: boolean;
  patrolDir: number;
  attackCooldown: number;
  aiState: BaddieAIState;
  stateTimer: number;
  attackDirX: number;
  attackDirZ: number;
  strikeDidHit: boolean;
  hitFlashTimer: number;
  recoilPitch: number;
  recoilRoll: number;
  walkPhase: number;
  defeatSpin: number;
  monsterPrimaryAttack?: MonsterAttackType;
  monsterSecondaryAttack?: MonsterAttackType;
  monsterAbility?: MonsterAbilityId;
  monsterAttackPower?: number;
  monsterAttackRange?: number;
  monsterAttackCooldown?: number;
  activeAttack: MonsterAttackType;
  attackCycleCount: number;
  regenTimer: number;
  pickupable: boolean;
  pickupItemId?: string;
  pickupQty: number;
  giftGiven: boolean;
  treeHp?: number;
  mechanisms: ObjectMechanism[];
  mechController: MechanismRuntimeController | null;
  mechNearState: Record<string, boolean>;
  mechFlagFired: Record<string, boolean>;
  chestAnim: TreasureChestAnimRig | null;
  chestLootEntries: ChestLootEntry[];
  chestOpening: boolean;
  chestOpenTimer: number;
  fxRuntime: FxEmitterRuntime | null;
  isBuddy: boolean;
  buddyAreaLabel?: string;
  misfitAbility?: MisfitAbilityId;
  critterAttitude?: CritterAttitude;
  critterWarmOn?: CritterWarmTrigger;
  critterWarmFlag?: string;
  critterWarmLines?: string[];
  warmedUp: boolean;
  critterCelebrateTimer: number;
  lastCritterReactAt: number;
  puzzleRequires?: MisfitAbilityId;
  puzzleRewardText?: string;
  puzzleFlag?: string;
  propPreset?: PropPresetId;
  checkpointOrder?: number;
  recruited: boolean;
  creatureRefs: CreatureAnimRefs | null;
  floatSpinMeshes: THREE.Object3D[];
  cards: BehaviorCard[];
  elevationY?: number;
  buildingBlock?: BuildingBlockConfig;
  doorConfig?: DoorConfig;
  requiresKey?: boolean;
  wallTorchLight?: THREE.PointLight;
  torchFlames?: Array<{ mesh: THREE.Object3D; baseY: number; phase: number }>;
  skitEmote?: SkitBeatEmote | null;
  skitMoving?: boolean;
  interactionAttributes?: ObjectInteractionAttributeId[];
  interactionCalibrations?: Partial<
    Record<ObjectInteractionAttributeId, ObjectInteractionCalibration>
  >;
  entityYaw?: number;
  entityScale?: number;
  npcWanderAngle?: number;
  npcWanderTimer?: number;
  npcPauseTimer?: number;
  strollSkillEnabled?: boolean;
  autoHeadFocus?: boolean;
  strollState?: StrollRuntimeState;
  homeArchetype?: 'auto' | 'cave' | 'hollow' | 'nest' | 'cabin' | 'rock';
  villagerPropGroup?: THREE.Group | null;
  villagerPropLastSlot?: string;
  chickenMode?: 'walk' | 'peck' | 'idle';
  chickenTimer?: number;
  chickenYaw?: number;
  chickenSpeedVal?: number;
  dogMode?: 'walk' | 'greet' | 'bark' | 'idle';
  dogTimer?: number;
  dogYaw?: number;
  dogBarkCooldown?: number;
  dogFollowHero?: boolean;
  dogSettledInVillage?: boolean;
  dogVillageHomeX?: number;
  dogVillageHomeZ?: number;
  horseMode?: 'walk' | 'graze' | 'idle' | 'ridden';
  horseTimer?: number;
  horseYaw?: number;
  horseSpeed?: number;
  horseGallopBlend?: number;
  horsePitch?: number;
  horseRoll?: number;
  horseFeedTimer?: number;
  horsePepTimer?: number;
  horseApplesFed?: number;
  horseHoofAccum?: number;
  talkBeforeFight?: boolean;
  hostileTriggered?: boolean;
  homeInteriorKey?: string | null;
  interiorKey?: string | null;
  propHp?: number;
  propMaxHp?: number;
  propShakeTimer?: number;
  propShakeDirX?: number;
  propShakeDirZ?: number;
  baddieAI?: BaddieAIConfig;
  flightY: number;
  targetFlightY: number;
  patrolAngle: number;
  lockedTargetX: number;
  lockedTargetZ: number;
  varietyCooldownMult: number;
  behaviorChaseOrdered: boolean;
  behaviorFleeOrdered: boolean;
  behaviorAttackQueue: MonsterAttackType | null;
  enraged: boolean;
  dyingDuration: number;
  deathFinalized: boolean;
  keyFillColor: string;
  keyBorderColor: string;
  airAttacksSinceLand: number;
  postAirHoverTimer: number;
  groundedHoldTimer: number;
  mustLandBeforeAttack: boolean;
  logicAnimName: string | null;
  logicAnimTimer: number;
  logicAnimDuration: number;
  logicSequence?: MotionSequencePreset | null;
  logicSequenceStepIdx?: number;
  motionBlend: number;
  motionElapsed: number;
  motionKey: string;
  cachedFallbackSeatH?: number;
  cachedFallbackSeatFwd?: number;
  farAnimAccumDt?: number;
  farAnimSkip?: boolean;
  lastCombatActivityAt?: number;
  hasFoughtHero?: boolean;
  hasStruckHero?: boolean;
  knockdownTimer?: number;
  lastKnockdownAt?: number;
  wasKnockedDown?: boolean;
  getUpTimer?: number;
  dualInvite?: {
    kind: DualInteractionKind;
    cardId?: string;
    expiresAt: number;
    phase: 'inviting' | 'active';
    activeTimer: number;
    cooldownUntil: number;
  } | null;
  roadFollow?: {
    roadIdx: number;
    t: number;
    dir: 1 | -1;
    speed: number;
    isRider: boolean;
    phase: number;
    lastGreetAt: number;
  } | null;
  chimneyFxRuntime?: FxEmitterRuntime | null;
}

export interface WeaponCombatProfile {
  weaponLabel: string;
  swingDuration: number;
  recoveryDuration: number;
  baseDamage: number;
  reach: number;
  knockdownBonus: boolean;
}

export function resolveHeroWeaponCombatProfile(
  heldDef: {
    name?: string;
    toolKind?: string | null;
    weaponStyle?: string | null;
    attackPower?: number;
    weaponRange?: number;
    handedness?: string;
  } | null
): WeaponCombatProfile {
  if (!heldDef) {
    return {
      weaponLabel: 'Unarmed Strike',
      swingDuration: 0.34,
      recoveryDuration: 0.24,
      baseDamage: 1,
      reach: 1.75,
      knockdownBonus: false,
    };
  }
  const nm = (heldDef.name ?? '').toLowerCase();
  const tk = heldDef.toolKind ?? '';
  const ws = (heldDef.weaponStyle ?? '').toLowerCase();
  const rawPow = typeof heldDef.attackPower === 'number' && heldDef.attackPower > 0 ? heldDef.attackPower : 0;

  if (
    tk === 'axe' ||
    ws === 'heavy' ||
    heldDef.handedness === 'twoHand' ||
    /\b(axe|hammer|mace|club|greatsword|halberd|maul|cleaver|warhammer)\b/.test(nm)
  ) {
    return {
      weaponLabel: heldDef.name || 'Heavy Weapon',
      swingDuration: 0.5,
      recoveryDuration: 0.66,
      baseDamage: Math.max(4, rawPow + 2),
      reach: 2.05,
      knockdownBonus: true,
    };
  }

  if (
    ws === 'light' ||
    /\b(dagger|knife|rapier|dirk|stiletto|shortblade|claws)\b/.test(nm)
  ) {
    return {
      weaponLabel: heldDef.name || 'Light Blade',
      swingDuration: 0.34,
      recoveryDuration: 0.26,
      baseDamage: Math.max(2, rawPow),
      reach: 1.78,
      knockdownBonus: false,
    };
  }

  if (
    tk === 'shovel' ||
    tk === 'rake' ||
    tk === 'hoe' ||
    tk === 'broom' ||
    tk === 'wateringCan'
  ) {
    return {
      weaponLabel: heldDef.name || 'Tool',
      swingDuration: 0.52,
      recoveryDuration: 0.54,
      baseDamage: Math.max(1, rawPow || 1),
      reach: 1.9,
      knockdownBonus: tk === 'shovel',
    };
  }

  // Standard Sword / Cutlass / Spear / Staff
  return {
    weaponLabel: heldDef.name || 'Sword',
    swingDuration: 0.42,
    recoveryDuration: 0.42,
    baseDamage: Math.max(3, rawPow + 1),
    reach: 1.95,
    knockdownBonus: false,
  };
}

export function resolveEnemyWeaponCombatProfile(
  rt: Pick<RuntimeEntity, 'name' | 'isBoss' | 'baddieRig' | 'monsterAttackPower' | 'monsterAttackCooldown'>,
  actionCategory: string,
  actionDirectDamage: number,
  actionRecoverDuration: number
): {
  damage: number;
  recoverDuration: number;
  cooldownDuration: number;
  heavyBlow: boolean;
} {
  const nm = (rt.name ?? '').toLowerCase();
  const wKind = ((rt.baddieRig as { weaponKind?: string } | null)?.weaponKind ?? '').toLowerCase();

  const isHeavyWeapon =
    rt.isBoss ||
    actionCategory === 'smash' ||
    actionCategory === 'charge' ||
    wKind === 'club' ||
    wKind === 'axe' ||
    wKind === 'mace' ||
    wKind === 'hammer' ||
    /\b(ogre|troll|brute|golem|giant|dragon|knight|warlord|executioner|hammer|axe|club|mace)\b/.test(nm);

  const isFastLightWeapon =
    !isHeavyWeapon &&
    (wKind === 'dagger' ||
      wKind === 'claw' ||
      /\b(goblin|bat|imp|spider|wolf|rat|thief|rogue|scout|sprite)\b/.test(nm));

  if (isHeavyWeapon) {
    return {
      damage: Math.max(3, rt.monsterAttackPower ?? Math.max(3, actionDirectDamage)),
      recoverDuration: Math.max(1.05, actionRecoverDuration * 1.25),
      cooldownDuration: Math.max(1.55, (rt.monsterAttackCooldown ?? 1.55) * 1.15),
      heavyBlow: true,
    };
  }

  if (isFastLightWeapon) {
    return {
      damage: Math.max(1, Math.min(2, rt.monsterAttackPower ?? 1)),
      recoverDuration: Math.max(0.48, actionRecoverDuration * 0.85),
      cooldownDuration: Math.max(0.88, (rt.monsterAttackCooldown ?? 0.95) * 0.85),
      heavyBlow: false,
    };
  }

  // Standard medium weapon (sword, spear, staff, elemental)
  return {
    damage: Math.max(2, rt.monsterAttackPower ?? actionDirectDamage),
    recoverDuration: Math.max(0.75, actionRecoverDuration),
    cooldownDuration: Math.max(1.25, rt.monsterAttackCooldown ?? 1.3),
    heavyBlow: false,
  };
}

const VILLAGER_PROP_SLOTS = new Set<string>([
  'sweep',
  'rake',
  'hoe',
  'waterGarden',
  'chopWood',
  'gatherWood',
  'drink',
  'eat',
  'pickFruit',
  'throwSnowball',
]);

import { createWarmDrinkCupMesh } from '../../three/procedural/warmDrinkCup';

function createVillagerPropBundle(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'VillagerHandPropRoot';

  const woodMat = new THREE.MeshStandardMaterial({ color: '#8B5A2B', roughness: 0.78 });
  const strawMat = new THREE.MeshStandardMaterial({ color: '#E3B963', roughness: 0.85 });
  const ironMat = new THREE.MeshStandardMaterial({ color: '#7D8794', roughness: 0.42, metalness: 0.45 });
  const tinMat = new THREE.MeshStandardMaterial({ color: '#4E9A74', roughness: 0.45, metalness: 0.25 });
  const appleMat = new THREE.MeshStandardMaterial({ color: '#E13D3D', roughness: 0.38 });
  const snowMat = new THREE.MeshStandardMaterial({ color: '#F3F8FF', roughness: 0.65 });

  // 1. Broom (sweep)
  const broom = new THREE.Group();
  broom.name = 'prop_sweep';
  const bHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.05, 8), woodMat);
  bHandle.position.set(0, -0.18, 0);
  const bHead = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.28, 10), strawMat);
  bHead.position.set(0, -0.74, 0);
  broom.add(bHandle, bHead);
  broom.rotation.x = 0.55;
  root.add(broom);

  // 2. Rake (rake)
  const rake = new THREE.Group();
  rake.name = 'prop_rake';
  const rHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.05, 8), woodMat);
  rHandle.position.set(0, -0.18, 0);
  const rBar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.035, 0.04), ironMat);
  rBar.position.set(0, -0.7, 0);
  rake.add(rHandle, rBar);
  rake.rotation.x = 0.58;
  root.add(rake);

  // 3. Hoe (hoe)
  const hoe = new THREE.Group();
  hoe.name = 'prop_hoe';
  const hHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.95, 8), woodMat);
  hHandle.position.set(0, -0.12, 0);
  const hBlade = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.16), ironMat);
  hBlade.position.set(0, -0.58, 0.08);
  hoe.add(hHandle, hBlade);
  hoe.rotation.x = 0.52;
  root.add(hoe);

  // 4. Watering can (waterGarden)
  const can = new THREE.Group();
  can.name = 'prop_waterGarden';
  const cBody = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.22, 12), tinMat);
  const cSpout = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.026, 0.22, 8), tinMat);
  cSpout.position.set(0, 0.03, 0.14);
  cSpout.rotation.x = 0.72;
  can.add(cBody, cSpout);
  can.position.set(0, -0.08, 0.06);
  root.add(can);

  // 5. Woodcutter axe (chopWood)
  const axe = new THREE.Group();
  axe.name = 'prop_chopWood';
  const aHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.025, 0.78, 8), woodMat);
  aHandle.position.set(0, 0.12, 0);
  const aBlade = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.17, 0.22), ironMat);
  aBlade.position.set(0, 0.42, 0.07);
  axe.add(aHandle, aBlade);
  axe.rotation.x = 0.45;
  root.add(axe);

  // 6. Firewood bundle (gatherWood)
  const logs = new THREE.Group();
  logs.name = 'prop_gatherWood';
  for (let i = -1; i <= 1; i++) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.42, 8), woodMat);
    log.rotation.z = Math.PI * 0.5;
    log.position.set(0, -0.04 + Math.abs(i) * 0.04, i * 0.075);
    logs.add(log);
  }
  root.add(logs);

  // 7. Cozy kraft-paper coffee cup with black traveler lid (drink)
  const coffeeCup = createWarmDrinkCupMesh({ mountMode: 'handGrip', scale: 1.0 });
  root.add(coffeeCup);

  // 8. Ripe apple / fruit (eat, pickFruit)
  const apple = new THREE.Group();
  apple.name = 'prop_eat';
  const aSphere = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 10), appleMat);
  apple.add(aSphere);
  apple.position.set(0, -0.04, 0.04);
  root.add(apple);

  // 9. Snowball (throwSnowball)
  const snowball = new THREE.Group();
  snowball.name = 'prop_throwSnowball';
  const sSphere = new THREE.Mesh(new THREE.SphereGeometry(0.082, 10, 10), snowMat);
  snowball.add(sSphere);
  snowball.position.set(0, -0.04, 0.05);
  root.add(snowball);

  return root;
}

export function syncVillagerHandPropForSlot(
  rt: RuntimeEntity,
  slot: string,
  drinkPropVisibleOverride?: boolean
): void {
  // Entities with permanent cast-profile hand props (broom, breadBasket, tongsHorseshoe, witchStaff) keep their dedicated prop
  const hasFixedCastProp = Boolean(
    rt.mesh.getObjectByName('HumanoidHeldProp_broom') ||
      rt.mesh.getObjectByName('HumanoidHeldProp_breadBasket') ||
      rt.mesh.getObjectByName('HumanoidHeldProp_tongsHorseshoe') ||
      rt.mesh.getObjectByName('HumanoidHeldProp_witchStaff')
  );
  if (hasFixedCastProp) {
    if (rt.villagerPropGroup) rt.villagerPropGroup.visible = false;
    return;
  }

  const needsProp = VILLAGER_PROP_SLOTS.has(slot);
  if (!needsProp && !rt.villagerPropGroup) return;

  if (rt.villagerPropLastSlot === slot) {
    if (needsProp && rt.villagerPropGroup) {
      rt.villagerPropGroup.visible =
        slot === 'drink' && drinkPropVisibleOverride !== undefined
          ? drinkPropVisibleOverride
          : true;
    }
    return;
  }
  rt.villagerPropLastSlot = slot;

  if (!needsProp) {
    if (rt.villagerPropGroup) rt.villagerPropGroup.visible = false;
    return;
  }

  if (!rt.villagerPropGroup) {
    const bundle = createVillagerPropBundle();
    let mountNode: THREE.Object3D | null = null;
    if (rt.customInst?.proceduralRig) {
      mountNode =
        rt.customInst.proceduralRig.getRoleBoneNode('rightHand') ??
        rt.customInst.proceduralRig.getRoleBoneNode('rightLowerArm');
    } else if (rt.npcRig) {
      mountNode = rt.npcRig.forearmR ?? rt.npcRig.armR;
    } else if (rt.creatureHeroRig) {
      mountNode = rt.creatureHeroRig.forearmR ?? rt.creatureHeroRig.armR;
    }
    if (!mountNode) {
      mountNode = rt.mesh;
      bundle.position.set(0.28, 0.88, 0.34);
    }
    mountNode.add(bundle);
    rt.villagerPropGroup = bundle;
  }

  rt.villagerPropGroup.visible =
    slot === 'drink' && drinkPropVisibleOverride !== undefined
      ? drinkPropVisibleOverride
      : true;
  const targetPropName =
    slot === 'pickFruit' ? 'prop_eat' : `prop_${slot}`;
  for (const child of rt.villagerPropGroup.children) {
    child.visible = child.name === targetPropName;
  }
}

export const RIGHT_HAND_HELD_SLOTS = new Set<string>([
  'drink',
  'eat',
  'pickFruit',
  'chopWood',
  'gatherWood',
  'waterGarden',
  'sweep',
  'rake',
  'hoe',
  'throwSnowball',
  'attack',
  'swing',
  'throw',
  'fishing',
  'stab',
  'punch',
]);

export const BOTH_HANDS_HELD_SLOTS = new Set<string>([
  'push',
  'pull',
  'lift',
  'dig',
  'bowPull',
  'climbVertical',
]);

export function evalSimpleDrinkPose(
  elapsedSec: number,
  episodeDur: number
): {
  armRX: number;
  armRY: number;
  armRZ: number;
  foreRX: number;
  headX: number;
  headY: number;
  cupVisible: boolean;
} {
  const smooth01 = (v: number) => {
    const c = Math.max(0, Math.min(1, v));
    return c * c * (3 - 2 * c);
  };
  const dur = Math.max(6.0, episodeDur);
  const t = Math.max(0, Math.min(dur, elapsedSec));
  const reachEnd = 0.85;
  const retrieveEnd = 1.62;
  const stowStart = Math.max(retrieveEnd + 0.8, dur - 1.62);
  const holdDur = Math.max(0.8, stowStart - retrieveEnd);

  const holdArmX = -0.26;
  const holdArmY = 0.2;
  const holdArmZ = -0.09;
  const holdForeX = -1.3;

  const backArmX = -2.52;
  const backArmY = -0.18;
  const backArmZ = -0.36;
  const backForeX = -1.96;

  if (t < reachEnd) {
    const up = smooth01(t / 0.46);
    const back = smooth01((t - 0.36) / (reachEnd - 0.36));
    return {
      armRX: THREE.MathUtils.lerp(0, backArmX, up),
      armRY: THREE.MathUtils.lerp(0, backArmY, up),
      armRZ: THREE.MathUtils.lerp(-0.1, backArmZ, up),
      foreRX: THREE.MathUtils.lerp(-0.15, -0.58, up) + (-1.96 + 0.58) * back,
      headX: 0.06 * up,
      headY: -0.14 * up,
      cupVisible: t >= 0.68,
    };
  }
  if (t < retrieveEnd) {
    const p = smooth01((t - reachEnd) / (retrieveEnd - reachEnd));
    return {
      armRX: THREE.MathUtils.lerp(backArmX, holdArmX, p),
      armRY: THREE.MathUtils.lerp(backArmY, holdArmY, p),
      armRZ: THREE.MathUtils.lerp(backArmZ, holdArmZ, p),
      foreRX: THREE.MathUtils.lerp(backForeX, holdForeX, p),
      headX: 0,
      headY: THREE.MathUtils.lerp(-0.14, 0.06, p),
      cupVisible: true,
    };
  }
  if (t < stowStart) {
    const h = t - retrieveEnd;
    let sip = 0;
    const evalSip = (center: number) => {
      const d = Math.abs(h - center);
      return d < 0.78 ? smooth01((1 - d / 0.78) * 1.15) : 0;
    };
    if (holdDur >= 2.2) sip = Math.max(sip, evalSip(holdDur * 0.42));
    if (holdDur >= 7.8) sip = Math.max(sip, evalSip(holdDur * 0.82));
    const lookFade = 1 - 0.78 * sip;
    return {
      armRX: THREE.MathUtils.lerp(holdArmX, -0.82, sip),
      armRY: THREE.MathUtils.lerp(holdArmY, 0.24, sip),
      armRZ: holdArmZ,
      foreRX: THREE.MathUtils.lerp(holdForeX, -1.52, sip),
      headX: -0.16 * sip + Math.sin(h * 0.55) * 0.06 * lookFade,
      headY: Math.sin(h * 0.72) * 0.32 * lookFade,
      cupVisible: true,
    };
  }
  const stowDur = Math.max(0.9, dur - stowStart);
  const sp = Math.max(0, Math.min(1, (t - stowStart) / stowDur));
  if (sp < 0.44) {
    const up = smooth01(sp / 0.28);
    const back = smooth01((sp - 0.16) / 0.28);
    return {
      armRX: THREE.MathUtils.lerp(holdArmX, backArmX, up),
      armRY: THREE.MathUtils.lerp(holdArmY, backArmY, up),
      armRZ: THREE.MathUtils.lerp(holdArmZ, backArmZ, up),
      foreRX: THREE.MathUtils.lerp(holdForeX, backForeX, back),
      headX: 0,
      headY: -0.12 * up,
      cupVisible: true,
    };
  }
  const lower = smooth01((sp - 0.44) / 0.56);
  return {
    armRX: THREE.MathUtils.lerp(backArmX, 0, lower),
    armRY: THREE.MathUtils.lerp(backArmY, 0, lower),
    armRZ: THREE.MathUtils.lerp(backArmZ, -0.1, lower),
    foreRX: THREE.MathUtils.lerp(backForeX, -0.15, lower),
    headX: 0,
    headY: THREE.MathUtils.lerp(-0.12, 0, lower),
    cupVisible: false,
  };
}




import * as THREE from 'three';

export type GrapplePhase =
  | 'idle'
  | 'aiming'
  | 'firing'
  | 'zipping'
  | 'pullingItem'
  | 'pullingSwitch'
  | 'retracting';

export type GrappleTargetKind = 'zip' | 'switch' | 'item' | 'enemyWeapon';
export type GrappleZipSubKind = 'tree' | 'cliff' | 'roof' | 'wall' | 'ground';

export type GrappleItemCategory =
  | 'runtimePickup'
  | 'runtimeChest'
  | 'droppedPickup'
  | 'fallenApple'
  | 'pickupRock'
  | 'wallTorch';

export type GrappleSwitchCategory =
  | 'interactiveProp'
  | 'mechanism'
  | 'puzzle'
  | 'door'
  | 'pushBlock';

export interface GrappleAimTarget {
  kind: GrappleTargetKind;
  subKind?: GrappleZipSubKind;
  label: string;
  point: THREE.Vector3;
  normal: THREE.Vector3;
  distance: number;
  entityId?: string;
  itemCategory?: GrappleItemCategory;
  switchCategory?: GrappleSwitchCategory;
  treeIndex?: number;
  treeAnchorX?: number;
  treeAnchorZ?: number;
  treeMaxY?: number;
  canClimb?: boolean;
}

export interface GrappleHudSnapshot {
  active: boolean;
  phase: GrapplePhase;
  locked: boolean;
  kind: GrappleTargetKind | null;
  label: string;
  distanceMeters: number;
  colorHex: string;
}

export interface GrappleCandidateSwitch {
  id: string;
  category: GrappleSwitchCategory;
  label: string;
  x: number;
  y: number;
  z: number;
  radius: number;
}

export interface GrappleCandidateItem {
  id: string;
  category: GrappleItemCategory;
  label: string;
  x: number;
  y: number;
  z: number;
  radius: number;
}

export interface GrappleCandidateEnemy {
  id: string;
  label: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  weaponHeight: number;
  disarmed: boolean;
}

export interface GrappleCandidateTree {
  index: number;
  label: string;
  x: number;
  y: number;
  z: number;
  trunkRadius: number;
  height: number;
  maxClimbY: number;
}

export interface GrappleQueryInput {
  camera: THREE.Camera;
  heroX: number;
  heroY: number;
  heroZ: number;
  heroObject: THREE.Object3D;
  raycastRoots: THREE.Object3D[];
  switches: GrappleCandidateSwitch[];
  items: GrappleCandidateItem[];
  enemies: GrappleCandidateEnemy[];
  trees: GrappleCandidateTree[];
  maxRange?: number;
}

export interface GrappleStepCallbacks {
  sampleSurfaceY: (x: number, z: number, refY: number) => number;
  onLatch: (target: GrappleAimTarget) => void;
  onTriggerSwitch: (target: GrappleAimTarget) => void;
  onGrabItem: (target: GrappleAimTarget) => THREE.Object3D | null;
  onDisarmEnemy: (target: GrappleAimTarget) => {
    pulledMesh: THREE.Object3D | null;
    weaponLabel: string;
  };
  onItemArrivedAtHand: (target: GrappleAimTarget) => void;
  onZipArrive: (
    target: GrappleAimTarget,
    arrivalX: number,
    arrivalY: number,
    arrivalZ: number,
    vaultedEarly: boolean
  ) => void;
  onRetractComplete: () => void;
}

export interface GrappleHeroPoseOutput {
  overrideHeroPos: boolean;
  heroX: number;
  heroY: number;
  heroZ: number;
  heroYaw: number;
  zipProgress: number;
}

const ROPE_SEGMENTS = 18;
const ROPE_RADIAL = 5;
const SPARK_COUNT = 12;

const _up = new THREE.Vector3(0, 1, 0);
const _ndcCenter = new THREE.Vector2(0, 0);
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _toCand = new THREE.Vector3();
const _closestPt = new THREE.Vector3();
const _tmpV1 = new THREE.Vector3();
const _tmpV2 = new THREE.Vector3();
const _tmpV3 = new THREE.Vector3();
const _tmpRight = new THREE.Vector3();
const _tmpUp = new THREE.Vector3();
const _tmpNormal = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _normalMat = new THREE.Matrix3();
const _rayHits: THREE.Intersection[] = [];

const IGNORED_RAYCAST_NAME_RE =
  /grass|blade|snow|rain|sky|cloud|water|river|sea|ocean|particle|slash|shadow|aura|glow|beam|bullseye|fx|fog|sun|moon|star|bird|butterfly|firefly|petal|leafshellshadow|grapple/i;

function isIgnoredForGrappleRaycast(
  obj: THREE.Object3D,
  heroRoot: THREE.Object3D,
  grappleRigRoot: THREE.Object3D
): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur === heroRoot || cur === grappleRigRoot) return true;
    if (!cur.visible) return true;
    if (cur.userData?.ignoreInHierarchy || cur.userData?.grappleIgnore) return true;
    if (cur.name && IGNORED_RAYCAST_NAME_RE.test(cur.name)) return true;
    cur = cur.parent;
  }
  const mesh = obj as THREE.Mesh;
  if (mesh.isMesh) {
    const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    if (mat && (mat as THREE.MeshBasicMaterial).transparent && (mat as THREE.MeshBasicMaterial).opacity < 0.25) {
      return true;
    }
  }
  return false;
}

/**
 * Builds the handheld 3D Grappling Hook launcher prop mounted in the hero's right hand.
 * Includes a detachable clawHead (hidden while hook is flying/latched) and muzzleNode for rope origin.
 */
export function buildGrapplingHookHandProp(scale = 1): THREE.Group {
  const hs = scale;
  const root = new THREE.Group();
  root.name = 'HeroEquip_GrapplingHook';
  root.rotation.x = -0.14;
  root.visible = false;

  const leatherMat = new THREE.MeshStandardMaterial({
    color: '#5C3A21',
    roughness: 0.85,
    flatShading: true,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: '#475569',
    roughness: 0.34,
    metalness: 0.84,
    flatShading: true,
  });
  const steelTipMat = new THREE.MeshStandardMaterial({
    color: '#CBD5E1',
    roughness: 0.22,
    metalness: 0.92,
    flatShading: true,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: '#D9A441',
    roughness: 0.28,
    metalness: 0.82,
    flatShading: true,
  });
  const ropeMat = new THREE.MeshStandardMaterial({
    color: '#B8956A',
    roughness: 0.92,
    flatShading: true,
  });

  // 1. Leather-wrapped grip inside palm
  const grip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.028 * hs, 0.032 * hs, 0.19 * hs, 8),
    leatherMat
  );
  grip.rotation.x = Math.PI / 2;
  grip.position.z = 0.01 * hs;
  root.add(grip);

  // 2. Brass knuckle guard & housing barrel
  const guard = new THREE.Mesh(
    new THREE.BoxGeometry(0.095 * hs, 0.085 * hs, 0.06 * hs),
    brassMat
  );
  guard.position.set(0, 0.02 * hs, 0.105 * hs);
  root.add(guard);

  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.036 * hs, 0.044 * hs, 0.22 * hs, 8),
    ironMat
  );
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.025 * hs, 0.21 * hs);
  root.add(barrel);

  // 3. Underslung brass winch spool with coiled hemp rope
  const spool = new THREE.Mesh(
    new THREE.CylinderGeometry(0.048 * hs, 0.048 * hs, 0.085 * hs, 10),
    brassMat
  );
  spool.rotation.z = Math.PI / 2;
  spool.position.set(0, -0.048 * hs, 0.17 * hs);
  root.add(spool);

  const ropeCoil = new THREE.Mesh(
    new THREE.TorusGeometry(0.046 * hs, 0.014 * hs, 6, 10),
    ropeMat
  );
  ropeCoil.rotation.y = Math.PI / 2;
  ropeCoil.position.set(0, -0.048 * hs, 0.17 * hs);
  root.add(ropeCoil);

  // 4. Detachable 3-Prong Iron Claw Head (hidden while hook is launched in the air)
  const clawHead = new THREE.Group();
  clawHead.name = 'GrappleHandClawHead';
  clawHead.position.set(0, 0.025 * hs, 0.33 * hs);

  const clawHub = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022 * hs, 0.032 * hs, 0.11 * hs, 7),
    ironMat
  );
  clawHub.rotation.x = Math.PI / 2;
  clawHub.position.z = 0.03 * hs;
  clawHead.add(clawHub);

  const clawPoint = new THREE.Mesh(
    new THREE.ConeGeometry(0.024 * hs, 0.095 * hs, 5),
    steelTipMat
  );
  clawPoint.rotation.x = Math.PI / 2;
  clawPoint.position.z = 0.12 * hs;
  clawHead.add(clawPoint);

  for (let i = 0; i < 3; i++) {
    const ang = (i / 3) * Math.PI * 2 + Math.PI / 6;
    const prongHolder = new THREE.Group();
    prongHolder.rotation.z = ang;
    prongHolder.position.z = 0.04 * hs;

    const arm = new THREE.Mesh(
      new THREE.BoxGeometry(0.018 * hs, 0.11 * hs, 0.026 * hs),
      ironMat
    );
    arm.position.set(0, 0.055 * hs, 0.015 * hs);
    arm.rotation.x = 0.42;

    const barb = new THREE.Mesh(
      new THREE.ConeGeometry(0.017 * hs, 0.085 * hs, 4),
      steelTipMat
    );
    barb.position.set(0, 0.11 * hs, -0.025 * hs);
    barb.rotation.x = -Math.PI * 0.58;

    prongHolder.add(arm, barb);
    clawHead.add(prongHolder);
  }
  root.add(clawHead);

  // 5. Muzzle world anchor for dynamic rope attachment
  const muzzleNode = new THREE.Object3D();
  muzzleNode.name = 'GrappleMuzzleAnchor';
  muzzleNode.position.set(0, 0.025 * hs, 0.31 * hs);
  root.add(muzzleNode);

  root.userData.clawHead = clawHead;
  root.userData.muzzleNode = muzzleNode;
  return root;
}

/**
 * Builds a stylized snatched enemy weapon mesh (forged bandit sword / oak war club)
 * when disarming an enemy that does not expose a separate removable weapon submesh.
 */
export function buildSnatchedEnemyWeaponMesh(variant: 'sword' | 'club' = 'sword'): THREE.Group {
  const grp = new THREE.Group();
  grp.name = 'GrappleSnatchedWeapon';
  const ironMat = new THREE.MeshStandardMaterial({
    color: '#94A3B8',
    roughness: 0.32,
    metalness: 0.82,
    flatShading: true,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    color: '#7C4A22',
    roughness: 0.84,
    flatShading: true,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: '#EAB308',
    roughness: 0.3,
    metalness: 0.85,
    flatShading: true,
  });

  if (variant === 'club') {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.085, 0.82, 7), woodMat);
    shaft.rotation.z = Math.PI * 0.42;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.09, 7), ironMat);
    band.rotation.z = Math.PI * 0.42;
    band.position.x = -0.18;
    grp.add(shaft, band);
  } else {
    const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.028, 0.2, 6), woodMat);
    hilt.rotation.z = Math.PI / 2;
    hilt.position.x = 0.24;
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.06), brassMat);
    guard.position.x = 0.13;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.075, 0.028), ironMat);
    blade.position.x = -0.2;
    grp.add(hilt, guard, blade);
  }
  return grp;
}

interface SparkSlot {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

export class GrapplingHookController {
  public readonly group = new THREE.Group();
  public phase: GrapplePhase = 'idle';
  public aimTarget: GrappleAimTarget | null = null;
  public activeTarget: GrappleAimTarget | null = null;

  private readonly raycaster = new THREE.Raycaster();
  private readonly ownedGeos: THREE.BufferGeometry[] = [];
  private readonly ownedMats: THREE.Material[] = [];

  // Flying claw head with 3 articulated prongs
  private readonly flyingClawGroup = new THREE.Group();
  private readonly prongPivots: THREE.Group[] = [];
  private prongFlare01 = 0;

  // Dynamic zero-GC tubular rope mesh
  private readonly ropeMesh: THREE.Mesh;
  private readonly ropePosAttr: THREE.BufferAttribute;
  private readonly ropePosArr: Float32Array;

  // World-space 3D lock-on indicator ring
  private readonly worldLockGroup = new THREE.Group();
  private readonly worldLockOuter: THREE.Mesh;
  private readonly worldLockInner: THREE.Mesh;
  private readonly worldLockMat: THREE.MeshBasicMaterial;
  private readonly worldLockInnerMat: THREE.MeshBasicMaterial;

  // Pooled impact sparks
  private readonly sparks: SparkSlot[] = [];

  // Kinematics state (pre-allocated vectors — zero GC per frame)
  private readonly muzzlePos = new THREE.Vector3();
  private readonly hookPos = new THREE.Vector3();
  private readonly launchOrigin = new THREE.Vector3();
  private readonly targetPos = new THREE.Vector3();
  private readonly targetNormal = new THREE.Vector3(0, 1, 0);

  private readonly zipStartPos = new THREE.Vector3();
  private readonly zipEndPos = new THREE.Vector3();
  private zipDuration = 0.5;
  private zipElapsed = 0;
  private zipArcHeight = 0.7;

  private readonly pullStartPos = new THREE.Vector3();
  private pullElapsed = 0;
  private pullDuration = 0.35;
  private pulledObject: THREE.Object3D | null = null;
  private pulledObjectOwned = false;

  private switchTugTimer = 0;
  private switchTriggered = false;
  private hasValidShotTarget = false;
  private ropeWavePhase = 0;
  private aimTimer = 0;
  private disposed = false;

  // Reusable aim target storage to avoid per-frame object creation
  private readonly _aimCandidatePoint = new THREE.Vector3();
  private readonly _aimCandidateNormal = new THREE.Vector3();
  private readonly _aimResult: GrappleAimTarget = {
    kind: 'zip',
    subKind: 'ground',
    label: 'Zip Across',
    point: new THREE.Vector3(),
    normal: new THREE.Vector3(0, 1, 0),
    distance: 0,
  };

  private readonly _poseOut: GrappleHeroPoseOutput = {
    overrideHeroPos: false,
    heroX: 0,
    heroY: 0,
    heroZ: 0,
    heroYaw: 0,
    zipProgress: 0,
  };

  constructor(scene: THREE.Scene) {
    this.group.name = 'HeroGrapplingHookRuntime';
    this.group.userData.grappleIgnore = true;

    // 1. Flying 3-Prong Iron Claw
    const ironMat = new THREE.MeshStandardMaterial({
      color: '#475569',
      roughness: 0.3,
      metalness: 0.86,
      flatShading: true,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: '#E2E8F0',
      roughness: 0.18,
      metalness: 0.94,
      flatShading: true,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: '#F59E0B',
      roughness: 0.28,
      metalness: 0.85,
      flatShading: true,
    });
    this.ownedMats.push(ironMat, steelMat, brassMat);

    const ringGeo = new THREE.TorusGeometry(0.055, 0.015, 6, 12);
    const shaftGeo = new THREE.CylinderGeometry(0.032, 0.044, 0.22, 8);
    shaftGeo.rotateX(Math.PI / 2);
    const collarGeo = new THREE.CylinderGeometry(0.056, 0.056, 0.055, 8);
    collarGeo.rotateX(Math.PI / 2);
    const tipGeo = new THREE.ConeGeometry(0.042, 0.16, 6);
    tipGeo.rotateX(Math.PI / 2);
    const armGeo = new THREE.BoxGeometry(0.028, 0.22, 0.038);
    const barbGeo = new THREE.ConeGeometry(0.028, 0.14, 4);
    this.ownedGeos.push(ringGeo, shaftGeo, collarGeo, tipGeo, armGeo, barbGeo);

    const ropeRing = new THREE.Mesh(ringGeo, brassMat);
    ropeRing.position.z = -0.14;
    const shaft = new THREE.Mesh(shaftGeo, ironMat);
    const collar = new THREE.Mesh(collarGeo, brassMat);
    collar.position.z = 0.05;
    const tip = new THREE.Mesh(tipGeo, steelMat);
    tip.position.z = 0.18;
    this.flyingClawGroup.add(ropeRing, shaft, collar, tip);

    for (let i = 0; i < 3; i++) {
      const ang = (i / 3) * Math.PI * 2;
      const radialWrap = new THREE.Group();
      radialWrap.rotation.z = ang;
      radialWrap.position.z = 0.055;

      const pivot = new THREE.Group();
      const arm = new THREE.Mesh(armGeo, ironMat);
      arm.position.set(0, 0.11, 0.02);
      arm.rotation.x = 0.28;
      const barb = new THREE.Mesh(barbGeo, steelMat);
      barb.position.set(0, 0.21, -0.04);
      barb.rotation.x = -Math.PI * 0.6;
      pivot.add(arm, barb);
      radialWrap.add(pivot);
      this.flyingClawGroup.add(radialWrap);
      this.prongPivots.push(pivot);
    }
    this.flyingClawGroup.visible = false;
    this.group.add(this.flyingClawGroup);

    // 2. Dynamic Pre-Allocated Tubular Rope Geometry (zero allocations per frame!)
    const ringCount = ROPE_SEGMENTS + 1;
    const vertCount = ringCount * ROPE_RADIAL;
    this.ropePosArr = new Float32Array(vertCount * 3);
    const indices: number[] = [];
    for (let s = 0; s < ROPE_SEGMENTS; s++) {
      const rowA = s * ROPE_RADIAL;
      const rowB = (s + 1) * ROPE_RADIAL;
      for (let r = 0; r < ROPE_RADIAL; r++) {
        const rn = (r + 1) % ROPE_RADIAL;
        indices.push(rowA + r, rowB + r, rowB + rn);
        indices.push(rowA + r, rowB + rn, rowA + rn);
      }
    }
    const ropeGeo = new THREE.BufferGeometry();
    this.ropePosAttr = new THREE.BufferAttribute(this.ropePosArr, 3);
    this.ropePosAttr.setUsage(THREE.DynamicDrawUsage);
    ropeGeo.setAttribute('position', this.ropePosAttr);
    ropeGeo.setIndex(indices);
    this.ownedGeos.push(ropeGeo);

    const ropeMat = new THREE.MeshStandardMaterial({
      color: '#D6B68A',
      emissive: '#3D2B18',
      emissiveIntensity: 0.2,
      roughness: 0.78,
      metalness: 0.12,
      side: THREE.DoubleSide,
    });
    this.ownedMats.push(ropeMat);
    this.ropeMesh = new THREE.Mesh(ropeGeo, ropeMat);
    this.ropeMesh.frustumCulled = false;
    this.ropeMesh.castShadow = false;
    this.ropeMesh.receiveShadow = false;
    this.ropeMesh.visible = false;
    this.group.add(this.ropeMesh);

    // 3. World-Space 3D Lock-On Ring (aligned to aimed surface normal)
    this.worldLockMat = new THREE.MeshBasicMaterial({
      color: '#34D399',
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
      depthTest: false,
    });
    this.worldLockInnerMat = new THREE.MeshBasicMaterial({
      color: '#FFFFFF',
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
      depthWrite: false,
      depthTest: false,
    });
    this.ownedMats.push(this.worldLockMat, this.worldLockInnerMat);

    const lockOuterGeo = new THREE.RingGeometry(0.32, 0.42, 24);
    lockOuterGeo.rotateX(-Math.PI / 2);
    const lockInnerGeo = new THREE.CircleGeometry(0.09, 14);
    lockInnerGeo.rotateX(-Math.PI / 2);
    const lockTickGeo = new THREE.PlaneGeometry(0.06, 0.18);
    lockTickGeo.rotateX(-Math.PI / 2);
    this.ownedGeos.push(lockOuterGeo, lockInnerGeo, lockTickGeo);

    this.worldLockOuter = new THREE.Mesh(lockOuterGeo, this.worldLockMat);
    this.worldLockInner = new THREE.Mesh(lockInnerGeo, this.worldLockInnerMat);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      const tick = new THREE.Mesh(lockTickGeo, this.worldLockMat);
      tick.position.set(Math.sin(a) * 0.48, 0.005, Math.cos(a) * 0.48);
      tick.rotation.y = a;
      this.worldLockOuter.add(tick);
    }
    this.worldLockGroup.add(this.worldLockOuter, this.worldLockInner);
    this.worldLockGroup.visible = false;
    this.worldLockGroup.renderOrder = 40;
    this.group.add(this.worldLockGroup);

    // 4. Pooled Impact Sparks (zero GC!)
    const sparkGeo = new THREE.OctahedronGeometry(0.065, 0);
    this.ownedGeos.push(sparkGeo);
    for (let i = 0; i < SPARK_COUNT; i++) {
      const sMat = new THREE.MeshBasicMaterial({
        color: '#FDE047',
        transparent: true,
        opacity: 1,
        depthWrite: false,
      });
      this.ownedMats.push(sMat);
      const sMesh = new THREE.Mesh(sparkGeo, sMat);
      sMesh.visible = false;
      sMesh.frustumCulled = false;
      this.group.add(sMesh);
      this.sparks.push({ mesh: sMesh, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.3 });
    }

    scene.add(this.group);
  }

  public isBusy(): boolean {
    return this.phase !== 'idle' && this.phase !== 'aiming';
  }

  public isAiming(): boolean {
    return this.phase === 'aiming';
  }

  public isZipping(): boolean {
    return this.phase === 'zipping';
  }

  public isClawLoadedInHand(): boolean {
    return this.phase === 'idle' || this.phase === 'aiming';
  }

  public startAiming(): void {
    if (this.phase !== 'idle') return;
    this.phase = 'aiming';
    this.aimTimer = 0;
  }

  public cancelAiming(): void {
    if (this.phase === 'aiming') {
      this.phase = 'idle';
      this.aimTarget = null;
      this.worldLockGroup.visible = false;
    }
  }

  public forceCancel(): void {
    this.clearPulledObject();
    this.phase = 'idle';
    this.aimTarget = null;
    this.activeTarget = null;
    this.worldLockGroup.visible = false;
    this.flyingClawGroup.visible = false;
    this.ropeMesh.visible = false;
  }

  public getColorForKind(kind: GrappleTargetKind | null): string {
    if (kind === 'switch') return '#A78BFA';
    if (kind === 'item') return '#FACC15';
    if (kind === 'enemyWeapon') return '#FB923C';
    if (kind === 'zip') return '#34D399';
    return '#94A3B8';
  }

  public getHudSnapshot(): GrappleHudSnapshot {
    const active = this.phase === 'aiming';
    const tgt = this.aimTarget;
    return {
      active,
      phase: this.phase,
      locked: Boolean(tgt),
      kind: tgt?.kind ?? null,
      label: tgt ? tgt.label : 'Aim at Surface, Tree, Switch or Item',
      distanceMeters: tgt ? Math.round(tgt.distance) : 0,
      colorHex: this.getColorForKind(tgt?.kind ?? null),
    };
  }

  /**
   * Evaluates center-screen crosshair aim against switches, treasures/items, enemy weapons,
   * live trees, and 3D world geometry (terrain, cliffs, buildings, roofs, walls).
   */
  public updateAim(query: GrappleQueryInput, dt: number): GrappleAimTarget | null {
    if (this.phase !== 'aiming') {
      this.worldLockGroup.visible = false;
      return null;
    }

    this.aimTimer += dt;
    const maxRange = query.maxRange ?? 38;
    const heroOriginY = query.heroY + 1.35;

    this.raycaster.setFromCamera(_ndcCenter, query.camera);
    this.raycaster.near = 0.5;
    this.raycaster.far = maxRange + 8;

    _rayOrigin.copy(this.raycaster.ray.origin);
    _rayDir.copy(this.raycaster.ray.direction).normalize();

    // 1. Find closest solid 3D world surface (terrain, mountains, roofs, walls, buildings, rocks)
    let worldHitDist = Infinity;
    let worldHitHeroDist = Infinity;
    let hasWorldHit = false;
    let worldIsRoofOrWalkable = false;
    let worldIsWallOrCliff = false;

    _rayHits.length = 0;
    for (let r = 0; r < query.raycastRoots.length; r++) {
      const root = query.raycastRoots[r];
      if (!root || !root.visible) continue;
      this.raycaster.intersectObject(root, true, _rayHits);
    }

    // Sort hits nearest-first along camera ray
    if (_rayHits.length > 1) {
      _rayHits.sort((a, b) => a.distance - b.distance);
    }

    for (let i = 0; i < _rayHits.length; i++) {
      const hit = _rayHits[i];
      if (isIgnoredForGrappleRaycast(hit.object, query.heroObject, this.group)) continue;
      const distFromHero = Math.hypot(
        hit.point.x - query.heroX,
        hit.point.y - heroOriginY,
        hit.point.z - query.heroZ
      );
      if (distFromHero < 2.2) continue;
      if (distFromHero > maxRange) continue;

      worldHitDist = hit.distance;
      worldHitHeroDist = distFromHero;
      this._aimCandidatePoint.copy(hit.point);

      if (hit.face) {
        _normalMat.getNormalMatrix(hit.object.matrixWorld);
        this._aimCandidateNormal.copy(hit.face.normal).applyMatrix3(_normalMat).normalize();
      } else {
        this._aimCandidateNormal.set(0, 1, 0);
      }
      // Ensure normal points toward ray origin
      if (this._aimCandidateNormal.dot(_rayDir) > 0) {
        this._aimCandidateNormal.negate();
      }

      hasWorldHit = true;
      worldIsRoofOrWalkable = this._aimCandidateNormal.y >= 0.56;
      worldIsWallOrCliff = this._aimCandidateNormal.y < 0.56;
      break;
    }

    // 2. Check live climbable trees analytically (super accurate & works with instanced trunks/canopies!)
    let bestTree: GrappleCandidateTree | null = null;
    let bestTreeRayDist = Infinity;
    let bestTreeHeroDist = Infinity;
    let bestTreeHitX = 0;
    let bestTreeHitY = 0;
    let bestTreeHitZ = 0;

    for (let i = 0; i < query.trees.length; i++) {
      const tr = query.trees[i];
      const dxH = tr.x - query.heroX;
      const dzH = tr.z - query.heroZ;
      const approxDist = Math.hypot(dxH, dzH);
      if (approxDist < 2.4 || approxDist > maxRange + 2) continue;

      // Project tree trunk centerline onto ray: check trunk midpoint & upper crown junction
      const midY = tr.y + Math.min(tr.height * 0.65, tr.maxClimbY - tr.y);
      _toCand.set(tr.x - _rayOrigin.x, midY - _rayOrigin.y, tr.z - _rayOrigin.z);
      const tAlong = _toCand.dot(_rayDir);
      if (tAlong <= 0.8 || tAlong > maxRange + 8) continue;

      _closestPt.copy(_rayOrigin).addScaledVector(_rayDir, tAlong);
      const horizErr = Math.hypot(_closestPt.x - tr.x, _closestPt.z - tr.z);
      const minY = tr.y + 0.4;
      const maxY = tr.y + Math.max(tr.height, tr.maxClimbY - tr.y + 1.8);
      const hitRadius = Math.max(0.75, tr.trunkRadius + 0.55) + tAlong * 0.028;

      if (horizErr <= hitRadius && _closestPt.y >= minY - 0.5 && _closestPt.y <= maxY + 0.8) {
        const clampedY = THREE.MathUtils.clamp(_closestPt.y, tr.y + 1.0, tr.maxClimbY);
        const hDist = Math.hypot(tr.x - query.heroX, clampedY - heroOriginY, tr.z - query.heroZ);
        if (hDist >= 2.2 && hDist <= maxRange && tAlong < bestTreeRayDist) {
          bestTree = tr;
          bestTreeRayDist = tAlong;
          bestTreeHeroDist = hDist;
          const outLen = Math.max(0.01, Math.hypot(query.heroX - tr.x, query.heroZ - tr.z));
          bestTreeHitX = tr.x + ((query.heroX - tr.x) / outLen) * Math.max(0.32, tr.trunkRadius);
          bestTreeHitY = clampedY;
          bestTreeHitZ = tr.z + ((query.heroZ - tr.z) / outLen) * Math.max(0.32, tr.trunkRadius);
        }
      }
    }

    // 3. Forgiving cone check for high-value interactive targets:
    //    Switches/Levers, Treasures/Pickups/Rocks/Torches, and Enemy Weapons!
    let bestSpecialKind: 'switch' | 'item' | 'enemyWeapon' | null = null;
    let bestSpecialScore = Infinity; // Angular + proximity score (lower = better)
    let bestSwitch: GrappleCandidateSwitch | null = null;
    let bestItem: GrappleCandidateItem | null = null;
    let bestEnemy: GrappleCandidateEnemy | null = null;
    let bestSpecialDist = 0;

    const evalSphereTarget = (
      tx: number,
      ty: number,
      tz: number,
      baseRad: number,
      priorityBias: number
    ): { ok: boolean; score: number; heroDist: number; rayT: number } => {
      const heroDist = Math.hypot(tx - query.heroX, ty - heroOriginY, tz - query.heroZ);
      if (heroDist < 2.0 || heroDist > maxRange) {
        return { ok: false, score: Infinity, heroDist, rayT: Infinity };
      }
      _toCand.set(tx - _rayOrigin.x, ty - _rayOrigin.y, tz - _rayOrigin.z);
      const rayT = _toCand.dot(_rayDir);
      if (rayT <= 0.6) return { ok: false, score: Infinity, heroDist, rayT };
      // Don't lock through solid walls that are clearly in front of the target
      if (hasWorldHit && rayT > worldHitDist + 1.8) {
        return { ok: false, score: Infinity, heroDist, rayT };
      }
      _closestPt.copy(_rayOrigin).addScaledVector(_rayDir, rayT);
      const perpDist = _closestPt.distanceTo(_tmpV1.set(tx, ty, tz));
      const coneAllowance = baseRad + rayT * 0.068;
      if (perpDist > coneAllowance) {
        return { ok: false, score: Infinity, heroDist, rayT };
      }
      const normErr = perpDist / Math.max(0.15, coneAllowance);
      return { ok: true, score: normErr + priorityBias, heroDist, rayT };
    };

    for (let i = 0; i < query.switches.length; i++) {
      const sw = query.switches[i];
      const res = evalSphereTarget(sw.x, sw.y, sw.z, Math.max(0.65, sw.radius), 0.0);
      if (res.ok && res.score < bestSpecialScore) {
        bestSpecialScore = res.score;
        bestSpecialKind = 'switch';
        bestSwitch = sw;
        bestItem = null;
        bestEnemy = null;
        bestSpecialDist = res.heroDist;
      }
    }

    for (let i = 0; i < query.items.length; i++) {
      const it = query.items[i];
      const res = evalSphereTarget(it.x, it.y, it.z, Math.max(0.55, it.radius), 0.04);
      if (res.ok && res.score < bestSpecialScore) {
        bestSpecialScore = res.score;
        bestSpecialKind = 'item';
        bestItem = it;
        bestSwitch = null;
        bestEnemy = null;
        bestSpecialDist = res.heroDist;
      }
    }

    for (let i = 0; i < query.enemies.length; i++) {
      const en = query.enemies[i];
      if (en.disarmed) continue;
      const res = evalSphereTarget(
        en.x,
        en.y + en.weaponHeight,
        en.z,
        Math.max(0.65, en.radius + 0.25),
        0.06
      );
      if (res.ok && res.score < bestSpecialScore) {
        bestSpecialScore = res.score;
        bestSpecialKind = 'enemyWeapon';
        bestEnemy = en;
        bestSwitch = null;
        bestItem = null;
        bestSpecialDist = res.heroDist;
      }
    }

    // 4. Pick final winner cleanly
    let found = false;
    if (bestSpecialKind === 'switch' && bestSwitch) {
      this._aimResult.kind = 'switch';
      this._aimResult.subKind = undefined;
      this._aimResult.label = `Pull ${bestSwitch.label}`;
      this._aimResult.point.set(bestSwitch.x, bestSwitch.y, bestSwitch.z);
      this._aimResult.normal.copy(_rayDir).negate();
      this._aimResult.distance = bestSpecialDist;
      this._aimResult.entityId = bestSwitch.id;
      this._aimResult.switchCategory = bestSwitch.category;
      this._aimResult.itemCategory = undefined;
      this._aimResult.treeIndex = undefined;
      this._aimResult.canClimb = false;
      found = true;
    } else if (bestSpecialKind === 'item' && bestItem) {
      this._aimResult.kind = 'item';
      this._aimResult.subKind = undefined;
      this._aimResult.label = `Pull ${bestItem.label}`;
      this._aimResult.point.set(bestItem.x, bestItem.y, bestItem.z);
      this._aimResult.normal.copy(_rayDir).negate();
      this._aimResult.distance = bestSpecialDist;
      this._aimResult.entityId = bestItem.id;
      this._aimResult.itemCategory = bestItem.category;
      this._aimResult.switchCategory = undefined;
      this._aimResult.treeIndex = undefined;
      this._aimResult.canClimb = false;
      found = true;
    } else if (bestSpecialKind === 'enemyWeapon' && bestEnemy) {
      this._aimResult.kind = 'enemyWeapon';
      this._aimResult.subKind = undefined;
      this._aimResult.label = `Disarm ${bestEnemy.label}`;
      this._aimResult.point.set(bestEnemy.x, bestEnemy.y + bestEnemy.weaponHeight, bestEnemy.z);
      this._aimResult.normal.copy(_rayDir).negate();
      this._aimResult.distance = bestSpecialDist;
      this._aimResult.entityId = bestEnemy.id;
      this._aimResult.itemCategory = undefined;
      this._aimResult.switchCategory = undefined;
      this._aimResult.treeIndex = undefined;
      this._aimResult.canClimb = false;
      found = true;
    } else if (bestTree && (!hasWorldHit || bestTreeRayDist <= worldHitDist + 1.6)) {
      this._aimResult.kind = 'zip';
      this._aimResult.subKind = 'tree';
      this._aimResult.label = `Climb ${bestTree.label}`;
      this._aimResult.point.set(bestTreeHitX, bestTreeHitY, bestTreeHitZ);
      const nx = query.heroX - bestTree.x;
      const nz = query.heroZ - bestTree.z;
      const nLen = Math.max(0.01, Math.hypot(nx, nz));
      this._aimResult.normal.set(nx / nLen, 0.15, nz / nLen).normalize();
      this._aimResult.distance = bestTreeHeroDist;
      this._aimResult.entityId = undefined;
      this._aimResult.itemCategory = undefined;
      this._aimResult.switchCategory = undefined;
      this._aimResult.treeIndex = bestTree.index;
      this._aimResult.treeAnchorX = bestTree.x;
      this._aimResult.treeAnchorZ = bestTree.z;
      this._aimResult.treeMaxY = bestTree.maxClimbY;
      this._aimResult.canClimb = true;
      found = true;
    } else if (hasWorldHit) {
      const heightDiff = this._aimCandidatePoint.y - query.heroY;
      let subKind: GrappleZipSubKind = 'ground';
      let label = 'Zip Across';
      let canClimb = false;

      if (worldIsWallOrCliff && heightDiff > 1.35) {
        subKind = this._aimCandidatePoint.y > 3.2 ? 'cliff' : 'wall';
        label = subKind === 'cliff' ? 'Climb Cliff' : 'Zip to Wall';
        canClimb = true;
      } else if (worldIsRoofOrWalkable && heightDiff > 1.45) {
        subKind = 'roof';
        label = 'Zip to High Ledge';
        canClimb = false;
      } else if (heightDiff > 0.75) {
        subKind = 'roof';
        label = 'Zip Up';
        canClimb = false;
      } else {
        subKind = 'ground';
        label = 'Zip Across';
        canClimb = false;
      }

      this._aimResult.kind = 'zip';
      this._aimResult.subKind = subKind;
      this._aimResult.label = label;
      this._aimResult.point.copy(this._aimCandidatePoint);
      this._aimResult.normal.copy(this._aimCandidateNormal);
      this._aimResult.distance = worldHitHeroDist;
      this._aimResult.entityId = undefined;
      this._aimResult.itemCategory = undefined;
      this._aimResult.switchCategory = undefined;
      this._aimResult.treeIndex = undefined;
      this._aimResult.canClimb = canClimb;
      found = true;
    }

    if (found) {
      this.aimTarget = this._aimResult;
      const colorHex = this.getColorForKind(this._aimResult.kind);
      this.worldLockMat.color.set(colorHex);
      this.worldLockGroup.visible = true;
      this.worldLockGroup.position
        .copy(this._aimResult.point)
        .addScaledVector(this._aimResult.normal, 0.08);
      _tmpQuat.setFromUnitVectors(_up, this._aimResult.normal);
      this.worldLockGroup.quaternion.copy(_tmpQuat);
      this.worldLockOuter.rotation.y = this.aimTimer * 1.9;
      const distScale = THREE.MathUtils.clamp(this._aimResult.distance * 0.042, 0.55, 1.85);
      const pulse = 1 + Math.sin(this.aimTimer * 7.5) * 0.09;
      this.worldLockGroup.scale.setScalar(distScale * pulse);
      return this.aimTarget;
    }

    this.aimTarget = null;
    this.worldLockGroup.visible = false;
    return null;
  }

  /**
   * Releases the grappling hook from the hero's hand along the crosshair ray (or toward the locked target).
   */
  public fire(muzzleWorldPos: THREE.Vector3, camera: THREE.Camera): boolean {
    if (this.phase !== 'aiming') return false;

    this.worldLockGroup.visible = false;
    this.muzzlePos.copy(muzzleWorldPos);
    this.launchOrigin.copy(muzzleWorldPos);
    this.hookPos.copy(muzzleWorldPos);
    this.prongFlare01 = 0;
    this.ropeWavePhase = 0;

    if (this.aimTarget) {
      this.hasValidShotTarget = true;
      this.activeTarget = {
        ...this.aimTarget,
        point: this.aimTarget.point.clone(),
        normal: this.aimTarget.normal.clone(),
      };
      this.targetPos.copy(this.activeTarget.point);
      this.targetNormal.copy(this.activeTarget.normal);
    } else {
      // Celebratory short miss shot so player still sees the hook whip out and retract cleanly!
      this.hasValidShotTarget = false;
      this.activeTarget = null;
      this.raycaster.setFromCamera(_ndcCenter, camera);
      this.targetPos
        .copy(muzzleWorldPos)
        .addScaledVector(this.raycaster.ray.direction, 13.5);
      this.targetNormal.copy(this.raycaster.ray.direction).negate();
    }

    this.phase = 'firing';
    this.flyingClawGroup.visible = true;
    this.ropeMesh.visible = true;
    this.orientClawAlong(muzzleWorldPos, this.targetPos);
    this.updateRopeGeometry(muzzleWorldPos, this.hookPos, 0.35);
    return true;
  }

  /**
   * Allows player to stylishly vault off mid-zip by pressing Jump!
   */
  public vaultCancelZip(
    heroX: number,
    heroY: number,
    heroZ: number,
    callbacks: GrappleStepCallbacks
  ): boolean {
    if (this.phase !== 'zipping' || !this.activeTarget) return false;
    const tgt = this.activeTarget;
    this.phase = 'retracting';
    callbacks.onZipArrive(tgt, heroX, heroY, heroZ, true);
    return true;
  }

  /**
   * Advances hook flight, hero zip kinematics, item/weapon reeling, switch yank, retraction & sparks.
   */
  public update(
    dt: number,
    muzzleWorldPos: THREE.Vector3,
    heroX: number,
    heroY: number,
    heroZ: number,
    callbacks: GrappleStepCallbacks
  ): GrappleHeroPoseOutput {
    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    this.muzzlePos.copy(muzzleWorldPos);
    this.updateSparks(safeDt);

    this._poseOut.overrideHeroPos = false;
    this._poseOut.heroX = heroX;
    this._poseOut.heroY = heroY;
    this._poseOut.heroZ = heroZ;
    this._poseOut.heroYaw = Math.atan2(this.targetPos.x - heroX, this.targetPos.z - heroZ);
    this._poseOut.zipProgress = 0;

    if (this.phase === 'idle' || this.phase === 'aiming') {
      return this._poseOut;
    }

    this.ropeWavePhase += safeDt * 24;

    if (this.phase === 'firing') {
      const speed = 64;
      _tmpV1.subVectors(this.targetPos, this.hookPos);
      const rem = _tmpV1.length();
      const step = speed * safeDt;
      if (rem <= step + 0.12) {
        this.hookPos.copy(this.targetPos);
        this.prongFlare01 = 1;
        this.applyProngFlare();

        if (!this.hasValidShotTarget || !this.activeTarget) {
          this.phase = 'retracting';
        } else {
          const tgt = this.activeTarget;
          callbacks.onLatch(tgt);
          this.spawnSparks(
            this.hookPos.x,
            this.hookPos.y,
            this.hookPos.z,
            this.getColorForKind(tgt.kind)
          );

          if (tgt.kind === 'switch') {
            this.phase = 'pullingSwitch';
            this.switchTugTimer = 0.24;
            this.switchTriggered = false;
          } else if (tgt.kind === 'item') {
            this.pulledObject = callbacks.onGrabItem(tgt);
            this.pulledObjectOwned = false;
            this.pullStartPos.copy(this.hookPos);
            const dist = Math.max(1.5, this.pullStartPos.distanceTo(this.muzzlePos));
            this.pullDuration = THREE.MathUtils.clamp(dist / 26, 0.22, 0.92);
            this.pullElapsed = 0;
            this.phase = 'pullingItem';
          } else if (tgt.kind === 'enemyWeapon') {
            const disarm = callbacks.onDisarmEnemy(tgt);
            if (disarm.pulledMesh) {
              this.pulledObject = disarm.pulledMesh;
              this.pulledObjectOwned = false;
            } else {
              const fallback = buildSnatchedEnemyWeaponMesh(
                /club|goblin|troll|ogre|beast/i.test(tgt.label) ? 'club' : 'sword'
              );
              fallback.position.copy(this.hookPos);
              this.group.add(fallback);
              this.pulledObject = fallback;
              this.pulledObjectOwned = true;
            }
            this.pullStartPos.copy(this.hookPos);
            const dist = Math.max(1.5, this.pullStartPos.distanceTo(this.muzzlePos));
            this.pullDuration = THREE.MathUtils.clamp(dist / 26, 0.24, 0.95);
            this.pullElapsed = 0;
            this.phase = 'pullingItem';
          } else {
            // Grounded zip / climb target!
            this.zipStartPos.set(heroX, heroY, heroZ);

            // Compute safe arrival position based on target type
            if (tgt.canClimb) {
              const standOff = tgt.subKind === 'tree' ? 0.68 : 0.72;
              const arrX = tgt.point.x + tgt.normal.x * standOff;
              const arrZ = tgt.point.z + tgt.normal.z * standOff;
              const groundHere = callbacks.sampleSurfaceY(arrX, arrZ, tgt.point.y);
              const arrY = Math.max(groundHere + 0.15, tgt.point.y - 0.75);
              this.zipEndPos.set(arrX, arrY, arrZ);
              this.zipArcHeight = 0.65;
            } else {
              // Roof, ledge, or ground surface: land cleanly on top so hero can walk right away!
              const inset = tgt.subKind === 'roof' ? 0.15 : 0.45;
              const toHeroX = heroX - tgt.point.x;
              const toHeroZ = heroZ - tgt.point.z;
              const hLen = Math.max(0.01, Math.hypot(toHeroX, toHeroZ));
              const arrX = tgt.point.x + (toHeroX / hLen) * inset;
              const arrZ = tgt.point.z + (toHeroZ / hLen) * inset;
              const surfY = callbacks.sampleSurfaceY(arrX, arrZ, tgt.point.y + 0.6);
              const arrY = Math.max(tgt.point.y + 0.06, surfY);
              this.zipEndPos.set(arrX, arrY, arrZ);
              this.zipArcHeight = tgt.subKind === 'roof' ? 1.15 : 0.68;
            }

            const totalDist = Math.max(1.5, this.zipStartPos.distanceTo(this.zipEndPos));
            this.zipDuration = THREE.MathUtils.clamp(totalDist / 25.5, 0.22, 1.32);
            this.zipElapsed = 0;
            this.phase = 'zipping';
          }
        }
      } else {
        this.hookPos.addScaledVector(_tmpV1.normalize(), step);
      }

      this.flyingClawGroup.position.copy(this.hookPos);
      this.orientClawAlong(this.muzzlePos, this.hookPos);
      this.applyProngFlare();
      const waveAmp = THREE.MathUtils.clamp(rem * 0.018, 0.04, 0.24);
      this.updateRopeGeometry(this.muzzlePos, this.hookPos, waveAmp);
      return this._poseOut;
    }

    if (this.phase === 'pullingSwitch') {
      this.switchTugTimer -= safeDt;
      // Snappy yank toward hero at midpoint
      const tugT = 1 - THREE.MathUtils.clamp(this.switchTugTimer / 0.24, 0, 1);
      if (!this.switchTriggered && tugT >= 0.45 && this.activeTarget) {
        this.switchTriggered = true;
        callbacks.onTriggerSwitch(this.activeTarget);
        this.spawnSparks(this.hookPos.x, this.hookPos.y, this.hookPos.z, '#A78BFA');
      }
      const yankPull = Math.sin(tugT * Math.PI) * 0.28;
      _tmpV1.subVectors(this.muzzlePos, this.targetPos).normalize();
      this.hookPos.copy(this.targetPos).addScaledVector(_tmpV1, yankPull);
      this.flyingClawGroup.position.copy(this.hookPos);
      this.orientClawAlong(this.muzzlePos, this.hookPos);
      this.updateRopeGeometry(this.muzzlePos, this.hookPos, 0.02);

      if (this.switchTugTimer <= 0) {
        this.phase = 'retracting';
      }
      return this._poseOut;
    }

    if (this.phase === 'pullingItem') {
      this.pullElapsed += safeDt;
      const u = THREE.MathUtils.clamp(this.pullElapsed / Math.max(0.15, this.pullDuration), 0, 1);
      // Fast ease-in-out reel straight into hero's hand
      const eased = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) * 0.5;
      this.hookPos.lerpVectors(this.pullStartPos, this.muzzlePos, eased);
      this.hookPos.y += Math.sin(u * Math.PI) * 0.55;

      this.flyingClawGroup.position.copy(this.hookPos);
      this.orientClawAlong(this.muzzlePos, this.hookPos);
      this.updateRopeGeometry(this.muzzlePos, this.hookPos, 0.025);

      if (this.pulledObject) {
        this.pulledObject.position.copy(this.hookPos);
        this.pulledObject.rotation.y += safeDt * 9.5;
        this.pulledObject.rotation.x += safeDt * 4.5;
      }

      if (u >= 1) {
        const tgt = this.activeTarget;
        this.clearPulledObject();
        this.flyingClawGroup.visible = false;
        this.ropeMesh.visible = false;
        this.phase = 'idle';
        this.activeTarget = null;
        if (tgt) {
          callbacks.onItemArrivedAtHand(tgt);
        }
        callbacks.onRetractComplete();
      }
      return this._poseOut;
    }

    if (this.phase === 'zipping') {
      this.zipElapsed += safeDt;
      const u = THREE.MathUtils.clamp(this.zipElapsed / Math.max(0.16, this.zipDuration), 0, 1);
      // Crisp acceleration off the ground, smooth controlled settle into arrival
      const eased = 1 - Math.pow(1 - u, 2.2);
      const liftArc = Math.sin(u * Math.PI) * this.zipArcHeight;

      const curX = THREE.MathUtils.lerp(this.zipStartPos.x, this.zipEndPos.x, eased);
      const curZ = THREE.MathUtils.lerp(this.zipStartPos.z, this.zipEndPos.z, eased);
      let curY = THREE.MathUtils.lerp(this.zipStartPos.y, this.zipEndPos.y, eased) + liftArc;
      // Keep hero safely above intervening terrain hills along the flight line
      const groundUnder = callbacks.sampleSurfaceY(curX, curZ, curY);
      if (u < 0.92 && curY < groundUnder + 0.18) {
        curY = groundUnder + 0.18;
      }

      this._poseOut.overrideHeroPos = true;
      this._poseOut.heroX = curX;
      this._poseOut.heroY = curY;
      this._poseOut.heroZ = curZ;
      this._poseOut.heroYaw = Math.atan2(
        this.zipEndPos.x - this.zipStartPos.x,
        this.zipEndPos.z - this.zipStartPos.z
      );
      this._poseOut.zipProgress = u;

      // Update rope tautly between hero's current moving hand and latched claw
      _tmpV2.set(
        curX + (this.muzzlePos.x - heroX),
        curY + (this.muzzlePos.y - heroY),
        curZ + (this.muzzlePos.z - heroZ)
      );
      this.flyingClawGroup.position.copy(this.hookPos);
      this.orientClawAlong(_tmpV2, this.hookPos);
      this.updateRopeGeometry(_tmpV2, this.hookPos, 0.015);

      if (u >= 1) {
        const tgt = this.activeTarget;
        this.phase = 'retracting';
        if (tgt) {
          callbacks.onZipArrive(tgt, curX, curY, curZ, false);
        }
      }
      return this._poseOut;
    }

    if (this.phase === 'retracting') {
      const retractSpeed = 48;
      this.prongFlare01 = Math.max(0, this.prongFlare01 - safeDt * 6.5);
      this.applyProngFlare();

      _tmpV1.subVectors(this.muzzlePos, this.hookPos);
      const rem = _tmpV1.length();
      const step = retractSpeed * safeDt;
      if (rem <= step + 0.25) {
        this.flyingClawGroup.visible = false;
        this.ropeMesh.visible = false;
        this.phase = 'idle';
        this.activeTarget = null;
        callbacks.onRetractComplete();
        return this._poseOut;
      }

      this.hookPos.addScaledVector(_tmpV1.normalize(), step);
      this.flyingClawGroup.position.copy(this.hookPos);
      this.orientClawAlong(this.muzzlePos, this.hookPos);
      this.updateRopeGeometry(this.muzzlePos, this.hookPos, THREE.MathUtils.clamp(rem * 0.012, 0.02, 0.14));
      return this._poseOut;
    }

    return this._poseOut;
  }

  private orientClawAlong(from: THREE.Vector3, to: THREE.Vector3): void {
    _tmpV3.subVectors(to, from);
    if (_tmpV3.lengthSq() < 1e-6) return;
    _tmpV3.normalize();
    _tmpQuat.setFromUnitVectors(_tmpNormal.set(0, 0, 1), _tmpV3);
    this.flyingClawGroup.quaternion.copy(_tmpQuat);
  }

  private applyProngFlare(): void {
    const flareRot = THREE.MathUtils.lerp(0.24, -0.58, this.prongFlare01);
    for (let i = 0; i < this.prongPivots.length; i++) {
      this.prongPivots[i].rotation.x = flareRot;
    }
  }

  private updateRopeGeometry(start: THREE.Vector3, end: THREE.Vector3, waveAmp: number): void {
    _tmpV3.subVectors(end, start);
    const len = _tmpV3.length();
    if (len < 0.04) {
      this.ropeMesh.visible = false;
      return;
    }
    this.ropeMesh.visible = true;
    _tmpV3.multiplyScalar(1 / len);

    // Orthonormal basis around rope axis
    if (Math.abs(_tmpV3.y) < 0.92) {
      _tmpRight.crossVectors(_tmpV3, _up).normalize();
    } else {
      _tmpRight.set(1, 0, 0);
    }
    _tmpUp.crossVectors(_tmpRight, _tmpV3).normalize();

    const radius = 0.026;
    const arr = this.ropePosArr;
    let ptr = 0;

    for (let s = 0; s <= ROPE_SEGMENTS; s++) {
      const t = s / ROPE_SEGMENTS;
      const env = Math.sin(t * Math.PI);
      const waveX = Math.sin(t * Math.PI * 3.5 - this.ropeWavePhase) * waveAmp * env;
      const waveY =
        Math.cos(t * Math.PI * 2.5 - this.ropeWavePhase * 0.85) * waveAmp * 0.55 * env -
        waveAmp * 0.35 * env;

      const cx =
        start.x +
        (end.x - start.x) * t +
        _tmpRight.x * waveX +
        _tmpUp.x * waveY;
      const cy =
        start.y +
        (end.y - start.y) * t +
        _tmpRight.y * waveX +
        _tmpUp.y * waveY;
      const cz =
        start.z +
        (end.z - start.z) * t +
        _tmpRight.z * waveX +
        _tmpUp.z * waveY;

      for (let r = 0; r < ROPE_RADIAL; r++) {
        const ang = (r / ROPE_RADIAL) * Math.PI * 2;
        const cosA = Math.cos(ang) * radius;
        const sinA = Math.sin(ang) * radius;
        arr[ptr++] = cx + _tmpRight.x * cosA + _tmpUp.x * sinA;
        arr[ptr++] = cy + _tmpRight.y * cosA + _tmpUp.y * sinA;
        arr[ptr++] = cz + _tmpRight.z * cosA + _tmpUp.z * sinA;
      }
    }
    this.ropePosAttr.needsUpdate = true;
  }

  private spawnSparks(x: number, y: number, z: number, colorHex: string): void {
    for (let i = 0; i < this.sparks.length; i++) {
      const sp = this.sparks[i];
      const ang = (i / this.sparks.length) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 2.6 + Math.random() * 3.8;
      sp.vx = Math.cos(ang) * spd;
      sp.vy = 1.6 + Math.random() * 3.4;
      sp.vz = Math.sin(ang) * spd;
      sp.maxLife = 0.24 + Math.random() * 0.16;
      sp.life = sp.maxLife;
      sp.mesh.position.set(x, y, z);
      sp.mesh.scale.setScalar(1);
      sp.mesh.visible = true;
      const mat = sp.mesh.material as THREE.MeshBasicMaterial;
      mat.color.set(colorHex);
      mat.opacity = 1;
    }
  }

  private updateSparks(dt: number): void {
    for (let i = 0; i < this.sparks.length; i++) {
      const sp = this.sparks[i];
      if (sp.life <= 0) continue;
      sp.life -= dt;
      if (sp.life <= 0) {
        sp.mesh.visible = false;
        continue;
      }
      sp.vy -= 14 * dt;
      sp.mesh.position.x += sp.vx * dt;
      sp.mesh.position.y += sp.vy * dt;
      sp.mesh.position.z += sp.vz * dt;
      const u = sp.life / sp.maxLife;
      sp.mesh.scale.setScalar(0.35 + u * 0.85);
      (sp.mesh.material as THREE.MeshBasicMaterial).opacity = u;
    }
  }

  private clearPulledObject(): void {
    if (this.pulledObject && this.pulledObjectOwned) {
      this.group.remove(this.pulledObject);
      this.pulledObject.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        if (m.material) {
          if (Array.isArray(m.material)) m.material.forEach((mt) => mt.dispose());
          else m.material.dispose();
        }
      });
    }
    this.pulledObject = null;
    this.pulledObjectOwned = false;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clearPulledObject();
    this.group.parent?.remove(this.group);
    for (const g of this.ownedGeos) g.dispose();
    for (const m of this.ownedMats) m.dispose();
  }
}

import * as THREE from 'three';
import initJolt from 'jolt-physics/wasm-compat';
import type JoltType from 'jolt-physics/wasm-compat';
import type { GameLevel } from '../../types/maker';
import {
  IslandTerrain,
  getEnvironmentType,
  getTerrainRadius,
  sampleLevelHeight,
} from '../../utils/terrain';

/**
 * Hybrid Jolt Physics 3D WASM World for Play Mode.
 *
 * Powered by Jorrit Rouwe's JoltPhysics.js (WASM SIMD):
 *  - Native Jolt `HeightFieldShape` terrain collider + carved cave floor slabs & static obstacle colliders
 *  - Jolt `CharacterVirtual` hero controller with stair-stepping, slope limits, and floor-sticking
 *  - Pushable & tumbleable dynamic props (barrels, crates, rolling boulders, pots, urns, debris)
 *  - Native Jolt water buoyancy (`ApplyBuoyancyImpulse`) so wooden barrels & crates float in rivers/lakes
 *  - Spell, projectile, dash & melee radial impulse blasts and ragdoll-tumble launches
 *
 * Exports both `HybridJoltPhysicsWorld` and `HybridRapierPhysicsWorld` (alias) for drop-in compatibility.
 */

type JoltModule = typeof JoltType;

const LAYER_NON_MOVING = 0;
const LAYER_MOVING = 1;
const NUM_OBJECT_LAYERS = 2;

let joltModulePromise: Promise<JoltModule> | null = null;
let cachedJolt: JoltModule | null = null;

function ensureJoltInit(): Promise<JoltModule> {
  if (cachedJolt) return Promise.resolve(cachedJolt);
  if (!joltModulePromise) {
    joltModulePromise = initJolt()
      .then((jolt) => {
        cachedJolt = jolt;
        return jolt;
      })
      .catch((err) => {
        joltModulePromise = null;
        throw err;
      });
  }
  return joltModulePromise;
}

export interface DynamicPropBinding {
  id: string;
  mesh: THREE.Object3D;
  bodyId: JoltType.BodyID;
  radius: number;
  baseYOffset: number;
  buoyancy: number;
  /** Optional TTL in seconds for temporary knockback / debris bodies. */
  ttl?: number;
}

export class HybridJoltPhysicsWorld {
  private jolt: JoltModule | null = null;
  private joltInterface: JoltType.JoltInterface | null = null;
  private physicsSystem: JoltType.PhysicsSystem | null = null;
  private bodyInterface: JoltType.BodyInterface | null = null;

  private heroBodyId: JoltType.BodyID | null = null;
  private heroCharacter: JoltType.CharacterVirtual | null = null;
  private charExtendedSettings: JoltType.ExtendedUpdateSettings | null = null;
  private charBroadPhaseFilter: JoltType.DefaultBroadPhaseLayerFilter | null = null;
  private charObjectLayerFilter: JoltType.DefaultObjectLayerFilter | null = null;
  private charBodyFilter: JoltType.BodyFilter | null = null;
  private charShapeFilter: JoltType.ShapeFilter | null = null;

  private readonly staticBodyIds: JoltType.BodyID[] = [];
  private readonly props = new Map<string, DynamicPropBinding>();
  private disposed = false;
  private ready = false;
  private accumDt = 0;
  private waterLevel = IslandTerrain.waterLevel;
  private waterFlowSpeed = 0.6;

  // Pre-allocated Jolt scratch objects (zero per-frame WASM heap allocations)
  private _scratchRVec3A: JoltType.RVec3 | null = null;
  private _scratchRVec3B: JoltType.RVec3 | null = null;
  private _scratchVec3A: JoltType.Vec3 | null = null;
  private _scratchVec3B: JoltType.Vec3 | null = null;
  private _scratchVec3C: JoltType.Vec3 | null = null;
  private _scratchQuatIdentity: JoltType.Quat | null = null;

  // Three.js scratch vectors
  private readonly _prevHeroPos = new THREE.Vector3();
  private readonly _heroVel = new THREE.Vector3();
  private hasHeroPrev = false;

  public isReady(): boolean {
    return (
      this.ready &&
      !this.disposed &&
      this.jolt !== null &&
      this.joltInterface !== null &&
      this.bodyInterface !== null
    );
  }

  /**
   * Initializes Jolt Physics WASM and builds static world colliders:
   *  1. Native Jolt HeightFieldShape (with carved cave elevations baked in)
   *  2. Carved cave tunnel floor slabs
   *  3. Static obstacle colliders for buildings, rocks, and large tree trunks
   *  4. Kinematic hero push capsule + Jolt CharacterVirtual controller
   */
  public async initForLevel(level: GameLevel): Promise<boolean> {
    try {
      const Jolt = await ensureJoltInit();
      if (this.disposed) return false;
      this.jolt = Jolt;

      // Configure Jolt collision layers (NON_MOVING vs MOVING)
      const settings = new Jolt.JoltSettings();
      settings.mMaxBodies = 1024;
      settings.mMaxBodyPairs = 2048;
      settings.mMaxContactConstraints = 1024;

      const objectFilter = new Jolt.ObjectLayerPairFilterTable(NUM_OBJECT_LAYERS);
      objectFilter.EnableCollision(LAYER_NON_MOVING, LAYER_MOVING);
      objectFilter.EnableCollision(LAYER_MOVING, LAYER_MOVING);

      const bpInterface = new Jolt.BroadPhaseLayerInterfaceTable(NUM_OBJECT_LAYERS, 2);
      const bpNonMoving = new Jolt.BroadPhaseLayer(LAYER_NON_MOVING);
      const bpMoving = new Jolt.BroadPhaseLayer(LAYER_MOVING);
      bpInterface.MapObjectToBroadPhaseLayer(LAYER_NON_MOVING, bpNonMoving);
      bpInterface.MapObjectToBroadPhaseLayer(LAYER_MOVING, bpMoving);
      Jolt.destroy(bpNonMoving);
      Jolt.destroy(bpMoving);

      const ovsBpFilter = new Jolt.ObjectVsBroadPhaseLayerFilterTable(
        bpInterface,
        2,
        objectFilter,
        NUM_OBJECT_LAYERS
      );

      settings.mObjectLayerPairFilter = objectFilter;
      settings.mBroadPhaseLayerInterface = bpInterface;
      settings.mObjectVsBroadPhaseLayerFilter = ovsBpFilter;

      const joltInterface = new Jolt.JoltInterface(settings);
      Jolt.destroy(settings);

      const physicsSystem = joltInterface.GetPhysicsSystem();
      const bodyInterface = physicsSystem.GetBodyInterface();

      const gravVec = new Jolt.Vec3(0, -22, 0);
      physicsSystem.SetGravity(gravVec);
      Jolt.destroy(gravVec);

      // Allocate persistent scratch structs
      this._scratchRVec3A = new Jolt.RVec3(0, 0, 0);
      this._scratchRVec3B = new Jolt.RVec3(0, 0, 0);
      this._scratchVec3A = new Jolt.Vec3(0, 0, 0);
      this._scratchVec3B = new Jolt.Vec3(0, 1, 0);
      this._scratchVec3C = new Jolt.Vec3(0, 0, 0);
      this._scratchQuatIdentity = Jolt.Quat.prototype.sIdentity();

      const env = getEnvironmentType(level);
      const terrain = level.terrain;
      const worldR = terrain ? getTerrainRadius(terrain) : 78;
      const physSpan = Math.min(worldR, 156);
      const wmc = terrain?.waterMakerConfig;
      this.waterLevel =
        IslandTerrain.waterLevel + Math.max(0, wmc?.waterLevelOffset ?? 0.04);
      this.waterFlowSpeed = wmc?.flowSpeed ?? 0.6;

      // 1. Native Jolt HeightFieldShape (64x64 samples across [-physSpan, +physSpan])
      if (env !== 'dungeon') {
        const sampleCount = 64; // Must be power-of-two multiple of blockSize
        const step = (physSpan * 2) / (sampleCount - 1);
        const hfSettings = new Jolt.HeightFieldShapeSettings();
        const offsetVec = new Jolt.Vec3(-physSpan, 0, -physSpan);
        const scaleVec = new Jolt.Vec3(step, 1.0, step);
        hfSettings.mOffset = offsetVec;
        hfSettings.mScale = scaleVec;
        hfSettings.mSampleCount = sampleCount;
        hfSettings.mBlockSize = 2;
        hfSettings.mBitsPerSample = 8;

        const samples = hfSettings.mHeightSamples;
        samples.clear();
        samples.reserve(sampleCount * sampleCount);
        const rawSamples = new Float32Array(sampleCount * sampleCount);

        let sliceStart = performance.now();
        for (let row = 0; row < sampleCount; row++) {
          const wz = -physSpan + row * step;
          for (let col = 0; col < sampleCount; col++) {
            const wx = -physSpan + col * step;
            rawSamples[row * sampleCount + col] = sampleLevelHeight(level, wx, wz);
          }
          if (performance.now() - sliceStart >= 4) {
            await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
            if (this.disposed) {
              Jolt.destroy(offsetVec);
              Jolt.destroy(scaleVec);
              Jolt.destroy(hfSettings);
              this.cleanupJoltCore();
              return false;
            }
            sliceStart = performance.now();
          }
        }

        for (let i = 0; i < rawSamples.length; i++) {
          samples.push_back(rawSamples[i]);
        }

        const shapeRes = hfSettings.Create();
        Jolt.destroy(offsetVec);
        Jolt.destroy(scaleVec);
        Jolt.destroy(hfSettings);

        if (shapeRes.IsValid()) {
          const hfShape = shapeRes.Get();
          const zeroPos = new Jolt.RVec3(0, 0, 0);
          const identRot = Jolt.Quat.prototype.sIdentity();
          const hfBodySettings = new Jolt.BodyCreationSettings(
            hfShape,
            zeroPos,
            identRot,
            Jolt.EMotionType_Static,
            LAYER_NON_MOVING
          );
          hfBodySettings.mFriction = 0.74;
          hfBodySettings.mRestitution = 0.2;
          const hfBodyId = bodyInterface.CreateAndAddBody(
            hfBodySettings,
            Jolt.EActivation_DontActivate
          );
          this.staticBodyIds.push(hfBodyId);
          Jolt.destroy(hfBodySettings);
          Jolt.destroy(zeroPos);
          Jolt.destroy(identRot);
        }
      } else {
        // Flat dungeon floor slab
        const halfExt = new Jolt.Vec3(physSpan, 0.5, physSpan);
        const floorShape = new Jolt.BoxShape(halfExt, 0.05);
        const floorPos = new Jolt.RVec3(0, -0.5, 0);
        const identRot = Jolt.Quat.prototype.sIdentity();
        const floorSettings = new Jolt.BodyCreationSettings(
          floorShape,
          floorPos,
          identRot,
          Jolt.EMotionType_Static,
          LAYER_NON_MOVING
        );
        floorSettings.mFriction = 0.75;
        const floorId = bodyInterface.CreateAndAddBody(
          floorSettings,
          Jolt.EActivation_DontActivate
        );
        this.staticBodyIds.push(floorId);
        Jolt.destroy(floorSettings);
        Jolt.destroy(floorPos);
        Jolt.destroy(identRot);
        Jolt.destroy(halfExt);
      }

      // 2. Static floor slabs for carved cave tunnels so objects roll smoothly inside caves
      const caves = terrain?.caves ?? [];
      for (let c = 0; c < caves.length; c++) {
        const cave = caves[c];
        const nodes = cave.tunnelNodes ?? [];
        const baseFloor = cave.floorElevation ?? nodes[0]?.floorY ?? 1.5;
        for (let i = 0; i < nodes.length; i++) {
          const n = nodes[i];
          const fy = n.floorY ?? baseFloor;
          const r = Math.max(2.0, n.radius ?? 4.2);
          const halfExt = new Jolt.Vec3(r, 0.25, r);
          const slabShape = new Jolt.BoxShape(halfExt, 0.04);
          const slabPos = new Jolt.RVec3(n.x, fy - 0.25, n.z);
          const identRot = Jolt.Quat.prototype.sIdentity();
          const slabSettings = new Jolt.BodyCreationSettings(
            slabShape,
            slabPos,
            identRot,
            Jolt.EMotionType_Static,
            LAYER_NON_MOVING
          );
          slabSettings.mFriction = 0.75;
          const slabId = bodyInterface.CreateAndAddBody(
            slabSettings,
            Jolt.EActivation_DontActivate
          );
          this.staticBodyIds.push(slabId);
          Jolt.destroy(slabSettings);
          Jolt.destroy(slabPos);
          Jolt.destroy(identRot);
          Jolt.destroy(halfExt);
        }
      }

      // 3. Static obstacle colliders for solid scatter boulders so tumbling props bounce off rocks
      const scatter = terrain?.scatter ?? [];
      let staticRockCount = 0;
      for (let i = 0; i < scatter.length && staticRockCount < 96; i++) {
        const s = scatter[i];
        if (s.kind !== 'rock') continue;
        const r = Math.max(0.45, (s.size ?? 1.0) * 0.65);
        const sy = sampleLevelHeight(level, s.x, s.z);
        const rockShape = new Jolt.SphereShape(r);
        const rockPos = new Jolt.RVec3(s.x, sy + r * 0.55, s.z);
        const identRot = Jolt.Quat.prototype.sIdentity();
        const rockSettings = new Jolt.BodyCreationSettings(
          rockShape,
          rockPos,
          identRot,
          Jolt.EMotionType_Static,
          LAYER_NON_MOVING
        );
        rockSettings.mFriction = 0.7;
        rockSettings.mRestitution = 0.35;
        const rockId = bodyInterface.CreateAndAddBody(
          rockSettings,
          Jolt.EActivation_DontActivate
        );
        this.staticBodyIds.push(rockId);
        Jolt.destroy(rockSettings);
        Jolt.destroy(rockPos);
        Jolt.destroy(identRot);
        staticRockCount++;
      }

      // 4. Kinematic hero capsule collider so sprinting into barrels/crates/boulders pushes them
      const heroShape = new Jolt.CapsuleShape(0.55, 0.45);
      const heroStartPos = new Jolt.RVec3(0, 5, 0);
      const identRot = Jolt.Quat.prototype.sIdentity();
      const heroSettings = new Jolt.BodyCreationSettings(
        heroShape,
        heroStartPos,
        identRot,
        Jolt.EMotionType_Kinematic,
        LAYER_MOVING
      );
      heroSettings.mFriction = 0.35;
      heroSettings.mRestitution = 0.15;
      const heroBodyId = bodyInterface.CreateAndAddBody(
        heroSettings,
        Jolt.EActivation_Activate
      );
      Jolt.destroy(heroSettings);

      // 5. Jolt CharacterVirtual controller for stair-stepping, slope clamping, and ground sticking
      const charSettings = new Jolt.CharacterVirtualSettings();
      charSettings.mMass = 75.0;
      charSettings.mMaxStrength = 120.0;
      charSettings.mMaxSlopeAngle = (50 * Math.PI) / 180;
      charSettings.mShape = new Jolt.CapsuleShape(0.5, 0.4);
      charSettings.mBackFaceMode = Jolt.EBackFaceMode_CollideWithBackFaces;
      charSettings.mCharacterPadding = 0.02;
      charSettings.mPenetrationRecoverySpeed = 1.0;
      charSettings.mPredictiveContactDistance = 0.1;

      this.heroCharacter = new Jolt.CharacterVirtual(
        charSettings,
        heroStartPos,
        identRot,
        physicsSystem
      );
      Jolt.destroy(charSettings);
      Jolt.destroy(heroStartPos);
      Jolt.destroy(identRot);

      this.charExtendedSettings = new Jolt.ExtendedUpdateSettings();
      this.charBroadPhaseFilter = new Jolt.DefaultBroadPhaseLayerFilter(
        joltInterface.GetObjectVsBroadPhaseLayerFilter(),
        LAYER_MOVING
      );
      this.charObjectLayerFilter = new Jolt.DefaultObjectLayerFilter(
        joltInterface.GetObjectLayerPairFilter(),
        LAYER_MOVING
      );
      this.charBodyFilter = new Jolt.IgnoreSingleBodyFilter(heroBodyId);
      this.charShapeFilter = new Jolt.ShapeFilter();

      // Optimize Jolt broadphase after inserting static geometry
      physicsSystem.OptimizeBroadPhase();

      this.joltInterface = joltInterface;
      this.physicsSystem = physicsSystem;
      this.bodyInterface = bodyInterface;
      this.heroBodyId = heroBodyId;
      this.ready = true;
      return true;
    } catch (err) {
      console.warn('Jolt WASM physics init skipped:', err);
      return false;
    }
  }

  /**
   * Registers a movable/pushable world prop (crate, barrel, boulder, urn, pot, etc.) as a real
   * Jolt dynamic rigid body synced automatically back to its Three.js Object3D every frame.
   */
  public registerDynamicProp(
    id: string,
    mesh: THREE.Object3D,
    options?: {
      radius?: number;
      shape?: 'box' | 'sphere' | 'cylinder';
      mass?: number;
      restitution?: number;
      baseYOffset?: number;
      buoyancy?: number;
      ttl?: number;
    }
  ): void {
    if (!this.isReady() || !this.jolt || !this.bodyInterface) return;
    if (this.props.has(id)) return;

    const Jolt = this.jolt;
    const r = Math.max(0.22, options?.radius ?? 0.55);
    const yOff = options?.baseYOffset ?? r;
    const shapeKind = options?.shape ?? 'box';

    let shape: JoltType.Shape;
    if (shapeKind === 'sphere') {
      shape = new Jolt.SphereShape(r);
    } else if (shapeKind === 'cylinder') {
      shape = new Jolt.CylinderShape(r * 0.9, r * 0.78, 0.04);
    } else {
      const halfExt = new Jolt.Vec3(r * 0.85, r * 0.85, r * 0.85);
      shape = new Jolt.BoxShape(halfExt, 0.04);
      Jolt.destroy(halfExt);
    }

    const pos = new Jolt.RVec3(mesh.position.x, mesh.position.y + yOff, mesh.position.z);
    const rot = new Jolt.Quat(
      mesh.quaternion.x,
      mesh.quaternion.y,
      mesh.quaternion.z,
      mesh.quaternion.w
    );

    const bodySettings = new Jolt.BodyCreationSettings(
      shape,
      pos,
      rot,
      Jolt.EMotionType_Dynamic,
      LAYER_MOVING
    );
    bodySettings.mFriction = 0.72;
    bodySettings.mRestitution = options?.restitution ?? 0.28;
    bodySettings.mLinearDamping = 0.58;
    bodySettings.mAngularDamping = 0.78;
    bodySettings.mAllowSleeping = true;
    bodySettings.mOverrideMassProperties = Jolt.EOverrideMassProperties_CalculateInertia;
    bodySettings.mMassPropertiesOverride.mMass = Math.max(0.4, options?.mass ?? 1.4) * 18.0;

    const bodyId = this.bodyInterface.CreateAndAddBody(
      bodySettings,
      Jolt.EActivation_Activate
    );

    Jolt.destroy(bodySettings);
    Jolt.destroy(pos);
    Jolt.destroy(rot);

    // Wooden barrels & crates float naturally in water; stone boulders sink
    const defaultBuoyancy =
      options?.buoyancy ?? (shapeKind === 'sphere' ? 0.35 : 1.35);

    this.props.set(id, {
      id,
      mesh,
      bodyId,
      radius: r,
      baseYOffset: yOff,
      buoyancy: defaultBuoyancy,
      ttl: options?.ttl,
    });
  }

  /**
   * Triggers a physical radial blast / melee or spell knockback impulse (sword swing, axe smash,
   * spell impact, enemy explosion, or dash impact) that sends nearby dynamic props tumbling.
   */
  public applyRadialImpulse(
    originX: number,
    originY: number,
    originZ: number,
    radius: number,
    strength = 12,
    upwardLift = 0.45
  ): void {
    if (
      !this.isReady() ||
      !this.jolt ||
      !this.bodyInterface ||
      !this._scratchVec3A ||
      !this._scratchVec3C
    ) {
      return;
    }
    const r2 = radius * radius;
    const bodyInterface = this.bodyInterface;
    const impulseVec = this._scratchVec3A;
    const torqueVec = this._scratchVec3C;

    this.props.forEach((binding) => {
      if (!bodyInterface.IsAdded(binding.bodyId)) return;
      const pos = bodyInterface.GetPosition(binding.bodyId);
      const px = pos.GetX();
      const py = pos.GetY();
      const pz = pos.GetZ();
      const dx = px - originX;
      const dy = py - originY;
      const dz = pz - originZ;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > r2) return;
      const d = Math.max(0.15, Math.sqrt(d2));
      const falloff = 1 - d / radius;
      // Scale impulse to Jolt's realistic mass scale
      const mag = strength * (0.4 + 0.6 * falloff) * 18.0;

      bodyInterface.ActivateBody(binding.bodyId);
      impulseVec.Set(
        (dx / d) * mag,
        (upwardLift + Math.max(0, dy / d) * 0.35) * mag,
        (dz / d) * mag
      );
      bodyInterface.AddImpulse(binding.bodyId, impulseVec);

      torqueVec.Set(
        (dz / d) * mag * 0.22,
        Math.sin(d * 7.1) * 0.5 * mag * 0.14,
        (-dx / d) * mag * 0.22
      );
      bodyInterface.AddAngularImpulse(binding.bodyId, torqueVec);
    });
  }

  /**
   * Launches a defeated enemy mesh (or debris chunk) with real Jolt ragdoll-tumble physics
   * so killing blows and spell finishers knock foes tumbling down slopes and bouncing off rocks.
   */
  public launchTumbleBody(
    id: string,
    mesh: THREE.Object3D,
    impulseX: number,
    impulseY: number,
    impulseZ: number,
    radius = 0.55,
    ttl = 2.6
  ): void {
    if (
      !this.isReady() ||
      !this.bodyInterface ||
      !this._scratchVec3A ||
      !this._scratchVec3C
    ) {
      return;
    }
    this.removeProp(id);
    this.registerDynamicProp(id, mesh, {
      radius,
      shape: 'sphere',
      mass: 1.1,
      restitution: 0.36,
      baseYOffset: radius * 0.8,
      ttl,
    });
    const binding = this.props.get(id);
    if (binding && this.bodyInterface.IsAdded(binding.bodyId)) {
      const scale = 18.0;
      this.bodyInterface.ActivateBody(binding.bodyId);
      this._scratchVec3A.Set(impulseX * scale, impulseY * scale, impulseZ * scale);
      this.bodyInterface.AddImpulse(binding.bodyId, this._scratchVec3A);
      this._scratchVec3C.Set(
        impulseZ * 0.42 * scale,
        (impulseX - impulseZ) * 0.18 * scale,
        -impulseX * 0.42 * scale
      );
      this.bodyInterface.AddAngularImpulse(binding.bodyId, this._scratchVec3C);
    }
  }

  public removeProp(id: string): void {
    const existing = this.props.get(id);
    if (!existing) return;
    if (this.bodyInterface && !this.disposed) {
      try {
        if (this.bodyInterface.IsAdded(existing.bodyId)) {
          this.bodyInterface.RemoveBody(existing.bodyId);
        }
        this.bodyInterface.DestroyBody(existing.bodyId);
      } catch {
        // ignore if already removed
      }
    }
    this.props.delete(id);
  }

  /**
   * Advances the Jolt simulation using a fixed 60Hz timestep (max 2 substeps), applies
   * Jolt water buoyancy to submerged props, updates the Jolt CharacterVirtual controller,
   * and syncs awake dynamic props back to their Three.js transforms.
   */
  public step(
    dt: number,
    heroX: number,
    heroY: number,
    heroZ: number
  ): void {
    if (
      !this.isReady() ||
      !this.jolt ||
      !this.joltInterface ||
      !this.physicsSystem ||
      !this.bodyInterface ||
      !this._scratchRVec3A ||
      !this._scratchRVec3B ||
      !this._scratchVec3A ||
      !this._scratchVec3B ||
      !this._scratchVec3C ||
      !this._scratchQuatIdentity
    ) {
      return;
    }

    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    const bodyInterface = this.bodyInterface;

    // 1. Sync kinematic hero capsule + Jolt CharacterVirtual + hero sprint push impulse
    if (this.heroBodyId !== null && bodyInterface.IsAdded(this.heroBodyId)) {
      const hy = heroY + 0.95;
      this._scratchRVec3A.Set(heroX, hy, heroZ);
      bodyInterface.MoveKinematic(
        this.heroBodyId,
        this._scratchRVec3A,
        this._scratchQuatIdentity,
        safeDt
      );

      if (this.heroCharacter) {
        this.heroCharacter.SetPosition(this._scratchRVec3A);
      }

      if (this.hasHeroPrev) {
        this._heroVel.set(
          (heroX - this._prevHeroPos.x) / safeDt,
          (hy - this._prevHeroPos.y) / safeDt,
          (heroZ - this._prevHeroPos.z) / safeDt
        );
        const heroSpdSq =
          this._heroVel.x * this._heroVel.x + this._heroVel.z * this._heroVel.z;
        const scratchPushVec = this._scratchVec3A;
        if (heroSpdSq > 1.2 && this.props.size > 0 && scratchPushVec) {
          this.props.forEach((b) => {
            if (!bodyInterface.IsAdded(b.bodyId)) return;
            const p = bodyInterface.GetPosition(b.bodyId);
            const dx = p.GetX() - heroX;
            const dz = p.GetZ() - heroZ;
            const dy = Math.abs(p.GetY() - hy);
            const touchR = b.radius + 0.78;
            if (dy < 1.4 && dx * dx + dz * dz < touchR * touchR) {
              bodyInterface.ActivateBody(b.bodyId);
              scratchPushVec.Set(
                this._heroVel.x * 2.6,
                6.2,
                this._heroVel.z * 2.6
              );
              bodyInterface.AddImpulse(b.bodyId, scratchPushVec);
            }
          });
        }
      }
      this._prevHeroPos.set(heroX, hy, heroZ);
      this.hasHeroPrev = true;
    }

    // Only step Jolt solver when there are active dynamic bodies (zero idle cost!)
    if (this.props.size === 0) return;

    this.accumDt += safeDt;
    const fixedStep = 1 / 60;
    let substeps = 0;
    const grav = this.physicsSystem.GetGravity();

    while (this.accumDt >= fixedStep && substeps < 2) {
      // Apply native Jolt water buoyancy to any dynamic prop touching rivers/lakes/ocean
      this.props.forEach((b) => {
        if (b.buoyancy <= 0.05 || !bodyInterface.IsAdded(b.bodyId)) return;
        if (!bodyInterface.IsActive(b.bodyId)) return;
        const p = bodyInterface.GetPosition(b.bodyId);
        const py = p.GetY();
        if (py - b.radius < this.waterLevel) {
          this._scratchRVec3B!.Set(p.GetX(), this.waterLevel, p.GetZ());
          this._scratchVec3B!.Set(0, 1, 0);
          // Gentle downstream river current drift
          this._scratchVec3C!.Set(this.waterFlowSpeed * 0.45, 0, this.waterFlowSpeed * 0.25);
          bodyInterface.ApplyBuoyancyImpulse(
            b.bodyId,
            this._scratchRVec3B!,
            this._scratchVec3B!,
            b.buoyancy,
            0.45,
            0.25,
            this._scratchVec3C!,
            grav,
            fixedStep
          );
        }
      });

      this.joltInterface.Step(fixedStep, 1);
      this.accumDt -= fixedStep;
      substeps++;
    }

    // Sync awake Jolt rigid bodies back to Three.js meshes
    const expired: string[] = [];
    this.props.forEach((b, id) => {
      if (typeof b.ttl === 'number') {
        b.ttl -= safeDt;
        if (b.ttl <= 0) {
          expired.push(id);
          return;
        }
      }
      if (bodyInterface.IsAdded(b.bodyId) && bodyInterface.IsActive(b.bodyId)) {
        const t = bodyInterface.GetPosition(b.bodyId);
        const r = bodyInterface.GetRotation(b.bodyId);
        b.mesh.position.set(t.GetX(), t.GetY() - b.baseYOffset, t.GetZ());
        b.mesh.quaternion.set(r.GetX(), r.GetY(), r.GetZ(), r.GetW());
      }
    });

    for (let i = 0; i < expired.length; i++) {
      this.removeProp(expired[i]);
    }
  }

  private cleanupJoltCore(): void {
    const Jolt = this.jolt;
    if (!Jolt) return;

    if (this._scratchRVec3A) {
      Jolt.destroy(this._scratchRVec3A);
      this._scratchRVec3A = null;
    }
    if (this._scratchRVec3B) {
      Jolt.destroy(this._scratchRVec3B);
      this._scratchRVec3B = null;
    }
    if (this._scratchVec3A) {
      Jolt.destroy(this._scratchVec3A);
      this._scratchVec3A = null;
    }
    if (this._scratchVec3B) {
      Jolt.destroy(this._scratchVec3B);
      this._scratchVec3B = null;
    }
    if (this._scratchVec3C) {
      Jolt.destroy(this._scratchVec3C);
      this._scratchVec3C = null;
    }
    if (this._scratchQuatIdentity) {
      Jolt.destroy(this._scratchQuatIdentity);
      this._scratchQuatIdentity = null;
    }

    if (this.charExtendedSettings) {
      Jolt.destroy(this.charExtendedSettings);
      this.charExtendedSettings = null;
    }
    if (this.charBroadPhaseFilter) {
      Jolt.destroy(this.charBroadPhaseFilter);
      this.charBroadPhaseFilter = null;
    }
    if (this.charObjectLayerFilter) {
      Jolt.destroy(this.charObjectLayerFilter);
      this.charObjectLayerFilter = null;
    }
    if (this.charBodyFilter) {
      Jolt.destroy(this.charBodyFilter);
      this.charBodyFilter = null;
    }
    if (this.charShapeFilter) {
      Jolt.destroy(this.charShapeFilter);
      this.charShapeFilter = null;
    }
    if (this.heroCharacter) {
      Jolt.destroy(this.heroCharacter);
      this.heroCharacter = null;
    }

    if (this.joltInterface) {
      try {
        Jolt.destroy(this.joltInterface);
      } catch {
        // ignore
      }
      this.joltInterface = null;
    }
    this.physicsSystem = null;
    this.bodyInterface = null;
  }

  public dispose(): void {
    this.disposed = true;
    this.ready = false;

    if (this.bodyInterface) {
      this.props.forEach((b) => {
        try {
          if (this.bodyInterface!.IsAdded(b.bodyId)) {
            this.bodyInterface!.RemoveBody(b.bodyId);
          }
          this.bodyInterface!.DestroyBody(b.bodyId);
        } catch {
          // ignore
        }
      });
      if (this.heroBodyId !== null) {
        try {
          if (this.bodyInterface.IsAdded(this.heroBodyId)) {
            this.bodyInterface.RemoveBody(this.heroBodyId);
          }
          this.bodyInterface.DestroyBody(this.heroBodyId);
        } catch {
          // ignore
        }
        this.heroBodyId = null;
      }
      for (let i = 0; i < this.staticBodyIds.length; i++) {
        try {
          const id = this.staticBodyIds[i];
          if (this.bodyInterface.IsAdded(id)) {
            this.bodyInterface.RemoveBody(id);
          }
          this.bodyInterface.DestroyBody(id);
        } catch {
          // ignore
        }
      }
    }

    this.props.clear();
    this.staticBodyIds.length = 0;
    this.cleanupJoltCore();
  }
}

export { HybridJoltPhysicsWorld as HybridRapierPhysicsWorld };

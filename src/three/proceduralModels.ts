import * as THREE from 'three';
import {
  DefaultInventoryItems,
} from '../data/registries';
import type {
  LevelEntity,
  PickupMeshKind,
} from '../types/maker';
import {
  getTerrainTextureAtlas,
} from './rendering/proceduralTextures';
import {
  attachChestGoldenGlow,
  createBuiltinMechanismModel,
} from './gameplay/mechanismController';
import {
  createDetailedPineTierGeometry,
  createOrganicTrunkGeometry,
} from './foliage/treeGeometry';
import {
  buildFxEmitterFallbackGroup,
} from './rendering/fxEmitterRuntime';
import {
  DUNGEON_TRAP_STYLE_META,
} from '../services/DungeonGenerator';
import {
  buildStylizedFireAssembly,
  createSoftGroundLightPoolMesh,
  createSoftVolumetricLightPoolMesh,
  createStylizedLanternHaloMesh,
} from './rendering/stylizedVfxMaterials';
import {
  buildBuildingBlockMesh,
  buildModularDoorMesh,
} from './architecture/buildingBlocks';
import {
  buildQuadrupedMonsterMesh,
} from './quadrupedMonsterBuilder';
import {
  isRopeBridgeEntity,
} from '../utils/terrain';
import {
  buildPlatformerAddonMesh,
} from './gameplay/platformerModels';
import {
  buildCreatureMesh,
  buildHeroModel,
  buildProceduralBaddieModel,
  buildProceduralNpcRig,
  resolveCreatureType,
  resolvePropPreset,
} from './procedural/creaturesAndHero';
import {
  buildPickupItemMesh,
  buildPropPresetMesh,
} from './procedural/propsAndPickups';
import {
  buildRpgCustomPropOrBuildingMesh,
  buildRpgRewardCardsShrineMesh,
  buildWalkInBuildingMesh,
} from './procedural/rpgBuildings';
import {
  instantiateFloatingIslandHumanoidEntity,
  shouldUseFloatingIslandHumanoidForEntity,
} from './characters/floatingIslandHumanoidCast';

export type {
  BaddieRig,
  CreatureAnimRefs,
  HeroRig,
} from './procedural/creaturesAndHero';
export {
  buildCreatureMesh,
  buildDucklingCompanionMesh,
  buildHeroModel,
  buildProceduralBaddieModel,
  buildProceduralNpcRig,
  resolveCreatureType,
  resolvePropPreset,
} from './procedural/creaturesAndHero';
export type { ParachuteBlanketRig } from './procedural/propsAndPickups';
export {
  buildFallingTreeMesh,
  buildLeapingFishMesh,
  buildParachuteBlanketRig,
  buildPickupItemMesh,
  buildTreeStumpMesh,
  updateParachuteBlanketRig,
} from './procedural/propsAndPickups';
export { updateRpgLivingVillageAnimations } from './procedural/rpgBuildings';

export function buildEntityMesh(entity: LevelEntity): THREE.Group {
  const group = new THREE.Group();
  group.userData.entityId = entity.id;

  const addShadow = (radius = 0.55) => {
    const s = new THREE.Mesh(
      new THREE.CircleGeometry(radius, 18),
      new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.25, depthWrite: false })
    );
    s.rotation.x = -Math.PI / 2;
    s.position.y = 0.02;
    group.add(s);
  };

  if (entity.mechTemplate) {
    addShadow(0.95);
    const mechModel = createBuiltinMechanismModel(entity.mechTemplate);
    group.add(mechModel);
    group.userData.mechRoot = mechModel;
    if (mechModel.userData.chestAnim) {
      group.userData.chestAnim = mechModel.userData.chestAnim;
    }
    group.scale.setScalar(entity.scale);
    group.rotation.y = (entity.rotation * Math.PI) / 180;
    return group;
  }

  if (entity.buildingBlock) {
    const bbScale = Math.max(0.25, Math.min(3.5, entity.scale));
    let idHash = 2166136261;
    for (let i = 0; i < entity.id.length; i++) {
      idHash ^= entity.id.charCodeAt(i);
      idHash = Math.imul(idHash, 16777619);
    }
    const blockSeed = (idHash >>> 0) % 10000;
    group.add(buildBuildingBlockMesh(entity.buildingBlock, bbScale, blockSeed));
    group.rotation.y = (entity.rotation * Math.PI) / 180;
    group.scale.setScalar(bbScale);
    return group;
  }

  if (entity.platformerAddon) {
    return buildPlatformerAddonMesh(entity);
  }

  if (entity.monsterConfig) {
    const monMesh = buildQuadrupedMonsterMesh(entity.monsterConfig);
    group.add(monMesh);
    group.userData.quadrupedRig = monMesh.userData.quadrupedRig;
    group.rotation.y = (entity.rotation * Math.PI) / 180;
    group.scale.setScalar(Math.max(0.25, Math.min(3.5, entity.scale)));
    return group;
  }

  switch (entity.kind) {
    case 'baddie': {
      if (shouldUseFloatingIslandHumanoidForEntity(entity)) {
        const inst = instantiateFloatingIslandHumanoidEntity(entity, undefined, { resolution: 34 });
        group.add(inst.group);
        group.userData.customInst = inst;
        break;
      }
      const variant = entity.isBoss ? 'boss' : 'ground';
      const built = buildProceduralBaddieModel(variant, entity.styleTint);
      group.add(built.group);
      group.userData.baddieRig = built.rig;
      break;
    }

    case 'npc': {
      const creature = resolveCreatureType(entity.name, entity.creatureType);
      if (creature) {
        const creatureMesh = buildCreatureMesh(creature);
        group.add(creatureMesh);
        if (creatureMesh.userData.creatureAnim) {
          group.userData.creatureAnim = creatureMesh.userData.creatureAnim;
        }
        if (creatureMesh.userData.heroRig) {
          group.userData.heroRig = creatureMesh.userData.heroRig;
        }
        break;
      }
      if (shouldUseFloatingIslandHumanoidForEntity(entity)) {
        const inst = instantiateFloatingIslandHumanoidEntity(entity, undefined, { resolution: 34 });
        group.add(inst.group);
        group.userData.customInst = inst;
        break;
      }
      const npcRig = buildProceduralNpcRig(entity.styleTint, entity.name);
      group.add(npcRig.group);
      group.userData.heroRig = npcRig;
      group.userData.npcRig = npcRig;
      break;
    }

    case 'treasure': {
      addShadow(0.58);
      if (
        entity.notes?.toLowerCase().includes('card') ||
        entity.name.toLowerCase().includes('card')
      ) {
        group.add(buildRpgRewardCardsShrineMesh(entity));
        break;
      }
      const woodMat = new THREE.MeshStandardMaterial({ color: '#8E5225', roughness: 0.72 });
      const darkWoodMat = new THREE.MeshStandardMaterial({ color: '#3D2210', roughness: 0.88 });
      const goldMat = new THREE.MeshStandardMaterial({ color: '#F2C230', roughness: 0.25, metalness: 0.9 });

      const base = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.44, 0.64), woodMat);
      base.position.y = 0.22;
      base.castShadow = true;
      base.receiveShadow = true;

      // Recessed dark interior floor/cavity so opened chest reveals radiant gold light cleanly
      const cavity = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.08, 0.52), darkWoodMat);
      cavity.position.y = 0.415;

      // Lower side metal straps & lock plate
      for (const sx of [-0.29, 0.29]) {
        const baseStrap = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.45, 0.67), goldMat);
        baseStrap.position.set(sx, 0.225, 0);
        baseStrap.castShadow = true;
        group.add(baseStrap);
      }
      const lockPlate = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.16, 0.07), goldMat);
      lockPlate.position.set(0, 0.35, 0.33);

      // Back-hinged lid pivot at (0, 0.44, -0.32)
      const lidPivot = new THREE.Group();
      lidPivot.name = 'Chest_Lid';
      lidPivot.position.set(0, 0.44, -0.32);

      const lidRim = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.08, 0.66), woodMat);
      lidRim.position.set(0, 0.04, 0.32);
      lidRim.castShadow = true;

      const lidDome = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.32, 0.88, 18, 1, false, 0, Math.PI),
        woodMat
      );
      lidDome.name = 'Lid_Dome';
      lidDome.rotation.z = Math.PI / 2;
      lidDome.position.set(0, 0.08, 0.32);
      lidDome.castShadow = true;

      // Two dark end semi-circles placed on each end of the lid
      const endCapMat = new THREE.MeshStandardMaterial({
        color: '#26160C',
        roughness: 0.88,
        side: THREE.DoubleSide,
      });
      for (const sx of [-0.441, 0.441]) {
        const endPlate = new THREE.Mesh(
          new THREE.CircleGeometry(0.32, 18, 0, Math.PI),
          endCapMat
        );
        endPlate.name = sx < 0 ? 'Left_Lid_End' : 'Right_Lid_End';
        endPlate.rotation.y = sx < 0 ? -Math.PI / 2 : Math.PI / 2;
        endPlate.position.set(sx, 0.08, 0.32);
        endPlate.castShadow = true;
        lidPivot.add(endPlate);
      }

      for (const sx of [-0.29, 0.29]) {
        const lidStrap = new THREE.Mesh(
          new THREE.CylinderGeometry(0.335, 0.335, 0.082, 18, 1, false, 0, Math.PI),
          goldMat
        );
        lidStrap.name = sx < 0 ? 'Left_Lid_Strap' : 'Right_Lid_Strap';
        lidStrap.rotation.z = Math.PI / 2;
        lidStrap.position.set(sx, 0.08, 0.32);
        lidStrap.castShadow = true;
        lidPivot.add(lidStrap);
      }

      const topClasp = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.07), goldMat);
      topClasp.name = 'Top_Clasp';
      topClasp.position.set(0, 0.01, 0.65);
      topClasp.castShadow = true;

      lidPivot.add(lidRim, lidDome, topClasp);
      group.add(base, cavity, lockPlate, lidPivot);

      attachChestGoldenGlow(group, 0.72, 0.48, 0.46, lidPivot, false);
      break;
    }

    case 'key': {
      addShadow(0.35);
      const goldMat = new THREE.MeshStandardMaterial({
        color: '#FFD140',
        emissive: '#FF9F1C',
        emissiveIntensity: 0.25,
        roughness: 0.22,
        metalness: 0.9,
      });
      const holder = new THREE.Group();
      holder.position.y = 0.75;
      holder.userData.floatSpin = true;
      const bow = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.06, 10, 18), goldMat);
      bow.position.y = 0.26;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.52, 8), goldMat);
      shaft.position.y = -0.14;
      const tooth1 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.07, 0.06), goldMat);
      tooth1.position.set(0.1, -0.32, 0);
      const tooth2 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.07, 0.06), goldMat);
      tooth2.position.set(0.08, -0.2, 0);
      holder.add(bow, shaft, tooth1, tooth2);
      group.add(holder);
      break;
    }

    case 'door': {
      addShadow(0.95);
      if (entity.doorConfig) {
        group.add(buildModularDoorMesh(entity.doorConfig, Math.max(0.35, Math.min(3, entity.scale))));
        break;
      }
      const stoneMat = new THREE.MeshStandardMaterial({ color: '#7D828F', roughness: 0.85 });
      const woodMat = new THREE.MeshStandardMaterial({ color: '#7B4B2A', roughness: 0.75 });
      const ironMat = new THREE.MeshStandardMaterial({ color: '#3B3F46', roughness: 0.35, metalness: 0.8 });
      const pillarL = new THREE.Mesh(new THREE.BoxGeometry(0.34, 2.2, 0.45, 3, 6, 3), stoneMat);
      pillarL.position.set(-0.78, 1.1, 0);
      pillarL.castShadow = true;
      const pillarR = pillarL.clone();
      pillarR.position.x = 0.78;
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.36, 0.52, 6, 2, 2), stoneMat);
      lintel.position.y = 2.24;
      lintel.castShadow = true;
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(1.22, 1.98, 0.16, 4, 6, 2), woodMat);
      leaf.position.y = 0.99;
      leaf.userData.doorLeaf = true;
      const band = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.12, 0.2, 4, 1, 1), ironMat);
      band.position.y = 1.45;
      const lock = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.26, 0.24), new THREE.MeshStandardMaterial({ color: '#F2C230', metalness: 0.85, roughness: 0.25 }));
      lock.position.set(0.38, 0.96, 0);
      group.add(pillarL, pillarR, lintel, leaf, band, lock);
      break;
    }

    case 'trap': {
      const trapStyle = entity.trapStyle ?? 'ironSpikes';
      const trapMeta = DUNGEON_TRAP_STYLE_META[trapStyle];
      const baseMat = new THREE.MeshStandardMaterial({
        color: trapMeta.baseHex,
        roughness: 0.58,
        metalness: 0.6,
      });
      const hazardColor = entity.styleTint ?? trapMeta.hazardHex;
      const hazardMat = new THREE.MeshStandardMaterial({
        color: hazardColor,
        roughness: trapStyle === 'sawBlades' ? 0.25 : 0.35,
        metalness: trapStyle === 'cursedRunes' ? 0.2 : 0.78,
        ...(trapMeta.emissiveHex
          ? {
              emissive: entity.styleTint ?? trapMeta.emissiveHex,
              emissiveIntensity: 0.85,
            }
          : {}),
      });

      const plate = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.12, 1.24, 4, 2, 4), baseMat);
      plate.position.y = 0.06;
      plate.receiveShadow = true;
      group.add(plate);

      if (trapStyle === 'emberPlates') {
        const core = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.06, 0.86), hazardMat);
        core.position.y = 0.13;
        group.add(core);
        for (const ox of [-0.46, 0.46]) {
          for (const oz of [-0.46, 0.46]) {
            const stud = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.34, 6), baseMat);
            stud.position.set(ox, 0.25, oz);
            stud.castShadow = true;
            group.add(stud);
          }
        }
      } else if (trapStyle === 'cursedRunes') {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.055, 8, 20), hazardMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = 0.15;
        const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), hazardMat);
        crystal.position.y = 0.38;
        crystal.castShadow = true;
        crystal.userData.floatSpin = true;
        group.add(ring, crystal);
      } else if (trapStyle === 'sawBlades') {
        const slot = new THREE.Mesh(
          new THREE.BoxGeometry(1.06, 0.14, 0.16),
          new THREE.MeshStandardMaterial({ color: '#1B1E24', roughness: 0.8 })
        );
        slot.position.y = 0.08;
        const blade = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 12), hazardMat);
        blade.rotation.x = Math.PI / 2;
        blade.position.y = 0.26;
        blade.castShadow = true;
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.1, 8), baseMat);
        hub.rotation.x = Math.PI / 2;
        hub.position.y = 0.26;
        group.add(slot, blade, hub);
      } else if (trapStyle === 'laserTripwires') {
        // Twin high-tech pylons with glowing cyan laser beam across them
        for (const px of [-0.48, 0.48]) {
          const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.52, 8), baseMat);
          pylon.position.set(px, 0.26, 0);
          pylon.castShadow = true;
          const cap = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), hazardMat);
          cap.position.set(px, 0.54, 0);
          group.add(pylon, cap);
        }
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.96, 6), hazardMat);
        beam.rotation.z = Math.PI / 2;
        beam.position.set(0, 0.32, 0);
        group.add(beam);
      } else if (trapStyle === 'poisonDartPillars') {
        // Carved stone dart totem pillar with apertures
        const totem = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.72, 0.48), baseMat);
        totem.position.y = 0.42;
        totem.castShadow = true;
        const topNozzle = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.22, 6), hazardMat);
        topNozzle.position.y = 0.86;
        for (const oz of [-0.25, 0.25]) {
          const slit = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.04), hazardMat);
          slit.position.set(0, 0.42, oz);
          group.add(slit);
        }
        group.add(totem, topNozzle);
      } else if (trapStyle === 'fireGeysers') {
        // Volcanic vent cone with glowing magma core
        const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.48, 0.34, 10), baseMat);
        cone.position.y = 0.22;
        cone.castShadow = true;
        const magmaCore = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), hazardMat);
        magmaCore.position.y = 0.34;
        group.add(cone, magmaCore);
      } else if (trapStyle === 'frostSpikes') {
        // Cluster of sharp crystalline frost spikes
        const spikeOffsets: [number, number, number, number][] = [
          [0, 0, 0.65, 0.15],
          [-0.32, -0.32, 0.48, 0.11],
          [0.32, -0.32, 0.52, 0.12],
          [-0.32, 0.32, 0.55, 0.12],
          [0.32, 0.32, 0.46, 0.11],
        ];
        for (const [ox, oz, h, r] of spikeOffsets) {
          const spike = new THREE.Mesh(new THREE.ConeGeometry(r, h, 6), hazardMat);
          spike.position.set(ox, h * 0.5 + 0.08, oz);
          spike.castShadow = true;
          group.add(spike);
        }
      } else if (trapStyle === 'acidPuddles') {
        // Sunken basin with toxic bubbling acid vapor
        const basin = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.56, 0.06, 16), baseMat);
        basin.position.y = 0.09;
        const acidSurface = new THREE.Mesh(new THREE.CircleGeometry(0.48, 16), hazardMat);
        acidSurface.rotation.x = -Math.PI / 2;
        acidSurface.position.y = 0.13;
        for (const [bx, bz, br] of [[-0.18, 0.12, 0.09], [0.16, -0.14, 0.08], [0.05, 0.18, 0.06]] as const) {
          const bubble = new THREE.Mesh(new THREE.SphereGeometry(br, 8, 8), hazardMat);
          bubble.position.set(bx, 0.15 + br * 0.5, bz);
          group.add(bubble);
        }
        group.add(basin, acidSurface);
      } else if (trapStyle === 'whirlpoolVortex') {
        // Swirling water vortex with concentric abyssal rings
        const outerRing = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.045, 8, 20), hazardMat);
        outerRing.rotation.x = Math.PI / 2;
        outerRing.position.y = 0.12;
        const innerRing = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.035, 8, 16), hazardMat);
        innerRing.rotation.x = Math.PI / 2;
        innerRing.position.y = 0.09;
        const funnel = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.24, 10), baseMat);
        funnel.rotation.x = Math.PI;
        funnel.position.y = 0.18;
        group.add(outerRing, innerRing, funnel);
      } else {
        const offsets = [-0.32, 0.32];
        for (const ox of offsets) {
          for (const oz of offsets) {
            const spike = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.52, 8), hazardMat);
            spike.position.set(ox, 0.34, oz);
            spike.castShadow = true;
            group.add(spike);
          }
        }
      }
      break;
    }

    case 'spawner': {
      addShadow(0.65);
      const stoneMat = new THREE.MeshStandardMaterial({ color: '#443B54', roughness: 0.7 });
      const glowMat = new THREE.MeshStandardMaterial({ color: '#F2545B', emissive: '#F2545B', emissiveIntensity: 0.8, roughness: 0.2 });
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.72, 0.24, 8), stoneMat);
      base.position.y = 0.12;
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 0), glowMat);
      crystal.position.y = 0.92;
      crystal.userData.floatSpin = true;
      group.add(base, crystal);
      break;
    }

    case 'puzzle': {
      addShadow(0.62);
      const req = entity.puzzleRequires;
      if (req === 'skunkScent') {
        // Grumpy Briar Bramble with glowing mint-lime scent spore core
        const brambleMat = new THREE.MeshStandardMaterial({ color: '#3F4A2D', roughness: 0.88, flatShading: true });
        const thornMat = new THREE.MeshStandardMaterial({ color: '#6B2148', roughness: 0.7 });
        const sporeMat = new THREE.MeshStandardMaterial({
          color: '#A3E635',
          emissive: '#65A30D',
          emissiveIntensity: 0.9,
          roughness: 0.25,
        });
        for (let i = 0; i < 6; i++) {
          const ang = (i / 6) * Math.PI * 2;
          const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.36, 0), brambleMat);
          bush.position.set(Math.cos(ang) * 0.42, 0.3, Math.sin(ang) * 0.42);
          bush.castShadow = true;
          group.add(bush);
          const thorn = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.34, 5), thornMat);
          thorn.position.set(Math.cos(ang) * 0.56, 0.62, Math.sin(ang) * 0.56);
          thorn.rotation.set(Math.sin(ang) * 0.5, 0, -Math.cos(ang) * 0.5);
          group.add(thorn);
        }
        const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), sporeMat);
        core.position.y = 0.72;
        core.userData.floatSpin = true;
        core.userData.puzzleCore = true;
        group.add(core);
      } else if (req === 'porcupineQuills') {
        // Wooden gantry with hanging golden acorn bullseye latch
        const woodMat = new THREE.MeshStandardMaterial({ color: '#784828', roughness: 0.82 });
        const acornMat = new THREE.MeshStandardMaterial({ color: '#D97706', roughness: 0.45 });
        const capMat = new THREE.MeshStandardMaterial({ color: '#451A03', roughness: 0.8 });
        const targetMat = new THREE.MeshStandardMaterial({
          color: '#F59E0B',
          emissive: '#D97706',
          emissiveIntensity: 0.95,
          roughness: 0.25,
        });
        const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.35, 8), woodMat);
        postL.position.set(-0.65, 1.17, 0);
        postL.castShadow = true;
        const postR = postL.clone();
        postR.position.x = 0.65;
        const beam = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.14, 0.16), woodMat);
        beam.position.set(0, 2.28, 0);
        beam.castShadow = true;
        const targetGroup = new THREE.Group();
        targetGroup.position.set(0, 1.55, 0);
        targetGroup.userData.puzzleCore = true;
        const acornBody = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), acornMat);
        acornBody.scale.set(1, 1.25, 1);
        const acornCap = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52), capMat);
        acornCap.position.y = 0.08;
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.055, 8, 18), targetMat);
        ring.userData.floatSpin = true;
        targetGroup.add(acornBody, acornCap, ring);
        group.add(postL, postR, beam, targetGroup);
      } else if (req === 'moleSonar') {
        // Buried Truffle Mound with glowing teal-cyan acoustic beacon cap
        const dirtMat = new THREE.MeshStandardMaterial({ color: '#6B4E35', roughness: 0.92, flatShading: true });
        const truffleMat = new THREE.MeshStandardMaterial({
          color: '#38BDF8',
          emissive: '#0284C7',
          emissiveIntensity: 0.9,
          roughness: 0.25,
        });
        const mound = new THREE.Mesh(new THREE.SphereGeometry(0.76, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), dirtMat);
        mound.scale.set(1.1, 0.65, 1.1);
        mound.receiveShadow = true;
        mound.castShadow = true;
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.05, 8, 20), truffleMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = 0.08;
        ring.userData.puzzleCore = true;
        const gem = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), truffleMat);
        gem.position.y = 0.62;
        gem.userData.floatSpin = true;
        gem.userData.puzzleCore = true;
        group.add(mound, ring, gem);
      } else if (req === 'vultureSight') {
        // Sky-Lookout Totem with perched violet-gold sky lens
        const stoneMat = new THREE.MeshStandardMaterial({ color: '#585F70', roughness: 0.85, flatShading: true });
        const woodMat = new THREE.MeshStandardMaterial({ color: '#784828', roughness: 0.8 });
        const skyMat = new THREE.MeshStandardMaterial({
          color: '#C084FC',
          emissive: '#9333EA',
          emissiveIntensity: 1.0,
          roughness: 0.2,
        });
        const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.68, 0.34, 8), stoneMat);
        plinth.position.y = 0.17;
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 1.9, 8), woodMat);
        pillar.position.y = 1.25;
        pillar.castShadow = true;
        const perch = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.12, 0.14), woodMat);
        perch.position.y = 2.05;
        const lens = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), skyMat);
        lens.position.y = 2.45;
        lens.userData.floatSpin = true;
        lens.userData.puzzleCore = true;
        group.add(plinth, pillar, perch, lens);
      } else {
        const stoneMat = new THREE.MeshStandardMaterial({ color: '#6E7180', roughness: 0.8 });
        const glowMat = new THREE.MeshStandardMaterial({ color: '#9B5DE5', emissive: '#9B5DE5', emissiveIntensity: 0.65, roughness: 0.25 });
        const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.62, 0.18, 12), stoneMat);
        plinth.position.y = 0.09;
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.1, 12), glowMat);
        pad.position.y = 0.2;
        pad.userData.puzzleCore = true;
        group.add(plinth, pad);
      }
      break;
    }

    case 'platform': {
      const preset = entity.platformPreset ?? 'stoneLift';
      if (preset === 'bouncePad') {
        const baseMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.45, metalness: 0.72 });
        const coilMat = new THREE.MeshStandardMaterial({ color: '#94A3B8', roughness: 0.35, metalness: 0.85 });
        const padMat = new THREE.MeshStandardMaterial({
          color: entity.styleTint || '#F59E0B',
          emissive: '#F97316',
          emissiveIntensity: 0.35,
          roughness: 0.4,
        });
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.16, 20), baseMat);
        base.position.y = 0.08;
        const spring = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.09, 10, 20), coilMat);
        spring.rotation.x = Math.PI / 2;
        spring.position.y = 0.24;
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.86, 0.18, 22), padMat);
        pad.position.y = 0.36;
        pad.castShadow = true;
        pad.receiveShadow = true;
        group.add(base, spring, pad);
        break;
      }
      if (preset === 'sawWheel') {
        const hubMat = new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.4, metalness: 0.82 });
        const bladeMat = new THREE.MeshStandardMaterial({
          color: '#E2E8F0',
          emissive: '#EF4444',
          emissiveIntensity: 0.22,
          roughness: 0.25,
          metalness: 0.9,
        });
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.24, 16), hubMat);
        hub.position.y = 0.24;
        const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 0.08, 24), bladeMat);
        disc.position.y = 0.24;
        disc.castShadow = true;
        group.add(hub, disc);
        for (let i = 0; i < 8; i++) {
          const ang = (i / 8) * Math.PI * 2;
          const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.34, 4), bladeMat);
          tooth.position.set(Math.cos(ang) * 1.22, 0.24, Math.sin(ang) * 1.22);
          tooth.rotation.z = -Math.PI / 2;
          tooth.rotation.y = -ang;
          group.add(tooth);
        }
        break;
      }
      if (preset === 'jungleVine') {
        const logMat = new THREE.MeshStandardMaterial({ color: entity.styleTint || '#6D442B', roughness: 0.82 });
        const leafMat = new THREE.MeshStandardMaterial({ color: '#22C55E', roughness: 0.72 });
        const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 2.4, 10), logMat);
        branch.rotation.z = Math.PI / 2;
        branch.position.y = 0.22;
        branch.castShadow = true;
        branch.receiveShadow = true;
        const topLeaf1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42, 0), leafMat);
        topLeaf1.position.set(-0.95, 0.3, 0.12);
        topLeaf1.scale.set(1.2, 0.45, 0.9);
        const topLeaf2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.38, 0), leafMat);
        topLeaf2.position.set(0.95, 0.3, -0.1);
        topLeaf2.scale.set(1.2, 0.45, 0.9);
        group.add(branch, topLeaf1, topLeaf2);
        break;
      }
      if (preset === 'crumbleStone') {
        const stoneMat = new THREE.MeshStandardMaterial({ color: entity.styleTint || '#A89F91', roughness: 0.92, flatShading: true });
        const crackMat = new THREE.MeshStandardMaterial({ color: '#57534E', roughness: 0.95 });
        const deck = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.32, 1.8, 3, 2, 3), stoneMat);
        deck.position.y = 0.16;
        deck.castShadow = true;
        deck.receiveShadow = true;
        const seam = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.06, 0.12), crackMat);
        seam.position.set(0, 0.31, 0.1);
        seam.rotation.y = 0.35;
        group.add(deck, seam);
        break;
      }
      const stoneMat = new THREE.MeshStandardMaterial({
        color: entity.styleTint || (preset === 'swingingBridge' ? '#9C6B3F' : preset === 'spinningDisc' ? '#5E6885' : '#8A93A2'),
        roughness: 0.72,
      });
      const trimMat = new THREE.MeshStandardMaterial({ color: '#6C4CF1', emissive: '#6C4CF1', emissiveIntensity: 0.35, roughness: 0.35 });
      const isDisc = preset === 'spinningDisc';
      const isBridge = preset === 'swingingBridge';
      const deck = new THREE.Mesh(
        isDisc
          ? new THREE.CylinderGeometry(1.1, 1.0, 0.3, 24, 2)
          : new THREE.BoxGeometry(isBridge ? 2.5 : 2.0, 0.3, isBridge ? 1.5 : 2.0, 6, 2, 6),
        stoneMat
      );
      deck.position.y = 0.15;
      deck.castShadow = true;
      deck.receiveShadow = true;
      const rim = new THREE.Mesh(
        isDisc
          ? new THREE.TorusGeometry(1.06, 0.06, 8, 24)
          : new THREE.BoxGeometry(isBridge ? 2.54 : 2.04, 0.08, isBridge ? 1.54 : 2.04, 6, 1, 6),
        trimMat
      );
      if (isDisc) rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.24;
      group.add(deck, rim);
      break;
    }

    case 'prop': {
      const rpgCustom = buildRpgCustomPropOrBuildingMesh(entity);
      if (rpgCustom) {
        if (!rpgCustom.userData.walkInBuilding && !isRopeBridgeEntity(entity)) {
          addShadow(0.75);
        }
        group.add(rpgCustom);
        Object.assign(group.userData, rpgCustom.userData);
        break;
      }
      const preset = resolvePropPreset(entity.name, entity.propPreset);
      if (preset) {
        group.add(buildPropPresetMesh(preset));
        break;
      }
      addShadow(0.45);
      const lowerName = entity.name.toLowerCase();
      const propStyle = entity.propStyle;
      const woodMat = new THREE.MeshStandardMaterial({
        color: entity.styleTint ?? '#9E6234',
        roughness: 0.75,
      });
      const ironMat = new THREE.MeshStandardMaterial({ color: '#424752', roughness: 0.35, metalness: 0.8 });
      const isCrate = lowerName.includes('crate');
      const isThrone = lowerName.includes('throne');

      if (isThrone) {
        const goldMat = new THREE.MeshStandardMaterial({ color: '#F2C230', roughness: 0.3, metalness: 0.8 });
        const seat = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.48, 0.8, 4, 2, 4), goldMat);
        seat.position.y = 0.24;
        const back = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.3, 0.22, 4, 5, 2), goldMat);
        back.position.set(0, 0.88, -0.29);
        const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.12, 0.62, 3, 1, 3), new THREE.MeshStandardMaterial({ color: '#B8293D', roughness: 0.8 }));
        cushion.position.y = 0.52;
        group.add(seat, back, cushion);
      } else if (propStyle === 'arcaneBraziers') {
        const plinthMat = new THREE.MeshStandardMaterial({ color: '#394152', roughness: 0.75 });
        const bronzeMat = new THREE.MeshStandardMaterial({ color: '#A17434', roughness: 0.35, metalness: 0.75 });
        const glowColor = entity.styleTint ?? (lowerName.includes('brazier') ? '#FF7A2F' : '#38BDF8');
        const glowMat = new THREE.MeshStandardMaterial({
          color: glowColor,
          emissive: glowColor,
          emissiveIntensity: 0.9,
          roughness: 0.2,
        });
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.44, 0.52, 8), plinthMat);
        base.position.y = 0.26;
        base.castShadow = true;
        const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.28, 0.26, 10), bronzeMat);
        bowl.position.y = 0.64;
        bowl.castShadow = true;
        const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), glowMat);
        orb.position.y = 0.96;
        orb.userData.floatSpin = true;
        group.add(base, bowl, orb);
      } else if (propStyle === 'boneRelics') {
        const slabMat = new THREE.MeshStandardMaterial({ color: '#3D434F', roughness: 0.82 });
        const boneMat = new THREE.MeshStandardMaterial({
          color: entity.styleTint ?? '#E6DFCE',
          roughness: 0.65,
        });
        const accentMat = new THREE.MeshStandardMaterial({ color: '#8C6239', roughness: 0.5, metalness: 0.45 });
        const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.48, 0.76, 4, 3, 4), slabMat);
        plinth.position.y = 0.24;
        plinth.castShadow = true;
        const skull = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 1), boneMat);
        skull.position.y = 0.68;
        skull.castShadow = true;
        const band = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.04, 6, 14), accentMat);
        band.rotation.x = Math.PI / 2;
        band.position.y = 0.5;
        group.add(plinth, band, skull);
      } else if (propStyle === 'gildedUrns') {
        const slateMat = new THREE.MeshStandardMaterial({ color: '#313746', roughness: 0.7 });
        const goldMat = new THREE.MeshStandardMaterial({
          color: entity.styleTint ?? '#EAB308',
          roughness: 0.28,
          metalness: 0.85,
        });
        const ceramicMat = new THREE.MeshStandardMaterial({ color: '#5D4E6D', roughness: 0.45, metalness: 0.2 });
        const ped = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.34, 0.68, 4, 2, 4), slateMat);
        ped.position.y = 0.17;
        ped.castShadow = true;
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.2, 0.56, 12), ceramicMat);
        body.position.y = 0.62;
        body.castShadow = true;
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.045, 8, 16), goldMat);
        rim.rotation.x = Math.PI / 2;
        rim.position.y = 0.88;
        const bellyBand = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.035, 6, 16), goldMat);
        bellyBand.rotation.x = Math.PI / 2;
        bellyBand.position.y = 0.62;
        group.add(ped, body, rim, bellyBand);
      } else if (isCrate) {
        const box = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.84, 0.84, 4, 4, 4), woodMat);
        box.position.y = 0.42;
        box.castShadow = true;
        const brace = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.12, 0.88, 4, 2, 4), ironMat);
        brace.position.y = 0.42;
        group.add(box, brace);
      } else {
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.34, 0.82, 12), woodMat);
        barrel.position.y = 0.41;
        barrel.castShadow = true;
        const hoop1 = new THREE.Mesh(new THREE.TorusGeometry(0.365, 0.03, 6, 16), ironMat);
        hoop1.rotation.x = Math.PI / 2;
        hoop1.position.y = 0.2;
        const hoop2 = hoop1.clone();
        hoop2.position.y = 0.62;
        group.add(barrel, hoop1, hoop2);
      }
      break;
    }

    case 'scenery': {
      addShadow(0.85);
      const atlas = getTerrainTextureAtlas();
      const trunkMat = new THREE.MeshStandardMaterial({
        color: '#FFFFFF',
        map: atlas.pineBark,
        bumpMap: atlas.pineBarkBump,
        bumpScale: 0.14,
        roughness: 0.9,
      });
      const leafMat = new THREE.MeshStandardMaterial({
        color: '#52A441',
        map: atlas.pineLeaves,
        bumpMap: atlas.pineLeavesBump,
        bumpScale: 0.12,
        roughness: 0.82,
      });
      const trunkGeo = createOrganicTrunkGeometry({
        rTop: 0.11,
        rBottom: 0.27,
        height: 3.65,
        yOffset: -0.1,
        radialSegs: 12,
        heightSegs: 6,
        rootFlare: 0.34,
      });
      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.castShadow = true;
      trunk.receiveShadow = true;
      const crown1 = new THREE.Mesh(createDetailedPineTierGeometry(1.12, 1.12, 11, 1), leafMat);
      crown1.position.y = 3.55;
      crown1.castShadow = true;
      const crown2 = new THREE.Mesh(createDetailedPineTierGeometry(0.92, 1.02, 10, 2), leafMat);
      crown2.position.y = 4.15;
      crown2.rotation.y = 0.38;
      crown2.castShadow = true;
      const crown3 = new THREE.Mesh(createDetailedPineTierGeometry(0.7, 0.92, 9, 3), leafMat);
      crown3.position.y = 4.68;
      crown3.rotation.y = 0.72;
      crown3.castShadow = true;
      const crown4 = new THREE.Mesh(createDetailedPineTierGeometry(0.45, 0.78, 7, 4), leafMat);
      crown4.position.y = 5.15;
      crown4.castShadow = true;
      group.add(trunk, crown1, crown2, crown3, crown4);
      break;
    }

    case 'sign': {
      if (resolvePropPreset(entity.name, entity.propPreset) === 'signpost') {
        group.add(buildPropPresetMesh('signpost'));
        break;
      }
      addShadow(0.35);
      const woodMat = new THREE.MeshStandardMaterial({ color: '#9C6838', roughness: 0.8 });
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.9, 10, 4), woodMat);
      post.position.y = 0.45;
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.52, 0.1, 6, 4, 2), woodMat);
      board.position.y = 0.96;
      board.castShadow = true;
      group.add(post, board);
      break;
    }

    case 'light': {
      if (resolvePropPreset(entity.name, entity.propPreset) === 'campfire') {
        group.add(buildPropPresetMesh('campfire'));
        break;
      }
      addShadow(0.3);
      const isVolumetricLantern =
        entity.notes?.toLowerCase().includes('volumetric') ||
        entity.name.toLowerCase().includes('lantern') ||
        entity.notes?.toLowerCase().includes('rpg');
      const woodMat = new THREE.MeshStandardMaterial({ color: '#5A3D24', roughness: 0.85 });
      const ironMat = new THREE.MeshStandardMaterial({ color: '#2F3540', metalness: 0.78, roughness: 0.35 });
      const glowHex = entity.styleTint ?? '#FFAE34';
      const flameMat = new THREE.MeshStandardMaterial({
        color: glowHex,
        emissive: glowHex,
        emissiveIntensity: 1.65,
        roughness: 0.18,
      });

      if (isVolumetricLantern) {
        const stoneBase = new THREE.Mesh(
          new THREE.CylinderGeometry(0.22, 0.3, 0.38, 7),
          new THREE.MeshStandardMaterial({ color: '#61666F', roughness: 0.9 })
        );
        stoneBase.position.y = 0.19;
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.08, 1.55, 7), woodMat);
        post.position.y = 0.96;
        post.castShadow = true;
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 0.06), woodMat);
        arm.position.set(0.18, 1.68, 0);
        const lanternCage = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.28, 6), ironMat);
        lanternCage.position.set(0.36, 1.46, 0);
        const lanternCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.095, 1), flameMat);
        lanternCore.position.set(0.36, 1.46, 0);

        // Soft volumetric Fresnel light mist, lantern halo & radial feathered ground pool
        const lanternHalo = createStylizedLanternHaloMesh(0.48, false);
        lanternHalo.position.set(0.36, 1.46, 0);

        const volumetricPool = createSoftVolumetricLightPoolMesh(0.2, 1.4, 2.25, false);
        volumetricPool.position.set(0.36, 0.42, 0);

        const groundGlow = createSoftGroundLightPoolMesh(1.48);
        groundGlow.position.set(0.36, 0.03, 0);

        const ptLight = new THREE.PointLight(glowHex, 1.4, 9.5, 1.8);
        ptLight.position.set(0.36, 1.42, 0);

        group.add(stoneBase, post, arm, lanternCage, lanternCore, lanternHalo, volumetricPool, groundGlow, ptLight);
        break;
      }

      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 1.25, 8), woodMat);
      pole.position.y = 0.62;
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.1, 0.16, 8), ironMat);
      bowl.position.y = 1.28;
      const flame = buildStylizedFireAssembly({
        variant: 'torch',
        width: 0.34,
        height: 0.48,
        glowRadius: 0.34,
        includeSideLicks: false,
      });
      flame.position.y = 1.32;
      group.add(pole, bowl, flame);
      break;
    }

    case 'fxEmitter': {
      const fxFallback = buildFxEmitterFallbackGroup(entity.id, entity.fxEmitter);
      group.add(fxFallback);
      break;
    }

    case 'checkpoint': {
      const cpPreset = resolvePropPreset(entity.name, entity.propPreset);
      if (cpPreset === 'checkpointArch' || cpPreset === 'savePlinth') {
        group.add(buildPropPresetMesh(cpPreset));
        break;
      }
      addShadow(0.4);
      const poleMat = new THREE.MeshStandardMaterial({ color: '#E2E4EA', metalness: 0.7, roughness: 0.3 });
      const flagMat = new THREE.MeshStandardMaterial({ color: '#22B573', emissive: '#22B573', emissiveIntensity: 0.25, roughness: 0.55 });
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.16, 12), poleMat);
      base.position.y = 0.08;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.8, 8), poleMat);
      pole.position.y = 0.95;
      const flag = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.42, 0.05), flagMat);
      flag.position.set(0.34, 1.56, 0);
      group.add(base, pole, flag);
      break;
    }

    case 'portal': {
      addShadow(1.6);
      const stoneLightMat = new THREE.MeshStandardMaterial({
        color: '#8C94A6',
        roughness: 0.84,
        metalness: 0.04,
        flatShading: true,
      });
      const stoneDarkMat = new THREE.MeshStandardMaterial({
        color: '#535B6E',
        roughness: 0.86,
        metalness: 0.06,
        flatShading: true,
      });
      const runeMat = new THREE.MeshStandardMaterial({
        color: '#7CE8FF',
        emissive: '#38BDF8',
        emissiveIntensity: 1.85,
        roughness: 0.2,
      });
      const vortexMat = new THREE.MeshStandardMaterial({
        color: '#6CE5FF',
        emissive: '#2563EB',
        emissiveIntensity: 1.55,
        transparent: true,
        opacity: 0.86,
        roughness: 0.12,
        side: THREE.DoubleSide,
      });

      // Stepped faceted octagonal altar dais
      const step1 = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.95, 0.22, 8), stoneLightMat);
      step1.position.y = 0.11;
      step1.receiveShadow = true;
      step1.castShadow = true;
      const step2 = new THREE.Mesh(new THREE.CylinderGeometry(1.38, 1.54, 0.2, 8), stoneLightMat);
      step2.position.y = 0.31;
      step2.receiveShadow = true;
      const step3 = new THREE.Mesh(new THREE.CylinderGeometry(1.06, 1.18, 0.18, 8), stoneLightMat);
      step3.position.y = 0.48;
      group.add(step1, step2, step3);

      // Left & right carved stone archway columns + 5 segmented arch voussoir blocks
      const colGeo = new THREE.BoxGeometry(0.46, 1.65, 0.56);
      const pillarL = new THREE.Mesh(colGeo, stoneLightMat);
      pillarL.position.set(-0.92, 1.28, 0);
      pillarL.castShadow = true;
      const pillarR = new THREE.Mesh(colGeo, stoneLightMat);
      pillarR.position.set(0.92, 1.28, 0);
      pillarR.castShadow = true;
      group.add(pillarL, pillarR);

      for (let i = 0; i < 5; i++) {
        const theta = Math.PI * 0.14 + (i / 4) * Math.PI * 0.72;
        const archBlock = new THREE.Mesh(
          new THREE.BoxGeometry(0.56, 0.42, 0.58),
          i === 2 ? stoneDarkMat : stoneLightMat
        );
        archBlock.position.set(-Math.cos(theta) * 0.92, 2.08 + Math.sin(theta) * 0.86, 0);
        archBlock.rotation.z = theta - Math.PI / 2;
        archBlock.castShadow = true;
        group.add(archBlock);
      }

      // Glowing arcane vortex plane + inner radiant core
      const vortex = new THREE.Mesh(new THREE.CircleGeometry(0.84, 8), vortexMat);
      vortex.position.set(0, 1.72, 0);
      vortex.userData.floatSpin = true;
      const core = new THREE.Mesh(
        new THREE.CircleGeometry(0.42, 12),
        new THREE.MeshBasicMaterial({ color: '#E0F7FF', transparent: true, opacity: 0.92, side: THREE.DoubleSide })
      );
      core.position.set(0, 1.72, 0.02);
      group.add(vortex, core);

      // Flanking tapered dark-slate Rune Monolith stones with glowing cyan rune crystals
      for (const [mx, mz, myRot] of [
        [-2.25, 0.55, 0.38],
        [2.25, 0.45, -0.42],
      ]) {
        const mono = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.4, 1.55, 5), stoneDarkMat);
        mono.position.set(mx, 0.74, mz);
        mono.rotation.y = myRot;
        mono.castShadow = true;
        const glyph = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), runeMat);
        glyph.scale.set(0.9, 1.45, 0.55);
        glyph.position.set(mx + Math.sin(myRot) * 0.24, 0.95, mz + Math.cos(myRot) * 0.24);
        glyph.rotation.y = myRot;
        group.add(mono, glyph);
      }
      break;
    }

    case 'pickup': {
      addShadow(0.38);
      const itemDef = entity.pickupItemId
        ? DefaultInventoryItems.find((i) => i.id === entity.pickupItemId)
        : undefined;
      let meshKind: PickupMeshKind = itemDef?.meshKind ?? 'gem';
      let colorHex = itemDef?.colorHex ?? '#22B573';
      if (!itemDef) {
        const lower = entity.name.toLowerCase();
        if (lower.includes('axe')) {
          meshKind = 'axe';
          colorHex = '#D97706';
        } else if (lower.includes('fish') || lower.includes('pole') || lower.includes('rod')) {
          meshKind = lower.includes('pole') || lower.includes('rod') ? 'fishingPole' : 'fish';
          colorHex = '#38BDF8';
        } else if (lower.includes('log') || lower.includes('wood')) {
          meshKind = 'woodLog';
          colorHex = '#92400E';
        } else if (lower.includes('berry') || lower.includes('berries')) {
          meshKind = 'berries';
          colorHex = '#E11D48';
        } else if (lower.includes('herb')) {
          meshKind = 'herbs';
          colorHex = '#22C55E';
        } else if (lower.includes('hat') || lower.includes('crown')) {
          meshKind = 'hat';
          colorHex = '#B45309';
        } else if (lower.includes('cloak') || lower.includes('cape')) {
          meshKind = 'cloak';
          colorHex = '#15803D';
        } else if (lower.includes('torch')) {
          meshKind = 'torch';
          colorHex = '#F97316';
        } else if (lower.includes('potion') || lower.includes('tonic') || lower.includes('brew')) {
          meshKind = 'potion';
          colorHex = '#F43F5E';
        } else if (lower.includes('bacon')) {
          meshKind = 'baconPlate';
          colorHex = '#DC4C3E';
        } else if (lower.includes('burger') || lower.includes('cheeseburger')) {
          meshKind = 'cheeseburger';
          colorHex = '#D97706';
        } else if (lower.includes('egg')) {
          meshKind = 'eggs';
          colorHex = '#FDE68A';
        }
      }
      group.add(buildPickupItemMesh(meshKind, colorHex));
      break;
    }

    default: {
      addShadow(0.45);
      const mat = new THREE.MeshStandardMaterial({ color: '#22B573', roughness: 0.45 });
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.35, 0), mat);
      gem.position.y = 0.65;
      gem.userData.floatSpin = true;
      group.add(gem);
      break;
    }
  }

  group.rotation.y = (entity.rotation * Math.PI) / 180;
  group.scale.setScalar(Math.max(0.25, Math.min(3.5, entity.scale)));
  return group;
}

export function buildPortalMarker(): THREE.Group {
  return buildEntityMesh({
    id: 'level-portal',
    kind: 'portal',
    name: 'Portal',
    position: { x: 0.88, y: 0.24 },
    rotation: 0,
    scale: 1,
    isBoss: false,
    brain: '',
    health: 1,
    speed: 0,
    damage: 0,
    loot: '',
    puzzleType: '',
    dialogue: '',
    platformPreset: 'stoneLift',
    platformMotion: 'slide',
    platformSpeed: 1,
    platformWait: 1,
    platformRunning: true,
    conversation: [],
    notes: '',
    cards: [],
  });
}


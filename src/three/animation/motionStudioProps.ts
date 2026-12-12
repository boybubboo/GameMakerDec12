import * as THREE from 'three';
import type {
  CustomAssetMeta,
  CustomClipSlot,
  GameProject,
  VisualStyleId,
} from '../../types/maker';
import { getProjectInventoryItems } from '../../data/registries';
import { applyBotwStyleToObject } from '../rendering/botwStyleUtils';
import { getCachedAssetSync, loadCustomAssetToCache } from '../rendering/gltfAssetManager';
import {
  applyPropGripTransformToPivot,
  applyStudioInventoryAttachment,
  buildNormalizedCustomAssetPropMesh,
  disposeAttachedGroup,
  resolveAttachmentBone,
} from '../characters/heroEquipmentAttachments';
import type { ObjectAttachBodyPart, PropGripTransform } from '../../types/maker';
import { buildProceduralNpcRig, type HeroRig } from '../procedural/creaturesAndHero';
import {
  buildLeapingFishMesh,
  buildPickupItemMesh,
} from '../procedural/propsAndPickups';
import { createWarmDrinkCupMesh } from '../procedural/warmDrinkCup';
import { getTerrainTextureAtlas } from '../rendering/proceduralTextures';
import { buildSculptedRockGeometry, getOrCreateRockPatternTexture } from '../world/rockBuilder';
import {
  createFlutedStumpGeometry,
  createOrganicTrunkGeometry,
  createSculptedCanopyLobeGeometry,
} from '../foliage/treeGeometry';
import { buildStudioRidingHorseMesh } from '../procedural/rpgBuildings';
import type { StudioActorRuntime } from './universalMotionAdapter';

export type StudioHeldObjectId =
  | 'none'
  | 'axe'
  | 'shovel'
  | 'rake'
  | 'hoe'
  | 'broom'
  | 'wateringCan'
  | 'sword'
  | 'bowAndArrow'
  | 'shield'
  | 'torch'
  | 'fishingPole'
  | 'iceSkates'
  | 'mug'
  | 'warmDrinkCup'
  | 'fruit'
  | 'fish'
  | 'snowball'
  | 'firewoodBundle'
  | 'rock'
  | 'boulder'
  | 'heavyCrate';

export type StudioInteractedObjectId =
  | 'none'
  | 'standInCharacter'
  | 'choppingLog'
  | 'stump'
  | 'firewoodPile'
  | 'fruitTree'
  | 'gardenPatch'
  | 'earthMound'
  | 'leapingFish'
  | 'lever'
  | 'rope'
  | 'ladder'
  | 'vine'
  | 'stairs'
  | 'pushBlock'
  | 'bed'
  | 'heavyCrate'
  | 'boulder'
  | 'rock'
  | 'ridingHorse';

export const STUDIO_HELD_OBJECT_OPTIONS: { id: StudioHeldObjectId; label: string }[] = [
  { id: 'none', label: 'None (Empty)' },
  { id: 'axe', label: 'Woodcutter Axe' },
  { id: 'shovel', label: 'Digging Shovel' },
  { id: 'rake', label: 'Garden Rake' },
  { id: 'hoe', label: 'Field Hoe' },
  { id: 'broom', label: 'Sweeping Broom' },
  { id: 'wateringCan', label: 'Watering Can' },
  { id: 'sword', label: 'Iron Sword' },
  { id: 'bowAndArrow', label: 'Bow & Arrow' },
  { id: 'shield', label: 'Hero Shield (Offhand)' },
  { id: 'torch', label: 'Lit Torch' },
  { id: 'fishingPole', label: 'Fishing Pole & Catch' },
  { id: 'iceSkates', label: 'Ice Skates (Both Feet)' },
  { id: 'mug', label: 'Ceramic Mug' },
  { id: 'warmDrinkCup', label: 'Warm Drink Cup' },
  { id: 'fruit', label: 'Ripe Fruit' },
  { id: 'fish', label: 'Caught Fish' },
  { id: 'snowball', label: 'Packed Snowball' },
  { id: 'firewoodBundle', label: 'Firewood Bundle' },
  { id: 'rock', label: 'Thrown Rock (1-Hand)' },
  { id: 'boulder', label: 'Boulder (2-Hand)' },
  { id: 'heavyCrate', label: 'Heavy Crate (2-Hand)' },
];

export const STUDIO_INTERACTED_OBJECT_OPTIONS: {
  id: StudioInteractedObjectId;
  label: string;
}[] = [
  { id: 'none', label: 'None (Open Stage)' },
  { id: 'standInCharacter', label: 'Stand-In Character' },
  { id: 'choppingLog', label: 'Chopping Log' },
  { id: 'lever', label: 'Pull Lever' },
  { id: 'rope', label: 'Pull Rope' },
  { id: 'bed', label: 'Timber Bed' },
  { id: 'heavyCrate', label: 'Heavy Crate' },
  { id: 'boulder', label: 'Heavy Boulder' },
  { id: 'rock', label: 'Ground Rock' },
  { id: 'ladder', label: 'Climbing Ladder' },
  { id: 'vine', label: 'Climbing Vine' },
  { id: 'stairs', label: 'Flight of Stairs' },
  { id: 'pushBlock', label: 'Push Stone Block' },
  { id: 'earthMound', label: 'Dig Earth Mound' },
  { id: 'stump', label: 'Sitting Stump' },
  { id: 'firewoodPile', label: 'Firewood Pile' },
  { id: 'fruitTree', label: 'Fruit Tree' },
  { id: 'gardenPatch', label: 'Garden Patch' },
  { id: 'leapingFish', label: 'Water & Leaping Fish' },
  { id: 'ridingHorse', label: 'Riding Horse (Saddle)' },
];

export function getRecommendedPropsForSlot(slot: CustomClipSlot): {
  heldObjectId: StudioHeldObjectId;
  interactedObjectId: StudioInteractedObjectId;
} {
  switch (slot) {
    case 'chopWood':
      return { heldObjectId: 'axe', interactedObjectId: 'choppingLog' };
    case 'swing':
      return { heldObjectId: 'axe', interactedObjectId: 'fruitTree' };
    case 'pull':
      return { heldObjectId: 'none', interactedObjectId: 'lever' };
    case 'push':
      return { heldObjectId: 'none', interactedObjectId: 'pushBlock' };
    case 'sleep':
      return { heldObjectId: 'none', interactedObjectId: 'bed' };
    case 'lift':
      return { heldObjectId: 'heavyCrate', interactedObjectId: 'none' };
    case 'throw':
      return { heldObjectId: 'rock', interactedObjectId: 'none' };
    case 'climbVertical':
      return { heldObjectId: 'none', interactedObjectId: 'ladder' };
    case 'climbStairs':
      return { heldObjectId: 'none', interactedObjectId: 'stairs' };
    case 'dig':
      return { heldObjectId: 'shovel', interactedObjectId: 'earthMound' };
    case 'hug':
    case 'punch':
    case 'kick':
    case 'wave':
    case 'talk':
    case 'greetBow':
    case 'laugh':
    case 'listenNod':
    case 'knockdown':
    case 'hurt':
      return { heldObjectId: 'none', interactedObjectId: 'standInCharacter' };
    case 'attack':
    case 'stab':
      return { heldObjectId: 'sword', interactedObjectId: 'standInCharacter' };
    case 'block':
    case 'parry':
      return { heldObjectId: 'shield', interactedObjectId: 'standInCharacter' };
    case 'eat':
      return { heldObjectId: 'fruit', interactedObjectId: 'none' };
    case 'rake':
      return { heldObjectId: 'rake', interactedObjectId: 'gardenPatch' };
    case 'hoe':
      return { heldObjectId: 'hoe', interactedObjectId: 'gardenPatch' };
    case 'sweep':
      return { heldObjectId: 'broom', interactedObjectId: 'none' };
    case 'waterGarden':
      return { heldObjectId: 'wateringCan', interactedObjectId: 'gardenPatch' };
    case 'drink':
      return { heldObjectId: 'mug', interactedObjectId: 'none' };
    case 'sit':
    case 'sitObserve':
    case 'sitNodOff':
    case 'bask':
      return { heldObjectId: 'none', interactedObjectId: 'stump' };
    case 'gatherWood':
      return { heldObjectId: 'firewoodBundle', interactedObjectId: 'firewoodPile' };
    case 'throwSnowball':
      return { heldObjectId: 'snowball', interactedObjectId: 'none' };
    case 'pickFruit':
      return { heldObjectId: 'fruit', interactedObjectId: 'fruitTree' };
    case 'iceSkate':
      return { heldObjectId: 'iceSkates', interactedObjectId: 'none' };
    case 'bowPull':
      return { heldObjectId: 'bowAndArrow', interactedObjectId: 'none' };
    case 'fishing':
    case 'fishingCast':
    case 'fishingBite':
    case 'fishingReel':
      return { heldObjectId: 'fishingPole', interactedObjectId: 'leapingFish' };
    case 'forage':
      return { heldObjectId: 'fruit', interactedObjectId: 'gardenPatch' };
    case 'hold':
      return { heldObjectId: 'torch', interactedObjectId: 'none' };
    case 'rideHorse':
      return { heldObjectId: 'none', interactedObjectId: 'ridingHorse' };
    default:
      return { heldObjectId: 'none', interactedObjectId: 'none' };
  }
}

function enableShadows(root: THREE.Object3D, cast = true, receive = true) {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = cast;
      mesh.receiveShadow = receive;
    }
  });
}

function makeWoodMat(color = '#8A522D', roughness = 0.82) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.04 });
}

function makeDarkWoodMat(color = '#59331B', roughness = 0.88) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.03 });
}

function makeIronMat(color = '#4B5563', roughness = 0.36, metalness = 0.78) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function makeSteelMat(color = '#D1DAE6', roughness = 0.22, metalness = 0.88) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

// ==================== HELD OBJECT BUILDERS ====================

function buildAxeProp(): THREE.Group {
  const g = new THREE.Group();
  const handle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.028, 0.76, 8),
    makeWoodMat('#8B5630')
  );
  handle.rotation.x = Math.PI / 2;
  handle.position.set(0, 0, 0.24);

  const gripWrap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.029, 0.029, 0.2, 8),
    makeDarkWoodMat('#422719', 0.9)
  );
  gripWrap.rotation.x = Math.PI / 2;
  gripWrap.position.set(0, 0, 0);

  // Orient cutting blade along -X (forward along knuckles / chop arc in RightHandGripPocket space)
  const headGroup = new THREE.Group();
  headGroup.rotation.z = -Math.PI / 2;

  const collar = new THREE.Mesh(
    new THREE.BoxGeometry(0.064, 0.088, 0.12),
    makeIronMat('#64748B', 0.36, 0.82)
  );
  collar.position.set(0, 0.012, 0.55);

  const cheek = new THREE.Mesh(
    new THREE.BoxGeometry(0.048, 0.22, 0.18),
    makeIronMat('#94A3B8', 0.3, 0.85)
  );
  cheek.position.set(0, -0.075, 0.58);

  const edge = new THREE.Mesh(
    new THREE.CylinderGeometry(0.014, 0.014, 0.23, 4),
    makeSteelMat('#F1F5F9', 0.16, 0.94)
  );
  edge.rotation.x = Math.PI / 2;
  edge.position.set(0, -0.175, 0.59);

  headGroup.add(collar, cheek, edge);
  g.add(handle, gripWrap, headGroup);
  enableShadows(g, true, false);
  return g;
}

function buildShovelProp(): THREE.Group {
  const g = new THREE.Group();
  g.userData.twoHandPoleTool = true;
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02, 0.023, 1.12, 8),
    makeWoodMat('#9E6B40')
  );
  shaft.rotation.x = Math.PI / 2;
  shaft.position.set(0, 0, 0.36);

  const handleBar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.018, 0.018, 0.15, 8),
    makeDarkWoodMat('#5B371E')
  );
  handleBar.rotation.z = Math.PI / 2;
  handleBar.position.set(0, 0, -0.2);

  const ferrule = new THREE.Mesh(
    new THREE.CylinderGeometry(0.028, 0.024, 0.14, 8),
    makeIronMat('#525E70', 0.35, 0.8)
  );
  ferrule.rotation.x = Math.PI / 2;
  ferrule.position.set(0, 0, 0.92);

  const bladeMat = makeSteelMat('#9CA8B8', 0.32, 0.85);
  const spade = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.022, 0.24), bladeMat);
  spade.position.set(0, -0.01, 1.08);
  spade.rotation.x = 0.14;

  const spadeTip = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.12, 4), bladeMat);
  spadeTip.rotation.x = Math.PI / 2 + 0.14;
  spadeTip.rotation.y = Math.PI / 4;
  spadeTip.scale.set(1.2, 1, 0.2);
  spadeTip.position.set(0, -0.026, 1.22);

  g.add(shaft, handleBar, ferrule, spade, spadeTip);
  enableShadows(g, true, false);
  return g;
}

function buildRakeProp(): THREE.Group {
  const g = new THREE.Group();
  g.userData.twoHandPoleTool = true;
  // Butt extends ~24cm above upper right hand; shaft passes through lower left hand down to ground (~1.16m)
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.019, 0.022, 1.38, 8),
    makeWoodMat('#A67346')
  );
  shaft.rotation.x = Math.PI / 2;
  shaft.position.set(0, 0, 0.45);

  const buttCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.021, 0.06, 8),
    makeDarkWoodMat('#54341F')
  );
  buttCap.rotation.x = Math.PI / 2;
  buttCap.position.set(0, 0, -0.24);

  const headMat = makeIronMat('#64748B', 0.38, 0.78);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.032, 0.12, 8), headMat);
  neck.rotation.x = Math.PI / 2;
  neck.position.set(0, 0, 1.1);

  const crossBar = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.034, 0.042), headMat);
  crossBar.position.set(0, -0.01, 1.16);
  g.add(shaft, buttCap, neck, crossBar);

  for (let i = -3; i <= 3; i++) {
    const tine = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.14, 5), headMat);
    tine.rotation.x = Math.PI;
    tine.position.set(i * 0.064, -0.08, 1.16);
    g.add(tine);
  }
  enableShadows(g, true, false);
  return g;
}

function buildHoeProp(): THREE.Group {
  const g = new THREE.Group();
  g.userData.twoHandPoleTool = true;
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02, 0.022, 1.34, 8),
    makeWoodMat('#936037')
  );
  shaft.rotation.x = Math.PI / 2;
  shaft.position.set(0, 0, 0.45);

  const collar = new THREE.Mesh(
    new THREE.BoxGeometry(0.064, 0.064, 0.09),
    makeIronMat('#475569', 0.4, 0.8)
  );
  collar.position.set(0, 0, 1.1);

  const blade = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.22, 0.026),
    makeSteelMat('#B6C2D1', 0.28, 0.88)
  );
  blade.position.set(0, -0.1, 1.14);
  blade.rotation.x = -0.18;

  g.add(shaft, collar, blade);
  enableShadows(g, true, false);
  return g;
}

function buildBroomProp(): THREE.Group {
  const g = new THREE.Group();
  g.userData.twoHandPoleTool = true;
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.019, 0.021, 1.2, 8),
    makeWoodMat('#A67549')
  );
  shaft.rotation.x = Math.PI / 2;
  shaft.position.set(0, 0, 0.38);

  const binding = new THREE.Mesh(
    new THREE.CylinderGeometry(0.052, 0.072, 0.14, 10),
    makeDarkWoodMat('#7C2D12', 0.85)
  );
  binding.rotation.x = Math.PI / 2;
  binding.position.set(0, 0, 0.98);

  const strawMat = new THREE.MeshStandardMaterial({ color: '#E2BA68', roughness: 0.92 });
  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.15, 0.34, 12), strawMat);
  skirt.rotation.x = Math.PI / 2;
  skirt.scale.set(1.25, 1, 0.65);
  skirt.position.set(0, -0.02, 1.16);

  const band = new THREE.Mesh(
    new THREE.TorusGeometry(0.092, 0.011, 6, 14),
    new THREE.MeshStandardMaterial({ color: '#B45309', roughness: 0.78 })
  );
  band.scale.set(1.22, 0.68, 1);
  band.position.set(0, -0.01, 1.1);

  g.add(shaft, binding, skirt, band);
  enableShadows(g, true, false);
  return g;
}

function buildWateringCanProp(): THREE.Group {
  const g = new THREE.Group();
  const holder = new THREE.Group();
  holder.rotation.set(Math.PI * 0.45, 0, 0);
  holder.position.set(0, -0.03, 0.14);

  const copperMat = new THREE.MeshStandardMaterial({
    color: '#4AA896',
    roughness: 0.38,
    metalness: 0.48,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: '#EAB308',
    roughness: 0.28,
    metalness: 0.82,
  });

  const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.135, 0.24, 14), copperMat);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.114, 0.012, 8, 16), brassMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.12;

  const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.028, 0.26, 8), copperMat);
  spout.rotation.x = 0.68;
  spout.position.set(0, 0.06, 0.19);

  const rose = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.018, 0.045, 10), brassMat);
  rose.rotation.x = 0.68;
  rose.position.set(0, 0.15, 0.29);

  const handleArc = new THREE.Mesh(
    new THREE.TorusGeometry(0.11, 0.014, 8, 14, Math.PI * 1.15),
    copperMat
  );
  handleArc.rotation.y = Math.PI / 2;
  handleArc.rotation.z = -0.3;
  handleArc.position.set(0, 0.08, -0.08);

  holder.add(tank, rim, spout, rose, handleArc);
  g.add(holder);
  enableShadows(g, true, false);
  return g;
}

function buildSwordProp(): THREE.Group {
  const g = new THREE.Group();
  const grip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.024, 0.027, 0.2, 8),
    makeDarkWoodMat('#4B2D1B', 0.88)
  );
  grip.rotation.x = Math.PI / 2;
  grip.position.set(0, 0, 0.01);

  const pommel = new THREE.Mesh(
    new THREE.SphereGeometry(0.038, 8, 8),
    makeIronMat('#D97706', 0.28, 0.82)
  );
  pommel.position.set(0, 0, -0.1);

  const guard = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.042, 0.048),
    makeIronMat('#D97706', 0.3, 0.82)
  );
  guard.position.set(0, 0, 0.11);

  const bladeMat = makeSteelMat('#E2E8F0', 0.2, 0.9);
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.022, 0.62), bladeMat);
  blade.position.set(0, 0, 0.43);

  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.14, 4), bladeMat);
  tip.rotation.x = Math.PI / 2;
  tip.rotation.y = Math.PI / 4;
  tip.scale.set(1.1, 1, 0.38);
  tip.position.set(0, 0, 0.81);

  g.add(grip, pommel, guard, blade, tip);
  enableShadows(g, true, false);
  return g;
}

function buildBowAndArrowProp(): THREE.Group {
  const g = new THREE.Group();
  const woodMat = makeWoodMat('#7D4825', 0.72);
  const hornMat = makeDarkWoodMat('#2F1C12', 0.65);

  // Orient local bow frame (+Y stave, +Z aim/belly, -Z string) into LeftHandGripPocket space:
  // local +Y -> +Z (vertical stave along thumb-to-pinky axis), local +Z -> +X (aim straight out left arm)
  const orient = new THREE.Group();
  const m = new THREE.Matrix4().makeBasis(
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(0, 0, 1),
    new THREE.Vector3(1, 0, 0)
  );
  orient.quaternion.setFromRotationMatrix(m);

  // Shift bowBody by -0.12 along local Z so the leather grip (at z = +0.12) sits DEAD CENTER at (0,0,0)
  const bowBody = new THREE.Group();
  bowBody.position.set(0, 0, -0.12);
  orient.add(bowBody);

  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.56, -0.18),
    new THREE.Vector3(0, -0.34, 0.02),
    new THREE.Vector3(0, 0, 0.12),
    new THREE.Vector3(0, 0.34, 0.02),
    new THREE.Vector3(0, 0.56, -0.18),
  ]);
  const stave = new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.022, 8, false), woodMat);

  const grip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.029, 0.029, 0.17, 8),
    makeDarkWoodMat('#432414', 0.9)
  );
  grip.position.set(0, 0, 0.12);

  const tipTop = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.07, 6), hornMat);
  tipTop.position.set(0, 0.58, -0.19);
  const tipBot = tipTop.clone();
  tipBot.rotation.x = Math.PI;
  tipBot.position.set(0, -0.58, -0.19);

  // Dynamic Bowstring (drawn backward along local -Z inside bowBody = -X toward right draw hand)
  const stringGeo = new THREE.BufferGeometry();
  stringGeo.setAttribute(
    'position',
    new THREE.BufferAttribute(
      new Float32Array([
        0, -0.56, -0.18,
        0, 0, -0.18,
        0, 0.56, -0.18,
      ]),
      3
    )
  );
  const stringLine = new THREE.Line(
    stringGeo,
    new THREE.LineBasicMaterial({ color: '#F1EFEA', linewidth: 2 })
  );

  // Nocked arrow extending along local +Z inside bowBody (= +X straight toward target)
  const arrowGroup = new THREE.Group();
  const arrowShaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.011, 0.011, 0.84, 6),
    makeWoodMat('#C4955F', 0.7)
  );
  arrowShaft.rotation.x = Math.PI / 2;
  arrowShaft.position.set(0, 0.02, 0.24);

  const arrowHead = new THREE.Mesh(
    new THREE.ConeGeometry(0.032, 0.09, 4),
    makeSteelMat('#D4DCE6', 0.25, 0.88)
  );
  arrowHead.rotation.x = Math.PI / 2;
  arrowHead.position.set(0, 0.02, 0.69);

  const fletchMat = new THREE.MeshStandardMaterial({ color: '#EF4444', roughness: 0.6 });
  const fletch = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.012, 0.11), fletchMat);
  fletch.position.set(0, 0.02, -0.13);
  arrowGroup.add(arrowShaft, arrowHead, fletch);

  bowBody.add(stave, grip, tipTop, tipBot, stringLine, arrowGroup);
  g.userData.bowStringLine = stringLine;
  g.userData.bowArrowGroup = arrowGroup;

  g.add(orient);
  enableShadows(g, true, false);
  return g;
}

function buildShieldProp(): THREE.Group {
  const g = new THREE.Group();
  const shieldMesh = buildPickupItemMesh('shield', '#2D6CDF');
  shieldMesh.userData.floatSpin = false;
  shieldMesh.rotation.y = Math.PI * 0.5;
  shieldMesh.position.set(0.08, -0.02, 0.04);
  g.add(shieldMesh);
  enableShadows(g, true, false);
  return g;
}

function buildTorchProp(): THREE.Group {
  const g = new THREE.Group();
  const stick = new THREE.Mesh(
    new THREE.CylinderGeometry(0.032, 0.024, 0.62, 8),
    makeWoodMat('#7D4A27', 0.84)
  );
  stick.rotation.x = Math.PI / 2;
  stick.position.set(0, 0, 0.2);

  const wrap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.048, 0.038, 0.14, 8),
    makeDarkWoodMat('#3B2314', 0.92)
  );
  wrap.rotation.x = Math.PI / 2;
  wrap.position.set(0, 0, 0.44);

  const outerFlame = new THREE.Mesh(
    new THREE.ConeGeometry(0.085, 0.22, 7),
    new THREE.MeshStandardMaterial({
      color: '#FF9E2C',
      emissive: '#FF5E00',
      emissiveIntensity: 1.8,
      roughness: 0.25,
    })
  );
  outerFlame.rotation.x = Math.PI / 2;
  outerFlame.position.set(0, 0, 0.58);

  const innerFlame = new THREE.Mesh(
    new THREE.ConeGeometry(0.045, 0.13, 6),
    new THREE.MeshStandardMaterial({
      color: '#FFF3B0',
      emissive: '#FBBF24',
      emissiveIntensity: 2.4,
      roughness: 0.15,
    })
  );
  innerFlame.rotation.x = Math.PI / 2;
  innerFlame.position.set(0, 0, 0.55);

  g.add(stick, wrap, outerFlame, innerFlame);
  enableShadows(g, true, false);
  return g;
}

function buildFishingPoleProp(): THREE.Group {
  const g = new THREE.Group();
  const corkMat = makeWoodMat('#854D27', 0.86);
  const bambooMat = makeWoodMat('#D0A054', 0.66);
  const goldMat = makeIronMat('#F59E0B', 0.32, 0.78);

  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.031, 0.26, 8), corkMat);
  grip.rotation.x = Math.PI / 2;
  grip.position.set(0, 0, 0.02);

  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.025, 1.66, 8), bambooMat);
  shaft.rotation.x = Math.PI / 2;
  shaft.position.set(0, 0, 0.93);

  const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.042, 10), goldMat);
  reel.rotation.y = Math.PI / 2;
  reel.position.set(-0.046, 0.02, 0.18);

  // Hanging line & bobber + hooked fish below rod tip
  const linePivot = new THREE.Group();
  linePivot.position.set(0, 0, 1.8);
  linePivot.name = 'FishingLinePivot';

  const line = new THREE.Mesh(
    new THREE.CylinderGeometry(0.004, 0.004, 0.72, 4),
    new THREE.MeshBasicMaterial({ color: '#E2E8F0' })
  );
  line.position.set(0, -0.36, 0);

  const bobberTop = new THREE.Mesh(
    new THREE.SphereGeometry(0.04, 8, 8, 0, Math.PI * 2, 0, Math.PI * 0.5),
    new THREE.MeshStandardMaterial({ color: '#EF4444', roughness: 0.35 })
  );
  bobberTop.position.set(0, -0.5, 0);
  const bobberBot = new THREE.Mesh(
    new THREE.SphereGeometry(0.04, 8, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
    new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.35 })
  );
  bobberBot.position.set(0, -0.5, 0);

  const hookedFish = buildLeapingFishMesh('#38BDF8');
  hookedFish.scale.setScalar(0.55);
  hookedFish.rotation.x = Math.PI * 0.45;
  hookedFish.position.set(0, -0.78, 0);

  linePivot.add(line, bobberTop, bobberBot, hookedFish);
  g.add(grip, shaft, reel, linePivot);
  enableShadows(g, true, false);
  return g;
}

function buildSingleIceSkate(footOffsetY: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(0, footOffsetY, 0.02);

  const bootMat = new THREE.MeshStandardMaterial({ color: '#273142', roughness: 0.65 });
  const cuffMat = new THREE.MeshStandardMaterial({ color: '#F1F5F9', roughness: 0.85 });
  const soleMat = makeDarkWoodMat('#472D1C', 0.82);
  const bladeMat = makeSteelMat('#E2E8F0', 0.14, 0.94);

  const bootUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.095, 0.16, 10), bootMat);
  bootUpper.position.set(0, 0.09, 0.01);

  const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.024, 8, 12), cuffMat);
  cuff.rotation.x = Math.PI / 2;
  cuff.position.set(0, 0.165, 0.01);

  const footBox = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.085, 0.28), bootMat);
  footBox.position.set(0, 0.02, 0.06);

  const sole = new THREE.Mesh(new THREE.BoxGeometry(0.156, 0.028, 0.29), soleMat);
  sole.position.set(0, -0.028, 0.06);

  const stanchionFront = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.05, 6), bladeMat);
  stanchionFront.position.set(0, -0.055, 0.14);
  const stanchionBack = stanchionFront.clone();
  stanchionBack.position.set(0, -0.055, -0.03);

  const runner = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.032, 0.36), bladeMat);
  runner.position.set(0, -0.082, 0.075);

  const toeCurl = new THREE.Mesh(
    new THREE.TorusGeometry(0.025, 0.009, 6, 10, Math.PI * 0.9),
    bladeMat
  );
  toeCurl.rotation.y = Math.PI / 2;
  toeCurl.position.set(0, -0.065, 0.245);

  g.add(bootUpper, cuff, footBox, sole, stanchionFront, stanchionBack, runner, toeCurl);
  enableShadows(g, true, false);
  return g;
}

function buildCeramicMugProp(): THREE.Group {
  const g = new THREE.Group();
  const pivot = new THREE.Group();
  pivot.rotation.set(Math.PI * 0.48, 0, 0);
  pivot.position.set(0, -0.015, 0.038);

  const ceramicMat = new THREE.MeshStandardMaterial({
    color: '#D97757',
    roughness: 0.34,
    metalness: 0.04,
  });
  const creamMat = new THREE.MeshStandardMaterial({ color: '#F8F4EC', roughness: 0.28 });
  const cocoaMat = new THREE.MeshStandardMaterial({ color: '#4A2C1B', roughness: 0.18 });

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.046, 0.115, 16), ceramicMat);
  body.position.y = 0.01;

  const lip = new THREE.Mesh(new THREE.TorusGeometry(0.051, 0.007, 8, 16), creamMat);
  lip.rotation.x = Math.PI / 2;
  lip.position.y = 0.066;

  const coffeeTop = new THREE.Mesh(new THREE.CircleGeometry(0.044, 14), cocoaMat);
  coffeeTop.rotation.x = -Math.PI / 2;
  coffeeTop.position.y = 0.058;

  const handle = new THREE.Mesh(
    new THREE.TorusGeometry(0.034, 0.009, 8, 14, Math.PI * 1.1),
    ceramicMat
  );
  handle.rotation.y = Math.PI / 2;
  handle.rotation.z = -Math.PI * 0.55;
  handle.position.set(0, 0.012, -0.048);

  pivot.add(body, lip, coffeeTop, handle);
  g.add(pivot);
  enableShadows(g, true, false);
  return g;
}

function buildFruitProp(): THREE.Group {
  const g = new THREE.Group();
  const appleMat = new THREE.MeshStandardMaterial({
    color: '#DC2626',
    roughness: 0.32,
    metalness: 0.04,
  });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.062, 14, 12), appleMat);
  body.scale.set(1.04, 0.94, 1.04);

  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.007, 0.009, 0.04, 6),
    makeDarkWoodMat('#5C3A21')
  );
  stem.rotation.z = 0.24;
  stem.position.set(0.006, 0.064, 0);

  const leaf = new THREE.Mesh(
    new THREE.SphereGeometry(0.026, 7, 6),
    new THREE.MeshStandardMaterial({ color: '#4ADE80', roughness: 0.65 })
  );
  leaf.scale.set(1.4, 0.28, 0.72);
  leaf.rotation.z = 0.4;
  leaf.position.set(0.028, 0.07, 0);

  g.add(body, stem, leaf);
  enableShadows(g, true, false);
  return g;
}

function buildHeldFishProp(): THREE.Group {
  const g = new THREE.Group();
  const fish = buildLeapingFishMesh('#38BDF8');
  fish.scale.setScalar(0.82);
  fish.rotation.set(0, Math.PI * 0.5, Math.PI * 0.18);
  fish.position.set(0, -0.02, 0.08);
  g.add(fish);
  enableShadows(g, true, false);
  return g;
}

function buildSnowballProp(): THREE.Group {
  const g = new THREE.Group();
  g.userData.throwableProp = true;
  const snowMat = new THREE.MeshStandardMaterial({
    color: '#F1F7FF',
    roughness: 0.88,
    metalness: 0.02,
  });
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.042, 1), snowMat);

  const packMat = new THREE.MeshStandardMaterial({ color: '#DCEBFA', roughness: 0.92 });
  const bumpA = new THREE.Mesh(new THREE.DodecahedronGeometry(0.022, 0), packMat);
  bumpA.position.set(0.016, 0.011, 0.012);
  const bumpB = new THREE.Mesh(new THREE.DodecahedronGeometry(0.02, 0), packMat);
  bumpB.position.set(-0.015, -0.009, -0.01);

  g.add(core, bumpA, bumpB);
  enableShadows(g, true, false);
  return g;
}

function buildFirewoodBundleProp(): THREE.Group {
  const g = new THREE.Group();
  const holder = new THREE.Group();
  // Shifted slightly inward toward body centerline so both arms cradle it cleanly
  holder.position.set(0.14, 0.02, 0.12);

  const barkMat = makeWoodMat('#6D4325', 0.88);
  const cutMat = new THREE.MeshStandardMaterial({ color: '#E4C08E', roughness: 0.84 });
  const offsets: [number, number][] = [
    [-0.08, -0.04],
    [0.08, -0.04],
    [0, 0.08],
    [-0.06, 0.06],
    [0.06, 0.06],
  ];
  for (const [ox, oy] of offsets) {
    const log = new THREE.Mesh(
      new THREE.CylinderGeometry(0.062, 0.066, 0.56, 7),
      [barkMat, cutMat, cutMat]
    );
    log.rotation.z = Math.PI / 2;
    log.position.set(0, oy, ox);
    holder.add(log);
  }
  const ropeMat = new THREE.MeshStandardMaterial({ color: '#D6B274', roughness: 0.9 });
  const twineL = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.014, 6, 14), ropeMat);
  twineL.rotation.y = Math.PI / 2;
  twineL.position.x = -0.14;
  const twineR = twineL.clone();
  twineR.position.x = 0.14;

  holder.add(twineL, twineR);
  g.add(holder);
  enableShadows(g, true, false);
  return g;
}

function buildHeldRockProp(): THREE.Group {
  const g = new THREE.Group();
  g.userData.throwableProp = true;
  const tex = getOrCreateRockPatternTexture('speckled', '#888F99', '#A89F91', 0.6);
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.88, flatShading: true });
  const main = new THREE.Mesh(buildSculptedRockGeometry('cobble', 0.45, 17, 0.04, true), mat);
  const chip = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.016, 0),
    new THREE.MeshStandardMaterial({ color: '#6E7580', roughness: 0.92, flatShading: true })
  );
  chip.position.set(0.016, -0.01, 0.009);
  const moss = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.014, 0),
    new THREE.MeshStandardMaterial({ color: '#5A8548', roughness: 0.9 })
  );
  moss.scale.set(1.15, 0.48, 1.05);
  moss.position.set(-0.01, 0.021, 0.005);
  g.add(main, chip, moss);
  enableShadows(g, true, false);
  return g;
}

function buildHeldBoulderProp(): THREE.Group {
  const g = new THREE.Group();
  const holder = new THREE.Group();
  holder.position.set(0.16, 0.02, 0.14);
  const tex = getOrCreateRockPatternTexture('mossyCracks', '#737B87', '#5E6873', 0.72);
  const rockMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, flatShading: true });
  const main = new THREE.Mesh(buildSculptedRockGeometry('crag', 0.65, 31, 0.24, true), rockMat);
  const lobe = new THREE.Mesh(buildSculptedRockGeometry('blocky', 0.45, 53, 0.15, true), rockMat);
  lobe.position.set(0.11, -0.04, 0.05);
  const mossCap = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.11, 0),
    new THREE.MeshStandardMaterial({ color: '#4E7D42', roughness: 0.9 })
  );
  mossCap.scale.set(1.3, 0.42, 1.1);
  mossCap.position.set(-0.04, 0.15, 0);
  holder.add(main, lobe, mossCap);
  g.add(holder);
  enableShadows(g, true, false);
  return g;
}

function buildCrateCore(size = 0.44): THREE.Group {
  const g = new THREE.Group();
  const plankMat = makeWoodMat('#B57942', 0.82);
  const frameMat = makeDarkWoodMat('#6E4221', 0.88);
  const ironMat = makeIronMat('#475569', 0.42, 0.78);

  const box = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), plankMat);
  g.add(box);

  const s = size * 0.5;
  const bar = size * 0.11;
  // Corner framing slats
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(bar, size * 1.03, bar), frameMat);
      post.position.set(sx * (s - bar * 0.45), 0, sz * (s - bar * 0.45));
      g.add(post);
    }
  }
  for (const sy of [-1, 1]) {
    const railF = new THREE.Mesh(new THREE.BoxGeometry(size * 1.02, bar, bar), frameMat);
    railF.position.set(0, sy * (s - bar * 0.45), s - bar * 0.42);
    const railB = railF.clone();
    railB.position.z = -(s - bar * 0.42);
    const railL = new THREE.Mesh(new THREE.BoxGeometry(bar, bar, size * 1.02), frameMat);
    railL.position.set(-(s - bar * 0.42), sy * (s - bar * 0.45), 0);
    const railR = railL.clone();
    railR.position.x = s - bar * 0.42;
    g.add(railF, railB, railL, railR);
  }
  // Diagonal brace & metal corner studs
  const diag = new THREE.Mesh(new THREE.BoxGeometry(size * 1.12, bar * 0.8, bar * 0.5), frameMat);
  diag.rotation.z = Math.PI / 4;
  diag.position.set(0, 0, s + 0.004);
  const studL = new THREE.Mesh(new THREE.BoxGeometry(bar * 0.65, bar * 0.65, bar * 0.65), ironMat);
  studL.position.set(-s, s, s);
  const studR = studL.clone();
  studR.position.set(s, s, s);
  g.add(diag, studL, studR);
  return g;
}

function buildHeldHeavyCrateProp(): THREE.Group {
  const g = new THREE.Group();
  const holder = new THREE.Group();
  holder.position.set(0.16, 0.03, 0.16);
  const crate = buildCrateCore(0.42);
  holder.add(crate);
  g.add(holder);
  enableShadows(g, true, false);
  return g;
}

function buildStudioHeldPropMesh(
  id: Exclude<StudioHeldObjectId, 'none' | 'iceSkates'>,
  charScale: number
): THREE.Group {
  const g = new THREE.Group();
  let inner: THREE.Group;
  switch (id) {
    case 'axe':
      inner = buildAxeProp();
      break;
    case 'shovel':
      inner = buildShovelProp();
      break;
    case 'rake':
      inner = buildRakeProp();
      break;
    case 'hoe':
      inner = buildHoeProp();
      break;
    case 'broom':
      inner = buildBroomProp();
      break;
    case 'wateringCan':
      inner = buildWateringCanProp();
      break;
    case 'sword':
      inner = buildSwordProp();
      break;
    case 'bowAndArrow':
      inner = buildBowAndArrowProp();
      break;
    case 'shield':
      inner = buildShieldProp();
      break;
    case 'torch':
      inner = buildTorchProp();
      break;
    case 'fishingPole':
      inner = buildFishingPoleProp();
      break;
    case 'mug':
      inner = buildCeramicMugProp();
      break;
    case 'warmDrinkCup':
      inner = createWarmDrinkCupMesh({ mountMode: 'handGrip', scale: 1 });
      break;
    case 'fruit':
      inner = buildFruitProp();
      break;
    case 'fish':
      inner = buildHeldFishProp();
      break;
    case 'snowball':
      inner = buildSnowballProp();
      break;
    case 'firewoodBundle':
      inner = buildFirewoodBundleProp();
      break;
    case 'rock':
      inner = buildHeldRockProp();
      break;
    case 'boulder':
      inner = buildHeldBoulderProp();
      break;
    case 'heavyCrate':
      inner = buildHeldHeavyCrateProp();
      break;
  }
  inner.scale.setScalar(charScale);
  g.add(inner);
  g.name = `StudioHeldProp:${id}`;
  return g;
}

function attachGroupToBone(
  bone: THREE.Object3D,
  group: THREE.Group
): void {
  bone.updateWorldMatrix(true, false);
  const worldScale = new THREE.Vector3();
  bone.matrixWorld.decompose(new THREE.Vector3(), new THREE.Quaternion(), worldScale);
  const avgBoneScale = Math.max(
    0.0001,
    (Math.abs(worldScale.x) + Math.abs(worldScale.y) + Math.abs(worldScale.z)) / 3
  );
  group.scale.setScalar(1 / avgBoneScale);
  bone.add(group);
}

export function applyStudioHeldObject(opts: {
  runtime: StudioActorRuntime;
  heldObjectId?: string;
  project: GameProject | null;
  customAssets: CustomAssetMeta[];
  visualStyle: VisualStyleId;
  gripOverride?: PropGripTransform | null;
  forceEditablePivot?: boolean;
  onAsyncAssetReady?: () => void;
}): void {
  const {
    runtime,
    heldObjectId,
    project,
    customAssets,
    visualStyle,
    gripOverride,
    forceEditablePivot = false,
    onAsyncAssetReady,
  } = opts;

  if (runtime.studioHeldGroup) {
    disposeAttachedGroup(runtime.studioHeldGroup);
    runtime.studioHeldGroup = null;
  }
  if (runtime.studioHeldSecondaryGroup) {
    disposeAttachedGroup(runtime.studioHeldSecondaryGroup);
    runtime.studioHeldSecondaryGroup = null;
  }
  runtime.activePropPivot = null;

  // Always reset inventory/native equipment & sculpted hand hold state cleanly before applying studio selection
  applyStudioInventoryAttachment({
    runtime,
    item: null,
    customAssets,
    visualStyle,
  });
  runtime.instance.setHeldHand('none');
  runtime.instance.proceduralRig?.setHandObjectRadius('right', 0);
  runtime.instance.proceduralRig?.setHandObjectRadius('left', 0);

  if (!heldObjectId || heldObjectId === 'none') return;

  // Support selecting any project inventory item via `inv:<id>`
  if (heldObjectId.startsWith('inv:')) {
    const itemId = heldObjectId.slice(4);
    const item = getProjectInventoryItems(project).find((i) => i.id === itemId) ?? null;
    if (!item) return;
    if (item.customAssetId && !getCachedAssetSync(item.customAssetId)) {
      void loadCustomAssetToCache(item.customAssetId, 'prop').then(() => {
        onAsyncAssetReady?.();
      });
      return;
    }
    applyStudioInventoryAttachment({
      runtime,
      item,
      customAssets,
      visualStyle,
      gripOverride,
      forceEditablePivot,
    });
    return;
  }

  const charHeight = Math.max(0.75, runtime.boundsSize.y || 1.65);
  const charScale = THREE.MathUtils.clamp(charHeight / 1.65, 0.55, 2.2);

  // Support equipping ANY custom GLB / Object Maker asset directly via `asset:<id>`
  if (heldObjectId.startsWith('asset:')) {
    const assetId = heldObjectId.slice(6);
    const meta = customAssets.find((a) => a.id === assetId);
    if (!getCachedAssetSync(assetId)) {
      void loadCustomAssetToCache(assetId, meta?.category ?? 'prop').then(() => {
        onAsyncAssetReady?.();
      });
      return;
    }
    const effectiveGrip = gripOverride ?? meta?.gripTransform ?? null;
    const part: ObjectAttachBodyPart =
      effectiveGrip?.attachBodyPart ?? meta?.attachBodyPart ?? 'rightHand';
    const targetBone = resolveAttachmentBone(runtime, part);
    const propMesh = buildNormalizedCustomAssetPropMesh(
      assetId,
      part,
      charScale,
      visualStyle,
      targetBone.name ?? ''
    );
    if (!propMesh) return;

    const boneHost = new THREE.Group();
    boneHost.name = 'StudioCustomAssetBoneHost';
    const gripPivot = new THREE.Group();
    gripPivot.name = 'StudioPropGripPivot';
    gripPivot.userData.isPropGripPivot = true;
    gripPivot.userData.charScale = charScale;
    gripPivot.add(propMesh);
    applyPropGripTransformToPivot(gripPivot, effectiveGrip, charScale);
    boneHost.add(gripPivot);
    attachGroupToBone(targetBone, boneHost);
    runtime.studioHeldGroup = boneHost;
    runtime.activePropPivot = gripPivot;
    runtime.activePropCharScale = charScale;
    if (part === 'rightHand') {
      runtime.instance.setHeldHand('right');
      runtime.instance.proceduralRig?.setHandObjectRadius('right', 0.028 * charScale);
    } else if (part === 'leftHand') {
      runtime.instance.setHeldHand('left');
      runtime.instance.proceduralRig?.setHandObjectRadius('left', 0.028 * charScale);
    }
    return;
  }

  if (heldObjectId === 'iceSkates') {
    const isHero = runtime.descriptor.target.kind === 'builtInHero';
    const isNpc = runtime.descriptor.target.kind === 'proceduralNpc';

    const attachFootSkate = (part: 'leftFoot' | 'rightFoot'): THREE.Group => {
      const bone = resolveAttachmentBone(runtime, part);
      const bName = bone.name ?? '';
      let footY = -0.04;
      if (isHero) footY = -0.46;
      else if (isNpc) footY = -0.28;
      else if (/upperleg|thigh/i.test(bName)) footY = -0.44;
      else if (/lowerleg|shin|calf|knee/i.test(bName)) footY = -0.32;

      const skateWrap = new THREE.Group();
      skateWrap.name = `StudioIceSkate:${part}`;
      const skate = buildSingleIceSkate(footY * charScale);
      skate.scale.setScalar(charScale);
      skateWrap.add(skate);
      applyBotwStyleToObject(skateWrap, visualStyle, { skipWorldSnow: true });
      attachGroupToBone(bone, skateWrap);
      return skateWrap;
    };

    runtime.studioHeldGroup = attachFootSkate('rightFoot');
    runtime.studioHeldSecondaryGroup = attachFootSkate('leftFoot');
    return;
  }

  const studioId = heldObjectId as Exclude<StudioHeldObjectId, 'none' | 'iceSkates'>;
  const defaultPart: ObjectAttachBodyPart =
    studioId === 'bowAndArrow' || studioId === 'shield' ? 'leftHand' : 'rightHand';
  const part: ObjectAttachBodyPart = gripOverride?.attachBodyPart ?? defaultPart;
  const targetBone = resolveAttachmentBone(runtime, part);
  const propGroup = buildStudioHeldPropMesh(studioId, charScale);
  applyBotwStyleToObject(propGroup, visualStyle, { skipWorldSnow: true });

  const boneHost = new THREE.Group();
  boneHost.name = `StudioHeldHost:${studioId}`;
  const gripPivot = new THREE.Group();
  gripPivot.name = 'StudioPropGripPivot';
  gripPivot.userData.isPropGripPivot = true;
  gripPivot.userData.charScale = charScale;
  gripPivot.add(propGroup);
  applyPropGripTransformToPivot(gripPivot, gripOverride, charScale);
  boneHost.add(gripPivot);
  attachGroupToBone(targetBone, boneHost);
  runtime.studioHeldGroup = boneHost;
  runtime.activePropPivot = gripPivot;
  runtime.activePropCharScale = charScale;

  // Sync sculpted hand grip & exact non-penetrating handle/object radius with ProceduralRigController
  const STUDIO_PROP_GRIP_RADIUS: Record<Exclude<StudioHeldObjectId, 'none' | 'iceSkates'>, number> = {
    axe: 0.029,
    shovel: 0.023,
    rake: 0.025,
    hoe: 0.023,
    broom: 0.022,
    wateringCan: 0.024,
    sword: 0.027,
    bowAndArrow: 0.03,
    shield: 0.028,
    torch: 0.03,
    fishingPole: 0.031,
    mug: 0.044,
    warmDrinkCup: 0.042,
    fruit: 0.06,
    fish: 0.04,
    snowball: 0.038,
    firewoodBundle: 0.055,
    rock: 0.036,
    boulder: 0.068,
    heavyCrate: 0.055,
  };
  const isTwoHandCarry =
    studioId === 'boulder' ||
    studioId === 'heavyCrate' ||
    studioId === 'firewoodBundle' ||
    studioId === 'rake' ||
    studioId === 'hoe' ||
    studioId === 'broom' ||
    studioId === 'shovel';
  const radiusScaled = (STUDIO_PROP_GRIP_RADIUS[studioId] ?? 0.028) * charScale;
  if (isTwoHandCarry) {
    runtime.instance.setHeldHand('both');
    runtime.instance.proceduralRig?.setHandObjectRadius('right', radiusScaled);
    runtime.instance.proceduralRig?.setHandObjectRadius('left', radiusScaled);
  } else if (part === 'leftHand') {
    runtime.instance.setHeldHand(studioId === 'bowAndArrow' ? 'both' : 'left');
    runtime.instance.proceduralRig?.setHandObjectRadius('left', radiusScaled);
    runtime.instance.proceduralRig?.setHandObjectRadius(
      'right',
      studioId === 'bowAndArrow' ? 0.014 * charScale : 0
    );
  } else if (part === 'rightHand') {
    runtime.instance.setHeldHand('right');
    runtime.instance.proceduralRig?.setHandObjectRadius('right', radiusScaled);
  }

  // Immediately align two-handed pole tools (rake, hoe, broom, shovel) between both hands
  alignTwoHandPoleTool(runtime);
}

// ==================== INTERACTED OBJECT BUILDERS ====================

function buildChoppingLogProp(): THREE.Group {
  const g = new THREE.Group();
  const atlas = getTerrainTextureAtlas();
  const barkMat = new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    map: atlas.oakBark,
    bumpMap: atlas.oakBarkBump,
    bumpScale: 0.14,
    roughness: 0.9,
  });
  const topMat = new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    map: atlas.woodRings,
    roughness: 0.8,
  });

  // Grounded chopping block base
  const blockGeo = createFlutedStumpGeometry(0.28, 0.35, 0.5);
  const block = new THREE.Mesh(blockGeo, [barkMat, topMat, barkMat]);
  block.position.set(0, 0.25, 0);

  // Horizontal target firewood log resting on top of the chopping block
  const targetLog = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.125, 0.56, 10),
    [barkMat, topMat, topMat]
  );
  targetLog.rotation.z = Math.PI / 2;
  targetLog.rotation.y = 0.16;
  targetLog.position.set(0, 0.61, 0);

  // Split half-log wedge & scattered chips on the ground
  const wedge = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.085, 0.34, 6, 1, false, 0, Math.PI),
    [barkMat, topMat, topMat]
  );
  wedge.rotation.set(0.1, 0.7, Math.PI / 2);
  wedge.position.set(0.42, 0.06, -0.14);

  const chipMat = new THREE.MeshStandardMaterial({ color: '#E3B983', roughness: 0.85 });
  for (const [cx, cz, ry] of [
    [-0.36, -0.22, 0.4],
    [0.24, -0.34, -0.8],
    [-0.22, 0.32, 1.2],
  ]) {
    const chip = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.025, 0.045), chipMat);
    chip.position.set(cx, 0.015, cz);
    chip.rotation.y = ry;
    g.add(chip);
  }

  g.position.set(0, 0, 0.86);
  g.add(block, targetLog, wedge);
  enableShadows(g, true, true);
  return g;
}

function buildPullLeverProp(): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#64748B', roughness: 0.88, flatShading: true });
  const ironMat = makeIronMat('#334155', 0.38, 0.82);
  const brassMat = makeIronMat('#D97706', 0.32, 0.82);
  const handleMat = makeWoodMat('#9A5B2F', 0.78);

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.22, 0.64), stoneMat);
  plinth.position.y = 0.11;

  const cap = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.12, 0.48), stoneMat);
  cap.position.y = 0.28;

  const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.28, 10), ironMat);
  housing.rotation.z = Math.PI / 2;
  housing.position.y = 0.42;

  // Angled lever arm reaching toward character (-Z local offset inside group)
  const leverArmGroup = new THREE.Group();
  leverArmGroup.position.set(0, 0.42, 0);
  leverArmGroup.rotation.x = -0.38;

  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.64, 8), ironMat);
  rod.position.y = 0.32;

  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.24, 10), handleMat);
  grip.rotation.z = Math.PI / 2;
  grip.position.y = 0.64;

  const endKnobL = new THREE.Mesh(new THREE.SphereGeometry(0.056, 8, 8), brassMat);
  endKnobL.position.set(-0.13, 0.64, 0);
  const endKnobR = endKnobL.clone();
  endKnobR.position.x = 0.13;

  leverArmGroup.add(rod, grip, endKnobL, endKnobR);
  g.add(plinth, cap, housing, leverArmGroup);
  g.position.set(0, 0, 0.84);
  enableShadows(g, true, true);
  return g;
}

function buildPullRopeProp(): THREE.Group {
  const g = new THREE.Group();
  const postMat = makeDarkWoodMat('#6B4125', 0.86);
  const ironMat = makeIronMat('#475569', 0.36, 0.82);
  const ropeMat = new THREE.MeshStandardMaterial({ color: '#D4AC6E', roughness: 0.92 });

  const baseStone = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.38, 0.16, 8),
    new THREE.MeshStandardMaterial({ color: '#787F8C', roughness: 0.9 })
  );
  baseStone.position.set(0, 0.08, 0);

  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 1.38, 8), postMat);
  post.position.set(0, 0.69, 0);

  const cleat = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.022, 8, 14), ironMat);
  cleat.rotation.y = Math.PI / 2;
  cleat.position.set(0, 1.04, -0.11);

  // Braided rope stretching from post (-Z toward character's pull hands)
  const ropeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 1.04, -0.12),
    new THREE.Vector3(0, 0.99, -0.32),
    new THREE.Vector3(0, 0.97, -0.56),
    new THREE.Vector3(0, 0.88, -0.68),
  ]);
  const ropeMesh = new THREE.Mesh(new THREE.TubeGeometry(ropeCurve, 16, 0.026, 8, false), ropeMat);

  const knot1 = new THREE.Mesh(new THREE.SphereGeometry(0.044, 8, 8), ropeMat);
  knot1.position.set(0, 0.97, -0.48);
  const knot2 = knot1.clone();
  knot2.position.set(0, 0.96, -0.58);

  g.add(baseStone, post, cleat, ropeMesh, knot1, knot2);
  g.position.set(0, 0, 1.12);
  enableShadows(g, true, true);
  return g;
}

function buildTimberBedProp(): THREE.Group {
  const g = new THREE.Group();
  const frameMat = makeWoodMat('#7D4B28', 0.82);
  const darkTrimMat = makeDarkWoodMat('#4B2C17', 0.88);
  const sheetMat = new THREE.MeshStandardMaterial({ color: '#F5EFE6', roughness: 0.88 });
  const quiltMat = new THREE.MeshStandardMaterial({ color: '#4B7B9D', roughness: 0.86 });
  const trimBandMat = new THREE.MeshStandardMaterial({ color: '#D97757', roughness: 0.84 });

  // Oriented along Z: Headboard & pillow at -Z (matches sleep hips pitch -86 deg!)
  const mattress = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.18, 1.92), sheetMat);
  mattress.position.set(0, 0.25, 0);

  const frameBox = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.14, 2.02), frameMat);
  frameBox.position.set(0, 0.15, 0);

  for (const lx of [-0.52, 0.52]) {
    for (const lz of [-0.96, 0.96]) {
      const postH = lz < 0 ? 0.78 : 0.52;
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.11, postH, 0.11), darkTrimMat);
      leg.position.set(lx, postH * 0.5, lz);
      const finial = new THREE.Mesh(new THREE.SphereGeometry(0.068, 8, 8), frameMat);
      finial.position.set(lx, postH + 0.03, lz);
      g.add(leg, finial);
    }
  }

  const headPanel = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.48, 0.07), frameMat);
  headPanel.position.set(0, 0.48, -0.96);

  const footPanel = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.24, 0.07), frameMat);
  footPanel.position.set(0, 0.36, 0.96);

  // Pillow at -Z end right beneath sleeping character's head
  const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.13, 0.38), sheetMat);
  pillow.scale.set(1, 0.85, 1);
  pillow.position.set(0, 0.37, -0.7);

  const blanket = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.07, 1.12), quiltMat);
  blanket.position.set(0, 0.33, 0.36);

  const blanketFold = new THREE.Mesh(new THREE.BoxGeometry(1.11, 0.078, 0.2), trimBandMat);
  blanketFold.position.set(0, 0.335, -0.14);

  g.add(mattress, frameBox, headPanel, footPanel, pillow, blanket, blanketFold);
  enableShadows(g, true, true);
  return g;
}

function buildGroundCrateProp(): THREE.Group {
  const g = new THREE.Group();
  const crate = buildCrateCore(0.56);
  crate.position.set(0, 0.28, 0);
  g.add(crate);
  g.position.set(0, 0, 0.58);
  enableShadows(g, true, true);
  return g;
}

function buildGroundBoulderProp(): THREE.Group {
  const g = new THREE.Group();
  const tex = getOrCreateRockPatternTexture('mossyCracks', '#6E7785', '#555E6B', 0.72);
  const rockMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, flatShading: true });
  const main = new THREE.Mesh(buildSculptedRockGeometry('crag', 0.65, 29, 0.34, true), rockMat);
  main.position.set(0, 0.26, 0);

  const side = new THREE.Mesh(buildSculptedRockGeometry('blocky', 0.5, 41, 0.22, true), rockMat);
  side.position.set(0.24, 0.14, 0.08);

  const moss = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.18, 0),
    new THREE.MeshStandardMaterial({ color: '#4E7D42', roughness: 0.9 })
  );
  moss.scale.set(1.4, 0.42, 1.15);
  moss.position.set(-0.08, 0.44, -0.02);

  g.add(main, side, moss);
  g.position.set(0, 0, 0.64);
  enableShadows(g, true, true);
  return g;
}

function buildGroundRockProp(): THREE.Group {
  const g = new THREE.Group();
  const tex = getOrCreateRockPatternTexture('speckled', '#888F99', '#A89F91', 0.6);
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.88, flatShading: true });
  const stone = new THREE.Mesh(buildSculptedRockGeometry('cobble', 0.55, 19, 0.16, true), mat);
  stone.position.set(0, 0.1, 0);

  const pebble1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.06, 0), mat);
  pebble1.position.set(0.18, 0.04, 0.07);
  const pebble2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.045, 0), mat);
  pebble2.position.set(-0.15, 0.03, -0.06);

  g.add(stone, pebble1, pebble2);
  g.position.set(0, 0, 0.54);
  enableShadows(g, true, true);
  return g;
}

function buildLadderProp(): THREE.Group {
  const g = new THREE.Group();
  const railMat = makeWoodMat('#8B5832', 0.82);
  const rungMat = makeWoodMat('#B5804E', 0.78);
  const bracketMat = makeIronMat('#475569', 0.4, 0.8);

  const ladderFrame = new THREE.Group();
  // Slight forward lean so character hands & feet climb rungs naturally at z ~ 0.48
  ladderFrame.rotation.x = -0.1;

  for (const sx of [-0.26, 0.26]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.065, 2.45, 0.09), railMat);
    rail.position.set(sx, 1.225, 0);
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.12), bracketMat);
    shoe.position.set(sx, 0.04, 0);
    ladderFrame.add(rail, shoe);
  }

  for (let i = 0; i < 7; i++) {
    const y = 0.28 + i * 0.31;
    const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.52, 8), rungMat);
    rung.rotation.z = Math.PI / 2;
    rung.position.set(0, y, 0);
    ladderFrame.add(rung);
  }

  g.add(ladderFrame);
  g.position.set(0, 0, 0.54);
  enableShadows(g, true, true);
  return g;
}

function buildVineProp(): THREE.Group {
  const g = new THREE.Group();
  const timberMat = makeDarkWoodMat('#6B4426', 0.86);
  const vineMat = new THREE.MeshStandardMaterial({ color: '#3E7A38', roughness: 0.78 });
  const leafMat = new THREE.MeshStandardMaterial({ color: '#58A444', roughness: 0.68 });

  // Supporting timber gantry behind vine so hanging vine never floats in mid-air
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 2.55, 8), timberMat);
  post.position.set(0, 1.275, 0.58);

  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.76, 8), timberMat);
  arm.rotation.x = Math.PI / 2;
  arm.position.set(0, 2.44, 0.26);

  const brace = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.52, 6), timberMat);
  brace.rotation.x = -Math.PI / 4;
  brace.position.set(0, 2.24, 0.42);

  // Twisted climbing vine hanging down at z = 0 (group placed at z = 0.50)
  const vineCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 2.44, 0),
    new THREE.Vector3(0.04, 1.9, -0.02),
    new THREE.Vector3(-0.04, 1.32, 0.03),
    new THREE.Vector3(0.03, 0.74, -0.02),
    new THREE.Vector3(-0.02, 0.16, 0),
  ]);
  const vineStem = new THREE.Mesh(new THREE.TubeGeometry(vineCurve, 24, 0.038, 8, false), vineMat);
  g.add(post, arm, brace, vineStem);

  for (let i = 0; i < 6; i++) {
    const t = 0.14 + i * 0.15;
    const pt = vineCurve.getPoint(t);
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.052, 7, 7), vineMat);
    knot.position.copy(pt);
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.078, 7, 6), leafMat);
    leaf.scale.set(1.5, 0.26, 0.78);
    leaf.rotation.set(0.2, i * 1.1, 0.45);
    leaf.position.set(pt.x + (i % 2 === 0 ? 0.09 : -0.09), pt.y + 0.02, pt.z);
    g.add(knot, leaf);
  }

  g.position.set(0, 0, 0.5);
  enableShadows(g, true, true);
  return g;
}

function buildStairsProp(): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#7D8596', roughness: 0.88, flatShading: true });
  const woodMat = makeWoodMat('#986238', 0.82);
  const railMat = makeDarkWoodMat('#5F391F', 0.85);

  const steps = 5;
  const stepRise = 0.22;
  const stepRun = 0.34;
  for (let i = 0; i < steps; i++) {
    const h = (i + 1) * stepRise;
    const z = i * stepRun;
    const block = new THREE.Mesh(new THREE.BoxGeometry(1.12, h, stepRun + 0.02), stoneMat);
    block.position.set(0, h * 0.5, z);

    const tread = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.045, stepRun + 0.04), woodMat);
    tread.position.set(0, h + 0.02, z);
    g.add(block, tread);
  }

  // Right-side newel posts + handrail
  const postLow = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.86, 0.1), railMat);
  postLow.position.set(0.58, 0.43, 0);
  const postHigh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.96, 0.1), railMat);
  postHigh.position.set(0.58, steps * stepRise + 0.42, (steps - 1) * stepRun);

  const railLen = Math.hypot((steps - 1) * stepRun, steps * stepRise);
  const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, railLen + 0.16), railMat);
  rail.position.set(0.58, 0.82 + (steps * stepRise) * 0.45, ((steps - 1) * stepRun) * 0.5);
  rail.rotation.x = -Math.atan2(steps * stepRise, (steps - 1) * stepRun);

  g.add(postLow, postHigh, rail);
  g.position.set(0, 0, 0.32);
  enableShadows(g, true, true);
  return g;
}

function buildPushBlockProp(): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: '#647082', roughness: 0.86, flatShading: true });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#475161', roughness: 0.9, flatShading: true });
  const runeMat = new THREE.MeshStandardMaterial({
    color: '#22D3EE',
    emissive: '#0891B2',
    emissiveIntensity: 0.9,
    roughness: 0.25,
  });

  // 1.16m cube (halfSize 0.58) so center at z=1.08 places front contact face at z=0.50
  const core = new THREE.Mesh(new THREE.BoxGeometry(1.12, 1.14, 1.12), bodyMat);
  core.position.y = 0.57;
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.14, 1.22), trimMat);
  plinth.position.y = 0.07;
  const crown = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.12, 1.22), trimMat);
  crown.position.y = 1.12;

  const runeRing = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.032, 8, 16), runeMat);
  runeRing.position.set(0, 0.62, -0.57);
  const runeCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), runeMat);
  runeCore.position.set(0, 0.62, -0.57);

  g.add(core, plinth, crown, runeRing, runeCore);
  g.position.set(0, 0, 1.08);
  enableShadows(g, true, true);
  return g;
}

function buildEarthMoundProp(): THREE.Group {
  const g = new THREE.Group();
  const dirtMat = new THREE.MeshStandardMaterial({ color: '#6A472B', roughness: 0.95 });
  const darkLoamMat = new THREE.MeshStandardMaterial({ color: '#472E1A', roughness: 0.96 });
  const pebbleMat = new THREE.MeshStandardMaterial({ color: '#8A909B', roughness: 0.88, flatShading: true });

  const outerRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.38, 0.09, 8, 18),
    dirtMat
  );
  outerRim.rotation.x = Math.PI / 2;
  outerRim.scale.set(1.12, 1, 0.72);
  outerRim.position.set(0, 0.06, 0);

  const pitFloor = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.3, 0.03, 14), darkLoamMat);
  pitFloor.position.set(0, 0.015, 0);

  const moundL = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), dirtMat);
  moundL.scale.set(1.2, 0.82, 0.95);
  moundL.position.set(-0.26, 0.02, 0.14);

  const moundR = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), darkLoamMat);
  moundR.scale.set(1.1, 0.78, 1.05);
  moundR.position.set(0.28, 0.02, 0.1);

  for (const [px, pz, r] of [
    [-0.14, -0.26, 0.045],
    [0.2, -0.22, 0.038],
    [0.06, 0.34, 0.05],
  ]) {
    const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), pebbleMat);
    stone.position.set(px, r * 0.7, pz);
    g.add(stone);
  }

  g.add(outerRim, pitFloor, moundL, moundR);
  g.position.set(0, 0, 0.76);
  enableShadows(g, true, true);
  return g;
}

function buildSittingStumpProp(): THREE.Group {
  const g = new THREE.Group();
  const atlas = getTerrainTextureAtlas();
  const barkMat = new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    map: atlas.oakBark,
    bumpMap: atlas.oakBarkBump,
    bumpScale: 0.14,
    roughness: 0.9,
  });
  const topMat = new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    map: atlas.woodRings,
    roughness: 0.82,
  });

  // Fluted seat stump directly beneath character's sitting pose (hipsOffsetY ~ -0.32)
  const stumpGeo = createFlutedStumpGeometry(0.26, 0.36, 0.46);
  const stump = new THREE.Mesh(stumpGeo, [barkMat, topMat, barkMat]);
  stump.position.y = 0.23;

  const mossPatch = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.11, 0),
    new THREE.MeshStandardMaterial({ color: '#538243', roughness: 0.9 })
  );
  mossPatch.scale.set(1.2, 0.45, 0.9);
  mossPatch.position.set(0.26, 0.06, -0.08);

  const mushroom = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.015, 0.03, 7),
    new THREE.MeshStandardMaterial({ color: '#F3C68F', roughness: 0.78 })
  );
  mushroom.position.set(-0.27, 0.18, 0.08);

  g.add(stump, mossPatch, mushroom);
  g.position.set(0, 0, -0.06);
  enableShadows(g, true, true);
  return g;
}

function buildFirewoodPileProp(): THREE.Group {
  const g = new THREE.Group();
  const atlas = getTerrainTextureAtlas();
  const barkMat = new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    map: atlas.oakBark,
    roughness: 0.9,
  });
  const cutMat = new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    map: atlas.woodRings,
    roughness: 0.82,
  });
  const rackMat = makeDarkWoodMat('#4B2D1A', 0.88);

  // Ground timber rails
  for (const sx of [-0.22, 0.22]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, 0.66), rackMat);
    rail.position.set(sx, 0.035, 0);
    g.add(rail);
  }

  // Stacked firewood pyramid
  const rows = [
    { y: 0.14, zs: [-0.2, 0, 0.2] },
    { y: 0.28, zs: [-0.1, 0.1] },
    { y: 0.41, zs: [0] },
  ];
  for (const row of rows) {
    for (const lz of row.zs) {
      const log = new THREE.Mesh(
        new THREE.CylinderGeometry(0.088, 0.094, 0.62, 8),
        [barkMat, cutMat, cutMat]
      );
      log.rotation.z = Math.PI / 2;
      log.position.set(0, row.y, lz);
      g.add(log);
    }
  }

  g.position.set(0, 0, 0.78);
  enableShadows(g, true, true);
  return g;
}

function buildFruitTreeProp(): THREE.Group {
  const g = new THREE.Group();
  const atlas = getTerrainTextureAtlas();
  const barkMat = new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    map: atlas.oakBark,
    bumpMap: atlas.oakBarkBump,
    bumpScale: 0.14,
    roughness: 0.9,
  });
  const leafMat = new THREE.MeshStandardMaterial({
    color: '#5B9A42',
    map: atlas.oakLeaves,
    bumpMap: atlas.oakLeavesBump,
    bumpScale: 0.1,
    roughness: 0.8,
  });
  const appleMat = new THREE.MeshStandardMaterial({
    color: '#DC2626',
    roughness: 0.3,
    metalness: 0.05,
  });

  const trunkGeo = createOrganicTrunkGeometry({
    rTop: 0.14,
    rBottom: 0.24,
    height: 2.15,
    yOffset: 0,
    radialSegs: 12,
    heightSegs: 6,
    rootFlare: 0.28,
    curveX: 0.04,
    curveZ: -0.05,
    branches: [
      { startY: 1.48, length: 0.72, rBottom: 0.085, rTop: 0.04, tilt: 0.78, yaw: -Math.PI * 0.5 },
      { startY: 1.65, length: 0.68, rBottom: 0.08, rTop: 0.036, tilt: 0.65, yaw: 0.7 },
    ],
  });
  const trunk = new THREE.Mesh(trunkGeo, barkMat);

  const canopyMain = new THREE.Mesh(
    createSculptedCanopyLobeGeometry(0.95, 0.82, 0.76, 0.9, 1.4, 14, 10, 2.2, 1.5),
    leafMat
  );
  canopyMain.position.set(0, 2.42, -0.06);

  const canopyFront = new THREE.Mesh(
    createSculptedCanopyLobeGeometry(0.68, 0.64, 0.62, 0.7, 3.3, 12, 8, 1.9, 1.4),
    leafMat
  );
  canopyFront.position.set(0, 1.96, -0.46);

  const canopySide = new THREE.Mesh(
    createSculptedCanopyLobeGeometry(0.66, 0.62, 0.6, 0.68, 5.2, 12, 8, 1.9, 1.4),
    leafMat
  );
  canopySide.position.set(0.54, 2.14, 0.16);

  g.add(trunk, canopyMain, canopyFront, canopySide);

  // Reachable hanging apples on the -Z front canopy facing the character (z ~ 0.54 world)
  for (const [ax, ay, az] of [
    [-0.14, 1.54, -0.58],
    [0.16, 1.62, -0.52],
    [0.02, 1.78, -0.66],
    [0.44, 1.8, -0.14],
  ]) {
    const apple = new THREE.Mesh(new THREE.SphereGeometry(0.082, 10, 9), appleMat);
    apple.position.set(ax, ay, az);
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.008, 0.008, 0.06, 5),
      makeDarkWoodMat('#4F311C')
    );
    stem.position.set(ax, ay + 0.09, az);
    g.add(apple, stem);
  }

  g.position.set(0, 0, 1.12);
  enableShadows(g, true, true);
  return g;
}

function buildGardenPatchProp(): THREE.Group {
  const g = new THREE.Group();
  const cedarMat = makeWoodMat('#936038', 0.84);
  const soilMat = new THREE.MeshStandardMaterial({ color: '#4B3220', roughness: 0.96 });
  const leafMat = new THREE.MeshStandardMaterial({ color: '#4C9A46', roughness: 0.72 });
  const petalMat = new THREE.MeshStandardMaterial({ color: '#F59E0B', roughness: 0.48 });

  const frame = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.16, 0.92), cedarMat);
  frame.position.y = 0.08;
  const soil = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.14, 0.78), soilMat);
  soil.position.y = 0.1;
  g.add(frame, soil);

  for (const rx of [-0.32, 0, 0.32]) {
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 0.7), soilMat);
    ridge.position.set(rx, 0.17, 0);
    g.add(ridge);

    for (const rz of [-0.22, 0, 0.22]) {
      const tuft = new THREE.Mesh(new THREE.DodecahedronGeometry(0.075, 0), leafMat);
      tuft.scale.set(1.1, 0.85, 1.1);
      tuft.position.set(rx, 0.23, rz);
      g.add(tuft);
      if (rx === 0) {
        const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.036, 7, 6), petalMat);
        bloom.position.set(rx, 0.3, rz);
        g.add(bloom);
      }
    }
  }

  g.position.set(0, 0, 0.86);
  enableShadows(g, true, true);
  return g;
}

function buildLeapingFishStageProp(): THREE.Group {
  const g = new THREE.Group();
  const waterMat = new THREE.MeshStandardMaterial({
    color: '#0EA5E9',
    roughness: 0.18,
    metalness: 0.15,
    transparent: true,
    opacity: 0.65,
  });
  const rippleMat = new THREE.MeshBasicMaterial({
    color: '#BAE6FD',
    transparent: true,
    opacity: 0.75,
    side: THREE.DoubleSide,
  });

  const pool = new THREE.Mesh(new THREE.CircleGeometry(0.68, 28), waterMat);
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = 0.012;

  const ringInner = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.27, 24), rippleMat);
  ringInner.rotation.x = -Math.PI / 2;
  ringInner.position.y = 0.018;
  ringInner.name = 'FishingRippleInner';

  const ringOuter = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.49, 24), rippleMat);
  ringOuter.rotation.x = -Math.PI / 2;
  ringOuter.position.y = 0.017;
  ringOuter.name = 'FishingRippleOuter';

  const fish = buildLeapingFishMesh('#38BDF8');
  fish.scale.setScalar(0.85);
  fish.position.set(0, 0.36, 0);
  fish.name = 'FishingLeapingFish';

  g.add(pool, ringInner, ringOuter, fish);
  g.userData.leapingFishMesh = fish;
  g.userData.rippleInner = ringInner;
  g.userData.rippleOuter = ringOuter;
  g.position.set(0, 0, 1.82);
  enableShadows(g, true, false);
  return g;
}

function buildStandInCharacterProp(previewSlot: CustomClipSlot): THREE.Group {
  const g = new THREE.Group();
  const npcRig: HeroRig = buildProceduralNpcRig('#E86F52');
  npcRig.group.rotation.y = Math.PI;
  const dist = previewSlot === 'hug' ? 0.64 : 1.04;
  g.position.set(0, 0, dist);
  g.add(npcRig.group);
  g.userData.standInNpc = npcRig;
  enableShadows(g, true, true);
  return g;
}

function buildRidingHorseProp(): THREE.Group {
  const g = new THREE.Group();
  const horse = buildStudioRidingHorseMesh();
  g.add(horse.root);
  g.userData.ridingHorseRig = {
    headPivot: horse.headPivot,
    tailPivot: horse.tailPivot,
  };
  enableShadows(g, true, true);
  return g;
}

export function buildStudioInteractedObjectGroup(opts: {
  interactedObjectId?: string;
  charScale: number;
  previewSlot: CustomClipSlot;
  visualStyle: VisualStyleId;
}): THREE.Group | null {
  const { interactedObjectId, charScale, previewSlot, visualStyle } = opts;
  if (!interactedObjectId || interactedObjectId === 'none') return null;

  let group: THREE.Group | null = null;
  switch (interactedObjectId as Exclude<StudioInteractedObjectId, 'none'>) {
    case 'standInCharacter':
      group = buildStandInCharacterProp(previewSlot);
      break;
    case 'choppingLog':
      group = buildChoppingLogProp();
      break;
    case 'lever':
      group = buildPullLeverProp();
      break;
    case 'rope':
      group = buildPullRopeProp();
      break;
    case 'bed':
      group = buildTimberBedProp();
      break;
    case 'heavyCrate':
      group = buildGroundCrateProp();
      break;
    case 'boulder':
      group = buildGroundBoulderProp();
      break;
    case 'rock':
      group = buildGroundRockProp();
      break;
    case 'ladder':
      group = buildLadderProp();
      break;
    case 'vine':
      group = buildVineProp();
      break;
    case 'stairs':
      group = buildStairsProp();
      break;
    case 'pushBlock':
      group = buildPushBlockProp();
      break;
    case 'earthMound':
      group = buildEarthMoundProp();
      break;
    case 'stump':
      group = buildSittingStumpProp();
      break;
    case 'firewoodPile':
      group = buildFirewoodPileProp();
      break;
    case 'fruitTree':
      group = buildFruitTreeProp();
      break;
    case 'gardenPatch':
      group = buildGardenPatchProp();
      break;
    case 'leapingFish':
      group = buildLeapingFishStageProp();
      break;
    case 'ridingHorse':
      group = buildRidingHorseProp();
      break;
  }

  if (!group) return null;
  group.scale.multiplyScalar(charScale);
  group.position.multiplyScalar(charScale);
  group.name = `StudioInteracted:${interactedObjectId}`;
  applyBotwStyleToObject(group, visualStyle, { skipWorldSnow: true });
  return group;
}

export function updateStudioPropsTick(
  interactedContainer: THREE.Group,
  runtime: StudioActorRuntime | null,
  elapsedSec: number,
  previewSlot?: CustomClipSlot,
  previewTimeNorm?: number
): void {
  const child = interactedContainer.children[0];
  if (child) {
    const fish = child.userData.leapingFishMesh as THREE.Object3D | undefined;
    if (fish) {
      const arc = Math.abs(Math.sin(elapsedSec * 2.15));
      fish.position.y = 0.08 + arc * 0.42;
      fish.rotation.x = Math.cos(elapsedSec * 2.15) * 0.55;
      const rIn = child.userData.rippleInner as THREE.Mesh | undefined;
      const rOut = child.userData.rippleOuter as THREE.Mesh | undefined;
      if (rIn) {
        const sIn = 0.8 + ((elapsedSec * 0.8) % 1) * 0.65;
        rIn.scale.setScalar(sIn);
      }
      if (rOut) {
        const sOut = 0.75 + (((elapsedSec * 0.8 + 0.5) % 1) * 0.65);
        rOut.scale.setScalar(sOut);
      }
    }

    const npcRig = child.userData.standInNpc as HeroRig | undefined;
    if (npcRig) {
      const breathe = Math.sin(elapsedSec * 2.2) * 0.014;
      npcRig.bodyPivot.position.y = 0.72 + breathe;
      npcRig.armL.rotation.x = 0.04 + Math.sin(elapsedSec * 1.4) * 0.04;
      npcRig.armR.rotation.x = 0.04 - Math.sin(elapsedSec * 1.4) * 0.04;
      npcRig.armL.rotation.z = 0.14;
      npcRig.armR.rotation.z = -0.14;
    }

    const ridingHorse = child.userData.ridingHorseRig as
      | { headPivot: THREE.Object3D; tailPivot: THREE.Object3D }
      | undefined;
    if (ridingHorse) {
      ridingHorse.headPivot.rotation.x = Math.sin(elapsedSec * 1.45) * 0.04;
      ridingHorse.headPivot.rotation.y = Math.sin(elapsedSec * 0.85) * 0.06;
      ridingHorse.tailPivot.rotation.z = Math.sin(elapsedSec * 2.1) * 0.14;
      ridingHorse.tailPivot.rotation.x = 0.06 + Math.cos(elapsedSec * 1.6) * 0.04;
    }
  }

  const held = runtime?.studioHeldGroup;
  if (held) {
    const pivot = held.getObjectByName('FishingLinePivot');
    if (pivot) {
      pivot.rotation.z = Math.sin(elapsedSec * 2.4) * 0.08;
      pivot.rotation.x = Math.cos(elapsedSec * 1.9) * 0.06;
    }

    let bowString: THREE.Line | undefined;
    let bowArrow: THREE.Group | undefined;
    held.traverse((o) => {
      if (o.userData?.bowStringLine) bowString = o.userData.bowStringLine as THREE.Line;
      if (o.userData?.bowArrowGroup) bowArrow = o.userData.bowArrowGroup as THREE.Group;
    });
    if (bowString) {
      let draw = 0.2;
      let fired = false;
      if (previewSlot === 'bowPull') {
        const tN = typeof previewTimeNorm === 'number' ? previewTimeNorm : ((elapsedSec * 0.8) % 1);
        if (tN < 0.7) {
          draw = THREE.MathUtils.clamp(tN / 0.65, 0, 1);
        } else {
          draw = Math.max(0, 1 - (tN - 0.7) / 0.14);
          fired = tN >= 0.72 && tN <= 0.96;
        }
      }
      const posAttr = bowString.geometry.getAttribute('position') as THREE.BufferAttribute;
      if (posAttr) {
        posAttr.setZ(1, THREE.MathUtils.lerp(-0.18, -0.44, draw));
        posAttr.needsUpdate = true;
      }
      if (bowArrow) {
        bowArrow.visible = !fired;
        bowArrow.position.z = THREE.MathUtils.lerp(0, -0.26, draw);
      }
    }

    let throwable: THREE.Object3D | undefined;
    held.traverse((o) => {
      if (o.userData?.throwableProp) throwable = o;
    });
    if (throwable) {
      if (previewSlot === 'throw' && typeof previewTimeNorm === 'number') {
        const released = previewTimeNorm >= 0.56 && previewTimeNorm <= 0.94;
        throwable.visible = !released;
      } else {
        throwable.visible = true;
      }
    }

    alignTwoHandPoleTool(runtime);
  }
}

const _poleUpperPos = new THREE.Vector3();
const _poleLowerPos = new THREE.Vector3();
const _poleZAxis = new THREE.Vector3();
const _poleXAxis = new THREE.Vector3();
const _poleYAxis = new THREE.Vector3();
const _poleWorldUp = new THREE.Vector3(0, 1, 0);
const _poleWorldMat = new THREE.Matrix4();
const _poleWorldQuat = new THREE.Quaternion();
const _poleParentQuat = new THREE.Quaternion();

/**
 * Dynamically aligns long two-handed pole tools (rake, hoe, broom, shovel) so the shaft
 * runs from the upper Right Hand Grip Pocket straight through the lower Left Hand Grip Pocket
 * and downward to the ground, with the crossbar / blade level with the ground plane.
 */
export function alignTwoHandPoleTool(runtime?: StudioActorRuntime | null): void {
  const held = runtime?.studioHeldGroup;
  if (!held || !runtime) return;

  let poleInner: THREE.Object3D | undefined;
  held.traverse((o) => {
    if (o.userData?.twoHandPoleTool) poleInner = o;
  });
  if (!poleInner || !poleInner.parent) return;

  // Respect explicit user rotation edits on the prop grip pivot
  const pivot = runtime.activePropPivot;
  if (
    pivot &&
    Math.abs(pivot.rotation.x) + Math.abs(pivot.rotation.y) + Math.abs(pivot.rotation.z) > 0.015
  ) {
    return;
  }

  const rightPocket = resolveAttachmentBone(runtime, 'rightHand');
  const leftPocket = resolveAttachmentBone(runtime, 'leftHand');
  if (!rightPocket || !leftPocket || rightPocket === leftPocket) return;

  runtime.instance.group.updateMatrixWorld(true);
  rightPocket.getWorldPosition(_poleUpperPos);
  leftPocket.getWorldPosition(_poleLowerPos);

  _poleZAxis.subVectors(_poleLowerPos, _poleUpperPos);
  const handSpan = _poleZAxis.length();
  if (handSpan < 0.06) return;
  _poleZAxis.divideScalar(handSpan);

  // If left hand is way above right hand (rare inverted pose), still aim downward toward the ground
  if (_poleZAxis.y > 0.25) {
    _poleZAxis.negate();
  }

  // Keep working head (rake crossbar / hoe blade / broom fan) level horizontally (+X) with tines/blade (-Y) digging into ground
  _poleXAxis.crossVectors(_poleWorldUp, _poleZAxis);
  if (_poleXAxis.lengthSq() < 1e-4) {
    _poleXAxis.set(1, 0, 0);
  } else {
    _poleXAxis.normalize();
  }
  _poleYAxis.crossVectors(_poleZAxis, _poleXAxis).normalize();

  _poleWorldMat.makeBasis(_poleXAxis, _poleYAxis, _poleZAxis);
  _poleWorldQuat.setFromRotationMatrix(_poleWorldMat);

  // Convert desired world orientation into poleInner's parent local space
  poleInner.parent.updateWorldMatrix(true, false);
  poleInner.parent.getWorldQuaternion(_poleParentQuat);
  poleInner.quaternion.copy(_poleParentQuat).invert().multiply(_poleWorldQuat);
}


import * as THREE from 'three';
import type { LevelEntity } from '../../types/maker';
import type { WalkInBuildingSpec } from '../../utils/terrain/core';
import {
  getStorybookTextures,
  type StorybookTexturePack,
} from '../architecture/storybookTextures';
import {
  buildStylizedChimneySmokePuffs,
  type StorybookSmokePuffHandle,
  type StorybookClothSwayHandle,
} from '../architecture/storybookBuildingDetails';
import { buildSurfaceVinesGroup } from '../foliage/surfaceVinesBuilder';
import type { SurfaceVineStroke } from '../../types/maker';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Creates an organic curved stone cylinder with flared base, soft taper, and slight organic bulge.
 */
function createOrganicTowerGeometry(
  radiusBottom: number,
  radiusTop: number,
  height: number,
  segments = 24
): THREE.BufferGeometry {
  const safeH = Math.max(0.001, height);
  const geo = new THREE.CylinderGeometry(radiusTop, radiusBottom, safeH, segments, 12, true);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  const halfH = safeH * 0.5;

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const ny = THREE.MathUtils.clamp((v.y + halfH) / safeH, 0, 1); // 0 at bottom, 1 at top
    // Base plinth flare (bottom 20% flares outward)
    if (ny < 0.22) {
      const f = 1 - ny / 0.22;
      const flare = 1 + f * f * 0.18;
      v.x *= flare;
      v.z *= flare;
    }
    // Subtle organic waist taper and storybook bulge
    const bulge = Math.sin(ny * Math.PI) * 0.06;
    v.x *= 1 + bulge;
    v.z *= 1 + bulge;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds a storybook flared skirt roof bowing wide at the eaves with exposed wooden rafters.
 */
function createFlaredConicalRoofGeometry(
  bottomR: number,
  _topR: number,
  height: number,
  eaveFlare = 0.45,
  segments = 24
): THREE.BufferGeometry {
  const safeH = Math.max(0.001, height);
  const geo = new THREE.ConeGeometry(bottomR + eaveFlare, safeH, segments, 10, true);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  const halfH = safeH * 0.5;

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const ny = THREE.MathUtils.clamp((v.y + halfH) / safeH, 0, 1); // 0 at bottom, 1 at apex
    // Flared skirt curve: bows outward near eaves, slightly sagged pitch in middle
    const rCurrent = Math.hypot(v.x, v.z);
    if (rCurrent > 0.001) {
      const angle = Math.atan2(v.z, v.x);
      const targetR = bottomR * (1 - ny) + (1 - Math.sqrt(ny)) * eaveFlare;
      v.x = Math.cos(angle) * targetR;
      v.z = Math.sin(angle) * targetR;
    }
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds the complete Storybook Hilltop Castle:
 * - Enterable arched Gatehouse with portcullis, stone flanker towers, and pennant flags
 * - Open cobblestone Inner Courtyard with stone well, weapon training racks, and rampart stairs
 * - Enclosed Great Hall with massive hearth fireplace, banquet feast table, Lord's dais, and sightline bay windows
 * - Upper Solar / Lord's Chamber with canopy bed, study desk, library bookshelf, and vista balcony
 * - Subterranean Dungeon entered via winding stone staircase, featuring damp vaulted stone corridors,
 *   3 iron-barred jail cells with skeleton, chains, barrels, guard table, and flickering amber torchlight pools.
 */
export function buildStorybookCastleMesh(
  entity: LevelEntity,
  spec: WalkInBuildingSpec
): THREE.Group {
  const root = new THREE.Group();
  const s = Math.max(0.65, entity.scale ?? 1);
  const halfW = spec.halfW / s; // 9.2
  const halfD = spec.halfD / s; // 11.2
  const floorY = spec.floorOffset; // 0.16
  const wallH = 6.8;
  const dungeonDepth = 5.8;
  const dungeonFloorY = floorY - dungeonDepth; // -5.64

  let entitySeed = 42;
  const seedKey = `${entity.id}:${entity.name}:${Math.round(entity.position.x)}`;
  for (let i = 0; i < seedKey.length; i++) {
    entitySeed = (entitySeed * 31 + seedKey.charCodeAt(i)) & 0x7fffffff;
  }
  const rng = mulberry32(entitySeed);

  const texPack: StorybookTexturePack = getStorybookTextures();

  // Materials
  const stoneMat = new THREE.MeshStandardMaterial({
    map: texPack.stoneMap,
    bumpMap: texPack.stoneBump,
    bumpScale: 0.04,
    color: '#9E988E',
    roughness: 0.88,
  });

  const darkStoneMat = new THREE.MeshStandardMaterial({
    map: texPack.stoneMap,
    bumpMap: texPack.stoneBump,
    bumpScale: 0.05,
    color: '#55585E',
    roughness: 0.92,
  });

  const dampDungeonFloorMat = new THREE.MeshStandardMaterial({
    map: texPack.stoneMap,
    bumpMap: texPack.stoneBump,
    bumpScale: 0.06,
    color: '#3E4247',
    roughness: 0.78, // slight sheen from dungeon moisture
  });

  const timberMat = new THREE.MeshStandardMaterial({
    map: texPack.timberMap,
    bumpMap: texPack.timberBump,
    bumpScale: 0.04,
    color: '#5C3E25',
    roughness: 0.82,
  });

  const plasterMat = new THREE.MeshStandardMaterial({
    map: texPack.plasterMap,
    bumpMap: texPack.plasterBump,
    bumpScale: 0.03,
    color: '#EDE2D0',
    roughness: 0.9,
  });

  const roofTerracottaMat = new THREE.MeshStandardMaterial({
    map: texPack.roofMap,
    color: '#B24B32',
    roughness: 0.76,
  });

  const roofPlumMat = new THREE.MeshStandardMaterial({
    map: texPack.roofMap,
    color: '#63455E',
    roughness: 0.78,
  });

  const roofSlateMat = new THREE.MeshStandardMaterial({
    map: texPack.roofMap,
    color: '#4B5966',
    roughness: 0.82,
  });

  const ironMat = new THREE.MeshStandardMaterial({
    color: '#25262A',
    roughness: 0.65,
    metalness: 0.55,
  });

  const woodPlankMat = new THREE.MeshStandardMaterial({
    map: texPack.timberMap,
    color: '#7D5735',
    roughness: 0.85,
  });

  const goldBrassMat = new THREE.MeshStandardMaterial({
    color: '#D4A038',
    roughness: 0.42,
    metalness: 0.75,
  });

  const glassMat = new THREE.MeshStandardMaterial({
    color: '#DCEBF2',
    roughness: 0.2,
    transparent: true,
    opacity: 0.55,
  });

  const crimsonVelvetMat = new THREE.MeshStandardMaterial({
    color: '#8E1825',
    roughness: 0.85,
  });

  const strawMat = new THREE.MeshStandardMaterial({
    color: '#A89962',
    roughness: 0.95,
  });

  const boneMat = new THREE.MeshStandardMaterial({
    color: '#DCD6C8',
    roughness: 0.75,
  });

  const swayingClothItems: StorybookClothSwayHandle[] = [];
  let smokePuffs: StorybookSmokePuffHandle[] = [];

  // =========================================================================
  // 1. GROUND FLOORS (COURTYARD COBBLESTONE & GREAT HALL TIMBER PLANKS)
  // =========================================================================
  // Courtyard flagstones (lz: 2.2 to 11.0, lx: -8.5 to 8.5)
  const courtyardFloorGeo = new THREE.BoxGeometry(halfW * 2 - 0.4, 0.28, 8.8);
  const courtyardFloorMesh = new THREE.Mesh(courtyardFloorGeo, stoneMat);
  courtyardFloorMesh.position.set(0, floorY - 0.12, 6.6);
  courtyardFloorMesh.receiveShadow = true;
  root.add(courtyardFloorMesh);

  // Great Hall wood plank floor (lz: -10.0 to 2.2, lx: -8.5 to 8.5)
  // Leaves an opening for the descending dungeon stairwell at (lx: -7.8 to -5.8, lz: 1.6 to -4.6)
  const hallMainFloorGeo = new THREE.BoxGeometry(halfW * 2 - 0.4, 0.28, 12.2);
  const hallMainFloorMesh = new THREE.Mesh(hallMainFloorGeo, woodPlankMat);
  hallMainFloorMesh.position.set(0, floorY - 0.12, -3.9);
  hallMainFloorMesh.receiveShadow = true;
  root.add(hallMainFloorMesh);

  // =========================================================================
  // 2. CURTAIN WALLS & ROUND CORNER TOWERS
  // =========================================================================
  const curtainWallGroup = new THREE.Group();

  // Left Outer Curtain Wall (West): lx = -halfW
  const leftWallGeo = new THREE.BoxGeometry(0.85, wallH, halfD * 2 - 4.5);
  const leftWallMesh = new THREE.Mesh(leftWallGeo, stoneMat);
  leftWallMesh.position.set(-halfW + 0.42, wallH * 0.5, 0);
  leftWallMesh.castShadow = true;
  leftWallMesh.receiveShadow = true;
  curtainWallGroup.add(leftWallMesh);

  // Right Outer Curtain Wall (East): lx = +halfW
  const rightWallGeo = new THREE.BoxGeometry(0.85, wallH, halfD * 2 - 4.5);
  const rightWallMesh = new THREE.Mesh(rightWallGeo, stoneMat);
  rightWallMesh.position.set(halfW - 0.42, wallH * 0.5, 0);
  rightWallMesh.castShadow = true;
  rightWallMesh.receiveShadow = true;
  curtainWallGroup.add(rightWallMesh);

  // Rear Outer Curtain Wall (South): lz = -halfD
  const backWallGeo = new THREE.BoxGeometry(halfW * 2 - 4.5, wallH, 0.85);
  const backWallMesh = new THREE.Mesh(backWallGeo, stoneMat);
  backWallMesh.position.set(0, wallH * 0.5, -halfD + 0.42);
  backWallMesh.castShadow = true;
  backWallMesh.receiveShadow = true;
  curtainWallGroup.add(backWallMesh);

  // Front Curtain Wall Left of Gatehouse: lx from -halfW to -2.4 at lz = +halfD
  const frontLeftWallW = halfW - 2.4 - 1.8;
  const frontLeftWallGeo = new THREE.BoxGeometry(frontLeftWallW, wallH, 0.85);
  const frontLeftWallMesh = new THREE.Mesh(frontLeftWallGeo, stoneMat);
  frontLeftWallMesh.position.set(-2.4 - frontLeftWallW * 0.5, wallH * 0.5, halfD - 0.42);
  frontLeftWallMesh.castShadow = true;
  frontLeftWallMesh.receiveShadow = true;
  curtainWallGroup.add(frontLeftWallMesh);

  // Front Curtain Wall Right of Gatehouse: lx from +2.4 to +halfW at lz = +halfD
  const frontRightWallGeo = new THREE.BoxGeometry(frontLeftWallW, wallH, 0.85);
  const frontRightWallMesh = new THREE.Mesh(frontRightWallGeo, stoneMat);
  frontRightWallMesh.position.set(2.4 + frontLeftWallW * 0.5, wallH * 0.5, halfD - 0.42);
  frontRightWallMesh.castShadow = true;
  frontRightWallMesh.receiveShadow = true;
  curtainWallGroup.add(frontRightWallMesh);

  // Wall-Walk Battlements / Parapets along top of curtain walls
  const wallWalkGeo = new THREE.BoxGeometry(1.4, 0.35, halfD * 2 - 5.0);
  const leftWallWalk = new THREE.Mesh(wallWalkGeo, stoneMat);
  leftWallWalk.position.set(-halfW + 0.7, wallH - 0.15, 0);
  curtainWallGroup.add(leftWallWalk);

  // Merlons along left curtain top
  for (let z = -halfD + 3.2; z <= halfD - 3.2; z += 1.8) {
    const merlonGeo = new THREE.BoxGeometry(0.35, 1.1, 1.0);
    const merlon = new THREE.Mesh(merlonGeo, stoneMat);
    merlon.position.set(-halfW + 0.18, wallH + 0.55, z);
    merlon.castShadow = true;
    curtainWallGroup.add(merlon);
  }

  // Merlons along right curtain top
  for (let z = -halfD + 3.2; z <= halfD - 3.2; z += 1.8) {
    const merlonGeo = new THREE.BoxGeometry(0.35, 1.1, 1.0);
    const merlon = new THREE.Mesh(merlonGeo, stoneMat);
    merlon.position.set(halfW - 0.18, wallH + 0.55, z);
    merlon.castShadow = true;
    curtainWallGroup.add(merlon);
  }

  // 4 Asymmetrical Storybook Corner Towers
  const towers = [
    {
      name: 'NorthWestGateTower',
      x: -halfW + 1.2,
      z: halfD - 1.2,
      rB: 2.5,
      rT: 2.3,
      h: 11.2,
      roofMat: roofTerracottaMat,
      roofH: 4.8,
      roofFlare: 0.55,
      pennantColor: '#8E1825',
    },
    {
      name: 'NorthEastOverlookTower', // Taller overlook watchtower facing the village!
      x: halfW - 1.2,
      z: halfD - 1.2,
      rB: 2.6,
      rT: 2.35,
      h: 13.8,
      roofMat: roofPlumMat,
      roofH: 5.6,
      roofFlare: 0.65,
      pennantColor: '#D4A038',
    },
    {
      name: 'SouthWestKeepTower',
      x: -halfW + 1.2,
      z: -halfD + 1.2,
      rB: 2.8,
      rT: 2.5,
      h: 12.0,
      roofMat: roofSlateMat,
      roofH: 4.8,
      roofFlare: 0.5,
      pennantColor: '#285888',
    },
    {
      name: 'SouthEastSolarTower',
      x: halfW - 1.2,
      z: -halfD + 1.2,
      rB: 2.7,
      rT: 2.45,
      h: 12.6,
      roofMat: roofTerracottaMat,
      roofH: 5.0,
      roofFlare: 0.55,
      pennantColor: '#8E1825',
    },
  ];

  for (const tw of towers) {
    const twGroup = new THREE.Group();
    twGroup.position.set(tw.x, 0, tw.z);

    // Stone shaft
    const shaftGeo = createOrganicTowerGeometry(tw.rB, tw.rT, tw.h, 24);
    const shaftMesh = new THREE.Mesh(shaftGeo, stoneMat);
    shaftMesh.position.y = tw.h * 0.5;
    shaftMesh.castShadow = true;
    shaftMesh.receiveShadow = true;
    twGroup.add(shaftMesh);

    // Machicolation corbel ring under crenellations
    const corbelRingGeo = new THREE.CylinderGeometry(tw.rT + 0.45, tw.rT + 0.1, 0.8, 24);
    const corbelRing = new THREE.Mesh(corbelRingGeo, stoneMat);
    corbelRing.position.y = tw.h + 0.4;
    corbelRing.castShadow = true;
    twGroup.add(corbelRing);

    // Crenellated crown merlons
    const crownR = tw.rT + 0.4;
    for (let a = 0; a < 8; a++) {
      const angle = (a / 8) * Math.PI * 2;
      const merlonGeo = new THREE.BoxGeometry(0.7, 0.95, 0.4);
      const merlon = new THREE.Mesh(merlonGeo, stoneMat);
      merlon.position.set(Math.cos(angle) * crownR, tw.h + 1.15, Math.sin(angle) * crownR);
      merlon.rotation.y = -angle + Math.PI * 0.5;
      merlon.castShadow = true;
      twGroup.add(merlon);
    }

    // Flared skirt conical roof bowing wide at eaves
    const roofGeo = createFlaredConicalRoofGeometry(tw.rT + 0.25, 0.05, tw.roofH, tw.roofFlare, 24);
    const roofMesh = new THREE.Mesh(roofGeo, tw.roofMat);
    roofMesh.position.y = tw.h + 1.0 + tw.roofH * 0.5;
    roofMesh.castShadow = true;
    twGroup.add(roofMesh);

    // Brass apex spire & swaying pennant flag
    const spireGeo = new THREE.CylinderGeometry(0.04, 0.08, 1.6, 8);
    const spireMesh = new THREE.Mesh(spireGeo, goldBrassMat);
    spireMesh.position.y = tw.h + 1.0 + tw.roofH + 0.8;
    twGroup.add(spireMesh);

    // Cloth pennant flag
    const flagGeo = new THREE.PlaneGeometry(1.2, 0.55);
    const flagMat = new THREE.MeshStandardMaterial({
      color: tw.pennantColor,
      side: THREE.DoubleSide,
      roughness: 0.85,
    });
    const flagMesh = new THREE.Mesh(flagGeo, flagMat);
    flagMesh.position.set(0.65, tw.h + 1.0 + tw.roofH + 1.15, 0);
    flagMesh.castShadow = true;
    twGroup.add(flagMesh);

    swayingClothItems.push({
      mesh: flagMesh,
      phase: rng() * Math.PI * 2,
      amp: 0.25,
      axis: 'x',
    });

    curtainWallGroup.add(twGroup);
  }

  root.add(curtainWallGroup);

  // =========================================================================
  // 3. ENTERABLE GATEHOUSE & COURTYARD PORTAL
  // =========================================================================
  const gatehouseGroup = new THREE.Group();
  gatehouseGroup.position.set(0, 0, halfD);

  // Gatehouse stone arch lintel (voussoirs) spanning between front curtain walls
  const archHeaderGeo = new THREE.BoxGeometry(4.8, 1.8, 1.2);
  const archHeader = new THREE.Mesh(archHeaderGeo, stoneMat);
  archHeader.position.set(0, 4.4, -0.4);
  archHeader.castShadow = true;
  gatehouseGroup.add(archHeader);

  // Decorative heraldic stone crest carved over the gate
  const crestGeo = new THREE.BoxGeometry(1.4, 1.1, 0.25);
  const crestMat = new THREE.MeshStandardMaterial({
    color: '#D4A038',
    roughness: 0.5,
    metalness: 0.6,
  });
  const crestMesh = new THREE.Mesh(crestGeo, crestMat);
  crestMesh.position.set(0, 4.4, 0.25);
  gatehouseGroup.add(crestMesh);

  // Raised heavy wooden portcullis suspended overhead inside the archway
  const portcullisGroup = new THREE.Group();
  portcullisGroup.position.set(0, 3.8, -0.4);
  for (let x = -1.8; x <= 1.8; x += 0.45) {
    const barGeo = new THREE.CylinderGeometry(0.045, 0.045, 2.2, 8);
    const bar = new THREE.Mesh(barGeo, ironMat);
    bar.position.x = x;
    portcullisGroup.add(bar);
  }
  for (let y = -0.7; y <= 0.7; y += 0.45) {
    const barGeo = new THREE.BoxGeometry(3.9, 0.08, 0.08);
    const bar = new THREE.Mesh(barGeo, ironMat);
    bar.position.y = y;
    portcullisGroup.add(bar);
  }
  gatehouseGroup.add(portcullisGroup);

  // Two open iron-bound heavy oak gate leaves swung inward against the side walls
  for (const side of [-1, 1]) {
    const doorLeafGeo = new THREE.BoxGeometry(1.6, 3.2, 0.15);
    const doorLeaf = new THREE.Mesh(doorLeafGeo, timberMat);
    doorLeaf.position.set(side * 2.1, 1.6, -1.0);
    doorLeaf.rotation.y = side * (Math.PI * 0.42); // Open inward for clear passage!
    doorLeaf.castShadow = true;
    gatehouseGroup.add(doorLeaf);

    // Warm iron lantern sconce flanking the entrance
    const lanternPole = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.65), ironMat);
    lanternPole.position.set(side * 2.7, 3.2, 0.2);
    gatehouseGroup.add(lanternPole);

    const lanternCage = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.5, 0.35), ironMat);
    lanternCage.position.set(side * 2.7, 3.0, 0.55);
    gatehouseGroup.add(lanternCage);

    const lanternLight = new THREE.PointLight('#FFA238', 1.4, 9.5);
    lanternLight.position.set(side * 2.7, 3.0, 0.55);
    gatehouseGroup.add(lanternLight);
  }

  root.add(gatehouseGroup);

  // =========================================================================
  // 4. INNER COURTYARD PROPS (STONE WELL, WEAPON RACKS, RAMPART STAIRS)
  // =========================================================================
  const courtyardPropsGroup = new THREE.Group();

  // Stone Courtyard Well at (lx = -3.8, lz = 5.2)
  const wellCurbGeo = new THREE.CylinderGeometry(1.2, 1.35, 0.9, 16, 1, true);
  const wellCurb = new THREE.Mesh(wellCurbGeo, stoneMat);
  wellCurb.position.set(-3.8, 0.45, 5.2);
  wellCurb.castShadow = true;
  courtyardPropsGroup.add(wellCurb);

  // Water plane inside well
  const wellWaterGeo = new THREE.CircleGeometry(1.05, 16);
  const wellWaterMat = new THREE.MeshStandardMaterial({
    color: '#1E3A4A',
    roughness: 0.1,
    metalness: 0.2,
  });
  const wellWater = new THREE.Mesh(wellWaterGeo, wellWaterMat);
  wellWater.rotation.x = -Math.PI * 0.5;
  wellWater.position.set(-3.8, 0.35, 5.2);
  courtyardPropsGroup.add(wellWater);

  // Wooden well posts & gabled roof
  for (const s of [-0.9, 0.9]) {
    const postGeo = new THREE.BoxGeometry(0.14, 1.8, 0.14);
    const post = new THREE.Mesh(postGeo, timberMat);
    post.position.set(-3.8 + s, 1.35, 5.2);
    post.castShadow = true;
    courtyardPropsGroup.add(post);
  }
  const wellRoofGeo = new THREE.ConeGeometry(1.4, 0.85, 4);
  const wellRoof = new THREE.Mesh(wellRoofGeo, roofTerracottaMat);
  wellRoof.position.set(-3.8, 2.5, 5.2);
  wellRoof.rotation.y = Math.PI * 0.25;
  wellRoof.castShadow = true;
  courtyardPropsGroup.add(wellRoof);

  // Weapon Training Rack at (lx = 4.8, lz = 6.2)
  const rackFrameGeo = new THREE.BoxGeometry(0.15, 1.6, 2.2);
  const rackFrame = new THREE.Mesh(rackFrameGeo, timberMat);
  rackFrame.position.set(4.8, 0.8, 6.2);
  rackFrame.castShadow = true;
  courtyardPropsGroup.add(rackFrame);

  // Wooden archery target with painted straw rings
  const targetGeo = new THREE.CylinderGeometry(0.7, 0.7, 0.15, 16);
  const targetMat = new THREE.MeshStandardMaterial({ color: '#D2B07A', roughness: 0.9 });
  const targetMesh = new THREE.Mesh(targetGeo, targetMat);
  targetMesh.rotation.x = Math.PI * 0.5;
  targetMesh.position.set(4.8, 1.1, 7.8);
  targetMesh.castShadow = true;
  courtyardPropsGroup.add(targetMesh);

  // Rampart Stone Stairs on West Curtain Wall (lx = -7.4 to -6.0, lz = 3.2 to 7.8)
  const stairSteps = 12;
  const stairZ0 = 7.8;
  const stairZ1 = 3.2;
  const stairDz = (stairZ1 - stairZ0) / stairSteps;
  const stairDy = (wallH - 0.2 - floorY) / stairSteps;
  for (let i = 0; i < stairSteps; i++) {
    const stepGeo = new THREE.BoxGeometry(1.2, 0.28, Math.abs(stairDz) + 0.05);
    const stepMesh = new THREE.Mesh(stepGeo, stoneMat);
    stepMesh.position.set(-halfW + 1.25, floorY + (i + 0.5) * stairDy, stairZ0 + (i + 0.5) * stairDz);
    stepMesh.castShadow = true;
    stepMesh.receiveShadow = true;
    courtyardPropsGroup.add(stepMesh);
  }

  root.add(courtyardPropsGroup);

  // =========================================================================
  // 5. THE ENTERABLE GREAT HALL (DIVIDING WALL, HEARTH FIREPLACE, BANQUET, DAIS)
  // =========================================================================
  const greatHallGroup = new THREE.Group();

  // Dividing Wall between Courtyard and Great Hall at lz = 2.2
  // Left wall segment (lx: -halfW to -2.2)
  const divWallLeftW = halfW - 2.2;
  const divWallLeftGeo = new THREE.BoxGeometry(divWallLeftW, wallH, 0.7);
  const divWallLeft = new THREE.Mesh(divWallLeftGeo, plasterMat);
  divWallLeft.position.set(-2.2 - divWallLeftW * 0.5, wallH * 0.5, 2.2);
  divWallLeft.castShadow = true;
  divWallLeft.receiveShadow = true;
  greatHallGroup.add(divWallLeft);

  // Right wall segment (lx: +2.2 to +halfW)
  const divWallRightGeo = new THREE.BoxGeometry(divWallLeftW, wallH, 0.7);
  const divWallRight = new THREE.Mesh(divWallRightGeo, plasterMat);
  divWallRight.position.set(2.2 + divWallLeftW * 0.5, wallH * 0.5, 2.2);
  divWallRight.castShadow = true;
  divWallRight.receiveShadow = true;
  greatHallGroup.add(divWallRight);

  // Arched portal lintel over Great Hall entrance at lz = 2.2
  const hallPortalHeaderGeo = new THREE.BoxGeometry(4.4, 2.6, 0.75);
  const hallPortalHeader = new THREE.Mesh(hallPortalHeaderGeo, stoneMat);
  hallPortalHeader.position.set(0, wallH - 1.3, 2.2);
  hallPortalHeader.castShadow = true;
  greatHallGroup.add(hallPortalHeader);

  // Sightline Bay Windows on North Wall of Great Hall (Elevated at Y = 3.8m above Courtyard entrance):
  // Directly frames the panoramic view over the village, Town Square, Great Oak, and river bridge below!
  const bayWindowGeo = new THREE.BoxGeometry(3.6, 1.8, 0.1);
  const bayWindow = new THREE.Mesh(bayWindowGeo, glassMat);
  bayWindow.position.set(0, 4.4, 2.2);
  greatHallGroup.add(bayWindow);

  // Decorative wooden muntin grille on the sightline window
  for (let x = -1.4; x <= 1.4; x += 0.7) {
    const grilleBar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.8, 0.12), timberMat);
    grilleBar.position.set(x, 4.4, 2.2);
    greatHallGroup.add(grilleBar);
  }

  // Exposed Curved Timber Roof Trusses overhead spanning Great Hall (Y = 6.0m)
  for (let z = -8.5; z <= 1.5; z += 3.2) {
    const trussGroup = new THREE.Group();
    trussGroup.position.set(0, 5.8, z);

    // Tie beam
    const tieGeo = new THREE.BoxGeometry(halfW * 2 - 1.2, 0.28, 0.28);
    const tie = new THREE.Mesh(tieGeo, timberMat);
    trussGroup.add(tie);

    // King post
    const kingGeo = new THREE.BoxGeometry(0.24, 1.8, 0.24);
    const king = new THREE.Mesh(kingGeo, timberMat);
    king.position.y = 0.9;
    trussGroup.add(king);

    // Angled principal rafters
    for (const dir of [-1, 1]) {
      const rafterGeo = new THREE.BoxGeometry(halfW * 0.9, 0.22, 0.22);
      const rafter = new THREE.Mesh(rafterGeo, timberMat);
      rafter.position.set(dir * halfW * 0.42, 0.9, 0);
      rafter.rotation.z = dir * 0.38;
      trussGroup.add(rafter);
    }
    greatHallGroup.add(trussGroup);
  }

  // Massive Carved Stone Hearth Fireplace on West Wall (lx = -6.6, lz = -3.5)
  const fireplaceGroup = new THREE.Group();
  fireplaceGroup.position.set(-halfW + 1.2, floorY, -3.5);

  // Stone mantel & hearth box
  const hearthBase = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.35, 3.4), stoneMat);
  hearthBase.position.set(0, 0.18, 0);
  fireplaceGroup.add(hearthBase);

  const hearthSurround = new THREE.Mesh(new THREE.BoxGeometry(2.0, 3.4, 3.2), stoneMat);
  hearthSurround.position.set(0, 1.9, 0);
  hearthSurround.castShadow = true;
  fireplaceGroup.add(hearthSurround);

  // Carved firebox cavity
  const fireboxCavity = new THREE.Mesh(
    new THREE.BoxGeometry(1.4, 1.8, 2.0),
    new THREE.MeshStandardMaterial({ color: '#1A1815', roughness: 0.95 })
  );
  fireboxCavity.position.set(0.4, 1.1, 0);
  fireplaceGroup.add(fireboxCavity);

  // Burning logs & glowing embers
  const logsMat = new THREE.MeshStandardMaterial({ color: '#2B1408', roughness: 0.9 });
  const emberMat = new THREE.MeshStandardMaterial({
    color: '#FF4E08',
    emissive: '#FF3502',
    emissiveIntensity: 2.2,
    roughness: 0.6,
  });

  for (let k = 0; k < 3; k++) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 1.1, 8), logsMat);
    log.position.set(0.4, 0.4 + k * 0.15, (k - 1) * 0.28);
    log.rotation.z = Math.PI * 0.5 + (k - 1) * 0.2;
    fireplaceGroup.add(log);
  }

  const embers = new THREE.Mesh(new THREE.DodecahedronGeometry(0.38), emberMat);
  embers.position.set(0.4, 0.45, 0);
  fireplaceGroup.add(embers);

  // Roaring hearth point light
  const hearthLight = new THREE.PointLight('#FF7B20', 2.2, 14.0);
  hearthLight.position.set(0.8, 1.2, 0);
  fireplaceGroup.add(hearthLight);

  // Rising stone chimney through roof with animated smoke puffs!
  const chimneyStack = new THREE.Mesh(new THREE.BoxGeometry(1.6, 6.2, 1.8), stoneMat);
  chimneyStack.position.set(0, 6.8, 0);
  chimneyStack.castShadow = true;
  fireplaceGroup.add(chimneyStack);

  const chimneyPuffs = buildStylizedChimneySmokePuffs(
    root,
    fireplaceGroup.position.x,
    fireplaceGroup.position.y + 10.0,
    fireplaceGroup.position.z,
    entitySeed
  );
  smokePuffs = smokePuffs.concat(chimneyPuffs);

  greatHallGroup.add(fireplaceGroup);

  // Long Banquet Feast Table in Hall Center (lx = 0, lz = -4.2)
  const banquetGroup = new THREE.Group();
  banquetGroup.position.set(0, floorY, -4.2);

  // Heavy oak plank table
  const tableTop = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.18, 5.4), timberMat);
  tableTop.position.set(0, 0.88, 0);
  tableTop.castShadow = true;
  banquetGroup.add(tableTop);

  // Trestle legs
  for (const z of [-2.0, 0, 2.0]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.8, 0.18), timberMat);
    leg.position.set(0, 0.4, z);
    leg.castShadow = true;
    banquetGroup.add(leg);
  }

  // Benches on both sides
  for (const dir of [-1, 1]) {
    const bench = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.12, 5.0), timberMat);
    bench.position.set(dir * 1.45, 0.48, 0);
    bench.castShadow = true;
    banquetGroup.add(bench);
  }

  // Feast table set pieces (iron candelabras with candles, pewter tankards, golden bread)
  for (let z = -1.8; z <= 1.8; z += 1.2) {
    // Brass candelabra
    const candelabra = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.16, 0.45, 8), goldBrassMat);
    candelabra.position.set(0, 1.15, z);
    banquetGroup.add(candelabra);

    const candleFlame = new THREE.PointLight('#FFAE42', 0.8, 4.5);
    candleFlame.position.set(0, 1.45, z);
    banquetGroup.add(candleFlame);

    // Tankards & plates
    for (const s of [-0.65, 0.65]) {
      const tankard = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.22, 10), ironMat);
      tankard.position.set(s, 1.05, z + (rng() - 0.5) * 0.3);
      banquetGroup.add(tankard);
    }
  }

  greatHallGroup.add(banquetGroup);

  // Lord's Throne Dais at South Wall (lz = -9.2)
  const daisGroup = new THREE.Group();
  daisGroup.position.set(0, floorY, -9.0);

  // Elevated stone step
  const daisStep = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.35, 2.2), stoneMat);
  daisStep.position.set(0, 0.18, 0);
  daisStep.receiveShadow = true;
  daisGroup.add(daisStep);

  // Two high-backed carved thrones with crimson velvet cushions
  for (const s of [-0.85, 0.85]) {
    const throneBase = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.6, 0.85), timberMat);
    throneBase.position.set(s, 0.55, 0);
    throneBase.castShadow = true;
    daisGroup.add(throneBase);

    const throneBack = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.6, 0.16), timberMat);
    throneBack.position.set(s, 1.4, -0.38);
    throneBack.castShadow = true;
    daisGroup.add(throneBack);

    const velvetCushion = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.14, 0.75), crimsonVelvetMat);
    velvetCushion.position.set(s, 0.88, -0.02);
    daisGroup.add(velvetCushion);
  }

  // Grand Hanging Heraldic Tapestry on back wall behind the thrones
  const tapestryGeo = new THREE.PlaneGeometry(3.6, 4.2);
  const tapestryMat = new THREE.MeshStandardMaterial({
    color: '#8A1E2A',
    roughness: 0.9,
    side: THREE.DoubleSide,
  });
  const tapestry = new THREE.Mesh(tapestryGeo, tapestryMat);
  tapestry.position.set(0, 2.8, -1.0);
  daisGroup.add(tapestry);

  // Hanging Wrought-Iron Chandeliers with warm candles
  for (const z of [-2.5, -6.5]) {
    const chandelierRing = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.08, 8, 24), ironMat);
    chandelierRing.rotation.x = Math.PI * 0.5;
    chandelierRing.position.set(0, 4.8, z);
    chandelierRing.castShadow = true;
    greatHallGroup.add(chandelierRing);

    const chandelierLight = new THREE.PointLight('#FFA834', 1.6, 8.5);
    chandelierLight.position.set(0, 4.6, z);
    greatHallGroup.add(chandelierLight);
  }

  greatHallGroup.add(daisGroup);
  root.add(greatHallGroup);

  // =========================================================================
  // 6. UPPER SOLAR / LORD'S CHAMBER & MEZZANINE (EAST WALL STAIRCASE & LOFT)
  // =========================================================================
  const upperSolarGroup = new THREE.Group();
  const solarFloorY = floorY + 3.8; // 3.96

  // Ascending Staircase along East Wall (lx = 6.0 to 7.8, lz = 1.5 down to -3.4)
  const solarStairsGroup = new THREE.Group();
  const solarStepCount = 14;
  const solarZ0 = 1.5;
  const solarZ1 = -3.4;
  const solarDz = (solarZ1 - solarZ0) / solarStepCount;
  const solarDy = 3.8 / solarStepCount;

  for (let i = 0; i < solarStepCount; i++) {
    const stepGeo = new THREE.BoxGeometry(1.8, 0.28, Math.abs(solarDz) + 0.04);
    const step = new THREE.Mesh(stepGeo, timberMat);
    step.position.set(6.9, floorY + (i + 0.5) * solarDy, solarZ0 + (i + 0.5) * solarDz);
    step.castShadow = true;
    step.receiveShadow = true;
    solarStairsGroup.add(step);
  }
  // Wooden handrail along staircase inner side (lx = 6.0)
  for (let i = 0; i < solarStepCount; i += 3) {
    const baluster = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.0, 0.08), timberMat);
    baluster.position.set(5.95, floorY + (i + 0.5) * solarDy + 0.55, solarZ0 + (i + 0.5) * solarDz);
    solarStairsGroup.add(baluster);
  }
  upperSolarGroup.add(solarStairsGroup);

  // Upper Solar Floor Deck (lx = 3.4 to 8.2, lz = -9.8 to -3.4)
  const solarDeckW = 8.2 - 3.4;
  const solarDeckD = -3.4 - (-9.8);
  const solarDeckGeo = new THREE.BoxGeometry(solarDeckW, 0.26, solarDeckD);
  const solarDeck = new THREE.Mesh(solarDeckGeo, woodPlankMat);
  solarDeck.position.set(3.4 + solarDeckW * 0.5, solarFloorY - 0.13, -3.4 - solarDeckD * 0.5);
  solarDeck.receiveShadow = true;
  upperSolarGroup.add(solarDeck);

  // Safety Balustrade Railing along edge of loft overlooking Great Hall (lx = 3.4)
  const loftRailingGeo = new THREE.BoxGeometry(0.12, 1.1, solarDeckD);
  const loftRailing = new THREE.Mesh(loftRailingGeo, timberMat);
  loftRailing.position.set(3.4, solarFloorY + 0.55, -3.4 - solarDeckD * 0.5);
  loftRailing.castShadow = true;
  upperSolarGroup.add(loftRailing);

  // Canopy Bed in Solar (lx = 6.2, lz = -7.5)
  const bedGroup = new THREE.Group();
  bedGroup.position.set(6.2, solarFloorY, -7.5);

  const mattress = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.55, 2.6), crimsonVelvetMat);
  mattress.position.y = 0.35;
  bedGroup.add(mattress);

  for (const dx of [-1.0, 1.0]) {
    for (const dz of [-1.2, 1.2]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.4, 0.14), timberMat);
      post.position.set(dx, 1.2, dz);
      post.castShadow = true;
      bedGroup.add(post);
    }
  }
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.12, 2.7), crimsonVelvetMat);
  canopy.position.y = 2.4;
  bedGroup.add(canopy);
  upperSolarGroup.add(bedGroup);

  // Lord's Study Writing Desk with candle, parchment & book (lx = 4.8, lz = -4.5)
  const deskGroup = new THREE.Group();
  deskGroup.position.set(4.8, solarFloorY, -4.5);

  const deskTop = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.12, 0.95), timberMat);
  deskTop.position.y = 0.78;
  deskGroup.add(deskTop);

  const openBook = new THREE.Mesh(
    new THREE.BoxGeometry(0.45, 0.06, 0.35),
    new THREE.MeshStandardMaterial({ color: '#E8DEC8', roughness: 0.9 })
  );
  openBook.position.set(0, 0.88, 0);
  deskGroup.add(openBook);

  const deskCandle = new THREE.PointLight('#FFA238', 0.9, 4.0);
  deskCandle.position.set(0.4, 1.15, 0);
  deskGroup.add(deskCandle);

  upperSolarGroup.add(deskGroup);

  // Tall Bookshelf with colorful leather-bound tomes (lx = 7.5, lz = -5.5)
  const shelfGroup = new THREE.Group();
  shelfGroup.position.set(7.6, solarFloorY, -5.5);

  const shelfCase = new THREE.Mesh(new THREE.BoxGeometry(0.65, 2.4, 1.8), timberMat);
  shelfCase.position.y = 1.2;
  shelfCase.castShadow = true;
  shelfGroup.add(shelfCase);

  const bookColors = ['#8A2B2B', '#2A5288', '#2D6B3C', '#7B5E28', '#542E5E'];
  for (let row = 0; row < 3; row++) {
    for (let b = 0; b < 6; b++) {
      const bookMat = new THREE.MeshStandardMaterial({
        color: bookColors[(row * 6 + b) % bookColors.length],
        roughness: 0.75,
      });
      const book = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.45, 0.12), bookMat);
      book.position.set(-0.08, 0.45 + row * 0.75, -0.6 + b * 0.24);
      shelfGroup.add(book);
    }
  }
  upperSolarGroup.add(shelfGroup);

  root.add(upperSolarGroup);

  // =========================================================================
  // 7. DESCENDING DUNGEON STAIRCASE & SUBTERRANEAN DUNGEON LEVEL
  // =========================================================================
  const dungeonGroup = new THREE.Group();

  // Descending Stone Staircase from Ground Floor into Dungeon:
  // Stairwell entry on ground floor at lx = -6.8, lz = 1.6 down to lz = -4.6
  const stairwellGroup = new THREE.Group();
  const dStairZ0 = 1.6;
  const dStairZ1 = -4.6;
  const dStairSteps = 18;
  const dDz = (dStairZ1 - dStairZ0) / dStairSteps;
  const dDy = -dungeonDepth / dStairSteps;

  for (let i = 0; i < dStairSteps; i++) {
    const stepGeo = new THREE.BoxGeometry(1.9, 0.32, Math.abs(dDz) + 0.05);
    const step = new THREE.Mesh(stepGeo, darkStoneMat);
    step.position.set(-6.8, floorY + (i + 0.5) * dDy, dStairZ0 + (i + 0.5) * dDz);
    step.castShadow = true;
    step.receiveShadow = true;
    stairwellGroup.add(step);
  }

  // Ground Floor Stairwell Safety Parapet (lx = -5.7, lz = 1.6 to -4.6)
  // Prevents the player from falling sideways into the dungeon pit from the Great Hall floor!
  const parapetLen = Math.abs(dStairZ1 - dStairZ0);
  const parapetMidZ = (dStairZ0 + dStairZ1) * 0.5;
  const parapetGeo = new THREE.BoxGeometry(0.42, 1.15, parapetLen);
  const parapetMesh = new THREE.Mesh(parapetGeo, stoneMat);
  parapetMesh.position.set(-5.6, floorY + 0.58, parapetMidZ);
  parapetMesh.castShadow = true;
  parapetMesh.receiveShadow = true;
  stairwellGroup.add(parapetMesh);

  // Arched Stone Portal framing the top of the stairwell
  const stairPortalGeo = new THREE.BoxGeometry(2.4, 2.8, 0.45);
  const stairPortal = new THREE.Mesh(stairPortalGeo, stoneMat);
  stairPortal.position.set(-6.8, floorY + 1.4, dStairZ0 + 0.25);
  stairwellGroup.add(stairPortal);

  dungeonGroup.add(stairwellGroup);

  // Subterranean Dungeon Level Chamber (lx: -8.0 to 8.0, lz: -10.0 to 1.0)
  // Floor located at Y = dungeonFloorY (-5.64m, deep within the grassy hill!)
  const dungeonChamber = new THREE.Group();
  dungeonChamber.position.set(0, dungeonFloorY, 0);

  // Damp Flagstone Dungeon Floor
  const dungeonFloorGeo = new THREE.BoxGeometry(halfW * 2 - 0.4, 0.35, 11.2);
  const dungeonFloorMesh = new THREE.Mesh(dungeonFloorGeo, dampDungeonFloorMat);
  dungeonFloorMesh.position.set(0, -0.17, -4.5);
  dungeonFloorMesh.receiveShadow = true;
  dungeonChamber.add(dungeonFloorMesh);

  // Dungeon Stone Ceiling
  const dungeonCeilingGeo = new THREE.BoxGeometry(halfW * 2 - 0.4, 0.35, 11.2);
  const dungeonCeilingMesh = new THREE.Mesh(dungeonCeilingGeo, darkStoneMat);
  dungeonCeilingMesh.position.set(0, 3.4, -4.5);
  dungeonCeilingMesh.castShadow = true;
  dungeonChamber.add(dungeonCeilingMesh);

  // Heavy Vaulted Stone Rib Arches spanning dungeon corridor
  for (let z = -9.0; z <= 0.5; z += 3.2) {
    const archRib = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2 - 0.8, 0.45, 0.55), darkStoneMat);
    archRib.position.set(0, 3.2, z);
    archRib.castShadow = true;
    dungeonChamber.add(archRib);
  }

  // 3 Iron-Barred Jail Cells on the East Side (lx = 3.8 to 8.0)
  // Cell 1: North Cell (lz = -1.2 to -3.2)
  // Cell 2: Middle Cell (lz = -4.2 to -6.4)
  // Cell 3: South Cell (lz = -7.4 to -9.6)
  const cellDividersZ = [-3.7, -6.9];
  for (const z of cellDividersZ) {
    const divider = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.2, 0.45), darkStoneMat);
    divider.position.set(5.9, 1.6, z);
    divider.castShadow = true;
    divider.receiveShadow = true;
    dungeonChamber.add(divider);
  }

  // Iron Bar Grilles facing the corridor (lx = 3.8)
  const cells = [
    { zMin: -1.2, zMax: -3.2, openGate: true },
    { zMin: -4.2, zMax: -6.4, openGate: false },
    { zMin: -7.4, zMax: -9.6, openGate: true },
  ];

  for (const cell of cells) {
    const cellMidZ = (cell.zMin + cell.zMax) * 0.5;
    const cellSpan = Math.abs(cell.zMax - cell.zMin);

    // Vertical iron bars
    for (let z = cell.zMin; z <= cell.zMax; z += 0.35) {
      if (cell.openGate && Math.abs(z - cellMidZ) < 0.45) {
        continue; // Clear open doorway so player can walk into the cell!
      }
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 3.1, 8), ironMat);
      bar.position.set(3.8, 1.55, z);
      bar.castShadow = true;
      dungeonChamber.add(bar);
    }
    // Horizontal cross-tie bars
    for (const y of [0.6, 1.6, 2.6]) {
      const tieBar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, cellSpan), ironMat);
      tieBar.position.set(3.8, y, cellMidZ);
      dungeonChamber.add(tieBar);
    }
  }

  // Cell 1 Interior: Weathered straw bedding & wall chains with manacles & skeleton
  const strawPileGeo = new THREE.DodecahedronGeometry(0.85);
  const strawPile = new THREE.Mesh(strawPileGeo, strawMat);
  strawPile.scale.set(1.4, 0.35, 1.6);
  strawPile.position.set(6.0, 0.15, -2.2);
  dungeonChamber.add(strawPile);

  // Forgotten skeleton resting in corner
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), boneMat);
  skull.position.set(7.2, 0.45, -2.8);
  dungeonChamber.add(skull);

  const ribCage = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.35, 0.22), boneMat);
  ribCage.position.set(7.0, 0.25, -2.6);
  dungeonChamber.add(ribCage);

  // Cell 2 Interior: Heavy rotten prisoner bench
  const prisonerBench = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.45, 1.8), timberMat);
  prisonerBench.position.set(6.8, 0.25, -5.3);
  prisonerBench.castShadow = true;
  dungeonChamber.add(prisonerBench);

  // Cell 3 Interior: Stacked weathered wooden barrels & antique brass-bound treasure chest
  for (let b = 0; b < 3; b++) {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.44, 0.9, 12), timberMat);
    barrel.position.set(6.2 + (b % 2) * 0.7, 0.45, -8.2 - Math.floor(b / 2) * 0.8);
    barrel.castShadow = true;
    dungeonChamber.add(barrel);
  }

  const chestGeo = new THREE.BoxGeometry(0.7, 0.55, 1.1);
  const chest = new THREE.Mesh(chestGeo, goldBrassMat);
  chest.position.set(7.2, 0.3, -8.8);
  chest.castShadow = true;
  dungeonChamber.add(chest);

  // Guard / Torturer's Table in Dungeon Corridor Center (lx = -1.8, lz = -4.0)
  const guardTableGroup = new THREE.Group();
  guardTableGroup.position.set(-1.8, 0, -4.0);

  const gTableTop = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.12, 2.0), timberMat);
  gTableTop.position.y = 0.82;
  gTableTop.castShadow = true;
  guardTableGroup.add(gTableTop);

  for (const s of [-0.4, 0.4]) {
    for (const sz of [-0.8, 0.8]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.8, 0.12), timberMat);
      leg.position.set(s, 0.4, sz);
      guardTableGroup.add(leg);
    }
  }

  // Tallow candle & iron key ring on guard table
  const candleMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.05, 0.22, 8),
    new THREE.MeshStandardMaterial({ color: '#EAE4D2' })
  );
  candleMesh.position.set(0, 0.96, 0.4);
  guardTableGroup.add(candleMesh);

  const tableCandleLight = new THREE.PointLight('#FFA834', 1.2, 6.0);
  tableCandleLight.position.set(0, 1.15, 0.4);
  guardTableGroup.add(tableCandleLight);

  dungeonChamber.add(guardTableGroup);

  // Flickering Amber Wall Torches in Wrought-Iron Sconces casting high-contrast warm/cool shadows
  const torchPositions = [
    { x: -5.4, y: 1.8, z: -1.5 },
    { x: -5.4, y: 1.8, z: -6.5 },
    { x: 3.6, y: 1.8, z: -3.8 },
    { x: 3.6, y: 1.8, z: -7.0 },
  ];

  for (const tp of torchPositions) {
    const sconceArm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.35), ironMat);
    sconceArm.position.set(tp.x, tp.y, tp.z);
    dungeonChamber.add(sconceArm);

    const torchWood = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.4, 8), timberMat);
    torchWood.position.set(tp.x, tp.y + 0.15, tp.z);
    torchWood.rotation.z = 0.25;
    dungeonChamber.add(torchWood);

    const torchLight = new THREE.PointLight('#FFA434', 1.8, 8.5);
    torchLight.position.set(tp.x, tp.y + 0.35, tp.z);
    dungeonChamber.add(torchLight);
  }

  dungeonGroup.add(dungeonChamber);
  root.add(dungeonGroup);

  // =========================================================================
  // 8. STORYBOOK VINES & CREEPING IVY
  // =========================================================================
  const vineStrokes: SurfaceVineStroke[] = [
    {
      id: 'castle_ivy_nw',
      kind: 'leafyVine',
      points: [
        [-halfW + 1.2, 0.2, halfD - 0.2],
        [-halfW + 1.4, 1.8, halfD - 0.3],
        [-halfW + 1.1, 3.4, halfD - 0.4],
        [-halfW + 0.8, 5.2, halfD - 0.2],
      ],
      normals: [
        [0, 0, 1],
        [0, 0, 1],
        [0, 0, 1],
        [0, 0, 1],
      ],
      radius: 0.08,
      leafDensity: 1.15,
      hangLength: 0.85,
      seed: entitySeed + 101,
    },
    {
      id: 'castle_ivy_hall',
      kind: 'hangingIvy',
      points: [
        [-halfW + 0.5, 0.2, -2.0],
        [-halfW + 0.6, 1.6, -1.8],
        [-halfW + 0.5, 3.2, -2.2],
        [-halfW + 0.4, 4.8, -2.0],
      ],
      normals: [
        [-1, 0, 0],
        [-1, 0, 0],
        [-1, 0, 0],
        [-1, 0, 0],
      ],
      radius: 0.07,
      leafDensity: 1.2,
      hangLength: 1.1,
      seed: entitySeed + 202,
    },
    {
      id: 'castle_ivy_gate',
      kind: 'leafyVine',
      points: [
        [2.8, 0.2, halfD],
        [2.6, 1.8, halfD + 0.1],
        [2.9, 3.2, halfD],
        [2.7, 4.2, halfD - 0.1],
      ],
      normals: [
        [0, 0, 1],
        [0, 0, 1],
        [0, 0, 1],
        [0, 0, 1],
      ],
      radius: 0.075,
      leafDensity: 1.1,
      hangLength: 0.75,
      seed: entitySeed + 303,
    },
  ];

  const vinesGroup = buildSurfaceVinesGroup(vineStrokes);
  root.add(vinesGroup);

  // Attach metadata for animations and player interactions
  root.userData.walkInBuilding = true;
  root.userData.walkInSpec = spec;
  root.userData.chimneySmokePuffs = smokePuffs;
  root.userData.swayingClothItems = swayingClothItems;

  return root;
}

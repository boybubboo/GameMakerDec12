import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { isIOSDevice } from '../rendering/webglUtils';
import { buildSurfaceVinesGroup } from '../foliage/surfaceVinesBuilder';
import type { SurfaceVineStroke } from '../../types/maker';
import { getStorybookTextures } from './storybookTextures';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface StorybookSmokePuffHandle {
  mesh: THREE.Mesh;
  baseX: number;
  baseY: number;
  baseZ: number;
  phase: number;
  maxRise: number;
  driftX: number;
  driftZ: number;
}

export interface StorybookClothSwayHandle {
  mesh: THREE.Object3D;
  phase: number;
  amp: number;
  axis: 'x' | 'z';
}

/**
 * Adds rich stylized rising white-cream chimney smoke puffs attached right above the chimney pots.
 * Animated every frame by `updateRpgLivingVillageAnimations` (works smoothly on both desktop and iOS!).
 */
export function buildStylizedChimneySmokePuffs(
  parent: THREE.Group,
  chimneyX: number,
  chimneyTopY: number,
  chimneyZ: number,
  seed: number
): StorybookSmokePuffHandle[] {
  const isIOS = isIOSDevice();
  const puffCount = isIOS ? 4 : 7;
  const puffGeo = new THREE.IcosahedronGeometry(0.28, 1);
  const puffMat = new THREE.MeshStandardMaterial({
    color: '#F8FAFC',
    emissive: '#E2E8F0',
    emissiveIntensity: 0.22,
    roughness: 0.95,
    transparent: true,
    opacity: 0.84,
  });

  const handles: StorybookSmokePuffHandle[] = [];
  const rand = mulberry32(seed * 73 + 19);
  const driftX = 0.65 + rand() * 0.45;
  const driftZ = -0.35 + (rand() - 0.5) * 0.4;

  for (let i = 0; i < puffCount; i++) {
    const m = new THREE.Mesh(puffGeo, puffMat);
    m.position.set(chimneyX, chimneyTopY + 0.35, chimneyZ);
    m.userData.skipArchPick = true;
    m.userData.noVertexWeathering = true;
    parent.add(m);
    handles.push({
      mesh: m,
      baseX: chimneyX + (rand() - 0.5) * 0.14,
      baseY: chimneyTopY + 0.38,
      baseZ: chimneyZ + (rand() - 0.5) * 0.14,
      phase: i / puffCount,
      maxRise: 3.4 + rand() * 0.9,
      driftX,
      driftZ,
    });
  }
  return handles;
}

/**
 * Builds an iconic stylized wooden handcart overflowing with glossy red apples
 * (with spoked wooden wheels, slatted timber sides, ground shafts, and a few spilled apples).
 */
export function buildAppleHandcartGroup(
  timberMat: THREE.Material,
  woodMat: THREE.Material,
  ironMat: THREE.Material,
  seed: number
): THREE.Group {
  const g = new THREE.Group();
  const rand = mulberry32(seed * 31 + 11);

  // Cart bed tilted slightly backward on its resting shafts
  const cartPivot = new THREE.Group();
  cartPivot.position.set(0, 0.52, 0);
  cartPivot.rotation.x = 0.14;
  g.add(cartPivot);

  const bed = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.09, 1.56), woodMat);
  bed.castShadow = true;
  bed.receiveShadow = true;
  cartPivot.add(bed);

  // Slatted wooden side & end rails
  for (const side of [-1, 1]) {
    for (const ry of [0.18, 0.36]) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.1, 1.54), timberMat);
      slat.position.set(side * 0.49, ry, 0);
      slat.castShadow = true;
      cartPivot.add(slat);
    }
    for (const rz of [-0.68, 0, 0.68]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.44, 0.07), timberMat);
      post.position.set(side * 0.49, 0.22, rz);
      cartPivot.add(post);
    }
    // Front pulling shafts angling toward ground
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 1.05), timberMat);
    shaft.position.set(side * 0.42, -0.02, 1.24);
    shaft.rotation.x = 0.12;
    cartPivot.add(shaft);
  }
  // Front & back headboard slats
  for (const ez of [-0.75, 0.75]) {
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.34, 0.06), woodMat);
    board.position.set(0, 0.19, ez);
    cartPivot.add(board);
  }

  // Two spoked wooden wheels
  const wheelRimGeo = new THREE.TorusGeometry(0.46, 0.048, 6, 14);
  const wheelHubGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.12, 8);
  const spokeGeo = new THREE.BoxGeometry(0.04, 0.88, 0.04);
  for (const side of [-1, 1]) {
    const wGroup = new THREE.Group();
    wGroup.position.set(side * 0.58, 0.46, -0.05);
    const rim = new THREE.Mesh(wheelRimGeo, timberMat);
    rim.rotation.y = Math.PI / 2;
    rim.castShadow = true;
    const hub = new THREE.Mesh(wheelHubGeo, ironMat);
    hub.rotation.z = Math.PI / 2;
    wGroup.add(rim, hub);
    for (let s = 0; s < 4; s++) {
      const spoke = new THREE.Mesh(spokeGeo, woodMat);
      spoke.rotation.x = (s * Math.PI) / 4;
      wGroup.add(spoke);
    }
    g.add(wGroup);
  }

  // Overflowing red & golden-blush apples inside a wooden crate + loose pile + 3 spilled apples!
  const crate = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.34, 0.68), woodMat);
  crate.position.set(0, 0.24, -0.32);
  crate.rotation.y = 0.08;
  cartPivot.add(crate);

  const appleGeo = new THREE.SphereGeometry(0.095, 7, 6);
  const redAppleMat = new THREE.MeshStandardMaterial({ color: '#D63838', roughness: 0.42 });
  const warmAppleMat = new THREE.MeshStandardMaterial({ color: '#E85D3F', roughness: 0.45 });
  const appleCount = isIOSDevice() ? 9 : 16;
  for (let i = 0; i < appleCount; i++) {
    const a = new THREE.Mesh(appleGeo, i % 3 === 0 ? warmAppleMat : redAppleMat);
    const inCrate = i < appleCount * 0.55;
    if (inCrate) {
      a.position.set((rand() - 0.5) * 0.54, 0.41 + rand() * 0.14, -0.32 + (rand() - 0.5) * 0.46);
    } else {
      a.position.set((rand() - 0.5) * 0.66, 0.14 + rand() * 0.18, 0.28 + (rand() - 0.5) * 0.58);
    }
    a.scale.set(1.05, 0.92, 1.05);
    cartPivot.add(a);
  }
  // 3 charming spilled apples right on the dirt beside the cart
  for (let sp = 0; sp < 3; sp++) {
    const sa = new THREE.Mesh(appleGeo, sp === 1 ? warmAppleMat : redAppleMat);
    sa.position.set(0.45 + sp * 0.24 + (rand() - 0.5) * 0.12, 0.09, 0.72 + (rand() - 0.5) * 0.38);
    g.add(sa);
  }

  g.traverse((o) => {
    o.userData.skipArchPick = true;
  });
  return g;
}

/**
 * Builds a leaning wooden ladder propped casually against a building wall or overhang.
 */
export function buildLeaningLadderGroup(
  timberMat: THREE.Material,
  woodMat: THREE.Material,
  height = 3.1
): THREE.Group {
  const g = new THREE.Group();
  const railGeo = new THREE.CylinderGeometry(0.042, 0.048, height, 6);
  for (const rx of [-0.26, 0.26]) {
    const rail = new THREE.Mesh(railGeo, timberMat);
    rail.position.set(rx, height * 0.5, 0);
    rail.castShadow = true;
    g.add(rail);
  }
  const rungCount = Math.max(5, Math.floor(height / 0.42));
  const rungGeo = new THREE.CylinderGeometry(0.028, 0.028, 0.52, 6);
  rungGeo.rotateZ(Math.PI / 2);
  for (let i = 1; i < rungCount; i++) {
    const rung = new THREE.Mesh(rungGeo, woodMat);
    rung.position.set(0, (i / rungCount) * height, 0.01);
    g.add(rung);
  }
  g.rotation.x = -0.24; // leans gracefully backward against wall
  g.traverse((o) => {
    o.userData.skipArchPick = true;
  });
  return g;
}

/**
 * Builds a cluster of banded wooden barrels (standing + tilted crate) for building perimeters.
 */
export function buildStackedBarrelsGroup(
  woodMat: THREE.Material,
  ironMat: THREE.Material,
  seed: number
): THREE.Group {
  const g = new THREE.Group();
  const makeBarrel = (scale = 1.0) => {
    const b = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.32 * scale, 0.3 * scale, 0.82 * scale, 10), woodMat);
    body.position.y = 0.41 * scale;
    body.scale.set(1.06, 1, 1.06);
    body.castShadow = true;
    body.receiveShadow = true;
    b.add(body);
    for (const hy of [0.18, 0.42, 0.66]) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.335 * scale, 0.018 * scale, 5, 12), ironMat);
      band.rotation.x = Math.PI / 2;
      band.position.y = hy * scale;
      b.add(band);
    }
    return b;
  };

  const b1 = makeBarrel(1.0);
  g.add(b1);

  const b2 = makeBarrel(0.92);
  b2.position.set(0.68, 0, 0.14);
  g.add(b2);

  if (seed % 2 === 0) {
    const b3 = makeBarrel(0.84);
    b3.position.set(0.32, 0.78, 0.05);
    b3.rotation.z = 0.06;
    g.add(b3);
  } else {
    // Leaning apple crate beside barrels
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.34, 0.48), woodMat);
    crate.position.set(-0.56, 0.2, 0.24);
    crate.rotation.set(0.18, 0.35, -0.28);
    crate.castShadow = true;
    g.add(crate);
    const appleGeo = new THREE.SphereGeometry(0.08, 6, 5);
    const appleMat = new THREE.MeshStandardMaterial({ color: '#D63838', roughness: 0.44 });
    for (let i = 0; i < 4; i++) {
      const ap = new THREE.Mesh(appleGeo, appleMat);
      ap.position.set(-0.56 + (i - 1.5) * 0.12, 0.35, 0.26);
      g.add(ap);
    }
  }

  g.traverse((o) => {
    o.userData.skipArchPick = true;
  });
  return g;
}

/**
 * Builds a charming swaying laundry clothesline (blue, plum, dusty-rose hanging tunics/cloths)
 * strung beneath an overhanging upper-story gallery or jetty (signature detail from reference image!).
 */
export function buildClotheslineGroup(
  width: number,
  seed: number
): { group: THREE.Group; swayHandles: StorybookClothSwayHandle[] } {
  const g = new THREE.Group();
  const swayHandles: StorybookClothSwayHandle[] = [];

  const ropeMat = new THREE.MeshStandardMaterial({ color: '#8C7254', roughness: 0.92 });
  const ropePts = [
    new THREE.Vector3(-width * 0.5, 0, 0),
    new THREE.Vector3(0, -0.14, 0),
    new THREE.Vector3(width * 0.5, 0, 0),
  ];
  const ropeCurve = new THREE.CatmullRomCurve3(ropePts);
  const ropeMesh = new THREE.Mesh(new THREE.TubeGeometry(ropeCurve, 10, 0.014, 5, false), ropeMat);
  g.add(ropeMesh);

  const palette = ['#4A89DC', '#7B4B85', '#B95E7C', '#E8DFCA', '#5A9A78'];
  const clothCount = width > 2.0 ? 3 : 2;

  for (let i = 0; i < clothCount; i++) {
    const t = (i + 1) / (clothCount + 1);
    const pt = ropeCurve.getPointAt(t);
    const pivot = new THREE.Group();
    pivot.position.copy(pt);

    const clothMat = new THREE.MeshStandardMaterial({
      color: palette[(seed + i) % palette.length],
      roughness: 0.88,
      side: THREE.DoubleSide,
    });

    // Stylized hanging shirt/tunic silhouette (body + little flared shoulders)
    const clothH = 0.62 + ((seed + i) % 3) * 0.08;
    const clothW = 0.42 + ((i + 1) % 2) * 0.08;
    const body = new THREE.Mesh(new THREE.BoxGeometry(clothW, clothH, 0.045, 2, 3, 1), clothMat);
    body.position.y = -clothH * 0.52;
    body.castShadow = !isIOSDevice();
    pivot.add(body);

    // Subtle sleeve tabs on every other garment
    if ((seed + i) % 2 === 0) {
      const sleeves = new THREE.Mesh(new THREE.BoxGeometry(clothW * 1.48, clothH * 0.34, 0.042), clothMat);
      sleeves.position.y = -clothH * 0.22;
      pivot.add(sleeves);
    }

    g.add(pivot);
    swayHandles.push({
      mesh: pivot,
      phase: seed * 1.3 + i * 1.7,
      amp: 0.14 + (i % 2) * 0.05,
      axis: 'x',
    });
  }

  g.traverse((o) => {
    o.userData.skipArchPick = true;
  });
  return { group: g, swayHandles };
}

/**
 * Adds lush real 3D climbing ivy vines & draping eave curtains, mossy base boulders,
 * grass/fern tufts, ladders, stacked barrels, apple handcarts, and swaying clotheslines
 * around a walk-in storybook village building—strictly keeping the front doorway clear!
 */
export function attachStorybookPerimeterLife(options: {
  root: THREE.Group;
  halfW: number;
  halfD: number;
  doorHalfW: number;
  floorY: number;
  loftY: number;
  wallH: number;
  isTwoStory: boolean;
  jettyOut: number;
  buildingType: string;
  seed: number;
  timberMat: THREE.Material;
  woodMat: THREE.Material;
  ironMat: THREE.Material;
  stoneMat: THREE.Material;
  mossMat: THREE.Material;
}): StorybookClothSwayHandle[] {
  const {
    root,
    halfW,
    halfD,
    doorHalfW,
    floorY,
    loftY,
    wallH,
    isTwoStory,
    jettyOut,
    buildingType,
    seed,
    timberMat,
    woodMat,
    ironMat,
    stoneMat,
    mossMat,
  } = options;

  const isIOS = isIOSDevice();
  const swayHandles: StorybookClothSwayHandle[] = [];
  const upperHalfW = halfW + (isTwoStory ? jettyOut : 0);
  const upperHalfD = halfD + (isTwoStory ? jettyOut : 0);

  // 1. Real Sculpted 3D Climbing Ivy & Draping Eave Vines (replaces old dodecahedron corner blobs!)
  const ivyStrokes: SurfaceVineStroke[] = [
    // Climbing ivy ascending front-left corner & spilling along the jetty beam
    {
      id: `bldg-ivy-fl-${seed}`,
      kind: 'leafyVine',
      points: [
        [-halfW - 0.12, floorY + 0.15, halfD + 0.14],
        [-halfW - 0.04, floorY + 1.35, halfD + 0.16],
        [-halfW + 0.25, loftY - 0.18, halfD + 0.22],
        [-upperHalfW + 0.55, loftY + 0.42, upperHalfD + 0.16],
      ],
      normals: [
        [-0.35, 0.1, 0.92],
        [-0.3, 0.1, 0.94],
        [-0.1, 0.15, 0.98],
        [0, 0.15, 0.98],
      ],
      radius: 0.065,
      leafDensity: isIOS ? 0.85 : 1.25,
      hangLength: 0.65,
      seed: seed * 17 + 3,
    },
    // Climbing ivy ascending front-right corner
    {
      id: `bldg-ivy-fr-${seed}`,
      kind: 'leafyVine',
      points: [
        [halfW + 0.12, floorY + 0.15, halfD + 0.14],
        [halfW + 0.08, floorY + 1.5, halfD + 0.18],
        [upperHalfW - 0.12, loftY + 0.55, upperHalfD + 0.16],
      ],
      normals: [
        [0.35, 0.1, 0.92],
        [0.3, 0.1, 0.94],
        [0.2, 0.15, 0.96],
      ],
      radius: 0.062,
      leafDensity: isIOS ? 0.85 : 1.2,
      hangLength: 0.55,
      seed: seed * 19 + 7,
    },
    // Draping hanging ivy curtain pouring over the left roof eave lip
    {
      id: `bldg-ivy-eave-l-${seed}`,
      kind: 'hangingIvy',
      points: [
        [-upperHalfW - 0.72, floorY + wallH + 0.08, -upperHalfD * 0.25],
        [-upperHalfW - 0.78, floorY + wallH + 0.06, upperHalfD * 0.22],
        [-upperHalfW - 0.72, floorY + wallH + 0.08, upperHalfD * 0.68],
      ],
      normals: [
        [-0.95, 0.2, 0.1],
        [-0.96, 0.2, 0.1],
        [-0.92, 0.2, 0.3],
      ],
      radius: 0.072,
      leafDensity: isIOS ? 0.8 : 1.25,
      hangLength: 1.35,
      seed: seed * 23 + 11,
    },
  ];

  // Add second side-eave ivy drape & gable foliage on desktop
  if (!isIOS) {
    ivyStrokes.push({
      id: `bldg-ivy-eave-r-${seed}`,
      kind: 'hangingIvy',
      points: [
        [upperHalfW + 0.72, floorY + wallH + 0.08, -upperHalfD * 0.45],
        [upperHalfW + 0.78, floorY + wallH + 0.06, upperHalfD * 0.05],
        [upperHalfW + 0.72, floorY + wallH + 0.08, upperHalfD * 0.48],
      ],
      normals: [
        [0.95, 0.2, -0.1],
        [0.96, 0.2, 0.0],
        [0.92, 0.2, 0.25],
      ],
      radius: 0.07,
      leafDensity: 1.15,
      hangLength: 1.25,
      seed: seed * 29 + 13,
    });
  }

  const ivyGroup = buildSurfaceVinesGroup(ivyStrokes);
  ivyGroup.traverse((o) => {
    o.userData.skipArchPick = true;
  });
  root.add(ivyGroup);

  // 2. Irregular Mossy Anchoring Boulders & Lush Grass/Bush Tufts hugging foundation (keeps doorway clear!)
  const tuftMat = new THREE.MeshStandardMaterial({ color: '#4B8231', roughness: 0.88 });
  const brightTuftMat = new THREE.MeshStandardMaterial({ color: '#6AA43C', roughness: 0.86 });
  const boulderGeo = new THREE.DodecahedronGeometry(0.45, 1);
  const bushGeo = new THREE.DodecahedronGeometry(0.36, 1);

  const cornerSpots: Array<[number, number, number]> = [
    [-halfW - 0.42, halfD + 0.46, 1.05],
    [halfW + 0.42, halfD + 0.48, 0.96],
    [-halfW - 0.45, -halfD - 0.35, 1.12],
    [halfW + 0.45, -halfD - 0.38, 1.02],
  ];
  for (let i = 0; i < cornerSpots.length; i++) {
    const [bx, bz, sc] = cornerSpots[i];
    const rock = new THREE.Mesh(boulderGeo, stoneMat);
    rock.position.set(bx, 0.22 * sc, bz);
    rock.scale.set(sc * 1.15, sc * 0.72, sc * 1.05);
    rock.rotation.set(0.2 * i, i * 1.1, 0.15);
    rock.castShadow = !isIOS;
    rock.receiveShadow = true;
    rock.userData.skipArchPick = true;
    root.add(rock);

    // Moss cap on top of anchoring boulder
    const mCap = new THREE.Mesh(boulderGeo, mossMat);
    mCap.position.set(bx, 0.4 * sc, bz);
    mCap.scale.set(sc * 0.92, sc * 0.24, sc * 0.86);
    mCap.userData.skipArchPick = true;
    root.add(mCap);

    // Lush stylized shrub tuft nestled right beside the boulder
    const bush = new THREE.Mesh(bushGeo, i % 2 === 0 ? tuftMat : brightTuftMat);
    bush.position.set(bx + Math.sign(bx) * 0.42, 0.28, bz - Math.sign(bz) * 0.25);
    bush.scale.set(1.25, 0.88, 1.18);
    bush.userData.skipArchPick = true;
    root.add(bush);
  }

  // 3. Perimeter Storytelling Props (kept strictly outside doorway |x| > doorHalfW + 0.95)
  const frontPropX = Math.max(doorHalfW + 1.35, halfW * 0.62);

  // 3a. Stacked iron-banded wooden barrels on front-left or front-right corner
  const barrelSide = seed % 2 === 0 ? -1 : 1;
  const barrels = buildStackedBarrelsGroup(woodMat, ironMat, seed);
  barrels.position.set(barrelSide * (frontPropX + 0.35), 0.02, halfD + 0.72);
  barrels.rotation.y = barrelSide * 0.35;
  root.add(barrels);

  // 3b. Leaning wooden ladder propped against the side or front wall
  const ladder = buildLeaningLadderGroup(timberMat, woodMat, isTwoStory ? 3.25 : 2.65);
  if (seed % 3 === 0) {
    ladder.position.set(-barrelSide * (frontPropX + 0.55), 0.02, halfD + 0.62);
  } else {
    ladder.position.set(-halfW - 0.55, 0.02, halfD * 0.32);
    ladder.rotation.y = -Math.PI / 2;
  }
  root.add(ladder);

  // 3c. Wooden handcart brimming with red apples on Tavern, Greengrocer, Bakery, and half of cottages!
  const showAppleCart =
    buildingType === 'greengrocer' ||
    buildingType === 'tavern' ||
    buildingType === 'bakery' ||
    (buildingType === 'cottage' && seed % 2 === 0);
  if (showAppleCart) {
    const cart = buildAppleHandcartGroup(timberMat, woodMat, ironMat, seed);
    const cartSide = -barrelSide;
    cart.position.set(cartSide * (halfW + 1.18), 0.02, halfD + 0.92);
    cart.rotation.y = cartSide > 0 ? -0.48 : 0.52;
    root.add(cart);
  }

  // 3d. Swaying colorful laundry clothesline hung beneath the overhanging upper gallery / jetty!
  if (isTwoStory) {
    const lineW = Math.min(2.35, Math.max(1.45, (halfW - doorHalfW) * 0.82));
    const { group: clothesGroup, swayHandles: cHandles } = buildClotheslineGroup(lineW, seed);
    const lineSide = barrelSide;
    clothesGroup.position.set(
      lineSide * (doorHalfW + lineW * 0.56 + 0.25),
      loftY - 0.14,
      halfD + Math.max(0.32, jettyOut * 0.82)
    );
    root.add(clothesGroup);
    swayHandles.push(...cHandles);
  }

  return swayHandles;
}

/**
 * Builds the iconic Storybook Village Watchtower from the reference image:
 * - Stone & peeled-plaster square shaft with irregular corner quoins and climbing ivy
 * - Overhanging timber-framed upper belfry box supported by chunky angled knee braces
 * - Recessed leaded-diamond windows & protruding wooden shutter boxes
 * - Steep flared concave indigo-plum skirt pyramid roof with upturned corner eaves
 * - Fluttering crimson pennant flag mounted at the spire!
 */
export function buildStorybookWatchtowerMesh(seed = 42): THREE.Group {
  const root = new THREE.Group();
  const isIOS = isIOSDevice();
  const tex = getStorybookTextures();

  const plasterMat = new THREE.MeshStandardMaterial({
    color: '#EFE5D2',
    map: tex.plasterMap,
    bumpMap: tex.plasterBump,
    bumpScale: 0.035,
    roughness: 0.88,
  });
  const stoneMat = new THREE.MeshStandardMaterial({
    color: '#A8A298',
    map: tex.stoneMap,
    bumpMap: tex.stoneBump,
    bumpScale: 0.04,
    roughness: 0.9,
  });
  const timberMat = new THREE.MeshStandardMaterial({
    color: '#8C5B35',
    map: tex.timberMap,
    bumpMap: tex.timberBump,
    bumpScale: 0.03,
    roughness: 0.82,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: '#535B96',
    map: tex.roofMap,
    roughness: 0.78,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#43587A',
    emissive: '#F59E0B',
    emissiveIntensity: 0.28,
    roughness: 0.25,
  });

  // 1. Wide Stone Base Plinth
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.8, 4.4), stoneMat);
  plinth.position.y = 0.9;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  root.add(plinth);

  // 2. Tall Peeled-Plaster Tower Shaft with Chunky Corner Quoins
  const shaftH = 7.4;
  const shaftW = 3.55;
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(shaftW, shaftH, shaftW), plasterMat);
  shaft.position.y = 1.8 + shaftH * 0.5;
  shaft.castShadow = true;
  shaft.receiveShadow = true;
  root.add(shaft);

  // Staggered stone corner quoins running all the way up the shaft
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      for (let q = 0; q < 9; q++) {
        const qw = q % 2 === 0 ? 0.62 : 0.46;
        const qd = q % 2 === 0 ? 0.46 : 0.62;
        const quoin = new THREE.Mesh(new THREE.BoxGeometry(qw, 0.52, qd), stoneMat);
        quoin.position.set(sx * (shaftW * 0.5 - 0.08), 2.1 + q * 0.78, sz * (shaftW * 0.5 - 0.08));
        quoin.castShadow = !isIOS;
        root.add(quoin);
      }
    }
  }

  // 3. Overhanging Timber-Framed Upper Belfry Room (Jettying!) + Angled Knee Braces
  const belfryY = 1.8 + shaftH;
  const belfryW = 4.55;
  const belfryH = 2.65;

  // Floor collar beam + angled knee braces on all 4 faces
  const collar = new THREE.Mesh(new THREE.BoxGeometry(belfryW + 0.16, 0.28, belfryW + 0.16), timberMat);
  collar.position.y = belfryY;
  collar.castShadow = true;
  root.add(collar);

  for (let sideIdx = 0; sideIdx < 4; sideIdx++) {
    const faceGroup = new THREE.Group();
    faceGroup.rotation.y = (sideIdx * Math.PI) / 2;
    for (const bx of [-1.45, 0, 1.45]) {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.05, 0.2), timberMat);
      brace.position.set(bx, belfryY - 0.45, shaftW * 0.5 + 0.22);
      brace.rotation.x = 0.52;
      brace.castShadow = !isIOS;
      faceGroup.add(brace);
    }
    root.add(faceGroup);
  }

  const belfryCore = new THREE.Mesh(new THREE.BoxGeometry(belfryW - 0.12, belfryH, belfryW - 0.12), plasterMat);
  belfryCore.position.y = belfryY + belfryH * 0.5;
  belfryCore.castShadow = true;
  belfryCore.receiveShadow = true;
  root.add(belfryCore);

  // Chunky beveled corner posts, rails, X-braces, and recessed diamond window on each belfry face
  for (let sideIdx = 0; sideIdx < 4; sideIdx++) {
    const fg = new THREE.Group();
    fg.rotation.y = (sideIdx * Math.PI) / 2;
    const zFace = belfryW * 0.5;

    for (const px of [-belfryW * 0.5, -0.75, 0.75, belfryW * 0.5]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, belfryH + 0.1, 0.22), timberMat);
      post.position.set(px, belfryY + belfryH * 0.5, zFace);
      fg.add(post);
    }
    for (const py of [belfryY + 0.16, belfryY + belfryH * 0.42, belfryY + belfryH - 0.12]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(belfryW + 0.14, 0.2, 0.22), timberMat);
      rail.position.set(0, py, zFace);
      fg.add(rail);
    }
    // Recessed belfry window with diamond lattice
    const wPane = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.92, 0.08), glassMat);
    wPane.position.set(0, belfryY + belfryH * 0.68, zFace - 0.05);
    fg.add(wPane);
    for (const ang of [Math.PI / 4, -Math.PI / 4]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.05, 0.08), timberMat);
      bar.position.set(0, belfryY + belfryH * 0.68, zFace + 0.01);
      bar.rotation.z = ang;
      fg.add(bar);
    }
    root.add(fg);
  }

  // 4. Steep Flared Concave Skirt Pyramid Roof (Indigo-Plum Tiles!) + Chunky Timber Corner Ribs
  const roofBaseY = belfryY + belfryH;
  const roofPeakH = 4.65;
  const baseHalf = belfryW * 0.5 + 0.95;
  const rSteps = 10;
  const verts: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];

  for (let side = 0; side < 4; side++) {
    const a0 = (side * Math.PI) / 2 + Math.PI / 4;
    const a1 = ((side + 1) * Math.PI) / 2 + Math.PI / 4;
    const c0 = Math.cos(a0) * Math.SQRT2;
    const s0 = Math.sin(a0) * Math.SQRT2;
    const c1 = Math.cos(a1) * Math.SQRT2;
    const s1 = Math.sin(a1) * Math.SQRT2;
    const baseV = verts.length / 3;

    for (let r = 0; r <= rSteps; r++) {
      const u = r / rSteps; // 0 = apex, 1 = wide flared skirt eave
      // Concave bell/skirt curve: steep spire flaring wide out at bottom!
      const rad = baseHalf * Math.pow(u, 0.82);
      let y = roofPeakH * (1 - Math.pow(u, 0.68));
      if (u > 0.72) {
        y += Math.pow((u - 0.72) / 0.28, 2.0) * 0.22;
      }
      for (let c = 0; c <= 4; c++) {
        const v = c / 4;
        const x = THREE.MathUtils.lerp(c0, c1, v) * rad;
        const z = THREE.MathUtils.lerp(s0, s1, v) * rad;
        verts.push(x, roofBaseY + y, z);
        uvs.push(u, v);
      }
    }
    const stride = 5;
    for (let r = 0; r < rSteps; r++) {
      for (let c = 0; c < 4; c++) {
        const p00 = baseV + r * stride + c;
        const p01 = p00 + 1;
        const p10 = baseV + (r + 1) * stride + c;
        const p11 = p10 + 1;
        idx.push(p00, p10, p01, p01, p10, p11);
      }
    }
  }
  const roofGeo = new THREE.BufferGeometry();
  roofGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  roofGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  roofGeo.setIndex(idx);
  roofGeo.computeVertexNormals();
  const roofMesh = new THREE.Mesh(roofGeo, roofMat);
  roofMesh.castShadow = true;
  roofMesh.receiveShadow = true;
  root.add(roofMesh);

  // Heavy flared timber eave trim around roof skirt
  const eaveTrim = new THREE.Mesh(
    new THREE.BoxGeometry(baseHalf * 2 + 0.14, 0.24, baseHalf * 2 + 0.14),
    timberMat
  );
  eaveTrim.position.y = roofBaseY + 0.08;
  root.add(eaveTrim);

  // 5. Spire Pole & Fluttering Crimson Pennant Flag
  const spireY = roofBaseY + roofPeakH;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.065, 1.85, 6), timberMat);
  pole.position.y = spireY + 0.85;
  root.add(pole);

  const flagPivot = new THREE.Group();
  flagPivot.position.set(0, spireY + 1.48, 0);
  const flagShape = new THREE.Shape();
  flagShape.moveTo(0, 0.28);
  flagShape.lineTo(1.55, 0.1);
  flagShape.lineTo(1.22, -0.02);
  flagShape.lineTo(1.62, -0.18);
  flagShape.lineTo(0, -0.24);
  flagShape.closePath();
  const flagGeo = new THREE.ShapeGeometry(flagShape, 4);
  const flagMat = new THREE.MeshStandardMaterial({
    color: '#D63B3B',
    roughness: 0.78,
    side: THREE.DoubleSide,
  });
  const flagMesh = new THREE.Mesh(flagGeo, flagMat);
  flagPivot.add(flagMesh);
  root.add(flagPivot);

  // 6. Climbing 3D Ivy spiraling up the watchtower stone shaft!
  const towerIvy = buildSurfaceVinesGroup([
    {
      id: `watchtower-ivy-1-${seed}`,
      kind: 'leafyVine',
      points: [
        [-shaftW * 0.52, 1.9, shaftW * 0.4],
        [-shaftW * 0.52, 4.2, 0.2],
        [-shaftW * 0.52, 6.4, -shaftW * 0.3],
        [-shaftW * 0.2, 8.2, -shaftW * 0.52],
      ],
      normals: [
        [-1, 0, 0.2],
        [-1, 0, 0],
        [-1, 0, -0.2],
        [0, 0, -1],
      ],
      radius: 0.085,
      leafDensity: isIOS ? 0.85 : 1.3,
      hangLength: 0.85,
      seed: seed + 91,
    },
    {
      id: `watchtower-ivy-2-${seed}`,
      kind: 'leafyVine',
      points: [
        [shaftW * 0.52, 2.0, -shaftW * 0.2],
        [shaftW * 0.52, 4.8, shaftW * 0.28],
        [shaftW * 0.15, 7.2, shaftW * 0.52],
      ],
      normals: [
        [1, 0, 0],
        [1, 0, 0.2],
        [0, 0, 1],
      ],
      radius: 0.08,
      leafDensity: isIOS ? 0.85 : 1.25,
      hangLength: 0.75,
      seed: seed + 137,
    },
  ]);
  root.add(towerIvy);

  root.userData.swayingClothItems = [
    {
      mesh: flagPivot,
      phase: seed * 0.7,
      amp: 0.26,
      axis: 'z',
    } as StorybookClothSwayHandle,
  ];
  return root;
}

/**
 * Automatically strings festive sagging fabric bunting garlands (sky blue, lavender-plum,
 * warm cream, and coral-rose triangular pennants) between neighboring upper-story building eaves
 * across village streets & squares — batched into just 2 draw calls for effortless iOS speed!
 */
export function buildVillageStreetBuntingGroup(buildingRoots: THREE.Object3D[]): THREE.Group {
  const group = new THREE.Group();
  group.name = 'VillageStreetBuntingGroup';
  if (buildingRoots.length < 2) return group;

  const isIOS = isIOSDevice();
  interface AnchorInfo {
    pos: THREE.Vector3;
    eaveY: number;
    radius: number;
  }
  const anchors: AnchorInfo[] = [];

  for (const b of buildingRoots) {
    const spec = b.userData?.walkInSpec as
      | { halfW?: number; halfD?: number; wallHeight?: number; floorOffset?: number }
      | undefined;
    if (!spec) continue;
    const s = Math.max(0.65, b.scale.x || 1);
    const halfW = (spec.halfW ?? 5.2);
    const halfD = (spec.halfD ?? 4.4);
    const wallH = Math.max(5.2, spec.wallHeight ?? 5.6);
    anchors.push({
      pos: b.position.clone(),
      eaveY: b.position.y + (spec.floorOffset ?? 0.2) + wallH * 0.82 * (s > 1.05 ? 1 : 1),
      radius: Math.max(halfW, halfD) * 0.92,
    });
  }
  if (anchors.length < 2) return group;

  // Pick clean non-crowded spans between neighboring buildings (11m .. 42m apart)
  const ropeGeos: THREE.BufferGeometry[] = [];
  const flagGeos: THREE.BufferGeometry[] = [];
  const maxSpans = isIOS ? 5 : 10;
  const usedDegree = new Array(anchors.length).fill(0);

  const pairs: Array<{ i: number; j: number; dist: number }> = [];
  for (let i = 0; i < anchors.length; i++) {
    for (let j = i + 1; j < anchors.length; j++) {
      const dist = Math.hypot(
        anchors[i].pos.x - anchors[j].pos.x,
        anchors[i].pos.z - anchors[j].pos.z
      );
      if (dist >= 11 && dist <= 36) {
        pairs.push({ i, j, dist });
      }
    }
  }
  pairs.sort((a, b) => a.dist - b.dist);

  // Flag pennant color palette matching Silke Van Der Smissen's ArtStation piece
  const flagPalette = [
    new THREE.Color('#6BAEE8'), // sky blue
    new THREE.Color('#7C5BA6'), // muted lavender-plum
    new THREE.Color('#F5ECD9'), // warm cream
    new THREE.Color('#538CC6'), // cerulean
    new THREE.Color('#9569A8'), // soft violet
    new THREE.Color('#D67474'), // warm dusty rose
  ];

  // Reusable non-indexed pennant triangle geometry
  const makePennantGeo = (width: number, drop: number): THREE.BufferGeometry => {
    const verts = new Float32Array([
      -width * 0.5, 0, 0,
      width * 0.5, 0, 0,
      0, -drop, 0.04,
    ]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    g.computeVertexNormals();
    return g;
  };
  const baseFlagGeo = makePennantGeo(0.56, 0.88);
  const upVec = new THREE.Vector3(0, 1, 0);
  const mat4 = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const scaleV = new THREE.Vector3(1, 1, 1);

  let spanCount = 0;
  for (const { i, j, dist } of pairs) {
    if (spanCount >= maxSpans) break;
    if (usedDegree[i] >= 2 || usedDegree[j] >= 2) continue;
    usedDegree[i]++;
    usedDegree[j]++;

    const a = anchors[i];
    const b = anchors[j];
    const dir = new THREE.Vector3(b.pos.x - a.pos.x, 0, b.pos.z - a.pos.z).normalize();
    const pStart = new THREE.Vector3(
      a.pos.x + dir.x * (a.radius * 0.82),
      a.eaveY,
      a.pos.z + dir.z * (a.radius * 0.82)
    );
    const pEnd = new THREE.Vector3(
      b.pos.x - dir.x * (b.radius * 0.82),
      b.eaveY,
      b.pos.z - dir.z * (b.radius * 0.82)
    );

    const spanDist = pStart.distanceTo(pEnd);
    if (spanDist < 3.5) continue;

    // Graceful catenary sag keeping plenty of headroom above village street (min height ~4.6m+)
    const sag = Math.min(2.15, spanDist * 0.095);
    const pts: THREE.Vector3[] = [];
    for (let k = 0; k <= 6; k++) {
      const t = k / 6;
      const p = pStart.clone().lerp(pEnd, t);
      p.y -= Math.sin(t * Math.PI) * sag;
      pts.push(p);
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const rope = new THREE.TubeGeometry(curve, isIOS ? 10 : 16, 0.022, 4, false);
    const nonIdxRope = rope.index ? rope.toNonIndexed() : rope;
    if (nonIdxRope !== rope) rope.dispose();
    ropeGeos.push(nonIdxRope);

    // Populate triangular fabric pennants along the sagging rope
    const flagSpacing = isIOS ? 1.15 : 0.82;
    const flagCount = Math.max(4, Math.min(26, Math.floor(spanDist / flagSpacing)));
    const yaw = Math.atan2(dir.x, dir.z) + Math.PI / 2;

    for (let f = 0; f < flagCount; f++) {
      const t = (f + 0.5) / flagCount;
      const p = curve.getPointAt(t);
      const col = flagPalette[(spanCount * 3 + f) % flagPalette.length];

      quat.setFromAxisAngle(upVec, yaw);
      const tilt = new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(1, 0, 0),
        0.12 + Math.sin(f * 1.9 + spanCount) * 0.14
      );
      quat.multiply(tilt);
      mat4.compose(p, quat, scaleV);

      const fg = baseFlagGeo.clone();
      fg.applyMatrix4(mat4);
      const vCount = fg.getAttribute('position').count;
      const colors = new Float32Array(vCount * 3);
      for (let vi = 0; vi < vCount; vi++) {
        colors[vi * 3] = col.r;
        colors[vi * 3 + 1] = col.g;
        colors[vi * 3 + 2] = col.b;
      }
      fg.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      flagGeos.push(fg);
    }

    spanCount++;
  }

  baseFlagGeo.dispose();

  if (ropeGeos.length > 0) {
    const mergedRope = mergeGeometries(ropeGeos, false);
    for (const g of ropeGeos) g.dispose();
    if (mergedRope) {
      const ropeMesh = new THREE.Mesh(
        mergedRope,
        new THREE.MeshStandardMaterial({ color: '#6E553B', roughness: 0.92 })
      );
      ropeMesh.userData.skipArchPick = true;
      group.add(ropeMesh);
    }
  }
  if (flagGeos.length > 0) {
    const mergedFlags = mergeGeometries(flagGeos, false);
    for (const g of flagGeos) g.dispose();
    if (mergedFlags) {
      const flagMesh = new THREE.Mesh(
        mergedFlags,
        new THREE.MeshStandardMaterial({
          color: '#ffffff',
          roughness: 0.78,
          side: THREE.DoubleSide,
          vertexColors: true,
        })
      );
      flagMesh.userData.skipArchPick = true;
      group.add(flagMesh);
    }
  }

  return group;
}

import * as THREE from 'three';
import type {
  PickupMeshKind,
  PropPresetId,
} from '../../types/maker';
import {
  getTerrainTextureAtlas,
} from '../rendering/proceduralTextures';
import {
  createDetailedPineTierGeometry,
  createFlutedStumpGeometry,
  createOrganicTrunkGeometry,
  createSculptedCanopyLobeGeometry,
} from '../foliage/treeGeometry';
import {
  buildStylizedFireAssembly,
  createStylizedLanternHaloMesh,
} from '../rendering/stylizedVfxMaterials';
import {
  polygonizeSdfToGeometry,
  SdfFieldEvaluator,
  type SdfPrimitive,
} from '../world/sdfMarchingCubes';

export function buildPropPresetMesh(preset: PropPresetId): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#747C8C', roughness: 0.88, flatShading: true });
  const darkStoneMat = new THREE.MeshStandardMaterial({ color: '#4B5260', roughness: 0.9, flatShading: true });
  const oakMat = new THREE.MeshStandardMaterial({ color: '#6E4224', roughness: 0.82 });
  const pineWoodMat = new THREE.MeshStandardMaterial({ color: '#9C6334', roughness: 0.78 });
  const plasterMat = new THREE.MeshStandardMaterial({ color: '#F2E5CE', roughness: 0.86 });
  const roofMat = new THREE.MeshStandardMaterial({ color: '#8C3B2B', roughness: 0.78, flatShading: true });
  const mossRoofMat = new THREE.MeshStandardMaterial({ color: '#4E7A3C', roughness: 0.84, flatShading: true });
  const goldMat = new THREE.MeshStandardMaterial({ color: '#F59E0B', roughness: 0.35, metalness: 0.65 });
  const lanternGlowMat = new THREE.MeshStandardMaterial({
    color: '#FFE699',
    emissive: '#FF9F1C',
    emissiveIntensity: 1.6,
    roughness: 0.2,
  });

  const tagPropArch = (
    m: THREE.Object3D,
    archPartId: string,
    archPartLabel: string,
    archRole: 'wall' | 'roof' | 'stone' | 'trim' | 'door' | 'sign' | 'floor',
    archExterior = true
  ) => {
    m.userData.archPartId = archPartId;
    m.userData.archPartLabel = archPartLabel;
    m.userData.archRole = archRole;
    m.userData.archExterior = archExterior;
  };

  if (preset === 'tavern') {
    // Woodland Acorn & Lantern Tavern
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.45, 5.4, 6, 2, 5), darkStoneMat);
    plinth.position.y = 0.22;
    plinth.receiveShadow = true;
    plinth.castShadow = true;
    tagPropArch(plinth, 'foundation', 'Stone Foundation', 'stone', true);

    const mainHall = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.75, 4.0, 6, 4, 5), plasterMat);
    mainHall.position.set(0, 1.82, -0.35);
    mainHall.castShadow = true;
    mainHall.receiveShadow = true;
    tagPropArch(mainHall, 'tavernWalls', 'Tavern Walls', 'wall', true);

    // Half-timber oak beams
    for (const bx of [-2.75, -0.95, 0.95, 2.75]) {
      const postF = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.8, 0.14), oakMat);
      postF.position.set(bx, 1.82, 1.66);
      const postB = postF.clone();
      postB.position.z = -2.36;
      tagPropArch(postF, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
      tagPropArch(postB, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
      g.add(postF, postB);
    }
    const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(5.76, 0.2, 4.18), oakMat);
    crossBeam.position.set(0, 2.55, -0.35);
    tagPropArch(crossBeam, 'timberTrim', 'Timber Framing & Beams', 'trim', true);

    // Pitched shingle roof
    const roofGeo = new THREE.ConeGeometry(4.45, 2.35, 4, 4);
    roofGeo.rotateY(Math.PI / 4);
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.scale.set(1.05, 1.0, 0.78);
    roof.position.set(0, 4.25, -0.35);
    roof.castShadow = true;
    tagPropArch(roof, 'roofMain', 'Pitched Roof', 'roof', true);

    // Stone chimney
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.85, 2.9, 0.85, 2, 4, 2), stoneMat);
    chimney.position.set(2.05, 3.85, -1.25);
    chimney.castShadow = true;
    tagPropArch(chimney, 'chimney', 'Stone Chimney', 'stone', true);
    const chimneyCap = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.18, 1.02), darkStoneMat);
    chimneyCap.position.set(2.05, 5.32, -1.25);
    tagPropArch(chimneyCap, 'chimney', 'Stone Chimney', 'stone', true);

    // Front oak porch & deck
    const porchDeck = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.24, 1.5, 6, 1, 2), pineWoodMat);
    porchDeck.position.set(0, 0.44, 2.25);
    porchDeck.receiveShadow = true;
    tagPropArch(porchDeck, 'porchDeck', 'Porch Deck', 'trim', true);
    const porchRoof = new THREE.Mesh(new THREE.BoxGeometry(5.9, 0.18, 1.7, 6, 1, 2), roofMat);
    porchRoof.position.set(0, 2.24, 2.25);
    porchRoof.rotation.x = 0.2;
    porchRoof.castShadow = true;
    tagPropArch(porchRoof, 'porchRoof', 'Porch Roof', 'roof', true);

    for (const px of [-2.6, -1.1, 1.1, 2.6]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.85, 8), oakMat);
      col.position.set(px, 1.32, 2.86);
      col.castShadow = true;
      tagPropArch(col, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
      g.add(col);
    }

    // Arched door + warm glowing windows
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.75, 0.14, 2, 4, 1), oakMat);
    door.position.set(0, 1.32, 1.66);
    tagPropArch(door, 'frontDoor', 'Front Door', 'door', true);
    for (const wx of [-1.8, 1.8]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.78, 0.14), lanternGlowMat);
      win.position.set(wx, 1.62, 1.66);
      win.userData.skipArchPick = true;
      g.add(win);
    }

    // Hanging porch lanterns + barrels + outdoor picnic table
    for (const lx of [-1.1, 1.1]) {
      const lan = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.28, 6), lanternGlowMat);
      lan.position.set(lx, 1.92, 2.86);
      lan.userData.skipArchPick = true;
      g.add(lan);
    }
    const signBoard = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.56, 0.1, 3, 2, 1), goldMat);
    signBoard.position.set(0, 2.62, 2.95);
    tagPropArch(signBoard, 'signBoard', 'Hanging Signboard', 'sign', true);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.3, 0.68, 10), pineWoodMat);
    barrel.position.set(-2.15, 0.9, 2.2);
    barrel.castShadow = true;
    const tableTop = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.1, 0.85), pineWoodMat);
    tableTop.position.set(2.1, 0.72, 3.6);
    tableTop.castShadow = true;
    const bench = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 0.34), oakMat);
    bench.position.set(2.1, 0.4, 4.22);

    // Festive colorful bunting garland across porch
    const buntingColors = ['#F59E0B', '#EC4899', '#22C55E', '#38BDF8', '#A855F7'];
    for (let i = 0; i < 9; i++) {
      const bx = -2.4 + i * 0.6;
      const sag = Math.sin((i / 8) * Math.PI) * 0.18;
      const pennant = new THREE.Mesh(
        new THREE.ConeGeometry(0.11, 0.24, 3),
        new THREE.MeshStandardMaterial({ color: buntingColors[i % buntingColors.length], roughness: 0.45 })
      );
      pennant.rotation.x = Math.PI;
      pennant.position.set(bx, 2.08 - sag, 2.96);
      pennant.userData.skipArchPick = true;
      g.add(pennant);
    }

    g.add(
      plinth,
      mainHall,
      crossBeam,
      roof,
      chimney,
      chimneyCap,
      porchDeck,
      porchRoof,
      door,
      signBoard,
      barrel,
      tableTop,
      bench
    );
  } else if (preset === 'cottage') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.05, 3.1, 4, 4, 4), plasterMat);
    base.position.y = 1.02;
    base.castShadow = true;
    tagPropArch(base, 'cottageWalls', 'Cottage Walls', 'wall', true);
    const roofGeo = new THREE.ConeGeometry(2.85, 1.75, 4, 3);
    roofGeo.rotateY(Math.PI / 4);
    const roof = new THREE.Mesh(roofGeo, mossRoofMat);
    roof.position.y = 2.8;
    roof.castShadow = true;
    tagPropArch(roof, 'roofMain', 'Pitched Roof', 'roof', true);
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.54, 1.45, 0.54, 2, 3, 2), stoneMat);
    chimney.position.set(0.95, 2.95, -0.7);
    tagPropArch(chimney, 'chimney', 'Stone Chimney', 'stone', true);
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.84, 1.32, 0.14, 2, 3, 1), oakMat);
    door.position.set(0, 0.66, 1.56);
    tagPropArch(door, 'frontDoor', 'Front Door', 'door', true);
    const winL = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.54, 0.14), lanternGlowMat);
    winL.position.set(-0.98, 1.15, 1.56);
    winL.userData.skipArchPick = true;
    const flowerBox = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.22, 0.28), pineWoodMat);
    flowerBox.position.set(-0.98, 0.72, 1.66);
    tagPropArch(flowerBox, 'timberTrim', 'Window Box Trim', 'trim', true);
    g.add(base, roof, chimney, door, winL, flowerBox);
  } else if (preset === 'dock') {
    for (const px of [-1.2, 1.2]) {
      for (const pz of [-2.4, 0, 2.4]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.14, 2.1, 8), oakMat);
        post.position.set(px, 0.55, pz);
        post.castShadow = true;
        g.add(post);
      }
    }
    const deck = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.18, 5.6), pineWoodMat);
    deck.position.set(0, 0.82, 0);
    deck.castShadow = true;
    deck.receiveShadow = true;
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.12, 0.26, 6), lanternGlowMat);
    lantern.position.set(1.2, 1.74, 2.4);
    const lanternHalo = createStylizedLanternHaloMesh(0.46, false);
    lanternHalo.position.set(1.2, 1.74, 2.4);
    g.add(deck, lantern, lanternHalo);
  } else if (preset === 'campfire') {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), stoneMat);
      st.position.set(Math.cos(a) * 0.72, 0.14, Math.sin(a) * 0.72);
      st.castShadow = true;
      g.add(st);
    }
    for (const rotY of [0.4, -0.5, 1.3]) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 1.1, 7), oakMat);
      log.rotation.z = Math.PI / 2;
      log.rotation.y = rotY;
      log.position.y = 0.16;
      g.add(log);
    }
    const campfireFlame = buildStylizedFireAssembly({
      variant: 'campfire',
      width: 0.68,
      height: 0.84,
      glowRadius: 0.68,
      includeSideLicks: true,
    });
    campfireFlame.position.y = 0.18;
    g.add(campfireFlame);
  } else if (preset === 'ramp') {
    // Wide drive-over wooden stunt ramp (4.6m wide, 6.2m long, 1.6m peak at +Z)
    const length = 6.2;
    const width = 4.6;
    const height = 1.6;
    const rampGeo = new THREE.BufferGeometry();
    const hw = width * 0.5;
    const hl = length * 0.5;
    // Wedge sloped from y=0 at -hl up to y=height at +hl
    const verts = new Float32Array([
      // Sloped top quad (2 tris)
      -hw, 0, -hl,   hw, 0, -hl,   hw, height, hl,
      -hw, 0, -hl,   hw, height, hl,  -hw, height, hl,
      // Back vertical face (+hl)
      -hw, 0, hl,   -hw, height, hl,   hw, height, hl,
      -hw, 0, hl,    hw, height, hl,   hw, 0, hl,
      // Left side tri
      -hw, 0, -hl,  -hw, height, hl,  -hw, 0, hl,
      // Right side tri
       hw, 0, -hl,   hw, 0, hl,        hw, height, hl,
    ]);
    rampGeo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    rampGeo.computeVertexNormals();
    const deckMat = new THREE.MeshStandardMaterial({ color: '#B45309', roughness: 0.76, side: THREE.DoubleSide });
    const wedge = new THREE.Mesh(rampGeo, deckMat);
    wedge.castShadow = true;
    wedge.receiveShadow = true;
    const stripeMat = new THREE.MeshStandardMaterial({
      color: '#FACC15',
      emissive: '#D97706',
      emissiveIntensity: 0.35,
      roughness: 0.4,
    });
    const lipBar = new THREE.Mesh(new THREE.BoxGeometry(width + 0.08, 0.14, 0.32), stripeMat);
    lipBar.position.set(0, height - 0.04, hl - 0.16);
    g.add(wedge, lipBar);
  } else if (preset === 'checkpointArch') {
    const colL = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 4.4, 8), oakMat);
    colL.position.set(-3.8, 2.2, 0);
    colL.castShadow = true;
    const colR = colL.clone();
    colR.position.x = 3.8;
    const banner = new THREE.Mesh(
      new THREE.BoxGeometry(8.0, 0.78, 0.24),
      new THREE.MeshStandardMaterial({ color: '#20B46A', emissive: '#059669', emissiveIntensity: 0.25, roughness: 0.5 })
    );
    banner.position.set(0, 4.15, 0);
    banner.castShadow = true;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.22, 0.28), goldMat);
    stripe.position.set(0, 4.15, 0);
    g.add(colL, colR, banner, stripe);
  } else if (preset === 'flightCube') {
    // Glowing Mario-Kart-inspired winged Flight Bonus Cube
    const cubeRoot = new THREE.Group();
    cubeRoot.position.y = 1.45;
    cubeRoot.userData.floatSpin = true;

    const glassBoxMat = new THREE.MeshStandardMaterial({
      color: '#38BDF8',
      emissive: '#0EA5E9',
      emissiveIntensity: 0.9,
      roughness: 0.14,
      metalness: 0.25,
      transparent: true,
      opacity: 0.78,
    });
    const crate = new THREE.Mesh(new THREE.BoxGeometry(1.35, 1.35, 1.35), glassBoxMat);
    crate.rotation.set(Math.PI / 6, Math.PI / 4, 0);
    crate.castShadow = true;

    const frameMat = new THREE.MeshStandardMaterial({
      color: '#FACC15',
      emissive: '#F59E0B',
      emissiveIntensity: 0.55,
      roughness: 0.25,
      metalness: 0.72,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.08, 8, 20), frameMat);
    ring.rotation.x = Math.PI / 2;

    // Wing emblems jutting from cube sides
    for (const sx of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.12, 0.42), frameMat);
      wing.position.set(sx * 1.15, 0.18, 0);
      wing.rotation.z = sx * 0.28;
      cubeRoot.add(wing);
    }

    const coreOrb = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.42, 0),
      new THREE.MeshStandardMaterial({
        color: '#FEF3C7',
        emissive: '#FDE047',
        emissiveIntensity: 1.8,
        roughness: 0.1,
      })
    );
    cubeRoot.add(crate, ring, coreOrb);
    g.add(cubeRoot);
  } else if (preset === 'boostPad') {
    const padBase = new THREE.Mesh(
      new THREE.BoxGeometry(4.2, 0.08, 3.4),
      new THREE.MeshStandardMaterial({ color: '#0F172A', roughness: 0.4, metalness: 0.5 })
    );
    padBase.position.y = 0.04;
    padBase.receiveShadow = true;
    const chevMat = new THREE.MeshStandardMaterial({
      color: '#38BDF8',
      emissive: '#0EA5E9',
      emissiveIntensity: 1.6,
      roughness: 0.15,
    });
    for (let i = 0; i < 3; i++) {
      const zOff = -0.95 + i * 0.95;
      const barL = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 0.24), chevMat);
      barL.position.set(-0.65, 0.06, zOff);
      barL.rotation.y = 0.45;
      const barR = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 0.24), chevMat);
      barR.position.set(0.65, 0.06, zOff);
      barR.rotation.y = -0.45;
      g.add(barL, barR);
    }
    g.add(padBase);
  } else if (preset === 'roadBarrier') {
    const legMat = new THREE.MeshStandardMaterial({ color: '#1F2937', roughness: 0.65 });
    for (const lx of [-1.05, 1.05]) {
      const legF = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.96, 0.14), legMat);
      legF.position.set(lx, 0.46, 0.18);
      legF.rotation.x = -0.22;
      legF.castShadow = true;
      const legB = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.96, 0.14), legMat);
      legB.position.set(lx, 0.46, -0.18);
      legB.rotation.x = 0.22;
      legB.castShadow = true;
      const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.18, 8), lanternGlowMat);
      beacon.position.set(lx, 1.08, 0);
      g.add(legF, legB, beacon);
    }
    const plankMat = new THREE.MeshStandardMaterial({ color: '#F97316', roughness: 0.55 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.5 });
    const railTop = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.28, 0.14), plankMat);
    railTop.position.set(0, 0.82, 0);
    railTop.castShadow = true;
    const railMid = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.22, 0.14), stripeMat);
    railMid.position.set(0, 0.46, 0);
    railMid.castShadow = true;
    g.add(railTop, railMid);
  } else if (preset === 'craftingBench') {
    // Artisan Woodland Crafting Bench: heavy timber trestle, plank deck, mini cast-iron anvil,
    // glowing alchemy flask, stone mortar, hammer, and unrolled blueprint scroll
    const ironMat = new THREE.MeshStandardMaterial({
      color: '#39414E',
      roughness: 0.42,
      metalness: 0.78,
      flatShading: true,
    });
    const flaskGlowMat = new THREE.MeshStandardMaterial({
      color: '#34D399',
      emissive: '#10B981',
      emissiveIntensity: 1.25,
      roughness: 0.2,
    });
    const scrollMat = new THREE.MeshStandardMaterial({ color: '#F3E4C6', roughness: 0.85 });

    // Four stout timber legs
    for (const lx of [-0.9, 0.9]) {
      for (const lz of [-0.42, 0.42]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.9, 0.16), oakMat);
        leg.position.set(lx, 0.45, lz);
        leg.castShadow = true;
        leg.receiveShadow = true;
        g.add(leg);
      }
    }

    // Lower storage shelf & cross-stretchers
    const lowerShelf = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.08, 0.8), pineWoodMat);
    lowerShelf.position.set(0, 0.28, 0);
    lowerShelf.castShadow = true;
    lowerShelf.receiveShadow = true;

    // Thick plank benchtop
    const benchTop = new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.14, 1.12, 4, 2, 3), pineWoodMat);
    benchTop.position.set(0, 0.96, 0);
    benchTop.castShadow = true;
    benchTop.receiveShadow = true;

    // Front vise & brass vise screw handle
    const viseJaw = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.12), oakMat);
    viseJaw.position.set(-0.72, 0.86, 0.6);
    const viseHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.34, 6), goldMat);
    viseHandle.rotation.z = Math.PI / 2;
    viseHandle.position.set(-0.72, 0.84, 0.68);

    // Back tool rail + hanging lantern
    const railPostL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.85, 0.1), oakMat);
    railPostL.position.set(-0.94, 1.42, -0.46);
    const railPostR = railPostL.clone();
    railPostR.position.x = 0.94;
    const topCrossRail = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.12, 0.09), oakMat);
    topCrossRail.position.set(0, 1.82, -0.46);
    topCrossRail.castShadow = true;

    const benchLantern = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.24, 6), lanternGlowMat);
    benchLantern.position.set(0.86, 1.62, -0.35);

    // Mini forge anvil (left side of benchtop)
    const anvilBase = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.24), ironMat);
    anvilBase.position.set(-0.66, 1.09, -0.05);
    anvilBase.castShadow = true;
    const anvilBody = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.16, 0.2), ironMat);
    anvilBody.position.set(-0.64, 1.21, -0.05);
    anvilBody.castShadow = true;
    const anvilHorn = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.24, 5), ironMat);
    anvilHorn.rotation.z = -Math.PI / 2;
    anvilHorn.position.set(-0.34, 1.22, -0.05);

    // Crafting hammer resting across the center
    const hammerHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.028, 0.42, 6), oakMat);
    hammerHandle.rotation.z = Math.PI / 2;
    hammerHandle.rotation.y = 0.35;
    hammerHandle.position.set(-0.08, 1.06, 0.25);
    const hammerHead = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.18), ironMat);
    hammerHead.rotation.y = 0.35;
    hammerHead.position.set(0.1, 1.08, 0.18);

    // Blueprint parchment scroll
    const parchment = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.025, 0.36), scrollMat);
    parchment.position.set(0.08, 1.045, -0.14);
    parchment.rotation.y = -0.12;
    const scrollRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.4, 8), scrollMat);
    scrollRoll.rotation.x = Math.PI / 2;
    scrollRoll.rotation.y = -0.12;
    scrollRoll.position.set(-0.15, 1.07, -0.16);

    // Stone mortar + glowing alchemy flask (right side)
    const mortar = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.11, 0.18, 8), stoneMat);
    mortar.position.set(0.56, 1.12, 0.2);
    mortar.castShadow = true;
    const flaskBulb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 10), flaskGlowMat);
    flaskBulb.position.set(0.76, 1.15, -0.12);
    const flaskNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.14, 8), flaskGlowMat);
    flaskNeck.position.set(0.76, 1.3, -0.12);

    g.add(
      lowerShelf,
      benchTop,
      viseJaw,
      viseHandle,
      railPostL,
      railPostR,
      topCrossRail,
      benchLantern,
      anvilBase,
      anvilBody,
      anvilHorn,
      hammerHandle,
      hammerHead,
      parchment,
      scrollRoll,
      mortar,
      flaskBulb,
      flaskNeck
    );
  } else if (preset === 'savePlinth') {
    const plinthSlateMat = new THREE.MeshStandardMaterial({
      color: '#475569',
      roughness: 0.72,
      metalness: 0.14,
      flatShading: true,
    });
    const plinthTrimMat = new THREE.MeshStandardMaterial({
      color: '#94A3B8',
      roughness: 0.45,
      metalness: 0.35,
      flatShading: true,
    });
    const runeGlowMat = new THREE.MeshStandardMaterial({
      color: '#38BDF8',
      emissive: '#0EA5E9',
      emissiveIntensity: 1.55,
      roughness: 0.18,
    });
    const crystalGlowMat = new THREE.MeshStandardMaterial({
      color: '#BAE6FD',
      emissive: '#38BDF8',
      emissiveIntensity: 1.9,
      roughness: 0.12,
      metalness: 0.2,
      flatShading: true,
    });
    const auraMat = new THREE.MeshBasicMaterial({
      color: '#38BDF8',
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const auraDisc = new THREE.Mesh(new THREE.RingGeometry(0.65, 1.38, 28), auraMat);
    auraDisc.rotation.x = -Math.PI / 2;
    auraDisc.position.y = 0.03;

    const baseStep = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.04, 0.22, 8), plinthSlateMat);
    baseStep.position.y = 0.11;
    baseStep.castShadow = true;
    baseStep.receiveShadow = true;

    const midTier = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.78, 0.24, 6), plinthTrimMat);
    midTier.position.y = 0.34;
    midTier.castShadow = true;
    midTier.receiveShadow = true;

    const runeRing = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.055, 8, 24), runeGlowMat);
    runeRing.rotation.x = Math.PI / 2;
    runeRing.position.y = 0.25;

    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 0.92, 6), plinthSlateMat);
    pillar.position.y = 0.9;
    pillar.castShadow = true;

    const crownCap = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.36, 0.18, 6), plinthTrimMat);
    crownCap.position.y = 1.42;
    crownCap.castShadow = true;

    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), crystalGlowMat);
    crystal.scale.set(0.82, 1.48, 0.82);
    crystal.position.y = 2.02;
    crystal.userData.floatSpin = true;

    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.038, 8, 24), runeGlowMat);
    halo.position.y = 1.98;
    halo.rotation.set(1.15, 0.3, 0);
    halo.userData.floatSpin = true;

    g.add(auraDisc, baseStep, midTier, runeRing, pillar, crownCap, crystal, halo);
  } else if (preset === 'choppingLog') {
    const atlas = getTerrainTextureAtlas();
    const barkMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      map: atlas.oakBark,
      bumpMap: atlas.oakBarkBump,
      bumpScale: 0.14,
      roughness: 0.9,
    });
    const ringMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      map: atlas.woodRings,
      roughness: 0.8,
    });
    // Fluted chopping block pedestal
    const blockGeo = createFlutedStumpGeometry(0.38, 0.48, 0.56);
    const block = new THREE.Mesh(blockGeo, [barkMat, ringMat, barkMat]);
    block.position.y = 0.28;
    block.castShadow = true;
    block.receiveShadow = true;
    g.add(block);

    // Whole firewood log resting upright on top ready to be split
    const wholeLogGroup = new THREE.Group();
    wholeLogGroup.position.set(0, 0.84, 0);
    const logMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.21, 0.58, 10), [barkMat, ringMat, ringMat]);
    logMesh.castShadow = true;
    wholeLogGroup.add(logMesh);
    g.add(wholeLogGroup);

    // Two pre-built D-shaped split halves (hidden until chopped with an axe)
    const makeHalf = (side: -1 | 1) => {
      const halfGrp = new THREE.Group();
      halfGrp.position.set(side * 0.04, 0.84, 0);
      halfGrp.visible = false;
      const halfCyl = new THREE.Mesh(
        new THREE.CylinderGeometry(0.19, 0.21, 0.58, 8, 1, false, side < 0 ? Math.PI : 0, Math.PI),
        [barkMat, ringMat, ringMat]
      );
      halfCyl.castShadow = true;
      const splitFace = new THREE.Mesh(
        new THREE.PlaneGeometry(0.39, 0.58),
        new THREE.MeshStandardMaterial({ color: '#E8CFA8', roughness: 0.85, side: THREE.DoubleSide })
      );
      splitFace.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
      halfGrp.add(halfCyl, splitFace);
      return halfGrp;
    };
    const splitLeftGroup = makeHalf(-1);
    const splitRightGroup = makeHalf(1);
    g.add(splitLeftGroup, splitRightGroup);
    g.userData.propKind = 'choppingLog';
    g.userData.choppingLogParts = { wholeLogGroup, splitLeftGroup, splitRightGroup };
  } else if (preset === 'pullLever') {
    const ironMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.4, metalness: 0.78, flatShading: true });
    const gripMat = new THREE.MeshStandardMaterial({ color: '#DC2626', roughness: 0.45, flatShading: true });
    const indicatorMat = new THREE.MeshStandardMaterial({
      color: '#F59E0B',
      emissive: '#D97706',
      emissiveIntensity: 0.65,
      roughness: 0.25,
    });
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.26, 0.62), darkStoneMat);
    base.position.y = 0.13;
    base.castShadow = true;
    base.receiveShadow = true;
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.26, 0.42), ironMat);
    housing.position.y = 0.34;
    housing.castShadow = true;
    const indicator = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), indicatorMat);
    indicator.position.set(0, 0.36, 0.26);

    const leverArmPivot = new THREE.Group();
    leverArmPivot.position.set(0, 0.38, 0);
    leverArmPivot.rotation.x = -0.58;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.92, 8), oakMat);
    shaft.position.y = 0.46;
    shaft.castShadow = true;
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), gripMat);
    knob.position.y = 0.94;
    knob.castShadow = true;
    leverArmPivot.add(shaft, knob);

    g.add(base, housing, indicator, leverArmPivot);
    g.userData.propKind = 'pullLever';
    g.userData.leverParts = { leverArmPivot, indicatorMat };
  } else if (preset === 'pullRope') {
    const hempMat = new THREE.MeshStandardMaterial({ color: '#D6B67A', roughness: 0.9, flatShading: true });
    const brassMat = new THREE.MeshStandardMaterial({ color: '#F59E0B', roughness: 0.3, metalness: 0.78 });
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 2.85, 8), oakMat);
    post.position.set(-0.55, 1.42, 0);
    post.castShadow = true;
    const beam = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.16, 0.16), oakMat);
    beam.position.set(-0.1, 2.75, 0);
    beam.castShadow = true;
    const brace = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.65, 0.12), oakMat);
    brace.position.set(-0.34, 2.48, 0);
    brace.rotation.z = -Math.PI / 4;
    const pulley = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.08, 12), brassMat);
    pulley.rotation.x = Math.PI / 2;
    pulley.position.set(0.32, 2.66, 0);

    const ropePivot = new THREE.Group();
    ropePivot.position.set(0.32, 2.66, 0);
    const ropeCord = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 1.72, 7), hempMat);
    ropeCord.position.y = -0.86;
    ropeCord.castShadow = true;
    const knot = new THREE.Mesh(new THREE.DodecahedronGeometry(0.08, 0), hempMat);
    knot.position.y = -1.35;
    const pullRing = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.025, 6, 12), brassMat);
    pullRing.position.y = -1.76;
    ropePivot.add(ropeCord, knot, pullRing);

    g.add(post, beam, brace, pulley, ropePivot);
    g.userData.propKind = 'pullRope';
    g.userData.ropeParts = { ropePivot };
  } else if (preset === 'bed') {
    const mattressMat = new THREE.MeshStandardMaterial({ color: '#F8F4EC', roughness: 0.88 });
    const quiltMat = new THREE.MeshStandardMaterial({ color: '#3B82F6', roughness: 0.82, flatShading: true });
    const pillowMat = new THREE.MeshStandardMaterial({ color: '#FFFDF9', roughness: 0.85 });

    for (const px of [-0.62, 0.62]) {
      for (const pz of [-1.04, 1.04]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.62, 0.14), oakMat);
        leg.position.set(px, 0.31, pz);
        leg.castShadow = true;
        g.add(leg);
      }
    }
    const headboard = new THREE.Mesh(new THREE.BoxGeometry(1.38, 1.05, 0.12), oakMat);
    headboard.position.set(0, 0.68, -1.04);
    headboard.castShadow = true;
    const footboard = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.62, 0.12), oakMat);
    footboard.position.set(0, 0.46, 1.04);
    footboard.castShadow = true;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.18, 2.08), pineWoodMat);
    frame.position.set(0, 0.36, 0);
    frame.castShadow = true;
    frame.receiveShadow = true;
    const mattress = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.24, 1.94), mattressMat);
    mattress.position.set(0, 0.56, 0);
    mattress.castShadow = true;
    mattress.receiveShadow = true;
    const quilt = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.12, 1.32), quiltMat);
    quilt.position.set(0, 0.64, 0.3);
    quilt.castShadow = true;
    const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.16, 0.42), pillowMat);
    pillow.position.set(0, 0.72, -0.68);
    pillow.rotation.x = 0.14;
    pillow.castShadow = true;

    g.add(headboard, footboard, frame, mattress, quilt, pillow);
    g.userData.propKind = 'bed';
    g.userData.sleepSurfaceY = 0.7;
  } else if (preset === 'earthMound') {
    const soilMat = new THREE.MeshStandardMaterial({ color: '#6B4423', roughness: 0.95, flatShading: true });
    const darkPitMat = new THREE.MeshStandardMaterial({ color: '#2F1D10', roughness: 0.98 });

    const moundGroup = new THREE.Group();
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.68, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.52), soilMat);
    dome.scale.set(1.15, 0.58, 1.08);
    dome.castShadow = true;
    dome.receiveShadow = true;
    moundGroup.add(dome);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      const pebble = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11, 0), stoneMat);
      pebble.position.set(Math.cos(a) * 0.48, 0.09, Math.sin(a) * 0.46);
      moundGroup.add(pebble);
    }

    const dugPitGroup = new THREE.Group();
    dugPitGroup.visible = false;
    const pitRim = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.14, 7, 14), soilMat);
    pitRim.rotation.x = Math.PI / 2;
    pitRim.position.y = 0.06;
    const pitFloor = new THREE.Mesh(new THREE.CircleGeometry(0.56, 14), darkPitMat);
    pitFloor.rotation.x = -Math.PI / 2;
    pitFloor.position.y = 0.03;
    dugPitGroup.add(pitRim, pitFloor);

    g.add(moundGroup, dugPitGroup);
    g.userData.propKind = 'earthMound';
    g.userData.moundParts = { moundGroup, dugPitGroup };
  } else if (preset === 'gardenPatch') {
    const drySoilMat = new THREE.MeshStandardMaterial({ color: '#785032', roughness: 0.94 });
    const sproutMat = new THREE.MeshStandardMaterial({ color: '#65A30D', roughness: 0.75, flatShading: true });
    const lushLeafMat = new THREE.MeshStandardMaterial({ color: '#22C55E', roughness: 0.65, flatShading: true });
    const borderL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.24, 1.85), oakMat);
    borderL.position.set(-0.92, 0.12, 0);
    const borderR = borderL.clone();
    borderR.position.x = 0.92;
    const borderF = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.24, 0.14), oakMat);
    borderF.position.set(0, 0.12, 0.92);
    const borderB = borderF.clone();
    borderB.position.z = -0.92;
    const soilMesh = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.14, 1.72), drySoilMat);
    soilMesh.position.y = 0.07;
    soilMesh.receiveShadow = true;

    const sproutsGroup = new THREE.Group();
    for (const [sx, sz] of [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45], [0, 0]]) {
      const shoot = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.22, 4), sproutMat);
      shoot.position.set(sx, 0.22, sz);
      sproutsGroup.add(shoot);
    }

    const bloomsGroup = new THREE.Group();
    bloomsGroup.visible = false;
    const flowerColors = ['#F43F5E', '#FACC15', '#A855F7', '#FB923C', '#EC4899'];
    const coords: [number, number][] = [
      [-0.48, -0.46],
      [0.46, -0.42],
      [-0.44, 0.46],
      [0.48, 0.44],
      [0, 0],
    ];
    coords.forEach(([fx, fz], idx) => {
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.036, 0.46, 5), lushLeafMat);
      stem.position.set(fx, 0.34, fz);
      const blossom = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.16, 0),
        new THREE.MeshStandardMaterial({ color: flowerColors[idx % flowerColors.length], roughness: 0.45, flatShading: true })
      );
      blossom.position.set(fx, 0.6, fz);
      blossom.castShadow = true;
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.24, 4), lushLeafMat);
      leaf.position.set(fx + 0.09, 0.24, fz);
      leaf.rotation.z = -0.7;
      bloomsGroup.add(stem, blossom, leaf);
    });

    g.add(borderL, borderR, borderF, borderB, soilMesh, sproutsGroup, bloomsGroup);
    g.userData.propKind = 'gardenPatch';
    g.userData.gardenParts = { soilMesh, sproutsGroup, bloomsGroup };
  } else if (preset === 'leafPile') {
    const leafColors = ['#D97706', '#EA580C', '#DC2626', '#FACC15', '#B45309'];
    const leafClusters: THREE.Group[] = [];
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + (i % 3) * 0.35;
      const ringR = i < 4 ? 0.14 : i < 9 ? 0.38 : 0.64;
      const height = i < 4 ? 0.28 : i < 9 ? 0.18 : 0.09;
      const leafGrp = new THREE.Group();
      leafGrp.position.set(Math.cos(a) * ringR, height, Math.sin(a) * ringR);
      const leafMesh = new THREE.Mesh(
        new THREE.DodecahedronGeometry(i < 4 ? 0.26 : 0.22, 0),
        new THREE.MeshStandardMaterial({
          color: leafColors[i % leafColors.length],
          roughness: 0.85,
          flatShading: true,
        })
      );
      leafMesh.scale.set(1.3, 0.48, 1.15);
      leafMesh.rotation.set((i % 5) * 0.25, a, ((i * 3) % 5) * 0.2);
      leafMesh.castShadow = true;
      leafMesh.receiveShadow = true;
      leafGrp.add(leafMesh);
      leafGrp.userData.basePos = leafGrp.position.clone();
      g.add(leafGrp);
      leafClusters.push(leafGrp);
    }
    g.userData.propKind = 'leafPile';
    g.userData.leafClusters = leafClusters;
  } else {
    // signpost
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 2.05, 10, 4), oakMat);
    post.position.y = 1.02;
    post.castShadow = true;
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.34, 0.08, 6, 3, 2), pineWoodMat);
    b1.position.set(0.28, 1.72, 0.04);
    b1.rotation.y = 0.18;
    b1.castShadow = true;
    const b2 = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.32, 0.08, 6, 3, 2), pineWoodMat);
    b2.position.set(-0.24, 1.32, -0.04);
    b2.rotation.y = -0.22;
    b2.castShadow = true;
    g.add(post, b1, b2);
  }

  return g;
}


export function buildPickupItemMesh(meshKind: PickupMeshKind, colorHex: string): THREE.Group {
  const holder = new THREE.Group();
  holder.position.y = 0.62;
  holder.userData.floatSpin = true;

  const accentMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.45,
    metalness: 0.12,
    flatShading: true,
  });
  const woodMat = new THREE.MeshStandardMaterial({ color: '#8F5A32', roughness: 0.82, flatShading: true });
  const steelMat = new THREE.MeshStandardMaterial({ color: '#CBD5E1', roughness: 0.25, metalness: 0.85, flatShading: true });
  const goldMat = new THREE.MeshStandardMaterial({ color: '#FACC15', roughness: 0.25, metalness: 0.85, flatShading: true });

  switch (meshKind) {
    case 'axe': {
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.05, 6), woodMat);
      handle.castShadow = true;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.36, 0.28), steelMat);
      head.position.set(0, 0.32, 0.12);
      head.castShadow = true;
      const edge = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.37, 4), goldMat);
      edge.position.set(0, 0.32, 0.25);
      holder.rotation.z = -0.35;
      holder.add(handle, head, edge);
      break;
    }
    case 'fishingPole': {
      const bambooMat = new THREE.MeshStandardMaterial({ color: '#CFA052', roughness: 0.68, flatShading: true });
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.04, 1.55, 6), bambooMat);
      rod.rotation.z = -0.52;
      rod.position.y = 0.2;
      rod.castShadow = true;
      const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.06, 8), goldMat);
      reel.rotation.x = Math.PI / 2;
      reel.position.set(-0.2, -0.15, 0.05);
      const bobberRed = new THREE.Mesh(
        new THREE.SphereGeometry(0.075, 8, 6),
        new THREE.MeshStandardMaterial({ color: '#EF4444', roughness: 0.35 })
      );
      bobberRed.position.set(0.45, 0.28, 0);
      const bobberWhite = new THREE.Mesh(
        new THREE.SphereGeometry(0.072, 8, 6),
        new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.35 })
      );
      bobberWhite.position.set(0.45, 0.21, 0);
      holder.add(rod, reel, bobberRed, bobberWhite);
      break;
    }
    case 'woodLog': {
      holder.position.y = 0.24;
      holder.userData.floatSpin = false;
      const atlas = getTerrainTextureAtlas();
      const barkMat = new THREE.MeshStandardMaterial({
        color: '#FFFFFF',
        map: atlas.oakBark,
        bumpMap: atlas.oakBarkBump,
        bumpScale: 0.12,
        roughness: 0.9,
      });
      const endMat = new THREE.MeshStandardMaterial({
        color: '#FFFFFF',
        map: atlas.woodRings,
        roughness: 0.82,
      });
      const logGeo = new THREE.CylinderGeometry(0.16, 0.17, 1.05, 12);
      logGeo.rotateZ(Math.PI / 2);
      const log1 = new THREE.Mesh(logGeo, [barkMat, endMat, endMat]);
      log1.position.set(0, 0, -0.12);
      log1.rotation.y = 0.22;
      log1.castShadow = true;
      const log2 = new THREE.Mesh(logGeo, [barkMat, endMat, endMat]);
      log2.position.set(0.05, 0.02, 0.16);
      log2.rotation.y = -0.18;
      log2.castShadow = true;
      holder.add(log1, log2);
      break;
    }
    case 'fish': {
      const fishBody = buildLeapingFishMesh(colorHex);
      fishBody.scale.setScalar(1.1);
      holder.add(fishBody);
      break;
    }
    case 'berries': {
      const leafMat = new THREE.MeshStandardMaterial({ color: '#3F9B42', roughness: 0.72, flatShading: true });
      const berryMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.35, flatShading: true });
      for (const [lx, lz, ry] of [
        [-0.14, 0, 0.4],
        [0.14, 0.05, -0.5],
        [0, -0.14, 1.2],
      ]) {
        const lf = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.34, 4), leafMat);
        lf.position.set(lx, -0.05, lz);
        lf.rotation.set(0.95, ry, 0);
        holder.add(lf);
      }
      for (const [bx, by, bz] of [
        [0, 0.1, 0],
        [-0.12, 0.04, 0.08],
        [0.12, 0.05, 0.06],
        [0.03, 0.16, -0.08],
        [-0.07, 0.15, -0.04],
      ]) {
        const b = new THREE.Mesh(new THREE.DodecahedronGeometry(0.095, 0), berryMat);
        b.position.set(bx, by, bz);
        b.castShadow = true;
        holder.add(b);
      }
      break;
    }
    case 'herbs': {
      const herbMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.65, flatShading: true });
      for (let i = 0; i < 5; i++) {
        const ang = (i / 5) * Math.PI * 2;
        const frond = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.46, 4), herbMat);
        frond.position.set(Math.cos(ang) * 0.11, 0.05, Math.sin(ang) * 0.11);
        frond.rotation.set(Math.sin(ang) * 0.45, 0, -Math.cos(ang) * 0.45);
        frond.castShadow = true;
        holder.add(frond);
      }
      break;
    }
    case 'potion': {
      const flaskMat = new THREE.MeshStandardMaterial({
        color: colorHex,
        emissive: colorHex,
        emissiveIntensity: 0.35,
        roughness: 0.2,
        flatShading: true,
      });
      const bulb = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), flaskMat);
      bulb.castShadow = true;
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.18, 7), steelMat);
      neck.position.y = 0.24;
      const cork = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.055, 0.1, 6), woodMat);
      cork.position.y = 0.35;
      holder.add(bulb, neck, cork);
      break;
    }
    case 'hat': {
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.42, 0.06, 8), accentMat);
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.24, 0.24, 8), accentMat);
      crown.position.y = 0.13;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.24, 0.05, 8), goldMat);
      band.position.y = 0.06;
      holder.add(brim, crown, band);
      break;
    }
    case 'cloak': {
      const drape = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.54, 6), accentMat);
      drape.castShadow = true;
      const clasp = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), goldMat);
      clasp.position.set(0, 0.22, 0.12);
      holder.add(drape, clasp);
      break;
    }
    case 'amulet': {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.055, 6, 10), new THREE.MeshStandardMaterial({ color: '#E7E5E4', roughness: 0.65, flatShading: true }));
      const gem = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.14, 0),
        new THREE.MeshStandardMaterial({ color: colorHex, emissive: colorHex, emissiveIntensity: 0.85, roughness: 0.2 })
      );
      holder.add(ring, gem);
      break;
    }
    case 'torch': {
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.038, 0.72, 6), woodMat);
      const torchFlame = buildStylizedFireAssembly({
        variant: 'torch',
        width: 0.28,
        height: 0.42,
        glowRadius: 0.26,
        includeSideLicks: false,
      });
      torchFlame.position.y = 0.32;
      holder.add(stick, torchFlame);
      break;
    }
    case 'stone': {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.26, 0), accentMat);
      rock.scale.set(1.25, 0.75, 1.0);
      rock.castShadow = true;
      holder.add(rock);
      break;
    }
    case 'moss': {
      const mossMat = new THREE.MeshStandardMaterial({
        color: colorHex,
        emissive: colorHex,
        emissiveIntensity: 0.45,
        roughness: 0.7,
        flatShading: true,
      });
      const m1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), mossMat);
      m1.scale.set(1.3, 0.68, 1.15);
      const m2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.15, 0), mossMat);
      m2.position.set(0.16, 0.05, 0.1);
      holder.add(m1, m2);
      break;
    }
    case 'bone': {
      const boneMat = new THREE.MeshStandardMaterial({ color: '#ECE5D2', roughness: 0.75, flatShading: true });
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.68, 6), boneMat);
      shaft.rotation.z = Math.PI / 2;
      const e1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.1, 0), boneMat);
      e1.position.x = -0.34;
      const e2 = e1.clone();
      e2.position.x = 0.34;
      holder.add(shaft, e1, e2);
      break;
    }
    case 'sword': {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.74, 0.04), steelMat);
      b.position.y = 0.14;
      const g = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.06, 0.08), goldMat);
      g.position.y = -0.22;
      const h = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.22, 6), woodMat);
      h.position.y = -0.34;
      holder.add(b, g, h);
      break;
    }
    case 'mushroom': {
      const stemMat = new THREE.MeshStandardMaterial({ color: '#F3EAD8', roughness: 0.72, flatShading: true });
      const capMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.48, flatShading: true });
      const spotMat = new THREE.MeshStandardMaterial({ color: '#FFFDF7', roughness: 0.55, flatShading: true });
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.34, 8), stemMat);
      stem.position.y = -0.06;
      stem.castShadow = true;
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58), capMat);
      cap.scale.set(1, 0.72, 1);
      cap.position.y = 0.08;
      cap.castShadow = true;
      holder.add(stem, cap);
      for (const [sx, sy, sz] of [
        [0.11, 0.2, 0.1],
        [-0.12, 0.18, -0.06],
        [0.02, 0.24, -0.11],
      ]) {
        const spot = new THREE.Mesh(new THREE.SphereGeometry(0.036, 6, 6), spotMat);
        spot.position.set(sx, sy, sz);
        holder.add(spot);
      }
      break;
    }
    case 'flower': {
      const stemMat = new THREE.MeshStandardMaterial({ color: '#3F873B', roughness: 0.75 });
      const petalMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.5, flatShading: true });
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.035, 0.42, 6), stemMat);
      stem.position.y = -0.08;
      const center = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), goldMat);
      center.position.y = 0.16;
      holder.add(stem, center);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const p = new THREE.Mesh(new THREE.SphereGeometry(0.085, 7, 5), petalMat);
        p.scale.set(1.25, 0.45, 0.85);
        p.position.set(Math.cos(a) * 0.16, 0.15, Math.sin(a) * 0.16);
        p.rotation.y = -a;
        holder.add(p);
      }
      break;
    }
    case 'armor': {
      const breast = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.19, 0.44, 8), accentMat);
      breast.castShadow = true;
      const trim = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.04, 6, 10), goldMat);
      trim.rotation.x = Math.PI / 2;
      trim.position.y = 0.2;
      const pauldronL = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), steelMat);
      pauldronL.position.set(-0.24, 0.15, 0);
      const pauldronR = pauldronL.clone();
      pauldronR.position.x = 0.24;
      holder.add(breast, trim, pauldronL, pauldronR);
      break;
    }
    case 'shield': {
      const faceMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.6, flatShading: true });
      const board = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.25, 0.06, 8), faceMat);
      board.rotation.x = Math.PI / 2;
      board.scale.set(0.92, 1, 1.15);
      board.castShadow = true;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.03, 6, 12), steelMat);
      rim.scale.set(0.92, 1.12, 1);
      const boss = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), goldMat);
      boss.position.z = 0.035;
      boss.scale.set(1, 1, 0.55);
      holder.add(board, rim, boss);
      break;
    }
    case 'staff': {
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.042, 1.05, 7), woodMat);
      shaft.rotation.z = -0.25;
      const orb = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.14, 0),
        new THREE.MeshStandardMaterial({ color: colorHex, emissive: colorHex, emissiveIntensity: 0.9, roughness: 0.2 })
      );
      orb.position.set(0.14, 0.54, 0);
      holder.add(shaft, orb);
      break;
    }
    case 'scroll': {
      const paperMat = new THREE.MeshStandardMaterial({ color: '#F5E6C8', roughness: 0.82 });
      const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.5, 10), paperMat);
      roll.rotation.z = Math.PI / 2;
      const seal = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.08, 10), accentMat);
      seal.rotation.z = Math.PI / 2;
      holder.add(roll, seal);
      break;
    }
    case 'blanket': {
      const clothMat = new THREE.MeshStandardMaterial({
        color: colorHex,
        roughness: 0.86,
        flatShading: true,
      });
      const trimMat = new THREE.MeshStandardMaterial({
        color: '#F7E8CF',
        roughness: 0.85,
        flatShading: true,
      });
      const strapMat = new THREE.MeshStandardMaterial({
        color: '#7C4422',
        roughness: 0.78,
      });
      const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.56, 10), clothMat);
      roll.rotation.z = Math.PI / 2;
      roll.scale.set(1, 0.82, 1.18);
      roll.castShadow = true;
      const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.146, 0.146, 0.16, 10), trimMat);
      stripe.rotation.z = Math.PI / 2;
      stripe.scale.set(1, 0.82, 1.18);
      const strapL = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.018, 6, 12), strapMat);
      strapL.rotation.y = Math.PI / 2;
      strapL.position.x = -0.17;
      const strapR = strapL.clone();
      strapR.position.x = 0.17;
      holder.add(roll, stripe, strapL, strapR);
      break;
    }
    case 'bow': {
      const bowCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, -0.48, -0.08),
        new THREE.Vector3(0, -0.24, 0.1),
        new THREE.Vector3(0, 0, 0.16),
        new THREE.Vector3(0, 0.24, 0.1),
        new THREE.Vector3(0, 0.48, -0.08),
      ]);
      const stave = new THREE.Mesh(new THREE.TubeGeometry(bowCurve, 12, 0.032, 6, false), woodMat);
      stave.castShadow = true;
      const stringGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, -0.48, -0.08),
        new THREE.Vector3(0, 0.48, -0.08),
      ]);
      const bowStr = new THREE.Line(
        stringGeo,
        new THREE.LineBasicMaterial({ color: '#F8FAFC' })
      );
      const arrowShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.72, 5), woodMat);
      arrowShaft.rotation.x = Math.PI / 2;
      arrowShaft.position.set(0.035, 0, 0.1);
      const arrowTip = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.11, 4), steelMat);
      arrowTip.rotation.x = Math.PI / 2;
      arrowTip.position.set(0.035, 0, 0.48);
      holder.add(stave, bowStr, arrowShaft, arrowTip);
      break;
    }
    case 'grapplingHook': {
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.04, 0.56, 7), steelMat);
      shaft.position.y = 0.04;
      const winch = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.08, 10), goldMat);
      winch.rotation.z = Math.PI / 2;
      winch.position.set(0, -0.14, 0.04);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.14, 5), steelMat);
      tip.position.y = 0.36;
      holder.add(shaft, winch, tip);
      for (let i = 0; i < 3; i++) {
        const ang = (i / 3) * Math.PI * 2;
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.22, 0.036), steelMat);
        arm.position.set(Math.cos(ang) * 0.1, 0.24, Math.sin(ang) * 0.1);
        arm.rotation.set(Math.sin(ang) * 0.65, 0, -Math.cos(ang) * 0.65);
        holder.add(arm);
      }
      holder.rotation.z = -0.35;
      break;
    }
    case 'shovel': {
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.92, 6), woodMat);
      handle.position.y = 0.12;
      handle.castShadow = true;
      const dGrip = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.02, 6, 10), woodMat);
      dGrip.position.y = 0.62;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.3, 0.035), steelMat);
      blade.position.y = -0.36;
      blade.castShadow = true;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.14, 4), steelMat);
      tip.rotation.x = Math.PI;
      tip.rotation.y = Math.PI / 4;
      tip.scale.set(1.2, 1, 0.25);
      tip.position.y = -0.54;
      holder.rotation.z = -0.3;
      holder.add(handle, dGrip, blade, tip);
      break;
    }
    case 'rake': {
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.032, 1.1, 6), woodMat);
      handle.position.y = 0.1;
      handle.castShadow = true;
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.045, 0.045), steelMat);
      bar.position.y = -0.44;
      holder.add(handle, bar);
      for (let i = -2; i <= 2; i++) {
        const tine = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.008, 0.14, 4), steelMat);
        tine.position.set(i * 0.085, -0.5, 0.04);
        tine.rotation.x = -0.45;
        holder.add(tine);
      }
      holder.rotation.z = -0.3;
      break;
    }
    case 'hoe': {
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 1.05, 6), woodMat);
      handle.position.y = 0.08;
      handle.castShadow = true;
      const collar = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.08, 0.08), steelMat);
      collar.position.y = -0.42;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.035, 0.24), steelMat);
      blade.position.set(0, -0.44, 0.13);
      blade.rotation.x = 0.28;
      blade.castShadow = true;
      holder.rotation.z = -0.3;
      holder.add(handle, collar, blade);
      break;
    }
    case 'broom': {
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.028, 1.05, 6), woodMat);
      stick.position.y = 0.14;
      stick.castShadow = true;
      const strawMat = new THREE.MeshStandardMaterial({ color: '#EAB308', roughness: 0.9, flatShading: true });
      const head = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.36, 7), strawMat);
      head.scale.set(1.25, 1, 0.65);
      head.position.y = -0.4;
      head.castShadow = true;
      holder.rotation.z = -0.3;
      holder.add(stick, head);
      break;
    }
    case 'baconPlate': {
      holder.position.y = 0.08;
      holder.userData.floatSpin = false;
      const plateMat = new THREE.MeshStandardMaterial({ color: '#F8F5EE', roughness: 0.28, metalness: 0.05 });
      const plateRimMat = new THREE.MeshStandardMaterial({ color: '#C8A97E', roughness: 0.36, metalness: 0.08 });
      const baconMeatMat = new THREE.MeshStandardMaterial({ color: '#B8332A', roughness: 0.42, metalness: 0.06 });
      const baconFatMat = new THREE.MeshStandardMaterial({ color: '#F7DFC2', roughness: 0.36, metalness: 0.04 });
      const herbMat = new THREE.MeshStandardMaterial({ color: '#3F9B42', roughness: 0.72 });

      const plateBase = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.30, 0.045, 16), plateMat);
      plateBase.castShadow = true;
      plateBase.receiveShadow = true;
      const plateRim = new THREE.Mesh(new THREE.TorusGeometry(0.365, 0.024, 6, 18), plateRimMat);
      plateRim.rotation.x = Math.PI / 2;
      plateRim.position.y = 0.022;
      holder.add(plateBase, plateRim);

      // 4 crisp wavy bacon strips with marbled lean/fat ribbons stacked neatly on the plate
      for (let s = 0; s < 4; s++) {
        const stripGroup = new THREE.Group();
        const offsetZ = (s - 1.5) * 0.11;
        const offsetY = 0.045 + (s % 2) * 0.022;
        const curvePts = [
          new THREE.Vector3(-0.24, 0.0, 0.0),
          new THREE.Vector3(-0.11, 0.024, 0.018),
          new THREE.Vector3(0.02, -0.008, -0.015),
          new THREE.Vector3(0.14, 0.022, 0.014),
          new THREE.Vector3(0.24, 0.0, 0.0),
        ];
        const stripCurve = new THREE.CatmullRomCurve3(curvePts);
        const meatStrip = new THREE.Mesh(
          new THREE.TubeGeometry(stripCurve, 12, 0.028, 6, false),
          baconMeatMat
        );
        meatStrip.scale.set(1, 0.42, 1.65);
        meatStrip.castShadow = true;
        const fatRibbon = new THREE.Mesh(
          new THREE.TubeGeometry(stripCurve, 12, 0.014, 5, false),
          baconFatMat
        );
        fatRibbon.scale.set(0.96, 0.45, 0.72);
        fatRibbon.position.y = 0.006;
        stripGroup.add(meatStrip, fatRibbon);
        stripGroup.position.set(0, offsetY, offsetZ);
        stripGroup.rotation.y = (s - 1.5) * 0.14;
        holder.add(stripGroup);
      }

      // Small green parsley garnish leaf on plate rim
      const garnish = new THREE.Mesh(new THREE.DodecahedronGeometry(0.042, 0), herbMat);
      garnish.scale.set(1.2, 0.45, 0.9);
      garnish.position.set(0.18, 0.06, 0.15);
      holder.add(garnish);
      break;
    }
    case 'cheeseburger': {
      holder.position.y = 0.08;
      holder.userData.floatSpin = false;
      const bunMat = new THREE.MeshStandardMaterial({ color: '#D88D38', roughness: 0.62 });
      const pattyMat = new THREE.MeshStandardMaterial({ color: '#5A2C1B', roughness: 0.76 });
      const cheeseMat = new THREE.MeshStandardMaterial({ color: '#FACC15', roughness: 0.34 });
      const lettuceMat = new THREE.MeshStandardMaterial({ color: '#4ADE80', roughness: 0.58 });
      const tomatoMat = new THREE.MeshStandardMaterial({ color: '#EF4444', roughness: 0.28 });
      const sesameMat = new THREE.MeshStandardMaterial({ color: '#FEF3C7', roughness: 0.5 });

      const bottomBun = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.25, 0.085, 14), bunMat);
      bottomBun.position.y = 0.045;
      bottomBun.castShadow = true;
      bottomBun.receiveShadow = true;

      const patty = new THREE.Mesh(new THREE.CylinderGeometry(0.285, 0.28, 0.085, 14), pattyMat);
      patty.position.y = 0.125;
      patty.castShadow = true;

      // Melted square cheddar slice rotated so golden corners peek out around the patty
      const cheese = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.028, 0.45), cheeseMat);
      cheese.position.y = 0.175;
      cheese.rotation.y = Math.PI * 0.25;
      cheese.castShadow = true;

      // Crisp ruffled lettuce ring
      const lettuce = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.048, 6, 12), lettuceMat);
      lettuce.rotation.x = Math.PI / 2;
      lettuce.scale.set(1.08, 1.08, 0.45);
      lettuce.position.y = 0.205;

      // Juicy tomato slice
      const tomato = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.036, 12), tomatoMat);
      tomato.position.y = 0.23;

      // Domed golden top bun
      const topBun = new THREE.Mesh(
        new THREE.SphereGeometry(0.275, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
        bunMat
      );
      topBun.scale.set(1, 0.68, 1);
      topBun.position.y = 0.24;
      topBun.castShadow = true;

      holder.add(bottomBun, patty, cheese, lettuce, tomato, topBun);

      // Sesame seeds dotted across the top dome
      const seedGeo = new THREE.SphereGeometry(0.017, 5, 4);
      seedGeo.scale(1.4, 0.5, 0.85);
      for (const [sx, sy, sz, ry] of [
        [0, 0.42, 0, 0.3],
        [0.09, 0.40, 0.06, 1.1],
        [-0.09, 0.40, 0.05, -0.8],
        [0.05, 0.39, -0.09, 0.4],
        [-0.08, 0.39, -0.08, 1.9],
        [0.15, 0.35, -0.02, -0.5],
        [-0.15, 0.35, 0.01, 0.7],
      ]) {
        const seed = new THREE.Mesh(seedGeo, sesameMat);
        seed.position.set(sx, sy, sz);
        seed.rotation.y = ry;
        holder.add(seed);
      }
      break;
    }
    case 'eggs': {
      holder.position.y = 0.08;
      holder.userData.floatSpin = false;
      const eggMat = new THREE.MeshStandardMaterial({ color: '#F7EFE0', roughness: 0.38, metalness: 0.04 });
      const speckMat = new THREE.MeshStandardMaterial({ color: '#C29B6B', roughness: 0.65 });

      // Smooth ovoid egg silhouette (slightly narrower at the top pole)
      const eggGeo = new THREE.SphereGeometry(0.13, 12, 10);
      const posAttr = eggGeo.attributes.position as THREE.BufferAttribute;
      for (let vi = 0; vi < posAttr.count; vi++) {
        const vx = posAttr.getX(vi);
        const vy = posAttr.getY(vi);
        const vz = posAttr.getZ(vi);
        const taper = vy > 0 ? 1 - (vy / 0.13) * 0.16 : 1 + (vy / 0.13) * 0.04;
        posAttr.setXYZ(vi, vx * taper, vy * 1.32, vz * taper);
      }
      eggGeo.computeVertexNormals();

      const egg = new THREE.Mesh(eggGeo, eggMat);
      egg.position.y = 0.12;
      egg.rotation.set(0.28, 0.4, 0.18);
      egg.castShadow = true;
      egg.receiveShadow = true;
      holder.add(egg);

      // Delicate warm farm-egg speckles
      const speckGeo = new THREE.SphereGeometry(0.015, 5, 4);
      for (const [sx, sy, sz] of [
        [0.09, 0.16, 0.06],
        [-0.08, 0.14, 0.07],
        [0.03, 0.21, -0.06],
        [-0.06, 0.09, -0.08],
      ]) {
        const sp = new THREE.Mesh(speckGeo, speckMat);
        sp.position.set(sx, sy, sz);
        holder.add(sp);
      }
      break;
    }
    case 'wateringCan': {
      const canMat = new THREE.MeshStandardMaterial({ color: colorHex || '#D97706', roughness: 0.35, metalness: 0.65, flatShading: true });
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.21, 0.34, 10), canMat);
      body.castShadow = true;
      const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.055, 0.36, 6), canMat);
      spout.position.set(0, 0.08, 0.28);
      spout.rotation.x = Math.PI / 3;
      const rose = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.032, 0.06, 8), goldMat);
      rose.position.set(0, 0.19, 0.44);
      rose.rotation.x = Math.PI / 3;
      const topHandle = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.022, 6, 12, Math.PI), canMat);
      topHandle.rotation.y = Math.PI / 2;
      topHandle.position.y = 0.16;
      holder.add(body, spout, rose, topHandle);
      break;
    }
    default: {
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.3, 0), accentMat);
      gem.castShadow = true;
      holder.add(gem);
      break;
    }
  }

  return holder;
}

export interface ParachuteBlanketRig {
  group: THREE.Group;
  canopyMesh: THREE.Mesh;
  canopyGeo: THREE.BufferGeometry;
  cornerGripL: THREE.Mesh;
  cornerGripR: THREE.Mesh;
  segsU: number;
  segsV: number;
}

export function buildParachuteBlanketRig(colorHex = '#E06D44'): ParachuteBlanketRig {
  const group = new THREE.Group();
  group.visible = false;

  const segsU = 14;
  const segsV = 10;
  const vertCount = (segsU + 1) * (segsV + 1);
  const positions = new Float32Array(vertCount * 3);
  const colors = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);

  const mainCol = new THREE.Color(colorHex);
  const stripeCol = new THREE.Color('#F4C95D');
  const hemCol = new THREE.Color('#F7E8CF');
  const cornerCol = new THREE.Color('#7C4422');
  const tmpCol = new THREE.Color();

  for (let iv = 0; iv <= segsV; iv++) {
    const v = iv / segsV;
    for (let iu = 0; iu <= segsU; iu++) {
      const tU = iu / segsU;
      const u = tU * 2 - 1;
      const idx = iv * (segsU + 1) + iu;

      uvs[idx * 2] = tU;
      uvs[idx * 2 + 1] = v;

      // Woven textile pattern: cream outer stitched hem, ochre double stripes, leather corner tabs
      const isCornerTab = v < 0.16 && Math.abs(u) > 0.82;
      const isBorder = v < 0.08 || v > 0.91 || Math.abs(u) > 0.89;
      const isStripe = Math.abs(Math.abs(u) - 0.52) < 0.09 || Math.abs(v - 0.72) < 0.07;

      if (isCornerTab) {
        tmpCol.copy(cornerCol);
      } else if (isBorder) {
        tmpCol.copy(hemCol);
      } else if (isStripe) {
        tmpCol.copy(stripeCol);
      } else {
        tmpCol.copy(mainCol);
      }
      // Subtle woven thread modulation
      const weave = ((iu + iv) % 2 === 0 ? 1.02 : 0.96);
      colors[idx * 3] = Math.min(1, tmpCol.r * weave);
      colors[idx * 3 + 1] = Math.min(1, tmpCol.g * weave);
      colors[idx * 3 + 2] = Math.min(1, tmpCol.b * weave);
    }
  }

  const indices: number[] = [];
  for (let iv = 0; iv < segsV; iv++) {
    for (let iu = 0; iu < segsU; iu++) {
      const a = iv * (segsU + 1) + iu;
      const b = a + 1;
      const c = (iv + 1) * (segsU + 1) + iu;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const canopyGeo = new THREE.BufferGeometry();
  canopyGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  canopyGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  canopyGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  canopyGeo.setIndex(indices);

  const canopyMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });

  const canopyMesh = new THREE.Mesh(canopyGeo, canopyMat);
  canopyMesh.castShadow = true;
  canopyMesh.receiveShadow = true;
  canopyMesh.frustumCulled = false;

  const leatherMat = new THREE.MeshStandardMaterial({
    color: '#7C4422',
    roughness: 0.72,
  });
  const gripGeo = new THREE.SphereGeometry(0.062, 8, 8);
  const cornerGripL = new THREE.Mesh(gripGeo, leatherMat);
  const cornerGripR = new THREE.Mesh(gripGeo, leatherMat);

  group.add(canopyMesh, cornerGripL, cornerGripR);

  return {
    group,
    canopyMesh,
    canopyGeo,
    cornerGripL,
    cornerGripR,
    segsU,
    segsV,
  };
}

export function updateParachuteBlanketRig(
  rig: ParachuteBlanketRig,
  deployBlend: number,
  timeSec: number,
  airSpeedNorm: number,
  leftHandLocal: THREE.Vector3,
  rightHandLocal: THREE.Vector3,
  heroScale = 1
): void {
  const deploy = THREE.MathUtils.clamp(deployBlend, 0, 1);
  if (deploy <= 0.01) {
    rig.group.visible = false;
    return;
  }
  rig.group.visible = true;

  const s = Math.max(0.45, heroScale);
  const posAttr = rig.canopyGeo.getAttribute('position') as THREE.BufferAttribute;
  const arr = posAttr.array as Float32Array;
  const { segsU, segsV } = rig;

  const lx = leftHandLocal.x;
  const ly = leftHandLocal.y;
  const lz = leftHandLocal.z;
  const rx = rightHandLocal.x;
  const ry = rightHandLocal.y;
  const rz = rightHandLocal.z;

  const midX = (lx + rx) * 0.5;
  const spanSign = rx >= lx ? 1 : -1;
  const rawHalfSpanX = Math.abs(rx - lx) * 0.5;
  const fullSailHalfW = Math.max(rawHalfSpanX * 1.38, 1.18 * s);
  const sailDepth = 1.68 * s * THREE.MathUtils.lerp(0.22, 1.0, deploy);
  const domeHeight = (1.02 + 0.16 * airSpeedNorm) * s * deploy;
  const frontArchLift = 0.34 * s * deploy;

  rig.cornerGripL.position.set(lx, ly, lz);
  rig.cornerGripR.position.set(rx, ry, rz);
  const gripScale = s * THREE.MathUtils.lerp(0.65, 1.0, deploy);
  rig.cornerGripL.scale.setScalar(gripScale);
  rig.cornerGripR.scale.setScalar(gripScale);

  for (let iv = 0; iv <= segsV; iv++) {
    const v = iv / segsV;
    const widthEnvelope = Math.pow(v, 0.65);
    const windBillowV = Math.sin(Math.pow(v, 0.72) * Math.PI * 0.88);
    const trailingDrop = v > 0.76 ? Math.pow((v - 0.76) / 0.24, 1.4) * 0.22 * s * deploy : 0;

    for (let iu = 0; iu <= segsU; iu++) {
      const tU = iu / segsU;
      const u = tU * 2 - 1;
      const idx = iv * (segsU + 1) + iu;

      // Interpolate directly between left and right hand grip points along v=0
      const baseHandX = THREE.MathUtils.lerp(lx, rx, tU);
      const baseHandY = THREE.MathUtils.lerp(ly, ry, tU);
      const baseHandZ = THREE.MathUtils.lerp(lz, rz, tU);

      // Wing widens softly outward above hands and cups inward toward center dome
      const broadSailX = midX + u * spanSign * fullSailHalfW;
      const x = THREE.MathUtils.lerp(baseHandX, broadSailX, widthEnvelope * 0.82 * deploy);

      const archU = Math.sin(tU * Math.PI);
      const cupU = Math.cos(u * Math.PI * 0.46);
      const frontBridgeY = archU * frontArchLift * (1 - v * 0.45);
      const sailDomeY = (0.36 * v * s * deploy) + windBillowV * cupU * domeHeight - trailingDrop;
      const windFlutter =
        (Math.sin(u * 4.2 + timeSec * 8.6) * 0.022 +
          Math.cos(v * 5.5 - timeSec * 11.4) * 0.016) *
        Math.pow(v, 1.35) *
        s *
        deploy;

      const y = baseHandY + frontBridgeY + sailDomeY + windFlutter;
      const z =
        baseHandZ +
        archU * 0.14 * s * deploy * (1 - v) -
        sailDepth * Math.pow(v, 0.92) +
        cupU * Math.sin(v * Math.PI) * 0.18 * s * deploy;

      arr[idx * 3] = x;
      arr[idx * 3 + 1] = y;
      arr[idx * 3 + 2] = z;
    }
  }

  posAttr.needsUpdate = true;
  rig.canopyGeo.computeVertexNormals();
  rig.canopyGeo.computeBoundingSphere();
}

const sdfLeapingFishGeoCache = new Map<string, THREE.BufferGeometry>();

function getOrBuildSdfLeapingFishGeometry(colorHex: string): THREE.BufferGeometry {
  const key = colorHex.toLowerCase();
  const cached = sdfLeapingFishGeoCache.get(key);
  if (cached) return cached;

  const toRgb = (hex: string): [number, number, number] => {
    const c = new THREE.Color(hex);
    return [c.r, c.g, c.b];
  };
  const bodyCol = toRgb(colorHex);
  const bellyCol = toRgb('#E2F2FF');
  const finCol = toRgb('#F59E0B');

  const prims: SdfPrimitive[] = [
    // Streamlined curved fish torso
    {
      kind: 'capsule',
      a: [0, 0, -0.22],
      b: [0, 0.01, 0.24],
      oval: [0.68, 1.05],
      startRadius: 0.055,
      midRadius: 0.165,
      endRadius: 0.095,
      curvature: 0.015,
      blendScale: 0.45,
      color: bodyCol,
      boneA: 0,
    },
    // Silvery-white underbelly tint
    {
      kind: 'ellipsoid',
      a: [0, -0.09, 0.04],
      b: [0.1, 0.08, 0.24],
      startRadius: 0.1,
      midRadius: 0.1,
      endRadius: 0.1,
      curvature: 0,
      color: bellyCol,
      boneA: 0,
      colorOnly: true,
    },
    // Swept dorsal crest fin
    {
      kind: 'capsule',
      a: [0, 0.14, 0.04],
      b: [0, 0.24, -0.1],
      oval: [0.28, 1.15],
      startRadius: 0.055,
      midRadius: 0.048,
      endRadius: 0.022,
      curvature: -0.04,
      blendScale: 0.22,
      color: finCol,
      boneA: 0,
    },
    // Forked caudal tail fin (upper & lower lobes)
    {
      kind: 'capsule',
      a: [0, 0.0, -0.24],
      b: [0, 0.13, -0.44],
      oval: [0.25, 1.1],
      startRadius: 0.048,
      midRadius: 0.058,
      endRadius: 0.025,
      curvature: 0.04,
      blendScale: 0.2,
      color: finCol,
      boneA: 0,
    },
    {
      kind: 'capsule',
      a: [0, 0.0, -0.24],
      b: [0, -0.12, -0.43],
      oval: [0.25, 1.1],
      startRadius: 0.048,
      midRadius: 0.054,
      endRadius: 0.024,
      curvature: -0.04,
      blendScale: 0.2,
      color: finCol,
      boneA: 0,
    },
  ];

  // Swept pectoral side fins
  for (const side of [-1, 1] as const) {
    prims.push({
      kind: 'capsule',
      a: [side * 0.08, -0.04, 0.08],
      b: [side * 0.19, -0.09, -0.02],
      oval: [1.1, 0.35],
      startRadius: 0.036,
      midRadius: 0.042,
      endRadius: 0.018,
      curvature: -0.02,
      blendScale: 0.16,
      color: finCol,
      boneA: 0,
    });
  }

  const evaluator = new SdfFieldEvaluator(prims, 0.045);
  const res = polygonizeSdfToGeometry(evaluator, 1, 26, false);
  sdfLeapingFishGeoCache.set(key, res.geometry);
  return res.geometry;
}

export function buildLeapingFishMesh(colorHex = '#38BDF8'): THREE.Group {
  const g = new THREE.Group();
  const fishGeo = getOrBuildSdfLeapingFishGeometry(colorHex);
  const fishMat = new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    vertexColors: true,
    roughness: 0.26,
    metalness: 0.28,
  });
  const mesh = new THREE.Mesh(fishGeo, fishMat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  const eyeMat = new THREE.MeshBasicMaterial({ color: '#0F172A' });
  const specMat = new THREE.MeshBasicMaterial({ color: '#FFFFFF' });
  const buildOrb = (r: number) =>
    polygonizeSdfToGeometry(
      new SdfFieldEvaluator(
        [{ kind: 'ellipsoid', a: [0, 0, 0], b: [r, r, r], startRadius: r, midRadius: r, endRadius: r, curvature: 0, blendScale: 1, color: [1, 1, 1], boneA: 0 }],
        0.005
      ),
      0,
      9,
      false
    ).geometry;
  const eyeGeo = buildOrb(0.03);
  const specGeo = buildOrb(0.01);
  for (const side of [-1, 1] as const) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(side * 0.072, 0.042, 0.21);
    const spec = new THREE.Mesh(specGeo, specMat);
    spec.position.set(side * 0.008, 0.009, 0.02);
    eye.add(spec);
    g.add(eye);
  }
  g.add(mesh);
  return g;
}

export function buildTreeStumpMesh(size: number, kind: 'pine' | 'oak' | 'birch'): THREE.Group {
  const g = new THREE.Group();
  const atlas = getTerrainTextureAtlas();
  const barkMap = kind === 'birch' ? atlas.birchBark : kind === 'oak' ? atlas.oakBark : atlas.pineBark;
  const barkBump = kind === 'birch' ? atlas.birchBarkBump : kind === 'oak' ? atlas.oakBarkBump : atlas.pineBarkBump;
  const barkMat = new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    map: barkMap,
    bumpMap: barkBump,
    bumpScale: kind === 'birch' ? 0.08 : 0.14,
    roughness: kind === 'birch' ? 0.74 : 0.9,
  });
  const topMat = new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    map: atlas.woodRings,
    roughness: 0.82,
  });
  const stumpGeo = createFlutedStumpGeometry(
    kind === 'birch' ? 0.18 : 0.26,
    kind === 'birch' ? 0.24 : 0.38,
    0.58
  );
  const stump = new THREE.Mesh(stumpGeo, [barkMat, topMat, barkMat]);
  stump.position.y = 0.24;
  stump.castShadow = true;
  stump.receiveShadow = true;
  g.add(stump);
  g.scale.setScalar(size * 1.15);
  return g;
}

export function buildFallingTreeMesh(
  kind: 'pine' | 'oak' | 'birch',
  size: number,
  colorHex: string
): THREE.Group {
  // Pivoted at the cut line (y = 0) so tilting around local X/Z topples realistically from the stump
  const g = new THREE.Group();
  const atlas = getTerrainTextureAtlas();
  const barkMap = kind === 'birch' ? atlas.birchBark : kind === 'oak' ? atlas.oakBark : atlas.pineBark;
  const barkBump = kind === 'birch' ? atlas.birchBarkBump : kind === 'oak' ? atlas.oakBarkBump : atlas.pineBarkBump;
  const leafMap = kind === 'birch' ? atlas.birchLeaves : kind === 'oak' ? atlas.oakLeaves : atlas.pineLeaves;
  const leafBump = kind === 'birch' ? atlas.birchLeavesBump : kind === 'oak' ? atlas.oakLeavesBump : atlas.pineLeavesBump;

  const trunkMat = new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    map: barkMap,
    bumpMap: barkBump,
    bumpScale: kind === 'birch' ? 0.09 : 0.15,
    roughness: kind === 'birch' ? 0.74 : 0.9,
  });
  const leafMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    map: leafMap,
    bumpMap: leafBump,
    bumpScale: 0.12,
    roughness: 0.8,
  });

  if (kind === 'oak') {
    const trunkGeo = createOrganicTrunkGeometry({
      rTop: 0.22,
      rBottom: 0.34,
      height: 4.65,
      yOffset: 0,
      radialSegs: 12,
      heightSegs: 7,
      rootFlare: 0.08,
      curveX: 0.1,
      curveZ: 0.06,
      branches: [
        { startY: 3.55, length: 1.22, rBottom: 0.15, rTop: 0.07, tilt: 0.56, yaw: 0.55 },
        { startY: 3.68, length: 1.14, rBottom: 0.14, rTop: 0.065, tilt: 0.52, yaw: 2.65 },
        { startY: 3.82, length: 1.04, rBottom: 0.13, rTop: 0.06, tilt: 0.48, yaw: -1.45 },
      ],
    });
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.castShadow = true;
    const c1 = new THREE.Mesh(createSculptedCanopyLobeGeometry(1.34, 1.24, 0.88, 1.18, 1.2, 16, 12, 2.8, 1.9), leafMat);
    c1.position.set(0.05, 5.25, 0.02);
    c1.castShadow = true;
    const c2 = new THREE.Mesh(createSculptedCanopyLobeGeometry(1.02, 1.12, 0.86, 1.06, 2.7, 14, 10, 2.4, 1.7), leafMat);
    c2.position.set(0.84, 4.88, 0.5);
    c2.castShadow = true;
    const c3 = new THREE.Mesh(createSculptedCanopyLobeGeometry(0.96, 1.08, 0.88, 1.04, 4.1, 14, 10, 2.4, 1.7), leafMat);
    c3.position.set(-0.8, 4.94, -0.42);
    c3.castShadow = true;
    const c4 = new THREE.Mesh(createSculptedCanopyLobeGeometry(0.88, 1.08, 0.84, 1.06, 5.6, 14, 10, 2.3, 1.6), leafMat);
    c4.position.set(-0.26, 4.82, 0.82);
    c4.castShadow = true;
    const c5 = new THREE.Mesh(createSculptedCanopyLobeGeometry(0.84, 1.1, 0.88, 1.04, 7.3, 14, 10, 2.2, 1.6), leafMat);
    c5.position.set(0.3, 5.76, -0.24);
    c5.castShadow = true;
    g.add(trunk, c1, c2, c3, c4, c5);
  } else if (kind === 'birch') {
    const trunkGeo = createOrganicTrunkGeometry({
      rTop: 0.095,
      rBottom: 0.2,
      height: 5.15,
      yOffset: 0,
      radialSegs: 12,
      heightSegs: 7,
      rootFlare: 0.06,
      curveX: 0.12,
      curveZ: -0.05,
      uvScaleU: 1.6,
      uvScaleV: 2.5,
      branches: [
        { startY: 3.85, length: 1.12, rBottom: 0.08, rTop: 0.036, tilt: 0.44, yaw: 0.85 },
        { startY: 4.12, length: 0.96, rBottom: 0.07, rTop: 0.032, tilt: 0.4, yaw: -2.1 },
      ],
    });
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.castShadow = true;
    const l1 = new THREE.Mesh(createSculptedCanopyLobeGeometry(0.96, 0.96, 1.24, 0.94, 3.1, 16, 10, 2.8, 2.0), leafMat);
    l1.position.set(0.12, 5.45, -0.04);
    l1.castShadow = true;
    const l2 = new THREE.Mesh(createSculptedCanopyLobeGeometry(0.72, 0.98, 1.12, 0.96, 5.4, 14, 10, 2.4, 1.8), leafMat);
    l2.position.set(0.54, 4.92, -0.32);
    l2.castShadow = true;
    const l3 = new THREE.Mesh(createSculptedCanopyLobeGeometry(0.66, 0.95, 1.08, 0.94, 8.2, 14, 10, 2.3, 1.7), leafMat);
    l3.position.set(-0.46, 5.02, 0.34);
    l3.castShadow = true;
    const l4 = new THREE.Mesh(createSculptedCanopyLobeGeometry(0.6, 0.92, 1.18, 0.92, 11.1, 12, 10, 2.2, 1.7), leafMat);
    l4.position.set(0.06, 6.16, 0.08);
    l4.castShadow = true;
    g.add(trunk, l1, l2, l3, l4);
  } else {
    const trunkGeo = createOrganicTrunkGeometry({
      rTop: 0.11,
      rBottom: 0.26,
      height: 4.95,
      yOffset: 0,
      radialSegs: 12,
      heightSegs: 7,
      rootFlare: 0.06,
      curveX: 0.05,
      curveZ: 0.03,
    });
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.castShadow = true;
    const t1 = new THREE.Mesh(createDetailedPineTierGeometry(1.58, 1.48, 11, 1), leafMat);
    t1.position.y = 4.28;
    t1.castShadow = true;
    const t2 = new THREE.Mesh(createDetailedPineTierGeometry(1.34, 1.38, 11, 2), leafMat);
    t2.position.y = 5.06;
    t2.rotation.y = 0.29;
    t2.castShadow = true;
    const t3 = new THREE.Mesh(createDetailedPineTierGeometry(1.08, 1.28, 10, 3), leafMat);
    t3.position.y = 5.8;
    t3.rotation.y = 0.61;
    t3.castShadow = true;
    const t4 = new THREE.Mesh(createDetailedPineTierGeometry(0.8, 1.14, 9, 4), leafMat);
    t4.position.y = 6.48;
    t4.rotation.y = 0.95;
    t4.castShadow = true;
    const t5 = new THREE.Mesh(createDetailedPineTierGeometry(0.5, 0.94, 7, 5), leafMat);
    t5.position.y = 7.06;
    t5.castShadow = true;
    g.add(trunk, t1, t2, t3, t4, t5);
  }

  g.scale.setScalar(size * 1.15);
  return g;
}


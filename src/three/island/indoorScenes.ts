import { createFacetedCloudMesh } from './rendererAndAtmosphere';
import { buildDistantVista } from './scatterAndVista';
import * as THREE from 'three';
import {
  cos,
  floor,
  length,
  max,
  min,
  sin,
  step,
  texture,
  uniform,
} from 'three/tsl';
import {
  enableDiffuseRoughnessEon,
} from '../rendering/nodeMaterialUtils';
import {
  applyBotwStyleToObject,
} from '../rendering/botwStyleUtils';
import {
  buildStylizedFireAssembly,
} from '../rendering/stylizedVfxMaterials';
import {
  getBiome,
} from '../../data/registries';
import type {
  CustomAssetMeta,
  GameLevel,
  ScatterItem,
  VistaPresetId,
  VisualStyleId,
} from '../../types/maker';
import {
  applySurfaceTextureToMaterial,
  applyWorldScaledBoxUVs,
} from '../rendering/customTextureManager';
import {
  getLevelWallBoxes,
  getSideScrollerConfig,
  getSideScrollerSegments,
  IslandTerrain,
  sampleLevelHeight,
  sampleTerrainHeight,
} from '../../utils/terrain';
import {
  getCachedAssetSync,
  instantiateCustomModel,
  loadCustomAssetToCache,
} from '../rendering/gltfAssetManager';
import {
  getTerrainTextureAtlas,
} from '../rendering/proceduralTextures';
import {
  DUNGEON_FLOOR_STYLE_META,
  DUNGEON_WALL_STYLE_META,
  resolveDungeonStyle,
} from '../../services/DungeonGenerator';
import {
  createDetailedPineTierGeometry,
} from '../foliage/treeGeometry';
import {
  computeWeatherWindFactor,
} from '../foliage/canopyClusterBuilder';
import {
  runDeferredChunks,
} from '../../utils/runtime/deferredLoader';
import type { IslandSceneHandles, TorchLightHandle } from './types';

export function addWallTorch(
  parent: THREE.Group,
  x: number,
  y: number,
  z: number,
  nx: number,
  nz: number,
  flameMeshes: IslandSceneHandles['flameMeshes'],
  torchLights: TorchLightHandle[],
  addRealLight: boolean,
  phase: number
) {
  const torchGroup = new THREE.Group();
  torchGroup.position.set(x, y, z);
  const yaw = Math.atan2(nx, nz);
  torchGroup.rotation.y = yaw;

  const ironMat = new THREE.MeshStandardMaterial({ color: '#272930', roughness: 0.45, metalness: 0.78 });
  const woodMat = new THREE.MeshStandardMaterial({ color: '#5A3A22', roughness: 0.85 });

  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.56, 0.12), ironMat);
  const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 0.56), ironMat);
  bracket.position.set(0, -0.05, 0.28);

  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.06, 0.72, 7), woodMat);
  stick.position.set(0, 0.18, 0.54);
  stick.rotation.x = 0.28;

  const flameAssembly = buildStylizedFireAssembly({
    variant: 'torch',
    width: 0.38,
    height: 0.58,
    glowRadius: 0.36,
    includeSideLicks: false,
  });
  flameAssembly.position.set(0, 0.44, 0.64);

  torchGroup.add(plate, bracket, stick, flameAssembly);
  torchGroup.userData.grabbableWallTorch = true;
  torchGroup.userData.wallTorchRemovableParts = [stick, flameAssembly];
  parent.add(torchGroup);

  // Register only if legacy mesh flicker needed; GPU TSL animates flameAssembly smoothly without cone squashing
  const primaryFlameMesh = flameAssembly.children[1] as THREE.Mesh | undefined;
  if (primaryFlameMesh && !flameAssembly.userData.gpuAnimatedFire) {
    flameMeshes.push({ mesh: primaryFlameMesh, baseY: 0.44, phase });
  }

  if (addRealLight) {
    const pt = new THREE.PointLight('#FF9238', 11.5, 28, 1.35);
    pt.position.set(x + nx * 0.95, y + 0.7, z + nz * 0.95);
    parent.add(pt);
    torchGroup.userData.wallTorchLight = pt;
    torchLights.push({ light: pt, baseIntensity: 11.5, phase });
  }
}

export function buildDungeonScene(level: GameLevel, customAssets: CustomAssetMeta[]): IslandSceneHandles {
  const group = new THREE.Group();
  const atlas = getTerrainTextureAtlas();
  const timeUniform = uniform(0);
  const torchLights: TorchLightHandle[] = [];
  const flameMeshes: IslandSceneHandles['flameMeshes'] = [];

  const dStyle = resolveDungeonStyle(level.dungeonStyle ?? level.roguelikeConfig?.dungeonStyle);
  const wallMeta = DUNGEON_WALL_STYLE_META[dStyle.wallStyle];
  const floorMeta = DUNGEON_FLOOR_STYLE_META[dStyle.floorStyle];

  // Styled dungeon floor texture & material
  const floorSourceTex =
    floorMeta.textureKind === 'castleFloor'
      ? atlas.castleFloor
      : floorMeta.textureKind === 'cobble'
      ? atlas.cobble
      : floorMeta.textureKind === 'rock'
      ? atlas.rock
      : atlas.dungeonFlagstone;
  const floorTex = floorSourceTex.clone();
  floorTex.repeat.set(16, 16);
  floorTex.needsUpdate = true;

  const floorGeo = new THREE.PlaneGeometry(88, 88, 32, 32);
  floorGeo.rotateX(-Math.PI / 2);
  const posAttr = floorGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    const poolDist = Math.hypot(vx - 4, vz - 4);
    if (poolDist < 4.5) {
      posAttr.setY(i, -0.14 * (1 - poolDist / 4.5));
    }
  }
  floorGeo.computeVertexNormals();

  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTex,
    bumpMap: floorTex,
    bumpScale: 0.08,
    color: dStyle.floorTint ?? floorMeta.colorHex,
    roughness: floorMeta.roughness,
    metalness: floorMeta.metalness,
    ...(floorMeta.emissiveHex
      ? {
          emissive: floorMeta.emissiveHex,
          emissiveIntensity: floorMeta.emissiveIntensity ?? 0.14,
        }
      : {}),
  });
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.receiveShadow = true;
  floorMesh.userData.isGround = true;
  group.add(floorMesh);

  // Underground puddle / ember basin sheen in central chamber
  const usesCustomWalls = Boolean(level.customWallBoxes && level.customWallBoxes.length > 0);
  if (!usesCustomWalls || dStyle.floorStyle === 'flagstone' || dStyle.floorStyle === 'emberBasalt') {
    const puddleMat = new THREE.MeshStandardMaterial({
      color: floorMeta.puddleHex,
      roughness: floorMeta.emissiveHex ? 0.25 : 0.08,
      metalness: floorMeta.emissiveHex ? 0.1 : 0.35,
      transparent: true,
      opacity: floorMeta.emissiveHex ? 0.85 : 0.78,
      ...(floorMeta.emissiveHex
        ? {
            emissive: floorMeta.emissiveHex,
            emissiveIntensity: 0.48,
          }
        : {}),
    });
    const puddle = new THREE.Mesh(new THREE.CircleGeometry(3.6, 24), puddleMat);
    puddle.rotation.x = -Math.PI / 2;
    puddle.position.set(4, -0.04, 4);
    group.add(puddle);
  }

  // Styled stone masonry walls & cave rock grottos
  const wallSourceTex =
    wallMeta.textureKind === 'castle'
      ? atlas.castleWall
      : wallMeta.textureKind === 'cave'
      ? atlas.craggyCaveRock
      : atlas.dampStoneBrick;
  const brickTex = wallSourceTex.clone();
  brickTex.needsUpdate = true;

  const caveTex = atlas.craggyCaveRock.clone();
  caveTex.repeat.set(2, 2);
  caveTex.needsUpdate = true;

  const caveRockMat = enableDiffuseRoughnessEon(
    new THREE.MeshStandardMaterial({
      map: caveTex,
      bumpMap: caveTex,
      bumpScale: 0.14,
      color: dStyle.wallTint ?? (wallMeta.textureKind === 'cave' ? wallMeta.primaryHex : '#CBD5E1'),
      roughness: Math.max(wallMeta.roughness, 0.72),
      metalness: wallMeta.metalness * 0.5,
      flatShading: true,
    }),
    0.92
  ) as THREE.MeshStandardMaterial;

  const mossMat = enableDiffuseRoughnessEon(
    new THREE.MeshStandardMaterial({
      map: atlas.moss,
      color: wallMeta.mossHex,
      roughness: 0.88,
    }),
    0.88
  ) as THREE.MeshStandardMaterial;

  const trimStoneMat = enableDiffuseRoughnessEon(
    new THREE.MeshStandardMaterial({
      color: wallMeta.trimHex,
      roughness: Math.max(0.28, wallMeta.roughness - 0.12),
      metalness: wallMeta.metalness * 0.9,
    }),
    0.86
  ) as THREE.MeshStandardMaterial;

  const wallBoxes = getLevelWallBoxes(level);

  for (let idx = 0; idx < wallBoxes.length; idx++) {
    const box = wallBoxes[idx];
    const w = box.maxX - box.minX;
    const d = box.maxZ - box.minZ;
    const cx = (box.minX + box.maxX) * 0.5;
    const cz = (box.minZ + box.maxZ) * 0.5;

    if (box.kind === 'caveRock') {
      // Cluster of uneven organic craggy cave boulders + stalagmites + optional moss patches
      const caveGroup = new THREE.Group();
      caveGroup.position.set(cx, 0, cz);
      const count = 6;
      for (let k = 0; k < count; k++) {
        const ang = (k / count) * Math.PI * 2 + idx * 0.6;
        const ox = Math.cos(ang) * (w * 0.24);
        const oz = Math.sin(ang) * (d * 0.24);
        const rockGeo = new THREE.DodecahedronGeometry(Math.min(w, d) * (0.42 + (k % 3) * 0.08), 1);
        const rPos = rockGeo.attributes.position as THREE.BufferAttribute;
        for (let vi = 0; vi < rPos.count; vi++) {
          const rx = rPos.getX(vi);
          const ry = rPos.getY(vi);
          const rz = rPos.getZ(vi);
          const crag = 0.82 + 0.34 * Math.sin(rx * 2.7 + k) * Math.cos(rz * 2.3 + vi);
          rPos.setXYZ(vi, rx * crag, ry * (0.9 + 0.35 * ((vi + k) % 2)), rz * crag);
        }
        rockGeo.computeVertexNormals();
        const boulder = new THREE.Mesh(rockGeo, caveRockMat);
        boulder.position.set(ox, box.height * (0.34 + (k % 2) * 0.14), oz);
        boulder.scale.set(1.1, box.height / Math.max(1.5, Math.min(w, d) * 0.85), 1.1);
        boulder.castShadow = true;
        boulder.receiveShadow = true;
        caveGroup.add(boulder);

        if (wallMeta.showMoss && k % 2 === 0) {
          const mossClump = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 1), mossMat);
          mossClump.scale.set(1.3, 0.38, 1.1);
          mossClump.position.set(ox * 1.15, 0.24 + (k % 3) * 0.55, oz * 1.15);
          caveGroup.add(mossClump);
        }
      }
      group.add(caveGroup);
    } else {
      // Styled masonry wall / pillar
      const wTex = brickTex.clone();
      wTex.repeat.set(Math.max(1, Math.round(Math.max(w, d) / 4.2)), Math.max(1, Math.round(box.height / 3.2)));
      wTex.needsUpdate = true;

      const wMat = enableDiffuseRoughnessEon(
        new THREE.MeshStandardMaterial({
          map: wTex,
          bumpMap: wTex,
          bumpScale: 0.09,
          color: dStyle.wallTint ?? wallMeta.primaryHex,
          roughness: wallMeta.roughness,
          metalness: wallMeta.metalness,
        }),
        0.86
      ) as THREE.MeshStandardMaterial;

      const wallSegX = Math.min(8, Math.max(2, Math.round(w / 3)));
      const wallSegY = Math.min(6, Math.max(2, Math.round(box.height / 2)));
      const wallSegZ = Math.min(8, Math.max(2, Math.round(d / 3)));
      const wallMesh = new THREE.Mesh(
        new THREE.BoxGeometry(w, box.height, d, wallSegX, wallSegY, wallSegZ),
        wMat
      );
      wallMesh.position.set(cx, box.height * 0.5, cz);
      wallMesh.castShadow = true;
      wallMesh.receiveShadow = true;
      group.add(wallMesh);

      // Stone / metal coping cap & plinth base
      const cap = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.25, 0.36, d + 0.25, Math.min(6, wallSegX), 1, Math.min(6, wallSegZ)),
        trimStoneMat
      );
      cap.position.set(cx, box.height + 0.12, cz);
      group.add(cap);

      const plinth = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.28, 0.45, d + 0.28, Math.min(6, wallSegX), 1, Math.min(6, wallSegZ)),
        trimStoneMat
      );
      plinth.position.set(cx, 0.22, cz);
      plinth.receiveShadow = true;
      group.add(plinth);

      // Damp moss tufts along wall base when enabled by wall style
      if (wallMeta.showMoss && (w > 4 || d > 4)) {
        for (let m = 0; m < 3; m++) {
          const mx = cx + (w > d ? ((m - 1) * w) * 0.28 : 0);
          const mz = cz + (d >= w ? ((m - 1) * d) * 0.28 : 0);
          const moss = new THREE.Mesh(new THREE.DodecahedronGeometry(0.65, 1), mossMat);
          moss.scale.set(1.4, 0.35, 1.3);
          moss.position.set(mx, 0.15, mz);
          group.add(moss);
        }
      }
    }
  }

  if (!usesCustomWalls) {
    // Vaulted stone archway lintels over the wide room doorways
    const archPositions: { x: number; z: number }[] = [
      { x: -8, z: -10 },
      { x: -8, z: 21 },
      { x: 17, z: -15 },
      { x: 17, z: 17 },
    ];
    for (const ap of archPositions) {
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(3.1, 1.2, 13.5), trimStoneMat);
      lintel.position.set(ap.x, 7.6, ap.z);
      lintel.castShadow = true;
      group.add(lintel);
    }

    // Overhead stone ceiling ribs high above camera frustum (frames upper screen in Front view)
    for (const rz of [-34, -18, -2]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(82, 1.1, 1.8), trimStoneMat);
      beam.position.set(0, 9.6, rz);
      group.add(beam);
    }

    // Organic craggy cave rock walls lining the northern & western rock grottos
    const caveOutcrops: [number, number, number][] = [
      [-35, -36, 2.2], [-27, -37, 1.9], [-37, -26, 2.0],
      [-18, -36, 1.8], [34, -36, 2.1], [37, -26, 1.7],
      [35, 34, 2.0], [28, 37, 1.6], [4, -24.5, 1.85],
    ];
    for (let i = 0; i < caveOutcrops.length; i++) {
      const [rx, rz, rs] = caveOutcrops[i];
      const stalagmite = new THREE.Mesh(new THREE.ConeGeometry(rs * 0.55, rs * 2.1, 7), caveRockMat);
      stalagmite.position.set(rx, rs * 0.9, rz);
      stalagmite.rotation.y = i * 0.8;
      stalagmite.castShadow = true;
      group.add(stalagmite);
    }
  }

  // Wall torches casting warm flickering orange light pools across dungeon chambers
  const defaultTorchPlacements: { x: number; y: number; z: number; nx: number; nz: number; light: boolean }[] = [
    { x: -24, y: 3.4, z: -39.4, nx: 0, nz: 1, light: true },
    { x: 4, y: 3.4, z: -39.4, nx: 0, nz: 1, light: true },
    { x: 28, y: 3.4, z: -39.4, nx: 0, nz: 1, light: true },
    { x: -6.5, y: 3.2, z: 5, nx: 1, nz: 0, light: true },
    { x: -9.5, y: 3.2, z: 5, nx: -1, nz: 0, light: false },
    { x: 15.5, y: 3.2, z: 1, nx: -1, nz: 0, light: false },
    { x: 18.5, y: 3.2, z: 1, nx: 1, nz: 0, light: true },
    { x: -39.4, y: 3.2, z: 18, nx: 1, nz: 0, light: false },
    { x: -39.4, y: 3.2, z: -8, nx: 1, nz: 0, light: false },
    { x: 39.4, y: 3.2, z: -12, nx: -1, nz: 0, light: false },
    { x: 39.4, y: 3.2, z: 16, nx: -1, nz: 0, light: false },
    { x: 4, y: 3.1, z: -2.4, nx: 0, nz: 1, light: false },
    { x: 4, y: 3.1, z: 15.6, nx: 0, nz: 1, light: false },
  ];
  const torchPlacements =
    level.roguelikeTorchAnchors && level.roguelikeTorchAnchors.length > 0
      ? level.roguelikeTorchAnchors
      : defaultTorchPlacements;
  torchPlacements.forEach((tp, idx) => {
    addWallTorch(group, tp.x, tp.y, tp.z, tp.nx, tp.nz, flameMeshes, torchLights, tp.light, idx * 1.7);
  });

  // Custom GLB scatter props placed if any
  const customScatterGroups = buildCustomScatterOnly(level, customAssets);
  group.add(customScatterGroups);

  const windUniform = uniform(computeWeatherWindFactor(level.weather, level.wind));
  return { group, timeUniform, windUniform, customScatterGroups, torchLights, flameMeshes, choppableTrees: [], harvestableScatter: [] };
}

export function buildCastleScene(level: GameLevel, customAssets: CustomAssetMeta[]): IslandSceneHandles {
  const group = new THREE.Group();
  const atlas = getTerrainTextureAtlas();
  const timeUniform = uniform(0);
  const torchLights: TorchLightHandle[] = [];
  const flameMeshes: IslandSceneHandles['flameMeshes'] = [];

  const floorTex = atlas.castleFloor.clone();
  floorTex.repeat.set(16, 16);
  floorTex.needsUpdate = true;

  const floorGeo = new THREE.PlaneGeometry(92, 92, 16, 16);
  floorGeo.rotateX(-Math.PI / 2);
  const floorMat = enableDiffuseRoughnessEon(
    new THREE.MeshStandardMaterial({
      map: floorTex,
      bumpMap: floorTex,
      bumpScale: 0.05,
      roughness: 0.72,
    }),
    0.82
  );
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.receiveShadow = true;
  floorMesh.userData.isGround = true;
  group.add(floorMesh);

  // Raised Royal Stone Dais on North side + Red Carpet Runner
  const trimMat = enableDiffuseRoughnessEon(
    new THREE.MeshStandardMaterial({ color: '#9D9589', roughness: 0.7 }),
    0.84
  );
  const dais = new THREE.Mesh(new THREE.BoxGeometry(32, 0.72, 18), trimMat);
  dais.position.set(0, 0.36, -34);
  dais.receiveShadow = true;
  group.add(dais);

  const steps = new THREE.Mesh(new THREE.BoxGeometry(14, 0.36, 2.4), trimMat);
  steps.position.set(0, 0.18, -24.2);
  steps.receiveShadow = true;
  group.add(steps);

  const carpetMat = new THREE.MeshStandardMaterial({ color: '#A31F34', roughness: 0.85 });
  const carpetTrimMat = new THREE.MeshStandardMaterial({ color: '#EAB308', roughness: 0.4, metalness: 0.5 });
  const carpet = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.05, 58), carpetMat);
  carpet.position.set(0, 0.03, 6);
  carpet.receiveShadow = true;
  const daisCarpet = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.05, 16), carpetMat);
  daisCarpet.position.set(0, 0.74, -33);
  group.add(carpet, daisCarpet);

  // Castle stone walls & battlements
  const wallTex = atlas.castleWall.clone();
  wallTex.needsUpdate = true;
  const boxes = getLevelWallBoxes(level);

  for (const box of boxes) {
    const w = box.maxX - box.minX;
    const d = box.maxZ - box.minZ;
    const cx = (box.minX + box.maxX) * 0.5;
    const cz = (box.minZ + box.maxZ) * 0.5;

    const tex = wallTex.clone();
    tex.repeat.set(Math.max(1, Math.round(Math.max(w, d) / 5)), Math.max(1, Math.round(box.height / 4)));
    tex.needsUpdate = true;
    const wallMat = enableDiffuseRoughnessEon(
      new THREE.MeshStandardMaterial({
        map: tex,
        bumpMap: tex,
        bumpScale: 0.06,
        roughness: 0.78,
      }),
      0.86
    );

    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(
        w,
        box.height,
        d,
        Math.min(8, Math.max(2, Math.round(w / 3))),
        Math.min(6, Math.max(2, Math.round(box.height / 2))),
        Math.min(8, Math.max(2, Math.round(d / 3)))
      ),
      wallMat
    );
    mesh.position.set(cx, box.height * 0.5, cz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);

    if (box.kind === 'pillar') {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.45, 0.45, d + 0.45), trimMat);
      cap.position.set(cx, box.height + 0.15, cz);
      group.add(cap);
      // Royal crimson banner hung on pillar
      const banner = new THREE.Mesh(new THREE.BoxGeometry(1.1, 3.4, 0.08), carpetMat);
      banner.position.set(cx, 5.1, cz + d * 0.5 + 0.08);
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.4, 8), carpetTrimMat);
      rod.rotation.z = Math.PI / 2;
      rod.position.set(cx, 6.8, cz + d * 0.5 + 0.1);
      group.add(banner, rod);
    } else if (box.height > 4) {
      // Crenellations along upper castle walls
      const count = Math.floor(Math.max(w, d) / 4);
      for (let i = 0; i < count; i++) {
        const frac = (i + 0.5) / count - 0.5;
        const merlon = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.25, 1.8), trimMat);
        merlon.position.set(
          w > d ? cx + frac * (w - 3) : cx,
          box.height + 0.62,
          d > w ? cz + frac * (d - 3) : cz
        );
        merlon.castShadow = true;
        group.add(merlon);
      }
    }
  }

  // Grand Castle Gatehouse Arch on North wall + Wall Banners
  const gateFrame = new THREE.Mesh(new THREE.BoxGeometry(9.5, 6.8, 2.2), trimMat);
  gateFrame.position.set(0, 3.4, -42.5);
  group.add(gateFrame);
  const gateInner = new THREE.Mesh(
    new THREE.BoxGeometry(6.2, 5.4, 2.4),
    new THREE.MeshStandardMaterial({ color: '#1E1A24', roughness: 0.9 })
  );
  gateInner.position.set(0, 2.7, -42.4);
  group.add(gateInner);

  for (const bx of [-22, -11, 11, 22]) {
    const wallBanner = new THREE.Mesh(new THREE.BoxGeometry(2.2, 5.2, 0.12), carpetMat);
    wallBanner.position.set(bx, 5.3, -43.3);
    group.add(wallBanner);
  }

  // Warm courtyard sconces
  [
    { x: -12, y: 3.8, z: -43.2, nx: 0, nz: 1, light: true },
    { x: 12, y: 3.8, z: -43.2, nx: 0, nz: 1, light: true },
    { x: -16.7, y: 3.5, z: -19.4, nx: 0, nz: 1, light: false },
    { x: 16.7, y: 3.5, z: -19.4, nx: 0, nz: 1, light: false },
    { x: -16.7, y: 3.5, z: 6.6, nx: 0, nz: 1, light: true },
    { x: 16.7, y: 3.5, z: 6.6, nx: 0, nz: 1, light: true },
  ].forEach((tp, idx) => {
    addWallTorch(group, tp.x, tp.y, tp.z, tp.nx, tp.nz, flameMeshes, torchLights, tp.light, idx * 1.4);
  });

  const customScatterGroups = buildCustomScatterOnly(level, customAssets);
  group.add(customScatterGroups);

  // Unreachable background mountains & woods visible over the castle walls
  const vistaPreset: VistaPresetId = level.vistaPreset ?? 'alpineValley';
  const hasVistaItems = (level.vistaItems?.length ?? 0) > 0;
  if (vistaPreset !== 'none' || hasVistaItems) {
    const castleVistaExt = 112 + Math.max(0, level.vistaDistance ?? 0) * 1.38 + 310;
    const castleSeaSize = Math.max(1150, castleVistaExt * 2.4);
    const castleSea = new THREE.Mesh(
      new THREE.PlaneGeometry(castleSeaSize, castleSeaSize),
      new THREE.MeshStandardMaterial({
        color: getBiome(level.biome).water,
        roughness: 0.22,
        metalness: 0.12,
      })
    );
    castleSea.rotation.x = -Math.PI / 2;
    castleSea.position.y = IslandTerrain.waterLevel;
    group.add(castleSea);
    group.add(
      buildDistantVista(level, customAssets, level.visualStyle ?? 'painterlyPBR', 112)
    );
  }

  const windUniform = uniform(computeWeatherWindFactor(level.weather, level.wind));
  return { group, timeUniform, windUniform, customScatterGroups, torchLights, flameMeshes, choppableTrees: [], harvestableScatter: [] };
}

export function buildSideScrollerScene(level: GameLevel, customAssets: CustomAssetMeta[]): IslandSceneHandles {
  const group = new THREE.Group();
  const atlas = getTerrainTextureAtlas();
  const biome = getBiome(level.biome);
  const timeUniform = uniform(0);
  const cfg = getSideScrollerConfig(level);
  const layers = cfg.layers;
  const segments = getSideScrollerSegments(level);

  const grassMat = enableDiffuseRoughnessEon(
    new THREE.MeshStandardMaterial({
      map: atlas.grass,
      color: layers.heroLaneColor || biome.ground,
      roughness: 0.78,
    }),
    0.86
  ) as THREE.MeshStandardMaterial;
  applySurfaceTextureToMaterial(grassMat, level.sceneryTextures?.grass, {
    baseTintHex: layers.heroLaneColor || biome.ground,
  });

  const cliffMat = enableDiffuseRoughnessEon(
    new THREE.MeshStandardMaterial({
      map: atlas.rock,
      color: layers.heroTrimColor || '#7A7269',
      roughness: 0.9,
    }),
    0.92
  ) as THREE.MeshStandardMaterial;
  applySurfaceTextureToMaterial(cliffMat, level.sceneryTextures?.rocks, {
    baseTintHex: layers.heroTrimColor || '#7A7269',
  });

  const woodMat = enableDiffuseRoughnessEon(
    new THREE.MeshStandardMaterial({
      color: '#9C6638',
      roughness: 0.76,
    }),
    0.88
  ) as THREE.MeshStandardMaterial;
  applySurfaceTextureToMaterial(woodMat, level.sceneryTextures?.woodStructures, {
    baseTintHex: '#9C6638',
  });

  const branchMat = new THREE.MeshStandardMaterial({
    color: layers.heroLaneColor || '#5C4033',
    roughness: 0.84,
  });
  const branchBarkMat = new THREE.MeshStandardMaterial({
    color: layers.heroTrimColor || '#3F2A1D',
    roughness: 0.9,
  });
  const girderMat = new THREE.MeshStandardMaterial({
    color: layers.heroLaneColor || '#DC2626',
    roughness: 0.42,
    metalness: 0.65,
  });
  const coralMat = new THREE.MeshStandardMaterial({
    color: layers.heroLaneColor || '#F472B6',
    roughness: 0.65,
  });
  const crystalMat = new THREE.MeshStandardMaterial({
    color: layers.heroLaneColor || '#38BDF8',
    emissive: layers.heroTrimColor || '#0EA5E9',
    emissiveIntensity: 0.32,
    roughness: 0.25,
    metalness: 0.2,
  });
  const cloudDeckMat = new THREE.MeshStandardMaterial({
    color: layers.heroLaneColor || '#F8FAFC',
    roughness: 0.92,
    flatShading: true,
  });

  // Track min/max X extent for liquid & parallax span
  let minSpanX = -56;
  let maxSpanX = 56;

  const isOrganic = cfg.platformerStyle === 'organic';
  const halfLane = (cfg.heroLaneWidth ?? 3.6) * 0.5;

  if (isOrganic && level.terrain) {
    const terr = level.terrain;
    const size = Math.min(48, terr.size);
    const geometry = new THREE.PlaneGeometry(100, halfLane * 2, size, 8);
    geometry.rotateX(-Math.PI / 2);
    const posAttr = geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vz = posAttr.getZ(i);
      const th = sampleTerrainHeight(terr, vx, vz);
      posAttr.setY(i, th);
    }
    geometry.computeVertexNormals();
    const organicTop = new THREE.Mesh(geometry, grassMat);
    organicTop.position.set(0, 0, 0);
    organicTop.receiveShadow = true;
    organicTop.castShadow = true;
    organicTop.userData.isGround = true;

    const strataGeo = new THREE.BoxGeometry(120, 16.0, 0.4);
    const frontWall = new THREE.Mesh(strataGeo, cliffMat);
    frontWall.position.set(0, -8.0, halfLane + 0.2);
    frontWall.castShadow = true;
    frontWall.receiveShadow = true;

    const backWall = new THREE.Mesh(strataGeo, cliffMat);
    backWall.position.set(0, -8.0, -halfLane - 0.2);
    backWall.receiveShadow = true;

    group.add(organicTop, frontWall, backWall);
  }

  // Walkable 3D Platform Lane (foreground/hero Z in [-3.4, +3.4])
  for (const seg of segments) {
    minSpanX = Math.min(minSpanX, seg.minX - 10);
    maxSpanX = Math.max(maxSpanX, seg.maxX + 10);
    const width = Math.max(1.2, seg.maxX - seg.minX);
    const cx = (seg.minX + seg.maxX) * 0.5;
    const laneZ = seg.z ?? 0;
    const depth = seg.depth ?? (seg.oneWay || seg.style === 'branch' || seg.style === 'girder' ? 4.4 : 6.4);
    const overrideMat = seg.color
      ? new THREE.MeshStandardMaterial({
          color: seg.color,
          roughness: seg.style === 'girder' ? 0.42 : seg.style === 'crystal' ? 0.25 : 0.78,
          metalness: seg.style === 'girder' ? 0.65 : 0.08,
          emissive: seg.style === 'crystal' ? seg.color : '#000000',
          emissiveIntensity: seg.style === 'crystal' ? 0.28 : 0,
        })
      : null;

    if (seg.style === 'cliff' || seg.style === 'jungleFloor') {
      const top = new THREE.Mesh(
        applyWorldScaledBoxUVs(new THREE.BoxGeometry(width, 0.65, depth), width, 0.65, depth, 0.25),
        overrideMat ?? grassMat
      );
      top.position.set(cx, seg.y - 0.32, laneZ);
      top.receiveShadow = true;
      top.userData.isGround = true;

      const body = new THREE.Mesh(
        applyWorldScaledBoxUVs(
          new THREE.BoxGeometry(Math.max(0.8, width - 0.35), 14.0, Math.max(2.2, depth - 0.6)),
          Math.max(0.8, width - 0.35),
          14.0,
          Math.max(2.2, depth - 0.6),
          0.25
        ),
        seg.style === 'jungleFloor' ? branchBarkMat : cliffMat
      );
      body.position.set(cx, seg.y - 7.6, laneZ);
      body.castShadow = true;
      body.receiveShadow = true;
      group.add(top, body);

      if (seg.style === 'jungleFloor') {
        const mossTrim = new THREE.Mesh(
          new THREE.BoxGeometry(width + 0.14, 0.22, depth + 0.16),
          grassMat
        );
        mossTrim.position.set(cx, seg.y - 0.12, laneZ);
        group.add(mossTrim);
      }
    } else if (seg.style === 'bridge') {
      const plank = new THREE.Mesh(
        applyWorldScaledBoxUVs(new THREE.BoxGeometry(width, 0.45, depth * 0.85), width, 0.45, depth * 0.85, 0.35),
        overrideMat ?? woodMat
      );
      plank.position.set(cx, seg.y - 0.22, laneZ);
      plank.receiveShadow = true;
      plank.castShadow = true;
      plank.userData.isGround = true;
      group.add(plank);

      for (let px = seg.minX + 1.2; px < seg.maxX - 0.8; px += 3.2) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 1.3, 8), woodMat);
        post.position.set(px, seg.y + 0.6, laneZ - depth * 0.42);
        group.add(post);
      }
    } else if (seg.style === 'branch') {
      const bough = new THREE.Mesh(
        new THREE.BoxGeometry(width, 0.56, depth),
        overrideMat ?? branchBarkMat
      );
      bough.position.set(cx, seg.y - 0.28, laneZ);
      bough.castShadow = true;
      bough.receiveShadow = true;
      bough.userData.isGround = true;
      const foliageStrip = new THREE.Mesh(
        new THREE.BoxGeometry(width + 0.25, 0.24, depth + 0.25),
        overrideMat ?? branchMat
      );
      foliageStrip.position.set(cx, seg.y - 0.12, laneZ);
      foliageStrip.receiveShadow = true;
      foliageStrip.userData.isGround = true;
      group.add(bough, foliageStrip);
    } else if (seg.style === 'girder') {
      const beam = new THREE.Mesh(
        new THREE.BoxGeometry(width, 0.48, depth),
        overrideMat ?? girderMat
      );
      beam.position.set(cx, seg.y - 0.24, laneZ);
      beam.castShadow = true;
      beam.receiveShadow = true;
      beam.userData.isGround = true;
      group.add(beam);
      // Cross-truss accents along the steel girder
      const step = Math.max(2.4, width / Math.max(2, Math.round(width / 2.8)));
      for (let gx = seg.minX + step * 0.5; gx < seg.maxX - 0.4; gx += step) {
        const rivet = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.54, depth + 0.08), cliffMat);
        rivet.position.set(gx, seg.y - 0.24, laneZ);
        group.add(rivet);
      }
    } else if (seg.style === 'coral') {
      const reef = new THREE.Mesh(
        new THREE.BoxGeometry(width, 0.8, depth),
        overrideMat ?? coralMat
      );
      reef.position.set(cx, seg.y - 0.4, laneZ);
      reef.castShadow = true;
      reef.receiveShadow = true;
      reef.userData.isGround = true;
      const baseRock = new THREE.Mesh(
        new THREE.BoxGeometry(Math.max(1.0, width - 0.6), 9.0, Math.max(2.2, depth - 0.7)),
        cliffMat
      );
      baseRock.position.set(cx, seg.y - 5.0, laneZ);
      group.add(reef, baseRock);
    } else if (seg.style === 'crystal') {
      const ledge = new THREE.Mesh(
        new THREE.BoxGeometry(width, 0.65, depth),
        overrideMat ?? crystalMat
      );
      ledge.position.set(cx, seg.y - 0.32, laneZ);
      ledge.castShadow = true;
      ledge.receiveShadow = true;
      ledge.userData.isGround = true;
      group.add(ledge);
    } else if (seg.style === 'cloud') {
      const puffDeck = new THREE.Mesh(
        new THREE.BoxGeometry(width, 0.65, depth),
        overrideMat ?? cloudDeckMat
      );
      puffDeck.position.set(cx, seg.y - 0.32, laneZ);
      puffDeck.receiveShadow = true;
      puffDeck.userData.isGround = true;
      const rimTrim = new THREE.Mesh(
        new THREE.BoxGeometry(width + 0.2, 0.22, depth + 0.2),
        new THREE.MeshStandardMaterial({ color: layers.heroTrimColor || '#FBBF24', roughness: 0.4 })
      );
      rimTrim.position.set(cx, seg.y - 0.14, laneZ);
      group.add(puffDeck, rimTrim);
    } else {
      const slab = new THREE.Mesh(new THREE.BoxGeometry(width, 0.9, depth), overrideMat ?? cliffMat);
      slab.position.set(cx, seg.y - 0.45, laneZ);
      slab.receiveShadow = true;
      slab.castShadow = true;
      slab.userData.isGround = true;
      group.add(slab);
    }
  }

  // Climbable Vines, Ladders & Underwater Bubble Streams
  if (cfg.vines && cfg.vines.length > 0) {
    const vineRopeMat = new THREE.MeshStandardMaterial({ color: '#16A34A', roughness: 0.78 });
    const vineLeafMat = new THREE.MeshStandardMaterial({ color: '#4ADE80', roughness: 0.65 });
    const ladderRailMat = new THREE.MeshStandardMaterial({ color: '#D97706', roughness: 0.65 });
    const ladderRungMat = new THREE.MeshStandardMaterial({ color: '#FBBF24', roughness: 0.55 });
    const bubbleMat = new THREE.MeshStandardMaterial({
      color: '#BAE6FD',
      emissive: '#38BDF8',
      emissiveIntensity: 0.6,
      transparent: true,
      opacity: 0.75,
    });

    for (const v of cfg.vines) {
      const h = Math.max(2.0, v.topY - v.bottomY);
      const midY = (v.topY + v.bottomY) * 0.5;
      const vz = v.z ?? 0;
      if (v.kind === 'ladder') {
        const railL = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, h, 8), ladderRailMat);
        railL.position.set(v.x - 0.42, midY, vz);
        const railR = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, h, 8), ladderRailMat);
        railR.position.set(v.x + 0.42, midY, vz);
        group.add(railL, railR);
        const rungs = Math.max(3, Math.floor(h / 0.85));
        for (let r = 0; r <= rungs; r++) {
          const ry = v.bottomY + 0.35 + (r / rungs) * Math.max(0.4, h - 0.7);
          const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.88, 8), ladderRungMat);
          rung.rotation.z = Math.PI / 2;
          rung.position.set(v.x, ry, vz);
          group.add(rung);
        }
      } else if (v.kind === 'bubbleStream') {
        const count = Math.max(4, Math.floor(h / 1.15));
        for (let b = 0; b < count; b++) {
          const by = v.bottomY + 0.5 + (b / count) * (h - 0.5);
          const orb = new THREE.Mesh(new THREE.SphereGeometry(0.32 + (b % 2) * 0.1, 12, 10), bubbleMat);
          orb.position.set(v.x + Math.sin(b * 1.4) * 0.2, by, vz);
          orb.userData.floatSpin = true;
          group.add(orb);
        }
      } else {
        const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, h, 10), vineRopeMat);
        rope.position.set(v.x, midY, vz);
        group.add(rope);
        const leaves = Math.max(3, Math.floor(h / 1.1));
        for (let l = 0; l < leaves; l++) {
          const ly = v.bottomY + 0.6 + (l / leaves) * (h - 0.7);
          const leaf = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 0), vineLeafMat);
          leaf.scale.set(1.3, 0.45, 0.8);
          leaf.position.set(v.x + (l % 2 === 0 ? 0.24 : -0.24), ly, vz);
          leaf.rotation.z = l % 2 === 0 ? -0.45 : 0.45;
          group.add(leaf);
        }
      }
    }
  }

  // Secret Rooms (Glowing Entrances & Cozy Hidden Chambers)
  if (cfg.secretRooms && cfg.secretRooms.length > 0) {
    const portalMat = new THREE.MeshStandardMaterial({
      color: '#A855F7',
      emissive: '#9333EA',
      emissiveIntensity: 0.75,
      roughness: 0.25,
    });
    const archMat = new THREE.MeshStandardMaterial({ color: '#FBBF24', roughness: 0.4, metalness: 0.55 });
    const chamberWallMat = new THREE.MeshStandardMaterial({ color: '#1E1B4B', roughness: 0.88 });
    const chamberFloorMat = new THREE.MeshStandardMaterial({ color: '#4338CA', roughness: 0.72 });

    for (const room of cfg.secretRooms) {
      // Entrance Archway on Hero Lane
      const entGroup = new THREE.Group();
      entGroup.position.set(room.entranceX, room.entranceY, 0);
      const pillarL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 2.2, 0.48), archMat);
      pillarL.position.set(-0.78, 1.1, -0.4);
      const pillarR = new THREE.Mesh(new THREE.BoxGeometry(0.32, 2.2, 0.48), archMat);
      pillarR.position.set(0.78, 1.1, -0.4);
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.36, 0.55), archMat);
      lintel.position.set(0, 2.25, -0.4);
      const swirl = new THREE.Mesh(new THREE.PlaneGeometry(1.24, 1.95), portalMat);
      swirl.position.set(0, 1.05, -0.35);
      entGroup.add(pillarL, pillarR, lintel, swirl);
      group.add(entGroup);

      // Enclosed Secret Room Chamber at roomCenterX, roomCenterY
      const rw = Math.max(8, room.width || 12);
      const rh = Math.max(4.5, room.height || 6.2);
      const roomFloor = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.8, 6.2), chamberFloorMat);
      roomFloor.position.set(room.roomCenterX, room.roomCenterY - 0.4, 0);
      roomFloor.receiveShadow = true;
      roomFloor.userData.isGround = true;

      const backWall = new THREE.Mesh(new THREE.BoxGeometry(rw, rh, 0.6), chamberWallMat);
      backWall.position.set(room.roomCenterX, room.roomCenterY + rh * 0.5 - 0.2, -3.1);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.6, 6.2), chamberWallMat);
      roof.position.set(room.roomCenterX, room.roomCenterY + rh - 0.2, 0);
      const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.6, rh, 6.2), chamberWallMat);
      sideL.position.set(room.roomCenterX - rw * 0.5 + 0.3, room.roomCenterY + rh * 0.5 - 0.2, 0);
      const sideR = new THREE.Mesh(new THREE.BoxGeometry(0.6, rh, 6.2), chamberWallMat);
      sideR.position.set(room.roomCenterX + rw * 0.5 - 0.3, room.roomCenterY + rh * 0.5 - 0.2, 0);

      // Return Warp Gate inside the Secret Room
      const exitRing = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.14, 12, 24), archMat);
      exitRing.position.set(room.roomCenterX - rw * 0.34, room.roomCenterY + 1.15, -0.4);
      const exitCore = new THREE.Mesh(new THREE.CircleGeometry(0.76, 18), portalMat);
      exitCore.position.set(room.roomCenterX - rw * 0.34, room.roomCenterY + 1.15, -0.4);
      group.add(roomFloor, backWall, roof, sideL, sideR, exitRing, exitCore);
    }
  }

  // Animated water / lava / mist plane below (or enveloping underwater levels)
  const spanWidth = Math.max(240, maxSpanX - minSpanX + 100);
  const midSpanX = (minSpanX + maxSpanX) * 0.5;
  if (layers.liquidType !== 'none') {
    const isLava = layers.liquidType === 'lava';
    const waterMat = new THREE.MeshStandardMaterial({
      color: layers.liquidColor || (isLava ? '#EF4444' : biome.water),
      emissive: isLava ? '#DC2626' : '#000000',
      emissiveIntensity: isLava ? 0.65 : 0,
      roughness: isLava ? 0.4 : 0.18,
      metalness: isLava ? 0.1 : 0.15,
      transparent: !isLava,
      opacity: isLava ? 0.96 : layers.liquidType === 'mist' ? 0.58 : 0.82,
    });
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(spanWidth, 130), waterMat);
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(midSpanX, layers.liquidLevelY ?? -6.2, -18);
    group.add(sea);
  }

  // --- MULTI-LAYER 3D DEPTH PARALLAX BACKDROP ---
  const backdrop = layers.midgroundStyle;
  // Layer 1 (Z = +6.4, Foreground framing silhouettes)
  const fgRockMat = new THREE.MeshStandardMaterial({ color: layers.foregroundColor || '#39414E', roughness: 0.9 });
  const fgLeafMat = new THREE.MeshStandardMaterial({
    color: backdrop === 'jungleTreesAndVines' ? '#15803D' : backdrop === 'coralReefAndKelp' ? '#EC4899' : biome.detail,
    roughness: 0.78,
  });
  for (let x = Math.round(minSpanX); x <= Math.round(maxSpanX); x += 14) {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.5, 0), fgRockMat);
    rock.position.set(x + ((x % 3) * 1.4), -2.2, 6.6);
    rock.scale.set(1.5, 0.9, 0.85);
    const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.95, 1), fgLeafMat);
    bush.position.set(x + 4.5, -1.6, 6.4);
    if (backdrop === 'jungleTreesAndVines') bush.scale.set(1.6, 1.15, 0.8);
    group.add(rock, bush);
  }

  // Layer 2 (Z = -10): Near Mid-ground scenery matched to midgroundStyle
  const midRockMat = new THREE.MeshStandardMaterial({ color: layers.midgroundColor || '#616E7D', roughness: 0.88, flatShading: true });
  const midFoliageMat = new THREE.MeshStandardMaterial({
    color:
      backdrop === 'jungleTreesAndVines'
        ? '#16A34A'
        : backdrop === 'coralReefAndKelp'
        ? '#F472B6'
        : backdrop === 'crystalCaverns'
        ? '#38BDF8'
        : backdrop === 'volcanicSpires'
        ? '#44403C'
        : new THREE.Color(biome.detail).lerp(new THREE.Color('#4A9A42'), 0.55),
    map: backdrop === 'cliffsAndPines' || backdrop === 'jungleTreesAndVines' ? atlas.pineLeaves : null,
    roughness: backdrop === 'crystalCaverns' ? 0.3 : 0.82,
  });
  const sidePineGeo = createDetailedPineTierGeometry(1.55, 3.9, 9, 2);
  const midCount = Math.max(14, Math.ceil((maxSpanX - minSpanX) / 9));
  for (let i = 0; i < midCount; i++) {
    const px = minSpanX + i * 9.5;
    const h = 7 + (i % 4) * 3.5;
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.7, h, 7), midRockMat);
    pillar.position.set(px, h * 0.5 - 5.5, -10.5 - (i % 2) * 2.5);
    group.add(pillar);

    if (backdrop === 'jungleTreesAndVines') {
      const palmCrown = new THREE.Mesh(new THREE.IcosahedronGeometry(2.6, 1), midFoliageMat);
      palmCrown.position.set(px, h - 5.2, -10.2);
      palmCrown.scale.set(1.45, 0.75, 1.1);
      group.add(palmCrown);
    } else if (backdrop === 'crystalCaverns') {
      const shard = new THREE.Mesh(new THREE.ConeGeometry(1.4, 5.5 + (i % 3) * 2, 5), crystalMat);
      shard.position.set(px + 2.5, 0.5 + (i % 3), -10.0);
      shard.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.18;
      group.add(shard);
    } else if (backdrop === 'coralReefAndKelp') {
      const fan = new THREE.Mesh(new THREE.DodecahedronGeometry(1.9, 0), midFoliageMat);
      fan.scale.set(1.3, 1.8, 0.6);
      fan.position.set(px + 2.8, 0.2 + (i % 3), -10.0);
      group.add(fan);
    } else if (backdrop === 'volcanicSpires') {
      const brazier = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.2, 1.8, 8), girderMat);
      brazier.position.set(px + 3.0, 0.2, -10.0);
      group.add(brazier);
    } else {
      const tree = new THREE.Mesh(sidePineGeo, midFoliageMat);
      tree.position.set(px + 3.2, 0.5 + (i % 3) * 0.8, -9.8);
      tree.rotation.y = i * 0.75;
      group.add(tree);
    }
  }

  // Layer 3 (Z = -24): Far Mid-ground cliffs/arches & waterfalls/light shafts
  const farMesaMat = new THREE.MeshStandardMaterial({ color: layers.farColor || '#7D8FA3', roughness: 0.9, flatShading: true });
  const waterfallMat = new THREE.MeshStandardMaterial({
    color: backdrop === 'volcanicSpires' ? '#FB923C' : '#9EE8FF',
    emissive: backdrop === 'volcanicSpires' ? '#EA580C' : '#38BDF8',
    emissiveIntensity: 0.35,
    transparent: true,
    opacity: 0.78,
  });
  const farCount = Math.max(10, Math.ceil((maxSpanX - minSpanX) / 16));
  for (let i = 0; i < farCount; i++) {
    const mx = minSpanX - 8 + i * 17.5;
    const mh = 16 + (i % 3) * 6;
    const mesa = new THREE.Mesh(new THREE.BoxGeometry(10.5, mh, 5.5), farMesaMat);
    mesa.position.set(mx, mh * 0.35 - 4.5, -24.5 - (i % 2) * 3.5);
    group.add(mesa);

    if (i % 3 === 1 && backdrop !== 'floatingTemples') {
      const falls = new THREE.Mesh(new THREE.PlaneGeometry(2.4, mh * 0.75), waterfallMat);
      falls.position.set(mx, mh * 0.25 - 2.5, -21.6);
      group.add(falls);
    }
  }

  // Layer 4 (Z = -48): Distant alpine peaks / skyline & clouds
  const mountainMat = new THREE.MeshStandardMaterial({ color: layers.farColor || '#9EB3C8', roughness: 0.95, flatShading: true });
  const cloudMat = new THREE.MeshStandardMaterial({
    color: backdrop === 'volcanicSpires' ? '#57534E' : backdrop === 'crystalCaverns' ? '#312E81' : '#FFFFFF',
    roughness: 0.94,
    flatShading: true,
  });
  for (let i = 0; i < 12; i++) {
    const peak = new THREE.Mesh(new THREE.ConeGeometry(14 + (i % 3) * 4, 28 + (i % 4) * 7, 5), mountainMat);
    peak.position.set(-92 + i * 17, 5, -48 - (i % 2) * 8);
    group.add(peak);

    if (backdrop !== 'coralReefAndKelp') {
      const cloud = createFacetedCloudMesh(cloudMat, i);
      cloud.position.set(-85 + i * 16, 14 + (i % 3) * 3.5, -36 - (i % 2) * 10);
      cloud.scale.setScalar(1.15 + (i % 3) * 0.25);
      group.add(cloud);
    }
  }

  const customScatterGroups = buildCustomScatterOnly(level, customAssets);
  group.add(customScatterGroups);

  const windUniform = uniform(computeWeatherWindFactor(level.weather, level.wind));
  return { group, timeUniform, windUniform, customScatterGroups, torchLights: [], flameMeshes: [], choppableTrees: [], harvestableScatter: [] };
}

export function buildScifiScene(level: GameLevel, customAssets: CustomAssetMeta[]): IslandSceneHandles {
  const group = new THREE.Group();
  const atlas = getTerrainTextureAtlas();
  const timeUniform = uniform(0);

  const deckTex = atlas.scifiDeck.clone();
  deckTex.repeat.set(20, 20);
  deckTex.needsUpdate = true;

  const floorGeo = new THREE.PlaneGeometry(116, 116, 36, 36);
  floorGeo.rotateX(-Math.PI / 2);
  const posAttr = floorGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    const d = Math.hypot(vx, vz);
    if (d > 28) {
      const rim = Math.min(1, (d - 28) / 22);
      posAttr.setY(i, rim * rim * 2.4);
    }
  }
  floorGeo.computeVertexNormals();

  const floorMat = new THREE.MeshStandardMaterial({
    map: deckTex,
    roughness: 0.42,
    metalness: 0.45,
  });
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.receiveShadow = true;
  floorMesh.userData.isGround = true;
  group.add(floorMesh);

  // Glowing cyan energy conduits across deck
  const glowMat = new THREE.MeshStandardMaterial({
    color: '#38BDF8',
    emissive: '#38BDF8',
    emissiveIntensity: 1.5,
    roughness: 0.2,
  });
  const hullMat = new THREE.MeshStandardMaterial({ color: '#2B3548', roughness: 0.45, metalness: 0.65 });

  for (const angle of [0, Math.PI / 2]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(56, 0.06, 0.45), glowMat);
    strip.rotation.y = angle;
    strip.position.y = 0.04;
    group.add(strip);
  }

  for (const box of getLevelWallBoxes(level)) {
    const w = box.maxX - box.minX;
    const d = box.maxZ - box.minZ;
    const cx = (box.minX + box.maxX) * 0.5;
    const cz = (box.minZ + box.maxZ) * 0.5;
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, box.height, d), hullMat);
    wall.position.set(cx, box.height * 0.5, cz);
    wall.castShadow = true;
    wall.receiveShadow = true;
    group.add(wall);
  }

  // Sci-Fi Pylons around landing pad
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2;
    const px = Math.cos(ang) * 28;
    const pz = Math.sin(ang) * 28;
    const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.75, 5.2, 6), hullMat);
    pylon.position.set(px, 2.6, pz);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 10), glowMat);
    beacon.position.set(px, 5.3, pz);
    group.add(pylon, beacon);
  }

  const customScatterGroups = buildCustomScatterOnly(level, customAssets);
  group.add(customScatterGroups);

  const windUniform = uniform(computeWeatherWindFactor(level.weather, level.wind));
  return { group, timeUniform, windUniform, customScatterGroups, torchLights: [], flameMeshes: [], choppableTrees: [], harvestableScatter: [] };
}

export function buildCustomScatterOnly(level: GameLevel, customAssets: CustomAssetMeta[]): THREE.Group {
  const customScatterGroups = new THREE.Group();
  const style: VisualStyleId = level.visualStyle ?? 'painterlyPBR';
  for (const item of level.terrain?.scatter ?? []) {
    if (item.kind !== 'custom' || !item.customAssetId) continue;
    const meta = customAssets.find((a) => a.id === item.customAssetId);
    const inst = instantiateCustomModel(item.customAssetId, meta, {
      scaleAdjust: item.size,
      visualStyle: style,
    });
    if (inst) {
      const y = sampleLevelHeight(level, item.x, item.z);
      inst.group.position.set(item.x, y, item.z);
      inst.group.rotation.y = item.rotation;
      customScatterGroups.add(inst.group);
    }
  }
  return customScatterGroups;
}

export async function hydrateCustomScatterListAsync(
  items: ScatterItem[],
  customAssets: CustomAssetMeta[],
  customScatterGroups: THREE.Group,
  style: VisualStyleId,
  getGroundY: (item: ScatterItem) => number,
  signal?: AbortSignal
): Promise<void> {
  if (signal?.aborted || items.length === 0) return;

  const validItems = items.filter((it) => Boolean(it.customAssetId));
  if (validItems.length === 0) return;

  const readyItems: ScatterItem[] = [];
  const waitingItems: ScatterItem[] = [];
  const missingIds = new Map<string, CustomAssetMeta['category']>();

  for (const item of validItems) {
    const assetId = item.customAssetId!;
    if (getCachedAssetSync(assetId)) {
      readyItems.push(item);
    } else {
      waitingItems.push(item);
      if (!missingIds.has(assetId)) {
        const meta = customAssets.find((a) => a.id === assetId);
        missingIds.set(assetId, meta?.category ?? 'scenery');
      }
    }
  }

  const instantiateSlice = (slice: ScatterItem[]) => {
    for (const item of slice) {
      if (signal?.aborted) return;
      const assetId = item.customAssetId!;
      const meta = customAssets.find((a) => a.id === assetId);
      const inst = instantiateCustomModel(assetId, meta, {
        scaleAdjust: item.size,
        visualStyle: style,
      });
      if (inst) {
        inst.group.position.set(item.x, getGroundY(item), item.z);
        inst.group.rotation.y = item.rotation;
        applyBotwStyleToObject(inst.group, style, { rimStrengthScale: 0.82, shadowLiftScale: 0.85 });
        customScatterGroups.add(inst.group);
      }
    }
  };

  if (readyItems.length > 0) {
    const ok = await runDeferredChunks({
      items: readyItems,
      chunkSize: 4,
      frameBudgetMs: 6,
      maxItemsPerFrame: 8,
      signal,
      onChunk: instantiateSlice,
    });
    if (!ok || signal?.aborted) return;
  }

  if (waitingItems.length > 0) {
    await Promise.allSettled(
      Array.from(missingIds.entries()).map(([id, cat]) => loadCustomAssetToCache(id, cat))
    );
    if (signal?.aborted) return;
    await runDeferredChunks({
      items: waitingItems,
      chunkSize: 4,
      frameBudgetMs: 6,
      maxItemsPerFrame: 8,
      signal,
      onChunk: instantiateSlice,
    });
  }
}

export function collectCanopyConfigAssetIds(
  cfg?: NonNullable<GameLevel['canopyEngine']>
): string[] {
  if (!cfg) return [];
  const out: string[] = [];
  if (cfg.canopyAssetId) out.push(cfg.canopyAssetId);
  if (cfg.trunkAssetId) out.push(cfg.trunkAssetId);
  if (cfg.fruitAssetId) out.push(cfg.fruitAssetId);
  return out;
}

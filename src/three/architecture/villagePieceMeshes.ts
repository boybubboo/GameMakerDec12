import * as THREE from 'three';
import type { BuildingMaterialId, PlayerBuiltPiece } from '../../types/maker';
import {
  createBuildingSurfaceMaterial,
  createDarkWoodMaterial,
  createIronHardwareMaterial,
  createOrganicStoneBoxGeometry,
  type DoorAnimationControl,
} from './buildingBlocks';
import {
  buildStylizedFireAssembly,
  buildStylizedFountainWaterAssembly,
  createSoftVolumetricLightPoolMesh,
  createStylizedLanternHaloMesh,
} from '../rendering/stylizedVfxMaterials';
import { createSculptedCanopyLobeGeometry } from '../foliage/treeGeometry';
import { getProceduralBarkTextures, getProceduralCanopyBaseTextures } from '../foliage/treeBarkTextures';
import { buildTaperedCurveTube } from '../foliage/treeBaseBuilder';
import { adaptMaterialForVisualStyle, getSharedBotwUniforms } from '../rendering/botwStyleUtils';
import { createWaterfallPlungeFoamMaterial, createWaterfallTslMaterial } from '../island/waterfalls';

export interface VillageMeshHelpers {
  mulberry32: (seed: number) => () => number;
  sculptHandCraftedBox: (
    w: number,
    h: number,
    d: number,
    segX: number,
    segY: number,
    segZ: number,
    seed: number,
    amp?: number,
    ridgeSag?: number
  ) => THREE.BufferGeometry;
  createSubtleTintedMaterial: (
    materialId: BuildingMaterialId,
    seed: number,
    tintRange?: number
  ) => THREE.MeshStandardMaterial;
  createMossMaterial: (seed: number) => THREE.MeshStandardMaterial;
  addTerrainFoundationSkirt: (
    group: THREE.Group,
    width: number,
    depth: number,
    seed: number,
    skirtDepth?: number
  ) => void;
  addMossPillows: (
    group: THREE.Group,
    rand: () => number,
    mossMat: THREE.MeshStandardMaterial,
    count: number,
    placer: (idx: number) => [number, number, number, number, number, number]
  ) => void;
  registerGlowMesh: (mesh: THREE.Mesh, baseIntensity?: number) => void;
  configureTransparentGlassMesh: (mesh: THREE.Mesh, baseIntensity?: number) => void;
  buildFlowerBoxAssembly: (
    width: number,
    seed: number,
    boxMat: THREE.MeshStandardMaterial
  ) => THREE.Group;
}

function makePaintedCanvasTexture(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

const _cachedSignPlaqueMats = new Map<string, THREE.MeshStandardMaterial>();
let _cachedBrassMat: THREE.MeshStandardMaterial | null = null;
function getSharedBrassMat(): THREE.MeshStandardMaterial {
  if (!_cachedBrassMat) {
    _cachedBrassMat = new THREE.MeshStandardMaterial({
      color: '#D4A843',
      roughness: 0.34,
      metalness: 0.82,
    });
    _cachedBrassMat.userData.isSharedPooledMaterial = true;
  }
  return _cachedBrassMat;
}

/**
 * Builds modular medieval village architecture, varied windows, shutters,
 * rustic fences, bridges, river docks, shops, market carts, and embossed signs.
 * Returns `true` if `piece.pieceId` was handled, `false` otherwise.
 */
export function buildVillagePieceMesh(
  piece: PlayerBuiltPiece,
  group: THREE.Group,
  seed: number,
  rand: () => number,
  mat: THREE.MeshStandardMaterial,
  trimWoodMat: THREE.MeshStandardMaterial,
  ironMat: THREE.MeshStandardMaterial,
  mossMat: THREE.MeshStandardMaterial,
  stoneAccentMat: THREE.MeshStandardMaterial,
  glassMat: THREE.MeshStandardMaterial,
  winGlassMat: THREE.MeshStandardMaterial,
  alcoveBackMat: THREE.MeshStandardMaterial,
  h: VillageMeshHelpers
): boolean {
  const {
    sculptHandCraftedBox,
    createSubtleTintedMaterial,
    addTerrainFoundationSkirt,
    addMossPillows,
    registerGlowMesh,
    configureTransparentGlassMesh,
    buildFlowerBoxAssembly,
  } = h;

  const brassMat = getSharedBrassMat();
  const warmTimberMat = createSubtleTintedMaterial('timberPlank', seed + 17, 0.08);
  const weatheredOakMat = createSubtleTintedMaterial('weatheredSlats', seed + 23, 0.09);

  switch (piece.pieceId) {
    // ===================== ENHANCED MEDIEVAL WALLS =====================
    case 'crossbeamTimberWall': {
      const isPlaster = piece.material === 'wattlePlaster' || piece.material === 'agedWhitewash';
      const wallGeo = isPlaster
        ? sculptHandCraftedBox(2.0, 2.2, 0.38, 8, 7, 2, seed, 0.036)
        : createOrganicStoneBoxGeometry(2.0, 2.2, 0.4, 1, 1, 1, 0.28, seed, 0.036);
      const wall = new THREE.Mesh(wallGeo, mat);
      wall.position.y = 1.1;
      if (!isPlaster) wall.userData.noUvNormalize = true;
      group.add(wall);

      if (!piece.isUpperStory) {
        const plinth = new THREE.Mesh(
          createOrganicStoneBoxGeometry(2.06, 0.44, 0.48, 1, 1, 1, 0.32, seed + 5, 0.042),
          stoneAccentMat
        );
        plinth.position.y = 0.22;
        plinth.userData.noUvNormalize = true;
        group.add(plinth);
      } else {
        const bressummer = new THREE.Mesh(
          sculptHandCraftedBox(2.08, 0.18, 0.48, 6, 1, 2, seed + 9, 0.015),
          trimWoodMat
        );
        bressummer.position.y = 0.09;
        group.add(bressummer);
      }

      // Proud embossed heavy crossbeams + center vertical post + bold angled X/V braces!
      const beamDepth = 0.48;
      for (const px of [-0.94, 0, 0.94]) {
        const post = new THREE.Mesh(
          sculptHandCraftedBox(px === 0 ? 0.13 : 0.17, 2.22, beamDepth, 2, 6, 2, seed + px * 11, 0.014),
          trimWoodMat
        );
        post.position.set(px, 1.11, 0);
        group.add(post);
      }
      for (const ry of [0.46, 1.16, 2.12]) {
        const rail = new THREE.Mesh(
          sculptHandCraftedBox(2.08, ry > 2.0 ? 0.18 : 0.14, beamDepth + 0.02, 6, 2, 2, seed + ry * 19, 0.014, 0.012),
          trimWoodMat
        );
        rail.position.y = ry;
        group.add(rail);
      }
      // Signature angled medieval braces creating classic Tudor / storybook diamond & X ribs
      const bracePattern = seed % 2;
      for (const side of [-1, 1]) {
        const upperBrace = new THREE.Mesh(
          sculptHandCraftedBox(1.18, 0.115, beamDepth - 0.01, 4, 1, 1, seed + side * 7, 0.01),
          trimWoodMat
        );
        upperBrace.position.set(side * 0.46, 1.64, 0);
        upperBrace.rotation.z = bracePattern === 0 ? side * 0.78 : -side * 0.78;
        const lowerBrace = new THREE.Mesh(
          sculptHandCraftedBox(0.98, 0.105, beamDepth - 0.02, 4, 1, 1, seed + side * 13, 0.01),
          trimWoodMat
        );
        lowerBrace.position.set(side * 0.46, 0.8, 0);
        lowerBrace.rotation.z = -side * 0.64;
        group.add(upperBrace, lowerBrace);

        // Pegged oak corner tenon pins protruding slightly from beam joints
        const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, beamDepth + 0.05, 6), warmTimberMat);
        peg.rotation.x = Math.PI / 2;
        peg.position.set(side * 0.9, 2.08, 0);
        group.add(peg);
      }

      if (!piece.isUpperStory) {
        addTerrainFoundationSkirt(group, 1.98, 0.46, seed, 0.85);
      }
      return true;
    }

    case 'jettedUpperWall': {
      // Overhanging second-story medieval jetty facade stepped forward +0.24m on carved oak corbels
      const overhangZ = 0.16;
      const wall = new THREE.Mesh(
        sculptHandCraftedBox(2.04, 2.2, 0.42, 8, 7, 2, seed, 0.032),
        mat
      );
      wall.position.set(0, 1.1, overhangZ);
      group.add(wall);

      // Carved oak jetty bressummer beam & 3 heavy curved corbel brackets supporting the overhang
      const bressummer = new THREE.Mesh(
        sculptHandCraftedBox(2.12, 0.2, 0.56, 6, 2, 2, seed + 4, 0.015),
        trimWoodMat
      );
      bressummer.position.set(0, 0.08, overhangZ * 0.65);
      group.add(bressummer);
      for (const cx of [-0.76, 0, 0.76]) {
        const corbel = new THREE.Mesh(
          sculptHandCraftedBox(0.14, 0.34, 0.28, 2, 3, 2, seed + cx * 9, 0.014),
          trimWoodMat
        );
        corbel.position.set(cx, -0.14, overhangZ + 0.12);
        corbel.rotation.x = 0.32;
        group.add(corbel);
      }

      // Proud half-timber lattice on the jetted bay (sculpted hand-hewn beams)
      for (const px of [-0.96, 0, 0.96]) {
        const post = new THREE.Mesh(
          sculptHandCraftedBox(0.16, 2.22, 0.49, 2, 6, 2, seed + px * 17, 0.013),
          trimWoodMat
        );
        post.position.set(px, 1.1, overhangZ);
        group.add(post);
      }
      for (const ry of [1.05, 2.12]) {
        const beam = new THREE.Mesh(
          sculptHandCraftedBox(2.1, 0.15, 0.5, 6, 2, 2, seed + ry * 23, 0.013, 0.01),
          trimWoodMat
        );
        beam.position.set(0, ry, overhangZ);
        group.add(beam);
      }
      for (const side of [-1, 1]) {
        const diag = new THREE.Mesh(
          sculptHandCraftedBox(1.14, 0.1, 0.48, 4, 1, 1, seed + side * 31, 0.01),
          trimWoodMat
        );
        diag.position.set(side * 0.46, 1.58, overhangZ);
        diag.rotation.z = side * 0.72;
        group.add(diag);
      }
      return true;
    }

    case 'ashlarBankWall': {
      // Stately cut-stone wall with weathered stone blocks, corner quoins & carved lintel
      const wall = new THREE.Mesh(
        createOrganicStoneBoxGeometry(2.0, 2.25, 0.44, 2, 2, 1, 0.2, seed, 0.028),
        mat
      );
      wall.position.y = 1.125;
      wall.userData.noUvNormalize = true;
      group.add(wall);

      const plinth = new THREE.Mesh(
        createOrganicStoneBoxGeometry(2.1, 0.46, 0.52, 1, 1, 1, 0.24, seed + 11, 0.03),
        stoneAccentMat
      );
      plinth.position.y = 0.23;
      plinth.userData.noUvNormalize = true;
      const cornice = new THREE.Mesh(
        createOrganicStoneBoxGeometry(2.12, 0.22, 0.54, 1, 1, 1, 0.18, seed + 17, 0.025),
        stoneAccentMat
      );
      cornice.position.y = 2.18;
      cornice.userData.noUvNormalize = true;
      group.add(plinth, cornice);

      // Alternating corner quoins for fortified guild/bank richness
      for (let q = 0; q < 4; q++) {
        const qy = 0.62 + q * 0.42;
        const qw = q % 2 === 0 ? 0.34 : 0.24;
        for (const side of [-1, 1]) {
          const quoin = new THREE.Mesh(
            createOrganicStoneBoxGeometry(qw, 0.34, 0.5, 1, 1, 1, 0.2, seed + q * 7 + side, 0.02),
            stoneAccentMat
          );
          quoin.position.set(side * (1.0 - qw * 0.46), qy, 0);
          quoin.userData.noUvNormalize = true;
          group.add(quoin);
        }
      }
      if (!piece.isUpperStory) {
        addTerrainFoundationSkirt(group, 2.02, 0.5, seed, 0.85);
      }
      return true;
    }

    // ===================== REFINED WINDOWS =====================
    case 'pictureBayWindowWall': {
      // Large projecting storybook bay shop/parlor window with multi-pane diamond/grid mullions
      const lower = new THREE.Mesh(sculptHandCraftedBox(2.0, 0.72, 0.4, 6, 2, 2, seed, 0.024), mat);
      lower.position.y = 0.36;
      const pierL = new THREE.Mesh(sculptHandCraftedBox(0.28, 1.24, 0.4, 2, 4, 2, seed + 2, 0.018), mat);
      pierL.position.set(-0.86, 1.34, 0);
      const pierR = new THREE.Mesh(sculptHandCraftedBox(0.28, 1.24, 0.4, 2, 4, 2, seed + 3, 0.018), mat);
      pierR.position.set(0.86, 1.34, 0);
      const topBand = new THREE.Mesh(sculptHandCraftedBox(2.04, 0.28, 0.42, 6, 1, 2, seed + 4, 0.018), mat);
      topBand.position.y = 2.08;
      group.add(lower, pierL, pierR, topBand);

      // Stone base + projecting bay floor + sloped lead/shingle bay canopy
      const baseStone = new THREE.Mesh(
        createOrganicStoneBoxGeometry(2.04, 0.38, 0.46, 1, 1, 1, 0.28, seed + 8, 0.03),
        stoneAccentMat
      );
      baseStone.position.y = 0.19;
      baseStone.userData.noUvNormalize = true;
      const baySill = new THREE.Mesh(sculptHandCraftedBox(1.56, 0.14, 0.48, 5, 1, 2, seed + 9, 0.012), trimWoodMat);
      baySill.position.set(0, 0.68, 0.22);
      const canopyMat = createSubtleTintedMaterial('cedarShingle', seed + 21, 0.06);
      const bayCanopy = new THREE.Mesh(sculptHandCraftedBox(1.66, 0.16, 0.56, 5, 2, 2, seed + 12, 0.018), canopyMat);
      bayCanopy.position.set(0, 1.98, 0.24);
      bayCanopy.rotation.x = 0.32;
      group.add(baseStone, baySill, bayCanopy);

      // Projecting bow window glass (front + two angled side panes) & crisp dark timber mullions
      const glassFront = new THREE.Mesh(new THREE.BoxGeometry(1.16, 1.16, 0.04), winGlassMat);
      glassFront.position.set(0, 1.31, 0.38);
      configureTransparentGlassMesh(glassFront, 0.28);
      group.add(glassFront);

      for (const side of [-1, 1]) {
        const glassSide = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.16, 0.26), winGlassMat);
        glassSide.position.set(side * 0.65, 1.31, 0.26);
        glassSide.rotation.y = side * -0.52;
        configureTransparentGlassMesh(glassSide, 0.24);
        const cornerPost = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.24, 0.08), trimWoodMat);
        cornerPost.position.set(side * 0.58, 1.31, 0.38);
        group.add(glassSide, cornerPost);
      }
      for (const mx of [-0.28, 0, 0.28]) {
        const mV = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.18, 0.065), trimWoodMat);
        mV.position.set(mx, 1.31, 0.38);
        group.add(mV);
      }
      for (const my of [1.02, 1.32, 1.62]) {
        const mH = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.042, 0.065), trimWoodMat);
        mH.position.set(0, my, 0.38);
        group.add(mH);
      }
      // Interior backing glow box subtle tint + window ledge goods if flower box enabled
      if (piece.hasFlowerBox) {
        const fb = buildFlowerBoxAssembly(1.22, seed + 44, trimWoodMat);
        fb.position.set(0, 0.44, 0.42);
        group.add(fb);
      }
      if (!piece.isUpperStory) {
        addTerrainFoundationSkirt(group, 1.98, 0.46, seed, 0.85);
      }
      return true;
    }

    case 'roundWindowWall': {
      // Solid plaster/stone wall pierced by an arched/circular carved oculus window
      const lower = new THREE.Mesh(sculptHandCraftedBox(2.0, 0.84, 0.38, 6, 3, 2, seed, 0.025), mat);
      lower.position.y = 0.42;
      const upper = new THREE.Mesh(sculptHandCraftedBox(2.0, 0.42, 0.38, 6, 2, 2, seed + 1, 0.025), mat);
      upper.position.y = 1.94;
      const pierL = new THREE.Mesh(sculptHandCraftedBox(0.58, 0.9, 0.38, 3, 4, 2, seed + 2, 0.02), mat);
      pierL.position.set(-0.71, 1.29, 0);
      const pierR = new THREE.Mesh(sculptHandCraftedBox(0.58, 0.9, 0.38, 3, 4, 2, seed + 3, 0.02), mat);
      pierR.position.set(0.71, 1.29, 0);
      group.add(lower, upper, pierL, pierR);

      // Spandrel corner wedges making the center hole truly circular
      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          const cornerShape = new THREE.Shape();
          cornerShape.moveTo(sx * 0.44, sy * 0.44);
          cornerShape.lineTo(sx * 0.44, 0);
          const steps = 6;
          for (let k = 0; k <= steps; k++) {
            const ang =
              (sy > 0 ? 0 : Math.PI) +
              (sx > 0 ? (sy > 0 ? 0 : Math.PI) : sy > 0 ? Math.PI : 0);
            void ang;
            const aStart = sy > 0 ? (sx > 0 ? 0 : Math.PI * 0.5) : sx > 0 ? Math.PI * 1.5 : Math.PI;
            const theta = aStart + (k / steps) * (Math.PI * 0.5);
            cornerShape.lineTo(Math.cos(theta) * 0.42, Math.sin(theta) * 0.42);
          }
          cornerShape.closePath();
          const spGeo = new THREE.ExtrudeGeometry(cornerShape, { depth: 0.36, bevelEnabled: false });
          spGeo.translate(0, 1.28, -0.18);
          group.add(new THREE.Mesh(spGeo, mat));
        }
      }

      // Circular molded timber oculus frame, radial spoke mullions & clear glass
      const oculusRing = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.075, 8, 22), trimWoodMat);
      oculusRing.scale.set(1, 1, 2.2);
      oculusRing.position.set(0, 1.28, 0);
      const roundGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.39, 0.04, 18), winGlassMat);
      roundGlass.rotation.x = Math.PI / 2;
      roundGlass.position.set(0, 1.28, 0);
      configureTransparentGlassMesh(roundGlass, 0.24);
      const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.78, 0.12), trimWoodMat);
      crossV.position.set(0, 1.28, 0);
      const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.05, 0.12), trimWoodMat);
      crossH.position.set(0, 1.28, 0);
      const hub = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), ironMat);
      hub.position.set(0, 1.28, 0);
      group.add(oculusRing, roundGlass, crossV, crossH, hub);

      // Corner timber framing beams
      for (const px of [-0.94, 0.94]) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.15, 2.16, 0.44), trimWoodMat);
        p.position.set(px, 1.08, 0);
        group.add(p);
      }
      if (!piece.isUpperStory) {
        addTerrainFoundationSkirt(group, 1.98, 0.46, seed, 0.85);
      }
      return true;
    }

    case 'shutteredWindowWall': {
      // Cottage wall with twin interactive hinged oak shutters that swing open/closed on Use (E)!
      const lower = new THREE.Mesh(sculptHandCraftedBox(2.0, 0.82, 0.4, 6, 3, 2, seed, 0.025), mat);
      lower.position.y = 0.41;
      const upper = new THREE.Mesh(sculptHandCraftedBox(2.0, 0.34, 0.4, 6, 2, 2, seed + 1, 0.022), mat);
      upper.position.y = 1.98;
      const pierL = new THREE.Mesh(sculptHandCraftedBox(0.5, 1.02, 0.4, 3, 4, 2, seed + 2, 0.018), mat);
      pierL.position.set(-0.75, 1.31, 0);
      const pierR = new THREE.Mesh(sculptHandCraftedBox(0.5, 1.02, 0.4, 3, 4, 2, seed + 3, 0.018), mat);
      pierR.position.set(0.75, 1.31, 0);
      group.add(lower, upper, pierL, pierR);

      // Framing beams & transparent leaded glass panes
      const sill = new THREE.Mesh(sculptHandCraftedBox(1.24, 0.1, 0.54, 4, 1, 1, seed + 4, 0.012), trimWoodMat);
      sill.position.set(0, 0.82, 0.03);
      const lintel = new THREE.Mesh(sculptHandCraftedBox(1.3, 0.12, 0.5, 4, 1, 1, seed + 5, 0.012), trimWoodMat);
      lintel.position.set(0, 1.84, 0.02);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.94, 0.04), winGlassMat);
      glass.position.set(0, 1.33, 0);
      configureTransparentGlassMesh(glass, 0.24);
      const mulV = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.96, 0.1), trimWoodMat);
      mulV.position.set(0, 1.33, 0);
      const mulH = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.05, 0.1), trimWoodMat);
      mulH.position.set(0, 1.33, 0);
      group.add(sill, lintel, glass, mulV, mulH);

      // Hinged twin oak shutters (closed state = covering glass; open state = folded back +/-125 deg)
      const shutterPivotL = new THREE.Group();
      shutterPivotL.position.set(-0.5, 1.33, 0.23);
      const shutterPivotR = new THREE.Group();
      shutterPivotR.position.set(0.5, 1.33, 0.23);

      const buildShutterLeaf = (pivot: THREE.Group, dir: 1 | -1) => {
        const panel = new THREE.Mesh(
          sculptHandCraftedBox(0.46, 0.92, 0.055, 2, 4, 1, seed + dir * 21, 0.008),
          warmTimberMat
        );
        panel.position.set(dir * 0.24, 0, 0);
        pivot.add(panel);
        // Z-brace slats & iron strap hinges on each shutter
        const diag = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.065, 0.07), trimWoodMat);
        diag.position.set(dir * 0.24, 0, 0.01);
        diag.rotation.z = dir * 0.68;
        pivot.add(diag);
        for (const hy of [-0.3, 0.3]) {
          const strap = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 0.075), ironMat);
          strap.position.set(dir * 0.14, hy, 0.012);
          pivot.add(strap);
        }
      };
      buildShutterLeaf(shutterPivotL, 1);
      buildShutterLeaf(shutterPivotR, -1);

      // Default angle shows shutters partially swung open (~2.1 rad) when opened vs closed (0)
      group.add(shutterPivotL, shutterPivotR);
      const doorControl: DoorAnimationControl = {
        openMode: 'doubleSplit',
        pivotLeft: shutterPivotL,
        pivotRight: shutterPivotR,
        openProgress: 0,
        maxSwingRad: Math.PI * 0.78,
      };
      group.userData.doorControl = doorControl;
      group.userData.isWindowShutter = true;

      if (!piece.isUpperStory) {
        addTerrainFoundationSkirt(group, 1.98, 0.46, seed, 0.85);
      }
      return true;
    }

    // ===================== LARGE RUSTIC FENCES & STREETS =====================
    case 'rusticTimberFence':
    case 'rusticTimberGate': {
      const isGate = piece.pieceId === 'rusticTimberGate';
      const slope = THREE.MathUtils.clamp(piece.slopeRad ?? 0, -0.45, 0.45);
      const spanW = isGate ? 2.2 : 2.4;
      const halfW = spanW * 0.5;
      const postH = 1.42;

      for (let pi = 0; pi < 2; pi++) {
        const px = pi === 0 ? -halfW + 0.11 : halfW - 0.11;
        const pH = postH + (rand() - 0.5) * 0.1;
        const pY = Math.tan(slope) * px;
        const post = new THREE.Mesh(
          new THREE.CylinderGeometry(0.1, 0.13, pH, 7),
          createSubtleTintedMaterial(piece.material, seed + pi * 23, 0.09)
        );
        post.position.set(px, pH * 0.5 + pY - 0.06, (rand() - 0.5) * 0.02);
        post.rotation.z = (rand() - 0.5) * 0.04;
        const capRing = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.115, 0.08, 7), ironMat);
        capRing.position.set(px, pH + pY - 0.08, post.position.z);
        group.add(post, capRing);
      }

      const buildHeavyRails = (parent: THREE.Group, w: number, offsetX: number, sloped: boolean) => {
        for (const ry of [0.36, 0.78, 1.18]) {
          const rail = new THREE.Mesh(
            sculptHandCraftedBox(w, 0.11, 0.09, 6, 1, 1, seed + ry * 31, 0.015, 0.016),
            createSubtleTintedMaterial(piece.material, seed + ry * 17, 0.08)
          );
          rail.position.set(offsetX, ry + (sloped ? Math.tan(slope) * offsetX : 0), 0);
          if (sloped) rail.rotation.z = slope;
          parent.add(rail);
        }
        // Heavy rustic X-brace timbers
        for (const dir of [-1, 1]) {
          const diagLen = Math.hypot(w * 0.84, 0.82);
          const diag = new THREE.Mesh(
            sculptHandCraftedBox(diagLen, 0.09, 0.065, 4, 1, 1, seed + dir * 19, 0.012),
            trimWoodMat
          );
          diag.position.set(offsetX, 0.77 + (sloped ? Math.tan(slope) * offsetX : 0), 0.045 * dir);
          diag.rotation.z = dir * Math.atan2(0.82, w * 0.84) + (sloped ? slope : 0);
          parent.add(diag);
        }
      };

      if (isGate) {
        const clearW = spanW - 0.28;
        const pivot = new THREE.Group();
        pivot.position.set(-clearW * 0.5, 0, 0);
        buildHeavyRails(pivot, clearW - 0.06, clearW * 0.5, false);
        for (const hy of [0.38, 1.16]) {
          const strap = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.075, 0.12), ironMat);
          strap.position.set(0.2, hy, 0);
          pivot.add(strap);
        }
        const latch = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.018, 6, 12), ironMat);
        latch.position.set(clearW - 0.16, 0.94, 0.07);
        pivot.add(latch);
        group.add(pivot);
        group.userData.doorControl = {
          openMode: 'hingedSide',
          pivotLeft: pivot,
          openProgress: 0,
        } satisfies DoorAnimationControl;
      } else {
        buildHeavyRails(group, spanW - 0.2, 0, true);
      }
      return true;
    }

    case 'streetLampPost': {
      const plinth = new THREE.Mesh(
        createOrganicStoneBoxGeometry(0.46, 0.34, 0.46, 1, 1, 1, 0.28, seed, 0.025),
        stoneAccentMat
      );
      plinth.position.y = 0.17;
      plinth.userData.noUvNormalize = true;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.115, 2.55, 8), weatheredOakMat);
      post.position.y = 1.45;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.09, 0.62), ironMat);
      arm.position.set(0, 2.68, 0.24);
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.46), ironMat);
      brace.position.set(0, 2.46, 0.16);
      brace.rotation.x = -0.68;
      const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.1, 0.3, 6), glassMat);
      glass.position.set(0, 2.42, 0.48);
      glass.userData.noUvNormalize = true;
      glass.userData.isLanternSource = true;
      registerGlowMesh(glass, 2.1);
      const hood = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.14, 6), ironMat);
      hood.position.set(0, 2.63, 0.48);
      const halo = createStylizedLanternHaloMesh(0.58, true);
      halo.position.set(0, 2.42, 0.48);
      const lightPool = createSoftVolumetricLightPoolMesh(0.18, 1.32, 2.25, true);
      lightPool.position.set(0, 1.24, 0.48);
      group.add(plinth, post, arm, brace, glass, hood, halo, lightPool);
      return true;
    }

    case 'cobbleRoadPatch': {
      // Irregular worn river-cobble tile clusters so cobblestone footpaths look organic, not a flat slab
      const slab = new THREE.Mesh(
        createOrganicStoneBoxGeometry(2.34, 0.07, 2.34, 2, 1, 2, 0.18, seed, 0.025),
        mat
      );
      slab.position.y = 0.028;
      slab.userData.noUvNormalize = true;
      group.add(slab);
      for (let i = 0; i < 9; i++) {
        const rx = (rand() - 0.5) * 1.95;
        const rz = (rand() - 0.5) * 1.95;
        const cobble = new THREE.Mesh(
          new THREE.CylinderGeometry(0.2 + rand() * 0.16, 0.24 + rand() * 0.16, 0.06, 7),
          createSubtleTintedMaterial(piece.material, seed + i * 19, 0.09)
        );
        cobble.scale.set(1 + rand() * 0.4, 1, 0.8 + rand() * 0.4);
        cobble.position.set(rx, 0.036, rz);
        cobble.rotation.y = rand() * Math.PI;
        group.add(cobble);
      }
      addMossPillows(group, rand, mossMat, 3, () => [
        (rand() > 0.5 ? 1 : -1) * (0.95 + rand() * 0.2),
        0.04,
        (rand() - 0.5) * 1.9,
        0.7,
        0.24,
        0.7,
      ]);
      return true;
    }

    // ===================== TOWN LANDMARKS & INFRASTRUCTURE =====================
    case 'villageEntranceArch': {
      // Grand tall twin-post wooden archway spanning road with hanging welcome signboard + lanterns
      const postX = 2.45;
      for (const sx of [-postX, postX]) {
        const footing = new THREE.Mesh(
          createOrganicStoneBoxGeometry(0.68, 0.58, 0.68, 1, 1, 1, 0.28, seed + sx * 5, 0.04),
          stoneAccentMat
        );
        footing.position.set(sx, 0.29, 0);
        footing.userData.noUvNormalize = true;
        const post = new THREE.Mesh(
          sculptHandCraftedBox(0.32, 4.35, 0.32, 2, 8, 2, seed + sx * 13, 0.018),
          trimWoodMat
        );
        post.position.set(sx, 2.38, 0);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.35, 4), createSubtleTintedMaterial('cedarShingle', seed, 0.06));
        cap.rotation.y = Math.PI / 4;
        cap.position.set(sx, 4.68, 0);
        const knee = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.18, 0.22), trimWoodMat);
        knee.position.set(sx - Math.sign(sx) * 0.44, 3.22, 0);
        knee.rotation.z = Math.sign(sx) * 0.72;
        group.add(footing, post, cap, knee);

        // Side lanterns dangling from inner post brackets
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.07, 0.07), ironMat);
        arm.position.set(sx - Math.sign(sx) * 0.25, 2.68, 0.14);
        const lan = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.08, 0.24, 6), glassMat);
        lan.position.set(sx - Math.sign(sx) * 0.38, 2.45, 0.14);
        lan.userData.noUvNormalize = true;
        lan.userData.isLanternSource = true;
        registerGlowMesh(lan, 2.0);
        const lanCap = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.1, 6), ironMat);
        lanCap.position.set(sx - Math.sign(sx) * 0.38, 2.6, 0.14);
        const lanHalo = createStylizedLanternHaloMesh(0.48, true);
        lanHalo.position.set(sx - Math.sign(sx) * 0.38, 2.45, 0.14);
        group.add(arm, lan, lanCap, lanHalo);
      }

      // Main spanning header beam + shingled lintel cap + painted Welcome Banner
      const lintel = new THREE.Mesh(sculptHandCraftedBox(5.45, 0.3, 0.34, 8, 2, 2, seed + 41, 0.018, 0.03), trimWoodMat);
      lintel.position.set(0, 3.72, 0);
      const topRidge = new THREE.Mesh(sculptHandCraftedBox(5.68, 0.22, 0.72, 8, 2, 2, seed + 42, 0.02, 0.02), createSubtleTintedMaterial('cedarShingle', seed + 12, 0.05));
      topRidge.position.set(0, 4.02, 0);
      group.add(lintel, topRidge);

      const bannerTex = makePaintedCanvasTexture(512, 160, (ctx, w, h) => {
        ctx.fillStyle = '#5D3C24';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#D4A843';
        ctx.lineWidth = 8;
        ctx.strokeRect(8, 8, w - 16, h - 16);
        ctx.fillStyle = '#F6EBD8';
        ctx.font = 'bold 40px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('HANKLIN VILLAGE', w / 2, h * 0.43);
        ctx.fillStyle = '#E8C574';
        ctx.font = '600 22px Georgia, serif';
        ctx.fillText('MARKET & VILLAGE CROSSING', w / 2, h * 0.75);
      });
      const signFaceMat = new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.75, metalness: 0.05 });
      const signPivot = new THREE.Group();
      signPivot.position.set(0, 3.68, 0);
      signPivot.userData = {
        breezeSway: true,
        isHangingSign: true,
        swayAxis: 'x',
        swayPhase: seed * 0.23,
      };

      const bannerBoard = new THREE.Mesh(new THREE.BoxGeometry(3.55, 0.88, 0.12), signFaceMat);
      bannerBoard.position.set(0, -0.44, 0);
      bannerBoard.userData.noUvNormalize = true;
      const borderFrame = new THREE.Mesh(new THREE.BoxGeometry(3.68, 0.96, 0.07), ironMat);
      borderFrame.position.set(0, -0.44, 0);
      signPivot.add(borderFrame, bannerBoard);
      group.add(signPivot);
      addTerrainFoundationSkirt(group, 5.4, 0.7, seed, 0.65);
      return true;
    }

    case 'roofedNoticeBoard': {
      // Twin-post community board with posted parchment flyers, wax seals & miniature shingled gable roof
      for (const sx of [-0.82, 0.82]) {
        const post = new THREE.Mesh(sculptHandCraftedBox(0.14, 2.15, 0.14, 1, 5, 1, seed + sx * 7, 0.012), trimWoodMat);
        post.position.set(sx, 1.075, 0);
        const foot = new THREE.Mesh(createOrganicStoneBoxGeometry(0.28, 0.24, 0.28, 1, 1, 1, 0.24, seed + sx * 9, 0.02), stoneAccentMat);
        foot.position.set(sx, 0.12, 0);
        foot.userData.noUvNormalize = true;
        group.add(post, foot);
      }
      const board = new THREE.Mesh(sculptHandCraftedBox(1.52, 1.04, 0.1, 4, 3, 1, seed + 3, 0.01), warmTimberMat);
      board.position.set(0, 1.38, 0);
      const backing = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.9, 0.12), new THREE.MeshStandardMaterial({ color: '#8A6743', roughness: 0.95 }));
      backing.position.set(0, 1.38, 0);
      group.add(board, backing);

      // Pinned parchment notices & crimson wax seals
      const noteSpecs: [number, number, number, number, number][] = [
        [-0.42, 1.54, 0.34, 0.42, 0.08],
        [0.02, 1.48, 0.38, 0.46, -0.05],
        [0.44, 1.56, 0.3, 0.36, 0.12],
        [-0.36, 1.12, 0.32, 0.28, -0.09],
        [0.24, 1.1, 0.42, 0.28, 0.04],
      ];
      const paperColors = ['#F5ECD8', '#EFE2C4', '#FAF3E3'];
      const sealMat = new THREE.MeshStandardMaterial({ color: '#B91C1C', roughness: 0.45 });
      for (let i = 0; i < noteSpecs.length; i++) {
        const [nx, ny, nw, nh, rot] = noteSpecs[i];
        const note = new THREE.Mesh(
          new THREE.BoxGeometry(nw, nh, 0.018),
          new THREE.MeshStandardMaterial({ color: paperColors[i % paperColors.length], roughness: 0.88 })
        );
        note.position.set(nx, ny, 0.068);
        note.rotation.z = rot;
        const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.022, 8), sealMat);
        pin.rotation.x = Math.PI / 2;
        pin.position.set(nx, ny + nh * 0.34, 0.082);
        group.add(note, pin);
      }
      // Shingled mini gable roof protecting notices from rain
      const roofSlope = new THREE.BoxGeometry(1.12, 0.12, 0.72);
      const rL = new THREE.Mesh(roofSlope, mat);
      rL.position.set(-0.48, 2.2, 0);
      rL.rotation.z = 0.48;
      const rR = new THREE.Mesh(roofSlope, mat);
      rR.position.set(0.48, 2.2, 0);
      rR.rotation.z = -0.48;
      const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.74, 8), mat);
      ridge.rotation.x = Math.PI / 2;
      ridge.position.set(0, 2.42, 0);
      group.add(rL, rR, ridge);
      return true;
    }

    case 'townSquareFountain': {
      // Carved octagonal stepped fountain basin with animated sparkling water jets
      const baseStep = new THREE.Mesh(new THREE.CylinderGeometry(1.92, 2.04, 0.24, 8), stoneAccentMat);
      baseStep.position.y = 0.12;
      const basinWall = new THREE.Mesh(new THREE.CylinderGeometry(1.68, 1.78, 0.66, 8), mat);
      basinWall.position.y = 0.54;
      const copingRim = new THREE.Mesh(new THREE.TorusGeometry(1.56, 0.16, 7, 8), stoneAccentMat);
      copingRim.rotation.x = Math.PI / 2;
      copingRim.rotation.z = Math.PI / 8;
      copingRim.position.y = 0.88;
      const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.44, 1.24, 8), mat);
      pedestal.position.y = 1.18;
      const upperBowl = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.36, 0.36, 12), stoneAccentMat);
      upperBowl.position.y = 1.66;
      const finialSpout = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.18, 0.56, 8), mat);
      finialSpout.position.y = 2.06;

      // Breath of the Wild stylized rippling caustic basin water, curved parabolic streams & frothy splash crowns
      const waterAssembly = buildStylizedFountainWaterAssembly();
      group.userData.fountainStream = waterAssembly;

      group.add(baseStep, basinWall, copingRim, pedestal, upperBowl, finialSpout, waterAssembly);
      addMossPillows(group, rand, mossMat, 5, (i) => {
        const a = (i / 5) * Math.PI * 2;
        return [Math.cos(a) * 1.78, 0.24, Math.sin(a) * 1.78, 0.75, 0.35, 0.75];
      });
      return true;
    }

    case 'greatVillageOak': {
      // Monumental town square centerpiece oak with aged bumpy craggy-furrow bark,
      // twisted S-curved gnarled trunk, snaking surface roots, and wide crooked boughs
      const barkTex = getProceduralBarkTextures('craggyRidge', '#5A412E', 0.84, 1.35);
      const barkMat = adaptMaterialForVisualStyle(
        new THREE.MeshStandardMaterial({
          color: '#FFFFFF',
          map: barkTex.map,
          normalMap: barkTex.normalMap,
          normalScale: new THREE.Vector2(1.48, 1.48),
          bumpMap: barkTex.bumpMap,
          bumpScale: 0.095,
          roughness: 0.91,
          metalness: 0.02,
        }),
        'softFantasy',
        { rimStrengthScale: 0.52, shadowLiftScale: 0.65 }
      );

      // 1. Tall, crooked, S-curving gnarled trunk with fluted buttress base & helical bark torsion
      const trunkCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.0, -0.18, 0.0),
        new THREE.Vector3(0.18, 1.05, -0.12),
        new THREE.Vector3(-0.24, 2.25, 0.19),
        new THREE.Vector3(0.21, 3.45, 0.14),
        new THREE.Vector3(-0.14, 4.45, -0.18),
        new THREE.Vector3(0.06, 5.25, 0.05),
      ]);
      const trunkGeo = buildTaperedCurveTube({
        curve: trunkCurve,
        tubularSegs: 24,
        radialSegs: 16,
        rStart: 1.08,
        rEnd: 0.56,
        uvScaleU: 3,
        uvScaleV: 0.52,
        capEnd: true,
        radiusMod: (t, angle) => {
          // Deep 6-flute buttress root flare near ground + helical twist ridges + aged burls
          const baseButtress = Math.pow(Math.max(0, 1 - t * 1.65), 2.1) * Math.cos(angle * 6 + t * 2.4) * 0.24;
          const helicalTwist = Math.sin(angle * 3 - t * 7.2 + seed * 0.3) * 0.11;
          const gnarlBurls =
            Math.sin(t * 15.0 + angle * 2.0 + seed) * 0.085 +
            Math.cos(t * 9.5 - angle * 3.0) * 0.065;
          return 1.0 + baseButtress + helicalTwist + gnarlBurls;
        },
      });
      const trunkMesh = new THREE.Mesh(trunkGeo, barkMat);
      trunkMesh.userData.noUvNormalize = true;
      group.add(trunkMesh);

      // Prominent gnarled bark burls / knotty calluses along the ancient trunk
      const burlSpecs: [number, number, number, number, number][] = [
        [0.64, 1.75, 0.22, 0.32, 0.24],
        [-0.68, 2.65, 0.31, 0.29, 0.22],
        [0.42, 3.55, -0.45, 0.27, 0.21],
      ];
      for (let bi = 0; bi < burlSpecs.length; bi++) {
        const [bx, by, bz, br, bh] = burlSpecs[bi];
        const burlCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(bx * 0.55, by - bh * 0.4, bz * 0.55),
          new THREE.Vector3(bx * 1.12, by, bz * 1.12),
          new THREE.Vector3(bx * 0.65, by + bh * 0.45, bz * 0.65),
        ]);
        const burlGeo = buildTaperedCurveTube({
          curve: burlCurve,
          tubularSegs: 7,
          radialSegs: 9,
          rStart: br * 0.72,
          rEnd: br * 0.48,
          uvScaleU: 1,
          uvScaleV: 0.6,
          radiusMod: (t, angle) =>
            (0.65 + Math.sin(t * Math.PI) * 0.65) * (1 + Math.sin(angle * 3 + bi) * 0.14),
        });
        const burlMesh = new THREE.Mesh(burlGeo, barkMat);
        burlMesh.userData.noUvNormalize = true;
        group.add(burlMesh);
      }

      // 2. Six snaking, gnarled buttress roots emerging from the trunk and gripping into the ground
      for (let r = 0; r < 6; r++) {
        const baseA = (r / 6) * Math.PI * 2 + 0.22 + Math.sin(r * 2.1 + seed) * 0.16;
        const twistA1 = baseA + (r % 2 === 0 ? 0.22 : -0.2);
        const twistA2 = baseA + (r % 2 === 0 ? -0.14 : 0.24);
        const reach = 2.05 + (r % 3) * 0.28;

        const rootCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(Math.cos(baseA) * 0.48, 1.25, Math.sin(baseA) * 0.48),
          new THREE.Vector3(Math.cos(baseA) * 0.88, 0.62, Math.sin(baseA) * 0.88),
          new THREE.Vector3(Math.cos(twistA1) * (reach * 0.66), 0.34, Math.sin(twistA1) * (reach * 0.66)),
          new THREE.Vector3(Math.cos(twistA2) * (reach * 0.92), 0.12, Math.sin(twistA2) * (reach * 0.92)),
          new THREE.Vector3(Math.cos(twistA2 + 0.12) * (reach * 1.08), -0.16, Math.sin(twistA2 + 0.12) * (reach * 1.08)),
        ]);
        const rootGeo = buildTaperedCurveTube({
          curve: rootCurve,
          tubularSegs: 14,
          radialSegs: 9,
          rStart: 0.38,
          rEnd: 0.08,
          uvScaleU: 1,
          uvScaleV: 0.65,
          radiusMod: (t, angle) =>
            1.0 +
            Math.sin(t * 11.0 + r * 1.7) * 0.16 +
            Math.cos(angle * 2 + t * 6.0) * 0.14,
        });
        const rootMesh = new THREE.Mesh(rootGeo, barkMat);
        rootMesh.userData.noUvNormalize = true;
        group.add(rootMesh);
      }

      // 3. Seven wide-reaching, twisted primary boughs + crooked secondary fork branches & canopy clusters
      const canopyPalette = ['#3B6E2E', '#4A7F37', '#2E5926', '#5E9141'];
      const swayGrp = new THREE.Group();
      swayGrp.userData.breezeSway = true;
      swayGrp.userData.swayPhase = seed * 0.1;
      const oakLeafTex = getProceduralCanopyBaseTextures('noise', 0.56, 1.35);

      const makeCanopyLobe = (
        lx: number,
        ly: number,
        lz: number,
        rad: number,
        colorIdx: number,
        lobeSeed: number,
        flatY = 0.8
      ) => {
        const clusterMat = adaptMaterialForVisualStyle(
          new THREE.MeshStandardMaterial({
            color: canopyPalette[colorIdx % canopyPalette.length],
            map: oakLeafTex.map,
            normalMap: oakLeafTex.normalMap,
            normalScale: new THREE.Vector2(0.76, 0.76),
            roughness: 0.88,
          }),
          'softFantasy',
          { isFoliage: true, rimStrengthScale: 0.85, shadowLiftScale: 0.85 }
        );
        const cluster = new THREE.Mesh(
          createSculptedCanopyLobeGeometry(rad, 1.15, flatY, 1.1, lobeSeed, 14, 10, 2.3, 1.75, 1.18),
          clusterMat
        );
        cluster.position.set(lx, ly, lz);
        cluster.userData.noUvNormalize = true;
        swayGrp.add(cluster);
      };

      // Primary gnarled limb definitions: [startY, endX, endY, endZ, lobeRadius, hasLantern]
      const boughSpecs: [number, number, number, number, number, boolean][] = [
        [4.55, 2.55, 5.75, 1.35, 1.95, true],
        [4.45, -2.65, 5.65, 1.15, 1.92, true],
        [4.65, 0.45, 5.85, -2.75, 1.88, true],
        [4.5, 2.15, 5.95, -1.95, 1.82, false],
        [4.7, -2.1, 6.05, -1.85, 1.78, false],
        [4.8, -0.35, 6.1, 2.75, 1.85, false],
        [5.05, 0.25, 7.15, -0.2, 2.25, false],
      ];

      const lanternHangPoints: THREE.Vector3[] = [];

      for (let b = 0; b < boughSpecs.length; b++) {
        const [sy, ex, ey, ez, rad, hangLantern] = boughSpecs[b];
        const horizLen = Math.hypot(ex, ez) || 0.01;
        const dirX = ex / horizLen;
        const dirZ = ez / horizLen;
        const perpX = -dirZ;
        const perpZ = dirX;
        const twistSign = b % 2 === 0 ? 1 : -1;

        // Multi-bend gnarled bough curve with dip, elbow crook, and lateral S-curve
        const p0 = new THREE.Vector3(dirX * 0.22, sy, dirZ * 0.22);
        const p1 = new THREE.Vector3(
          ex * 0.34 + perpX * (0.42 * twistSign),
          sy + (ey - sy) * 0.28 - 0.18,
          ez * 0.34 + perpZ * (0.42 * twistSign)
        );
        const p2 = new THREE.Vector3(
          ex * 0.68 - perpX * (0.36 * twistSign),
          sy + (ey - sy) * 0.58 + 0.22,
          ez * 0.68 - perpZ * (0.36 * twistSign)
        );
        const p3 = new THREE.Vector3(ex, ey, ez);

        const boughCurve = new THREE.CatmullRomCurve3([p0, p1, p2, p3]);
        const boughGeo = buildTaperedCurveTube({
          curve: boughCurve,
          tubularSegs: 16,
          radialSegs: 10,
          rStart: b === 6 ? 0.42 : 0.36,
          rEnd: 0.13,
          uvScaleU: 2,
          uvScaleV: 0.62,
          radiusMod: (t, angle) =>
            1.0 +
            Math.sin(t * 12.0 + b * 2.1) * 0.15 +
            Math.cos(angle * 3 - t * 8.0) * 0.11,
        });
        const boughMesh = new THREE.Mesh(boughGeo, barkMat);
        boughMesh.userData.noUvNormalize = true;
        group.add(boughMesh);

        if (hangLantern) {
          // Hang lantern directly from the underside of the gnarled bough around t = 0.66
          const attachPt = boughCurve.getPointAt(0.66);
          lanternHangPoints.push(attachPt);
        }

        // Secondary twisted fork branch splitting off from the bough elbow (t = 0.54)
        const forkOrigin = boughCurve.getPointAt(0.54);
        const forkSide = twistSign * 0.95;
        const fx = ex * 0.92 + perpX * forkSide * 1.15;
        const fy = ey + 0.52 + (b % 3) * 0.18;
        const fz = ez * 0.92 + perpZ * forkSide * 1.15;
        const forkMid = new THREE.Vector3(
          (forkOrigin.x + fx) * 0.5 + perpX * forkSide * 0.35,
          forkOrigin.y + 0.18,
          (forkOrigin.z + fz) * 0.5 + perpZ * forkSide * 0.35
        );
        const forkCurve = new THREE.CatmullRomCurve3([
          forkOrigin,
          forkMid,
          new THREE.Vector3(fx, fy, fz),
        ]);
        const forkGeo = buildTaperedCurveTube({
          curve: forkCurve,
          tubularSegs: 10,
          radialSegs: 8,
          rStart: 0.21,
          rEnd: 0.08,
          uvScaleU: 1,
          uvScaleV: 0.68,
          radiusMod: (t, angle) => 1.0 + Math.sin(t * 9.0 + angle * 2) * 0.14,
        });
        const forkMesh = new THREE.Mesh(forkGeo, barkMat);
        forkMesh.userData.noUvNormalize = true;
        group.add(forkMesh);

        // Exposed gnarled lower twig / sub-branch below bough for extra old-growth silhouette detail
        if (b < 5) {
          const twigStart = boughCurve.getPointAt(0.42);
          const tx = twigStart.x + dirX * 0.85 - perpX * twistSign * 0.55;
          const ty = twigStart.y - 0.32;
          const tz = twigStart.z + dirZ * 0.85 - perpZ * twistSign * 0.55;
          const twigCurve = new THREE.CatmullRomCurve3([
            twigStart,
            new THREE.Vector3(
              (twigStart.x + tx) * 0.5,
              twigStart.y - 0.24,
              (twigStart.z + tz) * 0.5
            ),
            new THREE.Vector3(tx, ty, tz),
          ]);
          const twigGeo = buildTaperedCurveTube({
            curve: twigCurve,
            tubularSegs: 8,
            radialSegs: 7,
            rStart: 0.13,
            rEnd: 0.035,
            uvScaleU: 1,
            uvScaleV: 0.7,
            radiusMod: (t) => 1.0 + Math.sin(t * 8.0 + b) * 0.14,
          });
          const twigMesh = new THREE.Mesh(twigGeo, barkMat);
          twigMesh.userData.noUvNormalize = true;
          group.add(twigMesh);
        }

        // Main bough canopy cluster + secondary fork canopy cluster
        makeCanopyLobe(ex, ey + 0.42, ez, rad, b, seed + b * 3.17, 0.78);
        makeCanopyLobe(fx, fy + 0.35, fz, rad * 0.78, b + 1, seed + b * 5.41 + 11, 0.8);
      }

      // Upper central dome & crown peak clusters tying the wide spreading boughs together
      makeCanopyLobe(0.15, 6.65, 0.1, 2.55, 0, seed + 41.3, 0.76);
      makeCanopyLobe(-0.85, 7.35, 0.65, 1.85, 2, seed + 53.7, 0.82);
      makeCanopyLobe(0.75, 7.45, -0.6, 1.8, 3, seed + 67.9, 0.82);
      makeCanopyLobe(0.0, 8.05, 0.05, 1.68, 1, seed + 79.1, 0.84);

      group.add(swayGrp);

      // 4. Hanging village oak lanterns dangling naturally from the crooked outer boughs
      for (let li = 0; li < lanternHangPoints.length; li++) {
        const pt = lanternHangPoints[li];
        const cordLen = 0.74;
        const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, cordLen, 5), ironMat);
        cord.position.set(pt.x, pt.y - cordLen * 0.5, pt.z);
        const lanY = pt.y - cordLen - 0.11;
        const lanCap = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.09, 6), ironMat);
        lanCap.position.set(pt.x, lanY + 0.14, pt.z);
        const lan = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.24, 6), glassMat);
        lan.position.set(pt.x, lanY, pt.z);
        lan.userData.noUvNormalize = true;
        lan.userData.isLanternSource = true;
        registerGlowMesh(lan, 1.9);
        const lanHalo = createStylizedLanternHaloMesh(0.46, true);
        lanHalo.position.set(pt.x, lanY, pt.z);
        group.add(cord, lanCap, lan, lanHalo);
      }
      return true;
    }

    case 'coveredWoodBridge': {
      // Walkable 15.6m covered wooden truss bridge spanning IslandRiver cleanly
      const bridgeW = THREE.MathUtils.clamp(piece.customDimensions?.width ?? 4.2, 2.8, 7.0);
      const bridgeL = THREE.MathUtils.clamp(piece.customDimensions?.length ?? 15.6, 6.0, 24.0);
      const halfW = bridgeW * 0.5;
      const halfL = bridgeL * 0.5;
      const postX = halfW - 0.22;

      // Arched plank deck slabs (walkable!) + stone abutments at both ends
      const segs = 12;
      const segLen = bridgeL / segs;
      for (let i = 0; i < segs; i++) {
        const zMid = -halfL + (i + 0.5) * segLen;
        const tNorm = zMid / halfL;
        const camberY = Math.cos(tNorm * Math.PI * 0.5) * 0.44;
        const plank = new THREE.Mesh(
          sculptHandCraftedBox(bridgeW - 0.14, 0.2, segLen + 0.04, 5, 1, 2, seed + i * 7, 0.012),
          warmTimberMat
        );
        plank.position.set(0, 0.24 + camberY, zMid);
        plank.rotation.x = Math.sin(tNorm * Math.PI * 0.5) * 0.065;
        group.add(plank);
      }
      for (const ez of [-halfL - 0.35, halfL + 0.35]) {
        const abutment = new THREE.Mesh(
          createOrganicStoneBoxGeometry(bridgeW + 0.35, 2.6, 1.5, 2, 1, 1, 0.28, seed + ez * 3, 0.04),
          stoneAccentMat
        );
        abutment.position.set(0, -1.02, ez);
        abutment.userData.noUvNormalize = true;
        group.add(abutment);
      }

      // River pilings beneath the span
      for (const pz of [-halfL * 0.52, halfL * 0.52]) {
        for (const px of [-postX, postX]) {
          const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 3.4, 8), weatheredOakMat);
          piling.position.set(px, -1.25, pz);
          group.add(piling);
        }
      }

      // Covered bridge timber lattice trusses, waist-high knee boarding & peaked roof overhang
      const trussBays = 5;
      for (let b = 0; b <= trussBays; b++) {
        const bz = -halfL + (b / trussBays) * bridgeL;
        const camberY = Math.cos((bz / halfL) * Math.PI * 0.5) * 0.44;
        for (const sx of [-postX, postX]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.55, 0.2), trimWoodMat);
          post.position.set(sx, 1.52 + camberY * 0.5, bz);
          group.add(post);
        }
        // Overhead collar beam every bay
        const tieBeam = new THREE.Mesh(new THREE.BoxGeometry(bridgeW + 0.06, 0.16, 0.16), trimWoodMat);
        tieBeam.position.set(0, 2.75 + camberY * 0.5, bz);
        group.add(tieBeam);
      }
      for (const sx of [-postX, postX]) {
        const kneeWall = new THREE.Mesh(sculptHandCraftedBox(0.14, 0.88, bridgeL, 1, 2, 12, seed + sx * 9, 0.014, 0.02), weatheredOakMat);
        kneeWall.position.set(sx, 0.88, 0);
        const topPlate = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, bridgeL + 0.3), trimWoodMat);
        topPlate.position.set(sx, 2.78, 0);
        group.add(kneeWall, topPlate);
      }

      // Shingled bridge roof & ridge beam
      const rHalfW = halfW + 0.36;
      const rRise = 1.28;
      const rSlopeLen = Math.hypot(rHalfW, rRise) + 0.15;
      const rPitch = Math.atan2(rRise, rHalfW);
      const roofSlopeGeo = sculptHandCraftedBox(rSlopeLen, 0.16, bridgeL + 0.65, 6, 2, 14, seed + 51, 0.02, 0.04);
      const rL = new THREE.Mesh(roofSlopeGeo, mat);
      rL.position.set(-rHalfW * 0.5, 2.8 + rRise * 0.5, 0);
      rL.rotation.z = rPitch;
      const rR = new THREE.Mesh(roofSlopeGeo, mat);
      rR.position.set(rHalfW * 0.5, 2.8 + rRise * 0.5, 0);
      rR.rotation.z = -rPitch;
      const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, bridgeL + 0.72, 8).rotateX(Math.PI / 2), mat);
      ridge.position.set(0, 2.82 + rRise, 0);
      group.add(rL, rR, ridge);

      // Warm hanging bridge portal & interior lanterns
      for (const lz of [-halfL + 0.5, 0, halfL - 0.5]) {
        const lan = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.24, 6), glassMat);
        lan.position.set(0, 2.52, lz);
        lan.userData.noUvNormalize = true;
        lan.userData.isLanternSource = true;
        registerGlowMesh(lan, 2.0);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.1, 6), ironMat);
        cap.position.set(0, 2.66, lz);
        const lanHalo = createStylizedLanternHaloMesh(0.48, true);
        lanHalo.position.set(0, 2.52, lz);
        group.add(lan, cap, lanHalo);
      }
      return true;
    }

    case 'ropeSlatBridge': {
      // Catenary rope-and-slat suspension bridge for spanning elevated peaks, gorges, or rivers
      const bridgeW = THREE.MathUtils.clamp(piece.customDimensions?.width ?? 2.6, 1.8, 5.2);
      const bridgeL = THREE.MathUtils.clamp(piece.customDimensions?.length ?? 14.0, 5.0, 40.0);
      const halfW = bridgeW * 0.5;
      const halfL = bridgeL * 0.5;
      const postX = halfW - 0.14;
      const sag = Math.min(1.85, Math.max(0.32, bridgeL * 0.055));

      const hempRopeMat = new THREE.MeshStandardMaterial({
        color: '#a88c62',
        roughness: 0.92,
        metalness: 0.02,
      });

      // Heavy timber anchor posts at both ends (sunk deep so they seat cleanly into peaks/banks)
      for (const ez of [-halfL, halfL]) {
        for (const sx of [-postX, postX]) {
          const post = new THREE.Mesh(
            new THREE.CylinderGeometry(0.14, 0.17, 3.4, 8),
            weatheredOakMat
          );
          post.position.set(sx, 0.05, ez);
          post.rotation.z = sx < 0 ? 0.04 : -0.04;
          group.add(post);

          // Lashed rope collar near top of post
          const wrap = new THREE.Mesh(
            new THREE.CylinderGeometry(0.175, 0.175, 0.22, 10),
            hempRopeMat
          );
          wrap.position.set(sx, 1.38, ez);
          group.add(wrap);

          // Guy-line stake anchored behind the post
          const stakeZ = ez + (ez < 0 ? -1.15 : 1.15);
          const stake = new THREE.Mesh(
            new THREE.CylinderGeometry(0.08, 0.1, 0.85, 6),
            trimWoodMat
          );
          stake.position.set(sx, -0.08, stakeZ);
          stake.rotation.x = ez < 0 ? -0.32 : 0.32;
          group.add(stake);

          const guyCurve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(sx, 1.38, ez),
            new THREE.Vector3(sx, 0.12, stakeZ),
          ]);
          const guyRope = new THREE.Mesh(
            new THREE.TubeGeometry(guyCurve, 4, 0.04, 6, false),
            hempRopeMat
          );
          group.add(guyRope);
        }
        // Threshold sill beam at each bridge entrance
        const sill = new THREE.Mesh(
          sculptHandCraftedBox(bridgeW + 0.25, 0.24, 0.38, 4, 1, 1, seed + ez * 5, 0.015),
          trimWoodMat
        );
        sill.position.set(0, 0.12, ez);
        group.add(sill);
      }

      // Wooden cross-slats following the catenary sag curve
      const slatPitch = 0.48;
      const slatCount = Math.max(8, Math.floor((bridgeL - 0.5) / slatPitch));
      for (let i = 0; i < slatCount; i++) {
        const u = (i + 0.5) / slatCount;
        const zPos = -halfL + 0.25 + u * (bridgeL - 0.5);
        const tNorm = zPos / halfL; // -1..1
        const sagY = -sag * (1 - tNorm * tNorm);
        const slope = (2 * sag * tNorm) / Math.max(0.5, halfL);
        const jitter = ((Math.sin(seed * 13.7 + i * 7.3) + 1) * 0.5 - 0.5) * 0.04;
        const slatW = bridgeW - 0.22 + jitter * 1.4;
        const slat = new THREE.Mesh(
          sculptHandCraftedBox(slatW, 0.11, 0.34, 4, 1, 1, seed + i * 11, 0.012),
          mat
        );
        slat.position.set(jitter * 0.4, 0.2 + sagY, zPos);
        slat.rotation.x = -Math.atan(slope);
        slat.rotation.y = jitter * 0.45;
        group.add(slat);
      }

      // Twin lower deck ropes & twin upper handrail ropes
      const ropeSamples = Math.max(10, Math.round(bridgeL * 1.2));
      for (const sx of [-postX, postX]) {
        const handPts: THREE.Vector3[] = [];
        const deckPts: THREE.Vector3[] = [];
        for (let k = 0; k <= ropeSamples; k++) {
          const tNorm = -1 + (2 * k) / ropeSamples;
          const zPos = tNorm * halfL;
          const sagY = -sag * (1 - tNorm * tNorm);
          handPts.push(new THREE.Vector3(sx, 1.38 + sagY * 0.92, zPos));
          deckPts.push(new THREE.Vector3(sx * 0.88, 0.14 + sagY, zPos));
        }
        const handRope = new THREE.Mesh(
          new THREE.TubeGeometry(new THREE.CatmullRomCurve3(handPts), ropeSamples * 2, 0.055, 7, false),
          hempRopeMat
        );
        const deckRope = new THREE.Mesh(
          new THREE.TubeGeometry(new THREE.CatmullRomCurve3(deckPts), ropeSamples * 2, 0.05, 7, false),
          hempRopeMat
        );
        group.add(handRope, deckRope);

        // Vertical suspender cords connecting handrail rope to deck edge
        const suspCount = Math.max(4, Math.floor(bridgeL / 1.45));
        for (let sIdx = 1; sIdx < suspCount; sIdx++) {
          const tNorm = -1 + (2 * sIdx) / suspCount;
          const zPos = tNorm * halfL;
          const sagY = -sag * (1 - tNorm * tNorm);
          const yBot = 0.18 + sagY;
          const yTop = 1.38 + sagY * 0.92;
          const cordLen = Math.max(0.25, yTop - yBot);
          const cord = new THREE.Mesh(
            new THREE.CylinderGeometry(0.024, 0.024, cordLen, 5),
            hempRopeMat
          );
          cord.position.set(sx, (yBot + yTop) * 0.5, zPos);
          group.add(cord);
        }
      }
      return true;
    }

    case 'stoneArchBridge': {
      // Classic arched masonry bridge with cobbled deck, stone parapets & end bollards
      const bridgeW = THREE.MathUtils.clamp(piece.customDimensions?.width ?? 4.0, 2.4, 7.2);
      const bridgeL = THREE.MathUtils.clamp(piece.customDimensions?.length ?? 13.5, 6.0, 28.0);
      const halfW = bridgeW * 0.5;
      const halfL = bridgeL * 0.5;
      const archRise = Math.min(1.05, Math.max(0.45, bridgeL * 0.052));

      // Arched stone deck segments
      const segs = 12;
      const segLen = bridgeL / segs;
      for (let i = 0; i < segs; i++) {
        const zMid = -halfL + (i + 0.5) * segLen;
        const tNorm = zMid / halfL;
        const camberY = Math.cos(tNorm * Math.PI * 0.5) * archRise;
        const deckSlab = new THREE.Mesh(
          createOrganicStoneBoxGeometry(bridgeW, 0.38, segLen + 0.08, 2, 1, 1, 0.14, seed + i * 9, 0.02),
          mat
        );
        deckSlab.position.set(0, 0.22 + camberY, zMid);
        deckSlab.rotation.x = Math.sin(tNorm * Math.PI * 0.5) * (archRise / Math.max(2.5, halfL)) * 1.1;
        deckSlab.userData.noUvNormalize = true;
        group.add(deckSlab);

        // Low stone parapet walls along both sides
        for (const sx of [-halfW + 0.24, halfW - 0.24]) {
          const parapet = new THREE.Mesh(
            createOrganicStoneBoxGeometry(0.42, 0.82, segLen + 0.06, 1, 1, 1, 0.12, seed + i * 17 + sx * 3, 0.02),
            mat
          );
          parapet.position.set(sx, 0.72 + camberY, zMid);
          parapet.rotation.x = deckSlab.rotation.x;
          parapet.userData.noUvNormalize = true;
          group.add(parapet);
        }
      }

      // Heavy stone abutments at both ends + 4 corner bollards
      for (const ez of [-halfL - 0.25, halfL + 0.25]) {
        const abutment = new THREE.Mesh(
          createOrganicStoneBoxGeometry(bridgeW + 0.4, 2.8, 1.7, 2, 1, 1, 0.24, seed + ez * 4, 0.03),
          stoneAccentMat
        );
        abutment.position.set(0, -1.12, ez);
        abutment.userData.noUvNormalize = true;
        group.add(abutment);

        for (const sx of [-halfW + 0.24, halfW - 0.24]) {
          const bollard = new THREE.Mesh(
            createOrganicStoneBoxGeometry(0.56, 1.15, 0.56, 1, 1, 1, 0.15, seed + sx * 7 + ez, 0.02),
            stoneAccentMat
          );
          bollard.position.set(sx, 0.78, ez * 0.94);
          bollard.userData.noUvNormalize = true;
          group.add(bollard);
        }
      }

      // River piers supporting the arch
      for (const pz of [-halfL * 0.58, halfL * 0.58]) {
        const pier = new THREE.Mesh(
          createOrganicStoneBoxGeometry(bridgeW + 0.18, 2.9, 1.15, 2, 1, 1, 0.2, seed + pz * 5, 0.03),
          stoneAccentMat
        );
        pier.position.set(0, -1.25, pz);
        pier.userData.noUvNormalize = true;
        group.add(pier);
      }
      return true;
    }

    case 'timberFootbridge': {
      // Open-air cambered wooden footbridge with plank deck, heavy stringers & post-and-rail fencing
      const bridgeW = THREE.MathUtils.clamp(piece.customDimensions?.width ?? 3.4, 2.0, 6.2);
      const bridgeL = THREE.MathUtils.clamp(piece.customDimensions?.length ?? 12.0, 5.0, 26.0);
      const halfW = bridgeW * 0.5;
      const halfL = bridgeL * 0.5;
      const postX = halfW - 0.16;
      const camberPeak = 0.36;

      // Plank deck slabs
      const segs = Math.max(8, Math.round(bridgeL * 1.1));
      const segLen = bridgeL / segs;
      for (let i = 0; i < segs; i++) {
        const zMid = -halfL + (i + 0.5) * segLen;
        const tNorm = zMid / halfL;
        const camberY = Math.cos(tNorm * Math.PI * 0.5) * camberPeak;
        const plank = new THREE.Mesh(
          sculptHandCraftedBox(bridgeW - 0.1, 0.18, segLen + 0.03, 4, 1, 1, seed + i * 13, 0.012),
          mat
        );
        plank.position.set(0, 0.22 + camberY, zMid);
        plank.rotation.x = Math.sin(tNorm * Math.PI * 0.5) * 0.055;
        group.add(plank);
      }

      // River pilings & end abutments
      for (const pz of [-halfL * 0.85, -halfL * 0.35, halfL * 0.35, halfL * 0.85]) {
        for (const px of [-postX, postX]) {
          const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 3.2, 8), weatheredOakMat);
          piling.position.set(px, -1.25, pz);
          group.add(piling);
        }
      }

      // Rail posts & twin handrails following the camber
      const postCount = Math.max(4, Math.round(bridgeL / 2.2));
      for (const sx of [-postX, postX]) {
        const topPts: THREE.Vector3[] = [];
        const midPts: THREE.Vector3[] = [];
        for (let b = 0; b <= postCount; b++) {
          const tNorm = -1 + (2 * b) / postCount;
          const bz = tNorm * halfL;
          const camberY = Math.cos(tNorm * Math.PI * 0.5) * camberPeak;
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.18, 0.16), trimWoodMat);
          post.position.set(sx, 0.78 + camberY, bz);
          group.add(post);
          topPts.push(new THREE.Vector3(sx, 1.32 + camberY, bz));
          midPts.push(new THREE.Vector3(sx, 0.82 + camberY, bz));
        }
        const topRail = new THREE.Mesh(
          new THREE.TubeGeometry(new THREE.CatmullRomCurve3(topPts), postCount * 3, 0.065, 6, false),
          trimWoodMat
        );
        const midRail = new THREE.Mesh(
          new THREE.TubeGeometry(new THREE.CatmullRomCurve3(midPts), postCount * 3, 0.045, 6, false),
          weatheredOakMat
        );
        group.add(topRail, midRail);
      }
      return true;
    }

    case 'logCrossingBridge': {
      // Wilderness footbridge of lashed peeled logs with single-side rustic handrail
      const bridgeW = THREE.MathUtils.clamp(piece.customDimensions?.width ?? 2.4, 1.6, 4.4);
      const bridgeL = THREE.MathUtils.clamp(piece.customDimensions?.length ?? 10.0, 4.5, 22.0);
      const halfW = bridgeW * 0.5;
      const halfL = bridgeL * 0.5;

      const logCount = Math.max(4, Math.round(bridgeW / 0.46));
      const logRadius = (bridgeW / logCount) * 0.52;
      for (let i = 0; i < logCount; i++) {
        const lx = -halfW + logRadius + (i / Math.max(1, logCount - 1)) * (bridgeW - logRadius * 2);
        const log = new THREE.Mesh(
          new THREE.CylinderGeometry(logRadius * 0.94, logRadius * 1.04, bridgeL + 0.5, 8),
          mat
        );
        log.rotation.x = Math.PI / 2;
        log.position.set(lx, 0.16 + ((i % 2) * 0.02), 0);
        group.add(log);
      }

      // Cross-ties beneath the logs
      for (const tz of [-halfL * 0.72, 0, halfL * 0.72]) {
        const tie = new THREE.Mesh(new THREE.BoxGeometry(bridgeW + 0.28, 0.18, 0.24), trimWoodMat);
        tie.position.set(0, -0.02, tz);
        group.add(tie);
      }

      // Rustic single-side post & branch handrail
      const railX = halfW - 0.12;
      const posts = Math.max(3, Math.round(bridgeL / 2.8));
      const railPts: THREE.Vector3[] = [];
      for (let pIdx = 0; pIdx <= posts; pIdx++) {
        const pz = -halfL + (pIdx / posts) * bridgeL;
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.25, 6), weatheredOakMat);
        post.position.set(railX, 0.68, pz);
        group.add(post);
        railPts.push(new THREE.Vector3(railX, 1.24, pz));
      }
      const rail = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPts), posts * 2, 0.055, 6, false),
        trimWoodMat
      );
      group.add(rail);
      return true;
    }

    case 'riverDock': {
      // Weathered timber pier jutting over river water on mossy oak pilings with rope bollards & mooring lantern
      const deck = new THREE.Mesh(sculptHandCraftedBox(3.4, 0.18, 4.2, 6, 1, 8, seed, 0.015), mat);
      deck.position.y = 0.22;
      group.add(deck);

      for (const px of [-1.48, 1.48]) {
        for (const pz of [-1.85, 0, 1.85]) {
          const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 2.9, 8), weatheredOakMat);
          piling.position.set(px, -0.65, pz);
          const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.08, 8), trimWoodMat);
          cap.position.set(px, 0.82, pz);
          group.add(piling, cap);
        }
        const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 3.8, 6).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#B49562', roughness: 0.94 }));
        rope.position.set(px, 0.64, 0);
        group.add(rope);
      }
      // Tall corner mooring lantern post
      const lampPost = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.15, 7), trimWoodMat);
      lampPost.position.set(1.48, 1.15, 1.85);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.06, 0.06), ironMat);
      arm.position.set(1.62, 2.12, 1.85);
      const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.08, 0.22, 6), glassMat);
      lantern.position.set(1.74, 1.94, 1.85);
      lantern.userData.noUvNormalize = true;
      lantern.userData.isLanternSource = true;
      registerGlowMesh(lantern, 1.95);
      const lanHalo = createStylizedLanternHaloMesh(0.46, true);
      lanHalo.position.set(1.74, 1.94, 1.85);
      group.add(lampPost, arm, lantern, lanHalo);
      return true;
    }

    case 'woodenRowboat': {
      // Sculpted clinker wooden river skiff with bow, ribs, seats, and resting ashwood oars
      const hullMat = warmTimberMat;
      const bottom = new THREE.Mesh(sculptHandCraftedBox(0.92, 0.1, 2.35, 4, 1, 6, seed, 0.01), hullMat);
      bottom.position.y = 0.08;
      group.add(bottom);
      for (const side of [-1, 1]) {
        const gunwale = new THREE.Mesh(sculptHandCraftedBox(0.1, 0.42, 2.45, 1, 2, 6, seed + side * 7, 0.012), hullMat);
        gunwale.position.set(side * 0.5, 0.28, 0);
        gunwale.rotation.z = side * -0.18;
        const oar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.028, 1.85, 6).rotateX(Math.PI / 2), weatheredOakMat);
        oar.position.set(side * 0.34, 0.42, 0.12);
        oar.rotation.y = side * 0.12;
        group.add(gunwale, oar);
      }
      for (const [tz, tw] of [[-1.24, 0.42], [1.24, 0.52]] as [number, number][]) {
        const prow = new THREE.Mesh(new THREE.ConeGeometry(tw, 0.54, 4), trimWoodMat);
        prow.rotation.x = tz < 0 ? -Math.PI / 2 : Math.PI / 2;
        prow.scale.set(1, 0.72, 1);
        prow.position.set(0, 0.28, tz);
        group.add(prow);
      }
      for (const sz of [-0.55, 0.35]) {
        const seat = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.06, 0.28), trimWoodMat);
        seat.position.set(0, 0.32, sz);
        group.add(seat);
      }
      return true;
    }

    case 'horseHitchingArea': {
      // Oak hitch rail, iron tie-rings, carved stone water trough with water & golden hay bale
      for (const px of [-1.25, 1.25]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.12, 1.15, 7), trimWoodMat);
        post.position.set(px, 0.575, -0.2);
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.11, 7, 6), trimWoodMat);
        cap.position.set(px, 1.16, -0.2);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.015, 6, 12), ironMat);
        ring.position.set(px * 0.65, 0.92, -0.1);
        group.add(post, cap, ring);
      }
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 2.75, 8).rotateZ(Math.PI / 2), warmTimberMat);
      rail.position.set(0, 0.96, -0.2);
      const trough = new THREE.Mesh(
        createOrganicStoneBoxGeometry(1.38, 0.48, 0.64, 1, 1, 1, 0.2, seed + 8, 0.025),
        stoneAccentMat
      );
      trough.position.set(-0.55, 0.24, 0.28);
      trough.userData.noUvNormalize = true;
      const water = new THREE.Mesh(
        new THREE.BoxGeometry(1.18, 0.08, 0.46),
        new THREE.MeshStandardMaterial({ color: '#388BA8', roughness: 0.14, metalness: 0.12 })
      );
      water.position.set(-0.55, 0.44, 0.28);
      const hay = new THREE.Mesh(
        sculptHandCraftedBox(0.86, 0.52, 0.58, 3, 2, 2, seed + 15, 0.03),
        new THREE.MeshStandardMaterial({ color: '#D4A74A', roughness: 0.95 })
      );
      hay.position.set(0.75, 0.26, 0.26);
      group.add(rail, trough, water, hay);
      return true;
    }

    case 'watermillWheel': {
      // Animated overshot wooden waterwheel mounted on heavy sculpted timber A-frames with animated TSL millrace sluice & splash
      const millTime = getSharedBotwUniforms().uTime;
      for (const sx of [-0.72, 0.72]) {
        const framePost = new THREE.Mesh(
          sculptHandCraftedBox(0.19, 3.25, 0.19, 2, 6, 2, seed + sx * 13, 0.012),
          trimWoodMat
        );
        framePost.position.set(sx, 0.85, 0);
        group.add(framePost);
      }
      const sluice = new THREE.Mesh(
        sculptHandCraftedBox(0.8, 0.22, 1.96, 3, 2, 6, seed + 41, 0.014),
        weatheredOakMat
      );
      sluice.position.set(0, 3.05, -0.82);
      sluice.rotation.x = 0.18;
      group.add(sluice);

      const millWaterMat = createWaterfallTslMaterial(millTime, {
        baseColorHex: '#35A8D4',
        foamColorHex: '#EDF9FF',
        flowSpeed: 1.28,
        opacity: 0.9,
      });
      // Flowing millrace channel inside the wooden sluice trough
      const sluiceStream = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 1.9, 6, 8), millWaterMat);
      sluiceStream.position.set(0, 3.18, -0.82);
      sluiceStream.rotation.x = -Math.PI / 2 + 0.18;
      sluiceStream.userData.skipBotwStyle = true;
      // Overshot cascade pouring off the sluice lip down over the turning paddles
      const overshotSpill = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 2.85, 6, 10), millWaterMat);
      overshotSpill.position.set(0, 1.62, 1.15);
      overshotSpill.rotation.x = -0.34;
      overshotSpill.userData.skipBotwStyle = true;
      // Frothing tailrace plunge foam churning on the river water surface beneath the wheel paddles
      const tailFoamMat = createWaterfallPlungeFoamMaterial(millTime, '#ECFAFF', 1.18);
      const tailFoam = new THREE.Mesh(new THREE.CircleGeometry(1.65, 22), tailFoamMat);
      tailFoam.rotation.x = -Math.PI / 2;
      tailFoam.position.set(0, 0.36, 0.72);
      tailFoam.userData.skipBotwStyle = true;
      group.add(sluiceStream, overshotSpill, tailFoam);

      const wheelGroup = new THREE.Group();
      wheelGroup.position.set(0, 1.68, 0);
      const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 1.75, 8).rotateZ(Math.PI / 2), trimWoodMat);
      wheelGroup.add(axle);
      for (const rx of [-0.36, 0.36]) {
        const rim = new THREE.Mesh(new THREE.TorusGeometry(1.52, 0.11, 7, 18), warmTimberMat);
        rim.rotation.y = Math.PI / 2;
        rim.position.x = rx;
        wheelGroup.add(rim);
      }
      for (let p = 0; p < 12; p++) {
        const ang = (p / 12) * Math.PI * 2;
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.11, 3.02, 0.11), trimWoodMat);
        spoke.rotation.x = ang;
        const paddle = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.08, 0.42), weatheredOakMat);
        paddle.position.set(0, Math.cos(ang) * 1.52, Math.sin(ang) * 1.52);
        paddle.rotation.x = ang;
        wheelGroup.add(spoke, paddle);
      }
      group.add(wheelGroup);
      group.userData.spinningWaterwheel = wheelGroup;
      return true;
    }

    case 'grainSilo': {
      // Tall cylindrical fieldstone & lime-plaster grain silo banded with forged iron hoops & conical cap
      const stoneBase = new THREE.Mesh(new THREE.CylinderGeometry(1.62, 1.72, 1.65, 14), stoneAccentMat);
      stoneBase.position.y = 0.825;
      const body = new THREE.Mesh(new THREE.CylinderGeometry(1.48, 1.58, 2.95, 14), mat);
      body.position.y = 3.05;
      const cap = new THREE.Mesh(
        new THREE.ConeGeometry(1.86, 1.85, 14),
        createSubtleTintedMaterial('cedarShingle', seed + 14, 0.06)
      );
      cap.position.y = 5.42;
      const finial = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), brassMat);
      finial.position.y = 6.38;
      group.add(stoneBase, body, cap, finial);

      for (const hy of [1.85, 2.95, 4.05]) {
        const hoop = new THREE.Mesh(new THREE.TorusGeometry(1.54, 0.045, 6, 18), ironMat);
        hoop.rotation.x = Math.PI / 2;
        hoop.position.y = hy;
        group.add(hoop);
      }
      // Wooden loading hatch + sack pile at base
      const hatch = new THREE.Mesh(new THREE.BoxGeometry(0.82, 1.12, 0.16), trimWoodMat);
      hatch.position.set(0, 0.92, 1.56);
      const chute = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.14, 0.95), warmTimberMat);
      chute.position.set(0, 2.45, 1.66);
      chute.rotation.x = 0.52;
      const sackMat = new THREE.MeshStandardMaterial({ color: '#C8B088', roughness: 0.94 });
      for (const [sx, sz] of [[-0.85, 1.72], [-0.48, 1.85], [0.76, 1.78]]) {
        const sack = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 0), sackMat);
        sack.scale.set(1, 1.32, 0.85);
        sack.position.set(sx, 0.34, sz);
        sack.userData.noUvNormalize = true;
        group.add(sack);
      }
      group.add(hatch, chute);
      addTerrainFoundationSkirt(group, 3.2, 3.2, seed, 0.9);
      return true;
    }

    case 'lumberSawmillYard': {
      // Stacked log piles, sawn lumber planks on trestle sawhorses, chopping block stump & embedded wood axe
      const barkMat = createSubtleTintedMaterial('roundLogs', seed, 0.08);
      // Pyramid of felled river-pine logs on left
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 3 - row; col++) {
          const log = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 2.15, 8).rotateX(Math.PI / 2), barkMat);
          log.position.set(-1.12 + col * 0.46 + row * 0.23, 0.24 + row * 0.38, -0.35);
          group.add(log);
        }
      }
      // Sawn plank stack on sawhorses
      for (const sx of [0.15, 1.35]) {
        const horse = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.65, 0.82), trimWoodMat);
        horse.position.set(sx, 0.325, -0.35);
        group.add(horse);
      }
      for (let layer = 0; layer < 4; layer++) {
        const plank = new THREE.Mesh(sculptHandCraftedBox(1.85, 0.1, 0.68, 5, 1, 2, seed + layer * 7, 0.01), warmTimberMat);
        plank.position.set(0.75, 0.72 + layer * 0.12, -0.35 + (layer % 2) * 0.04);
        group.add(plank);
      }
      // Front chopping stump with embedded woodcutter axe + split firewood billets
      const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.46, 0.66, 9), barkMat);
      stump.position.set(0.55, 0.33, 0.88);
      const cutTop = new THREE.Mesh(
        new THREE.CylinderGeometry(0.36, 0.36, 0.04, 9),
        new THREE.MeshStandardMaterial({ color: '#DFC398', roughness: 0.86 })
      );
      cutTop.position.set(0.55, 0.66, 0.88);
      const axeHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.04, 0.82, 6), warmTimberMat);
      axeHandle.position.set(0.58, 0.96, 0.88);
      axeHandle.rotation.z = -0.38;
      const axeHead = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.06), ironMat);
      axeHead.position.set(0.45, 0.72, 0.88);
      axeHead.rotation.z = -0.38;
      group.add(stump, cutTop, axeHandle, axeHead);
      return true;
    }

    case 'blacksmithPlatform': {
      // Walkable raised heavy-timber deck on stone pilings, front steps & tall open timber shelter roof
      const deckW = 5.4;
      const deckD = 4.6;
      const deckH = 0.54;
      const deck = new THREE.Mesh(sculptHandCraftedBox(deckW, 0.22, deckD, 8, 1, 8, seed, 0.014), weatheredOakMat);
      deck.position.y = deckH - 0.11;
      group.add(deck);
      addTerrainFoundationSkirt(group, deckW - 0.2, deckD - 0.2, seed + 5, 0.9);

      // Front wooden stairs leading smoothly up onto the blacksmith platform
      for (let st = 0; st < 3; st++) {
        const stepH = ((3 - st) / 3) * deckH;
        const step = new THREE.Mesh(
          sculptHandCraftedBox(2.4, 0.16, 0.38, 5, 1, 1, seed + st * 9, 0.01),
          warmTimberMat
        );
        step.position.set(0, stepH - 0.08, deckD * 0.5 + 0.18 + st * 0.34);
        group.add(step);
      }

      // 6 Heavy oak structural posts (stone plinth feet) carrying the tall pitched forge shelter roof
      const postPositions: [number, number][] = [
        [-2.42, 2.02],
        [2.42, 2.02],
        [-2.42, 0],
        [2.42, 0],
        [-2.42, -2.02],
        [2.42, -2.02],
      ];
      for (let i = 0; i < postPositions.length; i++) {
        const [px, pz] = postPositions[i];
        const post = new THREE.Mesh(sculptHandCraftedBox(0.22, 2.68, 0.22, 2, 6, 2, seed + i * 11, 0.015), trimWoodMat);
        post.position.set(px, deckH + 1.32, pz);
        const shoe = new THREE.Mesh(createOrganicStoneBoxGeometry(0.36, 0.3, 0.36, 1, 1, 1, 0.24, seed + i, 0.02), stoneAccentMat);
        shoe.position.set(px, deckH + 0.15, pz);
        shoe.userData.noUvNormalize = true;
        group.add(post, shoe);
      }
      // Header tie beams & pitched shingle roof
      for (const sx of [-2.42, 2.42]) {
        const wallPlate = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, deckD + 0.2), trimWoodMat);
        wallPlate.position.set(sx, deckH + 2.6, 0);
        group.add(wallPlate);
      }
      const frontTie = new THREE.Mesh(new THREE.BoxGeometry(deckW, 0.18, 0.18), trimWoodMat);
      frontTie.position.set(0, deckH + 2.58, 2.02);
      const backTie = frontTie.clone();
      backTie.position.z = -2.02;
      group.add(frontTie, backTie);

      const roofHalfW = deckW * 0.5 + 0.35;
      const roofRise = 1.25;
      const slopeLen = Math.hypot(roofHalfW, roofRise) + 0.16;
      const pitch = Math.atan2(roofRise, roofHalfW);
      const slopeGeo = sculptHandCraftedBox(slopeLen, 0.16, deckD + 0.56, 6, 2, 10, seed + 33, 0.02, 0.025);
      const rL = new THREE.Mesh(slopeGeo, mat);
      rL.position.set(-roofHalfW * 0.5, deckH + 2.6 + roofRise * 0.5, 0);
      rL.rotation.z = pitch;
      const rR = new THREE.Mesh(slopeGeo, mat);
      rR.position.set(roofHalfW * 0.5, deckH + 2.6 + roofRise * 0.5, 0);
      rR.rotation.z = -pitch;
      const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, deckD + 0.62, 8).rotateX(Math.PI / 2), mat);
      ridge.position.set(0, deckH + 2.6 + roofRise, 0);
      group.add(rL, rR, ridge);

      // Warm smithy hanging lantern over front steps
      const lan = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.09, 0.25, 6), glassMat);
      lan.position.set(0, deckH + 2.34, 2.02);
      lan.userData.noUvNormalize = true;
      lan.userData.isLanternSource = true;
      registerGlowMesh(lan, 2.0);
      const lanHalo = createStylizedLanternHaloMesh(0.48, true);
      lanHalo.position.set(0, deckH + 2.34, 2.02);
      group.add(lan, lanHalo);
      return true;
    }

    case 'coveredMarketCart': {
      // 2-wheeled wooden vendor cart with striped canvas canopy + fruit/veg/fish/meat goods (seed % 4)
      const bed = new THREE.Mesh(sculptHandCraftedBox(1.85, 0.36, 1.18, 5, 2, 3, seed, 0.014), warmTimberMat);
      bed.position.y = 0.68;
      group.add(bed);
      // Spoked wooden wheels
      for (const wx of [-0.96, 0.96]) {
        const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.065, 6, 14), trimWoodMat);
        wheel.rotation.y = Math.PI / 2;
        wheel.position.set(wx, 0.42, 0);
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.41, 0.02, 5, 14), ironMat);
        rim.rotation.y = Math.PI / 2;
        rim.position.set(wx, 0.42, 0);
        group.add(wheel, rim);
        for (let sp = 0; sp < 4; sp++) {
          const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.72, 0.05), trimWoodMat);
          spoke.position.set(wx, 0.42, 0);
          spoke.rotation.x = (sp * Math.PI) / 4;
          group.add(spoke);
        }
      }
      // Pull handles resting at front
      for (const hx of [-0.46, 0.46]) {
        const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.05), trimWoodMat);
        shaft.position.set(hx, 0.46, 0.96);
        shaft.rotation.x = 0.24;
        group.add(shaft);
      }
      // Canopy poles + striped cloth awning
      for (const px of [-0.84, 0.84]) {
        for (const pz of [-0.52, 0.52]) {
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 1.48, 6), trimWoodMat);
          pole.position.set(px, 1.54, pz);
          group.add(pole);
        }
      }
      const themeColors = ['#B91C1C', '#15803D', '#1D4ED8', '#B45309'];
      const stripeCol1 = themeColors[seed % 4];
      const clothMat1 = new THREE.MeshStandardMaterial({ color: stripeCol1, roughness: 0.82 });
      const clothMat2 = new THREE.MeshStandardMaterial({ color: '#F5EFE2', roughness: 0.84 });
      for (let st = 0; st < 5; st++) {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.07, 1.52), st % 2 === 0 ? clothMat1 : clothMat2);
        strip.position.set(-0.84 + st * 0.42, 2.28, 0);
        group.add(strip);
      }
      // Populate cart bed based on vendor specialty: 0=Fruit, 1=Vegetables, 2=Fish, 3=Meat
      const cartType = seed % 4;
      for (let bx = 0; bx < 3; bx++) {
        const crateX = -0.56 + bx * 0.56;
        const crate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.24, 0.72), weatheredOakMat);
        crate.position.set(crateX, 0.92, 0);
        group.add(crate);
        for (let g = 0; g < 5; g++) {
          const gx = crateX + (rand() - 0.5) * 0.28;
          const gz = (rand() - 0.5) * 0.48;
          if (cartType === 0) {
            const c = ['#DC2626', '#F59E0B', '#65A30D'][g % 3];
            const item = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 7), new THREE.MeshStandardMaterial({ color: c, roughness: 0.55 }));
            item.position.set(gx, 1.07, gz);
            group.add(item);
          } else if (cartType === 1) {
            const c = g % 2 === 0 ? '#EA580C' : '#22C55E';
            const item = new THREE.Mesh(new THREE.DodecahedronGeometry(0.13, 0), new THREE.MeshStandardMaterial({ color: c, roughness: 0.72 }));
            item.position.set(gx, 1.08, gz);
            group.add(item);
          } else if (cartType === 2) {
            const fish = new THREE.Mesh(new THREE.SphereGeometry(0.08, 7, 6), new THREE.MeshStandardMaterial({ color: '#7DD3FC', roughness: 0.3, metalness: 0.2 }));
            fish.scale.set(0.65, 0.5, 2.1);
            fish.position.set(gx, 1.04, gz);
            fish.rotation.y = rand();
            group.add(fish);
          } else {
            const roast = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.11, 0.26, 7).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#991B1B', roughness: 0.65 }));
            roast.position.set(gx, 1.05, gz);
            group.add(roast);
          }
        }
      }
      return true;
    }

    // ===================== COLOR-EMBOSSED HANGING SHOP SIGNS =====================
    case 'signBlacksmith':
    case 'signBakery':
    case 'signMercantile':
    case 'signBank':
    case 'signButcher':
    case 'signGreengrocer':
    case 'signApothecary':
    case 'signTavern': {
      // Extended wrought-iron wall bracket reaching well clear of roof overhangs (+Z -> +1.26m)
      // carrying a large, readable carved signboard with 3D color-embossed guild emblems on BOTH sides!
      const signCenterZ = 0.66;
      const wallPlate = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.68, 0.08), ironMat);
      wallPlate.position.set(0, 0.44, -0.34);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.075, 1.62), ironMat);
      arm.position.set(0, 0.72, 0.45);
      const armTip = new THREE.Mesh(new THREE.SphereGeometry(0.068, 7, 6), brassMat);
      armTip.position.set(0, 0.72, 1.28);
      const scrollBrace = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 0.74), ironMat);
      scrollBrace.position.set(0, 0.46, -0.02);
      scrollBrace.rotation.x = -0.56;
      const outerBrace = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.022, 5, 10), ironMat);
      outerBrace.rotation.y = Math.PI / 2;
      outerBrace.position.set(0, 0.56, 0.02);
      group.add(wallPlate, arm, armTip, scrollBrace, outerBrace);

      // Hanging chain rings + larger carved signboard (0.84m tall × 1.08m wide)
      for (const cz of [signCenterZ - 0.36, signCenterZ + 0.36]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.015, 5, 10), ironMat);
        ring.position.set(0, 0.63, cz);
        group.add(ring);
      }
      const signPivot = new THREE.Group();
      signPivot.position.set(0, 0.61, signCenterZ);
      signPivot.userData = {
        breezeSway: true,
        isHangingSign: true,
        swayAxis: 'z',
        swayPhase: seed * 0.31,
      };

      const board = new THREE.Mesh(
        sculptHandCraftedBox(0.13, 0.84, 1.08, 1, 3, 4, seed, 0.01),
        mat
      );
      board.position.set(0, -0.45, 0);
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.055, 1.14), ironMat);
      topBar.position.set(0, -0.02, 0);
      const botBar = topBar.clone();
      botBar.position.set(0, -0.88, 0);
      signPivot.add(board, topBar, botBar);
      group.add(signPivot);

      // Painted colorful guild badge background (cached per shop type) + bold 3D embossed relief icon on BOTH faces (±X)
      const bgColors: Record<string, { bg: string; label: string; emblem: string }> = {
        signBlacksmith: { bg: '#334155', label: 'SMITHY', emblem: '#F97316' },
        signBakery: { bg: '#78350F', label: 'BAKERY', emblem: '#FBBF24' },
        signMercantile: { bg: '#1E3A8A', label: 'GOODS', emblem: '#FACC15' },
        signBank: { bg: '#1E293B', label: 'BANK', emblem: '#FDE047' },
        signButcher: { bg: '#7F1D1D', label: 'BUTCHER', emblem: '#FCA5A5' },
        signGreengrocer: { bg: '#14532D', label: 'PRODUCE', emblem: '#EF4444' },
        signApothecary: { bg: '#064E3B', label: 'POTIONS', emblem: '#34D399' },
        signTavern: { bg: '#581C87', label: 'TAVERN', emblem: '#F59E0B' },
      };
      const meta = bgColors[piece.pieceId] ?? bgColors.signMercantile;
      let plaqueMat = _cachedSignPlaqueMats.get(piece.pieceId);
      if (!plaqueMat) {
        const plaqueTex = makePaintedCanvasTexture(256, 192, (ctx, w, h) => {
          ctx.fillStyle = meta.bg;
          ctx.fillRect(0, 0, w, h);
          ctx.strokeStyle = '#EAB308';
          ctx.lineWidth = 12;
          ctx.strokeRect(8, 8, w - 16, h - 16);
          ctx.fillStyle = '#FEF9C3';
          ctx.font = 'bold 34px Georgia, serif';
          ctx.textAlign = 'center';
          ctx.fillText(meta.label, w / 2, h - 22);
        });
        plaqueMat = new THREE.MeshStandardMaterial({ map: plaqueTex, roughness: 0.72 });
        plaqueMat.userData.isSharedPooledMaterial = true;
        _cachedSignPlaqueMats.set(piece.pieceId, plaqueMat);
      }

      const emblemMat = new THREE.MeshStandardMaterial({
        color: meta.emblem,
        roughness: piece.pieceId === 'signApothecary' ? 0.2 : 0.48,
        metalness: piece.pieceId === 'signBank' || piece.pieceId === 'signMercantile' ? 0.65 : 0.12,
        emissive: piece.pieceId === 'signApothecary' ? '#10B981' : meta.emblem,
        emissiveIntensity: piece.pieceId === 'signApothecary' ? 0.65 : 0.12,
      });

      for (const sx of [-0.082, 0.082]) {
        const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.68, 0.94), plaqueMat);
        plaque.position.set(sx * 0.9, -0.45, 0);
        plaque.userData.noUvNormalize = true;
        signPivot.add(plaque);

        const iconGrp = new THREE.Group();
        iconGrp.position.set(sx, -0.37, 0);
        iconGrp.scale.setScalar(1.45);
        if (piece.pieceId === 'signBlacksmith') {
          const anvil = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.11, 0.26), emblemMat);
          const hammer = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.18, 0.08), ironMat);
          hammer.position.set(0, 0.06, -0.02);
          hammer.rotation.x = 0.55;
          iconGrp.add(anvil, hammer);
        } else if (piece.pieceId === 'signBakery') {
          const loaf = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 7), emblemMat);
          loaf.scale.set(0.35, 0.72, 1.35);
          iconGrp.add(loaf);
        } else if (piece.pieceId === 'signBank') {
          const coin = new THREE.Mesh(
            new THREE.CylinderGeometry(0.12, 0.12, 0.03, 12).rotateZ(Math.PI / 2),
            emblemMat
          );
          iconGrp.add(coin);
        } else if (piece.pieceId === 'signButcher') {
          const blade = new THREE.Mesh(
            new THREE.BoxGeometry(0.03, 0.14, 0.2),
            new THREE.MeshStandardMaterial({ color: '#E2E8F0', roughness: 0.3, metalness: 0.8 })
          );
          blade.rotation.x = 0.4;
          iconGrp.add(blade);
        } else if (piece.pieceId === 'signGreengrocer') {
          const apple = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), emblemMat);
          apple.scale.set(0.38, 1, 1);
          const leaf = new THREE.Mesh(
            new THREE.SphereGeometry(0.045, 6, 5),
            new THREE.MeshStandardMaterial({ color: '#4ADE80', roughness: 0.7 })
          );
          leaf.position.set(0, 0.11, 0.04);
          iconGrp.add(apple, leaf);
        } else if (piece.pieceId === 'signApothecary') {
          const flask = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), emblemMat);
          flask.scale.set(0.4, 1, 1);
          const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.1, 7), emblemMat);
          neck.position.y = 0.11;
          flask.userData.isLanternSource = true;
          registerGlowMesh(flask, 1.4);
          iconGrp.add(flask, neck);
        } else if (piece.pieceId === 'signTavern') {
          const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 0.18, 9), emblemMat);
          mug.scale.set(0.42, 1, 1);
          const foam = new THREE.Mesh(
            new THREE.SphereGeometry(0.08, 7, 6),
            new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.8 })
          );
          foam.scale.set(0.42, 0.55, 1.1);
          foam.position.y = 0.09;
          iconGrp.add(mug, foam);
        } else {
          // Mercantile crate & coin balance beam
          const beam = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.035, 0.28), emblemMat);
          beam.position.y = 0.06;
          for (const pz of [-0.11, 0.11]) {
            const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.03, 0.04, 8), emblemMat);
            pan.position.set(0, -0.05, pz);
            iconGrp.add(pan);
          }
          iconGrp.add(beam);
        }
        signPivot.add(iconGrp);
      }
      return true;
    }

    // ===================== SHOP INTERIORS & BLACKSMITH GEAR =====================
    case 'blacksmithForge': {
      // Masonry smelter furnace + glowing forge coals + articulated animated bellows + heavy iron anvil & large hammer
      const forgeBase = new THREE.Mesh(
        createOrganicStoneBoxGeometry(1.38, 1.05, 1.12, 1, 1, 1, 0.26, seed, 0.035),
        mat
      );
      forgeBase.position.set(-0.28, 0.525, -0.05);
      forgeBase.userData.noUvNormalize = true;
      const chimneyHood = new THREE.Mesh(
        createOrganicStoneBoxGeometry(1.08, 1.32, 0.92, 1, 1, 1, 0.28, seed + 5, 0.035),
        mat
      );
      chimneyHood.position.set(-0.28, 1.65, -0.1);
      chimneyHood.userData.noUvNormalize = true;
      group.add(forgeBase, chimneyHood);

      // Glowing coal bed + forged flames
      const embersMat = new THREE.MeshStandardMaterial({
        color: '#FF7B1C',
        emissive: '#FF4500',
        emissiveIntensity: 2.3,
        roughness: 0.3,
      });
      const coals = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), embersMat);
      coals.scale.set(1.25, 0.55, 0.9);
      coals.position.set(-0.28, 1.05, 0.14);
      coals.userData.noUvNormalize = true;
      registerGlowMesh(coals, 2.2);

      const fireGrp = buildStylizedFireAssembly({
        variant: 'forge',
        width: 0.48,
        height: 0.58,
        glowRadius: 0.52,
        includeSideLicks: true,
      });
      fireGrp.position.set(-0.28, 1.06, 0.14);
      group.userData.hearthFireGroup = fireGrp;
      group.userData.hearthEmberMat = embersMat;
      group.userData.chimneyTopLocalY = 2.45;
      group.add(coals, fireGrp);

      // Articulated leather & wood bellows pumping beside the forge!
      const bellowsGroup = new THREE.Group();
      bellowsGroup.position.set(-0.98, 0.95, 0.15);
      const lowerPaddle = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.08, 0.08, 6), warmTimberMat);
      lowerPaddle.rotation.x = Math.PI / 2;
      const upperPaddlePivot = new THREE.Group();
      upperPaddlePivot.position.set(0, 0.04, 0.18);
      const upperPaddle = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.08, 0.08, 6), warmTimberMat);
      upperPaddle.rotation.x = Math.PI / 2;
      upperPaddle.position.set(0, 0.16, -0.18);
      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.065, 0.32, 7).rotateZ(Math.PI / 2), ironMat);
      nozzle.position.set(0.32, 0.05, 0);
      const leatherBag = new THREE.Mesh(
        new THREE.SphereGeometry(0.22, 8, 6),
        new THREE.MeshStandardMaterial({ color: '#6E4528', roughness: 0.88 })
      );
      leatherBag.scale.set(1.1, 0.72, 1.3);
      leatherBag.position.set(0, 0.09, -0.05);
      upperPaddlePivot.add(upperPaddle);
      bellowsGroup.add(lowerPaddle, leatherBag, upperPaddlePivot, nozzle);
      group.userData.bellowsPivot = upperPaddlePivot;
      group.add(bellowsGroup);

      // Heavy iron anvil on oak stump + OVERSIZED smithing hammer resting on the horn!
      const anvilBlock = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.36, 0.56, 9), trimWoodMat);
      anvilBlock.position.set(0.76, 0.28, 0.18);
      const anvilBody = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.24, 0.26), ironMat);
      anvilBody.position.set(0.76, 0.68, 0.18);
      const anvilHorn = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.32, 7).rotateZ(-Math.PI / 2), ironMat);
      anvilHorn.position.set(1.06, 0.72, 0.18);
      const bigHammerHaft = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.78, 6), warmTimberMat);
      bigHammerHaft.position.set(0.76, 0.92, 0.28);
      bigHammerHaft.rotation.set(0.28, 0.18, 1.15);
      const bigHammerHead = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.18, 0.18), ironMat);
      bigHammerHead.position.set(0.56, 0.88, 0.22);
      bigHammerHead.rotation.z = 0.25;
      group.add(anvilBlock, anvilBody, anvilHorn, bigHammerHaft, bigHammerHead);
      return true;
    }

    case 'weaponToolRack': {
      // Oak stand displaying forged broadswords, round shield, heavy axe & smithing tongs
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.12, 0.44), trimWoodMat);
      base.position.y = 0.06;
      for (const px of [-0.66, 0.66]) {
        const upright = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.45, 0.1), trimWoodMat);
        upright.position.set(px, 0.76, 0);
        group.add(upright);
      }
      const rail = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.1, 0.1), trimWoodMat);
      rail.position.set(0, 1.32, 0);
      group.add(base, rail);

      const bladeMat = new THREE.MeshStandardMaterial({ color: '#CBD5E1', roughness: 0.26, metalness: 0.86 });
      for (const sx of [-0.42, -0.18]) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.88, 0.025), bladeMat);
        blade.position.set(sx, 0.84, 0.08);
        const hilt = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.04, 0.05), brassMat);
        hilt.position.set(sx, 1.24, 0.08);
        group.add(blade, hilt);
      }
      // Large axe + round iron-bossed shield
      const axeShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 1.05, 6), warmTimberMat);
      axeShaft.position.set(0.12, 0.78, 0.08);
      const axeBlade = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.04), bladeMat);
      axeBlade.position.set(0.2, 1.15, 0.08);
      const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.05, 14).rotateX(Math.PI / 2), warmTimberMat);
      shield.position.set(0.46, 0.82, 0.12);
      const boss = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), ironMat);
      boss.position.set(0.46, 0.82, 0.15);
      group.add(axeShaft, axeBlade, shield, boss);
      return true;
    }

    case 'bakeryBrickOven': {
      // Domed masonry bread oven with arched firebox coals, wooden peel & golden baked loaves
      const base = new THREE.Mesh(createOrganicStoneBoxGeometry(1.58, 0.96, 1.12, 1, 1, 1, 0.25, seed, 0.03), stoneAccentMat);
      base.position.y = 0.48;
      base.userData.noUvNormalize = true;
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.76, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), mat);
      dome.scale.set(1.02, 1.08, 0.76);
      dome.position.set(0, 0.94, -0.05);
      const flue = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.85, 8), mat);
      flue.position.set(0, 1.75, -0.15);
      const mouth = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.22, 10).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#241008' }));
      mouth.position.set(0, 1.14, 0.42);
      const glow = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 8, 6),
        new THREE.MeshStandardMaterial({ color: '#FF8524', emissive: '#FF5400', emissiveIntensity: 2.0, roughness: 0.35 })
      );
      glow.scale.set(1.2, 0.5, 0.8);
      glow.position.set(0, 1.06, 0.38);
      glow.userData.noUvNormalize = true;
      registerGlowMesh(glow, 1.9);

      // Long wooden baker's peel sliding a golden loaf out of the hot oven
      const peelPaddle = new THREE.Mesh(sculptHandCraftedBox(0.32, 0.03, 0.38, 2, 1, 2, seed + 3, 0.006), warmTimberMat);
      peelPaddle.position.set(0.04, 1.01, 0.58);
      const peelHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.028, 0.85, 7).rotateX(Math.PI / 2), trimWoodMat);
      peelHandle.position.set(0.04, 1.01, 1.12);
      const breadMat = new THREE.MeshStandardMaterial({ color: '#D98E38', roughness: 0.78 });
      const peelLoaf = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), breadMat);
      peelLoaf.scale.set(1.2, 0.65, 1.05);
      peelLoaf.position.set(0.04, 1.08, 0.58);
      const loaf = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), breadMat);
      loaf.scale.set(1.3, 0.65, 0.9);
      loaf.position.set(-0.34, 1.02, 0.54);
      group.userData.chimneyTopLocalY = 2.2;
      group.add(base, dome, flue, mouth, glow, peelPaddle, peelHandle, peelLoaf, loaf);
      return true;
    }

    case 'bakeryDisplayRack': {
      // Tiered wooden bakery display shelves filled with golden loaves, baguettes & flour sacks
      for (const px of [-0.68, 0.68]) {
        const leg = new THREE.Mesh(sculptHandCraftedBox(0.09, 1.32, 0.56, 1, 4, 2, seed + px, 0.008), trimWoodMat);
        leg.position.set(px, 0.66, 0);
        group.add(leg);
      }
      const breadMat1 = new THREE.MeshStandardMaterial({ color: '#D68A36', roughness: 0.76 });
      const breadMat2 = new THREE.MeshStandardMaterial({ color: '#C2742B', roughness: 0.78 });
      for (let s = 0; s < 3; s++) {
        const sy = 0.34 + s * 0.42;
        const shelf = new THREE.Mesh(sculptHandCraftedBox(1.42, 0.06, 0.54, 4, 1, 2, seed + s, 0.008), warmTimberMat);
        shelf.position.set(0, sy, 0);
        group.add(shelf);
        for (let l = 0; l < 4; l++) {
          const loaf = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), l % 2 === 0 ? breadMat1 : breadMat2);
          loaf.scale.set(1.1, 0.65, 1.25);
          loaf.position.set(-0.46 + l * 0.31, sy + 0.1, (l % 2 === 0 ? 1 : -1) * 0.06);
          group.add(loaf);
        }
      }
      return true;
    }

    case 'greengrocerProduceStall': {
      // Slanted market produce bins overflowing with apples, pumpkins, cabbages & carrots
      const frame = new THREE.Mesh(sculptHandCraftedBox(1.72, 0.76, 0.86, 5, 2, 3, seed, 0.012), trimWoodMat);
      frame.position.y = 0.38;
      group.add(frame);
      const binSpecs: { x: number; col: string; sz: number }[] = [
        { x: -0.54, col: '#DC2626', sz: 0.09 }, // red apples
        { x: -0.18, col: '#EA580C', sz: 0.13 }, // pumpkins/oranges
        { x: 0.18, col: '#4ADE80', sz: 0.11 }, // green cabbages
        { x: 0.54, col: '#F59E0B', sz: 0.095 }, // pears / squash
      ];
      for (let b = 0; b < binSpecs.length; b++) {
        const spec = binSpecs[b];
        const binBox = new THREE.Mesh(sculptHandCraftedBox(0.34, 0.18, 0.76, 2, 1, 3, seed + b, 0.008), weatheredOakMat);
        binBox.position.set(spec.x, 0.82, 0.06);
        binBox.rotation.x = 0.24;
        group.add(binBox);
        const itemMat = new THREE.MeshStandardMaterial({ color: spec.col, roughness: 0.58 });
        for (let k = 0; k < 6; k++) {
          const fruit = new THREE.Mesh(new THREE.DodecahedronGeometry(spec.sz, 0), itemMat);
          fruit.position.set(
            spec.x + ((k % 2) - 0.5) * 0.12,
            0.94 - Math.floor(k / 2) * 0.04,
            -0.18 + Math.floor(k / 2) * 0.2
          );
          fruit.userData.noUvNormalize = true;
          group.add(fruit);
        }
      }
      return true;
    }

    case 'butcherCounterBlock': {
      // Heavy end-grain chopping block, steel cleaver, overhead hanging rack with plump curved sausages & hams
      const table = new THREE.Mesh(sculptHandCraftedBox(1.52, 0.82, 0.76, 5, 2, 2, seed, 0.012), warmTimberMat);
      table.position.y = 0.41;
      const topBlock = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.22, 10), new THREE.MeshStandardMaterial({ color: '#DFBE94', roughness: 0.75 }));
      topBlock.position.set(-0.32, 0.92, 0);
      const cleaver = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.025), new THREE.MeshStandardMaterial({ color: '#E2E8F0', roughness: 0.25, metalness: 0.85 }));
      cleaver.position.set(-0.28, 1.08, 0.04);
      cleaver.rotation.z = -0.35;
      group.add(table, topBlock, cleaver);

      // Overhead sausage hanging rail
      for (const px of [-0.68, 0.68]) {
        const post = new THREE.Mesh(sculptHandCraftedBox(0.08, 0.85, 0.08, 1, 3, 1, seed + px, 0.006), ironMat);
        post.position.set(px, 1.24, -0.24);
        group.add(post);
      }
      const hookBar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.44, 8).rotateZ(Math.PI / 2), ironMat);
      hookBar.position.set(0, 1.64, -0.24);
      group.add(hookBar);
      const meatMat = new THREE.MeshStandardMaterial({ color: '#8C2D28', roughness: 0.62 });
      for (let m = 0; m < 6; m++) {
        const link = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.22, 4, 8), meatMat);
        link.position.set(-0.5 + m * 0.2, 1.42, -0.24);
        link.rotation.z = (m % 2 === 0 ? 1 : -1) * 0.06;
        group.add(link);
      }
      return true;
    }

    case 'apothecaryPotionShelf': {
      // Multi-shelf apothecary cabinet with hand-hewn wood, glowing glass potion bottles & Bunsen burner stand
      const cabinet = new THREE.Mesh(sculptHandCraftedBox(1.5, 1.84, 0.48, 4, 5, 2, seed, 0.012), trimWoodMat);
      cabinet.position.y = 0.92;
      group.add(cabinet);
      const potionColors = ['#10B981', '#38BDF8', '#A855F7', '#F43F5E', '#F59E0B', '#EC4899'];
      for (let row = 0; row < 4; row++) {
        const sy = 0.36 + row * 0.38;
        const shelf = new THREE.Mesh(sculptHandCraftedBox(1.42, 0.05, 0.5, 4, 1, 2, seed + row, 0.008), warmTimberMat);
        shelf.position.set(0, sy - 0.1, 0.04);
        group.add(shelf);
        for (let b = 0; b < 6; b++) {
          const col = potionColors[(row * 6 + b + seed) % potionColors.length];
          const pMat = new THREE.MeshStandardMaterial({
            color: col,
            emissive: col,
            emissiveIntensity: 0.72,
            roughness: 0.14,
            metalness: 0.1,
          });
          const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.068, 0.19, 8), pMat);
          bottle.position.set(-0.5 + b * 0.2, sy + 0.02, 0.14);
          bottle.userData.noUvNormalize = true;
          bottle.userData.isLanternSource = true;
          registerGlowMesh(bottle, 0.95);
          group.add(bottle);
        }
      }
      // Side Bunsen burner + brass tripod heating a bubbling cobalt glass retort flask
      const burnerStand = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.04, 8), brassMat);
      burnerStand.position.set(0.95, 0.02, 0.1);
      const burnerTube = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.22, 8), brassMat);
      burnerTube.position.set(0.95, 0.14, 0.1);
      const flame = new THREE.Mesh(
        new THREE.ConeGeometry(0.036, 0.11, 8),
        new THREE.MeshStandardMaterial({ color: '#38BDF8', emissive: '#0EA5E9', emissiveIntensity: 2.2, roughness: 0.2 })
      );
      flame.position.set(0.95, 0.3, 0.1);
      flame.userData.noUvNormalize = true;
      registerGlowMesh(flame, 1.5);
      const retort = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 10, 8),
        new THREE.MeshStandardMaterial({ color: '#A855F7', emissive: '#7E22CE', emissiveIntensity: 1.1, roughness: 0.15 })
      );
      retort.position.set(0.95, 0.44, 0.1);
      retort.userData.noUvNormalize = true;
      registerGlowMesh(retort, 1.1);
      group.add(burnerStand, burnerTube, flame, retort);
      return true;
    }

    case 'hangingHerbBundles': {
      // Wooden drying rail hung with upside-down fragrant purple/sage/golden dried herb bundles swaying in breeze
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.5, 8).rotateZ(Math.PI / 2), trimWoodMat);
      bar.position.y = 0.55;
      group.add(bar);
      const swayGrp = new THREE.Group();
      swayGrp.userData.breezeSway = true;
      swayGrp.userData.swayPhase = rand() * Math.PI * 2;
      const herbColors = ['#7E57C2', '#558B2F', '#8D6E63', '#A3B86C', '#9575CD'];
      for (let i = 0; i < 6; i++) {
        const hx = -0.58 + i * 0.23;
        const bunch = new THREE.Mesh(
          new THREE.ConeGeometry(0.11, 0.42, 7),
          new THREE.MeshStandardMaterial({ color: herbColors[(i + seed) % herbColors.length], roughness: 0.92 })
        );
        bunch.position.set(hx, 0.3, 0);
        bunch.rotation.z = (rand() - 0.5) * 0.14;
        swayGrp.add(bunch);
      }
      group.add(swayGrp);
      return true;
    }

    case 'mercantileCounter': {
      // Wide general-store counter with brass balance scale, rolled cloth bolts & wooden barrel
      const body = new THREE.Mesh(sculptHandCraftedBox(1.82, 0.92, 0.72, 5, 2, 2, seed, 0.012), warmTimberMat);
      body.position.y = 0.46;
      const top = new THREE.Mesh(sculptHandCraftedBox(1.9, 0.08, 0.82, 5, 1, 2, seed + 4, 0.01), trimWoodMat);
      top.position.y = 0.94;
      // Brass balance scale
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, 0.38, 7), brassMat);
      post.position.set(-0.45, 1.15, 0.1);
      const scaleBeam = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.025, 0.025), brassMat);
      scaleBeam.position.set(-0.45, 1.32, 0.1);
      // Colored bolt cloth rolls on counter
      const boltColors = ['#B91C1C', '#1D4ED8', '#D97706'];
      for (let r = 0; r < 3; r++) {
        const roll = new THREE.Mesh(
          new THREE.CylinderGeometry(0.08, 0.08, 0.46, 9).rotateZ(Math.PI / 2),
          new THREE.MeshStandardMaterial({ color: boltColors[r], roughness: 0.85 })
        );
        roll.position.set(0.42, 1.05 + r * 0.11, 0.05 - r * 0.04);
        group.add(roll);
      }
      group.add(body, top, post, scaleBeam);
      return true;
    }

    case 'bankTellerCounter': {
      // Fortified teller desk with wrought-iron cage bars, brass coin stacks & heavy strongbox
      const desk = new THREE.Mesh(sculptHandCraftedBox(1.82, 0.96, 0.78, 5, 2, 2, seed, 0.01), mat);
      desk.position.y = 0.48;
      const top = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.09, 0.86), trimWoodMat);
      top.position.y = 0.98;
      group.add(desk, top);

      // Wrought-iron teller grille bars
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.07, 0.07), ironMat);
      topBar.position.set(0, 1.78, 0.28);
      group.add(topBar);
      for (let b = 0; b < 8; b++) {
        const bx = -0.78 + b * 0.22;
        if (Math.abs(bx) < 0.22) continue; // Teller pass-through window gap in center
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.78, 6), ironMat);
        bar.position.set(bx, 1.38, 0.28);
        group.add(bar);
      }
      // Gold coin stacks & ledger
      for (const cx of [-0.14, 0.04, 0.18]) {
        const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.09 + rand() * 0.08, 10), brassMat);
        stack.position.set(cx, 1.07, 0.08);
        group.add(stack);
      }
      const vaultChest = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.38, 0.36), trimWoodMat);
      vaultChest.position.set(0.55, 0.24, -0.35);
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.06, 0.38), ironMat);
      band.position.set(0.55, 0.34, -0.35);
      group.add(vaultChest, band);
      return true;
    }

    case 'tavernBarCounter': {
      // Heavy oak alehouse bar counter with 2 mounted ale casks, brass spigots & foaming tankards
      const counter = new THREE.Mesh(sculptHandCraftedBox(2.08, 0.96, 0.76, 5, 2, 2, seed, 0.014), warmTimberMat);
      counter.position.y = 0.48;
      const counterTop = new THREE.Mesh(sculptHandCraftedBox(2.18, 0.09, 0.88, 5, 1, 2, seed + 5, 0.01), trimWoodMat);
      counterTop.position.y = 0.98;
      group.add(counter, counterTop);

      for (const kx of [-0.55, 0.55]) {
        const cradle = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.2, 0.48), trimWoodMat);
        cradle.position.set(kx, 1.1, -0.08);
        const keg = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.56, 10).rotateX(Math.PI / 2), weatheredOakMat);
        keg.position.set(kx, 1.3, -0.05);
        const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.225, 0.018, 5, 14), ironMat);
        hoop.position.set(kx, 1.3, 0.14);
        const tap = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.12, 6), brassMat);
        tap.position.set(kx, 1.24, 0.25);
        group.add(cradle, keg, hoop, tap);
      }
      for (const mx of [-0.14, 0.12]) {
        const tankard = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.16, 8), new THREE.MeshStandardMaterial({ color: '#94A3B8', roughness: 0.35, metalness: 0.75 }));
        tankard.position.set(mx, 1.1, 0.18);
        group.add(tankard);
      }
      return true;
    }

    default:
      return false;
  }
}

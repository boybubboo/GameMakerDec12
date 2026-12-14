import * as THREE from 'three';
import type {
  GarmentKind,
  GarmentMaterialKind,
  GarmentTailoringSpec,
} from '../../types/clothing';
import {
  GARMENT_MATERIAL_FINISHES,
  resolveTailoringSpec,
} from './clothingCatalog';

export interface GarmentFitMetrics {
  headRx: number;
  headRz: number;
  headHeight: number;
  neckRadius: number;
  shoulderX: number;
  chestRx: number;
  chestRz: number;
  torsoHeight: number;
  waistRx: number;
  waistRz: number;
  hipRx: number;
  hipRz: number;
  pelvisHeight: number;
  upperArmLen: number;
  lowerArmLen: number;
  armRadius: number;
  handRadius: number;
  armSpreadDeg: number;
  legStanceX: number;
  thighLen: number;
  shinLen: number;
  legRadius: number;
  footLength: number;
  footWidth: number;
  footHeight: number;
}

export const DEFAULT_GARMENT_METRICS: GarmentFitMetrics = {
  headRx: 0.165,
  headRz: 0.172,
  headHeight: 0.29,
  neckRadius: 0.068,
  shoulderX: 0.21,
  chestRx: 0.185,
  chestRz: 0.128,
  torsoHeight: 0.34,
  waistRx: 0.148,
  waistRz: 0.108,
  hipRx: 0.168,
  hipRz: 0.122,
  pelvisHeight: 0.16,
  upperArmLen: 0.26,
  lowerArmLen: 0.24,
  armRadius: 0.052,
  handRadius: 0.044,
  armSpreadDeg: 58,
  legStanceX: 0.095,
  thighLen: 0.36,
  shinLen: 0.35,
  legRadius: 0.068,
  footLength: 0.21,
  footWidth: 0.092,
  footHeight: 0.075,
};

export type GarmentAttachBoneKey =
  | 'head'
  | 'chest'
  | 'hips'
  | 'leftUpperArm'
  | 'leftLowerArm'
  | 'leftHand'
  | 'rightUpperArm'
  | 'rightLowerArm'
  | 'rightHand'
  | 'leftUpperLeg'
  | 'leftLowerLeg'
  | 'leftFoot'
  | 'rightUpperLeg'
  | 'rightLowerLeg'
  | 'rightFoot';

export interface GarmentMountedPiece {
  bone: GarmentAttachBoneKey;
  group: THREE.Group;
  /** Local studio-space anchor relative to bone origin when assembled standalone */
  studioPos: THREE.Vector3;
  /** Default Euler orientation in studio pose */
  studioEuler?: THREE.Euler;
}

export interface BuiltGarmentAssembly {
  spec: GarmentTailoringSpec;
  /** Combined standalone preview group (for Object Maker / Vault thumbnail / Grounded view) */
  root: THREE.Group;
  /** Individual articulated sub-pieces keyed for bone mounting on live characters */
  pieces: GarmentMountedPiece[];
}

export function createGarmentMaterial(
  hex: string,
  kind: GarmentMaterialKind,
  opts: {
    roughnessBoost?: number;
    metalnessOverride?: number;
    doubleSided?: boolean;
    transparent?: boolean;
    opacity?: number;
    emissive?: string;
    emissiveIntensity?: number;
  } = {}
): THREE.MeshStandardMaterial {
  const finish = GARMENT_MATERIAL_FINISHES[kind] ?? GARMENT_MATERIAL_FINISHES.cotton;
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(hex || '#CBD5E1'),
    roughness: THREE.MathUtils.clamp(
      finish.roughness + (opts.roughnessBoost ?? 0),
      0.06,
      0.98
    ),
    metalness: opts.metalnessOverride ?? finish.metalness,
    side: opts.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
  });
  if (opts.emissive) {
    mat.emissive = new THREE.Color(opts.emissive);
    mat.emissiveIntensity = opts.emissiveIntensity ?? 0.35;
  }
  return mat;
}

interface ClothRing {
  y: number;
  rx: number;
  rz: number;
  ox?: number;
  oz?: number;
  /** Organic sinusoidal fold depth */
  foldAmp?: number;
  foldFreq?: number;
  /** Optional anterior neckline dip (positive lowers front center vertices along -Y) */
  frontDipY?: number;
}

/**
 * Generates a smooth, thick-edged organic tubular garment mesh lofted along a vertical ring array.
 * Supports elliptical cross-sections, cloth pleat ripples, front neckline scoops, and soft normals.
 */
function buildLoftedClothGeometry(
  rings: ClothRing[],
  radialSegs = 28,
  opts: { doubleSided?: boolean; addInnerLiningThickness?: number } = {}
): THREE.BufferGeometry {
  const nRings = rings.length;
  const cols = radialSegs;
  const thickness = opts.addInnerLiningThickness ?? 0;
  const ringStride = cols + 1;
  const totalOuterVerts = nRings * ringStride;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const sampleRingVertex = (
    ring: ClothRing,
    theta: number,
    radialOffset: number,
    out: THREE.Vector3
  ) => {
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    const fold =
      ring.foldAmp && ring.foldFreq
        ? Math.sin(theta * ring.foldFreq) * ring.foldAmp
        : 0;
    const rx = Math.max(0.004, ring.rx + radialOffset + fold);
    const rz = Math.max(0.004, ring.rz + radialOffset + fold);
    // +Z = front (theta = 0 -> x=0, z=+rz? Use x=sin(t)*rx, z=cos(t)*rz so theta=0 is front +Z!)
    const x = s * rx + (ring.ox ?? 0);
    const z = c * rz + (ring.oz ?? 0);
    // Front scoop dip peaks around theta = 0 (cos(theta) > 0)
    const frontFactor = Math.max(0, c);
    const dip = (ring.frontDipY ?? 0) * Math.pow(frontFactor, 1.8);
    out.set(x, ring.y - dip, z);
  };

  const vTmp = new THREE.Vector3();
  for (let r = 0; r < nRings; r++) {
    const ring = rings[r];
    const vCoord = r / Math.max(1, nRings - 1);
    for (let c = 0; c <= cols; c++) {
      const uCoord = c / cols;
      const theta = uCoord * Math.PI * 2;
      sampleRingVertex(ring, theta, 0, vTmp);
      positions.push(vTmp.x, vTmp.y, vTmp.z);
      uvs.push(uCoord, vCoord);
    }
  }

  for (let r = 0; r < nRings - 1; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * ringStride + c;
      const b = a + 1;
      const d = (r + 1) * ringStride + c;
      const e = d + 1;
      indices.push(a, b, d);
      indices.push(b, e, d);
    }
  }

  // Optional true inner shell + top/bottom hem thickness caps so openings look thick and crafted
  if (thickness > 0.001) {
    for (let r = 0; r < nRings; r++) {
      const ring = rings[r];
      const vCoord = r / Math.max(1, nRings - 1);
      for (let c = 0; c <= cols; c++) {
        const uCoord = c / cols;
        const theta = uCoord * Math.PI * 2;
        sampleRingVertex(ring, theta, -thickness, vTmp);
        positions.push(vTmp.x, vTmp.y, vTmp.z);
        uvs.push(uCoord, vCoord);
      }
    }
    // Inner faces (reversed winding pointing inward)
    for (let r = 0; r < nRings - 1; r++) {
      for (let c = 0; c < cols; c++) {
        const a = totalOuterVerts + r * ringStride + c;
        const b = a + 1;
        const d = totalOuterVerts + (r + 1) * ringStride + c;
        const e = d + 1;
        indices.push(a, d, b);
        indices.push(b, d, e);
      }
    }
    // Bottom rim bridge (r = 0, facing -Y) & Top rim bridge (r = nRings - 1, facing +Y)
    for (let c = 0; c < cols; c++) {
      const o0 = c;
      const o1 = c + 1;
      const i0 = totalOuterVerts + c;
      const i1 = totalOuterVerts + c + 1;
      indices.push(o0, i0, o1);
      indices.push(o1, i0, i1);

      const topO = (nRings - 1) * ringStride + c;
      const topI = totalOuterVerts + topO;
      indices.push(topO, topO + 1, topI);
      indices.push(topO + 1, topI + 1, topI);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.userData.ringCount = nRings;
  geo.userData.ringStride = ringStride;
  geo.userData.outerVertCount = totalOuterVerts;
  if (thickness > 0.001) {
    geo.userData.liningThickness = thickness;
  }
  return geo;
}

/**
 * Builds an anatomical sleeve tapered along a limb axis (-Y from shoulder/elbow joint down).
 */
function buildSleeveGroup(
  armLenUpper: number,
  armLenLower: number,
  armRadius: number,
  sleeveLen01: number,
  sleeveFit: number,
  fabricMat: THREE.MeshStandardMaterial,
  trimMat: THREE.MeshStandardMaterial,
  side: 'left' | 'right',
  kind: GarmentKind
): { upperGroup: THREE.Group; lowerGroup?: THREE.Group } {
  const upperGroup = new THREE.Group();
  upperGroup.name = `${side === 'left' ? 'L' : 'R'}_SleeveUpper`;

  if (sleeveLen01 <= 0.04) {
    return { upperGroup };
  }

  const fitMult = 1.18 + sleeveFit * 0.42;
  const shoulderCapR = armRadius * (fitMult + 0.18);
  const elbowR = armRadius * fitMult;
  const upperCoverage = THREE.MathUtils.clamp(sleeveLen01 / 0.5, 0, 1);
  const upperSleeveLen = Math.max(0.05, armLenUpper * upperCoverage);

  // Soft shoulder cap + upper sleeve tube extending downward (-Y)
  const rings: ClothRing[] = [
    { y: -upperSleeveLen, rx: THREE.MathUtils.lerp(shoulderCapR, elbowR, upperCoverage), rz: THREE.MathUtils.lerp(shoulderCapR, elbowR, upperCoverage), foldAmp: 0.0025, foldFreq: 5 },
    { y: -upperSleeveLen * 0.6, rx: THREE.MathUtils.lerp(shoulderCapR, elbowR, 0.5), rz: THREE.MathUtils.lerp(shoulderCapR, elbowR, 0.5), foldAmp: 0.002, foldFreq: 4 },
    { y: -upperSleeveLen * 0.2, rx: shoulderCapR * 1.02, rz: shoulderCapR * 1.02 },
    { y: 0.015, rx: shoulderCapR * 0.88, rz: shoulderCapR * 0.88 },
    { y: 0.036, rx: armRadius * 0.45, rz: armRadius * 0.45 },
  ];
  const upperGeo = buildLoftedClothGeometry(rings, 20, { addInnerLiningThickness: 0.005 });
  const upperMesh = new THREE.Mesh(upperGeo, fabricMat);
  upperMesh.castShadow = true;
  upperMesh.userData.isClothShell = true;
  upperMesh.userData.clothRole = 'sleeveUpper';
  upperGroup.add(upperMesh);

  // Cuff trim if sleeve ends on upper arm (short-sleeve t-shirt hem)
  if (sleeveLen01 <= 0.52) {
    const endR = THREE.MathUtils.lerp(shoulderCapR, elbowR, upperCoverage);
    const cuff = new THREE.Mesh(
      new THREE.TorusGeometry(endR * 0.99, 0.007, 8, 20),
      trimMat
    );
    cuff.rotation.x = Math.PI / 2;
    cuff.position.y = -upperSleeveLen;
    upperGroup.add(cuff);
    return { upperGroup };
  }

  // Forearm sleeve
  const lowerGroup = new THREE.Group();
  lowerGroup.name = `${side === 'left' ? 'L' : 'R'}_SleeveLower`;
  const lowerCov = THREE.MathUtils.clamp((sleeveLen01 - 0.5) / 0.5, 0.08, 1);
  const lowerLen = Math.max(0.04, armLenLower * lowerCov);
  const wristR = armRadius * (kind === 'dress' || kind === 'tunic' ? fitMult * 1.18 : 0.92 + Math.max(0, sleeveFit) * 0.25);

  const lowerRings: ClothRing[] = [
    { y: -lowerLen, rx: wristR, rz: wristR, foldAmp: 0.0025, foldFreq: 6 },
    { y: -lowerLen * 0.5, rx: THREE.MathUtils.lerp(elbowR, wristR, 0.5), rz: THREE.MathUtils.lerp(elbowR, wristR, 0.5), foldAmp: 0.002, foldFreq: 5 },
    { y: 0.01, rx: elbowR * 1.01, rz: elbowR * 1.01 },
  ];
  const lowerGeo = buildLoftedClothGeometry(lowerRings, 20, { addInnerLiningThickness: 0.005 });
  const lowerMesh = new THREE.Mesh(lowerGeo, fabricMat);
  lowerMesh.castShadow = true;
  lowerMesh.userData.isClothShell = true;
  lowerMesh.userData.clothRole = 'sleeveLower';
  lowerGroup.add(lowerMesh);

  const cuffBand = new THREE.Mesh(
    new THREE.CylinderGeometry(wristR * 1.03, wristR * 1.01, 0.026, 20, 1, false),
    trimMat
  );
  cuffBand.position.y = -lowerLen + 0.012;
  lowerGroup.add(cuffBand);

  return { upperGroup, lowerGroup };
}

/**
 * Builds a hollow-interior hat / helmet / crown so the character's skull sits cleanly INSIDE
 * the rim opening rather than balancing on top of the dome!
 */
function buildHollowHatOrHelmet(
  spec: GarmentTailoringSpec,
  m: GarmentFitMetrics
): THREE.Group {
  const grp = new THREE.Group();
  grp.name = `GarmentHead_${spec.kind}`;

  const primaryMat = createGarmentMaterial(spec.primaryColor, spec.materialKind);
  const secondaryMat = createGarmentMaterial(spec.secondaryColor, spec.materialKind === 'steel' ? 'leather' : spec.materialKind);
  const trimMat = createGarmentMaterial(spec.trimColor, spec.materialKind === 'cotton' ? 'gold' : spec.materialKind);
  const linerMat = new THREE.MeshStandardMaterial({
    color: '#1E1B18',
    roughness: 0.92,
    metalness: 0.02,
  });

  // Oval head proportions scaled cleanly with slight fit clearance
  const rBase = Math.max(m.headRx, m.headRz) * 1.06;
  const rxScale = (m.headRx * 1.06) / rBase;
  const rzScale = (m.headRz * 1.08) / rBase;
  const brimScale = THREE.MathUtils.clamp(spec.hatBrimWidth, 0.35, 1.5);

  // Origin Y = 0 sits at the inner brow/hatband line; skull rises to +headHeight*0.48 above Y=0
  // Every hat hollows upward inside to at least y = +0.105 * (m.headHeight/0.29)
  const hScale = m.headHeight / 0.29;
  const innerHoleR = rBase * 0.97;
  const innerCeilingY = 0.115 * hScale;

  if (spec.kind === 'thinCrown' || spec.kind === 'thickCrown') {
    const bandH = spec.kind === 'thickCrown' ? 0.068 * hScale : 0.026 * hScale;
    const pts = [
      new THREE.Vector2(innerHoleR * 0.96, 0),
      new THREE.Vector2(rBase * 1.03, 0),
      new THREE.Vector2(rBase * 1.07, bandH),
      new THREE.Vector2(innerHoleR * 0.99, bandH),
      new THREE.Vector2(innerHoleR * 0.96, 0),
    ];
    const bandGeo = new THREE.LatheGeometry(pts, 32);
    bandGeo.scale(rxScale, 1, rzScale);
    const bandMesh = new THREE.Mesh(bandGeo, primaryMat);
    bandMesh.castShadow = true;
    grp.add(bandMesh);

    if (spec.kind === 'thickCrown') {
      // Velvet cushion dome inside crown with clear hollow under-rim opening
      const cushPts = [
        new THREE.Vector2(innerHoleR * 0.88, bandH * 0.45),
        new THREE.Vector2(innerHoleR * 0.92, bandH * 1.08),
        new THREE.Vector2(rBase * 0.55, bandH * 1.42),
        new THREE.Vector2(0, bandH * 1.48),
      ];
      const cushGeo = new THREE.LatheGeometry(cushPts, 24);
      cushGeo.scale(rxScale, 1, rzScale);
      grp.add(new THREE.Mesh(cushGeo, createGarmentMaterial(spec.secondaryColor, 'velvet')));
    }

    const numPeaks = spec.kind === 'thickCrown' ? 8 : 6;
    const peakH = spec.kind === 'thickCrown' ? 0.072 * hScale : 0.044 * hScale;
    const peakCurve = new THREE.Shape();
    peakCurve.moveTo(-0.024, 0);
    peakCurve.quadraticCurveTo(-0.01, peakH * 0.55, 0, peakH);
    peakCurve.quadraticCurveTo(0.01, peakH * 0.55, 0.024, 0);
    peakCurve.closePath();
    const peakGeo = new THREE.ExtrudeGeometry(peakCurve, {
      depth: 0.011,
      bevelEnabled: true,
      bevelSize: 0.003,
      bevelThickness: 0.003,
      bevelSegments: 2,
    });
    peakGeo.translate(0, 0, -0.0055);
    const gemMat = createGarmentMaterial(spec.secondaryColor, 'gold', {
      roughnessBoost: -0.15,
      emissive: spec.secondaryColor,
      emissiveIntensity: 0.25,
    });

    for (let i = 0; i < numPeaks; i++) {
      const a = (i / numPeaks) * Math.PI * 2;
      const px = Math.sin(a) * rBase * 1.03 * rxScale;
      const pz = Math.cos(a) * rBase * 1.03 * rzScale;
      const peak = new THREE.Mesh(peakGeo, primaryMat);
      peak.position.set(px, bandH * 0.86, pz);
      peak.rotation.y = a;
      peak.rotation.x = -0.1;
      peak.castShadow = true;
      grp.add(peak);

      if (i % 2 === 0 || spec.kind === 'thickCrown') {
        const gem = new THREE.Mesh(new THREE.OctahedronGeometry(spec.kind === 'thickCrown' ? 0.016 : 0.011, 1), gemMat);
        gem.position.set(
          Math.sin(a) * rBase * 1.08 * rxScale,
          bandH * 0.52,
          Math.cos(a) * rBase * 1.08 * rzScale
        );
        gem.scale.set(1, 1.2, 0.65);
        gem.rotation.y = a;
        grp.add(gem);
      }
    }
    return grp;
  }

  if (spec.kind === 'baseballCap') {
    // True hollowed half-dome shell with curled inner sweatband
    const shellPts = [
      new THREE.Vector2(innerHoleR, 0.006),
      new THREE.Vector2(innerHoleR * 0.88, innerCeilingY * 0.68),
      new THREE.Vector2(rBase * 0.45, innerCeilingY * 0.96),
      new THREE.Vector2(0, innerCeilingY),
      new THREE.Vector2(0, innerCeilingY + 0.018),
      new THREE.Vector2(rBase * 0.52, innerCeilingY * 1.06),
      new THREE.Vector2(rBase * 0.96, innerCeilingY * 0.66),
      new THREE.Vector2(rBase * 1.06, 0.008),
      new THREE.Vector2(rBase * 1.03, 0),
      new THREE.Vector2(innerHoleR, 0.006),
    ];
    const domeGeo = new THREE.LatheGeometry(shellPts, 32);
    domeGeo.scale(rxScale, 1, rzScale);
    const dome = new THREE.Mesh(domeGeo, primaryMat);
    dome.castShadow = true;
    grp.add(dome);

    // Inner sweatband ring inside the head hole
    const sweatBand = new THREE.Mesh(
      new THREE.TorusGeometry(innerHoleR * 1.01, 0.012, 8, 28),
      linerMat
    );
    sweatBand.rotation.x = Math.PI / 2;
    sweatBand.scale.set(rxScale, rzScale, 1);
    sweatBand.position.y = 0.008;
    grp.add(sweatBand);

    // Top squatchee button
    const topBtn = new THREE.Mesh(new THREE.SphereGeometry(0.016, 12, 8), trimMat);
    topBtn.scale.set(1, 0.55, 1);
    topBtn.position.y = innerCeilingY + 0.019;
    grp.add(topBtn);

    // Curved front visor bill (smooth beveled Shape extruded with gentle downward droop)
    const billW = rBase * 1.04 * rxScale;
    const billLen = (0.11 + 0.06 * brimScale) * rzScale;
    const billShape = new THREE.Shape();
    billShape.moveTo(-billW * 0.92, 0);
    billShape.quadraticCurveTo(-billW * 0.85, billLen * 0.88, 0, billLen);
    billShape.quadraticCurveTo(billW * 0.85, billLen * 0.88, billW * 0.92, 0);
    billShape.quadraticCurveTo(0, -billLen * 0.14, -billW * 0.92, 0);

    const billGeo = new THREE.ExtrudeGeometry(billShape, {
      depth: 0.011,
      bevelEnabled: true,
      bevelSize: 0.004,
      bevelThickness: 0.004,
      bevelSegments: 2,
      curveSegments: 16,
    });
    billGeo.rotateX(Math.PI * 0.5);
    // Curve visor transversely (crown arch across X) & slight natural downward dip along Z
    const bPos = billGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < bPos.count; i++) {
      const vx = bPos.getX(i);
      const vy = bPos.getY(i);
      const vz = bPos.getZ(i);
      const arch = -Math.pow(vx / Math.max(0.04, billW), 2) * 0.024;
      const droop = -Math.max(0, vz) * 0.09;
      bPos.setY(i, vy + arch + droop);
    }
    billGeo.computeVertexNormals();
    const bill = new THREE.Mesh(billGeo, secondaryMat);
    bill.position.set(0, 0.014, rBase * 0.88 * rzScale);
    bill.castShadow = true;
    grp.add(bill);
    return grp;
  }

  if (spec.kind === 'wideBrimHat' || spec.kind === 'fedora' || spec.kind === 'wizardHat') {
    const isWizard = spec.kind === 'wizardHat';
    const isFedora = spec.kind === 'fedora';
    const crownTop = isWizard ? 0.34 * hScale : isFedora ? 0.14 * hScale : 0.15 * hScale;
    const brimOuter = rBase * (isFedora ? 1.48 : 1.78 * brimScale);

    // Outer crown + curved brim + true upward hollow head cavity inside!
    const shellPts: THREE.Vector2[] = [
      // Inner ceiling & cavity wall so skull sits cleanly INSIDE
      new THREE.Vector2(0, innerCeilingY),
      new THREE.Vector2(innerHoleR * 0.88, innerCeilingY * 0.86),
      new THREE.Vector2(innerHoleR, 0.004),
      // Underside brim sweeping outward organically
      new THREE.Vector2(rBase * 1.28, -0.006),
      new THREE.Vector2(brimOuter * 0.98, 0.006),
      // Rounded rolled outer brim edge
      new THREE.Vector2(brimOuter, 0.016),
      // Upper brim curving back to crown base
      new THREE.Vector2(rBase * 1.24, 0.014),
      new THREE.Vector2(rBase * 1.07, 0.025),
    ];
    if (isWizard) {
      shellPts.push(
        new THREE.Vector2(rBase * 0.84, crownTop * 0.36),
        new THREE.Vector2(rBase * 0.45, crownTop * 0.72),
        new THREE.Vector2(rBase * 0.14, crownTop * 0.96),
        new THREE.Vector2(0, crownTop)
      );
    } else if (isFedora) {
      shellPts.push(
        new THREE.Vector2(rBase * 0.96, crownTop * 0.65),
        new THREE.Vector2(rBase * 0.82, crownTop * 0.98),
        new THREE.Vector2(rBase * 0.56, crownTop * 0.88), // classic center crease dip
        new THREE.Vector2(0, crownTop * 0.85)
      );
    } else {
      shellPts.push(
        new THREE.Vector2(rBase * 0.98, crownTop * 0.62),
        new THREE.Vector2(rBase * 0.78, crownTop * 0.95),
        new THREE.Vector2(0, crownTop)
      );
    }

    const hatGeo = new THREE.LatheGeometry(shellPts, 36);
    hatGeo.scale(rxScale, 1, rzScale);

    // Organic vertex waves on brim + bent tip on wizard hat + front pinch on fedora
    const pos = hatGeo.attributes.position as THREE.BufferAttribute;
    const waveAmt = THREE.MathUtils.clamp(spec.drapeWave, 0, 1);
    for (let i = 0; i < pos.count; i++) {
      let vx = pos.getX(i);
      let vy = pos.getY(i);
      let vz = pos.getZ(i);
      const radial = Math.hypot(vx, vz);
      const brimT = THREE.MathUtils.clamp((radial - rBase * 1.06) / Math.max(0.05, brimOuter - rBase), 0, 1);
      if (brimT > 0.02) {
        const ang = Math.atan2(vz, vx);
        const ripple =
          Math.sin(ang * 2) * 0.016 * (0.5 + waveAmt * 0.6) +
          Math.cos(ang * 3) * 0.008 * waveAmt;
        // Fedora front snap-brim dip
        const frontDip = isFedora ? Math.max(0, vz / Math.max(0.05, radial)) * -0.024 : 0;
        vy += (ripple + frontDip) * brimT;
      }
      if (isWizard && vy > innerCeilingY * 0.95) {
        const tipT = THREE.MathUtils.clamp((vy - innerCeilingY * 0.95) / Math.max(0.08, crownTop - innerCeilingY), 0, 1);
        vz -= Math.pow(tipT, 1.7) * 0.14;
        vx += Math.pow(tipT, 1.9) * 0.055;
      }
      if (isFedora && vy > crownTop * 0.55 && vz > 0 && radial > rBase * 0.45) {
        // Subtle front crown dimple pinch
        vx *= 1 - 0.16 * (vz / Math.max(0.05, radial));
      }
      pos.setXYZ(i, vx, vy, vz);
    }
    hatGeo.computeVertexNormals();
    const hatMesh = new THREE.Mesh(hatGeo, primaryMat);
    hatMesh.castShadow = true;
    grp.add(hatMesh);

    // Hat ribbon band + dark inner sweatband
    const bandGeo = new THREE.CylinderGeometry(
      rBase * 1.045,
      rBase * 1.08,
      0.032,
      28,
      1,
      true
    );
    bandGeo.scale(rxScale, 1, rzScale);
    const band = new THREE.Mesh(bandGeo, secondaryMat);
    band.position.y = 0.036;
    grp.add(band);

    const sweat = new THREE.Mesh(new THREE.TorusGeometry(innerHoleR, 0.01, 8, 28), linerMat);
    sweat.rotation.x = Math.PI / 2;
    sweat.scale.set(rxScale, rzScale, 1);
    sweat.position.y = 0.008;
    grp.add(sweat);

    if (spec.hasFeather) {
      grp.add(buildCurvedFeather(trimMat, rBase * rxScale, 0.045));
    }
    return grp;
  }

  if (spec.kind === 'chefsHat') {
    // Tall hollow linen collar cylinder + pleated poofy toque mushroom crown
    const collarH = 0.095 * hScale;
    const collarGeo = buildLoftedClothGeometry(
      [
        { y: 0, rx: rBase * 1.04 * rxScale, rz: rBase * 1.04 * rzScale },
        { y: collarH, rx: rBase * 1.07 * rxScale, rz: rBase * 1.07 * rzScale },
      ],
      28,
      { addInnerLiningThickness: 0.008 }
    );
    const collar = new THREE.Mesh(collarGeo, secondaryMat);
    collar.castShadow = true;
    grp.add(collar);

    const toqueRings: ClothRing[] = [
      { y: collarH * 0.92, rx: rBase * 1.05 * rxScale, rz: rBase * 1.05 * rzScale, foldAmp: 0.006, foldFreq: 12 },
      { y: collarH + 0.055 * hScale, rx: rBase * 1.38 * rxScale, rz: rBase * 1.36 * rzScale, foldAmp: 0.012 * (0.4 + spec.drapeWave * 0.6), foldFreq: 12 },
      { y: collarH + 0.13 * hScale, rx: rBase * 1.44 * rxScale, rz: rBase * 1.42 * rzScale, foldAmp: 0.014 * (0.4 + spec.drapeWave * 0.6), foldFreq: 12 },
      { y: collarH + 0.185 * hScale, rx: rBase * 1.05 * rxScale, rz: rBase * 1.05 * rzScale, foldAmp: 0.008, foldFreq: 12 },
      { y: collarH + 0.21 * hScale, rx: 0.008, rz: 0.008 },
    ];
    const puffGeo = buildLoftedClothGeometry(toqueRings, 36);
    const puff = new THREE.Mesh(puffGeo, primaryMat);
    puff.castShadow = true;
    grp.add(puff);
    return grp;
  }

  if (spec.kind === 'knightHelmet' || spec.kind === 'hornedHelmet') {
    const isHorned = spec.kind === 'hornedHelmet';
    // Curved steel dome hollowed cleanly over upper head & cheeks
    const domePts = [
      new THREE.Vector2(0, innerCeilingY + 0.025),
      new THREE.Vector2(innerHoleR * 0.94, innerCeilingY * 0.85),
      new THREE.Vector2(innerHoleR * 1.03, -0.02),
      new THREE.Vector2(rBase * 1.13, -0.022),
      new THREE.Vector2(rBase * 1.12, 0.085 * hScale),
      new THREE.Vector2(rBase * 0.82, 0.16 * hScale),
      new THREE.Vector2(0, 0.195 * hScale),
    ];
    const domeGeo = new THREE.LatheGeometry(domePts, 32);
    domeGeo.scale(rxScale, 1, rzScale);
    const dome = new THREE.Mesh(domeGeo, primaryMat);
    dome.castShadow = true;
    grp.add(dome);

    // Brow trim ring
    const browRing = new THREE.Mesh(
      new THREE.TorusGeometry(rBase * 1.12, 0.011, 8, 32),
      secondaryMat
    );
    browRing.rotation.x = Math.PI / 2;
    browRing.scale.set(rxScale, rzScale, 1);
    browRing.position.y = 0.008;
    grp.add(browRing);

    if (isHorned) {
      // Riveted nasal guard + curved organic ox horns
      const noseGuard = new THREE.Mesh(
        new THREE.CylinderGeometry(0.012, 0.009, 0.085 * hScale, 8),
        secondaryMat
      );
      noseGuard.position.set(0, -0.025 * hScale, rBase * 1.13 * rzScale);
      noseGuard.scale.set(1.2, 1, 0.55);
      grp.add(noseGuard);

      ([-1, 1] as const).forEach((s) => {
        const hornCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(s * rBase * 1.02 * rxScale, 0.05 * hScale, 0),
          new THREE.Vector3(s * rBase * 1.48 * rxScale, 0.08 * hScale, 0.03),
          new THREE.Vector3(s * rBase * 1.72 * rxScale, 0.17 * hScale, 0.06),
          new THREE.Vector3(s * rBase * 1.56 * rxScale, 0.27 * hScale, 0.04),
        ]);
        const hornGeo = buildTaperedTubeGeometry(hornCurve, 18, 0.032, 0.006, 12);
        const horn = new THREE.Mesh(hornGeo, createGarmentMaterial(spec.secondaryColor, 'cotton', { roughnessBoost: -0.25 }));
        horn.castShadow = true;
        grp.add(horn);
      });
    } else {
      // Hinged knight visor wrapping cheeks & nose with breathable eye slit
      const visorPivot = new THREE.Group();
      visorPivot.position.set(0, 0.015, 0);
      visorPivot.rotation.x = -spec.visorOpen * 0.9;
      const visorArc = buildLoftedClothGeometry(
        [
          { y: -0.095 * hScale, rx: rBase * 1.14 * rxScale, rz: rBase * 1.18 * rzScale },
          { y: -0.045 * hScale, rx: rBase * 1.16 * rxScale, rz: rBase * 1.24 * rzScale },
          { y: 0.015 * hScale, rx: rBase * 1.14 * rxScale, rz: rBase * 1.2 * rzScale },
        ],
        22,
        { doubleSided: true }
      );
      // Trim back half of visor so only front/cheeks close and chin stays open
      const vPos = visorArc.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < vPos.count; i++) {
        if (vPos.getZ(i) < -rBase * 0.12) {
          vPos.setZ(i, -rBase * 0.12);
        }
      }
      visorArc.computeVertexNormals();
      const visorMesh = new THREE.Mesh(visorArc, secondaryMat);
      visorMesh.castShadow = true;
      visorPivot.add(visorMesh);
      grp.add(visorPivot);

      // Steel center crest ridge
      const crest = new THREE.Mesh(
        new THREE.TorusGeometry(rBase * 1.14 * rzScale, 0.014, 8, 20, Math.PI * 0.85),
        secondaryMat
      );
      crest.rotation.y = Math.PI / 2;
      crest.rotation.z = 0.25;
      crest.position.y = 0.02;
      grp.add(crest);

      if (spec.hasFeather) {
        grp.add(buildCurvedFeather(trimMat, 0.0, 0.17 * hScale, true));
      }
    }
    return grp;
  }

  if (spec.kind === 'spaceHelmet') {
    // Open pressurized lower neck seal + smooth rounded white shell + tinted transparent visor
    const neckRing = new THREE.Mesh(
      new THREE.TorusGeometry(rBase * 1.08, 0.022, 10, 32),
      secondaryMat
    );
    neckRing.rotation.x = Math.PI / 2;
    neckRing.scale.set(rxScale, rzScale, 1);
    neckRing.position.y = -0.065 * hScale;
    grp.add(neckRing);

    const shellPts = [
      new THREE.Vector2(innerHoleR * 1.04, -0.06),
      new THREE.Vector2(innerHoleR * 1.06, innerCeilingY + 0.03),
      new THREE.Vector2(0, innerCeilingY + 0.045),
      new THREE.Vector2(0, 0.21 * hScale),
      new THREE.Vector2(rBase * 1.18, 0.16 * hScale),
      new THREE.Vector2(rBase * 1.32, 0.04 * hScale),
      new THREE.Vector2(rBase * 1.24, -0.06),
    ];
    const shellGeo = new THREE.LatheGeometry(shellPts, 32, Math.PI * 0.42, Math.PI * 1.16);
    shellGeo.scale(rxScale, 1, rzScale);
    const shell = new THREE.Mesh(shellGeo, primaryMat);
    shell.castShadow = true;
    grp.add(shell);

    const visorMat = new THREE.MeshPhysicalMaterial({
      color: spec.secondaryColor || '#38BDF8',
      roughness: 0.08,
      metalness: 0.15,
      transparent: true,
      opacity: THREE.MathUtils.clamp(0.45 + (1 - spec.visorOpen) * 0.28, 0.25, 0.78),
      clearcoat: 1,
      clearcoatRoughness: 0.05,
    });
    const visorGeo = new THREE.SphereGeometry(rBase * 1.24, 24, 18, -Math.PI * 0.44, Math.PI * 0.88, Math.PI * 0.16, Math.PI * 0.68);
    visorGeo.scale(rxScale, 0.92, rzScale);
    const visor = new THREE.Mesh(visorGeo, visorMat);
    visor.position.y = 0.03 * hScale;
    visor.rotation.y = Math.PI / 2;
    grp.add(visor);
    return grp;
  }

  // Fallback wide-brimmed hollow hat
  return grp;
}

function buildTaperedTubeGeometry(
  curve: THREE.Curve<THREE.Vector3>,
  tubularSegs: number,
  rStart: number,
  rEnd: number,
  radialSegs = 10
): THREE.BufferGeometry {
  const frames = curve.computeFrenetFrames(tubularSegs, false);
  const pts = curve.getPoints(tubularSegs);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const p = new THREE.Vector3();
  const v = new THREE.Vector3();

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    const r = THREE.MathUtils.lerp(rStart, rEnd, Math.pow(t, 0.75));
    const N = frames.normals[i];
    const B = frames.binormals[i];
    p.copy(pts[i]);
    for (let j = 0; j <= radialSegs; j++) {
      const th = (j / radialSegs) * Math.PI * 2;
      v.copy(p)
        .addScaledVector(N, Math.cos(th) * r)
        .addScaledVector(B, Math.sin(th) * r);
      positions.push(v.x, v.y, v.z);
      uvs.push(j / radialSegs, t);
    }
  }
  const stride = radialSegs + 1;
  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const d = (i + 1) * stride + j;
      const e = d + 1;
      indices.push(a, d, b);
      indices.push(b, d, e);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildCurvedFeather(
  mat: THREE.MeshStandardMaterial,
  xOffset: number,
  yOffset: number,
  centerPlume = false
): THREE.Group {
  const f = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(0.036, 0.08, 0.022, 0.19);
  shape.quadraticCurveTo(0.008, 0.24, -0.008, 0.22);
  shape.quadraticCurveTo(-0.026, 0.14, -0.006, 0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.008,
    bevelEnabled: true,
    bevelSize: 0.003,
    bevelThickness: 0.003,
    bevelSegments: 2,
    curveSegments: 12,
  });
  // Bend feather backward organically
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const t = THREE.MathUtils.clamp(vy / 0.22, 0, 1);
    pos.setZ(i, vz - Math.pow(t, 1.8) * 0.11);
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  if (centerPlume) {
    mesh.rotation.y = Math.PI / 2;
    mesh.position.set(0, yOffset, -0.02);
  } else {
    mesh.position.set(xOffset, yOffset, 0.01);
    mesh.rotation.z = -0.35;
  }
  f.add(mesh);
  return f;
}

/**
 * Contoured face eye mask curving smoothly over temples, cheekbones & nose bridge.
 */
function buildBlackMaskGroup(spec: GarmentTailoringSpec, m: GarmentFitMetrics): THREE.Group {
  const grp = new THREE.Group();
  grp.name = 'GarmentMask_BlackMask';
  const mat = createGarmentMaterial(spec.primaryColor, spec.materialKind);
  const shape = new THREE.Shape();
  const w = m.headRx * 0.86;
  const h = 0.038 * (0.65 + spec.strapWidth * 0.55);

  shape.moveTo(-w, 0);
  shape.quadraticCurveTo(-w * 0.6, h * 1.15, -w * 0.2, h * 0.85);
  shape.quadraticCurveTo(0, h * 0.45, w * 0.2, h * 0.85);
  shape.quadraticCurveTo(w * 0.6, h * 1.15, w, 0);
  shape.quadraticCurveTo(w * 0.6, -h * 1.05, 0, -h * 0.42);
  shape.quadraticCurveTo(-w * 0.6, -h * 1.05, -w, 0);
  shape.closePath();

  // Dual eye cutouts
  ([-1, 1] as const).forEach((s) => {
    const hole = new THREE.Path();
    const cx = s * w * 0.42;
    const rx = w * 0.22;
    const ry = h * 0.42;
    hole.ellipse(cx, h * 0.04, rx, ry, 0, Math.PI * 2, true, 0);
    shape.holes.push(hole);
  });

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.008,
    bevelEnabled: true,
    bevelSize: 0.003,
    bevelThickness: 0.003,
    bevelSegments: 2,
    curveSegments: 16,
  });
  // Wrap curved face cylinder radius so mask hugs cheeks cleanly
  const rFace = m.headRz * 1.05;
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const ang = vx / Math.max(0.08, rFace);
    const rr = rFace + vz;
    pos.setXYZ(i, Math.sin(ang) * rr, vy, Math.cos(ang) * rr - rFace);
  }
  geo.computeVertexNormals();
  const maskMesh = new THREE.Mesh(geo, mat);
  grp.add(maskMesh);

  // Rear tie band around skull
  const tie = new THREE.Mesh(
    new THREE.TorusGeometry(rFace * 0.99, 0.006 * (0.6 + spec.strapWidth * 0.6), 6, 28, Math.PI * 1.35),
    mat
  );
  tie.rotation.x = Math.PI / 2;
  tie.rotation.z = Math.PI * 0.82;
  tie.position.set(0, 0, -rFace);
  grp.add(tie);
  return grp;
}

/**
 * Curved multi-rib organic back cape/cloak wrapping smoothly around shoulders & draping
 * with gentle S-curve folds down the back (NO flat cardboard!).
 */
function buildDrapedCapeGroup(spec: GarmentTailoringSpec, m: GarmentFitMetrics): THREE.Group {
  const grp = new THREE.Group();
  grp.name = 'GarmentBack_DrapedCape';

  const capeMat = createGarmentMaterial(spec.primaryColor, spec.materialKind, { doubleSided: true });
  const trimMat = createGarmentMaterial(spec.secondaryColor, 'gold');

  const capeLen = THREE.MathUtils.clamp(
    (m.torsoHeight + m.pelvisHeight) * (0.68 + spec.hemLength * 0.58),
    0.34,
    1.15
  );
  const topW = m.chestRx * 1.14;
  const botW = topW * (1.28 + Math.max(0, spec.hemFlare) * 0.85);
  const rows = 18;
  const cols = 20;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r <= rows; r++) {
    const rt = r / rows; // 0 = neck/shoulder yoke, 1 = bottom hem
    // Y drops down along torso/hips
    const y = -rt * capeLen;
    // Horseshoe arc starts wrapping around sides (theta from PI*0.42 to PI*1.58)
    const spanAngle = THREE.MathUtils.lerp(Math.PI * 1.18, Math.PI * 0.82, Math.pow(rt, 0.7));
    const widthX = THREE.MathUtils.lerp(topW, botW, Math.pow(rt, 0.85));
    const depthZ = THREE.MathUtils.lerp(m.chestRz * 1.06, m.hipRz * 1.65 + rt * 0.14, rt);

    for (let c = 0; c <= cols; c++) {
      const ct = c / cols;
      // Centered behind spine (-Z = angle PI)
      const angle = Math.PI + (ct - 0.5) * spanAngle;
      const wave =
        Math.sin((ct - 0.5) * Math.PI * 5) *
        (0.012 + spec.drapeWave * 0.032) *
        Math.pow(rt, 0.9);
      const px = Math.sin(angle) * (widthX + wave * 0.35);
      // Curved outward flow away from lower back & legs
      const sCurveZ = -Math.sin(rt * Math.PI * 0.55) * 0.065;
      const pz = Math.cos(angle) * depthZ + sCurveZ + wave;
      positions.push(px, y, pz);
      uvs.push(ct, rt);
    }
  }

  const stride = cols + 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * stride + c;
      const b = a + 1;
      const d = (r + 1) * stride + c;
      const e = d + 1;
      indices.push(a, d, b);
      indices.push(b, d, e);
    }
  }

  const capeGeo = new THREE.BufferGeometry();
  capeGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  capeGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  capeGeo.setIndex(indices);
  capeGeo.computeVertexNormals();
  capeGeo.userData.isCapeGrid = true;
  capeGeo.userData.gridRows = rows + 1;
  capeGeo.userData.gridCols = stride;

  const capeMesh = new THREE.Mesh(capeGeo, capeMat);
  capeMesh.castShadow = true;
  capeMesh.receiveShadow = true;
  capeMesh.userData.isClothShell = true;
  capeMesh.userData.clothRole = 'cape';
  grp.add(capeMesh);

  // Soft folded shoulder mantle collar & clasp medallions
  if (spec.hasCollar) {
    const mantleGeo = buildLoftedClothGeometry(
      [
        { y: -0.055, rx: m.chestRx * 1.16, rz: m.chestRz * 1.12, foldAmp: 0.005, foldFreq: 8 },
        { y: 0.008, rx: m.neckRadius * 1.48, rz: m.neckRadius * 1.42 },
      ],
      24,
      { addInnerLiningThickness: 0.006 }
    );
    const mantle = new THREE.Mesh(mantleGeo, capeMat);
    mantle.castShadow = true;
    mantle.userData.isClothShell = true;
    mantle.userData.clothRole = 'collar';
    grp.add(mantle);
  }

  ([-1, 1] as const).forEach((s) => {
    const clasp = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.01, 14), trimMat);
    clasp.rotation.x = Math.PI / 2;
    clasp.position.set(s * m.chestRx * 0.56, -0.025, m.chestRz * 0.96);
    grp.add(clasp);
  });

  const chainCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-m.chestRx * 0.56, -0.025, m.chestRz * 0.96),
    new THREE.Vector3(0, -0.055, m.chestRz * 1.06),
    new THREE.Vector3(m.chestRx * 0.56, -0.025, m.chestRz * 0.96),
  ]);
  const chainMesh = new THREE.Mesh(new THREE.TubeGeometry(chainCurve, 12, 0.0055, 6, false), trimMat);
  grp.add(chainMesh);

  return grp;
}

/**
 * Ergonomic curved explorer backpack with top sleeping bedroll, pocket flap & shoulder straps.
 */
function buildBackpackGroup(spec: GarmentTailoringSpec, m: GarmentFitMetrics): THREE.Group {
  const grp = new THREE.Group();
  grp.name = 'GarmentBack_Backpack';
  const primMat = createGarmentMaterial(spec.primaryColor, spec.materialKind);
  const secMat = createGarmentMaterial(spec.secondaryColor, spec.materialKind);
  const brassMat = createGarmentMaterial(spec.trimColor, 'gold');

  const pw = Math.max(0.18, m.chestRx * 1.25);
  const ph = Math.max(0.24, m.torsoHeight * 0.85);
  const pd = Math.max(0.11, m.chestRz * 0.92);

  // Curved main pack sack using lofted rounded squircle rings
  const sackGeo = buildLoftedClothGeometry(
    [
      { y: -ph * 0.5, rx: pw * 0.44, rz: pd * 0.44 },
      { y: -ph * 0.25, rx: pw * 0.52, rz: pd * 0.54 },
      { y: ph * 0.22, rx: pw * 0.5, rz: pd * 0.52 },
      { y: ph * 0.48, rx: pw * 0.4, rz: pd * 0.42 },
      { y: ph * 0.52, rx: 0.01, rz: 0.01 },
    ],
    22
  );
  const sack = new THREE.Mesh(sackGeo, primMat);
  sack.position.set(0, -ph * 0.45, -(m.chestRz + pd * 0.48));
  sack.castShadow = true;
  grp.add(sack);

  // Rounded top flap
  const flap = new THREE.Mesh(new THREE.SphereGeometry(pw * 0.48, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), secMat);
  flap.scale.set(1.06, 0.45, (pd / pw) * 1.15);
  flap.position.set(0, -ph * 0.06, -(m.chestRz + pd * 0.48));
  flap.castShadow = true;
  grp.add(flap);

  // Top sleeping bedroll
  const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, pw * 1.08, 16), secMat);
  roll.rotation.z = Math.PI / 2;
  roll.position.set(0, 0.045, -(m.chestRz + pd * 0.36));
  roll.castShadow = true;
  grp.add(roll);

  if (spec.hasPockets) {
    const frontPocket = new THREE.Mesh(
      buildLoftedClothGeometry(
        [
          { y: -0.055, rx: pw * 0.34, rz: 0.032 },
          { y: 0.055, rx: pw * 0.32, rz: 0.03 },
          { y: 0.062, rx: 0.008, rz: 0.008 },
        ],
        16
      ),
      secMat
    );
    frontPocket.position.set(0, -ph * 0.62, -(m.chestRz + pd * 0.96));
    grp.add(frontPocket);
  }

  // Contoured shoulder straps arching from pack back over shoulders to ribcage
  const strapR = 0.008 + spec.strapWidth * 0.01;
  ([-1, 1] as const).forEach((s) => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * pw * 0.32, -ph * 0.1, -(m.chestRz + 0.02)),
      new THREE.Vector3(s * m.chestRx * 0.72, 0.035, 0),
      new THREE.Vector3(s * m.chestRx * 0.76, -ph * 0.45, m.chestRz * 0.98),
      new THREE.Vector3(s * pw * 0.38, -ph * 0.85, -(m.chestRz + 0.01)),
    ]);
    const strap = new THREE.Mesh(new THREE.TubeGeometry(curve, 18, strapR, 8, false), brassMat);
    grp.add(strap);
  });

  return grp;
}

/**
 * Contoured Belt (thin cord <-> heavy armored utility belt) hugging hips/waist cleanly.
 */
function buildBeltGroup(spec: GarmentTailoringSpec, m: GarmentFitMetrics): THREE.Group {
  const grp = new THREE.Group();
  grp.name = 'GarmentBelt';
  const strapMat = createGarmentMaterial(spec.primaryColor, spec.materialKind);
  const buckleMat = createGarmentMaterial(spec.secondaryColor, 'gold');
  const pouchMat = createGarmentMaterial(spec.trimColor, 'leather');

  const beltH = THREE.MathUtils.lerp(0.022, 0.088, spec.beltThickness);
  const rx = m.waistRx * 1.12;
  const rz = m.waistRz * 1.16;

  const strapGeo = buildLoftedClothGeometry(
    [
      { y: -beltH * 0.5, rx: rx * 1.01, rz: rz * 1.01 },
      { y: 0, rx: rx * 1.03, rz: rz * 1.03 },
      { y: beltH * 0.5, rx: rx * 1.01, rz: rz * 1.01 },
    ],
    28,
    { addInnerLiningThickness: 0.008 }
  );
  const strap = new THREE.Mesh(strapGeo, strapMat);
  strap.castShadow = true;
  strap.userData.isClothShell = true;
  strap.userData.clothRole = 'belt';
  grp.add(strap);

  // Curved brass/iron belt buckle resting flush on front +Z
  const bShape = new THREE.Shape();
  const bw = beltH * 0.78;
  const bh = beltH * 0.68;
  bShape.moveTo(-bw, -bh);
  bShape.lineTo(bw, -bh);
  bShape.lineTo(bw, bh);
  bShape.lineTo(-bw, bh);
  bShape.closePath();
  const bHole = new THREE.Path();
  bHole.moveTo(-bw * 0.58, -bh * 0.55);
  bHole.lineTo(-bw * 0.58, bh * 0.55);
  bHole.lineTo(bw * 0.58, bh * 0.55);
  bHole.lineTo(bw * 0.58, -bh * 0.55);
  bHole.closePath();
  bShape.holes.push(bHole);

  const bGeo = new THREE.ExtrudeGeometry(bShape, {
    depth: 0.012,
    bevelEnabled: true,
    bevelSize: 0.004,
    bevelThickness: 0.004,
    bevelSegments: 2,
  });
  const buckle = new THREE.Mesh(bGeo, buckleMat);
  buckle.position.set(0, 0, rz * 1.01);
  grp.add(buckle);

  if (spec.hasPockets) {
    ([-1, 1] as const).forEach((s) => {
      const pouch = new THREE.Mesh(
        buildLoftedClothGeometry(
          [
            { y: -0.036, rx: 0.038, rz: 0.025 },
            { y: 0.026, rx: 0.036, rz: 0.024 },
            { y: 0.032, rx: 0.008, rz: 0.008 },
          ],
          14
        ),
        pouchMat
      );
      pouch.position.set(s * rx * 0.92, -beltH * 0.25, rz * 0.25);
      pouch.rotation.z = s * 0.08;
      grp.add(pouch);
    });
  }

  return grp;
}

/**
 * Full Tops, Dresses, Armor & Aprons builder with chest contour, neckline scoop, collar,
 * buttons, pockets, armor plates, and articulated sleeves.
 */
function buildUpperGarmentPieces(
  spec: GarmentTailoringSpec,
  m: GarmentFitMetrics
): GarmentMountedPiece[] {
  const pieces: GarmentMountedPiece[] = [];
  const primMat = createGarmentMaterial(spec.primaryColor, spec.materialKind);
  const secMat = createGarmentMaterial(spec.secondaryColor, spec.materialKind === 'steel' ? 'leather' : spec.materialKind);
  const trimMat = createGarmentMaterial(spec.trimColor, spec.materialKind === 'cotton' ? 'cotton' : 'gold');

  const chestGroup = new THREE.Group();
  chestGroup.name = `GarmentTop_${spec.kind}`;

  const fitAdd = THREE.MathUtils.clamp(spec.bodyFit, -0.25, 1.0) * 0.048;
  const chestRx = m.chestRx + 0.024 + fitAdd;
  const chestRz = m.chestRz + 0.022 + fitAdd * 0.85;
  const waistRx = m.waistRx + 0.02 + fitAdd * 0.9;
  const waistRz = m.waistRz + 0.018 + fitAdd * 0.78;
  const neckHoleScale = THREE.MathUtils.lerp(0.98, 1.32, spec.neckOpening);
  const neckRx = Math.min(chestRx * 0.48, m.neckRadius * neckHoleScale);
  const neckRz = Math.min(chestRz * 0.78, m.neckRadius * neckHoleScale * 0.95);
  const frontDip = THREE.MathUtils.lerp(0.015, 0.08, spec.neckOpening);

  const hemLenNorm = THREE.MathUtils.clamp(spec.hemLength, 0.25, 1.45);
  const torsoTopY = m.torsoHeight * 0.78; // collar height at neck base above chest joint
  const waistY = -m.torsoHeight * 0.42;
  const hemBottomY =
    waistY - (hemLenNorm - 0.55) * (spec.kind === 'dress' ? 0.65 : 0.42);
  const flareAdd = spec.hemFlare * (spec.kind === 'dress' ? 0.24 : 0.095);
  const hemRx = Math.max(waistRx * 0.75, waistRx + flareAdd);
  const hemRz = Math.max(waistRz * 0.75, waistRz + flareAdd * 0.95);
  const drapeAmp = spec.kind === 'dress' || spec.kind === 'tunic' ? 0.008 + spec.drapeWave * 0.016 : 0.003;

  if (spec.kind === 'blacksmithApron') {
    // Sculpted thick curved leather apron covering chest bib -> waist -> thighs with full grid subdivision
    // (avoids flat chord sag across chest/belly & bends smoothly with torso/hips collision)
    const rows = 16;
    const cols = 14;
    const stride = cols + 1;
    const outerVertCount = (rows + 1) * stride;
    const leatherThick = 0.008;

    const topY = torsoTopY * 0.80;
    const bottomY = hemBottomY;
    const totalH = Math.max(0.25, topY - bottomY);
    const waistRt = THREE.MathUtils.clamp((topY - waistY) / totalH, 0.25, 0.72);

    const bibHalfAng = 0.74;
    const waistHalfAng = 1.12;
    const hemHalfAng = 1.18;

    const chestRadX = Math.max(chestRx * 1.08, waistRx * 1.06);
    const chestRadZ = Math.max(chestRz * 1.24, waistRz * 1.22);
    const waistRadX = Math.max(waistRx, m.hipRx) * 1.09;
    const waistRadZ = Math.max(waistRz, m.hipRz) * 1.22;
    const hemRadX = Math.max(hemRx, waistRadX) * 1.14;
    const hemRadZ = Math.max(hemRz, waistRadZ) * 1.22;

    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const sampleApronPoint = (rt: number, ct: number, offset: number): [number, number, number] => {
      const u = (ct - 0.5) * 2; // -1 .. +1
      const yBase = THREE.MathUtils.lerp(topY, bottomY, rt);
      // Graceful arch cutout along bottom hem and soft bib scoop at top
      const hemDip = Math.cos(u * Math.PI * 0.5) * 0.026 * Math.pow(rt, 1.5);
      const y = yBase - hemDip;

      let rx: number;
      let rz: number;
      let maxAng: number;
      if (rt <= waistRt) {
        const k = rt / Math.max(1e-4, waistRt);
        // Subtle inward waist shaping around chest-to-apron transition
        const sk = THREE.MathUtils.smoothstep(k, 0, 1);
        rx = THREE.MathUtils.lerp(chestRadX, waistRadX, sk);
        rz = THREE.MathUtils.lerp(chestRadZ, waistRadZ, sk);
        maxAng = THREE.MathUtils.lerp(bibHalfAng, waistHalfAng, Math.pow(k, 0.85));
      } else {
        const k = (rt - waistRt) / Math.max(1e-4, 1 - waistRt);
        const sk = THREE.MathUtils.smoothstep(k, 0, 1);
        rx = THREE.MathUtils.lerp(waistRadX, hemRadX, sk);
        rz = THREE.MathUtils.lerp(waistRadZ, hemRadZ, sk);
        maxAng = THREE.MathUtils.lerp(waistHalfAng, hemHalfAng, k);
      }

      const theta = u * maxAng;
      const belowWaist = THREE.MathUtils.clamp((rt - waistRt) / Math.max(0.1, 1 - waistRt), 0, 1);
      const leatherWave =
        Math.sin(u * Math.PI * 2.5) * (0.004 + spec.drapeWave * 0.008) * belowWaist;
      const s = Math.sin(theta);
      const c = Math.cos(theta);
      const px = s * (rx + offset + leatherWave * 0.35);
      const pz = c * (rz + offset + leatherWave);
      return [px, y, pz];
    };

    // Outer front face (0 .. outerVertCount - 1)
    for (let r = 0; r <= rows; r++) {
      const rt = r / rows;
      for (let c = 0; c <= cols; c++) {
        const ct = c / cols;
        const [px, py, pz] = sampleApronPoint(rt, ct, 0);
        positions.push(px, py, pz);
        uvs.push(ct, 1 - rt);
      }
    }
    // Inner leather backing (outerVertCount .. 2 * outerVertCount - 1)
    for (let r = 0; r <= rows; r++) {
      const rt = r / rows;
      for (let c = 0; c <= cols; c++) {
        const ct = c / cols;
        const [px, py, pz] = sampleApronPoint(rt, ct, -leatherThick);
        positions.push(px, py, pz);
        uvs.push(ct, 1 - rt);
      }
    }

    // Outer front triangles (+Z normal)
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const a = r * stride + c;
        const b = a + 1;
        const d = (r + 1) * stride + c;
        const e = d + 1;
        indices.push(a, d, b);
        indices.push(b, d, e);
      }
    }
    // Inner back triangles (-Z normal)
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const a = outerVertCount + r * stride + c;
        const b = a + 1;
        const d = outerVertCount + (r + 1) * stride + c;
        const e = d + 1;
        indices.push(a, b, d);
        indices.push(b, e, d);
      }
    }
    // Bridge top (+Y) & bottom (-Y) perimeter edges
    for (let c = 0; c < cols; c++) {
      const oTop0 = c;
      const oTop1 = c + 1;
      const iTop0 = outerVertCount + oTop0;
      const iTop1 = outerVertCount + oTop1;
      indices.push(oTop0, oTop1, iTop0);
      indices.push(oTop1, iTop1, iTop0);

      const oBot0 = rows * stride + c;
      const oBot1 = oBot0 + 1;
      const iBot0 = outerVertCount + oBot0;
      const iBot1 = outerVertCount + oBot1;
      indices.push(oBot0, iBot0, oBot1);
      indices.push(oBot1, iBot0, iBot1);
    }
    // Bridge left (-X) & right (+X) perimeter edges
    for (let r = 0; r < rows; r++) {
      const oL0 = r * stride;
      const oL1 = (r + 1) * stride;
      const iL0 = outerVertCount + oL0;
      const iL1 = outerVertCount + oL1;
      indices.push(oL0, iL0, oL1);
      indices.push(oL1, iL0, iL1);

      const oR0 = r * stride + cols;
      const oR1 = (r + 1) * stride + cols;
      const iR0 = outerVertCount + oR0;
      const iR1 = outerVertCount + oR1;
      indices.push(oR0, oR1, iR0);
      indices.push(oR1, iR1, iR0);
    }

    const apronGeo = new THREE.BufferGeometry();
    apronGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    apronGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    apronGeo.setIndex(indices);
    apronGeo.computeVertexNormals();
    apronGeo.userData.isCapeGrid = true;
    apronGeo.userData.gridRows = rows + 1;
    apronGeo.userData.gridCols = stride;
    apronGeo.userData.outerVertCount = outerVertCount;
    apronGeo.userData.liningThickness = leatherThick;

    const apronMesh = new THREE.Mesh(apronGeo, primMat);
    apronMesh.castShadow = true;
    apronMesh.receiveShadow = true;
    apronMesh.userData.isClothShell = true;
    apronMesh.userData.clothRole = 'apron';
    chestGroup.add(apronMesh);

    const strapR = 0.007 + spec.strapWidth * 0.008;
    const bibAnchorX = Math.sin(bibHalfAng * 0.82) * chestRadX;
    const bibAnchorZ = Math.cos(bibHalfAng * 0.82) * chestRadZ;
    const neckLoop = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-bibAnchorX, topY - 0.006, bibAnchorZ),
      new THREE.Vector3(-neckRx * 0.84, torsoTopY + 0.036, 0),
      new THREE.Vector3(0, torsoTopY + 0.038, -neckRz * 0.94),
      new THREE.Vector3(neckRx * 0.84, torsoTopY + 0.036, 0),
      new THREE.Vector3(bibAnchorX, topY - 0.006, bibAnchorZ),
    ]);
    chestGroup.add(new THREE.Mesh(new THREE.TubeGeometry(neckLoop, 22, strapR, 8, false), secMat));

    const waistTieGeo = buildLoftedClothGeometry(
      [
        { y: waistY - strapR * 1.1, rx: waistRadX * 0.98, rz: waistRadZ * 0.99 },
        { y: waistY + strapR * 1.1, rx: waistRadX * 0.98, rz: waistRadZ * 0.99 },
      ],
      28,
      { addInnerLiningThickness: 0.004 }
    );
    const waistTie = new THREE.Mesh(waistTieGeo, secMat);
    waistTie.userData.isClothShell = true;
    waistTie.userData.clothRole = 'belt';
    chestGroup.add(waistTie);

    if (spec.hasPockets) {
      const pock = new THREE.Mesh(
        buildLoftedClothGeometry(
          [
            { y: -0.055, rx: 0.058, rz: 0.018 },
            { y: 0.045, rx: 0.056, rz: 0.016 },
          ],
          14
        ),
        secMat
      );
      pock.position.set(0, waistY + 0.02, waistRadZ + 0.012);
      chestGroup.add(pock);
    }

    pieces.push({
      bone: 'chest',
      group: chestGroup,
      studioPos: new THREE.Vector3(0, m.torsoHeight * 0.35 + m.pelvisHeight + m.thighLen + m.shinLen, 0),
    });
    return pieces;
  }

  // Sculpted upper torso shell with full shoulder coverage & tailored neck taper
  const shoulderCapRx = Math.max(chestRx, m.shoulderX * 1.06 + fitAdd * 0.6);
  const shoulderCapRz = chestRz * 0.96;
  const collarTopY = torsoTopY * 1.04;
  const rings: ClothRing[] = [
    {
      y: hemBottomY,
      rx: hemRx,
      rz: hemRz,
      foldAmp: drapeAmp,
      foldFreq: spec.kind === 'dress' ? 12 : 7,
    },
    {
      y: THREE.MathUtils.lerp(waistY, hemBottomY, 0.45),
      rx: THREE.MathUtils.lerp(waistRx, hemRx, 0.45),
      rz: THREE.MathUtils.lerp(waistRz, hemRz, 0.45),
      foldAmp: drapeAmp * 0.55,
      foldFreq: spec.kind === 'dress' ? 12 : 7,
    },
    { y: waistY, rx: waistRx, rz: waistRz, foldAmp: 0.003, foldFreq: 6 },
    { y: torsoTopY * 0.12, rx: chestRx, rz: chestRz, foldAmp: 0.002, foldFreq: 4 },
    { y: torsoTopY * 0.48, rx: shoulderCapRx, rz: shoulderCapRz, foldAmp: 0.0015, foldFreq: 4 },
    {
      y: torsoTopY * 0.72,
      rx: THREE.MathUtils.lerp(shoulderCapRx * 0.98, neckRx, 0.18),
      rz: THREE.MathUtils.lerp(shoulderCapRz * 0.95, neckRz, 0.20),
      frontDipY: frontDip * 0.20,
    },
    {
      y: torsoTopY * 0.90,
      rx: THREE.MathUtils.lerp(shoulderCapRx * 0.84, neckRx, 0.76),
      rz: THREE.MathUtils.lerp(shoulderCapRz * 0.86, neckRz, 0.74),
      frontDipY: frontDip * 0.68,
    },
    { y: collarTopY, rx: neckRx, rz: neckRz, frontDipY: frontDip },
  ];

  const torsoGeo = buildLoftedClothGeometry(rings, 32, {
    addInnerLiningThickness: 0.007,
  });
  const torsoMesh = new THREE.Mesh(torsoGeo, primMat);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  torsoMesh.userData.isClothShell = true;
  torsoMesh.userData.clothRole = spec.kind === 'dress' ? 'dress' : spec.kind === 'tunic' ? 'tunic' : 'torso';
  chestGroup.add(torsoMesh);

  // Sculpted Folded Collar
  if (spec.hasCollar) {
    const ch = 0.02 + spec.collarHeight * 0.03;
    const collarGeo = buildLoftedClothGeometry(
      [
        { y: collarTopY - 0.008, rx: neckRx * 1.14, rz: neckRz * 1.14, frontDipY: frontDip * 0.75 },
        { y: collarTopY + ch, rx: neckRx * 1.02, rz: neckRz * 1.02, frontDipY: frontDip * 0.45 },
      ],
      28,
      { addInnerLiningThickness: 0.005 }
    );
    const collarMesh = new THREE.Mesh(collarGeo, secMat);
    collarMesh.castShadow = true;
    collarMesh.userData.isClothShell = true;
    collarMesh.userData.clothRole = 'collar';
    chestGroup.add(collarMesh);
  }

  // Buttons down front placket
  if (spec.hasButtons) {
    const nBtns = spec.kind === 'tshirt' || spec.kind === 'tunic' ? 3 : 5;
    for (let i = 0; i < nBtns; i++) {
      const t = i / Math.max(1, nBtns - 1);
      const by = THREE.MathUtils.lerp(torsoTopY - frontDip - 0.04, waistY + 0.05, t);
      const bz = THREE.MathUtils.lerp(chestRz * 0.96, waistRz * 1.02, t) + 0.005;
      const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.008, 12), trimMat);
      btn.rotation.x = Math.PI / 2;
      btn.position.set(0, by, bz);
      chestGroup.add(btn);
    }
  }

  // Chest/Hip pockets
  if (spec.hasPockets) {
    const pockMat = secMat;
    if (spec.kind === 'tshirt' || spec.kind === 'longSleeveShirt' || spec.kind === 'spaceSuit') {
      const chestPock = new THREE.Mesh(
        buildLoftedClothGeometry(
          [
            { y: -0.028, rx: 0.032, rz: 0.01 },
            { y: 0.026, rx: 0.032, rz: 0.01 },
          ],
          12
        ),
        pockMat
      );
      chestPock.position.set(chestRx * 0.42, torsoTopY * 0.34, chestRz * 0.94);
      chestGroup.add(chestPock);
    } else {
      ([-1, 1] as const).forEach((s) => {
        const hp = new THREE.Mesh(
          buildLoftedClothGeometry(
            [
              { y: -0.035, rx: 0.038, rz: 0.014 },
              { y: 0.03, rx: 0.038, rz: 0.014 },
            ],
            12
          ),
          pockMat
        );
        hp.position.set(s * waistRx * 0.56, waistY + 0.04, waistRz * 0.96);
        chestGroup.add(hp);
      });
    }
  }

  // Knight Chestplate / Leather Armor / Space Suit specific sculpted relief plates!
  if (spec.kind === 'knightArmor' || spec.kind === 'leatherArmor') {
    const plateMat = spec.kind === 'knightArmor' ? primMat : secMat;
    const breastPlate = new THREE.Mesh(
      new THREE.SphereGeometry(chestRx * 0.88, 22, 16, -Math.PI * 0.42, Math.PI * 0.84, Math.PI * 0.22, Math.PI * 0.55),
      plateMat
    );
    breastPlate.rotation.y = Math.PI / 2;
    breastPlate.scale.set(1.05, 1.15, (chestRz / chestRx) * 1.15);
    breastPlate.position.set(0, torsoTopY * 0.3, 0.015);
    chestGroup.add(breastPlate);

    // Shoulder pauldrons / leather shoulder guards
    ([-1, 1] as const).forEach((s) => {
      const pauldron = new THREE.Mesh(
        new THREE.SphereGeometry(m.armRadius * 1.75, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
        trimMat
      );
      pauldron.position.set(s * (chestRx * 1.02), torsoTopY * 0.65, 0);
      pauldron.rotation.z = -s * 0.52;
      pauldron.castShadow = true;
      chestGroup.add(pauldron);
    });
  } else if (spec.kind === 'spaceSuit') {
    // Docking collar ring + front chest oxygen gauge box + EVA backpack unit
    const dockRing = new THREE.Mesh(
      new THREE.TorusGeometry(neckRx * 1.16, 0.018, 10, 28),
      secMat
    );
    dockRing.rotation.x = Math.PI / 2;
    dockRing.position.set(0, torsoTopY * 0.96, 0);
    chestGroup.add(dockRing);

    const chestPack = new THREE.Mesh(
      buildLoftedClothGeometry(
        [
          { y: -0.055, rx: 0.072, rz: 0.025 },
          { y: 0.055, rx: 0.068, rz: 0.022 },
        ],
        16
      ),
      secMat
    );
    chestPack.position.set(0, torsoTopY * 0.36, chestRz * 0.98);
    chestGroup.add(chestPack);
  }

  const standChestY = m.torsoHeight * 0.35 + m.pelvisHeight + m.thighLen + m.shinLen + m.footHeight;
  pieces.push({
    bone: 'chest',
    group: chestGroup,
    studioPos: new THREE.Vector3(0, standChestY, 0),
  });

  // Articulated Left & Right Sleeves mounted on UpperArm / LowerArm bones!
  if (spec.sleeveLength > 0.04) {
    const spreadRad = THREE.MathUtils.degToRad(m.armSpreadDeg);
    const armAngles = {
      left: new THREE.Euler(0, 0, -(Math.PI / 2 - spreadRad)),
      right: new THREE.Euler(0, 0, +(Math.PI / 2 - spreadRad)),
    };
    const sleeveMat =
      spec.kind === 'vest'
        ? null
        : spec.kind === 'knightArmor'
        ? secMat
        : primMat;
    if (sleeveMat) {
      (['left', 'right'] as const).forEach((side) => {
        const sign = side === 'left' ? 1 : -1;
        const built = buildSleeveGroup(
          m.upperArmLen,
          m.lowerArmLen,
          m.armRadius,
          spec.sleeveLength,
          spec.sleeveFit,
          sleeveMat,
          trimMat,
          side,
          spec.kind
        );
        const shoulderY = standChestY + m.torsoHeight * 0.42;
        pieces.push({
          bone: side === 'left' ? 'leftUpperArm' : 'rightUpperArm',
          group: built.upperGroup,
          studioPos: new THREE.Vector3(sign * m.shoulderX, shoulderY, 0),
          studioEuler: armAngles[side],
        });
        if (built.lowerGroup) {
          const elbowOffset = new THREE.Vector3(0, -m.upperArmLen, 0).applyEuler(armAngles[side]);
          pieces.push({
            bone: side === 'left' ? 'leftLowerArm' : 'rightLowerArm',
            group: built.lowerGroup,
            studioPos: new THREE.Vector3(sign * m.shoulderX + elbowOffset.x, shoulderY + elbowOffset.y, 0),
            studioEuler: armAngles[side],
          });
        }
      });
    }
  }

  return pieces;
}

/**
 * Pants, Shorts & Skirt with leg bagginess, cuff taper, waistband & hip pockets.
 */
function buildBottomGarmentPieces(
  spec: GarmentTailoringSpec,
  m: GarmentFitMetrics
): GarmentMountedPiece[] {
  const pieces: GarmentMountedPiece[] = [];
  const primMat = createGarmentMaterial(spec.primaryColor, spec.materialKind);
  const secMat = createGarmentMaterial(spec.secondaryColor, spec.materialKind);
  const trimMat = createGarmentMaterial(spec.trimColor, 'leather');

  const pelvisH = m.pelvisHeight;
  const standHipsY = m.thighLen + m.shinLen + m.footHeight + pelvisH * 0.5;

  if (spec.kind === 'skirt') {
    const skirtGroup = new THREE.Group();
    skirtGroup.name = 'GarmentBottom_Skirt';
    const skirtLen = (m.thighLen + m.shinLen * 0.45) * (0.48 + spec.hemLength * 0.55);
    const hipRx = m.hipRx * 1.15;
    const hipRz = m.hipRz * 1.15;
    const botRx = hipRx * (1.28 + Math.max(0, spec.hemFlare) * 0.9);
    const botRz = hipRz * (1.28 + Math.max(0, spec.hemFlare) * 0.85);
    const skirtGeo = buildLoftedClothGeometry(
      [
        { y: -skirtLen, rx: botRx, rz: botRz, foldAmp: 0.01 + spec.drapeWave * 0.016, foldFreq: 14 },
        { y: -skirtLen * 0.45, rx: THREE.MathUtils.lerp(hipRx, botRx, 0.45), rz: THREE.MathUtils.lerp(hipRz, botRz, 0.45), foldAmp: 0.006, foldFreq: 14 },
        { y: 0.02, rx: m.waistRx * 1.1, rz: m.waistRz * 1.1 },
      ],
      32,
      { addInnerLiningThickness: 0.006 }
    );
    const mesh = new THREE.Mesh(skirtGeo, primMat);
    mesh.castShadow = true;
    mesh.userData.isClothShell = true;
    mesh.userData.clothRole = 'skirt';
    skirtGroup.add(mesh);

    const band = new THREE.Mesh(
      buildLoftedClothGeometry(
        [
          { y: -0.015, rx: m.waistRx * 1.13, rz: m.waistRz * 1.13 },
          { y: 0.032, rx: m.waistRx * 1.12, rz: m.waistRz * 1.12 },
        ],
        28,
        { addInnerLiningThickness: 0.005 }
      ),
      secMat
    );
    band.userData.isClothShell = true;
    band.userData.clothRole = 'belt';
    skirtGroup.add(band);

    pieces.push({
      bone: 'hips',
      group: skirtGroup,
      studioPos: new THREE.Vector3(0, standHipsY, 0),
    });
    return pieces;
  }

  // Pants or Shorts: waist/pelvis brief + sculpted curved crotch join + articulated leg tubes!
  const hipsGrp = new THREE.Group();
  hipsGrp.name = `GarmentBottom_${spec.kind}_Pelvis`;
  const legFitScale = 1.18 + THREE.MathUtils.clamp(spec.legFit, -0.25, 1.0) * 0.52;
  const pelvisRx = m.hipRx * (0.95 + legFitScale * 0.14);
  const pelvisRz = m.hipRz * (0.95 + legFitScale * 0.14);

  const briefGeo = buildLoftedClothGeometry(
    [
      { y: -pelvisH * 0.22, rx: pelvisRx * 1.02, rz: pelvisRz * 1.02 },
      { y: 0.02, rx: pelvisRx * 1.04, rz: pelvisRz * 1.04 },
      { y: pelvisH * 0.56, rx: m.waistRx * 1.12, rz: m.waistRz * 1.12 },
    ],
    28,
    { addInnerLiningThickness: 0.006 }
  );
  const briefMesh = new THREE.Mesh(briefGeo, primMat);
  briefMesh.castShadow = true;
  briefMesh.userData.isClothShell = true;
  briefMesh.userData.clothRole = 'pantsPelvis';
  hipsGrp.add(briefMesh);

  // Curved anatomical crotch / inseam saddle bridging front pelvis -> groin -> back seat -> inner thighs
  {
    const cRows = 12;
    const cCols = 12;
    const cStride = cCols + 1;
    const cOuter = (cRows + 1) * cStride;
    const cThick = 0.006;
    const cPos: number[] = [];
    const cUvs: number[] = [];
    const cIdx: number[] = [];

    const thighRRef = m.legRadius * legFitScale;
    const saddleDropY = -pelvisH * 0.28 - Math.min(0.024, thighRRef * 0.16);
    const frontBackTopY = pelvisH * 0.02;
    const crotchMinHalfW = Math.max(m.legStanceX * 0.72, thighRRef * 0.46);
    const hipBridgeHalfW = Math.max(pelvisRx * 0.90, m.legStanceX + thighRRef * 0.52);

    const sampleCrotchPt = (rt: number, ct: number, offset: number): [number, number, number] => {
      const u = (rt - 0.5) * 2; // -1 = front pelvis, 0 = under groin, +1 = back seat
      const lat = (ct - 0.5) * 2; // -1 = right inner thigh, +1 = left inner thigh
      const u2 = u * u;
      const lat2 = lat * lat;

      // Lateral flare widens cleanly into both hips/thighs front & back and narrows cleanly at groin center
      const halfW = THREE.MathUtils.lerp(crotchMinHalfW, hipBridgeHalfW, Math.pow(Math.abs(u), 1.1));
      const px = lat * halfW;

      // Smooth U-arch up into pelvis brief front & back, and upward into both inner thighs
      const archY = THREE.MathUtils.lerp(saddleDropY, frontBackTopY, Math.pow(u2, 0.88));
      const inseamLift = lat2 * 0.032 * (1 - u2 * 0.65);
      const py = archY + inseamLift;

      // Smooth forward-to-backward U-curve around pelvis bottom
      const zEnv = pelvisRz * THREE.MathUtils.lerp(0.92, 1.01, u2) * (1 - 0.18 * lat2);
      const pz = -Math.sin(u * Math.PI * 0.5) * zEnv;

      // Outward saddle normal (front -> +Z, under groin -> -Y, back -> -Z)
      const ny = -(1 - u2);
      const nz = -Math.sin(u * Math.PI * 0.5);
      const nLen = Math.hypot(ny, nz) || 1;
      return [px, py + (ny / nLen) * offset, pz + (nz / nLen) * offset];
    };

    for (let r = 0; r <= cRows; r++) {
      const rt = r / cRows;
      for (let c = 0; c <= cCols; c++) {
        const ct = c / cCols;
        const [px, py, pz] = sampleCrotchPt(rt, ct, 0);
        cPos.push(px, py, pz);
        cUvs.push(ct, rt);
      }
    }
    for (let r = 0; r <= cRows; r++) {
      const rt = r / cRows;
      for (let c = 0; c <= cCols; c++) {
        const ct = c / cCols;
        const [px, py, pz] = sampleCrotchPt(rt, ct, -cThick);
        cPos.push(px, py, pz);
        cUvs.push(ct, rt);
      }
    }
    for (let r = 0; r < cRows; r++) {
      for (let c = 0; c < cCols; c++) {
        const a = r * cStride + c;
        const b = a + 1;
        const d = (r + 1) * cStride + c;
        const e = d + 1;
        cIdx.push(a, d, b);
        cIdx.push(b, d, e);

        const ia = cOuter + a;
        const ib = cOuter + b;
        const id = cOuter + d;
        const ie = cOuter + e;
        cIdx.push(ia, ib, id);
        cIdx.push(ib, ie, id);
      }
    }

    const crotchGeo = new THREE.BufferGeometry();
    crotchGeo.setAttribute('position', new THREE.Float32BufferAttribute(cPos, 3));
    crotchGeo.setAttribute('uv', new THREE.Float32BufferAttribute(cUvs, 2));
    crotchGeo.setIndex(cIdx);
    crotchGeo.computeVertexNormals();
    crotchGeo.userData.isCapeGrid = true;
    crotchGeo.userData.gridRows = cRows + 1;
    crotchGeo.userData.gridCols = cStride;
    crotchGeo.userData.outerVertCount = cOuter;
    crotchGeo.userData.liningThickness = cThick;

    const crotchMesh = new THREE.Mesh(crotchGeo, primMat);
    crotchMesh.castShadow = true;
    crotchMesh.userData.isClothShell = true;
    crotchMesh.userData.clothRole = 'pantsPelvis';
    hipsGrp.add(crotchMesh);
  }

  if (spec.hasPockets) {
    ([-1, 1] as const).forEach((s) => {
      const pock = new THREE.Mesh(
        buildLoftedClothGeometry(
          [
            { y: -0.04, rx: 0.036, rz: 0.014 },
            { y: 0.025, rx: 0.034, rz: 0.012 },
          ],
          12
        ),
        secMat
      );
      pock.position.set(s * pelvisRx * 0.92, pelvisH * 0.12, pelvisRz * 0.32);
      pock.rotation.z = s * 0.12;
      hipsGrp.add(pock);
    });
  }

  pieces.push({
    bone: 'hips',
    group: hipsGrp,
    studioPos: new THREE.Vector3(0, standHipsY, 0),
  });

  const thighR = m.legRadius * legFitScale;
  const isShorts = spec.kind === 'shorts';
  const taperFactor = THREE.MathUtils.clamp(1 - spec.legTaper * 0.28, 0.65, 1.38);
  const kneeR = thighR * THREE.MathUtils.lerp(0.98, taperFactor, 0.48);
  const ankleR = thighR * taperFactor * 0.90;

  (['left', 'right'] as const).forEach((side) => {
    const sign = side === 'left' ? 1 : -1;
    const thighLen = isShorts ? m.thighLen * THREE.MathUtils.clamp(spec.hemLength, 0.38, 1.05) : m.thighLen;

    const thighGrp = new THREE.Group();
    thighGrp.name = `GarmentLegUpper_${side}`;
    const thighBotY = isShorts ? -thighLen : -thighLen - 0.024;
    const shortHemR = thighR * THREE.MathUtils.lerp(1.0, taperFactor, 0.32);
    const botR = isShorts ? shortHemR : kneeR * 1.07;
    const thighGeo = buildLoftedClothGeometry(
      [
        { y: thighBotY, rx: botR, rz: botR, foldAmp: isShorts ? 0.0018 : 0.0025, foldFreq: 6 },
        { y: -thighLen * 0.72, rx: THREE.MathUtils.lerp(thighR, botR, 0.68) * 1.04, rz: THREE.MathUtils.lerp(thighR, botR, 0.68) * 1.04, foldAmp: 0.0022, foldFreq: 5 },
        { y: -thighLen * 0.45, rx: thighR * 1.05, rz: thighR * 1.05, foldAmp: 0.0025, foldFreq: 5 },
        { y: -thighLen * 0.16, rx: thighR * 1.08, rz: thighR * 1.08 },
        { y: 0.045, rx: thighR * 1.12, rz: thighR * 1.12 },
      ],
      24,
      { addInnerLiningThickness: 0.006 }
    );
    const thighMesh = new THREE.Mesh(thighGeo, primMat);
    thighMesh.castShadow = true;
    thighMesh.userData.isClothShell = true;
    thighMesh.userData.clothRole = 'legUpper';
    thighGrp.add(thighMesh);

    if (isShorts) {
      const hemCuffGeo = buildLoftedClothGeometry(
        [
          { y: thighBotY - 0.002, rx: botR * 1.03, rz: botR * 1.03 },
          { y: thighBotY + 0.024, rx: botR * 1.035, rz: botR * 1.035 },
        ],
        24,
        { addInnerLiningThickness: 0.005 }
      );
      const hemCuffMesh = new THREE.Mesh(hemCuffGeo, trimMat);
      hemCuffMesh.castShadow = true;
      hemCuffMesh.userData.isClothShell = true;
      hemCuffMesh.userData.clothRole = 'legUpper';
      thighGrp.add(hemCuffMesh);
    }

    if (isShorts && spec.hasPockets) {
      const cargo = new THREE.Mesh(
        buildLoftedClothGeometry(
          [
            { y: -0.04, rx: 0.022, rz: 0.044 },
            { y: 0.04, rx: 0.02, rz: 0.042 },
          ],
          12
        ),
        secMat
      );
      cargo.position.set(sign * thighR * 0.94, -thighLen * 0.52, 0);
      thighGrp.add(cargo);
    }

    const hipJointY = m.thighLen + m.shinLen + m.footHeight;
    pieces.push({
      bone: side === 'left' ? 'leftUpperLeg' : 'rightUpperLeg',
      group: thighGrp,
      studioPos: new THREE.Vector3(sign * m.legStanceX, hipJointY, 0),
    });

    if (!isShorts) {
      const shinGrp = new THREE.Group();
      shinGrp.name = `GarmentLegLower_${side}`;
      const shinLen = m.shinLen * 0.94;
      const shinGeo = buildLoftedClothGeometry(
        [
          { y: -shinLen, rx: ankleR, rz: ankleR, foldAmp: 0.003, foldFreq: 7 },
          { y: -shinLen * 0.65, rx: THREE.MathUtils.lerp(kneeR, ankleR, 0.65), rz: THREE.MathUtils.lerp(kneeR, ankleR, 0.65), foldAmp: 0.0025, foldFreq: 5 },
          { y: -shinLen * 0.35, rx: THREE.MathUtils.lerp(kneeR, ankleR, 0.35), rz: THREE.MathUtils.lerp(kneeR, ankleR, 0.35), foldAmp: 0.0025, foldFreq: 5 },
          { y: 0.0, rx: kneeR * 1.04, rz: kneeR * 1.04 },
          { y: 0.036, rx: kneeR * 1.05, rz: kneeR * 1.05 },
        ],
        22,
        { addInnerLiningThickness: 0.006 }
      );
      const shinMesh = new THREE.Mesh(shinGeo, primMat);
      shinMesh.castShadow = true;
      shinMesh.userData.isClothShell = true;
      shinMesh.userData.clothRole = 'legLower';
      shinGrp.add(shinMesh);

      const cuff = new THREE.Mesh(
        new THREE.TorusGeometry(ankleR * 1.01, 0.008, 8, 20),
        trimMat
      );
      cuff.rotation.x = Math.PI / 2;
      cuff.position.y = -shinLen;
      shinGrp.add(cuff);

      pieces.push({
        bone: side === 'left' ? 'leftLowerLeg' : 'rightLowerLeg',
        group: shinGrp,
        studioPos: new THREE.Vector3(sign * m.legStanceX, m.shinLen + m.footHeight, 0),
      });
    }
  });

  return pieces;
}

/**
 * Footwear & Socks (shoes, leather boots, knight greave boots, space boots, sandals, socks).
 */
function buildFootwearPieces(
  spec: GarmentTailoringSpec,
  m: GarmentFitMetrics
): GarmentMountedPiece[] {
  const pieces: GarmentMountedPiece[] = [];
  const primMat = createGarmentMaterial(spec.primaryColor, spec.materialKind);
  const secMat = createGarmentMaterial(spec.secondaryColor, spec.materialKind === 'steel' ? 'leather' : 'leather');
  const trimMat = createGarmentMaterial(spec.trimColor, 'gold');

  const fw = m.footWidth * 1.15;
  const fl = m.footLength * 1.08;
  const fh = m.footHeight;

  (['left', 'right'] as const).forEach((side) => {
    const sign = side === 'left' ? 1 : -1;
    const footGrp = new THREE.Group();
    footGrp.name = `GarmentFoot_${spec.kind}_${side}`;

    if (spec.kind === 'socks') {
      const sockMesh = new THREE.Mesh(
        buildLoftedClothGeometry(
          [
            { y: -fh * 0.45, rx: fw * 0.52, rz: fl * 0.56, oz: fl * 0.16 },
            { y: fh * 0.1, rx: fw * 0.54, rz: fl * 0.54, oz: fl * 0.14 },
            { y: fh * 0.45, rx: m.legRadius * 0.88, rz: m.legRadius * 0.88 },
          ],
          18
        ),
        primMat
      );
      sockMesh.castShadow = true;
      footGrp.add(sockMesh);

      const shaftH = 0.06 + spec.hemLength * 0.14;
      const shaftGrp = new THREE.Group();
      const shaft = new THREE.Mesh(
        buildLoftedClothGeometry(
          [
            { y: 0, rx: m.legRadius * 0.9, rz: m.legRadius * 0.9 },
            { y: shaftH, rx: m.legRadius * 0.95, rz: m.legRadius * 0.95, foldAmp: 0.002, foldFreq: 12 },
          ],
          18,
          { addInnerLiningThickness: 0.004 }
        ),
        primMat
      );
      const stripe = new THREE.Mesh(new THREE.TorusGeometry(m.legRadius * 0.96, 0.006, 6, 18), secMat);
      stripe.rotation.x = Math.PI / 2;
      stripe.position.y = shaftH - 0.015;
      shaftGrp.add(shaft, stripe);
      footGrp.add(shaftGrp);

      pieces.push({
        bone: side === 'left' ? 'leftFoot' : 'rightFoot',
        group: footGrp,
        studioPos: new THREE.Vector3(sign * m.legStanceX, fh * 0.5, 0.03),
      });
      return;
    }

    if (spec.kind === 'sandals') {
      // Sculpted sole footbed + crisscrossing arched straps
      const sole = new THREE.Mesh(
        buildLoftedClothGeometry(
          [
            { y: -fh * 0.5, rx: fw * 0.55, rz: fl * 0.58, oz: fl * 0.16 },
            { y: -fh * 0.28, rx: fw * 0.56, rz: fl * 0.58, oz: fl * 0.16 },
            { y: -fh * 0.26, rx: 0.01, rz: 0.01, oz: fl * 0.16 },
          ],
          20
        ),
        secMat
      );
      sole.castShadow = true;
      footGrp.add(sole);

      const sR = 0.006 + spec.strapWidth * 0.008;
      ([-1, 1] as const).forEach((cs) => {
        const strap = new THREE.CatmullRomCurve3([
          new THREE.Vector3(-fw * 0.48, -fh * 0.25, fl * (0.3 + cs * 0.08)),
          new THREE.Vector3(0, fh * 0.14, fl * (0.25 - cs * 0.05)),
          new THREE.Vector3(fw * 0.48, -fh * 0.25, fl * (0.14 + cs * 0.1)),
        ]);
        footGrp.add(new THREE.Mesh(new THREE.TubeGeometry(strap, 10, sR, 6, false), primMat));
      });
      const ankleStrap = new THREE.Mesh(new THREE.TorusGeometry(m.legRadius * 0.96, sR * 1.1, 6, 18), trimMat);
      ankleStrap.rotation.x = Math.PI / 2;
      ankleStrap.position.y = fh * 0.35;
      footGrp.add(ankleStrap);

      pieces.push({
        bone: side === 'left' ? 'leftFoot' : 'rightFoot',
        group: footGrp,
        studioPos: new THREE.Vector3(sign * m.legStanceX, fh * 0.5, 0.03),
      });
      return;
    }

    // Sculpted Shoe / Boot / Space Boot / Knight Sabaton Foot
    const soleMesh = new THREE.Mesh(
      buildLoftedClothGeometry(
        [
          { y: -fh * 0.5, rx: fw * 0.58, rz: fl * 0.62, oz: fl * 0.16 },
          { y: -fh * 0.24, rx: fw * 0.6, rz: fl * 0.63, oz: fl * 0.16 },
        ],
        20,
        { addInnerLiningThickness: 0.006 }
      ),
      secMat
    );
    soleMesh.castShadow = true;

    const vampMesh = new THREE.Mesh(
      buildLoftedClothGeometry(
        [
          { y: -fh * 0.26, rx: fw * 0.58, rz: fl * 0.6, oz: fl * 0.16 },
          { y: fh * 0.12, rx: fw * 0.52, rz: fl * 0.54, oz: fl * 0.12 },
          { y: fh * 0.48, rx: m.legRadius * 0.98, rz: m.legRadius * 1.02 },
        ],
        20,
        { addInnerLiningThickness: 0.006 }
      ),
      primMat
    );
    vampMesh.castShadow = true;
    footGrp.add(soleMesh, vampMesh);

    if (spec.kind === 'shoes') {
      const collar = new THREE.Mesh(new THREE.TorusGeometry(m.legRadius * 1.0, 0.011, 8, 18), trimMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.y = fh * 0.46;
      footGrp.add(collar);
    }

    pieces.push({
      bone: side === 'left' ? 'leftFoot' : 'rightFoot',
      group: footGrp,
      studioPos: new THREE.Vector3(sign * m.legStanceX, fh * 0.5, 0.03),
    });

    // Boot / Greave tall shaft mounted on LowerLeg bone so knees bend freely!
    if (spec.kind === 'boots' || spec.kind === 'knightBoots' || spec.kind === 'spaceBoots') {
      const shaftGrp = new THREE.Group();
      shaftGrp.name = `GarmentBootShaft_${side}`;
      const shaftLen = THREE.MathUtils.clamp(m.shinLen * (0.45 + spec.hemLength * 0.38), 0.14, m.shinLen * 0.88);
      const shinR = m.legRadius * 1.12;
      const shaftGeo = buildLoftedClothGeometry(
        [
          { y: -m.shinLen, rx: shinR * 0.95, rz: shinR * 0.98, foldAmp: 0.0025, foldFreq: 7 },
          { y: -m.shinLen + shaftLen * 0.5, rx: shinR * 1.04, rz: shinR * 1.06, foldAmp: 0.003, foldFreq: 5 },
          { y: -m.shinLen + shaftLen, rx: shinR * 1.14, rz: shinR * 1.16 },
        ],
        20,
        { addInnerLiningThickness: 0.007 }
      );
      const shaftMesh = new THREE.Mesh(shaftGeo, primMat);
      shaftMesh.castShadow = true;
      shaftGrp.add(shaftMesh);

      const topCuff = new THREE.Mesh(new THREE.TorusGeometry(shinR * 1.14, 0.014, 8, 22), trimMat);
      topCuff.rotation.x = Math.PI / 2;
      topCuff.position.y = -m.shinLen + shaftLen;
      shaftGrp.add(topCuff);

      if (spec.kind === 'knightBoots') {
        // Articulated steel knee poleyn guard
        const kneeCup = new THREE.Mesh(
          new THREE.SphereGeometry(shinR * 1.18, 14, 10, -Math.PI * 0.38, Math.PI * 0.76, 0.3, Math.PI * 0.65),
          primMat
        );
        kneeCup.rotation.y = Math.PI / 2;
        kneeCup.position.set(0, -m.shinLen + shaftLen + 0.02, 0.015);
        shaftGrp.add(kneeCup);
      }

      pieces.push({
        bone: side === 'left' ? 'leftLowerLeg' : 'rightLowerLeg',
        group: shaftGrp,
        studioPos: new THREE.Vector3(sign * m.legStanceX, m.shinLen + m.footHeight, 0),
      });
    }
  });

  return pieces;
}

/**
 * Articulated Gloves & Gauntlets (leather, garden, knight gloves, knight gauntlets, space gloves).
 */
function buildGlovesPieces(
  spec: GarmentTailoringSpec,
  m: GarmentFitMetrics
): GarmentMountedPiece[] {
  const pieces: GarmentMountedPiece[] = [];
  const primMat = createGarmentMaterial(spec.primaryColor, spec.materialKind);
  const secMat = createGarmentMaterial(spec.secondaryColor, 'leather');
  const trimMat = createGarmentMaterial(spec.trimColor, 'gold');

  const spreadRad = THREE.MathUtils.degToRad(m.armSpreadDeg);
  const armAngles = {
    left: new THREE.Euler(0, 0, -(Math.PI / 2 - spreadRad)),
    right: new THREE.Euler(0, 0, +(Math.PI / 2 - spreadRad)),
  };
  const standChestY = m.torsoHeight * 0.35 + m.pelvisHeight + m.thighLen + m.shinLen + m.footHeight;
  const shoulderY = standChestY + m.torsoHeight * 0.42;

  (['left', 'right'] as const).forEach((side) => {
    const sign = side === 'left' ? 1 : -1;
    const handGrp = new THREE.Group();
    handGrp.name = `GarmentHand_${spec.kind}_${side}`;

    const hr = m.handRadius * 1.14;
    // Fitted palm + finger mitten contour + thumb lobe
    const mitt = new THREE.Mesh(
      buildLoftedClothGeometry(
        [
          { y: -hr * 2.1, rx: hr * 0.55, rz: hr * 0.42 },
          { y: -hr * 1.4, rx: hr * 1.02, rz: hr * 0.72 },
          { y: -hr * 0.2, rx: hr * 1.04, rz: hr * 0.78 },
          { y: hr * 0.3, rx: hr * 0.92, rz: hr * 0.85 },
        ],
        18
      ),
      primMat
    );
    mitt.castShadow = true;
    handGrp.add(mitt);

    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(hr * 0.34, hr * 0.85, 6, 10), secMat);
    thumb.position.set(0, -hr * 0.55, hr * 0.78);
    thumb.rotation.x = 0.58;
    handGrp.add(thumb);

    if (spec.kind === 'knightGloves' || spec.kind === 'knightGauntlets') {
      const knucklePlate = new THREE.Mesh(
        new THREE.CapsuleGeometry(hr * 0.38, hr * 1.1, 6, 10),
        trimMat
      );
      knucklePlate.rotation.x = Math.PI / 2;
      knucklePlate.position.set(-sign * hr * 0.48, -hr * 0.85, 0);
      handGrp.add(knucklePlate);
    }

    const totalArmVec = new THREE.Vector3(0, -(m.upperArmLen + m.lowerArmLen), 0).applyEuler(armAngles[side]);
    pieces.push({
      bone: side === 'left' ? 'leftHand' : 'rightHand',
      group: handGrp,
      studioPos: new THREE.Vector3(sign * m.shoulderX + totalArmVec.x, shoulderY + totalArmVec.y, 0),
      studioEuler: armAngles[side],
    });

    // Wrist/Forearm Gauntlet Cuff mounted on LowerArm!
    const cuffLen = THREE.MathUtils.clamp(
      m.lowerArmLen * (spec.kind === 'knightGauntlets' ? 0.55 + spec.hemLength * 0.32 : 0.24 + spec.hemLength * 0.25),
      0.045,
      m.lowerArmLen * 0.88
    );
    const cuffGrp = new THREE.Group();
    cuffGrp.name = `GarmentGauntletCuff_${side}`;
    const wristR = m.armRadius * 1.06;
    const flareR = wristR * (spec.kind === 'knightGauntlets' || spec.kind === 'gardenGloves' ? 1.42 : 1.24);
    const cuffGeo = buildLoftedClothGeometry(
      [
        { y: -m.lowerArmLen, rx: wristR, rz: wristR },
        { y: -m.lowerArmLen + cuffLen, rx: flareR, rz: flareR },
      ],
      20,
      { addInnerLiningThickness: 0.006 }
    );
    const cuffMesh = new THREE.Mesh(cuffGeo, spec.kind === 'knightGloves' ? secMat : primMat);
    cuffMesh.castShadow = true;
    cuffGrp.add(cuffMesh);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(flareR * 1.01, 0.009, 8, 20), trimMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -m.lowerArmLen + cuffLen;
    cuffGrp.add(ring);

    const elbowVec = new THREE.Vector3(0, -m.upperArmLen, 0).applyEuler(armAngles[side]);
    pieces.push({
      bone: side === 'left' ? 'leftLowerArm' : 'rightLowerArm',
      group: cuffGrp,
      studioPos: new THREE.Vector3(sign * m.shoulderX + elbowVec.x, shoulderY + elbowVec.y, 0),
      studioEuler: armAngles[side],
    });
  });

  return pieces;
}

/**
 * Wrapped Knit Scarf with ribbed collar loops, draped front tails & fringe tassels.
 */
function buildScarfGroup(spec: GarmentTailoringSpec, m: GarmentFitMetrics): THREE.Group {
  const grp = new THREE.Group();
  grp.name = 'GarmentNeck_Scarf';
  const primMat = createGarmentMaterial(spec.primaryColor, spec.materialKind);
  const secMat = createGarmentMaterial(spec.secondaryColor, spec.materialKind);
  const trimMat = createGarmentMaterial(spec.trimColor, spec.materialKind);

  const fitEase = THREE.MathUtils.clamp(spec.bodyFit, -0.25, 1.0);
  const neckR = Math.max(0.068, m.chestRx * 0.44) * (1.08 + fitEase * 0.22);
  const tubeR = 0.026 + Math.max(0, fitEase) * 0.012;

  // Double-wrapped plush neck collar
  const wrap1 = new THREE.Mesh(new THREE.TorusGeometry(neckR, tubeR, 14, 32), primMat);
  wrap1.rotation.x = Math.PI / 2 + 0.08;
  wrap1.scale.set(1.04, 1.0, 0.96);
  wrap1.castShadow = true;
  grp.add(wrap1);

  const wrap2 = new THREE.Mesh(new THREE.TorusGeometry(neckR * 1.05, tubeR * 0.88, 12, 32), secMat);
  wrap2.rotation.x = Math.PI / 2 - 0.1;
  wrap2.position.y = -tubeR * 0.65;
  wrap2.castShadow = true;
  grp.add(wrap2);

  // Draped front scarf tail curving forward over chest
  const tailLen = m.torsoHeight * (0.48 + THREE.MathUtils.clamp(spec.hemLength, 0.1, 1.0) * 0.65);
  const tailW = 0.055 + Math.max(0, fitEase) * 0.015;
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(neckR * 0.42, -tubeR * 0.2, neckR * 0.92),
    new THREE.Vector3(neckR * 0.46, -tailLen * 0.35, neckR * 1.18 + 0.03),
    new THREE.Vector3(neckR * 0.4, -tailLen * 0.72, neckR * 1.15 + 0.025),
    new THREE.Vector3(neckR * 0.36, -tailLen, neckR * 1.08 + 0.02),
  ]);
  const tailPts = tailCurve.getPoints(16);
  const tailGeo = new THREE.BoxGeometry(tailW, tailLen, 0.018, 2, 14, 1);
  const tPos = tailGeo.attributes.position;
  for (let i = 0; i < tPos.count; i++) {
    const u = THREE.MathUtils.clamp((tailLen * 0.5 - tPos.getY(i)) / Math.max(0.05, tailLen), 0, 1);
    const pt = tailCurve.getPoint(u);
    const wave = Math.sin(u * Math.PI * 2.5) * 0.008 * spec.drapeWave;
    tPos.setXYZ(i, pt.x + tPos.getX(i), pt.y, pt.z + tPos.getZ(i) + wave);
  }
  tailGeo.computeVertexNormals();
  const tailMesh = new THREE.Mesh(tailGeo, primMat);
  tailMesh.castShadow = true;
  grp.add(tailMesh);

  // Fringe strip at tail bottom
  const endPt = tailPts[tailPts.length - 1];
  const fringe = new THREE.Mesh(new THREE.BoxGeometry(tailW * 1.02, 0.034, 0.014), trimMat);
  fringe.position.set(endPt.x, endPt.y - 0.018, endPt.z);
  grp.add(fringe);

  return grp;
}

/**
 * Master entry point: builds any garment from the 38-item clothing library in true curved organic 3D
 * tailored to either `DEFAULT_GARMENT_METRICS` (for Object Maker / Vault) or a live character's exact proportions.
 */
export function buildOrganicGarmentAssembly(
  kindOrSpec: GarmentKind | GarmentTailoringSpec,
  metrics: GarmentFitMetrics = DEFAULT_GARMENT_METRICS
): BuiltGarmentAssembly {
  const spec =
    typeof kindOrSpec === 'string'
      ? resolveTailoringSpec(kindOrSpec)
      : resolveTailoringSpec(kindOrSpec.kind, kindOrSpec);

  const pieces: GarmentMountedPiece[] = [];
  const headBaseY =
    metrics.footHeight +
    metrics.shinLen +
    metrics.thighLen +
    metrics.pelvisHeight +
    metrics.torsoHeight +
    metrics.headHeight * 0.48;
  const standHipsY =
    metrics.footHeight +
    metrics.shinLen +
    metrics.thighLen +
    metrics.pelvisHeight * 0.5;
  const standShoulderY =
    metrics.footHeight +
    metrics.shinLen +
    metrics.thighLen +
    metrics.pelvisHeight +
    metrics.torsoHeight * 0.86;

  if (spec.kind === 'blackMask') {
    pieces.push({
      bone: 'head',
      group: buildBlackMaskGroup(spec, metrics),
      studioPos: new THREE.Vector3(0, headBaseY - metrics.headHeight * 0.06, metrics.headRz * 1.02),
    });
  } else if (spec.slot === 'head') {
    pieces.push({
      bone: 'head',
      group: buildHollowHatOrHelmet(spec, metrics),
      studioPos: new THREE.Vector3(0, headBaseY, 0),
    });
  } else if (spec.slot === 'neck' || spec.kind === 'scarf') {
    pieces.push({
      bone: 'chest',
      group: buildScarfGroup(spec, metrics),
      studioPos: new THREE.Vector3(0, standShoulderY + metrics.torsoHeight * 0.16, 0),
    });
  } else if (spec.kind === 'drapedCape') {
    pieces.push({
      bone: 'chest',
      group: buildDrapedCapeGroup(spec, metrics),
      studioPos: new THREE.Vector3(0, standShoulderY, 0),
    });
  } else if (spec.kind === 'backpack') {
    pieces.push({
      bone: 'chest',
      group: buildBackpackGroup(spec, metrics),
      studioPos: new THREE.Vector3(0, standShoulderY, 0),
    });
  } else if (spec.kind === 'belt') {
    pieces.push({
      bone: 'hips',
      group: buildBeltGroup(spec, metrics),
      studioPos: new THREE.Vector3(0, standHipsY + metrics.pelvisHeight * 0.45, 0),
    });
  } else if (spec.slot === 'top') {
    pieces.push(...buildUpperGarmentPieces(spec, metrics));
  } else if (spec.slot === 'bottom') {
    pieces.push(...buildBottomGarmentPieces(spec, metrics));
  } else if (spec.slot === 'socks' || spec.slot === 'footwear') {
    pieces.push(...buildFootwearPieces(spec, metrics));
  } else if (spec.slot === 'gloves') {
    pieces.push(...buildGlovesPieces(spec, metrics));
  }

  for (const p of pieces) {
    p.group.userData.garmentSlot = spec.slot;
    p.group.userData.garmentKind = spec.kind;
  }

  // Assemble unified standalone preview root grounded cleanly for Object Maker & thumbnails
  const root = new THREE.Group();
  root.name = `OrganicGarment_${spec.kind}`;
  const previewContainer = new THREE.Group();
  for (const piece of pieces) {
    const cloneWrapper = new THREE.Group();
    cloneWrapper.position.copy(piece.studioPos);
    if (piece.studioEuler) cloneWrapper.rotation.copy(piece.studioEuler);
    cloneWrapper.add(piece.group);
    previewContainer.add(cloneWrapper);
  }
  root.add(previewContainer);
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  if (!box.isEmpty()) {
    const center = new THREE.Vector3();
    box.getCenter(center);
    previewContainer.position.set(-center.x, -box.min.y, -center.z);
  }

  return { spec, root, pieces };
}

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type {
  CharacterHairDetailStyle,
  CharacterHairLayoutMode,
  CharacterHairSideConfig,
  CharacterMakerDoc,
  CharacterMaterialFinish,
} from '../../types/maker';
import type { HeadHairSpatialContext, ResolvedCharacterExtras } from './types';
import { applyDetailMaterialSpec, createClayMaterial } from './materials';
import { hashInt01, mergeVertexColoredGeometries, paintGeometryGradient } from './surfaceCoat';
import { buildClassicGlassesGroup } from './addonBuilder';

/**
 * Collapses dozens of individual hair lock/puff/curl meshes into 1 merged Mesh per material
 * with castShadow disabled (the head silhouette already casts the character's shadow).
 */
function bakeHairGroupByMaterial(scaleGroup: THREE.Group): void {
  scaleGroup.updateMatrixWorld(true);
  const invRoot = scaleGroup.matrixWorld.clone().invert();
  const relMat = new THREE.Matrix4();
  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const oldGeos: THREE.BufferGeometry[] = [];

  scaleGroup.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry || !mesh.material || Array.isArray(mesh.material)) return;
    const pos = mesh.geometry.getAttribute('position');
    if (!pos || pos.count === 0) return;

    oldGeos.push(mesh.geometry);
    const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    relMat.multiplyMatrices(invRoot, mesh.matrixWorld);
    g.applyMatrix4(relMat);

    if (relMat.determinant() < 0) {
      const p = g.getAttribute('position');
      for (let i = 0; i + 2 < p.count; i += 3) {
        const x1 = p.getX(i + 1), y1 = p.getY(i + 1), z1 = p.getZ(i + 1);
        p.setXYZ(i + 1, p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2));
        p.setXYZ(i + 2, x1, y1, z1);
      }
      p.needsUpdate = true;
      g.deleteAttribute('normal');
    }

    const vCount = g.getAttribute('position').count;
    const hasColor = Boolean(g.getAttribute('color'));
    for (const attr of Object.keys(g.attributes)) {
      if (attr !== 'position' && attr !== 'normal' && attr !== 'uv' && !(hasColor && attr === 'color')) {
        g.deleteAttribute(attr);
      }
    }
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    if (!g.getAttribute('uv')) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(vCount * 2), 2));
    }

    let list = buckets.get(mesh.material);
    if (!list) {
      list = [];
      buckets.set(mesh.material, list);
    }
    list.push(g);
  });

  if (buckets.size === 0) return;

  for (let i = scaleGroup.children.length - 1; i >= 0; i--) {
    scaleGroup.remove(scaleGroup.children[i]);
  }
  for (let i = 0; i < oldGeos.length; i++) {
    oldGeos[i].dispose();
  }

  buckets.forEach((geos, mat) => {
    // Harmonize optional vertex color attribute across bucket
    const anyColor = geos.some((g) => Boolean(g.getAttribute('color')));
    if (anyColor) {
      for (const g of geos) {
        if (!g.getAttribute('color')) {
          const vc = g.getAttribute('position').count;
          const white = new Float32Array(vc * 3);
          white.fill(1);
          g.setAttribute('color', new THREE.BufferAttribute(white, 3));
        }
      }
    }
    const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
    if (geos.length > 1) {
      for (let i = 0; i < geos.length; i++) geos[i].dispose();
    }
    if (!merged) return;
    merged.computeBoundingSphere();
    const m = new THREE.Mesh(merged, mat);
    m.name = 'CharHairMerged';
    m.castShadow = false;
    m.receiveShadow = true;
    scaleGroup.add(m);
  });
}

export function createSculptedLockGeometry(
  pts: THREE.Vector3[],
  rBase: number,
  rMid: number,
  rTip: number,
  flattenRadial = 0.55,
  spikeSharpness = 0.1,
  scalpCenterRef?: THREE.Vector3
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.45);
  const lengthSegs = Math.max(7, Math.min(13, pts.length * 3));
  const radialSegs = 7;
  const ringVerts = radialSegs + 1;
  const vertCount = (lengthSegs + 1) * ringVerts;
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  const tangents: THREE.Vector3[] = [];
  for (let i = 0; i <= lengthSegs; i++) {
    tangents.push(curve.getTangent(i / lengthSegs).normalize());
  }

  // Orient normal axis outward from the skull center when available so ribbons wrap wide & flat against the scalp
  const normals: THREE.Vector3[] = [];
  const binormals: THREE.Vector3[] = [];
  const t0 = tangents[0];
  let n0: THREE.Vector3;
  if (scalpCenterRef) {
    const out0 = pts[0].clone().sub(scalpCenterRef);
    out0.addScaledVector(t0, -out0.dot(t0));
    if (out0.lengthSq() > 1e-6) {
      n0 = out0.normalize();
    } else {
      const refVec = Math.abs(t0.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
      n0 = new THREE.Vector3().crossVectors(t0, refVec).normalize();
    }
  } else {
    const refVec = Math.abs(t0.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    n0 = new THREE.Vector3().crossVectors(t0, refVec).normalize();
  }
  normals.push(n0);
  binormals.push(new THREE.Vector3().crossVectors(t0, n0).normalize());

  const rotQ = new THREE.Quaternion();
  for (let i = 1; i <= lengthSegs; i++) {
    const prevT = tangents[i - 1];
    const curT = tangents[i];
    const dotVal = THREE.MathUtils.clamp(prevT.dot(curT), -1, 1);
    const prevN = normals[i - 1];
    let nextN: THREE.Vector3;
    if (dotVal < 0.9999 && dotVal > -0.9999) {
      const axis = new THREE.Vector3().crossVectors(prevT, curT).normalize();
      rotQ.setFromAxisAngle(axis, Math.acos(dotVal));
      nextN = prevN.clone().applyQuaternion(rotQ).normalize();
    } else {
      nextN = prevN.clone();
    }
    if (scalpCenterRef) {
      const pCur = curve.getPoint(i / lengthSegs);
      const outDir = pCur.sub(scalpCenterRef);
      outDir.addScaledVector(curT, -outDir.dot(curT));
      if (outDir.lengthSq() > 1e-6) {
        outDir.normalize();
        if (nextN.dot(outDir) < 0) outDir.negate();
        nextN.lerp(outDir, 0.55).normalize();
      }
    }
    normals.push(nextN);
    binormals.push(new THREE.Vector3().crossVectors(curT, nextN).normalize());
  }

  const tmpPt = new THREE.Vector3();
  const sharp = THREE.MathUtils.clamp(spikeSharpness, 0, 1);
  const tipMin = rTip * (1 - sharp * 0.72);

  for (let i = 0; i <= lengthSegs; i++) {
    const u = i / lengthSegs;
    const p = curve.getPoint(u, tmpPt);
    const n = normals[i];
    const b = binormals[i];

    // Smooth root swell -> mid body -> feathered/tapered tip
    let rad: number;
    if (u < 0.22) {
      const k = u / 0.22;
      rad = THREE.MathUtils.lerp(rBase * 0.78, rMid, 0.5 - 0.5 * Math.cos(k * Math.PI));
    } else {
      const k = (u - 0.22) / 0.78;
      const taperPow = 1 + sharp * 0.85;
      rad = THREE.MathUtils.lerp(rMid, Math.max(0.003, tipMin), Math.pow(k, taperPow));
    }
    if (i === lengthSegs) {
      rad = Math.max(0.0022, rad * (0.58 - sharp * 0.42));
    }

    // Thin radially against scalp (n), wide tangentially across neighboring locks (b)
    const rOut = rad * THREE.MathUtils.lerp(flattenRadial, 0.9, sharp * 0.65);
    const rWide = rad * (1.35 - sharp * 0.35);

    for (let j = 0; j <= radialSegs; j++) {
      const ang = (j / radialSegs) * Math.PI * 2;
      const groove = 1 + 0.08 * Math.cos(ang * 2) * (1 - u * 0.4);
      const ca = Math.cos(ang) * rOut * groove;
      const sa = Math.sin(ang) * rWide * groove;
      const idx = (i * ringVerts + j) * 3;
      positions[idx] = p.x + n.x * ca + b.x * sa;
      positions[idx + 1] = p.y + n.y * ca + b.y * sa;
      positions[idx + 2] = p.z + n.z * ca + b.z * sa;
      const uvIdx = (i * ringVerts + j) * 2;
      uvs[uvIdx] = j / radialSegs;
      uvs[uvIdx + 1] = i / lengthSegs;
    }
  }

  for (let i = 0; i < lengthSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * ringVerts + j;
      const b = (i + 1) * ringVerts + j;
      const c = (i + 1) * ringVerts + (j + 1);
      const d = i * ringVerts + (j + 1);
      indices.push(a, d, b, d, c, b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function createSpiralCurlGeometry(
  anchor: THREE.Vector3,
  outwardDir: THREE.Vector3,
  radius: number,
  drop: number,
  turns: number,
  tubeBaseR: number
): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  const steps = Math.max(10, Math.round(turns * 10));
  const dir = outwardDir.clone().normalize();
  const sidePerp = new THREE.Vector3(-dir.z, 0, dir.x).normalize();
  if (sidePerp.lengthSq() < 0.01) sidePerp.set(1, 0, 0);

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const ang = t * turns * Math.PI * 2;
    const coilR = radius * (0.45 + 0.55 * Math.sin(t * Math.PI * 0.85));
    pts.push(
      new THREE.Vector3(
        anchor.x + dir.x * (Math.cos(ang) * coilR * 0.7 + coilR * 0.35) + sidePerp.x * Math.sin(ang) * coilR,
        anchor.y - t * drop,
        anchor.z + dir.z * (Math.cos(ang) * coilR * 0.7 + coilR * 0.35) + sidePerp.z * Math.sin(ang) * coilR
      )
    );
  }
  return createSculptedLockGeometry(pts, tubeBaseR, tubeBaseR * 0.92, tubeBaseR * 0.38, 0.88, 0.08);
}

export function buildLayeredHairGroup(
  doc: CharacterMakerDoc,
  ext: ResolvedCharacterExtras,
  crownLocalY: number,
  skullRx: number,
  skullRz: number,
  spatial?: HeadHairSpatialContext
): THREE.Group | null {
  if (doc.hairStyle === 'none') return null;

  const cfg = ext.hairConfig;
  if (!cfg.left.enabled && !cfg.right.enabled && cfg.layout !== 'crest' && cfg.layout !== 'mane') {
    return null;
  }

  const rootGroup = new THREE.Group();
  rootGroup.name = 'CharHair';

  // Measure actual sculpted head coordinates via headSdf so hair hugs any custom skull/crown shape
  let crownTopLocal = new THREE.Vector3(0, crownLocalY, 0);
  let rx = Math.max(0.09, skullRx * 1.01);
  let rz = Math.max(0.09, skullRz * 1.01);
  let ry = Math.max(rx * 0.72, crownLocalY * 0.98);
  let skullCy = -ry;
  let eyeCenterY = -ry * 0.35;
  let eyeSpacing = doc.eyeSpacing;
  let eyeRadius = doc.eyeSize * 0.8;

  // Interior spine points in world space for SDF outward ray projection
  const spineLowWorld = new THREE.Vector3(
    0,
    spatial ? THREE.MathUtils.lerp(spatial.headBotY, spatial.headBonePos.y, 0.65) : 0,
    spatial ? spatial.headForwardTilt : 0
  );
  const spineTopWorld = new THREE.Vector3(
    0,
    spatial ? Math.max(spatial.headBonePos.y + 0.04, spatial.crownEndY - 0.015) : 0,
    spatial ? THREE.MathUtils.lerp(spatial.headForwardTilt, spatial.headForwardTilt * 0.85 + spatial.crownOffsetZ, 0.75) : 0
  );

  if (spatial) {
    eyeSpacing = spatial.eyeSpacing;
    eyeRadius = spatial.eyeRadius;
    // Ensure spineTopWorld sits strictly inside the SDF interior
    for (let s = 0; s < 5; s++) {
      if (spatial.headSdf.evaluate(spineTopWorld.x, spineTopWorld.y, spineTopWorld.z) < -0.015) break;
      spineTopWorld.lerp(spatial.headBonePos, 0.25);
    }
    const midSpine = spineLowWorld.clone().lerp(spineTopWorld, 0.55);
    if (spatial.headSdf.evaluate(midSpine.x, midSpine.y, midSpine.z) >= -0.01) {
      midSpine.copy(spatial.headBonePos);
    }

    const toHeadLocal = (w: THREE.Vector3) => w.clone().sub(spatial.headBonePos);
    const probeOut = (orig: THREE.Vector3, dir: THREE.Vector3) =>
      spatial.headSdf.projectOutwardFromInterior(orig, dir, 0.85) ??
      spatial.headSdf.projectPointToSurface(orig.clone().addScaledVector(dir, 0.24), dir, 22);

    const topHit = probeOut(spineTopWorld, new THREE.Vector3(0, 1, 0));
    const rightHit = probeOut(midSpine, new THREE.Vector3(1, 0.08, 0).normalize());
    const frontHit = probeOut(midSpine, new THREE.Vector3(0, 0.15, 1).normalize());
    const backHit = probeOut(midSpine, new THREE.Vector3(0, 0.12, -1).normalize());

    crownTopLocal = toHeadLocal(topHit.point);
    rx = Math.max(0.085, Math.abs(rightHit.point.x - midSpine.x));
    rz = Math.max(0.085, (Math.abs(frontHit.point.z - midSpine.z) + Math.abs(backHit.point.z - midSpine.z)) * 0.5);
    ry = Math.max(rx * 0.65, topHit.point.y - midSpine.y);
    skullCy = -ry;
    eyeCenterY = spatial.eyeLocalY - crownTopLocal.y;
  }

  rootGroup.position.set(
    ext.hairOffsetX,
    crownTopLocal.y + ext.hairOffsetY,
    crownTopLocal.z + ext.hairOffsetZ
  );
  rootGroup.rotation.set(
    THREE.MathUtils.degToRad(ext.hairRotX),
    THREE.MathUtils.degToRad(ext.hairRotY),
    THREE.MathUtils.degToRad(ext.hairRotZ)
  );

  const scaleGroup = new THREE.Group();
  const s = THREE.MathUtils.clamp((doc.hairSize || 1) * ext.hairScale, 0.25, 3.0);
  scaleGroup.scale.setScalar(s);
  rootGroup.add(scaleGroup);

  const isSweptSidePart = doc.hairStyle === 'sweptSidePart';
  const hairSpec = ext.detailMaterials.hair;
  const hairMat = new THREE.MeshStandardMaterial({
    color: doc.hairColor,
    roughness: hairSpec.roughness,
    metalness: hairSpec.metalness,
    side: THREE.DoubleSide,
  });
  applyDetailMaterialSpec(hairMat, hairSpec, 'hair', 0.0042);
  const accentMat = new THREE.MeshStandardMaterial({
    color: ext.hairAccentColor,
    roughness: Math.max(0.08, Math.min(0.95, hairSpec.roughness * 0.85)),
    metalness: hairSpec.metalness,
    side: THREE.DoubleSide,
  });

  const r = (rx + rz) * 0.5;
  const scalpCenterLocal = new THREE.Vector3(0, skullCy, 0);

  const addLockMesh = (
    parent: THREE.Object3D,
    pts: THREE.Vector3[],
    rBase: number,
    rMid: number,
    rTip: number,
    flatten = 0.52,
    spike = 0.1,
    mat = hairMat
  ) => {
    const geo = createSculptedLockGeometry(pts, rBase, rMid, rTip, flatten, spike, scalpCenterLocal);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  // Sample exact SDF skin surface point + outward normal in scaleGroup-local coordinates
  const sampleHeadSurface = (
    sideSign: 1 | -1,
    phi: number,
    az: number,
    extraLift: number,
    flatnessMult = 1.0
  ): { point: THREE.Vector3; normal: THREE.Vector3 } => {
    const dir = new THREE.Vector3(
      sideSign * Math.sin(phi) * Math.sin(az),
      Math.cos(phi),
      Math.sin(phi) * Math.cos(az)
    ).normalize();

    if (spatial) {
      const upperMix = THREE.MathUtils.clamp(1 - phi / 1.35, 0, 1);
      const origWorld = spineLowWorld.clone().lerp(spineTopWorld, 0.42 + upperMix * 0.52);
      if (spatial.headSdf.evaluate(origWorld.x, origWorld.y, origWorld.z) >= -0.01) {
        origWorld.copy(spatial.headBonePos);
      }
      const hit =
        spatial.headSdf.projectOutwardFromInterior(origWorld, dir, 0.85) ??
        spatial.headSdf.projectPointToSurface(origWorld.clone().addScaledVector(dir, r), dir, 22);
      const worldPt = spatial.deformHeadPoint ? spatial.deformHeadPoint(hit.point.clone()) : hit.point;
      const pt = worldPt.clone().sub(spatial.headBonePos).sub(crownTopLocal);
      const crownLiftTerm = Math.max(0, hit.normal.y) * (flatnessMult - 0.92) * 0.045;
      pt.addScaledVector(hit.normal, extraLift + crownLiftTerm);
      return { point: pt, normal: hit.normal.clone().normalize() };
    }

    // Fallback analytic ellipsoid if spatial context is absent
    const sp = Math.sin(phi);
    const cp = Math.cos(phi);
    const pt = new THREE.Vector3(
      sideSign * Math.sin(az) * sp * rx,
      skullCy + cp * ry,
      Math.cos(az) * sp * rz
    );
    const normal = new THREE.Vector3(pt.x / rx, (pt.y - skullCy) / ry, pt.z / rz).normalize();
    const crownLiftTerm = Math.max(0, normal.y) * (flatnessMult - 0.92) * 0.045;
    pt.addScaledVector(normal, extraLift + crownLiftTerm);
    return { point: pt, normal };
  };

  // Sample exact SDF skin point along the crown part line at lateral xOffset and forward/back angle (-1..+1)
  const samplePartLineSurface = (
    partXLocal: number,
    zFrac: number,
    extraLift: number,
    flatnessMult = 1.0
  ): { point: THREE.Vector3; normal: THREE.Vector3 } => {
    const phiAngle = zFrac * 0.82; // 0 = crown top, + = toward forehead, - = toward occiput
    const dir = new THREE.Vector3(
      THREE.MathUtils.clamp(partXLocal / Math.max(0.08, rx), -0.65, 0.65),
      Math.cos(phiAngle),
      Math.sin(phiAngle)
    ).normalize();
    if (spatial) {
      const origWorld = spineLowWorld.clone().lerp(spineTopWorld, 0.72);
      origWorld.x += partXLocal * 0.35;
      if (spatial.headSdf.evaluate(origWorld.x, origWorld.y, origWorld.z) >= -0.01) {
        origWorld.copy(spatial.headBonePos);
      }
      const hit =
        spatial.headSdf.projectOutwardFromInterior(origWorld, dir, 0.85) ??
        spatial.headSdf.projectPointToSurface(origWorld.clone().addScaledVector(dir, r), dir, 22);
      const worldPt = spatial.deformHeadPoint ? spatial.deformHeadPoint(hit.point.clone()) : hit.point;
      const pt = worldPt.clone().sub(spatial.headBonePos).sub(crownTopLocal);
      const crownLiftTerm = Math.max(0, hit.normal.y) * (flatnessMult - 0.92) * 0.045;
      pt.addScaledVector(hit.normal, extraLift + crownLiftTerm);
      return { point: pt, normal: hit.normal.clone().normalize() };
    }
    const base = sampleHeadSurface(partXLocal >= 0 ? 1 : -1, Math.abs(phiAngle), zFrac >= 0 ? 0.15 : Math.PI - 0.15, extraLift, flatnessMult);
    base.point.x = partXLocal;
    return base;
  };

  const partX = THREE.MathUtils.clamp(cfg.partShift, -rx * 0.58, rx * 0.58);
  const halfPartGap = Math.max(0, cfg.partGap * 0.5);

  const buildSideHair = (sideSign: 1 | -1, sideCfg: CharacterHairSideConfig) => {
    if (!sideCfg.enabled) return;

    const sideGroup = new THREE.Group();
    sideGroup.name = sideSign > 0 ? 'HairSide_L' : 'HairSide_R';
    const effOffX = sideSign > 0 ? sideCfg.offsetX : (cfg.mirrorSides ? -sideCfg.offsetX : sideCfg.offsetX);
    sideGroup.position.set(effOffX, sideCfg.offsetY, sideCfg.offsetZ);

    // Scale side around its own crown-side pivot so scaling doesn't cross over the center part
    const pivotX = partX + sideSign * (halfPartGap + rx * 0.32);
    const pivotY = -ry * 0.18;
    const pivotGroup = new THREE.Group();
    pivotGroup.position.set(pivotX, pivotY, 0);
    pivotGroup.scale.setScalar(THREE.MathUtils.clamp(sideCfg.scale, 0.45, 1.9));
    const inner = new THREE.Group();
    inner.position.set(-pivotX, -pivotY, 0);
    pivotGroup.add(inner);
    sideGroup.add(pivotGroup);
    scaleGroup.add(sideGroup);

    const hug = sideCfg.skinHug;
    const full = THREE.MathUtils.clamp(sideCfg.fullness, 0.35, 2.2);
    const flat = THREE.MathUtils.clamp(sideCfg.flatness, 0.35, 1.9);
    const len = THREE.MathUtils.clamp(sideCfg.length, 0.18, 2.4);
    const spike = THREE.MathUtils.clamp(sideCfg.spikiness, 0, 1);
    const puff = THREE.MathUtils.clamp(sideCfg.puffiness, 0, 1);
    const pScale = THREE.MathUtils.clamp(sideCfg.puffScale, 0.35, 2.1);
    const flare = THREE.MathUtils.clamp(sideCfg.flare, -1, 1);
    const bangs = THREE.MathUtils.clamp(sideCfg.bangsDrop, 0, 1);

    const partRootX = partX + sideSign * Math.max(0.002, halfPartGap);
    const lockR = r * 0.16 * full;
    // Offset centerline by roughly half ribbon thickness so hair sits flush outside scalp curve
    const surfaceOffset = hug + lockR * 0.46;
    const drapeDrop = r * (0.18 + len * 1.15);

    const hasCustomBackLen = typeof cfg.backLength === 'number' && Number.isFinite(cfg.backLength);
    const backLen = THREE.MathUtils.clamp(hasCustomBackLen ? cfg.backLength! : len, 0.18, 2.4);
    const backDrapeDrop = r * (0.18 + backLen * 1.15);
    const isBackShortStyle = backLen < 0.65;
    const backOffY = THREE.MathUtils.clamp(cfg.backOffsetY ?? 0, -0.18, 0.18);
    const backOffZ = THREE.MathUtils.clamp(cfg.backOffsetZ ?? 0, -0.18, 0.18);
    const backWidth = THREE.MathUtils.clamp(cfg.backWidth ?? 1.0, 0.45, 1.65);

    // 1. AFRO DUAL-SIDE PUFF CLOUD LAYOUT
    if (cfg.layout === 'afroSides') {
      const puffBaseR = r * 0.24 * pScale * (0.72 + full * 0.28);
      const puffCountPhi = 4;
      const puffCountAz = 6;
      for (let pi = 0; pi < puffCountPhi; pi++) {
        const pf = pi / (puffCountPhi - 1);
        for (let ai = 0; ai < puffCountAz; ai++) {
          const af = ai / (puffCountAz - 1);
          const baseAzStart = THREE.MathUtils.lerp(0.58, 0.24, bangs) + af * (Math.PI - THREE.MathUtils.lerp(0.58, 0.24, bangs));
          const backMix = THREE.MathUtils.smoothstep(baseAzStart, Math.PI * 0.62, Math.PI * 0.85);
          const azStart = THREE.MathUtils.lerp(
            baseAzStart,
            THREE.MathUtils.clamp(Math.PI - (Math.PI - baseAzStart) * backWidth, Math.PI * 0.48, Math.PI),
            backMix
          );
          const effLen = THREE.MathUtils.lerp(len, backLen, backMix);
          const phi = THREE.MathUtils.lerp(0.16, 1.28 + Math.min(0.45, (effLen - 0.7) * 0.35), pf);
          const seed = hashInt01((pi * 31 + ai * 17) * (sideSign > 0 ? 3 : 7) + 19);
          const { point: p } = sampleHeadSurface(sideSign, phi, azStart, hug + puffBaseR * 0.48 + (seed - 0.5) * 0.014, flat);
          // Enforce strictly on side of part line
          const minX = partRootX + sideSign * puffBaseR * 0.38;
          if (sideSign > 0 ? p.x < minX : p.x > minX) {
            p.x = minX;
          }
          if (pf > 0.55) {
            p.x += sideSign * flare * 0.03 * pf;
            p.y -= Math.max(0, effLen - 0.75) * r * 0.42 * (pf - 0.5);
          }
          p.y += backOffY * backMix * (0.35 + pf * 0.65);
          p.z += backOffZ * backMix * (0.35 + pf * 0.65);
          const pr = puffBaseR * (0.76 + seed * 0.36) * (1 - pf * 0.12);
          const geo = new THREE.SphereGeometry(pr, 11, 9);
          const m = new THREE.Mesh(geo, hairMat);
          m.position.copy(p);
          m.scale.set(1.06, THREE.MathUtils.clamp(0.75 + flat * 0.2, 0.6, 1.3), 1.02);
          m.castShadow = true;
          m.receiveShadow = true;
          inner.add(m);
        }
      }
    } else {
      // 2. PARTED LOCKS / SPIKY LOCKS BASE (anchored directly onto the SDF head surface)
      // A) Crown & Side Drape Locks (9 feathered, staggered ribbon locks fanning organically from temple -> ear)
      const sideLockCount = 9;
      for (let i = 0; i < sideLockCount; i++) {
        const f = i / (sideLockCount - 1);
        const az = THREE.MathUtils.lerp(0.54, Math.PI * 0.65, f);
        const hSeed = hashInt01(i * 41 + (sideSign > 0 ? 11 : 29));
        const hSeed2 = hashInt01(i * 67 + 17);
        const backMix = THREE.MathUtils.smoothstep(az, Math.PI * 0.54, Math.PI * 0.65) * 0.35;
        const effLen = THREE.MathUtils.lerp(len, backLen, backMix);
        const effDrapeDrop = THREE.MathUtils.lerp(drapeDrop, backDrapeDrop, backMix);
        const isLocalShort = effLen < 0.65;
        const templeTaper = f < 0.28 ? THREE.MathUtils.lerp(0.76, 1.0, f / 0.28) : 1.0;

        const zFrac = Math.cos(az) * 0.72;
        const pRoot = samplePartLineSurface(
          partRootX + sideSign * (0.003 + f * 0.005),
          zFrac,
          surfaceOffset + 0.004,
          flat
        ).point;
        pRoot.y += backOffY * backMix * 0.22;
        pRoot.z += backOffZ * backMix * 0.22;

        const pUpper = sampleHeadSurface(sideSign, 0.38, az, surfaceOffset + 0.005 + hSeed * 0.004, flat).point;
        pUpper.x = sideSign > 0 ? Math.max(partRootX + 0.01, pUpper.x) : Math.min(partRootX - 0.01, pUpper.x);
        pUpper.y += backOffY * backMix * 0.50;
        pUpper.z += backOffZ * backMix * 0.50;

        const pCrownSide = sampleHeadSurface(sideSign, 0.76, az, surfaceOffset + 0.004 + spike * 0.008 + hSeed2 * 0.004, flat).point;
        pCrownSide.y += backOffY * backMix * 0.75;
        pCrownSide.z += backOffZ * backMix * 0.75;

        let lockPts: THREE.Vector3[];
        let pTip: THREE.Vector3;

        if (isLocalShort) {
          // Layered human taper: shorter wispy temple edges blending toward fuller crown & ear tuck instead of a bowl-cut shelf
          const baseTipPhi = THREE.MathUtils.lerp(0.94, 1.46, (effLen - 0.18) / 0.47);
          const layerWave = (hSeed - 0.5) * 0.22 + (hSeed2 - 0.5) * 0.12;
          const tipPhi = THREE.MathUtils.clamp(
            baseTipPhi * THREE.MathUtils.lerp(0.84, 1.04, templeTaper) + f * 0.14 + layerWave,
            0.78,
            1.68
          );
          const pMidLow = sampleHeadSurface(sideSign, (0.76 + tipPhi) * 0.5, az, surfaceOffset + 0.003, flat).point;
          pMidLow.y += backOffY * backMix * 0.88;
          pMidLow.z += backOffZ * backMix * 0.88;
          const tipHit = sampleHeadSurface(
            sideSign,
            tipPhi,
            az,
            surfaceOffset * 0.82 + Math.max(0, flare) * 0.02 + spike * 0.03 * (0.4 + hSeed * 0.6),
            flat
          );
          pTip = tipHit.point;
          pTip.addScaledVector(tipHit.normal, flare * 0.014 - (1 - templeTaper) * 0.006);
          pTip.z += (hSeed2 - 0.5) * 0.014;
          pTip.y += backOffY * backMix;
          pTip.z += backOffZ * backMix;
          lockPts = [pRoot, pUpper, pCrownSide, pMidLow, pTip];
        } else {
          // Medium / Long styles hug temples gently and cascade in staggered S-curves past shoulders
          const templeHit = sampleHeadSurface(sideSign, 1.18, az, surfaceOffset + 0.006 + spike * 0.011, flat);
          const pTemple = templeHit.point;
          pTemple.y += backOffY * backMix * 0.85;
          pTemple.z += backOffZ * backMix * 0.85;
          const featherBias = f < 0.22 ? 0.72 + f : 0.9 + Math.sin(f * Math.PI) * 0.18;
          const extraDrop = Math.max(0.03, effDrapeDrop - r * 0.34) * (featherBias + (hSeed - 0.5) * 0.18);
          const flareDist = flare * 0.044 + spike * 0.04 * (0.4 + hSeed * 0.6);
          const horizOut = new THREE.Vector3(templeHit.normal.x, 0, templeHit.normal.z);
          if (horizOut.lengthSq() > 1e-4) horizOut.normalize();
          const waveZ = (hSeed2 - 0.5) * 0.026;

          const pMidDrop = pTemple
            .clone()
            .add(new THREE.Vector3(sideSign * 0.006 * (hSeed - 0.4), -extraDrop * 0.5, waveZ * 0.7))
            .addScaledVector(horizOut, flareDist * 0.42);
          pTip = pTemple
            .clone()
            .add(new THREE.Vector3(sideSign * -0.004 * (hSeed2 - 0.3), -extraDrop, -waveZ * 0.5))
            .addScaledVector(horizOut, flareDist);
          pMidDrop.y += backOffY * backMix * 0.10;
          pMidDrop.z += backOffZ * backMix * 0.10;
          pTip.y += backOffY * backMix * 0.15;
          pTip.z += backOffZ * backMix * 0.15;
          lockPts = [pRoot, pUpper, pCrownSide, pTemple, pMidDrop, pTip];
        }

        const strandWidthJitter = 0.82 + hSeed * 0.28;
        addLockMesh(
          inner,
          lockPts,
          lockR * 0.78 * strandWidthJitter,
          lockR * 0.98 * strandWidthJitter,
          lockR * Math.max(0.16, 0.28 - spike * 0.14),
          THREE.MathUtils.clamp(0.42 + full * 0.05, 0.36, 0.66),
          spike
        );

        // End curls or flipped bob curls at lock tips
        if (cfg.detailStyle === 'endCurls' && i >= 1) {
          const outDir = new THREE.Vector3(pTip.x, 0, pTip.z).normalize();
          const curlR = r * 0.13 * cfg.detailScale * (0.75 + hSeed * 0.35);
          const curlGeo = createSpiralCurlGeometry(
            pTip.clone().add(new THREE.Vector3(0, 0.01 + cfg.detailOffsetY, 0)),
            outDir,
            curlR,
            r * (0.28 + cfg.detailCurl * 0.16) * cfg.detailScale,
            1.1 + cfg.detailCurl * 0.9,
            lockR * 0.5 * cfg.detailScale
          );
          const curlMesh = new THREE.Mesh(curlGeo, hairMat);
          curlMesh.castShadow = true;
          inner.add(curlMesh);
        } else if (cfg.detailStyle === 'bobFlip' && i <= 7) {
          const outDir = new THREE.Vector3(pTip.x, 0, pTip.z).normalize();
          const fScale = cfg.detailScale;
          const flipPts = [
            pTip.clone().add(new THREE.Vector3(0, 0.014 + cfg.detailOffsetY, 0)),
            pTip.clone().addScaledVector(outDir, 0.032 * fScale).add(new THREE.Vector3(0, -0.008 * cfg.detailCurl + cfg.detailOffsetY, 0)),
            pTip.clone().addScaledVector(outDir, 0.064 * fScale).add(new THREE.Vector3(0, 0.02 * cfg.detailCurl + cfg.detailOffsetY, 0)),
            pTip.clone().addScaledVector(outDir, 0.052 * fScale).add(new THREE.Vector3(0, 0.044 * cfg.detailCurl + cfg.detailOffsetY, 0)),
          ];
          addLockMesh(inner, flipPts, lockR * 0.68, lockR * 0.62, lockR * 0.22, 0.62, 0.18);
        }
      }

      // B) Front Hairline / Feathered Curtain & Side-Swept Bangs (7 tapered strands avoiding blunt horizontal bowl shelves)
      const bangCount = 7;
      const bangFloorY = THREE.MathUtils.lerp(
        eyeCenterY + eyeRadius * 1.62,
        eyeCenterY + eyeRadius * 0.22,
        bangs
      );
      const browForwardLift = surfaceOffset + 0.005 + bangs * 0.009;
      for (let b = 0; b < bangCount; b++) {
        const bf = b / (bangCount - 1);
        const bSeed = hashInt01(b * 23 + (sideSign > 0 ? 5 : 19));
        const bSeed2 = hashInt01(b * 37 + 13);
        const pStart = samplePartLineSurface(
          partRootX + sideSign * (0.003 + bf * 0.008),
          THREE.MathUtils.lerp(0.64, 0.20, bf),
          surfaceOffset + 0.003,
          flat
        ).point;

        const sweepAz = THREE.MathUtils.lerp(0.14 + halfPartGap * 1.25, 0.72, bf);
        const midPhi = THREE.MathUtils.lerp(0.26, 0.70, bangs);
        // Staggered wispy bangs: shorter feathered center strands, gracefully sweeping longer framing strands near temples
        const curtainArc = THREE.MathUtils.lerp(-0.12, 0.18, bf) + (bSeed - 0.5) * 0.16;
        let dropPhi = THREE.MathUtils.clamp(
          THREE.MathUtils.lerp(0.32, 1.14 + Math.min(0.16, len * 0.07), bangs) + curtainArc,
          0.24,
          1.36
        );

        const pArch = sampleHeadSurface(
          sideSign,
          midPhi * 0.6,
          sweepAz * 0.72,
          surfaceOffset + 0.006,
          flat
        ).point;
        pArch.x =
          sideSign > 0 ? Math.max(partRootX + 0.006, pArch.x) : Math.min(partRootX - 0.006, pArch.x);

        let tipHit = sampleHeadSurface(
          sideSign,
          dropPhi,
          sweepAz,
          browForwardLift + Math.max(0, flare) * 0.012 + spike * 0.014,
          flat
        );
        // Gently stop bangs just over the brow / upper eye rim at max drop instead of slicing over pupils
        if (Math.abs(tipHit.point.x) < eyeSpacing + eyeRadius * 1.18 && tipHit.point.y < bangFloorY) {
          for (let step = 0; step < 4; step++) {
            dropPhi *= 0.84;
            tipHit = sampleHeadSurface(
              sideSign,
              dropPhi,
              sweepAz,
              browForwardLift + Math.max(0, flare) * 0.012 + spike * 0.014,
              flat
            );
            if (tipHit.point.y >= bangFloorY) break;
          }
        }
        const pMid = sampleHeadSurface(
          sideSign,
          (midPhi * 0.6 + dropPhi) * 0.55,
          sweepAz * 0.92,
          browForwardLift,
          flat
        ).point;
        const pTip = tipHit.point;
        pTip.x += sideSign * ((1 - bangs) * 0.016 + bf * 0.016 + (bSeed2 - 0.3) * 0.008);
        pTip.z += 0.004 + bangs * 0.006 + spike * 0.011 * bSeed;

        const wScale = 0.66 + bSeed * 0.28;
        addLockMesh(
          inner,
          [pStart, pArch, pMid, pTip],
          lockR * 0.68 * wScale,
          lockR * 0.84 * wScale,
          lockR * Math.max(0.14, 0.24 - spike * 0.1),
          0.42,
          Math.max(0.06, spike * 0.72)
        );
      }

      // C) Back Nape Locks (6 overlapping ribbon locks across occiput & tapered nape with independent back length & placement)
      const backCount = 6;
      for (let k = 0; k < backCount; k++) {
        const kf = k / (backCount - 1);
        const kSeed = hashInt01(k * 59 + 23);
        const baseAz = THREE.MathUtils.lerp(Math.PI * 0.62, Math.PI * 0.995, kf);
        const az = THREE.MathUtils.clamp(
          Math.PI - (Math.PI - baseAz) * backWidth,
          Math.PI * 0.46,
          Math.PI * 0.998
        );
        const pRoot = samplePartLineSurface(
          partRootX + sideSign * (0.004 + (1 - kf) * 0.01),
          -THREE.MathUtils.lerp(0.32, 0.74, kf),
          surfaceOffset + 0.004,
          flat
        ).point;
        pRoot.y += backOffY * 0.24;
        pRoot.z += backOffZ * 0.24;

        const pUpperBack = sampleHeadSurface(sideSign, 0.68, az, surfaceOffset + 0.005, flat).point;
        pUpperBack.y += backOffY * 0.54;
        pUpperBack.z += backOffZ * 0.54;

        const backMidHit = sampleHeadSurface(sideSign, 1.24, az, surfaceOffset + 0.006, flat);
        const pBackMid = backMidHit.point;
        pBackMid.x = sideSign > 0
          ? Math.max(partRootX + (1 - kf) * 0.006, pBackMid.x)
          : Math.min(partRootX - (1 - kf) * 0.006, pBackMid.x);
        pBackMid.y += backOffY * 0.84;
        pBackMid.z += backOffZ * 0.84;

        let lockPts: THREE.Vector3[];
        let pTip: THREE.Vector3;

        if (isBackShortStyle) {
          const napeVShape = THREE.MathUtils.lerp(0.92, 1.05, kf);
          const napePhi = THREE.MathUtils.lerp(1.28, 1.72, (backLen - 0.18) / 0.47) * napeVShape + (kSeed - 0.5) * 0.08;
          const napeHit = sampleHeadSurface(
            sideSign,
            napePhi,
            az,
            surfaceOffset * 0.88 + Math.max(0, flare) * 0.015,
            flat
          );
          pTip = napeHit.point;
          pTip.y += backOffY;
          pTip.z += backOffZ;
          lockPts = [pRoot, pUpperBack, pBackMid, pTip];
        } else {
          const extraDrop = Math.max(0.03, backDrapeDrop - r * 0.32) * (0.86 + (1 - kf) * 0.1 + (kSeed - 0.5) * 0.08);
          const backLateralScale = Math.pow(backWidth, 0.72);
          const pBackLow = new THREE.Vector3(
            pBackMid.x * (0.3 + 0.7 * backLateralScale),
            pBackMid.y - extraDrop * 0.55 + backOffY * 0.08,
            pBackMid.z - 0.008 - flare * 0.015 + backOffZ * 0.08
          );
          pTip = new THREE.Vector3(
            pBackMid.x * backLateralScale + sideSign * flare * 0.018,
            pBackMid.y - extraDrop + backOffY * 0.16,
            pBackMid.z - 0.014 - flare * 0.034 - spike * 0.025 + backOffZ * 0.16
          );
          lockPts = [pRoot, pUpperBack, pBackMid, pBackLow, pTip];
        }

        addLockMesh(
          inner,
          lockPts,
          lockR * 0.82,
          lockR * 1.0,
          lockR * Math.max(0.18, 0.34 - spike * 0.18),
          0.46,
          spike
        );

        if (cfg.detailStyle === 'endCurls' && k < 3) {
          const outDir = new THREE.Vector3(pTip.x * 0.35, 0, -1).normalize();
          const curlGeo = createSpiralCurlGeometry(
            pTip.clone().add(new THREE.Vector3(0, 0.01 + cfg.detailOffsetY, 0)),
            outDir,
            r * 0.12 * cfg.detailScale,
            r * (0.26 + cfg.detailCurl * 0.15) * cfg.detailScale,
            1.1 + cfg.detailCurl * 0.8,
            lockR * 0.48 * cfg.detailScale
          );
          inner.add(new THREE.Mesh(curlGeo, hairMat));
        }
      }

      // D) Extra Dynamic Spike Tufts when spikySides or spikiness > 0.35
      if (cfg.layout === 'spikySides' || spike > 0.35) {
        const spikeCount = cfg.layout === 'spikySides' ? 6 : 4;
        const sStrength = cfg.layout === 'spikySides' ? Math.max(0.45, spike) : spike;
        for (let sp = 0; sp < spikeCount; sp++) {
          const sf = sp / (spikeCount - 1);
          const az = THREE.MathUtils.lerp(0.35, Math.PI * 0.88, sf);
          const backMix = THREE.MathUtils.smoothstep(az, Math.PI * 0.58, Math.PI * 0.80);
          const effLen = THREE.MathUtils.lerp(len, backLen, backMix);
          const phi = 0.34 + (sp % 2) * 0.32;
          const baseHit = sampleHeadSurface(sideSign, phi, az, surfaceOffset * 0.85, flat);
          const pBase = baseHit.point;
          pBase.x = sideSign > 0 ? Math.max(partRootX + 0.01, pBase.x) : Math.min(partRootX - 0.01, pBase.x);
          pBase.y += backOffY * backMix * 0.45;
          pBase.z += backOffZ * backMix * 0.45;
          const outN = baseHit.normal.clone().lerp(new THREE.Vector3(0, 0.35, -0.25).normalize(), 0.2).normalize();
          const spikeLen = r * (0.38 + effLen * 0.34) * sStrength;
          const pMid = pBase.clone().addScaledVector(outN, spikeLen * 0.52);
          pMid.y += backOffY * backMix * 0.35;
          pMid.z += backOffZ * backMix * 0.35;
          const pEnd = pBase.clone().addScaledVector(outN, spikeLen).add(new THREE.Vector3(sideSign * flare * 0.018, 0.015 * flat, 0));
          pEnd.y += backOffY * backMix * 0.55;
          pEnd.z += backOffZ * backMix * 0.55;
          addLockMesh(inner, [pBase, pMid, pEnd], lockR * 0.88, lockR * 0.68, 0.004, 0.75, 0.95);
        }
      }

      // E) Individual Smaller Curly Puffs Overlay ("puffier with individual smaller puffs")
      if (puff > 0.05) {
        const puffCount = Math.round(6 + puff * 12);
        const puffRBase = r * 0.145 * pScale * (0.65 + puff * 0.45) * (0.75 + full * 0.25);
        for (let pi = 0; pi < puffCount; pi++) {
          const pf = pi / Math.max(1, puffCount - 1);
          const h1 = hashInt01(pi * 53 + (sideSign > 0 ? 7 : 13));
          const h2 = hashInt01(pi * 79 + 3);
          const baseAz = THREE.MathUtils.lerp(0.3 + (1 - bangs) * 0.22, Math.PI * 0.95, pf);
          const backMix = THREE.MathUtils.smoothstep(baseAz, Math.PI * 0.60, Math.PI * 0.82);
          const az = THREE.MathUtils.lerp(
            baseAz,
            THREE.MathUtils.clamp(Math.PI - (Math.PI - baseAz) * backWidth, Math.PI * 0.48, Math.PI),
            backMix
          );
          const effLen = THREE.MathUtils.lerp(len, backLen, backMix);
          const phi = THREE.MathUtils.lerp(0.18, 1.2 + Math.min(0.35, (effLen - 0.5) * 0.22), h1);
          const hit = sampleHeadSurface(sideSign, phi, az, hug + puffRBase * 0.48 + puff * 0.012, flat);
          const pt = hit.point;
          const minX = partRootX + sideSign * puffRBase * 0.48;
          if (sideSign > 0 ? pt.x < minX : pt.x > minX) pt.x = minX;
          if (phi > 0.9) pt.y -= Math.max(0, effLen - 0.6) * r * 0.38 * h2;
          pt.y += backOffY * backMix;
          pt.z += backOffZ * backMix;
          const rad = puffRBase * (0.68 + h2 * 0.52);
          const puffMesh = new THREE.Mesh(new THREE.SphereGeometry(rad, 9, 8), hairMat);
          puffMesh.position.copy(pt);
          puffMesh.scale.set(1.05, 0.92, 1.0);
          puffMesh.castShadow = true;
          inner.add(puffMesh);
        }
      }
    }

    // F) Side-mounted Details: Pigtails & Twin Space Buns
    if (cfg.detailStyle === 'pigtails') {
      const ds = cfg.detailScale;
      const anchor = sampleHeadSurface(sideSign, 1.15, Math.PI * 0.62, hug + 0.016, flat).point;
      anchor.y += cfg.detailOffsetY;
      const tie = new THREE.Mesh(new THREE.TorusGeometry(0.032 * ds, 0.011 * ds, 8, 16), accentMat);
      tie.position.copy(anchor);
      tie.rotation.y = sideSign * 0.72;
      inner.add(tie);

      const tailPts = [
        anchor.clone(),
        anchor.clone().add(new THREE.Vector3(sideSign * 0.065 * ds, -0.02 * ds, -0.018 * ds)),
        anchor.clone().add(new THREE.Vector3(sideSign * 0.095 * ds, -0.14 * ds * (0.7 + len * 0.35), -0.03 * ds)),
        anchor.clone().add(new THREE.Vector3(sideSign * (0.075 + 0.035 * cfg.detailCurl) * ds, -0.24 * ds * (0.7 + len * 0.35), 0.01 * ds)),
      ];
      addLockMesh(inner, tailPts, 0.042 * ds, 0.048 * ds, 0.014 * ds, 0.82, 0.15);
      if (cfg.detailCurl > 0.25) {
        const tipPt = tailPts[tailPts.length - 1];
        const curlGeo = createSpiralCurlGeometry(
          tipPt,
          new THREE.Vector3(sideSign * 0.6, 0, 0.8).normalize(),
          0.022 * ds * cfg.detailCurl,
          0.055 * ds,
          1.2 * cfg.detailCurl,
          0.016 * ds
        );
        inner.add(new THREE.Mesh(curlGeo, hairMat));
      }
    } else if (cfg.detailStyle === 'twinBuns') {
      const ds = cfg.detailScale;
      const bunAnchor = sampleHeadSurface(sideSign, 0.68, Math.PI * 0.56, hug + 0.015, flat).point;
      bunAnchor.y += cfg.detailOffsetY;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.042 * ds, 0.011 * ds, 8, 16), accentMat);
      ring.position.copy(bunAnchor);
      ring.rotation.x = Math.PI * 0.45;
      ring.rotation.y = sideSign * 0.45;
      inner.add(ring);
      const bun = new THREE.Mesh(new THREE.SphereGeometry(r * 0.38 * ds, 14, 12), hairMat);
      bun.position.copy(bunAnchor).add(new THREE.Vector3(sideSign * 0.018 * ds, 0.026 * ds, -0.01 * ds));
      bun.scale.set(1.05, 0.9, 1.05);
      bun.castShadow = true;
      inner.add(bun);
    }
  };

  // Layout dispatcher
  if (doc.hairStyle === 'horseMane') {
    const maneBackLen = THREE.MathUtils.clamp(cfg.backLength ?? cfg.left.length, 0.2, 2.4);
    const maneLenScale = maneBackLen / Math.max(0.2, cfg.left.length || 0.95);
    const maneOffY = THREE.MathUtils.clamp(cfg.backOffsetY ?? 0, -0.18, 0.18);
    const maneOffZ = THREE.MathUtils.clamp(cfg.backOffsetZ ?? 0, -0.18, 0.18);
    const invS = 1 / Math.max(0.25, s);

    // 1. Layered Storybook Forelock (sweeping up from crown between ears and arching over forehead)
    const forelockSpecs: {
      pts: [number, number, number][];
      rBase: number;
      rMid: number;
      rTip: number;
      flatten: number;
      spike: number;
    }[] = [
      // Main sweeping hero forelock lock arching up & right
      {
        pts: [
          [-0.006, -0.010, -0.012],
          [-0.004, 0.044, 0.046],
          [-0.026, 0.052, 0.104],
          [-0.042, 0.022, 0.132],
        ],
        rBase: 0.028,
        rMid: 0.036,
        rTip: 0.008,
        flatten: 0.56,
        spike: 0.35,
      },
      // Secondary forward curl nested beside hero forelock
      {
        pts: [
          [0.012, -0.012, -0.008],
          [0.018, 0.034, 0.044],
          [0.002, 0.042, 0.098],
          [-0.018, 0.018, 0.122],
        ],
        rBase: 0.024,
        rMid: 0.030,
        rTip: 0.007,
        flatten: 0.55,
        spike: 0.38,
      },
      // Upper crest curl flaring slightly opposite for fullness in front silhouette
      {
        pts: [
          [0.004, -0.008, -0.018],
          [0.022, 0.048, 0.018],
          [0.038, 0.068, 0.052],
          [0.022, 0.058, 0.088],
        ],
        rBase: 0.022,
        rMid: 0.028,
        rTip: 0.006,
        flatten: 0.54,
        spike: 0.42,
      },
      // Soft lower brow fringe accent
      {
        pts: [
          [-0.016, -0.014, 0.006],
          [-0.034, 0.020, 0.056],
          [-0.046, 0.004, 0.104],
        ],
        rBase: 0.018,
        rMid: 0.022,
        rTip: 0.005,
        flatten: 0.52,
        spike: 0.40,
      },
    ];
    for (const spec of forelockSpecs) {
      addLockMesh(
        scaleGroup,
        spec.pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
        spec.rBase,
        spec.rMid,
        spec.rTip,
        spec.flatten,
        spec.spike
      );
    }

    // 2. Crown-to-Neck Back Mane Spine + Paired V-Chevron Tiers
    const spinePts: THREE.Vector3[] = [];
    if (spatial) {
      const topWorldY = Math.max(spatial.headBonePos.y + 0.04, spatial.crownEndY);
      const neckBaseY =
        spatial.neckBaseY !== undefined
          ? spatial.neckBaseY + 0.008
          : spatial.headBotY - Math.max(0.12, doc.neck.length * 0.75);
      const evaluator = spatial.bodyEvaluator || spatial.headSdf;
      const count = 9;
      for (let i = 0; i < count; i++) {
        const t = i / (count - 1);
        const wY = THREE.MathUtils.lerp(topWorldY, neckBaseY, t);
        const interiorZ = THREE.MathUtils.lerp(spatial.headBonePos.z, 0.0, t);
        const interiorOrigin = new THREE.Vector3(0, wY, interiorZ);
        // Shoot ray backward to find back surface of head and neck
        const hit =
          evaluator.projectOutwardFromInterior(interiorOrigin, new THREE.Vector3(0, 0, -1), 0.75) ??
          evaluator.projectPointToSurface(
            interiorOrigin.clone().add(new THREE.Vector3(0, 0, -0.4)),
            new THREE.Vector3(0, 0, 1),
            25
          );
        const worldPt = hit.point.clone();
        // Embed root by 16mm into the flesh so there is never a gap at any camera angle
        worldPt.addScaledVector(hit.normal, -0.016);
        // Convert to scaleGroup space
        const localPt = worldPt
          .clone()
          .sub(spatial.headBonePos)
          .sub(crownTopLocal)
          .multiplyScalar(invS);
        localPt.y += maneOffY * 0.35 * invS;
        localPt.z += maneOffZ * 0.35 * invS;
        spinePts.push(localPt);
      }
    } else {
      const headBackBase = sampleHeadSurface(1, 0.36, Math.PI, -0.012, 1.0).point.multiplyScalar(invS);
      const headOcciputMid = sampleHeadSurface(1, 1.02, Math.PI, -0.012, 1.0).point.multiplyScalar(invS);
      const headOcciputLow = sampleHeadSurface(1, 1.54, Math.PI, -0.012, 1.0).point.multiplyScalar(invS);
      const neckDropLocal = Math.min(0.28, Math.max(0.14, doc.neck.length * 0.88)) * invS;
      const neckBackTiltZ = -(doc.headForwardTilt * 0.55) * invS;
      const neckBackEnd = new THREE.Vector3(
        0,
        headOcciputLow.y - neckDropLocal,
        headOcciputLow.z + neckBackTiltZ + 0.015 * invS
      );
      spinePts.push(headBackBase, headOcciputMid, headOcciputLow, neckBackEnd);
    }
    const maneSpineCurve = new THREE.CatmullRomCurve3(spinePts);

    // A) Central spiky swept-back dorsal plume locks (defines side silhouette)
    const spineCount = 8;
    for (let i = 0; i < spineCount; i++) {
      const f = i / (spineCount - 1);
      const rootPt = maneSpineCurve.getPoint(f);

      const archBack = THREE.MathUtils.lerp(0.068, 0.048, f) * maneLenScale * invS;
      const archUp = THREE.MathUtils.lerp(0.046, 0.006, f) * maneLenScale * invS;
      const dropTail = THREE.MathUtils.lerp(0.010, -0.062, Math.pow(f, 1.1)) * maneLenScale * invS;
      const tipBack = THREE.MathUtils.lerp(0.125, 0.072, f) * maneLenScale * invS;
      const taperW = THREE.MathUtils.lerp(1.06, 0.72, Math.pow(f, 1.25));

      addLockMesh(
        scaleGroup,
        [
          rootPt.clone(),
          rootPt
            .clone()
            .add(
              new THREE.Vector3(
                0,
                archUp + maneOffY * 0.25 * invS,
                -archBack + maneOffZ * 0.25 * invS
              )
            ),
          rootPt
            .clone()
            .add(
              new THREE.Vector3(
                0,
                dropTail + maneOffY * 0.45 * invS,
                -tipBack + maneOffZ * 0.45 * invS
              )
            ),
        ],
        0.038 * taperW,
        0.032 * taperW,
        0.006,
        0.62,
        0.68
      );
    }

    // B) Paired V-chevron overlapping locks hugging the back of head & neck (defines back silhouette)
    const tierCount = 8;
    for (let i = 0; i < tierCount; i++) {
      const f = i / (tierCount - 1);
      const rootPt = maneSpineCurve.getPoint(f * 0.94);

      const widthFlare =
        THREE.MathUtils.lerp(0.030, 0.046, Math.sin(f * Math.PI * 0.85)) *
        THREE.MathUtils.lerp(1.0, 0.62, Math.pow(f, 1.45)) *
        invS;
      const tierDrop = THREE.MathUtils.lerp(0.072, 0.092, f) * maneLenScale * invS;
      const backOut = THREE.MathUtils.lerp(0.042, 0.026, f) * maneLenScale * invS;
      const lockThickness = THREE.MathUtils.lerp(0.024, 0.017, Math.pow(f, 1.3));

      ([-1, 1] as const).forEach((side) => {
        const p0 = rootPt.clone().add(new THREE.Vector3(side * 0.006 * invS, 0, 0));
        const p1 = rootPt.clone().add(
          new THREE.Vector3(
            side * widthFlare,
            -tierDrop * 0.28 + maneOffY * 0.2 * invS,
            -backOut + maneOffZ * 0.2 * invS
          )
        );
        const p2 = rootPt.clone().add(
          new THREE.Vector3(
            side * widthFlare * 0.56,
            -tierDrop * 0.72 + maneOffY * 0.35 * invS,
            -backOut * 0.92 + maneOffZ * 0.35 * invS
          )
        );
        const p3 = rootPt.clone().add(
          new THREE.Vector3(
            side * 0.005 * invS,
            -tierDrop + maneOffY * 0.45 * invS,
            -backOut * 0.58 + maneOffZ * 0.45 * invS
          )
        );
        addLockMesh(
          scaleGroup,
          [p0, p1, p2, p3],
          lockThickness * 0.92,
          lockThickness * 1.12,
          0.0045,
          0.58,
          0.42
        );
      });
    }
  } else if (cfg.layout === 'crest') {
    if (doc.hairStyle === 'curlSwirl') {
      addLockMesh(
        scaleGroup,
        [
          new THREE.Vector3(0, -0.005, 0),
          new THREE.Vector3(0, 0.1, 0.04),
          new THREE.Vector3(0, 0.14, 0.11),
          new THREE.Vector3(0, 0.09, 0.13),
        ],
        0.048,
        0.042,
        0.012,
        0.85,
        0.05
      );
    } else if (doc.hairStyle === 'featherTuft') {
      // 4 plump, curved bird crown feather tufts arching gracefully on top of the head
      const tuftSpecs: {
        pts: [number, number, number][];
        rBase: number;
        rMid: number;
        rTip: number;
      }[] = [
        // 1. Tall hero center plume curving up and arching right (-X in camera view)
        {
          pts: [
            [0.004, -0.012, 0.008],
            [-0.012, 0.072, 0.012],
            [-0.048, 0.128, 0.004],
          ],
          rBase: 0.024,
          rMid: 0.036,
          rTip: 0.009,
        },
        // 2. Medium-tall companion plume arching right underneath the hero plume
        {
          pts: [
            [-0.014, -0.012, 0.002],
            [-0.048, 0.055, 0.006],
            [-0.095, 0.078, -0.004],
          ],
          rBase: 0.021,
          rMid: 0.032,
          rTip: 0.008,
        },
        // 3. Jaunty lower right plume flaring outward
        {
          pts: [
            [-0.022, -0.014, -0.006],
            [-0.062, 0.026, -0.004],
            [-0.102, 0.036, -0.012],
          ],
          rBase: 0.018,
          rMid: 0.026,
          rTip: 0.007,
        },
        // 4. Short left accent plume curving up on the left side of the cluster
        {
          pts: [
            [0.022, -0.012, 0.002],
            [0.038, 0.042, 0.004],
            [0.024, 0.078, -0.006],
          ],
          rBase: 0.018,
          rMid: 0.027,
          rTip: 0.007,
        },
      ];
      for (const spec of tuftSpecs) {
        addLockMesh(
          scaleGroup,
          spec.pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
          spec.rBase,
          spec.rMid,
          spec.rTip,
          0.46,
          0.35
        );
      }
    } else {
      // Mohawk / Crest
      const spCount = 5;
      const crestFlat = cfg.left.flatness;
      const crestLen = cfg.left.length;
      const crestBackLen = THREE.MathUtils.clamp(cfg.backLength ?? crestLen, 0.18, 2.4);
      const crestOffY = THREE.MathUtils.clamp(cfg.backOffsetY ?? 0, -0.18, 0.18);
      const crestOffZ = THREE.MathUtils.clamp(cfg.backOffsetZ ?? 0, -0.18, 0.18);
      for (let i = 0; i < spCount; i++) {
        const zFrac = 0.7 - (i / (spCount - 1)) * 1.45;
        const backMix = THREE.MathUtils.smoothstep(-zFrac, 0.05, 0.55);
        const effLen = THREE.MathUtils.lerp(crestLen, crestBackLen, backMix);
        const root = samplePartLineSurface(0, zFrac, 0.005, crestFlat);
        const rPt = root.point.clone();
        rPt.y += crestOffY * backMix * 0.5;
        rPt.z += crestOffZ * backMix * 0.5;
        addLockMesh(
          scaleGroup,
          [
            rPt,
            rPt.clone().addScaledVector(root.normal, (0.08 + effLen * 0.08) * crestFlat),
            rPt
              .clone()
              .addScaledVector(root.normal, (0.14 + effLen * 0.11) * crestFlat)
              .add(new THREE.Vector3(0, crestOffY * backMix * 0.5, -0.02 + crestOffZ * backMix * 0.5)),
          ],
          0.04 * cfg.left.fullness,
          0.032 * cfg.left.fullness,
          0.005,
          0.48,
          Math.max(0.5, cfg.left.spikiness)
        );
      }
    }
  } else if (cfg.layout === 'mane') {
    const count = 12;
    const mScale = (cfg.left.fullness + cfg.right.fullness) * 0.5;
    const mPuff = (cfg.left.puffScale + cfg.right.puffScale) * 0.5;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const hit = sampleHeadSurface(a <= Math.PI ? 1 : -1, Math.min(Math.PI * 0.9, Math.abs(Math.sin(a)) * 1.2 + 0.35), Math.PI * 0.55, cfg.left.skinHug + r * 0.16, cfg.left.flatness);
      const puff = new THREE.Mesh(
        new THREE.SphereGeometry(r * 0.5 * mScale * mPuff, 12, 10),
        hairMat
      );
      puff.position.set(
        Math.sin(a) * r * (1.1 + cfg.left.skinHug),
        skullCy + Math.cos(a) * r * 1.02 * cfg.left.flatness,
        Math.min(-0.02, hit.point.z - rz * 0.18)
      );
      puff.scale.set(1.0, 1.0, 0.85);
      puff.castShadow = true;
      scaleGroup.add(puff);
    }
  } else if (isSweptSidePart) {
    // Glossy Pixar-style swept side part: deep right-of-viewer part (+X), lush elevated S-wave sweeping UP & across toward -X with zero forehead bangs
    const majorCfg = cfg.left.enabled ? cfg.left : cfg.right;
    const minorCfg = cfg.right.enabled ? cfg.right : cfg.left;
    const waveFull = THREE.MathUtils.clamp((majorCfg.fullness || 1.7) / 1.74, 0.55, 1.55);
    const waveFlat = THREE.MathUtils.clamp((majorCfg.flatness || 1.22) / 1.22, 0.65, 1.55);
    const waveHug = majorCfg.skinHug ?? 0.008;
    const partLineX = THREE.MathUtils.clamp(
      cfg.partShift || rx * 0.28,
      -rx * 0.56,
      rx * 0.56
    );
    // Direction of major sweep: when part is on +X (screen right), major wave sweeps toward -X (screen left)
    const majorDir: 1 | -1 = partLineX >= 0 ? -1 : 1;
    const minorDir: 1 | -1 = -majorDir as 1 | -1;

    // 1. Single Cohesive Sculpted Clay S-Wave Shell (high-res SDF-conformed dome with crisp +X part, smooth -X wave crest & temple flick, zero floating planks)
    const segU = 72; // azimuth (-PI .. +PI)
    const segV = 36; // hairline -> crown apex
    const wavePositions = new Float32Array((segU + 1) * (segV + 1) * 3);
    const waveUvs = new Float32Array((segU + 1) * (segV + 1) * 2);
    const waveIndices: number[] = [];

    const partXNorm = THREE.MathUtils.clamp(partLineX / Math.max(0.09, rx), -0.55, 0.55);

    for (let iv = 0; iv <= segV; iv++) {
      const vFrac = iv / segV; // 0 = crown apex, 1 = hairline edge
      for (let iu = 0; iu <= segU; iu++) {
        const uFrac = iu / segU;
        const theta = (uFrac - 0.5) * Math.PI * 2; // -PI .. +PI (0 = front +Z)
        const absAz = Math.abs(theta);

        // High clean forehead in front (0.74), integrated temple sideburns (1.44), arching neatly over ears (1.20), full nape at back (2.36)
        const templeT = THREE.MathUtils.smoothstep(absAz, 0.40, 0.88) * (1 - THREE.MathUtils.smoothstep(absAz, 1.05, 1.48));
        const earArchT = THREE.MathUtils.smoothstep(absAz, 1.05, 1.40) * (1 - THREE.MathUtils.smoothstep(absAz, 1.60, 2.05));
        const backT = THREE.MathUtils.smoothstep(absAz, 1.45, 2.30);
        const maxPhi =
          0.74 +
          templeT * 0.70 +
          earArchT * 0.46 +
          backT * 1.62;

        // Avoid exact pole degeneracy by starting at tiny eps
        const phi = THREE.MathUtils.lerp(0.025, maxPhi, vFrac);
        const sinPhi = Math.sin(phi);
        const ux = sinPhi * Math.sin(theta);
        const uz = sinPhi * Math.cos(theta);
        const sideS: 1 | -1 = ux >= 0 ? 1 : -1;

        const baseSurf = sampleHeadSurface(sideS, phi, absAz, 0, 1.0);
        const pt = baseSurf.point.clone();
        const nrm = baseSurf.normal.clone().normalize();

        // Determine smooth lateral offset from the part line along major (-X) vs minor (+X)
        const signedFromPart = (ux - partXNorm) * majorDir; // > 0 on major wave side, < 0 on minor side
        const crownFrontEnv = THREE.MathUtils.smoothstep(uz, -0.58, 0.52) * (1 - THREE.MathUtils.smoothstep(vFrac, 0.78, 1.0));
        const edgeFeather = 1 - Math.pow(THREE.MathUtils.smoothstep(vFrac, 0.80, 1.0), 1.4) * 0.78;

        // Crisp +X part crease on top/front crown (never cuts back of skull)
        const partProximity = Math.exp(-Math.pow((ux - partXNorm) / 0.085, 2));
        const partZoneEnv = THREE.MathUtils.smoothstep(uz, -0.35, 0.48) * (1 - THREE.MathUtils.smoothstep(phi, 0.72, 1.05));
        const partDip = partProximity * partZoneEnv;

        // Lush smooth wave crest peaking on major side near center-left, tapering gracefully to temple
        const majorWaveEnv =
          signedFromPart > 0
            ? Math.sin(THREE.MathUtils.clamp(signedFromPart / 1.05, 0, 1) * Math.PI) *
              (0.75 + 0.25 * Math.sin(THREE.MathUtils.clamp(signedFromPart * 1.4, 0, Math.PI)))
            : 0;
        const minorCushionEnv =
          signedFromPart < 0
            ? THREE.MathUtils.smoothstep(-signedFromPart, 0.04, 0.35) * (1 - THREE.MathUtils.smoothstep(-signedFromPart, 0.38, 0.85))
            : 0;

        // Subtle longitudinal sculpted flow grooves following the sweep direction
        const flowPhase = (ux * 0.85 + uz * 0.45 + vFrac * 0.55) * Math.PI * 12;
        const grooveRipple = 0.0021 * Math.cos(flowPhase) * (1 - partDip * 0.85) * edgeFeather;

        const baseThickness = 0.015 * waveFull;
        const majorHeight = 0.044 * waveFlat * waveFull * majorWaveEnv * (0.38 + 0.62 * crownFrontEnv);
        const minorHeight = 0.014 * waveFull * minorCushionEnv * (0.4 + 0.6 * crownFrontEnv);
        const partFloor = 0.006;

        const totalLift =
          waveHug +
          THREE.MathUtils.lerp(baseThickness + majorHeight + minorHeight, partFloor, partDip * 0.82) * edgeFeather +
          grooveRipple;

        pt.addScaledVector(nrm, totalLift);

        // Signature soft upward-outward curl/flick at the front major temple edge (-X)
        if (signedFromPart > 0.45 && uz > 0.05 && absAz < 1.15) {
          const flickEdge =
            THREE.MathUtils.smoothstep(vFrac, 0.52, 0.90) *
            THREE.MathUtils.smoothstep(uz, 0.05, 0.45) *
            THREE.MathUtils.smoothstep(signedFromPart, 0.45, 0.82);
          pt.x += majorDir * (0.015 * flickEdge * waveFull);
          pt.y += 0.010 * flickEdge * waveFlat;
        }

        const vIdx = iv * (segU + 1) + iu;
        wavePositions[vIdx * 3] = pt.x;
        wavePositions[vIdx * 3 + 1] = pt.y;
        wavePositions[vIdx * 3 + 2] = pt.z;
        waveUvs[vIdx * 2] = uFrac;
        waveUvs[vIdx * 2 + 1] = vFrac;
      }
    }

    for (let iv = 0; iv < segV; iv++) {
      for (let iu = 0; iu < segU; iu++) {
        const a = iv * (segU + 1) + iu;
        const b = (iv + 1) * (segU + 1) + iu;
        const c = (iv + 1) * (segU + 1) + (iu + 1);
        const d = iv * (segU + 1) + (iu + 1);
        waveIndices.push(a, b, d, b, c, d);
      }
    }

    const waveGeo = new THREE.BufferGeometry();
    waveGeo.setAttribute('position', new THREE.BufferAttribute(wavePositions, 3));
    waveGeo.setAttribute('uv', new THREE.BufferAttribute(waveUvs, 2));
    waveGeo.setIndex(waveIndices);
    waveGeo.computeVertexNormals();
    const waveMesh = new THREE.Mesh(waveGeo, hairMat);
    waveMesh.castShadow = true;
    waveMesh.receiveShadow = true;
    scaleGroup.add(waveMesh);
  } else {
    // Dual-side symmetric or asymmetric hair base
    buildSideHair(1, cfg.left);
    buildSideHair(-1, cfg.mirrorSides ? cfg.left : cfg.right);
  }

  // Global Back/Top Details (Ponytail, High Bun, Braided Crown, Pompadour Crest)
  const ds = cfg.detailScale;
  const dOffY = cfg.detailOffsetY;
  if (cfg.detailStyle === 'ponytail') {
    const tieHit = sampleHeadSurface(1, 1.18, Math.PI, 0.018, 1.0);
    const tiePos = tieHit.point.clone().setX(0);
    tiePos.y += dOffY;
    const tie = new THREE.Mesh(new THREE.TorusGeometry(0.036 * ds, 0.012 * ds, 8, 16), accentMat);
    tie.position.copy(tiePos);
    scaleGroup.add(tie);

    for (let j = -1; j <= 1; j++) {
      const xOff = j * 0.018 * ds;
      addLockMesh(
        scaleGroup,
        [
          tiePos.clone().add(new THREE.Vector3(xOff * 0.3, 0, 0.02)),
          tiePos.clone().add(new THREE.Vector3(xOff, -0.02 * ds, -0.075 * ds)),
          tiePos.clone().add(new THREE.Vector3(xOff * 1.15, -0.14 * ds, -0.11 * ds)),
          tiePos.clone().add(new THREE.Vector3(xOff * 0.9, -0.26 * ds, -0.06 * ds + 0.03 * cfg.detailCurl * ds)),
        ],
        0.034 * ds,
        0.038 * ds,
        0.01 * ds,
        0.72,
        0.18
      );
    }
  } else if (cfg.detailStyle === 'highBun') {
    const bunCenter = samplePartLineSurface(0, -0.22, 0.02, 1.0).point;
    bunCenter.y += dOffY;
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.052 * ds, 0.014 * ds, 8, 18), accentMat);
    band.rotation.x = Math.PI * 0.5;
    band.position.copy(bunCenter).add(new THREE.Vector3(0, -0.008 * ds, 0));
    scaleGroup.add(band);

    const bun = new THREE.Mesh(new THREE.SphereGeometry(r * 0.54 * ds, 16, 14), hairMat);
    bun.scale.set(1.06, 0.88, 1.06);
    bun.position.copy(bunCenter).add(new THREE.Vector3(0, 0.032 * ds, 0));
    bun.castShadow = true;
    scaleGroup.add(bun);
  } else if (cfg.detailStyle === 'braidPlait') {
    const links = 16;
    for (let i = 0; i < links; i++) {
      const a = (i / links) * Math.PI * 2;
      const sideS: 1 | -1 = Math.sin(a) >= 0 ? 1 : -1;
      const az = Math.atan2(Math.abs(Math.sin(a)), Math.cos(a));
      const hit = sampleHeadSurface(sideS, 0.82, az, 0.018, 1.0);
      const link = new THREE.Mesh(
        new THREE.SphereGeometry(0.028 * ds, 10, 8),
        i % 4 === 0 ? accentMat : hairMat
      );
      link.position.copy(hit.point).add(new THREE.Vector3(0, dOffY, 0));
      link.scale.set(1.12, 0.85, 1.12);
      scaleGroup.add(link);
    }
    const backHit = sampleHeadSurface(1, 1.35, Math.PI, 0.02, 1.0).point.setX(0);
    for (let p = 0; p < 6; p++) {
      const bead = new THREE.Mesh(
        new THREE.SphereGeometry(0.034 * ds * (1 - p * 0.1), 10, 8),
        hairMat
      );
      bead.position.set(
        (p % 2 === 0 ? 1 : -1) * 0.011 * ds,
        backHit.y + dOffY - p * 0.052 * ds,
        backHit.z - p * 0.012 * ds
      );
      scaleGroup.add(bead);
    }
  } else if (cfg.detailStyle === 'pompCrest') {
    for (let i = -1; i <= 1; i++) {
      const xOff = i * r * 0.22 * ds;
      const pBack = samplePartLineSurface(xOff * 0.7, -0.25, 0.01, 1.0).point;
      const pTop = samplePartLineSurface(xOff * 0.9, 0.2, 0.058 * ds, 1.0).point;
      const pFront = samplePartLineSurface(xOff * 0.85, 0.65, 0.044 * ds, 1.0).point;
      const pEnd = samplePartLineSurface(xOff * 0.6, 0.85, 0.008, 1.0).point;
      pBack.y += dOffY;
      pTop.y += dOffY;
      pFront.y += dOffY;
      pEnd.y += dOffY;
      addLockMesh(
        scaleGroup,
        [pBack, pTop, pFront, pEnd],
        r * 0.26 * ds,
        r * 0.34 * ds,
        r * 0.18 * ds,
        0.72,
        0.05
      );
    }
  }

  bakeHairGroupByMaterial(scaleGroup);
  return rootGroup;
}

export function buildLayeredAddons(
  doc: CharacterMakerDoc,
  ext: ResolvedCharacterExtras,
  headB: THREE.Bone,
  chestB: THREE.Bone,
  neckB: THREE.Bone,
  crownLocalY: number,
  headCenterY: number,
  baseHeadDepthZ: number,
  attachFromSkullInterior: (
    skullInteriorOrigin: THREE.Vector3,
    outwardDir: THREE.Vector3,
    fallbackExteriorOrigin: THREE.Vector3,
    object: THREE.Object3D,
    surfaceBias?: number,
    normalBlendForward?: number
  ) => void
): void {
  const addons = ext.addons;

  // 1. Eyewear
  if (addons.eyewear !== 'none') {
    const ew =
      addons.eyewear === 'classicGlasses'
        ? buildClassicGlassesGroup(doc, addons, addons.eyewearColor, addons.eyewearLensColor)
        : new THREE.Group();
    ew.name = 'CharAddon_Eyewear';
    ew.scale.setScalar(addons.eyewearScale);
    const addonSpec = ext.detailMaterials.addons;
    const frameMat = new THREE.MeshStandardMaterial({
      color: addons.eyewearColor,
      roughness: doc.detailMaterials?.addons ? addonSpec.roughness : 0.35,
      metalness: doc.detailMaterials?.addons ? addonSpec.metalness : 0.45,
    });
    if (doc.detailMaterials?.addons) {
      applyDetailMaterialSpec(frameMat, addonSpec, 'organic', 0.0025);
    }
    const lensMat = new THREE.MeshStandardMaterial({
      color: addons.eyewearLensColor,
      roughness: 0.12,
      metalness: 0.15,
      transparent: true,
      opacity: addons.eyewear === 'cyberVisor' ? 0.86 : 0.58,
      emissive: addons.eyewear === 'cyberVisor' ? new THREE.Color(addons.eyewearLensColor) : new THREE.Color('#000000'),
      emissiveIntensity: addons.eyewear === 'cyberVisor' ? 0.45 : 0,
    });

    const sp = Math.max(0.036, doc.eyeSpacing);
    const rad = Math.max(0.026, doc.eyeSize * 1.15);

    if (addons.eyewear === 'roundGlasses' || addons.eyewear === 'goggles') {
      const tubeR = addons.eyewear === 'goggles' ? rad * 0.28 : 0.0055;
      ([-1, 1] as const).forEach((s) => {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(rad, tubeR, 10, 22), frameMat);
        ring.position.x = s * sp;
        const lens = new THREE.Mesh(new THREE.CircleGeometry(rad * 0.94, 18), lensMat);
        lens.position.set(s * sp, 0, 0.002);
        ew.add(ring, lens);
      });
      const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, Math.max(0.01, (sp - rad) * 2.1), 8), frameMat);
      bridge.rotation.z = Math.PI * 0.5;
      ew.add(bridge);
    } else if (addons.eyewear === 'cyberVisor') {
      const visorGeo = new THREE.CylinderGeometry(sp * 1.65, sp * 1.65, rad * 1.45, 24, 1, true, -0.78, 1.56);
      const visor = new THREE.Mesh(visorGeo, lensMat);
      visor.position.z = -sp * 1.52;
      const topTrim = new THREE.Mesh(
        new THREE.CylinderGeometry(sp * 1.68, sp * 1.68, 0.012, 24, 1, true, -0.82, 1.64),
        frameMat
      );
      topTrim.position.set(0, rad * 0.72, -sp * 1.52);
      ew.add(visor, topTrim);
    } else if (addons.eyewear === 'monocle') {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(rad * 1.05, 0.0055, 10, 22), frameMat);
      ring.position.x = sp;
      const lens = new THREE.Mesh(new THREE.CircleGeometry(rad * 0.98, 18), lensMat);
      lens.position.set(sp, 0, 0.002);
      ew.add(ring, lens);
    }

    const eyeY = headCenterY + doc.eyeHeight + addons.eyewearOffsetY;
    const origin = new THREE.Vector3(0, eyeY, doc.headForwardTilt);
    const fallback = new THREE.Vector3(0, eyeY, baseHeadDepthZ + 0.035);
    attachFromSkullInterior(origin, new THREE.Vector3(0, 0, 1), fallback, ew, 0.018 + addons.eyewearOffsetZ, 0.85);
  }

  // 2. HeadGear
  if (addons.headGear !== 'none') {
    const hg = new THREE.Group();
    hg.name = 'CharAddon_HeadGear';
    hg.position.set(0, crownLocalY + addons.headGearOffsetY, 0);
    hg.rotation.x = THREE.MathUtils.degToRad(addons.headGearRotX);
    hg.scale.setScalar(addons.headGearScale);
    const addonSpec = ext.detailMaterials.addons;
    const hasCustomAddonMat = Boolean(doc.detailMaterials?.addons);
    const primMat = new THREE.MeshStandardMaterial({
      color: addons.headGearColor,
      roughness: hasCustomAddonMat ? addonSpec.roughness : 0.55,
      metalness: hasCustomAddonMat ? addonSpec.metalness : 0.04,
    });
    if (hasCustomAddonMat) applyDetailMaterialSpec(primMat, addonSpec, 'organic', 0.003);
    const accMat = new THREE.MeshStandardMaterial({
      color: addons.headGearAccentColor,
      roughness: hasCustomAddonMat ? Math.max(0.08, addonSpec.roughness * 0.72) : 0.3,
      metalness:
        addons.headGear === 'crown' || addons.headGear === 'halo'
          ? Math.max(0.65, addonSpec.metalness)
          : hasCustomAddonMat
            ? addonSpec.metalness
            : 0.1,
      emissive: addons.headGear === 'halo' ? new THREE.Color(addons.headGearAccentColor) : new THREE.Color('#000000'),
      emissiveIntensity: addons.headGear === 'halo' ? 0.7 : 0,
    });
    const r = Math.max(0.11, doc.head.midRadius);

    if (addons.headGear === 'adventurerCap') {
      const dome = new THREE.Mesh(new THREE.SphereGeometry(r * 1.05, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), primMat);
      dome.position.y = -r * 0.32;
      dome.castShadow = true;
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.98, r * 1.06, 0.018, 18, 1, false, -0.95, 1.9), accMat);
      brim.position.set(0, -r * 0.24, r * 0.52);
      brim.rotation.x = 0.14;
      hg.add(dome, brim);
    } else if (addons.headGear === 'wizardHat') {
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.75, r * 1.85, 0.022, 22), primMat);
      brim.position.y = -r * 0.18;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.04, r * 1.08, 0.045, 18), accMat);
      band.position.y = -r * 0.14;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(r * 1.06, 0.34, 18), primMat);
      cone.position.set(0, r * 0.55, -0.02);
      cone.rotation.x = -0.15;
      cone.castShadow = true;
      hg.add(brim, band, cone);
    } else if (addons.headGear === 'witchHat') {
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.92, r * 2.02, 0.02, 24), primMat);
      brim.position.y = -r * 0.2;
      brim.rotation.x = -0.06;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.02, r * 1.08, 0.048, 20), accMat);
      band.position.y = -r * 0.15;
      const buckleMat = new THREE.MeshStandardMaterial({ color: '#D4AF37', roughness: 0.28, metalness: 0.85 });
      const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.046, 0.018), buckleMat);
      buckle.position.set(0, -r * 0.15, r * 1.06);
      const lowerCone = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.54, r * 1.04, 0.2, 18), primMat);
      lowerCone.position.set(0, r * 0.28, -0.015);
      lowerCone.rotation.x = -0.12;
      lowerCone.castShadow = true;
      const upperTip = new THREE.Mesh(new THREE.ConeGeometry(r * 0.54, 0.22, 16), primMat);
      upperTip.position.set(0.025, r * 0.94, -0.08);
      upperTip.rotation.set(-0.42, 0, -0.22);
      upperTip.castShadow = true;
      hg.add(brim, band, buckle, lowerCone, upperTip);
    } else if (addons.headGear === 'strawHat') {
      const strawMat = new THREE.MeshStandardMaterial({
        color: addons.headGearColor || '#DFC27D',
        roughness: hasCustomAddonMat ? addonSpec.roughness : 0.84,
        metalness: hasCustomAddonMat ? addonSpec.metalness : 0.0,
      });
      if (hasCustomAddonMat) applyDetailMaterialSpec(strawMat, addonSpec, 'organic', 0.003);
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.88, r * 1.96, 0.022, 24), strawMat);
      brim.position.y = -r * 0.22;
      brim.rotation.x = -0.05;
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.94, r * 1.04, 0.13, 20), strawMat);
      crown.position.y = r * 0.05;
      crown.castShadow = true;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.03, r * 1.05, 0.036, 20), accMat);
      band.position.y = -r * 0.12;
      hg.add(brim, crown, band);
    } else if (addons.headGear === 'beret') {
      const crown = new THREE.Mesh(new THREE.SphereGeometry(r * 1.12, 18, 12), primMat);
      crown.scale.set(1.16, 0.42, 1.12);
      crown.position.set(r * 0.08, -r * 0.08, -0.01);
      crown.rotation.z = -0.22;
      crown.castShadow = true;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.035, 6), accMat);
      stem.position.set(r * 0.14, r * 0.12, -0.01);
      stem.rotation.z = -0.22;
      hg.add(crown, stem);
    } else if (addons.headGear === 'crown') {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.78, r * 0.72, 0.06, 16, 1, true), accMat);
      band.material.side = THREE.DoubleSide;
      band.position.y = -r * 0.04;
      hg.add(band);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const prong = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.075, 5), accMat);
        prong.position.set(Math.sin(a) * r * 0.75, r * 0.18, Math.cos(a) * r * 0.75);
        const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.014, 0), primMat);
        gem.position.set(Math.sin(a) * r * 0.78, -r * 0.02, Math.cos(a) * r * 0.78);
        hg.add(prong, gem);
      }
    } else if (addons.headGear === 'halo') {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 0.92, 0.016, 10, 28), accMat);
      ring.rotation.x = Math.PI * 0.5;
      ring.position.y = r * 0.55;
      hg.add(ring);
    } else if (addons.headGear === 'flowerCrown') {
      const vine = new THREE.Mesh(new THREE.TorusGeometry(r * 1.02, 0.014, 8, 26), new THREE.MeshStandardMaterial({ color: '#16A34A', roughness: 0.75 }));
      vine.rotation.x = Math.PI * 0.5;
      vine.position.y = -r * 0.12;
      hg.add(vine);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const blossom = new THREE.Mesh(new THREE.DodecahedronGeometry(0.028, 0), i % 2 === 0 ? primMat : accMat);
        blossom.position.set(Math.sin(a) * r * 1.04, -r * 0.11, Math.cos(a) * r * 1.04);
        hg.add(blossom);
      }
    }
    headB.add(hg);
  }

  // 3. BodyGear
  if (addons.bodyGear !== 'none') {
    const bg = new THREE.Group();
    bg.name = 'CharAddon_BodyGear';
    bg.scale.setScalar(addons.bodyGearScale);
    const addonSpec = ext.detailMaterials.addons;
    const hasCustomAddonMat = Boolean(doc.detailMaterials?.addons);
    const primMat = new THREE.MeshStandardMaterial({
      color: addons.bodyGearColor,
      roughness: hasCustomAddonMat ? addonSpec.roughness : 0.65,
      metalness: hasCustomAddonMat ? addonSpec.metalness : 0.04,
    });
    if (hasCustomAddonMat) applyDetailMaterialSpec(primMat, addonSpec, 'organic', 0.003);
    const accMat = new THREE.MeshStandardMaterial({
      color: addons.bodyGearAccentColor,
      roughness: hasCustomAddonMat ? Math.max(0.08, addonSpec.roughness * 0.72) : 0.45,
      metalness: hasCustomAddonMat ? addonSpec.metalness : 0.08,
    });
    const torsoZ = -doc.torso.midRadius * (doc.torso.squashZ ?? 0.88) - 0.04;
    const torsoTopY = doc.torso.length * 0.72;

    if (addons.bodyGear === 'backpack') {
      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 0.13, 2, 2, 2), primMat);
      pack.position.set(0, doc.torso.length * 0.42, torsoZ - 0.04);
      pack.castShadow = true;
      const flap = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.08, 0.145), accMat);
      flap.position.set(0, doc.torso.length * 0.54, torsoZ - 0.04);
      const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.26, 12), accMat);
      roll.rotation.z = Math.PI * 0.5;
      roll.position.set(0, doc.torso.length * 0.62, torsoZ - 0.04);
      bg.add(pack, flap, roll);
      chestB.add(bg);
    } else if (addons.bodyGear === 'quiver') {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.042, 0.34, 12), primMat);
      tube.position.set(0.04, doc.torso.length * 0.48, torsoZ - 0.03);
      tube.rotation.z = -0.35;
      tube.castShadow = true;
      bg.add(tube);
      for (let i = -1; i <= 1; i++) {
        const fletch = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.07, 5), accMat);
        fletch.position.set(0.04 + i * 0.025 + 0.06, doc.torso.length * 0.68, torsoZ - 0.03);
        fletch.rotation.z = -0.35;
        bg.add(fletch);
      }
      chestB.add(bg);
    } else if (addons.bodyGear === 'cape') {
      const capeGeo = new THREE.CylinderGeometry(0.16, 0.28, doc.torso.length + doc.belly.length + 0.18, 12, 1, true, Math.PI * 0.62, Math.PI * 0.76);
      const capeMat = new THREE.MeshStandardMaterial({
        color: addons.bodyGearColor,
        roughness: hasCustomAddonMat ? addonSpec.roughness : 0.75,
        metalness: hasCustomAddonMat ? addonSpec.metalness : 0.0,
        side: THREE.DoubleSide,
      });
      if (hasCustomAddonMat) applyDetailMaterialSpec(capeMat, addonSpec, 'organic', 0.003);
      const cape = new THREE.Mesh(capeGeo, capeMat);
      cape.position.set(0, torsoTopY * 0.36, -0.02);
      cape.castShadow = true;
      const clasp = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 8), accMat);
      clasp.position.set(0, torsoTopY * 0.94, doc.torso.midRadius * 0.78);
      bg.add(cape, clasp);
      chestB.add(bg);
    } else if (addons.bodyGear === 'scarf') {
      const collar = new THREE.Mesh(new THREE.TorusGeometry(doc.neck.startRadius * 1.45, 0.038, 10, 20), primMat);
      collar.rotation.x = Math.PI * 0.5;
      collar.position.set(0, 0.02, 0);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.24, 0.024), accMat);
      tail.position.set(doc.neck.startRadius * 0.9, -0.1, doc.neck.startRadius * 0.95);
      tail.rotation.set(-0.18, 0, -0.12);
      bg.add(collar, tail);
      neckB.add(bg);
    } else if (addons.bodyGear === 'pauldrons') {
      ([-1, 1] as const).forEach((s) => {
        const dome = new THREE.Mesh(new THREE.SphereGeometry(0.095, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), primMat);
        dome.position.set(s * doc.shoulderWidth, doc.torso.length * 0.68 + ext.shoulderHeightOffset, 0);
        dome.rotation.z = -s * 0.35;
        dome.castShadow = true;
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.094, 0.012, 8, 18), accMat);
        rim.rotation.x = Math.PI * 0.5;
        rim.position.copy(dome.position);
        rim.rotation.z = dome.rotation.z;
        bg.add(dome, rim);
      });
      chestB.add(bg);
    }
  }
}

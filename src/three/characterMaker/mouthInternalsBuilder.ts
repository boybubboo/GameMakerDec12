import * as THREE from 'three';
import type {
  CharacterMouthRecessConfig,
  CharacterMouthTeethConfig,
  CharacterMouthTeethMode,
  CharacterMouthTeethRowConfig,
  CharacterMouthTongueConfig,
} from '../../types/maker';
import {
  createDefaultMouthTeethConfig,
  createDefaultMouthTongueConfig,
} from './defaults';
import type {
  MouthMorphMetrics,
  MouthMorphTargetName,
  MouthRecessFrame,
} from './mouthRecessGeometry';

interface RawMeshBuffers {
  positions: number[];
  uvs: number[];
  colors: number[];
  indices: number[];
}

function finalizeBuffers(buf: RawMeshBuffers): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(buf.positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(buf.uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(buf.colors, 3));
  geo.setIndex(buf.indices);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function appendGeometryTransformed(
  target: RawMeshBuffers,
  src: THREE.BufferGeometry,
  matrix: THREE.Matrix4
): void {
  const pos = src.getAttribute('position') as THREE.BufferAttribute | undefined;
  const uv = src.getAttribute('uv') as THREE.BufferAttribute | undefined;
  const col = src.getAttribute('color') as THREE.BufferAttribute | undefined;
  const idx = src.getIndex();
  if (!pos) return;

  const baseVertex = target.positions.length / 3;
  const tmp = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    tmp.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(matrix);
    target.positions.push(tmp.x, tmp.y, tmp.z);
    if (uv) {
      target.uvs.push(uv.getX(i), uv.getY(i));
    } else {
      target.uvs.push(0.5, 0.5);
    }
    if (col) {
      target.colors.push(col.getX(i), col.getY(i), col.getZ(i));
    } else {
      target.colors.push(1, 1, 1);
    }
  }

  if (idx) {
    for (let i = 0; i < idx.count; i++) {
      target.indices.push(baseVertex + idx.getX(i));
    }
  } else {
    for (let i = 0; i + 2 < pos.count; i += 3) {
      target.indices.push(baseVertex + i, baseVertex + i + 1, baseVertex + i + 2);
    }
  }
}

/**
 * Builds a 100% watertight, organic 3D sculpted tongue cushion using a shared-rim upper/lower disk loft
 * so there are zero pole pinches, sharp creases at edges, or open boundary edges.
 */
export function buildSculpted3DTongueGeometry(
  tongueCfg: CharacterMouthTongueConfig,
  frame: MouthRecessFrame
): THREE.BufferGeometry {
  const widthScale = THREE.MathUtils.clamp(tongueCfg.width ?? 0.76, 0.3, 1.45);
  const lengthScale = THREE.MathUtils.clamp(tongueCfg.length ?? 0.92, 0.4, 1.75);
  const thickScale = THREE.MathUtils.clamp(tongueCfg.thickness ?? 0.95, 0.3, 1.9);
  const tipCurlRad = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(tongueCfg.tipCurlDeg ?? 8, -48, 58));
  const grooveAmt = THREE.MathUtils.clamp(tongueCfg.centerGroove ?? 0.38, 0, 1);
  const tipRound = THREE.MathUtils.clamp(tongueCfg.tipRoundness ?? 1.0, 0.2, 1.5);

  const styleLenMult =
    tongueCfg.style === 'longBlep'
      ? 1.32
      : tongueCfg.style === 'pointed'
        ? 1.08
        : tongueCfg.style === 'wideFlat'
          ? 0.88
          : 1.0;

  const halfW = Math.max(0.008, frame.halfWidth * 0.72 * widthScale);
  const baseDepth = Math.max(0.018, frame.safeDepth * 0.86);
  const totalLen = Math.max(0.014, baseDepth * lengthScale * styleLenMult);
  const halfLen = totalLen * 0.5;
  const maxThick = Math.max(0.0032, frame.dropHeight * 0.28 * thickScale);

  const frontCol = new THREE.Color(tongueCfg.color || '#E86F8E');
  const rootCol = new THREE.Color(tongueCfg.backColor || '#9E2E4D');
  const grooveCol = rootCol.clone().lerp(frontCol, 0.45);

  // Polar disk topology: center vertex (r=0) + R rings * S angular samples.
  // Top sheet and bottom sheet share the exact outer perimeter ring (r = R), guaranteeing 0 open edges!
  const rings = 10;
  const segs = 32;
  const buf: RawMeshBuffers = {
    positions: [],
    uvs: [],
    colors: [],
    indices: [],
  };

  const evalDiskPoint = (
    rNorm: number,
    ang: number,
    isTop: boolean
  ): { x: number; y: number; z: number; col: THREE.Color; u: number; v: number } => {
    const nx = Math.sin(ang); // -1..+1 left-right
    const nz = Math.cos(ang); // -1..+1 back-root to front-tip

    // Shape radial envelope by tongue style
    let radXMult = 1.0;
    let radZMult = 1.0;

    if (tongueCfg.style === 'wideFlat') {
      const p = 2.85;
      const superR = Math.pow(Math.pow(Math.abs(nx), p) + Math.pow(Math.abs(nz), p), 1 / p) || 1;
      const scale = 1 / superR;
      radXMult = scale * 1.04;
      radZMult = scale * 0.96;
    } else if (tongueCfg.style === 'pointed') {
      const fwd = Math.max(0, nz);
      const sharp = THREE.MathUtils.lerp(1.05, 0.48, (1.5 - tipRound) / 1.3);
      radXMult = Math.pow(Math.max(0.18, 1 - fwd * 0.62), sharp);
      radZMult = 1.0 + fwd * 0.1;
    } else if (tongueCfg.style === 'cleft') {
      const fwd = Math.max(0, nz);
      const cleftNotch = Math.exp(-nx * nx * 11.0) * fwd * fwd;
      radZMult = 1.0 - 0.28 * cleftNotch;
      radXMult = 1.0 + 0.08 * fwd * Math.sin(Math.min(1, Math.abs(nx)) * Math.PI);
    } else if (tongueCfg.style === 'longBlep') {
      const fwd = Math.max(0, nz);
      radXMult = THREE.MathUtils.lerp(0.92, 0.78, fwd * 0.6) * (0.9 + 0.14 * tipRound);
      radZMult = 1.08;
    } else {
      // 'rounded'
      const fwd = Math.max(0, nz);
      const bluntBias = THREE.MathUtils.lerp(0.65, 1.15, (tipRound - 0.2) / 1.3);
      radXMult = THREE.MathUtils.lerp(1.0, bluntBias, fwd * 0.42);
    }

    const ux = rNorm * nx * radXMult;
    const uz = rNorm * nz * radZMult;
    const x = ux * halfW;
    const zBase = uz * halfLen; // -halfLen (back root) .. +halfLen (tip)
    const tLong = THREE.MathUtils.clamp((uz + 1) * 0.5, 0, 1);

    // Smooth dome thickness decaying to exactly 0 at rim (rNorm === 1) so top & bottom meet cleanly
    const rimEnvelope = Math.sqrt(Math.max(0, 1 - rNorm * rNorm));
    const dorsalArch = Math.pow(rimEnvelope, 0.56);
    const ventralBowl = Math.pow(rimEnvelope, 0.68) * 0.65;
    // Slightly thicker muscular root-mid body, gently thinner soft blade toward front tip
    const longTaper = THREE.MathUtils.lerp(1.08, 0.68, THREE.MathUtils.smoothstep(tLong, 0.25, 0.98));

    let yLocal: number;
    let grooveWeight = 0;
    if (isTop) {
      yLocal = maxThick * dorsalArch * longTaper;
      // Midline longitudinal sulcus along top surface (fades near root, back, and outer rim)
      const rimFade = THREE.MathUtils.smoothstep(1 - rNorm, 0.05, 0.45);
      const longWindow =
        THREE.MathUtils.smoothstep(tLong, 0.08, 0.35) *
        (1 - THREE.MathUtils.smoothstep(tLong, 0.78, 0.97));
      const sulcus = Math.exp(-(ux * ux) / 0.085);
      grooveWeight = grooveAmt * sulcus * rimFade * longWindow;
      yLocal -= maxThick * 0.52 * grooveWeight;
    } else {
      yLocal = -maxThick * ventralBowl * longTaper;
    }

    // Subtle anatomical arch lift over back-mid + responsive front tip curl (positive = curl up)
    const midBridgeLift = Math.sin(tLong * Math.PI) * maxThick * 0.28;
    const curlU = Math.max(0, (tLong - 0.32) / 0.68);
    const curlArc = curlU * curlU * halfLen * Math.sin(tipCurlRad) * 0.78;
    const curlPullZ = curlU * curlU * halfLen * (1 - Math.cos(tipCurlRad)) * 0.35;

    const y = yLocal + midBridgeLift + curlArc;
    const z = zBase - curlPullZ;

    const col = rootCol.clone().lerp(frontCol, THREE.MathUtils.smoothstep(tLong, 0.05, 0.85));
    if (isTop && grooveWeight > 0.01) {
      col.lerp(grooveCol, grooveWeight * 0.55);
    }

    return {
      x,
      y,
      z,
      col,
      u: 0.5 + ux * 0.5,
      v: tLong,
    };
  };

  // Top center vertex (0), Bottom center vertex (1)
  const pTopC = evalDiskPoint(0, 0, true);
  const pBotC = evalDiskPoint(0, 0, false);
  const pushPt = (p: { x: number; y: number; z: number; col: THREE.Color; u: number; v: number }) => {
    const idx = buf.positions.length / 3;
    buf.positions.push(p.x, p.y, p.z);
    buf.colors.push(p.col.r, p.col.g, p.col.b);
    buf.uvs.push(p.u, p.v);
    return idx;
  };

  const topCenterIdx = pushPt(pTopC);
  const botCenterIdx = pushPt(pBotC);

  const topRings: number[][] = [];
  const botRings: number[][] = [];
  for (let r = 1; r < rings; r++) {
    const rn = r / rings;
    const tRow: number[] = [];
    const bRow: number[] = [];
    for (let s = 0; s < segs; s++) {
      const ang = (s / segs) * Math.PI * 2;
      tRow.push(pushPt(evalDiskPoint(rn, ang, true)));
      bRow.push(pushPt(evalDiskPoint(rn, ang, false)));
    }
    topRings.push(tRow);
    botRings.push(bRow);
  }

  // Outer shared perimeter ring (r === 1)
  const rimRing: number[] = [];
  for (let s = 0; s < segs; s++) {
    const ang = (s / segs) * Math.PI * 2;
    rimRing.push(pushPt(evalDiskPoint(1, ang, true)));
  }

  // Top center fan (outward +Y)
  // Using (nx = sin ang, nz = cos ang), from above +Y, increasing ang sweeps clockwise in XZ:
  // cross(p[s+1]-C, p[s]-C) points +Y! Wait: at s=0 (0,0,1) and s=pi/2 (1,0,0),
  // (C->s_next) = (1,0,0), (C->s) = (0,0,1), (1,0,0) x (0,0,1) = (0, -1, 0)!
  // So (C, p[s], p[s+1]): (0,0,1) x (1,0,0) = (0, +1, 0) -> CCW outward +Y!
  for (let s = 0; s < segs; s++) {
    const sn = (s + 1) % segs;
    buf.indices.push(topCenterIdx, topRings[0][s], topRings[0][sn]);
    // Bottom center fan (outward -Y) -> reverse winding
    buf.indices.push(botCenterIdx, botRings[0][sn], botRings[0][s]);
  }

  // Concentric interior rings
  const allTopRings = [...topRings, rimRing];
  const allBotRings = [...botRings, rimRing];
  for (let r = 0; r < allTopRings.length - 1; r++) {
    const tr0 = allTopRings[r];
    const tr1 = allTopRings[r + 1];
    const br0 = allBotRings[r];
    const br1 = allBotRings[r + 1];
    for (let s = 0; s < segs; s++) {
      const sn = (s + 1) % segs;
      // Top quad outward (+Y)
      buf.indices.push(tr0[s], tr1[s], tr1[sn], tr0[s], tr1[sn], tr0[sn]);
      // Bottom quad outward (-Y)
      buf.indices.push(br0[s], br1[sn], br1[s], br0[s], br0[sn], br1[sn]);
    }
  }

  return finalizeBuffers(buf);
}

interface ToothSpec {
  topHalfW: number;
  botHalfW: number;
  height: number;
  thickness: number;
  pointiness: number;
  tipFlatness?: number;
  crownColor: THREE.Color;
  rootColor: THREE.Color;
  isLower: boolean; // false = root at y=0, hangs DOWN (-Y); true = root at y=0, grows UP (+Y)
}

/**
 * Builds a single watertight, beveled 3D rounded/pointed/flat-ended tooth crown mesh anchored at root y = 0.
 */
function buildSculptedToothGeometry(spec: ToothSpec): THREE.BufferGeometry {
  const {
    topHalfW,
    botHalfW,
    height,
    thickness,
    pointiness,
    crownColor,
    rootColor,
    isLower,
  } = spec;
  const tipFlatness = THREE.MathUtils.clamp(spec.tipFlatness ?? 0, 0, 1);

  const layers = 7;
  const segs = 16;
  const dirY = isLower ? 1 : -1;
  const halfT = Math.max(0.001, thickness * 0.5);

  const buf: RawMeshBuffers = {
    positions: [],
    uvs: [],
    colors: [],
    indices: [],
  };

  const pushVert = (x: number, y: number, z: number, col: THREE.Color, u: number, v: number) => {
    const idx = buf.positions.length / 3;
    buf.positions.push(x, y, z);
    buf.colors.push(col.r, col.g, col.b);
    buf.uvs.push(u, v);
    return idx;
  };

  const rings: number[][] = [];
  for (let l = 0; l <= layers; l++) {
    const t = l / layers; // 0 = root, 1 = tip rim
    const y = dirY * height * t;
    // Smooth width interpolation from root to crown edge, rounding or squaring near tip
    const roundedEnd = Math.sqrt(Math.max(0.08, 1 - Math.pow(Math.max(0, (t - 0.72) / 0.28), 2)));
    const flatEnd = Math.sqrt(Math.max(0.84, 1 - Math.pow(Math.max(0, (t - 0.9) / 0.1), 2) * 0.16));
    const endShape = THREE.MathUtils.lerp(roundedEnd, flatEnd, tipFlatness);
    const effPointiness = pointiness * (1 - tipFlatness * 0.85);
    const bluntCrown = THREE.MathUtils.lerp(
      endShape,
      Math.max(0.08, 1 - Math.pow(t, 1.35) * 0.9),
      effPointiness
    );
    const baseW = THREE.MathUtils.lerp(topHalfW, botHalfW, Math.min(1, t * 1.15));
    const wx = Math.max(0.0005, baseW * bluntCrown);

    // Thickness tapers cleanly into a gentle biting edge at the crown tip
    const zRounded = Math.sqrt(Math.max(0.14, 1 - Math.pow(t, 2.2) * 0.85));
    const zFlat = Math.sqrt(Math.max(0.24, 1 - Math.pow(t, 2.8) * 0.76));
    const zEdgeTaper = THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(zRounded, zFlat, tipFlatness),
      Math.max(0.12, 1 - Math.pow(t, 1.3) * 0.88),
      effPointiness
    );
    const wz = Math.max(0.0004, halfT * zEdgeTaper);

    const col = rootColor.clone().lerp(crownColor, THREE.MathUtils.smoothstep(t, 0.05, 0.48));
    const superExp = THREE.MathUtils.lerp(2.4, 3.6, tipFlatness * THREE.MathUtils.smoothstep(t, 0.25, 0.95));
    const row: number[] = [];
    for (let s = 0; s < segs; s++) {
      const a = (s / segs) * Math.PI * 2;
      // Soft rounded-rect superellipse cross-section for plump enamel block silhouette
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const superR = Math.pow(Math.pow(Math.abs(ca), superExp) + Math.pow(Math.abs(sa), superExp), 1 / superExp) || 1;
      const sx = (ca / superR) * wx;
      const sz = (sa / superR) * wz;
      row.push(pushVert(sx, y, sz, col, s / segs, t));
    }
    rings.push(row);
  }

  // Root cap & tip cap centers for full watertight closure
  const rootCenter = pushVert(0, 0, 0, rootColor, 0.5, 0);
  const tipCapScale = THREE.MathUtils.lerp(1.02, 1.0, tipFlatness);
  const tipCenter = pushVert(0, dirY * height * tipCapScale, 0, crownColor, 0.5, 1);

  for (let l = 0; l < rings.length - 1; l++) {
    const r0 = rings[l];
    const r1 = rings[l + 1];
    for (let s = 0; s < segs; s++) {
      const sn = (s + 1) % segs;
      if (isLower) {
        // y increases up -> normal outward
        buf.indices.push(r0[s], r0[sn], r1[sn], r0[s], r1[sn], r1[s]);
      } else {
        // y decreases down -> flip winding so normals still face outward
        buf.indices.push(r0[s], r1[sn], r0[sn], r0[s], r1[s], r1[sn]);
      }
    }
  }

  const rFirst = rings[0];
  const rLast = rings[rings.length - 1];
  for (let s = 0; s < segs; s++) {
    const sn = (s + 1) % segs;
    if (isLower) {
      buf.indices.push(rootCenter, rFirst[sn], rFirst[s]);
      buf.indices.push(tipCenter, rLast[s], rLast[sn]);
    } else {
      buf.indices.push(rootCenter, rFirst[s], rFirst[sn]);
      buf.indices.push(tipCenter, rLast[sn], rLast[s]);
    }
  }

  return finalizeBuffers(buf);
}

/**
 * Builds a continuous curved scalloped enamel arch row when `style === 'smoothArch'`.
 */
function buildSmoothDentalArchGeometry(
  frame: MouthRecessFrame,
  teethCfg: CharacterMouthTeethConfig,
  isLower: boolean,
  crownColor: THREE.Color,
  rootColor: THREE.Color
): THREE.BufferGeometry {
  const halfArchW = frame.halfWidth * (isLower ? 0.68 : 0.84) * THREE.MathUtils.clamp(teethCfg.widthScale, 0.4, 1.45);
  const toothCount = Math.max(2, Math.min(10, Math.round(teethCfg.toothCount || 6)));
  const baseH =
    frame.dropHeight *
    (isLower ? 0.28 : 0.34) *
    THREE.MathUtils.clamp(teethCfg.heightScale, 0.35, 1.85);
  const thick = Math.max(0.0028, 0.0062 * THREE.MathUtils.clamp(teethCfg.thickness, 0.4, 1.8));
  const curveDepth = 0.011 * THREE.MathUtils.clamp(teethCfg.curveMatch, 0, 1.3);
  const vCurve = THREE.MathUtils.clamp(teethCfg.verticalCurve ?? 1.0, 0, 1.4);
  const pointiness = THREE.MathUtils.clamp(teethCfg.pointiness, 0, 1);

  const evalLipY = (u: number): number => {
    const t = THREE.MathUtils.clamp(u / Math.max(0.01, frame.halfWidth), -1, 1);
    if (!isLower) {
      const yCenter = frame.vCorner - frame.effSmile + 0.0018;
      const yFull = frame.vCorner - frame.effSmile * (1 - t * t) + 0.0018;
      return yCenter + (yFull - yCenter) * vCurve;
    }
    const yCenter = frame.vCorner - frame.dropHeight - 0.0016;
    const drop = frame.dropHeight * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), frame.roundness)), 1 / frame.roundness);
    const yFull = frame.vCorner - drop - 0.0016;
    return yCenter + (yFull - yCenter) * vCurve;
  };

  const uSegs = toothCount * 6;
  const vSegs = 6;
  const buf: RawMeshBuffers = {
    positions: [],
    uvs: [],
    colors: [],
    indices: [],
  };

  const zCenterBase = -(frame.sharpDrop + (isLower ? 0.0038 : 0.0022));
  const dirY = isLower ? 1 : -1;

  // Build curved ribbon cross-section swept across [-halfArchW, +halfArchW] with scalloped tooth dividers
  const loopSegs = 12; // cross-section loop: 0..5 front face (root->tip), 6..11 back face (tip->root)
  const colRings: number[][] = [];
  const pushV = (x: number, y: number, z: number, col: THREE.Color, u: number, v: number) => {
    const idx = buf.positions.length / 3;
    buf.positions.push(x, y, z);
    buf.colors.push(col.r, col.g, col.b);
    buf.uvs.push(u, v);
    return idx;
  };

  const wrapR = frame.wrapRadius ?? 0;
  const isWrapped = wrapR > 0.008;

  for (let ui = 0; ui <= uSegs; ui++) {
    const sNorm = ui / uSegs; // 0..1
    const uSigned = sNorm * 2 - 1; // -1..+1
    const u = uSigned * halfArchW;
    const lipY = evalLipY(u);

    // Subtle crown height tapering cleanly near corners & tooth scallop notches
    const endFade = Math.sqrt(Math.max(0.18, 1 - uSigned * uSigned * 0.85));
    const phase = sNorm * toothCount;
    const fracTooth = phase - Math.floor(phase); // 0..1 across each tooth
    const interToothDist = Math.abs(fracTooth - 0.5) * 2; // 0 at tooth center, 1 at gap
    const scallopIndent = 1 - Math.pow(interToothDist, 3.2) * (0.14 + pointiness * 0.42);
    const localH = baseH * endFade * scallopIndent;
    const grooveIndentZ = Math.pow(interToothDist, 4.0) * thick * 0.22;

    const zArch = zCenterBase - curveDepth * uSigned * uSigned;
    const theta = isWrapped ? Math.sign(u) * Math.min(1.45, Math.abs(u) / wrapR) : 0;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    const rArch = isWrapped ? Math.max(0.016, wrapR - (frame.sharpDrop + (isLower ? 0.0042 : 0.0028)) - 0.002 * uSigned * uSigned) : 0;

    const row: number[] = [];
    for (let k = 0; k < loopSegs; k++) {
      // Cross-section parameter around closed rounded enamel slab
      const ang = (k / loopSegs) * Math.PI * 2; // 0 = front mid, PI/2 = tip edge, PI = back mid, 3PI/2 = root
      const sa = Math.sin(ang); // -1 (root) .. +1 (tip)
      const ca = Math.cos(ang); // +1 (front) .. -1 (back)
      const vFrac = THREE.MathUtils.clamp((sa + 1) * 0.5, 0, 1); // 0 root .. 1 tip
      const y = lipY + dirY * localH * vFrac;
      const tipEdgeThin = Math.sqrt(Math.max(0.18, 1 - Math.pow(vFrac, 2.2) * 0.82));
      const localZOff = ca * (thick * 0.5 * tipEdgeThin) - (ca > 0 ? grooveIndentZ * Math.sqrt(vFrac) : 0);
      const vx = isWrapped ? (rArch + localZOff) * sinT : u;
      const vz = isWrapped ? (rArch + localZOff) * cosT - wrapR : zArch + localZOff;
      const col = rootColor
        .clone()
        .lerp(crownColor, THREE.MathUtils.smoothstep(vFrac, 0.04, 0.45))
        .multiplyScalar(1 - Math.pow(interToothDist, 5.0) * 0.14);
      row.push(pushV(vx, y, vz, col, sNorm, vFrac));
    }
    colRings.push(row);
  }

  for (let ui = 0; ui < colRings.length - 1; ui++) {
    const c0 = colRings[ui];
    const c1 = colRings[ui + 1];
    for (let k = 0; k < loopSegs; k++) {
      const kn = (k + 1) % loopSegs;
      if (isLower) {
        buf.indices.push(c0[k], c0[kn], c1[kn], c0[k], c1[kn], c1[k]);
      } else {
        buf.indices.push(c0[k], c1[kn], c0[kn], c0[k], c1[k], c1[kn]);
      }
    }
  }

  // Cap left & right ends
  const capRing = (ring: number[], flip: boolean) => {
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (const vi of ring) {
      cx += buf.positions[vi * 3];
      cy += buf.positions[vi * 3 + 1];
      cz += buf.positions[vi * 3 + 2];
    }
    const n = ring.length;
    const centerIdx = pushV(cx / n, cy / n, cz / n, rootColor, 0, 0);
    for (let k = 0; k < n; k++) {
      const kn = (k + 1) % n;
      if (flip) buf.indices.push(centerIdx, ring[k], ring[kn]);
      else buf.indices.push(centerIdx, ring[kn], ring[k]);
    }
  };
  capRing(colRings[0], !isLower);
  capRing(colRings[colRings.length - 1], isLower);

  void vSegs;
  return finalizeBuffers(buf);
}

export interface ResolvedTeethRowSettings {
  enabled: boolean;
  style: CharacterMouthTeethMode;
  toothCount: number;
  widthScale: number;
  heightScale: number;
  thickness: number;
  pointiness: number;
  tipFlatness: number;
  rootWidthScale: number;
  tipWidthScale: number;
  gapSpacing: number;
  curveMatch: number;
  verticalCurve: number;
  offsetX: number;
  offsetY: number;
  offsetZ: number;
  pitchDeg: number;
  color: string;
  gumTintColor: string;
}

export function resolveTeethRowSettings(
  teethCfg: CharacterMouthTeethConfig,
  isLower: boolean
): ResolvedTeethRowSettings {
  const rowOverride = isLower ? teethCfg.lower : teethCfg.upper;
  const defaultEnabled = isLower
    ? teethCfg.archMode === 'lowerOnly' || teethCfg.archMode === 'both'
    : teethCfg.archMode === 'upperOnly' || teethCfg.archMode === 'both';

  return {
    enabled: rowOverride?.enabled !== undefined ? rowOverride.enabled : defaultEnabled,
    style: rowOverride?.style ?? teethCfg.style,
    toothCount: Math.max(2, Math.min(10, Math.round(rowOverride?.toothCount ?? teethCfg.toothCount ?? 6))),
    widthScale: THREE.MathUtils.clamp(rowOverride?.widthScale ?? teethCfg.widthScale ?? 0.92, 0.4, 1.45),
    heightScale: THREE.MathUtils.clamp(rowOverride?.heightScale ?? teethCfg.heightScale ?? 1.0, 0.35, 1.85),
    thickness: THREE.MathUtils.clamp(rowOverride?.thicknessScale ?? teethCfg.thickness ?? 1.0, 0.4, 1.8),
    pointiness: THREE.MathUtils.clamp(rowOverride?.pointiness ?? teethCfg.pointiness ?? 0.14, 0, 1),
    tipFlatness: THREE.MathUtils.clamp(rowOverride?.tipFlatness ?? teethCfg.tipFlatness ?? 0, 0, 1),
    rootWidthScale: THREE.MathUtils.clamp(rowOverride?.rootWidthScale ?? teethCfg.rootWidthScale ?? 1.0, 0.35, 2.2),
    tipWidthScale: THREE.MathUtils.clamp(rowOverride?.tipWidthScale ?? teethCfg.tipWidthScale ?? 1.0, 0.35, 2.2),
    gapSpacing: THREE.MathUtils.clamp(rowOverride?.gapSpacing ?? teethCfg.gapSpacing ?? 0.14, 0, 0.65),
    curveMatch: THREE.MathUtils.clamp(rowOverride?.curveMatch ?? teethCfg.curveMatch ?? 0.9, 0, 1.3),
    verticalCurve: THREE.MathUtils.clamp(rowOverride?.verticalCurve ?? teethCfg.verticalCurve ?? 1.0, 0, 1.4),
    offsetX: THREE.MathUtils.clamp(rowOverride?.offsetX ?? 0, -0.04, 0.04),
    offsetY: THREE.MathUtils.clamp(rowOverride?.offsetY ?? 0, -0.04, 0.04),
    offsetZ: THREE.MathUtils.clamp(rowOverride?.offsetZ ?? 0, -0.04, 0.04),
    pitchDeg: THREE.MathUtils.clamp(rowOverride?.pitchDeg ?? 0, -40, 40),
    color: rowOverride?.color || teethCfg.color || '#F7F5EE',
    gumTintColor: rowOverride?.gumTintColor || teethCfg.gumTintColor || '#E5BEB8',
  };
}

/**
 * Builds sculpted 3D Upper and/or Lower Teeth geometries in mouth-local coordinates.
 */
function build3DTeethRowGeometry(
  frame: MouthRecessFrame,
  teethCfg: CharacterMouthTeethConfig,
  isLower: boolean
): THREE.BufferGeometry | null {
  const row = resolveTeethRowSettings(teethCfg, isLower);
  const crownColor = new THREE.Color(row.color);
  const rootColor = new THREE.Color(row.gumTintColor);

  if (row.style === 'smoothArch') {
    const virtualCfg: CharacterMouthTeethConfig = {
      ...teethCfg,
      style: row.style,
      toothCount: row.toothCount,
      widthScale: row.widthScale,
      heightScale: row.heightScale,
      thickness: row.thickness,
      pointiness: row.pointiness,
      gapSpacing: row.gapSpacing,
      curveMatch: row.curveMatch,
      verticalCurve: row.verticalCurve,
      color: row.color,
      gumTintColor: row.gumTintColor,
    };
    return buildSmoothDentalArchGeometry(frame, virtualCfg, isLower, crownColor, rootColor);
  }

  const widthScale = row.widthScale;
  const heightScale = row.heightScale;
  const thickScale = row.thickness;
  const pointiness = row.pointiness;
  const gapSpacing = row.gapSpacing;
  const curveDepth = 0.011 * row.curveMatch;
  const vCurve = row.verticalCurve;

  const evalLipY = (u: number): number => {
    const t = THREE.MathUtils.clamp(u / Math.max(0.01, frame.halfWidth), -1, 1);
    if (!isLower) {
      const yCenter = frame.vCorner - frame.effSmile + 0.0018;
      const yFull = frame.vCorner - frame.effSmile * (1 - t * t) + 0.0018;
      return yCenter + (yFull - yCenter) * vCurve;
    }
    const yCenter = frame.vCorner - frame.dropHeight - 0.0016;
    const drop = frame.dropHeight * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), frame.roundness)), 1 / frame.roundness);
    const yFull = frame.vCorner - drop - 0.0016;
    return yCenter + (yFull - yCenter) * vCurve;
  };

  const archHalfW = frame.halfWidth * (isLower ? 0.66 : 0.82) * widthScale;
  const zFront = -(frame.sharpDrop + (isLower ? 0.0038 : 0.0022));
  const merged: RawMeshBuffers = {
    positions: [],
    uvs: [],
    colors: [],
    indices: [],
  };

  const wrapR = frame.wrapRadius ?? 0;
  const isWrapped = wrapR > 0.008;

  const placeTooth = (u: number, spec: ToothSpec, pitchExtraRad = 0) => {
    const lipY = evalLipY(u);
    const uNorm = THREE.MathUtils.clamp(u / Math.max(0.01, archHalfW), -1, 1);
    let tx: number;
    let tz: number;
    let yawRad: number;
    if (isWrapped) {
      // Follow curved cylindrical horse jaw smoothly from front tip around left & right flanks
      const maxArchAngle = Math.min(1.45, Math.abs(u) / wrapR);
      const theta = Math.sign(u) * maxArchAngle;
      const rTeeth = Math.max(0.016, wrapR - (frame.sharpDrop + (isLower ? 0.0042 : 0.0028)));
      tx = rTeeth * Math.sin(theta);
      tz = rTeeth * Math.cos(theta) - wrapR - 0.002 * uNorm * uNorm;
      yawRad = theta * THREE.MathUtils.clamp(row.curveMatch, 0.35, 1.15);
    } else {
      tx = u;
      tz = zFront - curveDepth * uNorm * uNorm;
      yawRad = -uNorm * 0.42 * row.curveMatch;
    }

    const gTooth = buildSculptedToothGeometry(spec);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitchExtraRad, yawRad, 0, 'YXZ'));
    m.compose(new THREE.Vector3(tx, lipY, tz), q, new THREE.Vector3(1, 1, 1));
    appendGeometryTransformed(merged, gTooth, m);
    gTooth.dispose();
  };

  const baseToothH = frame.dropHeight * (isLower ? 0.27 : 0.33) * heightScale;
  const baseThick = 0.006 * thickScale;

  if (row.style === 'buck') {
    if (!isLower || teethCfg.lower?.style === 'buck') {
      const gap = Math.max(0.0008, frame.halfWidth * 0.032 * (0.4 + gapSpacing * 1.8));
      const buckHalfW = Math.max(0.0035, frame.halfWidth * 0.18 * widthScale);
      const buckH = frame.dropHeight * (isLower ? 0.44 : 0.48) * heightScale;
      const buckPoint = Math.min(0.45, pointiness * 0.65);
      const buckTopHalfW = buckHalfW * 0.98 * row.rootWidthScale;
      const buckBotHalfW = buckHalfW * 1.06 * row.tipWidthScale;
      const buckMaxHalfW = Math.max(buckTopHalfW, buckBotHalfW);
      ([-1, 1] as const).forEach((side) => {
        const u = side * (gap + buckMaxHalfW * 0.96);
        placeTooth(u, {
          topHalfW: buckTopHalfW,
          botHalfW: buckBotHalfW,
          height: buckH,
          thickness: baseThick * 1.05,
          pointiness: buckPoint,
          tipFlatness: row.tipFlatness,
          crownColor,
          rootColor,
          isLower,
        });
      });
    } else {
      // Optional smaller companion lower incisors when archMode === 'both' and lower is default
      const count = 4;
      const smallHalfW = archHalfW * 0.16 * (1 - gapSpacing * 0.45);
      for (let i = 0; i < count; i++) {
        const f = ((i + 0.5) / count) * 2 - 1;
        const u = f * archHalfW * 0.56;
        placeTooth(u, {
          topHalfW: smallHalfW * row.rootWidthScale,
          botHalfW: smallHalfW * 0.9 * row.tipWidthScale,
          height: baseToothH * 0.72,
          thickness: baseThick * 0.85,
          pointiness: pointiness * 0.4,
          tipFlatness: row.tipFlatness,
          crownColor,
          rootColor,
          isLower: true,
        });
      }
    }
  } else if (row.style === 'fangs') {
    const fangU = archHalfW * (isLower ? 0.62 : 0.64);
    const fangH = frame.dropHeight * (isLower ? 0.34 : 0.46) * heightScale;
    const fangW = Math.max(0.0028, frame.halfWidth * 0.115 * widthScale);
    const fangPoint = Math.max(pointiness, 0.82);

    ([-1, 1] as const).forEach((side) => {
      placeTooth(side * fangU, {
        topHalfW: fangW * row.rootWidthScale,
        botHalfW: fangW * 0.72 * row.tipWidthScale,
        height: fangH,
        thickness: baseThick * 1.05,
        pointiness: fangPoint,
        tipFlatness: row.tipFlatness,
        crownColor,
        rootColor,
        isLower,
      });
    });

    // Place inner row of smaller incisors between the two fangs when toothCount >= 4
    const innerCount = Math.max(0, Math.min(6, Math.round(row.toothCount) - 2));
    if (innerCount > 0) {
      const innerSpan = fangU * 0.72;
      const slotW = (innerSpan * 2) / innerCount;
      const hw = Math.max(0.0018, slotW * 0.46 * (1 - gapSpacing * 0.7));
      for (let i = 0; i < innerCount; i++) {
        const f = ((i + 0.5) / innerCount) * 2 - 1;
        placeTooth(f * innerSpan, {
          topHalfW: hw * row.rootWidthScale,
          botHalfW: hw * 0.92 * row.tipWidthScale,
          height: baseToothH * 0.68,
          thickness: baseThick * 0.84,
          pointiness: pointiness * 0.5,
          tipFlatness: row.tipFlatness,
          crownColor,
          rootColor,
          isLower,
        });
      }
    }
  } else if (row.style === 'tusks') {
    if (isLower) {
      const tuskU = archHalfW * 0.72;
      const tuskH = frame.dropHeight * 0.52 * heightScale;
      const tuskW = Math.max(0.0032, frame.halfWidth * 0.135 * widthScale);
      ([-1, 1] as const).forEach((side) => {
        placeTooth(
          side * tuskU,
          {
            topHalfW: tuskW * row.rootWidthScale,
            botHalfW: tuskW * 0.76 * row.tipWidthScale,
            height: tuskH,
            thickness: baseThick * 1.15,
            pointiness: Math.max(pointiness, 0.86),
            tipFlatness: row.tipFlatness,
            crownColor,
            rootColor,
            isLower: true,
          },
          0.16
        );
      });
    } else {
      const innerCount = Math.max(2, Math.min(6, Math.round(row.toothCount) - 2));
      const innerSpan = archHalfW * 0.66;
      const slotW = (innerSpan * 2) / innerCount;
      const hw = Math.max(0.002, slotW * 0.44 * (1 - gapSpacing * 0.7));
      for (let i = 0; i < innerCount; i++) {
        const f = ((i + 0.5) / innerCount) * 2 - 1;
        placeTooth(f * innerSpan, {
          topHalfW: hw * row.rootWidthScale,
          botHalfW: hw * 0.9 * row.tipWidthScale,
          height: baseToothH * 0.72,
          thickness: baseThick * 0.85,
          pointiness: Math.max(pointiness, 0.35),
          tipFlatness: row.tipFlatness,
          crownColor,
          rootColor,
          isLower: false,
        });
      }
    }
  } else {
    // 'roundedTeeth' or 'pointedTeeth'
    const count = Math.max(2, Math.min(10, Math.round(row.toothCount || 6)));
    const slotW = (archHalfW * 2) / count;
    const baseHW = Math.max(0.002, slotW * 0.46 * (1 - gapSpacing * 0.72));
    const effPoint =
      row.style === 'pointedTeeth'
        ? Math.max(pointiness, 0.68)
        : pointiness;

    for (let i = 0; i < count; i++) {
      const f = ((i + 0.5) / count) * 2 - 1; // -1..+1
      const u = f * archHalfW * (1 - 0.5 / count);
      const centerEmphasis = 1 - Math.abs(f) * 0.24;
      placeTooth(u, {
        topHalfW: baseHW * (0.9 + 0.14 * centerEmphasis) * row.rootWidthScale,
        botHalfW: baseHW * (0.86 + 0.16 * centerEmphasis) * row.tipWidthScale,
        height: baseToothH * (0.82 + 0.24 * centerEmphasis),
        thickness: baseThick,
        pointiness: effPoint,
        tipFlatness: row.tipFlatness,
        crownColor,
        rootColor,
        isLower,
      });
    }
  }

  if (merged.positions.length === 0) return null;
  return finalizeBuffers(merged);
}

/**
 * Generates the 7 relative GPU morph targets (`mouthClose`, `mouthOpenAh`, `mouthRoundOo`,
 * `mouthWideEe`, `mouthSmile`, `mouthSnarl`, `mouthUpperCurve`) directly on a 3D teeth row geometry so that
 * upper and lower teeth arches follow the non-rigid lip curvature, width narrowing/widening,
 * corner smile/snarl lift, side-locked upper curve arch, and lip closure in lockstep with `OrganicBodyMesh`.
 */
export function attachTeethSpeechMorphTargets(
  geo: THREE.BufferGeometry,
  metrics: MouthMorphMetrics,
  isLower: boolean
): void {
  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute | undefined;
  if (!posAttr || posAttr.count === 0) return;

  const vCount = posAttr.count;
  const dClose = new Float32Array(vCount * 3);
  const dOpenAh = new Float32Array(vCount * 3);
  const dRoundOo = new Float32Array(vCount * 3);
  const dWideEe = new Float32Array(vCount * 3);
  const dSmile = new Float32Array(vCount * 3);
  const dSnarl = new Float32Array(vCount * 3);
  const dUpperCurve = new Float32Array(vCount * 3);
  const dLowerCurve = new Float32Array(vCount * 3);
  const dMouthScale = new Float32Array(vCount * 3);

  const lipSpanU = Math.max(0.014, metrics.halfWidth);
  const lipSpanV = Math.max(0.012, metrics.dropHeight);
  const openTravel = metrics.openTravel;
  const vCorner = metrics.vCorner;
  const effSmile = metrics.effSmile ?? 0.006;
  const vMouthCenter = vCorner - 0.5 * (effSmile + metrics.dropHeight);
  const roundness = Math.max(1.05, metrics.roundness ?? 2.0);
  const uLimit = lipSpanU * 1.95 + 0.024;
  const ooPuckerAmt = Math.min(0.012, Math.max(0.006, lipSpanU * 0.19));
  const smileLift = Math.min(0.018, Math.max(0.0085, lipSpanU * 0.26));
  const snarlDrop = Math.min(0.016, Math.max(0.008, lipSpanU * 0.22));
  const teethCurveLift = effSmile + Math.max(lipSpanV * 0.72, openTravel * 0.56);

  const wrapR = THREE.MathUtils.clamp(metrics.wrapRadius ?? 0, 0, 0.14);
  const isWrapped = wrapR > 0.008;

  let maxTeethAbsU = 0;
  for (let i = 0; i < vCount; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const uVal = isWrapped ? Math.atan2(x, z + wrapR) * wrapR : x;
    const au = Math.abs(uVal);
    if (au > maxTeethAbsU) maxTeethAbsU = au;
  }
  const teethSideSpan = maxTeethAbsU > lipSpanU * 0.38 ? maxTeethAbsU * 0.98 : lipSpanU * 0.72;

  const writeToothDelta = (
    arr: Float32Array,
    idx3: number,
    du: number,
    dv: number,
    dn: number,
    sinT: number,
    cosT: number
  ) => {
    if (isWrapped) {
      // Tangent T = (cosT, 0, -sinT), Radial R = (sinT, 0, cosT)
      arr[idx3] = cosT * du + sinT * dn;
      arr[idx3 + 1] = dv;
      arr[idx3 + 2] = -sinT * du + cosT * dn;
    } else {
      arr[idx3] = du;
      arr[idx3 + 1] = dv;
      arr[idx3 + 2] = dn;
    }
  };

  for (let i = 0; i < vCount; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const theta = isWrapped ? Math.atan2(x, z + wrapR) : 0;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    const u = isWrapped ? theta * wrapR : x;
    const absU = Math.abs(u);
    const signU = u >= 0 ? 1 : -1;

    const tU = THREE.MathUtils.clamp(u / lipSpanU, -1, 1);
    const absT = Math.abs(tU);
    const upperVCurve = THREE.MathUtils.clamp(metrics.upperVerticalCurve ?? 1.0, 0, 1.4);
    const lowerVCurve = THREE.MathUtils.clamp(metrics.lowerVerticalCurve ?? 1.0, 0, 1.4);
    const vTop = vCorner - effSmile * (1 - tU * tU);
    const vTopTeeth = vCorner - effSmile + effSmile * (tU * tU) * upperVCurve;
    const dropLip = metrics.dropHeight * Math.pow(Math.max(0, 1 - Math.pow(absT, roundness)), 1 / roundness);
    const vBot = vCorner - dropLip;
    const vBotTeeth = vCorner - metrics.dropHeight + (metrics.dropHeight - dropLip) * lowerVCurve;
    const localGap = Math.max(0.001, vTop - vBot);
    const lowerCloseGap = Math.max(localGap, vTop - vBotTeeth);
    const lipRootY = isLower ? vBotTeeth - 0.0016 : vTopTeeth + 0.0018;
    const vOffset = y - lipRootY; // <= 0 for upper teeth hanging down, >= 0 for lower teeth growing up

    const uMaskBroad = 1 - THREE.MathUtils.smoothstep(absU, lipSpanU * 0.72, uLimit);
    const uMaskLip = 1 - THREE.MathUtils.smoothstep(absU, lipSpanU * 0.82, lipSpanU * 1.48 + 0.012);
    const archNorm = Math.min(1, absU / (lipSpanU * 1.08));
    const archCenter = Math.max(0, 1 - archNorm * archNorm);
    const cornerU =
      THREE.MathUtils.smoothstep(absU, lipSpanU * 0.22, lipSpanU * 0.88) *
      (1 - THREE.MathUtils.smoothstep(absU, lipSpanU * 1.05, uLimit));
    const canineU =
      THREE.MathUtils.smoothstep(absU, lipSpanU * 0.1, lipSpanU * 0.42) *
      (1 - THREE.MathUtils.smoothstep(absU, lipSpanU * 0.65, lipSpanU * 1.15));

    const idx3 = i * 3;

    if (!isLower) {
      // UPPER TEETH: paired with rigid transform in mouthAnimator.ts so total root displacement = 100% of upper lip
      writeToothDelta(
        dClose,
        idx3,
        0,
        -uMaskLip * (localGap * 0.17) - vOffset * 0.86,
        -0.0018,
        sinT,
        cosT
      );

      writeToothDelta(
        dOpenAh,
        idx3,
        -signU * cornerU * lipSpanU * 0.08,
        uMaskLip * openTravel * (0.18 * archCenter) + vOffset * 0.1,
        archCenter * 0.0008,
        sinT,
        cosT
      );

      writeToothDelta(
        dRoundOo,
        idx3,
        -u * 0.34 * uMaskBroad,
        0.12 * openTravel * archCenter * uMaskLip - vOffset * 0.22 * (1 - archCenter * 0.5),
        ooPuckerAmt * (0.15 + 0.32 * archCenter) * uMaskLip,
        sinT,
        cosT
      );

      writeToothDelta(
        dWideEe,
        idx3,
        signU * cornerU * lipSpanU * 0.24 + u * 0.12 * (1 - cornerU),
        0.14 * lipSpanV * archCenter * uMaskLip + cornerU * lipSpanV * 0.06,
        -cornerU * lipSpanU * 0.06,
        sinT,
        cosT
      );

      writeToothDelta(
        dSmile,
        idx3,
        signU * cornerU * lipSpanU * 0.14 + u * 0.06 * (1 - cornerU),
        cornerU * smileLift,
        -cornerU * lipSpanU * 0.08,
        sinT,
        cosT
      );

      writeToothDelta(
        dSnarl,
        idx3,
        signU * cornerU * lipSpanU * 0.08,
        -cornerU * snarlDrop * 0.72 + canineU * (openTravel * 0.31),
        canineU * 0.0055,
        sinT,
        cosT
      );

      const teethArchNorm = Math.min(1, absU / teethSideSpan);
      const teethLockedDome = Math.pow(Math.max(0, 1 - teethArchNorm * teethArchNorm), 0.85);
      writeToothDelta(dUpperCurve, idx3, 0, teethLockedDome * teethCurveLift, 0, sinT, cosT);
    } else {
      // LOWER TEETH: paired with rigid transform in mouthAnimator.ts so total root displacement = 100% of lower lip
      writeToothDelta(
        dClose,
        idx3,
        0,
        uMaskLip * (lowerCloseGap * 0.64 + 0.0012 * archCenter) - vOffset * 0.84,
        -0.0018,
        sinT,
        cosT
      );

      writeToothDelta(
        dOpenAh,
        idx3,
        -signU * cornerU * lipSpanU * 0.08,
        -uMaskBroad * openTravel * (0.23 + 0.55 * archCenter),
        -uMaskBroad * openTravel * 0.12 * (0.4 + 0.6 * archCenter),
        sinT,
        cosT
      );

      writeToothDelta(
        dRoundOo,
        idx3,
        -u * 0.34 * uMaskBroad,
        -0.28 * openTravel * archCenter * uMaskLip - vOffset * 0.18 * (1 - archCenter * 0.5),
        ooPuckerAmt * (0.22 + 0.45 * archCenter) * uMaskLip,
        sinT,
        cosT
      );

      writeToothDelta(
        dWideEe,
        idx3,
        signU * cornerU * lipSpanU * 0.24 + u * 0.12 * (1 - cornerU),
        0.09 * lipSpanV * archCenter * uMaskLip + cornerU * lipSpanV * 0.05,
        -cornerU * lipSpanU * 0.06,
        sinT,
        cosT
      );

      writeToothDelta(
        dSmile,
        idx3,
        signU * cornerU * lipSpanU * 0.14 + u * 0.06 * (1 - cornerU),
        cornerU * smileLift,
        -cornerU * lipSpanU * 0.08,
        sinT,
        cosT
      );

      writeToothDelta(
        dSnarl,
        idx3,
        signU * cornerU * lipSpanU * 0.08,
        -cornerU * snarlDrop * 0.75 - archCenter * uMaskLip * (openTravel * 0.16),
        0,
        sinT,
        cosT
      );

      const teethArchNorm = Math.min(1, absU / teethSideSpan);
      const teethLockedDome = Math.pow(Math.max(0, 1 - teethArchNorm * teethArchNorm), 0.85);
      writeToothDelta(dLowerCurve, idx3, 0, teethLockedDome * teethCurveLift, 0, sinT, cosT);
    }

    // 8. mouthScale: uniform radial scale around mouth center
    if (isWrapped) {
      writeToothDelta(dMouthScale, idx3, u, y - vMouthCenter, 0, sinT, cosT);
    } else {
      dMouthScale[idx3] = x;
      dMouthScale[idx3 + 1] = y - vMouthCenter;
      dMouthScale[idx3 + 2] = 0;
    }
  }

  const morphBuffers: Array<[MouthMorphTargetName | 'mouthLowerCurve', Float32Array]> = [
    ['mouthClose', dClose],
    ['mouthOpenAh', dOpenAh],
    ['mouthRoundOo', dRoundOo],
    ['mouthWideEe', dWideEe],
    ['mouthSmile', dSmile],
    ['mouthSnarl', dSnarl],
    ['mouthUpperCurve', dUpperCurve],
    ['mouthScale', dMouthScale],
    ['mouthLowerCurve', dLowerCurve],
  ];
  geo.morphAttributes.position = morphBuffers.map(([name, arr]) => {
    const attr = new THREE.Float32BufferAttribute(arr, 3);
    attr.name = name;
    return attr;
  });
  geo.morphTargetsRelative = true;
}

/**
 * Generates the 6 relative GPU morph targets on the 3D tongue geometry so the tongue narrows
 * horizontally during `'oo'` puckers, widens slightly on `'ee'`, and tucks inside closed lips.
 */
export function attachTongueSpeechMorphTargets(
  geo: THREE.BufferGeometry,
  metrics: MouthMorphMetrics
): void {
  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute | undefined;
  if (!posAttr || posAttr.count === 0) return;

  const vCount = posAttr.count;
  const dClose = new Float32Array(vCount * 3);
  const dOpenAh = new Float32Array(vCount * 3);
  const dRoundOo = new Float32Array(vCount * 3);
  const dWideEe = new Float32Array(vCount * 3);
  const dSmile = new Float32Array(vCount * 3);
  const dSnarl = new Float32Array(vCount * 3);
  const dUpperCurve = new Float32Array(vCount * 3);
  const dMouthScale = new Float32Array(vCount * 3);

  const lipSpanU = Math.max(0.014, metrics.halfWidth);
  const vMouthCenter = metrics.vCorner - 0.5 * ((metrics.effSmile ?? 0.006) + metrics.dropHeight);

  for (let i = 0; i < vCount; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const idx3 = i * 3;
    const fwdFactor = THREE.MathUtils.clamp((z + 0.015) / 0.03, 0, 1);

    // 1. mouthClose: flatten & tuck tongue tip back so it stays inside closed lips
    dClose[idx3] = -x * 0.12;
    dClose[idx3 + 1] = -y * 0.35;
    dClose[idx3 + 2] = -0.0025 * fwdFactor;

    // 2. mouthOpenAh: subtle dorsal cup & drop at center
    dOpenAh[idx3] = -x * 0.05;
    dOpenAh[idx3 + 1] = -metrics.openTravel * 0.16 * (1 - Math.min(1, Math.abs(x) / lipSpanU));
    dOpenAh[idx3 + 2] = 0.0012 * fwdFactor;

    // 3. mouthRoundOo: narrow tongue width so it never clips narrowed mouth walls
    dRoundOo[idx3] = -x * 0.32;
    dRoundOo[idx3 + 1] = -metrics.openTravel * 0.08;
    dRoundOo[idx3 + 2] = -0.0018 * fwdFactor;

    // 4. mouthWideEe: broaden and lift tongue blade toward palate for high-front vowel
    dWideEe[idx3] = x * 0.12;
    dWideEe[idx3 + 1] = 0.0018 * fwdFactor;
    dWideEe[idx3 + 2] = 0.0012 * fwdFactor;

    // 5. mouthSmile: gentle side widening
    dSmile[idx3] = x * 0.08;
    dSmile[idx3 + 1] = 0.0008 * fwdFactor;
    dSmile[idx3 + 2] = 0;

    // 6. mouthSnarl: tense & slightly retract tip
    dSnarl[idx3] = x * 0.05;
    dSnarl[idx3 + 1] = -0.0012;
    dSnarl[idx3 + 2] = -0.0015 * fwdFactor;

    // 8. mouthScale: uniform radial scale around mouth center (0, vMouthCenter)
    dMouthScale[idx3] = x;
    dMouthScale[idx3 + 1] = y - vMouthCenter;
    dMouthScale[idx3 + 2] = 0;
  }

  const morphBuffers: Array<[MouthMorphTargetName, Float32Array]> = [
    ['mouthClose', dClose],
    ['mouthOpenAh', dOpenAh],
    ['mouthRoundOo', dRoundOo],
    ['mouthWideEe', dWideEe],
    ['mouthSmile', dSmile],
    ['mouthSnarl', dSnarl],
    ['mouthUpperCurve', dUpperCurve],
    ['mouthScale', dMouthScale],
  ];
  geo.morphAttributes.position = morphBuffers.map(([name, arr]) => {
    const attr = new THREE.Float32BufferAttribute(arr, 3);
    attr.name = name;
    return attr;
  });
  geo.morphTargetsRelative = true;
}

/**
 * Builds the 3D Tongue & 3D Teeth container group aligned to `frame`, positioned & rotated
 * into `headBone` local coordinates so it moves cleanly with head animations and exports to GLB.
 */
export function buildMouthCavityInternalsGroup(
  config: CharacterMouthRecessConfig,
  frame: MouthRecessFrame,
  headBoneInverseMatrix: THREE.Matrix4,
  headBoneInverseQuat: THREE.Quaternion
): THREE.Group | null {
  if (!config.enabled) return null;

  const tongueCfg: CharacterMouthTongueConfig = {
    ...createDefaultMouthTongueConfig(),
    ...(config.tongue ?? {}),
  };
  const teethCfg: CharacterMouthTeethConfig = {
    ...createDefaultMouthTeethConfig(),
    ...(config.teeth ?? {}),
  };

  if (!tongueCfg.enabled && !teethCfg.enabled) return null;

  const container = new THREE.Group();
  container.name = 'Mouth3DCavityContents';
  const openTravel = THREE.MathUtils.clamp(Math.max(frame.dropHeight * 1.15, 0.024), 0.018, 0.056);
  const closeTravel = frame.dropHeight * 0.96;
  const mouthMetrics: MouthMorphMetrics = {
    halfWidth: frame.halfWidth,
    dropHeight: frame.dropHeight,
    openTravel,
    closeTravel,
    safeDepth: frame.safeDepth,
    vCorner: frame.vCorner,
    effSmile: frame.effSmile,
    roundness: frame.roundness,
    wrapRadius: frame.wrapRadius,
    upperVerticalCurve: THREE.MathUtils.clamp(teethCfg.upper?.verticalCurve ?? teethCfg.verticalCurve ?? 1.0, 0, 1.4),
    lowerVerticalCurve: THREE.MathUtils.clamp(teethCfg.lower?.verticalCurve ?? teethCfg.verticalCurve ?? 1.0, 0, 1.4),
  };
  container.userData.mouthMetrics = mouthMetrics;

  // Transform mouth local basis (U, V, N) at frame.centerWorld into headB.bone local space
  const basisMat = new THREE.Matrix4().makeBasis(frame.axisU, frame.axisV, frame.axisN);
  const frameWorldQ = new THREE.Quaternion().setFromRotationMatrix(basisMat);
  const localPos = frame.centerWorld.clone().applyMatrix4(headBoneInverseMatrix);
  container.position.copy(localPos);
  container.quaternion.copy(headBoneInverseQuat).multiply(frameWorldQ);

  // 1. Sculpted 3D Tongue inside lower mouth basin
  if (tongueCfg.enabled) {
    const tongueGeo = buildSculpted3DTongueGeometry(tongueCfg, frame);
    attachTongueSpeechMorphTargets(tongueGeo, mouthMetrics);
    const tongueMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      vertexColors: true,
      roughness: 0.36,
      metalness: 0.02,
    });
    const tongueMesh = new THREE.Mesh(tongueGeo, tongueMat);
    tongueMesh.name = 'Mouth3DTongue';
    tongueMesh.castShadow = false;
    tongueMesh.receiveShadow = true;
    tongueMesh.userData.noVertexPaint = true;

    const baseDepth = Math.max(0.018, frame.safeDepth * 0.86);
    const styleLenMult =
      tongueCfg.style === 'longBlep'
        ? 1.32
        : tongueCfg.style === 'pointed'
          ? 1.08
          : tongueCfg.style === 'wideFlat'
            ? 0.88
            : 1.0;
    const totalLen = Math.max(0.014, baseDepth * THREE.MathUtils.clamp(tongueCfg.length, 0.4, 1.75) * styleLenMult);
    const zTipDefault =
      -Math.min(frame.sharpDrop + 0.0045, frame.safeDepth * 0.3) +
      (tongueCfg.style === 'longBlep' ? 0.01 : 0);
    const zCenter = zTipDefault - totalLen * 0.5;
    const yFloor = frame.vCorner - frame.dropHeight * 0.66;

    tongueMesh.position.set(
      THREE.MathUtils.clamp(tongueCfg.offsetX ?? 0, -0.05, 0.05),
      yFloor + THREE.MathUtils.clamp(tongueCfg.offsetY ?? 0, -0.05, 0.05),
      zCenter + THREE.MathUtils.clamp(tongueCfg.offsetZ ?? 0, -0.04, 0.06)
    );
    tongueMesh.rotation.set(
      THREE.MathUtils.degToRad(THREE.MathUtils.clamp(tongueCfg.pitchDeg ?? -4, -45, 45)),
      THREE.MathUtils.degToRad(THREE.MathUtils.clamp(tongueCfg.yawDeg ?? 0, -35, 35)),
      0,
      'YXZ'
    );
    container.add(tongueMesh);
  }

  // 2. Sculpted 3D Teeth (Upper and/or Lower rows)
  if (teethCfg.enabled) {
    const teethGroup = new THREE.Group();
    teethGroup.name = 'Mouth3DTeeth';
    const teethMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      vertexColors: true,
      roughness: 0.22,
      metalness: 0.02,
    });

    const halfJawGap = THREE.MathUtils.clamp(teethCfg.jawGap ?? 0, -0.02, 0.03) * 0.5;
    const tx = THREE.MathUtils.clamp(teethCfg.offsetX ?? 0, -0.04, 0.04);
    const ty = THREE.MathUtils.clamp(teethCfg.offsetY ?? 0, -0.04, 0.04);
    const tz = THREE.MathUtils.clamp(teethCfg.offsetZ ?? 0, -0.04, 0.04);
    const tPitchRad = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(teethCfg.pitchDeg ?? 0, -40, 40));

    const upperRow = resolveTeethRowSettings(teethCfg, false);
    const lowerRow = resolveTeethRowSettings(teethCfg, true);

    if (upperRow.enabled) {
      const upperGeo = build3DTeethRowGeometry(frame, teethCfg, false);
      if (upperGeo) {
        attachTeethSpeechMorphTargets(upperGeo, mouthMetrics, false);
        const upperMesh = new THREE.Mesh(upperGeo, teethMat);
        upperMesh.name = 'Mouth3DUpperTeeth';
        upperMesh.castShadow = false;
        upperMesh.receiveShadow = true;
        upperMesh.userData.noVertexPaint = true;
        upperMesh.position.set(upperRow.offsetX, halfJawGap + upperRow.offsetY, upperRow.offsetZ);
        upperMesh.rotation.x = THREE.MathUtils.degToRad(upperRow.pitchDeg);
        teethGroup.add(upperMesh);
      }
    }

    if (lowerRow.enabled) {
      const lowerGeo = build3DTeethRowGeometry(frame, teethCfg, true);
      if (lowerGeo) {
        attachTeethSpeechMorphTargets(lowerGeo, mouthMetrics, true);
        const lowerMesh = new THREE.Mesh(lowerGeo, teethMat);
        lowerMesh.name = 'Mouth3DLowerTeeth';
        lowerMesh.castShadow = false;
        lowerMesh.receiveShadow = true;
        lowerMesh.userData.noVertexPaint = true;
        lowerMesh.position.set(lowerRow.offsetX, -halfJawGap + lowerRow.offsetY, lowerRow.offsetZ);
        lowerMesh.rotation.x = THREE.MathUtils.degToRad(lowerRow.pitchDeg);
        teethGroup.add(lowerMesh);
      }
    }

    if (teethGroup.children.length > 0) {
      teethGroup.position.set(tx, ty, tz);
      teethGroup.rotation.x = tPitchRad;
      container.add(teethGroup);
    }
  }

  return container.children.length > 0 ? container : null;
}

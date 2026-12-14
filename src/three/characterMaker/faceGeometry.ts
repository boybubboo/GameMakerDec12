import type { CharacterBeakStyle } from '../../types/maker';
import type { SdfFieldEvaluator } from '../world/sdfMarchingCubes';
import * as THREE from 'three';
import type {
  CharacterBrowRidgeSideConfig,
  CharacterEyeSideConfig,
  CharacterMakerDoc,
  CharacterMaterialFinish,
  CharacterMouthSideConfig,
  CharacterMouthStyle,
} from '../../types/maker';
import type { ResolvedCharacterExtras } from './types';
import {
  applyDetailMaterialSpec,
  createClayMaterial,
  expressionTiltOffset,
} from './materials';

export function createRoundedCurveMesh(
  points: THREE.Vector3[],
  radius: number,
  mat: THREE.Material,
  tubularSegs = 14
): THREE.Group {
  const group = new THREE.Group();
  const r = Math.max(0.0035, radius);
  const curve = new THREE.CatmullRomCurve3(points);
  const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, tubularSegs, r, 10, false), mat);
  tube.castShadow = false;
  group.add(tube);

  const capGeo = new THREE.SphereGeometry(r * 1.02, 10, 8);
  const capStart = new THREE.Mesh(capGeo, mat);
  capStart.position.copy(points[0]);
  group.add(capStart);

  const capEnd = new THREE.Mesh(capGeo, mat);
  capEnd.position.copy(points[points.length - 1]);
  group.add(capEnd);

  return group;
}

export function createArchBrowGroup(
  width: number,
  archHeight: number,
  thickness: number,
  mat: THREE.Material
): THREE.Group {
  const halfW = Math.max(0.018, width * 0.5);
  const pts = [
    new THREE.Vector3(-halfW, 0, -halfW * 0.14),
    new THREE.Vector3(-halfW * 0.45, archHeight * 0.85, 0),
    new THREE.Vector3(0, archHeight, halfW * 0.06),
    new THREE.Vector3(halfW * 0.45, archHeight * 0.85, 0),
    new THREE.Vector3(halfW, 0, -halfW * 0.14),
  ];
  return createRoundedCurveMesh(pts, thickness, mat, 14);
}

/**
 * Builds a high-resolution, eye-contour-following supraorbital brow ridge mesh for a single eye slot.
 * Forms a crisp, thin overhanging brow lip around the upper arc of the eye and smoothly tapers
 * back into the forehead, nose bridge, and temple via SDF surface conformance.
 */
export function buildSculptedBrowRidgeMesh(opts: {
  slotSide: 'left' | 'right' | 'center';
  r: number;
  ex: number;
  ey: number;
  ez: number;
  eyelidEnabled: boolean;
  cfg: CharacterBrowRidgeSideConfig;
  headColorHex: string;
  eyeSocket: THREE.Object3D;
  headWorldInverse: THREE.Matrix4;
  headInteriorCenter: THREE.Vector3;
  evaluator: SdfFieldEvaluator;
  boundsMinY: number;
  material: THREE.Material;
  slotIndex: number;
  deformHeadPoint?: (worldPt: THREE.Vector3) => THREE.Vector3;
}): THREE.Mesh | null {
  const {
    slotSide,
    r,
    ex,
    ey,
    ez,
    eyelidEnabled,
    cfg,
    headColorHex,
    eyeSocket,
    headWorldInverse,
    headInteriorCenter,
    evaluator,
    boundsMinY,
    material,
    slotIndex,
    deformHeadPoint,
  } = opts;
  if (!cfg.enabled || r <= 0.004) return null;

  const bSize = THREE.MathUtils.clamp(cfg.size, 0.65, 1.65);
  const bDepth = THREE.MathUtils.clamp(cfg.depth, 0.1, 2.5);
  const bPosY = THREE.MathUtils.clamp(cfg.posY, -0.05, 0.05);
  const bThickness = THREE.MathUtils.clamp(cfg.thickness, 0.25, 2.2);
  const bEdgeThick = THREE.MathUtils.clamp(cfg.edgeThickness ?? 1.0, 0.15, 2.4);
  const bWidth = THREE.MathUtils.clamp(cfg.width ?? 1.0, 0.6, 1.85);
  const bSpan = THREE.MathUtils.clamp(cfg.span, 0.4, 1.7);
  const bBackTaper = THREE.MathUtils.clamp(cfg.backTaper, 0.3, 2.2);
  const bTipTaper = THREE.MathUtils.clamp(cfg.tipTaper, 0.2, 1.8);
  const bSharpness = THREE.MathUtils.clamp(cfg.sharpness, 0.0, 1.0);
  const bTiltDeg = THREE.MathUtils.clamp(cfg.tiltDeg, -35, 35);

  const arcSegs = 40;
  const profSegs = 22;

  // Sweep around the upper contour of the eye in eyeSocket local XY (PI/2 = straight up)
  const tiltShiftSign = slotSide === 'center' ? 0 : slotSide === 'left' ? -1 : 1;
  const centerTheta = Math.PI * 0.5 + THREE.MathUtils.degToRad(bTiltDeg) * 0.65 * tiltShiftSign;
  const halfArcInner = Math.min(Math.PI * 0.66, Math.PI * (slotSide === 'center' ? 0.44 : 0.41) * bSpan);
  const halfArcOuter = Math.min(Math.PI * 0.72, Math.PI * (slotSide === 'center' ? 0.44 : 0.47) * bSpan);

  // Keep theta ascending so counter-clockwise winding is identical for left, right & center eyes
  const thetaStart = centerTheta - (slotSide === 'left' ? halfArcOuter : halfArcInner);
  const thetaEnd = centerTheta + (slotSide === 'left' ? halfArcInner : halfArcOuter);

  const hugScale = 0.90 + (bSize - 0.65) * 0.48; // 1.0 -> ~1.068 (hugs eyeball/eyelid rim closely)
  const taperExp = THREE.MathUtils.lerp(0.32, 1.65, THREE.MathUtils.clamp((bTipTaper - 0.2) / 1.6, 0, 1));
  const crestExp = Math.max(0.3, taperExp * 0.75);

  const lipThickBase = r * 0.125 * bThickness;
  const endRollBase = r * 0.145 * Math.pow(bThickness, 0.45) * bEdgeThick;
  const zAnchor = ez * 0.08;
  const overhangBase = (ez * 0.38 + r * 0.20) * bDepth;
  const skirtRadBase = r * (0.14 + 0.24 * bBackTaper);
  const skirtBackZBase = ez * 0.40 + r * (0.32 + 0.48 * bBackTaper);

  const ridgeCol = new THREE.Color(cfg.color || headColorHex);
  const headCol = new THREE.Color(headColorHex);
  const vertCol = new THREE.Color();

  eyeSocket.updateMatrixWorld(true);
  const socketToWorld = eyeSocket.matrixWorld;
  const eyeCenterWorld = new THREE.Vector3(0, 0, 0).applyMatrix4(socketToWorld);
  const eyeFwdWorld = new THREE.Vector3(0, 0, 1)
    .transformDirection(socketToWorld)
    .normalize();

  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const localPt = new THREE.Vector3();
  const worldPt = new THREE.Vector3();
  const projPt = new THREE.Vector3();
  const surfNormal = new THREE.Vector3();

  // Smooth cross-section parameter distribution with generous sampling around the curved hooded end
  const vSamples: number[] = [];
  for (let iv = 0; iv <= profSegs; iv++) {
    const rawV = iv / profSegs;
    const biased = rawV + 0.04 * Math.sin(rawV * Math.PI * 2);
    vSamples.push(THREE.MathUtils.clamp(biased, 0, 1));
  }

  for (let iu = 0; iu <= arcSegs; iu++) {
    const u = iu / arcSegs;
    const theta = THREE.MathUtils.lerp(thetaStart, thetaEnd, u);
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);

    const env = Math.pow(Math.max(0, Math.sin(Math.PI * u)), taperExp);
    const crestEnv = Math.pow(Math.max(0, Math.sin(Math.PI * u)), crestExp);
    const rollEnv = Math.pow(Math.max(0, Math.sin(Math.PI * u)), Math.max(0.24, crestExp * 0.52));

    // Subtle medial-vs-lateral tilt shear on Y for expressive brow slant
    const isMedialToLateral =
      slotSide === 'left' ? 1 - u * 2 : slotSide === 'right' ? u * 2 - 1 : 0;
    const tiltLiftY =
      slotSide === 'center'
        ? 0
        : isMedialToLateral * Math.sin(THREE.MathUtils.degToRad(bTiltDeg)) * r * 0.22;

    // Horizontal widening: expands past the outer edge cleanly while keeping inner bridge balanced
    const outerBlend =
      slotSide === 'center'
        ? 1.0
        : THREE.MathUtils.smoothstep(slotSide === 'left' ? cosT : -cosT, -0.45, 0.45);
    const xScale =
      bWidth >= 1.0
        ? 1 + (bWidth - 1) * THREE.MathUtils.lerp(0.55, 1.25, outerBlend)
        : bWidth;
    const radScaleX =
      bWidth >= 1.0
        ? 1 + (bWidth - 1) * THREE.MathUtils.lerp(0.5, 1.15, outerBlend)
        : bWidth;

    const baseX = cosT * ex * hugScale * xScale;
    const baseY = sinT * ey * hugScale + bPosY + tiltLiftY;

    // Ellipse outward normal in XY (with horizontal width stretch applied)
    const rNx = (cosT / Math.max(0.005, ex)) * radScaleX;
    const rNy = sinT / Math.max(0.005, ey);
    const nLen = Math.hypot(rNx, rNy) || 1;
    const nx = rNx / nLen;
    const ny = rNy / nLen;

    const lipThick = lipThickBase * (0.14 + 0.86 * env);
    const endRoll = endRollBase * (0.28 + 0.72 * rollEnv);
    const crestZ = zAnchor + overhangBase * crestEnv;
    const skirtRad = skirtRadBase * (0.18 + 0.82 * env);
    const skirtBackZ = skirtBackZBase * (0.28 + 0.72 * env);

    const backLimitZ = zAnchor - ez * 0.24;
    const soffitZ = Math.max(backLimitZ + 0.002, crestZ - endRoll * 1.05);
    const socketZ = Math.min(soffitZ - Math.max(ez * 0.14, endRoll * 0.45), zAnchor - ez * 0.34);

    // 7-station anatomical cross-section curve:
    // (0) socket inner tuck -> (1) under-brow soffit -> (2) lower-front curved lip ->
    // (3) upper-front rounded hood end -> (4) rounded top shoulder -> (5) mid ramp -> (6) skull merge
    const profCurve = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(-Math.max(lipThick * 0.35, endRoll * 0.40), socketZ, 0.35),
        new THREE.Vector3(endRoll * 0.05, soffitZ, 0.0),
        new THREE.Vector3(
          endRoll * (0.34 - 0.10 * bSharpness),
          Math.max(soffitZ + 0.001, crestZ - endRoll * 0.14),
          0.0
        ),
        new THREE.Vector3(
          endRoll * (1.08 - 0.16 * bSharpness) + lipThick * 0.28,
          Math.max(soffitZ + 0.0015, crestZ - endRoll * 0.10),
          0.0
        ),
        new THREE.Vector3(
          endRoll * 1.38 + lipThick * (0.72 - 0.18 * bSharpness) + skirtRad * 0.18,
          THREE.MathUtils.lerp(
            crestZ - endRoll * 0.35,
            zAnchor - skirtBackZ * 0.45,
            0.35 + 0.15 * bSharpness
          ),
          0.22
        ),
        new THREE.Vector3(
          endRoll * 1.25 + lipThick * 0.75 + skirtRad * 0.62,
          zAnchor - skirtBackZ * 0.80,
          0.72
        ),
        new THREE.Vector3(endRoll * 1.15 + lipThick * 0.75 + skirtRad, zAnchor - skirtBackZ, 1.0),
      ],
      false,
      'centripetal',
      0.45
    );

    const endSink = Math.pow(1 - env, 1.4);

    for (let iv = 0; iv <= profSegs; iv++) {
      const v = vSamples[iv];
      const pt = profCurve.getPoint(v);
      const radOff = pt.x;
      const zOff = pt.y;
      const skullBlend = THREE.MathUtils.clamp(pt.z, 0, 1);

      let lx = baseX + nx * radOff * radScaleX;
      let ly = baseY + ny * radOff;
      let lz = zOff;

      // Guard against clipping into eyeball/eyelid shell on the front-facing brow lip
      if (v <= 0.54 && lz > -0.20 * ez) {
        const shellGuardMult = eyelidEnabled ? 1.092 : 1.032;
        const rxGuard = Math.max(0.005, ex * shellGuardMult);
        const ryGuard = Math.max(0.005, ey * shellGuardMult);
        const rzGuard = Math.max(0.005, ez * shellGuardMult);
        const qx = lx / rxGuard;
        const qy = ly / ryGuard;
        const qz = Math.max(0, lz) / rzGuard;
        const dEye = Math.hypot(qx, qy, qz);
        if (dEye < 1.006 && dEye > 1e-5) {
          const push = 1.006 / dEye;
          lx = qx * push * rxGuard;
          ly = qy * push * ryGuard;
          if (lz > 0) lz = qz * push * rzGuard;
        }
      }

      localPt.set(lx, ly, lz);
      worldPt.copy(localPt).applyMatrix4(socketToWorld);

      const alpha = Math.max(skullBlend, endSink);
      if (alpha > 0.004) {
        // Sphere-trace / Newton project onto the smooth head SDF surface
        projPt.copy(worldPt);
        // Bias initial search slightly backward toward skull behind protruding eyes
        const eyeDist = worldPt.distanceTo(eyeCenterWorld);
        if (eyeDist < r * 1.8) {
          projPt.addScaledVector(eyeFwdWorld, -r * 0.16 * alpha);
        }
        let dLast = evaluator.evaluate(projPt.x, projPt.y, projPt.z);
        for (let stepIdx = 0; stepIdx < 8; stepIdx++) {
          if (Math.abs(dLast) < 0.0004) break;
          const [gx, gy, gz] = evaluator.evaluateNormal(projPt.x, projPt.y, projPt.z, 0.005);
          const step = THREE.MathUtils.clamp(dLast, -0.035, 0.035);
          projPt.x -= gx * step;
          projPt.y -= gy * step;
          projPt.z -= gz * step;
          dLast = evaluator.evaluate(projPt.x, projPt.y, projPt.z);
        }
        // Fallback: if still outside the head SDF (e.g., high protruding gecko eye above crown),
        // march toward headInteriorCenter until crossing the skull surface, then refine.
        if (dLast > 0.002) {
          const toCenter = headInteriorCenter.clone().sub(projPt);
          const distC = toCenter.length();
          if (distC > 1e-4) {
            toCenter.divideScalar(distC);
            const maxRay = Math.min(distC, r * 3.2 + 0.12);
            const samples = 14;
            let prevT = 0;
            let prevD = dLast;
            for (let s = 1; s <= samples; s++) {
              const t = (s / samples) * maxRay;
              const tx = projPt.x + toCenter.x * t;
              const ty = projPt.y + toCenter.y * t;
              const tz = projPt.z + toCenter.z * t;
              const td = evaluator.evaluate(tx, ty, tz);
              if (td <= 0) {
                const frac = prevD / Math.max(1e-5, prevD - td);
                const hitT = THREE.MathUtils.lerp(prevT, t, THREE.MathUtils.clamp(frac, 0, 1));
                projPt.addScaledVector(toCenter, hitT);
                for (let refIdx = 0; refIdx < 3; refIdx++) {
                  const rd = evaluator.evaluate(projPt.x, projPt.y, projPt.z);
                  if (Math.abs(rd) < 0.0004) break;
                  const [gx, gy, gz] = evaluator.evaluateNormal(projPt.x, projPt.y, projPt.z, 0.005);
                  projPt.x -= gx * THREE.MathUtils.clamp(rd, -0.02, 0.02);
                  projPt.y -= gy * THREE.MathUtils.clamp(rd, -0.02, 0.02);
                  projPt.z -= gz * THREE.MathUtils.clamp(rd, -0.02, 0.02);
                }
                break;
              }
              prevT = t;
              prevD = td;
            }
          }
        }
        const [snx, sny, snz] = evaluator.evaluateNormal(projPt.x, projPt.y, projPt.z, 0.005);
        surfNormal.set(snx, sny, snz).normalize();

        const targetHeight = THREE.MathUtils.lerp(
          lipThick * 0.24 * env,
          -0.0075,
          Math.pow(alpha, 1.25)
        );
        projPt.addScaledVector(surfNormal, targetHeight);
        if (deformHeadPoint) {
          deformHeadPoint(projPt);
        }

        // Guard against wild outliers while allowing protruding eyes to reach the skull cleanly
        const maxTravel = Math.max(r * 3.5, 0.18);
        const travel = projPt.distanceTo(worldPt);
        if (travel > maxTravel && travel > 1e-5) {
          projPt.lerpVectors(worldPt, projPt, maxTravel / travel);
        }

        worldPt.lerp(projPt, alpha);
      }

      // Compute seamless body-matched UVs from bind-pose world position
      const radialXZ = Math.hypot(worldPt.x, worldPt.z);
      const uAz = Math.abs(Math.atan2(worldPt.x, worldPt.z)) / Math.PI;
      const uPlanar = 0.5 + THREE.MathUtils.clamp(worldPt.x * 1.8, -0.5, 0.5);
      const poleBlend = THREE.MathUtils.smoothstep(radialXZ, 0.015, 0.08);
      const uvU = THREE.MathUtils.lerp(uPlanar, uAz, poleBlend);
      const uvV = (worldPt.y - boundsMinY) * 1.35 + (1 - poleBlend) * Math.abs(worldPt.z) * 0.6;
      uvs.push(uvU, uvV);

      vertCol.copy(ridgeCol).lerp(headCol, Math.pow(alpha, 1.35));
      colors.push(vertCol.r, vertCol.g, vertCol.b);

      // Convert bind-pose world coordinate into headBone local space
      worldPt.applyMatrix4(headWorldInverse);
      positions.push(worldPt.x, worldPt.y, worldPt.z);
    }
  }

  const stride = profSegs + 1;
  for (let iu = 0; iu < arcSegs; iu++) {
    for (let iv = 0; iv < profSegs; iv++) {
      const a = iu * stride + iv;
      const b = (iu + 1) * stride + iv;
      const c = iu * stride + (iv + 1);
      const d = (iu + 1) * stride + (iv + 1);
      indices.push(a, c, d, a, d, b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();

  const mesh = new THREE.Mesh(geo, material);
  mesh.name = `CharBrowRidge_${slotIndex}`;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Builds a disc/ellipse mesh projected directly onto the front (+Z) dome of a concentric
 * sphere of radius `shellRadius` so eye layers (iris, pupil, catchlights) always hug the
 * sclera surface cleanly at any pupil size or eye flatness.

 */
export function createConformingSphereDiscGeometry(
  rx: number,
  ry: number,
  shellRadius: number,
  radialSegs = 28,
  ringSegs = 8,
  offsetX = 0,
  offsetY = 0
): THREE.BufferGeometry {
  const maxR = shellRadius * 0.965;
  const clampToDisc = (px: number, py: number): [number, number] => {
    const dist = Math.hypot(px, py);
    if (dist > maxR && dist > 1e-6) {
      const s = maxR / dist;
      return [px * s, py * s];
    }
    return [px, py];
  };

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const pushVertex = (rawX: number, rawY: number, u: number, v: number) => {
    const [x, y] = clampToDisc(rawX, rawY);
    const z = Math.sqrt(Math.max(0.0004, shellRadius * shellRadius - x * x - y * y));
    positions.push(x, y, z);
    const invLen = 1 / Math.max(1e-6, Math.hypot(x, y, z));
    normals.push(x * invLen, y * invLen, z * invLen);
    uvs.push(u, v);
  };

  pushVertex(offsetX, offsetY, 0.5, 0.5);

  const ringStride = radialSegs + 1;
  for (let ring = 1; ring <= ringSegs; ring++) {
    const t = ring / ringSegs;
    for (let seg = 0; seg <= radialSegs; seg++) {
      const theta = (seg / radialSegs) * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      pushVertex(
        offsetX + rx * t * cosT,
        offsetY + ry * t * sinT,
        0.5 + 0.5 * t * cosT,
        0.5 + 0.5 * t * sinT
      );
    }
  }

  for (let seg = 0; seg < radialSegs; seg++) {
    indices.push(0, 1 + seg, 1 + seg + 1);
  }

  for (let ring = 1; ring < ringSegs; ring++) {
    const rowA = 1 + (ring - 1) * ringStride;
    const rowB = 1 + ring * ringStride;
    for (let seg = 0; seg < radialSegs; seg++) {
      const a = rowA + seg;
      const b = rowB + seg;
      const c = rowB + seg + 1;
      const d = rowA + seg + 1;
      indices.push(a, b, c, a, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

export function evalBeakThickness(t: number, rootT: number, midT: number, tipT: number): number {
  if (t <= 0.5) {
    const u = THREE.MathUtils.smoothstep(t / 0.5, 0, 1);
    return THREE.MathUtils.lerp(rootT, midT, u);
  }
  const u = THREE.MathUtils.smoothstep((t - 0.5) / 0.5, 0, 1);
  return THREE.MathUtils.lerp(midT, tipT, u);
}

/**
 * Builds a single continuous lofted bird mandible (upper or lower) with directional thickness
 * (upper thickens upward along its culmen arch; lower thickens shallower/flatter downward),
 * full-length root-to-tip hook curvature, and adjustable flat mating joins.

 */
export function createLoftedMandibleGeometry(opts: {
  isUpper: boolean;
  style: CharacterBeakStyle;
  L: number;
  W: number;
  H: number;
  hook: number;
  rootThick: number;
  midThick: number;
  tipThick: number;
  joinFlatness: number;
}): THREE.BufferGeometry {
  const { isUpper, style, L, W, H, hook, rootThick, midThick, tipThick, joinFlatness } = opts;

  const lengthSegs = 28;
  const ringSegs = 28;

  const isHookOverhang =
    isUpper && (style === 'songbird' || style === 'owl' || style === 'eagleHawk' || style === 'pelican');
  const lowerLenRatio =
    style === 'storkCrane'
      ? 0.96
      : style === 'duck'
        ? 0.92
        : style === 'pelican'
          ? 0.94
          : hook > 0.15
            ? THREE.MathUtils.lerp(0.92, 0.74, THREE.MathUtils.clamp((hook - 0.15) / 0.9, 0, 1))
            : 0.92;
  const mandibleLen = isUpper ? L : L * lowerLenRatio;

  const evalWidthTaper = (tNorm: number) => {
    if (style === 'duck') {
      return tNorm < 0.72
        ? 1.08 - 0.10 * tNorm
        : Math.max(0.18, (1.08 - 0.072) * Math.cos(((tNorm - 0.72) / 0.28) * Math.PI * 0.44));
    }
    if (style === 'pelican') {
      return tNorm < 0.78
        ? 1.0 - 0.22 * tNorm
        : Math.max(0.16, 0.83 * Math.cos(((tNorm - 0.78) / 0.22) * Math.PI * 0.44));
    }
    if (style === 'storkCrane') {
      return Math.max(0.06, 1.0 - 0.92 * tNorm);
    }
    if (style === 'songbird') {
      return Math.max(0.08, Math.pow(1 - Math.pow(tNorm, 1.32) * 0.92, 0.86));
    }
    return Math.max(0.07, Math.pow(1 - tNorm * 0.92, 0.88));
  };

  // Shared join spine curve in global zNorm in [0..1] starting smoothly right from the root (zNorm = 0)
  const evalSpineY = (zNorm: number) => {
    const clampedZ = THREE.MathUtils.clamp(zNorm, 0, 1);
    const smileWave =
      style === 'songbird'
        ? -0.055 * H * Math.sin(Math.PI * Math.min(1, clampedZ * 1.15))
        : 0;
    // Whole-beak hook bend beginning cleanly from t = 0
    const hookCurve = hook * L * (0.24 * clampedZ + 0.38 * clampedZ * clampedZ);
    return smileWave - hookCurve;
  };

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const rootCenter = new THREE.Vector3(0, 0, -0.008);
  const stride = ringSegs + 1;

  for (let iu = 0; iu <= lengthSegs; iu++) {
    const u = iu / lengthSegs;
    const z = u * mandibleLen;
    const zNorm = z / Math.max(0.005, L);

    // Thickness curve along this mandible's full length (0..1)
    const thick = evalBeakThickness(u, rootThick, midThick, tipThick);
    const tipCloseScale = u > 0.94 ? Math.cos(((u - 0.94) / 0.06) * Math.PI * 0.44) : 1.0;

    // Slight natural lateral expansion (16%) when thickness changes, keeping bulk directional (up/down)
    const widthThickFlare = 1 + (thick - 1) * 0.16;
    const lowerWidthMult =
      isUpper
        ? 1.0
        : style === 'duck'
          ? 0.90
          : style === 'pelican'
            ? 0.94
            : 0.85;
    const halfW = Math.max(0.0018, W * evalWidthTaper(u) * lowerWidthMult * widthThickFlare * tipCloseScale);

    // Spine join curve: if upper overhangs beyond lowerLenRatio, smoothly drop its tip further down
    let spineY = evalSpineY(isUpper ? zNorm : zNorm);
    if (!isUpper && hook > 0.08) {
      // Lower mandible stays flush up to lowerLenRatio; tiny natural curve match
      spineY = evalSpineY(zNorm);
    }

    // Ring tangent tilt so thick tips don't shear when hook is deep
    const dzEps = 0.02;
    const dySlope =
      evalSpineY(Math.min(1, zNorm + dzEps)) - evalSpineY(Math.max(0, zNorm - dzEps));
    const dzSpan = (Math.min(1, zNorm + dzEps) - Math.max(0, zNorm - dzEps)) * L;
    const tiltRad = Math.atan2(dySlope, Math.max(1e-4, dzSpan)) * 0.55;
    const cosTilt = Math.cos(tiltRad);
    const sinTilt = Math.sin(tiltRad);

    // Directional heights anchored at the mating join line!
    const heightEnvelope = Math.max(0.11, 1 - Math.pow(u, 1.42) * 0.84);
    const culmenArch =
      isUpper && hook > 0
        ? (0.14 * H + hook * L * 0.09) * Math.sin(Math.PI * Math.pow(u, 0.72))
        : 0;
    const upperCrownH = Math.max(
      0.0018,
      (H * heightEnvelope * thick + culmenArch * (0.55 + 0.45 * thick)) * tipCloseScale
    );

    const lowerBaseScale =
      style === 'pelican' ? 1.15 : style === 'duck' ? 0.46 : style === 'storkCrane' ? 0.62 : 0.56;
    const pelicanPouch =
      !isUpper && style === 'pelican'
        ? H * 0.68 * Math.sin(Math.PI * Math.pow(u, 0.85))
        : 0;
    const lowerChinH = Math.max(
      0.0015,
      (H * lowerBaseScale * heightEnvelope * thick + pelicanPouch) * tipCloseScale
    );

    const domePow =
      style === 'duck' ? 0.24 : style === 'songbird' ? THREE.MathUtils.lerp(0.65, 0.35, u) : 0.55;
    const flatExp = THREE.MathUtils.lerp(0.95, 0.42, joinFlatness);

    // Shift ring slightly so flat join face sits right along spineY (zero overlap when beakOpen=0)
    const joinOffset = isUpper
      ? upperCrownH * (0.04 + 0.30 * (1 - joinFlatness))
      : -lowerChinH * (0.04 + 0.30 * (1 - joinFlatness));

    for (let iv = 0; iv <= ringSegs; iv++) {
      const v = iv / ringSegs;
      const theta = v * Math.PI * 2;
      const c = Math.cos(theta);
      const s = Math.sin(theta);

      const lx = c * halfW;
      let lyLocal = 0;

      if (isUpper) {
        if (s >= 0) {
          // Top culmen dome (thickens UPWARD)
          const arch = s * (0.48 + 0.52 * Math.pow(s, domePow));
          lyLocal = arch * upperCrownH;
        } else {
          // Underside mating surface (flattens cleanly when joinFlatness -> 1)
          const absS = -s;
          const underDepth = upperCrownH * (0.04 + 0.30 * (1 - joinFlatness));
          lyLocal = -Math.pow(absS, flatExp) * underDepth;
        }
      } else {
        if (s >= 0) {
          // Topside mating surface of lower mandible (flattens cleanly when joinFlatness -> 1)
          const topDepth = lowerChinH * (0.04 + 0.30 * (1 - joinFlatness));
          lyLocal = Math.pow(s, flatExp) * topDepth;
        } else {
          // Bottom outer chin (flatter, smaller, less bulbous than upper dome)
          const absS = -s;
          const chinPow = style === 'pelican' ? 0.45 : 0.18;
          const chinCurve = absS * (0.68 + 0.32 * Math.pow(absS, chinPow));
          lyLocal = -chinCurve * lowerChinH;
        }
      }

      // Shift by joinOffset so at joinFlatness=1 the flat mating edge rests right at spineY
      const lyUnrotated = lyLocal + joinOffset * (1 - joinFlatness * 0.15);
      // Slight bevel curve for rounded hook overhang lip when tip extends past lower beak
      const tipDropExtra = isHookOverhang && u > lowerLenRatio ? 0 : 0;
      const wy = spineY + tipDropExtra + lyUnrotated * cosTilt;
      const wz = z - lyUnrotated * sinTilt;

      positions.push(lx, wy, wz);
      uvs.push(v, u);
    }
  }

  // Root cap center vertex
  const rootVertIdx = positions.length / 3;
  positions.push(rootCenter.x, rootCenter.y, rootCenter.z);
  uvs.push(0.5, 0);

  // Tip cap center vertex
  const tipZ = mandibleLen + Math.max(0.002, L * 0.025);
  const tipSpineY = evalSpineY(mandibleLen / Math.max(0.005, L));
  const tipVertIdx = positions.length / 3;
  positions.push(0, tipSpineY, tipZ);
  uvs.push(0.5, 1);

  for (let iu = 0; iu < lengthSegs; iu++) {
    for (let iv = 0; iv < ringSegs; iv++) {
      const a = iu * stride + iv;
      const b = (iu + 1) * stride + iv;
      const c = iu * stride + (iv + 1);
      const d = (iu + 1) * stride + (iv + 1);
      indices.push(a, c, d, a, d, b);
    }
  }

  // Seal root cap (-Z outward)
  for (let iv = 0; iv < ringSegs; iv++) {
    indices.push(rootVertIdx, iv + 1, iv);
  }
  // Seal tip cap (+Z outward)
  const lastRingStart = lengthSegs * stride;
  for (let iv = 0; iv < ringSegs; iv++) {
    indices.push(lastRingStart + iv, lastRingStart + iv + 1, tipVertIdx);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}


export function buildBeakGroup(ext: ResolvedCharacterExtras): THREE.Group {
  const g = new THREE.Group();
  g.name = 'CharBeak';
  const matTop = new THREE.MeshStandardMaterial({
    color: ext.beakColor,
    roughness: 0.34,
    metalness: 0.04,
  });
  const matBot = new THREE.MeshStandardMaterial({
    color: ext.beakLowerColor,
    roughness: 0.4,
    metalness: 0.02,
  });

  const L = ext.beakLength;
  const W = ext.beakWidth * 0.5;
  const H = ext.beakHeight * 0.5;
  const hook = ext.beakHook;
  const rootThick = THREE.MathUtils.clamp(ext.beakRootThickness, 0.35, 2.2);
  const midThick = THREE.MathUtils.clamp(ext.beakMidThickness, 0.35, 2.2);
  const tipThick = THREE.MathUtils.clamp(ext.beakTipThickness, 0.35, 2.2);
  const joinFlatness = THREE.MathUtils.clamp(ext.beakJoinFlatness, 0, 1);
  const openFrac = THREE.MathUtils.clamp(ext.beakOpen, 0, 1);
  const style = ext.beakStyle;

  // Base angle pivot rotates the entire beak assembly up/down around the root attachment hinge
  const anglePivot = new THREE.Group();
  anglePivot.name = 'CharBeakAnglePivot';
  anglePivot.rotation.x = -THREE.MathUtils.degToRad(
    THREE.MathUtils.clamp(ext.beakPitchDeg, -45, 45)
  );

  // Pivot mounts anchored cleanly at the mouth base hinge (z = 0, y = 0)
  const upperPivot = new THREE.Group();
  upperPivot.name = 'CharBeakUpperPivot';
  const lowerPivot = new THREE.Group();
  lowerPivot.name = 'CharBeakLowerPivot';

  if (ext.beakOpenAtBase) {
    // True base-of-mouth hinge rotation: lower jaw swings open around the mouth corners
    upperPivot.rotation.x = -openFrac * 0.16;
    lowerPivot.rotation.x = openFrac * 0.72;
  } else {
    // Symmetric vertical parting separation
    upperPivot.position.y = openFrac * H * 0.28;
    upperPivot.rotation.x = -openFrac * 0.12;
    lowerPivot.position.y = -openFrac * H * 0.42;
    lowerPivot.rotation.x = openFrac * 0.22;
  }

  const upperGeo = createLoftedMandibleGeometry({
    isUpper: true,
    style,
    L,
    W,
    H,
    hook,
    rootThick,
    midThick,
    tipThick,
    joinFlatness,
  });
  const upperMesh = new THREE.Mesh(upperGeo, matTop);
  upperMesh.castShadow = true;
  upperMesh.receiveShadow = true;
  upperPivot.add(upperMesh);

  // Subtle carved nostril dots near the upper root culmen (bird_side reference)
  if (style === 'songbird' || style === 'owl' || style === 'eagleHawk' || style === 'storkCrane') {
    const nostrilMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(ext.beakColor).multiplyScalar(0.32),
      roughness: 0.7,
    });
    const nu = 0.2;
    const nThick = evalBeakThickness(nu, rootThick, midThick, tipThick);
    const nFlare = 1 + (nThick - 1) * 0.16;
    const nWidthRatio =
      style === 'storkCrane'
        ? 1 - 0.92 * nu
        : style === 'songbird'
          ? Math.pow(1 - Math.pow(nu, 1.32) * 0.92, 0.86)
          : Math.pow(1 - nu * 0.92, 0.88);
    const nHalfW = W * nWidthRatio * nFlare;
    const nHeightEnv = Math.max(0.11, 1 - Math.pow(nu, 1.42) * 0.84);
    const nArchLift = hook > 0 ? (0.14 * H + hook * L * 0.09) * Math.sin(Math.PI * Math.pow(nu, 0.72)) : 0;
    const nCrownH = H * nHeightEnv * nThick + nArchLift * (0.55 + 0.45 * nThick);
    const nJoinOff = nCrownH * (0.04 + 0.30 * (1 - joinFlatness)) * (1 - joinFlatness * 0.15);
    const nostZ = L * nu;
    const nostSpineY =
      (style === 'songbird' ? -0.055 * H * Math.sin(Math.PI * Math.min(1, nu * 1.15)) : 0) -
      hook * L * (0.24 * nu + 0.38 * nu * nu);
    const nc = 0.44;
    const ns = Math.sqrt(1 - nc * nc);
    const nDomePow = style === 'songbird' ? THREE.MathUtils.lerp(0.65, 0.35, nu) : 0.55;
    const nArch = ns * (0.48 + 0.52 * Math.pow(ns, nDomePow));
    const nostR = Math.max(0.0018, Math.min(W, H) * 0.062);
    const nostY = nostSpineY + nArch * nCrownH * 0.92 + nJoinOff;
    const nostX = nHalfW * nc;
    ([-1, 1] as const).forEach((side) => {
      const nd = new THREE.Mesh(new THREE.SphereGeometry(nostR, 8, 6), nostrilMat);
      nd.scale.set(0.7, 0.9, 1.25);
      nd.position.set(side * nostX, nostY, nostZ);
      upperPivot.add(nd);
    });
  }

  const lowerGeo = createLoftedMandibleGeometry({
    isUpper: false,
    style,
    L,
    W,
    H,
    hook,
    rootThick,
    midThick,
    tipThick,
    joinFlatness,
  });
  const lowerMesh = new THREE.Mesh(lowerGeo, matBot);
  lowerMesh.castShadow = true;
  lowerMesh.receiveShadow = true;
  lowerPivot.add(lowerMesh);

  // Open Mouth Cavity & Cute Plump Pink Tongue when beak opens
  if (openFrac > 0.03) {
    const cavHClamp = Math.min(rootThick, 1.0);
    const cavityMat = new THREE.MeshBasicMaterial({ color: '#380810' });
    const cavityGeo = new THREE.SphereGeometry(1, 20, 14);
    cavityGeo.scale(W * 0.62, H * cavHClamp * (0.18 + openFrac * 0.28), L * 0.3);
    const cavity = new THREE.Mesh(cavityGeo, cavityMat);
    cavity.position.set(0, -openFrac * H * 0.16, L * 0.11);
    anglePivot.add(cavity);

    const tongueMat = new THREE.MeshStandardMaterial({
      color: '#F472B6',
      roughness: 0.42,
      metalness: 0.02,
    });
    const tongueGroup = new THREE.Group();
    tongueGroup.position.set(0, -H * 0.08, L * 0.24);
    ([-1, 1] as const).forEach((side) => {
      const lobeGeo = new THREE.SphereGeometry(1, 14, 12);
      lobeGeo.scale(W * 0.22, H * 0.12, L * 0.18);
      const lobe = new THREE.Mesh(lobeGeo, tongueMat);
      lobe.position.set(side * W * 0.11, 0, 0);
      lobe.rotation.y = -side * 0.14;
      tongueGroup.add(lobe);
    });
    const tongueTipGeo = new THREE.SphereGeometry(1, 14, 10);
    tongueTipGeo.scale(W * 0.26, H * 0.11, L * 0.18);
    const tongueTip = new THREE.Mesh(tongueTipGeo, tongueMat);
    tongueTip.position.set(0, -H * 0.02, L * 0.07);
    tongueGroup.add(tongueTip);
    lowerPivot.add(tongueGroup);
  }

  anglePivot.add(upperPivot, lowerPivot);
  g.add(anglePivot);
  return g;
}


export function buildNoseGroup(ext: ResolvedCharacterExtras): THREE.Group {
  const g = new THREE.Group();
  g.name = 'CharNose';
  const mat = new THREE.MeshStandardMaterial({
    color: ext.noseColor,
    roughness: ext.detailMaterials.nose.roughness,
    metalness: ext.detailMaterials.nose.metalness,
  });
  applyDetailMaterialSpec(mat, ext.detailMaterials.nose, 'organic', 0.0028);

  const s = ext.noseSize;
  const sx = ext.noseScaleX;
  const sy = ext.noseScaleY;
  const sz = ext.noseScaleZ;

  if (ext.noseStyle === 'triangleAnimal') {
    // Rounded cartoon animal triangle nose shield
    const shape = new THREE.Shape();
    shape.moveTo(0, -0.78);
    shape.quadraticCurveTo(0.85, -0.45, 0.98, 0.32);
    shape.quadraticCurveTo(1.02, 0.72, 0.48, 0.78);
    shape.quadraticCurveTo(0, 0.84, -0.48, 0.78);
    shape.quadraticCurveTo(-1.02, 0.72, -0.98, 0.32);
    shape.quadraticCurveTo(-0.85, -0.45, 0, -0.78);

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.55,
      bevelEnabled: true,
      bevelThickness: 0.32,
      bevelSize: 0.22,
      bevelSegments: 5,
      curveSegments: 14,
    });
    geo.center();
    const m = new THREE.Mesh(geo, mat);
    m.scale.set(s * sx * 0.92, s * sy * 0.85, s * sz * 0.88);
    m.castShadow = false;
    g.add(m);
  } else if (ext.noseStyle === 'longHuman') {
    // Angled nasal bridge + soft bulb tip + subtle wing nostrils
    const bridgeGeo = new THREE.CapsuleGeometry(0.42, 1.15, 6, 12);
    const bridge = new THREE.Mesh(bridgeGeo, mat);
    bridge.rotation.x = -0.55;
    bridge.scale.set(s * sx * 0.82, s * sy * 0.95, s * sz * 0.95);
    bridge.position.set(0, s * sy * 0.25, s * sz * 0.25);
    bridge.castShadow = false;
    g.add(bridge);

    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.56, 16, 12), mat);
    tip.scale.set(s * sx * 0.95, s * sy * 0.82, s * sz * 0.92);
    tip.position.set(0, -s * sy * 0.18, s * sz * 0.62);
    g.add(tip);
  } else if (ext.noseStyle === 'wideSnoutNose') {
    const pad = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), mat);
    pad.scale.set(s * sx * 1.45, s * sy * 0.78, s * sz * 0.82);
    pad.castShadow = false;
    g.add(pad);

    const pitMat = new THREE.MeshBasicMaterial({ color: '#09090B' });
    ([-1, 1] as const).forEach((side) => {
      const nPit = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), pitMat);
      nPit.scale.set(s * sx * 0.85, s * sy * 0.65, s * sz * 0.45);
      nPit.position.set(side * s * sx * 0.62, s * sy * 0.04, s * sz * 0.72);
      g.add(nPit);
    });
  } else {
    // buttonSphere | oval | flatButton | bulbous
    const flatMult = ext.noseStyle === 'flatButton' ? 0.38 : 1.0;
    const bulbMult = ext.noseStyle === 'bulbous' ? 1.25 : 1.0;
    const ovalMultY = ext.noseStyle === 'oval' ? 0.72 : 1.0;
    const ovalMultX = ext.noseStyle === 'oval' ? 1.26 : 1.0;
    const sph = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), mat);
    sph.scale.set(
      s * sx * bulbMult * ovalMultX,
      s * sy * bulbMult * ovalMultY,
      s * sz * bulbMult * flatMult
    );
    sph.castShadow = false;
    g.add(sph);
  }

  return g;
}


export function buildOpenMouthGroup(
  ext: ResolvedCharacterExtras,
  ms: number,
  hasMuzzle: boolean
): THREE.Group {
  const g = new THREE.Group();
  g.name = 'CharOpenMouth';

  const leftM = ext.mouthSideConfig.left;
  const rightM = ext.mouthSideConfig.right;
  const activeCount = (leftM.enabled ? 1 : 0) + (rightM.enabled ? 1 : 0);
  const avgSize =
    activeCount === 2
      ? (leftM.size + rightM.size) * 0.5
      : leftM.enabled
        ? leftM.size
        : rightM.size;
  const avgWidthScale =
    activeCount === 2
      ? (leftM.widthScale + rightM.widthScale) * 0.5
      : leftM.enabled
        ? leftM.widthScale
        : rightM.widthScale;
  const avgOpenAmount =
    activeCount === 2
      ? (leftM.openAmount + rightM.openAmount) * 0.5
      : leftM.enabled
        ? leftM.openAmount
        : rightM.openAmount;
  const avgOffsetY =
    activeCount === 2
      ? (leftM.offsetY + rightM.offsetY) * 0.5
      : leftM.enabled
        ? leftM.offsetY
        : rightM.offsetY;
  const avgOffsetZ =
    activeCount === 2
      ? (leftM.offsetZ + rightM.offsetZ) * 0.5
      : leftM.enabled
        ? leftM.offsetZ
        : rightM.offsetZ;
  const effMs = Math.max(0.2, avgSize || ms);
  const w = 0.048 * effMs * avgWidthScale;
  const h = 0.042 * effMs * avgOpenAmount;

  const isSurprised = ext.mouthStyle === 'openSurprised';
  const isWorried = ext.mouthStyle === 'openWorried';
  const isGrin = ext.mouthStyle === 'openGrin';
  const recessed = ext.mouthRecessEnabled;

  // Depth layers relative to skin surface: recessed sits inside carved pocket, smooth hugs skin directly
  const zBack = recessed ? -0.0055 : 0.0003;
  const zTongue = recessed ? -0.0036 : 0.0012;
  const zTeeth = recessed ? -0.0022 : 0.0020;
  const zRimFront = recessed ? 0.0014 : 0.0025;
  const zRimBack = recessed ? -0.0062 : -0.0026;
  const wrapStrength = hasMuzzle ? 2.75 : 1.35;

  const leftScaleX = (leftM.size * leftM.widthScale) / Math.max(0.05, effMs * avgWidthScale);
  const rightScaleX = (rightM.size * rightM.widthScale) / Math.max(0.05, effMs * avgWidthScale);
  const leftScaleY = (leftM.size * leftM.openAmount) / Math.max(0.05, effMs * avgOpenAmount);
  const rightScaleY = (rightM.size * rightM.openAmount) / Math.max(0.05, effMs * avgOpenAmount);
  const needsAsymDeform =
    !leftM.enabled ||
    !rightM.enabled ||
    Math.abs(leftScaleX - 1) > 1e-3 ||
    Math.abs(rightScaleX - 1) > 1e-3 ||
    Math.abs(leftScaleY - 1) > 1e-3 ||
    Math.abs(rightScaleY - 1) > 1e-3 ||
    Math.abs(leftM.offsetY - rightM.offsetY) > 1e-4 ||
    Math.abs(leftM.offsetZ - rightM.offsetZ) > 1e-4 ||
    Math.abs(leftM.tiltDeg - rightM.tiltDeg) > 0.1;

  const applySnoutWrap = (geo: THREE.BufferGeometry, baseOffsetZ = 0) => {
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const blendSpan = Math.max(0.014, w * 0.45);
    for (let i = 0; i < pos.count; i++) {
      let vx = pos.getX(i);
      let vy = pos.getY(i);
      let vz = pos.getZ(i);
      if (needsAsymDeform) {
        if (!leftM.enabled && vx > 0) vx = 0;
        if (!rightM.enabled && vx < 0) vx = 0;
        const sideBlend = THREE.MathUtils.smoothstep(vx, -blendSpan, blendSpan);
        const sx = vx >= 0 ? leftScaleX : rightScaleX;
        const sy = THREE.MathUtils.lerp(rightScaleY, leftScaleY, sideBlend);
        const dy = THREE.MathUtils.lerp(rightM.offsetY - avgOffsetY, leftM.offsetY - avgOffsetY, sideBlend);
        const dz = THREE.MathUtils.lerp(rightM.offsetZ - avgOffsetZ, leftM.offsetZ - avgOffsetZ, sideBlend);
        const asymTilt = THREE.MathUtils.lerp(rightM.tiltDeg - leftM.tiltDeg, leftM.tiltDeg - rightM.tiltDeg, sideBlend) * 0.5;
        vx *= sx;
        vy = vy * sy + dy + (vx / Math.max(0.02, w)) * Math.sin(THREE.MathUtils.degToRad(asymTilt)) * 0.014;
        vz += dz;
        pos.setX(i, vx);
        pos.setY(i, vy);
      }
      const wrap = -Math.min(0.014, vx * vx * wrapStrength + vy * vy * wrapStrength * 0.72);
      pos.setZ(i, vz + baseOffsetZ + wrap);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  };

  // Outline shape in XY centered around (0, 0)
  const mouthShape = new THREE.Shape();
  if (isSurprised) {
    const steps = 28;
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const x = Math.cos(a) * w * 0.68;
      const y = Math.sin(a) * h * 0.96;
      if (i === 0) mouthShape.moveTo(x, y);
      else mouthShape.lineTo(x, y);
    }
  } else if (isWorried) {
    const steps = 28;
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const x = Math.cos(a) * w * 0.92;
      const y = Math.sin(a) * h * 0.68 - Math.cos(a * 2) * h * 0.14;
      if (i === 0) mouthShape.moveTo(x, y);
      else mouthShape.lineTo(x, y);
    }
  } else {
    const archY = isGrin ? h * 0.18 : h * 0.06;
    mouthShape.moveTo(-w, h * 0.36);
    mouthShape.quadraticCurveTo(0, archY, w, h * 0.36);
    mouthShape.bezierCurveTo(w * 1.02, -h * 0.92, -w * 1.02, -h * 0.92, -w, h * 0.36);
  }

  // Deep matte-black inner mouth backwall
  const cavityMat = new THREE.MeshBasicMaterial({ color: '#14090D' });
  const cavityGeo = new THREE.ShapeGeometry(mouthShape, 20);
  applySnoutWrap(cavityGeo, zBack);
  g.add(new THREE.Mesh(cavityGeo, cavityMat));

  // Sleek tapered dark inner rim connecting outer contour into muzzle curve without sticking out
  const rimPoints = mouthShape.getPoints(32);
  const wallVerts: number[] = [];
  const wallIndices: number[] = [];
  for (let i = 0; i < rimPoints.length; i++) {
    const pt = rimPoints[i];
    wallVerts.push(pt.x * 1.03, pt.y * 1.03, zRimFront);
    wallVerts.push(pt.x * 1.08, pt.y * 1.08, zRimBack);
  }
  for (let i = 0; i < rimPoints.length - 1; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = (i + 1) * 2;
    const d = c + 1;
    wallIndices.push(a, b, c, b, d, c);
  }
  const wallGeo = new THREE.BufferGeometry();
  wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wallVerts, 3));
  wallGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((wallVerts.length / 3) * 2), 2));
  wallGeo.setIndex(wallIndices);
  applySnoutWrap(wallGeo, 0);
  const rimMat = new THREE.MeshStandardMaterial({
    color: '#1A0D12',
    roughness: 0.72,
    side: THREE.DoubleSide,
  });
  g.add(new THREE.Mesh(wallGeo, rimMat));

  // Mid-pink flat cartoon tongue hugging the lower half of the black mouth shape (sits BEHIND teeth!)
  if (ext.mouthTongueEnabled) {
    const tShape = new THREE.Shape();
    const tw = w * (isSurprised ? 0.54 : 0.72);
    const th = h * (isSurprised ? 0.62 : 0.68);
    const tBot = isSurprised ? -h * 0.92 : -h * 0.56;
    const tTop = tBot + th;
    tShape.moveTo(-tw, tBot + th * 0.25);
    tShape.quadraticCurveTo(-tw * 0.45, tTop, 0, tTop - th * 0.12);
    tShape.quadraticCurveTo(tw * 0.45, tTop, tw, tBot + th * 0.25);
    tShape.quadraticCurveTo(0, tBot - th * 0.16, -tw, tBot + th * 0.25);

    const tMat = new THREE.MeshBasicMaterial({ color: ext.mouthTongueColor });
    const tongueGeo = new THREE.ShapeGeometry(tShape, 16);
    applySnoutWrap(tongueGeo, zTongue);
    g.add(new THREE.Mesh(tongueGeo, tMat));
  }

  // Teeth (slight crisp depth, wrapped with mouth curvature, in front of tongue inside the opening)
  const teethMat = new THREE.MeshStandardMaterial({
    color: '#F8FAFC',
    roughness: 0.22,
    metalness: 0.02,
  });

  if (ext.mouthTeethStyle === 'strips' || ext.mouthTeethStyle === 'stripsAndCanine') {
    const uStrip = new THREE.Shape();
    const uw = w * (isSurprised ? 0.46 : 0.82);
    const uTopY = isSurprised ? h * 0.78 : h * 0.22;
    const uArch = isSurprised ? h * 0.82 : isGrin ? h * 0.14 : h * 0.04;
    const uThick = Math.max(0.004, h * 0.28);
    uStrip.moveTo(-uw, uTopY);
    uStrip.quadraticCurveTo(0, uArch, uw, uTopY);
    uStrip.lineTo(uw * 0.92, uTopY - uThick);
    uStrip.quadraticCurveTo(0, uArch - uThick, -uw * 0.92, uTopY - uThick);
    uStrip.closePath();

    const uGeo = new THREE.ExtrudeGeometry(uStrip, {
      depth: 0.0028,
      bevelEnabled: true,
      bevelThickness: 0.0007,
      bevelSize: 0.0007,
      bevelSegments: 2,
    });
    applySnoutWrap(uGeo, zTeeth);
    g.add(new THREE.Mesh(uGeo, teethMat));

    if (!isSurprised) {
      const lStrip = new THREE.Shape();
      const lw = w * 0.64;
      const lBotY = -h * 0.5;
      const lThick = Math.max(0.0035, h * 0.22);
      lStrip.moveTo(-lw, lBotY + lThick);
      lStrip.quadraticCurveTo(0, lBotY + lThick * 0.25, lw, lBotY + lThick);
      lStrip.lineTo(lw * 0.88, lBotY);
      lStrip.quadraticCurveTo(0, lBotY - lThick * 0.55, -lw * 0.88, lBotY);
      lStrip.closePath();

      const lGeo = new THREE.ExtrudeGeometry(lStrip, {
        depth: 0.0026,
        bevelEnabled: true,
        bevelThickness: 0.0006,
        bevelSize: 0.0006,
        bevelSegments: 2,
      });
      applySnoutWrap(lGeo, zTeeth);
      g.add(new THREE.Mesh(lGeo, teethMat));
    }
  }

  if (ext.mouthTeethStyle === 'canine' || ext.mouthTeethStyle === 'stripsAndCanine') {
    const fangTopY = isSurprised ? h * 0.62 : h * 0.2;
    const fangX = w * (isSurprised ? 0.34 : 0.54);
    const fangH = Math.max(0.008, h * 0.38);
    const fangR = Math.max(0.004, w * 0.14);
    ([-1, 1] as const).forEach((side) => {
      const fGeo = new THREE.ConeGeometry(fangR, fangH, 10);
      fGeo.rotateX(Math.PI);
      fGeo.scale(0.95, 1, 0.45);
      fGeo.translate(side * fangX, fangTopY - fangH * 0.42, zTeeth + 0.0012);
      applySnoutWrap(fGeo, 0);
      g.add(new THREE.Mesh(fGeo, teethMat));
    });
  }

  if (ext.mouthTeethStyle === 'buck') {
    const bLen = Math.max(0.006, h * 0.52 * ext.buckTeethSize);
    const topHalf = w * 0.18 * ext.buckTeethTopWidth;
    const botHalf = w * 0.18 * ext.buckTeethBottomWidth;
    const centerGap = Math.max(0.0012, w * 0.025);
    const topY = isSurprised ? h * 0.72 : h * 0.22;

    ([-1, 1] as const).forEach((side) => {
      const cx = side * (centerGap + Math.max(topHalf, botHalf) * 0.92);
      const tShape = new THREE.Shape();
      tShape.moveTo(-topHalf, 0);
      tShape.lineTo(topHalf, 0);
      tShape.lineTo(botHalf, -bLen * 0.85);
      tShape.quadraticCurveTo(botHalf * 0.55, -bLen, 0, -bLen);
      tShape.quadraticCurveTo(-botHalf * 0.55, -bLen, -botHalf, -bLen * 0.85);
      tShape.closePath();

      const tGeo = new THREE.ExtrudeGeometry(tShape, {
        depth: 0.003,
        bevelEnabled: true,
        bevelThickness: 0.0008,
        bevelSize: 0.0007,
        bevelSegments: 2,
      });
      tGeo.translate(cx, topY, zTeeth);
      applySnoutWrap(tGeo, 0);
      g.add(new THREE.Mesh(tGeo, teethMat));
    });
  }

  return g;
}

export interface SculptedNostrilOptions {
  /** Include standalone NostrilPit mesh (disable when cavity is already carved into Marching Cubes body) */
  includePit?: boolean;
  /** Optional local muzzle SDF surface height offset (localX, localY) -> deltaZ */
  sampleSurfaceOffset?: (localX: number, localY: number) => number;
  /** Optional body material roughness/metalness so donut rim blends seamlessly with muzzle skin */
  roughness?: number;
  metalness?: number;
}

/**
 * Builds a high-resolution, surface-hugging nostril with:
 * - Sculpted Half-Embedded Donut Lip (NostrilRim): curved bevelled collar rising from embedded skin into a plump donut crest and wrapping cleanly down into the pit throat.
 * - Independent Border Width & Thickness controls, Edge Softness, and Master Rim Puff.
 * - Dark Recess Pit (NostrilPit) with adjustable nostrilColor and smooth depth shading.
 */
export function buildSculptedMuzzleNostrilGroup(
  ext: ResolvedCharacterExtras,
  side: -1 | 1,
  skinColor: string,
  options: SculptedNostrilOptions = {}
): THREE.Group {
  const g = new THREE.Group();
  g.name = `CharSculptedNostril_${side > 0 ? 'L' : 'R'}`;

  const includePit = options.includePit ?? true;
  const sampleSurfaceOffset = options.sampleSurfaceOffset;

  const ns = Math.max(0.2, ext.nostrilSize);
  const sx = Math.max(0.2, ext.nostrilScaleX);
  const sy = Math.max(0.2, ext.nostrilScaleY);

  const baseRx =
    ext.nostrilStyle === 'slit'
      ? 0.0042
      : ext.nostrilStyle === 'teardrop'
        ? 0.0072
        : ext.nostrilStyle === 'oval'
          ? 0.0062
          : 0.0082;
  const baseRy =
    ext.nostrilStyle === 'slit'
      ? 0.0125
      : ext.nostrilStyle === 'teardrop'
        ? 0.0112
        : ext.nostrilStyle === 'oval'
          ? 0.0092
          : 0.0082;

  const rx = baseRx * sx * ns;
  const ry = baseRy * sy * ns;
  const rMean = (rx + ry) * 0.5;

  const depthNorm = THREE.MathUtils.clamp(ext.nostrilDepth, 0, 1);
  const edgeSoftness = THREE.MathUtils.clamp(ext.nostrilEdgeSoftness, 0, 1);
  const rimPuff = THREE.MathUtils.clamp(ext.nostrilRimPuff, 0, 1.5);
  const rimWidthMult = THREE.MathUtils.clamp(ext.nostrilRimWidth ?? 1.0, 0.3, 2.2);
  const rimThickMult = THREE.MathUtils.clamp(ext.nostrilRimThickness ?? 1.0, 0.2, 2.2);

  // Recess depth into the snout cavity (along negative Z)
  const recessDepth = (0.003 + 0.024 * depthNorm) * ns;

  // 1. Optional Standalone Inner Recess Pit Geometry (sinks into -Z)
  if (includePit) {
    const pitSegments = 32;
    const pitRings = 8;
    const pitPositions: number[] = [];
    const pitNormals: number[] = [];
    const pitColors: number[] = [];
    const pitIndices: number[] = [];

    const holeCol = new THREE.Color(ext.nostrilColor || '#1E1112');
    const pitColTmp = new THREE.Color();

    for (let ring = 0; ring <= pitRings; ring++) {
      const t = ring / pitRings; // 0 at aperture, 1 at cavity base
      const z = -recessDepth * (t * 0.25 + t * t * 0.75);
      const radFactor = ring === pitRings ? 0 : Math.sqrt(Math.max(0, 1 - Math.pow(t, 2.2)));
      const shade = THREE.MathUtils.lerp(1.0, 0.40, Math.pow(t, 0.85));
      pitColTmp.copy(holeCol).multiplyScalar(shade);

      for (let seg = 0; seg <= pitSegments; seg++) {
        const angle = (seg / pitSegments) * Math.PI * 2;
        const cosA = Math.cos(angle);
        const sinA = Math.sin(angle);

        let shapeX = cosA;
        if (ext.nostrilStyle === 'teardrop') {
          shapeX *= 1.0 - 0.22 * sinA;
        }

        const px = rx * radFactor * shapeX;
        const py = ry * radFactor * sinA;
        const pz = z + (sampleSurfaceOffset ? sampleSurfaceOffset(px, py) : 0);

        pitPositions.push(px, py, pz);
        pitColors.push(pitColTmp.r, pitColTmp.g, pitColTmp.b);

        const nx = -px / Math.max(0.0001, rx);
        const ny = -py / Math.max(0.0001, ry);
        const nz = 0.55 + 0.45 * (1 - t);
        const len = Math.hypot(nx, ny, nz) || 1;
        pitNormals.push(nx / len, ny / len, nz / len);
      }
    }

    for (let ring = 0; ring < pitRings; ring++) {
      for (let seg = 0; seg < pitSegments; seg++) {
        const i0 = ring * (pitSegments + 1) + seg;
        const i1 = i0 + 1;
        const i2 = (ring + 1) * (pitSegments + 1) + seg;
        const i3 = i2 + 1;
        pitIndices.push(i0, i1, i2);
        pitIndices.push(i1, i3, i2);
      }
    }

    const pitGeo = new THREE.BufferGeometry();
    pitGeo.setAttribute('position', new THREE.Float32BufferAttribute(pitPositions, 3));
    pitGeo.setAttribute('normal', new THREE.Float32BufferAttribute(pitNormals, 3));
    pitGeo.setAttribute('color', new THREE.Float32BufferAttribute(pitColors, 3));
    pitGeo.setIndex(pitIndices);

    const pitMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      vertexColors: true,
      roughness: 0.90,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    const pitMesh = new THREE.Mesh(pitGeo, pitMat);
    pitMesh.name = 'NostrilPit';

    if (ext.nostrilStyle === 'teardrop') {
      pitMesh.rotation.z = side * 0.22;
    }
    g.add(pitMesh);
  }

  // 2. Sculpted Half-Embedded Donut Lip (NostrilRim)
  const hasRim = rimPuff > 0.01;
  const hasSoftBevel = !hasRim && edgeSoftness > 0.05;

  if (hasRim || hasSoftBevel) {
    const rimRadialSegs = 36;
    const rimProfileRings = 16;
    const rimPositions: number[] = [];
    const rimColors: number[] = [];
    const rimIndices: number[] = [];

    const tubeW = hasRim
      ? rMean * (0.22 + 0.34 * rimPuff) * rimWidthMult
      : rMean * 0.14 * edgeSoftness * rimWidthMult;
    const crestH = hasRim
      ? (0.0022 + 0.0052 * rimPuff) * ns * rimThickMult
      : 0.0007 * ns * rimThickMult;
    const outerEmbedZ = -Math.max(0.0038, crestH * 0.72);
    const innerThroatZ = -Math.max(0.0075, Math.min(recessDepth * 0.68, 0.0135 * ns));

    const skinCol = new THREE.Color(skinColor || '#E8AE87');
    const darkThroatCol = new THREE.Color(ext.nostrilColor || '#1E1112').multiplyScalar(0.65);
    const vertCol = new THREE.Color();

    for (let pIdx = 0; pIdx <= rimProfileRings; pIdx++) {
      const u = pIdx / rimProfileRings; // 0 = outer skin-embedded base -> crest -> inner pit throat (1)
      let radOffset: number;
      let zBase: number;
      let throatMix = 0;

      if (u <= 0.76) {
        // Half-embedded torus arc rising smoothly from inside muzzle skin, rounding over the crest, and curling inward
        const a = u / 0.76;
        const phi = THREE.MathUtils.lerp(-0.28 * Math.PI, 0.92 * Math.PI, a);
        const outerFilletFlare =
          a < 0.28 ? tubeW * 0.18 * Math.pow(1 - a / 0.28, 1.45) * (0.45 + 0.55 * edgeSoftness) : 0;
        radOffset = tubeW * (0.38 + 0.62 * Math.cos(phi)) + outerFilletFlare;
        zBase = crestH * Math.sin(phi);
        if (phi < 0) {
          const underT = Math.min(1, -phi / (0.28 * Math.PI));
          zBase += outerEmbedZ * 0.42 * Math.pow(underT, 1.35);
        }
      } else {
        // Inner bevel wall wrapping smoothly down into the dark nostril recess throat
        const b = (u - 0.76) / 0.24;
        const curveB = THREE.MathUtils.lerp(b, Math.sin(b * (Math.PI * 0.5)), 0.3 + 0.7 * edgeSoftness);
        const startRad = tubeW * (0.38 + 0.62 * Math.cos(0.92 * Math.PI));
        const endRad = -tubeW * 0.16 - rMean * 0.08;
        radOffset = THREE.MathUtils.lerp(startRad, endRad, curveB);
        zBase = THREE.MathUtils.lerp(crestH * Math.sin(0.92 * Math.PI), innerThroatZ, b);
        throatMix = Math.pow(THREE.MathUtils.smoothstep(b, 0.2, 1.0), 1.15) * 0.85;
      }

      vertCol.copy(skinCol).lerp(darkThroatCol, throatMix);

      for (let seg = 0; seg <= rimRadialSegs; seg++) {
        const angle = (seg / rimRadialSegs) * Math.PI * 2;
        const cosA = Math.cos(angle);
        const sinA = Math.sin(angle);

        let shapeX = cosA;
        if (ext.nostrilStyle === 'teardrop') {
          shapeX *= 1.0 - 0.22 * sinA;
        }

        const baseR = Math.hypot(rx * shapeX, ry * sinA);
        const rCurrent = Math.max(0.0005, baseR + radOffset);
        const scaleFac = rCurrent / Math.max(0.0001, baseR);

        const px = rx * shapeX * scaleFac;
        const py = ry * sinA * scaleFac;
        const pz = zBase + (sampleSurfaceOffset ? sampleSurfaceOffset(px, py) : 0);

        rimPositions.push(px, py, pz);
        rimColors.push(vertCol.r, vertCol.g, vertCol.b);
      }
    }

    // Outward-facing CCW triangle winding: (i0, i1, i2) + (i1, i3, i2)
    for (let r = 0; r < rimProfileRings; r++) {
      for (let seg = 0; seg < rimRadialSegs; seg++) {
        const i0 = r * (rimRadialSegs + 1) + seg;
        const i1 = i0 + 1;
        const i2 = (r + 1) * (rimRadialSegs + 1) + seg;
        const i3 = i2 + 1;
        rimIndices.push(i0, i1, i2);
        rimIndices.push(i1, i3, i2);
      }
    }

    const rimGeo = new THREE.BufferGeometry();
    rimGeo.setAttribute('position', new THREE.Float32BufferAttribute(rimPositions, 3));
    rimGeo.setAttribute('color', new THREE.Float32BufferAttribute(rimColors, 3));
    rimGeo.setIndex(rimIndices);
    rimGeo.computeVertexNormals();

    // Seamlessly stitch vertex normals along seg=0 and seg=rimRadialSegs seam
    const nAttr = rimGeo.getAttribute('normal') as THREE.BufferAttribute;
    for (let r = 0; r <= rimProfileRings; r++) {
      const iStart = r * (rimRadialSegs + 1);
      const iEnd = iStart + rimRadialSegs;
      const nx = (nAttr.getX(iStart) + nAttr.getX(iEnd)) * 0.5;
      const ny = (nAttr.getY(iStart) + nAttr.getY(iEnd)) * 0.5;
      const nz = (nAttr.getZ(iStart) + nAttr.getZ(iEnd)) * 0.5;
      const len = Math.hypot(nx, ny, nz) || 1;
      nAttr.setXYZ(iStart, nx / len, ny / len, nz / len);
      nAttr.setXYZ(iEnd, nx / len, ny / len, nz / len);
    }
    nAttr.needsUpdate = true;

    const rimMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      vertexColors: true,
      roughness: options.roughness ?? 0.62,
      metalness: options.metalness ?? 0.02,
    });
    const rimMesh = new THREE.Mesh(rimGeo, rimMat);
    rimMesh.name = 'NostrilRim';
    rimMesh.castShadow = true;
    rimMesh.receiveShadow = true;

    if (ext.nostrilStyle === 'teardrop') {
      rimMesh.rotation.z = side * 0.22;
    }
    g.add(rimMesh);
  }

  return g;
}




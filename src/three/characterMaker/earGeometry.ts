import * as THREE from 'three';
import type {
  CharacterEarStyle,
  CharacterMakerDoc,
  CharacterSurfaceCoatConfig,
} from '../../types/maker';
import { getEarPresetShapeDefaults } from './defaults';
import type { EarSidePlacement, ResolvedCharacterExtras, SculptedBladeEarStyle } from './types';

export interface EarShapeOptions {
  baseScale?: number;
  tipScale?: number;
  lengthScale?: number;
  pointiness?: number;
}

export function isSculptedBladeEarStyle(style: CharacterEarStyle): style is SculptedBladeEarStyle {
  return (
    style === 'human' ||
    style === 'squirrelRound' ||
    style === 'rabbitLong' ||
    style === 'rabbitFloppy' ||
    style === 'catFoxTriangle' ||
    style === 'animalPerk' ||
    style === 'horsePerked' ||
    style === 'dogFloppy' ||
    style === 'floppy' ||
    style === 'elfPointed' ||
    style === 'bat' ||
    style === 'fin'
  );
}

export function computeEarSidePlacement(
  style: CharacterEarStyle,
  side: -1 | 1,
  doc: CharacterMakerDoc,
  ext: ResolvedCharacterExtras,
  headCenterY: number,
  headTopY: number
): EarSidePlacement {
  const eScale = doc.earSize;
  const lenScale = ext.earLengthScale ?? 1.0;
  const headSideX = doc.head.midRadius * (doc.head.squashX ?? 1) * 0.88;
  const earBaseY = headCenterY + 0.014;
  const earBaseZ = doc.headForwardTilt - 0.012;
  const crownY = ext.headCrown.offsetY;
  const crownZ = ext.headCrown.offsetZ;
  const offX = ext.earOffsetX;
  const offY = ext.earOffsetY;
  const offZ = ext.earOffsetZ;

  if (style === 'rabbitLong') {
    const rootPt = new THREE.Vector3(
      side * (headSideX * 0.50 + offX),
      headTopY + doc.head.endRadius * 0.62 + crownY + offY,
      earBaseZ + crownZ + offZ
    );
    return {
      rootPt,
      socketPt: new THREE.Vector3(
        rootPt.x - side * 0.008 * eScale,
        rootPt.y - 0.014 * eScale,
        rootPt.z - 0.003
      ),
      socketRadii: [0.028 * eScale, 0.022 * eScale, 0.018 * eScale],
      earCenterOffset: new THREE.Vector3(
        side * 0.032 * eScale * lenScale,
        0.135 * eScale * lenScale,
        0.010 * eScale
      ),
      protectRadius: 0.072 * eScale,
    };
  }
  if (style === 'rabbitFloppy') {
    const rootPt = new THREE.Vector3(
      side * (headSideX * 0.86 + offX),
      earBaseY + 0.052 + offY,
      earBaseZ + offZ
    );
    return {
      rootPt,
      socketPt: new THREE.Vector3(
        rootPt.x - side * 0.014 * eScale,
        rootPt.y - 0.004 * eScale,
        rootPt.z
      ),
      socketRadii: [0.024 * eScale, 0.024 * eScale, 0.022 * eScale],
      earCenterOffset: new THREE.Vector3(
        side * 0.045 * eScale * lenScale,
        -0.075 * eScale * lenScale,
        0.020 * eScale
      ),
      protectRadius: 0.068 * eScale,
    };
  }
  if (style === 'squirrelRound') {
    const rootPt = new THREE.Vector3(
      side * (headSideX * 0.60 + offX),
      headTopY + doc.head.endRadius * 0.58 + crownY + offY,
      earBaseZ - 0.006 + crownZ + offZ
    );
    return {
      rootPt,
      socketPt: new THREE.Vector3(
        rootPt.x - side * 0.008 * eScale,
        rootPt.y - 0.014 * eScale,
        rootPt.z - 0.004
      ),
      socketRadii: [0.024 * eScale, 0.024 * eScale, 0.018 * eScale],
      earCenterOffset: new THREE.Vector3(
        side * 0.016 * eScale * lenScale,
        0.042 * eScale * lenScale,
        0.004 * eScale
      ),
      protectRadius: 0.066 * eScale,
    };
  }
  if (style === 'catFoxTriangle' || style === 'animalPerk') {
    const rootPt = new THREE.Vector3(
      side * (headSideX * 0.58 + offX),
      headTopY + doc.head.endRadius * 0.54 + crownY + offY,
      earBaseZ - 0.010 + crownZ + offZ
    );
    return {
      rootPt,
      socketPt: new THREE.Vector3(
        rootPt.x - side * 0.010 * eScale,
        rootPt.y - 0.012 * eScale,
        rootPt.z - 0.003
      ),
      socketRadii: [0.030 * eScale, 0.022 * eScale, 0.018 * eScale],
      earCenterOffset: new THREE.Vector3(
        side * 0.024 * eScale * lenScale,
        0.068 * eScale * lenScale,
        0.010 * eScale
      ),
      protectRadius: 0.068 * eScale,
    };
  }
  if (style === 'horsePerked') {
    const rootPt = new THREE.Vector3(
      side * (headSideX * 0.45 + offX),
      headTopY + doc.head.endRadius * 0.68 + crownY + offY,
      earBaseZ - 0.010 + crownZ + offZ
    );
    return {
      rootPt,
      socketPt: new THREE.Vector3(
        rootPt.x - side * 0.008 * eScale,
        rootPt.y - 0.012 * eScale,
        rootPt.z - 0.003
      ),
      socketRadii: [0.024 * eScale, 0.022 * eScale, 0.018 * eScale],
      earCenterOffset: new THREE.Vector3(
        side * 0.014 * eScale * lenScale,
        0.074 * eScale * lenScale,
        0.018 * eScale
      ),
      protectRadius: 0.062 * eScale,
    };
  }
  if (style === 'antennae') {
    const rootPt = new THREE.Vector3(
      side * (headSideX * 0.42 + offX),
      headTopY + 0.03 + crownY + offY,
      earBaseZ + 0.03 + crownZ + offZ
    );
    return {
      rootPt,
      socketPt: new THREE.Vector3(rootPt.x, rootPt.y - 0.012 * eScale, rootPt.z),
      socketRadii: [0.016 * eScale, 0.016 * eScale, 0.016 * eScale],
      earCenterOffset: new THREE.Vector3(0, 0.08 * eScale, 0.02),
      protectRadius: 0.04 * eScale,
    };
  }

  // Side-mounted styles: human, elfPointed, floppy, dogFloppy, bat, fin
  // Tuck root slightly inside the skull surface so the semi-circle base locks cleanly with zero gap
  const embedDepth = style === 'human' || style === 'elfPointed' ? 0.007 : 0.004;
  const rootPt = new THREE.Vector3(
    side * (headSideX - embedDepth + offX),
    earBaseY + offY,
    earBaseZ + offZ
  );
  const centerOffset =
    style === 'floppy' || style === 'dogFloppy'
      ? new THREE.Vector3(side * 0.044 * eScale * lenScale, -0.048 * eScale * lenScale, 0.018 * eScale)
      : style === 'elfPointed'
        ? new THREE.Vector3(side * 0.062 * eScale * lenScale, 0.026 * eScale * lenScale, -0.018 * eScale)
        : style === 'bat' || style === 'fin'
          ? new THREE.Vector3(side * 0.064 * eScale * lenScale, 0.036 * eScale * lenScale, -0.014 * eScale)
          : new THREE.Vector3(side * 0.034 * eScale * lenScale, 0.004 * eScale * lenScale, -0.008 * eScale);
  return {
    rootPt,
    socketPt: new THREE.Vector3(rootPt.x - side * 0.008 * eScale, rootPt.y, rootPt.z),
    socketRadii: [0.022 * eScale, 0.024 * eScale, 0.018 * eScale],
    earCenterOffset: centerOffset,
    protectRadius: 0.068 * eScale,
  };
}

/**
 * Shared classic curved semi-circle ear silhouette width function.
 * - Locks cleanly at the skull join (`u = 0..0.15`) scaled by `baseScale`.
 * - Grows outward in a smooth classic curve toward the outer lobe/belly (`u = 0.44`) scaled by `tipScale`.
 * - Closes across `u = 0.44..1.0` smoothly between a rounded semi-circle (`pointiness = 0`)
 *   and an arched sculpted point (`pointiness = 1`), never shrinking into a linear triangle at the base.
 */
function evaluateCurvedPinnaHalfWidth(
  u: number,
  baseHalf: number,
  outerHalf: number,
  bScale: number,
  tScale: number,
  pAmt: number,
  eScale: number,
  scallopAmt = 0
): number {
  const wRoot = baseHalf * bScale;
  const wOuter = outerHalf * tScale;
  const flareT = THREE.MathUtils.smoothstep(u, 0.02, 0.48);
  const hullWidth = THREE.MathUtils.lerp(wRoot, wOuter, flareT);

  const s = THREE.MathUtils.clamp((u - 0.42) / 0.58, 0, 1);
  const semiCircleArc = Math.sqrt(Math.max(0, 1 - s * s));
  const pointedArc = Math.pow(Math.max(0, 1 - Math.pow(s, 1.32)), 0.92);
  const outerClosure = THREE.MathUtils.lerp(semiCircleArc, pointedArc, pAmt);

  // Subtle curved outer scallop for bat/fin ears
  const scallop =
    scallopAmt > 0 ? 1 + scallopAmt * Math.sin(u * Math.PI * 3.0) * (1 - s * 0.6) : 1.0;

  return Math.max(0.0025 * eScale, hullWidth * outerClosure * scallop) * eScale;
}

/**
 * Builds watertight, high-resolution sculpted ear geometry anchored cleanly into `headB.bone`:
 * - Classic semi-circle pinna silhouettes that lock at the head and flare outward in a smooth curve.
 * - Independent `baseScale` (head join width), `tipScale` (outward curved half size), `lengthScale`
 *   (outward reach), and `pointiness` (rounded semi-circle ↔ sculpted elf/animal point) across all styles.
 * - Crisp carved 3D inner-ear cavity (`innerEarDepth` & `innerEarScale`) framed by a sculpted outer helix
 *   rim ridge, with automatic back-wall thickening so deep insets never puncture through the back.
 */
export function buildSculptedBladeEarGeometry(
  style: SculptedBladeEarStyle,
  side: -1 | 1,
  eScale: number,
  earTilt: number,
  earColorHex: string,
  innerEarColorHex: string,
  tipColorHex: string,
  hasInnerEar: boolean,
  innerDepth: number,
  innerScale: number,
  coat: CharacterSurfaceCoatConfig,
  shape?: EarShapeOptions
): { geometry: THREE.BufferGeometry; seamZones: Int16Array } {
  const uSegs = 36;
  const vSegs = 36;
  const iScale = THREE.MathUtils.clamp(innerScale, 0.22, 1.15);
  const iDepth = THREE.MathUtils.clamp(innerDepth, 0, 1);

  const presetShape = getEarPresetShapeDefaults(style);
  const bScale = THREE.MathUtils.clamp(shape?.baseScale ?? presetShape.earBaseScale, 0.35, 2.0);
  const tScale = THREE.MathUtils.clamp(shape?.tipScale ?? presetShape.earTipScale, 0.35, 2.2);
  const lScale = THREE.MathUtils.clamp(shape?.lengthScale ?? presetShape.earLengthScale, 0.4, 1.9);
  const pAmt = THREE.MathUtils.clamp(shape?.pointiness ?? presetShape.earPointiness, 0.0, 1.0);

  let spinePts: THREE.Vector3[];
  let refFront: THREE.Vector3;
  let hasTipGradient = false;
  let baseHalfW = 0.030;
  let outerHalfW = 0.038;
  let frontThickBase = 0.017;
  let frontThickTip = 0.010;
  let backThickBase = 0.022;
  let backThickTip = 0.013;
  let helixCurveUp = 0.0; // Shifts upper helix curve slightly upward relative to head join (world +Y)
  let scallopAmt = 0.0;
  let uDishCenter = 0.47;
  let uDishSpan = 0.35;
  let dishWidthFrac = 0.74;

  switch (style) {
    case 'human': {
      // Pillowy classic C-shaped ear locked cleanly into side head with rounded outer helix rim + deep inner concha cup
      const reachX = 0.052 * lScale * eScale;
      const pointExt = 0.042 * pAmt * lScale * eScale;
      spinePts = [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(side * (reachX * 0.58), (0.003 + earTilt * 0.010 + pAmt * 0.008) * lScale * eScale, -0.007 * lScale * eScale),
        new THREE.Vector3(
          side * (reachX + pointExt * 0.85),
          (0.006 + earTilt * 0.022 + pAmt * 0.028) * lScale * eScale,
          (-0.016 - pAmt * 0.020) * lScale * eScale
        ),
      ];
      refFront = new THREE.Vector3(side * 0.36, 0.04, 0.93).normalize();
      baseHalfW = 0.031;
      outerHalfW = 0.039;
      frontThickBase = 0.019;
      frontThickTip = 0.013;
      backThickBase = 0.024;
      backThickTip = 0.016;
      helixCurveUp = (0.008 + 0.016 * pAmt) * lScale;
      uDishCenter = 0.46;
      uDishSpan = 0.35;
      dishWidthFrac = 0.70;
      break;
    }
    case 'elfPointed': {
      // Classic curved semi-circle lower ear & base that sweeps gracefully outward into an arched elf tip
      const reachX = 0.052 * lScale * eScale;
      const pointExt = 0.056 * pAmt * lScale * eScale;
      spinePts = [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(
          side * (reachX * 0.62 + pointExt * 0.25),
          (0.008 + earTilt * 0.018 + pAmt * 0.014) * lScale * eScale,
          (-0.012 - pAmt * 0.010) * lScale * eScale
        ),
        new THREE.Vector3(
          side * (reachX + pointExt),
          (0.014 + earTilt * 0.045 + pAmt * 0.040) * lScale * eScale,
          (-0.022 - pAmt * 0.028) * lScale * eScale
        ),
      ];
      refFront = new THREE.Vector3(side * 0.40, 0.08, 0.91).normalize();
      baseHalfW = 0.030;
      outerHalfW = 0.037;
      frontThickBase = 0.017;
      frontThickTip = 0.009;
      backThickBase = 0.022;
      backThickTip = 0.012;
      helixCurveUp = (0.008 + 0.020 * pAmt) * lScale;
      uDishCenter = 0.47;
      uDishSpan = 0.35;
      dishWidthFrac = 0.72;
      break;
    }
    case 'squirrelRound': {
      // Classic rounded semi-circle bear/squirrel ear locked cleanly into upper crown and flaring smoothly
      const reachY = 0.070 * lScale * eScale;
      const pointExt = 0.030 * pAmt * lScale * eScale;
      spinePts = [
        new THREE.Vector3(0, -0.012 * eScale, 0),
        new THREE.Vector3(
          side * (0.012 + earTilt * 0.014) * lScale * eScale,
          (reachY * 0.50),
          0.002 * eScale
        ),
        new THREE.Vector3(
          side * (0.022 + earTilt * 0.028) * lScale * eScale,
          reachY + pointExt,
          0.004 * eScale
        ),
      ];
      refFront = new THREE.Vector3(side * 0.14, 0.08, 0.98).normalize();
      baseHalfW = 0.034;
      outerHalfW = 0.045;
      frontThickBase = 0.019;
      frontThickTip = 0.013;
      backThickBase = 0.025;
      backThickTip = 0.017;
      uDishCenter = 0.49;
      uDishSpan = 0.35;
      dishWidthFrac = 0.74;
      break;
    }
    case 'catFoxTriangle':
    case 'animalPerk': {
      // Curved fox/cat pinna: snug curved base, rounded cheek belly, graceful arched point
      const reachY = 0.108 * lScale * eScale;
      const pointExt = 0.040 * pAmt * lScale * eScale;
      spinePts = [
        new THREE.Vector3(0, -0.012 * eScale, 0),
        new THREE.Vector3(
          side * (0.022 + earTilt * 0.018) * lScale * eScale,
          reachY * 0.54,
          0.004 * eScale
        ),
        new THREE.Vector3(
          side * (0.042 + earTilt * 0.040) * lScale * eScale,
          reachY + pointExt,
          0.008 * eScale
        ),
      ];
      refFront = new THREE.Vector3(side * 0.10, 0.07, 0.99).normalize();
      baseHalfW = 0.038;
      outerHalfW = 0.046;
      frontThickBase = 0.021;
      frontThickTip = 0.010;
      backThickBase = 0.026;
      backThickTip = 0.013;
      uDishCenter = 0.46;
      uDishSpan = 0.36;
      dishWidthFrac = 0.72;
      break;
    }
    case 'rabbitLong': {
      const reachY = 0.255 * lScale * eScale;
      const pointExt = 0.042 * pAmt * lScale * eScale;
      spinePts = [
        new THREE.Vector3(0, -0.012 * eScale, 0),
        new THREE.Vector3(side * 0.030 * lScale * eScale, reachY * 0.48, -0.008),
        new THREE.Vector3(
          side * (0.052 + earTilt * 0.055) * lScale * eScale,
          reachY + pointExt,
          -0.030 * lScale
        ),
      ];
      refFront = new THREE.Vector3(side * 0.08, 0.06, 0.99).normalize();
      hasTipGradient = true;
      baseHalfW = 0.034;
      outerHalfW = 0.046;
      frontThickBase = 0.019;
      frontThickTip = 0.011;
      backThickBase = 0.023;
      backThickTip = 0.014;
      uDishCenter = 0.48;
      uDishSpan = 0.37;
      dishWidthFrac = 0.70;
      break;
    }
    case 'rabbitFloppy': {
      const reachY = -0.215 * lScale * eScale;
      const pointExt = -0.035 * pAmt * lScale * eScale;
      spinePts = [
        new THREE.Vector3(-side * 0.006 * eScale, 0.005 * eScale, 0),
        new THREE.Vector3(
          side * (0.054 + Math.max(0, earTilt) * 0.028) * lScale * eScale,
          reachY * 0.36,
          0.016
        ),
        new THREE.Vector3(
          side * (0.072 + earTilt * 0.038) * lScale * eScale,
          reachY + pointExt,
          0.038 * lScale
        ),
      ];
      refFront = new THREE.Vector3(-side * 0.62, 0.0, 0.78).normalize();
      hasTipGradient = true;
      baseHalfW = 0.032;
      outerHalfW = 0.048;
      frontThickBase = 0.018;
      frontThickTip = 0.013;
      backThickBase = 0.022;
      backThickTip = 0.015;
      uDishCenter = 0.48;
      uDishSpan = 0.35;
      dishWidthFrac = 0.68;
      break;
    }
    case 'horsePerked': {
      const reachY = 0.132 * lScale * eScale;
      const pointExt = 0.026 * pAmt * lScale * eScale;
      spinePts = [
        new THREE.Vector3(0, -0.012 * eScale, 0),
        new THREE.Vector3(side * 0.024 * lScale * eScale, reachY * 0.52, 0.012 * eScale),
        new THREE.Vector3(
          side * (0.016 + earTilt * 0.024) * lScale * eScale,
          reachY + pointExt,
          0.022 * lScale * eScale
        ),
      ];
      refFront = new THREE.Vector3(-side * 0.10, 0.06, 0.99).normalize();
      baseHalfW = 0.027;
      outerHalfW = 0.039;
      frontThickBase = 0.019;
      frontThickTip = 0.010;
      backThickBase = 0.024;
      backThickTip = 0.012;
      uDishCenter = 0.46;
      uDishSpan = 0.36;
      dishWidthFrac = 0.70;
      break;
    }
    case 'dogFloppy':
    case 'floppy': {
      const reachY = -0.155 * lScale * eScale;
      const pointExt = -0.025 * pAmt * lScale * eScale;
      spinePts = [
        new THREE.Vector3(-side * 0.006 * eScale, 0.005 * eScale, 0),
        new THREE.Vector3(
          side * (0.052 + Math.max(0, earTilt) * 0.024) * lScale * eScale,
          reachY * 0.30,
          0.010
        ),
        new THREE.Vector3(
          side * (0.074 + earTilt * 0.034) * lScale * eScale,
          reachY + pointExt,
          0.028 * lScale
        ),
      ];
      refFront = new THREE.Vector3(-side * 0.62, 0.0, 0.78).normalize();
      baseHalfW = 0.032;
      outerHalfW = 0.044;
      frontThickBase = 0.018;
      frontThickTip = 0.012;
      backThickBase = 0.022;
      backThickTip = 0.014;
      uDishCenter = 0.47;
      uDishSpan = 0.34;
      dishWidthFrac = 0.66;
      break;
    }
    case 'bat':
    case 'fin':
    default: {
      const reachX = 0.068 * lScale * eScale;
      const pointExt = 0.056 * pAmt * lScale * eScale;
      spinePts = [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(
          side * (reachX * 0.62 + pointExt * 0.28),
          (0.020 + earTilt * 0.024 + pAmt * 0.018) * lScale * eScale,
          -0.010 * lScale * eScale
        ),
        new THREE.Vector3(
          side * (reachX + pointExt),
          (0.036 + earTilt * 0.050 + pAmt * 0.038) * lScale * eScale,
          (-0.020 - pAmt * 0.018) * lScale * eScale
        ),
      ];
      refFront = new THREE.Vector3(side * 0.34, 0.10, 0.93).normalize();
      baseHalfW = 0.035;
      outerHalfW = 0.048;
      frontThickBase = 0.018;
      frontThickTip = 0.009;
      backThickBase = 0.022;
      backThickTip = 0.011;
      helixCurveUp = (0.010 + 0.018 * pAmt) * lScale;
      scallopAmt = style === 'bat' ? 0.09 : 0.05;
      uDishCenter = 0.47;
      uDishSpan = 0.35;
      dishWidthFrac = 0.72;
      break;
    }
  }

  const curve = new THREE.CatmullRomCurve3(spinePts);
  const earCol = new THREE.Color(earColorHex);
  const inCol = new THREE.Color(innerEarColorHex);
  const tipCol = new THREE.Color(tipColorHex || earColorHex);
  const baseOuterCol = new THREE.Color();
  const tmpC = new THREE.Color();
  const isFurCoat = coat.mode.startsWith('fur') || coat.mode.startsWith('feathers');

  const spanHalf = THREE.MathUtils.clamp(uDishSpan * iScale, 0.09, 0.41);
  const uCenterAdjusted = THREE.MathUtils.clamp(
    uDishCenter - (1 - Math.min(1, iScale)) * 0.03,
    0.20,
    0.72
  );
  const uRadius = THREE.MathUtils.clamp(spanHalf, 0.09, Math.min(uCenterAdjusted - 0.07, 0.90 - uCenterAdjusted));
  const wLim = THREE.MathUtils.clamp(dishWidthFrac * iScale, 0.18, 0.86);

  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const furCovers: number[] = [];
  const seamZonesArr: number[] = [];
  const indices: number[] = [];

  const frameT: THREE.Vector3[] = [];

  for (let ui = 0; ui <= uSegs; ui++) {
    const u = ui / uSegs;
    const center = curve.getPoint(u);
    const tangent = curve.getTangent(u).normalize();
    const nVec = refFront.clone().addScaledVector(tangent, -refFront.dot(tangent));
    if (nVec.lengthSq() < 1e-5) {
      nVec.set(0, 0, 1).addScaledVector(tangent, -tangent.z);
    }
    nVec.normalize();
    const wVec = new THREE.Vector3().crossVectors(nVec, tangent).normalize();
    frameT.push(tangent);

    // Ensure upward helix curve offset always moves upward (+Y) on both left and right sides
    const upSign = wVec.y >= 0 ? 1 : -1;
    const yHelixOffset =
      helixCurveUp > 0 ? upSign * helixCurveUp * Math.pow(u, 1.25) * eScale : 0;

    // Watertight root cap inside skull (0..0.035) and tip pole closure at ui = uSegs
    const baseCap = ui === 0 ? 0 : u < 0.035 ? Math.sin((u / 0.035) * Math.PI * 0.5) : 1.0;
    const tipClose = ui === uSegs ? 0 : 1.0;
    const capScale = baseCap * tipClose;

    const halfW =
      ui === 0 || ui === uSegs
        ? 0
        : evaluateCurvedPinnaHalfWidth(
            u,
            baseHalfW,
            outerHalfW,
            bScale,
            tScale,
            pAmt,
            eScale,
            scallopAmt
          ) * baseCap;
    const fThick = THREE.MathUtils.lerp(frontThickBase, frontThickTip, u * 0.85) * eScale * capScale;
    const bThick = THREE.MathUtils.lerp(backThickBase, backThickTip, u * 0.85) * eScale * capScale;

    const du = (u - uCenterAdjusted) / Math.max(0.06, uRadius);
    const tipBlend = hasTipGradient ? THREE.MathUtils.smoothstep(u, 0.58, 0.92) : 0;
    baseOuterCol.copy(earCol).lerp(tipCol, tipBlend);

    for (let vi = 0; vi <= vSegs; vi++) {
      const theta = (vi / vSegs) * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      const xLocal = cosT * halfW + yHelixOffset * (1 - u * 0.15);
      const sinAbs = Math.sqrt(Math.max(0, 1 - cosT * cosT));
      const edgeFade = THREE.MathUtils.smoothstep(sinAbs, 0.04, 0.30);

      // Compute normalized elliptical inset distance inside ear silhouette
      const dw = cosT / Math.max(0.14, wLim);
      const rho = Math.hypot(du, dw);

      // Sculpted outer helix rim ridge + carved inner pocket + convex back shell accommodation
      const rimBell = hasInnerEar ? Math.exp(-Math.pow((rho - 1.08) / 0.22, 2)) : 0;
      const rimLift = (0.0022 + 0.0052 * iDepth) * eScale * rimBell * capScale;

      const pocketWall = hasInnerEar ? 1.0 - THREE.MathUtils.smoothstep(rho, 0.56, 1.00) : 0;
      const floorDome = 1.0 + 0.16 * Math.max(0, 1.0 - rho * rho);
      const dishRecess =
        hasInnerEar && iDepth > 0.005
          ? (0.001 + iDepth * 0.030) * eScale * pocketWall * floorDome * capScale
          : 0;

      const backBowlMask = hasInnerEar ? 1.0 - THREE.MathUtils.smoothstep(rho, 0.35, 1.15) : 0;
      const backBulge =
        hasInnerEar && iDepth > 0.02
          ? (0.002 + iDepth * 0.015) * eScale * backBowlMask * capScale
          : 0;
      const zBackSurface = -(sinAbs * bThick + backBulge * edgeFade);

      let zLocal = zBackSurface;
      if (sinT >= 0) {
        const rawFrontZ = sinAbs * fThick + rimLift * edgeFade - dishRecess * edgeFade;
        const minFrontAllowed = zBackSurface + 0.0042 * eScale * capScale * sinAbs;
        zLocal = Math.max(rawFrontZ, minFrontAllowed);
      }

      const innerBlend =
        hasInnerEar && sinT > 0.02
          ? (1.0 - THREE.MathUtils.smoothstep(rho, 0.72, 0.98)) * edgeFade
          : 0;

      const vx = center.x + xLocal * wVec.x + zLocal * nVec.x;
      const vy = center.y + xLocal * wVec.y + zLocal * nVec.y;
      const vz = center.z + xLocal * wVec.z + zLocal * nVec.z;
      positions.push(vx, vy, vz);
      uvs.push(vi / vSegs, u);

      tmpC.copy(baseOuterCol).lerp(inCol, innerBlend);
      colors.push(tmpC.r, tmpC.g, tmpC.b);

      const isInner = innerBlend > 0.45 && sinT > 0.04;
      const coverVal = !isFurCoat
        ? 0.0
        : isInner && !coat.innerEarFurEnabled
          ? 0.0
          : isInner
            ? 0.45
            : 1.0;
      furCovers.push(coverVal);
      seamZonesArr.push(isInner ? 89 : 88);
    }
  }

  const stride = vSegs + 1;
  for (let ui = 0; ui < uSegs; ui++) {
    for (let vi = 0; vi < vSegs; vi++) {
      const a = ui * stride + vi;
      const b = a + 1;
      const c = (ui + 1) * stride + vi;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('aFurCover', new THREE.Float32BufferAttribute(furCovers, 1));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  // Fix pole normals and v=0/v=vSegs seam normals for silky-smooth shading
  const normAttr = geometry.attributes.normal as THREE.BufferAttribute;
  const basePoleN = frameT[0].clone().negate();
  const tipPoleN = frameT[uSegs].clone();
  for (let vi = 0; vi <= vSegs; vi++) {
    normAttr.setXYZ(vi, basePoleN.x, basePoleN.y, basePoleN.z);
    normAttr.setXYZ(uSegs * stride + vi, tipPoleN.x, tipPoleN.y, tipPoleN.z);
  }
  for (let ui = 1; ui < uSegs; ui++) {
    const i0 = ui * stride;
    const i1 = ui * stride + vSegs;
    const nx = (normAttr.getX(i0) + normAttr.getX(i1)) * 0.5;
    const ny = (normAttr.getY(i0) + normAttr.getY(i1)) * 0.5;
    const nz = (normAttr.getZ(i0) + normAttr.getZ(i1)) * 0.5;
    const nLen = Math.hypot(nx, ny, nz) || 1;
    normAttr.setXYZ(i0, nx / nLen, ny / nLen, nz / nLen);
    normAttr.setXYZ(i1, nx / nLen, ny / nLen, nz / nLen);
  }
  normAttr.needsUpdate = true;

  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  return { geometry, seamZones: new Int16Array(seamZonesArr) };
}

/**
 * Legacy helper kept exported for compatibility — builds curved semi-circle round ear geometry.
 */
export function buildSculptedRoundEarGeometry(
  eScale: number,
  earColorHex: string,
  innerEarColorHex: string,
  hasInnerEar: boolean,
  innerDepth: number,
  innerScale: number,
  coat: CharacterSurfaceCoatConfig,
  shape?: EarShapeOptions
): { geometry: THREE.BufferGeometry; seamZones: Int16Array } {
  return buildSculptedBladeEarGeometry(
    'squirrelRound',
    1,
    eScale,
    0.1,
    earColorHex,
    innerEarColorHex,
    earColorHex,
    hasInnerEar,
    innerDepth,
    innerScale,
    coat,
    shape
  );
}

/**
 * Builds crisp watertight curved insect/alien antenna geometry (tapering stalk + rounded bulb tip).
 */
export function buildSculptedAntennaGeometry(
  side: -1 | 1,
  eScale: number,
  earTilt: number,
  headColorHex: string,
  earColorHex: string,
  lengthScale = 1.0
): THREE.BufferGeometry {
  const uSegs = 24;
  const vSegs = 16;
  const lScale = THREE.MathUtils.clamp(lengthScale, 0.4, 1.9);
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.012 * eScale, 0),
    new THREE.Vector3(side * 0.050 * eScale * lScale, 0.11 * eScale * lScale, 0.020),
    new THREE.Vector3(
      side * (0.105 + earTilt * 0.04) * eScale * lScale,
      0.175 * eScale * lScale,
      0.060
    ),
  ]);
  const hCol = new THREE.Color(headColorHex);
  const eCol = new THREE.Color(earColorHex);
  const tmpC = new THREE.Color();

  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const furCovers: number[] = [];
  const indices: number[] = [];
  const refFront = new THREE.Vector3(0, 0, 1);

  for (let ui = 0; ui <= uSegs; ui++) {
    const u = ui / uSegs;
    const center = curve.getPoint(u);
    const tangent = curve.getTangent(u).normalize();
    const nVec = refFront.clone().addScaledVector(tangent, -refFront.dot(tangent));
    if (nVec.lengthSq() < 1e-5) nVec.set(1, 0, 0).addScaledVector(tangent, -tangent.x);
    nVec.normalize();
    const wVec = new THREE.Vector3().crossVectors(nVec, tangent).normalize();

    const baseCap = ui === 0 ? 0 : u < 0.04 ? Math.sin((u / 0.04) * Math.PI * 0.5) : 1.0;
    let r = THREE.MathUtils.lerp(0.015, 0.010, Math.min(1, u / 0.78)) * eScale;
    if (u > 0.78) {
      const bU = (u - 0.78) / 0.22; // Rounded bulb lobe at tip
      const sphereBell = Math.sin(bU * Math.PI);
      r = (0.010 + 0.020 * sphereBell) * eScale;
      if (ui === uSegs) r = 0;
    } else {
      r *= baseCap;
    }

    const colT = THREE.MathUtils.smoothstep(u, 0.48, 0.80);
    tmpC.copy(hCol).lerp(eCol, colT);

    for (let vi = 0; vi <= vSegs; vi++) {
      const theta = (vi / vSegs) * Math.PI * 2;
      const cosT = Math.cos(theta) * r;
      const sinT = Math.sin(theta) * r;
      positions.push(
        center.x + cosT * wVec.x + sinT * nVec.x,
        center.y + cosT * wVec.y + sinT * nVec.y,
        center.z + cosT * wVec.z + sinT * nVec.z
      );
      uvs.push(vi / vSegs, u);
      colors.push(tmpC.r, tmpC.g, tmpC.b);
      furCovers.push(0.0);
    }
  }

  const stride = vSegs + 1;
  for (let ui = 0; ui < uSegs; ui++) {
    for (let vi = 0; vi < vSegs; vi++) {
      const a = ui * stride + vi;
      const b = a + 1;
      const c = (ui + 1) * stride + vi;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('aFurCover', new THREE.Float32BufferAttribute(furCovers, 1));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

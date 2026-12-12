import * as THREE from 'three';
import type { CharacterAddonConfig, CharacterMakerDoc } from '../../types/maker';
import type { ResolvedCharacterExtras } from './types';
import {
  buildOrganicGarmentAssembly,
  DEFAULT_GARMENT_METRICS,
} from '../clothing/organicGarmentBuilder';
import { resolveTailoringSpec } from '../clothing/clothingCatalog';

/**
 * Builds classic keyhole-bridge wayfarer/panto glasses with a beveled ExtrudeGeometry
 * front chassis, contoured optical lenses, outer hinge accent pins, sculpted nose pads,
 * and curved temple arms with matte ear-tip grips.
 */
export function buildClassicGlassesGroup(
  doc: CharacterMakerDoc,
  addons: CharacterAddonConfig,
  frameColorHex: string,
  lensColorHex: string
): THREE.Group {
  const ew = new THREE.Group();
  ew.name = 'CharAddon_Eyewear';

  const sp = Math.max(0.036, doc.eyeSpacing);
  const rad = Math.max(0.026, doc.eyeSize * 1.15);

  const lensInnerX = Math.max(0.011, sp * 0.34);
  const lensOuterX = Math.max(sp * 1.56, sp + rad * 0.94);
  const lensW = lensOuterX - lensInnerX;
  const lensMidX = (lensInnerX + lensOuterX) * 0.5;
  const lensTopY = Math.max(rad * 0.88, lensW * 0.43);
  const lensBotY = -Math.max(rad * 0.90, lensW * 0.44);

  const rimT = Math.max(0.0044, Math.min(0.0072, lensW * 0.095));
  const topRimT = rimT * 1.18;
  const frameDepth = Math.max(0.0038, rimT * 0.72);

  const outerTopY = lensTopY + topRimT;
  const outerBotY = lensBotY - rimT * 0.96;
  const bridgeTopY = outerTopY - topRimT * 0.28;
  const bridgeUnderY = lensTopY - topRimT * 0.22;
  const keyholePinchX = Math.max(0.0072, lensInnerX - rimT * 0.66);

  const lugEndX = lensOuterX + rimT * 2.55;
  const lugTopY = outerTopY - topRimT * 0.36;
  const lugBotY = lugTopY - topRimT * 1.62;

  const frameCol = new THREE.Color(frameColorHex || '#1E293B');
  const frameMat = new THREE.MeshStandardMaterial({
    color: frameCol,
    roughness: 0.42,
    metalness: 0.16,
  });
  const hingeCol = frameCol.clone().offsetHSL(0, -0.05, 0.24);
  const hingeAccentMat = new THREE.MeshStandardMaterial({
    color: hingeCol,
    roughness: 0.22,
    metalness: 0.84,
  });
  const gripCol = frameCol.clone().offsetHSL(0, 0, -0.05);
  const gripMat = new THREE.MeshStandardMaterial({
    color: gripCol,
    roughness: 0.85,
    metalness: 0.04,
  });
  const lensMat = new THREE.MeshStandardMaterial({
    color: lensColorHex || '#38BDF8',
    roughness: 0.06,
    metalness: 0.12,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });

  // 1. Continuous beveled front frame silhouette (CCW outer perimeter + 2 CW lens holes)
  const sampleRoundedContour = (pts: THREE.Vector2[], subdivisions = 36): THREE.Vector2[] => {
    const curve = new THREE.SplineCurve([...pts, pts[0]]);
    const sampled = curve.getPoints(subdivisions);
    sampled.pop();
    return sampled;
  };

  const makeLensContourRight = (): THREE.Vector2[] =>
    sampleRoundedContour(
      [
        new THREE.Vector2(lensInnerX + lensW * 0.14, lensTopY * 0.88),
        new THREE.Vector2(lensMidX + lensW * 0.04, lensTopY),
        new THREE.Vector2(lensOuterX - lensW * 0.08, lensTopY * 0.90),
        new THREE.Vector2(lensOuterX, lensTopY * 0.48),
        new THREE.Vector2(lensOuterX - lensW * 0.06, 0),
        new THREE.Vector2(lensOuterX - lensW * 0.14, lensBotY * 0.62),
        new THREE.Vector2(lensOuterX - lensW * 0.28, lensBotY * 0.95),
        new THREE.Vector2(lensMidX - lensW * 0.01, lensBotY),
        new THREE.Vector2(lensInnerX + lensW * 0.19, lensBotY * 0.84),
        new THREE.Vector2(lensInnerX + lensW * 0.03, lensBotY * 0.12),
        new THREE.Vector2(lensInnerX, lensTopY * 0.45),
      ],
      40
    );

  // Half-profile from top bridge center (0, bridgeTopY) out to left lug/rim and back to bottom bridge center (0, bridgeUnderY)
  const leftSideOuterPts: THREE.Vector2[] = [
    new THREE.Vector2(0, bridgeTopY),
    new THREE.Vector2(-lensInnerX * 0.72, bridgeTopY),
    new THREE.Vector2(-lensInnerX * 1.12, outerTopY * 0.98),
    new THREE.Vector2(-(lensMidX + lensW * 0.04), outerTopY * 1.02),
    new THREE.Vector2(-(lensOuterX - lensW * 0.04), outerTopY * 0.97),
    new THREE.Vector2(-(lugEndX - rimT * 0.42), lugTopY),
    new THREE.Vector2(-lugEndX, lugTopY - rimT * 0.26),
    new THREE.Vector2(-lugEndX, lugBotY + rimT * 0.26),
    new THREE.Vector2(-(lensOuterX + rimT * 0.96), lugBotY - rimT * 0.16),
    new THREE.Vector2(-(lensOuterX + rimT * 0.74), 0),
    new THREE.Vector2(-(lensOuterX - lensW * 0.14 + rimT * 0.85), lensBotY * 0.65),
    new THREE.Vector2(-(lensOuterX - lensW * 0.28), outerBotY),
    new THREE.Vector2(-lensMidX, outerBotY * 1.02),
    new THREE.Vector2(-(lensInnerX + lensW * 0.14), outerBotY * 0.92),
    new THREE.Vector2(-(lensInnerX - rimT * 0.72), lensBotY * 0.18),
    new THREE.Vector2(-keyholePinchX, lensTopY * 0.42),
    new THREE.Vector2(-(keyholePinchX + rimT * 0.08), lensTopY * 0.68),
    new THREE.Vector2(-lensInnerX * 0.52, bridgeUnderY),
    new THREE.Vector2(0, bridgeUnderY),
  ];

  // Mirror leftSideOuterPts (excluding shared center seam endpoints) in reverse to complete CCW perimeter
  const fullOuterPts: THREE.Vector2[] = [
    ...leftSideOuterPts,
    ...leftSideOuterPts
      .slice(1, -1)
      .reverse()
      .map((p) => new THREE.Vector2(-p.x, p.y)),
  ];

  const outerShape = new THREE.Shape();
  outerShape.moveTo(fullOuterPts[0].x, fullOuterPts[0].y);
  for (let i = 1; i < fullOuterPts.length; i++) {
    const prev = fullOuterPts[i - 1];
    const curr = fullOuterPts[i];
    const next = fullOuterPts[(i + 1) % fullOuterPts.length];
    // Keep crisp bridge bar corners & lug corner bevels cleanly chamfered, soften rim curves
    const isBridgeBarCorner =
      (Math.abs(prev.y - bridgeTopY) < 1e-4 && Math.abs(curr.y - bridgeTopY) < 1e-4) ||
      (Math.abs(curr.y - bridgeUnderY) < 1e-4 && Math.abs(next.y - bridgeUnderY) < 1e-4);
    if (isBridgeBarCorner) {
      outerShape.lineTo(curr.x, curr.y);
    } else {
      const midNextX = (curr.x + next.x) * 0.5;
      const midNextY = (curr.y + next.y) * 0.5;
      outerShape.quadraticCurveTo(curr.x, curr.y, midNextX, midNextY);
    }
  }
  outerShape.closePath();

  const rightHolePts = makeLensContourRight();
  const addHolePath = (pts: THREE.Vector2[], reverseWinding: boolean) => {
    const ordered = reverseWinding ? [...pts].reverse() : pts;
    const hole = new THREE.Path();
    hole.moveTo(ordered[0].x, ordered[0].y);
    for (let i = 1; i < ordered.length; i++) {
      hole.lineTo(ordered[i].x, ordered[i].y);
    }
    hole.closePath();
    outerShape.holes.push(hole);
  };
  // Right hole CW (+X), Left hole mirrored & reversed so both holes wind consistently CW
  addHolePath(rightHolePts, false);
  addHolePath(
    rightHolePts.map((p) => new THREE.Vector2(-p.x, p.y)),
    true
  );

  const frameGeo = new THREE.ExtrudeGeometry(outerShape, {
    depth: frameDepth,
    bevelEnabled: true,
    bevelThickness: Math.min(0.0014, frameDepth * 0.36),
    bevelSize: Math.min(0.0011, rimT * 0.2),
    bevelSegments: 1,
    curveSegments: 5,
  });
  frameGeo.translate(0, 0, -frameDepth * 0.5);
  const frameMesh = new THREE.Mesh(frameGeo, frameMat);
  frameMesh.name = 'ClassicGlasses_Frame';
  frameMesh.castShadow = false;
  frameMesh.receiveShadow = true;
  ew.add(frameMesh);

  // 2. Contoured optical lenses (no shadow casting so animated eyes stay crisp)
  ([-1, 1] as const).forEach((s) => {
    const lensPts = s > 0 ? rightHolePts : rightHolePts.map((p) => new THREE.Vector2(-p.x, p.y)).reverse();
    const lensShape = new THREE.Shape();
    lensShape.moveTo(lensPts[0].x, lensPts[0].y);
    for (let i = 1; i < lensPts.length; i++) {
      lensShape.lineTo(lensPts[i].x, lensPts[i].y);
    }
    lensShape.closePath();
    const lensMesh = new THREE.Mesh(new THREE.ShapeGeometry(lensShape), lensMat);
    lensMesh.name = s > 0 ? 'ClassicGlasses_LensL' : 'ClassicGlasses_LensR';
    lensMesh.position.z = 0.0002;
    lensMesh.castShadow = false;
    lensMesh.receiveShadow = false;
    ew.add(lensMesh);
  });

  // 3. Outer endpiece horizontal metallic hinge accent pins + ergonomic nose pads
  const lugMidY = (lugTopY + lugBotY) * 0.5;
  const pinW = rimT * 1.15;
  const pinH = Math.max(0.0014, rimT * 0.26);
  const pinD = 0.0016;
  const nosePadGeo = new THREE.CapsuleGeometry(rimT * 0.26, rimT * 0.95, 2, 5);
  const padY = lensTopY * 0.20;
  const padX = Math.max(0.006, keyholePinchX - rimT * 0.12);

  ([-1, 1] as const).forEach((s) => {
    const pin = new THREE.Mesh(new THREE.BoxGeometry(pinW, pinH, pinD), hingeAccentMat);
    pin.name = s > 0 ? 'ClassicGlasses_HingePinL' : 'ClassicGlasses_HingePinR';
    pin.position.set(s * (lugEndX - rimT * 0.85), lugMidY, frameDepth * 0.5 + 0.0009);
    ew.add(pin);

    const pad = new THREE.Mesh(nosePadGeo, gripMat);
    pad.name = s > 0 ? 'ClassicGlasses_NosePadL' : 'ClassicGlasses_NosePadR';
    pad.position.set(s * padX, padY, -frameDepth * 0.5 - 0.0032);
    pad.rotation.set(-0.22, s * -0.45, s * 0.18);
    ew.add(pad);
  });

  // 4. Tapered temple arms + curved matte ear-tip sleeves extending smoothly past temples & behind ears
  const safeScale = Math.max(0.6, addons.eyewearScale || 1);
  const headHalfW = (doc.head.midRadius * (doc.head.squashX ?? 1)) / safeScale;
  const templeFlareX = THREE.MathUtils.clamp(
    Math.max(lugEndX + 0.004, headHalfW + 0.005),
    lugEndX + 0.002,
    lugEndX + 0.062
  );
  const armR = Math.max(0.0024, rimT * 0.44);

  ([-1, 1] as const).forEach((s) => {
    const armStartX = s * (lugEndX - rimT * 0.55);
    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(armStartX, lugMidY, -frameDepth * 0.42),
      new THREE.Vector3(s * THREE.MathUtils.lerp(Math.abs(armStartX), templeFlareX, 0.72), lugMidY, -0.045),
      new THREE.Vector3(s * templeFlareX, lugMidY - 0.002, -0.108),
      new THREE.Vector3(s * (templeFlareX - 0.006), lugMidY - 0.012, -0.145),
      new THREE.Vector3(s * (templeFlareX - 0.014), lugMidY - 0.038, -0.168),
    ]);
    const armGeo = new THREE.TubeGeometry(armCurve, 10, armR, 5, false);
    const armMesh = new THREE.Mesh(armGeo, frameMat);
    armMesh.name = s > 0 ? 'ClassicGlasses_TempleArmL' : 'ClassicGlasses_TempleArmR';
    armMesh.castShadow = false;
    ew.add(armMesh);

    // Matte ear-tip sleeve hugging the rear downward curve behind the ear
    const tipCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * templeFlareX, lugMidY - 0.002, -0.112),
      new THREE.Vector3(s * (templeFlareX - 0.006), lugMidY - 0.013, -0.147),
      new THREE.Vector3(s * (templeFlareX - 0.015), lugMidY - 0.040, -0.170),
    ]);
    const tipMesh = new THREE.Mesh(new THREE.TubeGeometry(tipCurve, 6, armR * 1.18, 5, false), gripMat);
    tipMesh.name = s > 0 ? 'ClassicGlasses_EarTipL' : 'ClassicGlasses_EarTipR';
    tipMesh.castShadow = false;
    ew.add(tipMesh);
  });

  return ew;
}

/** Builds optional bone-mounted eyewear, headwear & back/shoulder game gear */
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
    if (addons.eyewear !== 'classicGlasses') {
      ew.name = 'CharAddon_Eyewear';
    }
    ew.scale.setScalar(addons.eyewearScale);
    const frameMat = new THREE.MeshStandardMaterial({
      color: addons.eyewearColor,
      roughness: 0.35,
      metalness: 0.45,
    });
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
        const ring = new THREE.Mesh(new THREE.TorusGeometry(rad, tubeR, 6, 14), frameMat);
        ring.position.x = s * sp;
        const lens = new THREE.Mesh(new THREE.CircleGeometry(rad * 0.94, 12), lensMat);
        lens.position.set(s * sp, 0, 0.002);
        ew.add(ring, lens);
      });
      const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, Math.max(0.01, (sp - rad) * 2.1), 6), frameMat);
      bridge.rotation.z = Math.PI * 0.5;
      ew.add(bridge);
    } else if (addons.eyewear === 'cyberVisor') {
      const visorGeo = new THREE.CylinderGeometry(sp * 1.65, sp * 1.65, rad * 1.45, 14, 1, true, -0.78, 1.56);
      const visor = new THREE.Mesh(visorGeo, lensMat);
      visor.position.z = -sp * 1.52;
      const topTrim = new THREE.Mesh(
        new THREE.CylinderGeometry(sp * 1.68, sp * 1.68, 0.012, 14, 1, true, -0.82, 1.64),
        frameMat
      );
      topTrim.position.set(0, rad * 0.72, -sp * 1.52);
      ew.add(visor, topTrim);
    } else if (addons.eyewear === 'monocle') {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(rad * 1.05, 0.0055, 6, 14), frameMat);
      ring.position.x = sp;
      const lens = new THREE.Mesh(new THREE.CircleGeometry(rad * 0.98, 12), lensMat);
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
    const primMat = new THREE.MeshStandardMaterial({ color: addons.headGearColor, roughness: 0.55 });
    const accMat = new THREE.MeshStandardMaterial({
      color: addons.headGearAccentColor,
      roughness: 0.3,
      metalness: addons.headGear === 'crown' || addons.headGear === 'halo' ? 0.65 : 0.1,
      emissive: addons.headGear === 'halo' ? new THREE.Color(addons.headGearAccentColor) : new THREE.Color('#000000'),
      emissiveIntensity: addons.headGear === 'halo' ? 0.7 : 0,
    });
    const r = Math.max(0.11, doc.head.midRadius);

    if (addons.headGear === 'adventurerCap') {
      const built = buildOrganicGarmentAssembly(
        resolveTailoringSpec('baseballCap', {
          primaryColor: addons.headGearColor,
          secondaryColor: addons.headGearAccentColor,
          trimColor: addons.headGearAccentColor,
        }),
        { ...DEFAULT_GARMENT_METRICS, headRx: r * 1.02, headRz: r * 1.04, headHeight: r * 2.0 }
      );
      const hatNode = built.pieces[0]?.group ?? built.root;
      hatNode.position.y = -r * 0.42;
      hg.add(hatNode);
    } else if (addons.headGear === 'wizardHat') {
      const built = buildOrganicGarmentAssembly(
        resolveTailoringSpec('wizardHat', {
          primaryColor: addons.headGearColor,
          secondaryColor: addons.headGearAccentColor,
          trimColor: addons.headGearAccentColor,
          hatBrimWidth: 1.05,
        }),
        { ...DEFAULT_GARMENT_METRICS, headRx: r * 1.02, headRz: r * 1.02, headHeight: r * 2.0 }
      );
      const hatNode = built.pieces[0]?.group ?? built.root;
      hatNode.position.y = -r * 0.36;
      hg.add(hatNode);
    } else if (addons.headGear === 'witchHat') {
      const built = buildOrganicGarmentAssembly(
        resolveTailoringSpec('wizardHat', {
          primaryColor: addons.headGearColor,
          secondaryColor: addons.headGearAccentColor,
          trimColor: '#D4AF37',
          hatBrimWidth: 1.12,
        }),
        { ...DEFAULT_GARMENT_METRICS, headRx: r * 1.02, headRz: r * 1.02, headHeight: r * 2.15 }
      );
      const hatNode = built.pieces[0]?.group ?? built.root;
      hatNode.position.y = -r * 0.36;
      hg.add(hatNode);
    } else if (addons.headGear === 'strawHat') {
      const built = buildOrganicGarmentAssembly(
        resolveTailoringSpec('wideBrimHat', {
          primaryColor: addons.headGearColor || '#DFC27D',
          secondaryColor: addons.headGearAccentColor,
          trimColor: addons.headGearAccentColor,
          hatBrimWidth: 1.1,
          hasFeather: false,
        }),
        { ...DEFAULT_GARMENT_METRICS, headRx: r * 1.02, headRz: r * 1.02, headHeight: r * 1.9 }
      );
      const hatNode = built.pieces[0]?.group ?? built.root;
      hatNode.position.y = -r * 0.36;
      hg.add(hatNode);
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
      const built = buildOrganicGarmentAssembly(
        resolveTailoringSpec('thickCrown', {
          primaryColor: addons.headGearAccentColor || '#F2C230',
          secondaryColor: addons.headGearColor || '#EF4444',
        }),
        { ...DEFAULT_GARMENT_METRICS, headRx: r * 0.92, headRz: r * 0.92, headHeight: r * 1.9 }
      );
      const crownNode = built.pieces[0]?.group ?? built.root;
      crownNode.position.y = -r * 0.22;
      hg.add(crownNode);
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
    const primMat = new THREE.MeshStandardMaterial({ color: addons.bodyGearColor, roughness: 0.65 });
    const accMat = new THREE.MeshStandardMaterial({ color: addons.bodyGearAccentColor, roughness: 0.45 });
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
      const capeBuilt = buildOrganicGarmentAssembly(
        resolveTailoringSpec('drapedCape', {
          primaryColor: addons.bodyGearColor,
          secondaryColor: addons.bodyGearAccentColor,
          hemLength: 0.75,
          hemFlare: 0.34,
          hasCollar: true,
        }),
        {
          ...DEFAULT_GARMENT_METRICS,
          chestRx: Math.max(0.14, doc.torso.midRadius),
          chestRz: Math.max(0.10, doc.torso.midRadius * (doc.torso.squashZ ?? 0.88)),
          hipRx: Math.max(0.14, doc.hips.midRadius),
          hipRz: Math.max(0.10, doc.hips.midRadius * 0.88),
          neckRadius: Math.max(0.055, doc.neck.startRadius),
          torsoHeight: doc.torso.length,
          pelvisHeight: doc.belly.length,
        }
      );
      const capeNode = capeBuilt.pieces[0]?.group ?? capeBuilt.root;
      capeNode.position.set(0, torsoTopY * 0.94, 0);
      bg.add(capeNode);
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


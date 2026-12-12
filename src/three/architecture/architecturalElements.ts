import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { PlayerBuiltPiece, SurfaceDetailPoint, SurfaceDetailStroke } from '../../types/maker';
import { COTTAGE_PIECE_BY_ID } from '../../data/cottageBuildingCatalog';
import { createOrganicStoneBoxGeometry, WORLD_TEX_TILE_METERS } from './buildingBlocks';

function mulberry32(seed: number): () => number {
  let a = (seed | 0) >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Pt2 {
  x: number;
  y: number;
}

function clipPolygonHalfPlane(
  poly: Pt2[],
  insideFn: (p: Pt2) => number
): Pt2[] {
  if (poly.length === 0) return [];
  const out: Pt2[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const da = insideFn(a);
    const db = insideFn(b);
    const aIn = da >= -1e-6;
    const bIn = db >= -1e-6;
    if (aIn && bIn) {
      out.push(b);
    } else if (aIn && !bIn) {
      const t = da / (da - db || 1e-8);
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    } else if (!aIn && bIn) {
      const t = da / (da - db || 1e-8);
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      out.push(b);
    }
  }
  return out;
}

/**
 * Builds an exact 90°-corner mitered diagonal beam prism that clips cleanly against the
 * bounding bay rectangle [-bayW/2..+bayW/2] x [0..bayH] so horizontal/vertical end cuts
 * sit completely flush inside wall corners (no protruding triangular ears) and +45° / -45°
 * beams intersect into a clean X.
 */
export function buildMiteredDiagonalBeamGeometry(
  bayW: number,
  bayH: number,
  thickness: number,
  depth: number,
  flip = false
): THREE.BufferGeometry {
  const hw = Math.max(0.25, bayW * 0.5);
  const hh = Math.max(0.25, bayH * 0.5);
  const halfT = Math.max(0.035, thickness * 0.5);
  const hz = Math.max(0.03, depth * 0.5);

  const x0 = -hw;
  const y0 = flip ? hh : -hh;
  const x1 = hw;
  const y1 = flip ? -hh : hh;
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const ux = dx / len;
  const uy = dy / len;
  const pad = len + Math.max(hw, hh) * 2;

  // Over-long oriented strip polygon around diagonal centerline
  let poly: Pt2[] = [
    { x: -ux * pad - nx * halfT, y: -uy * pad - ny * halfT },
    { x: ux * pad - nx * halfT, y: uy * pad - ny * halfT },
    { x: ux * pad + nx * halfT, y: uy * pad + ny * halfT },
    { x: -ux * pad + nx * halfT, y: -uy * pad + ny * halfT },
  ];

  // Sutherland-Hodgman clip against exact rectangular wall bay
  poly = clipPolygonHalfPlane(poly, (p) => p.x + hw);
  poly = clipPolygonHalfPlane(poly, (p) => hw - p.x);
  poly = clipPolygonHalfPlane(poly, (p) => p.y + hh);
  poly = clipPolygonHalfPlane(poly, (p) => hh - p.y);

  // Deduplicate tiny adjacent clip points
  const clean: Pt2[] = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const prev = clean[clean.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > 1e-4) {
      clean.push(p);
    }
  }
  if (clean.length >= 3 && Math.hypot(clean[0].x - clean[clean.length - 1].x, clean[0].y - clean[clean.length - 1].y) <= 1e-4) {
    clean.pop();
  }
  if (clean.length < 3) {
    return new THREE.BoxGeometry(bayW, thickness, depth);
  }

  // Ensure CCW winding
  let area2 = 0;
  for (let i = 0; i < clean.length; i++) {
    const a = clean[i];
    const b = clean[(i + 1) % clean.length];
    area2 += a.x * b.y - b.x * a.y;
  }
  if (area2 < 0) clean.reverse();

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  const pushTri = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    nxVal: number, nyVal: number, nzVal: number,
    uA: number, vA: number,
    uB: number, vB: number,
    uC: number, vC: number
  ) => {
    positions.push(ax, ay + hh, az, bx, by + hh, bz, cx, cy + hh, cz);
    normals.push(nxVal, nyVal, nzVal, nxVal, nyVal, nzVal, nxVal, nyVal, nzVal);
    uvs.push(uA, vA, uB, vB, uC, vC);
  };

  // Helper: map 2D point along beam axis so wood grain flows along diagonal beam length
  const beamUV = (x: number, y: number): [number, number] => {
    const along = x * ux + y * uy;
    const across = x * nx + y * ny;
    return [along / WORLD_TEX_TILE_METERS, across / WORLD_TEX_TILE_METERS];
  };

  // Front (+hz) and Back (-hz) convex fans
  const p0 = clean[0];
  const [u0, v0] = beamUV(p0.x, p0.y);
  for (let i = 1; i < clean.length - 1; i++) {
    const p1 = clean[i];
    const p2 = clean[i + 1];
    const [u1, v1] = beamUV(p1.x, p1.y);
    const [u2, v2] = beamUV(p2.x, p2.y);
    pushTri(p0.x, p0.y, hz, p1.x, p1.y, hz, p2.x, p2.y, hz, 0, 0, 1, u0, v0, u1, v1, u2, v2);
    pushTri(p0.x, p0.y, -hz, p2.x, p2.y, -hz, p1.x, p1.y, -hz, 0, 0, -1, u0, v0, u2, v2, u1, v1);
  }

  // Perimeter miter & beam side walls
  for (let i = 0; i < clean.length; i++) {
    const a = clean[i];
    const b = clean[(i + 1) % clean.length];
    const ex = b.x - a.x;
    const ey = b.y - a.y;
    const elen = Math.hypot(ex, ey) || 1;
    // Outward 2D normal for CCW polygon edge (a -> b) is (ey, -ex)
    const snx = ey / elen;
    const sny = -ex / elen;
    const [ua, va] = beamUV(a.x, a.y);
    const [ub, vb] = beamUV(b.x, b.y);
    const uzFront = hz / WORLD_TEX_TILE_METERS;
    const uzBack = -hz / WORLD_TEX_TILE_METERS;
    pushTri(a.x, a.y, hz, a.x, a.y, -hz, b.x, b.y, -hz, snx, sny, 0, ua, uzFront, ua, uzBack, ub, uzBack);
    pushTri(a.x, a.y, hz, b.x, b.y, -hz, b.x, b.y, hz, snx, sny, 0, ua, uzFront, ub, uzBack, ub, uzFront);
    void va;
    void vb;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds any of the 13 modular Architectural Elements covering Woodland Cottage, Storybook Slate,
 * Forest Timber, and Blacksmith Iron styles, with live resizing, flip/mirror & wall depth offset.
 */
export function buildArchitecturalElementGroup(
  piece: PlayerBuiltPiece,
  mat: THREE.Material,
  ironMat: THREE.Material,
  stoneAccentMat: THREE.Material,
  seed: number
): THREE.Group | null {
  const def = COTTAGE_PIECE_BY_ID[piece.pieceId];
  if (!def || def.category !== 'elements') return null;

  const root = new THREE.Group();
  const content = new THREE.Group();
  content.position.z = piece.depthOffset ?? 0;
  root.add(content);

  const w = Math.max(0.25, piece.customDimensions?.width ?? def.footprint[0]);
  const h = Math.max(0.14, piece.customDimensions?.height ?? def.footprint[1]);
  const d = Math.max(0.06, piece.customDimensions?.length ?? def.footprint[2]);
  const thick = THREE.MathUtils.clamp(piece.beamThickness ?? 0.16, 0.08, 0.42);
  const flip = Boolean(piece.flipElement);
  const rand = mulberry32(seed);

  switch (piece.pieceId) {
    case 'wallBeamHorizontal': {
      const beamH = Math.max(0.1, piece.customDimensions?.height ?? thick);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(w, beamH, d, 6, 2, 2), mat);
      beam.position.set(0, beamH * 0.5, 0);
      beam.userData.usePlanarMeterUV = true;
      content.add(beam);

      // End chamfer stops & forged iron bolt heads
      if (w >= 0.65) {
        const pegGeo = new THREE.CylinderGeometry(0.022, 0.022, d + 0.028, 6);
        pegGeo.rotateX(Math.PI / 2);
        for (const sx of [-1, 1]) {
          const bolt = new THREE.Mesh(pegGeo, ironMat);
          bolt.position.set(sx * (w * 0.5 - 0.1), beamH * 0.5, 0);
          bolt.userData.noUvNormalize = true;
          content.add(bolt);
        }
      }
      return root;
    }

    case 'wallBeamVertical': {
      const beamW = Math.max(0.1, piece.customDimensions?.width ?? thick);
      const post = new THREE.Mesh(new THREE.BoxGeometry(beamW, h, d, 2, 6, 2), mat);
      post.position.set(0, h * 0.5, 0);
      post.userData.usePlanarMeterUV = true;
      content.add(post);

      if (h >= 0.7) {
        const boltGeo = new THREE.CylinderGeometry(0.022, 0.022, d + 0.028, 6);
        boltGeo.rotateX(Math.PI / 2);
        for (const fy of [0.14, h - 0.14]) {
          const bolt = new THREE.Mesh(boltGeo, ironMat);
          bolt.position.set(0, fy, 0);
          bolt.userData.noUvNormalize = true;
          content.add(bolt);
        }
      }
      return root;
    }

    case 'wallBeamDiagonal': {
      const diagGeo = buildMiteredDiagonalBeamGeometry(w, h, thick, d, flip);
      const diagMesh = new THREE.Mesh(diagGeo, mat);
      diagMesh.userData.noUvNormalize = true;
      content.add(diagMesh);

      // Subtle oak tenon pegs near upper and lower miter ends
      const pegGeo = new THREE.CylinderGeometry(0.018, 0.018, d + 0.022, 6);
      pegGeo.rotateX(Math.PI / 2);
      const pegOffX = Math.max(0.08, w * 0.5 - thick * 0.65);
      const pegOffY = Math.max(0.08, h * 0.5 - thick * 0.65);
      const dir = flip ? -1 : 1;
      const p1 = new THREE.Mesh(pegGeo, ironMat);
      p1.position.set(-pegOffX, h * 0.5 - dir * pegOffY, 0);
      p1.userData.noUvNormalize = true;
      const p2 = new THREE.Mesh(pegGeo, ironMat);
      p2.position.set(pegOffX, h * 0.5 + dir * pegOffY, 0);
      p2.userData.noUvNormalize = true;
      content.add(p1, p2);
      return root;
    }

    case 'wallBeamXBrace': {
      const gA = buildMiteredDiagonalBeamGeometry(w, h, thick * 0.92, d * 0.94, false);
      const gB = buildMiteredDiagonalBeamGeometry(w, h, thick * 0.92, d, true);
      const mA = new THREE.Mesh(gA, mat);
      mA.userData.noUvNormalize = true;
      const mB = new THREE.Mesh(gB, mat);
      mB.userData.noUvNormalize = true;
      content.add(mA, mB);

      // Forged iron center cross-boss & rivet pin where beams meet
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(thick * 0.72, thick * 0.78, 0.04, 8), ironMat);
      plate.rotation.x = Math.PI / 2;
      plate.position.set(0, h * 0.5, d * 0.5 + 0.015);
      plate.userData.noUvNormalize = true;
      const rivet = new THREE.Mesh(new THREE.SphereGeometry(thick * 0.25, 8, 6), ironMat);
      rivet.position.set(0, h * 0.5, d * 0.5 + 0.036);
      rivet.userData.noUvNormalize = true;
      content.add(plate, rivet);
      return root;
    }

    case 'curvedKneeBrace': {
      // Sculpted curved corbel brace fitting cleanly into an upper corner; flip mirrors left/right
      const shape = new THREE.Shape();
      const sgn = flip ? -1 : 1;
      shape.moveTo(0, h);
      shape.lineTo(sgn * w, h);
      shape.lineTo(sgn * w, h - thick * 0.75);
      shape.quadraticCurveTo(sgn * w * 0.32, h * 0.56, sgn * thick * 0.75, 0);
      shape.lineTo(0, 0);
      shape.closePath();

      const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
        depth: d,
        bevelEnabled: true,
        bevelSegments: 2,
        steps: 1,
        bevelSize: 0.012,
        bevelThickness: 0.012,
      });
      extrudeGeo.translate(0, 0, -d * 0.5);
      const braceMesh = new THREE.Mesh(extrudeGeo, mat);
      braceMesh.userData.usePlanarMeterUV = true;
      content.add(braceMesh);

      const pinGeo = new THREE.CylinderGeometry(0.02, 0.02, d + 0.035, 6);
      pinGeo.rotateX(Math.PI / 2);
      const pinTop = new THREE.Mesh(pinGeo, ironMat);
      pinTop.position.set(sgn * w * 0.65, h - thick * 0.35, 0);
      pinTop.userData.noUvNormalize = true;
      const pinBot = new THREE.Mesh(pinGeo, ironMat);
      pinBot.position.set(sgn * thick * 0.38, h * 0.28, 0);
      pinBot.userData.noUvNormalize = true;
      content.add(pinTop, pinBot);
      return root;
    }

    case 'stoneCornerQuoin': {
      const courses = Math.max(4, Math.round(h / 0.34));
      const courseH = h / courses;
      const cornerDir = flip ? -1 : 1;
      for (let i = 0; i < courses; i++) {
        const isLong = i % 2 === 0;
        const bw = isLong ? w : w * 0.64;
        const bd = isLong ? d * 0.72 : d;
        const blockGeo = createOrganicStoneBoxGeometry(bw, courseH * 0.94, bd, 1, 1, 1, 0.32, seed + i * 13, 0.035);
        const block = new THREE.Mesh(blockGeo, mat);
        block.position.set(
          cornerDir * (bw * 0.5 - w * 0.5) * 0.45,
          courseH * (i + 0.5),
          0
        );
        block.userData.noUvNormalize = true;
        content.add(block);
      }
      return root;
    }

    case 'stoneWindowArch': {
      const count = 7;
      const spanR = w * 0.46;
      const stoneH = Math.max(0.18, h * 0.52);
      for (let i = 0; i < count; i++) {
        const t = i / (count - 1);
        const theta = Math.PI * (0.08 + t * 0.84);
        const isKeystone = i === 3;
        const vw = (w / count) * (isKeystone ? 1.18 : 0.96);
        const vh = stoneH * (isKeystone ? 1.24 : 1.0);
        const vd = d * (isKeystone ? 1.16 : 1.0);
        const wedgeGeo = createOrganicStoneBoxGeometry(vw, vh, vd, 1, 1, 1, 0.28, seed + i * 19, 0.028);
        const wedge = new THREE.Mesh(wedgeGeo, isKeystone ? mat : stoneAccentMat);
        wedge.position.set(
          -Math.cos(theta) * spanR,
          Math.sin(theta) * (h * 0.74) + 0.05,
          isKeystone ? 0.025 : 0
        );
        wedge.rotation.z = theta - Math.PI / 2;
        wedge.userData.noUvNormalize = true;
        content.add(wedge);
      }
      return root;
    }

    case 'windowLedgeSill': {
      const sillH = Math.max(0.09, h * 0.45);
      const sillGeo = createOrganicStoneBoxGeometry(w, sillH, d, 1, 1, 1, 0.22, seed, 0.025);
      const sill = new THREE.Mesh(sillGeo, mat);
      sill.position.set(0, h - sillH * 0.5, d * 0.25);
      sill.userData.noUvNormalize = true;
      content.add(sill);

      // Twin carved brackets underneath ledge
      const corbelH = Math.max(0.08, h - sillH);
      const corbelGeo = createOrganicStoneBoxGeometry(0.16, corbelH + 0.04, d * 0.72, 1, 1, 1, 0.24, seed + 11, 0.02);
      for (const sx of [-1, 1]) {
        const corbel = new THREE.Mesh(corbelGeo, stoneAccentMat);
        corbel.position.set(sx * (w * 0.34), corbelH * 0.5, d * 0.14);
        corbel.userData.noUvNormalize = true;
        content.add(corbel);
      }
      return root;
    }

    case 'shuttersPairElement': {
      const leafW = Math.max(0.24, w * 0.28);
      const gap = Math.max(0.35, w - leafW * 2);
      const leafAngle = flip ? 0.48 : 0.08;
      for (const side of [-1, 1]) {
        const pivot = new THREE.Group();
        pivot.position.set(side * (gap * 0.5 + leafW * 0.5), h * 0.5, 0.03);
        pivot.rotation.y = side * leafAngle;

        // Vertical planks
        const plankCount = 3;
        const pw = (leafW - 0.02) / plankCount;
        for (let p = 0; p < plankCount; p++) {
          const plank = new THREE.Mesh(new THREE.BoxGeometry(pw * 0.92, h, d * 0.42, 1, 4, 1), mat);
          plank.position.set(-leafW * 0.5 + pw * (p + 0.5), 0, 0);
          plank.userData.usePlanarMeterUV = true;
          pivot.add(plank);
        }

        // Cross ledges + diagonal brace
        for (const ly of [-h * 0.32, h * 0.32]) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(leafW * 0.96, 0.085, d * 0.68), mat);
          rail.position.set(0, ly, d * 0.12);
          rail.userData.usePlanarMeterUV = true;
          pivot.add(rail);

          const strap = new THREE.Mesh(new THREE.BoxGeometry(leafW * 0.55, 0.04, d * 0.78), ironMat);
          strap.position.set(-side * leafW * 0.2, ly, d * 0.16);
          strap.userData.noUvNormalize = true;
          pivot.add(strap);
        }

        const diagLen = Math.hypot(leafW * 0.78, h * 0.58);
        const brace = new THREE.Mesh(new THREE.BoxGeometry(diagLen, 0.07, d * 0.64), mat);
        brace.position.set(0, 0, d * 0.11);
        brace.rotation.z = side * Math.atan2(h * 0.58, leafW * 0.78);
        brace.userData.usePlanarMeterUV = true;
        pivot.add(brace);

        content.add(pivot);
      }
      return root;
    }

    case 'scallopedEaveTrim': {
      const topBoard = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.48, d, 6, 1, 1), mat);
      topBoard.position.set(0, h * 0.76, 0);
      topBoard.userData.usePlanarMeterUV = true;
      content.add(topBoard);

      const teeth = Math.max(4, Math.round(w / 0.24));
      const toothW = w / teeth;
      const toothGeo = new THREE.CylinderGeometry(toothW * 0.42, toothW * 0.14, h * 0.56, 6);
      if (flip) toothGeo.rotateZ(Math.PI);
      for (let i = 0; i < teeth; i++) {
        const tx = -w * 0.5 + toothW * (i + 0.5);
        const tooth = new THREE.Mesh(toothGeo, mat);
        tooth.position.set(tx, h * 0.28, 0);
        tooth.scale.set(1, 1, Math.max(0.35, (d * 0.75) / (toothW * 0.8)));
        tooth.userData.usePlanarMeterUV = true;
        content.add(tooth);
      }
      return root;
    }

    case 'ironWallStrap': {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(w, thick * 0.52, d * 0.65), mat);
      bar.position.set(0, h * 0.5, 0);
      bar.rotation.z = flip ? Math.PI / 2 : 0;
      bar.userData.noUvNormalize = true;
      content.add(bar);

      // Forged S-scroll finial curls + rivets
      const curlGeo = new THREE.TorusGeometry(thick * 0.45, thick * 0.12, 6, 14, Math.PI * 1.45);
      for (const sx of [-1, 1]) {
        const curl = new THREE.Mesh(curlGeo, mat);
        const offsetX = sx * (w * 0.44);
        curl.position.set(
          flip ? 0 : offsetX,
          h * 0.5 + (flip ? offsetX : 0),
          d * 0.22
        );
        curl.rotation.z = (sx > 0 ? 0 : Math.PI) + (flip ? Math.PI / 2 : 0);
        curl.userData.noUvNormalize = true;
        content.add(curl);

        const rivet = new THREE.Mesh(new THREE.SphereGeometry(thick * 0.16, 6, 6), ironMat);
        rivet.position.set(
          flip ? 0 : sx * (w * 0.24),
          h * 0.5 + (flip ? sx * (w * 0.24) : 0),
          d * 0.45
        );
        rivet.userData.noUvNormalize = true;
        content.add(rivet);
      }
      return root;
    }

    case 'logEndBracket': {
      const logRadius = Math.max(0.09, Math.min(w, h) * 0.34);
      const logLen = Math.max(0.35, d);
      const logGeo = new THREE.CylinderGeometry(logRadius * 0.92, logRadius, logLen, 10);
      logGeo.rotateX(Math.PI / 2);
      const log = new THREE.Mesh(logGeo, mat);
      log.position.set(0, h * 0.62, logLen * 0.18);
      log.userData.usePlanarMeterUV = true;
      content.add(log);

      // Angled lower support strut + iron band
      const strutLen = Math.hypot(h * 0.52, logLen * 0.55);
      const strut = new THREE.Mesh(new THREE.BoxGeometry(logRadius * 0.9, strutLen, logRadius * 0.9), mat);
      strut.position.set(0, h * 0.28, logLen * 0.12);
      strut.rotation.x = flip ? -0.68 : 0.68;
      strut.userData.usePlanarMeterUV = true;
      content.add(strut);

      const collar = new THREE.Mesh(new THREE.TorusGeometry(logRadius * 1.03, 0.022, 6, 12), ironMat);
      collar.position.set(0, h * 0.62, logLen * 0.48);
      collar.userData.noUvNormalize = true;
      content.add(collar);
      return root;
    }

    case 'roofRidgeFinial': {
      const baseBlock = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, h * 0.22, w * 0.72), mat);
      baseBlock.position.set(0, h * 0.11, 0);
      baseBlock.userData.usePlanarMeterUV = true;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.11, w * 0.19, h * 0.56, 8), mat);
      shaft.position.set(0, h * 0.48, 0);
      shaft.userData.usePlanarMeterUV = true;
      const orb = new THREE.Mesh(new THREE.SphereGeometry(w * 0.22, 10, 8), ironMat);
      orb.position.set(0, h * 0.78, 0);
      orb.userData.noUvNormalize = true;
      const spire = new THREE.Mesh(new THREE.ConeGeometry(w * 0.1, h * 0.26, 8), ironMat);
      spire.position.set(0, h * 0.94, 0);
      spire.userData.noUvNormalize = true;
      content.add(baseBlock, shaft, orb, spire);

      if (flip) {
        const vaneBar = new THREE.Mesh(new THREE.BoxGeometry(w * 1.25, 0.032, 0.032), ironMat);
        vaneBar.position.set(0, h * 0.85, 0);
        vaneBar.userData.noUvNormalize = true;
        content.add(vaneBar);
      }
      void rand;
      return root;
    }

    default:
      return null;
  }
}

// =========================================================================
// POOLED MATERIALS & GEOMETRY GENERATORS FOR 3D FREESTYLE DETAIL BRUSHES
// =========================================================================

const brushPooledMaterials = new Map<string, THREE.MeshStandardMaterial>();

interface BrushMatOptions {
  transparent?: boolean;
  opacity?: number;
  polygonOffsetFactor?: number;
  depthWrite?: boolean;
  physicalWater?: boolean;
}

function getBrushPooledMaterial(
  colorHex: string,
  roughness: number,
  metalness = 0.02,
  opts?: BrushMatOptions
): THREE.MeshStandardMaterial {
  const po = opts?.polygonOffsetFactor ?? 0;
  const tr = opts?.transparent ? 1 : 0;
  const op = opts?.opacity ?? 1;
  const dw = opts?.depthWrite === false ? 0 : 1;
  const pw = opts?.physicalWater ? 1 : 0;
  const key = `${colorHex}|${roughness.toFixed(2)}|${metalness.toFixed(2)}|${po}|${tr}|${op.toFixed(2)}|${dw}|${pw}`;
  let mat = brushPooledMaterials.get(key);
  if (!mat) {
    if (opts?.physicalWater) {
      mat = new THREE.MeshPhysicalMaterial({
        color: colorHex,
        roughness,
        metalness,
        clearcoat: 1.0,
        clearcoatRoughness: 0.02,
        envMapIntensity: 1.65,
        transparent: Boolean(opts.transparent),
        opacity: op,
        depthWrite: opts.depthWrite ?? false,
        polygonOffset: po !== 0,
        polygonOffsetFactor: po,
        polygonOffsetUnits: po,
      });
    } else {
      mat = new THREE.MeshStandardMaterial({
        color: colorHex,
        roughness,
        metalness,
        transparent: Boolean(opts?.transparent),
        opacity: op,
        depthWrite: opts?.depthWrite ?? !opts?.transparent,
        polygonOffset: po !== 0,
        polygonOffsetFactor: po,
        polygonOffsetUnits: po,
      });
    }
    mat.userData.isSharedPooledMaterial = true;
    brushPooledMaterials.set(key, mat);
  }
  return mat;
}

const brushTemplateGeos: Record<string, THREE.BufferGeometry> = {};

function getMossClumpTemplate(): THREE.BufferGeometry {
  if (!brushTemplateGeos.mossClump) {
    const geo = new THREE.IcosahedronGeometry(1, 1);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const bump = 1 + 0.22 * Math.sin(x * 7.3 + y * 5.9) * Math.cos(z * 6.7);
      // Flatten underside slightly so moss sits snug against walls & stone
      const ySculpt = y < 0 ? y * 0.42 : y * 0.78 * bump;
      pos.setXYZ(i, x * bump, ySculpt, z * bump);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    const nonIdx = geo.toNonIndexed();
    geo.dispose();
    nonIdx.deleteAttribute('uv');
    nonIdx.userData.isSharedPooledGeometry = true;
    brushTemplateGeos.mossClump = nonIdx;
  }
  return brushTemplateGeos.mossClump;
}

function getIvyLeafTemplate(): THREE.BufferGeometry {
  if (!brushTemplateGeos.ivyLeaf) {
    // 5-lobed organic ivy leaf plate extruded slightly for 3D crisp silhouettes
    const s = new THREE.Shape();
    s.moveTo(0, -0.45);
    s.lineTo(-0.48, -0.15);
    s.lineTo(-0.56, 0.22);
    s.lineTo(-0.22, 0.24);
    s.lineTo(0, 0.62);
    s.lineTo(0.22, 0.24);
    s.lineTo(0.56, 0.22);
    s.lineTo(0.48, -0.15);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, {
      depth: 0.055,
      bevelEnabled: false,
    });
    g.translate(0, 0, -0.025);
    const nonIdx = g.toNonIndexed();
    g.dispose();
    nonIdx.deleteAttribute('uv');
    nonIdx.userData.isSharedPooledGeometry = true;
    brushTemplateGeos.ivyLeaf = nonIdx;
  }
  return brushTemplateGeos.ivyLeaf;
}

function getWeedBladeTemplate(): THREE.BufferGeometry {
  if (!brushTemplateGeos.weedBlade) {
    // Bent 2-segment tapered 3D grass blade (origin at bottom center y=0)
    const positions = new Float32Array([
      // Lower half front & back thickness
      -0.16, 0.0, 0.0,   0.16, 0.0, 0.0,   0.1, 0.55, 0.1,
      -0.16, 0.0, 0.0,   0.1, 0.55, 0.1,  -0.1, 0.55, 0.1,
      // Upper tip curving outward
      -0.1, 0.55, 0.1,   0.1, 0.55, 0.1,   0.0, 1.05, 0.28,
      // Back side normals
      0.16, 0.0, 0.0,   -0.16, 0.0, 0.0,   0.1, 0.55, 0.1,
      -0.16, 0.0, 0.0,  -0.1, 0.55, 0.1,   0.1, 0.55, 0.1,
      0.1, 0.55, 0.1,   -0.1, 0.55, 0.1,   0.0, 1.05, 0.28,
    ]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.computeVertexNormals();
    g.userData.isSharedPooledGeometry = true;
    brushTemplateGeos.weedBlade = g;
  }
  return brushTemplateGeos.weedBlade;
}

function getChipShardTemplate(): THREE.BufferGeometry {
  if (!brushTemplateGeos.chipShard) {
    const g = new THREE.DodecahedronGeometry(1, 0);
    const nonIdx = g.toNonIndexed();
    g.dispose();
    nonIdx.deleteAttribute('uv');
    nonIdx.userData.isSharedPooledGeometry = true;
    brushTemplateGeos.chipShard = nonIdx;
  }
  return brushTemplateGeos.chipShard;
}

/**
 * Smooth, lush semi-rounded organic grass pillow mound template (NOT thin blades).
 * Overlapping clusters form soft raised meadow-turf clumps down the center of dirt paths.
 */
function getGrassPatchLobeTemplate(): THREE.BufferGeometry {
  if (!brushTemplateGeos.grassPatchLobe) {
    const geo = new THREE.IcosahedronGeometry(1, 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const horizWave =
        1.0 +
        0.14 * Math.sin(x * 3.1 + z * 2.6) +
        0.08 * Math.cos(x * 5.2 - z * 4.4) +
        0.04 * Math.sin((x - z) * 7.8);
      const topMicro = 1.0 + 0.05 * Math.sin(x * 9.5 + z * 8.1);
      // Grounded flat underside + soft rounded cushion crown
      const ySculpt = y < 0 ? y * 0.24 : Math.pow(y, 0.84) * 0.78 * topMicro;
      pos.setXYZ(i, x * horizWave, ySculpt, z * horizWave);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    const nonIdx = geo.toNonIndexed();
    geo.dispose();
    nonIdx.deleteAttribute('uv');
    nonIdx.userData.isSharedPooledGeometry = true;
    brushTemplateGeos.grassPatchLobe = nonIdx;
  }
  return brushTemplateGeos.grassPatchLobe;
}

/**
 * Three distinct small imperfect river/road pebble templates — asymmetric, organically
 * worn, and slightly flattened on the bottom so they rest naturally on paths & ground.
 */
function getPebbleTemplates(): THREE.BufferGeometry[] {
  const keys = ['pebbleA', 'pebbleB', 'pebbleC'] as const;
  const out: THREE.BufferGeometry[] = [];
  for (let k = 0; k < keys.length; k++) {
    const key = keys[k];
    if (!brushTemplateGeos[key]) {
      const geo = new THREE.IcosahedronGeometry(1, 1);
      const pos = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        let x = pos.getX(i);
        let y = pos.getY(i);
        let z = pos.getZ(i);
        if (k === 0) {
          // Asymmetric river pebble
          const d = 1 + 0.16 * Math.sin(x * 3.4 + z * 2.1) - 0.11 * Math.cos(y * 4.2 + x * 2.8);
          x = x * 1.18 * d + 0.08 * z * z;
          z = z * 0.86 * d;
          y = y < 0 ? y * 0.42 : y * 0.72 * (1 + 0.08 * Math.sin(x * 4.5));
        } else if (k === 1) {
          // Slightly pinched kidney-bean gravel nugget
          const d = 1 + 0.19 * Math.cos(x * 2.9 - z * 3.7) + 0.09 * Math.sin(z * 5.1);
          x = x * 0.96 * d;
          z = z * 1.22 * d - 0.12 * Math.abs(x);
          y = y < 0 ? y * 0.46 : y * 0.68 * d;
        } else {
          // Low worn angular-rounded path chip pebble
          const d = 1 + 0.22 * Math.sin(x * 4.1 + y * 2.3) * Math.cos(z * 3.3);
          x = x * 1.08 * d;
          z = z * 0.94 * d;
          y = y < 0 ? y * 0.36 : y * 0.58 * (1 - 0.12 * x);
        }
        pos.setXYZ(i, x, y, z);
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
      const nonIdx = geo.toNonIndexed();
      geo.dispose();
      nonIdx.deleteAttribute('uv');
      nonIdx.userData.isSharedPooledGeometry = true;
      brushTemplateGeos[key] = nonIdx;
    }
    out.push(brushTemplateGeos[key]);
  }
  return out;
}

// -------------------------------------------------------------------------
// WORLD-SPACE POWER-DIAGRAM (WEIGHTED VORONOI) COBBLESTONE ENGINE
// Guarantees 100% non-overlapping, organic multi-size complete cobblestones
// (large worn cobbles + smaller filler stones tucked cleanly in between)
// with zero partially clipped rocks even across separate painted strokes.
// -------------------------------------------------------------------------
const COBBLE_GRID_CELL = 0.34;

function hashCobbleCell(gx: number, gz: number, salt: number): number {
  let h = Math.imul(gx, 374761393) ^ Math.imul(gz, 668265263) ^ Math.imul(salt, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

interface CobbleSeed {
  x: number;
  z: number;
  w2: number;
  isSmall: boolean;
}

function getCobbleSeed(gx: number, gz: number): CobbleSeed {
  const jx = 0.15 + hashCobbleCell(gx, gz, 1) * 0.7;
  const jz = 0.15 + hashCobbleCell(gx, gz, 2) * 0.7;
  const checker = ((gx + gz) & 1) !== 0;
  const hSmall = hashCobbleCell(gx, gz, 3);
  const isSmall = checker ? hSmall < 0.64 : hSmall < 0.24;
  const hRad = hashCobbleCell(gx, gz, 4);
  const rad = isSmall ? 0.105 + hRad * 0.048 : 0.205 + hRad * 0.056;
  return {
    x: (gx + jx) * COBBLE_GRID_CELL,
    z: (gz + jz) * COBBLE_GRID_CELL,
    w2: rad * rad,
    isSmall,
  };
}

/**
 * Clips a 2D polygon against half-plane: x * nx + z * nz <= dMax
 */
function clipPolyHalfPlane(
  poly: Array<[number, number]>,
  nx: number,
  nz: number,
  dMax: number
): Array<[number, number]> {
  const n = poly.length;
  if (n < 3) return [];
  const out: Array<[number, number]> = [];
  let prev = poly[n - 1];
  let prevVal = prev[0] * nx + prev[1] * nz - dMax;
  for (let i = 0; i < n; i++) {
    const curr = poly[i];
    const currVal = curr[0] * nx + curr[1] * nz - dMax;
    const prevIn = prevVal <= 0;
    const currIn = currVal <= 0;
    if (prevIn && currIn) {
      out.push(curr);
    } else if (prevIn && !currIn) {
      const t = prevVal / (prevVal - currVal);
      out.push([prev[0] + (curr[0] - prev[0]) * t, prev[1] + (curr[1] - prev[1]) * t]);
    } else if (!prevIn && currIn) {
      const t = prevVal / (prevVal - currVal);
      out.push([prev[0] + (curr[0] - prev[0]) * t, prev[1] + (curr[1] - prev[1]) * t]);
      out.push(curr);
    }
    prev = curr;
    prevVal = currVal;
  }
  return out;
}

interface ComputedCobblePolygon {
  key: string;
  cx: number;
  cz: number;
  area: number;
  isSmall: boolean;
  ring: Array<[number, number]>;
}

function computeCobbleCellPolygon(gx: number, gz: number): ComputedCobblePolygon | null {
  const seed = getCobbleSeed(gx, gz);
  const halfGap = 0.014 + hashCobbleCell(gx, gz, 5) * 0.0055;
  const bound = COBBLE_GRID_CELL * 1.45;
  let poly: Array<[number, number]> = [
    [seed.x - bound, seed.z - bound],
    [seed.x + bound, seed.z - bound],
    [seed.x + bound, seed.z + bound],
    [seed.x - bound, seed.z + bound],
  ];

  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      if (dx === 0 && dz === 0) continue;
      const nb = getCobbleSeed(gx + dx, gz + dz);
      const vx = nb.x - seed.x;
      const vz = nb.z - seed.z;
      const dist = Math.hypot(vx, vz);
      if (dist < 1e-4) continue;
      const ux = vx / dist;
      const uz = vz / dist;
      const tMid = (dist * dist + seed.w2 - nb.w2) / (2 * dist);
      const tClip = tMid - halfGap;
      const dMax = seed.x * ux + seed.z * uz + tClip;
      poly = clipPolyHalfPlane(poly, ux, uz, dMax);
      if (poly.length < 3) return null;
    }
  }

  // Compute signed area & centroid
  let signed2A = 0;
  let cx = 0;
  let cz = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, z0] = poly[i];
    const [x1, z1] = poly[(i + 1) % poly.length];
    const cross = x0 * z1 - x1 * z0;
    signed2A += cross;
    cx += (x0 + x1) * cross;
    cz += (z0 + z1) * cross;
  }
  const area = Math.abs(signed2A) * 0.5;
  if (area < 0.0044) return null;
  cx /= 3 * signed2A;
  cz /= 3 * signed2A;

  // Ensure consistent orientation where signed2A < 0 (CCW looking down +Y in Three.js XZ)
  if (signed2A > 0) {
    poly.reverse();
  }

  // Gently round polygon corners (pullback 24%) so stones stay distinctly irregular cobblestone-shaped, NOT ovals
  const rounded: Array<[number, number]> = [];
  const pn = poly.length;
  for (let i = 0; i < pn; i++) {
    const prev = poly[(i + pn - 1) % pn];
    const curr = poly[i];
    const next = poly[(i + 1) % pn];
    const dPrev = Math.hypot(curr[0] - prev[0], curr[1] - prev[1]);
    const dNext = Math.hypot(next[0] - curr[0], next[1] - curr[1]);
    if (dPrev < 0.006 || dNext < 0.006) {
      rounded.push(curr);
      continue;
    }
    const pull = Math.min(dPrev * 0.25, dNext * 0.25, 0.036);
    const qInX = curr[0] + ((prev[0] - curr[0]) / dPrev) * pull;
    const qInZ = curr[1] + ((prev[1] - curr[1]) / dPrev) * pull;
    const qOutX = curr[0] + ((next[0] - curr[0]) / dNext) * pull;
    const qOutZ = curr[1] + ((next[1] - curr[1]) / dNext) * pull;
    const qMidX = 0.25 * qInX + 0.5 * curr[0] + 0.25 * qOutX;
    const qMidZ = 0.25 * qInZ + 0.5 * curr[1] + 0.25 * qOutZ;
    rounded.push([qInX, qInZ], [qMidX, qMidZ], [qOutX, qOutZ]);
  }

  return {
    key: `${gx},${gz}`,
    cx,
    cz,
    area,
    isSmall: seed.isSmall,
    ring: rounded,
  };
}

function buildCobblestoneBlockGeometry(
  stone: ComputedCobblePolygon,
  gx: number,
  gz: number,
  groundY: number,
  dYdX: number,
  dYdZ: number
): THREE.BufferGeometry {
  const { cx, cz, ring, isSmall } = stone;
  const n = ring.length;
  const stoneH = (isSmall ? 0.02 : 0.027) + hashCobbleCell(gx, gz, 6) * 0.013;
  const domeLift = 0.0035 + hashCobbleCell(gx, gz, 7) * 0.003;

  const surfY = (x: number, z: number) => groundY + (x - cx) * dYdX + (z - cz) * dYdZ;

  // 3 rings (base buried slightly below ground, shoulder, chamfered flat-ish top) + center crown
  const basePts: Array<[number, number, number]> = [];
  const shoulderPts: Array<[number, number, number]> = [];
  const topPts: Array<[number, number, number]> = [];

  for (let i = 0; i < n; i++) {
    const dx = ring[i][0] - cx;
    const dz = ring[i][1] - cz;

    const bx = cx + dx * 1.05;
    const bz = cz + dz * 1.05;
    basePts.push([bx, surfY(bx, bz) - 0.018, bz]);

    const sx = cx + dx * 1.0;
    const sz = cz + dz * 1.0;
    shoulderPts.push([sx, surfY(sx, sz) + stoneH * 0.72, sz]);

    const tx = cx + dx * 0.85;
    const tz = cz + dz * 0.85;
    topPts.push([tx, surfY(tx, tz) + stoneH, tz]);
  }

  const centerPt: [number, number, number] = [cx, groundY + stoneH + domeLift, cz];

  // Each edge contributes: 2 lower side tris + 2 chamfer bevel tris + 1 top fan tri = 5 tris per ring vertex
  const positions = new Float32Array(n * 5 * 9);
  let ptr = 0;
  const pushTri = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number]
  ) => {
    positions[ptr++] = a[0];
    positions[ptr++] = a[1];
    positions[ptr++] = a[2];
    positions[ptr++] = b[0];
    positions[ptr++] = b[1];
    positions[ptr++] = b[2];
    positions[ptr++] = c[0];
    positions[ptr++] = c[1];
    positions[ptr++] = c[2];
  };

  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    // Lower skirt wall (outward normal)
    pushTri(basePts[i], basePts[j], shoulderPts[j]);
    pushTri(basePts[i], shoulderPts[j], shoulderPts[i]);
    // Upper chamfered bevel catching sunlight
    pushTri(shoulderPts[i], shoulderPts[j], topPts[j]);
    pushTri(shoulderPts[i], topPts[j], topPts[i]);
    // Flat-ish slightly pillowed top cap (+Y upward normal)
    pushTri(centerPt, topPts[i], topPts[j]);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a flat ground-conforming organic polygon fan geometry (used for puddle water & damp mud rim).
 */
function buildGroundConformingOrganicDisc(
  cx: number,
  cz: number,
  ringOffsets: Array<[number, number]>,
  scale: number,
  yLift: number,
  fallbackY: number,
  dYdX: number,
  dYdZ: number,
  sampleGroundY?: (x: number, z: number) => number
): THREE.BufferGeometry {
  const n = ringOffsets.length;
  const centerY = (sampleGroundY ? sampleGroundY(cx, cz) : fallbackY) + yLift;
  const ringPts: Array<[number, number, number]> = [];
  for (let i = 0; i < n; i++) {
    const wx = cx + ringOffsets[i][0] * scale;
    const wz = cz + ringOffsets[i][1] * scale;
    // Blend exact terrain height with gentle level-water plane so puddles hug slopes without dipping below ground
    const planeY = fallbackY + (wx - cx) * dYdX + (wz - cz) * dYdZ;
    const rawGroundY = sampleGroundY ? sampleGroundY(wx, wz) : planeY;
    const wy = Math.max(rawGroundY + yLift, planeY + yLift * 0.75);
    ringPts.push([wx, wy, wz]);
  }

  const positions = new Float32Array(n * 9);
  let ptr = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    // Ring is generated with angle increasing in +X->-Z (CCW from +Y), so (center, i, j) faces +Y
    positions[ptr++] = cx;
    positions[ptr++] = centerY;
    positions[ptr++] = cz;
    positions[ptr++] = ringPts[i][0];
    positions[ptr++] = ringPts[i][1];
    positions[ptr++] = ringPts[i][2];
    positions[ptr++] = ringPts[j][0];
    positions[ptr++] = ringPts[j][1];
    positions[ptr++] = ringPts[j][2];
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates an intricate, delicate, non-angular organic paint-peel silhouette Shape
 * (32 smooth scalloped points with gentle bays & curved flaking peninsulas).
 */
function buildDelicatePaintChipShape(rBase: number, rand: () => number): THREE.Shape {
  const count = 32;
  const p1 = rand() * Math.PI * 2;
  const p2 = rand() * Math.PI * 2;
  const p3 = rand() * Math.PI * 2;
  const p4 = rand() * Math.PI * 2;
  const p5 = rand() * Math.PI * 2;
  const elongX = 0.72 + rand() * 0.65;
  const elongY = 1 / Math.sqrt(elongX);
  const rot = rand() * Math.PI * 2;
  const cosR = Math.cos(rot);
  const sinR = Math.sin(rot);

  // Smooth periodic micro-scallop noise around the rim
  const rawScallops: number[] = [];
  for (let i = 0; i < count; i++) {
    rawScallops.push((rand() - 0.5) * 0.14);
  }

  const pts: THREE.Vector2[] = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    // 3-tap box-smooth the micro jitter so edges stay intricate & delicate without harsh sharp spikes
    const micro =
      (rawScallops[(i + count - 1) % count] + rawScallops[i] * 2 + rawScallops[(i + 1) % count]) *
      0.25;
    const harmonic =
      0.74 +
      0.19 * Math.sin(2 * a + p1) +
      0.13 * Math.cos(3 * a + p2) +
      0.09 * Math.sin(5 * a + p3) +
      0.06 * Math.cos(7 * a + p4) +
      0.035 * Math.sin(11 * a + p5) +
      micro;
    const rad = Math.max(0.28, harmonic) * rBase;
    const lx = Math.cos(a) * rad * elongX;
    const ly = Math.sin(a) * rad * elongY;
    pts.push(new THREE.Vector2(lx * cosR - ly * sinR, lx * sinR + ly * cosR));
  }

  const shape = new THREE.Shape();
  // Smooth closed quadratic spline passing through midpoints for refined delicate flaking edges
  const startMid = pts[count - 1].clone().add(pts[0]).multiplyScalar(0.5);
  shape.moveTo(startMid.x, startMid.y);
  for (let i = 0; i < count; i++) {
    const curr = pts[i];
    const next = pts[(i + 1) % count];
    const midX = (curr.x + next.x) * 0.5;
    const midY = (curr.y + next.y) * 0.5;
    shape.quadraticCurveTo(curr.x, curr.y, midX, midY);
  }
  shape.closePath();
  return shape;
}

export interface SurfaceDetailBuildOptions {
  sampleGroundY?: (x: number, z: number) => number;
  excludeCobbleKeys?: ReadonlySet<string>;
  onClaimCobbleKeys?: (keys: string[]) => void;
}

function appendTransformedGeo(
  buckets: Map<THREE.MeshStandardMaterial, THREE.BufferGeometry[]>,
  mat: THREE.MeshStandardMaterial,
  templateGeo: THREE.BufferGeometry,
  matrix: THREE.Matrix4,
  disposeTemplate = false
): void {
  const clone = templateGeo.index ? templateGeo.toNonIndexed() : templateGeo.clone();
  if (clone.hasAttribute('uv')) clone.deleteAttribute('uv');
  if (clone.hasAttribute('color')) clone.deleteAttribute('color');
  clone.applyMatrix4(matrix);
  if (!clone.hasAttribute('normal')) clone.computeVertexNormals();
  let list = buckets.get(mat);
  if (!list) {
    list = [];
    buckets.set(mat, list);
  }
  list.push(clone);
  if (disposeTemplate) {
    templateGeo.dispose();
  }
}

function buildSurfaceTangentFrame(normalVec: THREE.Vector3, outRight: THREE.Vector3, outUp: THREE.Vector3): void {
  const ref = Math.abs(normalVec.y) < 0.85 ? _upRef : _xRef;
  outRight.crossVectors(ref, normalVec).normalize();
  outUp.crossVectors(normalVec, outRight).normalize();
}

const _upRef = new THREE.Vector3(0, 1, 0);
const _xRef = new THREE.Vector3(1, 0, 0);
const _nTmp = new THREE.Vector3();
const _tRight = new THREE.Vector3();
const _tUp = new THREE.Vector3();
const _ptA = new THREE.Vector3();
const _ptB = new THREE.Vector3();
const _segDir = new THREE.Vector3();
const _segPerp = new THREE.Vector3();
const _mTmp = new THREE.Matrix4();
const _qTmp = new THREE.Quaternion();
const _sTmp = new THREE.Vector3();
const _pTmp = new THREE.Vector3();
const _basisMat = new THREE.Matrix4();

/**
 * Generates true 3D multi-part relief geometry for freestyle brush strokes (clump moss, climbing ivy,
 * crevice weeds, 3D relief cracks with lit bevel edges, and fractured chipped gouges) and batches
 * sub-meshes per shared material so each entire painted stroke renders in just 1-4 draw calls.
 */
export function buildSurfaceDetailStrokeMesh(
  stroke: SurfaceDetailStroke,
  options?: SurfaceDetailBuildOptions
): THREE.Group {
  const group = new THREE.Group();
  group.name = `SurfaceDetail_${stroke.kind}_${stroke.id}`;
  if (!stroke.points || stroke.points.length === 0) return group;

  const buckets = new Map<THREE.MeshStandardMaterial, THREE.BufferGeometry[]>();
  const density = THREE.MathUtils.clamp(stroke.density ?? 0.7, 0.25, 1.5);

  if (stroke.kind === 'moss') {
    const mossPalette = [
      getBrushPooledMaterial('#4E6F28', 0.94),
      getBrushPooledMaterial('#5F8232', 0.92),
      getBrushPooledMaterial('#73943E', 0.9),
      getBrushPooledMaterial('#37511C', 0.96),
    ];
    const template = getMossClumpTemplate();
    for (let i = 0; i < stroke.points.length; i++) {
      const pt = stroke.points[i];
      const rand = mulberry32(pt.seed + 17);
      _nTmp.set(pt.normal[0], pt.normal[1], pt.normal[2]).normalize();
      buildSurfaceTangentFrame(_nTmp, _tRight, _tUp);

      const clumpCount = Math.max(3, Math.round((4 + rand() * 3) * density));
      for (let c = 0; c < clumpCount; c++) {
        const ang = rand() * Math.PI * 2;
        const rad = rand() * pt.size * 0.72;
        const offR = Math.cos(ang) * rad;
        const offU = Math.sin(ang) * rad;
        const cushionR = pt.size * (0.2 + rand() * 0.28);
        const cushionH = cushionR * (0.42 + rand() * 0.34);

        _pTmp
          .set(pt.pos[0], pt.pos[1], pt.pos[2])
          .addScaledVector(_tRight, offR)
          .addScaledVector(_tUp, offU)
          .addScaledVector(_nTmp, cushionH * 0.36);

        // Align local Y axis of clump with surface normal so cushions bulge outward off walls & stone
        _basisMat.makeBasis(_tRight, _nTmp, _tUp);
        _qTmp.setFromRotationMatrix(_basisMat);
        const spinQ = new THREE.Quaternion().setFromAxisAngle(_nTmp, rand() * Math.PI * 2);
        _qTmp.premultiply(spinQ);
        _sTmp.set(cushionR * (0.8 + rand() * 0.45), cushionH, cushionR * (0.75 + rand() * 0.45));
        _mTmp.compose(_pTmp, _qTmp, _sTmp);

        const mat = mossPalette[Math.floor(rand() * mossPalette.length)];
        appendTransformedGeo(buckets, mat, template, _mTmp);
      }
    }
  } else if (stroke.kind === 'ivy') {
    const vineMat = getBrushPooledMaterial('#4A3A24', 0.92);
    const leafMats = [
      getBrushPooledMaterial('#2C5E2B', 0.84),
      getBrushPooledMaterial('#3C7634', 0.82),
      getBrushPooledMaterial('#4F8C3D', 0.8),
      getBrushPooledMaterial('#244A24', 0.86),
    ];
    const budMat = getBrushPooledMaterial('#8CA64B', 0.74);
    const leafGeo = getIvyLeafTemplate();
    const budGeo = getMossClumpTemplate();

    // Build continuous 3D woody vine stem along stroke points
    const stemPts: THREE.Vector3[] = [];
    for (let i = 0; i < stroke.points.length; i++) {
      const pt = stroke.points[i];
      _nTmp.set(pt.normal[0], pt.normal[1], pt.normal[2]).normalize();
      const rand = mulberry32(pt.seed + i * 7);
      buildSurfaceTangentFrame(_nTmp, _tRight, _tUp);
      const wiggle = (rand() - 0.5) * 0.04;
      stemPts.push(
        new THREE.Vector3(pt.pos[0], pt.pos[1], pt.pos[2])
          .addScaledVector(_nTmp, 0.028)
          .addScaledVector(_tRight, wiggle)
      );
    }

    if (stemPts.length >= 2) {
      const curve = new THREE.CatmullRomCurve3(stemPts);
      const tubularSegs = Math.min(72, stemPts.length * 4);
      const stemRadius = THREE.MathUtils.clamp(stroke.brushRadius * 0.065, 0.015, 0.036);
      const tubeGeo = new THREE.TubeGeometry(curve, tubularSegs, stemRadius, 5, false);
      _mTmp.identity();
      appendTransformedGeo(buckets, vineMat, tubeGeo, _mTmp, true);
    }

    // Populate lush 3D lobed ivy leaves & tendril offshoots
    for (let i = 0; i < stroke.points.length; i++) {
      const pt = stroke.points[i];
      const rand = mulberry32(pt.seed + 91);
      _nTmp.set(pt.normal[0], pt.normal[1], pt.normal[2]).normalize();
      buildSurfaceTangentFrame(_nTmp, _tRight, _tUp);

      const leafCount = Math.max(3, Math.round((4 + rand() * 3) * density));
      for (let l = 0; l < leafCount; l++) {
        const ang = rand() * Math.PI * 2;
        const spread = rand() * pt.size * 0.78;
        const leafScale = THREE.MathUtils.clamp(pt.size * (0.28 + rand() * 0.26), 0.075, 0.24);
        _pTmp
          .set(pt.pos[0], pt.pos[1], pt.pos[2])
          .addScaledVector(_tRight, Math.cos(ang) * spread)
          .addScaledVector(_tUp, Math.sin(ang) * spread)
          .addScaledVector(_nTmp, 0.03 + rand() * 0.045);

        // Orient leaf front toward surface normal with natural flutter tilt
        _basisMat.makeBasis(_tRight, _tUp, _nTmp);
        _qTmp.setFromRotationMatrix(_basisMat);
        const tiltQ = new THREE.Quaternion().setFromEuler(
          new THREE.Euler((rand() - 0.5) * 0.85, (rand() - 0.5) * 0.75, rand() * Math.PI * 2)
        );
        _qTmp.multiply(tiltQ);
        _sTmp.set(leafScale, leafScale, leafScale);
        _mTmp.compose(_pTmp, _qTmp, _sTmp);

        appendTransformedGeo(
          buckets,
          leafMats[Math.floor(rand() * leafMats.length)],
          leafGeo,
          _mTmp
        );
      }

      if (rand() > 0.6) {
        _pTmp
          .set(pt.pos[0], pt.pos[1], pt.pos[2])
          .addScaledVector(_tRight, (rand() - 0.5) * pt.size * 0.4)
          .addScaledVector(_nTmp, 0.055);
        _qTmp.identity();
        _sTmp.setScalar(0.032 + rand() * 0.02);
        _mTmp.compose(_pTmp, _qTmp, _sTmp);
        appendTransformedGeo(buckets, budMat, budGeo, _mTmp);
      }
    }
  } else if (stroke.kind === 'weeds') {
    const bladeMats = [
      getBrushPooledMaterial('#5A7E32', 0.88),
      getBrushPooledMaterial('#6E933D', 0.86),
      getBrushPooledMaterial('#496A27', 0.9),
      getBrushPooledMaterial('#7F9A44', 0.85),
    ];
    const wildFlowerMat = getBrushPooledMaterial('#EFE6A8', 0.75);
    const bladeGeo = getWeedBladeTemplate();
    const cloverGeo = getMossClumpTemplate();

    for (let i = 0; i < stroke.points.length; i++) {
      const pt = stroke.points[i];
      const rand = mulberry32(pt.seed + 313);
      // Blend toward world-up so weeds sprout naturally upward from ground & cracks
      _nTmp.set(pt.normal[0] * 0.35, Math.max(0.55, pt.normal[1] * 0.35 + 0.65), pt.normal[2] * 0.35).normalize();
      buildSurfaceTangentFrame(_nTmp, _tRight, _tUp);

      const tuftBlades = Math.max(4, Math.round((6 + rand() * 4) * density));
      for (let b = 0; b < tuftBlades; b++) {
        const ang = (b / tuftBlades) * Math.PI * 2 + (rand() - 0.5) * 0.6;
        const off = rand() * pt.size * 0.35;
        const bHeight = pt.size * (0.36 + rand() * 0.42);
        const bWidth = pt.size * (0.14 + rand() * 0.1);

        _pTmp
          .set(pt.pos[0], pt.pos[1], pt.pos[2])
          .addScaledVector(_tRight, Math.cos(ang) * off)
          .addScaledVector(_tUp, Math.sin(ang) * off)
          .addScaledVector(_nTmp, -0.01);

        _basisMat.makeBasis(_tRight, _nTmp, _tUp);
        _qTmp.setFromRotationMatrix(_basisMat);
        const yawQ = new THREE.Quaternion().setFromAxisAngle(_nTmp, ang);
        _qTmp.premultiply(yawQ);
        _sTmp.set(bWidth, bHeight, bWidth);
        _mTmp.compose(_pTmp, _qTmp, _sTmp);

        appendTransformedGeo(
          buckets,
          bladeMats[Math.floor(rand() * bladeMats.length)],
          bladeGeo,
          _mTmp
        );
      }

      if (rand() > 0.72) {
        _pTmp
          .set(pt.pos[0], pt.pos[1], pt.pos[2])
          .addScaledVector(_nTmp, pt.size * 0.25);
        _qTmp.identity();
        _sTmp.setScalar(0.028 + rand() * 0.016);
        _mTmp.compose(_pTmp, _qTmp, _sTmp);
        appendTransformedGeo(buckets, wildFlowerMat, cloverGeo, _mTmp);
      }
    }
  } else if (stroke.kind === 'crack') {
    const innerMat = getBrushPooledMaterial('#181512', 0.98);
    const shadowLipMat = getBrushPooledMaterial('#3C342C', 0.94);
    const highlightLipMat = getBrushPooledMaterial('#DED5C5', 0.82);

    const addCrackSegment = (
      pA: THREE.Vector3,
      pB: THREE.Vector3,
      surfNormal: THREE.Vector3,
      wHalf: number,
      liftH: number
    ) => {
      _segDir.subVectors(pB, pA);
      const segLen = _segDir.length();
      if (segLen < 0.01) return;
      _segDir.divideScalar(segLen);
      _segPerp.crossVectors(surfNormal, _segDir).normalize();

      const mid = _ptA.addVectors(pA, pB).multiplyScalar(0.5);
      _basisMat.makeBasis(_segPerp, surfNormal, _segDir);
      _qTmp.setFromRotationMatrix(_basisMat);

      // 1. Dark recessed center spine fissure
      const spineGeo = new THREE.BoxGeometry(wHalf * 1.15, liftH * 0.7, segLen + wHalf * 0.5);
      _pTmp.copy(mid).addScaledVector(surfNormal, liftH * 0.2);
      _sTmp.set(1, 1, 1);
      _mTmp.compose(_pTmp, _qTmp, _sTmp);
      appendTransformedGeo(buckets, innerMat, spineGeo, _mTmp, true);

      // 2. Pale lit bevel ridge on +perp side
      const lipHiGeo = new THREE.BoxGeometry(wHalf * 0.95, liftH * 1.25, segLen + wHalf * 0.3);
      _pTmp
        .copy(mid)
        .addScaledVector(_segPerp, wHalf * 0.95)
        .addScaledVector(surfNormal, liftH * 0.45);
      _mTmp.compose(_pTmp, _qTmp, _sTmp);
      appendTransformedGeo(buckets, highlightLipMat, lipHiGeo, _mTmp, true);

      // 3. Dark shadowed bevel edge on -perp side
      const lipLoGeo = new THREE.BoxGeometry(wHalf * 0.95, liftH * 1.1, segLen + wHalf * 0.3);
      _pTmp
        .copy(mid)
        .addScaledVector(_segPerp, -wHalf * 0.95)
        .addScaledVector(surfNormal, liftH * 0.35);
      _mTmp.compose(_pTmp, _qTmp, _sTmp);
      appendTransformedGeo(buckets, shadowLipMat, lipLoGeo, _mTmp, true);
    };

    const pts = stroke.points;
    for (let i = 0; i < pts.length; i++) {
      const curr = pts[i];
      const next = i + 1 < pts.length ? pts[i + 1] : null;
      _nTmp.set(curr.normal[0], curr.normal[1], curr.normal[2]).normalize();
      buildSurfaceTangentFrame(_nTmp, _tRight, _tUp);
      const rand = mulberry32(curr.seed + 503);
      const crackW = THREE.MathUtils.clamp(curr.size * 0.14, 0.014, 0.045);
      const liftH = THREE.MathUtils.clamp(curr.size * 0.08, 0.008, 0.022);

      if (next) {
        const a = new THREE.Vector3(curr.pos[0], curr.pos[1], curr.pos[2]);
        const b = new THREE.Vector3(next.pos[0], next.pos[1], next.pos[2]);
        const midJag = a
          .clone()
          .lerp(b, 0.5)
          .addScaledVector(_tRight, (rand() - 0.5) * crackW * 3.2)
          .addScaledVector(_tUp, (rand() - 0.5) * crackW * 3.2);
        addCrackSegment(a, midJag, _nTmp, crackW, liftH);
        addCrackSegment(midJag, b, _nTmp, crackW, liftH);

        // Occasional branching hairline fork
        if (rand() > 0.55) {
          const forkAng = rand() * Math.PI * 2;
          const forkLen = crackW * (5.5 + rand() * 5.0);
          _ptB
            .copy(midJag)
            .addScaledVector(_tRight, Math.cos(forkAng) * forkLen)
            .addScaledVector(_tUp, Math.sin(forkAng) * forkLen);
          addCrackSegment(midJag, _ptB, _nTmp, crackW * 0.65, liftH * 0.75);
        }
      } else if (pts.length === 1) {
        // Single-click star crack dab
        const a = new THREE.Vector3(curr.pos[0], curr.pos[1], curr.pos[2]);
        for (let arm = 0; arm < 3; arm++) {
          const ang = (arm / 3) * Math.PI * 2 + rand() * 0.9;
          const len = curr.size * (0.45 + rand() * 0.35);
          _ptB
            .copy(a)
            .addScaledVector(_tRight, Math.cos(ang) * len)
            .addScaledVector(_tUp, Math.sin(ang) * len);
          addCrackSegment(a, _ptB, _nTmp, crackW, liftH);
        }
      }
    }
  } else if (stroke.kind === 'chip') {
    const coreDarkMat = getBrushPooledMaterial('#2B251F', 0.96);
    const fractureMat = getBrushPooledMaterial('#6E6458', 0.9);
    const paleLipMat = getBrushPooledMaterial('#DDD3C3', 0.78);
    const shardTemplate = getChipShardTemplate();

    for (let i = 0; i < stroke.points.length; i++) {
      const pt = stroke.points[i];
      const rand = mulberry32(pt.seed + 701);
      _nTmp.set(pt.normal[0], pt.normal[1], pt.normal[2]).normalize();
      buildSurfaceTangentFrame(_nTmp, _tRight, _tUp);

      // Build stepped irregular fractured cavity + chipped rim shards
      const chipSides = 6 + Math.floor(rand() * 3);
      const rOuter = pt.size * (0.48 + rand() * 0.25);
      const shape = new THREE.Shape();
      for (let v = 0; v < chipSides; v++) {
        const a = (v / chipSides) * Math.PI * 2;
        const rad = rOuter * (0.58 + rand() * 0.52);
        const sx = Math.cos(a) * rad;
        const sy = Math.sin(a) * rad;
        if (v === 0) shape.moveTo(sx, sy);
        else shape.lineTo(sx, sy);
      }
      shape.closePath();

      _basisMat.makeBasis(_tRight, _tUp, _nTmp);
      _qTmp.setFromRotationMatrix(_basisMat);

      // Outer chipped pale fracture rim
      const outerGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.016, bevelEnabled: false });
      _pTmp.set(pt.pos[0], pt.pos[1], pt.pos[2]).addScaledVector(_nTmp, 0.002);
      _sTmp.set(1.06, 1.06, 1);
      _mTmp.compose(_pTmp, _qTmp, _sTmp);
      appendTransformedGeo(buckets, paleLipMat, outerGeo, _mTmp, true);

      // Middle rough broken masonry core
      const midGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.014, bevelEnabled: false });
      _pTmp.set(pt.pos[0], pt.pos[1], pt.pos[2]).addScaledVector(_nTmp, 0.009);
      _sTmp.set(0.84, 0.84, 1);
      _mTmp.compose(_pTmp, _qTmp, _sTmp);
      appendTransformedGeo(buckets, fractureMat, midGeo, _mTmp, true);

      // Deep dark chipped cavity pocket
      const innerGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.01, bevelEnabled: false });
      _pTmp.set(pt.pos[0], pt.pos[1], pt.pos[2]).addScaledVector(_nTmp, 0.016);
      _sTmp.set(0.58, 0.58, 1);
      _mTmp.compose(_pTmp, _qTmp, _sTmp);
      appendTransformedGeo(buckets, coreDarkMat, innerGeo, _mTmp, true);

      // 3D chipped stone rim shards along upper edge
      for (let sh = 0; sh < 4; sh++) {
        const sa = rand() * Math.PI * 2;
        _pTmp
          .set(pt.pos[0], pt.pos[1], pt.pos[2])
          .addScaledVector(_tRight, Math.cos(sa) * rOuter * 0.82)
          .addScaledVector(_tUp, Math.sin(sa) * rOuter * 0.82)
          .addScaledVector(_nTmp, 0.016);
        _sTmp.set(rOuter * 0.22, rOuter * 0.14, 0.018);
        _mTmp.compose(_pTmp, _qTmp, _sTmp);
        appendTransformedGeo(buckets, sh % 2 === 0 ? paleLipMat : fractureMat, shardTemplate, _mTmp);
      }
    }
  } else if (stroke.kind === 'paintChip') {
    // Delicate wall chipped paint: intricate organic flaking silhouette revealing slight off-white
    // undercoat with a very, very fine subtle grey paint-thickness border (never a black cavity).
    const fineGreyBorderMat = getBrushPooledMaterial('#969894', 0.88, 0.02, {
      polygonOffsetFactor: -1,
    });
    const offWhiteBaseMat = getBrushPooledMaterial('#EFECE3', 0.9, 0.01, {
      polygonOffsetFactor: -2,
    });
    const offWhiteInnerMat = getBrushPooledMaterial('#F6F3EC', 0.88, 0.01, {
      polygonOffsetFactor: -3,
    });

    for (let i = 0; i < stroke.points.length; i++) {
      const pt = stroke.points[i];
      const rand = mulberry32(pt.seed + 811);
      _nTmp.set(pt.normal[0], pt.normal[1], pt.normal[2]).normalize();
      buildSurfaceTangentFrame(_nTmp, _tRight, _tUp);
      _basisMat.makeBasis(_tRight, _tUp, _nTmp);
      _qTmp.setFromRotationMatrix(_basisMat);

      const rMain = pt.size * (0.42 + rand() * 0.24);
      const mainShape = buildDelicatePaintChipShape(rMain, rand);

      // 1. Very fine grey border (only ~3.4% wider than the off-white reveal)
      const borderGeo = new THREE.ExtrudeGeometry(mainShape, {
        depth: 0.0022,
        bevelEnabled: false,
        curveSegments: 2,
      });
      _pTmp.set(pt.pos[0], pt.pos[1], pt.pos[2]).addScaledVector(_nTmp, 0.0018);
      _sTmp.set(1.034, 1.034, 1);
      _mTmp.compose(_pTmp, _qTmp, _sTmp);
      appendTransformedGeo(buckets, fineGreyBorderMat, borderGeo, _mTmp, true);

      // 2. Slight off-white exposed plaster/primer body
      const offWhiteGeo = new THREE.ExtrudeGeometry(mainShape, {
        depth: 0.003,
        bevelEnabled: false,
        curveSegments: 2,
      });
      _pTmp.set(pt.pos[0], pt.pos[1], pt.pos[2]).addScaledVector(_nTmp, 0.003);
      _sTmp.set(1.0, 1.0, 1);
      _mTmp.compose(_pTmp, _qTmp, _sTmp);
      appendTransformedGeo(buckets, offWhiteBaseMat, offWhiteGeo, _mTmp, true);

      // 3. Delicate inner off-white sheen variation
      const innerGeo = new THREE.ExtrudeGeometry(mainShape, {
        depth: 0.0018,
        bevelEnabled: false,
        curveSegments: 2,
      });
      _pTmp
        .set(pt.pos[0], pt.pos[1], pt.pos[2])
        .addScaledVector(_tRight, (rand() - 0.5) * rMain * 0.14)
        .addScaledVector(_tUp, (rand() - 0.5) * rMain * 0.14)
        .addScaledVector(_nTmp, 0.0046);
      _sTmp.set(0.62, 0.62, 1);
      _mTmp.compose(_pTmp, _qTmp, _sTmp);
      appendTransformedGeo(buckets, offWhiteInnerMat, innerGeo, _mTmp, true);

      // 4. 1–3 tiny delicate satellite paint flecks just outside the main peeled edge
      const fleckCount = 1 + Math.floor(rand() * 3);
      for (let f = 0; f < fleckCount; f++) {
        const fa = rand() * Math.PI * 2;
        const fDist = rMain * (1.05 + rand() * 0.45);
        const fRad = rMain * (0.14 + rand() * 0.14);
        const fleckShape = buildDelicatePaintChipShape(fRad, rand);

        const fBorder = new THREE.ExtrudeGeometry(fleckShape, {
          depth: 0.002,
          bevelEnabled: false,
          curveSegments: 1,
        });
        _pTmp
          .set(pt.pos[0], pt.pos[1], pt.pos[2])
          .addScaledVector(_tRight, Math.cos(fa) * fDist)
          .addScaledVector(_tUp, Math.sin(fa) * fDist)
          .addScaledVector(_nTmp, 0.0018);
        _sTmp.set(1.045, 1.045, 1);
        _mTmp.compose(_pTmp, _qTmp, _sTmp);
        appendTransformedGeo(buckets, fineGreyBorderMat, fBorder, _mTmp, true);

        const fCore = new THREE.ExtrudeGeometry(fleckShape, {
          depth: 0.0026,
          bevelEnabled: false,
          curveSegments: 1,
        });
        _pTmp.addScaledVector(_nTmp, 0.0012);
        _sTmp.set(1.0, 1.0, 1);
        _mTmp.compose(_pTmp, _qTmp, _sTmp);
        appendTransformedGeo(buckets, offWhiteBaseMat, fCore, _mTmp, true);
      }
    }
  } else if (stroke.kind === 'grassPatch') {
    // Organic semi-rounded lush grass clump masses for road centers & path verges
    const grassMats = [
      getBrushPooledMaterial('#486E24', 0.94),
      getBrushPooledMaterial('#58812D', 0.92),
      getBrushPooledMaterial('#6A9437', 0.91),
      getBrushPooledMaterial('#3D5E1E', 0.95),
      getBrushPooledMaterial('#79A243', 0.9),
    ];
    const lobeGeo = getGrassPatchLobeTemplate();
    const sampleY = options?.sampleGroundY;

    for (let i = 0; i < stroke.points.length; i++) {
      const pt = stroke.points[i];
      const rand = mulberry32(pt.seed + 907);
      _nTmp.set(pt.normal[0], pt.normal[1], pt.normal[2]).normalize();
      buildSurfaceTangentFrame(_nTmp, _tRight, _tUp);

      // 1-2 higher lush central crown cushions (forms the raised center spine between tire tracks)
      const crownCount = 1 + (rand() > 0.45 ? 1 : 0);
      for (let c = 0; c < crownCount; c++) {
        const ang = rand() * Math.PI * 2;
        const off = rand() * pt.size * 0.22;
        const wx = pt.pos[0] + _tRight.x * Math.cos(ang) * off + _tUp.x * Math.sin(ang) * off;
        const wz = pt.pos[2] + _tRight.z * Math.cos(ang) * off + _tUp.z * Math.sin(ang) * off;
        const wy = sampleY && _nTmp.y > 0.7 ? sampleY(wx, wz) : pt.pos[1];

        const radX = pt.size * (0.36 + rand() * 0.2);
        const radZ = radX * (0.76 + rand() * 0.48);
        const moundH = THREE.MathUtils.clamp(radX * (0.4 + rand() * 0.2), 0.065, 0.22);

        _pTmp.set(wx, wy, wz).addScaledVector(_nTmp, moundH * 0.14);
        _basisMat.makeBasis(_tRight, _nTmp, _tUp);
        _qTmp.setFromRotationMatrix(_basisMat);
        _qTmp.premultiply(new THREE.Quaternion().setFromAxisAngle(_nTmp, rand() * Math.PI * 2));
        _sTmp.set(radX, moundH, radZ);
        _mTmp.compose(_pTmp, _qTmp, _sTmp);

        appendTransformedGeo(
          buckets,
          grassMats[Math.floor(rand() * 3)], // brighter meadow crown tones
          lobeGeo,
          _mTmp
        );
      }

      // Overlapping rounded skirt lobes around the core for an organic clumped mass silhouette
      const skirtCount = Math.max(4, Math.round((5 + rand() * 4) * density));
      for (let s = 0; s < skirtCount; s++) {
        const ang = (s / skirtCount) * Math.PI * 2 + (rand() - 0.5) * 0.65;
        const dist = pt.size * (0.2 + rand() * 0.54);
        const wx = pt.pos[0] + _tRight.x * Math.cos(ang) * dist + _tUp.x * Math.sin(ang) * dist;
        const wz = pt.pos[2] + _tRight.z * Math.cos(ang) * dist + _tUp.z * Math.sin(ang) * dist;
        const wy = sampleY && _nTmp.y > 0.7 ? sampleY(wx, wz) : pt.pos[1];

        const edgeTaper = 1 - Math.min(0.65, dist / (pt.size * 0.95)) * 0.45;
        const radX = pt.size * (0.2 + rand() * 0.22) * edgeTaper;
        const radZ = radX * (0.72 + rand() * 0.55);
        const moundH = THREE.MathUtils.clamp(radX * (0.28 + rand() * 0.24), 0.032, 0.16);

        _pTmp.set(wx, wy, wz).addScaledVector(_nTmp, moundH * 0.1);
        _basisMat.makeBasis(_tRight, _nTmp, _tUp);
        _qTmp.setFromRotationMatrix(_basisMat);
        _qTmp.premultiply(new THREE.Quaternion().setFromAxisAngle(_nTmp, rand() * Math.PI * 2));
        _sTmp.set(radX, moundH, radZ);
        _mTmp.compose(_pTmp, _qTmp, _sTmp);

        appendTransformedGeo(
          buckets,
          grassMats[Math.floor(rand() * grassMats.length)],
          lobeGeo,
          _mTmp
        );
      }
    }
  } else if (stroke.kind === 'pebbles') {
    // Small imperfect randomized multi-hue pebbles (smaller than rocks/stones/boulders)
    const pebbleMats = [
      getBrushPooledMaterial('#B9A68B', 0.86), // warm river buff
      getBrushPooledMaterial('#7B838B', 0.82), // cool slate grey
      getBrushPooledMaterial('#C5A47F', 0.88), // warm ochre sandstone
      getBrushPooledMaterial('#CFC8BB', 0.76), // pale quartz
      getBrushPooledMaterial('#5B5F62', 0.84), // dark basalt charcoal
      getBrushPooledMaterial('#97745E', 0.9),  // russet ironstone
      getBrushPooledMaterial('#95A0A4', 0.8),  // pale blue-grey river pebble
      getBrushPooledMaterial('#A1947F', 0.88), // dusty limestone taupe
    ];
    const templates = getPebbleTemplates();
    const sampleY = options?.sampleGroundY;

    for (let i = 0; i < stroke.points.length; i++) {
      const pt = stroke.points[i];
      const rand = mulberry32(pt.seed + 1013);
      _nTmp.set(pt.normal[0], pt.normal[1], pt.normal[2]).normalize();
      buildSurfaceTangentFrame(_nTmp, _tRight, _tUp);

      const pebbleCount = Math.max(8, Math.round((12 + rand() * 8) * density));
      // Keep pebbles authentically small even when painting with a wide scatter brush
      const gentleScaleFactor = THREE.MathUtils.clamp(Math.sqrt(pt.size / 0.55), 0.75, 1.35);

      for (let p = 0; p < pebbleCount; p++) {
        const ang = rand() * Math.PI * 2;
        // Natural clustered scatter distribution
        const spread = Math.pow(rand(), 0.72) * pt.size * 0.9;
        const wx = pt.pos[0] + _tRight.x * Math.cos(ang) * spread + _tUp.x * Math.sin(ang) * spread;
        const wz = pt.pos[2] + _tRight.z * Math.cos(ang) * spread + _tUp.z * Math.sin(ang) * spread;
        const wy = sampleY && _nTmp.y > 0.7 ? sampleY(wx, wz) : pt.pos[1];

        // Wide natural pebble size variety: mostly tiny grit (0.018–0.042m) + occasional medium pebble (0.045–0.078m)
        const sizeRoll = rand();
        const baseR =
          (sizeRoll < 0.62
            ? 0.018 + rand() * 0.026
            : sizeRoll < 0.9
            ? 0.042 + rand() * 0.024
            : 0.064 + rand() * 0.022) * gentleScaleFactor;
        const sx = baseR * (0.78 + rand() * 0.52);
        const sz = baseR * (0.72 + rand() * 0.52);
        const sy = baseR * (0.46 + rand() * 0.34);

        _pTmp.set(wx, wy, wz).addScaledVector(_nTmp, sy * 0.28);
        _basisMat.makeBasis(_tRight, _nTmp, _tUp);
        _qTmp.setFromRotationMatrix(_basisMat);
        const tiltQ = new THREE.Quaternion().setFromEuler(
          new THREE.Euler((rand() - 0.5) * 0.45, rand() * Math.PI * 2, (rand() - 0.5) * 0.45)
        );
        _qTmp.multiply(tiltQ);
        _sTmp.set(sx, sy, sz);
        _mTmp.compose(_pTmp, _qTmp, _sTmp);

        const tpl = templates[Math.floor(rand() * templates.length)];
        const mat = pebbleMats[Math.floor(rand() * pebbleMats.length)];
        appendTransformedGeo(buckets, mat, tpl, _mTmp);
      }
    }
  } else if (stroke.kind === 'cobblestone') {
    // Non-overlapping, complete-stone-only 3D organic cobblestone tessellation
    // (large irregular worn cobblestones + smaller interstitial filler stones in between)
    const cobbleMats = [
      getBrushPooledMaterial('#8E8A82', 0.84), // warm weathered granite
      getBrushPooledMaterial('#7A7E82', 0.82), // cool slate cobble
      getBrushPooledMaterial('#A09686', 0.86), // warm limestone buff
      getBrushPooledMaterial('#6A6C6E', 0.8),  // dark charcoal sett
      getBrushPooledMaterial('#988C7E', 0.88), // dusty sandstone grey
      getBrushPooledMaterial('#838882', 0.85), // lichen-tinted grey-green
      getBrushPooledMaterial('#ABA294', 0.87), // sun-bleached warm cobble
    ];
    const sampleY = options?.sampleGroundY;
    const excludeKeys = options?.excludeCobbleKeys;
    const claimedKeys: string[] = [];
    const visitedInStroke = new Set<string>();

    // Determine bounding grid range around all stroke points
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < stroke.points.length; i++) {
      const pt = stroke.points[i];
      const pad = pt.size + COBBLE_GRID_CELL * 1.4;
      if (pt.pos[0] - pad < minX) minX = pt.pos[0] - pad;
      if (pt.pos[0] + pad > maxX) maxX = pt.pos[0] + pad;
      if (pt.pos[2] - pad < minZ) minZ = pt.pos[2] - pad;
      if (pt.pos[2] + pad > maxZ) maxZ = pt.pos[2] + pad;
    }

    const minGx = Math.floor(minX / COBBLE_GRID_CELL);
    const maxGx = Math.ceil(maxX / COBBLE_GRID_CELL);
    const minGz = Math.floor(minZ / COBBLE_GRID_CELL);
    const maxGz = Math.ceil(maxZ / COBBLE_GRID_CELL);

    // Density gently controls organic edge sparseness (1.0 = solid full cobble pave, lower = rustic gapped stones)
    const keepProb = THREE.MathUtils.clamp(0.45 + density * 0.55, 0.55, 1.0);
    _mTmp.identity();

    for (let gx = minGx; gx <= maxGx; gx++) {
      for (let gz = minGz; gz <= maxGz; gz++) {
        const cellKey = `${gx},${gz}`;
        if (visitedInStroke.has(cellKey)) continue;
        if (excludeKeys && excludeKeys.has(cellKey)) continue;

        // Quick rejection using cell seed distance before polygon clipping
        const seed = getCobbleSeed(gx, gz);
        let nearPt: SurfaceDetailPoint | null = null;
        let nearDistSq = Infinity;
        for (let i = 0; i < stroke.points.length; i++) {
          const pt = stroke.points[i];
          const dx = seed.x - pt.pos[0];
          const dz = seed.z - pt.pos[2];
          const dSq = dx * dx + dz * dz;
          const maxR = pt.size + COBBLE_GRID_CELL * 0.9;
          if (dSq <= maxR * maxR && dSq < nearDistSq) {
            nearDistSq = dSq;
            nearPt = pt;
          }
        }
        if (!nearPt) continue;

        const poly = computeCobbleCellPolygon(gx, gz);
        if (!poly) continue;

        // Complete-stone inclusion check: include the ENTIRE stone only if its true centroid is inside the brush footprint
        let insideBrush = false;
        let bestPt = nearPt;
        let bestDistSq = Infinity;
        for (let i = 0; i < stroke.points.length; i++) {
          const pt = stroke.points[i];
          const dx = poly.cx - pt.pos[0];
          const dz = poly.cz - pt.pos[2];
          const dSq = dx * dx + dz * dz;
          const effR = Math.max(0.24, pt.size * 0.94);
          if (dSq <= effR * effR) {
            insideBrush = true;
            if (dSq < bestDistSq) {
              bestDistSq = dSq;
              bestPt = pt;
            }
          }
        }
        if (!insideBrush) continue;

        if (keepProb < 0.99 && hashCobbleCell(gx, gz, 9) > keepProb) continue;

        visitedInStroke.add(cellKey);
        claimedKeys.push(cellKey);

        let gY = bestPt.pos[1];
        let dYdX = 0;
        let dYdZ = 0;
        if (sampleY && bestPt.normal[1] > 0.72) {
          gY = sampleY(poly.cx, poly.cz);
          const hL = sampleY(poly.cx - 0.14, poly.cz);
          const hR = sampleY(poly.cx + 0.14, poly.cz);
          const hD = sampleY(poly.cx, poly.cz - 0.14);
          const hU = sampleY(poly.cx, poly.cz + 0.14);
          dYdX = (hR - hL) / 0.28;
          dYdZ = (hU - hD) / 0.28;
        } else if (Math.abs(bestPt.normal[1]) > 0.25) {
          dYdX = -bestPt.normal[0] / bestPt.normal[1];
          dYdZ = -bestPt.normal[2] / bestPt.normal[1];
          gY = bestPt.pos[1] + (poly.cx - bestPt.pos[0]) * dYdX + (poly.cz - bestPt.pos[2]) * dYdZ;
        }

        const blockGeo = buildCobblestoneBlockGeometry(poly, gx, gz, gY, dYdX, dYdZ);
        const matIdx = Math.floor(hashCobbleCell(gx, gz, 8) * cobbleMats.length);
        appendTransformedGeo(buckets, cobbleMats[matIdx], blockGeo, _mTmp, true);
      }
    }

    if (options?.onClaimCobbleKeys) {
      options.onClaimCobbleKeys(claimedKeys);
    }
  } else if (stroke.kind === 'puddle') {
    // Randomized organic rainwater puddle with damp earth rim + glossy reflective water surface
    const dampRimMat = getBrushPooledMaterial('#392F24', 0.44, 0.04, {
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      polygonOffsetFactor: -1,
    });
    const waterSurfaceMat = getBrushPooledMaterial('#6A8D9E', 0.03, 0.14, {
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      polygonOffsetFactor: -2,
      physicalWater: true,
    });
    const waterDepthMat = getBrushPooledMaterial('#344D5A', 0.04, 0.1, {
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      polygonOffsetFactor: -3,
      physicalWater: true,
    });
    const sampleY = options?.sampleGroundY;
    _mTmp.identity();

    const buildPuddleContour = (baseR: number, rand: () => number): Array<[number, number]> => {
      const segs = 28;
      const p1 = rand() * Math.PI * 2;
      const p2 = rand() * Math.PI * 2;
      const p3 = rand() * Math.PI * 2;
      const p4 = rand() * Math.PI * 2;
      const a1 = 0.14 + rand() * 0.18;
      const a2 = 0.08 + rand() * 0.14;
      const a3 = 0.05 + rand() * 0.09;
      const a4 = 0.03 + rand() * 0.06;
      const elong = 0.68 + rand() * 0.72;
      const invElong = 1 / Math.sqrt(elong);
      const rot = rand() * Math.PI * 2;
      const cosR = Math.cos(rot);
      const sinR = Math.sin(rot);

      const offsets: Array<[number, number]> = [];
      // Angle descends so ring winds CCW looking down +Y in Three.js XZ
      for (let s = 0; s < segs; s++) {
        const ang = -(s / segs) * Math.PI * 2;
        const rMod =
          0.78 +
          a1 * Math.sin(2 * ang + p1) +
          a2 * Math.cos(3 * ang + p2) +
          a3 * Math.sin(4 * ang + p3) +
          a4 * Math.cos(5 * ang + p4);
        const r = Math.max(0.32, rMod) * baseR;
        const lx = Math.cos(ang) * r * elong;
        const lz = Math.sin(ang) * r * invElong;
        offsets.push([lx * cosR - lz * sinR, lx * sinR + lz * cosR]);
      }
      return offsets;
    };

    for (let i = 0; i < stroke.points.length; i++) {
      const pt = stroke.points[i];
      const rand = mulberry32(pt.seed + 1301);
      const useTerrain = Boolean(sampleY && pt.normal[1] > 0.72);
      const gY = useTerrain ? sampleY!(pt.pos[0], pt.pos[2]) : pt.pos[1];
      let dYdX = 0;
      let dYdZ = 0;
      if (useTerrain) {
        dYdX = (sampleY!(pt.pos[0] + 0.18, pt.pos[2]) - sampleY!(pt.pos[0] - 0.18, pt.pos[2])) / 0.36;
        dYdZ = (sampleY!(pt.pos[0], pt.pos[2] + 0.18) - sampleY!(pt.pos[0], pt.pos[2] - 0.18)) / 0.36;
      } else if (Math.abs(pt.normal[1]) > 0.25) {
        dYdX = -pt.normal[0] / pt.normal[1];
        dYdZ = -pt.normal[2] / pt.normal[1];
      }

      const puddleR = pt.size * (0.72 + rand() * 0.38);
      const mainRing = buildPuddleContour(puddleR, rand);

      // 1. Damp darkened earth halo around the puddle shoreline
      const rimGeo = buildGroundConformingOrganicDisc(
        pt.pos[0],
        pt.pos[2],
        mainRing,
        1.13,
        0.006,
        gY,
        dYdX,
        dYdZ,
        useTerrain ? sampleY : undefined
      );
      appendTransformedGeo(buckets, dampRimMat, rimGeo, _mTmp, true);

      // 2. Reflective glossy water sheet
      const waterGeo = buildGroundConformingOrganicDisc(
        pt.pos[0],
        pt.pos[2],
        mainRing,
        1.0,
        0.013,
        gY,
        dYdX,
        dYdZ,
        useTerrain ? sampleY : undefined
      );
      appendTransformedGeo(buckets, waterSurfaceMat, waterGeo, _mTmp, true);

      // 3. Deeper tinted center pool
      const deepGeo = buildGroundConformingOrganicDisc(
        pt.pos[0] + (rand() - 0.5) * puddleR * 0.12,
        pt.pos[2] + (rand() - 0.5) * puddleR * 0.12,
        mainRing,
        0.58,
        0.0155,
        gY,
        dYdX,
        dYdZ,
        useTerrain ? sampleY : undefined
      );
      appendTransformedGeo(buckets, waterDepthMat, deepGeo, _mTmp, true);

      // 4. Optional 1-2 smaller randomized satellite puddle pools nearby
      const satCount = rand() > 0.35 ? 1 + (rand() > 0.55 ? 1 : 0) : 0;
      for (let s = 0; s < satCount; s++) {
        const sa = rand() * Math.PI * 2;
        const sDist = puddleR * (0.95 + rand() * 0.45);
        const sx = pt.pos[0] + Math.cos(sa) * sDist;
        const sz = pt.pos[2] + Math.sin(sa) * sDist;
        const sY = useTerrain ? sampleY!(sx, sz) : gY + (sx - pt.pos[0]) * dYdX + (sz - pt.pos[2]) * dYdZ;
        const satRing = buildPuddleContour(puddleR * (0.24 + rand() * 0.2), rand);

        const sRim = buildGroundConformingOrganicDisc(
          sx,
          sz,
          satRing,
          1.14,
          0.006,
          sY,
          dYdX,
          dYdZ,
          useTerrain ? sampleY : undefined
        );
        appendTransformedGeo(buckets, dampRimMat, sRim, _mTmp, true);

        const sWater = buildGroundConformingOrganicDisc(
          sx,
          sz,
          satRing,
          1.0,
          0.013,
          sY,
          dYdX,
          dYdZ,
          useTerrain ? sampleY : undefined
        );
        appendTransformedGeo(buckets, waterSurfaceMat, sWater, _mTmp, true);
      }
    }
  }

  // Merge each pooled material bucket into a single lightweight stroke Mesh
  buckets.forEach((geos, mat) => {
    if (geos.length === 0) return;
    const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
    if (geos.length > 1) {
      for (let i = 0; i < geos.length; i++) geos[i].dispose();
    }
    if (!merged) return;
    merged.computeBoundingSphere();
    merged.computeBoundingBox();
    const m = new THREE.Mesh(merged, mat);
    // Surface brush elements sit flush on walls/ground — receiving shadows gives full depth without huge shadow-map bloat
    m.castShadow = false;
    m.receiveShadow = true;
    if (stroke.kind === 'puddle') {
      m.renderOrder = 2;
    }
    group.add(m);
  });

  return group;
}

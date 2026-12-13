import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { clamp, color, float, mix, positionWorld, sin } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type {
  BuildingBayPlan,
  BuildingMaterialSlot,
  BuildingPlan,
  BuildingRoofPlan,
  BuildingStoryPlan,
  WallSide,
} from './buildingPlan';
import { validateBuildingPlan } from './buildingPlan';

export interface CompiledBuildingResult {
  root: THREE.Group;
  plan: BuildingPlan;
  mergedMeshCount: number;
  instancedMeshCount: number;
  validationErrors: string[];
}

type MaterialSlotMap = Record<BuildingMaterialSlot | 'warmGlass', THREE.Material>;

function makeWeatheredNodeMaterial(
  baseHex: string,
  mossHex: string,
  roughness: number,
  metalness: number,
  baseWorldY: number,
  weathering: number,
  useNodeMaterial: boolean
): THREE.Material {
  if (!useNodeMaterial) {
    return new THREE.MeshStandardMaterial({
      color: baseHex,
      roughness,
      metalness,
    });
  }
  const mat = new MeshStandardNodeMaterial({
    roughness,
    metalness,
  });
  const baseCol = color(baseHex);
  const mossCol = color(mossHex);
  const darkCol = color('#2E261E');

  // Subtle world-space ground-contact moss/dirt gradient + organic tonal variation
  const heightAboveGround = positionWorld.y.sub(float(baseWorldY));
  const groundMask = clamp(float(1.0).sub(heightAboveGround.div(float(1.65))), float(0.0), float(1.0))
    .mul(float(weathering * 0.55));
  const organicWave = sin(positionWorld.x.mul(1.7).add(positionWorld.z.mul(1.3)))
    .mul(sin(positionWorld.y.mul(2.1)))
    .mul(float(0.06 * weathering));
  const varied = mix(baseCol, darkCol, clamp(organicWave.add(float(0.04)), float(0.0), float(0.22)));
  mat.colorNode = mix(varied, mossCol, groundMask);
  return mat;
}

export function createWeatheredBuildingMaterials(
  plan: BuildingPlan,
  useNodeMaterial = true
): MaterialSlotMap {
  const w = plan.palette.weatheringIntensity;
  const baseY = plan.terrainBaseY;
  return {
    stonePlinth: makeWeatheredNodeMaterial(plan.palette.stoneHex, '#485B37', 0.9, 0.04, baseY, w, useNodeMaterial),
    agedPlaster: makeWeatheredNodeMaterial(plan.palette.plasterHex, '#7A7258', 0.86, 0.02, baseY, w * 0.7, useNodeMaterial),
    warmTimber: makeWeatheredNodeMaterial(plan.palette.timberHex, '#3D4829', 0.82, 0.05, baseY, w * 0.5, useNodeMaterial),
    roofShingle: makeWeatheredNodeMaterial(plan.palette.roofHex, '#4A6238', 0.84, 0.06, baseY + 3.0, w * 0.4, useNodeMaterial),
    accentMetal: new THREE.MeshStandardMaterial({
      color: '#3D434A',
      roughness: 0.48,
      metalness: 0.65,
    }),
    warmGlass: new THREE.MeshStandardMaterial({
      color: '#FFE5A3',
      emissive: new THREE.Color('#FFAA38'),
      emissiveIntensity: 1.45,
      roughness: 0.22,
      metalness: 0.1,
    }),
  };
}

function pushTransformedBox(
  bucket: THREE.BufferGeometry[],
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  rotY = 0,
  rotZ = 0,
  rotX = 0
): void {
  const geo = new THREE.BoxGeometry(w, h, d);
  if (rotX !== 0) geo.rotateX(rotX);
  if (rotZ !== 0) geo.rotateZ(rotZ);
  if (rotY !== 0) geo.rotateY(rotY);
  geo.translate(x, y, z);
  bucket.push(geo);
}

function normalizeForMerge(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo : geo.toNonIndexed();
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    const count = g.attributes.position.count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  return g;
}

function bayWorldTransform(
  story: BuildingStoryPlan,
  bay: BuildingBayPlan
): { x: number; y: number; z: number; yaw: number; nx: number; nz: number } {
  const hw = story.width * 0.5;
  const hd = story.depth * 0.5;
  const cy = story.baseY + bay.sillY + bay.height * 0.5;
  switch (bay.side) {
    case 'front':
      return { x: story.offsetX + bay.alongOffset, y: cy, z: story.offsetZ + hd, yaw: 0, nx: 0, nz: 1 };
    case 'back':
      return { x: story.offsetX - bay.alongOffset, y: cy, z: story.offsetZ - hd, yaw: Math.PI, nx: 0, nz: -1 };
    case 'right':
      return { x: story.offsetX + hw, y: cy, z: story.offsetZ - bay.alongOffset, yaw: Math.PI * 0.5, nx: 1, nz: 0 };
    case 'left':
      return { x: story.offsetX - hw, y: cy, z: story.offsetZ + bay.alongOffset, yaw: -Math.PI * 0.5, nx: -1, nz: 0 };
  }
}

function appendRoofGeometry(
  roof: BuildingRoofPlan,
  roofBucket: THREE.BufferGeometry[],
  timberBucket: THREE.BufferGeometry[],
  plasterBucket: THREE.BufferGeometry[]
): void {
  const over = roof.eaveOverhang;
  const w = roof.width + over * 2;
  const d = roof.depth + over * 2;
  const h = roof.ridgeHeight;

  if (roof.style === 'pyramidal') {
    const pyr = new THREE.ConeGeometry(Math.max(w, d) * 0.72, h, 4);
    pyr.rotateY(Math.PI * 0.25);
    pyr.translate(roof.offsetX, roof.baseY + h * 0.5, roof.offsetZ);
    roofBucket.push(pyr);
    // Finial timber spire
    pushTransformedBox(timberBucket, 0.16, 0.75, 0.16, roof.offsetX, roof.baseY + h + 0.3, roof.offsetZ);
    return;
  }

  // Asymmetric gable roof with overhanging eaves & ridge beam
  const spanX = roof.rotate90 ? d : w;
  const runZ = roof.rotate90 ? w : d;
  const rotY = roof.rotate90 ? Math.PI * 0.5 : 0;
  const shiftX = roof.ridgeShift * spanX;
  const leftSpan = spanX * 0.5 + shiftX;
  const rightSpan = spanX * 0.5 - shiftX;

  const leftSlopeLen = Math.hypot(leftSpan, h) + 0.12;
  const rightSlopeLen = Math.hypot(rightSpan, h) + 0.12;
  const leftPitch = Math.atan2(h, leftSpan);
  const rightPitch = Math.atan2(h, rightSpan);

  // Left & right roof planes
  pushTransformedBox(
    roofBucket,
    leftSlopeLen,
    0.18,
    runZ,
    roof.offsetX + (-spanX * 0.5 + leftSpan * 0.5) * Math.cos(rotY),
    roof.baseY + h * 0.5,
    roof.offsetZ - (-spanX * 0.5 + leftSpan * 0.5) * Math.sin(rotY),
    rotY,
    leftPitch
  );
  pushTransformedBox(
    roofBucket,
    rightSlopeLen,
    0.18,
    runZ,
    roof.offsetX + (spanX * 0.5 - rightSpan * 0.5) * Math.cos(rotY),
    roof.baseY + h * 0.5,
    roof.offsetZ - (spanX * 0.5 - rightSpan * 0.5) * Math.sin(rotY),
    rotY,
    -rightPitch
  );

  // Ridge beam (stepped if steppedRidge is enabled)
  pushTransformedBox(
    timberBucket,
    0.24,
    0.26,
    runZ + 0.18,
    roof.offsetX + shiftX * Math.cos(rotY),
    roof.baseY + h + 0.08,
    roof.offsetZ - shiftX * Math.sin(rotY),
    rotY
  );
  if (roof.steppedRidge) {
    pushTransformedBox(
      timberBucket,
      0.34,
      0.38,
      runZ * 0.42,
      roof.offsetX + shiftX * Math.cos(rotY),
      roof.baseY + h + 0.24,
      roof.offsetZ - shiftX * Math.sin(rotY),
      rotY
    );
  }

  // Gable end triangular wall fills (built as stacked stepped prisms for clean UVs)
  const gableSteps = 4;
  for (let s = 0; s < gableSteps; s++) {
    const frac = (s + 0.5) / gableSteps;
    const stepW = (roof.rotate90 ? roof.depth : roof.width) * (1 - frac);
    const stepH = h / gableSteps;
    const stepY = roof.baseY + (s + 0.5) * stepH;
    const endDist = (roof.rotate90 ? roof.width : roof.depth) * 0.5 - 0.08;
    for (const dir of [-1, 1]) {
      const gx = roof.offsetX + (roof.rotate90 ? dir * endDist : shiftX * frac);
      const gz = roof.offsetZ + (roof.rotate90 ? shiftX * frac : dir * endDist);
      pushTransformedBox(plasterBucket, Math.max(0.25, stepW), stepH + 0.04, 0.16, gx, stepY, gz, rotY);
    }
  }
}

/**
 * Two-stage procedural architecture — Stage 2: MeshCompiler.
 * Compiles a validated BuildingPlan into WebGPU-optimized merged indexed BufferGeometries
 * per material slot + InstancedMesh batches for repeated brackets, shutters, and storytelling props.
 */
export function compileBuildingPlanToMesh(
  plan: BuildingPlan,
  options?: { useNodeMaterial?: boolean }
): CompiledBuildingResult {
  const validation = validateBuildingPlan(plan);
  const root = new THREE.Group();
  root.name = `procedural_building_${plan.archetype}_${plan.seed}`;
  root.userData.buildingPlan = plan;

  const materials = createWeatheredBuildingMaterials(plan, options?.useNodeMaterial ?? true);
  const buckets: Record<BuildingMaterialSlot | 'warmGlass', THREE.BufferGeometry[]> = {
    stonePlinth: [],
    agedPlaster: [],
    warmTimber: [],
    roofShingle: [],
    accentMetal: [],
    warmGlass: [],
  };

  const corbelTransforms: THREE.Matrix4[] = [];
  const shutterTransforms: THREE.Matrix4[] = [];
  const barrelTransforms: THREE.Matrix4[] = [];
  const crateTransforms: THREE.Matrix4[] = [];
  const lanternTransforms: THREE.Matrix4[] = [];
  const signTransforms: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  // 1) Terrain-grounded stone foundation skirt + plinth for every ground-level story
  for (const story of plan.stories) {
    if (story.level === 0) {
      const totalPlinthH = plan.plinthHeight + plan.foundationSkirtDepth;
      const plinthCenterY = plan.plinthHeight - totalPlinthH * 0.5;
      pushTransformedBox(
        buckets.stonePlinth,
        story.width + 0.26,
        totalPlinthH,
        story.depth + 0.26,
        story.offsetX,
        plinthCenterY,
        story.offsetZ
      );
      // Beveled stone plinth cap ledge
      pushTransformedBox(
        buckets.stonePlinth,
        story.width + 0.34,
        0.14,
        story.depth + 0.34,
        story.offsetX,
        plan.plinthHeight - 0.05,
        story.offsetZ
      );
    }

    // 2) Main story volume
    const wallBucket = buckets[story.materialSlot];
    pushTransformedBox(
      wallBucket,
      story.width,
      story.height,
      story.depth,
      story.offsetX,
      story.baseY + story.height * 0.5,
      story.offsetZ
    );

    // 3) Projecting timber framing (corner posts, bressummer beams, wall studs)
    if (story.hasTimberFraming) {
      const hw = story.width * 0.5;
      const hd = story.depth * 0.5;
      const midY = story.baseY + story.height * 0.5;
      for (const sx of [-hw, hw]) {
        for (const sz of [-hd, hd]) {
          pushTransformedBox(buckets.warmTimber, 0.24, story.height + 0.06, 0.24, story.offsetX + sx, midY, story.offsetZ + sz);
        }
      }
      // Top & bottom horizontal tie beams
      for (const by of [story.baseY + 0.08, story.baseY + story.height - 0.08]) {
        for (const sz of [-hd, hd]) {
          pushTransformedBox(buckets.warmTimber, story.width + 0.16, 0.18, 0.2, story.offsetX, by, story.offsetZ + sz);
        }
        for (const sx of [-hw, hw]) {
          pushTransformedBox(buckets.warmTimber, 0.2, 0.18, story.depth + 0.16, story.offsetX + sx, by, story.offsetZ);
        }
      }
    }

    // 4) Projecting cantilever corbels beneath jettied upper stories (InstancedMesh)
    if (story.hasCorbels) {
      const hw = story.width * 0.5 - 0.16;
      const hd = story.depth * 0.5 - 0.16;
      const corbelY = story.baseY - 0.22;
      const countX = Math.max(3, Math.round(story.width / 1.6));
      for (let i = 0; i < countX; i++) {
        const cx = story.offsetX - hw + (i / (countX - 1)) * (hw * 2);
        for (const sz of [-hd, hd]) {
          dummy.position.set(cx, corbelY, story.offsetZ + sz);
          dummy.rotation.set(0, sz > 0 ? 0 : Math.PI, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          corbelTransforms.push(dummy.matrix.clone());
        }
      }
    }

    // 5) Recessed door & window frames with projecting sills, lintels & instanced shutters
    for (const bay of story.bays) {
      const bt = bayWorldTransform(story, bay);
      const frameOut = 0.08;
      // Dark recessed backing / warm glowing glass
      const paneBucket = bay.kind === 'door' ? buckets.warmTimber : buckets.warmGlass;
      pushTransformedBox(
        paneBucket,
        bay.width - 0.12,
        bay.height - 0.12,
        0.08,
        bt.x + bt.nx * 0.02,
        bt.y,
        bt.z + bt.nz * 0.02,
        bt.yaw
      );
      // Projecting timber lintel & sill
      pushTransformedBox(
        buckets.warmTimber,
        bay.width + 0.28,
        0.16,
        0.24,
        bt.x + bt.nx * frameOut,
        bt.y + bay.height * 0.5 + 0.06,
        bt.z + bt.nz * frameOut,
        bt.yaw
      );
      if (bay.kind !== 'door') {
        pushTransformedBox(
          buckets.warmTimber,
          bay.width + 0.24,
          0.14,
          0.26,
          bt.x + bt.nx * (frameOut + 0.04),
          bt.y - bay.height * 0.5 - 0.05,
          bt.z + bt.nz * (frameOut + 0.04),
          bt.yaw
        );
      }
      // Left & right jambs
      const perpX = Math.cos(bt.yaw);
      const perpZ = -Math.sin(bt.yaw);
      for (const sideDir of [-1, 1]) {
        const jOff = sideDir * (bay.width * 0.5 + 0.05);
        pushTransformedBox(
          buckets.warmTimber,
          0.14,
          bay.height + 0.04,
          0.2,
          bt.x + perpX * jOff + bt.nx * frameOut,
          bt.y,
          bt.z + perpZ * jOff + bt.nz * frameOut,
          bt.yaw
        );
        if (bay.hasShutters) {
          const sOff = sideDir * (bay.width * 0.5 + 0.28);
          dummy.position.set(
            bt.x + perpX * sOff + bt.nx * (frameOut + 0.05),
            bt.y,
            bt.z + perpZ * sOff + bt.nz * (frameOut + 0.05)
          );
          dummy.rotation.set(0, bt.yaw + sideDir * 0.18, 0);
          dummy.scale.set(0.36, bay.height * 0.94, 0.06);
          dummy.updateMatrix();
          shutterTransforms.push(dummy.matrix.clone());
        }
      }
    }
  }

  // 6) Roofs & Chimneys
  for (const roof of plan.roofs) {
    appendRoofGeometry(roof, buckets.roofShingle, buckets.warmTimber, buckets.agedPlaster);
  }
  for (const ch of plan.chimneys) {
    const chH = ch.topY - ch.baseY;
    pushTransformedBox(buckets.stonePlinth, ch.width, chH, ch.depth, ch.x, ch.baseY + chH * 0.5, ch.z);
    pushTransformedBox(buckets.stonePlinth, ch.width + 0.24, 0.22, ch.depth + 0.24, ch.x, ch.topY + 0.05, ch.z);
  }

  // 7) Named Attachment Sockets -> Instanced storytelling props
  for (const sock of plan.sockets) {
    dummy.position.set(sock.position[0], sock.position[1], sock.position[2]);
    dummy.rotation.set(0, sock.yaw, 0);
    dummy.scale.setScalar(sock.scale);
    dummy.updateMatrix();
    if (sock.propKind === 'barrel') {
      dummy.position.y += 0.42 * sock.scale;
      dummy.updateMatrix();
      barrelTransforms.push(dummy.matrix.clone());
    } else if (sock.propKind === 'appleCrate') {
      dummy.position.y += 0.32 * sock.scale;
      dummy.updateMatrix();
      crateTransforms.push(dummy.matrix.clone());
    } else if (sock.propKind === 'lantern') {
      lanternTransforms.push(dummy.matrix.clone());
    } else if (sock.propKind === 'hangingSign' || sock.propKind === 'pennant') {
      signTransforms.push(dummy.matrix.clone());
    }
  }

  // Merge static geometries per material slot
  let mergedMeshCount = 0;
  (Object.keys(buckets) as (BuildingMaterialSlot | 'warmGlass')[]).forEach((slot) => {
    const parts = buckets[slot];
    if (parts.length === 0) return;
    const normalized = parts.map(normalizeForMerge);
    const merged = mergeGeometries(normalized, false);
    if (!merged) return;
    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, materials[slot]);
    mesh.name = `building_slot_${slot}`;
    mesh.castShadow = slot !== 'warmGlass';
    mesh.receiveShadow = true;
    root.add(mesh);
    mergedMeshCount++;
  });

  // Create InstancedMesh batches
  let instancedMeshCount = 0;
  const addInstanced = (
    name: string,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    transforms: THREE.Matrix4[]
  ) => {
    if (transforms.length === 0) return;
    const im = new THREE.InstancedMesh(geo, mat, transforms.length);
    im.name = name;
    im.castShadow = true;
    im.receiveShadow = true;
    transforms.forEach((m, idx) => im.setMatrixAt(idx, m));
    im.instanceMatrix.needsUpdate = true;
    root.add(im);
    instancedMeshCount++;
  };

  addInstanced('inst_corbels', new THREE.BoxGeometry(0.22, 0.36, 0.44), materials.warmTimber, corbelTransforms);
  addInstanced('inst_shutters', new THREE.BoxGeometry(1, 1, 1), materials.warmTimber, shutterTransforms);
  addInstanced('inst_barrels', new THREE.CylinderGeometry(0.32, 0.34, 0.84, 10), materials.warmTimber, barrelTransforms);
  addInstanced('inst_crates', new THREE.BoxGeometry(0.64, 0.64, 0.64), materials.warmTimber, crateTransforms);
  addInstanced('inst_lanterns', new THREE.CylinderGeometry(0.11, 0.09, 0.26, 6), materials.warmGlass, lanternTransforms);
  addInstanced('inst_signs', new THREE.BoxGeometry(0.85, 0.52, 0.08), materials.warmTimber, signTransforms);

  return {
    root,
    plan,
    mergedMeshCount,
    instancedMeshCount,
    validationErrors: validation.errors,
  };
}

import * as THREE from 'three';
import { MeshBasicNodeMaterial, MeshPhysicalNodeMaterial } from 'three/webgpu';
import {
  Fn,
  abs,
  cameraPosition,
  clamp,
  cos,
  dot,
  float,
  min,
  mix,
  normalWorld,
  normalize,
  positionLocal,
  positionWorld,
  pow,
  sin,
  smoothstep,
  uv,
  vec3,
  vec4,
} from 'three/tsl';
import { asIslandFloatUniformNode } from './waterAndMaterials';
import { createFacetedRockGeometry } from './scatterAndVista';
import { getSharedBotwUniforms } from '../rendering/botwStyleUtils';
import type { TerrainData, VisualStyleId } from '../../types/maker';
import { IslandTerrain, getTerrainRadius, sampleTerrainHeight } from '../../utils/terrain';

export interface WaterfallShaderOpts {
  baseColorHex?: string;
  foamColorHex?: string;
  flowSpeed?: number;
  opacity?: number;
  isCave?: boolean;
}

/**
 * Shared WebGPU/WebGL2 TSL animated waterfall curtain shader:
 * - Physical thin-film rainbow mist iridescence + screen-space backdrop refraction
 * - Subtle outward lip billow & turbulent ripple displacement along fall height
 * - Dual-speed downward-scrolling aerated ribbons & BotW cel-soft white froth
 * - Luminous crest lip, churning plunge-pool base foam & Fresnel sky sheen
 */
export function createWaterfallTslMaterial(
  timeUniform: { value: number },
  opts: WaterfallShaderOpts = {}
): THREE.Material {
  const uTime = asIslandFloatUniformNode(timeUniform, 0);
  const sharedU = getSharedBotwUniforms();
  const baseCol = new THREE.Color(opts.baseColorHex ?? '#2DA8D8');
  const foamCol = new THREE.Color(opts.foamColorHex ?? '#ECFAFF');
  const flowSpeed = float(opts.flowSpeed ?? 1.0);
  const opacity = float(opts.opacity ?? 0.88);
  const isCave = Boolean(opts.isCave);

  const mat = new MeshPhysicalNodeMaterial({
    color: baseCol,
    roughness: 0.16,
    metalness: 0.04,
    iridescence: isCave ? 0.18 : 0.42,
    iridescenceIOR: 1.33,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  mat.positionNode = Fn(() => {
    const pos = positionLocal;
    const vUv = uv();
    // uv.y = 1 at crest lip, 0 at plunge base
    const fallFrac = float(1.0).sub(vUv.y);
    const midSwirl = sin(vUv.x.mul(10.0).add(uTime.mul(3.4).mul(flowSpeed)))
      .mul(cos(vUv.y.mul(14.0).add(uTime.mul(4.8).mul(flowSpeed))))
      .mul(0.085)
      .mul(smoothstep(0.05, 0.85, fallFrac));
    // Arch outward softly near crest & spread slightly toward plunge pool
    const crestCurve = sin(fallFrac.mul(Math.PI * 0.65)).mul(0.24);
    return vec3(pos.x, pos.y, pos.z.add(crestCurve).add(midSwirl));
  })();

  mat.colorNode = Fn(() => {
    const vUv = uv();
    const t = uTime.mul(flowSpeed);
    const fallFrac = float(1.0).sub(vUv.y); // 0 top -> 1 bottom

    // Accelerate streaks slightly downward like real gravity-fed water
    const scrollA = vUv.y.mul(3.4).add(t.mul(1.85)).add(fallFrac.mul(fallFrac).mul(0.6));
    const scrollB = vUv.y.mul(6.2).add(t.mul(2.95));

    const warpX = sin(vUv.y.mul(9.0).add(t.mul(3.1))).mul(0.06);
    const colX = vUv.x.add(warpX);

    const streak1 = sin(colX.mul(18.0).add(sin(scrollA.mul(2.2)).mul(1.1)))
      .mul(cos(scrollA.mul(3.4).sub(colX.mul(7.0))))
      .mul(0.5)
      .add(0.5);
    const streak2 = sin(colX.mul(31.0).sub(cos(scrollB.mul(2.6)).mul(1.4)))
      .mul(sin(scrollB.mul(4.8).add(colX.mul(11.0))))
      .mul(0.5)
      .add(0.5);

    const ribbonFoam = smoothstep(0.46, 0.86, streak1.mul(0.62).add(streak2.mul(0.38)));
    const crestFoam = smoothstep(0.76, 0.98, vUv.y).mul(0.88);
    const plungeFoam = smoothstep(0.34, 0.0, vUv.y).mul(0.95);
    const totalFoam = clamp(ribbonFoam.mul(0.72).add(crestFoam).add(plungeFoam), 0.0, 1.0);

    const cWater = vec3(baseCol.r, baseCol.g, baseCol.b);
    const cDeep = cWater.mul(vec3(0.52, 0.72, 0.9));
    const cFoam = vec3(foamCol.r, foamCol.g, foamCol.b);

    // Fast backlit translucent falling water gradient (avoids extra full-screen framebuffer copy)
    const causticShimmer = sin(vUv.x.mul(22.0).add(t.mul(3.8))).mul(cos(vUv.y.mul(16.0).sub(t.mul(4.6)))).mul(0.5).add(0.5);
    const backlitTint = mix(cWater, vec3(0.46, 0.88, 0.98), causticShimmer.mul(0.32));
    const waterGrad = mix(backlitTint, cDeep, smoothstep(0.18, 0.72, vUv.y).mul(0.48));

    const wp = positionWorld;
    const wn = normalize(normalWorld);
    const viewDir = normalize(cameraPosition.sub(wp));
    const fresnel = pow(float(1.0).sub(clamp(abs(dot(wn, viewDir)), 0.0, 1.0)), 3.0);

    const sunBoost = isCave
      ? vec3(0.78, 0.94, 1.0)
      : mix(vec3(0.85, 0.94, 1.0), sharedU.uSunColor, 0.42);
    const litWater = waterGrad.add(sunBoost.mul(fresnel.mul(0.32)));
    const outCol = mix(litWater, cFoam.mul(mix(vec3(1.0), sharedU.uSunColor, isCave ? 0.08 : 0.2)), totalFoam);

    // Feathered side edges so waterfall sheet melts organically into flanking rocks
    const sideMask = smoothstep(0.0, 0.16, vUv.x).mul(smoothstep(1.0, 0.84, vUv.x));
    const bottomFeather = smoothstep(0.0, 0.08, vUv.y);
    const alpha = clamp(
      opacity.mul(mix(0.68, 0.98, totalFoam)).mul(sideMask).mul(bottomFeather),
      0.0,
      0.98
    );

    return vec4(min(outCol, vec3(1.35)), alpha);
  })();

  return mat;
}

/**
 * Animated radial expanding foam disc for waterfall plunge pools.
 */
export function createWaterfallPlungeFoamMaterial(
  timeUniform: { value: number },
  foamHex = '#ECFAFF',
  flowSpeed = 1.0
): THREE.Material {
  const uTime = asIslandFloatUniformNode(timeUniform, 0);
  const sharedU = getSharedBotwUniforms();
  const cFoam = new THREE.Color(foamHex);

  const mat = new MeshBasicNodeMaterial({
    color: cFoam,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  mat.colorNode = Fn(() => {
    const vUv = uv();
    const p = vUv.sub(0.5).mul(2.0);
    const r = length2D(p);
    const ang = sin(p.x.mul(7.0).add(p.y.mul(5.0))).mul(0.08);
    const rad = r.add(ang);

    const wave1 = smoothstep(
      0.38,
      0.86,
      sin(rad.mul(16.0).sub(uTime.mul(3.4 * flowSpeed))).mul(0.5).add(0.5)
    );
    const wave2 = smoothstep(
      0.42,
      0.9,
      cos(rad.mul(25.0).sub(uTime.mul(4.6 * flowSpeed)).add(p.x.mul(4.0))).mul(0.5).add(0.5)
    );
    const core = smoothstep(0.58, 0.08, rad);
    const outerFade = smoothstep(1.0, 0.34, rad);
    const foamVal = clamp(core.mul(0.75).add(wave1.mul(0.55).add(wave2.mul(0.45)).mul(outerFade)), 0.0, 1.0);
    const tint = vec3(cFoam.r, cFoam.g, cFoam.b).mul(mix(vec3(0.95), sharedU.uSunColor, 0.16));
    return vec4(tint, clamp(foamVal.mul(outerFade).mul(0.88), 0.0, 0.92));
  })();

  return mat;
}

function length2D(v: any) {
  return clamp(v.x.mul(v.x).add(v.y.mul(v.y)).sqrt(), 0.0, 2.0);
}

/**
 * Translucent rising waterfall spray mist ring around the plunge pool.
 */
function createWaterfallMistMaterial(timeUniform: { value: number }, flowSpeed = 1.0): THREE.Material {
  const uTime = asIslandFloatUniformNode(timeUniform, 0);
  const sharedU = getSharedBotwUniforms();

  const mat = new MeshBasicNodeMaterial({
    color: '#F0FAFF',
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  mat.colorNode = Fn(() => {
    const vUv = uv();
    const t = uTime.mul(0.65 * flowSpeed);
    const puff = sin(vUv.x.mul(9.4).add(t.mul(1.8)))
      .mul(cos(vUv.y.mul(6.2).sub(t.mul(2.4))))
      .mul(0.5)
      .add(0.5);
    const hFade = smoothstep(0.0, 0.25, vUv.y).mul(smoothstep(1.0, 0.15, vUv.y));
    const edgeFade = smoothstep(0.0, 0.22, vUv.x).mul(smoothstep(1.0, 0.78, vUv.x));
    const mistAlpha = clamp(puff.mul(hFade).mul(edgeFade).mul(0.46), 0.0, 0.44);
    const col = mix(vec3(0.86, 0.96, 1.0), sharedU.uSunColor, 0.18);
    return vec4(col, mistAlpha);
  })();

  return mat;
}

export interface OutdoorWaterfallSpec {
  id: string;
  topPos: [number, number, number];
  bottomPos: [number, number, number];
  width: number;
  baseColorHex?: string;
  foamColorHex?: string;
  flowSpeed?: number;
  plungeRadius?: number;
}

export function buildOutdoorWaterfallRig(
  spec: OutdoorWaterfallSpec,
  timeUniform: { value: number },
  style: VisualStyleId
): THREE.Group {
  const g = new THREE.Group();
  g.name = `waterfall-${spec.id}`;
  g.userData.skipBotwStyle = true;

  const topV = new THREE.Vector3(...spec.topPos);
  const botV = new THREE.Vector3(...spec.bottomPos);
  const dropH = Math.max(1.8, topV.y - botV.y);
  const dx = botV.x - topV.x;
  const dz = botV.z - topV.z;
  const horizSpan = Math.max(0.5, Math.hypot(dx, dz));
  const yaw = Math.atan2(dx, dz);

  // Build sloped, gracefully curved waterfall ribbon geometry from crest down to plunge pool
  const cols = 10;
  const rows = 16;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r <= rows; r++) {
    const v = r / rows; // 0 = bottom, 1 = top crest
    const fallT = 1 - v; // 0 = top, 1 = bottom
    // Parabolic ballistic water trajectory: launches forward then plunges down cleanly
    const zLocal = (1 - Math.pow(1 - fallT, 1.45)) * horizSpan;
    const yLocal = v * dropH;
    const spreadW = spec.width * (0.86 + fallT * 0.28);

    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const xLocal = (u - 0.5) * spreadW;
      // Subtle convex barrel profile so waterfall catches angled sunlight beautifully
      const bowZ = Math.cos((u - 0.5) * Math.PI) * 0.42;
      positions.push(xLocal, yLocal, zLocal + bowZ);
      uvs.push(u, v);
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c;
      const b = a + 1;
      const d = a + (cols + 1);
      const e = d + 1;
      indices.push(a, b, d, b, e, d);
    }
  }

  const sheetGeo = new THREE.BufferGeometry();
  sheetGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  sheetGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  sheetGeo.setIndex(indices);
  sheetGeo.computeVertexNormals();

  const wfMat = createWaterfallTslMaterial(timeUniform, {
    baseColorHex: spec.baseColorHex ?? (style === 'celToon' ? '#36BDF2' : '#2FA9D6'),
    foamColorHex: spec.foamColorHex ?? '#EFFBFF',
    flowSpeed: spec.flowSpeed ?? 1.05,
    opacity: 0.9,
  });

  const rigPivot = new THREE.Group();
  rigPivot.position.set(topV.x, botV.y, topV.z);
  rigPivot.rotation.y = yaw;

  const sheetMesh = new THREE.Mesh(sheetGeo, wfMat);
  sheetMesh.renderOrder = 3;
  rigPivot.add(sheetMesh);

  // Moss-topped granite crest boulders framing the waterfall spill lip cleanly
  const rockGeo = createFacetedRockGeometry(1.0, 1.0, 0.9, 1.0, 31);
  const wetGraniteMat = new THREE.MeshStandardMaterial({
    color: '#4E5860',
    roughness: 0.46,
    flatShading: true,
  });
  for (const side of [-1, 1]) {
    const rock = new THREE.Mesh(rockGeo, wetGraniteMat);
    rock.position.set(side * (spec.width * 0.52), dropH - 0.35, 0.25);
    rock.scale.set(spec.width * 0.34, Math.min(2.6, dropH * 0.35), spec.width * 0.32);
    rock.rotation.set(0.15, side * 0.7, side * 0.25);
    rock.castShadow = true;
    rock.receiveShadow = true;
    rigPivot.add(rock);
  }
  g.add(rigPivot);

  // Churning Plunge-Pool Foam Disc resting cleanly on water surface
  const plungeR = spec.plungeRadius ?? Math.max(3.6, spec.width * 0.95);
  const foamGeo = new THREE.CircleGeometry(plungeR, 28);
  foamGeo.rotateX(-Math.PI / 2);
  const foamMat = createWaterfallPlungeFoamMaterial(
    timeUniform,
    spec.foamColorHex ?? '#EFFBFF',
    spec.flowSpeed ?? 1.05
  );
  const foamDisc = new THREE.Mesh(foamGeo, foamMat);
  foamDisc.position.set(botV.x, botV.y + 0.08, botV.z);
  foamDisc.renderOrder = 4;
  g.add(foamDisc);

  // Soft curved rising mist veil wrapping the base of the cascade
  const mistGeo = new THREE.CylinderGeometry(
    plungeR * 0.68,
    plungeR * 0.96,
    Math.min(4.6, dropH * 0.45),
    18,
    1,
    true,
    -Math.PI * 0.45,
    Math.PI * 0.9
  );
  const mistMat = createWaterfallMistMaterial(timeUniform, spec.flowSpeed ?? 1.05);
  const mistMesh = new THREE.Mesh(mistGeo, mistMat);
  mistMesh.position.set(botV.x, botV.y + Math.min(2.2, dropH * 0.22), botV.z);
  mistMesh.rotation.y = yaw;
  mistMesh.renderOrder = 5;
  g.add(mistMesh);

  return g;
}

/**
 * Builds signature outdoor waterfalls matched to Floating Island topography:
 * 1) Titanspine Twin Cataract plunging down the northern cliffside into Azure Pine Lake
 * 2) Sylvan Spring Cascade spilling from the eastern mossy rock shelf into Whispering Lilypond
 */
export function buildWorldWaterfallsGroup(
  terrain: TerrainData,
  timeUniform: { value: number },
  style: VisualStyleId
): THREE.Group | null {
  const worldRadius = getTerrainRadius(terrain);
  const waterBodies = terrain.waterBodies ?? [];
  const hasConiferLake = waterBodies.some((wb) => wb.id === 'wb-conifer-lake');
  const hasLilypond = waterBodies.some((wb) => wb.id === 'wb-lilypad-pond');
  if (worldRadius < 500 || (!hasConiferLake && !hasLilypond)) {
    return null;
  }

  const group = new THREE.Group();
  group.name = 'WorldWaterfalls';

  if (hasConiferLake) {
    const lakeWaterY = IslandTerrain.waterLevel + 0.22 + 0.03;
    // Main broad alpine cataract pouring down Pinecrest slope into north cove of Azure Pine Lake
    const mainTopY = Math.max(lakeWaterY + 11.5, sampleTerrainHeight(terrain, 206, -286));
    group.add(
      buildOutdoorWaterfallRig(
        {
          id: 'titanspine-main-cataract',
          topPos: [206, mainTopY + 0.4, -286],
          bottomPos: [215, lakeWaterY, -264],
          width: 7.4,
          baseColorHex: '#2AB5DC',
          foamColorHex: '#F2FCFF',
          flowSpeed: 1.15,
          plungeRadius: 7.8,
        },
        timeUniform,
        style
      )
    );
    // Flanking secondary alpine ribbon cataract just to the east
    const sideTopY = Math.max(lakeWaterY + 8.5, sampleTerrainHeight(terrain, 224, -281));
    group.add(
      buildOutdoorWaterfallRig(
        {
          id: 'titanspine-side-cataract',
          topPos: [224, sideTopY + 0.35, -281],
          bottomPos: [229, lakeWaterY, -263],
          width: 3.9,
          baseColorHex: '#35BCE0',
          foamColorHex: '#F2FCFF',
          flowSpeed: 1.05,
          plungeRadius: 4.5,
        },
        timeUniform,
        style
      )
    );
  }

  if (hasLilypond) {
    const pondWaterY = IslandTerrain.waterLevel + 2.35 + 0.03;
    const ledgeY = Math.max(pondWaterY + 4.4, sampleTerrainHeight(terrain, 270, 221));
    group.add(
      buildOutdoorWaterfallRig(
        {
          id: 'lilypond-spring-cascade',
          topPos: [270, ledgeY + 0.3, 221],
          bottomPos: [256, pondWaterY, 217],
          width: 3.4,
          baseColorHex: '#3AC3AF',
          foamColorHex: '#EEFFF9',
          flowSpeed: 0.92,
          plungeRadius: 3.8,
        },
        timeUniform,
        style
      )
    );
  }

  return group.children.length > 0 ? group : null;
}

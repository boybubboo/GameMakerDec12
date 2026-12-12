import {
  createDefaultCanopyConfig,
  createDefaultSpeciesConfig,
} from '../../data/canopyEnginePresets';
import * as THREE from 'three';
import {
  OBJECT_PRIMITIVE_CATALOG,
  buildPartGeometry,
  centerAndGroundObjectDoc,
  computePartWorldMatrix,
  createDefaultMaterialFinish,
  createDefaultPartSpec,
} from '../../three/rendering/objectMakerBuilder';
import {
  performBooleanCsg,
  serializeBufferGeometry,
} from '../../three/rendering/meshCsg';
import {
  PLANT_SHAPE_CATALOG,
  createClusterGroupAndParts,
  createStarterPlantDoc,
  getPlantShapeMeta,
  isPlantShape,
} from '../../three/foliage/plantMakerBuilder';
import type {
  AssetCategory,
  BuildingMaterialId,
  CanopyCrownSilhouette,
  CanopyLeafShape,
  ConiferShapeStyle,
  FeatureFrequency,
  FruitDistributionMode,
  LeafSeasonPresetId,
  MechanismKind,
  ObjectAttachBodyPart,
  ObjectMakerDoc,
  ObjectMechanism,
  ObjectPartSpec,
  ObjectPrimitiveShapeId,
  ObjectSdfBlobConfig,
  ObjectSdfNode,
  ObjectSplineConfig,
  ObjectSplineProfile,
  PlantClusterLayout,
  PlantClusterRecipe,
  PlantLeafPatternId,
  PlantShapeId,
  StylizedCanopyConfig,
  TreeBarkStyle,
  TreeGeneratorMode,
  TreeSpeciesType,
} from '../../types/maker';
import {
  uid,
} from '../../utils/terrain';
import { num, str, hexColor, oneOf, vec3 } from './shared';

const VALID_OBJECT_SHAPES = OBJECT_PRIMITIVE_CATALOG.map((p) => p.id);
const VALID_MATERIALS: BuildingMaterialId[] = [
  'hewnStone',
  'sandstone',
  'randomCobble',
  'squareFlagstone',
  'crackedSlate',
  'masonryBrick',
  'wattlePlaster',
  'packedDirt',
  'timberPlank',
  'roundLogs',
  'weatheredSlats',
  'thatchedStraw',
  'clayTile',
  'woodShingle',
  'rustedIron',
];
const VALID_ATTACH_PARTS: ObjectAttachBodyPart[] = [
  'rightHand',
  'leftHand',
  'head',
  'back',
  'hips',
];

export interface SanitizedObjectResult {
  name: string;
  category: AssetCategory;
  summary: string;
  attachBodyPart: ObjectAttachBodyPart | null;
  doc: ObjectMakerDoc;
  mechanisms: ObjectMechanism[];
}

export interface ObjectApplyExistingState {
  doc: ObjectMakerDoc;
  mechanisms: ObjectMechanism[];
  name?: string;
  category?: AssetCategory;
  attachBodyPart?: ObjectAttachBodyPart | null;
  modifyExisting?: boolean;
}

export function sanitizeObjectMakerResult(
  raw: Record<string, unknown>,
  existing?: ObjectApplyExistingState
): SanitizedObjectResult {
  const isModify = Boolean(existing?.modifyExisting && existing.doc.parts.length > 0);
  const name = str(raw.name, isModify && existing?.name ? existing.name : 'AI Prop');
  const category = oneOf<AssetCategory>(
    raw.category,
    ['prop', 'scenery', 'building'],
    isModify && existing?.category ? existing.category : 'prop'
  );
  const summary = str(raw.summary, isModify ? `Modified ${name}` : `Generated ${name}`);
  const attachBodyPart =
    raw.attachBodyPart === null
      ? null
      : typeof raw.attachBodyPart === 'string' &&
          VALID_ATTACH_PARTS.includes(raw.attachBodyPart as ObjectAttachBodyPart)
        ? (raw.attachBodyPart as ObjectAttachBodyPart)
        : isModify
          ? existing?.attachBodyPart ?? null
          : null;

  const buildSanitizedPart = (
    p: Record<string, unknown>,
    idx: number,
    prevPart?: ObjectPartSpec
  ): ObjectPartSpec => {
    const shape = oneOf<ObjectPrimitiveShapeId>(
      p.shape,
      VALID_OBJECT_SHAPES,
      prevPart?.shape ?? 'cube'
    );
    const base = prevPart ?? createDefaultPartSpec(shape);
    const hasMat =
      typeof p.materialId === 'string' &&
      VALID_MATERIALS.includes(p.materialId as BuildingMaterialId);
    const matId = hasMat ? (p.materialId as BuildingMaterialId) : undefined;
    const finish = matId
      ? createDefaultMaterialFinish(
          matId,
          hexColor(p.color, prevPart?.material.color ?? '#CBD5E1')
        )
      : prevPart?.material ??
        createDefaultMaterialFinish(undefined, hexColor(p.color, '#CBD5E1'));

    const emissiveHex =
      typeof p.emissive === 'string' ? hexColor(p.emissive, '') : '';

    // Deformers (accept either top-level p.taperStart or nested p.modifiers.taperStart)
    const modRaw =
      p.modifiers && typeof p.modifiers === 'object'
        ? (p.modifiers as Record<string, unknown>)
        : {};
    const getMod = (k: string) => (modRaw[k] !== undefined ? modRaw[k] : p[k]);

    const rawTaperStart = getMod('taperStart');
    const rawTaperEnd = getMod('taperEnd');
    const rawSmoothStart = getMod('taperSmoothStart');
    const rawSmoothEnd = getMod('taperSmoothEnd');
    const rawBendAngle = getMod('bendAngle');
    const rawBendAxis = getMod('bendAxis');
    const rawTwistAngle = getMod('twistAngle');

    const modifiers = {
      ...base.modifiers,
      bevel:
        getMod('bevel') !== undefined
          ? num(getMod('bevel'), base.modifiers.bevel, 0, 0.35)
          : base.modifiers.bevel,
      segments:
        getMod('segments') !== undefined
          ? Math.round(num(getMod('segments'), base.modifiers.segments ?? 16, 8, 32))
          : base.modifiers.segments,
      taperStart:
        rawTaperStart !== undefined
          ? num(rawTaperStart, base.modifiers.taperStart ?? 1, 0.05, 2.2)
          : base.modifiers.taperStart,
      taperEnd:
        rawTaperEnd !== undefined
          ? num(rawTaperEnd, base.modifiers.taperEnd ?? 1, 0.05, 2.2)
          : base.modifiers.taperEnd,
      taperSmoothStart:
        rawSmoothStart !== undefined
          ? num(rawSmoothStart, base.modifiers.taperSmoothStart ?? 0.35, 0.05, 1)
          : base.modifiers.taperSmoothStart,
      taperSmoothEnd:
        rawSmoothEnd !== undefined
          ? num(rawSmoothEnd, base.modifiers.taperSmoothEnd ?? 0.35, 0.05, 1)
          : base.modifiers.taperSmoothEnd,
      bendAngle:
        rawBendAngle !== undefined
          ? num(rawBendAngle, base.modifiers.bendAngle ?? 0, -170, 170)
          : base.modifiers.bendAngle,
      bendAxis:
        rawBendAxis === 'x' || rawBendAxis === 'z'
          ? (rawBendAxis as 'x' | 'z')
          : base.modifiers.bendAxis,
      twistAngle:
        rawTwistAngle !== undefined
          ? num(rawTwistAngle, base.modifiers.twistAngle ?? 0, -360, 360)
          : base.modifiers.twistAngle,
    };

    // Sanitize splineConfig (accept nested p.splineConfig or top-level p.points)
    let splineConfig: ObjectSplineConfig | undefined = base.splineConfig;
    const rawSpline =
      p.splineConfig && typeof p.splineConfig === 'object'
        ? (p.splineConfig as Record<string, unknown>)
        : Array.isArray(p.points)
          ? p
          : null;
    if (shape === 'splineTube' && rawSpline) {
      const rawPts = Array.isArray(rawSpline.points) ? rawSpline.points : [];
      const parsedPts: [number, number, number][] = [];
      for (const entry of rawPts.slice(0, 16)) {
        if (Array.isArray(entry) && entry.length >= 3) {
          parsedPts.push([
            num(entry[0], 0, -4, 4),
            num(entry[1], 0, -4, 4),
            num(entry[2], 0, -4, 4),
          ]);
        }
      }
      const fallbackPts = base.splineConfig?.points ?? [
        [0, -0.6, -0.14],
        [0, 0, 0.14],
        [0, 0.6, -0.14],
      ];
      const finalPts = parsedPts.length >= 2 ? parsedPts : fallbackPts;
      const rawRadii = Array.isArray(rawSpline.pointRadii) ? rawSpline.pointRadii : null;
      const pointRadii =
        rawRadii && rawRadii.length === finalPts.length
          ? rawRadii.map((r) => num(r, 1, 0.08, 3.0))
          : undefined;
      splineConfig = {
        points: finalPts,
        ...(pointRadii ? { pointRadii } : {}),
        profile: oneOf<ObjectSplineProfile>(
          rawSpline.profile,
          ['round', 'oval', 'flatStave', 'beveledBar'],
          base.splineConfig?.profile ?? 'round'
        ),
        radius: num(rawSpline.radius, base.splineConfig?.radius ?? 0.045, 0.006, 0.6),
        ovalness: num(rawSpline.ovalness, base.splineConfig?.ovalness ?? 0.55, 0.15, 2.0),
        taperStart: num(rawSpline.taperStart ?? modifiers.taperStart, 1, 0.05, 2.2),
        taperEnd: num(rawSpline.taperEnd ?? modifiers.taperEnd, 1, 0.05, 2.2),
        taperSmoothStart: num(rawSpline.taperSmoothStart ?? modifiers.taperSmoothStart, 0.35, 0.05, 1),
        taperSmoothEnd: num(rawSpline.taperSmoothEnd ?? modifiers.taperSmoothEnd, 0.35, 0.05, 1),
        closed: Boolean(rawSpline.closed),
        steps: Math.round(num(rawSpline.steps, Math.max(24, finalPts.length * 7), 12, 72)),
        radialSegments: Math.round(num(rawSpline.radialSegments ?? modifiers.segments, 14, 6, 24)),
        mirrorSymmetry: oneOf(rawSpline.mirrorSymmetry, ['none', 'y', 'x'] as const, 'none'),
      };
    }

    // Sanitize latheProfile
    let latheProfile: [number, number][] | undefined = base.latheProfile;
    if (shape === 'lathe' && Array.isArray(p.latheProfile)) {
      const pts: [number, number][] = [];
      for (const entry of p.latheProfile.slice(0, 24)) {
        if (Array.isArray(entry) && entry.length >= 2) {
          pts.push([num(entry[0], 0.15, 0.004, 2.5), num(entry[1], 0, -3, 3)]);
        }
      }
      if (pts.length >= 2) latheProfile = pts;
    }

    // Sanitize sdfBlobConfig
    let sdfBlobConfig: ObjectSdfBlobConfig | undefined = base.sdfBlobConfig;
    const rawSdf =
      p.sdfBlobConfig && typeof p.sdfBlobConfig === 'object'
        ? (p.sdfBlobConfig as Record<string, unknown>)
        : Array.isArray(p.sdfPrimitives)
          ? { primitives: p.sdfPrimitives }
          : null;
    if (shape === 'sdfBlob' && rawSdf) {
      const rawNodes = Array.isArray(rawSdf.primitives) ? rawSdf.primitives : [];
      const nodes: ObjectSdfNode[] = [];
      for (const entry of rawNodes.slice(0, 14)) {
        if (!entry || typeof entry !== 'object') continue;
        const n = entry as Record<string, unknown>;
        const rawKind =
          n.kind === 'box'
            ? 'roundedBox'
            : n.kind === 'cone'
              ? 'capsule'
              : n.kind;
        nodes.push({
          kind: oneOf(rawKind, ['ellipsoid', 'capsule', 'roundedBox'] as const, 'ellipsoid'),
          op: n.op === 'sub' ? 'sub' : 'add',
          a: vec3(n.a, [0, 0, 0], -3, 3),
          b: vec3(n.b, [0.22, 0.22, 0.22], -3, 3),
          ...(n.startRadius !== undefined ? { startRadius: num(n.startRadius, 0.14, 0.015, 0.8) } : {}),
          ...(n.midRadius !== undefined ? { midRadius: num(n.midRadius, 0.14, 0.015, 0.8) } : {}),
          ...(n.endRadius !== undefined ? { endRadius: num(n.endRadius, 0.12, 0.01, 0.8) } : {}),
          ...(n.curvature !== undefined ? { curvature: num(n.curvature, 0, -0.8, 0.8) } : {}),
          ...(n.roundness !== undefined ? { roundness: num(n.roundness, 0.05, 0.005, 0.3) } : {}),
        });
      }
      if (nodes.length > 0) {
        sdfBlobConfig = {
          blendK: num(rawSdf.blendK, 0.12, 0.02, 0.4),
          resolution: Math.round(num(rawSdf.resolution, 28, 18, 38)),
          primitives: nodes,
        };
      }
    }

    return {
      ...base,
      id: prevPart?.id ?? uid(),
      shape,
      name: str(p.name, prevPart?.name ?? `Part_${idx + 1}`),
      position:
        p.position !== undefined
          ? vec3(p.position, base.position, category === 'building' ? -5.5 : -4, category === 'building' ? 5.5 : 4)
          : base.position,
      rotation:
        p.rotation !== undefined
          ? vec3(p.rotation, base.rotation, -180, 180)
          : base.rotation,
      dimensions:
        p.dimensions !== undefined
          ? vec3(p.dimensions, base.dimensions, 0.01, category === 'building' ? 5.5 : 4)
          : base.dimensions,
      modifiers,
      ...(splineConfig ? { splineConfig } : {}),
      ...(latheProfile ? { latheProfile } : {}),
      ...(sdfBlobConfig ? { sdfBlobConfig } : {}),
      ...(p.isCutter === true ? { isCutter: true } : {}),
      material: {
        ...finish,
        color:
          typeof p.color === 'string'
            ? hexColor(p.color, finish.color)
            : finish.color,
        roughness:
          p.roughness !== undefined
            ? num(p.roughness, finish.roughness, 0.05, 1)
            : finish.roughness,
        metalness:
          p.metalness !== undefined
            ? num(p.metalness, finish.metalness, 0, 1)
            : finish.metalness,
        ...(emissiveHex
          ? {
              emissive: emissiveHex,
              emissiveIntensity: num(
                p.emissiveIntensity,
                finish.emissiveIntensity ?? 1.0,
                0,
                3
              ),
            }
          : {}),
      },
    };
  };

  const rawParts = Array.isArray(raw.parts) ? raw.parts : [];
  let parts: ObjectPartSpec[] = [];
  const cutterTargetsById = new Map<string, string[]>();

  const trackCutTargets = (partId: string, entry: Record<string, unknown>) => {
    if (entry.isCutter === true && Array.isArray(entry.cutTargets)) {
      const list = entry.cutTargets
        .map((t) => (typeof t === 'string' ? t.trim().toLowerCase() : ''))
        .filter(Boolean);
      if (list.length > 0) cutterTargetsById.set(partId, list);
    }
  };

  if (isModify && existing && raw.replaceAll !== true) {
    parts = existing.doc.parts.map((pt) => ({ ...pt }));
    rawParts.slice(0, 28).forEach((entry, idx) => {
      if (!entry || typeof entry !== 'object') return;
      const p = entry as Record<string, unknown>;
      const targetName = typeof p.name === 'string' ? p.name.trim().toLowerCase() : '';
      const matchIdx = targetName
        ? parts.findIndex((existingPt) => existingPt.name.toLowerCase() === targetName)
        : -1;
      if (matchIdx >= 0) {
        parts[matchIdx] = buildSanitizedPart(p, matchIdx, parts[matchIdx]);
        trackCutTargets(parts[matchIdx].id, p);
      } else {
        const added = buildSanitizedPart(p, parts.length + idx);
        parts.push(added);
        trackCutTargets(added.id, p);
      }
    });
  } else {
    rawParts.slice(0, 28).forEach((entry, idx) => {
      if (!entry || typeof entry !== 'object') return;
      const p = entry as Record<string, unknown>;
      const added = buildSanitizedPart(p, idx);
      parts.push(added);
      trackCutTargets(added.id, p);
    });
  }

  // Automatically execute CSG boolean subtract for any AI cutter parts (`isCutter: true`)
  const cutters = parts.filter((pt) => pt.isCutter);
  if (cutters.length > 0) {
    let solids = parts.filter((pt) => !pt.isCutter);
    const tempDoc: ObjectMakerDoc = { version: 1, parts, groups: existing?.doc.groups ?? [] };
    for (const cutter of cutters) {
      const cutGeo = buildPartGeometry(cutter);
      const cutMat = computePartWorldMatrix(tempDoc, cutter);
      cutGeo.computeBoundingBox();
      const cutBox = cutGeo.boundingBox?.clone().applyMatrix4(cutMat);
      const targetNames = cutterTargetsById.get(cutter.id);

      solids = solids.map((solid) => {
        if (targetNames && !targetNames.includes(solid.name.toLowerCase())) {
          return solid;
        }
        const solidGeo = buildPartGeometry(solid);
        const solidMat = computePartWorldMatrix(tempDoc, solid);
        solidGeo.computeBoundingBox();
        const solidBox = solidGeo.boundingBox?.clone().applyMatrix4(solidMat);
        if (cutBox && solidBox && !cutBox.intersectsBox(solidBox)) {
          solidGeo.dispose();
          return solid;
        }
        const csgRes = performBooleanCsg('subtract', solidGeo, solidMat, cutGeo, cutMat);
        solidGeo.dispose();
        if (!csgRes) return solid;

        csgRes.geometry.computeBoundingBox();
        const sz = new THREE.Vector3();
        csgRes.geometry.boundingBox?.getSize(sz);
        const baked = serializeBufferGeometry(csgRes.geometry);
        csgRes.geometry.dispose();
        return {
          ...solid,
          parentGroupId: null,
          shape: 'csgResult',
          position: [
            Number(csgRes.center.x.toFixed(4)),
            Number(csgRes.center.y.toFixed(4)),
            Number(csgRes.center.z.toFixed(4)),
          ],
          rotation: [0, 0, 0],
          dimensions: [
            Number(Math.max(0.01, sz.x).toFixed(3)),
            Number(Math.max(0.01, sz.y).toFixed(3)),
            Number(Math.max(0.01, sz.z).toFixed(3)),
          ],
          modifiers: {
            ...solid.modifiers,
            bevel: 0,
            chamfer: 0,
            roundness: 0,
            edgeWear: 0,
            bendAngle: 0,
            twistAngle: 0,
            taperStart: 1,
            taperEnd: 1,
          },
          bakedGeometry: baked,
        };
      });
      cutGeo.dispose();
    }
    if (solids.length > 0) {
      parts = solids;
    }
  }

  if (parts.length === 0) {
    parts.push(createDefaultPartSpec('cube'));
  }

  const rawDoc: ObjectMakerDoc = isModify && existing
    ? {
        ...existing.doc,
        parts,
        attachBodyPart: attachBodyPart ?? undefined,
      }
    : {
        version: 1,
        parts,
        groups: [],
        attachBodyPart: attachBodyPart ?? undefined,
      };
  const doc = isModify && existing ? rawDoc : centerAndGroundObjectDoc(rawDoc).doc;

  const rawMechs = Array.isArray(raw.mechanisms) ? raw.mechanisms : [];
  const mechanisms: ObjectMechanism[] = isModify && existing ? [...existing.mechanisms] : [];
  rawMechs.slice(0, 4).forEach((entry) => {
    if (!entry || typeof entry !== 'object') return;
    const m = entry as Record<string, unknown>;
    const targetName = str(m.targetPartName, '');
    const matchPart =
      doc.parts.find((pt) => pt.name.toLowerCase() === targetName.toLowerCase()) ??
      doc.parts[0];
    if (!matchPart) return;
    const mechKind = oneOf<MechanismKind>(
      m.kind,
      ['hinge', 'slider', 'spinner', 'pendulum', 'springBounce', 'transporter'],
      'hinge'
    );
    const defaultTriggers =
      mechKind === 'springBounce'
        ? [
            {
              id: uid(),
              event: 'playerTouches' as const,
              radius: 1.5,
              action: 'open' as const,
              condition: 'none' as const,
              sound: 'jump' as const,
            },
          ]
        : mechKind === 'transporter'
        ? [
            {
              id: uid(),
              event: 'playerUses' as const,
              radius: 2.2,
              action: 'toggle' as const,
              condition: 'none' as const,
              sound: 'sparkle' as const,
            },
          ]
        : [];
    const nextMech: ObjectMechanism = {
      id: uid(),
      name: str(m.name, `${matchPart.name} Motion`),
      targetNodePath: matchPart.name,
      targetLabel: matchPart.name,
      kind: mechKind,
      axis: oneOf(m.axis, ['x', 'y', 'z'] as const, mechKind === 'pendulum' ? 'z' : 'y'),
      pivot: [...matchPart.position] as [number, number, number],
      restAngleDeg: 0,
      openAngleDeg: num(m.openAngleDeg, 90, -180, 180),
      restOffset: 0,
      openOffset: num(m.openOffset, mechKind === 'springBounce' ? 0.45 : 0.5, -2, 2),
      duration: num(m.duration, mechKind === 'springBounce' ? 0.25 : 0.7, 0.15, 4),
      easing: 'smooth',
      playbackMode: mechKind === 'spinner' || mechKind === 'pendulum' ? 'loop' : 'toggle',
      spinSpeedDegPerSec:
        mechKind === 'spinner' ? num(m.spinSpeedDegPerSec, 150, -720, 720) : undefined,
      swingAmplitudeDeg:
        mechKind === 'pendulum' ? num(m.swingAmplitudeDeg, 48, 5, 140) : undefined,
      swingFrequencyHz:
        mechKind === 'pendulum' ? num(m.swingFrequencyHz, 0.7, 0.15, 3.0) : undefined,
      bounceVelocity:
        mechKind === 'springBounce' ? num(m.bounceVelocity, 18.5, 6, 36) : undefined,
      transportLabel:
        mechKind === 'transporter' ? str(m.transportLabel, 'Warp!') : undefined,
      isHazard: Boolean(m.isHazard),
      triggers: defaultTriggers,
    };
    const existingMechIdx = mechanisms.findIndex(
      (em) => em.name.toLowerCase() === nextMech.name.toLowerCase()
    );
    if (existingMechIdx >= 0) {
      mechanisms[existingMechIdx] = { ...nextMech, id: mechanisms[existingMechIdx].id };
    } else {
      mechanisms.push(nextMech);
    }
  });

  return { name, category, summary, attachBodyPart, doc, mechanisms };
}

// ---------------------------------------------------------------------------
// 2. PLANT MAKER SANITIZER
// ---------------------------------------------------------------------------
const VALID_PLANT_SHAPES = PLANT_SHAPE_CATALOG.map((p) => p.id);
const VALID_PLANT_PATTERNS: PlantLeafPatternId[] = [
  'solid',
  'veins',
  'ribs',
  'variegated',
  'spotted',
  'striped',
  'gradientTip',
  'bioluminescent',
];

export interface SanitizedPlantResult {
  name: string;
  summary: string;
  doc: ObjectMakerDoc;
}

export function sanitizePlantMakerResult(
  raw: Record<string, unknown>,
  existing?: { doc: ObjectMakerDoc; name?: string; modifyExisting?: boolean }
): SanitizedPlantResult {
  const isModify = Boolean(existing?.modifyExisting);
  const name = str(raw.name, isModify && existing?.name ? existing.name : 'AI Botanical Plant');
  const summary = str(raw.summary, isModify ? `Modified ${name}` : `Generated ${name}`);
  const prevClusterGroup = isModify ? existing?.doc.groups[0] : undefined;
  const prevRecipe = prevClusterGroup?.plantCluster;

  const rawCluster =
    raw.cluster && typeof raw.cluster === 'object'
      ? (raw.cluster as Record<string, unknown>)
      : {};
  const hasClusterUpdates = Object.keys(rawCluster).length > 0;

  let clusterParts: ObjectPartSpec[] = [];
  let clusterGroups = existing?.doc.groups ?? [];

  if (!isModify || !prevRecipe || hasClusterUpdates) {
    const shape = oneOf<PlantShapeId>(
      rawCluster.shape,
      VALID_PLANT_SHAPES,
      prevRecipe?.shape ?? 'leafBanana'
    );
    const meta = getPlantShapeMeta(shape);
    const pattern = oneOf<PlantLeafPatternId>(
      rawCluster.pattern,
      VALID_PLANT_PATTERNS,
      prevRecipe?.basePlant?.pattern ?? meta.defaultPattern
    );
    const dims =
      rawCluster.baseDimensions !== undefined
        ? vec3(rawCluster.baseDimensions, prevRecipe?.baseDimensions ?? [...meta.defaultSize], 0.05, 2.5)
        : prevRecipe?.baseDimensions ?? [...meta.defaultSize];
    const baseColor = hexColor(
      rawCluster.baseColor,
      prevRecipe?.baseColor ?? meta.defaultColor
    );

    const recipe: PlantClusterRecipe = {
      target: oneOf(
        rawCluster.target,
        ['leaf', 'petal', 'fantasy'] as const,
        prevRecipe?.target ?? 'leaf'
      ),
      shape,
      count:
        rawCluster.count !== undefined
          ? Math.round(num(rawCluster.count, prevRecipe?.count ?? 8, 2, 20))
          : prevRecipe?.count ?? 8,
      layout: oneOf<PlantClusterLayout>(
        rawCluster.layout,
        ['fan', 'randomCenter', 'spiral'],
        prevRecipe?.layout ?? 'fan'
      ),
      symmetrical:
        typeof rawCluster.symmetrical === 'boolean'
          ? rawCluster.symmetrical
          : prevRecipe?.symmetrical ?? false,
      randomness: num(rawCluster.randomness, prevRecipe?.randomness ?? 0.28, 0, 1),
      fanAngleDeg: num(rawCluster.fanAngleDeg, prevRecipe?.fanAngleDeg ?? 50, 10, 85),
      arcSpanDeg: num(rawCluster.arcSpanDeg, prevRecipe?.arcSpanDeg ?? 360, 60, 360),
      centerRadius: num(rawCluster.centerRadius, prevRecipe?.centerRadius ?? 0.08, 0, 0.6),
      hubHeight: num(rawCluster.hubHeight, prevRecipe?.hubHeight ?? 0.14, 0, 0.9),
      minScale: num(rawCluster.minScale, prevRecipe?.minScale ?? 0.78, 0.3, 1.5),
      maxScale: num(rawCluster.maxScale, prevRecipe?.maxScale ?? 1.2, 0.4, 2.0),
      tierLayers: Math.round(
        num(rawCluster.tierLayers, prevRecipe?.tierLayers ?? 2, 1, 3)
      ),
      includeFlowerCore:
        typeof rawCluster.includeFlowerCore === 'boolean'
          ? rawCluster.includeFlowerCore
          : prevRecipe?.includeFlowerCore ?? false,
      coreColor: hexColor(rawCluster.coreColor, prevRecipe?.coreColor ?? '#F59E0B'),
      baseDimensions: dims,
      baseColor,
      seed: prevRecipe?.seed ?? Math.floor(Math.random() * 9000 + 100),
      basePlant: {
        pattern,
        accentColor: hexColor(
          rawCluster.accentColor,
          prevRecipe?.basePlant?.accentColor ?? meta.defaultAccentColor
        ),
        tipColor: hexColor(
          rawCluster.tipColor,
          prevRecipe?.basePlant?.tipColor ?? meta.defaultTipColor
        ),
        emissiveColor:
          typeof rawCluster.emissiveColor === 'string'
            ? hexColor(rawCluster.emissiveColor, baseColor)
            : prevRecipe?.basePlant?.emissiveColor,
        emissiveIntensity: num(
          rawCluster.emissiveIntensity,
          prevRecipe?.basePlant?.emissiveIntensity ?? meta.defaultEmissiveIntensity ?? 0,
          0,
          2.5
        ),
        droop: num(rawCluster.droop, prevRecipe?.basePlant?.droop ?? meta.defaultDroop, -1, 1),
        cup: num(rawCluster.cup, prevRecipe?.basePlant?.cup ?? meta.defaultCup, 0, 1),
        ruffle: num(rawCluster.ruffle, prevRecipe?.basePlant?.ruffle ?? meta.defaultRuffle, 0, 1),
        veinDepth: num(rawCluster.veinDepth, prevRecipe?.basePlant?.veinDepth ?? 0.48, 0, 1),
        doubleSided: true,
      },
    };

    const builtCluster = createClusterGroupAndParts(recipe, `${name}_Cluster`);
    clusterParts = builtCluster.parts;
    clusterGroups = [builtCluster.group];
  } else if (prevClusterGroup) {
    clusterParts = existing!.doc.parts.filter((pt) => pt.parentGroupId === prevClusterGroup.id);
    clusterGroups = existing!.doc.groups;
  }

  const prevExtras =
    isModify && existing
      ? existing.doc.parts.filter(
          (pt) => !pt.parentGroupId || pt.parentGroupId !== prevClusterGroup?.id
        )
      : [];
  const extraParts: ObjectPartSpec[] = [...prevExtras];
  const rawExtras = Array.isArray(raw.extraParts) ? raw.extraParts : [];
  rawExtras.slice(0, 8).forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object') return;
    const ep = entry as Record<string, unknown>;
    const eShape = isPlantShape(String(ep.shape ?? ''))
      ? (ep.shape as PlantShapeId)
      : 'stemCurved';
    const eMeta = getPlantShapeMeta(eShape);
    const base = createDefaultPartSpec(eShape);
    const col = hexColor(ep.color, eMeta.defaultColor);
    const em = typeof ep.emissive === 'string' ? hexColor(ep.emissive, '') : '';
    extraParts.push({
      ...base,
      id: uid(),
      name: str(ep.name, `${eMeta.defaultName}_${idx + 1}`),
      position: vec3(ep.position, [0, 0.25, 0], -2, 2),
      dimensions: vec3(ep.dimensions, eMeta.defaultSize, 0.05, 2.2),
      material: {
        ...base.material,
        color: col,
        ...(em
          ? {
              emissive: em,
              emissiveIntensity: num(ep.emissiveIntensity, 0.9, 0, 2.5),
            }
          : {}),
      },
    });
  });

  const starter = isModify && existing ? existing.doc : createStarterPlantDoc();
  const rawDoc: ObjectMakerDoc = {
    ...starter,
    groups: clusterGroups,
    parts: [...clusterParts, ...extraParts],
  };
  const doc = isModify ? rawDoc : centerAndGroundObjectDoc(rawDoc).doc;
  return { name, summary, doc };
}

// ---------------------------------------------------------------------------
// 3. TREE CANOPY SANITIZER
// ---------------------------------------------------------------------------
export interface SanitizedTreeResult {
  name: string;
  summary: string;
  config: StylizedCanopyConfig;
}

export function sanitizeTreeCanopyResult(
  raw: Record<string, unknown>,
  prevCfg?: StylizedCanopyConfig
): SanitizedTreeResult {
  const treeType = oneOf<TreeSpeciesType>(
    raw.treeType,
    ['oak', 'conifer', 'birch', 'fantasy', 'custom'],
    prevCfg?.treeType ?? 'oak'
  );
  const base = createDefaultSpeciesConfig(treeType);
  const fallback = prevCfg ? { ...createDefaultCanopyConfig(), ...base, ...prevCfg } : base;

  const minPuffs = Math.round(num(raw.minPuffs, fallback.minPuffs, 2, 16));
  const maxPuffs = Math.max(
    minPuffs,
    Math.round(num(raw.maxPuffs, fallback.maxPuffs, 2, 18))
  );

  const config: StylizedCanopyConfig = {
    ...fallback,
    enabled: true,
    treeType,
    customTypeName:
      treeType === 'custom'
        ? str(raw.customTypeName, str(raw.name, 'Custom Tree'))
        : fallback.customTypeName,
    treeGeneratorMode: oneOf<TreeGeneratorMode>(
      raw.treeGeneratorMode,
      ['stylized', 'ezTree'],
      fallback.treeGeneratorMode ?? 'stylized'
    ),
    barkStyle: oneOf<TreeBarkStyle>(
      raw.barkStyle,
      [
        'oak',
        'plated',
        'craggyRidge',
        'timberSplits',
        'pine',
        'birch',
        'rough',
        'painterly',
        'textural',
        'cartoony',
        'knotty',
        'fantasy',
      ],
      fallback.barkStyle ?? 'oak'
    ),
    barkColor: hexColor(raw.barkColor, fallback.barkColor),
    trunkHeight: num(raw.trunkHeight, fallback.trunkHeight, 1.8, 12),
    trunkThickness: num(raw.trunkThickness, fallback.trunkThickness, 0.25, 2.8),
    trunkLean: num(raw.trunkLean, fallback.trunkLean, 0, 0.8),
    majorBranchCount: Math.round(
      num(raw.majorBranchCount, fallback.majorBranchCount ?? 4, 0, 7)
    ),
    majorBranchLength: num(
      raw.majorBranchLength,
      fallback.majorBranchLength ?? 1.4,
      0.3,
      3.0
    ),
    majorBranchThickness: num(
      raw.majorBranchThickness,
      fallback.majorBranchThickness ?? 0.9,
      0.25,
      2.0
    ),
    majorBranchSpread: num(
      raw.majorBranchSpread,
      fallback.majorBranchSpread ?? 0.72,
      0.15,
      1.5
    ),
    majorBranchDroop: num(
      raw.majorBranchDroop,
      fallback.majorBranchDroop ?? 0,
      -1,
      1
    ),
    gnarlAmount: num(raw.gnarlAmount, fallback.gnarlAmount ?? 0.35, 0, 1),
    hollowMode: oneOf<FeatureFrequency>(
      raw.hollowMode,
      ['none', 'some', 'lots', 'all'],
      fallback.hollowMode ?? 'none'
    ),
    rootMode: oneOf<FeatureFrequency>(
      raw.rootMode,
      ['none', 'some', 'lots', 'all'],
      fallback.rootMode ?? 'some'
    ),
    rootCount: Math.round(num(raw.rootCount, fallback.rootCount ?? 5, 2, 9)),
    rootReach: num(raw.rootReach, fallback.rootReach ?? 1.5, 0.5, 3.2),
    rootArchHeight: num(raw.rootArchHeight, fallback.rootArchHeight ?? 0.4, 0, 1.1),
    silhouette: oneOf<CanopyCrownSilhouette>(
      raw.silhouette,
      ['dome', 'umbrella', 'cypress', 'tiered', 'windswept'],
      fallback.silhouette
    ),
    minPuffs,
    maxPuffs,
    canopyHeight: num(raw.canopyHeight, fallback.canopyHeight, 1.2, 8),
    basePuffSize: num(raw.basePuffSize, fallback.basePuffSize, 0.6, 4.5),
    foliageBaseColor: hexColor(
      raw.foliageBaseColor,
      fallback.foliageBaseColor ?? '#4FA83B'
    ),
    canopyLeavesEnabled:
      typeof raw.canopyLeavesEnabled === 'boolean'
        ? raw.canopyLeavesEnabled
        : fallback.canopyLeavesEnabled ?? true,
    canopyLeafShape: oneOf<CanopyLeafShape>(
      raw.canopyLeafShape,
      ['basic', 'oak', 'maple', 'triple'],
      fallback.canopyLeafShape ?? 'oak'
    ),
    canopyLeafSeason: oneOf<LeafSeasonPresetId>(
      raw.canopyLeafSeason,
      ['custom', 'spring', 'summer', 'earlyFall', 'peakAutumn', 'winter', 'blossom', 'mystic'],
      fallback.canopyLeafSeason ?? 'summer'
    ),
    canopyLeafColor: hexColor(
      raw.canopyLeafColor,
      fallback.canopyLeafColor ?? '#5DBB47'
    ),
    canopyLeafCount: Math.round(
      num(raw.canopyLeafCount, fallback.canopyLeafCount ?? 220, 20, 620)
    ),
    coniferTiers: Math.round(num(raw.coniferTiers, fallback.coniferTiers ?? 6, 3, 11)),
    coniferShape: oneOf<ConiferShapeStyle>(
      raw.coniferShape,
      ['classic', 'spire', 'snowDroop', 'flatBough', 'weeping'],
      fallback.coniferShape ?? 'classic'
    ),
    fruitEnabled:
      typeof raw.fruitEnabled === 'boolean'
        ? raw.fruitEnabled
        : Boolean(fallback.fruitEnabled),
    fruitCount: Math.round(num(raw.fruitCount, fallback.fruitCount ?? 8, 0, 32)),
    fruitSize: num(raw.fruitSize, fallback.fruitSize ?? 0.24, 0.08, 0.55),
    fruitColor: hexColor(raw.fruitColor, fallback.fruitColor ?? '#F59E0B'),
    fruitDistribution: oneOf<FruitDistributionMode>(
      raw.fruitDistribution,
      ['outerCrown', 'underCanopy', 'hanging'],
      fallback.fruitDistribution ?? 'hanging'
    ),
    fruitGlow: num(raw.fruitGlow, fallback.fruitGlow ?? 0.2, 0, 1.5),
    windSway: num(raw.windSway, fallback.windSway, 0, 2),
  };

  return {
    name: str(raw.name, `${treeType[0].toUpperCase()}${treeType.slice(1)} Tree`),
    summary: str(raw.summary, `Configured ${treeType} canopy tree`),
    config,
  };
}

// ---------------------------------------------------------------------------
// 4. CHARACTER MAKER SANITIZER
// ---------------------------------------------------------------------------

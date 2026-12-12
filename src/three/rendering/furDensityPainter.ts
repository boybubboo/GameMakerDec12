import * as THREE from 'three';
import type { CharacterFurDensityStamp } from '../../types/maker';

export interface FurDensityBrushSettings {
  mode: 'add' | 'remove';
  radius: number;
  strength: number;
  mirrorX: boolean;
}

/**
 * Evaluates painted Fur Density Map delta and final multiplier at a rest-space position.
 * Returns { netDelta, multiplier } where multiplier=1 is untouched default density,
 * >1 boosts strand count & fills between clumps, and 0 exposes bare skin.
 */
export function evaluateFurDensityMultiplierAt(
  x: number,
  y: number,
  z: number,
  strokes: readonly CharacterFurDensityStamp[] | undefined
): { netDelta: number; multiplier: number } {
  if (!strokes || strokes.length === 0) {
    return { netDelta: 0, multiplier: 1 };
  }
  let netDelta = 0;

  for (let si = 0; si < strokes.length; si++) {
    const stroke = strokes[si];
    const pts = stroke.points;
    if (!pts || pts.length === 0) continue;
    const r = Math.max(0.015, stroke.radius);
    const rSq = r * r;
    const mirror = stroke.mirrorX !== false;
    let bestFalloff = 0;

    for (let pi = 0; pi < pts.length; pi++) {
      const p = pts[pi];
      const dy = y - p[1];
      const dz = z - p[2];
      const dyzSq = dy * dy + dz * dz;
      if (dyzSq >= rSq) continue;

      const dx = x - p[0];
      const dSq = dx * dx + dyzSq;
      if (dSq < rSq) {
        const t = 1 - dSq / rSq;
        const falloff = t * t;
        if (falloff > bestFalloff) bestFalloff = falloff;
      }

      if (mirror) {
        const dxM = x + p[0];
        const dSqM = dxM * dxM + dyzSq;
        if (dSqM < rSq) {
          const tM = 1 - dSqM / rSq;
          const falloffM = tM * tM;
          if (falloffM > bestFalloff) bestFalloff = falloffM;
        }
      }
    }

    if (bestFalloff > 0) {
      netDelta += stroke.delta * bestFalloff;
    }
  }

  const multiplier =
    netDelta >= 0
      ? 1.0 + Math.min(3.5, netDelta * 1.9)
      : Math.max(0.0, 1.0 + netDelta);

  return { netDelta, multiplier };
}

/**
 * Applies a live non-destructive Fur Density Map heatmap tint on skin/ear meshes
 * so users immediately see dense (+) and thinned (-) painted areas at 60fps.
 */
export function applyFurDensityHeatmapPreview(
  meshes: THREE.Mesh[],
  strokes: readonly CharacterFurDensityStamp[],
  activeStroke?: CharacterFurDensityStamp | null
): void {
  const combined =
    activeStroke && activeStroke.points.length > 0 ? [...strokes, activeStroke] : strokes;
  const addTint = new THREE.Color('#10B981');
  const thinTint = new THREE.Color('#F59E0B');
  const bareTint = new THREE.Color('#EF4444');
  const tmpCol = new THREE.Color();
  const worldPos = new THREE.Vector3();

  for (const mesh of meshes) {
    const geo = mesh.geometry;
    const pos = geo.attributes.position as THREE.BufferAttribute | undefined;
    const col = geo.attributes.color as THREE.BufferAttribute | undefined;
    if (!pos || !col) continue;

    if (!mesh.userData.__furDensityOrigColors) {
      mesh.userData.__furDensityOrigColors = new Float32Array(col.array as Float32Array);
    }
    const orig = mesh.userData.__furDensityOrigColors as Float32Array;
    const useWorldMatrix = !(mesh as THREE.SkinnedMesh).isSkinnedMesh;
    if (useWorldMatrix) mesh.updateWorldMatrix(true, false);

    for (let i = 0; i < pos.count; i++) {
      const r0 = orig[i * 3];
      const g0 = orig[i * 3 + 1];
      const b0 = orig[i * 3 + 2];
      tmpCol.setRGB(r0, g0, b0);

      worldPos.fromBufferAttribute(pos, i);
      if (useWorldMatrix) {
        worldPos.applyMatrix4(mesh.matrixWorld);
      }

      const { netDelta } = evaluateFurDensityMultiplierAt(
        worldPos.x,
        worldPos.y,
        worldPos.z,
        combined
      );

      if (netDelta > 0.02) {
        const t = Math.min(0.86, netDelta * 0.62);
        tmpCol.lerp(addTint, t);
      } else if (netDelta < -0.02) {
        const mag = Math.min(1.0, Math.abs(netDelta));
        const target = mag > 0.6 ? bareTint : thinTint;
        tmpCol.lerp(target, Math.min(0.88, mag * 0.78));
      } else {
        // Slight dim so painted density patches read clearly against neutral skin
        tmpCol.multiplyScalar(0.86);
      }

      col.setXYZ(i, tmpCol.r, tmpCol.g, tmpCol.b);
    }
    col.needsUpdate = true;
  }
}

export function clearFurDensityHeatmapPreview(meshes: THREE.Mesh[]): boolean {
  let restoredAny = false;
  for (const mesh of meshes) {
    const orig = mesh.userData.__furDensityOrigColors as Float32Array | undefined;
    const col = mesh.geometry?.attributes?.color as THREE.BufferAttribute | undefined;
    if (orig && col && orig.length === col.array.length) {
      (col.array as Float32Array).set(orig);
      col.needsUpdate = true;
      delete mesh.userData.__furDensityOrigColors;
      restoredAny = true;
    }
  }
  return restoredAny;
}

interface DualDensityCursor {
  primaryGroup: THREE.Group;
  primarySphere: THREE.Mesh;
  primaryRing: THREE.Mesh;
  mirrorGroup: THREE.Group;
  mirrorSphere: THREE.Mesh;
  mirrorRing: THREE.Mesh;
}

function createCursorPair(): DualDensityCursor {
  const makeOne = (opacitySphere: number, opacityRing: number) => {
    const group = new THREE.Group();
    group.visible = false;
    group.renderOrder = 955;
    group.userData.noVertexPaint = true;

    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(1, 20, 14),
      new THREE.MeshBasicMaterial({
        color: '#10B981',
        transparent: true,
        opacity: opacitySphere,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    sphere.userData.noVertexPaint = true;

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.9, 1.0, 32),
      new THREE.MeshBasicMaterial({
        color: '#FFFFFF',
        transparent: true,
        opacity: opacityRing,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    ring.userData.noVertexPaint = true;

    group.add(sphere, ring);
    return { group, sphere, ring };
  };

  const p = makeOne(0.18, 0.85);
  const m = makeOne(0.11, 0.52);
  return {
    primaryGroup: p.group,
    primarySphere: p.sphere,
    primaryRing: p.ring,
    mirrorGroup: m.group,
    mirrorSphere: m.sphere,
    mirrorRing: m.ring,
  };
}

export class MakerFurDensityPaintSession {
  private raycaster = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private worldHit = new THREE.Vector3();
  private localHit = new THREE.Vector3();
  private worldNormal = new THREE.Vector3();
  private normalMat = new THREE.Matrix3();
  private upVec = new THREE.Vector3(0, 0, 1);

  private activeStroke: CharacterFurDensityStamp | null = null;
  private isBrushing = false;
  private lastDabPoint = new THREE.Vector3();
  private cursor: DualDensityCursor;

  constructor(scene: THREE.Scene) {
    this.cursor = createCursorPair();
    scene.add(this.cursor.primaryGroup, this.cursor.mirrorGroup);
  }

  dispose(scene: THREE.Scene): void {
    scene.remove(this.cursor.primaryGroup, this.cursor.mirrorGroup);
    this.cursor.primarySphere.geometry.dispose();
    (this.cursor.primarySphere.material as THREE.Material).dispose();
    this.cursor.primaryRing.geometry.dispose();
    (this.cursor.primaryRing.material as THREE.Material).dispose();
    this.cursor.mirrorSphere.geometry.dispose();
    (this.cursor.mirrorSphere.material as THREE.Material).dispose();
    this.cursor.mirrorRing.geometry.dispose();
    (this.cursor.mirrorRing.material as THREE.Material).dispose();
  }

  hideCursor(): void {
    this.cursor.primaryGroup.visible = false;
    this.cursor.mirrorGroup.visible = false;
  }

  private raycastHit(
    clientX: number,
    clientY: number,
    domEl: HTMLElement,
    camera: THREE.Camera,
    targetMeshes: THREE.Mesh[]
  ): THREE.Intersection<THREE.Object3D> | null {
    if (targetMeshes.length === 0) return null;
    const rect = domEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.ndc, camera);
    const hits = this.raycaster.intersectObjects(targetMeshes, false);
    for (let i = 0; i < hits.length; i++) {
      if (hits[i].object.visible) {
        return hits[i];
      }
    }
    return null;
  }

  private positionCursorAtHit(
    hit: THREE.Intersection<THREE.Object3D>,
    paintRoot: THREE.Object3D,
    brush: FurDensityBrushSettings
  ): void {
    const col = brush.mode === 'add' ? '#10B981' : '#F59E0B';
    const ringCol = brush.mode === 'add' ? '#A7F3D0' : '#FDE68A';
    const radius = Math.max(0.03, brush.radius);

    this.cursor.primaryGroup.scale.setScalar(radius);
    this.cursor.mirrorGroup.scale.setScalar(radius);
    (this.cursor.primarySphere.material as THREE.MeshBasicMaterial).color.set(col);
    (this.cursor.primaryRing.material as THREE.MeshBasicMaterial).color.set(ringCol);
    (this.cursor.mirrorSphere.material as THREE.MeshBasicMaterial).color.set(col);
    (this.cursor.mirrorRing.material as THREE.MeshBasicMaterial).color.set(ringCol);

    this.cursor.primaryGroup.position.copy(hit.point);
    if (hit.face) {
      this.normalMat.getNormalMatrix(hit.object.matrixWorld);
      this.worldNormal.copy(hit.face.normal).applyMatrix3(this.normalMat).normalize();
      this.cursor.primaryRing.quaternion.setFromUnitVectors(this.upVec, this.worldNormal);
    }
    this.cursor.primaryGroup.visible = true;

    if (brush.mirrorX) {
      paintRoot.updateMatrixWorld(true);
      this.localHit.copy(hit.point);
      paintRoot.worldToLocal(this.localHit);
      if (Math.abs(this.localHit.x) > 0.015) {
        this.localHit.x = -this.localHit.x;
        paintRoot.localToWorld(this.localHit);
        this.cursor.mirrorGroup.position.copy(this.localHit);
        const mirroredNorm = this.worldNormal.clone();
        mirroredNorm.x = -mirroredNorm.x;
        this.cursor.mirrorRing.quaternion.setFromUnitVectors(this.upVec, mirroredNorm);
        this.cursor.mirrorGroup.visible = true;
      } else {
        this.cursor.mirrorGroup.visible = false;
      }
    } else {
      this.cursor.mirrorGroup.visible = false;
    }
  }

  handlePointerDown(params: {
    event: PointerEvent;
    domEl: HTMLElement;
    camera: THREE.Camera;
    paintRoot: THREE.Object3D;
    targetMeshes: THREE.Mesh[];
    existingStrokes: readonly CharacterFurDensityStamp[];
    brush: FurDensityBrushSettings;
    showPreview: boolean;
  }): boolean {
    if (params.event.button !== 0) return false;
    const hit = this.raycastHit(
      params.event.clientX,
      params.event.clientY,
      params.domEl,
      params.camera,
      params.targetMeshes
    );
    if (!hit) {
      this.hideCursor();
      return false;
    }

    this.positionCursorAtHit(hit, params.paintRoot, params.brush);
    params.paintRoot.updateMatrixWorld(true);
    this.worldHit.copy(hit.point);
    this.localHit.copy(this.worldHit);
    params.paintRoot.worldToLocal(this.localHit);

    const pt: [number, number, number] = [
      Number(this.localHit.x.toFixed(4)),
      Number(this.localHit.y.toFixed(4)),
      Number(this.localHit.z.toFixed(4)),
    ];

    const signedDelta =
      params.brush.mode === 'add'
        ? Math.max(0.15, params.brush.strength * 1.15)
        : -Math.max(0.15, params.brush.strength * 1.05);

    this.activeStroke = {
      id: `fd_${Date.now().toString(36)}_${Math.floor(Math.random() * 9999)}`,
      points: [pt],
      radius: params.brush.radius,
      delta: Number(signedDelta.toFixed(3)),
      mirrorX: params.brush.mirrorX,
    };

    if (params.showPreview) {
      applyFurDensityHeatmapPreview(
        params.targetMeshes,
        params.existingStrokes,
        this.activeStroke
      );
    }

    this.lastDabPoint.copy(this.localHit);
    this.isBrushing = true;
    try {
      params.domEl.setPointerCapture(params.event.pointerId);
    } catch {
      // ignore if capture unavailable
    }
    return true;
  }

  handlePointerMove(params: {
    event: PointerEvent;
    domEl: HTMLElement;
    camera: THREE.Camera;
    paintRoot: THREE.Object3D;
    targetMeshes: THREE.Mesh[];
    existingStrokes: readonly CharacterFurDensityStamp[];
    brush: FurDensityBrushSettings;
    showPreview: boolean;
  }): void {
    const hit = this.raycastHit(
      params.event.clientX,
      params.event.clientY,
      params.domEl,
      params.camera,
      params.targetMeshes
    );
    if (!hit) {
      if (!this.isBrushing) this.hideCursor();
      return;
    }

    this.positionCursorAtHit(hit, params.paintRoot, params.brush);
    if (!this.isBrushing || !this.activeStroke) return;

    params.paintRoot.updateMatrixWorld(true);
    this.worldHit.copy(hit.point);
    this.localHit.copy(this.worldHit);
    params.paintRoot.worldToLocal(this.localHit);

    const minSpacing = Math.max(0.014, params.brush.radius * 0.24);
    if (this.localHit.distanceTo(this.lastDabPoint) < minSpacing) return;

    this.lastDabPoint.copy(this.localHit);
    this.activeStroke.points.push([
      Number(this.localHit.x.toFixed(4)),
      Number(this.localHit.y.toFixed(4)),
      Number(this.localHit.z.toFixed(4)),
    ]);

    if (params.showPreview) {
      applyFurDensityHeatmapPreview(
        params.targetMeshes,
        params.existingStrokes,
        this.activeStroke
      );
    }
  }

  updateHoverCursor(params: {
    event: PointerEvent;
    domEl: HTMLElement;
    camera: THREE.Camera;
    paintRoot: THREE.Object3D;
    targetMeshes: THREE.Mesh[];
    brush: FurDensityBrushSettings;
  }): void {
    const hit = this.raycastHit(
      params.event.clientX,
      params.event.clientY,
      params.domEl,
      params.camera,
      params.targetMeshes
    );
    if (!hit) {
      this.hideCursor();
      return;
    }
    this.positionCursorAtHit(hit, params.paintRoot, params.brush);
  }

  finishStroke(domEl?: HTMLElement, pointerId?: number): CharacterFurDensityStamp | null {
    if (domEl && pointerId !== undefined) {
      try {
        if (domEl.hasPointerCapture(pointerId)) {
          domEl.releasePointerCapture(pointerId);
        }
      } catch {
        // ignore
      }
    }
    if (!this.isBrushing || !this.activeStroke) {
      this.isBrushing = false;
      this.activeStroke = null;
      return null;
    }
    const completed = this.activeStroke.points.length > 0 ? this.activeStroke : null;
    this.isBrushing = false;
    this.activeStroke = null;
    return completed;
  }

  get brushing(): boolean {
    return this.isBrushing;
  }
}

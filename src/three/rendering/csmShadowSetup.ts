import * as THREE from 'three';
import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js';
import { CSMFrustum } from 'three/addons/csm/CSMFrustum.js';
import type { TerrainQualityTier } from '../../types/maker';
import { isIOSDevice } from './webglUtils';

export interface CsmShadowHandle {
  node: CSMShadowNode;
  updateFrustums: () => void;
  setQualityTier: (tier: TerrainQualityTier) => void;
  markDirty: (allCascades?: boolean) => void;
  dispose: () => void;
}

type ShadowWithNode = THREE.DirectionalLightShadow & {
  shadowNode?: CSMShadowNode;
};

// Reusable zero-GC scratch math objects for cascade frustum fitting
const _lightDir = new THREE.Vector3();
const _lightOriMat = new THREE.Matrix4();
const _lightOriMatInv = new THREE.Matrix4();
const _camToLightMat = new THREE.Matrix4();
const _lightSpaceFrustum = new CSMFrustum();
const _bbox = new THREE.Box3();
const _center = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

/**
 * Attaches Three.js r187 WebGPU/TSL Cascaded Shadow Maps (`CSMShadowNode`) to the primary
 * sun DirectionalLight with smart per-cascade caching:
 * - Static scenes skip redundant shadow passes completely (0 shadow renders/frame)
 * - Cascade 0 (near hero/camera) updates at most every 2nd frame while moving (~30Hz)
 * - Cascade 1+ (distant landscape) updates only when camera moves > 2.2m, rotates > 10°,
 *   sun direction shifts, or on explicit `markDirty(true)`
 * - Cascade light matrices stay locked to the exact shadow map rendered for them (zero swimming).
 *
 * Safely returns `null` on software WebGL or iOS (preserving single shadow-map fallback).
 */
export function attachSunCSM(
  sunLight: THREE.DirectionalLight,
  options?: {
    isSoftwareGl?: boolean;
    cascades?: number;
    maxFar?: number;
    lightMargin?: number;
    mapSize?: number;
  }
): CsmShadowHandle | null {
  if (options?.isSoftwareGl || isIOSDevice() || !sunLight.castShadow) {
    return null;
  }

  try {
    const cascades = options?.cascades ?? 2;
    const maxFar = options?.maxFar ?? 138;
    const lightMargin = options?.lightMargin ?? 75;
    const mapSize = options?.mapSize ?? 1024;

    sunLight.shadow.mapSize.set(mapSize, mapSize);
    sunLight.shadow.bias = -0.00035;
    sunLight.shadow.normalBias = 0.025;
    sunLight.shadow.radius = 2.2;
    // Clone cascades with autoUpdate = false so each cascade only re-renders when flagged dirty
    sunLight.shadow.autoUpdate = false;
    sunLight.shadow.needsUpdate = true;

    const csm = new CSMShadowNode(sunLight, {
      cascades,
      maxFar,
      mode: 'custom',
      customSplitsCallback: (cascadeCount: number, nearDist: number, farDist: number, target: number[]) => {
        if (cascadeCount === 2) {
          // Tight 28m near cascade for razor-crisp close shadows, fading out smoothly across the far cascade
          target.push(Math.min(0.22, Math.max(nearDist / farDist, 28 / farDist)), 1.0);
        } else {
          for (let i = 1; i <= cascadeCount; i++) {
            target.push(Math.pow(i / cascadeCount, 1.65));
          }
        }
      },
      lightMargin,
    });
    csm.fade = true;

    // Per-cascade cache tracking state
    let frameCounter = 0;
    const cascadeForceDirty = new Array<boolean>(cascades).fill(true);
    let dynamicNearDirty = false;
    const cascadeLastSunDir = Array.from({ length: cascades }, () => new THREE.Vector3(NaN, NaN, NaN));
    const cascadeInitialized = new Array<boolean>(cascades).fill(false);
    const cascadeLastFrame = new Array<number>(cascades).fill(-999);
    const cascadeLastCamPos = Array.from({ length: cascades }, () => new THREE.Vector3(NaN, NaN, NaN));
    const cascadeLastCamQuat = Array.from({ length: cascades }, () => new THREE.Quaternion(0, 0, 0, 1));

    const flagAllCascadesDirty = () => {
      for (let i = 0; i < cascades; i++) cascadeForceDirty[i] = true;
    };

    csm.updateBefore = function throttledUpdateBefore() {
      const light = this.light as THREE.DirectionalLight;
      const parent = light.parent;
      const camera = this.camera;
      const frustums = this.frustums;
      if (!parent || !camera || frustums.length === 0) return;

      frameCounter++;

      // Attach cascade proxy lights to the scene graph and configure soft filtering
      for (let i = 0; i < this.lights.length; i++) {
        const lwLight = this.lights[i];
        if (lwLight.shadow) {
          lwLight.shadow.radius = 2.2;
          lwLight.shadow.bias = -0.00035;
          lwLight.shadow.normalBias = 0.025;
        }
        if (lwLight.shadow?.autoUpdate) {
          lwLight.shadow.autoUpdate = false;
        }
        if (lwLight.parent === null) {
          parent.add(lwLight.target);
          parent.add(lwLight);
        }
      }

      if (light.shadow.needsUpdate) {
        flagAllCascadesDirty();
        light.shadow.needsUpdate = false;
      }

      _lightDir.subVectors(light.target.position, light.position).normalize();

      const camPos = camera.position;
      const camQuat = camera.quaternion;
      let lightMatricesComputed = false;
      let updatedThisFrame = false;

      for (let i = 0; i < frustums.length; i++) {
        const lwLight = this.lights[i];
        const shadow = lwLight.shadow;
        if (!shadow) continue;
        const init = cascadeInitialized[i];
        const forced = !init || cascadeForceDirty[i] || shadow.needsUpdate;

        // Stagger cascade renders: once initialized, render at most ONE non-forced cascade per frame
        if (!forced && updatedThisFrame) continue;

        const framesSince = frameCounter - cascadeLastFrame[i];
        const posDeltaSq = init ? camPos.distanceToSquared(cascadeLastCamPos[i]) : Infinity;
        const quatDot = init ? Math.abs(camQuat.dot(cascadeLastCamQuat[i])) : 0;
        const sunDeltaSq = Number.isNaN(cascadeLastSunDir[i].x)
          ? Infinity
          : _lightDir.distanceToSquared(cascadeLastSunDir[i]);

        let shouldUpdate = forced;
        if (!shouldUpdate) {
          if (i === 0) {
            // Near cascade (hero & near trees): smooth 30Hz tracking when moving, and subtle micro-step
            // sun updates (~0.25 deg / ~8 frames) when still so tree shadows glide without stop-start jumps
            const camChanged0 = posDeltaSq > 0.0016 || quatDot < 0.99995;
            const sunDrifted0 = sunDeltaSq > 1.8e-5 && framesSince >= 8;
            if (((camChanged0 || dynamicNearDirty) && framesSince >= 2) || sunDrifted0) {
              shouldUpdate = true;
            }
          } else {
            // Far cascade(s): smooth updates on camera travel (>4m), rotation (>10 deg), or gentle sun drift (~0.75 deg)
            const camChangedFar = (posDeltaSq > 16.0 || quatDot < 0.985) && framesSince >= 20;
            const sunDriftedFar = sunDeltaSq > 1.6e-4 && framesSince >= 30;
            if (camChangedFar || sunDriftedFar) {
              shouldUpdate = true;
            }
          }
        }

        if (!shouldUpdate) continue;

        if (!lightMatricesComputed) {
          _lightOriMat.lookAt(light.position, light.target.position, _up);
          _lightOriMatInv.copy(_lightOriMat).invert();
          _camToLightMat.multiplyMatrices(_lightOriMatInv, camera.matrixWorld);
          lightMatricesComputed = true;
        }

        const shadowCam = shadow.camera;
        const texelWidth = (shadowCam.right - shadowCam.left) / shadow.mapSize.width;
        const texelHeight = (shadowCam.top - shadowCam.bottom) / shadow.mapSize.height;

        frustums[i].toSpace(_camToLightMat, _lightSpaceFrustum);
        const nearVerts = _lightSpaceFrustum.vertices.near;
        const farVerts = _lightSpaceFrustum.vertices.far;

        _bbox.makeEmpty();
        for (let j = 0; j < 4; j++) {
          _bbox.expandByPoint(nearVerts[j]);
          _bbox.expandByPoint(farVerts[j]);
        }

        _bbox.getCenter(_center);
        _center.z = _bbox.max.z + this.lightMargin;
        _center.x = Math.floor(_center.x / texelWidth) * texelWidth;
        _center.y = Math.floor(_center.y / texelHeight) * texelHeight;
        _center.applyMatrix4(_lightOriMat);

        lwLight.position.copy(_center);
        lwLight.target.position.copy(_center);
        lwLight.target.position.add(_lightDir);
        lwLight.updateMatrixWorld();
        lwLight.target.updateMatrixWorld();

        shadow.needsUpdate = true;
        cascadeInitialized[i] = true;
        cascadeForceDirty[i] = false;
        cascadeLastFrame[i] = frameCounter;
        cascadeLastCamPos[i].copy(camPos);
        cascadeLastCamQuat[i].copy(camQuat);
        cascadeLastSunDir[i].copy(_lightDir);
        if (i === 0) dynamicNearDirty = false;
        if (!forced) {
          updatedThisFrame = true;
        }
      }
    };

    (sunLight.shadow as ShadowWithNode).shadowNode = csm;

    const markDirty = (allCascades = false) => {
      if (allCascades) {
        flagAllCascadesDirty();
      } else {
        dynamicNearDirty = true;
      }
    };

    const updateFrustums = () => {
      flagAllCascadesDirty();
      if (csm.camera) {
        try {
          csm.updateFrustums();
        } catch {
          // Ignore before first render initialization
        }
      }
    };

    const setQualityTier = (tier: TerrainQualityTier) => {
      const targetFar = tier === 'performance' ? 92 : tier === 'ultra' ? 165 : 112;
      const changedFar = Math.abs(csm.maxFar - targetFar) > 1;
      csm.maxFar = targetFar;
      if (changedFar) {
        updateFrustums();
      }
    };

    const dispose = () => {
      try {
        const s = sunLight.shadow as ShadowWithNode;
        if (s.shadowNode === csm) {
          s.shadowNode = undefined;
        }
        for (const lw of csm.lights) {
          lw.shadow?.map?.dispose();
        }
        csm.dispose();
      } catch {
        // Safe teardown
      }
    };

    return { node: csm, updateFrustums, setQualityTier, markDirty, dispose };
  } catch (err) {
    console.warn('CSMShadowNode init skipped; falling back to standard directional shadow:', err);
    return null;
  }
}

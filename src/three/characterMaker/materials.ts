import * as THREE from 'three';
import type { CharacterEyebrowExpression, CharacterMaterialFinish } from '../../types/maker';

export function hexToRgbTuple(hex: string): [number, number, number] {
  const c = new THREE.Color(hex || '#D4C2B0');
  const out = c.clone().convertLinearToSRGB();
  return [out.r, out.g, out.b];
}

export function createClayMaterial(finish: CharacterMaterialFinish): THREE.MeshStandardMaterial {
  switch (finish) {
    case 'glossySlime':
      return new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.16,
        metalness: 0.04,
      });
    case 'toonSatin':
      return new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.42,
        metalness: 0.02,
      });
    case 'velvetCreature':
      return new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.86,
        metalness: 0.0,
      });
    case 'clay':
    default:
      return new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.64,
        metalness: 0.02,
      });
  }
}

export function tupleVec(v: THREE.Vector3): [number, number, number] {
  return [v.x, v.y, v.z];
}

export function expressionTiltOffset(expr: CharacterEyebrowExpression): number {
  switch (expr) {
    case 'determined':
      return -18;
    case 'friendly':
      return 12;
    case 'surprised':
      return 8;
    case 'sly':
      return -10;
    default:
      return 0;
  }
}


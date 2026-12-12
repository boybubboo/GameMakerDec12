import * as THREE from 'three';

export interface WarmDrinkCupOptions {
  /** Uniform scale multiplier (default 1.0 matches ~14cm tall café paper cup) */
  scale?: number;
  /**
   * Align cup upright for bent forearm / hand grip (`rotation.x = Math.PI * 0.48`) vs
   * upright world Y (`0`). Default `'handGrip'`.
   */
  mountMode?: 'handGrip' | 'upright';
}

/**
 * Builds a stylized matte kraft paper coffee cup with a corrugated sleeve and
 * black snap-on traveler sip lid (matching cozy café beverage proportions).
 */
export function createWarmDrinkCupMesh(opts?: WarmDrinkCupOptions): THREE.Group {
  const mountMode = opts?.mountMode ?? 'handGrip';
  const scale = opts?.scale ?? 1.0;

  const root = new THREE.Group();
  root.name = 'prop_drink';

  const cupPivot = new THREE.Group();
  if (mountMode === 'handGrip') {
    cupPivot.rotation.set(Math.PI * 0.48, 0, 0);
    cupPivot.position.set(0, -0.02, 0.036);
  }
  cupPivot.scale.setScalar(scale);

  const kraftMat = new THREE.MeshStandardMaterial({
    color: '#C48F5C',
    roughness: 0.84,
    metalness: 0.02,
  });
  const sleeveMat = new THREE.MeshStandardMaterial({
    color: '#B37C4B',
    roughness: 0.9,
    metalness: 0.0,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: '#D8A677',
    roughness: 0.78,
  });
  const lidMat = new THREE.MeshStandardMaterial({
    color: '#1E2024',
    roughness: 0.42,
    metalness: 0.06,
  });

  // Main tapered paper cup body centered slightly around hand grip (y = 0)
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.031, 0.122, 16), kraftMat);
  body.position.set(0, 0.008, 0);
  body.castShadow = true;

  // Kraft cardboard thermal sleeve around grip area
  const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.0425, 0.0365, 0.056, 16), sleeveMat);
  sleeve.position.set(0, 0.002, 0);

  // Subtle rolled paper lip under lid
  const upperLip = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.044, 0.007, 16), rimMat);
  upperLip.position.set(0, 0.068, 0);

  // Matte black snap-on lid skirt + stepped crown + tiny sip spout
  const lidSkirt = new THREE.Mesh(new THREE.CylinderGeometry(0.047, 0.0475, 0.013, 18), lidMat);
  lidSkirt.position.set(0, 0.075, 0);

  const lidRidge = new THREE.Mesh(new THREE.CylinderGeometry(0.0425, 0.0465, 0.008, 18), lidMat);
  lidRidge.position.set(0, 0.084, 0);

  const lidCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.0405, 0.0425, 0.007, 18), lidMat);
  lidCrown.position.set(0, 0.09, 0);

  const sipSpout = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.007, 0.014), lidMat);
  sipSpout.position.set(0, 0.093, 0.031);

  cupPivot.add(body, sleeve, upperLip, lidSkirt, lidRidge, lidCrown, sipSpout);
  root.add(cupPivot);
  return root;
}

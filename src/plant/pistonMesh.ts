import * as THREE from 'three';
import type { SharedPlantMaterials } from './materials.ts';

/**
 * Shared procedural geometries for the TVS Apache RTR 160 piston (62 mm bore scaled to 0.34 units diameter).
 * Reused across all piston instances so 200+ cycles incur zero geometry memory leaks.
 */
export interface PistonGeometryCache {
  skirtBody: THREE.CylinderGeometry;
  crownDisk: THREE.CylinderGeometry;
  landRing: THREE.CylinderGeometry;
  grooveBand: THREE.CylinderGeometry;
  pinBossCollar: THREE.CylinderGeometry;
  pinBoreHole: THREE.CylinderGeometry;
  compRing: THREE.TorusGeometry;
  oilRing: THREE.TorusGeometry;
  gudgeonPin: THREE.CylinderGeometry;
  circlip: THREE.TorusGeometry;
}

export const PISTON_RADIUS = 0.17;
export const PISTON_HEIGHT = 0.34;

export function createPistonGeometryCache(): PistonGeometryCache {
  const r = PISTON_RADIUS;
  return {
    skirtBody: new THREE.CylinderGeometry(r * 0.985, r, PISTON_HEIGHT * 0.58, 28),
    crownDisk: new THREE.CylinderGeometry(r * 0.99, r * 0.99, 0.03, 28),
    landRing: new THREE.CylinderGeometry(r * 0.99, r * 0.99, 0.022, 28),
    grooveBand: new THREE.CylinderGeometry(r * 0.91, r * 0.91, 0.016, 28),
    pinBossCollar: new THREE.CylinderGeometry(0.068, 0.068, r * 2.02, 20),
    pinBoreHole: new THREE.CylinderGeometry(0.044, 0.044, r * 2.05, 18),
    compRing: new THREE.TorusGeometry(r * 1.005, 0.0085, 8, 32),
    oilRing: new THREE.TorusGeometry(r * 1.008, 0.011, 8, 32),
    gudgeonPin: new THREE.CylinderGeometry(0.039, 0.039, r * 1.92, 18),
    circlip: new THREE.TorusGeometry(0.041, 0.0055, 6, 18, Math.PI * 1.55),
  };
}

export interface PistonVisualParts {
  root: THREE.Group;
  ringsGroup: THREE.Group;
  ringMeshes: [THREE.Mesh, THREE.Mesh, THREE.Mesh];
  pinMesh: THREE.Mesh;
  circlipFront: THREE.Mesh;
  circlipBack: THREE.Mesh;
}

/**
 * Builds a procedural TVS Apache RTR 160 piston sub-assembly.
 * Origin is at the bottom center of the piston skirt (y = 0 sits flush on conveyor belt).
 */
export function createPistonVisual(
  geo: PistonGeometryCache,
  mats: SharedPlantMaterials,
  withComponents = false
): PistonVisualParts {
  const root = new THREE.Group();

  // Skirt (lower half)
  const skirt = new THREE.Mesh(geo.skirtBody, mats.aluminium);
  skirt.position.y = PISTON_HEIGHT * 0.29;
  skirt.castShadow = true;
  skirt.receiveShadow = true;
  root.add(skirt);

  // 3 grooves + lands in the upper ring-land section (y = 0.20 .. 0.34)
  const grooveYs = [0.22, 0.258, 0.296];
  for (let i = 0; i < 3; i++) {
    const gy = grooveYs[i];
    const groove = new THREE.Mesh(geo.grooveBand, mats.grooveDark);
    groove.position.y = gy;
    root.add(groove);

    const land = new THREE.Mesh(geo.landRing, mats.pistonCrown);
    land.position.y = gy + 0.019;
    land.castShadow = true;
    root.add(land);
  }

  // Crown top
  const crown = new THREE.Mesh(geo.crownDisk, mats.pistonCrown);
  crown.position.y = PISTON_HEIGHT - 0.015;
  crown.castShadow = true;
  root.add(crown);

  // Pin boss & horizontal bore along Z-axis
  const boss = new THREE.Mesh(geo.pinBossCollar, mats.aluminium);
  boss.rotation.x = Math.PI / 2;
  boss.position.y = 0.125;
  root.add(boss);

  const bore = new THREE.Mesh(geo.pinBoreHole, mats.grooveDark);
  bore.rotation.x = Math.PI / 2;
  bore.position.y = 0.125;
  root.add(bore);

  // 3 piston rings (compression, scraper, oil control)
  const ringsGroup = new THREE.Group();
  const ring1 = new THREE.Mesh(geo.compRing, mats.steelRing);
  ring1.rotation.x = Math.PI / 2;
  ring1.position.y = grooveYs[2];

  const ring2 = new THREE.Mesh(geo.compRing, mats.steelRing);
  ring2.rotation.x = Math.PI / 2;
  ring2.position.y = grooveYs[1];

  const ring3 = new THREE.Mesh(geo.oilRing, mats.oilRing);
  ring3.rotation.x = Math.PI / 2;
  ring3.position.y = grooveYs[0];

  ringsGroup.add(ring1, ring2, ring3);
  ringsGroup.visible = withComponents;
  root.add(ringsGroup);

  // Gudgeon pin along Z-axis
  const pinMesh = new THREE.Mesh(geo.gudgeonPin, mats.gudgeonPin);
  pinMesh.rotation.x = Math.PI / 2;
  pinMesh.position.y = 0.125;
  pinMesh.visible = withComponents;
  root.add(pinMesh);

  // Two circlips on +Z and -Z faces of the pin bore
  const circlipFront = new THREE.Mesh(geo.circlip, mats.circlipSteel);
  circlipFront.position.set(0, 0.125, PISTON_RADIUS * 0.99);
  circlipFront.visible = withComponents;

  const circlipBack = new THREE.Mesh(geo.circlip, mats.circlipSteel);
  circlipBack.position.set(0, 0.125, -PISTON_RADIUS * 0.99);
  circlipBack.rotation.z = Math.PI;
  circlipBack.visible = withComponents;

  root.add(circlipFront, circlipBack);

  return {
    root,
    ringsGroup,
    ringMeshes: [ring1, ring2, ring3],
    pinMesh,
    circlipFront,
    circlipBack,
  };
}

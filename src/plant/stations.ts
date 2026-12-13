import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import type { SharedPlantMaterials } from './materials.ts';
import { createPistonVisual, type PistonGeometryCache } from './pistonMesh.ts';

export const STATION_X = {
  MANUAL_LOAD: -8.3,
  BOWL_FEEDER: -6.1,
  BELT_START: -5.2,
  PART_SPAWN: -4.85,
  PHOTO_DETECT: -3.3,
  STOPPER: -0.45,
  ASSEMBLY: -0.8,
  INSPECT: 1.8,
  REJECT: 3.6,
  BELT_END: 5.2,
  OK_BIN: 5.95,
} as const;

export const BELT_TOP_Y = 1.0;

export interface MachineRig {
  root: THREE.Group;
  labelsGroup: THREE.Group;
  photoBeamMesh: THREE.Mesh;
  photoBeamMat: THREE.MeshBasicMaterial;
  stopperRod: THREE.Mesh;
  clampJawFront: THREE.Group;
  clampJawBack: THREE.Group;
  ringPressHead: THREE.Group;
  ringPressStagedRings: THREE.Group;
  pinInsertHead: THREE.Group;
  pinStagedPin: THREE.Mesh;
  inspectSweepPlane: THREE.Mesh;
  inspectLightMat: THREE.MeshBasicMaterial;
  inspectCamLedMat: THREE.MeshBasicMaterial;
  rejectPusherHead: THREE.Group;
  towerGreenMat: THREE.MeshStandardMaterial;
  towerAmberMat: THREE.MeshStandardMaterial;
  towerRedMat: THREE.MeshStandardMaterial;
  buzzerRingMat: THREE.MeshBasicMaterial;
  bowlGroup: THREE.Group;
  feederGate: THREE.Mesh;
}

function makeLabel(text: string, x: number, y: number, z: number, sub = ''): CSS2DObject {
  const div = document.createElement('div');
  div.className = 'scene-label';
  div.innerHTML = sub
    ? `<span class="scene-label-title">${text}</span><span class="scene-label-sub">${sub}</span>`
    : `<span class="scene-label-title">${text}</span>`;
  const obj = new CSS2DObject(div);
  obj.position.set(x, y, z);
  return obj;
}

function createOperator(
  mats: SharedPlantMaterials,
  shirtMat: THREE.Material,
  x: number,
  z: number,
  facingAngleY: number
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = facingAngleY;

  // Legs
  const legGeo = new THREE.CylinderGeometry(0.08, 0.075, 0.78, 12);
  const legL = new THREE.Mesh(legGeo, mats.darkMetal);
  legL.position.set(-0.1, 0.39, 0);
  legL.castShadow = true;
  const legR = new THREE.Mesh(legGeo, mats.darkMetal);
  legR.position.set(0.1, 0.39, 0);
  legR.castShadow = true;

  // Torso (capsule)
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.42, 8, 14), shirtMat);
  torso.position.y = 1.06;
  torso.castShadow = true;

  // Head (sphere) + safety cap
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.135, 16, 14), mats.skinMat);
  head.position.y = 1.54;
  head.castShadow = true;

  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(0.142, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
    mats.frameBlue
  );
  cap.position.y = 1.56;

  // Arms reaching forward toward bench
  const armGeo = new THREE.CapsuleGeometry(0.055, 0.36, 6, 10);
  const armL = new THREE.Mesh(armGeo, shirtMat);
  armL.position.set(-0.22, 1.08, 0.14);
  armL.rotation.x = -Math.PI / 3.2;
  const armR = new THREE.Mesh(armGeo, shirtMat);
  armR.position.set(0.22, 1.08, 0.14);
  armR.rotation.x = -Math.PI / 3.2;

  g.add(legL, legR, torso, head, cap, armL, armR);
  return g;
}

function createTable(
  mats: SharedPlantMaterials,
  w: number,
  h: number,
  d: number,
  topMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), topMat);
  top.position.y = h - 0.03;
  top.castShadow = true;
  top.receiveShadow = true;
  g.add(top);

  const legGeo = new THREE.BoxGeometry(0.06, h - 0.06, 0.06);
  const offsets: Array<[number, number]> = [
    [-w / 2 + 0.06, -d / 2 + 0.06],
    [w / 2 - 0.06, -d / 2 + 0.06],
    [-w / 2 + 0.06, d / 2 - 0.06],
    [w / 2 - 0.06, d / 2 - 0.06],
  ];
  for (const [lx, lz] of offsets) {
    const leg = new THREE.Mesh(legGeo, mats.extrusionAlum);
    leg.position.set(lx, (h - 0.06) / 2, lz);
    leg.castShadow = true;
    g.add(leg);
  }
  return g;
}

function addTube(
  parent: THREE.Group,
  points: THREE.Vector3[],
  radius: number,
  mat: THREE.Material
): void {
  const curve = new THREE.CatmullRomCurve3(points);
  const geo = new THREE.TubeGeometry(curve, 24, radius, 8, false);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  parent.add(mesh);
}

export function buildMachineScene(
  mats: SharedPlantMaterials,
  pistonGeo: PistonGeometryCache
): MachineRig {
  const root = new THREE.Group();
  const labelsGroup = new THREE.Group();
  root.add(labelsGroup);

  // Floor + subtle industrial grid
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 22),
    new THREE.MeshStandardMaterial({ color: 0xdbe0e6, roughness: 0.9, metalness: 0.05 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  const grid = new THREE.GridHelper(32, 32, 0x94a3b8, 0xcbd5e1);
  grid.position.y = 0.002;
  root.add(grid);

  // Safety yellow floor boundary line around the automated line
  const borderGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(14.8, 0.01, 4.4));
  const safetyLine = new THREE.LineSegments(
    borderGeo,
    new THREE.LineBasicMaterial({ color: 0xd97706 })
  );
  safetyLine.position.set(0.0, 0.01, 0.25);
  root.add(safetyLine);

  // =========================================================================
  // 1. MANUAL LOADING STATION (x = -8.3)
  // =========================================================================
  const loadBench = createTable(mats, 1.8, 0.88, 1.15, mats.woodBench);
  loadBench.position.set(STATION_X.MANUAL_LOAD, 0, 0);
  root.add(loadBench);

  // Tray of bare pistons on the bench
  const tray = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.05, 0.72), mats.frameDarkBlue);
  tray.position.set(STATION_X.MANUAL_LOAD, 0.905, 0.05);
  tray.receiveShadow = true;
  root.add(tray);

  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 3; col++) {
      const bare = createPistonVisual(pistonGeo, mats, false);
      bare.root.scale.setScalar(0.78);
      bare.root.position.set(
        STATION_X.MANUAL_LOAD - 0.34 + col * 0.34,
        0.93,
        -0.1 + row * 0.3
      );
      root.add(bare.root);
    }
  }

  const loadOperator = createOperator(mats, mats.uniformBlue, STATION_X.MANUAL_LOAD, -0.95, 0);
  root.add(loadOperator);
  labelsGroup.add(makeLabel('Manual loading', STATION_X.MANUAL_LOAD, 1.9, -0.3, 'Bare pistons tray + operator'));

  // =========================================================================
  // 2. VIBRATORY BOWL FEEDER (x = -6.1)
  // =========================================================================
  const bowlStand = createTable(mats, 1.25, 0.92, 1.25, mats.darkMetal);
  bowlStand.position.set(STATION_X.BOWL_FEEDER, 0, 0);
  root.add(bowlStand);

  const bowlGroup = new THREE.Group();
  bowlGroup.position.set(STATION_X.BOWL_FEEDER, 0.95, 0);
  const bowlBase = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.38, 0.2, 24), mats.darkMetal);
  bowlBase.position.y = 0.1;
  const bowlBody = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.44, 0.42, 28), mats.frameBlue);
  bowlBody.position.y = 0.38;
  bowlBody.castShadow = true;
  const bowlInner = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.4, 0.38, 28), mats.frameDarkBlue);
  bowlInner.position.y = 0.42;

  // Bare pistons inside bowl
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + 0.3;
    const p = createPistonVisual(pistonGeo, mats, false);
    p.root.scale.setScalar(0.75);
    p.root.position.set(Math.cos(a) * 0.25, 0.35, Math.sin(a) * 0.25);
    bowlGroup.add(p.root);
  }
  bowlGroup.add(bowlBase, bowlBody, bowlInner);
  root.add(bowlGroup);

  // Discharge track onto belt
  const feedChute = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.06, 0.42), mats.extrusionAlum);
  feedChute.position.set(-5.32, 1.07, 0);
  feedChute.rotation.z = -0.14;
  feedChute.castShadow = true;
  root.add(feedChute);

  const feederGate = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.38), mats.brass);
  feederGate.position.set(-5.25, 1.22, 0);
  root.add(feederGate);

  labelsGroup.add(makeLabel('Vibratory bowl feeder', STATION_X.BOWL_FEEDER, 1.82, 0, 'Q_Feeder (%QX0.0)'));

  // =========================================================================
  // 3. BELT CONVEYOR (x = -5.2 .. +5.2)
  // =========================================================================
  const beltLen = STATION_X.BELT_END - STATION_X.BELT_START; // 10.4
  const beltCenterX = (STATION_X.BELT_START + STATION_X.BELT_END) / 2;

  // Frame rails
  const railGeo = new THREE.BoxGeometry(beltLen, 0.14, 0.06);
  const railFront = new THREE.Mesh(railGeo, mats.extrusionAlum);
  railFront.position.set(beltCenterX, 0.92, 0.46);
  railFront.castShadow = true;
  const railBack = new THREE.Mesh(railGeo, mats.extrusionAlum);
  railBack.position.set(beltCenterX, 0.92, -0.46);
  railBack.castShadow = true;
  root.add(railFront, railBack);

  // Belt bed + textured top
  const beltBed = new THREE.Mesh(new THREE.BoxGeometry(beltLen, 0.09, 0.84), mats.beltMat);
  beltBed.position.set(beltCenterX, BELT_TOP_Y - 0.045, 0);
  beltBed.receiveShadow = true;
  beltBed.castShadow = true;
  root.add(beltBed);

  // Drive rollers + 24 V DC gear motor
  const rollerGeo = new THREE.CylinderGeometry(0.075, 0.075, 0.9, 18);
  for (const rx of [STATION_X.BELT_START, STATION_X.BELT_END]) {
    const roller = new THREE.Mesh(rollerGeo, mats.chromeRod);
    roller.rotation.x = Math.PI / 2;
    roller.position.set(rx, BELT_TOP_Y - 0.05, 0);
    root.add(roller);
  }
  const gearMotor = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.34, 16), mats.frameDarkBlue);
  gearMotor.rotation.x = Math.PI / 2;
  gearMotor.position.set(STATION_X.BELT_START + 0.15, BELT_TOP_Y - 0.06, -0.66);
  root.add(gearMotor);

  // Conveyor legs
  const convLegGeo = new THREE.BoxGeometry(0.08, 0.88, 0.08);
  for (const lx of [-4.8, -2.4, 0.0, 2.4, 4.8]) {
    for (const lz of [-0.43, 0.43]) {
      const leg = new THREE.Mesh(convLegGeo, mats.extrusionAlum);
      leg.position.set(lx, 0.44, lz);
      leg.castShadow = true;
      root.add(leg);
    }
  }
  labelsGroup.add(
    makeLabel('Belt conveyor (24 V DC gear motor)', -2.1, 0.58, 0.65, 'Q_Conveyor (%QX0.1)')
  );

  // =========================================================================
  // 4. PHOTOELECTRIC SENSOR (x = -3.3)
  // =========================================================================
  const pePostBack = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 0.06), mats.darkMetal);
  pePostBack.position.set(STATION_X.PHOTO_DETECT, 1.09, -0.49);
  const peHeadBack = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.09), mats.frameBlue);
  peHeadBack.position.set(STATION_X.PHOTO_DETECT, 1.21, -0.44);

  const pePostFront = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 0.06), mats.darkMetal);
  pePostFront.position.set(STATION_X.PHOTO_DETECT, 1.09, 0.49);
  const peHeadFront = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.09), mats.frameBlue);
  peHeadFront.position.set(STATION_X.PHOTO_DETECT, 1.21, 0.44);

  const photoBeamMat = new THREE.MeshBasicMaterial({
    color: 0xff2b2b,
    transparent: true,
    opacity: 0.9,
  });
  const photoBeamMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.84, 8), photoBeamMat);
  photoBeamMesh.rotation.x = Math.PI / 2;
  photoBeamMesh.position.set(STATION_X.PHOTO_DETECT, 1.21, 0);

  root.add(pePostBack, peHeadBack, pePostFront, peHeadFront, photoBeamMesh);
  labelsGroup.add(makeLabel('Photoelectric sensor', STATION_X.PHOTO_DETECT, 1.56, 0, 'I_PartDetect (%IX0.4)'));

  // =========================================================================
  // 5. PNEUMATIC STOPPER (x = -0.45)
  // =========================================================================
  const stopperBracket = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.45, 0.14), mats.darkMetal);
  stopperBracket.position.set(STATION_X.STOPPER, 1.48, -0.46);
  const stopperArm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.56), mats.extrusionAlum);
  stopperArm.position.set(STATION_X.STOPPER, 1.66, -0.22);
  const stopperCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.24, 14), mats.frameBlue);
  stopperCyl.position.set(STATION_X.STOPPER, 1.66, 0);
  const stopperRod = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.32, 12), mats.chromeRod);
  stopperRod.position.set(STATION_X.STOPPER, 1.44, 0); // drops down to y=1.18 when active

  root.add(stopperBracket, stopperArm, stopperCyl, stopperRod);
  labelsGroup.add(makeLabel('Pneumatic stopper', STATION_X.STOPPER + 0.15, 1.92, 0.1, 'Q_Stopper / I_AtStopper'));

  // =========================================================================
  // 6. CLAMP (centered at x = -0.8)
  // =========================================================================
  const clampJawGeo = new THREE.BoxGeometry(0.28, 0.14, 0.08);
  const clampJawFront = new THREE.Group();
  clampJawFront.position.set(STATION_X.ASSEMBLY, 1.13, 0.38);
  const jawMeshF = new THREE.Mesh(clampJawGeo, mats.brass);
  const jawRodF = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.22, 10), mats.chromeRod);
  jawRodF.rotation.x = Math.PI / 2;
  jawRodF.position.z = 0.13;
  clampJawFront.add(jawMeshF, jawRodF);

  const clampJawBack = new THREE.Group();
  clampJawBack.position.set(STATION_X.ASSEMBLY, 1.13, -0.38);
  const jawMeshB = new THREE.Mesh(clampJawGeo, mats.brass);
  const jawRodB = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.22, 10), mats.chromeRod);
  jawRodB.rotation.x = Math.PI / 2;
  jawRodB.position.z = -0.13;
  clampJawBack.add(jawMeshB, jawRodB);

  const clampBlockF = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.18), mats.frameDarkBlue);
  clampBlockF.position.set(STATION_X.ASSEMBLY, 1.13, 0.56);
  const clampBlockB = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.18), mats.frameDarkBlue);
  clampBlockB.position.set(STATION_X.ASSEMBLY, 1.13, -0.56);

  root.add(clampJawFront, clampJawBack, clampBlockF, clampBlockB);
  labelsGroup.add(makeLabel('Pneumatic clamp', STATION_X.ASSEMBLY - 0.1, 1.05, 0.72, 'Q_Clamp (%QX0.3)'));

  // =========================================================================
  // 7. PNEUMATIC ASSEMBLY PRESS (x = -0.8)
  // =========================================================================
  const pressGroup = new THREE.Group();
  pressGroup.position.set(STATION_X.ASSEMBLY, 0, 0);

  // Blue gantry frame straddling the belt
  const colGeo = new THREE.BoxGeometry(0.14, 1.75, 0.14);
  const colBack = new THREE.Mesh(colGeo, mats.frameBlue);
  colBack.position.set(0, 1.8, -0.62);
  colBack.castShadow = true;
  const colFront = new THREE.Mesh(colGeo, mats.frameBlue);
  colFront.position.set(0, 1.8, 0.62);
  colFront.castShadow = true;
  const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 1.44), mats.frameBlue);
  crossBeam.position.set(0, 2.66, 0);
  crossBeam.castShadow = true;

  // Ring assembly vertical cylinder
  const ringCylBody = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.52, 20), mats.frameDarkBlue);
  ringCylBody.position.set(0, 2.38, 0);
  ringCylBody.castShadow = true;

  const ringPressHead = new THREE.Group();
  ringPressHead.position.set(0, 2.02, 0);
  const ringRod = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.5, 16), mats.chromeRod);
  ringRod.position.y = 0.22;
  const ringSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.14, 24), mats.extrusionAlum);
  ringSleeve.position.y = -0.05;
  ringSleeve.castShadow = true;

  // Staged 3 rings visible under the press sleeve prior to pressing
  const ringPressStagedRings = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const rMesh = new THREE.Mesh(
      i === 2 ? pistonGeo.oilRing : pistonGeo.compRing,
      i === 2 ? mats.oilRing : mats.steelRing
    );
    rMesh.rotation.x = Math.PI / 2;
    rMesh.position.y = -0.14 - i * 0.035;
    ringPressStagedRings.add(rMesh);
  }
  ringPressHead.add(ringRod, ringSleeve, ringPressStagedRings);

  // Horizontal Pin insertion cylinder on -Z side pushing along +Z into piston boss (y = 1.125)
  const pinStand = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.36, 0.52), mats.frameBlue);
  pinStand.position.set(0, 1.12, -0.94);
  const pinCylBody = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.48, 18), mats.frameDarkBlue);
  pinCylBody.rotation.x = Math.PI / 2;
  pinCylBody.position.set(0, 1.125, -0.92);

  const pinInsertHead = new THREE.Group();
  pinInsertHead.position.set(0, 1.125, -0.58);
  const pinRod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.45, 14), mats.chromeRod);
  pinRod.rotation.x = Math.PI / 2;
  pinRod.position.z = -0.15;
  const pinStagedPin = new THREE.Mesh(pistonGeo.gudgeonPin, mats.gudgeonPin);
  pinStagedPin.rotation.x = Math.PI / 2;
  pinStagedPin.position.z = 0.24;
  pinInsertHead.add(pinRod, pinStagedPin);

  pressGroup.add(colBack, colFront, crossBeam, ringCylBody, ringPressHead, pinStand, pinCylBody, pinInsertHead);
  root.add(pressGroup);

  labelsGroup.add(makeLabel('Ring assembly press', STATION_X.ASSEMBLY, 2.95, 0, 'Q_RingPress (3 rings)'));
  labelsGroup.add(makeLabel('Pin insertion cylinder', STATION_X.ASSEMBLY, 1.46, -1.02, 'Q_PinInsert (pin + 2 circlips)'));

  // =========================================================================
  // 8. INSPECTION STATION (x = +1.8)
  // =========================================================================
  const inspectGroup = new THREE.Group();
  inspectGroup.position.set(STATION_X.INSPECT, 0, 0);

  // Semi-transparent light box hood
  const hoodPostGeo = new THREE.BoxGeometry(0.05, 0.72, 0.05);
  for (const px of [-0.36, 0.36]) {
    for (const pz of [-0.46, 0.46]) {
      const p = new THREE.Mesh(hoodPostGeo, mats.extrusionAlum);
      p.position.set(px, 1.36, pz);
      inspectGroup.add(p);
    }
  }
  const hoodTop = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.06, 0.98), mats.frameDarkBlue);
  hoodTop.position.set(0, 1.74, 0);
  inspectGroup.add(hoodTop);

  // Semi-transparent glass sides
  const glassFront = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.65), mats.lightBoxGlass);
  glassFront.position.set(0, 1.38, 0.46);
  const glassBack = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.65), mats.lightBoxGlass);
  glassBack.position.set(0, 1.38, -0.46);
  inspectGroup.add(glassFront, glassBack);

  // Vision camera mounted above belt
  const camBody = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.2, 0.18), mats.darkMetal);
  camBody.position.set(0, 1.9, 0);
  const camLens = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.1, 16), mats.chromeRod);
  camLens.position.set(0, 1.76, 0);
  const inspectCamLedMat = new THREE.MeshBasicMaterial({ color: 0x334155 });
  const camRingLed = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.015, 8, 20), inspectCamLedMat);
  camRingLed.rotation.x = Math.PI / 2;
  camRingLed.position.set(0, 1.71, 0);

  // Proximity sensor + photoelectric sensor inside inspection
  const proxSensor = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.16, 12), mats.brass);
  proxSensor.rotation.x = Math.PI / 2;
  proxSensor.position.set(-0.18, 1.24, -0.38);

  const peInspect = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.07), mats.frameBlue);
  peInspect.position.set(0.18, 1.28, -0.38);

  // Animated scan sweep plane
  const inspectLightMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
  });
  const inspectSweepPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.72), inspectLightMat);
  inspectSweepPlane.rotation.x = Math.PI / 2;
  inspectSweepPlane.position.set(0, 1.55, 0);
  inspectSweepPlane.visible = false;

  inspectGroup.add(camBody, camLens, camRingLed, proxSensor, peInspect, inspectSweepPlane);
  root.add(inspectGroup);

  labelsGroup.add(makeLabel('Inspection station', STATION_X.INSPECT, 2.2, 0, 'Camera + Proximity + PE (Q_InspectTrig)'));

  // =========================================================================
  // 9. PNEUMATIC REJECT CYLINDER & NG CHUTE (x = +3.6)
  // =========================================================================
  const rejectStand = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 0.54), mats.frameBlue);
  rejectStand.position.set(STATION_X.REJECT, 1.06, -0.82);
  const rejectCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.42, 16), mats.frameDarkBlue);
  rejectCyl.rotation.x = Math.PI / 2;
  rejectCyl.position.set(STATION_X.REJECT, 1.15, -0.76);

  const rejectPusherHead = new THREE.Group();
  rejectPusherHead.position.set(STATION_X.REJECT, 1.15, -0.44);
  const rejectRod = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.48, 12), mats.chromeRod);
  rejectRod.rotation.x = Math.PI / 2;
  rejectRod.position.z = -0.18;
  const rejectPaddle = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.04), mats.redPlastic);
  rejectPaddle.position.z = 0.04;
  rejectPusherHead.add(rejectRod, rejectPaddle);

  // Side chute leading to NG bin (+Z)
  const ngChute = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.04, 1.25), mats.extrusionAlum);
  ngChute.position.set(STATION_X.REJECT, 0.79, 1.08);
  ngChute.rotation.x = 0.28;
  ngChute.receiveShadow = true;

  root.add(rejectStand, rejectCyl, rejectPusherHead, ngChute);
  labelsGroup.add(makeLabel('Reject cylinder', STATION_X.REJECT, 1.56, -0.65, 'Q_Reject (%QX0.7)'));

  // =========================================================================
  // 10. NG REJECT BIN, OK BIN & REWORK STATION
  // =========================================================================
  function createBin(x: number, z: number, mat: THREE.Material): THREE.Group {
    const bin = new THREE.Group();
    bin.position.set(x, 0, z);
    const floorB = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.04, 1.1), mat);
    floorB.position.y = 0.02;
    floorB.receiveShadow = true;
    const wallFB = new THREE.BoxGeometry(1.1, 0.56, 0.05);
    const wallLR = new THREE.BoxGeometry(0.05, 0.56, 1.1);
    const w1 = new THREE.Mesh(wallFB, mat); w1.position.set(0, 0.28, 0.525);
    const w2 = new THREE.Mesh(wallFB, mat); w2.position.set(0, 0.28, -0.525);
    const w3 = new THREE.Mesh(wallLR, mat); w3.position.set(0.525, 0.28, 0);
    const w4 = new THREE.Mesh(wallLR, mat); w4.position.set(-0.525, 0.28, 0);
    [w1, w2, w3, w4].forEach((w) => {
      w.castShadow = true;
      w.receiveShadow = true;
    });
    bin.add(floorB, w1, w2, w3, w4);
    return bin;
  }

  // Red NG Bin at x = 3.6, z = 2.15
  root.add(createBin(STATION_X.REJECT, 2.15, mats.redPlastic));
  labelsGroup.add(makeLabel('Red reject bin (NG)', STATION_X.REJECT, 0.85, 2.15));

  // Green OK Bin at x = 5.95, z = 0 with end ramp
  const okRamp = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.04, 0.72), mats.extrusionAlum);
  okRamp.position.set(5.48, 0.82, 0);
  okRamp.rotation.z = -0.4;
  root.add(okRamp);
  root.add(createBin(STATION_X.OK_BIN, 0, mats.greenPlastic));
  labelsGroup.add(makeLabel('Green OK bin (Approved)', STATION_X.OK_BIN, 0.92, 0));

  // Manual Rework Table next to NG bin (x = 5.55, z = 2.15)
  const reworkTable = createTable(mats, 1.5, 0.86, 1.0, mats.woodBench);
  reworkTable.position.set(5.55, 0, 2.15);
  root.add(reworkTable);

  const reworkMat = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.02, 0.6), mats.darkMetal);
  reworkMat.position.set(5.55, 0.87, 2.15);
  root.add(reworkMat);

  for (let i = 0; i < 2; i++) {
    const rp = createPistonVisual(pistonGeo, mats, i === 0);
    rp.root.scale.setScalar(0.8);
    rp.root.position.set(5.35 + i * 0.36, 0.88, 2.15);
    root.add(rp.root);
  }
  const reworkOp = createOperator(mats, mats.uniformOrange, 5.55, 3.05, Math.PI);
  root.add(reworkOp);
  labelsGroup.add(makeLabel('Manual rework table', 5.55, 1.85, 2.4, 'NG inspection & recovery'));

  // =========================================================================
  // 11. CONTROL CABINET (x = -1.2, z = -2.35)
  // =========================================================================
  const cabX = -1.2;
  const cabZ = -2.35;
  const cabinet = new THREE.Group();
  cabinet.position.set(cabX, 0, cabZ);

  const cabBody = new THREE.Mesh(new THREE.BoxGeometry(1.45, 2.05, 0.72), mats.cabinetGrey);
  cabBody.position.y = 1.025;
  cabBody.castShadow = true;
  cabBody.receiveShadow = true;
  cabinet.add(cabBody);

  const cabPlinth = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.12, 0.75), mats.darkMetal);
  cabPlinth.position.y = 0.06;
  cabinet.add(cabPlinth);

  // HMI screen on front door (+Z face)
  const hmiBezel = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.5, 0.04), mats.darkMetal);
  hmiBezel.position.set(-0.22, 1.48, 0.37);
  const hmiScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.42), mats.hmiScreenMat);
  hmiScreen.position.set(-0.22, 1.48, 0.392);
  cabinet.add(hmiBezel, hmiScreen);

  // Door handle & isolator switch
  const isolator = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.06), mats.redPlastic);
  isolator.position.set(0.45, 1.5, 0.37);
  cabinet.add(isolator);

  // Signal tower (green / amber / red)
  const towerPole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.25, 12), mats.chromeRod);
  towerPole.position.set(0.45, 2.17, 0);
  cabinet.add(towerPole);

  const towerRedMat = new THREE.MeshStandardMaterial({ color: 0x7f1d1d, emissive: 0x000000 });
  const towerAmberMat = new THREE.MeshStandardMaterial({ color: 0x78350f, emissive: 0xd97706, emissiveIntensity: 0.9 });
  const towerGreenMat = new THREE.MeshStandardMaterial({ color: 0x14532d, emissive: 0x000000 });

  const segGeo = new THREE.CylinderGeometry(0.065, 0.065, 0.12, 18);
  const segGreen = new THREE.Mesh(segGeo, towerGreenMat);
  segGreen.position.set(0.45, 2.34, 0);
  const segAmber = new THREE.Mesh(segGeo, towerAmberMat);
  segAmber.position.set(0.45, 2.47, 0);
  const segRed = new THREE.Mesh(segGeo, towerRedMat);
  segRed.position.set(0.45, 2.6, 0);
  const towerCap = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.03, 18), mats.darkMetal);
  towerCap.position.set(0.45, 2.675, 0);
  cabinet.add(segGreen, segAmber, segRed, towerCap);

  // Buzzer on top of cabinet
  const buzzerBody = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.1, 16), mats.darkMetal);
  buzzerBody.position.set(0.15, 2.1, 0);
  const buzzerRingMat = new THREE.MeshBasicMaterial({
    color: 0xef4444,
    transparent: true,
    opacity: 0.0,
    side: THREE.DoubleSide,
  });
  const buzzerRing = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.22, 24), buzzerRingMat);
  buzzerRing.position.set(0.15, 2.18, 0);
  cabinet.add(buzzerBody, buzzerRing);

  // Air supply FRL unit (Filter - Regulator - Lubricator) on right side of cabinet
  const frlGroup = new THREE.Group();
  frlGroup.position.set(0.88, 1.32, 0.05);
  const frlBackplate = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.08), mats.darkMetal);
  frlGroup.add(frlBackplate);
  for (let i = -1; i <= 1; i++) {
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.038, 0.18, 14), mats.lightBoxGlass);
    bowl.position.set(i * 0.1, -0.13, 0.02);
    const capTop = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.08), mats.frameBlue);
    capTop.position.set(i * 0.1, 0, 0.02);
    frlGroup.add(bowl, capTop);
  }
  const gauge = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.03, 16), mats.chromeRod);
  gauge.rotation.x = Math.PI / 2;
  gauge.position.set(0, 0.09, 0.04);
  frlGroup.add(gauge);
  cabinet.add(frlGroup);

  root.add(cabinet);
  labelsGroup.add(makeLabel('PLC (CODESYS soft-PLC)', cabX, 2.86, cabZ, 'HMI + Signal Tower + Buzzer + FRL'));

  // Cable & pneumatic air lines from cabinet to stations
  const ductMat = mats.cableBlack;
  const airMat = mats.airTubeBlue;
  addTube(
    root,
    [
      new THREE.Vector3(cabX - 0.3, 0.2, cabZ + 0.36),
      new THREE.Vector3(-2.1, 0.06, -1.2),
      new THREE.Vector3(-3.3, 0.06, -0.52),
    ],
    0.022,
    ductMat
  );
  addTube(
    root,
    [
      new THREE.Vector3(cabX + 0.1, 0.2, cabZ + 0.36),
      new THREE.Vector3(-0.8, 0.06, -1.3),
      new THREE.Vector3(-0.8, 0.5, -0.68),
    ],
    0.024,
    ductMat
  );
  addTube(
    root,
    [
      new THREE.Vector3(cabX + 0.88, 1.2, cabZ + 0.05),
      new THREE.Vector3(0.3, 0.14, -1.6),
      new THREE.Vector3(-0.8, 1.15, -1.16),
    ],
    0.016,
    airMat
  );
  addTube(
    root,
    [
      new THREE.Vector3(cabX + 0.88, 1.2, cabZ + 0.05),
      new THREE.Vector3(1.8, 0.08, -1.4),
      new THREE.Vector3(3.6, 1.12, -1.04),
    ],
    0.016,
    airMat
  );
  addTube(
    root,
    [
      new THREE.Vector3(cabX + 0.4, 0.2, cabZ + 0.36),
      new THREE.Vector3(1.2, 0.06, -1.2),
      new THREE.Vector3(1.8, 0.06, -0.48),
    ],
    0.022,
    ductMat
  );

  return {
    root,
    labelsGroup,
    photoBeamMesh,
    photoBeamMat,
    stopperRod,
    clampJawFront,
    clampJawBack,
    ringPressHead,
    ringPressStagedRings,
    pinInsertHead,
    pinStagedPin,
    inspectSweepPlane,
    inspectLightMat,
    inspectCamLedMat,
    rejectPusherHead,
    towerGreenMat,
    towerAmberMat,
    towerRedMat,
    buzzerRingMat,
    bowlGroup,
    feederGate,
  };
}

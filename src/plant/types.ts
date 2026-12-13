import type * as THREE from 'three';

export type DefectInjectionType = 'missingRing' | 'missingPin' | 'conveyorJam' | 'clampSensorFail';

export interface NextPistonFaultQueue {
  missingRing: boolean;
  missingPin: boolean;
  conveyorJam: boolean;
  clampSensorFail: boolean;
}

export interface InspectionResultEvent {
  id: number;
  ringOk: boolean;
  pinOk: boolean;
  ok: boolean;
  timestampMs: number;
}

export interface CameraPreset {
  id: number;
  key: string;
  name: string;
  position: [number, number, number];
  target: [number, number, number];
}

export const CAMERA_PRESETS: ReadonlyArray<CameraPreset> = [
  {
    id: 1,
    key: '1',
    name: 'Overview',
    position: [0.2, 5.2, 10.2],
    target: [-0.2, 1.0, 0.2],
  },
  {
    id: 2,
    key: '2',
    name: 'Feeding & detection',
    position: [-5.8, 3.0, 4.6],
    target: [-4.8, 1.2, 0.0],
  },
  {
    id: 3,
    key: '3',
    name: 'Assembly press',
    position: [-0.8, 2.35, 3.2],
    target: [-0.8, 1.3, 0.0],
  },
  {
    id: 4,
    key: '4',
    name: 'Inspection',
    position: [1.9, 2.35, 3.1],
    target: [1.8, 1.35, 0.0],
  },
  {
    id: 5,
    key: '5',
    name: 'Sorting & bins',
    position: [4.6, 3.4, 5.2],
    target: [4.5, 0.85, 0.9],
  },
  {
    id: 6,
    key: '6',
    name: 'Control cabinet & HMI',
    position: [-1.1, 2.4, 1.4],
    target: [-1.2, 1.55, -2.2],
  },
];

export interface ActivePistonState {
  mesh: THREE.Group;
  x: number;
  y: number;
  z: number;
  hasRings: boolean;
  hasPin: boolean;
  hasCirclips: boolean;
  willMissRing: boolean;
  willMissPin: boolean;
  willJam: boolean;
  jamTriggered: boolean;
  ringPressProgress: number; // 0..1 visual seating
  pinInsertProgress: number; // 0..1 visual insertion
  droppingToBin: 'OK' | 'NG' | null;
  dropVelocityY: number;
  dropVelocityX: number;
  dropVelocityZ: number;
  settled: boolean;
}

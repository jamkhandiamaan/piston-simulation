import * as THREE from 'three';
import { createDefaultInputs, type PlcInputs, type PlcOutputs } from '../plc/io.ts';
import { createSharedMaterials, type SharedPlantMaterials } from './materials.ts';
import {
  createPistonGeometryCache,
  createPistonVisual,
  type PistonGeometryCache,
  type PistonVisualParts,
} from './pistonMesh.ts';
import { BELT_TOP_Y, buildMachineScene, STATION_X, type MachineRig } from './stations.ts';
import type {
  DefectInjectionType,
  InspectionResultEvent,
  NextPistonFaultQueue,
} from './types.ts';

interface SimPiston {
  visual: PistonVisualParts;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  hasRings: boolean;
  hasPin: boolean;
  willMissRing: boolean;
  willMissPin: boolean;
  willJam: boolean;
  clampSensorFail: boolean;
  jammed: boolean;
  state: 'ON_BELT' | 'CHUTE_NG' | 'CHUTE_OK' | 'IN_BIN';
  binTriggerTimer: number;
}

const MAX_BIN_MESHES = 30;
const BELT_SPEED = 1.65; // units/s

export class PlantSimulation {
  public readonly scene: THREE.Scene;
  public readonly rig: MachineRig;
  private readonly mats: SharedPlantMaterials;
  private readonly pistonGeo: PistonGeometryCache;

  // Actuator normalized positions (0..1)
  private stopperPos = 0;
  private clampPos = 0;
  private ringPos = 0;
  private pinPos = 0;
  private rejectPos = 0;

  // Track previous outputs for edge detection
  private prevFeeder = false;
  private prevInspectTrig = false;
  private inspectTime = 0;
  private simTimeMs = 0;
  private inspectEventSeq = 0;

  // Operator controls mirrored into PLC inputs
  private cmdStart = false;
  private cmdStop = false;
  private cmdEStopActive = false;
  private cmdReset = false;

  // Fault injection queue (affects next piston only)
  public readonly faultQueue: NextPistonFaultQueue = {
    missingRing: false,
    missingPin: false,
    conveyorJam: false,
    clampSensorFail: false,
  };
  public randomDefectRate = 0; // 0..0.30

  private activePiston: SimPiston | null = null;
  private okBinPistons: SimPiston[] = [];
  private ngBinPistons: SimPiston[] = [];
  private partInBinPulseSec = 0;
  private lastFaultActive = false;

  private onInspectionCallback?: (ev: InspectionResultEvent) => void;

  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xeef2f6);
    this.scene.fog = new THREE.Fog(0xeef2f6, 18, 38);

    this.mats = createSharedMaterials();
    this.pistonGeo = createPistonGeometryCache();
    this.rig = buildMachineScene(this.mats, this.pistonGeo);
    this.scene.add(this.rig.root);

    this.setupLighting();
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight(0xffffff, 0x94a3b8, 0.85);
    this.scene.add(hemi);

    const dir = new THREE.DirectionalLight(0xfffbeb, 1.35);
    dir.position.set(6, 12, 8);
    dir.castShadow = true;
    dir.shadow.mapSize.set(2048, 2048);
    dir.shadow.camera.near = 1;
    dir.shadow.camera.far = 32;
    dir.shadow.camera.left = -12;
    dir.shadow.camera.right = 12;
    dir.shadow.camera.top = 8;
    dir.shadow.camera.bottom = -8;
    dir.shadow.bias = -0.0005;
    this.scene.add(dir);

    const fill = new THREE.DirectionalLight(0xdbeafe, 0.45);
    fill.position.set(-8, 6, -6);
    this.scene.add(fill);
  }

  public onInspectionResult(cb: (ev: InspectionResultEvent) => void): void {
    this.onInspectionCallback = cb;
  }

  public setButtonState(
    btn: 'start' | 'stop' | 'reset',
    pressed: boolean
  ): void {
    if (btn === 'start') this.cmdStart = pressed;
    if (btn === 'stop') this.cmdStop = pressed;
    if (btn === 'reset') this.cmdReset = pressed;
  }

  public setEStop(active: boolean): void {
    this.cmdEStopActive = active;
  }

  public isEStopActive(): boolean {
    return this.cmdEStopActive;
  }

  public injectFault(type: DefectInjectionType): void {
    this.faultQueue[type] = true;
  }

  public setLabelsVisible(visible: boolean): void {
    this.rig.labelsGroup.visible = visible;
  }

  public getActivePistonPosition(): THREE.Vector3 | null {
    if (!this.activePiston) return null;
    return this.activePiston.visual.root.position;
  }

  public notifyPlcFaultState(faultActive: boolean): void {
    // When operator resets a fault (fault transitions true -> false), clear any jammed/aborted mid-belt piston
    if (this.lastFaultActive && !faultActive && this.activePiston) {
      if (this.activePiston.state === 'ON_BELT') {
        this.scene.remove(this.activePiston.visual.root);
        this.activePiston = null;
      }
    }
    this.lastFaultActive = faultActive;
  }

  /**
   * Advances plant physics and actuator kinematics by dtSec, applies PLC outputs,
   * updates 3D meshes, and computes PLC input image from physical sensors.
   */
  public step(dtSec: number, outputs: Readonly<PlcOutputs>): PlcInputs {
    this.simTimeMs += dtSec * 1000;

    // 1. Update pneumatic cylinders (0.40 - 0.60 s travel time)
    this.stopperPos = moveToward(this.stopperPos, outputs.Q_Stopper ? 1 : 0, dtSec / 0.4);
    this.clampPos = moveToward(this.clampPos, outputs.Q_Clamp ? 1 : 0, dtSec / 0.45);
    this.ringPos = moveToward(this.ringPos, outputs.Q_RingPress ? 1 : 0, dtSec / 0.6);
    this.pinPos = moveToward(this.pinPos, outputs.Q_PinInsert ? 1 : 0, dtSec / 0.55);
    this.rejectPos = moveToward(this.rejectPos, outputs.Q_Reject ? 1 : 0, dtSec / 0.45);

    // 2. Feeder rising edge -> release a new piston if belt entry is clear
    if (outputs.Q_Feeder && !this.prevFeeder && !this.activePiston) {
      this.partInBinPulseSec = 0;
      this.spawnPiston();
    }
    this.prevFeeder = outputs.Q_Feeder;

    if (this.partInBinPulseSec > 0) {
      this.partInBinPulseSec = Math.max(0, this.partInBinPulseSec - dtSec);
    }

    // Vibratory bowl visual feedback
    if (outputs.Q_Feeder) {
      this.rig.bowlGroup.rotation.y = Math.sin(this.simTimeMs * 0.08) * 0.025;
      this.rig.feederGate.position.y = 1.36;
    } else {
      this.rig.bowlGroup.rotation.y = 0;
      this.rig.feederGate.position.y = 1.22;
    }

    // 3. Scroll conveyor belt texture
    if (outputs.Q_Conveyor) {
      this.mats.beltTexture.offset.x -= BELT_SPEED * dtSec * 0.96;
    }

    // 4. Move active piston and process station interactions
    if (this.activePiston) {
      this.updateActivePiston(dtSec, outputs);
    }

    // 5. Update 3D actuator geometry positions
    this.rig.stopperRod.position.y = 1.44 - this.stopperPos * 0.27;
    this.rig.clampJawFront.position.z = 0.38 - this.clampPos * 0.165;
    this.rig.clampJawBack.position.z = -0.38 + this.clampPos * 0.165;
    this.rig.ringPressHead.position.y = 2.02 - this.ringPos * 0.52;
    this.rig.pinInsertHead.position.z = -0.58 + this.pinPos * 0.34;
    this.rig.rejectPusherHead.position.z = -0.44 + this.rejectPos * 0.72;

    // Staged ring visibility on press head
    if (this.ringPos <= 0.05) {
      this.rig.ringPressStagedRings.visible = !this.activePiston?.hasRings;
    } else if (this.ringPos >= 0.92 && this.activePiston && !this.activePiston.willMissRing) {
      this.rig.ringPressStagedRings.visible = false;
    }

    // Staged pin visibility on pin rod
    if (this.pinPos <= 0.05) {
      this.rig.pinStagedPin.visible = !this.activePiston?.hasPin;
    } else if (this.pinPos >= 0.9 && this.activePiston && !this.activePiston.willMissPin) {
      this.rig.pinStagedPin.visible = false;
    }

    // 6. Compute PLC input image from physical positions & sensors
    const ix = createDefaultInputs();
    ix.I_Start = this.cmdStart;
    ix.I_Stop = !this.cmdStop; // NC logic
    ix.I_EStop = !this.cmdEStopActive; // NC logic
    ix.I_Reset = this.cmdReset;

    // Cylinder limit switches (true only at stroke ends)
    const clampSensorFault = this.activePiston?.clampSensorFail ?? false;
    ix.I_ClampClosed = this.clampPos >= 0.99 && !clampSensorFault;
    ix.I_ClampOpen = this.clampPos <= 0.01;
    ix.I_RingDown = this.ringPos >= 0.99;
    ix.I_RingUp = this.ringPos <= 0.01;
    ix.I_PinFwd = this.pinPos >= 0.99;
    ix.I_PinBack = this.pinPos <= 0.01;
    ix.I_RejectFwd = this.rejectPos >= 0.99;

    // Part presence sensors (true only when piston geometry is at that station)
    if (this.activePiston && this.activePiston.state === 'ON_BELT') {
      const px = this.activePiston.x;
      ix.I_PartDetect = Math.abs(px - STATION_X.PHOTO_DETECT) < 0.24;
      ix.I_AtStopper =
        this.stopperPos > 0.7 && Math.abs(px - STATION_X.ASSEMBLY) < 0.14;
      ix.I_AtInspect = Math.abs(px - STATION_X.INSPECT) < 0.18;
      ix.I_RingPresent = ix.I_AtInspect && this.activePiston.hasRings;
      ix.I_PinPresent = ix.I_AtInspect && this.activePiston.hasPin;
      ix.I_AtReject = Math.abs(px - STATION_X.REJECT) < 0.18;
    }

    if (this.partInBinPulseSec > 0) {
      ix.I_PartInBin = true;
    }

    // 7. Visual cues: photoelectric beam, inspection scan sweep, tower lamps, buzzer
    this.rig.photoBeamMat.color.setHex(ix.I_PartDetect ? 0x22c55e : 0xff2b2b);

    if (outputs.Q_InspectTrig) {
      this.inspectTime += dtSec;
      this.rig.inspectSweepPlane.visible = true;
      this.rig.inspectSweepPlane.position.y =
        1.25 + (Math.sin(this.inspectTime * 8.0) * 0.5 + 0.5) * 0.35;
      this.rig.inspectCamLedMat.color.setHex(0x38bdf8);
    } else {
      if (this.prevInspectTrig && this.activePiston && ix.I_AtInspect) {
        this.inspectEventSeq += 1;
        this.onInspectionCallback?.({
          id: this.inspectEventSeq,
          ringOk: this.activePiston.hasRings,
          pinOk: this.activePiston.hasPin,
          ok: this.activePiston.hasRings && this.activePiston.hasPin,
          timestampMs: this.simTimeMs,
        });
      }
      this.inspectTime = 0;
      this.rig.inspectSweepPlane.visible = false;
      this.rig.inspectCamLedMat.color.setHex(0x334155);
    }
    this.prevInspectTrig = outputs.Q_InspectTrig;

    // Signal tower lamps
    this.rig.towerGreenMat.emissive.setHex(outputs.Q_LampGreen ? 0x22c55e : 0x000000);
    this.rig.towerGreenMat.emissiveIntensity = outputs.Q_LampGreen ? 1.2 : 0;
    this.rig.towerAmberMat.emissive.setHex(outputs.Q_LampAmber ? 0xf59e0b : 0x000000);
    this.rig.towerAmberMat.emissiveIntensity = outputs.Q_LampAmber ? 1.1 : 0;
    this.rig.towerRedMat.emissive.setHex(outputs.Q_LampRed ? 0xef4444 : 0x000000);
    this.rig.towerRedMat.emissiveIntensity = outputs.Q_LampRed ? 1.4 : 0;

    // Buzzer ring pulse
    if (outputs.Q_Buzzer) {
      const pulse = (Math.sin(this.simTimeMs * 0.025) + 1) * 0.5;
      this.rig.buzzerRingMat.opacity = 0.25 + pulse * 0.65;
    } else {
      this.rig.buzzerRingMat.opacity = 0;
    }

    return ix;
  }

  private spawnPiston(): void {
    const visual = createPistonVisual(this.pistonGeo, this.mats, false);
    visual.root.position.set(STATION_X.PART_SPAWN, BELT_TOP_Y, 0);
    this.scene.add(visual.root);

    // Consume queued faults (affect next piston only) or roll random defect
    let willMissRing = this.faultQueue.missingRing;
    let willMissPin = this.faultQueue.missingPin;
    const willJam = this.faultQueue.conveyorJam;
    const clampSensorFail = this.faultQueue.clampSensorFail;

    this.faultQueue.missingRing = false;
    this.faultQueue.missingPin = false;
    this.faultQueue.conveyorJam = false;
    this.faultQueue.clampSensorFail = false;

    if (!willMissRing && !willMissPin && !willJam && !clampSensorFail && this.randomDefectRate > 0) {
      if (Math.random() < this.randomDefectRate) {
        if (Math.random() < 0.5) {
          willMissRing = true;
        } else {
          willMissPin = true;
        }
      }
    }

    this.activePiston = {
      visual,
      x: STATION_X.PART_SPAWN,
      y: BELT_TOP_Y,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      hasRings: false,
      hasPin: false,
      willMissRing,
      willMissPin,
      willJam,
      clampSensorFail,
      jammed: false,
      state: 'ON_BELT',
      binTriggerTimer: 0,
    };
  }

  private updateActivePiston(dtSec: number, outputs: Readonly<PlcOutputs>): void {
    const p = this.activePiston!;

    if (p.state === 'ON_BELT') {
      // Belt transport unless jammed, stopped by stopper, or clamped
      const clamped = this.clampPos > 0.35 && Math.abs(p.x - STATION_X.ASSEMBLY) < 0.2;
      const blockedByStopper =
        this.stopperPos > 0.45 &&
        p.x >= STATION_X.ASSEMBLY - 0.04 &&
        p.x <= STATION_X.ASSEMBLY + 0.14;

      if (p.willJam && p.x >= -2.1) {
        p.jammed = true;
      }

      if (outputs.Q_Conveyor && !clamped && !blockedByStopper && !p.jammed) {
        p.x += BELT_SPEED * dtSec;
      }

      // Snap cleanly to assembly center against stopper rod
      if (this.stopperPos > 0.45 && p.x >= STATION_X.ASSEMBLY - 0.02 && p.x <= STATION_X.ASSEMBLY + 0.14) {
        p.x = STATION_X.ASSEMBLY;
      }

      // Fit rings when ring press reaches bottom
      if (
        Math.abs(p.x - STATION_X.ASSEMBLY) < 0.14 &&
        this.ringPos >= 0.92 &&
        !p.hasRings &&
        !p.willMissRing
      ) {
        p.hasRings = true;
        p.visual.ringsGroup.visible = true;
      }

      // Fit gudgeon pin + 2 circlips when pin cylinder reaches forward
      if (
        Math.abs(p.x - STATION_X.ASSEMBLY) < 0.14 &&
        this.pinPos >= 0.9 &&
        !p.hasPin &&
        !p.willMissPin
      ) {
        p.hasPin = true;
        p.visual.pinMesh.visible = true;
        p.visual.circlipFront.visible = true;
        p.visual.circlipBack.visible = true;
      }

      // Reject cylinder pushes NG piston off the belt onto the +Z chute
      if (Math.abs(p.x - STATION_X.REJECT) < 0.2 && this.rejectPos > 0.42) {
        p.z = Math.max(p.z, -0.44 + this.rejectPos * 0.72 + 0.22);
        if (p.z >= 0.42) {
          p.state = 'CHUTE_NG';
          p.vz = 1.85;
          p.vy = -0.5;
        }
      }

      // Reached end of conveyor -> exit ramp into OK bin
      if (p.x >= STATION_X.BELT_END) {
        p.state = 'CHUTE_OK';
        p.vx = 1.45;
        p.vy = -0.6;
      }
    } else if (p.state === 'CHUTE_NG') {
      p.z += p.vz * dtSec;
      p.vy -= 4.5 * dtSec;
      p.y += p.vy * dtSec;

      if (p.z >= 1.75 && p.y <= 0.35) {
        this.settleIntoBin(p, 'NG');
      }
    } else if (p.state === 'CHUTE_OK') {
      p.x += p.vx * dtSec;
      p.vy -= 4.5 * dtSec;
      p.y += p.vy * dtSec;

      if (p.x >= STATION_X.OK_BIN - 0.15 && p.y <= 0.35) {
        this.settleIntoBin(p, 'OK');
      }
    }

    if (this.activePiston) {
      p.visual.root.position.set(p.x, p.y, p.z);
    }
  }

  private settleIntoBin(p: SimPiston, bin: 'OK' | 'NG'): void {
    p.state = 'IN_BIN';
    this.partInBinPulseSec = 0.06;
    this.activePiston = null;

    const list = bin === 'OK' ? this.okBinPistons : this.ngBinPistons;
    const baseX = bin === 'OK' ? STATION_X.OK_BIN : STATION_X.REJECT;
    const baseZ = bin === 'OK' ? 0 : 2.15;

    // Recycle oldest mesh when exceeding MAX_BIN_MESHES (30)
    if (list.length >= MAX_BIN_MESHES) {
      const oldest = list.shift()!;
      this.scene.remove(oldest.visual.root);
    }

    const idx = list.length;
    const col = idx % 3;
    const row = Math.floor(idx / 3) % 3;
    const layer = Math.floor(idx / 9);

    p.x = baseX - 0.28 + col * 0.28;
    p.z = baseZ - 0.28 + row * 0.28;
    p.y = 0.045 + layer * 0.34;
    p.visual.root.position.set(p.x, p.y, p.z);
    p.visual.root.rotation.y = (idx * 0.7) % (Math.PI * 2);

    list.push(p);
  }
}

function moveToward(current: number, target: number, maxDelta: number): number {
  if (current < target) return Math.min(target, current + maxDelta);
  if (current > target) return Math.max(target, current - maxDelta);
  return target;
}

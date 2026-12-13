import { Blinker, CTU, R_TRIG, TON } from './blocks.ts';
import {
  createDefaultInputs,
  createDefaultOutputs,
  type PlcInputs,
  type PlcOutputs,
} from './io.ts';

export type PlcStep = 0 | 10 | 20 | 30 | 40 | 50 | 60 | 70 | 80 | 90;

export type PlcMode = 'AUTO' | 'SINGLE';

export interface StepMeta {
  step: PlcStep;
  name: string;
  stageIndex: number; // 0..5 for Stage Ribbon, -1 for IDLE
}

export const STEP_METADATA: Record<PlcStep, StepMeta> = {
  0: { step: 0, name: 'IDLE', stageIndex: -1 },
  10: { step: 10, name: 'FEEDING', stageIndex: 0 },
  20: { step: 20, name: 'DETECTION / POSITIONING', stageIndex: 1 },
  30: { step: 30, name: 'CLAMPING', stageIndex: 2 },
  40: { step: 40, name: 'RING ASSEMBLY', stageIndex: 3 },
  50: { step: 50, name: 'PIN INSERTION', stageIndex: 3 },
  60: { step: 60, name: 'RELEASE', stageIndex: 3 },
  70: { step: 70, name: 'INSPECTION', stageIndex: 4 },
  80: { step: 80, name: 'OK / NG SORTING', stageIndex: 5 },
  90: { step: 90, name: 'COUNT & REPEAT', stageIndex: 5 },
};

export interface AlarmEntry {
  id: number;
  timestampMs: number;
  message: string;
  active: boolean;
}

export interface PlcDiagnostics {
  step: PlcStep;
  stepName: string;
  stageIndex: number;
  mode: PlcMode;
  fault: boolean;
  stopLatched: boolean;
  partOK: boolean;
  okCount: number;
  ngCount: number;
  lastCycleTimeMs: number;
  avgCycleTimeMs: number;
  totalCycles: number;
  throughputPerHour: number;
  watchdogEtMs: number;
  watchdogPtMs: number;
  scanCount: number;
  simTimeMs: number;
  alarms: ReadonlyArray<AlarmEntry>;
}

/**
 * Scan-based IEC 61131-3 PLC runtime.
 * Executes a deterministic 10 ms scan cycle:
 *   1. Read input image
 *   2. Execute step sequence, timers, counters, supervision
 *   3. Write output image
 */
export class PlcRuntime {
  public static readonly SCAN_MS = 10;
  public static readonly WATCHDOG_PT_MS = 8000;

  private inputImage: PlcInputs = createDefaultInputs();
  private outputImage: PlcOutputs = createDefaultOutputs();

  public iStep: PlcStep = 0;
  public mode: PlcMode = 'AUTO';
  public xFault = false;
  public xStopLatched = false;
  public xPartOK = false;

  // Step internal latches
  private xFeederPulseDone = false;
  private xRingDone = false;
  private xPinDone = false;
  private xRejectActive = false;
  private xNgBeepDone = false;
  private xCountDone = false;

  // Timers, counters, edge detectors
  private readonly trigStart = new R_TRIG();
  private readonly trigReset = new R_TRIG();
  private readonly tonFeeder = new TON();
  private readonly tonRingHold = new TON();
  private readonly tonPinHold = new TON();
  private readonly tonInspect = new TON();
  private readonly tonNgPulse = new TON();
  private readonly tonWatchdog = new TON();
  private readonly blinkRed = new Blinker();

  private readonly ctuOK = new CTU();
  private readonly ctuNG = new CTU();

  private prevWatchdogStep: PlcStep = 0;
  private simTimeMs = 0;
  private scanCount = 0;
  private cycleStartMs = 0;
  private lastCycleTimeMs = 0;
  private totalCycleTimeMs = 0;
  private totalCycles = 0;

  private alarmSeq = 0;
  private alarms: AlarmEntry[] = [];
  private prevEStopOk = true;

  public setMode(mode: PlcMode): void {
    this.mode = mode;
  }

  public getInputs(): Readonly<PlcInputs> {
    return this.inputImage;
  }

  public getOutputs(): Readonly<PlcOutputs> {
    return this.outputImage;
  }

  public resetCounters(): void {
    this.ctuOK.reset();
    this.ctuNG.reset();
    this.lastCycleTimeMs = 0;
    this.totalCycleTimeMs = 0;
    this.totalCycles = 0;
  }

  /**
   * Executes a single 10 ms PLC scan cycle.
   * 1. Read input image -> 2. Execute program -> 3. Write output image.
   */
  public scan(externalInputs: Readonly<PlcInputs>): Readonly<PlcOutputs> {
    const dt = PlcRuntime.SCAN_MS;
    this.simTimeMs += dt;
    this.scanCount += 1;

    // 1. Read input image
    this.inputImage = { ...externalInputs };
    const IX = this.inputImage;

    // 2. Execute program
    const QX = createDefaultOutputs();
    QX.Q_LampAmber = false; // computed explicitly below

    const startRising = this.trigStart.call(IX.I_Start);
    const resetRising = this.trigReset.call(IX.I_Reset);

    // Stop button uses NC logic (FALSE when pressed)
    if (!IX.I_Stop && this.iStep >= 10) {
      this.xStopLatched = true;
    }

    // E-Stop uses NC logic (FALSE when active)
    if (!IX.I_EStop) {
      if (this.prevEStopOk) {
        this.raiseAlarm('Emergency Stop activated (I_EStop open)');
      }
      this.xFault = true;
      this.iStep = 0;
      this.clearStepState();
    }
    this.prevEStopOk = IX.I_EStop;

    // Fault reset: clears fault ONLY when E-Stop is released
    if (resetRising) {
      if (IX.I_EStop) {
        if (this.xFault) {
          this.xFault = false;
          this.iStep = 0;
          this.xStopLatched = false;
          this.clearStepState();
          this.tonWatchdog.reset();
          this.clearActiveAlarms();
        }
      } else {
        this.raiseAlarm('Reset refused: release E-Stop first');
      }
    }

    // Step Watchdog: TON PT = 8000 ms while same step >= 10 stays active
    const sameActiveStep = this.iStep >= 10 && this.iStep === this.prevWatchdogStep && !this.xFault;
    this.prevWatchdogStep = this.iStep;
    this.tonWatchdog.call(sameActiveStep, PlcRuntime.WATCHDOG_PT_MS, dt);

    if (this.tonWatchdog.Q && !this.xFault) {
      const stepMeta = STEP_METADATA[this.iStep];
      this.xFault = true;
      this.raiseAlarm(`Watchdog timeout (8.0 s) at Step ${stepMeta.step} (${stepMeta.name})`);
      this.clearStepState();
    }

    // If faulted, all actuators are forced OFF immediately; step stops advancing
    if (this.xFault) {
      // Keep actuators off (default false), flash red lamp (500 ms) and sound buzzer
      QX.Q_LampRed = this.blinkRed.call(true, 500, dt);
      QX.Q_Buzzer = true;
      QX.Q_LampGreen = false;
      QX.Q_LampAmber = false;
      this.outputImage = QX;
      return this.outputImage;
    }

    this.blinkRed.reset();

    // State machine (CASE iStep OF)
    switch (this.iStep) {
      case 0: {
        // IDLE: Amber lamp on, all actuators off
        QX.Q_LampAmber = true;
        this.xStopLatched = false;
        this.clearStepState();

        if (startRising && IX.I_Stop && IX.I_EStop && !this.xFault) {
          this.cycleStartMs = this.simTimeMs;
          this.iStep = 10;
        }
        break;
      }

      case 10: {
        // FEEDING: Q_Feeder pulse 300 ms, Q_Conveyor ON -> I_PartDetect -> 20
        const feederDone = this.tonFeeder.call(true, 300, dt);
        if (feederDone) {
          this.xFeederPulseDone = true;
        }
        QX.Q_Feeder = !this.xFeederPulseDone;
        QX.Q_Conveyor = true;

        if (IX.I_PartDetect) {
          this.tonFeeder.reset();
          this.xFeederPulseDone = false;
          this.iStep = 20;
        }
        break;
      }

      case 20: {
        // DETECTION / POSITIONING: Q_Stopper ON, Q_Conveyor ON; I_AtStopper -> stop conveyor -> 30
        QX.Q_Stopper = true;
        QX.Q_Conveyor = !IX.I_AtStopper;

        if (IX.I_AtStopper) {
          QX.Q_Conveyor = false;
          this.iStep = 30;
        }
        break;
      }

      case 30: {
        // CLAMPING: Q_Clamp ON, Q_Stopper remains ON -> I_ClampClosed -> 40
        QX.Q_Stopper = true;
        QX.Q_Clamp = true;

        if (IX.I_ClampClosed) {
          this.xRingDone = false;
          this.tonRingHold.reset();
          this.iStep = 40;
        }
        break;
      }

      case 40: {
        // RING ASSEMBLY: Q_RingPress ON; hold 1.0 s at bottom (TON), then OFF -> I_RingUp -> 50
        QX.Q_Stopper = true;
        QX.Q_Clamp = true;

        if (!this.xRingDone) {
          QX.Q_RingPress = true;
          if (this.tonRingHold.call(IX.I_RingDown, 1000, dt)) {
            this.xRingDone = true;
            QX.Q_RingPress = false;
          }
        } else {
          QX.Q_RingPress = false;
          if (IX.I_RingUp) {
            this.tonRingHold.reset();
            this.xRingDone = false;
            this.xPinDone = false;
            this.tonPinHold.reset();
            this.iStep = 50;
          }
        }
        break;
      }

      case 50: {
        // PIN INSERTION: Q_PinInsert ON; hold 0.8 s, then OFF -> I_PinBack -> 60
        QX.Q_Stopper = true;
        QX.Q_Clamp = true;

        if (!this.xPinDone) {
          QX.Q_PinInsert = true;
          if (this.tonPinHold.call(IX.I_PinFwd, 800, dt)) {
            this.xPinDone = true;
            QX.Q_PinInsert = false;
          }
        } else {
          QX.Q_PinInsert = false;
          if (IX.I_PinBack) {
            this.tonPinHold.reset();
            this.xPinDone = false;
            this.iStep = 60;
          }
        }
        break;
      }

      case 60: {
        // RELEASE: Q_Clamp OFF, Q_Stopper OFF, conveyor ON -> I_ClampOpen AND I_AtInspect -> 70
        QX.Q_Clamp = false;
        QX.Q_Stopper = false;
        QX.Q_Conveyor = true;

        if (IX.I_ClampOpen && IX.I_AtInspect) {
          this.tonInspect.reset();
          this.xPartOK = false;
          this.iStep = 70;
        }
        break;
      }

      case 70: {
        // INSPECTION: Conveyor OFF, Q_InspectTrig ON for 1.2 s; latch xPartOK := I_RingPresent AND I_PinPresent
        QX.Q_Conveyor = false;
        QX.Q_InspectTrig = true;

        const inspectDone = this.tonInspect.call(true, 1200, dt);
        if (inspectDone) {
          this.xPartOK = IX.I_RingPresent && IX.I_PinPresent;
          this.tonInspect.reset();
          this.xRejectActive = false;
          this.xNgBeepDone = false;
          this.tonNgPulse.reset();
          this.iStep = 80;
        }
        break;
      }

      case 80: {
        // OK / NG SORTING
        if (this.xPartOK) {
          QX.Q_Conveyor = true;
          QX.Q_Reject = false;
        } else {
          if (IX.I_AtReject) {
            this.xRejectActive = true;
          }
          if (this.xRejectActive) {
            QX.Q_Conveyor = false;
            QX.Q_Reject = true;
            const pulseFinished = this.tonNgPulse.call(true, 550, dt);
            if (!pulseFinished && !this.xNgBeepDone) {
              // Red lamp flash + short beep during NG rejection
              QX.Q_LampRed = Math.floor(this.tonNgPulse.ET / 140) % 2 === 0;
              QX.Q_Buzzer = this.tonNgPulse.ET < 250;
            } else {
              this.xNgBeepDone = true;
            }
          } else {
            QX.Q_Conveyor = true;
          }
        }

        if (IX.I_PartInBin) {
          QX.Q_Reject = false;
          this.xRejectActive = false;
          this.xCountDone = false;
          this.tonNgPulse.reset();
          this.iStep = 90;
        }
        break;
      }

      case 90: {
        // COUNT & REPEAT: CTU OK or NG +1, record cycle time
        if (!this.xCountDone) {
          this.ctuOK.call(this.xPartOK, false, 999999);
          this.ctuNG.call(!this.xPartOK, false, 999999);

          const cycleMs = Math.max(dt, this.simTimeMs - this.cycleStartMs);
          this.lastCycleTimeMs = cycleMs;
          this.totalCycleTimeMs += cycleMs;
          this.totalCycles += 1;
          this.xCountDone = true;
        } else {
          // Drop CU edge on exit scan
          this.ctuOK.call(false, false, 999999);
          this.ctuNG.call(false, false, 999999);
          this.xCountDone = false;

          if (this.mode === 'AUTO' && !this.xStopLatched && IX.I_Stop) {
            this.cycleStartMs = this.simTimeMs;
            this.iStep = 10;
          } else {
            this.xStopLatched = false;
            this.iStep = 0;
          }
        }
        break;
      }
    }

    // Supervision lamps (green = running without fault; amber = idle/stopped; red = fault/NG pulse)
    if (this.iStep >= 10) {
      QX.Q_LampGreen = true;
      QX.Q_LampAmber = false;
    } else {
      QX.Q_LampGreen = false;
      QX.Q_LampAmber = true;
    }

    // 3. Write output image
    this.outputImage = QX;
    return this.outputImage;
  }

  public getDiagnostics(): PlcDiagnostics {
    const meta = STEP_METADATA[this.iStep];
    const avg = this.totalCycles > 0 ? this.totalCycleTimeMs / this.totalCycles : 0;
    const throughput = avg > 0 ? 3_600_000 / avg : 0;

    return {
      step: this.iStep,
      stepName: meta.name,
      stageIndex: meta.stageIndex,
      mode: this.mode,
      fault: this.xFault,
      stopLatched: this.xStopLatched,
      partOK: this.xPartOK,
      okCount: this.ctuOK.CV,
      ngCount: this.ctuNG.CV,
      lastCycleTimeMs: this.lastCycleTimeMs,
      avgCycleTimeMs: avg,
      totalCycles: this.totalCycles,
      throughputPerHour: throughput,
      watchdogEtMs: this.tonWatchdog.ET,
      watchdogPtMs: PlcRuntime.WATCHDOG_PT_MS,
      scanCount: this.scanCount,
      simTimeMs: this.simTimeMs,
      alarms: this.alarms,
    };
  }

  private clearStepState(): void {
    this.xFeederPulseDone = false;
    this.xRingDone = false;
    this.xPinDone = false;
    this.xRejectActive = false;
    this.xNgBeepDone = false;
    this.xCountDone = false;
    this.tonFeeder.reset();
    this.tonRingHold.reset();
    this.tonPinHold.reset();
    this.tonInspect.reset();
    this.tonNgPulse.reset();
    this.ctuOK.call(false, false, 999999);
    this.ctuNG.call(false, false, 999999);
  }

  private raiseAlarm(message: string): void {
    this.alarmSeq += 1;
    this.alarms = [
      {
        id: this.alarmSeq,
        timestampMs: this.simTimeMs,
        message,
        active: true,
      },
      ...this.alarms.slice(0, 19),
    ];
  }

  private clearActiveAlarms(): void {
    this.alarms = this.alarms.map((a) => ({ ...a, active: false }));
  }
}

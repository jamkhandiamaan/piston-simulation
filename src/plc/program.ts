import {
  createDefaultInputs,
  createDefaultOutputs,
  type PlcInputs,
  type PlcOutputs,
} from './io.ts';
import { LadderEngine } from './ladder/engine.ts';
import { PISTON_LADDER_RUNGS } from './ladder/programDef.ts';
import type { LadderEvaluationSnapshot } from './ladder/types.ts';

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
 * Scan-based IEC 61131-3 PLC runtime driven exclusively by LadderEngine.
 * Executes a deterministic 10 ms scan cycle:
 *   1. Read input image
 *   2. Solve ladder rungs top-to-bottom
 *   3. Write output image
 */
export class PlcRuntime {
  public static readonly SCAN_MS = 10;
  public static readonly WATCHDOG_PT_MS = 8000;

  private readonly ladder = new LadderEngine(PISTON_LADDER_RUNGS);

  private inputImage: PlcInputs = createDefaultInputs();
  private outputImage: PlcOutputs = createDefaultOutputs();

  public iStep: PlcStep = 0;
  public mode: PlcMode = 'AUTO';
  public xFault = false;
  public xStopLatched = false;
  public xPartOK = false;

  private prevWatchdogStep: PlcStep = 0;
  private prevStepAtScanEnd: PlcStep = 0;
  private prevFault = false;
  private prevEStopOk = true;
  private prevResetPressed = false;
  private prevTotalCounts = 0;

  private simTimeMs = 0;
  private scanCount = 0;
  private cycleStartMs = 0;
  private lastCycleTimeMs = 0;
  private totalCycleTimeMs = 0;
  private totalCycles = 0;

  private alarmSeq = 0;
  private alarms: AlarmEntry[] = [];

  public setMode(mode: PlcMode): void {
    this.mode = mode;
    this.ladder.getMemory().M_AutoMode = mode === 'AUTO';
  }

  public getInputs(): Readonly<PlcInputs> {
    return this.inputImage;
  }

  public getOutputs(): Readonly<PlcOutputs> {
    return this.outputImage;
  }

  public getLadderEngine(): LadderEngine {
    return this.ladder;
  }

  public getLadderSnapshot(): LadderEvaluationSnapshot {
    return this.ladder.getSnapshot();
  }

  public resetCounters(): void {
    this.ladder.resetCounters();
    this.prevTotalCounts = 0;
    this.lastCycleTimeMs = 0;
    this.totalCycleTimeMs = 0;
    this.totalCycles = 0;
  }

  /**
   * Executes a single 10 ms PLC scan cycle using the LadderEngine.
   */
  public scan(externalInputs: Readonly<PlcInputs>): Readonly<PlcOutputs> {
    const dt = PlcRuntime.SCAN_MS;
    this.simTimeMs += dt;
    this.scanCount += 1;

    this.inputImage = { ...externalInputs };
    const mem = this.ladder.getMemory();
    mem.M_AutoMode = this.mode === 'AUTO';

    // Track whether the active step changed since the previous scan (for 8 s watchdog reset)
    const stepAtScanStart = this.resolveActiveStep();
    mem.M_StepChanged = stepAtScanStart !== this.prevWatchdogStep;
    this.prevWatchdogStep = stepAtScanStart;

    // Solve all ladder rungs top-to-bottom
    this.outputImage = this.ladder.scan(this.inputImage, dt);

    // Sync public diagnostic properties from ladder memory
    this.iStep = this.resolveActiveStep();
    this.xFault = mem.M_Fault;
    this.xStopLatched = mem.M_StopReq;
    this.xPartOK = mem.M_PartOK;

    // Track cycle start when entering Step 10 from Idle or repeating from Step 90
    if (this.iStep === 10 && (this.prevStepAtScanEnd === 0 || this.prevStepAtScanEnd === 90)) {
      this.cycleStartMs = this.simTimeMs;
    }
    this.prevStepAtScanEnd = this.iStep;

    // Record cycle completion time when CTU counter increments
    const okCount = this.ladder.getCounter('C_OK')?.cv ?? 0;
    const ngCount = this.ladder.getCounter('C_NG')?.cv ?? 0;
    const totalCounts = okCount + ngCount;
    if (totalCounts > this.prevTotalCounts) {
      const cycleMs = Math.max(dt, this.simTimeMs - this.cycleStartMs);
      this.lastCycleTimeMs = cycleMs;
      this.totalCycleTimeMs += cycleMs;
      this.totalCycles += 1;
    }
    this.prevTotalCounts = totalCounts;

    // Alarm logging derived from ladder fault transitions
    if (!this.inputImage.I_EStop && this.prevEStopOk) {
      this.raiseAlarm('Emergency Stop activated (I_EStop open)');
    }
    this.prevEStopOk = this.inputImage.I_EStop;

    const resetRising = this.inputImage.I_Reset && !this.prevResetPressed;
    this.prevResetPressed = this.inputImage.I_Reset;
    if (resetRising && !this.inputImage.I_EStop) {
      this.raiseAlarm('Reset refused: release E-Stop first');
    }

    const wdQ = this.ladder.getTimer('T_Watchdog')?.Q ?? false;
    if (this.xFault && !this.prevFault && wdQ && this.inputImage.I_EStop) {
      const meta = STEP_METADATA[stepAtScanStart];
      this.raiseAlarm(`Watchdog timeout (8.0 s) at Step ${meta.step} (${meta.name})`);
    }

    if (!this.xFault && this.prevFault) {
      this.clearActiveAlarms();
      this.ladder.resetTimer('T_Feed');
      this.ladder.resetTimer('T_RingHold');
      this.ladder.resetTimer('T_PinHold');
      this.ladder.resetTimer('T_Inspect');
      this.ladder.resetTimer('T_NgPulse');
      this.ladder.resetTimer('T_NgBeep');
      this.ladder.resetTimer('T_Watchdog');
    }
    this.prevFault = this.xFault;

    return this.outputImage;
  }

  public getDiagnostics(): PlcDiagnostics {
    const meta = STEP_METADATA[this.iStep];
    const okCount = this.ladder.getCounter('C_OK')?.cv ?? 0;
    const ngCount = this.ladder.getCounter('C_NG')?.cv ?? 0;
    const wd = this.ladder.getTimer('T_Watchdog');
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
      okCount,
      ngCount,
      lastCycleTimeMs: this.lastCycleTimeMs,
      avgCycleTimeMs: avg,
      totalCycles: this.totalCycles,
      throughputPerHour: throughput,
      watchdogEtMs: wd?.etMs ?? 0,
      watchdogPtMs: wd?.ptMs ?? PlcRuntime.WATCHDOG_PT_MS,
      scanCount: this.scanCount,
      simTimeMs: this.simTimeMs,
      alarms: this.alarms,
    };
  }

  private resolveActiveStep(): PlcStep {
    const m = this.ladder.getMemory();
    if (m.M_S90) return 90;
    if (m.M_S80) return 80;
    if (m.M_S70) return 70;
    if (m.M_S60) return 60;
    if (m.M_S50) return 50;
    if (m.M_S40) return 40;
    if (m.M_S30) return 30;
    if (m.M_S20) return 20;
    if (m.M_S10) return 10;
    return 0;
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

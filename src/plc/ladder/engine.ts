import { createDefaultInputs, createDefaultOutputs, type PlcInputs, type PlcOutputs } from '../io.ts';
import type {
  ContactNode,
  CounterState,
  LadderEvaluationSnapshot,
  LadderMemory,
  LadderNode,
  LadderRung,
  OutputElement,
  TimerState,
} from './types.ts';

export function createInitialMemory(): LadderMemory {
  return {
    M_S0: true,
    M_S10: false,
    M_S20: false,
    M_S30: false,
    M_S40: false,
    M_S50: false,
    M_S60: false,
    M_S70: false,
    M_S80: false,
    M_S90: false,
    M_Run: false,
    M_AutoMode: true,
    M_StopReq: false,
    M_Fault: false,
    M_StepChanged: false,
    M_RingDone: false,
    M_PinDone: false,
    M_PartOK: false,
    M_RejectActive: false,
    M_S90_Counted: false,
  };
}

/**
 * Deterministic PLC Ladder Scan Solver.
 * On each 10 ms scan:
 *   1. Reads external inputs into the input image
 *   2. Solves rungs top-to-bottom (updating M_ bits, timers, counters, and outputs)
 *   3. Returns the output image + live power-flow snapshot for rendering
 */
export class LadderEngine {
  private readonly rungs: ReadonlyArray<LadderRung>;
  private inputs: PlcInputs = createDefaultInputs();
  private outputs: PlcOutputs = createDefaultOutputs();
  private memory: LadderMemory = createInitialMemory();

  private readonly timers = new Map<string, TimerState>();
  private readonly counters = new Map<string, CounterState>();
  private readonly contactPrevState = new Map<string, boolean>();

  private readonly incomingNodes = new Map<string, boolean>();
  private readonly energizedNodes = new Map<string, boolean>();
  private readonly rungOutputs = new Map<number, boolean>();

  constructor(rungs: ReadonlyArray<LadderRung>) {
    this.rungs = rungs;
    this.initBlocks();
  }

  private initBlocks(): void {
    for (const rung of this.rungs) {
      if (rung.output.kind === 'TIMER') {
        this.timers.set(rung.output.name, {
          timerType: rung.output.timerType,
          ptMs: rung.output.ptMs,
          etMs: 0,
          Q: false,
          prevIn: false,
          activePulse: false,
        });
      } else if (rung.output.kind === 'COUNTER') {
        this.counters.set(rung.output.name, {
          pv: rung.output.pv,
          cv: 0,
          Q: false,
          prevCu: false,
        });
      }
    }
  }

  public getRungs(): ReadonlyArray<LadderRung> {
    return this.rungs;
  }

  public getMemory(): LadderMemory {
    return this.memory;
  }

  public getInputs(): Readonly<PlcInputs> {
    return this.inputs;
  }

  public getOutputs(): Readonly<PlcOutputs> {
    return this.outputs;
  }

  public getTimer(name: string): Readonly<TimerState> | undefined {
    return this.timers.get(name);
  }

  public getCounter(name: string): Readonly<CounterState> | undefined {
    return this.counters.get(name);
  }

  public resetCounters(): void {
    for (const c of this.counters.values()) {
      c.cv = 0;
      c.Q = false;
      c.prevCu = false;
    }
  }

  public resetTimer(name: string): void {
    const t = this.timers.get(name);
    if (!t) return;
    t.etMs = 0;
    t.Q = false;
    t.prevIn = false;
    t.activePulse = false;
  }

  public readBit(operand: string): boolean {
    if (operand in this.inputs) {
      return this.inputs[operand as keyof PlcInputs];
    }
    if (operand in this.outputs) {
      return this.outputs[operand as keyof PlcOutputs];
    }
    if (operand in this.memory) {
      return this.memory[operand as keyof LadderMemory];
    }
    if (operand.endsWith('.Q')) {
      const base = operand.slice(0, -2);
      const t = this.timers.get(base);
      if (t) return t.Q;
      const c = this.counters.get(base);
      if (c) return c.Q;
    }
    return false;
  }

  public writeBit(target: string, value: boolean): void {
    if (target in this.outputs) {
      this.outputs[target as keyof PlcOutputs] = value;
      return;
    }
    if (target in this.memory) {
      this.memory[target as keyof LadderMemory] = value;
    }
  }

  /**
   * Executes one full scan:
   *   1. Read input image
   *   2. Solve every rung top-to-bottom
   *   3. Write output image
   */
  public scan(externalInputs: Readonly<PlcInputs>, deltaMs: number): Readonly<PlcOutputs> {
    // 1. Read input image
    this.inputs = { ...externalInputs };

    // Clear energized map for this scan (outputs are written explicitly by coil rungs)
    for (const rung of this.rungs) {
      const rungPower = this.evalNode(rung.network, true);
      const outEnergized = this.execOutput(rung.output, rungPower, deltaMs);
      this.rungOutputs.set(rung.number, outEnergized);
    }

    // 3. Output image is now populated in this.outputs
    return { ...this.outputs };
  }

  private evalNode(node: LadderNode, incomingPower: boolean): boolean {
    this.incomingNodes.set(node.id, incomingPower);

    if (node.kind === 'CONTACT') {
      const passed = this.evalContact(node, incomingPower);
      this.energizedNodes.set(node.id, passed);
      return passed;
    }

    if (node.kind === 'SERIES') {
      let power = incomingPower;
      for (const child of node.nodes) {
        power = this.evalNode(child, power);
      }
      this.energizedNodes.set(node.id, power);
      return power;
    }

    // PARALLEL (OR): evaluate every branch so live contact states are recorded
    let anyPassed = false;
    for (const branch of node.branches) {
      const branchPower = this.evalNode(branch, incomingPower);
      if (branchPower) {
        anyPassed = true;
      }
    }
    this.energizedNodes.set(node.id, anyPassed);
    return anyPassed;
  }

  private evalContact(contact: ContactNode, incomingPower: boolean): boolean {
    const raw = this.readBit(contact.operand);
    let conducting = false;

    if (contact.contactType === 'NO') {
      conducting = raw;
    } else if (contact.contactType === 'NC') {
      conducting = !raw;
    } else {
      // Rising-edge contact -|P|-
      const prev = this.contactPrevState.get(contact.id) ?? false;
      conducting = raw && !prev;
      this.contactPrevState.set(contact.id, raw);
    }

    return incomingPower && conducting;
  }

  private execOutput(output: OutputElement, power: boolean, deltaMs: number): boolean {
    switch (output.kind) {
      case 'COIL':
        this.writeBit(output.target, power);
        return power;

      case 'SET':
        if (power) {
          this.writeBit(output.target, true);
        }
        return this.readBit(output.target);

      case 'RESET':
        if (power) {
          this.writeBit(output.target, false);
        }
        return power;

      case 'TIMER': {
        const t = this.timers.get(output.name)!;
        if (output.timerType === 'TON') {
          if (!power) {
            t.etMs = 0;
            t.Q = false;
          } else {
            if (t.etMs < t.ptMs) {
              t.etMs = Math.min(t.ptMs, t.etMs + deltaMs);
            }
            t.Q = t.etMs >= t.ptMs;
          }
          t.prevIn = power;
        } else {
          // IEC 61131-3 TP (Pulse timer)
          const rising = power && !t.prevIn;
          if (rising && !t.activePulse) {
            t.activePulse = true;
            t.etMs = 0;
            t.Q = true;
          } else if (t.activePulse) {
            t.etMs = Math.min(t.ptMs, t.etMs + deltaMs);
            if (t.etMs >= t.ptMs) {
              t.Q = false;
              if (!power) {
                t.activePulse = false;
                t.etMs = 0;
              }
            } else {
              t.Q = true;
            }
          } else {
            t.etMs = 0;
            t.Q = false;
          }
          t.prevIn = power;
        }
        return t.Q;
      }

      case 'COUNTER': {
        const c = this.counters.get(output.name)!;
        if (power && !c.prevCu) {
          c.cv += 1;
        }
        c.prevCu = power;
        c.Q = c.cv >= c.pv;
        return power;
      }
    }
  }

  public getSnapshot(): LadderEvaluationSnapshot {
    const bits: Record<string, boolean> = {};
    for (const k of Object.keys(this.inputs)) {
      bits[k] = this.inputs[k as keyof PlcInputs];
    }
    for (const k of Object.keys(this.outputs)) {
      bits[k] = this.outputs[k as keyof PlcOutputs];
    }
    for (const k of Object.keys(this.memory)) {
      bits[k] = this.memory[k as keyof LadderMemory];
    }
    const timersObj: Record<string, Readonly<TimerState>> = {};
    for (const [k, v] of this.timers) {
      timersObj[k] = { ...v };
      bits[`${k}.Q`] = v.Q;
    }
    const countersObj: Record<string, Readonly<CounterState>> = {};
    for (const [k, v] of this.counters) {
      countersObj[k] = { ...v };
      bits[`${k}.Q`] = v.Q;
    }

    return {
      incomingNodes: new Map(this.incomingNodes),
      energizedNodes: new Map(this.energizedNodes),
      rungOutputs: new Map(this.rungOutputs),
      bits,
      timers: timersObj,
      counters: countersObj,
    };
  }
}

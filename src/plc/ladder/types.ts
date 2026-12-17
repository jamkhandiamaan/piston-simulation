import type { PlcInputs, PlcOutputs } from '../io.ts';
import type { PlcStep } from '../program.ts';

export type ContactKind = 'NO' | 'NC' | 'P';

export type TimerKind = 'TON' | 'TP';

export interface ContactNode {
  kind: 'CONTACT';
  id: string;
  contactType: ContactKind;
  operand: string;
  label?: string;
}

export interface SeriesNode {
  kind: 'SERIES';
  id: string;
  nodes: LadderNode[];
}

export interface ParallelNode {
  kind: 'PARALLEL';
  id: string;
  branches: LadderNode[];
}

export type LadderNode = ContactNode | SeriesNode | ParallelNode;

export type OutputElement =
  | { kind: 'COIL'; id: string; target: string }
  | { kind: 'SET'; id: string; target: string }
  | { kind: 'RESET'; id: string; target: string }
  | { kind: 'TIMER'; id: string; timerType: TimerKind; name: string; ptMs: number }
  | { kind: 'COUNTER'; id: string; name: string; pv: number };

export interface LadderRung {
  number: number;
  comment: string;
  stepOwner?: PlcStep;
  network: LadderNode;
  output: OutputElement;
}

export interface TimerState {
  timerType: TimerKind;
  ptMs: number;
  etMs: number;
  Q: boolean;
  prevIn: boolean;
  activePulse: boolean;
}

export interface CounterState {
  pv: number;
  cv: number;
  Q: boolean;
  prevCu: boolean;
}

export interface LadderMemory {
  // Step bits
  M_S0: boolean;
  M_S10: boolean;
  M_S20: boolean;
  M_S30: boolean;
  M_S40: boolean;
  M_S50: boolean;
  M_S60: boolean;
  M_S70: boolean;
  M_S80: boolean;
  M_S90: boolean;

  // Control & sequence latches
  M_Run: boolean;
  M_AutoMode: boolean;
  M_StopReq: boolean;
  M_Fault: boolean;
  M_StepChanged: boolean;
  M_RingDone: boolean;
  M_PinDone: boolean;
  M_PartOK: boolean;
  M_RejectActive: boolean;
  M_S90_Counted: boolean;
}

export interface LadderEvaluationSnapshot {
  /** Node id -> incoming power state during the last scan */
  incomingNodes: ReadonlyMap<string, boolean>;
  /** Node / wire id -> outgoing energized state during the last scan */
  energizedNodes: ReadonlyMap<string, boolean>;
  /** Rung number -> output energized state during the last scan */
  rungOutputs: ReadonlyMap<number, boolean>;
  /** Current boolean bit dictionary (I_*, Q_*, M_*, T_*.Q, C_*.Q) */
  bits: Readonly<Record<string, boolean>>;
  /** Live timer states */
  timers: Readonly<Record<string, Readonly<TimerState>>>;
  /** Live counter states */
  counters: Readonly<Record<string, Readonly<CounterState>>>;
}

export type PlcBitName = keyof PlcInputs | keyof PlcOutputs | keyof LadderMemory;

import type {
  ContactKind,
  ContactNode,
  LadderNode,
  LadderRung,
  ParallelNode,
  SeriesNode,
} from './types.ts';

let nodeUid = 0;
function uid(prefix: string): string {
  nodeUid += 1;
  return `${prefix}_${nodeUid}`;
}

function c(
  operand: string,
  contactType: ContactKind = 'NO',
  label?: string
): ContactNode {
  return {
    kind: 'CONTACT',
    id: uid('c'),
    contactType,
    operand,
    label,
  };
}

function series(...nodes: LadderNode[]): SeriesNode {
  return { kind: 'SERIES', id: uid('s'), nodes };
}

function parallel(...branches: LadderNode[]): ParallelNode {
  return { kind: 'PARALLEL', id: uid('p'), branches };
}

/**
 * Complete IEC 61131-3 Ladder Diagram for the TVS Apache RTR 160
 * Automated Piston Assembly & Inspection System.
 *
 * Executed strictly top-to-bottom every 10 ms scan by LadderEngine.
 */
export const PISTON_LADDER_RUNGS: ReadonlyArray<LadderRung> = [
  // =========================================================================
  // RUN LATCH & SAFETY / STOP SUPERVISION
  // =========================================================================
  {
    number: 1,
    comment: 'Rung 1 - Run latch (Start/Seal-in with NC Stop & E-Stop)',
    stepOwner: 0,
    network: series(
      parallel(c('I_Start', 'NO'), c('M_Run', 'NO')),
      c('I_Stop', 'NO', 'I_Stop(NC)'),
      c('I_EStop', 'NO', 'I_EStop(NC)'),
      c('M_Fault', 'NC')
    ),
    output: { kind: 'COIL', id: uid('o'), target: 'M_Run' },
  },
  {
    number: 2,
    comment: 'Rung 2 - Latch Stop request if Stop pressed mid-cycle',
    network: series(c('I_Stop', 'NC', 'I_Stop(NC)'), c('M_S0', 'NC')),
    output: { kind: 'SET', id: uid('o'), target: 'M_StopReq' },
  },
  {
    number: 3,
    comment: 'Rung 3 - Clear Stop request when Idle and Stop released',
    stepOwner: 0,
    network: series(c('M_S0', 'NO'), c('I_Stop', 'NO', 'I_Stop(NC)')),
    output: { kind: 'RESET', id: uid('o'), target: 'M_StopReq' },
  },
  {
    number: 4,
    comment: 'Rung 4 - Step watchdog timer (8.0 s stuck-step monitor)',
    network: series(c('M_S0', 'NC'), c('M_StepChanged', 'NC'), c('M_Fault', 'NC')),
    output: { kind: 'TIMER', id: uid('o'), timerType: 'TON', name: 'T_Watchdog', ptMs: 8000 },
  },
  {
    number: 5,
    comment: 'Rung 5 - Fault latch on E-Stop open or Watchdog timeout',
    network: parallel(c('I_EStop', 'NC', 'I_EStop(NC)'), c('T_Watchdog.Q', 'NO')),
    output: { kind: 'SET', id: uid('o'), target: 'M_Fault' },
  },
  {
    number: 6,
    comment: 'Rung 6 - Fault Reset (rising edge I_Reset with E-Stop OK)',
    network: series(c('I_Reset', 'P'), c('I_EStop', 'NO', 'I_EStop(NC)')),
    output: { kind: 'RESET', id: uid('o'), target: 'M_Fault' },
  },
  {
    number: 7,
    comment: 'Rung 7 - Fault red lamp flash timer ON half-period (500 ms)',
    network: series(c('M_Fault', 'NO'), c('T_BlinkOff.Q', 'NC')),
    output: { kind: 'TIMER', id: uid('o'), timerType: 'TON', name: 'T_Blink', ptMs: 500 },
  },
  {
    number: 8,
    comment: 'Rung 8 - Fault red lamp flash timer OFF half-period (500 ms)',
    network: series(c('M_Fault', 'NO'), c('T_Blink.Q', 'NO')),
    output: { kind: 'TIMER', id: uid('o'), timerType: 'TON', name: 'T_BlinkOff', ptMs: 500 },
  },

  // =========================================================================
  // PROCESS TIMERS (Evaluated before step transitions)
  // =========================================================================
  {
    number: 9,
    comment: 'Rung 9 - Ring press hold timer (1.0 s dwell at bottom)',
    stepOwner: 40,
    network: series(c('M_S40', 'NO'), c('I_RingDown', 'NO'), c('M_RingDone', 'NC'), c('M_Fault', 'NC')),
    output: { kind: 'TIMER', id: uid('o'), timerType: 'TON', name: 'T_RingHold', ptMs: 1000 },
  },
  {
    number: 10,
    comment: 'Rung 10 - Latch Ring assembly dwell complete',
    stepOwner: 40,
    network: series(c('M_S40', 'NO'), c('T_RingHold.Q', 'NO')),
    output: { kind: 'SET', id: uid('o'), target: 'M_RingDone' },
  },
  {
    number: 11,
    comment: 'Rung 11 - Pin insertion hold timer (0.8 s dwell forward)',
    stepOwner: 50,
    network: series(c('M_S50', 'NO'), c('I_PinFwd', 'NO'), c('M_PinDone', 'NC'), c('M_Fault', 'NC')),
    output: { kind: 'TIMER', id: uid('o'), timerType: 'TON', name: 'T_PinHold', ptMs: 800 },
  },
  {
    number: 12,
    comment: 'Rung 12 - Latch Pin insertion dwell complete',
    stepOwner: 50,
    network: series(c('M_S50', 'NO'), c('T_PinHold.Q', 'NO')),
    output: { kind: 'SET', id: uid('o'), target: 'M_PinDone' },
  },
  {
    number: 13,
    comment: 'Rung 13 - Inspection dwell timer (1.2 s camera & sensor read)',
    stepOwner: 70,
    network: series(c('M_S70', 'NO'), c('M_Fault', 'NC')),
    output: { kind: 'TIMER', id: uid('o'), timerType: 'TON', name: 'T_Inspect', ptMs: 1200 },
  },
  {
    number: 14,
    comment: 'Rung 14 - Latch Part OK when Ring & Pin present at inspection',
    stepOwner: 70,
    network: series(c('M_S70', 'NO'), c('T_Inspect.Q', 'NO'), c('I_RingPresent', 'NO'), c('I_PinPresent', 'NO')),
    output: { kind: 'SET', id: uid('o'), target: 'M_PartOK' },
  },
  {
    number: 15,
    comment: 'Rung 15 - Clear Part OK if Ring or Pin missing at inspection',
    stepOwner: 70,
    network: series(
      c('M_S70', 'NO'),
      c('T_Inspect.Q', 'NO'),
      parallel(c('I_RingPresent', 'NC'), c('I_PinPresent', 'NC'))
    ),
    output: { kind: 'RESET', id: uid('o'), target: 'M_PartOK' },
  },

  // =========================================================================
  // STEP SEQUENCE (SET/RESET style, reverse-safe so 1 transition per scan)
  // =========================================================================
  {
    number: 16,
    comment: 'Rung 16 - Count & Repeat: Auto mode loops back to Step 10 (Feeding)',
    stepOwner: 90,
    network: series(
      c('M_S90', 'NO'),
      c('M_S90_Counted', 'NO'),
      c('M_AutoMode', 'NO'),
      c('M_StopReq', 'NC'),
      c('I_Stop', 'NO', 'I_Stop(NC)'),
      c('M_Fault', 'NC')
    ),
    output: { kind: 'SET', id: uid('o'), target: 'M_S10' },
  },
  {
    number: 17,
    comment: 'Rung 17 - Count & Repeat: Single cycle or Stop returns to Idle (Step 0)',
    stepOwner: 90,
    network: series(
      c('M_S90', 'NO'),
      c('M_S90_Counted', 'NO'),
      parallel(c('M_AutoMode', 'NC'), c('M_StopReq', 'NO'), c('I_Stop', 'NC', 'I_Stop(NC)')),
      c('M_Fault', 'NC')
    ),
    output: { kind: 'SET', id: uid('o'), target: 'M_S0' },
  },
  {
    number: 18,
    comment: 'Rung 18 - Reset Step 90 once cycle transition completes',
    stepOwner: 90,
    network: series(c('M_S90', 'NO'), c('M_S90_Counted', 'NO')),
    output: { kind: 'RESET', id: uid('o'), target: 'M_S90' },
  },
  {
    number: 19,
    comment: 'Rung 19 - Step 90 Count: Enter when piston reaches OK or NG bin',
    stepOwner: 80,
    network: series(c('M_S80', 'NO'), c('I_PartInBin', 'NO'), c('M_Fault', 'NC')),
    output: { kind: 'SET', id: uid('o'), target: 'M_S90' },
  },
  {
    number: 20,
    comment: 'Rung 20 - Reset Step 80 on Step 90',
    stepOwner: 90,
    network: c('M_S90', 'NO'),
    output: { kind: 'RESET', id: uid('o'), target: 'M_S80' },
  },
  {
    number: 21,
    comment: 'Rung 21 - Step 80 OK/NG Sorting: Enter when inspection completes',
    stepOwner: 70,
    network: series(c('M_S70', 'NO'), c('T_Inspect.Q', 'NO'), c('M_Fault', 'NC')),
    output: { kind: 'SET', id: uid('o'), target: 'M_S80' },
  },
  {
    number: 22,
    comment: 'Rung 22 - Reset Step 70 on Step 80',
    stepOwner: 80,
    network: c('M_S80', 'NO'),
    output: { kind: 'RESET', id: uid('o'), target: 'M_S70' },
  },
  {
    number: 23,
    comment: 'Rung 23 - Step 70 Inspection: Enter when clamp open & at inspection',
    stepOwner: 60,
    network: series(c('M_S60', 'NO'), c('I_ClampOpen', 'NO'), c('I_AtInspect', 'NO'), c('M_Fault', 'NC')),
    output: { kind: 'SET', id: uid('o'), target: 'M_S70' },
  },
  {
    number: 24,
    comment: 'Rung 24 - Reset Step 60 on Step 70',
    stepOwner: 70,
    network: c('M_S70', 'NO'),
    output: { kind: 'RESET', id: uid('o'), target: 'M_S60' },
  },
  {
    number: 25,
    comment: 'Rung 25 - Step 60 Release: Enter when pin insertion done & cylinder back',
    stepOwner: 50,
    network: series(c('M_S50', 'NO'), c('M_PinDone', 'NO'), c('I_PinBack', 'NO'), c('M_Fault', 'NC')),
    output: { kind: 'SET', id: uid('o'), target: 'M_S60' },
  },
  {
    number: 26,
    comment: 'Rung 26 - Reset Step 50 on Step 60',
    stepOwner: 60,
    network: c('M_S60', 'NO'),
    output: { kind: 'RESET', id: uid('o'), target: 'M_S50' },
  },
  {
    number: 27,
    comment: 'Rung 27 - Step 50 Pin Insertion: Enter when ring press done & press up',
    stepOwner: 40,
    network: series(c('M_S40', 'NO'), c('M_RingDone', 'NO'), c('I_RingUp', 'NO'), c('M_Fault', 'NC')),
    output: { kind: 'SET', id: uid('o'), target: 'M_S50' },
  },
  {
    number: 28,
    comment: 'Rung 28 - Reset Step 40 on Step 50',
    stepOwner: 50,
    network: c('M_S50', 'NO'),
    output: { kind: 'RESET', id: uid('o'), target: 'M_S40' },
  },
  {
    number: 29,
    comment: 'Rung 29 - Step 40 Ring Assembly: Enter when clamp closed',
    stepOwner: 30,
    network: series(c('M_S30', 'NO'), c('I_ClampClosed', 'NO'), c('M_Fault', 'NC')),
    output: { kind: 'SET', id: uid('o'), target: 'M_S40' },
  },
  {
    number: 30,
    comment: 'Rung 30 - Reset Step 30 on Step 40',
    stepOwner: 40,
    network: c('M_S40', 'NO'),
    output: { kind: 'RESET', id: uid('o'), target: 'M_S30' },
  },
  {
    number: 31,
    comment: 'Rung 31 - Step 30 Clamping: Enter when piston reaches stopper',
    stepOwner: 20,
    network: series(c('M_S20', 'NO'), c('I_AtStopper', 'NO'), c('M_Fault', 'NC')),
    output: { kind: 'SET', id: uid('o'), target: 'M_S30' },
  },
  {
    number: 32,
    comment: 'Rung 32 - Reset Step 20 on Step 30',
    stepOwner: 30,
    network: c('M_S30', 'NO'),
    output: { kind: 'RESET', id: uid('o'), target: 'M_S20' },
  },
  {
    number: 33,
    comment: 'Rung 33 - Step 20 Positioning: Enter when photoelectric beam detects part',
    stepOwner: 10,
    network: series(c('M_S10', 'NO'), c('I_PartDetect', 'NO'), c('M_Fault', 'NC')),
    output: { kind: 'SET', id: uid('o'), target: 'M_S20' },
  },
  {
    number: 34,
    comment: 'Rung 34 - Reset Step 10 on Step 20',
    stepOwner: 20,
    network: c('M_S20', 'NO'),
    output: { kind: 'RESET', id: uid('o'), target: 'M_S10' },
  },
  {
    number: 35,
    comment: 'Rung 35 - Step 10 Feeding: Start rising edge from Idle (Step 0)',
    stepOwner: 0,
    network: series(c('M_S0', 'NO'), c('I_Start', 'P'), c('M_Run', 'NO'), c('M_Fault', 'NC')),
    output: { kind: 'SET', id: uid('o'), target: 'M_S10' },
  },
  {
    number: 36,
    comment: 'Rung 36 - Reset Step 0 when Step 10 starts',
    stepOwner: 10,
    network: c('M_S10', 'NO'),
    output: { kind: 'RESET', id: uid('o'), target: 'M_S0' },
  },

  // Latch cleanups & E-Stop/Reset step clear
  {
    number: 37,
    comment: 'Rung 37 - Clear Ring/Pin done latches outside assembly steps',
    network: c('M_S40', 'NC'),
    output: { kind: 'RESET', id: uid('o'), target: 'M_RingDone' },
  },
  {
    number: 38,
    comment: 'Rung 38 - Clear Pin done latch outside Step 50',
    network: c('M_S50', 'NC'),
    output: { kind: 'RESET', id: uid('o'), target: 'M_PinDone' },
  },
  {
    number: 39,
    comment: 'Rung 39 - Latch NG Reject trigger when NG part arrives at Reject',
    stepOwner: 80,
    network: series(c('M_S80', 'NO'), c('M_PartOK', 'NC'), c('I_AtReject', 'NO')),
    output: { kind: 'SET', id: uid('o'), target: 'M_RejectActive' },
  },
  {
    number: 40,
    comment: 'Rung 40 - Clear Reject trigger outside Step 80',
    network: c('M_S80', 'NC'),
    output: { kind: 'RESET', id: uid('o'), target: 'M_RejectActive' },
  },
  {
    number: 41,
    comment: 'Rung 41 - Feeder release pulse timer (TP 300 ms)',
    stepOwner: 10,
    network: series(c('M_S10', 'NO'), c('M_Fault', 'NC')),
    output: { kind: 'TIMER', id: uid('o'), timerType: 'TP', name: 'T_Feed', ptMs: 300 },
  },
  {
    number: 42,
    comment: 'Rung 42 - NG reject red lamp pulse timer (550 ms)',
    stepOwner: 80,
    network: series(c('M_S80', 'NO'), c('M_RejectActive', 'NO'), c('M_Fault', 'NC')),
    output: { kind: 'TIMER', id: uid('o'), timerType: 'TON', name: 'T_NgPulse', ptMs: 550 },
  },
  {
    number: 43,
    comment: 'Rung 43 - NG reject short buzzer timer (250 ms)',
    stepOwner: 80,
    network: series(c('M_S80', 'NO'), c('M_RejectActive', 'NO'), c('M_Fault', 'NC')),
    output: { kind: 'TIMER', id: uid('o'), timerType: 'TON', name: 'T_NgBeep', ptMs: 250 },
  },

  // =========================================================================
  // PRODUCTION COUNTERS (CTU in Step 90)
  // =========================================================================
  {
    number: 44,
    comment: 'Rung 44 - Count approved OK parts (CTU C_OK)',
    stepOwner: 90,
    network: series(c('M_S90', 'NO'), c('M_S90_Counted', 'NC'), c('M_PartOK', 'NO')),
    output: { kind: 'COUNTER', id: uid('o'), name: 'C_OK', pv: 999999 },
  },
  {
    number: 45,
    comment: 'Rung 45 - Count rejected NG parts (CTU C_NG)',
    stepOwner: 90,
    network: series(c('M_S90', 'NO'), c('M_S90_Counted', 'NC'), c('M_PartOK', 'NC')),
    output: { kind: 'COUNTER', id: uid('o'), name: 'C_NG', pv: 999999 },
  },
  {
    number: 46,
    comment: 'Rung 46 - Mark Step 90 counted for single-scan CTU pulse',
    stepOwner: 90,
    network: c('M_S90', 'NO'),
    output: { kind: 'SET', id: uid('o'), target: 'M_S90_Counted' },
  },
  {
    number: 47,
    comment: 'Rung 47 - Reset Step 90 counted flag outside Step 90',
    network: c('M_S90', 'NC'),
    output: { kind: 'RESET', id: uid('o'), target: 'M_S90_Counted' },
  },

  // =========================================================================
  // E-STOP / FAULT RESET STEP RECOVERY (Return sequence to Step 0)
  // =========================================================================
  {
    number: 48,
    comment: 'Rung 48 - Force Idle bit M_S0 on E-Stop or Fault Reset',
    network: parallel(c('I_EStop', 'NC', 'I_EStop(NC)'), series(c('I_Reset', 'P'), c('I_EStop', 'NO', 'I_EStop(NC)'))),
    output: { kind: 'SET', id: uid('o'), target: 'M_S0' },
  },
  {
    number: 49,
    comment: 'Rung 49 - Clear active steps S10..S90 on E-Stop or Fault Reset',
    network: parallel(c('I_EStop', 'NC', 'I_EStop(NC)'), series(c('I_Reset', 'P'), c('I_EStop', 'NO', 'I_EStop(NC)'))),
    output: { kind: 'RESET', id: uid('o'), target: 'M_S10' },
  },
  {
    number: 50,
    comment: 'Rung 50 - Clear S20 on E-Stop or Reset',
    network: parallel(c('I_EStop', 'NC', 'I_EStop(NC)'), c('M_S0', 'NO')),
    output: { kind: 'RESET', id: uid('o'), target: 'M_S20' },
  },
  {
    number: 51,
    comment: 'Rung 51 - Clear S30 on E-Stop or Reset',
    network: parallel(c('I_EStop', 'NC', 'I_EStop(NC)'), c('M_S0', 'NO')),
    output: { kind: 'RESET', id: uid('o'), target: 'M_S30' },
  },
  {
    number: 52,
    comment: 'Rung 52 - Clear S40 on E-Stop or Reset',
    network: parallel(c('I_EStop', 'NC', 'I_EStop(NC)'), c('M_S0', 'NO')),
    output: { kind: 'RESET', id: uid('o'), target: 'M_S40' },
  },
  {
    number: 53,
    comment: 'Rung 53 - Clear S50 on E-Stop or Reset',
    network: parallel(c('I_EStop', 'NC', 'I_EStop(NC)'), c('M_S0', 'NO')),
    output: { kind: 'RESET', id: uid('o'), target: 'M_S50' },
  },
  {
    number: 54,
    comment: 'Rung 54 - Clear S60 on E-Stop or Reset',
    network: parallel(c('I_EStop', 'NC', 'I_EStop(NC)'), c('M_S0', 'NO')),
    output: { kind: 'RESET', id: uid('o'), target: 'M_S60' },
  },
  {
    number: 55,
    comment: 'Rung 55 - Clear S70 on E-Stop or Reset',
    network: parallel(c('I_EStop', 'NC', 'I_EStop(NC)'), c('M_S0', 'NO')),
    output: { kind: 'RESET', id: uid('o'), target: 'M_S70' },
  },
  {
    number: 56,
    comment: 'Rung 56 - Clear S80 on E-Stop or Reset',
    network: parallel(c('I_EStop', 'NC', 'I_EStop(NC)'), c('M_S0', 'NO')),
    output: { kind: 'RESET', id: uid('o'), target: 'M_S80' },
  },
  {
    number: 57,
    comment: 'Rung 57 - Clear S90 on E-Stop or Reset',
    network: parallel(c('I_EStop', 'NC', 'I_EStop(NC)'), c('M_S0', 'NO')),
    output: { kind: 'RESET', id: uid('o'), target: 'M_S90' },
  },

  // =========================================================================
  // OUTPUT COILS (%QX0.0 - %QX1.3)
  // =========================================================================
  {
    number: 58,
    comment: 'Rung 58 - Output Q_Feeder (%QX0.0): Bowl feeder 300 ms release',
    stepOwner: 10,
    network: series(c('M_S10', 'NO'), c('T_Feed.Q', 'NO'), c('M_Fault', 'NC')),
    output: { kind: 'COIL', id: uid('o'), target: 'Q_Feeder' },
  },
  {
    number: 59,
    comment: 'Rung 59 - Output Q_Conveyor (%QX0.1): Belt gear motor',
    network: series(
      parallel(
        c('M_S10', 'NO'),
        series(c('M_S20', 'NO'), c('I_AtStopper', 'NC')),
        c('M_S60', 'NO'),
        series(c('M_S80', 'NO'), c('M_PartOK', 'NO')),
        series(c('M_S80', 'NO'), c('M_PartOK', 'NC'), c('M_RejectActive', 'NC'))
      ),
      c('M_Fault', 'NC')
    ),
    output: { kind: 'COIL', id: uid('o'), target: 'Q_Conveyor' },
  },
  {
    number: 60,
    comment: 'Rung 60 - Output Q_Stopper (%QX0.2): Pneumatic stopper down',
    network: series(
      parallel(c('M_S20', 'NO'), c('M_S30', 'NO'), c('M_S40', 'NO'), c('M_S50', 'NO')),
      c('M_Fault', 'NC')
    ),
    output: { kind: 'COIL', id: uid('o'), target: 'Q_Stopper' },
  },
  {
    number: 61,
    comment: 'Rung 61 - Output Q_Clamp (%QX0.3): Pneumatic clamp jaws closed',
    network: series(
      parallel(c('M_S30', 'NO'), c('M_S40', 'NO'), c('M_S50', 'NO')),
      c('M_Fault', 'NC')
    ),
    output: { kind: 'COIL', id: uid('o'), target: 'Q_Clamp' },
  },
  {
    number: 62,
    comment: 'Rung 62 - Output Q_RingPress (%QX0.4): Ring assembly cylinder down',
    stepOwner: 40,
    network: series(c('M_S40', 'NO'), c('M_RingDone', 'NC'), c('T_RingHold.Q', 'NC'), c('M_Fault', 'NC')),
    output: { kind: 'COIL', id: uid('o'), target: 'Q_RingPress' },
  },
  {
    number: 63,
    comment: 'Rung 63 - Output Q_PinInsert (%QX0.5): Pin insertion cylinder forward',
    stepOwner: 50,
    network: series(c('M_S50', 'NO'), c('M_PinDone', 'NC'), c('T_PinHold.Q', 'NC'), c('M_Fault', 'NC')),
    output: { kind: 'COIL', id: uid('o'), target: 'Q_PinInsert' },
  },
  {
    number: 64,
    comment: 'Rung 64 - Output Q_InspectTrig (%QX0.6): Inspection camera & light',
    stepOwner: 70,
    network: series(c('M_S70', 'NO'), c('M_Fault', 'NC')),
    output: { kind: 'COIL', id: uid('o'), target: 'Q_InspectTrig' },
  },
  {
    number: 65,
    comment: 'Rung 65 - Output Q_Reject (%QX0.7): Reject cylinder extend',
    stepOwner: 80,
    network: series(c('M_S80', 'NO'), c('M_PartOK', 'NC'), c('M_RejectActive', 'NO'), c('M_Fault', 'NC')),
    output: { kind: 'COIL', id: uid('o'), target: 'Q_Reject' },
  },
  {
    number: 66,
    comment: 'Rung 66 - Output Q_LampGreen (%QX1.0): Tower green (running / OK)',
    network: series(c('M_S0', 'NC'), c('M_Fault', 'NC')),
    output: { kind: 'COIL', id: uid('o'), target: 'Q_LampGreen' },
  },
  {
    number: 67,
    comment: 'Rung 67 - Output Q_LampAmber (%QX1.1): Tower amber (idle / stopped)',
    stepOwner: 0,
    network: series(c('M_S0', 'NO'), c('M_Fault', 'NC')),
    output: { kind: 'COIL', id: uid('o'), target: 'Q_LampAmber' },
  },
  {
    number: 68,
    comment: 'Rung 68 - Output Q_LampRed (%QX1.2): Tower red (fault flash / NG)',
    network: parallel(
      series(c('M_Fault', 'NO'), c('T_Blink.Q', 'NC')),
      series(c('M_S80', 'NO'), c('M_RejectActive', 'NO'), c('T_NgPulse.Q', 'NC'))
    ),
    output: { kind: 'COIL', id: uid('o'), target: 'Q_LampRed' },
  },
  {
    number: 69,
    comment: 'Rung 69 - Output Q_Buzzer (%QX1.3): Fault & short NG alarm buzzer',
    network: parallel(
      c('M_Fault', 'NO'),
      series(c('M_S80', 'NO'), c('M_RejectActive', 'NO'), c('T_NgBeep.Q', 'NC'))
    ),
    output: { kind: 'COIL', id: uid('o'), target: 'Q_Buzzer' },
  },
];

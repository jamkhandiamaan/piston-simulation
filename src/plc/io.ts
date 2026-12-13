export interface PlcInputs {
  /** %IX0.0 — Start push button (NO) */
  I_Start: boolean;
  /** %IX0.1 — Stop push button (NC logic: true = normal/released, false = pressed) */
  I_Stop: boolean;
  /** %IX0.2 — Emergency stop (NC logic: true = normal/released, false = E-Stop active) */
  I_EStop: boolean;
  /** %IX0.3 — Fault reset push button (NO) */
  I_Reset: boolean;
  /** %IX0.4 — Photoelectric piston detection */
  I_PartDetect: boolean;
  /** %IX0.5 — Piston at stopper (position sensor) */
  I_AtStopper: boolean;
  /** %IX0.6 — Clamp closed limit switch */
  I_ClampClosed: boolean;
  /** %IX0.7 — Clamp open limit switch */
  I_ClampOpen: boolean;
  /** %IX1.0 — Ring press at bottom limit switch */
  I_RingDown: boolean;
  /** %IX1.1 — Ring press at top limit switch */
  I_RingUp: boolean;
  /** %IX1.2 — Pin cylinder forward limit switch */
  I_PinFwd: boolean;
  /** %IX1.3 — Pin cylinder back limit switch */
  I_PinBack: boolean;
  /** %IX1.4 — Piston at inspection station */
  I_AtInspect: boolean;
  /** %IX1.5 — Ring presence sensor */
  I_RingPresent: boolean;
  /** %IX1.6 — Gudgeon pin presence sensor */
  I_PinPresent: boolean;
  /** %IX1.7 — Piston at reject station */
  I_AtReject: boolean;
  /** %IX2.0 — Reject cylinder extended limit switch */
  I_RejectFwd: boolean;
  /** %IX2.1 — Bin entry sensor */
  I_PartInBin: boolean;
}

export interface PlcOutputs {
  /** %QX0.0 — Bowl feeder release */
  Q_Feeder: boolean;
  /** %QX0.1 — Conveyor motor */
  Q_Conveyor: boolean;
  /** %QX0.2 — Stopper down */
  Q_Stopper: boolean;
  /** %QX0.3 — Clamp close */
  Q_Clamp: boolean;
  /** %QX0.4 — Ring assembly cylinder down */
  Q_RingPress: boolean;
  /** %QX0.5 — Pin insertion cylinder forward */
  Q_PinInsert: boolean;
  /** %QX0.6 — Camera trigger / inspection light */
  Q_InspectTrig: boolean;
  /** %QX0.7 — Reject cylinder extend */
  Q_Reject: boolean;
  /** %QX1.0 — Green lamp (running / OK) */
  Q_LampGreen: boolean;
  /** %QX1.1 — Amber lamp (idle / stopped) */
  Q_LampAmber: boolean;
  /** %QX1.2 — Red lamp (fault / NG) */
  Q_LampRed: boolean;
  /** %QX1.3 — Buzzer */
  Q_Buzzer: boolean;
}

export interface IoDescriptor<K extends string> {
  address: string;
  name: K;
  meaning: string;
  nc?: boolean;
}

export const INPUT_DESCRIPTORS: ReadonlyArray<IoDescriptor<keyof PlcInputs>> = [
  { address: '%IX0.0', name: 'I_Start', meaning: 'Start push button' },
  { address: '%IX0.1', name: 'I_Stop', meaning: 'Stop push button (NC)', nc: true },
  { address: '%IX0.2', name: 'I_EStop', meaning: 'Emergency stop (NC)', nc: true },
  { address: '%IX0.3', name: 'I_Reset', meaning: 'Fault reset' },
  { address: '%IX0.4', name: 'I_PartDetect', meaning: 'Photoelectric piston detection' },
  { address: '%IX0.5', name: 'I_AtStopper', meaning: 'Piston at stopper (position)' },
  { address: '%IX0.6', name: 'I_ClampClosed', meaning: 'Clamp closed' },
  { address: '%IX0.7', name: 'I_ClampOpen', meaning: 'Clamp open' },
  { address: '%IX1.0', name: 'I_RingDown', meaning: 'Ring press at bottom' },
  { address: '%IX1.1', name: 'I_RingUp', meaning: 'Ring press at top' },
  { address: '%IX1.2', name: 'I_PinFwd', meaning: 'Pin cylinder forward' },
  { address: '%IX1.3', name: 'I_PinBack', meaning: 'Pin cylinder back' },
  { address: '%IX1.4', name: 'I_AtInspect', meaning: 'Piston at inspection' },
  { address: '%IX1.5', name: 'I_RingPresent', meaning: 'Ring presence sensor' },
  { address: '%IX1.6', name: 'I_PinPresent', meaning: 'Gudgeon pin sensor' },
  { address: '%IX1.7', name: 'I_AtReject', meaning: 'Piston at reject station' },
  { address: '%IX2.0', name: 'I_RejectFwd', meaning: 'Reject cylinder extended' },
  { address: '%IX2.1', name: 'I_PartInBin', meaning: 'Bin entry sensor' },
];

export const OUTPUT_DESCRIPTORS: ReadonlyArray<IoDescriptor<keyof PlcOutputs>> = [
  { address: '%QX0.0', name: 'Q_Feeder', meaning: 'Bowl feeder release' },
  { address: '%QX0.1', name: 'Q_Conveyor', meaning: 'Conveyor motor' },
  { address: '%QX0.2', name: 'Q_Stopper', meaning: 'Stopper down' },
  { address: '%QX0.3', name: 'Q_Clamp', meaning: 'Clamp close' },
  { address: '%QX0.4', name: 'Q_RingPress', meaning: 'Ring assembly cylinder down' },
  { address: '%QX0.5', name: 'Q_PinInsert', meaning: 'Pin insertion cylinder forward' },
  { address: '%QX0.6', name: 'Q_InspectTrig', meaning: 'Camera trigger / inspection light' },
  { address: '%QX0.7', name: 'Q_Reject', meaning: 'Reject cylinder extend' },
  { address: '%QX1.0', name: 'Q_LampGreen', meaning: 'Green lamp (running / OK)' },
  { address: '%QX1.1', name: 'Q_LampAmber', meaning: 'Amber lamp (idle / stopped)' },
  { address: '%QX1.2', name: 'Q_LampRed', meaning: 'Red lamp (fault / NG)' },
  { address: '%QX1.3', name: 'Q_Buzzer', meaning: 'Buzzer' },
];

export function createDefaultInputs(): PlcInputs {
  return {
    I_Start: false,
    I_Stop: true, // NC logic: closed when unpressed
    I_EStop: true, // NC logic: closed when released
    I_Reset: false,
    I_PartDetect: false,
    I_AtStopper: false,
    I_ClampClosed: false,
    I_ClampOpen: true,
    I_RingDown: false,
    I_RingUp: true,
    I_PinFwd: false,
    I_PinBack: true,
    I_AtInspect: false,
    I_RingPresent: false,
    I_PinPresent: false,
    I_AtReject: false,
    I_RejectFwd: false,
    I_PartInBin: false,
  };
}

export function createDefaultOutputs(): PlcOutputs {
  return {
    Q_Feeder: false,
    Q_Conveyor: false,
    Q_Stopper: false,
    Q_Clamp: false,
    Q_RingPress: false,
    Q_PinInsert: false,
    Q_InspectTrig: false,
    Q_Reject: false,
    Q_LampGreen: false,
    Q_LampAmber: true,
    Q_LampRed: false,
    Q_Buzzer: false,
  };
}

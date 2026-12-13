export interface StLine {
  lineNumber: number;
  text: string;
  stepOwner?: number; // 0, 10, 20, ..., 90 when inside that CASE branch
  section: 'GVL' | 'VAR' | 'LOGIC';
}

export const CODESYS_ST_SOURCE = `{attribute 'qualified_only'}
VAR_GLOBAL
    (* === Inputs (%IX) === *)
    I_Start       AT %IX0.0 : BOOL; (* Start push button *)
    I_Stop        AT %IX0.1 : BOOL; (* Stop push button (NC logic) *)
    I_EStop       AT %IX0.2 : BOOL; (* Emergency stop (NC logic) *)
    I_Reset       AT %IX0.3 : BOOL; (* Fault reset *)
    I_PartDetect  AT %IX0.4 : BOOL; (* Photoelectric piston detection *)
    I_AtStopper   AT %IX0.5 : BOOL; (* Piston at stopper *)
    I_ClampClosed AT %IX0.6 : BOOL; (* Clamp closed *)
    I_ClampOpen   AT %IX0.7 : BOOL; (* Clamp open *)
    I_RingDown    AT %IX1.0 : BOOL; (* Ring press at bottom *)
    I_RingUp      AT %IX1.1 : BOOL; (* Ring press at top *)
    I_PinFwd      AT %IX1.2 : BOOL; (* Pin cylinder forward *)
    I_PinBack     AT %IX1.3 : BOOL; (* Pin cylinder back *)
    I_AtInspect   AT %IX1.4 : BOOL; (* Piston at inspection *)
    I_RingPresent AT %IX1.5 : BOOL; (* Ring presence sensor *)
    I_PinPresent  AT %IX1.6 : BOOL; (* Gudgeon pin sensor *)
    I_AtReject    AT %IX1.7 : BOOL; (* Piston at reject station *)
    I_RejectFwd   AT %IX2.0 : BOOL; (* Reject cylinder extended *)
    I_PartInBin   AT %IX2.1 : BOOL; (* Bin entry sensor *)

    (* === Outputs (%QX) === *)
    Q_Feeder      AT %QX0.0 : BOOL; (* Bowl feeder release *)
    Q_Conveyor    AT %QX0.1 : BOOL; (* Conveyor motor *)
    Q_Stopper     AT %QX0.2 : BOOL; (* Stopper down *)
    Q_Clamp       AT %QX0.3 : BOOL; (* Clamp close *)
    Q_RingPress   AT %QX0.4 : BOOL; (* Ring assembly cylinder down *)
    Q_PinInsert   AT %QX0.5 : BOOL; (* Pin insertion cylinder forward *)
    Q_InspectTrig AT %QX0.6 : BOOL; (* Camera trigger / light *)
    Q_Reject      AT %QX0.7 : BOOL; (* Reject cylinder extend *)
    Q_LampGreen   AT %QX1.0 : BOOL; (* Green lamp (running / OK) *)
    Q_LampAmber   AT %QX1.1 : BOOL; (* Amber lamp (idle / stopped) *)
    Q_LampRed     AT %QX1.2 : BOOL; (* Red lamp (fault / NG) *)
    Q_Buzzer      AT %QX1.3 : BOOL; (* Buzzer *)
END_VAR

PROGRAM PRG_PistonAssembly
VAR
    iStep          : INT := 0;
    iPrevStep      : INT := 0;
    xAutoMode      : BOOL := TRUE;
    xFault         : BOOL := FALSE;
    xStopLatched   : BOOL := FALSE;
    xPartOK        : BOOL := FALSE;
    xFeederDone    : BOOL := FALSE;
    xRingDone      : BOOL := FALSE;
    xPinDone       : BOOL := FALSE;
    xRejectActive  : BOOL := FALSE;
    xCountDone     : BOOL := FALSE;

    rStart         : R_TRIG;
    rReset         : R_TRIG;
    tonFeeder      : TON;
    tonRingHold    : TON;
    tonPinHold     : TON;
    tonInspect     : TON;
    tonNgPulse     : TON;
    tonWatchdog    : TON;
    tonBlinkOn     : TON;
    tonBlinkOff    : TON;
    ctuOK          : CTU;
    ctuNG          : CTU;
END_VAR

(* --- Supervision: Edges, Stop, E-Stop, Watchdog (10 ms task) --- *)
rStart(CLK := GVL.I_Start);
rReset(CLK := GVL.I_Reset);

IF NOT GVL.I_Stop AND (iStep >= 10) THEN
    xStopLatched := TRUE;
END_IF;

IF NOT GVL.I_EStop THEN
    xFault := TRUE;
    iStep := 0;
END_IF;

IF rReset.Q AND GVL.I_EStop THEN
    xFault := FALSE;
    xStopLatched := FALSE;
    iStep := 0;
END_IF;

tonWatchdog(IN := (iStep >= 10) AND (iStep = iPrevStep) AND NOT xFault, PT := T#8S);
iPrevStep := iStep;
IF tonWatchdog.Q THEN
    xFault := TRUE;
END_IF;

(* Clear all actuator outputs before state evaluation *)
GVL.Q_Feeder := FALSE; GVL.Q_Conveyor := FALSE; GVL.Q_Stopper := FALSE;
GVL.Q_Clamp := FALSE; GVL.Q_RingPress := FALSE; GVL.Q_PinInsert := FALSE;
GVL.Q_InspectTrig := FALSE; GVL.Q_Reject := FALSE;
GVL.Q_LampGreen := FALSE; GVL.Q_LampAmber := FALSE;
GVL.Q_LampRed := FALSE; GVL.Q_Buzzer := FALSE;

IF xFault THEN
    tonBlinkOn(IN := NOT tonBlinkOff.Q, PT := T#500MS);
    tonBlinkOff(IN := tonBlinkOn.Q, PT := T#500MS);
    GVL.Q_LampRed := NOT tonBlinkOn.Q;
    GVL.Q_Buzzer := TRUE;
    RETURN;
END_IF;

CASE iStep OF
    0: (* IDLE *)
        GVL.Q_LampAmber := TRUE;
        xStopLatched := FALSE;
        IF rStart.Q AND GVL.I_Stop AND GVL.I_EStop THEN
            iStep := 10;
        END_IF;

    10: (* FEEDING *)
        tonFeeder(IN := TRUE, PT := T#300MS);
        IF tonFeeder.Q THEN xFeederDone := TRUE; END_IF;
        GVL.Q_Feeder := NOT xFeederDone;
        GVL.Q_Conveyor := TRUE;
        IF GVL.I_PartDetect THEN
            tonFeeder(IN := FALSE);
            xFeederDone := FALSE;
            iStep := 20;
        END_IF;

    20: (* DETECTION / POSITIONING *)
        GVL.Q_Stopper := TRUE;
        GVL.Q_Conveyor := NOT GVL.I_AtStopper;
        IF GVL.I_AtStopper THEN
            iStep := 30;
        END_IF;

    30: (* CLAMPING *)
        GVL.Q_Stopper := TRUE;
        GVL.Q_Clamp := TRUE;
        IF GVL.I_ClampClosed THEN
            xRingDone := FALSE;
            iStep := 40;
        END_IF;

    40: (* RING ASSEMBLY *)
        GVL.Q_Stopper := TRUE;
        GVL.Q_Clamp := TRUE;
        IF NOT xRingDone THEN
            GVL.Q_RingPress := TRUE;
            tonRingHold(IN := GVL.I_RingDown, PT := T#1S);
            IF tonRingHold.Q THEN
                xRingDone := TRUE;
                GVL.Q_RingPress := FALSE;
            END_IF;
        ELSIF GVL.I_RingUp THEN
            tonRingHold(IN := FALSE);
            xRingDone := FALSE;
            xPinDone := FALSE;
            iStep := 50;
        END_IF;

    50: (* PIN INSERTION *)
        GVL.Q_Stopper := TRUE;
        GVL.Q_Clamp := TRUE;
        IF NOT xPinDone THEN
            GVL.Q_PinInsert := TRUE;
            tonPinHold(IN := GVL.I_PinFwd, PT := T#800MS);
            IF tonPinHold.Q THEN
                xPinDone := TRUE;
                GVL.Q_PinInsert := FALSE;
            END_IF;
        ELSIF GVL.I_PinBack THEN
            tonPinHold(IN := FALSE);
            xPinDone := FALSE;
            iStep := 60;
        END_IF;

    60: (* RELEASE *)
        GVL.Q_Clamp := FALSE;
        GVL.Q_Stopper := FALSE;
        GVL.Q_Conveyor := TRUE;
        IF GVL.I_ClampOpen AND GVL.I_AtInspect THEN
            iStep := 70;
        END_IF;

    70: (* INSPECTION *)
        GVL.Q_Conveyor := FALSE;
        GVL.Q_InspectTrig := TRUE;
        tonInspect(IN := TRUE, PT := T#1200MS);
        IF tonInspect.Q THEN
            xPartOK := GVL.I_RingPresent AND GVL.I_PinPresent;
            tonInspect(IN := FALSE);
            xRejectActive := FALSE;
            iStep := 80;
        END_IF;

    80: (* OK / NG SORTING *)
        IF xPartOK THEN
            GVL.Q_Conveyor := TRUE;
        ELSE
            IF GVL.I_AtReject THEN xRejectActive := TRUE; END_IF;
            IF xRejectActive THEN
                GVL.Q_Conveyor := FALSE;
                GVL.Q_Reject := TRUE;
                tonNgPulse(IN := TRUE, PT := T#550MS);
                GVL.Q_LampRed := NOT tonNgPulse.Q;
                GVL.Q_Buzzer := tonNgPulse.ET < T#250MS;
            ELSE
                GVL.Q_Conveyor := TRUE;
            END_IF;
        END_IF;
        IF GVL.I_PartInBin THEN
            tonNgPulse(IN := FALSE);
            xRejectActive := FALSE;
            xCountDone := FALSE;
            iStep := 90;
        END_IF;

    90: (* COUNT & REPEAT *)
        IF NOT xCountDone THEN
            ctuOK(CU := xPartOK, RESET := FALSE, PV := 999999);
            ctuNG(CU := NOT xPartOK, RESET := FALSE, PV := 999999);
            xCountDone := TRUE;
        ELSE
            ctuOK(CU := FALSE); ctuNG(CU := FALSE);
            xCountDone := FALSE;
            IF xAutoMode AND NOT xStopLatched AND GVL.I_Stop THEN
                iStep := 10;
            ELSE
                xStopLatched := FALSE;
                iStep := 0;
            END_IF;
        END_IF;
END_CASE;

GVL.Q_LampGreen := (iStep >= 10);
GVL.Q_LampAmber := (iStep = 0);
END_PROGRAM
`;

export function parseStLines(): StLine[] {
  const rawLines = CODESYS_ST_SOURCE.trimEnd().split('\n');
  let section: StLine['section'] = 'GVL';
  let currentStep: number | undefined;
  let inCase = false;

  return rawLines.map((text, idx) => {
    const trimmed = text.trim();
    if (trimmed.startsWith('PROGRAM ')) section = 'VAR';
    if (trimmed.startsWith('(* --- Supervision')) section = 'LOGIC';
    if (trimmed.startsWith('CASE iStep OF')) inCase = true;
    if (trimmed.startsWith('END_CASE')) {
      inCase = false;
      currentStep = undefined;
    }

    if (inCase) {
      const match = /^(\d+):\s*\(\*/.exec(trimmed);
      if (match) {
        currentStep = Number(match[1]);
      }
    }

    return {
      lineNumber: idx + 1,
      text,
      stepOwner: currentStep,
      section,
    };
  });
}

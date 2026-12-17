import assert from 'node:assert/strict';
import test from 'node:test';
import { CTU, R_TRIG, TON } from './blocks.ts';
import { createDefaultInputs } from './io.ts';
import { PlcRuntime } from './program.ts';

test('TON timer respects PT and resets when IN drops', () => {
  const ton = new TON();
  assert.equal(ton.call(true, 100, 40), false);
  assert.equal(ton.ET, 40);
  assert.equal(ton.call(true, 100, 60), true);
  assert.equal(ton.ET, 100);
  assert.equal(ton.call(true, 100, 50), true);
  assert.equal(ton.ET, 100);
  // Reset on IN=false
  assert.equal(ton.call(false, 100, 10), false);
  assert.equal(ton.ET, 0);
  assert.equal(ton.Q, false);
});

test('CTU increments on rising edge only and resets properly', () => {
  const ctu = new CTU();
  ctu.call(true, false, 2);
  assert.equal(ctu.CV, 1);
  assert.equal(ctu.Q, false);
  // Held high does not double-count
  ctu.call(true, false, 2);
  assert.equal(ctu.CV, 1);
  ctu.call(false, false, 2);
  ctu.call(true, false, 2);
  assert.equal(ctu.CV, 2);
  assert.equal(ctu.Q, true);
  ctu.call(false, true, 2);
  assert.equal(ctu.CV, 0);
  assert.equal(ctu.Q, false);
});

test('R_TRIG detects single scan rising edge', () => {
  const trig = new R_TRIG();
  assert.equal(trig.call(false), false);
  assert.equal(trig.call(true), true);
  assert.equal(trig.call(true), false);
  assert.equal(trig.call(false), false);
  assert.equal(trig.call(true), true);
});

test('PLC executes complete OK cycle in Single-cycle mode', () => {
  const plc = new PlcRuntime();
  plc.setMode('SINGLE');
  const ix = createDefaultInputs();

  // Idle check
  let qx = plc.scan(ix);
  assert.equal(plc.iStep, 0);
  assert.equal(qx.Q_LampAmber, true);
  assert.equal(qx.Q_LampGreen, false);

  // Rising edge on Start -> Step 10 (takes effect on next scan's CASE 10)
  ix.I_Start = true;
  qx = plc.scan(ix);
  ix.I_Start = false;
  assert.equal(plc.iStep, 10);
  qx = plc.scan(ix);
  assert.equal(qx.Q_Feeder, true);
  assert.equal(qx.Q_Conveyor, true);
  assert.equal(qx.Q_LampGreen, true);

  // Run 300ms for feeder pulse to end
  for (let i = 0; i < 35; i++) qx = plc.scan(ix);
  assert.equal(qx.Q_Feeder, false);
  assert.equal(qx.Q_Conveyor, true);

  // Part detected -> Step 20
  ix.I_PartDetect = true;
  plc.scan(ix);
  ix.I_PartDetect = false;
  assert.equal(plc.iStep, 20);
  qx = plc.scan(ix);
  assert.equal(qx.Q_Stopper, true);
  assert.equal(qx.Q_Conveyor, true);

  // Part at stopper -> Step 30
  ix.I_AtStopper = true;
  plc.scan(ix);
  assert.equal(plc.iStep, 30);
  qx = plc.scan(ix);
  assert.equal(qx.Q_Conveyor, false);
  assert.equal(qx.Q_Clamp, true);

  // Clamp closed -> Step 40
  ix.I_ClampOpen = false;
  ix.I_ClampClosed = true;
  plc.scan(ix);
  assert.equal(plc.iStep, 40);
  qx = plc.scan(ix);
  assert.equal(qx.Q_RingPress, true);

  // Ring press reaches bottom, holds 1000 ms, returns up
  ix.I_RingUp = false;
  ix.I_RingDown = true;
  for (let i = 0; i < 100; i++) qx = plc.scan(ix);
  assert.equal(qx.Q_RingPress, false);
  ix.I_RingDown = false;
  ix.I_RingUp = true;
  plc.scan(ix);
  assert.equal(plc.iStep, 50);
  qx = plc.scan(ix);
  assert.equal(qx.Q_PinInsert, true);

  // Pin cylinder forward, holds 800 ms, returns back
  ix.I_PinBack = false;
  ix.I_PinFwd = true;
  for (let i = 0; i < 80; i++) qx = plc.scan(ix);
  assert.equal(qx.Q_PinInsert, false);
  ix.I_PinFwd = false;
  ix.I_PinBack = true;
  plc.scan(ix);
  assert.equal(plc.iStep, 60);
  qx = plc.scan(ix);
  assert.equal(qx.Q_Clamp, false);
  assert.equal(qx.Q_Stopper, false);
  assert.equal(qx.Q_Conveyor, true);

  // Clamp opens, piston arrives at inspection -> Step 70
  ix.I_AtStopper = false;
  ix.I_ClampClosed = false;
  ix.I_ClampOpen = true;
  ix.I_AtInspect = true;
  plc.scan(ix);
  assert.equal(plc.iStep, 70);
  qx = plc.scan(ix);
  assert.equal(qx.Q_InspectTrig, true);
  assert.equal(qx.Q_Conveyor, false);

  // Inspection sensors report rings & pin present, wait 1200 ms -> Step 80
  ix.I_RingPresent = true;
  ix.I_PinPresent = true;
  for (let i = 0; i < 120; i++) qx = plc.scan(ix);
  assert.equal(plc.iStep, 80);
  assert.equal(plc.xPartOK, true);
  qx = plc.scan(ix);
  assert.equal(qx.Q_Conveyor, true);

  // Part reaches OK bin -> Step 90 -> Step 0 (Single mode)
  ix.I_AtInspect = false;
  ix.I_PartInBin = true;
  plc.scan(ix);
  assert.equal(plc.iStep, 90);
  plc.scan(ix); // Step 90 count scan
  plc.scan(ix); // Step 90 exit scan -> 0
  assert.equal(plc.iStep, 0);
  const diag = plc.getDiagnostics();
  assert.equal(diag.okCount, 1);
  assert.equal(diag.ngCount, 0);
});

test('E-Stop drops all outputs immediately and blocks Start until released and Reset pressed', () => {
  const plc = new PlcRuntime();
  const ix = createDefaultInputs();
  ix.I_Start = true;
  plc.scan(ix);
  ix.I_Start = false;
  assert.equal(plc.iStep, 10);

  // Trigger E-Stop (NC -> false)
  ix.I_EStop = false;
  let qx = plc.scan(ix);
  assert.equal(plc.xFault, true);
  assert.equal(plc.iStep, 0);
  assert.equal(qx.Q_Conveyor, false);
  assert.equal(qx.Q_Feeder, false);
  assert.equal(qx.Q_Buzzer, true);

  // Reset while E-Stop still active is refused
  ix.I_Reset = true;
  qx = plc.scan(ix);
  ix.I_Reset = false;
  assert.equal(plc.xFault, true);

  // Release E-Stop, Start is still refused until Reset
  ix.I_EStop = true;
  ix.I_Start = true;
  qx = plc.scan(ix);
  ix.I_Start = false;
  assert.equal(plc.xFault, true);
  assert.equal(plc.iStep, 0);

  // Reset clears fault
  ix.I_Reset = true;
  qx = plc.scan(ix);
  ix.I_Reset = false;
  assert.equal(plc.xFault, false);
  assert.equal(qx.Q_Buzzer, false);
  assert.equal(qx.Q_LampAmber, true);
});

test('Step watchdog triggers fault after 8 seconds on stalled step', () => {
  const plc = new PlcRuntime();
  const ix = createDefaultInputs();
  ix.I_Start = true;
  plc.scan(ix);
  ix.I_Start = false;
  assert.equal(plc.iStep, 10);

  // Scan 799 times while in Step 10 (7.99 s) -> no fault yet
  for (let i = 0; i < 800; i++) {
    plc.scan(ix);
  }
  assert.equal(plc.xFault, false);

  // 801st scan reaches 8.00 s in Step 10 -> watchdog fault!
  const qx = plc.scan(ix);
  assert.equal(plc.xFault, true);
  assert.equal(qx.Q_Conveyor, false);
  assert.equal(qx.Q_Buzzer, true);
  assert.ok(plc.getDiagnostics().alarms[0]?.message.includes('Step 10'));
});

test('Stop finishes current piston in Auto mode before returning to Step 0', () => {
  const plc = new PlcRuntime();
  plc.setMode('AUTO');
  const ix = createDefaultInputs();
  ix.I_Start = true;
  plc.scan(ix);
  ix.I_Start = false;

  // Press Stop (NC -> false) briefly during Step 10
  ix.I_Stop = false;
  plc.scan(ix);
  ix.I_Stop = true;
  assert.equal(plc.xStopLatched, true);
  assert.equal(plc.iStep, 10);

  // Complete rest of cycle rapidly
  ix.I_PartDetect = true;
  plc.scan(ix);
  ix.I_PartDetect = false;
  ix.I_AtStopper = true;
  plc.scan(ix);
  ix.I_ClampOpen = false;
  ix.I_ClampClosed = true;
  plc.scan(ix);
  ix.I_RingUp = false;
  ix.I_RingDown = true;
  for (let i = 0; i < 100; i++) plc.scan(ix);
  ix.I_RingDown = false;
  ix.I_RingUp = true;
  plc.scan(ix);
  ix.I_PinBack = false;
  ix.I_PinFwd = true;
  for (let i = 0; i < 80; i++) plc.scan(ix);
  ix.I_PinFwd = false;
  ix.I_PinBack = true;
  plc.scan(ix);
  ix.I_AtStopper = false;
  ix.I_ClampClosed = false;
  ix.I_ClampOpen = true;
  ix.I_AtInspect = true;
  plc.scan(ix);
  ix.I_RingPresent = true;
  ix.I_PinPresent = true;
  for (let i = 0; i < 120; i++) plc.scan(ix);
  ix.I_AtInspect = false;
  ix.I_PartInBin = true;
  plc.scan(ix); // Step 80 -> 90
  plc.scan(ix); // Step 90 count
  plc.scan(ix); // Step 90 -> 0 because Stop was latched
  assert.equal(plc.iStep, 0);
});

test('Inspection NG triggers Q_Reject and increments ngCount', () => {
  const plc = new PlcRuntime();
  plc.setMode('SINGLE');
  const ix = createDefaultInputs();
  ix.I_Start = true;
  plc.scan(ix);
  ix.I_Start = false;

  // Fast-forward to Inspection (Step 70)
  ix.I_PartDetect = true;
  plc.scan(ix);
  ix.I_PartDetect = false;
  ix.I_AtStopper = true;
  plc.scan(ix);
  ix.I_ClampOpen = false;
  ix.I_ClampClosed = true;
  plc.scan(ix);
  ix.I_RingUp = false;
  ix.I_RingDown = true;
  for (let i = 0; i < 100; i++) plc.scan(ix);
  ix.I_RingDown = false;
  ix.I_RingUp = true;
  plc.scan(ix);
  ix.I_PinBack = false;
  ix.I_PinFwd = true;
  for (let i = 0; i < 80; i++) plc.scan(ix);
  ix.I_PinFwd = false;
  ix.I_PinBack = true;
  plc.scan(ix);
  ix.I_AtStopper = false;
  ix.I_ClampClosed = false;
  ix.I_ClampOpen = true;
  ix.I_AtInspect = true;
  plc.scan(ix);
  assert.equal(plc.iStep, 70);

  // Missing pin at inspection -> NG
  ix.I_RingPresent = true;
  ix.I_PinPresent = false;
  for (let i = 0; i < 121; i++) plc.scan(ix);
  assert.equal(plc.iStep, 80);
  assert.equal(plc.xPartOK, false);

  // Travels to reject station -> Q_Reject fires + short beep
  ix.I_AtInspect = false;
  ix.I_AtReject = true;
  plc.scan(ix);
  const qxReject = plc.scan(ix);
  assert.equal(qxReject.Q_Reject, true);
  assert.equal(qxReject.Q_Conveyor, false);
  assert.equal(qxReject.Q_Buzzer, true);

  // Enters NG bin -> Step 90 -> Step 0
  ix.I_AtReject = false;
  ix.I_PartInBin = true;
  plc.scan(ix); // -> 90
  plc.scan(ix); // count
  plc.scan(ix); // -> 0
  assert.equal(plc.iStep, 0);
  const diag = plc.getDiagnostics();
  assert.equal(diag.okCount, 0);
  assert.equal(diag.ngCount, 1);
});

test('PLC completes 200 continuous Auto cycles (OK and NG mix) without fault or drift', () => {
  const plc = new PlcRuntime();
  plc.setMode('AUTO');
  const ix = createDefaultInputs();

  ix.I_Start = true;
  plc.scan(ix);
  ix.I_Start = false;

  for (let cycle = 0; cycle < 200; cycle++) {
    assert.equal(plc.iStep, 10);
    // Step 10 -> 20
    ix.I_PartDetect = true;
    plc.scan(ix);
    ix.I_PartDetect = false;
    // Step 20 -> 30
    ix.I_AtStopper = true;
    plc.scan(ix);
    // Step 30 -> 40
    ix.I_ClampOpen = false;
    ix.I_ClampClosed = true;
    plc.scan(ix);
    // Step 40 -> 50
    ix.I_RingUp = false;
    ix.I_RingDown = true;
    for (let i = 0; i < 100; i++) plc.scan(ix);
    ix.I_RingDown = false;
    ix.I_RingUp = true;
    plc.scan(ix);
    // Step 50 -> 60
    ix.I_PinBack = false;
    ix.I_PinFwd = true;
    for (let i = 0; i < 80; i++) plc.scan(ix);
    ix.I_PinFwd = false;
    ix.I_PinBack = true;
    plc.scan(ix);
    // Step 60 -> 70
    ix.I_AtStopper = false;
    ix.I_ClampClosed = false;
    ix.I_ClampOpen = true;
    ix.I_AtInspect = true;
    plc.scan(ix);
    // Step 70 -> 80 (every 5th cycle is NG)
    const isOk = cycle % 5 !== 0;
    ix.I_RingPresent = isOk;
    ix.I_PinPresent = true;
    for (let i = 0; i < 121; i++) plc.scan(ix);
    ix.I_AtInspect = false;
    ix.I_RingPresent = false;
    ix.I_PinPresent = false;
    // Step 80 -> 90
    if (!isOk) {
      ix.I_AtReject = true;
      plc.scan(ix);
      ix.I_AtReject = false;
    }
    ix.I_PartInBin = true;
    plc.scan(ix); // -> 90
    ix.I_PartInBin = false;
    plc.scan(ix); // count
    plc.scan(ix); // -> 10
  }

  const diag = plc.getDiagnostics();
  assert.equal(diag.fault, false);
  assert.equal(diag.okCount, 160);
  assert.equal(diag.ngCount, 40);
  assert.equal(diag.totalCycles, 200);
  assert.ok(diag.avgCycleTimeMs > 0);
});

test('Ladder 10-cycle verification: OK, missing ring, missing pin, jam watchdog + Reset, and E-Stop', () => {
  const plc = new PlcRuntime();
  plc.setMode('AUTO');
  const ix = createDefaultInputs();

  const runCycle = (ringOk: boolean, pinOk: boolean) => {
    // Wait on Step 10 -> Step 20
    assert.equal(plc.iStep, 10);
    let qx = plc.scan(ix);
    assert.equal(qx.Q_Feeder, true);
    assert.equal(qx.Q_Conveyor, true);

    ix.I_PartDetect = true;
    plc.scan(ix);
    ix.I_PartDetect = false;
    assert.equal(plc.iStep, 20);

    ix.I_AtStopper = true;
    plc.scan(ix);
    assert.equal(plc.iStep, 30);

    ix.I_ClampOpen = false;
    ix.I_ClampClosed = true;
    plc.scan(ix);
    assert.equal(plc.iStep, 40);

    ix.I_RingUp = false;
    ix.I_RingDown = true;
    for (let i = 0; i < 100; i++) qx = plc.scan(ix);
    assert.equal(qx.Q_RingPress, false);
    ix.I_RingDown = false;
    ix.I_RingUp = true;
    plc.scan(ix);
    assert.equal(plc.iStep, 50);

    ix.I_PinBack = false;
    ix.I_PinFwd = true;
    for (let i = 0; i < 80; i++) qx = plc.scan(ix);
    assert.equal(qx.Q_PinInsert, false);
    ix.I_PinFwd = false;
    ix.I_PinBack = true;
    plc.scan(ix);
    assert.equal(plc.iStep, 60);

    ix.I_AtStopper = false;
    ix.I_ClampClosed = false;
    ix.I_ClampOpen = true;
    ix.I_AtInspect = true;
    plc.scan(ix);
    assert.equal(plc.iStep, 70);

    ix.I_RingPresent = ringOk;
    ix.I_PinPresent = pinOk;
    for (let i = 0; i < 121; i++) plc.scan(ix);
    assert.equal(plc.iStep, 80);
    assert.equal(plc.xPartOK, ringOk && pinOk);

    ix.I_AtInspect = false;
    ix.I_RingPresent = false;
    ix.I_PinPresent = false;

    if (!(ringOk && pinOk)) {
      ix.I_AtReject = true;
      qx = plc.scan(ix);
      assert.equal(qx.Q_Reject, true);
      ix.I_AtReject = false;
    } else {
      qx = plc.scan(ix);
      assert.equal(qx.Q_Reject, false);
      assert.equal(qx.Q_Conveyor, true);
    }

    ix.I_PartInBin = true;
    plc.scan(ix); // -> 90
    ix.I_PartInBin = false;
    plc.scan(ix); // -> 10
  };

  // Start line
  ix.I_Start = true;
  plc.scan(ix);
  ix.I_Start = false;

  // Cycles 1..7: 7 OK parts, 1 missing ring, 1 missing pin, 1 OK part = 10 cycles
  for (let i = 0; i < 7; i++) runCycle(true, true);
  runCycle(false, true); // Cycle 8: missing ring -> NG
  runCycle(true, false); // Cycle 9: missing pin -> NG
  runCycle(true, true);  // Cycle 10: OK

  let diag = plc.getDiagnostics();
  assert.equal(diag.okCount, 8);
  assert.equal(diag.ngCount, 2);

  // Verify live ladder snapshot has populated counters & power-flow maps
  const snap = plc.getLadderSnapshot();
  assert.equal(snap.counters.C_OK?.cv, 8);
  assert.equal(snap.counters.C_NG?.cv, 2);
  assert.ok(snap.energizedNodes.size > 0);

  // Inject Conveyor Jam during Step 20 -> 8 s watchdog -> Reset
  ix.I_PartDetect = true;
  plc.scan(ix);
  ix.I_PartDetect = false;
  assert.equal(plc.iStep, 20);
  for (let i = 0; i < 801; i++) plc.scan(ix);
  assert.equal(plc.xFault, true);
  assert.ok(plc.getDiagnostics().alarms[0]?.message.includes('Step 20'));

  ix.I_Reset = true;
  plc.scan(ix);
  ix.I_Reset = false;
  assert.equal(plc.xFault, false);
  assert.equal(plc.iStep, 0);

  // Restart, trigger E-Stop mid-cycle, verify recovery
  ix.I_Start = true;
  plc.scan(ix);
  ix.I_Start = false;
  assert.equal(plc.iStep, 10);
  ix.I_EStop = false;
  const qxStop = plc.scan(ix);
  assert.equal(plc.xFault, true);
  assert.equal(plc.iStep, 0);
  assert.equal(qxStop.Q_Conveyor, false);
  assert.equal(qxStop.Q_Buzzer, true);

  ix.I_EStop = true;
  ix.I_Reset = true;
  plc.scan(ix);
  ix.I_Reset = false;
  diag = plc.getDiagnostics();
  assert.equal(diag.fault, false);
  assert.equal(diag.step, 0);
});

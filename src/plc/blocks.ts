/**
 * IEC 61131-3 Standard Function Blocks for the simulated CODESYS PLC.
 * All time arguments (PT, ET, deltaMs) are in milliseconds.
 */

/**
 * On-delay timer (IEC 61131-3 TON).
 * When IN is true, ET counts up by deltaMs until ET >= PT, at which point Q becomes true.
 * When IN is false, ET resets to 0 and Q becomes false.
 */
export class TON {
  public Q = false;
  public ET = 0;

  public call(IN: boolean, PT: number, deltaMs: number): boolean {
    if (!IN) {
      this.ET = 0;
      this.Q = false;
      return false;
    }

    if (this.ET < PT) {
      this.ET = Math.min(PT, this.ET + deltaMs);
    }
    this.Q = this.ET >= PT;
    return this.Q;
  }

  public reset(): void {
    this.ET = 0;
    this.Q = false;
  }
}

/**
 * Up counter (IEC 61131-3 CTU).
 * Increments CV on each rising edge of CU while RESET is false.
 * Q is true whenever CV >= PV.
 */
export class CTU {
  public Q = false;
  public CV = 0;
  private prevCU = false;

  public call(CU: boolean, RESET: boolean, PV: number): boolean {
    if (RESET) {
      this.CV = 0;
      this.prevCU = CU;
      this.Q = this.CV >= PV;
      return this.Q;
    }

    if (CU && !this.prevCU) {
      this.CV += 1;
    }
    this.prevCU = CU;
    this.Q = this.CV >= PV;
    return this.Q;
  }

  public reset(): void {
    this.CV = 0;
    this.Q = false;
    this.prevCU = false;
  }
}

/**
 * Rising edge detector (IEC 61131-3 R_TRIG).
 */
export class R_TRIG {
  public Q = false;
  private M = false;

  public call(CLK: boolean): boolean {
    this.Q = CLK && !this.M;
    this.M = CLK;
    return this.Q;
  }

  public reset(): void {
    this.Q = false;
    this.M = false;
  }
}

/**
 * Symmetric square-wave blinker built from elapsed scan time.
 */
export class Blinker {
  private elapsedMs = 0;
  public Q = false;

  public call(enable: boolean, halfPeriodMs: number, deltaMs: number): boolean {
    if (!enable) {
      this.elapsedMs = 0;
      this.Q = false;
      return false;
    }
    this.elapsedMs = (this.elapsedMs + deltaMs) % (halfPeriodMs * 2);
    this.Q = this.elapsedMs < halfPeriodMs;
    return this.Q;
  }

  public reset(): void {
    this.elapsedMs = 0;
    this.Q = false;
  }
}

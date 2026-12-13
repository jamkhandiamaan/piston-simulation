/**
 * Lightweight Web Audio synthesizer for the industrial panel buzzer (Q_Buzzer).
 * Automatically unlocks on the first user click/keydown without throwing if audio is unavailable.
 */
export class BuzzerAudio {
  private ctx: AudioContext | null = null;
  private osc: OscillatorNode | null = null;
  private gain: GainNode | null = null;
  private isSounding = false;

  public unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
    } catch {
      this.ctx = null;
    }
  }

  public setBuzzer(active: boolean): void {
    if (active === this.isSounding) return;
    this.isSounding = active;

    if (!this.ctx || this.ctx.state !== 'running') return;

    if (active) {
      try {
        this.osc = this.ctx.createOscillator();
        this.gain = this.ctx.createGain();
        this.osc.type = 'square';
        this.osc.frequency.value = 680;
        this.gain.gain.value = 0.035;
        this.osc.connect(this.gain);
        this.gain.connect(this.ctx.destination);
        this.osc.start();
      } catch {
        this.osc = null;
      }
    } else {
      try {
        this.osc?.stop();
        this.osc?.disconnect();
        this.gain?.disconnect();
      } catch {
        // ignore stop errors
      }
      this.osc = null;
      this.gain = null;
    }
  }
}

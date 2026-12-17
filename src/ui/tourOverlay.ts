import type { DefectInjectionType, InspectionResultEvent } from '../plant/types.ts';

export class InspectionPopup {
  public readonly element: HTMLElement;
  private hideTimeout = 0;

  constructor() {
    this.element = document.createElement('div');
    this.element.className = 'inspect-popup';
  }

  public show(ev: InspectionResultEvent): void {
    window.clearTimeout(this.hideTimeout);
    const ringIcon = ev.ringOk ? '✓' : '✗';
    const pinIcon = ev.pinOk ? '✓' : '✗';
    const verdict = ev.ok ? 'OK' : 'NG';

    this.element.className = `inspect-popup visible ${ev.ok ? 'ok' : 'ng'}`;
    if (ev.ok) {
      this.element.textContent = `Ring ${ringIcon} / Pin ${pinIcon} → ${verdict}`;
    } else if (!ev.ringOk && ev.pinOk) {
      this.element.textContent = `Ring ✗ → NG (Reject)`;
    } else if (ev.ringOk && !ev.pinOk) {
      this.element.textContent = `Pin ✗ → NG (Reject)`;
    } else {
      this.element.textContent = `Ring ✗ / Pin ✗ → NG`;
    }

    this.hideTimeout = window.setTimeout(() => {
      this.element.classList.remove('visible');
    }, 2800);
  }
}

export class HelpOverlay {
  public readonly element: HTMLElement;

  constructor(onClose: () => void) {
    this.element = document.createElement('div');
    this.element.className = 'help-overlay';
    this.element.innerHTML = `
      <div class="help-modal">
        <div class="help-header">
          <span>Keyboard Shortcuts &amp; Presentation Controls</span>
          <button type="button" class="tool-btn" id="help-close-btn">Close (H)</button>
        </div>
        <div class="help-grid">
          <div class="hk"><kbd>1</kbd>–<kbd>6</kbd><span>Camera presets (Overview → Cabinet)</span></div>
          <div class="hk"><kbd>F</kbd><span>Toggle Follow-part camera</span></div>
          <div class="hk"><kbd>T</kbd><span>Start / Stop 90 s Guided Tour</span></div>
          <div class="hk"><kbd>D</kbd><span>Toggle PLC Ladder Diagram drawer</span></div>
          <div class="hk"><kbd>P</kbd><span>Toggle CODESYS ST Code drawer</span></div>
          <div class="hk"><kbd>L</kbd><span>Toggle 3D station labels</span></div>
          <div class="hk"><kbd>Shift+F</kbd><span>Toggle Fullscreen presentation</span></div>
          <div class="hk"><kbd>H</kbd><span>Toggle this Shortcuts overlay</span></div>
          <div class="hk"><kbd>Drag / Scroll</kbd><span>Orbit, pan &amp; zoom 3D camera</span></div>
        </div>
      </div>
    `;
    this.element.querySelector('#help-close-btn')!.addEventListener('click', onClose);
    this.element.addEventListener('click', (e) => {
      if (e.target === this.element) onClose();
    });
  }

  public setOpen(open: boolean): void {
    this.element.classList.toggle('open', open);
  }
}

export interface TourCallbacks {
  onStartLine: () => void;
  onResetFault: () => void;
  onSetPreset: (id: number) => void;
  onInjectDefect: (type: DefectInjectionType) => void;
  onSetSpeed: (speed: number) => void;
  onStopTour: () => void;
}

interface TourCue {
  atSec: number;
  caption: string;
  presetId?: number;
  action?: (cb: TourCallbacks) => void;
}

const TOUR_DURATION_SEC = 90;

const TOUR_CUES: ReadonlyArray<TourCue> = [
  {
    atSec: 0,
    presetId: 1,
    caption: 'Welcome to the TVS Apache RTR 160 Automated Piston Assembly & Inspection Line. Starting PLC in Auto mode…',
    action: (cb) => {
      cb.onSetSpeed(1);
      cb.onStartLine();
    },
  },
  {
    atSec: 2,
    presetId: 2,
    caption: 'Step 10–20: Vibratory bowl feeder releases a bare piston (Q_Feeder 300 ms); photoelectric beam detects arrival.',
  },
  {
    atSec: 4,
    presetId: 3,
    caption: 'Step 30–50: Stopper & clamp lock the piston. Ring press seats 3 rings (1.0 s hold); pin cylinder inserts gudgeon pin & circlips.',
  },
  {
    atSec: 8,
    presetId: 4,
    caption: 'Step 70: Vision camera, proximity & photoelectric sensors verify ring and pin presence inside the light box.',
  },
  {
    atSec: 11,
    presetId: 5,
    caption: 'Step 80–90: Approved piston travels to the green OK bin. Queuing a "Missing gudgeon pin" defect for the next piston…',
    action: (cb) => cb.onInjectDefect('missingPin'),
  },
  {
    atSec: 16,
    presetId: 3,
    caption: 'Cycle 2 (Defective): Pin cylinder strokes without fitting the gudgeon pin, simulating a parts-feeder depletion.',
  },
  {
    atSec: 20,
    presetId: 4,
    caption: 'Step 70 (NG): Pin sensor reads FALSE → Inspection flags "Pin ✗ → NG" and latches xPartOK := FALSE.',
  },
  {
    atSec: 23,
    presetId: 5,
    caption: 'Step 80 (Reject): Reject cylinder extends (Q_Reject) with red lamp flash & beep, diverting the NG piston to the red bin.',
  },
  {
    atSec: 28,
    presetId: 6,
    caption: 'Control Cabinet: CODESYS soft-PLC, TP700 HMI, signal tower, buzzer, and pneumatic FRL air preparation unit.',
  },
  {
    atSec: 38,
    presetId: 2,
    caption: 'Injecting a Conveyor Jam on the next piston. Watch the 8.0 s step watchdog timer monitor Step 20…',
    action: (cb) => cb.onInjectDefect('conveyorJam'),
  },
  {
    atSec: 51,
    presetId: 6,
    caption: 'Watchdog timeout! PLC drops all actuators, flashes the red tower lamp, sounds the buzzer, and logs the Step 20 alarm.',
  },
  {
    atSec: 58,
    presetId: 6,
    caption: 'Operator presses Fault Reset (I_Reset) and restarts automated production.',
    action: (cb) => {
      cb.onResetFault();
      setTimeout(() => cb.onStartLine(), 500);
    },
  },
  {
    atSec: 63,
    presetId: 3,
    caption: 'Line recovered! Next piston completes clamping, 3-ring pressing, and gudgeon pin insertion normally.',
  },
  {
    atSec: 75,
    presetId: 1,
    caption: 'Overview: Live OK/NG counters, yield %, cycle times, and 20 s logic-analyser trace confirm steady operation.',
  },
];

export class GuidedTour {
  public readonly element: HTMLElement;
  private readonly captionEl: HTMLElement;
  private readonly timerEl: HTMLElement;
  private readonly progressEl: HTMLElement;

  private active = false;
  private elapsedSec = 0;
  private nextCueIdx = 0;
  private readonly cb: TourCallbacks;

  constructor(cb: TourCallbacks) {
    this.cb = cb;
    this.element = document.createElement('div');
    this.element.className = 'tour-banner';
    this.element.innerHTML = `
      <div class="tour-top">
        <span class="tour-badge">GUIDED DEMO TOUR</span>
        <span id="tour-timer" class="tour-timer">00 / 90 s</span>
        <button type="button" class="tool-btn" id="tour-stop-btn">Stop Tour (T)</button>
      </div>
      <div id="tour-caption" class="tour-caption"></div>
      <div class="tour-progress-track"><div id="tour-progress-bar" class="tour-progress-fill"></div></div>
    `;

    this.captionEl = this.element.querySelector('#tour-caption')!;
    this.timerEl = this.element.querySelector('#tour-timer')!;
    this.progressEl = this.element.querySelector('#tour-progress-bar')!;
    this.element.querySelector('#tour-stop-btn')!.addEventListener('click', () => {
      this.stop();
      this.cb.onStopTour();
    });
  }

  public isActive(): boolean {
    return this.active;
  }

  public start(): void {
    this.active = true;
    this.elapsedSec = 0;
    this.nextCueIdx = 0;
    this.element.classList.add('visible');
    this.processCues();
  }

  public stop(): void {
    this.active = false;
    this.element.classList.remove('visible');
  }

  public update(realDtSec: number): void {
    if (!this.active) return;
    this.elapsedSec += realDtSec;
    this.processCues();

    const clamped = Math.min(TOUR_DURATION_SEC, this.elapsedSec);
    this.timerEl.textContent = `${String(Math.floor(clamped)).padStart(2, '0')} / ${TOUR_DURATION_SEC} s`;
    this.progressEl.style.width = `${((clamped / TOUR_DURATION_SEC) * 100).toFixed(1)}%`;

    if (this.elapsedSec >= TOUR_DURATION_SEC) {
      this.stop();
      this.cb.onStopTour();
    }
  }

  private processCues(): void {
    while (this.nextCueIdx < TOUR_CUES.length && this.elapsedSec >= TOUR_CUES[this.nextCueIdx].atSec) {
      const cue = TOUR_CUES[this.nextCueIdx];
      this.captionEl.textContent = cue.caption;
      if (cue.presetId !== undefined) {
        this.cb.onSetPreset(cue.presetId);
      }
      cue.action?.(this.cb);
      this.nextCueIdx += 1;
    }
  }
}

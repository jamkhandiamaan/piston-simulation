import type { PlcOutputs } from '../plc/io.ts';

const STAGES: ReadonlyArray<{ name: string; colorClass: string }> = [
  { name: 'Feeding', colorClass: 'stage-blue' },
  { name: 'Detection', colorClass: 'stage-teal' },
  { name: 'Positioning', colorClass: 'stage-green' },
  { name: 'Assembly', colorClass: 'stage-orange' },
  { name: 'Inspection', colorClass: 'stage-purple' },
  { name: 'OK/NG Sorting', colorClass: 'stage-red' },
];

export interface StageBannerActions {
  onToggleLabels: () => void;
  onToggleLadder: () => void;
  onToggleCode: () => void;
  onToggleTour: () => void;
  onToggleHelp: () => void;
  onToggleFullscreen: () => void;
}

export class StageBanner {
  public readonly element: HTMLElement;
  private readonly stageEls: HTMLElement[] = [];
  private readonly tourBtn: HTMLButtonElement;
  private readonly ladderBtn: HTMLButtonElement;
  private readonly codeBtn: HTMLButtonElement;
  private readonly labelsBtn: HTMLButtonElement;

  constructor(actions: StageBannerActions) {
    this.element = document.createElement('header');
    this.element.className = 'top-banner';

    const titleRow = document.createElement('div');
    titleRow.className = 'title-row';

    const titleBlock = document.createElement('div');
    titleBlock.className = 'title-block';
    titleBlock.innerHTML = `
      <div class="title-main">PLC-Based Automated Piston Assembly &amp; Inspection System</div>
      <div class="title-sub">TVS Apache RTR 160 — 159.7 cc, single-cylinder, 4-stroke, bore 62.0 &times; stroke 57.8 mm &middot; KLE Tech, Hubli</div>
    `;

    const toolbar = document.createElement('div');
    toolbar.className = 'top-toolbar';

    this.labelsBtn = this.makeToolBtn('Labels (L)', 'active', actions.onToggleLabels);
    this.ladderBtn = this.makeToolBtn('Ladder (D)', '', actions.onToggleLadder);
    this.codeBtn = this.makeToolBtn('ST Code (P)', '', actions.onToggleCode);
    this.tourBtn = this.makeToolBtn('Guided Tour (T)', 'tour-cta', actions.onToggleTour);
    const helpBtn = this.makeToolBtn('Shortcuts (H)', '', actions.onToggleHelp);
    const fsBtn = this.makeToolBtn('Fullscreen (Shift+F)', '', actions.onToggleFullscreen);

    toolbar.append(this.labelsBtn, this.ladderBtn, this.codeBtn, this.tourBtn, helpBtn, fsBtn);
    titleRow.append(titleBlock, toolbar);

    const ribbon = document.createElement('div');
    ribbon.className = 'stage-ribbon';
    STAGES.forEach((stage) => {
      const tab = document.createElement('div');
      tab.className = `stage-tab ${stage.colorClass}`;
      tab.textContent = stage.name;
      this.stageEls.push(tab);
      ribbon.appendChild(tab);
    });

    this.element.append(titleRow, ribbon);
  }

  private makeToolBtn(
    label: string,
    extraClass: string,
    onClick: () => void
  ): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `tool-btn ${extraClass}`.trim();
    btn.textContent = label;
    btn.addEventListener('click', onClick);
    return btn;
  }

  public update(stageIndex: number, fault: boolean): void {
    this.stageEls.forEach((el, idx) => {
      el.classList.toggle('is-active', idx === stageIndex && !fault);
      el.classList.toggle('is-fault', fault && idx === stageIndex);
    });
  }

  public setToggleStates(opts: {
    labels: boolean;
    ladder: boolean;
    code: boolean;
    tour: boolean;
  }): void {
    this.labelsBtn.classList.toggle('active', opts.labels);
    this.ladderBtn.classList.toggle('active', opts.ladder);
    this.codeBtn.classList.toggle('active', opts.code);
    this.tourBtn.classList.toggle('active', opts.tour);
    this.tourBtn.textContent = opts.tour ? 'Stop Tour (T)' : 'Guided Tour (T)';
  }
}

interface TraceSample {
  timeMs: number;
  values: [boolean, boolean, boolean, boolean, boolean, boolean];
}

const TRACE_CHANNELS: ReadonlyArray<{
  key: keyof PlcOutputs;
  label: string;
  color: string;
}> = [
  { key: 'Q_Conveyor', label: 'Q_Conveyor', color: '#38bdf8' },
  { key: 'Q_Clamp', label: 'Q_Clamp', color: '#fb923c' },
  { key: 'Q_RingPress', label: 'Q_RingPress', color: '#facc15' },
  { key: 'Q_PinInsert', label: 'Q_PinInsert', color: '#4ade80' },
  { key: 'Q_InspectTrig', label: 'Q_Inspect', color: '#c084fc' },
  { key: 'Q_Reject', label: 'Q_Reject', color: '#f87171' },
];

/**
 * 20-second logic-analyser timing chart rendered onto an HTML5 Canvas.
 */
export class TimingChart {
  public readonly element: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private samples: TraceSample[] = [];
  private lastSampleTimeMs = -1000;
  private readonly windowMs = 20_000;

  constructor() {
    this.element = document.createElement('div');
    this.element.className = 'timing-chart-card';

    const header = document.createElement('div');
    header.className = 'timing-chart-header';
    header.innerHTML = `<span>PLC Output Timing Trace (20 s Logic Analyser)</span><span class="timing-legend">HIGH = 24V ON</span>`;

    this.canvas = document.createElement('canvas');
    this.canvas.width = 680;
    this.canvas.height = 132;
    this.ctx = this.canvas.getContext('2d')!;

    this.element.append(header, this.canvas);
  }

  public record(simTimeMs: number, outputs: Readonly<PlcOutputs>): void {
    // Sample every ~40ms of simulated time to keep array compact & crisp
    if (simTimeMs - this.lastSampleTimeMs < 40) return;
    this.lastSampleTimeMs = simTimeMs;

    this.samples.push({
      timeMs: simTimeMs,
      values: [
        outputs.Q_Conveyor,
        outputs.Q_Clamp,
        outputs.Q_RingPress,
        outputs.Q_PinInsert,
        outputs.Q_InspectTrig,
        outputs.Q_Reject,
      ],
    });

    const cutoff = simTimeMs - this.windowMs - 500;
    while (this.samples.length > 0 && this.samples[0].timeMs < cutoff) {
      this.samples.shift();
    }
  }

  public draw(currentSimTimeMs: number): void {
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const labelW = 84;
    const plotW = w - labelW - 8;

    ctx.fillStyle = '#0b1220';
    ctx.fillRect(0, 0, w, h);

    // Vertical time grid every 2 s
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1;
    for (let s = 0; s <= 20; s += 2) {
      const x = labelW + (s / 20) * plotW;
      ctx.beginPath();
      ctx.moveTo(x, 4);
      ctx.lineTo(x, h - 4);
      ctx.stroke();
    }

    const rowH = h / TRACE_CHANNELS.length;
    const startTime = currentSimTimeMs - this.windowMs;

    TRACE_CHANNELS.forEach((ch, chIdx) => {
      const baseY = chIdx * rowH + rowH - 5;
      const highY = chIdx * rowH + 5;

      // Label
      ctx.fillStyle = ch.color;
      ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText(ch.label, 6, chIdx * rowH + rowH * 0.65);

      // Baseline
      ctx.strokeStyle = '#1e293b';
      ctx.beginPath();
      ctx.moveTo(labelW, baseY);
      ctx.lineTo(labelW + plotW, baseY);
      ctx.stroke();

      if (this.samples.length === 0) return;

      ctx.strokeStyle = ch.color;
      ctx.lineWidth = 1.8;
      ctx.beginPath();

      let prevVal = false;
      let started = false;

      for (let i = 0; i < this.samples.length; i++) {
        const s = this.samples[i];
        const normX = Math.max(0, Math.min(1, (s.timeMs - startTime) / this.windowMs));
        const px = labelW + normX * plotW;
        const val = s.values[chIdx];
        const py = val ? highY : baseY;

        if (!started) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          if (val !== prevVal) {
            ctx.lineTo(px, prevVal ? highY : baseY);
          }
          ctx.lineTo(px, py);
        }
        prevVal = val;
      }

      // Extend to right edge at current time
      ctx.lineTo(labelW + plotW, prevVal ? highY : baseY);
      ctx.stroke();
    });
  }
}

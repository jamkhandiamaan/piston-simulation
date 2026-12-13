import type { DefectInjectionType, NextPistonFaultQueue } from '../plant/types.ts';
import type { PlcDiagnostics, PlcMode } from '../plc/program.ts';

export interface HmiCallbacks {
  onButtonPress: (btn: 'start' | 'stop' | 'reset', pressed: boolean) => void;
  onToggleEStop: () => void;
  onModeChange: (mode: PlcMode) => void;
  onSpeedChange: (speed: number) => void;
  onInjectFault: (type: DefectInjectionType) => void;
  onRandomDefectRateChange: (rate: number) => void;
  onResetCounters: () => void;
}

export class HmiPanel {
  public readonly element: HTMLElement;

  private readonly stepNumEl: HTMLElement;
  private readonly stepNameEl: HTMLElement;
  private readonly statusPillEl: HTMLElement;
  private readonly okCountEl: HTMLElement;
  private readonly ngCountEl: HTMLElement;
  private readonly yieldEl: HTMLElement;
  private readonly lastCycleEl: HTMLElement;
  private readonly avgCycleEl: HTMLElement;
  private readonly throughputEl: HTMLElement;
  private readonly watchdogBarEl: HTMLElement;
  private readonly alarmListEl: HTMLElement;
  private readonly estopBtn: HTMLButtonElement;
  private readonly autoBtn: HTMLButtonElement;
  private readonly singleBtn: HTMLButtonElement;
  private readonly speedBtns = new Map<number, HTMLButtonElement>();
  private readonly faultBtns = new Map<DefectInjectionType, HTMLButtonElement>();
  private readonly randomToggle: HTMLInputElement;
  private readonly randomSlider: HTMLInputElement;
  private readonly randomValueEl: HTMLElement;

  private lastAlarmSignature = '';

  constructor(callbacks: HmiCallbacks) {
    this.element = document.createElement('aside');
    this.element.className = 'panel hmi-panel';

    const header = document.createElement('div');
    header.className = 'panel-header';
    header.innerHTML = `<span>Operator HMI</span><span class="badge-chip hmi-chip">TP700 Touch</span>`;
    this.element.appendChild(header);

    const body = document.createElement('div');
    body.className = 'hmi-scroll';

    // 1. Live step + status card
    const statusCard = document.createElement('div');
    statusCard.className = 'hmi-card';
    statusCard.innerHTML = `
      <div class="hmi-step-row">
        <div>
          <div class="hmi-label">ACTIVE STEP</div>
          <div class="hmi-step-val"><span id="hmi-step-num">0</span> &middot; <span id="hmi-step-name">IDLE</span></div>
        </div>
        <span id="hmi-status-pill" class="status-pill idle">IDLE</span>
      </div>
      <div class="watchdog-wrap" title="Step Watchdog Timer (8.0 s limit)">
        <div class="watchdog-fill" id="hmi-watchdog-bar"></div>
      </div>
    `;
    body.appendChild(statusCard);

    this.stepNumEl = statusCard.querySelector('#hmi-step-num')!;
    this.stepNameEl = statusCard.querySelector('#hmi-step-name')!;
    this.statusPillEl = statusCard.querySelector('#hmi-status-pill')!;
    this.watchdogBarEl = statusCard.querySelector('#hmi-watchdog-bar')!;

    // 2. Pushbuttons + E-Stop
    const controlsCard = document.createElement('div');
    controlsCard.className = 'hmi-card';
    const pbGrid = document.createElement('div');
    pbGrid.className = 'pb-grid';

    const startBtn = this.makeMomentaryBtn('START', 'pb-btn pb-start', (p) =>
      callbacks.onButtonPress('start', p)
    );
    const stopBtn = this.makeMomentaryBtn('STOP', 'pb-btn pb-stop', (p) =>
      callbacks.onButtonPress('stop', p)
    );
    const resetBtn = this.makeMomentaryBtn('RESET', 'pb-btn pb-reset', (p) =>
      callbacks.onButtonPress('reset', p)
    );

    this.estopBtn = document.createElement('button');
    this.estopBtn.type = 'button';
    this.estopBtn.className = 'estop-btn';
    this.estopBtn.innerHTML = `<span class="estop-cap">E-STOP</span><span class="estop-sub">PUSH / RELEASE</span>`;
    this.estopBtn.addEventListener('click', callbacks.onToggleEStop);

    pbGrid.append(startBtn, stopBtn, resetBtn);
    controlsCard.append(pbGrid, this.estopBtn);
    body.appendChild(controlsCard);

    // 3. Mode & Simulation Speed
    const modeCard = document.createElement('div');
    modeCard.className = 'hmi-card';

    const modeRow = document.createElement('div');
    modeRow.className = 'hmi-row-between';
    const modeLabel = document.createElement('span');
    modeLabel.className = 'hmi-label';
    modeLabel.textContent = 'CYCLE MODE';

    const modeGroup = document.createElement('div');
    modeGroup.className = 'seg-group';
    this.autoBtn = document.createElement('button');
    this.autoBtn.type = 'button';
    this.autoBtn.className = 'seg-btn active';
    this.autoBtn.textContent = 'Auto';
    this.autoBtn.addEventListener('click', () => callbacks.onModeChange('AUTO'));

    this.singleBtn = document.createElement('button');
    this.singleBtn.type = 'button';
    this.singleBtn.className = 'seg-btn';
    this.singleBtn.textContent = 'Single';
    this.singleBtn.addEventListener('click', () => callbacks.onModeChange('SINGLE'));

    modeGroup.append(this.autoBtn, this.singleBtn);
    modeRow.append(modeLabel, modeGroup);

    const speedRow = document.createElement('div');
    speedRow.className = 'hmi-row-between';
    speedRow.style.marginTop = '8px';
    const speedLabel = document.createElement('span');
    speedLabel.className = 'hmi-label';
    speedLabel.textContent = 'SIM SPEED';

    const speedGroup = document.createElement('div');
    speedGroup.className = 'seg-group';
    for (const sp of [0.5, 1, 2, 4]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = sp === 1 ? 'seg-btn active' : 'seg-btn';
      btn.textContent = `×${sp}`;
      btn.addEventListener('click', () => callbacks.onSpeedChange(sp));
      this.speedBtns.set(sp, btn);
      speedGroup.appendChild(btn);
    }
    speedRow.append(speedLabel, speedGroup);
    modeCard.append(modeRow, speedRow);
    body.appendChild(modeCard);

    // 4. Production KPIs
    const kpiCard = document.createElement('div');
    kpiCard.className = 'hmi-card';
    kpiCard.innerHTML = `
      <div class="hmi-row-between" style="margin-bottom:6px">
        <span class="hmi-label">PRODUCTION METRICS</span>
        <button type="button" class="mini-link-btn" id="hmi-clear-counts">Clear</button>
      </div>
      <div class="kpi-grid">
        <div class="kpi-box kpi-ok"><span class="kpi-title">OK Parts</span><span class="kpi-val" id="kpi-ok">0</span></div>
        <div class="kpi-box kpi-ng"><span class="kpi-title">NG Parts</span><span class="kpi-val" id="kpi-ng">0</span></div>
        <div class="kpi-box"><span class="kpi-title">Yield</span><span class="kpi-val" id="kpi-yield">100.0%</span></div>
        <div class="kpi-box"><span class="kpi-title">Throughput</span><span class="kpi-val" id="kpi-tph">0 /hr</span></div>
        <div class="kpi-box"><span class="kpi-title">Last Cycle</span><span class="kpi-val" id="kpi-last">0.0 s</span></div>
        <div class="kpi-box"><span class="kpi-title">Avg Cycle</span><span class="kpi-val" id="kpi-avg">0.0 s</span></div>
      </div>
    `;
    kpiCard.querySelector('#hmi-clear-counts')!.addEventListener('click', callbacks.onResetCounters);
    body.appendChild(kpiCard);

    this.okCountEl = kpiCard.querySelector('#kpi-ok')!;
    this.ngCountEl = kpiCard.querySelector('#kpi-ng')!;
    this.yieldEl = kpiCard.querySelector('#kpi-yield')!;
    this.throughputEl = kpiCard.querySelector('#kpi-tph')!;
    this.lastCycleEl = kpiCard.querySelector('#kpi-last')!;
    this.avgCycleEl = kpiCard.querySelector('#kpi-avg')!;

    // 5. Fault & Defect Injection (Next Piston Only)
    const faultCard = document.createElement('div');
    faultCard.className = 'hmi-card';
    faultCard.innerHTML = `<div class="hmi-label" style="margin-bottom:6px">INJECT FAULT / DEFECT (NEXT PISTON)</div>`;

    const faultGrid = document.createElement('div');
    faultGrid.className = 'fault-grid';
    const defs: Array<{ type: DefectInjectionType; label: string }> = [
      { type: 'missingRing', label: 'Missing ring' },
      { type: 'missingPin', label: 'Missing gudgeon pin' },
      { type: 'conveyorJam', label: 'Conveyor jam' },
      { type: 'clampSensorFail', label: 'Clamp sensor fail' },
    ];
    for (const d of defs) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'fault-btn';
      btn.textContent = d.label;
      btn.addEventListener('click', () => callbacks.onInjectFault(d.type));
      this.faultBtns.set(d.type, btn);
      faultGrid.appendChild(btn);
    }

    const randRow = document.createElement('div');
    randRow.className = 'rand-defect-row';
    randRow.innerHTML = `
      <label class="rand-label">
        <input type="checkbox" id="rand-defect-chk" />
        <span>Random defects</span>
      </label>
      <input type="range" id="rand-defect-slider" min="0" max="30" step="1" value="10" disabled />
      <span id="rand-defect-val" class="rand-val">0%</span>
    `;
    this.randomToggle = randRow.querySelector('#rand-defect-chk')!;
    this.randomSlider = randRow.querySelector('#rand-defect-slider')!;
    this.randomValueEl = randRow.querySelector('#rand-defect-val')!;

    const syncRandom = () => {
      const enabled = this.randomToggle.checked;
      this.randomSlider.disabled = !enabled;
      const pct = enabled ? Number(this.randomSlider.value) : 0;
      this.randomValueEl.textContent = `${pct}%`;
      callbacks.onRandomDefectRateChange(pct / 100);
    };
    this.randomToggle.addEventListener('change', syncRandom);
    this.randomSlider.addEventListener('input', syncRandom);

    faultCard.append(faultGrid, randRow);
    body.appendChild(faultCard);

    // 6. Alarm list with timestamps
    const alarmCard = document.createElement('div');
    alarmCard.className = 'hmi-card';
    alarmCard.innerHTML = `<div class="hmi-label" style="margin-bottom:5px">ALARMS &amp; EVENTS</div>`;
    this.alarmListEl = document.createElement('div');
    this.alarmListEl.className = 'alarm-list';
    this.alarmListEl.innerHTML = `<div class="alarm-empty">No alarms</div>`;
    alarmCard.appendChild(this.alarmListEl);
    body.appendChild(alarmCard);

    this.element.appendChild(body);
  }

  private makeMomentaryBtn(
    label: string,
    className: string,
    onState: (pressed: boolean) => void
  ): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = className;
    btn.textContent = label;
    btn.addEventListener('pointerdown', () => onState(true));
    btn.addEventListener('pointerup', () => onState(false));
    btn.addEventListener('pointerleave', () => onState(false));
    btn.addEventListener('pointercancel', () => onState(false));
    return btn;
  }

  public update(
    diag: PlcDiagnostics,
    estopActive: boolean,
    simSpeed: number,
    faultQueue: NextPistonFaultQueue
  ): void {
    this.stepNumEl.textContent = String(diag.step);
    this.stepNameEl.textContent = diag.stepName;

    if (diag.fault) {
      this.statusPillEl.textContent = 'FAULT';
      this.statusPillEl.className = 'status-pill fault';
    } else if (diag.stopLatched) {
      this.statusPillEl.textContent = 'STOPPING';
      this.statusPillEl.className = 'status-pill stopping';
    } else if (diag.step >= 10) {
      this.statusPillEl.textContent = 'RUNNING';
      this.statusPillEl.className = 'status-pill run';
    } else {
      this.statusPillEl.textContent = 'IDLE';
      this.statusPillEl.className = 'status-pill idle';
    }

    const wdRatio = Math.min(1, diag.watchdogEtMs / diag.watchdogPtMs);
    this.watchdogBarEl.style.width = `${(wdRatio * 100).toFixed(1)}%`;
    this.watchdogBarEl.classList.toggle('danger', wdRatio > 0.65);

    this.estopBtn.classList.toggle('latched', estopActive);
    this.autoBtn.classList.toggle('active', diag.mode === 'AUTO');
    this.singleBtn.classList.toggle('active', diag.mode === 'SINGLE');

    for (const [sp, btn] of this.speedBtns) {
      btn.classList.toggle('active', Math.abs(sp - simSpeed) < 0.01);
    }

    for (const [type, btn] of this.faultBtns) {
      btn.classList.toggle('queued', faultQueue[type]);
    }

    const total = diag.okCount + diag.ngCount;
    const yieldPct = total > 0 ? (diag.okCount / total) * 100 : 100;
    this.okCountEl.textContent = String(diag.okCount);
    this.ngCountEl.textContent = String(diag.ngCount);
    this.yieldEl.textContent = `${yieldPct.toFixed(1)}%`;
    this.throughputEl.textContent = `${Math.round(diag.throughputPerHour)} /hr`;
    this.lastCycleEl.textContent = `${(diag.lastCycleTimeMs / 1000).toFixed(1)} s`;
    this.avgCycleEl.textContent = `${(diag.avgCycleTimeMs / 1000).toFixed(1)} s`;

    const sig = diag.alarms.map((a) => `${a.id}:${a.active}`).join('|');
    if (sig !== this.lastAlarmSignature) {
      this.lastAlarmSignature = sig;
      if (diag.alarms.length === 0) {
        this.alarmListEl.innerHTML = `<div class="alarm-empty">No alarms</div>`;
      } else {
        this.alarmListEl.innerHTML = diag.alarms
          .slice(0, 6)
          .map((a) => {
            const sec = (a.timestampMs / 1000).toFixed(1);
            return `<div class="alarm-item ${a.active ? 'active' : 'cleared'}">
              <span class="alarm-ts">[${sec}s]</span> ${a.message}
            </div>`;
          })
          .join('');
      }
    }
  }
}

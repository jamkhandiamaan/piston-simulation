import type {
  ContactNode,
  LadderEvaluationSnapshot,
  LadderNode,
  LadderRung,
  OutputElement,
} from '../plc/ladder/types.ts';
import type { PlcStep } from '../plc/program.ts';

interface ContactBinding {
  el: HTMLElement;
  inWire: HTMLElement;
  outWire: HTMLElement;
  nodeId: string;
}

interface ParallelBinding {
  el: HTMLElement;
  leftBus: HTMLElement;
  rightBus: HTMLElement;
  nodeId: string;
}

interface RungBinding {
  rung: LadderRung;
  cardEl: HTMLElement;
  inWireEl: HTMLElement;
  outWireEl: HTMLElement;
  outputEl: HTMLElement;
  contacts: ContactBinding[];
  parallels: ParallelBinding[];
  timerValueEl?: HTMLElement;
  timerQEl?: HTMLElement;
  counterValueEl?: HTMLElement;
}

function createContactSvg(contactType: ContactNode['contactType']): string {
  if (contactType === 'NO') {
    return `<svg viewBox="0 0 36 22" class="ld-glyph" aria-hidden="true">
      <line x1="0" y1="11" x2="13" y2="11" class="ld-w-in"/>
      <line x1="13" y1="3" x2="13" y2="19" class="ld-bar"/>
      <line x1="23" y1="3" x2="23" y2="19" class="ld-bar"/>
      <line x1="23" y1="11" x2="36" y2="11" class="ld-w-out"/>
    </svg>`;
  }
  if (contactType === 'NC') {
    return `<svg viewBox="0 0 36 22" class="ld-glyph" aria-hidden="true">
      <line x1="0" y1="11" x2="13" y2="11" class="ld-w-in"/>
      <line x1="13" y1="3" x2="13" y2="19" class="ld-bar"/>
      <line x1="23" y1="3" x2="23" y2="19" class="ld-bar"/>
      <line x1="10" y1="18" x2="26" y2="4" class="ld-slash"/>
      <line x1="23" y1="11" x2="36" y2="11" class="ld-w-out"/>
    </svg>`;
  }
  return `<svg viewBox="0 0 36 22" class="ld-glyph" aria-hidden="true">
    <line x1="0" y1="11" x2="12" y2="11" class="ld-w-in"/>
    <line x1="12" y1="3" x2="12" y2="19" class="ld-bar"/>
    <text x="18" y="14.5" text-anchor="middle" class="ld-p-txt">P</text>
    <line x1="24" y1="3" x2="24" y2="19" class="ld-bar"/>
    <line x1="24" y1="11" x2="36" y2="11" class="ld-w-out"/>
  </svg>`;
}

function createCoilSvg(kind: 'COIL' | 'SET' | 'RESET'): string {
  const inner = kind === 'SET' ? 'S' : kind === 'RESET' ? 'R' : '';
  return `<svg viewBox="0 0 42 24" class="ld-coil-svg" aria-hidden="true">
    <line x1="0" y1="12" x2="9" y2="12" class="ld-w-in"/>
    <path d="M 14 3 A 9 9 0 0 0 14 21" fill="none" class="ld-bar"/>
    <path d="M 28 3 A 9 9 0 0 1 28 21" fill="none" class="ld-bar"/>
    ${inner ? `<text x="21" y="16" text-anchor="middle" class="ld-coil-txt">${inner}</text>` : ''}
    <line x1="33" y1="12" x2="42" y2="12" class="ld-w-out"/>
  </svg>`;
}

export class LadderPanel {
  public readonly element: HTMLElement;
  private readonly scrollContainer: HTMLElement;
  private readonly stepStatusEl: HTMLElement;
  private readonly followCheckbox: HTMLInputElement;
  private readonly rungBindings: RungBinding[] = [];

  private isOpen = false;
  private lastDrawMs = 0;
  private lastActiveStep: PlcStep = 0;

  constructor(rungs: ReadonlyArray<LadderRung>, onClose: () => void) {
    this.element = document.createElement('section');
    this.element.className = 'ladder-drawer';

    const header = document.createElement('div');
    header.className = 'code-drawer-header';

    const title = document.createElement('div');
    title.className = 'code-drawer-title';
    title.innerHTML = `<span>PLC Ladder Diagram — Live Execution (${rungs.length} Rungs, 10 ms Scan)</span>`;

    const actions = document.createElement('div');
    actions.className = 'code-drawer-actions';

    this.stepStatusEl = document.createElement('span');
    this.stepStatusEl.className = 'badge-chip';
    this.stepStatusEl.textContent = 'Step 0';

    const followLabel = document.createElement('label');
    followLabel.className = 'ld-follow-toggle';
    followLabel.innerHTML = `<input type="checkbox" checked /><span>Follow active step</span>`;
    this.followCheckbox = followLabel.querySelector('input')!;

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'tool-btn';
    closeBtn.textContent = 'Close (D)';
    closeBtn.addEventListener('click', onClose);

    actions.append(this.stepStatusEl, followLabel, closeBtn);
    header.append(title, actions);

    this.scrollContainer = document.createElement('div');
    this.scrollContainer.className = 'ld-scroll';

    for (const rung of rungs) {
      const binding = this.buildRungDom(rung);
      this.rungBindings.push(binding);
      this.scrollContainer.appendChild(binding.cardEl);
    }

    this.element.append(header, this.scrollContainer);
  }

  private buildRungDom(rung: LadderRung): RungBinding {
    const cardEl = document.createElement('div');
    cardEl.className = 'ld-rung';

    const head = document.createElement('div');
    head.className = 'ld-rung-head';

    const commentEl = document.createElement('span');
    commentEl.className = 'ld-rung-comment';
    commentEl.textContent = rung.comment;
    head.appendChild(commentEl);

    if (rung.stepOwner !== undefined) {
      const badge = document.createElement('span');
      badge.className = 'ld-step-badge';
      badge.textContent = `STEP ${rung.stepOwner}`;
      head.appendChild(badge);
    }

    const body = document.createElement('div');
    body.className = 'ld-rung-body';

    const leftRail = document.createElement('div');
    leftRail.className = 'ld-rail ld-rail-left';

    const inWireEl = document.createElement('div');
    inWireEl.className = 'ld-rail-tap energized';

    const networkWrap = document.createElement('div');
    networkWrap.className = 'ld-network';

    const contacts: ContactBinding[] = [];
    const parallels: ParallelBinding[] = [];
    networkWrap.appendChild(this.buildNodeDom(rung.network, contacts, parallels));

    const outWireEl = document.createElement('div');
    outWireEl.className = 'ld-wire-stretch';

    const outputBuild = this.buildOutputDom(rung.output);

    const rightRail = document.createElement('div');
    rightRail.className = 'ld-rail ld-rail-right';

    body.append(leftRail, inWireEl, networkWrap, outWireEl, outputBuild.el, rightRail);
    cardEl.append(head, body);

    return {
      rung,
      cardEl,
      inWireEl,
      outWireEl,
      outputEl: outputBuild.el,
      contacts,
      parallels,
      timerValueEl: outputBuild.timerValueEl,
      timerQEl: outputBuild.timerQEl,
      counterValueEl: outputBuild.counterValueEl,
    };
  }

  private buildNodeDom(
    node: LadderNode,
    contacts: ContactBinding[],
    parallels: ParallelBinding[]
  ): HTMLElement {
    if (node.kind === 'CONTACT') {
      const el = document.createElement('div');
      el.className = 'ld-contact';
      el.innerHTML = `
        <div class="ld-tag">${node.label ?? node.operand}</div>
        <div class="ld-contact-row">
          <span class="ld-wire-seg ld-c-in"></span>
          ${createContactSvg(node.contactType)}
          <span class="ld-wire-seg ld-c-out"></span>
        </div>
      `;
      const inWire = el.querySelector('.ld-c-in') as HTMLElement;
      const outWire = el.querySelector('.ld-c-out') as HTMLElement;
      contacts.push({ el, inWire, outWire, nodeId: node.id });
      return el;
    }

    if (node.kind === 'SERIES') {
      const el = document.createElement('div');
      el.className = 'ld-series';
      for (const child of node.nodes) {
        el.appendChild(this.buildNodeDom(child, contacts, parallels));
      }
      return el;
    }

    // PARALLEL (OR branches)
    const el = document.createElement('div');
    el.className = 'ld-parallel';

    const leftBus = document.createElement('div');
    leftBus.className = 'ld-p-bus ld-p-bus-left';

    const branchesCol = document.createElement('div');
    branchesCol.className = 'ld-p-branches';
    for (const branch of node.branches) {
      const row = document.createElement('div');
      row.className = 'ld-p-branch';
      row.appendChild(this.buildNodeDom(branch, contacts, parallels));
      branchesCol.appendChild(row);
    }

    const rightBus = document.createElement('div');
    rightBus.className = 'ld-p-bus ld-p-bus-right';

    el.append(leftBus, branchesCol, rightBus);
    parallels.push({ el, leftBus, rightBus, nodeId: node.id });
    return el;
  }

  private buildOutputDom(output: OutputElement): {
    el: HTMLElement;
    timerValueEl?: HTMLElement;
    timerQEl?: HTMLElement;
    counterValueEl?: HTMLElement;
  } {
    if (output.kind === 'COIL' || output.kind === 'SET' || output.kind === 'RESET') {
      const el = document.createElement('div');
      el.className = 'ld-coil';
      el.innerHTML = `
        <div class="ld-tag ld-out-tag">${output.target}</div>
        ${createCoilSvg(output.kind)}
      `;
      return { el };
    }

    if (output.kind === 'TIMER') {
      const el = document.createElement('div');
      el.className = 'ld-fb-box ld-timer-box';
      el.innerHTML = `
        <div class="ld-fb-head"><span>${output.timerType}</span><span>${output.name}</span></div>
        <div class="ld-fb-row"><span>PT</span><span>${output.ptMs} ms</span></div>
        <div class="ld-fb-row"><span>ET</span><span class="ld-et-val">0 ms</span></div>
        <div class="ld-fb-row"><span>Q</span><span class="ld-q-dot"></span></div>
      `;
      return {
        el,
        timerValueEl: el.querySelector('.ld-et-val') as HTMLElement,
        timerQEl: el.querySelector('.ld-q-dot') as HTMLElement,
      };
    }

    const el = document.createElement('div');
    el.className = 'ld-fb-box ld-counter-box';
    el.innerHTML = `
      <div class="ld-fb-head"><span>CTU</span><span>${output.name}</span></div>
      <div class="ld-fb-row"><span>PV</span><span>${output.pv}</span></div>
      <div class="ld-fb-row"><span>CV</span><span class="ld-cv-val">0</span></div>
    `;
    return {
      el,
      counterValueEl: el.querySelector('.ld-cv-val') as HTMLElement,
    };
  }

  public setOpen(open: boolean): void {
    this.isOpen = open;
    this.element.classList.toggle('open', open);
    if (open) {
      this.lastDrawMs = 0; // force immediate refresh on open
      this.scrollToActiveStep();
    }
  }

  public update(
    snapshot: LadderEvaluationSnapshot,
    activeStep: PlcStep,
    nowMs: number
  ): void {
    const stepChanged = activeStep !== this.lastActiveStep;
    this.lastActiveStep = activeStep;

    if (!this.isOpen) return;

    // Throttle ladder redraws to <= 20 Hz (every 50 ms) for steady 60 fps
    if (!stepChanged && nowMs - this.lastDrawMs < 50) return;
    this.lastDrawMs = nowMs;

    this.stepStatusEl.textContent = `Step ${activeStep}`;

    for (const rb of this.rungBindings) {
      const isActiveStepRung = rb.rung.stepOwner === activeStep;
      rb.cardEl.classList.toggle('active-rung', isActiveStepRung);

      for (const cb of rb.contacts) {
        const inPow = snapshot.incomingNodes.get(cb.nodeId) ?? false;
        const outPow = snapshot.energizedNodes.get(cb.nodeId) ?? false;
        cb.inWire.classList.toggle('energized', inPow);
        cb.outWire.classList.toggle('energized', outPow);
        cb.el.classList.toggle('energized', outPow);
      }

      for (const pb of rb.parallels) {
        const inPow = snapshot.incomingNodes.get(pb.nodeId) ?? false;
        const outPow = snapshot.energizedNodes.get(pb.nodeId) ?? false;
        pb.leftBus.classList.toggle('energized', inPow);
        pb.rightBus.classList.toggle('energized', outPow);
      }

      const netOut = snapshot.energizedNodes.get(rb.rung.network.id) ?? false;
      const rungOut = snapshot.rungOutputs.get(rb.rung.number) ?? false;
      rb.outWireEl.classList.toggle('energized', netOut);
      rb.outputEl.classList.toggle('energized', rungOut);

      if (rb.rung.output.kind === 'TIMER' && rb.timerValueEl && rb.timerQEl) {
        const t = snapshot.timers[rb.rung.output.name];
        if (t) {
          rb.timerValueEl.textContent = `${Math.round(t.etMs)} ms`;
          rb.timerQEl.classList.toggle('on', t.Q);
        }
      } else if (rb.rung.output.kind === 'COUNTER' && rb.counterValueEl) {
        const c = snapshot.counters[rb.rung.output.name];
        if (c) {
          rb.counterValueEl.textContent = String(c.cv);
        }
      }
    }

    if (stepChanged && this.followCheckbox.checked) {
      this.scrollToActiveStep();
    }
  }

  private scrollToActiveStep(): void {
    const target = this.rungBindings.find((rb) => rb.rung.stepOwner === this.lastActiveStep);
    if (target) {
      target.cardEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }
}

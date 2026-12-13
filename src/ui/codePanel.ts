import { CODESYS_ST_SOURCE, parseStLines, type StLine } from '../plc/stSource.ts';

export class CodePanel {
  public readonly element: HTMLElement;
  private readonly linesContainer: HTMLElement;
  private readonly lineEls: Array<{ el: HTMLElement; meta: StLine }> = [];
  private lastHighlightedStep = -1;
  private isOpen = false;

  constructor(onClose: () => void) {
    this.element = document.createElement('section');
    this.element.className = 'code-drawer';

    const header = document.createElement('div');
    header.className = 'code-drawer-header';

    const title = document.createElement('div');
    title.className = 'code-drawer-title';
    title.innerHTML = `<span>PLC Program — IEC 61131-3 Structured Text (CODESYS V3.5 Compatible)</span>`;

    const actions = document.createElement('div');
    actions.className = 'code-drawer-actions';

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'tool-btn';
    copyBtn.textContent = 'Copy ST';
    copyBtn.addEventListener('click', () => {
      navigator.clipboard?.writeText(CODESYS_ST_SOURCE).then(() => {
        copyBtn.textContent = 'Copied!';
        setTimeout(() => {
          copyBtn.textContent = 'Copy ST';
        }, 1200);
      });
    });

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'tool-btn';
    closeBtn.textContent = 'Close (P)';
    closeBtn.addEventListener('click', onClose);

    actions.append(copyBtn, closeBtn);
    header.append(title, actions);

    this.linesContainer = document.createElement('div');
    this.linesContainer.className = 'code-lines';

    const parsed = parseStLines();
    for (const line of parsed) {
      const row = document.createElement('div');
      row.className = 'code-line';

      const num = document.createElement('span');
      num.className = 'code-ln';
      num.textContent = String(line.lineNumber).padStart(3, ' ');

      const code = document.createElement('span');
      code.className = 'code-txt';
      code.textContent = line.text || ' ';

      row.append(num, code);
      this.linesContainer.appendChild(row);
      this.lineEls.push({ el: row, meta: line });
    }

    this.element.append(header, this.linesContainer);
  }

  public setOpen(open: boolean): void {
    this.isOpen = open;
    this.element.classList.toggle('open', open);
    if (open) {
      this.scrollToActiveStep();
    }
  }

  public update(activeStep: number): void {
    if (activeStep === this.lastHighlightedStep) return;
    this.lastHighlightedStep = activeStep;

    for (const item of this.lineEls) {
      item.el.classList.toggle('active-step', item.meta.stepOwner === activeStep);
    }

    if (this.isOpen) {
      this.scrollToActiveStep();
    }
  }

  private scrollToActiveStep(): void {
    const firstActive = this.lineEls.find((l) => l.meta.stepOwner === this.lastHighlightedStep);
    if (firstActive) {
      firstActive.el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }
}

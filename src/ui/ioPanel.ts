import {
  INPUT_DESCRIPTORS,
  OUTPUT_DESCRIPTORS,
  type PlcInputs,
  type PlcOutputs,
} from '../plc/io.ts';

interface RowRef {
  led: HTMLElement;
  row: HTMLElement;
  lastVal: boolean;
  flashUntilMs: number;
}

export class IoPanel {
  public readonly element: HTMLElement;
  private readonly inputRows = new Map<keyof PlcInputs, RowRef>();
  private readonly outputRows = new Map<keyof PlcOutputs, RowRef>();

  constructor() {
    this.element = document.createElement('aside');
    this.element.className = 'panel io-panel';

    const title = document.createElement('div');
    title.className = 'panel-header';
    title.innerHTML = `<span>PLC I/O Monitor</span><span class="badge-chip">10 ms scan</span>`;
    this.element.appendChild(title);

    const scroll = document.createElement('div');
    scroll.className = 'io-scroll';

    // Inputs group
    const inHeader = document.createElement('div');
    inHeader.className = 'io-group-title';
    inHeader.textContent = 'INPUTS (Plant → PLC)';
    scroll.appendChild(inHeader);

    for (const desc of INPUT_DESCRIPTORS) {
      const { row, led } = this.createRow(desc.address, desc.name, desc.meaning, Boolean(desc.nc));
      this.inputRows.set(desc.name, { led, row, lastVal: false, flashUntilMs: 0 });
      scroll.appendChild(row);
    }

    // Outputs group
    const outHeader = document.createElement('div');
    outHeader.className = 'io-group-title';
    outHeader.textContent = 'OUTPUTS (PLC → Plant)';
    scroll.appendChild(outHeader);

    for (const desc of OUTPUT_DESCRIPTORS) {
      const { row, led } = this.createRow(desc.address, desc.name, desc.meaning, false);
      this.outputRows.set(desc.name, { led, row, lastVal: false, flashUntilMs: 0 });
      scroll.appendChild(row);
    }

    this.element.appendChild(scroll);
  }

  private createRow(
    address: string,
    name: string,
    meaning: string,
    isNc: boolean
  ): { row: HTMLElement; led: HTMLElement } {
    const row = document.createElement('div');
    row.className = 'io-row';
    row.title = meaning;

    const led = document.createElement('span');
    led.className = 'io-led';

    const addrEl = document.createElement('span');
    addrEl.className = 'io-addr';
    addrEl.textContent = address;

    const nameEl = document.createElement('span');
    nameEl.className = 'io-name';
    nameEl.textContent = name;

    row.append(led, addrEl, nameEl);
    if (isNc) {
      const ncBadge = document.createElement('span');
      ncBadge.className = 'io-nc';
      ncBadge.textContent = 'NC';
      row.appendChild(ncBadge);
    }

    return { row, led };
  }

  public update(
    inputs: Readonly<PlcInputs>,
    outputs: Readonly<PlcOutputs>,
    nowMs: number
  ): void {
    for (const [key, ref] of this.inputRows) {
      const val = inputs[key];
      if (val !== ref.lastVal) {
        ref.lastVal = val;
        ref.led.classList.toggle('on', val);
        ref.row.classList.toggle('active-io', val);
      }
    }

    for (const [key, ref] of this.outputRows) {
      const val = outputs[key];
      if (val !== ref.lastVal) {
        ref.lastVal = val;
        ref.led.classList.toggle('on', val);
        ref.row.classList.toggle('active-io', val);
        ref.flashUntilMs = nowMs + 280;
        ref.row.classList.add('flash-change');
      } else if (ref.flashUntilMs > 0 && nowMs >= ref.flashUntilMs) {
        ref.flashUntilMs = 0;
        ref.row.classList.remove('flash-change');
      }
    }
  }
}

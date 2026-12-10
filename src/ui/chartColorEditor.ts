import { DEFAULT_CHART_COLORS } from '../styles/theme';
import type { ChartColorSettings } from '../types';
import { isValidHexInput, normalizeHexColor } from '../utils/appearance';
import { isColorKey } from '../utils/validation';

type ColorKey = keyof ChartColorSettings;

const COLOR_KEYS: readonly ColorKey[] = [
  'canvasBg',
  'upBody',
  'downBody',
  'upBorder',
  'downBorder',
  'upWick',
  'downWick',
] as const;

interface ColorControlRefs {
  swatch: HTMLElement | null;
  colorInput: HTMLInputElement | null;
  hexInput: HTMLInputElement | null;
}

export interface ChartColorEditorCallbacks {
  onChange: (colors: ChartColorSettings, commit: boolean) => void;
  onReset: () => void;
  onOpenChange: (isOpen: boolean) => void;
}

const CANDLE_ROWS: Array<{
  label: string;
  upKey: ColorKey;
  downKey: ColorKey;
}> = [
  { label: 'Body', upKey: 'upBody', downKey: 'downBody' },
  { label: 'Border', upKey: 'upBorder', downKey: 'downBorder' },
  { label: 'Wick', upKey: 'upWick', downKey: 'downWick' },
];

export class ChartColorEditor {
  private root: HTMLElement;
  private cb: ChartColorEditorCallbacks;
  private colors: ChartColorSettings;
  private openState = false;
  private controlRefs = new Map<ColorKey, ColorControlRefs>();
  private docClickHandler: (e: MouseEvent) => void;

  constructor(
    root: HTMLElement,
    initialColors: ChartColorSettings,
    cb: ChartColorEditorCallbacks
  ) {
    this.root = root;
    this.colors = { ...initialColors };
    this.cb = cb;

    this.mount();

    this.docClickHandler = (e: MouseEvent) => {
      if (!this.openState) return;
      const target = e.target instanceof Element ? e.target : null;
      if (!target) return;
      if (this.root.contains(target)) return;
      if (target.closest('[data-action="toggle-colors"]')) return;
      this.close();
    };
    document.addEventListener('click', this.docClickHandler);
  }

  isOpen(): boolean {
    return this.openState;
  }

  open(): void {
    if (this.openState) return;
    this.openState = true;
    this.root.classList.add('is-open');
    this.root.setAttribute('aria-hidden', 'false');
    this.cb.onOpenChange(true);
  }

  close(): void {
    if (!this.openState) return;
    this.openState = false;
    this.root.classList.remove('is-open');
    this.root.setAttribute('aria-hidden', 'true');
    this.cb.onOpenChange(false);
  }

  toggle(): void {
    if (this.openState) {
      this.close();
    } else {
      this.open();
    }
  }

  setColors(colors: ChartColorSettings): void {
    this.colors = { ...colors };
    this.syncInputs();
  }

  private renderColorControl(key: ColorKey, ariaLabel: string): string {
    const val = this.colors[key];
    return `
      <div class="ce-control">
        <label class="ce-swatch-wrap" title="Pick ${ariaLabel}">
          <span class="ce-swatch" data-swatch-key="${key}" style="background:${val}"></span>
          <input
            type="color"
            class="ce-color-input"
            data-color-key="${key}"
            value="${val}"
            aria-label="${ariaLabel}"
          />
        </label>
        <input
          type="text"
          class="ce-hex-input"
          data-hex-key="${key}"
          value="${val}"
          maxlength="7"
          spellcheck="false"
          autocomplete="off"
          aria-label="${ariaLabel} hex"
        />
      </div>
    `;
  }

  private mount(): void {
    this.root.innerHTML = `
      <div class="ce-popover" role="dialog" aria-label="Chart colors">
        <div class="ce-header">
          <span class="ce-title">Chart Colors</span>
          <div class="ce-header-actions">
            <button type="button" class="ce-reset-btn" data-action="reset-colors" title="Reset to default colors">
              Reset
            </button>
            <button type="button" class="ce-close-btn" data-action="close-colors" aria-label="Close">
              ×
            </button>
          </div>
        </div>

        <div class="ce-section">
          <div class="ce-section-label">Canvas</div>
          <div class="ce-canvas-row">
            <span class="ce-row-label">Background</span>
            ${this.renderColorControl('canvasBg', 'Canvas background color')}
          </div>
        </div>

        <div class="ce-divider"></div>

        <div class="ce-section">
          <div class="ce-candle-head">
            <span class="ce-section-label">Candles</span>
            <span class="ce-col-label">Up</span>
            <span class="ce-col-label">Down</span>
          </div>
          <div class="ce-candle-grid">
            ${CANDLE_ROWS.map(
              (row) => `
                <div class="ce-candle-row">
                  <span class="ce-row-label">${row.label}</span>
                  ${this.renderColorControl(row.upKey, `Bullish ${row.label.toLowerCase()} color`)}
                  ${this.renderColorControl(row.downKey, `Bearish ${row.label.toLowerCase()} color`)}
                </div>
              `
            ).join('')}
          </div>
        </div>
      </div>
    `;

    this.cacheControlRefs();
    this.bindEvents();
  }

  private cacheControlRefs(): void {
    this.controlRefs.clear();
    for (const key of COLOR_KEYS) {
      this.controlRefs.set(key, {
        swatch: this.root.querySelector<HTMLElement>(`[data-swatch-key="${key}"]`),
        colorInput: this.root.querySelector<HTMLInputElement>(`[data-color-key="${key}"]`),
        hexInput: this.root.querySelector<HTMLInputElement>(`[data-hex-key="${key}"]`),
      });
    }
  }

  private bindEvents(): void {
    this.root.querySelector('[data-action="close-colors"]')?.addEventListener('click', () => {
      this.close();
    });

    this.root.querySelector('[data-action="reset-colors"]')?.addEventListener('click', () => {
      this.colors = { ...DEFAULT_CHART_COLORS };
      this.syncInputs();
      this.cb.onReset();
    });

    this.root.querySelectorAll<HTMLInputElement>('[data-color-key]').forEach((input) => {
      const key = input.dataset.colorKey;
      if (!isColorKey(key)) return;
      input.addEventListener('input', () => {
        this.applyKeyChange(key, input.value, false, 'color');
      });
      input.addEventListener('change', () => {
        this.applyKeyChange(key, input.value, true, 'color');
      });
    });

    this.root.querySelectorAll<HTMLInputElement>('[data-hex-key]').forEach((input) => {
      const key = input.dataset.hexKey;
      if (!isColorKey(key)) return;
      input.addEventListener('input', () => {
        if (isValidHexInput(input.value)) {
          this.applyKeyChange(key, input.value, false, 'hex');
        }
      });
      input.addEventListener('change', () => {
        if (isValidHexInput(input.value)) {
          this.applyKeyChange(key, input.value, true, 'hex');
        } else {
          input.value = this.colors[key];
        }
      });
      input.addEventListener('blur', () => {
        input.value = this.colors[key];
      });
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          this.close();
        } else if (e.key === 'Enter') {
          input.blur();
        }
      });
    });
  }

  private applyKeyChange(
    key: ColorKey,
    rawValue: string,
    commit: boolean,
    source: 'color' | 'hex'
  ): void {
    const normalized = normalizeHexColor(rawValue, this.colors[key]);
    if (normalized === this.colors[key] && !commit) return;

    this.colors = { ...this.colors, [key]: normalized };
    const refs = this.controlRefs.get(key);

    if (refs?.swatch) {
      refs.swatch.style.background = normalized;
    }

    if (source !== 'color' && refs?.colorInput && refs.colorInput.value !== normalized) {
      refs.colorInput.value = normalized;
    }

    if (source !== 'hex' && refs?.hexInput && refs.hexInput.value !== normalized) {
      refs.hexInput.value = normalized;
    }

    this.cb.onChange({ ...this.colors }, commit);
  }

  private syncInputs(): void {
    for (const key of COLOR_KEYS) {
      const val = this.colors[key];
      const refs = this.controlRefs.get(key);
      if (refs?.swatch) refs.swatch.style.background = val;
      if (refs?.colorInput && refs.colorInput.value !== val) refs.colorInput.value = val;
      if (refs?.hexInput && document.activeElement !== refs.hexInput) refs.hexInput.value = val;
    }
  }

  destroy(): void {
    document.removeEventListener('click', this.docClickHandler);
  }
}

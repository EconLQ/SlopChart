import type { DrawingToolId } from '../types';
import { isDrawingToolId } from '../utils/validation';

export interface LeftToolbarCallbacks {
  onSelectTool: (tool: DrawingToolId) => void;
  onResetZoom: () => void;
  onClearDrawings: () => void;
}

interface ToolItem {
  id: DrawingToolId;
  label: string;
  svg: string;
}

const TOOLS: ToolItem[] = [
  {
    id: 'cursor',
    label: 'Crosshair',
    svg: `<svg viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="1.5">
      <path d="M11 3v5M11 14v5M3 11h5M14 11h5" stroke-linecap="round"/>
      <circle cx="11" cy="11" r="1.4" fill="currentColor"/>
    </svg>`,
  },
  {
    id: 'segment',
    label: 'Trend Line',
    svg: `<svg viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="1.5">
      <path d="M5 17L17 5" stroke-linecap="round"/>
      <circle cx="5" cy="17" r="1.8" fill="var(--bg-chrome)"/>
      <circle cx="17" cy="5" r="1.8" fill="var(--bg-chrome)"/>
    </svg>`,
  },
  {
    id: 'horizontalStraightLine',
    label: 'Horizontal Line',
    svg: `<svg viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="1.5">
      <path d="M3 11h16" stroke-linecap="round"/>
      <circle cx="11" cy="11" r="1.8" fill="var(--bg-chrome)"/>
    </svg>`,
  },
  {
    id: 'rayLine',
    label: 'Ray',
    svg: `<svg viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="1.5">
      <path d="M5 16L18 4" stroke-linecap="round"/>
      <circle cx="5" cy="16" r="1.8" fill="var(--bg-chrome)"/>
      <path d="M14 4h4v4" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`,
  },
  {
    id: 'priceLine',
    label: 'Price Line',
    svg: `<svg viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="1.5">
      <path d="M4 11h14" stroke-dasharray="2.5 2.5" stroke-linecap="round"/>
      <rect x="13" y="8" width="6" height="6" rx="1" fill="var(--bg-chrome)"/>
    </svg>`,
  },
  {
    id: 'parallelStraightLine',
    label: 'Parallel Channel',
    svg: `<svg viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="1.5">
      <path d="M4 14L14 4M8 18L18 8" stroke-linecap="round"/>
      <circle cx="4" cy="14" r="1.5" fill="var(--bg-chrome)"/>
      <circle cx="14" cy="4" r="1.5" fill="var(--bg-chrome)"/>
      <circle cx="18" cy="8" r="1.5" fill="var(--bg-chrome)"/>
    </svg>`,
  },
  {
    id: 'fibonacciLine',
    label: 'Fib Retracement',
    svg: `<svg viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="1.4">
      <path d="M4 5h14M4 9h14M4 13h14M4 17h14" stroke-linecap="round"/>
      <circle cx="6" cy="5" r="1.4" fill="var(--bg-chrome)"/>
      <circle cx="16" cy="17" r="1.4" fill="var(--bg-chrome)"/>
    </svg>`,
  },
  {
    id: 'longPosition',
    label: 'Long Position',
    svg: `<svg viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="1.4">
      <rect x="4" y="3.5" width="14" height="8.5" rx="1" fill="var(--up)" fill-opacity="0.24" stroke="var(--up)"/>
      <rect x="4" y="12" width="14" height="6.5" rx="1" fill="var(--down)" fill-opacity="0.2" stroke="var(--down)"/>
      <path d="M3 12h16" stroke-linecap="round"/>
      <path d="M9 8.8L11 6.8L13 8.8" stroke="var(--up)" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="4" cy="12" r="1.5" fill="var(--bg-chrome)"/>
    </svg>`,
  },
  {
    id: 'shortPosition',
    label: 'Short Position',
    svg: `<svg viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="1.4">
      <rect x="4" y="3.5" width="14" height="6.5" rx="1" fill="var(--down)" fill-opacity="0.2" stroke="var(--down)"/>
      <rect x="4" y="10" width="14" height="8.5" rx="1" fill="var(--up)" fill-opacity="0.24" stroke="var(--up)"/>
      <path d="M3 10h16" stroke-linecap="round"/>
      <path d="M9 13.2L11 15.2L13 13.2" stroke="var(--up)" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="4" cy="10" r="1.5" fill="var(--bg-chrome)"/>
    </svg>`,
  },
  {
    id: 'simpleAnnotation',
    label: 'Text Note',
    svg: `<svg viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="1.6">
      <path d="M6 5h10M11 5v12M8.5 17h5" stroke-linecap="round"/>
    </svg>`,
  },
];

export class LeftToolbar {
  private root: HTMLElement;
  private cb: LeftToolbarCallbacks;
  private activeTool: DrawingToolId = 'cursor';
  private clickHandler: (e: MouseEvent) => void;

  constructor(root: HTMLElement, cb: LeftToolbarCallbacks) {
    this.root = root;
    this.cb = cb;
    this.clickHandler = (e: MouseEvent) => this.handleClick(e);
    this.root.addEventListener('click', this.clickHandler);
    this.render();
  }

  setActiveTool(tool: DrawingToolId): void {
    if (this.activeTool === tool) return;
    this.activeTool = tool;
    this.render();
  }

  private handleClick(e: MouseEvent): void {
    const target = e.target instanceof Element ? e.target : null;
    if (!target) return;

    const toolBtn = target.closest<HTMLButtonElement>('[data-tool]');
    if (toolBtn) {
      const tool = toolBtn.dataset.tool;
      if (isDrawingToolId(tool)) {
        this.activeTool = tool;
        this.render();
        this.cb.onSelectTool(tool);
      }
      return;
    }

    const actionBtn = target.closest<HTMLButtonElement>('[data-action]');
    if (!actionBtn) return;
    if (actionBtn.dataset.action === 'reset-zoom') {
      this.cb.onResetZoom();
    } else if (actionBtn.dataset.action === 'clear-drawings') {
      this.cb.onClearDrawings();
    }
  }

  private render(): void {
    this.root.innerHTML = `
      <div class="lt-tools">
        ${TOOLS.map(
          (tool) => `
            <button
              type="button"
              class="lt-btn ${this.activeTool === tool.id ? 'is-active' : ''}"
              data-tool="${tool.id}"
              title="${tool.label}"
              aria-label="${tool.label}"
            >
              ${tool.svg}
            </button>
          `
        ).join('')}
      </div>
      <div class="lt-divider"></div>
      <div class="lt-actions">
        <button type="button" class="lt-btn" data-action="reset-zoom" title="Reset chart zoom">
          <svg viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="1.5">
            <circle cx="10" cy="10" r="5.5"/>
            <path d="M14.2 14.2L18 18" stroke-linecap="round"/>
            <path d="M8 10h4M10 8v4" stroke-linecap="round"/>
          </svg>
        </button>
        <button type="button" class="lt-btn lt-btn-danger" data-action="clear-drawings" title="Remove all drawings">
          <svg viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="1.5">
            <path d="M5 7h12M9 7V5h4v2M7 7l.7 10.5a1 1 0 0 0 1 .9h4.6a1 1 0 0 0 1-.9L15 7" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </button>
      </div>
    `;
  }

  destroy(): void {
    this.root.removeEventListener('click', this.clickHandler);
  }
}

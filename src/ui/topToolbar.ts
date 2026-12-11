import { DEFAULT_CHART_COLORS } from '../styles/theme';
import {
  TIMEFRAMES,
  type CacheStats,
  type ChartColorSettings,
  type ChartVisualType,
  type IndicatorId,
  type ThemeMode,
  type Timeframe,
} from '../types';
import { escapeHtml } from '../utils/format';
import { isChartVisualType, isIndicatorId, isTimeframe } from '../utils/validation';

type ToolbarMenu = 'indicators' | 'style' | 'cache';

function isToolbarMenu(value: unknown): value is ToolbarMenu {
  return value === 'indicators' || value === 'style' || value === 'cache';
}

export interface TopToolbarCallbacks {
  onOpenSymbolSearch: () => void;
  onSelectTimeframe: (tf: Timeframe) => void;
  onSelectVisualType: (type: ChartVisualType) => void;
  onToggleIndicator: (id: IndicatorId) => void;
  onToggleColorEditor: () => void;
  onToggleTheme: () => void;
  onOpenMenu?: () => void;
  onRefresh: () => void;
  onClearCache: () => void;
}

const INDICATOR_OPTIONS: Array<{ id: IndicatorId; label: string; desc: string }> = [
  { id: 'EMA', label: 'EMA (20, 50)', desc: 'Exponential Moving Average' },
  { id: 'MA', label: 'MA (20, 50, 200)', desc: 'Simple Moving Average' },
  { id: 'BOLL', label: 'Bollinger Bands', desc: 'Volatility envelope' },
  { id: 'RSI', label: 'RSI (14)', desc: 'Relative Strength Index' },
  { id: 'MACD', label: 'MACD', desc: 'Moving Average Convergence' },
];

const VISUAL_OPTIONS: Array<{ id: ChartVisualType; label: string }> = [
  { id: 'candle_solid', label: 'Candles' },
  { id: 'candle_stroke', label: 'Hollow candles' },
  { id: 'area', label: 'Area' },
];

export class TopToolbar {
  private root: HTMLElement;
  private cb: TopToolbarCallbacks;
  private symbol = 'IWM';
  private timeframe: Timeframe = '1D';
  private visualType: ChartVisualType = 'candle_solid';
  private activeIndicators = new Set<IndicatorId>();
  private cacheStats: CacheStats = {
    candleEntries: 0,
    quoteEntries: 0,
    searchEntries: 0,
    sessionHits: 0,
    sessionMisses: 0,
  };
  private isLoading = false;
  private themeMode: ThemeMode = 'light';
  private chartColors: ChartColorSettings = { ...DEFAULT_CHART_COLORS };
  private isColorEditorOpen = false;
  private openMenu: ToolbarMenu | null = null;
  private previewRefs: {
    upBody: SVGElement | null;
    upWick: SVGElement | null;
    downBody: SVGElement | null;
    downWick: SVGElement | null;
  } | null = null;
  private cacheRefs: {
    totalLabel: HTMLElement | null;
    candles: HTMLElement | null;
    quotes: HTMLElement | null;
    searches: HTMLElement | null;
    session: HTMLElement | null;
  } | null = null;
  private rootClickHandler: (e: MouseEvent) => void;
  private docClickHandler: (e: MouseEvent) => void;

  constructor(root: HTMLElement, cb: TopToolbarCallbacks) {
    this.root = root;
    this.cb = cb;

    this.rootClickHandler = (e: MouseEvent) => this.handleRootClick(e);
    this.root.addEventListener('click', this.rootClickHandler);

    this.docClickHandler = (e: MouseEvent) => {
      if (this.openMenu && (!(e.target instanceof Node) || !this.root.contains(e.target))) {
        this.openMenu = null;
        this.render();
      }
    };
    document.addEventListener('click', this.docClickHandler);
    this.render();
  }

  update(state: {
    symbol?: string;
    timeframe?: Timeframe;
    visualType?: ChartVisualType;
    activeIndicators?: IndicatorId[];
    cacheStats?: CacheStats;
    isLoading?: boolean;
    themeMode?: ThemeMode;
    chartColors?: ChartColorSettings;
    isColorEditorOpen?: boolean;
  }): void {
    const onlyColorsChanged =
      state.chartColors !== undefined &&
      state.symbol === undefined &&
      state.timeframe === undefined &&
      state.visualType === undefined &&
      state.activeIndicators === undefined &&
      state.cacheStats === undefined &&
      state.isLoading === undefined &&
      state.themeMode === undefined &&
      state.isColorEditorOpen === undefined;

    const onlyCacheStatsChanged =
      state.cacheStats !== undefined &&
      state.symbol === undefined &&
      state.timeframe === undefined &&
      state.visualType === undefined &&
      state.activeIndicators === undefined &&
      state.isLoading === undefined &&
      state.themeMode === undefined &&
      state.chartColors === undefined &&
      state.isColorEditorOpen === undefined;

    if (state.symbol !== undefined) this.symbol = state.symbol;
    if (state.timeframe !== undefined) this.timeframe = state.timeframe;
    if (state.visualType !== undefined) this.visualType = state.visualType;
    if (state.activeIndicators !== undefined) {
      this.activeIndicators = new Set(state.activeIndicators);
    }
    if (state.cacheStats !== undefined) this.cacheStats = state.cacheStats;
    if (state.isLoading !== undefined) this.isLoading = state.isLoading;
    if (state.themeMode !== undefined) this.themeMode = state.themeMode;
    if (state.chartColors !== undefined) this.chartColors = { ...state.chartColors };
    if (state.isColorEditorOpen !== undefined) this.isColorEditorOpen = state.isColorEditorOpen;

    if (onlyColorsChanged) {
      this.patchColorPreview();
      return;
    }

    if (onlyCacheStatsChanged) {
      this.patchCacheStats();
      return;
    }

    this.render();
  }

  private patchColorPreview(): void {
    const refs = this.previewRefs;
    if (!refs) return;
    if (refs.upBody) {
      refs.upBody.setAttribute('fill', this.chartColors.upBody);
      refs.upBody.setAttribute('stroke', this.chartColors.upBorder);
    }
    if (refs.upWick) {
      refs.upWick.setAttribute('stroke', this.chartColors.upWick);
    }
    if (refs.downBody) {
      refs.downBody.setAttribute('fill', this.chartColors.downBody);
      refs.downBody.setAttribute('stroke', this.chartColors.downBorder);
    }
    if (refs.downWick) {
      refs.downWick.setAttribute('stroke', this.chartColors.downWick);
    }
  }

  private patchCacheStats(): void {
    const refs = this.cacheRefs;
    if (!refs) return;
    const totalCached =
      this.cacheStats.candleEntries +
      this.cacheStats.quoteEntries +
      this.cacheStats.searchEntries;
    if (refs.totalLabel) {
      refs.totalLabel.textContent = `IDB Cache (${totalCached})`;
    }
    if (refs.candles) refs.candles.textContent = String(this.cacheStats.candleEntries);
    if (refs.quotes) refs.quotes.textContent = String(this.cacheStats.quoteEntries);
    if (refs.searches) refs.searches.textContent = String(this.cacheStats.searchEntries);
    if (refs.session) {
      refs.session.textContent = `${this.cacheStats.sessionHits} / ${this.cacheStats.sessionMisses}`;
    }
  }

  private render(): void {
    const totalCached =
      this.cacheStats.candleEntries +
      this.cacheStats.quoteEntries +
      this.cacheStats.searchEntries;

    this.root.innerHTML = `
      <div class="tb-group tb-left">
        <button
          type="button"
          class="tb-symbol-btn"
          data-action="open-search"
          title="Search ticker (or just start typing letters)"
        >
          <svg class="tb-icon" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.6">
            <circle cx="8" cy="8" r="5.2" />
            <path d="M12 12l3.8 3.8" stroke-linecap="round" />
          </svg>
          <span class="tb-symbol-text">${escapeHtml(this.symbol)}</span>
          <span class="tb-symbol-placeholder">Search ticker</span>
        </button>

        <span class="tb-sep"></span>

        <div class="tb-timeframes" role="group" aria-label="Timeframe">
          ${TIMEFRAMES.map(
            (tf) => `
              <button
                type="button"
                class="tb-tf-btn ${tf === this.timeframe ? 'is-active' : ''}"
                data-tf="${tf}"
                title="Switch timeframe to ${tf} (or type a number)"
              >${tf}</button>
            `
          ).join('')}
        </div>

        <span class="tb-sep"></span>

        <div class="tb-dropdown">
          <button
            type="button"
            class="tb-btn ${this.openMenu === 'style' ? 'is-open' : ''}"
            data-menu="style"
            title="Chart style"
          >
            <svg class="tb-icon" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5">
              <path d="M5 3v12M5 6h0M13 4v10" stroke-linecap="round"/>
              <rect x="3.5" y="6" width="3" height="6" rx="0.5" fill="currentColor" />
              <rect x="11.5" y="7" width="3" height="5" rx="0.5" fill="none" />
            </svg>
            <span class="tb-btn-label">${VISUAL_OPTIONS.find((v) => v.id === this.visualType)?.label ?? 'Candles'}</span>
            <svg class="tb-caret" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5">
              <path d="M3 4.5L6 7.5L9 4.5" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </button>
          ${
            this.openMenu === 'style'
              ? `<div class="tb-popover">
                  ${VISUAL_OPTIONS.map(
                    (opt) => `
                      <button
                        type="button"
                        class="tb-pop-item ${opt.id === this.visualType ? 'is-selected' : ''}"
                        data-visual="${opt.id}"
                      >
                        <span>${opt.label}</span>
                        ${opt.id === this.visualType ? '<span class="tb-check">✓</span>' : ''}
                      </button>
                    `
                  ).join('')}
                </div>`
              : ''
          }
        </div>

        <span class="tb-sep"></span>

        <div class="tb-dropdown">
          <button
            type="button"
            class="tb-btn ${this.openMenu === 'indicators' ? 'is-open' : ''}"
            data-menu="indicators"
            title="Technical Indicators"
          >
            <svg class="tb-icon" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5">
              <path d="M2.5 13l4-5 3.5 3 5.5-7" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
            <span class="tb-btn-label">Indicators</span>
            ${
              this.activeIndicators.size > 0
                ? `<span class="tb-badge">${this.activeIndicators.size}</span>`
                : ''
            }
          </button>
          ${
            this.openMenu === 'indicators'
              ? `<div class="tb-popover tb-popover-wide">
                  <div class="tb-pop-header">Technical Indicators</div>
                  ${INDICATOR_OPTIONS.map((ind) => {
                    const active = this.activeIndicators.has(ind.id);
                    return `
                      <button
                        type="button"
                        class="tb-pop-item ${active ? 'is-selected' : ''}"
                        data-indicator="${ind.id}"
                      >
                        <div class="tb-pop-meta">
                          <span class="tb-pop-title">${ind.label}</span>
                          <span class="tb-pop-desc">${ind.desc}</span>
                        </div>
                        <span class="tb-check">${active ? '✓' : ''}</span>
                      </button>
                    `;
                  }).join('')}
                </div>`
              : ''
          }
        </div>
      </div>

      <div class="tb-group tb-right">
        <div class="tb-kbd-hint" title="Start typing letters to search a ticker, or digits to switch timeframe">
          <kbd>A-Z</kbd> Ticker &nbsp;·&nbsp; <kbd>0-9</kbd> Interval
        </div>

        <span class="tb-sep"></span>

        <button
          type="button"
          class="tb-btn tb-colors-btn ${this.isColorEditorOpen ? 'is-open' : ''}"
          data-action="toggle-colors"
          title="Customize candle & canvas colors"
          aria-expanded="${this.isColorEditorOpen}"
        >
          <svg class="tb-icon" viewBox="0 0 18 18" fill="none">
            <path
              data-preview="up-wick"
              d="M5.5 2.5v13"
              stroke="${this.chartColors.upWick}"
              stroke-width="1.4"
              stroke-linecap="round"
            />
            <rect
              data-preview="up-body"
              x="3.5"
              y="5"
              width="4"
              height="7"
              rx="0.7"
              fill="${this.chartColors.upBody}"
              stroke="${this.chartColors.upBorder}"
              stroke-width="1"
            />
            <path
              data-preview="down-wick"
              d="M12.5 3.5v12"
              stroke="${this.chartColors.downWick}"
              stroke-width="1.4"
              stroke-linecap="round"
            />
            <rect
              data-preview="down-body"
              x="10.5"
              y="6.5"
              width="4"
              height="6"
              rx="0.7"
              fill="${this.chartColors.downBody}"
              stroke="${this.chartColors.downBorder}"
              stroke-width="1"
            />
          </svg>
          <span class="tb-btn-label">Colors</span>
        </button>

        <button
          type="button"
          class="tb-icon-btn tb-theme-btn"
          data-action="toggle-theme"
          title="${this.themeMode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}"
          aria-label="${this.themeMode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}"
          aria-pressed="${this.themeMode === 'dark'}"
        >
          ${
            this.themeMode === 'dark'
              ? `<svg class="tb-icon" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.6">
                  <circle cx="9" cy="9" r="3.4" />
                  <path d="M9 2v1.6M9 14.4V16M2 9h1.6M14.4 9H16M4.05 4.05l1.13 1.13M12.82 12.82l1.13 1.13M13.95 4.05l-1.13 1.13M5.18 12.82l-1.13 1.13" stroke-linecap="round" />
                </svg>`
              : `<svg class="tb-icon" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.6">
                  <path d="M14.7 10.6A5.8 5.8 0 0 1 7.4 3.3a5.8 5.8 0 1 0 7.3 7.3Z" stroke-linecap="round" stroke-linejoin="round" />
                </svg>`
          }
        </button>

        <span class="tb-sep"></span>

        <div class="tb-dropdown">
          <button
            type="button"
            class="tb-btn tb-cache-btn ${this.openMenu === 'cache' ? 'is-open' : ''}"
            data-menu="cache"
            title="IndexedDB local cache stats"
          >
            <span class="tb-cache-dot"></span>
            <span class="tb-btn-label" data-cache-total>IDB Cache (${totalCached})</span>
          </button>
          ${
            this.openMenu === 'cache'
              ? `<div class="tb-popover tb-popover-right tb-cache-popover">
                  <div class="tb-pop-header">IndexedDB Cache</div>
                  <div class="tb-cache-rows">
                    <div class="tb-cache-row"><span>Cached charts</span><strong data-cache-candles>${this.cacheStats.candleEntries}</strong></div>
                    <div class="tb-cache-row"><span>Cached quotes</span><strong data-cache-quotes>${this.cacheStats.quoteEntries}</strong></div>
                    <div class="tb-cache-row"><span>Cached searches</span><strong data-cache-searches>${this.cacheStats.searchEntries}</strong></div>
                    <div class="tb-cache-row"><span>Session hits / API calls</span><strong data-cache-session>${this.cacheStats.sessionHits} / ${this.cacheStats.sessionMisses}</strong></div>
                  </div>
                  <button type="button" class="tb-cache-clear-btn" data-action="clear-cache">
                    Clear cached API data
                  </button>
                </div>`
              : ''
          }
        </div>

        <button
          type="button"
          class="tb-icon-btn ${this.isLoading ? 'is-spinning' : ''}"
          data-action="refresh"
          title="Force refresh from Yahoo Finance"
        >
          <svg class="tb-icon" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.6">
            <path d="M14.8 9a5.8 5.8 0 1 1-1.4-3.8" stroke-linecap="round" />
            <path d="M14.8 3.2v2.6h-2.6" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
      </div>
    `;

    this.previewRefs = {
      upBody: this.root.querySelector<SVGElement>('[data-preview="up-body"]'),
      upWick: this.root.querySelector<SVGElement>('[data-preview="up-wick"]'),
      downBody: this.root.querySelector<SVGElement>('[data-preview="down-body"]'),
      downWick: this.root.querySelector<SVGElement>('[data-preview="down-wick"]'),
    };
    this.cacheRefs = {
      totalLabel: this.root.querySelector<HTMLElement>('[data-cache-total]'),
      candles: this.root.querySelector<HTMLElement>('[data-cache-candles]'),
      quotes: this.root.querySelector<HTMLElement>('[data-cache-quotes]'),
      searches: this.root.querySelector<HTMLElement>('[data-cache-searches]'),
      session: this.root.querySelector<HTMLElement>('[data-cache-session]'),
    };
  }

  private handleRootClick(e: MouseEvent): void {
    const target = e.target instanceof Element ? e.target : null;
    if (!target) return;

    const tfBtn = target.closest<HTMLButtonElement>('[data-tf]');
    if (tfBtn) {
      const tf = tfBtn.dataset.tf;
      if (isTimeframe(tf)) this.cb.onSelectTimeframe(tf);
      return;
    }

    const menuBtn = target.closest<HTMLButtonElement>('[data-menu]');
    if (menuBtn) {
      e.stopPropagation();
      const menu = menuBtn.dataset.menu;
      if (isToolbarMenu(menu)) {
        const nextMenu = this.openMenu === menu ? null : menu;
        this.openMenu = nextMenu;
        if (nextMenu) {
          this.cb.onOpenMenu?.();
        }
        this.render();
      }
      return;
    }

    const visualBtn = target.closest<HTMLButtonElement>('[data-visual]');
    if (visualBtn) {
      const visual = visualBtn.dataset.visual;
      if (isChartVisualType(visual)) {
        this.openMenu = null;
        this.cb.onSelectVisualType(visual);
      }
      return;
    }

    const indBtn = target.closest<HTMLButtonElement>('[data-indicator]');
    if (indBtn) {
      const ind = indBtn.dataset.indicator;
      if (isIndicatorId(ind)) {
        this.cb.onToggleIndicator(ind);
      }
      return;
    }

    const actionBtn = target.closest<HTMLButtonElement>('[data-action]');
    if (!actionBtn) return;

    switch (actionBtn.dataset.action) {
      case 'open-search':
        this.cb.onOpenSymbolSearch();
        break;
      case 'toggle-colors':
        e.stopPropagation();
        if (this.openMenu) {
          this.openMenu = null;
          this.render();
        }
        this.cb.onToggleColorEditor();
        break;
      case 'toggle-theme':
        this.cb.onToggleTheme();
        break;
      case 'refresh':
        this.cb.onRefresh();
        break;
      case 'clear-cache':
        this.openMenu = null;
        this.cb.onClearCache();
        break;
    }
  }

  destroy(): void {
    this.root.removeEventListener('click', this.rootClickHandler);
    document.removeEventListener('click', this.docClickHandler);
  }
}

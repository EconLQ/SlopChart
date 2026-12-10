import type { CandleBar, SymbolMeta, Timeframe } from '../types';
import {
  escapeHtml,
  formatPercent,
  formatPrice,
  formatSignedPrice,
  formatTimeAgo,
  formatVolume,
} from '../utils/format';

export class ChartOverlay {
  private root: HTMLElement;
  private statusEl: HTMLElement;
  private meta: SymbolMeta | null = null;
  private timeframe: Timeframe = '1D';
  private latestBar: CandleBar | null = null;
  private latestPrevBar: CandleBar | null = null;
  private hoveredBar: CandleBar | null = null;
  private hoveredPrevBar: CandleBar | null = null;
  private fromCache = false;
  private fetchedAt = 0;

  constructor(root: HTMLElement, statusEl: HTMLElement) {
    this.root = root;
    this.statusEl = statusEl;
  }

  setSeriesInfo(params: {
    meta: SymbolMeta;
    timeframe: Timeframe;
    bars: CandleBar[];
    fromCache: boolean;
    fetchedAt: number;
  }): void {
    this.meta = params.meta;
    this.timeframe = params.timeframe;
    this.latestBar = params.bars[params.bars.length - 1] ?? null;
    this.latestPrevBar = params.bars[params.bars.length - 2] ?? null;
    this.hoveredBar = null;
    this.hoveredPrevBar = null;
    this.fromCache = params.fromCache;
    this.fetchedAt = params.fetchedAt;
    this.render();
  }

  setHoveredBar(bar: CandleBar | null, prevBar: CandleBar | null): void {
    this.hoveredBar = bar;
    this.hoveredPrevBar = prevBar;
    this.render();
  }

  setLoading(symbol: string, timeframe: Timeframe): void {
    this.statusEl.className = 'chart-status is-visible is-loading';
    this.statusEl.innerHTML = `
      <div class="status-card">
        <span class="spinner"></span>
        <span>Loading <strong>${escapeHtml(symbol)}</strong> (${timeframe})…</span>
      </div>
    `;
  }

  setError(message: string, onRetry: () => void): void {
    this.statusEl.className = 'chart-status is-visible is-error';
    this.statusEl.innerHTML = `
      <div class="status-card status-card-error">
        <div class="status-error-title">Could not load chart</div>
        <div class="status-error-msg">${escapeHtml(message)}</div>
        <button type="button" class="status-retry-btn" data-action="retry">Retry</button>
      </div>
    `;
    this.statusEl.querySelector('[data-action="retry"]')?.addEventListener('click', onRetry);
  }

  clearStatus(): void {
    this.statusEl.className = 'chart-status';
    this.statusEl.innerHTML = '';
  }

  private render(): void {
    if (!this.meta) {
      this.root.innerHTML = '';
      return;
    }

    const bar = this.hoveredBar ?? this.latestBar;
    const prevBar = this.hoveredBar ? this.hoveredPrevBar : this.latestPrevBar;
    const precision = this.meta.priceHint ?? 2;

    let change = this.meta.change;
    let changePct = this.meta.changePercent;
    if (bar && prevBar && prevBar.close !== 0) {
      change = bar.close - prevBar.close;
      changePct = (change / prevBar.close) * 100;
    } else if (bar && bar.open !== 0) {
      change = bar.close - bar.open;
      changePct = (change / bar.open) * 100;
    }

    const isUp = bar ? bar.close >= bar.open : change >= 0;
    const colorClass = isUp ? 'val-up' : 'val-down';
    const initial = this.meta.symbol.replace(/^\^/, '').slice(0, 1) || 'S';

    this.root.innerHTML = `
      <div class="co-row-main">
        <span class="co-badge">${escapeHtml(initial)}</span>
        <span class="co-title">${escapeHtml(this.meta.name || this.meta.symbol)}</span>
        <span class="co-dot">·</span>
        <span class="co-tf">${this.timeframe}</span>
        ${
          this.meta.exchange
            ? `<span class="co-dot">·</span><span class="co-exchange">${escapeHtml(this.meta.exchange)}</span>`
            : ''
        }
        <span class="co-source-pill ${this.fromCache ? 'is-cache' : 'is-live'}" title="Data fetched ${formatTimeAgo(this.fetchedAt)}">
          ${this.fromCache ? 'Cached (IDB)' : 'Yahoo Live'}
        </span>
        ${
          bar
            ? `<div class="co-ohlc">
                <span class="co-field"><span class="co-k">O</span><span class="${colorClass}">${formatPrice(bar.open, precision)}</span></span>
                <span class="co-field"><span class="co-k">H</span><span class="${colorClass}">${formatPrice(bar.high, precision)}</span></span>
                <span class="co-field"><span class="co-k">L</span><span class="${colorClass}">${formatPrice(bar.low, precision)}</span></span>
                <span class="co-field"><span class="co-k">C</span><span class="${colorClass}">${formatPrice(bar.close, precision)}</span></span>
                <span class="co-chg ${colorClass}">${formatSignedPrice(change, precision)} (${formatPercent(changePct)})</span>
              </div>`
            : ''
        }
      </div>
      <div class="co-row-sub">
        <span class="co-vol-label">Vol</span>
        <span class="co-vol-val ${colorClass}">${formatVolume(bar?.volume ?? this.meta.volume)}</span>
      </div>
    `;
  }
}

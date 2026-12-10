import type { CandleBar, SymbolMeta, Timeframe } from '../types';
import {
  escapeHtml,
  formatPercent,
  formatPrice,
  formatSignedPrice,
  formatTimeAgo,
  formatVolume,
} from '../utils/format';

interface OhlcDomRefs {
  ohlcWrap: HTMLElement;
  open: HTMLElement;
  high: HTMLElement;
  low: HTMLElement;
  close: HTMLElement;
  change: HTMLElement;
  volume: HTMLElement;
}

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
  private domRefs: OhlcDomRefs | null = null;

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
    this.renderShell();
    this.patchOhlc();
  }

  setHoveredBar(bar: CandleBar | null, prevBar: CandleBar | null): void {
    if (
      bar?.timestamp === this.hoveredBar?.timestamp &&
      prevBar?.timestamp === this.hoveredPrevBar?.timestamp
    ) {
      return;
    }
    this.hoveredBar = bar;
    this.hoveredPrevBar = prevBar;
    this.patchOhlc();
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

  private renderShell(): void {
    if (!this.meta) {
      this.root.innerHTML = '';
      this.domRefs = null;
      return;
    }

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
        <div class="co-ohlc" data-co="ohlc">
          <span class="co-field"><span class="co-k">O</span><span data-co="o"></span></span>
          <span class="co-field"><span class="co-k">H</span><span data-co="h"></span></span>
          <span class="co-field"><span class="co-k">L</span><span data-co="l"></span></span>
          <span class="co-field"><span class="co-k">C</span><span data-co="c"></span></span>
          <span class="co-chg" data-co="chg"></span>
        </div>
      </div>
      <div class="co-row-sub">
        <span class="co-vol-label">Vol</span>
        <span class="co-vol-val" data-co="vol"></span>
      </div>
    `;

    const ohlcWrap = this.root.querySelector<HTMLElement>('[data-co="ohlc"]');
    const open = this.root.querySelector<HTMLElement>('[data-co="o"]');
    const high = this.root.querySelector<HTMLElement>('[data-co="h"]');
    const low = this.root.querySelector<HTMLElement>('[data-co="l"]');
    const close = this.root.querySelector<HTMLElement>('[data-co="c"]');
    const change = this.root.querySelector<HTMLElement>('[data-co="chg"]');
    const volume = this.root.querySelector<HTMLElement>('[data-co="vol"]');

    if (ohlcWrap && open && high && low && close && change && volume) {
      this.domRefs = { ohlcWrap, open, high, low, close, change, volume };
    } else {
      this.domRefs = null;
    }
  }

  private patchOhlc(): void {
    if (!this.meta || !this.domRefs) return;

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

    if (bar) {
      this.domRefs.ohlcWrap.style.display = '';
      this.domRefs.open.textContent = formatPrice(bar.open, precision);
      this.domRefs.open.className = colorClass;
      this.domRefs.high.textContent = formatPrice(bar.high, precision);
      this.domRefs.high.className = colorClass;
      this.domRefs.low.textContent = formatPrice(bar.low, precision);
      this.domRefs.low.className = colorClass;
      this.domRefs.close.textContent = formatPrice(bar.close, precision);
      this.domRefs.close.className = colorClass;
      this.domRefs.change.textContent = `${formatSignedPrice(change, precision)} (${formatPercent(changePct)})`;
      this.domRefs.change.className = `co-chg ${colorClass}`;
    } else {
      this.domRefs.ohlcWrap.style.display = 'none';
    }

    this.domRefs.volume.textContent = formatVolume(bar?.volume ?? this.meta.volume);
    this.domRefs.volume.className = `co-vol-val ${colorClass}`;
  }
}

import type {
  SymbolMeta,
  WatchlistEntry,
  WatchlistQuote,
  WatchlistSection,
} from '../types';
import {
  escapeHtml,
  formatPercent,
  formatPrice,
  formatSignedPrice,
  formatVolume,
} from '../utils/format';

export interface WatchlistCallbacks {
  onSelectSymbol: (symbol: string) => void;
  onAddClick: () => void;
  onImportTxtFile: (file: File) => void;
  onRemoveEntry: (sectionIndex: number, symbol: string, displaySymbol: string) => void;
  onRefreshVisibleQuotes: (symbols: string[]) => void;
  onRequestQuotes: (symbols: string[]) => void;
  onToggleCategory: (categoryName: string) => void;
}

export interface WatchlistNotice {
  kind: 'success' | 'error';
  text: string;
}

const BADGE_COLORS = [
  '#2962ff',
  '#089981',
  '#f23645',
  '#ff9800',
  '#7e57c2',
  '#00897b',
  '#1e88e5',
  '#e53935',
  '#3949ab',
  '#43a047',
];

function badgeColor(symbol: string): string {
  let hash = 0;
  for (let i = 0; i < symbol.length; i++) {
    hash = (hash * 31 + symbol.charCodeAt(i)) >>> 0;
  }
  return BADGE_COLORS[hash % BADGE_COLORS.length] ?? '#2962ff';
}

interface RowDomRefs {
  row: HTMLTableRowElement;
  priceEl: HTMLElement | null;
  chgCell: HTMLElement | null;
  chgText: HTMLElement | null;
}

export class WatchlistPanel {
  private root: HTMLElement;
  private cb: WatchlistCallbacks;
  private sections: WatchlistSection[] = [];
  private collapsedCategories = new Set<string>();
  private quotes = new Map<string, WatchlistQuote>();
  private activeSymbol = 'IWM';
  private activeMeta: SymbolMeta | null = null;
  private isRefreshing = false;
  private notice: WatchlistNotice | null = null;
  private rowRefs = new Map<string, RowDomRefs[]>();
  private observer: IntersectionObserver | null = null;
  private visibleSymbols = new Set<string>();
  private dwellTimer: number | null = null;
  private rootClickHandler: (e: MouseEvent) => void;
  private rootChangeHandler: (e: Event) => void;

  constructor(root: HTMLElement, cb: WatchlistCallbacks) {
    this.root = root;
    this.cb = cb;
    this.rootClickHandler = (e: MouseEvent) => this.handleRootClick(e);
    this.rootChangeHandler = (e: Event) => this.handleRootChange(e);
    this.root.addEventListener('click', this.rootClickHandler);
    this.root.addEventListener('change', this.rootChangeHandler);
    this.render();
  }

  update(state: {
    sections?: WatchlistSection[];
    collapsedCategories?: Set<string>;
    quotes?: Map<string, WatchlistQuote>;
    updatedQuoteSymbols?: Iterable<string>;
    activeSymbol?: string;
    activeMeta?: SymbolMeta | null;
    isRefreshing?: boolean;
    notice?: WatchlistNotice | null;
  }): void {
    const structureChanged =
      state.sections !== undefined ||
      state.collapsedCategories !== undefined ||
      state.notice !== undefined;

    const prevActiveSymbol = this.activeSymbol;

    if (state.sections !== undefined) this.sections = state.sections;
    if (state.collapsedCategories !== undefined) {
      this.collapsedCategories = new Set(state.collapsedCategories);
    }
    if (state.quotes !== undefined) this.quotes = state.quotes;
    if (state.activeSymbol !== undefined) this.activeSymbol = state.activeSymbol;
    if (state.activeMeta !== undefined) this.activeMeta = state.activeMeta;
    if (state.isRefreshing !== undefined) this.isRefreshing = state.isRefreshing;
    if (state.notice !== undefined) this.notice = state.notice;

    if (structureChanged) {
      this.render();
      return;
    }

    if (state.activeSymbol !== undefined && state.activeSymbol !== prevActiveSymbol) {
      this.patchActiveSymbol(prevActiveSymbol, this.activeSymbol);
    }
    if (state.quotes !== undefined) {
      this.patchQuoteCells(state.updatedQuoteSymbols);
    }
    if (state.isRefreshing !== undefined) {
      this.patchRefreshButton();
    }
    if (state.activeMeta !== undefined || state.activeSymbol !== undefined) {
      this.patchDetailsCard();
    }
  }

  isSymbolVisible(symbol: string): boolean {
    return this.visibleSymbols.has(symbol.toUpperCase());
  }

  getVisibleSymbols(): string[] {
    if (this.visibleSymbols.size > 0) {
      return Array.from(this.visibleSymbols);
    }
    // Fallback to first 20 expanded entries
    const out: string[] = [];
    for (const sec of this.sections) {
      if (this.collapsedCategories.has(sec.name)) continue;
      for (const item of sec.items) {
        out.push(item.symbol);
        if (out.length >= 20) return out;
      }
    }
    return out;
  }

  private renderEntryRow(entry: WatchlistEntry, sectionIdx: number): string {
    const q = this.quotes.get(entry.symbol);
    const isActive = entry.symbol === this.activeSymbol;
    const okQuote = q?.kind === 'ok' ? q : null;
    const isUp = okQuote ? okQuote.changePercent >= 0 : true;
    const chgClass = !okQuote ? 'val-muted' : isUp ? 'val-up' : 'val-down';
    const priceText = okQuote
      ? formatPrice(okQuote.lastPrice, okQuote.priceHint)
      : q?.kind === 'error'
        ? 'N/A'
        : '—';
    const pctText = okQuote ? formatPercent(okQuote.changePercent) : '—';
    const shortLetter = entry.displaySymbol.replace(/^\^/, '').slice(0, 1) || 'S';

    const titleParts = [okQuote?.name || entry.displaySymbol];
    if (entry.sourceRaw && entry.sourceRaw !== entry.symbol) {
      titleParts.push(`${entry.sourceRaw} → ${entry.symbol}`);
    } else if (entry.displaySymbol !== entry.symbol) {
      titleParts.push(`Yahoo: ${entry.symbol}`);
    }

    return `
      <tr
        class="wl-row ${isActive ? 'is-active' : ''}"
        data-symbol="${escapeHtml(entry.symbol)}"
        data-display="${escapeHtml(entry.displaySymbol)}"
        data-section="${sectionIdx}"
      >
        <td class="wl-cell-symbol">
          <span class="wl-dot-badge" style="background:${badgeColor(entry.displaySymbol)}">${escapeHtml(shortLetter)}</span>
          <span class="wl-sym-name" title="${escapeHtml(titleParts.join(' · '))}">${escapeHtml(entry.displaySymbol)}</span>
        </td>
        <td class="wl-cell-price">${escapeHtml(priceText)}</td>
        <td class="wl-cell-chg ${chgClass}">
          <span class="wl-chg-text">${escapeHtml(pctText)}</span>
          <button
            type="button"
            class="wl-remove-btn"
            data-remove-sec="${sectionIdx}"
            data-remove-sym="${escapeHtml(entry.symbol)}"
            data-remove-display="${escapeHtml(entry.displaySymbol)}"
            title="Remove ${escapeHtml(entry.displaySymbol)} from watchlist"
            aria-label="Remove ${escapeHtml(entry.displaySymbol)}"
          >×</button>
        </td>
      </tr>
    `;
  }

  private render(): void {
    const prevScrollTop = this.root.querySelector('.wl-table-wrap')?.scrollTop ?? 0;

    const firstSection = this.sections[0];
    const showCategories =
      this.sections.length > 1 ||
      (this.sections.length === 1 && firstSection !== undefined && firstSection.name !== 'WATCHLIST');

    const bodyHtml = this.sections
      .map((sec, secIdx) => {
        const isCollapsed = this.collapsedCategories.has(sec.name);
        const headerRow = showCategories
          ? `
            <tr class="wl-cat-row ${isCollapsed ? 'is-collapsed' : ''}" data-category="${escapeHtml(sec.name)}">
              <td colspan="3" class="wl-cat-cell">
                <span class="wl-cat-chevron">
                  <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6">
                    <path d="M3 4.5L6 7.5L9 4.5" stroke-linecap="round" stroke-linejoin="round" />
                  </svg>
                </span>
                <span class="wl-cat-name">${escapeHtml(sec.name)}</span>
                <span class="wl-cat-count">${sec.items.length}</span>
              </td>
            </tr>
          `
          : '';

        const itemRows = isCollapsed
          ? ''
          : sec.items.map((entry) => this.renderEntryRow(entry, secIdx)).join('');

        return headerRow + itemRows;
      })
      .join('');

    const totalCount = this.sections.reduce((acc, s) => acc + s.items.length, 0);

    this.root.innerHTML = `
      <div class="wl-header">
        <div class="wl-title-wrap">
          <span class="wl-title">Watchlist</span>
          ${totalCount > 0 ? `<span class="wl-total-pill">${totalCount}</span>` : ''}
        </div>
        <div class="wl-header-actions">
          <input
            type="file"
            class="wl-file-input"
            id="wl-txt-upload"
            accept=".txt,text/plain"
            aria-label="Upload TradingView .txt watchlist"
          />
          <button
            type="button"
            class="wl-upload-btn"
            data-action="upload-txt"
            title="Upload TradingView exported .txt watchlist"
          >
            <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.6">
              <path d="M9 11.5V3.5M6 6.2L9 3.2L12 6.2" stroke-linecap="round" stroke-linejoin="round" />
              <path d="M3.5 11.5v2a1.5 1.5 0 0 0 1.5 1.5h8a1.5 1.5 0 0 0 1.5-1.5v-2" stroke-linecap="round" />
            </svg>
            <span>.txt</span>
          </button>
          <button
            type="button"
            class="wl-hdr-btn"
            data-action="add-symbol"
            title="Add symbol to watchlist"
            aria-label="Add symbol"
          >
            <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.8">
              <path d="M9 3.5v11M3.5 9h11" stroke-linecap="round" />
            </svg>
          </button>
          <button
            type="button"
            class="wl-hdr-btn ${this.isRefreshing ? 'is-spinning' : ''}"
            data-action="refresh-quotes"
            title="Refresh visible watchlist prices"
            aria-label="Refresh watchlist"
          >
            <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.6">
              <path d="M14.5 9a5.5 5.5 0 1 1-1.3-3.6" stroke-linecap="round" />
              <path d="M14.5 3.4v2.4h-2.4" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </button>
        </div>
      </div>

      ${
        this.notice
          ? `<div class="wl-notice is-${this.notice.kind}">
              <span class="wl-notice-text">${escapeHtml(this.notice.text)}</span>
              <button type="button" class="wl-notice-close" data-action="dismiss-notice" aria-label="Dismiss">×</button>
            </div>`
          : ''
      }

      <div class="wl-table-wrap">
        <table class="wl-table">
          <thead>
            <tr>
              <th class="wl-th-symbol">Symbol</th>
              <th class="wl-th-price">Last price</th>
              <th class="wl-th-chg">Chg%</th>
            </tr>
          </thead>
          <tbody>
            ${
              bodyHtml ||
              `<tr><td colspan="3" class="wl-empty">Watchlist is empty. Click + or upload a .txt file.</td></tr>`
            }
          </tbody>
        </table>
      </div>

      <div id="wl-details-host">
        ${this.renderDetailsCard()}
      </div>
    `;

    const tableWrap = this.root.querySelector<HTMLElement>('.wl-table-wrap');
    if (tableWrap && prevScrollTop > 0) {
      tableWrap.scrollTop = prevScrollTop;
    }

    this.cacheRowRefs();
    this.setupVisibilityObserver();
  }

  private cacheRowRefs(): void {
    this.rowRefs.clear();
    this.root.querySelectorAll<HTMLTableRowElement>('.wl-row').forEach((row) => {
      const sym = row.dataset.symbol;
      if (!sym) return;
      const entry: RowDomRefs = {
        row,
        priceEl: row.querySelector<HTMLElement>('.wl-cell-price'),
        chgCell: row.querySelector<HTMLElement>('.wl-cell-chg'),
        chgText: row.querySelector<HTMLElement>('.wl-chg-text'),
      };
      const existing = this.rowRefs.get(sym);
      if (existing) {
        existing.push(entry);
      } else {
        this.rowRefs.set(sym, [entry]);
      }
    });
  }

  private patchActiveSymbol(prevSymbol: string, nextSymbol: string): void {
    for (const ref of this.rowRefs.get(prevSymbol) ?? []) {
      ref.row.classList.remove('is-active');
    }
    for (const ref of this.rowRefs.get(nextSymbol) ?? []) {
      ref.row.classList.add('is-active');
    }
  }

  private patchSingleRow(ref: RowDomRefs, q: WatchlistQuote): void {
    const okQuote = q.kind === 'ok' ? q : null;
    const isUp = okQuote ? okQuote.changePercent >= 0 : true;

    if (ref.priceEl) {
      ref.priceEl.textContent = okQuote
        ? formatPrice(okQuote.lastPrice, okQuote.priceHint)
        : 'N/A';
    }
    if (ref.chgCell) {
      ref.chgCell.classList.remove('val-up', 'val-down', 'val-muted');
      ref.chgCell.classList.add(!okQuote ? 'val-muted' : isUp ? 'val-up' : 'val-down');
    }
    if (ref.chgText) {
      ref.chgText.textContent = okQuote ? formatPercent(okQuote.changePercent) : '—';
    }
  }

  private patchQuoteCells(symbols?: Iterable<string>): void {
    if (symbols) {
      for (const sym of symbols) {
        const q = this.quotes.get(sym);
        const refs = this.rowRefs.get(sym);
        if (!q || !refs) continue;
        for (const ref of refs) {
          this.patchSingleRow(ref, q);
        }
      }
      return;
    }

    for (const [sym, refs] of this.rowRefs.entries()) {
      const q = this.quotes.get(sym);
      if (!q) continue;
      for (const ref of refs) {
        this.patchSingleRow(ref, q);
      }
    }
  }

  private patchRefreshButton(): void {
    const btn = this.root.querySelector('[data-action="refresh-quotes"]');
    if (btn) {
      btn.classList.toggle('is-spinning', this.isRefreshing);
    }
  }

  private patchDetailsCard(): void {
    const host = this.root.querySelector('#wl-details-host');
    if (host) {
      host.innerHTML = this.renderDetailsCard();
    }
  }

  private setupVisibilityObserver(): void {
    this.observer?.disconnect();
    this.visibleSymbols.clear();
    if (this.dwellTimer !== null) {
      window.clearTimeout(this.dwellTimer);
      this.dwellTimer = null;
    }

    const tableWrap = this.root.querySelector<HTMLElement>('.wl-table-wrap');
    if (!tableWrap || typeof IntersectionObserver === 'undefined') {
      this.cb.onRequestQuotes(this.getVisibleSymbols());
      return;
    }

    const scheduleFetch = () => {
      if (this.dwellTimer !== null) {
        window.clearTimeout(this.dwellTimer);
      }
      // Wait for scrolling to pause before fetching visible symbols to avoid request storms
      this.dwellTimer = window.setTimeout(() => {
        this.dwellTimer = null;
        if (this.visibleSymbols.size > 0) {
          this.cb.onRequestQuotes(Array.from(this.visibleSymbols));
        }
      }, 260);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        let changed = false;
        for (const entry of entries) {
          if (!(entry.target instanceof HTMLElement)) continue;
          const sym = entry.target.dataset.symbol;
          if (!sym) continue;
          if (entry.isIntersecting) {
            if (!this.visibleSymbols.has(sym)) {
              this.visibleSymbols.add(sym);
              changed = true;
            }
          } else if (this.visibleSymbols.delete(sym)) {
            changed = true;
          }
        }
        if (changed && this.visibleSymbols.size > 0) {
          scheduleFetch();
        }
      },
      {
        root: tableWrap,
        rootMargin: '40px 0px',
        threshold: 0.01,
      }
    );

    this.observer = observer;
    for (const refs of this.rowRefs.values()) {
      for (const ref of refs) {
        observer.observe(ref.row);
      }
    }
  }

  destroy(): void {
    this.root.removeEventListener('click', this.rootClickHandler);
    this.root.removeEventListener('change', this.rootChangeHandler);
    this.observer?.disconnect();
    this.observer = null;
    if (this.dwellTimer !== null) {
      window.clearTimeout(this.dwellTimer);
      this.dwellTimer = null;
    }
    this.rowRefs.clear();
  }

  private renderDetailsCard(): string {
    const meta = this.activeMeta;
    const rawFallback = this.quotes.get(this.activeSymbol);
    const fallbackQuote = rawFallback?.kind === 'ok' ? rawFallback : undefined;
    const symbol = meta?.symbol || fallbackQuote?.symbol || this.activeSymbol;
    const name = meta?.name || fallbackQuote?.name || symbol;
    const exchange = meta?.exchange || fallbackQuote?.exchange || '';
    const currency = meta?.currency || fallbackQuote?.currency || 'USD';
    const price = meta?.regularMarketPrice ?? fallbackQuote?.lastPrice;
    const change = meta?.change ?? fallbackQuote?.change;
    const changePct = meta?.changePercent ?? fallbackQuote?.changePercent;
    const precision = meta?.priceHint ?? fallbackQuote?.priceHint ?? 2;
    const volume = meta?.volume ?? fallbackQuote?.volume;
    const dayLow = meta?.dayLow ?? fallbackQuote?.dayLow;
    const dayHigh = meta?.dayHigh ?? fallbackQuote?.dayHigh;
    const high52 = meta?.fiftyTwoWeekHigh;
    const low52 = meta?.fiftyTwoWeekLow;

    const hasPrice = typeof price === 'number' && Number.isFinite(price);
    const isUp = (changePct ?? 0) >= 0;
    const chgClass = isUp ? 'val-up' : 'val-down';

    let dayRangePct = 50;
    if (
      hasPrice &&
      dayLow !== undefined &&
      dayHigh !== undefined &&
      dayHigh > dayLow
    ) {
      dayRangePct = Math.max(0, Math.min(100, ((price - dayLow) / (dayHigh - dayLow)) * 100));
    }

    return `
      <div class="wl-details">
        <div class="wl-det-head">
          <span class="wl-dot-badge wl-dot-lg" style="background:${badgeColor(symbol)}">
            ${escapeHtml(symbol.replace(/^\^/, '').slice(0, 1))}
          </span>
          <span class="wl-det-symbol">${escapeHtml(symbol)}</span>
        </div>
        <div class="wl-det-name">${escapeHtml(name)}</div>
        ${
          exchange
            ? `<div class="wl-det-exchange">${escapeHtml(exchange)}${meta?.instrumentType ? ` · ${escapeHtml(meta.instrumentType)}` : ''}</div>`
            : ''
        }

        <div class="wl-det-price-row">
          <span class="wl-det-price">${hasPrice ? formatPrice(price, precision) : '—'}</span>
          <span class="wl-det-currency">${escapeHtml(currency)}</span>
          ${
            hasPrice && change !== undefined && changePct !== undefined
              ? `<span class="wl-det-change ${chgClass}">
                  ${formatSignedPrice(change, precision)} ${formatPercent(changePct)}
                </span>`
              : ''
          }
        </div>

        <div class="wl-det-stats">
          <div class="wl-stat-block">
            <div class="wl-stat-label">Volume</div>
            <div class="wl-stat-val">${formatVolume(volume)}</div>
          </div>
          ${
            dayLow !== undefined && dayHigh !== undefined
              ? `<div class="wl-stat-block wl-stat-range">
                  <div class="wl-stat-range-top">
                    <span>Day Low</span>
                    <span>Day High</span>
                  </div>
                  <div class="wl-range-bar">
                    <div class="wl-range-fill" style="width:${dayRangePct.toFixed(1)}%"></div>
                  </div>
                  <div class="wl-stat-range-vals">
                    <span>${formatPrice(dayLow, precision)}</span>
                    <span>${formatPrice(dayHigh, precision)}</span>
                  </div>
                </div>`
              : ''
          }
          ${
            low52 !== undefined && high52 !== undefined
              ? `<div class="wl-stat-row">
                  <span class="wl-stat-label">52W Range</span>
                  <span class="wl-stat-val">${formatPrice(low52, precision)} – ${formatPrice(high52, precision)}</span>
                </div>`
              : ''
          }
        </div>
      </div>
    `;
  }

  private handleRootClick(e: MouseEvent): void {
    const target = e.target instanceof Element ? e.target : null;
    if (!target) return;

    const removeBtn = target.closest<HTMLButtonElement>('[data-remove-sym]');
    if (removeBtn) {
      e.stopPropagation();
      const secIdx = Number(removeBtn.dataset.removeSec);
      const sym = removeBtn.dataset.removeSym;
      const disp = removeBtn.dataset.removeDisplay;
      if (!Number.isNaN(secIdx) && sym && disp) {
        this.cb.onRemoveEntry(secIdx, sym, disp);
      }
      return;
    }

    const actionBtn = target.closest<HTMLButtonElement>('[data-action]');
    if (actionBtn) {
      switch (actionBtn.dataset.action) {
        case 'upload-txt': {
          const fileInput = this.root.querySelector<HTMLInputElement>('#wl-txt-upload');
          if (!fileInput) return;
          fileInput.value = '';
          fileInput.click();
          break;
        }
        case 'add-symbol':
          this.cb.onAddClick();
          break;
        case 'refresh-quotes':
          this.cb.onRefreshVisibleQuotes(this.getVisibleSymbols());
          break;
        case 'dismiss-notice':
          this.notice = null;
          this.render();
          break;
      }
      return;
    }

    const catRow = target.closest<HTMLTableRowElement>('.wl-cat-row');
    if (catRow) {
      const cat = catRow.dataset.category;
      if (cat) this.cb.onToggleCategory(cat);
      return;
    }

    const itemRow = target.closest<HTMLTableRowElement>('.wl-row');
    if (itemRow) {
      const sym = itemRow.dataset.symbol;
      if (sym) this.cb.onSelectSymbol(sym);
    }
  }

  private handleRootChange(e: Event): void {
    const target = e.target;
    if (!(target instanceof HTMLInputElement) || target.id !== 'wl-txt-upload') return;
    const file = target.files?.[0];
    if (file) {
      this.cb.onImportTxtFile(file);
    }
  }
}

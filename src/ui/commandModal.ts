import { yahooClient } from '../api/yahooClient';
import {
  TIMEFRAMES,
  TIMEFRAME_CONFIGS,
  type SymbolSearchItem,
  type Timeframe,
} from '../types';
import { escapeHtml } from '../utils/format';
import { isAbortError, isTimeframe } from '../utils/validation';

export type ModalMode = 'symbol' | 'watchlist-add' | 'interval';

export interface CommandModalCallbacks {
  onSelectSymbol: (symbol: string) => void;
  onAddWatchlistSymbol: (symbol: string) => void;
  onSelectTimeframe: (tf: Timeframe) => void;
}

const POPULAR_SYMBOLS: SymbolSearchItem[] = [
  { symbol: 'IWM', name: 'iShares Russell 2000 ETF', exchange: 'NYSEArca', type: 'ETF' },
  { symbol: 'SPY', name: 'SPDR S&P 500 ETF Trust', exchange: 'NYSEArca', type: 'ETF' },
  { symbol: 'QQQ', name: 'Invesco QQQ Trust', exchange: 'NASDAQ', type: 'ETF' },
  { symbol: 'AAPL', name: 'Apple Inc.', exchange: 'NASDAQ', type: 'Equity' },
  { symbol: 'NVDA', name: 'NVIDIA Corporation', exchange: 'NASDAQ', type: 'Equity' },
  { symbol: 'TSLA', name: 'Tesla, Inc.', exchange: 'NASDAQ', type: 'Equity' },
  { symbol: 'MSFT', name: 'Microsoft Corporation', exchange: 'NASDAQ', type: 'Equity' },
  { symbol: 'AMZN', name: 'Amazon.com, Inc.', exchange: 'NASDAQ', type: 'Equity' },
  { symbol: 'BTC-USD', name: 'Bitcoin USD', exchange: 'CCC', type: 'Crypto' },
  { symbol: 'ETH-USD', name: 'Ethereum USD', exchange: 'CCC', type: 'Crypto' },
];

export function parseIntervalInput(raw: string): Timeframe | null {
  const s = raw.trim().toLowerCase().replace(/\s+/g, '');
  if (!s) return null;

  // Exact explicit suffix forms (TradingView style)
  if (s === '1h' || s === '60' || s === '60m' || s === '1hr' || s === 'h') return '1H';
  if (s === '4h' || s === '4' || s === '240' || s === '240m' || s === '4hr') return '4H';
  if (s === '1d' || s === 'd' || s === '24' || s === '24h' || s === '1440' || s === 'day') return '1D';
  if (s === '1w' || s === '1wk' || s === 'w' || s === '7' || s === '7d' || s === 'week') return '1W';
  if (s === '1m' || s === '1mo' || s === 'm' || s === '30' || s === '30d' || s === 'month') return '1M';

  // Quick single-digit defaults for immediate number typing
  if (s === '1') return '1H';
  if (s === '2') return '4H';
  if (s === '3') return '1D';
  if (s === '5') return '1W';

  // Prefix heuristics while user is typing (e.g. "24..." -> 4H/1D)
  if (/^\d+h$/.test(s)) {
    const hrs = parseInt(s, 10);
    return hrs <= 2 ? '1H' : hrs <= 12 ? '4H' : '1D';
  }
  if (/^\d+d$/.test(s)) {
    const days = parseInt(s, 10);
    return days >= 20 ? '1M' : days >= 5 ? '1W' : '1D';
  }
  if (/^\d+w$/.test(s)) return '1W';
  if (/^\d+mo?$/.test(s)) {
    const num = parseInt(s, 10);
    if (s.endsWith('mo')) return '1M';
    if (num >= 1000) return '1D';
    if (num >= 180) return '4H';
    return '1H';
  }

  return null;
}

export class CommandModal {
  private root: HTMLElement;
  private cb: CommandModalCallbacks;
  private mode: ModalMode | null = null;
  private query = '';
  private searchResults: SymbolSearchItem[] = POPULAR_SYMBOLS;
  private isSearching = false;
  private selectedIndex = 0;
  private selectedTimeframe: Timeframe = '1D';
  private searchTimer: number | null = null;
  private searchAbortController: AbortController | null = null;
  private searchSeq = 0;
  private rootClickHandler: (e: MouseEvent) => void;

  constructor(root: HTMLElement, cb: CommandModalCallbacks) {
    this.root = root;
    this.cb = cb;
    this.rootClickHandler = (e: MouseEvent) => this.handleRootClick(e);
    this.root.addEventListener('click', this.rootClickHandler);
  }

  private handleRootClick(e: MouseEvent): void {
    const target = e.target instanceof Element ? e.target : null;
    if (!target) return;

    if (target.closest('[data-action="close"]')) {
      this.close();
      return;
    }

    const symBtn = target.closest<HTMLButtonElement>('[data-sym]');
    if (symBtn) {
      const sym = symBtn.dataset.sym;
      if (sym) this.commitSymbol(sym);
      return;
    }

    const tfBtn = target.closest<HTMLButtonElement>('[data-tf]');
    if (tfBtn) {
      const tf = tfBtn.dataset.tf;
      if (isTimeframe(tf)) {
        this.close();
        this.cb.onSelectTimeframe(tf);
      }
    }
  }

  destroy(): void {
    this.close();
    this.root.removeEventListener('click', this.rootClickHandler);
  }

  isOpen(): boolean {
    return this.mode !== null;
  }

  openSymbolSearch(initialText = '', mode: 'symbol' | 'watchlist-add' = 'symbol'): void {
    this.mode = mode;
    this.query = initialText.toUpperCase();
    this.selectedIndex = 0;
    this.searchResults = this.filterLocalSymbols(this.query);
    this.render();
    this.focusInput();

    if (this.query.trim().length > 0) {
      this.triggerSearch(this.query);
    }
  }

  openIntervalChange(initialText = '', currentTimeframe: Timeframe = '1D'): void {
    this.mode = 'interval';
    this.query = initialText;
    const parsed = parseIntervalInput(initialText);
    this.selectedTimeframe = parsed ?? currentTimeframe;
    this.render();
    this.focusInput();
  }

  close(): void {
    if (this.searchTimer !== null) {
      window.clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }
    this.searchAbortController?.abort();
    this.searchAbortController = null;
    this.mode = null;
    this.root.innerHTML = '';
    this.root.className = 'modal-root';
    this.root.setAttribute('aria-hidden', 'true');
  }

  private filterLocalSymbols(q: string): SymbolSearchItem[] {
    const clean = q.trim().toLowerCase();
    if (!clean) return POPULAR_SYMBOLS;
    return POPULAR_SYMBOLS.filter(
      (item) =>
        item.symbol.toLowerCase().includes(clean) ||
        item.name.toLowerCase().includes(clean)
    );
  }

  private triggerSearch(query: string): void {
    if (this.searchTimer !== null) {
      window.clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }
    this.searchAbortController?.abort();
    this.searchAbortController = null;

    const trimmed = query.trim();
    if (!trimmed) {
      this.isSearching = false;
      this.searchResults = POPULAR_SYMBOLS;
      this.selectedIndex = 0;
      this.updateResultsList();
      return;
    }

    this.isSearching = true;
    this.updateResultsList();
    const seq = ++this.searchSeq;

    this.searchTimer = window.setTimeout(async () => {
      this.searchTimer = null;
      const controller = new AbortController();
      this.searchAbortController = controller;
      try {
        const items = await yahooClient.searchSymbols(trimmed, { signal: controller.signal });
        if (
          controller.signal.aborted ||
          seq !== this.searchSeq ||
          (this.mode !== 'symbol' && this.mode !== 'watchlist-add')
        ) {
          return;
        }
        this.isSearching = false;
        this.searchResults = items.length > 0 ? items : this.filterLocalSymbols(trimmed);
        this.selectedIndex = 0;
        this.updateResultsList();
      } catch (err) {
        if (isAbortError(err) || seq !== this.searchSeq) return;
        this.isSearching = false;
        this.searchResults = this.filterLocalSymbols(trimmed);
        this.selectedIndex = 0;
        this.updateResultsList();
      } finally {
        if (this.searchAbortController === controller) {
          this.searchAbortController = null;
        }
      }
    }, 180);
  }

  private focusInput(): void {
    const input = this.root.querySelector<HTMLInputElement>('.cmd-input');
    if (input) {
      input.focus();
      const len = input.value.length;
      input.setSelectionRange(len, len);
    }
  }

  private render(): void {
    if (!this.mode) return;

    this.root.className = 'modal-root is-open';
    this.root.setAttribute('aria-hidden', 'false');

    if (this.mode === 'interval') {
      this.renderIntervalModal();
    } else {
      this.renderSymbolModal();
    }
  }

  private renderSymbolModal(): void {
    const isAdd = this.mode === 'watchlist-add';
    this.root.innerHTML = `
      <div class="cmd-backdrop" data-action="close"></div>
      <div class="cmd-dialog cmd-dialog-symbol" role="dialog" aria-modal="true" aria-label="${isAdd ? 'Add symbol to watchlist' : 'Symbol search'}">
        <div class="cmd-header">
          <span class="cmd-title">${isAdd ? 'Add Symbol to Watchlist' : 'Symbol Search'}</span>
          <button type="button" class="cmd-close" data-action="close" aria-label="Close">×</button>
        </div>
        <div class="cmd-input-wrap">
          <svg class="cmd-search-icon" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.6">
            <circle cx="8" cy="8" r="5.2" />
            <path d="M12 12l3.8 3.8" stroke-linecap="round" />
          </svg>
          <input
            type="text"
            class="cmd-input"
            value="${escapeHtml(this.query)}"
            placeholder="Type ticker symbol (e.g. AAPL, NVDA, BTC-USD) and press Enter..."
            autocomplete="off"
            spellcheck="false"
          />
          <kbd class="cmd-enter-hint">Enter</kbd>
        </div>
        <div class="cmd-results" id="cmd-results"></div>
        <div class="cmd-footer">
          <span>↑↓ Navigate</span>
          <span>Enter ${isAdd ? 'Add' : 'Load chart'}</span>
          <span>Esc Close</span>
        </div>
      </div>
    `;

    this.updateResultsList();

    const input = this.root.querySelector<HTMLInputElement>('.cmd-input');
    input?.addEventListener('input', () => {
      this.query = input.value;
      this.triggerSearch(this.query);
    });

    input?.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        this.close();
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (this.searchResults.length > 0) {
          this.selectedIndex = (this.selectedIndex + 1) % this.searchResults.length;
          this.updateResultsList();
        }
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (this.searchResults.length > 0) {
          this.selectedIndex =
            (this.selectedIndex - 1 + this.searchResults.length) % this.searchResults.length;
          this.updateResultsList();
        }
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        const typed = this.query.trim().toUpperCase();
        const picked = this.searchResults[this.selectedIndex];
        // If user typed an exact ticker rapidly (before search returned), prioritize exact match or typed text
        let symbolToLoad = '';
        if (typed) {
          const exact = this.searchResults.find((r) => r.symbol.toUpperCase() === typed);
          if (exact) {
            symbolToLoad = exact.symbol;
          } else if (this.isSearching) {
            symbolToLoad = typed;
          } else {
            symbolToLoad = picked?.symbol || typed;
          }
        } else if (picked) {
          symbolToLoad = picked.symbol;
        }

        if (symbolToLoad) {
          this.commitSymbol(symbolToLoad);
        }
      }
    });
  }

  private updateResultsList(): void {
    const container = this.root.querySelector('#cmd-results');
    if (!container) return;

    const typed = this.query.trim().toUpperCase();

    if (this.isSearching && this.searchResults.length === 0) {
      container.innerHTML = `<div class="cmd-empty">Searching Yahoo Finance for "${escapeHtml(typed)}"…</div>`;
      return;
    }

    const directRow =
      typed && !this.searchResults.some((item) => item.symbol.toUpperCase() === typed)
        ? `
          <button type="button" class="cmd-result-row cmd-result-direct" data-sym="${escapeHtml(typed)}">
            <span class="cmd-res-sym">${escapeHtml(typed)}</span>
            <span class="cmd-res-name">Load ticker "${escapeHtml(typed)}" directly from Yahoo Finance</span>
            <span class="cmd-res-meta">Direct</span>
          </button>
        `
        : '';

    const rows = this.searchResults
      .map(
        (item, idx) => `
          <button
            type="button"
            class="cmd-result-row ${idx === this.selectedIndex ? 'is-selected' : ''}"
            data-sym="${escapeHtml(item.symbol)}"
          >
            <span class="cmd-res-sym">${escapeHtml(item.symbol)}</span>
            <span class="cmd-res-name">${escapeHtml(item.name)}</span>
            <span class="cmd-res-meta">${escapeHtml([item.type, item.exchange].filter(Boolean).join(' · '))}</span>
          </button>
        `
      )
      .join('');

    container.innerHTML =
      rows + directRow ||
      `<div class="cmd-empty">No matching tickers. Press Enter to query "${escapeHtml(typed)}" directly.</div>`;
  }

  private commitSymbol(symbol: string): void {
    const mode = this.mode;
    this.close();
    if (mode === 'watchlist-add') {
      this.cb.onAddWatchlistSymbol(symbol.trim().toUpperCase());
    } else {
      this.cb.onSelectSymbol(symbol.trim().toUpperCase());
    }
  }

  private renderIntervalModal(): void {
    const parsed = parseIntervalInput(this.query);
    if (parsed) {
      this.selectedTimeframe = parsed;
    }

    this.root.innerHTML = `
      <div class="cmd-backdrop" data-action="close"></div>
      <div class="cmd-dialog cmd-dialog-interval" role="dialog" aria-modal="true" aria-label="Change interval">
        <div class="cmd-header">
          <span class="cmd-title">Change interval</span>
          <button type="button" class="cmd-close" data-action="close" aria-label="Close">×</button>
        </div>
        <div class="cmd-interval-body">
          <input
            type="text"
            class="cmd-input cmd-interval-input"
            value="${escapeHtml(this.query)}"
            placeholder="1h, 4h, 1d, 1w, 1m..."
            autocomplete="off"
            spellcheck="false"
          />
          <div class="cmd-interval-preview" id="cmd-interval-preview"></div>
          <div class="cmd-interval-pills" id="cmd-interval-pills"></div>
          <div class="cmd-interval-help">
            Shortcuts: <code>1</code>/<code>1h</code>/<code>60</code> → 1H ·
            <code>4</code>/<code>4h</code>/<code>240</code> → 4H ·
            <code>1d</code> → 1D ·
            <code>1w</code> → 1W ·
            <code>1m</code> → 1M
          </div>
        </div>
      </div>
    `;

    this.updateIntervalPreview();

    const input = this.root.querySelector<HTMLInputElement>('.cmd-input');
    input?.addEventListener('input', () => {
      this.query = input.value;
      const next = parseIntervalInput(this.query);
      if (next) {
        this.selectedTimeframe = next;
      }
      this.updateIntervalPreview();
    });

    input?.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        this.close();
        return;
      }
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        e.preventDefault();
        const idx = TIMEFRAMES.indexOf(this.selectedTimeframe);
        this.selectedTimeframe = TIMEFRAMES[(idx + 1) % TIMEFRAMES.length] ?? this.selectedTimeframe;
        this.updateIntervalPreview();
        return;
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        const idx = TIMEFRAMES.indexOf(this.selectedTimeframe);
        this.selectedTimeframe =
          TIMEFRAMES[(idx - 1 + TIMEFRAMES.length) % TIMEFRAMES.length] ?? this.selectedTimeframe;
        this.updateIntervalPreview();
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        const tf = parseIntervalInput(this.query) ?? this.selectedTimeframe;
        this.close();
        this.cb.onSelectTimeframe(tf);
      }
    });
  }

  private updateIntervalPreview(): void {
    const previewEl = this.root.querySelector('#cmd-interval-preview');
    const pillsEl = this.root.querySelector('#cmd-interval-pills');
    const cfg = TIMEFRAME_CONFIGS[this.selectedTimeframe];

    if (previewEl) {
      previewEl.innerHTML = `Press <kbd>Enter</kbd> to switch to <strong>${cfg.label}</strong> (${cfg.description})`;
    }

    if (pillsEl) {
      pillsEl.innerHTML = TIMEFRAMES.map(
        (tf) => `
          <button
            type="button"
            class="cmd-tf-pill ${tf === this.selectedTimeframe ? 'is-selected' : ''}"
            data-tf="${tf}"
          >${tf}</button>
        `
      ).join('');
    }
  }
}

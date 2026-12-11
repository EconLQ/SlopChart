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

type SymbolModalState = {
  kind: 'symbol' | 'watchlist-add';
  query: string;
  results: SymbolSearchItem[];
  isSearching: boolean;
  selectedIndex: number;
};

type IntervalModalState = {
  kind: 'interval';
  query: string;
  selectedTimeframe: Timeframe;
};

type ModalState = { kind: 'closed' } | SymbolModalState | IntervalModalState;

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
  private state: ModalState = { kind: 'closed' };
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
    return this.state.kind !== 'closed';
  }

  openSymbolSearch(initialText = '', mode: 'symbol' | 'watchlist-add' = 'symbol'): void {
    const query = initialText.toUpperCase();
    this.state = {
      kind: mode,
      query,
      results: this.filterLocalSymbols(query),
      isSearching: false,
      selectedIndex: 0,
    };
    this.render();
    this.focusInput();

    if (query.trim().length > 0) {
      this.triggerSearch(query);
    }
  }

  openIntervalChange(initialText = '', currentTimeframe: Timeframe = '1D'): void {
    const parsed = parseIntervalInput(initialText);
    this.state = {
      kind: 'interval',
      query: initialText,
      selectedTimeframe: parsed ?? currentTimeframe,
    };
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
    this.state = { kind: 'closed' };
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
    if (this.state.kind !== 'symbol' && this.state.kind !== 'watchlist-add') return;

    if (this.searchTimer !== null) {
      window.clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }
    this.searchAbortController?.abort();
    this.searchAbortController = null;

    const trimmed = query.trim();
    if (!trimmed) {
      this.state.isSearching = false;
      this.state.results = POPULAR_SYMBOLS;
      this.state.selectedIndex = 0;
      this.updateResultsList(this.state);
      return;
    }

    this.state.isSearching = true;
    this.updateResultsList(this.state);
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
          (this.state.kind !== 'symbol' && this.state.kind !== 'watchlist-add')
        ) {
          return;
        }
        this.state.isSearching = false;
        this.state.results = items.length > 0 ? items : this.filterLocalSymbols(trimmed);
        this.state.selectedIndex = 0;
        this.updateResultsList(this.state);
      } catch (err) {
        if (
          isAbortError(err) ||
          seq !== this.searchSeq ||
          (this.state.kind !== 'symbol' && this.state.kind !== 'watchlist-add')
        ) {
          return;
        }
        this.state.isSearching = false;
        this.state.results = this.filterLocalSymbols(trimmed);
        this.state.selectedIndex = 0;
        this.updateResultsList(this.state);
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
    switch (this.state.kind) {
      case 'closed':
        return;
      case 'interval':
        this.root.className = 'modal-root is-open';
        this.root.setAttribute('aria-hidden', 'false');
        this.renderIntervalModal(this.state);
        return;
      case 'symbol':
      case 'watchlist-add':
        this.root.className = 'modal-root is-open';
        this.root.setAttribute('aria-hidden', 'false');
        this.renderSymbolModal(this.state);
        return;
      default: {
        const _exhaustive: never = this.state;
        return _exhaustive;
      }
    }
  }

  private renderSymbolModal(state: SymbolModalState): void {
    const isAdd = state.kind === 'watchlist-add';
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
            value="${escapeHtml(state.query)}"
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

    this.updateResultsList(state);

    const input = this.root.querySelector<HTMLInputElement>('.cmd-input');
    input?.addEventListener('input', () => {
      if (this.state.kind !== 'symbol' && this.state.kind !== 'watchlist-add') return;
      this.state.query = input.value;
      this.triggerSearch(this.state.query);
    });

    input?.addEventListener('keydown', (e) => {
      if (this.state.kind !== 'symbol' && this.state.kind !== 'watchlist-add') return;
      if (e.key === 'Escape') {
        e.preventDefault();
        this.close();
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (this.state.results.length > 0) {
          this.state.selectedIndex = (this.state.selectedIndex + 1) % this.state.results.length;
          this.updateResultsList(this.state);
        }
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (this.state.results.length > 0) {
          this.state.selectedIndex =
            (this.state.selectedIndex - 1 + this.state.results.length) % this.state.results.length;
          this.updateResultsList(this.state);
        }
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        const typed = this.state.query.trim().toUpperCase();
        const picked = this.state.results[this.state.selectedIndex];
        let symbolToLoad = '';
        if (typed) {
          const exact = this.state.results.find((r) => r.symbol.toUpperCase() === typed);
          if (exact) {
            symbolToLoad = exact.symbol;
          } else if (this.state.isSearching) {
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

  private updateResultsList(state: SymbolModalState): void {
    const container = this.root.querySelector('#cmd-results');
    if (!container) return;

    const typed = state.query.trim().toUpperCase();

    if (state.isSearching && state.results.length === 0) {
      container.innerHTML = `<div class="cmd-empty">Searching Yahoo Finance for "${escapeHtml(typed)}"…</div>`;
      return;
    }

    const directRow =
      typed && !state.results.some((item) => item.symbol.toUpperCase() === typed)
        ? `
          <button type="button" class="cmd-result-row cmd-result-direct" data-sym="${escapeHtml(typed)}">
            <span class="cmd-res-sym">${escapeHtml(typed)}</span>
            <span class="cmd-res-name">Load ticker "${escapeHtml(typed)}" directly from Yahoo Finance</span>
            <span class="cmd-res-meta">Direct</span>
          </button>
        `
        : '';

    const rows = state.results
      .map(
        (item, idx) => `
          <button
            type="button"
            class="cmd-result-row ${idx === state.selectedIndex ? 'is-selected' : ''}"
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
    const kind = this.state.kind;
    this.close();
    if (kind === 'watchlist-add') {
      this.cb.onAddWatchlistSymbol(symbol.trim().toUpperCase());
    } else {
      this.cb.onSelectSymbol(symbol.trim().toUpperCase());
    }
  }

  private renderIntervalModal(state: IntervalModalState): void {
    const parsed = parseIntervalInput(state.query);
    if (parsed) {
      state.selectedTimeframe = parsed;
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
            value="${escapeHtml(state.query)}"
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

    this.updateIntervalPreview(state);

    const input = this.root.querySelector<HTMLInputElement>('.cmd-input');
    input?.addEventListener('input', () => {
      if (this.state.kind !== 'interval') return;
      this.state.query = input.value;
      const next = parseIntervalInput(this.state.query);
      if (next) {
        this.state.selectedTimeframe = next;
      }
      this.updateIntervalPreview(this.state);
    });

    input?.addEventListener('keydown', (e) => {
      if (this.state.kind !== 'interval') return;
      if (e.key === 'Escape') {
        e.preventDefault();
        this.close();
        return;
      }
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        e.preventDefault();
        const idx = TIMEFRAMES.indexOf(this.state.selectedTimeframe);
        this.state.selectedTimeframe =
          TIMEFRAMES[(idx + 1) % TIMEFRAMES.length] ?? this.state.selectedTimeframe;
        this.updateIntervalPreview(this.state);
        return;
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        const idx = TIMEFRAMES.indexOf(this.state.selectedTimeframe);
        this.state.selectedTimeframe =
          TIMEFRAMES[(idx - 1 + TIMEFRAMES.length) % TIMEFRAMES.length] ??
          this.state.selectedTimeframe;
        this.updateIntervalPreview(this.state);
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        const tf = parseIntervalInput(this.state.query) ?? this.state.selectedTimeframe;
        this.close();
        this.cb.onSelectTimeframe(tf);
      }
    });
  }

  private updateIntervalPreview(state: IntervalModalState): void {
    const previewEl = this.root.querySelector('#cmd-interval-preview');
    const pillsEl = this.root.querySelector('#cmd-interval-pills');
    const cfg = TIMEFRAME_CONFIGS[state.selectedTimeframe];

    if (previewEl) {
      previewEl.innerHTML = `Press <kbd>Enter</kbd> to switch to <strong>${cfg.label}</strong> (${cfg.description})`;
    }

    if (pillsEl) {
      pillsEl.innerHTML = TIMEFRAMES.map(
        (tf) => `
          <button
            type="button"
            class="cmd-tf-pill ${tf === state.selectedTimeframe ? 'is-selected' : ''}"
            data-tf="${tf}"
          >${tf}</button>
        `
      ).join('');
    }
  }
}

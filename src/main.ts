import './styles/main.css';
import { yahooClient } from './api/yahooClient';
import { ChartController } from './chart/chartController';
import { cacheDB } from './db/indexedDb';
import {
  DEFAULT_WATCHLIST_SECTIONS,
  type ChartColorSettings,
  type ChartVisualType,
  type DrawingToolId,
  type IndicatorId,
  type SymbolMeta,
  type ThemeMode,
  type Timeframe,
  type WatchlistQuote,
  type WatchlistSection,
} from './types';
import { ChartColorEditor } from './ui/chartColorEditor';
import { ChartOverlay } from './ui/chartOverlay';
import { CommandModal } from './ui/commandModal';
import { LeftToolbar } from './ui/leftToolbar';
import { TopToolbar } from './ui/topToolbar';
import { WatchlistPanel } from './ui/watchlistPanel';
import { DEFAULT_CHART_COLORS, applyCanvasTheme, applyTheme } from './styles/theme';
import {
  loadStoredChartColors,
  loadStoredThemeMode,
  sanitizeChartColors,
  sanitizeThemeMode,
  saveStoredChartColors,
  saveStoredThemeMode,
} from './utils/appearance';
import { formatPercent, formatPrice } from './utils/format';
import {
  mapTradingViewToken,
  parseTradingViewWatchlist,
  validateTxtFile,
} from './utils/tradingViewParser';
import {
  isAbortError,
  requireElement,
  sanitizeStringArray,
  sanitizeSymbol,
  sanitizeTimeframe,
  sanitizeWatchlistSections,
} from './utils/validation';

function cloneDefaultSections(): WatchlistSection[] {
  return DEFAULT_WATCHLIST_SECTIONS.map((sec) => ({
    name: sec.name,
    items: sec.items.map((item) => ({ ...item })),
  }));
}

class SlopChartApp {
  private symbol = 'IWM';
  private timeframe: Timeframe = '1D';
  private watchlistSections: WatchlistSection[] = cloneDefaultSections();
  private collapsedCategories = new Set<string>();
  private quotes = new Map<string, WatchlistQuote>();
  private freshQuoteSymbols = new Set<string>();
  private loadingQuoteSymbols = new Set<string>();
  private activeMeta: SymbolMeta | null = null;
  private chartReqSeq = 0;
  private chartAbortController: AbortController | null = null;
  private themeMode: ThemeMode = 'light';
  private chartColors: ChartColorSettings = { ...DEFAULT_CHART_COLORS };
  private hadLocalTheme = false;
  private hadLocalColors = false;
  private colorSaveTimer: number | null = null;
  private colorRafId: number | null = null;
  private statsRefreshTimer: number | null = null;
  private statsRefreshInFlight = false;
  private statsRefreshPending = false;
  private statsUnsubscribe: () => void;
  private keydownHandler: (e: KeyboardEvent) => void;

  private chartStageEl: HTMLElement;
  private chart: ChartController;
  private topToolbar: TopToolbar;
  private leftToolbar: LeftToolbar;
  private chartOverlay: ChartOverlay;
  private watchlistPanel: WatchlistPanel;
  private colorEditor: ChartColorEditor;
  private commandModal: CommandModal;

  constructor() {
    const topToolbarEl = requireElement('top-toolbar');
    const leftToolbarEl = requireElement('left-toolbar');
    this.chartStageEl = requireElement('chart-stage');
    const chartOverlayEl = requireElement('chart-overlay');
    const chartCanvasEl = requireElement('chart-canvas');
    const chartStatusEl = requireElement('chart-status');
    const watchlistEl = requireElement('watchlist-panel');
    const colorEditorRootEl = requireElement('color-editor-root');
    const modalRootEl = requireElement('modal-root');

    const storedTheme = loadStoredThemeMode();
    if (storedTheme) {
      this.themeMode = storedTheme;
      this.hadLocalTheme = true;
    }

    const storedColors = loadStoredChartColors();
    if (storedColors) {
      this.chartColors = storedColors;
      this.hadLocalColors = true;
    }

    applyTheme(this.themeMode);
    applyCanvasTheme(this.chartStageEl, this.chartColors.canvasBg);

    this.chart = new ChartController(chartCanvasEl, this.chartColors);
    this.chartOverlay = new ChartOverlay(chartOverlayEl, chartStatusEl);

    this.topToolbar = new TopToolbar(topToolbarEl, {
      onOpenSymbolSearch: () => {
        this.colorEditor.close();
        this.commandModal.openSymbolSearch('', 'symbol');
      },
      onSelectTimeframe: (tf) => void this.selectTimeframe(tf),
      onSelectVisualType: (type) => this.selectVisualType(type),
      onToggleIndicator: (id) => this.toggleIndicator(id),
      onToggleColorEditor: () => this.colorEditor.toggle(),
      onToggleTheme: () => this.toggleTheme(),
      onOpenMenu: () => this.colorEditor.close(),
      onRefresh: () => void this.loadChart(this.symbol, this.timeframe, true),
      onClearCache: () => void this.clearCache(),
    });

    this.topToolbar.update({
      themeMode: this.themeMode,
      chartColors: this.chartColors,
      isColorEditorOpen: false,
    });

    this.colorEditor = new ChartColorEditor(colorEditorRootEl, this.chartColors, {
      onChange: (colors, commit) => this.updateChartColors(colors, commit),
      onReset: () => this.updateChartColors({ ...DEFAULT_CHART_COLORS }, true),
      onOpenChange: (isOpen) => {
        this.topToolbar.update({ isColorEditorOpen: isOpen });
      },
    });

    this.leftToolbar = new LeftToolbar(leftToolbarEl, {
      onSelectTool: (tool) => this.selectDrawingTool(tool),
      onResetZoom: () => this.chart.resetZoom(),
      onClearDrawings: () => {
        this.chart.clearDrawings();
        this.leftToolbar.setActiveTool('cursor');
      },
    });

    this.watchlistPanel = new WatchlistPanel(watchlistEl, {
      onSelectSymbol: (sym) => void this.selectSymbol(sym),
      onAddClick: () => this.commandModal.openSymbolSearch('', 'watchlist-add'),
      onImportTxtFile: (file) => void this.importTxtWatchlist(file),
      onRemoveEntry: (secIdx, sym, disp) => void this.removeWatchlistEntry(secIdx, sym, disp),
      onRefreshVisibleQuotes: (syms) => void this.loadQuotesForSymbols(syms, true),
      onRequestQuotes: (syms) => void this.loadQuotesForSymbols(syms, false),
      onToggleCategory: (cat) => void this.toggleCategory(cat),
    });

    this.commandModal = new CommandModal(modalRootEl, {
      onSelectSymbol: (sym) => void this.selectSymbol(sym),
      onAddWatchlistSymbol: (sym) => void this.addWatchlistSymbol(sym),
      onSelectTimeframe: (tf) => void this.selectTimeframe(tf),
    });

    this.chart.onCrosshair(({ bar, prevBar }) => {
      this.chartOverlay.setHoveredBar(bar, prevBar);
    });

    this.chart.onDrawingsChange((drawings) => {
      void cacheDB.setDrawings(this.symbol, drawings);
    });

    this.statsUnsubscribe = yahooClient.onStatsChange(() => {
      this.scheduleCacheStatsRefresh();
    });

    this.keydownHandler = (e: KeyboardEvent) => this.handleGlobalKeydown(e);
    window.addEventListener('keydown', this.keydownHandler);
    void this.bootstrap();
  }

  destroy(): void {
    window.removeEventListener('keydown', this.keydownHandler);
    this.statsUnsubscribe();
    this.chartAbortController?.abort();
    this.chartAbortController = null;
    if (this.colorSaveTimer !== null) {
      window.clearTimeout(this.colorSaveTimer);
      this.colorSaveTimer = null;
    }
    if (this.colorRafId !== null) {
      window.cancelAnimationFrame(this.colorRafId);
      this.colorRafId = null;
    }
    if (this.statsRefreshTimer !== null) {
      window.clearTimeout(this.statsRefreshTimer);
      this.statsRefreshTimer = null;
    }
    this.chart.destroy();
    this.topToolbar.destroy();
    this.leftToolbar.destroy();
    this.watchlistPanel.destroy();
    this.colorEditor.destroy();
    this.commandModal.destroy();
  }

  private async bootstrap(): Promise<void> {
    const [
      rawSymbol,
      rawTf,
      rawSections,
      rawCollapsed,
      rawTheme,
      rawColors,
      cachedQuotes,
    ] = await Promise.all([
      cacheDB.getPref('activeSymbol'),
      cacheDB.getPref('activeTimeframe'),
      cacheDB.getPref('watchlistSections'),
      cacheDB.getPref('collapsedCategories'),
      cacheDB.getPref('themeMode'),
      cacheDB.getPref('chartColors'),
      yahooClient.getCachedQuotesSnapshot(),
    ]);

    if (!this.hadLocalTheme && rawTheme !== undefined && rawTheme !== null) {
      this.themeMode = sanitizeThemeMode(rawTheme);
      applyTheme(this.themeMode);
      saveStoredThemeMode(this.themeMode);
    }

    if (!this.hadLocalColors && rawColors !== undefined && rawColors !== null) {
      this.chartColors = sanitizeChartColors(rawColors);
      applyCanvasTheme(this.chartStageEl, this.chartColors.canvasBg);
      this.chart.setColors(this.chartColors);
      this.colorEditor.setColors(this.chartColors);
      saveStoredChartColors(this.chartColors);
    }

    this.symbol = sanitizeSymbol(rawSymbol, 'IWM');
    this.timeframe = sanitizeTimeframe(rawTf, '1D');
    this.watchlistSections = sanitizeWatchlistSections(rawSections) ?? cloneDefaultSections();
    this.collapsedCategories = new Set(sanitizeStringArray(rawCollapsed));
    this.quotes = cachedQuotes.quotes;
    this.freshQuoteSymbols = cachedQuotes.freshSymbols;

    this.topToolbar.update({
      symbol: this.symbol,
      timeframe: this.timeframe,
      visualType: this.chart.getVisualType(),
      activeIndicators: this.chart.getActiveIndicators(),
      themeMode: this.themeMode,
      chartColors: this.chartColors,
      isColorEditorOpen: this.colorEditor.isOpen(),
    });

    this.watchlistPanel.update({
      sections: this.watchlistSections,
      collapsedCategories: this.collapsedCategories,
      quotes: this.quotes,
      activeSymbol: this.symbol,
      activeMeta: this.activeMeta,
    });

    await this.refreshCacheStats();
    void this.loadChart(this.symbol, this.timeframe, false);
    void yahooClient.pruneExpiredCache();
  }

  private handleGlobalKeydown(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    const target = e.target instanceof HTMLElement ? e.target : null;
    const isEditable =
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable);

    if (this.commandModal.isOpen() || isEditable) return;

    if (e.key === 'Escape') {
      if (this.colorEditor.isOpen()) {
        this.colorEditor.close();
        return;
      }
      this.chart.cancelActiveDrawing();
      this.leftToolbar.setActiveTool('cursor');
      return;
    }

    if (/^[a-zA-Z]$/.test(e.key)) {
      e.preventDefault();
      this.colorEditor.close();
      this.commandModal.openSymbolSearch(e.key.toUpperCase(), 'symbol');
      return;
    }

    if (/^[0-9]$/.test(e.key)) {
      e.preventDefault();
      this.colorEditor.close();
      this.commandModal.openIntervalChange(e.key, this.timeframe);
      return;
    }

    if (e.key === '/') {
      e.preventDefault();
      this.colorEditor.close();
      this.commandModal.openSymbolSearch('', 'symbol');
    }
  }

  private toggleTheme(): void {
    this.themeMode = this.themeMode === 'dark' ? 'light' : 'dark';
    applyTheme(this.themeMode);
    saveStoredThemeMode(this.themeMode);
    void cacheDB.setPref('themeMode', this.themeMode);
    this.topToolbar.update({ themeMode: this.themeMode });
  }

  private updateChartColors(colors: ChartColorSettings, commit: boolean): void {
    this.chartColors = sanitizeChartColors(colors);
    applyCanvasTheme(this.chartStageEl, this.chartColors.canvasBg);
    this.topToolbar.update({ chartColors: this.chartColors });

    if (commit) {
      if (this.colorRafId !== null) {
        window.cancelAnimationFrame(this.colorRafId);
        this.colorRafId = null;
      }
      this.chart.setColors(this.chartColors);
    } else if (this.colorRafId === null) {
      this.colorRafId = window.requestAnimationFrame(() => {
        this.colorRafId = null;
        this.chart.setColors(this.chartColors);
      });
    }

    if (this.colorSaveTimer !== null) {
      window.clearTimeout(this.colorSaveTimer);
      this.colorSaveTimer = null;
    }

    if (commit) {
      saveStoredChartColors(this.chartColors);
      void cacheDB.setPref('chartColors', this.chartColors);
    } else {
      const snapshot = { ...this.chartColors };
      this.colorSaveTimer = window.setTimeout(() => {
        this.colorSaveTimer = null;
        saveStoredChartColors(snapshot);
        void cacheDB.setPref('chartColors', snapshot);
      }, 150);
    }
  }

  private async selectSymbol(rawSymbol: string): Promise<void> {
    const clean = rawSymbol.trim().toUpperCase();
    if (!clean) return;
    this.symbol = clean;
    void cacheDB.setPref('activeSymbol', clean);
    this.topToolbar.update({ symbol: clean });
    this.watchlistPanel.update({ activeSymbol: clean });
    await this.loadChart(clean, this.timeframe, false);
  }

  private async selectTimeframe(tf: Timeframe): Promise<void> {
    if (tf === this.timeframe && this.activeMeta) return;
    this.timeframe = tf;
    void cacheDB.setPref('activeTimeframe', tf);
    this.topToolbar.update({ timeframe: tf });
    await this.loadChart(this.symbol, tf, false);
  }

  private selectVisualType(type: ChartVisualType): void {
    this.chart.setVisualType(type);
    this.topToolbar.update({ visualType: type });
  }

  private toggleIndicator(id: IndicatorId): void {
    this.chart.toggleIndicator(id);
    this.topToolbar.update({ activeIndicators: this.chart.getActiveIndicators() });
  }

  private selectDrawingTool(tool: DrawingToolId): void {
    if (tool === 'cursor') {
      this.chart.cancelActiveDrawing();
      return;
    }
    this.chart.activateDrawingTool(tool, () => {
      this.leftToolbar.setActiveTool('cursor');
    });
  }

  private async loadChart(
    symbol: string,
    timeframe: Timeframe,
    forceRefresh: boolean
  ): Promise<void> {
    this.chartAbortController?.abort();
    const controller = new AbortController();
    this.chartAbortController = controller;

    const seq = ++this.chartReqSeq;
    this.topToolbar.update({ symbol, timeframe, isLoading: true });
    this.chartOverlay.setLoading(symbol, timeframe);

    try {
      const [series, savedDrawings] = await Promise.all([
        yahooClient.getChartData(symbol, timeframe, { forceRefresh, signal: controller.signal }),
        cacheDB.getDrawings(symbol),
      ]);
      if (seq !== this.chartReqSeq || controller.signal.aborted) return;

      this.symbol = series.symbol;
      this.activeMeta = series.meta;

      this.chart.setSeries(
        series.symbol,
        timeframe,
        series.bars,
        series.meta.priceHint ?? 2
      );

      // Restore saved drawings for the loaded symbol (if symbol resolved to an alias, check that too)
      const drawingsToRestore =
        savedDrawings.length > 0 || series.symbol === symbol.toUpperCase()
          ? savedDrawings
          : await cacheDB.getDrawings(series.symbol);
      if (seq !== this.chartReqSeq) return;
      this.chart.restoreDrawings(drawingsToRestore);

      this.chartOverlay.clearStatus();
      this.chartOverlay.setSeriesInfo({
        meta: series.meta,
        timeframe,
        bars: series.bars,
        fromCache: series.fromCache,
        fetchedAt: series.fetchedAt,
      });

      this.quotes.set(series.symbol, {
        kind: 'ok',
        symbol: series.symbol,
        name: series.meta.name,
        exchange: series.meta.exchange,
        currency: series.meta.currency,
        lastPrice: series.meta.regularMarketPrice,
        change: series.meta.change,
        changePercent: series.meta.changePercent,
        volume: series.meta.volume,
        dayHigh: series.meta.dayHigh,
        dayLow: series.meta.dayLow,
        priceHint: series.meta.priceHint,
        fetchedAt: series.fetchedAt,
        fromCache: series.fromCache,
      });
      this.freshQuoteSymbols.add(series.symbol);

      this.topToolbar.update({
        symbol: series.symbol,
        timeframe,
        isLoading: false,
      });
      this.watchlistPanel.update({
        activeSymbol: series.symbol,
        activeMeta: series.meta,
        quotes: this.quotes,
        updatedQuoteSymbols: [series.symbol],
      });

      document.title = `${series.symbol} ${formatPrice(series.meta.regularMarketPrice, series.meta.priceHint)} (${formatPercent(series.meta.changePercent)}) · ${timeframe} — SlopChart`;
    } catch (err) {
      if (seq !== this.chartReqSeq || isAbortError(err)) return;
      const msg = err instanceof Error ? err.message : 'Unable to fetch chart data';
      this.topToolbar.update({ isLoading: false });
      this.chartOverlay.setError(msg, () => {
        void this.loadChart(symbol, timeframe, true);
      });
    } finally {
      if (this.chartAbortController === controller) {
        this.chartAbortController = null;
      }
    }
  }

  private async loadQuotesForSymbols(
    rawSymbols: string[],
    forceRefresh: boolean
  ): Promise<void> {
    const unique = Array.from(new Set(rawSymbols.map((s) => s.trim().toUpperCase()).filter(Boolean)));
    const toFetch = unique.filter((sym) => {
      if (this.loadingQuoteSymbols.has(sym)) return false;
      if (!forceRefresh && this.freshQuoteSymbols.has(sym)) return false;
      return true;
    });

    if (toFetch.length === 0) return;

    for (const sym of toFetch) {
      this.loadingQuoteSymbols.add(sym);
    }
    this.watchlistPanel.update({ isRefreshing: true });

    const enforceVisibility = !forceRefresh && toFetch.length > 1;
    const batchSize = 3;
    try {
      for (let i = 0; i < toFetch.length; i += batchSize) {
        const rawBatch = toFetch.slice(i, i + batchSize);
        // Skip rows that have already scrolled back out of view before their batch starts
        const batch = enforceVisibility
          ? rawBatch.filter((sym) => this.watchlistPanel.isSymbolVisible(sym))
          : rawBatch;
        if (batch.length === 0) continue;

        const results = await Promise.all(
          batch.map((sym) => yahooClient.getQuote(sym, { forceRefresh }))
        );
        const updatedSymbols: string[] = [];
        for (const quote of results) {
          this.quotes.set(quote.symbol, quote);
          this.freshQuoteSymbols.add(quote.symbol);
          updatedSymbols.push(quote.symbol);
        }
        this.watchlistPanel.update({
          quotes: this.quotes,
          updatedQuoteSymbols: updatedSymbols,
        });
      }
    } finally {
      for (const sym of toFetch) {
        this.loadingQuoteSymbols.delete(sym);
      }
      this.watchlistPanel.update({ isRefreshing: this.loadingQuoteSymbols.size > 0 });
    }
  }

  private async importTxtWatchlist(file: File): Promise<void> {
    const validationErr = validateTxtFile(file);
    if (validationErr) {
      this.watchlistPanel.update({
        notice: { kind: 'error', text: validationErr },
      });
      return;
    }

    try {
      const content = await file.text();
      const parsed = parseTradingViewWatchlist(content);

      if (parsed.totalSymbols === 0) {
        this.watchlistPanel.update({
          notice: {
            kind: 'error',
            text: 'No valid tickers found in the uploaded .txt file.',
          },
        });
        return;
      }

      this.watchlistSections = parsed.sections;
      this.collapsedCategories.clear();

      await Promise.all([
        cacheDB.setPref('watchlistSections', this.watchlistSections),
        cacheDB.setPref('collapsedCategories', []),
      ]);

      const catLabel = parsed.categoryCount === 1 ? 'category' : 'categories';
      this.watchlistPanel.update({
        sections: this.watchlistSections,
        collapsedCategories: this.collapsedCategories,
        notice: {
          kind: 'success',
          text: `Loaded ${parsed.totalSymbols} tickers in ${parsed.categoryCount} ${catLabel} from ${file.name}`,
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to read .txt file';
      this.watchlistPanel.update({
        notice: { kind: 'error', text: msg },
      });
    }
  }

  private async toggleCategory(categoryName: string): Promise<void> {
    if (this.collapsedCategories.has(categoryName)) {
      this.collapsedCategories.delete(categoryName);
    } else {
      this.collapsedCategories.add(categoryName);
    }
    await cacheDB.setPref('collapsedCategories', Array.from(this.collapsedCategories));
    this.watchlistPanel.update({ collapsedCategories: this.collapsedCategories });
  }

  private async addWatchlistSymbol(rawSymbol: string): Promise<void> {
    const entry = mapTradingViewToken(rawSymbol);
    if (!entry.symbol) return;

    const first = this.watchlistSections[0];
    if (!first) {
      this.watchlistSections = [{ name: 'WATCHLIST', items: [entry] }];
    } else {
      const alreadyExists = first.items.some((item) => item.symbol === entry.symbol);
      if (!alreadyExists) {
        first.items = [entry, ...first.items];
      }
      this.collapsedCategories.delete(first.name);
    }

    await cacheDB.setPref('watchlistSections', this.watchlistSections);
    this.watchlistPanel.update({
      sections: this.watchlistSections,
      collapsedCategories: this.collapsedCategories,
    });

    void this.loadQuotesForSymbols([entry.symbol], false);
  }

  private async removeWatchlistEntry(
    sectionIndex: number,
    symbol: string,
    displaySymbol: string
  ): Promise<void> {
    const sec = this.watchlistSections[sectionIndex];
    if (!sec) return;
    sec.items = sec.items.filter(
      (item) => !(item.symbol === symbol && item.displaySymbol === displaySymbol)
    );
    this.watchlistSections = this.watchlistSections.filter((s) => s.items.length > 0);
    await cacheDB.setPref('watchlistSections', this.watchlistSections);
    this.watchlistPanel.update({ sections: this.watchlistSections });
  }

  private scheduleCacheStatsRefresh(): void {
    if (this.statsRefreshTimer !== null) return;
    this.statsRefreshTimer = window.setTimeout(() => {
      this.statsRefreshTimer = null;
      void this.refreshCacheStats();
    }, 60);
  }

  private async refreshCacheStats(): Promise<void> {
    if (this.statsRefreshInFlight) {
      this.statsRefreshPending = true;
      return;
    }
    this.statsRefreshInFlight = true;
    try {
      const stats = await yahooClient.getCacheStats();
      this.topToolbar.update({ cacheStats: stats });
    } finally {
      this.statsRefreshInFlight = false;
      if (this.statsRefreshPending) {
        this.statsRefreshPending = false;
        this.scheduleCacheStatsRefresh();
      }
    }
  }

  private async clearCache(): Promise<void> {
    await yahooClient.clearCache();
    this.quotes.clear();
    this.freshQuoteSymbols.clear();
    await this.refreshCacheStats();
    void this.loadChart(this.symbol, this.timeframe, true);
    void this.loadQuotesForSymbols(this.watchlistPanel.getVisibleSymbols(), true);
  }
}

new SlopChartApp();

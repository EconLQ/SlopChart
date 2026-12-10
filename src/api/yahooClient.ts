import { cacheDB } from '../db/indexedDb';
import {
  TIMEFRAME_CONFIGS,
  type CacheStats,
  type CandleBar,
  type ChartSeriesData,
  type SymbolMeta,
  type SymbolSearchItem,
  type Timeframe,
  type WatchlistQuote,
} from '../types';
import { asFiniteNumber, asString, isAbortError, isRecord } from '../utils/validation';

const API_BASE = '/api/yahoo';
const QUOTE_TTL_MS = 15 * 60 * 1000;
const ERROR_QUOTE_TTL_MS = 6 * 60 * 60 * 1000;
const SEARCH_TTL_MS = 24 * 60 * 60 * 1000;

class YahooFetchError extends Error {
  readonly isPermanentSymbolError: boolean;
  constructor(message: string, isPermanentSymbolError: boolean) {
    super(message);
    this.name = 'YahooFetchError';
    this.isPermanentSymbolError = isPermanentSymbolError;
  }
}

interface ParsedYahooChartResult {
  meta: {
    symbol: string;
    shortName?: string;
    longName?: string;
    fullExchangeName?: string;
    exchangeName?: string;
    currency?: string;
    instrumentType?: string;
    regularMarketPrice?: number;
    regularMarketChangePercent?: number;
    regularMarketDayHigh?: number;
    regularMarketDayLow?: number;
    regularMarketVolume?: number;
    regularMarketTime?: number;
    fiftyTwoWeekHigh?: number;
    fiftyTwoWeekLow?: number;
    chartPreviousClose?: number;
    previousClose?: number;
    priceHint?: number;
  };
  timestamps: unknown[];
  opens: unknown[];
  highs: unknown[];
  lows: unknown[];
  closes: unknown[];
  volumes: unknown[];
}

interface ParsedYahooChartEnvelope {
  result: ParsedYahooChartResult | null;
  errorDescription: string | null;
  hasError: boolean;
}

function parseYahooChartEnvelope(raw: unknown): ParsedYahooChartEnvelope {
  if (!isRecord(raw) || !isRecord(raw.chart)) {
    return { result: null, errorDescription: null, hasError: false };
  }
  const chart = raw.chart;
  const errObj = isRecord(chart.error) ? chart.error : null;
  const hasError = errObj !== null;
  const errorDescription = errObj ? (asString(errObj.description) ?? null) : null;

  const first = Array.isArray(chart.result) ? chart.result[0] : undefined;
  if (!isRecord(first) || !isRecord(first.meta)) {
    return { result: null, errorDescription, hasError };
  }

  const m = first.meta;
  const indicators = isRecord(first.indicators) ? first.indicators : null;
  const quoteList = indicators && Array.isArray(indicators.quote) ? indicators.quote : [];
  const quote = isRecord(quoteList[0]) ? quoteList[0] : null;

  return {
    hasError,
    errorDescription,
    result: {
      meta: {
        symbol: asString(m.symbol) ?? '',
        shortName: asString(m.shortName),
        longName: asString(m.longName),
        fullExchangeName: asString(m.fullExchangeName),
        exchangeName: asString(m.exchangeName),
        currency: asString(m.currency),
        instrumentType: asString(m.instrumentType),
        regularMarketPrice: asFiniteNumber(m.regularMarketPrice),
        regularMarketChangePercent: asFiniteNumber(m.regularMarketChangePercent),
        regularMarketDayHigh: asFiniteNumber(m.regularMarketDayHigh),
        regularMarketDayLow: asFiniteNumber(m.regularMarketDayLow),
        regularMarketVolume: asFiniteNumber(m.regularMarketVolume),
        regularMarketTime: asFiniteNumber(m.regularMarketTime),
        fiftyTwoWeekHigh: asFiniteNumber(m.fiftyTwoWeekHigh),
        fiftyTwoWeekLow: asFiniteNumber(m.fiftyTwoWeekLow),
        chartPreviousClose: asFiniteNumber(m.chartPreviousClose),
        previousClose: asFiniteNumber(m.previousClose),
        priceHint: asFiniteNumber(m.priceHint),
      },
      timestamps: Array.isArray(first.timestamp) ? first.timestamp : [],
      opens: quote && Array.isArray(quote.open) ? quote.open : [],
      highs: quote && Array.isArray(quote.high) ? quote.high : [],
      lows: quote && Array.isArray(quote.low) ? quote.low : [],
      closes: quote && Array.isArray(quote.close) ? quote.close : [],
      volumes: quote && Array.isArray(quote.volume) ? quote.volume : [],
    },
  };
}

function parseYahooSearchPayload(raw: unknown): SymbolSearchItem[] {
  if (!isRecord(raw) || !Array.isArray(raw.quotes)) return [];
  const items: SymbolSearchItem[] = [];
  for (const entry of raw.quotes) {
    if (!isRecord(entry)) continue;
    const symbol = asString(entry.symbol)?.trim();
    if (!symbol || entry.isYahooFinance === false) continue;
    items.push({
      symbol: symbol.toUpperCase(),
      name: asString(entry.shortname) || asString(entry.longname) || symbol,
      exchange: asString(entry.exchDisp) || asString(entry.exchange) || '',
      type: asString(entry.typeDisp) || asString(entry.quoteType) || '',
    });
  }
  return items;
}

class YahooFinanceClient {
  private inFlightCharts = new Map<string, Promise<ChartSeriesData>>();
  private inFlightQuotes = new Map<string, Promise<WatchlistQuote>>();
  private inFlightSearches = new Map<string, Promise<SymbolSearchItem[]>>();
  private sessionHits = 0;
  private sessionMisses = 0;
  private statsListeners = new Set<() => void>();
  private statsNotifyQueued = false;

  onStatsChange(listener: () => void): () => void {
    this.statsListeners.add(listener);
    return () => this.statsListeners.delete(listener);
  }

  private notifyStats(): void {
    if (this.statsNotifyQueued) return;
    this.statsNotifyQueued = true;
    queueMicrotask(() => {
      this.statsNotifyQueued = false;
      for (const listener of this.statsListeners) {
        listener();
      }
    });
  }

  async pruneExpiredCache(): Promise<number> {
    const deleted = await cacheDB.pruneExpired();
    if (deleted > 0) {
      this.notifyStats();
    }
    return deleted;
  }

  async getCacheStats(): Promise<CacheStats> {
    const counts = await cacheDB.getStoreCounts();
    return {
      ...counts,
      sessionHits: this.sessionHits,
      sessionMisses: this.sessionMisses,
    };
  }

  async clearCache(): Promise<void> {
    await cacheDB.clearApiCache();
    this.sessionHits = 0;
    this.sessionMisses = 0;
    this.notifyStats();
  }

  private parseYahooResult(raw: ParsedYahooChartResult): { meta: SymbolMeta; bars: CandleBar[] } {
    const { timestamps, opens, highs, lows, closes, volumes } = raw;

    const bars: CandleBar[] = [];
    for (let i = 0; i < timestamps.length; i++) {
      const ts = asFiniteNumber(timestamps[i]);
      const o = asFiniteNumber(opens[i]);
      const h = asFiniteNumber(highs[i]);
      const l = asFiniteNumber(lows[i]);
      const c = asFiniteNumber(closes[i]);
      if (
        ts === undefined ||
        o === undefined ||
        h === undefined ||
        l === undefined ||
        c === undefined
      ) {
        continue;
      }
      const vol = asFiniteNumber(volumes[i]) ?? 0;
      bars.push({
        timestamp: ts * 1000,
        open: o,
        high: h,
        low: l,
        close: c,
        volume: vol,
      });
    }

    const m = raw.meta;
    const lastBar = bars[bars.length - 1];
    const prevBar = bars[bars.length - 2];

    const regularMarketPrice = m.regularMarketPrice ?? lastBar?.close ?? 0;

    let changePercent: number;
    let previousClose: number;
    let change: number;

    if (typeof m.regularMarketChangePercent === 'number' && !Number.isNaN(m.regularMarketChangePercent)) {
      changePercent = m.regularMarketChangePercent;
      previousClose =
        1 + changePercent / 100 !== 0
          ? regularMarketPrice / (1 + changePercent / 100)
          : m.previousClose ?? prevBar?.close ?? regularMarketPrice;
      change = regularMarketPrice - previousClose;
    } else {
      previousClose = m.previousClose ?? prevBar?.close ?? m.chartPreviousClose ?? regularMarketPrice;
      change = regularMarketPrice - previousClose;
      changePercent = previousClose !== 0 ? (change / previousClose) * 100 : 0;
    }

    const meta: SymbolMeta = {
      symbol: (m.symbol || '').toUpperCase(),
      name: m.shortName || m.longName || m.symbol || '',
      exchange: m.fullExchangeName || m.exchangeName || '',
      currency: m.currency || 'USD',
      instrumentType: m.instrumentType || '',
      regularMarketPrice,
      previousClose,
      change,
      changePercent,
      dayHigh: m.regularMarketDayHigh ?? lastBar?.high,
      dayLow: m.regularMarketDayLow ?? lastBar?.low,
      fiftyTwoWeekHigh: m.fiftyTwoWeekHigh,
      fiftyTwoWeekLow: m.fiftyTwoWeekLow,
      volume: m.regularMarketVolume ?? lastBar?.volume,
      marketTime: m.regularMarketTime ? m.regularMarketTime * 1000 : lastBar?.timestamp,
      priceHint: m.priceHint ?? 2,
    };

    return { meta, bars };
  }

  private aggregateBarsTo4H(hourlyBars: CandleBar[]): CandleBar[] {
    if (hourlyBars.length === 0) return [];
    const fourHoursMs = 4 * 60 * 60 * 1000;
    const buckets = new Map<number, CandleBar>();
    for (const bar of hourlyBars) {
      const bucketTs = Math.floor(bar.timestamp / fourHoursMs) * fourHoursMs;
      const existing = buckets.get(bucketTs);
      if (!existing) {
        buckets.set(bucketTs, { ...bar, timestamp: bucketTs });
      } else {
        existing.high = Math.max(existing.high, bar.high);
        existing.low = Math.min(existing.low, bar.low);
        existing.close = bar.close;
        existing.volume += bar.volume;
      }
    }
    return Array.from(buckets.values()).sort((a, b) => a.timestamp - b.timestamp);
  }

  private async fetchYahooChart(
    symbol: string,
    interval: string,
    range: string,
    signal?: AbortSignal
  ): Promise<ParsedYahooChartResult> {
    const encoded = encodeURIComponent(symbol.trim().toUpperCase());
    const url = `${API_BASE}/v8/finance/chart/${encoded}?interval=${encodeURIComponent(interval)}&range=${encodeURIComponent(range)}&includePrePost=false`;
    const res = await fetch(url, signal ? { signal } : undefined);
    let envelope: ParsedYahooChartEnvelope = {
      result: null,
      errorDescription: null,
      hasError: false,
    };
    try {
      const raw: unknown = await res.json();
      envelope = parseYahooChartEnvelope(raw);
    } catch {
      // Malformed or empty JSON body; handled below
    }

    if (!res.ok || envelope.hasError || !envelope.result) {
      const msg =
        envelope.errorDescription ||
        `No chart data found for "${symbol.toUpperCase()}" (HTTP ${res.status})`;
      const isPermanent =
        res.status === 404 ||
        res.status === 400 ||
        envelope.hasError ||
        (res.ok && !envelope.result);
      throw new YahooFetchError(msg, isPermanent);
    }

    return envelope.result;
  }

  async getChartData(
    rawSymbol: string,
    timeframe: Timeframe,
    options: { forceRefresh?: boolean; signal?: AbortSignal } = {}
  ): Promise<ChartSeriesData> {
    const symbol = rawSymbol.trim().toUpperCase();
    const config = TIMEFRAME_CONFIGS[timeframe];
    const cacheKey = cacheDB.candleKey(symbol, timeframe);

    const cached = await cacheDB.getCandles(symbol, timeframe);
    const now = Date.now();

    if (!options.forceRefresh && cached && cached.expiresAt > now && cached.bars.length > 0) {
      this.sessionHits += 1;
      this.notifyStats();
      return {
        symbol,
        timeframe,
        meta: cached.meta,
        bars: cached.bars,
        fetchedAt: cached.cachedAt,
        fromCache: true,
      };
    }

    if (!options.signal) {
      const existingReq = this.inFlightCharts.get(cacheKey);
      if (existingReq) return existingReq;
    }

    const reqPromise = (async (): Promise<ChartSeriesData> => {
      try {
        this.sessionMisses += 1;
        let rawResult: ParsedYahooChartResult;
        let needsAggregate4H = false;

        try {
          rawResult = await this.fetchYahooChart(
            symbol,
            config.yahooInterval,
            config.yahooRange,
            options.signal
          );
        } catch (err) {
          if (isAbortError(err)) throw err;
          if (timeframe === '4H') {
            rawResult = await this.fetchYahooChart(symbol, '60m', '6mo', options.signal);
            needsAggregate4H = true;
          } else {
            throw err;
          }
        }

        const parsed = this.parseYahooResult(rawResult);
        const bars = needsAggregate4H ? this.aggregateBarsTo4H(parsed.bars) : parsed.bars;

        if (bars.length === 0) {
          throw new Error(`No candlestick bars returned for "${symbol}"`);
        }

        // Also update the quote cache with fresh metadata keyed by requested symbol.
        const quote: WatchlistQuote = {
          symbol,
          name: parsed.meta.name,
          exchange: parsed.meta.exchange,
          currency: parsed.meta.currency,
          lastPrice: parsed.meta.regularMarketPrice,
          change: parsed.meta.change,
          changePercent: parsed.meta.changePercent,
          volume: parsed.meta.volume,
          dayHigh: parsed.meta.dayHigh,
          dayLow: parsed.meta.dayLow,
          priceHint: parsed.meta.priceHint,
          fetchedAt: Date.now(),
          fromCache: false,
        };
        await Promise.all([
          cacheDB.setCandles(symbol, timeframe, parsed.meta, bars, config.ttlMs),
          cacheDB.setQuote(quote, QUOTE_TTL_MS),
        ]);

        this.notifyStats();

        return {
          symbol: parsed.meta.symbol || symbol,
          timeframe,
          meta: parsed.meta,
          bars,
          fetchedAt: Date.now(),
          fromCache: false,
        };
      } catch (err) {
        if (isAbortError(err)) {
          throw err;
        }
        // Fallback to stale IndexedDB cache if offline or rate-limited
        if (cached && cached.bars.length > 0) {
          this.notifyStats();
          return {
            symbol,
            timeframe,
            meta: cached.meta,
            bars: cached.bars,
            fetchedAt: cached.cachedAt,
            fromCache: true,
          };
        }
        throw err;
      } finally {
        if (!options.signal) {
          this.inFlightCharts.delete(cacheKey);
        }
      }
    })();

    if (!options.signal) {
      this.inFlightCharts.set(cacheKey, reqPromise);
    }
    return reqPromise;
  }

  async getCachedQuotesSnapshot(): Promise<{
    quotes: Map<string, WatchlistQuote>;
    freshSymbols: Set<string>;
  }> {
    const records = await cacheDB.getAllQuotes();
    const quotes = new Map<string, WatchlistQuote>();
    const freshSymbols = new Set<string>();
    const now = Date.now();

    for (const rec of records) {
      const sym = rec.symbol.toUpperCase();
      quotes.set(sym, { ...rec.quote, symbol: sym, fromCache: true });
      if (rec.expiresAt > now) {
        freshSymbols.add(sym);
      }
    }

    if (freshSymbols.size > 0) {
      this.sessionHits += freshSymbols.size;
      this.notifyStats();
    }

    return { quotes, freshSymbols };
  }

  async getQuote(
    rawSymbol: string,
    options: { forceRefresh?: boolean } = {}
  ): Promise<WatchlistQuote> {
    const symbol = rawSymbol.trim().toUpperCase();
    const cached = await cacheDB.getQuote(symbol);
    const now = Date.now();

    if (!options.forceRefresh && cached && cached.expiresAt > now) {
      this.sessionHits += 1;
      this.notifyStats();
      return { ...cached.quote, symbol, fromCache: true };
    }

    const existingReq = this.inFlightQuotes.get(symbol);
    if (existingReq) return existingReq;

    const reqPromise = (async (): Promise<WatchlistQuote> => {
      try {
        this.sessionMisses += 1;
        const rawResult = await this.fetchYahooChart(symbol, '1d', '5d');
        const { meta } = this.parseYahooResult(rawResult);
        const quote: WatchlistQuote = {
          symbol,
          name: meta.name,
          exchange: meta.exchange,
          currency: meta.currency,
          lastPrice: meta.regularMarketPrice,
          change: meta.change,
          changePercent: meta.changePercent,
          volume: meta.volume,
          dayHigh: meta.dayHigh,
          dayLow: meta.dayLow,
          priceHint: meta.priceHint,
          fetchedAt: Date.now(),
          fromCache: false,
        };
        await cacheDB.setQuote(quote, QUOTE_TTL_MS);
        this.notifyStats();
        return quote;
      } catch (err) {
        if (cached && !cached.quote.error) {
          return { ...cached.quote, symbol, fromCache: true };
        }
        const errorQuote: WatchlistQuote = {
          symbol,
          name: symbol,
          exchange: '',
          currency: 'USD',
          lastPrice: Number.NaN,
          change: Number.NaN,
          changePercent: Number.NaN,
          priceHint: 2,
          fetchedAt: Date.now(),
          error: err instanceof Error ? err.message : 'Failed to load',
        };
        // Negative-cache delisted/invalid tickers in IndexedDB so scrolling never storms Yahoo again
        if (err instanceof YahooFetchError && err.isPermanentSymbolError) {
          await cacheDB.setQuote(errorQuote, ERROR_QUOTE_TTL_MS);
        }
        this.notifyStats();
        return errorQuote;
      } finally {
        this.inFlightQuotes.delete(symbol);
      }
    })();

    this.inFlightQuotes.set(symbol, reqPromise);
    return reqPromise;
  }

  async searchSymbols(
    query: string,
    options: { signal?: AbortSignal } = {}
  ): Promise<SymbolSearchItem[]> {
    const normalized = query.trim();
    if (!normalized) return [];

    const cached = await cacheDB.getSearch(normalized);
    if (cached && cached.expiresAt > Date.now()) {
      this.sessionHits += 1;
      this.notifyStats();
      return cached.items;
    }

    const key = normalized.toLowerCase();
    if (!options.signal) {
      const existing = this.inFlightSearches.get(key);
      if (existing) return existing;
    }

    const reqPromise = (async (): Promise<SymbolSearchItem[]> => {
      try {
        this.sessionMisses += 1;
        const url = `${API_BASE}/v1/finance/search?q=${encodeURIComponent(normalized)}&quotesCount=10&newsCount=0`;
        const res = await fetch(url, options.signal ? { signal: options.signal } : undefined);
        if (!res.ok) return cached?.items ?? [];
        const raw: unknown = await res.json();
        const items = parseYahooSearchPayload(raw);

        await cacheDB.setSearch(normalized, items, SEARCH_TTL_MS);
        this.notifyStats();
        return items;
      } catch (err) {
        if (isAbortError(err)) throw err;
        return cached?.items ?? [];
      } finally {
        if (!options.signal) {
          this.inFlightSearches.delete(key);
        }
      }
    })();

    if (!options.signal) {
      this.inFlightSearches.set(key, reqPromise);
    }
    return reqPromise;
  }
}

export const yahooClient = new YahooFinanceClient();

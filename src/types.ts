export type Timeframe = '1H' | '4H' | '1D' | '1W' | '1M';

export const TIMEFRAMES: readonly Timeframe[] = ['1H', '4H', '1D', '1W', '1M'] as const;

export interface TimeframeConfig {
  id: Timeframe;
  label: string;
  description: string;
  yahooInterval: string;
  yahooRange: string;
  ttlMs: number;
  klinePeriod: {
    type: 'hour' | 'day' | 'week' | 'month';
    span: number;
  };
}

export const TIMEFRAME_CONFIGS: Record<Timeframe, TimeframeConfig> = {
  '1H': {
    id: '1H',
    label: '1H',
    description: '1 hour',
    yahooInterval: '60m',
    yahooRange: '3mo',
    ttlMs: 5 * 60 * 1000,
    klinePeriod: { type: 'hour', span: 1 },
  },
  '4H': {
    id: '4H',
    label: '4H',
    description: '4 hours',
    yahooInterval: '4h',
    yahooRange: '1y',
    ttlMs: 15 * 60 * 1000,
    klinePeriod: { type: 'hour', span: 4 },
  },
  '1D': {
    id: '1D',
    label: '1D',
    description: '1 day',
    yahooInterval: '1d',
    yahooRange: '2y',
    ttlMs: 30 * 60 * 1000,
    klinePeriod: { type: 'day', span: 1 },
  },
  '1W': {
    id: '1W',
    label: '1W',
    description: '1 week',
    yahooInterval: '1wk',
    yahooRange: '5y',
    ttlMs: 2 * 60 * 60 * 1000,
    klinePeriod: { type: 'week', span: 1 },
  },
  '1M': {
    id: '1M',
    label: '1M',
    description: '1 month',
    yahooInterval: '1mo',
    yahooRange: 'max',
    ttlMs: 6 * 60 * 60 * 1000,
    klinePeriod: { type: 'month', span: 1 },
  },
};

export type CandleBar = {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export interface SymbolMeta {
  symbol: string;
  name: string;
  exchange: string;
  currency: string;
  instrumentType: string;
  regularMarketPrice: number;
  previousClose: number;
  change: number;
  changePercent: number;
  dayHigh?: number;
  dayLow?: number;
  fiftyTwoWeekHigh?: number;
  fiftyTwoWeekLow?: number;
  volume?: number;
  marketTime?: number;
  priceHint: number;
}

export interface ChartSeriesData {
  symbol: string;
  timeframe: Timeframe;
  meta: SymbolMeta;
  bars: CandleBar[];
  fetchedAt: number;
  fromCache: boolean;
}

export interface WatchlistQuoteOk {
  kind: 'ok';
  symbol: string;
  name: string;
  exchange: string;
  currency: string;
  lastPrice: number;
  change: number;
  changePercent: number;
  volume?: number;
  dayHigh?: number;
  dayLow?: number;
  priceHint: number;
  fetchedAt: number;
  fromCache?: boolean;
}

export interface WatchlistQuoteError {
  kind: 'error';
  symbol: string;
  error: string;
  fetchedAt: number;
  fromCache?: boolean;
}

export type WatchlistQuote = WatchlistQuoteOk | WatchlistQuoteError;

export interface SymbolSearchItem {
  symbol: string;
  name: string;
  exchange: string;
  type: string;
}

export interface CacheStats {
  candleEntries: number;
  quoteEntries: number;
  searchEntries: number;
  sessionHits: number;
  sessionMisses: number;
}

export type ChartVisualType = 'candle_solid' | 'candle_stroke' | 'area';

export type ThemeMode = 'light' | 'dark';

export interface ChartColorSettings {
  canvasBg: string;
  upBody: string;
  downBody: string;
  upBorder: string;
  downBorder: string;
  upWick: string;
  downWick: string;
}

export const DEFAULT_CHART_COLORS: ChartColorSettings = {
  canvasBg: '#ffffff',
  upBody: '#089981',
  downBody: '#f23645',
  upBorder: '#089981',
  downBorder: '#f23645',
  upWick: '#089981',
  downWick: '#f23645',
};

export type IndicatorId = 'EMA' | 'MA' | 'BOLL' | 'RSI' | 'MACD';

export type DrawingToolId =
  | 'cursor'
  | 'segment'
  | 'horizontalStraightLine'
  | 'rayLine'
  | 'priceLine'
  | 'parallelStraightLine'
  | 'fibonacciLine'
  | 'simpleAnnotation';

export interface SavedDrawingPoint {
  timestamp?: number;
  dataIndex?: number;
  value: number;
}

export interface SavedDrawing {
  id: string;
  name: string;
  paneId: string;
  points: SavedDrawingPoint[];
  extendData?: unknown;
}

export interface WatchlistEntry {
  /** Yahoo Finance query symbol (e.g. ^GSPC, CL=F, AAPL) */
  symbol: string;
  /** TradingView-style display label (e.g. SPX, USOIL, AAPL) */
  displaySymbol: string;
  /** Original TradingView token if imported (e.g. TVC:USOIL) */
  sourceRaw?: string;
}

export interface WatchlistSection {
  name: string;
  items: WatchlistEntry[];
}

export const DEFAULT_WATCHLIST_SECTIONS: WatchlistSection[] = [
  {
    name: 'INDICES & ETFS',
    items: [
      { symbol: 'IWM', displaySymbol: 'IWM' },
      { symbol: '^GSPC', displaySymbol: 'SPX' },
      { symbol: 'SPY', displaySymbol: 'SPY' },
      { symbol: 'QQQ', displaySymbol: 'QQQ' },
      { symbol: '^VIX', displaySymbol: 'VIX' },
      { symbol: 'DX-Y.NYB', displaySymbol: 'DXY' },
    ],
  },
  {
    name: 'STOCKS',
    items: [
      { symbol: 'AAPL', displaySymbol: 'AAPL' },
      { symbol: 'TSLA', displaySymbol: 'TSLA' },
      { symbol: 'NVDA', displaySymbol: 'NVDA' },
      { symbol: 'MSFT', displaySymbol: 'MSFT' },
      { symbol: 'NFLX', displaySymbol: 'NFLX' },
      { symbol: 'AMZN', displaySymbol: 'AMZN' },
    ],
  },
  {
    name: 'CRYPTO',
    items: [
      { symbol: 'BTC-USD', displaySymbol: 'BTCUSD' },
      { symbol: 'ETH-USD', displaySymbol: 'ETHUSD' },
    ],
  },
];

export const DEFAULT_WATCHLIST: string[] = DEFAULT_WATCHLIST_SECTIONS.flatMap((s) =>
  s.items.map((i) => i.symbol)
);

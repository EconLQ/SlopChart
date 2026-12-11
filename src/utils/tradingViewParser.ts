import type { WatchlistEntry, WatchlistSection } from '../types';

export interface ParsedWatchlistResult {
  sections: WatchlistSection[];
  totalSymbols: number;
  categoryCount: number;
}

/**
 * Exact TradingView -> Yahoo Finance overrides for well-known indices,
 * commodities, yields, futures, and crypto symbols.
 */
const EXACT_SYMBOL_MAP: Record<string, string> = {
  // Commodities & Metals
  'TVC:USOIL': 'CL=F',
  'TVC:UKOIL': 'BZ=F',
  'CURRENCYCOM:NATURALGAS': 'NG=F',
  'MOEX:NG1!': 'NG=F',
  'TVC:SILVER': 'SI=F',
  'FOREXCOM:XAGUSD': 'SI=F',
  'OANDA:XAGUSD': 'SI=F',
  'TVC:GOLD': 'GC=F',
  'FOREXCOM:XAUUSD': 'GC=F',
  'OANDA:XAUUSD': 'GC=F',
  'TVC:PLATINUM': 'PL=F',
  'OANDA:XPTUSD': 'PL=F',
  'OANDA:XPDUSD': 'PA=F',
  'MCX:COPPER1!': 'HG=F',
  'COMEX:HG1!': 'HG=F',
  'MCX:ALUMINIUM1!': 'ALI=F',
  'OANDA:SUGARUSD': 'SB=F',
  'CBOT:ZS1!': 'ZS=F',
  'CBOT:ZW1!': 'ZW=F',
  'CBOT:ZC1!': 'ZC=F',
  'GLOBALPRIME:CORN': 'ZC=F',
  'CME:LE1!': 'LE=F',
  'ICEUS:KC1!': 'KC=F',
  'ICEEUR:RC1!': 'RC=F',
  'TVC:TRJEFFCRB': '^TRCCRB',

  // Volatility & US Indices
  'CBOE:VVIX': '^VVIX',
  'TVC:VIX': '^VIX',
  'CBOE:VIX': '^VIX',
  'CBOE:VXN': '^VXN',
  'CBOE:GVZ': '^GVZ',
  'CBOE:RVX': '^RVX',
  'SP:SPX': '^GSPC',
  'CURRENCYCOM:US500': '^GSPC',
  'TVC:NDX': '^NDX',
  'NASDAQ:NDX': '^NDX',
  'TVC:DJI': '^DJI',
  'DJ:DJI': '^DJI',
  'TVC:RUT': '^RUT',

  // Currencies & DXY
  'TVC:DXY': 'DX-Y.NYB',

  // Yields
  'TVC:US10Y': '^TNX',
  'OANDA:USB10YUSD': '^TNX',
  'TVC:TNX': '^TNX',
  'TVC:US30Y': '^TYX',
  'OANDA:USB30YUSD': '^TYX',
  'TVC:US05Y': '^FVX',
  'TVC:US02Y': '^IRX',

  // World Indices
  'TVC:SXXP': '^STOXX',
  'TVC:STI': '^STI',
  'TVC:NI225': '^N225',
  'OANDA:AU200AUD': '^AXJO',
  'KRX:KOSPI': '^KS11',
  'NSE:NIFTY': '^NSEI',
  'OANDA:IN50USD': '^NSEI',
  'CURRENCYCOM:UK100': '^FTSE',
  'TVC:DEU40': '^GDAXI',
  'FOREXCOM:CH20': '^SSMI',
  'TSX:TSX': '^GSPTSE',
  'TSX:TSXE': '^JX',
  'TVC:CAC40': '^FCHI',
  'CURRENCYCOM:IT40': 'FTSEMIB.MI',
  'TVC:IBEX35': '^IBEX',
  'GPW:WIG20': 'WIG20.WA',
  'GPW:WIG': 'WIG.WA',
  'TADAWUL:TASI': '^TASI.SR',
  'MOEX:IMOEX': 'IMOEX.ME',

  // Crypto aliases
  'BITMEX:XBT': 'BTC-USD',
  'CME:BTC1!': 'BTC-USD',
  'BINANCE:BTCUSDT': 'BTC-USD',
  'BINANCE:ETHUSDT': 'ETH-USD',
  'BINANCE:BNBUSD': 'BNB-USD',
  'BINANCE:BNBUSDT': 'BNB-USD',
  'FTX:SOLUSD': 'SOL-USD',
  'BITSTAMP:ETHUSD': 'ETH-USD',
  'BITSTAMP:BTCUSD': 'BTC-USD',
};

const EXCHANGE_SUFFIX_MAP: Record<string, string> = {
  TSX: '.TO',
  TSXV: '.V',
  ASX: '.AX',
  LSE: '.L',
  XETR: '.DE',
  FWB: '.F',
  EPA: '.PA',
  BIT: '.MI',
  BME: '.MC',
  AMS: '.AS',
  SIX: '.SW',
  HKEX: '.HK',
  TSE: '.T',
  KRX: '.KS',
  NSE: '.NS',
  BSE: '.BO',
  GPW: '.WA',
  MOEX: '.ME',
  TADAWUL: '.SR',
  SGX: '.SI',
  NZX: '.NZ',
};

const FOREX_EXCHANGES = new Set(['FX', 'FX_IDC', 'FOREXCOM', 'OANDA', 'ICE', 'PEPPERSTONE']);
const CRYPTO_EXCHANGES = new Set([
  'BINANCE',
  'COINBASE',
  'KRAKEN',
  'BITSTAMP',
  'BITMEX',
  'FTX',
  'BYBIT',
  'OKX',
  'KUCOIN',
  'CRYPTO',
]);

/**
 * Maps a raw TradingView token (e.g. `AMEX:IWM`, `TVC:USOIL`, `FX:EURUSD`, `TSX:U.UN`)
 * into a Yahoo Finance query symbol + clean display label.
 */
export function mapTradingViewToken(rawToken: string): WatchlistEntry {
  const cleaned = rawToken.trim().toUpperCase();
  const hasColon = cleaned.includes(':');
  const [exchange = '', rawTicker = cleaned] = hasColon ? cleaned.split(':', 2) : ['', cleaned];
  const displaySymbol = rawTicker || cleaned;

  const exactMatch = EXACT_SYMBOL_MAP[cleaned];
  if (exactMatch) {
    return {
      symbol: exactMatch,
      displaySymbol,
      sourceRaw: cleaned,
    };
  }

  // Forex pairs (6 letters like EURUSD, USDUAH, USDJPY)
  if (FOREX_EXCHANGES.has(exchange) && /^[A-Z]{6}$/.test(rawTicker)) {
    return {
      symbol: `${rawTicker}=X`,
      displaySymbol,
      sourceRaw: cleaned,
    };
  }

  // Crypto pairs like BTCUSDT, ETHUSD, SOLUSDT
  if (CRYPTO_EXCHANGES.has(exchange)) {
    const cryptoMatch = rawTicker.match(/^([A-Z0-9]{2,10}?)(USDT|USDC|USD|BUSD)$/);
    if (cryptoMatch) {
      const base = cryptoMatch[1] === 'XBT' ? 'BTC' : cryptoMatch[1];
      return {
        symbol: `${base}-USD`,
        displaySymbol,
        sourceRaw: cleaned,
      };
    }
  }

  // Continuous futures (e.g. ES1!, NQ1!, CL1!)
  if (/^[A-Z]{1,4}1!$/.test(rawTicker)) {
    const root = rawTicker.slice(0, -2);
    return {
      symbol: `${root}=F`,
      displaySymbol,
      sourceRaw: cleaned,
    };
  }

  // Non-US stock exchange suffixes (e.g. TSX:U.UN -> U-UN.TO, ASX:HMX -> HMX.AX)
  const suffix = EXCHANGE_SUFFIX_MAP[exchange];
  if (suffix) {
    const normalized = rawTicker.replace(/\./g, '-');
    return {
      symbol: normalized.endsWith(suffix) ? normalized : `${normalized}${suffix}`,
      displaySymbol,
      sourceRaw: cleaned,
    };
  }

  // US equities / ETFs / OTC (AMEX, NYSE, NASDAQ, ARCA, BATS, OTC, or bare symbol)
  const yahooTicker = rawTicker.replace(/\./g, '-');
  return {
    symbol: yahooTicker,
    displaySymbol,
    sourceRaw: hasColon ? cleaned : undefined,
  };
}

/**
 * Validates that an uploaded File is strictly a .txt file.
 */
export function validateTxtFile(file: File): string | null {
  const nameLower = file.name.toLowerCase();
  if (!nameLower.endsWith('.txt')) {
    return 'Only .txt files are allowed. Please select a TradingView exported .txt watchlist.';
  }
  if (file.type && file.type !== 'text/plain') {
    return `Invalid file type "${file.type}". Only plain text (.txt) files are supported.`;
  }
  if (file.size === 0) {
    return 'The selected .txt file is empty.';
  }
  if (file.size > 2 * 1024 * 1024) {
    return 'File is too large (max 2 MB).';
  }
  return null;
}

/**
 * Parses a TradingView exported watchlist .txt content into categorized sections.
 * Supports comma-separated and/or newline-separated entries with `###CATEGORY` markers.
 */
export function parseTradingViewWatchlist(text: string): ParsedWatchlistResult {
  const sanitized = text.replace(/^\uFEFF/, ''); // Strip UTF-8 BOM if present
  const tokens = sanitized
    .split(/[,\r\n]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const sections: WatchlistSection[] = [];
  let currentSection: WatchlistSection | null = null;
  let seenInSection = new Set<string>();

  for (const token of tokens) {
    if (token.startsWith('###')) {
      const categoryName = token.replace(/^#+\s*/, '').trim() || 'UNCATEGORIZED';
      currentSection = { name: categoryName, items: [] };
      sections.push(currentSection);
      seenInSection = new Set<string>();
      continue;
    }

    if (!currentSection) {
      currentSection = { name: 'WATCHLIST', items: [] };
      sections.push(currentSection);
      seenInSection = new Set<string>();
    }

    const entry = mapTradingViewToken(token);
    if (!entry.symbol) continue;

    // Avoid duplicate rows inside the same category
    const dedupKey = `${entry.displaySymbol}::${entry.symbol}`;
    if (seenInSection.has(dedupKey)) continue;
    seenInSection.add(dedupKey);

    currentSection.items.push(entry);
  }

  // Drop any empty sections
  const nonEmptySections = sections.filter((s) => s.items.length > 0);
  const totalSymbols = nonEmptySections.reduce((sum, s) => sum + s.items.length, 0);

  return {
    sections: nonEmptySections,
    totalSymbols,
    categoryCount: nonEmptySections.length,
  };
}

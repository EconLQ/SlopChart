import type {
  CandleBar,
  SavedDrawing,
  SymbolMeta,
  SymbolSearchItem,
  Timeframe,
  WatchlistQuote,
} from '../types';

const DB_NAME = 'tw-clone-yahoo-cache';
const DB_VERSION = 2;

const STORES = {
  CANDLES: 'candles',
  QUOTES: 'quotes',
  SEARCHES: 'searches',
  PREFS: 'prefs',
  DRAWINGS: 'drawings',
} as const;

export interface CachedCandlesRecord {
  key: string;
  symbol: string;
  timeframe: Timeframe;
  meta: SymbolMeta;
  bars: CandleBar[];
  cachedAt: number;
  expiresAt: number;
}

export interface CachedQuoteRecord {
  symbol: string;
  quote: WatchlistQuote;
  cachedAt: number;
  expiresAt: number;
}

export interface CachedSearchRecord {
  query: string;
  items: SymbolSearchItem[];
  cachedAt: number;
  expiresAt: number;
}

interface PrefRecord {
  key: string;
  value: unknown;
}

interface DrawingsRecord {
  symbol: string;
  drawings: SavedDrawing[];
  updatedAt: number;
}

export class MarketCacheDB {
  private dbPromise: Promise<IDBDatabase | null> | null = null;
  private memoryFallback = new Map<string, unknown>();

  private open(): Promise<IDBDatabase | null> {
    if (this.dbPromise) return this.dbPromise;

    if (typeof indexedDB === 'undefined') {
      this.dbPromise = Promise.resolve(null);
      return this.dbPromise;
    }

    this.dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);

        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORES.CANDLES)) {
            const store = db.createObjectStore(STORES.CANDLES, { keyPath: 'key' });
            store.createIndex('expiresAt', 'expiresAt', { unique: false });
          }
          if (!db.objectStoreNames.contains(STORES.QUOTES)) {
            const store = db.createObjectStore(STORES.QUOTES, { keyPath: 'symbol' });
            store.createIndex('expiresAt', 'expiresAt', { unique: false });
          }
          if (!db.objectStoreNames.contains(STORES.SEARCHES)) {
            const store = db.createObjectStore(STORES.SEARCHES, { keyPath: 'query' });
            store.createIndex('expiresAt', 'expiresAt', { unique: false });
          }
          if (!db.objectStoreNames.contains(STORES.PREFS)) {
            db.createObjectStore(STORES.PREFS, { keyPath: 'key' });
          }
          if (!db.objectStoreNames.contains(STORES.DRAWINGS)) {
            db.createObjectStore(STORES.DRAWINGS, { keyPath: 'symbol' });
          }
        };

        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });

    return this.dbPromise;
  }

  private async getRecord<T>(storeName: string, key: string): Promise<T | null> {
    const db = await this.open();
    if (!db) {
      return (this.memoryFallback.get(`${storeName}::${key}`) as T | undefined) ?? null;
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readonly');
        const store = tx.objectStore(storeName);
        const req = store.get(key);
        req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  private async putRecord<T>(storeName: string, keyForMem: string, value: T): Promise<void> {
    const db = await this.open();
    if (!db) {
      this.memoryFallback.set(`${storeName}::${keyForMem}`, value);
      return;
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).put(value);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  private async countStore(storeName: string): Promise<number> {
    const db = await this.open();
    if (!db) {
      let count = 0;
      for (const k of this.memoryFallback.keys()) {
        if (k.startsWith(`${storeName}::`)) count += 1;
      }
      return count;
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).count();
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(0);
      } catch {
        resolve(0);
      }
    });
  }

  private async clearStore(storeName: string): Promise<void> {
    const db = await this.open();
    if (!db) {
      for (const k of Array.from(this.memoryFallback.keys())) {
        if (k.startsWith(`${storeName}::`)) this.memoryFallback.delete(k);
      }
      return;
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  candleKey(symbol: string, timeframe: Timeframe): string {
    return `${symbol.toUpperCase()}::${timeframe}`;
  }

  async getCandles(symbol: string, timeframe: Timeframe): Promise<CachedCandlesRecord | null> {
    return this.getRecord<CachedCandlesRecord>(STORES.CANDLES, this.candleKey(symbol, timeframe));
  }

  async setCandles(
    symbol: string,
    timeframe: Timeframe,
    meta: SymbolMeta,
    bars: CandleBar[],
    ttlMs: number
  ): Promise<void> {
    const now = Date.now();
    const key = this.candleKey(symbol, timeframe);
    const record: CachedCandlesRecord = {
      key,
      symbol: symbol.toUpperCase(),
      timeframe,
      meta,
      bars,
      cachedAt: now,
      expiresAt: now + ttlMs,
    };
    await this.putRecord(STORES.CANDLES, key, record);
  }

  async getQuote(symbol: string): Promise<CachedQuoteRecord | null> {
    return this.getRecord<CachedQuoteRecord>(STORES.QUOTES, symbol.toUpperCase());
  }

  async getAllQuotes(): Promise<CachedQuoteRecord[]> {
    const db = await this.open();
    if (!db) {
      const out: CachedQuoteRecord[] = [];
      for (const [k, v] of this.memoryFallback.entries()) {
        if (k.startsWith(`${STORES.QUOTES}::`)) {
          out.push(v as CachedQuoteRecord);
        }
      }
      return out;
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORES.QUOTES, 'readonly');
        const req = tx.objectStore(STORES.QUOTES).getAll();
        req.onsuccess = () => resolve((req.result as CachedQuoteRecord[]) ?? []);
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });
  }

  async setQuote(quote: WatchlistQuote, ttlMs: number): Promise<void> {
    const now = Date.now();
    const normalizedSymbol = quote.symbol.toUpperCase();
    const record: CachedQuoteRecord = {
      symbol: normalizedSymbol,
      quote: { ...quote, symbol: normalizedSymbol },
      cachedAt: now,
      expiresAt: now + ttlMs,
    };
    await this.putRecord(STORES.QUOTES, normalizedSymbol, record);
  }

  async getSearch(query: string): Promise<CachedSearchRecord | null> {
    return this.getRecord<CachedSearchRecord>(STORES.SEARCHES, query.trim().toLowerCase());
  }

  async setSearch(query: string, items: SymbolSearchItem[], ttlMs: number): Promise<void> {
    const now = Date.now();
    const normalized = query.trim().toLowerCase();
    const record: CachedSearchRecord = {
      query: normalized,
      items,
      cachedAt: now,
      expiresAt: now + ttlMs,
    };
    await this.putRecord(STORES.SEARCHES, normalized, record);
  }

  async getPref<T>(key: string, fallback: T): Promise<T> {
    const record = await this.getRecord<PrefRecord>(STORES.PREFS, key);
    if (!record || record.value === undefined) return fallback;
    return record.value as T;
  }

  async setPref<T>(key: string, value: T): Promise<void> {
    await this.putRecord<PrefRecord>(STORES.PREFS, key, { key, value });
  }

  async getDrawings(symbol: string): Promise<SavedDrawing[]> {
    const record = await this.getRecord<DrawingsRecord>(STORES.DRAWINGS, symbol.toUpperCase());
    if (!record || !Array.isArray(record.drawings)) return [];
    return record.drawings;
  }

  async setDrawings(symbol: string, drawings: SavedDrawing[]): Promise<void> {
    const normalized = symbol.toUpperCase();
    const record: DrawingsRecord = {
      symbol: normalized,
      drawings,
      updatedAt: Date.now(),
    };
    await this.putRecord<DrawingsRecord>(STORES.DRAWINGS, normalized, record);
  }

  async getStoreCounts(): Promise<{
    candleEntries: number;
    quoteEntries: number;
    searchEntries: number;
  }> {
    const [candleEntries, quoteEntries, searchEntries] = await Promise.all([
      this.countStore(STORES.CANDLES),
      this.countStore(STORES.QUOTES),
      this.countStore(STORES.SEARCHES),
    ]);
    return { candleEntries, quoteEntries, searchEntries };
  }

  async clearApiCache(): Promise<void> {
    await Promise.all([
      this.clearStore(STORES.CANDLES),
      this.clearStore(STORES.QUOTES),
      this.clearStore(STORES.SEARCHES),
    ]);
  }
}

export const cacheDB = new MarketCacheDB();

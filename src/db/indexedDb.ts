import type {
  CandleBar,
  SavedDrawing,
  SymbolMeta,
  SymbolSearchItem,
  Timeframe,
  WatchlistQuote,
} from '../types';

const DB_NAME = 'slopchart-yahoo-cache';
const DB_VERSION = 1;

const STORES = {
  CANDLES: 'candles',
  QUOTES: 'quotes',
  SEARCHES: 'searches',
  PREFS: 'prefs',
  DRAWINGS: 'drawings',
} as const;

type StoreName = (typeof STORES)[keyof typeof STORES];

interface StoreIndexSchema {
  readonly name: string;
  readonly keyPath: string;
  readonly unique?: boolean;
}

interface StoreSchema {
  readonly keyPath: string;
  readonly indexes?: readonly StoreIndexSchema[];
}

const STORE_SCHEMAS: Record<StoreName, StoreSchema> = {
  [STORES.CANDLES]: {
    keyPath: 'key',
    indexes: [{ name: 'expiresAt', keyPath: 'expiresAt' }],
  },
  [STORES.QUOTES]: {
    keyPath: 'symbol',
    indexes: [{ name: 'expiresAt', keyPath: 'expiresAt' }],
  },
  [STORES.SEARCHES]: {
    keyPath: 'query',
    indexes: [{ name: 'expiresAt', keyPath: 'expiresAt' }],
  },
  [STORES.PREFS]: { keyPath: 'key' },
  [STORES.DRAWINGS]: { keyPath: 'symbol' },
};

const API_CACHE_STORES: readonly StoreName[] = [
  STORES.CANDLES,
  STORES.QUOTES,
  STORES.SEARCHES,
];

const DEFAULT_STALE_GRACE_MS = 7 * 24 * 60 * 60 * 1000;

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
          for (const [name, schema] of Object.entries(STORE_SCHEMAS)) {
            if (db.objectStoreNames.contains(name)) continue;
            const store = db.createObjectStore(name, { keyPath: schema.keyPath });
            for (const index of schema.indexes ?? []) {
              store.createIndex(index.name, index.keyPath, { unique: index.unique ?? false });
            }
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

  private async getRecord<T>(storeName: StoreName, key: string): Promise<T | null> {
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

  private async putRecord<T>(storeName: StoreName, keyForMem: string, value: T): Promise<void> {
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
    const db = await this.open();
    if (!db) {
      let candleEntries = 0;
      let quoteEntries = 0;
      let searchEntries = 0;
      for (const k of this.memoryFallback.keys()) {
        if (k.startsWith(`${STORES.CANDLES}::`)) candleEntries += 1;
        else if (k.startsWith(`${STORES.QUOTES}::`)) quoteEntries += 1;
        else if (k.startsWith(`${STORES.SEARCHES}::`)) searchEntries += 1;
      }
      return { candleEntries, quoteEntries, searchEntries };
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction([...API_CACHE_STORES], 'readonly');
        const counts = { candleEntries: 0, quoteEntries: 0, searchEntries: 0 };

        const candleReq = tx.objectStore(STORES.CANDLES).count();
        candleReq.onsuccess = () => {
          counts.candleEntries = candleReq.result;
        };

        const quoteReq = tx.objectStore(STORES.QUOTES).count();
        quoteReq.onsuccess = () => {
          counts.quoteEntries = quoteReq.result;
        };

        const searchReq = tx.objectStore(STORES.SEARCHES).count();
        searchReq.onsuccess = () => {
          counts.searchEntries = searchReq.result;
        };

        tx.oncomplete = () => resolve(counts);
        tx.onerror = () => resolve(counts);
        tx.onabort = () => resolve(counts);
      } catch {
        resolve({ candleEntries: 0, quoteEntries: 0, searchEntries: 0 });
      }
    });
  }

  async clearApiCache(): Promise<void> {
    const db = await this.open();
    if (!db) {
      for (const k of Array.from(this.memoryFallback.keys())) {
        if (API_CACHE_STORES.some((store) => k.startsWith(`${store}::`))) {
          this.memoryFallback.delete(k);
        }
      }
      return;
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction([...API_CACHE_STORES], 'readwrite');
        for (const storeName of API_CACHE_STORES) {
          tx.objectStore(storeName).clear();
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  /**
   * Prunes API cache records expired longer than `maxStaleMs` ago using the
   * `expiresAt` index + key cursor (avoids deserializing candle arrays).
   * Preserves recently expired entries so offline stale-cache fallback still works.
   */
  async pruneExpired(maxStaleMs = DEFAULT_STALE_GRACE_MS): Promise<number> {
    const cutoff = Date.now() - maxStaleMs;
    const db = await this.open();
    if (!db) {
      let deleted = 0;
      for (const [k, v] of Array.from(this.memoryFallback.entries())) {
        if (!API_CACHE_STORES.some((store) => k.startsWith(`${store}::`))) continue;
        if (
          v &&
          typeof v === 'object' &&
          'expiresAt' in v &&
          typeof (v as { expiresAt: unknown }).expiresAt === 'number' &&
          (v as { expiresAt: number }).expiresAt <= cutoff
        ) {
          this.memoryFallback.delete(k);
          deleted += 1;
        }
      }
      return deleted;
    }

    return new Promise((resolve) => {
      let deleted = 0;
      try {
        const tx = db.transaction([...API_CACHE_STORES], 'readwrite');
        const range = IDBKeyRange.upperBound(cutoff);

        for (const storeName of API_CACHE_STORES) {
          const store = tx.objectStore(storeName);
          const cursorReq = store.index('expiresAt').openKeyCursor(range);
          cursorReq.onsuccess = () => {
            const cursor = cursorReq.result;
            if (!cursor) return;
            store.delete(cursor.primaryKey);
            deleted += 1;
            cursor.continue();
          };
        }

        tx.oncomplete = () => resolve(deleted);
        tx.onerror = () => resolve(deleted);
        tx.onabort = () => resolve(deleted);
      } catch {
        resolve(deleted);
      }
    });
  }
}

export const cacheDB = new MarketCacheDB();

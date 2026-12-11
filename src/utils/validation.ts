import {
  TIMEFRAMES,
  type ChartColorSettings,
  type ChartVisualType,
  type DrawingToolId,
  type IndicatorId,
  type SavedDrawing,
  type SavedDrawingPoint,
  type Timeframe,
  type WatchlistEntry,
  type WatchlistSection,
} from '../types';

const CHART_VISUAL_TYPES: ReadonlySet<string> = new Set<ChartVisualType>([
  'candle_solid',
  'candle_stroke',
  'area',
]);

const INDICATOR_IDS: ReadonlySet<string> = new Set<IndicatorId>([
  'EMA',
  'MA',
  'BOLL',
  'RSI',
  'MACD',
]);

const DRAWING_TOOL_IDS: ReadonlySet<string> = new Set<DrawingToolId>([
  'cursor',
  'segment',
  'horizontalStraightLine',
  'rayLine',
  'priceLine',
  'parallelStraightLine',
  'fibonacciLine',
  'longPosition',
  'shortPosition',
  'simpleAnnotation',
]);

const COLOR_KEYS: ReadonlySet<string> = new Set<keyof ChartColorSettings>([
  'canvasBg',
  'upBody',
  'downBody',
  'upBorder',
  'downBorder',
  'upWick',
  'downWick',
]);

export function requireElement(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing required DOM element "#${id}"`);
  }
  return el;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function asFiniteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

export function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

export function isAbortError(err: unknown): boolean {
  return (
    (err instanceof DOMException && err.name === 'AbortError') ||
    (err instanceof Error && err.name === 'AbortError')
  );
}

export function isTimeframe(value: unknown): value is Timeframe {
  return typeof value === 'string' && (TIMEFRAMES as readonly string[]).includes(value);
}

export function isChartVisualType(value: unknown): value is ChartVisualType {
  return typeof value === 'string' && CHART_VISUAL_TYPES.has(value);
}

export function isIndicatorId(value: unknown): value is IndicatorId {
  return typeof value === 'string' && INDICATOR_IDS.has(value);
}

export function isDrawingToolId(value: unknown): value is DrawingToolId {
  return typeof value === 'string' && DRAWING_TOOL_IDS.has(value);
}

export function isColorKey(value: unknown): value is keyof ChartColorSettings {
  return typeof value === 'string' && COLOR_KEYS.has(value);
}

export function sanitizeSymbol(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const clean = raw.trim().toUpperCase();
  return clean.length > 0 ? clean : fallback;
}

export function sanitizeTimeframe(raw: unknown, fallback: Timeframe): Timeframe {
  return isTimeframe(raw) ? raw : fallback;
}

export function sanitizeStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && item.length > 0) {
      out.push(item);
    }
  }
  return out;
}

function sanitizeWatchlistEntry(raw: unknown): WatchlistEntry | null {
  if (!isRecord(raw)) return null;
  const symbol = asString(raw.symbol)?.trim().toUpperCase();
  if (!symbol) return null;
  const displaySymbol = asString(raw.displaySymbol)?.trim() || symbol;
  const sourceRaw = asString(raw.sourceRaw)?.trim();
  return sourceRaw ? { symbol, displaySymbol, sourceRaw } : { symbol, displaySymbol };
}

export function sanitizeWatchlistSections(raw: unknown): WatchlistSection[] | null {
  if (!Array.isArray(raw)) return null;
  const sections: WatchlistSection[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const name = asString(item.name)?.trim();
    if (!name || !Array.isArray(item.items)) continue;
    const entries: WatchlistEntry[] = [];
    for (const rawEntry of item.items) {
      const entry = sanitizeWatchlistEntry(rawEntry);
      if (entry) entries.push(entry);
    }
    if (entries.length > 0) {
      sections.push({ name, items: entries });
    }
  }
  return sections.length > 0 ? sections : null;
}

function sanitizeDrawingPoint(raw: unknown): SavedDrawingPoint | null {
  if (!isRecord(raw)) return null;
  const value = asFiniteNumber(raw.value);
  if (value === undefined) return null;
  const timestamp = asFiniteNumber(raw.timestamp);
  const dataIndex = asFiniteNumber(raw.dataIndex);
  if (timestamp !== undefined) return { timestamp, value };
  if (dataIndex !== undefined) return { dataIndex, value };
  return null;
}

export function sanitizeSavedDrawings(raw: unknown): SavedDrawing[] {
  if (!Array.isArray(raw)) return [];
  const out: SavedDrawing[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const id = asString(item.id);
    const name = asString(item.name);
    const paneId = asString(item.paneId) || 'candle_pane';
    if (!id || !name || !Array.isArray(item.points)) continue;

    const points: SavedDrawingPoint[] = [];
    for (const rawPoint of item.points) {
      const point = sanitizeDrawingPoint(rawPoint);
      if (point) points.push(point);
    }
    if (points.length === 0) continue;

    const drawing: SavedDrawing = { id, name, paneId, points };
    if (item.extendData !== undefined && item.extendData !== null) {
      drawing.extendData = item.extendData;
    }
    out.push(drawing);
  }
  return out;
}

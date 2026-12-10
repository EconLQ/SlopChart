import {
  dispose,
  init,
  type Chart,
  type Crosshair,
  type DeepPartial,
  type KLineData,
  type Styles,
} from 'klinecharts';
import {
  TIMEFRAME_CONFIGS,
  type CandleBar,
  type ChartVisualType,
  type DrawingToolId,
  type IndicatorId,
  type SavedDrawing,
  type SavedDrawingPoint,
  type Timeframe,
} from '../types';

const UP_COLOR = '#089981';
const DOWN_COLOR = '#f23645';
const UP_VOL_COLOR = 'rgba(8, 153, 129, 0.42)';
const DOWN_VOL_COLOR = 'rgba(242, 54, 69, 0.42)';

const MAIN_PANE_INDICATORS = new Set<IndicatorId>(['EMA', 'MA', 'BOLL']);

export interface CrosshairBarEvent {
  bar: CandleBar | null;
  prevBar: CandleBar | null;
}

function buildTradingViewStyles(visualType: ChartVisualType): DeepPartial<Styles> {
  return {
    grid: {
      show: true,
      horizontal: {
        show: true,
        size: 1,
        color: '#f0f3fa',
        style: 'solid',
      },
      vertical: {
        show: true,
        size: 1,
        color: '#f0f3fa',
        style: 'solid',
      },
    },
    candle: {
      type: visualType,
      bar: {
        compareRule: 'current_open',
        upColor: UP_COLOR,
        downColor: DOWN_COLOR,
        noChangeColor: '#787b86',
        upBorderColor: UP_COLOR,
        downBorderColor: DOWN_COLOR,
        noChangeBorderColor: '#787b86',
        upWickColor: UP_COLOR,
        downWickColor: DOWN_COLOR,
        noChangeWickColor: '#787b86',
      },
      area: {
        lineSize: 2,
        lineColor: '#2962ff',
        value: 'close',
        smooth: false,
        backgroundColor: [
          { offset: 0, color: 'rgba(41, 98, 255, 0.02)' },
          { offset: 1, color: 'rgba(41, 98, 255, 0.22)' },
        ],
        point: {
          show: true,
          color: '#2962ff',
          radius: 3,
          rippleColor: 'rgba(41, 98, 255, 0.25)',
          rippleRadius: 7,
          animation: true,
          animationDuration: 1000,
        },
      },
      priceMark: {
        show: true,
        high: {
          show: false,
          color: '#787b86',
          textOffset: 4,
          textSize: 11,
          textFamily: '-apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, sans-serif',
          textWeight: 'normal',
        },
        low: {
          show: false,
          color: '#787b86',
          textOffset: 4,
          textSize: 11,
          textFamily: '-apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, sans-serif',
          textWeight: 'normal',
        },
        last: {
          show: true,
          compareRule: 'current_open',
          upColor: UP_COLOR,
          downColor: DOWN_COLOR,
          noChangeColor: '#787b86',
          line: {
            show: true,
            style: 'dashed',
            dashedValue: [2, 2],
            size: 1,
          },
          text: {
            show: true,
            style: 'fill',
            size: 11,
            paddingLeft: 6,
            paddingTop: 4,
            paddingRight: 6,
            paddingBottom: 4,
            color: '#ffffff',
            family: '-apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, sans-serif',
            weight: '600',
            borderRadius: 2,
          },
        },
      },
      tooltip: {
        showRule: 'none',
      },
    },
    indicator: {
      bars: [
        {
          style: 'fill',
          borderStyle: 'solid',
          borderSize: 0,
          borderDashedValue: [2, 2],
          upColor: UP_VOL_COLOR,
          downColor: DOWN_VOL_COLOR,
          noChangeColor: 'rgba(120, 123, 134, 0.35)',
        },
      ],
      lines: [
        { style: 'solid', smooth: false, size: 1.5, dashedValue: [2, 2], color: '#2962ff' },
        { style: 'solid', smooth: false, size: 1.5, dashedValue: [2, 2], color: '#ff9800' },
        { style: 'solid', smooth: false, size: 1.5, dashedValue: [2, 2], color: '#9c27b0' },
        { style: 'solid', smooth: false, size: 1.5, dashedValue: [2, 2], color: '#089981' },
      ],
      lastValueMark: {
        show: true,
        text: {
          show: true,
          style: 'fill',
          color: '#ffffff',
          size: 11,
          family: '-apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, sans-serif',
          weight: '600',
          paddingLeft: 5,
          paddingTop: 3,
          paddingRight: 5,
          paddingBottom: 3,
          borderRadius: 2,
        },
      },
      tooltip: {
        showRule: 'always',
        showType: 'standard',
        title: {
          show: true,
          showName: true,
          showParams: true,
          color: '#787b86',
          size: 11,
          family: '-apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, sans-serif',
          weight: 'normal',
        },
        legend: {
          size: 11,
          family: '-apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, sans-serif',
          weight: 'normal',
          color: '#787b86',
          defaultValue: 'n/a',
        },
      },
    },
    xAxis: {
      show: true,
      size: 'auto',
      axisLine: {
        show: true,
        color: '#e0e3eb',
        size: 1,
      },
      tickLine: {
        show: true,
        size: 1,
        length: 4,
        color: '#e0e3eb',
      },
      tickText: {
        show: true,
        color: '#787b86',
        size: 11,
        family: '-apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, sans-serif',
        weight: 'normal',
        marginStart: 4,
        marginEnd: 4,
      },
    },
    yAxis: {
      show: true,
      size: 'auto',
      axisLine: {
        show: true,
        color: '#e0e3eb',
        size: 1,
      },
      tickLine: {
        show: true,
        size: 1,
        length: 4,
        color: '#e0e3eb',
      },
      tickText: {
        show: true,
        color: '#787b86',
        size: 11,
        family: '-apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, sans-serif',
        weight: 'normal',
        marginStart: 6,
        marginEnd: 6,
      },
    },
    separator: {
      size: 1,
      color: '#e0e3eb',
      fill: true,
      activeBackgroundColor: 'rgba(41, 98, 255, 0.12)',
    },
    crosshair: {
      show: true,
      horizontal: {
        show: true,
        line: {
          show: true,
          style: 'dashed',
          dashedValue: [4, 4],
          size: 1,
          color: '#9598a1',
        },
        text: {
          show: true,
          style: 'fill',
          color: '#ffffff',
          size: 11,
          family: '-apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, sans-serif',
          weight: '600',
          borderSize: 0,
          borderColor: '#131722',
          borderRadius: 2,
          paddingLeft: 6,
          paddingRight: 6,
          paddingTop: 4,
          paddingBottom: 4,
          backgroundColor: '#131722',
        },
      },
      vertical: {
        show: true,
        line: {
          show: true,
          style: 'dashed',
          dashedValue: [4, 4],
          size: 1,
          color: '#9598a1',
        },
        text: {
          show: true,
          style: 'fill',
          color: '#ffffff',
          size: 11,
          family: '-apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, sans-serif',
          weight: '600',
          borderSize: 0,
          borderColor: '#131722',
          borderRadius: 2,
          paddingLeft: 6,
          paddingRight: 6,
          paddingTop: 4,
          paddingBottom: 4,
          backgroundColor: '#131722',
        },
      },
    },
    overlay: {
      line: {
        style: 'solid',
        smooth: false,
        color: '#2962ff',
        size: 1.5,
        dashedValue: [2, 2],
      },
      point: {
        color: '#ffffff',
        borderColor: '#2962ff',
        borderSize: 1.5,
        radius: 4,
        activeColor: '#2962ff',
        activeBorderColor: '#2962ff',
        activeBorderSize: 1.5,
        activeRadius: 5,
      },
      text: {
        color: '#131722',
        size: 12,
        family: '-apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, sans-serif',
        weight: '500',
        backgroundColor: 'rgba(255, 255, 255, 0.9)',
        borderColor: '#2962ff',
        borderSize: 1,
        borderRadius: 3,
        paddingLeft: 6,
        paddingRight: 6,
        paddingTop: 4,
        paddingBottom: 4,
      },
    },
  };
}

export class ChartController {
  private container: HTMLElement;
  private chart: Chart | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private currentBars: CandleBar[] = [];
  private activeIndicators = new Map<IndicatorId, { id: string; paneId: string }>();
  private visualType: ChartVisualType = 'candle_solid';
  private crosshairCallback: ((ev: CrosshairBarEvent) => void) | null = null;
  private drawingsChangeCallback: ((drawings: SavedDrawing[]) => void) | null = null;
  private suppressDrawingEvents = false;

  constructor(container: HTMLElement) {
    this.container = container;
    this.mount();
  }

  private mount(): void {
    const chart = init(this.container, {
      locale: 'en-US',
      styles: buildTradingViewStyles(this.visualType),
      hotkey: {
        enabled: false,
      },
    });

    if (!chart) {
      throw new Error('Failed to initialize Klinecharts canvas');
    }

    this.chart = chart;

    // Volume histogram pane at bottom, matching TradingView layout
    chart.createIndicator(
      {
        name: 'VOL',
        paneId: 'vol_pane',
        shortName: 'Vol',
        calcParams: [],
        styles: {
          tooltip: {
            showRule: 'none',
          },
          bars: [
            {
              style: 'fill',
              borderStyle: 'solid',
              borderSize: 0,
              borderDashedValue: [2, 2],
              upColor: UP_VOL_COLOR,
              downColor: DOWN_VOL_COLOR,
              noChangeColor: 'rgba(120, 123, 134, 0.35)',
            },
          ],
        },
      },
      false
    );
    chart.setPaneOptions({ id: 'vol_pane', height: 112, minHeight: 60 });
    chart.setOffsetRightDistance(60);

    // DataLoader returns the currently set bars array (managed by our Yahoo + IndexedDB layer)
    chart.setDataLoader({
      getBars: ({ type, callback }) => {
        if (type === 'init') {
          callback(this.currentBars as unknown as KLineData[], false);
        } else {
          callback([], false);
        }
      },
    });

    chart.subscribeAction('onCrosshairChange', (data) => {
      if (!this.crosshairCallback) return;
      const ch = data as Crosshair | undefined;
      if (!ch || !ch.kLineData || ch.dataIndex === undefined || ch.dataIndex < 0) {
        this.crosshairCallback({ bar: null, prevBar: null });
        return;
      }
      const list = this.currentBars;
      const idx = ch.dataIndex;
      const bar = list[idx] ?? (ch.kLineData as unknown as CandleBar);
      const prevBar = idx > 0 ? list[idx - 1] : null;
      this.crosshairCallback({ bar, prevBar });
    });

    this.resizeObserver = new ResizeObserver(() => {
      this.chart?.resize();
    });
    this.resizeObserver.observe(this.container);
  }

  onCrosshair(cb: (ev: CrosshairBarEvent) => void): void {
    this.crosshairCallback = cb;
  }

  onDrawingsChange(cb: (drawings: SavedDrawing[]) => void): void {
    this.drawingsChangeCallback = cb;
  }

  private emitDrawingsChange(): void {
    if (this.suppressDrawingEvents || !this.drawingsChangeCallback) return;
    this.drawingsChangeCallback(this.getSavedDrawings());
  }

  getSavedDrawings(): SavedDrawing[] {
    if (!this.chart) return [];
    const overlays = this.chart.getOverlays({ paneId: 'candle_pane' });
    const out: SavedDrawing[] = [];

    for (const overlay of overlays) {
      // In Klinecharts v10, currentStep === -1 marks a completed overlay
      if (overlay.currentStep !== -1 || !Array.isArray(overlay.points) || overlay.points.length === 0) {
        continue;
      }

      const points: SavedDrawingPoint[] = [];
      for (const p of overlay.points) {
        if (typeof p.value !== 'number' || !Number.isFinite(p.value)) continue;
        if (typeof p.timestamp === 'number' && Number.isFinite(p.timestamp)) {
          points.push({ timestamp: p.timestamp, value: p.value });
        } else if (typeof p.dataIndex === 'number' && Number.isFinite(p.dataIndex)) {
          points.push({ dataIndex: p.dataIndex, value: p.value });
        }
      }

      if (points.length === 0) continue;

      const saved: SavedDrawing = {
        id: overlay.id,
        name: overlay.name,
        paneId: overlay.paneId || 'candle_pane',
        points,
      };
      if (overlay.extendData !== undefined && overlay.extendData !== null) {
        saved.extendData = overlay.extendData;
      }
      out.push(saved);
    }

    return out;
  }

  restoreDrawings(drawings: SavedDrawing[]): void {
    if (!this.chart) return;
    this.suppressDrawingEvents = true;
    try {
      this.chart.removeOverlay({ paneId: 'candle_pane' });
      for (const drawing of drawings) {
        if (!drawing.name || !Array.isArray(drawing.points) || drawing.points.length === 0) {
          continue;
        }
        this.chart.createOverlay({
          id: drawing.id,
          name: drawing.name,
          paneId: drawing.paneId || 'candle_pane',
          points: drawing.points,
          extendData: drawing.extendData,
          onPressedMoveEnd: () => {
            this.emitDrawingsChange();
          },
          onRemoved: () => {
            if (this.suppressDrawingEvents) return;
            queueMicrotask(() => this.emitDrawingsChange());
          },
        });
      }
    } finally {
      this.suppressDrawingEvents = false;
    }
  }

  setSeries(symbol: string, timeframe: Timeframe, bars: CandleBar[], pricePrecision = 2): void {
    if (!this.chart) return;
    this.currentBars = bars;

    const precision = Math.max(2, Math.min(6, pricePrecision));
    const period = TIMEFRAME_CONFIGS[timeframe].klinePeriod;
    const prevSymbol = this.chart.getSymbol();
    const prevPeriod = this.chart.getPeriod();

    const symbolChanged =
      !prevSymbol ||
      prevSymbol.ticker !== symbol ||
      prevSymbol.pricePrecision !== precision;
    const periodChanged =
      !prevPeriod ||
      prevPeriod.type !== period.type ||
      prevPeriod.span !== period.span;

    if (symbolChanged) {
      this.chart.setSymbol({
        ticker: symbol,
        pricePrecision: precision,
        volumePrecision: 0,
      });
    }
    if (periodChanged) {
      this.chart.setPeriod(period);
    }
    if (!symbolChanged && !periodChanged) {
      this.chart.resetData();
    }
    this.chart.scrollToRealTime(0);
  }

  setVisualType(type: ChartVisualType): void {
    this.visualType = type;
    this.chart?.setStyles(buildTradingViewStyles(type));
  }

  getVisualType(): ChartVisualType {
    return this.visualType;
  }

  toggleIndicator(name: IndicatorId): boolean {
    if (!this.chart) return false;
    const existing = this.activeIndicators.get(name);
    if (existing) {
      this.chart.removeIndicator({ id: existing.id, paneId: existing.paneId });
      this.activeIndicators.delete(name);
      return false;
    }

    const isMain = MAIN_PANE_INDICATORS.has(name);
    const paneId = isMain ? 'candle_pane' : `ind_${name.toLowerCase()}`;
    const calcParams =
      name === 'EMA'
        ? [20, 50]
        : name === 'MA'
          ? [20, 50, 200]
          : undefined;

    const createdId = this.chart.createIndicator(
      {
        name,
        paneId,
        ...(calcParams ? { calcParams } : {}),
      },
      isMain
    );

    if (createdId) {
      if (!isMain) {
        this.chart.setPaneOptions({ id: paneId, height: 110, minHeight: 70 });
      }
      this.activeIndicators.set(name, { id: createdId, paneId });
      return true;
    }
    return false;
  }

  getActiveIndicators(): IndicatorId[] {
    return Array.from(this.activeIndicators.keys());
  }

  activateDrawingTool(tool: DrawingToolId, onComplete?: () => void): void {
    if (!this.chart || tool === 'cursor') return;
    this.chart.createOverlay({
      name: tool,
      paneId: 'candle_pane',
      extendData: tool === 'simpleAnnotation' ? 'Note' : undefined,
      onDrawEnd: () => {
        this.emitDrawingsChange();
        onComplete?.();
      },
      onPressedMoveEnd: () => {
        this.emitDrawingsChange();
      },
      onRemoved: () => {
        if (this.suppressDrawingEvents) return;
        queueMicrotask(() => this.emitDrawingsChange());
      },
    });
  }

  clearDrawings(): void {
    if (!this.chart) return;
    this.suppressDrawingEvents = true;
    try {
      this.chart.removeOverlay();
    } finally {
      this.suppressDrawingEvents = false;
    }
    this.emitDrawingsChange();
  }

  resetZoom(): void {
    this.chart?.setBarSpace(8);
    this.chart?.scrollToRealTime(150);
  }

  destroy(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    if (this.chart) {
      dispose(this.container);
      this.chart = null;
    }
  }
}

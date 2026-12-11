import {
  dispose,
  init,
  type Chart,
  type DeepPartial,
  type Styles,
} from 'klinecharts';
import {
  TIMEFRAME_CONFIGS,
  type CandleBar,
  type ChartColorSettings,
  type ChartVisualType,
  type DrawingToolId,
  type IndicatorId,
  type SavedDrawing,
  type SavedDrawingPoint,
  type Timeframe,
} from '../types';
import getTheme, { DEFAULT_CHART_COLORS, getCanvasTone } from '../styles/theme';
import { hexToRgba, isDarkColor } from '../utils/appearance';
import { asFiniteNumber, isRecord } from '../utils/validation';
import {
  buildDefaultPositionPoints,
  isPositionTool,
  registerPositionOverlays,
} from './positionOverlays';
import { registerTextAnnotationOverlay } from './textAnnotationOverlay';

const MAIN_PANE_INDICATORS = new Set<IndicatorId>(['EMA', 'MA', 'BOLL']);

function parseCrosshairEvent(data: unknown): { dataIndex: number; fallbackBar: CandleBar } | null {
  if (!isRecord(data)) return null;
  const dataIndex = asFiniteNumber(data.dataIndex);
  if (dataIndex === undefined || dataIndex < 0) return null;
  if (!isRecord(data.kLineData)) return null;
  const k = data.kLineData;
  const timestamp = asFiniteNumber(k.timestamp);
  const open = asFiniteNumber(k.open);
  const high = asFiniteNumber(k.high);
  const low = asFiniteNumber(k.low);
  const close = asFiniteNumber(k.close);
  if (
    timestamp === undefined ||
    open === undefined ||
    high === undefined ||
    low === undefined ||
    close === undefined
  ) {
    return null;
  }
  return {
    dataIndex,
    fallbackBar: {
      timestamp,
      open,
      high,
      low,
      close,
      volume: asFiniteNumber(k.volume) ?? 0,
    },
  };
}

export interface CrosshairBarEvent {
  bar: CandleBar | null;
  prevBar: CandleBar | null;
}

function buildTradingViewStyles(
  visualType: ChartVisualType,
  colors: ChartColorSettings
): DeepPartial<Styles> {
  const theme = getTheme();
  const canvasTone = getCanvasTone(colors.canvasBg);
  const fontFamily = theme.fonts.sans;
  const neutralColor = theme.colors.neutral;
  const lastPriceTextColor =
    !isDarkColor(colors.upBody) && !isDarkColor(colors.downBody)
      ? getTheme('light').colors.textPrimary
      : theme.colors.onAccent;
  const upVolColor = hexToRgba(colors.upBody, 0.42);
  const downVolColor = hexToRgba(colors.downBody, 0.42);

  return {
    grid: {
      show: true,
      horizontal: {
        show: true,
        size: 1,
        color: canvasTone.gridLine,
        style: 'solid',
      },
      vertical: {
        show: true,
        size: 1,
        color: canvasTone.gridLine,
        style: 'solid',
      },
    },
    candle: {
      type: visualType,
      bar: {
        compareRule: 'current_open',
        upColor: colors.upBody,
        downColor: colors.downBody,
        noChangeColor: neutralColor,
        upBorderColor: colors.upBorder,
        downBorderColor: colors.downBorder,
        noChangeBorderColor: neutralColor,
        upWickColor: colors.upWick,
        downWickColor: colors.downWick,
        noChangeWickColor: neutralColor,
      },
      area: {
        lineSize: 2,
        lineColor: theme.chart.areaLineColor,
        value: 'close',
        smooth: false,
        backgroundColor: [
          { offset: 0, color: theme.chart.areaGradientTop },
          { offset: 1, color: theme.chart.areaGradientBottom },
        ],
        point: {
          show: true,
          color: theme.chart.areaLineColor,
          radius: 3,
          rippleColor: theme.chart.areaPointRipple,
          rippleRadius: 7,
          animation: true,
          animationDuration: 1000,
        },
      },
      priceMark: {
        show: true,
        high: {
          show: false,
          color: canvasTone.axisTickText,
          textOffset: 4,
          textSize: 11,
          textFamily: fontFamily,
          textWeight: 'normal',
        },
        low: {
          show: false,
          color: canvasTone.axisTickText,
          textOffset: 4,
          textSize: 11,
          textFamily: fontFamily,
          textWeight: 'normal',
        },
        last: {
          show: true,
          compareRule: 'current_open',
          upColor: colors.upBody,
          downColor: colors.downBody,
          noChangeColor: neutralColor,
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
            color: lastPriceTextColor,
            family: fontFamily,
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
          upColor: upVolColor,
          downColor: downVolColor,
          noChangeColor: theme.chart.noChangeVolume,
        },
      ],
      lines: theme.chart.indicatorLines.map((color) => ({
        style: 'solid' as const,
        smooth: false,
        size: 1.5,
        dashedValue: [2, 2],
        color,
      })),
      lastValueMark: {
        show: true,
        text: {
          show: true,
          style: 'fill',
          color: theme.colors.onAccent,
          size: 11,
          family: fontFamily,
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
          color: canvasTone.axisTickText,
          size: 11,
          family: fontFamily,
          weight: 'normal',
        },
        legend: {
          size: 11,
          family: fontFamily,
          weight: 'normal',
          color: canvasTone.axisTickText,
          defaultValue: 'n/a',
        },
      },
    },
    xAxis: {
      show: true,
      size: 'auto',
      axisLine: {
        show: true,
        color: canvasTone.axisLine,
        size: 1,
      },
      tickLine: {
        show: true,
        size: 1,
        length: 4,
        color: canvasTone.axisLine,
      },
      tickText: {
        show: true,
        color: canvasTone.axisTickText,
        size: 11,
        family: fontFamily,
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
        color: canvasTone.axisLine,
        size: 1,
      },
      tickLine: {
        show: true,
        size: 1,
        length: 4,
        color: canvasTone.axisLine,
      },
      tickText: {
        show: true,
        color: canvasTone.axisTickText,
        size: 11,
        family: fontFamily,
        weight: 'normal',
        marginStart: 6,
        marginEnd: 6,
      },
    },
    separator: {
      size: 1,
      color: canvasTone.axisLine,
      fill: true,
      activeBackgroundColor: theme.chart.separatorActiveBg,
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
          color: canvasTone.crosshairLine,
        },
        text: {
          show: true,
          style: 'fill',
          color: canvasTone.crosshairLabelText,
          size: 11,
          family: fontFamily,
          weight: '600',
          borderSize: 0,
          borderColor: canvasTone.crosshairLabelBg,
          borderRadius: 2,
          paddingLeft: 6,
          paddingRight: 6,
          paddingTop: 4,
          paddingBottom: 4,
          backgroundColor: canvasTone.crosshairLabelBg,
        },
      },
      vertical: {
        show: true,
        line: {
          show: true,
          style: 'dashed',
          dashedValue: [4, 4],
          size: 1,
          color: canvasTone.crosshairLine,
        },
        text: {
          show: true,
          style: 'fill',
          color: canvasTone.crosshairLabelText,
          size: 11,
          family: fontFamily,
          weight: '600',
          borderSize: 0,
          borderColor: canvasTone.crosshairLabelBg,
          borderRadius: 2,
          paddingLeft: 6,
          paddingRight: 6,
          paddingTop: 4,
          paddingBottom: 4,
          backgroundColor: canvasTone.crosshairLabelBg,
        },
      },
    },
    overlay: {
      line: {
        style: 'solid',
        smooth: false,
        color: theme.chart.overlayLineColor,
        size: 1.5,
        dashedValue: [2, 2],
      },
      point: {
        color: colors.canvasBg,
        borderColor: theme.chart.overlayLineColor,
        borderSize: 1.5,
        radius: 4,
        activeColor: theme.chart.overlayLineColor,
        activeBorderColor: theme.chart.overlayLineColor,
        activeBorderSize: 1.5,
        activeRadius: 5,
      },
      text: {
        color: canvasTone.overlayText,
        size: 12,
        family: fontFamily,
        weight: '500',
        backgroundColor: canvasTone.overlayTextBg,
        borderColor: theme.chart.overlayLineColor,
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
  private colors: ChartColorSettings;
  private crosshairCallback: ((ev: CrosshairBarEvent) => void) | null = null;
  private drawingsChangeCallback: ((drawings: SavedDrawing[]) => void) | null = null;
  private suppressDrawingEvents = false;
  private activeNoteEditorCleanup: (() => void) | null = null;

  constructor(container: HTMLElement, initialColors: ChartColorSettings = DEFAULT_CHART_COLORS) {
    this.container = container;
    this.colors = { ...initialColors };
    this.mount();
  }

  private mount(): void {
    registerPositionOverlays();
    registerTextAnnotationOverlay();
    const chart = init(this.container, {
      locale: 'en-US',
      styles: buildTradingViewStyles(this.visualType, this.colors),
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
              upColor: hexToRgba(this.colors.upBody, 0.42),
              downColor: hexToRgba(this.colors.downBody, 0.42),
              noChangeColor: getTheme().chart.noChangeVolume,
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
          callback(this.currentBars, false);
        } else {
          callback([], false);
        }
      },
    });

    chart.subscribeAction('onCrosshairChange', (data) => {
      if (!this.crosshairCallback) return;
      const parsed = parseCrosshairEvent(data);
      if (!parsed) {
        this.crosshairCallback({ bar: null, prevBar: null });
        return;
      }
      const list = this.currentBars;
      const idx = parsed.dataIndex;
      const bar = list[idx] ?? parsed.fallbackBar;
      const prevBar = idx > 0 ? (list[idx - 1] ?? null) : null;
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
    this.closeNoteEditor();
    this.suppressDrawingEvents = true;
    try {
      this.chart.removeOverlay({ paneId: 'candle_pane' });
      for (const drawing of drawings) {
        if (!drawing.name || !Array.isArray(drawing.points) || drawing.points.length === 0) {
          continue;
        }
        const isAnnotation = drawing.name === 'simpleAnnotation';
        this.chart.createOverlay({
          id: drawing.id,
          name: drawing.name,
          paneId: drawing.paneId || 'candle_pane',
          points: drawing.points,
          extendData: drawing.extendData,
          onDoubleClick: isAnnotation
            ? ({ overlay }) => {
                this.openNoteEditor(overlay.id, false);
              }
            : undefined,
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
    this.chart?.setStyles(buildTradingViewStyles(type, this.colors));
  }

  getVisualType(): ChartVisualType {
    return this.visualType;
  }

  setColors(colors: ChartColorSettings): void {
    this.colors = { ...colors };
    if (!this.chart) return;
    this.chart.setStyles(buildTradingViewStyles(this.visualType, this.colors));
    this.chart.overrideIndicator({
      name: 'VOL',
      paneId: 'vol_pane',
      styles: {
        bars: [
          {
            style: 'fill',
            borderStyle: 'solid',
            borderSize: 0,
            borderDashedValue: [2, 2],
            upColor: hexToRgba(this.colors.upBody, 0.42),
            downColor: hexToRgba(this.colors.downBody, 0.42),
            noChangeColor: getTheme().chart.noChangeVolume,
          },
        ],
      },
    });
  }

  getColors(): ChartColorSettings {
    return { ...this.colors };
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

  private closeNoteEditor(): void {
    this.activeNoteEditorCleanup?.();
    this.activeNoteEditorCleanup = null;
  }

  private openNoteEditor(overlayId: string, isNew: boolean): void {
    if (!this.chart) return;
    this.closeNoteEditor();

    const chart = this.chart;
    const overlay = chart.getOverlays({ id: overlayId })[0];
    if (!overlay || !overlay.points[0]) return;

    const host = this.container.parentElement ?? this.container;
    const hostRect = host.getBoundingClientRect();
    const rawCoord = chart.convertToPixel(overlay.points[0], { paneId: 'candle_pane' });
    const coord = Array.isArray(rawCoord) ? rawCoord[0] : rawCoord;

    const existingText = typeof overlay.extendData === 'string' ? overlay.extendData : '';
    const editorWidth = 216;
    const editorHeight = 32;
    const anchorX = typeof coord?.x === 'number' && Number.isFinite(coord.x) ? coord.x : hostRect.width / 2;
    const anchorY = typeof coord?.y === 'number' && Number.isFinite(coord.y) ? coord.y : hostRect.height / 2;
    const left = Math.max(10, Math.min(hostRect.width - editorWidth - 10, anchorX - editorWidth / 2));
    const top = Math.max(10, Math.min(hostRect.height - editorHeight - 10, anchorY - 82));

    const wrap = document.createElement('div');
    wrap.className = 'chart-note-editor';
    wrap.style.left = `${Math.round(left)}px`;
    wrap.style.top = `${Math.round(top)}px`;

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'chart-note-input';
    input.value = isNew ? '' : existingText;
    input.placeholder = 'Type note… (Enter to save)';
    input.maxLength = 120;
    input.setAttribute('aria-label', 'Edit chart note');
    wrap.appendChild(input);
    host.appendChild(wrap);

    let finished = false;
    let readyForBlur = false;

    const cleanup = () => {
      if (finished) return;
      finished = true;
      wrap.remove();
      if (this.activeNoteEditorCleanup === cleanup) {
        this.activeNoteEditorCleanup = null;
      }
    };

    const commit = () => {
      if (finished) return;
      const trimmed = input.value.trim();
      cleanup();
      if (trimmed.length === 0) {
        if (isNew) {
          chart.removeOverlay({ id: overlayId });
        }
        return;
      }
      chart.overrideOverlay({ id: overlayId, extendData: trimmed });
      this.emitDrawingsChange();
    };

    const cancel = () => {
      if (finished) return;
      cleanup();
      if (isNew) {
        chart.removeOverlay({ id: overlayId });
      }
    };

    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        commit();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        cancel();
      }
    });

    input.addEventListener('blur', () => {
      if (!readyForBlur) return;
      commit();
    });

    this.activeNoteEditorCleanup = cleanup;

    window.requestAnimationFrame(() => {
      if (finished) return;
      input.focus();
      if (!isNew) {
        input.select();
      }
      readyForBlur = true;
    });
  }

  cancelActiveDrawing(): void {
    if (!this.chart) return;
    this.closeNoteEditor();
    const inProgress = this.chart
      .getOverlays({ paneId: 'candle_pane' })
      .filter((overlay) => overlay.currentStep !== -1);
    if (inProgress.length === 0) return;

    this.suppressDrawingEvents = true;
    try {
      for (const overlay of inProgress) {
        this.chart.removeOverlay({ id: overlay.id });
      }
    } finally {
      this.suppressDrawingEvents = false;
    }
  }

  activateDrawingTool(tool: DrawingToolId, onComplete?: () => void): void {
    if (!this.chart) return;
    this.cancelActiveDrawing();
    if (tool === 'cursor') return;
    const chart = this.chart;
    const isAnnotation = tool === 'simpleAnnotation';
    chart.createOverlay({
      name: tool,
      paneId: 'candle_pane',
      extendData: isAnnotation ? 'Note' : undefined,
      onDrawEnd: ({ overlay }) => {
        if (isPositionTool(tool) && overlay.points.length === 1 && overlay.points[0]) {
          const expanded = buildDefaultPositionPoints(chart, overlay.points[0], tool);
          if (expanded) {
            chart.overrideOverlay({ id: overlay.id, points: expanded });
          }
        }
        this.emitDrawingsChange();
        onComplete?.();
        if (isAnnotation) {
          this.openNoteEditor(overlay.id, true);
        }
      },
      onDoubleClick: isAnnotation
        ? ({ overlay }) => {
            this.openNoteEditor(overlay.id, false);
          }
        : undefined,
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
    this.closeNoteEditor();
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
    this.closeNoteEditor();
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    if (this.chart) {
      dispose(this.container);
      this.chart = null;
    }
  }
}

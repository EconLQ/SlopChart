import {
  registerOverlay,
  type Chart,
  type Coordinate,
  type OverlayFigure,
  type OverlayTemplate,
  type Point,
} from 'klinecharts';
import getTheme from '../styles/theme';
import type { DrawingToolId } from '../types';
import { hexToRgba } from '../utils/appearance';
import { formatPrice } from '../utils/format';

export type PositionToolId = 'longPosition' | 'shortPosition';
type PositionSide = 'long' | 'short';

const ENTRY_LINE_COLOR = '#787b86';
const ENTRY_BADGE_BG = '#363a45';
const MIN_ZONE_PX = 16;
const DEFAULT_RISK_REWARD_RATIO = 2;

let overlaysRegistered = false;

export function isPositionTool(tool: DrawingToolId): tool is PositionToolId {
  return tool === 'longPosition' || tool === 'shortPosition';
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function copyPointX(target: Partial<Point>, source: Partial<Point>): void {
  if (typeof source.timestamp === 'number' && Number.isFinite(source.timestamp)) {
    target.timestamp = source.timestamp;
  } else {
    delete target.timestamp;
  }
  if (typeof source.dataIndex === 'number' && Number.isFinite(source.dataIndex)) {
    target.dataIndex = source.dataIndex;
  } else {
    delete target.dataIndex;
  }
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function computePreviewGeometry(
  entry: Coordinate,
  paneWidth: number,
  paneHeight: number,
  side: PositionSide
): {
  leftX: number;
  rightX: number;
  entryY: number;
  targetY: number;
  stopY: number;
} {
  const targetOffset = clamp(paneHeight * 0.16, 40, 130);
  const stopOffset = Math.round(targetOffset / DEFAULT_RISK_REWARD_RATIO);
  const boxWidth = clamp(paneWidth * 0.14, 96, 170);
  const rightX = entry.x + Math.min(boxWidth, Math.max(72, paneWidth - entry.x - 12));

  if (side === 'long') {
    const rawTargetY = Math.max(16, entry.y - targetOffset);
    const targetY = entry.y - rawTargetY < MIN_ZONE_PX ? entry.y - MIN_ZONE_PX : rawTargetY;
    const rawStopY = Math.min(paneHeight - 16, entry.y + stopOffset);
    const stopY = rawStopY - entry.y < MIN_ZONE_PX ? entry.y + MIN_ZONE_PX : rawStopY;
    return { leftX: entry.x, rightX, entryY: entry.y, targetY, stopY };
  }

  const rawTargetY = Math.min(paneHeight - 16, entry.y + targetOffset);
  const targetY = rawTargetY - entry.y < MIN_ZONE_PX ? entry.y + MIN_ZONE_PX : rawTargetY;
  const rawStopY = Math.max(16, entry.y - stopOffset);
  const stopY = entry.y - rawStopY < MIN_ZONE_PX ? entry.y - MIN_ZONE_PX : rawStopY;
  return { leftX: entry.x, rightX, entryY: entry.y, targetY, stopY };
}

/**
 * Expands the initial single-click entry point into the 4 control points:
 *  [0] entry (left-middle)
 *  [1] profit target (top-left for long, bottom-left for short)
 *  [2] stop loss (bottom-left for long, top-left for short)
 *  [3] right edge (right-middle)
 */
export function buildDefaultPositionPoints(
  chart: Chart,
  entryPoint: Partial<Point>,
  tool: PositionToolId
): Array<Partial<Point>> | null {
  if (!isFiniteNumber(entryPoint.value)) return null;
  const side: PositionSide = tool === 'longPosition' ? 'long' : 'short';
  const entryValue = entryPoint.value;

  const baseEntry: Partial<Point> = { value: entryValue };
  copyPointX(baseEntry, entryPoint);

  const rawCoord = chart.convertToPixel(baseEntry, { paneId: 'candle_pane' });
  const entryCoord = Array.isArray(rawCoord) ? rawCoord[0] : rawCoord;
  const paneSize = chart.getSize('candle_pane', 'main');

  if (
    entryCoord &&
    isFiniteNumber(entryCoord.x) &&
    isFiniteNumber(entryCoord.y) &&
    paneSize &&
    paneSize.width > 0 &&
    paneSize.height > 0
  ) {
    const geom = computePreviewGeometry(
      { x: entryCoord.x, y: entryCoord.y },
      paneSize.width,
      paneSize.height,
      side
    );

    const converted = chart.convertFromPixel(
      [
        { x: geom.leftX, y: geom.targetY },
        { x: geom.leftX, y: geom.stopY },
        { x: geom.rightX, y: geom.entryY },
      ],
      { paneId: 'candle_pane' }
    );
    const list = Array.isArray(converted) ? converted : [converted];
    const targetRaw = list[0];
    const stopRaw = list[1];
    const rightRaw = list[2];

    if (
      targetRaw &&
      stopRaw &&
      rightRaw &&
      isFiniteNumber(targetRaw.value) &&
      isFiniteNumber(stopRaw.value) &&
      (isFiniteNumber(rightRaw.timestamp) || isFiniteNumber(rightRaw.dataIndex))
    ) {
      const targetPoint: Partial<Point> = { value: targetRaw.value };
      copyPointX(targetPoint, baseEntry);

      const stopPoint: Partial<Point> = { value: stopRaw.value };
      copyPointX(stopPoint, baseEntry);

      const rightPoint: Partial<Point> = { value: entryValue };
      copyPointX(rightPoint, rightRaw);

      return [baseEntry, targetPoint, stopPoint, rightPoint];
    }
  }

  // Fallback if pixel conversion is unavailable
  const fallbackDelta = Math.max(Math.abs(entryValue) * 0.02, 0.01);
  const targetVal = side === 'long' ? entryValue + fallbackDelta : entryValue - fallbackDelta;
  const stopVal =
    side === 'long'
      ? entryValue - fallbackDelta / DEFAULT_RISK_REWARD_RATIO
      : entryValue + fallbackDelta / DEFAULT_RISK_REWARD_RATIO;

  const targetPoint: Partial<Point> = { value: targetVal };
  copyPointX(targetPoint, baseEntry);

  const stopPoint: Partial<Point> = { value: stopVal };
  copyPointX(stopPoint, baseEntry);

  const rightPoint: Partial<Point> = { value: entryValue };
  if (isFiniteNumber(baseEntry.dataIndex)) {
    rightPoint.dataIndex = baseEntry.dataIndex + 15;
  } else {
    copyPointX(rightPoint, baseEntry);
  }

  return [baseEntry, targetPoint, stopPoint, rightPoint];
}

function makePillTextStyle(backgroundColor: string, fontFamily: string) {
  return {
    style: 'fill' as const,
    color: '#ffffff',
    size: 11,
    family: fontFamily,
    weight: '600',
    backgroundColor,
    borderColor: backgroundColor,
    borderSize: 0,
    borderRadius: 3,
    paddingLeft: 6,
    paddingRight: 6,
    paddingTop: 3,
    paddingBottom: 3,
  };
}

function createPositionOverlayTemplate(name: PositionToolId, side: PositionSide): OverlayTemplate {
  return {
    name,
    totalStep: 2,
    needDefaultPointFigure: true,
    needDefaultXAxisFigure: true,
    needDefaultYAxisFigure: false,

    createPointFigures: ({ chart, coordinates, bounding, overlay }) => {
      const theme = getTheme();
      const profitColor = theme.colors.up;
      const lossColor = theme.colors.down;
      const fontFamily = theme.fonts.sans;

      // Hover preview before placing the first click
      if (coordinates.length === 1) {
        const c0 = coordinates[0];
        if (!c0) return [];
        const geom = computePreviewGeometry(c0, bounding.width, bounding.height, side);
        const boxW = Math.max(2, geom.rightX - geom.leftX);
        const midX = geom.leftX + boxW / 2;

        return [
          {
            type: 'rect',
            attrs: {
              x: geom.leftX,
              y: Math.min(geom.entryY, geom.targetY),
              width: boxW,
              height: Math.max(1, Math.abs(geom.targetY - geom.entryY)),
            },
            styles: {
              style: 'stroke_fill',
              color: hexToRgba(profitColor, 0.14),
              borderColor: hexToRgba(profitColor, 0.32),
              borderSize: 1,
              borderStyle: 'dashed',
              borderDashedValue: [3, 3],
              borderRadius: 0,
            },
            ignoreEvent: true,
          },
          {
            type: 'rect',
            attrs: {
              x: geom.leftX,
              y: Math.min(geom.entryY, geom.stopY),
              width: boxW,
              height: Math.max(1, Math.abs(geom.stopY - geom.entryY)),
            },
            styles: {
              style: 'stroke_fill',
              color: hexToRgba(lossColor, 0.14),
              borderColor: hexToRgba(lossColor, 0.32),
              borderSize: 1,
              borderStyle: 'dashed',
              borderDashedValue: [3, 3],
              borderRadius: 0,
            },
            ignoreEvent: true,
          },
          {
            type: 'line',
            attrs: {
              coordinates: [
                { x: geom.leftX, y: geom.entryY },
                { x: geom.rightX, y: geom.entryY },
              ],
            },
            styles: {
              style: 'dashed',
              color: ENTRY_LINE_COLOR,
              size: 1,
              dashedValue: [3, 3],
            },
            ignoreEvent: true,
          },
          {
            type: 'text',
            attrs: {
              x: midX,
              y: geom.entryY,
              text: side === 'long' ? 'Click to place Long' : 'Click to place Short',
              align: 'center',
              baseline: 'middle',
            },
            styles: makePillTextStyle(ENTRY_BADGE_BG, fontFamily),
            ignoreEvent: true,
          },
        ];
      }

      if (coordinates.length < 4) return [];

      const c0 = coordinates[0];
      const c1 = coordinates[1];
      const c2 = coordinates[2];
      const c3 = coordinates[3];
      const p0 = overlay.points[0];
      const p1 = overlay.points[1];
      const p2 = overlay.points[2];
      if (!c0 || !c1 || !c2 || !c3 || !p0 || !p1 || !p2) return [];

      const leftX = Math.min(c0.x, c3.x);
      const rightX = Math.max(c0.x, c3.x);
      const boxW = Math.max(2, rightX - leftX);
      const midX = leftX + boxW / 2;

      const profitTop = Math.min(c0.y, c1.y);
      const profitBottom = Math.max(c0.y, c1.y);
      const lossTop = Math.min(c0.y, c2.y);
      const lossBottom = Math.max(c0.y, c2.y);

      const figures: OverlayFigure[] = [
        {
          type: 'rect',
          attrs: {
            x: leftX,
            y: profitTop,
            width: boxW,
            height: Math.max(1, profitBottom - profitTop),
          },
          styles: {
            style: 'stroke_fill',
            color: hexToRgba(profitColor, 0.2),
            borderColor: hexToRgba(profitColor, 0.32),
            borderSize: 1,
            borderStyle: 'solid',
            borderDashedValue: [2, 2],
            borderRadius: 0,
          },
        },
        {
          type: 'rect',
          attrs: {
            x: leftX,
            y: lossTop,
            width: boxW,
            height: Math.max(1, lossBottom - lossTop),
          },
          styles: {
            style: 'stroke_fill',
            color: hexToRgba(lossColor, 0.2),
            borderColor: hexToRgba(lossColor, 0.32),
            borderSize: 1,
            borderStyle: 'solid',
            borderDashedValue: [2, 2],
            borderRadius: 0,
          },
        },
        {
          type: 'line',
          attrs: {
            coordinates: [
              { x: leftX, y: c0.y },
              { x: rightX, y: c0.y },
            ],
          },
          styles: {
            style: 'solid',
            color: ENTRY_LINE_COLOR,
            size: 1.5,
            smooth: false,
            dashedValue: [2, 2],
          },
        },
      ];

      if (isFiniteNumber(p0.value) && isFiniteNumber(p1.value) && isFiniteNumber(p2.value)) {
        const entryVal = p0.value;
        const targetVal = p1.value;
        const stopVal = p2.value;
        const precision = chart.getSymbol()?.pricePrecision ?? 2;

        const reward = Math.abs(targetVal - entryVal);
        const risk = Math.abs(entryVal - stopVal);
        const rewardPct = entryVal !== 0 ? (reward / Math.abs(entryVal)) * 100 : 0;
        const riskPct = entryVal !== 0 ? (risk / Math.abs(entryVal)) * 100 : 0;
        const rrText = risk > 1e-12 ? (reward / risk).toFixed(2) : '∞';

        const targetLabel = `Target: ${formatPrice(targetVal, precision)} (+${rewardPct.toFixed(2)}%)`;
        const stopLabel = `Stop: ${formatPrice(stopVal, precision)} (-${riskPct.toFixed(2)}%)`;
        const centerLabel = `${side === 'long' ? 'LONG' : 'SHORT'} · R/R ${rrText}`;

        const targetLabelY = side === 'long' ? profitTop - 4 : profitBottom + 4;
        const targetBaseline: CanvasTextBaseline = side === 'long' ? 'bottom' : 'top';
        const stopLabelY = side === 'long' ? lossBottom + 4 : lossTop - 4;
        const stopBaseline: CanvasTextBaseline = side === 'long' ? 'top' : 'bottom';

        figures.push(
          {
            type: 'text',
            attrs: {
              x: midX,
              y: targetLabelY,
              text: targetLabel,
              align: 'center',
              baseline: targetBaseline,
            },
            styles: makePillTextStyle(profitColor, fontFamily),
            ignoreEvent: true,
          },
          {
            type: 'text',
            attrs: {
              x: midX,
              y: stopLabelY,
              text: stopLabel,
              align: 'center',
              baseline: stopBaseline,
            },
            styles: makePillTextStyle(lossColor, fontFamily),
            ignoreEvent: true,
          },
          {
            type: 'text',
            attrs: {
              x: midX,
              y: c0.y,
              text: centerLabel,
              align: 'center',
              baseline: 'middle',
            },
            styles: makePillTextStyle(ENTRY_BADGE_BG, fontFamily),
            ignoreEvent: true,
          }
        );
      }

      return figures;
    },

    createYAxisFigures: ({ chart, coordinates, bounding, overlay, yAxis }) => {
      if (coordinates.length < 4) return [];

      const c0 = coordinates[0];
      const c1 = coordinates[1];
      const c2 = coordinates[2];
      const p0 = overlay.points[0];
      const p1 = overlay.points[1];
      const p2 = overlay.points[2];
      if (!c0 || !c1 || !c2 || !p0 || !p1 || !p2) return [];
      if (!isFiniteNumber(p0.value) || !isFiniteNumber(p1.value) || !isFiniteNumber(p2.value)) {
        return [];
      }

      const theme = getTheme();
      const fontFamily = theme.fonts.sans;
      const precision = chart.getSymbol()?.pricePrecision ?? 2;
      const isFromZero = yAxis?.isFromZero() ?? false;
      const x = isFromZero ? 0 : bounding.width;
      const align: CanvasTextAlign = isFromZero ? 'left' : 'right';

      return [
        {
          type: 'text',
          attrs: {
            x,
            y: c1.y,
            text: formatPrice(p1.value, precision),
            align,
            baseline: 'middle',
          },
          styles: makePillTextStyle(theme.colors.up, fontFamily),
          ignoreEvent: true,
        },
        {
          type: 'text',
          attrs: {
            x,
            y: c2.y,
            text: formatPrice(p2.value, precision),
            align,
            baseline: 'middle',
          },
          styles: makePillTextStyle(theme.colors.down, fontFamily),
          ignoreEvent: true,
        },
        {
          type: 'text',
          attrs: {
            x,
            y: c0.y,
            text: formatPrice(p0.value, precision),
            align,
            baseline: 'middle',
          },
          styles: makePillTextStyle(ENTRY_LINE_COLOR, fontFamily),
          ignoreEvent: true,
        },
      ];
    },

    performEventPressedMove: ({ points, performPointIndex }) => {
      if (points.length < 4) return;
      const p0 = points[0];
      const p1 = points[1];
      const p2 = points[2];
      const p3 = points[3];
      if (!p0 || !p1 || !p2 || !p3) return;

      if (performPointIndex === 0) {
        copyPointX(p1, p0);
        copyPointX(p2, p0);
        if (isFiniteNumber(p0.value) && isFiniteNumber(p1.value) && isFiniteNumber(p2.value)) {
          if (side === 'long') {
            p0.value = clamp(p0.value, p2.value, p1.value);
          } else {
            p0.value = clamp(p0.value, p1.value, p2.value);
          }
        }
        p3.value = p0.value;
      } else if (performPointIndex === 1) {
        copyPointX(p1, p0);
        if (isFiniteNumber(p0.value) && isFiniteNumber(p1.value)) {
          if (side === 'long' && p1.value < p0.value) {
            p1.value = p0.value;
          } else if (side === 'short' && p1.value > p0.value) {
            p1.value = p0.value;
          }
        }
      } else if (performPointIndex === 2) {
        copyPointX(p2, p0);
        if (isFiniteNumber(p0.value) && isFiniteNumber(p2.value)) {
          if (side === 'long' && p2.value > p0.value) {
            p2.value = p0.value;
          } else if (side === 'short' && p2.value < p0.value) {
            p2.value = p0.value;
          }
        }
      } else if (performPointIndex === 3) {
        p3.value = p0.value;
      }
    },
  };
}

export function registerPositionOverlays(): void {
  if (overlaysRegistered) return;
  registerOverlay(createPositionOverlayTemplate('longPosition', 'long'));
  registerOverlay(createPositionOverlayTemplate('shortPosition', 'short'));
  overlaysRegistered = true;
}

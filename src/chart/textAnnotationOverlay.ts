import { registerOverlay, type OverlayTemplate } from 'klinecharts';

let registered = false;

const editableAnnotationTemplate: OverlayTemplate = {
  name: 'simpleAnnotation',
  totalStep: 2,
  needDefaultPointFigure: true,
  styles: {
    line: { style: 'dashed' },
  },
  createPointFigures: ({ overlay, coordinates }) => {
    const c0 = coordinates[0];
    if (!c0) return [];

    let text = '';
    if (typeof overlay.extendData === 'string') {
      text = overlay.extendData;
    } else if (typeof overlay.extendData === 'function') {
      const result: unknown = overlay.extendData(overlay);
      if (typeof result === 'string') text = result;
    }

    const startX = c0.x;
    const startY = c0.y - 6;
    const lineEndY = startY - 46;
    const arrowEndY = lineEndY - 5;

    return [
      {
        type: 'line',
        attrs: {
          coordinates: [
            { x: startX, y: startY },
            { x: startX, y: lineEndY },
          ],
        },
        ignoreEvent: true,
      },
      {
        type: 'polygon',
        attrs: {
          coordinates: [
            { x: startX, y: lineEndY },
            { x: startX - 4, y: arrowEndY },
            { x: startX + 4, y: arrowEndY },
          ],
        },
        ignoreEvent: true,
      },
      {
        type: 'text',
        attrs: {
          x: startX,
          y: arrowEndY,
          text: text || 'Note',
          align: 'center',
          baseline: 'bottom',
        },
      },
    ];
  },
};

export function registerTextAnnotationOverlay(): void {
  if (registered) return;
  registerOverlay(editableAnnotationTemplate);
  registered = true;
}

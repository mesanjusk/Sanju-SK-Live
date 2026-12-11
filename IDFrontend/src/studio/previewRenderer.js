// Read-only page preview for customers (and proofs): draws one page of a
// design document onto a <canvas> with Fabric's StaticCanvas, trimmed to the
// final cut size, optionally outlining one layer.
import { StaticCanvas } from 'fabric';
import { layerToSpec, pageGeometry } from './studioModel.mjs';
import { objectFromSpec, pageBackgroundObjects } from './fabricBridge.js';

export async function renderPage(canvasEl, doc, pageIndex, assets, { width = 600, highlight = null, trim = true } = {}) {
  const g = pageGeometry(doc);
  const page = doc.pages[pageIndex];
  const box = trim ? g.trim : { x: 0, y: 0, w: g.width, h: g.height };
  const scale = width / box.w;
  const height = Math.round(box.h * scale);
  const [background, objects] = await Promise.all([
    pageBackgroundObjects(page, g, assets),
    Promise.all(page.layers.map(layer => objectFromSpec(layerToSpec(layer, doc), assets))),
  ]);
  let canvas = canvasEl.__skPreview;
  if (!canvas) {
    canvas = new StaticCanvas(canvasEl, { renderOnAddRemove: false, enableRetinaScaling: true });
    canvasEl.__skPreview = canvas;
  }
  canvas.remove(...canvas.getObjects());
  canvas.setDimensions({ width: Math.round(width), height });
  canvas.setViewportTransform([scale, 0, 0, scale, -box.x * scale, -box.y * scale]);
  canvas.add(...background, ...objects);
  canvas.off('after:render');
  if (highlight) {
    canvas.on('after:render', ({ ctx }) => {
      const target = objects.find(o => o.sk?.id === highlight);
      if (!target) return;
      const r = target.getBoundingRect();
      ctx.save();
      ctx.transform(...canvas.viewportTransform);
      ctx.lineWidth = 2 / scale;
      ctx.setLineDash([6 / scale, 4 / scale]);
      ctx.strokeStyle = '#6d4bd8';
      ctx.strokeRect(r.left - 3 / scale, r.top - 3 / scale, r.width + 6 / scale, r.height + 6 / scale);
      ctx.restore();
    });
  }
  canvas.renderAll();
  return { width: Math.round(width), height };
}

export function disposePreview(canvasEl) {
  canvasEl?.__skPreview?.dispose();
  if (canvasEl) delete canvasEl.__skPreview;
}

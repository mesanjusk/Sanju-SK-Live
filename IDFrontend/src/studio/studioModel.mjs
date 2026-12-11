// SK Design Studio model: physical units, the saved design document format
// (matches IDBackend/platform/designDocument.js) and the pixel "specs" the
// canvas works with. No Fabric.js here, so it is unit-tested in Node.
//
// Canvas space: 96 px per inch at zoom 1, origin at the page's bleed corner,
// every object positioned by its centre. Saved documents use the design's
// unit (mm, cm or in) with x/y as the unrotated top-left inside the trim box.
// Font sizes are stored in points (1/72 in).

export const PX_PER_IN = 96;
export const UNITS = Object.freeze({ mm: 25.4, cm: 2.54, in: 1 });
export const UNIT_LABELS = Object.freeze({ mm: 'mm', cm: 'cm', in: 'in' });

export const SIZE_PRESETS = Object.freeze([
  { key: 'visiting-card', label: 'Visiting card', unit: 'in', width: 3.5, height: 2, bleed: 0.125 },
  { key: 'wedding-card', label: 'Wedding card 5 × 7', unit: 'in', width: 5, height: 7, bleed: 0.125 },
  { key: 'a5', label: 'A5', unit: 'mm', width: 148, height: 210, bleed: 3 },
  { key: 'a4', label: 'A4', unit: 'mm', width: 210, height: 297, bleed: 3 },
  { key: 'a3', label: 'A3', unit: 'mm', width: 297, height: 420, bleed: 3 },
  { key: 'table-calendar', label: 'Table calendar 8 × 6', unit: 'in', width: 8, height: 6, bleed: 0.125 },
  { key: 'wall-calendar', label: 'Wall calendar 12 × 18', unit: 'in', width: 12, height: 18, bleed: 0.125 },
  { key: 'sticker', label: 'Round sticker 2 × 2', unit: 'in', width: 2, height: 2, bleed: 0.0625 },
  { key: 'label', label: 'Label 50 × 25', unit: 'mm', width: 50, height: 25, bleed: 1 },
  { key: 'wedding-pdf', label: 'Wedding PDF page (phone)', unit: 'in', width: 5.4, height: 9.6, bleed: 0 },
  { key: 'flex-6x3', label: 'Flex banner 6 × 3 ft', unit: 'in', width: 72, height: 36, bleed: 0.5 },
  { key: 'hoarding-20x10', label: 'Hoarding 20 × 10 ft', unit: 'in', width: 240, height: 120, bleed: 1 },
]);

export const round = (value, places = 4) => {
  const f = 10 ** places;
  return Math.round(value * f) / f;
};
export const toPx = (value, unit) => (value / UNITS[unit]) * PX_PER_IN;
export const fromPx = (px, unit) => round((px / PX_PER_IN) * UNITS[unit]);
export const ptToPx = pt => (pt * PX_PER_IN) / 72;
export const pxToPt = px => round((px * 72) / PX_PER_IN, 2);

let counter = 0;
export function newId(prefix = 'l') {
  counter = (counter + 1) % 1e6;
  const random = globalThis.crypto?.getRandomValues
    ? Array.from(globalThis.crypto.getRandomValues(new Uint8Array(4)), b => b.toString(36)).join('')
    : Math.random().toString(36).slice(2, 8);
  return (prefix + '_' + Date.now().toString(36) + counter.toString(36) + random).slice(0, 64);
}

export function newDesign({ unit = 'in', width = 5, height = 7, bleed = 0, safeMargin, dpi = 300, pages = 1 } = {}) {
  if (!Object.hasOwn(UNITS, unit)) throw new Error('Choose mm, cm or in.');
  const margin = safeMargin ?? round(Math.min(width, height) * 0.05);
  return {
    schemaVersion: 1,
    unit, width, height, dpi, bleed, safeMargin: margin, fonts: [],
    pages: Array.from({ length: pages }, (_, i) => newPage(i)),
  };
}

export function newPage(index = 0) {
  return { id: newId('p'), name: 'Page ' + (index + 1), side: index % 2 ? 'back' : 'front', background: { color: '#ffffff', locked: true }, layers: [] };
}

/** Page geometry in canvas pixels (bleed box and trim box). */
export function pageGeometry(design) {
  const bleed = toPx(design.bleed ?? 0, design.unit);
  const trimW = toPx(design.width, design.unit), trimH = toPx(design.height, design.unit);
  const safe = toPx(design.safeMargin ?? 0, design.unit);
  return {
    width: trimW + 2 * bleed,
    height: trimH + 2 * bleed,
    bleed,
    trim: { x: bleed, y: bleed, w: trimW, h: trimH },
    safe: { x: bleed + safe, y: bleed + safe, w: Math.max(0, trimW - 2 * safe), h: Math.max(0, trimH - 2 * safe) },
  };
}

const COMMON = ['id', 'type', 'name', 'locked', 'visible', 'opacity', 'flipX', 'flipY', 'customer'];

/** Saved layer (design units) -> canvas spec (px, centre origin). */
export function layerToSpec(layer, design) {
  const { unit } = design;
  const bleed = toPx(design.bleed ?? 0, unit);
  const w = toPx(layer.w, unit), h = toPx(layer.h, unit);
  const spec = {
    ...Object.fromEntries(COMMON.filter(k => layer[k] !== undefined).map(k => [k, structuredClone(layer[k])])),
    cx: bleed + toPx(layer.x, unit) + w / 2,
    cy: bleed + toPx(layer.y, unit) + h / 2,
    w, h,
    angle: layer.rotation ?? 0,
  };
  switch (layer.type) {
    case 'text':
      Object.assign(spec, {
        text: layer.text, fontFamily: layer.fontFamily, fontSize: ptToPx(layer.fontSize),
        fontWeight: layer.fontWeight, fontStyle: layer.fontStyle, underline: layer.underline,
        fill: layer.fill, align: layer.align, lineHeight: layer.lineHeight, charSpacing: layer.charSpacing,
        script: layer.script,
        ...(layer.stroke ? { stroke: layer.stroke, strokeWidth: toPx(layer.strokeWidth ?? 0, unit) } : {}),
      });
      break;
    case 'image':
      Object.assign(spec, { assetUuid: layer.assetUuid, fit: layer.fit, ...(layer.crop ? { crop: { ...layer.crop } } : {}) });
      break;
    case 'svg':
      Object.assign(spec, { assetUuid: layer.assetUuid, ...(layer.fill ? { fill: layer.fill } : {}) });
      break;
    case 'shape':
      Object.assign(spec, { shape: layer.shape, fill: layer.fill, stroke: layer.stroke, strokeWidth: toPx(layer.strokeWidth ?? 0, unit), radius: toPx(layer.radius ?? 0, unit) });
      break;
    case 'group':
      spec.children = layer.children.map(child => layerToSpec(child, design));
      break;
    default:
      throw new Error('Unknown layer type ' + layer.type);
  }
  return spec;
}

/** Canvas spec -> saved layer, the exact inverse of layerToSpec. */
export function specToLayer(spec, design) {
  const { unit } = design;
  const bleed = toPx(design.bleed ?? 0, unit);
  const layer = {
    ...Object.fromEntries(COMMON.filter(k => spec[k] !== undefined).map(k => [k, structuredClone(spec[k])])),
    x: fromPx(spec.cx - spec.w / 2 - bleed, unit),
    y: fromPx(spec.cy - spec.h / 2 - bleed, unit),
    w: Math.max(0, fromPx(spec.w, unit)),
    h: Math.max(0, fromPx(spec.h, unit)),
    rotation: round(normalizeAngle(spec.angle ?? 0), 2),
  };
  switch (spec.type) {
    case 'text':
      Object.assign(layer, {
        text: spec.text ?? '', fontFamily: spec.fontFamily, fontSize: Math.max(1, pxToPt(spec.fontSize)),
        fontWeight: spec.fontWeight === 'bold' ? 'bold' : 'normal', fontStyle: spec.fontStyle === 'italic' ? 'italic' : 'normal',
        underline: Boolean(spec.underline), fill: spec.fill, align: spec.align ?? 'left',
        lineHeight: round(spec.lineHeight ?? 1.2, 3), charSpacing: round(spec.charSpacing ?? 0, 1),
        ...(spec.script ? { script: spec.script } : {}),
        ...(spec.stroke ? { stroke: spec.stroke, strokeWidth: fromPx(spec.strokeWidth ?? 0, unit) } : {}),
      });
      break;
    case 'image':
      Object.assign(layer, { assetUuid: spec.assetUuid, fit: spec.fit ?? 'fill', ...(spec.crop ? { crop: { ...spec.crop } } : {}) });
      break;
    case 'svg':
      Object.assign(layer, { assetUuid: spec.assetUuid, ...(spec.fill ? { fill: spec.fill } : {}) });
      break;
    case 'shape':
      Object.assign(layer, { shape: spec.shape, fill: spec.fill, stroke: spec.stroke, strokeWidth: fromPx(spec.strokeWidth ?? 0, unit), radius: fromPx(spec.radius ?? 0, unit) });
      break;
    case 'group':
      layer.children = spec.children.map(child => specToLayer(child, design));
      layer.rotation = 0; // children carry their own absolute transforms
      break;
    default:
      throw new Error('Unknown layer type ' + spec.type);
  }
  return layer;
}

export function normalizeAngle(angle) {
  let a = angle % 360;
  if (a > 180) a -= 360;
  if (a < -180) a += 360;
  return a;
}

// ---- layer factories (canvas specs) ----------------------------------------

export function textSpec(design, { text = 'Your text here', fontSize = 24, fontFamily = 'Noto Sans', fill = '#2d1b4e', fontWeight = 'normal' } = {}) {
  const g = pageGeometry(design);
  const size = ptToPx(fontSize);
  return {
    id: newId('t'), type: 'text', text, fontFamily, fontSize: size, fill, fontWeight, fontStyle: 'normal', underline: false,
    align: 'center', lineHeight: 1.2, charSpacing: 0,
    cx: g.width / 2, cy: g.height / 2, w: Math.min(g.trim.w * 0.8, Math.max(size * text.length * 0.6, size * 4)), h: size * 1.3, angle: 0,
    script: /[ऀ-ॿ]/.test(text) ? 'devanagari' : 'latin',
  };
}

export function shapeSpec(design, shape = 'rect', { fill = '#c8b6f2', stroke = '#00000000', strokeWidth = 0 } = {}) {
  const g = pageGeometry(design);
  const side = Math.min(g.trim.w, g.trim.h) * 0.3;
  return {
    id: newId('s'), type: 'shape', shape, fill, stroke, strokeWidth, radius: 0,
    cx: g.width / 2, cy: g.height / 2, w: shape === 'line' ? side * 1.5 : side, h: shape === 'line' ? Math.max(2, strokeWidth || 3) : side, angle: 0,
  };
}

/** Place an image at most 60% of the trim, keeping its aspect ratio. */
export function imageSpec(design, asset, type = 'image') {
  const g = pageGeometry(design);
  const ratio = asset.width && asset.height ? asset.width / asset.height : 1;
  let w = g.trim.w * 0.6, h = w / ratio;
  if (h > g.trim.h * 0.6) { h = g.trim.h * 0.6; w = h * ratio; }
  return { id: newId(type === 'svg' ? 'v' : 'i'), type, assetUuid: asset.assetUuid, fit: 'fill', cx: g.width / 2, cy: g.height / 2, w, h, angle: 0 };
}

// ---- customer permissions ---------------------------------------------------

export const CUSTOMER_FIELDS_BY_TYPE = Object.freeze({
  text: [
    ['text', 'Wording'], ['fontFamily', 'Font'], ['fontSize', 'Text size'], ['fill', 'Colour'],
    ['fontWeight', 'Bold'], ['fontStyle', 'Italic'], ['underline', 'Underline'],
  ],
  image: [['image', 'Replace with own photo']],
  svg: [['fill', 'Colour']],
});

export function defaultCustomerPolicy(spec) {
  if (spec.type === 'text') {
    return { editable: true, fields: ['text'], label: (spec.name || spec.text || 'Text').slice(0, 40), maxLength: Math.max(20, Math.min(200, (spec.text ?? '').length * 2)) };
  }
  if (spec.type === 'image') return { editable: true, fields: ['image'], label: spec.name || 'Photo' };
  if (spec.type === 'svg') return { editable: true, fields: ['fill'], colors: [spec.fill ?? '#000000'], label: spec.name || 'Element' };
  return undefined;
}

/** Remove settings the server would reject (e.g. a font list when fonts aren't editable). */
export function cleanCustomerPolicy(policy) {
  if (!policy?.editable || !policy.fields?.length) return undefined;
  const out = { editable: true, fields: [...new Set(policy.fields)] };
  if (policy.label?.trim()) out.label = policy.label.trim().slice(0, 80);
  if (policy.required) out.required = true;
  if (out.fields.includes('text') && policy.maxLength) out.maxLength = Math.max(1, Math.min(5000, Math.round(policy.maxLength)));
  if (out.fields.includes('fontFamily') && policy.fonts?.length) out.fonts = [...new Set(policy.fonts)].slice(0, 30);
  if (out.fields.includes('fill') && policy.colors?.length) out.colors = [...new Set(policy.colors.map(c => c.toLowerCase()))].slice(0, 30);
  if (out.fields.includes('fontSize') && policy.fontSize) {
    const min = Math.max(1, Number(policy.fontSize.min) || 1);
    out.fontSize = { min, max: Math.max(min, Number(policy.fontSize.max) || min) };
  }
  return out;
}

// ---- history -----------------------------------------------------------------

/** Bounded undo/redo stack of serialised page states. */
export function createHistory(limit = 60) {
  let past = [], future = [], current = null;
  return {
    reset(state) { past = []; future = []; current = state; },
    push(state) {
      if (state === current) return false;
      if (current !== null) past.push(current);
      if (past.length > limit) past.shift();
      current = state;
      future = [];
      return true;
    },
    undo() { if (!past.length) return null; future.push(current); current = past.pop(); return current; },
    redo() { if (!future.length) return null; past.push(current); current = future.pop(); return current; },
    get canUndo() { return past.length > 0; },
    get canRedo() { return future.length > 0; },
  };
}

// ---- snapping ----------------------------------------------------------------

/** Snap an object's edges/centre to page guides. Returns the adjusted centre. */
export function snapCentre({ cx, cy, w, h }, geometry, threshold = 6) {
  const xs = [geometry.trim.x, geometry.trim.x + geometry.trim.w / 2, geometry.trim.x + geometry.trim.w, geometry.safe.x, geometry.safe.x + geometry.safe.w];
  const ys = [geometry.trim.y, geometry.trim.y + geometry.trim.h / 2, geometry.trim.y + geometry.trim.h, geometry.safe.y, geometry.safe.y + geometry.safe.h];
  const snap1 = (centre, size, targets) => {
    let best = null;
    for (const t of targets) {
      for (const offset of [-size / 2, 0, size / 2]) {
        const d = t - (centre + offset);
        if (Math.abs(d) <= threshold && (best === null || Math.abs(d) < Math.abs(best.d))) best = { d, guide: t };
      }
    }
    return best;
  };
  const sx = snap1(cx, w, xs), sy = snap1(cy, h, ys);
  return { cx: cx + (sx?.d ?? 0), cy: cy + (sy?.d ?? 0), guideX: sx?.guide ?? null, guideY: sy?.guide ?? null };
}

/** Pixel size of an export, for the low-resolution and memory checks. */
export function exportSize(design, dpi, includeBleed = true) {
  const per = UNITS[design.unit];
  const extra = includeBleed ? 2 * (design.bleed ?? 0) : 0;
  return { px: Math.round(((design.width + extra) / per) * dpi), py: Math.round(((design.height + extra) / per) * dpi) };
}

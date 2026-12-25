// Layout model for the customer print editor (cart line "Edit" screen).
// The design is a flat list of boxes, back to front. A box is text (default),
// a shape (t: 'shape'), a photo (t: 'image') or a link as a QR code (t: 'qr'). Positions are the box centre
// in percent of the page; width, height, font size and border are in percent
// of the page width (so the design scales with zoom and screen size);
// rotation is in degrees; `p` is the page it is on. The server keeps the same
// ranges (shopCart.js cleanLayout).

export const MAX_BOXES = 40;
export const MAX_PAGES = 6;
export const LIMITS = Object.freeze({
  x: [-50, 150], y: [-50, 150], w: [5, 200], h: [0.2, 300], size: [1, 40], rot: [-180, 180],
  op: [5, 100], ls: [-10, 100], lh: [0.7, 3], bw: [0, 10], rad: [0, 50],
});
export const EFFECTS = Object.freeze(['shadow', 'lift', 'hollow', 'glow', 'highlight']);

const clampNum = (v, [min, max], fallback) => {
  const n = Number(v);
  return v !== null && v !== '' && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const r2 = (n) => Math.round(n * 100) / 100;
export const isMedia = (box) => box?.t === 'shape' || box?.t === 'image' || box?.t === 'qr';
export const pageOf = (box) => box.p || 0;

export function clampBox(box) {
  const media = isMedia(box);
  const out = {
    ...box,
    x: clampNum(box.x, LIMITS.x, 50), y: clampNum(box.y, LIMITS.y, 50),
    w: clampNum(box.w, media ? [1, 200] : LIMITS.w, media ? 30 : 80), rot: clampNum(box.rot, LIMITS.rot, 0),
    op: clampNum(box.op, LIMITS.op, 100), p: clampNum(box.p, [0, MAX_PAGES - 1], 0),
  };
  if (media) {
    // A QR code is always square.
    if (box.t === 'qr') return { ...out, w: Math.max(4, out.w), h: Math.max(4, out.w) };
    return { ...out, h: clampNum(box.h, LIMITS.h, 30), bw: clampNum(box.bw, LIMITS.bw, 0), rad: clampNum(box.rad, LIMITS.rad, 0) };
  }
  return {
    ...out,
    size: clampNum(box.size, LIMITS.size, 5),
    align: ['left', 'center', 'right'].includes(box.align) ? box.align : 'center',
    bold: box.bold === true, italic: box.italic === true,
    ls: clampNum(box.ls, LIMITS.ls, 0), lh: clampNum(box.lh, LIMITS.lh, 1.25),
    font: typeof box.font === 'string' ? box.font : '', color: typeof box.color === 'string' ? box.color : '',
  };
}

/** Sizes are in percent of the width, so wide pages (banners, cards) need smaller ones. */
export const sizeScale = (aspect = 0.75) => Math.min(1, 1.1 / aspect);

/** Starting layout: short wording stacked down the middle, long wording at the bottom. */
export function defaultLayout(fieldSet, style = {}) {
  const start = fieldSet.filter(([, , , extra]) => !extra);
  const short = start.filter(([, , long]) => !long);
  const long = start.filter(([, , l]) => l);
  const top = 16, bottom = long.length ? 66 : 80;
  const step = short.length > 1 ? (bottom - top) / (short.length - 1) : 0;
  const scale = sizeScale(style.aspect);
  const base = { w: 80, rot: 0, align: 'center', italic: false, font: style.font || '', color: style.color || '' };
  return [
    ...short.map(([k], i) => ({ ...base, k, x: 50, y: short.length > 1 ? top + i * step : 45, size: r2((i === 0 ? 7 : 4.2) * scale), bold: i === 0 })),
    ...long.map(([k], i) => ({ ...base, k, x: 50, y: 82 + i * 8, size: r2(3 * scale), bold: false })),
  ].slice(0, MAX_BOXES);
}

/** Saved layout when there is one, otherwise the starting layout. */
export function initialLayout(saved, fieldSet, style) {
  if (Array.isArray(saved) && saved.length) {
    const seen = new Set();
    return saved.filter((b) => b && typeof b.k === 'string' && !seen.has(b.k) && seen.add(b.k)).slice(0, MAX_BOXES).map(clampBox);
  }
  return defaultLayout(fieldSet, style);
}

/** A field name for a new text box that is not in use yet. */
export function nextTextKey(layout, fields = {}) {
  for (let i = 1; i < 100; i += 1) {
    const k = 'text' + i;
    if (!layout.some((b) => b.k === k) && !fields[k]) return k;
  }
  return null;
}

/** Snap a rotation to the nearest 45 degrees when close to it. */
export function snapAngle(deg) {
  let a = ((deg + 180) % 360 + 360) % 360 - 180;
  const near = Math.round(a / 45) * 45;
  if (Math.abs(a - near) < 4) a = near === -180 ? 180 : near;
  return Math.round(a * 10) / 10;
}

/**
 * Copies of the given boxes (with their wording) added on top, on page `page`.
 * `exact` keeps locks and marks style decoration as such (for page copies).
 */
export function pasteBoxes(layout, fields, boxes, { page, offset = 3, exact = false } = {}) {
  let nextLayout = layout;
  const nextFields = { ...fields }, keys = [];
  for (const { box, text } of boxes) {
    if (nextLayout.length >= MAX_BOXES) break;
    const key = isMedia(box) ? nextKey(nextLayout, exact && box.k.startsWith('deco') ? 'deco' : 'item') : nextTextKey(nextLayout, nextFields);
    if (!key) break;
    if (!isMedia(box)) nextFields[key] = text || '';
    nextLayout = [...nextLayout, clampBox({ ...box, lock: exact ? box.lock : undefined, k: key, x: box.x + offset, y: box.y + offset, p: page ?? pageOf(box) })];
    keys.push(key);
  }
  return keys.length ? { layout: nextLayout, fields: nextFields, keys } : null;
}

export const pickBoxes = (layout, fields, keys) => layout.filter((b) => keys.includes(b.k)).map((box) => ({ box, text: fields[box.k] || '' }));

/** A key like item1 that no box uses yet. */
export function nextKey(layout, prefix) {
  for (let i = 1; ; i += 1) if (!layout.some((b) => b.k === prefix + i)) return prefix + i;
}

/** Restack boxes among the others on their page: 'up', 'down', 'top' or 'bottom'. */
export function moveLayer(layout, keys, where) {
  const wanted = [keys].flat();
  const page = pageOf(layout.find((b) => wanted.includes(b.k)) || {});
  const mine = layout.filter((b) => pageOf(b) === page);
  const moving = mine.filter((b) => wanted.includes(b.k)), rest = mine.filter((b) => !wanted.includes(b.k));
  if (!moving.length) return layout;
  const at = {
    top: rest.length, bottom: 0,
    up: Math.min(rest.length, mine.indexOf(moving.at(-1)) - moving.length + 2),
    down: Math.max(0, mine.indexOf(moving[0]) - 1),
  }[where];
  const next = [...rest.slice(0, at), ...moving, ...rest.slice(at)];
  return next.every((b, i) => b === mine[i]) ? layout : [...layout.filter((b) => pageOf(b) !== page), ...next];
}

// ---- geometry, in page pixels ------------------------------------------------

/** Upright bounding box of a rotated box. */
export function boundsOf({ cx, cy, w, h, rot = 0 }) {
  const a = (rot * Math.PI) / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  const bw = w * c + h * s, bh = w * s + h * c;
  return { l: cx - bw / 2, r: cx + bw / 2, t: cy - bh / 2, b: cy + bh / 2 };
}
export const unionOf = (list) => ({
  l: Math.min(...list.map((b) => b.l)), r: Math.max(...list.map((b) => b.r)),
  t: Math.min(...list.map((b) => b.t)), b: Math.max(...list.map((b) => b.b)),
});

/** Shift that lines a moving box up with the page or other boxes, and the lines to draw. */
export function snapMove(moving, others, page, tolerance = 5) {
  const targets = [{ l: 0, r: page.w, t: 0, b: page.h }, ...others];
  const best = (lo, hi) => {
    const mine = [moving[lo], (moving[lo] + moving[hi]) / 2, moving[hi]];
    let hit = null;
    for (const t of targets) {
      for (const line of [(t[lo] + t[hi]) / 2, t[lo], t[hi]]) {
        for (const edge of mine) {
          const d = line - edge;
          if (Math.abs(d) <= tolerance && (!hit || Math.abs(d) < Math.abs(hit.d) - 0.01)) hit = { d, line };
        }
      }
    }
    return hit;
  };
  const v = best('l', 'r'), h = best('t', 'b');
  return { dx: v?.d || 0, dy: h?.d || 0, v: v ? v.line : null, h: h ? h.line : null };
}

/**
 * New size and centre when a handle is dragged to (px, py). The opposite side
 * stays where it is. Corners keep proportions; sides stretch.
 * `h` is the height now: text height is measured, media height is stored.
 */
export function resizeBox(box, handle, { px, py, h, page }) {
  const a = (box.rot * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
  const w = (box.w / 100) * page.w, cx = (box.x / 100) * page.w, cy = (box.y / 100) * page.h;
  const sx = handle.includes('e') ? 1 : handle.includes('w') ? -1 : 0;
  const sy = handle.includes('s') ? 1 : handle.includes('n') ? -1 : 0;
  // Fixed point: the opposite corner or side.
  const ax = cx - (cos * sx * w - sin * sy * h) / 2, ay = cy - (sin * sx * w + cos * sy * h) / 2;
  const lx = cos * (px - ax) + sin * (py - ay), ly = -sin * (px - ax) + cos * (py - ay);
  let nw = w, nh = h;
  const patch = {};
  if (sx && sy) {
    let f = (lx * sx * w + ly * sy * h) / (w * w + h * h);
    const [lo, hi] = isMedia(box) ? [Math.max(1 / box.w, LIMITS.h[0] / box.h), Math.min(200 / box.w, 300 / box.h)]
      : [Math.max(5 / box.w, 1 / box.size), Math.min(200 / box.w, 40 / box.size)];
    f = Math.min(hi, Math.max(lo, f));
    nw = w * f; nh = h * f;
    if (isMedia(box)) patch.h = r2(box.h * f); else patch.size = r2(box.size * f);
  } else if (sx) {
    nw = Math.min(2 * page.w, Math.max((isMedia(box) ? 0.01 : 0.05) * page.w, lx * sx));
  } else {
    nh = Math.min(3 * page.w, Math.max(0.002 * page.w, ly * sy));
    patch.h = r2((nh / page.w) * 100);
  }
  patch.w = r2((nw / page.w) * 100);
  patch.x = r2(((ax + (cos * sx * nw - sin * sy * nh) / 2) / page.w) * 100);
  patch.y = r2(((ay + (sin * sx * nw + cos * sy * nh) / 2) / page.h) * 100);
  return patch;
}

// ---- pages -------------------------------------------------------------------

export function initialPages(print, imageCount = 1) {
  const max = Math.max(0, imageCount - 1);
  const saved = print?.pages?.length ? print.pages : [{ img: print?.imageIndex || 0, bg: '' }];
  return saved.slice(0, MAX_PAGES).map((p) => ({ img: Math.min(max, Math.max(0, p.img | 0)), bg: p.bg || '' }));
}

/** Insert a page after `after`; `copy` duplicates that page and its boxes. */
export function addPage(doc, after, copy = false) {
  if (doc.pages.length >= MAX_PAGES) return null;
  const shifted = doc.layout.map((b) => (pageOf(b) > after ? { ...b, p: b.p + 1 } : b));
  const base = { ...doc, pages: doc.pages.flatMap((page, i) => (i === after ? [page, copy ? { ...page } : { img: 0, bg: '#ffffff' }] : [page])), layout: shifted };
  if (!copy) return base;
  const boxes = pickBoxes(shifted, doc.fields, shifted.filter((b) => pageOf(b) === after && (isMedia(b) || doc.fields[b.k]?.trim())).map((b) => b.k));
  if (shifted.length + boxes.length > MAX_BOXES) return null;
  const out = pasteBoxes(shifted, doc.fields, boxes, { page: after + 1, offset: 0, exact: true });
  return out ? { ...base, layout: out.layout, fields: out.fields } : base;
}

export function removePage(doc, index) {
  if (doc.pages.length < 2) return doc;
  const gone = doc.layout.filter((b) => pageOf(b) === index).map((b) => b.k);
  return {
    ...doc, pages: doc.pages.filter((_, i) => i !== index),
    fields: Object.fromEntries(Object.entries(doc.fields).filter(([k]) => !gone.includes(k))),
    layout: doc.layout.filter((b) => pageOf(b) !== index).map((b) => (pageOf(b) > index ? { ...b, p: b.p - 1 } : b)),
  };
}

/** Where an extra piece of wording starts when the customer adds it. */
export function extraBox(k, { font = '', color = '', aspect } = {}) {
  const at = { opening: [8, 3.4], monogram: [30, 9], muhurt: [62, 3.6], address: [74, 3], functions: [70, 3], invitees: [88, 3], rsvp: [90, 3], hashtag: [93, 3.4] }[k] || [50, 3.4];
  return clampBox({ k, x: 50, y: at[0], w: 80, rot: 0, align: 'center', size: r2(at[1] * sizeScale(aspect)), font, color });
}

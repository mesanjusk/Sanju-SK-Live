// Layout model for the customer print editor (cart line "Edit" screen).
// Each piece of wording is a box on the page. Positions are the box centre
// in percent of the page, width in percent of page width, font size in
// percent of page width (so the design scales with zoom and screen size)
// and rotation in degrees. The server keeps the same ranges (shopCart.js
// cleanLayout).

export const MAX_BOXES = 12;
export const SNAP = 1.2; // percent of the page
export const LIMITS = Object.freeze({ x: [-50, 150], y: [-50, 150], w: [5, 200], size: [1, 40], rot: [-180, 180] });

const clampNum = (v, [min, max], fallback) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

export function clampBox(box) {
  return {
    ...box,
    x: clampNum(box.x, LIMITS.x, 50), y: clampNum(box.y, LIMITS.y, 50),
    w: clampNum(box.w, LIMITS.w, 80), size: clampNum(box.size, LIMITS.size, 5),
    rot: clampNum(box.rot, LIMITS.rot, 0),
    align: ['left', 'center', 'right'].includes(box.align) ? box.align : 'center',
    bold: box.bold === true, italic: box.italic === true,
    font: typeof box.font === 'string' ? box.font : '', color: typeof box.color === 'string' ? box.color : '',
  };
}

/** Starting layout: short wording stacked down the middle, long wording at the bottom. */
export function defaultLayout(fieldSet, style = {}) {
  const short = fieldSet.filter(([, , long]) => !long);
  const long = fieldSet.filter(([, , l]) => l);
  const top = 16, bottom = long.length ? 66 : 80;
  const step = short.length > 1 ? (bottom - top) / (short.length - 1) : 0;
  const base = { w: 80, rot: 0, align: 'center', italic: false, font: style.font || '', color: style.color || '' };
  return [
    ...short.map(([k], i) => ({ ...base, k, x: 50, y: short.length > 1 ? top + i * step : 45, size: i === 0 ? 7 : 4.2, bold: i === 0 })),
    ...long.map(([k], i) => ({ ...base, k, x: 50, y: 82 + i * 8, size: 3, bold: false })),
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

/** Snap a moving box's centre to the page centre lines. */
export function snapPoint(x, y) {
  const v = Math.abs(x - 50) < SNAP, h = Math.abs(y - 50) < SNAP;
  return { x: v ? 50 : x, y: h ? 50 : y, guides: { v, h } };
}

/** Snap a rotation to the nearest 45 degrees when close to it. */
export function snapAngle(deg) {
  let a = ((deg + 180) % 360 + 360) % 360 - 180;
  const near = Math.round(a / 45) * 45;
  if (Math.abs(a - near) < 4) a = near === -180 ? 180 : near;
  return Math.round(a * 10) / 10;
}

/** Move a box one step up (dir 1) or down (dir -1) in the stacking order. */
export function moveLayer(layout, k, dir) {
  const i = layout.findIndex((b) => b.k === k);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= layout.length) return layout;
  const next = layout.slice();
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/** Copy of a box under a new key, nudged down and right. */
export function duplicateBox(layout, fields, k) {
  const box = layout.find((b) => b.k === k);
  const key = nextTextKey(layout, fields);
  if (!box || !key || layout.length >= MAX_BOXES) return null;
  const copy = clampBox({ ...box, k: key, x: box.x + 3, y: box.y + 3 });
  return { layout: [...layout, copy], fields: { ...fields, [key]: fields[k] || '' }, key };
}

// Ready-made styles for the customer print editor. A style sets the fonts,
// colours, places and decoration of one page around the customer's own
// wording. Nothing they typed or added is removed; the previous style's
// decoration is replaced.
import { MAX_BOXES, clampBox, defaultLayout, isMedia, pageOf, sizeScale } from '../printLayout.mjs';

// Decoration: x, y in percent of the page, w in percent of the width and
// `ph` in percent of the page height, or `h` in percent of the width.
export const STYLES = Object.freeze([
  { id: 'royal', name: 'Royal', paper: '#fff8e7', ink: '#7a1022', soft: '#5b3a1e', fonts: ['Cinzel', 'Cormorant Garamond'], hindi: ['Yatra One', 'Noto Serif Devanagari'], range: [22, 80],
    deco: [{ s: 'notched', x: 50, y: 50, w: 90, ph: 92, color: '#b8860b', bw: 0.7 }, { s: 'lotus', x: 50, y: 11, w: 14, h: 9, color: '#b8860b' }] },
  { id: 'elegant', name: 'Elegant', paper: '#ffffff', ink: '#2b2b2b', soft: '#6b6b6b', fonts: ['Great Vibes', 'Cormorant Garamond'], hindi: ['Tiro Devanagari Marathi', 'Tiro Devanagari Marathi'], plain: true, headSize: 10, range: [20, 80],
    deco: [{ s: 'divider', x: 50, y: 9, w: 40, h: 3.4, color: '#b08d57' }, { s: 'divider', x: 50, y: 93, w: 40, h: 3.4, color: '#b08d57' }] },
  { id: 'modern', name: 'Modern', paper: '#ffffff', ink: '#111111', soft: '#4b4b4b', fonts: ['Montserrat', 'Poppins'], hindi: ['Mukta', 'Hind'], align: 'left', x: 53, w: 78, range: [18, 78],
    deco: [{ s: 'square', x: 4, y: 50, w: 8, ph: 100, color: '#e60023' }] },
  { id: 'bold', name: 'Bold', paper: '#ffd60a', ink: '#111111', soft: '#222222', fonts: ['Poppins', 'Poppins'], hindi: ['Mukta', 'Mukta'], caps: true, headSize: 10, range: [18, 76],
    deco: [{ s: 'square', x: 50, y: 97, w: 100, ph: 6, color: '#111111' }, { s: 'square', x: 50, y: 3, w: 100, ph: 6, color: '#111111' }] },
  { id: 'night', name: 'Night gold', paper: '#14213d', ink: '#f4d58d', soft: '#ffffff', fonts: ['Playfair Display', 'Noto Sans'], hindi: ['Martel', 'Noto Sans Devanagari'], range: [20, 80],
    deco: [{ s: 'frame', x: 50, y: 50, w: 91, ph: 93, color: '#d4af37', bw: 0.5 }, { s: 'sparkle', x: 50, y: 10, w: 7, h: 7, color: '#d4af37' }] },
  { id: 'festive', name: 'Festive', paper: '#fff1e0', ink: '#c2185b', soft: '#6a1b9a', fonts: ['Dancing Script', 'Poppins'], hindi: ['Kalam', 'Mukta'], headSize: 9, range: [23, 78],
    deco: [{ s: 'marigold', x: 8, y: 6, w: 20, h: 20, color: '#ff9f1c' }, { s: 'marigold', x: 92, y: 6, w: 20, h: 20, color: '#ff9f1c' }, { s: 'diya', x: 50, y: 92, w: 11, h: 11, color: '#e65100' }] },
  { id: 'fresh', name: 'Fresh', paper: '#eef7f0', ink: '#0b6e4f', soft: '#24483b', fonts: ['Noto Serif', 'Noto Sans'], hindi: ['Noto Serif Devanagari', 'Noto Sans Devanagari'], range: [20, 78],
    deco: [{ s: 'leaf', x: 9, y: 91, w: 18, h: 18, color: '#7cb798' }, { s: 'leaf', x: 91, y: 9, w: 18, h: 18, rot: 180, color: '#7cb798' }] },
  { id: 'soft', name: 'Soft blush', paper: '#fdeef0', ink: '#9d4457', soft: '#6e4a52', fonts: ['Playfair Display', 'Cormorant Garamond'], hindi: ['Martel', 'Martel'], range: [24, 76],
    deco: [{ s: 'circle', x: 50, y: 50, w: 88, h: 88, color: '#ffffff', op: 75 }, { s: 'ring', x: 50, y: 50, w: 84, h: 84, color: '#d9a0ab', bw: 0.4 }] },
]);

const isDecoration = (box) => /^deco[0-9]+$/.test(box.k);

/**
 * `doc` with a style applied to one page. Over a product photo the paper
 * colour becomes a see-through panel, so the artwork still shows.
 */
export function applyStyle(doc, style, { page = 0, fieldSet, aspect, hasPhoto }) {
  const script = doc.language && doc.language !== 'en' ? style.hindi : style.fonts;
  const overPhoto = hasPhoto && !doc.pages[page].bg;
  const here = doc.layout.filter((b) => pageOf(b) === page && !isDecoration(b));
  const elsewhere = doc.layout.filter((b) => pageOf(b) !== page);
  const places = new Map(defaultLayout(fieldSet, { aspect }).map((b) => [b.k, b]));
  const [from, to] = style.range, scale = sizeScale(aspect);
  const texts = here.filter((b) => !isMedia(b));
  const head = texts.find((b) => places.has(b.k)) || texts[0];
  const styled = here.map((b) => {
    if (isMedia(b)) return b;
    const first = b === head, place = places.get(b.k);
    const next = { ...b, font: script[first ? 0 : 1], color: first ? style.ink : style.soft, bold: first && !style.plain, italic: false, caps: Boolean(first && style.caps), fx: undefined, fxc: undefined, ls: 0 };
    if (place) {
      Object.assign(next, { x: style.x || 50, w: style.w || 76, rot: 0, align: style.align || 'center', y: from + ((place.y - 16) / 66) * (to - from), size: first ? (style.headSize || 7.5) * scale : place.size });
    }
    return clampBox(next);
  });
  const deco = overPhoto ? [{ s: 'square', x: 50, y: 50, w: 84, ph: 86, color: style.paper, op: 82 }, ...style.deco] : style.deco;
  const used = new Set(elsewhere.map((b) => b.k));
  let n = 0;
  // Decoration that covers the page is locked, so it never gets in the way.
  const decoration = deco.map(({ ph, h, w, ...d }) => {
    do n += 1; while (used.has('deco' + n));
    return clampBox({ rot: 0, ...d, k: 'deco' + n, t: 'shape', p: page, w: ph ? w : w * scale, h: ph ? ph / aspect : h * scale, lock: w > 50 && (ph || h) > 50 ? true : undefined });
  }).slice(0, Math.max(0, MAX_BOXES - elsewhere.length - styled.length));
  return {
    ...doc,
    pages: overPhoto ? doc.pages : doc.pages.map((p, i) => (i === page ? { ...p, bg: style.paper } : p)),
    layout: [...elsewhere, ...decoration, ...styled],
  };
}

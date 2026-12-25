// Automatic check of a customer design before it goes to print. It finds
// problems; it never declares a design ready. Sizes nobody has confirmed are
// reported as unknown, not as passed.
import { pageOf } from '../printLayout.mjs';

export const BLEED_MM = 3;
const IN = 25.4;
const MM = { mm: 1, cm: 10, in: IN, ft: 304.8 };
const DEVANAGARI = /[\u0900-\u097F]/;

/** The ordered size in millimetres, or null when the order has none (a wedding card's size is not in MIS). */
export function sizeMm(options, override) {
  if (override?.w > 0 && override?.h > 0) return { w: override.w, h: override.h };
  const unit = MM[options?.sizeUnit || 'ft'], mm = (v) => Math.round(Number(v) * unit * 10) / 10, w = mm(options?.width), h = mm(options?.height);
  return w > 0 && h > 0 ? { w, h } : null;
}
/** Big prints are read from further away, so they need fewer dots and wider margins. */
export function needs(size) {
  const long = size ? Math.max(size.w, size.h) : 0;
  if (long > 1000) return { dpi: 72, margin: 25 };
  if (long > 420) return { dpi: 150, margin: 10 };
  return { dpi: 300, margin: 5 };
}
const short = (t) => { const s = String(t).replace(/\s+/g, ' ').trim(); return '“' + ([...s].length > 28 ? [...s].slice(0, 27).join('') + '…' : s) + '”'; };

/**
 * @param doc     the design (fields, language, pages, layout)
 * @param rects   { [box key]: { l, t, r, b, wide } } measured on the page, in percent of its width and height;
 *                `wide` is true when a word is wider than its box
 * @param size    { w, h } in mm, or null
 * @param aspect  width / height of the page in the editor
 * @param fontOk  (family, text) => false when that font has not loaded
 * Returns { items: [{ level: 'fix' | 'look' | 'unknown', code, text, keys, page }], clear }
 */
export function checkPrint({ doc, rects = {}, photos = {}, size = null, aspect = 0.75, fieldSet = [], fontOk = () => true, latinFonts = [] }) {
  const items = [];
  const add = (level, code, text, box) => items.push({ level, code, text, keys: box ? [box.k] : [], page: box ? pageOf(box) : 0 });
  const need = needs(size), filled = (b) => b.t || String(doc.fields[b.k] || '').trim();

  if (!size) add('unknown', 'size', 'The printed size is not confirmed yet, so margins, photo quality and text size could not be fully checked.');
  else if (Math.abs(aspect / (size.w / size.h) - 1) > 0.03) add('fix', 'shape', `The design is a different shape from the ordered size (${Math.round(size.w)} × ${Math.round(size.h)} mm). Parts would be cut off or stretched.`);

  // Without a size, the margin is judged as a share of the page: 4% is 5 mm on a 125 mm card.
  const mx = size ? (need.margin / size.w) * 100 : 4, my = size ? (need.margin / size.h) * 100 : 4 * aspect;
  const bx = size ? (BLEED_MM / size.w) * 100 : 2, by = size ? (BLEED_MM / size.h) * 100 : 2 * aspect;
  for (const b of doc.layout) {
    if (!filled(b)) continue;
    const r = rects[b.k], isText = !b.t, name = isText ? short(doc.fields[b.k]) : b.t === 'qr' ? 'The location QR code' : b.t === 'image' ? 'A photo' : 'A shape';
    if (r && (isText || b.t === 'qr')) {
      if (r.l < 0 || r.t < 0 || r.r > 100 || r.b > 100) add('fix', 'overflow', `${name} runs off the page.`, b);
      else if (r.l < mx || r.t < my || r.r > 100 - mx || r.b > 100 - my) add('fix', 'margin', `${name} is too close to the edge${size ? `. Keep ${need.margin} mm free` : ''}.`, b);
      if (isText && r.wide) add('fix', 'wide', `${name} is wider than its box. Make the text smaller or the box wider.`, b);
    } else if (r && b.t === 'image') {
      const near = [[r.l, bx], [r.t, by], [100 - r.r, bx], [100 - r.b, by]].some(([gap, bleed]) => gap > -bleed && gap < bleed);
      if (near) add('fix', 'bleed', `A photo stops at the edge. Pull it ${BLEED_MM} mm past the page, or bring it further in, so no white line shows after cutting.`, b);
    }
    if (b.t === 'image') {
      const p = photos[b.asset];
      if (!p) add('fix', 'photo', 'A photo is missing. Upload it again.', b);
      else if (size && p.width) {
        const dpi = Math.floor(p.width / ((b.w / 100) * size.w / IN));
        if (dpi < need.dpi) add(dpi < need.dpi / 2 ? 'fix' : 'look', 'photo_quality', `A photo will print at ${dpi} dots per inch; ${need.dpi} is needed at this size. Use the original photo, or make it smaller.`, b);
      } else if (p.width && p.width < 800) add('look', 'photo_quality', 'A photo is small and may look blurred. Upload the original if you have it.', b);
    }
    if (b.t === 'qr') {
      const mm = size ? (b.w / 100) * size.w : null;
      if (mm != null ? mm < 20 : b.w < 15) add('fix', 'qr', 'The location QR code is too small to scan. Make it at least 20 mm wide.', b);
    }
    if (isText) {
      const text = doc.fields[b.k], nagari = DEVANAGARI.test(text);
      if (text.includes('\uFFFD')) add('fix', 'letters', `${name} has a broken letter. Type that word again.`, b);
      if (nagari && latinFonts.includes(b.font)) add('fix', 'letters', `${name} is in Hindi or Marathi. Choose that language, so its letters join correctly.`, b);
      if (!fontOk(b.font, text)) add('fix', 'font', `The font for ${name} has not loaded. Check your connection and run the check again.`, b);
      if (size) { const pt = ((b.size / 100) * size.w * 72) / IN, least = nagari ? 7 : 6; if (pt < least) add('fix', 'small', `${name} will print at ${pt.toFixed(1)} points. Use at least ${least}.`, b); }
    }
  }
  doc.pages.forEach((_, i) => { if (doc.pages.length > 1 && !doc.layout.some((b) => pageOf(b) === i && filled(b))) items.push({ level: 'look', code: 'empty', text: `Page ${i + 1} is empty.`, keys: [], page: i }); });
  const missing = fieldSet.filter(([k, , , extra]) => !extra && k !== 'message' && !String(doc.fields[k] || '').trim());
  if (missing.length) add('look', 'missing', `Not filled in: ${missing.map(([, label]) => label.toLowerCase()).join(', ')}.`);
  const order = { fix: 0, unknown: 1, look: 2 };
  items.sort((a, b) => order[a.level] - order[b.level]);
  return { items, clear: items.every((i) => i.level === 'look') };
}

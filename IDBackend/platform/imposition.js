// Sheet Studio imposition engine. All sizes are millimetres.
//
// Artwork is never scaled or distorted: every item keeps its exact trim size
// (plus bleed); only position and 90° rotation change. If something does not
// fit, the result says so instead of shrinking it.

export const SHEETS = Object.freeze({
  A4: [210, 297],
  A3: [297, 420],
  SRA3: [320, 450],
  '12x18': [304.8, 457.2],
  '13x19': [330.2, 482.6],
});

export class ImpositionError extends Error {}
const fail = m => { throw new ImpositionError(m); };
const EPS = 1e-6;
const MAX_ITEMS = 20000;

function size(value, label, min = 0, max = 5000) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) fail(label + ' must be ' + min + '–' + max + ' mm.');
  return value;
}

/** Resolve a preset or custom sheet. Orientation: portrait | landscape. */
export function resolveSheet({ preset = 'SRA3', width, height, orientation = 'portrait' } = {}) {
  const [a, b] = preset === 'custom'
    ? [size(width, 'Sheet width', 50), size(height, 'Sheet height', 50)]
    : (SHEETS[preset] ?? fail('Unknown sheet size.'));
  const short = Math.min(a, b), long = Math.max(a, b);
  return orientation === 'landscape' ? { w: long, h: short } : { w: short, h: long };
}

function gridFor(sheet, cellW, cellH, margin, gapX, gapY) {
  const usableW = sheet.w - 2 * margin, usableH = sheet.h - 2 * margin;
  if (cellW > usableW + EPS || cellH > usableH + EPS) return { cols: 0, rows: 0 };
  const cols = Math.floor((usableW + gapX + EPS) / (cellW + gapX));
  const rows = Math.floor((usableH + gapY + EPS) / (cellH + gapY));
  return { cols, rows };
}

/**
 * Best uniform grid for one artwork size. Tries both sheet orientations and
 * (if allowed) rotating the artwork 90°, and keeps the layout that fits the
 * most copies per sheet.
 */
export function autoGrid({ sheet: sheetSpec, item, quantity = 1, margin = 5, gapX = 3, gapY = 3, allowRotate = true, cropMarks = true, markReach = 3 }) {
  const trimW = size(item?.w, 'Artwork width', 1), trimH = size(item?.h, 'Artwork height', 1);
  const bleed = size(item?.bleed ?? 0, 'Bleed', 0, 50);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 1_000_000) fail('Quantity must be a whole number from 1.');
  size(margin, 'Margin', 0, 200); size(gapX, 'Horizontal gap', 0, 200); size(gapY, 'Vertical gap', 0, 200);
  // Crop marks sit outside the trim; they need room in the margin and gaps.
  if (cropMarks && margin + EPS < markReach) fail('Crop marks need at least ' + markReach + ' mm of margin.');

  const candidates = [];
  for (const orientation of sheetSpec?.preset === 'custom' || !sheetSpec?.orientation ? ['portrait', 'landscape'] : [sheetSpec.orientation]) {
    const sheet = resolveSheet({ ...sheetSpec, orientation });
    for (const rotated of allowRotate ? [false, true] : [false]) {
      const w = (rotated ? trimH : trimW) + 2 * bleed, h = (rotated ? trimW : trimH) + 2 * bleed;
      const { cols, rows } = gridFor(sheet, w, h, margin, gapX, gapY);
      if (cols * rows > 0) candidates.push({ orientation, sheet, rotated, cellW: w, cellH: h, cols, rows, perSheet: cols * rows });
    }
  }
  if (!candidates.length) fail('This artwork is larger than the printable area of the sheet at 100% size. Choose a bigger sheet or tile it.');
  // Most per sheet; ties prefer no rotation, then portrait.
  candidates.sort((a, b) => b.perSheet - a.perSheet || a.rotated - b.rotated || (a.orientation === 'portrait' ? -1 : 1));
  const best = candidates[0];
  const { sheet, cols, rows, cellW, cellH } = best;
  const gridW = cols * cellW + (cols - 1) * gapX, gridH = rows * cellH + (rows - 1) * gapY;
  const x0 = (sheet.w - gridW) / 2, y0 = (sheet.h - gridH) / 2;
  const placements = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      placements.push({
        x: x0 + c * (cellW + gapX), y: y0 + r * (cellH + gapY), w: cellW, h: cellH,
        trim: { x: x0 + c * (cellW + gapX) + bleed, y: y0 + r * (cellH + gapY) + bleed, w: cellW - 2 * bleed, h: cellH - 2 * bleed },
        rotated: best.rotated, row: r, col: c,
      });
    }
  }
  const sheets = Math.ceil(quantity / best.perSheet);
  return {
    sheet: { ...sheet, orientation: best.orientation },
    cols, rows, perSheet: best.perSheet, rotated: best.rotated,
    quantity, sheets, spare: sheets * best.perSheet - quantity,
    utilization: utilization(sheet, trimW * trimH, best.perSheet),
    placements,
    bleed,
  };
}

function utilization(sheet, trimArea, count) {
  return +((trimArea * count) / (sheet.w * sheet.h) * 100).toFixed(1);
}

/**
 * Mixed-size arrangement with shelf packing (largest first). Each item has
 * { id, w, h, quantity, bleed? }. Produces as many sheets as needed.
 */
export function packMixed({ sheet: sheetSpec, items, margin = 5, gap = 3, allowRotate = true }) {
  if (!Array.isArray(items) || !items.length || items.length > 200) fail('Add 1 to 200 artworks.');
  const sheet = resolveSheet(sheetSpec);
  const usableW = sheet.w - 2 * margin, usableH = sheet.h - 2 * margin;
  const units = [];
  for (const item of items) {
    if (typeof item?.id !== 'string' || !item.id) fail('Every artwork needs an id.');
    const bleed = size(item.bleed ?? 0, 'Bleed', 0, 50);
    const w = size(item.w, 'Artwork width', 1) + 2 * bleed, h = size(item.h, 'Artwork height', 1) + 2 * bleed;
    if (!Number.isInteger(item.quantity) || item.quantity < 1) fail('Quantity must be a whole number from 1.');
    const fitsUpright = w <= usableW + EPS && h <= usableH + EPS;
    const fitsRotated = allowRotate && h <= usableW + EPS && w <= usableH + EPS;
    if (!fitsUpright && !fitsRotated) fail('Artwork "' + item.id + '" is larger than the sheet at 100% size.');
    for (let i = 0; i < item.quantity; i++) {
      units.push({ id: item.id, w, h, bleed, trimArea: (w - 2 * bleed) * (h - 2 * bleed), fitsUpright, fitsRotated });
      if (units.length > MAX_ITEMS) fail('Too many copies for one arrangement; split the batch.');
    }
  }
  // Lay each unit with its longer side horizontal when that is allowed, then
  // sort tallest first so shelves stay tight.
  for (const u of units) {
    u.rotated = u.fitsRotated && (!u.fitsUpright || u.h > u.w);
    if (u.rotated) [u.w, u.h] = [u.h, u.w];
  }
  units.sort((a, b) => b.h - a.h || b.w - a.w);

  const sheets = [];
  let current = null;
  const newSheet = () => { current = { placements: [], shelves: [], trimArea: 0 }; sheets.push(current); };
  newSheet();
  for (const u of units) {
    let placed = false;
    for (const shelf of current.shelves) {
      if (u.h <= shelf.h + EPS && shelf.used + (shelf.used ? gap : 0) + u.w <= usableW + EPS) {
        const x = margin + shelf.used + (shelf.used ? gap : 0);
        current.placements.push(place(u, x, shelf.y));
        shelf.used = x - margin + u.w;
        placed = true;
        break;
      }
    }
    if (!placed) {
      const top = current.shelves.reduce((y, s) => Math.max(y, s.y + s.h + gap), margin);
      if (top + u.h > margin + usableH + EPS) {
        newSheet();
        current.shelves.push({ y: margin, h: u.h, used: u.w });
        current.placements.push(place(u, margin, margin));
      } else {
        current.shelves.push({ y: top, h: u.h, used: u.w });
        current.placements.push(place(u, margin, top));
      }
    }
    current.trimArea += u.trimArea;
  }
  const area = sheet.w * sheet.h;
  return {
    sheet,
    sheets: sheets.map((s, index) => ({ index, placements: s.placements, utilization: +(s.trimArea / area * 100).toFixed(1) })),
    totalSheets: sheets.length,
    utilization: +(sheets.reduce((n, s) => n + s.trimArea, 0) / (area * sheets.length) * 100).toFixed(1),
  };
}

function place(u, x, y) {
  return { id: u.id, x, y, w: u.w, h: u.h, rotated: u.rotated, trim: { x: x + u.bleed, y: y + u.bleed, w: u.w - 2 * u.bleed, h: u.h - 2 * u.bleed } };
}

/**
 * Back-side positions for duplex printing. Flipping on the long edge mirrors
 * across the axis parallel to the long edge; the short edge likewise.
 */
export function duplexBack(placements, sheet, flip = 'long') {
  if (!['long', 'short'].includes(flip)) fail('Flip must be long or short edge.');
  const landscape = sheet.w >= sheet.h;
  // Turning the sheet over about a vertical axis mirrors x.
  const mirrorX = (flip === 'long') !== landscape;
  return placements.map(p => mirrorX
    ? { ...p, x: sheet.w - p.x - p.w, trim: { ...p.trim, x: sheet.w - p.trim.x - p.trim.w } }
    : { ...p, y: sheet.h - p.y - p.h, rotation180: true, trim: { ...p.trim, y: sheet.h - p.trim.y - p.trim.h } });
}

/** Crop-mark line segments around a trim box (outside the trim, never on it). */
export function cropMarks(trim, { offset = 2, length = 4 } = {}) {
  const { x, y, w, h } = trim;
  const segs = [];
  for (const [cx, dx] of [[x, -1], [x + w, 1]]) {
    for (const [cy, dy] of [[y, -1], [y + h, 1]]) {
      segs.push([cx + dx * offset, cy, cx + dx * (offset + length), cy]);
      segs.push([cx, cy + dy * offset, cx, cy + dy * (offset + length)]);
    }
  }
  return segs;
}

/** Sequential numbers for numbered labels/tickets. */
export function sequence({ start = 1, count, pad = 0, prefix = '', suffix = '' }) {
  if (!Number.isSafeInteger(start) || !Number.isInteger(count) || count < 1 || count > MAX_ITEMS) fail('Numbering range is invalid.');
  if (!Number.isInteger(pad) || pad < 0 || pad > 12) fail('Padding is invalid.');
  const clean = v => String(v).replace(/[^\w\- /#.]/g, '').slice(0, 20);
  return Array.from({ length: count }, (_, i) => clean(prefix) + String(start + i).padStart(pad, '0') + clean(suffix));
}

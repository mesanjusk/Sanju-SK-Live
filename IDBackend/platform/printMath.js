// Physical-size and resolution maths for print output.
//
// Honest by design: DPI metadata never adds detail. Effective resolution is
// what the source pixels give at the printed size; resampling only changes the
// pixel count. RGB raster output is never described as CMYK or PDF/X.

export const MM_PER_IN = 25.4;
export const STANDARD_DPI = Object.freeze([72, 100, 150, 300, 600, 864]);
const PER_INCH = { in: 1, mm: MM_PER_IN, cm: 2.54 };

// Server rendering budget on the free 512 MB instance: one RGBA frame of this
// many pixels is ~240 MB. Larger jobs must be tiled or sent to the local agent.
export const SERVER_PIXEL_LIMIT = 60_000_000;
export const BROWSER_PIXEL_LIMIT = 32_000_000;

export class PrintInputError extends Error {}
const fail = m => { throw new PrintInputError(m); };
const positive = (v, label, max = 1e6) => {
  if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0 || v > max) fail(label + ' must be a positive number.');
  return v;
};

export function toInches(value, unit) {
  if (!Object.hasOwn(PER_INCH, unit)) fail('Unit must be in, mm or cm.');
  return value / PER_INCH[unit];
}

export function convert(value, from, to) {
  if (!Object.hasOwn(PER_INCH, to)) fail('Unit must be in, mm or cm.');
  return toInches(value, from) * PER_INCH[to];
}

export function validDpi(dpi) {
  if (!Number.isInteger(dpi) || dpi < 36 || dpi > 1200) fail('DPI must be a whole number from 36 to 1200.');
  return dpi;
}

/** Output pixel size for a physical size, including bleed on every side. */
export function outputPixels({ width, height, unit, bleed = 0, dpi }) {
  positive(width, 'Width'); positive(height, 'Height');
  if (typeof bleed !== 'number' || bleed < 0) fail('Bleed cannot be negative.');
  validDpi(dpi);
  const w = toInches(width + 2 * bleed, unit), h = toInches(height + 2 * bleed, unit);
  const px = Math.round(w * dpi), py = Math.round(h * dpi);
  return { px, py, megapixels: +(px * py / 1e6).toFixed(2), inches: { width: w, height: h } };
}

/**
 * Effective resolution of a source image placed into a physical box.
 * mode 'fill' crops to cover the box; 'fit' letterboxes inside it.
 */
export function effectiveDpi({ sourcePx, sourcePy, boxWidthIn, boxHeightIn, mode = 'fill' }) {
  positive(sourcePx, 'Image width'); positive(sourcePy, 'Image height');
  positive(boxWidthIn, 'Box width'); positive(boxHeightIn, 'Box height');
  const sx = sourcePx / boxWidthIn, sy = sourcePy / boxHeightIn;
  // 'fill' scales up until both sides cover the box (the tighter axis limits
  // detail); 'fit' scales until one side touches, keeping more pixels per inch.
  return Math.floor(mode === 'fit' ? Math.max(sx, sy) : Math.min(sx, sy));
}

/**
 * Resolution check for a placed image. Thresholds follow common print-shop
 * practice: 300 for close-viewed print, lower for large-format viewed at a
 * distance (the caller passes `minimum` for banners/hoardings).
 */
export function resolutionCheck({ effective, target, minimum = Math.min(150, target) }) {
  if (effective >= target) return { status: 'ok', effective, message: 'Source resolution meets the ' + target + ' DPI target.' };
  if (effective >= minimum) {
    return { status: 'warning', effective, message: 'Source gives about ' + effective + ' DPI at this size. Export at ' + target + ' DPI will resample; it will not add detail.' };
  }
  return {
    status: 'low', effective,
    message: 'Source gives only about ' + effective + ' DPI at this size. Expect visible softness. Use a larger original, reduce the print size, or try optional upscaling and proof it first.',
  };
}

/** Choose how to render an export of this size without exhausting memory. */
export function renderStrategy({ px, py }) {
  const pixels = px * py;
  if (pixels <= BROWSER_PIXEL_LIMIT) return { where: 'browser', tiles: 1, note: 'Rendered in the browser.' };
  if (pixels <= SERVER_PIXEL_LIMIT) return { where: 'server', tiles: 1, note: 'Rendered on the server.' };
  const side = 6000;
  const tiles = Math.ceil(px / side) * Math.ceil(py / side);
  return {
    where: 'tiled',
    tiles,
    tileSize: side,
    note: 'Too large for one frame on the current server. Export as ' + tiles + ' tiles, as a vector PDF, or with the local print agent.',
  };
}

/** What each export format really is, so the UI never over-promises. */
export const EXPORT_FORMATS = Object.freeze({
  png: { label: 'PNG', colour: 'RGB', transparent: false, vector: false },
  'png-transparent': { label: 'Transparent PNG', colour: 'RGB', transparent: true, vector: false },
  jpg: { label: 'JPG', colour: 'RGB', transparent: false, vector: false },
  svg: { label: 'SVG', colour: 'RGB', transparent: true, vector: true },
  pdf: { label: 'PDF (RGB)', colour: 'RGB', transparent: false, vector: true, note: 'Text and shapes stay vector where possible; photos are embedded at their source resolution.' },
  'pdf-cmyk': {
    label: 'CMYK PDF',
    colour: 'CMYK',
    available: false,
    note: 'Needs an ICC-managed conversion (printer profile) that is not installed on this server. Not offered until a profile and converter are configured.',
  },
  'pdf-x': {
    label: 'PDF/X',
    available: false,
    note: 'Requires CMYK conversion, embedded fonts and preflight validation; not available in this build.',
  },
});

const MM_PER_INCH = 25.4;
const TARGET_DPI = 300;
// Ignore sub-quarter-mm aspect differences caused by rounding when warning about inset art.
const EDGE_TOLERANCE_MM = 0.25;

// A versioned image delivery without transformation segments gives us the
// stored raster's delivered pixels. It cannot prove how the file was created.
const versionedRaster = /^https:\/\/res\.cloudinary\.com\/[\w-]+\/image\/upload\/v[0-9]+\/[\w./%~-]+\.(?:jpe?g|png|webp|avif)$/i;

export function inspectPrintBackground({ widthMm, heightMm, url, widthPx, heightPx }) {
  if (![widthMm, heightMm].every(n => Number.isFinite(n) && n > 0))
    return { kind: 'blocked', detail: 'Invalid physical page dimensions.' };
  if (!url) return { kind: 'none', detail: 'No raster background to measure.' };
  if (![widthPx, heightPx].every(n => Number.isSafeInteger(n) && n > 0))
    return { kind: 'blocked', detail: 'Background could not be loaded or has invalid dimensions.' };

  // Match SVG preserveAspectRatio="xMidYMid meet". Raster pixels occupy the
  // rendered footprint, not the entire trim box when the aspect ratios differ.
  const mmPerPixel = Math.min(widthMm / widthPx, heightMm / heightPx);
  const sideInsetMm = (widthMm - widthPx * mmPerPixel) / 2;
  const endInsetMm = (heightMm - heightPx * mmPerPixel) / 2;
  const inset = Math.max(sideInsetMm, endInsetMm) >= EDGE_TOLERANCE_MM;
  const dpi = versionedRaster.test(url) && !url.includes('..')
    ? Math.floor(MM_PER_INCH / mmPerPixel) : null;
  const footprint = inset
    ? ' Background does not fill the trim box; check visible margins.'
    : '';
  if (dpi === null) return {
    kind: 'warning', dpi, inset, detail:
      `${widthPx} × ${heightPx} delivered px. Source DPI unverified (non-versioned, transformed or unsupported format).${footprint}`,
  };
  const resolution = dpi < TARGET_DPI ? ` Below the ${TARGET_DPI} DPI reference target.` : '';
  return {
    kind: dpi < TARGET_DPI || inset ? 'warning' : 'measured', dpi, inset,
    detail: `${widthPx} × ${heightPx} source px · ${dpi} effective DPI.${resolution}${footprint}`,
  };
}

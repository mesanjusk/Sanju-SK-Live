// Fonts offered in SK Design Studio. All are open-licence (SIL OFL / Apache)
// Google Fonts families, so they may be embedded in print files.
// Devanagari families cover Hindi and Marathi with correct conjunct shaping.

export const FONTS = Object.freeze([
  { family: 'Noto Sans', script: 'latin', weights: [400, 700] },
  { family: 'Noto Serif', script: 'latin', weights: [400, 700] },
  { family: 'Poppins', script: 'latin', weights: [400, 700] },
  { family: 'Montserrat', script: 'latin', weights: [400, 700] },
  { family: 'Playfair Display', script: 'latin', weights: [400, 700] },
  { family: 'Cormorant Garamond', script: 'latin', weights: [400, 700] },
  { family: 'Great Vibes', script: 'latin', weights: [400] },
  { family: 'Dancing Script', script: 'latin', weights: [400, 700] },
  { family: 'Cinzel', script: 'latin', weights: [400, 700] },
  { family: 'Noto Sans Devanagari', script: 'devanagari', weights: [400, 700] },
  { family: 'Noto Serif Devanagari', script: 'devanagari', weights: [400, 700] },
  { family: 'Mukta', script: 'devanagari', weights: [400, 700] },
  { family: 'Hind', script: 'devanagari', weights: [400, 700] },
  { family: 'Martel', script: 'devanagari', weights: [400, 700] },
  { family: 'Yatra One', script: 'devanagari', weights: [400] },
  { family: 'Kalam', script: 'devanagari', weights: [400, 700] },
  { family: 'Tiro Devanagari Marathi', script: 'devanagari', weights: [400] },
  { family: 'Tiro Devanagari Hindi', script: 'devanagari', weights: [400] },
]);

const FAMILY = /^[A-Za-z0-9 _-]{1,60}$/;
export const fontNames = FONTS.map(f => f.family);

/** Google Fonts CSS2 URL for the given families (unknown names are ignored). */
export function googleFontsHref(families) {
  const known = [...new Set(families)].map(name => FONTS.find(f => f.family === name)).filter(Boolean);
  if (!known.length) return null;
  const params = known.map(f => 'family=' + encodeURIComponent(f.family).replace(/%20/g, '+') +
    (f.weights.length > 1 ? ':wght@' + f.weights.join(';') : ''));
  return 'https://fonts.googleapis.com/css2?' + params.join('&') + '&display=swap';
}

/** Suggested default font for a piece of text. */
export function fontForText(text, current) {
  const devanagari = /[ऀ-ॿ]/.test(text ?? '');
  const font = FONTS.find(f => f.family === current);
  if (devanagari && font?.script !== 'devanagari') return 'Noto Sans Devanagari';
  return current;
}

/**
 * Load font families in the browser (stylesheet + document.fonts), so the
 * canvas never measures text with a fallback font. Resolves even if offline.
 */
export async function loadFonts(families, doc = globalThis.document) {
  if (!doc) return;
  const names = [...new Set(families)].filter(name => FAMILY.test(name) && FONTS.some(f => f.family === name));
  if (!names.length) return;
  const href = googleFontsHref(names);
  const id = 'sk-studio-fonts-' + names.slice().sort().join('|').replace(/[^A-Za-z0-9]/g, '');
  if (href && !doc.getElementById(id)) {
    const link = doc.createElement('link');
    link.id = id;
    link.rel = 'stylesheet';
    link.href = href;
    doc.head.appendChild(link);
    await new Promise(resolve => { link.onload = resolve; link.onerror = resolve; setTimeout(resolve, 4000); });
  }
  if (doc.fonts?.load) {
    const sample = 'Aa अ';
    await Promise.all(names.flatMap(name => ['400', '700'].map(weight =>
      doc.fonts.load(weight + ' 24px "' + name + '"', sample).catch(() => null))));
  }
}

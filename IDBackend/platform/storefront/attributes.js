// The words customers filter the shop by (wedding style, tradition, language…).
//
// Values come from two places only: what MIS already says about an item, and
// what staff tag in Admin → Catalogue. Nothing here is guessed from a photo or
// invented, so a filter only appears once real products carry the value.

export const ATTRIBUTES = Object.freeze([
  { key: 'style', label: 'Wedding style', type: 'list', filter: true, suggest: ['Traditional', 'Royal', 'Floral', 'Modern', 'Minimal', 'Rajwadi', 'Peacock', 'Ganesha', 'Photo card', 'Box invitation', 'Scroll'] },
  { key: 'tradition', label: 'Religion or tradition', type: 'list', filter: true, suggest: ['Hindu', 'Marathi', 'Muslim', 'Christian', 'Sikh', 'Jain', 'Buddhist', 'Sindhi', 'Punjabi', 'Any'] },
  { key: 'language', label: 'Language', type: 'list', filter: true, suggest: ['Hindi', 'Marathi', 'English', 'Gujarati', 'Punjabi', 'Urdu', 'Sindhi'] },
  { key: 'colour', label: 'Colour', type: 'list', filter: true, suggest: ['Red', 'Maroon', 'Gold', 'Ivory', 'Cream', 'Pink', 'Green', 'Blue', 'Purple', 'Orange', 'Brown', 'White', 'Black', 'Multicolour'] },
  { key: 'material', label: 'Material', type: 'list', filter: true, suggest: ['Paper', 'Board', 'Metallic paper', 'Velvet', 'Acrylic', 'Wood', 'Cloth'] },
  { key: 'paper', label: 'Paper quality', type: 'list', filter: true, suggest: ['Standard', 'Premium', 'Handmade', 'Textured', 'Shimmer'] },
  { key: 'cardSize', label: 'Card size', type: 'list', filter: true, suggest: [] },
  { key: 'orientation', label: 'Orientation', type: 'list', filter: true, suggest: ['Portrait', 'Landscape', 'Square'] },
  { key: 'laserCut', label: 'Laser cut', type: 'flag', filter: true },
  { key: 'acrylic', label: 'Acrylic', type: 'flag', filter: true },
  { key: 'foiling', label: 'Foiling', type: 'flag', filter: true },
  { key: 'inserts', label: 'Number of inserts', type: 'number', filter: true, max: 20 },
  { key: 'envelope', label: 'Envelope', type: 'list', filter: true, suggest: ['Matching envelope', 'Plain envelope', 'Printed envelope', 'No envelope', 'Box'] },
  { key: 'tier', label: 'Range', type: 'list', filter: true, suggest: ['Budget', 'Premium'] },
  { key: 'gsm', label: 'Paper weight (GSM)', type: 'number', filter: false, max: 2000 },
  { key: 'finish', label: 'Finish', type: 'list', filter: false, suggest: ['Matt', 'Gloss', 'Metallic', 'Textured'] },
  { key: 'printing', label: 'Printing method', type: 'list', filter: false, suggest: ['Screen printing', 'Offset', 'Digital', 'Foil stamping'] },
  { key: 'productionDays', label: 'Ready in (working days)', type: 'number', filter: true, max: 120 },
]);
const BY_KEY = new Map(ATTRIBUTES.map((a) => [a.key, a]));
export const FILTER_KEYS = Object.freeze(ATTRIBUTES.filter((a) => a.filter).map((a) => a.key));

export const cleanText = (value, max = 200) => String(value ?? '')
  .replace(/[\u0000-\u0008\u000b-\u001f\u007f\u2028\u2029]/g, ' ').replace(/[ \t]+/g, ' ').trim().slice(0, max);
export const slugify = (value) => String(value ?? '').normalize('NFKD').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
const spelling = (def, value) => def.suggest?.find((s) => s.toLowerCase() === value.toLowerCase()) ?? value;

/** Staff input to stored attributes. Unknown keys are dropped; empty values clear the attribute. */
export function cleanAttributes(input) {
  const out = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
  for (const [key, raw] of Object.entries(input)) {
    const def = BY_KEY.get(key);
    if (!def) continue;
    if (def.type === 'flag') {
      if (raw === true || raw === false) out[key] = raw;
    } else if (def.type === 'number') {
      const n = Number(raw);
      if (raw !== '' && raw !== null && Number.isInteger(n) && n >= 0 && n <= def.max) out[key] = n;
    } else {
      const seen = new Map();
      for (const v of (Array.isArray(raw) ? raw : String(raw ?? '').split(',')).slice(0, 20)) {
        const value = spelling(def, cleanText(v, 40));
        if (value && !seen.has(value.toLowerCase())) seen.set(value.toLowerCase(), value);
      }
      if (seen.size) out[key] = [...seen.values()].slice(0, 8);
    }
  }
  return out;
}

/** Only what MIS states in words about the item. */
export function attributesFromMis(product) {
  const d = product.details || {};
  const words = [product.title, d.material, d.customizationDetails, d.description].filter(Boolean).join(' ');
  const out = {};
  if (/\blaser[\s-]*cut/i.test(words)) out.laserCut = true;
  if (/\bacrylic\b/i.test(words)) out.acrylic = true;
  if (/\bfoil(ing|ed)?\b/i.test(words)) out.foiling = true;
  const gsm = /(\d{2,4})\s*gsm\b/i.exec(String(d.material || ''));
  if (gsm) out.gsm = Number(gsm[1]);
  if (d.material) out.material = [cleanText(d.material, 40)];
  if (d.size) out.cardSize = [cleanText(d.size, 40)];
  return out;
}

export const attributeLabel = (key) => BY_KEY.get(key)?.label ?? key;
export const attributeType = (key) => BY_KEY.get(key)?.type ?? 'list';

/** Rows for a specification table: [{ label, value }]. */
export function describeAttributes(attributes) {
  return ATTRIBUTES.filter((a) => attributes[a.key] !== undefined && attributes[a.key] !== false).map((a) => ({
    key: a.key, label: a.label,
    value: a.type === 'flag' ? 'Yes' : a.type === 'number' ? String(attributes[a.key]) : attributes[a.key].join(', '),
  }));
}

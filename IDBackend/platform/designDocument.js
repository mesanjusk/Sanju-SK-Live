// SK Design Studio document format (schema version 1).
//
// A design is structured, editable JSON: pages of layers. Images are always
// referenced by media asset UUID, never by arbitrary URL, so every exported
// file can be traced to the media library and private assets stay private.
//
// Customers never send a full document. They send `edits` keyed by layer id,
// and `applyCustomerEdits` applies only what the template explicitly allows.

import { createHash } from 'node:crypto';

export class DesignInputError extends Error {}
const fail = message => { throw new DesignInputError(message); };

export const UNITS = Object.freeze({ mm: 25.4, cm: 2.54, in: 1 }); // units per inch
export const LIMITS = Object.freeze({ pages: 48, layersPerPage: 250, depth: 4, text: 5000, size: 10000 });
const LAYER_TYPES = new Set(['text', 'image', 'shape', 'svg', 'group']);
const SHAPES = new Set(['rect', 'ellipse', 'line', 'triangle']);
const ALIGN = new Set(['left', 'center', 'right', 'justify']);
const CUSTOMER_FIELDS = new Set(['text', 'fontFamily', 'fontSize', 'fill', 'fontWeight', 'fontStyle', 'underline', 'image']);
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const COLOR = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i;
const FONT = /^[A-Za-z0-9 _-]{1,60}$/;
// Control characters other than newline and tab are rejected in text.
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f]/;

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v) &&
  [Object.prototype, null].includes(Object.getPrototypeOf(v));
const num = (v, min, max, label) => {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) fail(label + ' is out of range.');
  return v;
};
const optNum = (v, min, max, label, fallback) => (v === undefined ? fallback : num(v, min, max, label));
const bool = (v, label, fallback = false) => {
  if (v === undefined) return fallback;
  if (typeof v !== 'boolean') fail(label + ' must be true or false.');
  return v;
};
const color = (v, label, fallback) => {
  if (v === undefined) return fallback;
  if (typeof v !== 'string' || !COLOR.test(v)) fail(label + ' must be a hex colour.');
  return v.toLowerCase();
};
const font = (v, fallback) => {
  if (v === undefined) return fallback;
  if (typeof v !== 'string' || !FONT.test(v)) fail('Font name is invalid.');
  return v;
};
const text = (v, max, label) => {
  if (typeof v !== 'string' || v.length > max || CONTROL.test(v)) fail(label + ' is invalid.');
  return v.normalize('NFC');
};
const uuid = (v, label) => {
  if (typeof v !== 'string' || !UUID.test(v)) fail(label + ' must be a media asset UUID.');
  return v;
};
const onlyKeys = (v, keys, label) => {
  if (!isObject(v)) fail(label + ' must be an object.');
  const extra = Object.keys(v).filter(k => !keys.includes(k));
  if (extra.length) fail(label + ' has unsupported fields: ' + extra.slice(0, 3).join(', '));
};

function customerPolicy(raw) {
  if (raw === undefined) return undefined;
  onlyKeys(raw, ['editable', 'fields', 'fonts', 'colors', 'fontSize', 'maxLength', 'required', 'label'], 'Customer permissions');
  if (raw.editable !== true) return undefined;
  if (!Array.isArray(raw.fields) || !raw.fields.length || raw.fields.some(f => !CUSTOMER_FIELDS.has(f))) {
    fail('Choose which properties customers may edit.');
  }
  const list = (v, check, max, label) => {
    if (v === undefined) return undefined;
    if (!Array.isArray(v) || v.length > max) fail(label + ' list is invalid.');
    return [...new Set(v.map(check))];
  };
  const out = {
    editable: true,
    fields: [...new Set(raw.fields)],
    label: raw.label === undefined ? undefined : text(raw.label, 80, 'Field label'),
    fonts: list(raw.fonts, f => font(f), 30, 'Font'),
    colors: list(raw.colors, c => color(c, 'Colour'), 30, 'Colour'),
    maxLength: raw.maxLength === undefined ? undefined : num(raw.maxLength, 1, LIMITS.text, 'Maximum length'),
    required: bool(raw.required, 'Required'),
  };
  if (raw.fontSize !== undefined) {
    onlyKeys(raw.fontSize, ['min', 'max'], 'Font size range');
    const min = num(raw.fontSize.min, 1, 2000, 'Minimum font size');
    const max = num(raw.fontSize.max, min, 2000, 'Maximum font size');
    out.fontSize = { min, max };
  }
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined));
}

const COMMON = ['id', 'type', 'name', 'x', 'y', 'w', 'h', 'rotation', 'opacity', 'locked', 'visible', 'customer', 'flipX', 'flipY'];
const BY_TYPE = {
  text: ['text', 'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'underline', 'fill', 'align', 'lineHeight', 'charSpacing', 'script', 'stroke', 'strokeWidth'],
  image: ['assetUuid', 'crop', 'fit'],
  svg: ['assetUuid', 'fill'],
  shape: ['shape', 'fill', 'stroke', 'strokeWidth', 'radius'],
  group: ['children'],
};

function normalizeLayer(raw, ctx, depth) {
  if (!isObject(raw) || !LAYER_TYPES.has(raw.type)) fail('Layer type is invalid.');
  onlyKeys(raw, [...COMMON, ...BY_TYPE[raw.type]], 'Layer');
  if (typeof raw.id !== 'string' || !ID.test(raw.id) || ctx.ids.has(raw.id)) fail('Layer ids must be unique.');
  ctx.ids.add(raw.id);
  if (++ctx.count > LIMITS.layersPerPage * LIMITS.pages) fail('Too many layers.');
  const S = LIMITS.size * 4;
  const layer = {
    id: raw.id,
    type: raw.type,
    ...(raw.name === undefined ? {} : { name: text(raw.name, 80, 'Layer name') }),
    x: num(raw.x, -S, S, 'X'),
    y: num(raw.y, -S, S, 'Y'),
    w: num(raw.w, 0, S, 'Width'),
    h: num(raw.h, 0, S, 'Height'),
    rotation: optNum(raw.rotation, -360, 360, 'Rotation', 0),
    opacity: optNum(raw.opacity, 0, 1, 'Opacity', 1),
    locked: bool(raw.locked, 'Locked'),
    visible: bool(raw.visible, 'Visible', true),
    flipX: bool(raw.flipX, 'Flip'),
    flipY: bool(raw.flipY, 'Flip'),
  };
  const policy = customerPolicy(raw.customer);
  if (policy) {
    const allowed = { text: ['text', 'fontFamily', 'fontSize', 'fill', 'fontWeight', 'fontStyle', 'underline'], image: ['image'], svg: ['fill'] }[raw.type] ?? [];
    if (policy.fields.some(f => !allowed.includes(f))) fail('Customers cannot edit those properties on a ' + raw.type + ' layer.');
    layer.customer = policy;
  }
  switch (raw.type) {
    case 'text':
      Object.assign(layer, {
        text: text(raw.text ?? '', LIMITS.text, 'Text'),
        fontFamily: font(raw.fontFamily, 'Noto Sans'),
        fontSize: num(raw.fontSize ?? 12, 1, 2000, 'Font size'),
        fontWeight: raw.fontWeight === 'bold' ? 'bold' : 'normal',
        fontStyle: raw.fontStyle === 'italic' ? 'italic' : 'normal',
        underline: bool(raw.underline, 'Underline'),
        fill: color(raw.fill, 'Text colour', '#000000'),
        align: ALIGN.has(raw.align) ? raw.align : 'left',
        lineHeight: optNum(raw.lineHeight, 0.5, 4, 'Line height', 1.2),
        charSpacing: optNum(raw.charSpacing, -500, 2000, 'Letter spacing', 0),
        // Script tells the renderer which shaping/font fallback to use.
        script: ['latin', 'devanagari'].includes(raw.script) ? raw.script : detectScript(raw.text ?? ''),
        ...(raw.stroke === undefined ? {} : { stroke: color(raw.stroke, 'Outline colour'), strokeWidth: optNum(raw.strokeWidth, 0, 100, 'Outline width', 0) }),
      });
      break;
    case 'image': {
      layer.assetUuid = uuid(raw.assetUuid, 'Image');
      ctx.assets.add(layer.assetUuid);
      layer.fit = ['fill', 'fit', 'stretch'].includes(raw.fit) ? raw.fit : 'fill';
      if (raw.crop !== undefined) {
        onlyKeys(raw.crop, ['x', 'y', 'w', 'h'], 'Crop');
        layer.crop = { x: num(raw.crop.x, 0, 1, 'Crop'), y: num(raw.crop.y, 0, 1, 'Crop'), w: num(raw.crop.w, 0.001, 1, 'Crop'), h: num(raw.crop.h, 0.001, 1, 'Crop') };
        if (layer.crop.x + layer.crop.w > 1.000001 || layer.crop.y + layer.crop.h > 1.000001) fail('Crop is outside the image.');
      }
      break;
    }
    case 'svg':
      layer.assetUuid = uuid(raw.assetUuid, 'SVG element');
      ctx.assets.add(layer.assetUuid);
      if (raw.fill !== undefined) layer.fill = color(raw.fill, 'Fill');
      break;
    case 'shape':
      if (!SHAPES.has(raw.shape)) fail('Shape is invalid.');
      Object.assign(layer, {
        shape: raw.shape,
        fill: color(raw.fill, 'Fill', '#000000'),
        stroke: color(raw.stroke, 'Stroke', '#00000000'),
        strokeWidth: optNum(raw.strokeWidth, 0, 1000, 'Stroke width', 0),
        radius: optNum(raw.radius, 0, LIMITS.size, 'Corner radius', 0),
      });
      break;
    case 'group':
      if (depth >= LIMITS.depth) fail('Groups are nested too deeply.');
      if (!Array.isArray(raw.children) || raw.children.length > LIMITS.layersPerPage) fail('Group children are invalid.');
      layer.children = raw.children.map(child => normalizeLayer(child, ctx, depth + 1));
      break;
  }
  return layer;
}

export function detectScript(value) {
  return /[ऀ-ॿ]/.test(value) ? 'devanagari' : 'latin';
}

/** Validate and canonicalise a full design document (staff/admin editor). */
export function normalizeDesign(raw) {
  onlyKeys(raw, ['schemaVersion', 'unit', 'width', 'height', 'dpi', 'bleed', 'safeMargin', 'pages', 'fonts'], 'Design');
  if (raw.schemaVersion !== undefined && raw.schemaVersion !== 1) fail('Unsupported design version.');
  if (!Object.hasOwn(UNITS, raw.unit)) fail('Choose mm, cm or in.');
  const width = num(raw.width, 1, LIMITS.size, 'Width');
  const height = num(raw.height, 1, LIMITS.size, 'Height');
  if (!Array.isArray(raw.pages) || raw.pages.length < 1 || raw.pages.length > LIMITS.pages) fail('A design needs 1 to ' + LIMITS.pages + ' pages.');
  const ctx = { ids: new Set(), assets: new Set(), count: 0 };
  const pageIds = new Set();
  const pages = raw.pages.map((page, index) => {
    onlyKeys(page, ['id', 'name', 'side', 'background', 'layers'], 'Page');
    if (typeof page.id !== 'string' || !ID.test(page.id) || pageIds.has(page.id)) fail('Page ids must be unique.');
    pageIds.add(page.id);
    if (!Array.isArray(page.layers) || page.layers.length > LIMITS.layersPerPage) fail('Page ' + (index + 1) + ' has too many layers.');
    const background = { color: '#ffffff' };
    if (page.background !== undefined) {
      onlyKeys(page.background, ['color', 'assetUuid', 'locked'], 'Background');
      background.color = color(page.background.color, 'Background colour', '#ffffff');
      if (page.background.assetUuid !== undefined) {
        background.assetUuid = uuid(page.background.assetUuid, 'Background');
        ctx.assets.add(background.assetUuid);
      }
      background.locked = bool(page.background.locked, 'Background lock', true);
    }
    return {
      id: page.id,
      name: page.name === undefined ? 'Page ' + (index + 1) : text(page.name, 60, 'Page name'),
      side: ['front', 'back'].includes(page.side) ? page.side : (index % 2 ? 'back' : 'front'),
      background,
      layers: page.layers.map(l => normalizeLayer(l, ctx, 0)),
    };
  });
  const fonts = raw.fonts === undefined ? [] : (Array.isArray(raw.fonts) && raw.fonts.length <= 40 ? [...new Set(raw.fonts.map(f => font(f)))] : fail('Font list is invalid.'));
  return {
    schemaVersion: 1,
    unit: raw.unit,
    width,
    height,
    dpi: optNum(raw.dpi, 72, 1200, 'DPI', 300),
    bleed: optNum(raw.bleed, 0, Math.min(width, height) / 4, 'Bleed', 0),
    safeMargin: optNum(raw.safeMargin, 0, Math.min(width, height) / 4, 'Safe margin', 0),
    fonts,
    pages,
  };
}

function walk(layers, fn) {
  for (const layer of layers) {
    fn(layer);
    if (layer.type === 'group') walk(layer.children, fn);
  }
}

/** Every media asset UUID a design depends on (for usage and delete checks). */
export function designAssetUuids(design) {
  const out = new Set();
  for (const page of design.pages) {
    if (page.background.assetUuid) out.add(page.background.assetUuid);
    walk(page.layers, l => { if (l.assetUuid) out.add(l.assetUuid); });
  }
  return [...out].sort();
}

/** The fields a customer may fill, for the personalisation form. */
export function customerFields(design) {
  const out = [];
  for (const page of design.pages) {
    walk(page.layers, l => {
      if (l.customer?.editable) out.push({ pageId: page.id, layerId: l.id, type: l.type, ...structuredClone(l.customer), ...(l.type === 'text' ? { value: l.text } : {}) });
    });
  }
  return out;
}

/**
 * Apply customer edits to a template design. Everything not explicitly
 * permitted is rejected, so locked artwork, backgrounds, dimensions and
 * print settings cannot change.
 *   edits: { [layerId]: { text?, fontFamily?, fontSize?, fill?, fontWeight?, fontStyle?, underline?, image? } }
 *   ownedAssets: asset UUIDs this customer uploaded (for photo replacement).
 */
export function applyCustomerEdits(template, edits, { ownedAssets = [] } = {}) {
  if (!isObject(edits) || Object.keys(edits).length > 500) fail('Edits are invalid.');
  const design = structuredClone(template);
  const layers = new Map();
  for (const page of design.pages) walk(page.layers, l => layers.set(l.id, l));
  const owned = new Set(ownedAssets);
  for (const [id, change] of Object.entries(edits)) {
    const layer = layers.get(id);
    const policy = layer?.customer;
    if (!policy?.editable) fail('That part of the design cannot be changed.');
    if (!isObject(change)) fail('Edit is invalid.');
    for (const [field, value] of Object.entries(change)) {
      if (!policy.fields.includes(field)) fail('You cannot change ' + field + ' here.');
      switch (field) {
        case 'text': {
          const max = Math.min(policy.maxLength ?? LIMITS.text, LIMITS.text);
          layer.text = text(value, max, policy.label ?? 'Text');
          layer.script = detectScript(layer.text);
          break;
        }
        case 'fontFamily':
          if (!policy.fonts?.includes(value)) fail('Choose one of the offered fonts.');
          layer.fontFamily = value;
          break;
        case 'fontSize': {
          const range = policy.fontSize ?? { min: layer.fontSize, max: layer.fontSize };
          layer.fontSize = num(value, range.min, range.max, 'Text size');
          break;
        }
        case 'fill': {
          const c = color(value, 'Colour');
          if (!policy.colors?.includes(c)) fail('Choose one of the offered colours.');
          layer.fill = c;
          break;
        }
        case 'fontWeight':
          if (!['normal', 'bold'].includes(value)) fail('Text weight is invalid.');
          layer.fontWeight = value;
          break;
        case 'fontStyle':
          if (!['normal', 'italic'].includes(value)) fail('Text style is invalid.');
          layer.fontStyle = value;
          break;
        case 'underline':
          layer.underline = bool(value, 'Underline');
          break;
        case 'image':
          if (!owned.has(uuid(value, 'Photo'))) fail('Upload the photo before using it.');
          layer.assetUuid = value;
          break;
        default:
          fail('Unsupported edit.');
      }
    }
  }
  for (const layer of layers.values()) {
    if (layer.customer?.required && layer.type === 'text' && !layer.text.trim()) fail('Fill in ' + (layer.customer.label ?? 'all required fields') + '.');
  }
  return design;
}

const canonical = value => JSON.stringify(value, (_k, v) => (isObject(v)
  ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]]))
  : v));

/** Stable content hash; identical designs hash identically. */
export function designHash(design) {
  return createHash('sha256').update('sk-design:v1\n').update(canonical(design)).digest('hex');
}

/** Physical size of the trimmed page in inches. */
export function designSizeInches(design) {
  const per = UNITS[design.unit];
  return { width: design.width / per, height: design.height / per, bleed: design.bleed / per };
}

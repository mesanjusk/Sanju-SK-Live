// SK Design Studio canvas controller. Owns the Fabric canvas, the design
// document, page switching, undo/redo, snapping and exports. React panels
// read its state and call its actions; it calls `onChange` after each change.
//
// The canvas shows one page at a time. The document (`this.doc`) is the source
// of truth for every other page; the current page's layers are read back from
// the canvas by `syncPage()` before each history step, save or page switch.

import { ActiveSelection, Canvas, FabricImage, Point, Rect, cache } from 'fabric';
import {
  PX_PER_IN, cleanCustomerPolicy, createHistory, defaultCustomerPolicy, fromPx, imageSpec, layerToSpec,
  newId, newPage, pageGeometry, shapeSpec, snapCentre, specToLayer, textSpec, toPx,
} from './studioModel.mjs';
import {
  applyLock, imageResolutionReport, layerObjects, normalizeTextScale, objectFromSpec, previewUrl,
  specFromObject, useFullResolution,
} from './fabricBridge.js';
import { FONTS, fontForText, loadFonts } from './fonts.mjs';
import { pngWithDpi, rasterPdf } from '../components/print/artworkExport.mjs';

const PAD = 48;
export const BROWSER_PIXEL_LIMIT = 32_000_000;
const MAX_SIDE = 16384;

function walkLayers(layers, fn) {
  for (const layer of layers) {
    fn(layer);
    if (layer.type === 'group') walkLayers(layer.children, fn);
  }
}

/** Every asset UUID a document uses (backgrounds and layers). */
export function documentAssetUuids(doc) {
  const out = new Set();
  for (const page of doc.pages) {
    if (page.background?.assetUuid) out.add(page.background.assetUuid);
    walkLayers(page.layers, l => { if (l.assetUuid) out.add(l.assetUuid); });
  }
  return [...out];
}

export function documentFonts(doc) {
  const out = new Set();
  for (const page of doc.pages) walkLayers(page.layers, l => { if (l.type === 'text' && l.fontFamily) out.add(l.fontFamily); });
  return [...out].sort();
}

function reId(spec) {
  const prefix = { text: 't', image: 'i', svg: 'v', shape: 's', group: 'g' }[spec.type] ?? 'l';
  spec.id = newId(prefix);
  if (spec.children) spec.children.forEach(reId);
  return spec;
}

function reIdLayer(layer) {
  layer.id = newId(layer.type === 'group' ? 'g' : layer.type[0]);
  if (layer.children) layer.children.forEach(reIdLayer);
  return layer;
}

export function layerLabel(obj) {
  const sk = obj?.sk ?? {};
  if (sk.name) return sk.name;
  if (sk.type === 'text') return (obj.text || 'Text').replace(/\s+/g, ' ').slice(0, 28);
  if (sk.type === 'shape') return { rect: 'Rectangle', ellipse: 'Ellipse', triangle: 'Triangle', line: 'Line' }[sk.shape] ?? 'Shape';
  if (sk.type === 'image') return sk.placeholder ? 'Image (missing)' : 'Image';
  if (sk.type === 'group') return 'Group';
  return sk.type ?? 'Layer';
}

export class StudioController {
  constructor({ onChange, onDirty, resolveAssets }) {
    this.onChange = onChange;
    this.onDirty = onDirty;
    this.resolveAssets = resolveAssets;
    this.version = 0;
    this.doc = null;
    this.pageIndex = 0;
    this.assets = new Map();
    this.history = createHistory(80);
    this.lastDocJson = '';
    this.loading = false;
    this.loadToken = 0;
    this.exporting = false;
    this.preview = false;
    this.guides = { x: null, y: null };
    this.zoom = 1;
    this.userZoomed = false;
    this.commitTimer = null;
  }

  emit() {
    this.version += 1;
    this.onChange?.(this.version);
  }

  // ---- lifecycle -----------------------------------------------------------

  mount(canvasEl, host) {
    this.host = host;
    const c = this.canvas = new Canvas(canvasEl, {
      preserveObjectStacking: true, selection: true, stopContextMenu: true,
      controlsAboveOverlay: true, backgroundColor: '', selectionColor: 'rgba(109,75,216,0.08)',
      selectionBorderColor: '#6d4bd8',
    });
    c.on('after:render', ({ ctx }) => this.drawGuides(ctx));
    for (const name of ['selection:created', 'selection:updated', 'selection:cleared']) c.on(name, () => this.emit());
    c.on('object:moving', e => this.snap(e.target, e.e));
    c.on('object:modified', e => {
      const target = e.target;
      if (target?.sk?.type === 'text') normalizeTextScale(target);
      this.guides = { x: null, y: null };
      this.commit();
    });
    c.on('text:changed', e => {
      const obj = e.target;
      const font = fontForText(obj.text, obj.fontFamily);
      if (font !== obj.fontFamily) this.setFont(obj, font);
      this.commitSoon();
    });
    c.on('text:editing:exited', () => this.commit());
    c.on('mouse:up', () => {
      if (this.guides.x !== null || this.guides.y !== null) {
        this.guides = { x: null, y: null };
        c.requestRenderAll();
      }
    });
    c.on('mouse:wheel', opt => {
      const e = opt.e;
      e.preventDefault();
      e.stopPropagation();
      if (e.ctrlKey || e.metaKey) {
        const z = Math.min(8, Math.max(0.02, c.getZoom() * 0.999 ** e.deltaY));
        c.zoomToPoint(new Point(e.offsetX, e.offsetY), z);
        this.zoom = z;
        this.userZoomed = true;
      } else {
        const v = c.viewportTransform.slice();
        v[4] -= e.shiftKey ? e.deltaY : e.deltaX;
        v[5] -= e.shiftKey ? 0 : e.deltaY;
        c.setViewportTransform(v);
      }
      this.emit();
    });
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(host);
    this.resize();
  }

  dispose() {
    clearTimeout(this.commitTimer);
    this.resizeObserver?.disconnect();
    this.canvas?.dispose();
    this.canvas = null;
  }

  resize() {
    if (!this.canvas || !this.host) return;
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.canvas.setDimensions({ width: w, height: h });
    if (!this.userZoomed) this.zoomFit();
    else this.canvas.requestRenderAll();
  }

  /** Load a design head from the API ({ document, ... }). */
  async load(document) {
    this.doc = structuredClone(document);
    this.doc.pages.forEach(page => { page.background ??= { color: '#ffffff', locked: true }; });
    const missing = documentAssetUuids(this.doc).filter(id => !this.assets.has(id));
    if (missing.length && this.resolveAssets) {
      try {
        for (const [id, asset] of await this.resolveAssets(missing)) this.assets.set(id, asset);
      } catch {
        // Missing assets show as placeholders; the layer data is kept.
      }
    }
    await loadFonts(documentFonts(this.doc));
    this.userZoomed = false;
    await this.loadPage(0);
    this.lastDocJson = JSON.stringify(this.doc);
    this.history.reset(JSON.stringify({ p: 0, d: this.doc }));
    this.zoomFit();
    this.emit();
  }

  get geometry() {
    return this.doc ? pageGeometry(this.doc) : null;
  }

  async loadPage(index) {
    const c = this.canvas, doc = this.doc;
    if (!c || !doc) return;
    const token = ++this.loadToken;
    const page = doc.pages[index];
    const g = pageGeometry(doc);
    this.loading = true;
    try {
      const background = await this.backgroundObjects(page, g);
      const objects = await Promise.all(page.layers.map(layer => objectFromSpec(layerToSpec(layer, doc), this.assets)));
      if (token !== this.loadToken) return;
      c.discardActiveObject();
      c.remove(...c.getObjects());
      c.add(...background, ...objects);
      this.pageIndex = index;
    } finally {
      if (token === this.loadToken) this.loading = false;
    }
    c.requestRenderAll();
    this.emit();
  }

  async backgroundObjects(page, g) {
    const rect = new Rect({
      left: 0, top: 0, originX: 'left', originY: 'top', width: g.width, height: g.height,
      fill: page.background?.color ?? '#ffffff', strokeWidth: 0, selectable: false, evented: false, objectCaching: false,
    });
    rect.skRole = 'background';
    const out = [rect];
    const asset = page.background?.assetUuid && this.assets.get(page.background.assetUuid);
    if (asset?.url) {
      try {
        const img = await FabricImage.fromURL(previewUrl(asset.url), { crossOrigin: 'anonymous' });
        const el = img.getElement();
        const nw = el.naturalWidth || img.width, nh = el.naturalHeight || img.height;
        // Cover the bleed box, centred, like CSS background-size: cover.
        const ratio = g.width / g.height;
        const cw = nw / nh > ratio ? nh * ratio : nw, ch = nw / nh > ratio ? nh : nw / ratio;
        img.set({
          cropX: (nw - cw) / 2, cropY: (nh - ch) / 2, width: cw, height: ch,
          left: 0, top: 0, originX: 'left', originY: 'top', scaleX: g.width / cw, scaleY: g.height / ch,
          selectable: false, evented: false,
        });
        img.skRole = 'background';
        img.sk = { fullUrl: asset.url, sourceWidth: asset.width ?? nw, loadedWidth: nw };
        out.push(img);
      } catch {
        // keep the colour background
      }
    }
    return out;
  }

  // ---- document <-> canvas ---------------------------------------------------

  syncPage() {
    if (!this.doc || !this.canvas || this.loading) return;
    this.doc.pages[this.pageIndex].layers = layerObjects(this.canvas).map(obj => specToLayer(specFromObject(obj), this.doc));
    this.doc.fonts = documentFonts(this.doc);
  }

  /** Current document, ready to save. */
  serialize() {
    this.syncPage();
    return structuredClone(this.doc);
  }

  commit() {
    clearTimeout(this.commitTimer);
    this.commitTimer = null;
    if (!this.doc || this.loading) return;
    this.syncPage();
    const json = JSON.stringify(this.doc);
    if (json !== this.lastDocJson) {
      this.lastDocJson = json;
      this.history.push(JSON.stringify({ p: this.pageIndex, d: this.doc }));
      this.onDirty?.();
    }
    this.emit();
  }

  commitSoon(delay = 350) {
    clearTimeout(this.commitTimer);
    this.commitTimer = setTimeout(() => this.commit(), delay);
    this.emit();
  }

  async applySnapshot(snapshot) {
    if (!snapshot) return;
    const { p, d } = JSON.parse(snapshot);
    this.doc = d;
    this.lastDocJson = JSON.stringify(d);
    await loadFonts(documentFonts(d));
    await this.loadPage(Math.min(p, d.pages.length - 1));
    this.onDirty?.();
    this.emit();
  }

  async undo() {
    this.commit();
    await this.applySnapshot(this.history.undo());
  }

  async redo() {
    await this.applySnapshot(this.history.redo());
  }

  // ---- view ------------------------------------------------------------------

  zoomFit() {
    const c = this.canvas, g = this.geometry;
    if (!c || !g) return;
    const w = c.getWidth(), h = c.getHeight();
    const z = Math.max(0.02, Math.min(8, (w - 2 * PAD) / g.width, (h - 2 * PAD - 30) / g.height));
    c.setViewportTransform([z, 0, 0, z, (w - g.width * z) / 2, (h - 30 - g.height * z) / 2]);
    this.zoom = z;
    this.userZoomed = false;
    this.emit();
  }

  zoomTo(z) {
    const c = this.canvas;
    if (!c) return;
    const next = Math.max(0.02, Math.min(8, z));
    c.zoomToPoint(new Point(c.getWidth() / 2, c.getHeight() / 2), next);
    this.zoom = next;
    this.userZoomed = true;
    this.emit();
  }

  setPreview(on) {
    this.preview = Boolean(on);
    const c = this.canvas;
    if (!c) return;
    c.discardActiveObject();
    c.skipTargetFind = this.preview;
    c.selection = !this.preview;
    c.requestRenderAll();
    this.emit();
  }

  drawGuides(ctx) {
    if (this.exporting || !this.doc || !this.canvas) return;
    const g = this.geometry, v = this.canvas.viewportTransform, lw = 1 / v[0];
    ctx.save();
    ctx.transform(v[0], v[1], v[2], v[3], v[4], v[5]);
    // Dim everything outside the page (preview hides the bleed too).
    const box = this.preview ? g.trim : { x: 0, y: 0, w: g.width, h: g.height };
    ctx.beginPath();
    ctx.rect(-1e6, -1e6, 2e6, 2e6);
    ctx.rect(box.x, box.y, box.w, box.h);
    ctx.fillStyle = 'rgba(233,228,245,0.82)';
    ctx.fill('evenodd');
    if (!this.preview) {
      ctx.lineWidth = lw;
      if (g.bleed > 0) {
        ctx.setLineDash([4 * lw, 3 * lw]);
        ctx.strokeStyle = '#f04438';
        ctx.strokeRect(0, 0, g.width, g.height);
      }
      ctx.setLineDash([]);
      ctx.strokeStyle = '#6d4bd8';
      ctx.strokeRect(g.trim.x, g.trim.y, g.trim.w, g.trim.h);
      if (g.safe.w > 0 && (g.safe.x !== g.trim.x)) {
        ctx.setLineDash([3 * lw, 3 * lw]);
        ctx.strokeStyle = '#12b76a';
        ctx.strokeRect(g.safe.x, g.safe.y, g.safe.w, g.safe.h);
      }
      ctx.setLineDash([]);
      ctx.strokeStyle = '#ee46bc';
      if (this.guides.x !== null) { ctx.beginPath(); ctx.moveTo(this.guides.x, 0); ctx.lineTo(this.guides.x, g.height); ctx.stroke(); }
      if (this.guides.y !== null) { ctx.beginPath(); ctx.moveTo(0, this.guides.y); ctx.lineTo(g.width, this.guides.y); ctx.stroke(); }
    }
    ctx.restore();
  }

  snap(target, event) {
    if (!target || event?.altKey) { this.guides = { x: null, y: null }; return; }
    const centre = target.getCenterPoint();
    const box = target.getBoundingRect();
    const result = snapCentre({ cx: centre.x, cy: centre.y, w: box.width, h: box.height }, this.geometry, 6 / this.canvas.getZoom());
    if (result.cx !== centre.x || result.cy !== centre.y) {
      target.setPositionByOrigin(new Point(result.cx, result.cy), 'center', 'center');
      target.setCoords();
    }
    this.guides = { x: result.guideX, y: result.guideY };
  }

  // ---- selection ---------------------------------------------------------------

  /** Selected studio objects (not background). */
  selected() {
    return this.canvas ? this.canvas.getActiveObjects().filter(o => o.sk?.id) : [];
  }

  single() {
    const list = this.selected();
    return list.length === 1 ? list[0] : null;
  }

  layers() {
    return this.canvas ? layerObjects(this.canvas) : [];
  }

  select(obj) {
    if (!this.canvas || !obj || this.preview) return;
    if (!obj.visible) return;
    this.canvas.setActiveObject(obj);
    this.canvas.requestRenderAll();
    this.emit();
  }

  selectMany(objects) {
    const c = this.canvas;
    c.discardActiveObject();
    if (objects.length === 1) c.setActiveObject(objects[0]);
    else if (objects.length > 1) c.setActiveObject(new ActiveSelection(objects, { canvas: c }));
    c.requestRenderAll();
  }

  /** Position/size/rotation of an object in design units, relative to the trim. */
  boxOf(obj) {
    const layer = specToLayer(specFromObject(obj), this.doc);
    return { x: layer.x, y: layer.y, w: layer.w, h: layer.h, rotation: layer.rotation };
  }

  setBox(obj, patch) {
    if (!obj || obj.sk?.locked) return;
    const unit = this.doc.unit, g = this.geometry;
    const current = this.boxOf(obj);
    const next = { ...current, ...patch };
    if (patch.rotation !== undefined) obj.rotate(Number(patch.rotation) || 0);
    const w = Math.max(0.5, toPx(next.w, unit)), h = Math.max(0.5, toPx(next.h, unit));
    if (patch.w !== undefined || patch.h !== undefined) {
      if (obj.sk.type === 'text') obj.set({ width: w });
      else if (obj.sk.shape === 'line') obj.set({ scaleX: w / obj.width });
      else obj.set({ scaleX: w / obj.width, scaleY: h / obj.height });
    }
    const size = this.boxOf(obj);
    const cx = g.trim.x + toPx(next.x, unit) + toPx(size.w, unit) / 2;
    const cy = g.trim.y + toPx(next.y, unit) + toPx(size.h, unit) / 2;
    obj.setPositionByOrigin(new Point(cx, cy), 'center', 'center');
    obj.setCoords();
    this.canvas.requestRenderAll();
    this.commitSoon();
  }

  /** Set Fabric properties on an object (colours, typography, opacity...). */
  setProps(obj, props) {
    if (!obj) return;
    obj.set(props);
    if (obj.sk?.type === 'text') obj.initDimensions();
    obj.setCoords();
    this.canvas.requestRenderAll();
    this.commitSoon();
  }

  async setFont(obj, family) {
    if (!obj || !FONTS.some(f => f.family === family)) return;
    await loadFonts([family]);
    cache.clearFontCache(family);
    obj.set({ fontFamily: family });
    obj.initDimensions();
    obj.setCoords();
    this.canvas.requestRenderAll();
    this.commitSoon();
  }

  setName(obj, name) {
    if (!obj) return;
    obj.sk = { ...obj.sk, name: name.slice(0, 80) || undefined };
    if (!obj.sk.name) delete obj.sk.name;
    this.commitSoon(600);
  }

  /** Customer permissions for a template layer; undefined = not editable. */
  setCustomer(obj, policy, { raw = false } = {}) {
    if (!obj) return;
    const next = raw ? policy : cleanCustomerPolicy(policy);
    obj.sk = { ...obj.sk, customer: next };
    if (!next) delete obj.sk.customer;
    this.commitSoon(raw ? 600 : 100);
  }

  enableCustomer(obj, on) {
    this.setCustomer(obj, on ? defaultCustomerPolicy(specFromObject(obj)) : undefined);
  }

  // ---- adding content ------------------------------------------------------------

  async addSpec(spec) {
    const obj = await objectFromSpec(spec, this.assets);
    this.canvas.add(obj);
    if (!this.preview) this.canvas.setActiveObject(obj);
    this.canvas.requestRenderAll();
    this.commit();
    return obj;
  }

  /** Adds the text at once (keeping click order), then re-measures when its font arrives. */
  async addText(options = {}) {
    const family = options.fontFamily ?? 'Noto Sans';
    const obj = await this.addSpec(textSpec(this.doc, { ...options, fontFamily: family }));
    loadFonts([family]).then(() => {
      if (!this.canvas || !this.canvas.getObjects().includes(obj)) return;
      cache.clearFontCache(family);
      obj.initDimensions();
      obj.setCoords();
      this.canvas.requestRenderAll();
      this.commitSoon();
    });
    return obj;
  }

  addShape(shape, options = {}) {
    const spec = shapeSpec(this.doc, shape === 'rounded' ? 'rect' : shape, options);
    if (shape === 'rounded') spec.radius = Math.min(spec.w, spec.h) * 0.15;
    if (shape === 'line') { spec.fill = options.fill ?? '#2d1b4e'; spec.h = 3; }
    return this.addSpec(spec);
  }

  /** Place a media library asset ({ assetUuid, originalUrl|url, width, height }). */
  addImage(asset) {
    const record = this.rememberAsset(asset);
    return this.addSpec(imageSpec(this.doc, record));
  }

  rememberAsset(asset) {
    if (!asset?.assetUuid) throw new Error('This media item has no asset ID yet. Re-upload it to the media library first.');
    const record = { assetUuid: asset.assetUuid, url: asset.url ?? asset.originalUrl, width: asset.width, height: asset.height, name: asset.name };
    this.assets.set(asset.assetUuid, record);
    return record;
  }

  async setBackground(patch) {
    const page = this.doc.pages[this.pageIndex];
    this.syncPage();
    page.background = { ...page.background, ...patch, locked: true };
    if (patch.assetUuid === null) delete page.background.assetUuid;
    await this.loadPage(this.pageIndex);
    this.commit();
  }

  // ---- arranging -----------------------------------------------------------------

  baseIndex() {
    return this.canvas.getObjects().filter(o => o.skRole === 'background').length;
  }

  moveLayer(obj, where) {
    const c = this.canvas, list = c.getObjects();
    const i = list.indexOf(obj), base = this.baseIndex(), last = list.length - 1;
    if (i < 0) return;
    const target = { up: Math.min(i + 1, last), down: Math.max(i - 1, base), top: last, bottom: base }[where];
    c.moveObjectTo(obj, target);
    c.requestRenderAll();
    this.commit();
  }

  toggleLock(obj) {
    if (!obj) return;
    applyLock(obj, !obj.sk.locked);
    this.commit();
  }

  toggleVisible(obj) {
    if (!obj) return;
    obj.set({ visible: !obj.visible });
    if (!obj.visible && this.canvas.getActiveObjects().includes(obj)) this.canvas.discardActiveObject();
    this.canvas.requestRenderAll();
    this.commit();
  }

  deleteSelection() {
    const objs = this.selected().filter(o => !o.sk.locked);
    if (!objs.length || objs.some(o => o.isEditing)) return;
    this.canvas.discardActiveObject();
    this.canvas.remove(...objs);
    this.canvas.requestRenderAll();
    this.commit();
  }

  async duplicateSelection() {
    const objs = this.selected();
    if (!objs.length) return;
    const specs = objs.map(o => reId(specFromObject(o)));
    const offset = toPx(this.doc.unit === 'in' ? 0.125 : (this.doc.unit === 'mm' ? 3 : 0.3), this.doc.unit);
    const created = [];
    for (const spec of specs) {
      shift(spec, offset);
      spec.locked = false;
      const obj = await objectFromSpec(spec, this.assets);
      this.canvas.add(obj);
      created.push(obj);
    }
    this.selectMany(created);
    this.commit();
  }

  async group() {
    const c = this.canvas;
    const objs = this.selected();
    if (objs.length < 2) return;
    const list = c.getObjects();
    const ordered = [...objs].sort((a, b) => list.indexOf(a) - list.indexOf(b));
    const top = list.indexOf(ordered.at(-1));
    c.discardActiveObject();
    const spec = { id: newId('g'), type: 'group', children: ordered.map(specFromObject), cx: 0, cy: 0, w: 0, h: 0, angle: 0 };
    c.remove(...ordered);
    const group = await objectFromSpec(spec, this.assets);
    c.insertAt(top - ordered.length + 1, group);
    c.setActiveObject(group);
    c.requestRenderAll();
    this.commit();
  }

  async ungroup() {
    const c = this.canvas;
    const group = this.single();
    if (group?.sk?.type !== 'group') return;
    const index = c.getObjects().indexOf(group);
    c.discardActiveObject();
    const spec = specFromObject(group);
    c.remove(group);
    const children = await Promise.all(spec.children.map(child => objectFromSpec(child, this.assets)));
    c.insertAt(index, ...children);
    this.selectMany(children.filter(o => !o.sk.locked));
    this.commit();
  }

  /** Align the selection to the page trim (or, for several objects, to each other). */
  align(where) {
    const objs = this.selected().filter(o => !o.sk.locked);
    if (!objs.length) return;
    const c = this.canvas;
    let frame = this.geometry.trim;
    const active = c.getActiveObject();
    const targets = objs.length > 1 ? objs : [objs[0]];
    if (objs.length > 1) {
      // Align within the selection's own box.
      const b = active.getBoundingRect();
      frame = { x: b.left, y: b.top, w: b.width, h: b.height };
      c.discardActiveObject();
    }
    for (const obj of targets) {
      const b = obj.getBoundingRect(), centre = obj.getCenterPoint();
      let dx = 0, dy = 0;
      if (where === 'left') dx = frame.x - b.left;
      if (where === 'center') dx = frame.x + frame.w / 2 - (b.left + b.width / 2);
      if (where === 'right') dx = frame.x + frame.w - (b.left + b.width);
      if (where === 'top') dy = frame.y - b.top;
      if (where === 'middle') dy = frame.y + frame.h / 2 - (b.top + b.height / 2);
      if (where === 'bottom') dy = frame.y + frame.h - (b.top + b.height);
      obj.setPositionByOrigin(new Point(centre.x + dx, centre.y + dy), 'center', 'center');
      obj.setCoords();
    }
    if (objs.length > 1) this.selectMany(targets);
    c.requestRenderAll();
    this.commit();
  }

  nudge(dx, dy) {
    const active = this.canvas?.getActiveObject();
    if (!active || active.isEditing || this.selected().some(o => o.sk.locked)) return;
    active.set({ left: active.left + dx, top: active.top + dy });
    active.setCoords();
    this.canvas.requestRenderAll();
    this.commitSoon(500);
  }

  // ---- pages -----------------------------------------------------------------------

  async gotoPage(index) {
    if (!this.doc || index === this.pageIndex || index < 0 || index >= this.doc.pages.length) return;
    this.commit();
    await this.loadPage(index);
  }

  async addPage() {
    this.syncPage();
    const index = this.pageIndex + 1;
    this.doc.pages.splice(index, 0, newPage(this.doc.pages.length));
    this.doc.pages[index].name = 'Page ' + (this.doc.pages.length);
    await this.loadPage(index);
    this.commit();
  }

  async duplicatePage(index = this.pageIndex) {
    this.syncPage();
    const copy = structuredClone(this.doc.pages[index]);
    copy.id = newId('p');
    copy.name = (copy.name + ' copy').slice(0, 60);
    copy.layers.forEach(reIdLayer);
    this.doc.pages.splice(index + 1, 0, copy);
    await this.loadPage(index + 1);
    this.commit();
  }

  async deletePage(index = this.pageIndex) {
    if (this.doc.pages.length <= 1) return;
    this.syncPage();
    this.doc.pages.splice(index, 1);
    await this.loadPage(Math.min(index, this.doc.pages.length - 1));
    this.commit();
  }

  movePage(index, delta) {
    const to = index + delta, pages = this.doc.pages;
    if (to < 0 || to >= pages.length) return;
    this.syncPage();
    [pages[index], pages[to]] = [pages[to], pages[index]];
    if (this.pageIndex === index) this.pageIndex = to;
    else if (this.pageIndex === to) this.pageIndex = index;
    this.commit();
  }

  updatePage(index, patch) {
    this.syncPage();
    Object.assign(this.doc.pages[index], patch);
    this.commit();
  }

  // ---- print checks & export ------------------------------------------------------

  resolution() {
    return this.canvas ? imageResolutionReport(this.canvas, PX_PER_IN) : [];
  }

  exportPixels(dpi) {
    const g = this.geometry;
    const px = Math.round((g.width / PX_PER_IN) * dpi), py = Math.round((g.height / PX_PER_IN) * dpi);
    return { px, py, ok: px * py <= BROWSER_PIXEL_LIMIT && Math.max(px, py) <= MAX_SIDE };
  }

  /**
   * Render the current page (bleed box) at a print DPI.
   * PNG carries the DPI in its pHYs chunk; PDF is a single-page RGB raster
   * with trim/bleed boxes. Neither is CMYK or PDF/X.
   */
  async exportPage({ dpi = 300, format = 'png', cropMarks = false }) {
    const c = this.canvas, g = this.geometry;
    const size = this.exportPixels(dpi);
    if (!size.ok) {
      throw new Error('At ' + dpi + ' DPI this page is ' + size.px + ' × ' + size.py + ' px, more than a browser can render safely. Choose a lower DPI; large-format files need the server renderer.');
    }
    this.commit();
    c.discardActiveObject();
    await useFullResolution(c);
    const report = this.resolution();
    const vpt = c.viewportTransform.slice();
    this.exporting = true;
    let el;
    try {
      c.setViewportTransform([1, 0, 0, 1, 0, 0]);
      // Whole output pixels: the bleed box is rounded to the nearest pixel at this DPI.
      const m = dpi / PX_PER_IN;
      el = c.toCanvasElement(m, { left: 0, top: 0, width: size.px / m, height: size.py / m });
    } finally {
      this.exporting = false;
      c.setViewportTransform(vpt);
      c.requestRenderAll();
    }
    const blobOf = (type, quality) => new Promise((resolve, reject) => el.toBlob(b => (b ? resolve(b) : reject(new Error('The browser could not encode the image.'))), type, quality));
    let blob;
    if (format === 'png') {
      blob = pngWithDpi(await (await blobOf('image/png')).arrayBuffer(), dpi);
    } else {
      const jpeg = await (await blobOf('image/jpeg', 0.92)).arrayBuffer();
      blob = rasterPdf(jpeg, {
        widthIn: g.width / PX_PER_IN, heightIn: g.height / PX_PER_IN,
        px: el.width, py: el.height, dpi, bleed: (g.bleed / PX_PER_IN) * 25.4,
      }, { cropMarks });
    }
    return { blob, width: el.width, height: el.height, lowResolution: report.filter(r => r.effectiveDpi < Math.min(dpi, 150)) };
  }

  /** Trim size and bleed in millimetres, for sheet planning. */
  sizeMm() {
    const d = this.doc, mm = v => fromPx(toPx(v, d.unit), 'mm');
    return { w: mm(d.width), h: mm(d.height), bleed: mm(d.bleed ?? 0) };
  }
}

function shift(spec, offset) {
  spec.cx += offset;
  spec.cy += offset;
  if (spec.children) spec.children.forEach(child => shift(child, offset));
}

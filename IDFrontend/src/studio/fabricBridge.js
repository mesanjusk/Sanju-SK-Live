// Fabric.js <-> canvas spec conversion for SK Design Studio.
// Every editable object carries `obj.sk` (layer id, type and studio-only data).
// Objects use centre origin so position/rotation map 1:1 to specs.

import { Ellipse, FabricImage, Group, Line, Rect, Textbox, Triangle, util } from 'fabric';

const CENTRE = { originX: 'center', originY: 'center' };
const PREVIEW_WIDTH = 2400;

/** Cloudinary delivery URL limited to a preview width (original otherwise). */
export function previewUrl(url) {
  if (typeof url !== 'string') return url;
  return url.replace(/^(https:\/\/res\.cloudinary\.com\/[\w-]+\/image\/upload\/)/, '$1c_limit,w_' + PREVIEW_WIDTH + '/');
}

function common(spec) {
  return {
    ...CENTRE,
    left: spec.cx,
    top: spec.cy,
    angle: spec.angle ?? 0,
    opacity: spec.opacity ?? 1,
    flipX: Boolean(spec.flipX),
    flipY: Boolean(spec.flipY),
    visible: spec.visible !== false,
    strokeUniform: true,
    lockMovementX: Boolean(spec.locked), lockMovementY: Boolean(spec.locked),
    lockScalingX: Boolean(spec.locked), lockScalingY: Boolean(spec.locked),
    lockRotation: Boolean(spec.locked),
    hasControls: !spec.locked,
  };
}

function skData(spec) {
  const data = { id: spec.id, type: spec.type };
  for (const key of ['name', 'customer', 'assetUuid', 'shape', 'fit', 'crop', 'script', 'locked']) {
    if (spec[key] !== undefined) data[key] = structuredClone(spec[key]);
  }
  return data;
}

export function applyLock(obj, locked) {
  obj.sk = { ...obj.sk, locked: Boolean(locked) };
  obj.set({
    lockMovementX: locked, lockMovementY: locked, lockScalingX: locked, lockScalingY: locked,
    lockRotation: locked, hasControls: !locked,
  });
}

async function imageObject(spec, assets) {
  const asset = assets.get(spec.assetUuid);
  if (asset?.url) {
    try {
      const img = await FabricImage.fromURL(previewUrl(asset.url), { crossOrigin: 'anonymous' });
      const el = img.getElement();
      const nw = el.naturalWidth || img.width, nh = el.naturalHeight || img.height;
      const crop = spec.crop ?? { x: 0, y: 0, w: 1, h: 1 };
      img.set({ cropX: crop.x * nw, cropY: crop.y * nh, width: crop.w * nw, height: crop.h * nh });
      img.set({ ...common(spec), scaleX: spec.w / img.width, scaleY: spec.h / img.height });
      img.sk = { ...skData(spec), fullUrl: asset.url, sourceWidth: asset.width ?? nw, loadedWidth: nw };
      if (spec.type === 'svg' && spec.fill) img.sk.fill = spec.fill;
      return img;
    } catch {
      // fall through to a placeholder so the layer is never lost
    }
  }
  const box = new Rect({ ...common(spec), width: spec.w, height: spec.h, fill: '#f3eefe', stroke: '#9b87d6', strokeDashArray: [6, 4], strokeWidth: 1 });
  box.sk = { ...skData(spec), placeholder: true };
  return box;
}

/** Build a Fabric object from a canvas spec. `assets` maps assetUuid -> {url,width,height}. */
export async function objectFromSpec(spec, assets = new Map()) {
  let obj;
  switch (spec.type) {
    case 'text':
      obj = new Textbox(spec.text ?? '', {
        ...common(spec),
        width: Math.max(10, spec.w),
        fontSize: spec.fontSize,
        fontFamily: spec.fontFamily,
        fontWeight: spec.fontWeight === 'bold' ? 'bold' : 'normal',
        fontStyle: spec.fontStyle === 'italic' ? 'italic' : 'normal',
        underline: Boolean(spec.underline),
        fill: spec.fill,
        textAlign: spec.align ?? 'left',
        lineHeight: spec.lineHeight ?? 1.2,
        charSpacing: spec.charSpacing ?? 0,
        ...(spec.stroke ? { stroke: spec.stroke, strokeWidth: spec.strokeWidth ?? 0, paintFirst: 'stroke' } : {}),
        splitByGrapheme: false,
      });
      break;
    case 'image':
    case 'svg':
      obj = await imageObject(spec, assets);
      return obj;
    case 'shape': {
      const base = { ...common(spec), fill: spec.fill, stroke: spec.stroke, strokeWidth: spec.strokeWidth ?? 0 };
      if (spec.shape === 'rect') obj = new Rect({ ...base, width: spec.w, height: spec.h, rx: spec.radius ?? 0, ry: spec.radius ?? 0 });
      else if (spec.shape === 'ellipse') obj = new Ellipse({ ...base, rx: spec.w / 2, ry: spec.h / 2 });
      else if (spec.shape === 'triangle') obj = new Triangle({ ...base, width: spec.w, height: spec.h });
      else if (spec.shape === 'line') {
        obj = new Line([-spec.w / 2, 0, spec.w / 2, 0], { ...common(spec), stroke: spec.fill, strokeWidth: Math.max(0.5, spec.h), fill: spec.fill });
      } else throw new Error('Unknown shape ' + spec.shape);
      break;
    }
    case 'group': {
      const children = await Promise.all(spec.children.map(child => objectFromSpec(child, assets)));
      obj = new Group(children, { ...CENTRE, subTargetCheck: false, interactive: false });
      obj.set({ opacity: spec.opacity ?? 1, visible: spec.visible !== false });
      if (spec.locked) applyLock(obj, true);
      break;
    }
    default:
      throw new Error('Unknown layer type ' + spec.type);
  }
  obj.sk = skData(spec);
  return obj;
}

/** World transform of an object (handles objects inside groups). */
function transformOf(obj) {
  if (!obj.group) return { cx: obj.left, cy: obj.top, sx: obj.scaleX, sy: obj.scaleY, angle: obj.angle ?? 0 };
  const d = util.qrDecompose(obj.calcTransformMatrix());
  return { cx: d.translateX, cy: d.translateY, sx: Math.abs(d.scaleX), sy: Math.abs(d.scaleY), angle: d.angle };
}

/** Read a Fabric object back into a canvas spec. */
export function specFromObject(obj) {
  const sk = obj.sk ?? {};
  const t = transformOf(obj);
  const base = {
    id: sk.id, type: sk.type,
    ...(sk.name ? { name: sk.name } : {}),
    ...(sk.customer ? { customer: structuredClone(sk.customer) } : {}),
    cx: t.cx, cy: t.cy, angle: t.angle,
    opacity: obj.opacity ?? 1, locked: Boolean(sk.locked), visible: obj.visible !== false,
    flipX: Boolean(obj.flipX), flipY: Boolean(obj.flipY),
  };
  switch (sk.type) {
    case 'text':
      return {
        ...base, w: obj.width * t.sx, h: obj.height * t.sy,
        text: obj.text, fontFamily: obj.fontFamily, fontSize: obj.fontSize * t.sy,
        fontWeight: obj.fontWeight === 'bold' || Number(obj.fontWeight) >= 600 ? 'bold' : 'normal',
        fontStyle: obj.fontStyle === 'italic' ? 'italic' : 'normal', underline: Boolean(obj.underline),
        fill: typeof obj.fill === 'string' ? obj.fill : '#000000', align: obj.textAlign ?? 'left',
        lineHeight: obj.lineHeight, charSpacing: obj.charSpacing,
        script: /[ऀ-ॿ]/.test(obj.text ?? '') ? 'devanagari' : 'latin',
        ...(obj.stroke && obj.strokeWidth ? { stroke: obj.stroke, strokeWidth: obj.strokeWidth } : {}),
      };
    case 'image':
    case 'svg': {
      const spec = { ...base, w: obj.width * t.sx, h: obj.height * t.sy, assetUuid: sk.assetUuid, ...(sk.type === 'image' ? { fit: sk.fit ?? 'fill' } : {}) };
      if (sk.placeholder) {
        if (sk.crop) spec.crop = sk.crop;
      } else if (sk.type === 'image') {
        const el = obj.getElement?.();
        const nw = el?.naturalWidth || obj.width, nh = el?.naturalHeight || obj.height;
        const crop = { x: (obj.cropX ?? 0) / nw, y: (obj.cropY ?? 0) / nh, w: obj.width / nw, h: obj.height / nh };
        if (crop.x > 1e-4 || crop.y > 1e-4 || crop.w < 0.9999 || crop.h < 0.9999) {
          spec.crop = Object.fromEntries(Object.entries(crop).map(([k, v]) => [k, Math.min(1, Math.max(k === 'w' || k === 'h' ? 0.001 : 0, Math.round(v * 1e5) / 1e5))]));
        }
      }
      if (sk.type === 'svg' && sk.fill) spec.fill = sk.fill;
      return spec;
    }
    case 'shape': {
      if (sk.shape === 'line') {
        return { ...base, shape: 'line', w: obj.width * t.sx, h: obj.strokeWidth, fill: obj.stroke, stroke: '#00000000', strokeWidth: 0, radius: 0 };
      }
      const w = sk.shape === 'ellipse' ? obj.rx * 2 * t.sx : obj.width * t.sx;
      const h = sk.shape === 'ellipse' ? obj.ry * 2 * t.sy : obj.height * t.sy;
      return {
        ...base, shape: sk.shape, w, h,
        fill: typeof obj.fill === 'string' ? obj.fill : '#000000',
        stroke: typeof obj.stroke === 'string' ? obj.stroke : '#00000000',
        strokeWidth: obj.strokeWidth ?? 0,
        radius: sk.shape === 'rect' ? (obj.rx ?? 0) * t.sx : 0,
      };
    }
    case 'group':
      return { ...base, angle: 0, w: obj.width * t.sx, h: obj.height * t.sy, children: obj.getObjects().map(specFromObject) };
    default:
      throw new Error('Object has no studio layer data.');
  }
}

/** Fold a textbox's scale into its width/font size so text never distorts. */
export function normalizeTextScale(obj) {
  if (obj?.sk?.type !== 'text' || (obj.scaleX === 1 && obj.scaleY === 1)) return;
  obj.set({ width: obj.width * obj.scaleX, fontSize: obj.fontSize * obj.scaleY, scaleX: 1, scaleY: 1 });
  obj.setCoords();
}

/** Studio objects in z-order (excludes page background and guides). */
export function layerObjects(canvas) {
  return canvas.getObjects().filter(o => o.sk?.id);
}

/** Swap preview-size images for originals before a high-resolution export. */
export async function useFullResolution(canvas) {
  const swaps = [];
  const visit = obj => {
    if (obj.getObjects) obj.getObjects().forEach(visit);
    if (obj.sk?.fullUrl && obj.getSrc?.() !== obj.sk.fullUrl) swaps.push(obj);
  };
  canvas.getObjects().forEach(visit);
  await Promise.all(swaps.map(async img => {
    const { width, height, cropX, cropY, scaleX, scaleY } = img;
    const before = img.getElement().naturalWidth || width;
    await img.setSrc(img.sk.fullUrl, { crossOrigin: 'anonymous' });
    const ratio = (img.getElement().naturalWidth || before) / before;
    img.set({ cropX: cropX * ratio, cropY: cropY * ratio, width: width * ratio, height: height * ratio, scaleX: scaleX / ratio, scaleY: scaleY / ratio });
    img.sk.loadedWidth = img.getElement().naturalWidth;
  }));
  return swaps.length;
}

/** Lowest effective DPI among placed images at their printed size. */
export function imageResolutionReport(canvas, pxPerIn) {
  const out = [];
  const visit = obj => {
    if (obj.getObjects) { obj.getObjects().forEach(visit); return; }
    if (obj.sk?.type !== 'image' || obj.sk.placeholder) return;
    const t = transformOf(obj);
    const printedIn = (obj.width * t.sx) / pxPerIn;
    const sourceCropPx = obj.width * ((obj.sk.sourceWidth || obj.sk.loadedWidth) / (obj.sk.loadedWidth || obj.width));
    if (printedIn > 0) out.push({ id: obj.sk.id, name: obj.sk.name, effectiveDpi: Math.floor(sourceCropPx / printedIn) });
  };
  canvas.getObjects().forEach(visit);
  return out;
}

/** Page background (colour + optional cover image), not selectable, never a layer. */
export async function pageBackgroundObjects(page, g, assets) {
  const rect = new Rect({
    left: 0, top: 0, originX: 'left', originY: 'top', width: g.width, height: g.height,
    fill: page.background?.color ?? '#ffffff', strokeWidth: 0, selectable: false, evented: false, objectCaching: false,
  });
  rect.skRole = 'background';
  const out = [rect];
  const asset = page.background?.assetUuid && assets.get(page.background.assetUuid);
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

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  FaAlignCenter, FaAlignLeft, FaAlignRight, FaArrowLeft, FaArrowsAltH, FaBold, FaCheck, FaClipboardCheck, FaChevronDown, FaClone, FaCloudUploadAlt,
  FaCopy, FaExpand, FaEye, FaFont, FaItalic, FaLanguage, FaLayerGroup, FaListOl, FaLock, FaLockOpen, FaMagic, FaMinus, FaPen, FaPlus,
  FaRedo, FaShapes, FaSlidersH, FaStickyNote, FaTextHeight, FaThLarge, FaTimes, FaTrashAlt, FaUnderline, FaUndo,
} from 'react-icons/fa';
import { FONTS } from '../studio/fonts.mjs';
import {
  MAX_BOXES, MAX_PAGES, addPage, boundsOf, clampBox, defaultLayout, extraBox, initialLayout, initialPages, isMedia, moveLayer, nextKey,
  nextTextKey, pageOf, pasteBoxes, pickBoxes, removePage, resizeBox, sizeScale, snapAngle, snapMove, unionOf,
} from '../studio/printLayout.mjs';
import { BoxContent, PageBackground, PrintPage, boxStyle, textStyle } from '../studio/print/PrintPage.jsx';
import {
  AdjustPanel, DRAG_TYPE, DesignPanel, EffectsPanel, ElementsPanel, FontsPanel, LayersPanel, PhotosPanel, Slider, Swatches, TextPanel,
} from '../studio/print/PrintPanels.jsx';
import { shapeBox, shapeOf } from '../studio/print/shapes.mjs';
import { fieldSetOf, initials, sizeOf, usesExtras } from '../studio/print/printFields.mjs';
import { CheckList, usePrintCheck } from '../studio/print/PrintCheck.jsx';
import { sizeMm } from '../studio/print/printCheck.mjs';
import { usePageAspect } from '../studio/print/usePageAspect.js';
import { usePreviewFonts } from '../studio/print/usePreviewFonts.js';
import { usePrintDoc } from '../studio/print/usePrintDoc.js';
import ProductOptions, { defaultOptions, optionsBody } from '../components/store/ProductOptions';
import { shopApi, shopMessage } from '../components/store/shopApi';
import { trackAnalyticsEvent } from '../hooks/analytics.js';
import '../components/store/store.css';
import '../studio/print/print-studio.css';

// Customer print editor for one cart line: a drag-and-drop design editor.
// Text, shapes and the customer's photos are boxes on one or more pages.
// Click to select, shift-click or drag around several, drag to move (with
// alignment lines), handles to resize and rotate, double-click text to type.
// Changes save by themselves. Our studio uses the saved design to prepare the
// artwork and sends a proof before printing.
const LANGS = [['en', 'English', 'Aa'], ['hi', 'हिन्दी', 'अ'], ['mr', 'मराठी', 'म']];
const SAMPLE = { en: 'Your wording', hi: 'शुभ विवाह', mr: 'शुभ विवाह' };
const SIDE_TOOLS = [
  ['design', 'Design', FaThLarge], ['elements', 'Elements', FaShapes], ['text', 'Text', FaFont], ['photos', 'Uploads', FaCloudUploadAlt],
  ['layers', 'Layers', FaLayerGroup], ['details', 'Details', FaListOl], ['notes', 'Notes', FaStickyNote], ['check', 'Check', FaClipboardCheck],
];
const PANEL_TITLES = {
  design: 'Design', elements: 'Elements', text: 'Text', photos: 'Uploads', layers: 'Position and layers', details: 'Quantity and options',
  notes: 'Notes for our designer', fonts: 'Font', color: 'Colour', size: 'Font size', language: 'Language', effects: 'Effects', adjust: 'Adjust', check: 'Check before printing',
};
// Panels that only make sense while something is selected.
const NEEDS_TEXT = ['size', 'effects'], NEEDS_BOX = ['adjust'];
const ALIGN_ICON = { left: FaAlignLeft, center: FaAlignCenter, right: FaAlignRight };
const NEXT_ALIGN = { left: 'center', center: 'right', right: 'left' };
const STATUS = { saved: 'All changes saved', dirty: 'Saving soon…', saving: 'Saving…', error: 'Not saved' };
const PHONE = '(max-width: 819px)';
const CORNERS = ['nw', 'ne', 'sw', 'se'];
const round = (n) => Math.round(n * 100) / 100;
const clampZoom = (z) => Math.min(5, Math.max(0.25, z));

const isTyping = (el) => el && (el.isContentEditable || /^(TEXTAREA|SELECT)$/.test(el.tagName) || (el.tagName === 'INPUT' && !['range', 'color', 'checkbox', 'radio'].includes(el.type)));

function usePhone() {
  const [phone, setPhone] = useState(() => typeof window !== 'undefined' && window.matchMedia(PHONE).matches);
  useEffect(() => {
    const mq = window.matchMedia(PHONE);
    const on = () => setPhone(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return phone;
}

export default function PrintStudio() {
  const { cartItemUuid } = useParams();
  const navigate = useNavigate();
  const phone = usePhone();
  const [line, setLine] = useState(undefined);
  const [options, setOptions] = useState(null);
  const [photos, setPhotos] = useState({});
  const [page, setPage] = useState(0);
  const [sel, setSel] = useState([]);
  const [editing, setEditing] = useState('');
  const [panel, setPanel] = useState(() => (typeof window !== 'undefined' && window.matchMedia(PHONE).matches ? '' : 'design'));
  const [zoom, setZoom] = useState(1);
  const [fit, setFit] = useState({ w: 0, h: 0 });
  const [guides, setGuides] = useState({});
  const [gesturing, setGesturing] = useState(false);
  const [marquee, setMarquee] = useState(null);
  const [textH, setTextH] = useState(0);
  const [menuPos, setMenuPos] = useState(null);
  const [context, setContext] = useState(null);
  const [preview, setPreview] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [state, setState] = useState({ busy: false, error: '' });

  const editStartRef = useRef(null), editRef = useRef(null), clipRef = useRef(null);
  const pageRef = useRef(null), canvasRef = useRef(null), fontOfRef = useRef(null), stopRef = useRef(null);

  const ed0 = usePrintDoc(async (d, extra) => {
    const layout = d.layout.map((b) => (isMedia(b) ? b : { ...b, font: fontOfRef.current(b), color: b.color || '#202020' }));
    const fields = Object.fromEntries(layout.filter((b) => !isMedia(b)).map((b) => [b.k, d.fields[b.k] || '']).filter(([, v]) => v.trim()));
    const first = layout.find((b) => !isMedia(b));
    await shopApi.update(cartItemUuid, {
      ...extra,
      print: { fields, language: d.language, notes: d.notes, pages: d.pages, imageIndex: d.pages[0].img, layout, font: first?.font || '', color: first?.color || '#202020' },
    });
  });
  const { doc, docRef, hist, status, open, commit, remember, setLive, undo, redo, save, isDirty } = ed0;

  useEffect(() => {
    let live = true;
    shopApi.item(cartItemUuid).then((row) => {
      if (!live) return;
      const p = row.print || { imageIndex: row.design?.photo || 0 }; // starts on the design photo they chose
      const count = (row.product.images?.length ? row.product.images : [row.product.image]).filter(Boolean).length;
      setLine(row);
      setOptions(defaultOptions(row.product, row.options));
      setPhotos(Object.fromEntries((row.photos || []).map((x) => [x.assetUuid, x])));
      open({
        fields: p.fields || {}, language: p.language || 'en', notes: p.notes || '', pages: initialPages(p, count),
        layout: initialLayout(p.layout, fieldSetOf(row.product?.kind), { font: p.font || '', color: p.color || '#202020', aspect: count ? undefined : sizeOf(row.options) }),
      });
    }).catch(() => live && setLine(null));
    return () => { live = false; stopRef.current?.(); };
  }, [cartItemUuid, open]);

  const script = doc?.language && doc.language !== 'en' ? 'devanagari' : 'latin';
  const fonts = useMemo(() => FONTS.filter((f) => f.script === script).map((f) => f.family), [script]);
  usePreviewFonts(fonts);
  const fontOf = useCallback((b) => (fonts.includes(b?.font) ? b.font : fonts[0]), [fonts]);
  fontOfRef.current = fontOf;

  // Monogram, location QR and print check: opened from the newer shop pages, and for designs that use them.
  const asked = useSearchParams()[0].get('tools') === '1', more = asked || usesExtras(doc);
  const fieldSet = fieldSetOf(line?.product?.kind, more);
  const labelOf = useCallback((k) => fieldSet.find(([key]) => key === k)?.[1] || 'Your text', [fieldSet]);
  const images = useMemo(() => (line ? (line.product.images?.length ? line.product.images : [line.product.image]).filter(Boolean) : []), [line]);
  // The page follows the product photo; blank products follow the ordered size.
  const aspect = usePageAspect(images, options);
  const checking = more && (panel === 'check' || preview);
  const [measure, check, checkAgain] = usePrintCheck({ doc, images, photos, fontOf, aspect, size: sizeMm(options), fieldSet, active: checking && Boolean(line) });

  // Undo and page removal can take away what was selected or open.
  const pageCount = doc?.pages.length || 1;
  useEffect(() => { if (page >= pageCount) setPage(pageCount - 1); }, [page, pageCount]);
  const boxes = useMemo(() => (doc ? doc.layout.filter((b) => sel.includes(b.k) && pageOf(b) === page) : []), [doc, sel, page]);
  const box = boxes.length === 1 ? boxes[0] : null;
  const keys = boxes.map((b) => b.k);
  const textBoxes = boxes.filter((b) => !isMedia(b)), mediaBoxes = boxes.filter(isMedia);
  const locked = boxes.some((b) => b.lock);
  const full = (doc?.layout.length || 0) >= MAX_BOXES;

  // ---- changing boxes --------------------------------------------------------
  const patch = useCallback((which, change, merge) => {
    const d = docRef.current;
    commit({ ...d, layout: d.layout.map((b) => (which.includes(b.k) ? clampBox({ ...b, ...(typeof change === 'function' ? change(b) : change) }) : b)) }, merge && merge + ':' + which);
  }, [commit, docRef]);
  const live = (changes) => {
    const d = docRef.current;
    setLive({ ...d, layout: d.layout.map((b) => (changes[b.k] ? clampBox({ ...b, ...changes[b.k] }) : b)) });
  };
  /** Style the selected text, or all text when nothing is selected. */
  const styleText = (change, merge) => {
    const target = boxes.length ? textBoxes : doc.layout.filter((b) => !isMedia(b));
    patch(target.map((b) => b.k), change, merge);
  };
  const removeKeys = useCallback((which) => {
    const d = docRef.current;
    const gone = d.layout.filter((b) => which.includes(b.k) && !b.lock).map((b) => b.k);
    if (!gone.length) return;
    commit({ ...d, fields: Object.fromEntries(Object.entries(d.fields).filter(([k]) => !gone.includes(k))), layout: d.layout.filter((b) => !gone.includes(b.k)) });
    setSel([]); setEditing('');
  }, [commit, docRef]);
  const paste = useCallback((items, offset = 3) => {
    const d = docRef.current;
    const out = pasteBoxes(d.layout, d.fields, items, { page, offset });
    if (!out) return;
    commit({ ...d, layout: out.layout, fields: out.fields });
    setSel(out.keys);
  }, [commit, docRef, page]);
  const duplicate = useCallback((which) => paste(pickBoxes(docRef.current.layout, docRef.current.fields, which)), [paste, docRef]);
  const layer = useCallback((which, where) => commit({ ...docRef.current, layout: moveLayer(docRef.current.layout, which, where) }), [commit, docRef]);

  const addBox = (item, at) => {
    if (docRef.current.layout.length >= MAX_BOXES) return null;
    const d = docRef.current, next = clampBox({ ...item, ...at, p: page });
    commit({ ...d, layout: [...d.layout, next] });
    setSel([next.k]);
    if (phone) setPanel('');
    return next.k;
  };
  const addText = (text, style = {}, at) => {
    const d = docRef.current, k = nextTextKey(d.layout, d.fields);
    if (!k || d.layout.length >= MAX_BOXES) return;
    const ref = d.layout.find((b) => !isMedia(b)) || {};
    const offset = (d.layout.filter((b) => b.k.startsWith('text')).length % 5) * 4;
    commit({
      ...d, fields: { ...d.fields, [k]: text.slice(0, 600) },
      layout: [...d.layout, clampBox({ k, x: 50, y: 40 + offset, w: 70, rot: 0, align: 'center', font: ref.font || '', color: ref.color || '#202020', ...style, size: round((style.size || 4) * sizeScale(aspect)), ...at, p: page })],
    });
    setSel([k]);
    if (phone) setPanel('');
  };
  const addShape = (name, at) => addBox({ ...shapeBox(name), k: nextKey(docRef.current.layout, 'item') }, at);
  const addPhoto = (asset, at, record = photos[asset]) => {
    const ratio = record?.width && record?.height ? record.height / record.width : 1;
    // Fit inside 60% of the page in both directions.
    const w = Math.min(60, 60 / aspect / ratio);
    return addBox({ k: nextKey(docRef.current.layout, 'item'), t: 'image', asset, x: 50, y: 50, w: round(w), h: round(w * ratio), rot: 0 }, at);
  };
  const upload = async (file, at) => {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { setState({ busy: false, error: 'Upload a JPG, PNG or WebP image.' }); return; }
    if (file.size > 10 * 1024 * 1024) { setState({ busy: false, error: 'Photos must be 10 MB or smaller.' }); return; }
    setUploading(true);
    setState({ busy: false, error: '' });
    try {
      const record = await shopApi.photo(cartItemUuid, file);
      setPhotos((all) => ({ ...all, [record.assetUuid]: record }));
      addPhoto(record.assetUuid, at, record);
    } catch (err) {
      setState({ busy: false, error: shopMessage(err, 'The photo could not be uploaded.') });
    } finally { setUploading(false); }
  };
  const setField = (k, v) => commit({ ...docRef.current, fields: { ...docRef.current.fields, [k]: v } }, 'field:' + k);
  const addBack = (k) => {
    const ref = doc.layout.find((b) => !isMedia(b)) || {}, style = { aspect, font: ref.font || '', color: ref.color || '' };
    const place = defaultLayout(fieldSet, style).find((b) => b.k === k) || extraBox(k, style);
    addBox(place);
    // The monogram starts from the names already typed.
    if (k === 'monogram' && !doc.fields.monogram) { const text = initials(doc.fields); if (text) setField(k, text); }
  };
  const addQr = (url) => addBox({ k: nextKey(docRef.current.layout, 'item'), t: 'qr', url, x: 50, y: 85, w: 22, h: 22, rot: 0 });
  const resetText = () => {
    const ref = doc.layout.find((b) => !isMedia(b));
    const start = defaultLayout(fieldSet, { font: ref?.font, color: ref?.color, aspect }).map(clampBox);
    const names = start.map((b) => b.k);
    commit({ ...doc, layout: [...doc.layout.filter((b) => !names.includes(b.k)), ...start].slice(0, MAX_BOXES) });
    setSel([]); setPage(0);
  };

  // ---- measuring -------------------------------------------------------------
  const pagePx = () => ({ w: pageRef.current.offsetWidth, h: pageRef.current.offsetHeight });
  const elOf = (k) => pageRef.current?.querySelector(`[data-box="${k}"]`);
  const heightOf = (b) => (isMedia(b) ? (b.h / 100) * pagePx().w : elOf(b.k)?.offsetHeight || 0);
  const rectOf = (b) => {
    const p = pagePx();
    return boundsOf({ cx: (b.x / 100) * p.w, cy: (b.y / 100) * p.h, w: (b.w / 100) * p.w, h: heightOf(b), rot: b.rot });
  };
  const align = (where) => {
    const p = pagePx(), rects = boxes.map(rectOf);
    const frame = boxes.length > 1 ? unionOf(rects) : { l: 0, t: 0, r: p.w, b: p.h };
    const byKey = Object.fromEntries(boxes.map((b, i) => [b.k, rects[i]]));
    patch(boxes.filter((b) => !b.lock).map((b) => b.k), (b) => {
      const r = byKey[b.k];
      const d = {
        left: frame.l - r.l, right: frame.r - r.r, center: (frame.l + frame.r - r.l - r.r) / 2,
        top: frame.t - r.t, bottom: frame.b - r.b, middle: (frame.t + frame.b - r.t - r.b) / 2,
      }[where];
      return ['left', 'center', 'right'].includes(where) ? { x: round(b.x + (d / p.w) * 100) } : { y: round(b.y + (d / p.h) * 100) };
    });
  };

  // ---- page size: fit the canvas, then zoom ------------------------------------
  const ready = Boolean(line && doc);
  useLayoutEffect(() => {
    const el = canvasRef.current;
    if (!el) return undefined;
    const measure = () => {
      const pad = phone ? 28 : 72;
      const w = Math.max(120, el.clientWidth - pad), h = Math.max(120, el.clientHeight - pad - (phone ? 0 : 20));
      const width = Math.min(w, h * aspect);
      setFit({ w: Math.floor(width), h: Math.floor(width / aspect) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [aspect, phone, ready]);

  // Ctrl + wheel and pinch zoom; two fingers also move the page around.
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return undefined;
    const onWheel = (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setZoom((z) => clampZoom(z * Math.exp(-e.deltaY * 0.004)));
    };
    let pinch = null;
    const read = (t) => ({ d: Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY), x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2 });
    const onStart = (e) => {
      if (e.touches.length !== 2) return;
      stopRef.current?.(true);
      setZoom((z) => { pinch = { ...read(e.touches), z }; return z; });
    };
    const onMove = (e) => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      const now = read(e.touches);
      setZoom(clampZoom(pinch.z * (now.d / pinch.d)));
      el.scrollLeft += pinch.x - now.x; el.scrollTop += pinch.y - now.y;
      pinch.x = now.x; pinch.y = now.y;
    };
    const onEnd = () => { pinch = null; };
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    return () => {
      el.removeEventListener('wheel', onWheel); el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove); el.removeEventListener('touchend', onEnd);
    };
  }, [ready]);

  // The handles need the height of the selected text, which changes with its
  // wording, width and font (also when a font finishes loading).
  const measured = box && !isMedia(box) && !editing ? box.k : '';
  useLayoutEffect(() => {
    const el = measured && elOf(measured);
    if (!el) return undefined;
    const measure = () => setTextH(el.offsetHeight);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measured, page]);

  // Floating quick-action menu above the selection.
  const selKey = keys.join();
  useLayoutEffect(() => {
    if (!selKey || editing || gesturing || !pageRef.current) { setMenuPos(null); return; }
    const r = unionOf(boxes.map(rectOf));
    const above = r.t - 56;
    setMenuPos({ left: Math.min(pagePx().w, Math.max(0, (r.l + r.r) / 2)), top: above > -30 ? above : Math.min(r.b + 40, pagePx().h - 50) });
  }, [selKey, editing, gesturing, doc, fit, zoom, textH]);

  // ---- typing on the design ----------------------------------------------------
  useEffect(() => {
    if (!editing || !editRef.current) return;
    const el = editRef.current, text = docRef.current.fields[editing] || '';
    el.innerText = text;
    el.focus({ preventScroll: true });
    const range = document.createRange();
    range.selectNodeContents(el);
    if (!text) range.collapse(false);
    const s = window.getSelection();
    s.removeAllRanges();
    s.addRange(range);
  }, [editing, docRef]);
  const startEdit = useCallback((k) => {
    const b = docRef.current.layout.find((x) => x.k === k);
    if (!b || isMedia(b) || b.lock) return;
    editStartRef.current = docRef.current;
    setSel([k]);
    setEditing(k);
  }, [docRef]);
  const finishEdit = () => {
    const start = editStartRef.current;
    editStartRef.current = null;
    if (start && start !== docRef.current) remember(start);
    setEditing('');
  };
  const deselect = () => {
    if (editing) editRef.current?.blur();
    setSel([]);
    if (phone && ['fonts', 'color', 'size', 'effects', 'adjust', 'layers'].includes(panel)) setPanel('');
  };
  const goPage = (i) => { if (editing) editRef.current?.blur(); setSel([]); setPage(i); };

  // ---- drag, resize, rotate and select around ----------------------------------
  const track = (move, done) => {
    stopRef.current?.(true);
    const stop = (cancel) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancelled);
      stopRef.current = null;
      done(cancel === true);
    };
    const up = () => stop(), cancelled = () => stop();
    stopRef.current = stop;
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancelled);
  };

  const startGesture = (e, kind, b) => {
    // A second finger means pinch, not a second drag.
    if (!e.isPrimary) { stopRef.current?.(true); return; }
    if (e.button || (kind === 'move' && editing === b.k)) return;
    // A locked box is part of the background: dragging on it selects around.
    if (b.lock) { e.preventDefault(); return; }
    e.preventDefault();
    e.stopPropagation();
    setContext(null);
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    if (kind === 'move' && (e.shiftKey || e.ctrlKey || e.metaKey)) {
      setSel(keys.includes(b.k) ? keys.filter((k) => k !== b.k) : [...keys, b.k]);
      return;
    }
    const was = keys.includes(b.k), moving = kind === 'move' && was ? keys : [b.k];
    if (!was) setSel([b.k]);
    const p = pagePx(), origin = pageRef.current.getBoundingClientRect(), start = docRef.current;
    const mine = start.layout.filter((x) => moving.includes(x.k) && !x.lock);
    const others = start.layout.filter((x) => pageOf(x) === page && !moving.includes(x.k)).map(rectOf);
    const from = unionOf(mine.map(rectOf)), h = heightOf(b);
    const cx = (b.x / 100) * p.w, cy = (b.y / 100) * p.h;
    // Where the handle really is, so grabbing it off-centre does not make it jump.
    let grab = { x: 0, y: 0 };
    if (kind !== 'move' && kind !== 'rotate') {
      const a = (b.rot * Math.PI) / 180, w = (b.w / 100) * p.w;
      const hx = ((kind.includes('e') ? 1 : kind.includes('w') ? -1 : 0) * w) / 2, hy = ((kind.includes('s') ? 1 : kind.includes('n') ? -1 : 0) * h) / 2;
      grab = { x: e.clientX - origin.left - (cx + hx * Math.cos(a) - hy * Math.sin(a)), y: e.clientY - origin.top - (cy + hx * Math.sin(a) + hy * Math.cos(a)) };
    }
    const g = { moved: false };
    track((ev) => {
      const dx = ev.clientX - e.clientX, dy = ev.clientY - e.clientY;
      if (!g.moved && Math.hypot(dx, dy) < 4) return;
      if (!g.moved) { g.moved = true; setGesturing(true); }
      if (kind === 'move') {
        let mx = dx, my = dy;
        // Shift keeps the move straight; Alt switches snapping off.
        if (ev.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) my = 0; else mx = 0; }
        const s = ev.altKey ? { dx: 0, dy: 0 } : snapMove({ l: from.l + mx, r: from.r + mx, t: from.t + my, b: from.b + my }, others, p);
        setGuides({ v: s.v, h: s.h });
        live(Object.fromEntries(mine.map((x) => [x.k, { x: round(x.x + ((mx + s.dx) / p.w) * 100), y: round(x.y + ((my + s.dy) / p.h) * 100) }])));
      } else if (kind === 'rotate') {
        const rot = snapAngle((Math.atan2(ev.clientY - origin.top - cy, ev.clientX - origin.left - cx) * 180) / Math.PI - 90);
        setGuides({ angle: Math.round(rot) });
        live({ [b.k]: { rot } });
      } else {
        live({ [b.k]: resizeBox(b, kind, { px: ev.clientX - origin.left - grab.x, py: ev.clientY - origin.top - grab.y, h, page: p }) });
      }
    }, (cancel) => {
      setGesturing(false);
      setGuides({});
      if (cancel) { if (g.moved) setLive(start); return; }
      if (g.moved) remember(start);
      else if (kind === 'move' && was) { if (keys.length > 1) setSel([b.k]); else startEdit(b.k); }
    });
  };

  const startMarquee = (e) => {
    setContext(null);
    if (e.target.closest('.sk-ed-menu, .sk-ed-foot, .sk-ed-context')) return;
    const add = e.shiftKey ? keys : [], on = !e.button && e.target.closest('.sk-ed-box.is-locked')?.dataset.box;
    if (!add.length) deselect();
    if (on && !add.length) setSel([on]);
    if (e.pointerType === 'touch' || e.button || !pageRef.current) return;
    const o = pageRef.current.getBoundingClientRect();
    const rects = doc.layout.filter((b) => pageOf(b) === page && !b.lock).map((b) => [b.k, rectOf(b)]);
    track((ev) => {
      const m = {
        l: Math.min(e.clientX, ev.clientX) - o.left, r: Math.max(e.clientX, ev.clientX) - o.left,
        t: Math.min(e.clientY, ev.clientY) - o.top, b: Math.max(e.clientY, ev.clientY) - o.top,
      };
      if (m.r - m.l < 4 && m.b - m.t < 4) return;
      setMarquee(m);
      setSel([...new Set([...add, ...rects.filter(([, r]) => r.l < m.r && r.r > m.l && r.t < m.b && r.b > m.t).map(([k]) => k)])]);
    }, () => setMarquee(null));
  };

  // Shapes, text and photos dragged from the panel, or image files from the computer.
  const onDrop = (e) => {
    const raw = e.dataTransfer.getData(DRAG_TYPE), file = [...e.dataTransfer.files].find((f) => f.type.startsWith('image/'));
    if (!raw && !file) return;
    e.preventDefault();
    const o = pageRef.current.getBoundingClientRect();
    const at = { x: round(Math.min(100, Math.max(0, ((e.clientX - o.left) / o.width) * 100))), y: round(Math.min(100, Math.max(0, ((e.clientY - o.top) / o.height) * 100))) };
    if (file) { upload(file, at); return; }
    const item = JSON.parse(raw);
    if (item.shape) addShape(item.shape, at);
    else if (item.asset) addPhoto(item.asset, at);
    else addText(item.text, item.style, at);
  };

  // ---- keyboard and clipboard ----------------------------------------------------
  const handlers = useRef({});
  handlers.current = {
    key: (e) => {
      if (!doc || isTyping(e.target)) return;
      if (preview) { if (e.key === 'Escape') setPreview(false); return; }
      const mod = e.ctrlKey || e.metaKey, key = e.key.toLowerCase();
      const run = (fn) => { e.preventDefault(); fn(); };
      if (mod) {
        if (key === 'z') run(e.shiftKey ? redo : undo);
        else if (key === 'y') run(redo);
        else if (key === 's') run(() => save().catch(() => {}));
        else if (key === 'a') run(() => setSel(doc.layout.filter((b) => pageOf(b) === page && !b.lock).map((b) => b.k)));
        else if (key === '=' || key === '+') run(() => setZoom((z) => clampZoom(z * 1.25)));
        else if (key === '-') run(() => setZoom((z) => clampZoom(z / 1.25)));
        else if (key === '0') run(() => setZoom(1));
        else if (!keys.length) return;
        else if (key === 'd') run(() => duplicate(keys));
        else if (key === ']' || key === '}') run(() => layer(keys, e.altKey ? 'top' : 'up'));
        else if (key === '[' || key === '{') run(() => layer(keys, e.altKey ? 'bottom' : 'down'));
        else if (key === 'b' && textBoxes.length) run(() => styleText({ bold: !textBoxes[0].bold }));
        else if (key === 'i' && textBoxes.length) run(() => styleText({ italic: !textBoxes[0].italic }));
        else if (key === 'u' && textBoxes.length) run(() => styleText({ u: !textBoxes[0].u }));
        return;
      }
      if (e.altKey || e.target.closest?.('button, a, summary, input') && ['Enter', ' '].includes(e.key)) return;
      if (e.key === 'Escape') { setContext(null); setSel([]); return; }
      if (key === 't') run(() => addText('Your text'));
      else if (key === 'r') run(() => addShape('square'));
      else if (key === 'c') run(() => addShape('circle'));
      else if (key === 'l') run(() => addShape('line'));
      else if (!keys.length) return;
      else if (e.key === 'Delete' || e.key === 'Backspace') run(() => removeKeys(keys));
      else if (e.key === 'Enter' && box) run(() => startEdit(box.k));
      else if (e.key.startsWith('Arrow') && e.target.type !== 'range') {
        const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], step = e.shiftKey ? 2 : 0.25;
        if (d && !locked) run(() => patch(keys, (b) => ({ x: round(b.x + d[0] * step), y: round(b.y + d[1] * step) }), 'nudge'));
      }
    },
    copy: (e) => {
      if (!doc || preview || isTyping(e.target) || !keys.length) return;
      e.preventDefault();
      const items = pickBoxes(doc.layout, doc.fields, keys);
      const text = items.map((i) => i.text).filter(Boolean).join('\n') || 'SK design item';
      clipRef.current = { items, text, times: 0 };
      e.clipboardData.setData('text/plain', text);
      if (e.type === 'cut') { removeKeys(keys); clipRef.current.times = -1; }
    },
    paste: (e) => {
      if (!doc || preview || isTyping(e.target)) return;
      const file = [...e.clipboardData.files].find((f) => f.type.startsWith('image/')), text = e.clipboardData.getData('text/plain').trim();
      if (!file && !text) return;
      e.preventDefault();
      const clip = clipRef.current;
      if (file) upload(file);
      else if (clip && clip.text.trim() === text) { clip.times += 1; paste(clip.items, clip.times * 3); }
      else addText(text);
    },
  };
  useEffect(() => {
    const onKey = (e) => handlers.current.key(e), onCopy = (e) => handlers.current.copy(e), onPaste = (e) => handlers.current.paste(e);
    window.addEventListener('keydown', onKey);
    document.addEventListener('copy', onCopy); document.addEventListener('cut', onCopy); document.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('copy', onCopy); document.removeEventListener('cut', onCopy); document.removeEventListener('paste', onPaste);
    };
  }, []);

  if (line === undefined || (line && !doc)) return <div className="sk-ed is-loading" aria-busy="true"><div className="sk-store-skeleton tall" /></div>;
  if (line === null) return <div className="sk-store"><main className="sk-store-main"><div className="sk-store-empty"><p>This item is no longer in your cart.</p><Link to="/cart" className="sk-store-btn">Back to cart</Link></div></main></div>;

  const product = line.product;
  const shownPage = Math.min(page, doc.pages.length - 1);
  const pageW = Math.round(fit.w * zoom), pageH = Math.round(fit.h * zoom);

  // Leaving always stores the design first. "Save" also stores quantity and options.
  const leave = async (withOptions) => {
    if (editing) editRef.current?.blur();
    setState({ busy: true, error: '' });
    try {
      await save(withOptions ? optionsBody(product, options) : undefined);
      if (withOptions) trackAnalyticsEvent('personalise_done', { productId: product.productUuid });
      navigate('/cart');
    } catch (err) {
      setState({ busy: false, error: shopMessage(err, 'Could not save. Please try again.') });
    }
  };
  const goBack = (e) => {
    if (!isDirty() && !editing) return;
    e.preventDefault();
    if (state.error && window.confirm('Your latest changes are not saved. Leave anyway?')) { open(docRef.current); navigate('/cart'); return; }
    leave(false);
  };
  const changePages = (next, to) => { if (next) { commit(next); setSel([]); setPage(to); } };

  const ed = {
    doc, page: shownPage, sel: keys, setSel, boxes, commit, patch, styleText, images, photos, aspect, fieldSet, fonts, fontOf, labelOf, full, uploading,
    addText, addShape, addPhoto, addQr: more ? addQr : null, upload, addBack, setField, resetText, align, layer,
  };
  const pickPanel = (id) => setPanel((cur) => (cur === id && phone ? '' : id));
  const langButtons = (cls) => (
    <div className={'sk-ed-langs ' + cls} role="radiogroup" aria-label="Language">
      {LANGS.map(([code, label, glyph]) => (
        <button type="button" key={code} role="radio" aria-checked={doc.language === code} className={doc.language === code ? 'is-active' : ''} title={label}
          onClick={() => commit({ ...doc, language: code })}><b>{glyph}</b><span>{label}</span></button>
      ))}
    </div>
  );

  // Photos have no colour of their own; everything else is recoloured together.
  const colored = boxes.length ? boxes.filter((b) => !['image', 'qr'].includes(b.t)) : doc.layout.filter((b) => !isMedia(b));
  const boxColor = colored[0]?.color || '#202020';
  const used = [...new Set(doc.layout.filter((b) => !['image', 'qr'].includes(b.t)).map((b) => b.color || '#202020'))].slice(0, 12);
  const renderPanel = (id) => {
    switch (id) {
      case 'design': return <DesignPanel ed={ed} />;
      case 'elements': return <ElementsPanel ed={ed} />;
      case 'text': return <TextPanel ed={ed} languages={langButtons('is-row')} />;
      case 'photos': return <PhotosPanel ed={ed} />;
      case 'layers': return <LayersPanel ed={ed} />;
      case 'fonts': return <FontsPanel ed={ed} sample={SAMPLE[doc.language]} />;
      case 'effects': return <EffectsPanel ed={ed} />;
      case 'adjust': return <AdjustPanel ed={ed} />;
      case 'color': return (
        <>
          {!boxes.length && <p className="sk-muted sk-ed-note">Nothing selected, so the colour changes all text.</p>}
          <Swatches label="Colour" value={boxColor} used={used} onChange={(color, dragging) => patch(colored.map((b) => b.k), { color }, dragging && 'color')} />
        </>
      );
      case 'size': return <Slider label="Size" min={1} max={40} step={0.1} value={textBoxes[0].size} onChange={(size) => styleText({ size }, 'size')} />;
      case 'language': return langButtons('');
      case 'details': return <ProductOptions product={product} value={options} onChange={setOptions} />;
      case 'check': return (
        <>
          <CheckList result={check} onShow={(i) => { goPage(i.page); setSel(i.keys); if (phone) setPanel(''); }} />
          <button type="button" className="sk-ed-wide" onClick={checkAgain}>Check again</button>
          <p className="sk-muted sk-ed-note">This check finds common problems. It does not make the design ready for print: our designer prepares the print file and you approve a proof first.</p>
        </>
      );
      case 'notes': return (
        <label className="sk-store-field">Anything our designer should know
          <textarea rows={5} maxLength={1000} value={doc.notes} onChange={(e) => commit({ ...doc, notes: e.target.value }, 'notes')} placeholder="Colours, photo to use, deadline…" />
        </label>
      );
      default: return null;
    }
  };
  const shownPanel = (NEEDS_TEXT.includes(panel) && !textBoxes.length) || (NEEDS_BOX.includes(panel) && !boxes.length) ? '' : panel;

  // Toolbar for the selection: above the page on desktop, the bottom bar on phones.
  const Tool = ({ icon, label, name = label, on, active, ...props }) => (
    <button type="button" className={'sk-ed-tb' + (active ? ' is-active' : '') + (on ? ' is-on' : '')} aria-label={name} title={name} aria-pressed={on} {...props}>
      {icon}{phone && <span>{label}</span>}
    </button>
  );
  const panelTool = (id, label, icon, name) => Tool({ icon, label, name, active: shownPanel === id, onClick: () => pickPanel(id) });
  const lead = textBoxes[0];
  const AlignIcon = ALIGN_ICON[lead?.align || 'center'];
  const sizeStep = (d) => patch(textBoxes.map((b) => b.k), (b) => ({ size: round(b.size + d) }), 'size');
  const onlyText = textBoxes.length > 0 && !mediaBoxes.length;
  const tools = boxes.length > 0 && (
    <>
      {phone && box && !isMedia(box) && Tool({ icon: <FaPen aria-hidden="true" />, label: 'Edit', onClick: () => startEdit(box.k), disabled: box.lock })}
      {lead && (phone ? panelTool('fonts', 'Font', <FaFont aria-hidden="true" />) : (
        <button type="button" className={'sk-ed-tb sk-ed-fontbtn' + (shownPanel === 'fonts' ? ' is-active' : '')} onClick={() => pickPanel('fonts')}>
          <span style={{ fontFamily: `"${fontOf(lead)}", serif` }}>{fontOf(lead)}</span><FaChevronDown aria-hidden="true" />
        </button>
      ))}
      {lead && (phone ? panelTool('size', 'Size ' + Math.round(lead.size * 10), <FaTextHeight aria-hidden="true" />) : (
        <div className="sk-ed-stepper" role="group" aria-label="Font size">
          <button type="button" onClick={() => sizeStep(-0.5)} aria-label="Smaller text"><FaMinus aria-hidden="true" /></button>
          <input aria-label="Font size" inputMode="decimal" value={Math.round(lead.size * 10)} onChange={(e) => { const n = Number(e.target.value); if (n > 0) styleText({ size: n / 10 }, 'size'); }} />
          <button type="button" onClick={() => sizeStep(0.5)} aria-label="Bigger text"><FaPlus aria-hidden="true" /></button>
        </div>
      ))}
      {colored.length > 0 && panelTool('color', 'Colour', lead ? <span className="sk-ed-a" style={{ '--c': boxColor }}>A</span> : <span className="sk-ed-dot" style={{ background: boxColor }} />)}
      {onlyText && (
        <>
          {Tool({ icon: <FaBold aria-hidden="true" />, label: 'Bold', on: lead.bold, onClick: () => styleText({ bold: !lead.bold }) })}
          {Tool({ icon: <FaItalic aria-hidden="true" />, label: 'Italic', on: lead.italic, onClick: () => styleText({ italic: !lead.italic }) })}
          {Tool({ icon: <FaUnderline aria-hidden="true" />, label: 'Underline', on: Boolean(lead.u), onClick: () => styleText({ u: !lead.u }) })}
          {script === 'latin' && Tool({ icon: <b aria-hidden="true">aA</b>, label: 'Capitals', on: Boolean(lead.caps), onClick: () => styleText({ caps: !lead.caps }) })}
          {Tool({ icon: <AlignIcon aria-hidden="true" />, label: 'Align', name: 'Alignment: ' + lead.align, onClick: () => styleText({ align: NEXT_ALIGN[lead.align] }) })}
          {panelTool('effects', 'Effects', <FaMagic aria-hidden="true" />)}
        </>
      )}
      {box && isMedia(box) && box.t !== 'qr' && !shapeOf(box.s).line && Tool({ icon: <FaArrowsAltH aria-hidden="true" />, label: 'Flip', on: Boolean(box.flip), onClick: () => patch(keys, { flip: !box.flip }) })}
      {panelTool('adjust', 'Adjust', <FaSlidersH aria-hidden="true" />, 'Adjust: transparency, spacing, border')}
      <span className="sk-ed-sep" aria-hidden="true" />
      {panelTool('layers', 'Position', <FaLayerGroup aria-hidden="true" />)}
      {Tool({ icon: locked ? <FaLock aria-hidden="true" /> : <FaLockOpen aria-hidden="true" />, label: locked ? 'Unlock' : 'Lock', on: locked, onClick: () => patch(keys, { lock: !locked }) })}
      {phone && Tool({ icon: <FaCopy aria-hidden="true" />, label: 'Copy', disabled: full, onClick: () => duplicate(keys) })}
      {phone && Tool({ icon: <FaTrashAlt aria-hidden="true" />, label: 'Delete', disabled: locked, onClick: () => removeKeys(keys) })}
    </>
  );

  const contextItems = context && (keys.length ? [
    ['Duplicate', 'Ctrl+D', () => duplicate(keys), full], ['Delete', 'Del', () => removeKeys(keys), locked],
    [locked ? 'Unlock' : 'Lock', '', () => patch(keys, { lock: !locked })],
    ['Bring forward', 'Ctrl+]', () => layer(keys, 'up')], ['Bring to front', 'Ctrl+Alt+]', () => layer(keys, 'top')],
    ['Send backward', 'Ctrl+[', () => layer(keys, 'down')], ['Send to back', 'Ctrl+Alt+[', () => layer(keys, 'bottom')],
  ] : [
    ['Add text', 'T', () => addText('Your text'), full], ['Add rectangle', 'R', () => addShape('square'), full],
    ['Select all', 'Ctrl+A', () => setSel(doc.layout.filter((b) => pageOf(b) === shownPage && !b.lock).map((b) => b.k))],
  ]);

  const pageProps = { doc, images, photos, fontOf, aspect };
  return (
    <div className={'sk-ed' + (shownPanel ? ' has-panel' : '') + (boxes.length ? ' has-selection' : '')}>
      <header className="sk-ed-top">
        <Link to="/cart" className="sk-ed-back" aria-label="Back to cart" onClick={goBack}><FaArrowLeft aria-hidden="true" /><span>Cart</span></Link>
        <div className="sk-ed-history">
          <button type="button" onClick={undo} disabled={!hist.past.length} aria-label="Undo" title="Undo (Ctrl+Z)"><FaUndo aria-hidden="true" /></button>
          <button type="button" onClick={redo} disabled={!hist.future.length} aria-label="Redo" title="Redo (Ctrl+Shift+Z)"><FaRedo aria-hidden="true" /></button>
        </div>
        <span className={'sk-ed-status is-' + status} role="status">{STATUS[status]}</span>
        <h1 title={product.title}>{product.title}</h1>
        <button type="button" className="sk-ed-preview" onClick={() => { if (editing) editRef.current?.blur(); setPreview(true); }} aria-label="Preview"><FaEye aria-hidden="true" /><span>Preview</span></button>
        <button type="button" className="sk-ed-save" disabled={state.busy} onClick={() => leave(true)}>{state.busy ? 'Saving…' : 'Save'}</button>
      </header>

      {!phone && (
        <div className="sk-ed-ctx" role="toolbar" aria-label={boxes.length ? 'Selection tools' : 'Page tools'}>
          {boxes.length ? tools : (
            <>
              <button type="button" className={'sk-ed-tb' + (shownPanel === 'fonts' ? ' is-active' : '')} onClick={() => pickPanel('fonts')}><FaFont aria-hidden="true" /><span>Font for all text</span></button>
              <button type="button" className={'sk-ed-tb' + (shownPanel === 'color' ? ' is-active' : '')} onClick={() => pickPanel('color')}><span className="sk-ed-dot" style={{ background: boxColor }} /><span>Colour for all text</span></button>
              <span className="sk-ed-sep" aria-hidden="true" />
              {langButtons('is-inline')}
            </>
          )}
        </div>
      )}

      <nav className={'sk-ed-rail' + (phone && boxes.length ? ' is-context' : '')} aria-label={phone && boxes.length ? 'Selection tools' : 'Tools'}>
        {phone && boxes.length ? (
          <>
            <button type="button" className="sk-ed-tb sk-ed-done" onClick={deselect} aria-label="Done"><FaCheck aria-hidden="true" /><span>Done</span></button>
            {tools}
          </>
        ) : (
          <>
            {SIDE_TOOLS.filter(([id]) => more || id !== 'check').map(([id, label, Icon]) => (
              <button type="button" key={id} aria-pressed={shownPanel === id} className={shownPanel === id ? 'is-active' : ''} onClick={() => pickPanel(id)}>
                <Icon aria-hidden="true" /><span>{label}</span>
              </button>
            ))}
            {phone && (
              <button type="button" aria-pressed={shownPanel === 'language'} className={shownPanel === 'language' ? 'is-active' : ''} onClick={() => pickPanel('language')}>
                <FaLanguage aria-hidden="true" /><span>Language</span>
              </button>
            )}
          </>
        )}
      </nav>

      {shownPanel && (
        <aside className="sk-ed-panel" aria-label={PANEL_TITLES[shownPanel]}>
          <div className="sk-ed-panel-head">
            <h2>{PANEL_TITLES[shownPanel]}</h2>
            <button type="button" className="sk-ed-close" onClick={() => setPanel('')} aria-label="Close panel"><FaTimes aria-hidden="true" /></button>
          </div>
          <div className="sk-ed-panel-body">{renderPanel(shownPanel)}</div>
        </aside>
      )}

      <main className="sk-ed-canvas" ref={canvasRef} onPointerDown={startMarquee} onDrop={onDrop}
        onDragOver={(e) => { if ([DRAG_TYPE, 'Files'].some((t) => e.dataTransfer.types.includes(t))) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } }}
        onContextMenu={(e) => {
          if (phone || editing) return;
          e.preventDefault();
          const k = e.target.closest('[data-box]')?.dataset.box;
          if (k && !keys.includes(k)) setSel([k]);
          setContext({ left: Math.min(e.clientX, window.innerWidth - 230), top: Math.min(e.clientY, window.innerHeight - 270) });
        }}>
        <div className="sk-ed-stage" style={{ width: pageW, height: pageH }}>
          <div className="sk-ed-page" ref={pageRef} style={{ width: pageW, height: pageH }} aria-label={`Page ${shownPage + 1}`} lang={doc.language}>
            <PageBackground page={doc.pages[shownPage]} images={images} />
            <div className="sk-ed-clip">
            {doc.layout.filter((b) => pageOf(b) === shownPage).map((b) => {
              const isSel = keys.includes(b.k), isEdit = editing === b.k;
              return (
                <div key={b.k} data-box={b.k} aria-label={isMedia(b) ? (b.t === 'image' ? 'Photo' : b.t === 'qr' ? 'Location QR code' : shapeOf(b.s).label) : labelOf(b.k)}
                  className={'sk-ed-box' + (b.t ? ' is-media' : '') + (isSel ? ' is-selected' : '') + (isEdit ? ' is-editing' : '') + (b.lock ? ' is-locked' : '')}
                  style={boxStyle(b)} onPointerDown={(e) => startGesture(e, 'move', b)} onDoubleClick={() => startEdit(b.k)}>
                  {isEdit ? (
                    <div ref={editRef} className="sk-ed-box-text" style={textStyle(b, fontOf(b))} contentEditable suppressContentEditableWarning spellCheck={false} lang={doc.language}
                      role="textbox" aria-multiline="true" aria-label={labelOf(b.k)} onPointerDown={(e) => e.stopPropagation()}
                      onInput={(e) => {
                        const v = e.currentTarget.innerText.replace(/\n$/, '').slice(0, 600);
                        setLive({ ...docRef.current, fields: { ...docRef.current.fields, [b.k]: v } });
                      }}
                      onKeyDown={(e) => { if (e.key === 'Escape') e.currentTarget.blur(); }}
                      onPaste={(e) => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); }}
                      onBlur={finishEdit} />
                  ) : <BoxContent box={b} text={doc.fields[b.k]} font={fontOf(b)} placeholder={labelOf(b.k)} photos={photos} />}
                </div>
              );
            })}
            </div>
            {/* Handles sit above every layer, so they work on items behind others or past the edge. */}
            {box && !editing && (
              <div className="sk-ed-handles" style={{ ...boxStyle(box), height: isMedia(box) ? `${box.h}cqw` : textH }}>
                {!box.lock && CORNERS.map((c) => <span key={c} className={'sk-ed-h is-' + c} onPointerDown={(e) => startGesture(e, c, box)} aria-hidden="true" />)}
                {!box.lock && (isMedia(box) ? ['w', 'e', 'n', 's'] : ['w', 'e']).map((c) => <span key={c} className={'sk-ed-h is-side is-' + c} onPointerDown={(e) => startGesture(e, c, box)} aria-hidden="true" />)}
                {!box.lock && <span className="sk-ed-rot" onPointerDown={(e) => startGesture(e, 'rotate', box)} aria-hidden="true"><FaRedo /></span>}
              </div>
            )}
            {guides.v != null && <i className="sk-ed-guide is-v" style={{ left: guides.v }} aria-hidden="true" />}
            {guides.h != null && <i className="sk-ed-guide is-h" style={{ top: guides.h }} aria-hidden="true" />}
            {guides.angle != null && box && <span className="sk-ed-angle" style={{ left: `${box.x}%`, top: `${box.y}%` }}>{guides.angle}°</span>}
            {marquee && <i className="sk-ed-marquee" style={{ left: marquee.l, top: marquee.t, width: marquee.r - marquee.l, height: marquee.b - marquee.t }} aria-hidden="true" />}
            {menuPos && boxes.length > 0 && (
              <div className="sk-ed-menu" style={menuPos} role="toolbar" aria-label="Quick actions" onPointerDown={(e) => e.stopPropagation()}>
                {locked
                  ? <button type="button" onClick={() => patch(keys, { lock: false })} aria-label="Unlock" title="Unlock"><FaLock aria-hidden="true" /></button>
                  : (
                    <>
                      {box && !isMedia(box) && <button type="button" onClick={() => startEdit(box.k)} aria-label="Edit text" title="Edit text"><FaPen aria-hidden="true" /></button>}
                      <button type="button" onClick={() => duplicate(keys)} disabled={full} aria-label="Duplicate" title="Duplicate (Ctrl+D)"><FaCopy aria-hidden="true" /></button>
                      <button type="button" onClick={() => removeKeys(keys)} aria-label="Delete" title="Delete"><FaTrashAlt aria-hidden="true" /></button>
                    </>
                  )}
              </div>
            )}
          </div>
        </div>
      </main>

      <footer className="sk-ed-foot">
        <div className="sk-ed-pages" role="group" aria-label="Pages">
          {doc.pages.map((p, i) => (
            <button type="button" key={i} className={i === shownPage ? 'is-active' : ''} aria-current={i === shownPage ? 'page' : undefined} aria-label={`Page ${i + 1}`} onClick={() => goPage(i)}>
              {phone ? i + 1 : <><PrintPage {...pageProps} index={i} /><small>{i + 1}</small></>}
            </button>
          ))}
          {doc.pages.length < MAX_PAGES && (
            <>
              <button type="button" className="is-add" onClick={() => changePages(addPage(doc, shownPage), shownPage + 1)} aria-label="Add page" title="Add page"><FaPlus aria-hidden="true" /></button>
              <button type="button" className="is-add" onClick={() => changePages(addPage(doc, shownPage, true), shownPage + 1)} aria-label="Duplicate page" title="Duplicate page"><FaClone aria-hidden="true" /></button>
            </>
          )}
          {doc.pages.length > 1 && <button type="button" className="is-add" onClick={() => changePages(removePage(doc, shownPage), Math.max(0, shownPage - 1))} aria-label="Delete page" title="Delete page"><FaTrashAlt aria-hidden="true" /></button>}
        </div>
        <div className="sk-ed-zoom" role="group" aria-label="Zoom">
          <button type="button" onClick={() => setZoom((z) => clampZoom(z / 1.25))} disabled={zoom <= 0.25} aria-label="Zoom out"><FaMinus aria-hidden="true" /></button>
          {!phone && <input type="range" min={25} max={500} value={Math.round(zoom * 100)} onChange={(e) => setZoom(Number(e.target.value) / 100)} aria-label="Zoom" />}
          <span>{Math.round(zoom * 100)}%</span>
          <button type="button" onClick={() => setZoom((z) => clampZoom(z * 1.25))} disabled={zoom >= 5} aria-label="Zoom in"><FaPlus aria-hidden="true" /></button>
          <button type="button" onClick={() => setZoom(1)} aria-label="Fit to screen" title="Fit to screen (Ctrl+0)"><FaExpand aria-hidden="true" /></button>
        </div>
      </footer>

      {measure}
      {state.error && (
        <p role="alert" className="sk-ed-msg">{state.error}<button type="button" onClick={() => setState({ busy: false, error: '' })} aria-label="Dismiss"><FaTimes aria-hidden="true" /></button></p>
      )}
      {context && (
        <ul className="sk-ed-context" role="menu" style={context} onPointerDown={(e) => e.stopPropagation()}>
          {contextItems.map(([label, key, run, disabled]) => (
            <li key={label} role="none"><button type="button" role="menuitem" disabled={disabled} onClick={() => { setContext(null); run(); }}>{label}<kbd>{key}</kbd></button></li>
          ))}
        </ul>
      )}
      {preview && (
        <div className="sk-ed-show" role="dialog" aria-modal="true" aria-label="Preview">
          <button type="button" className="sk-ed-close" autoFocus onClick={() => setPreview(false)} aria-label="Close preview"><FaTimes aria-hidden="true" /></button>
          {more && check?.items.some((i) => i.level === 'fix') && <p className="sk-ed-show-note">{check.items.filter((i) => i.level === 'fix').length} things to fix. <button type="button" onClick={() => { setPreview(false); setPanel('check'); }}>See the list</button></p>}
          <div className="sk-ed-show-pages">
            {doc.pages.map((_, i) => <div key={i} style={{ width: `min(88vw, ${Math.round(78 * aspect)}vh)` }}><PrintPage {...pageProps} index={i} small={false} /></div>)}
          </div>
        </div>
      )}
    </div>
  );
}

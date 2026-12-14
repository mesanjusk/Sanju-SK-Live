import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  FaAlignCenter, FaAlignLeft, FaAlignRight, FaArrowLeft, FaBold, FaCheck, FaChevronDown, FaCopy, FaExpand, FaFont,
  FaItalic, FaLanguage, FaLevelDownAlt, FaLevelUpAlt, FaListOl, FaMinus, FaPalette, FaPen, FaPlus, FaRedo, FaStickyNote,
  FaTextHeight, FaThLarge, FaTimes, FaTrashAlt, FaUndo,
} from 'react-icons/fa';
import { FONTS, googleFontsHref } from '../studio/fonts.mjs';
import {
  MAX_BOXES, clampBox, defaultLayout, duplicateBox, initialLayout, moveLayer, nextTextKey, snapAngle, snapPoint,
} from '../studio/printLayout.mjs';
import ProductOptions, { defaultOptions, optionsBody } from '../components/store/ProductOptions';
import { shopApi, shopMessage } from '../components/store/shopApi';
import '../components/store/store.css';

// Customer print editor for one cart line, laid out like a drag-and-drop
// design editor. Every piece of wording is a text box on the page: click to
// select, drag to move, corner handles to resize, the round handle to
// rotate, double-click (or tap again) to type on the design. A toolbar for
// the selected text sets font, size, colour, bold, italic, alignment and
// layer order. Undo / redo, zoom and keyboard shortcuts work as in other
// editors. Our studio uses the saved wording and layout to prepare the
// artwork and sends a proof before printing.
const FIELD_SETS = {
  wedding_card: [
    ['brideName', 'Bride name'], ['groomName', 'Groom name'],
    ['brideFamily', "Bride's family"], ['groomFamily', "Groom's family"],
    ['eventDate', 'Wedding date and time'], ['venue', 'Venue'],
    ['message', 'Other wording (functions, invitees, RSVP)', 'long'],
  ],
  default: [
    ['mainText', 'Main text (name or business)'], ['subText', 'Second line (tagline or service)'],
    ['contact', 'Phone, address or website'], ['message', 'Any other wording', 'long'],
  ],
};
const COLORS = [
  '#202020', '#545454', '#737373', '#ffffff', '#8b0000', '#e60023', '#ff6f61', '#ff9f1c',
  '#b8860b', '#d4af37', '#0b6e4f', '#2e8b57', '#1f3a93', '#3d7bf7', '#00a3ad', '#6a1b9a', '#c2185b', '#5d4037',
];
const LANGS = [['en', 'English', 'Aa'], ['hi', 'हिन्दी', 'अ'], ['mr', 'मराठी', 'म']];
const SAMPLE = { en: 'Your wording', hi: 'शुभ विवाह', mr: 'शुभ विवाह' };
const ADD_TEXT = [
  ['heading', 'Add a heading', { size: 8, bold: true }],
  ['subheading', 'Add a subheading', { size: 5, bold: true }],
  ['body', 'Add a little bit of body text', { size: 3.2, bold: false }],
];
const SIDE_TOOLS = [
  ['design', 'Design', FaThLarge], ['text', 'Text', FaFont], ['details', 'Details', FaListOl], ['notes', 'Notes', FaStickyNote],
];
const PANEL_TITLES = { design: 'Design', text: 'Text', details: 'Quantity and options', notes: 'Notes for our designer', fonts: 'Font', color: 'Text colour', size: 'Font size', language: 'Language' };
const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];
const ALIGN_ICON = { left: FaAlignLeft, center: FaAlignCenter, right: FaAlignRight };
const NEXT_ALIGN = { left: 'center', center: 'right', right: 'left' };
const PHONE = '(max-width: 819px)';

function usePreviewFonts(families) {
  useEffect(() => {
    const href = googleFontsHref(families);
    if (!href || document.querySelector(`link[data-sk-fonts="${href}"]`)) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet'; link.href = href; link.dataset.skFonts = href;
    document.head.appendChild(link);
  }, [families]);
}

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

const isTyping = (el) => el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
const round = (n) => Math.round(n * 100) / 100;
const fieldSetOf = (line) => FIELD_SETS[line?.product?.kind] || FIELD_SETS.default;

export default function PrintStudio() {
  const { cartItemUuid } = useParams();
  const navigate = useNavigate();
  const phone = usePhone();
  const [line, setLine] = useState(undefined);
  const [options, setOptions] = useState(null);
  const [doc, setDoc] = useState(null);
  const [hist, setHist] = useState({ past: [], future: [] });
  const [selected, setSelected] = useState('');
  const [editing, setEditing] = useState('');
  const [panel, setPanel] = useState(() => (typeof window !== 'undefined' && window.matchMedia(PHONE).matches ? '' : 'text'));
  const [zoom, setZoom] = useState(1);
  const [fit, setFit] = useState({ w: 0, h: 0 });
  const [aspect, setAspect] = useState(3 / 4);
  const [guides, setGuides] = useState({ v: false, h: false, angle: null });
  const [gesturing, setGesturing] = useState(false);
  const [menuPos, setMenuPos] = useState(null);
  const [state, setState] = useState({ busy: false, error: '' });

  const docRef = useRef(null);
  const mergeRef = useRef('');
  const gestureRef = useRef(null);
  const editStartRef = useRef(null);
  const editRef = useRef(null);
  const pageRef = useRef(null);
  const canvasRef = useRef(null);
  docRef.current = doc;
  const histRef = useRef(hist);
  histRef.current = hist;

  useEffect(() => {
    let live = true;
    shopApi.item(cartItemUuid).then((row) => {
      if (!live) return;
      const p = row.print || {};
      setLine(row);
      setOptions(defaultOptions(row.product, row.options));
      setDoc({
        fields: p.fields || {}, language: p.language || 'en', notes: p.notes || '', imageIndex: p.imageIndex || 0,
        layout: initialLayout(p.layout, fieldSetOf(row), { font: p.font || '', color: p.color || '#202020' }),
      });
    }).catch(() => live && setLine(null));
    return () => { live = false; };
  }, [cartItemUuid]);

  const script = doc?.language && doc.language !== 'en' ? 'devanagari' : 'latin';
  const fonts = useMemo(() => FONTS.filter((f) => f.script === script).map((f) => f.family), [script]);
  usePreviewFonts(fonts);
  const fontOf = useCallback((box) => (fonts.includes(box?.font) ? box.font : fonts[0]), [fonts]);

  // ---- history -----------------------------------------------------------
  // commit() records an undo step. Typing or sliding on the same thing in one
  // burst (same merge key) is a single step, as in other editors.
  const commit = useCallback((next, merge = '') => {
    const prev = docRef.current;
    if (!(merge && merge === mergeRef.current)) setHist((h) => ({ past: [...h.past.slice(-79), prev], future: [] }));
    mergeRef.current = merge;
    docRef.current = next;
    setDoc(next);
  }, []);
  const pushSnapshot = useCallback((snapshot) => {
    mergeRef.current = '';
    setHist((h) => ({ past: [...h.past.slice(-79), snapshot], future: [] }));
  }, []);
  const undo = useCallback(() => {
    const h = histRef.current;
    if (!h.past.length) return;
    const prev = h.past[h.past.length - 1];
    setHist({ past: h.past.slice(0, -1), future: [docRef.current, ...h.future] });
    mergeRef.current = '';
    docRef.current = prev;
    setDoc(prev);
  }, []);
  const redo = useCallback(() => {
    const h = histRef.current;
    if (!h.future.length) return;
    const [next, ...rest] = h.future;
    setHist({ past: [...h.past, docRef.current], future: rest });
    mergeRef.current = '';
    docRef.current = next;
    setDoc(next);
  }, []);

  const updateBox = useCallback((k, patch, merge) => {
    const d = docRef.current;
    commit({ ...d, layout: d.layout.map((b) => (b.k === k ? clampBox({ ...b, ...patch }) : b)) }, merge);
  }, [commit]);
  const liveBox = (k, patch) => {
    const d = docRef.current;
    const next = { ...d, layout: d.layout.map((b) => (b.k === k ? clampBox({ ...b, ...patch }) : b)) };
    docRef.current = next;
    setDoc(next);
  };

  // ---- page size: fit the canvas, then zoom -------------------------------
  useLayoutEffect(() => {
    const el = canvasRef.current;
    if (!el) return undefined;
    const measure = () => {
      const pad = phone ? 28 : 72;
      const w = Math.max(120, el.clientWidth - pad), h = Math.max(120, el.clientHeight - pad - (phone ? 0 : 36));
      const width = Math.min(w, h * aspect);
      setFit({ w: Math.floor(width), h: Math.floor(width / aspect) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [aspect, phone, line, doc === null]);

  // Floating quick-action menu above the selected box.
  useLayoutEffect(() => {
    if (!selected || editing || gesturing || !pageRef.current) { setMenuPos(null); return; }
    const el = pageRef.current.querySelector(`[data-box="${selected}"]`);
    if (!el) { setMenuPos(null); return; }
    const page = pageRef.current.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const above = r.top - page.top - 56;
    setMenuPos({ left: r.left - page.left + r.width / 2, top: above > -30 ? above : r.bottom - page.top + 36 });
  }, [selected, editing, gesturing, doc, fit, zoom]);

  // ---- typing on the design ----------------------------------------------
  useEffect(() => {
    if (!editing || !editRef.current) return;
    const el = editRef.current;
    const text = docRef.current.fields[editing] || '';
    el.innerText = text;
    el.focus({ preventScroll: true });
    const range = document.createRange();
    range.selectNodeContents(el);
    if (!text) range.collapse(false);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }, [editing]);

  const startEdit = useCallback((k) => {
    editStartRef.current = docRef.current;
    setSelected(k);
    setEditing(k);
  }, []);
  const finishEdit = () => {
    const start = editStartRef.current;
    editStartRef.current = null;
    if (start && start !== docRef.current) pushSnapshot(start);
    setEditing('');
  };

  const deselect = () => {
    if (editing) editRef.current?.blur();
    setSelected('');
    if (phone && ['fonts', 'color', 'size'].includes(panel)) setPanel('');
  };

  // ---- box actions --------------------------------------------------------
  const removeBox = useCallback((k) => {
    const d = docRef.current;
    const fields = { ...d.fields };
    delete fields[k];
    commit({ ...d, fields, layout: d.layout.filter((b) => b.k !== k) });
    setSelected(''); setEditing('');
  }, [commit]);
  const duplicate = useCallback((k) => {
    const d = docRef.current;
    const out = duplicateBox(d.layout, d.fields, k);
    if (!out) return;
    commit({ ...d, layout: out.layout, fields: out.fields });
    setSelected(out.key);
  }, [commit]);

  // ---- drag, resize and rotate -------------------------------------------
  const startGesture = (e, kind, box) => {
    if (e.button !== undefined && e.button !== 0) return;
    if (kind === 'move' && editing === box.k) return;
    e.preventDefault();
    e.stopPropagation();
    if (editing) editRef.current?.blur();
    const rect = pageRef.current.getBoundingClientRect();
    const cx = rect.left + (box.x / 100) * rect.width, cy = rect.top + (box.y / 100) * rect.height;
    gestureRef.current = {
      kind, k: box.k, box, rect, cx, cy, sx: e.clientX, sy: e.clientY, moved: false,
      wasSelected: selected === box.k, snapshot: docRef.current,
      dist: Math.hypot(e.clientX - cx, e.clientY - cy) || 1,
    };
    setSelected(box.k);
    const move = (ev) => {
      const g = gestureRef.current;
      if (!g) return;
      const dx = ev.clientX - g.sx, dy = ev.clientY - g.sy;
      if (!g.moved && Math.hypot(dx, dy) < 4) return;
      if (!g.moved) { g.moved = true; setGesturing(true); }
      if (g.kind === 'move') {
        const p = snapPoint(g.box.x + (dx / g.rect.width) * 100, g.box.y + (dy / g.rect.height) * 100);
        setGuides({ v: p.guides.v, h: p.guides.h, angle: null });
        liveBox(g.k, { x: round(p.x), y: round(p.y) });
      } else if (g.kind === 'rotate') {
        const rot = snapAngle((Math.atan2(ev.clientY - g.cy, ev.clientX - g.cx) * 180) / Math.PI - 90);
        setGuides({ v: false, h: false, angle: Math.round(rot) });
        liveBox(g.k, { rot });
      } else if (g.kind === 'corner') {
        const f = Math.hypot(ev.clientX - g.cx, ev.clientY - g.cy) / g.dist;
        liveBox(g.k, { size: round(g.box.size * f), w: round(g.box.w * f) });
      } else {
        const r = (-g.box.rot * Math.PI) / 180;
        const lx = (ev.clientX - g.cx) * Math.cos(r) - (ev.clientY - g.cy) * Math.sin(r);
        liveBox(g.k, { w: round(((2 * Math.abs(lx)) / g.rect.width) * 100) });
      }
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      const g = gestureRef.current;
      gestureRef.current = null;
      setGesturing(false);
      setGuides({ v: false, h: false, angle: null });
      if (!g) return;
      if (g.moved) pushSnapshot(g.snapshot);
      else if (g.kind === 'move' && g.wasSelected) startEdit(g.k);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  // ---- keyboard shortcuts --------------------------------------------------
  useEffect(() => {
    const onKey = (e) => {
      if (!docRef.current) return;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (mod && key === 'z' && !isTyping(e.target)) { e.preventDefault(); (e.shiftKey ? redo : undo)(); return; }
      if (mod && key === 'y' && !isTyping(e.target)) { e.preventDefault(); redo(); return; }
      if (isTyping(e.target) || !selected) return;
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeBox(selected); }
      else if (mod && key === 'd') { e.preventDefault(); duplicate(selected); }
      else if (e.key === 'Escape') setSelected('');
      else if (e.key === 'Enter') { e.preventDefault(); startEdit(selected); }
      else if (e.key.startsWith('Arrow')) {
        const box = docRef.current.layout.find((b) => b.k === selected);
        const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
        if (!box || !d) return;
        e.preventDefault();
        const step = e.shiftKey ? 2 : 0.5;
        updateBox(selected, { x: round(box.x + d[0] * step), y: round(box.y + d[1] * step) }, 'nudge:' + selected);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected, undo, redo, removeBox, duplicate, updateBox, startEdit]);

  if (line === undefined || (line && !doc)) return <div className="sk-ed is-loading" aria-busy="true"><div className="sk-store-skeleton tall" /></div>;
  if (line === null) return <div className="sk-store"><main className="sk-store-main"><div className="sk-store-empty"><p>This item is no longer in your cart.</p><Link to="/cart" className="sk-store-btn">Back to cart</Link></div></main></div>;

  const product = line.product;
  const fieldSet = fieldSetOf(line);
  const labelOf = (k) => fieldSet.find(([key]) => key === k)?.[1] || 'Your text';
  const images = (product.images?.length ? product.images : [product.image]).filter(Boolean);
  const image = images[Math.min(doc.imageIndex, images.length - 1)] || '';
  const box = doc.layout.find((b) => b.k === selected) || null;
  const missing = fieldSet.map(([k, label], i) => [k, label, i]).filter(([k]) => !doc.layout.some((b) => b.k === k));
  const full = doc.layout.length >= MAX_BOXES;
  const pageW = Math.round(fit.w * zoom), pageH = Math.round(fit.h * zoom);

  const pickPanel = (id) => setPanel((cur) => (cur === id && phone ? '' : id));
  const setLanguage = (code) => commit({ ...doc, language: code });
  const setField = (k, v) => commit({ ...doc, fields: { ...doc.fields, [k]: v } }, 'field:' + k);
  const styleTarget = (patch) => {
    if (box) updateBox(box.k, patch);
    else commit({ ...doc, layout: doc.layout.map((b) => clampBox({ ...b, ...patch })) });
  };
  const layer = (k, dir) => commit({ ...doc, layout: moveLayer(doc.layout, k, dir) });
  const addText = (style, text) => {
    const k = nextTextKey(doc.layout, doc.fields);
    if (!k || full) return;
    const ref = box || doc.layout[0] || {};
    const offset = (doc.layout.filter((b) => b.k.startsWith('text')).length % 5) * 4;
    commit({
      ...doc,
      fields: { ...doc.fields, [k]: text },
      layout: [...doc.layout, clampBox({ k, x: 50, y: 40 + offset, w: 70, rot: 0, align: 'center', italic: false, font: ref.font || '', color: ref.color || '#202020', ...style })],
    });
    setSelected(k);
    if (phone) setPanel('');
  };
  const addBack = (k, i) => {
    const preset = defaultLayout(fieldSet)[i] || {};
    const ref = doc.layout[0] || {};
    commit({ ...doc, layout: [...doc.layout, clampBox({ ...preset, k, font: ref.font || '', color: ref.color || '' })] });
    setSelected(k);
  };
  const save = async () => {
    if (editing) editRef.current?.blur();
    setState({ busy: true, error: '' });
    const d = docRef.current;
    const layout = d.layout.map((b) => ({ ...b, font: fontOf(b), color: b.color || '#202020' }));
    const fields = Object.fromEntries(layout.map((b) => [b.k, d.fields[b.k] || '']).filter(([, v]) => v.trim()));
    try {
      await shopApi.update(cartItemUuid, {
        ...optionsBody(product, options),
        print: { fields, language: d.language, notes: d.notes, imageIndex: d.imageIndex, layout, font: layout[0]?.font || fonts[0], color: layout[0]?.color || '#202020' },
      });
      navigate('/cart');
    } catch (err) {
      setState({ busy: false, error: shopMessage(err, 'Could not save. Please try again.') });
    }
  };

  const AlignIcon = ALIGN_ICON[box?.align || 'center'];
  const boxColor = box?.color || doc.layout[0]?.color || '#202020';
  const langButtons = (cls) => (
    <div className={'sk-ed-langs ' + cls} role="radiogroup" aria-label="Language">
      {LANGS.map(([code, label, glyph]) => (
        <button type="button" key={code} role="radio" aria-checked={doc.language === code} className={doc.language === code ? 'is-active' : ''} title={label}
          onClick={() => setLanguage(code)}><b>{glyph}</b><span>{label}</span></button>
      ))}
    </div>
  );

  const panels = {
    design: (
      <>
        {images.length > 1 && (
          <>
            <h3 className="sk-ed-sub">Choose a design</h3>
            <div className="sk-ed-thumbs">
              {images.map((src, i) => (
                <button type="button" key={src} className={i === doc.imageIndex ? 'is-active' : ''} aria-pressed={i === doc.imageIndex}
                  onClick={() => commit({ ...doc, imageIndex: i })} aria-label={`Design ${i + 1}`}><img src={src} alt="" loading="lazy" /></button>
              ))}
            </div>
          </>
        )}
        <h3 className="sk-ed-sub">Layout</h3>
        <button type="button" className="sk-ed-wide" onClick={() => { commit({ ...doc, layout: defaultLayout(fieldSet, { font: doc.layout[0]?.font, color: doc.layout[0]?.color }) }); setSelected(''); }}>
          Reset text to the starting layout
        </button>
        <p className="sk-muted sk-ed-note">Preview only. Our designer sets your wording on the final artwork and sends you a proof before printing.</p>
      </>
    ),
    text: (
      <>
        {langButtons('is-row')}
        <div className="sk-ed-addtext">
          {ADD_TEXT.map(([id, label, style]) => (
            <button type="button" key={id} className={'is-' + id} disabled={full} onClick={() => addText(style, label)}>{label}</button>
          ))}
        </div>
        <h3 className="sk-ed-sub">Your wording</h3>
        {doc.layout.map((b) => {
          const long = fieldSet.find(([k]) => k === b.k)?.[2] || (doc.fields[b.k] || '').includes('\n');
          const props = {
            'data-field': b.k, maxLength: 600, value: doc.fields[b.k] || '', lang: doc.language,
            onChange: (e) => setField(b.k, e.target.value), onFocus: () => setSelected(b.k),
          };
          return (
            <label key={b.k} className={'sk-store-field' + (selected === b.k ? ' is-selected' : '')}>{labelOf(b.k)}
              {long ? <textarea rows={3} {...props} /> : <input {...props} />}
            </label>
          );
        })}
        {missing.length > 0 && (
          <div className="sk-ed-chips">
            {missing.map(([k, label, i]) => <button type="button" key={k} disabled={full} onClick={() => addBack(k, i)}><FaPlus aria-hidden="true" /> {label}</button>)}
          </div>
        )}
      </>
    ),
    fonts: (
      <>
        {!box && <p className="sk-muted sk-ed-note">No text selected, so the font changes all text.</p>}
        <div className="sk-ed-fonts" role="radiogroup" aria-label="Font">
          {fonts.map((f) => {
            const on = box ? fontOf(box) === f : doc.layout.every((b) => fontOf(b) === f);
            return (
              <button type="button" key={f} role="radio" aria-checked={on} className={on ? 'is-active' : ''} onClick={() => styleTarget({ font: f })}>
                <span style={{ fontFamily: `"${f}", serif` }} lang={doc.language}>{SAMPLE[doc.language]}</span>
                <small>{f}</small>
              </button>
            );
          })}
        </div>
      </>
    ),
    color: (
      <>
        {!box && <p className="sk-muted sk-ed-note">No text selected, so the colour changes all text.</p>}
        <div className="sk-ed-swatches" role="radiogroup" aria-label="Text colour">
          <label className="sk-ed-custom" title="Pick any colour">
            <input type="color" value={boxColor} onChange={(e) => styleTarget({ color: e.target.value })} aria-label="Pick any colour" />
          </label>
          {COLORS.map((c) => <button type="button" key={c} role="radio" aria-checked={boxColor === c} aria-label={c} style={{ background: c }} onClick={() => styleTarget({ color: c })} />)}
        </div>
      </>
    ),
    size: box && (
      <div className="sk-ed-slider">
        <input type="range" min={1} max={40} step={0.1} value={box.size} aria-label="Font size"
          onChange={(e) => updateBox(box.k, { size: Number(e.target.value) }, 'size:' + box.k)} />
        <output>{Math.round(box.size * 10)}</output>
      </div>
    ),
    language: langButtons(''),
    details: <ProductOptions product={product} value={options} onChange={setOptions} />,
    notes: (
      <label className="sk-store-field">Anything our designer should know
        <textarea rows={5} maxLength={1000} value={doc.notes} onChange={(e) => commit({ ...doc, notes: e.target.value }, 'notes')} placeholder="Colours, photo to use, deadline…" />
      </label>
    ),
  };
  const shownPanel = panel === 'size' && !box ? '' : panel;

  // Toolbar for the selected text: above the page on desktop, the bottom bar on phones.
  const sizeStep = (d) => box && updateBox(box.k, { size: round(Math.max(1, box.size + d)) }, 'size:' + box.k);
  const ctxButtons = box && (
    <>
      {phone && <button type="button" className="sk-ed-tb" onClick={() => startEdit(box.k)}><FaPen aria-hidden="true" /><span>Edit</span></button>}
      <button type="button" className={'sk-ed-tb sk-ed-fontbtn' + (shownPanel === 'fonts' ? ' is-active' : '')} onClick={() => pickPanel('fonts')}>
        <FaFont aria-hidden="true" /><span style={phone ? undefined : { fontFamily: `"${fontOf(box)}", serif` }}>{phone ? 'Font' : fontOf(box)}</span>{!phone && <FaChevronDown aria-hidden="true" />}
      </button>
      {phone
        ? <button type="button" className={'sk-ed-tb' + (shownPanel === 'size' ? ' is-active' : '')} onClick={() => pickPanel('size')}><FaTextHeight aria-hidden="true" /><span>Size {Math.round(box.size * 10)}</span></button>
        : (
          <div className="sk-ed-stepper" role="group" aria-label="Font size">
            <button type="button" onClick={() => sizeStep(-0.5)} aria-label="Smaller text"><FaMinus aria-hidden="true" /></button>
            <input aria-label="Font size" inputMode="decimal" value={Math.round(box.size * 10)}
              onChange={(e) => { const n = Number(e.target.value); if (n > 0) updateBox(box.k, { size: n / 10 }, 'size:' + box.k); }} />
            <button type="button" onClick={() => sizeStep(0.5)} aria-label="Bigger text"><FaPlus aria-hidden="true" /></button>
          </div>
        )}
      <button type="button" className={'sk-ed-tb' + (shownPanel === 'color' ? ' is-active' : '')} onClick={() => pickPanel('color')} aria-label="Text colour" title="Text colour">
        <span className="sk-ed-a" style={{ '--c': boxColor }}>A</span>{phone && <span>Colour</span>}
      </button>
      <button type="button" className={'sk-ed-tb' + (box.bold ? ' is-on' : '')} aria-pressed={box.bold} onClick={() => updateBox(box.k, { bold: !box.bold })} aria-label="Bold" title="Bold"><FaBold aria-hidden="true" />{phone && <span>Bold</span>}</button>
      <button type="button" className={'sk-ed-tb' + (box.italic ? ' is-on' : '')} aria-pressed={box.italic} onClick={() => updateBox(box.k, { italic: !box.italic })} aria-label="Italic" title="Italic"><FaItalic aria-hidden="true" />{phone && <span>Italic</span>}</button>
      <button type="button" className="sk-ed-tb" onClick={() => updateBox(box.k, { align: NEXT_ALIGN[box.align] })} aria-label={`Alignment: ${box.align}`} title="Alignment"><AlignIcon aria-hidden="true" />{phone && <span>Align</span>}</button>
      <span className="sk-ed-sep" aria-hidden="true" />
      <button type="button" className="sk-ed-tb" disabled={doc.layout.at(-1)?.k === box.k} onClick={() => layer(box.k, 1)} aria-label="Bring forward" title="Bring forward"><FaLevelUpAlt aria-hidden="true" />{phone && <span>Forward</span>}</button>
      <button type="button" className="sk-ed-tb" disabled={doc.layout[0]?.k === box.k} onClick={() => layer(box.k, -1)} aria-label="Send backward" title="Send backward"><FaLevelDownAlt aria-hidden="true" />{phone && <span>Backward</span>}</button>
      <button type="button" className="sk-ed-tb" disabled={full} onClick={() => duplicate(box.k)} aria-label="Duplicate" title="Duplicate (Ctrl+D)"><FaCopy aria-hidden="true" />{phone && <span>Copy</span>}</button>
      <button type="button" className="sk-ed-tb" onClick={() => removeBox(box.k)} aria-label="Delete" title="Delete"><FaTrashAlt aria-hidden="true" />{phone && <span>Delete</span>}</button>
    </>
  );

  return (
    <div className={'sk-ed' + (shownPanel ? ' has-panel' : '') + (box ? ' has-selection' : '')}>
      <header className="sk-ed-top">
        <Link to="/cart" className="sk-ed-back" aria-label="Back to cart"><FaArrowLeft aria-hidden="true" /><span>Cart</span></Link>
        <div className="sk-ed-history">
          <button type="button" onClick={undo} disabled={!hist.past.length} aria-label="Undo" title="Undo (Ctrl+Z)"><FaUndo aria-hidden="true" /></button>
          <button type="button" onClick={redo} disabled={!hist.future.length} aria-label="Redo" title="Redo (Ctrl+Shift+Z)"><FaRedo aria-hidden="true" /></button>
        </div>
        <h1 title={product.title}>{product.title}</h1>
        <button type="button" className="sk-ed-save" disabled={state.busy} onClick={save}>{state.busy ? 'Saving…' : 'Save'}</button>
      </header>

      {!phone && (
        <div className="sk-ed-ctx" role="toolbar" aria-label={box ? 'Text tools' : 'Page tools'}>
          {box ? ctxButtons : (
            <>
              <button type="button" className={'sk-ed-tb' + (shownPanel === 'fonts' ? ' is-active' : '')} onClick={() => pickPanel('fonts')}><FaFont aria-hidden="true" /><span>Font for all text</span></button>
              <button type="button" className={'sk-ed-tb' + (shownPanel === 'color' ? ' is-active' : '')} onClick={() => pickPanel('color')}><FaPalette aria-hidden="true" /><span>Colour for all text</span></button>
              <span className="sk-ed-sep" aria-hidden="true" />
              {langButtons('is-inline')}
              <span className="sk-ed-hint">Click any text on the design to move, resize or edit it.</span>
            </>
          )}
        </div>
      )}

      <nav className={'sk-ed-rail' + (phone && box ? ' is-context' : '')} aria-label={phone && box ? 'Text tools' : 'Tools'}>
        {phone && box ? (
          <>
            <button type="button" className="sk-ed-tb sk-ed-done" onClick={deselect} aria-label="Done"><FaCheck aria-hidden="true" /><span>Done</span></button>
            {ctxButtons}
          </>
        ) : (
          <>
            {SIDE_TOOLS.map(([id, label, Icon]) => (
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
          <div className="sk-ed-panel-body">{panels[shownPanel]}</div>
        </aside>
      )}

      <main className="sk-ed-canvas" ref={canvasRef} onPointerDown={(e) => { if (!e.target.closest('.sk-ed-box, .sk-ed-menu, .sk-ed-zoom')) deselect(); }}>
        <div className="sk-ed-stage" style={{ width: pageW, height: pageH }}>
          <div className="sk-ed-page" ref={pageRef} style={{ width: pageW, height: pageH }} aria-label="Your design" lang={doc.language}>
            {image
              ? <img src={image} alt="" draggable="false" onLoad={(e) => { const { naturalWidth: w, naturalHeight: h } = e.currentTarget; if (w && h) setAspect(Math.min(3, Math.max(0.33, w / h))); }} />
              : <div className="sk-ed-blank" />}
            {guides.v && <i className="sk-ed-guide is-v" aria-hidden="true" />}
            {guides.h && <i className="sk-ed-guide is-h" aria-hidden="true" />}
            {doc.layout.map((b) => {
              const text = doc.fields[b.k] || '';
              const isSel = selected === b.k, isEdit = editing === b.k;
              return (
                <div key={b.k} data-box={b.k} aria-label={labelOf(b.k)}
                  className={'sk-ed-box' + (isSel ? ' is-selected' : '') + (isEdit ? ' is-editing' : '')}
                  style={{
                    left: `${b.x}%`, top: `${b.y}%`, width: `${b.w}%`, transform: `translate(-50%, -50%) rotate(${b.rot}deg)`,
                    fontSize: `${b.size}cqw`, fontFamily: `"${fontOf(b)}", serif`, color: b.color || '#202020',
                    fontWeight: b.bold ? 700 : 400, fontStyle: b.italic ? 'italic' : 'normal', textAlign: b.align,
                  }}
                  onPointerDown={(e) => startGesture(e, 'move', b)}
                  onDoubleClick={() => startEdit(b.k)}>
                  {isEdit ? (
                    <div ref={editRef} className="sk-ed-box-text" contentEditable suppressContentEditableWarning spellCheck={false} lang={doc.language}
                      role="textbox" aria-multiline="true" aria-label={labelOf(b.k)}
                      onInput={(e) => {
                        const v = e.currentTarget.innerText.replace(/\n$/, '').slice(0, 600);
                        const next = { ...docRef.current, fields: { ...docRef.current.fields, [b.k]: v } };
                        docRef.current = next;
                        setDoc(next);
                      }}
                      onKeyDown={(e) => { if (e.key === 'Escape') e.currentTarget.blur(); }}
                      onPaste={(e) => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); }}
                      onBlur={finishEdit} />
                  ) : (
                    <div className="sk-ed-box-text">{text || <span className="is-placeholder">{labelOf(b.k)}</span>}</div>
                  )}
                  {isSel && !isEdit && (
                    <>
                      {['nw', 'ne', 'sw', 'se'].map((c) => <span key={c} className={'sk-ed-h is-' + c} onPointerDown={(e) => startGesture(e, 'corner', b)} aria-hidden="true" />)}
                      {['w', 'e'].map((c) => <span key={c} className={'sk-ed-h is-side is-' + c} onPointerDown={(e) => startGesture(e, 'side', b)} aria-hidden="true" />)}
                      <span className="sk-ed-rot" onPointerDown={(e) => startGesture(e, 'rotate', b)} aria-hidden="true"><FaRedo /></span>
                    </>
                  )}
                </div>
              );
            })}
            {guides.angle !== null && box && <span className="sk-ed-angle" style={{ left: `${box.x}%`, top: `${box.y}%` }}>{guides.angle}°</span>}
            {menuPos && box && (
              <div className="sk-ed-menu" style={{ left: menuPos.left, top: menuPos.top }} role="toolbar" aria-label="Quick actions">
                <button type="button" onClick={() => startEdit(box.k)} aria-label="Edit text" title="Edit text"><FaPen aria-hidden="true" /></button>
                <button type="button" onClick={() => duplicate(box.k)} disabled={full} aria-label="Duplicate" title="Duplicate (Ctrl+D)"><FaCopy aria-hidden="true" /></button>
                <button type="button" onClick={() => removeBox(box.k)} aria-label="Delete" title="Delete"><FaTrashAlt aria-hidden="true" /></button>
              </div>
            )}
          </div>
        </div>
        {state.error && <p role="alert" className="sk-error sk-ed-msg">{state.error}</p>}
        {!phone && (
          <div className="sk-ed-zoom" role="group" aria-label="Zoom">
            <button type="button" onClick={() => setZoom(ZOOMS[Math.max(0, ZOOMS.indexOf(zoom) - 1)])} disabled={zoom <= ZOOMS[0]} aria-label="Zoom out"><FaMinus aria-hidden="true" /></button>
            <span>{Math.round(zoom * 100)}%</span>
            <button type="button" onClick={() => setZoom(ZOOMS[Math.min(ZOOMS.length - 1, ZOOMS.indexOf(zoom) + 1)])} disabled={zoom >= ZOOMS.at(-1)} aria-label="Zoom in"><FaPlus aria-hidden="true" /></button>
            <button type="button" onClick={() => setZoom(1)} aria-label="Fit to screen" title="Fit to screen"><FaExpand aria-hidden="true" /></button>
          </div>
        )}
      </main>
    </div>
  );
}

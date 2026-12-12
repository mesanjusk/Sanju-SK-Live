import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { FaArrowLeft, FaFont, FaLanguage, FaListOl, FaPalette, FaStickyNote, FaTextHeight, FaTimes } from 'react-icons/fa';
import { FONTS, googleFontsHref } from '../studio/fonts.mjs';
import ProductOptions, { defaultOptions, optionsBody } from '../components/store/ProductOptions';
import { shopApi, shopMessage } from '../components/store/shopApi';
import '../components/store/store.css';

// Customer print studio for one cart line, laid out like a design editor:
// a top bar with Save, a tool rail (left on desktop, bottom on phones), the
// selected tool's panel (side panel on desktop, bottom sheet on phones) and
// the design in the middle. Wording, language, font and colour show live on
// the design; tapping a line of wording on the design opens it for editing.
// Our studio uses these details to prepare the artwork and sends a proof
// before printing.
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
const COLORS = ['#202020', '#8b0000', '#b8860b', '#1f3a93', '#0b6e4f', '#ffffff'];
const LANGS = [['en', 'English', 'Aa'], ['hi', 'हिन्दी', 'अ'], ['mr', 'मराठी', 'म']];
const TOOLS = [
  ['text', 'Text', FaFont], ['font', 'Font', FaTextHeight], ['color', 'Colour', FaPalette],
  ['language', 'Language', FaLanguage], ['quantity', 'Quantity', FaListOl], ['notes', 'Notes', FaStickyNote],
];
const SAMPLE = { en: 'Your wording', hi: 'शुभ विवाह', mr: 'शुभ विवाह' };

function usePreviewFonts(families) {
  useEffect(() => {
    const href = googleFontsHref(families);
    if (!href || document.querySelector(`link[data-sk-fonts="${href}"]`)) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet'; link.href = href; link.dataset.skFonts = href;
    document.head.appendChild(link);
  }, [families]);
}

const isPhone = () => typeof window !== 'undefined' && window.matchMedia('(max-width: 819px)').matches;

export default function PrintStudio() {
  const { cartItemUuid } = useParams();
  const navigate = useNavigate();
  const [line, setLine] = useState(undefined);
  const [options, setOptions] = useState(null);
  const [print, setPrint] = useState(null);
  const [state, setState] = useState({ busy: false, error: '' });
  // Desktop always shows a panel; phones open one as a sheet only when a tool is tapped.
  const [tool, setTool] = useState(() => (isPhone() ? '' : 'text'));
  const [focusField, setFocusField] = useState('');
  const panelRef = useRef(null);

  useEffect(() => {
    let live = true;
    shopApi.item(cartItemUuid).then((row) => {
      if (!live) return;
      setLine(row);
      setOptions(defaultOptions(row.product, row.options));
      setPrint({ fields: row.print?.fields || {}, language: row.print?.language || 'en', font: row.print?.font || '', color: row.print?.color || '#202020', notes: row.print?.notes || '' });
    }).catch(() => live && setLine(null));
    return () => { live = false; };
  }, [cartItemUuid]);

  useEffect(() => {
    if (!focusField || tool !== 'text') return;
    const el = panelRef.current?.querySelector(`[data-field="${focusField}"]`);
    if (el) { el.focus({ preventScroll: true }); el.scrollIntoView({ block: 'nearest' }); }
    setFocusField('');
  }, [focusField, tool]);

  const script = print?.language === 'en' ? 'latin' : 'devanagari';
  const fonts = useMemo(() => FONTS.filter((f) => f.script === script).map((f) => f.family), [script]);
  usePreviewFonts(fonts);
  const font = print && fonts.includes(print.font) ? print.font : fonts[0];

  if (line === undefined) return <div className="sk-ed is-loading" aria-busy="true"><div className="sk-store-skeleton tall" /></div>;
  if (line === null) return <div className="sk-store"><main className="sk-store-main"><div className="sk-store-empty"><p>This item is no longer in your cart.</p><Link to="/cart" className="sk-store-btn">Back to cart</Link></div></main></div>;

  const product = line.product;
  const fieldSet = FIELD_SETS[product.kind] || FIELD_SETS.default;
  const setField = (k, v) => setPrint({ ...print, fields: { ...print.fields, [k]: v } });
  const image = product.images?.[0] || product.image;
  const previewLines = fieldSet.filter(([k, , long]) => !long && print.fields[k]?.trim()).map(([k]) => [k, print.fields[k]]);
  const toolLabel = TOOLS.find(([id]) => id === tool)?.[1] || '';

  const pickTool = (id) => setTool((current) => (current === id && isPhone() ? '' : id));
  const editLine = (k) => { setTool('text'); setFocusField(k); };

  const save = async () => {
    setState({ busy: true, error: '' });
    try {
      await shopApi.update(cartItemUuid, { ...optionsBody(product, options), print: { ...print, font } });
      navigate('/cart');
    } catch (err) {
      setState({ busy: false, error: shopMessage(err, 'Could not save. Please try again.') });
    }
  };

  const panel = {
    text: (
      <>
        {fieldSet.map(([k, label, long]) => (
          <label key={k} className="sk-store-field">{label}
            {long
              ? <textarea data-field={k} rows={3} maxLength={600} value={print.fields[k] || ''} onChange={(e) => setField(k, e.target.value)} lang={print.language} />
              : <input data-field={k} maxLength={600} value={print.fields[k] || ''} onChange={(e) => setField(k, e.target.value)} lang={print.language} />}
          </label>
        ))}
      </>
    ),
    font: (
      <div className="sk-ed-fonts" role="radiogroup" aria-label="Font">
        {fonts.map((f) => (
          <button type="button" key={f} role="radio" aria-checked={f === font} className={f === font ? 'is-active' : ''} onClick={() => setPrint({ ...print, font: f })}>
            <span style={{ fontFamily: `"${f}", serif` }} lang={print.language}>{SAMPLE[print.language]}</span>
            <small>{f}</small>
          </button>
        ))}
      </div>
    ),
    color: (
      <div className="sk-ed-swatches" role="radiogroup" aria-label="Text colour">
        {COLORS.map((c) => <button type="button" key={c} role="radio" aria-checked={print.color === c} aria-label={c} style={{ background: c }} onClick={() => setPrint({ ...print, color: c })} />)}
      </div>
    ),
    language: (
      <div className="sk-ed-langs" role="radiogroup" aria-label="Language">
        {LANGS.map(([code, label, glyph]) => (
          <button type="button" key={code} role="radio" aria-checked={print.language === code} className={print.language === code ? 'is-active' : ''}
            onClick={() => setPrint({ ...print, language: code })}><b>{glyph}</b>{label}</button>
        ))}
      </div>
    ),
    quantity: <ProductOptions product={product} value={options} onChange={setOptions} />,
    notes: (
      <label className="sk-store-field">Notes for our designer
        <textarea rows={4} maxLength={1000} value={print.notes} onChange={(e) => setPrint({ ...print, notes: e.target.value })} placeholder="Colours, photo to use, deadline…" />
      </label>
    ),
  };

  return (
    <div className={'sk-ed' + (tool ? ' has-panel' : '')}>
      <header className="sk-ed-top">
        <Link to="/cart" className="sk-ed-back" aria-label="Back to cart"><FaArrowLeft aria-hidden="true" /><span>Cart</span></Link>
        <h1 title={product.title}>{product.title}</h1>
        <button type="button" className="sk-ed-save" disabled={state.busy} onClick={save}>{state.busy ? 'Saving…' : 'Save'}</button>
      </header>

      <nav className="sk-ed-rail" role="tablist" aria-label="Tools">
        {TOOLS.map(([id, label, Icon]) => (
          <button type="button" key={id} role="tab" aria-selected={tool === id} className={tool === id ? 'is-active' : ''} onClick={() => pickTool(id)}>
            <Icon aria-hidden="true" /><span>{label}</span>
          </button>
        ))}
      </nav>

      {tool && (
        <aside className="sk-ed-panel" role="tabpanel" aria-label={toolLabel} ref={panelRef}>
          <div className="sk-ed-panel-head">
            <h2>{toolLabel}</h2>
            <button type="button" className="sk-ed-close" onClick={() => setTool('')} aria-label="Close panel"><FaTimes aria-hidden="true" /></button>
          </div>
          <div className="sk-ed-panel-body">{panel[tool]}</div>
        </aside>
      )}

      <main className="sk-ed-canvas" onClick={(e) => { if (e.target === e.currentTarget && isPhone()) setTool(''); }}>
        <div className="sk-ed-page" aria-label="Preview of your design">
          {image ? <img src={image} alt="" /> : <div className="sk-store-pin-placeholder big"><span>{product.title}</span></div>}
          <div className="sk-studio-overlay" style={{ fontFamily: `"${font}", serif`, color: print.color }} lang={print.language}>
            {previewLines.length
              ? previewLines.map(([k, v], i) => <button type="button" key={k} className={'sk-ed-line' + (i === 0 ? ' big' : '')} onClick={() => editLine(k)}>{v}</button>)
              : <button type="button" className="sk-ed-line hint" onClick={() => editLine(fieldSet[0][0])}>Tap to add your wording</button>}
          </div>
        </div>
        {state.error && <p role="alert" className="sk-error sk-ed-msg">{state.error}</p>}
        <p className="sk-muted sk-ed-msg">Preview only. Our designer sets your wording on the final artwork and sends you a proof before printing.</p>
      </main>
    </div>
  );
}

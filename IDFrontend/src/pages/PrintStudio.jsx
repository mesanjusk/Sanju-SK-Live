import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { FaArrowLeft } from 'react-icons/fa';
import { FONTS, googleFontsHref } from '../studio/fonts.mjs';
import StoreHeader from '../components/store/StoreHeader';
import ProductOptions, { defaultOptions, optionsBody } from '../components/store/ProductOptions';
import { shopApi, shopMessage } from '../components/store/shopApi';
import '../components/store/store.css';

// Customer print studio for one cart line: the wording to print, language,
// font and colour, with a live preview over the product photo. Our studio
// uses these details to prepare the artwork and sends a proof before printing.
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
const LANGS = [['en', 'English'], ['hi', 'हिन्दी'], ['mr', 'मराठी']];

function usePreviewFonts(families) {
  useEffect(() => {
    const href = googleFontsHref(families);
    if (!href || document.querySelector(`link[data-sk-fonts="${href}"]`)) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet'; link.href = href; link.dataset.skFonts = href;
    document.head.appendChild(link);
  }, [families]);
}

export default function PrintStudio() {
  const { cartItemUuid } = useParams();
  const navigate = useNavigate();
  const [line, setLine] = useState(undefined);
  const [options, setOptions] = useState(null);
  const [print, setPrint] = useState(null);
  const [state, setState] = useState({ busy: false, error: '' });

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

  const script = print?.language === 'en' ? 'latin' : 'devanagari';
  const fonts = useMemo(() => FONTS.filter((f) => f.script === script).map((f) => f.family), [script]);
  usePreviewFonts(fonts);
  const font = print && fonts.includes(print.font) ? print.font : fonts[0];

  if (line === undefined) return <div className="sk-store"><StoreHeader /><main className="sk-store-main"><div className="sk-store-closeup is-loading"><div className="sk-store-skeleton tall" /><div className="sk-store-skeleton" /></div></main></div>;
  if (line === null) return <div className="sk-store"><StoreHeader /><main className="sk-store-main"><div className="sk-store-empty"><p>This item is no longer in your cart.</p><Link to="/cart" className="sk-store-btn">Back to cart</Link></div></main></div>;

  const product = line.product;
  const fieldSet = FIELD_SETS[product.kind] || FIELD_SETS.default;
  const setField = (k, v) => setPrint({ ...print, fields: { ...print.fields, [k]: v } });
  const image = product.images?.[0] || product.image;
  const previewLines = fieldSet.filter(([k, , long]) => !long && print.fields[k]?.trim()).map(([k]) => [k, print.fields[k]]);

  const save = async () => {
    setState({ busy: true, error: '' });
    try {
      await shopApi.update(cartItemUuid, { ...optionsBody(product, options), print: { ...print, font } });
      navigate('/cart');
    } catch (err) {
      setState({ busy: false, error: shopMessage(err, 'Could not save. Please try again.') });
    }
  };

  return (
    <div className="sk-store">
      <StoreHeader />
      <main className="sk-store-main">
        <article className="sk-store-closeup sk-studio">
          <div className="sk-store-closeup-media">
            <Link to="/cart" className="sk-store-back" aria-label="Back to cart"><FaArrowLeft aria-hidden="true" /></Link>
            <div className="sk-studio-preview" aria-label="Preview of your wording">
              {image ? <img src={image} alt="" /> : <div className="sk-store-pin-placeholder big"><span>{product.title}</span></div>}
              <div className="sk-studio-overlay" style={{ fontFamily: `"${font}", serif`, color: print.color }} lang={print.language}>
                {previewLines.length
                  ? previewLines.map(([k, v], i) => <p key={k} className={i === 0 ? 'big' : ''}>{v}</p>)
                  : <p className="hint">Your wording appears here</p>}
              </div>
            </div>
            <p className="sk-muted">Preview only. Our designer sets your wording on the final artwork and sends you a proof before printing.</p>
          </div>
          <div className="sk-store-closeup-info">
            <span className="sk-store-pill">Print studio</span>
            <h1>{product.title}</h1>
            <div className="sk-studio-langs" role="radiogroup" aria-label="Language">
              {LANGS.map(([code, label]) => (
                <button type="button" key={code} role="radio" aria-checked={print.language === code} className={print.language === code ? 'is-active' : ''}
                  onClick={() => setPrint({ ...print, language: code })}>{label}</button>
              ))}
            </div>
            {fieldSet.map(([k, label, long]) => (
              <label key={k} className="sk-store-field">{label}
                {long
                  ? <textarea rows={3} maxLength={600} value={print.fields[k] || ''} onChange={(e) => setField(k, e.target.value)} lang={print.language} />
                  : <input maxLength={600} value={print.fields[k] || ''} onChange={(e) => setField(k, e.target.value)} lang={print.language} />}
              </label>
            ))}
            <label className="sk-store-field">Font
              <select value={font} onChange={(e) => setPrint({ ...print, font: e.target.value })} style={{ fontFamily: `"${font}"` }}>
                {fonts.map((f) => <option key={f} value={f} style={{ fontFamily: `"${f}"` }}>{f}</option>)}
              </select>
            </label>
            <div className="sk-store-field" role="radiogroup" aria-label="Text colour">Text colour
              <div className="sk-studio-swatches">
                {COLORS.map((c) => <button type="button" key={c} role="radio" aria-checked={print.color === c} aria-label={c} style={{ background: c }} onClick={() => setPrint({ ...print, color: c })} />)}
              </div>
            </div>
            <label className="sk-store-field">Notes for our designer
              <textarea rows={2} maxLength={1000} value={print.notes} onChange={(e) => setPrint({ ...print, notes: e.target.value })} placeholder="Colours, photo to use, deadline…" />
            </label>
            <h2 className="sk-store-subhead">Quantity and price</h2>
            <ProductOptions product={product} value={options} onChange={setOptions} />
            {state.error && <p role="alert" className="sk-error">{state.error}</p>}
            <div className="sk-store-actions">
              <button type="button" className="sk-store-btn primary" disabled={state.busy} onClick={save}>{state.busy ? 'Saving…' : 'Save and back to cart'}</button>
              <Link to="/cart" className="sk-store-btn">Cancel</Link>
            </div>
          </div>
        </article>
      </main>
    </div>
  );
}

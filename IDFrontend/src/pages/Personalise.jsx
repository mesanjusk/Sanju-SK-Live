import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api from '../api';
import SEO from '../components/SEO';
import { productPath } from '../utils/productUrl';
import { customerApi, customerMessage } from '../studio/customerApi.js';
import {
  applyEditsLocally, cleanText, clearDraft, customerFieldsOf, estimatePrice, findLayer, mergeEdits, minimumQuantity,
  needsDevanagariFont, newAttemptId, readDraft, rememberOrder, rupees, trackingPath, validateFields, writeDraft,
} from '../studio/customerModel.mjs';
import { FONTS, loadFonts } from '../studio/fonts.mjs';
import { disposePreview, renderPage } from '../studio/previewRenderer.js';
import '../studio/personalise.css';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const SAVE_DELAY = 700;
const WHATSAPP = 'https://wa.me/919372333633?text=';
const STEPS = ['Design', 'Personalise', 'Review', 'Confirmed'];
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

function documentFonts(doc) {
  const out = new Set();
  const walk = layers => layers.forEach(l => { if (l.fontFamily) out.add(l.fontFamily); if (l.customer?.fonts) l.customer.fonts.forEach(f => out.add(f)); if (l.children) walk(l.children); });
  doc.pages.forEach(p => walk(p.layers));
  return [...out];
}

function StepBar({ step }) {
  return (
    <ol className="skp-steps" aria-label="Order steps">
      {STEPS.map((label, i) => (
        <li key={label} className={i < step ? 'done' : i === step ? 'current' : ''} aria-current={i === step ? 'step' : undefined}>
          <span>{i < step ? '✓' : i + 1}</span>{label}
        </li>
      ))}
    </ol>
  );
}

/** One page preview that redraws when the document changes. */
function PagePreview({ doc, pageIndex, assets, highlight, label, maxWidth = 560 }) {
  const wrap = useRef(null), canvas = useRef(null);
  const [width, setWidth] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const el = wrap.current;
    const ro = new ResizeObserver(() => setWidth(Math.min(maxWidth, Math.floor(el.clientWidth))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [maxWidth]);
  useEffect(() => () => disposePreview(canvas.current), []);
  useEffect(() => {
    if (!doc || !width) return undefined;
    let live = true;
    const frame = requestAnimationFrame(() => {
      renderPage(canvas.current, doc, pageIndex, assets, { width, highlight })
        .then(() => live && setFailed(false))
        .catch(() => live && setFailed(true));
    });
    return () => { live = false; cancelAnimationFrame(frame); };
  }, [doc, pageIndex, assets, highlight, width]);
  return (
    <div ref={wrap} className="skp-preview">
      <canvas ref={canvas} role="img" aria-label={label} />
      {failed && <p className="skp-note">The preview could not be drawn. Your changes are still saved.</p>}
    </div>
  );
}

// ---- field editors ---------------------------------------------------------------

function TextField({ field, layer, onChange, onFocus, error }) {
  const p = field.policy;
  const value = layer.text ?? '';
  const multiline = value.includes('\n') || (p.maxLength ?? 0) > 60;
  const common = {
    id: 'f-' + field.layerId, value, maxLength: p.maxLength, onFocus,
    onChange: e => onChange({ text: cleanText(e.target.value, p.maxLength) }),
    'aria-invalid': Boolean(error), 'aria-describedby': error ? 'e-' + field.layerId : undefined,
    lang: /[ऀ-ॿ]/.test(value) ? 'hi' : undefined,
  };
  return (
    <>
      {multiline ? <textarea className="skp-input" rows={3} {...common} /> : <input className="skp-input" {...common} />}
      {p.maxLength && <span className="skp-count">{value.length}/{p.maxLength}</span>}
    </>
  );
}

function StyleControls({ field, layer, onChange }) {
  const p = field.policy, fields = p.fields;
  const fonts = (p.fonts ?? []).filter(f => FONTS.some(x => x.family === f));
  return (
    <div className="skp-styles">
      {fields.includes('fontFamily') && fonts.length > 0 && (
        <label className="skp-mini">Font
          <select className="skp-input" value={layer.fontFamily} onChange={e => onChange({ fontFamily: e.target.value })} style={{ fontFamily: layer.fontFamily }}>
            {fonts.map(f => <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>)}
          </select>
        </label>
      )}
      {fields.includes('fontSize') && p.fontSize && (
        <label className="skp-mini">Size {Math.round(layer.fontSize)} pt
          <input type="range" min={p.fontSize.min} max={p.fontSize.max} step="0.5" value={layer.fontSize} onChange={e => onChange({ fontSize: Number(e.target.value) })} />
        </label>
      )}
      {fields.includes('fill') && (p.colors ?? []).length > 0 && (
        <div className="skp-mini" role="radiogroup" aria-label="Text colour">Colour
          <div className="skp-swatches">
            {p.colors.map(c => (
              <button key={c} type="button" role="radio" aria-checked={layer.fill?.toLowerCase() === c} aria-label={c} className="skp-swatch" style={{ background: c }} onClick={() => onChange({ fill: c })} />
            ))}
          </div>
        </div>
      )}
      {(fields.includes('fontWeight') || fields.includes('fontStyle') || fields.includes('underline')) && (
        <div className="skp-toggles">
          {fields.includes('fontWeight') && <button type="button" aria-pressed={layer.fontWeight === 'bold'} onClick={() => onChange({ fontWeight: layer.fontWeight === 'bold' ? 'normal' : 'bold' })} style={{ fontWeight: 700 }}>B</button>}
          {fields.includes('fontStyle') && <button type="button" aria-pressed={layer.fontStyle === 'italic'} onClick={() => onChange({ fontStyle: layer.fontStyle === 'italic' ? 'normal' : 'italic' })} style={{ fontStyle: 'italic' }}>I</button>}
          {fields.includes('underline') && <button type="button" aria-pressed={Boolean(layer.underline)} onClick={() => onChange({ underline: !layer.underline })} style={{ textDecoration: 'underline' }}>U</button>}
        </div>
      )}
    </div>
  );
}

function PhotoField({ field, layer, assets, onUpload, busy, onFocus }) {
  const ref = useRef(null);
  const asset = assets.get(layer.assetUuid);
  return (
    <div className="skp-photo">
      {asset?.url ? <img src={asset.url.replace('/image/upload/', '/image/upload/c_limit,w_240/')} alt="" /> : <div className="skp-photo-empty">No photo</div>}
      <div>
        <button type="button" className="skp-btn" disabled={busy} onClick={() => { onFocus(); ref.current?.click(); }}>{busy ? 'Uploading…' : 'Upload your photo'}</button>
        <p className="skp-note">JPG, PNG or WebP, up to 10 MB. Use the original photo, not a screenshot, for sharp printing. Only you and our studio can see it.</p>
        <input ref={ref} type="file" accept={PHOTO_TYPES.join(',')} hidden onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onUpload(field, f); }} />
      </div>
    </div>
  );
}

// ---- page ---------------------------------------------------------------------------

// One draft per product per browser. Concurrent opens (a double-mounted effect,
// a quick reload) share the same request so they never create two drafts.
const opening = new Map();
function openDraft(productUuid) {
  if (!opening.has(productUuid)) {
    const run = (async () => {
      const saved = readDraft(productUuid);
      if (saved) {
        const design = await customerApi.design(saved.designUuid).catch(() => null);
        if (design && !design.locked && design.productUuid === productUuid) return { design, draft: saved };
      }
      const design = await customerApi.start(productUuid);
      const draft = { designUuid: design.designUuid, attemptId: newAttemptId() };
      writeDraft(productUuid, draft);
      return { design, draft };
    })();
    opening.set(productUuid, run);
    run.finally(() => opening.delete(productUuid)).catch(() => {});
  }
  return opening.get(productUuid);
}

export default function Personalise() {
  const { productUuid } = useParams();
  const navigate = useNavigate();
  const [state, setState] = useState({ status: 'loading', message: '' });
  const [product, setProduct] = useState(null);
  const [head, setHead] = useState(null); // server design head (with document)
  const [pending, setPending] = useState({}); // edits not yet confirmed by the server
  const [assets, setAssets] = useState(new Map());
  const [step, setStep] = useState(1);
  const [pageIndex, setPageIndex] = useState(0);
  const [active, setActive] = useState(null);
  const [save, setSave] = useState({ state: 'saved', message: '' });
  const [uploading, setUploading] = useState(null);
  const [touched, setTouched] = useState({});
  const draftRef = useRef(null), headRef = useRef(null), pendingRef = useRef({}), timer = useRef(null), inflight = useRef(null), loadSeq = useRef(0);
  const [orderMode, setOrderMode] = useState('online');

  const doc = useMemo(() => (head ? applyEditsLocally(head.document, pending) : null), [head, pending]);
  const fields = useMemo(() => (doc ? customerFieldsOf(doc) : []), [doc]);
  const problems = useMemo(() => (doc ? validateFields(doc) : {}), [doc]);

  // ---- load: product, published template, this browser's draft -------------------
  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    setState({ status: 'loading', message: '' });
    if (!UUID.test(productUuid ?? '')) { setState({ status: 'missing', message: '' }); return; }
    try {
      const [listing, info] = await Promise.all([
        api.get('/api/listings/' + productUuid, { timeout: 18000 }).then(r => r.data),
        customerApi.personalization(productUuid),
      ]);
      setProduct(listing);
      if (!info.available) { setState({ status: 'unavailable', message: '' }); return; }
      setOrderMode(info.orderMode === 'whatsapp' ? 'whatsapp' : 'online');
      const { design, draft } = await openDraft(productUuid);
      if (seq !== loadSeq.current) return;
      draftRef.current = draft;
      const [owned] = await Promise.all([
        customerApi.assets(design.designUuid).catch(() => new Map()),
        loadFonts(documentFonts(design.document)),
      ]);
      if (seq !== loadSeq.current) return;
      headRef.current = design;
      setAssets(owned);
      setHead(design);
      setState({ status: 'ready', message: '' });
    } catch (error) {
      if (seq !== loadSeq.current) return;
      if (error?.response?.status === 404) setState({ status: 'missing', message: '' });
      else setState({ status: 'error', message: customerMessage(error, 'This design could not be opened.') });
    }
  }, [productUuid]);
  useEffect(() => { load(); }, [load]);

  // ---- saving edits ----------------------------------------------------------------
  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    if (inflight.current) await inflight.current;
    const batch = pendingRef.current;
    if (!Object.keys(batch).length || !headRef.current) return true;
    const run = (async () => {
      setSave({ state: 'saving', message: '' });
      try {
        const next = await customerApi.edit(headRef.current.designUuid, headRef.current.revision, batch);
        // Keep anything typed while this request was in flight.
        const remaining = {};
        for (const [id, change] of Object.entries(pendingRef.current)) {
          const sent = batch[id] ?? {};
          const left = Object.fromEntries(Object.entries(change).filter(([k, v]) => sent[k] !== v));
          if (Object.keys(left).length) remaining[id] = left;
        }
        pendingRef.current = remaining;
        headRef.current = next;
        setHead(next);
        setPending(remaining);
        setSave({ state: Object.keys(remaining).length ? 'pending' : 'saved', message: '' });
        if (Object.keys(remaining).length) timer.current = setTimeout(() => flush(), SAVE_DELAY);
        return true;
      } catch (error) {
        const status = error?.response?.status;
        if (status === 409) {
          // Changed in another tab: reload the server copy and re-apply our edits.
          const fresh = await customerApi.design(headRef.current.designUuid).catch(() => null);
          if (fresh && !fresh.locked) { headRef.current = fresh; setHead(fresh); timer.current = setTimeout(() => flush(), 200); return false; }
          setSave({ state: 'error', message: 'This design was ordered or changed in another tab. Reload the page to continue.' });
          return false;
        }
        if (status === 422) {
          // The server refused this batch: show why and drop it, keeping the last good version.
          pendingRef.current = {};
          setPending({});
          setSave({ state: 'error', message: customerMessage(error) });
          return false;
        }
        setSave({ state: 'error', message: customerMessage(error, 'Your change was not saved yet.') });
        return false;
      }
    })();
    inflight.current = run;
    try { return await run; } finally { inflight.current = null; }
  }, []);

  const change = useCallback((field, patch) => {
    // Required text that is empty stays local (the server would refuse it) until filled in.
    const next = mergeEdits(pendingRef.current, field.layerId, patch);
    pendingRef.current = next;
    setPending(next);
    setTouched(t => ({ ...t, [field.layerId]: true }));
    const emptyRequired = field.policy.required && 'text' in patch && !patch.text.trim();
    setSave({ state: 'pending', message: '' });
    clearTimeout(timer.current);
    if (!emptyRequired) timer.current = setTimeout(() => flush(), SAVE_DELAY);
    if (patch.fontFamily) loadFonts([patch.fontFamily]).then(() => setPending(p => ({ ...p })));
  }, [flush]);

  async function upload(field, file) {
    if (!PHOTO_TYPES.includes(file.type)) { setSave({ state: 'error', message: 'Upload a JPG, PNG or WebP photo.' }); return; }
    if (file.size > 10 * 1024 * 1024) { setSave({ state: 'error', message: 'Photos must be 10 MB or smaller.' }); return; }
    setUploading(field.layerId);
    try {
      const asset = await customerApi.uploadPhoto(headRef.current.designUuid, file);
      setAssets(prev => new Map(prev).set(asset.assetUuid, asset));
      change(field, { image: asset.assetUuid });
      const layer = findLayer(headRef.current.document, field.layerId);
      if (layer && asset.width) {
        const printedIn = layer.w / ({ mm: 25.4, cm: 2.54, in: 1 }[headRef.current.document.unit] ?? 1);
        const dpi = Math.floor(asset.width / printedIn);
        if (dpi < 150) setSave({ state: 'pending', message: 'This photo is small (' + asset.width + ' px wide) and may print soft at this size. A larger original will look sharper.' });
      }
    } catch (error) {
      setSave({ state: 'error', message: customerMessage(error, 'The photo could not be uploaded.') });
    } finally {
      setUploading(null);
    }
  }

  async function toReview() {
    setTouched(Object.fromEntries(fields.map(f => [f.layerId, true])));
    if (Object.keys(problems).length) {
      const first = fields.find(f => problems[f.layerId]);
      setPageIndex(first.pageIndex);
      document.getElementById('f-' + first.layerId)?.focus();
      return;
    }
    if (!(await flush())) return;
    setStep(2);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ---- screens -----------------------------------------------------------------------
  const title = product?.title ?? 'Personalise';
  const back = product ? productPath(product) : '/products';

  if (state.status === 'loading') return <main className="skp"><StepBar step={1} /><p className="skp-loading" role="status">Opening your design…</p></main>;
  if (state.status !== 'ready') {
    const text = {
      missing: 'This product could not be found.',
      unavailable: 'This design is not ready for online personalisation yet. Send us your details on WhatsApp and our designers will prepare it for you.',
      error: state.message,
    }[state.status];
    return (
      <main className="skp">
        <SEO title={'Personalise ' + title} noIndex />
        <div className="skp-card skp-center">
          <p>{text}</p>
          <div className="skp-row">
            {state.status === 'error' && <button type="button" className="skp-btn primary" onClick={load}>Try again</button>}
            {product && <a className="skp-btn primary" href={WHATSAPP + encodeURIComponent('Hello, I would like to personalise: ' + product.title)} target="_blank" rel="noopener noreferrer">Ask on WhatsApp</a>}
            <Link className="skp-btn" to={back}>Back to the design</Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="skp">
      <SEO title={'Personalise ' + title} noIndex />
      <StepBar step={step} />
      {step === 1 && (
        <div className="skp-layout">
          <section className="skp-stage" aria-label="Live preview">
            <PagePreview doc={doc} pageIndex={pageIndex} assets={assets} highlight={active} label={'Preview of ' + (doc.pages[pageIndex]?.name ?? 'page')} />
            {doc.pages.length > 1 && (
              <div className="skp-pages" role="tablist" aria-label="Pages">
                {doc.pages.map((p, i) => <button key={p.id} type="button" role="tab" aria-selected={i === pageIndex} onClick={() => setPageIndex(i)}>{p.name || 'Page ' + (i + 1)}</button>)}
              </div>
            )}
            <p className="skp-note">Preview at the final cut size. Colours on screen can look slightly different in print.</p>
          </section>
          <section className="skp-form" aria-label="Your details">
            <h1>{title}</h1>
            <p className="skp-note">Fill in your details. The preview updates as you type, and your work is saved on this device automatically.</p>
            {fields.map(field => {
              const layer = findLayer(doc, field.layerId);
              const error = touched[field.layerId] ? problems[field.layerId] : null;
              const focus = () => { setActive(field.layerId); setPageIndex(field.pageIndex); };
              return (
                <div key={field.layerId} className={'skp-field' + (active === field.layerId ? ' active' : '')} onFocusCapture={focus}>
                  <label htmlFor={'f-' + field.layerId} className="skp-label">
                    {field.label}{field.policy.required && <span className="skp-req" aria-label="required"> *</span>}
                    {doc.pages.length > 1 && <small> · {field.pageName || 'Page ' + (field.pageIndex + 1)}</small>}
                  </label>
                  {field.type === 'text' && <TextField field={field} layer={layer} onFocus={focus} error={error} onChange={patch => change(field, patch)} />}
                  {field.type === 'text' && <StyleControls field={field} layer={layer} onChange={patch => change(field, patch)} />}
                  {field.type === 'text' && field.policy.fields.includes('fontFamily') && needsDevanagariFont(layer.text, layer.fontFamily, FONTS) &&
                    (field.policy.fonts ?? []).some(f => FONTS.find(x => x.family === f)?.script === 'devanagari') &&
                    <p className="skp-hint">For Hindi or Marathi, choose a Devanagari font such as {(field.policy.fonts ?? []).find(f => FONTS.find(x => x.family === f)?.script === 'devanagari')}.</p>}
                  {field.type === 'image' && <PhotoField field={field} layer={layer} assets={assets} busy={uploading === field.layerId} onFocus={focus} onUpload={upload} />}
                  {field.type === 'svg' && <StyleControls field={field} layer={layer} onChange={patch => change(field, patch)} />}
                  {error && <p id={'e-' + field.layerId} className="skp-error" role="alert">{error}</p>}
                </div>
              );
            })}
            {!fields.length && <p className="skp-note">This design has nothing to fill in. Continue to review it and order.</p>}
            <div className={'skp-save ' + save.state} role="status" aria-live="polite">
              {save.message || { saved: 'Saved', saving: 'Saving…', pending: 'Saving…', error: 'Not saved' }[save.state]}
            </div>
            <div className="skp-row skp-actions">
              <Link className="skp-btn" to={back}>Back</Link>
              <button type="button" className="skp-btn primary" onClick={toReview}>Review my design</button>
            </div>
          </section>
        </div>
      )}
      {step === 2 && (
        <Review
          product={product} doc={doc} assets={assets} head={head} draft={draftRef.current}
          productUuid={productUuid} orderMode={orderMode} onBack={() => setStep(1)}
          onOrdered={result => {
            rememberOrder({ orderNumber: result.orderNumber, title, at: new Date().toISOString(), track: trackingPath(result.trackingRef, result.trackingToken) });
            clearDraft(productUuid);
            setStep(3);
            setHead(h => ({ ...h, result }));
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
      )}
      {step === 3 && head.result && <Confirmed result={head.result} title={title} orderMode={orderMode} onAnother={() => navigate(back)} />}
    </main>
  );
}

// ---- review & order ---------------------------------------------------------------------

function Review({ product, doc, assets, head, draft, productUuid, orderMode, onBack, onOrdered }) {
  const min = minimumQuantity(product);
  const [form, setForm] = useState({ quantity: min, deliveryMethod: 'pickup', name: '', phone: '', address: '', notes: '', checked: false });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = patch => setForm(f => ({ ...f, ...patch }));
  const quantity = Math.round(Number(form.quantity) || 0);
  const price = estimatePrice(product, quantity);
  const phoneOk = /^[6-9][0-9]{9}$/.test(form.phone);
  const addressOk = form.deliveryMethod !== 'courier' || form.address.trim().length >= 10;
  const ready = form.checked && form.name.trim().length >= 2 && phoneOk && addressOk && quantity >= 1 && price;

  async function submit(e) {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError('');
    // WhatsApp mode: open the tab now, while the click still counts as the user's,
    // and point it at WhatsApp once the order is saved.
    const tab = orderMode === 'whatsapp' ? window.open('about:blank', '_blank') : null;
    try {
      const result = await customerApi.order({
        attemptId: draft.attemptId, productUuid, designUuid: head.designUuid, quantity,
        deliveryMethod: form.deliveryMethod, notes: form.notes,
        customer: { name: form.name.trim(), phone: form.phone, address: form.address.trim() },
      });
      if (tab) {
        tab.opener = null;
        tab.location.href = WHATSAPP + encodeURIComponent(result.whatsappText);
      }
      onOrdered(result);
    } catch (err) {
      tab?.close();
      setError(customerMessage(err, 'Your order could not be placed. Nothing was charged; please try again.'));
    } finally {
      setBusy(false);
    }
  }

  const quoteText = 'Hello, I personalised "' + product.title + '" (design ' + head.designUuid.slice(0, 8) + ') and need a price for ' + (quantity || 'some') + ' pieces.';
  return (
    <div className="skp-review">
      <section aria-label="Proof">
        <h1>Check your design</h1>
        <p className="skp-note">This is your print proof. We print exactly what you see, so please check spelling, names, dates, times and phone numbers.</p>
        <div className="skp-proofs">
          {doc.pages.map((p, i) => (
            <figure key={p.id}>
              <PagePreview doc={doc} pageIndex={i} assets={assets} label={'Proof of ' + (p.name || 'page ' + (i + 1))} maxWidth={doc.pages.length > 1 ? 360 : 520} />
              {doc.pages.length > 1 && <figcaption>{p.name || 'Page ' + (i + 1)}</figcaption>}
            </figure>
          ))}
        </div>
        <button type="button" className="skp-btn" onClick={onBack}>← Make changes</button>
      </section>
      <form className="skp-card skp-order" onSubmit={submit} aria-label="Order details">
        <h2>Order details</h2>
        <label className="skp-label" htmlFor="q">Quantity{min > 1 ? ' (minimum ' + min + ')' : ''}</label>
        <input id="q" className="skp-input" type="number" inputMode="numeric" min={min} max={100000} value={form.quantity} onChange={e => set({ quantity: e.target.value })} />
        <p className="skp-price" aria-live="polite">
          {price ? <><strong>{rupees(price.totalPaise)}</strong> <span className="skp-note">({rupees(price.unit * 100)} each)</span></> : <span className="skp-note">This quantity needs a quotation.</span>}
        </p>
        <fieldset className="skp-fieldset">
          <legend className="skp-label">Delivery</legend>
          {[['pickup', 'Pick up from our shop'], ['courier', 'Courier to my address'], ['whatsapp', 'Discuss on WhatsApp']].map(([key, label]) => (
            <label key={key} className="skp-radio"><input type="radio" name="delivery" value={key} checked={form.deliveryMethod === key} onChange={() => set({ deliveryMethod: key })} /> {label}</label>
          ))}
        </fieldset>
        <label className="skp-label" htmlFor="n">Your name</label>
        <input id="n" className="skp-input" autoComplete="name" maxLength={80} value={form.name} onChange={e => set({ name: e.target.value })} required />
        <label className="skp-label" htmlFor="m">Mobile number</label>
        <input id="m" className="skp-input" type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={10} value={form.phone} onChange={e => set({ phone: e.target.value.replace(/\D/g, '').slice(0, 10) })} required aria-invalid={form.phone.length === 10 && !phoneOk} />
        {form.phone.length === 10 && !phoneOk && <p className="skp-error">Enter a 10-digit Indian mobile number.</p>}
        {form.deliveryMethod === 'courier' && (
          <>
            <label className="skp-label" htmlFor="a">Delivery address</label>
            <textarea id="a" className="skp-input" rows={3} autoComplete="street-address" maxLength={500} value={form.address} onChange={e => set({ address: e.target.value })} required />
          </>
        )}
        <label className="skp-label" htmlFor="o">Notes for our studio (optional)</label>
        <textarea id="o" className="skp-input" rows={2} maxLength={500} value={form.notes} onChange={e => set({ notes: e.target.value })} placeholder="e.g. needed by 20 May" />
        <label className="skp-check"><input type="checkbox" checked={form.checked} onChange={e => set({ checked: e.target.checked })} /> I have checked my design and it is correct.</label>
        {error && <p className="skp-error" role="alert">{error}</p>}
        <button type="submit" className="skp-btn primary skp-wide" disabled={!ready || busy}>{busy ? 'Saving your order…' : orderMode === 'whatsapp' ? 'Send my order on WhatsApp' : 'Place order'}</button>
        {!price && <a className="skp-btn skp-wide" href={WHATSAPP + encodeURIComponent(quoteText)} target="_blank" rel="noopener noreferrer">Ask for a price on WhatsApp</a>}
        <p className="skp-note">{orderMode === 'whatsapp'
          ? 'Your order and design are saved first, then WhatsApp opens with the details. Press send there to reach our studio. No payment now.'
          : 'No payment now. Our studio confirms your order and delivery date on WhatsApp before printing.'}</p>
      </form>
    </div>
  );
}

function Confirmed({ result, title, orderMode, onAnother }) {
  const track = trackingPath(result.trackingRef, result.trackingToken);
  const hasLink = track !== '/track-order';
  return (
    <div className="skp-card skp-center skp-done">
      <div className="skp-tick" aria-hidden="true">✓</div>
      <h1>{orderMode === 'whatsapp' ? 'Order saved' : 'Order received'}</h1>
      {orderMode === 'whatsapp' && <p className="skp-note">WhatsApp opened in a new tab. If it did not, use the button below and press send.</p>}
      <p>Your order number is</p>
      <p className="skp-ordernum">{result.orderNumber}</p>
      <p className="skp-note">{title} · {rupees(result.amountPaise)}. Your design is saved exactly as you approved it.</p>
      <div className="skp-row skp-actions">
        <a className="skp-btn primary" href={WHATSAPP + encodeURIComponent(result.whatsappText)} target="_blank" rel="noopener noreferrer">Send order on WhatsApp</a>
        {hasLink && <Link className="skp-btn" to={track}>Track my order</Link>}
      </div>
      {hasLink
        ? <p className="skp-note">Bookmark the tracking page or keep the WhatsApp message: the tracking link is shown only once and is the key to your order details.</p>
        : <p className="skp-note">This order was already placed from this device. Use the tracking link from your first confirmation, or ask us on WhatsApp with your order number.</p>}
      <button type="button" className="skp-btn" onClick={onAnother}>Back to the design</button>
    </div>
  );
}

// "What will it cost for my quantity?" The server works out every amount; this
// screen only sends choices and shows the answer.
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FaPen, FaWhatsapp } from 'react-icons/fa';
import { SHOP, count, money, paise, productMessage, waLink, waShare } from '../lib.mjs';
import { api } from './http.js';
import { shopApi, shopMessage } from '../../components/store/shopApi';
import { SaveButton, ShareButton } from './CardGrid';
import { EnquiryDialog } from './EnquiryForm';
import { trackAnalyticsEvent } from '../../hooks/analytics.js';

const SERVICES = [['card', 'Cards'], ['design', 'Design'], ['printing', 'Printing'], ['packing', 'Packing'], ['nameLabel', 'Name labels']];
const addonText = (c) => ({ per_piece: `${money(c.amount)} each`, per_sqft: `${money(c.amount)} per sq ft`, per_running_ft: `${money(c.amount)} per running ft`, flat: money(c.amount), percent: `${c.amount}%` })[c.priceType] || '';
const rateText = (x) => (x.rate == null ? 'we will quote' : { per_piece: `${paise(x.rate)} each`, per_100: `${paise(x.rate)} per 100`, flat: paise(x.rate), percent: `${x.rate / 100}%` }[x.type]);

/** Size, paper, GSM… for items priced from a MIS price list. Each answer narrows the next. */
function PriceList({ product, choices, complete, onChange }) {
  const [state, setState] = useState({ options: product.pricing.options.map((o) => ({ ...o, values: [] })), complete: false }), key = JSON.stringify(choices);
  useEffect(() => {
    const c = new AbortController();
    api('/api/mis-catalogue/price-choices', { method: 'POST', body: { productUuid: product.id, choices }, signal: c.signal }).then(({ result }) => {
      setState(result);
      const settled = Object.fromEntries(result.options.filter((o) => o.value).map((o) => [o.key, o.value]));
      if (JSON.stringify(settled) !== key || result.complete !== complete) onChange(settled, result.complete);
    }).catch(() => {});
    return () => c.abort();
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (at, v) => { const next = {}; for (const [i, o] of state.options.entries()) { if (i < at && choices[o.key]) next[o.key] = choices[o.key]; if (i === at && v) next[o.key] = v; } onChange(next, false); };
  return <div className="sk-store-choices">{state.options.map((o, i) => <label key={o.key} className="sk-store-field">{o.name}<select value={choices[o.key] || ''} disabled={!o.values.length} onChange={(e) => pick(i, e.target.value)}><option value="">Choose</option>{o.values.map((v) => <option key={v}>{v}</option>)}</select></label>)}</div>;
}

const Tick = ({ key, on, radio, label, detail, ...input }) => <label key={key} className={on ? 'is-on' : ''}><input type={radio ? 'radio' : 'checkbox'} name={radio || undefined} checked={on} {...input} />{label}{detail && <> <small>{detail}</small></>}</label>;

export default function Estimator({ product, whatsapp }) {
  const navigate = useNavigate();
  const wedding = product.kind === 'wedding_card', list = product.pricing?.pricingType === 'price_table', sqft = product.pricing?.pricingType === 'per_sqft' || product.pricing?.mode === 'sqft';
  const priced = product.price != null, out = product.availability === 'out_of_stock';
  const [f, setF] = useState(() => ({
    qty: String(Math.max(product.minQty, wedding ? 200 : 1)), selected: ['card', 'design', 'printing', 'packing'], width: '', height: '', sizeUnit: product.pricing?.sizeUnit || 'ft', extras: [], delivery: '', choices: {}, complete: false,
    addons: Object.fromEntries((product.options || []).map((o) => [o.optionUuid, o.choices.filter((c) => c.isDefault).map((c) => c.choiceUuid)]).filter(([, v]) => v.length)),
  }));
  const [r, setR] = useState({ status: 'idle' }), [busy, setBusy] = useState(''), [note, setNote] = useState(''), [ask, setAsk] = useState(''), [pdf, setPdf] = useState(null);
  const set = (patch) => { setPdf(null); setF((x) => ({ ...x, ...patch })); };
  const ready = Number(f.qty) >= 1 && (!sqft || (Number(f.width) > 0 && Number(f.height) > 0)) && (!list || f.complete);
  const body = useMemo(() => ({
    productUuid: product.id, qty: Number(f.qty), ...(wedding ? { selected: f.selected } : {}), ...(sqft ? { width: Number(f.width), height: Number(f.height), sizeUnit: f.sizeUnit } : {}), ...(list ? { choices: f.choices } : {}),
    ...(Object.keys(f.addons).length ? { addons: f.addons } : {}), ...(f.extras.length ? { extras: f.extras } : {}), ...(f.delivery ? { delivery: f.delivery } : {}),
  }), [f, product.id, wedding, sqft, list]);

  useEffect(() => {
    if (!priced || !ready) { setR({ status: 'idle' }); return undefined; }
    const c = new AbortController(), t = setTimeout(() => {
      api('/api/storefront/estimate', { method: 'POST', body, signal: c.signal }).then(({ estimate }) => { setR({ status: 'ready', e: estimate }); })
        .catch((error) => { if (!c.signal.aborted) setR({ status: 'error', message: error.message }); });
    }, 250);
    return () => { clearTimeout(t); c.abort(); };
  }, [body, priced, ready]);

  const labels = [...(f.selected && wedding ? SERVICES.filter(([k]) => f.selected.includes(k) && k !== 'card').map(([, l]) => l) : []), ...product.extras.filter((x) => f.extras.includes(x.id)).map((x) => x.label)];
  const text = (v = {}) => productMessage({ product, origin: SHOP.origin, qty: Number(v.quantity || f.qty), estimatePaise: r.e?.totalPaise, weddingDate: v.weddingDate, place: v.city, choices: labels });
  const changed = () => trackAnalyticsEvent('estimate_view', { productId: product.id });
  const toggle = (key, id) => { changed(); set({ [key]: f[key].includes(id) ? f[key].filter((x) => x !== id) : [...f[key], id] }); };
  const cart = async (then) => {
    setBusy(then); setNote('');
    try {
      const line = await shopApi.add(body);
      trackAnalyticsEvent(then === 'studio' ? 'personalise_start' : 'cart_add', { productId: product.id });
      navigate(then === 'studio' ? `/cart/${line.cartItemUuid}/studio?tools=1` : '/cart');
    } catch (error) { setNote(shopMessage(error, 'Could not add this item. Please try again.')); setBusy(''); }
  };
  const makePdf = async () => { setBusy('pdf'); setNote(''); try { setPdf(await api('/api/storefront/quotations', { method: 'POST', body })); trackAnalyticsEvent('quote_request', { productId: product.id, value: r.e?.totalPaise }); } catch (error) { setNote(error.message); } setBusy(''); };
  const canCart = !out && (priced ? r.status === 'ready' : ready);

  return (
    <>
      {out && <p className="sk-error">This card is out of stock. Ask us for one like it.</p>}
      <div className="sk-store-options">
        <label className="sk-store-field">Quantity<input type="number" min={product.minQty} max="1000000" step="1" inputMode="numeric" value={f.qty} onChange={(e) => { changed(); set({ qty: e.target.value }); }} /></label>
        {wedding && <div className="st-qty" role="group" aria-label="Common quantities">{product.quantities.filter((q) => q >= product.minQty).map((q) => <button key={q} type="button" aria-pressed={Number(f.qty) === q} onClick={() => { changed(); set({ qty: String(q) }); }}>{count(q)}</button>)}</div>}
        {product.minQty > 1 && <p className="sk-muted">Smallest order: {count(product.minQty)}</p>}
        {list && <PriceList product={product} choices={f.choices} complete={f.complete} onChange={(choices, complete) => set({ choices, complete })} />}
        {sqft && <div className="sk-store-size"><label className="sk-store-field">Width<input type="number" min="0" step="any" inputMode="decimal" value={f.width} onChange={(e) => set({ width: e.target.value })} /></label><label className="sk-store-field">Height<input type="number" min="0" step="any" inputMode="decimal" value={f.height} onChange={(e) => set({ height: e.target.value })} /></label>
          {list ? <p className="sk-muted">in {f.sizeUnit === 'in' ? 'inches' : 'feet'}</p> : <label className="sk-store-field">Unit<select value={f.sizeUnit} onChange={(e) => set({ sizeUnit: e.target.value })}><option value="ft">ft</option><option value="in">inch</option><option value="cm">cm</option><option value="mm">mm</option></select></label>}</div>}
        {wedding && priced && <fieldset className="sk-store-services"><legend>Include</legend>{SERVICES.map(([k, l]) => Tick({ key: k, on: f.selected.includes(k), disabled: k === 'card', onChange: () => toggle('selected', k), label: l }))}</fieldset>}
        {(product.options || []).map((o) => <fieldset key={o.optionUuid} className="sk-store-services"><legend>{o.name}</legend>{o.help && <p className="sk-muted">{o.help}</p>}{o.choices.map((c) => { const picked = f.addons[o.optionUuid] || [], on = picked.includes(c.choiceUuid), many = o.selection === 'many';
          return Tick({ key: c.choiceUuid, on, radio: many ? '' : 'o' + o.optionUuid, onChange: () => set({ addons: { ...f.addons, [o.optionUuid]: many ? (on ? picked.filter((x) => x !== c.choiceUuid) : [...picked, c.choiceUuid]) : [c.choiceUuid] } }), label: c.label, detail: addonText(c) }); })}</fieldset>)}
        {product.extras.length > 0 && <details className="st-extras"><summary>Extras{f.extras.length > 0 && ` (${f.extras.length})`}</summary><div className="sk-store-services">{product.extras.map((x) => Tick({ key: x.id, on: f.extras.includes(x.id), onChange: () => toggle('extras', x.id), label: x.label, detail: rateText(x) }))}</div></details>}
        {product.delivery.length > 0 && <fieldset className="sk-store-services"><legend>Delivery</legend>{product.delivery.map((d) => Tick({ key: d.id, on: f.delivery === d.id, radio: 'delivery', onChange: () => set({ delivery: d.id }), label: d.label, detail: d.pricePaise > 0 ? paise(d.pricePaise) : '' }))}</fieldset>}

        <div className="sk-store-quote" aria-live="polite" aria-busy={r.status === 'idle' && ready && priced}>
          {!priced && <p><b>{product.priceHeld ? 'We are checking this price.' : 'Price on request.'}</b> Tell us your quantity and we will send the price.</p>}
          {priced && !ready && <span className="sk-muted">{list ? 'Pick each option to see your price.' : sqft ? 'Enter the size to see the price.' : 'Enter a quantity to see the price.'}</span>}
          {r.status === 'error' && <span className="sk-error">{r.message}</span>}
          {r.status === 'ready' && <>
            <ul className="sk-store-quote-lines">{r.e.lines.map((l) => <li key={l.label + l.detail}><span>{l.label} <small>{l.detail}</small></span><span>{paise(l.paise)}</span></li>)}
              {r.e.discount && <li><span>{r.e.discount.label}</span><span>− {paise(r.e.discount.paise)}</span></li>}
              {r.e.delivery?.paise > 0 && <li><span>{r.e.delivery.label}</span><span>{paise(r.e.delivery.paise)}</span></li>}
              {r.e.tax && <li><span>{r.e.tax.label}</span><span>{paise(r.e.tax.paise)}</span></li>}</ul>
            <span>Estimated total<br /><span className="sk-muted">{paise(r.e.effectivePaise)} for each {product.unit === 'card' ? 'card' : 'piece'}</span></span><strong>{paise(r.e.totalPaise)}</strong>
            {r.e.toQuote.length > 0 && <p className="sk-muted">Not included yet: {r.e.toQuote.join(', ')}. We will quote these.</p>}
            <p className="sk-muted">This is an estimate, not the final price. {r.e.taxNote}</p>
          </>}
        </div>
      </div>

      <div className="st-buy">
        <button type="button" className="sk-store-btn" disabled={!canCart || Boolean(busy)} onClick={() => cart('studio')}><FaPen aria-hidden="true" /> {busy === 'studio' ? 'Opening…' : 'Edit'}</button>
        <button type="button" className="sk-store-btn primary" disabled={!canCart || Boolean(busy)} onClick={() => cart('cart')}>{busy === 'cart' ? 'Opening…' : 'Order'}</button>
        <a className="sk-store-btn st-wa" href={waLink(whatsapp, text())} target="_blank" rel="noopener noreferrer" data-wa={product.id}><FaWhatsapp aria-hidden="true" /> WhatsApp</a>
        <button type="button" className="sk-store-btn" onClick={() => setAsk('quotation')}>Get a quotation</button>
      </div>
      {note && <p className="sk-error" role="alert">{note}</p>}
      <div className="st-minor">
        <SaveButton card={product} withText className="st-link" /><ShareButton card={product} />
        <button type="button" className="st-link" onClick={() => setAsk('sample')}>Request a sample</button>
        {r.status === 'ready' && (pdf ? <a className="st-link" href={pdf.pdf} target="_blank" rel="noopener noreferrer">Open PDF {pdf.number}</a> : <button type="button" className="st-link" disabled={busy === 'pdf'} onClick={makePdf}>{busy === 'pdf' ? 'Making the PDF…' : 'Estimate as PDF'}</button>)}
        {pdf && <a className="st-link" target="_blank" rel="noopener noreferrer" data-wa={product.id} href={waShare(`${product.name}: estimate ${paise(pdf.estimate.totalPaise)} for ${count(pdf.estimate.qty)}\n${SHOP.origin}${pdf.pdf}`)}>Send PDF on WhatsApp</a>}
      </div>
      <EnquiryDialog open={Boolean(ask)} onClose={() => setAsk('')} kind={ask || 'enquiry'} title={ask === 'sample' ? 'Request a sample' : 'Get a quotation'} submit={ask === 'sample' ? 'Request sample' : 'Send request'} whatsapp={whatsapp} message={text} event={ask === 'sample' ? 'sample_request' : 'enquiry_submit'} value={r.e?.totalPaise || 0}
        askQuantity={false} payload={{ products: [product.id], quantity: Number(f.qty) || undefined, choices: labels, options: body }} />
    </>
  );
}

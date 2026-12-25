'use client';
// "What will it cost for my quantity?" The server works out every amount; this
// screen only sends choices and shows the answer.
import { useEffect, useMemo, useState } from 'react';
import { SHOP, count, money, paise, productMessage, waLink, waShare } from '../lib.mjs';
import { WhatsApp } from '../icons';
import { api } from './http.js';
import { addToCart } from './store.js';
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
  return <div className="st-fields">{state.options.map((o, i) => <label key={o.key}>{o.name}<select value={choices[o.key] || ''} disabled={!o.values.length} onChange={(e) => pick(i, e.target.value)}><option value="">Choose</option>{o.values.map((v) => <option key={v}>{v}</option>)}</select></label>)}</div>;
}

export default function Estimator({ product, whatsapp }) {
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
      const line = await addToCart(body);
      if (then === 'studio') { trackAnalyticsEvent('personalise_start', { productId: product.id }); window.location.href = `/cart/${line.cartItemUuid}/studio`; } else window.location.href = '/cart';
    } catch (error) { setNote(error.message); setBusy(''); }
  };
  const makePdf = async () => { setBusy('pdf'); setNote(''); try { setPdf(await api('/api/storefront/quotations', { method: 'POST', body })); trackAnalyticsEvent('quote_request', { productId: product.id, value: r.e?.totalPaise }); } catch (error) { setNote(error.message); } setBusy(''); };
  const canCart = !out && (priced ? r.status === 'ready' : ready);

  return (
    <div className="st-estimate">
      {out && <p className="st-warn">This card is out of stock. Ask us for one like it.</p>}
      <fieldset className="st-qty"><legend>How many?</legend>
        {wedding && <div className="st-quick-qty">{product.quantities.filter((q) => q >= product.minQty).map((q) => <button key={q} type="button" aria-pressed={Number(f.qty) === q} onClick={() => { changed(); set({ qty: String(q) }); }}>{count(q)}</button>)}</div>}
        <label>{wedding ? 'Or enter a number' : 'Quantity'}<input type="number" min={product.minQty} max="1000000" step="1" inputMode="numeric" value={f.qty} onChange={(e) => { changed(); set({ qty: e.target.value }); }} /></label>
        {product.minQty > 1 && <p className="st-note">Smallest order: {count(product.minQty)}</p>}
      </fieldset>
      {list && <PriceList product={product} choices={f.choices} complete={f.complete} onChange={(choices, complete) => set({ choices, complete })} />}
      {sqft && <div className="st-fields is-3"><label>Width<input type="number" min="0" step="any" inputMode="decimal" value={f.width} onChange={(e) => set({ width: e.target.value })} /></label><label>Height<input type="number" min="0" step="any" inputMode="decimal" value={f.height} onChange={(e) => set({ height: e.target.value })} /></label>
        {list ? <p className="st-note">in {f.sizeUnit === 'in' ? 'inches' : 'feet'}</p> : <label>Unit<select value={f.sizeUnit} onChange={(e) => set({ sizeUnit: e.target.value })}><option value="ft">feet</option><option value="in">inches</option><option value="cm">cm</option><option value="mm">mm</option></select></label>}</div>}
      {wedding && priced && <fieldset className="st-ticks"><legend>Include</legend>{SERVICES.map(([k, l]) => <label key={k}><input type="checkbox" checked={f.selected.includes(k)} disabled={k === 'card'} onChange={() => toggle('selected', k)} />{l}</label>)}</fieldset>}
      {(product.options || []).map((o) => <fieldset key={o.optionUuid} className="st-ticks"><legend>{o.name}</legend>{o.help && <p className="st-note">{o.help}</p>}{o.choices.map((c) => { const now = f.addons[o.optionUuid] || [], on = now.includes(c.choiceUuid), many = o.selection === 'many';
        return <label key={c.choiceUuid}><input type={many ? 'checkbox' : 'radio'} name={'o' + o.optionUuid} checked={on} onChange={() => set({ addons: { ...f.addons, [o.optionUuid]: many ? (on ? now.filter((x) => x !== c.choiceUuid) : [...now, c.choiceUuid]) : [c.choiceUuid] } })} />{c.label} <small>{addonText(c)}</small></label>; })}</fieldset>)}
      {product.extras.length > 0 && <details className="st-extras"><summary>Extras{f.extras.length > 0 && ` (${f.extras.length})`}</summary><div className="st-ticks">{product.extras.map((x) => <label key={x.id}><input type="checkbox" checked={f.extras.includes(x.id)} onChange={() => toggle('extras', x.id)} />{x.label} <small>{rateText(x)}</small></label>)}</div></details>}
      {product.delivery.length > 0 && <fieldset className="st-ticks"><legend>Delivery</legend>{product.delivery.map((d) => <label key={d.id}><input type="radio" name="delivery" checked={f.delivery === d.id} onChange={() => set({ delivery: d.id })} />{d.label}{d.pricePaise > 0 && <small> {paise(d.pricePaise)}</small>}</label>)}{product.delivery.find((d) => d.id === f.delivery)?.note && <p className="st-note">{product.delivery.find((d) => d.id === f.delivery).note}</p>}</fieldset>}

      <div className="st-sum" aria-live="polite" aria-busy={r.status === 'idle' && ready && priced}>
        {!priced && <p><b>{product.priceHeld ? 'We are checking this price' : 'Price on request'}</b><br />Tell us your quantity and we will send the price.</p>}
        {priced && !ready && <p>{list ? 'Choose each option to see the price.' : sqft ? 'Enter the size to see the price.' : 'Enter a quantity to see the price.'}</p>}
        {r.status === 'error' && <p className="st-error">{r.message}</p>}
        {r.status === 'ready' && <>
          <dl>{r.e.lines.map((l) => <div key={l.label + l.detail}><dt>{l.label}<small>{l.detail}</small></dt><dd>{paise(l.paise)}</dd></div>)}
            {r.e.discount && <div><dt>{r.e.discount.label}</dt><dd>− {paise(r.e.discount.paise)}</dd></div>}
            {r.e.delivery?.paise > 0 && <div><dt>{r.e.delivery.label}</dt><dd>{paise(r.e.delivery.paise)}</dd></div>}
            {r.e.tax && <div><dt>{r.e.tax.label}</dt><dd>{paise(r.e.tax.paise)}</dd></div>}
            <div className="is-total"><dt>Estimated total</dt><dd>{paise(r.e.totalPaise)}</dd></div></dl>
          <p>{paise(r.e.effectivePaise)} for each {product.unit === 'card' ? 'card' : 'piece'}, everything above included.</p>
          {r.e.toQuote.length > 0 && <p>Not included yet: {r.e.toQuote.join(', ')}. We will quote these.</p>}
          <p className="st-note">This is an estimate, not the final price. We confirm the amount before you order. {r.e.taxNote}</p>
        </>}
      </div>

      <div className="st-buy">
        <a className="st-btn is-wa" href={waLink(whatsapp, text())} target="_blank" rel="noopener noreferrer" data-wa={product.id}><WhatsApp size={20} />Ask on WhatsApp</a>
        <button type="button" className="st-btn" disabled={!canCart || Boolean(busy)} onClick={() => cart('cart')}>{busy === 'cart' ? 'Adding…' : 'Add to cart'}</button>
        <button type="button" className="st-btn is-line" disabled={!canCart || Boolean(busy)} onClick={() => cart('studio')}>{busy === 'studio' ? 'Opening…' : 'Personalise design'}</button>
        <button type="button" className="st-btn is-line" onClick={() => setAsk('quotation')}>Get a quotation</button>
      </div>
      {note && <p className="st-error" role="alert">{note}</p>}
      <div className="st-minor">
        <SaveButton card={product} withText className="st-text" /><ShareButton card={product} withText className="st-text" />
        <button type="button" className="st-text" onClick={() => setAsk('sample')}>Request a sample</button>
        {r.status === 'ready' && (pdf ? <a className="st-text" href={pdf.pdf} target="_blank" rel="noopener noreferrer">Open PDF {pdf.number}</a> : <button type="button" className="st-text" disabled={busy === 'pdf'} onClick={makePdf}>{busy === 'pdf' ? 'Making the PDF…' : 'Estimate as PDF'}</button>)}
        {pdf && <a className="st-text" target="_blank" rel="noopener noreferrer" data-wa={product.id} href={waShare(`${product.name}: estimate ${paise(pdf.estimate.totalPaise)} for ${count(pdf.estimate.qty)}\n${SHOP.origin}${pdf.pdf}`)}>Send PDF on WhatsApp</a>}
      </div>
      <EnquiryDialog open={Boolean(ask)} onClose={() => setAsk('')} kind={ask || 'enquiry'} title={ask === 'sample' ? 'Request a sample' : 'Get a quotation'} submit={ask === 'sample' ? 'Request sample' : 'Send request'} whatsapp={whatsapp} message={text} event={ask === 'sample' ? 'sample_request' : 'enquiry_submit'} value={r.e?.totalPaise || 0}
        askQuantity={false} payload={{ products: [product.id], quantity: Number(f.qty) || undefined, choices: labels, options: body }} />
    </div>
  );
}

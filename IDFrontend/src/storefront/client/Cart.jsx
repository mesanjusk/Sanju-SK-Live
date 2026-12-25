'use client';
// The cart is a list to be priced, not a checkout: the customer sends it, the
// shop answers with a final price, and only then is it an order.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Trash, WhatsApp } from '../icons';
import { count, money, photo, waLink } from '../lib.mjs';
import { attemptId, mine, setCartCount } from './store.js';
import { enquirySource, trackAnalyticsEvent } from '../../hooks/analytics.js';

const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const optionText = (o, addons = []) => [`${count(o.qty)} pieces`, o.width ? `${o.width} × ${o.height} ${o.sizeUnit}` : '', ...addons.map((a) => a.replace(/^[^:]+:\s*/, ''))].filter(Boolean).join(', ');
const wording = (p) => { const words = Object.values(p?.fields || {}).filter((v) => String(v || '').trim()); return words.length ? words.slice(0, 2).join(', ') + (words.length > 2 ? '…' : '') : p?.layout?.some((b) => b.t) ? 'Your design is saved' : ''; };

function Line({ item, busy, onRemove }) {
  const { product: p, options, price } = item, words = wording(item.print);
  return (
    <li className="st-line">
      <a href={'/catalogue/' + p.productUuid} className="st-line-pic">{p.image ? <img src={photo(p.image, 240)} alt="" width="96" height="120" /> : <span>{p.title.replace(/[()]/g, '')}</span>}</a>
      <div><h2><a href={'/catalogue/' + p.productUuid}>{p.title}</a></h2><p>{optionText(options, price?.addons)}</p><p className="st-note">{words ? `Wording: ${words}` : 'No wording added yet'}</p>
        <p className="st-actions"><a className="st-text" href={`/cart/${item.cartItemUuid}/studio`}>{words ? 'Edit wording' : 'Add wording'}</a><button type="button" className="st-text" disabled={busy} onClick={() => onRemove(item)}><Trash size={18} />Remove<span className="st-sr"> {p.title}</span></button></p></div>
      <p className="st-line-price">{price.total != null ? money(price.total) : price.priceOnRequest ? 'Price to confirm' : <span className="st-error">{price.error || 'No longer available'}</span>}</p>
    </li>
  );
}

export default function Cart({ whatsapp }) {
  const [cart, setCart] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [done, setDone] = useState(null);
  const [f, setF] = useState({ name: '', mobile: '', weddingDate: '', neededBy: '', method: 'pickup', address: '', city: '', pincode: '', notes: '' });
  const attempt = useRef(''), started = useRef(false);
  const load = useCallback(() => mine('/api/shop/cart').then((c) => { setCart(c); setCartCount(c.items.length); setError(''); if (c.customer) setF((x) => ({ ...x, name: x.name || c.customer.name, mobile: x.mobile || c.customer.mobile })); }).catch((e) => { setError(e.message); setCart((c) => c || false); }), []);
  useEffect(() => { attempt.current = attemptId(); load(); }, [load]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const remove = async (item) => { setBusy(true); try { await mine('/api/shop/cart/items/' + item.cartItemUuid, { method: 'DELETE' }); await load(); } catch (e) { setError(e.message); } setBusy(false); };
  const send = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const r = await mine('/api/shop/cart/confirm', { method: 'POST', body: { attemptId: attempt.current, name: f.name, mobile: f.mobile, notes: f.notes, weddingDate: f.weddingDate, neededBy: f.neededBy, delivery: { method: f.method, address: f.address, city: f.city, pincode: f.pincode }, attribution: enquirySource() } });
      attempt.current = attemptId(); trackAnalyticsEvent('quote_request', { value: Math.round((r.estimate || 0) * 100) });
      setDone(r); await load(); window.scrollTo({ top: 0 });
    } catch (err) { setError(err.message); }
    setBusy(false);
  };
  if (cart === null) return <p className="st-more" role="status">Opening your cart…</p>;
  if (!cart) return <div className="st-empty"><p role="alert">{error}</p><p><button type="button" className="st-btn" onClick={load}>Try again</button></p></div>;
  return (
    <>
      {done && (
        <section className="st-callout" role="status"><h2><Check size={24} /> Request sent</h2><p>Your number is <b>{done.orderNumber}</b>. We will check it and send you the final price. It becomes an order only after you approve that price.</p>
          <p className="st-actions"><a className="st-btn is-wa" href={waLink(whatsapp, done.whatsappText)} target="_blank" rel="noopener noreferrer" data-wa=""><WhatsApp size={20} />Tell us on WhatsApp too</a>{done.link && <a className="st-btn is-line" href={done.link}>See its status</a>}</p></section>
      )}
      {!cart.items.length && !done && <div className="st-empty"><h2>Your cart is empty</h2><p>Add the cards or products you want priced together.</p><p className="st-actions"><a className="st-btn" href="/shop/wedding-cards">See wedding cards</a><a className="st-btn is-line" href="/shortlist">Open my shortlist</a></p></div>}
      {cart.items.length > 0 && (
        <div className="st-cart">
          <ul aria-label="Items in your cart">{cart.items.map((i) => <Line key={i.cartItemUuid} item={i} busy={busy} onRemove={remove} />)}</ul>
          <form className="st-form" onSubmit={send} onFocus={() => { if (!started.current) { started.current = true; trackAnalyticsEvent('checkout_start'); } }}>
            <div className="st-sum"><dl><div className="is-total"><dt>Estimated total</dt><dd>{money(cart.subtotal)}{cart.needsQuote ? ' +' : ''}</dd></div></dl><p className="st-note">{cart.needsQuote ? 'Some items will be priced by us. ' : ''}This is an estimate. We confirm the final price before anything is printed. You do not pay here.</p></div>
            <h2>Where should we send the final price?</h2>
            <div className="st-fields">
              <label>Your name<input required minLength={2} maxLength={80} autoComplete="name" value={f.name} onChange={set('name')} /></label>
              <label>Mobile number<input required inputMode="tel" autoComplete="tel" maxLength={16} pattern="[0-9+\s\-]{10,16}" title="10-digit mobile number" value={f.mobile} onChange={set('mobile')} /></label>
              <label>Wedding or event date<input type="date" min={today()} value={f.weddingDate} onChange={set('weddingDate')} /></label>
              <label>Needed by<input type="date" min={today()} value={f.neededBy} onChange={set('neededBy')} /></label>
            </div>
            <fieldset className="st-ticks"><legend>Delivery</legend><label><input type="radio" name="method" checked={f.method === 'pickup'} onChange={() => setF({ ...f, method: 'pickup' })} />Collect from the Gondia showroom</label><label><input type="radio" name="method" checked={f.method === 'delivery'} onChange={() => setF({ ...f, method: 'delivery' })} />Deliver to my address</label></fieldset>
            {f.method === 'delivery' && <div className="st-fields"><label className="is-wide">Address<textarea required minLength={8} maxLength={400} rows={2} autoComplete="street-address" value={f.address} onChange={set('address')} /></label><label>City<input required minLength={2} maxLength={60} autoComplete="address-level2" value={f.city} onChange={set('city')} /></label><label>PIN code<input required inputMode="numeric" pattern="[1-9][0-9]{5}" title="6-digit PIN code" maxLength={6} autoComplete="postal-code" value={f.pincode} onChange={set('pincode')} /></label></div>}
            <label>Anything else<textarea rows={2} maxLength={1000} value={f.notes} onChange={set('notes')} /></label>
            {error && <p className="st-error" role="alert">{error}</p>}
            <p><button className="st-btn" disabled={busy}>{busy ? 'Sending…' : 'Send request for final price'}</button></p>
            <p className="st-note">We use these details only for this request. <a href="/order-information">How we use your details</a></p>
          </form>
        </div>
      )}
      {cart.orders.length > 0 && <section className="st-section" aria-labelledby="st-reqs"><h2 id="st-reqs">Your requests</h2><ul className="st-items">{cart.orders.map((o) => <li key={o.orderNumber} className="is-row"><span>{o.link ? <a href={o.link}><b>{o.orderNumber}</b></a> : <b>{o.orderNumber}</b>}<small>{new Date(o.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })}, {o.lineCount} {o.lineCount === 1 ? 'item' : 'items'}</small></span><span>{o.label}<small>{o.finalPaise != null ? `Final price ${money(o.finalPaise / 100)}` : o.estimate ? `Estimate ${money(o.estimate)}` : 'Price to confirm'}</small></span></li>)}</ul></section>}
    </>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { api } from './http.js';
import { count, paise, photo, waLink } from '../lib.mjs';
import { Link } from 'react-router-dom';
import { FaWhatsapp } from 'react-icons/fa';

const STEPS = [['enquiry', 'Request sent'], ['quotation_sent', 'Final price sent'], ['quotation_approved', 'Price approved'], ['order_confirmed', 'Order confirmed'], ['in_production', 'In production']];
const RANK = { enquiry: 0, quotation_requested: 0, quotation_sent: 1, quotation_approved: 2, order_confirmed: 3, payment_received: 3, in_production: 4 };
const MAKING = { new: 'Waiting to start', old_design: 'Your earlier design is being checked', designing: 'Artwork is being prepared', proof_sent: 'Proof sent for your approval', ready_for_print: 'Ready to print', printing: 'Printing', post_print: 'Finishing after print', fitting: 'Fitting, binding and packing', ready: 'Ready to collect or send', delivered: 'Delivered', hold: 'On hold', cancelled: 'Cancelled' };
const date = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });

const SITE = { published: 'Live. Share the link with your guests.', paused: 'Paused. Guests cannot open it now.', draft: 'We check it and publish it for you.' };
function Websites({ list }) {
  return (
    <section className="sk-cart-register"><h2>{list.length > 1 ? 'Your wedding websites' : 'Your wedding website'}</h2>
      {list.map((w, i) => (
        <div key={i}>
          <p>{w.names && <b>{w.names}. </b>}{SITE[w.state]}</p>
          <p className="st-actions">
            {w.url && <a className="sk-store-btn primary" href={w.url}>Open website</a>}
            {w.editUrl && <a className="sk-store-btn" href={w.editUrl}>Edit</a>}
          </p>
        </div>
      ))}
    </section>
  );
}

export default function OrderStatus({ whatsapp }) {
  const [o, setO] = useState({ status: 'loading' }), [change, setChange] = useState(''), [note, setNote] = useState(''), [busy, setBusy] = useState(false);
  const ref = () => window.location.hash.slice(1);
  const load = useCallback(() => (ref() ? api('/api/storefront/order-status', { method: 'POST', body: { ref: ref() } }).then((d) => setO({ status: 'ready', d })).catch((e) => setO({ status: 'error', message: e.message })) : setO({ status: 'error', message: 'Open this page from the link we gave you after you sent your request, or from your cart.' })), []);
  useEffect(() => { load(); window.addEventListener('hashchange', load); return () => window.removeEventListener('hashchange', load); }, [load]);
  if (o.status === 'loading') return <div className="sk-store-skeleton" style={{ height: 220 }} aria-busy="true" />;
  if (o.status === 'error') return <div className="sk-store-empty"><h1>We could not open this request</h1><p>{o.message}</p><p className="st-actions"><Link className="sk-store-btn primary" to="/cart">Open my cart</Link><a className="sk-store-btn" href={waLink(whatsapp, 'Hello SANJU SK Digital, I would like to know the status of my request.')} target="_blank" rel="noopener noreferrer">Ask on WhatsApp</a></p></div>;
  const d = o.d, rank = RANK[d.journey];
  const answer = async (kind, decision) => {
    setBusy(true);
    try { const next = await api('/api/storefront/order-status/decision', { method: 'POST', body: { ref: ref(), kind, decision, note, seen: kind === 'quotation' ? d.finalPaise : d.proof.version } }); setO({ status: 'ready', d: next }); setChange(''); setNote(''); } catch (e) { setO({ status: 'ready', d, message: e.message }); }
    setBusy(false);
  };
  const Decide = ({ kind, yes }) => (change === kind
    ? <form className="st-form" onSubmit={(e) => { e.preventDefault(); answer(kind, 'changes'); }}><label className="sk-store-field">What should we change?<textarea required minLength={3} maxLength={800} rows={3} value={note} onChange={(e) => setNote(e.target.value)} /></label><p className="st-actions"><button type="submit" className="sk-store-btn primary" disabled={busy}>Send changes</button><button type="button" className="st-link" onClick={() => setChange('')}>Cancel</button></p></form>
    : <p className="st-actions"><button type="button" className="sk-store-btn primary" disabled={busy} onClick={() => { if (kind !== 'proof' || window.confirm('Have you checked every name, date, time and phone number? We print exactly what you approve.')) answer(kind, 'approved'); }}>{yes}</button><button type="button" className="sk-store-btn" onClick={() => setChange(kind)}>Ask for changes</button></p>);
  return (
    <div className="st-status">
      <h1>{d.cancelled ? 'Request cancelled' : d.label}</h1><p className="st-lead">{d.message}</p><p className="sk-muted">Number <b>{d.orderNumber}</b>, sent on {date(d.createdAt)}{d.name && ` by ${d.name}`}</p>
      {o.message && <p className="sk-error" role="alert">{o.message} <button type="button" className="st-link" onClick={load}>Reload</button></p>}
      {!d.cancelled && d.websites?.length > 0 && <Websites list={d.websites} />}
      {!d.cancelled && !d.free && <ol className="st-track-steps">{STEPS.map(([k, l], i) => <li key={k} className={i < rank ? 'is-done' : i === rank ? 'is-now' : ''} aria-current={i === rank ? 'step' : undefined}>{l}</li>)}</ol>}
      {d.canApproveQuote && <section className="sk-cart-register"><h2>Final price {paise(d.finalPaise)}</h2>{d.advancePaise > 0 && <p>Advance to start: {paise(d.advancePaise)}</p>}<p>Approving tells us to go ahead at this price. You do not pay on this page.</p>{Decide({ kind: 'quotation', yes: 'Approve this price' })}</section>}
      {d.proof && <section className="sk-cart-register"><h2>Proof {d.proof.version}</h2><a href={d.proof.url} target="_blank" rel="noopener noreferrer"><img className="st-proof" src={photo(d.proof.url, 900)} alt="Proof of your design. Opens full size." /></a>{d.canApproveProof ? <><p>Check the spelling of every name, the dates, times, address and phone numbers.</p>{Decide({ kind: 'proof', yes: 'Approve for printing' })}</> : <p>{d.proof.decision === 'approved' ? 'You approved this proof.' : 'You asked for changes. We will send a new proof.'}</p>}</section>}
      <div className="st-status-grid">
        <section><h2>Your items</h2><ul className="st-items">{d.lines.map((l, i) => <li key={i}><b>{l.title}</b>{l.design && <span>{l.design}</span>}{!l.website && <span>{count(l.qty)} pieces{l.extras.length > 0 && `, ${l.extras.join(', ')}`}</span>}<span>{l.website && l.estimate === 0 ? 'Free' : l.estimate == null ? 'Price to be confirmed' : `Estimate ${paise(l.estimate * 100)}`}</span></li>)}</ul></section>
        {!d.free && <section><h2>Amount</h2><dl className="sk-store-specs">{d.finalPaise != null ? <><div><dt>Final price</dt><dd>{paise(d.finalPaise)}</dd></div>{d.paidPaise > 0 && <div><dt>Paid</dt><dd>{paise(d.paidPaise)}</dd></div>}{d.balancePaise != null && <div><dt>Balance</dt><dd>{paise(d.balancePaise)}</dd></div>}</> : <div><dt>Website estimate</dt><dd>{d.estimatePaise ? paise(d.estimatePaise) : 'To be confirmed'}{d.needsQuote && d.estimatePaise > 0 ? ' + items to quote' : ''}</dd></div>}</dl></section>}
        {!d.free && <section><h2>Progress</h2><dl className="sk-store-specs">{rank >= 3 && <div><dt>Work</dt><dd>{MAKING[d.stage]}</dd></div>}{d.promisedOn && <div><dt>Promised for</dt><dd>{date(d.promisedOn)}</dd></div>}<div><dt>Delivery</dt><dd>{d.delivery?.method === 'delivery' ? `${d.delivery.address}, ${d.delivery.city} ${d.delivery.pincode}` : 'You will collect from the showroom'}</dd></div></dl></section>}
      </div>
      <p className="st-actions"><a className="sk-store-btn" href={waLink(whatsapp, `Hello SANJU SK Digital, this is about my request ${d.orderNumber}.`)} target="_blank" rel="noopener noreferrer"><FaWhatsapp aria-hidden="true" /> Ask about this on WhatsApp</a></p>
      <p className="sk-muted">Keep this link private. Anyone who has it can see and answer this request.</p>
    </div>
  );
}

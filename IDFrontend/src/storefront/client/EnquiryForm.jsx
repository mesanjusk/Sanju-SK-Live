// One form for every way of asking: a quotation, a sample, a package or a
// shortlist. It saves the enquiry first, then offers WhatsApp to continue.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { FaWhatsapp } from 'react-icons/fa';
import { waLink } from '../lib.mjs';
import { api } from './http.js';
import { attemptId } from './store.js';
import { Sheet } from './CardGrid';
import { enquirySource, trackAnalyticsEvent } from '../../hooks/analytics.js';

const KEY = 'sk_contact_v1';
const remembered = () => { try { return JSON.parse(sessionStorage.getItem(KEY)) || {}; } catch { return {}; } };
const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);

export default function EnquiryForm({ kind = 'enquiry', title, submit = 'Send', payload = {}, message, whatsapp, askQuantity = true, onDone, event = 'enquiry_submit', value = 0 }) {
  const [f, setF] = useState({ name: '', mobile: '', city: '', weddingDate: '', deliveryDate: '', quantity: '', budget: '', message: '', ok: false }), [state, setState] = useState({ busy: false, error: '', done: false });
  const attempt = useRef('');
  useEffect(() => { attempt.current = attemptId(); setF((x) => ({ ...x, ...remembered() })); }, []);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const send = async (e) => {
    e.preventDefault();
    setState({ busy: true, error: '', done: false });
    try {
      const { ok, ...rest } = f;
      await api('/api/storefront/enquiries', { method: 'POST', body: { ...rest, website: e.currentTarget.elements.website.value, quantity: Number(f.quantity) || undefined, followUpConsent: ok, kind, attribution: enquirySource(), attemptId: attempt.current, ...payload } });
      try { sessionStorage.setItem(KEY, JSON.stringify({ name: f.name, mobile: f.mobile, city: f.city, weddingDate: f.weddingDate })); } catch { /* private mode */ }
      trackAnalyticsEvent(event, { productId: payload.products?.[0] || '', value });
      attempt.current = attemptId();
      setState({ busy: false, error: '', done: true }); onDone?.(f);
    } catch (error) { setState({ busy: false, error: error.message, done: false }); }
  };
  if (state.done) {
    const text = typeof message === 'function' ? message(f) : message;
    return <div className="sk-cart-done" role="status"><h2>We have your enquiry</h2><p>We will call or message you on {f.mobile}. To talk now, continue on WhatsApp.</p><a className="sk-store-btn primary" href={waLink(whatsapp, text)} target="_blank" rel="noopener noreferrer" data-wa={payload.products?.[0] || ''}><FaWhatsapp aria-hidden="true" /> Continue on WhatsApp</a></div>;
  }
  return (
    <form className="st-form" onSubmit={send}>
      {title && <h2>{title}</h2>}
      <div className="st-fields">
        <label className="sk-store-field">Your name<input required minLength={2} maxLength={80} autoComplete="name" value={f.name} onChange={set('name')} /></label>
        <label className="sk-store-field">Mobile number<input required inputMode="tel" autoComplete="tel" maxLength={16} pattern="[0-9+\s\-]{10,16}" title="10-digit mobile number" value={f.mobile} onChange={set('mobile')} /></label>
        <label className="sk-store-field">City<input maxLength={60} autoComplete="address-level2" value={f.city} onChange={set('city')} /></label>
        <label className="sk-store-field">Wedding date<input type="date" min={today()} value={f.weddingDate} onChange={set('weddingDate')} /></label>
        {askQuantity && <label className="sk-store-field">How many<input type="number" min="1" inputMode="numeric" value={f.quantity} onChange={set('quantity')} /></label>}
        <label className="sk-store-field">Needed by<input type="date" min={today()} value={f.deliveryDate} onChange={set('deliveryDate')} /></label>
        <label className="sk-store-field is-wide">Budget, if you have one<input maxLength={40} value={f.budget} onChange={set('budget')} placeholder="For example ₹8,000 in total" /></label>
        <label className="sk-store-field is-wide">Anything else<textarea rows={2} maxLength={1000} value={f.message} onChange={set('message')} /></label>
      </div>
      <p className="st-trap" aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></p>
      <label className="st-check"><input type="checkbox" checked={f.ok} onChange={set('ok')} />You may also send me reminders about this enquiry on WhatsApp.</label>
      {state.error && <p className="sk-error" role="alert">{state.error}</p>}
      <button type="submit" className="sk-store-btn primary wide" disabled={state.busy}>{state.busy ? 'Sending…' : submit}</button>
      <p className="sk-muted">We use these details only to answer you. <Link className="st-link" to="/order-information">How we use your details</Link></p>
    </form>
  );
}

export const EnquiryDialog = ({ open, onClose, ...form }) => <Sheet open={open} onClose={onClose} label={form.title}><EnquiryForm {...form} /></Sheet>;

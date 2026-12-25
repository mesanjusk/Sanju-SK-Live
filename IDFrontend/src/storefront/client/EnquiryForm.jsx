'use client';
// One form for every way of asking: a quotation, a sample, a package or a
// shortlist. It saves the enquiry first, then offers WhatsApp to continue.
import { useEffect, useRef, useState } from 'react';
import { Check, Close, WhatsApp } from '../icons';
import { waLink } from '../lib.mjs';
import { api } from './http.js';
import { attemptId } from './store.js';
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
    return <div className="st-form-done" role="status"><h2><Check size={24} /> We have your enquiry</h2><p>We will call or message you on {f.mobile}. To talk now, continue on WhatsApp.</p><p className="st-actions"><a className="st-btn is-wa" href={waLink(whatsapp, text)} target="_blank" rel="noopener noreferrer" data-wa={payload.products?.[0] || ''}><WhatsApp size={20} />Continue on WhatsApp</a></p></div>;
  }
  return (
    <form className="st-form" onSubmit={send}>
      {title && <h2>{title}</h2>}
      <div className="st-fields">
        <label>Your name<input required minLength={2} maxLength={80} autoComplete="name" value={f.name} onChange={set('name')} /></label>
        <label>Mobile number<input required inputMode="tel" autoComplete="tel" maxLength={16} pattern="[0-9+\s\-]{10,16}" title="10-digit mobile number" value={f.mobile} onChange={set('mobile')} /></label>
        <label>City<input maxLength={60} autoComplete="address-level2" value={f.city} onChange={set('city')} /></label>
        <label>Wedding date<input type="date" min={today()} value={f.weddingDate} onChange={set('weddingDate')} /></label>
        {askQuantity && <label>How many<input type="number" min="1" inputMode="numeric" value={f.quantity} onChange={set('quantity')} /></label>}
        <label>Needed by<input type="date" min={today()} value={f.deliveryDate} onChange={set('deliveryDate')} /></label>
        <label className="is-wide">Budget, if you have one<input maxLength={40} value={f.budget} onChange={set('budget')} placeholder="For example ₹8,000 in total" /></label>
        <label className="is-wide">Anything else<textarea rows={2} maxLength={1000} value={f.message} onChange={set('message')} /></label>
      </div>
      <p className="st-trap" aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></p>
      <label className="st-check"><input type="checkbox" checked={f.ok} onChange={set('ok')} />You may also send me reminders about this enquiry on WhatsApp.</label>
      {state.error && <p className="st-error" role="alert">{state.error}</p>}
      <p><button type="submit" className="st-btn" disabled={state.busy}>{state.busy ? 'Sending…' : submit}</button></p>
      <p className="st-note">We use these details only to answer you. <a href="/order-information">How we use your details</a></p>
    </form>
  );
}

export function EnquiryDialog({ open, onClose, ...form }) {
  const ref = useRef(null);
  useEffect(() => { const d = ref.current; if (open && !d.open) d.showModal(); if (!open && d?.open) d.close(); }, [open]);
  return <dialog ref={ref} className="st-dialog" aria-label={form.title} onClose={onClose}><button type="button" className="st-round st-dialog-x" aria-label="Close" onClick={() => ref.current.close()}><Close size={20} /></button>{open && <EnquiryForm {...form} />}</dialog>;
}

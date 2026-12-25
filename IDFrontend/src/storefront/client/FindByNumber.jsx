'use client';
import { useState } from 'react';
import { api } from './http.js';

/** Opens the card straight away when one number matches; otherwise shows the results page. */
export default function FindByNumber() {
  const [q, setQ] = useState(''), [busy, setBusy] = useState(false), [note, setNote] = useState('');
  const go = async (e) => {
    e.preventDefault();
    if (!q.trim()) return;
    setBusy(true); setNote('');
    try {
      const r = await api('/api/storefront/catalogue?category=wedding-cards&q=' + encodeURIComponent(q.trim()));
      if (r.total === 1) { window.location.href = r.items[0].url; return; }
      if (r.total === 0) { setNote(`We do not have card ${q.trim()} on the website. Check the sticker, or ask us on WhatsApp.`); setBusy(false); return; }
    } catch { /* the results page will show what went wrong */ }
    window.location.href = '/shop/wedding-cards?q=' + encodeURIComponent(q.trim());
  };
  return (
    <form className="st-find" action="/shop/wedding-cards" method="get" onSubmit={go}>
      <label>Card number<input name="q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="For example M 508" maxLength={20} autoComplete="off" /></label>
      <button type="submit" className="st-btn" disabled={busy}>{busy ? 'Looking…' : 'Open card'}</button>
      {note && <p role="status">{note}</p>}
    </form>
  );
}

'use client';
import { useCallback, useEffect, useState } from 'react';
import { mine } from './store.js';
import { photo, priceText } from '../lib.mjs';
import { Plate } from './CardGrid';

export default function SharedShortlist() {
  const [s, setS] = useState({ status: 'loading' }), [name, setName] = useState('');
  const token = () => window.location.hash.slice(1);
  const load = useCallback(() => mine('/api/storefront/shared', { headers: { 'X-SK-Share': token() } }).then((d) => setS({ status: 'ready', ...d })).catch((e) => setS({ status: 'error', message: e.message })), []);
  useEffect(() => { try { setName(localStorage.getItem('sk_voter_name') || ''); } catch { /* private mode */ } load(); window.addEventListener('hashchange', load); return () => window.removeEventListener('hashchange', load); }, [load]);
  if (s.status === 'loading') return <p className="st-more" role="status">Opening the shortlist…</p>;
  if (s.status === 'error') return <div className="st-empty"><h1>This list cannot be opened</h1><p>{s.message}</p><p><a className="st-btn" href="/shop/wedding-cards">See wedding cards</a></p></div>;
  const vote = async (id, choice) => {
    try { localStorage.setItem('sk_voter_name', name); } catch { /* private mode */ }
    try { const r = await mine('/api/storefront/shared/votes', { method: 'POST', headers: { 'X-SK-Share': token() }, body: { product: id, choice, name } }); setS((x) => ({ ...x, votes: r.votes, note: '' })); } catch (e) { setS((x) => ({ ...x, note: e.message })); }
  };
  return (
    <>
      <div className="st-list-head"><h1>{s.name}</h1><p>{s.owner ? 'This is what your family sees.' : 'Someone in your family is choosing a wedding card. Tell them which ones you like.'}</p></div>
      <p className="st-voter"><label>Your name, so they know who voted<input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} autoComplete="given-name" /></label></p>
      {s.note && <p className="st-error" role="alert">{s.note}</p>}
      <ul className="st-ballot">{s.items.map((id) => s.cards[id]).filter(Boolean).map((c) => { const v = s.votes[c.id] || { yes: 0, maybe: 0, no: 0, mine: '' };
        return <li key={c.id}><a href={c.url}>{c.image ? <img src={photo(c.image.url, 480)} alt={c.image.alt || c.name} loading="lazy" width="360" height="480" /> : <Plate card={c} />}<span>{c.name}<small>{priceText(c)}</small></span></a>
          <div className="st-seg" role="group" aria-label={`Vote for ${c.name}`}>{[['yes', 'Yes'], ['maybe', 'Maybe'], ['no', 'No']].map(([k, l]) => <button key={k} type="button" aria-pressed={v.mine === k} onClick={() => vote(c.id, v.mine === k ? '' : k)}>{l} {v[k] > 0 && v[k]}</button>)}</div></li>; })}</ul>
    </>
  );
}

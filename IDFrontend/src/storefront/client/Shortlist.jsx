import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FaTrashAlt, FaWhatsapp } from 'react-icons/fa';
import { MasonrySkeleton } from '../../components/store/StoreMasonry';
import { SHOP, listMessage, waShare } from '../lib.mjs';
import { mine, saved, shareLink } from './store.js';
import CardGrid, { CompareTray } from './CardGrid';
import EnquiryForm from './EnquiryForm';

const API = '/api/storefront/shortlists';
export default function Shortlist({ whatsapp }) {
  const [data, setData] = useState(null), [at, setAt] = useState(''), [link, setLink] = useState({}), [note, setNote] = useState(''), [name, setName] = useState(''), [ask, setAsk] = useState(false);
  const load = useCallback(async () => {
    try {
      let d = await mine(API);
      // Hearts tapped while offline are added now.
      const known = new Set(d.lists.flatMap((l) => l.items)), missing = saved.get().filter((id) => !known.has(id));
      if (missing.length) { for (const id of missing.slice(0, 40)) await mine(API + '/save', { method: 'POST', body: { product: id, saved: true } }).catch(() => {}); d = await mine(API); }
      saved.set([...new Set(d.lists.flatMap((l) => l.items))]); setData(d); setAt((x) => (d.lists.some((l) => l.id === x) ? x : d.lists[0]?.id || '')); setNote('');
    } catch (e) { setNote(e.message); setData((x) => x || { lists: [], cards: {}, failed: true }); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const act = async (fn) => { setNote(''); try { await fn(); await load(); } catch (e) { setNote(e.message); } };
  if (!data) return <MasonrySkeleton count={4} />;
  const list = data.lists.find((l) => l.id === at), cards = (list?.items || []).map((id) => data.cards[id]).filter(Boolean), gone = (list?.items.length || 0) - cards.length;
  const share = () => act(async () => { const r = await mine(`${API}/${list.id}/share`, { method: 'POST', body: {} }); setLink({ ...link, [list.id]: SHOP.origin + r.link }); });
  const url = link[at];
  return (
    <>
      {note && <p className="sk-error" role="alert">{note} <button type="button" className="st-link" onClick={load}>Try again</button></p>}
      <div className="st-lists">
        {data.lists.map((l) => <button key={l.id} type="button" className={'st-chip' + (l.id === at ? ' is-active' : '')} aria-pressed={l.id === at} onClick={() => { setAt(l.id); setAsk(false); }}>{l.name} ({l.items.length})</button>)}
        {data.lists.length > 0 && <form onSubmit={(e) => { e.preventDefault(); if (name.trim()) act(async () => { const l = await mine(API, { method: 'POST', body: { name } }); setName(''); setAt(l.id); }); }}><label className="sk-visually-hidden" htmlFor="st-newlist">New list name</label><input id="st-newlist" value={name} onChange={(e) => setName(e.target.value)} placeholder="New list name" maxLength={50} /><button type="submit" className="sk-store-btn small" disabled={!name.trim()}>Add list</button></form>}
      </div>
      {!list || !cards.length ? (
        !data.failed && <div className="sk-store-empty"><h2>{list ? `Nothing in ${list.name} yet` : 'Save cards you like'}</h2><p>Tap the heart on any card to keep it here. You can then compare them and share the list with your family.</p><Link className="sk-store-btn primary" to="/shop/wedding-cards">See wedding cards</Link></div>
      ) : (
        <>
          <div className="sk-cart-register st-share">
            {list.shared || url ? <><p><b>This list is shared.</b> Anyone with the link can see it and vote. They cannot see your details.</p>{url ? <p className="st-actions"><a className="sk-store-btn primary" href={waShare(`Help us choose our wedding card. See the list and vote:\n${url}`)} target="_blank" rel="noopener noreferrer"><FaWhatsapp aria-hidden="true" /> Send on WhatsApp</a><button type="button" className="sk-store-btn" onClick={async () => setNote((await shareLink({ title: list.name, text: 'Help us choose our wedding card', url })) === 'copied' ? 'Link copied.' : '')}>Copy or share link</button></p> : <p className="sk-muted">For safety the link is shown only once. Make a new one to share again; the old link will stop working.</p>}
              <p className="st-actions"><button type="button" className="st-link" onClick={share}>Make a new link</button><button type="button" className="st-link" onClick={() => act(async () => { await mine(`${API}/${list.id}/share`, { method: 'DELETE' }); setLink({ ...link, [list.id]: '' }); })}>Stop sharing</button></p></>
              : <><p><b>Choose together.</b> Share this list with your family and let everyone vote.</p><p><button type="button" className="sk-store-btn primary" onClick={share}>Make a link to share</button></p></>}
          </div>
          <ul className="st-votes">{cards.filter((c) => list.votes[c.id]).map((c) => { const v = list.votes[c.id]; return <li key={c.id}><Link to={c.url}>{c.code || c.name}</Link> <b>{v.yes} yes</b>, {v.maybe} maybe, {v.no} no{v.names.length > 0 && <small> Liked by {v.names.join(', ')}</small>}</li>; })}</ul>
          <CardGrid cards={cards} compare whatsapp={whatsapp} />
          {gone > 0 && <p className="sk-muted">{gone} saved {gone === 1 ? 'card is' : 'cards are'} no longer available.</p>}
          <p className="st-actions">{!ask && <button type="button" className="sk-store-btn primary" onClick={() => setAsk(true)}>Ask for prices of this list</button>}<button type="button" className="st-link" onClick={() => { if (window.confirm(`Delete “${list.name}”?`)) act(() => mine(`${API}/${list.id}`, { method: 'DELETE' })); }}><FaTrashAlt aria-hidden="true" />Delete list</button></p>
          {ask && <div className="sk-cart-register"><EnquiryForm kind="shortlist" title={`Prices for ${cards.length} ${cards.length === 1 ? 'card' : 'cards'}`} submit="Send request" whatsapp={whatsapp} payload={{ products: cards.map((c) => c.id) }} message={listMessage({ name: list.name, cards, link: url })} /></div>}
          <CompareTray />
        </>
      )}
    </>
  );
}

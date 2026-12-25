// The existing shop's pins, with a heart, a quick look and a compare tick.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { FaHeart, FaRegEye, FaRegHeart, FaShareAlt, FaTimes, FaWhatsapp } from 'react-icons/fa';
import { Placeholder, pinHeight } from '../../components/store/StorePin';
import { dealColumns, useColumns } from '../../components/store/useColumns';
import { SHOP, count, photo, priceText, productMessage, waLink } from '../lib.mjs';
import { compared, saved, shareLink, toggleCompare, toggleSaved } from './store.js';

const asPin = (c) => ({ title: c.name, code: c.code, kind: c.kind, images: c.image ? [c.image.url] : [], imagePlaceholder: !c.image });

export function SaveButton({ card, className = 'st-round', withText }) {
  const on = saved.use().includes(card.id), [note, setNote] = useState('');
  const tap = () => toggleSaved(card.id).then(() => setNote(''), (e) => setNote(e.message));
  return (
    <><button type="button" className={className + (on ? ' is-on' : '')} aria-pressed={on} onClick={tap} aria-label={withText ? undefined : `${on ? 'Remove' : 'Save'} ${card.name}`}>{on ? <FaHeart aria-hidden="true" /> : <FaRegHeart aria-hidden="true" />}{withText && (on ? 'Saved' : 'Save')}</button>
      {note && <span className="sk-visually-hidden" role="alert">{note}</span>}</>
  );
}
export function ShareButton({ card, className = 'st-link' }) {
  const [done, setDone] = useState('');
  const tap = async () => { const r = await shareLink({ title: card.name, text: `${card.name}, ${priceText(card)}`, url: SHOP.origin + card.url, productId: card.id }); if (r) { setDone(r === 'copied' ? 'Link copied' : 'Shared'); setTimeout(() => setDone(''), 2500); } };
  return <button type="button" className={className} onClick={tap}><FaShareAlt aria-hidden="true" />{done || 'Share with family'}</button>;
}

function Card({ card, onQuick, compare }) {
  const picked = compared.use().includes(card.id), [full, setFull] = useState(false);
  return (
    <article className="sk-store-pin st-card">
      <Link to={card.url} className="sk-store-pin-media" aria-label={card.name}>
        {card.image ? <img src={photo(card.image.url, 480)} alt={card.image.alt || card.name} loading="lazy" decoding="async" /> : <Placeholder product={asPin(card)} />}
        {card.badge && <span className="sk-store-pin-badge">{card.badge}</span>}
      </Link>
      <Link to={card.url} className="sk-store-pin-text">
        <h3>{card.name}</h3>
        <p className={card.price == null ? 'is-ask' : ''}>{priceText(card)}</p>
        {card.availability === 'out_of_stock' ? <p>Out of stock</p> : card.minQty > 1 && <p>From {count(card.minQty)} pieces</p>}
      </Link>
      <span className="st-tools"><SaveButton card={card} /><button type="button" className="st-round is-quick" aria-label={`Quick look at ${card.name}`} onClick={() => onQuick(card)}><FaRegEye aria-hidden="true" /></button></span>
      {compare && <label className="st-compare"><input type="checkbox" checked={picked} onChange={() => setFull(!toggleCompare(card.id))} />{full ? <span role="alert">4 at most</span> : 'Compare'}</label>}
    </article>
  );
}

/** A panel over the page, as the size and options panel of the existing shop. */
export function Sheet({ open, onClose, label, children, wide }) {
  const ref = useRef(null);
  useEffect(() => { const d = ref.current; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);
  return (
    <dialog ref={ref} className="sk-store-sheet st-sheet" aria-label={label} onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current.close(); }}>
      {open && <div className={'sk-store-sheet-body' + (wide ? ' is-wide' : '')}><button type="button" className="st-round st-x" aria-label="Close" onClick={() => ref.current.close()}><FaTimes aria-hidden="true" /></button>{children}</div>}
    </dialog>
  );
}

function QuickLook({ card, onClose, whatsapp }) {
  const text = card && productMessage({ product: card, origin: SHOP.origin, ask: card.image ? undefined : 'Please send me photos of this card.' });
  return (
    <Sheet open={Boolean(card)} onClose={onClose} label={card?.name}>
      {card && <>
        <div className="sk-store-pin-media st-quick">{card.image ? <img src={photo(card.image.url, 720)} alt={card.image.alt || card.name} /> : <Placeholder product={asPin(card)} />}</div>
        <h2>{card.name}</h2><p className={'sk-store-price' + (card.price == null ? ' is-ask' : '')}>{priceText(card)}</p>
        <div className="sk-store-actions"><Link className="sk-store-btn primary" to={card.url}>See the estimate</Link><a className="sk-store-btn st-wa" href={waLink(whatsapp, text)} target="_blank" rel="noopener noreferrer" data-wa={card.id}><FaWhatsapp aria-hidden="true" /> {card.image ? 'Ask on WhatsApp' : 'Ask for a photo'}</a></div>
        <p className="st-minor"><SaveButton card={card} withText className="st-link" /><ShareButton card={card} /></p>
      </>}
    </Sheet>
  );
}

export default function CardGrid({ cards, compare = false, whatsapp = '', most = 6 }) {
  const n = Math.min(most, useColumns()), [quick, setQuick] = useState(null);
  return (
    <>
      <div className="sk-store-masonry" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }} role="list">
        {dealColumns(cards, n, (c) => pinHeight(asPin(c))).map((col, i) => <div key={i} className="sk-store-col">{col.map((c) => <div role="listitem" key={c.id}><Card card={c} onQuick={setQuick} compare={compare} /></div>)}</div>)}
      </div>
      <QuickLook card={quick} onClose={() => setQuick(null)} whatsapp={whatsapp} />
    </>
  );
}

export function CompareTray() {
  const ids = compared.use();
  if (!ids.length) return null;
  return <div className="st-tray" role="status"><span>{ids.length} of 4 chosen</span>{ids.length > 1 && <Link className="sk-store-btn primary small" to={'/compare?ids=' + ids.join(',')}>Compare</Link>}<button type="button" className="sk-store-btn small ghost" onClick={() => compared.set([])}>Clear</button></div>;
}

'use client';
// Product cards. A card with a photo leads with it; one without looks like the
// numbered sticker in a sample book, because that is how these cards are known.
import { useEffect, useRef, useState } from 'react';
import { Close, Eye, Heart, Share, WhatsApp } from '../icons';
import { SHOP, count, photo, priceText, productMessage, srcSet, waLink } from '../lib.mjs';
import { compared, saved, shareLink, toggleCompare, toggleSaved } from './store.js';

export function SaveButton({ card, className = 'st-round', withText }) {
  const on = saved.use().includes(card.id), [note, setNote] = useState('');
  const tap = () => toggleSaved(card.id).then(() => setNote(''), (e) => setNote(e.message));
  return (
    <><button type="button" className={className + (on ? ' is-on' : '')} aria-pressed={on} onClick={tap} aria-label={withText ? undefined : `${on ? 'Remove' : 'Save'} ${card.name}`}><Heart on={on} size={20} />{withText && (on ? 'Saved' : 'Save design')}</button>
      {note && <span className="st-sr" role="alert">{note}</span>}</>
  );
}
export function ShareButton({ card, className = 'st-round', withText, label = 'Share with family' }) {
  const [done, setDone] = useState('');
  const tap = async () => { const r = await shareLink({ title: card.name, text: `${card.name}, ${priceText(card)}`, url: SHOP.origin + card.url, productId: card.id }); if (r) { setDone(r === 'copied' ? 'Link copied' : 'Shared'); setTimeout(() => setDone(''), 2500); } };
  return <button type="button" className={className} onClick={tap} aria-label={withText ? undefined : `Share ${card.name}`}><Share size={20} />{withText ? done || label : <span className="st-sr" role="status">{done}</span>}</button>;
}

function Plate({ card, big }) {
  const wedding = card.kind === 'wedding_card';
  return <span className={'st-plate' + (big ? ' is-big' : '')}>{wedding ? <><span className="st-plate-s">SK {card.code.split(' ')[0]}</span><span className="st-plate-n">{card.code.split(' ')[1]}</span></> : <span className="st-plate-t">{card.name}</span>}</span>;
}
export { Plate };

function Card({ card, eager, onQuick, compare }) {
  const picked = compared.use().includes(card.id), [full, setFull] = useState(false);
  return (
    <li className={'st-card' + (card.image ? '' : ' is-plate')}>
      <a href={card.url} className="st-card-link">
        {card.image
          ? <img src={photo(card.image.url, 480)} srcSet={srcSet(card.image.url, [240, 360, 480, 720])} sizes="(min-width:1100px) 260px, (min-width:700px) 31vw, 46vw" width="360" height="480" alt={card.image.alt || card.name} loading={eager ? 'eager' : 'lazy'} fetchPriority={eager ? 'high' : undefined} decoding="async" />
          : <Plate card={card} />}
        {card.badge && <span className="st-tag">{card.badge}</span>}
        <span className="st-card-text"><span className="st-card-name">{card.image || card.kind !== 'wedding_card' ? card.name : <span className="st-sr">{card.name}</span>}</span><span className={'st-card-price' + (card.price == null ? ' is-ask' : '')}>{priceText(card)}</span>
          {card.availability === 'out_of_stock' ? <span className="st-card-min">Out of stock</span> : card.minQty > 1 && <span className="st-card-min">From {count(card.minQty)} pieces</span>}</span>
      </a>
      <span className="st-card-tools">
        <SaveButton card={card} />
        {onQuick && <button type="button" className="st-round" aria-label={`Quick look at ${card.name}`} onClick={() => onQuick(card)}><Eye size={20} /></button>}
      </span>
      {compare && <label className="st-compare"><input type="checkbox" checked={picked} onChange={() => setFull(!toggleCompare(card.id))} />{full ? <span role="alert">4 at most</span> : 'Compare'}</label>}
    </li>
  );
}

/** Quick look without leaving the list. */
export function QuickLook({ card, onClose, whatsapp }) {
  const ref = useRef(null);
  useEffect(() => { const d = ref.current; if (card && !d.open) d.showModal(); }, [card]);
  if (!card) return null;
  const text = productMessage({ product: card, origin: SHOP.origin, ask: card.image ? undefined : 'Please send me photos of this card.' });
  return (
    <dialog ref={ref} className="st-dialog st-quick" aria-label={card.name} onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current.close(); }}>
      <button type="button" className="st-round st-dialog-x" aria-label="Close" onClick={() => ref.current.close()}><Close size={20} /></button>
      <div className="st-quick-pic">{card.image ? <img src={photo(card.image.url, 720)} alt={card.image.alt || card.name} /> : <Plate card={card} big />}</div>
      <div className="st-quick-text">
        <h2>{card.name}</h2><p className="st-price">{priceText(card)}</p>
        {card.tags?.length > 0 && <p>{card.tags.join(', ')}</p>}
        {!card.image && <p className="st-note">No photo here yet. Ask on WhatsApp and we will send one.</p>}
        <p className="st-actions"><a className="st-btn" href={card.url}>See details and estimate</a><a className="st-btn is-wa" href={waLink(whatsapp, text)} target="_blank" rel="noopener noreferrer" data-wa={card.id}><WhatsApp size={20} />{card.image ? 'Ask on WhatsApp' : 'Ask for a photo'}</a></p>
        <p className="st-actions"><SaveButton card={card} withText className="st-btn is-line" /><ShareButton card={card} withText className="st-btn is-line" /></p>
      </div>
    </dialog>
  );
}

/** Photographed cards first in a large grid, numbered ones after in a compact one. */
export default function CardGrid({ cards, eager = 0, compare = false, whatsapp = '', split = true, plateTitle = 'More cards by number' }) {
  const [quick, setQuick] = useState(null);
  const withPhoto = split ? cards.filter((c) => c.image) : cards, plates = split ? cards.filter((c) => !c.image) : [];
  return (
    <>
      {withPhoto.length > 0 && <ul className="st-grid">{withPhoto.map((c, i) => <Card key={c.id} card={c} eager={i < eager} onQuick={setQuick} compare={compare} />)}</ul>}
      {plates.length > 0 && <>{withPhoto.length > 0 && plateTitle && <p className="st-plates-head">{plateTitle}</p>}<ul className="st-grid is-plates">{plates.map((c) => <Card key={c.id} card={c} onQuick={setQuick} compare={compare} />)}</ul></>}
      <QuickLook card={quick} onClose={() => setQuick(null)} whatsapp={whatsapp} />
    </>
  );
}

export function CompareTray() {
  const ids = compared.use();
  if (!ids.length) return null;
  return <div className="st-tray" role="status"><span>{ids.length} of 4 chosen</span><a className={'st-btn is-small' + (ids.length < 2 ? ' is-off' : '')} aria-disabled={ids.length < 2} href={ids.length < 2 ? undefined : '/compare?ids=' + ids.join(',')}>Compare</a><button type="button" className="st-text" onClick={() => compared.set([])}>Clear</button></div>;
}

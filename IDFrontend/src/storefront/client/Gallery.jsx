'use client';
import { useEffect, useRef, useState } from 'react';
import { Close, Expand, Left, Right, WhatsApp } from '../icons';
import { SHOP, photo, productMessage, srcSet, waLink } from '../lib.mjs';
import { Plate } from './CardGrid';

const ROLE = { front: 'Front', inside: 'Inside', back: 'Back', envelope: 'Envelope', detail: 'Detail' };

export default function Gallery({ product, whatsapp }) {
  const { images } = product, track = useRef(null), dialog = useRef(null);
  const [at, setAt] = useState(0), [zoom, setZoom] = useState(null);
  const go = (i) => { const el = track.current; setAt(i); el?.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' }); };
  useEffect(() => { setZoom(null); }, [at]);
  if (!images.length) {
    return (
      <div className="st-gallery is-empty"><Plate card={{ ...product, code: product.code }} big />
        <p>We have not added a photo of this one yet.</p>
        <a className="st-btn is-wa" target="_blank" rel="noopener noreferrer" data-wa={product.id} href={waLink(whatsapp, productMessage({ product, origin: SHOP.origin, ask: 'Please send me photos of this card.' }))}><WhatsApp size={20} />Ask for photos on WhatsApp</a>
      </div>
    );
  }
  const name = (i) => images[i].alt || `${product.name}${ROLE[images[i].role] ? ', ' + ROLE[images[i].role].toLowerCase() : images.length > 1 ? `, photo ${i + 1}` : ''}`;
  const step = (d) => go((at + d + images.length) % images.length);
  // Tap to zoom where you tapped, tap again to go back.
  const tapZoom = (e) => { if (zoom) { setZoom(null); return; } const r = e.currentTarget.getBoundingClientRect(); setZoom({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 }); };
  return (
    <div className="st-gallery">
      <div className="st-stage">
        <div className="st-track" ref={track} tabIndex={0} role="group" aria-label="Photos" onScroll={(e) => { const el = e.currentTarget; const i = Math.round(el.scrollLeft / el.clientWidth); if (i !== at) setAt(i); }}
          onKeyDown={(e) => { if (e.key === 'ArrowRight') { e.preventDefault(); step(1); } if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); } }}>
          {images.map((img, i) => <img key={img.url} src={photo(img.url, 900)} srcSet={srcSet(img.url, [480, 720, 900, 1280])} sizes="(min-width: 960px) 520px, 100vw" width={img.width || 900} height={img.height || 1200} alt={name(i)} loading={i ? 'lazy' : 'eager'} fetchPriority={i ? undefined : 'high'} />)}
        </div>
        <button type="button" className="st-round st-expand" aria-label="See full screen" onClick={() => dialog.current.showModal()}><Expand size={20} /></button>
      </div>
      {images.length > 1 && <ul className="st-thumbs">{images.map((img, i) => <li key={img.url}><button type="button" aria-label={`Show ${name(i)}`} aria-current={i === at} onClick={() => go(i)}><img src={photo(img.url, 160)} alt="" width="64" height="80" loading="lazy" />{ROLE[img.role] && <small>{ROLE[img.role]}</small>}</button></li>)}</ul>}
      <dialog ref={dialog} className="st-dialog st-full" aria-label={`Photos of ${product.name}`}>
        <button type="button" className="st-round st-dialog-x" aria-label="Close" onClick={() => dialog.current.close()}><Close size={20} /></button>
        <div className={'st-full-pic' + (zoom ? ' is-zoomed' : '')} onClick={tapZoom}><img src={photo(images[at].url, zoom ? 2000 : 1280)} alt={name(at)} style={zoom ? { transformOrigin: `${zoom.x}% ${zoom.y}%`, transform: 'scale(2.4)' } : undefined} /></div>
        {images.length > 1 && <p className="st-full-nav"><button type="button" className="st-round" aria-label="Previous photo" onClick={() => step(-1)}><Left size={20} /></button><span>{at + 1} of {images.length}</span><button type="button" className="st-round" aria-label="Next photo" onClick={() => step(1)}><Right size={20} /></button></p>}
        <p className="st-full-tip">{zoom ? 'Tap to zoom out' : 'Tap the photo to zoom in'}</p>
      </dialog>
    </div>
  );
}

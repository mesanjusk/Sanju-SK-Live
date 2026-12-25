// Photos of one product: the existing shop's carousel and dots, plus full screen.
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FaArrowLeft, FaExpand, FaTimes, FaWhatsapp } from 'react-icons/fa';
import { Placeholder } from '../../components/store/StorePin';
import { SHOP, photo, productMessage, waLink } from '../lib.mjs';

const ROLE = { front: 'Front', inside: 'Inside', back: 'Back', envelope: 'Envelope', detail: 'Detail' };

export default function Gallery({ product, whatsapp }) {
  const { images } = product, track = useRef(null), dialog = useRef(null), navigate = useNavigate();
  const [at, setAt] = useState(0), [zoom, setZoom] = useState(null);
  const go = (i) => { const el = track.current; setAt(i); el?.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' }); };
  useEffect(() => { setZoom(null); }, [at]);
  const back = <button type="button" className="sk-store-back" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/shop/' + product.category.slug))} aria-label="Back"><FaArrowLeft aria-hidden="true" /></button>;
  if (!images.length) {
    return (
      <div className="sk-store-closeup-media">{back}
        <Placeholder product={{ title: product.name, code: product.code, kind: product.kind }} />
        <p className="st-nophoto"><a className="sk-store-btn st-wa" target="_blank" rel="noopener noreferrer" data-wa={product.id} href={waLink(whatsapp, productMessage({ product, origin: SHOP.origin, ask: 'Please send me photos of this card.' }))}><FaWhatsapp aria-hidden="true" /> Ask for photos</a></p>
      </div>
    );
  }
  const name = (i) => images[i].alt || `${product.name}${ROLE[images[i].role] ? ', ' + ROLE[images[i].role].toLowerCase() : images.length > 1 ? `, photo ${i + 1}` : ''}`;
  // Tap to zoom where you tapped, tap again to go back.
  const tapZoom = (e) => { if (zoom) { setZoom(null); return; } const r = e.currentTarget.getBoundingClientRect(); setZoom({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 }); };
  return (
    <div className="sk-store-closeup-media">{back}
      <div className="sk-store-carousel" ref={track} aria-roledescription="carousel" aria-label="Photos" onScroll={(e) => { const el = e.currentTarget, i = Math.round(el.scrollLeft / el.clientWidth); if (i !== at) setAt(i); }}>
        {images.map((img, i) => <img key={img.url} src={photo(img.url, 900)} alt={name(i)} loading={i ? 'lazy' : 'eager'} />)}
      </div>
      <button type="button" className="st-round st-expand" aria-label="See full screen" onClick={() => dialog.current.showModal()}><FaExpand aria-hidden="true" /></button>
      {images.length > 1 && <div className="sk-store-dots">{images.map((img, i) => <button type="button" key={img.url} aria-selected={i === at} aria-label={`Show ${name(i)}`} onClick={() => go(i)} />)}</div>}
      <dialog ref={dialog} className="st-full" aria-label={`Photos of ${product.name}`}>
        <button type="button" className="st-round st-x" aria-label="Close" onClick={() => dialog.current.close()}><FaTimes aria-hidden="true" /></button>
        <div className={zoom ? 'is-zoomed' : ''} onClick={tapZoom}><img src={photo(images[at].url, zoom ? 2000 : 1280)} alt={name(at)} style={zoom ? { transformOrigin: `${zoom.x}% ${zoom.y}%`, transform: 'scale(2.4)' } : undefined} /></div>
        {images.length > 1 && <p>{images.map((img, i) => <button key={img.url} type="button" className="sk-store-btn small" aria-pressed={i === at} onClick={() => go(i)}>{ROLE[img.role] || `Photo ${i + 1}`}</button>)}</p>}
      </dialog>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { FaArrowLeft, FaPen } from 'react-icons/fa';
import { fetchMisProduct, fetchMisRelated, priceLabel } from '../components/mis/misCatalogueApi';
import StoreHeader, { StoreDock } from '../components/store/StoreHeader';
import StoreMasonry, { MasonrySkeleton } from '../components/store/StoreMasonry';
import ProductOptions, { defaultOptions, optionsBody } from '../components/store/ProductOptions';
import { shopApi, shopMessage } from '../components/store/shopApi';
import { choicesReady, isPriceTable } from '../components/store/priceTableModel.mjs';
import '../components/store/store.css';

const needsSize = (p) => (p?.pricing?.pricingType || p?.pricingType) === 'per_sqft';
const hasSize = (o) => Number(o?.width) > 0 && Number(o?.height) > 0;
// Ready to go in the cart: a size for area-priced items, every option for price-list items.
const ready = (p, o) => (isPriceTable(p) ? choicesReady(p, o) : !needsSize(p) || hasSize(o));

// Pinterest-style close-up: a swipeable photo carousel, then one row with the
// name, price, Edit and Order, and "More like this" underneath. Quantity,
// wording and add-ons are chosen in the print studio (Edit) or the cart.
// All prices come from the server.
export default function MisProduct() {
  const { productUuid } = useParams();
  const navigate = useNavigate();
  const [product, setProduct] = useState(undefined);
  const [related, setRelated] = useState(null);
  const [imageIndex, setImageIndex] = useState(0);
  const [options, setOptions] = useState(null);
  const [adding, setAdding] = useState('');
  const [message, setMessage] = useState({ kind: '', text: '' });
  const [sizeFor, setSizeFor] = useState('');
  const track = useRef(null);

  useEffect(() => {
    let active = true;
    setProduct(undefined); setRelated(null); setImageIndex(0); setMessage({ kind: '', text: '' });
    window.scrollTo({ top: 0 });
    fetchMisProduct(productUuid)
      .then((p) => { if (!active) return; setProduct(p); setOptions(defaultOptions(p)); })
      .catch(() => { if (active) setProduct(null); });
    fetchMisRelated(productUuid, 30).then((rows) => active && setRelated(rows)).catch(() => active && setRelated([]));
    return () => { active = false; };
  }, [productUuid]);

  useEffect(() => {
    if (!product) return undefined;
    const before = document.title;
    document.title = (product.details?.seoTitle || product.title) + ' | Sanju SK';
    return () => { document.title = before; };
  }, [product]);

  // Order: the item goes into the cart and the customer lands on the confirm
  // screen. Edit: the item goes into the cart and opens in the print studio.
  // Items priced by area cannot be added without a size, so ask for it first.
  const go = async (mode) => {
    if (!ready(product, options)) { setSizeFor(mode); return; }
    setSizeFor(''); setAdding(mode); setMessage({ kind: '', text: '' });
    try {
      if (product.website) {
        const { editUrl } = await shopApi.addWebsite(product);
        // The website editor is outside this app, so it needs a normal page load.
        if (mode === 'edit') window.location.assign(editUrl); else navigate('/cart');
        return;
      }
      const line = await shopApi.add({ productUuid: product.productUuid, ...optionsBody(product, options) });
      navigate(mode === 'edit' && line?.cartItemUuid ? `/cart/${line.cartItemUuid}/studio` : '/cart');
    } catch (err) {
      setMessage({ kind: 'error', text: shopMessage(err, 'Could not add this item. Please try again.') });
      setAdding('');
    }
  };

  const showImage = (i) => {
    const el = track.current;
    if (el) el.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' });
  };
  const onScroll = () => {
    const el = track.current;
    if (el && el.clientWidth) setImageIndex(Math.round(el.scrollLeft / el.clientWidth));
  };

  const images = product?.images?.length && !product.imagePlaceholder ? product.images : [];

  return (
    <div className="sk-store">
      <StoreHeader />
      <main className="sk-store-main">
        {product === undefined && <div className="sk-store-closeup is-loading" aria-busy="true"><div className="sk-store-skeleton tall" /><div className="sk-store-skeleton" /></div>}
        {product === null && (
          <div className="sk-store-empty"><p>This product is not available.</p><Link to="/catalogue" className="sk-store-btn">Browse all products</Link></div>
        )}
        {product && options && (
          <article className="sk-store-closeup">
            <div className="sk-store-closeup-media">
              <button type="button" className="sk-store-back" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/catalogue'))} aria-label="Back"><FaArrowLeft aria-hidden="true" /></button>
              {images.length ? (
                <div className="sk-store-carousel" ref={track} onScroll={onScroll} aria-roledescription="carousel" aria-label="Photos">
                  {images.map((src, i) => (
                    <img key={src} src={src} alt={product.imageAlts?.[i] || product.title} loading={i ? 'lazy' : 'eager'} aria-hidden={i !== imageIndex} />
                  ))}
                </div>
              ) : <div className="sk-store-pin-placeholder big"><span>{product.title}</span><small>Photo coming soon</small></div>}
              {images.length > 1 && (
                <div className="sk-store-dots" role="tablist" aria-label="Choose photo">
                  {images.map((src, i) => (
                    <button type="button" key={src} role="tab" aria-selected={i === imageIndex} aria-label={`Photo ${i + 1} of ${images.length}`} onClick={() => showImage(i)} />
                  ))}
                </div>
              )}
            </div>
            <div className="sk-store-closeup-row">
              <div className="sk-store-closeup-title">
                <h1>{product.title}</h1>
                <p className={'sk-store-price' + (product.priceOnRequest ? ' is-ask' : '')}>{priceLabel(product)}</p>
              </div>
              <button type="button" className="sk-store-btn" disabled={Boolean(adding)} onClick={() => go('edit')}><FaPen aria-hidden="true" /> {adding === 'edit' ? 'Opening…' : 'Edit'}</button>
              <button type="button" className="sk-store-btn primary" disabled={Boolean(adding)} onClick={() => go('order')}>{adding === 'order' ? 'Opening…' : 'Order'}</button>
            </div>
            {product.website && (
              <div className="sk-store-website">
                {product.website.description && <p>{product.website.description}</p>}
                <a className="sk-store-btn" href={product.website.previewUrl}>See live preview</a>
              </div>
            )}
            {message.text && <p role="alert" className="sk-error sk-store-closeup-msg">{message.text}</p>}
            {sizeFor && (
              <div className="sk-store-sheet" role="dialog" aria-modal="true" aria-label={isPriceTable(product) ? 'Choose your options' : 'Enter your size'} onClick={(e) => e.target === e.currentTarget && setSizeFor('')}>
                <form className="sk-store-sheet-body" onSubmit={(e) => { e.preventDefault(); if (ready(product, options)) go(sizeFor); }}>
                  <h2>{isPriceTable(product) ? 'Choose your options' : 'Enter your size'}</h2>
                  <p className="sk-muted">{isPriceTable(product) ? 'Pick each option to see your price.' : 'This item is priced by area.'}</p>
                  <ProductOptions product={product} value={options} onChange={setOptions} />
                  <div className="sk-store-actions">
                    <button type="button" className="sk-store-btn" onClick={() => setSizeFor('')}>Cancel</button>
                    <button type="submit" className="sk-store-btn primary" disabled={!ready(product, options) || Boolean(adding)}>{sizeFor === 'edit' ? 'Continue to edit' : 'Order'}</button>
                  </div>
                </form>
              </div>
            )}
          </article>
        )}
        {product !== null && (
          <section className="sk-store-related" aria-label="More like this">
            <h2>More like this</h2>
            {related === null ? <MasonrySkeleton count={8} /> : related.length ? <StoreMasonry products={related} label="More like this" /> : null}
          </section>
        )}
      </main>
      <StoreDock />
    </div>
  );
}

import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { FaArrowLeft, FaWhatsapp } from 'react-icons/fa';
import { SITE_META } from '../config/site';
import { fetchMisProduct, fetchMisRelated, priceLabel, whatsappLink } from '../components/mis/misCatalogueApi';
import StoreHeader, { StoreDock } from '../components/store/StoreHeader';
import StoreMasonry, { MasonrySkeleton } from '../components/store/StoreMasonry';
import ProductOptions, { defaultOptions, optionsBody } from '../components/store/ProductOptions';
import { shopApi, shopMessage } from '../components/store/shopApi';
import '../components/store/store.css';

// Pinterest-style close-up: big image, details and Order on the right,
// "More like this" masonry underneath. All prices come from the server.
export default function MisProduct() {
  const { productUuid } = useParams();
  const navigate = useNavigate();
  const [product, setProduct] = useState(undefined);
  const [related, setRelated] = useState(null);
  const [imageIndex, setImageIndex] = useState(0);
  const [options, setOptions] = useState(null);
  const [adding, setAdding] = useState('');
  const [message, setMessage] = useState({ kind: '', text: '' });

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

  const add = async (then) => {
    setAdding(then); setMessage({ kind: '', text: '' });
    try {
      await shopApi.add({ productUuid: product.productUuid, ...optionsBody(product, options) });
      if (then === 'order') navigate('/cart');
      else setMessage({ kind: 'ok', text: 'Added to your cart.' });
    } catch (err) {
      setMessage({ kind: 'error', text: shopMessage(err, 'Could not add this item. Please try again.') });
    } finally { setAdding(''); }
  };

  const images = product?.images?.length && !product.imagePlaceholder ? product.images : [];
  const enquiry = product ? `Hello, I'd like to know more about ${product.title}.\nProduct ref: ${product.productUuid}` : '';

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
              {images.length
                ? <img src={images[imageIndex]} alt={product.imageAlts?.[imageIndex] || product.title} />
                : <div className="sk-store-pin-placeholder big"><span>{product.title}</span><small>Photo coming soon</small></div>}
              {images.length > 1 && (
                <div className="sk-store-thumbs" role="tablist" aria-label="Photos">
                  {images.map((src, i) => (
                    <button type="button" key={src} role="tab" aria-selected={i === imageIndex} onClick={() => setImageIndex(i)}>
                      <img src={src.replace('/image/upload/', '/image/upload/c_fill,w_120,h_120,q_auto,f_auto/')} alt="" />
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="sk-store-closeup-info">
              {product.details?.badge && <span className="sk-store-pill">{product.details.badge}</span>}
              <h1>{product.title}</h1>
              <p className={'sk-store-price' + (product.priceOnRequest ? ' is-ask' : '')}>{priceLabel(product)}</p>
              {product.details?.description && <p className="sk-store-desc">{product.details.description}</p>}
              {(product.details?.size || product.details?.material || product.details?.customizationDetails) && (
                <dl className="sk-store-specs">
                  {product.details.size && <><dt>Size</dt><dd>{product.details.size}</dd></>}
                  {product.details.material && <><dt>Material</dt><dd>{product.details.material}</dd></>}
                  {product.details.customizationDetails && <><dt>Customisation</dt><dd>{product.details.customizationDetails}</dd></>}
                </dl>
              )}
              {product.pricing?.minBillingSqft > 0 && <p className="sk-muted">Minimum billing {product.pricing.minBillingSqft} sq ft per piece</p>}
              <ProductOptions product={product} value={options} onChange={setOptions} />
              {product.priceOnRequest && <p className="sk-muted">We will confirm the price for this item after you order. No payment now.</p>}
              <div className="sk-store-actions">
                <button type="button" className="sk-store-btn primary" disabled={Boolean(adding)} onClick={() => add('order')}>{adding === 'order' ? 'Adding…' : 'Order'}</button>
                <button type="button" className="sk-store-btn" disabled={Boolean(adding)} onClick={() => add('stay')}>{adding === 'stay' ? 'Adding…' : 'Add to cart'}</button>
              </div>
              {message.text && <p role={message.kind === 'error' ? 'alert' : 'status'} className={message.kind === 'error' ? 'sk-error' : 'sk-ok'}>{message.text} {message.kind === 'ok' && <Link to="/cart">View cart</Link>}</p>}
              <a className="sk-store-wa" href={whatsappLink(SITE_META.whatsappNumber, enquiry)} target="_blank" rel="noopener noreferrer"><FaWhatsapp aria-hidden="true" /> Ask a question on WhatsApp</a>
              {(product.details?.youtubeUrl || product.details?.instagramUrl) && (
                <p className="sk-store-links">
                  {product.details.youtubeUrl && <a href={product.details.youtubeUrl} target="_blank" rel="noopener noreferrer">Watch video</a>}
                  {product.details.instagramUrl && <a href={product.details.instagramUrl} target="_blank" rel="noopener noreferrer">See on Instagram</a>}
                </p>
              )}
            </div>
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

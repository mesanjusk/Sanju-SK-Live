import { Link } from 'react-router-dom';
import { priceLabel } from '../mis/misCatalogueApi';

const tones = ['#fde2e4', '#e2ece9', '#fff1e6', '#dfe7fd', '#f0efeb', '#fad2e1', '#e9edc9'];

// Estimated card height (relative), used to balance the masonry columns.
export function pinHeight(product) {
  if (product.images?.length && !product.imagePlaceholder) return product.kind === 'wedding_card' ? 1.45 : 1.25;
  return product.kind === 'wedding_card' ? 1.33 : 1.0 + (product.title.length % 3) * 0.12;
}

export function Placeholder({ product }) {
  const tone = tones[(product.title.length + (product.code || '').length) % tones.length];
  const ratio = product.kind === 'wedding_card' ? '3 / 4' : `1 / ${(1 + (product.title.length % 3) * 0.12).toFixed(2)}`;
  return (
    <div className="sk-store-pin-placeholder" style={{ background: tone, aspectRatio: ratio }}>
      <span>{product.title}</span>
      <small>Photo coming soon</small>
    </div>
  );
}

/** Image-first pin. The whole card opens the product; hover shows Order. */
export default function StorePin({ product }) {
  const image = product.images?.[0];
  const href = `/catalogue/${product.slug && product.details ? product.slug : product.productUuid}`;
  return (
    <article className="sk-store-pin">
      <Link to={href} className="sk-store-pin-media" aria-label={product.title}>
        {image && !product.imagePlaceholder
          ? <img src={image.replace('/image/upload/', '/image/upload/c_limit,w_480,q_auto,f_auto/')} alt={product.imageAlts?.[0] || product.title} loading="lazy" decoding="async" />
          : <Placeholder product={product} />}
        <span className="sk-store-pin-hover" aria-hidden="true">
          <span className="sk-store-pin-order">Order</span>
        </span>
        {product.designCount > 1 && <span className="sk-store-pin-badge is-designs">{product.designCount} designs</span>}
        {product.details?.badge && <span className="sk-store-pin-badge">{product.details.badge}</span>}
      </Link>
      <Link to={href} className="sk-store-pin-text">
        <h3>{product.title}</h3>
        <p className={product.priceOnRequest ? 'is-ask' : ''}>{priceLabel(product)}</p>
      </Link>
    </article>
  );
}

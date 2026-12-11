import { Link } from 'react-router-dom';
import { priceLabel } from './misCatalogueApi';

const tones = ['from-rose-100 to-amber-100', 'from-sky-100 to-indigo-100', 'from-emerald-100 to-lime-100', 'from-fuchsia-100 to-pink-100'];

function Placeholder({ product }) {
  const tone = tones[(product.title.length + (product.code || '').length) % tones.length];
  const tall = product.kind === 'wedding_card';
  return (
    <div className={`flex items-center justify-center bg-gradient-to-br ${tone} ${tall ? 'aspect-[3/4]' : 'aspect-square'} p-4 text-center`}>
      <span className="text-lg font-semibold text-gray-700 leading-snug">{product.title}</span>
    </div>
  );
}

export default function MisProductCard({ product }) {
  const image = product.images?.[0];
  return (
    <Link to={`/catalogue/${product.productUuid}`}
      className="mb-4 block break-inside-avoid overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-black/5 transition hover:shadow-md">
      {image
        ? <img src={image} alt={product.title} loading="lazy" className="w-full object-cover" />
        : <Placeholder product={product} />}
      <div className="p-3">
        <h3 className="text-sm font-semibold text-gray-900 line-clamp-2">{product.title}</h3>
        <p className={`mt-1 text-sm ${product.priceOnRequest ? 'text-amber-700' : 'text-gray-700'}`}>{priceLabel(product)}</p>
      </div>
    </Link>
  );
}

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import MisProductCard from './MisProductCard';
import { fetchMisProducts } from './misCatalogueApi';

// Home page preview of live MIS products. Hidden if the catalogue is off or fails.
export default function MisCatalogueStrip() {
  const [state, setState] = useState({ products: [], total: 0 });
  useEffect(() => {
    let active = true;
    fetchMisProducts({ limit: 12 }).then((result) => { if (active) setState(result); }).catch(() => {});
    return () => { active = false; };
  }, []);
  if (!state.products.length) return null;
  return (
    <section aria-label="Products and prices" className="mx-auto mb-6 max-w-6xl px-3">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="text-lg font-semibold">Products and live prices</h2>
        <Link to="/catalogue" className="text-sm font-medium text-rose-700">See all {state.total} →</Link>
      </div>
      <div className="columns-2 gap-4 sm:columns-3 lg:columns-4">
        {state.products.map((p) => <MisProductCard key={p.productUuid} product={p} />)}
      </div>
    </section>
  );
}

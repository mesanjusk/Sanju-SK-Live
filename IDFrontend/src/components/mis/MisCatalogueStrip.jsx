import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import StoreMasonry from '../store/StoreMasonry';
import { fetchMisProducts } from './misCatalogueApi';
import '../store/store.css';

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
    <section aria-label="Shop products and prices" className="mx-auto mb-6 max-w-6xl px-3">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="text-lg font-semibold">Shop products and live prices</h2>
        <Link to="/catalogue" className="text-sm font-semibold text-rose-700">See all {state.total} →</Link>
      </div>
      <StoreMasonry products={state.products} label="Shop products" />
    </section>
  );
}

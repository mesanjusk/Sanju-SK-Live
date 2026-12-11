import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import MisProductCard from '../components/mis/MisProductCard';
import { fetchMisCategories, fetchMisProducts } from '../components/mis/misCatalogueApi';

const PAGE = 40;

// Pinterest-style catalogue of live MIS products (published, customer-safe data only).
export default function MisCatalogue() {
  const [params, setParams] = useSearchParams();
  const category = params.get('category') || '';
  const q = params.get('q') || '';
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState('loading');
  const [search, setSearch] = useState(q);

  useEffect(() => { fetchMisCategories().then(setCategories).catch(() => {}); }, []);

  useEffect(() => {
    let active = true;
    setStatus('loading');
    fetchMisProducts({ category, q, offset: 0, limit: PAGE })
      .then((r) => { if (!active) return; setProducts(r.products); setTotal(r.total); setStatus('ready'); })
      .catch(() => { if (active) setStatus('error'); });
    return () => { active = false; };
  }, [category, q]);

  const loadMore = () => {
    setStatus('more');
    fetchMisProducts({ category, q, offset: products.length, limit: PAGE })
      .then((r) => { setProducts((old) => [...old, ...r.products]); setTotal(r.total); setStatus('ready'); })
      .catch(() => setStatus('ready'));
  };

  const set = (next) => {
    const merged = { category, q, ...next };
    setParams(Object.fromEntries(Object.entries(merged).filter(([, v]) => v)));
  };

  return (
    <main className="mx-auto max-w-6xl px-3 py-4">
      <h1 className="mb-3 text-2xl font-bold">Products and prices</h1>
      <form className="mb-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); set({ q: search.trim() }); }}>
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search products or card number"
          className="flex-1 rounded-full border border-gray-300 px-4 py-2" aria-label="Search products" />
        <button type="submit" className="rounded-full bg-rose-700 px-4 py-2 text-white">Search</button>
      </form>
      <nav className="mb-4 flex gap-2 overflow-x-auto pb-1" aria-label="Categories">
        <button type="button" onClick={() => set({ category: '' })}
          className={`whitespace-nowrap rounded-full px-3 py-1 text-sm ${!category ? 'bg-gray-900 text-white' : 'bg-gray-100'}`}>All</button>
        {categories.map((c) => (
          <button type="button" key={c.categoryId} onClick={() => set({ category: c.categoryId })}
            className={`whitespace-nowrap rounded-full px-3 py-1 text-sm ${category === c.categoryId ? 'bg-gray-900 text-white' : 'bg-gray-100'}`}>
            {c.name} <span className="opacity-60">{c.productCount}</span>
          </button>
        ))}
      </nav>
      {status === 'loading' && (
        <div className="columns-2 gap-4 sm:columns-3 lg:columns-4" aria-busy="true">
          {Array.from({ length: 8 }, (_, i) => <div key={i} className="mb-4 h-48 animate-pulse rounded-2xl bg-gray-100" />)}
        </div>
      )}
      {status === 'error' && <p role="status">Products are temporarily unavailable. Please try again shortly.</p>}
      {['ready', 'more'].includes(status) && (
        <>
          {!products.length && <p role="status">No products matched.</p>}
          <div className="columns-2 gap-4 sm:columns-3 lg:columns-4">
            {products.map((p) => <MisProductCard key={p.productUuid} product={p} />)}
          </div>
          {products.length < total && (
            <div className="mt-4 text-center">
              <button type="button" onClick={loadMore} disabled={status === 'more'}
                className="rounded-full border border-gray-300 px-5 py-2">{status === 'more' ? 'Loading…' : `Show more (${total - products.length} left)`}</button>
            </div>
          )}
        </>
      )}
    </main>
  );
}

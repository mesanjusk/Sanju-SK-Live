import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import StoreHeader, { StoreDock } from '../components/store/StoreHeader';
import StoreMasonry, { MasonrySkeleton } from '../components/store/StoreMasonry';
import { fetchMisCategories, fetchMisProducts } from '../components/mis/misCatalogueApi';
import '../components/store/store.css';

const PAGE = 36;

// Pinterest-style storefront of live MIS products (customer-safe data only).
export default function MisCatalogue() {
  const [params, setParams] = useSearchParams();
  const category = params.get('category') || '';
  const q = params.get('q') || '';
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState('loading');
  const [retry, setRetry] = useState(0);
  const sentinel = useRef(null);
  const busy = useRef(false);

  useEffect(() => { fetchMisCategories().then(setCategories).catch(() => {}); }, [retry]);

  useEffect(() => {
    let active = true;
    setStatus('loading');
    fetchMisProducts({ category, q, offset: 0, limit: PAGE })
      .then((r) => { if (!active) return; setProducts(r.products); setTotal(r.total); setStatus('ready'); })
      .catch(() => { if (active) setStatus('error'); });
    return () => { active = false; };
  }, [category, q, retry]);

  const loadMore = useCallback(() => {
    if (busy.current || status !== 'ready' || products.length >= total) return;
    busy.current = true;
    setStatus('more');
    fetchMisProducts({ category, q, offset: products.length, limit: PAGE })
      .then((r) => {
        setProducts((old) => {
          const seen = new Set(old.map((p) => p.productUuid));
          return [...old, ...r.products.filter((p) => !seen.has(p.productUuid))];
        });
        setTotal(r.total);
      })
      .catch(() => {})
      .finally(() => { busy.current = false; setStatus('ready'); });
  }, [category, q, products.length, total, status]);

  // Endless scroll, like Pinterest.
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return undefined;
    const io = new IntersectionObserver((entries) => { if (entries[0].isIntersecting) loadMore(); }, { rootMargin: '900px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [loadMore]);

  const set = (next) => {
    const merged = { category, q, ...next };
    setParams(Object.fromEntries(Object.entries(merged).filter(([, v]) => v)));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="sk-store">
      <StoreHeader search={q} onSearch={(value) => set({ q: value })} />
      <nav className="sk-store-chips" aria-label="Categories">
        <button type="button" onClick={() => set({ category: '' })} className={!category ? 'is-active' : ''} aria-pressed={!category}>All</button>
        {categories.map((c) => (
          <button type="button" key={c.categoryId} onClick={() => set({ category: c.categoryId })}
            className={category === c.categoryId ? 'is-active' : ''} aria-pressed={category === c.categoryId}>{c.name}</button>
        ))}
      </nav>
      <main className="sk-store-main">
        <h1 className="sk-visually-hidden">Products and prices</h1>
        {q && status !== 'loading' && <p className="sk-store-note">{total} result{total === 1 ? '' : 's'} for “{q}” <button type="button" onClick={() => set({ q: '' })}>Clear</button></p>}
        {status === 'loading' && <MasonrySkeleton />}
        {status === 'error' && (
          <div className="sk-store-empty" role="status">
            <p>Products are taking a moment to load.</p>
            <button type="button" className="sk-store-btn" onClick={() => setRetry((n) => n + 1)}>Try again</button>
          </div>
        )}
        {['ready', 'more'].includes(status) && (
          products.length
            ? <StoreMasonry products={products} />
            : <div className="sk-store-empty" role="status"><p>No products matched. Try another word or category.</p></div>
        )}
        <div ref={sentinel} aria-hidden="true" />
        {status === 'more' && <p className="sk-store-note" role="status">Loading more…</p>}
      </main>
      <StoreDock />
    </div>
  );
}

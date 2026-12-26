import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import api from '../../api';

const ProductForm = lazy(() => import('./ProductForm'));
const ProductMasterEditor = lazy(() => import('../../components/ProductMasterEditor.jsx'));
const NativeProductDiscovery = lazy(() => import('../../components/NativeProductDiscovery'));
const CalendarCatalogueLinks = lazy(() => import('../../components/CalendarCatalogueLinks'));
const PrintDesignReference = lazy(() => import('../../components/PrintDesignReference'));
const hasNativeProducts = import.meta.env.VITE_SK_STORE_EMBEDDED === '1';

const btn = 'rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-800 hover:bg-gray-50 disabled:opacity-40';
const thumb = url => (url && url.includes('/image/upload/') ? url.replace('/image/upload/', '/image/upload/c_fill,w_96,h_96,f_auto,q_auto/') : url);
const message = (e, fallback) => e?.response?.data?.message || e?.response?.data?.error || fallback;
const STATUS = { published: ['Published', 'bg-green-100 text-green-800'], draft: ['Draft', 'bg-gray-100 text-gray-700'], hidden: ['Hidden', 'bg-amber-100 text-amber-800'] };
const listOf = d => (Array.isArray(d) ? d : d?.result || d?.items || []);

/** Products tab: list, search, bulk publish/hide/delete, and the A–F product form. */
export default function ProductCatalogue({ canConfigureCalendarLinks = false }) {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const open = params.get('product'); // 'new' or a product id
  const [rows, setRows] = useState([]);
  const [state, setState] = useState('loading');
  const [perms, setPerms] = useState(null);
  const [categories, setCategories] = useState([]);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const [category, setCategory] = useState('');
  const [images, setImages] = useState('all');
  const [selected, setSelected] = useState(new Set());
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [variantProduct, setVariantProduct] = useState(null);
  const [referenceProduct, setReferenceProduct] = useState(null);
  const [nativeOpen, setNativeOpen] = useState(false);
  const [linksOpen, setLinksOpen] = useState(false);

  const load = useCallback(async () => {
    setState('loading');
    try {
      const { data } = await api.get('/api/platform/catalogue/products');
      setRows(data.products || []);
      setState('ready');
    } catch (e) {
      setNotice({ tone: 'error', text: message(e, 'Products could not be loaded.') });
      setState('error');
    }
  }, []);
  useEffect(() => {
    api.get('/api/platform/me').then(r => setPerms(new Set(r.data.permissions || []))).catch(() => setPerms(new Set()));
    api.get('/api/categories').then(r => setCategories(listOf(r.data))).catch(() => {});
  }, []);
  useEffect(() => { if (!open) load(); }, [open, load]);

  const go = id => navigate('/admin?tab=listings' + (id ? '&product=' + encodeURIComponent(id) : ''));
  const can = p => perms?.has(p) ?? false;
  const catName = id => categories.find(c => String(c._id) === String(id))?.name || '—';

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    const oldImage = r => String(r.image || '').includes('res.cloudinary.com/dadcprflr/');
    return rows.filter(r => (status === 'all' || r.status === status) && (!category || String(r.category) === category) &&
      (images === 'all' || (images === 'missing' && !r.image) || (images === 'old' && oldImage(r))) &&
      (!term || [r.title, r.sku, r.slug, r.id, r.productUuid].some(v => String(v || '').toLowerCase().includes(term))));
  }, [rows, q, status, category, images]);
  const counts = useMemo(() => rows.reduce((m, r) => ({ ...m, [r.status]: (m[r.status] || 0) + 1 }), {}), [rows]);
  const allShownSelected = shown.length > 0 && shown.every(r => selected.has(r.id));

  async function bulk(action) {
    const ids = [...selected];
    if (!ids.length) return;
    if (action === 'delete' && !window.confirm('Delete ' + ids.length + ' product(s)? Products with orders, design templates or saved customer designs are kept; hide those instead.')) return;
    setBusy(true);
    setNotice(null);
    try {
      const { data } = await api.post('/api/platform/catalogue/products/bulk', { ids, action });
      const verb = { publish: 'published', draft: 'moved to draft', hide: 'hidden', delete: 'deleted' }[action];
      const skipped = data.skipped || [];
      setNotice({ tone: skipped.length ? 'warn' : 'ok', text: data.done.length + ' product(s) ' + verb + '.' + (skipped.length ? ' Not changed: ' + skipped.map(s => (s.title || s.id) + ' — ' + s.reason).join(' · ') : '') });
      setSelected(new Set(skipped.map(s => s.id)));
      await load();
    } catch (e) {
      setNotice({ tone: 'error', text: message(e, 'The bulk action failed.') });
    } finally {
      setBusy(false);
    }
  }

  if (open) {
    return (
      <Suspense fallback={<p role="status" className="p-4 text-gray-600">Opening the product form…</p>}>
        <ProductForm key={open} productId={open === 'new' ? null : open} permissions={perms} onDone={() => go(null)} />
      </Suspense>
    );
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Products</h2>
          <p className="text-sm text-gray-500">One form for every product: printing products, calendars, Wedding PDFs and E-Invites.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {hasNativeProducts && <button type="button" className={btn} onClick={() => setNativeOpen(true)}>Studio products</button>}
          {hasNativeProducts && canConfigureCalendarLinks && <button type="button" className={btn} onClick={() => setLinksOpen(true)}>Calendar product links</button>}
          {can('products.create') && <button type="button" onClick={() => go('new')} className="rounded-xl bg-violet-700 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-800">+ Add product</button>}
        </div>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input type="search" aria-label="Search products" placeholder="Search by name, code, URL or ID" value={q} onChange={e => setQ(e.target.value)} className="min-w-[220px] flex-1 rounded-xl border border-gray-300 px-3 py-2 text-sm" />
        <select aria-label="Filter by status" value={status} onChange={e => setStatus(e.target.value)} className="rounded-xl border border-gray-300 px-3 py-2 text-sm">
          <option value="all">All statuses ({rows.length})</option>
          {Object.entries(STATUS).map(([k, [t]]) => <option key={k} value={k}>{t} ({counts[k] || 0})</option>)}
        </select>
        <select aria-label="Filter by category" value={category} onChange={e => setCategory(e.target.value)} className="rounded-xl border border-gray-300 px-3 py-2 text-sm">
          <option value="">All categories</option>
          {categories.map(c => <option key={c._id} value={c._id}>{c.name}</option>)}
        </select>
        <select aria-label="Filter by images" value={images} onChange={e => setImages(e.target.value)} className="rounded-xl border border-gray-300 px-3 py-2 text-sm">
          <option value="all">Any images</option>
          <option value="missing">No images</option>
          <option value="old">Old Cloudinary account images</option>
        </select>
      </div>

      {selected.size > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-violet-200 bg-violet-50 p-2 text-sm" role="region" aria-label="Bulk actions">
          <strong className="px-2">{selected.size} selected</strong>
          {can('products.publish') && <>
            <button type="button" className={btn} disabled={busy} onClick={() => bulk('publish')}>Publish</button>
            <button type="button" className={btn} disabled={busy} onClick={() => bulk('draft')}>Move to draft</button>
            <button type="button" className={btn} disabled={busy} onClick={() => bulk('hide')}>Hide</button>
          </>}
          {can('products.delete') && <button type="button" className={btn + ' text-red-700'} disabled={busy} onClick={() => bulk('delete')}>Delete</button>}
          <button type="button" className="ml-auto px-2 text-violet-800 underline" onClick={() => setSelected(new Set())}>Clear</button>
        </div>
      )}

      {notice && <div role={notice.tone === 'error' ? 'alert' : 'status'} className={'mb-3 rounded-xl border p-3 text-sm ' + ({ error: 'border-red-200 bg-red-50 text-red-800', warn: 'border-amber-200 bg-amber-50 text-amber-900', ok: 'border-green-200 bg-green-50 text-green-800' }[notice.tone])}>{notice.text}</div>}

      <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="border-b bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
              <th className="px-3 py-3"><input type="checkbox" aria-label="Select all shown products" checked={allShownSelected} onChange={e => setSelected(e.target.checked ? new Set([...selected, ...shown.map(r => r.id)]) : new Set([...selected].filter(id => !shown.some(r => r.id === id))))} /></th>
              <th className="px-3 py-3">Product</th>
              <th className="px-3 py-3">Category</th>
              <th className="px-3 py-3">Type</th>
              <th className="px-3 py-3">From</th>
              <th className="px-3 py-3">Status</th>
              <th className="px-3 py-3"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {shown.map(r => (
              <tr key={r.id} className="border-b border-gray-100 hover:bg-gray-50">
                <td className="px-3 py-2"><input type="checkbox" aria-label={'Select ' + r.title} checked={selected.has(r.id)} onChange={e => { const n = new Set(selected); if (e.target.checked) n.add(r.id); else n.delete(r.id); setSelected(n); }} /></td>
                <td className="px-3 py-2">
                  <div className="flex items-center gap-3">
                    {r.image ? <img src={thumb(r.image)} alt="" className="h-12 w-12 rounded-lg object-cover" /> : <span className="flex h-12 w-12 items-center justify-center rounded-lg bg-gray-100 text-[10px] text-gray-500">No image</span>}
                    <div>
                      <button type="button" className="text-left font-semibold text-gray-900 hover:text-violet-700 hover:underline" onClick={() => go(r.id)}>{r.title}</button>
                      <p className="text-xs text-gray-500">{r.sku ? r.sku + ' · ' : ''}/{r.slug}</p>
                    </div>
                  </div>
                </td>
                <td className="px-3 py-2">{catName(r.category)}</td>
                <td className="px-3 py-2 capitalize">{r.productType}{r.renderer !== 'print' ? ' · ' + r.renderer.replace('-', ' ') : ''}</td>
                <td className="px-3 py-2 font-semibold text-green-700">₹{r.price}</td>
                <td className="px-3 py-2"><span className={'rounded-full px-2 py-0.5 text-xs font-bold ' + STATUS[r.status][1]}>{STATUS[r.status][0]}</span></td>
                <td className="px-3 py-2">
                  <div className="flex justify-end gap-2 whitespace-nowrap">
                    <button type="button" className={btn} onClick={() => go(r.id)}>Edit</button>
                    <button type="button" className={btn} onClick={() => setVariantProduct({ _id: r.id, title: r.title })}>Variants</button>
                    {hasNativeProducts && <button type="button" className={btn} onClick={() => setReferenceProduct({ _id: r.id, title: r.title })}>Design reference</button>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {state === 'loading' && <p role="status" className="p-6 text-center text-gray-500">Loading products…</p>}
        {state === 'ready' && !shown.length && <p className="p-6 text-center text-gray-500">{rows.length ? 'No products match these filters.' : 'No products yet. Add the first one.'}</p>}
        {state === 'error' && <p className="p-6 text-center"><button type="button" className={btn} onClick={load}>Try again</button></p>}
      </div>

      {variantProduct && <Suspense fallback={null}><ProductMasterEditor key={variantProduct._id} product={variantProduct} onClose={() => setVariantProduct(null)} /></Suspense>}
      {referenceProduct && <Suspense fallback={null}><PrintDesignReference product={referenceProduct} onClose={() => setReferenceProduct(null)} /></Suspense>}
      {nativeOpen && <Suspense fallback={null}><NativeProductDiscovery onClose={() => setNativeOpen(false)} /></Suspense>}
      {linksOpen && <Suspense fallback={null}><CalendarCatalogueLinks products={rows.map(r => ({ _id: r.id, title: r.title, active: r.status !== 'hidden', published: r.status === 'published' }))} onClose={() => setLinksOpen(false)} /></Suspense>}
    </div>
  );
}

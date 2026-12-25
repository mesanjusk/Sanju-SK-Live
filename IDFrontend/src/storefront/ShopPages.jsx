// Addresses of the newer shop pages. Each asks the shop API for its data and
// shows the same loading, error and empty states as the existing shop.
import { useCallback, useEffect, useMemo, useReducer, useState } from 'react';
import { Navigate, useLocation, useNavigate, useNavigationType, useParams } from 'react-router-dom';
import { MasonrySkeleton } from '../components/store/StoreMasonry';
import Shell, { Failed, Gone, Narrow } from './Shell';
import CataloguePage from './CataloguePage';
import ProductPage from './ProductPage';
import ComparePage from './ComparePage';
import PackageBuilder from './client/PackageBuilder';
import Shortlist from './client/Shortlist';
import SharedShortlist from './client/SharedShortlist';
import OrderStatus from './client/OrderStatus';
import { api } from './client/http.js';

function useShop(path) {
  const [state, setState] = useState({ path: '', data: undefined }), [turn, again] = useReducer((n) => n + 1, 0);
  useEffect(() => {
    if (!path) return undefined;
    const c = new AbortController();
    api('/api/storefront' + path, { signal: c.signal }).then((data) => setState({ path, data }))
      .catch((e) => { if (!c.signal.aborted) setState({ path, data: null, status: e.status, message: e.message }); });
    return () => c.abort();
  }, [path, turn]);
  return { ...state, busy: state.path !== path, again: useCallback(() => { setState({ path: '', data: undefined }); again(); }, []) };
}
/** New pages open at the top; Back returns to where the customer was. */
function useTop(key) { const type = useNavigationType(); useEffect(() => { if (type !== 'POP') window.scrollTo(0, 0); }, [key]); } // eslint-disable-line react-hooks/exhaustive-deps
function useTitle(title) { useEffect(() => { if (!title) return undefined; const before = document.title; document.title = title + ' | Sanju SK'; return () => { document.title = before; }; }, [title]); }
const Loading = (props) => <Shell {...props}><MasonrySkeleton /></Shell>;

export function ShopCategory() {
  const { category } = useParams(), { search } = useLocation(), go = useNavigate(), current = '/shop/' + category;
  const params = useMemo(() => Object.fromEntries(new URLSearchParams(search)), [search]);
  const { data, busy, status, message, again } = useShop('/catalogue?' + new URLSearchParams({ ...params, category }));
  useTop(category + search); useTitle(data?.category?.slug === category ? data.category.name : '');
  const shell = { current, search: params.q || '', onSearch: (q) => go(current + (q ? '?q=' + encodeURIComponent(q) : '')) };
  // While a filter loads, the cards already on screen stay.
  if (data === undefined || (busy && data?.category?.slug !== category)) return <Loading {...shell} />;
  if (!data) return <Shell {...shell}>{status === 404 ? <Gone /> : <Failed message={message} onRetry={again} />}</Shell>;
  if (!data.category) return <Shell {...shell}><Gone /></Shell>;
  return <CataloguePage data={data} busy={busy} shell={{ ...shell, categories: data.categories }} />;
}

export function ShopProduct() {
  const { category, id } = useParams(), { data, busy, status, message, again } = useShop('/products/' + encodeURIComponent(id));
  useTop(id); useTitle(data?.product?.name);
  const current = '/shop/' + category;
  if (data === undefined || busy) return <Loading current={current} />;
  if (data?.redirect) return <Navigate to={data.redirect} replace />;
  if (!data) return <Shell current={current}>{status === 404 || status === 410 ? <Gone>This product is not available.</Gone> : <Failed message={message} onRetry={again} />}</Shell>;
  return <ProductPage data={data} shell={{ current: '/shop/' + data.product.category.slug, categories: data.categories }} />;
}

export function ShopPackages() {
  const { data, message, again } = useShop('/packages');
  useTop('packages');
  const current = '/wedding-packages';
  if (data === undefined) return <Loading current={current} />;
  if (!data) return <Shell current={current}><Failed message={message} onRetry={again} /></Shell>;
  return (
    <Shell current={current} categories={data.categories}><Narrow>
      <h1>Wedding packages</h1>
      <p className="st-lead">Order the cards together with the invitations, boards and tags you need, in matching wording and colours. Choose a set, add to it, and we will send one price.</p>
      {data.packages.length ? <PackageBuilder packages={data.packages} whatsapp={data.config.whatsapp} /> : <p>Tell us what you need on WhatsApp and we will quote for the set.</p>}
    </Narrow></Shell>
  );
}

export function ShopCompare() {
  const ids = (new URLSearchParams(useLocation().search).get('ids') || '').split(',').filter((x) => /^[0-9a-f-]{36}$/.test(x)).slice(0, 4).join(',');
  const { data, message, again } = useShop('/cards?specs=1&ids=' + ids);
  useTop('compare');
  if (data === undefined) return <Loading />;
  if (!data) return <Shell><Failed message={message} onRetry={again} /></Shell>;
  return <Shell><ComparePage cards={data.cards} /></Shell>;
}

const useWhatsapp = () => useShop('/config').data?.whatsapp || '';
export function ShopShortlist() { const wa = useWhatsapp(); useTop('list'); return <Shell current="/shortlist"><Narrow><h1>Your shortlist</h1><Shortlist whatsapp={wa} /></Narrow></Shell>; }
export function ShopSharedList() { return <Shell><Narrow><SharedShortlist /></Narrow></Shell>; }
export function ShopOrderStatus() { const wa = useWhatsapp(); return <Shell><Narrow><OrderStatus whatsapp={wa} /></Narrow></Shell>; }

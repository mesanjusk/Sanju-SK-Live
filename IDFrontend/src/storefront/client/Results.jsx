'use client';
// Catalogue results. The first page comes from the server with real links to
// every page; in the browser more cards load as the customer scrolls.
import { useCallback, useEffect, useRef, useState } from 'react';
import { mergeCards, withParams } from '../lib.mjs';
import { api } from './http.js';
import CardGrid, { CompareTray } from './CardGrid';
import { trackAnalyticsEvent } from '../../hooks/analytics.js';

const AUTO_PAGES = 3; // after this the footer must stay reachable, so a button takes over
const memory = 'sk_catalogue_place';

export default function Results({ first, here, params, whatsapp }) {
  const [state, setState] = useState({ cards: first.items, page: first.page, pages: first.pages, total: first.total, status: 'ready' });
  const now = useRef(state), call = useRef(null), end = useRef(null), loads = useRef(0);
  now.current = state;

  // Back from a card: the same cards, at the same place.
  useEffect(() => {
    let place = null;
    try { place = JSON.parse(sessionStorage.getItem(memory)); sessionStorage.removeItem(memory); } catch { /* private mode */ }
    const back = performance.getEntriesByType?.('navigation')[0]?.type === 'back_forward';
    if (place && back && place.here === here && place.cards.length > first.items.length) {
      loads.current = place.page - first.page;
      setState((s) => ({ ...s, cards: place.cards, page: place.page }));
      requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, place.y)));
    }
    const keep = () => { const s = now.current; try { if (s.page > first.page) sessionStorage.setItem(memory, JSON.stringify({ here, cards: s.cards, page: s.page, y: window.scrollY })); } catch { /* too big or private */ } };
    window.addEventListener('pagehide', keep);
    return () => { window.removeEventListener('pagehide', keep); call.current?.abort(); };
  }, [here, first]);

  const more = useCallback(async () => {
    const s = now.current;
    if (call.current || s.page >= s.pages) return; // one request at a time
    const abort = new AbortController();
    call.current = abort;
    setState((x) => ({ ...x, status: 'loading' }));
    try {
      const data = await api('/api/storefront' + withParams('/catalogue', params, { page: s.page + 1 }), { signal: abort.signal });
      loads.current += 1;
      setState((x) => ({ cards: mergeCards(x.cards, data.items), page: data.page, pages: data.pages, total: data.total, status: 'ready' }));
    } catch (error) {
      if (!abort.signal.aborted) setState((x) => ({ ...x, status: 'error', message: error.message }));
    } finally { if (call.current === abort) call.current = null; }
  }, [params]);

  const { status, page, pages } = state;
  useEffect(() => {
    if (status !== 'ready' || page >= pages || loads.current >= AUTO_PAGES || !end.current) return undefined;
    // The end counts as reached from 600 px before it, and also when a fast scroll jumps past it.
    const io = new IntersectionObserver((e) => { if (e[0].isIntersecting) more(); }, { rootMargin: '100000px 0px 600px 0px' });
    io.observe(end.current);
    return () => io.disconnect();
  }, [status, page, pages, more]);
  useEffect(() => { // what people look for, and what we do not have
    if (params.q) trackAnalyticsEvent(first.total ? 'search' : 'search_empty', { keyword: params.q });
    if (Object.keys(params).some((k) => !['q', 'category', 'sort', 'page'].includes(k))) trackAnalyticsEvent('filter_use');
    if (first.category) trackAnalyticsEvent('category_view', { categoryId: first.category.slug, categoryName: first.category.name });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <CardGrid cards={state.cards} eager={2} compare whatsapp={whatsapp} />
      <div ref={end} />
      {status === 'loading' && <p className="st-more" role="status">Loading more cards…</p>}
      {status === 'error' && <p className="st-more" role="alert">{state.message} <button type="button" className="st-btn is-line is-small" onClick={more}>Try again</button></p>}
      {status !== 'loading' && status !== 'error' && page < pages && loads.current >= AUTO_PAGES && <p className="st-more"><button type="button" className="st-btn is-line" onClick={more}>Show more cards</button></p>}
      <p className="st-sr" role="status">{state.cards.length} of {state.total} shown</p>
      <CompareTray />
    </>
  );
}

/** Filters are an ordinary form, so they work before and without scripts. */
export function FilterForm({ action, children, total }) {
  const ref = useRef(null), dialog = useRef(null), [wide, setWide] = useState(false);
  useEffect(() => { const mq = window.matchMedia('(min-width: 960px)'), on = () => setWide(mq.matches); on(); mq.addEventListener('change', on); return () => mq.removeEventListener('change', on); }, []);
  const clean = (e) => { // no empty boxes in the address
    for (const el of e.currentTarget.elements) if (el.name && !el.value) el.disabled = true;
  };
  useEffect(() => { const again = () => { for (const el of ref.current?.elements || []) el.disabled = false; }; window.addEventListener('pageshow', again); return () => window.removeEventListener('pageshow', again); }, []);
  return (
    <details ref={dialog} className="st-filters" open={wide || undefined}>
      <summary className="st-btn is-line">Filter cards</summary>
      <form ref={ref} action={action} method="get" onSubmit={clean} onChange={(e) => { if (wide && ['checkbox', 'radio'].includes(e.target.type)) ref.current.requestSubmit(); }}>
        {children}
        <p className="st-filters-go"><button type="submit" className="st-btn">{wide ? 'Apply' : 'Show cards'}</button><a className="st-text" href={action}>Clear all</a></p>
        <p className="st-note" role="status">{total === 1 ? '1 match now' : `${total} match now`}</p>
      </form>
    </details>
  );
}
export function SortSelect({ options, value, base, params }) {
  return (
    <form action={base} method="get" className="st-sort"><label>Sort by <select name="sort" defaultValue={value} onChange={(e) => { window.location.href = withParams(base, params, { sort: e.target.value, page: '' }); }}>{options.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}</select></label>
      {Object.entries(params).filter(([k]) => k !== 'sort' && k !== 'page').map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}<noscript><button type="submit">Sort</button></noscript></form>
  );
}

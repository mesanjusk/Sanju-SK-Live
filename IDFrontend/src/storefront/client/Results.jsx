// Catalogue results: more cards load as the customer scrolls, like the
// existing shop, and Back returns to the same cards at the same place.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useNavigationType } from 'react-router-dom';
import { FaSlidersH } from 'react-icons/fa';
import { mergeCards, withParams } from '../lib.mjs';
import { api } from './http.js';
import CardGrid, { CompareTray, Sheet } from './CardGrid';
import { trackAnalyticsEvent } from '../../hooks/analytics.js';

let place = null; // where the customer left the list, for this visit only

export default function Results({ first, here, params, whatsapp }) {
  const back = useNavigationType() === 'POP' && place?.here === here ? place : null;
  const [state, setState] = useState(() => ({ cards: back?.cards || first.items, page: back?.page || first.page, status: 'ready' }));
  const now = useRef(state), call = useRef(null), end = useRef(null), pages = first.pages;
  now.current = state;

  useEffect(() => {
    let y = back ? back.y : window.scrollY;
    if (back) requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, back.y)));
    const watch = () => { y = window.scrollY; };
    // The click that opens a card; by the time this list is taken down the page has already changed.
    const leave = () => { y = window.scrollY; window.removeEventListener('scroll', watch); setTimeout(() => window.addEventListener('scroll', watch, { passive: true }), 400); };
    window.addEventListener('scroll', watch, { passive: true }); document.addEventListener('click', leave, true);
    return () => { window.removeEventListener('scroll', watch); document.removeEventListener('click', leave, true); call.current?.abort(); place = { here, y, cards: now.current.cards, page: now.current.page }; };
  }, [here]); // eslint-disable-line react-hooks/exhaustive-deps

  const more = useCallback(async () => {
    const s = now.current;
    if (call.current || s.page >= pages) return; // one request at a time
    const abort = new AbortController();
    call.current = abort;
    setState((x) => ({ ...x, status: 'more' }));
    try {
      const data = await api('/api/storefront' + withParams('/catalogue', params, { page: s.page + 1 }), { signal: abort.signal });
      setState((x) => ({ cards: mergeCards(x.cards, data.items), page: data.page, status: 'ready' }));
    } catch (error) {
      if (!abort.signal.aborted) setState((x) => ({ ...x, status: 'error', message: error.message }));
    } finally { if (call.current === abort) call.current = null; }
  }, [params, pages]);

  const { status, page } = state;
  useEffect(() => {
    if (status !== 'ready' || page >= pages || !end.current) return undefined;
    // The end counts as reached from 900 px before it, and also when a fast scroll jumps past it.
    const io = new IntersectionObserver((e) => { if (e[0].isIntersecting) more(); }, { rootMargin: '100000px 0px 900px 0px' });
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
      <CardGrid cards={state.cards} compare whatsapp={whatsapp} />
      <div ref={end} aria-hidden="true" />
      {status === 'more' && <p className="sk-store-note" role="status">Loading more…</p>}
      {status === 'error' && <p className="sk-store-note" role="alert">{state.message} <button type="button" onClick={more}>Try again</button></p>}
      <CompareTray />
    </>
  );
}

export function Filters({ action, children, keep, count }) {
  const [open, setOpen] = useState(false), go = useNavigate();
  const apply = (e) => {
    e.preventDefault();
    const next = {};
    for (const [k, v] of new FormData(e.currentTarget)) if (v) next[k] = next[k] ? next[k] + ',' + v : v;
    setOpen(false); go(withParams(action, { ...keep, ...next }));
  };
  return (
    <>
      <button type="button" className="sk-store-btn small" onClick={() => setOpen(true)}><FaSlidersH aria-hidden="true" /> Filter{count > 0 && ` (${count})`}</button>
      <Sheet open={open} onClose={() => setOpen(false)} label="Filter">
        <h2>Filter</h2>
        <form className="st-filter" onSubmit={apply}>{children}
          <div className="sk-store-actions"><button type="button" className="sk-store-btn" onClick={() => { setOpen(false); go(withParams(action, keep)); }}>Clear all</button><button type="submit" className="sk-store-btn primary">Show results</button></div></form>
      </Sheet>
    </>
  );
}
export function SortSelect({ options, value, base, params }) {
  const go = useNavigate();
  return <label className="st-sort"><span className="sk-visually-hidden">Sort by</span><select value={value} onChange={(e) => go(withParams(base, params, { sort: e.target.value, page: '' }))}>{options.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}</select></label>;
}

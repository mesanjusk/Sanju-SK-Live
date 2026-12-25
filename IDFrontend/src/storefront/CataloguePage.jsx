import Shell, { Crumbs, Offline } from './Shell';
import Results, { FilterForm, SortSelect } from './client/Results';
import RecentlyViewed from './client/RecentlyViewed';
import { WhatsApp } from './icons';
import { count, plainQuery, waLink, withParams } from './lib.mjs';

const OPEN = ['style', 'tradition', 'language'];
function Facet({ facet, chosen }) {
  const picked = chosen[facet.key] || [];
  return (
    <details className="st-facet" open={OPEN.includes(facet.key) || picked.length > 0 || undefined}>
      <summary>{facet.label}</summary>
      {facet.options.map((o) => (
        <label key={o.value}><input type={facet.type === 'one' ? 'radio' : 'checkbox'} name={facet.key} value={o.value} defaultChecked={picked.includes(o.value)} /><span>{o.label}</span><small>{count(o.count)}</small></label>
      ))}
    </details>
  );
}

/** Links to nearby pages, so every card can be reached without scripts. */
function Pages({ base, params, page, pages }) {
  if (pages < 2) return null;
  const near = [...new Set([1, page - 1, page, page + 1, pages])].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  return (
    <nav className="st-pages" aria-label="Pages"><ul>
      {near.map((n, i) => <li key={n}>{i > 0 && n - near[i - 1] > 1 && <span aria-hidden="true">…</span>}{n === page ? <b aria-current="page">{n}</b> : <a href={withParams(base, params, { page: n })}>{n}</a>}</li>)}
    </ul></nav>
  );
}

export default function CataloguePage({ data, category }) {
  if (!data) return <Shell current="/catalogue"><Offline /></Shell>;
  const { query, total, categories, facets, sorts, config, priceRange } = data;
  const params = plainQuery(query), base = category ? `/shop/${category.slug}` : '/catalogue';
  const linkParams = category ? Object.fromEntries(Object.entries(params).filter(([k]) => k !== 'category')) : params;
  const chips = [
    ...(query.q ? [{ label: `“${query.q}”`, change: { q: '' } }] : []),
    ...(query.min != null || query.max != null ? [{ label: query.min && query.max ? `₹${query.min} to ₹${query.max}` : query.max ? `Under ₹${query.max}` : `₹${query.min} and above`, change: { min: '', max: '' } }] : []),
    ...(query.photos ? [{ label: 'With photo', change: { photos: '' } }] : []),
    ...Object.entries(query.attrs).flatMap(([key, values]) => values.map((v) => ({ label: facets.find((f) => f.key === key)?.options.find((o) => o.value === v)?.label || v, change: { [key]: values.filter((x) => x !== v) } }))),
  ];
  const heading = category ? category.name : query.q ? `Results for “${query.q}”` : 'All products';
  const hidden = category ? [] : query.category ? [['category', query.category]] : [];
  return (
    <Shell config={config} current={base} query={query.q}>
      <div className="st-wrap">
        <Crumbs trail={[{ name: 'Home', url: '/' }, ...(category ? [{ name: 'Shop', url: '/catalogue' }] : []), { name: category?.name || 'Shop', url: base }]} />
        <div className="st-list-head"><h1>{heading}</h1><p>{count(total)} {category?.slug === 'wedding-cards' ? (total === 1 ? 'card' : 'cards') : total === 1 ? 'product' : 'products'}{data.withPhoto < total && total > 0 && category?.slug === 'wedding-cards' ? '. Ask on WhatsApp for a photo of any numbered card.' : ''}</p></div>
        <nav className="st-chips" aria-label="Categories"><a href="/catalogue" aria-current={!category && !query.category ? 'page' : undefined}>All</a>{categories.map((c) => <a key={c.slug} href={'/shop/' + c.slug} aria-current={(category?.slug || query.category) === c.slug ? 'page' : undefined}>{c.name} <small>{count(c.count)}</small></a>)}</nav>
        <div className="st-list">
          <FilterForm action={base} total={total}>
            {hidden.map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
            {query.q && <input type="hidden" name="q" value={query.q} />}{query.sort !== 'recommended' && <input type="hidden" name="sort" value={query.sort} />}
            <fieldset className="st-range"><legend>Price for one</legend><label>From ₹<input type="number" name="min" min="0" step="any" inputMode="decimal" defaultValue={query.min ?? ''} placeholder={priceRange ? String(priceRange.min) : ''} /></label><label>to ₹<input type="number" name="max" min="0" step="any" inputMode="decimal" defaultValue={query.max ?? ''} placeholder={priceRange ? String(priceRange.max) : ''} /></label></fieldset>
            {data.withPhoto > 0 && data.withPhoto < total + (query.photos ? 1 : 0) && <label className="st-facet-one"><input type="checkbox" name="photos" value="1" defaultChecked={query.photos} /><span>Only with photo</span></label>}
            {facets.map((f) => <Facet key={f.key} facet={f} chosen={query.attrs} />)}
          </FilterForm>
          <div>
            <div className="st-list-bar">
              {chips.length > 0 && <ul className="st-picked" aria-label="Chosen filters">{chips.map((c) => <li key={c.label}><a href={withParams(base, linkParams, { ...c.change, page: '' })} aria-label={`Remove ${c.label}`}>{c.label}<span aria-hidden="true"> ×</span></a></li>)}</ul>}
              <SortSelect options={sorts} value={query.sort} base={base} params={linkParams} />
            </div>
            {total > 0 ? <Results key={withParams(base, params, { page: query.page })} first={data} here={withParams(base, linkParams, { page: query.page })} params={params} whatsapp={config.whatsapp} />
              : (
                <div className="st-empty"><h2>No match for these choices</h2><p>{chips.length ? 'Remove a filter above, or tell us what you are looking for.' : 'Tell us what you are looking for and we will check our sample books.'}</p>
                  <p className="st-actions"><a className="st-btn is-wa" target="_blank" rel="noopener noreferrer" data-wa="" href={waLink(config.whatsapp, `Hello SANJU SK Digital,\n\nI could not find this on your website: ${query.q || chips.map((c) => c.label).join(', ') || heading}\n\nCan you help?`)}><WhatsApp size={20} />Ask on WhatsApp</a><a className="st-btn is-line" href="/shop/wedding-cards">See all wedding cards</a></p></div>
              )}
            <Pages base={base} params={linkParams} page={query.page} pages={data.pages} />
          </div>
        </div>
        <RecentlyViewed whatsapp={config.whatsapp} />
      </div>
    </Shell>
  );
}

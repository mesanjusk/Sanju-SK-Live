import { Link } from 'react-router-dom';
import { FaWhatsapp } from 'react-icons/fa';
import Shell, { Empty } from './Shell';
import Results, { Filters, SortSelect } from './client/Results';
import RecentlyViewed from './client/RecentlyViewed';
import { count, plainQuery, waLink, withParams } from './lib.mjs';

function Facet({ facet, chosen }) {
  const picked = chosen[facet.key] || [];
  return (
    <fieldset className="sk-store-services">
      <legend>{facet.label}</legend>
      {facet.options.map((o) => (
        <label key={o.value}><input type={facet.type === 'one' ? 'radio' : 'checkbox'} name={facet.key} value={o.value} defaultChecked={picked.includes(o.value)} />{o.label} <small>{count(o.count)}</small></label>
      ))}
    </fieldset>
  );
}

export default function CataloguePage({ data, busy, shell }) {
  const { query, total, category, facets, sorts, config, priceRange } = data, wedding = category.slug === 'wedding-cards';
  const params = plainQuery(query), base = '/shop/' + category.slug, { category: _own, ...linkParams } = params;
  const chips = [
    ...(query.min != null || query.max != null ? [{ label: query.min && query.max ? `₹${query.min} to ₹${query.max}` : query.max ? `Under ₹${query.max}` : `₹${query.min} and above`, change: { min: '', max: '' } }] : []),
    ...(query.photos ? [{ label: 'With photo', change: { photos: '' } }] : []),
    ...Object.entries(query.attrs).flatMap(([key, values]) => values.map((v) => ({ label: facets.find((f) => f.key === key)?.options.find((o) => o.value === v)?.label || v, change: { [key]: values.filter((x) => x !== v) } }))),
  ];
  const noun = wedding ? (total === 1 ? 'card' : 'cards') : total === 1 ? 'product' : 'products', here = withParams(base, linkParams, { page: query.page });
  return (
    <Shell {...shell}>
      <h1 className="sk-visually-hidden">{category.name}</h1>
      <div className="st-bar">
        <Filters key={here} action={base} count={chips.length} keep={{ ...(query.q ? { q: query.q } : {}), ...(query.sort !== 'recommended' ? { sort: query.sort } : {}) }}>
          <fieldset className="st-price-range"><legend>Price for one</legend>
            <label className="sk-store-field">From (₹)<input type="number" name="min" min="0" step="any" inputMode="decimal" defaultValue={query.min ?? ''} /></label>
            <label className="sk-store-field">To (₹)<input type="number" name="max" min="0" step="any" inputMode="decimal" defaultValue={query.max ?? ''} /></label>{priceRange && <p className="sk-muted">Now from ₹{priceRange.min} to ₹{priceRange.max}</p>}</fieldset>
          {data.withPhoto > 0 && (data.withPhoto < total || query.photos) && <div className="sk-store-services"><label><input type="checkbox" name="photos" value="1" defaultChecked={query.photos} />Only with photo</label></div>}
          {facets.map((f) => <Facet key={f.key} facet={f} chosen={query.attrs} />)}
        </Filters>
        {chips.map((c) => <Link key={c.label} className="st-picked" to={withParams(base, linkParams, { ...c.change, page: '' })} aria-label={`Remove ${c.label}`}>{c.label}<span aria-hidden="true"> ×</span></Link>)}
        <SortSelect options={sorts} value={query.sort} base={base} params={linkParams} />
      </div>
      <p className="sk-store-note" role="status">{query.q ? `${count(total)} ${noun} for “${query.q}” ` : `${count(total)} ${noun}`}{query.q && <Link className="st-link" to={withParams(base, linkParams, { q: '', page: '' })}>Clear</Link>}</p>
      <div className={busy ? 'st-busy' : undefined} aria-busy={busy || undefined}>
        {total > 0 ? <Results key={here} first={data} here={here} params={params} whatsapp={config.whatsapp} /> : (
          <Empty><p>{chips.length ? 'Nothing matches these choices. Remove one above, or ask us.' : 'No products matched. Try another word, or ask us.'}</p>
            <a className="sk-store-btn st-wa" target="_blank" rel="noopener noreferrer" data-wa="" href={waLink(config.whatsapp, `Hello SANJU SK Digital,\n\nI could not find this on your website: ${query.q || chips.map((c) => c.label).join(', ') || category.name}\n\nCan you help?`)}><FaWhatsapp aria-hidden="true" /> Ask on WhatsApp</a></Empty>
        )}
      </div>
      <RecentlyViewed whatsapp={config.whatsapp} />
    </Shell>
  );
}

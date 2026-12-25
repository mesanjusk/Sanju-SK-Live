import Shell, { Crumbs, Faqs, Offline } from './Shell';
import CardGrid from './client/CardGrid';
import EnquiryForm from './client/EnquiryForm';
import { WhatsApp } from './icons';
import { count, waLink } from './lib.mjs';

function Block({ s }) {
  return (
    <section><h2>{s.h}</h2>
      {s.items && <ul className="st-list-plain">{s.items.map((x) => <li key={x}>{x}</li>)}</ul>}
      {s.steps && <ol className="st-list-steps">{s.steps.map((x) => <li key={x}>{x}</li>)}</ol>}
      {s.terms && <dl className="st-terms">{s.terms.map(([w, m]) => <div key={w}><dt lang="mr">{w}</dt><dd>{m}</dd></div>)}</dl>}
    </section>
  );
}

export default function ServicePage({ data, native }) {
  if (!data) return <Shell><Offline what="This page" /></Shell>;
  const { page: p, products, total, exact, browseUrl, config, priceRange } = data, wedding = p.group === 'wedding';
  const text = `Hello SANJU SK Digital,\n\nI would like a quotation for ${p.label.toLowerCase()}.\n\nQuantity${p.group === 'other' ? ' and size' : ''}:\nNeeded by:\nDelivery Location:`;
  const designs = p.designs && native?.[p.designs === '/invitations' ? 'invitations' : 'pdfs'] ? p.designs : '';
  return (
    <Shell config={config} current={'/' + p.slug}>
      <div className="st-wrap st-service">
        <Crumbs trail={[{ name: 'Home', url: '/' }, { name: p.label, url: '/' + p.slug }]} />
        <header><h1>{p.h1}{p.titleNative && <span lang={p.lang}>{p.titleNative}</span>}</h1><p>{p.lead}</p>
          {priceRange && <p>Prices now run from ₹{priceRange.min} to ₹{priceRange.max} for one card, before printing.</p>}
          <p className="st-actions">{designs && <a className="st-btn" href={designs}>See designs</a>}{p.filter && total > 0 && <a className="st-btn" href={browseUrl}>{exact ? `See ${count(total)} ${total === 1 ? 'product' : wedding ? 'cards' : 'products'}` : 'See all wedding cards'}</a>}<a className="st-btn is-wa" href={waLink(config.whatsapp, text)} target="_blank" rel="noopener noreferrer" data-wa=""><WhatsApp size={20} />Ask on WhatsApp</a></p></header>
        {products.length > 0 && exact && <section className="st-section" aria-label={p.label}><CardGrid cards={products} whatsapp={config.whatsapp} plateTitle="" /></section>}
        <div className="st-article">{p.sections.map((s) => <Block key={s.h} s={s} />)}</div>
        <Faqs items={p.faqs} />
        <section className="st-section st-ask"><EnquiryForm title={`Ask about ${p.label}`} submit="Send enquiry" whatsapp={config.whatsapp} message={text} payload={{ choices: [p.label] }} /></section>
        <nav className="st-section" aria-labelledby="st-rel"><h2 id="st-rel">Related pages</h2><ul className="st-services">{p.related.map((r) => <li key={r.slug}><a href={r.url}><b>{r.label}</b><span>{r.blurb}</span></a></li>)}</ul></nav>
      </div>
    </Shell>
  );
}
export function AreaPage({ area, config }) {
  return (
    <Shell config={config}><div className="st-wrap st-service"><Crumbs trail={[{ name: 'Home', url: '/' }, { name: area.name, url: '/areas/' + area.slug }]} />
      <header><h1>Wedding cards and printing for {area.name}</h1></header>
      <div className="st-article"><section>{area.text.split(/\n+/).map((t) => <p key={t.slice(0, 40)}>{t}</p>)}{area.delivery && <p><b>Delivery:</b> {area.delivery}</p>}</section></div>
      <p className="st-actions"><a className="st-btn" href="/shop/wedding-cards">See wedding cards</a></p>
      <section className="st-section st-ask"><EnquiryForm title={`Ask about an order for ${area.name}`} submit="Send enquiry" whatsapp={config.whatsapp} message={`Hello SANJU SK Digital, I am in ${area.name} and would like a quotation.`} payload={{ choices: ['Area: ' + area.name] }} /></section></div></Shell>
  );
}

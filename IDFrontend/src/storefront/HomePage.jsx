import Shell from './Shell';
import InviteDemo from './InviteDemo';
import CardGrid from './client/CardGrid';
import FindByNumber from './client/FindByNumber';
import { Toran } from './Ornaments';
import { WhatsApp } from './icons';
import { SHOP, count, paise, photo, srcSet, waLink } from './lib.mjs';

const Section = ({ s, children, link, linkText }) => (
  <section className={'st-section st-s-' + s.key} aria-labelledby={'st-' + s.key}>
    <div className="st-wrap"><div className="st-section-head"><h2 id={'st-' + s.key}>{s.title}</h2>{s.text && <p>{s.text}</p>}</div>{children}{link && <p><a className="st-more-link" href={link}>{linkText}</a></p>}</div>
  </section>
);
const Facets = ({ s }) => <Section s={s}><ul className="st-looks">{s.items.map((i) => <li key={i.url}><a href={i.url}>{i.image && <img src={photo(i.image.url, 240)} alt="" width="120" height="150" loading="lazy" />}<span>{i.label}</span><small>{count(i.count)} {i.count === 1 ? 'card' : 'cards'}</small></a></li>)}</ul></Section>;
const Products = ({ s, wa, linkText }) => <Section s={s} link={s.url} linkText={linkText}><CardGrid cards={s.products} whatsapp={wa} /></Section>;

const RENDER = {
  budget: ({ s }) => <Section s={s}><ul className="st-budgets">{s.items.map((b) => <li key={b.url}><a href={b.url}><b>{b.label}</b><span>{count(b.count)} {b.count === 1 ? 'card' : 'cards'}</span></a></li>)}</ul></Section>,
  style: Facets, tradition: Facets,
  featured: (p) => <Products {...p} linkText="See all wedding cards" />, bestsellers: (p) => <Products {...p} linkText="See most ordered cards" />,
  new: (p) => <Products {...p} linkText="See newest cards" />, premium: (p) => <Products {...p} linkText="See laser-cut cards" />,
  samples: ({ s, wa }) => <Section s={s} link={s.url} linkText={`See all ${count(s.total)} wedding cards`}><FindByNumber /><CardGrid cards={s.products} whatsapp={wa} plateTitle="" /></Section>,
  digital: ({ s, native }) => (
    <Section s={s}>
      <div className="st-pair">
        <article><h3>Invitation website</h3><p>One link with your names, functions, venue and photos. Guests open it on their phones and can reply.</p><p className="st-actions"><a className="st-btn is-line" href={native?.invitations ? '/invitations' : '/digital-wedding-invitations'}>{native?.invitations ? 'See designs' : 'How it works'}</a></p></article>
        <article><h3>PDF invitation</h3><p>One file with your wording, easy to forward on WhatsApp and the same on every phone.</p><p className="st-actions"><a className="st-btn is-line" href={native?.pdfs ? '/wedding-pdfs' : '/wedding-invitation-pdf'}>{native?.pdfs ? 'See designs' : 'What you get'}</a></p></article>
      </div>
    </Section>
  ),
  packages: ({ s }) => <Section s={s} link={s.url} linkText="Build your set"><ul className="st-packs">{s.items.slice(0, 6).map((p) => <li key={p.id}><a href={'/wedding-packages#' + p.id}><b>{p.name}</b><span>{p.includes.join(', ')}</span><small>{p.pricePaise ? `From ${paise(p.pricePaise)}` : 'Price on quotation'}</small></a></li>)}</ul></Section>,
  services: ({ s, services }) => <Section s={s} link="/shop/other-printing" linkText="See other products"><ul className="st-services">{services.filter((x) => x.group === 'other').map((x) => <li key={x.slug}><a href={x.url}><b>{x.label}</b><span>{x.blurb}</span></a></li>)}</ul></Section>,
  how: ({ s }) => <Section s={s}><ol className="st-steps">{s.steps.map((x) => <li key={x.title}><h3>{x.title}</h3><p>{x.text}</p></li>)}</ol></Section>,
  reviews: ({ s }) => <Section s={s}><ul className="st-reviews">{s.items.map((r) => <li key={r.name + r.text.slice(0, 20)}><blockquote>{r.text}</blockquote><p><b>{r.name}</b>{r.rating && <span>{r.rating} out of 5</span>}<cite>{r.link ? <a href={r.link} target="_blank" rel="noopener noreferrer nofollow">{r.source}</a> : r.source}</cite></p></li>)}</ul></Section>,
  showroom: ({ s, wa }) => (
    <Section s={s}><div className="st-showroom"><div><address>{SHOP.street}<br />{SHOP.city}</address><p>{SHOP.hours}<br />{SHOP.closed}</p></div>
      <p className="st-actions"><a className="st-btn" href={SHOP.map} target="_blank" rel="noopener noreferrer">Get directions</a><a className="st-btn is-line" href={'tel:' + SHOP.tel}>Call {SHOP.phone}</a><a className="st-btn is-line" href={waLink(wa, 'Hello SANJU SK Digital, I would like to visit the showroom to see wedding cards. When is a good time?')} target="_blank" rel="noopener noreferrer" data-wa="">Plan a visit</a></p></div></Section>
  ),
  faq: ({ s }) => <Section s={s}><div className="st-faqs">{s.items.map((f) => <details key={f.q}><summary>{f.q}</summary><p>{f.a}</p></details>)}</div></Section>,
};

export default function HomePage({ data, native }) {
  const hero = data?.hero || { title: 'Wedding cards, printed only when every word is right', text: 'Choose a card, send us the wording in Hindi, Marathi or English, and approve the proof before we print. Our showroom is in Gondia.' };
  const wa = data?.config?.whatsapp || '';
  const sections = data?.sections || [{ key: 'digital', title: 'Invitations for phones', text: '' }, { key: 'showroom', title: 'Visit the showroom', text: '' }];
  return (
    <Shell config={data?.config} current="/" announcement={data?.announcement} dark>
      <section className="st-hero">
        <Toran />
        <div className="st-wrap st-hero-in">
          <div className="st-hero-text">
            <h1>{hero.title}</h1>
            <p>{hero.text}</p>
            <p className="st-actions"><a className="st-btn is-gold" href="/shop/wedding-cards">See wedding cards</a><a className="st-btn is-ghost" href={waLink(wa, 'Hello SANJU SK Digital,\n\nPlease share a quotation for wedding cards.\n\nQuantity:\nWedding Date:\nDelivery Location:')} target="_blank" rel="noopener noreferrer" data-wa=""><WhatsApp size={20} />Get a quotation</a></p>
          </div>
          {hero.imageUrl ? <img className="st-hero-pic" src={photo(hero.imageUrl, 900)} srcSet={srcSet(hero.imageUrl, [480, 720, 900, 1280])} sizes="(min-width: 960px) 480px, 100vw" alt={hero.imageAlt || 'Wedding card from our showroom'} width="900" height="1100" fetchPriority="high" /> : <InviteDemo />}
        </div>
      </section>
      {sections.map((s) => { const R = RENDER[s.key]; return R ? <R key={s.key} s={s} wa={wa} native={native} services={data?.services || []} /> : null; })}
    </Shell>
  );
}

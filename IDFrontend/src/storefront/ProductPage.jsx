import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import Shell from './Shell';
import Gallery from './client/Gallery';
import Estimator from './client/Estimator';
import CardGrid from './client/CardGrid';
import RecentlyViewed from './client/RecentlyViewed';
import { seeProduct } from './client/store.js';
import { priceText, withParams } from './lib.mjs';
import { trackAnalyticsEvent } from '../hooks/analytics.js';

const youtube = (url) => /(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{11})/.exec(url || '')?.[1];
const List = ({ items }) => <ul className="st-list">{items.map((x) => <li key={x}>{x}</li>)}</ul>;

export default function ProductPage({ data, shell }) {
  const { product: p, config } = data, wedding = p.kind === 'wedding_card', video = youtube(p.videoUrl);
  const budget = p.price != null ? withParams('/shop/' + p.category.slug, { min: Math.max(0, Math.floor(p.price * 0.8)), max: Math.ceil(p.price * 1.2 + 1) }) : '';
  useEffect(() => { seeProduct(p.id); trackAnalyticsEvent('product_view', { productId: p.id, categoryId: p.category.slug, categoryName: p.category.name }); }, [p.id, p.category.slug, p.category.name]);
  return (
    <Shell {...shell}>
      <article className="sk-store-closeup st-product">
        <Gallery product={p} whatsapp={config.whatsapp} />
        <div className="sk-store-closeup-info">
          <h1>{p.name}</h1>
          <p className={'sk-store-price' + (p.price == null ? ' is-ask' : '')}>{priceText(p)}{p.price != null && wedding && <span className="sk-muted"> before printing</span>}</p>
          {p.description && <p className="sk-store-desc">{p.description}</p>}
          <Estimator product={p} whatsapp={config.whatsapp} />
        </div>
      </article>
      <div className="st-facts">
        {(p.specs.length > 0 || p.customisation) && <section><h2>Details</h2><dl className="sk-store-specs">{p.specs.map((s) => <div key={s.key}><dt>{s.label}</dt><dd>{s.value}</dd></div>)}{p.customisation && <div><dt>You can change</dt><dd>{p.customisation}</dd></div>}</dl></section>}
        {p.inclusions.length > 0 && <section><h2>Included in the price</h2><List items={p.inclusions} /></section>}
        {p.exclusions.length > 0 && <section><h2>Not included</h2><List items={p.exclusions} /></section>}
        <section><h2>Printing and delivery</h2><List items={[
          ...(wedding ? ['We print only after you approve the proof.'] : []),
          p.attributes.productionDays ? `Usually ready in about ${p.attributes.productionDays} working days after you approve the proof.` : 'We confirm the ready date with your quotation, because it depends on quantity and finishing.',
          p.deliveryNote || 'Collect from the Gondia showroom, or ask us about delivery to your city.',
        ]} /></section>
        {p.faqs.length > 0 && <section><h2>Questions</h2>{p.faqs.map((f) => <details key={f.q} className="st-faq"><summary>{f.q}</summary><p>{f.a}</p></details>)}</section>}
      </div>
      {video && <section className="sk-store-related"><h2>Video</h2><iframe className="st-video" src={'https://www.youtube-nocookie.com/embed/' + video} title={`Video of ${p.name}`} loading="lazy" referrerPolicy="strict-origin-when-cross-origin" allow="fullscreen; picture-in-picture" /></section>}
      {p.designs?.length > 0 && <section className="sk-store-related" aria-label="Other designs"><h2>Other designs of {p.baseTitle}</h2><CardGrid cards={p.designs} whatsapp={config.whatsapp} /></section>}
      {p.similar.length > 0 && <section className="sk-store-related" aria-label="More like this"><h2>More like this</h2><CardGrid cards={p.similar} whatsapp={config.whatsapp} /></section>}
      {p.budget.length > 1 && <section className="sk-store-related" aria-label="Around the same price"><h2>Around the same price</h2><CardGrid cards={p.budget} whatsapp={config.whatsapp} /><p className="sk-store-note"><Link className="st-link" to={budget}>See all near this price</Link></p></section>}
      <RecentlyViewed except={p.id} whatsapp={config.whatsapp} />
    </Shell>
  );
}

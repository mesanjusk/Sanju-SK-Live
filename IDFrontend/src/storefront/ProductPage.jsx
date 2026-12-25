import Shell, { Crumbs, Faqs, Offline } from './Shell';
import Gallery from './client/Gallery';
import Estimator from './client/Estimator';
import CardGrid from './client/CardGrid';
import RecentlyViewed from './client/RecentlyViewed';
import ProductMemory from './client/ProductMemory';
import { Seen } from './client/Chrome';
import { priceText, withParams } from './lib.mjs';

const youtube = (url) => /(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{11})/.exec(url || '')?.[1];

export default function ProductPage({ data }) {
  if (!data) return <Shell current="/catalogue"><Offline what="This product" /></Shell>;
  const { product: p, config } = data, wedding = p.kind === 'wedding_card', video = youtube(p.videoUrl);
  const included = p.inclusions.length ? p.inclusions : [], not = p.exclusions;
  const budget = p.price != null ? withParams('/shop/' + p.category.slug, { min: Math.max(0, Math.floor(p.price * 0.8)), max: Math.ceil(p.price * 1.2 + 1) }) : '';
  return (
    <Shell config={config} current={'/shop/' + p.category.slug} bar={false}>
      <ProductMemory id={p.id} /><Seen event="product_view" productId={p.id} categoryId={p.category.slug} categoryName={p.category.name} />
      <div className="st-wrap">
        <Crumbs trail={[{ name: 'Home', url: '/' }, { name: p.category.name, url: '/shop/' + p.category.slug }, { name: p.name, url: p.url }]} />
        <article className="st-product">
          <Gallery product={p} whatsapp={config.whatsapp} />
          <div className="st-product-main">
            <h1>{p.name}</h1>
            <p className={'st-price' + (p.price == null ? ' is-ask' : '')}>{priceText(p)}{p.price != null && wedding && <small>before printing</small>}</p>
            {p.code && <p className="st-code">Card number <b>{p.code}</b></p>}
            {p.description && <p className="st-desc">{p.description}</p>}
            <Estimator product={p} whatsapp={config.whatsapp} />
          </div>
        </article>
        <div className="st-facts">
          {(p.specs.length > 0 || p.customisation) && <section aria-labelledby="st-specs"><h2 id="st-specs">Details</h2><dl className="st-specs">{p.specs.map((s) => <div key={s.key}><dt>{s.label}</dt><dd>{s.value}</dd></div>)}{p.customisation && <div><dt>You can change</dt><dd>{p.customisation}</dd></div>}</dl></section>}
          {(included.length > 0 || not.length > 0) && <section aria-labelledby="st-incl"><h2 id="st-incl">What the price covers</h2>{included.length > 0 && <><h3>Included</h3><ul className="st-list-plain">{included.map((x) => <li key={x}>{x}</li>)}</ul></>}{not.length > 0 && <><h3>Not included</h3><ul className="st-list-plain">{not.map((x) => <li key={x}>{x}</li>)}</ul></>}</section>}
          <section aria-labelledby="st-order"><h2 id="st-order">Printing and delivery</h2><ul className="st-list-plain">
            {wedding && <li>We print only after you approve the proof.</li>}
            <li>{p.attributes.productionDays ? `Usually ready in about ${p.attributes.productionDays} working days after you approve the proof.` : 'We confirm the ready date with your quotation, because it depends on quantity and finishing.'}</li>
            <li>{p.deliveryNote || 'Collect from the Gondia showroom, or ask us about delivery to your city.'}</li></ul></section>
        </div>
        {video && <section className="st-section" aria-labelledby="st-video"><h2 id="st-video">Video</h2><iframe className="st-video" src={'https://www.youtube-nocookie.com/embed/' + video} title={`Video of ${p.name}`} loading="lazy" referrerPolicy="strict-origin-when-cross-origin" allow="fullscreen; picture-in-picture" /></section>}
        <Faqs items={p.faqs} title="About this product" />
        {p.similar.length > 0 && <section className="st-section" aria-labelledby="st-similar"><h2 id="st-similar">Similar designs</h2><CardGrid cards={p.similar} whatsapp={config.whatsapp} plateTitle="" /></section>}
        {p.budget.length > 1 && <section className="st-section" aria-labelledby="st-budget"><h2 id="st-budget">Around the same price</h2><CardGrid cards={p.budget} whatsapp={config.whatsapp} plateTitle="" /><p><a className="st-more-link" href={budget}>See all near this price</a></p></section>}
        <RecentlyViewed except={p.id} whatsapp={config.whatsapp} />
      </div>
    </Shell>
  );
}

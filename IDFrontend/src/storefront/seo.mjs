// Titles and structured data. Only facts we hold: no ratings, no stock counts,
// and an offer only when a real price is on the page.
import { SHOP, money } from './lib.mjs';

const O = SHOP.origin;
const address = { '@type': 'PostalAddress', streetAddress: SHOP.street, addressLocality: 'Gondia', addressRegion: 'Maharashtra', postalCode: '441601', addressCountry: 'IN' };
const business = { '@id': O + '/#business' };

// No star rating here: Google does not accept a shop's own page as its source.
export function businessData() {
  return [
    { '@type': 'Organization', '@id': O + '/#organization', name: SHOP.name, alternateName: ['SANJU SK Digital', 'Mahi Creation'], url: O + '/', logo: O + '/images/sk-digital-final.svg', sameAs: [SHOP.instagram], contactPoint: { '@type': 'ContactPoint', telephone: SHOP.tel, contactType: 'customer service', areaServed: 'IN', availableLanguage: ['en', 'hi', 'mr'] } },
    { '@type': 'LocalBusiness', '@id': O + '/#business', name: SHOP.name, url: O + '/', telephone: SHOP.tel, image: O + '/images/og-preview.png', address, geo: { '@type': 'GeoCoordinates', latitude: 21.4582258, longitude: 80.189857 }, hasMap: SHOP.map,
      openingHoursSpecification: [{ '@type': 'OpeningHoursSpecification', dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], opens: '10:00', closes: '20:00' }], parentOrganization: { '@id': O + '/#organization' } },
    { '@type': 'WebSite', '@id': O + '/#website', url: O + '/', name: SHOP.name, publisher: { '@id': O + '/#organization' }, inLanguage: 'en-IN', potentialAction: { '@type': 'SearchAction', target: { '@type': 'EntryPoint', urlTemplate: O + '/catalogue?q={search_term_string}' }, 'query-input': 'required name=search_term_string' } },
  ];
}
export const breadcrumbs = (trail) => ({ '@type': 'BreadcrumbList', itemListElement: trail.map((t, i) => ({ '@type': 'ListItem', position: i + 1, name: t.name, item: O + t.url })) });
export const faqData = (faqs) => ({ '@type': 'FAQPage', mainEntity: faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) });
export const listData = (cards) => ({ '@type': 'ItemList', itemListElement: cards.map((c, i) => ({ '@type': 'ListItem', position: i + 1, url: O + c.url, name: c.name })) });
export function productData(p) {
  const perUnit = p.unit === 'card' || p.unit === 'piece';
  return {
    '@type': 'Product', '@id': O + p.url + '#product', name: p.name, url: O + p.url, sku: p.code || p.id, category: p.category.name,
    ...(p.images.length ? { image: p.images.map((i) => i.url) } : {}), ...(p.description ? { description: p.description } : {}),
    ...(p.specs.length ? { additionalProperty: p.specs.map((s) => ({ '@type': 'PropertyValue', name: s.label, value: s.value })) } : {}),
    ...(p.price != null ? { offers: { '@type': 'Offer', url: O + p.url, priceCurrency: 'INR', price: p.price.toFixed(2), availability: `https://schema.org/${p.availability === 'out_of_stock' ? 'OutOfStock' : 'MadeToOrder'}`, seller: business,
      ...(perUnit ? { eligibleQuantity: { '@type': 'QuantitativeValue', minValue: p.minQty, unitText: p.unit } } : {}) } } : {}),
  };
}
export const serviceData = (page) => ({ '@type': 'Service', '@id': `${O}/${page.slug}#service`, name: page.h1, description: page.description, serviceType: page.label, provider: business, areaServed: { '@type': 'City', name: 'Gondia' }, url: `${O}/${page.slug}` });
export const graph = (...parts) => ({ '@context': 'https://schema.org', '@graph': parts.flat().filter(Boolean) });
/** Safe inside a <script> tag: no text can close it. */
export const jsonLd = (data) => JSON.stringify(data).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, '');

const clip = (s, n) => (s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…');
export function meta({ title, description, path, canonical, image, index = true, native }) {
  const full = /SANJU SK/.test(title) ? title : `${title} | SANJU SK Digital`, img = image || O + '/images/og-preview.png';
  return {
    title: full, description: clip(description, 165), alternates: { canonical: O + (canonical || path) }, ...(index ? {} : { robots: { index: false, follow: true } }),
    openGraph: { title: native ? `${title} (${native})` : title, description: clip(description, 200), url: O + path, siteName: SHOP.name, locale: 'en_IN', type: 'website', images: [img] }, twitter: { card: 'summary_large_image' },
  };
}
export function productMeta(p) {
  const price = p.price != null ? `${p.unit === 'card' ? '' : 'From '}${money(p.price)} per ${p.unit}` : '', kind = p.kind === 'wedding_card' ? 'wedding card' : p.category.name.toLowerCase();
  const said = p.seo.description || p.description || [`${p.name}${price ? ` at ${price} before printing` : ''}.`, p.specs.length ? p.specs.slice(0, 3).map((s) => `${s.label}: ${s.value}`).join(', ') + '.' : '', `See the estimate for your quantity and ask for a quotation from SANJU SK Digital, Gondia.`].filter(Boolean).join(' ');
  return meta({ title: p.seo.title || `${p.name}${price && kind === 'wedding card' ? `, ${price}` : ''}`, description: said, path: p.url, canonical: p.pageUrl, image: p.images[0] ? p.images[0].url.replace('/image/upload/', '/image/upload/c_fill,g_auto,w_1200,h_630,q_auto,f_jpg/') : undefined, index: p.seo.indexable && (p.images.length > 0 || p.price != null) });
}

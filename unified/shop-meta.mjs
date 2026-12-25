// Titles and structured data for the newer shop pages (/shop/…, packages).
// The pages themselves are drawn by the existing app.
import { breadcrumbs, graph, listData, meta, productData, productMeta } from '@/shop/storefront/seo.mjs';
import { readShop } from './shop-api.mjs';

const hidden = { robots: { index: false, follow: true } };

/** { metadata, data } for a newer page, or null when the address is not one of them. */
export async function shopPageMeta(segments) {
  const [section, category, id, ...rest] = segments;
  if (section === 'wedding-packages' && segments.length === 1) {
    return { metadata: meta({ title: 'Wedding Card Packages', path: '/wedding-packages', description: 'Order wedding cards with a PDF invitation, welcome board, envelopes, tags and thank-you cards as one set. Choose what you need and ask for one price.' }) };
  }
  if (section !== 'shop' || !/^[a-z0-9-]{1,80}$/.test(category || '') || rest.length) return null;
  if (id) {
    const p = /^[a-zA-Z0-9-]{1,140}$/.test(id) ? (await readShop('/products/' + id.toLowerCase()))?.product : null;
    if (!p) return { metadata: hidden };
    return { metadata: productMeta(p), data: graph(breadcrumbs([{ name: 'Shop', url: '/catalogue' }, { name: p.category.name, url: '/shop/' + p.category.slug }, { name: p.name, url: p.url }]), productData(p)) };
  }
  const list = await readShop('/catalogue?category=' + category), c = list?.category;
  if (!c) return { metadata: hidden };
  const wedding = category === 'wedding-cards', range = list.priceRange;
  return {
    metadata: meta({
      title: wedding ? 'Wedding Cards with Prices' : `${c.name} in Gondia`, path: '/shop/' + category, index: list.total > 0,
      description: wedding ? `Browse ${list.total} wedding cards by price, style and language${range ? `, from ₹${range.min} for one card` : ''}. See the full estimate for your quantity and ask for a quotation on WhatsApp.` : `${c.name} from SANJU SK Digital, Gondia. See what we offer, get an estimate where prices are listed, and ask for a quotation on WhatsApp.`,
    }),
    data: graph(breadcrumbs([{ name: 'Shop', url: '/catalogue' }, { name: c.name, url: '/shop/' + category }]), listData(list.items)),
  };
}
/** Google Search Console code from Shop settings, for the home address. */
export const siteVerification = async () => { const code = (await readShop('/verification'))?.google; return code ? { verification: { google: code } } : {}; };

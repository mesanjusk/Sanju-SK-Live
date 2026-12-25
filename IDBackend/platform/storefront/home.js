// What the home page shows, section by section. A section with nothing real to
// show is left out, whatever the admin switch says.
import { catalogueQuery, cardOf, filterItems, parseQuery, sortItems } from './view.js';

const WEDDING = 'wedding-cards', ALL = '/shop/' + WEDDING;
/** Evenly spaced picks, so a short row shows the whole price range. */
const spread = (items, n) => (items.length > n ? Array.from({ length: n }, (_, k) => items[Math.floor((k * (items.length - 1)) / (n - 1))]) : items);
const facetLinks = (wedding, key) => {
  const counts = new Map();
  for (const i of wedding) for (const v of i.attributes[key] || []) { const row = counts.get(v.toLowerCase()) || { label: v, count: 0, image: null }; row.count += 1; row.image ||= i.images[0] || null; counts.set(v.toLowerCase(), row); }
  return [...counts].map(([value, r]) => ({ label: r.label, count: r.count, image: r.image && { url: r.image.url, alt: r.image.alt }, url: `${ALL}?${key}=${encodeURIComponent(value)}` })).sort((a, b) => b.count - a.count).slice(0, 12);
};

export function homeData({ view, settings }) {
  const wedding = view.listed.filter((i) => i.category.slug === WEDDING && i.kind === 'wedding_card');
  const shown = wedding.filter((i) => i.quality.prominent);
  const top = (items, n = 8) => items.slice(0, n).map(cardOf);
  const build = {
    budget: () => {
      const items = settings.budgets.map((b) => {
        const url = ALL + '?' + new URLSearchParams({ ...(b.min ? { min: b.min } : {}), ...(b.max ? { max: b.max } : {}), sort: 'price_low' });
        return { label: b.label, url, count: filterItems(view.listed, parseQuery({ category: WEDDING, min: b.min || '', max: b.max || '' })).length };
      }).filter((b) => b.count);
      return items.length > 1 && { items };
    },
    style: () => { const items = facetLinks(wedding, 'style'); return items.length > 1 && { items }; },
    tradition: () => { const items = facetLinks(wedding, 'tradition'); return items.length > 1 && { items }; },
    // Until staff pick cards, this row shows photographed cards from across the price range.
    featured: () => { const items = shown.filter((i) => i.featured); const row = items.length ? sortItems(items, 'recommended') : spread(sortItems(shown.filter((i) => i.price != null), 'price_low'), 8); return row.length >= (items.length ? 1 : 4) && { products: top(row), url: ALL }; },
    bestsellers: () => { const items = shown.filter((i) => i.orders > 0); return items.length >= 4 && { products: top(sortItems(items, 'best')), url: ALL + '?sort=best' }; },
    new: () => { const items = shown.filter((i) => i.addedAt); return items.length >= 3 && { products: top(sortItems(items, 'newest')), url: ALL + '?sort=newest' }; },
    premium: () => { const items = shown.filter((i) => i.attributes.laserCut || (i.attributes.tier || []).includes('Premium')); return items.length >= 3 && { products: top(sortItems(items, 'recommended')), url: '/laser-cut-wedding-cards' }; },
    // Cards are known by number in the trade, so this works before a single photo exists.
    samples: () => {
      if (!wedding.length) return false;
      const priced = wedding.filter((i) => i.price != null && !i.quality.hasPhoto).sort((a, b) => a.price - b.price);
      return { total: wedding.length, products: spread(priced, shown.length >= 8 ? 6 : 12).map(cardOf), url: ALL };
    },
    digital: () => ({}),
    packages: () => { const items = settings.packages.filter((p) => p.active); return items.length > 0 && { items, url: '/wedding-packages' }; },
    services: () => ({ categories: view.categories.filter((c) => c.slug !== WEDDING) }),
    how: () => settings.steps.length > 0 && { steps: settings.steps },
    reviews: () => settings.reviews.length > 0 && { items: settings.reviews },
    showroom: () => ({}),
    faq: () => settings.faqs.length > 0 && { items: settings.faqs },
  };
  return {
    hero: settings.hero, announcement: settings.announcement.text ? settings.announcement : null, weddingCount: wedding.length,
    sections: settings.sections.filter((s) => s.enabled).map((s) => { const data = build[s.key]?.(); return data ? { key: s.key, title: s.title, text: s.text, ...data } : null; }).filter(Boolean),
  };
}

/** Service pages with a product filter are only for search engines once enough products match. */
export const countMatching = (view, filter) => catalogueQuery(view, filter, { limit: 1 }).total;

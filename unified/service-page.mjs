// The newer service pages, in the frame of the existing ones: head styles,
// header, contact section and bottom buttons are taken from
// IDFrontend/public/wedding-card-printing-gondia/index.html when the app is built.
import { frame } from './service-frame.mjs';
import { breadcrumbs, businessData, faqData, graph, jsonLd, meta, serviceData } from '@/shop/storefront/seo.mjs';
import { waLink } from '@/shop/storefront/lib.mjs';
import { readShop } from './shop-api.mjs';

const esc = (x) => String(x ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const html = (body, status = 200, headers = {}) => new Response(body, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=60, stale-while-revalidate=600', ...headers } });

function document({ info, native = '', lang = 'mr', data, eyebrow, h1, lead, actions, body }) {
  const m = info, url = m.alternates.canonical;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="${m.robots ? 'noindex,follow' : 'index,follow,max-image-preview:large'}">
<title>${esc(m.title)}</title>
<meta name="description" content="${esc(m.description)}">
<link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="SANJU SK Digital – Mahi Creation"><meta property="og:title" content="${esc(m.openGraph.title)}"><meta property="og:description" content="${esc(m.openGraph.description)}"><meta property="og:url" content="${esc(url)}"><meta property="og:image" content="${esc(m.openGraph.images[0])}">
<meta name="theme-color" content="#FFFFFF">
<script type="application/ld+json">${jsonLd(data)}</script>
${frame.style}
</head>
<body>
${frame.header}
<main>
<p class="eyebrow">${esc(eyebrow)}</p>
<h1>${esc(h1)}${native ? ` <span lang="${esc(lang)}">${esc(native)}</span>` : ''}</h1>
<p class="lead">${esc(lead)}</p>
<div class="actions">${actions}</div>
${body}
${frame.contact}
</main>
${frame.footer}
</body></html>`;
}
const button = (href, label, alt) => `<a class="button${alt ? ' alt' : ''}" href="${esc(href)}"${/^https:/.test(href) ? ' rel="noopener noreferrer" target="_blank"' : ''}>${esc(label)}</a>`;
const card = (title, text) => `<article class="card">${title ? `<h3>${title}</h3>` : ''}<p>${esc(text)}</p></article>`;
const section = (s, i) => `<section aria-labelledby="part-${i}"><h2 id="part-${i}">${esc(s.h)}</h2>${s.steps ? `<ol>${s.steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>` : `<div class="grid">${(s.terms || s.items.map((x) => ['', x])).map(([w, x]) => card(w && `<span lang="mr">${esc(w)}</span>`, x)).join('')}</div>`}</section>`;
const busy = () => html(document({ info: meta({ title: 'SANJU SK Digital', description: '', path: '/', index: false }), data: graph(), eyebrow: 'SANJU SK Digital', h1: 'Please try again in a moment', lead: 'This page is taking longer than usual.', actions: button('/catalogue', 'Explore products', true), body: '' }), 503, { 'Retry-After': '30', 'Cache-Control': 'no-store' });

/** One page per entry in IDBackend/platform/storefront/servicePages.js. */
export const servicePage = (slug) => async () => {
  const d = await readShop('/pages/' + slug), p = d?.page;
  if (!p) return busy();
  const ask = waLink(d.config.whatsapp, `Hello SK Digital, I would like a quotation for ${p.label}.`), noun = p.group === 'wedding' ? 'cards' : 'products';
  return html(document({
    info: meta({ title: p.title, description: p.description, path: '/' + slug, index: d.indexable, native: p.titleNative }), native: p.titleNative, lang: p.lang,
    data: graph(businessData(), serviceData(p), breadcrumbs([{ name: 'Home', url: '/' }, { name: p.label, url: '/' + slug }]), faqData(p.faqs)),
    eyebrow: p.group === 'wedding' ? 'Wedding Invitations · Gondia' : 'Printing · Gondia', h1: p.h1,
    lead: p.lead + (d.priceRange ? ` Prices now run from ₹${d.priceRange.min} to ₹${d.priceRange.max} for one card, before printing.` : ''),
    actions: button(ask, 'Enquire on WhatsApp') + (p.filter && d.total > 0 ? button(d.browseUrl, d.exact ? `See ${d.total} ${d.total === 1 ? noun.slice(0, -1) : noun}` : 'See all wedding cards', true) : button('/catalogue', 'Explore products', true)),
    body: p.sections.map(section).join('\n')
      + `\n<section aria-labelledby="faq-heading"><h2 id="faq-heading">Common questions</h2>${p.faqs.map((f) => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}</section>`
      + `\n<section aria-labelledby="more-heading"><h2 id="more-heading">Explore more services</h2><p>${p.related.map((r) => `<a href="${esc(r.url)}">${esc(r.label)}</a>`).join(' · ')}</p></section>`,
  }));
};

/** A town page written by staff in Shop settings. */
export async function areaPage(slug) {
  const all = await readShop('/locations');
  if (!all) return busy();
  const area = all.locations.find((l) => l.slug === slug);
  if (!area) return new Response(null, { status: 307, headers: { Location: '/catalogue' } });
  const h1 = `Wedding cards and printing for ${area.name}`;
  return html(document({
    info: meta({ title: `Wedding Cards and Printing for ${area.name}`, description: area.text, path: '/areas/' + area.slug }), data: graph(businessData(), breadcrumbs([{ name: 'Home', url: '/' }, { name: area.name, url: '/areas/' + area.slug }])),
    eyebrow: `Wedding Invitations · ${area.name}`, h1, lead: '', actions: button(waLink('', `Hello SK Digital, I am in ${area.name} and would like a quotation.`), 'Enquire on WhatsApp') + button('/shop/wedding-cards', 'See wedding cards', true),
    body: `<section>${area.text.split(/\n+/).map((t) => `<p>${esc(t)}</p>`).join('')}${area.delivery ? `<p><strong>Delivery:</strong> ${esc(area.delivery)}</p>` : ''}</section>`,
  }));
}

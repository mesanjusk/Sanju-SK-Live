import { storefrontOrigin } from './runtime-mode.mjs';

const emptyLists = new Set([
  '/api/banners', '/api/categories', '/api/subcategories', '/api/videos',
]);
const emptyResults = new Set(['/api/confi/GetConfiList', '/api/religions/GetReligionList']);
const sitemapPages = ['/', '/calendar', '/invitations'];

export function emptyStore(req, res) {
  const url = new URL(req.url, storefrontOrigin);
  const path = url.pathname;
  let status = 200;
  let type = 'application/json; charset=utf-8';
  let body;

  if (path === '/api/ping') {
    body = { ok: true };
  } else if (path === '/api/listings') {
    body = url.searchParams.get('paged') === '1'
      ? { items: [], page: 1, total: 0, hasMore: false, nextPage: null }
      : [];
  } else if (emptyLists.has(path)) {
    body = [];
  } else if (emptyResults.has(path)) {
    body = { success: true, result: [] };
  } else if (path.startsWith('/api/storefront')) {
    // Not "missing": the shop pages show how to reach us until the database is back.
    status = 503;
    body = { message: 'The shop is not available right now. Please try again shortly.' };
  } else if (['/sitemap.xml', '/sitemap-products.xml', '/sitemap-images.xml'].includes(path)) {
    type = 'application/xml; charset=utf-8';
    const pages = path === '/sitemap.xml' ? sitemapPages : [];
    const entries = pages.map(page => '<url><loc>' + storefrontOrigin + page + '</loc></url>').join('');
    body = '<?xml version="1.0" encoding="UTF-8"?>' +
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + entries + '</urlset>';
  } else {
    status = 404;
    body = { error: 'Not found' };
  }

  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(req.method === 'HEAD' ? undefined : typeof body === 'string' ? body : JSON.stringify(body));
}

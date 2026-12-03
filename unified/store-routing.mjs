const storePrefix = '/_sk-store';
const sharedStorePaths = new Set([
  '/sitemap.xml', '/sitemap-products.xml', '/feeds/google-merchant.xml', '/api/orders/webhook', '/api/webhook',
]);

export function storeRequestTarget(url) {
  const [pathname] = url.split('?', 1);
  if (sharedStorePaths.has(pathname)) return url;
  if (pathname.startsWith(storePrefix + '/api/')) return url.slice(storePrefix.length);
  if (pathname.startsWith('/uploads/')) return url;
  return null;
}

export function opensOnlineCheckout(url, method) {
  if (method !== 'POST') return false;
  const [pathname] = url.toLowerCase().split('?', 1);
  const route = pathname.replace(/\/+$/, '');
  return route === '/api/orders/checkout' || route === '/api/stripe/checkout';
}

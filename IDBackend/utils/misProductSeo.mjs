const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const misProductPath = product => typeof product?.productUuid === 'string' && uuid.test(product.productUuid)
  ? '/catalogue/' + product.productUuid : null;

export function misSitemapPaths(products) {
  return [...new Set(products.filter(p => !p.unlisted && p.details?.searchIndexable !== false)
    .map(misProductPath).filter(Boolean))].sort();
}

export function misProductMetadata(product, origin, storeName) {
  const path = misProductPath(product);
  if (!path || !product.title) return { robots: { index: false, follow: false } };
  const title = product.details?.seoTitle || product.title;
  const description = (product.details?.seoDescription || product.details?.description || product.website?.description || '').slice(0, 160);
  const canonical = origin + path;
  return {
    title: title + ' | ' + storeName,
    description,
    ...(product.details?.searchIndexable === false ? { robots: { index: false, follow: true } } : {}),
    alternates: { canonical },
    openGraph: { title, description, url: canonical, images: !product.imagePlaceholder && product.images?.[0] ? [new URL(product.images[0], origin).href] : [] },
  };
}

export async function readMisProduct(id, { env = process.env, request = fetch } = {}) {
  const port = Number(env.SK_EMBEDDED_PORT);
  if (env.MIS_CATALOGUE_ENABLED !== '1' || !Number.isInteger(port) || port < 1 || port > 65535) return undefined;
  if (typeof id !== 'string' || !/^[a-z0-9-]{1,120}$/.test(id)) return null;
  try {
    const res = await request('http://127.0.0.1:' + port + '/_sk-store/api/mis-catalogue/seo-product/' + encodeURIComponent(id),
      { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(12000) });
    if (res.status === 404) return null;
    if (!res.ok) return undefined;
    const { result } = await res.json();
    return misProductPath(result) && result.title ? result : undefined;
  } catch {
    return undefined;
  }
}

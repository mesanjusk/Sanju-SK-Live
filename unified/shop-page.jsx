import { cache } from 'react';
import { notFound } from 'next/navigation';
import { publicListing, snapshotDb } from '@/lib/sk-snapshot.mjs';
import { privatePaths, storefrontOrigin } from '../../sk-runtime-mode.mjs';
import { isSpaRoute, spaMeta } from '../spa-routes.mjs';
import StorefrontClient from '../storefront-client';
import Splash from '@/shop/splash/Splash';

export const dynamic = 'force-dynamic';
const storeName = 'SANJU SK Digital – Mahi Creation';
const preview = process.env.NEXT_PUBLIC_SK_PREVIEW === '1';
const listingFor = cache(async id => {
  if (process.env.NEXT_PUBLIC_SK_FRESH_START === '1' && !process.env.MONGODB_URI) return null;
  return snapshotDb().then(db => publicListing(db, id)).catch(() => undefined);
});

export async function generateMetadata({ params }) {
  const segments = (await params).path ?? [];
  const pathname = '/' + segments.map(encodeURIComponent).join('/');
  const privateRoute = privatePaths.some(path => pathname.toLowerCase().startsWith(path.toLowerCase()));
  if (preview || privateRoute) return { robots: { index: false, follow: false } };
  if (!isSpaRoute(pathname)) return { title: 'Page not found | SANJU SK Digital', robots: { index: false, follow: true } };
  if (segments[0] === 'products' && segments.length === 2) {
    const product = await listingFor(segments[1]);
    if (!product) return { robots: { index: false, follow: false } };
    const title = product.seoTitle || product.title;
    const description = (product.seoDescription || product.description || '').slice(0, 160);
    const canonical = storefrontOrigin + '/products/' + encodeURIComponent(product.slug || segments[1]);
    return {
      title: title + ' | ' + storeName,
      description,
      ...(product.searchIndexable===false?{robots:{index:false,follow:true}}:{}),
      alternates: { canonical },
      openGraph: { title, description, url: canonical, images: product.image ? [product.image] : [] },
    };
  }
  const meta = spaMeta(pathname);
  return {
    ...(meta ? { title: meta.title + ' | SANJU SK Digital', description: meta.description } : { title: storeName }),
    // Addresses without a description of their own are working screens, not pages to find in search.
    ...(!meta || meta.noIndex ? { robots: { index: false, follow: true } } : {}),
    alternates: { canonical: storefrontOrigin + pathname },
  };
}

export default async function Page({ params }) {
  const segments = (await params).path ?? [], [section, id, ...rest] = segments;
  if (!isSpaRoute('/' + segments.map(encodeURIComponent).join('/'))) notFound();
  const product = !preview && section === 'products' && id && !rest.length ? await listingFor(id) : undefined;
  if (product === null) notFound();
  return (
    <>
      <Splash />
      {product && <noscript><main><h1>{product.title}</h1><p>{product.description}</p></main></noscript>}
      <StorefrontClient />
    </>
  );
}

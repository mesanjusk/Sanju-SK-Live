import { cache } from 'react';
import { notFound } from 'next/navigation';
import { readMisProduct, misProductMetadata } from '@/lib/sk-mis-product-seo.mjs';
import { publicListing, snapshotDb } from '@/lib/sk-snapshot.mjs';
import { privatePaths, storefrontOrigin } from '../../sk-runtime-mode.mjs';
import StorefrontClient from '../storefront-client';
import Splash from '@/shop/splash/Splash.jsx';
import { jsonLd } from '@/shop/storefront/seo.mjs';
import { shopPageMeta, siteVerification } from '../shop-meta.mjs';

export const dynamic = 'force-dynamic';
const storeName = 'SANJU SK Digital – Mahi Creation';
const preview = process.env.NEXT_PUBLIC_SK_PREVIEW === '1';
const listingFor = cache(async id => {
  if (process.env.NEXT_PUBLIC_SK_FRESH_START === '1' && !process.env.MONGODB_URI) return null;
  return snapshotDb().then(db => publicListing(db, id)).catch(() => undefined);
});

const misProductFor = cache(readMisProduct);
const newerPage = cache((path) => (preview ? null : shopPageMeta(path.split('/'))));

export async function generateMetadata({ params }) {
  const segments = (await params).path ?? [];
  const pathname = '/' + segments.map(encodeURIComponent).join('/');
  const privateRoute = privatePaths.some(path => pathname.toLowerCase().startsWith(path.toLowerCase()));
  if (preview || privateRoute) return { robots: { index: false, follow: false } };
  const newer = await newerPage(segments.join('/'));
  if (newer) return newer.metadata;
  if (segments[0] === 'catalogue' && segments.length === 2) {
    return misProductMetadata(await misProductFor(segments[1]), storefrontOrigin, storeName);
  }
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
  return { alternates: { canonical: storefrontOrigin + pathname }, ...(segments.length ? {} : await siteVerification()) };
}

export default async function Page({ params }) {
  const path = (await params).path ?? [], [section, id, ...rest] = path;
  const newer = await newerPage(path.join('/'));
  const misProduct = !preview && section === 'catalogue' && id && !rest.length ? await misProductFor(id) : undefined;
  const product = !preview && section === 'products' && id && !rest.length ? await listingFor(id) : undefined;
  if (product === null || misProduct === null) notFound();
  return (
    <>
      <Splash />
      {product && <noscript><main><h1>{product.title}</h1><p>{product.description}</p></main></noscript>}
      {misProduct && <noscript><main><h1>{misProduct.title}</h1><p>{misProduct.details?.description}</p></main></noscript>}
      {newer?.data && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(newer.data) }} />}
      <StorefrontClient />
    </>
  );
}

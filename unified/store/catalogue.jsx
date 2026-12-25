import { permanentRedirect } from 'next/navigation';
import CataloguePage from '@/shop/storefront/CataloguePage';
import { breadcrumbs, graph, listData, meta } from '@/shop/storefront/seo.mjs';
import { queryString, read } from '../_store/data.mjs';
import JsonLd from '../_store/JsonLd';

export const dynamic = 'force-dynamic';
export async function generateMetadata({ searchParams }) {
  const params = await searchParams, page = Number(params.page) || 1;
  // Search and filter results are for people. Plain pages are for search engines too.
  const plain = Object.keys(params).every((k) => k === 'page');
  return meta({ title: 'All Printing Products and Wedding Cards' + (page > 1 ? `, Page ${page}` : ''), path: '/catalogue' + (plain && page > 1 ? `?page=${page}` : ''), index: plain, description: 'Wedding cards, visiting cards, banners, signs, trophies and other printing from SANJU SK Digital, Gondia, with prices and an estimate for your quantity.' });
}
export default async function Page({ searchParams }) {
  const params = await searchParams;
  // /catalogue?category=… is the old address of a category page.
  if (typeof params.category === 'string' && /^[a-z0-9-]{1,80}$/.test(params.category)) {
    const { category, ...rest } = params, known = await read('/catalogue' + queryString({ category }));
    if (known?.category) permanentRedirect(`/shop/${known.category.slug}${queryString(rest)}`);
  }
  const data = await read('/catalogue' + queryString(params));
  return <>{data && <JsonLd data={graph(breadcrumbs([{ name: 'Home', url: '/' }, { name: 'Shop', url: '/catalogue' }]), listData(data.items))} />}<CataloguePage data={data} /></>;
}

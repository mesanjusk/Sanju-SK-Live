import { notFound } from 'next/navigation';
import CataloguePage from '@/shop/storefront/CataloguePage';
import { breadcrumbs, graph, listData, meta } from '@/shop/storefront/seo.mjs';
import { queryString, read } from '../../_store/data.mjs';
import JsonLd from '../../_store/JsonLd';

export const dynamic = 'force-dynamic';
const load = async ({ params, searchParams }) => { const { category } = await params, query = await searchParams; return { category, query, data: /^[a-z0-9-]{1,80}$/.test(category) ? await read('/catalogue' + queryString(query, { category })) : { status: 404 } }; };
export async function generateMetadata(props) {
  const { category, query, data } = await load(props), page = Number(query.page) || 1, plain = Object.keys(query).every((k) => k === 'page');
  if (!data) return { robots: { index: false, follow: true } };
  const c = data.category, wedding = category === 'wedding-cards', range = data.priceRange;
  return meta({
    title: (wedding ? 'Wedding Cards with Prices' : `${c?.name || 'Products'} in Gondia`) + (page > 1 ? `, Page ${page}` : ''), path: '/shop/' + category + (plain && page > 1 ? `?page=${page}` : ''), index: plain && data.total > 0,
    description: wedding ? `Browse ${data.total} wedding cards by price, style and language${range ? `, from ₹${range.min} for one card` : ''}. See the full estimate for your quantity and ask for a quotation on WhatsApp.` : `${c?.name || 'Printing'} from SANJU SK Digital, Gondia. See what we offer, get an estimate where prices are listed, and ask for a quotation on WhatsApp.`,
  });
}
export default async function Page(props) {
  const { category, data } = await load(props);
  if (data && !data.category) notFound();
  return <>{data && <JsonLd data={graph(breadcrumbs([{ name: 'Home', url: '/' }, { name: 'Shop', url: '/catalogue' }, { name: data.category.name, url: '/shop/' + category }]), listData(data.items))} />}<CataloguePage data={data} category={data?.category} /></>;
}

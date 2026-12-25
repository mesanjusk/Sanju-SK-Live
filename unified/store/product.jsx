import { notFound, permanentRedirect } from 'next/navigation';
import ProductPage from '@/shop/storefront/ProductPage';
import { breadcrumbs, faqData, graph, productData, productMeta } from '@/shop/storefront/seo.mjs';
import { read } from '../../_store/data.mjs';
import JsonLd from '../../_store/JsonLd';

export const dynamic = 'force-dynamic';
const load = async (params) => { const { id } = await params; return /^[a-zA-Z0-9-]{1,140}$/.test(id) ? read('/products/' + id.toLowerCase()) : { status: 404 }; };
export async function generateMetadata({ params }) {
  const data = await load(params);
  return data?.product ? productMeta(data.product) : { robots: { index: false, follow: true } };
}
export default async function Page({ params }) {
  const data = await load(params);
  if (data?.status) notFound();
  if (data?.redirect) permanentRedirect(data.redirect);
  const p = data?.product;
  return <>{p && <JsonLd data={graph(breadcrumbs([{ name: 'Home', url: '/' }, { name: p.category.name, url: '/shop/' + p.category.slug }, { name: p.name, url: p.url }]), productData(p), p.faqs.length > 0 && faqData(p.faqs))} />}<ProductPage data={data} /></>;
}

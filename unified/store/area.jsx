import { notFound } from 'next/navigation';
import { AreaPage } from '@/shop/storefront/ServicePage';
import { breadcrumbs, businessData, graph, meta } from '@/shop/storefront/seo.mjs';
import { read } from '../../_store/data.mjs';
import JsonLd from '../../_store/JsonLd';

export const dynamic = 'force-dynamic';
const load = async (params) => { const { slug } = await params, all = await read('/locations'); return all && { area: all.locations.find((l) => l.slug === slug), config: all.config }; };
export async function generateMetadata({ params }) { const d = await load(params); return d?.area ? meta({ title: `Wedding Cards and Printing for ${d.area.name}`, description: d.area.text, path: '/areas/' + d.area.slug }) : { robots: { index: false, follow: true } }; }
export default async function Page({ params }) {
  const d = await load(params);
  if (!d?.area) notFound();
  return <><JsonLd data={graph(businessData(), breadcrumbs([{ name: 'Home', url: '/' }, { name: d.area.name, url: '/areas/' + d.area.slug }]))} /><AreaPage area={d.area} config={d.config || {}} /></>;
}

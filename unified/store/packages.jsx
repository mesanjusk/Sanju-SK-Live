import PackagesPage from '@/shop/storefront/PackagesPage';
import { breadcrumbs, graph, meta } from '@/shop/storefront/seo.mjs';
import { read } from '../_store/data.mjs';
import JsonLd from '../_store/JsonLd';
export const dynamic = 'force-dynamic';
export const metadata = meta({ title: 'Wedding Card Packages', path: '/wedding-packages', description: 'Order wedding cards with a PDF invitation, welcome board, envelopes, tags and thank-you cards as one set. Choose what you need and ask for one price.' });
export default async function Page() { return <><JsonLd data={graph(breadcrumbs([{ name: 'Home', url: '/' }, { name: 'Wedding packages', url: '/wedding-packages' }]))} /><PackagesPage data={await read('/packages')} /></>; }

import { ContactPage } from '@/shop/storefront/InfoPages';
import { businessData, graph, meta } from '@/shop/storefront/seo.mjs';
import { read } from '../_store/data.mjs';
import JsonLd from '../_store/JsonLd';
export const dynamic = 'force-dynamic';
export const metadata = meta({ title: 'Contact and Showroom in Gondia', path: '/contact', description: 'Visit SANJU SK Digital in Krishnapura Ward, Gondia, or ask for a printing quotation on WhatsApp or by phone. Open Monday to Saturday, 10 am to 8 pm.' });
export default async function Page() { return <><JsonLd data={graph(businessData())} /><ContactPage config={(await read('/config')) || {}} /></>; }

import { OrderInfoPage } from '@/shop/storefront/InfoPages';
import { meta } from '@/shop/storefront/seo.mjs';
import { read } from '../_store/data.mjs';
export const dynamic = 'force-dynamic';
export const metadata = meta({ title: 'Ordering, Delivery and Privacy', path: '/order-information', description: 'How quotations, proof approval, delivery, changes and refunds work at SANJU SK Digital, and how we use your details.' });
export default async function Page() { return <OrderInfoPage config={(await read('/config')) || {}} />; }

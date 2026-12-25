import Shell from '@/shop/storefront/Shell';
import Cart from '@/shop/storefront/client/Cart';
import { read } from '../_store/data.mjs';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Your cart | SANJU SK Digital', robots: { index: false, follow: false } };
export default async function Page() {
  const config = (await read('/config')) || {};
  return <Shell config={config} current="/cart"><div className="st-wrap" style={{ paddingTop: '1.5rem' }}><div className="st-list-head"><h1>Your cart</h1></div><Cart whatsapp={config.whatsapp} /></div></Shell>;
}

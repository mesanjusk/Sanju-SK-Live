import Shell from '@/shop/storefront/Shell';
import Shortlist from '@/shop/storefront/client/Shortlist';
import { read } from '../_store/data.mjs';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Your shortlist', robots: { index: false, follow: false } };
export default async function Page() {
  const config = (await read('/config')) || {};
  return <Shell config={config} current="/shortlist"><div className="st-wrap" style={{ paddingTop: '1.5rem' }}><div className="st-list-head"><h1>Your shortlist</h1><p>Keep the cards you like, compare them and choose with your family.</p></div><Shortlist whatsapp={config.whatsapp} /></div></Shell>;
}

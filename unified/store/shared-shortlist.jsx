import Shell from '@/shop/storefront/Shell';
import SharedShortlist from '@/shop/storefront/client/SharedShortlist';
import { read } from '../_store/data.mjs';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'SANJU SK Digital', robots: { index: false, follow: false } };
export default async function Page() {
  const config = (await read('/config')) || {};
  return <Shell config={config} current="/shared-shortlist"><div className="st-wrap" style={{ paddingTop: '1.5rem' }}><SharedShortlist whatsapp={config.whatsapp} /></div></Shell>;
}

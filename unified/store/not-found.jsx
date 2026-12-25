import Shell from '@/shop/storefront/Shell';
import { read } from './_store/data.mjs';
export const metadata = { title: 'Page not found | SANJU SK Digital', robots: { index: false, follow: true } };
export default async function NotFound() {
  const config = (await read('/config')) || {};
  return <Shell config={config}><div className="st-wrap st-empty"><h1>This page is not here</h1><p>The card or page may have been removed, or the address may be wrong. Search by card number above, or start from the wedding cards.</p><p className="st-actions"><a className="st-btn" href="/shop/wedding-cards">See wedding cards</a><a className="st-btn is-line" href="/">Go to the home page</a></p></div></Shell>;
}

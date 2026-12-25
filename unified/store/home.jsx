import HomePage from '@/shop/storefront/HomePage';
import { businessData, faqData, graph, listData, meta } from '@/shop/storefront/seo.mjs';
import { nativeDesigns, read } from './_store/data.mjs';
import JsonLd from './_store/JsonLd';

export const dynamic = 'force-dynamic';
export const metadata = meta({ title: 'Wedding Cards and Printing in Gondia | SANJU SK Digital', path: '/', description: 'Wedding cards with prices, wording in Hindi, Marathi and English, and a proof before we print. Digital invitations, flex, sign boards and more in Gondia.' });
export default async function Page() {
  const [data, native] = await Promise.all([read('/home'), nativeDesigns()]);
  const faq = data?.sections?.find((s) => s.key === 'faq')?.items, featured = data?.sections?.find((s) => s.products)?.products;
  return <><JsonLd data={graph(businessData(), faq && faqData(faq), featured?.length > 2 && listData(featured))} /><HomePage data={data} native={native} /></>;
}

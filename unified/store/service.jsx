import { notFound } from 'next/navigation';
import ServicePage from '@/shop/storefront/ServicePage';
import { breadcrumbs, businessData, faqData, graph, listData, meta, serviceData } from '@/shop/storefront/seo.mjs';
import { nativeDesigns, read } from './data.mjs';
import JsonLd from './JsonLd';

/** One page per service in IDBackend/platform/storefront/servicePages.js. */
export function servicePage(slug) {
  return {
    async generateMetadata() {
      const data = await read('/pages/' + slug);
      return data?.page ? meta({ title: data.page.title, description: data.page.description, path: '/' + slug, index: data.indexable, native: data.page.titleNative }) : { robots: { index: false, follow: true } };
    },
    async default() {
      const [data, native] = await Promise.all([read('/pages/' + slug), nativeDesigns()]);
      if (data?.status) notFound();
      const p = data?.page;
      return <>{p && <JsonLd data={graph(businessData(), serviceData(p), breadcrumbs([{ name: 'Home', url: '/' }, { name: p.label, url: '/' + slug }]), faqData(p.faqs), data.exact && data.products.length > 2 && listData(data.products))} />}<ServicePage data={data} native={native} /></>;
    },
  };
}

import { jsonLd } from '@/shop/storefront/seo.mjs';
export default function JsonLd({ data }) { return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(data) }} />; }

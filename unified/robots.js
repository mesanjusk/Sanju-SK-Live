import { privatePaths, storefrontOrigin } from './sk-runtime-mode.mjs';

export default function robots() {
  if (process.env.NEXT_PUBLIC_SK_PREVIEW === '1') {
    return { rules: { userAgent: '*', disallow: '/' } };
  }

  return {
    rules: { userAgent: '*', allow: '/', disallow: privatePaths },
    sitemap: [storefrontOrigin + '/sitemap.xml', storefrontOrigin + '/sitemap-products.xml', storefrontOrigin + '/sitemap-images.xml'],
  };
}

import './storefront.css';

export const viewport = { width: 'device-width', initialScale: 1, themeColor: '#5e1224' };
export async function generateMetadata() {
  const { read, preview } = await import('./_store/data.mjs');
  const code = (await read('/verification'))?.google;
  return { metadataBase: new URL('https://www.sanjusk.in'), title: 'SANJU SK Digital, Gondia', icons: { icon: '/images/sk-digital-final.svg' }, ...(preview ? { robots: { index: false, follow: false } } : {}), ...(code ? { verification: { google: code } } : {}) };
}
export default function Layout({ children }) {
  return (
    <html lang="en-IN">
      <head>
        <link rel="preload" href="/fonts/tiro-devanagari-marathi-latin-400-normal.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="preload" href="/fonts/mukta-latin-400-normal.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://res.cloudinary.com" />
      </head>
      <body>{children}</body>
    </html>
  );
}

import ComparePage from '@/shop/storefront/ComparePage';
import { read } from '../_store/data.mjs';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Compare cards | SANJU SK Digital', robots: { index: false, follow: true } };
export default async function Page({ searchParams }) {
  const ids = String((await searchParams).ids || '').split(',').filter((x) => /^[0-9a-f-]{36}$/.test(x)).slice(0, 4);
  const [cards, config] = await Promise.all([ids.length ? read('/cards?specs=1&ids=' + ids.join(',')) : null, read('/config')]);
  return <ComparePage cards={cards?.cards || []} config={config || {}} />;
}

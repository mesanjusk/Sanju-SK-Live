import { notFound } from 'next/navigation';
import { publicCalendars, snapshotDb } from '@/lib/sk-snapshot.mjs';
import { storefrontOrigin } from '../../sk-runtime-mode.mjs';
import CalendarCatalogueProduct from './preview-editor';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ searchParams }) {
  const { type, format } = await searchParams;
  const validFormat = ['table', 'wall'].includes(type) && ['3', '6'].includes(format);
  const canonical = storefrontOrigin + '/calendar' + (validFormat ? '?type=' + type + '&format=' + format : '');
  return {
    title: validFormat ? (type === 'wall' ? 'Wall' : 'Table') + ' calendars' : 'Personalised calendars',
    alternates: { canonical },
    robots: { index: process.env.NEXT_PUBLIC_SK_STORE_EMBEDDED === '1', follow: true },
  };
}

export default async function CalendarPage({ searchParams }) {
  const { type, format } = await searchParams;
  const selectedType = type ?? 'table';
  const selectedFormat = format ?? '6';
  if (!['table', 'wall'].includes(selectedType) || !['3', '6'].includes(selectedFormat)) notFound();

  const catalogue = await snapshotDb().then(publicCalendars).catch(() => null);
  const selection = catalogue?.find(row => row.type === selectedType && row.format === selectedFormat);
  if (catalogue && (!catalogue.length || (!selection && (type || format)))) notFound();
  const product = selection ?? catalogue?.[0] ?? { type: selectedType, format: selectedFormat, packages: [] };
  return <CalendarCatalogueProduct
    key={product.type + product.format}
    product={product}
    formats={catalogue ?? []}
    isEmbedded={process.env.NEXT_PUBLIC_SK_STORE_EMBEDDED === '1'}
    unavailable={!catalogue}
  />;
}

import { notFound } from 'next/navigation';
import { publicCalendars, snapshotDb } from '@/lib/sk-snapshot.mjs';
import { storefrontOrigin } from '../../sk-runtime-mode.mjs';
import PublicCalendarEditor from './public-editor';
import { year } from '@/app/(calendar)/lib/server.mjs';
import CalendarCatalogueProduct from './preview-editor';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ searchParams }) {
  const { type, format, edit } = await searchParams;
  const validFormat = ['table', 'wall'].includes(type) && ['3', '6'].includes(format);
  const canonical = storefrontOrigin + '/calendar' + (validFormat ? '?type=' + type + '&format=' + format : '');
  return {
    title: validFormat ? (type === 'wall' ? 'Wall' : 'Table') + ' calendars' : 'Personalised calendars',
    alternates: { canonical },
    robots: { index: edit !== '1' && process.env.NEXT_PUBLIC_SK_STORE_EMBEDDED === '1', follow: true },
  };
}

export default async function CalendarPage({ searchParams }) {
  const { type, format, edit } = await searchParams;
  const selectedType = type ?? 'table';
  const selectedFormat = format ?? '6';
  if (!['table', 'wall'].includes(selectedType) || !['3', '6'].includes(selectedFormat)) notFound();

  const fresh = process.env.NEXT_PUBLIC_SK_FRESH_START === '1';
  const catalogue = fresh && !process.env.SK_FRESH_DATABASE_URI
    ? []
    : await snapshotDb().then(publicCalendars).catch(() => null);
  if (fresh && catalogue?.length === 0) {
    return <main className="shell"><a href="/">← SK Digital catalogue</a>
      <h1>Personalised calendars</h1><p>Calendar designs will appear here when published.</p>
    </main>;
  }
  const selection = catalogue?.find(row => row.type === selectedType && row.format === selectedFormat);
  if (catalogue && (!catalogue.length || (!selection && (type || format)))) notFound();
  const product = selection ?? catalogue?.[0] ?? { type: selectedType, format: selectedFormat, packages: [] };
  if (edit === '1' && catalogue) return <PublicCalendarEditor product={product} year={year()} />;
  return <CalendarCatalogueProduct
    key={product.type + product.format}
    product={product}
    formats={catalogue ?? []}
    unavailable={!catalogue}
  />;
}

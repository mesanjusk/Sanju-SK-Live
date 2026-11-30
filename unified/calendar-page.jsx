import { notFound } from 'next/navigation';
import { publicCatalogue, snapshotDb } from '@/lib/sk-snapshot.mjs';
import CalendarPreviewEditor from './preview-editor';

export const dynamic = 'force-dynamic';

export default async function CalendarPage({ searchParams }) {
  const { type, format } = await searchParams;
  const selectedType = type ?? 'table';
  const selectedFormat = format ?? '6';
  if (!['table', 'wall'].includes(selectedType) || !['3', '6'].includes(selectedFormat)) notFound();

  const catalogue = await snapshotDb().then(publicCatalogue).catch(() => null);
  const selection = catalogue?.calendars.find(row => row.type === selectedType && row.format === selectedFormat);
  if (catalogue && (!catalogue.calendars.length || (!selection && (type || format)))) notFound();
  const product = selection ?? catalogue?.calendars[0] ?? { type: selectedType, format: selectedFormat, packages: [] };
  return <CalendarPreviewEditor product={product} formats={catalogue?.calendars} />;
}

import { NextResponse } from 'next/server';
import { snapshotDb, publicCatalogue } from '@/lib/sk-snapshot.mjs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  const headers = { 'Cache-Control': 'no-store' };
  if (process.env.NEXT_PUBLIC_SK_FRESH_START === '1' && !process.env.SK_FRESH_DATABASE_URI) {
    return NextResponse.json({ themes: [], calendars: [] }, { headers });
  }
  try {
    return NextResponse.json(await publicCatalogue(await snapshotDb()), { headers });
  } catch {
    return NextResponse.json({ error: 'Catalogue snapshot unavailable' }, { status: 503, headers });
  }
}

import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { canReviewDefaultArtwork, readDefaultArtworkReview } from '../../lib/default-artwork-review.mjs';
import { database } from '../../lib/server.mjs';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Calendar artwork review', robots: { index: false, follow: false } };

const statuses = { approved: 'Approved', unapproved: 'Awaiting approval', missing: 'Missing' };

export default async function CalendarArtworkReview() {
  const token = (await cookies()).get('sk_calendar_artwork_review')?.value;
  if (!await canReviewDefaultArtwork({ mode: process.env.SK_STORE_RUNTIME, port: process.env.SK_EMBEDDED_PORT, token })) {
    notFound();
  }

  let designs;
  try {
    designs = await readDefaultArtworkReview((await database()).collection('calendar_artwork'));
  } catch {
    return <main className="shell"><h1>Calendar artwork review</h1>
      <p role="alert">Artwork readiness is unavailable. Retry from the main workspace.</p>
    </main>;
  }

  return <main className="shell admin-page">
    <header className="apphead"><div><h1>Calendar artwork review</h1>
      <p className="hint">Default artwork only. This review cannot open or change customer designs, orders or centre settings.</p>
    </div></header>
    {designs.map(design => <section className="panel" key={design.type + design.format}>
      <h2>{design.type === 'table' ? 'Table' : 'Wall'} Calendar · {design.label}</h2>
      <p>{design.slots.filter(slot => slot.status === 'approved').length} / {design.slots.length} slots have approved artwork</p>
      <div className="tablewrap"><table className="admin-table"><thead><tr>
        <th scope="col">Side / months</th><th scope="col">Status</th><th scope="col">Recorded artwork dimensions</th>
      </tr></thead><tbody>{design.slots.map(slot => <tr key={slot.label}>
        <th scope="row">{slot.label}</th>
        <td>{statuses[slot.status]}{slot.usesSharedFallback ? ' · shared fallback' : ''}</td>
        <td>{slot.dimensions ? slot.dimensions.join(' × ') + ' px' : '—'}</td>
      </tr>)}</tbody></table></div>
    </section>)}
  </main>;
}

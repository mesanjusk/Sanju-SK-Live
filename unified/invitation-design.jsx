import Link from 'next/link';
import { cache } from 'react';
import { notFound } from 'next/navigation';
import { publicTheme, snapshotDb } from '@/lib/sk-snapshot.mjs';

export const dynamic = 'force-dynamic';

const themeFor = cache(id => snapshotDb().then(db => publicTheme(db, id)).catch(() => undefined));

export async function generateMetadata({ params }) {
  const { id } = await params;
  const theme = /^[a-f0-9]{24}$/i.test(id) ? await themeFor(id) : null;
  if (!theme) return { robots: { index: false, follow: false } };
  return {
    title: theme.name,
    description: theme.description,
    alternates: { canonical: 'https://www.sanjusk.in/invitations/design/' + id.toLowerCase() },
    openGraph: { images: theme.image ? [theme.image] : [] },
  };
}

export default async function InvitationDesignPage({ params }) {
  const { id } = await params;
  if (!/^[a-f0-9]{24}$/i.test(id)) notFound();

  const theme = await themeFor(id);
  if (theme === null) notFound();
  const editorPath = ['embedded', 'fresh'].includes(process.env.SK_STORE_RUNTIME) && /^[a-z0-9-]+$/.test(theme?.slug ?? '')
    ? '/preview/' + theme.slug
    : null;
  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <Link href="/">← SK Digital catalogue</Link>
      {theme ? (
        <article className="mt-6 space-y-4">
          <p className="capitalize">Digital invitation · {theme.category}</p>
          <h1 className="text-3xl font-semibold">{theme.name}</h1>
          {theme.image && <img src={theme.image} alt={theme.name} className="max-h-[32rem] w-full rounded-xl object-contain" />}
          {theme.description && <p className="whitespace-pre-wrap">{theme.description}</p>}
          {editorPath && (
            <Link href={editorPath} className="inline-flex min-h-11 items-center rounded-full bg-violet-700 px-5 text-sm font-semibold text-white">
              Preview and customize
            </Link>
          )}
        </article>
      ) : (
        <p className="mt-6" role="status">This design is temporarily unavailable.</p>
      )}
    </main>
  );
}

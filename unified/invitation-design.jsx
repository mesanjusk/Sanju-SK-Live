import Link from 'next/link';
import { cache } from 'react';
import { notFound, permanentRedirect } from 'next/navigation';
import { invitationCard } from '@/lib/sk-catalogue-cards.mjs';
import { NativeDesignPin } from '@/shop/components/mobile/NativeDesignPin';
import { ProductCreator, ProductDetailLayout, RelatedDesignJump, RelatedDesigns } from '@/shop/components/mobile/ProductDetailLayout';
import { shopHref } from '@/lib/shop-links';
import { publicTheme, publicThemes, snapshotDb } from '@/lib/sk-snapshot.mjs';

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
  // Website designs are now products in the shop, with the same cart as everything else.
  if (theme && shopHref()) permanentRedirect(shopHref(theme.id));
  const editorPath = ['embedded', 'fresh'].includes(process.env.SK_STORE_RUNTIME) && /^[a-z0-9-]+$/.test(theme?.slug ?? '')
    ? '/preview/' + theme.slug
    : null;
  const published = theme ? await snapshotDb().then(publicThemes).catch(() => []) : [];
  const related = published.filter(item => item.id !== theme.id)
    .sort((a, b) => Number(b.category === theme.category) - Number(a.category === theme.category))
    .slice(0, 12).map(invitationCard);
  return (
    <ProductDetailLayout visual={
      <div className="sk-pin-detail-visual">
        {theme?.image
          ? <img src={theme.image} alt={theme.name} className="sk-pin-detail-image" fetchPriority="high" />
          : <div className="sk-pin-no-image">Digital invitation</div>}
        {related.length > 0 && <RelatedDesignJump />}
      </div>
    } info={theme ? <>
      <ProductCreator category={invitationCard(theme).subtitle} />
      <h1>{theme.name}</h1>
      {theme.description && <p className="sk-pin-design-description">{theme.description}</p>}
      {editorPath && <div className="sk-pin-commerce-actions">
        <Link href={editorPath} className="sk-pin-buy-primary">Preview and customize</Link>
      </div>}
    </> : <p role="status">This design is temporarily unavailable.</p>}>
      {related.length > 0 && <RelatedDesigns>
        {related.map((card, index) => <NativeDesignPin key={card.key} card={card} index={index} />)}
      </RelatedDesigns>}
    </ProductDetailLayout>
  );
}

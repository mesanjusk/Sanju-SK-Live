import Link from "next/link";
import type { Metadata } from "next";

import { db } from "@/lib/db";
import { getAdmin } from "@/lib/admin-guard";
import { CustomerInvitationSetup, CustomerTextEditor } from "@/components/invite/live/customer-text-editor";
import { customerHeroCanBeStyled } from "@/lib/validations/customer-invitation-text";
import { getAppUrl } from "@/lib/app-url";
import { authorizeInvitationAccess, hasCustomerDesignRestriction } from "@/lib/invitation-access";
import { SHOP_ORDER_MODE } from "@/lib/shop-links";
import { getInvitationById, toInviteRenderData } from "@/lib/get-invite-data";
import { eventCategoryFor } from "@/lib/event-categories";
import { INDIC_FONT_VARIABLE_CLASSES } from "@/lib/i18n/fonts";
import { LiveEditor } from "@/components/invite/live/live-editor";
import { instagramValidationEnabled } from "@/lib/instagram-validation";
import { EditorPolishStyles } from "@/components/invite/live/editor-polish-styles";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Personalize Your Invitation",
  robots: { index: false, follow: false },
};

export default async function DesignInvitationPage({
  params,
  searchParams,
}: {
  params: Promise<{ invitationId: string }>;
  searchParams: Promise<{ edit?: string; text?: string; setup?: string }>;
}) {
  const { invitationId } = await params;

  const authorized = await authorizeInvitationAccess(invitationId, "owner");
  if (!authorized) {
    return (
      <div className="mx-auto flex max-w-lg flex-col items-center gap-4 px-4 py-24 text-center">
        <h1 className="font-display text-2xl">We couldn&apos;t verify access</h1>
        <p className="text-muted-foreground text-sm">
          Open your private edit link again, or choose another invitation design.
        </p>
        <Button asChild>
          <Link href="/themes">Browse invitation designs</Link>
        </Button>
      </div>
    );
  }

  const invitation = await getInvitationById(invitationId);
  if (!invitation) {
    return (
      <div className="mx-auto flex max-w-lg flex-col items-center gap-4 px-4 py-24 text-center">
        <h1 className="font-display text-2xl">This invitation is no longer available</h1>
        <Button asChild>
          <Link href="/themes">Browse invitation designs</Link>
        </Button>
      </div>
    );
  }

  const query = await searchParams;
  // Ordered in the shop: the customer (or staff helping them) keeps the full editor.
  const shopOrder = invitation.customerEditorMode === SHOP_ORDER_MODE;
  const restricted = !shopOrder && (query.text === "1"
    || ((hasCustomerDesignRestriction(invitation) || invitation.status === "PUBLISHED") && !await getAdmin()));
  if (restricted) {
    if (query.setup === "1" && invitation.status === "DRAFT" && !invitation.isDemo) {
      return <CustomerInvitationSetup id={invitation.id} slug={invitation.slug}
        revision={invitation.updatedAt.toISOString()} guest={!invitation.userId}
        instagramRequired={instagramValidationEnabled()} />;
    }
    const { inviteData, themeStyle, sectionConfig } = toInviteRenderData(invitation);
    return <div className={INDIC_FONT_VARIABLE_CLASSES}>
      <CustomerTextEditor
        invite={inviteData}
        themeStyle={themeStyle}
        sections={sectionConfig}
        revision={invitation.updatedAt.toISOString()}
        canStyle={customerHeroCanBeStyled(invitation.sectionConfig)}
        canSave={!invitation.isDemo && invitation.status !== "ARCHIVED"}
        published={invitation.status === "PUBLISHED"}
      />
    </div>;
  }

  const category = eventCategoryFor(invitation.eventCategory);
  const categoryFilter = {
    OR: [
      { eventCategory: category.slug },
      { eventCategories: { has: category.slug } },
    ],
  };
  const publishedAlternatives = { type: "WEBSITE" as const, isPublished: true, ...categoryFilter };
  const themeFilter = invitation.themeId
    ? { OR: [{ id: invitation.themeId, type: "WEBSITE" as const }, publishedAlternatives] }
    : publishedAlternatives;

  const [themes, musicTracks, colorway] = await Promise.all([
    db.theme.findMany({
      where: themeFilter,
      orderBy: { sortOrder: "asc" },
      include: { colorways: { orderBy: { sortOrder: "asc" } } },
    }),
    db.musicTrack.findMany({ orderBy: { title: "asc" } }),
    invitation.colorwayId
      ? db.themeColorway.findUnique({
          where: { id: invitation.colorwayId },
          select: { slug: true },
        })
      : null,
  ]);

  const { inviteData, themeStyle, sectionConfig } = toInviteRenderData(invitation);

  return (
    <div className={`${INDIC_FONT_VARIABLE_CLASSES} guided-editor-shell`}>
      <EditorPolishStyles />
      <LiveEditor
        initialEditing={query.edit === "1"}
        shopOrder={shopOrder}
        dateSet={!shopOrder || Boolean(invitation.customerEventDateConfirmedAt)}
        invitationId={invitation.id}
        initialInvite={inviteData}
        initialThemeStyle={themeStyle}
        initialSections={sectionConfig}
        initialThemeSlug={invitation.theme?.slug ?? null}
        initialColorwaySlug={colorway?.slug ?? null}
        initialMusicTrackId={invitation.musicTrackId ?? null}
        initialCustomMusicUrl={invitation.customMusicUrl ?? null}
        themes={themes.map((theme) => ({
          slug: theme.slug,
          name: theme.name,
          previewImage: theme.previewImage,
          colorPalette: theme.colorPalette as { primary: string; accent: string },
          colorways: theme.colorways.map((colorway) => ({
            slug: colorway.slug,
            name: colorway.name,
            colorPalette: colorway.colorPalette as { primary: string; accent: string },
          })),
        }))}
        musicTracks={musicTracks.map((track) => ({
          id: track.id,
          title: track.title,
          artist: track.artist,
          mood: track.mood,
          url: track.url,
        }))}
        isPublished={invitation.status === "PUBLISHED"}
        isGuestFlow={!invitation.userId}
        instagramValidationRequired={instagramValidationEnabled()}
        appUrl={getAppUrl()}
      />
    </div>
  );
}

import type { Metadata } from "next";
import { getAppUrl } from "@/lib/app-url";
import { db } from "@/lib/db";
import { resolveInvitationVisibility } from "@/lib/instagram-invitation-visibility";

const publicPreviewFields = {
  brideName: true,
  groomName: true,
  venueName: true,
  weddingDate: true,
  isDemo: true,
  seoTitle: true,
  seoDescription: true,
  ogImageUrl: true,
  colorPalette: true,
  theme: { select: { colorPalette: true } },
} as const;

/**
 * Social crawlers don't have owner credentials. Only expose details they
 * could see on a currently live, published invitation page. An owner's
 * private preview is separate and continues to use owner/guest authorization.
 */
export async function getPublicInvitationPreview(slug: string) {
  try {
    const identity = await db.invitation.findFirst({
      where: { slug, status: "PUBLISHED" },
      select: { id: true },
    });
    if (!identity) return null;
    const visibility = await resolveInvitationVisibility(identity.id);
    if (visibility.decision !== "LIVE") return null;

    // Recheck status when selecting personal fields. A draft, archived
    // invitation, or pause must not produce a sharing card.
    return await db.invitation.findFirst({
      where: { id: identity.id, slug, status: "PUBLISHED" },
      select: publicPreviewFields,
    });
  } catch {
    // A failed lookup/gate cannot authorize a preview.
    return null;
  }
}

export async function getPublicInvitationMetadata(slug: string): Promise<Metadata> {
  const invitation = await getPublicInvitationPreview(slug);
  if (!invitation) {
    return { title: "Digital Invitation", robots: { index: false, follow: false, noarchive: true, nosnippet: true } };
  }

  const names = [invitation.brideName, invitation.groomName]
    .map((name) => (name ?? "").trim())
    .filter(Boolean);
  const title = invitation.seoTitle?.trim() || (names.length ? `${names.join(" & ")} — Wedding` : "Digital Invitation");
  const description = invitation.seoDescription?.trim() ||
    `Join us as we celebrate our wedding.${invitation.venueName ? ` ${invitation.venueName}.` : ""}`;
  const app = getAppUrl();
  const encodedSlug = encodeURIComponent(slug);
  const canonical = `${app}/invite/${encodedSlug}`;
  // Keep this an explicit API route, not Next's file-convention metadata path.
  const ogImage = invitation.ogImageUrl ?? `${app}/api/invitation-share-image/${encodedSlug}`;

  return {
    title,
    description,
    // Keep non-demo invites discoverable by their intended link, not indexed.
    robots: invitation.isDemo
      ? { index: true, follow: true }
      : { index: false, follow: false, noarchive: true, nosnippet: true },
    ...(invitation.isDemo ? { alternates: { canonical } } : {}),
    openGraph: { title, description, url: canonical, images: [{ url: ogImage, width: 1200, height: 630 }], type: "website" },
    twitter: { card: "summary_large_image", title, description, images: [ogImage] },
  };
}

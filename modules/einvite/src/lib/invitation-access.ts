import { auth } from "@/lib/auth";
import { getAdmin } from "@/lib/admin-guard";
import { db } from "@/lib/db";
import { hasGuestAccess } from "@/lib/guest-session";
import { isShopSite, SHOP_ORDER_MODE } from "@/lib/shop-links";

export const CUSTOMER_TEXT_ONLY_MODE = "TEXT_ONLY";

type InviteEditingPolicy = { customerEditorMode?: string | null };

export function storefrontCustomerEditorMode(input: { fromSlug?: string; themeSlug?: string },
  theme: { slug: string; isPublished: boolean; type: string } | null) {
  return theme && !input.fromSlug && input.themeSlug === theme.slug && theme.isPublished && theme.type === "WEBSITE"
    ? CUSTOMER_TEXT_ONLY_MODE : undefined;
}

/** Missing policy preserves older accounts/drafts, but unknown policy values fail closed. */
export function hasCustomerDesignRestriction(invitation: InviteEditingPolicy) {
  return invitation.customerEditorMode != null && invitation.customerEditorMode !== SHOP_ORDER_MODE;
}

export async function canUseLegacyInvitationDesign(invitation: InviteEditingPolicy) {
  return !hasCustomerDesignRestriction(invitation) || Boolean(await getAdmin());
}

/**
 * Authorize a signed-in owner or a guest with this invitation's private access
 * cookie. Legacy design and media changes are the default-denied capability
 * for restricted customers. Only explicitly scoped read, text and operational
 * paths may request the base "owner" capability.
 */
export async function authorizeInvitationAccess(invitationId: string, purpose: "design" | "owner" = "design") {
  const invitation = await db.invitation.findUnique({
    where: { id: invitationId },
    include: { phoneLink: true, instagramLink: true },
  });
  if (!invitation) return null;

  const session = await auth();
  const accountOwner = session?.user && invitation.userId === session.user.id;
  const guestOwner = !accountOwner && await hasGuestAccess(invitation, [
    invitation.guestEditTokenHash,
    invitation.phoneLink?.editTokenHash,
    invitation.instagramLink?.editTokenHash,
  ]);
  if (!accountOwner && !guestOwner) {
    // Shop staff with the E-Invite permission help customers with their website.
    if (!isShopSite()) return null;
    const { getInvitationAdmin } = await import("@/lib/invitation-admin-auth");
    return (await getInvitationAdmin())?.source === "workspace" ? invitation : null;
  }
  if (purpose === "design" && !await canUseLegacyInvitationDesign(invitation)) return null;
  return invitation;
}

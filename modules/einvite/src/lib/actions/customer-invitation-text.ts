"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { authorizeInvitationAccess } from "@/lib/invitation-access";
import { db } from "@/lib/db";
import { customerEventDateSchema, customerInvitationTextSchema, patchCustomerNameStyles } from "@/lib/validations/customer-invitation-text";
import type { ActionResult } from "./auth";

const customerIdPattern = /^[0-9a-f]{24}$/i;

export async function saveCustomerInvitationTextAction(
  invitationId: string,
  input: unknown,
): Promise<ActionResult<{ revision: string }>> {
  const parsed = customerInvitationTextSchema.safeParse(input);
  if (typeof invitationId !== "string" || !customerIdPattern.test(invitationId) || !parsed.success) {
    return { success: false, error: "This editor can only save invitation text, name colour and name style." };
  }
  // Use the same signed-in owner/private draft-link check as the existing editor.
  // An admin role alone does not grant this endpoint access to another invite.
  const invitation = await authorizeInvitationAccess(invitationId, "owner");
  if (!invitation || invitation.isDemo || invitation.status === "ARCHIVED") {
    return { success: false, error: "Invitation not available for editing." };
  }
  const revision = new Date(parsed.data.revision);
  if (revision.getTime() !== invitation.updatedAt.getTime()) {
    return { success: false, error: "The invitation changed. Refresh before editing again." };
  }

  const update: Prisma.InvitationUpdateInput = {};
  const text = parsed.data.text;
  if (text?.brideName !== undefined) update.brideName = text.brideName;
  if (text?.groomName !== undefined) update.groomName = text.groomName;
  if (text?.venueName !== undefined) update.venueName = text.venueName;
  if (text?.venueAddress !== undefined) update.venueAddress = text.venueAddress;
  if (text?.customMessage !== undefined) update.customMessage = text.customMessage;
  if (parsed.data.nameStyle) {
    const sections = patchCustomerNameStyles(invitation.sectionConfig, parsed.data.nameStyle);
    if (!sections) return { success: false, error: "This invitation’s name styling is locked." };
    update.sectionConfig = sections as Prisma.InputJsonValue;
  }

  try {
    const saved = await db.invitation.update({
      where: { id: invitation.id, updatedAt: revision, status: invitation.status },
      data: update,
      select: { updatedAt: true },
    });
    revalidatePath(`/invite/${invitation.slug}`);
    revalidatePath(`/design/${invitation.id}`);
    return { success: true, data: { revision: saved.updatedAt.toISOString() } };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      return { success: false, error: "The invitation changed. Refresh before editing again." };
    }
    return { success: false, error: "Could not save your invitation text. Try again." };
  }
}

/** Date confirmation is a separate draft setup step, never a canvas edit. */
export async function confirmCustomerInvitationDateAction(
  invitationId: string,
  input: unknown,
): Promise<ActionResult<Record<string, never>>> {
  const parsed = customerEventDateSchema.safeParse(input);
  if (typeof invitationId !== "string" || !customerIdPattern.test(invitationId) || !parsed.success) {
    return { success: false, error: "Enter a valid event date." };
  }
  const invitation = await authorizeInvitationAccess(invitationId, "owner");
  if (!invitation || invitation.isDemo || invitation.status !== "DRAFT") {
    return { success: false, error: "Draft not available for setup." };
  }
  const revision = new Date(parsed.data.revision);
  if (revision.getTime() !== invitation.updatedAt.getTime()) {
    return { success: false, error: "The draft changed. Refresh before confirming the date." };
  }
  if (!invitation.brideName.trim() || !invitation.groomName.trim()) {
    return { success: false, error: "Save both invitation names before publishing." };
  }

  try {
    const weddingDate = new Date(parsed.data.date + "T00:00:00.000Z");
    await db.$transaction(async (tx) => {
      // Only ceremony dates matching the old celebration date follow the
      // changed date. Independently chosen other dates are preserved.
      await tx.invitation.update({
        where: { id: invitation.id, updatedAt: revision, status: "DRAFT" },
        data: { weddingDate, ...(invitation.customerEditorMode != null ? { customerEventDateConfirmedAt: new Date() } : {}) },
      });
      await tx.event.updateMany({
        where: { invitationId: invitation.id, date: invitation.weddingDate },
        data: { date: weddingDate },
      });
    });
    revalidatePath("/design/" + invitation.id);
    return { success: true, data: {} };
  } catch {
    return { success: false, error: "Could not confirm the date. Refresh and try again." };
  }
}

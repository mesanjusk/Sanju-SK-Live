import { db } from "@/lib/db";
import { authorizeInvitationAccess } from "@/lib/invitation-access";
import { resolveInvitationVisibility } from "@/lib/instagram-invitation-visibility";
import { PHOTO_DELIVERY_PREFIX, validInvitationPhotoId } from "@/lib/media/invitation-photo-path";
import { findPrivateInvitationPhoto, readPrivateInvitationPhoto } from "@/lib/media/private-invitation-photo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Cross-Origin-Resource-Policy": "same-origin",
  "X-Robots-Tag": "noindex",
};
const notFound = () => new Response(null, { status: 404, headers });

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!validInvitationPhotoId(id)) return notFound();
  try {
    const record = await findPrivateInvitationPhoto(id);
    if (!record) return notFound();
    const invitation = await db.invitation.findUnique({
      where: { id: record.scope }, select: { id: true, status: true, bridePhoto: true, groomPhoto: true },
    });
    if (!invitation) return notFound();
    const url = PHOTO_DELIVERY_PREFIX + id;
    const attached = record.role === "gallery"
      ? await db.media.findFirst({ where: { invitationId: invitation.id, url, type: "IMAGE" }, select: { id: true } })
      : (record.role === "bride" ? invitation.bridePhoto : invitation.groomPhoto) === url;
    if (!attached) return notFound();

    const live = invitation.status === "PUBLISHED" &&
      (await resolveInvitationVisibility(invitation.id).catch(() => null))?.decision === "LIVE";
    if (!live && !(await authorizeInvitationAccess(invitation.id))) return notFound();

    const { bytes, mime } = await readPrivateInvitationPhoto(record);
    return new Response(new Uint8Array(bytes), {
      headers: { ...headers, "Content-Type": mime, "Content-Length": String(bytes.length) },
    });
  } catch {
    return notFound();
  }
}

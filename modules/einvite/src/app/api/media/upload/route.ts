import { NextResponse } from "next/server";

import { db } from "@/lib/db";
import { uploadImageBuffer, isCloudinaryConfigured } from "@/lib/media/cloudinary";
import { authorizeInvitationAccess } from "@/lib/invitation-access";

const MAX_BYTES = 10 * 1024 * 1024; // 10MB
const MAX_PHOTOS_PER_INVITATION = 30;
const PRIVATE_RESPONSE = { headers: { "Cache-Control": "private, no-store" } };

export async function POST(request: Request) {
  if (!isCloudinaryConfigured()) {
    return NextResponse.json(
      {
        error:
          "Media storage isn't configured. Add CLOUDINARY_CLOUD_NAME/API_KEY/API_SECRET to .env.",
      },
      { status: 501 },
    );
  }

  const formData = await request.formData();
  const file = formData.get("file");
  const invitationId = formData.get("invitationId");
  // Which slot the photo is for. The gallery's photos are Media rows; the
  // two portrait slots are fields on the invitation, so they upload through
  // here but are stored there — otherwise a portrait would also turn up in
  // the gallery, where the live editor already shows it as the cover.
  const slotRaw = formData.get("slot");
  const slot = slotRaw === "bride" || slotRaw === "groom" ? slotRaw : "gallery";

  if (!(file instanceof File) || typeof invitationId !== "string") {
    return NextResponse.json({ error: "file and invitationId are required" }, { status: 400 });
  }
  if (!file.type.startsWith("image/")) {
    return NextResponse.json({ error: "Only image uploads are supported." }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "File is larger than 10MB." }, { status: 400 });
  }

  const invitation = await authorizeInvitationAccess(invitationId);
  if (!invitation) {
    return NextResponse.json({ error: "Invitation not found." }, { status: 404 });
  }

  const existingCount = await db.media.count({ where: { invitationId } });
  if (slot === "gallery" && existingCount >= MAX_PHOTOS_PER_INVITATION) {
    return NextResponse.json({ error: "Photo limit reached for this invitation." }, { status: 400 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  // Existing originals and the old URL format are deliberately retained.
  // Enable protected originals only after editor/public/PDF smoke checks.
  const privateLane = process.env.SK_PRIVATE_EINVITE_PHOTOS === "1";
  let uploaded;
  if (privateLane) {
    const { sniffInvitationPhoto, storePrivateInvitationPhoto } = await import("@/lib/media/private-invitation-photo");
    if (!sniffInvitationPhoto(buffer)) {
      return NextResponse.json({ error: "Choose a JPEG or PNG photo for protected uploads." }, { status: 422 });
    }
    uploaded = await storePrivateInvitationPhoto(buffer, invitation.id, slot).catch(() => null);
  } else {
    uploaded = await uploadImageBuffer(buffer, { folder: `wedding-studio/${invitation.userId ?? invitation.id}` });
  }
  if (!uploaded) return NextResponse.json({ error: "Protected photo storage is unavailable. Please try again." }, {
    status: 503, headers: { "Cache-Control": "private, no-store" },
  });

  if (slot !== "gallery") {
    await db.invitation.update({
      where: { id: invitationId },
      data: slot === "bride" ? { bridePhoto: uploaded.url } : { groomPhoto: uploaded.url },
    });
    return NextResponse.json({ url: uploaded.url, slot }, PRIVATE_RESPONSE);
  }

  const media = await db.media.create({
    data: {
      invitationId,
      url: uploaded.url,
      cloudinaryId: uploaded.publicId,
      type: "IMAGE",
      width: uploaded.width,
      height: uploaded.height,
      order: existingCount,
    },
  });

  const { id, url, width, height, type, caption } = media;
  return NextResponse.json({ id, url, width, height, type, caption }, PRIVATE_RESPONSE);
}

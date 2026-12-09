import { NextResponse } from "next/server";
import { readStudioImageLibrary, registerStudioImage } from "@/lib/media/studio-image-library";

import { getInvitationAdmin } from "@/lib/invitation-admin-auth";
import {
  isCloudinaryConfigured,
  uploadImageBuffer,
  uploadIntroVideoBuffer,
} from "@/lib/media/cloudinary";

const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
const MAX_VIDEO_BYTES = 40 * 1024 * 1024;

export async function GET(request: Request) {
  if (!(await getInvitationAdmin())) {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  const params = new URL(request.url).searchParams;
  const q = (params.get("q") ?? "").trim().slice(0, 80);
  const page = Math.min(1000, Math.max(1, Number.parseInt(params.get("page") ?? "", 10) || 1));
  try {
    return NextResponse.json(await readStudioImageLibrary(q, page), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch {
    return NextResponse.json({ error: "Shared media library unavailable." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const admin = await getInvitationAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  if (!isCloudinaryConfigured()) {
    return NextResponse.json(
      { error: "Media storage is not configured." },
      { status: 501 },
    );
  }

  const formData = await request.formData();
  const file = formData.get("file");
  const kind = String(formData.get("kind") ?? "image");

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "file is required" }, { status: 400 });
  }

  if (kind === "video") {
    if (admin.source === "workspace") {
      return NextResponse.json({ error: "This studio accepts template artwork only." }, { status: 403 });
    }
    if (!file.type.startsWith("video/")) {
      return NextResponse.json({ error: "Choose a video file." }, { status: 400 });
    }
    if (file.size > MAX_VIDEO_BYTES) {
      return NextResponse.json({ error: "Video is larger than 40MB." }, { status: 400 });
    }
    const uploaded = await uploadIntroVideoBuffer(Buffer.from(await file.arrayBuffer()), {
      folder: "wedding-studio/theme-reveals",
    });
    return NextResponse.json({
      type: "video",
      url: uploaded.mp4Url,
      webmUrl: uploaded.webmUrl,
      posterUrl: uploaded.posterUrl,
    });
  }

  if (!file.type.startsWith("image/")) {
    return NextResponse.json({ error: "Choose an image file." }, { status: 400 });
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return NextResponse.json({ error: "Image is larger than 12MB." }, { status: 400 });
  }

  try {
    const uploaded = await uploadImageBuffer(Buffer.from(await file.arrayBuffer()), { folder: "wedding-studio/theme-sections" });
    const asset = await registerStudioImage(uploaded.metadata, file.name, "einvite-theme");
    return NextResponse.json({ type: "image", url: asset.originalUrl, assetId: asset._id });
  } catch {
    return NextResponse.json({ error: "Image storage or shared library registration failed." }, { status: 502 });
  }
}

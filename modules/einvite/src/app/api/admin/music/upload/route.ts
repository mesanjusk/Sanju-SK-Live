import { NextResponse } from "next/server";

import { getInvitationAdmin } from "@/lib/invitation-admin-auth";
import { isCloudinaryConfigured } from "@/lib/media/cloudinary";
import { registerStudioAudio } from "@/lib/media/studio-audio-library";

const MAX_BYTES = 15 * 1024 * 1024; // 15MB

export async function POST(request: Request) {
  // Admin comes from the caller's user group, re-read per request — see
  // `admin-guard.ts`. Checking `session.user.role` here would trust a token
  // that is only written at sign-in and lasts a year.
  if (!(await getInvitationAdmin())) {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  if (!isCloudinaryConfigured()) {
    return NextResponse.json(
      {
        error:
          "Media storage isn't configured. Add CLOUDINARY_CLOUD_NAME/API_KEY/API_SECRET to your environment.",
      },
      { status: 501 },
    );
  }

  const contentLength = Number(request.headers.get('content-length') ?? 0);
  if (contentLength > MAX_BYTES + 65536) return NextResponse.json({ error: 'File is larger than 15MB.' }, { status: 400 });
  const formData = await request.formData().catch(() => null);
  if (!formData) return NextResponse.json({ error: 'An audio upload is required.' }, { status: 400 });
  const file = formData.get("file");

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "file is required" }, { status: 400 });
  }
  if (!file.type.startsWith("audio/")) {
    return NextResponse.json(
      { error: "Only audio uploads are supported." },
      { status: 400 },
    );
  }
  if (file.size > MAX_BYTES || file.size === 0) {
    return NextResponse.json({ error: "Choose a nonempty audio file up to 15MB." }, { status: 400 });
  }

  try {
    const asset = await registerStudioAudio(Buffer.from(await file.arrayBuffer()), file.name);
    return NextResponse.json({ url: asset.originalUrl, assetId: asset._id }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "Audio was not saved in the shared library. Choose MP3, WAV, or FLAC and try again." }, { status: 502 });
  }
}

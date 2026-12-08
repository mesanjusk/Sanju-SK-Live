import { NextResponse } from "next/server";
import { readStudioImageLibrary, registerStudioImage } from "@/lib/media/studio-image-library";

import { canManageWeddingPdfs } from "@/lib/pdf-studio-auth";
import { isCloudinaryConfigured, uploadImageBuffer } from "@/lib/media/cloudinary";

const MAX_BYTES = 10 * 1024 * 1024; // 10MB

export async function GET(request: Request) {
  if (!(await canManageWeddingPdfs())) {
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
  // Admin comes from the caller's user group, re-read per request — see
  // `admin-guard.ts`. Checking `session.user.role` here would trust a token
  // that is only written at sign-in and lasts a year.
  if (!(await canManageWeddingPdfs())) {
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

  const formData = await request.formData();
  const file = formData.get("file");

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "file is required" }, { status: 400 });
  }
  if (!file.type.startsWith("image/")) {
    return NextResponse.json(
      { error: "Only image uploads are supported." },
      { status: 400 },
    );
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "File is larger than 10MB." }, { status: 400 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  try {
    const uploaded = await uploadImageBuffer(buffer, { folder: "wedding-studio/pdf-templates" });
    const asset = await registerStudioImage(uploaded.metadata, file.name, "wedding-pdf");
    return NextResponse.json({ url: asset.originalUrl, assetId: asset._id });
  } catch {
    return NextResponse.json({ error: "Image storage or shared library registration failed." }, { status: 502 });
  }
}

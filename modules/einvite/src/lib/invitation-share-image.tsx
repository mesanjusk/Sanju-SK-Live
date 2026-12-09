import { ImageResponse } from "next/og";

import { getPublicInvitationPreview } from "@/lib/public-invitation-preview";

const size = { width: 1200, height: 630 };
const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };
const color = (value: unknown, fallback: string) =>
  typeof value === "string" && /^#(?:[a-f0-9]{3}|[a-f0-9]{6})$/i.test(value) ? value : fallback;

export async function renderInvitationShareImage(slug: string): Promise<Response> {
  const invitation = await getPublicInvitationPreview(slug);
  if (!invitation) return new Response(null, { status: 404, headers });

  const palette = (invitation?.colorPalette ?? invitation?.theme?.colorPalette) as
    | { primary: string; accent: string; background: string; foreground: string }
    | undefined;
  const primary = color(palette?.primary, "#7a2e2e");
  const accent = color(palette?.accent, "#c9942a");
  const background = color(palette?.background, "#faf3ea");
  const foreground = color(palette?.foreground, "#3a1414");

  const brideName = invitation.brideName;
  const groomName = invitation.groomName;
  const dateDisplay = invitation.weddingDate.toLocaleDateString("en-US", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  try {
    const image = new ImageResponse(
      (
        <div
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            background,
            border: `18px solid ${accent}`,
          }}
        >
          <div
            style={{
              fontSize: 22,
              letterSpacing: 8,
              color: accent,
              marginBottom: 24,
              textTransform: "uppercase",
              display: "flex",
            }}
          >
            We&apos;re Getting Married
          </div>
          <div
            style={{
              fontSize: 96,
              color: primary,
              fontWeight: 700,
              display: "flex",
              gap: 24,
            }}
          >
            <span>{brideName}</span>
            <span style={{ color: accent }}>&amp;</span>
            <span>{groomName}</span>
          </div>
          <div style={{ fontSize: 30, color: foreground, marginTop: 28, display: "flex" }}>
            {dateDisplay}
          </div>
        </div>
      ),
      size,
    );
    // Buffer the fixed-size card so a renderer failure cannot start a PNG
    // response and then terminate mid-image.
    return new Response(await image.arrayBuffer(), {
      headers: { ...headers, "Content-Type": "image/png" },
    });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}

import { storefrontPdfSlugPrefix } from "@/lib/wedding-pdf";
import { NextResponse } from "next/server";

import { db } from "@/lib/db";
import {
  renderInvitationPdf,
  type PdfInvitation,
  type PdfThemeRow,
} from "@/lib/pdf/invitation-pdf";
import { celebrantNames, eventCategoryFor } from "@/lib/event-categories";
import { resolveInvitationVisibility } from "@/lib/instagram-invitation-visibility";
import { privateInvitationPhotoForPdf } from "@/lib/media/private-invitation-photo";

// Fetching and embedding photos needs Node's runtime, not the edge one.
export const runtime = "nodejs";

const THEME_SELECT = {
  name: true,
  colorPalette: true,
  fontPairing: true,
  decorAssets: true,
  content: true,
} as const;

export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;

  const invitation = await db.invitation.findUnique({
    where: { slug },
    include: {
      theme: { select: THEME_SELECT },
      pdfTheme: { select: { ...THEME_SELECT, templates: { select: { pages: true } } } },
      events: { orderBy: { order: "asc" } },
      familyMembers: { orderBy: { order: "asc" } },
      media: { orderBy: { order: "asc" } },
    },
  });
  if (!invitation || invitation.status !== "PUBLISHED") {
    return NextResponse.json({ error: "Invitation not found." }, { status: 404 });
  }

  // The printable card is circulation too — it gets forwarded further than
  // the link does — so it waits on the same follow the public page does.
  const visibility = await resolveInvitationVisibility(invitation.id);
  if (visibility.decision === "PAUSED") {
    return NextResponse.json(
      {
        error:
          "This invitation is paused. Follow the Instagram account it was created through to download it.",
        profileUrl: visibility.profileUrl,
      },
      { status: 403 },
    );
  }

  // `?design=<theme-slug>` prints the same invitation in another design from
  // the catalogue, so the couple can compare before saving a choice. It only
  // changes how this one download looks — nothing is written.
  const searchParams = new URL(request.url).searchParams;
  const requestedDesign = searchParams.get("design");
  const exportMode = searchParams.get("mode");
  let designOverride: (PdfThemeRow & { templates: { pages: unknown }[] }) | null = null;
  if (requestedDesign) {
    const theme = await db.theme.findFirst({
      where: { slug: requestedDesign, NOT: { slug: { startsWith: storefrontPdfSlugPrefix } } },
      select: { ...THEME_SELECT, templates: { select: { pages: true } } },
    });
    if (!theme) {
      return NextResponse.json({ error: "Unknown design." }, { status: 404 });
    }
    designOverride = theme;
  }

  const data: PdfInvitation = {
    ...invitation,
    // mode=website forces the same theme guests see online. mode=print uses
    // the separately selected legacy print design when one exists.
    pdfTheme:
      exportMode === "website"
        ? null
        : designOverride ?? invitation.pdfTheme,
    media: invitation.media.map((item) => ({ url: item.url, type: item.type })),
    familyMembers: invitation.familyMembers.map((member) => ({
      side: member.side,
      relation: member.relation,
      name: member.name,
    })),
  };

  let buffer: Buffer;
  try {
    buffer = await renderInvitationPdf(data, (url) => privateInvitationPhotoForPdf(url, invitation.id));
  } catch (error) {
    console.error("PDF render failed", error);
    return NextResponse.json(
      { error: "Could not generate the PDF. Please try again." },
      { status: 500 },
    );
  }

  const category = eventCategoryFor(invitation.eventCategory);
  const filename =
    `${celebrantNames(category, invitation.brideName, invitation.groomName)}-${category.slug}`
      .replace(/[^a-zA-Z0-9-]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      .toLowerCase();

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${filename || "invitation"}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}

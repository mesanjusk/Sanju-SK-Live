import { z } from "zod";
import { db } from "@/lib/db";
import { getAdmin } from "@/lib/admin-guard";
import { buildInvitationPdf } from "@/lib/pdf/build-invitation-pdf";
import { fetchPdfImage } from "@/lib/pdf/images";
import { draftPagesSchema, draftValuesSchema, readWeddingPages, resolveDraft } from "@/lib/wedding-pdf";

const requestSchema = z.object({ pages: draftPagesSchema, values: draftValuesSchema });
const headers = { "Cache-Control": "private, no-store" };
export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!/^[a-f0-9]{24}$/.test(id)) return new Response(null, { status: 404, headers });
  const maxBody = 96 * 1024;
  const stream = request.body?.getReader();
  if (!stream) return new Response(null, { status: 400, headers });
  let size = 0, json = "";
  const decoder = new TextDecoder();
  for (;;) {
    const { done, value } = await stream.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBody) {
      await stream.cancel();
      return new Response(null, { status: 413, headers });
    }
    json += decoder.decode(value, { stream: true });
  }
  let input;
  try { input = requestSchema.parse(JSON.parse(json + decoder.decode())); }
  catch { return Response.json({ error: "Invalid PDF draft." }, { status: 400, headers }); }

  const theme = await db.theme.findFirst({
    where: { id, type: "PDF" },
    select: { slug: true, isPublished: true, templates: { select: { pages: true }, orderBy: { createdAt: "asc" }, take: 1 } },
  });
  if (!theme || (!theme.isPublished && !await getAdmin())) return new Response(null, { status: 404, headers });
  const pages = readWeddingPages(theme.templates[0]?.pages);
  try {
    const resolved = resolveDraft(pages, input.pages, input.values);
    const artwork = new Map<string, string>();
    for (const page of resolved) {
      if (!page.backgroundImageUrl || artwork.has(page.backgroundImageUrl)) continue;
      const image = await fetchPdfImage(page.backgroundImageUrl, "error");
      if (!image) return Response.json({ error: "A page background is temporarily unavailable." }, { status: 503, headers });
      artwork.set(page.backgroundImageUrl, image);
    }
    const pdf = await buildInvitationPdf(resolved.map(page => ({ ...page,
      backgroundImageUrl: page.backgroundImageUrl ? artwork.get(page.backgroundImageUrl) : undefined,
    })), { brideName: "", groomName: "", coupleNames: "", weddingDateDisplay: "" });
    const slug = theme.slug.replace(/[^a-z0-9-]/gi, "-");
    return new Response(new Uint8Array(pdf), { headers: { ...headers, "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${slug}.pdf"` } });
  } catch (error) {
    return Response.json({ error: error instanceof Error && ["Fill in ", "Include ", "The selected "].some(prefix => error.message.startsWith(prefix))
      ? error.message : "The PDF could not be generated." }, { status: 422, headers });
  }
}

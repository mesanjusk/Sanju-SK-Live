import { createHash } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { canManageWeddingPdfs } from "@/lib/pdf-studio-auth";
import { buildInvitationPdf } from "@/lib/pdf/build-invitation-pdf";
import { fetchPdfImage } from "@/lib/pdf/images";
import { weddingPdfMaxDownloadBytes } from "@/lib/wedding-pdf-download";
import { appearanceKey, customerDraftEdits, customerTextColors, draftPagesSchema, draftStylesSchema, draftValuesSchema, editable, matchesCustomerLayout, readWeddingPages, resolveDraft } from "@/lib/wedding-pdf";

const requestSchema = z.object({
  pages: draftPagesSchema, values: draftValuesSchema, styles: draftStylesSchema.optional(), adminPreview: z.boolean().optional(),
  review: z.literal(true).optional(), layoutRevision: z.string().regex(/^[a-f0-9]{64}$/).optional(),
}).strict().refine(input => !(input.adminPreview && (input.review || input.layoutRevision)) && !(input.review && input.layoutRevision));
const headers = { "Cache-Control": "private, no-store" };
export const runtime = "nodejs";
let activeExports = 0;

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!/^[a-f0-9]{24}$/.test(id)) return new Response(null, { status: 404, headers });
  const maxBody = 96 * 1024;
  const stream = request.body?.getReader();
  if (!stream) return new Response(null, { status: 400, headers });
  let size = 0, json = "";
  const decoder = new TextDecoder();
  try {
    for (;;) {
      const { done, value } = await stream.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBody) {
        void stream.cancel().catch(() => {});
        return new Response(null, { status: 413, headers });
      }
      json += decoder.decode(value, { stream: true });
    }
  } catch {
    return new Response(null, { status: request.signal.aborted ? 499 : 400, headers });
  } finally {
    stream.releaseLock();
  }
  let input;
  try { input = requestSchema.parse(JSON.parse(json + decoder.decode())); }
  catch { return Response.json({ error: "Invalid PDF draft." }, { status: 400, headers }); }

  const theme = await db.theme.findFirst({
    where: { id, type: "PDF" },
    select: { slug: true, isPublished: true, templates: { select: { pages: true }, orderBy: { createdAt: "asc" }, take: 1 } },
  });
  if (!theme || (!theme.isPublished && (input.review || input.layoutRevision))) return new Response(null, { status: 404, headers });
  const staff = (!theme.isPublished || input.adminPreview === true) && await canManageWeddingPdfs();
  if (!theme.isPublished && !staff) return new Response(null, { status: 404, headers });
  if (input.adminPreview && !staff) return new Response(null, { status: 403, headers });
  const pages = readWeddingPages(theme.templates[0]?.pages);
  if (!pages.length) return new Response(null, { status: 404, headers });
  if (!input.adminPreview && !matchesCustomerLayout(pages, input.pages)) {
    return Response.json({ error: "The selected page layout is fixed for customer downloads. Refresh the editor and try again." }, { status: 422, headers });
  }
  if (request.signal.aborted) return new Response(null, { status: 499, headers });
  const reviewed = input.review || input.layoutRevision;
  let layoutRevision: string | undefined;
  if (reviewed) {
    // Only the approved template contributes to this version marker. Never
    // return the customer edits, a hash of them, or an order-like reference.
    layoutRevision = createHash("sha256").update(JSON.stringify({ id, pages })).digest("hex");
    if (input.layoutRevision && input.layoutRevision !== layoutRevision) {
      return Response.json({ error: "The selected template has changed. Reload this page before reviewing again." }, { status: 409, headers });
    }
    const styles = input.styles ?? {};
    const permitted = customerDraftEdits(pages, input.values, styles);
    if (Object.keys(permitted.values).length !== Object.keys(input.values).length ||
        Object.keys(permitted.styles).length !== Object.keys(styles).length ||
        pages.some(page => page.placeholders.some(field => {
          const choice = styles[appearanceKey(page.id, field)]?.color?.toLowerCase();
          return editable(field) && choice !== undefined && !customerTextColors(page, field).includes(choice);
        }))) {
      return Response.json({ error: "The selected text options have changed. Reload this page and try again." }, { status: 422, headers });
    }
  }
  if (!input.review && activeExports >= 2) return Response.json({ error: "The PDF studio is busy. Try again shortly." },
    { status: 503, headers: { ...headers, "Retry-After": "5" } });
  if (!input.review) activeExports++;
  // Cumulative background wait is bounded. CPU rendering already in progress
  // cannot be interrupted by the browser and retains its concurrency slot.
  const deadline = AbortSignal.any([request.signal, AbortSignal.timeout(35_000)]);
  const interrupted = () => request.signal.aborted
    ? new Response(null, { status: 499, headers })
    : Response.json({ error: "PDF preparation timed out. Try again." }, { status: 503, headers });
  try {
    if (deadline.aborted) return interrupted();
    const resolved = resolveDraft(pages, input.pages, input.values, input.styles);
    if (input.review) return Response.json({ pageCount: resolved.length, layoutRevision }, { headers });
    const artwork = new Map<string, string>();
    let imageSize = 0;
    for (const page of resolved) {
      if (!page.backgroundImageUrl || artwork.has(page.backgroundImageUrl)) continue;
      if (deadline.aborted) return interrupted();
      const image = await fetchPdfImage(page.backgroundImageUrl, "error", deadline);
      if (deadline.aborted) return interrupted();
      if (!image) return Response.json({ error: "A page background is temporarily unavailable." }, { status: 503, headers });
      imageSize += image.length;
      if (imageSize > 16 * 1024 * 1024) return Response.json({ error: "This template has too much background artwork for one PDF." }, { status: 422, headers });
      artwork.set(page.backgroundImageUrl, image);
    }
    if (deadline.aborted) return interrupted();
    const pdf = await buildInvitationPdf(resolved.map(page => ({ ...page,
      backgroundImageUrl: page.backgroundImageUrl ? artwork.get(page.backgroundImageUrl) : undefined,
    })), { brideName: "", groomName: "", coupleNames: "", weddingDateDisplay: "" });
    if (deadline.aborted) return interrupted();
    if (pdf.byteLength > weddingPdfMaxDownloadBytes) return Response.json({
      error: "This template has too much background artwork for one PDF.",
    }, { status: 422, headers });
    const slug = theme.slug.replace(/[^a-z0-9-]/gi, "-");
    return new Response(new Uint8Array(pdf), { headers: { ...headers, "Content-Type": "application/pdf", "Content-Length": String(pdf.byteLength),
      "Content-Disposition": `attachment; filename="${slug}.pdf"` } });
  } catch (error) {
    if (deadline.aborted) return interrupted();
    if (error instanceof Error && ["Fill in ", "Include ", "The selected "].some(prefix => error.message.startsWith(prefix)))
      return Response.json({ error: error.message }, { status: 422, headers });
    return Response.json({ error: "The PDF could not be generated. Try again." }, { status: 503, headers });
  } finally { if (!input.review) activeExports--; }
}

// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
vi.mock("@/lib/db", () => ({ db: { theme: { findFirst: vi.fn() } } }));
vi.mock("@/lib/pdf-studio-auth", () => ({ canManageWeddingPdfs: vi.fn() }));
vi.mock("@/lib/pdf/build-invitation-pdf", () => ({ buildInvitationPdf: vi.fn() }));
vi.mock("@/lib/pdf/images", () => ({ fetchPdfImage: vi.fn() }));
import { db } from "@/lib/db";
import { canManageWeddingPdfs } from "@/lib/pdf-studio-auth";
import { buildInvitationPdf } from "@/lib/pdf/build-invitation-pdf";
import { fetchPdfImage } from "@/lib/pdf/images";
import { POST } from "./route";

const id = "000000000000000000000001";
const context = { params: Promise.resolve({ id }) };
const payload = { pages: [{ id: "cover", source: "cover", included: true }], values: {} };
function request(signal?: AbortSignal, data: unknown = payload) {
  return new Request("https://store.example/api/wedding-pdfs/" + id, { method: "POST", body: JSON.stringify(data), signal });
}
const photo = "https://res.cloudinary.com/demo/image/upload/v1/synthetic.png";
const file = Buffer.from("%PDF-1.7\nsynthetic\n%%EOF\n");
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(db.theme.findFirst).mockResolvedValue({
    slug: "demo", isPublished: true, templates: [{ pages: [{ id: "cover", backgroundImageUrl: photo }] }],
  } as never);
  vi.mocked(fetchPdfImage).mockResolvedValue("data:image/png;base64,AAAA");
  vi.mocked(buildInvitationPdf).mockResolvedValue(file);
});

it("returns the declared PDF length with the same compiled template and private caching", async () => {
  const result = await POST(request(), context);
  expect(result.status).toBe(200);
  expect(result.headers.get("content-type")).toBe("application/pdf");
  expect(result.headers.get("content-length")).toBe(String(file.byteLength));
  expect(result.headers.get("cache-control")).toBe("private, no-store");
  expect(Buffer.from(await result.arrayBuffer())).toEqual(file);
  expect(buildInvitationPdf).toHaveBeenCalledWith([expect.objectContaining({
    id: "cover", backgroundImageUrl: "data:image/png;base64,AAAA",
  })], expect.any(Object));
});

it("stops an interrupted request before rendering and releases the export slot", async () => {
  const controller = new AbortController();
  vi.mocked(fetchPdfImage).mockImplementationOnce(async (_url, _redirect, signal) => {
    expect(signal?.aborted).toBe(false);
    controller.abort();
    expect(signal?.aborted).toBe(true);
    return null;
  });
  const result = await POST(request(controller.signal), context);
  expect(result.status).toBe(499);
  expect(buildInvitationPdf).not.toHaveBeenCalled();
  expect((await POST(request(), context)).status).toBe(200);
});

it("fails a third concurrent render with retry guidance and unchanged limits", async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  let bothStarted!: () => void;
  const active = new Promise<void>((resolve) => { bothStarted = resolve; });
  let starts = 0;
  vi.mocked(fetchPdfImage).mockImplementation(async () => {
    if (++starts === 2) bothStarted();
    await gate;
    return "data:image/png;base64,AAAA";
  });
  const first = POST(request(), context), second = POST(request(), context);
  await active;
  try {
    const third = await POST(request(), context);
    expect(third.status).toBe(503);
    expect(third.headers.get("retry-after")).toBe("5");
  } finally {
    release();
    expect((await first).status).toBe(200);
    expect((await second).status).toBe(200);
  }
});


it("rejects customer page rearrangement, layout and media fields, even if styled text is present", async () => {
  vi.mocked(db.theme.findFirst).mockResolvedValue({
    slug: "demo", isPublished: true, templates: [{ pages: [{ id: "cover" }, { id: "extra", optional: true, repeatable: true }] }],
  } as never);
  const pages = [payload.pages[0], { id: "extra", source: "extra", included: true }];
  expect((await POST(request(undefined, { ...payload, pages: pages.slice().reverse() }), context)).status).toBe(422);
  expect((await POST(request(undefined, { ...payload, pages: [pages[0], { ...pages[1], included: false }] }), context)).status).toBe(422);
  expect((await POST(request(undefined, { ...payload, pages: [...pages, { id: "copy", source: "extra", included: true }] }), context)).status).toBe(422);
  expect((await POST(request(undefined, { ...payload, pages, backgroundImageUrl: photo }), context)).status).toBe(400);
  expect((await POST(request(undefined, { ...payload, pages, styles: { field: { x: 50 } } }), context)).status).toBe(400);
  expect(buildInvitationPdf).not.toHaveBeenCalled();
});

it("lets authenticated staff preview choose optional pages without giving anonymous clients that mode", async () => {
  vi.mocked(db.theme.findFirst).mockResolvedValue({
    slug: "demo", isPublished: true, templates: [{ pages: [{ id: "cover" }, { id: "extra", optional: true }] }],
  } as never);
  const body = { ...payload, adminPreview: true, pages: [...payload.pages, { id: "extra", source: "extra", included: false }] };
  vi.mocked(canManageWeddingPdfs).mockResolvedValue(false);
  expect((await POST(request(undefined, body), context)).status).toBe(403);
  expect(buildInvitationPdf).not.toHaveBeenCalled();
  vi.mocked(canManageWeddingPdfs).mockResolvedValue(true);
  expect((await POST(request(undefined, body), context)).status).toBe(200);
});

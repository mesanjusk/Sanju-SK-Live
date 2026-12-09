// @vitest-environment node
import { expect, it, vi } from "vitest";
import { fetchWeddingPdf, weddingPdfMaxDownloadBytes } from "./wedding-pdf-download";

const body = "%PDF-1.7\nsynthetic\n%%EOF\n";
const draft = {
  themeId: "test-theme",
  pages: [{ id: "cover", source: "cover", included: true }],
  values: { names: "Demo Couple" },
};
const pdfHeaders = { "Content-Type": "application/pdf" };
const testSignal = () => new AbortController().signal;

it("reports real bytes only after receiving PDF response headers and keeps the same draft request", async () => {
  const encoder = new TextEncoder();
  const response = new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(body.slice(0, 5)));
      controller.enqueue(encoder.encode(body.slice(5)));
      controller.close();
    },
  }), { headers: { ...pdfHeaders, "Content-Length": String(body.length), "Content-Disposition": 'attachment; filename="custom.pdf"' } });
  const onTransfer = vi.fn();
  const requester = vi.fn().mockResolvedValue(response);
  const signal = testSignal();
  const result = await fetchWeddingPdf({ ...draft, signal, requester, onTransfer });
  expect(requester).toHaveBeenCalledWith("/api/wedding-pdfs/test-theme", expect.objectContaining({
    method: "POST", body: JSON.stringify({ pages: draft.pages, values: draft.values }), signal,
  }));
  expect(onTransfer.mock.calls.map(([entry]) => entry)).toEqual([0, 5, body.length].map(received => ({ received, total: body.length })));
  expect(await result.blob.text()).toBe(body);
  expect(result.filename).toBe("custom.pdf");
});

it("rejects HTML, oversized files and incomplete PDF bytes", async () => {
  const execute = (response: Response) => fetchWeddingPdf({
    ...draft, signal: testSignal(), requester: vi.fn().mockResolvedValue(response), onTransfer: vi.fn(),
  });
  await expect(execute(new Response("<html>site error</html>", { headers: { "Content-Type": "text/html" } }))).rejects.toThrow(/valid PDF/);
  await expect(execute(new Response(body, { headers: {
    ...pdfHeaders, "Content-Length": String(weddingPdfMaxDownloadBytes + 1),
  } }))).rejects.toThrow(/too large/);
  await expect(execute(new Response("%PDF-1.7\nincomplete", { headers: pdfHeaders }))).rejects.toThrow(/valid PDF/);
  await expect(execute(new Response(body, { headers: { ...pdfHeaders, "Content-Length": String(body.length + 10) } }))).rejects.toThrow(/valid PDF/);
});

it("stops after cancellation while bytes are being transferred", async () => {
  const controller = new AbortController();
  const cancel = vi.fn();
  const response = new Response(new ReadableStream({
    start(stream) { stream.enqueue(new TextEncoder().encode("%PDF-")); }, cancel,
  }), { headers: pdfHeaders });
  const transferring = vi.fn(({ received }) => { if (received) controller.abort("cancelled"); });
  await expect(fetchWeddingPdf({
    ...draft, signal: controller.signal, requester: vi.fn().mockResolvedValue(response), onTransfer: transferring,
  })).rejects.toBe("cancelled");
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(transferring).toHaveBeenCalledTimes(2);
});

it("offers retry for busy exports, but never displays unrelated server diagnostics", async () => {
  const execute = (response: Response) => fetchWeddingPdf({
    ...draft, signal: testSignal(), requester: vi.fn().mockResolvedValue(response), onTransfer: vi.fn(),
  });
  await expect(execute(Response.json({ error: "internal computer stack" }, { status: 503, headers: { "Retry-After": "5" } })))
    .rejects.toMatchObject({ message: /studio is busy/, retry: true });
  await expect(execute(Response.json({ error: "internal computer stack" }, { status: 422 })))
    .rejects.toMatchObject({ message: "Check the selected pages and required text.", retry: false });
});

it("accepts bytes produced by the actual Wedding PDF renderer", async () => {
  const { buildInvitationPdf } = await import("@/lib/pdf/build-invitation-pdf");
  const { readWeddingPages } = await import("@/lib/wedding-pdf");
  const pages = readWeddingPages([{ id: "cover", placeholders: [
    { id: "text", field: "STATIC", x: 10, y: 20, width: 80, staticText: "Test invitation" },
  ] }]);
  const pdf = await buildInvitationPdf(pages, { brideName: "", groomName: "", coupleNames: "", weddingDateDisplay: "" });
  const response = new Response(new Uint8Array(pdf), {
    headers: { ...pdfHeaders, "Content-Length": String(pdf.length) },
  });
  const { blob } = await fetchWeddingPdf({ ...draft, signal: testSignal(),
    requester: vi.fn().mockResolvedValue(response), onTransfer: vi.fn(),
  });
  expect(blob.size).toBe(pdf.length);
});

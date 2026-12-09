import type { DraftPages, DraftStyles } from "@/lib/wedding-pdf";

export const weddingPdfDownloadTimeoutMs = 60_000;
export const weddingPdfMaxDownloadBytes = 24 * 1024 * 1024;

export type WeddingPdfTransfer = { received: number; total: number | null };

export class WeddingPdfDownloadError extends Error {
  constructor(message: string, readonly retry: boolean) {
    super(message);
  }
}

async function describeFailure(response: Response) {
  if (response.status === 404) return new WeddingPdfDownloadError("This PDF template is unavailable.", false);
  if (response.status === 409) return new WeddingPdfDownloadError("The selected template has changed. Reload this page before reviewing again.", false);
  if (response.status === 413) return new WeddingPdfDownloadError("Shorten the custom text or remove extra pages before downloading.", false);
  if (response.status === 429 || response.status === 503) {
    return new WeddingPdfDownloadError(
      response.headers.has("Retry-After") ? "The PDF studio is busy. Try again shortly." : "Your PDF is temporarily unavailable.",
      true,
    );
  }
  if (response.status === 400 || response.status === 422) {
    const problem = await response.json().catch(() => null);
    const detail = typeof problem?.error === "string" ? problem.error : "";
    const allowed = /^(?:Fill in |Include |The selected |This template has too much background artwork)/.test(detail)
      && detail.length <= 180 && !/[\r\n]/.test(detail);
    return new WeddingPdfDownloadError(allowed ? detail : "Check the selected pages and required text.", false);
  }
  return new WeddingPdfDownloadError("Your PDF is temporarily unavailable.", true);
}

type DraftRequest = {
  themeId: string;
  pages: DraftPages;
  values: Record<string, string>;
  styles?: DraftStyles;
  signal: AbortSignal;
  requester?: typeof fetch;
};

export async function reviewWeddingPdf({ themeId, pages, values, styles, signal, requester = fetch }: DraftRequest) {
  const response = await requester("/api/wedding-pdfs/" + encodeURIComponent(themeId), {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pages, values, styles, review: true }), signal, cache: "no-store",
  });
  signal.throwIfAborted();
  if (!response.ok) throw await describeFailure(response);
  const result = await response.json().catch(() => null);
  signal.throwIfAborted();
  if (!result || !Number.isInteger(result.pageCount) || result.pageCount !== pages.length ||
      typeof result.layoutRevision !== "string" || !/^[a-f0-9]{64}$/.test(result.layoutRevision)) {
    throw new WeddingPdfDownloadError("The PDF review is temporarily unavailable.", true);
  }
  return { pageCount: result.pageCount as number, layoutRevision: result.layoutRevision as string };
}

export async function fetchWeddingPdf({
  themeId, pages, values, styles, adminPreview, layoutRevision, signal, onTransfer, requester = fetch,
}: {
  themeId: string;
  pages: DraftPages;
  values: Record<string, string>;
  styles?: DraftStyles;
  adminPreview?: boolean;
  layoutRevision?: string;
  signal: AbortSignal;
  onTransfer: (value: WeddingPdfTransfer) => void;
  requester?: typeof fetch;
}) {
  const response = await requester("/api/wedding-pdfs/" + encodeURIComponent(themeId), {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pages, values, styles, layoutRevision, ...(adminPreview ? { adminPreview: true } : {}) }), signal, cache: "no-store",
  });
  signal.throwIfAborted();
  if (!response.ok) throw await describeFailure(response);
  const invalid = () => new WeddingPdfDownloadError("The server did not send a valid PDF. Try again.", true);
  const tooLarge = () => new WeddingPdfDownloadError("This PDF is too large to download here. Remove optional pages and try again.", false);
  if (!/^application\/pdf(?:\s*;|$)/i.test(response.headers.get("Content-Type") ?? "") || !response.body) {
    void response.body?.cancel().catch(() => {});
    throw invalid();
  }
  const declared = Number(response.headers.get("Content-Length") ?? 0);
  const total = Number.isSafeInteger(declared) && declared > 0 && !response.headers.has("Content-Encoding") ? declared : null;
  if (total !== null && total > weddingPdfMaxDownloadBytes) {
    void response.body.cancel().catch(() => {});
    throw tooLarge();
  }
  onTransfer({ received: 0, total });

  const reader = response.body.getReader();
  const chunks: ArrayBuffer[] = [];
  let received = 0, complete = false;
  try {
    for (;;) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) { complete = true; break; }
      received += value.byteLength;
      if (received > weddingPdfMaxDownloadBytes) throw tooLarge();
      // Copy to an ArrayBuffer so both browser and Node test chunks are valid BlobParts.
      chunks.push(new Uint8Array(value).buffer);
      onTransfer({ received, total });
    }
  } finally {
    if (!complete) void reader.cancel().catch(() => {});
    reader.releaseLock();
  }

  const blob = new Blob(chunks, { type: "application/pdf" });
  if (received < 10 || (total !== null && received !== total) ||
    (await blob.slice(0, 5).text()) !== "%PDF-" || !/%%EOF\s*$/.test(await blob.slice(-1024).text())) throw invalid();
  signal.throwIfAborted();
  const disposition = response.headers.get("Content-Disposition") ?? "";
  const filename = disposition.match(/filename="([a-z0-9_-]{1,100}\.pdf)"/i)?.[1] ?? "wedding-invitation.pdf";
  return { blob, filename };
}

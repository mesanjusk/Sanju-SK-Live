import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("@/lib/wedding-pdf-download", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/wedding-pdf-download")>(),
  fetchWeddingPdf: vi.fn(),
  reviewWeddingPdf: vi.fn(),
}));
import { WeddingPdfEditor } from "./wedding-pdf-editor";
import { fetchWeddingPdf, reviewWeddingPdf, WeddingPdfDownloadError } from "@/lib/wedding-pdf-download";
import { readWeddingPages } from "@/lib/wedding-pdf";

const pages = readWeddingPages([{ id: "cover", placeholders: [{
  id: "names", field: "STATIC", x: 10, y: 20, width: 80, editable: true, label: "Names",
}] }]);
const fetchPdf = vi.mocked(fetchWeddingPdf);
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(reviewWeddingPdf).mockImplementation(async ({ pages }) => ({ pageCount: pages.length, layoutRevision: "a".repeat(64) }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it("shows true transfer state and can cancel without losing personalization", async () => {
  fetchPdf.mockImplementation(({ signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  }));
  render(<WeddingPdfEditor themeId="synthetic" pages={pages} adminPreview />);
  const names = screen.getByLabelText("Names");
  fireEvent.change(names, { target: { value: "Demo couple" } });
  fireEvent.click(screen.getByRole("button", { name: /Download PDF/ }));
  await screen.findByText("Preparing the PDF…");
  expect(screen.queryByRole("progressbar")).toBeNull();
  act(() => fetchPdf.mock.calls[0][0].onTransfer({ received: 25, total: 100 }));
  expect(screen.getByRole("progressbar")).toHaveAttribute("value", "25");
  fireEvent.click(screen.getByRole("button", { name: "Cancel download" }));
  await screen.findByText("Download cancelled. Your changes are still here.");
  expect(names).toHaveValue("Demo couple");
  expect(screen.getByRole("button", { name: /Download PDF/ })).toBeEnabled();
});

it("offers explicit retry after a recoverable service error", async () => {
  fetchPdf.mockRejectedValue(new WeddingPdfDownloadError("The PDF studio is busy. Try again shortly.", true));
  render(<WeddingPdfEditor themeId="retry" pages={pages} adminPreview />);
  fireEvent.click(screen.getByRole("button", { name: /Download PDF/ }));
  expect(await screen.findByRole("alert")).toHaveTextContent(/studio is busy/);
  fireEvent.click(screen.getByRole("button", { name: /Retry PDF/ }));
  await waitFor(() => expect(fetchPdf).toHaveBeenCalledTimes(2));
});

it("customers edit only permitted text, colour and style with matching draft and visible preview", async () => {
  fetchPdf.mockRejectedValue(new WeddingPdfDownloadError("Temporary error", true));
  const doc = readWeddingPages([
    { id: "cover", placeholders: [{ id: "names", field: "STATIC", editable: true, label: "Names", x: 10, y: 20, width: 80, staticText: "Original text" }] },
    { id: "static", optional: true, repeatable: true, placeholders: [{ id: "title", field: "STATIC", x: 10, y: 20, width: 80, staticText: "Fixed caption" }] },
  ]);
  const themeId = "customer-demo";
  localStorage.setItem("sk-wedding-pdf:" + themeId, JSON.stringify({
    draft: [{ id: "copy", source: "static", included: true }, { id: "cover", source: "cover", included: true }],
    values: { '["cover","names"]': "Own text", '["copy","title"]': "Forbidden copy" },
  }));
  try {
    render(<WeddingPdfEditor themeId={themeId} pages={doc} />);
    expect(screen.queryByText("Manage pages")).toBeNull();
    expect(screen.getByLabelText("Names")).toHaveValue("Own text");
    fireEvent.change(screen.getByLabelText("Text colour for Names"), { target: { value: "#245247" } });
    fireEvent.change(screen.getByLabelText("Text style for Names"), { target: { value: "bold" } });
    expect(screen.getByText("Own text", { selector: "span" })).toHaveStyle({ color: "#245247", fontWeight: "700" });
    fireEvent.click(screen.getByRole("button", { name: /Review PDF/ }));
    await screen.findByText("Review your PDF");
    expect(fetchPdf).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("Names")).toBeNull();
    expect(screen.getByText("Own text", { selector: "span" })).toHaveStyle({ color: "#245247", fontWeight: "700" });
    fireEvent.click(screen.getByRole("button", { name: /Download PDF/ }));
    await waitFor(() => expect(fetchPdf).toHaveBeenCalledWith(expect.objectContaining({
      adminPreview: false, layoutRevision: "a".repeat(64), values: { '["cover","names"]': "Own text" },
      styles: { '["cover","names"]': { color: "#245247", emphasis: "bold" } },
      pages: [{ id: "cover", source: "cover", included: true }, { id: "static", source: "static", included: true }],
    })));
    fireEvent.click(screen.getByRole("button", { name: "Back to editing" }));
    fireEvent.change(screen.getByLabelText("Names"), { target: { value: "New draft" } });
    expect(screen.queryByRole("button", { name: /Download PDF/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Review PDF/ }));
    await waitFor(() => expect(reviewWeddingPdf).toHaveBeenLastCalledWith(expect.objectContaining({ values: { '["cover","names"]': "New draft" } })));
    await screen.findByText("Review your PDF");
    fireEvent.click(screen.getByRole("button", { name: "Back to editing" }));
    fireEvent.change(screen.getByLabelText("Preview page"), { target: { value: "static" } });
    expect(screen.getByText("This page has no editable text.")).toBeVisible();
    expect(screen.queryByLabelText(/Text style for/)).toBeNull();
    expect(screen.queryByLabelText(/Text colour for/)).toBeNull();
  } finally { localStorage.removeItem("sk-wedding-pdf:" + themeId); }
});

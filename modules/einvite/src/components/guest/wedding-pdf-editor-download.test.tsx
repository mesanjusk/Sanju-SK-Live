import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("@/lib/wedding-pdf-download", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/wedding-pdf-download")>(),
  fetchWeddingPdf: vi.fn(),
}));
import { WeddingPdfEditor } from "./wedding-pdf-editor";
import { fetchWeddingPdf, WeddingPdfDownloadError } from "@/lib/wedding-pdf-download";
import { readWeddingPages } from "@/lib/wedding-pdf";

const pages = readWeddingPages([{ id: "cover", placeholders: [{
  id: "names", field: "STATIC", x: 10, y: 20, width: 80, editable: true, label: "Names",
}] }]);
const fetchPdf = vi.mocked(fetchWeddingPdf);
beforeEach(() => {
  vi.resetAllMocks();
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

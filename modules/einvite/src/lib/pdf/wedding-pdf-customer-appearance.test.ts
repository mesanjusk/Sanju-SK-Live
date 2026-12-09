// @vitest-environment node
import { inflateSync } from "node:zlib";
import { expect, it } from "vitest";
import { appearanceKey, initialDraft, readWeddingPages, resolveDraft, valueKey } from "@/lib/wedding-pdf";
import { buildInvitationPdf } from "./build-invitation-pdf";

it("prints the permitted RGB colour and bold font in a real downloadable PDF", async () => {
  const pages = readWeddingPages([{ id: "cover", placeholders: [{
    id: "names", field: "STATIC", label: "Names", editable: true, fontFamily: "Helvetica",
    x: 12, y: 20, width: 60, color: "#1a1a1a", fontSize: 18,
  }] }]);
  const field = pages[0].placeholders[0];
  const resolved = resolveDraft(pages, initialDraft(pages), { [valueKey("cover", field)]: "Test invitation" }, {
    [appearanceKey("cover", field)]: { color: "#245247", emphasis: "bold" },
  });
  const pdf = await buildInvitationPdf(resolved, {
    brideName: "", groomName: "", coupleNames: "", weddingDateDisplay: "",
  });
  const bytes = pdf.toString("latin1");
  expect(bytes).toMatch(/^%PDF-/);
  expect(bytes).toMatch(/\/BaseFont \/Helvetica-Bold\b/);
  const streams = Array.from(bytes.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g), match => {
    try { return inflateSync(Buffer.from(match[1], "latin1")).toString("latin1"); }
    catch { return match[1]; }
  });
  const colors = streams.flatMap(stream => Array.from(stream.matchAll(/([0-9.]+) ([0-9.]+) ([0-9.]+) scn\b/g),
    match => match.slice(1).map(Number)));
  expect(colors.some(rgb => rgb.every((channel, i) => Math.abs(channel - [36, 82, 71][i] / 255) < 0.00001))).toBe(true);
});

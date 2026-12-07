import { describe, expect, it } from "vitest";
import { initialDraft, readWeddingPages, resolveDraft, valueKey } from "@/lib/wedding-pdf";

const pages = readWeddingPages([
  { id: "cover", size: "PORTRAIT", placeholders: [{ id: "names", field: "STATIC", x: 10, y: 20,
    width: 80, editable: true, required: true, label: "Couple’s names", sharedKey: "couple" }] },
  { id: "event", optional: true, repeatable: true, placeholders: [{ id: "time", field: "STATIC",
    x: 10, y: 20, width: 80, editable: true }] },
]);

describe("wedding PDF draft", () => {
  it("keeps page order, hides optional pages and keeps repeated function values independent", () => {
    const [cover, event] = initialDraft(pages);
    const copy = { id: "copy", source: "event", included: true };
    const resolved = resolveDraft(pages, [copy, { ...event, included: false }, cover], {
      "shared:couple": "Nina and Sam", [valueKey("copy", pages[1].placeholders[0])]: "7 PM",
    });
    expect(resolved.map(page => page.id)).toEqual(["copy", "cover"]);
    expect(resolved.map(page => page.placeholders[0].staticText)).toEqual(["7 PM", "Nina and Sam"]);
  });

  it("rejects missing required text and unauthorized page changes", () => {
    const [cover, event] = initialDraft(pages);
    expect(() => resolveDraft(pages, [cover, event], {})).toThrow("Fill in Couple’s names");
    expect(() => resolveDraft(pages, [event], {})).toThrow("Include all required pages");
    expect(() => resolveDraft(pages, [{ ...cover, id: "copy" }, cover], {})).toThrow("selected pages");
    expect(() => resolveDraft(pages, [{ ...cover, included: false }, event], {})).toThrow("selected pages");
  });

  it("does not expose unsupported background URLs", () => {
    expect(readWeddingPages([{ id: "cover", backgroundImageUrl: "http://localhost/private" }])[0].backgroundImageUrl).toBeUndefined();
  });
});

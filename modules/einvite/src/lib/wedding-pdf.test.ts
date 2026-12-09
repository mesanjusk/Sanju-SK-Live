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

import { appearanceKey, customerDraftEdits, customerTextColors, draftStylesSchema, matchesCustomerLayout } from "@/lib/wedding-pdf";

const styledPages = readWeddingPages([
  { id: "cover", backgroundColor: "#ffffff", placeholders: [
    { id: "names", field: "STATIC", editable: true, x: 10, y: 15, width: 80, fontSize: 20, color: "#14253a", staticText: "Names" },
    { id: "fixed", field: "STATIC", editable: false, x: 12, y: 60, width: 50, fontSize: 15, bold: true,
      color: "#7a2e2e", staticText: "Fixed caption" },
  ] },
  { id: "event", optional: true, repeatable: true, placeholders: [] },
]);

it("customer selections update only style properties allowed on an editable text field", () => {
  const [cover] = styledPages;
  const [names, fixed] = cover.placeholders;
  expect(customerTextColors(cover, names)).toContain("#245247");
  expect(customerTextColors(cover, fixed)).toEqual([]);
  const input = {
    [appearanceKey("cover", names)]: { color: "#245247", emphasis: "bold" as const },
    [appearanceKey("cover", fixed)]: { color: "#245247", emphasis: "regular" as const },
  };
  const resolved = resolveDraft(styledPages, initialDraft(styledPages), {
    [valueKey("cover", names)]: "Synthetic couple",
    [valueKey("cover", fixed)]: "Cannot override",
  }, input);
  expect(resolved[0].placeholders).toMatchObject([
    { staticText: "Synthetic couple", fontSize: 20, x: 10, y: 15, width: 80, color: "#245247", bold: true },
    { staticText: "Fixed caption", fontSize: 15, x: 12, y: 60, width: 50, color: "#7a2e2e", bold: true },
  ]);
  expect(resolveDraft(styledPages, initialDraft(styledPages), {}, {
    [appearanceKey("cover", names)]: { color: "#ff00ff" },
  })[0].placeholders[0]).toMatchObject({ color: "#14253a", bold: false });
  expect(cover.placeholders[0].color).toBe("#14253a");
  expect(draftStylesSchema.safeParse({ [appearanceKey("cover", names)]: { fontSize: 120 } }).success).toBe(false);
  expect(draftStylesSchema.safeParse({ [appearanceKey("cover", names)]: { emphasis: "custom" } }).success).toBe(false);
});

it("keeps only current permitted customer draft values and refuses changed page plans", () => {
  const [cover] = styledPages;
  const [nameKey, fixedKey] = cover.placeholders.map(field => appearanceKey("cover", field));
  expect(customerDraftEdits(styledPages, { [nameKey]: "Keep", [fixedKey]: "Drop", deleted: "Drop" }, {
    [nameKey]: { emphasis: "bold" }, [fixedKey]: { emphasis: "regular" }, deleted: { emphasis: "regular" },
  })).toEqual({ values: { [nameKey]: "Keep" }, styles: { [nameKey]: { emphasis: "bold" } } });
  const draft = initialDraft(styledPages);
  expect(matchesCustomerLayout(styledPages, draft)).toBe(true);
  expect(matchesCustomerLayout(styledPages, draft.slice().reverse())).toBe(false);
  expect(matchesCustomerLayout(styledPages, [draft[0], { ...draft[1], included: false }])).toBe(false);
  expect(matchesCustomerLayout(styledPages, [...draft, { id: "copy", source: "event", included: true }])).toBe(false);
});

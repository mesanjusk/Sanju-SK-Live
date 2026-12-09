import { z } from "zod";
import { PDF_PAGE_SIZES, pdfTemplatePagesSchema, type PdfPlaceholder, type PdfTemplatePage } from "@/lib/validations/pdf-template";

export const storefrontPdfSlugPrefix = "sk-wedding-pdf-";

export const maxPdfPages = 16;
export const draftPagesSchema = z.array(z.object({
  id: z.string().min(1).max(100),
  source: z.string().min(1).max(100),
  included: z.boolean(),
}).strict()).min(1).max(maxPdfPages);
export const draftValuesSchema = z.record(z.string().max(205), z.string().max(500));
export type DraftPages = z.infer<typeof draftPagesSchema>;

const customerColor = z.string().regex(/^#[0-9a-f]{6}$/i);
export const draftStylesSchema = z.record(z.string().max(230), z.object({
  color: customerColor.optional(),
  emphasis: z.enum(["regular", "bold"]).optional(),
}).strict()).refine(styles => Object.keys(styles).length <= maxPdfPages * 32);
export type DraftStyles = z.infer<typeof draftStylesSchema>;

// Page ordering and page geometry always come from the approved customer
// layout. Staff preview can separately exercise optional or repeatable pages.
export function matchesCustomerLayout(pages: PdfTemplatePage[], draft: DraftPages) {
  return draft.length === pages.length && draft.every((row, i) =>
    row.id === pages[i].id && row.source === pages[i].id && row.included === true);
}

const safeTextColors = ["#1a1a1a", "#7a2e2e", "#245247", "#153964"];

export function customerTextColors(page: PdfTemplatePage, field: PdfPlaceholder) {
  if (!editable(field)) return [];
  const candidates = [field.color, ...page.placeholders.map(item => item.color), ...safeTextColors];
  return [...new Set(candidates.filter(color => customerColor.safeParse(color).success)
    .map(color => color.toLowerCase()))].slice(0, 8);
}

export function appearanceKey(instance: string, field: PdfPlaceholder) {
  // Copy/shared text can vary in appearance because each placement is
  // restricted to the palette of its own approved page.
  return JSON.stringify([instance, field.id]);
}

export function customerDraftEdits(pages: PdfTemplatePage[], values: Record<string, string>, styles: DraftStyles) {
  const text: Record<string, string> = {};
  const appearance: DraftStyles = {};
  for (const page of pages) for (const field of page.placeholders) {
    if (!editable(field)) continue;
    const textKey = valueKey(page.id, field), key = appearanceKey(page.id, field);
    if (Object.hasOwn(values, textKey)) text[textKey] = values[textKey];
    if (Object.hasOwn(styles, key)) appearance[key] = styles[key];
  }
  return { values: text, styles: appearance };
}

export function fieldAppearance(page: PdfTemplatePage, field: PdfPlaceholder, instance: string, styles: DraftStyles) {
  const original = { color: field.color, bold: field.bold };
  if (!editable(field)) return original;
  const choice = styles[appearanceKey(instance, field)];
  if (!choice) return original;
  const color = choice.color?.toLowerCase();
  return {
    color: color && customerTextColors(page, field).includes(color) ? color : original.color,
    bold: choice.emphasis === "bold" ? true : choice.emphasis === "regular" ? false : original.bold,
  };
}

export function backgroundUrl(value?: string | null) {
  try {
    const url = new URL(value ?? "");
    if (url.origin === "https://res.cloudinary.com" && !url.username && !url.password &&
      /^\/[\w-]+\/image\/upload\//.test(url.pathname)) return url.href;
  } catch {}
  return undefined;
}

export function readWeddingPages(input: unknown) {
  const parsed = pdfTemplatePagesSchema.safeParse(input);
  if (!parsed.success) return [];
  const pages = parsed.data;
  if (new Set(pages.map(page => page.id)).size !== pages.length ||
    !pages.some(page => !page.optional)) return [];
  return pages.map(page => ({ ...page, backgroundImageUrl: backgroundUrl(page.backgroundImageUrl) }));
}

export function initialDraft(pages: PdfTemplatePage[]): DraftPages {
  return pages.map(page => ({ id: page.id, source: page.id, included: true }));
}

export function editable(field: PdfPlaceholder) {
  return field.editable ?? field.field !== "STATIC";
}

export function valueKey(instance: string, field: PdfPlaceholder) {
  return field.sharedKey ? "shared:" + field.sharedKey : JSON.stringify([instance, field.id]);
}

export function fieldText(instance: string, field: PdfPlaceholder, values: Record<string, string>) {
  const fallback = field.staticText ?? "";
  return editable(field) ? values[valueKey(instance, field)] ?? fallback : fallback;
}

export function resolveDraft(pages: PdfTemplatePage[], draft: DraftPages, values: Record<string, string>, styles: DraftStyles = {}) {
  const sources = new Map(pages.map(page => [page.id, page]));
  const ids = new Set<string>();
  const result: PdfTemplatePage[] = [];
  for (const instance of draft) {
    const page = sources.get(instance.source);
    if (!page || ids.has(instance.id) ||
      (instance.id !== page.id && (!page.repeatable || sources.has(instance.id))) ||
      (!instance.included && !page.optional)) throw new Error("The selected pages are invalid.");
    ids.add(instance.id);
    if (!instance.included) continue;
    const placeholders = page.placeholders.map(field => {
      const content = fieldText(instance.id, field, values).trim();
      if (editable(field) && field.required && !content) throw new Error("Fill in " + (field.label || field.field) + ".");
      return { ...field, ...fieldAppearance(page, field, instance.id, styles), field: "STATIC" as const, staticText: content };
    });
    result.push({ ...page, id: instance.id, placeholders });
  }
  if (pages.some(page => !page.optional && !ids.has(page.id)) || !result.length) throw new Error("Include all required pages.");
  return result;
}

export function pageSize(page: PdfTemplatePage) {
  return PDF_PAGE_SIZES[page.size];
}

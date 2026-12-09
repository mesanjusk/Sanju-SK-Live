import { z } from "zod";
import { PDF_PAGE_SIZES, pdfTemplatePagesSchema, type PdfPlaceholder, type PdfTemplatePage } from "@/lib/validations/pdf-template";

export const storefrontPdfSlugPrefix = "sk-wedding-pdf-";

export const maxPdfPages = 16;
export const draftPagesSchema = z.array(z.object({
  id: z.string().min(1).max(100),
  source: z.string().min(1).max(100),
  included: z.boolean(),
})).min(1).max(maxPdfPages);
export const draftValuesSchema = z.record(z.string().max(205), z.string().max(500));
export type DraftPages = z.infer<typeof draftPagesSchema>;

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

export function hasWeddingPdfEdits(pages: PdfTemplatePage[]) {
  return pages.length > 1 || pages.some(page => page.optional || page.repeatable || page.placeholders.some(editable));
}

export function valueKey(instance: string, field: PdfPlaceholder) {
  return field.sharedKey ? "shared:" + field.sharedKey : JSON.stringify([instance, field.id]);
}

export function fieldText(instance: string, field: PdfPlaceholder, values: Record<string, string>) {
  const fallback = field.staticText ?? "";
  return editable(field) ? values[valueKey(instance, field)] ?? fallback : fallback;
}

export function resolveDraft(pages: PdfTemplatePage[], draft: DraftPages, values: Record<string, string>) {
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
      return { ...field, field: "STATIC" as const, staticText: content };
    });
    result.push({ ...page, id: instance.id, placeholders });
  }
  if (pages.some(page => !page.optional && !ids.has(page.id)) || !result.length) throw new Error("Include all required pages.");
  return result;
}

export function pageSize(page: PdfTemplatePage) {
  return PDF_PAGE_SIZES[page.size];
}

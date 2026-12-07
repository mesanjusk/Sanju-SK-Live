import { redirect } from "next/navigation";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { canManageWeddingPdfs } from "@/lib/pdf-studio-auth";
import { backgroundUrl, storefrontPdfSlugPrefix } from "@/lib/wedding-pdf";
import { Button } from "@/components/ui/button";

async function createTemplate(data: FormData) {
  "use server";
  if (!await canManageWeddingPdfs()) throw new Error("Admin access required.");
  const name = z.string().trim().min(1).max(80).parse(data.get("name"));
  const description = z.string().trim().max(500).parse(data.get("description"));
  const previewImage = backgroundUrl(String(data.get("cover") ?? ""));
  const slug = storefrontPdfSlugPrefix + randomUUID();
  const theme = await db.theme.create({ data: {
    name, slug, description, previewImage, type: "PDF", eventCategory: "wedding",
    colorPalette: { primary: "#56354d", accent: "#9b6d46", background: "#fffaf4" },
    fontPairing: { display: "Times-Roman", body: "Helvetica" },
    templates: { create: { name, slug: slug + "-classic", sectionOrder: [] } },
  } });
  redirect(data.get("studio") === "store" ? `/wedding-pdf-admin/${theme.id}` : `/admin/library/pdf-themes/${theme.id}`);
}

export function NewWeddingPdfForm({ store = false }: { store?: boolean }) {
  return <main className="max-w-lg space-y-5">
    <h1 className="text-2xl font-semibold">New wedding PDF</h1>
    <form action={createTemplate} className="grid gap-4">
      {store && <input type="hidden" name="studio" value="store" />}
      <label className="grid gap-1">Template name<input className="rounded border p-2" name="name" required maxLength={80}/></label>
      <label className="grid gap-1">Catalogue description<textarea className="rounded border p-2" name="description" maxLength={500}/></label>
      <label className="grid gap-1">Cloudinary cover image URL (optional)<input className="rounded border p-2" name="cover" type="url"/></label>
      <Button type="submit">Create draft and design pages</Button>
    </form>
  </main>;
}

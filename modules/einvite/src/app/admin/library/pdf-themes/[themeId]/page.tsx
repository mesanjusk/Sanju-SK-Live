import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";

import { db } from "@/lib/db";
import { PdfTemplateEditor } from "@/components/admin/pdf-template-editor";
import { WeddingPdfEditor } from "@/components/guest/wedding-pdf-editor";
import { ThemePublicationToggle } from "@/components/admin/theme-publication-toggle";
import { readWeddingPages } from "@/lib/wedding-pdf";
import { pdfTemplatePagesSchema } from "@/lib/validations/pdf-template";

export const metadata: Metadata = { title: "Design PDF Layout" };

export default async function PdfTemplateEditorPage({
  params,
}: {
  params: Promise<{ themeId: string }>;
}) {
  const { themeId } = await params;
  const theme = await db.theme.findUnique({ where: { id: themeId }, include: { templates: { orderBy: { createdAt: "asc" }, take: 1 } } });
  if (!theme || theme.type !== "PDF") notFound();

  const parsed = pdfTemplatePagesSchema.safeParse(theme.templates[0]?.pages);
  const pages = parsed.success ? parsed.data : [];
  const preview = readWeddingPages(pages);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link
          href="/admin/library/pdf-themes"
          className="text-muted-foreground hover:text-foreground mb-2 inline-flex items-center gap-1 text-sm"
        >
          <ArrowLeft className="size-4" />
          Back to PDF Themes
        </Link>
        <h1 className="font-display text-2xl">{theme.name} — page layout</h1>
        <p className="text-muted-foreground text-sm">
          Drag text boxes onto each page, bind them to a field (or write fixed text), and set a
          background image or color. This is what fills in with each couple&apos;s own details
          when they download their PDF.
        </p>
      </div>

      <ThemePublicationToggle themeId={theme.id} isPublished={theme.isPublished} />
      <PdfTemplateEditor themeId={theme.id} initialPages={pages} />
      {preview.length > 0 && <WeddingPdfEditor key={theme.templates[0]?.updatedAt.toISOString()} themeId={theme.id} pages={preview} adminPreview />}
    </div>
  );
}

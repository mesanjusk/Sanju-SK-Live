import Link from "next/link";
import { weddingPdfs } from "@/lib/public-wedding-pdfs";
import { WeddingPdfPreview } from "@/components/guest/wedding-pdf-editor";

export const metadata = { title: "Wedding PDF templates" };
export const dynamic = "force-dynamic";

export default async function WeddingPdfsPage() {
  const templates = await weddingPdfs().catch(() => []);
  return <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
    <Link href="/">← Catalogue</Link>
    <h1 className="font-display text-4xl font-semibold">Wedding PDF templates</h1>
    {templates.length ? <div className="grid grid-cols-2 gap-4 md:grid-cols-4">{templates.map(template =>
      <Link key={template.id} href={`/wedding-pdfs/${template.id}`} className="space-y-1">
        <WeddingPdfPreview page={template.pages[0]} />
        <strong className="block">{template.name}</strong><small>{template.pages.length} pages</small>
      </Link>)}</div> : <p>Wedding PDF templates will appear here when published.</p>}
  </main>;
}

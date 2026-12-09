import Link from "next/link";
import { notFound } from "next/navigation";
import { editable } from "@/lib/wedding-pdf";
import { weddingPdfs } from "@/lib/public-wedding-pdfs";
import { WeddingPdfEditor, WeddingPdfPreview } from "@/components/guest/wedding-pdf-editor";

export const dynamic = "force-dynamic";

export default async function WeddingPdfDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [template] = await weddingPdfs(id).catch(() => []);
  if (!template) notFound();
  const hasEditableText = template.pages.some(page => page.placeholders.some(editable));
  const related = (await weddingPdfs().catch(() => [])).filter(item => item.id !== id).slice(0, 6);
  return <main className="mx-auto max-w-6xl space-y-8 px-4 py-8">
    <Link href="/wedding-pdfs">← Wedding PDF templates</Link>
    <div className="grid items-center gap-6 md:grid-cols-2">
      <div className="mx-auto w-full max-w-xs"><WeddingPdfPreview page={template.pages[0]} /></div>
      <div className="space-y-3">
        <p>Wedding PDF · {template.pages.length} pages</p>
        <h1 className="font-display text-4xl font-semibold">{template.name}</h1>
        <p>{template.description}</p>
        <a href="#personalise" className="inline-flex rounded-full bg-[#652844] px-5 py-3 text-white">{hasEditableText ? "Live edit text" : "View and download PDF"}</a>
      </div>
    </div>
    <WeddingPdfEditor key={template.id} themeId={template.id} pages={template.pages} />
    {related.length > 0 && <section className="space-y-4">
      <h2 className="text-xl font-semibold">More ideas like this</h2>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">{related.map(item =>
        <Link key={item.id} href={`/wedding-pdfs/${item.id}`}><WeddingPdfPreview page={item.pages[0]} /><strong>{item.name}</strong></Link>)}</div>
    </section>}
  </main>;
}

import Link from "next/link";
import { db } from "@/lib/db";
import { getStorePdfAdmin } from "@/lib/pdf-studio-auth";
import { redirect } from "next/navigation";

export default async function PdfStudio() {
  if (!await getStorePdfAdmin()) redirect("/login?studio=pdf");
  const templates = await db.theme.findMany({
    where: { type: "PDF" }, orderBy: { updatedAt: "desc" },
    select: { id: true, name: true, isPublished: true },
  });
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold">Wedding PDF Studio</h1>
      <Link className="rounded-full bg-[#652844] px-4 py-2 text-white" href="/wedding-pdf-admin/new">New wedding PDF</Link>
    </div>
    <ul className="grid gap-3 sm:grid-cols-2">{templates.map(template => <li key={template.id} className="rounded-lg border p-4">
      <h2 className="font-semibold">{template.name}</h2>
      <p className="text-sm">{template.isPublished ? "Published" : "Draft"}</p>
      <Link className="underline" href={`/wedding-pdf-admin/${template.id}`}>Edit PDF pages</Link>
    </li>)}</ul>
  </div>;
}

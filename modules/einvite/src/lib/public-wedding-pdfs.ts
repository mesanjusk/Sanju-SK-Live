import { db } from "@/lib/db";
import { backgroundUrl, readWeddingPages } from "@/lib/wedding-pdf";

export async function weddingPdfs(id?: string) {
  if (id && !/^[a-f0-9]{24}$/i.test(id)) return [];
  const rows = await db.theme.findMany({
    where: { id, type: "PDF", isPublished: true },
    select: { id: true, name: true, description: true, previewImage: true,
      templates: { select: { pages: true }, orderBy: { createdAt: "asc" }, take: 1 } },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
  });
  return rows.flatMap(row => {
    const pages = readWeddingPages(row.templates[0]?.pages);
    return pages.length ? [{ id: row.id, name: row.name, description: row.description, pages,
      image: backgroundUrl(row.previewImage) || pages[0].backgroundImageUrl }] : [];
  });
}

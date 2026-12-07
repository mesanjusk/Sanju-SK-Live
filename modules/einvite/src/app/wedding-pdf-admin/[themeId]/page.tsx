import { redirect } from "next/navigation";
import { WeddingPdfLayoutEditor } from "@/components/admin/wedding-pdf-layout-editor";
import { getStorePdfAdmin } from "@/lib/pdf-studio-auth";

export default async function EditStorePdf({ params }: { params: Promise<{ themeId: string }> }) {
  if (!await getStorePdfAdmin()) redirect("/login?studio=pdf");
  return <WeddingPdfLayoutEditor store themeId={(await params).themeId} />;
}

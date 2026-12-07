import { redirect } from "next/navigation";
import { WeddingPdfLayoutEditor } from "@/components/admin/wedding-pdf-layout-editor";

export const metadata = { title: "Design PDF Layout" };
export default async function PdfTemplateEditorPage({ params }: { params: Promise<{ themeId: string }> }) {
  const { themeId } = await params;
  if (process.env.NEXT_PUBLIC_SK_STORE_EMBEDDED === "1") redirect("/wedding-pdf-admin/" + encodeURIComponent(themeId));
  return <WeddingPdfLayoutEditor themeId={themeId} />;
}

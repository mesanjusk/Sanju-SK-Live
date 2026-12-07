import { redirect } from "next/navigation";
import { NewWeddingPdfForm } from "@/components/admin/new-wedding-pdf-form";

export default function NewWeddingPdf() {
  if (process.env.NEXT_PUBLIC_SK_STORE_EMBEDDED === "1") redirect("/wedding-pdf-admin/new");
  return <NewWeddingPdfForm />;
}

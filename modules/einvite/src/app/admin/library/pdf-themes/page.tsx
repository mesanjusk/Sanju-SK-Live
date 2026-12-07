import { redirect } from "next/navigation";

export default function LegacyPdfThemesPage() {
  redirect(process.env.NEXT_PUBLIC_SK_STORE_EMBEDDED === "1" ? "/wedding-pdf-admin" : "/admin/library/themes");
}

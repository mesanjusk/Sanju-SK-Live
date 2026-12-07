import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getStorePdfAdmin } from "@/lib/pdf-studio-auth";
export const dynamic = "force-dynamic";

export default async function PdfStudioLayout({ children }: { children: React.ReactNode }) {
  if (process.env.NEXT_PUBLIC_SK_STORE_EMBEDDED !== "1") notFound();
  const admin = await getStorePdfAdmin();
  if (!admin) redirect("/login?studio=pdf");
  return <main className="mx-auto max-w-7xl space-y-5 px-4 py-6">
    <header className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
      <Link href="/admin?tab=overview" target="_top">← SANJUSK Admin</Link><span>{admin.name}</span>
    </header>
    {children}
  </main>;
}

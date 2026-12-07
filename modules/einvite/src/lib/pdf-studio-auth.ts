import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import { getAdmin } from "@/lib/admin-guard";

export const getStorePdfAdmin = cache(async () => {
  if (!["fresh", "embedded"].includes(process.env.SK_STORE_RUNTIME ?? "")) return null;
  const token = (await cookies()).get("sk_pdf_studio")?.value;
  const port = process.env.SK_EMBEDDED_PORT;
  if (!token || !port || !/^\d+$/.test(port)) return null;
  try {
    const response = await fetch(`http://127.0.0.1:${port}/_sk-store/api/pdf-studio-auth/verify`, {
      method: "POST", headers: { Authorization: "Bearer " + token }, cache: "no-store",
      redirect: "error", signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return null;
    const { name } = await response.json();
    return typeof name === "string" ? { name } : null;
  } catch { return null; }
});

export async function canManageWeddingPdfs() {
  return Boolean(await getStorePdfAdmin() || await getAdmin());
}

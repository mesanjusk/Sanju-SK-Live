import "server-only";

import { cookies } from "next/headers";
import { cache } from "react";
import { getAdmin, type AdminIdentity } from "@/lib/admin-guard";

export function isEmbeddedWorkspace() {
  return ["fresh", "embedded"].includes(process.env.SK_STORE_RUNTIME ?? "");
}

type InvitationAdmin =
  | (AdminIdentity & { source: "invitation" })
  | { source: "workspace"; id: string; name: string };

export const getInvitationAdmin = cache(async (): Promise<InvitationAdmin | null> => {
  if (isEmbeddedWorkspace()) {
    const token = (await cookies()).get("sk_invite_admin")?.value;
    const port = process.env.SK_EMBEDDED_PORT;
    if (token && token.length <= 4096 && /^\d{1,5}$/.test(port ?? "")) {
      try {
        const response = await fetch("http://127.0.0.1:" + port + "/_sk-store/api/pdf-studio-auth/invitation/verify", {
          method: "POST", headers: { Authorization: "Bearer " + token }, cache: "no-store",
          redirect: "error", signal: AbortSignal.timeout(5000),
        });
        if (response.ok) {
          const { id, name } = await response.json();
          if (typeof id === "string" && /^[0-9a-f]{24}$/i.test(id) && typeof name === "string") {
            return { source: "workspace", id, name };
          }
        }
      } catch {
        // A missing, expired or unavailable workspace session cannot authorize an action.
      }
    }
  }
  const invitationAdmin = await getAdmin();
  return invitationAdmin ? { source: "invitation", ...invitationAdmin } : null;
});

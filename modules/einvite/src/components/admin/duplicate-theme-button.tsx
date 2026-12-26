"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { duplicateThemeAction } from "@/lib/actions/admin";

/** Starts a new private design from an existing one. */
export function DuplicateThemeButton({ themeId }: { themeId: string }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  return (
    <button type="button" disabled={pending} className="text-sm underline disabled:opacity-50"
      onClick={() => startTransition(async () => {
        const result = await duplicateThemeAction(themeId);
        if (!result.success) { toast.error(result.error); return; }
        toast.success("Copied. The copy is private until you publish it.");
        router.refresh();
      })}>
      {pending ? "Copying…" : "Copy"}
    </button>
  );
}

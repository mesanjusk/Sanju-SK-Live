"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

export const SHARED_REVEAL_PREVIEW_TIMEOUT_MS = 15_000;

export function SharedRevealReadiness({ url, onReady }: { url: string; onReady: (ready: boolean) => void }) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<"pending" | "ready" | "unavailable">(url ? "pending" : "unavailable");
  useEffect(() => {
    if (state !== "pending") return;
    const timeout = window.setTimeout(() => setState("unavailable"), SHARED_REVEAL_PREVIEW_TIMEOUT_MS);
    return () => window.clearTimeout(timeout);
  }, [state, attempt]);
  function retry() {
    onReady(false);
    setAttempt(value => value + 1);
    setState("pending");
  }
  return <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-violet-200 bg-violet-50 px-3 py-2 text-xs">
    {url && <video key={attempt} src={url} muted playsInline controls preload="auto" aria-label="Shared reveal video preview"
      className="h-16 w-28 rounded bg-black object-contain"
      onCanPlay={() => { setState("ready"); onReady(true); }}
      onError={() => { setState("unavailable"); onReady(false); }} />}
    {state === "pending" ? <p role="status">Preparing the shared video preview. Save is paused until the primary clip is ready to play.</p>
      : state === "ready" ? <p role="status">Shared video preview is ready.</p>
      : <><p role="alert">The shared video preview is not ready. Retry, or choose a different video before saving.</p>
        {url && <Button type="button" size="sm" variant="outline" onClick={retry}>Retry video preview</Button>}</>}
  </div>;
}

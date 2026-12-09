"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

export type SharedRevealChoice = { id: string; name: string; url: string; webmUrl: string; posterUrl: string };

export function SharedRevealPicker({ selected, onSelect }: {
  selected?: string; onSelect: (item: SharedRevealChoice) => void;
}) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [response, setResponse] = useState<{ items: SharedRevealChoice[]; hasMore: boolean } | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    fetch("/api/admin/theme-assets/shared-reveals?page=" + page, { cache: "no-store", signal: controller.signal })
      .then(async result => {
        if (!result.ok) throw new Error();
        const data = await result.json();
        if (!controller.signal.aborted) setResponse(data);
      })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [open, page]);
  function goTo(next: number) {
    setResponse(null);
    setError(false);
    setPage(next);
  }
  function toggle() {
    if (!open) goTo(1);
    setOpen(!open);
  }

  return <div className="grid gap-2">
    <Button type="button" variant="outline" onClick={toggle}>{open ? "Close shared videos" : "Choose from shared videos"}</Button>
    {open && <div className="space-y-2 rounded-md border p-2">
      {error ? <p role="alert">Shared videos could not load. Close and reopen to retry.</p>
        : !response ? <p role="status">Loading shared videos…</p>
        : !response.items.length ? <p>No compatible registered videos on this page.</p>
        : response.items.map(item => <Button type="button" variant="outline" key={item.id} aria-pressed={item.id === selected}
          className="h-auto min-h-9 w-full whitespace-normal break-all"
          onClick={() => { onSelect(item); setOpen(false); }}>{item.name}</Button>)}
      <div className="flex gap-2">
        <Button type="button" size="sm" variant="outline" disabled={page === 1 || !response} onClick={() => goTo(page - 1)}>Previous</Button>
        <Button type="button" size="sm" variant="outline" disabled={!response?.hasMore} onClick={() => goTo(page + 1)}>Next</Button>
      </div>
    </div>}
  </div>;
}

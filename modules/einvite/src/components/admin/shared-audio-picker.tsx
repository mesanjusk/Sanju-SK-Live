"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

type AudioAsset = { _id: string; name: string; originalUrl: string };

export function SharedAudioPicker({onSelect}: {onSelect: (asset: AudioAsset) => void}) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<AudioAsset[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setBusy(true);
    setError("");
    fetch("/api/admin/music/library?page=" + page, { signal: controller.signal, cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw new Error("Shared music could not be loaded.");
        const result = await response.json();
        if (!controller.signal.aborted) { setItems(result.items); setHasMore(result.hasMore); }
      })
      .catch(() => { if (!controller.signal.aborted) setError("Shared music could not be loaded."); })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [open, page]);
  return <div className="space-y-2">
    <Button type="button" variant="outline" onClick={() => setOpen(!open)}>{open ? "Close shared music" : "Choose from shared music"}</Button>
    {open && <div className="space-y-2 rounded-md border p-2">
      {busy ? <p role="status">Loading shared music…</p> : error ? <p role="alert">{error}</p> :
        items.length ? items.map(item => <div key={item._id} className="flex items-center justify-between gap-2">
          <span className="break-all text-xs">{item.name}</span>
          <Button type="button" size="sm" onClick={() => { onSelect(item); setOpen(false); }}>Use track</Button>
        </div>) : <p>No registered shared music yet.</p>}
      <div className="flex gap-2">
        <Button type="button" size="sm" variant="outline" disabled={busy || page === 1} onClick={() => setPage(page - 1)}>Previous</Button>
        <Button type="button" size="sm" variant="outline" disabled={busy || !hasMore || Boolean(error)} onClick={() => setPage(page + 1)}>Next</Button>
      </div>
    </div>}
  </div>;
}

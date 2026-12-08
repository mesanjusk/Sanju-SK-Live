"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type SharedImage = { _id: string; name: string; originalUrl: string };

export function SharedStudioImagePicker({
  endpoint, disabled, onSelect,
}: {
  endpoint: "/api/admin/pdf-templates/upload" | "/api/admin/theme-assets/upload";
  disabled?: boolean;
  onSelect: (image: SharedImage) => void;
}) {
  const [open, setOpen] = useState(false);
  const [needle, setNeedle] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ items: SharedImage[]; hasMore: boolean; page: number; q: string }>();
  const request = useRef<AbortController | null>(null);

  async function search(q: string, page: number) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError("");
    try {
      const response = await fetch(endpoint + "?" + new URLSearchParams({ q, page: String(page) }), {
        cache: "no-store",
        signal: controller.signal,
      });
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (!controller.signal.aborted) setResult({ ...data, q });
    } catch {
      if (!controller.signal.aborted) {
        setResult(undefined);
        setError("The shared library couldn’t be loaded.");
      }
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  function close() {
    request.current?.abort();
    setLoading(false);
    setOpen(false);
  }

  if (!open) {
    return <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => {
      setOpen(true);
      void search(needle, 1);
    }}>Choose from shared media</Button>;
  }

  return (
    <section aria-label="Shared media library" className="grid w-full gap-2 rounded border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input aria-label="Search shared artwork" value={needle} maxLength={80}
          onChange={(event) => setNeedle(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void search(needle, 1);
            }
          }} />
        <Button type="button" size="sm" onClick={() => void search(needle, 1)}>Search</Button>
        <Button type="button" variant="ghost" size="sm" onClick={close}>Close</Button>
      </div>
      {loading && <p role="status">Loading shared media…</p>}
      {error && <p role="alert">{error}</p>}
      {!loading && !error && result && (
        <>
          {result.items.length === 0 && <p>No matching shared images.</p>}
          <ul className="grid max-h-60 gap-2 overflow-auto sm:grid-cols-3">
            {result.items.map((image) => (
              <li key={image._id}>
                <button type="button" disabled={disabled}
                  className="grid w-full gap-1 rounded border p-1 text-sm"
                  onClick={() => { onSelect(image); close(); }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img loading="lazy" src={image.originalUrl} alt="" className="h-20 w-full object-contain" />
                  <span className="break-all">{image.name}</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            {result.page > 1 && <Button type="button" variant="outline" size="sm" onClick={() => void search(result.q, result.page - 1)}>Previous</Button>}
            {result.hasMore && result.page < 1000 && <Button type="button" variant="outline" size="sm" onClick={() => void search(result.q, result.page + 1)}>Next</Button>}
          </div>
        </>
      )}
    </section>
  );
}

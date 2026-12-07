"use client";

import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Download, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { draftPagesSchema, draftValuesSchema, editable, fieldText, initialDraft, maxPdfPages, pageSize, resolveDraft, valueKey } from "@/lib/wedding-pdf";
import type { PdfTemplatePage } from "@/lib/validations/pdf-template";

export function WeddingPdfPreview({ page, instance = page.id, values = {} }: {
  page: PdfTemplatePage; instance?: string; values?: Record<string, string>;
}) {
  const {width, height} = pageSize(page);
  return <div aria-label={page.name || "PDF page preview"} className="relative w-full overflow-hidden rounded-lg shadow-sm"
    style={{ aspectRatio: width / height, containerType: "inline-size", backgroundColor: page.backgroundColor,
      backgroundImage: page.backgroundImageUrl ? `url("${page.backgroundImageUrl}")` : undefined, backgroundSize: "100% 100%" }}>
    {page.placeholders.map(field => <span key={field.id} className="absolute whitespace-pre-wrap break-words"
      style={{ left: field.x + "%", top: field.y + "%", width: field.width + "%",
        fontSize: (100 * field.fontSize / width) + "cqw", color: field.color, lineHeight: 1.2,
        textAlign: field.align, fontWeight: field.bold ? 700 : 400,
        fontFamily: field.fontFamily === "Times-Roman" ? "Times New Roman, serif" : "Arial, sans-serif" }}>
      {fieldText(instance, field, values)}</span>)}
  </div>;
}

function overflowIssue(pages: PdfTemplatePage[]) {
  const context = document.createElement("canvas").getContext("2d");
  if (!context) return;
  for (const page of pages) {
    const { width, height } = pageSize(page);
    for (const field of page.placeholders) {
      const content = field.staticText;
      if (!content) continue;
      context.font = `${field.bold ? "bold " : ""}${field.fontSize}px ${field.fontFamily === "Times-Roman" ? "Times New Roman" : "Arial"}`;
      const boxWidth = (field.width / 100) * width;
      let lines = 0;
      for (const paragraph of content.split("\n")) {
        let line = "";
        lines++;
        for (const word of paragraph.split(/\s+/)) {
          if (context.measureText(word).width > boxWidth) return field.label || page.name || "page text";
          const next = line ? line + " " + word : word;
          if (context.measureText(next).width > boxWidth) { lines++; line = word; } else line = next;
        }
      }
      const nextBox = Math.min(100, ...page.placeholders
        .filter(other => other.y > field.y && other.x < field.x + field.width && other.x + other.width > field.x)
        .map(other => other.y));
      if (lines * field.fontSize * 1.2 > (nextBox - field.y) / 100 * height)
        return field.label || page.name || "page text";
    }
  }
}

export function WeddingPdfEditor({ themeId, pages, adminPreview = false }: {
  themeId: string; pages: PdfTemplatePage[]; adminPreview?: boolean;
}) {
  const key = "sk-wedding-pdf:" + themeId;
  const [draft, setDraft] = useState(() => initialDraft(pages));
  const [values, setValues] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState(pages[0].id);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const byId = new Map(pages.map(page => [page.id, page]));
  const active = draft.find(page => page.id === selected) ?? draft[0];
  const page = byId.get(active.source)!;

  useEffect(() => {
    if (!adminPreview) {
      try {
        const saved = JSON.parse(localStorage.getItem(key) ?? "null");
        const savedDraft = draftPagesSchema.safeParse(saved?.draft);
        const savedValues = draftValuesSchema.safeParse(saved?.values);
        if (savedDraft.success && savedValues.success && savedDraft.data.every(row => pages.some(page => page.id === row.source)) &&
          pages.every(page => savedDraft.data.some(row => row.id === page.id))) {
          setDraft(savedDraft.data); setValues(savedValues.data);
        }
      } catch {}
    }
    setReady(true);
  }, [adminPreview, key, pages]);

  useEffect(() => {
    if (ready && !adminPreview) {
      try { localStorage.setItem(key, JSON.stringify({ draft, values })); } catch {}
    }
  }, [adminPreview, draft, key, ready, values]);

  function move(index: number, distance: number) {
    const reordered = draft.slice();
    const [moved] = reordered.splice(index, 1);
    reordered.splice(index + distance, 0, moved);
    setDraft(reordered);
  }

  async function download() {
    setError("");
    setBusy(true);
    try {
      const resolved = resolveDraft(pages, draft, values);
      const overflow = overflowIssue(resolved);
      if (overflow) throw new Error("Shorten " + overflow + " to fit its text box.");
      const response = await fetch("/api/wedding-pdfs/" + themeId, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pages: draft, values }),
      });
      if (!response.ok) {
        const problem = await response.json().catch(() => null);
        throw new Error(problem?.error || "PDF download is temporarily unavailable.");
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = response.headers.get("Content-Disposition")?.match(/filename="([^"]+)"/)?.[1] ?? "wedding-invitation.pdf";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch (problem) { setError(problem instanceof Error ? problem.message : "PDF download failed."); }
    finally { setBusy(false); }
  }

  return <section id="personalise" className="grid gap-6 rounded-2xl border border-[#eadde4] bg-[#fffdfb] p-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:p-6">
    <div className="mx-auto w-full max-w-sm">
      <WeddingPdfPreview page={page} instance={active.id} values={values} />
    </div>
    <div className="min-w-0 space-y-4">
      <h2 className="text-xl font-semibold">{adminPreview ? "Test PDF" : "Personalise your PDF"}</h2>
      <label className="grid gap-1">Preview page
        <select className="rounded-lg border bg-white p-2" value={active.id} onChange={event => setSelected(event.target.value)}>
          {draft.map((row, index) => <option key={row.id} value={row.id}>{index + 1}. {byId.get(row.source)?.name || "Page"}{row.included ? "" : " (hidden)"}</option>)}
        </select>
      </label>
      <div className="grid gap-3">
        {page.placeholders.filter(editable).map(field => <label key={field.id} className="grid gap-1 text-sm">
          <span>{field.label || field.field}{field.required ? " *" : ""}</span>
          <textarea rows={2} maxLength={500} className="rounded-lg border bg-white p-2"
            value={fieldText(active.id, field, values)}
            onChange={event => setValues({ ...values, [valueKey(active.id, field)]: event.target.value })} />
        </label>)}
      </div>
      <details className="rounded-lg border bg-white p-3">
        <summary className="cursor-pointer font-medium">Manage pages</summary>
        <ol className="mt-3 space-y-2">{draft.map((row, index) => {
          const source = byId.get(row.source)!;
          const label = source.name || "Page";
          return <li key={row.id} className="flex flex-wrap items-center gap-2 text-sm">
            <span className="grow">{index + 1}. {label}</span>
            {source.optional && <label><input type="checkbox" checked={row.included} onChange={e => setDraft(draft.map(item => item.id === row.id ? { ...item, included: e.target.checked } : item))} /> Include</label>}
            <Button variant="ghost" size="icon" aria-label={"Move " + label + " up"} disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp /></Button>
            <Button variant="ghost" size="icon" aria-label={"Move " + label + " down"} disabled={index === draft.length - 1} onClick={() => move(index, 1)}><ArrowDown /></Button>
            {row.id !== source.id && <Button variant="ghost" onClick={() => {
              const clean = { ...values };
              source.placeholders.filter(field => !field.sharedKey).forEach(field => delete clean[valueKey(row.id, field)]);
              setValues(clean);
              setDraft(draft.filter(item => item.id !== row.id));
            }}>Remove copy</Button>}
            {source.repeatable && <Button variant="outline" disabled={draft.length >= maxPdfPages} onClick={() => {
              const id = crypto.randomUUID();
              setDraft([...draft, { id, source: row.source, included: true }]); setSelected(id);
            }}><Plus /> Add {label}</Button>}
          </li>;
        })}</ol>
      </details>
      {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
      <Button onClick={download} disabled={busy || !ready} className="w-full"><Download /> {busy ? "Generating…" : "Download PDF"} · {draft.filter(item => item.included).length} pages</Button>
    </div>
  </section>;
}

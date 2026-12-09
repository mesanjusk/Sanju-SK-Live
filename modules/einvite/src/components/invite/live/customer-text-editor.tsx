"use client";

import Link from "next/link";
import { useState, type CSSProperties, type FormEvent } from "react";
import { confirmCustomerInvitationDateAction, saveCustomerInvitationTextAction } from "@/lib/actions/customer-invitation-text";
import {
  customerInvitationTextFields, customerNameStylePreview, type CustomerNameStyle,
} from "@/lib/validations/customer-invitation-text";
import type { SectionConfigEntry } from "@/lib/get-invite-data";
import type { InviteData } from "../types";
import { InviteExperience } from "../invite-experience";
import { PublishDialog } from "@/components/guest/publish-dialog";
import { publishInvitationAction } from "@/lib/actions/invitation";
import { checkInstagramConnectionAction } from "@/lib/actions/instagram-connect";
import { InstagramConnectDialog } from "./instagram-connect-dialog";

export function CustomerTextEditor({
  invite, themeStyle, sections, revision, canStyle, canSave, published,
}: {
  invite: InviteData;
  themeStyle: CSSProperties;
  sections: SectionConfigEntry[];
  revision: string;
  canStyle: boolean;
  canSave: boolean;
  published: boolean;
}) {
  const [savedInvite, setSavedInvite] = useState(invite);
  const [currentRevision, setCurrentRevision] = useState(revision);
  const [text, setText] = useState<Partial<Record<keyof typeof customerInvitationTextFields, string>>>({});
  const [nameStyle, setNameStyle] = useState<CustomerNameStyle>({});
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const preview = { ...savedInvite, ...text, elementStyles: customerNameStylePreview(savedInvite.elementStyles, nameStyle) };
  const hasChanges = Object.keys(text).length > 0 || Object.keys(nameStyle).length > 0;
  const name = preview.elementStyles["HERO.primaryName"];
  const currentColor = name?.color;
  const color = currentColor && /^#[0-9a-f]{6}$/i.test(currentColor) ? currentColor : "#3a1414";
  const emphasis = name?.bold ? (name.italic ? "bold-italic" : "bold") : name?.italic ? "italic" : "regular";

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave || !hasChanges || pending) return;
    setPending(true);
    setError("");
    setNotice("");
    try {
      const saved = await saveCustomerInvitationTextAction(invite.id, {
        revision: currentRevision,
        ...(Object.keys(text).length ? { text } : {}),
        ...(Object.keys(nameStyle).length ? { nameStyle } : {}),
      });
      if (!saved.success) { setError(saved.error); return; }
      setCurrentRevision(saved.data.revision);
      setSavedInvite(preview);
      setText({});
      setNameStyle({});
      setNotice("Invitation text saved.");
    } catch {
      setError("Could not save your invitation text. Try again.");
    } finally {
      setPending(false);
    }
  }

  const fields = Object.keys(customerInvitationTextFields) as (keyof typeof customerInvitationTextFields)[];
  return <main className="mx-auto grid max-w-6xl gap-6 p-4 sm:p-6 lg:grid-cols-[minmax(250px,1fr)_minmax(340px,1.4fr)]">
    <section className="self-start rounded-xl border bg-white p-5">
      <h1 className="text-2xl font-semibold">Personalize invitation text</h1>
      <p className="mb-5 mt-2 text-sm text-muted-foreground">Edit wording, name colour and name style. Layout, artwork and event settings stay unchanged.</p>
      {!published && canSave && <p className="mb-3 text-sm">Draft preview. Confirm your real event date before publishing.</p>}
      {!canSave && <p className="mb-3 text-sm">This invitation is preview-only.</p>}
      {canSave && <form onSubmit={save} className="grid gap-3">
        <fieldset className="grid gap-3 disabled:opacity-70" disabled={pending}>
          {fields.map(key => {
            const { label, max } = customerInvitationTextFields[key];
            const props = {
              value: text[key] ?? savedInvite[key] ?? "",
              maxLength: max,
              className: "w-full rounded-md border bg-background p-2",
              onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
                const value = event.currentTarget.value;
                setText(current => ({ ...current, [key]: value }));
              },
            };
            return <label className="grid gap-1 text-sm" key={key}>
              {label}
              {key === "customMessage" || key === "venueAddress" ? <textarea {...props} rows={2} /> : <input {...props} />}
            </label>;
          })}
          {canStyle && <div className="grid grid-cols-2 gap-3">
            <label className="grid gap-1 text-sm">Name colour
              <input type="color" className="h-10 w-full" value={color} onChange={event => {
                const value = event.currentTarget.value;
                setNameStyle(current => ({ ...current, color: value }));
              }} />
            </label>
            <label className="grid gap-1 text-sm">Name style
              <select className="rounded-md border bg-background p-2" value={emphasis} onChange={event => {
                const value = event.currentTarget.value as CustomerNameStyle["emphasis"];
                setNameStyle(current => ({ ...current, emphasis: value }));
              }}>
                <option value="regular">Regular</option><option value="bold">Bold</option>
                <option value="italic">Italic</option><option value="bold-italic">Bold italic</option>
              </select>
            </label>
          </div>}
          <button className="rounded-md bg-primary px-3 py-2 text-primary-foreground disabled:opacity-50" disabled={!hasChanges || pending}>
            {pending ? "Saving…" : "Save text"}
          </button>
        </fieldset>
      </form>}
      {notice && <p role="status" className="mt-3 text-sm">{notice}</p>}
      {error && <p role="alert" className="mt-3 text-sm">{error}</p>}
      {published ? <Link className="mt-4 inline-block text-sm underline" href={"/invite/" + invite.slug}>View saved invitation</Link>
        : canSave && <Link aria-disabled={hasChanges || pending} onClick={event => {
          if (hasChanges || pending) event.preventDefault();
        }} className="mt-4 inline-block text-sm underline aria-disabled:opacity-50" href={"/design/" + invite.id + "?text=1&setup=1"}>Continue to event and publishing</Link>}
    </section>
    <section aria-label="Live invitation preview" className="mx-auto w-full max-w-[430px] overflow-hidden rounded-xl border"
      style={{ ...themeStyle, fontFamily: "var(--inv-font-body)" }}>
      <InviteExperience invite={preview} sectionConfig={sections} skipEnvelope previewMode guidedActiveSectionId={null} />
    </section>
  </main>;
}

export function CustomerInvitationSetup({
  id, slug, revision, guest, instagramRequired,
}: { id: string; slug: string; revision: string; guest: boolean; instagramRequired: boolean }) {
  const [date, setDate] = useState("");
  const [pending, setPending] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [published, setPublished] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);
  const [error, setError] = useState("");

  async function continuePublish() {
    try {
      if (instagramRequired) {
        const connection = await checkInstagramConnectionAction(id);
        if (!connection.success) { setError(connection.error); return; }
        if (!connection.data.ready) { setConnectOpen(true); return; }
      }
      if (guest) {
        setPublishOpen(true);
      } else {
        const result = await publishInvitationAction(id);
        if (!result.success) { setError(result.error); return; }
        setPublished(true);
      }
    } catch {
      setError("Could not continue publishing. Try again.");
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || published) return;
    setPending(true);
    setError("");
    try {
      if (!confirmed) {
        const result = await confirmCustomerInvitationDateAction(id, { revision, date });
        if (!result.success) { setError(result.error); return; }
        setConfirmed(true);
      }
      await continuePublish();
    } catch {
      setError("Could not confirm the event date. Try again.");
    } finally {
      setPending(false);
    }
  }

  return <main className="mx-auto grid max-w-lg gap-4 p-6">
    <Link className="text-sm underline" href={"/design/" + id + "?text=1"}>Back to invitation text</Link>
    <h1 className="text-2xl font-semibold">Event and publishing</h1>
    <p className="text-sm text-muted-foreground">Confirm your event date before publishing. This does not change the invitation’s layout.</p>
    {published ? <Link href={"/invite/" + slug} className="underline">Open published invitation</Link>
      : <form className="grid gap-3" onSubmit={submit}>
        <label className="grid gap-1">Event date
          <input required type="date" value={date} onChange={event => setDate(event.currentTarget.value)} disabled={confirmed || pending}
            className="rounded-md border p-2"/>
        </label>
        <button disabled={pending} className="rounded-md bg-primary px-3 py-2 text-primary-foreground">
          {pending ? "Checking…" : confirmed ? "Continue publishing" : "Confirm date and continue"}
        </button>
      </form>}
    {error && <p role="alert">{error}</p>}
    <InstagramConnectDialog invitationId={id} open={connectOpen} onOpenChange={setConnectOpen} onReady={() => void continuePublish()} />
    <PublishDialog invitationId={id} open={publishOpen} onOpenChange={setPublishOpen} onPublished={() => setPublished(true)} />
  </main>;
}

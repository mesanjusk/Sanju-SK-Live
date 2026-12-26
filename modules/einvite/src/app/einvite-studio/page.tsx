import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { db } from "@/lib/db";
import { getInvitationAdmin, isEmbeddedWorkspace } from "@/lib/invitation-admin-auth";
import { ThemeFormDialog } from "@/components/admin/theme-form-dialog";
import { ThemeAssetLibraryManager } from "@/components/admin/theme-asset-library-manager";
import { ThemePublicationToggle } from "@/components/admin/theme-publication-toggle";
import { DeleteEntityButton } from "@/components/admin/delete-entity-button";
import { DuplicateThemeButton } from "@/components/admin/duplicate-theme-button";
import { MusicFormDialog } from "@/components/admin/music-form-dialog";
import { ThemeContentLibraryManager } from "@/components/admin/theme-content-library-manager";
import { adminDeleteInvitationAction, deleteMusicTrackAction, deleteThemeAction } from "@/lib/actions/admin";
import { SHOP_ORDER_MODE } from "@/lib/shop-links";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";
export const metadata = { title: "E-Invite Studio", robots: { index: false, follow: false } };

const studio = "/einvite-studio";
const workspace = ["/", "admin?tab=einvite"].join("");

const SECTIONS = [
  { key: "", label: "Designs", help: "The wedding website designs customers choose from" },
  { key: "artwork", label: "Photos and artwork", help: "Pictures you can use in any design" },
  { key: "videos", label: "Opening videos", help: "Short videos for the first screen of a design" },
  { key: "music", label: "Music", help: "Songs customers can pick for their website" },
  { key: "text", label: "Wording", help: "Ready wording in Marathi, Hindi and English" },
  { key: "websites", label: "Customer websites", help: "Websites customers have made" },
];

type Props = { searchParams: Promise<{ section?: string; edit?: string; q?: string }> };

export default async function WorkspaceInvitationStudio({ searchParams }: Props) {
  if (!isEmbeddedWorkspace()) notFound();
  const admin = await getInvitationAdmin();
  if (!admin) redirect("/login?next=%2Fadmin%3Ftab%3Deinvite");
  const { section, edit, q } = await searchParams;
  if (edit && edit !== "new" && !/^[0-9a-f]{24}$/i.test(edit)) notFound();

  if (edit) {
    const theme = edit === "new" ? null : await db.theme.findFirst({
      where: { id: edit, type: "WEBSITE" },
      select: {
        id: true, name: true, slug: true, description: true, previewImage: true,
        revealMode: true, revealVideoUrl: true, category: true, eventCategory: true,
        eventCategories: true, isPremium: true, sortOrder: true, colorPalette: true,
        fontPairing: true, content: true, decorAssets: true,
        templates: { orderBy: { createdAt: "asc" }, take: 1, select: { sectionOrder: true } },
      },
    });
    if (edit !== "new" && !theme) notFound();
    const orderBy = [{ sortOrder: "asc" as const }, { createdAt: "desc" as const }];
    const [reveals, images, content] = await Promise.all([
      db.themeLibraryAsset.findMany({ where: { kind: "REVEAL_VIDEO" }, orderBy,
        select: { name: true, url: true, thumbnailUrl: true } }),
      db.themeLibraryAsset.findMany({ where: { kind: "IMAGE" }, orderBy,
        select: { id: true, name: true, url: true, thumbnailUrl: true, category: true } }),
      db.themeContentItem.findMany({ orderBy, select: {
        id: true, title: true, text: true, community: true, section: true, role: true, previewImage: true,
      } }),
    ]);
    return <ThemeFormDialog standalone workspaceMode type="WEBSITE" returnHref={studio}
      theme={theme ? {
        id: theme.id, name: theme.name, slug: theme.slug, description: theme.description,
        previewImage: theme.previewImage, revealMode: theme.revealMode, revealVideoUrl: theme.revealVideoUrl,
        category: theme.category, eventCategory: theme.eventCategory, eventCategories: theme.eventCategories,
        isPremium: theme.isPremium, sortOrder: theme.sortOrder, colorPalette: theme.colorPalette as never,
        fontPairing: theme.fontPairing as never, content: theme.content as never,
        decorAssets: theme.decorAssets as never,
        sectionOrder: (theme.templates[0]?.sectionOrder as string[] | undefined) ?? [
          "ENVELOPE", "HERO", "COUNTDOWN", "TIMELINE", "GALLERY", "VENUE", "RSVP", "THANK_YOU",
        ],
      } : undefined}
      revealVideoLibrary={reveals.map(asset => ({ label: asset.name, url: asset.url, thumbnailUrl: asset.thumbnailUrl }))}
      imageLibrary={images} contentLibrary={content} />;
  }

  const current = SECTIONS.find((item) => item.key === section) ?? SECTIONS[0];
  return (
    <main className="min-h-svh bg-[#f5f4f7] p-4 text-[#27232d] sm:p-6">
      <div className="mx-auto grid max-w-[1200px] gap-5">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b pb-4">
          <div>
            <h1 className="text-2xl font-semibold">E-Invite Studio</h1>
            <p className="text-sm">{current.help}</p>
          </div>
          <a href={workspace} target="_top" className="text-sm underline">Back to workspace</a>
        </header>
        <nav aria-label="Studio sections" className="flex flex-wrap gap-2">
          {SECTIONS.map((item) => (
            <Button key={item.key} asChild variant={item === current ? "default" : "outline"}>
              <Link href={item.key ? `${studio}?section=${item.key}` : studio} aria-current={item === current ? "page" : undefined}>{item.label}</Link>
            </Button>
          ))}
        </nav>
        {current.key === "" && <Designs />}
        {(current.key === "artwork" || current.key === "videos") && <Library kind={current.key === "artwork" ? "IMAGE" : "REVEAL_VIDEO"} />}
        {current.key === "music" && <MusicLibrary />}
        {current.key === "text" && <Wording />}
        {current.key === "websites" && <CustomerWebsites query={q} />}
      </div>
    </main>
  );
}

async function Designs() {
  const themes = await db.theme.findMany({
    where: { type: "WEBSITE" }, orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
    select: { id: true, name: true, slug: true, description: true, isPublished: true, previewImage: true, _count: { select: { invitations: true } } },
  });
  return (
    <section aria-label="Website designs" className="grid gap-3">
      <div><Button asChild><Link href={studio + "?edit=new"}>New design</Link></Button></div>
      {themes.length === 0 && <p>No designs yet.</p>}
      {themes.map((theme) => (
        <article key={theme.id} className="flex flex-wrap items-center gap-4 rounded-lg border bg-white p-4">
          {theme.previewImage
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={theme.previewImage} alt="" className="h-24 w-16 shrink-0 rounded-md object-cover" loading="lazy" />
            : <span className="grid h-24 w-16 shrink-0 place-items-center rounded-md bg-[#efe9f3] text-center text-xs">No photo</span>}
          <div className="min-w-0 flex-1 basis-56">
            <h2 className="font-medium">{theme.name}</h2>
            {theme.description && <p className="text-sm">{theme.description}</p>}
            <p className="text-muted-foreground text-sm">Used by {theme._count.invitations} {theme._count.invitations === 1 ? "website" : "websites"}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <ThemePublicationToggle themeId={theme.id} isPublished={theme.isPublished} />
            {theme.isPublished && <a href={"/preview/" + theme.slug} target="_blank" rel="noopener" className="text-sm underline">Preview</a>}
            <Link href={studio + "?edit=" + theme.id} className="text-sm underline">Edit</Link>
            <DuplicateThemeButton themeId={theme.id} />
            <DeleteEntityButton id={theme.id} confirmLabel={`Delete the design "${theme.name}"? This can't be undone.`} action={deleteThemeAction} />
          </div>
        </article>
      ))}
    </section>
  );
}

async function Library({ kind }: { kind: "IMAGE" | "REVEAL_VIDEO" }) {
  const assets = await db.themeLibraryAsset.findMany({
    where: { kind }, orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
    select: { id: true, name: true, kind: true, url: true, thumbnailUrl: true, category: true, community: true, sortOrder: true },
  });
  return <ThemeAssetLibraryManager key={kind} kind={kind} initialAssets={assets} />;
}

async function MusicLibrary() {
  const tracks = await db.musicTrack.findMany({ orderBy: { title: "asc" }, include: { _count: { select: { invitations: true } } } });
  return (
    <section aria-label="Music" className="grid gap-3">
      <div className="flex items-center gap-3"><MusicFormDialog /><span className="text-sm">Add a track. Use only music you have the right to use.</span></div>
      {tracks.length === 0 && <p>No music yet. Customers can still upload their own song.</p>}
      {tracks.map((track) => (
        <article key={track.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-white p-4">
          <div>
            <h2 className="font-medium">{track.title}</h2>
            <p className="text-sm">{[track.artist, track.mood, track.isDefault && "Plays on new websites", `used by ${track._count.invitations}`].filter(Boolean).join(", ")}</p>
          </div>
          <div className="flex items-center gap-2">
            <audio src={track.url} controls preload="none" className="h-10 max-w-60" aria-label={`Play ${track.title}`} />
            <MusicFormDialog track={track} />
            <DeleteEntityButton id={track.id} confirmLabel={`Delete "${track.title}"? This can't be undone.`} action={deleteMusicTrackAction} />
          </div>
        </article>
      ))}
    </section>
  );
}

async function Wording() {
  const items = await db.themeContentItem.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }] });
  return <ThemeContentLibraryManager initialItems={items.map(({ id, title, community, section, role, text, previewImage, sortOrder }) => ({ id, title, community, section, role, text, previewImage, sortOrder }))} />;
}

async function CustomerWebsites({ query = "" }: { query?: string }) {
  const q = query.trim().slice(0, 60);
  const match = { contains: q, mode: "insensitive" as const };
  const sites = await db.invitation.findMany({
    where: { customerEditorMode: SHOP_ORDER_MODE, ...(q ? { OR: [{ brideName: match }, { groomName: match }, { orderNumber: match }] } : {}) },
    orderBy: { updatedAt: "desc" }, take: 100,
    select: { id: true, slug: true, brideName: true, groomName: true, status: true, publishedAt: true, orderNumber: true, updatedAt: true, theme: { select: { name: true } }, _count: { select: { rsvps: true } } },
  });
  return (
    <section aria-label="Customer websites" className="grid gap-3">
      <form action={studio} className="flex max-w-lg gap-2">
        <input type="hidden" name="section" value="websites" />
        <input name="q" defaultValue={q} aria-label="Search by name or order number" placeholder="Name or order number" className="min-h-10 flex-1 rounded-md border bg-white px-3 text-sm" />
        <Button type="submit" variant="outline">Search</Button>
      </form>
      <p className="text-sm">Publish or pause a website from its order in Website cart orders.</p>
      {sites.length === 0 && <p>{q ? "No website matches." : "No customer websites yet."}</p>}
      {sites.map((site) => (
        <article key={site.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-white p-4">
          <div>
            <h2 className="font-medium">{[site.brideName, site.groomName].filter(Boolean).join(" & ") || "Names not filled in yet"}</h2>
            <p className="text-sm">{[site.theme?.name, site.orderNumber ?? "Not ordered", site.status === "PUBLISHED" ? "Live" : site.publishedAt ? "Paused" : "Draft", site._count.rsvps > 0 && `${site._count.rsvps} ${site._count.rsvps === 1 ? "reply" : "replies"}`].filter(Boolean).join(", ")}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {site.status === "PUBLISHED" && <a href={"/invite/" + site.slug} target="_blank" rel="noopener" className="text-sm underline">Open</a>}
            <a href={`/design/${site.id}?edit=1`} target="_blank" rel="noopener" className="text-sm underline">Edit</a>
            <a href={"/manage/" + site.id} target="_blank" rel="noopener" className="text-sm underline">Guest replies</a>
            <DeleteEntityButton id={site.id} confirmLabel="Delete this website with its photos and guest replies? This can't be undone." action={adminDeleteInvitationAction} />
          </div>
        </article>
      ))}
    </section>
  );
}

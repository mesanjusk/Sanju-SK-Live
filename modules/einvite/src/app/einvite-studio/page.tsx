import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { db } from "@/lib/db";
import { getInvitationAdmin, isEmbeddedWorkspace } from "@/lib/invitation-admin-auth";
import { ThemeFormDialog } from "@/components/admin/theme-form-dialog";
import { ThemeAssetLibraryManager } from "@/components/admin/theme-asset-library-manager";
import { ThemePublicationToggle } from "@/components/admin/theme-publication-toggle";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";
export const metadata = { title: "E-Invite Studio", robots: { index: false, follow: false } };

const studio = "/einvite-studio";
const workspace = ["/", "admin?tab=einvite"].join("");

type Props = { searchParams: Promise<{ section?: string; edit?: string }> };

export default async function WorkspaceInvitationStudio({ searchParams }: Props) {
  if (!isEmbeddedWorkspace()) notFound();
  const admin = await getInvitationAdmin();
  if (!admin) redirect("/login?next=%2Fadmin%3Ftab%3Deinvite");
  const { section, edit } = await searchParams;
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

  const artwork = section === "artwork";
  const [themes, images] = await Promise.all([
    artwork ? [] : db.theme.findMany({
      where: { type: "WEBSITE" }, orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
      select: { id: true, name: true, slug: true, isPublished: true },
    }),
    !artwork ? [] : db.themeLibraryAsset.findMany({
      where: { kind: "IMAGE" }, orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
      select: { id: true, name: true, kind: true, url: true, thumbnailUrl: true,
        category: true, community: true, sortOrder: true },
    }),
  ]);
  return (
    <main className="min-h-svh bg-[#f5f4f7] p-4 text-[#27232d] sm:p-6">
      <div className="mx-auto grid max-w-[1200px] gap-5">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b pb-4">
          <div>
            <h1 className="text-2xl font-semibold">E-Invite Studio</h1>
            <p className="text-sm">Website themes and reusable artwork</p>
          </div>
          <a href={workspace} target="_top" className="text-sm underline">Back to workspace</a>
        </header>
        <nav aria-label="Studio sections" className="flex flex-wrap gap-3">
          <Button asChild variant={artwork ? "outline" : "default"}><Link href={studio}>Website themes</Link></Button>
          <Button asChild variant={artwork ? "default" : "outline"}><Link href={studio + "?section=artwork"}>Artwork library</Link></Button>
        </nav>
        {artwork ? <ThemeAssetLibraryManager kind="IMAGE" initialAssets={images} workspaceMode /> : (
          <section aria-label="Website invitation themes" className="grid gap-3">
            <div><Button asChild><Link href={studio + "?edit=new"}>New website theme</Link></Button></div>
            {themes.length === 0 && <p>No website themes yet.</p>}
            {themes.map(theme => (
              <article key={theme.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-white p-4">
                <div><h2 className="font-medium">{theme.name}</h2><p className="text-sm">{theme.slug}</p></div>
                <div className="flex items-center gap-3">
                  <ThemePublicationToggle themeId={theme.id} isPublished={theme.isPublished} />
                  <Link href={studio + "?edit=" + theme.id} className="underline">Edit theme</Link>
                </div>
              </article>
            ))}
          </section>
        )}
      </div>
    </main>
  );
}

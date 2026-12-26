"use server";

import { independentSections, isEventSection, eventSectionName } from "@/lib/invitation-sections";
import { invitationSectionsSchema } from "@/lib/validations/invitation-sections";
import { themeEventSections } from "@/lib/event-sections";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";

import { db } from "@/lib/db";
import { auth } from "@/lib/auth";
import { authorizeInvitationAccess, storefrontCustomerEditorMode } from "@/lib/invitation-access";
import { SHOP_ORDER_MODE, isShopSite } from "@/lib/shop-links";
import { issueDraftSecret } from "@/lib/guest-session";
import { DEFAULT_SECTION_ORDER, uniqueSlug } from "@/lib/invitation-helpers";
import {
  resolveInviteThemeStyle,
  type SectionConfigEntry,
} from "@/lib/get-invite-data";
import { DEFAULT_EVENT_CATEGORY, eventCategoryFor } from "@/lib/event-categories";
import { pickStockPhotos } from "@/lib/media/stock-photos";
import { DEFAULT_PHOTO_COUNT } from "@/lib/media/constants";
import {
  livePatchSchema,
  liveEventPatchSchema,
  type LivePatch,
  type LiveEventPatch,
} from "@/lib/validations/live-invitation";
import type { ActionResult } from "@/lib/actions/auth";
import type { InviteData } from "@/components/invite/types";
import { themeMusicUrl } from "@/lib/theme-music";
import { normalizeAcquisitionSource } from "@/lib/invitation-growth";

/**
 * The live editor's save path. Where the wizard collects a whole form and
 * writes it in one go, this takes the single field someone just tapped on
 * the invitation itself and writes only that — so editing a name never
 * re-runs the ceremony/family/photo writes the wizard's save does, and a
 * half-finished invitation is always a valid record.
 */

const DRAFT_SLUG_PREFIX = "draft-";

function toDate(value: string) {
  return new Date(`${value}T00:00:00.000Z`);
}

/** Everything the client needs to re-render after a save, without a reload. */
type PatchResult = {
  slug: string;
  musicUrl: string | null;
  themeStyle: Record<string, string>;
  themeSlug: string | null;
  revealVideoUrl: string | null;
  revealVideoWebmUrl: string | null;
  revealVideoPosterUrl: string | null;
  revealAnimation: InviteData["revealAnimation"];
  sectionImages: InviteData["sectionImages"];
  elementStyles: InviteData["elementStyles"];
  customText: InviteData["customText"];
  sectionStyles: InviteData["sectionStyles"];
};

export async function patchInvitationAction(
  invitationId: string,
  patch: LivePatch,
): Promise<ActionResult<PatchResult>> {
  const parsed = livePatchSchema.safeParse(patch);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid input",
    };
  }
  const data = parsed.data;

  const invitation = await authorizeInvitationAccess(invitationId);
  if (!invitation) return { success: false, error: "Invitation not found." };

  const update: Record<string, unknown> = {};

  for (const key of [
    "brideName",
    "groomName",
    "venueName",
    "venueAddress",
    "customMessage",
  ] as const) {
    if (data[key] !== undefined) update[key] = data[key];
  }
  for (const key of ["bridePhoto", "groomPhoto"] as const) {
    if (data[key] !== undefined) update[key] = data[key] || null;
  }
  // Stored null rather than "" so the invitation renders no map button at
  // all once someone clears the link.
  if (data.googleMapsUrl !== undefined)
    update.googleMapsUrl = data.googleMapsUrl || null;
  if (data.weddingDate !== undefined) {
    update.weddingDate = toDate(data.weddingDate);
    // Until now the date was only a placeholder; publishing checks this.
    update.customerEventDateConfirmedAt = new Date();
    // Functions still on the old wedding day move with it.
    await db.event.updateMany({ where: { invitationId, date: invitation.weddingDate }, data: { date: toDate(data.weddingDate) } });
  }
  if (data.revealTransition !== undefined) update.revealTransition = data.revealTransition;
  if (data.galleryAnimation !== undefined)
    update.galleryAnimation = data.galleryAnimation;

  if (data.copy) {
    const existing = (invitation.aiGeneratedCopy ?? {}) as Record<string, unknown>;
    update.aiGeneratedCopy = { ...existing, ...data.copy };
  }

  // A library track and an uploaded clip are mutually exclusive: whichever
  // was tapped last is the one that plays, so picking one clears the other.
  if (data.musicTrackId !== undefined) {
    update.musicTrackId = data.musicTrackId || null;
    if (data.customMusicUrl === undefined && data.musicTrackId)
      update.customMusicUrl = null;
  }
  if (data.customMusicUrl !== undefined) {
    update.customMusicUrl = data.customMusicUrl || null;
    if (data.musicTrackId === undefined && data.customMusicUrl)
      update.musicTrackId = null;
  }

  // Design changes resolve to a palette here, so every render path keeps
  // reading `colorPalette` and never has to know colourways exist.
  let theme = invitation.themeId
    ? await db.theme.findUnique({ where: { id: invitation.themeId } })
    : null;

  if (data.themeSlug !== undefined && data.themeSlug !== theme?.slug) {
    const next = await db.theme.findUnique({ where: { slug: data.themeSlug } });
    if (!next || next.type !== "WEBSITE" || !next.isPublished) {
      return { success: false, error: "Unknown design selected." };
    }
    const template = await db.template.findFirst({ where: { themeId: next.id } });
    theme = next;
    update.themeId = next.id;
    update.templateId = template?.id ?? null;
    // A colourway belongs to the design it came from — switching designs
    // drops it rather than carrying a mismatched palette across.
    update.colorwayId = null;
    // A JSON column is cleared with DbNull, not with a bare null — Prisma
    // rejects the latter.
    update.colorPalette = Prisma.DbNull;
  }

  if (data.colorwaySlug !== undefined) {
    if (!data.colorwaySlug) {
      update.colorwayId = null;
      update.colorPalette = Prisma.DbNull;
    } else if (theme) {
      const colorway = await db.themeColorway.findUnique({
        where: { themeId_slug: { themeId: theme.id, slug: data.colorwaySlug } },
      });
      if (!colorway)
        return { success: false, error: "Unknown colour scheme selected." };
      update.colorwayId = colorway.id;
      update.colorPalette = colorway.colorPalette ?? undefined;
    }
  }

  // The link guests get should read as the couple's, not as `draft-17872…`
  // — so the first save that knows a name renames it, once.
  const nextBride = (data.brideName ?? invitation.brideName).trim();
  const nextGroom = (data.groomName ?? invitation.groomName).trim();
  let slug = invitation.slug;
  if (slug.startsWith(DRAFT_SLUG_PREFIX) && (nextBride || nextGroom)) {
    slug = await uniqueSlug([nextBride, nextGroom].filter(Boolean).join("-"));
    update.slug = slug;
  }

  const saved = Object.keys(update).length
    ? await db.invitation.update({
        where: { id: invitationId },
        data: update,
        include: { music: true, theme: true },
      })
    : await db.invitation.findUniqueOrThrow({
        where: { id: invitationId },
        include: { music: true, theme: true },
      });

  revalidatePath(`/invite/${saved.slug}`);
  revalidatePath(`/design/${invitationId}`);

  const savedThemeDecor = (saved.theme?.decorAssets ?? {}) as {
    revealVideoWebmUrl?: string;
    revealVideoPosterUrl?: string;
    revealAnimation?: InviteData["revealAnimation"];
    sectionImages?: InviteData["sectionImages"];
    elementStyles?: InviteData["elementStyles"];
    customText?: InviteData["customText"];
    sectionStyles?: InviteData["sectionStyles"];
  };

  for (const section of (saved.sectionConfig as SectionConfigEntry[] | null) ?? []) {
    savedThemeDecor.elementStyles = { ...savedThemeDecor.elementStyles, ...section.elementStyles };
    if (section.inheritType) {
      savedThemeDecor.elementStyles ??= {};
      for (const [key, value] of Object.entries(savedThemeDecor.elementStyles)) {
        if (key.startsWith(`${section.inheritType}.`)) savedThemeDecor.elementStyles[key.replace(`${section.inheritType}.`, `${section.type}.`)] ??= value;
      }
    }
    if (section.sectionStyle) savedThemeDecor.sectionStyles = { ...savedThemeDecor.sectionStyles, [section.type]: section.sectionStyle };
  }
  for (const [type, blocks] of Object.entries(savedThemeDecor.customText ?? {})) {
    savedThemeDecor.customText = { ...savedThemeDecor.customText, [type]: blocks.map((block) => ({ ...block, ...savedThemeDecor.elementStyles?.[block.id] })) };
  }

  return {
    success: true,
    data: {
      slug: saved.slug,
      musicUrl: saved.customMusicUrl ?? saved.music?.url ?? null,
      themeStyle: resolveInviteThemeStyle(
        saved.colorPalette ?? saved.theme?.colorPalette,
        saved.fontPairing ?? saved.theme?.fontPairing,
      ) as Record<string, string>,
      themeSlug: saved.theme?.slug ?? null,
      revealVideoUrl:
        saved.introVideoMp4Url ??
        (saved.theme?.revealMode === "VIDEO" ? saved.theme?.revealVideoUrl ?? null : null),
      revealVideoWebmUrl: saved.introVideoWebmUrl ?? (saved.introVideoMp4Url ? null : saved.theme?.revealMode === "VIDEO" ? savedThemeDecor.revealVideoWebmUrl || null : null),
      revealVideoPosterUrl: saved.introVideoPosterUrl ?? (saved.introVideoMp4Url ? null : saved.theme?.revealMode === "VIDEO" ? savedThemeDecor.revealVideoPosterUrl || saved.theme.previewImage || null : null),
      revealAnimation: savedThemeDecor.revealAnimation ?? {
        preset: "MAGIC_BLOOM",
        intensity: 1,
        speed: 1,
      },
      sectionImages: savedThemeDecor.sectionImages ?? {},
      elementStyles: savedThemeDecor.elementStyles ?? {},
      customText: savedThemeDecor.customText ?? {},
      sectionStyles: savedThemeDecor.sectionStyles ?? {},
    },
  };
}

async function authorizeEvent(eventId: string) {
  const event = await db.event.findUnique({ where: { id: eventId } });
  if (!event) return null;
  const invitation = await authorizeInvitationAccess(event.invitationId);
  if (!invitation) return null;
  return { event, invitation };
}

export async function patchInviteEventAction(
  eventId: string,
  patch: LiveEventPatch,
): Promise<ActionResult<{ id: string }>> {
  const parsed = liveEventPatchSchema.safeParse(patch);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid input",
    };
  }

  const authorized = await authorizeEvent(eventId);
  if (!authorized) return { success: false, error: "Event not found." };

  const { date, ...rest } = parsed.data;
  const update: Record<string, unknown> = { ...rest };
  if (date !== undefined) update.date = toDate(date);
  // Optional detail rows disappear from the invitation when cleared, rather
  // than printing an empty "Venue —" line.
  for (const key of [
    "time",
    "venueName",
    "address",
    "googleMapsUrl",
    "dressCode",
    "tagline",
  ]) {
    if (update[key] === "") update[key] = null;
  }

  const boundSections = independentSections((authorized.invitation.sectionConfig as SectionConfigEntry[] | null) ?? [], await db.event.findMany({ where: { invitationId: authorized.invitation.id } }));
  await db.invitation.update({ where: { id: authorized.invitation.id }, data: { sectionConfig: boundSections as Prisma.InputJsonValue } });
  await db.event.update({ where: { id: eventId }, data: update });

  revalidatePath(`/invite/${authorized.invitation.slug}`);
  return { success: true, data: { id: eventId } };
}

export type LiveEvent = {
  sectionConfig?: SectionConfigEntry[];
  id: string;
  name: string;
  date: Date;
  time: string | null;
  venueName: string | null;
  address: string | null;
  googleMapsUrl: string | null;
  dressCode: string | null;
  accentColor: string | null;
  tagline: string | null;
};

export async function addInviteEventAction(
  invitationId: string,
  requestedName?: string,
): Promise<ActionResult<LiveEvent>> {
  if (requestedName !== undefined && (typeof requestedName !== "string" || !requestedName.trim() || requestedName.trim().length > 100)) {
    return { success: false, error: "Use an event name between 1 and 100 characters." };
  }
  const invitation = await authorizeInvitationAccess(invitationId);
  if (!invitation) return { success: false, error: "Invitation not found." };

  const existing = await db.event.findMany({
    where: { invitationId },
    orderBy: { order: "asc" },
  });

  // Suggest the next function this kind of celebration usually has, so the
  // new card lands as "Sangeet" rather than as an empty box to name.
  const category = eventCategoryFor(invitation.eventCategory);
  const used = new Set(existing.map((e) => e.name.trim().toLowerCase()));
  const suggestion =
    category.defaultEvents.find((name) => !used.has(name.toLowerCase())) ??
    "New function";

  const created = await db.event.create({
    data: {
      invitationId,
      name: requestedName?.trim() || suggestion,
      date: invitation.weddingDate,
      order: existing.length,
    },
  });

  const currentSections = independentSections((invitation.sectionConfig as SectionConfigEntry[] | null) ?? [], existing);
  const sectionConfig = [...currentSections, { id: `event:${created.id}`, type: `EVENT_${created.id}`, title: created.name, eventId: created.id, visible: true, locked: false, order: currentSections.length, inheritType: "TIMELINE" }];
  await db.invitation.update({ where: { id: invitationId }, data: { sectionConfig: sectionConfig as Prisma.InputJsonValue } });
  revalidatePath(`/invite/${invitation.slug}`);
  return {
    success: true,
    data: {
      sectionConfig: JSON.parse(JSON.stringify(sectionConfig)),
      id: created.id,
      name: created.name,
      date: created.date,
      time: created.time,
      venueName: created.venueName,
      address: created.address,
      googleMapsUrl: created.googleMapsUrl,
      dressCode: created.dressCode,
      accentColor: created.accentColor,
      tagline: created.tagline,
    },
  };
}

export async function deleteInviteEventAction(
  eventId: string,
): Promise<ActionResult<{ id: string }>> {
  const authorized = await authorizeEvent(eventId);
  if (!authorized) return { success: false, error: "Event not found." };

  const currentSections = independentSections((authorized.invitation.sectionConfig as SectionConfigEntry[] | null) ?? [], await db.event.findMany({ where: { invitationId: authorized.invitation.id } }));
  await db.invitation.update({ where: { id: authorized.invitation.id }, data: { sectionConfig: currentSections.filter((section) => section.eventId !== eventId) as Prisma.InputJsonValue } });
  await db.event.delete({ where: { id: eventId } });

  revalidatePath(`/invite/${authorized.invitation.slug}`);
  return { success: true, data: { id: eventId } };
}

/**
 * Persists the gallery's order after a photo is added, replaced or removed,
 * so the pile of polaroids looks the same on the guest's screen as it did in
 * the editor when the couple arranged it.
 */
export async function setMediaOrderAction(
  invitationId: string,
  mediaIds: string[],
): Promise<ActionResult<{ ordered: number }>> {
  const invitation = await authorizeInvitationAccess(invitationId);
  if (!invitation) return { success: false, error: "Invitation not found." };

  const owned = await db.media.findMany({
    where: { invitationId },
    select: { id: true },
  });
  const ownedIds = new Set(owned.map((media) => media.id));
  const ordered = mediaIds.filter((id) => ownedIds.has(id));

  const results = await Promise.all(
    [...new Set(ordered)].map((id, order) => db.media.updateMany({ where: { id, invitationId }, data: { order } })),
  );

  revalidatePath(`/invite/${invitation.slug}`);
  return { success: true, data: { ordered: results.reduce((count, result) => count + result.count, 0) } };
}

export type LiveFamilyMember = {
  id: string;
  side: "BRIDE" | "GROOM";
  relation: string;
  name: string;
  photo: string | null;
};

/**
 * Writes one relative by their place on the invitation — "the bride's
 * father" — rather than by id, because that is what the editor knows: the
 * "daughter of …" line has a slot per relation, and a slot cleared to
 * nothing means that relative comes off the invitation.
 */
export async function setFamilyMemberAction(
  invitationId: string,
  side: "BRIDE" | "GROOM",
  relation: string,
  name: string,
): Promise<ActionResult<{ members: LiveFamilyMember[] }>> {
  const invitation = await authorizeInvitationAccess(invitationId);
  if (!invitation) return { success: false, error: "Invitation not found." };

  const cleanRelation = relation.trim().slice(0, 40);
  const cleanName = name.trim().slice(0, 80);
  if (!cleanRelation) return { success: false, error: "Missing relation." };

  const existing = await db.familyMember.findMany({
    where: { invitationId },
    orderBy: { order: "asc" },
  });
  const match = existing.find(
    (member) =>
      member.side === side &&
      member.relation.trim().toLowerCase() === cleanRelation.toLowerCase(),
  );

  if (!cleanName) {
    if (match) await db.familyMember.delete({ where: { id: match.id } });
  } else if (match) {
    await db.familyMember.update({
      where: { id: match.id },
      data: { name: cleanName },
    });
  } else {
    await db.familyMember.create({
      data: {
        invitationId,
        side,
        relation: cleanRelation,
        name: cleanName,
        order: existing.length,
      },
    });
  }

  const members = await db.familyMember.findMany({
    where: { invitationId },
    orderBy: { order: "asc" },
  });

  revalidatePath(`/invite/${invitation.slug}`);
  return {
    success: true,
    data: {
      members: members.map((member) => ({
        id: member.id,
        side: member.side,
        relation: member.relation,
        name: member.name,
        photo: member.photo,
      })),
    },
  };
}

export async function replaceInvitationSectionsAction(invitationId: string, input: unknown): Promise<ActionResult<{ sectionConfig: SectionConfigEntry[]; events: LiveEvent[] }>> {
  const invitation = await authorizeInvitationAccess(invitationId);
  if (!invitation) return { success: false, error: "Invitation not found." };
  const parsed = invitationSectionsSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid sections" };
  const events = await db.event.findMany({ where: { invitationId }, orderBy: { order: "asc" } });
  const old = independentSections((invitation.sectionConfig as SectionConfigEntry[] | null) ?? [], events);
  for (const locked of old.filter((section) => section.locked)) {
    if (!parsed.data.some((section) => section.id === locked.id && section.visible && section.type === locked.type)) return { success: false, error: "Keep the required section." };
  }
  const next = parsed.data.map((section, order) => ({ ...section, order, locked: old.find((item) => item.id === section.id)?.locked ?? false }));
  for (const section of next) {
    if (section.eventId && !events.some((event) => event.id === section.eventId)) return { success: false, error: "Unknown event." };
    if (isEventSection(section.type) && !section.eventId) {
      const name = section.title ?? eventSectionName(section.type);
      let event = events.find((item) => item.name.toLowerCase() === name.toLowerCase());
      if (!event) { event = await db.event.create({ data: { invitationId, name, date: invitation.weddingDate, order: events.length } }); events.push(event); }
      section.eventId = event.id;
    }
  }
  await db.invitation.update({ where: { id: invitationId }, data: { sectionConfig: next as Prisma.InputJsonValue } });
  revalidatePath(`/invite/${invitation.slug}`);
  return { success: true, data: { sectionConfig: next, events } };
}

export async function setSectionVisibilityAction(
  invitationId: string,
  sectionId: string,
  visible: boolean,
): Promise<ActionResult<{ sectionConfig: SectionConfigEntry[] }>> {
  const invitation = await authorizeInvitationAccess(invitationId);
  if (!invitation) return { success: false, error: "Invitation not found." };

  const sections = independentSections((invitation.sectionConfig as SectionConfigEntry[] | null) ?? [], await db.event.findMany({ where: { invitationId }, orderBy: { order: "asc" } }));
  const target = sections.find((section) => section.id === sectionId);
  if (!target) return { success: false, error: "Unknown section." };
  if (target.locked && !visible) {
    return { success: false, error: "This section can't be hidden." };
  }

  const next = sections.map((section) =>
    section.id === sectionId ? { ...section, visible } : section,
  );

  await db.invitation.update({
    where: { id: invitationId },
    data: { sectionConfig: next },
  });

  revalidatePath(`/invite/${invitation.slug}`);
  return { success: true, data: { sectionConfig: next } };
}

/**
 * Starts a fresh invitation for someone who tapped "make this mine" on an
 * invitation they were sent, and hands back the id of the copy to open in
 * the live editor.
 *
 * What gets copied is the *design* — the theme, its colour scheme, the
 * section layout, the gallery's reveal style and the library track. Never
 * the other couple's own content: their names, dates, venue, relatives and
 * uploaded photos stay theirs. The new invitation opens with the functions
 * this kind of celebration usually has and a set of stock photos, so it
 * reads as a finished invitation from the first tap instead of an empty page.
 */
export async function startLiveInvitationAction(input: {
  fromSlug?: string;
  category?: string;
  themeSlug?: string;
  acquisitionSource?: string;
}): Promise<ActionResult<{ invitationId: string }>> {
  // In the shop every website belongs to this browser and its order, never to an account.
  const shop = isShopSite();
  const session = shop ? null : await auth();

  const source = input.fromSlug
    ? await db.invitation.findUnique({
        where: { slug: input.fromSlug },
        include: { theme: true },
      })
    : null;
  // Never expose unpublished invitations to the public "use this design" flow.
  if (input.fromSlug && (!source || source.status !== "PUBLISHED")) {
    return { success: false, error: "This invitation is not publicly available." };
  }

  const category = eventCategoryFor(
    source?.eventCategory ?? input.category ?? DEFAULT_EVENT_CATEGORY,
  );

  let theme = source?.theme ?? null;
  if (!theme && input.themeSlug) {
    theme = await db.theme.findUnique({ where: { slug: input.themeSlug } });
  }
  if (theme && (!theme.isPublished || theme.type !== "WEBSITE")) return { success: false, error: "This design is no longer available." };
  if (!theme || theme.type !== "WEBSITE") {
    theme =
      (await db.theme.findFirst({
        where: {
          type: "WEBSITE",
          isPublished: true,
          OR: [
            { eventCategory: category.slug },
            { eventCategories: { has: category.slug } },
          ],
        },
        orderBy: { sortOrder: "asc" },
      })) ??
      (await db.theme.findFirst({
        where: { type: "WEBSITE", isPublished: true },
        orderBy: { sortOrder: "asc" },
      }));
  }

  const template = theme
    ? await db.template.findFirst({ where: { themeId: theme.id } })
    : null;

  // Copy admin theme audio, never another couple's personal uploaded clip.
  const themeAudio = themeMusicUrl(theme?.decorAssets);
  const musicTrackId =
    themeAudio ? null : source?.musicTrackId ??
    (await db.musicTrack.findFirst({ where: { isDefault: true } }))?.id ??
    null;

  const sectionConfig =
    (source?.sectionConfig as SectionConfigEntry[] | null) ??
    ((template?.sectionOrder as string[] | undefined) ?? DEFAULT_SECTION_ORDER).map((type, order) => ({
      id: type,
      type,
      title: (theme?.decorAssets as { sectionNames?: Record<string, string> } | null)?.sectionNames?.[type],
      visible: true,
      locked: false,
      order,
    }));

  const weddingDate = new Date(Date.now() + 1000 * 60 * 60 * 24 * 180);
  const slug = await uniqueSlug(`${DRAFT_SLUG_PREFIX}${Date.now()}`);

  const invitation = await db.invitation.create({
    data: {
      userId: session?.user?.id,
      slug,
      eventCategory: category.slug,
      acquisitionSource: normalizeAcquisitionSource(input.acquisitionSource),
      // Derive the restriction from a verified, selected public theme.
      // URL query parameters control only presentation, never permissions.
      customerEditorMode: shop ? SHOP_ORDER_MODE : storefrontCustomerEditorMode(input, theme),
      referredFromInvitationId: source && !source.isDemo ? source.id : null,
      brideName: "",
      groomName: "",
      weddingDate,
      themeId: theme?.id,
      templateId: template?.id,
      colorwayId: source?.colorwayId ?? null,
      colorPalette: source?.colorPalette ?? undefined,
      musicTrackId,
      customMusicUrl: themeAudio,
      galleryAnimation: source?.galleryAnimation ?? "fade",
      sectionConfig,
    },
  });

  // The ceremony names of the invitation this was started from, where there
  // are any — a Marathi wedding's Haldi/Mehendi list is part of what someone
  // liked enough to tap "make this mine" — otherwise the category's own.
  const sourceEventNames = source
    ? (
        await db.event.findMany({
          where: { invitationId: source.id },
          orderBy: { order: "asc" },
          select: { name: true },
        })
      ).map((event) => event.name)
    : [];
  const eventNames = sourceEventNames.length
    ? sourceEventNames
    : sectionConfig.some((section) => isEventSection(section.type)) ? sectionConfig.filter((section) => isEventSection(section.type)).map((section) => (theme?.decorAssets as { sectionNames?: Record<string, string> } | null)?.sectionNames?.[section.type] ?? eventSectionName(section.type)) : themeEventSections(theme?.decorAssets) ?? category.defaultEvents;

  if (eventNames.length) {
    await db.event.createMany({
      data: eventNames.map((name, order) => ({
        invitationId: invitation.id,
        name,
        date: weddingDate,
        order,
      })),
    });
  }

  await db.invitation.update({ where: { id: invitation.id }, data: { sectionConfig: independentSections(sectionConfig, await db.event.findMany({ where: { invitationId: invitation.id } })) as Prisma.InputJsonValue } });

  await db.media.createMany({
    data: pickStockPhotos(DEFAULT_PHOTO_COUNT).map((url, order) => ({
      invitationId: invitation.id,
      url,
      type: "IMAGE" as const,
      isAuto: true,
      order,
    })),
  });

  if (!session?.user) {
    const draftSecretHash = await issueDraftSecret(invitation.id);
    await db.invitation.update({
      where: { id: invitation.id },
      data: { draftSecretHash },
    });
  }

  if (source && !source.isDemo) {
    // Count successful draft creation; analytics must never block the creator.
    try {
      await db.analyticsEvent.create({
        data: {
          invitationId: source.id,
          type: "REFERRAL_CREATED",
          path: `/invite/${source.slug}`,
        },
      });
    } catch (error) {
      console.error("[growth] Referral creation analytics failed", error);
    }
  }

  return { success: true, data: { invitationId: invitation.id } };
}

import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/db", () => ({ db: { invitation: { findFirst: vi.fn(), findUnique: vi.fn() } } }));
vi.mock("@/lib/app-url", () => ({ getAppUrl: () => "https://store.example" }));
vi.mock("@/lib/instagram-invitation-visibility", () => ({ resolveInvitationVisibility: vi.fn() }));
import { db } from "@/lib/db";
import { resolveInvitationVisibility } from "@/lib/instagram-invitation-visibility";
import { getPublicInvitationMetadata, getPublicInvitationPreview } from "./public-invitation-preview";
import { GET as getShareImage } from "@/app/api/invitation-share-image/[slug]/route";
import { GET as getLegacyShareImage } from "@/app/invite/[slug]/opengraph-image/route";
import { getInvitationBySlug } from "@/lib/get-invite-data";

const find = vi.mocked(db.invitation.findFirst);
const visibility = vi.mocked(resolveInvitationVisibility);
const previewRequest = () => new Request("https://store.example/api/invitation-share-image/demo");
const previewParams = () => ({ params: Promise.resolve({ slug: "demo" }) });
const identity = { id: "000000000000000000000001" };
const fixture = {
  brideName: "Demo Bride", groomName: "Demo Groom", venueName: "Demo Venue",
  weddingDate: new Date("2026-12-31"), seoTitle: null, seoDescription: null,
  isDemo: false, ogImageUrl: null, colorPalette: null, theme: null,
};

describe("public E-Invite sharing projections", () => {
  beforeEach(() => vi.resetAllMocks());

  it("does not load draft/archived details or emit names or social-image metadata", async () => {
    find.mockResolvedValue(null);
    expect(await getPublicInvitationMetadata("demo")).toEqual({
      title: "Digital Invitation", robots: { index: false, follow: false, noarchive: true, nosnippet: true },
    });
    expect(find).toHaveBeenCalledExactlyOnceWith({
      where: { slug: "demo", status: "PUBLISHED" }, select: { id: true },
    });
    expect(visibility).not.toHaveBeenCalled();
  });

  it("returns no generated social image when paused, even if the invitation is published", async () => {
    find.mockResolvedValueOnce(identity as never);
    visibility.mockResolvedValue({ decision: "PAUSED" } as never);
    const response = await getShareImage(previewRequest(), previewParams());
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(find).toHaveBeenCalledTimes(1);
    expect((await response.arrayBuffer()).byteLength).toBe(0);
  });

  it("fails closed when the visibility gate is unavailable or the record is no longer published", async () => {
    find.mockResolvedValueOnce(identity as never);
    visibility.mockRejectedValueOnce(new Error("unavailable"));
    expect(await getPublicInvitationPreview("demo")).toBeNull();
    expect(find).toHaveBeenCalledTimes(1);

    find.mockResolvedValueOnce(identity as never).mockResolvedValueOnce(null);
    visibility.mockResolvedValueOnce({ decision: "LIVE" } as never);
    expect(await getPublicInvitationPreview("demo")).toBeNull();
    expect(find).toHaveBeenLastCalledWith(expect.objectContaining({
      where: { id: identity.id, slug: "demo", status: "PUBLISHED" },
    }));
  });

  it("keeps published live sharing metadata and generated image, without caching a private copy", async () => {
    visibility.mockResolvedValue({ decision: "LIVE" } as never);
    find.mockResolvedValueOnce(identity as never).mockResolvedValueOnce(fixture as never);
    const metadata = await getPublicInvitationMetadata("demo");
    expect(metadata.title).toBe("Demo Bride & Demo Groom — Wedding");
    expect(metadata.openGraph).toMatchObject({ images: [{ url: "https://store.example/api/invitation-share-image/demo" }] });
    expect(metadata.robots).toMatchObject({ index: false });
    expect(find.mock.calls[1][0]?.select).not.toHaveProperty("guestEditTokenHash");
    expect(find.mock.calls[1][0]?.select).not.toHaveProperty("geminiApiKey");

    find.mockResolvedValueOnce(identity as never).mockResolvedValueOnce(fixture as never);
    const response = await getShareImage(previewRequest(), previewParams());
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("content-type")).toBe("image/png");
    const png = new Uint8Array(await response.arrayBuffer());
    expect(Array.from(png.slice(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  });

  it("retains custom OG images and denies unavailable legacy URLs without redirecting", async () => {
    const explicit = "https://res.cloudinary.com/fixture/image/upload/custom.png";
    visibility.mockResolvedValueOnce({ decision: "LIVE" } as never);
    find.mockResolvedValueOnce(identity as never).mockResolvedValueOnce({ ...fixture, ogImageUrl: explicit } as never);
    expect((await getPublicInvitationMetadata("demo")).openGraph).toMatchObject({
      images: [{ url: explicit }],
    });

    find.mockResolvedValueOnce(null);
    const old = await getLegacyShareImage(
      new Request("https://store.example/invite/demo/opengraph-image"), previewParams(),
    );
    expect(old.status).toBe(404);
    expect(old.headers.get("location")).toBeNull();
    expect(old.headers.get("cache-control")).toBe("private, no-store");
  });

  it("selects only the fields the website and editor require for customer photos", async () => {
    await getInvitationBySlug("demo");
    const output = vi.mocked(db.invitation.findUnique).mock.calls[0][0].include?.media;
    expect(output).toEqual({ orderBy: { order: "asc" }, select: { id: true, url: true, caption: true, type: true } });
  });
});

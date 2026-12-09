// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";

const { auth, read, save, guest, admin, remove, cloudDelete } = vi.hoisted(() => ({
  auth: vi.fn(), read: vi.fn(), save: vi.fn(), guest: vi.fn(), admin: vi.fn(), remove: vi.fn(), cloudDelete: vi.fn(),
}));
const id = "0123456789abcdef01234567";
const mediaId = "1123456789abcdef01234567";
vi.mock("@/lib/auth", () => ({ auth }));
vi.mock("@/lib/db", () => ({ db: {
  invitation: { findUnique: read, update: save },
  media: { findUnique: async () => ({ id: "1123456789abcdef01234567", invitationId: "0123456789abcdef01234567", cloudinaryId: "fixture-reference" }), delete: remove },
} }));
vi.mock("@/lib/guest-session", () => ({ hasGuestAccess: guest }));
vi.mock("@/lib/admin-guard", () => ({ getAdmin: admin }));
vi.mock("@/lib/media/cloudinary", () => ({ isCloudinaryConfigured: () => true, deleteImage: cloudDelete }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
import { updateSectionConfigAction } from "@/lib/actions/builder";
import { updateInvitationThemeAction } from "@/lib/actions/theme";
import { DELETE } from "@/app/api/media/[id]/route";

beforeEach(() => {
  vi.resetAllMocks();
  auth.mockResolvedValue({ user: { id: "owner" } });
  read.mockResolvedValue({ id, userId: "owner", slug: "preserved", customerEditorMode: "TEXT_ONLY" });
  admin.mockResolvedValue(null);
  guest.mockResolvedValue(false);
});

test.each(["DRAFT", "PUBLISHED"])("account-owned text-only %s invitations cannot write through legacy Dashboard layout or theme actions", async status => {
  read.mockResolvedValue({ id, userId: "owner", slug: "preserved", customerEditorMode: "TEXT_ONLY", status });
  const result = await updateSectionConfigAction({
    invitationId: id, sections: [{ id: "hero", type: "HERO", visible: false, locked: false, order: 1 }],
  });
  expect(result.success).toBe(false);
  expect((await updateInvitationThemeAction({ invitationId: id, galleryAnimation:"zoom" })).success).toBe(false);
  expect(save).not.toHaveBeenCalled();
});

test.each(["DRAFT", "PUBLISHED"])("guest media deletion cannot reach storage or database for restricted %s invitations", async status => {
  read.mockResolvedValue({ id, userId: "owner", slug: "preserved", customerEditorMode: "TEXT_ONLY", status });
  auth.mockResolvedValue(null);
  guest.mockResolvedValue(true);
  expect((await DELETE(new Request("https://example.test/api/media/" + mediaId, { method: "DELETE" }),
    { params: Promise.resolve({ id: mediaId }) })).status).toBe(404);
  expect(remove).not.toHaveBeenCalled();
  expect(cloudDelete).not.toHaveBeenCalled();
});

test("an unmarked legacy account draft retains Dashboard edits", async () => {
  read.mockResolvedValue({ id, userId: "owner", slug: "legacy" });
  expect((await updateInvitationThemeAction({ invitationId: id, galleryAnimation: "zoom" })).success).toBe(true);
  expect(save).toHaveBeenCalledExactlyOnceWith({ where: { id }, data: { galleryAnimation: "zoom" } });
});

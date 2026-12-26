// @vitest-environment node
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const { auth, read, guestAccess, admin, studio } = vi.hoisted(() => ({
  auth: vi.fn(), read: vi.fn(), guestAccess: vi.fn(), admin: vi.fn(), studio: vi.fn(),
}));
vi.mock("@/lib/invitation-admin-auth", () => ({ getInvitationAdmin: studio }));
vi.mock("@/lib/auth", () => ({ auth }));
vi.mock("@/lib/db", () => ({ db: { invitation: { findUnique: read } } }));
vi.mock("@/lib/guest-session", () => ({ hasGuestAccess: guestAccess }));
vi.mock("@/lib/admin-guard", () => ({ getAdmin: admin }));
import { authorizeInvitationAccess, canUseLegacyInvitationDesign, storefrontCustomerEditorMode } from "./invitation-access";

const id = "0123456789abcdef01234567";
const protectedDraft = { id, customerEditorMode: "TEXT_ONLY", userId: "owner" };

afterEach(() => vi.unstubAllEnvs());
beforeEach(() => {
  vi.resetAllMocks();
  auth.mockResolvedValue({ user: { id: "owner" } });
  guestAccess.mockResolvedValue(false);
  admin.mockResolvedValue(null);
  read.mockResolvedValue(protectedDraft);
});

test("only a backend-confirmed public storefront theme seeds restricted mode", () => {
  const theme = { slug: "floral", isPublished: true, type: "WEBSITE" };
  expect(storefrontCustomerEditorMode({ themeSlug: theme.slug }, theme)).toBe("TEXT_ONLY");
  expect(storefrontCustomerEditorMode({ themeSlug: "other" }, theme)).toBeUndefined();
  expect(storefrontCustomerEditorMode({}, theme)).toBeUndefined();
  expect(storefrontCustomerEditorMode({ themeSlug: theme.slug, fromSlug: "legacy-remix" }, theme)).toBeUndefined();
  expect(storefrontCustomerEditorMode({ themeSlug: theme.slug }, { ...theme, isPublished: false })).toBeUndefined();
});

test("a signed-in owner may use explicit owner operations, but cannot use legacy design by default", async () => {
  expect(await authorizeInvitationAccess(id)).toBeNull();
  expect(await authorizeInvitationAccess(id, "owner")).toBe(protectedDraft);
  expect(guestAccess).not.toHaveBeenCalled();
  expect(await canUseLegacyInvitationDesign(protectedDraft)).toBe(false);
});

test("a valid private guest token still cannot gain full design or media access", async () => {
  auth.mockResolvedValue(null);
  guestAccess.mockResolvedValue(true);
  read.mockResolvedValue({ ...protectedDraft, userId: null, guestEditTokenHash: "fixture-hash" });
  expect(await authorizeInvitationAccess(id)).toBeNull();
  expect(await authorizeInvitationAccess(id, "owner")).toMatchObject({ id });
  guestAccess.mockResolvedValue(false);
  expect(await authorizeInvitationAccess(id, "owner")).toBeNull();
});

test("legacy missing marker and authorized native admin retain design; an unrelated admin does not become an owner", async () => {
  read.mockResolvedValue({ id, userId: "owner" });
  expect(await authorizeInvitationAccess(id)).toMatchObject({ id });
  expect(admin).not.toHaveBeenCalled();
  read.mockResolvedValue(protectedDraft);
  admin.mockResolvedValue({ id: "owner" });
  expect(await authorizeInvitationAccess(id)).toBe(protectedDraft);
  auth.mockResolvedValue({ user: { id: "unrelated" } });
  expect(await authorizeInvitationAccess(id)).toBeNull();
});

test("a website ordered in the shop opens the full editor for its own browser only", async () => {
  auth.mockResolvedValue(null);
  guestAccess.mockResolvedValue(true);
  read.mockResolvedValue({ id, userId: null, customerEditorMode: "SHOP_ORDER", draftSecretHash: "fixture-hash" });
  expect(await authorizeInvitationAccess(id)).toMatchObject({ id });
  guestAccess.mockResolvedValue(false);
  expect(await authorizeInvitationAccess(id)).toBeNull();
  expect(studio).not.toHaveBeenCalled();
});

test("shop staff with the studio session can help a customer; nobody else can", async () => {
  vi.stubEnv("SK_STORE_RUNTIME", "fresh");
  auth.mockResolvedValue(null);
  read.mockResolvedValue({ id, userId: null, customerEditorMode: "SHOP_ORDER", draftSecretHash: "fixture-hash" });
  expect(await authorizeInvitationAccess(id)).toBeNull();
  studio.mockResolvedValue({ source: "workspace" });
  expect(await authorizeInvitationAccess(id)).toMatchObject({ id });
  studio.mockResolvedValue({ source: "invitation" });
  expect(await authorizeInvitationAccess(id)).toBeNull();
});

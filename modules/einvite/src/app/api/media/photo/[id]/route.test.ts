// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
vi.mock("@/lib/db", () => ({ db: { media: { findFirst: vi.fn() }, invitation: { findUnique: vi.fn() } } }));
vi.mock("@/lib/invitation-access", () => ({ authorizeInvitationAccess: vi.fn() }));
vi.mock("@/lib/instagram-invitation-visibility", () => ({ resolveInvitationVisibility: vi.fn() }));
vi.mock("@/lib/media/private-invitation-photo", () => ({ findPrivateInvitationPhoto: vi.fn(), readPrivateInvitationPhoto: vi.fn() }));
import { db } from "@/lib/db";
import { authorizeInvitationAccess } from "@/lib/invitation-access";
import { resolveInvitationVisibility } from "@/lib/instagram-invitation-visibility";
import { findPrivateInvitationPhoto, readPrivateInvitationPhoto } from "@/lib/media/private-invitation-photo";
import { GET } from "./route";

const id = "00000000-0000-0000-0000-000000000001";
const scope = "000000000000000000000001";
const path = "/api/media/photo/" + id;
const request = () => GET(new Request("https://store.example" + path), { params: Promise.resolve({ id }) });
const row = { id: scope, status: "DRAFT", bridePhoto: path };
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(findPrivateInvitationPhoto).mockResolvedValue({ scope, role: "bride" } as never);
  vi.mocked(db.invitation.findUnique).mockResolvedValue(row as never);
  vi.mocked(readPrivateInvitationPhoto).mockResolvedValue({ bytes: Buffer.from([1, 2, 3]), mime: "image/png" });
});
it("denies anonymous access to a draft and does not fetch provider bytes", async () => {
  expect((await request()).status).toBe(404);
  expect(authorizeInvitationAccess).toHaveBeenCalledWith(scope);
  expect(readPrivateInvitationPhoto).not.toHaveBeenCalled();
});
it("returns same-origin bytes with no-store for the owning editor or a live public invitation", async () => {
  vi.mocked(authorizeInvitationAccess).mockResolvedValue(row as never);
  const draft = await request();
  expect(draft.status).toBe(200);
  expect(draft.headers.get("cache-control")).toBe("private, no-store");
  expect(draft.headers.get("content-type")).toBe("image/png");
  expect(draft.headers.get("location")).toBeNull();

  vi.mocked(authorizeInvitationAccess).mockResolvedValue(null);
  vi.mocked(db.invitation.findUnique).mockResolvedValue({ ...row, status: "PUBLISHED" } as never);
  vi.mocked(resolveInvitationVisibility).mockResolvedValue({ decision: "LIVE" } as never);
  expect((await request()).status).toBe(200);
  expect(readPrivateInvitationPhoto).toHaveBeenCalledTimes(2);
});
it("revokes view when the invitation is paused or the photo no longer attaches to it", async () => {
  vi.mocked(db.invitation.findUnique).mockResolvedValue({ ...row, status: "PUBLISHED" } as never);
  vi.mocked(resolveInvitationVisibility).mockResolvedValue({ decision: "PAUSED" } as never);
  expect((await request()).status).toBe(404);
  vi.mocked(authorizeInvitationAccess).mockResolvedValue(row as never);
  vi.mocked(findPrivateInvitationPhoto).mockResolvedValue({ scope, role: "gallery" } as never);
  expect((await request()).status).toBe(404);
  expect(db.media.findFirst).toHaveBeenCalledWith({ where: { invitationId: scope, url: path, type: "IMAGE" }, select: { id: true } });
  expect(readPrivateInvitationPhoto).not.toHaveBeenCalled();
});

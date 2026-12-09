// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("@/lib/db", () => ({ db: { invitation: { update: vi.fn() }, media: { count: vi.fn(), create: vi.fn() } } }));
vi.mock("@/lib/media/cloudinary", () => ({ uploadImageBuffer: vi.fn(), isCloudinaryConfigured: () => true }));
vi.mock("@/lib/invitation-access", () => ({ authorizeInvitationAccess: vi.fn() }));
vi.mock("@/lib/media/private-invitation-photo", () => ({ sniffInvitationPhoto: vi.fn(), storePrivateInvitationPhoto: vi.fn() }));
import { db } from "@/lib/db";
import { uploadImageBuffer } from "@/lib/media/cloudinary";
import { authorizeInvitationAccess } from "@/lib/invitation-access";
import { sniffInvitationPhoto, storePrivateInvitationPhoto } from "@/lib/media/private-invitation-photo";
import { POST } from "./route";
const inviteId = "000000000000000000000001";
const local = "/api/media/photo/00000000-0000-0000-0000-000000000001";
const original = "https://res.cloudinary.com/legacy/image/upload/v1/allowed.png";
function request(slot: string) {
 const body = new FormData();
 body.set("invitationId", inviteId);
 body.set("slot", slot);
 body.set("file", new File([new Uint8Array([1, 2, 3])], "test.png", { type: "image/png" }));
 return new Request("https://store.example/api/media/upload", { method: "POST", body });
}
beforeEach(() => {
 vi.resetAllMocks();
 vi.stubEnv("SK_PRIVATE_EINVITE_PHOTOS", undefined);
 vi.mocked(db.media.count).mockResolvedValue(0);
 vi.mocked(authorizeInvitationAccess).mockResolvedValue({ id: inviteId, userId: null } as never);
 vi.mocked(uploadImageBuffer).mockResolvedValue({ url:original, publicId:"original", width: 1, height: 1 } as never);
 vi.mocked(sniffInvitationPhoto).mockReturnValue("png");
 vi.mocked(storePrivateInvitationPhoto).mockResolvedValue({ url:local, publicId:null, width:1, height:1 });
});
afterEach(() => vi.unstubAllEnvs());

it("keeps old write policy when not explicitly enabled", async () => {
 expect((await POST(request("bride"))).status).toBe(200);
 expect(db.invitation.update).toHaveBeenCalledWith({ where: { id:inviteId }, data:{ bridePhoto:original } });
 expect(storePrivateInvitationPhoto).not.toHaveBeenCalled();
});
it("uses an invite-scoped stable path for newly protected photos", async () => {
 vi.stubEnv("SK_PRIVATE_EINVITE_PHOTOS", "1");
 const response=await POST(request("bride"));
 expect(await response.json()).toEqual({ url:local, slot:"bride" });
 expect(storePrivateInvitationPhoto).toHaveBeenCalledWith(expect.any(Buffer),inviteId,"bride");
 expect(db.invitation.update).toHaveBeenCalledWith({ where:{ id:inviteId }, data:{ bridePhoto:local } });
 expect(uploadImageBuffer).not.toHaveBeenCalled();
});
it("never falls back to a public provider upload if protected storage or authorization fails", async () => {
 vi.stubEnv("SK_PRIVATE_EINVITE_PHOTOS", "1");
 vi.mocked(storePrivateInvitationPhoto).mockRejectedValueOnce(new Error("provider"));
 expect((await POST(request("gallery"))).status).toBe(503);
 vi.mocked(sniffInvitationPhoto).mockReturnValueOnce(null);
 expect((await POST(request("gallery"))).status).toBe(422);
 vi.mocked(authorizeInvitationAccess).mockResolvedValue(null);
 expect((await POST(request("gallery"))).status).toBe(404);
 expect(uploadImageBuffer).not.toHaveBeenCalled();
 expect(db.media.create).not.toHaveBeenCalled();
});

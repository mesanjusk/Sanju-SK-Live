// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
vi.mock("@/lib/db", () => ({ db: { media: { create: vi.fn(), count: vi.fn() }, invitation: { update: vi.fn() } } }));
vi.mock("@/lib/media/cloudinary", () => ({ uploadImageBuffer: vi.fn(), isCloudinaryConfigured: () => true }));
vi.mock("@/lib/invitation-access", () => ({ authorizeInvitationAccess: vi.fn() }));
import { db } from "@/lib/db";
import { uploadImageBuffer } from "@/lib/media/cloudinary";
import { authorizeInvitationAccess } from "@/lib/invitation-access";
import { POST } from "./route";

const url = "https://res.cloudinary.com/example/image/upload/v1/synthetic.png";
const source = { url, publicId: "internal-id", width: 100, height: 80 };
function submission(slot = "gallery") {
  const body = new FormData();
  body.set("file", new File([new Uint8Array([1, 2, 3])], "synthetic.png", { type: "image/png" }));
  body.set("invitationId", "test-invitation");
  body.set("slot", slot);
  return new Request("https://store.example/api/media/upload", { method: "POST", body });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(db.media.count).mockResolvedValue(0);
  vi.mocked(uploadImageBuffer).mockResolvedValue(source as never);
  vi.mocked(authorizeInvitationAccess).mockResolvedValue({ id: "test-invitation", userId: null } as never);
});

it("returns only editor fields and never a cloud provider ID in the gallery response", async () => {
  vi.mocked(db.media.create).mockResolvedValue({
    ...source, id: "test-media", cloudinaryId: source.publicId, invitationId: "test-invitation",
    caption: null, type: "IMAGE",
  } as never);
  const result = await POST(submission());
  expect(result.status).toBe(200);
  expect(result.headers.get("cache-control")).toBe("private, no-store");
  expect(await result.json()).toEqual({ id: "test-media", url, width: 100, height: 80, type: "IMAGE", caption: null });
  expect(db.media.create).toHaveBeenCalledTimes(1);
});

it("keeps authorized cover updates and prevents unauthorized provider writes", async () => {
  const authorized = await POST(submission("bride"));
  expect(authorized.headers.get("cache-control")).toBe("private, no-store");
  expect(await authorized.json()).toEqual({ url, slot: "bride" });
  expect(db.invitation.update).toHaveBeenCalledWith({ where: { id: "test-invitation" }, data: { bridePhoto: url } });
  vi.mocked(authorizeInvitationAccess).mockResolvedValue(null);
  expect((await POST(submission())).status).toBe(404);
  expect(uploadImageBuffer).toHaveBeenCalledTimes(1);
  expect(db.media.create).not.toHaveBeenCalled();
});

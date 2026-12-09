// @vitest-environment node
import { createHash } from "node:crypto";
import { beforeEach, expect, test, vi } from "vitest";

const { command, weddingAdmin, inviteAdmin, upload, configured } = vi.hoisted(() => ({
  command: vi.fn(), weddingAdmin: vi.fn(), inviteAdmin: vi.fn(),
  upload: vi.fn(), configured: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ db: { $runCommandRaw: command } }));
vi.mock("@/lib/pdf-studio-auth", () => ({ canManageWeddingPdfs: weddingAdmin }));
vi.mock("@/lib/invitation-admin-auth", () => ({ getInvitationAdmin: inviteAdmin }));
vi.mock("@/lib/media/cloudinary", () => ({
  isCloudinaryConfigured: configured, uploadImageBuffer: upload, uploadIntroVideoBuffer: vi.fn(),
}));

import { registerStudioImage, readStudioImageLibrary } from "./studio-image-library";
import { GET as listWedding, POST as uploadWedding } from "@/app/api/admin/pdf-templates/upload/route";
import { GET as listTheme, POST as uploadTheme } from "@/app/api/admin/theme-assets/upload/route";

const url = "https://res.cloudinary.com/example/image/upload/v17/image.png";
const id = createHash("sha256").update("example:asset-123:17").digest("hex");
const metadata = {
  asset_id: "asset-123", public_id: "image", secure_url: url, version: 17,
  resource_type: "image", type: "upload", width: 50, height: 70, bytes: 20, format: "png",
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("CLOUDINARY_CLOUD_NAME", "example");
});

test("both admin upload routes preserve the original URL and register a shared stable asset", async () => {
  weddingAdmin.mockResolvedValue(true);
  inviteAdmin.mockResolvedValue(true);
  configured.mockReturnValue(true);
  upload.mockResolvedValue({ url, metadata });
  command.mockResolvedValue({ ok: 1 });
  for (const [post, source] of [[uploadWedding, "wedding-pdf"], [uploadTheme, "einvite-theme"]] as const) {
    const body = new FormData();
    body.set("file", new File(["fixture"], "floral.png", { type: "image/png" }));
    const result = await post(new Request("https://sk.example/upload", { method: "POST", body }));
    expect(result.status).toBe(200);
    expect(await result.json()).toMatchObject({ url, assetId: id });
    expect(command).toHaveBeenLastCalledWith({
      update: "assets",
      updates: [{
        q: { _id: id }, upsert: true,
        u: { $setOnInsert: expect.objectContaining({ originalUrl: url, visibility: "public", source }) },
      }],
    });
  }
});

test("private and foreign originals cannot enter the reusable library", async () => {
  for (const secure_url of [url.replace("/upload/", "/authenticated/"), url.replace("/example/", "/foreign/")]) {
    await expect(registerStudioImage({ ...metadata, secure_url }, "private", "wedding-pdf")).rejects.toThrow();
  }
  expect(command).not.toHaveBeenCalled();
  command.mockResolvedValue({ ok: 1, writeErrors: [{ code: 21 }] });
  await expect(registerStudioImage(metadata, "failed", "wedding-pdf")).rejects.toThrow("registration failed");
});

test("admin picker escapes the search, selects only active public images, and returns safe fields", async () => {
  command.mockResolvedValue({ ok: 1, cursor: { firstBatch: [
    { _id: id, name: "Flowers", originalUrl: url, providerAssetId: "not output" },
    { _id: id, name: "Other cloud", originalUrl: url.replace("/example/", "/foreign/") },
  ] } });
  expect(await readStudioImageLibrary("a.*", 2)).toEqual({
    items: [{ _id: id, name: "Flowers", originalUrl: url }], hasMore: false, page: 2,
  });
  expect(command).toHaveBeenCalledWith(expect.objectContaining({
    filter: expect.objectContaining({
      visibility: "public", status: "active", resourceType: "image", name: { $regex: "a\\.\\*", $options: "i" },
    }),
    limit: 41, skip: 40, singleBatch: true,
  }));
});

test("neither shared picker reads the database for an unauthorized user", async () => {
  const cases = [listWedding, listTheme];
  for (const get of cases) {
    const res = await get(new Request("https://sk.example/upload"));
    expect(res.status).toBe(403);
  }
  expect(command).not.toHaveBeenCalled();
  weddingAdmin.mockResolvedValue(true);
  command.mockResolvedValue({ ok: 1, cursor: { firstBatch: [] } });
  const res = await listWedding(new Request("https://sk.example/upload?page=2"));
  expect(res.headers.get("cache-control")).toBe("private, no-store");
  expect(await res.json()).toEqual({ items: [], hasMore: false, page: 2 });
});

test("the workspace template scope does not authorize E-Invite video uploads", async () => {
  inviteAdmin.mockResolvedValue({ source: "workspace" });
  configured.mockReturnValue(true);
  const body = new FormData();
  body.set("file", new File(["fixture"], "intro.mp4", { type: "video/mp4" }));
  body.set("kind", "video");
  const result = await uploadTheme(new Request("https://sk.example/upload", { method: "POST", body }));
  expect(result.status).toBe(403);
  expect(command).not.toHaveBeenCalled();
});

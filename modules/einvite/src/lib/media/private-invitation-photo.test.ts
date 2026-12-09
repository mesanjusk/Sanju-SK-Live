// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ db: { $runCommandRaw: vi.fn() } }));
const { config, upload, sign } = vi.hoisted(() => ({ config: vi.fn(), upload: vi.fn(), sign: vi.fn() }));
vi.mock("cloudinary", () => ({ v2: { config, uploader: { upload_stream: upload }, utils: { private_download_url: sign } } }));
import { db } from "@/lib/db";
import { isPrivatePhotoOptimizerSource, privateInvitationPhotoId } from "./invitation-photo-path";
import { findPrivateInvitationPhoto, privateInvitationPhotoForPdf, readPrivateInvitationPhoto, sniffInvitationPhoto, storePrivateInvitationPhoto } from "./private-invitation-photo";
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==", "base64");
const scope = "000000000000000000000001";
const providerUrl = "https://api.cloudinary.com/v1_1/testcloud/image/download?signed=fixture";
const raw = vi.mocked(db.$runCommandRaw);
const providerFetch = vi.fn();
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("CLOUDINARY_CLOUD_NAME", "testcloud");
  vi.stubEnv("CLOUDINARY_API_KEY", "test");
  vi.stubEnv("CLOUDINARY_API_SECRET", "test");
  sign.mockReturnValue(providerUrl);
  providerFetch.mockImplementation(() => Promise.resolve(new Response(png)));
  vi.stubGlobal("fetch", providerFetch);
  upload.mockImplementation((params, done) => ({
    end: () => done(null, {
      public_id: params.public_id, secure_url: "https://provider.example/internal", asset_id: "internal",
      version: 1, resource_type: "image", type: "authenticated", width: 1, height: 1, bytes: png.length, format: "png",
    }),
  }));
  raw.mockResolvedValue({ ok: 1, n: 1 });
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it("writes authenticated immutable Cloudinary originals, verifies bytes, and exposes only the site path", async () => {
  const result = await storePrivateInvitationPhoto(png, scope, "gallery");
  expect(result).toMatchObject({ publicId: null, width: 1, height: 1 });
  const id = privateInvitationPhotoId(result.url);
  expect(id).toBeTruthy();
  expect(upload).toHaveBeenCalledWith(expect.objectContaining({
    type: "authenticated", resource_type: "image", public_id: "sk-private-einvite/" + id, overwrite: false,
  }), expect.any(Function));
  expect(providerFetch).toHaveBeenCalledOnce();
  expect(providerFetch.mock.calls[0][0].href).toBe(providerUrl);
  expect(providerFetch.mock.calls[0][1]).toMatchObject({ cache: "no-store", redirect: "error", credentials: "omit" });
  expect(raw).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ insert: "assets", documents: [
    expect.objectContaining({ visibility: "private", source: "einvite-customer-photo", scope, role: "gallery", bytes: png.length }),
  ] }));
  expect(sign.mock.calls[0][2]).toMatchObject({ type: "authenticated", resource_type: "image" });
});

it("blocks wrong scope, transformed/download bytes, and provider host changes", async () => {
  const out = await storePrivateInvitationPhoto(png, scope, "bride");
  const row = (raw.mock.calls[0][0].documents as Record<string, never>[])[0];
  raw.mockResolvedValue({ ok: 1, cursor: { firstBatch: [row] } });
  expect(await privateInvitationPhotoForPdf(out.url, "000000000000000000000002")).toBeNull();
  expect(providerFetch).toHaveBeenCalledTimes(1);
  expect(await privateInvitationPhotoForPdf(out.url, scope)).toBe("data:image/png;base64," + png.toString("base64"));
  const record = await findPrivateInvitationPhoto(privateInvitationPhotoId(out.url)!);
  expect(record).not.toBeNull();

  providerFetch.mockResolvedValueOnce(new Response(Buffer.concat([png, Buffer.from([1])])));
  await expect(readPrivateInvitationPhoto(record!)).rejects.toThrow(/length mismatch/i);
  providerFetch.mockResolvedValueOnce(new Response(Buffer.alloc(png.length)));
  await expect(readPrivateInvitationPhoto(record!)).rejects.toThrow(/verification failed/i);
  const actualFetches = providerFetch.mock.calls.length;
  sign.mockReturnValue("https://api.cloudinary.com.example.invalid/v1_1/testcloud/image/download");
  await expect(readPrivateInvitationPhoto(record!)).rejects.toThrow(/invalid protected/i);
  expect(providerFetch).toHaveBeenCalledTimes(actualFetches);
});

it("does not register a broken upload or allow arbitrary images on the protected lane", async () => {
  expect(sniffInvitationPhoto(Buffer.from("<svg/>"))).toBeNull();
  providerFetch.mockResolvedValueOnce(new Response(Buffer.alloc(png.length)));
  await expect(storePrivateInvitationPhoto(png, scope, "groom")).rejects.toThrow();
  expect(raw).not.toHaveBeenCalled();
});

it("forbids routing protected photos through a shared image optimizer cache", () => {
  for (const source of [
    "/api/media/photo/00000000-0000-0000-0000-000000000001",
    "/%61pi/media/photo/00000000-0000-0000-0000-000000000001",
    "/assets/../api/media/photo/00000000-0000-0000-0000-000000000001",
  ]) expect(isPrivatePhotoOptimizerSource(source)).toBe(true);
  expect(isPrivatePhotoOptimizerSource("/images/lavender.png")).toBe(false);
});

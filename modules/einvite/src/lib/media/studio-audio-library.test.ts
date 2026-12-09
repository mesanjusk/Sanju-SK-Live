import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { raw, upload } = vi.hoisted(() => ({ raw: vi.fn(), upload: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: { $runCommandRaw: raw } }));
vi.mock("@/lib/media/cloudinary", () => ({ sharedAudioFormats: ["mp3", "wav", "flac"], uploadSharedAudioBuffer: upload }));
import { readStudioAudio, registerStudioAudio } from "./studio-audio-library";

const bytes = Buffer.from("a synthetic music fixture");
const checksum = createHash("sha256").update(bytes).digest("hex");
const publicId = "wedding-studio/music/" + checksum;
const url = "https://res.cloudinary.com/our-account/video/upload/v42/" + publicId + ".mp3";
const row = { _id: "b".repeat(64), name: "Shared song", originalUrl: url, format: "mp3", version: 42, publicId, checksum };
const uploaded = { asset_id:"provider-id", public_id:publicId, secure_url:url, resource_type:"video", type:"upload", format:"mp3", version:42, bytes:bytes.length };
const batch = (...rows: unknown[]) => ({ ok: 1, cursor: { firstBatch: rows } });

describe("shared studio audio", () => {
  beforeEach(() => {
    raw.mockReset();
    upload.mockReset();
    vi.stubEnv("CLOUDINARY_CLOUD_NAME", "our-account");
  });
  it("reuses a matching verified original without a second upload or database write", async () => {
    raw.mockResolvedValueOnce(batch(row));
    await expect(registerStudioAudio(bytes, "New file name")).resolves.toEqual({ _id:row._id, name:row.name, originalUrl:url });
    expect(upload).not.toHaveBeenCalled();
    expect(raw).toHaveBeenCalledTimes(1);
    expect(raw.mock.calls[0][0].filter).toMatchObject({checksum, resourceType:"audio", providerResourceType:"video", visibility:"public", status:"active", source:"einvite-music"});
  });
  it("registers new audio using the same immutable identity convention as images and videos", async () => {
    raw.mockResolvedValueOnce(batch()).mockResolvedValueOnce({ok:1});
    upload.mockResolvedValueOnce(uploaded);
    const item=await registerStudioAudio(bytes,"Soundtrack.mp3");
    expect(upload).toHaveBeenCalledWith(bytes,publicId);
    const key=createHash("sha256").update("our-account:provider-id:42").digest("hex");
    expect(item).toEqual({_id:key, name:"Soundtrack.mp3", originalUrl:url});
    expect(raw.mock.calls[1][0].updates[0]).toMatchObject({
      upsert:true, q:{_id:key,resourceType:"audio",status:"active",originalUrl:url},
      u:{$setOnInsert:{_id:key,resourceType:"audio",providerResourceType:"video",originalUrl:url}},
    });
  });
  it.each([
    {format:"mp4"}, {type:"authenticated"}, {bytes:7}, {secure_url:url.replace("/our-account/","/another-account/")},
    {secure_url:url.replace("/v42/","/v42/f_mp3/")}, {secure_url:url+"?token=anything"},
  ])("rejects unexpected provider metadata before registry mutation", async invalid => {
    raw.mockResolvedValueOnce(batch());
    upload.mockResolvedValueOnce({...uploaded,...invalid});
    await expect(registerStudioAudio(bytes,"audio.mp3")).rejects.toThrow("Unverified audio original.");
    expect(raw).toHaveBeenCalledTimes(1);
  });
  it("fails closed on an immutable identity conflict", async () => {
    raw.mockResolvedValueOnce(batch()).mockResolvedValueOnce({ok:1,writeErrors:[{code:11000}]});
    upload.mockResolvedValueOnce(uploaded);
    await expect(registerStudioAudio(bytes,"audio.mp3")).rejects.toThrow("registration failed.");
  });
  it("pages only public audio and strips invalid rows and provider identifiers", async () => {
    raw.mockResolvedValueOnce(batch(row,{...row,originalUrl:url.replace("/our-account/","/other/")}));
    await expect(readStudioAudio(2)).resolves.toEqual({items:[{_id:row._id,name:row.name,originalUrl:url}],page:2,hasMore:false});
    expect(raw.mock.calls[0][0]).toMatchObject({find:"assets",filter:{resourceType:"audio",visibility:"public",source:"einvite-music"},skip:20,limit:21,singleBatch:true,maxTimeMS:3000});
    await expect(readStudioAudio(101)).rejects.toThrow("Invalid audio page.");
  });
});

import { createHash } from "node:crypto";
import { db } from "@/lib/db";
import { sharedAudioFormats, uploadSharedAudioBuffer } from "@/lib/media/cloudinary";

const PAGE_SIZE = 20;
const source = "einvite-music";
const base = "https://res.cloudinary.com";
const publicPrefix = "wedding-studio/music/";
const eligible = { provider: "cloudinary", resourceType: "audio", providerResourceType: "video", source, visibility: "public", status: "active" } as const;
const projection = { _id: 1, name: 1, originalUrl: 1, format: 1, version: 1, publicId: 1, checksum: 1 };
const hex = /^[a-f0-9]{64}$/;

function audioFormat(format: unknown): format is typeof sharedAudioFormats[number] {
  return typeof format === "string" && (sharedAudioFormats as readonly string[]).includes(format);
}
function deliveryRoot() {
  const cloud = process.env.CLOUDINARY_CLOUD_NAME;
  if (!cloud || !/^[\w-]+$/.test(cloud)) throw new Error("Media account not configured.");
  return `${base}/${cloud}/video/upload/`;
}
function validOriginal(url: unknown, format: unknown, version: unknown, publicId: unknown, checksum: unknown) {
  return typeof url === "string" && audioFormat(format) && typeof version === "number" &&
    Number.isSafeInteger(version) && version > 0 && typeof checksum === "string" && hex.test(checksum) &&
    publicId === publicPrefix + checksum && url === `${deliveryRoot()}v${version}/${publicId}.${format}`;
}

function firstBatch(result: Awaited<ReturnType<typeof db.$runCommandRaw>>) {
  const cursor = result.cursor;
  if (result.ok !== 1 || !cursor || typeof cursor !== "object" || Array.isArray(cursor) || !Array.isArray(cursor.firstBatch)) {
    throw new Error("Shared music unavailable.");
  }
  return cursor.firstBatch;
}
function audioView(row: unknown) {
  if (!row || typeof row !== "object" || Array.isArray(row)) return [];
  const item = row as Record<string, unknown>;
  if (typeof item._id !== "string" || !hex.test(item._id) || typeof item.originalUrl !== "string" ||
      !validOriginal(item.originalUrl, item.format, item.version, item.publicId, item.checksum)) return [];
  return [{ _id: item._id, name: typeof item.name === "string" ? item.name : "Shared audio", originalUrl: item.originalUrl }];
}

export async function readStudioAudio(page: number) {
  if (!Number.isInteger(page) || page < 1 || page > 100) throw new Error("Invalid audio page.");
  const rows = firstBatch(await db.$runCommandRaw({
    find: "assets", filter: { ...eligible, originalUrl: { $regex: "^" + deliveryRoot().replace(/[.*+?^${}()|[\]\\]/g, "\\$&") } },
    projection, sort: { createdAt: -1, _id: 1 }, limit: PAGE_SIZE + 1, batchSize: PAGE_SIZE + 1,
    singleBatch: true, skip: (page - 1) * PAGE_SIZE, maxTimeMS: 3000,
  }));
  return { items: rows.slice(0, PAGE_SIZE).flatMap(audioView), page, hasMore: page < 100 && rows.length > PAGE_SIZE };
}

export async function registerStudioAudio(buffer: Buffer, fileName: string) {
  const root = deliveryRoot();
  const checksum = createHash("sha256").update(buffer).digest("hex");
  const publicId = publicPrefix + checksum;
  // Never deduplicate into or out of another Cloudinary account or any customer
  // object. The deterministic ID also keeps concurrent/retried uploads from overwriting.
  const filter = { ...eligible, checksum, publicId, originalUrl: { $regex: "^" + root.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") } };
  const existing = firstBatch(await db.$runCommandRaw({
    find: "assets", filter, projection, limit: 1, batchSize: 1, singleBatch: true, maxTimeMS: 3000,
  }));
  const reusable = existing.flatMap(audioView)[0];
  if (reusable) return reusable;

  const upload = await uploadSharedAudioBuffer(buffer, publicId);
  if (!upload.asset_id || upload.public_id !== publicId || upload.resource_type !== "video" || upload.type !== "upload" ||
      upload.bytes !== buffer.length || !validOriginal(upload.secure_url, upload.format, upload.version, publicId, checksum)) {
    throw new Error("Unverified audio original.");
  }
  const cloud = root.split("/")[3];
  const _id = createHash("sha256").update([cloud, upload.asset_id, String(upload.version)].join(":")).digest("hex");
  const asset = {
    ...eligible, _id, providerAssetId: upload.asset_id, publicId, version: upload.version,
    originalUrl: upload.secure_url, format: upload.format, bytes: upload.bytes, checksum,
    name: fileName.replace(/[\x00-\x1f\x7f]/g, "").trim().slice(0, 180) || "Shared audio",
    createdAt: { $date: new Date().toISOString() },
  };
  // If this identity already exists but is not the precise active original,
  // upsert hits the unique _id and fails; never reactivate or relabel the row.
  const outcome = await db.$runCommandRaw({ update: "assets", updates: [{
    q: { _id, ...eligible, originalUrl: asset.originalUrl, checksum, publicId },
    u: { $setOnInsert: asset }, upsert: true,
  }] });
  if (outcome.ok !== 1 || outcome.writeConcernError || (Array.isArray(outcome.writeErrors) && outcome.writeErrors.length)) {
    throw new Error("Shared audio registration failed.");
  }
  return { _id, name: asset.name, originalUrl: asset.originalUrl };
}

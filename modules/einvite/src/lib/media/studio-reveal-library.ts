import { createHash } from "node:crypto";
import { db } from "@/lib/db";

const idPattern = /^[a-f0-9]{64}$/;
const segment = /^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*$/;
const pageSize = 20;
const projection = { _id: 1, name: 1, publicId: 1, providerAssetId: 1, version: 1, originalUrl: 1, format: 1, width: 1, height: 1, provider: 1, visibility: 1, status: 1, resourceType: 1 };
const eligible = { provider: "cloudinary", visibility: "public", status: "active", resourceType: "video", format: { $in: ["mp4", "webm"] } } as const;

function baseUrl() {
  const cloud = process.env.CLOUDINARY_CLOUD_NAME;
  if (!cloud || !/^[\w-]+$/.test(cloud)) throw new Error("Shared video storage is not configured.");
  return `https://res.cloudinary.com/${cloud}/video/upload/`;
}

function toReveal(row: unknown) {
  if (!row || typeof row !== "object" || Array.isArray(row)) return null;
  const { _id, name, publicId, providerAssetId, version, originalUrl, format, width, height, provider, visibility, status, resourceType } = row as Record<string, unknown>;
  if (provider !== "cloudinary" || visibility !== "public" || status !== "active" || resourceType !== "video" ||
      typeof _id !== "string" || !idPattern.test(_id) || typeof publicId !== "string" ||
      publicId.length > 240 || !publicId.split("/").every(part => segment.test(part)) ||
      typeof providerAssetId !== "string" || !providerAssetId || typeof version !== "number" ||
      !Number.isSafeInteger(version) || version <= 0 || (format !== "mp4" && format !== "webm") ||
      typeof width !== "number" || typeof height !== "number" || !Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1) return null;
  const root = baseUrl();
  const cloud = root.split("/")[3];
  const identity = createHash("sha256").update([cloud, providerAssetId, String(version)].join(":")).digest("hex");
  const path = `v${version}/${publicId}`;
  if (_id !== identity || originalUrl !== `${root}${path}.${format}`) return null;

  // Derived delivery URLs only; never upload, overwrite or link a mutable/foreign original.
  const clip = "eo_5,so_0/c_fill,g_auto,h_960,w_540/fps_24/ac_none/q_auto:eco/";
  const poster = "so_0/c_fill,g_auto,h_960,w_540/q_auto:eco/";
  return {
    id: _id,
    name: typeof name === "string" ? name : "Shared video",
    url: `${root}${clip}vc_h264/${path}.mp4`,
    webmUrl: `${root}${clip}vc_vp9/${path}.webm`,
    posterUrl: `${root}${poster}${path}.webp`,
  };
}

async function fetchVideos({ id, page = 1 }: { id?: string; page?: number }) {
  const root = baseUrl();
  const escaped = root.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const limit = id ? 1 : pageSize + 1;
  const result = await db.$runCommandRaw({
    find: "assets",
    filter: { ...eligible, originalUrl: { $regex: "^" + escaped }, ...(id ? { _id: id } : {}) },
    projection,
    ...(id ? {} : { sort: { createdAt: -1, _id: 1 }, skip: (page - 1) * pageSize }),
    limit, batchSize: limit, singleBatch: true, maxTimeMS: 3000,
  });
  const cursor = result.cursor;
  if (result.ok !== 1 || !cursor || typeof cursor !== "object" || Array.isArray(cursor) || !Array.isArray(cursor.firstBatch))
    throw new Error("Shared reveal video unavailable.");
  return cursor.firstBatch;
}

export async function resolveSharedReveal(id: string) {
  if (!idPattern.test(id)) return null;
  const result = toReveal((await fetchVideos({ id }))[0]);
  return result?.id === id ? result : null;
}

export async function listSharedReveals(page: number) {
  if (!Number.isInteger(page) || page < 1 || page > 100) throw new Error("Invalid shared reveal page.");
  const rows = await fetchVideos({ page });
  return { items: rows.slice(0, pageSize).flatMap(row => { const item=toReveal(row); return item?[item]:[]; }),
    page, hasMore: page < 100 && rows.length > pageSize };
}

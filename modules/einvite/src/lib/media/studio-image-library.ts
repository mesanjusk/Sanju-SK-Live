import { createHash } from "node:crypto";
import { db } from "@/lib/db";

const pageSize = 40;
const escapeRegex = (input: string) => input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

type UploadMetadata = {
  asset_id: string;
  public_id: string;
  secure_url: string;
  version: number;
  resource_type: string;
  type: string;
  width: number;
  height: number;
  bytes: number;
  format: string;
};

function deliveryPrefix() {
  const cloud = process.env.CLOUDINARY_CLOUD_NAME;
  if (!cloud || !/^[\w-]+$/.test(cloud)) throw new Error("Invalid Cloudinary account.");
  return "/" + cloud + "/image/upload/";
}

function verifiedOriginal(value: string) {
  try {
    const url = new URL(value);
    if (url.origin === "https://res.cloudinary.com" &&
        url.pathname.startsWith(deliveryPrefix()) &&
        url.pathname.length > deliveryPrefix().length &&
        !url.username && !url.password && !url.search && !url.hash) return url;
  } catch {
    // Fail closed for malformed or unconfigured media.
  }
  return null;
}

// Same key and collection as the storefront library. No Prisma schema change or
// rewrite of existing template records is needed in either deployment mode.
export async function registerStudioImage(
  upload: UploadMetadata,
  name: string,
  source: "wedding-pdf" | "einvite-theme",
) {
  const url = verifiedOriginal(upload.secure_url);
  if (!url || !upload.asset_id || !upload.public_id || !Number.isSafeInteger(upload.version) ||
      upload.resource_type !== "image" || upload.type !== "upload") {
    throw new Error("Invalid public image upload metadata.");
  }
  const _id = createHash("sha256")
    .update([url.pathname.split("/")[1], upload.asset_id, String(upload.version)].join(":"))
    .digest("hex");
  const asset = {
    _id, provider: "cloudinary", providerAssetId: upload.asset_id,
    publicId: upload.public_id, version: upload.version, originalUrl: url.href,
    resourceType: "image", visibility: "public", status: "active",
    name: name.slice(0, 180), checksum: null, width: upload.width,
    height: upload.height, bytes: upload.bytes, format: upload.format, source,
    createdAt: { $date: new Date().toISOString() },
  };
  const result = await db.$runCommandRaw({
    update: "assets",
    updates: [{ q: { _id }, u: { $setOnInsert: asset }, upsert: true }],
  });
  if (result.ok !== 1 || result.writeConcernError ||
      (Array.isArray(result.writeErrors) && result.writeErrors.length)) {
    throw new Error("Shared library registration failed.");
  }
  return { _id, originalUrl: asset.originalUrl };
}

export async function readStudioImageLibrary(q: string, page: number) {
  const result = await db.$runCommandRaw({
    find: "assets",
    filter: {
      visibility: "public", status: "active", resourceType: "image",
      originalUrl: { $regex: "^https://res\\.cloudinary\\.com" + escapeRegex(deliveryPrefix()) },
      ...(q ? { name: { $regex: escapeRegex(q), $options: "i" } } : {}),
    },
    projection: { _id: 1, name: 1, originalUrl: 1 },
    sort: { createdAt: -1, _id: 1 },
    skip: (page - 1) * pageSize,
    limit: pageSize + 1,
    batchSize: pageSize + 1,
    singleBatch: true, // A complete bounded result; no session-bound getMore cursor.
    maxTimeMS: 5000,
  });
  const cursor = result.cursor;
  if (result.ok !== 1 || !cursor || typeof cursor !== "object" ||
      Array.isArray(cursor) || !Array.isArray(cursor.firstBatch)) {
    throw new Error("Shared library unavailable.");
  }
  const rows = cursor.firstBatch;
  const items = rows.slice(0, pageSize).flatMap(row => {
    if (!row || typeof row !== "object" || Array.isArray(row) ||
        typeof row._id !== "string" || !/^[a-f0-9]{64}$/.test(row._id) ||
        typeof row.originalUrl !== "string") return [];
    const url = verifiedOriginal(row.originalUrl);
    if (!url) return [];
    return [{ _id: row._id, name: typeof row.name === "string" ? row.name : "Shared artwork", originalUrl: url.href }];
  });
  return { items, hasMore: rows.length > pageSize, page };
}

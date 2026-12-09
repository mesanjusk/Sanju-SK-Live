import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { v2 as cloudinary, type UploadApiResponse } from "cloudinary";
import { db } from "@/lib/db";
import {
  PHOTO_DELIVERY_PREFIX, privateInvitationPhotoId, validInvitationPhotoId,
} from "./invitation-photo-path";

const MAX_BYTES = 10 * 1024 * 1024;
const PNG_MAGIC = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const JPG_MAGIC = Buffer.from([0xff, 0xd8, 0xff]);
const SOURCE = "einvite-customer-photo";
const checksum = (value: Buffer | string) => createHash("sha256").update(value).digest("hex");
const storageKey = (id: string) => checksum(SOURCE + ":" + id);

export type InvitationPhotoRole = "bride" | "groom" | "gallery";
type PhotoFormat = "jpg" | "png";
export type PrivateInvitationPhoto = {
  _id: string;
  provider: "cloudinary";
  cloudName: string;
  publicId: string;
  providerAssetId: string;
  resourceType: "image";
  deliveryType: "authenticated";
  visibility: "private";
  status: "active";
  source: typeof SOURCE;
  scope: string;
  role: InvitationPhotoRole;
  format: PhotoFormat;
  bytes: number;
  checksum: string;
  version: number;
  width: number;
  height: number;
};
const isRole = (role: unknown): role is InvitationPhotoRole =>
  role === "bride" || role === "groom" || role === "gallery";

export function sniffInvitationPhoto(bytes: Buffer): PhotoFormat | null {
  if (bytes.length > MAX_BYTES) return null;
  if (bytes.length > PNG_MAGIC.length && bytes.subarray(0, PNG_MAGIC.length).equals(PNG_MAGIC)) return "png";
  if (bytes.length > JPG_MAGIC.length && bytes.subarray(0, JPG_MAGIC.length).equals(JPG_MAGIC)) return "jpg";
  return null;
}

function configuredCloud() {
  const { CLOUDINARY_CLOUD_NAME: cloud_name, CLOUDINARY_API_KEY: api_key, CLOUDINARY_API_SECRET: api_secret } = process.env;
  if (!cloud_name || !/^[-\w]+$/.test(cloud_name) || !api_key || !api_secret)
    throw new Error("Private photo storage not available.");
  cloudinary.config({ cloud_name, api_key, api_secret, secure: true });
  return cloud_name;
}

export async function storePrivateInvitationPhoto(bytes: Buffer, scope: string, role: InvitationPhotoRole) {
  const format = sniffInvitationPhoto(bytes);
  if (!format || !/^[\da-f]{24}$/i.test(scope) || !isRole(role)) throw new Error("Invalid private invitation photo.");
  const cloudName = configuredCloud();
  const id = randomUUID(), publicId = "sk-private-einvite/" + id;
  const info = await new Promise<UploadApiResponse>((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream({
      public_id: publicId, type: "authenticated", overwrite: false, resource_type: "image",
      allowed_formats: ["png", "jpg", "jpeg"],
    }, (error, result) => error || !result ? reject(new Error("Private photo storage failed.")) : resolve(result));
    stream.end(bytes);
  });
  if (info.type !== "authenticated" || info.resource_type !== "image" || info.public_id !== publicId ||
    !info.asset_id || !Number.isSafeInteger(info.version) || info.bytes !== bytes.length ||
    (info.format === "jpeg" ? "jpg" : info.format) !== format ||
    !Number.isSafeInteger(info.width) || info.width < 1 || !Number.isSafeInteger(info.height) || info.height < 1) {
    throw new Error("Private photo metadata did not match the upload.");
  }
  const record: PrivateInvitationPhoto = {
    _id: storageKey(id), provider: "cloudinary", cloudName, publicId, providerAssetId: info.asset_id,
    version: info.version, resourceType: "image", deliveryType: "authenticated", visibility: "private", status: "active",
    source: SOURCE, scope, role, format, bytes: bytes.length, checksum: checksum(bytes), width: info.width, height: info.height,
  };
  // Fail closed before status or buyer records point to an unreadable original.
  await readPrivateInvitationPhoto(record);
  const inserted = await db.$runCommandRaw({ insert: "assets", documents: [{ ...record, createdAt: { $date: new Date().toISOString() } }] });
  if (inserted.ok !== 1 || inserted.n !== 1 || inserted.writeErrors || inserted.writeConcernError) {
    throw new Error("Private photo registration failed.");
  }
  // No raw CDN URL or provider identifier reaches the editor. A failed DB
  // link leaves only an unreferenced authenticated asset, not a public photo.
  return { url: PHOTO_DELIVERY_PREFIX + id, publicId: null, width: info.width, height: info.height };
}

export async function findPrivateInvitationPhoto(id: string): Promise<PrivateInvitationPhoto | null> {
  if (!validInvitationPhotoId(id)) return null;
  const result = await db.$runCommandRaw({
    find: "assets", filter: { _id: storageKey(id), status: "active", visibility: "private", source: SOURCE },
    limit: 1, singleBatch: true,
  });
  const rows = (result.cursor as { firstBatch?: unknown })?.firstBatch;
  if (result.ok !== 1 || !Array.isArray(rows) || rows.length !== 1) return null;
  const row = rows[0] as Partial<PrivateInvitationPhoto>;
  if (!row || row._id !== storageKey(id) || row.provider !== "cloudinary" || row.resourceType !== "image" ||
    row.deliveryType !== "authenticated" || row.visibility !== "private" || row.status !== "active" || row.source !== SOURCE ||
    row.publicId !== "sk-private-einvite/" + id || typeof row.scope !== "string" || !/^[\da-f]{24}$/i.test(row.scope) ||
    !isRole(row.role) || (row.format !== "jpg" && row.format !== "png") ||
    typeof row.bytes !== "number" || !Number.isSafeInteger(row.bytes) || row.bytes < 1 || row.bytes > MAX_BYTES ||
    typeof row.checksum !== "string" || !/^[\da-f]{64}$/.test(row.checksum)) return null;
  return row as PrivateInvitationPhoto;
}

export async function readPrivateInvitationPhoto(record: PrivateInvitationPhoto, fetcher = fetch) {
  const cloudName = configuredCloud();
  if (record.cloudName !== cloudName || record.provider !== "cloudinary" ||
    record.deliveryType !== "authenticated" || record.visibility !== "private" || record.source !== SOURCE) {
    throw new Error("Wrong photo storage account or scope.");
  }
  const signed = cloudinary.utils.private_download_url(record.publicId, record.format, {
    resource_type: "image", type: "authenticated", expires_at: Math.floor(Date.now() / 1000) + 90, attachment: false,
  });
  const requestUrl = new URL(signed);
  if (requestUrl.origin !== "https://api.cloudinary.com" || requestUrl.pathname !== "/v1_1/" + cloudName + "/image/download" ||
    requestUrl.username || requestUrl.password) throw new Error("Invalid protected download.");
  const response = await fetcher(requestUrl, {
    redirect: "error", cache: "no-store", credentials: "omit", signal: AbortSignal.timeout(8000),
  });
  if (!response.ok || !response.body) throw new Error("Private photo unavailable.");
  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let length = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      length += part.value.byteLength;
      if (length > record.bytes) throw new Error("Private photo length mismatch.");
      chunks.push(Buffer.from(part.value));
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  const bytes = Buffer.concat(chunks);
  if (length !== record.bytes || checksum(bytes) !== record.checksum || sniffInvitationPhoto(bytes) !== record.format)
    throw new Error("Private photo verification failed.");
  return { bytes, mime: record.format === "png" ? "image/png" : "image/jpeg" };
}

/** For the already-authorized PDF renderer only. Do not use for public authorization. */
export async function privateInvitationPhotoForPdf(path: string, invitationId: string): Promise<string | null> {
  const id = privateInvitationPhotoId(path);
  if (!id) return null;
  try {
    const record = await findPrivateInvitationPhoto(id);
    if (!record || record.scope !== invitationId || record.bytes > 6 * 1024 * 1024) return null;
    const { bytes, mime } = await readPrivateInvitationPhoto(record);
    return `data:${mime};base64,${bytes.toString("base64")}`;
  } catch {
    return null;
  }
}

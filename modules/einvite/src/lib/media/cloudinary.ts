import { v2 as cloudinary } from "cloudinary";

let configured = false;

export function isCloudinaryConfigured() {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET,
  );
}

function ensureConfigured() {
  if (configured) return;
  if (!isCloudinaryConfigured()) {
    throw new Error(
      "Cloudinary isn't configured. Add CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET to .env.",
    );
  }
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });
  configured = true;
}

export async function uploadImageBuffer(
  buffer: Buffer,
  options: { folder: string },
) {
  ensureConfigured();

  return new Promise<{
    url: string;
    publicId: string;
    width: number;
    height: number;
    metadata: {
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
  }>((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder: options.folder,
        resource_type: "image",
        overwrite: false,
        // Preserve the uploaded master; delivery optimization belongs in derived URLs.
      },
      (error, result) => {
        if (error || !result) {
          reject(error ?? new Error("Cloudinary upload failed"));
          return;
        }
        resolve({
          url: result.secure_url,
          publicId: result.public_id,
          width: result.width,
          height: result.height,
          metadata: {
            asset_id: result.asset_id,
            public_id: result.public_id,
            secure_url: result.secure_url,
            version: result.version,
            resource_type: result.resource_type,
            type: result.type,
            width: result.width,
            height: result.height,
            bytes: result.bytes,
            format: result.format,
          },
        });
      },
    );
    uploadStream.end(buffer);
  });
}

export async function uploadVideoBuffer(
  buffer: Buffer,
  options: { folder: string },
) {
  ensureConfigured();

  return new Promise<{
    url: string;
    publicId: string;
    width: number;
    height: number;
  }>((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder: options.folder,
        resource_type: "video",
        // Preserve the uploaded video master.
      },
      (error, result) => {
        if (error || !result) {
          reject(error ?? new Error("Cloudinary upload failed"));
          return;
        }
        resolve({
          url: result.secure_url,
          publicId: result.public_id,
          width: result.width,
          height: result.height,
        });
      },
    );
    uploadStream.end(buffer);
  });
}

export async function uploadIntroVideoBuffer(
  buffer: Buffer,
  options: { folder: string },
) {
  ensureConfigured();

  const uploaded = await new Promise<{
    publicId: string;
    width: number;
    height: number;
  }>((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder: options.folder,
        resource_type: "video",
      },
      (error, result) => {
        if (error || !result) {
          reject(error ?? new Error("Cloudinary upload failed"));
          return;
        }
        resolve({
          publicId: result.public_id,
          width: result.width,
          height: result.height,
        });
      },
    );
    uploadStream.end(buffer);
  });

  const mp4Url = cloudinary.url(uploaded.publicId, {
    resource_type: "video",
    secure: true,
    format: "mp4",
    transformation: [
      { start_offset: 0, end_offset: 5 },
      { width: 540, height: 960, crop: "fill", gravity: "auto" },
      { fps: 24 },
      { audio_codec: "none" },
      { quality: "auto:eco" },
      { video_codec: "h264" },
    ],
  });

  const webmUrl = cloudinary.url(uploaded.publicId, {
    resource_type: "video",
    secure: true,
    format: "webm",
    transformation: [
      { start_offset: 0, end_offset: 5 },
      { width: 540, height: 960, crop: "fill", gravity: "auto" },
      { fps: 24 },
      { audio_codec: "none" },
      { quality: "auto:eco" },
      { video_codec: "vp9" },
    ],
  });

  const posterUrl = cloudinary.url(uploaded.publicId, {
    resource_type: "video",
    secure: true,
    format: "webp",
    transformation: [
      { start_offset: 0.2 },
      { width: 540, height: 960, crop: "fill", gravity: "auto" },
      { quality: "auto:eco" },
    ],
  });

  return {
    publicId: uploaded.publicId,
    width: uploaded.width,
    height: uploaded.height,
    mp4Url,
    webmUrl,
    posterUrl,
  };
}

export async function uploadAudioBuffer(
  buffer: Buffer,
  options: { folder: string },
) {
  ensureConfigured();

  return new Promise<{ url: string; publicId: string }>((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      // Cloudinary has no dedicated "audio" resource type — audio files go
      // through "video", which is also what lets it accept/serve mp3s.
      { folder: options.folder, resource_type: "video" },
      (error, result) => {
        if (error || !result) {
          reject(error ?? new Error("Cloudinary upload failed"));
          return;
        }
        resolve({ url: result.secure_url, publicId: result.public_id });
      },
    );
    uploadStream.end(buffer);
  });
}

export const sharedAudioFormats = ["mp3", "wav", "flac"] as const;

export type SharedAudioUpload = {
  asset_id: string;
  public_id: string;
  secure_url: string;
  version: number;
  resource_type: string;
  type: string;
  format: string;
  bytes: number;
};

// Admin catalogue only. Keep customer audio on its existing separate upload path.
export async function uploadSharedAudioBuffer(buffer: Buffer, publicId: string) {
  ensureConfigured();
  return new Promise<SharedAudioUpload>((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream({
      public_id: publicId, resource_type: "video", type: "upload",
      overwrite: false, allowed_formats: [...sharedAudioFormats],
    }, (error, result) => {
      if (error || !result) return reject(error ?? new Error("Audio upload failed."));
      const { asset_id, public_id, secure_url, version, resource_type, type, format, bytes } = result;
      resolve({ asset_id, public_id, secure_url, version, resource_type, type, format, bytes });
    });
    stream.end(buffer);
  });
}

export async function deleteImage(
  publicId: string,
  resourceType: "image" | "video" = "image",
) {
  ensureConfigured();
  await cloudinary.uploader.destroy(publicId, { resource_type: resourceType });
}

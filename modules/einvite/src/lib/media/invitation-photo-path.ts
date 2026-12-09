export const PHOTO_DELIVERY_PREFIX = "/api/media/photo/";
const PHOTO_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export function validInvitationPhotoId(value: string): boolean {
  return PHOTO_ID.test(value);
}

export function privateInvitationPhotoId(path: string | null | undefined): string | null {
  if (!path?.startsWith(PHOTO_DELIVERY_PREFIX)) return null;
  const id = path.slice(PHOTO_DELIVERY_PREFIX.length);
  return validInvitationPhotoId(id) ? id : null;
}

export function isPrivatePhotoOptimizerSource(value: string | null): boolean {
  if (!value) return false;
  try {
    const base = "https://preview.invalid";
    const encoded = new URL(value, base).pathname;
    const normalized = new URL(decodeURIComponent(encoded), base).pathname.toLowerCase();
    return normalized.startsWith(PHOTO_DELIVERY_PREFIX);
  } catch {
    return false;
  }
}

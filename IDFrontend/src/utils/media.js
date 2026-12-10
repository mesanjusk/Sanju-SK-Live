// Cloudinary images are uploaded at high resolution. Use a lightweight
// transformed copy for cards; preserve original URLs for full-screen inspection.
// Only transform genuine Cloudinary image/upload URLs to avoid breaking other CDNs.
export function optimizedImage(src, width = 720) {
  if (typeof src !== 'string' || !src) return src || '';
  try {
    const url = new URL(src);
    if (url.protocol !== 'https:' || url.hostname !== 'res.cloudinary.com') return src;
    const parts = url.pathname.match(/^\/([^/]+)\/image\/upload\/(.+)$/);
    if (!parts || !parts[2]) return src;
    const size = Math.max(96, Math.min(1500, Math.round(Number(width) || 720)));
    url.pathname = `/${parts[1]}/image/upload/f_auto,q_auto:good,w_${size}/${parts[2]}`;
    return url.toString();
  } catch { return src; }
}

// Prefer the optimized image, but keep the actual uploaded URL as a fallback.
export function imageCandidates(src,width=720){
  if(typeof src!=='string'||!src.trim())return [];
  const original=src.trim().replace(/^http:\/\/res\.cloudinary\.com\//i,'https://res.cloudinary.com/');
  return [...new Set([optimizedImage(original,width),original].filter(Boolean))];
}


// Prefer every published photo belonging to this listing over an empty pin.
// Keep the original for each failed transform, then try the next photo.
export function listingPreviewCandidates(product, width = 540) {
  const primary = Array.isArray(product?.images) ? product.images : [product?.images];
  return [...new Set([...primary, product?.imageUrl].flatMap(src => imageCandidates(src, width)))];
}

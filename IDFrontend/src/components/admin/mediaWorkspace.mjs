const FILTERS = ['q', 'folder', 'tag', 'source'];

export function mediaQuery(filters, page = 1) {
  const type = ['image', 'video', 'audio'].includes(filters.type) ? filters.type : 'all';
  return {
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
    type,
    ...Object.fromEntries(FILTERS.map(key => [key, String(filters[key] ?? '').trim()])
      .filter(([, value]) => value)),
  };
}

export function safeMediaUrls(raw, type) {
  let url;
  try { url = new URL(raw); } catch { return {}; }
  if (url.origin !== 'https://res.cloudinary.com' || url.username || url.password || url.hash || url.search) return {};
  const path = url.pathname;
  if (!/^\/[\w-]+\/(?:image|video)\/upload\/[^/]/u.test(path)) return {};
  const original = url.href;
  if (type !== 'image' || !/^\/[\w-]+\/image\/upload\/v\d+\/.+/u.test(path)) return { original };
  url.pathname = path.replace('/image/upload/', '/image/upload/c_limit,w_480,h_360,q_auto,f_auto/');
  return { original, preview: url.href };
}

export function mediaMetadataPatch(asset, form) {
  return {
    expectedRevision: Number.isSafeInteger(asset.metadataRevision) ? asset.metadataRevision : 0,
    name: form.name.trim(),
    folder: form.folder.trim(),
    tags: form.tags.split(',').map(tag => tag.trim()).filter(Boolean),
  };
}

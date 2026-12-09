export const ASSET_PAGE_SIZE = 40;
export const ASSET_QUERY_TIMEOUT_MS = 2000;
const MAX_PAGES = 1000;
const MAX_REVISION = Number.MAX_SAFE_INTEGER;
const KEY = /^[\p{L}\p{M}\p{N}_ -]+$/u;

export class AssetMetadataError extends Error {}

function invalid(message) {
  throw new AssetMetadataError(message);
}

function textField(value, max, label) {
  if (typeof value !== 'string' || value.length > 4 * max) invalid('Invalid ' + label + '.');
  const normalized = value.normalize('NFKC').trim().replace(/[ \t]+/g, ' ');
  if (!normalized || normalized.length > max || /[\p{Cc}\p{Cf}]/u.test(normalized)) {
    invalid('Invalid ' + label + '.');
  }
  return normalized;
}

function label(value, max, field) {
  const normalized = textField(value, max, field);
  if (!KEY.test(normalized)) invalid('Invalid ' + field + '.');
  return normalized;
}

function folder(value) {
  if (value === '') return '';
  if (typeof value !== 'string' || value.length > 660) invalid('Invalid folder.');
  const parts = value.normalize('NFKC').split('/');
  if (parts.length > 4) invalid('Use at most four folder levels.');
  return parts.map(part => label(part, 40, 'folder')).join('/');
}

function safeInteger(value, fallback) {
  if (typeof value !== 'string' || !/^\d{1,10}$/.test(value)) return fallback;
  return Math.max(1, Math.min(MAX_PAGES, Number(value)));
}

export function activeLibraryFilter(resourceType) {
  return {
    provider: 'cloudinary',
    visibility: 'public',
    status: 'active',
    resourceType: resourceType ?? { $in: ['image', 'video', 'audio'] },
  };
}

export function parseAssetLibraryQuery(query = {}) {
  const { q, type, folder: folderParam, tag, source, page: pageParam } = query;
  if ([q, type, folderParam, tag, source, pageParam].some(x => x !== undefined && typeof x !== 'string')) {
    invalid('Invalid media filter.');
  }
  if (type && !['image', 'video', 'audio', 'all'].includes(type)) invalid('Invalid media type.');
  const filter = activeLibraryFilter(type === 'all' ? undefined : (type || 'image'));
  if (q?.trim()) {
    const name = textField(q, 80, 'search');
    filter.name = { $regex: name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
  }
  if (folderParam === '/') filter.folderKey = { $in: [null, ''] }; // Also matches older records without a folder.
  else if (folderParam) filter.folderKey = folder(folderParam).toLowerCase();
  if (tag) filter.tagKeys = label(tag, 32, 'tag').toLowerCase();
  if (source) {
    if (!/^[a-z0-9][a-z0-9_-]{0,47}$/.test(source)) invalid('Invalid media source.');
    filter.source = source;
  }
  const page = safeInteger(pageParam, 1);
  return { filter, page, skip: (page - 1) * ASSET_PAGE_SIZE, limit: ASSET_PAGE_SIZE + 1 };
}

export function parseAssetMetadataPatch(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some(key => !['expectedRevision', 'name', 'folder', 'tags'].includes(key))) {
    invalid('Only name, folder and tags can be edited.');
  }
  const { expectedRevision } = input;
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0 || expectedRevision >= MAX_REVISION) {
    invalid('A valid metadata revision is required.');
  }
  const set = {};
  if (Object.hasOwn(input, 'name')) set.name = textField(input.name, 180, 'name');
  if (Object.hasOwn(input, 'folder')) {
    set.folder = folder(input.folder);
    set.folderKey = set.folder.toLowerCase();
  }
  if (Object.hasOwn(input, 'tags')) {
    if (!Array.isArray(input.tags) || input.tags.length > 12) invalid('Use no more than twelve tags.');
    const tags = new Map();
    for (const value of input.tags) {
      const display = label(value, 32, 'tag');
      const key = display.toLowerCase();
      if (!tags.has(key)) tags.set(key, display);
    }
    set.tags = [...tags.values()];
    set.tagKeys = [...tags.keys()];
  }
  if (!Object.keys(set).length) invalid('Choose a name, folder or tags to update.');
  return { expectedRevision, set };
}

export const ASSET_LIBRARY_PROJECTION = Object.freeze({
  _id: 1, name: 1, originalUrl: 1, width: 1, height: 1, bytes: 1, format: 1, createdAt: 1,
  provider: 1, version: 1, duration: 1, resourceType: 1, folder: 1, tags: 1, source: 1, metadataRevision: 1,
});

export function libraryMetadataView(asset) {
  return {
    provider: asset.provider ?? 'cloudinary',
    version: Number.isFinite(asset.version) ? asset.version : null,
    resourceType: asset.resourceType ?? 'image',
    duration: Number.isFinite(asset.duration) ? asset.duration : null,
    folder: typeof asset.folder === 'string' ? asset.folder : '',
    tags: Array.isArray(asset.tags) ? asset.tags.filter(tag => typeof tag === 'string').slice(0, 12) : [],
    source: typeof asset.source === 'string' ? asset.source : '',
    metadataRevision: Number.isSafeInteger(asset.metadataRevision) ? asset.metadataRevision : 0,
  };
}

export async function editPublicAssetMetadata(collection, id, input, now = new Date()) {
  if (typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id)) invalid('Invalid media identifier.');
  const { expectedRevision, set } = parseAssetMetadataPatch(input);
  const filter = { _id: id, ...activeLibraryFilter() };
  const revision = expectedRevision === 0
    ? { $or: [{ metadataRevision: { $exists: false } }, { metadataRevision: 0 }] }
    : { metadataRevision: expectedRevision };
  const updated = await collection.findOneAndUpdate({ ...filter, ...revision }, {
    $set: { ...set, metadataUpdatedAt: now },
    $inc: { metadataRevision: 1 },
  }, {
    projection: ASSET_LIBRARY_PROJECTION, returnDocument: 'after',
    includeResultMetadata: false, maxTimeMS: ASSET_QUERY_TIMEOUT_MS,
  });
  if (updated) return { status: 200, asset: updated };

  const existing = await collection.findOne(filter, {
    projection: { _id: 1 }, maxTimeMS: ASSET_QUERY_TIMEOUT_MS,
  });
  return { status: existing ? 409 : 404 };
}

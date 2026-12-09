import { artworkId, artworkKeys, formatLabel, sideLabels } from './formats.mjs';

const designs = ['table', 'wall'].flatMap(type => ['3', '6'].map(format => ({
  type, format, labels: sideLabels(format),
})));
const defaultScope = 'default';
const keys = [...new Set(designs.flatMap(({ type, format, labels }) =>
  labels.flatMap((_, side) => artworkKeys(defaultScope, String(side), type, format))))];

const dimensions = row => Number.isSafeInteger(row.width) && row.width > 0
  && Number.isSafeInteger(row.height) && row.height > 0 ? [row.width, row.height] : null;

// Validate the dedicated cookie through the existing workspace backend before reading anything.
// This verifier cannot authorize the legacy Calendar admin API.
export async function canReviewDefaultArtwork({ mode, port, token, fetcher = fetch }) {
  if (!['embedded', 'fresh'].includes(mode) || !/^\d{1,5}$/.test(port ?? '')
    || Number(port) < 1 || Number(port) > 65535
    || typeof token !== 'string' || token.length > 4096
    || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) return false;
  try {
    const response = await fetcher(
      'http://127.0.0.1:' + port + '/_sk-store/api/pdf-studio-auth/calendar-review/verify',
      { method: 'POST', headers: { Authorization: 'Bearer ' + token }, cache: 'no-store',
        redirect: 'error', signal: AbortSignal.timeout(5000) },
    );
    return response.ok && (await response.json()).ok === true;
  } catch {
    return false;
  }
}

export async function readDefaultArtworkReview(collection) {
  // A closed list of default IDs and a metadata-only projection exclude centre
  // artwork, filenames, Cloudinary references and all image data.
  const rows = await collection.find({ _id: { $in: keys } }, {
    projection: { _id: 1, approved: 1, width: 1, height: 1 },
    maxTimeMS: 2500,
  }).limit(keys.length).toArray();
  const byId = new Map(rows.map(row => [row._id, row]));
  return designs.map(({type, format, labels}) => ({
    type, format, label: formatLabel(format),
    slots: labels.map((label, i) => {
      const candidates = artworkKeys(defaultScope, String(i), type, format).map(k => byId.get(k)).filter(Boolean);
      const row = candidates.find(row => row.approved === true) ?? candidates[0];
      return {
        label, status: !row ? 'missing' : row.approved === true ? 'approved' : 'unapproved',
        dimensions: row ? dimensions(row) : null,
        usesSharedFallback: Boolean(row && row._id !== artworkId(defaultScope, String(i), type, format)),
      };
    }),
  }));
}

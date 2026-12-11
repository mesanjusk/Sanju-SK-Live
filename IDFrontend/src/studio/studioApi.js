// SK Design Studio API client (staff session via the shared axios instance).
import api from '../api';

const base = '/api/platform';
const data = request => request.then(r => r.data);

export function messageOf(error, fallback = 'Something went wrong. Please try again.') {
  return error?.response?.data?.message || fallback;
}

export const studioApi = {
  me: () => data(api.get(base + '/me')),
  listDesigns: params => data(api.get(base + '/designs', { params })),
  getDesign: designUuid => data(api.get(base + '/designs/' + designUuid)),
  createDesign: body => data(api.post(base + '/designs', body)),
  saveDesign: (designUuid, body) => data(api.put(base + '/designs/' + designUuid, body)),
  renameDesign: (designUuid, title) => data(api.patch(base + '/designs/' + designUuid, { title })),
  revisions: designUuid => data(api.get(base + '/designs/' + designUuid + '/revisions')),
  restore: (designUuid, revisionUuid, expectedRevision) => data(api.post(base + '/designs/' + designUuid + '/restore', { revisionUuid, expectedRevision })),
  templateFor: designUuid => data(api.get(base + '/designs/' + designUuid + '/template')),
  createTemplate: body => data(api.post(base + '/templates', body)),
  publishTemplate: (templateUuid, revisionUuid) => data(api.post(base + '/templates/' + templateUuid + '/publish', { revisionUuid })),
  setOrderMode: (templateUuid, orderMode) => data(api.patch(base + '/templates/' + templateUuid, { orderMode })),
  resolveAssets: async uuids => {
    const unique = [...new Set(uuids)].filter(Boolean);
    const out = new Map();
    for (let i = 0; i < unique.length; i += 100) {
      const { assets } = await data(api.get(base + '/assets', { params: { uuids: unique.slice(i, i + 100).join(',') } }));
      for (const asset of assets) out.set(asset.assetUuid, asset);
    }
    return out;
  },
  /** Assets of a saved design, including the customer's own private photos. */
  designAssets: async designUuid => new Map((await data(api.get(base + '/designs/' + designUuid + '/assets'))).assets.map(a => [a.assetUuid, a])),
  printPlan: body => data(api.post(base + '/print/plan', body)),
  printCheck: body => data(api.post(base + '/print/check', body)),
  searchProducts: search => data(api.get('/api/listings', { params: { paged: 1, search, limit: 12 } })),
  uploadAsset: file => {
    const form = new FormData();
    form.append('image', file);
    return data(api.post('/api/assets', form, { timeout: 120000 }));
  },
};

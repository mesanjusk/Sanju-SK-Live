// Customer personalisation API. A separate axios instance on purpose: it never
// sends the staff bearer token, only this browser's guest token (X-SK-Guest).
import axios from 'axios';
import { readGuestToken, writeGuestToken } from './customerModel.mjs';

const http = axios.create({
  baseURL: (import.meta.env.VITE_API_BASE_URL || 'https://sanju-sk-live.onrender.com') + '/api/platform',
  timeout: 20000,
});
const data = request => request.then(r => r.data);

let pending = null;
/** This browser's guest token, created once and kept in localStorage. */
export async function guestToken() {
  const existing = readGuestToken();
  if (existing) return existing;
  pending ??= http.post('/guest-session').then(r => { writeGuestToken(r.data.token); return r.data.token; }).finally(() => { pending = null; });
  return pending;
}

const asGuest = async () => ({ headers: { 'X-SK-Guest': await guestToken() } });

export function customerMessage(error, fallback = 'Something went wrong. Please try again.') {
  if (!error?.response) return 'No connection. Check your internet and try again.';
  if (error.response.status === 429) return 'Too many requests. Please wait a minute and try again.';
  return error.response.data?.message || fallback;
}

export const customerApi = {
  personalization: productUuid => data(http.get('/products/' + productUuid + '/personalization')),
  start: async productUuid => data(http.post('/products/' + productUuid + '/designs', {}, await asGuest())),
  design: async designUuid => data(http.get('/designs/' + designUuid, await asGuest())),
  assets: async designUuid => {
    const { assets } = await data(http.get('/designs/' + designUuid + '/assets', await asGuest()));
    return new Map(assets.map(a => [a.assetUuid, a]));
  },
  publicAssets: async uuids => {
    if (!uuids.length) return new Map();
    const { assets } = await data(http.get('/assets', { params: { uuids: uuids.slice(0, 100).join(',') } }));
    return new Map(assets.map(a => [a.assetUuid, a]));
  },
  edit: async (designUuid, expectedRevision, edits) => data(http.patch('/designs/' + designUuid + '/customer', { expectedRevision, edits }, await asGuest())),
  uploadPhoto: async (designUuid, file) => {
    const form = new FormData();
    form.append('photo', file);
    return data(http.post('/designs/' + designUuid + '/photos', form, { ...(await asGuest()), timeout: 120000 }));
  },
  order: async body => data(http.post('/orders', body, await asGuest())),
};

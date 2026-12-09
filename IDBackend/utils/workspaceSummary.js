import { ROLE_DEFAULTS } from "./userAccounts.js";

const groups = [
  ['canManageProducts', ['products']],
  ['canManageCategories', ['categories', 'subcategories']],
  ['canManageBanners', ['banners']],
  ['canManageLeads', ['leads', 'leadsToday', 'newLeads']],
];

export function summaryKeys(user) {
  if (!Object.hasOwn(ROLE_DEFAULTS, user?.role)) return null;
  if (user?.role !== 'admin' && user?.permissions?.canViewDashboard !== true) return null;
  return groups.flatMap(([permission, keys]) =>
    user.role === 'admin' || user.permissions?.[permission] === true ? keys : []);
}

// The workspace is in India. Use the same business day regardless of Render's timezone.
export function businessDay(timestamp) {
  const offset = 330 * 60 * 1000;
  const day = 24 * 60 * 60 * 1000;
  const start = Math.floor((timestamp + offset) / day) * day - offset;
  return { $gte: new Date(start), $lt: new Date(start + day) };
}

export function createWorkspaceSummary(readers, { now = Date.now, ttlMs = 30_000 } = {}) {
  const cache = new Map();
  const pending = new Map();
  const failed = new Map();
  function getCounter(key, requestedAt) {
    const filter = key === 'leadsToday' ? { createdAt: businessDay(requestedAt) }
      : key === 'newLeads' ? { status: 'new' } : {};
    // Add the reporting date to the in-flight/cache identity so midnight
    // never displays the previous day's leads. There are at most seven keys.
    const reportingDay = key === 'leadsToday' ? +filter.createdAt.$gte : null;
    const entry = cache.get(key);
    if (entry && requestedAt - entry.sampledAt < ttlMs && entry.reportingDay === reportingDay) return Promise.resolve(entry);
    const inFlight = pending.get(key);
    if (inFlight?.reportingDay === reportingDay) return inFlight.promise;
    const failure = failed.get(key);
    if (failure?.reportingDay === reportingDay && requestedAt - failure.sampledAt < 5_000) {
      return Promise.reject(Error('Counter unavailable'));
    }
    const promise = Promise.resolve().then(() => readers[key](filter)).then(value => {
      if (!Number.isSafeInteger(value) || value < 0) throw Error('Counter unavailable');
      const result = { value, sampledAt: requestedAt, reportingDay };
      // A slow response across midnight must not replace a newer count.
      if ((cache.get(key)?.sampledAt ?? -Infinity) <= requestedAt) cache.set(key, result);
      if ((failed.get(key)?.sampledAt ?? -Infinity) <= requestedAt) failed.delete(key);
      return result;
    }).catch(() => {
      if ((failed.get(key)?.sampledAt ?? -Infinity) <= requestedAt) failed.set(key, { sampledAt: requestedAt, reportingDay });
      throw Error('Counter unavailable');
    }).finally(() => { if (pending.get(key)?.promise === promise) pending.delete(key); });
    pending.set(key, { reportingDay, promise });
    return promise;
  }

  return async function workspaceSummary(user) {
    const keys = summaryKeys(user);
    if (!keys) return null;
    const requestedAt = now();
    const results = await Promise.allSettled(keys.map(key => getCounter(key, requestedAt)));
    const metrics = {}, unavailable = [];
    let sampledAt = requestedAt;
    results.forEach((result, index) => {
      if (result.status === 'fulfilled') {
        metrics[keys[index]] = result.value.value;
        sampledAt = Math.min(sampledAt, result.value.sampledAt);
      } else unavailable.push(keys[index]);
    });
    return { metrics, unavailable, asOf: new Date(sampledAt).toISOString() };
  };
}

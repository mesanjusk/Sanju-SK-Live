const galleryUrl = '/api/sk-unified/catalogue?view=gallery';
const abortReason = signal => signal.reason ?? new DOMException('Aborted', 'AbortError');

function delay(signal) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const onAbort = () => { clearTimeout(timer); reject(abortReason(signal)); };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, 500);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export async function loadNativeGallery({signal, fetchImpl = fetch, wait = delay}) {
  const read = () => {
    signal.throwIfAborted();
    return fetchImpl(galleryUrl, { cache: 'no-store', signal });
  };
  let response = await read();
  if (response.status === 503) {
    // We only retry the initial service-unavailable GET, never a 4xx or a
    // malformed successful response. No catalogue is retained across loads.
    void response.body?.cancel().catch(() => {});
    await wait(signal);
    response = await read();
  }
  signal.throwIfAborted();
  if (!response.ok) throw new Error('Studio catalogue unavailable');
  const data = await response.json();
  signal.throwIfAborted();
  if (data?.version !== 1 || !Array.isArray(data.galleryCards)) throw new Error('Invalid studio catalogue');
  return data;
}

// Share only the currently in-flight read between Home and Products; never
// share settled data across navigation. Each caller has its own abort scope.
export function createNativeGallerySubscriber(load = loadNativeGallery) {
  let active;
  return function subscribe(signal) {
    signal.throwIfAborted();
    if (!active || active.controller.signal.aborted) {
      const controller = new AbortController();
      const current = { controller, subscribers: 0 };
      const settled = () => { if (active === current) active = undefined; };
      current.result = Promise.resolve().then(() => load({ signal: controller.signal })).finally(settled);
      active = current;
    }
    const current = active;
    current.subscribers++;
    return new Promise((resolve, reject) => {
      let finished = false;
      const release = () => {
        if (finished) return false;
        finished = true;
        signal.removeEventListener('abort', onAbort);
        current.subscribers--;
        // React can replace an effect synchronously (e.g. Strict Mode).
        // A new subscriber in this turn keeps the original request alive.
        if (!current.subscribers) queueMicrotask(() => {
          if (!current.subscribers && active === current) current.controller.abort();
        });
        return true;
      };
      const onAbort = () => { if (release()) reject(abortReason(signal)); };
      signal.addEventListener('abort', onAbort, { once: true });
      current.result.then(value => { if (release()) resolve(value); }, error => { if (release()) reject(error); });
    });
  };
}

export const subscribeNativeGallery = createNativeGallerySubscriber();

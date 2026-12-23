// Small in-memory fixed-window limiter. One instance runs on Render, so this
// is enough to stop scripted abuse of public endpoints without another service.

// The visitor's address behind Render's proxy. Render's edge overwrites
// cf-connecting-ip, so it is only trusted there; elsewhere the last
// X-Forwarded-For entry is the one added by the nearest proxy.
export const clientAddress = req => {
  const edge = process.env.RENDER ? req.headers['cf-connecting-ip'] : '';
  if (typeof edge === 'string' && edge.trim()) return edge.trim();
  const header = req.headers['x-forwarded-for'];
  const last = typeof header === 'string' ? header.split(',').pop().trim() : '';
  return last || req.socket?.remoteAddress || 'unknown';
};

// A server-side page render calls this same process directly, without a proxy.
export const isInternalCall = req => !req.headers['x-forwarded-for'] && !req.headers['cf-connecting-ip'] &&
  ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket?.remoteAddress);

export function rateLimit({ windowMs = 60_000, max = 30, key = clientAddress, skip = () => false, now = () => Date.now() } = {}) {
  const hits = new Map();
  let sweep = now() + windowMs;
  return (req, res, next) => {
    if (skip(req)) return next();
    const t = now();
    if (t > sweep) {
      for (const [k, v] of hits) if (v.reset <= t) hits.delete(k);
      sweep = t + windowMs;
    }
    const id = key(req);
    let entry = hits.get(id);
    if (!entry || entry.reset <= t) {
      entry = { count: 0, reset: t + windowMs };
      hits.set(id, entry);
    }
    entry.count += 1;
    if (entry.count > max) {
      res.set('Retry-After', String(Math.ceil((entry.reset - t) / 1000)));
      return res.status(429).json({ message: 'Too many requests. Please wait a moment and try again.' });
    }
    next();
  };
}

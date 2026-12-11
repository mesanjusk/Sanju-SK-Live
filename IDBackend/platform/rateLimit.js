// Small in-memory fixed-window limiter. One instance runs on Render, so this
// is enough to stop scripted abuse of public endpoints without another service.

export function rateLimit({ windowMs = 60_000, max = 30, key = req => req.ip ?? 'unknown', now = () => Date.now() } = {}) {
  const hits = new Map();
  let sweep = now() + windowMs;
  return (req, res, next) => {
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

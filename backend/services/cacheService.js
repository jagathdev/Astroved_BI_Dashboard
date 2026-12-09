/**
 * Lightweight in-memory TTL cache for dashboard API responses.
 */
const store = new Map();

export const getCached = (key) => {
  const entry = store.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    store.delete(key);
    return null;
  }
  return entry.value;
};

export const setCached = (key, value, ttlMs = 2 * 60 * 1000) => {
  store.set(key, { value, expiresAt: Date.now() + ttlMs });
};

export const clearCache = (prefix = '') => {
  if (!prefix) {
    store.clear();
    return;
  }
  for (const key of store.keys()) {
    if (key.startsWith(prefix)) store.delete(key);
  }
};

/**
 * Express middleware that caches GET JSON responses by URL.
 * Bypassed when ?refresh=true is passed.
 */
export const cacheMiddleware = (ttlMs = 2 * 60 * 1000) => (req, res, next) => {
  if (req.method !== 'GET' || req.query.refresh === 'true') {
    return next();
  }
  const cacheKey = req.originalUrl.split('&refresh=')[0];
  const cached = getCached(cacheKey);
  if (cached) {
    return res.json(cached);
  }
  const originalJson = res.json.bind(res);
  res.json = (body) => {
    if (res.statusCode >= 200 && res.statusCode < 300) {
      setCached(cacheKey, body, ttlMs);
    }
    return originalJson(body);
  };
  next();
};

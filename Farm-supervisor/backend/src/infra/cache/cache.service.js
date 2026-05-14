const memoryStore = new Map();

let redis = null;
try {
  // Optional dependency. If not installed/configured we fallback to memory cache.
  // eslint-disable-next-line global-require, import/no-extraneous-dependencies
  const IORedis = require("ioredis");
  if (process.env.REDIS_URL) {
    redis = new IORedis(process.env.REDIS_URL, {
      maxRetriesPerRequest: 1,
      enableReadyCheck: false,
    });
  }
} catch {
  redis = null;
}

function nowMs() {
  return Date.now();
}

function namespacedKey(key) {
  return `farm:${key}`;
}

async function get(key) {
  const ns = namespacedKey(key);
  if (redis) {
    const raw = await redis.get(ns);
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  const row = memoryStore.get(ns);
  if (!row) return null;
  if (row.expiresAt <= nowMs()) {
    memoryStore.delete(ns);
    return null;
  }
  return row.value;
}

async function set(key, value, ttlSeconds = 30) {
  const ns = namespacedKey(key);
  if (redis) {
    await redis.set(ns, JSON.stringify(value), "EX", Math.max(1, ttlSeconds));
    return;
  }
  memoryStore.set(ns, {
    value,
    expiresAt: nowMs() + Math.max(1, ttlSeconds) * 1000,
  });
}

async function del(key) {
  const ns = namespacedKey(key);
  if (redis) {
    await redis.del(ns);
    return;
  }
  memoryStore.delete(ns);
}

async function delByPrefix(prefix) {
  const nsPrefix = namespacedKey(prefix);
  if (redis) {
    const keys = await redis.keys(`${nsPrefix}*`);
    if (keys.length) await redis.del(...keys);
    return;
  }
  for (const key of memoryStore.keys()) {
    if (key.startsWith(nsPrefix)) {
      memoryStore.delete(key);
    }
  }
}

module.exports = {
  get,
  set,
  del,
  delByPrefix,
  getCacheHealth: () => ({
    mode: redis ? "redis" : "memory",
    healthy: Boolean(redis ? redis.status === "ready" || redis.status === "connect" : true),
    memoryKeys: memoryStore.size,
  }),
};

'use strict';

// Tiny read-through cache for data that is identical for every student in a batch
// (lots, leaderboard, bid tape, live auction state). When a live update makes ~50
// browsers refetch together, they share one MongoDB query instead of 50.
// Any write clears the cache (see realtime.notify), so nobody sees stale data after a bid.
// Entries marked `persistent` (signed-in session identity) survive clear() and expire by TTL.

const entries = new Map();
const DEFAULT_TTL_MS = Number(process.env.READ_CACHE_MS || 1500);

async function cached(key, loader, ttlMs = DEFAULT_TTL_MS, { persistent = false } = {}) {
  const now = Date.now();
  const hit = entries.get(key);
  if (hit && hit.expires > now) return hit.promise;
  const promise = Promise.resolve().then(loader);
  entries.set(key, { promise, expires: now + ttlMs, persistent });
  promise.catch(() => entries.delete(key));
  return promise;
}

function clear() {
  const now = Date.now();
  for (const [key, entry] of entries) if (!entry.persistent || entry.expires <= now) entries.delete(key);
}

module.exports = { cached, clear };

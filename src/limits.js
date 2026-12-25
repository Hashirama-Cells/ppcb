// Counting hits in memory, so that one visitor can only use a small part of what is meant for everybody.
// A restart starts the counts again.
export const DAY_MS = 24 * 60 * 60 * 1000;
export const TEN_MINUTES = 10 * 60 * 1000;
const MAX_KEYS = 50_000; // someone moving through addresses must not fill the memory
const BLOCK_ROOM = 3; // a block of addresses gets the room of three visitors: phone companies share them out

// Fixed-window limiter: allow `limit` hits per key per window.
export function rateLimiter({ limit, windowMs, now = Date.now }) {
  const hits = new Map(); // the oldest windows come first
  const current = (key) => {
    const entry = hits.get(key);
    return entry && now() - entry.start < windowMs ? entry : null;
  };
  const allow = (key) => {
    let entry = current(key);
    if (!entry) {
      entry = { start: now(), count: 0 };
      hits.delete(key);
      hits.set(key, entry);
      for (const [old, { start }] of hits) {
        if (hits.size <= MAX_KEYS && now() - start < windowMs) break;
        hits.delete(old);
      }
    }
    entry.count++;
    return entry.count <= limit;
  };
  // Looks without counting: has this key used up its hits?
  allow.spent = (key) => (current(key)?.count || 0) >= limit;
  return allow;
}

// The same for visitors, {key, block}: also counts the larger block of addresses someone can move through.
// A hit refused for one address doesn't use up what its block has.
export function visitorLimiter({ limit, windowMs }) {
  const one = rateLimiter({ limit, windowMs });
  const many = rateLimiter({ limit: limit * BLOCK_ROOM, windowMs });
  const allow = ({ key, block }, scope = "") => one(`${scope} ${key}`) && (!block || many(`${scope} ${block}`));
  allow.spent = ({ key, block }, scope = "") => one.spent(`${scope} ${key}`) || Boolean(block && many.spent(`${scope} ${block}`));
  return allow;
}

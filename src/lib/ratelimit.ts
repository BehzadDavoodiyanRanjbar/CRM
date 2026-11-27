/** In-memory throttling for the public pages (single server process). */
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS = 5;
const fails = new Map<string, { n: number; first: number }>();

export function loginBlockedMs(key: string, now = Date.now()): number {
  const f = fails.get(key);
  if (!f) return 0;
  if (now - f.first > WINDOW_MS) { fails.delete(key); return 0; }
  return f.n >= MAX_FAILS ? WINDOW_MS - (now - f.first) : 0;
}
export function recordLoginFail(key: string, now = Date.now()) {
  const f = fails.get(key);
  if (!f || now - f.first > WINDOW_MS) fails.set(key, { n: 1, first: now }); else f.n++;
  if (fails.size > 5000) for (const [k, v] of fails) if (now - v.first > WINDOW_MS) fails.delete(k);
}
export const clearLoginFails = (key: string) => { fails.delete(key); };

/** Generic counter: returns false once `max` hits happened inside `windowMs` for this key (used for sign-ups and captcha images). */
const hits = new Map<string, number[]>();
export function rateHit(key: string, max: number, windowMs: number, now = Date.now()): boolean {
  const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (list.length >= max) { hits.set(key, list); return false; }
  list.push(now); hits.set(key, list);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k);
  return true;
}

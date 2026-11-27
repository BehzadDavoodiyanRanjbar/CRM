import 'server-only';
import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { toEnDigits } from './text';

/**
 * Self-hosted image captcha (no external service — works on Iranian servers).
 * The answer is never sent to the browser: the cookie carries an HMAC of it, signed and valid 5 minutes, usable once.
 */
export const CAPTCHA_COOKIE = 'crm_cap';
const TTL_S = 300;
const secret = () => {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error('SESSION_SECRET تنظیم نشده است');
  return s;
};
const mac = (answer: string, jti: string) => createHmac('sha256', secret()).update(`captcha|${jti}|${answer}`).digest('hex');
const used = new Map<string, number>();

// 7-point stroke font for digits (x 0..10, y 0..16)
const GLYPH: Record<string, number[][][]> = {
  '0': [[[1, 1], [9, 1], [9, 15], [1, 15], [1, 1]]],
  '1': [[[2, 4], [5, 1], [5, 15]], [[2, 15], [8, 15]]],
  '2': [[[1, 3], [3, 1], [8, 1], [9, 4], [9, 7], [1, 15], [9, 15]]],
  '3': [[[1, 2], [8, 1], [9, 5], [4, 8], [9, 11], [8, 15], [1, 14]]],
  '4': [[[7, 15], [7, 1], [1, 11], [10, 11]]],
  '5': [[[9, 1], [2, 1], [1, 8], [7, 7], [9, 10], [8, 14], [1, 15]]],
  '6': [[[8, 1], [3, 3], [1, 9], [1, 13], [4, 15], [8, 14], [9, 10], [6, 8], [1, 10]]],
  '7': [[[1, 1], [9, 1], [4, 15]]],
  '8': [[[5, 8], [1, 5], [3, 1], [7, 1], [9, 5], [5, 8], [1, 12], [3, 15], [7, 15], [9, 12], [5, 8]]],
  '9': [[[9, 7], [4, 9], [1, 6], [2, 2], [6, 1], [9, 4], [9, 9], [7, 14], [2, 15]]],
};

export function renderSvg(answer: string): string {
  const W = 190, H = 64;
  const r = (a: number, b: number) => a + Math.random() * (b - a);
  let body = '';
  for (let i = 0; i < 7; i++) body += `<path d="M${r(0, W)} ${r(0, H)} Q${r(0, W)} ${r(0, H)} ${r(0, W)} ${r(0, H)}" stroke="hsl(${randomInt(0, 360)} 45% 55%)" stroke-width="${r(1, 2.2).toFixed(1)}" fill="none" opacity=".7"/>`;
  [...answer].forEach((ch, i) => {
    const sc = r(1.7, 2.2), rot = r(-18, 18), x = 14 + i * 34 + r(-3, 3), y = r(10, 18);
    const strokes = (GLYPH[ch] ?? []).map((pl) => `<polyline points="${pl.map(([px, py]) => `${(px + r(-.5, .5)).toFixed(1)},${(py + r(-.5, .5)).toFixed(1)}`).join(' ')}" fill="none" stroke="hsl(${randomInt(200, 250)} 60% ${randomInt(22, 38)}%)" stroke-width="${r(1.1, 1.6).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
    body += `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${rot.toFixed(1)} 5 8) scale(${sc.toFixed(2)})">${strokes}</g>`;
  });
  for (let i = 0; i < 40; i++) body += `<circle cx="${r(0, W).toFixed(0)}" cy="${r(0, H).toFixed(0)}" r="${r(.6, 1.4).toFixed(1)}" fill="hsl(${randomInt(0, 360)} 40% 50%)" opacity=".6"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><rect width="100%" height="100%" fill="#f1f5fb"/>${body}</svg>`;
}

/** New captcha: returns the SVG and the signed token to store in the cookie. */
export async function newCaptcha() {
  const answer = String(randomInt(10000, 100000));
  const jti = randomBytes(8).toString('hex');
  const token = await new SignJWT({ h: mac(answer, jti) }).setProtectedHeader({ alg: 'HS256' }).setJti(jti).setIssuedAt().setExpirationTime(`${TTL_S}s`).sign(new TextEncoder().encode(secret()));
  return { svg: renderSvg(answer), token, answer };
}

/** Checks the typed answer against the cookie; always consumes the captcha (a wrong guess needs a new image). */
export async function verifyCaptcha(typed: string): Promise<boolean> {
  const jar = await cookies();
  const token = jar.get(CAPTCHA_COOKIE)?.value;
  jar.delete(CAPTCHA_COOKIE);
  return await checkCaptcha(token, typed);
}

export async function checkCaptcha(token: string | undefined, typed: string): Promise<boolean> {
  if (!token) return false;
  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(secret()));
    const jti = String(payload.jti ?? '');
    const now = Date.now();
    for (const [k, t] of used) if (now - t > TTL_S * 1000) used.delete(k);
    if (!jti || used.has(jti)) return false;
    used.set(jti, now);
    const answer = toEnDigits(String(typed ?? '')).replace(/\s/g, '');
    if (!/^\d{5}$/.test(answer)) return false;
    const a = Buffer.from(mac(answer, jti)), b = Buffer.from(String(payload.h));
    return a.length === b.length && timingSafeEqual(a, b);
  } catch { return false; }
}

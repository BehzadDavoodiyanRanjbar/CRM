import crypto from 'node:crypto';

// ورود دومرحله‌ای (TOTP طبق RFC 6238: SHA1، ۶ رقم، ۳۰ ثانیه) بدون کتابخانه‌ی بیرونی
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buf: Buffer): string {
  let bits = 0, value = 0, out = '';
  for (const b of buf) { value = (value << 8) | b; bits += 8; while (bits >= 5) { out += ALPHABET[(value >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}
export function base32Decode(s: string): Buffer {
  const clean = s.toUpperCase().replace(/[^A-Z2-7]/g, ''); let bits = 0, value = 0; const out: number[] = [];
  for (const ch of clean) { value = (value << 5) | ALPHABET.indexOf(ch); bits += 5; if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; } }
  return Buffer.from(out);
}
export const newTotpSecret = () => base32Encode(crypto.randomBytes(20));

export function totpCode(secret: string, timeMs = Date.now(), digits = 6, stepSec = 30): string {
  const counter = Math.floor(timeMs / 1000 / stepSec); const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac('sha1', base32Decode(secret)).update(msg).digest(); const o = h[h.length - 1] & 15;
  const bin = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(bin % 10 ** digits).padStart(digits, '0');
}

const used = new Map<string, number>(); // جلوگیری از استفاده‌ی دوباره‌ی همان کد در همان بازه
/** کد ۶ رقمی را با تحمل یک بازه‌ی ۳۰ ثانیه‌ای قبل و بعد بررسی می‌کند. keyId = شناسه‌ی کاربر (برای جلوگیری از تکرار کد). */
export function verifyTotp(secret: string, code: string, keyId: string, timeMs = Date.now()): boolean {
  const c = String(code ?? '').replace(/\s/g, '').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
  if (!/^\d{6}$/.test(c)) return false;
  for (const [k, t] of used) if (t < timeMs - 120000) used.delete(k);
  for (const delta of [0, -1, 1]) {
    const t = timeMs + delta * 30000; const expect = totpCode(secret, t);
    if (crypto.timingSafeEqual(Buffer.from(expect), Buffer.from(c))) {
      const key = `${keyId}:${Math.floor(t / 30000)}`; if (used.has(key)) return false; used.set(key, timeMs); return true;
    }
  }
  return false;
}
export const otpauthUri = (secret: string, account: string, issuer: string) =>
  `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;

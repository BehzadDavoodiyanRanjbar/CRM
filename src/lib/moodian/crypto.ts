/**
 * رمزنگاری و امضای بسته‌ها برای سامانه مؤدیان — پیاده‌سازی دقیقِ SDK رسمی جاوا (نسخه‌ی ۰٫۰٫۵۸):
 *  - نرمال‌سازی (ObjectNormalizer): مسطح‌سازی کلیدها، مرتب‌سازی با Collator انگلیسی، «#» برای تهی/خالی، «##» برای خودِ #.
 *  - امضا: RSA-SHA256 (PKCS#1 v1.5) روی متن نرمال‌شده، خروجی Base64.
 *  - رمزنگاری (DefaultEncrypter): کلید AES-256 تصادفی + IV ۱۶ بایتی، XOR داده با کلید، AES/GCM بدون padding (تگ ۱۲۸ بیت)،
 *    و کلید AES (به‌صورت رشته‌ی hex) با RSA-OAEP(SHA-256, MGF1-SHA-256) و کلید عمومی سازمان.
 * همه‌ی خروجی‌ها در tests/moodian-crypto.test.ts با خروجی واقعی SDK جاوا مقایسه می‌شوند.
 */
import { constants, createCipheriv, createPrivateKey, createPublicKey, createSign, publicEncrypt, randomBytes } from 'node:crypto';

const collator = new Intl.Collator('en');

function flatten(out: Map<string, unknown>, root: string | null, input: unknown) {
  if (Array.isArray(input)) { input.forEach((e, i) => flatten(out, root ? `${root}.E${i}` : `E${i}`, e)); return; }
  if (input !== null && typeof input === 'object') { for (const [k, v] of Object.entries(input as Record<string, unknown>)) flatten(out, root ? `${root}.${k}` : k, v); return; }
  out.set(root ?? '', input);
}

/** معادل ObjectNormalizer.normalize(data, headers) در SDK. */
export function normalize(data: unknown, headers?: Record<string, string> | null): string | null {
  if ((data === null || data === undefined) && !headers) return null;
  let map: Record<string, unknown> = {};
  if (data !== null && data !== undefined) {
    const d = typeof data === 'string' ? JSON.parse(data) : data;
    map = Array.isArray(d) ? { packets: d } : { ...(d as Record<string, unknown>) };
  }
  if (headers) for (const [k, v] of Object.entries(headers)) map[k] = k === 'Authorization' && v && v.length > 7 ? v.substring(7) : v;
  const flat = new Map<string, unknown>(); flatten(flat, null, map);
  const keys = [...flat.keys()].sort((a, b) => collator.compare(a, b));
  const parts = keys.map((k) => { const v = flat.get(k); if (v === null || v === undefined) return '#'; const t = String(v); return t === '' ? '#' : t.replace(/#/g, '##'); });
  return parts.join('#');
}

/** امضای RSA-SHA256 (PKCS#1 v1.5) → Base64. کلید خصوصی: PEM (PKCS#8 یا PKCS#1) یا Base64 خام PKCS#8. */
export function privateKeyOf(key: string) {
  const t = key.trim();
  return createPrivateKey(t.includes('BEGIN') ? t : { key: Buffer.from(t.replace(/\s+/g, ''), 'base64'), format: 'der', type: 'pkcs8' });
}
export function signText(privateKey: string, text: string): string {
  const s = createSign('RSA-SHA256'); s.update(Buffer.from(text, 'utf8')); return s.sign(privateKeyOf(privateKey)).toString('base64');
}

// ---------- رمزنگاری ----------
function xorBlocks(small: Buffer, big: Buffer): Buffer {
  const out = Buffer.alloc(big.length); const blocks = Math.ceil(big.length / small.length);
  for (let i = 0; i < blocks; i++) for (let j = 0; j < small.length; j++) { const p = i * small.length + j; if (p >= big.length) break; out[p] = small[j] ^ big[p]; }
  return out;
}
/** معادل xor در DefaultEncrypter (شامل حذف صفرهای انتهایی). */
export function xorTrim(b1: Buffer, b2: Buffer): Buffer {
  const r = b1.length < b2.length ? xorBlocks(b1, b2) : xorBlocks(b2, b1);
  let len = r.length; while (len > 0 && r[len - 1] === 0) len--;
  return len < r.length ? r.subarray(0, len) : r;
}

export interface Packet {
  uid: string | null; packetType: string | null; retry: boolean | null; data: unknown; encryptionKeyId: string | null; symmetricKey: string | null; iv: string | null;
  fiscalId: string | null; dataSignature: string | null; signatureKeyId: string | null;
}
export const newPacket = (p: Partial<Packet> & { uid: string; packetType: string }): Packet => ({ retry: false, data: null, encryptionKeyId: null, symmetricKey: null, iv: null, fiscalId: null, dataSignature: null, signatureKeyId: null, ...p });

/**
 * xor در SDK صفرهای انتهایی نتیجه را حذف می‌کند؛ اگر آخرین بایتِ متن با بایتِ متناظر کلید برابر باشد (احتمال ≈ ۱ از ۲۵۶)،
 * بایت پایانی داده (مثلاً «}») هنگام رمزگشایی گم می‌شود و JSON نامعتبر می‌شود. کلید را طوری انتخاب می‌کنیم که چنین نشود.
 */
export function pickKey(texts: Buffer[], gen: (n: number) => Buffer = randomBytes): Buffer {
  for (let i = 0; i < 1000; i++) {
    const k = gen(32);
    if (texts.every((t) => { const small = t.length < k.length ? t : k; const big = t.length < k.length ? k : t; return (small[(big.length - 1) % small.length] ^ big[big.length - 1]) !== 0; })) return k;
  }
  throw new Error('انتخاب کلید رمزنگاری ناموفق بود');
}

/** کلید عمومی سازمان: Base64 از DER (X.509 SubjectPublicKeyInfo) — همان مقداری که GET_SERVER_INFORMATION برمی‌گرداند. */
export function encryptPackets(packets: Packet[], orgPublicKeyB64: string, encryptionKeyId: string, rnd: { key?: Buffer; iv?: Buffer } = {}) {
  const pub = createPublicKey({ key: Buffer.from(orgPublicKeyB64.replace(/\s+/g, ''), 'base64'), format: 'der', type: 'spki' });
  const texts = packets.map((p) => Buffer.from(typeof p.data === 'string' ? p.data : JSON.stringify(p.data), 'utf8'));
  const aesKey = rnd.key ?? pickKey(texts); const iv = rnd.iv ?? randomBytes(16);
  const symmetricKey = publicEncrypt({ key: pub, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(aesKey.toString('hex'), 'utf8')).toString('base64');
  for (const [i, p] of packets.entries()) {
    const text = texts[i];
    const c = createCipheriv('aes-256-gcm', aesKey, iv, { authTagLength: 16 });
    const enc = Buffer.concat([c.update(xorTrim(text, aesKey)), c.final(), c.getAuthTag()]);
    p.iv = iv.toString('hex'); p.encryptionKeyId = encryptionKeyId; p.symmetricKey = symmetricKey; p.data = enc.toString('base64');
  }
}

/** امضای سطح بسته: روی نرمال‌شده‌ی «data» (پیش از رمزنگاری). */
export function signPacket(p: Packet, privateKey: string, keyId: string | null) {
  p.dataSignature = signText(privateKey, normalize(p.data, null) ?? ''); p.signatureKeyId = keyId;
}
/** بسته بدون signatureKeyId (در متن امضای درخواست، وقتی keyId تهی است). */
export const withoutSigKeyId = (p: Packet) => { const { signatureKeyId: _s, ...rest } = p; void _s; return rest; };

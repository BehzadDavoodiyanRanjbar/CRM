/** رمزنگاری کلید خصوصی در پایگاه داده (AES-256-GCM). کلید رمز از KEY_ENCRYPTION_SECRET یا (در نبود آن) SESSION_SECRET مشتق می‌شود. */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

function masterKey(): Buffer {
  const s = process.env.KEY_ENCRYPTION_SECRET || process.env.SESSION_SECRET;
  if (!s) throw new Error('SESSION_SECRET (یا KEY_ENCRYPTION_SECRET) در .env تنظیم نشده است');
  return createHash('sha256').update('moodian-key-v1|' + s).digest();
}
export function sealSecret(plain: string): string {
  const iv = randomBytes(12); const c = createCipheriv('aes-256-gcm', masterKey(), iv);
  const ct = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return ['v1', iv.toString('base64'), c.getAuthTag().toString('base64'), ct.toString('base64')].join(':');
}
export function openSecret(sealed: string): string {
  const [v, iv, tag, ct] = sealed.split(':'); if (v !== 'v1' || !iv || !tag || !ct) throw new Error('قالب کلید ذخیره‌شده نامعتبر است');
  const d = createDecipheriv('aes-256-gcm', masterKey(), Buffer.from(iv, 'base64')); d.setAuthTag(Buffer.from(tag, 'base64'));
  try { return Buffer.concat([d.update(Buffer.from(ct, 'base64')), d.final()]).toString('utf8'); }
  catch { throw new Error('کلید ذخیره‌شده با SESSION_SECRET فعلی باز نمی‌شود؛ کلید را دوباره ثبت کنید'); }
}

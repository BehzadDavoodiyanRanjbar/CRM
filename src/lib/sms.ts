import { DalError } from './dal/core';

/**
 * ارسال پیامک کد تأیید. با متغیرهای .env تنظیم می‌شود؛ اگر SMS_PROVIDER خالی باشد، تأیید موبایل در ثبت‌نام خاموش است.
 *   SMS_PROVIDER = kavenegar | smsir | console (console فقط برای آزمایش: کد را در لاگ سرور می‌نویسد)
 *   SMS_API_KEY  = کلید API پنل پیامک
 *   SMS_TEMPLATE = نام/شناسه‌ی قالب تأیید (کاوه‌نگار: نام قالب verify/lookup — سامانه‌ی sms.ir: شناسه‌ی عددی قالب)
 *   SMS_TEMPLATE_PARAM = نام متغیر کد در قالب sms.ir (پیش‌فرض Code)
 *   SMS_SENDER   = شماره‌ی خط (فقط اگر قالب ندارید؛ کاوه‌نگار: ارسال ساده)
 */
export type SmsProvider = 'kavenegar' | 'smsir' | 'console';
export function smsProvider(env = process.env): SmsProvider | null {
  const p = (env.SMS_PROVIDER ?? '').trim().toLowerCase();
  return p === 'kavenegar' || p === 'smsir' || p === 'console' ? p : null;
}
export const smsConfigured = () => smsProvider() !== null;

/** پیام فارسی ارسال ساده (وقتی قالب ندارید). */
export const smsText = (code: string, company: string) => `${company}\nکد تأیید شما: ${code}\nاین کد تا ۵ دقیقه معتبر است.`;

async function call(url: string, init: RequestInit): Promise<{ ok: boolean; status: number; body: string }> {
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 10000);
  try { const r = await fetch(url, { ...init, signal: ctl.signal }); return { ok: r.ok, status: r.status, body: (await r.text()).slice(0, 300) }; }
  finally { clearTimeout(timer); }
}

export async function sendSmsCode(mobile: string, code: string, company: string, env = process.env): Promise<void> {
  const p = smsProvider(env); if (!p) throw new DalError('INVALID', 'سرویس پیامک تنظیم نشده است');
  if (!/^09\d{9}$/.test(mobile)) throw new DalError('INVALID', 'شماره موبایل معتبر نیست');
  const fail = (detail: string) => { console.error('[sms] ارسال ناموفق:', p, detail); return new DalError('INVALID', 'ارسال پیامک ناموفق بود. چند دقیقه بعد دوباره تلاش کنید یا با پشتیبانی تماس بگیرید'); };
  try {
    if (p === 'console') { console.log(`[sms:console] ${mobile} ← ${code}`); return; }
    const key = env.SMS_API_KEY; if (!key) throw fail('SMS_API_KEY خالی است');
    if (p === 'kavenegar') {
      const q = new URLSearchParams({ receptor: mobile });
      let path: string;
      if (env.SMS_TEMPLATE) { q.set('token', code); q.set('template', env.SMS_TEMPLATE); path = 'verify/lookup.json'; }
      else { q.set('message', smsText(code, company)); if (env.SMS_SENDER) q.set('sender', env.SMS_SENDER); path = 'sms/send.json'; }
      const r = await call(`https://api.kavenegar.com/v1/${encodeURIComponent(key)}/${path}?${q}`, { method: 'GET' });
      if (!r.ok) throw fail(`HTTP ${r.status} ${r.body}`);
      return;
    }
    // sms.ir (ارسال با قالب تأیید)
    const tpl = Number(env.SMS_TEMPLATE); if (!Number.isInteger(tpl) || tpl <= 0) throw fail('SMS_TEMPLATE برای sms.ir باید شناسه‌ی عددی قالب باشد');
    const r = await call('https://api.sms.ir/v1/send/verify', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'x-api-key': key }, body: JSON.stringify({ mobile, templateId: tpl, parameters: [{ name: env.SMS_TEMPLATE_PARAM || 'Code', value: code }] }) });
    if (!r.ok) throw fail(`HTTP ${r.status} ${r.body}`);
  } catch (e) { if (e instanceof DalError) throw e; throw fail(e instanceof Error ? e.message : String(e)); }
}

/**
 * ارسال پیامک متنیِ آزاد (برای یادآوری‌ها). فقط وقتی کار می‌کند که SMS_PROVIDER و SMS_API_KEY تنظیم باشد.
 * کاوه‌نگار: sms/send.json (نیازمند SMS_SENDER)؛ sms.ir: ارسال گروهی (نیازمند SMS_SENDER = شماره‌ی خط).
 */
export async function sendSmsMessage(mobile: string, text: string, env = process.env): Promise<void> {
  const p = smsProvider(env); if (!p) throw new DalError('INVALID', 'سرویس پیامک تنظیم نشده است');
  if (!/^09\d{9}$/.test(mobile)) throw new DalError('INVALID', 'شماره موبایل معتبر نیست');
  const fail = (detail: string) => { console.error('[sms] ارسال ناموفق:', p, detail); return new DalError('INVALID', 'ارسال پیامک ناموفق بود'); };
  try {
    if (p === 'console') { console.log(`[sms:console] ${mobile} ← ${text}`); return; }
    const key = env.SMS_API_KEY; if (!key) throw fail('SMS_API_KEY خالی است');
    if (p === 'kavenegar') {
      const q = new URLSearchParams({ receptor: mobile, message: text }); if (env.SMS_SENDER) q.set('sender', env.SMS_SENDER);
      const r = await call(`https://api.kavenegar.com/v1/${encodeURIComponent(key)}/sms/send.json?${q}`, { method: 'GET' });
      if (!r.ok) throw fail(`HTTP ${r.status} ${r.body}`);
      return;
    }
    const line = Number(env.SMS_SENDER); if (!Number.isFinite(line) || line <= 0) throw fail('SMS_SENDER (شماره‌ی خط) برای ارسال متن آزاد در sms.ir لازم است');
    const r = await call('https://api.sms.ir/v1/send/bulk', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'x-api-key': key }, body: JSON.stringify({ lineNumber: line, messageText: text, mobiles: [mobile] }) });
    if (!r.ok) throw fail(`HTTP ${r.status} ${r.body}`);
  } catch (e) { if (e instanceof DalError) throw e; throw fail(e instanceof Error ? e.message : String(e)); }
}

'use server';
import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { getDb } from '@/db';
import { DalError } from '@/lib/dal/core';
import { confirmSignature, sendSignCode } from '@/lib/dal/signature';
import { clearLoginFails, loginBlockedMs, rateHit, recordLoginFail } from '@/lib/ratelimit';

const clientInfo = async () => { const h = await headers(); return { ip: (h.get('x-forwarded-for') ?? h.get('x-real-ip') ?? 'local').split(',')[0].trim(), agent: h.get('user-agent') ?? '' }; };
const back = (token: string, k: 'ok' | 'err', v: string, extra = '') => redirect(`/sign/${encodeURIComponent(token)}?${k}=${encodeURIComponent(v)}${extra}`);

export async function sendSignCodeAction(fd: FormData) {
  const token = String(fd.get('token') ?? ''); const channel = fd.get('channel') === 'SMS' ? 'SMS' : 'EMAIL';
  const { ip } = await clientInfo();
  if (!rateHit(`signcode|${token.slice(0, 16)}`, 5, 60 * 60_000) || !rateHit(`signcode-ip|${ip}`, 20, 60 * 60_000)) back(token, 'err', 'تعداد درخواست کد زیاد بود؛ کمی بعد دوباره تلاش کنید');
  try { await sendSignCode(getDb(), token, channel); } catch (e) { if (e instanceof DalError) back(token, 'err', e.message); throw e; }
  back(token, 'ok', channel === 'SMS' ? 'کد با پیامک فرستاده شد' : 'کد به ایمیل ثبت‌شده فرستاده شد', `&ch=${channel}`);
}

export async function confirmSignAction(fd: FormData) {
  const token = String(fd.get('token') ?? ''); const channel = fd.get('channel') === 'SMS' ? 'SMS' : 'EMAIL';
  const { ip, agent } = await clientInfo(); const rk = `signconfirm|${token.slice(0, 16)}|${ip}`;
  if (!fd.get('agree')) back(token, 'err', 'برای تأیید باید تیک «محتوای سند را دیده‌ام و می‌پذیرم» را بزنید', `&ch=${channel}`);
  if (loginBlockedMs(rk) > 0) back(token, 'err', 'تلاش‌های ناموفق زیاد بود؛ چند دقیقه بعد دوباره امتحان کنید');
  try { await confirmSignature(getDb(), token, String(fd.get('code') ?? ''), { ip, agent, channel }); clearLoginFails(rk); }
  catch (e) { if (e instanceof DalError) { recordLoginFail(rk); back(token, 'err', e.message, `&ch=${channel}`); } throw e; }
  back(token, 'ok', 'تأیید شما ثبت شد. سپاسگزاریم');
}

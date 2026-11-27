'use server';
import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { getDb } from '@/db';
import { DalError } from '@/lib/dal/core';
import { publicLinkUpload } from '@/lib/dal/fin-statements';
import { rateHit } from '@/lib/ratelimit';
import { verifyCaptcha } from '@/lib/captcha';

const s = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();

/** ارسال صورت مالی با لینک اختصاصی (بدون ورود): کپچا + محدودیت تعداد در ساعت برای هر IP. */
export async function publicUploadAction(fd: FormData) {
  const token = s(fd, 'token'); const to = (k: string, v: string) => redirect(`/upload/${encodeURIComponent(token)}?${k}=${encodeURIComponent(v)}`);
  const h = await headers(); const ip = (h.get('x-forwarded-for') ?? h.get('x-real-ip') ?? 'local').split(',')[0].trim();
  if (!rateHit(`pubupload|${ip}`, 20, 3_600_000)) to('err', 'تعداد ارسال از این شبکه زیاد بود؛ کمی بعد دوباره تلاش کنید');
  if (!(await verifyCaptcha(s(fd, 'captcha')))) to('err', 'کد امنیتی درست نیست');
  const f = fd.get('file'); const file = f instanceof File ? { name: f.name, bytes: Buffer.from(await f.arrayBuffer()) } : { name: '', bytes: Buffer.alloc(0) };
  let msg: string;
  try {
    const r = await publicLinkUpload(getDb(), token, { kind: s(fd, 'kind'), periodEnd: s(fd, 'periodEnd'), periodLabel: s(fd, 'periodLabel'), software: s(fd, 'software'), note: s(fd, 'note') }, file);
    msg = `فایل با موفقیت ارسال شد (${r.rows.toLocaleString('fa-IR')} ردیف خوانده شد). با تشکر.`;
  } catch (e) { if (e instanceof DalError) return to('err', e.message); throw e; }
  to('ok', msg);
}

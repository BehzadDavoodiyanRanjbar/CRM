import { guarded, pageCtx } from '@/components/page';
import { need } from '@/lib/dal/core';
import { Flash } from '@/components/ui';
import { getSmtpPublic } from '@/lib/mail';
import { saveSmtpAction, testMailAction } from '../../portal-actions';

export default guarded(async function EmailSettings({ searchParams }: { searchParams: Promise<{ err?: string; ok?: string }> }) {
  const sp = await searchParams; const { ctx, wrap } = await pageCtx();
  need(ctx, 'email.settings');
  const s = await getSmtpPublic(ctx);
  return wrap(<>
    <h1 className="text-xl font-bold mb-1">تنظیمات ایمیل</h1>
    <p className="text-sm text-slate-600 mb-4">وقتی مشتری تیکت می‌گذارد یا مدرک می‌فرستد، به سرپرست تیم مسئول همان پروژه ایمیل می‌رود (اگر پروژه تیم یا سرپرست نداشته باشد، به مدیر موسسه). برای این کار باید اطلاعات سرور ایمیل (SMTP) موسسه را وارد کنید و برای سرپرست‌ها در صفحه‌ی «کاربران» ایمیل ثبت کنید. بدون این تنظیمات، اعلان‌ها فقط داخل سامانه نمایش داده می‌شوند. فقط ایمیل اطلاع‌رسانی به سرور ایمیل شما وصل می‌شود؛ هیچ تماس بیرونی دیگری وجود ندارد.</p><Flash sp={sp} />
    <form action={saveSmtpAction} className="card grid gap-3 md:grid-cols-2 mb-6">
      <div><label className="lbl">سرور ایمیل (SMTP host)</label><input name="host" defaultValue={s.host} className="inp" dir="ltr" placeholder="smtp.example.com — برای خاموش‌کردن، خالی بگذارید" /></div>
      <div><label className="lbl">درگاه (port)</label><input name="port" defaultValue={s.port} className="inp" dir="ltr" /></div>
      <div><label className="lbl">نام کاربری سرور ایمیل</label><input name="user" defaultValue={s.user} className="inp" dir="ltr" autoComplete="off" /></div>
      <div><label className="lbl">گذرواژه {s.hasPassword ? '(ذخیره شده؛ برای نگه‌داشتن خالی بگذارید)' : ''}</label><input name="password" type="password" className="inp" dir="ltr" autoComplete="new-password" /></div>
      <div><label className="lbl">ایمیل فرستنده</label><input name="from" defaultValue={s.from} className="inp" dir="ltr" placeholder="info@yourfirm.ir" /></div>
      <label className="text-sm flex items-center gap-2 mt-6"><input type="checkbox" name="secure" value="1" defaultChecked={s.secure} /> اتصال امن مستقیم (SSL، معمولاً درگاه ۴۶۵)</label>
      <div className="md:col-span-2"><button className="btn">ذخیره</button></div></form>
    <form action={testMailAction} className="card flex flex-wrap gap-2 items-end"><div className="flex-1 min-w-56"><label className="lbl">ارسال ایمیل آزمایشی به</label><input name="to" className="inp" dir="ltr" placeholder="you@example.com" required /></div><button className="btn-ghost">ارسال آزمایشی</button></form></>);
});
